/* Kaboomoon 화면 — 규칙(KBR.View)이 알려 주는 일을 빛과 소리로 옮긴다. 규칙을 다시 계산하지 않는다.
   화면은 내가 늘 맨 위가 되도록 달째 돌아간다. 화면 흔들림은 쓰지 않는다(폭발 자리만 물결친다). */
(function () {
'use strict';
const R = window.KBR, B = window.KBS, G = window.KBG, Snd = B.snd;
const { TAU, D2R, HZ, wrap, clamp } = R, lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, outCub = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3), outBack = t => { const c = 1.9; t = clamp(t, 0, 1) - 1; return 1 + t * t * ((c + 1) * t + c); };
const CALM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), css = c => 'rgb(' + c.map(v => Math.round(v * 255)).join() + ')', mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/* 자리 색 열둘. 앞의 둘은 팀 색(빨강·파랑) */
const COL = ['#ff3565', '#2c9bff', '#ffd22e', '#2ff58a', '#b45cff', '#ff8424', '#1ff0ea', '#ff57d8', '#b4ff34', '#7a86ff', '#ffb59a', '#eef4ff'], RGB = COL.map(hex);
const WHITE = [1, 1, 1], GOLD = hex('#ffd23f'), RED = hex('#ff2450'), CYAN = hex('#4fe6ff');
/* 달마다 두 색(테두리·속)과 하늘 두 색. 하늘은 늘 보라·파랑·청록 쪽이라 탁해지지 않는다 */
const LOOK = {
  full: ['#6fe3ff', '#8a5cff', '#1c4bd8', '#7a1fc0'], light: ['#a8fff0', '#5b8cff', '#0a6f9a', '#2b2fb0'], iron: ['#ff8a4a', '#ff3565', '#7a1f6a', '#2a2aa0'], jelly: ['#ff7ae0', '#6a7bff', '#8a1f9a', '#1c4bd8'], cookie: ['#ffcf6a', '#ff5f8a', '#7a1f7a', '#1f3fb0'],
  star: ['#fff27a', '#5fd0ff', '#1c56c8', '#5a1fb0'], heart: ['#ff5f9a', '#c05cff', '#8a1f7a', '#2a2fb0'], square: ['#7dffb0', '#4f7bff', '#0a6a8a', '#3a22b0'], gift: ['#ffe27a', '#ff7ae0', '#5a1fb0', '#1c4bd8'], gear: ['#9fb8ff', '#ff7a5a', '#2a3ab8', '#6a1f8a']
};
const looks = {}; let lookN = 0; function lookOf(id) { return looks[id] || (looks[id] = (l => ({ c1: hex(l[0]), c2: hex(l[1]), n1: hex(l[2]), n2: hex(l[3]), sd: ++lookN * 3.7 }))(LOOK[id] || LOOK.full)); }

/* ───────────── 화면 크기 · 카메라 ───────────── */
let cv, W = 0, H = 0, DPR = 1, dprCap = 2.25, baseS = 1;
const cam = { x: 0, y: 0, s: 1, r: 0 };
const V = { w: null, me: -1, el: [], t: 0, names: [], top: 92, bot: 0, padR: 0, star: -1, slow: 0, stop: 0, low: false, hurt: 0, T: k => k };
function attach(canvas) { cv = canvas; V.gl = G.init(cv); if (!V.gl) return false; G.onRestore = () => { if (V.w) repaint(); }; addEventListener('resize', resize); resize(); return V.gl; }
/* 화면 크기만 다시 잰다. 카메라는 건드리지 않는다 — 가까이 보던 중에 주소줄이 접히거나 화질 칸이 바뀌어도 시점이 튀지 않게 */
function fit() {
  W = innerWidth; H = innerHeight; DPR = Math.min(window.devicePixelRatio || 1, dprCap); G.size(W, H, DPR);
  const K = V.w ? V.w.K : 1, need = 2 * (R.R0 + (V.w && V.w.cfg.one ? 24 : 0) + 128 * K + 12), show = V.bot || V.padR; baseS = Math.min((W - V.padR) / need, (H - V.top - V.bot) / (show ? 860 : H > W ? 1000 : 880));
}
function snap() { const v = home(); cam.x = v.x; cam.y = v.y; cam.s = v.s; }
function resize() { const had = baseS, s0 = cam.s; fit(); if (V.w && V.play && had > 0) cam.s = s0 * baseS / had; else snap(); }
function home() { const top = V.top, k = V.bot || V.padR ? 0 : H > W ? 0.07 : 0.01; return { x: V.padR / 2 / baseS, y: -((H - top - V.bot) * k / 2 + (top - V.bot) / 2) / baseS, s: baseS }; }
const rot = (x, y) => { const c = Math.cos(cam.r), s = Math.sin(cam.r); return [x * c + y * s, -x * s + y * c]; };
const scr = (x, y) => { const c = Math.cos(cam.r), s = Math.sin(cam.r); return [(x * c + y * s - cam.x) * cam.s + W / 2, (-x * s + y * c - cam.y) * cam.s + H / 2]; };

/* ───────────── 시점: 전체 ↔ 가까이 · 돌려 보기 ─────────────
   전체(1배)와 가까이(ZC 배) 사이를 두 손가락·휠로 어디든 고른다. 달을 잡아 돌리면(LK.off) 다른 쪽이 화면 위로 온다.
   겨누거나 뛰거나 내 쪽으로 포탄이 오면 내 대포로 돌아온다 — 조작은 늘 '내가 위'인 화면에서 한다.
   가까이 보다가 멀리 겨누면 길이 다 보일 때까지 물러나고, 쏜 뒤 1.3초는 그대로 둔다(쏠 때마다 출렁이지 않게). */
const ZC = 1.9, ZMAX = 2.6, VKEY = 'lp_kaboomoon_view';
const LK = { on: false, z: 1, off: 0, idle: 9, hold: 0, back: false, pz: ZMAX, keep: 0, rt: R.R0 };
const vmode = () => LK.z > 1.3 ? 'close' : 'wide', vsave = () => { try { localStorage.setItem(VKEY, vmode()); } catch (_) {} };
const look = {
  on(v) { LK.on = V.play = !!v; LK.off = 0; LK.hold = 0; LK.back = false; LK.keep = 0; LK.pz = ZMAX; LK.idle = 9; if (v) { let m = ''; try { m = localStorage.getItem(VKEY) || ''; } catch (_) {} LK.z = m === 'close' ? ZC : 1; } },
  get mode() { return vmode(); }, get z() { return LK.z; }, get off() { return LK.on ? LK.off : 0; }, get active() { return LK.on; }, get lens() { return LN.a; },
  set(m) { LK.z = m === 'close' ? ZC : 1; LK.keep = 0; LK.pz = ZMAX; LK.idle = 0; vsave(); return vmode(); },
  toggle() { return look.set(vmode() === 'close' ? 'wide' : 'close'); },
  zoom(k) { if (!LK.on) return; LK.z = clamp(LK.z * k, 1, ZMAX); LK.keep = 0; LK.pz = ZMAX; LK.idle = 0; },
  spin(d) { if (!LK.on || V.star >= 0) return; LK.off = wrap(LK.off + d); cam.r = wrap(cam.r + d); LK.idle = 0; LK.back = false; },
  grab(v) { LK.hold = Math.max(0, LK.hold + (v ? 1 : -1)); LK.idle = 0; if (!v && !LK.hold) vsave(); },
  back(soon) { if (soon) LK.idle = Math.max(LK.idle, 2.7); else LK.back = true; },      /* soon: 손을 뗐다 — 0.8초 뒤에 돌아온다 */
  center: () => scr(0, 0), radar
};
/* z 배로 볼 때의 틀. 1배는 달 전체, ZC 배부터는 화면 위쪽(카메라가 보는 쪽)의 땅이 화면 아래 6할쯤에 온다 */
function frameAt(h, z) {
  if (z <= 1.001) return h; const s = h.s * z, t = smooth((z - 1) / (ZC - 1)), yw = H / 2 - (h.y + LK.rt) * h.s, yc = V.top + (H - V.top - V.bot) * (H > W ? 0.6 : 0.68);
  return { x: h.x * h.s / s, y: -LK.rt - (lerp(yw, yc, t) - H / 2) / s, s };
}
function fits(f, P, tmax) {
  const c = Math.cos(cam.r), s = Math.sin(cam.r), m = 24; for (let i = 0; i < P.length; i += 4) { if (P[i + 2] > tmax) break; const X = (P[i] * c + P[i + 1] * s - f.x) * f.s + W / 2, Y = (-P[i] * s + P[i + 1] * c - f.y) * f.s + H / 2; if (X < m || X > W - m || Y < V.top + 6 || Y > H - m) return false; } return true;
}
const pan = (x, y) => (scr(x, y)[0] / W - 0.5) * 1.2;

/* ───────────── 달 ───────────── */
let born = 0, scars = [];
const lookNow = () => lookOf(V.w.moonId());
function paintMoon() { G.moon(V.w.moon.prof, R.CORE, lookNow()); for (const b of scars) G.bite(b[0], b[1], b[2], b[3] < 0 ? null : RGB[b[3]], R.CORE); paintOwn(); }
function paintOwn() { const o = V.w.own; for (let i = 0; i < o.length; i++) if (o[i] >= 0) G.own(i, RGB[colorOf(o[i])]); }
/* 되살린 달: 파인 자리는 규칙이 알고, 색은 모른다 */
function rescar() { scars = V.w.moon.bites.map(b => [b[0], b[1], b[2], -1]); paintMoon(); }
function dig(x, y, r, seat) { const c = seat >= 0 ? V.el[seat].col : -1; scars.push([x, y, r, c]); G.bite(x, y, r, c < 0 ? null : RGB[c], R.CORE); }

/* ───────────── 대포(겉모습) ───────────── */
const SHAPES = 4, EMO = ['😂', '😡', '😱', '👍'];
function colorOf(i) { const s = V.w.cfg.seats[i]; return s.team >= 0 ? s.team : (s.col == null ? i : s.col) % 12; }
function mount(w, me, o) {
  V.w = w; V.me = me; V.names = o.names; V.top = o.top == null ? 92 : o.top; V.lang = o.lang; V.hooks = o.hooks || {}; w.on = hear;
  V.el = w.units.map((u, i) => ({ sq: 0, sqv: 0, rot: 0, spin: 0, rec: 0, flash: 0, ex: '', exT: 0, blink: rnd(1, 4), dance: 0, cang: i % 2 ? 122 : 58, aim: i % 2 ? 122 : 58, col: colorOf(i), sp: (w.cfg.seats[i].sp || 0) % SHAPES, cl: u.cl | 0, tw: 0, tr: [], got: 0 })); V.lock = null; V.beatPre = 0; V.beatT = V.hopNo = -9;
  repaint(); clearFx(); cam.r = me >= 0 ? w.units[me].th : 0; V.star = -1; V.stop = V.slow = 0; V.focus = 0; V.hurt = 0; born = 1; V.meT = V.t + 9; G.clearText(); LK.off = 0; LK.hold = 0; LK.back = false; LK.keep = 0; LK.pz = ZMAX; LK.rt = R.R0; LN.a = 0; LN.on = false; LN.till = -1; fit(); snap();
}
/* 판 도중에 자리 주인이 바뀌었다 */
function reseat(i, s, name) { const e = V.el[i]; if (!e) return; V.w.cfg.seats[i] = Object.assign({}, V.w.cfg.seats[i], { sp: s.sp }); e.sp = (s.sp || 0) % SHAPES; V.names[i] = name; }
function repaint() { if (V.w) rescar(); }
function say(i, ex, t) { const e = V.el[i]; if (e) { e.ex = ex; e.exT = t; } }
const bump = (i, v) => { const e = V.el[i]; if (e) e.sqv += v; };

