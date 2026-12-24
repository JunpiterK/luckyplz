/* 10분 사건부 시즌 1 — 6화 손놀이 hang: 「루바토」를 누구에게 걸까.
   1화 첫 장면의 분실물 신고서 끝줄 '신고인 루바토' 가 뜯겨 꼬리표가 됐다. 끈을 잡고 끌어 네 사람 중 한 사람의 목에 건다(눌러도 걸린다).
   sfx: paper tag tagon nope stamp (모두 있는 이름) */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.toy) return;
  /* cx = 얼굴 가운데, top·span = 초상에 담는 세로 구간, neck = 목(그림 높이 비율), a = 평소 표정, b = 걸렸을 때 */
  var P = [
    { w: 'pi', a: 'smile', b: 'honest', cx: 0.485, top: 0.035, span: 0.52, neck: 0.345 },
    { w: 'cha', a: 'sell', b: 'caught', cx: 0.47, top: 0.055, span: 0.5, neck: 0.34, line: ['남는 손은 회장님 등에 썼다고요!', 'My spare hand was on the boss’s back!'], by: 'cha' },
    { w: 'ch', a: 'polite', b: 'shock', cx: 0.485, top: 0.035, span: 0.5, neck: 0.33, line: ['자기 잔치를 10분 앞당겨 망칠까요?', 'And spoil his own party?'], by: 'bom' },
    { w: 'jg', a: 'rule', b: 'rule', cx: 0.49, top: 0.05, span: 0.45, neck: 0.31, line: ['저라면 1초도 안 옮깁니다.', 'I would never move it by so much as a second.'], by: 'jg' }
  ];
  var OK = 0;
  S.toyArt = S.toyArt || {};
  S.toyArt.hang = [];
  P.forEach(function (p) { [p.a, p.b].forEach(function (x) { var id = S.whoArt(p.w, x); if (id && S.toyArt.hang.indexOf(id) < 0) S.toyArt.hang.push(id); }); });

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(u) { return u * u * (3 - 2 * u); }

  S.toy('hang', function (api) {
    var mk = api.mk, el = api.el, L = api.L, q, grid, slip, hole, pin, tag, lamp, svg, cardEls = [], bub = null, bubT = 0;
    var W = 0, H = 0, cw = 0, ch = 0, TW = 120, TH = 56, LEN = 24, rects = [], home = { x: 0, y: 0 };
    var mode = 'idle', A = { x: 0, y: 0, vx: 0, vy: 0 }, B = { x: 0, y: 0, px: 0, py: 0 }, T = { x: 0, y: 0 };
    var down = null, hover = -1, sel = -1, hang = null, last = 0, stop = null, ended = false;
    var dev = MYS.dev.on || api.fast;

    el.appendChild(q = mk('div', { class: 'q' }));
    q.innerHTML = L('도둑 <b>루바토</b>는 누구일까요?', 'Who is <b>Rubato</b>, the thief?');
    el.appendChild(lamp = mk('i', { class: 'lamp' }));
    el.appendChild(grid = mk('div', { class: 'grid' }));
    P.forEach(function (p, i) {
      var who = S.meta.who[p.w], img = mk('img', { alt: '', draggable: 'false' }), c;
      var u = S.url(S.whoArt(p.w, p.a)); if (u) img.src = u;
      c = mk('button', { type: 'button', class: 'card', 'data-who': p.w, 'aria-label': S.tx(who) }, [
        mk('span', { class: 'frame' }, [img]), mk('span', { class: 'nm', text: S.tx(who) })
      ]);
      c.style.setProperty('--nc', who.c);
      if (dev && i === OK) { c.setAttribute('data-ok', '1'); MYS.dev.reg('toy.hang.ok', c); }
      MYS.dev.reg('toy.hang.p_' + p.w, c);
      /* 읽어 주는 도구가 누른 경우만(손가락·마우스는 판에서 받는다) */
      api.on(c, 'click', function (e) { e.stopPropagation(); if (e.detail === 0) fly(i); });
      grid.appendChild(c); cardEls.push({ e: c, img: img, out: false });
    });
    el.appendChild(slip = mk('div', { class: 'slip' }, [
      mk('i', { class: 'head', text: L('분실물 신고서', 'LOST PROPERTY') }),
      mk('span', { class: 'lab', text: L('신고인', 'Filed by') }),
      hole = mk('i', { class: 'hole' })
    ]));
    el.appendChild(pin = mk('i', { class: 'pin' }));
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'cord'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<path class="sh"/><path class="tw"/><path class="hi"/>'; el.appendChild(svg);
    var paths = svg.querySelectorAll('path');
    el.appendChild(tag = mk('div', { class: 'tag', role: 'img', 'aria-label': L('루바토', 'Rubato') }, [
      mk('span', { class: 'paper' }, [mk('i', { class: 'eye' }), mk('b', { text: L('루바토', 'Rubato') })])
    ]));
    if (dev) MYS.dev.reg('toy.hang.tag', tag);

    function layout() {
      var G = api.geo(); W = G.W; H = G.H;
      var short = H < 640, sh = Math.round(clamp(H * 0.2, 126, 172)), top = short ? 92 : 104, gap = short ? 9 : 13;
      var inner = Math.min(W, 560), bot = H - sh - (short ? 8 : 16);
      cw = Math.floor((inner - (short ? 24 : 30) - gap) / 2); ch = Math.floor(Math.min((bot - top - gap) / 2, cw * 1.42));
      var gw = cw * 2 + gap, gh = ch * 2 + gap, gx = Math.round((W - gw) / 2), gy = Math.round(top + (bot - top - gh) / 2);
      q.style.top = Math.max(56, gy - (short ? 34 : 44)) + 'px';
      rects = [];
      P.forEach(function (p, i) {
        var x = gx + (i % 2) * (cw + gap), y = gy + Math.floor(i / 2) * (ch + gap), c = cardEls[i], ih = ch / p.span, iw = ih * 0.75;
        rects.push({ x: x, y: y, w: cw, h: ch, nx: x + cw / 2, ny: y + (p.neck - p.top) * ih });
        var st = c.e.style; st.left = x + 'px'; st.top = y + 'px'; st.width = cw + 'px'; st.height = ch + 'px';
        var im = c.img.style; im.width = iw + 'px'; im.height = ih + 'px'; im.left = (cw / 2 - p.cx * iw) + 'px'; im.top = (-p.top * ih) + 'px';
      });
      var sl = slip.style; sl.height = sh + 'px'; sl.width = inner + 'px'; sl.left = Math.round((W - inner) / 2) + 'px';
      TW = Math.round(clamp(cw * 0.76, 108, 156)); TH = Math.round(TW * 0.47); LEN = short ? 20 : 28;
      tag.style.width = TW + 'px'; tag.style.height = TH + 'px';
      home.x = Math.round(W * (W < 360 ? 0.47 : 0.5)); home.y = H - sh + (short ? 34 : 44);
      pin.style.left = home.x + 'px'; pin.style.top = home.y + 'px';
      var hl = hole.style; hl.width = (TW + 14) + 'px'; hl.height = (TH + 8) + 'px'; hl.left = (home.x - (W - inner) / 2 - TW / 2 - 7) + 'px'; hl.top = (home.y - (H - sh) + LEN - 10) + 'px';
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.style.width = W + 'px'; svg.style.height = H + 'px';
    }
    layout(); api.bus('s1:layout', function () { layout(); });
    A.x = home.x; A.y = home.y; B.x = B.px = home.x + 9; B.y = B.py = home.y + LEN; T.x = home.x; T.y = home.y;

    /* ── 그리기 ── a1·a2 = 끈의 두 끝(목에 걸리면 벌어진다), b = 꼬리표 구멍 */
    function draw(a1, a2, b, ang, loop) {
      var sag = 8 * (1 - clamp(Math.abs(a2.x - a1.x) / 40, 0, 1)), d = '';
      if (loop > 0.05) { var r = 9 * loop; d = 'M' + a1.x + ' ' + a1.y + 'c' + (-r * 1.7) + ' ' + (-r * 2.2) + ' ' + (r * 1.7) + ' ' + (-r * 2.2) + ' 0 0'; }
      d += 'M' + a1.x + ' ' + a1.y + 'Q' + (a1.x - sag) + ' ' + ((a1.y + b.y) / 2 + 4) + ' ' + b.x + ' ' + (b.y + 4) + 'Q' + (a2.x + sag) + ' ' + ((a2.y + b.y) / 2 + 4) + ' ' + a2.x + ' ' + a2.y;
      paths[0].setAttribute('d', d); paths[1].setAttribute('d', d); paths[2].setAttribute('d', d);
      tag.style.transform = 'translate(' + (b.x - TW / 2) + 'px,' + (b.y - 11) + 'px) rotate(' + ang + 'rad)';
    }
    function step(t) {
      var dt = Math.min(0.033, Math.max(0.001, (t - (last || t - 16)) / 1000)); last = t;
      if (mode === 'hang' || mode === 'won') return stepHang(t);
      if (mode === 'drag') { var k = Math.min(1, dt * 24); A.x += (T.x - A.x) * k; A.y += (T.y - A.y) * k; A.vx = A.vy = 0; }
      else { var f = Math.exp(-13 * dt); A.vx = (A.vx + (T.x - A.x) * 420 * dt) * f; A.vy = (A.vy + (T.y - A.y) * 420 * dt) * f; A.x += A.vx * dt; A.y += A.vy * dt; }
      var vx = (B.x - B.px) * Math.exp(-3.4 * dt), vy = (B.y - B.py) * Math.exp(-3.4 * dt); B.px = B.x; B.py = B.y; B.x += vx; B.y += vy + 2600 * dt * dt;
      var dx = B.x - A.x, dy = B.y - A.y, n = Math.hypot(dx, dy) || 1, a = clamp(Math.atan2(dx, Math.max(dy, n * 0.25)), -1, 1);
      B.x = A.x + Math.sin(a) * LEN; B.y = A.y + Math.cos(a) * LEN;
      draw(A, A, B, -a * 0.8, mode === 'drag' ? 1 : 0.7);
    }
    function lerp(p, x, y, e) { return { x: p.x + (x - p.x) * e, y: p.y + (y - p.y) * e }; }
    function stepHang(t) {
      var h = hang, r = rects[h.i], u = clamp((t - h.t0) / h.ms, 0, 1), e = ease(u), tight = ease(clamp((t - h.t0 - h.ms) / 220, 0, 1));
      var k = 1, mx = 0, my = 0;
      if (mode === 'won') {   /* 정답: 초상이 가운데 쪽으로 천천히 커진다 */
        var g = ease(clamp((t - h.t0 - h.ms) / 520, 0, 1)); k = 1 + 0.16 * g;
        mx = (W / 2 - (r.x + r.w / 2)) * 0.62 * g; my = ((rects[0].y + rects[2].y + rects[2].h) / 2 - (r.y + r.h / 2)) * 0.62 * g;
        var ce = cardEls[h.i].e; ce.style.transform = 'translate(' + mx + 'px,' + my + 'px) scale(' + k + ')';
        var ls = lamp.style; ls.left = (r.x + r.w / 2 + mx) + 'px'; ls.width = r.w * 2.1 + 'px'; ls.height = (r.y + my + r.h * 1.05) + 'px';
      }
      var hw = r.w * 0.11 * (1 - 0.25 * tight), drop = (ch - (r.ny - r.y)) * (0.4 - 0.08 * tight);
      function at(x, y) { var cx = r.x + r.w / 2, cy = r.y + r.h / 2; return { x: cx + mx + (x - cx) * k, y: cy + my + (y - cy) * k }; }
      var n1 = at(r.nx - hw, r.ny - 4), n2 = at(r.nx + hw, r.ny - 4), nb = at(r.nx, r.ny + drop);
      var lift = Math.sin(u * Math.PI) * 24;
      var a1 = lerp(h.a, n1.x, n1.y, e), a2 = lerp(h.a, n2.x, n2.y, e), b = lerp(h.b, nb.x, nb.y, e); a1.y -= lift; a2.y -= lift;
      A.x = (a1.x + a2.x) / 2; A.y = (a1.y + a2.y) / 2; B.x = B.px = b.x; B.y = B.py = b.y;
      draw(a1, a2, b, (1 - e) * h.ang, 1 - e);
      tag.style.transform += ' scale(' + ((1 - 0.18 * e) * k) + ')';
      if (u >= 1 && !h.landed) { h.landed = true; land(h.i); }
    }

    /* ── 판정 ── */
    function say(i) {
      var p = P[i], w = S.meta.who[p.by], r = rects[i];
      shut();
      bub = mk('div', { class: 'bub' + (p.by !== p.w ? ' voice' : '') + (i < 2 ? ' under' : ' over') }, [mk('i', { text: S.tx(w) }), mk('p', { text: L(p.line[0], p.line[1]) })]);
      bub.style.setProperty('--nc', w.c);
      var bw = cw * 2 + 6; bub.style.width = bw + 'px'; bub.style.left = (W - bw) / 2 + 'px';
      if (i < 2) bub.style.top = (r.y + r.h + 16) + 'px'; else bub.style.bottom = (H - r.y + 8) + 'px';
      bub.style.setProperty('--tip', clamp(r.x + r.w / 2 - (W - bw) / 2, 30, bw - 30) + 'px');
      el.appendChild(bub);
      var c = cardEls[i]; c.e.classList.add('talk'); bubT = setTimeout(shut, 1700);
    }
    function shut() {
      clearTimeout(bubT); if (bub) { bub.remove(); bub = null; }
      cardEls.forEach(function (c) { c.e.classList.remove('talk'); });
    }
    function face(i, ex) { var u = S.url(S.whoArt(P[i].w, ex)); if (u) cardEls[i].img.src = u; }
    function mark(i) { cardEls.forEach(function (c, j) { c.e.classList.toggle('on', j === i); }); }
    function hangOn(i) {
      if (ended || mode === 'hang' || mode === 'won' || cardEls[i].out) return;
      tip(); shut(); down = null;
      var a = Math.atan2(B.x - A.x, B.y - A.y);
      hang = { i: i, t0: performance.now(), ms: api.fast ? 40 : 250, a: { x: A.x, y: A.y }, b: { x: B.x, y: B.y }, ang: -a * 0.8, landed: false };
      mode = i === OK ? 'won' : 'hang'; if (i === OK) ended = true;
      mark(i); el.classList.remove('dragging'); tag.classList.add('worn'); api.sfx('tag');
    }
    function land(i) {
      if (i === OK) return win();
      api.miss(); api.sfx('nope'); api.vib(14); face(i, P[i].b); say(i);
      var c = cardEls[i]; c.out = true; c.e.classList.add('out'); c.e.classList.remove('on'); c.e.setAttribute('aria-disabled', 'true');
      if (sel === i) sel = -1;
      setTimeout(function () { if (mode !== 'hang' || !hang || hang.i !== i) return; release(); }, 170);
    }
    /* 튕겨서 신고서로 돌아간다 */
    function release() {
      mode = 'idle'; T.x = home.x; T.y = home.y; A.vx = (home.x - A.x) * 2; A.vy = (home.y - A.y) * 2; B.px = B.x; B.py = B.y;
      tag.classList.remove('worn'); mark(-1);
    }
    function win() {
      el.classList.add('won'); cardEls[OK].e.classList.add('win'); face(OK, P[OK].b); api.sfx('tagon'); api.vib(20);
      setTimeout(function () { if (!api.alive()) return; tag.classList.add('sealed'); api.sfx('stamp'); api.vib(26); }, api.fast ? 30 : 430);
      setTimeout(function () { api.done(); }, api.fast ? 200 : 1250);
    }
    /* 눌러서 걸기: 꼬리표가 알아서 날아간다 */
    function fly(i) { if (cardEls[i].out) { nudge(i); return; } hangOn(i); if (hang && hang.i === i) hang.ms = api.fast ? 40 : 340; }
    function nudge(i) { var e = cardEls[i].e; e.classList.remove('nudge'); void e.offsetWidth; e.classList.add('nudge'); }
    function tip() { if (stop) { stop(); stop = null; } }

    function pt(e) { var r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function hit(p) { for (var i = 0; i < rects.length; i++) { var r = rects[i]; if (p.x >= r.x - 4 && p.x <= r.x + r.w + 4 && p.y >= r.y - 4 && p.y <= r.y + r.h + 4) return i; } return -1; }
    function onTag(p) { return Math.abs(p.x - B.x) < TW / 2 + 16 && p.y > A.y - 28 && p.y < B.y + TH + 18; }
    function lean(i) {
      if (i >= 0 && cardEls[i].out) i = -1; if (i === hover) return; hover = i; mark(i);
      el.classList.toggle('aim', i >= 0); if (i >= 0) { api.sfx('type'); api.vib(6); }
    }
    function grab(p) { mode = 'drag'; T.x = p.x; T.y = p.y - 6; el.classList.add('dragging'); tag.classList.add('held'); api.sfx('tag'); api.vib(8); }
    api.on(el, 'pointerdown', function (e) {
      if (ended || mode === 'hang' || (e.target.closest && e.target.closest('.s1-help'))) return;
      var p = pt(e); shut(); tip(); e.preventDefault();
      down = { x: p.x, y: p.y, i: hit(p), far: false };
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
      if (onTag(p) || (down.i < 0 && p.y > H - slip.offsetHeight)) { down.i = -1; down.tag = true; grab(p); }
    });
    api.on(el, 'pointermove', function (e) {
      var p = pt(e);
      if (!down) { if (e.pointerType === 'mouse' && mode === 'idle' && !ended) lean(hit(p)); return; }
      if (Math.hypot(p.x - down.x, p.y - down.y) > 12) down.far = true;
      if (mode !== 'drag') { if (!down.far) return; grab(p); }
      T.x = clamp(p.x, 8, W - 8); T.y = clamp(p.y - 6, 60, H - 20); lean(hit(p));
    });
    function up(e, cancel) {
      if (!down) return; var d = down, p = pt(e), i = hit(p); down = null; hover = -1; el.classList.remove('aim', 'dragging'); tag.classList.remove('held'); mark(-1);
      if (mode === 'drag') { if (!cancel && i >= 0 && !cardEls[i].out) return hangOn(i); if (i >= 0) nudge(i); release(); if (d.tag && !d.far) { B.px = B.x - 14; } return; }
      if (!cancel && !d.far && d.i >= 0 && i === d.i) fly(i);
    }
    api.on(el, 'pointerup', function (e) { up(e, false); }); api.on(el, 'pointercancel', function (e) { up(e, true); });

    /* 키보드: 방향키로 고르고 Enter */
    api.on(window, 'keydown', function (e) {
      if (ended || mode === 'hang') return;
      var k = e.key, i = sel;
      if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
        if (i < 0) i = 0; else i = k === 'ArrowLeft' || k === 'ArrowRight' ? i ^ 1 : i ^ 2;
        for (var n = 0; n < 4 && cardEls[i].out; n++) i = (i + 1) % 4;
        sel = i; tip(); shut(); mark(i); api.sfx('type');
        try { cardEls[i].e.focus({ preventScroll: true }); } catch (x) {}
        e.preventDefault(); e.stopPropagation();
      } else if ((k === 'Enter' || k === ' ') && i >= 0) { e.preventDefault(); e.stopPropagation(); fly(i); }
    }, true);

    api.onend(function () { tip(); shut(); });
    api.raf(step); api.sfx('paper');
    if (api.fast) { fly(OK); return; }
    stop = S.finger(el, [[home.x / W, (home.y + LEN + TH / 2) / H], [0.5, (rects[1].y + rects[1].h) / H]], { ms: 1500, loop: 3 });
    api.help(function () { if (!ended) { release(); hang = null; fly(OK); } });
  });
})();
