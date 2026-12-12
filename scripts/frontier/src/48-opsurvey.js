/* 개척지 손놀이 1 — 지층 두드리기. 전역 SZF.opSurvey (+ 손놀이 세 화면이 같이 쓰는 작은 도구함 SZF.opHand).
   단면도 6×8 칸을 두드려 숨은 얼음 맥을 찾는다. 점 1~3개 = 맥까지의 거리 단서(글자 없음). 자동 탐사 단추가 늘 있다.
   규칙(맥 모양·단서·한도·등급)은 SZFO.survey(36)와 SZF.outpostOps.survey(37)가 한다 — 이 화면은 보여 주고 입력만 보낸다.
   · 모든 칸은 진짜 DOM 단추다(부모 touchstart preventDefault 함정 회피). 입자는 이 판 위 캔버스 한 장에 매 프레임 다시 그린다(캐시 없음).
   · 화면 전체는 흔들지 않는다. 튕김은 요소 하나의 scale 이다. 숨은 탭에서는 입자가 멈춘다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui){ return; }
const D = document;
const ui = SZF.ui;
const t = (k, v) => SZF.t(k, v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const art = () => SZF.opArt;
const ic = (n, s) => (art() && art().icon) ? art().icon(n, s) : (SZF.icon ? SZF.icon(n, s) : '');
function el(tag, cls, html){ const e = D.createElement(tag); if(cls) e.className = cls; if(html != null) e.innerHTML = html; return e; }
const rnd = (a, b) => a + Math.random() * (b - a);

if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'op.sv.title':'지층 분석', 'op.sv.auto':'자동 탐사', 'op.sv.miss':'빗나감 {n}', 'op.sv.taps':'두드림 {n}', 'op.sv.found':'맥 발견!',
    'op.sv.g0':'얕은 맥', 'op.sv.g1':'보통 맥', 'op.sv.g2':'좋은 맥', 'op.sv.g3':'큰 맥', 'op.sv.again':'다시 하기', 'op.sv.free':'무료', 'op.sv.done':'끝' },
  en:{ 'op.sv.title':'Survey', 'op.sv.auto':'Auto survey', 'op.sv.miss':'Misses {n}', 'op.sv.taps':'Taps {n}', 'op.sv.found':'Vein found!',
    'op.sv.g0':'Thin vein', 'op.sv.g1':'Fair vein', 'op.sv.g2':'Rich vein', 'op.sv.g3':'Great vein', 'op.sv.again':'Try again', 'op.sv.free':'Free', 'op.sv.done':'Done' }
});

/* ═════════════════════════════ 손놀이 도구함 (49·51 도 쓴다) ═════════════════════════════ */
const SND = {
  opHPing1: [{ f: 1245, d: 0.07, v: 0.5 }, { f: 1661, t: 0.05, d: 0.1, v: 0.3 }],       /* 가까움 — 높고 맑게 */
  opHPing2: [{ f: 784, d: 0.08, v: 0.45 }, { f: 988, t: 0.04, d: 0.06, v: 0.14 }],        /* 보통 */
  opHPing3: [{ f: 294, f2: 232, d: 0.13, ty: 'triangle', v: 0.6 }],                       /* 멀음 — 낮고 탁하게 */
  opHDing:  [{ f: 1319, d: 0.07, v: 0.5 }, { f: 1760, t: 0.05, d: 0.09, v: 0.45 }, { f: 2093, t: 0.1, d: 0.34, v: 0.5 }, { f: 2637, t: 0.12, d: 0.3, v: 0.16 }],
  opHFail:  [{ f: 247, f2: 150, d: 0.22, ty: 'triangle', v: 0.5 }],
  opHWipe:  [{ f: 440, f2: 760, d: 0.08, ty: 'sine', v: 0.1 }],
  opHSnap:  [{ f: 988, d: 0.05, ty: 'square', v: 0.16 }, { f: 1480, t: 0.04, d: 0.2, v: 0.36 }],
  opHPlant: [{ f: 262, f2: 196, d: 0.09, ty: 'triangle', v: 0.7 }, { f: 588, t: 0.05, d: 0.09, v: 0.26 }],
  opHPop:   [{ f: 660, f2: 1180, d: 0.06, ty: 'sine', v: 0.38 }],
  opHSweep: [{ f: 520, f2: 900, d: 0.07, ty: 'sine', v: 0.1 }],
  opHThud:  [{ f: 130, f2: 52, d: 0.15, ty: 'sine', v: 0.85 }, { f: 82, d: 0.09, ty: 'triangle', v: 0.45 }],      /* 빗나감 — 둔탁한 쿵 */
  opHWipe2: [{ f: 1020, f2: 1640, d: 0.06, ty: 'triangle', v: 0.1 }],                                               /* 유리 닦는 끽 소리(번갈아) */
  opHHum:   [{ f: 196, f2: 207, d: 0.26, ty: 'sine', v: 0.34 }, { f: 294, d: 0.26, ty: 'sine', v: 0.18 }, { f: 588, t: 0.02, d: 0.2, ty: 'sine', v: 0.06 }],
  opHPick1: [{ f: 523, d: 0.07, v: 0.4 }, { f: 1046, t: 0.03, d: 0.06, v: 0.16 }],
  opHPick2: [{ f: 587, d: 0.07, v: 0.4 }, { f: 1175, t: 0.03, d: 0.06, v: 0.16 }],
  opHPick3: [{ f: 659, d: 0.07, v: 0.4 }, { f: 1319, t: 0.03, d: 0.06, v: 0.16 }],
  opHPick4: [{ f: 784, d: 0.07, v: 0.4 }, { f: 1568, t: 0.03, d: 0.06, v: 0.16 }],
  opHPick5: [{ f: 880, d: 0.07, v: 0.4 }, { f: 1760, t: 0.03, d: 0.06, v: 0.16 }],
  opHPick6: [{ f: 1046, d: 0.07, v: 0.4 }, { f: 2093, t: 0.03, d: 0.06, v: 0.16 }],
  opHPick7: [{ f: 1175, d: 0.08, v: 0.4 }, { f: 2349, t: 0.03, d: 0.06, v: 0.16 }],
  opHPick8: [{ f: 1319, d: 0.1, v: 0.42 }, { f: 2637, t: 0.03, d: 0.09, v: 0.2 }]
};
const FALL = { opHPing1: 'star2', opHPing2: 'tap', opHPing3: 'deny', opHDing: 'star3', opHFail: 'lose', opHWipe: 'tap', opHSnap: 'coin',
  opHPlant: 'tap', opHPop: 'coin', opHSweep: 'tap', opHThud: 'deny', opHWipe2: 'tap', opHHum: 'tap',
  opHPick1: 'star2', opHPick2: 'star2', opHPick3: 'star2', opHPick4: 'star2', opHPick5: 'star3', opHPick6: 'star3', opHPick7: 'star3', opHPick8: 'star3' };
