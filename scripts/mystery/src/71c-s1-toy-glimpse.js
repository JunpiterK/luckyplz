/* 10분 사건부 시즌 1 — 5화 손놀이 glimpse(덮개 속의 시계). 글자·설명 없음.
   화면 시계와 정각의 시계(진짜 시각)가 서로 어긋나게 넘어간다 — 말로 하지 않고 눈과 귀로만.
   sfx: cloth = 천이 미끄러져 내리는 소리(기존)
   sfx: tickA = 화면(호텔) 시계의 똑 — 낮고 둥근 나무 소리, 0.08초
   sfx: tickB = 정각의 손목시계 딱 — 작고 높고 마른 쇠 소리, 0.05초 */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.toy) return;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  S.toyArt = S.toyArt || {};
  S.toyArt.glimpse = ['bg_slump', 'p_watches'];

  S.toy('glimpse', function (api) {
    var mk = api.mk, el = api.el, C = api.clock, g = api.geo(), k = Math.min(window.devicePixelRatio || 1, 2);
    var W, H, box = {}, p = 0, vp = 0, state = 'drag', down = null, px = 0.5, taps = 0, auto = false, lastReal = null, lastRub = 0, t0 = 0, stopFinger = null;
    var scene = mk('div', { class: 'scene' }), under = document.createElement('canvas'), halo = mk('i', { class: 'halo' }), holder = mk('div', { class: 'w' }), over = document.createElement('canvas'), black = mk('div', { class: 'black' });
    var watch = S.watch(0); holder.appendChild(watch.e);
    scene.appendChild(under); scene.appendChild(halo); scene.appendChild(holder); scene.appendChild(over); el.appendChild(scene); el.appendChild(black);
    var u = under.getContext('2d'), o = over.getContext('2d');
    api.unhint();

    function realNow() { return C.mode() === 'wall' ? C.toReal(C.now()) : C.now(); }

    /* ── 자리 ── 덮개 씌운 작은 유리 진열장 */
    function layout() {
      g = api.geo(); W = g.W; H = g.H;
      [under, over].forEach(function (c) { c.width = Math.round(W * k); c.height = Math.round(H * k); });
      var area = H - g.ph - 52;
      var h = Math.min(area * 0.9, (W - 56) * 1.45, 500), w = Math.min(h * 0.68, W - 56);
      box = { w: w, h: h, x: (W - w) / 2, y: 52 + (area - h) * 0.62 };
      box.floor = box.y + h; box.cx = W / 2;
      var ww = Math.min(w * 0.4, h * 0.3), wh = ww * 1.5;
      box.ww = ww; box.wy = box.y + h * 0.47;      /* 판(다이얼) 가운데 */
      holder.style.width = ww + 'px'; holder.style.left = (box.cx - ww / 2) + 'px'; holder.style.top = (box.wy - wh / 2) + 'px';
      var hr = ww * 1.5; halo.style.left = (box.cx - hr) + 'px'; halo.style.top = (box.wy - hr) + 'px'; halo.style.width = halo.style.height = hr * 2 + 'px';
      scene.style.setProperty('--ox', box.cx + 'px'); scene.style.setProperty('--oy', box.wy + 'px');
      drawUnder(); drawOver();
    }

    function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
    function drawUnder() {
      var x = u, b = box, r = MYS.rng.mulberry32(505), i;
      x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W, H);
      var bg = x.createRadialGradient(b.cx, b.y + b.h * 0.45, b.w * 0.2, b.cx, b.y + b.h * 0.45, Math.max(W, H) * 0.75);
      bg.addColorStop(0, 'rgba(20,22,44,.62)'); bg.addColorStop(1, 'rgba(5,6,15,.93)'); x.fillStyle = bg; x.fillRect(0, 0, W, H);
      /* 바닥 그림자 */
      x.save(); x.translate(b.cx, b.floor + 6); x.scale(1, 0.14); var sh = x.createRadialGradient(0, 0, 0, 0, 0, b.w * 0.85); sh.addColorStop(0, 'rgba(0,0,0,.75)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = sh; x.beginPath(); x.arc(0, 0, b.w * 0.85, 0, 6.283); x.fill(); x.restore();
      /* 나무 틀 */
      var wood = x.createLinearGradient(b.x, 0, b.x + b.w, 0); wood.addColorStop(0, '#2b1a14'); wood.addColorStop(0.2, '#573322'); wood.addColorStop(0.55, '#3d2319'); wood.addColorStop(1, '#20130f');
      x.fillStyle = wood; rr(x, b.x, b.y, b.w, b.h, 10); x.fill(); x.strokeStyle = '#05060f'; x.lineWidth = 3; x.stroke();
      var fr = b.w * 0.07, ix = b.x + fr, iy = b.y + fr, iw = b.w - fr * 2, ih = b.h - fr * 2.6;
      /* 안쪽: 짙은 벨벳 */
      var vel = x.createRadialGradient(b.cx, b.wy, 4, b.cx, b.wy, ih * 0.62); vel.addColorStop(0, '#42294a'); vel.addColorStop(0.55, '#261a38'); vel.addColorStop(1, '#0e0b1c');
      x.fillStyle = vel; x.fillRect(ix, iy, iw, ih); x.strokeStyle = '#05060f'; x.lineWidth = 2; x.strokeRect(ix, iy, iw, ih);
      x.strokeStyle = '#a77c37'; x.lineWidth = 1.6; x.strokeRect(ix + 4, iy + 4, iw - 8, ih - 8);
      /* 걸이 */
      var hy = b.wy - b.ww * 0.78;
      x.strokeStyle = '#c99b4a'; x.lineWidth = 3; x.lineCap = 'round'; x.beginPath(); x.moveTo(b.cx - b.ww * 0.38, hy); x.lineTo(b.cx + b.ww * 0.38, hy); x.stroke();
      x.beginPath(); x.moveTo(b.cx, hy); x.lineTo(b.cx, iy + 6); x.stroke();
      x.strokeStyle = 'rgba(20,22,44,.8)'; x.lineWidth = 1; x.beginPath(); x.moveTo(b.cx - b.ww * 0.38, hy + 2); x.lineTo(b.cx + b.ww * 0.38, hy + 2); x.stroke();
      /* 받침 띠 */
      x.fillStyle = '#a77c37'; rr(x, b.cx - b.w * 0.14, b.floor - fr * 1.25, b.w * 0.28, fr * 0.6, 2); x.fill(); x.strokeStyle = '#05060f'; x.lineWidth = 1.4; x.stroke();
      for (i = 0; i < 60; i++) { x.strokeStyle = 'rgba(' + (r() < 0.5 ? '255,210,160' : '0,0,0') + ',.1)'; x.lineWidth = 0.8; var gx = b.x + r() * b.w, gy = r() < 0.5 ? b.y + r() * fr : b.floor - r() * fr * 1.5; x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx + 8 + r() * 26, gy + r() * 1.5); x.stroke(); }
    }

    /* 유리 반사 + 덮개. p 0 = 반쯤 걸림, 1 = 바닥에 흘러내림 */
    function drawOver() {
      var x = o, b = box, i;
      x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W, H);
      /* 유리 */
      var fr = b.w * 0.07;
      x.save(); x.beginPath(); x.rect(b.x + fr, b.y + fr, b.w - fr * 2, b.h - fr * 2.6); x.clip();
      var gl = x.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h); gl.addColorStop(0.18, 'rgba(210,225,255,0)'); gl.addColorStop(0.3, 'rgba(210,225,255,.13)'); gl.addColorStop(0.36, 'rgba(210,225,255,.02)'); gl.addColorStop(0.42, 'rgba(210,225,255,.07)'); gl.addColorStop(0.46, 'rgba(210,225,255,0)');
      x.fillStyle = gl; x.fillRect(b.x, b.y, b.w, b.h); x.restore();

      var e = p * p * (3 - 2 * p) * 0.35 + p * 0.65;
      var top = lerp(b.y - 12, b.floor - b.h * 0.085, e), hem = lerp(b.y + b.h * 0.605, b.floor + 20, Math.min(1, p * 1.5));
      var spread = lerp(1, 1.2, p), L = b.cx - (b.w / 2 + 12) * spread, R = b.cx + (b.w / 2 + 12) * spread, N = 7, seg = (R - L) / N;
      /* 손이 잡은 쪽이 더 처진다 */
      var sag = Math.sin(clamp(p * 1.25, 0, 1) * Math.PI) * b.h * 0.085, hx = clamp(px, 0.15, 0.85);
      /* 처음엔 진열장 모서리에 걸쳐 어깨가 둥글고, 흘러내리면 울퉁불퉁한 더미가 된다 */
      var heap = p * p;
      function topY(t) {
        var d = (t - hx) * 2.6, sh2 = Math.pow(Math.abs(t * 2 - 1), 6) * 22 * (1 - p);
        var lump = heap * (Math.sin(t * Math.PI) * b.h * 0.075 + Math.abs(Math.sin(t * 8.4 + 0.6)) * 17 + Math.sin(t * 21) * 3);
        return top + sh2 + sag * Math.exp(-d * d) + Math.sin(t * 9 + 1) * 2.2 * (1 + p * 2) - lump;
      }
      function hemY(t) { return hem + Math.sin(t * N * Math.PI * 2 + 1.3) * lerp(9, 3, p) + Math.sin(t * 5.1) * 7 * (1 - p * 0.6); }
      x.save();
      var path = new Path2D();
      for (i = 0; i <= 28; i++) { var t = i / 28, a = L + (R - L) * t; if (!i) path.moveTo(a + 8 * (1 - p), topY(t)); else path.lineTo(a - 8 * (1 - p) * (t * 2 - 1), topY(t)); }
      path.bezierCurveTo(R + 4, lerp(top, hem, 0.35), R - 6, lerp(top, hem, 0.7), R + 7, hemY(1));
      for (i = 40; i >= 0; i--) { var t2 = i / 40; path.lineTo(L - 7 + (R - L + 14) * t2, hemY(t2)); }
      path.bezierCurveTo(L + 6, lerp(top, hem, 0.7), L - 4, lerp(top, hem, 0.35), L + 8 * (1 - p), topY(0));
      path.closePath();
      x.shadowColor = 'rgba(2,3,10,.65)'; x.shadowBlur = 18; x.shadowOffsetY = 8;
      x.fillStyle = '#4a2f5c'; x.fill(path); x.shadowColor = 'transparent';
      x.save(); x.clip(path);
      var base = x.createLinearGradient(0, top, 0, hem); base.addColorStop(0, '#7b5090'); base.addColorStop(0.35, '#5a3870'); base.addColorStop(1, '#2f1d3e');   /* 배경 그림(b-cover)과 같은 보랏빛 벨벳 */
      x.fillStyle = base; x.fillRect(L - 20, top - b.h * 0.16, R - L + 40, hem - top + b.h * 0.16 + 40);
      /* 주름: 골은 먹, 마루는 벨벳의 빛 */
      for (i = 0; i <= N; i++) {
        var fx = L + seg * i + Math.sin(i * 2.7) * seg * 0.18, sway = Math.sin(i * 1.9) * seg * 0.3 * (1 + p);
        x.save();
        var gr = x.createLinearGradient(fx - seg * 0.5, 0, fx + seg * 0.5, 0);
        gr.addColorStop(0, 'rgba(206,160,228,0)'); gr.addColorStop(0.3, 'rgba(206,160,228,.38)'); gr.addColorStop(0.62, 'rgba(14,7,26,.5)'); gr.addColorStop(1, 'rgba(14,7,26,0)');
        x.fillStyle = gr; x.beginPath(); x.moveTo(fx - seg * 0.12, top + sag * 0.4); x.quadraticCurveTo(fx + sway, lerp(top, hem, 0.55), fx - seg * 0.55, hem + 24); x.lineTo(fx + seg * 0.55, hem + 24); x.quadraticCurveTo(fx + sway + seg * 0.14, lerp(top, hem, 0.55), fx + seg * 0.1, top + sag * 0.4); x.fill();
        x.strokeStyle = 'rgba(10,6,20,.42)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(fx + seg * 0.06, lerp(top, hem, 0.18 + (i % 3) * 0.12)); x.quadraticCurveTo(fx + sway + seg * 0.16, lerp(top, hem, 0.6), fx + seg * 0.22, hem + 12); x.stroke();
        x.restore();
      }
      /* 걸쳐진 윗단과, 당겨질 때 생기는 가로 주름 */
      var folds = 1 + Math.round(p * 2);
      for (i = 0; i < folds; i++) {
        var yy = 14 + i * Math.max(12, hem - top - 24) / (folds + 0.6) - heap * 10;
        x.strokeStyle = 'rgba(12,6,24,' + (i ? 0.3 + p * 0.16 : 0.28) + ')'; x.lineWidth = i ? 3 : 2; x.beginPath();
        for (var j = 0; j <= 20; j++) { var t3 = j / 20, yq = topY(t3) + yy + Math.sin(t3 * (7 + i * 3) + i * 2) * (5 + heap * 8); if (!j || (heap > 0.5 && (j + i * 5) % 11 === 0)) x.moveTo(L + (R - L) * t3, yq); else x.lineTo(L + (R - L) * t3, yq); }
        x.stroke();
      }
      var warm = x.createRadialGradient(L, top, 0, L, top, b.w * 1.3); warm.addColorStop(0, 'rgba(242,180,65,.2)'); warm.addColorStop(1, 'rgba(20,22,44,.28)'); x.fillStyle = warm; x.fillRect(L - 20, top - b.h * 0.16, R - L + 40, hem - top + b.h * 0.16 + 40);
      /* 금실 단: 밑단을 따라 도는 줄과 술 */
      function hemLine(dy) { x.beginPath(); for (var q = 0; q <= 40; q++) { var tq = q / 40, xq = L - 7 + (R - L + 14) * tq, yq2 = hemY(tq) + dy; if (!q) x.moveTo(xq, yq2); else x.lineTo(xq, yq2); } }
      x.lineCap = 'butt'; hemLine(-9); x.strokeStyle = '#14101f'; x.lineWidth = 8; x.stroke(); hemLine(-9); x.strokeStyle = '#c4943f'; x.lineWidth = 5; x.stroke();
      x.setLineDash([3, 3]); hemLine(-9); x.strokeStyle = '#f6dc98'; x.lineWidth = 2; x.stroke(); x.setLineDash([]);
      for (i = 0; i <= 46; i++) { var tf = i / 46, xf = L - 7 + (R - L + 14) * tf, yf = hemY(tf) - 6; x.strokeStyle = i % 2 ? '#a77c37' : '#d9ad5a'; x.lineWidth = 2; x.beginPath(); x.moveTo(xf, yf); x.lineTo(xf + Math.sin(i * 1.7) * 1.2, yf + 7); x.stroke(); }
      x.restore();
      x.strokeStyle = '#14162c'; x.lineWidth = 2.2; x.lineJoin = 'round'; x.stroke(path);
      x.restore();
    }

    function unfinger() { if (stopFinger) { stopFinger(); stopFinger = null; } }
    function guide(loop) {
      unfinger(); if (state !== 'drag') return;
      stopFinger = S.finger(el, [[(box.cx + box.w * 0.12) / g.W, (box.y + box.h * 0.26) / g.H], [(box.cx + box.w * 0.12) / g.W, (box.y + box.h * 0.8) / g.H]], { ms: 1500, loop: loop || 3 });
    }
    function fall() {
      if (state !== 'drag') return; state = 'fall'; down = null; unfinger(); el.style.cursor = 'default'; api.sfx('cloth'); api.vib(12);
    }
    /* 윗줄 시계가 한 번만 깜빡 */
    function wink() {
      var h = S.hud && S.hud.clock; if (!h || !h.animate) return;
      h.animate([{ filter: 'brightness(1)', boxShadow: '0 0 0 0 rgba(242,180,65,0)' }, { filter: 'brightness(.15)', offset: 0.18 }, { filter: 'brightness(2)', boxShadow: '0 0 0 3px #f2b441,0 0 30px rgba(242,180,65,.9)', offset: 0.42 }, { filter: 'brightness(1)', boxShadow: '0 0 0 0 rgba(242,180,65,0)' }], { duration: 900 });
    }
    /* 들여다본 시간: 화면이 보이고 멈추지 않은 동안만 센다(전화를 받고 와도 시계를 놓치지 않는다) */
    var seen = 0, step = 0;
    function look(dt) {
      if (api.clock.paused() || document.hidden) return; seen += dt * (S.quick ? 3 : 1);
      if (step === 0 && seen > 3.7) { step = 1; wink(); }
      if (step === 1 && seen > 5.2) { step = 2; black.classList.add('on'); }
      if (step === 2 && seen > 6.45) { step = 3; api.done(); }
    }
    function reveal() {
      state = 'look'; t0 = performance.now(); lastReal = Math.floor(realNow() + 1e-6); over.style.pointerEvents = 'none';
      var sc = clamp(Math.min(W * 0.62 / box.ww, (H - g.ph - 40) * 0.5 / (box.ww * 1.5)), 1.6, 2.7);
      if (!MYS.ui.reduceMotion()) scene.style.transform = 'translate(' + 0 + 'px,' + ((52 + (H - g.ph - 52) * 0.5) - box.wy) + 'px) scale(' + sc + ')';
    }

    api.on(el, 'pointerdown', function (e) {
      if (state !== 'drag') return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) {}
      var rc = el.getBoundingClientRect(); px = (e.clientX - rc.left - box.x) / box.w;
      down = { y: e.clientY, p: p, moved: 0, t: performance.now(), v: 0, ly: e.clientY }; unfinger();
    });
    api.on(el, 'pointermove', function (e) {
      if (!down || state !== 'drag') return;
      var rc = el.getBoundingClientRect(), dy = e.clientY - down.y, now = performance.now();
      px = (e.clientX - rc.left - box.x) / box.w; down.moved = Math.max(down.moved, Math.abs(dy));
      down.v = (e.clientY - down.ly) / Math.max(8, now - down.t); down.ly = e.clientY; down.t = now;
      vp = clamp(down.p + dy / (box.h * 0.82), 0, 1);
      if (Math.abs(down.v) > 0.12 && now - lastRub > 420) { lastRub = now; api.sfx('cloth'); }
      if (vp > 0.56) fall();
    });
    function up() {
      if (!down || state !== 'drag') return; var d = down; down = null;
      if (d.moved < 8) { taps++; vp = clamp(vp + 0.14, 0, 1); api.sfx('cloth'); api.vib(6); if (taps >= 3) fall(); return; }
      if (d.v > 0.6 && vp > 0.18) fall(); else if (vp < 0.56) guide(1);
    }
    api.on(el, 'pointerup', up); api.on(el, 'pointercancel', up);
    api.on(document, 'keydown', function (e) { if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fall(); } });
    api.bus('s1:layout', function () { layout(); });
    /* 화면(호텔) 시계의 똑 */
    api.bus('s1:sec', function () { if (state === 'look') api.sfx('tickA'); });
    api.onend(unfinger);

    layout();                                     /* raf 는 등록하는 자리에서 한 번 바로 돈다 → 자리부터 잡는다 */
    var drawn = -1, prev = performance.now(), born = prev;
    api.raf(function (now) {
      var dt = Math.min(0.05, (now - prev) / 1000); prev = now;
      if (state === 'drag') {
        p += (vp - p) * Math.min(1, dt * 16);       /* 천의 무게: 손보다 살짝 늦게 */
        if (!down && now - born > 14000) fall();    /* 막히지 않는다 */
      } else if (p < 1) {
        vp += dt * 3.4; p = Math.min(1, p + dt * (0.5 + vp * 1.6));
        if (p >= 1) { api.vib(18); }
      }
      if (state === 'fall' && p >= 1) reveal();
      if (state === 'look') look(dt);
      if (Math.abs(p - drawn) > 0.001) { drawn = p; drawOver(); }
      var r = Math.floor(realNow() + 1e-6);
      watch.set(r);
      if (state === 'look' && r !== lastReal) {
        lastReal = r; api.sfx('tickB');
        holder.classList.remove('tock'); halo.classList.remove('hit'); void holder.offsetWidth; holder.classList.add('tock'); halo.classList.add('hit');
      }
    });
    api.wait(500).then(function () { if (api.alive() && state === 'drag' && !down && p < 0.05) guide(2); });
    api.wait(5500).then(function () { if (api.alive() && state === 'drag' && !down) guide(3); });
    MYS.dev.reg('toy.glimpse.cover', over);
    if (api.fast) { api.wait(100).then(function () { if (api.alive()) api.done(); }); }
  });
  MYS.mods.add('s1.toy.glimpse');
})();
