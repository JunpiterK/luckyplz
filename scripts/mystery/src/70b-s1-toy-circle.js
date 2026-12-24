/* 10분 사건부 시즌 1 — toy 2화 circle: 손이 남는 사람.
   어둠 속 일곱 사람. 촛불을 끌어 한 바퀴 돌리면 양옆이 잡은 손의 느낌이 사람마다 둘씩 모인다.
   두 손이 맞지 않는 사람(반지는 하나뿐인데 '반지 낀 손'이 둘)을 누르면, 그 두 짐표만 함께 빛나고(같은 반지 손을 두 사람에게 쥐여 줬다) 비어 있던 손이 쪽지를 들고 회장에게 간다.
   sfx: candle = 촛불이 새 사람을 비출 때 작은 '훅' 불꽃 소리(두 번째 인자 0~6 = 몇 번째)
   sfx: clasp = 손이 손에 닿는 부드러운 '탁'
   sfx: merge = 두 짐표가 함께 빛나며 낮게 차오르는 소리(0.6초)
   sfx: swish = 손이 어둠을 가르며 날아가는 짧은 바람 소리 */
(function () {
  'use strict';
  var S = window.MYS && MYS.s1; if (!S || !S.toy) return;
  var NS = 'http://www.w3.org/2000/svg';
  var PEOPLE = [
    { w: 'ch', ex: 'polite', f: 'thick', ko: '두꺼운 손', en: 'thick hand' },
    { w: 'cha', ex: 'sell', f: 'ring', ko: '반지 낀 손', en: 'a ring' },
    { w: 'eh', ex: 'gentle', f: 'knit', ko: '뜨개질 굳은살', en: 'knit calluses' },
    { w: 'jg', ex: 'rule', f: 'pulse', ko: '시계 같은 맥박', en: 'clockwork pulse' },
    { w: 'bom', ex: 'smile', f: 'crumb', ko: '과자 부스러기', en: 'cookie crumbs' },
    { w: 'yeon', ex: 'bright', f: 'glove', ko: '장갑 낀 손', en: 'a glove' },
    { w: 'ju', ex: 'cool', f: 'cold', ko: '얼음처럼 찬 손', en: 'ice cold' }
  ];
  var N = 7;

  /* 손 하나: 먹선 + 그 손의 느낌. 엄지가 왼쪽 = 손등 기준 오른손 모양, flip 하면 반대 */
  function handSvg(f, flip) {
    var fill = f === 'glove' ? '#f7f4ea' : f === 'cold' ? '#a9cfe8' : '#e9b98c', x = '';
    var d = 'M13 37C9 32 4.5 27 3 23.500C2 20.500 5 19 7.500 21.500L11 25.500V9C11 5.500 16 5.500 16 9V19 6C16 2.500 21.200 2.500 21.200 6V19 7.500C21.200 4 26.200 4 26.200 7.500V20 12C26.200 9 31 9 31 12V27C31 34 27 37 26 39V43H13Z';
    if (f === 'ring') x = '<path d="M20.600 13h6.200v5.600h-6.200z" fill="#ffd24a" stroke="#14162c" stroke-width="1.200"/><path d="M22 14.800h2.600" stroke="#fff" stroke-width="1"/>';
    if (f === 'glove') x = '<path d="M12.500 37.500h15v6h-15z" fill="#c5371f" stroke="#14162c" stroke-width="1.400"/><path d="M15 28c4 2 9 2 12 0" stroke="#9aa0b4" stroke-width="1.200" fill="none"/>';
    if (f === 'cold') x = '<path d="M20 22v12M14.800 25l10.400 6M25.200 25l-10.400 6" stroke="#fff" stroke-width="1.700" stroke-linecap="round"/>';
    if (f === 'crumb') x = '<g fill="#8a5423" stroke="#14162c" stroke-width=".6"><circle cx="17" cy="26" r="2.200"/><circle cx="24" cy="31" r="2.600"/><circle cx="23" cy="24" r="1.300"/><circle cx="16" cy="33" r="1.500"/><circle cx="14" cy="10" r="1.300"/></g>';
    if (f === 'knit') x = '<path d="M15 24l4 4M19 24l-4 4M22 28l4 4M26 28l-4 4M16 31l3 3M19 31l-3 3" stroke="#8c3b25" stroke-width="1.300" stroke-linecap="round"/>';
    if (f === 'pulse') x = '<path d="M11 30h6l2.500-7 3.500 12 2.500-5H31" stroke="#c5371f" stroke-width="2" fill="none" stroke-linejoin="round"/>';
    if (f === 'thick') x = '<path d="M14 24c3-2 9-2 13 0M14 29c4 2 9 2 13 0" stroke="#a86a45" stroke-width="1.600" fill="none"/>';
    var t = (flip ? 'translate(40 0) scale(-1 1) ' : '') + (f === 'thick' ? 'translate(-3.5 0) scale(1.18 1)' : '');
    return '<svg viewBox="0 0 40 46" aria-hidden="true"><g' + (t ? ' transform="' + t + '"' : '') + '><path d="' + d + '" fill="' + fill + '" stroke="#14162c" stroke-width="2.200" stroke-linejoin="round"/>' + x + '</g></svg>';
  }
  function anim(e, kf, o) { if (e && e.animate) return e.animate(kf, o); return null; }

  /* 그린 손(p_hand: 반지 낀 손바닥)을 사람마다 느낌대로 다시 칠한다. 반지는 그 손에만 남긴다 */
  function paintHand(im, f) {
    var W = im.naturalWidth, H = im.naturalHeight, ch = Math.round(H * (f === 'ring' ? 0.87 : 0.79)), c = document.createElement('canvas'); c.width = W; c.height = ch;
    var x = c.getContext('2d'), k = W / 258, i, g;
    x.drawImage(im, 0, 0);
    if (f !== 'ring') { x.clearRect(162 * k, 137 * k, 43 * k, 29 * k); x.drawImage(im, 166 * k, 108 * k, 43 * k, 29 * k, 162 * k, 137 * k, 43 * k, 29 * k); }
    x.save(); x.lineCap = 'round'; x.lineJoin = 'round';
    function tint(col, mode) { x.globalCompositeOperation = mode || 'source-atop'; x.fillStyle = col; x.fillRect(0, 0, W, ch); x.globalCompositeOperation = 'source-atop'; }
    x.globalCompositeOperation = 'source-atop';
    if (f === 'ring') { g = x.createRadialGradient(184 * k, 150 * k, 2, 184 * k, 150 * k, 46 * k); g.addColorStop(0, 'rgba(255,240,150,.95)'); g.addColorStop(1, 'rgba(255,200,60,0)'); x.fillStyle = g; x.fillRect(130 * k, 100 * k, 110 * k, 100 * k); x.globalCompositeOperation = 'source-over'; x.strokeStyle = '#14162c'; x.lineWidth = 17 * k; x.beginPath(); x.moveTo(168 * k, 147 * k); x.quadraticCurveTo(184 * k, 156 * k, 199 * k, 153 * k); x.stroke(); x.strokeStyle = '#ffc928'; x.lineWidth = 11 * k; x.stroke(); x.fillStyle = '#fffbe6'; x.beginPath(); x.arc(178 * k, 149 * k, 4 * k, 0, 6.283); x.fill(); }
    if (f === 'glove') { tint('rgba(252,250,242,.82)'); x.fillStyle = '#c5371f'; x.fillRect(0, ch - 44 * k, W, 44 * k); x.fillStyle = '#14162c'; x.fillRect(0, ch - 48 * k, W, 8 * k); }
    if (f === 'cold') { tint('rgba(80,150,225,.56)'); x.strokeStyle = '#fff'; x.lineWidth = 10 * k; for (i = 0; i < 3; i++) { var a = i * Math.PI / 3 + Math.PI / 2; x.beginPath(); x.moveTo(132 * k + Math.cos(a) * 44 * k, 250 * k + Math.sin(a) * 44 * k); x.lineTo(132 * k - Math.cos(a) * 44 * k, 250 * k - Math.sin(a) * 44 * k); x.stroke(); } }
    if (f === 'crumb') { [[104, 236, 17], [156, 268, 22], [150, 214, 11], [108, 288, 13], [44, 190, 10], [112, 92, 10], [186, 244, 9]].forEach(function (d) { x.fillStyle = '#9a5a22'; x.strokeStyle = '#14162c'; x.lineWidth = 4 * k; x.beginPath(); x.arc(d[0] * k, d[1] * k, d[2] * k, 0, 6.283); x.fill(); x.stroke(); }); }
    if (f === 'knit') { x.strokeStyle = '#a5331f'; x.lineWidth = 9 * k; [[96, 190], [138, 196], [116, 240], [160, 246], [100, 286]].forEach(function (d) { x.beginPath(); x.moveTo((d[0] - 14) * k, (d[1] - 14) * k); x.lineTo((d[0] + 14) * k, (d[1] + 14) * k); x.moveTo((d[0] + 14) * k, (d[1] - 14) * k); x.lineTo((d[0] - 14) * k, (d[1] + 14) * k); x.stroke(); }); }
    if (f === 'pulse') { x.strokeStyle = '#d02a12'; x.lineWidth = 13 * k; x.beginPath(); [[30, 250], [84, 250], [108, 196], [138, 304], [160, 232], [176, 250], [232, 250]].forEach(function (d, j) { if (j) x.lineTo(d[0] * k, d[1] * k); else x.moveTo(d[0] * k, d[1] * k); }); x.stroke(); }
    if (f === 'thick') { x.strokeStyle = '#8a4f30'; x.lineWidth = 8 * k; [[92, 190], [86, 222], [96, 290]].forEach(function (d) { x.beginPath(); x.moveTo(d[0] * k, d[1] * k); x.quadraticCurveTo((d[0] + 50) * k, (d[1] - 22) * k, (d[0] + 100) * k, d[1] * k); x.stroke(); }); tint('rgba(214,112,60,.26)'); }
    x.restore();
    return c.toDataURL('image/png');
  }
  var painted = {};
  S.toyArt = S.toyArt || {}; S.toyArt.circle = PEOPLE.map(function (p) { return S.whoArt(p.w, p.ex); }).concat(['p_hand', 'p_hand2', 'p_candle']);

  S.toy('circle', function (api) {
    var el = api.el, mk = api.mk, L = api.L;
    if (api.fast) { api.wait(30).then(api.done); return; }
    var RM = MYS.ui.reduceMotion(), phase = 0, busy = false, missed = false, asked = false, stopF = null, G = {};
    var ang = 0, want = 0, rad = 0, wantRad = 0, lit = -1;
    var night = mk('div', { class: 'night' }), svg = document.createElementNS(NS, 'svg'), ring = mk('div', { class: 'ring' }), fly = mk('div', { class: 'fly' });
    svg.setAttribute('class', 'arms');
    var candle = mk('div', { class: 'candle', 'aria-hidden': 'true' }, [mk('i', { class: 'glow' }), mk('i', { class: 'flame' }), mk('i', { class: 'wick' }), mk('i', { class: 'wax' }), mk('i', { class: 'dish' })]);
    var candlePic = S.pic('p_candle', 'pic'); if (candlePic) { candle.classList.add('art'); candle.appendChild(candlePic); }
    /* 그린 손: 사람마다 한 장씩 미리 칠해 둔다. 못 받으면 선그림 */
    api.img('p_hand').then(function (im) {
      if (!im || !api.alive()) return;
      try { PEOPLE.forEach(function (p) { if (!painted[p.f]) painted[p.f] = paintHand(im, p.f); }); } catch (e) { return; }
      el.querySelectorAll('.hd.on').forEach(function (h) { h.innerHTML = handHtml(h.getAttribute('data-f'), h.getAttribute('data-flip') === '1'); });
    });
    /* 반지 손은 양쪽이 똑같은 한 손(뒤집지 않는다). 나머지는 좌우 한 쌍 */
    function handHtml(f, flip) { return painted[f] ? '<img alt="" draggable="false" src="' + painted[f] + '"' + (flip && f !== 'ring' ? ' class="flip"' : '') + '>' : handSvg(f, flip && f !== 'ring'); }
    el.appendChild(night); el.appendChild(svg); el.appendChild(ring); el.appendChild(candle); el.appendChild(fly);
    var note = mk('div', { class: 'note' }, L('반지는 하나', 'One ring'));
    var P = PEOPLE.map(function (p, i) {
      var meta = S.meta.who[p.w], b = S.bust(p.w, p.ex, 0.42);
      var h = [mk('i', { class: 'hd l' }), mk('i', { class: 'hd r' })];
      var tag = mk('span', { class: 'tg' }, L(p.ko, p.en));
      var seat = mk('button', { type: 'button', class: 'seat', 'aria-label': S.tx(meta) }, [mk('i', { class: 'halo' }), b, mk('b', { class: 'nm', text: p.w === 'jg' ? L('정각', 'Sharp') : p.w === 'ch' ? L('회장', 'Chairman') : p.w === 'cha' ? L('차 실장', 'Cha') : p.w === 'ju' ? L('바텐더', 'Bartender') : p.w === 'eh' ? L('은하', 'Eunha') : p.w === 'bom' ? L('봄', 'Bom') : L('연', 'Yeon') }), h[0], h[1], tag]);
      seat.style.setProperty('--nc', meta.c);
      ring.appendChild(seat); MYS.dev.reg('toy.circle.' + p.w, seat);
      return { d: p, e: seat, h: h, tag: tag, got: [false, false], told: false, x: 0, y: 0 };
    });
    ring.appendChild(note);
    var arms = P.map(function () {
      var a = document.createElementNS(NS, 'path'), k = document.createElementNS(NS, 'ellipse');
      a.setAttribute('class', 'arm'); k.setAttribute('class', 'knot'); svg.appendChild(a); svg.appendChild(k); return { a: a, k: k };
    });

    function layout() {
      var g = api.geo(), W = g.W, top = 56, bot = g.H - g.ph - 2, H = bot - top, w = Math.min(W, 470);
      var bs = Math.round(Math.max(54, Math.min(84, w * 0.185, H * 0.155)));
      var rx = Math.min(w * 0.355, w / 2 - 50), ry = Math.min((H - bs - 62) / 2, rx * 1.75);
      var cx = W / 2, cy = top + bs / 2 + 8 + ry + Math.max(0, (H - (2 * ry + bs + 46)) / 2);
      G = { W: W, H: g.H, cx: cx, cy: cy, rx: rx, ry: ry, bs: bs };
      el.style.setProperty('--bs', bs + 'px');
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + g.H);
      P.forEach(function (p, i) {
        var a = i * Math.PI * 2 / N; p.x = cx + Math.sin(a) * rx; p.y = cy - Math.cos(a) * ry;
        p.e.style.left = p.x + 'px'; p.e.style.top = p.y + 'px';
      });
      P.forEach(function (p, i) {
        var q = P[(i + 1) % N], mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, ox = cx + (mx - cx) * 1.16, oy = cy + (my - cy) * 1.16;
        arms[i].a.setAttribute('d', 'M' + p.x + ' ' + (p.y + bs * 0.3) + 'Q' + ox + ' ' + (oy + bs * 0.34) + ' ' + q.x + ' ' + (q.y + bs * 0.3));
        arms[i].k.setAttribute('cx', (p.x + 2 * ox + q.x) / 4); arms[i].k.setAttribute('cy', (p.y + bs * 0.3 + 2 * (oy + bs * 0.34) + q.y + bs * 0.3) / 4);
        arms[i].k.setAttribute('rx', bs * 0.11); arms[i].k.setAttribute('ry', bs * 0.085);
      });
      /* 짐표가 서로·화면 밖과 겹치지 않게 */
      var ws = P.map(function (p) { return p.tag.offsetWidth || 90; }), dx = P.map(function () { return 0; });
      var over = (ws[3] + ws[4]) / 2 + 6 - Math.abs(P[3].x - P[4].x);
      if (over > 0) { dx[3] = over / 2; dx[4] = -over / 2; }
      P.forEach(function (p, i) {
        var l = p.x + dx[i] - ws[i] / 2, rr = l + ws[i];
        if (l < 4) dx[i] += 4 - l; else if (rr > W - 4) dx[i] -= rr - (W - 4);
        p.tag.style.left = 'calc(50% + ' + dx[i] + 'px)';
      });
      /* 반지 쪽지: 동그라미 한가운데(다 돌면 돌아와 서는 촛불의 바로 아래) — 얼굴·손·짐표를 하나도 가리지 않는 자리 */
      var chh = Math.round(Math.max(66, Math.min(96, bs * 1.2))); el.style.setProperty('--ch', chh + 'px');
      note.style.left = G.cx + 'px'; note.style.top = G.cy + 8 + chh * (candlePic ? 0.8 : 0.45) + 'px';
      draw();
    }
    function cpos() { return { x: G.cx + Math.sin(ang) * G.rx * 0.46 * rad, y: G.cy - Math.cos(ang) * G.ry * 0.44 * rad + 6 }; }
    function draw() {
      var c = cpos();
      candle.style.transform = 'translate(' + c.x + 'px,' + c.y + 'px)';
      var lx = c.x + Math.sin(ang) * G.rx * 0.34 * rad, ly = c.y - Math.cos(ang) * G.ry * 0.34 * rad;
      el.style.setProperty('--cx', lx + 'px'); el.style.setProperty('--cy', ly + 'px');
    }

    function give(to, side, from) {
      var p = P[to]; if (p.got[side]) return; p.got[side] = true;
      var slot = p.h[side], flip = side === 0, html = handHtml(p.d.f, flip);
      slot.setAttribute('data-f', p.d.f); slot.setAttribute('data-flip', flip ? '1' : '0');
      var a = P[from], f = mk('i', { class: 'flyh' }); f.innerHTML = html; fly.appendChild(f);
      var tx = p.x + (side ? 1 : -1) * G.bs * 0.5, ty = p.y + G.bs * 0.2;
      f.style.left = tx + 'px'; f.style.top = ty + 'px';
      var land = function () {
        f.remove(); if (!api.alive()) return;
        slot.innerHTML = html; slot.classList.add('on'); p.tag.classList.add('on');
        anim(slot, [{ transform: 'scale(1.7)' }, { transform: 'scale(.85)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
        api.sfx('clasp');
        if (p.got[0] && p.got[1]) { p.e.classList.add('full'); check(); }
      };
      var an = RM ? null : anim(f, [{ transform: 'translate(' + (a.x - tx) + 'px,' + (a.y - ty) + 'px) scale(.5)', opacity: 0.2 }, { transform: 'translate(' + (a.x - tx) / 2 + 'px,' + ((a.y - ty) / 2 - 22) + 'px) scale(1.35)', opacity: 1, offset: 0.55 }, { transform: 'none', opacity: 1 }], { duration: 440, easing: 'ease-in-out' });
      if (an) an.onfinish = land; else land();
    }
    function touchLit(i) {
      var p = P[i]; p.e.classList.add('seen'); if (i === 1) note.classList.add('seen');
      if (p.told) return; p.told = true; api.sfx('candle', count()); api.vib(8);
      /* 이 사람이 양옆에서 느낀 것 → 양옆 사람에게 붙는다 */
      var cw = (i + 1) % N, ccw = (i + N - 1) % N;
      give(cw, 0, i); give(ccw, 1, i);
      el.style.setProperty('--amb', String(count() / N));
    }
    function count() { return P.filter(function (p) { return p.told; }).length; }
    function full() { return P.every(function (p) { return p.got[0] && p.got[1]; }); }
    function check() {
      if (asked || !full()) return; asked = true; phase = 1; el.classList.add('all'); api.sfx('tag'); if (!start) wantRad = 0;
      api.hint('양손이 똑같을 수 없는 사람은?', 'Who can\u2019t have two hands the same?');
    }
    function setLit(i) {
      if (i === lit) return; if (lit >= 0) P[lit].e.classList.remove('lit');
      note.classList.toggle('on', i === 1);
      lit = i; if (i >= 0) { P[i].e.classList.add('lit'); touchLit(i); }
    }

    api.raf(function () {
      if (phase > 1) return;
      var d = Math.atan2(Math.sin(want - ang), Math.cos(want - ang));
      ang += d * (RM ? 1 : 0.34); rad += (wantRad - rad) * (RM ? 1 : 0.22); draw();
      if (rad > 0.7) { var i = ((Math.round(ang / (Math.PI * 2 / N)) % N) + N) % N, off = Math.abs(Math.atan2(Math.sin(ang - i * Math.PI * 2 / N), Math.cos(ang - i * Math.PI * 2 / N))); if (off < 0.34) setLit(i); }
    });

    function local(e) { var r = el.getBoundingClientRect(), k = r.width / el.clientWidth || 1; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; }
    function aim(pt) { want = Math.atan2((pt.x - G.cx) / G.rx, -(pt.y - G.cy) / G.ry); wantRad = 1; }
    function seatAt(pt) { var best = -1, bd = G.bs * 0.82; P.forEach(function (p, i) { var d = Math.hypot(pt.x - p.x, pt.y - p.y - G.bs * 0.14); if (d < bd) { bd = d; best = i; } }); return best; }
    var start = null, moved = false;
    api.on(el, 'pointerdown', function (e) {
      if (busy || phase > 1 || e.target.className === 's1-help') return;
      if (stopF) { stopF(); stopF = null; }
      start = local(e); moved = false; try { el.setPointerCapture(e.pointerId); } catch (x) {}
      candle.classList.add('held');
      if (seatAt(start) < 0) aim(start);
    });
    api.on(el, 'pointermove', function (e) {
      if (!start || busy) return; var pt = local(e);
      if (!moved && Math.hypot(pt.x - start.x, pt.y - start.y) > 12) moved = true;
      if (moved) aim(pt);
    });
    api.on(el, 'pointerup', function (e) {
      if (!start) return; candle.classList.remove('held'); var pt = local(e), i = seatAt(pt), was = moved; start = null; if (phase === 1) wantRad = 0;
      if (busy || was || i < 0) return;
      tapSeat(i);
    });
    api.on(el, 'pointercancel', function () { start = null; candle.classList.remove('held'); });
    function tapSeat(i) {
      var p = P[i];
      if (!(p.got[0] && p.got[1])) { want = i * Math.PI * 2 / N; wantRad = 1; anim(p.e, [{ scale: '1' }, { scale: '1.08' }, { scale: '1' }], { duration: 240 }); return; }
      want = i * Math.PI * 2 / N; wantRad = 1; guess(i);
    }
    function guess(i) {
      if (busy || phase > 1) return;
      if (i === 1) { reveal(); return; }
      busy = true; api.sfx('nope'); api.vib([12, 40, 12]); if (!missed) { missed = true; api.miss(); }
      var p = P[i]; p.e.classList.add('no');
      var say = p.d.w === 'yeon' ? ['yeon', 'bright', '장갑은 원래 두 짝이에요!', 'Gloves come in pairs!'] : p.d.w === 'ju' ? ['ju', 'cool', '두 손 다 찹니다.', 'Both my hands are cold.'] : ['bom', 'wait', '두 손이 똑같네요. 이상할 게 없죠.', 'Two matching hands. Nothing odd.'];
      api.wait(380).then(function () { el.classList.add('mute'); api.unhint(); return api.say(say[0], say[1], say[2], say[3]); }).then(function () {
        if (!api.alive()) return; el.classList.remove('mute'); p.e.classList.remove('no'); busy = false;
        if (asked) api.hint('양손이 똑같을 수 없는 사람은?', 'Who can\u2019t have two hands the same?'); else hint0();
      });
    }

    /* 정답: 반지 손 두 짐표만 함께 빛난다(같은 손을 둘에게 쥐여 줬다) → 비어 있던 손이 쪽지를 들고 회장 등으로 */
    function reveal() {
      phase = 2; busy = true; api.unhint(); api.help(null);
      var cha = P[1], ch = P[0], eh = P[2], bs = G.bs;
      el.classList.add('solve'); cha.e.classList.add('hero'); ch.e.classList.add('wit'); eh.e.classList.add('wit');
      note.classList.remove('on'); note.classList.remove('seen'); api.sfx('merge'); api.vib(14);
      /* 누가 그 손을 느꼈는지: 회장 → 차 실장의 왼쪽 손, 은하 → 오른쪽 손 */
      [ch, eh].forEach(function (w, s) {
        var tx = cha.x + (s ? 1 : -1) * bs * 0.5, ty = cha.y + bs * 0.22, path = document.createElementNS(NS, 'path');
        path.setAttribute('class', 'link'); path.setAttribute('pathLength', '1');
        path.setAttribute('d', 'M' + w.x + ' ' + w.y + 'Q' + ((w.x + tx) / 2) + ' ' + (Math.max(w.y, ty) + bs * (s ? 0.55 : 0.7)) + ' ' + tx + ' ' + ty);
        svg.appendChild(path);
      });
      api.wait(260).then(function () {
        if (!api.alive()) return; cha.e.classList.add('both'); api.sfx('tagon'); api.vib(30);
        return api.wait(850);
      }).then(function () {
        if (!api.alive()) return;
        var art = S.pic('p_hand2', 'pic'), free = mk('i', { class: 'freehand' + (art ? ' art' : '') });
        var w = Math.round(Math.max(104, Math.min(150, bs * 1.7))), h = art ? w * 420 / 301 : w;
        var tx = ch.x - bs * 0.12, ty = ch.y + bs * 0.56, x0 = cha.x + bs * 0.3, y0 = cha.y + bs * 0.55;
        if (art) { free.appendChild(art); free.appendChild(mk('b', { text: L('10분', '10 min') })); free.style.left = (tx - w * 0.23) + 'px'; free.style.top = (ty - h * 0.14) + 'px'; }
        else { free.innerHTML = handSvg('plain', false); free.style.left = tx + 'px'; free.style.top = ty + 'px'; }
        free.style.width = w + 'px'; free.style.height = h + 'px';
        if (art) free.style.transform = 'rotate(20deg)';
        fly.appendChild(free); api.sfx('swish');
        if (!RM) anim(free, [{ transform: 'translate(' + (x0 - tx) + 'px,' + (y0 - ty) + 'px) rotate(28deg) scale(.45)', opacity: 0 }, { opacity: 1, offset: 0.18 }, { transform: 'translate(' + bs * 0.45 + 'px,' + bs * 0.5 + 'px) rotate(24deg) scale(1.1)', offset: 0.7 }, { transform: 'translate(-6px,-8px) rotate(12deg) scale(.95)', offset: 0.9 }, { transform: 'rotate(20deg)', opacity: 1 }], { duration: 640, easing: 'cubic-bezier(.45,.05,.3,1)' });
        return api.wait(RM ? 60 : 610).then(function () {
          if (!api.alive()) return;
          if (!art) { var slip = mk('i', { class: 'slip' }, [mk('b', { text: L('10분', '10 min') }), mk('s'), mk('s')]); slip.style.left = tx + 'px'; slip.style.top = ty + 'px'; fly.appendChild(slip); }
          ch.e.classList.add('slapped'); api.sfx('paper'); api.vib(22);
          return api.wait(900).then(api.done);
        });
      });
    }

    var kbI = -1;
    api.on(document, 'keydown', function (e) {
      if (busy || phase > 1) return; var k = e.key;
      if (k === 'ArrowRight' || k === 'ArrowDown') kbI = (kbI + 1) % N;
      else if (k === 'ArrowLeft' || k === 'ArrowUp') kbI = (kbI + N - 1) % N;
      else if ((k === 'Enter' || k === ' ') && kbI >= 0) { e.preventDefault(); tapSeat(kbI); return; }
      else return;
      e.preventDefault(); if (stopF) { stopF(); stopF = null; } want = kbI * Math.PI * 2 / N; wantRad = 1;
    });
    function hint0() { api.hint('촛불을 끌어 한 바퀴 돌려 보세요', 'Drag the candle all the way round'); }
    api.bus('s1:layout', layout);
    layout(); hint0();
    api.wait(500).then(function () {
      if (start || count() || phase) return;
      var pts = [], k; for (k = 0; k <= 4; k++) { var a = k * 0.55; pts.push([(G.cx + Math.sin(a) * G.rx * 0.46 * (k ? 1 : 0)) / G.W, (G.cy - Math.cos(a) * G.ry * 0.44 * (k ? 1 : 0)) / G.H]); }
      stopF = S.finger(el, pts, { ms: 1500, loop: 5 });
    });
    api.help(function () {
      if (phase > 1) return;
      P.forEach(function (p, i) { if (!p.told) { p.e.classList.add('seen'); touchLit(i); } });
      note.classList.add('seen', 'on'); want = Math.PI * 2 / N; wantRad = 1; busy = true;
      setTimeout(function () { if (api.alive()) { busy = false; reveal(); } }, 1400);
    });
  });
})();