let registered = false;
function register(){
  if(registered) return true;
  const a = SZF.audio;
  if(a && typeof a.add === 'function'){ try{ a.add(SND); registered = true; }catch(e){ console.error(e); } }
  return registered;
}
register();

const FINGER = '<svg viewBox="0 0 40 56" width="40" height="56" aria-hidden="true"><path d="M15 4.5a5 5 0 0 1 10 0V24l8.2 2.1a6 6 0 0 1 4.3 7.2L34.4 52H16.3L8.5 37.6a4 4 0 0 1 5.9-5.1L15 33z" fill="rgba(255,255,255,.9)" stroke="#1d1b2e" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="rp"></span>';

const H = SZF.opHand = {
  SND,
  sfx(name){
    try{
      const a = SZF.audio;
      if(!a || !a.sfx) return false;
      register();
      return a.sfx(registered ? name : (FALL[name] || name));
    }catch(_){ return false; }
  },
  /* 기존 개척지 소리(opDone · opBal · opHarvest · opOn …) 그대로 */
  /* 오름 음계 — i 번째(0~) 소리. 8번째부터는 같은 높이 */
  pick(i){ return H.sfx('opHPick' + (clamp((i | 0) + 1, 1, 8))); },
  sfxOp(name){ const f = SZF.outpostFx; if(f && f.sfx) return f.sfx(name); return H.sfx('opHPop'); },
  hap(ms){
    if(ui.calm) return;
    try{ if(root.navigator && root.navigator.vibrate) root.navigator.vibrate(ms || 10); }catch(_){}
  },
  el, clamp, rnd, ic,
  deny(why){
    try{ H.sfx('opHFail'); }catch(_){}
    if(why){ try{ ui.toast({ icon: 'lock', text: t('op.why.' + why) }); }catch(_){} }
  },
  /* 튕김 — 요소 하나의 scale. calm 이면 안 움직인다 */
  pop(e, a){
    if(!e || ui.calm || !e.animate) return;
    a = a || 1.15;
    e.animate([{ transform: 'scale(' + a + ')' }, { transform: 'scale(' + (1 - (a - 1) * .5) + ')', offset: .45 }, { transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(.3,1.4,.5,1)' });
  },
  wiggle(e){
    if(!e || ui.calm || !e.animate) return;
    e.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' }], { duration: 300 });
  },
  /* 칸 크기·방향 — 층 본문 크기로 */
  size(L){
    const r = L.body.getBoundingClientRect();
    return { w: r.width || 360, h: r.height || 640, wide: (r.height || 640) < 520 && (r.width || 360) > (r.height || 640) };
  },
  /* 층 뼈대: 하늘 그림 + 팔레트 변수 + 안전영역 패딩이 있는 래퍼 */
  shell(L, id, v, cls){
    const R = el('div', 'szf-hs ' + (cls || ''));
    R.dataset.hs = '1';
    const sky = el('div', 'hs-sky'), veil = el('div', 'hs-veil'), wrap = el('div', 'hs-wrap');
    R.append(sky, veil, wrap);
    try{
      const dd = SZF.data && SZF.data.DEST && SZF.data.DEST[id];
      if(dd && SZF.data.full){
        const sc = SZF.data.scene(dd.scene);
        sky.style.backgroundImage = 'url("' + SZF.data.full(dd.scene) + '"),linear-gradient(160deg,' + sc.a + ',' + sc.b + ')';
      }
    }catch(_){}
    try{
      const p = art() && art().palette ? art().palette(v && v.env ? v.env.pal : 'moon') : { g: '#d6d4da', r: '#bab8c0' };
      R.style.setProperty('--hs-g', p.g); R.style.setProperty('--hs-r', p.r);
    }catch(_){}
    L.body.append(R);
    return { root: R, wrap, sky };
  },
  /* 닫기 단추(44px) */
  xBtn(fn){
    const b = el('button', 'hs-x', ic('close', 22)); b.type = 'button'; b.setAttribute('aria-label', t('op.ui.close'));
    ui.press(b, fn); return b;
  },
  /* 버튼 하나. kind: ''|'gold'|'cy' */
  btn(kind, iconName, label, fn){
    const b = el('button', 'hs-btn ' + (kind || ''), (iconName ? ic(iconName, 22) : '') + (label != null ? '<span class="lb"></span>' : ''));
    b.type = 'button';
    if(label != null) b.querySelector('.lb').textContent = label;
    if(fn) ui.press(b, fn);
    return b;
  },

  /* ───────── 입자 — 손놀이 한 판 위에 캔버스 한 장 ───────── */
  mkFx(host){
    const KIND = {
      spark: { col: ['#ffe9a0', '#ffd86b', '#fff'], s: [1.4, 2.8], life: [.25, .65], g: 260, drag: 1.4, add: true, line: true },
      dust:  { col: ['#e6d6b8', '#cdb994'], s: [2.5, 5], life: [.45, .9], g: -10, drag: 3.2, a: .55, grow: 1.7 },
      leaf:  { col: ['#7be08a', '#a9f0a0', '#4fc46a'], s: [2.2, 3.8], life: [.7, 1.2], g: 120, drag: 1.8, rot: true },
      drop:  { col: ['#7ce7ff', '#b9f3ff'], s: [1.8, 3], life: [.5, .9], g: 320, drag: .6 },
      glint: { col: ['#fff6c8', '#ffffff'], s: [2, 3.4], life: [.5, .95], g: 0, drag: 2.2, add: true, star: true },
      crys:  { col: ['#9ff0ff', '#e4fbff', '#7ce7ff'], s: [2.4, 4.2], life: [.55, 1.05], g: 150, drag: 1.2, add: true, star: true },
      coin:  { col: ['#ffd86b', '#ffb86b'], s: [2.4, 3.6], life: [.5, .9], g: 380, drag: .5 },
      ring:  { col: ['#ffffff'], s: [4, 4], life: [.5, .5], g: 0, drag: 0, ring: true, add: true }
    };
    const cv = el('canvas', 'hs-fxc');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:8';
    host.appendChild(cv);
    const g = cv.getContext('2d');
    let W = 1, Hh = 1, dpr = 1, raf = 0, last = 0, dead = false, ro = null;
    const P = [];
    const cap = () => (ui.lo ? 40 : 120);
    function resize(){
      dpr = Math.min(2, root.devicePixelRatio || 1);
      W = Math.max(1, Math.round(host.clientWidth)); Hh = Math.max(1, Math.round(host.clientHeight));
      cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr);
      cv.style.width = W + 'px'; cv.style.height = Hh + 'px';
      if(g) g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    if(root.ResizeObserver){ ro = new root.ResizeObserver(resize); ro.observe(host); }
    function ensure(){ if(raf || dead || D.hidden) return; last = performance.now(); raf = requestAnimationFrame(frame); }
    function star(c, r){
      c.beginPath();
      c.moveTo(0, -r * 1.6); c.lineTo(r * .42, -r * .42); c.lineTo(r * 1.6, 0); c.lineTo(r * .42, r * .42);
      c.lineTo(0, r * 1.6); c.lineTo(-r * .42, r * .42); c.lineTo(-r * 1.6, 0); c.lineTo(-r * .42, -r * .42); c.closePath(); c.fill();
    }
    function frame(now){
      raf = 0;
      if(dead) return;
      const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
      for(let i = P.length - 1; i >= 0; i--){
        const p = P[i]; p.life += dt;
        if(p.life >= p.max){ P.splice(i, 1); continue; }
        const K = p.k;
        p.vx -= p.vx * K.drag * dt; p.vy -= p.vy * K.drag * dt; p.vy += K.g * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      }
      g.clearRect(0, 0, W, Hh);
      for(let i = 0; i < P.length; i++){
        const p = P[i], K = p.k, k = p.life / p.max;
        g.globalAlpha = Math.max(0, (K.a == null ? 1 : K.a) * (1 - k * k));
        g.globalCompositeOperation = K.add ? 'lighter' : 'source-over';
        if(K.ring){
          g.strokeStyle = p.col; g.lineWidth = 2.4 * (1 - k) + .4;
          g.beginPath(); g.arc(p.x, p.y, p.s * (.25 + k * .9), 0, 6.283); g.stroke(); continue;
        }
        g.fillStyle = p.col;
        const r = p.s * (K.grow ? (1 + (K.grow - 1) * k) : (1 - k * .35));
        if(K.star){ g.save(); g.translate(p.x, p.y); g.rotate(p.rot * .4); star(g, r); g.restore(); }
        else if(K.rot){ g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.beginPath(); g.ellipse(0, 0, r * 1.5, r * .7, 0, 0, 6.283); g.fill(); g.restore(); }
        else if(K.line){ g.strokeStyle = p.col; g.lineWidth = Math.max(.8, r * .7); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * .04, p.y - p.vy * .04); g.stroke(); }
        else { g.beginPath(); g.arc(p.x, p.y, Math.max(.4, r), 0, 6.283); g.fill(); }
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      if(P.length) raf = requestAnimationFrame(frame); else g.clearRect(0, 0, W, Hh);
    }
    const onVis = () => {
      if(D.hidden){ if(raf){ cancelAnimationFrame(raf); raf = 0; } P.length = 0; g.clearRect(0, 0, W, Hh); }
      else { resize(); ensure(); }
    };
    D.addEventListener('visibilitychange', onVis);
    return {
      burst(x, y, kind, n, o){
        if(dead || ui.calm) return;
        const K = KIND[kind] || KIND.spark; o = o || {};
        n = Math.min(n || 8, 24);
        n = Math.min(n, cap() - P.length);
        for(let i = 0; i < n; i++){
          const a = o.dir != null ? o.dir + rnd(-(o.spread == null ? 1.1 : o.spread), (o.spread == null ? 1.1 : o.spread)) : rnd(0, 6.283);
          const sp = rnd(o.v0 || 40, o.v1 || 130);
          P.push({ x: x + rnd(-(o.jit || 2), (o.jit || 2)), y: y + rnd(-(o.jit || 2), (o.jit || 2)), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0),
            life: 0, max: rnd(K.life[0], K.life[1]) * (o.life || 1), s: rnd(K.s[0], K.s[1]) * (o.size || 1), col: K.col[(Math.random() * K.col.length) | 0], k: K, rot: rnd(0, 6.28), vr: rnd(-6, 6) });
        }
        ensure();
      },
      ring(x, y, col, r1){
        if(dead || ui.calm || P.length >= cap()) return;
        P.push({ x, y, vx: 0, vy: 0, life: 0, max: .55, s: r1 || 26, col: col || '#fff', k: KIND.ring, rot: 0, vr: 0 });
        ensure();
      },
      count: () => P.length,
      resize,
      destroy(){
        dead = true;
        if(raf){ cancelAnimationFrame(raf); raf = 0; }
        if(ro){ try{ ro.disconnect(); }catch(_){} }
        D.removeEventListener('visibilitychange', onVis);
        P.length = 0;
        if(cv.parentNode) cv.parentNode.removeChild(cv);
      }
    };
  },

  /* ───────── 손가락 유령 — 글 없는 시범 ───────── */
  finger(host){
    const f = el('div', 'hs-fg', FINGER); f.hidden = true;
    host.appendChild(f);
    let run = 0; let timers = [];
    const T = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); };
    const place = (x, y, s) => { f.style.transform = 'translate(' + Math.round(x - 20) + 'px,' + Math.round(y - 5) + 'px) scale(' + (s || 1) + ')'; };
    const rp = () => { const r = f.querySelector('.rp'); if(!r) return; r.classList.remove('go'); void r.offsetWidth; r.classList.add('go'); };
    const set = (tr, op) => { f.style.transition = tr; f.style.opacity = op; };
    function stop(){ run++; timers.forEach(clearTimeout); timers = []; f.hidden = true; f.style.opacity = 0; }
    /* get() → {x,y}. 누르는 순간에 onTap(x,y) 를 부른다(물결 모양 시범용) */
    function tap(get, o){
      o = o || {}; stop(); const my = run;
      f.hidden = false;
      const cycle = () => {
        if(my !== run) return;
        const p = get(); if(!p) return;
        if(ui.calm){ set('none', 1); place(p.x, p.y, 1); rp(); return; }
        set('none', 0); place(p.x + 28, p.y + 40, 1);
        T(() => { if(my !== run) return; set('transform .55s cubic-bezier(.25,.9,.3,1),opacity .25s', 1); place(p.x, p.y, 1); }, 40);
        T(() => { if(my !== run) return; set('transform .09s ease-out', 1); place(p.x, p.y, .84); rp(); if(o.onTap) o.onTap(p.x, p.y); }, 720);
        T(() => { if(my !== run) return; set('transform .16s ease-out', 1); place(p.x, p.y, 1); }, 860);
        T(() => { if(my !== run) return; set('opacity .3s', 0); }, 1500);
        T(cycle, 2300 + (o.gap || 0));
      };
      T(cycle, o.delay || 0);
    }
    /* getPts() → [{x,y}…]. 첫 점에서 누르고 점들을 따라 끌다가 뗀다 */
    function drag(getPts, o){
      o = o || {}; stop(); const my = run;
      f.hidden = false;
      const cycle = () => {
        if(my !== run) return;
        const pts = getPts(); if(!pts || pts.length < 2) return;
        const seg = o.seg || 260;
        if(ui.calm){ set('none', 1); const q = pts[pts.length - 1]; place(q.x, q.y, .9); return; }
        set('none', 0); place(pts[0].x + 24, pts[0].y + 36, 1);
        T(() => { if(my !== run) return; set('transform .5s cubic-bezier(.25,.9,.3,1),opacity .25s', 1); place(pts[0].x, pts[0].y, 1); }, 40);
        T(() => { if(my !== run) return; set('transform .09s ease-out', 1); place(pts[0].x, pts[0].y, .86); rp(); if(o.onStart) o.onStart(pts[0]); }, 620);
        let at = 760;
        for(let i = 1; i < pts.length; i++){
          const q = pts[i], ii = i;
          T(() => { if(my !== run) return; set('transform ' + seg + 'ms linear', 1); place(q.x, q.y, .86); if(o.onMove) o.onMove(q, ii); }, at);
          at += seg;
        }
        T(() => { if(my !== run) return; set('transform .16s ease-out', 1); const q = pts[pts.length - 1]; place(q.x, q.y, 1); }, at + 40);
        T(() => { if(my !== run) return; set('opacity .3s', 0); }, at + 560);
        T(cycle, at + 1300 + (o.gap || 0));
      };
      T(cycle, o.delay || 0);
    }
    return { el: f, tap, drag, stop, destroy(){ stop(); if(f.parentNode) f.parentNode.removeChild(f); } };
  }
};

