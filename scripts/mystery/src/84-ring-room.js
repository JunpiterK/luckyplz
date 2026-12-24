/* 10분 사건부 — 「한 획 도둑」 같이 하기 "모두가 도둑". 방 연결(붙이기·대기실·intent 창구)은 67-s1-group.js 가 하고 여기는 판만 맡는다.
   흐름: steal(75초, 모두 같은 빈 판에서 훔친다) → 방장이 사건을 나눠 준다 → solve(남의 사건 셋, 한 건 100초) → res.
   점수는 시간: 내가 되찾은 시간 + 내 사건을 푼 사람들에게서 훔친 시간. 꼴찌가 벌칙.
   방 상태 game = {v:3, st, ph, rd, ep, …}. 67 은 v 가 2 가 아니면 건드리지 않는다. 앞뒤는 (방장 세대, 번호·단계)로만 정하고 시각은 room.clock() 기준.
   하트비트 도장은 67 의 mg 와 따로 rg·rge(번호×8+단계). 규칙(S.ringRoom.core)은 DOM·시계 없는 순수 함수(시험 tests/ring_room.test.mjs). */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1, G = MYS && MYS.ringRules, K = MYS && MYS.ringCode; if (!S || !S.group || !G || !K) return;
  var el = S.el, L = S.L, Gp = S.group, RR = S.ringRoom = {};
  var CFG = RR.cfg = { cd: 3600, steal: 75000, late: 3000, stake: 100000, n: 3, slack: 30000, stuck: 20000, grace: 20000, lv: 2, tick: 300, retry: [1500, 3000, 6000], verify: 4000, behind: 1200, snap: 2000 };

  /* ═══ 순수 규칙 ═══ */
  function int(v, a, b) { v = Math.round(+v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : a; }
  var boards = {}, houses = {}, checked = {};
  var Core = RR.core = {
    rk: function (g) { return g ? (g.rd | 0) + ':r:' + (+g.ep || 0) : ''; },
    /* 번호×8 + 단계: 훔치기 1 · 잡기 2 · 결과 3 · 그 판이 끝난 대기실(또는 다른 놀이) 4 */
    stamp: function (g) { return g && g.rd ? (g.rd | 0) * 8 + (g.v !== 3 ? 4 : g.st === 'res' ? 3 : g.ph === 'solve' ? 2 : 1) : 0; },
    ord: function (g) { return { ep: +(g && g.ep) || 0, s: Core.stamp(g) }; },
    cmp: function (a, b) { return a.ep !== b.ep ? (a.ep < b.ep ? -1 : 1) : a.s - b.s; },
    newGame: function (o) { return { v: 3, st: 'run', ph: 'steal', rd: o.rd | 0, ep: +o.ep || 0, t0: o.t0, dur: CFG.steal, ent: o.ent.slice(), nm: o.nm || {}, seed: o.seed >>> 0, lv: int(o.lv || CFG.lv, 1, 6), cs: {}, as: {}, fin: {}, res: null, bet: Gp.core.cleanBet(o.bet), ev: o.ev || {}, nx: o.nx || 1 }; },
    toSetup: function (g) { return { v: 2, st: 'setup', kind: 'ring', rd: g.rd | 0, ep: g.ep, nx: g.nx || 1, bet: g.bet || '', ev: g.ev || {} }; },
    board: function (g) { var k = (g.seed >>> 0) + ':' + g.lv; if (!(k in boards)) boards[k] = G.board(g.seed >>> 0, g.lv); return boards[k]; },
    /* 같은 빈 판에서 나온 진짜 사건인가: 모양·자리가 같고, 말버릇은 그대로이거나 '세고 있었다'(t), 도둑은 꼭 한 사람 */
    checkCase: function (g, code) {
      if (typeof code !== 'string') return false; var key = Core.board(g) ? (g.seed >>> 0) + ':' + g.lv + ':' + code : ''; if (!key) return false; if (key in checked) return checked[key];
      var b = Core.board(g), cs = K.unpack(code), ok = false;
      if (cs) {
        var c = cs.b, asc = function (a) { return a.slice().sort(function (x, y) { return x - y; }).join(); };
        ok = c.c === b.c && c.r === b.r && c.it === b.it && c.L <= b.L && asc(c.x) === asc(b.x) && c.g.length === b.g.length &&
          c.g.every(function (q, i) { var p = b.g[i]; return q.w === p.w && q.at === p.at && (q.k === p.k || q.k === 't'); }) && !!K.check(cs).ok;
      }
      return (checked[key] = ok);
    },
    submit: function (g, pid, x) {
      if (!g || g.v !== 3 || !x) return { ok: false, reason: 'closed' };
      if (x.rk !== Core.rk(g)) return { ok: false, reason: 'stale' };
      if (g.ent.indexOf(pid) < 0) return { ok: false, reason: 'notin' };
      if (g.cs[pid]) return { ok: true, dup: true };
      if (g.st !== 'run' || g.ph !== 'steal') return { ok: false, reason: 'closed' };
      if (!Core.checkCase(g, x.code)) return { ok: false, reason: 'bad' };
      return { ok: true, code: x.code };
    },
    /* 집에서 준비한 사건: 판 씨앗에서 뽑으므로 누가 방장이어도 같다 */
    house: function (seed, lv, i) {
      var k = (seed >>> 0) + ':' + lv + ':' + i; if (houses[k]) return houses[k];
      for (var t = 0; t < 12; t++) { var z = K.make({ seed: G.hash('ringroom:' + (seed >>> 0) + ':' + i + ':' + t), lv: lv }); if (!z) continue; var code = K.pack(z), u = K.unpack(code); if (u && K.check(u).ok) return (houses[k] = code); }
      return null;
    },
    /* 나누기: 이름표 순서의 고리에서 내 다음 사람들 것 최대 셋, 모자라면 집 사건. 내 것은 절대 안 준다 */
    assign: function (g) {
      var cs = {}, as = {}, n = g.ent.length;
      g.ent.forEach(function (p) { if (g.cs[p]) cs[p] = g.cs[p]; });
      g.ent.forEach(function (p, i) {
        var a = [], j, h; for (j = 1; j < n && a.length < CFG.n; j++) { var q = g.ent[(i + j) % n]; if (q !== p && cs[q]) a.push(q); }
        for (h = 0; a.length < CFG.n && h < CFG.n; h++) { var key = 'h' + h; if (!cs[key]) { var code = Core.house(g.seed, g.lv, h); if (!code) continue; cs[key] = code; } a.push(key); }
        as[p] = a;
      });
      return { cs: cs, as: as };
    },
    result: function (g, pid, x) {
      if (!g || g.v !== 3 || !x) return { ok: false, reason: 'closed' };
      if (x.rk !== Core.rk(g)) return { ok: false, reason: 'stale' };
      if (g.ent.indexOf(pid) < 0) return { ok: false, reason: 'notin' };
      var i = x.i, a = g.as[pid] || [];
      if (typeof i !== 'number' || i !== Math.floor(i) || i < 0 || i >= a.length) return { ok: false, reason: 'bad' };
      if (g.fin[pid] && g.fin[pid][i]) return { ok: true, dup: true };
      if (g.st !== 'run' || g.ph !== 'solve') return { ok: false, reason: 'closed' };
      if (typeof x.ms !== 'number' || !isFinite(x.ms) || typeof x.miss !== 'number' || !isFinite(x.miss)) return { ok: false, reason: 'bad' };
      return { ok: true, i: i, v: [x.ok === true || x.ok === 1 ? 1 : 0, int(x.ms, 0, CFG.stake), int(x.miss, 0, 99)] };
    },
    record: function (q, pid, i, v) { var f = (q.fin[pid] || []).slice(); while (f.length < i) f.push(null); if (!f[i]) f[i] = v; q.fin[pid] = f; },
    doneCount: function (g, p) { return (g.fin[p] || []).filter(Boolean).length; },
    done: function (g, p) { return g.ph === 'steal' ? !!g.cs[p] : Core.doneCount(g, p) >= (g.as[p] || []).length; },
    /* 모두 끝났나: 끝냈거나, 방을 나갔거나, 끊긴 지 오래면 기다리지 않는다 */
    complete: function (g, ros, off, wall) {
      return g.ent.every(function (p) {
        if (Core.done(g, p)) return true; var m = ros[p]; if (!m) return true;
        if (m.c === 'off') { if (!off[p]) off[p] = wall; return wall - off[p] >= CFG.grace; }
        off[p] = 0; return false;
      });
    },
    /* 점수. 못 푼 사건은 통째로 잃는다. 다만 나간 사람이 손도 못 댄 사건은 세지 않는다 */
    score: function (g, gone) {
      gone = gone || {}; var r = {}; g.ent.forEach(function (p) { r[p] = { p: p, back: 0, stole: 0, solved: 0, by: 0, gone: !!gone[p] && !Core.done(g, p) }; });
      g.ent.forEach(function (p) {
        (g.as[p] || []).forEach(function (key, i) {
          var v = g.fin[p] && g.fin[p][i]; if (!v && gone[p]) return;
          var back = v && v[0] ? K.back(v[1], v[2], CFG.stake) : 0, lost = v && v[0] ? K.lost(v[1], v[2], CFG.stake) : CFG.stake;
          r[p].back += back; if (v && v[0]) r[p].solved++; if (r[key] && key !== p) { r[key].stole += lost; r[key].by++; }
        });
      });
      var rows = g.ent.map(function (p) { var q = r[p]; q.total = q.back + q.stole; return q; });
      rows.sort(function (a, b) { return a.gone !== b.gone ? (a.gone ? 1 : -1) : b.total - a.total || (a.p < b.p ? -1 : 1); });
      rows.forEach(function (q, i) { var u = rows[i - 1]; q.r = u && u.total === q.total && u.gone === q.gone ? u.r : i + 1; });
      var last = rows[rows.length - 1], lose = []; if (rows.length > 1) rows.forEach(function (q) { if (q.r === last.r) lose.push(q.p); }); if (lose.length === rows.length) lose = [];
      var best = null; rows.forEach(function (q) { var per = q.by ? Math.round(q.stole / q.by) : 0; if (per > 0 && (!best || per > best[1] || (per === best[1] && q.p < best[0]))) best = [q.p, per]; });
      return { rows: rows.map(function (q) { return [q.p, q.r, q.total, q.back, q.stole, q.solved, q.gone ? 1 : 0]; }), lose: lose, best: best };
    }
  };

  /* ═══ 방 연결 ═══ */
  var R = null, offs = [], cur = null, off = {}, hi = { ep: 0, s: 0 }, lastEp = 0, seenRd = 0, ringed = false, ran = '', rg = { v: 0, ep: 0, since: 0 }, snapAt = 0, tmr = 0, wake = false;
  function now() { return Date.now(); }
  function clk() { return R.clock(); }
  function raw() { var s = R && R.state(); return (s && s.game) || null; }
  function game() { var g = raw(); return g && g.v === 3 ? g : null; }
  function me() { return R && R.me ? R.me.pid : null; }
  function host() { return !!(R && R.isHost); }
  function inIt(g) { return !!(g && g.ent.indexOf(me()) >= 0); }
  function roster() { var o = {}; try { (R.roster() || []).forEach(function (m) { o[m.p] = m; }); } catch (e) {} return o; }
  function goneMap(g) { var ros = roster(), o = {}; g.ent.forEach(function (p) { if (!ros[p] || ros[p].c === 'off') o[p] = 1; }); return o; }
  function lock(b) { if (wake === b) return; wake = b; try { var W = window.LpWakeLock; if (W) { if (b && W.acquire) W.acquire('mystery'); if (!b && W.release) W.release(); } } catch (e) {} }
  function skey() { return 'lpmys:ring:' + R.code + ':' + cur.rk; }
  function keep() { if (R && cur) MYS.store.sset(skey(), { code: cur.code, got: cur.got, at: cur.at }); }

  /* ── 방장 ── */
  RR.takes = function (g) { return !!(g && (g.v === 3 || g.kind === 'ring')); };
  RR.start = function (room) {
    room = room || R; if (!room || !room.isHost) return false;
    var st = room.state(); if (!st || st.phase === 'starting' || st.phase === 'playing') return false;
    var g0 = st.game || {}, ent = [], nm = {}, seed = 0, i;
    (st.roster || []).forEach(function (m) { if ((m.r === 'host' || m.r === 'player') && m.c !== 'off') { ent.push(m.p); nm[m.p] = m.n; } });
    ent.sort(); if (ent.length > 12) ent.length = 12;
    for (i = 0; i < 20; i++) { seed = Math.floor(Math.random() * 4294967296) >>> 0; if (Core.board({ seed: seed, lv: CFG.lv })) break; }
    var t0 = Math.round(room.clock() + CFG.cd), g = Core.newGame({ rd: Math.max(g0.rd | 0, room === R ? seenRd : 0) + 1, ep: room.ep, t0: t0, ent: ent, nm: nm, seed: seed, lv: CFG.lv, bet: g0.bet, ev: g0.ev, nx: g0.nx });
    off = {};
    room.setState(function (s) { s.game = g; }); room.start({ countdownMs: Math.max(0, t0 - room.clock()) });
    return true;
  };
  function change(rk, fn) { R.setState(function (s) { var q = s.game; if (q && q.v === 3 && Core.rk(q) === rk) fn(q, s); }); }
  RR.intent = function (from, a, x) {
    if (!host()) return { reject: 'nothost' }; var g = game(), p = from && from.p; if (!g) return { reject: 'closed' };
    var r = a === 'case' ? Core.submit(g, p, x) : a === 'caught' ? Core.result(g, p, x) : { ok: false, reason: 'unknown' };
    if (!r.ok) return { reject: r.reason };
    if (!r.dup) change(Core.rk(g), function (q) { if (a === 'case') { if (!q.cs[p]) q.cs[p] = r.code; } else Core.record(q, p, r.i, r.v); });
    return undefined;
  };
  function toSolve() {
    var g = game(); if (!host() || !g || g.st !== 'run' || g.ph !== 'steal') return; var rk = Core.rk(g), a;
    try { a = Core.assign(g); } catch (e) { MYS.dev.err('ring:assign', e); return; }
    var t0 = Math.round(clk() + CFG.cd); off = {};
    change(rk, function (q) { if (q.ph !== 'steal' || q.st !== 'run') return; q.ph = 'solve'; q.cs = a.cs; q.as = a.as; q.t0 = t0; q.dur = CFG.n * CFG.stake; });
  }
  function toRes() {
    var g = game(); if (!host() || !g || g.st !== 'run' || g.ph !== 'solve') return; var rk = Core.rk(g), res;
    try { res = Core.score(g, goneMap(g)); } catch (e) { MYS.dev.err('ring:score', e); return; }
    change(rk, function (q) { if (q.st !== 'run') return; q.st = 'res'; q.res = res; });
    try { R.end(); } catch (e) {} lock(false);
  }
  RR.close = function () { var g = game(); if (g && g.ph === 'steal') toSolve(); else toRes(); };
  function shift(g) {
    var o = +R._off; if (!isFinite(o) || Math.abs(o) < 50) return;
    change(Core.rk(g), function (q) { if (q._sh === R.ep) return; q.t0 = Math.round(q.t0 - o); q._sh = R.ep; }); R._off = 0;
  }
  function epMoved() {
    if (!R) return; if (R.ep < lastEp) hi = { ep: 0, s: 0 }; lastEp = R.ep; off = {};
    var g = game(); if (R.isHost && g) shift(g);
    if (cur) { cur.dead = {}; cur.busy = false; cur.nextAt = 0; }
    paint();
  }

  /* ── 내 사건·결과 보내기: 방 상태에 적힐 때까지 되풀이 ── */
  function pending(g) {
    if (!cur || g.st !== 'run' || !inIt(g)) return null;
    if (g.ph === 'steal') return cur.code && !g.cs[me()] && !cur.dead.c ? { a: 'case', id: 'c', x: { rk: cur.rk, code: cur.code } } : null;
    for (var i = 0; i < cur.got.length; i++) { var v = cur.got[i]; if (v && !(g.fin[me()] && g.fin[me()][i]) && !cur.dead[i]) return { a: 'caught', id: i, x: { rk: cur.rk, i: i, ok: !!v[0], ms: v[1], miss: v[2] } }; }
    return null;
  }
  function push() {
    var g = game(), c = cur; if (!R || !c || !g || Core.rk(g) !== c.rk) return; var q = pending(g); if (!q) return;
    if (R.isHost) { var z = RR.intent({ p: me() }, q.a, q.x); if (z && z.reject) c.dead[q.id] = 1; return; }
    var id = c.rk + q.a + q.id; if (c.sentId !== id) { c.sentId = id; c.busy = false; c.tries = 0; c.nextAt = 0; }
    if (c.busy || now() < c.nextAt) return; c.busy = true; var n = c.tries++, p = null;
    function done(r) {
      if (c !== cur || c.sentId !== id) return; c.busy = false; if (r && (r.reason === 'notin' || r.reason === 'bad')) c.dead[q.id] = 1;
      c.nextAt = now() + (r && r.ok ? CFG.verify : CFG.retry[Math.min(n, CFG.retry.length - 1)]);
    }
    try { p = R.intent(q.a, q.x); } catch (e) {}
    if (p && p.then) p.then(done, function () { done(null); }); else done(null);
  }

  /* ── 내 화면: 지금 상태에 맞는 것 하나만 띄운다(몇 번 불러도 같다) ── */
  function fresh(g) { var c = { rk: Core.rk(g), code: null, got: [], at: null, view: null, quit: false, over: false, dead: {}, busy: false, tries: 0, nextAt: 0, sentId: '' }; cur = c; var sv = MYS.store.sget(skey(), null); if (sv) { c.code = sv.code || null; c.got = sv.got || []; c.at = sv.at || null; } return c; }
  function closeView() { var v = cur && cur.view; if (!v) return; cur.view = null; v.dead = true; try { if (v.h && v.h.stop) v.h.stop(); if (v.box) v.box.remove(); } catch (e) { MYS.dev.err('ring:close', e); } document.documentElement.classList.remove('ring-play'); }
  function dropAll() { closeView(); if (cur) cur = null; hideBoard(); }
  function open(v) { closeView(); hideBoard(); cur.view = v; document.documentElement.classList.add('ring-play'); return v; }
  function alive(v) { return !v.dead && cur && cur.view === v && !!R; }
  function nextCase(g) { var a = g.as[me()] || [], f = g.fin[me()] || [], i = 0; while (i < a.length && (f[i] || cur.got[i])) i++; return i; }
  function count(g) {
    var ph = g.ph; if (cur.view && cur.view.kind === 'count' && cur.view.ph === ph) return;
    var v = open({ kind: 'count', ph: ph }), B, last = -1, rk = cur.rk;
    var box = el('div', { class: 's1 s1-gcd', 'data-lang': S.lang() }, [el('i', { text: L('모두가 도둑', "Everyone's a Thief") }), el('b', { text: ph === 'steal' ? L('불이 꺼지면, 훔치세요', 'Lights out. Steal.') : L('이제 잡을 차례', 'Now catch them') }), B = el('span', { class: 'n' }), el('p', { text: ph === 'steal' ? L(Math.round(CFG.steal / 1000) + '초 안에 한 획으로', 'One stroke, ' + Math.round(CFG.steal / 1000) + ' seconds') : L('남의 사건 ' + CFG.n + '건, 한 건에 ' + Math.round(CFG.stake / 1000) + '초', CFG.n + ' cases, ' + Math.round(CFG.stake / 1000) + 's each') })]);
    size(box); S.host().appendChild(box); v.box = box; MYS.dev.reg('ring.count', box);
    (function f() {
      if (!alive(v)) { box.remove(); return; } var g2 = game(); if (!g2 || Core.rk(g2) !== rk) return; var left = g2.t0 - clk(), n = Math.max(1, Math.ceil(left / 1000));
      if (left <= 0) { closeView(); step(); return; }
      if (n !== last) { last = n; B.textContent = n > 3 ? '' : String(n); if (n <= 3) { B.classList.remove('pop'); void B.offsetWidth; B.classList.add('pop'); S.sfx('count'); MYS.ui.vib(14); } }
      setTimeout(f, Math.min(120, left));
    })();
  }
  function quitter(v) { return function () { if (!alive(v)) return; cur.quit = true; closeView(); step(); }; }
  function openSteal(g) {
    if (cur.view && cur.view.kind === 'steal') return; var v = open({ kind: 'steal' }), c = cur;
    v.h = S.ring.steal(S.host(), {
      b: JSON.parse(JSON.stringify(Core.board(g))), room: true, title: L('모두가 도둑', "Everyone's a Thief"), sub: L('한 획으로 훔치고 거짓말을 고르세요', 'Steal in one stroke, then pick your lie'),
      left: function () { var q = game(); return q && R && Core.rk(q) === c.rk && q.ph === 'steal' && q.st === 'run' ? Math.max(0, q.t0 + q.dur - clk()) : 0; },
      onDone: function (cs) { if (!alive(v)) return; if (cs) { c.code = K.pack(cs); keep(); } else c.over = true; closeView(); push(); step(); },
      onQuit: quitter(v)
    });
  }
  function caseLeft(q) { return Math.min(CFG.stake - (clk() - q.t0 - cur.at.off), q.t0 + q.dur + CFG.slack - clk()); }
  function record(i, ok, ms, miss) { cur.got[i] = [ok ? 1 : 0, int(ms, 0, CFG.stake), int(miss, 0, 99)]; cur.at = null; keep(); }
  function openSolve(g) {
    var i = nextCase(g); if (cur.view && cur.view.kind === 'solve' && cur.view.i === i) return;
    var key = g.as[me()][i], cs = K.unpack(g.cs[key]), c = cur;
    if (!c.at || c.at.i !== i) { c.at = { i: i, off: Math.round(clk() - g.t0) }; keep(); }
    var fine = c.at.miss | 0; if (!cs || caseLeft(g) - K.fine(fine, CFG.stake) <= 0) { record(i, false, CFG.stake, fine); push(); step(); return; }      // 헛다리 값까지 빼면 이미 끝난 사건은 열지 않는다
    var v = open({ kind: 'solve', i: i }), by = g.nm[key] || null;
    v.h = S.ring.solve(S.host(), {
      cs: cs, stake: CFG.stake, room: true, by: by, title: L('사건 ' + (i + 1) + '/' + g.as[me()].length, 'Case ' + (i + 1) + '/' + g.as[me()].length), sub: by ? L(by + '의 짓', by + "'s job") : L('호텔에 남은 사건', 'A case from the hotel'),
      left: function () { var q = game(); return q && R && cur === c && c.at && c.at.i === i && Core.rk(q) === c.rk ? Math.max(0, caseLeft(q)) : 0; },
      miss: c.at.miss | 0, onMiss: function (m) { if (cur === c && c.at && c.at.i === i) { c.at.miss = Math.max(c.at.miss | 0, m); keep(); } },       // 나갔다 와도 시계(방 시계로 잰다)와 헛다리는 그대로
      onDone: function (res) { if (!alive(v)) return; res = res || {}; record(i, !!res.ok, res.ok ? +res.ms || 0 : CFG.stake, res.miss); closeView(); push(); step(); },
      onQuit: quitter(v)
    });
  }
  function step() {
    var g = game(); if (!R || !g || !cur || Core.rk(g) !== cur.rk) return; var s = R.state(); if (!s || s.phase === 'lobby') return;
    if (g.st === 'res') { closeView(); cur.quit = false; board(); return; }
    var mine = inIt(g);
    if (cur.ph !== g.ph) { cur.ph = g.ph; cur.quit = false; cur.over = false; closeView(); }
    if (!mine || cur.quit) { if (cur.view) closeView(); board(); return; }
    if (g.ph === 'steal' ? (cur.code || g.cs[me()] || cur.over) : nextCase(g) >= (g.as[me()] || []).length) { if (cur.view) closeView(); board(); return; }
    if (clk() < g.t0) { count(g); return; }
    if (cur.view && cur.view.kind === 'count') closeView();
    if (g.ph === 'steal') { if (g.t0 + g.dur - clk() > 0 || cur.view) openSteal(g); else board(); }
    else {
      /* 화면이 끝을 알려 주지 않아도 판이 멈추지 않게 */
      if (cur.view && cur.view.kind === 'solve' && cur.at && caseLeft(g) < -CFG.stuck) { record(cur.at.i, false, CFG.stake, 0); closeView(); push(); }
      if (nextCase(g) < g.as[me()].length) openSolve(g); else board();
    }
  }

  /* ── 상태 따라가기 ── */
  function sync() {
    var s = R && R.state(); if (!s) return; var g = game(), a = raw(); if (a && (a.rd | 0) > seenRd) seenRd = a.rd | 0; if (g) ringed = true;
    if (s.phase === 'lobby') {
      if (cur || bd) { dropAll(); lock(false); }
      if (R.isHost && g && (g.st === 'res' || ran === Core.rk(g))) R.setState(function (x) { var q = x.game; if (q && q.v === 3 && q.rd === g.rd && x.phase === 'lobby') x.game = Core.toSetup(q); });
      return;
    }
    if (!g) { if (cur || bd) dropAll(); return; }
    if (s.phase === 'playing') ran = Core.rk(g);
    var o = Core.ord(g); if (Core.cmp(o, hi) < 0) return; hi = o;
    if (!cur || cur.rk !== Core.rk(g)) { dropAll(); fresh(g); }
    if (S.run.on) S.run.stop();
    S.menu.hide(); document.documentElement.classList.add('s1-page', 'mys-run'); document.documentElement.classList.remove('mys-entry');
    lock(g.st === 'run' && inIt(g)); step(); push(); paint();
  }
  function converge() {
    if (!R || R.isHost || !rg.v) return; var s = R.state(), t = now(); if (!s) return;
    if (Core.cmp({ ep: rg.ep, s: rg.v }, Core.ord(raw())) > 0) { if (!rg.since) rg.since = t; if (t - rg.since >= CFG.behind && t - snapAt >= CFG.snap) { snapAt = t; try { if (R._snapReq) R._snapReq(true); } catch (e) {} } return; }
    rg.since = 0; var g = game(); if (g && s.phase !== 'lobby' && (!cur || cur.rk !== Core.rk(g))) sync();
  }
  function tick() {
    if (!R) return; var g = game(), a = raw(), s = R.state();
    if (R.isHost && ringed && a && a.rd) {
      try { R.hb('rg', Core.stamp(a)); R.hb('rge', +a.ep || 0); } catch (e) {}
      if (g && g.st === 'run' && s.phase !== 'lobby') {
        var over = clk() > g.t0 + g.dur + (g.ph === 'steal' ? CFG.late : CFG.slack);
        if (clk() > g.t0 && (over || Core.complete(g, roster(), off, now()))) { if (g.ph === 'steal') toSolve(); else toRes(); }
        else if (g.ph === 'steal') { for (var i = 0; i < CFG.n; i++) if (!houses[(g.seed >>> 0) + ':' + g.lv + ':' + i]) { if (clk() > g.t0 + 4000 + i * 4000) Core.house(g.seed, g.lv, i); break; } }   // 집 사건은 훔치는 동안 미리 하나씩
      }
    }
    converge(); if (cur && s && s.phase !== 'lobby') { step(); push(); }
    if (bd && now() - bdAt > 900) paint();
  }

  /* ── 화면: 기다림·결과 ── */
  var bd = null, bdAt = 0, sig = '', held = 0, sureK = '', sureT = 0;
  window.addEventListener('pointerup', function () { setTimeout(function () { held = 0; }, 60); }, true);
  function size(e) { e.style.setProperty('--u', (Math.min(S.host().clientWidth || 390, 620) / 100) + 'px'); }
  function hideBoard() { if (bd) { bd.remove(); bd = null; sig = ''; } }
  function board() {
    if (!R || !game()) return; if (bd) { paint(); return; }
    bd = el('div', { class: 's1 s1-gb s1-rb', 'data-lang': S.lang(), onpointerdown: function () { held = now(); } }); size(bd); try { window.scrollTo(0, 0); } catch (e) {} S.host().appendChild(bd); sig = ''; MYS.dev.reg('ring.board', bd); paint();
  }
  function btn(cls, k, kids, fn) { var b = el('button', { type: 'button', class: cls, 'data-k': k, onclick: function () { held = 0; S.sfx('tag'); MYS.ui.vib(10); fn(b); } }, kids); MYS.dev.reg('ring.' + k, b); return b; }
  function mins(ms) { var s = Math.round(ms / 1000), m = Math.floor(s / 60); s %= 60; return m ? L(m + '분 ' + s + '초', m + 'm ' + s + 's') : L(s + '초', s + 's'); }
  function av(g, p) { var COL = ['#f2b441', '#e4633c', '#5b9bdc', '#5fb49c', '#b98ad0', '#ef8fa3', '#9cc04a', '#e9dcb8', '#d98c5f', '#7fa8d9', '#c9d96f', '#c65b7c']; return el('i', { class: 'c', style: { background: COL[Math.max(0, g.ent.indexOf(p)) % COL.length] }, text: Array.from(String(g.nm[p] || '?').trim() || '?')[0].toUpperCase() }); }
  /* 내 사건을 푼 사람 가운데 한 번이라도 헛다리를 짚었거나 못 잡은 사람 */
  function fooled(g) { var n = 0, f = 0; if (g.st === 'res' || g.ph === 'solve') (g.ent || []).forEach(function (p) { ((g.as || {})[p] || []).forEach(function (key, i) { var v = ((g.fin || {})[p] || [])[i]; if (key !== me() || !v) return; n++; if (v[2] > 0 || !v[0]) f++; }); }); return [f, n]; }
  function paint() {
    if (!bd || !R || (held && now() - held < 1200)) return; bdAt = now(); var g = game(), top = bd.scrollTop; if (!g) return;
    var res = g.st === 'res', h = host(), mine = inIt(g), gone = goneMap(g), quit = !!(cur && cur.quit), sure = sureK === Core.rk(g) + g.ph && now() < sureT;
    var fool = fooled(g), z = JSON.stringify([fool, g.st, g.ph, g.ent, res ? g.res : g.ent.map(function (p) { return [Core.done(g, p), Core.doneCount(g, p), gone[p] || 0]; }), h, quit, sure, g.bet, S.lang()]); if (z === sig) return; sig = z;
    bd.setAttribute('data-lang', S.lang()); bd.textContent = '';
    var waiting = res ? 0 : g.ent.filter(function (p) { return !Core.done(g, p) && !gone[p]; }).length, items;
    if (res) items = g.res.rows.map(function (a) {
      var p = a[0], bad = g.res.lose.indexOf(p) >= 0;
      return el('li', { class: (p === me() ? 'me ' : '') + (bad ? 'lose' : '') }, [el('i', { class: 'n', text: String(a[1]) }), av(g, p), el('b', { text: g.nm[p] || '?' }),
        el('span', { class: 'sum' }, [el('strong', { text: mins(a[2]) }), el('small', { text: L('되찾음 ' + mins(a[3]) + ' · 훔침 ' + mins(a[4]), 'back ' + mins(a[3]) + ' · stolen ' + mins(a[4])) })]), bad ? el('em', { class: 'bad', text: L('벌칙', 'PAYS') }) : null]);
    });
    else items = g.ent.map(function (p) {
      var d = Core.done(g, p), t = g.ph === 'steal' ? (d ? L('훔쳤다', 'done') : L('훔치는 중', 'sneaking')) : (d ? L('다 풀었다', 'done') : L(Core.doneCount(g, p) + '/' + (g.as[p] || []).length + '건', Core.doneCount(g, p) + '/' + (g.as[p] || []).length));
      return el('li', { class: (p === me() ? 'me ' : '') + (d ? 'ok' : '') }, [av(g, p), el('b', { text: g.nm[p] || '?' }), el('span', { class: 'v', text: !d && gone[p] ? L('나감', 'left') : t })]);
    });
    var best = res && g.res.best;
    bd.appendChild(el('div', { class: 'pap' }, [
      el('i', { class: 'k', text: L('모두가 도둑', "Everyone's a Thief") }), el('h2', { text: res ? L('되찾은 시간 + 훔친 시간', 'Time won back + time stolen') : g.ph === 'steal' ? L('도둑들이 움직이는 중', 'Thieves at work') : L('범인을 잡는 중', 'Catching thieves') }),
      el('ol', null, items),
      best ? el('p', { class: 'best' }, [el('span', { text: L('오늘 밤의 도둑', 'Thief of the night') }), el('b', { text: (g.nm[best[0]] || '?') + L(' · 한 사람당 ' + mins(best[1]), ' · ' + mins(best[1]) + ' per catcher') })]) : null,
      fool[1] ? el('p', { class: 'best' }, [el('span', { text: L('내 거짓말', 'Your lie') }), el('b', { text: fool[0] ? L(fool[1] + '명 중 ' + fool[0] + '명이 속았어요', 'fooled ' + fool[0] + ' of ' + fool[1]) : L(fool[1] + '명 모두 안 속았어요', 'nobody fell for it (' + fool[1] + ')') })]) : null,
      g.bet ? el('p', { class: 'bet' }, [el('span', { text: L('꼴찌 벌칙', 'Last place') }), el('b', { text: g.bet })]) : null
    ]));
    var bs = el('div', { class: 'bs' });
    if (res) {
      if (h) {
        bs.appendChild(btn('s1-go', 'again', [el('b', { text: L('한 번 더', 'Again') }), el('span', { text: L('새 판에서 다시 훔치기', 'A new floor, a new theft') })], function () { hideBoard(); if (!RR.start()) board(); }));
        bs.appendChild(el('div', { class: 's1-two' }, [btn('s1-sub', 'lobby', L('대기실로', 'Back to the lobby'), function () { try { R.toLobby(); } catch (e) {} })]));
      } else bs.appendChild(el('p', { class: 'w', text: L('방장이 다음 판을 여는 중이에요', 'Waiting for the host') }));
    } else {
      if (!mine) bs.appendChild(el('p', { class: 'w', text: L('이번 판은 구경해요. 다음 판부터 함께!', 'Watching this round. You are in the next one.') }));
      if (quit) bs.appendChild(btn('s1-go', 'back', [el('b', { text: L('이어서 하기', 'Go back in') })], function () { cur.quit = false; step(); }));
      else if (mine && waiting) bs.appendChild(el('p', { class: 'w', text: L('다른 사람을 기다리는 중이에요', 'Waiting for the others') }));
      if (h && waiting) {
        var key = Core.rk(g) + g.ph;
        bs.appendChild(btn('s1-sub', 'close', sure ? L('아직 ' + waiting + '명. 한 번 더 누르면 넘어가요', waiting + ' still going. Tap again') : L('그만 기다리고 넘어가기', 'Stop waiting'), function () {
          if (sureK === key && now() < sureT) { sureT = 0; RR.close(); return; } sureK = key; sureT = now() + 4000; sig = ''; paint(); setTimeout(function () { sig = ''; paint(); }, 4050);
        }));
      }
    }
    bd.appendChild(bs); bd.scrollTop = top;
  }

  /* ── 붙이기·떼기(67 이 부른다) ── */
  RR.bind = function (room) {
    if (R === room) return; if (R) RR.unbind();
    R = room; lastEp = room.ep; hi = { ep: 0, s: 0 }; seenRd = 0; ringed = false; ran = ''; rg = { v: 0, ep: 0, since: 0 }; snapAt = 0; off = {};
    offs.push(room.on('state', function () { if (room.ep !== lastEp) epMoved(); sync(); }));
    offs.push(room.on('phase', function () { sync(); })); offs.push(room.on('roster', function () { paint(); }));
    offs.push(room.on('hb', function (from, d) { if (!d || from != null || typeof d.rg !== 'number') return; var e = +d.rge || 0; if (d.rg !== rg.v || e !== rg.ep) rg.since = 0; rg.v = d.rg; rg.ep = e; if ((d.rg >> 3) > seenRd) seenRd = d.rg >> 3; }));
    offs.push(room.on('takeover', epMoved));
    tmr = setInterval(function () { try { tick(); } catch (e) { MYS.dev.err('ring:tick', e); } }, CFG.tick);
    sync();
  };
  RR.unbind = function () { offs.forEach(function (f) { try { f(); } catch (e) {} }); offs = []; clearInterval(tmr); lock(false); dropAll(); document.documentElement.classList.remove('ring-play'); R = null; };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && R) { try { if (cur) cur.nextAt = 0; sync(); tick(); } catch (e) { MYS.dev.err('ring:vis', e); } } });
  MYS.bus.on('lang', function () { sig = ''; if (R) paint(); });
  RR._t = { cur: function () { return cur; }, game: game, sync: sync, paint: paint };
  if (Gp.room && Gp.room()) RR.bind(Gp.room());
  MYS.mods.add('s1.ringroom');
})();