/* ───────────── 빛 알갱이 ───────────── */
const PN = 2600, px = new Float32Array(PN), py = new Float32Array(PN), pvx = new Float32Array(PN), pvy = new Float32Array(PN), pt = new Float32Array(PN), pl = new Float32Array(PN), ps = new Float32Array(PN), pr = new Float32Array(PN), pw = new Float32Array(PN), pd = new Float32Array(PN), pg = new Float32Array(PN), pk = new Uint8Array(PN), pc = new Array(PN); let pn = 0;
const KIND = ['spark', 'dot', 'shard0', 'shard1', 'glow', 'star', 'heart', 'dot'];
/* k: 0 불티 1 점 2·3 달 조각 4 번진 빛 5 별 6 하트 7 반짝이 */
function bit(k, x, y, vx, vy, life, size, rgb, drag, grav) { let i; if (pn < (V.low ? 800 : PN)) i = pn++; else i = Math.random() * pn | 0; px[i] = x; py[i] = y; pvx[i] = vx; pvy[i] = vy; pt[i] = 0; pl[i] = life; ps[i] = size; pr[i] = rnd(0, TAU); pw[i] = rnd(-7, 7); pd[i] = drag; pg[i] = grav; pk[i] = k; pc[i] = rgb; }
function stepBits(dt) {
  const m = V.w.moon, gm = V.w.G; for (let i = pn - 1; i >= 0; i--) {
    if ((pt[i] += dt) >= pl[i]) { const j = --pn; if (i !== j) { px[i] = px[j]; py[i] = py[j]; pvx[i] = pvx[j]; pvy[i] = pvy[j]; pt[i] = pt[j]; pl[i] = pl[j]; ps[i] = ps[j]; pr[i] = pr[j]; pw[i] = pw[j]; pd[i] = pd[j]; pg[i] = pg[j]; pk[i] = pk[j]; pc[i] = pc[j]; } continue; }
    const q = Math.exp(-dt * pd[i]); pvx[i] *= q; pvy[i] *= q; if (pg[i]) { const r2 = px[i] * px[i] + py[i] * py[i] + 9000, r = Math.sqrt(r2), g = gm / r2 * pg[i] * dt / r; pvx[i] -= px[i] * g; pvy[i] -= py[i] * g; } px[i] += pvx[i] * dt; py[i] += pvy[i] * dt; pr[i] += pw[i] * dt;
    if ((pk[i] === 2 || pk[i] === 3) && pt[i] > 0.15 && m.solid(px[i], py[i])) { const r = Math.hypot(px[i], py[i]) || 1, ux = px[i] / r, uy = py[i] / r, vn = pvx[i] * ux + pvy[i] * uy; px[i] += ux * 3; py[i] += uy * 3; if (vn < 0) { pvx[i] = (pvx[i] - 1.45 * vn * ux) * 0.6; pvy[i] = (pvy[i] - 1.45 * vn * uy) * 0.6; pw[i] *= 0.5; } }
  }
}
function drawBits() {
  for (let i = 0; i < pn; i++) {
    const k = pk[i], u = pt[i] / pl[i], x = px[i], y = py[i], s = ps[i]; if (k === 0) { const v = Math.hypot(pvx[i], pvy[i]); G.spr('spark', x, y, Math.atan2(pvy[i], pvx[i]), clamp(v / 300, 0.12, 1.5) * s, s * (1 - u * 0.5), pc[i], Math.min(1, (1 - u) * 1.7) * lum); }
    else if (k === 1) G.spr('dot', x, y, 0, s * (1 - u * 0.6), s * (1 - u * 0.6), pc[i], 1 - u * u); else if (k === 4) G.spr('glow', x, y, 0, s * (0.6 + u * 0.7), s * (0.6 + u * 0.7), pc[i], (1 - u) * 0.5 * lum); else if (k === 7) { const t = Math.sin(pt[i] * 30 + pr[i] * 9); if (t > -0.2) G.spr('dot', x, y, 0, s, s, t > 0.5 ? WHITE : pc[i], (1 - u) * (0.5 + 0.5 * t)); }
    else G.spr(KIND[k], x, y, pr[i], s, s, pc[i], Math.min(1, (1 - u) * 2.4));
  }
}
let lum = 1, waves = [], flashes = [], rings = [], fades = [], loot = [], pops = [], timers = [];
function clearFx() { pn = 0; waves = []; flashes = []; rings = []; fades = []; loot = []; pops = []; timers = []; V.own = null; if (V.drillS) { Snd.hush(V.drillS); V.drillS = null; } V.drillN = 0; }
const later = (t, f) => timers.push({ t, f });
const flash = (x, y, size, life, rgb, a, hot) => { if (flashes.length < 90) flashes.push({ x, y, size, life, t: 0, rgb, a, n: hot ? 'hot' : 'glow' }); };
function wave(x, y, k, rgb, life) { waves.unshift({ x, y, k, rgb, t: 0, life: life || 0.62 }); if (waves.length > 6) waves.length = 6; }

/* 터지는 모양 다섯. 사람마다 다르게 터진다 */
const BURST = [
  (n, v) => { const o = []; for (let i = 0; i < n; i++) { const a = rnd(0, TAU), q = v * Math.sqrt(rnd(0.12, 1)); o.push(Math.cos(a) * q, Math.sin(a) * q); } return o; },
  (n, v) => { const o = []; for (let i = 0; i < n; i++) { const a = i / n * TAU + rnd(-0.03, 0.03), q = v * (i % 3 ? 0.86 : 0.45); o.push(Math.cos(a) * q, Math.sin(a) * q); } return o; },
  (n, v) => { const o = [], ro = rnd(0, TAU); for (let i = 0; i < n; i++) { const f = i / n * 5, a = ro + Math.floor(f) * TAU / 5, b = a + TAU / 5, g = f % 1, r = 0.42; const m = a + TAU / 10, p = g < 0.5 ? [Math.cos(a) + (Math.cos(m) * r - Math.cos(a)) * g * 2, Math.sin(a) + (Math.sin(m) * r - Math.sin(a)) * g * 2] : [Math.cos(m) * r + (Math.cos(b) - Math.cos(m) * r) * (g * 2 - 1), Math.sin(m) * r + (Math.sin(b) - Math.sin(m) * r) * (g * 2 - 1)]; o.push(p[0] * v, p[1] * v); } return o; },
  (n, v) => { const o = [], ro = rnd(0, TAU); for (let i = 0; i < n; i++) { const arm = i % 6, f = Math.floor(i / 6) / (n / 6), a = ro + arm * TAU / 6 + f * 0.9; o.push(Math.cos(a) * v * (0.25 + f * 0.8), Math.sin(a) * v * (0.25 + f * 0.8)); } return o; },
  (n, v) => { const o = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, x = 16 * Math.pow(Math.sin(a), 3), y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)); const c = Math.cos(cam.r), s = Math.sin(cam.r); o.push((x * c - y * s) / 17 * v, (x * s + y * c) / 17 * v); } return o; }
];
function kaboom(x, y, k, rgb, style, near, moonBits) {
  const r = Math.hypot(x, y) || 1, ux = x / r, uy = y / r, tone = mixc(rgb, WHITE, near ? 0.45 : 0.15), dim = near ? 1 : 0.6, n = Math.round((near ? 84 : 26) * Math.min(1.6, k) * (pn > 1500 ? 0.45 : 1)), v = 640 * Math.pow(k, 0.7), pat = BURST[style % 5](n, v);
  for (let i = 0; i < pat.length; i += 2) bit(0, x + ux * 6, y + uy * 6, pat[i] + ux * 90, pat[i + 1] + uy * 90, rnd(0.5, 1.15), rnd(0.6, 1.25) * (0.6 + 0.4 * k), i % 6 ? rgb : tone, 3, 0.6);
  for (let i = 0; i < (near ? 7 : 2); i++) { const a = rnd(0, TAU), q = rnd(20, 130) * k; bit(4, x, y, Math.cos(a) * q + ux * 30, Math.sin(a) * q + uy * 30, rnd(0.5, 1.1), rnd(0.8, 1.6) * k, rgb, 1.4, 0); }
  for (let i = 0; i < n * 0.34; i++) { const a = rnd(0, TAU), q = rnd(40, 330) * k; bit(7, x, y, Math.cos(a) * q + ux * 60, Math.sin(a) * q + uy * 60, rnd(0.8, 1.9), rnd(0.35, 0.8), i % 2 ? GOLD : rgb, 1.5, 0.28); }
  if (moonBits) { const c = lookNow().c1; for (let i = 0; i < (near ? 9 : 5) * k; i++) { const a = Math.atan2(uy, ux) + rnd(-1.2, 1.2), q = rnd(140, 430); bit(2 + (i & 1), x + rnd(-14, 14), y + rnd(-14, 14), Math.cos(a) * q, Math.sin(a) * q, rnd(1, 2.1), rnd(0.35, 0.95) * (0.6 + 0.4 * k), c, 0.25, 1); } }
  if (near) flash(x, y, 2.4 * k, 0.13, WHITE, 1, 1); flash(x, y, 5.4 * k * (near ? 1 : 0.7), near ? 0.5 : 0.34, rgb, dim); rings.push({ x, y, t: 0, life: 0.46, r0: 14, r1: 140 * k, rgb, w: 1, a: dim }); if (near) rings.push({ x, y, t: -0.05, life: 0.55, r0: 10, r1: 240 * k, rgb: tone, w: 0 }); if (near || k > 1.2) wave(x, y, k * (near ? 1 : 0.6), rgb);
}
function pop(str, x, y, size, life, o) { pops.push(Object.assign({ str, x, y, size, life, t: 0, css: '#ffd23f' }, o)); }
function banner(k) { if (Snd.S.demo) return; const m = { go: '#5fe8ff', final: '#ff3565', end: '#5fe8ff', king: '#ffd23f', revenge: '#ff57d8', lap: '#ffd23f', crack: '#ffd23f', last: '#ff5a7d', moon: css(mixc(lookNow().c1, WHITE, 0.15)) }; pops = pops.filter(p => !p.fix); const mn = V.w.moonId(); pop(k === 'moon' ? V.T('m_' + mn) : V.T('b_' + k), 0, 0, 1, k === 'final' || k === 'moon' ? 2 : k === 'crack' ? 1.5 : 1.25, { fix: 1, css: m[k] || '#5fe8ff', sub: k === 'moon' ? V.T('n_' + mn) : k === 'final' ? V.T('m_' + mn) + ' · ' + V.T('n_' + mn) : '' }); }

