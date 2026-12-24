/* 10분 사건부 시즌 1 — 6화 끝 손놀이: overlay(획 하나까지) · pendulum(시계를 쉬게) · stars(가만히 있으면 별) · returns(돌려받기).
   sfx: paper = 얇은 종이를 집는 소리(이미 있음)
   sfx: match = 두 글씨가 딱 맞물리는 '착' 뒤에 맑은 종 화음(1초)
   sfx: tock = 큰 추가 끝에 닿는 낮고 부드러운 '똑'(아주 짧게, 2초 진자라 1초마다)
   sfx: tockfar = 같은 소리를 멀고 작게
   sfx: hold = 추를 손으로 붙잡는 놋쇠의 둔한 '턱'
   sfx: lampout = 등불 하나가 훅 꺼지는 짧은 바람 소리
   sfx: lampon = 등불이 다시 붙는 작은 '화르'
   sfx: hush = 모든 소리가 가라앉는 긴 숨(1.5초)
   sfx: starpop = 별 하나 돋는 아주 작고 높은 유리 소리(여러 번 이어져도 곱게)
   sfx: milky = 은하수가 다 찬 순간의 넓고 조용한 화음(2초)
   sfx: peel = 딱지(도장)가 떨어져 나가는 '착' 소리
   sfx: tally = 숫자가 올라가는 잘게 '틱'(연속)
   sfx: rewindt = 숫자가 0 으로 되감기는 '주르륵'(1초)
   sfx: seal = 봉랍이 뜯기는 '톡' */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.toy) return;
  var el = S.el;
  S.toyArt = S.toyArt || {};
  S.toyArt.stars = ['bg_stars']; S.toyArt.returns = ['p_card'];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function box(api, cls, x, y, w, h) { var e = api.mk('div', { class: cls, style: { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' } }); api.el.appendChild(e); return e; }
  function focusable(api, label) { api.el.setAttribute('tabindex', '0'); api.el.setAttribute('aria-label', label); setTimeout(function () { if (api.alive()) try { api.el.focus({ preventScroll: true }); } catch (e) {} }, 60); api.onend(function () { api.el.removeAttribute('tabindex'); api.el.removeAttribute('aria-label'); }); }
  /* 누르고 끌기: down(x,y) 가 false 를 돌려주면 무시. 좌표는 판 기준 */
  function drag(api, down, move, up) {
    var id = null;
    function xy(e) { var r = api.el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    api.on(api.el, 'pointerdown', function (e) { if (id !== null || (e.target.closest && e.target.closest('button'))) return; var p = xy(e); if (down && down(p[0], p[1]) === false) return; id = e.pointerId; e.preventDefault(); e.stopPropagation(); try { api.el.setPointerCapture(id); } catch (x) {} });
    api.on(api.el, 'pointermove', function (e) { if (e.pointerId !== id) return; var p = xy(e); if (move) move(p[0], p[1]); });
    function end(e) { if (e.pointerId !== id) return; id = null; if (up) up(); }
    api.on(api.el, 'pointerup', end); api.on(api.el, 'pointercancel', end); api.on(api.el, 'lostpointercapture', end);
  }

  /* ── overlay: 얇은 종이를 마지막 장에 겹친다 ── */
  S.toy('overlay', function (api) {
    var G = api.geo(), top = 58, bot = G.H - G.ph - 4, P = S.sheet;
    var w = Math.round(Math.min(G.W - 20, (bot - top) * 0.75, 440)), k = w / 300, h = w * 4 / 3, x0 = (G.W - w) / 2, y0 = top + (bot - top - h) / 2;
    var TH = 184, LY = 134, ty = P.y - LY;             /* 얇은 종이(300×184): 숫자 줄 y=134 → 마지막 장의 y=316 */
    var under = box(api, 'ov-sheet', x0, y0, w, h);
    under.innerHTML = '<svg class="s1p" viewBox="0 0 300 400">' + S.lastPage({ faint: true }) + '<g class="glow">' + S.pen.g(P.NUM, P.x, P.y, P.NH, { color: '#f2b441', sw: 11 }) + '</g></svg>';
    var thin = box(api, 'ov-thin', x0, y0 + ty * k, w, TH * k);
    var h2 = 24, ink = '#232650';
    thin.innerHTML = '<svg class="s1p" viewBox="0 0 300 ' + TH + '">' + S.paperSvg(4, 6, 292, 172, { seed: 57, jag: 5, crumple: 1, fill: '#fbf1d6', alpha: 0.66 }) +
      S.pen.g('23:22:00', 34, 24, h2, { color: ink, sw: 7 }) + '<text x="188" y="45" font-size="20" fill="' + ink + '">' + api.L('불을 끈다', 'lights out') + '</text>' +
      S.pen.g('600', 34, 74, h2, { color: ink, sw: 7 }) + '<text x="' + (42 + S.pen.width('600', h2)) + '" y="95" font-size="21" fill="' + ink + '">' + api.L('박', 'beats') + '</text>' +
      S.pen.g(P.NUM, P.x, LY, P.NH, { color: ink, sw: 7, cls: 'pen num' }) + '<text x="' + (P.x + S.pen.width(P.NUM, P.NH) + 5) + '" y="' + (LY + 26) + '" font-size="' + (api.lang === 'ko' ? 20 : 17) + '" fill="' + ink + '">' + api.L('별', 'star') + '</text>' +
      '<g class="run">' + S.pen.g(P.NUM, P.x, LY, P.NH, { color: '#4a2604', sw: 13 }) + S.pen.g(P.NUM, P.x, LY, P.NH, { color: '#ffd46a', sw: 8.4 }) + S.pen.g(P.NUM, P.x, LY, P.NH, { color: '#fff8dc', sw: 3 }) + '</g></svg>';
    var glow = under.querySelector('.glow');
    var home = { x: clamp(22 * k, 0, x0 + 14), y: -Math.min(ty - 22, 150) * k };
    var pos = { x: home.x, y: home.y }, d0 = Math.hypot(home.x, home.y), done = false, held = null, stop, lastBand = 9, anim = 0;
    function place() {
      var d = Math.hypot(pos.x, pos.y), a = -10 * clamp(d / d0, 0, 1);
      thin.style.transform = 'translate(' + pos.x + 'px,' + pos.y + 'px) rotate(' + a.toFixed(2) + 'deg)';
      var near = clamp(1 - d / (d0 * 0.75), 0, 1); glow.style.opacity = near * near * 0.75;
      var band = d < 30 ? 1 : d < 70 ? 2 : 9;
      if (held && band < lastBand) { api.sfx('tag'); api.vib(6); }
      lastBand = band;
    }
    function snap() {
      if (done) return; done = true; held = null; cancelAnimationFrame(anim);
      if (stop) stop(); api.help(null); api.unhint();
      thin.classList.add('set'); thin.style.transform = 'translate(0px,0px) rotate(0deg)'; under.classList.add('set'); glow.style.opacity = '';
      api.sfx('match'); api.vib([14, 40, 26]);
      api.wait(2400).then(api.done);
    }
    function near(r) { return Math.hypot(pos.x, pos.y) <= r; }
    function glide() {
      if (done) return; var t0 = performance.now(), fx = pos.x, fy = pos.y; stop && stop();
      (function f(t) { if (done || !api.alive()) return; var u = clamp((t - t0) / 700, 0, 1), e = 1 - Math.pow(1 - u, 3); pos.x = fx * (1 - e); pos.y = fy * (1 - e); place(); if (u < 1) anim = requestAnimationFrame(f); else snap(); })(t0);
    }
    place(); focusable(api, api.L('종이를 끌어 숫자를 겹치세요', 'Drag the slip onto the numbers'));
    api.hint('종이를 끌어 겹쳐 보세요', 'Lay the slip over it');
    stop = S.finger(api.el, [[(G.W / 2 + home.x) / G.W, (y0 + (ty + 80) * k + home.y) / G.H], [(G.W / 2) / G.W, (y0 + (ty + 80) * k) / G.H]], { ms: 1300, loop: 3 });
    drag(api, function (x, y) { if (done) return false; stop(); cancelAnimationFrame(anim); held = { x: x - pos.x, y: y - pos.y }; thin.classList.add('held'); api.sfx('paper'); api.vib(8); },
      function (x, y) { if (done || !held) return; pos.x = clamp(x - held.x, -w * 0.5, w * 0.5); pos.y = clamp(y - held.y, home.y - 30, h * 0.2); if (near(10)) return snap(); place(); },
      function () { held = null; thin.classList.remove('held'); if (!done && near(18)) snap(); });
    api.on(api.el, 'keydown', function (e) {
      var m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (done) return;
      if (m) { e.preventDefault(); e.stopPropagation(); stop(); pos.x += m[0] * 12; pos.y += m[1] * 12; if (near(10)) snap(); else place(); }
      else if (e.key === 'Enter' && near(60)) { e.preventDefault(); e.stopPropagation(); glide(); }
    });
    api.help(glide);
    MYS.dev.reg('toy.overlay.slip', thin);
    if (api.fast) glide();
  });

  /* ── pendulum: 추를 가운데서 붙잡고 있으면 호텔의 시계가 쉰다 ── */
  var CASE = { x0: 0.25, x1: 0.775, y0: 0.186, y1: 0.765, r: 0.506 };   // b-case.webp 안쪽 빈 곳(그림을 바꾸면 다시 잰다)
  S.toyArt = S.toyArt || {}; S.toyArt.pendulum = ['bg_case'];
  S.toy('pendulum', function (api) {
    var G = api.geo(), bot = G.H - G.ph - 4, W = G.W;
    var dark = api.mk('i', { class: 'pd-dark' }); api.el.appendChild(dark);
    var lamps = [], lw = Math.min(W - 16, 420), lx = (W - lw) / 2, i;
    for (i = 0; i < 10; i++) {
      var col = i % 5, row = i < 5 ? 0 : 1, cw = lw / 5;
      var l = api.mk('i', { class: 'pd-lamp', style: { left: lx + cw * col + cw / 2 + 'px', top: 62 + row * 58 + (col === 2 ? -4 : col === 1 || col === 3 ? 0 : 5) + 'px', animationDelay: (-i * 0.37) + 's' } }, [api.mk('i'), api.mk('b')]);
      api.el.appendChild(l); lamps.push(l);
    }
    var pic = S.art && S.art('bg_case'), cy = 62 + 58 + (pic ? 62 : 46), ch = bot - cy - 4, cw2 = pic ? Math.min(W * 0.7, ch * CASE.r) : Math.min(W * 0.78, ch * 0.66, 330), cx = (W - cw2) / 2;
    if (pic) {   /* 문이 열린 시계 속 그림: 빈 안쪽이 [cx, cy, cw2, ch] 에 맞게 놓는다 */
      var iw = cw2 / (CASE.x1 - CASE.x0), ih = iw * pic.h / pic.w; ch = Math.min(ch, ih * (CASE.y1 - CASE.y0));
      api.el.insertBefore(api.mk('img', { class: 'pd-pic', alt: '', draggable: 'false', src: api.url('bg_case'), style: { left: cx - iw * CASE.x0 + 'px', top: cy - ih * CASE.y0 + 'px', width: iw + 'px', height: ih + 'px' } }), dark);
      api.el.insertBefore(api.mk('i', { class: 'pd-under' }), api.el.firstChild);
    } else box(api, 'pd-case', cx, cy, cw2, ch);
    var piv = { x: W / 2, y: cy + 16 }, bobR = Math.min(cw2 * 0.17, 46), rod = ch - 16 - bobR - 26;
    var scale = api.mk('div', { class: 'pd-scale', style: { left: piv.x - cw2 * 0.36 + 'px', top: piv.y + rod + bobR + 5 + 'px', width: cw2 * 0.72 + 'px' } }, [api.mk('i')]); api.el.appendChild(scale);
    var arm = api.mk('div', { class: 'pd-arm', style: { left: piv.x + 'px', top: piv.y + 'px', height: rod + 'px' } }, [api.mk('i', { class: 'rod' }), api.mk('b', { class: 'bob', style: { width: bobR * 2 + 'px', height: bobR * 2 + 'px', margin: '0 0 0 ' + -bobR + 'px', top: rod - bobR + 'px' } }, [api.mk('i')])]);
    api.el.appendChild(arm);
    api.el.appendChild(api.mk('i', { class: 'pd-pin', style: { left: piv.x + 'px', top: piv.y + 'px' } }));
    var black = api.mk('i', { class: 'pd-black' });
    var plumb = api.mk('i', { class: 'pd-plumb', style: { left: piv.x + 'px', top: piv.y + 'px', height: rod + bobR + 8 + 'px' } });
    var spot = api.mk('i', { class: 'pd-spot', style: { left: piv.x + 'px', top: piv.y + rod + bobR + 11 + 'px' } });
    api.el.insertBefore(plumb, arm); api.el.appendChild(spot); api.el.appendChild(black);
    var prevTh = A;
    function pass() { spot.classList.remove('on'); void spot.offsetWidth; spot.classList.add('on'); }

    var A = Math.asin(Math.min(0.85, (cw2 * 0.5 - bobR - 10) / rod)), th = A, phase = Math.PI / 2, amp = 1, side = 1;
    var held = false, target = 0, out = 0, acc = 0, last = performance.now(), done = false, still = false, stop;
    function lampSet(n) { for (var j = 0; j < 10; j++) lamps[j].classList.toggle('out', j < n); dark.style.opacity = (n / 10 * 0.8).toFixed(2); }
    function finish() {
      if (done) return; done = true; api.help(null); api.unhint(); stop && stop();
      api.sfx('hush'); black.classList.add('on');
      api.wait(1100).then(function () { return S.stage.bg('black', 'cut'); }).then(function () { return api.wait(500); }).then(api.done);
    }
    api.raf(function (t) {
      var dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t;
      if (held) {
        th += (target - th) * Math.min(1, dt * 14);
        var was = still; still = Math.abs(th) < A * 0.2;
        if (still && !was) { api.sfx('hold'); api.vib(14); api.clock.pause(); } else if (!still && was) api.clock.resume();
        arm.classList.toggle('still', still); scale.classList.toggle('on', still);
        if (still && !done) {
          th += (0 - th) * Math.min(1, dt * 7);
          acc += dt;
          while (acc >= 0.3 && out < 10) { acc -= 0.3; out++; lampSet(out); api.sfx('lampout'); api.vib(10); }
          if (out >= 10) finish();
        }
      } else if (!done) {
        phase += dt * Math.PI;                      /* 주기 2초 */
        amp += (1 - amp) * Math.min(1, dt * 1.2);
        var v = Math.sin(phase) * A * amp; th += (v - th) * Math.min(1, dt * 12);
        var sd = Math.cos(phase) >= 0 ? 1 : -1;
        if (sd !== side) { side = sd; if (out < 8) api.sfx(out < 5 ? 'tock' : 'tockfar'); }
      } else th += (0 - th) * Math.min(1, dt * 7);
      arm.style.transform = 'rotate(' + (-th * 180 / Math.PI).toFixed(2) + 'deg)';
      if (!held && !done && (th > 0) !== (prevTh > 0)) pass();
      prevTh = th;
    });
    function aim(x) { target = clamp(Math.atan2(x - piv.x, rod), -A, A); }
    function grab(x) { held = true; acc = 0; still = false; stop && stop(); aim(x); arm.classList.add('held'); api.sfx('hold'); api.vib(10); }
    function let_go() {
      if (!held) return; held = false; still = false; if (!done) api.clock.resume(); arm.classList.remove('held', 'still'); scale.classList.remove('on');
      if (done) return;
      /* 지금 자리에서 다시 흔들린다 */
      amp = 0.45; phase = Math.asin(clamp(th / (A * amp), -1, 1)); side = Math.cos(phase) >= 0 ? 1 : -1;
      if (out > 0) { out = Math.max(0, out - 2); lampSet(out); api.sfx('lampon'); }
    }
    lampSet(0); focusable(api, api.L('추를 가운데서 붙잡고 있기', 'Hold the pendulum at the center'));
    api.hint('추를 가운데서 꼭 잡아요', 'Hold it still, at the center');
    stop = S.finger(api.el, [[0.5, (piv.y + rod) / G.H], [0.5, (piv.y + rod) / G.H], [0.5, (piv.y + rod) / G.H]], { ms: 1000, loop: 4 });
    drag(api, function (x, y) { if (done || y < cy - 20) return false; grab(x); }, function (x) { if (held) aim(x); }, let_go);
    api.on(api.el, 'keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !done) { e.preventDefault(); e.stopPropagation(); if (!e.repeat && !held) grab(piv.x); } });
    api.on(api.el, 'keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); let_go(); } });
    api.help(function () { grab(piv.x); });
    MYS.dev.reg('toy.pendulum.bob', arm.querySelector('.bob'));
    if (api.fast) finish();
  });

  /* ── stars: 만지지 않는 동안에만 별이 돋는다 ──
     그림에는 섣달그믐 자정의 진짜 하늘이 구워져 있다(S.meta.bg.stars.sky = [x, y, 등급, B−V], 그림 크기에 대한 비율).
     눈이 어둠에 익는 차례: 가장 밝은 일곱 → 1.6~4.3 등급 → 그림 속 잔별(밝은 것부터) → 희미한 겨울 은하수와 테라스 */
  var TINT = [[-0.1, '176,203,255'], [0.25, '214,228,255'], [0.6, '255,250,236'], [1.0, '255,228,186'], [9, '255,200,142']];
  function tint(bv) { for (var i = 0; bv > TINT[i][0]; i++) {} return TINT[i][1]; }
  S.toy('stars', function (api) {
    var cv = api.mk('canvas', { class: 'st-sky' }); api.el.appendChild(cv);
    var say = api.mk('p', { class: 'st-say', text: api.L('눈이 부셔요', 'Too bright') }); api.el.appendChild(say);
    var x = cv.getContext('2d'), W, H, dpr, stars = [], layers = null, photo = null, box = { x: 0, w: 0, h: 0 };
    var p = 0, held = false, hx = 0, hy = 0, glare = 0, rest = 0.5, full = false, ended = false, popped = 0, last = performance.now(), hinted = true, force = false;
    var meta = (S.meta && S.meta.bg && S.meta.bg.stars) || {}, hor = meta.hor || 0.49;
    function build() {
      var G = api.geo(); W = G.W; H = G.H; dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      box = { x: G.ax, w: G.aw, h: G.ah };      /* 배경(St.bg)과 똑같은 자리 */
      var list = meta.sky, r = MYS.rng.mulberry32(MYS.rng.hash('s1stars')), j;
      if (!list || !list.length) { list = []; for (j = 0; j < 90; j++) list.push([r(), r() * hor * 0.92, 1 + Math.sqrt(r()) * 3.3, r() * 1.4 - 0.2]); }
      list = list.slice().sort(function (a, b) { return a[2] - b[2]; });
      stars = list.map(function (q, i) {
        var m = q[2];
        return { x: box.x + q[0] * box.w, y: q[1] * box.h, m: m, c: tint(q[3]), p: r() * 6.28, w: 5 + r() * 5,
          r: clamp(2.7 - (m + 1.46) * 0.37, 0.75, 2.7) * clamp(box.w / 390, 0.9, 1.6),
          at: i < 7 ? 0.035 + i * 0.038 : 0.33 + clamp((m - 1.6) / 2.7, 0, 1) * 0.4,
          tw: 0.05 + 0.2 * clamp(q[1] / hor, 0, 1) };      /* 지평선에 가까울수록 더 깜빡인다(공기를 더 지난다) */
      });
    }
    /* 그림 속의 잔별만 뽑아낸 세 장(밝기 차례). 주위보다 도드라진 점이 별이다 */
    function extract(im) {
      var w = Math.min(im.width, 720), h = Math.round(w * im.height / im.width * hor * 0.96), sh = h * im.width / w;
      function cnv(cw, ch) { var c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; }
      var a = cnv(w, h), g = a.getContext('2d'); g.drawImage(im, 0, 0, im.width, sh, 0, 0, w, h);
      var sm = cnv(Math.ceil(w / 7), Math.ceil(h / 7)), gs = sm.getContext('2d'); gs.drawImage(a, 0, 0, sm.width, sm.height);
      var bl = cnv(w, h), gb = bl.getContext('2d'); gb.drawImage(sm, 0, 0, w, h);
      var A = g.getImageData(0, 0, w, h).data, B = gb.getImageData(0, 0, w, h).data, out = [], datas = [], k, i;
      for (k = 0; k < 3; k++) { var c = cnv(w, h); out.push(c); datas.push(c.getContext('2d').createImageData(w, h)); }
      for (i = 0; i < A.length; i += 4) {
        var e = (A[i] + A[i + 1] + A[i + 2] - B[i] - B[i + 1] - B[i + 2]) / 3; if (e < 7) continue;
        var t = datas[e > 55 ? 0 : e > 24 ? 1 : 2].data, lift = 255 / Math.max(A[i], A[i + 1], A[i + 2], 1);
        t[i] = A[i] * lift; t[i + 1] = A[i + 1] * lift; t[i + 2] = A[i + 2] * lift; t[i + 3] = Math.min(255, e * 3.6);
      }
      for (k = 0; k < 3; k++) out[k].getContext('2d').putImageData(datas[k], 0, 0);
      return out;
    }
    build();
    api.bus('s1:layout', build);
    /* 별 그림이 없으면 돋운 별을 배경으로 남긴다 — "그럼 별이 나와" 하는 말 뒤로 별이 꺼지면 안 된다. 배경이 바뀌면 지운다 */
    function keep() {
      var root = S.stage.d && S.stage.d.root; if (!root || !window.MutationObserver) return;
      var c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0);
      c.className = 's1-starkeep'; root.insertBefore(c, root.querySelector('.s1-talk'));
      var ob = new MutationObserver(function () { ob.disconnect(); c.remove(); });
      ob.observe(root, { attributes: true, attributeFilter: ['data-bg'] });
    }
    api.img('bg_stars').then(function (im) { if (!im || !api.alive()) return; photo = im; try { layers = extract(im); } catch (e) { layers = null; } });
    function finish() {
      if (ended) return; ended = true; api.help(null);
      api.wait(1500).then(function () { if (!photo) keep(); api.done(); });
    }
    function ramp(a, b) { var u = clamp((p - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }
    api.raf(function (t) {
      var dt = Math.min(0.05, Math.max(0, (t - last) / 1000)), s = t / 1000, j; last = t;
      var on = held && !full;
      if (on) { glare = Math.min(1, glare + dt * 6); p = Math.max(Math.min(p, 0.07), p - dt * 0.9); rest = 0.35; }
      else { glare = Math.max(0, glare - dt * 0.85); if (rest > 0) rest -= dt; else p = Math.min(1, p + dt / (force ? 1.5 : 5.8)); }
      if (p > 0.3 && hinted) { hinted = false; api.unhint(); }
      if (p >= 1 && !full) { full = true; api.sfx('milky'); finish(); }
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
      x.fillStyle = '#000104'; x.fillRect(0, 0, W, H);
      var lit = ramp(0.3, 1), dazzle = 1 - glare * 0.8;
      if (photo) {
        /* 어둠이 걷힌다: 하늘 빛깔 → 은하수 → 테라스 */
        var vis = (ramp(0.12, 0.55) * 0.16 + Math.pow(lit, 1.7) * 0.84) * dazzle;
        x.globalAlpha = vis; x.drawImage(photo, box.x, 0, box.w, box.h);
        if (layers) {
          x.globalCompositeOperation = 'lighter';
          var hh = box.w * layers[0].height / layers[0].width, la = [ramp(0.22, 0.46), ramp(0.42, 0.68), ramp(0.6, 0.9)];
          for (j = 0; j < 3; j++) { var al0 = la[j] * (1 - vis) * dazzle; if (al0 > 0.004) { x.globalAlpha = al0; x.drawImage(layers[j], box.x, 0, box.w, hh); } }
        }
      }
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      if (box.h < H) { var fd = x.createLinearGradient(0, box.h - 90, 0, box.h); fd.addColorStop(0, 'rgba(0,1,4,0)'); fd.addColorStop(1, 'rgba(0,1,4,1)'); x.fillStyle = fd; x.fillRect(0, box.h - 90, W, 91); }
      x.globalCompositeOperation = 'lighter';
      var shown = 0, keepA = photo ? 1 - 0.85 * ramp(0.75, 1) : 1;
      for (j = 0; j < stars.length; j++) {
        var st = stars[j], k = clamp((p - st.at) / 0.06, 0, 1); if (!k) continue;
        shown++;
        var tw = MYS.ui.reduceMotion() ? 1 : 1 - st.tw + st.tw * (0.6 * Math.sin(s * st.w + st.p) + 0.4 * Math.sin(s * st.w * 2.3 + st.p * 3)) + st.tw * 0.4;
        var al = Math.min(1, k * clamp(1.08 - (st.m + 1.46) * 0.11, 0.4, 1) * tw) * keepA;
        if (glare > 0) { var dd = Math.hypot(st.x - hx, st.y - hy); al *= clamp((dd - 60) / (W * 0.7), 1 - glare, 1); }
        if (al < 0.01) continue;
        /* 막 보이기 시작한 별은 잠깐 크게 번진다 */
        var born = 1 - clamp((p - st.at) / 0.1, 0, 1), R = st.r * (st.m < 1.6 ? 6.5 : 4) * (1 + born * 1.2);
        var g = x.createRadialGradient(st.x, st.y, 0, st.x, st.y, R);
        g.addColorStop(0, 'rgba(' + st.c + ',' + (al * 0.55).toFixed(3) + ')'); g.addColorStop(0.22, 'rgba(' + st.c + ',' + (al * 0.2).toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + st.c + ',0)');
        x.fillStyle = g; x.fillRect(st.x - R, st.y - R, R * 2, R * 2);
        x.fillStyle = 'rgba(' + st.c + ',' + al.toFixed(3) + ')'; x.beginPath(); x.arc(st.x, st.y, st.r, 0, 6.283); x.fill();
        x.fillStyle = 'rgba(255,255,255,' + (al * 0.8).toFixed(3) + ')'; x.beginPath(); x.arc(st.x, st.y, st.r * 0.5, 0, 6.283); x.fill();
      }
      x.globalCompositeOperation = 'source-over';
      /* 밝은 별 열두 개까지는 하나 돋을 때마다 작은 소리 */
      if (!on && shown > popped && popped < 12) { popped++; api.sfx('starpop'); }
      if (on && shown < popped) popped = shown;
      if (glare > 0) {
        var gr = Math.max(W, H) * 0.55, g2 = x.createRadialGradient(hx, hy, 0, hx, hy, gr);
        g2.addColorStop(0, 'rgba(255,236,190,' + 0.92 * glare + ')'); g2.addColorStop(0.12, 'rgba(242,180,65,' + 0.5 * glare + ')'); g2.addColorStop(0.45, 'rgba(160,100,45,' + 0.16 * glare + ')'); g2.addColorStop(1, 'rgba(60,40,30,0)');
        x.fillStyle = g2; x.fillRect(0, 0, W, H);
      }
      say.style.opacity = glare > 0.2 ? glare : 0;
    });
    function at(px, py) { hx = px; hy = py; say.style.left = clamp(px, 70, W - 70) + 'px'; say.style.top = clamp(py - 96, 66, H - G0.ph - 40) + 'px'; }
    var G0 = api.geo();
    drag(api, function (px, py) { if (full) return false; at(px, py); if (!held) { glare = 1; p = Math.min(p, Math.max(0.05, p * 0.45)); api.sfx('nope'); api.vib(12); if (!hinted) { hinted = true; api.hint('손을 떼고 기다려 보세요', 'Let go. Just wait'); } } held = true; }, at, function () { held = false; });
    api.on(api.el, 'keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!held) at(W / 2, H * 0.45); held = true; } });
    api.on(api.el, 'keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') held = false; });
    focusable(api, api.L('손을 떼고 기다리기', 'Let go and wait'));
    api.hint('손을 떼고 기다려 보세요', 'Let go. Just wait');
    api.help(function () { held = false; force = true; rest = 0; });
    MYS.dev.reg('toy.stars.p', cv); cv.mysP = function () { return p; };
    if (api.fast) finish();
  });

  /* ── returns: 도장을 쓸고 · 잃은 시간을 돌려받고 · 봉투를 연다 ── */
  S.toy('returns', function (api) {
    var only = api.args && api.args[0] === 'stamps';      /* 'stamps' = 첫 박자(도장 쓸기)만 */
    var G = api.geo(), top = 56, bot = G.H - G.ph - 4, W = G.W, C = S.card, art = null;   /* art = 5화 증거 카드와 같은 그림 */
    api.el.appendChild(api.mk('i', { class: 'rt-dim' }));
    function mmss(s) { s = Math.max(0, Math.round(s)); var m = Math.floor(s / 60), q = s % 60; return m + ':' + (q < 10 ? '0' : '') + q; }
    function swap(node) { node.classList.add('leave'); setTimeout(function () { node.remove(); }, 320); }

    /* ① 순찰 카드 */
    function beat1() {
      return new Promise(function (ok) {
        var w = Math.round(Math.min(W - 16, (bot - top) * 0.75, 420)), k = w / 300, h = w * 4 / 3, x0 = (W - w) / 2, y0 = top + (bot - top - h) / 2;
        var card = box(api, 'rt-card', x0, y0, w, h);
        var sx = art ? C.ax : C.sx, sy = function (i) { return C.y(i, !!art); };
        card.innerHTML = (art ? '<img class="s1-pimg" alt="" draggable="false" src="' + art.src + '">' : '') + '<svg class="s1p" viewBox="0 0 300 400" style="position:relative">' + C.svg({ art: !!art }) + '</svg>';
        var times = card.querySelectorAll('.tm'), stamps = [], left = 5, stop, prev = null, again = null;
        var FIX = ['23:00:00', '23:10:00', '23:20:00', '23:30:00', '23:40:00'], ROT = [-9, 6, -4, 10, -7];
        C.times.forEach(function (t, i) {
          var st = api.mk('i', { class: 'rt-stamp', style: { left: sx * k - 33 * k + 'px', top: sy(i) * k - 18 * k + 'px', width: 66 * k + 'px', height: 36 * k + 'px', animationDelay: 0.5 + i * 0.09 + 's' } });
          st.style.setProperty('--r', ROT[i] + 'deg');
          st.innerHTML = '<svg class="s1p" viewBox="-33 -18 66 36">' + C.stamp() + '</svg>';
          card.appendChild(st); stamps.push({ e: st, gone: false, x: x0 + sx * k, y: y0 + sy(i) * k });
          MYS.dev.reg('toy.returns.stamp' + i, st);
        });
        /* 뜯긴 자리에서 붉은 종잇조각이 튄다 */
        function scraps(st, dir) {
          if (MYS.ui.reduceMotion()) return;
          var r = MYS.rng.mulberry32(st.y | 0);
          for (var j = 0; j < 7; j++) {
            var b = api.mk('i', { class: 'rt-scrap', style: { left: st.x + (r() - 0.5) * 50 * k + 'px', top: st.y + (r() - 0.5) * 24 * k + 'px', width: 4 + r() * 7 + 'px', height: 3 + r() * 4 + 'px' } });
            b.style.setProperty('--dx', (dir * (20 + r() * 80) + (r() - 0.5) * 50).toFixed(0) + 'px'); b.style.setProperty('--dy', (-20 - r() * 60).toFixed(0) + 'px'); b.style.setProperty('--sp', ((r() - 0.5) * 700).toFixed(0) + 'deg');
            api.el.appendChild(b); setTimeout(function (n) { return function () { n.remove(); }; }(b), 700);
          }
        }
        function peel(i, dir) {
          var st = stamps[i]; if (!st || st.gone) return; st.gone = true; left--; stop && stop(); clearTimeout(again);
          dir = dir < 0 ? -1 : 1;
          st.e.style.setProperty('--fx', dir * (W * 0.55 + i * 9) + 'px'); st.e.style.animationDelay = '0s'; st.e.classList.add('off');
          api.sfx('peel'); api.vib(18); scraps(st, dir);
          var tm = times[i]; setTimeout(function () { if (!api.alive()) return; tm.textContent = FIX[i]; tm.classList.add('fixed'); api.sfx('write'); }, 110);
          if (!left) {
            api.help(null); api.unhint();
            api.wait(420).then(function () { card.classList.add('done'); card.appendChild(api.mk('p', { class: 'rt-exact', text: api.L('정확히 10분 간격', 'Exactly ten minutes apart') })); api.sfx('bell'); api.vib(20); return api.wait(1500); }).then(function () { if (only) return; swap(card); return api.wait(260); }).then(ok);
          } else again = setTimeout(guide, 2600);      /* 하다 멈추면 다시 손짓 */
        }
        function guide() {
          if (!api.alive() || !left) return;
          var a = -1, b = 0, i; for (i = 0; i < 5; i++) if (!stamps[i].gone) { if (a < 0) a = i; b = i; }
          stop && stop();
          var one = a === b;
          stop = S.finger(api.el, one ? [[(stamps[a].x - 46) / W, stamps[a].y / G.H], [(stamps[a].x + 46) / W, stamps[a].y / G.H]] : [[stamps[a].x / W, stamps[a].y / G.H], [stamps[b].x / W, stamps[b].y / G.H]], { ms: 1100, loop: 20 });
        }
        api.onend(function () { clearTimeout(again); });
        /* 손가락이 지나간 선분이 도장 상자에 닿으면 떨어진다 */
        function sweep(x, y) {
          var p0 = prev || [x, y], n = Math.max(1, Math.ceil(Math.hypot(x - p0[0], y - p0[1]) / 6)), j, i;
          for (j = 0; j <= n; j++) {
            var px = p0[0] + (x - p0[0]) * j / n, py = p0[1] + (y - p0[1]) * j / n;
            for (i = 0; i < 5; i++) if (!stamps[i].gone && Math.abs(px - stamps[i].x) < 33 * k + 16 && Math.abs(py - stamps[i].y) < 18 * k + 6) peel(i, x - p0[0] || (i % 2 ? 1 : -1));
          }
          prev = [x, y];
        }
        drag(api, function (x, y) { if (!left) return false; stop && stop(); clearTimeout(again); prev = null; sweep(x, y); }, sweep, function () { prev = null; if (left) again = setTimeout(guide, 2200); });
        api.on(api.el, 'keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && left) { e.preventDefault(); e.stopPropagation(); for (var i = 0; i < 5; i++) if (!stamps[i].gone) { peel(i, 1); break; } } });
        api.hint('손가락으로 빨간 도장을 쓸어요', 'Swipe the red stamps away');
        again = setTimeout(guide, 650);
        api.help(function () { stamps.forEach(function (s, i) { setTimeout(function () { if (api.alive()) peel(i, i % 2 ? 1 : -1); }, i * 140); }); });
        if (api.fast) stamps.forEach(function (s, i) { peel(i, 1); });
      });
    }

    /* ② 잃어버린 시간 */
    function beat2() {
      var d = S.save.get(), sum = 0, n;
      for (n = 2; n <= 5; n++) if (d.ep[n] && d.ep[n].ms > 0) sum += d.ep[n].ms;
      var lost = sum / 6 / 1000; if (lost < 1) return Promise.resolve();
      var num = api.mk('b', { class: 'num', text: '0:00' }), sub = api.mk('p', { class: 'sub', text: api.L('2화부터 호텔 시계는 7/6 배였어요', 'Since episode 2 the clocks ran 7/6 fast') });
      var back = api.mk('em', { class: 'back', text: api.L('돌려드립니다', 'Returned to you') });
      var tagEl = api.mk('div', { class: 'rt-time' }, [api.mk('i', { class: 'h', text: api.L('당신이 잃어버린 시간', 'Time you lost tonight') }), num, sub, back]);
      tagEl.style.top = top + (bot - top) / 2 + 'px'; api.el.appendChild(tagEl); api.sfx('paper');
      function roll(from, to, ms, snd) {
        return new Promise(function (ok) {
          var t0 = performance.now(), lastTick = 0;
          if (api.fast) { num.textContent = mmss(to); return ok(); }
          (function f() { if (!api.alive()) return; var t = performance.now(), u = clamp((t - t0) / ms, 0, 1), e = u * u * (3 - 2 * u); num.textContent = mmss(from + (to - from) * e); if (snd && t - lastTick > 70 && u < 1) { lastTick = t; api.sfx(snd); } if (u < 1) requestAnimationFrame(f); else ok(); })();
        });
      }
      return api.wait(300).then(function () { return roll(0, lost, 1100, 'tally'); }).then(function () { tagEl.classList.add('top'); api.sfx('count'); api.vib(14); return api.wait(1000); })
        .then(function () { tagEl.classList.add('given'); api.sfx('stamp'); api.vib(22); return api.wait(550); })
        .then(function () { api.sfx('rewindt'); tagEl.classList.add('rew'); return roll(lost, 0, 850); })
        .then(function () { api.sfx('bell'); tagEl.classList.add('zero'); return api.wait(750); })
        .then(function () { swap(tagEl); return api.wait(260); });
    }

    /* ③ 봉투 */
    function beat3() {
      var d = S.save.get(), g = d.guess; if (g == null || !isFinite(g)) return Promise.resolve();
      if (g < 43200) g += 86400;
      var at = d.guessAt || 23 * 3600 + 42 * 60, diff = Math.round(Math.abs(g - at) / 60), knew = 0, n;
      for (n = 2; n <= 4 && !knew; n++) if (d.env && (d.env[n] === 'clock' || d.env[n] === 'piano')) knew = n;
      return new Promise(function (ok) {
        var w = Math.round(Math.min(W - 36, 340, (bot - top) * 0.9)), eh = w * 0.64, cyy = top + (bot - top) * 0.62;
        var letter = api.mk('div', { class: 'rt-letter' }, [
          api.mk('p', {}, [api.mk('span', { text: api.L('당신이 봉한 시각', 'Your sealed guess') }), api.mk('b', { text: S.clock.fmt(g, false) })]),
          api.mk('p', {}, [api.mk('span', { text: api.L('그때 진짜 시각', 'The real time then') }), api.mk('b', { text: S.clock.fmt(at, false) })]),
          api.mk('p', { class: 'sum' }, diff ? api.L(diff + '분 차이', diff + (diff === 1 ? ' minute off' : ' minutes off')) : api.L('딱 맞혔어요', 'Spot on')),
          knew ? api.mk('p', { class: 'knew', text: api.L(knew + '화에서 이미 알고 있었네요.', 'You already knew in episode ' + knew + '.') }) : null
        ]);
        var seal = api.mk('i', { class: 'seal' }, [api.mk('i')]);
        var env = api.mk('div', { class: 'rt-env', style: { width: w + 'px', height: eh + 'px', left: (W - w) / 2 + 'px', top: cyy - eh / 2 + 'px' } }, [api.mk('i', { class: 'bk' }), api.mk('i', { class: 'flap' }), letter, api.mk('i', { class: 'front' }), seal, api.mk('span', { class: 'to', text: api.L('5화에 봉한 봉투', 'Sealed in episode 5') })]);
        api.el.appendChild(env); api.sfx('paper');
        var opened = false, auto, stop;
        function open() {
          if (opened) return; opened = true; clearTimeout(auto); stop && stop(); api.unhint(); api.help(null);
          env.classList.add('open'); api.sfx('seal'); api.vib([16, 30, 12]);
          /* 편지는 봉투 위로 다 올라와야 읽힌다 */
          setTimeout(function () {
            if (!api.alive()) return; api.sfx('paper'); env.classList.add('out');
            var lh = letter.offsetHeight, lt = top + Math.max(6, (bot - top - lh) / 2), et = env.offsetTop;
            letter.style.transform = 'translateY(' + (lt - et - letter.offsetTop) + 'px)';
          }, api.fast ? 0 : 330);
          api.wait(900).then(function () { api.sfx('stamp'); api.vib(18); letter.classList.add('show'); return api.wait(1100); }).then(function () {
            var go = false, fin = function () { if (go || !api.alive()) return; go = true; ok(); };
            api.on(api.el, 'pointerup', fin); api.on(api.el, 'keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fin(); } });
            api.wait(2600).then(fin);
          });
        }
        api.on(env, 'pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); open(); });
        api.on(api.el, 'keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !opened) { e.preventDefault(); e.stopPropagation(); open(); } });
        api.hint('봉투를 눌러 열어요', 'Tap to open it');
        stop = S.finger(api.el, [[0.5, cyy / G.H], [0.5, cyy / G.H], [0.5, cyy / G.H]], { ms: 800, loop: 3 });
        auto = setTimeout(function () { if (api.alive()) open(); }, api.fast ? 0 : 3600);
        MYS.dev.reg('toy.returns.env', env);
      });
    }

    focusable(api, api.L('순찰 카드의 도장을 지우세요', 'Clear the stamps on the patrol card'));
    return S.img('p_card').then(function (im) { art = im || null; return api.alive() ? beat1() : null; }).then(function () { return only ? null : beat2().then(beat3); });
  });
  MYS.mods.add('s1.toy.end');
})();
