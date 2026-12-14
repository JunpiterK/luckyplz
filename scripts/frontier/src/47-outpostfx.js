/* 개척지 연출 — 입자 · 튕김 · 진동 · 소리. 전역 SZF.outpostFx.
   · 입자는 격자 위 캔버스 한 장에 매 프레임 다시 그린다. 저장하는 상태가 없다(= 오프스크린 캐시가 없어 브라우저가 버려도 잃을 것이 없다).
   · 입자 풀 상한 120(저사양 ui.lo 40). 숨은 탭에서는 멈추고, 돌아오면 입자는 비운 채 이어 간다(밀린 시간이 한꺼번에 터지지 않게).
   · 화면 전체를 흔들지 않는다. 튕김은 요소 하나의 scale 이다.
   · 소리는 기존 오디오 모듈의 SFX 표에 더한다(SZF.audio.add). 아직 add 가 없으면 있는 소리로 대신한다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined'){ return; }
const D = document;

/* ───────── 소리 ───────── */
const SND = {
  opSel:     [{ f: 660, d: 0.05, v: 0.32 }],
  opPlace:   [{ f: 196, f2: 120, d: 0.09, ty: 'triangle', v: 0.8 }, { f: 420, t: 0.025, d: 0.06, ty: 'square', v: 0.16 }],
  opAssist:  [{ f: 880, d: 0.04, ty: 'square', v: 0.16 }, { f: 1175, t: 0.03, d: 0.05, ty: 'square', v: 0.13 }],
  opDone:    [{ f: 523, d: 0.08 }, { f: 784, t: 0.07, d: 0.1 }, { f: 1047, t: 0.14, d: 0.24, v: 0.5 }],
  opLink:    [{ f: 330, f2: 990, d: 0.26, ty: 'sawtooth', v: 0.18 }],
  opOn:      [{ f: 200, f2: 640, d: 0.36, ty: 'triangle', v: 0.45 }, { f: 880, t: 0.22, d: 0.2, v: 0.28 }],
  opUndo:    [{ f: 620, f2: 300, d: 0.15, v: 0.4 }],
  opRemove:  [{ f: 300, f2: 90, d: 0.18, ty: 'sawtooth', v: 0.3 }],
  opHarvest: [{ f: 784, d: 0.06, ty: 'square', v: 0.22 }, { f: 1047, t: 0.06, d: 0.1, ty: 'square', v: 0.22 }, { f: 1568, t: 0.12, d: 0.18, v: 0.28 }],
  opBal:     [{ f: 523, d: 0.1 }, { f: 659, t: 0.09, d: 0.1 }, { f: 784, t: 0.18, d: 0.1 }, { f: 1047, t: 0.27, d: 0.4 }],
  opLift:    [{ f: 440, f2: 620, d: 0.08, v: 0.4 }],
  opWet:     [{ f: 520, f2: 760, d: 0.14, ty: 'sine', v: 0.3 }],
  opLab:     [{ f: 440, d: 0.07, v: 0.3 }, { f: 660, t: 0.07, d: 0.07, v: 0.3 }, { f: 990, t: 0.14, d: 0.07, v: 0.3 }, { f: 1320, t: 0.21, d: 0.22, v: 0.34 }],
  opKit:     [{ f: 190, f2: 120, d: 0.07, ty: 'triangle', v: 0.7 }, { f: 880, t: 0.06, d: 0.06, ty: 'square', v: 0.16 }, { f: 1320, t: 0.11, d: 0.1, v: 0.24 }]
};
/* 소리표에 더하는 길이 아직 없을 때(연결 담당의 audio.add 가 들어오기 전) 쓸 대용 */
const FALL = { opSel: 'tap', opPlace: 'tap', opAssist: 'tap', opDone: 'found', opLink: 'coin', opOn: 'star2', opUndo: 'open', opRemove: 'deny',
  opHarvest: 'coin', opBal: 'star3', opLift: 'open', opWet: 'coin', opLab: 'star2', opKit: 'coin' };
let registered = false;
function register(){
  if(registered) return true;
  const a = SZF.audio;
  if(a && typeof a.add === 'function'){ try{ a.add(SND); registered = true; }catch(e){ console.error(e); } }
  return registered;
}
register();

