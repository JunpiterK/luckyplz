/* 10분 사건부 시즌 1 — group: 같이 하기. 방장이 화를 고르면 모두가 같은 화를 자기 폰으로 동시에 푼다. 헛다리 적은 순, 같으면 빠른 순, 꼴찌가 벌칙.
   방은 사이트 공용 코어(lpRoomsCore) 위에 '좌석 없는 추첨형(draw)'으로 얹는다. 오가는 것은 네 가지뿐:
     S.game(방장→전체) · intent 'done'(손님→방장: 헛다리·시간·봉투) · intent 'join'(늦게 온 사람) · 하트비트에 얹은 진행(pg)과 판 도장(mg·mge).
   규칙(Gp.core)은 DOM·시계 없는 순수 함수다(시험 scripts/mystery/tests/s1_group.test.mjs).
   판은 번호만으로 구분하지 않는다: 이름표 = 번호:화:방장 세대, 앞뒤는 (세대, 번호·단계) 순서 — 기기마다 다른 벽시계로 정하지 않는다. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.run || !S.menu) return;
  var el = S.el, L = S.L, Gp = S.group = {};
  var CFG = Gp.cfg = { cd: 3600, grace: 20000, limit: 480000, tick: 300, retry: [1500, 3000, 6000], verify: 4000, behind: 1200, snap: 2000, maxTries: 60 };

  /* ═══ 순수 규칙 ═══ */
  var BAD_LATIN_RE = /(^|[^a-z0-9\u00c0-\u024f])(fuck|shit|bitch|cunt|nigger|faggot|puta|mierda|caralho|porra|buceta)/, BAD_CJK = ['씨발', '시발', '병신', '좆', '개새끼', '느금', 'ちんこ', 'まんこ'];
  var INVIS_RE = new RegExp('[\\u0000-\\u001F\\u007F-\\u009F\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\u3164\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\uFFF9-\\uFFFB]|\\uDB40[\\uDC00-\\uDFFF]', 'g');
  var COL = ['#f2b441', '#e4633c', '#5b9bdc', '#5fb49c', '#b98ad0', '#ef8fa3', '#9cc04a', '#e9dcb8', '#d98c5f', '#7fa8d9', '#c9d96f', '#c65b7c'];
  var ENV = { clock: 1, piano: 1, vault: 1, cabinet: 1, chicken: 1, star: 1, ch: 1, yeon: 1 };
  function int(v, a, b) { v = Math.round(+v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : a; }
  var Core = Gp.core = {
    rk: function (g) { return g ? (g.rd | 0) + ':' + (g.n | 0) + ':' + (+g.ep || 0) : ''; },
    stamp: function (g) { return g && g.rd ? (g.rd | 0) * 4 + (g.st === 'run' ? 1 : g.st === 'res' ? 2 : 0) : 0; },
    ord: function (g) { return { ep: +(g && g.ep) || 0, s: Core.stamp(g) }; },
    cmp: function (a, b) { return a.ep !== b.ep ? (a.ep < b.ep ? -1 : 1) : a.s - b.s; },
    /* 벌칙 문구 위생: 보이지 않는 글자 제거 → 20자 → 금칙어면 빈 문자열 */
    cleanBet: function (s) {
      s = String(s == null ? '' : s); try { s = s.normalize('NFKC'); } catch (e) {}
      s = s.replace(INVIS_RE, '').replace(/\s+/g, ' ').trim(); s = Array.from(s).slice(0, 20).join('').trim(); if (!s) return '';
      var low = s.toLowerCase(), pack = low.replace(/[^a-z0-9\u00c0-\uffff]/g, '');
      if (BAD_LATIN_RE.test(low) || BAD_LATIN_RE.test(low.replace(/[^a-z0-9\u00c0-\uffff\s]/g, ''))) return '';
      for (var i = 0; i < BAD_CJK.length; i++) if (pack.indexOf(BAD_CJK[i]) >= 0) return '';
      return s;
    },
    newGame: function (o) { return { v: 2, st: 'run', rd: o.rd | 0, ep: +o.ep || 0, n: int(o.n, 1, 9), t0: o.t0, ent: o.ent.slice(), nm: o.nm || {}, fin: {}, by: 0, res: null, bet: Core.cleanBet(o.bet), ev: o.ev || {} }; },
    /* 끝냈다는 소식 한 통. 첫 소식이 이긴다(다시 보낸 것은 조용히 받아 재전송만 멈춘다) */
    accept: function (g, pid, x, clk) {
      if (!g || !x || (g.st !== 'run' && g.st !== 'res')) return { ok: false, reason: 'closed' };
      if (x.rk !== Core.rk(g)) return { ok: false, reason: 'stale' };
      if (g.ent.indexOf(pid) < 0) return { ok: false, reason: 'notin' };
      if (g.fin[pid]) return { ok: true, dup: true };
      if (!isFinite(+x.m) || !isFinite(+x.s)) return { ok: false, reason: 'bad' };
      return { ok: true, v: { m: int(x.m, 0, 99), s: int(x.s, 1000, 10800000), e: ENV[x.e] ? x.e : '' } };
    },
    /* 지금 순위: 끝낸 사람(헛다리 → 시간) 먼저, 그다음 멀리 온 순서 */
    rank: function (g, prog, gone) {
      prog = prog || {}; gone = gone || {};
      var rows = (g.ent || []).map(function (p) { var f = g.fin[p], r = prog[p] || {}; return { p: p, n: (g.nm && g.nm[p]) || '?', done: !!f, m: f ? f.m : r.m | 0, s: f ? f.s : 0, k: f ? 100 : int(r.p, 0, 99), gone: !f && !!gone[p] }; });
      rows.sort(function (a, b) { return a.done !== b.done ? (a.done ? -1 : 1) : a.done ? a.m - b.m || a.s - b.s || (a.p < b.p ? -1 : 1) : (a.gone !== b.gone ? (a.gone ? 1 : -1) : b.k - a.k || a.m - b.m || (a.p < b.p ? -1 : 1)); });
      rows.forEach(function (r, i) { var q = rows[i - 1]; r.r = q && q.done && r.done && q.m === r.m && q.s === r.s ? q.r : i + 1; });
      return rows;
    },
    /* 모두 끝났나: 끝냈거나, 방을 나갔거나, 끊긴 지 오래면 기다리지 않는다 */
    complete: function (g, ros, off, wall) {
      return g.ent.every(function (p) {
        if (g.fin[p]) return true; var m = ros[p]; if (!m) return true;
        if (m.c === 'off') { if (!off[p]) off[p] = wall; return wall - off[p] >= CFG.grace; }
        off[p] = 0; return false;
      });
    },
    /* 마감: 순위를 굳히고 꼴찌를 고른다(둘 이상일 때만). 봉투에 넣은 답은 화별로 모아 6화까지 들고 간다 */
    close: function (g, prog, gone) {
      var rows = Core.rank(g, prog, gone), last = rows[rows.length - 1], lose = [], ev = Object.assign({}, g.ev);
      if (rows.length > 1) rows.forEach(function (r) { if (r.r === last.r) lose.push(r.p); });
      if (lose.length === rows.length) lose = [];
      var e = {}, any = false; Object.keys(g.fin).forEach(function (p) { if (g.fin[p].e) { e[p] = g.fin[p].e; any = true; } });
      if (any) ev[g.n] = e;
      return { rows: rows.map(function (r) { return [r.p, r.r, r.done ? 1 : 0, r.m, r.s, r.k, r.gone ? 1 : 0]; }), lose: lose, ev: ev };
    },
    /* 굳은 순위 → 화면이 쓰는 줄 */
    rows: function (g) { return g.res.rows.map(function (a) { return { p: a[0], n: (g.nm && g.nm[a[0]]) || '?', r: a[1], done: !!a[2], m: a[3], s: a[4], k: a[5], gone: !!a[6], late: !a[2] && !!g.fin[a[0]] }; }); },
    /* 봉투: 시계나 피아노를 가장 먼저 의심한 사람들 */
    early: function (ev) { for (var n = 2; n <= 5; n++) { var e = ev && ev[n], who = []; if (e) Object.keys(e).forEach(function (p) { if (e[p] === 'clock' || e[p] === 'piano') who.push(p); }); if (who.length) return { n: n, who: who }; } return null; }
  };

  /* ═══ 방 연결 ═══ */
  var R = null, UIREF = null, ready = false, wantHub = false, want = '', offs = [], cur = null, prog = {}, off = {}, hi = { ep: 0, s: 0 }, seenRd = 0, lastEp = 0, mg = { v: 0, ep: 0, since: 0 }, snapAt = 0, tmr = 0, wake = false, pick = 0, ran = '';
  function now() { return Date.now(); }
  function clk() { return R.clock(); }
  function game() { var s = R && R.state(), g = s && s.game; return g && g.v === 2 ? g : null; }
  function me() { return R && R.me ? R.me.pid : null; }
  function host() { return !!(R && R.isHost); }
  function inIt(g) { return !!(g && g.ent && g.ent.indexOf(me()) >= 0); }
  function roster() { var o = {}; try { (R.roster() || []).forEach(function (m) { o[m.p] = m; }); } catch (e) {} return o; }
  function goneMap(g) { var ros = roster(), o = {}; (g.ent || []).forEach(function (p) { if (!ros[p] || ros[p].c === 'off') o[p] = 1; }); return o; }
  function hostPid() { var h = null; try { (R.roster() || []).forEach(function (m) { if (m.r === 'host') h = m.p; }); } catch (e) {} return h; }
  function colOf(g, p) { return COL[Math.max(0, (g.ent || []).slice().sort().indexOf(p)) % COL.length]; }
  function ini(n) { return Array.from(String(n || '?').trim() || '?')[0].toUpperCase(); }
  function lock(b) { if (wake === b) return; wake = b; try { var W = window.LpWakeLock; if (W) { if (b && W.acquire) W.acquire('mystery'); if (!b && W.release) W.release(); } } catch (e) {} }
  function key(rk) { return 'lpmys:s1g:' + R.code + ':' + rk; }
  function keep() { if (R && cur) MYS.store.sset(key(cur.rk), { at: cur.at, fin: cur.fin, quit: cur.quit }); }
  /* 지금까지의 헛다리·시간을 남긴다(장면 자리는 마지막 표식 그대로) — 나갔다 오거나 새로고침해도 헛다리는 지워지지 않는다 */
  function mark() { var c = cur, a; if (!c || !c.on || !S.run.on) return; a = c.at || {}; c.at = { ep: c.n, scene: a.scene || null, miss: S.run.miss, ms: Math.round(S.timer.ms()), ch: S.run.choices || a.ch || {} }; c.m = S.run.miss; keep(); }

  /* ── 방장 ── */
  Gp.start = function (n, room) {
    room = room || R; if (!room || !room.isHost) return false;
    var st = room.state(); if (!st || st.phase === 'starting' || st.phase === 'playing') return false;
    if (S.ringRoom && S.ringRoom.takes(st.game)) return S.ringRoom.start(room);      // 「한 획 도둑」 은 84 가 연다
    var g0 = st.game && st.game.v === 2 ? st.game : {}, ent = [], nm = {};
    n = n || g0.nx || pick || S.save.next() || 1;
    (st.roster || []).forEach(function (m) { if ((m.r === 'host' || m.r === 'player') && m.c !== 'off') { ent.push(m.p); nm[m.p] = m.n; } });
    ent.sort(); if (ent.length > 12) ent.length = 12;
    var t0 = Math.round(room.clock() + CFG.cd), g = Core.newGame({ rd: Math.max(g0.rd | 0, room === R ? seenRd : 0) + 1, ep: room.ep, n: n, t0: t0, ent: ent, nm: nm, bet: g0.bet, ev: g0.ev });
    off = {}; prog = {};
    room.setState(function (s) { s.game = g; }); room.start({ countdownMs: Math.max(0, t0 - room.clock()) });
    return true;
  };
  function onIntent(from, a, x) {
    if (!R || !R.isHost) return { reject: 'nothost' };
    if ((a === 'case' || a === 'caught') && S.ringRoom) return S.ringRoom.intent(from, a, x);
    var g = game(), p = from && from.p; if (!g) return { reject: 'closed' };
    if (a === 'done') {
      var r = Core.accept(g, p, x, clk()); if (!r.ok) return { reject: r.reason };
      if (!r.dup) put(g, p, r.v);
      return undefined;
    }
    if (a === 'join') {
      if (g.st !== 'run' || !x || x.rk !== Core.rk(g)) return { reject: 'stale' };
      if (g.ent.indexOf(p) >= 0) return undefined; if (g.ent.length >= 12) return { reject: 'full' };
      var m = roster()[p]; R.setState(function (s) { if (!s.game || Core.rk(s.game) !== Core.rk(g)) return; s.game.ent = s.game.ent.concat([p]).sort(); s.game.nm[p] = (m && m.n) || '?'; });
      return undefined;
    }
    return { reject: 'unknown' };
  }
  function put(g, p, v) { var rk = Core.rk(g), c = clk(); R.setState(function (s) { var q = s.game; if (!q || Core.rk(q) !== rk || q.fin[p]) return; q.fin[p] = v; if (!q.by) q.by = c; }); }
  function closeNow() {
    var g = game(); if (!g || g.st !== 'run' || !host()) return; var rk = Core.rk(g), res;
    try { res = Core.close(g, progMap(), goneMap(g)); } catch (e) { MYS.dev.err('s1g:close', e); return; }
    R.setState(function (s) { var q = s.game; if (!q || Core.rk(q) !== rk || q.st !== 'run') return; q.st = 'res'; q.ev = res.ev; q.res = { rows: res.rows, lose: res.lose }; q.nx = S.ep(q.n + 1) ? q.n + 1 : 1; });
    try { R.end(); } catch (e) {} lock(false);
  }
  Gp.close = closeNow;
  function progMap() { var o = Object.assign({}, prog), g = game(); if (g && cur && cur.rk === Core.rk(g) && me()) o[me()] = { p: Math.round(cur.k * 100), m: cur.m }; return o; }

  /* 승계: 방 시계가 '옛 방장 시계 + 오프셋'에서 '내 벽시계'로 바뀐다 — 판의 절대 시각을 같은 만큼 옮긴다 */
  function shift(g) {
    var o = +R._off; if (!isFinite(o) || Math.abs(o) < 50) return;
    R.setState(function (s) { var q = s.game; if (!q || q.rd !== g.rd || q._sh === R.ep) return; q.t0 = Math.round(q.t0 - o); if (q.by) q.by = Math.round(q.by - o); q._sh = R.ep; }); R._off = 0;
  }
  function epMoved() {
    if (!R) return; if (R.ep < lastEp) hi = { ep: 0, s: 0 }; lastEp = R.ep; off = {};
    if (R.onIntent) R.onIntent(onIntent);
    var g = game(); if (R.isHost && g && (g.st === 'run' || g.st === 'res')) shift(g);
    if (cur && cur.fin) { cur.acked = false; cur.tries = 0; cur.stop = false; cur.busy = false; push(); }
    paint();
  }

  /* ── 내 결과 보내기: 방 상태에 내 이름이 적힐 때까지 되풀이 ── */
  function push() {
    if (!R || !cur || !cur.fin || cur.stop) return; clearTimeout(cur.rt); var g = game(), c = cur;
    if (g && Core.rk(g) === cur.rk && g.fin[me()]) { cur.acked = true; return; }
    if (R.isHost) { if (g && Core.rk(g) === cur.rk) { var a = Core.accept(g, me(), Object.assign({ rk: cur.rk }, cur.fin), clk()); if (a.ok && a.v) put(g, me(), a.v); } return; }
    if (cur.busy || cur.tries >= CFG.maxTries) return; cur.busy = true; var n = cur.tries++, p = null;
    function done(r) {
      c.busy = false; if (c !== cur) return; if (r && (r.reason === 'notin' || r.reason === 'bad')) { c.stop = true; return; }
      c.rt = setTimeout(push, r && r.ok ? CFG.verify : CFG.retry[Math.min(n, CFG.retry.length - 1)]);
    }
    try { p = R.intent('done', Object.assign({ rk: cur.rk }, cur.fin)); } catch (e) {}
    if (p && p.then) p.then(done, function () { done(null); }); else done(null);
  }

  /* ── 판 시작·끝 ── */
  function fresh(g) { return { rk: Core.rk(g), n: g.n, t0: g.t0, k: 0, m: 0, on: false, at: null, fin: null, quit: false, acked: false, tries: 0, busy: false, stop: false, rt: 0, sent: -1 }; }
  function begin(g) {
    dropCur(); cur = fresh(g); prog = {}; pick = 0; var sv = MYS.store.sget(key(cur.rk), null);
    if (sv) { cur.at = sv.at || null; cur.fin = sv.fin || null; cur.quit = !!sv.quit; if (cur.at) { cur.m = cur.at.miss | 0; } }
    if (!cur.fin && g.fin && g.fin[me()]) { cur.fin = g.fin[me()]; cur.acked = true; }      // 다른 탭·새 기기: 방에는 이미 내 기록이 있다
    S.menu.hide(); lock(true); document.documentElement.classList.add('s1-page', 'mys-run'); document.documentElement.classList.remove('mys-entry');
    if (cur.fin) { cur.k = 1; push(); board(); return; }
    if (cur.quit) { board(); return; }
    S.preload(g.n); count();
  }
  function count() {
    var c = cur, ep = S.ep(c.n), B, last = -1; hideBoard();
    var box = el('div', { class: 's1 s1-gcd', 'data-lang': S.lang() }, [el('i', { text: L(ep.n + '화', 'Episode ' + ep.n) }), el('b', { text: S.tx(ep) }), B = el('span', { class: 'n' }), el('p', { text: L('다 같이, 동시에 시작합니다', 'Everyone starts together') })]);
    box.style.setProperty('--ac', ep.accent); size(box); S.host().appendChild(box); c.box = box; MYS.dev.reg('s1g.count', box);
    (function f() {
      if (c !== cur || !R) { box.remove(); return; } var left = c.t0 - clk(), n = Math.max(1, Math.ceil(left / 1000));
      if (left <= 0) { box.remove(); c.box = null; play(); return; }
      if (n !== last) { last = n; B.textContent = n > 3 ? '' : String(n); B.classList.remove('pop'); void B.offsetWidth; if (n <= 3) { B.classList.add('pop'); S.sfx('count'); MYS.ui.vib(14); } }
      setTimeout(f, Math.min(120, left));
    })();
  }
  function play() {
    var c = cur; c.on = true; hideBoard(); S.stage.mount(S.host()); strip();
    S.run.start(c.n, { mode: 'room', scene: c.at && c.at.scene, miss: c.at ? c.at.miss : 0, ms: c.at ? c.at.ms : 0, choices: c.at ? c.at.ch : {},
      onscene: function (a) { if (c === cur) { c.at = a; keep(); } },
      onend: function (res) { if (c === cur) finish(res); else S.menu.end(res); },
      onquit: function () { if (c !== cur) { S.run.stop(); S.menu.show(); return; } mark(); c.quit = true; c.on = false; keep(); S.run.stop(); S.stage.unmount(); board(); } });
  }
  function finish(res) {
    var c = cur, n = res.ep; c.on = false; c.k = 1; c.m = res.miss;
    S.save.put(function (d) { var p = d.ep[n]; d.ep[n] = { s: Math.max(res.stars, p ? p.s : 0), ms: res.ms, miss: res.miss, ch: res.choices }; });
    c.fin = { m: res.miss, s: Math.max(1000, Math.round(res.ms)), e: '' }; keep();
    /* 걸리는 것을 고르지 않고 폰을 내려놓아도 기록은 간다 */
    var tk = setTimeout(function () { var k = c === cur && S.stage.d.sheet.querySelector('[data-k=skip]'); if (k) k.click(); }, 20000);
    (n >= 2 && n <= 4 ? S.menu.envelope(n) : Promise.resolve()).then(function () {
      clearTimeout(tk); if (c !== cur) return; c.fin.e = S.save.get().env[n] || ''; keep(); push(); S.run.stop(); S.stage.unmount(); board();
    });
  }
  function dropCur() { if (!cur) return; clearTimeout(cur.rt); if (cur.box) cur.box.remove(); if (cur.on) { S.run.stop(); } cur = null; S.stage.unmount(); hideStrip(); }

  /* ── 상태 따라가기 ── */
  function sync() {
    var s = R && R.state(); if (!s) return; var g = game(); if (g && (g.rd | 0) > seenRd) seenRd = g.rd | 0;
    if (s.phase === 'lobby') {
      if (cur) { dropCur(); } hideBoard(); lock(false); document.documentElement.classList.remove('mys-run'); if (!S.menu.shown()) S.menu.show();
      /* 푸는 중에 대기실로 돌아온 판도 접는다. 막 시작을 누른 판(아직 단계가 '대기실')은 건드리지 않는다 → 한 번이라도 달린 판인지로 가른다 */
      if (R.isHost && g && (g.st === 'res' || (g.st === 'run' && ran === Core.rk(g)))) R.setState(function (x) { var q = x.game; if (q && q.rd === g.rd && (q.st === 'res' || q.st === 'run') && x.phase === 'lobby') x.game = { v: 2, st: 'setup', rd: q.rd | 0, ep: q.ep, nx: q.nx || q.n, bet: q.bet || '', ev: q.ev || {} }; });
      lob(); return;
    }
    if (s.game && s.game.v === 3) { if (cur) dropCur(); hideBoard(); return; }
    if (!g || g.st === 'setup' || !g.rd) return; if (g.st === 'run' && s.phase === 'playing') ran = Core.rk(g);
    var o = Core.ord(g); if (Core.cmp(o, hi) < 0) return; hi = o;
    var rk = Core.rk(g);
    if (inIt(g)) {
      if (!cur || cur.rk !== rk) begin(g); else { cur.t0 = g.t0; if (cur.fin) { if (g.fin[me()]) cur.acked = true; } }
      if (g.st === 'res' && cur.on && !cur.told) { cur.told = true; toast(L('순위가 정해졌어요. 이야기는 끝까지 볼 수 있어요.', 'The ranking is in. You can still finish the story.')); }
    } else { if (cur) dropCur(); S.menu.hide(); document.documentElement.classList.add('s1-page', 'mys-run'); board(); }
    if (g.st === 'res') lock(!!(cur && cur.on));
    paint();
  }
  /* 방장보다 뒤처진 채 남지 않게 */
  function converge() {
    if (!R || R.isHost || !mg.v) return; var s = R.state(), g = game(), t = now(); if (!s) return;
    if (s.game && s.game.v === 3 && (mg.v >> 2) <= (s.game.rd | 0)) { mg.since = 0; return; }
    if (Core.cmp({ ep: mg.ep, s: mg.v }, Core.ord(g)) > 0) { if (!mg.since) mg.since = t; if (t - mg.since >= CFG.behind && t - snapAt >= CFG.snap) { snapAt = t; try { if (R._snapReq) R._snapReq(true); } catch (e) {} } return; }
    mg.since = 0; if (g && inIt(g) && (!cur || cur.rk !== Core.rk(g))) sync();
  }
  function tick() {
    if (!R) return; var g = game();
    if (cur && cur.on && S.run.on) { cur.k = Math.min(0.99, S.run.prog || 0); cur.m = S.run.miss; tellPg(false); }
    if (R.isHost && g && g.rd) {
      try { R.hb('mg', Core.stamp(g)); R.hb('mge', +g.ep || 0); } catch (e) {}
      if (g.st === 'run' && clk() > g.t0 + 1000 && (Core.complete(g, roster(), off, now()) || (g.by && clk() > g.by + CFG.limit))) closeNow();
    }
    converge(); moveStrip(); unread();
    if (bd && now() - bdAt > 900) paint();
  }
  /* 놀이 중에는 방 알약이 숨어 있다 → 안 읽은 말이 있으면 메뉴 단추에 점 */
  function unread() {
    var h = S.hud && S.hud.menu; if (!h) return; var u = document.querySelector('.lpr-hud .u.on'), d = h.querySelector('.dot');
    if (u && !d) h.appendChild(el('i', { class: 'dot' })); else if (!u && d) d.remove();
  }
  function tellPg(force) {
    if (!cur || !R) return; var p = Math.round(cur.k * 100), z = p * 100 + cur.m; if (!force && z === cur.sent) return;
    var big = force || cur.sent < 0 || cur.m !== cur.sent % 100 || p - Math.floor(cur.sent / 100) >= 4; cur.sent = z;
    try { R.hb('pg', [cur.rk, p, cur.m], big ? { soon: true } : undefined); } catch (e) {}
  }

  /* ── 화면: 달리기 줄(놀이 중 윗줄 아래) ── */
  var st = null, seen = {};
  function strip() { hideStrip(); var g = game(); if (!g || g.ent.length < 2) return; seen = {}; st = el('div', { class: 's1-race', 'aria-hidden': 'true' }); S.stage.d.root.appendChild(st); moveStrip(); }
  function hideStrip() { if (st) { st.remove(); st = null; } }
  function moveStrip() {
    if (!st || !cur || !cur.on) return; var g = game(); if (!g || Core.rk(g) !== cur.rk) return; var pm = progMap(), gone = goneMap(g);
    g.ent.forEach(function (p) {
      var f = g.fin[p], r = pm[p] || {}, k = f ? 100 : r.p | 0, m = f ? f.m : r.m | 0, d = st.querySelector('[data-p="' + p + '"]'), mine = p === me(), o = seen[p] || (seen[p] = { m: m, f: !!f });
      if (!d) { d = el('i', { 'data-p': p, class: mine ? 'me' : '', text: ini(g.nm[p]) }); d.style.setProperty('--c', colOf(g, p)); st.appendChild(d); }
      d.style.left = k + '%'; d.classList.toggle('fin', !!f); d.classList.toggle('gone', !f && !!gone[p]);
      if (m > o.m) { d.classList.remove('hit'); void d.offsetWidth; d.classList.add('hit'); if (!mine) toast(L(g.nm[p] + ', 헛다리!', g.nm[p] + ' slipped!'), 'bad'); }
      if (f && !o.f && !mine) toast(L(g.nm[p] + ', 해결!', g.nm[p] + ' solved it!'), 'ok');
      o.m = m; o.f = !!f;
    });
  }
  var tq = null, tt = 0;
  function toast(t, k) { if (tq) tq.remove(); clearTimeout(tt); tq = el('div', { class: 's1-gt ' + (k || ''), role: 'status', text: t }); (cur && cur.on && S.stage.d.root ? S.stage.d.root : S.host()).appendChild(tq); tt = setTimeout(function () { if (tq) { tq.remove(); tq = null; } }, k ? 1700 : 3600); }

  /* ── 화면: 순위판 ── */
  var bd = null, bdAt = 0, sig = '', held = 0, sureK = '', sureT = 0;
  window.addEventListener('pointerup', function () { setTimeout(function () { held = 0; }, 60); }, true);
  function size(e) { e.style.setProperty('--u', (Math.min(S.host().clientWidth || 390, 620) / 100) + 'px'); }
  function hideBoard() { if (bd) { bd.remove(); bd = null; sig = ''; } }
  function board() {
    if (!R || !game()) return; hideStrip(); if (bd) { paint(); return; }
    document.documentElement.classList.add('mys-run'); document.documentElement.classList.remove('s1-on');
    bd = el('div', { class: 's1 s1-gb', 'data-lang': S.lang(), onpointerdown: function () { held = now(); } }); size(bd); try { window.scrollTo(0, 0); } catch (e) {} S.host().appendChild(bd); sig = ''; MYS.dev.reg('s1g.board', bd); paint(); if (S.sound && S.sound.music) S.sound.music('end', []);
  }
  function btn(cls, k, kids, fn) { var b = el('button', { type: 'button', class: cls, 'data-k': k, onclick: function () { held = 0; S.sfx('tag'); MYS.ui.vib(10); fn(b); } }, kids); MYS.dev.reg('s1g.' + k, b); return b; }
  function paint() {
    if (!bd || !R || (held && now() - held < 1200)) return; bdAt = now(); var g = game(), top = bd.scrollTop; if (!g || !g.rd) return; var res = g.st === 'res', ep = S.ep(g.n), rows = res ? Core.rows(g) : Core.rank(g, progMap(), goneMap(g)), h = host(), mine = inIt(g);
    var s2 = JSON.stringify([rows, res, h, mine, g.bet, S.lang(), g.nx]); if (s2 === sig) return; sig = s2;
    bd.setAttribute('data-lang', S.lang()); bd.style.setProperty('--ac', ep.accent); bd.textContent = '';
    var left = rows.filter(function (r) { return !r.done && !r.gone; }), lose = res ? g.res.lose : [];
    bd.appendChild(el('div', { class: 'pap' }, [
      el('i', { class: 'k', text: res ? L('순위', 'Results') : L('지금 푸는 중', 'In progress') }), el('h2', { text: L(ep.n + '화 ', '') + S.tx(ep) }),
      el('ol', null, rows.map(function (r) {
        var bad = lose.indexOf(r.p) >= 0, c = [el('i', { class: 'n', text: res || r.done ? String(r.r) : '' }), el('i', { class: 'c', style: { background: colOf(g, r.p) }, text: ini(r.n) }), el('b', { text: r.n })];
        if (r.done) c.push(el('span', { class: 'v', text: (r.m ? L('헛다리 ' + r.m, r.m + (r.m > 1 ? ' slips' : ' slip')) : L('한 번에', 'no slips')) + ' · ' + S.clock.dur(r.s) }));
        else if (r.gone) c.push(el('span', { class: 'v', text: L('나감', 'left') }));
        else c.push(el('span', { class: 'bar', style: { '--k': r.k / 100 } }, [el('u')]), el('span', { class: 'v', text: r.late ? L('늦게 해결', 'solved late') : r.k + '%' }));
        if (bad) c.push(el('em', { class: 'bad', text: L('벌칙', 'PAYS') }));
        var li = el('li', { class: (r.p === me() ? 'me ' : '') + (bad ? 'lose' : '') }, c); li.querySelector('.bar') && li.querySelector('.bar').style.setProperty('--k', r.k / 100); return li;
      })),
      g.bet ? el('p', { class: 'bet' }, [el('span', { text: L('꼴찌 벌칙', 'Last place') }), el('b', { text: g.bet })]) : null,
      res ? envLine(g) : null
    ]));
    var bs = el('div', { class: 'bs' }), nx = S.ep(g.n + 1);
    if (res) {
      if (h) {
        if (nx) bs.appendChild(btn('s1-go', 'next', [el('b', { text: L('다음 화', 'Next episode') }), el('span', { text: L(nx.n + '화 ', 'Ep. ' + nx.n + ' · ') + S.tx(nx) })], function () { go(g.n + 1); }));
        bs.appendChild(el('div', { class: 's1-two' }, [btn('s1-sub', 'lobby', L('대기실로', 'Back to the lobby'), function () { try { R.toLobby(); } catch (e) {} })]));
      } else bs.appendChild(el('p', { class: 'w', text: L('방장이 다음 화를 여는 중이에요', 'Waiting for the host to open the next one') }));
    } else {
      if (!mine) { bs.appendChild(btn('s1-go', 'join', [el('b', { text: L('지금이라도 끼기', 'Jump in now') }), el('span', { text: L('시간은 각자 따로 재요', 'Your own clock starts when you do') })], function (b) { b.disabled = true; var p = null; try { p = R.intent('join', { rk: Core.rk(g) }); } catch (e) {} if (p && p.then) p.then(function (r) { if (!r || !r.ok) b.disabled = false; }, function () { b.disabled = false; }); else b.disabled = false; })); }
      if (h && left.length) {
        var rk = Core.rk(g), sure = sureK === rk && now() < sureT;      // 그사이 순위판이 다시 그려져도 '한 번 더' 는 그대로다
        bs.appendChild(btn('s1-sub', 'close', sure ? L('아직 ' + left.length + '명이 푸는 중. 한 번 더 누르면 마감', left.length + ' still playing. Tap again to close') : L('그만 기다리고 순위 정하기', 'Stop waiting, settle the ranking'), function () {
          if (sureK === rk && now() < sureT) { sureT = 0; closeNow(); return; } sureK = rk; sureT = now() + 4000; sig = ''; paint(); setTimeout(function () { sig = ''; paint(); }, 4050);
        }));
      }
      else if (mine && left.length) bs.appendChild(el('p', { class: 'w', text: L('다른 사람을 기다리는 중이에요', 'Waiting for the others') }));
      if (cur && cur.quit && !cur.fin) bs.appendChild(btn('s1-sub', 'back', L('이어서 풀기', 'Go back in'), function () { cur.quit = false; keep(); play(); }));
    }
    bd.appendChild(bs); bd.scrollTop = top;
  }
  function go(n) { hideBoard(); if (!Gp.start(n)) board(); }
  function envLine(g) {
    var ev = g.ev && g.ev[g.n], c = {}, ks; if (g.n === 6) { var w = Core.early(g.ev); return w ? el('p', { class: 'env' }, [el('span', { text: L('봉투를 열어 보니', 'The sealed guesses') }), el('b', { text: L(w.n + '화에 벌써 알아챈 사람: ', 'On to it by episode ' + w.n + ': ') + w.who.map(function (p) { return g.nm[p] || '?'; }).join(', ') })]) : null; }
    if (!ev) return null; Object.keys(ev).forEach(function (p) { c[ev[p]] = (c[ev[p]] || 0) + 1; }); ks = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }).slice(0, 4);
    return el('p', { class: 'env' }, [el('span', { text: L('제일 마음에 걸린 것', 'What bothers us most') }), el('span', { class: 'ics' }, ks.map(function (k) { return el('i', null, [S.menu.icon(k), el('u', { text: '×' + c[k] })]); }))]);
  }

  /* ── 화면: 대기실 칸(화 고르기·벌칙) ── */
  var lb = null, lbSig = '';
  function canPick(n) { var g = game(); return n === 1 || S.save.open(n) || (g && (g.nx | 0) >= n) || MYS.dev.on; }
  function sel() { var g = game(); return (g && g.nx) || pick || S.save.next() || 1; }
  function lob() {
    var at = document.querySelector('.lpr-lobby .lpr-lb') || document.querySelector('.lpr-lobby'); if (!at || !R) return;
    if (!lb) lb = el('div', { class: 's1-lob', 'data-k': 's1lob' }); if (lb.parentNode !== at) at.insertBefore(lb, at.firstChild);
    var g = game(), h = host(), n = sel(), bet = (g && g.bet) || '', ring = !!(g && g.kind === 'ring'), z = JSON.stringify([h, n, h ? 0 : bet, S.lang(), ring]); if (z === lbSig) return; lbSig = z; lb.textContent = '';
    var ep = S.ep(n), t = S.menu.TEASE[n];
    if (S.ringRoom) lb.appendChild(el('div', { class: 'kinds', role: 'group', 'aria-label': L('놀이 고르기', 'Pick a game') }, [false, true].map(function (k) {
      var b = el('button', { type: 'button', 'data-k': k ? 'kring' : 'kstory', class: k === ring ? 'on' : '', 'aria-pressed': k === ring ? 'true' : 'false', text: k ? L('한 획 도둑', 'One-Line Thief') : L('이야기', 'Story'), onclick: function () { if (host()) setup(function (q) { if (k) q.kind = 'ring'; else delete q.kind; }); } });
      if (!h) b.disabled = true; return b;
    })));
    if (ring) {
      lb.appendChild(el('div', { class: 'hd' }, [el('b', { text: L('모두가 도둑', "Everyone's a Thief") }), el('span', { text: L('다 같은 방에서 훔치고, 남의 도둑질을 잡아요.', 'Steal on the same floor, then catch each other.') })]));
      lb.appendChild(el('p', { text: L('되찾은 시간 + 훔친 시간이 점수. 적으면 꼴찌!', 'Score is time won back plus time stolen. Least loses!') }));
    } else {
    lb.appendChild(el('div', { class: 'hd' }, [el('b', { text: L(n + '화 ', 'Ep. ' + n + ' · ') + S.tx(ep) }), el('span', { text: L(t[0], t[1]) })]));
    lb.appendChild(el('div', { class: 'eps', role: 'group', 'aria-label': L('화 고르기', 'Pick an episode') }, S.eps.map(function (e) {
      var ok = canPick(e.n), b = el('button', { type: 'button', 'data-k': 'ep' + e.n, class: (e.n === n ? 'on' : '') + (ok ? '' : ' no'), 'aria-pressed': e.n === n ? 'true' : 'false', 'aria-label': L(e.n + '화', 'Episode ' + e.n), onclick: function () { if (!host() || !canPick(e.n)) return; pick = e.n; setup(function (q) { q.nx = e.n; }); } }, String(e.n));
      if (!h || !ok) b.disabled = true; return b;
    })));
    lb.appendChild(el('p', { text: L('각자 폰으로 같은 사건을 동시에 풀어요. 헛다리가 많으면 꼴찌!', 'Same case, own phone, same start. Most wrong turns loses!') }));
    }
    if (h) {
      var inp = el('input', { type: 'text', maxlength: '20', value: bet, placeholder: L('꼴찌 벌칙 (예: 커피 사기)', 'Last place… (e.g. buys coffee)'), 'aria-label': L('꼴찌 벌칙', 'What last place does'), 'data-k': 'bet' }); inp.value = bet;
      var push2 = function () { var v = Core.cleanBet(inp.value); if (v === ((game() || {}).bet || '')) { inp.value = v; return; } setup(function (q) { q.bet = v; }); inp.value = v; };
      inp.addEventListener('blur', push2); inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') inp.blur(); }); lb.appendChild(inp);
    } else if (bet) lb.appendChild(el('p', { class: 'bet', text: L('꼴찌 벌칙: ', 'Last place: ') + bet }));
  }
  function setup(fn) { if (!host()) return; R.setState(function (s) { if (s.phase !== 'lobby') return; if (s.game && s.game.v === 3 && S.ringRoom) s.game = S.ringRoom.core.toSetup(s.game); if (!s.game || s.game.v !== 2) s.game = { v: 2, st: 'setup', rd: 0, bet: '', ev: {} }; fn(s.game); }); lob(); }

  /* ── 붙이기·떼기 ── */
  function bind(room) {
    if (!room || room === R || (room.gameId && room.gameId !== 'mystery')) return; if (R) unbind(true);
    R = room; lastEp = room.ep; hi = { ep: 0, s: 0 }; seenRd = 0; mg = { v: 0, ep: 0, since: 0 }; snapAt = 0; prog = {}; off = {}; lbSig = '';
    document.documentElement.classList.add('mys-inroom', 's1-room'); if (S.run.on) S.run.stop();
    if (S.sound && S.sound.room) S.sound.room(true);
    offs.push(room.on('state', function () { if (room.ep !== lastEp) epMoved(); sync(); lob(); }));
    if (S.ringRoom) S.ringRoom.bind(room);
    offs.push(room.on('phase', function () { sync(); })); offs.push(room.on('roster', function () { paint(); }));
    offs.push(room.on('hb', function (from, d) {
      if (!d) return; var p = from == null ? hostPid() : from;
      if (from == null && typeof d.mg === 'number') { var e = +d.mge || 0; if (d.mg !== mg.v || e !== mg.ep) mg.since = 0; mg.v = d.mg; mg.ep = e; if ((d.mg >> 2) > seenRd) seenRd = d.mg >> 2; }
      var g = game(); if (p && g && Array.isArray(d.pg) && d.pg[0] === Core.rk(g)) { prog[p] = { p: int(d.pg[1], 0, 99), m: int(d.pg[2], 0, 99) }; moveStrip(); }
    }));
    offs.push(room.on('takeover', epMoved)); if (room.onIntent) room.onIntent(onIntent);
    if (UIREF && UIREF.on) offs.push(UIREF.on('lobby', function () { lbSig = ''; setTimeout(lob, 0); }));
    tmr = setInterval(function () { try { tick(); } catch (e) { MYS.dev.err('s1g:tick', e); } }, CFG.tick);
    if (joinNote) { joinNote(); } MYS.bus.emit('room:roster', {}); setTimeout(function () { lbSig = ''; lob(); }, 0); sync();
  }
  /* 방이 끝났다. 풀던 사람은 이야기를 잃지 않게 혼자 하기로 이어 간다 */
  function unbind(quiet) {
    if (S.ringRoom) S.ringRoom.unbind();
    offs.forEach(function (f) { try { f(); } catch (e) {} }); offs = []; clearInterval(tmr); lock(false); hideStrip(); var playing = cur && cur.on; if (cur) { clearTimeout(cur.rt); if (cur.box) cur.box.remove(); } cur = null; R = null; prog = {};
    document.documentElement.classList.remove('mys-inroom', 's1-room'); if (lb) { lb.remove(); lbSig = ''; } hideBoard(); if (S.sound && S.sound.room) S.sound.room(false);
    if (playing) { S.run.toSolo(); toast(L('방이 끝났어요. 혼자 이어서 볼 수 있어요.', 'The room has closed. You can finish on your own.')); } else if (!quiet) S.menu.show();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && R) { try { sync(); tick(); if (cur && cur.fin && !cur.acked) push(); } catch (e) { MYS.dev.err('s1g:vis', e); } } });
  window.addEventListener('pagehide', function () { if (R && cur) { mark(); keep(); } });
  MYS.bus.on('s1:miss', function () { if (R) mark(); });

  /* 링크로 들어온 사람: 방에 붙을 때까지 '들어가는 중' */
  var joinNote = null;
  Gp.linkCode = function () { var m = /[?&#]r=([A-Za-z0-9-]{3,12})/.exec(location.search + location.hash); return m ? m[1].toUpperCase() : ''; };
  Gp.joining = function (e) { var t = setTimeout(end, 14000), n = el('p', { class: 's1-join', role: 'status', text: L('방에 들어가는 중… ', 'Joining room ') + Gp.linkCode() }); function end() { clearTimeout(t); n.remove(); e.classList.remove('wait'); joinNote = null; } e.classList.add('wait'); e.appendChild(n); joinNote = end; };

  Gp.on = function () { return !!R; };
  Gp.room = function () { return R; };
  Gp.menu = function () { if (R && UIREF && UIREF.openRoom) UIREF.openRoom(R); };
  Gp.open = function (kind) { want = kind || ''; if (!UIREF) { wantHub = true; return false; } try { if (kind === 'ring' && !R) { UIREF.openCreate({ gameId: 'mystery' }); var t = document.querySelector('.lpr-create-sheet .lpr-sh-t'); if (t) t.textContent = L('모두가 도둑 · 2~12명', 'Everyone’s a Thief · 2–12'); } else UIREF.openHub({ gameId: 'mystery' }); return true; } catch (e) { MYS.dev.err('s1g:hub', e); return false; } };
  (window.LpRoomsQ = window.LpRoomsQ || []).push(function (LpRooms, UI) {
    try {
      LpRooms.adapter({ gameId: 'mystery', kind: 'draw', seats: null, max: 12, lateJoin: 'anytime', migratable: true, delta: true, canStart: function () { return true; }, initGame: function () { var g = { v: 2, st: 'setup', rd: 0, bet: '', ev: {}, nx: pick || S.save.next() || 1 }; if (want === 'ring' && S.ringRoom) g.kind = 'ring'; return g; } });
      UI.config({ gameId: 'mystery', lobby: 'full', minPlayers: 1, createOpts: function () { return { max: 12 }; }, onStart: function (room) { Gp.start(0, room); return false; } });
      UIREF = UI; ready = true; UI.on('room', bind); UI.on('left', function () { if (R) unbind(false); }); var c = UI.room && UI.room(); if (c) bind(c); if (wantHub) { wantHub = false; Gp.open(want); }
    } catch (e) { MYS.dev.err('s1g:init', e); }
  });
  MYS.bus.on('lang', function () { lbSig = ''; sig = ''; if (R) { lob(); paint(); } });
  Gp._t = { cur: function () { return cur; }, game: game, prog: function () { return progMap(); }, sync: sync, paint: paint, ready: function () { return ready; }, hi: function () { return hi; } };
  MYS.mods.add('s1.group');
})();