/* ───────────── 규칙이 알려 주는 일 ───────────── */
const mine = i => i === V.me, NOTE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27];     /* 터질 때마다 5음 음계의 한 음 */
const HEAR = {
  shot(s, u) { launch(s, u, s.w); if (mine(u.i) && !s.pre) V.own = s; },
  adopt() {},
  mini(s, u) { const c = RGB[V.el[u.i].col]; flash(s.x, s.y, s.mini === 2 ? 1.1 : 0.7, 0.16, c, 0.9); if (mine(u.i)) Snd.syn('split', 0.2); },
  guard(u) { const [x, y] = V.w.body(u); rings.push({ x, y, t: 0, life: 0.45, r0: 130, r1: 62, rgb: CYAN, w: 1, inw: 1 }); if (mine(u.i)) Snd.syn('guard', 0.6); },
  drill(s) { if (!V.drillS) V.drillS = Snd.loop('drill', mine(s.seat) ? 0.42 : 0.2); V.drillN = (V.drillN || 0) + 1; }, undrill(s) { drillOff(); kaboom(s.x, s.y, 0.4, RGB[V.el[s.seat].col], 0, false, true); },
  dig(x, y, r, seat) { dig(x, y, r, seat); const q = Math.hypot(x, y) || 1, c = seat >= 0 ? RGB[V.el[seat].col] : lookNow().c1; for (let i = 0; i < 3; i++) bit(0, x, y, x / q * rnd(60, 260) + rnd(-120, 120), y / q * rnd(60, 260) + rnd(-120, 120), rnd(0.2, 0.5), 0.5, c, 2, 0.4); },
  paint(a, b, seat) { const c = RGB[V.el[seat].col]; for (let i = a; i <= b; i++) G.own(i, c); },
  fly(s) { s.tn = (s.tn || 0) + 1; const tr = s.trail || (s.trail = []), m = mine(s.seat); if (s.tn % 2 === 0) { tr.push(s.x, s.y); if (tr.length > (m ? 150 : 70)) tr.splice(0, 2); }
    if (m && s.q > (s.oq || 0)) { s.oq = s.q; if (s.q <= 2 || s.q === 4) { Snd.syn('lap', 0.6, s.q); if (s.q <= 2) pop('×' + R.multOf(s.q), s.x, s.y, 0.5, 0.45, { up: 26, lite: 1 }); wave(s.x, s.y, 0.3, GOLD, 0.4); if (s.q === 4) banner('lap'); } } },
  gone(s) { if (s.told) return; s.told = 1; fade(s); if (mine(s.seat)) { say(V.me, 'x', 1); Snd.play('miss', 0.5); } },
  split(s) { flash(s.x, s.y, 1.2, 0.2, RGB[V.el[s.seat].col], 1); Snd.syn('split', mine(s.seat) ? 0.5 : 0.15); },
  boom(o) { boom(o); },
  mag(x, y, seat, s) { if (s) fade(s); if (!mine(seat) && !V.sawMag && V.me >= 0 && V.w.units[V.me].nw) { V.sawMag = 1; pop(V.T('mag'), x, y, 0.6, 1.2, { css: NAMEC[V.el[seat].col], up: 20 }); } Snd.play('magnet', 0.8, 1, pan(x, y)); rings.push({ x, y, t: 0, life: 0.75, r0: 300, r1: 20, rgb: RGB[V.el[seat].col], w: 1, inw: 1 }); },
  hop(u) { bump(u.i, 6); const c = RGB[V.el[u.i].col]; for (let i = 0; i < 6; i++) bit(0, u.x, u.y, rnd(-130, 130), rnd(-130, 130), 0.3, 0.5, c, 3, 0); Snd.play('hop', mine(u.i) ? 0.8 : 0.16, rnd(0.95, 1.08), pan(u.x, u.y)); },
  dodge(u) { const [x, y] = V.w.body(u), m = mine(u.i), c = RGB[V.el[u.i].col]; rings.push({ x, y, t: 0, life: 0.4, r0: 40, r1: m ? 170 : 110, rgb: m ? CYAN : c, w: 1 }); say(u.i, 'h', 0.8); if (m) { pop(V.T('dodged'), x, y, 0.85, 0.9, { css: '#5fe8ff', up: 40 }); flash(x, y, 2, 0.25, CYAN, 0.9); Snd.syn('lap', 0.8, 2); if (!CALM) V.slow = 0.18; if (navigator.vibrate) try { navigator.vibrate(18); } catch (_) {} } },
  hopped(u) { V.el[u.i].sq = -0.2; Snd.play('land', mine(u.i) ? 0.3 : 0.08, 1.2); },
  bump(u, v) { landFx(u, v); V.el[u.i].spin *= 0.55; }, land(u, v) { const e = V.el[u.i]; landFx(u, v); e.rot = wrap(e.rot); say(u.i, 'c', 0.6); },
  settle(u) { V.el[u.i].sq = -0.16; },
  woke(u) { say(u.i, 'n', 0.1); if (mine(u.i) && V.hooks.woke) V.hooks.woke(); },
  got(u, it, p) { const c = RGB[V.el[u.i].col], m = mine(u.i); if (p) { kaboom(p[0], p[1], 0.55, GOLD, 1, m, false); loot.push({ n: 'i_' + it, x: p[0], y: p[1], to: u.i, t: 0, life: 0.55, big: 1, rgb: c }); } Snd.play('box', m ? 0.9 : 0.25, 1, p ? pan(p[0], p[1]) : 0); if (m) V.gotBox = 1; if (m) later(0.45, () => Snd.syn('item', 0.7)); const no = m ? V.gotN = (V.gotN || 0) + 1 : 0; if (m) later(0.45, function show() { if (no !== V.gotN) return; if (pops.some(q => q.size > 0.8 && !q.fix && q.t < q.life)) { later(0.25, show); return; } pops = pops.filter(q => !q.item); pop(V.T(it), p ? p[0] : u.x, p ? p[1] : u.y, 0.72, 1.5, { item: 1, css: '#ffd23f', u: u.i, up: 30, who: V.T('g_' + it), whoc: '#fff3c4' }); }); say(u.i, 's', 1); if (m && V.hooks.item) later(0.5, () => V.hooks.item(it)); },
  card(u, id, gold) { const e = V.el[u.i], [x, y] = V.w.body(u), c = gold ? GOLD : RGB[e.col], m = mine(u.i); e.got = 1; e.gotN = 'i_' + id; say(u.i, 's', m ? 1.2 : 0.7); bump(u.i, 7); flash(x, y, m ? 3 : 1.5, 0.45, c, 0.9); rings.push({ x, y, t: 0, life: 0.45, r0: 120, r1: 34, rgb: c, w: 1, inw: 1 }); for (let i = 0; i < (m ? 26 : 8); i++) { const a = rnd(0, TAU); bit(7, x + Math.cos(a) * 110, y + Math.sin(a) * 110, -Math.cos(a) * 260, -Math.sin(a) * 260, 0.42, 0.6, c, 0.4, 0); } if (m) Snd.syn('card', 0.8); if (m && V.hooks.card) V.hooks.card(id); },
  nova(x, y, seat, k) { kaboom(x, y, k || 0.7, RGB[V.el[seat].col], 1, mine(seat), false); Snd.play('boom', mine(seat) ? 0.7 : 0.2, 1.25, pan(x, y)); },
  zap(a, b, seat) { G && fades.push({ pts: [a[0], a[1], b[0], b[1]], c: V.el[seat].col, t: 0, life: 0.25, w: 12, soft: 1 }); },
  tally(list) { V.w.units.forEach((u, i) => { const n = list[i]; if (!n || u.gone) return; const [x, y] = V.w.body(u); later(rnd(0, 0.25), () => { pop('+' + n, x, y, mine(i) ? 1 : 0.6, 1.2, { css: COL[V.el[i].col], up: 30, icon: 'i_pnt' }); }); }); if (V.me >= 0 && list[V.me]) Snd.syn('tally', 0.7); if (V.hooks.tally) V.hooks.tally(list); },
  crack() {
    const l = lookNow(); V.drillN = 1; drillOff(); fades = []; loot = loot.filter(o => o.t > 0); scars = []; paintMoon(); born = 0; V.calmT = V.t;
    for (let i = 0, n = V.low ? 70 : 170; i < n; i++) { const a = rnd(0, TAU), r = Math.sqrt(rnd(0.04, 1)) * 300, q = rnd(30, 330) * (0.4 + r / 300), c = Math.cos(a), s = Math.sin(a); bit(2 + (i & 1), c * r, s * r, c * q - s * rnd(-60, 60), s * q + c * rnd(-60, 60), rnd(1.8, 4.2), rnd(0.7, 2.1), i % 3 ? l.c1 : l.c2, 0.75, 0.12); }
    for (let i = 0; i < 90; i++) { const a = rnd(0, TAU), q = rnd(260, 980); bit(0, Math.cos(a) * 120, Math.sin(a) * 120, Math.cos(a) * q, Math.sin(a) * q, rnd(0.5, 1.3), rnd(0.8, 1.6), i % 2 ? WHITE : l.c1, 2.2, 0); }
    flash(0, 0, 9, 0.35, WHITE, 1, 1); flash(0, 0, 14, 0.9, l.c1, 1); for (let i = 0; i < 3; i++) rings.push({ x: 0, y: 0, t: -i * 0.09, life: 0.8, r0: 60, r1: 420 + i * 130, rgb: i % 2 ? l.c2 : l.c1, w: i ? 0 : 1 }); wave(0, 0, 3, l.c1, 1);
    V.el.forEach((e, i) => { e.rot = wrap(e.rot); e.spin = 0; e.tr = []; say(i, 'o', 0.9); }); Snd.play('bigboom', 0.9, 0.8); Snd.play('newmoon', 0.5, 0.7); Snd.duck(0.3, 1.2); banner('crack'); if (navigator.vibrate) try { navigator.vibrate([30, 40, 90]); } catch (_) {}
  },
  moon() { if (V.w.cfg.one) { V.drillN = 1; drillOff(); } const l = lookNow(); V.meT = V.t + 2.4; for (let i = 0; i < 60; i++) { const a = rnd(0, TAU), r = rnd(120, 300), q = rnd(120, 520); bit(2 + (i & 1), Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * q, Math.sin(a) * q, rnd(0.8, 1.7), rnd(0.6, 1.5), l.c1, 0.4, 0.4); } scars = []; paintMoon(); born = 1; V.el.forEach((e, i) => { say(i, 'o', 0.8); e.spin = 0; e.rot = 0; e.sqv += 5; }); if (!V.w.cfg.one) fades = []; Snd.play('newmoon', 0.8); flash(0, 0, 10, 0.6, l.c1, 0.9); wave(0, 0, 2.2, l.c1, 1); banner(V.w.cfg.one ? 'regrow' : 'moon'); if (V.hooks.moon) V.hooks.moon(V.w.moonId()); },
  emote(i, n) { const e = V.el[i]; if (!e) return; e.em = EMO[n] || ''; e.emT = 2.2; say(i, ['h', 'a', 'o', 's'][n] || 'h', 1.6); Snd.play('tick3', 0.9, 1.1 + n * 0.12); },
  reject(seat) { if (mine(seat)) V.own = null; },
  /* 시험판 — 한꺼번에 쏘기: 박자 · 누가 조준을 바꿨다 · 뛰어서 못 쏜 중포 */
  volley(n) { V.beatT = V.t; if (Snd.S.demo) return; if (n === Math.round(V.w.vlast / V.w.vb) - 1) { banner('last'); Snd.play('final', 0.6, 1.25); } rings.push({ x: 0, y: 0, t: 0, life: 0.5, r0: 250, r1: 470, rgb: GOLD, w: 1 }); Snd.play('tick2', 0.55, 0.62); if (V.me >= 0 && navigator.vibrate) try { navigator.vibrate(8); } catch (_) {} if (V.hooks.volley) V.hooks.volley(n); },
  lock(u) { const e = V.el[u.i]; if (mine(u.i) || u.la == null) return; e.aim = u.la; if (u.st !== 'idle' || Snd.S.demo) return; const m = V.w.muzzle(u, u.la); rings.push({ x: m.x, y: m.y, t: 0, life: 0.28, r0: 34 * V.w.K, r1: 9 * V.w.K, rgb: RGB[e.col], w: 0, inw: 1 }); },
  held(u) { say(u.i, 'x', 0.9); if (!mine(u.i)) return; const [x, y] = V.w.body(u); pop(V.T('labHeld'), x, y, 0.62, 1.2, { css: '#ffd23f', up: 40 }); Snd.play('block', 0.5); },
  last() { if (!V.w.vb) { banner('last'); Snd.play('final', 0.6, 1.25); } V.w.units.forEach((u, i) => { if (u.gone || u.st === 'fly') return; const [x, y] = V.w.body(u); rings.push({ x, y, t: 0, life: 0.4, r0: 110, r1: 40, rgb: RGB[V.el[i].col], w: 1, inw: 1 }); }); },
  final() { V.meT = V.t + 2.4; banner('final'); Snd.play('final', 0.9); wave(0, 0, 2, RED, 1); if (V.hooks.final) V.hooks.final(); },
  over() { drillOff(); if (V.hooks.over) V.hooks.over(); },
  restore() { clearFx(); rescar(); V.w.shots.forEach(s => { s.trail = []; }); }
};
function hear(n, a, b, c, d) { const f = HEAR[n]; if (f) f(a, b, c, d); }
function drillOff() { V.drillN = Math.max(0, (V.drillN || 1) - 1); if (!V.drillN && V.drillS) { Snd.hush(V.drillS, 0.06); V.drillS = null; } }
const fade = s => { if (s.trail && s.trail.length > 3) fades.push({ pts: s.trail, c: V.el[s.seat].col, t: 0, life: mine(s.seat) ? 0.65 : 0.4, w: (mine(s.seat) ? 13.5 : 8.5) * (0.5 + 0.5 * V.w.K) }); };
function landFx(u, v) { const r = Math.hypot(u.x, u.y) || 1, tx = -u.y / r, ty = u.x / r, c = RGB[V.el[u.i].col], m = mine(u.i); for (let i = 0; i < (m ? 12 : 6); i++) { const s = i % 2 ? 1 : -1, q = rnd(80, 260); bit(0, u.x, u.y, tx * s * q + u.x / r * rnd(10, 90), ty * s * q + u.y / r * rnd(10, 90), rnd(0.25, 0.5), 0.6, c, 3, 0.4); } const e = V.el[u.i]; e.sq = -0.3; e.sqv = 3; Snd.play('land', clamp(v / 260, 0.3, 1) * (m ? 0.9 : 0.22), rnd(0.9, 1.1), pan(u.x, u.y)); }
function launch(s, u, w) {
  const e = V.el[u.i], r = Math.hypot(u.x, u.y) || 1, ux = u.x / r, uy = u.y / r, sp = Math.hypot(s.vx, s.vy) || 1, dx = s.vx / sp, dy = s.vy / sp, m = mine(u.i), c = RGB[e.col]; e.rec = 1; e.sqv -= 5; e.cang = e.aim = Math.atan2(dx * ux + dy * uy, dx * -uy + dy * ux) / D2R; if (e.aim < -90) e.cang = e.aim = e.aim + 360;
  for (let i = 0; i < (m ? 12 : 4); i++) { const a = Math.atan2(dy, dx) + rnd(-0.42, 0.42), q = rnd(180, 620); bit(0, s.x, s.y, Math.cos(a) * q, Math.sin(a) * q, rnd(0.14, 0.34), 0.7, c, 4, 0); } flash(s.x, s.y, m ? 1.5 : 0.9, 0.12, c, 1, 1); if (m) rings.push({ x: s.x, y: s.y, t: 0, life: 0.22, r0: 8, r1: 46, rgb: c, w: 0 });
  if (s.pre) return; Snd.syn(w === 'big' ? 'pewbig' : 'pew', m ? 0.75 : 0.13, NOTE[e.col % 12], pan(s.x, s.y)); if (m || w === 'big') Snd.play(w === 'big' ? 'big' : 'launch', m ? 0.55 : 0.15, rnd(0.96, 1.05), pan(s.x, s.y)); say(u.i, 'h', 0.3);
  if (m && navigator.vibrate) try { navigator.vibrate(12); } catch (_) {}
}
function boom(o) {
  const { x, y, w, seat, hits, sum, s } = o, K = V.w.K, me = V.me, my = mine(seat), hurt = hits.find(h => h[0] === me && !(h[5] & 8)), near = my || !!hurt, c = RGB[V.el[seat].col], good = my && sum > 0, k = (o.r / 52) * (near ? 1 : 0.85), big = w === 'big' || w === 'mag';
  if (w === 'hop') { const u = V.w.units[seat]; rings.push({ x: u.x, y: u.y, t: 0, life: 0.4, r0: 20, r1: V.w.bite * 1.7, rgb: c, w: 1 }); bump(seat, -4); }
  if (o.r) { dig(o.bx, o.by, o.r, seat); } kaboom(x, y, clamp(k, 0.35, 2.4), c, V.el[seat].sp + (big ? 1 : 0), near, true); if (s && !o.cont) fade(s);
  const p = pan(x, y); Snd.play(big ? 'bigboom' : good || hurt ? 'boom2' : 'boom', near ? 0.85 : big ? 0.45 : 0.17, rnd(0.94, 1.06), p); Snd.syn('chime', near ? 0.5 : 0.12, NOTE[V.el[seat].col % 12], p);
  let rev = false, king = false;
  for (const h of hits) {
    const u = V.w.units[h[0]], e = V.el[h[0]], [bx, by] = V.w.body(u), ec = RGB[e.col];
    if (h[5] & 8) { rings.push({ x: bx, y: by, t: 0, life: 0.4, r0: 60, r1: 130, rgb: CYAN, w: 1 }); for (let i = 0; i < 14; i++) { const a = rnd(0, TAU); bit(0, bx + Math.cos(a) * 60, by + Math.sin(a) * 60, Math.cos(a) * 260, Math.sin(a) * 260, 0.4, 0.7, CYAN, 3, 0); } Snd.play('block', mine(h[0]) || my ? 1 : 0.25, 1, p); say(h[0], 's', 0.9); e.sqv += 5; continue; }
    const m = mine(h[0]), direct = h[5] & 1, sg = Math.sign(h[1] * -u.y + h[2] * u.x) || 1; e.spin = sg * rnd(6.5, 9) * (direct ? 1 : 0.6); e.rot = 0; e.flash = 1; e.sq = -0.34; e.sqv = 9; e.tr = []; say(h[0], 'o', 9); for (let i = 0; i < (near ? 14 : 6); i++) { const a = rnd(0, TAU); bit(0, bx, by, Math.cos(a) * rnd(120, 460), Math.sin(a) * rnd(120, 460), rnd(0.3, 0.7), 0.8, ec, 2.6, 0.4); }
    Snd.syn('ouch', near ? 0.6 : 0.12, 0, p); if (m) { Snd.play('hurt', 0.8); V.hurt = 1; if (navigator.vibrate) try { navigator.vibrate([40, 30, 60]); } catch (_) {} V.focus = 0.5; if (seat !== me) pop(V.names[seat] + '!', bx, by, 0.62, 1, { css: NAMEC[V.el[seat].col], u: h[0], up: 40, tag: h[4] ? '−' + h[4] : '', tagc: '#ff5a7d', who: h[5] & 2 ? V.T('b_king') : '', whoc: '#ffd23f', tgt: h[0] }); else pop(V.T('selfHit'), bx, by, 0.5, 1, { css: '#cfd6ff', u: h[0], up: 40 }); }
    if (h[3]) { const n = Math.min(my || m ? 6 : 2, h[3]); for (let i = 0; i < n; i++) loot.push({ n: 'star', x: bx, y: by, to: seat, t: -i * 0.05 - 0.12, life: 0.62, k: rnd(-1, 1), rgb: GOLD }); if (my) { rev = rev || !!(h[5] & 4); king = king || !!(h[5] & 2); } }
  }
  if (good) {
    const low = w === 'clu' || w === 'hop' || (s && (s.mini || s.b > 0)), sure = hits.some(a => a[3] && a[5] & 1), pl = low ? 1 : 2, why = [king && V.T('plusKing', pl), rev && V.T('plusRev', pl)].filter(Boolean).join('  '), mult = low || !sure ? 1 : R.multOf(o.q), at = hits.find(a => a[3]), [bx, by] = at ? V.w.body(V.w.units[at[0]]) : [x, y]; V.focus = 0.7; if (!CALM) { V.stop = 0.07; V.slow = 0.22; } V.chain = V.t - (V.chainT || -9) < 5 ? (V.chain || 0) + 1 : 1; V.chainT = V.t;
    later(0.16, () => { pop('+' + sum, bx, by, clamp(0.95 + sum * 0.05, 1, 1.7), 1.05, { css: rev ? '#ff57d8' : king ? '#ffd23f' : COL[V.el[me].col], up: 34, tag: mult > 1 ? V.T(mult > 2 ? 'curl3' : 'curl2') : !sure && !low && !why ? V.T('graze') : '', who: why || (hits.filter(a => a[3]).length > 1 ? '' : at ? V.names[at[0]] : ''), whoc: why ? '#ffe9a0' : at ? NAMEC[V.el[at[0]].col] : '', tgt: at ? at[0] : null }); Snd.syn('hit', 0.8, V.chain); }); if (king) V.gotK = 1; if (rev) V.gotR = 1; if (king || rev) later(0.4, () => banner(king ? 'king' : 'revenge')); if (rev) later(0.35, () => Snd.play('revenge', 0.6));
    later(0.2, () => { say(me, sum >= 6 ? 'w' : 'h', 1.1); V.el[me].dance = 1.1; bump(me, 5); }); if (navigator.vibrate) try { navigator.vibrate([20, 20, 40]); } catch (_) {} Snd.duck(0.45, 0.6); if (V.hooks.gain) V.hooks.gain(sum, rev, king);
  } else if (my && !o.cont && !hits.length) { let q = null; for (const u of V.w.units) if (!mine(u.i) && u.st === 'idle') { const d = Math.hypot(u.x - x, u.y - y); if (!q || d < q.d) q = { u, d }; } if (q && q.d < 220) { say(q.u.i, 'p', 1); bump(q.u.i, 5); } }
}