const ui = SZF.ui;
const calm = () => !!(ui && ui.calm);
const lo = () => !!(ui && ui.lo);

const fx = SZF.outpostFx = {
  names: Object.keys(SND),
  SND,
  sfx(name){
    try{
      const a = SZF.audio;
      if(!a || !a.sfx) return false;
      register();
      return a.sfx(registered ? name : (FALL[name] || name));
    }catch(_){ return false; }
  },
  haptic(ms){
    if(calm()) return;
    try{ if(root.navigator && root.navigator.vibrate) root.navigator.vibrate(ms || 10); }catch(_){}
  },
  /* ───────── 튕김(요소 하나만) ───────── */
  pop(el, amt){
    if(!el || calm() || !el.animate) return;
    const a = amt || 1.15;
    el.animate([{ transform: 'scale(' + a + ')' }, { transform: 'scale(' + (1 - (a - 1) * .5) + ')', offset: .45 }, { transform: 'scale(1)' }],
      { duration: 360, easing: 'cubic-bezier(.3,1.4,.5,1)' });
  },
  drop(el, h){     /* 놓기 — 위에서 툭 떨어져 납작했다가 솟는다(화면 전체는 안 흔든다) */
    if(!el || calm() || !el.animate) return;
    const y = -(h || 24);
    el.animate([
      { transform: 'translateY(' + y + 'px) scale(.92,1.1)', opacity: .35 },
      { transform: 'translateY(0) scale(1.14,.82)', opacity: 1, offset: .5, transformOrigin: '50% 100%' },
      { transform: 'translateY(-3px) scale(.95,1.06)', offset: .74, transformOrigin: '50% 100%' },
      { transform: 'translateY(0) scale(1,1)', transformOrigin: '50% 100%' }
    ], { duration: 460, easing: 'cubic-bezier(.3,.9,.4,1)' });
  },
  squash(el){      /* 완공 — 납작했다가 솟는다 */
    if(!el || calm() || !el.animate) return;
    el.animate([
      { transform: 'scale(1.18,.78)', transformOrigin: '50% 100%' },
      { transform: 'scale(.92,1.14)', transformOrigin: '50% 100%', offset: .38 },
      { transform: 'scale(1.04,.97)', transformOrigin: '50% 100%', offset: .7 },
      { transform: 'scale(1,1)', transformOrigin: '50% 100%' }
    ], { duration: 520, easing: 'ease-out' });
  },
  wiggle(el){
    if(!el || calm() || !el.animate) return;
    el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' }],
      { duration: 300 });
  },
  flash(el, col){
    if(!el || calm() || !el.animate) return;
    el.animate([{ filter: 'brightness(2.1) saturate(1.4)' }, { filter: 'brightness(1)' }], { duration: 420, easing: 'ease-out' });
  },
  /* 용수철: step(dt) 로 목표를 향해 출렁인다(손가락 위에 뜬 유령 · 드론) */
  spring(k, d, x0){
    const s = { x: x0 || 0, v: 0, t: x0 || 0, k: k || 190, d: d || 15 };
    s.set = function(x){ this.x = this.t = x; this.v = 0; };
    s.step = function(dt){
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for(let i = 0; i < n; i++){ const a = this.k * (this.t - this.x) - this.d * this.v; this.v += a * h; this.x += this.v * h; }
      return this.x;
    };
    s.rest = function(){ return Math.abs(this.v) < 0.08 && Math.abs(this.t - this.x) < 0.08; };
    return s;
  }
};

/* ───────── 입자 ───────── */
let host = null, cv = null, g = null, W = 0, H = 0, dpr = 1, ro = null;
const P = [];
const ticks = new Set();
let raf = 0, last = 0;
const cap = () => (lo() ? 40 : 120);
const rnd = (a, b) => a + Math.random() * (b - a);

