/* 그룹 미스터리 — room: 방 어댑터·시작·제출 수집·마감·채점·벌칙·방장 승계·늦참·자리 비움 (ENGINE.md §6 room, DESIGN §2.3·§2.4).
   방은 사이트 공용 코어(lpRoomsCore) 위에 '추첨형(draw) 좌석 없음'으로 얹는다. 메시지는 네 종류뿐:
     S.game(방장→전체: 시드·시각·제출 표시·결과) · intent 'accuse'(게스트→방장: 답안/초안) · x('board')·x('rv')(방장→전체: 재방송).
   사건 내용은 시드에서 각 기기가 순수 함수(rules.pickCase)로 계산한다 — 방은 정답을 싣지 않는다.
   시간은 전부 room.clock()(방장 시계) 기준이라 숨은 탭·잠든 폰이 있어도 방은 제때 마감한다. 돌아온 기기는 현재 단계로 점프한다.
   이 파일은 순수 규칙 층(Rm.core — 방장 리듀서, DOM·LpRooms 없음)과 방 연결 층으로 나뉜다. 시험: scripts/mystery/tests/room.test.mjs */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Rm = MYS.room = MYS.room || {};

  /* ── 조정값(시험이 줄여 쓴다) ── */
  var CFG = Rm.cfg = {
    grace: 2500,        // 마감 뒤 유예: 막판 자동 제출이 도착할 시간
    flush: 1000,        // 제출 표시(sub) 방송 간격 — 12명이 몰려도 초당 1통
    offGrace: 20000,    // 끊긴 사람이 '전원 제출' 판정을 막지 않기까지
    draft: 1000,        // 초안은 초당 1통으로 합친다
    auto: 2000,         // 마감 이만큼 전에 고른 답을 자동 제출
    hold: 4000,         // 방장 승계 직후 '전원 제출' 판정 보류(게스트가 다시 보낼 시간)
    verify: 4000,       // 방장이 받았다고 했는데 sub 에 안 보이면 다시 보내기까지
    retry: [1500, 3000, 6000],
    maxTries: 40,
    behind: 1200,       // 방장 하트비트의 판 도장이 내 방 상태보다 앞서 있는 채로 이만큼 지나면 스냅샷을 다시 청한다(방송이 새어 나간 것)
    snap: 2000,         // 스냅샷 재요청 최소 간격
    tick: 250
  };
  var PARTS = ['who', 'A', 'B', 'where', 'how', 'speed', 'hint'];
  var BAD_LATIN = ['fuck', 'shit', 'bitch', 'cunt', 'nigger', 'faggot', 'puta', 'mierda', 'caralho', 'porra', 'buceta'];   // 단어 시작 경계로만 검사한다('Scunthorpe'·'cash it in' 을 지우지 않게)
  var BAD_CJK = ['씨발', '시발', '병신', '좆', '개새끼', '느금', 'ちんこ', 'まんこ'];                                     // 띄어쓰기 없는 글자라 공백을 지운 부분 문자열로 본다
  var BAD_LATIN_RE = new RegExp('(^|[^a-z0-9\\u00c0-\\u024f])(' + BAD_LATIN.join('|') + ')');
  /* 내기 문구 위생용 글자 부류(F5). 보이지 않는 글자: 제어·Cf·결합 연결자(034F)·몽골 선택자·이형 선택자·태그·한글 채움 */
  var INVIS_RE = new RegExp('[\\u0000-\\u001F\\u007F-\\u009F\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\u3164\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\uFFF9-\\uFFFB]|\\uDB40[\\uDC00-\\uDFFF]', 'g');
  var MARK_RE, PUNCT_RE, NOT_LN_RE;
  try { MARK_RE = new RegExp('\\p{M}', 'gu'); PUNCT_RE = new RegExp('[^\\p{L}\\p{N}\\s]', 'gu'); NOT_LN_RE = new RegExp('[^\\p{L}\\p{N}]', 'gu'); }
  catch (e) { MARK_RE = /[\u0300-\u036f]/g; PUNCT_RE = /[^a-z0-9\u00c0-\uffff\s]/g; NOT_LN_RE = /[^a-z0-9\u00c0-\uffff]/g; }
  var LOOK = { '\u0430': 'a', '\u0435': 'e', '\u043e': 'o', '\u0440': 'p', '\u0441': 'c', '\u0443': 'y', '\u0445': 'x', '\u0456': 'i', '\u0455': 's', '\u0458': 'j', '\u043a': 'k', '\u04bb': 'h',
    '\u03bf': 'o', '\u03b1': 'a', '\u03b9': 'i', '\u03c5': 'u', '\u03ba': 'k', '\u03bd': 'v', '\u03c1': 'p' };

  function T() { return (MYS.data.case && MYS.data.case.time) || {}; }
  function rules() { return MYS.rules; }
  function now() { return Date.now(); }
  function clone(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
  function u32(bytes) { return ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0; }
  function len(s) { try { return Array.from(String(s)).length; } catch (e) { return String(s).length; } }
  function emit(n, p) { MYS.bus.emit(n, p || {}); }
  function toast(key, vars) { try { if (MYS.shell && MYS.shell.toast) MYS.shell.toast(key, { vars: vars }); } catch (e) {} }

  /* ═══════════════ 순수 층: 방장 리듀서 (DOM·LpRooms·Date 없음 — 시각은 인자로) ═══════════════ */
  var Core = Rm.core = {
    PARTS: PARTS,

    /* 판 마감 시각(방 시계): 수사 + 지목 1분 */
    deadline: function (game) { return game.t0 + game.dur + (T().accuseExtraMs || 60000); },

    /* 벌칙·내기 문구 위생: NFKC → 제어·서식(Cf)·보이지 않는 글자·한글 채움·이형 선택자·태그 글자 제거 → 공백 정리 → 20자.
       금칙어는 '보이는 글자'만 남긴 사본(결합 부호·문장 부호·공백 제거, 키릴·그리스 닮은꼴을 라틴으로)에서 본다. 지운 뒤 비면 빈 문자열 */
    cleanBet: function (s) {
      s = String(s == null ? '' : s);
      try { s = s.normalize('NFKC'); } catch (e) {}
      s = s.replace(INVIS_RE, '').replace(/\s+/g, ' ').trim();
      s = Array.from(s).slice(0, 20).join('').trim();
      if (!s) return '';
      var low = s.toLowerCase(), i;
      try { low = low.replace(MARK_RE, ''); } catch (e) {}
      low = low.replace(/[\u0400-\u04ff\u0370-\u03ff]/g, function (ch) { return LOOK[ch] || ch; });
      var latinTok = low.split(' '), joined = [], run = '';      // 'f u c k' — 한 글자씩 띄운 낱말은 이어서 본다
      latinTok.forEach(function (w) { var c = w.replace(PUNCT_RE, ''); if (c.length === 1) run += c; else { if (run) joined.push(run); run = ''; joined.push(w); } });
      if (run) joined.push(run);
      var forms = [low, low.replace(PUNCT_RE, ''), joined.join(' '), joined.join(' ').replace(PUNCT_RE, '')];
      for (i = 0; i < forms.length; i++) if (BAD_LATIN_RE.test(forms[i])) return '';
      var packed = low.replace(NOT_LN_RE, '');
      for (i = 0; i < BAD_CJK.length; i++) if (packed.indexOf(BAD_CJK[i]) >= 0) return '';
      return s;
    },
    /* 기권을 오답으로 세는가: ab 가 없으면 켜짐(새 기본), 명시된 0 은 꺼짐 */
    abOn: function (set) { return !set || set.ab == null ? true : !!set.ab; },
    cleanSet: function (set, base) {
      var o = { bet: '', np: 0, ab: 1 }; base = base || {};
      o.bet = base.bet || ''; o.np = base.np ? 1 : 0; o.ab = Core.abOn(base) ? 1 : 0;      // ab 가 없으면(옛 방·옛 상태) 새 기본 = 켜짐, 0 으로 저장된 것은 꺼짐
      if (set) {
        if (set.bet != null) o.bet = Core.cleanBet(set.bet);
        if (set.noPenaltyIfAllRight != null) o.np = set.noPenaltyIfAllRight ? 1 : 0;
        if (set.np != null) o.np = set.np ? 1 : 0;
        if (set.includeAbstain != null) o.ab = set.includeAbstain ? 1 : 0;
        if (set.ab != null) o.ab = set.ab ? 1 : 0;
      }
      return o;
    },

    /* S.game(진행 중). 답은 없다 — 제출 표시(sub)와 수(n)뿐 */
    newGame: function (o) {
      return { rd: o.rd, ep: +o.ep || 0, st: 'run', seed: o.seed >>> 0, round: o.round | 0, t0: o.t0, dur: o.dur, ent: o.ent.slice(), nm: o.nm || {},
        n: 0, sub: {}, sb: {}, rv: null, res: null, set: Core.cleanSet(null, o.set), pcl: o.pcl || '' };
    },

    /* 판의 이름표: 번호 + 시드 + 그 판을 연 방장 세대(ep). 번호만으로는 판을 구분할 수 없다 — 뒤처진 기기가 방장을 이어받으면 번호가 겹친다 */
    rk: function (g) { return g ? (g.rd | 0) + ':' + ((g.seed || 0) >>> 0) + ':' + (+g.ep || 0) : ''; },

    /* 방장 메모리: 제출은 여기에만 있다(+sessionStorage). subs[pid] = {a:정리된 답안, t:제출 ms(t0 기준), fin:0|1} */
    newHost: function (rd, seed, ep) { return { rd: rd, seed: seed == null ? null : seed >>> 0, ep: +ep || 0, subs: {}, dirty: false, lastFlush: 0, hold: 0, force: false, offAt: {}, fin: false }; },

    /* 게스트 intent 'accuse' 한 통을 받아들인다. 첫 최종 제출이 이긴다(같은 사람의 재전송·위조는 조용히 수락해 재전송만 멈춘다).
       → {ok, reason?, dup?, final?}   reason: closed(마감·끝남) · notin(이 판 참가자 아님) · bad(깨진 답안) */
    accept: function (H, game, pid, x, clockNow) {
      if (!game || !H) return { ok: false, reason: 'closed' };
      if (x && x.rk != null && x.rk !== Core.rk(game)) return { ok: false, reason: 'stale' };      // 다른 판의 답(번호가 겹친 판·방장이 아직 이 판을 모름) — '마감'이 아니라서 보낸 쪽은 멈추지 않고 다시 보낸다
      if (game.st !== 'run' || H.rd !== game.rd || (H.seed != null && H.seed !== game.seed >>> 0)) return { ok: false, reason: 'closed' };
      if (clockNow > Core.deadline(game) + CFG.grace) return { ok: false, reason: 'closed' };
      if (clockNow < game.t0 - 500) return { ok: false, reason: 'closed' };      // 카운트다운 중 제출(시드를 읽고 미리 낸 답)은 받지 않는다
      if (game.ent.indexOf(pid) < 0) return { ok: false, reason: 'notin' };
      var a = rules().answerClean(MYS.data.case, x);
      if (!a) return { ok: false, reason: 'bad' };
      var fin = x.fin === 0 || x.fin === false ? 0 : 1;
      var cur = H.subs[pid];
      if (cur && cur.fin) return { ok: true, dup: true };
      var rel = clockNow - game.t0, t = rel, ts = +x.ts;
      if (fin && isFinite(ts) && ts >= 0) t = Math.min(rel, Math.max(ts, rel - 20000));   // 게스트가 잰 시각을 믿되 20초까지만(승계 뒤 늦은 재전송 보정)
      a.fin = fin;
      H.subs[pid] = { a: a, t: Math.max(0, Math.round(t)), fin: fin };
      if (fin) H.dirty = true;
      return { ok: true, final: !!fin };
    },

    /* 제출 표시 지도 {pid:1} 와 수 */
    subMap: function (H) {
      var m = {}, n = 0;
      Object.keys(H.subs).forEach(function (p) { if (H.subs[p].fin) { m[p] = 1; n++; } });
      return { sub: m, n: n };
    },

    /* '전원 제출' 판정. roster = {pid:{c}} (c: on|away|off). 최종 제출이 있거나, 초안이 있는 채 끊겼거나, 오래 끊겨 있거나, 방을 나갔으면 기다리지 않는다 */
    complete: function (H, game, roster, wall) {
      return game.ent.every(function (p) {
        var s = H.subs[p];
        if (s && s.fin) return true;
        var m = roster[p];
        if (!m) return true;                                   // 방을 나간 사람
        if (m.c === 'off') {
          if (!H.offAt[p]) H.offAt[p] = wall;
          return !!s || wall - H.offAt[p] >= CFG.offGrace;     // 끊긴 채 초안이 있으면 그걸 최종으로 쓸 것이다
        }
        H.offAt[p] = 0;
        return false;
      });
    },

    /* 마감 채점 → S.game.res (작게 압축). 최종 제출이 없는 사람은 초안(없으면 기권). 초안은 속도 점수 없이 마감 시각으로 친다 */
    finalize: function (H, game, o) {
      o = o || {};
      var cd = MYS.data.case, R = rules(), full = game.dur + (T().accuseExtraMs || 60000);
      var ent = game.ent.map(function (p) { return { pid: p, name: (game.nm && game.nm[p]) || '?' }; });
      var subs = {}, left = {}, lost = {};
      (o.left || []).forEach(function (p) { left[p] = 1; });
      game.ent.forEach(function (p) {
        var s = H.subs[p];
        if (!s) {
          /* 방이 '냈다'고 기록했는데(sub·sb) 내 메모리에 답이 없다 = 방장이 바뀌며 사라진 답. 틀린 것도 안 낸 것도 아니다 — 양쪽 풀에서 뺀다 */
          if ((game.sub && game.sub[p]) || (game.sb && game.sb[p])) lost[p] = 1;
          return;
        }
        subs[p] = { a: s.a, t: s.fin ? s.t : full };
      });
      var set = game.set || {};
      var live = ent.filter(function (e) { return !lost[e.pid]; });
      var ev = R.evaluate(cd, game.seed, { ent: live, subs: subs },
        { settings: { noPenaltyIfAllRight: !!set.np, includeAbstain: Core.abOn(set) }, fair: o.fair || undefined, practice: false });
      var rows = ev.rows.map(function (r) {
        var x = { p: r.pid, n: r.name, rk: r.rank, cr: r.correct ? 1 : 0, ab: r.abstain ? 1 : 0, tt: r.total, st: r.stars,
          fo: r.forfeit ? 1 : 0, ti: r.tie ? 1 : 0, t: r.t == null ? null : r.t,
          pt: PARTS.map(function (k) { return (r.parts && r.parts[k]) || 0; }) };
        if (left[r.pid] && r.abstain) x.lf = 1;      // 답 없이 자리를 비운 사람에게만(낸 뒤에 나간 사람은 정상 채점이라 꼬리표가 필요 없다)
        return x;
      });
      ent.forEach(function (e) {      // 사라진 답: 순위표 맨 아래에 '답이 사라졌어요' 로
        if (!lost[e.pid]) return;
        var x = { p: e.pid, n: e.name, rk: rows.length + 1, cr: 0, ab: 0, tt: 0, st: 0, fo: 0, ti: 0, t: null, pt: PARTS.map(function () { return 0; }), lo: 1 };
        if (left[e.pid]) x.lf = 1;
        rows.push(x);
      });
      return {
        c: ev.culprit, bt: Core.cleanBet(set.bet || ''),
        fo: { ids: ev.forfeit.ids.slice(), reason: ev.forfeit.reason, k: ev.forfeit.k | 0, drawn: !!ev.forfeit.drawn },
        rows: rows
      };
    },

    /* 압축된 res → 화면이 쓰는 Result (ENGINE §6) */
    unpack: function (res, me, round, game) {
      var rows = (res.rows || []).map(function (r) {
        var parts = {}; PARTS.forEach(function (k, i) { parts[k] = (r.pt && r.pt[i]) || 0; });
        return { pid: r.p, name: r.n || '?', rank: r.rk, correct: !!r.cr, abstain: !!r.ab, lost: !!r.lo, left: !!r.lf, total: r.tt, stars: r.st, forfeit: !!r.fo, tie: !!r.ti, t: r.t, parts: parts };
      });
      var mine = null; rows.forEach(function (r) { if (r.pid === me) mine = r; });
      return {
        score: mine ? { correct: mine.correct, abstain: mine.abstain, lost: mine.lost, total: mine.total, parts: mine.parts, stars: mine.stars } : null,
        rows: rows, forfeit: res.fo, culprit: res.c, round: round, mode: 'room',
        bet: Core.cleanBet(res.bt != null ? res.bt : (game && game.set && game.set.bet) || ''), set: (game && game.set) || null, mine: mine
      };
    }
  };

  /* ═══════════════ 방 연결 층 ═══════════════ */
  var R = null, offs = [], cur = null, H = null, G = null, UIREF = null, ready = false, busy = false;
  /* 판 도장: 방 상태의 판(rd)과 단계(setup < run < res)를 한 수로. 새 판은 언제나 더 크다. 방장이 하트비트에 얹고(room.hb('mg')),
     게스트는 (1) 내 방 상태가 그보다 뒤처졌으면 스냅샷을 청하고 (2) 옛 상태가 늦게 와도 화면을 되돌리지 않는다 */
  var hi = { ep: 0, s: 0 }, seenRd = 0, mg = { v: 0, ep: 0, since: 0 }, snapAt = 0, STATS = { stale: 0, heals: 0, snaps: 0 };
  function stampOf(g) { return g && g.rd ? (g.rd | 0) * 4 + (g.st === 'run' ? 1 : g.st === 'res' ? 2 : 0) : 0; }
  /* 판의 순서: (그 판을 연 방장 세대, 번호·단계). 세대(코어의 ep)는 방장이 바뀔 때마다 커지므로, 새 방장이 연 판은 번호가 낮거나 겹쳐도 늘 더 새 판이다.
     기기마다 다른 벽시계(t0)로 순서를 정하지 않는다 */
  function ordOf(g) { return { ep: +(g && g.ep) || 0, s: stampOf(g) }; }
  function ordCmp(a, b) { return a.ep !== b.ep ? (a.ep < b.ep ? -1 : 1) : a.s - b.s; }
  function sameRd(a, b) { return !!(a && b) && Core.rk(a) === Core.rk(b); }
  var internal = false, lastSet = '', lastEp = 0, hostTimer = 0, waitTimer = 0, lastRes = null, lastBoard = null, lockOn = false, pendingOpen = null;

  /* 늦참자가 대기 화면에서 '솔로 사건' 을 눌러 혼자 하는 동안은 대기 화면을 다시 띄우지 않는다 */
  var soloPlay = false;      // 대기 화면에서 연습 판을 시작한 늦참자 — 그 판을 나와도 방은 떠나지 않는다
  Rm.soloAway = function (on) { if (on) Rm._soloAt = now(); else Rm._soloAt = 0; soloPlay = !!on; };
  function soloAway() {
    if (!Rm._soloAt) return false;
    var S = MYS.state;
    if (now() - Rm._soloAt < 3000 || (S.mode === 'solo' && S.phase !== 'entry')) return true;
    Rm._soloAt = 0; return false;
  }
  function isHost() { return !!(R && R.isHost); }
  function clk() { return R.clock(); }
  function game() { var S = R && R.state(); return S && S.game ? S.game : null; }
  function myPid() { return R && R.me ? R.me.pid : null; }
  function myName() {
    var pid = myPid(), n = '';
    try { (R.roster() || []).forEach(function (m) { if (m.p === pid) n = m.n; }); } catch (e) {}
    return n;
  }
  function amEnt(g) { return !!(g && g.ent && g.ent.indexOf(myPid()) >= 0); }
  function roomMode() { return !!(cur && MYS.state && MYS.state.mode === 'room'); }

  function wakeOn() {
    if (lockOn) return; lockOn = true;
    try { if (window.LpWakeLock && window.LpWakeLock.acquire) window.LpWakeLock.acquire('mystery'); } catch (e) {}
  }
  function wakeOff() {
    if (!lockOn) return; lockOn = false;
    try { if (window.LpWakeLock && window.LpWakeLock.release) window.LpWakeLock.release(); } catch (e) {}
  }

  /* ── 저장(새로고침·승계에 견딘다) ── */
  function subKey() { return 'lpmys:sub:' + R.code + ':' + (cur ? Core.rk(cur) : 0); }      // 시드까지 — 판 번호가 겹쳐도(뒤처진 기기의 승계) 지난 판의 답이 새 판에 실리지 않는다
  function hostKey(g) { return 'lpmys:host:' + R.code + ':' + Core.rk(g); }      // 방장 저장분도 판의 이름표로 — 번호가 겹친 새 판이 옛 판의 답을 읽지 않는다
  function saveGuest() { if (!R || !cur) return; MYS.store.sset(subKey(), { final: G.final, draft: G.draft }); }
  function saveHost() { if (!R || !H) return; MYS.store.sset(hostKey(H), { subs: H.subs }); }
  function freshG() { return { final: null, draft: null, draftSent: '', draftAt: 0, draftT: 0, sending: false, acked: false, tries: 0, rt: 0, stop: false, autoDone: false, warned: false }; }
  function loadGuest() {
    var v = MYS.store.sget(subKey(), null);
    if (v && (v.final || v.draft)) { G.final = v.final || null; G.draft = v.draft || null; }
  }

  /* ── 방장 쪽 ── */
  function ensureH(g) {
    if (!H || !sameRd(H, g)) {
      H = Core.newHost(g.rd, g.seed, g.ep);
      var v = MYS.store.sget(hostKey(g), null);
      if (v && v.subs) H.subs = v.subs;
    }
    return H;
  }
  function onIntent(from, a, x) {
    if (a !== 'accuse') return { reject: 'unknown' };
    if (!R || !R.isHost) return { reject: 'nothost' };
    var g = game(); if (!g) return { reject: 'closed' };
    ensureH(g);
    var r = Core.accept(H, g, from && from.p, x || {}, clk());
    if (!r.ok) return { reject: r.reason };
    if (!r.dup) saveHost();
    return undefined;   // setState 없이 돌려주면 코어가 ack 한다. sub 방송은 hostTick 이 1초 단위로 모은다
  }
  function publishSubs() {
    var g = game(); if (!g || g.st !== 'run' || !H) return;
    var m = Core.subMap(H);
    H.dirty = false; H.lastFlush = now();
    R.setState(function (S) {
      if (!S.game || !sameRd(S.game, g) || S.game.st !== 'run') return;
      var sb = Object.assign({}, S.game.sb, S.game.sub, m.sub);      // 한 번이라도 '냈다'고 방에 적힌 사람 — 방장이 바뀌어 sub 가 다시 쓰여도 남는다(사라진 답을 가려낸다)
      S.game.sb = sb; S.game.sub = m.sub; S.game.n = m.n;
    });
  }
  function fairFor(g) {
    var F = window.LpFair;
    if (!F || !F.rng) return undefined;
    return function (list) {
      var sorted = list.slice().sort();
      try { var q = F.rng('mys|' + g.seed + '|' + g.round + '|' + g.rd, 'tie'); return q.shuffle(sorted); } catch (e) { return sorted; }
    };
  }
  function finalizeNow() {
    var g = game(); if (!g || g.st !== 'run' || !R.isHost || !H || H.fin) return;
    H.fin = true;
    var res;
    var here = {}; try { (R.roster() || []).forEach(function (m) { if (m.c !== 'off') here[m.p] = 1; }); } catch (e) {}      // 공용 코어는 나가기(bye)를 c:'off' 로 남긴다 — 명단에 없거나 끊김이면 '나감'
    var gone = (g.ent || []).filter(function (p) { return !here[p]; });      // 방을 나간 사람 — 규칙대로 기권(오답)이지만 표에 '나감' 으로 보인다
    try { res = Core.finalize(H, g, { fair: fairFor(g), left: gone }); }
    catch (e) { MYS.dev.err('room.finalize', e); H.fin = false; return; }
    var rv = clk(), m = Core.subMap(H);
    R.setState(function (S) {
      if (!S.game || !sameRd(S.game, g) || S.game.st !== 'run') return;
      S.game.st = 'res'; S.game.rv = rv; S.game.res = res; S.game.sub = m.sub; S.game.n = m.n;
    });
    try { R.x('board', { rd: g.rd, rk: Core.rk(g), res: res, rv: rv }); R.x('rv', { rd: g.rd, rk: Core.rk(g), at: rv }); } catch (e) {}
    try { R.end(); } catch (e) {}
    wakeOff();
  }
  function hostTick() {
    if (!R || !R.isHost) return;
    var g = game();
    if (g && g.rd) { try { R.hb('mg', stampOf(g)); R.hb('mge', +g.ep || 0); } catch (e) {} }      // 하트비트에 판 도장을 얹는다(추가 메시지 없음)
    if (!g || g.st !== 'run') return;
    ensureH(g);
    var c = clk(), t = now();
    if (H.dirty && t - H.lastFlush >= CFG.flush) publishSubs();
    if (c < g.t0) return;
    var ros = {}; (R.roster() || []).forEach(function (m) { ros[m.p] = m; });
    var all = Core.complete(H, g, ros, t);
    if (H.force || c >= Core.deadline(g) + CFG.grace || (c >= H.hold && all)) finalizeNow();
  }
  /* 승계: 방 시계가 '옛 방장 시계 + 오프셋' 에서 '내 벽시계' 로 바뀐다. 판의 절대 시각(t0·rv)을 같은 만큼 옮겨 남은 시간이 그대로이게 한다 */
  function shiftClock(g) {
    var off = R && +R._off;
    if (!isFinite(off) || Math.abs(off) < 50) return;
    R.setState(function (S) {
      var x = S.game; if (!x || x.rd !== g.rd || x._sh === R.ep) return;
      x.t0 = Math.round(x.t0 - off); if (x.rv != null) x.rv = Math.round(x.rv - off); x._sh = R.ep;
    });
    R._off = 0;
  }
  function becomeHost() {
    var g = game(); if (!g) return;
    R.onIntent(onIntent);
    if (g.st === 'run' || g.st === 'res') shiftClock(g);
    if (g.st === 'run') {
      ensureH(g);
      H.hold = clk() + CFG.hold; H.dirty = true; H.lastFlush = 0;   // 옛 방장 메모리는 사라졌다 — sub 를 내 메모리 기준으로 다시 쓴다
      if (sameRd(cur, g) && G.final) Core.accept(H, g, myPid(), Object.assign({}, G.final.a, { ts: G.final.ts, fin: 1 }), clk());
      else if (sameRd(cur, g) && G.draft) Core.accept(H, g, myPid(), Object.assign({}, G.draft, { fin: 0 }), clk());
      if (cur && G.final) G.acked = true;
      wakeOn();
    }
  }

  /* ── 게스트(와 방장 자신)의 제출 ── */
  function curHn(fallback) {
    try { if (MYS.shell && MYS.shell.hints && MYS.shell.hints.cost) return MYS.shell.hints.cost() | 0; } catch (e) {}
    var h = MYS.state && MYS.state.hints;
    if (h && h.used != null) return Math.max(0, (h.used | 0) - (h.free | 0));
    return fallback | 0;
  }
  function complete(answer) {
    var a = Object.assign({}, answer || {}), S = MYS.state;
    a.hn = curHn(a.hn);      // 늘 '지금' 낸 힌트 값 — 초안을 만든 뒤 산 힌트도 자동 제출·방장 확정에서 빠지지 않는다
    if (a.rp == null) {
      var seen = MYS.store.get('lp_mys_seen', []);
      a.rp = rules().isRepeat(seen, S.round) ? 1 : 0;
    }
    return rules().answerClean(MYS.data.case, a);
  }
  function relNow() { return Math.max(0, clk() - (MYS.state.t0 || 0)); }
  function acked() { var g = game(); return !!(g && cur && sameRd(g, cur) && g.sub && g.sub[myPid()]); }
  function backoff(n) { var a = CFG.retry; return a[Math.min(n, a.length - 1)]; }

  function pushFinal(force) {
    clearTimeout(G.rt);
    if (!R || !cur || !G.final || G.stop) return;
    if (isHost()) return;                                  // 방장은 자기 답을 직접 넣는다(submit)
    if (!force && G.acked) return;
    if (G.sending) return;
    if (G.tries >= CFG.maxTries) return;
    G.sending = true; var n = G.tries++, mine = cur;
    var x = Object.assign({}, G.final.a, { fin: 1, ts: G.final.ts, rk: Core.rk(cur) });
    var done = function (res) {
      G.sending = false;
      if (cur !== mine) return;      // 그 사이 판이 바뀌었다(번호가 같아도 다른 판이면 cur 가 새 객체다)
      if (res && res.ok) { G.rt = setTimeout(function () { if (!G.acked) { if (n > 0) toast('r.toast.resend'); pushFinal(true); } }, CFG.verify); return; }
      if (res && (res.reason === 'closed' || res.reason === 'notin' || res.reason === 'bad')) { G.stop = true; return; }
      G.rt = setTimeout(function () { pushFinal(false); }, backoff(n));
    };
    var p; try { p = R.intent('accuse', x); } catch (e) { p = null; }
    if (p && p.then) p.then(done, function () { done(null); }); else done(null);
  }
  function sendDraft(force) {
    clearTimeout(G.draftT); G.draftT = 0;
    if (!R || !cur || G.final || G.stop || !G.draft) return;
    var x = Object.assign({}, G.draft, { fin: 0, rk: Core.rk(cur) }), key = JSON.stringify(x);
    if (key === G.draftSent) return;
    var wait = G.draftAt + CFG.draft - now();
    if (!force && wait > 0) { G.draftT = setTimeout(function () { sendDraft(false); }, wait); return; }
    G.draftSent = key; G.draftAt = now();
    if (isHost()) { ensureH(game()); Core.accept(H, game(), myPid(), x, clk()); saveHost(); return; }
    try { var p = R.intent('accuse', x); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  function acceptable() { var g = game(); return !!(R && cur && g && sameRd(g, cur) && g.st === 'run' && MYS.state.mode === 'room'); }

  /* 초안: 고르는 즉시(초당 1통으로 합쳐) 방장에게. 잠긴 폰은 마감 때 방장이 이것을 최종으로 인정한다 */
  Rm.draft = function (d) {
    if (!acceptable() || !d) return false;
    var a = complete(d); if (!a) return false;
    G.draft = a; saveGuest(); sendDraft(false);
    return true;
  };

  /* 최종 제출. final=false 면 초안. 한 판에 한 번(첫 제출 우선) */
  Rm.submit = function (answer, final) {
    if (!final) return Rm.draft(answer);
    if (!acceptable()) return false;
    if (G.final) return true;
    var a = complete(answer); if (!a) return false;
    G.final = { a: a, ts: relNow() }; G.draft = a; saveGuest();
    clearTimeout(G.draftT);
    if (isHost()) {
      var g = game(); ensureH(g);
      Core.accept(H, g, myPid(), Object.assign({}, a, { fin: 1, ts: G.final.ts }), clk());
      saveHost(); G.acked = true; hostTick();
      MYS.state.set('submitted', true);
      emit('submit:ack', { pid: myPid() });
    } else { MYS.state.set('submitted', true); G.tries = 0; pushFinal(true); }
    return true;
  };

  function onAck(g) {
    if (!cur || !G) return;
    var was = G.acked; G.acked = !!(g.sub && g.sub[myPid()]);
    if (G.acked && !was && G.final) emit('submit:ack', { pid: myPid() });
  }

  /* ── 라운드 시작·끝 (공유 시계로 모든 기기가 같은 단계로) ── */
  function startRound(g) {
    soloPlay = false;
    var restored = false, key = 'lpmys:' + R.code + ':' + g.seed;
    MYS.clock.useRoom(function () { return R.clock(); });
    var saved = MYS.store.sget(key, null);
    if (saved && saved.d && saved.d.mode === 'room' && saved.d.seed === g.seed && saved.d.t0 === g.t0) {
      try { if (MYS.persist.load(key)) restored = !!MYS.round.resume(); } catch (e) { MYS.dev.err('room.restore', e); }
    }
    if (!restored) MYS.round.begin({ mode: 'room', seed: g.seed, t0: g.t0, dur: g.dur, ent: g.ent, code: R.code, me: { pid: myPid(), name: myName() } });
    cur = { rd: g.rd, seed: g.seed, ep: +g.ep || 0, done: false };
    G = freshG(); loadGuest();
    if (G.final) G.acked = acked();
    emit('room:wait', { on: false });
    try { if (MYS.entry && MYS.entry.hide) MYS.entry.hide(); } catch (e) {}
    wakeOn();
    if (isHost()) { ensureH(g); if (G.final) Core.accept(H, g, myPid(), Object.assign({}, G.final.a, { fin: 1, ts: G.final.ts }), clk()); }
    else if (G.final && !G.acked) { G.tries = 0; pushFinal(true); }
  }
  function finishRound(g) {
    if (!cur || cur.done || !g || !g.res) return;
    cur.done = true; lastRes = g.res;
    var set = g.set || (game() && game().set) || null;
    var result = Core.unpack(g.res, myPid(), MYS.state.round, { set: set });
    lastBoard = result;
    var S = MYS.state;
    S.set('result', result); S.set('submitted', true);
    try {   // 해 본 조합 기록(속도 ×0.5 판정용) — 방은 연습이 없다
      var seen = MYS.store.get('lp_mys_seen', []);
      MYS.store.set('lp_mys_seen', rules().seenAdd(seen, S.round, false));
    } catch (e) {}
    clearTimeout(G.rt); clearTimeout(G.draftT);
    emit('result', { result: result });
    var ph = S.phase;
    if (ph === 'countdown' || ph === 'investigate' || ph === 'accuse') {
      var from = g.rv != null ? Math.max(0, clk() - g.rv) : 0;
      MYS.round.go('reveal', { jump: true, from: from, room: true });
    }
    wakeOff();
  }
  function onRv(d) {    // x('rv') — 상태가 아직 안 왔어도 공개는 시작한다(결과는 board 가 오면 채워진다)
    if (!cur || cur.done || !d || d.rd !== cur.rd || (d.rk != null && d.rk !== Core.rk(cur))) return;
    var S = MYS.state, ph = S.phase;
    if (ph === 'countdown' || ph === 'investigate' || ph === 'accuse') MYS.round.go('reveal', { jump: true, from: Math.max(0, clk() - (d.at || clk())), room: true });
  }
  function leaveRound(toLobby, quiet) {
    var had = !!cur;
    if (G) { clearTimeout(G.rt); clearTimeout(G.draftT); }
    cur = null; G = freshG(); H = null; lastRes = null;
    wakeOff();
    emit('room:wait', { on: false });
    if (had && !quiet && MYS.state.mode === 'room') {
      MYS.clock.useRoom(null);
      internal = true;
      try { MYS.round.reset({ to: toLobby ? 'lobby' : 'entry' }); } finally { internal = false; }
    }
  }

  /* ── 상태 따라가기 ── */
  function waitInfo(g, S) {
    var ent = g.ent || [], c = clk(), dl = g.t0 + g.dur + (T().accuseExtraMs || 60000);
    return { on: true, st: g.st, n: g.n | 0, m: ent.length, left: Math.max(0, dl - c), reveal: g.st === 'res',
      rows: g.res ? g.res.rows.map(function (r) { return { name: r.n || '?', rank: r.rk, total: r.tt, forfeit: !!r.fo, left: !!r.lf }; }) : null,
      bet: Core.cleanBet((g.res && g.res.bt != null ? g.res.bt : g.set && g.set.bet) || '') };
  }
  function sync() {
    var S = R && R.state(); if (!S) return;
    var g = S.game;
    if (g && (g.rd | 0) > seenRd) seenRd = g.rd | 0;      // 이 기기가 본 가장 높은 판 번호(버린 옛 상태 포함)
    if (S.phase === 'lobby') {
      if (cur) leaveRound(true);
      emit('room:wait', { on: false });
      if (R.isHost && g && g.st === 'res') {      // 지난 판 결과를 방 상태에서 치운다(다음 시작 때까지 매 방송에 실리지 않게)
        R.setState(function (S2) { if (S2.game && S2.game.st === 'res' && S2.phase === 'lobby') S2.game = { st: 'setup', rd: S2.game.rd | 0, set: S2.game.set || Core.cleanSet(null), pcl: S2.game.pcl || '' }; });
      }
      return;
    }
    if (!g || !g.rd || g.st === 'setup') return;
    var o = ordOf(g);
    /* 늦게 도착한 옛 상태 — 화면을 옛 판·옛 단계로 되돌리지 않는다.
       순서는 (판을 연 방장 세대, 번호·단계): 한 판 뒤처진 기기가 방장을 이어받아 번호를 다시 써도 세대가 높아 새 판으로 받는다(버리면 영영 못 따라온다).
       같은 세대 안에서는 번호·단계가 낮으면 옛 상태다 — 승계로 시작 시각(t0)이 옮겨진 같은 판의 옛 상태도 여기서 걸러진다. */
    if (ordCmp(o, hi) < 0) { STATS.stale++; return; }
    hi = o;
    if (g.st === 'run') {
      if (amEnt(g)) {
        if (!sameRd(cur, g)) { if (cur) leaveRound(false, true); startRound(g); }
        else { if (g.t0 !== MYS.state.t0 && MYS.state.mode === 'room') MYS.state.set('t0', g.t0); onAck(g); }   // 승계로 판 시작 시각이 옮겨졌다 — 내 화면 시계도 따라간다
      } else if (!soloAway()) emit('room:wait', waitInfo(g, S));
    } else if (g.st === 'res') {
      if (amEnt(g)) {
        if (!sameRd(cur, g)) {                // 공개 중·결과 단계에서 다시 들어온 기기: 판을 다시 열고 바로 결과로
          if (cur) leaveRound(false, true);
          startRound(g);
        }
        finishRound(g);
      } else if (!soloAway()) emit('room:wait', waitInfo(g, S));
    }
  }

  /* ── 따라잡기(게스트): 연결돼 있는데 방장의 판보다 뒤처진 채 남지 않게 ──
     ① 방장 도장 > 내 방 상태 도장이 CFG.behind 넘게 이어지면 코어에 스냅샷을 다시 청한다(코어 자체의 hs 갭 검사가 놓친 경우의 보험).
     ② 방 상태는 최신인데 화면(cur)이 따라오지 못했으면 sync() 를 다시 돌린다. 판 도장 때문에 옛 상태로는 절대 되돌아가지 않는다. */
  function converge() {
    if (!R || R.isHost || !mg.v) return;
    var S = R.state(), g = S && S.game, t = now();
    if (!S || S.phase === 'lobby') { mg.since = 0; return; }
    if (ordCmp({ ep: mg.ep, s: mg.v }, ordOf(g)) > 0) {
      if (!mg.since) mg.since = t;
      if (t - mg.since >= CFG.behind && t - snapAt >= CFG.snap) {
        snapAt = t; STATS.snaps++;
        try { if (typeof R._snapReq === 'function') R._snapReq(true); } catch (e) { MYS.dev.err('room.snapReq', e); }
      }
      return;
    }
    mg.since = 0;
    if (g && (g.st === 'run' || g.st === 'res') && amEnt(g) && !soloAway() && (!sameRd(cur, g) || (g.st === 'res' && !cur.done))) {
      STATS.heals++;
      try { sync(); } catch (e) { MYS.dev.err('room.converge', e); }
    }
  }

  /* ── 자동 제출: 마감 직전에 고른 답을 낸다(고른 게 없으면 기권) ── */
  function onTick() {
    if (!R || !cur || MYS.state.mode !== 'room') return;
    var g = game(); if (!g || g.st !== 'run' || G.final || G.autoDone) return;
    var dl = Core.deadline(g);
    if (!G.warned && clk() >= dl - (T().autoSubmitWarnMs || 10000) && clk() < dl - CFG.auto) {      // 아무것도 안 골랐으면 '안 고르면 오답' 을 마감 10초 전에 한 번 알린다(고른 사람은 지목 화면이 알린다)
      G.warned = true;
      if (Core.abOn(g.set) && !(MYS.state.draft && MYS.state.draft.w) && !(G.draft && G.draft.w)) toast('r.toast.noPick');
    }
    if (clk() < dl - CFG.auto) return;
    G.autoDone = true;
    var d = MYS.state.draft || G.draft;
    if (d && d.w) { Rm.submit(Object.assign({}, d, { fin: 1 }), true); toast('r.toast.autoSent'); }
  }
  function onVisibility() {
    var hidden = document.visibilityState === 'hidden';
    if (R && cur && hidden) sendDraft(true);          // 잠기기 직전에 한 번 더
    if (!hidden && R) { try { sync(); hostTick(); } catch (e) { MYS.dev.err('room.vis', e); } if (R && R.isHost && game() && game().st === 'run') wakeOn(); }
  }

  /* ── 바인딩 ── */
  function bind(room) {
    if (!room || room === R) return;
    if (room.gameId && room.gameId !== 'mystery') return;
    if (R) unbind(true);
    R = room; lastEp = room.ep; G = freshG(); H = null; hi = { ep: 0, s: 0 }; seenRd = 0; mg = { v: 0, ep: 0, since: 0 }; snapAt = 0;
    try { document.documentElement.classList.add('mys-inroom'); } catch (e) {}      // 사이트 방 알약(.lpr-hud)이 오른쪽 위에 뜬다 — 공개의 [건너뛰기] 를 왼쪽으로(50-room.css)
    offs.push(room.on('state', function () {
      if (room.ep !== lastEp) epMoved();
      var sk = JSON.stringify(Rm.settings()); if (sk !== lastSet) { lastSet = sk; emit('room:set', Rm.settings()); }      // 결과 화면의 내기 줄이 따라 바뀐다
      sync();
    }));
    offs.push(room.on('phase', function (ph) { if (ph === 'lobby') sync(); }));
    offs.push(room.on('roster', function () { emit('room:roster', { list: Rm.roster() }); }));
    offs.push(room.on('hb', function (from, d) {
      if (from != null || !d || typeof d.mg !== 'number') return;
      var e = +d.mge || 0;
      if (d.mg !== mg.v || e !== mg.ep) mg.since = 0;
      mg.v = d.mg; mg.ep = e;
      if ((d.mg >> 2) > seenRd) seenRd = d.mg >> 2;      // 스냅샷은 못 받았어도 그 번호의 판이 있었다는 것은 안다
    }));      // 방장(from=null)의 판 도장
    offs.push(room.on('takeover', function () { epMoved(); }));
    offs.push(room.on('x', function (k, d, from) {
      if (!d || from != null || (R && R.isHost)) return;   // board·rv 는 방장이 보낸 것(from=null)만 믿는다 — 게스트가 보낸 것이거나 내가 방장이면 무시
      if (k === 'board') { if (cur && !cur.done && d.rd === cur.rd && (d.rk == null || d.rk === Core.rk(cur))) finishRound({ rd: d.rd, res: d.res, rv: d.rv }); }
      else if (k === 'rv') onRv(d);
    }));
    if (room.onIntent) room.onIntent(onIntent);
    offs.push(MYS.bus.on('tick', onTick));
    hostTimer = setInterval(function () {
      try { hostTick(); } catch (e) { MYS.dev.err('room.hostTick', e); }
    }, CFG.tick);
    waitTimer = setInterval(function () {
      converge();
      var S = R && R.state(), g = S && S.game;
      if (g && S.phase !== 'lobby' && (g.st === 'run' || g.st === 'res') && !amEnt(g) && !soloAway()) emit('room:wait', waitInfo(g, S));
    }, 500);
    try { MYS.entry && MYS.entry.hide && MYS.entry.hide(); } catch (e) {}
    try { MYS.assets.phase('P1'); } catch (e) {}
    emit('room:roster', { list: Rm.roster() });
    if (Rm.lobby && Rm.lobby.onBind) Rm.lobby.onBind(room);
    sync();
  }
  /* 방장 세대가 바뀌었다. 세대가 뒤로 갔으면(승계가 취소돼 옛 방장이 돌아옴) 그 사이 본 것은 무효다 — 순서 기억을 비우고 돌아온 방장의 상태를 그대로 따른다 */
  function epMoved() {
    if (!R) return;
    if (R.ep < lastEp) hi = { ep: 0, s: 0 };
    lastEp = R.ep; hostChanged();
  }
  function hostChanged() {
    // 방장이 바뀌었다 — 방장 메모리의 답은 사라졌다. 게스트는 최종·초안을 즉시 다시 보낸다
    if (!R) return;
    if (R.isHost) { becomeHost(); toast('r.toast.hostMoved'); return; }
    if (R.onIntent) R.onIntent(onIntent);
    if (cur && G) {
      G.acked = false; G.tries = 0; G.stop = false; G.sending = false; G.draftSent = '';
      if (G.final) pushFinal(true); else if (G.draft) sendDraft(true);
      toast('r.toast.hostMoved');
    }
  }
  function unbind(silent) {
    soloPlay = false;
    offs.forEach(function (f) { try { f(); } catch (e) {} }); offs = [];
    clearInterval(hostTimer); clearInterval(waitTimer); hostTimer = waitTimer = 0;
    var had = !!cur;
    if (had) { clearTimeout(G.rt); clearTimeout(G.draftT); }
    cur = null; H = null; G = freshG(); lastRes = null; hi = { ep: 0, s: 0 }; seenRd = 0; mg = { v: 0, ep: 0, since: 0 };
    wakeOff();
    emit('room:wait', { on: false });
    if (Rm.lobby && Rm.lobby.onUnbind) Rm.lobby.onUnbind();
    R = null;
    try { document.documentElement.classList.remove('mys-inroom'); } catch (e) {}
    if (had && !silent && MYS.state.mode === 'room') { MYS.clock.useRoom(null); internal = true; try { MYS.round.reset({ to: 'entry' }); } finally { internal = false; } }
    emit('room:roster', { list: [] });
  }

  /* 단계 리셋(한 판 더 · 나가기)을 방에 알린다: 방장이 '한 판 더' → 대기실로, 나가기 → 방 떠나기 */
  MYS.bus.on('phase', function (p) {
    if (!p || !p.meta || !p.meta.reset || !R || internal) return;
    if (p.meta.to === 'entry' && soloPlay && !cur) {
      /* 늦참 대기에서 시작한 연습 판을 끝내고(또는 메뉴로) 나온 것 — 방을 떠나는 게 아니다. 진입 화면은 걷고 대기 화면이 돌아온다 */
      soloPlay = false; Rm._soloAt = 0;
      setTimeout(function () { try { if (R && MYS.entry && MYS.entry.hide) MYS.entry.hide(); } catch (e) {} try { if (R) sync(); } catch (e) {} }, 0);
      return;
    }
    if (p.meta.to === 'lobby') {
      if (R.isHost && R.state() && R.state().phase !== 'lobby') { try { R.toLobby(); } catch (e) { MYS.dev.err('room.toLobby', e); } }
    } else if (p.meta.to === 'entry') {
      try { R.leave(); } catch (e) {}
    }
  });
  MYS.bus.on('accuse:draft', function (p) { var d = p && (p.draft || p); if (d && R) Rm.draft(d); });
  MYS.bus.on('hint:shown', function () {      // 초안을 만든 뒤 힌트를 샀다 — 잠긴 폰의 초안을 방장이 확정해도 값이 맞게 새 초안을 보낸다
    if (!R || !cur || !G || G.final || !G.draft || !acceptable()) return;
    var a = complete(G.draft); if (!a || a.hn === G.draft.hn) return;
    G.draft = a; saveGuest(); sendDraft(false);
  });
  MYS.bus.on('accuse:submit', function (p) { var a = p && (p.answer || p); if (a && R && MYS.state.mode === 'room') Rm.submit(a, true); });
  try { document.addEventListener('visibilitychange', onVisibility); window.addEventListener('pagehide', function () { if (R && cur) sendDraft(true); }); } catch (e) {}

  /* 직전 판과 (범인, 거짓말쟁이) 가 같으면 시드를 파생해 다시 뽑는다(최대 8번). 시드→판 대응은 그대로라 모두가 같은 판을 본다 */
  function freshSeed(seed, prevKey) {
    var prev = arguments.length > 1 ? prevKey : Rm._prevCL, s0 = seed >>> 0;      // 방에서는 방 상태(game.pcl)에서 읽는다 — 방장이 바뀌거나 새로고침해도 이어진다
    function cl(sd) { var r = rules().pickCase(MYS.data.case, sd, {}); return r.c + '|' + r.l; }
    try {
      var k = 0, key = cl(s0);
      while (prev && key === prev && k < 8) { k++; s0 = (Math.imul(s0, 2654435761) + k) >>> 0; key = cl(s0); }
      Rm._prevCL = key;
    } catch (e) { MYS.dev.err('room.freshSeed', e); }
    return s0;
  }

  /* ── 방장 시작 ── */
  Rm.hostStart = function (o) {
    o = o || {};
    var room = o.room || R;
    if (!room || !room.isHost || busy) return Promise.resolve(false);
    var S = room.state(); if (!S || S.phase !== 'lobby') return Promise.resolve(false);
    busy = true;
    var ent = S.roster.filter(function (m) { return (m.r === 'host' || m.r === 'player') && m.c !== 'off'; }).map(function (m) { return m.p; }).sort();
    var nm = {}; S.roster.forEach(function (m) { if (ent.indexOf(m.p) >= 0) nm[m.p] = m.n; });
    /* 판 번호는 이 기기가 본 가장 높은 번호 + 1 — 내 방 상태가 한 판 뒤처진 채 방장을 이어받아도 번호를 다시 쓰지 않는다(seenRd = 방 상태·옛 방장 하트비트로 본 가장 높은 번호).
       그래도 지난 판을 전혀 모르는 기기는 번호를 겹쳐 쓸 수 있다 — 그래서 판은 번호가 아니라 이름표(번호·시드·방장 세대)로 구분한다 */
    var rd = Math.max((S.game && S.game.rd) | 0, room === R ? seenRd : 0) + 1, set = S.game && S.game.set, prevCL = (S.game && S.game.pcl) || '';
    var pinned = o.seed != null ? o.seed >>> 0 : (MYS.round.urlSeed ? MYS.round.urlSeed() : null);
    var drawn;
    if (pinned != null) drawn = Promise.resolve({ seed: pinned >>> 0, round: 0, startAt: room.clock() });
    else if (window.LpFair && window.LpFair.draw) {
      drawn = window.LpFair.draw(room, { params: { g: 'mystery', rd: rd, ent: ent } }).then(function (d) { return { seed: u32(d.seed), round: d.round | 0, startAt: d.startAt }; });
    } else {
      var b = new Uint8Array(4); try { window.crypto.getRandomValues(b); } catch (e) { b[0] = now() & 255; }
      drawn = Promise.resolve({ seed: u32(b), round: 0, startAt: room.clock() });
    }
    return drawn.then(function (d) {
      if (!room.isHost || room._left) return false;
      var t0 = Math.round(d.startAt + (T().countdownMs || 3000));
      var pcl = prevCL;
      if (pinned == null) { d.seed = freshSeed(d.seed, prevCL || null); pcl = Rm._prevCL || prevCL; }
      var g = Core.newGame({ rd: rd, ep: room.ep, seed: d.seed, round: d.round, t0: t0, dur: T().investigateMs || 360000, ent: ent, nm: nm, set: set, pcl: pcl });
      H = Core.newHost(rd, g.seed, g.ep);
      MYS.store.sdel(hostKey(g));
      room.setState(function (S2) { S2.game = g; });
      room.start({ countdownMs: Math.max(0, t0 - room.clock()) });
      wakeOn();
      return true;
    }).catch(function (e) {
      MYS.dev.err('room.hostStart', e);
      toast('r.toast.noRoom');
      return false;
    }).then(function (ok) { busy = false; return ok; });
  };

  Rm.closeNow = function () {
    if (!R || !R.isHost) return false;
    var g = game(); if (!g || g.st !== 'run') return false;
    ensureH(g); H.force = true; toast('r.toast.closed'); hostTick();
    return true;
  };

  /* ── 내기·옵션 (방장, 대기실·결과 단계에서만) ── */
  Rm.settings = function () {
    var g = game(), s = (g && g.set) || {};
    return { bet: Core.cleanBet(s.bet || ''), noPenaltyIfAllRight: !!s.np, includeAbstain: Core.abOn(s) };
  };
  Rm.setSettings = function (o) {
    if (!R || !R.isHost) return false;
    var g = game(); if (g && g.st === 'run') return false;
    var cur0 = (g && g.set) || {}, next = Core.cleanSet(o, cur0);
    if (o && o.bet && !next.bet && String(o.bet).trim()) toast('r.toast.badBet');   // 금칙어로 지워졌으면 말없이 비우지 않고 알린다
    if (g && g.set && JSON.stringify(g.set) === JSON.stringify(next)) return true;      // 같은 값이면 방송하지 않는다(blur·change 가 연달아 와도 한 통)
    R.setState(function (S) {
      if (!S.game) S.game = { st: 'setup', rd: 0 };
      if (S.game.st === 'run') return;
      S.game.set = next;
    });
    return true;
  };
  Rm.board = function () { return lastBoard; };
  function names() {
    var b = lastBoard; if (!b || !b.rows) return [];
    return b.rows.filter(function (r) { return r.forfeit; }).map(function (r) { return r.name; });
  }
  function copyText(txt) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(txt).then(function () { return true; }, function () { return fallbackCopy(txt); }); } catch (e) {}
    return Promise.resolve(fallbackCopy(txt));
  }
  function fallbackCopy(txt) {
    try {
      var ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0;left:0;top:0';
      document.body.appendChild(ta); ta.select(); var ok = document.execCommand('copy'); ta.remove(); return !!ok;
    } catch (e) { return false; }
  }
  Rm.copyNames = function () {
    var n = names(); if (!n.length) { toast('r.toast.nobody'); return Promise.resolve(false); }
    return copyText(n.join(', ')).then(function (ok) { toast(ok ? 'r.toast.copied' : 'r.toast.copyFail'); return ok; });
  };
  Rm.openRoulette = function () {
    var n = names();
    var go = function () { try { window.open('/games/roulette/', '_blank', 'noopener'); } catch (e) {} };
    if (!n.length) { go(); return Promise.resolve(false); }
    return copyText(n.join('\n')).then(function (ok) { toast(ok ? 'r.toast.copied' : 'r.toast.copyFail'); go(); return ok; });   // 룰렛 자동 수신은 v1.1 — 지금은 이름을 복사해 붙여넣게 한다
  };

  /* ── 읽기 ── */
  Rm.active = function () { return !!R; };
  Rm.isHost = isHost;
  Rm.pid = function () { return R ? myPid() : null; };
  Rm.code = function () { return R ? R.code : null; };
  Rm.roster = function () {
    if (!R) return [];
    return (R.roster() || []).filter(function (m) { return m.r === 'host' || m.r === 'player' || m.r === 'spec'; })
      .map(function (m) { return { pid: m.p, name: m.n, host: m.r === 'host', on: m.c === 'on' }; });
  };
  Rm.room = function () { return R; };
  Rm.ready = function () { return ready; };
  Rm.waiting = function () { var g = game(); return !!(R && g && g.st && g.st !== 'setup' && R.state().phase !== 'lobby' && !amEnt(g)); };

  /* ── UI 연결(공용 로비 UI) ── */
  Rm.openHub = function () {
    var U = UIREF;
    if (!U) { pendingOpen = true; emit('room:loading', { on: true }); return false; }
    try {
      if (U.openHub) U.openHub({ gameId: 'mystery' });
      else if (U.openCreate) U.openCreate({ gameId: 'mystery' });
      return true;
    } catch (e) { MYS.dev.err('room.openHub', e); return false; }
  };
  Rm.init = function () {
    var q = (window.LpRoomsQ = window.LpRoomsQ || []);
    q.push(function (LpRooms, UI) {
      try {
        LpRooms.adapter({ gameId: 'mystery', kind: 'draw', seats: null, max: 12, lateJoin: 'nextRound', migratable: true, delta: true,
          canStart: function () { return true; },
          initGame: function () { return { st: 'setup', rd: 0, set: Core.cleanSet(null) }; } });
        UI.config({
          gameId: 'mystery', lobby: 'full', minPlayers: 1,
          createOpts: function () { return { max: 12 }; },
          onStart: function (room) { Rm.hostStart({ room: room }); return false; },
          lobbyNote: function (room) { return MYS.i18n.t(room && room.isHost ? 'r.lobby.hostAwake' : 'r.lobby.note'); }
        });
        UIREF = UI; ready = true;
        UI.on('room', bind);
        UI.on('left', function () { unbind(false); });
        var c = UI.room && UI.room(); if (c) bind(c);
        emit('room:ready', {});
        if (pendingOpen) { pendingOpen = null; emit('room:loading', { on: false }); Rm.openHub(); }
      } catch (e) { MYS.dev.err('room.init', e); }
    });
  };
  Rm._t = { stats: function () { return Object.assign({}, STATS); }, stamp: stampOf, hi: function () { return Object.assign({ seenRd: seenRd }, hi); }, freshSeed: freshSeed, bind: bind, unbind: unbind, sync: sync, hostTick: hostTick, G: function () { return G; }, H: function () { return H; }, cur: function () { return cur; } };
  MYS.mods.add('room');
})();
