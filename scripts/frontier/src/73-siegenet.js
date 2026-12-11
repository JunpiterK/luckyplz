/* 스페이스-Z: 은하 개척 — 성채전의 서버 연결(2차) → SZF.siegeNet
 * 화면 없음. 규칙·계약 = docs/spacez_frontier/SIEGE.md §7 · §9, 서버 = supabase/migrations/2026-12-11-frontier-siege.sql.
 * 원칙
 *  - 통신은 SZF.social 의 transport 한 곳(social.call)을 지난다. 두 번째 통로를 만들지 않는다. 시간은 clock 한 곳(SZF.now).
 *  - 던지지 않는다. 모든 호출은 {ok:true,…} 또는 {ok:false,error:<코드>}.
 *  - 켜짐 = SZF.social 이 켜져 있고 szf_siege_view 가 답한다. 꺼져 있으면 허브는 1차(기기 안 세계)와 한 글자도 다르지 않다.
 *  - 첫 페인트·제목 화면은 통신하지 않는다. watch(true) 를 부른 화면(연합전 탭·지도)이 보이는 동안만 20초에 한 번 전황을 부른다.
 *  - 내가 점수를 낸 뒤에는 전황을 다시 부르지 않는다: 쓰기 응답의 숫자를 쓰고 막대에는 내 점수를 먼저 얹는다.
 *  - 한 판은 두 번 세지 않는다: 서버가 답한 판은 끝, 보내지 못한 판은 상자(outbox)에 남아 연결이 돌아오면 보낸다,
 *    보냈는데 답을 못 받은 판은 서버가 돌려주는 점수판 숫자로 맞춰 본 뒤에만 다시 보낸다(맞출 길이 없으면 버린다).
 *  - 계정 id 는 다루지 않는다(전황은 닉네임만). 접속 여부도 다루지 않는다.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  const MIN = 60000, HOUR = 3600000;
  const GATE = 20000;                  // 전황 호출 간격(기기 하나)
  const POT_MAX = 6;                   // 손님 몫(칸당 하루)
  const SECS = [2, 3, 4, 5];
  const BLOCS = ['commons', 'league', 'assembly', 'choir'];
  const KINDS = ['fleet', 'fleet_live', 'flight', 'stock', 'convoy'];
  const OUT_MAX = 40;                  // 상자 크기(주말 한도 안에서 실제로는 20개 안팎)
  const OUT_AGE = 3 * 24 * HOUR;
  const SKEW_KEEP = 24 * HOUR;
  const LEASE_MS = 50000;              // 한 탭이 상자를 비우는 동안 다른 탭이 손대지 못하는 시간
  const SETTLE = 30000;                // 보낸(또는 끊긴) 뒤 이만큼 지난 시점에 요청한 전황만 '들어갔나'의 증거가 된다
  const LANGS = ['ko', 'en', 'ja', 'zh', 'es', 'pt'];

  /* ───────── 문구(ko en ja zh es pt) ───────── */
  const ROWS = {
    opened: ['모두의 전황이 열렸어요', 'The shared front is open', 'みんなの戦況が開きました', '大家共享的战况已开启', 'El frente compartido está abierto', 'O cenário compartilhado está aberto'],
    potfull: ['손님 몫 가득 — 로그인하면 내 점수가 따로 더해져요', 'Guest share full — sign in and your points count on their own', 'ゲスト枠がいっぱい — ログインすると自分の得点が別に加算されます', '访客名额已满 — 登录后你的分数将单独计入', 'Cupo de invitados lleno: inicia sesión y tus puntos se suman aparte', 'Cota de convidados cheia: entre e seus pontos contam à parte'],
    'err.closed': ['이미 닫혔어요', 'Already closed', 'もう締め切られました', '已经关闭了', 'Ya está cerrado', 'Já foi encerrado'],
    'err.not_window': ['성채전은 토·일에만 열려요', 'Keep sieges open on weekends only', '砦戦は土日だけ開きます', '堡垒战只在周末开放', 'Los asedios solo abren el fin de semana', 'Os cercos abrem só no fim de semana'],
    'err.not_target': ['지금 이 성채는 목표가 아니에요', 'This keep is not your target now', 'この砦は今は目標ではありません', '这座堡垒现在不是目标', 'Este fortín no es tu meta ahora', 'Este forte não é o seu alvo agora'],
    'err.cap': ['오늘 한도에 닿았어요', 'You reached today’s limit', '今日の上限に達しました', '已达到今日上限', 'Alcanzaste el límite de hoy', 'Você atingiu o limite de hoje'],
    'err.not_pledged': ['먼저 연합을 골라 주세요', 'Choose a bloc first', '先に連合を選んでください', '请先选择联盟', 'Elige un bloque primero', 'Escolha um bloco primeiro'],
    'err.no_vote': ['지난 성채전에서 3점 이상 내야 해요', 'Needs 3 points in the last siege', '前回の砦戦で3点以上必要です', '需要上次堡垒战得分至少3分', 'Hacen falta 3 puntos del último asedio', 'Precisa de 3 pontos do último cerco'],
    'err.own_keep': ['우리 연합이 쥔 성채예요', 'Your bloc holds this keep', 'あなたの連合が持つ砦です', '这是你们联盟的堡垒', 'Tu bloque ya tiene este fortín', 'O seu bloco já tem este forte'],
    'err.not_owner': ['우리 연합의 성채가 아니에요', 'Not your bloc’s keep', 'あなたの連合の砦ではありません', '不是你们联盟的堡垒', 'No es un fortín de tu bloque', 'Não é um forte do seu bloco'],
    'err.not_keeper': ['성채지기만 고를 수 있어요', 'Only the keeper can choose', '砦守だけが選べます', '只有守堡人可以选择', 'Solo el guardián puede elegir', 'Só o guardião pode escolher'],
    'err.no_unvote': ['한 번 낸 표는 바꿀 수만 있어요', 'A vote can be changed, not withdrawn', '一度の票は変更のみできます', '投票只能更改，不能撤回', 'El voto se puede cambiar, no retirar', 'O voto pode ser trocado, não retirado']
  };
  const TX = {};
  LANGS.forEach((lg, i) => { TX[lg] = {}; Object.keys(ROWS).forEach((k) => { TX[lg]['sn.' + k] = ROWS[k][i]; }); });
  if (SZF.i18n && SZF.i18n.add) SZF.i18n.add(TX);
  const OWN_ERR = Object.keys(ROWS).filter((k) => k.indexOf('err.') === 0).map((k) => k.slice(4));

  /* ───────── 기본 환경(브라우저) ───────── */
  function memStore(kind) {
    const m = new Map();
    return {
      get(k) { try { const w = root[kind]; if (w) { const v = w.getItem(k); if (v !== null && v !== undefined) return v; } } catch (e) { /* 메모리로 */ } return m.has(k) ? m.get(k) : null; },
      set(k, v) { try { const w = root[kind]; if (!w) throw new Error('x'); w.setItem(k, v); m.delete(k); } catch (e) { m.set(k, v); } },
      remove(k) { m.delete(k); try { const w = root[kind]; if (w) w.removeItem(k); } catch (e) { /* 무시 */ } }
    };
  }
  function defaultDeps() {
    const hasDoc = typeof document !== 'undefined';
    return {
      social: null,                                   // 첫 사용 때 SZF.social
      clock: () => (SZF.now ? SZF.now() : Date.now()),
      store: memStore('localStorage'),
      session: memStore('sessionStorage'),
      timer: { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
      visible: {
        get: () => !hasDoc || document.visibilityState !== 'hidden',
        on: (cb) => { if (hasDoc) document.addEventListener('visibilitychange', cb); }
      },
      online: { on: (cb) => { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('online', cb); } },
      localBloc: () => { try { return (SZF.econ && SZF.econ.bloc && SZF.econ.bloc()) || null; } catch (e) { return null; } },
      siege: () => SZF.siege || null,
      emit: (ev, a) => { if (SZF.emit) SZF.emit(ev, a); }
    };
  }

  function create(over) {
    const D = Object.assign(defaultDeps(), over || {});
    const social = () => D.social || SZF.social;
    const now = () => D.clock();
    const emit = (ev, a) => { try { D.emit(ev, a); } catch (e) { /* 무시 */ } };
    const jget = (st, k) => { try { const v = st.get(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
    const jset = (st, k, v) => { try { st.set(k, JSON.stringify(v)); } catch (e) { /* 무시 */ } };
    const Z = () => root.SZFS;
    const KEY = { view: 'szf_sn_view', out: 'szf_sn_out', paid: 'szf_sn_paid', pot: 'szf_sn_pot', open: 'szf_sn_open', neg: 'szf_sn_neg', lease: 'szf_sn_lease', pts: 'szf_sn_pts', who: 'szf_sn_who', opts: 'szf_sn_opts' };
    // 막대에 먼저 얹은 내 점수 [{w, sec, side, pts, add, ack, id}] — 기기의 것이다: 저장해 두므로 새로 고침·다른 탭에서도 막대가 내려가지 않는다
    const loadOpts = () => { const a = jget(D.store, KEY.opts); return Array.isArray(a) ? a : []; };
    const mutOpts = (fn) => { const a = loadOpts(); fn(a); jset(D.store, KEY.opts, a); };
    // 서버 숫자가 내 점수를 담을 만큼 시간이 지났으면 거둔다(전황의 막대는 최대 15초 늦다). 어느 길로 전황을 받든 같은 규칙
    // 같은 (주·성채·편)의 답 받은 점수는 한 덩어리로 거둔다: 가장 늦은 답이 16초 넘게 지났을 때만. 일찍 거두면 바닥(기준+점수 합)이 낡은 기준만 남아 뒤의 점수를 가린다.
    // 아직 답이 없는 점수는 상자에 그 판이 남아 있는 동안 둔다(나이로 거두지 않는다 — 오래 끊겼다 들어가도 막대가 내려가지 않는다)
    function pruneOpts(v) {
      const queued = {}; loadOut().items.forEach((x) => { queued[x.id] = 1; });
      mutOpts((a) => {
        const newest = {};
        a.forEach((o) => { if (o.ack) { const g = o.w + '|' + o.sec + '|' + o.side; if (!(newest[g] >= o.ack)) newest[g] = o.ack; } });
        for (let i = a.length - 1; i >= 0; i--) {
          const o = a[i];
          if (o.w !== v.week) { a.splice(i, 1); continue; }
          if (o.ack) { if (v.now_ms - newest[o.w + '|' + o.sec + '|' + o.side] > 16000) a.splice(i, 1); }
          else if (!queued[o.id] || now() - o.add > OUT_AGE) a.splice(i, 1);
        }
      });
    }
    const fail = (code, extra) => Object.assign({ ok: false, error: code }, extra || {});
    const isNum = (v) => typeof v === 'number' && isFinite(v);

    /* ----- 상태 ----- */
    let state = 'unknown', why = null;              // 'unknown' | 'on' | 'off'  (why: 'sql' | 'net' | 'social' | 'version')
    let view = null, viewAt = 0, viewReqAt = 0, callAt = 0, viewP = null;   // viewReqAt = 그 전황을 '요청한' 시각(받은 시각이 아니다)
    let skew = { v: 0, at: 0 };
    let serverPts = null;                           // {w, today, week, at} — 서버가 마지막으로 알려 준 내 점수
    let override = null;                            // 내가 선포한 표 {w, sec(목표), vote, at} — 그 주 평시 동안(내 표가 담긴 전황이 올 때까지) 화면이 쓴다
    let hist = {};                                  // 주 → 서버가 알려 준 내 점수의 최고값(지난 주말 한 장이 쓴다)
    let watching = false, wTimer = null, evBound = false, retryTimer = null;
    let started = false, ripeTimer = null, quiet = 0, wopt = {}, netRetryAt = 0;     // started = 이 페이지에서 전황 감시가 한 번이라도 시작됐다
    const TICK = 500;
    let lastErr = null;

    // 저장된 전황(제목 화면용 — 통신 없이 읽는다)
    (function restore() {
      const c = jget(D.store, KEY.view);
      if (c && c.view && c.view.v === 1 && Array.isArray(c.view.keeps)) {
        view = c.view; viewAt = +c.at || 0; callAt = +c.callAt || 0; viewReqAt = +c.reqAt || 0;
        if (c.skew && isNum(c.skew.v) && now() - c.skew.at < SKEW_KEEP) skew = c.skew;
      }
      const p = jget(D.store, KEY.pts);
      if (p) { if (p.cur && isNum(p.cur.w)) serverPts = p.cur; if (p.hist && typeof p.hist === 'object') hist = p.hist; }
    })();
    function persistView() { jset(D.store, KEY.view, { at: viewAt, callAt, reqAt: viewReqAt, skew, view }); }
    function persistPts() { jset(D.store, KEY.pts, { cur: serverPts, hist }); }
    // 다른 탭이 더 늦게 부른 기록·더 새 전황을 이어받는다(전황 호출은 기기 하나에서 20초에 한 번)
    function syncFromStore() {
      const c = jget(D.store, KEY.view);
      if (!c) return;
      if (+c.callAt > callAt && +c.callAt <= now() + 1000) callAt = +c.callAt;      // 미래 시각(시계가 되돌려진 흔적)은 믿지 않는다
      if (+c.at > viewAt && c.view && c.view.v === 1 && Array.isArray(c.view.keeps)) {
        view = c.view; viewAt = +c.at; viewReqAt = +c.reqAt || 0;
        if (c.skew && isNum(c.skew.v)) skew = c.skew;
        state = 'on'; why = null;
        pruneOpts(view);
        const p = jget(D.store, KEY.pts);
        if (p && p.cur && isNum(p.cur.w) && (!serverPts || p.cur.at > serverPts.at)) serverPts = p.cur;
        if (p && p.hist) hist = Object.assign({}, p.hist, hist);
        emit('siege:net', { kind: 'view' });
      }
    }

    function setNeg(w2, ttl) { jset(D.session, KEY.neg, { t: now(), ttl, why: w2 }); }
    function negActive() { const n = jget(D.session, KEY.neg); return (n && now() - n.t < n.ttl) ? n : null; }

    const isOn = () => state === 'on';
    // 켜짐인지 꺼짐인지 한 번이라도 가려졌는가(가려지기 전에는 기기 방식으로 주를 잠그지 않는다)
    const settled = () => state !== 'unknown' || !!negActive();
    const serverNow = () => now() + (skew.v && now() - skew.at < SKEW_KEEP ? skew.v : 0);
    const skewMs = () => (skew.v && now() - skew.at < SKEW_KEEP ? skew.v : 0);
    const uid = () => { try { return social().me.uid || null; } catch (e) { return null; } };
    const localBloc = () => { try { return D.localBloc() || null; } catch (e) { return null; } };

    /* ----- 전황 ----- */
    function takeView(v, req) {
      view = v; viewAt = now(); callAt = Math.max(callAt, req || viewAt); viewReqAt = req || viewAt;
      skew = { v: Math.round(v.now_ms - viewAt), at: viewAt };
      state = 'on'; why = null;
      // 서버가 알려 준 내 점수. 더 이른 시각에 요청해 늦게 도착한 전황이 방금 받은 답(ack)을 거꾸로 돌리지 못한다
      if (v.my && isNum(v.my.pts_week)) {
        if (!serverPts || serverPts.w !== v.week || viewReqAt > serverPts.at) serverPts = { w: v.week, today: v.my.pts_today | 0, week: v.my.pts_week | 0, at: viewAt, kd: kdayNow() };
        hist[v.week] = Math.max(hist[v.week] | 0, v.my.pts_week | 0);
        persistPts();
      }
      pruneOpts(v);
      // 내 표는 그 표가 담긴(= 표를 낸 뒤에 요청한) 전황이 올 때까지 화면이 쓴다
      if (override && (override.w !== v.week || (v.my && isNum(v.my.voted) && v.my.voted >= 2 && viewReqAt > override.at))) override = null;
      persistView();
      const sg = D.siege();
      try { if (sg && typeof sg._onView === 'function') sg._onView(v); } catch (e) { /* 화면을 막지 않는다 */ }
      emit('siege:net', { kind: 'view' });
    }
    const kdayNow = () => { try { return Z().phaseAt(serverNow()).kday; } catch (e) { return 0; } };
    function settleHook() { const sg = D.siege(); try { if (sg && typeof sg._onSettle === 'function') sg._onSettle(); } catch (e) { /* 무시 */ } }
    function validView(v) {
      return !!v && v.v === 1 && Array.isArray(v.keeps) && v.keeps.length === 4 && typeof v.phase === 'string' && isNum(v.week) && isNum(v.now_ms);
    }
    // 빛길(social)이 꺼져 있으면(연결이 막 돌아왔을 수 있다) 부정 기억이 지난 뒤 한 번 다시 확인한다
    async function ensureSocial() {
      const s = social();
      try { await s.ready(); } catch (e) { /* 아래 */ }
      // 방금(1.5초 안에) 빛길이 스스로 확인하고 실패했으면 같은 순간에 강제 확인을 또 보내지 않는다(핑 두 번)
      let fresh = false; try { const n = jget(D.session, 'szf_soc_off'); fresh = !!(n && now() - n.t < 1500); } catch (e) { /* 아래 */ }
      if (!s.on && !negActive() && !fresh) { try { await s.refresh(); } catch (e) { /* 아래 */ } }
      return s.on;
    }
    /** 전황 한 번. 20초에 한 번까지(기기 하나) — 간격 안이면 가진 것을 돌려준다. {ok, view, fresh} | {ok:false, error} */
    function refresh(o) {
      o = o || {};
      if (viewP) return viewP;
      syncFromStore();
      const n = negActive();
      if (n && !o.force) { state = 'off'; why = n.why; settleHook(); return Promise.resolve(view ? { ok: true, view, fresh: false, off: true } : fail('off', { why: n.why })); }
      if (callAt && now() - callAt < GATE) {
        return Promise.resolve(view ? { ok: true, view, fresh: false, wait: GATE - (now() - callAt) } : fail('wait', { retryMs: GATE - (now() - callAt) }));
      }
      callAt = now();                                          // 호출 시도 시각을 먼저 적는다(실패해도 20초 규칙 · 다른 탭도 이 시각을 본다)
      persistView();
      viewP = (async () => {
        const s = social();
        let r;
        await ensureSocial();
        if (!s.on) {
          state = 'off'; why = s.offWhy === 'sql' ? 'sql' : 'net';
          setNeg(why, why === 'sql' ? 30 * MIN : 2 * MIN);
          return view ? { ok: true, view, fresh: false, off: true } : fail('off', { why });
        }
        const startedAt = callAt = now(); persistView();       // 실제로 요청을 내는 시각(20초 규칙과 '이 전황은 언제 요청했나'의 기준)
        r = await s.call('szf_siege_view', {}, { soft: true });
        if (r.ok && validView(r.data)) { takeView(r.data, startedAt); kick(); return { ok: true, view, fresh: true }; }
        if (r.ok) { state = 'off'; why = 'version'; setNeg('version', 30 * MIN); }
        else if (r.error === 'off') { state = 'off'; why = r.why === 'net' ? 'net' : 'sql'; setNeg(why, why === 'net' ? 2 * MIN : 30 * MIN); }
        else { state = 'off'; why = 'net'; setNeg('net', 2 * MIN); }
        emit('siege:net', { kind: 'off', why });
        return view ? { ok: true, view, fresh: false, off: true } : fail('off', { why });
      })().catch(() => { state = 'off'; why = 'net'; return view ? { ok: true, view, fresh: false, off: true } : fail('net'); })
        .then((x) => { settleHook(); return x; })
        .finally(() => { viewP = null; });
      return viewP;
    }
    /** 이 주의 전황(없거나 다른 주면 null) */
    const viewFor = (week) => (view && view.week === week) ? view : null;

    /** 연합전 탭·지도가 보이는 동안만 20초에 한 번. 꺼 두면 아무 통신도 없다 */
    function arm() {
      if (wTimer !== null) { D.timer.clear(wTimer); wTimer = null; }
      if (!watching || !started || !D.visible.get()) return;
      const wait = Math.max(1000, GATE - (now() - callAt));
      wTimer = D.timer.set(() => { wTimer = null; if (!watching || !D.visible.get()) return; refresh().catch(() => {}).then(arm); }, wait);
    }
    function begin() { started = true; refresh().catch(() => {}).then(arm); }
    // 첫 전황은 '조용한 지 after ms' 뒤에야 부른다 — 제목·시트·비행이 위에 있거나 문서가 숨은 동안은 세지 않는다(TICK 마다 센다)
    function ripeCheck(tick) {
      if (ripeTimer !== null) { D.timer.clear(ripeTimer); ripeTimer = null; }
      if (!watching || started) return;
      let calm = D.visible.get();
      try { if (calm && wopt.busy && wopt.busy()) calm = false; } catch (e) { /* 조용하지 않은 것으로 */ }
      quiet = (tick && calm) ? quiet + 1 : 0;
      if (tick && quiet >= Math.max(1, Math.ceil((wopt.after || 0) / TICK))) { begin(); return; }
      ripeTimer = D.timer.set(() => { ripeTimer = null; ripeCheck(true); }, TICK);
    }
    /** 연결이 돌아왔거나(online) 문서가 다시 보일 때: 'net' 부정 기억만 지우고 기다리던 판을 바로 시도한다. 20초에 한 번까지 */
    function retryNow() {
      const n = negActive(), s = social();
      const hasOut = loadOut().items.length > 0;
      if (!hasOut && !(watching && started)) return false;
      if (n && n.why !== 'net') return false;                  // 'sql'(30분)·'version' 은 지우지 않는다
      let socNet = false; try { socNet = !s.on && s.offWhy === 'net'; } catch (e) { /* 아래 */ }
      if (!n && !socNet && blockedWhy !== 'net' && !(state === 'off' && why === 'net')) return false;
      if (netRetryAt && now() - netRetryAt < GATE) return false;
      netRetryAt = now();
      if (n) D.session.remove(KEY.neg);
      if (blockedWhy === 'net') { blockedUntil = 0; blockedWhy = ''; }
      if (state === 'off' && why === 'net') { state = 'unknown'; why = null; }
      const after = () => {
        if (loadOut().items.length) flush().catch(() => {});            // 상자의 규칙(보냈는데 답을 못 받은 판은 SETTLE 뒤에만)이 그대로 지킨다
        if (watching && started) refresh().catch(() => {}).then(arm);     // 전황은 20초 규칙 안에서만 나간다
      };
      if (!socNet) { after(); return true; }
      // 빛길의 강제 확인은 10초에 한 번이라(방금 실패한 확인이 있으면 그 결과가 돌아온다) 안 켜졌으면 한 번만 10.5초 뒤에 다시 묻는다
      const tryOnce = (again) => Promise.resolve().then(() => s.refresh()).catch(() => {}).then(() => {
        if (s.on) { after(); return; }
        if (again) D.timer.set(() => { tryOnce(false); }, 10500);
      });
      tryOnce(true);
      return true;
    }
    function onVis() {
      if (!D.visible.get()) { arm(); return; }
      retryNow();
      if (watching) { if (started) { refresh().catch(() => {}); kick(); } else ripeCheck(false); }
      arm();
    }
    function onOnline() { retryNow(); if (D.visible.get()) arm(); }
    function bindEvents() {
      if (evBound) return; evBound = true;
      D.visible.on(onVis);
      if (D.online && D.online.on) D.online.on(onOnline);
    }
    /** o = {after: ms, busy: () => bool} — 처음 시작할 때만 쓰인다(이미 시작했거나 after 가 없으면 바로) */
    function watch(flag, o) {
      watching = flag === undefined ? true : !!flag;
      wopt = (watching && o) || {};
      bindEvents();
      if (!watching) { if (ripeTimer !== null) { D.timer.clear(ripeTimer); ripeTimer = null; } quiet = 0; arm(); return false; }
      if (started || !wopt.after) begin(); else ripeCheck(false);
      return watching;
    }

    /* ----- 상자(outbox) ----- */
    function loadOut() { const o = jget(D.store, KEY.out); return (o && Array.isArray(o.items)) ? o : { seq: 0, items: [] }; }
    function saveOut(o) { if (o.items.length) jset(D.store, KEY.out, o); else { const keep = o.seq | 0; if (keep) jset(D.store, KEY.out, { seq: keep, items: [] }); else D.store.remove(KEY.out); } emit('siege:net', { kind: 'out', n: o.items.length }); }
    // 상자는 탭마다 따로 비우지 않는다: 한 탭이 '비우는 중' 자리를 쥐는 동안 다른 탭은 손대지 않는다(같은 판을 두 탭이 보내 두 번 세는 일을 막는다)
    const TAB = Math.random().toString(36).slice(2, 10) + now().toString(36);
    function leaseTake() {
      const l = jget(D.store, KEY.lease), t = now();
      if (l && l.tab !== TAB && l.until > t && l.until - t <= 2 * LEASE_MS) return false;       // 시계가 거꾸로 간 낡은 자리는 무시한다
      jset(D.store, KEY.lease, { tab: TAB, until: t + LEASE_MS });
      return true;
    }
    function leaseDrop() { const l = jget(D.store, KEY.lease); if (l && l.tab === TAB) D.store.remove(KEY.lease); }
    // 이 판을 낸 사람: 계정 id, 손님 'g', 아직 누구인지 모르면 '?'(빛길을 확인하기 전에 쌓였다). 다른 사람의 판을 지금 사람의 이름으로 올리지 않는다
    function whoNow() { const u = uid(); if (u) return u; return social().on ? 'g' : '?'; }
    /** 한 판을 올린다. play = {w, k, side, sec, kind, won, stars, pts}. 기기 기록에는 이미 적혀 있다 */
    function enqueue(p) {
      if (!p || SECS.indexOf(p.sec) < 0 || (p.side !== 'a' && p.side !== 'd') || KINDS.indexOf(p.kind) < 0 || !isNum(p.w) || !isNum(p.k)) return { ok: false, error: 'bad_arg' };
      const o = loadOut(); const t = now();
      o.items = o.items.filter((x) => t - x.t < OUT_AGE);
      o.seq = (o.seq | 0) + 1;
      const it = { id: o.seq, w: p.w, k: p.k, side: p.side, sec: p.sec, kind: p.kind, won: p.won === undefined ? null : p.won, stars: p.stars | 0, pts: p.pts | 0, t, st: 'q', who: whoNow() };
      if (p.room) it.room = String(p.room);
      o.items.push(it);
      if (o.items.length > OUT_MAX) o.items = o.items.slice(-OUT_MAX);
      saveOut(o);
      if (it.pts > 0) mutOpts((a) => { a.push({ w: p.w, sec: p.sec, side: p.side, pts: it.pts, add: t, ack: 0, id: it.id }); });
      bindEvents();
      kick();
      return { ok: true, id: it.id, queued: o.items.length };
    }
    const outbox = () => { const o = loadOut(); return { n: o.items.length, items: o.items.map((x) => Object.assign({}, x)) }; };
    function dropOpt(id) { mutOpts((a) => { for (let i = a.length - 1; i >= 0; i--) if (a[i].id === id) a.splice(i, 1); }); }
    // 서버가 아직 이 주·성채전 창을 받는가(서버 시각 기준)
    function accepts(it) {
      const c = Z().phaseAt(serverNow());
      return c.week === it.w && c.phase === 'siege';
    }
    function potKey(it) { return [it.w, it.k, it.sec, it.bloc || localBloc(), it.side].join(':'); }
    function potSet(it, full) {
      const m = jget(D.store, KEY.pot) || { m: {} }; const keep = {};
      Object.keys(m.m).forEach((k) => { if (+k.split(':')[0] >= it.w - 1) keep[k] = m.m[k]; });
      keep[potKey(it)] = full ? 1 : 0; jset(D.store, KEY.pot, { m: keep });
    }
    function guestInfo(week, kday, sec, bloc, side) {
      const m = jget(D.store, KEY.pot);
      return { full: !!(m && m.m && m.m[[week, kday, sec, bloc, side].join(':')]) };
    }

    let flushP = null, blockedUntil = 0, blockedWhy = '', pledgedTried = false, kickTimer = null;
    /** 상자에 판이 있으면 비운다. 아직 켜짐을 모르면(제목 화면에서 막 시작) 이 한 번만 전황을 물어 본다 */
    function kick() {
      if (flushP || !loadOut().items.length) return;
      if (isOn()) { Promise.resolve().then(() => flush()).catch(() => {}); return; }
      if (state !== 'unknown' || viewP) return;
      refresh().then((r) => {
        if (isOn()) kick();
        else if (r && r.wait && kickTimer === null) { kickTimer = D.timer.set(() => { kickTimer = null; kick(); }, r.wait + 300); }
      }).catch(() => {});
    }
    function schedule(ms) {
      if (retryTimer !== null) { D.timer.clear(retryTimer); retryTimer = null; }
      retryTimer = D.timer.set(() => { retryTimer = null; flush().catch(() => {}); }, Math.max(1000, ms));
    }
    // 상자는 늘 새로 읽어 그 판 하나만 고친다(기다리는 사이 들어온 판을 지우지 않는다)
    function patch(id, fn) { const o = loadOut(); const it = o.items.find((x) => x.id === id); if (!it) return null; fn(it); saveOut(o); return it; }
    function removeItem(id) { const o = loadOut(); o.items = o.items.filter((x) => x.id !== id); saveOut(o); }
    function noteErr(code, it) { lastErr = { code, kind: it.kind, sec: it.sec, t: now() }; emit('siege:net', { kind: 'err', code }); }
    function dropItem(it, res, code) { removeItem(it.id); dropOpt(it.id); res.dropped++; if (code) noteErr(code, it); }

    function ack(it, d, guest) {
      const so = serverNow();
      const bs = rawBar(it, d.bloc);
      mutOpts((a) => a.forEach((x) => { if (x.id === it.id) { x.ack = so; x.pts = d.pts_added | 0; x.bs = bs; } }));
      if (!guest) {
        serverPts = { w: it.w, today: d.pts_today | 0, week: d.pts_week | 0, at: now(), kd: kdayNow() };
        hist[it.w] = Math.max(hist[it.w] | 0, d.pts_week | 0); persistPts();
      } else {
        const full = (isNum(d.pot) && d.pot >= POT_MAX) || (d.pts_added | 0) < it.pts;
        potSet(Object.assign({}, it, { bloc: d.bloc || localBloc() }), full);
      }
      emit('siege:net', { kind: 'ack', pts_added: d.pts_added | 0, today: serverPts ? serverPts.today : null, week: serverPts ? serverPts.week : null });
    }
    // 지금 들고 있는 전황의 그 성채·편 막대(서버 값, ×1000). 가려졌거나 없으면 null
    function rawBar(it, bloc) {
      const k = view && view.week === it.w ? view.keeps.find((x) => x.sec === it.sec) : null;
      if (!k) return null;
      const v = it.side === 'a' ? (k.atk && k.atk[bloc || localBloc()]) : k.def;
      return isNum(v) ? v : null;
    }
    async function sendItem(it, isUser) {
      const args = { p_side: it.side, p_sec: it.sec, p_kind: it.kind, p_won: it.won === undefined ? null : it.won, p_stars: it.stars | 0 };
      if (isUser) { args.p_room = it.room || null; return social().call('szf_siege_add', args, { auth: true, soft: true }); }
      args.p_bloc = localBloc();
      return social().call('szf_siege_guest', args, { soft: true });
    }
    // 보냈는데 답이 없던 판: 서버의 내 점수판이 보내기 전보다 올랐으면 들어간 것이다.
    // 증거로 삼는 전황은 '보낸(끊긴) 뒤 SETTLE 이 지나서 요청한' 것뿐이다 — 그보다 먼저 요청해 늦게 도착한 전황은 판이 들어가기 전의 숫자일 수 있다
    async function reconcile(it) {
      if (!isNum(it.b)) return 'drop';
      const need = (it.lostAt || it.sentAt || 0) + SETTLE;
      if (now() < need) return { wait: need - now() };
      if (!(viewReqAt >= need)) {
        const r = await refresh({});
        if (!(viewReqAt >= need)) return { wait: (r && r.wait) || GATE };
      }
      const cur = view && view.week === it.w && view.my ? view.my.pts_week : null;
      if (!isNum(cur)) return 'drop';
      return cur > it.b ? 'landed' : 'again';
    }

    function flush() {
      if (flushP) return flushP;
      if (!leaseTake()) { schedule(LEASE_MS / 2); return Promise.resolve({ sent: 0, dropped: 0, blocked: 'tab' }); }
      flushP = (async () => {
        const res = { sent: 0, dropped: 0, blocked: '' };
        const skip = {};
        for (let guard = 0; guard < OUT_MAX + 5; guard++) {
          let it = loadOut().items.find((x) => !skip[x.id]);
          if (!it) break;
          if (now() - it.t >= OUT_AGE || !accepts(it)) { dropItem(it, res, 'closed'); continue; }
          if (now() < blockedUntil) { res.blocked = 'wait'; break; }
          const s = social();
          const lastWho = D.store.get(KEY.who);
          await ensureSocial();
          if (!s.on) { res.blocked = 'off'; schedule(2 * MIN); break; }
          const u = uid(), me = u || 'g';
          D.store.set(KEY.who, me);
          it = loadOut().items.find((x) => x.id === it.id);
          if (!it) continue;
          if (it.who === '?') {                                    // 쌓일 때 누구인지 몰랐다 — 마지막으로 확인한 사람과 같을 때만 지금 사람의 것으로 본다
            if (me !== 'g' && lastWho && lastWho !== me) { dropItem(it, res, 'ambiguous'); continue; }
            it = patch(it.id, (x) => { x.who = me; }) || it;
          }
          if (it.who !== me) {                                     // 다른 사람의 판: 손님이던 판은 로그인한 사람의 이름으로 보내지 않고 버린다. 계정의 판은 그 계정이 돌아올 때까지 둔다
            if (it.who === 'g') dropItem(it, res, 'ambiguous'); else skip[it.id] = 1;
            continue;
          }
          if (it.st === 's' || it.st === 'amb') {
            if (!u) { dropItem(it, res, 'ambiguous'); continue; }
            const rc = await reconcile(it);
            if (rc && rc.wait) { res.blocked = 'reconcile'; schedule(rc.wait + 500); break; }
            if (rc === 'drop') { dropItem(it, res, 'ambiguous'); continue; }
            if (rc === 'landed') { removeItem(it.id); mutOpts((a) => a.forEach((x) => { if (x.id === it.id && !x.ack) x.ack = serverNow(); })); res.sent++; continue; }
            it = patch(it.id, (x) => { x.st = 'q'; delete x.sentAt; delete x.lostAt; }) || it;       // 'again': 들어가지 않았다는 증거가 있다
          }
          // 내 점수판 숫자를 먼저 알아 둔다(답이 끊겼을 때 들어갔나를 이 숫자로 맞춘다)
          if (u && !(serverPts && serverPts.w === it.w)) await refresh({});
          const b = (u && serverPts && serverPts.w === it.w) ? serverPts.week : null;
          // 보내기 전에 '보내는 중'을 적어 둔다(이 호출이 끝나기 전에 페이지가 닫혀도 두 번 세지 않는다)
          it = patch(it.id, (x) => { x.st = 's'; x.sentAt = now(); x.b = b; delete x.lostAt; });
          if (!it) continue;
          leaseTake();
          const r = await sendItem(it, !!u);
          if (r.ok) { removeItem(it.id); ack(it, r.data || {}, !u); res.sent++; pledgedTried = false; continue; }
          const code = r.error;
          if (code === 'not_pledged' && u && !pledgedTried && localBloc()) {
            pledgedTried = true; patch(it.id, (x) => { x.st = 'q'; });
            const pr = await s.pledge(localBloc());
            if (pr.ok) continue;
            res.blocked = 'pledge'; schedule(2 * MIN); break;
          }
          if (code === 'net') {                                    // 보냈는지 모른다
            if (!u) { dropItem(it, res, 'ambiguous'); continue; }
            patch(it.id, (x) => { x.st = 'amb'; x.lostAt = now(); }); res.blocked = 'net'; blockedUntil = now() + 2 * MIN; blockedWhy = 'net'; schedule(2 * MIN); break;
          }
          if (code === 'off') {                                    // 연결이 없어 아예 못 보냈다 / 성채전 함수가 없다
            patch(it.id, (x) => { x.st = 'q'; delete x.sentAt; });
            if (r.why === 'net') { res.blocked = 'off'; schedule(2 * MIN); } else { state = 'off'; why = 'sql'; setNeg('sql', 30 * MIN); res.blocked = 'sql'; }
            break;
          }
          if (code === 'rate' || code === 'login' || (code === 'forbidden' && !u)) {   // 지금은 안 된다 — 남겨 둔다
            patch(it.id, (x) => { x.st = 'q'; delete x.sentAt; });
            blockedUntil = now() + (code === 'rate' ? 65000 : 5 * MIN); blockedWhy = code; res.blocked = code; schedule(code === 'rate' ? 66000 : 5 * MIN); break;
          }
          // 서버가 답하고 거절했다(closed·not_window·not_target·cap·suspended·no_profile·bad_arg·forbidden·not_pledged) — 다시 해도 같다
          dropItem(it, res, code);
        }
        return res;
      })().finally(() => { flushP = null; leaseDrop(); });
      return flushP;
    }

    /* ----- 쓰기: 선포 · 보강 · 방어진 ----- */
    async function wcall(name, args) {
      let r = await social().call(name, args, { auth: true, soft: true });
      if (!r.ok && r.error === 'not_pledged' && localBloc()) {
        const pr = await social().pledge(localBloc());
        if (pr.ok) r = await social().call(name, args, { auth: true, soft: true });
      }
      if (!r.ok && r.error === 'off' && r.why !== 'net') { state = 'off'; why = 'sql'; setNeg('sql', 30 * MIN); }
      return r;
    }
    async function vote(sec) {
      if (SECS.indexOf(sec) < 0) return fail(sec === 0 ? 'no_unvote' : 'bad_arg');
      const r = await wcall('szf_siege_vote', { p_sec: sec });
      if (!r.ok) return r;
      const d = r.data || {};
      if (view && isNum(d.target)) override = { w: view.week, sec: d.target, vote: d.sec | 0, at: now() };
      emit('siege:net', { kind: 'vote' });
      return { ok: true, sec: d.sec | 0, target: isNum(d.target) ? d.target : null };
    }
    async function fort(sec, units) {
      units = Math.floor(Number(units));
      if (SECS.indexOf(sec) < 0 || !(units >= 1 && units <= 30)) return fail('bad_arg');
      const r = await wcall('szf_siege_fort', { p_sec: sec, p_units: units });
      if (!r.ok) return r;
      const d = r.data || {};
      if (view) { const k = view.keeps.find((x) => x.sec === sec); if (k) k.fort = d.fort | 0; }
      emit('siege:net', { kind: 'fort' });
      return { ok: true, fort: d.fort | 0, cap: d.cap | 0, added: d.added | 0 };
    }
    async function preset(sec, p) {
      if (SECS.indexOf(sec) < 0 || !(p === 0 || p === 1 || p === 2)) return fail('bad_arg');
      const r = await wcall('szf_siege_preset', { p_sec: sec, p_preset: p });
      if (!r.ok) return r;
      if (view) { const k = view.keeps.find((x) => x.sec === sec); if (k) k.preset = p; }
      return { ok: true, sec, preset: p };
    }

    /* ----- 수령: 이 기기에서 한 번만 ----- */
    function paidHas(key) { const p = jget(D.store, KEY.paid); return !!(p && Array.isArray(p.keys) && p.keys.indexOf(key) >= 0); }
    function paidAdd(key) { const p = jget(D.store, KEY.paid) || { keys: [] }; if (p.keys.indexOf(key) < 0) p.keys.push(key); p.keys = p.keys.slice(-120); jset(D.store, KEY.paid, p); }
    const uKey = (k) => (uid() || '') + '|' + k;
    /** 참가 포드(+시즌 포드). {ok, pods, week} — 받은 것을 기기에 넣는 일은 부른 쪽(SZF.siege.claimMuster)이 한다 */
    async function claim(week) {
      week = Math.floor(Number(week));
      if (!(week >= 0)) return fail('bad_arg');
      const key = uKey('w:' + week);
      if (paidHas(key)) return fail('claimed');
      const r = await wcall('szf_siege_claim', { p_week: week });
      if (!r.ok) { if (r.error === 'claimed' || r.error === 'no_part') paidAdd(key); return r; }
      paidAdd(key);                                       // 보상을 넣기 전에 기억한다 — 어떻게 되든 두 번 주지 않는다
      const d = r.data || {};
      return { ok: true, week: d.week | 0, pods: d.pods | 0, bloc: d.bloc || null, muster: d.muster || null, season: d.season || null };
    }
    /** 하루 성채 몫. kday = 관제 시각 날짜 */
    async function keepShare(kday) {
      const key = uKey('s:' + kday);
      if (paidHas(key)) return fail('claimed');
      const r = await wcall('szf_keep_share', {});
      if (!r.ok) { if (r.error === 'claimed') paidAdd(key); return r; }
      paidAdd(key);
      return { ok: true, pods: (r.data && r.data.pods) | 0 };
    }

    /* ----- 화면이 읽는 것 ----- */
    const targetOverride = (week) => (override && override.w === week) ? override.sec : 0;
    const myVote = (week) => (override && override.w === week) ? override.vote : 0;
    /** 막대에 보이는 값. raw = 전황의 서버 값(×1000, 가려졌으면 null).
     *  아직 서버가 받았다는 답이 없는 내 점수는 얹는다. 답을 받은 점수는 '낸 때의 서버 값 + 내 점수' 를 바닥으로 삼아 max(서버, 바닥) — 서버 막대가 내 점수를 담았든 안 담았든
     *  두 번 세지 않고, 내려가지도 않는다. 서버 값이 내 점수를 담을 만큼 늦은 전황(요청한 때가 답보다 16초 뒤)이 오면 얹은 것을 거둔다(pruneOpts). */
    function bar(week, sec, side, raw) {
      if (!isNum(raw)) return raw;
      let add = 0, acked = 0, base = null, bat = Infinity;
      loadOpts().forEach((x) => {
        if (x.w !== week || x.sec !== sec || x.side !== side) return;
        if (x.ack) { acked += x.pts; if (isNum(x.bs) && x.ack < bat) { bat = x.ack; base = x.bs; } } else add += x.pts;
      });
      if (!acked) return raw + add * 1000;
      if (base === null) return raw + (acked + add) * 1000;
      return Math.max(raw, base + acked * 1000) + add * 1000;
    }
    const optimistic = (week, sec, side) => loadOpts().filter((x) => x.w === week && x.sec === sec && x.side === side).reduce((a, x) => a + x.pts, 0);
    function info() {
      const o = loadOut();
      const known = view && view.my;
      return {
        shared: state === 'on' || (state !== 'off' && !!view), state, why, loggedIn: !!uid(), watching,
        stale: !!view && now() - viewAt > 2 * GATE, ageMs: view ? now() - viewAt : null,
        outbox: o.items.length, skewMs: skewMs(), lastError: lastErr,
        pts: serverPts ? { w: serverPts.w, today: serverPts.today, week: serverPts.week, kd: serverPts.kd } : (known ? { w: view.week, today: view.my.pts_today | 0, week: view.my.pts_week | 0, kd: null } : null),
        opened: !!view && !D.store.get(KEY.open), started
      };
    }
    const ackOpened = () => { D.store.set(KEY.open, '1'); emit('siege:net', { kind: 'opened' }); };
    function errKey(code) {
      if (OWN_ERR.indexOf(code) >= 0) return 'sn.err.' + code;
      try { return social().err.key(code); } catch (e) { return 'sx.err.unknown'; }
    }
    function resetForTests() { view = null; state = 'unknown'; jset(D.store, KEY.opts, []); }

    return {
      V: 1, GATE, POT_MAX,
      isOn, state: () => ({ state, why }), uid, loggedIn: () => !!uid(),
      ready: async () => { try { await social().ready(); } catch (e) { /* 아래 */ } const r = await refresh(); return !!(r && r.ok && !r.off); },
      refresh, watch, view: () => view, viewFor, viewAt: () => viewAt, serverNow, skew: skewMs,
      enqueue, flush, outbox, guestInfo,
      vote, fort, preset, claim, keepShare,
      targetOverride, myVote, optimistic, bar, info, ackOpened, settled, finalPts: (w) => (isNum(hist[w]) ? hist[w] : null),
      err: { key: errKey, text: (c, l) => { const k = errKey(c); const lg = l || (SZF.lang || 'en'); const t = TX[lg] && TX[lg][k]; if (t) return t; try { return social().err.text(c, lg); } catch (e) { return ''; } } },
      text: (k, l) => { const lg = LANGS.indexOf(l) >= 0 ? l : (SZF.lang || 'en'); return (TX[lg] || TX.en)['sn.' + k] || ''; },
      _internal: { resetForTests, KEY, loadOut }
    };
  }

  SZF._siegeNetCreate = create;
  SZF.siegeNet = create();
  SZF.siegeNet.BLOCS = BLOCS; SZF.siegeNet.TEXT = TX;
  if (typeof module !== 'undefined' && module.exports) module.exports = SZF.siegeNet;
})();