/* ───────────── 매 순간(그림만) ───────────── */
function tick(real) {
  V.t += real; V.dt = real; for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= real) <= 0) { const f = timers[i].f; timers.splice(i, 1); f(); }
  for (const p of pops) p.t += real; pops = pops.filter(p => p.t < p.life); born = Math.max(0, born - real * 1.7); V.focus = Math.max(0, V.focus - real); V.hurt = Math.max(0, V.hurt - real * 2.2);
  for (const l of loot) { l.t += real; if (l.t >= l.life) { bump(l.to, 1.6); const [x, y] = V.w.body(V.w.units[l.to]); flash(x, y, 0.8, 0.18, l.rgb, 0.8); if (mine(l.to) && !l.big) Snd.syn('coin', 0.25); } } loot = loot.filter(l => l.t < l.life);
  const dt = V.stop > 0 ? 0 : V.slow > 0 ? real * 0.4 : real;
  V.w.units.forEach((u, i) => {
    const e = V.el[i], c = RGB[e.col]; e.exT -= dt; if (e.emT > 0) e.emT -= real; if (e.exT <= 0) e.ex = ''; e.sqv += (-190 * e.sq - 13 * e.sqv) * dt; e.sq = clamp(e.sq + e.sqv * dt, -0.42, 0.3); e.rec = Math.max(0, e.rec - dt * 4.2); e.flash = Math.max(0, e.flash - real * 6); e.dance = Math.max(0, e.dance - dt); e.got = Math.max(0, e.got - real * 0.9);
    e.blink -= dt; if (e.blink < -0.13) e.blink = rnd(1.6, 5); if (!mine(i) || !V.aim || !V.aim.live) e.cang = lerp(e.cang, e.aim, 1 - Math.exp(-dt * 10));
    if (u.st === 'fly') { e.rot += e.spin * dt; const [bx, by] = V.w.body(u); e.tr.push(bx, by); if (e.tr.length > 44) e.tr.splice(0, 2); if (Math.random() < dt * 40) bit(7, bx, by, rnd(-40, 40), rnd(-40, 40), rnd(0.3, 0.8), 0.5, c, 1, 0.1); } else { e.rot = lerp(e.rot, 0, 1 - Math.exp(-dt * 14)); if (e.tr.length) e.tr.splice(0, 4); }
    if (V.w.kingSeat === i && !u.gone && Math.random() < real * 7) { const r = Math.hypot(u.x, u.y) || 1, h = 104 * V.w.K; bit(7, u.x + u.x / r * h + rnd(-22, 22), u.y + u.y / r * h + rnd(-22, 22), u.x / r * 34, u.y / r * 34, 0.8, 0.4, GOLD, 0.6, 0); }
  });
  stepBits(dt); for (const r of rings) r.t += dt; rings = rings.filter(r => r.t < r.life); for (const f of flashes) f.t += real; flashes = flashes.filter(f => f.t < f.life); for (const f of fades) f.t += dt; fades = fades.filter(f => f.t < f.life); for (const w of waves) w.t += dt; waves = waves.filter(w => w.t < w.life);
  V.stop = Math.max(0, V.stop - real); V.slow = Math.max(0, V.slow - real); camera(real);
}
function camera(real) {
  const who = V.star >= 0 ? V.star : V.me, u = who >= 0 ? V.w.units[who] : null, h = home(), free = LK.on && V.star < 0 && !V.w.calm, A = V.aim, live = !!(V.star < 0 && A && A.live && A.pts.length); let { x, y, s } = h, k = 5;
  LK.idle += real; if (!free) LK.off = 0; else if (u && !LK.hold && LK.off && (LK.back || LK.idle > 3.5 || V.danger)) { LK.off *= Math.exp(-real * 6); if (Math.abs(LK.off) < 0.004) LK.off = 0; } if (!LK.off) LK.back = false;
  if (u) { const d = wrap(Math.atan2(u.x, -u.y) + LK.off - cam.r); cam.r = wrap(cam.r + d * (1 - Math.exp(-real * (V.star >= 0 ? 2.6 : u.st === 'fly' ? 2.2 : 7)))); } else if (!LK.hold && LK.idle > 2.5) cam.r = wrap(cam.r + real * 0.03);
  let z = free ? LK.z : 1;
  if (z > 1.001) {
    LK.rt = lerp(LK.rt, u && u.st !== 'fly' && Math.abs(LK.off) < 0.03 ? Math.hypot(u.x, u.y) : V.w.moon.top(cam.r), 1 - Math.exp(-real * 8));
    if (live) { let need = z; for (let i = 0; i < 8 && need > 1.001 && !fits(frameAt(h, need), A.pts, 3.4); i++) need = Math.max(1, need * 0.84); const was = Math.min(LK.pz, z); LK.pz = need < was ? need : was + (need - was) * Math.min(1, real * 1.4); LK.keep = 1.3; }
    else if (LK.keep > 0 && (LK.keep -= real) <= 0) LK.pz = ZMAX;
    z = Math.min(z, LK.pz);
  }
  if (V.star < 0 && u && u.st === 'fly') {      /* 높이 날아가면 내가 화면 밖으로 나가지 않게 물러난다 */
    const tp = (H / 2 - V.top) / h.s - h.y, q = clamp(tp / (Math.hypot(u.x, u.y) + 120), 0.6, 1); s = h.s * q; y = h.y / q; k = 4;
  } else if (z > 1.001) { const f = frameAt(h, z); x = f.x; y = f.y; s = f.s; k = LK.hold ? 16 : live ? 6 : 4.2; }
  else if (V.focus > 0 && !CALM && !(A && A.live)) { s = h.s * 1.06; k = 6; }
  else if (live) {      /* 길이 화면 밖으로 나가면 살짝 물러난다 */
    const lim = W / 2 / h.s - 14, tp = h.y - (H / 2 - V.top) / h.s; let mx = lim, my = tp; for (let i = 0; i < A.pts.length; i += 4) { if (A.pts[i + 2] > 1.8) break; const p = rot(A.pts[i], A.pts[i + 1]); mx = Math.max(mx, Math.abs(p[0])); my = Math.min(my, p[1] - 40); }
    s = h.s * clamp(Math.min(lim / mx, (H / h.s) / (tp + H / h.s - my)), 0.72, 1); y = h.y * h.s / s; k = 5;
  }
  const e = 1 - Math.exp(-real * k); cam.x = lerp(cam.x, x, e); cam.y = lerp(cam.y, y, e); cam.s = lerp(cam.s, s, e);
}

