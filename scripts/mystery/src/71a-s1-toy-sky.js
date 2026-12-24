/* 10분 사건부 시즌 1 — 4화 손놀이: rub(아랫장이 기억하는 글씨) · star(별이 꺼지는 순간)
   sfx: pencil = 연필심이 종이를 긁는 짧은 '사각' (0.1초, 문지르는 동안 0.11초 간격으로 거듭)
   sfx: reveal = 숨은 글씨가 떠오를 때의 낮고 맑은 한 음
   sfx: ripple = 너무 일찍 눌렀을 때의 작은 물방울 소리 */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.toy) return;
  var INK = '#14162c';

  function dpr() { return Math.min(window.devicePixelRatio || 1, 2); }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ════ rub ════ */
  /* 손글씨 획(60×100 상자). 이 장면에 필요한 글자만 */
  var GLYPH = {
    '0': { w: 60, d: 'M32 7 C14 7 8 30 9 52 C10 78 17 95 31 94 C47 93 53 72 52 47 C51 22 45 6 28 8' },
    '1': { w: 40, d: 'M10 25 C18 20 27 12 31 6 C29 34 28 66 27 94' },
    '2': { w: 60, d: 'M11 25 C15 7 46 2 50 21 C54 42 28 68 9 92 C25 87 38 91 53 88' },
    '3': { w: 58, d: 'M11 15 C23 2 49 5 48 23 C47 39 34 45 23 48 C40 44 53 55 52 71 C50 92 24 101 8 86' },
    '.': { w: 26, d: 'M11 89 L13 91' },
    ':': { w: 30, d: 'M14 38 L16 40 M12 77 L14 79' }
  };
  function writeText(x, text, cx, cy, h, seed, lw) {
    var r = MYS.rng.mulberry32(seed), sc = h / 100, total = 0, i, g, gap = 9;
    for (i = 0; i < text.length; i++) total += GLYPH[text.charAt(i)].w + gap;
    var px = cx - (total - gap) * sc / 2;
    x.lineCap = 'round'; x.lineJoin = 'round';
    for (i = 0; i < text.length; i++) {
      g = GLYPH[text.charAt(i)];
      x.save(); x.translate(px + g.w * sc / 2, cy + (r() - 0.5) * h * 0.08); x.rotate((r() - 0.5) * 0.09); x.scale(sc, sc); x.transform(1, 0, -0.1, 1, 0, 0); x.translate(-g.w / 2, -50);
      x.lineWidth = lw / sc; x.stroke(new Path2D(g.d)); x.restore();
      px += (g.w + gap) * sc;
    }
    return (total - gap) * sc;
  }

  function paperPath(x, w, h) {
    /* 위는 공책 철에서 뜯긴 자리(들쭉날쭉), 나머지는 곧게 */
    var r = MYS.rng.mulberry32(417), i, n = 26, m = w * 0.025;
    x.beginPath(); x.moveTo(m, h * 0.05);
    for (i = 1; i <= n; i++) x.lineTo(m + (w - m * 2) * i / n, h * 0.02 + r() * h * 0.045 + (i % 7 === 3 ? h * 0.025 : 0));
    x.lineTo(w - m, h - m); x.lineTo(m, h - m); x.closePath();
  }
  function noiseTile(n, seed, pow, max) {
    var c = canvas(n, n), x = c.getContext('2d'), id = x.createImageData(n, n), r = MYS.rng.mulberry32(seed), i;
    for (i = 0; i < n * n; i++) id.data[i * 4 + 3] = Math.pow(r(), pow) * max;
    x.putImageData(id, 0, 0); return c;
  }
  function brushSprite(rad) {
    var c = canvas(rad * 2, rad * 2), x = c.getContext('2d'), r = MYS.rng.mulberry32(91), i, a, d, px, py;
    var soft = x.createRadialGradient(rad, rad, 0, rad, rad, rad);
    soft.addColorStop(0, 'rgba(42,42,58,.36)'); soft.addColorStop(0.7, 'rgba(42,42,58,.22)'); soft.addColorStop(1, 'rgba(42,42,58,0)');
    x.fillStyle = soft; x.fillRect(0, 0, rad * 2, rad * 2);
    x.strokeStyle = '#2a2a3a'; x.lineCap = 'round';
    for (i = 0; i < 120; i++) {   /* 비스듬히 누운 심 자국 */
      a = r() * 6.283; d = Math.sqrt(r()) * rad * 0.9; px = rad + Math.cos(a) * d; py = rad + Math.sin(a) * d;
      x.globalAlpha = 0.14 + r() * 0.4; x.lineWidth = rad * (0.02 + r() * 0.045);
      x.beginPath(); x.moveTo(px - rad * 0.09, py + rad * 0.07); x.lineTo(px + rad * 0.09, py - rad * 0.07); x.stroke();
    }
    return c;
  }

  var PENCIL = '<svg viewBox="0 0 30 156" aria-hidden="true"><path d="M15 155 L5 122 H25 Z" fill="#e2bd85" stroke="#14162c" stroke-width="2" stroke-linejoin="round"/><path d="M15 155 L11.4 143 H18.6 Z" fill="#14162c"/>' +
    '<path d="M5 122 q3.3 5 6.7 0 q3.3 5 6.6 0 q3.3 5 6.7 0 V22 H5 Z" fill="#f2b441" stroke="#14162c" stroke-width="2" stroke-linejoin="round"/><path d="M11.7 123 V22 M18.3 123 V22" stroke="#a8701c" stroke-width="1.4"/><path d="M8 118 V26" stroke="#ffe0a0" stroke-width="1.6"/>' +
    '<rect x="4" y="12" width="22" height="12" fill="#8d8a80" stroke="#14162c" stroke-width="2"/><path d="M5 16h20 M5 20h20" stroke="#4c4a46" stroke-width="1.2"/><path d="M5 12 V8 q0-6 10-6 t10 6 V12 Z" fill="#c5371f" stroke="#14162c" stroke-width="2"/></svg>';

  S.toyArt = S.toyArt || {};
  S.toyArt.rub = ['p_pencil'];
  S.toy('rub', function (api) {
    var g = api.geo(), k = dpr(), mk = api.mk, el = api.el;
    var area = g.H - g.ph - 52, W = Math.round(Math.min(g.W - 28, 440, (area - 30) / 0.84)), H = Math.round(W * 0.84);
    var left = Math.round((g.W - W) / 2), top = Math.round(52 + (area - H) / 2);
    var sheet = mk('div', { class: 'sheet', style: { left: left + 'px', top: top + 'px', width: W + 'px', height: H + 'px' } });
    var cv = canvas(W * k, H * k), x = cv.getContext('2d'); sheet.appendChild(cv); el.appendChild(sheet);
    var cw = cv.width, ch = cv.height;

    /* 종이 바탕 */
    var base = canvas(cw, ch), b = base.getContext('2d');
    b.save(); paperPath(b, cw, ch); b.clip();
    b.fillStyle = '#f1e6ca'; b.fillRect(0, 0, cw, ch);
    var shade = b.createRadialGradient(cw * 0.42, ch * 0.4, cw * 0.1, cw * 0.5, ch * 0.5, cw * 0.75); shade.addColorStop(0, 'rgba(255,250,232,.7)'); shade.addColorStop(1, 'rgba(150,108,54,.3)');
    b.fillStyle = shade; b.fillRect(0, 0, cw, ch);
    b.strokeStyle = 'rgba(70,96,140,.28)'; b.lineWidth = k;
    var i; for (i = ch * 0.19; i < ch * 0.96; i += ch * 0.105) { b.beginPath(); b.moveTo(0, i); b.lineTo(cw, i); b.stroke(); }
    b.strokeStyle = 'rgba(197,55,31,.35)'; b.beginPath(); b.moveTo(cw * 0.085, 0); b.lineTo(cw * 0.085, ch); b.stroke();
    b.fillStyle = b.createPattern(noiseTile(96, 5, 6, 46), 'repeat'); b.fillRect(0, 0, cw, ch);
    b.restore();
    b.strokeStyle = 'rgba(20,22,44,.55)'; b.lineWidth = 1.4 * k; paperPath(b, cw, ch); b.stroke();

    /* 눌린 자국(글씨) */
    var mask = canvas(cw, ch), m = mask.getContext('2d');
    m.strokeStyle = '#000';
    writeText(m, '12.31', cw * 0.47, ch * 0.33, ch * 0.16, 12, cw * 0.017);
    var w2 = writeText(m, '23:32:00', cw * 0.52, ch * 0.63, ch * 0.195, 23, cw * 0.02);
    var box = { x: cw * 0.52 - w2 / 2 - cw * 0.02, y: ch * 0.24, w: w2 + cw * 0.04, h: ch * 0.5 };

    var graph = canvas(cw, ch), gx = graph.getContext('2d');
    var tmp = canvas(cw, ch), t = tmp.getContext('2d');
    var rad = Math.round(cw * 0.085), brush = brushSprite(rad), grain = t.createPattern(noiseTile(128, 8, 3, 150), 'repeat');
    var COLS = 16, ROWS = 8, cells = [], covered = 0, state = 'rub', dirty = true, glow = 0, glowT = 0;

    function dab(px, py) {
      gx.save(); gx.translate(px, py); gx.rotate((dabN++ % 5 - 2) * 0.05); gx.drawImage(brush, -rad, -rad); gx.restore();
      var c, r, cx, cy;
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        if (cells[r * COLS + c]) continue;
        cx = box.x + (c + 0.5) * box.w / COLS; cy = box.y + (r + 0.5) * box.h / ROWS;
        if ((cx - px) * (cx - px) + (cy - py) * (cy - py) < rad * rad * 0.56) { cells[r * COLS + c] = 1; covered++; }
      }
      dirty = true;
    }
    var dabN = 0;
    function stroke(a, z) {
      var d = Math.hypot(z[0] - a[0], z[1] - a[1]), n = Math.max(1, Math.ceil(d / (rad * 0.24))), j;
      for (j = 1; j <= n; j++) dab(a[0] + (z[0] - a[0]) * j / n, a[1] + (z[1] - a[1]) * j / n);
    }
    function paint() {
      t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, cw, ch); t.drawImage(graph, 0, 0);
      /* 종이 결: 흑연이 골에는 덜 묻는다 */
      t.globalCompositeOperation = 'destination-out'; t.fillStyle = grain; t.fillRect(0, 0, cw, ch);
      /* 패인 획 가장자리의 그림자 → 그다음 획 자리를 비운다 */
      t.globalCompositeOperation = 'source-atop'; t.globalAlpha = 0.85; t.drawImage(mask, -1.3 * k, -1.6 * k);
      t.globalCompositeOperation = 'destination-out'; t.globalAlpha = 0.97; t.drawImage(mask, 0, 0); t.globalAlpha = 1;
      t.globalCompositeOperation = 'source-over';
      x.clearRect(0, 0, cw, ch); x.drawImage(base, 0, 0);
      x.save(); paperPath(x, cw, ch); x.clip(); x.globalAlpha = 0.96; x.drawImage(tmp, 0, 0); x.restore();
      if (glow > 0) {
        x.save(); x.globalCompositeOperation = 'lighter'; x.shadowColor = 'rgba(255,190,70,' + glow + ')'; x.shadowBlur = 18 * k; x.globalAlpha = glow * 0.8; x.drawImage(glowC, 0, 0); x.restore();
      }
    }
    var glowC = canvas(cw, ch), gc = glowC.getContext('2d');
    gc.drawImage(mask, 0, 0); gc.globalCompositeOperation = 'source-in'; gc.fillStyle = '#ffd98a'; gc.fillRect(0, 0, cw, ch);

    /* 연필 */
    var pen = mk('i', { class: 'pencil rest' }), art = S.pic('p_pencil', 'pic'); if (art) pen.appendChild(art); else pen.innerHTML = PENCIL; el.appendChild(pen);
    /* 오른손에 쥔 연필: 심 끝이 흑연이 묻는 자리, 몸통은 오른쪽 위로. 그림의 심 끝은 81 중 35 자리 */
    var PH = art ? Math.round(clamp(g.H * 0.22, 150, 196)) : 156, PW = art ? PH * 81 / 440 : 30, TIP = art ? PW * 35 / 81 : 15;
    pen.style.width = PW + 'px'; pen.style.height = PH + 'px'; pen.style.transformOrigin = TIP + 'px ' + (PH - 1) + 'px';
    function pencilAt(px, py, rot) { pen.style.transform = 'translate(' + (px - TIP) + 'px,' + (py - PH + 1) + 'px) rotate(' + rot + 'deg)'; }
    pencilAt(left + W * 0.7, top + H * 0.9, 32);

    var down = false, last = null, lastSfx = 0, moved = false, stopFinger = null, lastX = 0, rot = 30;
    api.hint('연필로 문질러 보세요', 'Rub it with the pencil');
    stopFinger = S.finger(el, [[(left + W * 0.22) / g.W, (top + H * 0.72) / g.H], [(left + W * 0.5) / g.W, (top + H * 0.5) / g.H], [(left + W * 0.55) / g.W, (top + H * 0.75) / g.H], [(left + W * 0.78) / g.W, (top + H * 0.52) / g.H]], { ms: 1400, loop: 6 });
    api.onend(function () { if (stopFinger) stopFinger(); });

    function at(e) {
      var rc = el.getBoundingClientRect(), px = e.clientX - rc.left, py = e.clientY - rc.top;
      if (e.pointerType === 'touch') py -= 46;           /* 손가락이 글씨를 가리지 않게 연필심은 위에 */
      return { ex: px, ey: py, p: [(px - left) * k, (py - top) * k] };
    }
    function move(a) {
      var dx = a.ex - lastX; lastX = a.ex; rot += (clamp(30 + dx * 0.7, 25, 35) - rot) * 0.35; pencilAt(a.ex, a.ey, rot);
    }
    api.on(el, 'pointerdown', function (e) {
      if (state !== 'rub' || e.target.closest('button')) return;
      e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x0) {}
      down = true; moved = true; if (stopFinger) { stopFinger(); stopFinger = null; }
      pen.classList.remove('rest'); var a = at(e); lastX = a.ex; last = a.p; move(a); dab(a.p[0], a.p[1]); api.sfx('pencil'); lastSfx = performance.now();
    });
    api.on(el, 'pointermove', function (e) {
      if (!down || state !== 'rub') return; var a = at(e), now = performance.now(), d = Math.hypot(a.p[0] - last[0], a.p[1] - last[1]);
      move(a); if (d < 1) return; stroke(last, a.p); last = a.p;
      if (now - lastSfx > 110 && d > 3) { lastSfx = now; api.sfx('pencil'); api.vib(3); }
    });
    function up() { down = false; }
    api.on(el, 'pointerup', up); api.on(el, 'pointercancel', up);

    /* 나머지를 스르륵: 사선으로 오가며 저절로 칠한다 */
    var auto = null;
    function finish() {
      if (state !== 'rub') return; state = 'auto'; down = false; api.help(null); if (stopFinger) { stopFinger(); stopFinger = null; }
      var pts = [], n = 10, j;
      for (j = 0; j <= n; j++) pts.push([box.x + box.w * (j / n) + (j % 2 ? rad * 0.7 : -rad * 0.7), j % 2 ? box.y + rad * 0.3 : box.y + box.h - rad * 0.3]);
      auto = { pts: pts, t0: performance.now(), done: 0, ms: api.fast ? 60 : 620 };
      pen.classList.add('gone'); api.unhint(); api.sfx('pencil');
    }
    function revealed() {
      state = 'glow'; glowT = performance.now(); api.sfx('reveal'); api.vib([14, 60, 20]);
      var over = false; function end() { if (over || !api.alive()) return; over = true; api.done(); }
      api.wait(1250).then(function () { if (!api.alive()) return; if (api.fast) return end(); api.hint('눌러서 계속', 'Tap to go on'); api.on(el, 'pointerdown', end); api.on(document, 'keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') end(); }); api.wait(6000).then(end); });
    }
    api.raf(function (now) {
      if (state === 'rub' && covered >= COLS * ROWS * 0.6) finish();
      if (state === 'auto') {
        var u = clamp((now - auto.t0) / auto.ms, 0, 1), f = u * (auto.pts.length - 1);
        while (auto.done < f) {
          var a = auto.done, z = Math.min(f, Math.floor(a) + 1), s = Math.floor(a), p = auto.pts[s], q = auto.pts[Math.min(s + 1, auto.pts.length - 1)];
          stroke([p[0] + (q[0] - p[0]) * (a - s), p[1] + (q[1] - p[1]) * (a - s)], [p[0] + (q[0] - p[0]) * (z - s), p[1] + (q[1] - p[1]) * (z - s)]);
          auto.done = z;
        }
        if (u >= 1) revealed();
      }
      if (state === 'glow') { var v = (now - glowT) / 900; glow = v < 0.22 ? v / 0.22 : Math.max(0.28, 1 - (v - 0.22) * 0.9); dirty = true; }
      if (dirty) { dirty = false; paint(); }
    });
    api.on(document, 'keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(); } });
    api.help(finish);
    MYS.dev.reg('toy.rub.paper', sheet);
    paint();
    if (api.fast) { finish(); }
  });

  /* ════ star ════ */
  S.toyArt.star = ['bg_sky'];

  S.toy('star', function (api) {
    var mk = api.mk, el = api.el, C = api.clock, g = api.geo(), k = dpr();
    /* 화면 시계는 @hold 에 멈춰 있다 → 다시 흐른다. 23:39:00 에 꺼진다 */
    C.setCap(null); C.resume();
    var target = Math.floor(C.now() / 60) * 60 + 60; if (target - C.now() < 6) target += 60;
    var cv = document.createElement('canvas'); el.appendChild(cv);
    var x = cv.getContext('2d'), moonIm = null, back = null, moonC = null;
    var W, H, cx, cy, R, Rm, sx, sy, V;
    var gone = 0, pressed = false, coolT = 0, ended = false;
    api.img('bg_sky').then(function (im) { moonIm = im; if (api.alive() && W) bake(); });

    function layout() {
      g = api.geo(); W = g.W; H = g.H;
      cv.width = Math.round(W * k); cv.height = Math.round(H * k);
      var areaB = H - g.ph - 6, area = areaB - 54;
      R = Math.min(W * 0.475, area / 2 - 2); cx = W / 2; cy = 54 + area / 2 - Math.max(0, (area / 2 - R) * 0.12);
      Rm = R * 0.6; sx = cx - R * 0.48; sy = cy - Rm * 0.12; V = R * 0.0135;
      bake();
    }
    function bake() {
      var r = MYS.rng.mulberry32(2339), i;
      /* 망원경 속 하늘 + 놋쇠 통 */
      back = canvas(W * k, H * k); var b = back.getContext('2d'); b.scale(k, k);
      b.fillStyle = '#0b0c1c'; b.fillRect(0, 0, W, H);
      var sky = b.createRadialGradient(cx + R * 0.25, cy, R * 0.1, cx, cy, R); sky.addColorStop(0, '#1b2242'); sky.addColorStop(0.75, '#10152e'); sky.addColorStop(1, '#070919');
      b.fillStyle = sky; b.beginPath(); b.arc(cx, cy, R, 0, 6.283); b.fill();
      b.save(); b.beginPath(); b.arc(cx, cy, R, 0, 6.283); b.clip();
      for (i = 0; i < 90; i++) {      /* 물감 얼룩 */
        var px = cx + (r() - 0.5) * 2 * R, py = cy + (r() - 0.5) * 2 * R, pr = R * (0.06 + r() * 0.2), gr = b.createRadialGradient(px, py, 0, px, py, pr);
        gr.addColorStop(0, r() < 0.5 ? 'rgba(70,86,140,.07)' : 'rgba(2,3,12,.13)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); b.fillStyle = gr; b.fillRect(px - pr, py - pr, pr * 2, pr * 2);
      }
      for (i = 0; i < 34; i++) {      /* 아주 흐린 잔별 — 주인공 별 둘레는 비운다 */
        var qx = cx + (r() - 0.5) * 2 * R, qy = cy + (r() - 0.5) * 2 * R;
        if (Math.hypot(qx - sx, qy - sy) < R * 0.3) continue;
        b.fillStyle = 'rgba(220,228,255,' + (0.07 + r() * 0.15) + ')'; b.fillRect(qx, qy, 1, 1);
      }
      b.restore();
      /* 통 안쪽 어둠 */
      var vg = b.createRadialGradient(cx, cy, R * 0.72, cx, cy, R); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,3,10,.8)');
      b.fillStyle = vg; b.beginPath(); b.arc(cx, cy, R, 0, 6.283); b.fill();
      function ring(rr, w, col) { b.strokeStyle = col; b.lineWidth = w; b.beginPath(); b.arc(cx, cy, rr, 0, 6.283); b.stroke(); }
      ring(R + 1, 3, '#05060f'); ring(R + 5.5, 6, '#8a6a30'); ring(R + 4, 1.4, '#e8c474'); ring(R + 9.5, 2.4, '#05060f'); ring(R + 16, 1, 'rgba(167,124,55,.35)');
      b.strokeStyle = 'rgba(255,224,150,.55)'; b.lineWidth = 2; b.lineCap = 'round'; b.beginPath(); b.arc(cx, cy, R + 6, -2.5, -1.5); b.stroke();
      /* 달 */
      var d = Math.ceil(Rm * 2 * k) + 4; moonC = canvas(d, d); var mm = moonC.getContext('2d'), mr = Rm * k, o = d / 2;
      mm.save(); mm.beginPath(); mm.arc(o, o, mr, 0, 6.283); mm.clip();
      if (moonIm) { var s = moonIm.naturalWidth / 936; mm.drawImage(moonIm, (639 - 242) * s, (654 - 242) * s, 484 * s, 484 * s, o - mr, o - mr, mr * 2, mr * 2); }
      else {
        var mg = mm.createRadialGradient(o + mr * 0.25, o - mr * 0.1, mr * 0.1, o, o, mr); mg.addColorStop(0, '#fbf3da'); mg.addColorStop(1, '#bfb6a0'); mm.fillStyle = mg; mm.fillRect(0, 0, d, d);
        var q = MYS.rng.mulberry32(8); for (i = 0; i < 46; i++) { mm.fillStyle = 'rgba(92,90,96,' + (0.08 + q() * 0.2) + ')'; mm.beginPath(); mm.arc(o + (q() - 0.5) * 1.7 * mr, o + (q() - 0.5) * 1.7 * mr, mr * (0.03 + q() * q() * 0.22), 0, 6.283); mm.fill(); }
      }
      if (!moonIm) {   /* 그림 속 달은 이미 왼쪽이 그늘진 볼록달이다(art_build.py phase) */
        var dk = mm.createLinearGradient(o - mr, o, o - mr * 0.35, o); dk.addColorStop(0, 'rgba(10,13,32,.93)'); dk.addColorStop(0.45, 'rgba(10,13,32,.6)'); dk.addColorStop(1, 'rgba(10,13,32,0)');
        mm.fillStyle = dk; mm.fillRect(0, 0, d, d);
      }
      mm.restore();
      mm.strokeStyle = 'rgba(150,160,200,.28)'; mm.lineWidth = k; mm.beginPath(); mm.arc(o, o, mr - k / 2, 0, 6.283); mm.stroke();
    }

    function draw(now) {
      if (!back) return;
      x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(back, 0, 0); x.setTransform(k, 0, 0, k, 0, 0);
      var left = target - C.now(), mx = sx + Rm + left * V, t = now / 1000;
      x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 6.283); x.clip();
      var halo = x.createRadialGradient(mx, sy + Rm * 0.12, Rm * 0.98, mx, sy + Rm * 0.12, Rm * 1.24); halo.addColorStop(0, 'rgba(235,230,205,.1)'); halo.addColorStop(1, 'rgba(235,230,205,0)');
      x.fillStyle = halo; x.fillRect(mx - Rm * 1.3, sy - Rm * 1.3, Rm * 2.6, Rm * 2.8);
      x.drawImage(moonC, mx - moonC.width / k / 2, sy + Rm * 0.12 - moonC.height / k / 2, moonC.width / k, moonC.height / k);
      if (!gone) {
        var tw = 0.9 + 0.07 * Math.sin(t * 7.1) + 0.04 * Math.sin(t * 17.3), gr = x.createRadialGradient(sx, sy, 0, sx, sy, 11 * tw);
        gr.addColorStop(0, 'rgba(255,252,235,.95)'); gr.addColorStop(0.2, 'rgba(210,224,255,.42)'); gr.addColorStop(1, 'rgba(180,200,255,0)');
        x.fillStyle = gr; x.beginPath(); x.arc(sx, sy, 11 * tw, 0, 6.283); x.fill();
        x.strokeStyle = 'rgba(232,240,255,' + 0.5 * tw + ')'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(sx - 12 * tw, sy); x.lineTo(sx + 12 * tw, sy); x.moveTo(sx, sy - 12 * tw); x.lineTo(sx, sy + 12 * tw); x.stroke();
        x.fillStyle = '#fffdf2'; x.beginPath(); x.arc(sx, sy, 2.5, 0, 6.283); x.fill();
      }
      x.restore();
    }

    /* 꺼지는 순간: 윗줄 시계 숫자가 넘어가는 바로 그 프레임 */
    function vanish() {
      if (gone) return; gone = performance.now(); draw(gone);
      api.wait(2500).then(function () { if (api.alive() && !pressed) show(null); });
    }
    api.bus('s1:sec', function (p) { if (p.v >= target) vanish(); });

    function show(sec) {
      if (ended) return; ended = true; pressed = true; api.unhint();
      var kids, top = Math.min(cy + R + 30, H - g.ph - 108);
      if (sec == null) kids = [mk('b', { text: api.L('봤으면 됐어요', 'You saw it. Good enough.') })];
      else {
        var v = sec <= 0.25 ? api.L('일초 선생의 눈', "Mr. One-Second's eye") : sec <= 0.45 ? api.L('관측자의 눈', "An observer's eye") : api.L('느긋한 눈. 그래도 봤어요', 'A relaxed eye. Still, you saw');
        var num = mk('b'); num.innerHTML = sec.toFixed(2) + '<small>' + api.L('초', 's') + '</small>';
        kids = [num, mk('span', { text: v })];
      }
      el.appendChild(mk('div', { class: 'result' + (sec == null ? ' soft' : ''), style: { top: top + 'px' } }, kids));
      api.wait(sec == null ? 1100 : 1700).then(function () { if (api.alive()) api.done(); });
    }
    function press(px, py) {
      var now = performance.now();
      if (ended || now < coolT) return;
      if (!gone) {
        coolT = now + 450; api.sfx('ripple');
        var ring = mk('i', { class: 'ring', style: { left: px + 'px', top: py + 'px' } }), w = mk('div', { class: 'wait', style: { left: clamp(px, 74, W - 74) + 'px', top: (py - 44) + 'px' } }, api.L('아직이요', 'Not yet'));
        el.appendChild(ring); el.appendChild(w); setTimeout(function () { ring.remove(); w.remove(); }, 750);
        return;
      }
      api.vib(18); show(Math.max(0.01, (now - gone) / 1000));
    }
    api.on(el, 'pointerdown', function (e) { e.preventDefault(); var rc = el.getBoundingClientRect(); press(e.clientX - rc.left, e.clientY - rc.top); });
    api.on(document, 'keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); press(sx, sy); } });
    api.bus('s1:layout', layout);
    api.raf(draw);
    layout(); draw(performance.now());
    api.hint('별이 꺼지는 순간, 누르세요', 'Tap the instant the star goes out');
    MYS.dev.reg('toy.star.view', cv);
    if (api.fast) { api.wait(100).then(function () { if (api.alive()) api.done(); }); }
  });
  MYS.mods.add('s1.toy.sky');
})();
