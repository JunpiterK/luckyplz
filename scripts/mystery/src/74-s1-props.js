/* 10분 사건부 시즌 1 — 소품 덧그림(S.propKit)과 순찰 도장(S.propStamps).
   손글씨 숫자(S.pen)는 여기 한 곳뿐이다: 눌린 숫자(boast)·구겨진 쪽지(page)·겹치기 놀이(overlay)가 같은 획을 쓴다
   — '획 하나까지 같다'가 이 이야기의 증거다.
   sfx: stamp = 도장 쾅(이미 있음) */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.toy) return;
  var el = S.el, K = S.propKit = S.propKit || {}, uid = 0;
  var INK = '#14162c', PAPER = '#f3e9d2', RED = '#c5371f', LAMP = '#f2b441';

  /* ── 손글씨 ── 글자 칸: 폭 adv, 높이 100(밑줄 90). 흔들림은 자리 번호로 정해져 같은 글은 언제나 같은 획이다 */
  var G = {
    '0': [56, 'M27 9 C11 9 7 33 8 52 C9 76 16 90 27 89 C42 88 47 64 46 43 C45 22 38 6 22 11'],
    '1': [42, 'M7 26 Q18 20 27 8 Q25 46 21 90'],
    '2': [56, 'M10 27 C13 5 46 2 45 25 C44 44 24 62 7 87 C20 81 35 90 50 82'],
    '3': [54, 'M11 17 C24 3 47 7 42 26 C38 40 26 44 17 46 C35 40 49 54 44 72 C38 91 17 94 6 81'],
    '4': [56, 'M33 9 C25 30 15 48 6 63 L50 60 M39 36 C36 56 35 72 34 92'],
    '5': [54, 'M44 11 L17 13 L13 46 C26 36 47 41 45 64 C43 86 21 96 6 82'],
    '6': [54, 'M39 9 C19 22 8 45 9 66 C10 94 45 93 45 67 C45 45 18 43 10 61'],
    '7': [52, 'M7 15 C20 10 34 13 47 10 C35 33 24 62 20 91'],
    '8': [54, 'M28 46 C6 39 10 8 29 8 C49 8 46 37 28 46 C3 56 5 91 25 90 C49 90 51 57 28 46'],
    '9': [54, 'M43 25 C41 3 9 5 9 29 C9 53 41 53 43 25 C44 50 40 72 33 92'],
    '.': [24, 'M9 85 L11 88'],
    ':': [28, 'M14 36 L15 39 M10 68 L11 71'],
    ' ': [30, '']
  };
  S.pen = {
    width: function (s, h) { var w = 0, i; for (i = 0; i < s.length; i++) w += (G[s.charAt(i)] || G[' '])[0]; return w * h / 100; },
    /* x,y = 왼쪽 위, h = 글자 높이. o: {color, sw, cls, dx, dy} */
    g: function (s, x, y, h, o) {
      o = o || {}; var k = h / 100, at = 0, out = '', i, c, q;
      for (i = 0; i < s.length; i++) {
        c = s.charAt(i); q = G[c] || G[' '];
        if (q[1]) out += '<path pathLength="1" style="--i:' + i + '" transform="translate(' + (at + 6) + ' ' + (((i * 53) % 5) - 2) * 1.2 + ') rotate(' + (((i * 37 + s.charCodeAt(i)) % 7) - 3) * 0.9 + ' 26 50) skewX(-7)" d="' + q[1] + '"/>';
        at += q[0];
      }
      return '<g class="' + (o.cls || 'pen') + '" transform="translate(' + (x + (o.dx || 0)) + ' ' + (y + (o.dy || 0)) + ') scale(' + k + ')" fill="none" stroke="' + (o.color || INK) + '" stroke-width="' + (o.sw || 7) + '" stroke-linecap="round" stroke-linejoin="round">' + out + '</g>';
    }
  };
  /* 눌린 숫자의 자리(300×400 종이 위) — boast 와 overlay 가 같이 쓴다 */
  var NUM = '12.31  23:32:00', NH = 30;
  var P = S.sheet = { NUM: NUM, NH: NH, x: Math.round(150 - S.pen.width(NUM, NH) / 2), y: 316 };
  /* 음각: 왼쪽 위 안벽은 그늘, 오른쪽 아래 안벽은 빛을 받는다. faint 0~1 */
  P.pressed = function (faint) {
    var a = faint ? 0.62 : 1;
    return '<g class="pressed" opacity="' + a + '">' +
      S.pen.g(NUM, P.x, P.y, NH, { color: '#fffdf2', sw: 9.5, dx: 1.25, dy: 1.5, cls: 'hi' }) +
      S.pen.g(NUM, P.x, P.y, NH, { color: '#6f5c3b', sw: 9.5, dx: -1.15, dy: -1.3, cls: 'lo' }) +
      S.pen.g(NUM, P.x, P.y, NH, { color: '#d9c9a2', sw: 7.5, cls: 'core' }) + '</g>';
  };

  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function txt(x, y, s, size, o) {
    o = o || {};
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" text-anchor="' + (o.a || 'middle') + '" fill="' + (o.c || INK) + '"' +
      (o.r ? ' font-weight="400" class="r"' : '') + (o.op ? ' opacity="' + o.op + '"' : '') + (o.ls ? ' letter-spacing="' + o.ls + '"' : '') +
      (o.len ? ' textLength="' + o.len + '" lengthAdjust="spacingAndGlyphs"' : '') + (o.tf ? ' transform="' + o.tf + '"' : '') + '>' + esc(s) + '</text>';
  }
  /* 긴 말은 폭에 맞춰 눌러 담는다(영어·작은 화면) */
  function fit(x, y, s, size, max, o) { o = o || {}; var est = 0, i; for (i = 0; i < s.length; i++) est += (s.charCodeAt(i) > 0x2e80 ? 0.95 : s.charAt(i) === ' ' ? 0.3 : 0.55) * size; if (est > max) o.len = max; return txt(x, y, s, size, o); }

  function svg(w, h, body, cls) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" class="s1p ' + (cls || '') + '" aria-hidden="true">' + body + '</svg>'; }

  /* 손으로 자른 종이: 가장자리가 살짝 울고, 결과 얼룩이 있다. o: {seed, fill, jag, crumple, alpha} */
  function paper(x, y, w, h, o) {
    o = o || {}; var r = MYS.rng.mulberry32(o.seed || 7), j = o.jag == null ? 2.2 : o.jag, pts = [], i, n, id = 's1pg' + (++uid);
    function side(x0, y0, x1, y1) { var len = Math.hypot(x1 - x0, y1 - y0); n = Math.max(2, Math.round(len / 18)); for (i = 0; i < n; i++) pts.push([x0 + (x1 - x0) * i / n + (r() - 0.5) * j, y0 + (y1 - y0) * i / n + (r() - 0.5) * j]); }
    side(x, y, x + w, y); side(x + w, y, x + w, y + h); side(x + w, y + h, x, y + h); side(x, y + h, x, y);
    var d = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L') + 'Z';
    var s = '<defs><radialGradient id="' + id + 'v" cx="38%" cy="30%" r="85%"><stop offset="0" stop-color="#fff8e6" stop-opacity=".75"/><stop offset=".6" stop-color="#fff3d8" stop-opacity="0"/><stop offset="1" stop-color="#8a6a34" stop-opacity=".34"/></radialGradient>' +
      '<filter id="' + id + 'n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" seed="' + (o.seed || 7) + '" result="t"/><feColorMatrix type="matrix" values="0 0 0 0 .36  0 0 0 0 .26  0 0 0 0 .12  0 0 0 -1.5 .9"/></filter>' +
      '<clipPath id="' + id + 'c"><path d="' + d + '"/></clipPath></defs>';
    s += '<g opacity="' + (o.alpha == null ? 1 : o.alpha) + '"><path d="' + d + '" fill="' + (o.fill || PAPER) + '"/><g clip-path="url(#' + id + 'c)">';
    s += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" filter="url(#' + id + 'n)" opacity=".38"/>';
    if (o.crumple) {
      for (i = 0; i < 34; i++) {
        var cx = x + r() * w, cy = y + r() * h, a = r() * 6.28, l = 24 + r() * 70, lt = r() > 0.5;
        s += '<path d="M' + cx.toFixed(1) + ' ' + cy.toFixed(1) + 'l' + (Math.cos(a) * l).toFixed(1) + ' ' + (Math.sin(a) * l).toFixed(1) + 'l' + ((r() - 0.5) * 50).toFixed(1) + ' ' + ((r() - 0.3) * 40).toFixed(1) + 'z" fill="' + (lt ? '#fffaf0' : '#7a5c2a') + '" opacity="' + (lt ? 0.34 : 0.11) + '"/>';
        s += '<path d="M' + cx.toFixed(1) + ' ' + cy.toFixed(1) + 'l' + (Math.cos(a) * l).toFixed(1) + ' ' + (Math.sin(a) * l).toFixed(1) + '" stroke="#6d5228" stroke-width=".6" opacity=".3"/>';
      }
    }
    s += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="url(#' + id + 'v)"/></g><path d="' + d + '" fill="none" stroke="#6b5230" stroke-width="1.1" opacity=".7"/></g>';
    return s;
  }
  S.paperSvg = paper;

  /* ── 악보 ── */
  function staff(y, x0, x1) { var s = '', i; for (i = 0; i < 5; i++) s += '<path d="M' + x0 + ' ' + (y + i * 6) + 'H' + x1 + '" stroke="#3b3a4c" stroke-width=".75" opacity=".75"/>'; return s; }
  function notes(y, x0, x1, seed) {
    var r = MYS.rng.mulberry32(seed), s = '', x = x0, k = 0;
    while (x < x1) {
      var st = 1 + Math.floor(r() * 7), ny = y + st * 3, up = st > 3;
      s += '<ellipse cx="' + x.toFixed(1) + '" cy="' + ny + '" rx="3.7" ry="2.8" fill="' + INK + '" transform="rotate(-20 ' + x.toFixed(1) + ' ' + ny + ')"/><path d="M' + (up ? x + 3.3 : x - 3.3).toFixed(1) + ' ' + ny + 'v' + (up ? -17 : 17) + '" stroke="' + INK + '" stroke-width="1.1"/>';
      if (++k % 4 === 0) { x += 9; s += '<path d="M' + x.toFixed(1) + ' ' + y + 'v24" stroke="#3b3a4c" stroke-width=".9"/>'; x += 9; } else x += 12 + r() * 6;
    }
    return s;
  }
  function clef(x, y) { return '<path transform="translate(' + x + ' ' + y + ')" d="M7 31c-4 3-9-1-6-4m6 4c4-2 2-9 0-18S4-4 9-8s5 6-1 11-9 10-6 15 13 5 14-1-7-9-11-5-1 8 2 7" fill="none" stroke="' + INK + '" stroke-width="1.7" stroke-linecap="round"/>'; }
  /* 마지막 장(눌린 숫자가 있는 악보) — 300×400 */
  S.lastPage = function (o) {
    o = o || {}; var s = o.art ? '' : paper(8, 6, 284, 388, { seed: 31 }), i;
    if (!o.art) {
      for (i = 0; i < 4; i++) s += staff(46 + i * 58, 24, 276) + clef(27, 46 + i * 58) + notes(46 + i * 58, 52, i === 3 ? 214 : 262, 40 + i);
      s += '<path d="M236 220v24M242 220v24" stroke="' + INK + '" stroke-width="1"/><path d="M242 220v24" stroke="' + INK + '" stroke-width="3.6"/>' + txt(259, 262, 'Fine', 15, { r: 1 });
      s += txt(150, 28, S.L('10분만 · 마지막 장', 'Just Ten Minutes · last page'), 13, { r: 1, op: 0.75 });
    }
    return s + P.pressed(o.faint);
  };

  function add(box, html) { var w = el('div', { class: 's1p-w' }); w.innerHTML = html; box.appendChild(w); return w; }

  K.boast = function (box, im) {
    add(box, svg(300, 400, S.lastPage({ art: !!im }), 'boast'));
    box.appendChild(el('i', { class: 's1p-rake', 'aria-hidden': 'true' }));
  };

  /* ── 속도 손잡이 ── 황동 판(p_lever, 3:4)의 홈을 손잡이(p_handle)가 오르내린다. 소품 lever 와 6화 놀이 lever 가 같이 쓴다.
     host = 3:4 비율의 상자. set(k): 1 = 토끼(빠름) … 0 = 거북이(제 걸음) */
  S.leverArt = function (host, noPlate) {
    var a = S.url('p_lever'), b = S.url('p_handle'), q = 0.62, h; if (!a || !b) return null;
    if (!noPlate) host.appendChild(el('img', { class: 's1p-plate', alt: '', src: a, draggable: 'false' }));
    host.appendChild(h = el('img', { class: 's1p-hd', alt: '', src: b, draggable: 'false' }));
    h.style.cssText = 'left:' + (338 - 159 * q) / 6.6 + '%;top:' + (596 - 449 * q) / 8.8 + '%;width:' + q * 100 + '%;transform-origin:' + 159 / 6.6 + '% ' + 449 / 8.8 + '%';
    return { h: h, set: function (k) { h.style.transform = 'translateY(' + (-k * 288 / (880 * q) * 100).toFixed(2) + '%) rotate(' + (20 - 40 * k).toFixed(1) + 'deg)'; } };
  };
  K.lever = function (box, im) {
    if (!im) return; var hare = (S.stage.propArg || [])[0] === 'hare', v = S.leverArt(box, true); if (!v) return;
    v.set(0); if (!hare) return;
    void v.h.offsetWidth; v.h.style.transition = 'transform .26s .42s cubic-bezier(.5,0,.3,1.5)'; v.set(1);     // 거북이에 있던 손잡이가 토끼로 탁
  };

  /* 밀랍 봉인: 시곗바늘 도장 */
  function seal() {
    return '<path d="M-6 4L-16 44l9-5 5 10 8-42M6 4L20 42l-11-3-3 10L-2 6" fill="#8d2a1b" stroke="#4d140b" stroke-width="1"/>' +
      '<path d="M0-30c14-3 22 5 28 13s2 18-2 26-13 17-25 18-19-5-27-12S-33-6-26-15-13-28 0-30z" fill="' + RED + '" stroke="#6b170c" stroke-width="1.6"/><circle r="19" fill="none" stroke="#8d2413" stroke-width="2.4"/><path d="M-19-6A20 20 0 0 1 4-20" fill="none" stroke="#ef8b6e" stroke-width="2" stroke-linecap="round"/>' +
      '<circle r="10" fill="none" stroke="#f2b49a" stroke-width="1.4"/><path d="M0-7V0l6 3" fill="none" stroke="#f7c9b4" stroke-width="1.8" stroke-linecap="round"/>';
  }
  K.score = function (box, im) {
    var s = '', named = box.getAttribute('data-named');
    if (im) {   /* 그림 속 표지는 살짝 기울어 있다: 글·끈·봉인을 그 면의 기울기에 맞춰 얹는다 */
      var ko = S.lang() === 'ko';
      s = '<g transform="matrix(.9945 -.1045 .088 .996 161 205)">' + txt(4, -72, S.L('피아노 독주를 위한', 'for solo piano'), 11.5, { r: 1, op: 0.8 });
      s += fit(4, -30, S.L('「10분만」', '“Just Ten Minutes”'), ko ? 37 : 21, 158) + '<path d="M-40 -14q22 -8 44 0t44 0" fill="none" stroke="' + RED + '" stroke-width="1.5"/>';
      s += txt(4, 12, S.L('작곡  천 회장', 'by Chairman Cheon'), ko ? 16 : 14);
      /* 끝 장면(named): 붉은 줄 하나로 도둑의 이름을 지우고, 진짜 이름을 적는다 */
      if (named) s += '<path class="cross" pathLength="1" d="' + (ko ? 'M-48 9q24 -7 52 -3t50 -5' : 'M-62 9q30 -7 66 -3t62 -5') + '" fill="none" stroke="' + RED + '" stroke-width="3" stroke-linecap="round"/><g class="truth">' + txt(6, 44, S.L('문한결', 'Moon Han-gyeol'), ko ? 27 : 19.5, { c: RED, tf: 'rotate(-3 6 40)' }) + '</g>';
      var tw2 = 'M-86 62C-40 57 20 66 85 58';
      if (!named) s += '<path d="' + tw2 + '" fill="none" stroke="#2a1508" stroke-width="4" opacity=".3" transform="translate(1.6 3)"/><path d="' + tw2 + '" fill="none" stroke="#8d2a1b" stroke-width="3"/><path d="' + tw2 + '" fill="none" stroke="#e0a184" stroke-width=".9" stroke-dasharray="3 5"/>';
      s += named ? '</g>' : '<g transform="translate(34 61) scale(.74)">' + seal() + '</g></g>';
      add(box, svg(300, 400, s, 'score' + (named ? ' named' : ''))); return;
    }
    if (!im) {
      s += paper(14, 10, 272, 380, { seed: 11, fill: '#efe2c2' });
      s += '<rect x="30" y="27" width="240" height="346" fill="none" stroke="' + INK + '" stroke-width="2.4"/><rect x="36" y="33" width="228" height="334" fill="none" stroke="' + INK + '" stroke-width=".8"/>';
      s += staff(286, 56, 244) + clef(60, 286) + notes(286, 88, 236, 5) + staff(326, 56, 244) + notes(326, 68, 236, 9);
    }
    s += txt(150, 84, S.L('피아노 독주를 위한', 'for solo piano'), 13, { r: 1, op: 0.75 });
    s += fit(150, 144, S.L('「10분만」', '“Just Ten Minutes”'), S.lang() === 'ko' ? 46 : 27, 212);
    s += '<path d="M90 164q30 -9 60 0t60 0" fill="none" stroke="' + RED + '" stroke-width="1.6"/><circle cx="150" cy="164" r="3" fill="' + RED + '"/>';
    s += txt(150, 198, S.L('작곡  천 회장', 'by Chairman Cheon'), 19);
    /* 봉인 끈 */
    var tw = 'M14 250C90 242 200 258 286 246M196 10C190 130 204 268 194 390';
    s += '<path d="' + tw + '" fill="none" stroke="#2a1508" stroke-width="5" opacity=".28" transform="translate(2 4)"/><path d="' + tw + '" fill="none" stroke="#8d2a1b" stroke-width="3.6"/><path d="' + tw + '" fill="none" stroke="#e0a184" stroke-width="1" stroke-dasharray="3 5"/>';
    s += '<g transform="translate(195 250) scale(.92)">' + seal() + '</g>';
    add(box, svg(300, 400, s, 'score'));
  };

  K.named = function (box, im) { box.setAttribute('data-named', '1'); K.score(box, im); };

  K.note = function (box, im) {
    var ko = S.lang() === 'ko', s = '<g transform="rotate(-3 150 200)">';
    if (!im) s += paper(26, 108, 248, 184, { seed: 23, jag: 7 }) + '<path d="M108 96l86 -4 3 30 -88 4z" fill="#e6d3a0" opacity=".82"/><path d="M108 96l86 -4 3 30 -88 4z" fill="none" stroke="#a78d52" stroke-width=".7"/>' +
      '<path d="M50 186H250M50 232H250" stroke="#7c93b8" stroke-width=".8" opacity=".55"/>';
    /* 그림 종이는 위쪽 반만 매끈하다(59~243 × 84~196) — 글은 그 안에만 */
    s += '<g class="hand" transform="skewX(-6)">' + (im ? (ko ? txt(166, 140, '10분, 준비 끝.', 26, { c: '#1f3568' }) + txt(198, 180, '— 루바토', 20, { c: '#1f3568' })
      : txt(164, 122, 'Ten minutes:', 25, { c: '#1f3568' }) + txt(158, 151, 'ready.', 25, { c: '#1f3568' }) + txt(192, 183, '— Rubato', 18, { c: '#1f3568' }))
      : ko ? txt(170, 178, '10분, 준비 끝.', 32, { c: '#1f3568' }) + txt(226, 250, '— 루바토', 25, { c: '#1f3568' })
      : txt(170, 160, 'Ten minutes:', 30, { c: '#1f3568' }) + txt(174, 204, 'ready.', 30, { c: '#1f3568' }) + txt(228, 252, '— Rubato', 24, { c: '#1f3568' })) + '</g></g>';
    add(box, svg(300, 400, s, 'note'));
  };

  K.page = function (box, im) {
    var s = '', ink = '#24264a', h = 25;
    if (!im) s += paper(10, 66, 280, 268, { seed: 57, jag: 6, crumple: 1 });
    var px = im ? 57 : 34, dy = im ? 10 : 0;
    s += S.pen.g('23:22:00', px, 108 + dy, h, { color: ink, sw: 6.5 }) + fit(im ? 170 : 188, 130 + dy, S.L('불을 끈다', 'lights out'), 21, im ? 78 : 90, { a: 'start', c: ink });
    s += S.pen.g('600', px, 176 + dy, h, { color: ink, sw: 6.5 }) + txt(px + S.pen.width('600', h) + 8, 198 + dy, S.L('박', 'beats'), 22, { a: 'start', c: ink });
    /* 별 줄: 긴 한 줄이라 숫자를 조금 줄인다 — 획 모양은 눌린 숫자와 같다 */
    var h3 = im ? 21 : 22, x3 = im ? 54 : 28, w3 = S.pen.width(NUM, h3);
    s += S.pen.g(NUM, x3, 250 + dy, h3, { color: ink, sw: 6.5 }) + txt(x3 + w3 + 8, 270 + dy, S.L('별', 'star'), im ? 20 : 22, { a: 'start', c: ink });
    s += '<path d="M' + x3 + ' ' + (284 + dy) + 'q' + (w3 / 2) + ' 8 ' + (w3 + 34) + ' -3" fill="none" stroke="' + RED + '" stroke-width="2.4" stroke-linecap="round"/>';
    add(box, svg(300, 400, s, 'page'));
  };

  /* ── 순찰 카드 ── 소품(card)과 6화 returns 가 같은 카드를 쓴다 */
  var CARD = S.card = { times: ['23:01:40', '23:13:20', '23:25:00', '23:36:40', '23:48:20'], y: function (i, art) { return art ? 150.8 + i * 45.6 : 134 + i * 50; }, sx: 226, ax: 212 };
  CARD.svg = function (o) {
    o = o || {}; var s = '', i, y;
    if (!o.art) s += paper(14, 8, 272, 384, { seed: 71, jag: 1.4, fill: '#f0e4c4' }) + '<circle cx="150" cy="28" r="8" fill="#14162c"/><circle cx="150" cy="28" r="12" fill="none" stroke="#a5672f" stroke-width="3"/>';
    if (o.art) {
      s += txt(150, 105, S.L('야간 순찰 카드', 'NIGHT ROUND CARD'), S.lang() === 'ko' ? 21 : 17.5) + txt(150, 121.5, S.L('정각 · 10분마다 한 번', 'Sharp · once every ten minutes'), 11.5, { r: 1, op: 0.85 });
    } else {
      s += txt(150, 68, S.L('야간 순찰 카드', 'NIGHT ROUND CARD'), S.lang() === 'ko' ? 23 : 19);
      s += txt(150, 89, S.L('정각 · 10분마다 한 번', 'Sharp · once every ten minutes'), 14.5, { r: 1, op: 0.8 });
      s += '<path d="M32 101H268M32 105H268" stroke="' + INK + '" stroke-width="1.2"/>';
    }
    for (i = 0; i < 5; i++) {
      y = CARD.y(i, o.art);
      if (!o.art) s += '<path d="M32 ' + (y + 25) + 'H268" stroke="' + INK + '" stroke-width=".7" opacity=".35"/>' + txt(44, y + 6, String(i + 1), 14, { r: 1, op: 0.6 });
      s += '<text class="tm" data-i="' + i + '" x="' + (o.art ? 55 : 66) + '" y="' + (y + 9) + '" font-size="26" fill="#1f3568" letter-spacing=".5">' + (o.times || CARD.times)[i] + '</text>';
    }
    return s;
  };
  CARD.stamp = function () { return '<rect x="-33" y="-18" width="66" height="36" rx="4" fill="rgba(197,55,31,.07)" stroke="' + RED + '" stroke-width="3.6"/><rect x="-28.5" y="-13.5" width="57" height="27" rx="2" fill="none" stroke="' + RED + '" stroke-width="1"/>' + txt(0, 7.5, S.L('늦음', 'LATE'), S.lang() === 'ko' ? 21 : 19, { c: RED, ls: 1 }); };
  K.card = function (box, im) {
    var s = CARD.svg({ art: !!im }), i;
    for (i = 0; i < 5; i++) s += '<g transform="translate(' + (im ? CARD.ax : CARD.sx) + ' ' + CARD.y(i, !!im) + ') rotate(' + [-9, 6, -4, 10, -7][i] + ')" opacity=".93">' + CARD.stamp() + '</g>';
    add(box, svg(300, 400, s, 'card'));
  };

  /* ── 수플레·닭 ── 그림이 없을 때 */
  function ramekin(cx, y, w) {
    var h = w * 0.5, s = '<ellipse cx="' + cx + '" cy="' + (y + h + 4) + '" rx="' + w * 0.56 + '" ry="' + w * 0.1 + '" fill="#000" opacity=".25"/>';
    s += '<path d="M' + (cx - w / 2) + ' ' + y + 'L' + (cx - w * 0.43) + ' ' + (y + h) + 'Q' + cx + ' ' + (y + h + w * 0.14) + ' ' + (cx + w * 0.43) + ' ' + (y + h) + 'L' + (cx + w / 2) + ' ' + y + 'Z" fill="#e9e4d8" stroke="' + INK + '" stroke-width="2.4"/>';
    for (var i = -3; i <= 3; i++) s += '<path d="M' + (cx + i * w * 0.13) + ' ' + (y + 9) + 'L' + (cx + i * w * 0.115) + ' ' + (y + h - 3) + '" stroke="#8d8aa0" stroke-width="2" opacity=".6" stroke-linecap="round"/>';
    return s + '<ellipse cx="' + cx + '" cy="' + y + '" rx="' + w / 2 + '" ry="' + w * 0.09 + '" fill="#fbf6ea" stroke="' + INK + '" stroke-width="2.4"/>';
  }
  function souffle(cx, y, w, rise) {
    var t = y - w * rise, a = cx - w * 0.44, b = cx + w * 0.44, s;
    if (rise > 0.2) {
      s = '<path d="M' + a + ' ' + y + 'L' + (a - 2) + ' ' + (t + 20) + 'C' + (a - 8) + ' ' + (t - 14) + ' ' + (cx - w * 0.2) + ' ' + (t - w * 0.16) + ' ' + cx + ' ' + (t - w * 0.14) + 'C' + (cx + w * 0.22) + ' ' + (t - w * 0.17) + ' ' + (b + 9) + ' ' + (t - 12) + ' ' + (b + 2) + ' ' + (t + 20) + 'L' + b + ' ' + y + 'Z" fill="#e2a23c" stroke="' + INK + '" stroke-width="2.4"/>';
      s += '<path d="M' + (a - 4) + ' ' + (t + 6) + 'C' + (a + 2) + ' ' + (t - 18) + ' ' + (cx - w * 0.2) + ' ' + (t - w * 0.15) + ' ' + cx + ' ' + (t - w * 0.13) + 'C' + (cx + w * 0.22) + ' ' + (t - w * 0.16) + ' ' + (b + 8) + ' ' + (t - 14) + ' ' + (b + 3) + ' ' + (t + 8) + 'Q' + (cx + w * 0.18) + ' ' + (t + 17) + ' ' + cx + ' ' + (t + 8) + 'T' + (a - 4) + ' ' + (t + 6) + 'Z" fill="#a9601f"/>';
      s += '<path d="M' + (cx - w * 0.27) + ' ' + (t - 8) + 'q' + w * 0.16 + ' -14 ' + w * 0.33 + ' -8" fill="none" stroke="#ffd98a" stroke-width="5" stroke-linecap="round" opacity=".85"/><path d="M' + (cx - w * 0.3) + ' ' + (t + 30) + 'v' + w * rise * 0.45 + '" stroke="#ffd98a" stroke-width="4" stroke-linecap="round" opacity=".5"/>';
    } else {
      s = '<path d="M' + a + ' ' + y + 'C' + a + ' ' + (y - 30) + ' ' + (cx - w * 0.3) + ' ' + (y - 26) + ' ' + (cx - w * 0.16) + ' ' + (y - 6) + 'Q' + cx + ' ' + (y + 12) + ' ' + (cx + w * 0.18) + ' ' + (y - 8) + 'C' + (cx + w * 0.3) + ' ' + (y - 24) + ' ' + b + ' ' + (y - 22) + ' ' + b + ' ' + y + 'Q' + cx + ' ' + (y + 16) + ' ' + a + ' ' + y + 'Z" fill="#b9762a" stroke="' + INK + '" stroke-width="2.4"/><path d="M' + (cx - w * 0.14) + ' ' + (y - 3) + 'l' + w * 0.11 + ' 7 ' + w * 0.07 + ' -5 ' + w * 0.1 + ' 3" fill="none" stroke="#6e3a12" stroke-width="2.6" stroke-linecap="round"/>';
    }
    return s;
  }
  function steam(cx, y) { return '<g class="steam" fill="none" stroke="#fff6e0" stroke-width="3" stroke-linecap="round" opacity=".55"><path d="M' + (cx - 16) + ' ' + y + 'q-9 -12 0 -24t0 -24"/><path d="M' + (cx + 14) + ' ' + (y - 6) + 'q9 -12 0 -24t0 -24"/></g>'; }
  function board() { return paper(8, 30, 284, 340, { seed: 91, jag: 1.6, fill: '#eadbb6' }); }
  function tag(cx, y, text, w) { return '<g transform="rotate(-2.5 ' + cx + ' ' + y + ')"><path d="M' + cx + ' ' + (y - 18) + 'q-10 -12 2 -26" fill="none" stroke="#8a6a3a" stroke-width="1.4"/><path d="M' + (cx - w / 2) + ' ' + (y - 8) + 'l12 -11h' + (w - 12) + 'v38h-' + (w - 12) + 'l-12 -11z" fill="#fbf3dc" stroke="' + INK + '" stroke-width="1.6"/><circle cx="' + (cx - w / 2 + 11) + '" cy="' + y + '" r="3.4" fill="' + INK + '"/>' + fit(cx + 7, y + 6, text, 17, w - 32) + '</g>'; }
  K.two = function (box, im) {
    /* 잘 부푼 수플레 그림(p_perfect)을 두 개 나란히 — 하나는 벽시계로, 하나는 닭으로 잰 것 */
    var u = S.art && S.art('p_perfect') ? S.url('p_perfect') : '', s;
    if (u) s = '<image href="' + u + '" x="-14" y="92" width="186" height="248"/><g transform="translate(300 0) scale(-1 1)"><image href="' + u + '" x="-14" y="92" width="186" height="248"/></g>';
    else s = (im ? '' : board() + steam(80, 156) + steam(220, 156) + ramekin(80, 222, 108) + ramekin(220, 222, 108) + souffle(80, 222, 108, 0.42) + souffle(220, 222, 108, 0.42));
    s += tag(78, u ? 316 : 318, S.L('벽시계', 'wall clock'), 118) + tag(222, u ? 316 : 318, S.L('닭', 'chicken'), 100);
    add(box, svg(300, 400, s, 'two'));
  };
  K.fallen = function (box, im) { if (!im) add(box, svg(300, 400, board() + ramekin(150, 224, 190) + souffle(150, 224, 190, 0.06), 'fallen')); };
  K.perfect = function (box, im) {
    if (im) return; var s = board() + '<g stroke="' + LAMP + '" stroke-width="5" stroke-linecap="round" opacity=".85">', i;
    for (i = 0; i < 9; i++) { var a = Math.PI * (1.05 + i * 0.1125); s += '<path d="M' + (150 + Math.cos(a) * 112) + ' ' + (190 + Math.sin(a) * 112) + 'L' + (150 + Math.cos(a) * 132) + ' ' + (190 + Math.sin(a) * 132) + '"/>'; }
    add(box, svg(300, 400, s + '</g>' + ramekin(150, 260, 170) + souffle(150, 260, 170, 0.56) + steam(150, 122), 'perfect'));
  };
  K.chickenpic = function (box, im) {
    if (im) return;
    var s = '<g transform="rotate(-3 150 200)">' + paper(24, 34, 252, 326, { seed: 103, jag: 1, fill: '#f7f0dd' }) + '<rect x="42" y="52" width="216" height="236" fill="#2b2f4e" stroke="' + INK + '" stroke-width="2"/><ellipse cx="150" cy="140" rx="96" ry="84" fill="#f2b441" opacity=".13"/><path d="M42 244H258V288H42z" fill="#6a4526"/>';
    s += '<ellipse cx="150" cy="252" rx="66" ry="9" fill="#000" opacity=".3"/>';
    /* 닭 타이머: 둥근 몸에 눈금 띠 */
    s += '<path d="M192 190q40 -30 34 -66q-22 6 -26 24q-6 -20 -22 -20q4 22 -2 40z" fill="#e9e2d0" stroke="' + INK + '" stroke-width="2.4"/>';
    s += '<path d="M92 196c0-40 26-62 58-62s56 24 56 60c0 34-25 56-57 56s-57-20-57-54z" fill="#fbf6ea" stroke="' + INK + '" stroke-width="2.8"/>';
    s += '<path d="M100 214q50 18 100 0q-4 36-51 36t-49-36z" fill="' + RED + '" stroke="' + INK + '" stroke-width="2.4"/>';
    for (var i = 0; i < 9; i++) s += '<path d="M' + (112 + i * 9.5) + ' ' + (227 + Math.sin(i / 8 * Math.PI) * 6) + 'v' + (i % 4 === 0 ? 11 : 7) + '" stroke="#fbf6ea" stroke-width="1.8"/>';
    s += '<circle cx="112" cy="124" r="34" fill="#fbf6ea" stroke="' + INK + '" stroke-width="2.8"/><path d="M98 93c-6-16 8-22 12-10c2-16 20-14 16 2c12-8 20 6 6 14z" fill="' + RED + '" stroke="' + INK + '" stroke-width="2.2"/><circle cx="103" cy="118" r="4.6" fill="' + INK + '"/><circle cx="101.6" cy="116.4" r="1.5" fill="#fff"/><path d="M80 124l-22 8 22 9z" fill="' + LAMP + '" stroke="' + INK + '" stroke-width="2.2" stroke-linejoin="round"/><path d="M88 144q-6 18 6 18t4-16z" fill="' + RED + '" stroke="' + INK + '" stroke-width="1.8"/>';
    s += fit(150, 330, S.L('주방의 닭 · 30년째', "The kitchen chicken · 30 years"), 19, 220) + '</g>';
    add(box, svg(300, 400, s, 'chickenpic'));
  };

  /* ── 세면대 쟁반 ── 살펴볼 자리: 금시계 (0.33,0.44) · 물 자국 (0.68,0.56) */
  K.tray = function (box, im) {
    if (im) {   /* 그림의 빈 문자판에 바늘(22:41:12), 꼬리표에 글 */
      add(box, svg(300, 400, '<g transform="translate(97 183) rotate(17) scale(.42) translate(-50 -50)">' + S.ticks({ ink: '#3a2a10' }) + S.hands(22 * 3600 + 41 * 60 + 12, { ink: '#3a2a10' }) + '</g>' +
        '<g transform="translate(146 268) rotate(47)">' + fit(0, 5, S.L('전시품', 'ON DISPLAY'), S.lang() === 'ko' ? 15 : 9.5, 46) + '</g>', 'tray'));
      return;
    }
    var s = '<defs><linearGradient id="s1ptr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9ced8"/><stop offset=".45" stop-color="#8c92a6"/><stop offset="1" stop-color="#565b76"/></linearGradient></defs>';
    s += '<rect x="10" y="66" width="280" height="268" rx="44" fill="url(#s1ptr)" stroke="' + INK + '" stroke-width="3"/><rect x="24" y="80" width="252" height="240" rx="32" fill="#777e96" stroke="#e3e7ee" stroke-width="2" opacity=".9"/><path d="M36 150Q40 96 100 90" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/><path d="M262 250Q256 304 206 310" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".25"/>';
    /* 물 자국: 시계가 있던 동그라미 */
    s += '<g transform="translate(204 224)"><circle r="37" fill="#dfe8f6" opacity=".13"/><path d="M-35-12C-30-34 2-42 24-29S44 8 30 25S-10 43-27 27S-40 5-37-4" fill="none" stroke="#e8f0ff" stroke-width="3.4" stroke-linecap="round" opacity=".8"/><path d="M-30-10C-25-28 2-35 20-24S37 8 25 20" fill="none" stroke="#3d4460" stroke-width="1.4" opacity=".55"/>';
    s += '<g fill="#eef4ff" stroke="#46506e" stroke-width=".8"><circle cx="38" cy="-22" r="5"/><circle cx="46" cy="-7" r="2.6"/><circle cx="-38" cy="30" r="3.6"/><circle cx="6" cy="46" r="2.4"/></g><g fill="#fff"><circle cx="36.4" cy="-23.6" r="1.6"/><circle cx="-39" cy="29" r="1.1"/></g></g>';
    /* 금시계 + 짐표 */
    s += '<g transform="translate(99 176) rotate(-16)"><ellipse cx="4" cy="8" rx="34" ry="62" fill="#000" opacity=".16"/><path d="M-15-28L-13-70Q0-76 13-70L15-28zM-15 28L-13 68Q0 74 13 68L15 28z" fill="#c9983a" stroke="#4a320c" stroke-width="2"/>';
    for (var i = 0; i < 5; i++) s += '<path d="M-14 ' + (-64 + i * 8) + 'h28M-14 ' + (34 + i * 7.5) + 'h28" stroke="#7d5614" stroke-width="1.4"/>';
    s += '<circle r="34" fill="#e2b64f" stroke="#4a320c" stroke-width="2.4"/><circle r="26" fill="#fbf4dc" stroke="#8a611b" stroke-width="1.4"/><g transform="translate(-26 -26) scale(.52)">' + S.ticks({ ink: '#3a2a10' }) + S.hands(22 * 3600 + 41 * 60 + 12, { ink: '#3a2a10' }) + '</g><path d="M-24-20A31 31 0 0 1 6-31" fill="none" stroke="#fff3c4" stroke-width="3" stroke-linecap="round"/></g>';
    s += '<path d="M76 196Q50 222 62 250" fill="none" stroke="#e9dcb8" stroke-width="1.6"/><g transform="translate(70 272) rotate(7)"><path d="M-46-16l12-10h80v52h-80l-12-10z" fill="#fbf3dc" stroke="' + INK + '" stroke-width="1.6"/><circle cx="-36" cy="0" r="3.4" fill="' + INK + '"/>' + fit(6, -4, S.L('전시품', 'ON DISPLAY'), 14, 68) + fit(6, 15, S.L('재우지 말 것', 'do not sleep'), 12.5, 70, { r: 1 }) + '</g>';
    add(box, svg(300, 400, s, 'tray'));
  };

  /* ── 순찰 도장 다섯 ── 5화 첫 장면. 하나씩 점점 크게 찍히고, 다섯이 줄을 맞춰 서며 '늦음' */
  S.propStamps = function (times) {
    var over = S.stage.d.over, g = S.gen, n = times.length, fast = S.fast;
    var root = el('div', { class: 's1p-stamps' }), rows = [];
    over.appendChild(root);
    var H = root.clientHeight || 700, step = Math.min(62, H * 0.088), top = H * 0.5 - step * (n - 1) / 2 - H * 0.04;
    function at(fn, ms) { setTimeout(function () { if (g === S.gen && root.isConnected) fn(); }, fast ? ms * 0.1 : ms); }
    times.forEach(function (t, i) {
      var b = el('b', { text: t });
      var r = el('div', { class: 'row' }, [b]); rows.push(r);
      r.style.top = top + step * i + 'px';
      r.style.setProperty('--dx', [-9, 8, -5, 9, -3][i % 5] + '%');
      r.style.setProperty('--rot', [-7, 5, -3, 6, -4][i % 5] + 'deg');
      r.style.setProperty('--sc', (0.74 + i * 0.13).toFixed(2));
      at(function () { root.appendChild(r); S.sfx('stamp'); MYS.ui.vib(14 + i * 5); }, 80 + i * 320);
    });
    at(function () { root.classList.add('line'); S.sfx('flip'); }, 80 + n * 320 + 40);
    at(function () { var late = el('div', { class: 'late' }, [el('b', { text: S.L('늦음', 'LATE') })]); late.style.top = top + step * (n - 1) + 24 + 'px'; root.appendChild(late); S.sfx('stamp'); MYS.ui.vib([30, 30, 45]); }, 80 + n * 320 + 300);
    at(function () { root.classList.add('leave'); }, 2600 - 40);
    return S.wait(2800).then(function () { root.remove(); });
  };
  MYS.mods.add('s1.props');
})();