/* ───────────── 그리기 ───────────── */
const arcP = []; function arc(x, y, r, a0, a1, wid, rgb, a) { const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.2) + 1); arcP.length = 0; for (let i = 0; i < n; i++) { const t = a0 + (a1 - a0) * i / (n - 1); arcP.push(x + Math.cos(t) * r, y + Math.sin(t) * r); } G.beam(arcP, n, wid, rgb, a, false); }
const F = { th: 0, K: 1, sx: 1, sy: 1, ro: 0, x: 0, y: 0, c: 1, s: 0, rc: 1, rs: 0 };
/* 대포에 붙은 부품 하나. 자리 (lx, ly) 는 바닥 가운데가 원점, 위가 − */
function part(n, lx, ly, ro, kx, ky, rgb, a) { let x = lx * F.sx, y = ly * F.sy; if (F.ro) { y += 44; const q = x * F.rc - y * F.rs; y = x * F.rs + y * F.rc - 44; x = q; } G.spr(n, F.x + (x * F.c - y * F.s) * F.K, F.y + (x * F.s + y * F.c) * F.K, F.th + F.ro + ro, kx * F.K * F.sx, ky * F.K * F.sy, rgb, a); }
const PVY = -R.PIV;
function lpart(n, lx, ly, ro, kx, ky, rgb, a) { let x = lx * F.sx, y = ly * F.sy; if (F.ro) { y += 44; const q = x * F.rc - y * F.rs; y = x * F.rs + y * F.rc - 44; x = q; } G.lab(n, F.x + (x * F.c - y * F.s) * F.K, F.y + (x * F.s + y * F.c) * F.K, F.th + F.ro + ro, kx * F.K * F.sx, ky * F.K * F.sy, rgb, a); }
function unit(u, top) {      /* top: 빛에 묻혔을 때 그 위에 한 번 더 — 번진 빛·꼬리는 뺀다 */
  const e = V.el[u.i], K = V.w.K, m = mine(u.i), rgb = RGB[e.col], sq = e.sq + (u.st === 'idle' ? Math.sin(V.t * 2.3 + u.i * 1.7) * 0.012 : 0), md = u.md || {}, frozen = V.w.k < (u.ice || 0), col = e.flash > 0.02 ? mixc(rgb, WHITE, Math.min(1, e.flash)) : frozen ? mixc(rgb, CYAN, 0.6) : rgb;
  const LB = G.labOn && V.w.cfg.lab ? 1 : 0;      /* 시험판: 구운 대포 그림(없으면 코드로 그린 대포) */
  F.th = Math.atan2(u.x, -u.y); F.K = u.bs ? K * u.bs : K; F.sx = 1 - sq * 0.75; F.sy = 1 + sq; F.ro = e.rot + (e.dance > 0 ? Math.sin(e.dance * 14) * 0.13 : 0); F.x = u.x; F.y = u.y; F.c = Math.cos(F.th); F.s = Math.sin(F.th); F.rc = Math.cos(F.ro); F.rs = Math.sin(F.ro);
  const bub = u.nw && u.safe === 8 * R.HZ && V.w.k < u.safe, blink = !bub && u.st !== 'fly' && V.w.k < u.safe - 17 && Math.floor(V.t * 9) % 2 ? 0.45 : 1;
  if (!top && e.tr.length > 4) { const n = e.tr.length / 2; G.beam(e.tr, n, 46 * K, rgb, 0.8, true); }
  if (!top) part('glow', 0, -34, 0, m ? 1.9 : 1.35, m ? 1.9 : 1.35, rgb, (m ? 0.62 : 0.4) * blink);
  const an = -e.cang * D2R, bx = Math.cos(an), by = Math.sin(an), rec = e.rec * 13, n = 1 + Math.min(2, md.twin || 0), fat = 1 + 0.34 * (md.big || 0) + (u.it === 'big' ? 0.45 : 0), len = md.rap ? 0.9 : 1;
  for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 19 * fat; (LB ? lpart : part)(LB ? 'barrel' + e.cl : 'barrel', -bx * rec - by * o, PVY - by * rec + bx * o, an, len, (n > 1 ? 0.8 : 1) * fat, col, blink); }
  if (md.drl) part('s_drl', bx * (56 - rec), PVY + by * (56 - rec), an, 0.62, 0.62, col, blink); if (md.bnc) for (let i = 0; i < Math.min(2, md.bnc); i++) part('base', bx * (34 - i * 13 - rec), PVY + by * (34 - i * 13 - rec), an, 0.5, 1.1, WHITE, 0.8 * blink); if (md.rap) for (let i = 0; i < 2; i++) { const t = ((V.t * 2.2 + i / 2) % 1) * 46; part('dot', bx * t, PVY + by * t, 0, 0.7, 0.7, WHITE, 0.9); }
  if (LB) lpart('body' + e.cl, 0, 0, 0, 1, 1, col, blink); else part('hull' + e.sp, 0, 0, 0, 1, 1, col, blink);
  const fa = LB && G.labFace[e.cl] ? G.labFace[e.cl] : G.FACE_AT[e.sp], ex = u.st === 'fly' ? 'o' : u.st === 'dizzy' ? 'c' : e.ex || (m && V.aim && V.aim.live ? 'a' : e.blink < 0 ? 'b' : 'n'); part('f_' + ex, fa[0] + clamp(bx, -1, 1) * 3.4, fa[1] - Math.max(0, -by) * 1.6, 0, LB ? fa[2] / 52 * 0.88 : fa[2] / 62, LB ? (fa[3] || fa[2] * 0.6) / 29 * 0.92 : fa[2] / 62, LB ? eyeOf(rgb) : mixc(rgb, WHITE, 0.22), blink);      /* 구운 대포: 얼굴을 화면 칸(가로·세로)에 맞춘다 */
  if (frozen) part('i_ice', 0, -92, 0, 0.7, 0.7, CYAN, 0.9);
  const r = Math.hypot(u.x, u.y) || 1, ux = u.x / r, uy = u.y / r, [cx, cy] = V.w.body(u);
  if (md.sat && u.st !== 'fly') for (let i = 0; i < Math.min(2, md.sat); i++) { const a = V.t * 1.9 + i * Math.PI, o = Math.cos(a) * 82 * K, h = (34 + Math.sin(a) * 15) * K; G.spr('satel', cx - uy * o + ux * h, cy + ux * o + uy * h, F.th + Math.sin(a) * 0.3, K * 0.85, K * 0.85, rgb, 1); }
  if (md.hom) for (let i = 0; i < 2; i++) { const q = (V.t * 0.8 + i / 2) % 1; part('arc', 0, -70 - q * 26, -Math.PI / 2, 0.34 + q * 0.3, 0.34 + q * 0.3, rgb, (1 - q) * 0.8); }
  if (u.sh || (bub && (u.safe - V.w.k > 150 || Math.floor(V.t * 8) % 2))) G.spr('shield', cx, cy, V.t * 0.5, K * (0.96 + 0.03 * Math.sin(V.t * 5)), K * (0.96 + 0.03 * Math.sin(V.t * 5)), CYAN, 0.9);
  if (V.w.kingSeat === u.i) { const h = 98 + 4 * Math.sin(V.t * 4); G.spr('crown', u.x + ux * h * K, u.y + uy * h * K, F.th + (u.st === 'fly' ? e.rot * 0.3 : 0.07 * Math.sin(V.t * 2.4)), Math.max(0.8, K), Math.max(0.8, K), GOLD, 1); }
  if (e.got > 0) { const q = 1 - e.got, h = (112 + 50 * outCub(q * 2)) * K; G.spr(e.gotN, u.x + ux * h, u.y + uy * h, F.th, (m ? 1.15 : 0.8) * outBack(q * 5), (m ? 1.15 : 0.8) * outBack(q * 5), GOLD, Math.min(1, e.got * 3)); }
  if (u.st === 'dizzy') for (let i = 0; i < 3; i++) { const a = V.t * 5 + i * TAU / 3, c = Math.cos(a) * 40 * K, s = Math.sin(a) * 10 * K; G.spr('star', cx + ux * (52 * K + s) - uy * c, cy + uy * (52 * K + s) + ux * c, a, 0.6 * K, 0.6 * K, GOLD, 1); }
}
/* 포탄. 둥근 탄은 그 자리에서 셈한 구슬(G.orb)이라 테두리가 번지지 않는다. 특수탄만 도장을 쓴다.
   한 종류씩 몰아 그린다(그리는 방식이 바뀔 때마다 한 묶음이 끊긴다): shellA 특수탄 → shellB 구슬 → shellC 덧붙는 표시 */
const shellCol = (s, m) => s.q ? mixc(RGB[V.el[s.seat].col], GOLD, m ? 0.6 : 0.3) : RGB[V.el[s.seat].col];
const shellK = m => (0.5 + 0.5 * V.w.K) * (m ? 1.26 : 0.86), odd = s => s.w === 'mag' || s.w === 'big' || s.w === 'drl' || !!(s.md && s.md.drl);
function shellA(s) {
  if (!odd(s)) return; const m = mine(s.seat), K = shellK(m), c = shellCol(s, m), kk = K * (s.w === 'big' ? 1.5 : 1 + 0.36 * ((s.md || {}).big || 0)) * (s.mini ? 0.6 : 1);
  G.spr('glow', s.x, s.y, 0, kk * (m ? 1.0 : 0.66), kk * (m ? 1.0 : 0.66), c, 0.7); if (s.w === 'mag') return G.spr('s_mag', s.x, s.y, V.t * 6, K * 0.7, K * 0.7, c, 1); if (s.w === 'big') return G.spr('s_big', s.x, s.y, s.k * 0.06, K * 1.15, K * 1.15, c, 1); G.spr('s_drl', s.x, s.y, Math.atan2(s.vy, s.vx), kk * 0.8, kk * 0.8, c, 1);
}
function shellB(s) {
  if (odd(s)) return; const m = mine(s.seat), md = s.md || {}, kk = shellK(m) * (1 + 0.36 * (md.big || 0)) * (s.mini ? 0.6 : 1), v = Math.hypot(s.vx, s.vy);
  G.orb(s.x, s.y, Math.atan2(s.vy, s.vx), 10.4 * kk, 1 + 0.85 * clamp((v - 150) / 330, 0, 1), shellCol(s, m), m ? 1 : 0.94, m);
}
function shellC(s) {
  if (odd(s)) return; const md = s.md || {}; if (!md.bnc && !md.clu && !(md.spl && !s.sp)) return; const m = mine(s.seat), kk = shellK(m) * (1 + 0.36 * (md.big || 0)) * (s.mini ? 0.6 : 1);
  if (md.bnc) G.spr('thin', s.x, s.y, 0, kk * 0.26, kk * 0.26, WHITE, 0.9); if (md.spl && !s.sp) for (let i = 0; i < 3; i++) { const t = V.t * 9 + i * TAU / 3; G.spr('pip', s.x + Math.cos(t) * 17 * kk, s.y + Math.sin(t) * 17 * kk, 0, 0.62 * kk, 0.62 * kk, WHITE, 1); } if (md.clu) G.spr('star', s.x, s.y, V.t * 8, kk * 0.8, kk * 0.8, WHITE, 0.9);
}
/* 여러 폭발이 겹쳐도 화면이 하얗게 날아가지 않게 빛의 합을 묶고, 빛에 묻힌 대포는 어두운 받침을 깔고 다시 그린다 */
const lit = f => f.a * (1 - f.t / f.life) * (1 - f.t / f.life);
function glare(x, y) { let q = 0; for (const f of flashes) { const d = Math.hypot(f.x - x, f.y - y) / (f.size * (f.n === 'hot' ? 60 : 38)); if (d < 1) q += lit(f) * (1 - d); } return Math.min(1, q * lum * 1.5); }
function above() {
  const w = V.w; G.world(cam); for (const u of w.units) { if (u.gone || mine(u.i)) continue; again(u, 0.3); } if (V.me >= 0 && !w.units[V.me].gone) again(w.units[V.me], 0.12); drawDanger(); G.screen();
  function again(u, min) { const [x, y] = w.body(u), e = V.el[u.i]; e.gl = Math.max(glare(x, y), (e.gl || 0) - 3 * V.fd); if (e.gl < min) return; const k = 1.45 * w.K; G.spr('shade', x, y, 0, k, k, WHITE, Math.min(0.92, e.gl * 1.5)); unit(u, true); }
}
function render() {
  const w = V.w; if (!w || !V.gl) return; V.fd = clamp(V.t - (V.t1 || 0), 0, 0.1); V.t1 = V.t;      /* 이번 장면까지 흐른 시간. tick 은 한 장면을 여러 조각으로 나눠 부르므로 조각 길이(V.dt)를 쓰면 느린 기기에서 확대 창이 뜨지 않는다 */
  const wl = waves.map(q => { const u = q.t / q.life, e = outCub(u), r = 30 + 560 * e * Math.sqrt(q.k), [sx, sy] = scr(q.x, q.y), a = Math.pow(1 - u, 1.4) * Math.min(1.3, q.k); return { x: q.x, y: q.y, r, a, rgb: q.rgb, sx, sy, sr: r * cam.s * 0.62, sa: CALM ? 0 : a * 15 }; });
  const sc = born > 0 ? 1 - 0.55 * Math.pow(born, 3) : 1; if (!G.begin(cam, { t: V.t, waves: wl, eat: w.moon.eaten(), born, scale: sc, grid: V.low ? 0.8 : 1 })) return;
  for (const u of w.units) if (!u.gone && u.st !== 'fly' && !mine(u.i)) unit(u); if (V.me >= 0 && w.units[V.me].st !== 'fly') unit(w.units[V.me]);
  { let q = 0; for (const f of flashes) q += lit(f); lum = Math.min(1, 1.25 / Math.max(0.01, q)); }
  drawBoxes(1);
  for (const g of w.mags) { const q = (w.k - g.k0) / (0.75 * HZ), c = RGB[V.el[g.seat].col]; G.spr('s_mag', g.x, g.y, V.t * 12, 1 + q * 1.4, 1 + q * 1.4, c, 1); G.spr('thin', g.x, g.y, 0, g.r / 66 * (1 - (V.t * 2.5) % 1), g.r / 66 * (1 - (V.t * 2.5) % 1), c, 0.7); }
  beatRing(); drawTarget();
  for (const f of fades) { const u = 1 - f.t / f.life; G.beam(f.pts, f.pts.length / 2, f.w * (0.5 + 0.5 * u), RGB[f.c], u * u, true, !f.soft); }
  for (const s of w.shots) if (!s.dead && s.trail && s.trail.length > 3) { const m = mine(s.seat), q = Math.min(4, s.q); s.trail.push(s.x, s.y); G.beam(s.trail, s.trail.length / 2, (m ? 13.5 + q * 2 : 8.5) * (0.5 + 0.5 * w.K) * (s.mini ? 0.7 : 1), q ? mixc(RGB[V.el[s.seat].col], GOLD, m ? 0.55 + q * 0.1 : 0.3) : RGB[V.el[s.seat].col], m ? 1 : 0.85, true, true); s.trail.length -= 2; }
  for (const s of w.shots) if (!s.dead) shellA(s); for (const s of w.shots) if (!s.dead) shellB(s); for (const s of w.shots) if (!s.dead) shellC(s);
  for (const u of w.units) if (!u.gone && u.st === 'fly') unit(u);
  drawBooms(1);
  for (const l of loot) { if (l.t < 0) continue; const u = w.units[l.to], [bx, by] = w.body(u), e = smooth(l.t / l.life), r0 = Math.hypot(l.x, l.y) || 1, lift = Math.sin(e * Math.PI) * (l.big ? 60 : 110 + (l.k || 0) * 40); let x = lerp(l.x, bx, e), y = lerp(l.y, by, e); const q = Math.hypot(x, y) || 1, out = Math.max(q, lerp(r0, Math.hypot(bx, by), e)) + lift; x = x / q * out; y = y / q * out; G.spr('glow', x, y, 0, 0.5, 0.5, l.rgb, 0.8); G.spr(l.n, x, y, cam.r + (l.big ? 0 : l.t * 7), l.big ? 1.4 * (1 - e * 0.4) : 1.05 * (1 - e * 0.3), l.big ? 1.4 * (1 - e * 0.4) : 1.05 * (1 - e * 0.3), l.rgb, 1); }
  drawAim(); reload(); lensPass(); G.finish({ hurt: V.hurt }); above(); edges(); tags(); boxTag(); lensShow(); hand(); fuse(); drawPops(); G.end();
}
function drawBoxes(gl) { const w = V.w; for (const b of w.boxes) { const [x, y] = w.boxPos(b), left = 15 - (w.k - b.k0) / HZ, a = left < 3 && Math.floor(V.t * 7) % 2 ? 0.4 : 1, q = Math.min(1, (w.k - b.k0) / 30); if (gl) G.spr('glow', x, y, 0, 1.7 * q, 1.7 * q, GOLD, 0.7 * a); G.spr('gift', x, y, cam.r + Math.sin(V.t * 2.2 + b.id) * 0.16, 1.05 * q, 1.05 * q, GOLD, a); G.spr('thin', x, y, 0, 0.62 * q * (1 + 0.1 * Math.sin(V.t * 5)), 0.62 * q * (1 + 0.1 * Math.sin(V.t * 5)), GOLD, 0.5 * a); } }
function drawTarget() { const w = V.w, A = V.aim; if (A && A.live && A.end && A.end.u >= 0) { const [bx, by] = w.body(w.units[A.end.u]), k = (1 + 0.06 * Math.sin(V.t * 9)) * 1.1 * w.K; G.spr('target', bx, by, V.t * 0.8, k, k, GOLD, 1); } }
/* 고리·조각·섬광. dim: 번짐이 없는 확대 창에서는 섬광을 줄인다(하얗게 덮이지 않게) */
function drawBooms(dim) {
  for (const r of rings) { if (r.t < 0) continue; const u = r.t / r.life, e = outCub(u), q = lerp(r.r0, r.r1, e) / (r.w ? 60 : 66); G.spr(r.w ? 'ring' : 'thin', r.x, r.y, 0, q, q, r.rgb, (r.inw ? Math.sin(u * Math.PI) : Math.pow(1 - u, 1.2)) * (r.a || 1)); }
  drawBits(); for (const f of flashes) { const u = f.t / f.life; G.spr(f.n, f.x, f.y, 0, f.size * (0.7 + 0.3 * outCub(u)), f.size * (0.7 + 0.3 * outCub(u)), f.rgb, f.a * (1 - u) * (1 - u) * lum * dim); }
}
/* ───────────── 표적 확대 창 ─────────────
   전체 화면에서는 대포가 손톱만 해서 닿는지 안 닿는지 알기 어렵다. 겨누는 동안, 그리고 쏜 포탄이 떨어지고 0.6초 뒤까지
   떨어질 자리를 크게 보여 준다. 화면이 이미 그만큼 크면(가까이 보기) 띄우지 않는다. 손가락과 포탄이 날아갈 쪽을 피해 위쪽 구석에 둔다 */