const KIND = {
  /* col, 크기, 수명(초), 중력, 감쇠, 더하기 합성 */
  spark: { col: ['#ffe9a0', '#ffd86b', '#fff'], s: [1.4, 2.6], life: [.25, .6], g: 260, drag: 1.4, add: true },
  dust:  { col: ['#d9d3e0', '#bdb4c9'], s: [2.5, 5], life: [.45, .9], g: -10, drag: 3.2, a: .5, grow: 1.7 },
  leaf:  { col: ['#7be08a', '#a9f0a0', '#4fc46a'], s: [2.2, 3.6], life: [.7, 1.2], g: 120, drag: 1.8, rot: true },
  drop:  { col: ['#7ce7ff', '#b9f3ff'], s: [1.8, 3], life: [.5, .9], g: 320, drag: .6 },
  gas:   { col: ['#e6efff', '#cfe0ff'], s: [2, 3.4], life: [.35, .6], g: 0, drag: 4, a: .55, grow: 2.4 },
  glint: { col: ['#fff6c8', '#ffffff'], s: [2, 3.2], life: [.5, .9], g: 0, drag: 2.2, add: true, star: true },
  crys:  { col: ['#9ff0ff', '#e4fbff', '#7ce7ff'], s: [2.2, 3.8], life: [.5, 1], g: 140, drag: 1.2, add: true, star: true },
  coin:  { col: ['#ffd86b', '#ffb86b'], s: [2.4, 3.4], life: [.5, .9], g: 380, drag: .5 },
  conf:  { col: ['#6ef0a6', '#7ce7ff', '#ffd86b', '#ff9ac6', '#ffffff'], s: [2.2, 3.6], life: [.8, 1.4], g: 150, drag: 1.1, add: true, star: true },
  ring:  { col: ['#ffffff'], s: [4, 4], life: [.45, .45], g: 0, drag: 0, ring: true, add: true }
};

function resize(){
  if(!host || !cv) return;
  const r = host.getBoundingClientRect();
  dpr = Math.min(2, root.devicePixelRatio || 1);
  W = Math.max(1, Math.round(host.clientWidth || r.width)); H = Math.max(1, Math.round(host.clientHeight || r.height));
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  if(g) g.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fx.mount = function(el){
  fx.unmount();
  host = el;
  cv = D.createElement('canvas');
  cv.className = 'szf-op-fxc';
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:6';
  el.appendChild(cv);
  g = cv.getContext('2d');
  resize();
  if(root.ResizeObserver){ ro = new root.ResizeObserver(resize); ro.observe(el); }
  return fx;
};
fx.unmount = function(){
  if(raf){ cancelAnimationFrame(raf); raf = 0; }
  if(ro){ try{ ro.disconnect(); }catch(_){} ro = null; }
  if(cv && cv.parentNode) cv.parentNode.removeChild(cv);
  host = cv = g = null; P.length = 0; ticks.clear();
};
fx.resize = resize;
fx.size = () => ({ w: W, h: H, n: P.length });
fx.count = () => P.length;
fx.max = cap;

function ensureLoop(){
  if(raf || D.hidden || !host || !g) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}
/* 프레임마다 부르는 함수(드론 · 손가락 유령 용수철). 돌려주는 값이 false 면 스스로 빠진다 */
fx.tick = function(fn){ ticks.add(fn); ensureLoop(); return () => { ticks.delete(fn); }; };
fx.hasTicks = () => ticks.size;

fx.burst = function(x, y, kind, n, o){
  if(!g || calm()) return;
  const K = KIND[kind] || KIND.spark;
  o = o || {};
  n = Math.min(n || 8, 24);
  const room = cap() - P.length;
  if(room <= 0) return;
  n = Math.min(n, room);
  for(let i = 0; i < n; i++){
    const a = (o.dir != null ? o.dir + rnd(-(o.spread == null ? 1.1 : o.spread), (o.spread == null ? 1.1 : o.spread)) : rnd(0, 6.283));
    const sp = rnd(o.v0 || 40, o.v1 || 130);
    P.push({
      x: x + rnd(-(o.jit || 2), (o.jit || 2)), y: y + rnd(-(o.jit || 2), (o.jit || 2)),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0),
      life: 0, max: rnd(K.life[0], K.life[1]) * (o.life || 1), s: rnd(K.s[0], K.s[1]) * (o.size || 1),
      col: K.col[(Math.random() * K.col.length) | 0], k: K,
      rot: rnd(0, 6.28), vr: rnd(-6, 6)
    });
  }
  ensureLoop();
};
fx.ring = function(x, y, col, r1){
  if(!g || calm() || P.length >= cap()) return;
  P.push({ x, y, vx: 0, vy: 0, life: 0, max: .5, s: r1 || 26, col: col || '#ffffff', k: KIND.ring, rot: 0, vr: 0 });
  ensureLoop();
};
/* 반작용 분사 한 줄기(드론 노즐): 분사 방향 반대로 가스 알갱이 */
fx.puff = function(x, y, dx, dy){
  if(!g || calm() || P.length >= cap()) return;
  const m = Math.hypot(dx, dy) || 1;
  P.push({ x, y, vx: dx / m * rnd(50, 90) + rnd(-12, 12), vy: dy / m * rnd(50, 90) + rnd(-12, 12), life: 0, max: rnd(.3, .5), s: rnd(2, 3.2),
    col: '#e6efff', k: KIND.gas, rot: 0, vr: 0 });
  ensureLoop();
};

