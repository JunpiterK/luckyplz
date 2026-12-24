/* 10분 사건부 시즌 1 — toy 3화 knock: 대답하는 빵.
   빵 여섯 개를 두드리면 다섯은 '톡', 하나는 '…띵'. 두드린 빵을 양옆으로 벌려(또는 '가르기' 짐표로) 연다. 닭 타이머가 고개를 내민다.
   sfx: thud = 손마디로 빵을 두드리는 둔하고 마른 '톡'
   sfx: ting = 빵 속 쇠 타이머가 우는 '…띵'(여운 0.8초)
   sfx: tear = 구운 빵 껍질이 바삭 갈라지는 소리(0.3초)
   sfx: steam = 김이 '스으' 오르는 소리 (chicken 은 이미 있는 닭 울음을 쓴다) */
(function () {
  'use strict';
  var S = window.MYS && MYS.s1; if (!S || !S.toy) return;
  S.toyArt = S.toyArt || {}; S.toyArt.knock = ['p_loaf', 'p_hatch'];
  var INK = '#14162c';

  var BODY = 'M13 104C5 66 36 26 100 24C164 26 195 66 187 104C186 122 154 130 100 130C46 130 14 122 13 104Z';
  function loafSvg(n) {
    var id = 'tkn' + n, i, fl = '', r = MYS.rng.mulberry32(91 + n * 13);
    for (i = 0; i < 34; i++) fl += '<circle cx="' + (38 + r() * 124).toFixed(1) + '" cy="' + (34 + r() * 40).toFixed(1) + '" r="' + (0.6 + r() * 1.5).toFixed(1) + '" fill="#fff6df" opacity="' + (0.35 + r() * 0.5).toFixed(2) + '"/>';
    var h = '', j, x, y;
    for (j = 0; j < 9; j++) { x = 120 + j * 8 + r() * 3; y = 112 - j * j * 0.75; h += 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'l' + (-9 - r() * 4).toFixed(1) + ' ' + (10 + r() * 4).toFixed(1); }
    var blot = '';
    for (j = 0; j < 7; j++) blot += '<ellipse cx="' + (44 + r() * 116).toFixed(1) + '" cy="' + (50 + r() * 58).toFixed(1) + '" rx="' + (12 + r() * 20).toFixed(1) + '" ry="' + (7 + r() * 11).toFixed(1) + '" fill="' + (j % 3 === 0 ? '#f7cf85' : '#7a3812') + '" opacity="' + (0.13 + r() * 0.13).toFixed(2) + '" transform="rotate(' + Math.round(r() * 60 - 30) + ' 100 80)"/>';
    return '<svg viewBox="0 0 200 140" aria-hidden="true"><defs><radialGradient id="' + id + '" cx=".38" cy=".2" r=".9"><stop offset="0" stop-color="#eeb868"/><stop offset=".45" stop-color="#bd7430"/><stop offset=".8" stop-color="#8a481c"/><stop offset="1" stop-color="#522610"/></radialGradient><clipPath id="' + id + 'c"><path d="' + BODY + '"/></clipPath></defs>' +
      '<path d="' + BODY + '" fill="url(#' + id + ')"/><g clip-path="url(#' + id + 'c)">' + blot + '<path d="M10 104q34 22 90 20t92-24v40H8Z" fill="#4a2410" opacity=".6"/></g>' +
      '<g fill="#ecc488" stroke="#5c2a10" stroke-width="2.2" stroke-linejoin="round"><path d="M44 66q10-22 36-28q-6 8-12 13q-13 9-24 15z"/><path d="M130 38q24 6 30 28q-10-10-17-13q-9-6-13-15z"/></g>' +
      '<path d="M48 63q11-15 27-21M135 42q13 6 19 17" stroke="#a5662c" stroke-width="2" fill="none"/>' + fl +
      '<path d="' + h + '" stroke="' + INK + '" stroke-width="1.3" opacity=".55" fill="none" stroke-linecap="round"/>' +
      '<path d="' + BODY + '" fill="none" stroke="' + INK + '" stroke-width="3.6" stroke-linejoin="round"/>' +
      '<path d="M17 99C11 66 42 32 88 27M120 26q48 9 62 48M30 124q40 9 90 7" fill="none" stroke="' + INK + '" stroke-width="1.3" opacity=".6" stroke-linecap="round"/></svg>';
  }
  /* 왼손잡이 매듭: 리본 전부가 같은 방향 */
  var RIBBON = '<svg viewBox="0 0 200 140" aria-hidden="true"><g fill="#a92f1e" stroke="#14162c" stroke-width="2.4" stroke-linejoin="round">' +
    '<path d="M93 26q7-2 14 0q5 50 2 104q-8 2-17 0q-3-52 1-104Z"/>' +
    '<path d="M98 29C82 6 56 9 61 23c5 11 23 9 37 6ZM102 29c13-30 45-23 40-7c-5 13-23 10-40 7Z"/><path d="M97 31L76 54l10-1l2 10l13-30ZM104 31l21 19l-10 1l-1 10l-15-28Z"/><ellipse cx="100" cy="28" rx="8.500" ry="7" transform="rotate(-18 100 28)"/></g>' +
    '<path d="M96 40q-2 40 0 82M68 17q6-4 14 1M120 16q9-5 15 1" stroke="#e0654a" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>';
  var CHICK = '<svg viewBox="0 0 100 120" aria-hidden="true"><g stroke="#14162c" stroke-width="3" stroke-linejoin="round">' +
    '<path d="M38 22c-6-12 4-18 10-10c2-13 16-12 15 0c9-6 15 4 8 12Z" fill="#c5371f"/>' +
    '<path d="M20 76C14 40 28 16 52 16s38 22 33 56c14 4 14 36-2 40q-32 12-62 0C6 106 6 82 20 76Z" fill="#f7f3e6"/>' +
    '<path d="M44 52q9-7 19 0q-3 12-10 14q-8-4-9-14Z" fill="#f2b441"/><path d="M50 66q-1 10 4 10t4-11" fill="#c5371f"/>' +
    '<circle cx="53" cy="94" r="17" fill="#e6d3a2"/><path d="M53 80v4M67 94h-4M53 108v-4M39 94h4" stroke-width="2"/><path d="M53 94l8-8" stroke="#c5371f" stroke-width="3.4" stroke-linecap="round"/></g>' +
    '<g class="eye"><circle cx="38" cy="42" r="6.500" fill="#14162c"/><circle cx="40" cy="40" r="2.200" fill="#fff"/></g><g class="eye"><circle cx="68" cy="42" r="6.500" fill="#14162c"/><circle cx="70" cy="40" r="2.200" fill="#fff"/></g></svg>';
  var BELL = '<svg viewBox="0 0 80 60" aria-hidden="true"><g fill="none" stroke="#ffd98a" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M28 38q4-5 4-14q1-10 8-11q7 1 8 11q0 9 4 14Z" fill="#f2b441" stroke="#14162c" stroke-width="2.6"/><path d="M36 43q4 6 8 0M40 9v4"/><path class="w" d="M21 18q-6 9 0 18M59 18q6 9 0 18"/><path class="w" d="M12 12q-11 15 0 30M68 12q11 15 0 30"/></g></svg>';

  function anim(e, kf, o) { if (e && e.animate) return e.animate(kf, o); return null; }
  /* 그림 빵: 투명한 가장자리를 잘라 낸 그림 주소를 만든다(그림이 오면 자동으로 쓴다) */
  function trimmed(im) {
    try {
      var w = 240, h = Math.round(240 * im.naturalHeight / im.naturalWidth), c = document.createElement('canvas'), x, d, i, j, l = w, r = 0, t = h, b = 0;
      c.width = w; c.height = h; x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h); d = x.getImageData(0, 0, w, h).data;
      for (j = 0; j < h; j++) for (i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 40) { if (i < l) l = i; if (i > r) r = i; if (j < t) t = j; if (j > b) b = j; }
      if (r <= l || b <= t || (r - l > w - 3 && b - t > h - 3)) return null;
      var k = im.naturalWidth / w, o = document.createElement('canvas'); o.width = Math.round((r - l + 1) * k); o.height = Math.round((b - t + 1) * k);
      o.getContext('2d').drawImage(im, l * k, t * k, o.width, o.height, 0, 0, o.width, o.height);
      return o.toDataURL('image/png');
    } catch (e) { return null; }
  }

  S.toy('knock', function (api) {
    var el = api.el, mk = api.mk, L = api.L;
    if (api.fast) { api.wait(30).then(api.done); return; }
    var RM = MYS.ui.reduceMotion(), rng = MYS.rng.mulberry32(Math.floor(api.clock.now()) + 5), ans = [1, 2, 3, 4, 5][Math.floor(rng() * 5)];
    var busy = false, over = false, missed = false, hinted = 0, stopF = null, cur = null, kb = -1;
    var dim = mk('div', { class: 'dim' }), rack = mk('div', { class: 'rack' }), fx = mk('div', { class: 'fx' });
    el.appendChild(dim); el.appendChild(rack); el.appendChild(fx);
    var planks = [0, 1, 2].map(function () { var p = mk('i', { class: 'plank' }); rack.appendChild(p); return p; });
    var B = [0, 1, 2, 3, 4, 5].map(function (i) {
      var l = mk('div', { class: 'half l' }), r = mk('div', { class: 'half r' }), inside = mk('div', { class: 'inside' }), rib = mk('div', { class: 'rib' });
      l.innerHTML = loafSvg(i * 2) + '<i class="crumb"></i>'; r.innerHTML = loafSvg(i * 2 + 1) + '<i class="crumb"></i>'; rib.innerHTML = RIBBON;
      var body = mk('div', { class: 'body' }, [inside, l, r, rib]);
      var hit = mk('button', { type: 'button', class: 'loaf', 'aria-label': L((i + 1) + '번째 빵', 'Loaf ' + (i + 1)) });
      var cut = mk('button', { type: 'button', class: 'cut' }, L('가르기', 'Split'));
      var e = mk('div', { class: 'cell' }, [mk('i', { class: 'shadow' }), body, hit, cut]);
      rack.appendChild(e);
      var b = { i: i, e: e, body: body, l: l, r: r, rib: rib, inside: inside, hit: hit, cut: cut, open: false, knocked: 0, gap: 0 };
      MYS.dev.reg('toy.knock.loaf' + i, hit); MYS.dev.reg('toy.knock.cut' + i, cut);
      api.on(cut, 'click', function (ev) { ev.stopPropagation(); split(b); });
      api.on(cut, 'pointerdown', function (ev) { ev.stopPropagation(); });
      return b;
    });
    api.img('p_loaf').then(function (im) {
      if (!im || !api.alive()) return; var u = trimmed(im) || im.src;
      B.forEach(function (b) { [b.l, b.r].forEach(function (h) { h.querySelector('svg').style.display = 'none'; var i = mk('img', { alt: '', src: u, draggable: 'false' }); h.insertBefore(i, h.firstChild); }); b.rib.hidden = true; });
    });

    function layout() {
      var g = api.geo(), W = g.W, top = 58, bot = g.H - g.ph - 4, H = bot - top, w = Math.min(W - 12, 420);
      var rh = Math.min(H / 3, w / 2 * 0.98), lw = Math.min(w / 2 - 14, (rh - 24) * 1.42);
      var h = rh * 3, y = top + Math.max(0, (H - h) * 0.55);
      rack.style.left = (W - w) / 2 + 'px'; rack.style.width = w + 'px'; rack.style.top = y + 'px'; rack.style.height = h + 'px';
      el.style.setProperty('--lw', lw + 'px');
      B.forEach(function (b, i) { b.e.style.left = (i % 2) * w / 2 + 'px'; b.e.style.top = Math.floor(i / 2) * rh + 'px'; b.e.style.width = w / 2 + 'px'; b.e.style.height = rh + 'px'; });
      planks.forEach(function (p, i) { p.style.top = (i + 1) * rh - 13 + 'px'; });
    }
    function at(node, fxp, fyp) { var r = node.getBoundingClientRect(), h = el.getBoundingClientRect(), k = h.width / el.clientWidth || 1; return { x: (r.left - h.left + r.width * fxp) / k, y: (r.top - h.top + r.height * fyp) / k }; }
    function spawn(cls, x, y, kids, ms) { var n = mk('i', { class: cls }, kids); n.style.left = x + 'px'; n.style.top = y + 'px'; fx.appendChild(n); setTimeout(function () { n.remove(); }, ms || 700); return n; }
    function flour(x, y, n) {
      if (RM) return;
      for (var i = 0; i < n; i++) {
        var p = spawn('flour', x, y, null, 620), a = -Math.PI * (0.05 + rng() * 0.9), d = 22 + rng() * 42, s = 0.6 + rng() * 1.1;
        anim(p, [{ transform: 'translate(0,0) scale(' + s * 0.6 + ')', opacity: 1 }, { transform: 'translate(' + Math.cos(a) * d + 'px,' + Math.sin(a) * d + 'px) scale(' + s + ')', opacity: 0.85, offset: 0.55 }, { transform: 'translate(' + Math.cos(a) * d * 1.25 + 'px,' + (Math.sin(a) * d + 20) + 'px) scale(' + s * 1.4 + ')', opacity: 0 }], { duration: 560, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' });
      }
    }
    function show(b) { B.forEach(function (q) { q.cut.classList.toggle('on', q === b && !q.open); }); cur = b; }

    function knock(b, x, y) {
      if (over || busy || b.open) return;
      var gold = b.i === ans; b.knocked++; if (stopF) { stopF(); stopF = null; }
      anim(b.body, [{ transform: 'scale(1,1)' }, { transform: 'scale(1.11,.8)', offset: 0.16 }, { transform: 'scale(.95,1.09)', offset: 0.42 }, { transform: 'scale(1.03,.97)', offset: 0.68 }, { transform: 'scale(1,1)' }], { duration: 400, easing: 'ease-out' });
      spawn('rap', x, y, null, 420); flour(x, y, 9); api.vib(gold ? [16, 60, 10, 30, 8] : 12);
      var c = gold ? at(b.e, 0.5, 0.56) : at(b.e, 0.5 + (b.i % 2 ? -0.14 : 0.14), 0.2);
      if (gold) {
        api.sfx('ting'); b.e.classList.add('gold');
        spawn('word ting', c.x, c.y, [document.createTextNode(L('…띵', '…ting'))], 1200);
        var mid = at(b.body, 0.5, 0.55);
        if (!RM) [0, 1, 2].forEach(function (n) { var wv = spawn('wave', mid.x, mid.y, null, 1400); wv.style.animationDelay = (n * 0.18) + 's'; });
        var bell = spawn('bell', at(b.e, 0.5, 0).x, at(b.e, 0.5, 0.12).y, null, 1300); bell.innerHTML = BELL;
        setTimeout(function () { if (api.alive() && !b.open) anim(b.e.querySelector('.body'), [{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '-3px 0' }, { translate: '3px 0' }, { translate: '-2px 0' }, { translate: '1px 0' }, { translate: '0 0' }], { duration: 560 }); }, RM ? 0 : 240);
      } else { api.sfx('thud'); spawn('word', c.x, c.y, [document.createTextNode(L('톡', 'tok'))], 640); }
      show(b);
      hinted = hinted || 1;
      if (hinted === 1) { hinted = 2; api.hint('양옆으로 벌리면 갈라져요', 'Pull a loaf apart to split it'); }
      if (gold) { hinted = 3; api.hint('대답한 빵! 벌려 보세요', 'It answered! Pull it apart'); }
    }
    function setGap(b, g) {
      b.gap = g; var k = g / (b.body.clientWidth || 1);
      b.l.style.transform = g ? 'translate(' + -g / 2 + 'px,0) rotate(' + -k * 16 + 'deg)' : '';
      b.r.style.transform = g ? 'translate(' + g / 2 + 'px,0) rotate(' + k * 16 + 'deg)' : '';
      b.body.classList.toggle('torn', g > 4);
    }
    function split(b) {
      if (over || busy || b.open) return;
      b.open = true; busy = true; show(null); if (stopF) { stopF(); stopF = null; }
      var gold = b.i === ans, lw = b.body.clientWidth;
      api.sfx('tear'); api.vib(20); b.e.classList.add('open'); b.body.classList.add('torn', 'snap');
      var m = at(b.body, 0.5, 0.55); flour(m.x, m.y, 14);
      anim(b.rib, [{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (b.i % 2 ? -18 : 18) + 'px,-34px) rotate(' + (b.i % 2 ? -34 : 34) + 'deg)', opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
      setGap(b, lw * (gold ? 0.52 : 0.36));
      if (gold) return win(b);
      api.sfx('steam');
      for (var i = 0; i < 5; i++) { var p = spawn('puff', m.x + (rng() - 0.5) * 34, m.y, null, 1500); anim(p, [{ transform: 'translate(0,0) scale(.3)', opacity: 0 }, { transform: 'translate(' + (i % 2 ? 9 : -9) + 'px,-30px) scale(1)', opacity: 0.8, offset: 0.4 }, { transform: 'translate(' + (i % 2 ? -8 : 8) + 'px,-76px) scale(1.6)', opacity: 0 }], { duration: 900, delay: i * 90, fill: 'both' }); }
      if (!missed) { missed = true; api.miss(); }
      api.wait(720).then(function () { el.classList.add('mute'); api.unhint(); return api.say('ju', 'cool', '하나에 만 원입니다.', 'Ten dollars a loaf.'); }).then(function () {
        if (!api.alive()) return; el.classList.remove('mute'); busy = false; b.e.classList.add('spent');
        api.hint('두드려서 귀를 기울여 보세요', 'Knock, and listen');
      });
    }
    function win(b) {
      over = true; api.unhint(); api.help(null); rack.classList.add('won'); b.e.classList.add('win');
      if (S.art('p_hatch')) return hatch(b);
      var pop = mk('div', { class: 'chick' }); pop.innerHTML = CHICK; b.inside.appendChild(pop);
      var star = mk('i', { class: 'burst' }); b.e.insertBefore(star, b.body);
      api.wait(170).then(function () { pop.classList.add('up'); api.sfx('chicken'); api.vib([20, 50, 30]); return api.wait(520); })
        .then(function () { pop.classList.add('blink'); return api.wait(850); }).then(api.done);
    }

    /* 갈라진 빵에서 큰 그림이 튀어나온다: 살짝 눌렸다 늘어나며, 김 한 번 */
    function hatch(b) {
      api.wait(190).then(function () {
        if (!api.alive()) return;
        var g = api.geo(), top = 58, bot = g.H - g.ph - 6, ar = 640 / 588;
        var w = Math.round(Math.min(g.W - 16, (bot - top) / ar, 400)), h = Math.round(w * ar);
        var cx = g.W / 2, cy = top + (bot - top) * 0.52, from = at(b.body, 0.5, 0.55), dx = from.x - cx, dy = from.y - cy;
        el.classList.add('hatched');
        var burst = mk('i', { class: 'burst big' }), pic = mk('img', { class: 'hatch', alt: '', src: S.url('p_hatch'), draggable: 'false' });
        burst.style.left = cx + 'px'; burst.style.top = cy + 'px'; burst.style.width = burst.style.height = Math.round(w * 1.5) + 'px';
        pic.style.left = (cx - w / 2) + 'px'; pic.style.top = (cy - h / 2) + 'px'; pic.style.width = w + 'px'; pic.style.height = h + 'px';
        el.appendChild(burst); el.appendChild(pic); el.appendChild(fx);
        if (!RM) anim(pic, [{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.25)' }, { transform: 'translate(0,' + h * 0.03 + 'px) scale(1.14,.84)', offset: 0.5 }, { transform: 'translate(0,' + -h * 0.025 + 'px) scale(.92,1.09)', offset: 0.7 }, { transform: 'scale(1.035,.97)', offset: 0.86 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
        api.sfx('chicken'); api.vib([20, 50, 30]);
        api.wait(250).then(function () {
          if (!api.alive()) return; api.sfx('steam');
          for (var i = 0; i < 6; i++) { var p = spawn('puff big', cx + (i - 2.5) * w * 0.07, cy - h * 0.2 + (i % 2) * 14, null, 1400); anim(p, [{ transform: 'translate(0,0) scale(.3)', opacity: 0 }, { transform: 'translate(' + (i - 2.5) * 9 + 'px,' + -h * 0.14 + 'px) scale(1.1)', opacity: 0.75, offset: 0.35 }, { transform: 'translate(' + (i - 2.5) * 16 + 'px,' + -h * 0.3 + 'px) scale(1.9)', opacity: 0 }], { duration: 900, delay: i * 45, fill: 'both' }); }
          flour(cx, cy + h * 0.1, 16);
        });
        api.wait(480 + 900).then(api.done);
      });
    }

    var press = null;
    api.on(el, 'pointerdown', function (e) {
      var t = e.target; if (!t.classList || !t.classList.contains('loaf') || over || busy) return;
      var b = B.filter(function (q) { return q.hit === t; })[0]; if (!b || b.open) return;
      var h = el.getBoundingClientRect(), k = h.width / el.clientWidth || 1;
      press = { b: b, x: e.clientX, y: e.clientY, id: e.pointerId, drag: false, k: k };
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
      knock(b, (e.clientX - h.left) / k, (e.clientY - h.top) / k);
    });
    api.on(el, 'pointermove', function (e) {
      if (!press || e.pointerId !== press.id || press.b.open) return;
      var dx = Math.abs(e.clientX - press.x) / press.k;
      if (!press.drag && dx > 12 && dx > Math.abs(e.clientY - press.y) / press.k) { press.drag = true; press.b.body.classList.remove('snap'); }
      if (press.drag) {
        var lw = press.b.body.clientWidth, g = Math.min(lw * 0.36, dx * 0.75); setGap(press.b, g);
        if (dx > Math.min(58, lw * 0.42)) { var b = press.b; press = null; split(b); }
      }
    });
    function up(e) { if (!press || e.pointerId !== press.id) return; if (press.drag && !press.b.open) { press.b.body.classList.add('snap'); setGap(press.b, 0); } press = null; }
    api.on(el, 'pointerup', up); api.on(el, 'pointercancel', up);
    /* 키보드로 누른 것(포인터 없는 click) */
    B.forEach(function (b) { api.on(b.hit, 'click', function (e) { if (e.detail === 0 && kb < 0) { var p = at(b.body, 0.5, 0.5); knock(b, p.x, p.y); } }); });
    api.on(document, 'keydown', function (e) {
      if (over || busy) return; var k = e.key, d = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : k === 'ArrowDown' ? 2 : k === 'ArrowUp' ? -2 : 0;
      if (d) { e.preventDefault(); kb = kb < 0 ? 0 : (kb + d + 6) % 6; B.forEach(function (b, i) { b.e.classList.toggle('kb', i === kb); }); return; }
      if ((k === 'Enter' || k === ' ') && kb >= 0) { e.preventDefault(); var b = B[kb]; if (b.open) return; if (cur === b) split(b); else { var p = at(b.body, 0.5, 0.5); knock(b, p.x, p.y); } }
    });

    api.bus('s1:layout', layout);
    layout();
    api.hint('빵을 두드려 보세요', 'Knock on the loaves');
    api.wait(600).then(function () {
      if (B.some(function (b) { return b.knocked; })) return;
      var p = at(B[0].body, 0.3, 0.6), h = [p.x / el.clientWidth, p.y / el.clientHeight];
      stopF = S.finger(el, [[h[0] + 0.05, h[1] + 0.06], h, h, [h[0] + 0.02, h[1] + 0.03]], { ms: 900, loop: 5 });
    });
    api.help(function () { if (over || busy) return; var b = B[ans], p = at(b.body, 0.5, 0.5); knock(b, p.x, p.y); setTimeout(function () { if (api.alive()) split(b); }, 900); });
  });
})();
