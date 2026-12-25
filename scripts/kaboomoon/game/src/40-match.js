/* Kaboomoon 한 판 돌리기 — 시계 · 손 · 판정(Auth, 한 기기만) · 화면 세계(View)를 묶는다. */
(function () {
'use strict';
const R = window.KBR, B = window.KBS, G = window.KBV, V = G.V, Snd = B.snd, { HZ, D2R, clamp } = R;
const MS = HZ / 1000;                     /* 1ms = 0.12 걸음 */
let M = null, raf = 0, last = 0, cv = null;
const aim = { on: false, live: false, lk: false, drag: false, id: null, x0: 0, y0: 0, x: 0, y: 0, p: 0, ang: 60, tick: 0, pts: [], marks: [], end: null, ok: false, t0: 0, far: 0 }; V.aim = aim;

/* o = { cfg, seat, names, lang, auth, now():판 시작 기준 ms, delay:걸음, hooks, send(ev) , top } */
function start(o) {
  stop(); M = { cfg: o.cfg, seat: o.seat, now: o.now, auth: o.auth || null, send: o.send || null, ask: o.ask || null, view: new R.View(o.cfg), delay: o.delay || 3, want: o.delay || 3, lag: 0, n: 1, pend: null, lock: null, lockK: 0, count: 9, hooks: o.hooks || {}, over: false, off: 0, off2: 0 };
  M.view.k = o.auth ? o.auth.k : M.view.k; M.view.mineSeat = o.seat; if (o.snap) M.view.restore(o.snap); record(M.view, o);
  try { document.fonts.load('400 40px Jua', o.names.join('')).then(() => window.KBG && KBG.clearText(), () => {}); } catch (_) {}
  G.mount(M.view, o.seat, { names: o.names, lang: o.lang, top: o.top, hooks: { woke() {}, card: id => M && M.hooks.card && M.hooks.card(id), tally: l => M && M.hooks.tally && M.hooks.tally(l), moon: id => M && M.hooks.moon && M.hooks.moon(id), item: k => M && M.hooks.item && M.hooks.item(k), final: () => { if (!Snd.S.demo) Snd.bgm('bgm2'); if (M && M.hooks.final) M.hooks.final(); }, over: () => { if (!M || M.over) return; M.over = true; aim.live = aim.on = false; G.look.on(false); if (M.hooks.over) M.hooks.over(M.view); }, x: 0, volley: n => M && M.hooks.volley && M.hooks.volley(n), gain: (n, rev, king) => M && M.hooks.gain && M.hooks.gain(n, rev, king) } });
  const hear = M.view.on; M.view.on = (n, a, b, c, d) => { if (n === 'beat') return beat(a); if (n === 'offer') { if (M && M.hooks.offer) M.hooks.offer(a, b); return; } hear(n, a, b, c, d); };
  aim.on = aim.live = aim.lk = false; aim.snap = null; V.lock = null; G.look.on(!o.cfg.demo && !M.view.over); cams.clear(); gest = null; block = false; mdrag = null; charge = false; for (const q in keys) keys[q] = false; for (const q in held) delete held[q]; if (o.seat >= 0 || !Snd.S.demo) Snd.bgm(M.view.finalOn ? 'bgm2' : 'bgm'); last = 0; G.paceNew(); if (!raf) raf = requestAnimationFrame(frame); return M;
}
function stop() { M = null; if (raf) cancelAnimationFrame(raf); raf = 0; aim.on = aim.live = false; G.look.on(false); G.clearFx(); }
/* 1초마다 오는 요약과 내 달이 두 번 잇달아 다르면 전체를 다시 받는다 */
function beat(d) { if (Math.abs(d) > 6) { if (M.off++ > 0 && M.ask) { M.ask('moon'); M.off = 0; } } else M.off = 0; }
const kc = () => M.now() * MS;

function push(ev) { if (M) M.view.push(ev); }
function restore(snap) { if (!M) return; const r = M.rec; r.snaps = []; r.log = []; r.next = 0; M.view.queue = []; M.view.restore(snap); }
/* 방장이 나간 뒤 이어받기: 내 화면 세계로 판정을 이어 간다 */
function takeAuth(auth, send) { M.auth = auth; M.send = send; M.ask = null; M.delay = M.want = 7; }
function dropAuth() { M.auth = null; M.send = null; }

/* ───────────── 매 순간 ───────────── */
function frame(now) {
  raf = requestAnimationFrame(frame); if (!M || document.hidden) return; if (M.held) { last = 0; G.render(); return; } const rp = M.rp, last0 = last, real = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now;
  if (last0) G.pace((now - last0) / 1000);
  if (rp) again(real); else step(real); if (M) G.render();
}
/* 화면이 꺼져 있어도 방장의 판정은 돈다(밖에서 부른다) */
function authStep(budget) {
  if (!M || !M.auth || M.held) return; if (M.hooks.auth) M.hooks.auth(); const A = M.auth; if (budget) A.think(budget); A.advance(Math.floor(kc())); flush();
}
function flush() { if (!M || !M.auth) return; const ev = M.auth.take(); if (ev.length) { M.view.push(ev); if (M.send) M.send(ev); } }
function step(real) {
  authStep(2); if (!M) return; const k = kc(), w = M.view;
  if (V.stop > 0) M.lag += real * HZ; else if (V.slow > 0) M.lag += real * HZ * 0.6; else M.lag = Math.max(0, M.lag - real * HZ * 0.3); M.lag = Math.min(M.lag, 40);
  M.delay += clamp(M.want - M.delay, -real * 14, real * 40);
  V.leadK = k - w.k; w.follow(Math.floor(k - M.delay - M.lag)); w.sweep(); if (!M) return; if (w.k >= M.rec.next && w.k > 0 && !w.over) photo(w);
  const c = Math.ceil(-w.k / HZ); if (c !== M.count && w.k < HZ) { M.count = c; if (c > 0 && c <= 3) { Snd.play('beep', 0.8, c === 1 ? 1.12 : 1); if (M.hooks.count) M.hooks.count(c); } else if (c === 0) { Snd.play('go', 1); G.banner(w.vb ? 'aim' : 'go'); if (M.hooks.count) M.hooks.count(0); } }
  if (keys.q) G.look.spin(-real * 1.9); if (keys.e) G.look.spin(real * 1.9);      /* Q = 왼쪽을, E = 오른쪽을 위로 */
  const me = w.units[M.seat]; V.pend = !!M.pend; if (me) { aimTick(real, me, k); if (M.pend) { if (k > M.pend.till || w.over || w.calm) M.pend = null; else if (can(me, k)) { const p = M.pend; M.pend = null; shoot(p, k); } } }
  for (let left = real; left > 0; left -= 1 / 50) G.tick(Math.min(left, 1 / 50)); if (M && M.hooks.tick) M.hooks.tick(w, k);
}
const can = (u, k) => u.st === 'idle' && !u.hop && k >= u.rl && k >= 0 && k < M.view.end && !u.gone;

/* ───────────── 오늘의 한 방 ─────────────
   1초마다 달을 찍어 두고(열 장) 그 사이 사건을 적어 둔다. 사람이 맞힌 것 가운데 가장 멋진 한 방을 끝나고 다시 보여 준다 */
function record(w, o) {
  const r = M.rec = { snaps: [], log: [], n: 0, at: {}, next: 0, best: null, o }, ap = w.apply;
  w.apply = function (e) { r.log.push([w.k, e, r.n++]); const b = r.best; if (b && w.k <= b.k1) b.ev.push(e); if (e[0] === 's') r.at[e[2]] = e[1]; else if (e[0] === 'b') rate(r, w, e); ap.call(w, e); };
}
function photo(w) { const r = M.rec; r.next = w.k + HZ; r.snaps.push(Object.assign(w.snap(), { ev0: r.n }));      /* ev0: 이 사진 뒤에 일어난 첫 사건 번호 */ if (r.snaps.length > 10) r.snaps.shift(); const k = r.snaps[0].k; let i = 0; while (i < r.log.length && r.log[i][0] < k) i++; if (i > 60) r.log.splice(0, i); }
function rate(r, w, e) {
  const seat = e[12], U = w.units, hit = e[9].filter(h => h[3]); if (U[seat].bot || !hit.length || w.over) return; const gain = hit.reduce((a, h) => a + h[3], 0), v = (gain + (hit.some(h => h[5] & 4) ? 2 : 0) + 0.5 * Math.min(2, e[11])) * (hit.some(h => !U[h[0]].bot) ? 1.5 : 1); if (gain < 5 || (r.best && v < r.best.v)) return;      /* 점수가 큰 것, 같으면 나중 것. 막판에 되갚은 한 방이 조금 앞선다 */
  const from = Math.max((r.at[e[2]] || e[1] - 1.6 * HZ) - 0.4 * HZ, e[1] - 2.8 * HZ), snap = r.snaps.filter(s => s.k <= from).pop(); if (!snap) return;
  r.best = { v, gain, seat, name: (r.o.names || [])[seat] || '', q: e[11], snap, ev: r.log.filter(x => x[2] >= snap.ev0).map(x => x[1]), k0: from, hit: e[1], k1: e[1] + 0.9 * HZ };
}
function replay(show, done) {
  const b = M && M.rec && M.rec.best; if (!b) return false; const w = new R.View(M.cfg), o = M.rec.o; w.restore(b.snap); w.push(b.ev); w.follow(Math.floor(b.k0)); M.rp = { w, b, k: b.k0, t: 0, done };
  G.mount(w, b.seat, { names: o.names, lang: o.lang, top: o.top, hooks: {} }); V.meT = 0; show({ seat: b.seat, gain: b.gain, q: b.q, name: b.name }); return true;
}
function again(real) {
  const p = M.rp, b = p.b, near = p.k > b.hit - 0.3 * HZ && p.k < b.hit + 0.12 * HZ; p.t += real; if (V.stop <= 0) p.k += real * HZ * (near ? 0.3 : p.k > b.hit ? 0.75 : 0.95); p.w.follow(Math.floor(p.k)); p.w.sweep(); for (let left = real; left > 0; left -= 1 / 50) G.tick(Math.min(left, 1 / 50)); if (p.k >= b.k1 || p.t > 7) endReplay();
}
function endReplay() { if (!M || !M.rp) return; const d = M.rp.done, o = M.rec.o; M.rp = null; G.mount(M.view, M.seat, { names: o.names, lang: o.lang, top: o.top, hooks: {} }); V.meT = 0; M.view.on = () => {}; d(); }

/* ───────────── 손: 당겼다 놓으면 발사, 톡 치면 폴짝 ───────────── */
function aimTick(real, me, k) {
  if (aim.on && aim.drag && aim.off !== G.look.off) setAim(aim.x, aim.y, true); aim.off = G.look.off;      /* 돌려 보던 달이 돌아오는 동안에도 조준은 손가락 방향 그대로 */
  const e = V.el[M.seat], vb = M.view.vb; aim.kb = !!vb && !M.lock && aim.live && !aim.on && !charge;      /* 시험판: 잠근 조준 없이 ↑↓ 만 누른 길 — 아직 겨눈 것이 아니라서 깜빡이고, 박자에는 나가지 않는다 */
  aim.ok = vb ? k >= -0.4 * HZ && !aim.kb : me.st === 'idle' && !me.hop && k >= -0.4 * HZ && (k >= me.rl || me.rl - k < 0.9 * HZ);
  if (keys.ArrowUp || keys.w) turn(real * 70); if (keys.ArrowDown || keys.s) turn(-real * 70); if (charge) { aim.p = Math.min(1, aim.p + real * 0.85); aim.live = true; }
  if (!aim.live) {      /* 시험판(한꺼번에 쏘기): 잠가 둔 조준이 있으면 그 길을 흐리게 계속 보인다 — 내가 옮겨 가면 길도 따라온다 */
    if (vb && M.lock && !M.view.over && k < M.view.end) { aim.lk = true; if (me.st === 'idle') { e.aim = M.lock.a; } if ((aim.wait = (aim.wait || 0) - real) <= 0 || aim.dirty) { aim.wait = 0.12; aim.dirty = false; predict(me, M.lock); } }
    else { aim.lk = false; aim.pts.length = 0; aim.end = null; }
    return;
  }
  aim.lk = false; const dg = aim.on && aim.drag; if (dg) aim.age = (aim.age || 0) + real; if (vb && !charge && (dg ? aim.p >= 0.12 || aim.age >= 0.25 || (aim.snap && M.lock !== aim.snap.q) : !!M.lock)) lockNow(false);      /* 막 당기기 시작한 약한 조준(0.25초 안)은 아직 잠그지 않는다 — 그 사이 박자가 오면 앞에 잠가 둔 것이 나간다. 한 번 잠근 뒤로는 화면의 길이 곧 나갈 길이다. 키보드(↑↓)는 이미 잠근 조준의 각도만 고친다 — 새로 잠그는 것은 스페이스를 뗄 때 */
  if (me.st === 'idle') { e.aim = aim.ang; e.cang += (aim.ang - e.cang) * (1 - Math.exp(-real * 30)); }
  if ((aim.wait = (aim.wait || 0) - real) <= 0 || aim.dirty) { aim.wait = 0.045; aim.dirty = false; predict(me); }
}
function predict(me, q) {      /* q = 잠가 둔 조준(없으면 지금 겨누는 것) */
  const w = M.view, pts = [], marks = []; let n = 0, lq = 0; if (me.st !== 'idle') { aim.pts = pts; aim.end = null; aim.marks = marks; return; }
  const r = w.plan(w.aimShot(me, q ? q.a : aim.ang, R.powOf(q ? q.p : aim.p), me.it || 'ball', w.k), 5 * HZ, s => { const t = (s.k - s.k0) / HZ; if (++n % 3 === 0) pts.push(s.x, s.y, t, s.q); if (s.q > lq && s.q <= 2) { lq = s.q; marks.push({ x: s.x, y: s.y, t, m: R.multOf(s.q) }); } });
  aim.pts = pts; aim.marks = marks; aim.end = r.h.k === 'air' || r.h.k === 'gone' ? null : { x: r.s.x, y: r.s.y, u: r.h.u ? r.h.u.i : -1 };
}
function setAngle(a, quiet) { aim.ang = clamp(a, -14, 194); const key = Math.round(aim.ang / 4) * 100 + Math.round(aim.p * 14); if (key !== aim.tick) { aim.tick = key; aim.dirty = true; if (!quiet) Snd.play('tick' + (1 + Math.abs(key) % 3), 0.7, 0.9 + aim.p * 0.35); } }
const turn = d => { if (M.view.vb && M.lock && !aim.live && !charge) { aim.ang = M.lock.a; aim.p = M.lock.p; }      /* 시험판: 잠가 둔 조준에서 이어 고친다(모으다 만 세기가 남아 있어도) */
  aim.live = true; if (!aim.p) aim.p = 0.55; setAngle(aim.ang + d); };
function setAim(px, py, quiet) {
  aim.x = px; aim.y = py; const dx = aim.x0 - px, dy = aim.y0 - py, len = Math.hypot(dx, dy), [W, H] = G.size, full = clamp(Math.min(W, H) * 0.38, 120, 240); aim.far = Math.max(aim.far, len);
  if (len <= 16) { if (aim.drag) { aim.live = false; aim.age = 0; undo(true); } return; } if (!aim.drag) { aim.drag = true; aim.age = 0; if (M.view.vb) aim.snap = { q: M.lock, a: aim.ang, p: aim.p }; Snd.play('pull', 0.7); G.look.back(); } aim.live = true; aim.p = clamp((len - 16) / (full - 16), 0, 1); let a = Math.atan2(-dy, dx) / D2R - G.look.off / D2R; a = ((a + 90) % 360 + 360) % 360 - 90; setAngle(a, quiet);
}
/* 시험판(한꺼번에 쏘기): 당기다 그만두면(제자리로 · 둘째 손가락 · 전화 · 멈춤) 당기기 전에 잠가 둔 조준으로 되돌린다. again = 아직 당기는 중(다시 나가면 또 잠근다) */
function undo(again) {
  const s = aim.snap; if (!again) aim.snap = null; if (!s || !M || !M.view.vb) return; aim.ang = s.a; aim.p = s.p; aim.dirty = true; aim.wait = 0; if (M.lock === s.q) return; const q = s.q; M.lock = q; V.lock = q; M.lockK = kc(); if (M.auth) M.auth.lock(M.seat, q);
}
/* 시험판(한꺼번에 쏘기): 조준을 잠근다 — 다음 박자에 다 같이 나간다. sure = 손을 뗐다 */
function lockNow(sure) {
  const q = { a: Math.round(aim.ang * 10) / 10, p: Math.round(aim.p * 1000) / 1000 }, k = kc(), was = M.lock; if (!sure && (k - M.lockK < 9 || (was && was.a === q.a && was.p === q.p))) return;
  M.lock = q; M.lockK = k; V.lock = q; if (M.auth) M.auth.lock(M.seat, q, !sure && aim.on); else if (M.ask) M.ask('k', q); if (sure) { aim.dirty = true; aim.wait = 0; Snd.play('tick3', 0.7, 1.25); if (M.hooks.fired) M.hooks.fired(); }
}
function release() {
  if (!M) return; const me = M.view.units[M.seat], k = kc(); if (!me) return; if (M.view.vb) { if (k < M.view.end && !M.view.over) lockNow(true); aim.snap = null; return; }
  const q = { a: Math.round(aim.ang * 10) / 10, p: Math.round(aim.p * 1000) / 1000 }; if (me.st === 'fly') { q.air = 1; q.till = k + 3 * HZ; M.pend = q; Snd.play('tick1', 0.4); return; }      /* 날아가는 중에 놓은 것은 내려앉자마자 나간다 */
  if (can(me, k)) shoot(q, k); else if (!M.view.over) { q.till = k + 3 * HZ; M.pend = q; Snd.play('tick1', 0.4); }      /* 아직 장전 중이면 되는 대로 나간다 */
}
function shoot(q, k) {
  const n = M.n++, kk = Math.floor(k); q = { n, a: q.a, p: q.p, k: kk }; if (M.hooks.fired) M.hooks.fired(); M.view.guess(M.seat, q, kk); if (M.auth) M.auth.fire(M.seat, q); else if (M.ask) M.ask('f', q);
}
const seen = d => d * (Math.cos(G.look.off) < 0 ? -1 : 1);      /* 달을 반 바퀴 넘게 돌려 보고 있으면 화면의 왼쪽·오른쪽이 뒤집힌다 — 폴짝은 늘 '화면에서 본 쪽'으로 */
function hop(dir) {
  if (!M) return; const w = M.view, me = w.units[M.seat]; if (w.vb && me && me.st === 'idle' && !me.hop && w.k < me.hc && w.k >= 0 && w.k < w.end && !w.over) { V.hopNo = V.t; Snd.play('block', 0.3, 1.3); }      /* 시험판: 이번 박자의 폴짝은 이미 썼다 */
  if (!me || me.st !== 'idle' || me.hop || w.k < me.hc || w.k < 0 || w.k >= w.end || w.over) return; const n = M.n++; if (M.hooks.hopped) M.hooks.hopped();
  me.hop = { k0: w.k, a: me.th, b: R.wrap(me.th + dir * w.hopArc(me)) }; me.hc = w.vb ? w.hcOf(me, w.k) : w.k + 1.2 * R.hopCd(me.md); me.hb = w.vn; me.hn = n; w.tell('hop', me); if (M.auth) { if (!M.auth.hopTo(M.seat, dir, n)) me.hn = 0; else if (w.vb) { const au = M.auth.units[M.seat]; me.hc = au.hc; me.hb = au.hb; } } else if (M.ask) M.ask('h', { n, d: dir });
}
function pick(n, c) { if (!M || M.seat < 0) return; if (M.auth) { M.auth.pick(M.seat, n, c); flush(); } else if (M.ask) M.ask('c', { n, c }); }
/* ── 시점 손짓 ── 두 손가락: 벌리면 확대, 달을 잡고 돌리듯 밀면 돌아간다. 마우스: 휠 = 확대, 오른쪽(가운데) 단추로 끌면 돌리기 */
const cams = new Map(); let gest = null, block = false, mdrag = null;
const swing = (x0, y0, x1, y1) => { const c = G.look.center(), ax = x0 - c[0], ay = y0 - c[1], bx = x1 - c[0], by = y1 - c[1]; return (ax * by - ay * bx) / Math.max(Math.hypot(ax, ay) * Math.hypot(bx, by), 56 * 56); };      /* 달 가운데를 축으로 손가락이 돈 만큼(가운데 가까이는 무디게) */
function camDown(e) {
  if (!G.look.active) return false;
  if (e.pointerType === 'mouse') { if (e.button !== 1 && e.button !== 2) return false; mdrag = { id: e.pointerId, x: e.clientX, y: e.clientY }; G.look.grab(true); try { cv.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); return true; }
  if (e.pointerType !== 'touch') return false; cams.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); if (cams.size < 2) return false;
  if (aim.on && aim.drag && !gest) { e.preventDefault(); return true; }      /* 이미 당기고 있으면 스친 손가락으로는 풀지 않는다 — 그 손가락이 정말 움직일 때만(camMove). 놓으면 그 발은 나간다 */
  if (!gest) { gest = true; G.look.grab(true); } if (aim.on) { aim.on = aim.live = aim.drag = false; undo(); Snd.play('tick1', 0.3); } block = true; e.preventDefault(); return true;
}
function camMove(e) {
  if (mdrag && e.pointerId === mdrag.id) { G.look.spin(-swing(mdrag.x, mdrag.y, e.clientX, e.clientY)); mdrag.x = e.clientX; mdrag.y = e.clientY; return true; }
  const p = cams.get(e.pointerId); if (!p) return false;
  if (!gest && cams.size > 1 && aim.on && aim.drag && e.pointerId !== aim.id && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 14) { gest = true; G.look.grab(true); aim.on = aim.live = aim.drag = false; undo(); block = true; Snd.play('tick1', 0.3); }
  if (!gest || cams.size < 2) { p.x = e.clientX; p.y = e.clientY; return false; }
  let o = null; for (const [id, q] of cams) if (id !== e.pointerId) { o = q; break; } const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
  if (d0 > 24 && d1 > 24) G.look.zoom(clamp(d1 / d0, 0.8, 1.25)); G.look.spin(-swing(p.x, p.y, e.clientX, e.clientY) * 0.5); p.x = e.clientX; p.y = e.clientY; return true;      /* 두 손가락이 반씩 돌린다 */
}
function camUp(e) {
  if (mdrag && e.pointerId === mdrag.id) { mdrag = null; G.look.grab(false); G.look.back(true); return; }
  if (!cams.delete(e.pointerId)) return; if (gest && cams.size < 2) { gest = null; G.look.grab(false); G.look.back(true); } if (!cams.size) block = false;
}
function wheel(e) { if (!M || !G.look.active) return; e.preventDefault(); G.look.zoom(Math.exp(-clamp(e.deltaY, -240, 240) * 0.0022)); }
function down(e) {
  Snd.wake(); { const f = document.activeElement; if (f && f.tagName === 'BUTTON') f.blur(); }      /* 단추에 남은 초점은 판을 누르면 푼다 — 안 그러면 키가 듣지 않는다 */
  if (M && M.rp) { if (M.rp.t > 0.5) endReplay(); return; } if (M && camDown(e)) return; if (!M || M.seat < 0 || aim.on || block || !e.isPrimary || (e.pointerType === 'mouse' && e.button)) return; aim.on = true; aim.drag = false; aim.id = e.pointerId; aim.x0 = aim.x = e.clientX; aim.y0 = aim.y = e.clientY; aim.t0 = e.timeStamp; aim.far = 0; aim.live = false; try { cv.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault();      /* 누른 시각은 손가락이 닿은 때(e.timeStamp) — 화면이 한 번 끊겨도 톡이 '길게 누름'이 되지 않는다 */
}
function move(e) { if (camMove(e)) return; if (aim.on && e.pointerId === aim.id && M) setAim(e.clientX, e.clientY); }
function up(e) {
  camUp(e); if (!aim.on || e.pointerId !== aim.id) return; aim.on = false; const was = aim.live; aim.live = false; Snd.wake(); if (e.type !== 'pointerup' || !M) { undo(); return; }
  if (was && aim.drag) { release(); return; } undo(); if (aim.far <= 16 && e.timeStamp - aim.t0 < 450) { hop(seen(aim.x0 < G.size[0] / 2 ? -1 : 1)); G.look.back(); }
}
const keys = {}, held = {}; let charge = false;      /* held: 눌린 자리(e.code) → 그때의 뜻. 떼는 것은 이 표로만 받는다 */
const typing = e => { const q = e.target && e.target.closest && e.target.closest('input,textarea,select,button,[contenteditable]'); return q && (q.tagName !== 'BUTTON' || e.key === ' ' || e.key === 'Enter'); };      /* 단추에 초점이 있어도 놀이 키는 듣는다(스페이스·엔터만 단추 몫) */
function key(e) {
  const raw = String(e.key || ''), k = raw.length === 1 ? raw.toLowerCase() : raw, id = e.code || 'k:' + k;
  /* 뗀 키는 무엇보다 먼저, 눌렀던 자리로 받는다 — 초점이 단추로 갔거나 Shift·Ctrl 이 섞였거나 판이 끝난 뒤에 떼도 눌린 채 남지 않는다 */
  if (e.type !== 'keydown') { const c = held[id]; if (c == null) return; delete held[id]; e.preventDefault(); if (c === 'q' || c === 'e') { if (keys[c]) { keys[c] = false; G.look.grab(false); G.look.back(true); } } else { keys[c] = false; if (c === ' ' && charge) { charge = false; aim.live = false; release(); } } return; }
  if (!M || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[vqeㅍㅂㄷ]$/.test(k)) { if (!G.look.active) return; e.preventDefault(); const c = { 'ㅍ': 'v', 'ㅂ': 'q', 'ㄷ': 'e' }[k] || k; if (c === 'v') { if (!e.repeat && M.hooks.view) M.hooks.view(G.look.toggle()); } else if (!keys[c]) { keys[c] = true; held[id] = c; G.look.grab(true); } return; }
  if (M.seat < 0 || !/^(Arrow(Up|Down|Left|Right)|[wasd ]|ㅈ|ㅁ|ㄴ|ㅇ)$/.test(k)) return; e.preventDefault(); Snd.wake(); const m = { 'ㅈ': 'w', 'ㅁ': 'a', 'ㄴ': 's', 'ㅇ': 'd' }[k] || k; keys[m] = true; held[id] = m;      /* 구경하는 사람은 시점 키만 */
  if (!e.repeat) { if (m === 'ArrowLeft' || m === 'a') { hop(seen(-1)); G.look.back(); } else if (m === 'ArrowRight' || m === 'd') { hop(seen(1)); G.look.back(); } else if (m === ' ' && !aim.on) { charge = true; aim.p = 0.05; aim.live = true; } }
}
function bind(canvas) {
  cv = canvas; cv.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('keydown', key); addEventListener('keyup', key);
  cv.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false }); cv.addEventListener('contextmenu', e => e.preventDefault()); cv.addEventListener('wheel', wheel, { passive: false });
  const calm = () => { aim.on = aim.live = charge = false; undo(); if (keys.q) G.look.grab(false); if (keys.e) G.look.grab(false); for (const k in keys) keys[k] = false; for (const k in held) delete held[k]; if (gest) { gest = null; G.look.grab(false); } if (mdrag) { mdrag = null; G.look.grab(false); } cams.clear(); block = false; }; addEventListener('blur', calm);
  document.addEventListener('visibilitychange', () => { calm(); last = 0; G.paceRest(60); if (!document.hidden && M) G.repaint(); });   /* 화면 밖 캔버스는 브라우저가 버릴 수 있어 돌아올 때 다시 칠한다 */
}
window.KBM = { hold(v) { if (M) { M.held = v; last = 0; aim.on = aim.live = false; undo(); } }, start, stop, push, restore, replay, takeAuth, dropAuth, flush, setSeat(i) { if (M) { M.seat = i; M.view.mineSeat = i; } }, bind, authStep, step, hop, pick, aim, get m() { return M; }, kc: () => M ? kc() : 0 };
})();