const LN = { a: 0, x: 0, y: 0, tx: 0, ty: 0, side: 1, sx: 0, till: -1, on: false, ok: false, r: 0, px: 0, py: 0 };
function lensAim() {
  const w = V.w, A = V.aim; if (!LK.on || V.me < 0 || w.over || w.calm || w.k < 0) return false;
  if (A && A.live && A.end) { LN.tx = A.end.x; LN.ty = A.end.y; LN.till = -1; return true; } if (A && A.live) return false;
  let best = null; for (const s of w.shots) if (mine(s.seat) && !s.dead && !s.mini && s.fate && s.fate.h !== 'gone' && s.fate.h !== 'air' && (!best || s.k0 > best.k0)) best = s;
  if (best) { LN.tx = best.fate.x; LN.ty = best.fate.y; LN.till = best.fate.k + 0.6 * HZ; return true; } return w.k < LN.till;
}
/* 판에 그리기(장면을 화면에 올리기 전) */
function lensPass() {
  LN.ok = false; const w = V.w, dt = V.fd, show = lensAim(), D = clamp(Math.min(W, H) * 0.36, 112, 184), r = D / 2, ls = D / clamp(w.bite * 3.3, 130, 205), want = show && cam.s < ls * 0.8 ? 1 : 0;
  LN.a += (want - LN.a) * (1 - Math.exp(-dt * (want ? 16 : 9))); if (LN.a < 0.02) { LN.a = 0; LN.on = false; return; }
  if (!LN.on) { LN.on = true; LN.x = LN.tx; LN.y = LN.ty; LN.sx = 0; } else if (show) { const e = 1 - Math.exp(-dt * 22); LN.x += (LN.tx - LN.x) * e; LN.y += (LN.ty - LN.y) * e; }
  const q = rot(LN.x, LN.y), k0 = cam.x, k1 = cam.y, k2 = cam.s, [px, py] = scr(LN.x, LN.y); cam.x = q[0]; cam.y = q[1]; cam.s = ls;
  let ok = false; try {
    if ((ok = G.lensBegin(cam, D, { t: V.t, eat: w.moon.eaten() }))) {
      for (const u of w.units) if (!u.gone) unit(u, true); drawBoxes(0);
      for (const s of w.shots) if (!s.dead) shellA(s); for (const s of w.shots) if (!s.dead) shellB(s); for (const s of w.shots) if (!s.dead) shellC(s);
      drawBooms(0.45); drawTarget(); drawAim(); drawDanger(); G.lensEnd();
    }
  } finally { cam.x = k0; cam.y = k1; cam.s = k2; } LN.ok = ok; LN.r = r; LN.px = px; LN.py = py;
}
/* 화면에 얹기 */
function lensShow() {
  if (!LN.ok) return; const dt = V.fd, r = LN.r, px = LN.px, py = LN.py;
  const A = V.aim, m = 8, y = Math.max(V.top, W > H ? 56 : 0) + r + m, xl = (V.padL || 0) + r + m, xr = W - r - m; if (A && A.live) { if (A.ang < 78) LN.side = -1; else if (A.ang > 102) LN.side = 1; }      /* 누운 화면: 위 단추 줄 아래, 왼쪽 점수 줄 오른쪽 */
  let x = LN.side < 0 ? xl : xr; if (A && A.on && Math.hypot(A.x - x, A.y - y) < r + 56) x = x === xl ? xr : xl;      /* 손가락 밑이면 반대쪽 */
  LN.sx = LN.sx ? lerp(LN.sx, x, 1 - Math.exp(-dt * 14)) : x; const c = RGB[V.el[V.me].col], dx = px - LN.sx, dy = py - y, L = Math.hypot(dx, dy) || 1;
  if (L > r + 26) { two[0] = LN.sx + dx / L * r; two[1] = y + dy / L * r; two[2] = px - dx / L * 14; two[3] = py - dy / L * 14; G.beam(two, 2, 2.6, c, 0.34 * LN.a, false, true); }      /* 창과 그 자리를 잇는 가는 줄 */
  G.lens(LN.sx, y, r, c, LN.a);
}
/* 나에게 오는 포탄: 떨어질 자리에 줄어드는 고리 */
function drawDanger() {
  V.danger = false; if (V.me < 0) return; const w = V.w, u = w.units[V.me]; if (u.st === 'fly') return; const [bx, by] = w.body(u);
  const in3 = []; for (const s of w.shots) { if (!s.fate || s.dead || s.fate.h === 'gone') continue; if (mine(s.seat) && s.fate.u !== V.me) continue; const left = (s.fate.k - s.k) / HZ; if (left > 1.25 || left < 0) continue; const d = Math.hypot(s.fate.x - bx, s.fate.y - by); if (d > w.bite * 1.1 + 74 * w.K) continue;
    V.danger = true; in3.push([left, s]); }
  in3.sort((a, b) => a[0] - b[0]); in3.slice(0, 3).forEach(([left, s], i) => { const q = clamp(left / 1.25, 0, 1), k = 0.4 + 0.6 * w.K, r = (34 + 74 * q) * k / 60, { x, y } = s.fate, a = i ? 0.6 : 1; G.spr('ring', x, y, 0, r, r, RED, a); G.spr('thin', x, y, 0, r * 0.91, r * 0.91, WHITE, a); G.spr('cross', x, y, cam.r, 0.8 * k, 0.8 * k, WHITE, a * 0.9); G.spr('orb', s.x, s.y, 0, 0.8 * k, 0.8 * k, RED, a); });
}
function reload() { const w = V.w, u = V.me >= 0 ? w.units[V.me] : null; if (!u || u.st === 'fly' || u.gone) return; if (w.vb) return beatArc(w, u); const all = u.rlt || R.RELOAD, rl = clamp((u.rl - w.k - (V.leadK || 0)) / all, 0, 1); if (rl <= 0) return; const [x, y] = w.body(u), r = 84 * w.K, a = Math.atan2(u.y, u.x); arc(x, y, r, a - 1.15, a + 1.15, 13, [0.25, 0.25, 0.45], 0.6); arc(x, y, r, a - 1.15, a - 1.15 + 2.3 * (1 - rl), 15, V.pend && Math.floor(V.t * 10) % 2 ? WHITE : RGB[V.el[u.i].col], 1); }
/* 시험판 — 한꺼번에 쏘기. 달 속에서 고리가 자라 달 겉에 닿으면 박자다(어느 시점에서도 달은 보인다).
   내 대포 둘레의 고리는 다음 박자까지 남은 시간: 조준을 잠갔으면 내 색, 아직이면 흐린 흰색으로 깜빡인다. 발밑의 두 화살은 이번 박자에 폴짝이 남았는지 */