/* ═════════════════════════════ 지층 두드리기 ═════════════════════════════ */
/* 숫자는 22(SZF.outpostData)가 원천 — 여기서 베끼지 않는다(S-F11). 머리줄 보석 3개는 gradeAt[1..3] 에서 켜진다 */
const dataOf = () => SZF.outpostData || {};
const gemAt = () => { const a = (dataOf().SURVEY || {}).gradeAt || [0, 1, 3, 5]; return [a[1], a[2], a[3]]; };
const waterOf = g => { const w = (dataOf().OUT || {}).drillWater || [1.5, 3, 5, 8]; return w[clamp(g | 0, 0, w.length - 1)]; };
const numStr = n => (Math.round(n * 10) / 10).toString();
let live = null;

function open(id, o){
  o = o || {};
  if(live) return live.handle;
  const none = { close(){ return Promise.resolve(); } };
  const ops = SZF.outpostOps, Z = root.SZFO;
  if(!ops || !Z || !ops.survey) return none;
  let v = null;
  try{ v = ops.view(id); }catch(e){ console.error(e); }
  if(!v) return none;
  const r0 = ops.survey.start(id);
  if(!r0 || !r0.ok){ H.deny(r0 && r0.why); return none; }

  const L = ui.screen({ cls: 'szf-hs-layer', onClose: () => closed() });
  const Q = live = { id, L, v, G: null, timers: [], fx: null, fg: null, res: null, last: null, handle: { close(){ L.close(); return L.closed.then(() => {}); } }, ro: null };
  const T = (fn, ms) => { const h = setTimeout(() => { if(live === Q) fn(); }, ms); Q.timers.push(h); return h; };
  const sh = H.shell(L, id, v, 'szf-hs-sv');
  const R = sh.root, wrap = sh.wrap;
  const head = el('header', 'hs-head');
  const gems = el('div', 'hs-gems'); gems.setAttribute('role', 'img'); gems.setAttribute('aria-label', t('op.sv.title'));
  for(let i = 0; i < 3; i++) gems.append(el('i', 'gm', ic('vein', 20)));
  const pips = el('div', 'hs-pips'); pips.setAttribute('role', 'img');
  const tapsB = el('div', 'hs-taps', ic('tap', 20) + '<b class="szf-num"></b>');
  const xb = H.xBtn(() => L.close());
  head.append(gems, pips, tapsB, xb);
  const bw = el('div', 'hs-bw');                       /* 판을 세로 가운데로 */
  const board = el('div', 'hs-board');
  const ov = el('div', 'hs-ov');                       /* 물결 고리 · 스캔 줄 */
  /* 지층 띠 — 판 뒤에 4겹(표토 · 퇴적 · 암반 · 심층). 위 경계는 물결 모양이고 칸 사이 틈으로 이어져 보인다 */
  const strata = el('div', 'hs-st'); strata.setAttribute('aria-hidden', 'true');
  for(let i = 0; i < 4; i++){
    const b = el('i', 's' + i);
    let pts = '0% 100%,';
    for(let k = 0; k <= 10; k++) pts += (k * 10) + '% ' + (i === 0 ? 0 : (1.2 + 1.6 * Math.sin(k * 1.7 + i * 2.3) + .9 * Math.sin(k * 3.1 + i))).toFixed(1) + '%,';
    b.style.clipPath = 'polygon(' + pts + '100% 100%)';
    strata.append(b);
  }
  board.append(strata);
  const cells = [];
  for(let y = 0; y < 8; y++) for(let x = 0; x < 6; x++){
    const b = el('button', 'hs-c'); b.type = 'button'; b.dataset.x = x; b.dataset.y = y; b.dataset.quiet = '';
    b.style.setProperty('--d', (y / 7).toFixed(3));
    b.style.setProperty('--bc', ['rgba(150,100,50,.12)', 'rgba(50,90,150,.12)', 'rgba(90,60,120,.10)'][y % 3]);
    const k = y * 6 + x;
    b.style.setProperty('--sx', (13 + ((k * 37) % 70)) + '%'); b.style.setProperty('--sy', (15 + ((k * 53) % 66)) + '%');
    b.style.setProperty('--sa', ((k * 71) % 160) + 'deg');
    if(y === 0) b.classList.add('top');
    b.innerHTML = '<span class="dots"></span><span class="cr">' + ic('vein', 26) + '</span>';
    ui.press(b, () => tapCell(x, y));
    cells.push(b); board.append(b);
  }
  board.append(ov);
  bw.append(board);
  const foot = el('footer', 'hs-foot');
  const legend = el('div', 'hs-legend');
  [3, 2, 1].forEach(n => {                             /* 멀수록 점 하나 · 어둡게 → 가까울수록 점 셋 · 밝게 */
    legend.append(el('span', 'lg b' + n, '<i></i>'.repeat(4 - n)));
    legend.append(el('span', 'ar', ic('next', 14)));
  });
  legend.append(el('span', 'lg gem', ic('vein', 22)));
  const autoB = H.btn('cy', 'auto', t('op.sv.auto'), () => doAuto());
  autoB.classList.add('hs-auto');
  foot.append(legend, autoB);
  wrap.append(head, bw, foot);
  const res = el('div', 'hs-res'); res.hidden = true;
  R.append(res);
  Q.res = res;
  Q.fx = H.mkFx(board);
  Q.fg = H.finger(board);

  /* ───── 크기 ───── */
  function fit(){
    if(live !== Q) return;
    const s = H.size(L);
    let c;
    /* 누운 폰은 세로가 짧다 — 칸은 44px 아래로 줄일 수 없으니 칸 사이 틈과 판 안쪽 여백을 0·2px 로 줄여 8줄을 한 화면에 넣는다 */
    if(s.wide){ c = clamp(Math.floor((s.h - 8) / 8), 44, 56); Q.pad = 2; Q.gap = 0; }
    else { c = clamp(Math.min(Math.floor((s.w - 24 - 10) / 6), Math.floor((s.h - 52 - 128 - 22) / 8)), 44, 58); Q.pad = 6; Q.gap = 2; }
    R.style.setProperty('--hs-pad', Q.pad + 'px'); R.style.setProperty('--hs-gap', Q.gap + 'px');
    R.style.setProperty('--hs-c', c + 'px');
    R.classList.toggle('wide', s.wide);
    R.classList.toggle('tiny', c < 50);
    Q.c = c;
    if(Q.fx) Q.fx.resize();
  }
  fit();
  if(root.ResizeObserver){ Q.ro = new root.ResizeObserver(fit); Q.ro.observe(L.body); }

  const ctr = (x, y) => { const c = Q.c || 52, pd = Q.pad == null ? 6 : Q.pad, gp = Q.gap == null ? 2 : Q.gap; return { x: pd + x * (c + gp) + c / 2, y: pd + y * (c + gp) + c / 2 }; };   /* 판 안쪽 여백·칸 사이 틈은 fit() 이 정한다 */

  /* ───── 한 판 ───── */
  function begin(r){
    const G = Q.G = { seed: r.seed, limits: r.limits, pre: r.pre, first: !!r.first, cost: r.cost, hits: 0, miss: 0, taps: 0, tapped: {}, over: false, busy: false,
      sv: Z.survey.make(r.seed, { kind: v.env.kind }), result: null };
    G.vein = {}; G.sv.cells.forEach(c => { G.vein[c[0] + ',' + c[1]] = 1; });
    G.need = G.sv.cells.length;
    cells.forEach(b => { b.className = 'hs-c' + (+b.dataset.y === 0 ? ' top' : ''); b.disabled = false; b.querySelector('.dots').innerHTML = ''; b.removeAttribute('aria-label'); });
    ov.innerHTML = '';
    res.hidden = true; res.className = 'hs-res';
    board.classList.remove('over', 'scan');
    autoB.style.visibility = ''; autoB.disabled = false;
    hud(true);
    if(G.pre){                                         /* 미리 터진 칸 — 처음 온 사람이 '이게 맥이구나' 를 본다 */
      const px = G.pre[0], py = G.pre[1];
      G.tapped[px + ',' + py] = 1; G.hits = 1;
      T(() => {
        if(!Q.G || Q.G !== G) return;
        showHit(px, py, true);
        hud();
      }, 420);
    }
    if(G.first){
      let tx = 3, ty = 3;
      if(G.pre){
        const nb = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(d => [G.pre[0] + d[0], G.pre[1] + d[1]])
          .filter(q => q[0] >= 0 && q[0] < 6 && q[1] >= 1 && q[1] < 8 && !G.vein[q[0] + ',' + q[1]]);
        if(nb.length) { tx = nb[0][0]; ty = nb[0][1]; }
      }
      Q.fg.tap(() => { const q = ctr(tx, ty); return q; }, { delay: 1500, gap: 600, onTap(){ ghostClue(tx, ty); } });
    } else Q.fg.stop();
  }

  function hud(first){
    const G = Q.G; if(!G) return;
    /* 보석 3개 — 맞힌 칸 수가 문턱을 넘을 때 켜진다 */
    [].forEach.call(gems.children, (g, i) => {
      const on = G.hits >= gemAt()[i];
      if(on && !g.classList.contains('on') && !first){ H.pop(g, 1.35); }
      g.classList.toggle('on', on);
    });
    /* 빗나감 점 */
    const mx = G.limits.miss;
    if(pips.children.length !== mx){ pips.innerHTML = ''; for(let i = 0; i < mx; i++) pips.append(el('i', 'pp')); }
    [].forEach.call(pips.children, (p, i) => {
      const used = i < G.miss;
      if(used && !p.classList.contains('used') && !first) H.pop(p, 1.5);
      p.classList.toggle('used', used);
    });
    pips.setAttribute('aria-label', t('op.sv.miss', { n: mx - G.miss }));
    const left = G.limits.taps - G.taps;
    tapsB.querySelector('b').textContent = String(left);
    tapsB.classList.toggle('low', left <= 2);
    tapsB.setAttribute('aria-label', t('op.sv.taps', { n: left }));
  }

  /* 손가락 유령이 누른 칸에 단서 점을 잠깐 보여 준다(저장 없음) */
  function ghostClue(x, y){
    const G = Q.G; if(!G || G.over) return;
    const p = Z.survey.ping(G.sv, x, y); if(p.hit) return;
    const c = ctr(x, y);
    const gh = el('div', 'hs-gc b' + p.bucket, '<i></i>'.repeat(4 - p.bucket));
    gh.style.left = c.x + 'px'; gh.style.top = c.y + 'px'; gh.style.width = gh.style.height = Q.c + 'px'; gh.style.marginLeft = gh.style.marginTop = (-Q.c / 2) + 'px';
    ov.append(gh); ripple(x, y, p.bucket);
    setTimeout(() => gh.remove(), 1250);
  }
  /* 새로 맞힌 칸에서 이웃 맥 칸으로 빛이 달린다 */
  function link(x, y){
    if(ui.calm) return;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(d => {
      const nx = x + d[0], ny = y + d[1], nb = cells[ny * 6 + nx];
      if(nx < 0 || nx > 5 || ny < 0 || ny > 7 || !nb || !(nb.classList.contains('hit') || nb.classList.contains('rev'))) return;
      const a = ctr(nx, ny), b = ctr(x, y), len = Math.hypot(b.x - a.x, b.y - a.y);
      const bar = el('i', 'hs-lk'); bar.style.left = a.x + 'px'; bar.style.top = a.y + 'px'; bar.style.width = len + 'px';
      bar.style.transform = 'rotate(' + Math.atan2(b.y - a.y, b.x - a.x) + 'rad)';
      ov.append(bar);
      if(bar.animate){
        const an = bar.animate([{ clipPath: 'inset(0 100% 0 0)', opacity: 1 }, { clipPath: 'inset(0 0 0 0)', opacity: 1, offset: .5 }, { clipPath: 'inset(0 0 0 0)', opacity: 0 }], { duration: 520, easing: 'ease-out' });
        an.onfinish = () => bar.remove();
      } else setTimeout(() => bar.remove(), 60);
    });
  }

  function showHit(x, y, pre){
    const b = cells[y * 6 + x]; if(!b) return;
    b.classList.add('hit'); b.classList.remove('m'); b.disabled = true;
    H.pop(b, 1.22);
    const c = ctr(x, y);
    Q.fx.burst(c.x, c.y, 'crys', 14, { v0: 50, v1: 170, up: 30 });
    Q.fx.burst(c.x, c.y, 'glint', 5, { v0: 10, v1: 60 });
    Q.fx.ring(c.x, c.y, '#9ff0ff', Q.c * .9);
    link(x, y);
    H.sfx('opHDing'); H.hap(pre ? 12 : 18);
  }

  function ripple(x, y, bucket){
    const c = ctr(x, y), cc = Q.c;
    const rg = el('i', 'hs-rg b' + bucket);
    rg.style.left = c.x + 'px'; rg.style.top = c.y + 'px';
    const R2 = bucket === 1 ? cc * 1.35 : bucket === 2 ? cc * 2.4 : cc * 3.6;
    rg.style.width = rg.style.height = (R2 * 2) + 'px';
    rg.style.marginLeft = rg.style.marginTop = (-R2) + 'px';
    ov.append(rg);
    if(rg.animate && !ui.calm){
      const a = rg.animate([{ transform: 'scale(.12)', opacity: .95 }, { transform: 'scale(1)', opacity: 0 }], { duration: bucket === 1 ? 520 : bucket === 2 ? 720 : 900, easing: 'cubic-bezier(.2,.7,.3,1)' });
      a.onfinish = () => rg.remove();
    } else setTimeout(() => rg.remove(), 60);
  }

  function tapCell(x, y){
    const G = Q.G;
    if(!G || G.over || G.busy) return;
    const k = x + ',' + y;
    if(G.tapped[k]) return;
    Q.fg.stop();
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    const p = Z.survey.ping(G.sv, x, y);
    G.tapped[k] = 1; G.taps++;
    const b = cells[y * 6 + x];
    if(p.hit){
      G.hits++;
      showHit(x, y, false);
    } else {
      G.miss++;
      b.classList.add('m', 'b' + p.bucket); b.disabled = true;
      const nd = 4 - p.bucket;                         /* 가까울수록 점이 많고 밝다 */
      b.querySelector('.dots').innerHTML = '<i></i>'.repeat(nd);
      b.setAttribute('aria-label', String(nd));
      if(b.animate && !ui.calm) b.animate([{ transform: 'scale(.86) translateY(2px)' }, { transform: 'scale(1.03)', offset: .5 }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
      ripple(x, y, p.bucket);
      const c = ctr(x, y);
      Q.fx.burst(c.x, c.y + 6, 'dust', 6, { v0: 14, v1: 60, dir: -1.57, spread: 1.4 });
      H.sfx('opHThud');                                /* 둔탁한 쿵 + 거리 소리 */
      T(() => H.sfx(p.bucket === 1 ? 'opHPing1' : p.bucket === 2 ? 'opHPing2' : 'opHPing3'), 75);
      H.hap(p.bucket === 1 ? 12 : 6);
    }
    hud();
    if(G.hits >= G.need || G.miss >= G.limits.miss || G.taps >= G.limits.taps) endGame(false);
  }

  /* ───── 끝 ───── */
  function endGame(auto){
    const G = Q.G;
    if(!G || G.over) return;
    G.over = true; G.auto = !!auto;
    Q.fg.stop();
    cells.forEach(b => { b.disabled = true; });
    autoB.style.visibility = 'hidden';
    let d = null;
    try{ d = ops.survey.done(id, { hits: auto ? 1 : G.hits, auto: !!auto }); }catch(e){ console.error(e); }
    G.result = d && d.ok ? d : null;
    if(!G.result) H.deny(d && d.why);                 /* 저장이 받아 주지 않았다 — 결과를 꾸며 보여 주지 않는다 */
    Q.last = G.result;
    /* 맥 모양을 한 칸씩 빛이 달리며 드러낸다. 찾았으면 오르는 음계, 못 찾았으면 조용히(공정함: 어디 있었는지 보여 준다) */
    const won = G.hits >= 1 || !!auto;
    const order = G.sv.cells.slice().sort((a, b) => (a[0] + a[1] * 1.3) - (b[0] + b[1] * 1.3));
    let delay = 260, n = 0;
    order.forEach(cc => {
      const k = cc[0] + ',' + cc[1];
      const b = cells[cc[1] * 6 + cc[0]];
      const was = G.tapped[k] && b.classList.contains('hit');
      const i = n++;
      T(() => {
        const c = ctr(cc[0], cc[1]);
        if(!was){ b.classList.add('rev'); b.classList.remove('m'); }
        if(!ui.calm && b.animate) b.animate([{ filter: 'brightness(2.2)', transform: 'scale(1.16)' }, { filter: 'brightness(1)', transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
        Q.fx.burst(c.x, c.y, 'glint', 3, { v0: 10, v1: 50 });
        if(won) H.pick(i); else if(i === 0) H.sfx('opHPing2');
      }, delay);
      delay += won ? 110 : 80;
    });
    board.classList.add('over');
    T(() => showResult(G), Math.min(delay + 520, 1700));
  }

  function showResult(G){
    const d = G.result;
    const ok = !!d;
    const g = ok ? (d.g | 0) : 0;
    const vg = ok ? Math.max(g, d.vg | 0) : g;
    res.innerHTML = '';
    res.className = 'hs-res g' + g + (ok ? '' : ' nil');
    const card = el('div', 'hs-card');
    const crow = el('div', 'hs-crow');
    for(let i = 0; i < 3; i++) crow.append(el('i', 'gm', ic('vein', 34)));
    const nm = el('div', 'hs-rnm'); nm.textContent = ok ? t('op.sv.g' + g) : '';
    const wr = el('div', 'hs-wr', ok ? (ic('water', 26) + '<b class="szf-num">+' + numStr(waterOf(vg)) + '</b><u>/h</u>' + (d.improved && !G.auto ? '<s>' + ic('up', 18) + '</s>' : '')) : '');
    const row = el('div', 'hs-rrow');
    let again = null;
    if(ok) try{
      const cost = Z.survey.cost(ops.view(id).base);
      const v2 = ops.view(id);
      again = H.btn('', 'retry', null, () => doAgain());
      again.classList.add('hs-again');
      again.setAttribute('aria-label', t('op.sv.again'));
      const chip = el('span', 'hs-cost');
      if(cost.aly > 0){ chip.innerHTML = ic('aly', 16) + '<b class="szf-num">' + cost.aly + '</b>'; if(v2 && v2.res.aly < cost.aly) again.classList.add('no'); }
      else chip.textContent = t('op.sv.free');
      again.append(chip);
    }catch(e){ console.error(e); }
    const okb = H.btn('gold', 'check', t('op.sv.done'), () => L.close());
    okb.classList.add('hs-ok');
    if(again) row.append(again);
    row.append(okb);
    const top = el('div', 'hs-rtop'), mid = el('div', 'hs-rmid');
    top.append(crow, wr); mid.append(nm);
    card.append(top);
    if(ok) card.append(mid);
    card.append(row);
    res.append(card);
    res.hidden = false;
    /* 보석이 하나씩 켜진다 */
    [].forEach.call(crow.children, (gm, i) => {
      if(i < g){
        T(() => { gm.classList.add('on'); H.pop(gm, 1.5); H.pick(i * 2 + 1); H.hap(10); const q = gm.getBoundingClientRect(), rr = board.getBoundingClientRect(); Q.fx.burst(q.left - rr.left + q.width / 2, q.top - rr.top + q.height / 2, 'crys', 8, { v0: 30, v1: 110 }); }, 260 + i * 220);
      }
    });
    if(g >= 1){ T(() => { H.sfxOp('opDone'); }, 260 + g * 220 + 100); }
    if(card.animate && !ui.calm) card.animate([{ transform: 'translateY(26px) scale(.92)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.3,1.3,.5,1)' });
  }

  function doAgain(){
    let r = null;
    try{ r = ops.survey.start(id); }catch(e){ console.error(e); }
    if(!r || !r.ok){ const b = res.querySelector('.hs-again'); H.deny(r && r.why); if(b) H.wiggle(b); return; }
    try{ Q.v = ops.view(id) || Q.v; }catch(_){}
    Q.timers.forEach(clearTimeout); Q.timers = [];
    H.sfx('opHPop');
    begin(r);
  }

  /* ───── 자동 탐사 — 손 없이 맥 등급 1 ───── */
  function doAuto(){
    const G = Q.G;
    if(!G || G.over || G.busy) return;
    G.busy = true;
    Q.fg.stop();
    autoB.disabled = true;
    cells.forEach(b => { b.disabled = true; });
    board.classList.add('scan');
    const sc = el('i', 'hs-scan'); ov.append(sc);
    const dur = ui.calm ? 200 : 2300;
    if(sc.animate && !ui.calm) sc.animate([{ top: '0%' }, { top: '100%' }], { duration: dur, easing: 'ease-in-out', fill: 'forwards' });
    /* 줄이 지나가며 칸마다 짧게 반짝 — 가까운 곳일수록 높은 음 */
    const rows = 8;
    for(let y = 0; y < rows; y++){
      T(() => {
        for(let x = 0; x < 6; x++){
          const b = cells[y * 6 + x];
          b.classList.add('flash');
          setTimeout(() => b.classList.remove('flash'), 260);
        }
        const near = G.sv.cells.some(c => Math.abs(c[1] - y) <= 1);
        H.sfx(near ? 'opHPing1' : 'opHPing3');
      }, (dur / rows) * y * (ui.calm ? 0 : 1));
    }
    T(() => {
      sc.remove();
      board.classList.remove('scan');
      endGame(true);
      /* 자동은 맥 모양 전체를 드러내 보여 준다 — 같은 것을 손으로 찾으면 더 준다 */
      H.hap(14);
    }, dur + 160);
  }

  begin(r0);
  return Q.handle;

  function closed(){
    const q = live; if(!q) return;
    live = null;
    /* 도중에 닫아도 판은 헛돌지 않는다 — 시작 때 이미 시도 1회·합금이 나갔으니, 지금까지 맞힌 만큼으로 기록해 둔다(S-F1) */
    try{
      const G = q.G;
      if(G && !G.over){
        G.over = true;
        const d = ops.survey.done(id, { hits: G.hits, auto: false });
        if(d && d.ok){ G.result = d; q.last = d; }
      }
    }catch(e){ console.error(e); }
    q.timers.forEach(clearTimeout);
    if(q.ro){ try{ q.ro.disconnect(); }catch(_){} }
    try{ q.fg && q.fg.destroy(); }catch(_){}
    try{ q.fx && q.fx.destroy(); }catch(_){}
    try{ if(typeof o.onDone === 'function') o.onDone(q.last || null); }catch(e){ console.error(e); }
  }
}

SZF.opSurvey = { open, isOpen: () => !!live, close(){ if(live) live.L.close(); }, _state: () => live };
if(typeof module !== 'undefined' && module.exports) module.exports = SZF.opSurvey;
})();