function step(dt){
  for(let i = P.length - 1; i >= 0; i--){
    const p = P[i];
    p.life += dt;
    if(p.life >= p.max){ P.splice(i, 1); continue; }
    const K = p.k;
    p.vx -= p.vx * K.drag * dt; p.vy -= p.vy * K.drag * dt;
    p.vy += K.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
  }
  ticks.forEach(fn => { let r = true; try{ r = fn(dt); }catch(e){ console.error(e); r = false; } if(r === false) ticks.delete(fn); });
}
function star(c, r){
  c.beginPath();
  c.moveTo(0, -r * 1.6); c.lineTo(r * .42, -r * .42); c.lineTo(r * 1.6, 0); c.lineTo(r * .42, r * .42);
  c.lineTo(0, r * 1.6); c.lineTo(-r * .42, r * .42); c.lineTo(-r * 1.6, 0); c.lineTo(-r * .42, -r * .42); c.closePath(); c.fill();
}
function draw(){
  if(!g) return;
  g.clearRect(0, 0, W, H);
  for(let i = 0; i < P.length; i++){
    const p = P[i], K = p.k, k = p.life / p.max;
    const a = (K.a == null ? 1 : K.a) * (1 - k * k);
    g.globalAlpha = Math.max(0, a);
    g.globalCompositeOperation = K.add ? 'lighter' : 'source-over';
    if(K.ring){
      g.strokeStyle = p.col; g.lineWidth = 2.2 * (1 - k) + .4;
      g.beginPath(); g.arc(p.x, p.y, p.s * (.25 + k * .9), 0, 6.283); g.stroke();
      continue;
    }
    g.fillStyle = p.col;
    const r = p.s * (K.grow ? (1 + (K.grow - 1) * k) : (1 - k * .35));
    if(K.star){ g.save(); g.translate(p.x, p.y); g.rotate(p.rot * .4); star(g, r); g.restore(); }
    else if(K.rot){ g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.beginPath(); g.ellipse(0, 0, r * 1.5, r * .7, 0, 0, 6.283); g.fill(); g.restore(); }
    else if(K === KIND.spark){
      g.strokeStyle = p.col; g.lineWidth = Math.max(.8, r * .7);
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * .04, p.y - p.vy * .04); g.stroke();
    } else { g.beginPath(); g.arc(p.x, p.y, Math.max(.4, r), 0, 6.283); g.fill(); }
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
function frame(now){
  raf = 0;
  const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
  last = now;
  step(dt);
  draw();
  if(P.length || ticks.size) raf = requestAnimationFrame(frame);
  else if(g) g.clearRect(0, 0, W, H);
}
/* 숨은 탭: 멈추고 입자를 비운다. 돌아오면 틱 함수가 있을 때만 다시 돈다 */
D.addEventListener('visibilitychange', () => {
  if(D.hidden){ if(raf){ cancelAnimationFrame(raf); raf = 0; } P.length = 0; if(g) g.clearRect(0, 0, W, H); }
  else if(host){ resize(); ensureLoop(); }
});

if(typeof module !== 'undefined' && module.exports) module.exports = fx;
})();