const ringP = []; function ringAt(r, wid, rgb, a) { const n = 64; ringP.length = 0; for (let i = 0; i <= n; i++) { const t = i / n * TAU; ringP.push(Math.cos(t) * r, Math.sin(t) * r); } G.beam(ringP, n + 1, wid, rgb, a, false); }
function beatRing() {
  const w = V.w; if (!w.vb || w.k <= 0 || w.over) return; const nb = w.nextBeat(w.k); if (nb > w.vlast) return; const left = (nb - w.k) / HZ, q = clamp(1 - (nb - w.k) / w.vb, 0, 1), hot = left < 1, r = lerp(R.CORE + 10, 250, q * q);
  ringAt(r, hot ? 9 : 5, hot ? GOLD : lookNow().c1, (0.2 + 0.55 * q) * (hot ? 1 : 0.75)); if (hot) ringAt(r, 3, WHITE, 0.5 * (1 - left));
  if (left < 0.62 && V.beatPre !== nb) { V.beatPre = nb; if (!Snd.S.demo && V.me >= 0) Snd.play('tick1', 0.45, 0.8); }      /* 박자 바로 앞의 작은 '틱' */
}
function beatArc(w, u) {
  if (w.k < 0 || w.over) return; const nb = w.nextBeat(w.k), [x, y] = w.body(u), K = u.bs ? w.K * u.bs : w.K, r = 84 * K, a = Math.atan2(u.y, u.x), c = RGB[V.el[u.i].col];
  const cls = R.CLS[u.cl], rest = !!(cls && cls.plant && u.hb === w.vn);      /* 중포: 이번 박자 사이에 뛰었으면 다음 박자는 쉰다 */
  if (nb <= w.vlast) { const left = (nb - w.k) / HZ, q = clamp(1 - (nb - w.k) / w.vb, 0, 1), has = !!V.lock, hot = left < 0.8; arc(x, y, r, a - 1.15, a + 1.15, 13, [0.25, 0.25, 0.45], 0.6); arc(x, y, r, a - 1.15, a - 1.15 + 2.3 * q, 15, rest ? [0.55, 0.3, 0.4] : hot && has ? GOLD : has ? c : [0.75, 0.75, 0.9], rest ? 0.8 : has ? 1 : 0.45 + 0.45 * Math.abs(Math.sin(V.t * 6))); }
  const can = w.k >= u.hc && u.st === 'idle' && !u.hop, no = V.t - V.hopNo < 0.3, ux = u.x / (Math.hypot(u.x, u.y) || 1), uy = u.y / (Math.hypot(u.x, u.y) || 1), sk = no ? Math.sin(V.t * 70) * 5 : 0;      /* 폴짝: 남았으면 밝게, 썼으면 흐리게 */
  for (const d of [-1, 1]) { const px = u.x + ux * 14 * K - uy * d * (74 * K + sk), py = u.y + uy * 14 * K + ux * d * (74 * K + sk); G.spr('arrow', px, py, Math.atan2(ux * d, -uy * d), 0.95 * K, 0.95 * K, no ? RED : can ? WHITE : [0.5, 0.5, 0.7], no ? 1 : can ? 0.85 : 0.22); }
}
function drawAim() {
  const A = V.aim; if (!A || !(A.live || A.lk)) return; const P = A.pts, step = 15 / cam.s, off = (V.t * 40) % 15 / cam.s, dim = A.live ? (A.ok ? 1 : A.kb ? (Math.floor(V.t * 3.4) % 2 ? 0.5 : 0.16) : 0.4) : 0.45, c = RGB[V.el[V.me].col]; let lx = null, ly = null, acc = -off;
  for (let i = 0; i < P.length; i += 4) { const x = P[i], y = P[i + 1]; if (lx !== null) { acc += Math.hypot(x - lx, y - ly); if (acc >= step) { acc -= step; const t = P[i + 2], al = clamp(1.15 - t / 3.2, 0.3, 1) * dim, r = lerp(10.5, 6, clamp(t / 2.2, 0, 1)) / 19.2 / cam.s; G.spr('pip', x, y, 0, r, r, P[i + 3] ? GOLD : c, al); } } lx = x; ly = y; }
  if (A.end) { const me = V.w.units[V.me], md = me.md, cm = R.CLS[me.cl], q = V.w.bite * [1, 1.4, 1.7][md.big || 0] / 66 * (cm ? cm.dig : 1); G.spr('thin', A.end.x, A.end.y, 0, q, q, WHITE, 0.5 * dim); }      /* 터질 크기 */
  if (A.end && A.end.u < 0) G.spr('cross', A.end.x, A.end.y, cam.r, 0.7 / cam.s, 0.7 / cam.s, WHITE, 0.85 * dim);
}
/* 손가락 자리: 당긴 줄과 힘 */
const two = [0, 0, 0, 0]; function hand() {
  const A = V.aim; if (A && A.live) for (const m of A.marks) { const [x, y] = scr(m.x, m.y); G.text('×' + m.m, clamp(x, 26, W - 26), clamp(y, V.top + 10, H - 60), 21, '#ffb21f', clamp(1.3 - m.t / 4, 0.3, 1)); }
  if (!A || !A.on || !A.drag) return; const c = A.p > 0.98 ? RED : RGB[V.el[V.me].col]; two[0] = A.x0; two[1] = A.y0; two[2] = A.x; two[3] = A.y; G.beam(two, 2, 13, c, 0.8, false); G.spr('dot', A.x0, A.y0, 0, 0.7, 0.7, c, 1); G.spr('thin', A.x, A.y, 0, 0.42, 0.42, [0.4, 0.4, 0.6], 0.6); arc(A.x, A.y, 28, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.03, A.p), 11, c, 1);
}
const NAMEC = COL.map(c => css(mixc(hex(c), WHITE, 0.45)));
const ux = u => { const r = Math.hypot(u.x, u.y) || 1; return [u.x / r, u.y / r]; };
/* 처음 몇 초와 새 달에서: 내 대포가 어느 것인지 큰 화살표로 */
function point(u, n, w) {
  const left = V.meT - V.t; if (left <= 0 || w.over) return; const a = Math.min(1, left * 3), K = w.K * cam.s, h = (160 + 16 * Math.abs(Math.sin(V.t * 5))) * w.K, c = RGB[V.el[u.i].col], b = w.body(u), [bx, by] = scr(b[0], b[1]), [ax, ay] = scr(u.x + n[0] * h, u.y + n[1] * h), q = (V.t * 1.4) % 1;
  G.spr('glow', ax, ay, 0, 0.7, 0.7, c, 0.8 * a); G.spr('arrow', ax, ay, Math.atan2(by - ay, bx - ax), Math.max(1.1, 2.6 * K), Math.max(1.1, 2.6 * K), WHITE, a); G.spr('ring', bx, by, 0, (2.4 - q * 1.2) * K, (2.4 - q * 1.2) * K, c, a * q);
}
function tags() {
  const w = V.w, me = V.me >= 0 ? w.units[V.me] : null, fs = clamp(Math.round(12.5 * Math.min(1.25, cam.s * 1.9)), 10, 15);
  let mx0 = null, my0 = 0; if (me && !me.gone) { const r = Math.hypot(me.x, me.y) || 1, h = me.st === 'fly' ? 122 * w.K : -26 - 8 * w.K; [mx0, my0] = scr(me.x + me.x / r * h, me.y + me.y / r * h); }
  for (const u of w.units) {
    const E = V.el[u.i]; if (E.emT > 0 && !u.gone) { const q = Math.hypot(u.x, u.y) || 1, z = 142 * w.K, [ex, ey] = scr(u.x + u.x / q * z, u.y + u.y / q * z), a = 2.2 - E.emT, k = (a < 0.18 ? a / 0.18 * 1.15 : a < 0.3 ? 1.15 - (a - 0.18) * 1.25 : 1) * Math.min(1, E.emT / 0.2), X = clamp(ex, 28, W - 28), Y = clamp(ey, V.top + 26, H - 28); G.spr('glow', X, Y, 0, 0.62 * k, 0.62 * k, RGB[E.col], 0.9); G.text(E.em, X, Y, 30 * k, '', 1, { st: 'emo' }); }
    if (u.gone) continue; const r = Math.hypot(u.x, u.y) || 1, h = u.st === 'fly' ? 122 * w.K : -26 - 8 * w.K, [x, y] = scr(u.x + u.x / r * h, u.y + u.y / r * h), nm = V.names[u.i] || '', m = mine(u.i), foe = me && me.nem === u.i, tx = clamp(x, 26, W - 26); if (LK.on) { const [bx, by] = scr(u.x, u.y); if (bx < 0 || bx > W || by < V.top - 20 || by > H) continue; }      /* 몸이 화면 밖이면 이름표도 그리지 않는다(가까이 보기에서 가장자리에 이름만 쌓이지 않게) */ let ty = clamp(y, V.top + 4, H - 12), ww = 0; if (!m && mx0 != null && Math.abs(tx - mx0) < fs * 2.6 && Math.abs(ty - my0) < fs * 1.1) ty = my0 + (ty >= my0 ? 1 : -1) * fs * 1.25; if (m) { G.text(V.T('me'), tx, ty, fs * 1.15, '#ffffff', 1, { st: 'name' }); point(u, ux(u), w); } if (!m && nm && !w.calm && !pops.some(p => p.tgt === u.i)) ww = G.text(nm, tx, ty, fs, NAMEC[E.col], 1, { st: 'name' });
    let ix = m ? tx : tx + ww / 2 + 11; if (foe) { const q = 0.36 * (1 + 0.14 * Math.sin(V.t * 8)); G.spr('i_power', ix, ty, 0, q, q, RED, 1); } if (!m && me && me.nw && !w.calm && !w.over && u.st !== 'fly' && (foe ? !V.gotR : u.i === w.kingSeat && !V.gotK)) G.text(V.T('bonus'), tx, clamp(ty + fs * 1.35, V.top + 4, H - 12), fs * 1.05, foe ? '#ff8fe4' : '#ffd23f', 1, { st: 'name' });
  }
}
/* 처음 온 사람에게만: 상자를 한 번 맞힐 때까지 '쏘면 선물' */
function boxTag() {
  const w = V.w, s = V.me >= 0 && w.cfg.seats[V.me]; if (!s || !s.nw || V.gotBox || w.calm) return; for (const b of w.boxes) { const [x, y] = w.boxPos(b), [X, Y] = scr(x, y); if (X > 30 && X < W - 30 && Y > V.top + 30 && Y < H - 60) G.text(V.T('shootBox'), X, Y + 46 * cam.s + 14, 17, '#ffd23f', 1); }
}
/* 달이 깨지기 3초 전: 가운데에 3·2·1 (왜 지금 깨지는지 알 수 있게) */
function fuse() {
  const w = V.w; if (w.calm || w.over || w.cfg.demo || w.cfg.one || w.oi >= R.BREAK.length || w.k < 0) return; const left = (Math.round(R.BREAK[w.oi] * w.dur) + w.ext - w.k) / HZ; if (left > 3 || left <= 0) { V.fuse = 0; return; }
  const n = Math.ceil(left), f = n - left, c0 = scr(0, 0), X = clamp(c0[0], 70, W - 70), Y = clamp(c0[1], V.top + 70, H - 170), c = lookNow().c1; if (V.fuse !== n) { V.fuse = n; Snd.play('tick3', 0.55, 1.3 - n * 0.12); rings.push({ x: 0, y: 0, t: 0, life: 0.6, r0: 40, r1: 330, rgb: c, w: 1 }); }
  G.spr('glow', 0, 0, 0, 3 + (3 - left), 3 + (3 - left), c, 0.5 * (1 - f)); G.text(String(n), X, Y, clamp(H * 0.09, 44, 84) * (1.35 - 0.35 * Math.min(1, f * 5)), '#ffffff', 1 - 0.55 * f); G.text(V.T('soon'), X, Y + clamp(H * 0.09, 44, 84) * 0.98, clamp(H * 0.026, 16, 24), '#ffd23f', 1);
}
function edges() {   /* 화면 밖으로 나간 내 포탄과 상자 */
  const one = (x0, y0, n, rgb, k) => { const [x, y] = scr(x0, y0), m = 30, tp = V.top + 6; if (x > -6 && x < W + 6 && y > tp - 14 && y < H + 6) return; let X = clamp(x, m, W - m), Y = clamp(y, tp + m, H - m); if (LK.on && Y > H - 150 && (X < 84 || X > W - 84)) { if (y >= H) X = X < 84 ? 84 : W - 84; else Y = H - 150; }      /* 아래 두 모서리는 카드 줄과 시점·이모지 단추 자리 — 표시가 그 위에 얹히지 않게 비킨다 */
    const a = Math.atan2(y - Y, x - X); G.spr('ring', X, Y, 0, 0.32, 0.32, rgb, 0.9); G.spr('arrow', X + Math.cos(a) * 27, Y + Math.sin(a) * 27, a, 0.6, 0.6, rgb, 1); G.spr(n, X, Y, 0, k, k, rgb, 1); };
  for (const s of V.w.shots) if (mine(s.seat) && !s.dead && !s.hold && !s.mini) one(s.x, s.y, 'orb', RGB[V.el[V.me].col], 0.8); for (const b of V.w.boxes) { const p = V.w.boxPos(b); one(p[0], p[1], 'gift', GOLD, 0.42); }
  if (!LK.on || V.me < 0) return; const me = V.w.units[V.me], A = V.aim, tg = A && A.live && A.end ? A.end.u : -1;
  for (const u of V.w.units) { if (u.gone) continue; const m = mine(u.i); if (!m && u.i !== me.nem && u.i !== V.w.kingSeat && u.i !== tg) continue; const b = V.w.body(u); one(b[0], b[1], m ? 'dot' : 'pip', m ? WHITE : RGB[V.el[u.i].col], m ? 0.62 : 1.5); }
}
const base0 = () => clamp(Math.min(W, H * 0.7) * 0.125, 34, 74);
function drawPops() {
  const base = clamp(Math.min(W, H * 0.7) * 0.125, 34, 74), put = [], mid = W > H && !(V.bot || V.padR), fixY = p => mid ? clamp(scr(0, 0)[1], V.top + 70, H - 130) - (p.sub ? base * 0.4 : 0) : V.top + Math.min(H * 0.1, 80);
  let ban = 0; if (!mid) for (const p of pops) if (p.fix) ban = Math.max(ban, fixY(p) + base * (p.sub ? 1.3 : 0.7));      /* 세로 화면: 위쪽 큰 글자의 아랫선 — 비켜 서는 글자는 이 위로 올라가지 않는다 */
  /* 같은 자리에 겹쳐 뜬 글자는 먼저 뜬 쪽이 위로 비켜 선다(새 글자가 제자리). 겹치지 않으면 아무것도 바뀌지 않는다 */
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i]; if (p.fix) continue; const u = p.t / (p.l0 || p.life); let x = p.x, y = p.y; if (p.u != null) [x, y] = V.w.body(V.w.units[p.u]); let [X, Y] = scr(x, y); const h = base * p.size, wide = (s, f) => (s ? s.length * (/[^\x00-\xff]/.test(s) ? 1 : 0.6) * h * f / 2 + 10 : 0), hw = Math.min(W / 2, Math.max(W * 0.13, wide(p.str, 1), wide(p.tag, 0.58), wide(p.who, 0.42))), tw = Math.max(wide(p.str, 1), wide(p.tag, 0.58), wide(p.who, 0.42)), a = h * (p.tag ? 1.2 : 0.56), b = h * (p.who ? 1.12 : 0.56), lo = V.top + h * 0.7 + 6;
    X = clamp(X, hw, W - hw); Y = clamp(Y - cam.s * 84 - u * (p.up || 22), lo, H - 60); if (p.lite) { p.lift = 0; p.X = X; p.Y = Y; continue; } let need = 0;
    for (let g = 0; g < 4; g++) { const q = put.find(q => Math.abs(q.X - X) < q.tw + tw - 8 && Y - need + b > q.top && Y - need - a < q.bot); if (!q) break; need = Y + b - q.top + 3; }
    const room = Math.max(0, Y - Math.max(lo, ban ? ban + a : 0)); if (need > room + 0.5) { p.l0 = p.l0 || p.life; p.life = Math.min(p.life, p.t + 0.14); }      /* 위에 자리가 없으면 가장 먼저 뜬 글자가 물러난다 */
    need = Math.min(need, room); p.lift = p.lift == null ? (p.t < 0.05 ? need : 0) : p.lift + (need - p.lift) * Math.min(1, V.fd * 12); put.push({ X, tw, top: Y - need - a, bot: Y - need + b }); p.X = X; p.Y = Y - p.lift;
  }
  for (const p of pops) {
    const u = p.t / p.life; let k = outBack(p.t / 0.17), al = u > 0.86 ? 1 - (u - 0.86) / 0.14 : 1; if (p.fix) { const f = Math.min(1, W * 0.86 / (base * 1.15 * Math.max(3, p.str.length * (/[^\x00-\xff]/.test(p.str) ? 1 : 0.62)))); if (u > 0.86) k *= 1 + (u - 0.86) * 2; const Y = fixY(p); G.text(p.str, W / 2, Y, base * 1.15 * f * k, p.css, al); if (p.sub && p.t > 0.14) G.text(p.sub, W / 2, Y + base * 1.02, base * 0.44, p.css, al * Math.min(1, (p.t - 0.14) * 6)); continue; }
    const X = p.X, Y = p.Y, h = base * p.size, tw = G.text(p.str, X, Y, h * k, p.css, al); if (p.icon) G.spr(p.icon, X - tw / 2 - h * 0.35, Y, 0, h / 52 * k, h / 52 * k, hex(p.css), al); if (p.tag) G.text(p.tag, X, Y - h * 0.82, h * 0.58 * outBack((p.t - 0.12) / 0.16), p.tagc || '#ffb21f', al); if (p.who) { const sm = h * 0.42 < 17; G.text(p.who, X, Y + h * (sm ? 0.86 : 0.74), sm ? Math.max(14, h * 0.5) : h * 0.42, p.whoc, al, sm ? { st: 'name' } : null); }
  }
}
/* 가려 둔 채 한 번씩 그려 본다. 처음 그릴 때 드는 준비 시간을 불러오는 동안 치른다 */
function warm() { for (let i = 0; i < 4; i++) { kaboom(0, -300, 0.6, RGB[0], i, true, true); pop('+3', 0, -300, 1, 0.3); tick(0.05); render(); } clearFx(); }
/* ───────────── 느린 기기: 화질 사다리 ─────────────
   느리다고 무조건 해상도를 낮추지 않는다. 절전 모드처럼 초당 30장으로 묶인 기기는 낮춰도 빨라지지 않고 흐려지기만 한다.
   그래서 처음 느려지면 맨 아래 칸으로 잠깐 내려가 보고(1초쯤), 빨라지지 않으면 원래대로 돌려놓는다. 그 뒤로는 그때보다 뚜렷이 더 느려졌을 때 한 번만 다시 본다(가까이 보기처럼 그릴 것이 늘어난 때).
   빨라지는 기기만 한 칸씩 내려가고, 기기 화소비의 절반(1.25 이상) 아래로는 가지 않는다. 다음 판에 한 칸 올려 본다(한 번만) */
