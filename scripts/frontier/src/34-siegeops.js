/* 34-siegeops.js - SZF.siege: 주간 성채전의 상태 있는 반쪽(컨트롤러). 원천 docs/spacez_frontier/SIEGE.md (v2).
 * DOM 없음. 상태는 SZF.save.commit 길로만 바꾸고(점수·보상·장부는 항상 같은 저장 한 번), 시간은 SZF.now() 로만 읽는다.
 * 규칙은 전부 SZFS(32-siege.js)와 SZFR(30-rules.js)에 있다 — 여기는 그 규칙을 저장·시계·보상에 이어 붙일 뿐이고, 화면은 viewModel() 하나만 읽는다.
 * 화면이 규칙을 다시 구현하지 않게: 점수·한도·목표·수비대·보상 계산은 모두 이 모듈의 함수가 한다.
 *
 * 1차(서버 없음): 세계는 이 기기 안에 있다. 전황·판정·성채 몫·맞춘 시계는 이 기기의 '나'만으로 계산된다(SIEGE §7).
 * 2차(서버 SQL 적용 뒤): 주마다 한 방식 — 기록(sg.pt[주].m)이 'lo' 기기 / 'sv' 서버(SIEGE §7). 서버 전황은 SZF.siegeNet(73-siegenet.js)이 가져온다.
 *   · 'sv' 주: 세계(주인·수비대·목표·점수·성채지기)는 서버 전황에서 읽고, 내 판은 기록에 먼저 적은 뒤 상자(outbox)로 올린다. 기기는 그 주를 판정하지도 보상하지도 않는다.
 *   · 'lo' 주: 1차와 한 글자도 다르지 않다. 서버로 아무것도 올리지 않는다.
 *   · 서버를 거치는 함수(vote · fort · setPreset · claimMuster · claimShare)는 'lo' 주에는 일반 객체를, 'sv' 주에는 Promise 를 돌려준다 — 언제나 await 로 받을 것.
 * 이음매(SEAM): worldNow() 와 isSv(주) 두 곳이 방식을 가른다.
 *
 * 공개 API (SZF.siege)
 *   available()                  SZFS 가 실려 있는가
 *   phase(ms?)                   {phase:'peace'|'siege'|'judged'|'clock', cal, week, season, dow, kday, nextAt, countdownMs, flightOk, lockInMs, hideNumbers, clock:{ok,reason}}
 *   tick()                       부팅·경로 변경·탭 복귀 때 부른다. 비축선 칸 켜기 · 밀린 주 판정(오래된 주부터) · 새 시즌 · 비축선 은행 · 가지치기. {judged:[주…], pods}
 *   acceptClock()                'ahead' 시계(마지막 확인보다 26주 넘게 앞)를 사람이 맞다고 확인한다
 *   target() / vote(sec)         이번 주 우리 목표 · 선포 한 표(평시만, 지난 성채전 3점 이상 낸 사람만, 0 = 표 거두기)
 *   fort(sec, units)             보강 — 합금 60 = 수비대 +1 (평시, 가진 성채 하나, 성채당 round(0.4·G)까지). 합금과 기록이 같은 저장
 *   stock(res, units, opts?)     비축 — 40 = 1점. 자원과 점수가 같은 저장. res = 'prp'|'aly'|'dat'. opts {side, sec}
 *   fleetStart(side, sec)        링크 워 성채판 시작 옵션 {ok, game:SZFR.newGame 옵션, drill, side, sec, week, plays}  (사람 = 좌석 0, 상대 = L2 봇)
 *   fleetResult(side, sec, won, live?)  함대전 결과를 적는다(평시면 모의 공성: 보상만)
 *   flightStart(side, sec, preset?)     {ok, id, spec, dest, meta, drill, preset} (preset 안 주면 돌파 = SZFS.presetFor(주, 섹터), 순찰 = -1) — SZF.flight.launch(id, thatObject) 에 그대로 넘긴다
 *   applyFlight(result)          비행 결과(서명 확인 · 계약 meta 로 귀속 · 중복 거절 · 판정 뒤 거절). 자원은 0 만큼 바뀐다
 *   drillDone(kind, won?)        평일 모의 공성 하루 한 번 작은 보상
 *   noteAct(kind?)               평일에 '한 일'이 있었다(비축선 칸). 임무 승리·링크 워 한 판은 저장의 숫자 변화로 스스로 알아챈다
 *   claimMuster()                막 끝난 주의 참가 포드 · claimShare() 하루 성채 몫 · ack(week?) 지난 주말 한 장을 봤다
 *   viewModel()                  화면이 읽는 모든 것(아래 모양)
 *   dev: { fly(side, sec) }      ?dev=siege 검수용
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};
  const Z = () => root.SZFS;
  const SECS = [2, 3, 4, 5];
  const BLOCS = ['commons', 'league', 'assembly', 'choir'];
  const RES = ['prp', 'aly', 'dat'];
  const FORT_COST = 60;          // 합금 60 = 수비대 +1 (SIEGE §3.1)
  const AHEAD_WEEKS = 26;        // 마지막으로 확인한 주보다 이만큼 넘게 앞서 있으면 사람에게 한 번 묻는다
  const DRILL_POD = 0.25;        // 모의 공성 하루 보상 = 포드의 4분의 1
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const S = () => SZF.save.get();
  const nowMs = () => SZF.now();
  const ECON = () => SZF.econ;
  const R = () => root.SZFR;

  /* ───────── 이음매 ───────── */
  const NET = () => (SZF.siegeNet || null);
  const recMode = (sg, week) => { const r = sg.pt[week]; return (r && (r.m === 'lo' || r.m === 'sv')) ? r.m : ''; };
  const viewOf = (week) => { const n = NET(); return n ? n.viewFor(week) : null; };
  // 그 주의 방식: 잠겼으면 그대로, 안 잠겼으면 서버 전황을 이미 받았을 때만 서버
  function isSv(week) { const m = recMode(S().sg, week); if (m) return m === 'sv'; const n = NET(); return !!(n && n.isOn() && n.viewFor(week)); }
  const lockTo = (week) => (isSv(week) ? 'sv' : 'lo');
  function lockIn(x, week, mode) { const rec = x.sg.pt[week] || (x.sg.pt[week] = Z().emptyWeek()); Z().lockMode(rec, mode); return rec; }
  const svKeep = (v, s) => { if (!v) return null; for (let i = 0; i < v.keeps.length; i++) if (v.keeps[i].sec === s) return v.keeps[i]; return null; };
  function svOwners(v) { const o = {}; SECS.forEach((s) => { const k = svKeep(v, s); o[s] = (k && k.owner) || null; }); return o; }
  function svHeld(v) { const h = {}; SECS.forEach((s) => { const k = svKeep(v, s); if (k && k.owner) h[s] = { b: k.owner }; }); return h; }
  function svWorld(v) {
    const held = {};
    SECS.forEach((s) => { const k = svKeep(v, s); if (k && k.owner) held[s] = { b: k.owner, since: Math.max(0, v.week - Math.max(1, k.weeks | 0)), k: 0, pre: '' }; });
    return { wk: v.last ? v.last.week : -1, held: held, kw: v.kw || {} };
  }
  function svResults(v) {
    const out = [];
    ((v && v.last && v.last.results) || []).forEach((r) => { if (r && r.owner) out.push({ sec: r.sec, week: v.last.week, prev: r.flipped ? (r.prev || '') : r.owner, owner: r.owner, flipped: !!r.flipped }); });
    return out;
  }
  const localWorld = () => { const g = S().sg; return { wk: g.wk, held: g.held, kw: g.kw }; };
  // SEAM: 지금 화면이 읽는 세계 {wk, held, kw}. 서버 방식 주에는 서버 전황이 이 자리를 채운다.
  function worldNow() {
    const ph = phase(), v = isSv(ph.week) ? viewOf(ph.week) : (staleView(ph.week));
    return v ? svWorld(v) : localWorld();
  }
  // 새 주의 전황을 아직 못 받았는데(연결이 없는 월요일 …) 지난 서버 방식 주의 전황을 갖고 있으면, 빈 기기 세계 대신 그것을 '어제 소식'으로 보여 준다(그 주를 잠그지는 않는다)
  function staleView(week) {
    const n = NET();
    if (!n || recMode(S().sg, week) || isSv(week)) return null;
    const v = n.view();
    return (v && isNum(v.week) && v.week < week && recMode(S().sg, v.week) === 'sv') ? v : null;
  }
  // 서버 방식 주의 '지난 주말'(서버가 마지막으로 판정한 주). 그 주가 기기 방식으로 잠겨 있었으면 서버 것을 쓰지 않는다
  function lastShared() {
    const ph = phase();
    if (!isSv(ph.week)) return null;
    const v = viewOf(ph.week);
    if (!v || !v.last || recMode(S().sg, v.last.week) === 'lo') return null;
    return { v: v, week: v.last.week };
  }
  const resolved = (o) => Promise.resolve(o);

  const available = () => !!(Z() && ECON());

  /* ───────── 시계 · 단계 ───────── */
  const lastJudgeable = (cal) => (cal.phase === 'judged' ? cal.week : cal.week - 1);
  function clockOf(cal, sg) {
    if (!Z().effWeek(cal.week, sg.hw, false).ok) return { ok: false, reason: 'clock' };                 // 마지막 확인보다 뒤
    if (sg.hw > 0 && cal.week > sg.hw + AHEAD_WEEKS) return { ok: false, reason: 'ahead' };
    return { ok: true, reason: '' };
  }
  function phase(ms) {
    ms = (ms === undefined) ? nowMs() : ms;
    const sg = S().sg, K = Z().K, n = NET();
    // 서버 방식 주는 서버 시각(= 기기 시계 + 전황을 받을 때 잰 오차)으로 단계를 센다 — 기기 시계를 앞으로 돌려도 공유 세계는 안 움직인다
    const sk = n ? n.skew() : 0;
    let cal = null, shared = false;
    if (sk) { const c2 = Z().phaseAt(ms + sk); if (isSv(c2.week)) { cal = c2; shared = true; } }
    if (!cal) { cal = Z().phaseAt(ms); shared = isSv(cal.week); }
    const clock = shared ? { ok: true, reason: '' } : clockOf(cal, sg);
    const t = shared ? ms + sk : ms;
    return {
      phase: clock.ok ? cal.phase : 'clock', cal: cal.phase, week: cal.week, season: Z().seasonOf(cal.week), dow: cal.dow, kday: cal.kday,
      nextAt: shared ? cal.nextAt - sk : cal.nextAt, countdownMs: Math.max(0, cal.nextAt - t), flightOk: clock.ok && cal.flightOk,
      lockInMs: cal.phase === 'siege' ? Math.max(0, Z().judgeMs(cal.week) - K.FLIGHT_LOCK_MS - t) : 0,
      hideNumbers: !!cal.hideNumbers, clock, calendar: cal, shared: shared
    };
  }
  function acceptClock() {
    const ph = phase();
    if (ph.clock.ok || ph.clock.reason !== 'ahead') return { ok: false };
    SZF.save.commit((x) => { x.sg.hw = ph.week; });
    return { ok: true };
  }

  /* ───────── 소속 · 목표 ───────── */
  function blocAt(k) {
    const b = S().bloc;
    const id = (b.next && k >= b.eff) ? b.next : b.id;
    if (!id) return null;
    if (b.n === 0 && b.since > k) return null;       // 그 주에는 아직 등록 전이었다
    return id;
  }
  const blocIndex = (b) => BLOCS.indexOf(b);
  const sanitizeSg = (sg) => Z().sanitize(sg);
  function weekRec(sg, week) { return sg.pt[week] || null; }
  const dayArr = (rec, kday) => (rec && rec.d && Array.isArray(rec.d[kday]) && rec.d[kday].length === 5) ? rec.d[kday] : [0, 0, 0, 0, 0];

  function eligibleVoter(sg, week) {
    if (isSv(week)) { const v = viewOf(week); return !!(v && v.my && (v.my.can_vote || v.my.voted)); }
    const prev = weekRec(sg, week - 1); return !!prev && Z().weekTotal(prev) >= 3;
  }
  // 그 주 판정이 이미 끝났으면(일 22:00 이후) 새 주인이 아니라 '판정 전' 세계로 되돌려 본다 — 목표는 그 주말에 실제로 겨룬 것이어야 한다.
  // 이어받은 성채는 since 가 그 주이고 pre 에 넘겨준 쪽이 적혀 있다
  function preWorld(sg, week) {
    if (!(sg.wk >= week)) return { wk: sg.wk, held: sg.held, kw: sg.kw };
    const held = {};
    SECS.forEach((s) => {
      const h = sg.held[s];
      if (!h) return;
      if (h.since === week) { if (h.pre) held[s] = { b: h.pre, since: 0, k: 0, pre: '' }; }
      else held[s] = h;
    });
    return { wk: week - 1, held: held, kw: sg.kw };
  }
  // 서버 방식 주의 목표: 성채전 중에는 서버가 얼린 값, 평시에는 내 표가 반영된 임시 목표(로그인), 손님은 기기의 같은 식(표 없는 자동 목표)
  function svTarget(week, bloc) {
    const v = viewOf(week);
    if (!v || !NET()) return null;
    const my = v.my || {};
    if (v.phase !== 'peace' && v.targets && SECS.indexOf(+v.targets[bloc]) >= 0) return +v.targets[bloc];
    const ov = NET().targetOverride(week);
    if (ov && my.bloc === bloc) return ov;
    if (my.bloc === bloc && SECS.indexOf(my.target) >= 0) return my.target;
    const bi = blocIndex(bloc);
    return bi < 0 ? null : (Z().autoTarget(week, bi, svOwners(v)) || null);
  }
  function targetOf(sg, week, bloc) {
    if (!bloc) return null;
    if (isSv(week)) return svTarget(week, bloc);
    const world = preWorld(sg, week);
    const votes = {};
    if (sg.vote.w === week && sg.vote.sec && eligibleVoter(sg, week)) votes[sg.vote.sec] = 1;
    const t = Z().pickTarget(votes, { week: week, blocIndex: blocIndex(bloc), world: world });
    return t || null;
  }
  function ownersOf(sg, week) {
    if (isSv(week)) { const v = viewOf(week); return v ? svOwners(v) : { 2: null, 3: null, 4: null, 5: null }; }
    return Z().effectiveOwners({ wk: sg.wk, held: sg.held, kw: sg.kw }, week);
  }
  function target() { const ph = phase(); return targetOf(S().sg, ph.week, ECON().bloc()); }

  // 확인하기 전에 다른 탭이 저장한 것부터 받는다(두 번 받기·두 번 내기 방지). 'save' 가 한 번 나갈 수 있다
  const fresh = () => { try { SZF.save.sync(); } catch (e) { /* 현재 캐시로 */ } };

  function vote(sec) {
    if (!available()) return { ok: false, reason: 'nosiege' };
    const ph = phase(), bloc = ECON().bloc(), sg = S().sg;
    if (!ph.clock.ok) return { ok: false, reason: 'clock' };
    if (!bloc) return { ok: false, reason: 'not_pledged' };
    if (ph.cal !== 'peace') return { ok: false, reason: 'closed' };
    const sv = isSv(ph.week);
    if (sec === 0 || sec === null) { if (sv) return { ok: false, reason: 'no_unvote' }; SZF.save.commit((x) => { x.sg.vote = { w: -1, sec: 0 }; }); return { ok: true, sec: 0 }; }
    if (SECS.indexOf(sec) < 0) return { ok: false, reason: 'bad' };
    if (ownersOf(sg, ph.week)[sec] === bloc) return { ok: false, reason: 'own_keep' };
    if (sv) {                                              // 서버가 정한다 — 손님은 표가 없다
      if (!NET().loggedIn()) return { ok: false, reason: 'login' };
      return NET().vote(sec).then((r) => (r.ok ? { ok: true, sec: r.sec, target: r.target } : { ok: false, reason: r.error, error: r.error }));
    }
    if (!eligibleVoter(sg, ph.week)) return { ok: false, reason: 'no_vote' };
    SZF.save.commit((x) => { x.sg.vote = { w: ph.week, sec: sec }; lockIn(x, ph.week, 'lo'); });
    return { ok: true, sec: sec };
  }

  /* ───────── 점수 적기 (한 곳) ───────── */
  // src: addPoints 의 src(kind, side, sec …). o: { week, kday, extra(x, res) }. 같은 저장 한 번에 기록 · 시계 최고값 · extra 를 적는다.
  function book(src, o) {
    o = o || {};
    const bad = (reason) => ({ ok: false, added: 0, reason: reason, today: 0, week: 0 });
    if (!available()) return bad('nosiege');
    const ph = phase();
    if (!ph.clock.ok) return bad('clock');
    const week = o.week !== undefined ? o.week : ph.week, kday = o.kday !== undefined ? o.kday : ph.kday;
    if (ph.cal === 'judged' || week < ph.week) return bad('closed');
    if (ph.cal !== 'siege' || week !== ph.week) return bad('not_window');
    let res = null;
    const want = lockTo(week);
    try { SZF.save.commit((x) => {
      const sg = x.sg;
      const rec = sg.pt[week] ? sg.pt[week] : Z().emptyWeek();
      Z().lockMode(rec, want);
      res = Z().addPoints(rec, kday, src, { week: week });
      if (res.reason !== 'bad' && res.reason !== 'not_window' && res.reason !== 'closed') sg.pt[week] = rec;
      sg.hw = Z().effWeek(ph.week, sg.hw, true).hw;
      if (typeof o.extra === 'function') o.extra(x, res);
    }); } catch (e) { return bad(e && e.szfReason ? e.szfReason : 'fail'); }       // extra 가 던지면 저장이 통째로 되돌아간다(점수도 자원도 안 바뀐다)
    const okb = res.reason !== 'bad' && res.reason !== 'not_window' && res.reason !== 'closed';
    // 서버 방식 주: 기록에 먼저 적었으니 이제 상자에 넣는다(서버가 보는 것은 {종류, 이겼는가, 별/점수}뿐)
    const rec2 = S().sg.pt[week];
    if (okb && res.added > 0 && rec2 && rec2.m === 'sv' && NET()) {
      const k = src.kind;
      NET().enqueue({ w: week, k: kday, side: src.side, sec: src.sec, kind: k, won: (k === 'fleet' || k === 'fleet_live' || k === 'flight') ? !!src.won : null,
        stars: k === 'flight' ? (src.stars | 0) : (k === 'stock' ? res.added : (k === 'convoy' ? (src.pips | 0) : 0)), pts: res.added });
    }
    return { ok: okb, added: res.added, reason: res.reason, today: res.today, week: res.week, mode: rec2 ? rec2.m : '' };
  }
  // 기본 편·성채: 목표가 있으면 공격, 없으면(네 곳을 다 쥐었다) 가진 첫 성채의 방어
  function defaultSide(sg, week, bloc) {
    const t = targetOf(sg, week, bloc);
    if (t) return { side: 'a', sec: t };
    const o = ownersOf(sg, week);
    const mine = SECS.filter((s) => o[s] === bloc);
    return mine.length ? { side: 'd', sec: mine[0] } : null;
  }

  /* ───────── 비축 · 보강 ───────── */
  function stock(res, units, opts) {
    opts = opts || {};
    if (!available()) return { ok: false, reason: 'nosiege' };
    fresh();
    if (RES.indexOf(res) < 0) return { ok: false, reason: 'bad' };
    const bloc = ECON().bloc();
    if (!bloc) return { ok: false, reason: 'not_pledged' };
    const ph = phase();
    const sg = S().sg;
    const def = (opts.side && opts.sec) ? { side: opts.side, sec: opts.sec } : defaultSide(sg, ph.week, bloc);
    if (!def) return { ok: false, reason: 'no_keep' };
    if (ph.cal === 'siege') { const why = sideOk(ph, sg, bloc, def.side, def.sec); if (why) return { ok: false, reason: why }; }
    const U = Z().K.PTS.stockUnits;
    const have = S().res[res];
    const n = Math.min(Math.floor(num0(units) / U), Math.floor(have / U));
    if (n <= 0) return { ok: false, reason: have < U ? 'short' : 'bad' };
    let spent = 0;
    const r = book({ kind: 'stock', side: def.side, sec: def.sec, units: n * U }, {
      extra: (x, pr) => {
        if (pr.added <= 0) return;
        spent = pr.added * U;
        // 다른 탭이 그 사이 자원을 썼을 수 있다 — 낼 수 없으면 점수째 되돌린다(R4)
        if (!(x.res[res] >= spent)) { const e = new Error('short'); e.szfReason = 'short'; throw e; }
        x.res[res] -= spent;
      }
    });
    return Object.assign({}, r, { spent: r.ok ? spent : 0, res: res, pts: r.added, side: def.side, sec: def.sec });
  }
  const num0 = (v) => (isNum(v) ? v : 0);

  function fortRoom(sg, week, sec) {
    const cap = Z().fortCap(Z().K.G.unknown);
    const f = sg.fort;
    if (f.w === week && f.sec !== sec) return { cap: cap, used: f.n, room: 0, other: true };
    const used = f.w === week ? f.n : 0;
    return { cap: cap, used: used, room: Math.max(0, cap - used), other: false };
  }
  // 서버 방식 보강: 서버는 합금을 받지 않는다(연합 합계가 한도까지만 오른다). 기기는 서버가 받아 준 만큼(60 = 1)만 합금을 쓴다 — 서버가 답한 뒤 한 번에
  function svFortRoom(v, sec) {
    const k = svKeep(v, sec), cap = Z().fortCap(v && isNum(v.g) ? v.g : Z().K.G.unknown), used = (k && k.owner) ? (k.fort | 0) : 0;
    return { cap: cap, used: used, room: Math.max(0, cap - used) };
  }
  let fortBusy = false;
  function fortSv(ph, sec, units) {
    const v = viewOf(ph.week);
    if (!v) return resolved({ ok: false, reason: 'net' });
    if (fortBusy) return resolved({ ok: false, reason: 'busy' });           // 한 번에 하나 — 두 번 눌러 합금을 덜 내는 일이 없게
    if (!NET().loggedIn()) return resolved({ ok: false, reason: 'login' });
    const fr = svFortRoom(v, sec);
    const n = Math.min(Math.max(0, Math.floor(num0(units))), fr.room, Math.floor(S().res.aly / FORT_COST), 30);
    if (n <= 0) return resolved({ ok: false, reason: fr.room <= 0 ? 'cap' : (S().res.aly < FORT_COST ? 'short' : 'bad') });
    fortBusy = true;
    return NET().fort(sec, n).then((r) => {
      fortBusy = false;
      if (!r.ok) return { ok: false, reason: r.error, error: r.error };
      const cost = r.added * FORT_COST;
      SZF.save.commit((x) => { x.res.aly = Math.max(0, x.res.aly - cost); });
      return { ok: true, added: r.added, total: r.fort, spent: cost, cap: r.cap };
    }, (e) => { fortBusy = false; return { ok: false, reason: 'net' }; });
  }
  function setPreset(sec, p) {
    const ph = phase();
    if (!available() || !isSv(ph.week)) return resolved({ ok: false, reason: 'nosiege' });
    if (ph.cal !== 'peace') return resolved({ ok: false, reason: 'closed' });
    const v = viewOf(ph.week);
    if (!v || !v.my || (v.my.keeper_of || []).indexOf(sec) < 0) return resolved({ ok: false, reason: 'not_keeper' });
    return NET().preset(sec, p).then((r) => (r.ok ? { ok: true, sec: sec, preset: p } : { ok: false, reason: r.error, error: r.error }));
  }
  function fort(sec, units) {
    if (!available()) return { ok: false, reason: 'nosiege' };
    fresh();
    const ph = phase(), bloc = ECON().bloc(), sg = S().sg;
    if (!ph.clock.ok) return { ok: false, reason: 'clock' };
    if (!bloc) return { ok: false, reason: 'not_pledged' };
    if (ph.cal !== 'peace') return { ok: false, reason: 'closed' };
    if (SECS.indexOf(sec) < 0) return { ok: false, reason: 'bad' };
    if (ownersOf(sg, ph.week)[sec] !== bloc) return { ok: false, reason: 'not_owner' };
    if (isSv(ph.week)) return fortSv(ph, sec, units);
    const fr = fortRoom(sg, ph.week, sec);
    if (fr.other) return { ok: false, reason: 'one_keep' };
    const n = Math.min(Math.max(0, Math.floor(num0(units))), fr.room, Math.floor(S().res.aly / FORT_COST));
    if (n <= 0) return { ok: false, reason: fr.room <= 0 ? 'cap' : (S().res.aly < FORT_COST ? 'short' : 'bad') };
    let short = false;
    SZF.save.commit((x) => {
      if (!(x.res.aly >= n * FORT_COST)) { short = true; return; }       // 다른 탭이 그 사이 합금을 썼다
      x.res.aly -= n * FORT_COST;
      x.sg.fort = { w: ph.week, sec: sec, n: fr.used + n };
      lockIn(x, ph.week, 'lo');
    });
    if (short) return { ok: false, reason: 'short' };
    return { ok: true, added: n, total: fr.used + n, spent: n * FORT_COST, cap: fr.cap };
  }

  /* ───────── 함대전 ───────── */
  function opponentBloc(side, sec, week, mine, sg) {
    const owners = ownersOf(sg, week);
    if (side === 'a') return (owners[sec] && owners[sec] !== mine) ? owners[sec] : 'free';
    for (let i = 0; i < BLOCS.length; i++) if (BLOCS[i] !== mine && Z().autoTarget(week, i, owners) === sec) return BLOCS[i];
    return 'free';
  }
  // 이 편·성채를 지금 눌러도 되는가 — 주말에는 우리 목표(공격)·우리 성채(방어)만, 평일 모의 공성은 아무 성채
  function sideOk(ph, sg, bloc, side, sec) {
    if (side !== 'a' && side !== 'd') return 'bad';
    if (SECS.indexOf(sec) < 0) return 'bad';
    if (ph.cal === 'peace') return '';
    if (side === 'a') return targetOf(sg, ph.week, bloc) === sec ? '' : 'not_target';
    return ownersOf(sg, ph.week)[sec] === bloc ? '' : 'not_owner';
  }
  function fleetStart(side, sec) {
    if (!available() || !R()) return { ok: false, reason: 'nosiege' };
    const ph = phase(), bloc = ECON().bloc(), sg = S().sg;
    if (!ph.clock.ok) return { ok: false, reason: 'clock' };
    if (!bloc) return { ok: false, reason: 'not_pledged' };
    if (ph.cal === 'judged') return { ok: false, reason: 'closed' };
    const why = sideOk(ph, sg, bloc, side, sec);
    if (why) return { ok: false, reason: why };
    const drill = ph.cal === 'peace';
    const plays = dayArr(weekRec(sg, ph.week), ph.kday)[1];
    if (!drill && plays >= Z().K.PTS.fleetPlays) return { ok: false, reason: 'limit', plays: plays };
    const seed = 1 + Z().fnv1a32('ms|' + ph.week + '|' + sec + '|' + side + '|' + plays + '|' + (drill ? 'd' : 's')) % 2147483000;
    const game = { map: 'ms', att: side === 'a' ? 0 : 1, rounds: 8, seed: seed, seats: [{ bloc: bloc }, { bot: 2, bloc: opponentBloc(side, sec, ph.week, bloc, sg) }] };
    return { ok: true, game: game, drill: drill, side: side, sec: sec, week: ph.week, kday: ph.kday, plays: plays };
  }
  // st = 끝난 SZFR 상태 · seat = 사람 좌석(0)
  function fleetWon(st, seat) { const w = R().winner(st); return !!w && w.seat === (seat | 0); }
  function fleetResult(side, sec, won, live) {
    if (!available()) return { ok: false, reason: 'nosiege' };
    const ph = phase(), bloc = ECON().bloc(), sg = S().sg;
    if (!bloc) return { ok: false, reason: 'not_pledged' };
    if (ph.cal === 'peace' && ph.clock.ok) return Object.assign({ drill: true }, drillDone('fleet', !!won));
    const why = sideOk(ph, sg, bloc, side, sec);
    if (why) return { ok: false, reason: why };
    return book({ kind: live ? 'fleet_live' : 'fleet', side: side, sec: sec, won: !!won }, {});
  }

  /* ───────── 비행 ───────── */
  function flightStart(side, sec, preset) {
    if (!available()) return { ok: false, reason: 'nosiege' };
    const ph = phase(), bloc = ECON().bloc(), sg = S().sg;
    if (!ph.clock.ok) return { ok: false, reason: 'clock' };
    if (!bloc) return { ok: false, reason: 'not_pledged' };
    if (ph.cal === 'judged') return { ok: false, reason: 'closed' };
    const why = sideOk(ph, sg, bloc, side, sec);
    if (why) return { ok: false, reason: why };
    const drill = ph.cal === 'peace';
    if (!drill) {
      if (!ph.flightOk) return { ok: false, reason: 'locked' };
      if (dayArr(weekRec(sg, ph.week), ph.kday)[3] >= 1 + Z().K.PTS.flightRepeats) return { ok: false, reason: 'limit' };
    }
    const open = S().sec.open;
    // 방어진: 돌파는 (주, 섹터)로 정해지는 번호(안 고르면). 1차에는 고르는 사람이 없다 — 내가 쥔 성채는 돌파할 일이 없다. 순찰에는 방어진이 없다
    const kv = isSv(ph.week) ? svKeep(viewOf(ph.week), sec) : null;     // 서버 방식 주: 성채지기가 고른 방어진
    const pre = side === 'a' ? (preset === undefined || preset === null ? ((kv && kv.owner && isNum(kv.preset)) ? kv.preset : Z().presetFor(ph.week, sec)) : preset) : -1;
    const spec = Z().flightSpec({ sec: sec, open: open, week: ph.week, side: side, preset: pre });
    const K = Z().K.FLIGHT, tier = Math.min(5, Math.min(sec, Math.max(1, open)));
    const keep = SZF.data && SZF.data.KEEPS && SZF.data.KEEPS['k' + sec];
    const dest = { scene: keep ? keep.scene : '', name: keep ? keep.name : { ko: 'k' + sec, en: 'k' + sec } };
    const meta = { sg: { w: ph.week, k: ph.kday, side: side, sec: sec, d: drill ? 1 : 0, n: K.tiers[tier].gz } };
    return { ok: true, id: spec.id, spec: spec, dest: dest, meta: meta, drill: drill, side: side, sec: sec, week: ph.week, preset: pre };
  }
  // 엔진이 만든 사실로 별을 센다. 돌파: 성공 1 + 하트 2 이상 + 무피격. 순찰: 성공 1 + 스침 ceil(1.5n) + 스침 2n (20-data.js starsFor 의 gz 와 같다)
  function starsOf(side, n, r) {
    const st = r.stats || {};
    if (side === 'd') { const g = isNum(st.graze) ? st.graze : 0; return 1 + (g >= Math.ceil(1.5 * n) ? 1 : 0) + (g >= 2 * n ? 1 : 0); }
    return 1 + ((isNum(r.hearts) && r.hearts >= 2) ? 1 : 0) + ((isNum(st.hits) && st.hits === 0) ? 1 : 0);
  }
  const sg0f = () => S().sg;
  function seenKey(run) { return 'k:' + run; }
  function markSeen(x, run) { x.seen.push(seenKey(run)); x.seen = x.seen.slice(-8); }
  function applyFlight(r) {
    const out = { ok: false, siege: true, won: false, dup: false, invalid: false, noop: false, added: 0, reason: '', id: '', side: '', sec: 0, stars: 0, drill: false, gained: { prp: 0, aly: 0, dat: 0 }, unlocked: [], daily: false, newStars: 0, first: false };
    if (!r || typeof r !== 'object' || typeof r.run !== 'string' || !r.run || typeof r.id !== 'string') { out.invalid = true; return out; }
    const m0 = /^k([2-5])$/.exec(r.id);
    if (!available() || !m0 || !ECON().verifySig(r)) { out.invalid = true; return out; }
    out.id = r.id; out.sec = +m0[1]; out.won = !!r.won;
    fresh();
    if (S().seen.indexOf(seenKey(r.run)) >= 0) { out.dup = true; ECON().clearPending(r.run); return out; }
    // 엔진이 계약을 거절했거나 스스로 나간 판은 비행으로 세지 않는다
    if (!r.won && (r.reason === 'cv' || r.reason === 'quit')) {
      SZF.save.commit((x) => { markSeen(x, r.run); });
      ECON().clearPending(r.run);
      out.ok = true; out.noop = true; return out;
    }
    // 귀속: 계약 장부(meta)의 주·날. 장부가 사라졌으면(저장소 청소) 시드로 이번 주 항로를 찾는다
    let mm = null;
    const meta = ECON().metaOf(r.run);
    if (meta && meta.sg && meta.id === r.id && meta.seed === r.seed) mm = meta.sg;
    const ph = phase();
    if (!mm) {
      const bl = ECON().bloc();
      ['a', 'd'].forEach((side) => {
        if (!mm && bl && !sideOk(ph, sg0f(), bl, side, out.sec) && Z().flightSpec({ sec: out.sec, open: S().sec.open, week: ph.week, side: side }).seed === r.seed) {
          mm = { w: ph.week, k: ph.kday, side: side, sec: out.sec, d: ph.cal === 'siege' ? 0 : 1, n: Z().K.FLIGHT.tiers[Math.min(5, Math.min(out.sec, Math.max(1, S().sec.open)))].gz };
        }
      });
    }
    if (!mm || mm.sec !== out.sec || (mm.side !== 'a' && mm.side !== 'd') || !isNum(mm.w) || !isNum(mm.k)) {
      SZF.save.commit((x) => { markSeen(x, r.run); });
      ECON().clearPending(r.run);
      out.invalid = true; return out;
    }
    out.side = mm.side; out.drill = !!mm.d;
    out.stars = r.won ? starsOf(mm.side, mm.n | 0, r) : 0;
    if (out.drill) {
      const dr = drillDone('flight', !!r.won, { run: r.run });
      out.ok = true; out.added = 0; out.reason = dr.ok ? '' : dr.reason; out.gained = dr.gained || out.gained;
      if (!dr.marked) SZF.save.commit((x) => { markSeen(x, r.run); });
      ECON().clearPending(r.run);
      return out;
    }
    const b = book({ kind: 'flight', side: mm.side, sec: mm.sec, won: !!r.won, stars: out.stars }, { week: mm.w, kday: mm.k, extra: (x) => { markSeen(x, r.run); } });
    if (b.reason === 'closed' || b.reason === 'not_window' || b.reason === 'clock' || b.reason === 'bad' || b.reason === 'nosiege') SZF.save.commit((x) => { markSeen(x, r.run); });
    ECON().clearPending(r.run);
    out.ok = true; out.added = b.added; out.reason = b.reason;
    return out;
  }

  /* ───────── 모의 공성 (평일, 영토 영향 없음) ───────── */
  function drillDone(kind, won, o) {
    fresh();
    const ph = phase();
    if (!available() || !ph.clock.ok) return { ok: false, reason: 'clock' };
    if (ph.cal !== 'peace') return { ok: false, reason: 'not_window' };
    if (kind === 'flight' && !won) return { ok: false, reason: 'fail' };
    if (S().sg.drill >= ph.kday) return { ok: false, reason: 'done' };
    const g = ECON().podRes(DRILL_POD);
    let got = null;
    SZF.save.commit((x) => { got = ECON().grantInto(x, g); x.sg.drill = ph.kday; x.sg.hw = Z().effWeek(ph.week, x.sg.hw, true).hw; if (o && o.run) markSeen(x, o.run); });
    return { ok: true, gained: got, marked: !!(o && o.run) };
  }

  /* ───────── 비축선 ───────── */
  let base = null;   // 저장의 숫자 변화로 '한 일'을 알아챈다(메모리뿐 — 새로 열면 지금 값이 기준)
  let scanning = false;
  const counters = () => ({ wins: S().stats.wins | 0, sk: ((S().war && S().war.sk && S().war.sk.w) | 0) + ((S().war && S().war.sk && S().war.sk.l) | 0) });
  function scanActs() {
    if (scanning || !available()) return;
    scanning = true;
    try {
      const c = counters();
      if (!base) { base = c; return; }
      const act = c.wins > base.wins || c.sk > base.sk;
      base = c;
      if (act) noteAct('auto');
    } finally { scanning = false; }
  }
  function noteAct(kind) {
    if (!available()) return { ok: false };
    const ph = phase();
    if (!ph.clock.ok || ph.cal !== 'peace' || ph.dow > 4) return { ok: false, reason: 'not_window' };
    const cv = S().sg.convoy;
    const bits = (cv.w === ph.week) ? cv.bits : 0;
    if (bits & (1 << ph.dow)) return { ok: true, already: true, pips: Z().convoyPips(bits) };
    SZF.save.commit((x) => { const c = x.sg.convoy; const b = (c.w === ph.week) ? c.bits : 0; x.sg.convoy = { w: ph.week, bits: b | (1 << ph.dow) }; });
    return { ok: true, pips: Z().convoyPips(S().sg.convoy.bits) };
  }
  function bankConvoy(ph, bloc) {
    const sg = S().sg;
    if (!bloc || ph.cal !== 'siege' || sg.convoy.w !== ph.week) return;
    // 비축선은 사람이 누른 일이 아니라 부팅 때 저절로 적힌다 — 켜짐/꺼짐이 가려지기 전에는 그 주를 기기 방식으로 잠그지 않는다(서버가 켜지면 서버 방식, 꺼진 것이 확인되면 그때 적는다)
    if (!recMode(sg, ph.week) && !viewOf(ph.week) && NET() && !NET().settled()) return;
    const pips = Z().convoyPips(sg.convoy.bits);
    const rec = weekRec(sg, ph.week);
    if (pips <= 0 || (rec && (rec.cv | 0) > 0)) return;
    const def = defaultSide(sg, ph.week, bloc);
    if (!def) return;
    book({ kind: 'convoy', side: def.side, sec: def.sec, pips: pips }, {});
  }

  /* ───────── 판정 · 새 시즌 · 보상 ───────── */
  // 마지막으로 판정한 주 K 의 결과를 세계(held)에서 되살린다. musterPods 가 읽는 칸(sec, prev, owner, flipped)만 같다.
  function resultsFrom(world, k) {
    const out = [];
    SECS.forEach((s) => {
      const h = world.held && world.held[s];
      if (!h || !h.b) return;
      const flipped = h.since === k;
      out.push({ sec: s, week: k, prev: flipped ? (h.pre || '') : h.b, owner: h.b, flipped: flipped });
    });
    return out;
  }
  const claimed = (sg, k) => sg.claim.indexOf(k) >= 0;
  // svOpts 가 있을 때만 서버 방식 주를 센다(손님: 서버가 정한 결과로 기기에서 센다). 기기 판정 길은 서버 방식 주에 포드를 주지 않는다
  function musterOf(sg, k, bloc, results, svOpts) {
    if (!bloc || k < 0 || claimed(sg, k)) return { pods: 0, base: 0, bonus: 0, support: 0 };
    const rec = weekRec(sg, k);
    if (!rec || (rec.m === 'sv' && !svOpts)) return { pods: 0, base: 0, bonus: 0, support: 0 };
    return Z().musterPods(rec, bloc, results, svOpts && svOpts.support ? { support: true } : {});
  }
  function myFor(sg, k, bloc) {
    const rec = weekRec(sg, k);
    const sp = rec ? Z().splitOf(rec) : { a: {}, d: {} };
    let target = 0;
    const ak = Object.keys(sp.a);
    if (ak.length) target = +ak[0];
    else if (sg.vote.w === k && sg.vote.sec && eligibleVoter(sg, k)) target = sg.vote.sec;
    const fort = {};
    if (sg.fort.w === k && sg.fort.sec && sg.fort.n > 0) fort[sg.fort.sec] = sg.fort.n;
    return { bloc: bloc, target: target, a: sp.a, d: sp.d, fort: fort };
  }
  // 가지치기는 '확인된' 시계(sg.hw)를 기준으로, 그 시즌 첫 주까지는 남긴다 — 시계가 몇 주 앞섰다 돌아와도 기록이 남아 세계를 다시 짤 수 있다(R1)
  function pruneSg(sg, week) {
    const anchor = sg.hw > 0 ? Math.min(week, sg.hw) : week;
    const cut = Math.min(anchor - 3, anchor - (anchor % Z().K.SEASON_WEEKS));
    Object.keys(sg.pt).forEach((k) => { if (+k < cut) delete sg.pt[k]; });
    sg.claim = sg.claim.slice(-Z().K.SAVE.claims);
  }
  function judgePending(ph, out) {
    let sg0 = S().sg;
    const toWeek = lastJudgeable(ph);
    if (toWeek < 0 || sg0.wk >= toWeek) return;
    // 서버 방식 주는 기기가 판정하지도 보상하지도 않는다. 그 주에서 기기 안 세계는 끝난다(서버가 켜지는 주에 새 시즌 — SIEGE §7) — 뒤의 기기 방식 주는 빈 세계에서 다시 센다
    let svLast = -1;
    Object.keys(sg0.pt).forEach((k) => { if (+k > sg0.wk && +k <= toWeek && sg0.pt[k] && sg0.pt[k].m === 'sv') svLast = Math.max(svLast, +k); });
    if (svLast >= 0) {
      const wPrev = sg0.wk, bPrev = blocAt(wPrev), rPrev = resultsFrom({ wk: sg0.wk, held: sg0.held, kw: sg0.kw }, wPrev);
      SZF.save.commit((x) => {
        const sg = x.sg;
        if (sg.wk >= svLast) return;
        if (wPrev >= 0 && sg.wk === wPrev) {                // 마지막으로 기기가 판정한 주의 참가 포드는 이 자리에서 마저 받는다
          const m = musterOf(sg, wPrev, bPrev, rPrev);
          if (m.pods > 0) { ECON().grantInto(x, ECON().podRes(m.pods)); sg.claim.push(wPrev); out.pods = (out.pods | 0) + m.pods; }
        }
        sg.wk = svLast; sg.held = {}; sg.kw = {};
      });
      sg0 = S().sg;
      if (sg0.wk >= toWeek) return;
    }
    const world0 = { wk: sg0.wk, held: sg0.held, kw: sg0.kw };
    // 판정 순서: 오래된 주부터(지난주의 주인이 이번 주 수비대를 정한다). advance 가 시즌 경계를 건너뛰는 것까지 처리한다
    const adv = Z().advance(world0, toWeek, (k) => myFor(sg0, k, blocAt(k)));
    if (!adv.steps.length) return;
    const bloc0 = blocAt(sg0.wk);
    let skipped = false;
    SZF.save.commit((x) => {
      const sg = x.sg;
      if (sg.wk >= adv.world.wk) { skipped = true; return; }        // 다른 탭이 먼저 판정했다
      let pods = 0;
      // 이전에 마지막으로 판정했지만 안 받은 주의 참가 포드는 여기서 넘겨 받는다(이제 마지막 주가 아니다)
      if (sg0.wk >= 0 && sg.wk === sg0.wk) {
        const m = musterOf(sg, sg0.wk, bloc0, resultsFrom(world0, sg0.wk));
        if (m.pods > 0) { pods += m.pods; sg.claim.push(sg0.wk); }
      }
      const startedBlank = sg.wk < 0;
      adv.steps.forEach((st) => {
        const k = st.world.wk, bloc = blocAt(k);
        const lastStep = k === adv.world.wk;
        if (!lastStep) {
          const m = musterOf(sg, k, bloc, st.results);
          if (m.pods > 0) { pods += m.pods; sg.claim.push(k); }
        }
        // 시즌 보상은 시즌마다 한 번(sg.sp) — 시계를 되돌렸다 다시 앞으로 보내도 다시 주지 않는다(R2)
        if (bloc && k % Z().K.SEASON_WEEKS === Z().K.SEASON_WEEKS - 1 && sg.sp < Z().seasonOf(k)) {   // 시즌의 마지막 주 = 시즌 보상
          const s0 = k - (Z().K.SEASON_WEEKS - 1), wp = [];
          for (let w = s0; w <= k; w++) { const rc = weekRec(sg, w); wp.push(rc ? Z().weekTotal(rc) : 0); }
          const sp = Z().seasonPods({ weekPts: wp, bloc: bloc, keepWeeks: st.world.kw });
          sg.sp = Z().seasonOf(k);
          if (sp.pods > 0) { pods += sp.pods; out.season = sp; }
        }
      });
      sg.wk = adv.world.wk; sg.held = adv.world.held; sg.kw = adv.world.kw;
      // 처음 판정하는 사람에게는 '지난 주말 한 장'을 띄우지 않는다(그 주말에 참가한 적이 없다)
      if (startedBlank && !weekRec(sg, sg.wk)) sg.seen = Math.max(sg.seen, sg.wk);
      if (pods > 0) ECON().grantInto(x, ECON().podRes(pods));
      pruneSg(sg, ph.week);
      out.pods = (out.pods | 0) + pods;
    });
    if (!skipped) out.judged = adv.steps.map((st) => st.world.wk);
  }

  function resultsOfLast() { const w = localWorld(); return w.wk >= 0 ? resultsFrom(w, w.wk) : []; }
  // 서버 방식 주의 참가 포드. 로그인한 사람은 서버(szf_siege_claim)가 세고, 손님은 서버가 정한 결과로 기기에서 센다
  function claimMusterSv(ls) {
    const sg = S().sg, net = NET(), v = ls.v;
    const done = (x, ws, pods, k) => {
      ws.forEach((w) => { if (sg.claim.indexOf(w) < 0) x.sg.claim.push(w); });
      x.sg.claim = x.sg.claim.slice(-Z().K.SAVE.claims);
      x.sg.seen = Math.max(x.sg.seen, k);
      if (pods > 0) return ECON().grantInto(x, ECON().podRes(pods));
      return null;
    };
    if (net.loggedIn()) {
      const my = v.my || {};
      const weeks = (Array.isArray(my.claimable) ? my.claimable : []).filter((w) => !claimed(sg, w) && recMode(sg, w) !== 'lo').sort((a, b) => a - b);
      if (!weeks.length) return resolved({ ok: false, reason: claimed(sg, ls.week) ? 'claimed' : 'no_part' });
      return (async () => {
        let total = 0, err = '';
        const fin = [];
        for (let i = 0; i < weeks.length; i++) {
          const r = await net.claim(weeks[i]);
          if (r.ok) { total += r.pods; fin.push(weeks[i]); } else if (r.error === 'claimed' || r.error === 'no_part' || r.error === 'bad_arg') fin.push(weeks[i]);
          else { err = r.error; break; }
        }
        let got = null;
        if (fin.length) SZF.save.commit((x) => { got = done(x, fin, total, Math.max.apply(null, fin)); });
        return total > 0 ? { ok: true, pods: total, week: ls.week, weeks: fin, gained: got } : { ok: false, reason: err || 'no_part' };
      })();
    }
    const bloc = blocAt(ls.week) || ECON().bloc();
    const m = musterOf(sg, ls.week, bloc, svResults(v), { support: !!bloc && v.support === bloc });
    if (m.pods <= 0) return resolved({ ok: false, reason: claimed(sg, ls.week) ? 'claimed' : 'no_part' });
    let got = null;
    SZF.save.commit((x) => { got = done(x, [ls.week], m.pods, ls.week); });
    return { ok: true, pods: m.pods, parts: m, gained: got, week: ls.week };
  }
  function claimMuster() {
    if (!available()) return { ok: false, reason: 'nosiege' };
    fresh();
    const ls = lastShared();
    if (ls) return claimMusterSv(ls);
    const ph = phase(), sg = S().sg, bloc = blocAt(sg.wk);
    if (!ph.clock.ok) return { ok: false, reason: 'clock' };
    if (sg.wk < 0) return { ok: false, reason: 'none' };
    if (claimed(sg, sg.wk)) return { ok: false, reason: 'claimed' };
    const m = musterOf(sg, sg.wk, bloc, resultsOfLast());
    if (m.pods <= 0) return { ok: false, reason: 'no_part' };
    const k = sg.wk;
    let got = null;
    SZF.save.commit((x) => {
      got = ECON().grantInto(x, ECON().podRes(m.pods));
      x.sg.claim.push(k); x.sg.claim = x.sg.claim.slice(-Z().K.SAVE.claims);
      x.sg.seen = Math.max(x.sg.seen, k);
      x.sg.hw = Z().effWeek(ph.week, x.sg.hw, true).hw;
    });
    return { ok: true, pods: m.pods, parts: m, gained: got, week: k };
  }
  // 성채 몫·맞춘 시계가 읽는 '지금의' 보유: 시즌 첫 주에는 지난 시즌 보유가 이미 끝났다(SZFS.effectiveOwners 와 같은 눈)
  function heldEff(sg, week) { const o = ownersOf(sg, week), h = {}; SECS.forEach((s) => { if (o[s]) h[s] = { b: o[s] }; }); return h; }
  // 서버 방식 주: 로그인한 사람은 서버가 '오늘 받을 수 있나'(my.share_ready)를 알려 주고, 손님은 서버가 알려 준 주인으로 기기에서 센다
  function sharePods(ph, sg, bloc) {
    if (!(ph.clock.ok && bloc)) return 0;
    if (isSv(ph.week)) {
      const v = viewOf(ph.week);
      if (!v) return 0;
      if (NET().loggedIn()) return (v.my && v.my.share_ready && sg.share < ph.kday) ? Z().K.REWARD.share.pods : 0;
      return Z().keepShare(svHeld(v), bloc, ph.kday, sg.share);
    }
    return Z().keepShare(heldEff(sg, ph.week), bloc, ph.kday, sg.share);
  }
  function shareInfo() {
    const ph = phase(), sg = S().sg, bloc = ECON().bloc();
    return { pods: sharePods(ph, sg, bloc) };
  }
  function claimShare() {
    if (!available()) return { ok: false, reason: 'nosiege' };
    fresh();
    const ph = phase(), sg = S().sg, bloc = ECON().bloc();
    if (!ph.clock.ok) return { ok: false, reason: 'clock' };
    if (!bloc) return { ok: false, reason: 'not_pledged' };
    const pods = sharePods(ph, sg, bloc);
    if (pods <= 0) return { ok: false, reason: S().sg.share >= ph.kday ? 'claimed' : 'none' };
    if (isSv(ph.week) && NET().loggedIn()) {
      return NET().keepShare(ph.kday).then((r) => {
        if (!r.ok) {
          if (r.error === 'claimed') SZF.save.commit((x) => { x.sg.share = Math.max(x.sg.share, ph.kday); });
          return { ok: false, reason: r.error, error: r.error };
        }
        let g2 = null;
        SZF.save.commit((x) => { g2 = ECON().grantInto(x, ECON().podRes(r.pods)); x.sg.share = ph.kday; });
        return { ok: true, pods: r.pods, gained: g2 };
      });
    }
    let got = null;
    SZF.save.commit((x) => { got = ECON().grantInto(x, ECON().podRes(pods)); x.sg.share = ph.kday; x.sg.hw = Z().effWeek(ph.week, x.sg.hw, true).hw; });
    return { ok: true, pods: pods, gained: got };
  }
  function ack(week) {
    const sg = S().sg, w = week === undefined ? sg.wk : week;
    if (w <= sg.seen) return { ok: true };
    SZF.save.commit((x) => { x.sg.seen = Math.max(x.sg.seen, w); });
    return { ok: true };
  }

  function tick() {
    const out = { judged: [], pods: 0, clock: { ok: true, reason: '' } };
    if (!available()) return out;
    const ph = phase();
    out.clock = ph.clock;
    scanActs();
    if (!ph.clock.ok) return out;
    // 시계가 앞서 있던 때 판정한 세계(지금 시계보다 앞선 주)는 버리고 처음부터 다시 판정한다 — 시계가 틀렸다 고쳐져도 기기가 몇 주 잠기지 않게(SIEGE §7 '틀려도 최대 한 주')
    if (S().sg.wk > lastJudgeable(ph.calendar)) SZF.save.commit((x) => { x.sg.wk = -1; x.sg.held = {}; x.sg.kw = {}; });
    judgePending(ph, out);
    const bloc = ECON().bloc();
    bankConvoy(phase(), bloc);
    return out;
  }

  /* ───────── 맞춘 시계 (거점 산출 +10%) ───────── */
  function syncedSectors() {
    if (!available()) return [];
    const bloc = ECON().bloc();
    if (!bloc) return [];
    const sg = S().sg;
    const ph = phase();
    if (isSv(ph.week)) {
      const v = viewOf(ph.week);
      if (!v || !v.last) return [];
      return Z().syncedClock({ wk: v.last.week, held: svHeld(v), kw: v.kw || {} }, bloc, nowMs() + NET().skew());
    }
    const cal = Z().phaseAt(nowMs());
    if (!clockOf(cal, sg).ok) return [];
    return Z().syncedClock({ wk: sg.wk, held: heldEff(sg, cal.week), kw: sg.kw }, bloc, nowMs());
  }
  function rateHook(sec) { return syncedSectors().indexOf(sec) >= 0 ? 1.1 : 1; }

  /* ───────── 화면이 읽는 하나의 객체 ───────── */
  const mp = (m) => Math.round(m / 1000);
  function previewKeeps(ph, sg, bloc) {
    const week = ph.week, owners = ownersOf(sg, week), cnt = Z().heldCounts(owners), G = Z().K.G.unknown;
    const reset = week % Z().K.SEASON_WEEKS === 0;
    const target = targetOf(sg, week, bloc);
    const rec = weekRec(sg, week), sp = rec ? Z().splitOf(rec) : { a: {}, d: {} };
    const targets = {};
    BLOCS.forEach((b, i) => { targets[b] = b === bloc ? target : Z().autoTarget(week, i, owners); });
    const hide = ph.hideNumbers;
    return SECS.map((s) => {
      const owner = owners[s];
      const atkB = BLOCS.filter((b) => targets[b] === s);
      const a = {}, d = {};
      if (bloc && target === s && sp.a[s] > 0) a[bloc] = [sp.a[s]];
      if (bloc && owner === bloc && sp.d[s] > 0) d[bloc] = [sp.d[s]];
      const fort = (owner && sg.fort.w === week && sg.fort.sec === s) ? sg.fort.n : 0;
      const j = Z().judgeKeep({ week: week, sec: s, G: G, owner: owner, held: cnt, fort: fort, attackers: atkB, a: a, d: d });
      const h = (!reset && sg.held[s]) ? sg.held[s] : null;
      const isT = bloc && target === s, mine = !!bloc && owner === bloc;
      let ours = null, theirs = null, ahead = null, gap = 0;
      if (isT) { ours = j.atk[bloc] | 0; theirs = j.defMilli; ahead = ours > theirs; gap = Math.max(0, Math.ceil((theirs - ours + 1) / 1000)); }
      else if (mine) { ours = j.defMilli; theirs = j.atkMilli; ahead = ours >= theirs; gap = Math.max(0, Math.ceil((theirs - ours + 1) / 1000)); }
      const keep = SZF.data && SZF.data.KEEPS && SZF.data.KEEPS['k' + s];
      return {
        sec: s, id: 'k' + s, name: keep ? keep.name : null, scene: keep ? keep.scene : '',
        owner: owner || '', mine: mine, target: !!isT, keeper: mine ? 'me' : '', since: h ? h.since : -1,
        weeks: h ? Math.max(1, sg.wk - h.since + 1) : 0, preset: mine ? Z().K.FLIGHT.defaultPreset : Z().presetFor(week, s),
        garrison: mp(j.garrisonMilli), fort: fort, atkBloc: j.atkBloc || '',
        ours: ours === null ? null : mp(ours), theirs: (theirs === null || hide) ? null : mp(theirs), ahead: ahead, gap: hide ? null : gap, hidden: !!(hide && theirs !== null), fresh: true,
        state: isT ? 'target' : (mine ? 'mine' : 'other')
      };
    });
  }
  // 서버 방식 주의 성채 4칸. 서버 전황을 그대로 옮긴다(가림·어제 소식·성채지기 이름은 서버가 정했다). 남의 숫자를 기기에서 만들지 않는다
  function svKeeps(ph, v, bloc) {
    const week = ph.week, n = NET(), peace = ph.cal === 'peace';
    const my = (v && v.my) || {}, keeperOf = Array.isArray(my.keeper_of) ? my.keeper_of : [];
    const tgt = bloc ? targetOf(S().sg, week, bloc) : null;
    const loggedIn = !!(n && n.loggedIn());
    return SECS.map((s) => {
      const k = svKeep(v, s) || {};
      const owner = k.owner || '', keep = SZF.data && SZF.data.KEEPS && SZF.data.KEEPS['k' + s];
      const isT = !!bloc && tgt === s, mine = !!bloc && owner === bloc;
      const atk = (k.atk && typeof k.atk === 'object') ? k.atk : {};
      const atkKeys = Object.keys(atk);
      let ours = null, theirs = null;
      if (isT) { ours = isNum(atk[bloc]) ? atk[bloc] : 0; theirs = isNum(k.def) ? k.def : (peace ? (k.garrison | 0) : null); }
      else if (mine) {
        ours = isNum(k.def) ? k.def : (peace ? (k.garrison | 0) : null);
        const others = atkKeys.filter((b) => b !== bloc);
        theirs = others.length ? (others.every((b) => isNum(atk[b])) ? Math.max.apply(null, others.map((b) => atk[b])) : null) : 0;
      }
      if (ours !== null && n) ours = n.bar(week, s, isT ? 'a' : 'd', ours);       // 내가 방금 낸 점수를 막대에 먼저 얹는다(서버 막대는 최대 15초 늦다) — 규칙은 SZF.siegeNet.bar
      const hidden = !!(isT || mine) && theirs === null && !!(v && v.hidden);
      let ahead = null, gap = 0;
      if (isT || mine) {
        if (theirs !== null && ours !== null) { ahead = isT ? ours > theirs : ours >= theirs; gap = Math.max(0, Math.ceil((theirs - ours + 1) / 1000)); }
        else if (typeof k.lead === 'boolean') ahead = k.lead;
      }
      const nick = (k.keeper && k.keeper.nickname) ? String(k.keeper.nickname) : '';
      const kme = keeperOf.indexOf(s) >= 0;
      return {
        sec: s, id: 'k' + s, name: keep ? keep.name : null, scene: keep ? keep.scene : '',
        owner: owner, mine: mine, target: isT, keeper: kme ? 'me' : nick, keeperName: nick, keeperMe: kme, pending: !!k.pending,
        since: -1, weeks: k.weeks | 0, preset: isNum(k.preset) ? k.preset : Z().presetFor(week, s),
        garrison: mp(k.garrison | 0), fort: k.fort | 0, atkBloc: atkKeys.filter((b) => b !== bloc)[0] || atkKeys[0] || '',
        ours: ours === null ? null : mp(ours), theirs: theirs === null ? null : mp(theirs), ahead: ahead, gap: theirs === null ? null : gap, hidden: hidden, fresh: k.fresh !== false,
        state: isT ? 'target' : (mine ? 'mine' : 'other'), canPreset: kme && peace && loggedIn
      };
    });
  }
  function nextAction(vm, ph, sg, bloc) {
    const none = { kind: 'none' };
    if (!vm.joinable || !bloc || !ph.clock.ok) return none;
    const d = vm.points;
    if (ph.cal === 'siege') {
      const def = defaultSide(sg, ph.week, bloc);
      if (!def || d.today >= d.caps.day || d.weekPts >= d.caps.weekend + d.convoy.pips) return none;
      const room = d.stock.room;
      const best = RES.map((r) => ({ r: r, v: S().res[r] })).sort((p, q) => q.v - p.v)[0];
      if (room > 0 && best.v >= Z().K.PTS.stockUnits) return { kind: 'stock', side: def.side, sec: def.sec, res: best.r, units: Math.min(room, Math.floor(best.v / Z().K.PTS.stockUnits)) * Z().K.PTS.stockUnits };
      if (ph.flightOk && d.flight.n === 0) return { kind: 'flight', side: def.side, sec: def.sec, first: true };
      if (d.fleet.n < d.fleet.max) return { kind: 'fleet', side: def.side, sec: def.sec };
      if (ph.flightOk && d.flight.n < d.flight.max) return { kind: 'flight', side: def.side, sec: def.sec, first: false };
      return none;
    }
    if (ph.cal === 'peace') {
      if (vm.vote.can && !vm.vote.sec) return { kind: 'vote', sec: vm.target };
      const mine = vm.keeps.filter((k) => k.mine);
      if (mine.length && vm.fort.canFort && vm.fort.room > 0 && S().res.aly >= FORT_COST) return { kind: 'fort', sec: vm.fort.sec || mine[0].sec };
      if (!vm.drill.done) { const t = vm.target || (mine[0] && mine[0].sec); if (t) return { kind: 'drill', side: vm.target ? 'a' : 'd', sec: t }; }
    }
    return none;
  }
  function viewModel() {
    const vm = { ok: false, mode: 'lo', world: 'device', phase: 'peace' };
    if (!available()) return vm;
    const ph = phase(), sg = S().sg, bloc = ECON().bloc(), K = Z().K;
    const joinable = !!bloc;     // 소속이 있으면 누구나(SIEGE: 로그인·진도 조건 없음)
    const week = ph.week, rec = weekRec(sg, week), a = dayArr(rec, ph.kday);
    const shared = isSv(week), v = shared ? viewOf(week) : null, net = NET();
    const loggedIn = !!(shared && net && net.loggedIn());
    const stale = shared ? null : staleView(week);
    let keeps;
    if (shared) keeps = svKeeps(ph, v, bloc);
    else if (stale) {        // 어제 소식: 주인과 성채지기 이름만. 점수·목표·방어진은 보여 주지 않는다
      keeps = svKeeps(ph, stale, bloc).map((k) => Object.assign(k, { target: false, state: k.mine ? 'mine' : 'other', canPreset: false, keeper: k.keeperName, keeperMe: false, pending: false, fresh: false,
        ours: null, theirs: null, ahead: null, gap: null, hidden: false, weeks: 0 }));
    } else keeps = previewKeeps(ph, sg, bloc);
    const owners = ownersOf(sg, week);
    const tgt = stale ? null : targetOf(sg, week, bloc);
    let stockUsed = 0;
    if (rec && rec.d) Object.keys(rec.d).forEach((k) => { stockUsed += (rec.d[k][4] | 0); });
    let today = (a[0] | 0) + (a[2] | 0) + (a[4] | 0);
    let weekPts = rec ? Z().weekTotal(rec) : 0;
    // 서버 방식 주의 로그인한 사람: 올릴 판이 없으면 서버가 센 내 점수가 진실이다(서버가 받지 않은 판이 기기 기록에만 남아 있어도 한도·참가 기준은 서버 숫자로 본다)
    if (shared && net && net.loggedIn()) {
      const ni0 = net.info();
      if (ni0.pts && ni0.pts.w === week && (ni0.outbox | 0) === 0) { weekPts = ni0.pts.week | 0; if (ni0.pts.kd === ph.kday) today = ni0.pts.today | 0; }
    }
    const cvBits = sg.convoy.w === week ? sg.convoy.bits : 0;
    const mineKeeps = SECS.filter((s) => owners[s] === bloc && bloc);
    let fortVm;
    if (shared) {
      const fsec = mineKeeps.filter((s) => (svKeep(v, s) || {}).fort > 0)[0] || 0;
      const fr = svFortRoom(v, fsec || mineKeeps[0] || 2);
      fortVm = { sec: fsec, used: fsec ? fr.used : 0, cap: fr.cap, room: fsec ? fr.room : fr.cap, cost: FORT_COST, canFort: mineKeeps.length > 0 && ph.cal === 'peace' && loggedIn };
    } else {
      const fr = fortRoom(sg, week, sg.fort.w === week ? sg.fort.sec : 0);
      fortVm = { sec: sg.fort.w === week ? sg.fort.sec : 0, used: fr.used, cap: fr.cap, room: fr.room, cost: FORT_COST, canFort: mineKeeps.length > 0 && ph.cal === 'peace' };
    }
    // 마지막 판정: 서버 방식 주에는 서버가 마지막으로 판정한 주(그 주가 기기 방식이었으면 기기 것)
    const ls = shared ? lastShared() : null;
    const lastWk = ls ? ls.week : sg.wk;
    const lastRes = ls ? svResults(ls.v) : (lastWk >= 0 ? resultsFrom(localWorld(), lastWk) : []);
    const lastBloc = blocAt(lastWk);
    const lastRec = lastWk >= 0 ? weekRec(sg, lastWk) : null;
    const svOpts = ls ? { support: !!lastBloc && ls.v.support === lastBloc } : undefined;
    const lastMuster = lastWk >= 0 ? musterOf(sg, lastWk, lastBloc, lastRes, svOpts) : { pods: 0 };
    const kl = (r) => (!lastBloc ? 'other' : (r.flipped && r.owner === lastBloc ? 'takes' : (r.prev === lastBloc && r.owner !== lastBloc ? 'loses' : (r.owner === lastBloc && !r.flipped ? 'holds' : 'other'))));
    // 되살린 결과: 넘어간 성채는 held 에 새 주인과 pre(넘겨준 쪽)가 적혀 있어 '넘겨줬다'도 알 수 있다. 지켜 낸 성채는 owner 만 있다
    const share = shareInfo();
    let muster = null;
    if (ls && loggedIn) {      // 로그인한 사람의 포드는 서버가 센다 — 받을 주가 있으면 버튼만, 개수는 기기 어림(서버가 정한다)
      const ws = (Array.isArray((ls.v.my || {}).claimable) ? ls.v.my.claimable : []).filter((w) => !claimed(sg, w) && recMode(sg, w) !== 'lo');
      if (ws.length) muster = { week: Math.max.apply(null, ws), pods: Math.max(1, lastMuster.pods | 0), estimate: true };
    } else if (lastWk >= 0 && lastMuster.pods > 0 && !claimed(sg, lastWk)) muster = { week: lastWk, pods: lastMuster.pods };
    const voted = shared ? ((v && v.my && v.my.voted) || (net ? net.myVote(week) : 0) || 0) : (sg.vote.w === week ? sg.vote.sec : 0);
    const eligible = eligibleVoter(sg, week);
    // 서버 방식의 손님 몫: 이 편·성채의 손님 칸이 찼는가(찼으면 화면은 한 줄만 보인다)
    let potFull = false;
    if (shared && !loggedIn && net && bloc && ph.cal === 'siege') { const def = defaultSide(sg, week, bloc); if (def) potFull = net.guestInfo(week, ph.kday, def.sec, bloc, def.side).full; }
    const ni = net ? net.info() : { state: 'off', why: null, loggedIn: false, outbox: 0, stale: false, pts: null, opened: false };
    Object.assign(vm, {
      ok: true, available: true, joinable: joinable, bloc: bloc || null, mode: shared ? 'sv' : 'lo', world: shared ? 'shared' : (stale ? 'stale' : 'device'),
      phase: ph.phase, cal: ph.cal, week: week, season: ph.season, dow: ph.dow, kday: ph.kday,
      nextAt: ph.nextAt, countdownMs: ph.countdownMs, lockInMs: ph.lockInMs, flightOk: ph.flightOk, hideNumbers: ph.hideNumbers,
      clock: ph.clock, canAcceptClock: ph.clock.reason === 'ahead',
      target: tgt || 0,
      vote: { can: !!bloc && ph.cal === 'peace' && ph.clock.ok && eligible && (!shared || loggedIn), sec: voted, eligible: eligible, auto: tgt && !voted ? tgt : 0 },
      points: {
        today: today, weekPts: weekPts, caps: { day: K.CAP.day, weekend: K.CAP.weekend },
        fleet: { n: a[1] | 0, max: K.PTS.fleetPlays, pts: a[0] | 0 },
        flight: { n: a[3] | 0, max: 1 + K.PTS.flightRepeats, pts: a[2] | 0 },
        stock: { today: a[4] | 0, week: stockUsed, room: Math.max(0, Math.min(K.PTS.stockDay - (a[4] | 0), K.PTS.stockWeekend - stockUsed, K.CAP.day - today)), unit: K.PTS.stockUnits, pts: a[4] | 0 },
        convoy: { pips: Z().convoyPips(cvBits), bits: cvBits, days: [0, 1, 2, 3, 4].map((i) => (cvBits >> i) & 1), banked: rec ? (rec.cv | 0) : 0, max: K.CAP.convoy },
        bySide: rec ? Z().splitOf(rec) : { a: {}, d: {} },
        server: shared ? ni.pts : null
      },
      keeps: keeps, mineCount: mineKeeps.length, keeperOf: (shared && v && v.my && Array.isArray(v.my.keeper_of)) ? v.my.keeper_of.slice() : [],
      fort: fortVm,
      drill: { done: sg.drill >= ph.kday, can: ph.cal === 'peace' && !!bloc },
      sync: { sectors: syncedSectors() },
      claims: { muster: muster, share: share.pods > 0 ? share : null },
      last: {
        week: lastWk, unseen: !!bloc && !!lastRec && Z().weekTotal(lastRec) > 0 && sg.seen < lastWk,   // 그 주말에 한 일이 있는 사람에게만 '지난 주말 한 장'
        results: lastRes.map((r) => Object.assign({ sec: r.sec, owner: r.owner, prev: r.prev, flipped: r.flipped, line: kl(r) }, { id: 'k' + r.sec })),
        mine: { pts: (ls && loggedIn && net && net.finalPts(lastWk) !== null) ? net.finalPts(lastWk) : (lastRec ? Z().weekTotal(lastRec) : 0), split: lastRec ? Z().splitOf(lastRec) : { a: {}, d: {} } },
        pods: muster ? muster.pods : (lastMuster.pods | 0),
        judgedAt: (ls && isNum(ls.v.last.judged_at_ms)) ? ls.v.last.judged_at_ms : 0     // 서버 시각(ms) — 화면의 '빛이 오는 중 · n분'이 쓴다
      },
      season: { week: week % K.SEASON_WEEKS, of: K.SEASON_WEEKS, kw: shared ? ((v && v.kw) || {}) : sg.kw },
      net: {
        shared: shared, state: ni.state, why: ni.why, loggedIn: loggedIn, stale: !!ni.stale, ageMs: ni.ageMs === undefined ? null : ni.ageMs, outbox: ni.outbox | 0,
        opened: shared && !!ni.opened,                                 // 처음으로 서버 방식이 된 기기에 한 번: '모두의 전황이 열렸어요'
        guest: { active: shared && !loggedIn && !!bloc, full: potFull, line: potFull && net ? net.text('potfull') : '' }
      }
    });
    vm.next = nextAction(vm, ph, sg, bloc);
    return vm;
  }

  // 서버 전황을 처음 받으면 그 주를 서버 방식으로 잠근다(이미 기기 방식으로 잠긴 주는 그대로)
  function onView(v) {
    if (!v || !isNum(v.week) || !available() || recMode(S().sg, v.week)) return;
    SZF.save.commit((x) => { lockIn(x, v.week, 'sv'); });
  }
  // 켜짐/꺼짐이 가려졌다: 미뤄 둔 비축선을 이제 적는다(켜졌으면 서버 방식, 꺼졌으면 기기 방식)
  function onSettle() {
    if (!available()) return;
    try { const ph = phase(); if (ph.clock.ok) bankConvoy(ph, ECON().bloc()); } catch (e) { /* 무시 */ }
  }

  /* ───────── 검수용 ───────── */
  const dev = {
    // ?dev=siege 에서만 부른다(90-boot.js). 시계를 이번 주 토요일 정오(관제 시각)에 못 박고 소속이 없으면 하나 고른다. 일회용 프로필 전용 — 시계 최고값(sg.hw)이 저장된다
    boot(bloc) {
      if (!available()) return null;
      const cal = Z().phaseAt(Date.now()), at = Z().weekStartMs(cal.week) + 5 * 86400000 + 12 * 3600000;
      SZF._setNow(() => at);
      if (!ECON().bloc()) ECON().setBloc(bloc || 'commons');
      tick();
      return viewModel();
    },
    // ?dev=siege 에서: 지금 편·성채 그대로 비행을 띄운다
    // fast = true 면 시간 상한만 10초로 줄인다(검수용 — 나머지 칸은 그대로)
    fly(side, sec, preset, fast) {
      const f = flightStart(side || 'a', sec || 2, preset);
      if (!f.ok) return Promise.resolve(f);
      if (fast) f.spec.capMs = 10000;
      if (!SZF.flight || !SZF.flight.launch) return Promise.resolve({ ok: false, reason: 'noflight' });
      return SZF.flight.launch(f.id, f);
    }
  };

  SZF.siege = {
    V: 1, available: available, worldNow: worldNow,
    phase: phase, tick: tick, acceptClock: acceptClock,
    target: target, vote: vote, fort: fort, stock: stock,
    fleetStart: fleetStart, fleetResult: fleetResult, fleetWon: fleetWon, flightStart: flightStart, applyFlight: applyFlight,
    drillDone: drillDone, noteAct: noteAct, claimMuster: claimMuster, claimShare: claimShare, ack: ack, setPreset: setPreset,
    isShared: (week) => isSv(week === undefined ? phase().week : week), modeOf: (week) => (isSv(week === undefined ? phase().week : week) ? 'sv' : 'lo'), _onView: onView, _onSettle: onSettle,
    viewModel: viewModel, syncedSectors: syncedSectors, resultsFrom: resultsFrom, blocAt: blocAt, dev: dev
  };

  // 맞춘 시계: 한 번만 건다. 저장이 바뀔 때마다 '한 일'을 살핀다(평일에 임무를 이기거나 링크 워를 한 판 하면 비축선 칸이 켜진다)
  if (SZF.hooks && SZF.hooks.rateMul) SZF.hooks.rateMul.push(rateHook);
  if (SZF.hooks && SZF.hooks.preBloc) SZF.hooks.preBloc.push(() => { try { tick(); } catch (e) { /* 소속 변경을 막지 않는다 */ } });
  if (typeof SZF.on === 'function') SZF.on('save', () => { try { scanActs(); } catch (e) { /* 무시 */ } });

  if (typeof module !== 'undefined' && module.exports) module.exports = SZF.siege;
})();