const RUNG = [[2.25, 0], [2, 0], [1.75, 0], [1.75, 1], [1.5, 1], [1.25, 1], [1, 1]], Q = { lv: 0, n: 0, sum: 0, skip: 60, can: null, probe: null, pin: false, up: false, slow: 0, base: 0, again: false }; let rungs = null;
function ladder() { const d = window.devicePixelRatio || 1, lo = Math.min(d, Math.max(1.25, d * 0.5)), o = []; for (const [c, l] of RUNG) { const v = Math.max(lo, Math.min(c, d)); if (!o.length || o[o.length - 1][0] !== v || o[o.length - 1][1] !== l) o.push([v, l]); } return o; }
function setRung(i) { rungs = rungs || ladder(); Q.lv = clamp(i, 0, rungs.length - 1); const [c, l] = rungs[Q.lv]; dprCap = c; if (V.low !== !!l) { V.low = !!l; G.setLow(V.low); } fit(); Q.skip = 36; Q.n = 0; Q.sum = 0; }
function pace(real) {
  if (Q.pin) return; if (Q.skip > 0) { Q.skip--; return; }
  if (real > 0.085) { if (++Q.slow < 4) return; real = Math.min(real, 0.25); } else Q.slow = 0;      /* 한 번 멈칫한 것은 세지 않는다. 네 번 잇달아 그러면 정말 느린 기기다 */
  Q.sum += real; if (++Q.n < (Q.probe ? 24 : 48) && Q.sum < 1.6) return; const avg = Q.sum / Q.n; Q.n = 0; Q.sum = 0; rungs = rungs || ladder();
  if (Q.probe) { const p = Q.probe; Q.probe = null; if (avg < p.was * 0.84) { Q.can = true; setRung(Math.min(p.from + 1, rungs.length - 1)); } else { Q.can = false; Q.base = p.was; setRung(p.from); } return; }
  if (Q.can === false) { if (Q.again || avg < Q.base * 1.35) return; Q.again = true; Q.can = null; }
  if (avg <= 0.0245 || Q.lv >= rungs.length - 1) return;
  if (Q.can === null) { Q.probe = { from: Q.lv, was: avg }; setRung(rungs.length - 1); Q.skip = 8; return; }      /* 시험은 짧게: 8장 쉬고 24장 */
  setRung(Q.lv + 1);
}
function paceRest(n) { Q.skip = Math.max(Q.skip, n || 40); Q.n = 0; Q.sum = 0; Q.slow = 0; }
/* 새 판: 지난 판에 내려갔다면 한 칸만 올려 본다. 또 느려지면 다시 내려가고 그 뒤로는 올리지 않는다 */
function paceNew() { if (Q.pin || Q.can !== true || Q.lv <= 0 || Q.up) { paceRest(60); return; } Q.up = true; setRung(Q.lv - 1); Q.skip = 60; }
function lowerRes() { return false; }

/* 시점 단추에 그리는 작은 달: 내가 늘 위. 누가 어디 있는지와, 가까이 볼 때 지금 화면에 들어온 범위(흰 호) */
function radar(c) {
  const g = c.getContext('2d'), n = c.width, w = V.w; g.clearRect(0, 0, n, n); if (!w) return; const me = V.me >= 0 ? w.units[V.me] : null, base = me && !me.gone ? Math.atan2(me.x, -me.y) : cam.r, cx = n / 2, cy = n / 2, R0 = n * 0.27, lk = lookNow();
  g.beginPath(); g.arc(cx, cy, R0, 0, TAU); g.fillStyle = 'rgba(46,30,110,.92)'; g.fill(); g.lineWidth = n * 0.035; g.strokeStyle = css(lk.c1); g.stroke();
  if (LK.on && (cam.s > baseS * 1.12 || Math.abs(LK.off) > 0.06)) { const a = wrap(cam.r - base) - Math.PI / 2, hw = cam.s > baseS * 1.12 ? clamp(Math.atan2(W / 2 / cam.s, LK.rt), 0.3, 1.5) : 0.5; g.beginPath(); g.arc(cx, cy, R0 + n * 0.17, a - hw, a + hw); g.lineWidth = n * 0.05; g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke(); }
  for (const u of w.units) { if (u.gone) continue; const m = mine(u.i), a = Math.atan2(u.x, -u.y) - base, q = R0 + n * 0.085, x = cx + Math.sin(a) * q, y = cy - Math.cos(a) * q; g.beginPath(); g.arc(x, y, n * (m ? 0.075 : 0.058), 0, TAU); g.fillStyle = m ? '#fff' : COL[V.el[u.i].col]; g.fill(); if (u.i === w.kingSeat) { g.lineWidth = n * 0.03; g.strokeStyle = '#ffd23f'; g.stroke(); } }
}

/* ───────────── 글자판·결과에 쓰는 작은 그림 ───────────── */
const SKY = [0.62, 0.88, 1], eyeOf = c => c[0] > 0.8 && c[1] > 0.8 && c[2] > 0.8 ? SKY : mixc(c, WHITE, 0.22);      /* 구운 대포의 눈: 흰 자리는 네온과 뭉치지 않게 옅은 하늘색 */
function face(c, sp, col, ex, cl) {
  if (cl != null && G.labOn) { const g = c.getContext('2d'), w = c.width, k = w / 128, rgb = RGB[(col == null ? sp * 3 + 1 : col) % 12], put = (n, x, y, ro, s) => { const S = G.LSPR[n], im = G.labBake(n, rgb); if (!S || !im) return; g.save(); g.translate(x * k, y * k); g.rotate(ro); g.scale(s * k, s * k); g.drawImage(im, -S.ax / S.k, -S.ay / S.k); g.restore(); }, put0 = (n, x, y, sx, sy) => { const S = G.SPR[n]; g.save(); g.translate(x * k, y * k); g.scale(sx * k / S.k, sy * k / S.k); g.drawImage(G.bake(n, eyeOf(rgb)), -S.ax, -S.ay); g.restore(); };
    g.clearRect(0, 0, w, c.height); g.imageSmoothingQuality = 'high'; const X = 62, Y = 116, f = G.labFace[cl] || [0, -34, 56]; put('barrel' + cl, X, Y - R.PIV, -56 * D2R, 1); put('body' + cl, X, Y, 0, 1); put0('f_' + (ex || 'n'), X + f[0] + 2, Y + f[1] - 1, f[2] / 52 * 0.88, (f[3] || f[2] * 0.6) / 29 * 0.92); return; }
  const g = c.getContext('2d'), w = c.width, k = w / 118, rgb = RGB[(col == null ? sp * 3 + 1 : col) % 12], put = (n, x, y, ro, s) => { const S = G.SPR[n], q = s * k / S.k; g.save(); g.translate(x * k, y * k); g.rotate(ro); g.scale(q, q); g.drawImage(G.bake(n, rgb), -S.ax, -S.ay); g.restore(); }; g.clearRect(0, 0, w, c.height); g.imageSmoothingQuality = 'high'; const X = 57, Y = 104, a = -56 * D2R; put('barrel', X, Y - R.PIV, a, 1); put('hull' + (sp % SHAPES), X, Y, 0, 1); const f = G.FACE_AT[sp % SHAPES]; put('f_' + (ex || 'n'), X + f[0] + 2, Y + f[1] - 1, 0, f[2] / 62);
}
function icon(c, name, rgb) { const g = c.getContext('2d'), s = G.SPR['i_' + name]; g.clearRect(0, 0, c.width, c.height); if (!s) return; g.imageSmoothingQuality = 'high'; g.drawImage(G.bake('i_' + name, rgb || GOLD), 0, 0, c.width, c.height); }
window.KBV = { V, cam, look, EMO, SHAPES, face, icon, attach, resize, mount, repaint, reseat, tick, render, warm, lowerRes, pace, paceRest, paceNew, quality(i) { Q.pin = i != null; if (i != null) setRung(i); }, scr, say, bump, pop, banner, clearFx, COL, RGB, GOLD, rot, kaboom, get size() { return [W, H, DPR]; }, get counts() { return { bits: pn, pops: pops.length, low: V.low, cap: dprCap, lv: Q.lv, can: Q.can }; }, get popsAt() { return pops.filter(p => !p.fix && p.Y != null).map(p => [p.str, Math.round(p.X), Math.round(p.Y), Math.round(base0() * p.size)]); } };
})();
