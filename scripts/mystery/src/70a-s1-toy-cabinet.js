/* 10분 사건부 시즌 1 — toy 1화 cabinet: 꼬리표가 없는 시계.
   선반을 쓸면 짐표가 하프 줄처럼 튕기고, 짐표 없는 셋만 조용하다. 셋을 화면 시계와 견주어 고른다.
   sfx: rustle = 짐표가 '사락' 튕기는 짧은 종이 소리(두 번째 인자 0~11 = 올라가는 음)
   sfx: glint = 시계 유리가 '팅' 반짝이는 아주 짧고 맑은 소리
   sfx: tick = 손목시계 초침 한 번(작고 마른 '똑') */
(function () {
  'use strict';
  var S = window.MYS && MYS.s1; if (!S || !S.toy) return;

  /* 크게 선 손목시계: 작은 화면에서도 초침이 읽혀야 해서 따로 그린다(정각의 2만 원짜리 — 흰 판·검은 끈) */
  function bigWatch() {
    var i, a, t = '', art = S.art('p_watch0');
    for (i = 0; i < 60; i++) if (i % 5) t += '<line x1="50" y1="46.5" x2="50" y2="49" stroke="#14162c" stroke-width=".7" opacity=".55" transform="rotate(' + i * 6 + ' 50 85)"/>';
    if (art) return '<svg viewBox="0 0 100 170" aria-hidden="true"><image href="' + S.url('p_watch0') + '" width="100" height="170"/><g transform="translate(51 85) scale(.845) translate(-50 -85)">' + t + '<g transform="translate(8 43) scale(.84)">' + S.ticks({ ink: '#14162c' }) + '<g class="hm"></g></g>' +
      '<g class="sec"><line x1="50" y1="95" x2="50" y2="47" stroke="#c5371f" stroke-width="2.6" stroke-linecap="round"/><circle cx="50" cy="85" r="3.2" fill="#c5371f"/></g></g></svg>';
    a = '<svg viewBox="0 0 100 170" aria-hidden="true">' +
      '<path d="M27 3q23-5 46 0l3 46H24zM24 121h52l-3 46q-23 5-46 0z" fill="#22243a" stroke="#0b0c1c" stroke-width="2"/>' +
      '<path d="M32 6l-2 40M68 6l2 40M30 125l2 38M70 125l-2 38" stroke="#5a5d80" stroke-width="1" stroke-dasharray="3 3" fill="none"/>' +
      '<rect x="95" y="79" width="5" height="12" rx="2" fill="#aab2bd" stroke="#0b0c1c" stroke-width="1.5"/>' +
      '<circle cx="50" cy="85" r="47" fill="#aab2bd" stroke="#0b0c1c" stroke-width="2.4"/><circle cx="50" cy="85" r="42.5" fill="#f7f3e8" stroke="#5b6274" stroke-width="1"/>' +
      t + '<g transform="translate(8 43) scale(.84)">' + S.ticks({ ink: '#14162c' }) + '<g class="hm"></g></g>' +
      '<g class="sec"><line x1="50" y1="95" x2="50" y2="47" stroke="#c5371f" stroke-width="2.2" stroke-linecap="round"/><circle cx="50" cy="85" r="3" fill="#c5371f"/></g>' +
      '<path d="M16 68a38 38 0 0 1 27-24" stroke="#fff" stroke-width="3" fill="none" opacity=".8" stroke-linecap="round"/></svg>';
    return a;
  }
  function setWatch(node, v) {
    node.querySelector('.hm').innerHTML = S.hands(v, { sec: false, ink: '#14162c' });
    node.querySelector('.sec').setAttribute('transform', 'rotate(' + (Math.floor(v % 60) * 6) + ' 50 85)');
  }
  function anim(e, kf, o) { if (e && e.animate) return e.animate(kf, o); return null; }

  S.toyArt = S.toyArt || {}; S.toyArt.cabinet = ['p_watches', 'p_watch0'];

  S.toy('cabinet', function (api) {
    var el = api.el, mk = api.mk, C = api.clock, L = api.L;
    if (api.fast) { api.wait(30).then(api.done); return; }
    var rng = MYS.rng.mulberry32(Math.floor(C.now()) + 17), RM = MYS.ui.reduceMotion();
    var phase = 0, busy = false, missed = false, items = [], shelves = [], stopF = null, kb = -1;

    var dim = mk('div', { class: 'dim' }), cab = mk('div', { class: 'cab' }), stage = mk('div', { class: 'stage' });
    el.appendChild(dim); el.appendChild(cab); el.appendChild(stage);
    cab.appendChild(mk('div', { class: 'back' }));

    /* 짐표 없는 자리: 단마다 하나 */
    var empty = [1 + Math.floor(rng() * 2), Math.floor(rng() * 2) * 3, 1 + Math.floor(rng() * 2)];
    var kinds = [1, 2, 3, 4, 5, 1, 3, 2, 5], ki = 0, num = 21;
    [0, 1, 2].forEach(function (r) {
      var row = mk('div', { class: 'row' }, [mk('i', { class: 'rail' }), mk('i', { class: 'plank' }), mk('i', { class: 'lamp' })]);
      var sh = { e: row, items: [], done: false };
      cab.appendChild(row); shelves.push(sh);
      [0, 1, 2, 3].forEach(function (c) {
        var none = empty[r] === c, w = S.watch(none ? 0 : kinds[ki++], 36000 + Math.floor(rng() * 3600));
        var sway = mk('div', { class: 'sway' }, [w.e]);
        var tg = none ? null : mk('div', { class: 'tg' }, [mk('i', { class: 'str' }), mk('b', null, [mk('em'), mk('span', { text: '0' + (num += 3) })])]);
        if (tg) sway.appendChild(tg);
        var it = { e: mk('div', { class: 'it' + (none ? ' none' : '') }, [mk('i', { class: 'hook' }), sway, mk('i', { class: 'gl' })]), sway: sway, tg: tg, none: none, hit: false, r: r, c: c };
        row.appendChild(it.e); sh.items.push(it); items.push(it);
      });
    });
    var cloth = mk('div', { class: 'cloth' }); cloth.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M-2 -2H102V88Q92 99 82 86T60 90T38 86T16 91T-2 84Z" fill="#5a2436" stroke="#0b0c1c" stroke-width=".8"/><path d="M14 0Q10 45 17 86M38 0Q42 40 37 83M63 0Q58 50 62 87M87 0Q92 44 84 84" stroke="#341322" stroke-width="3" fill="none" opacity=".8"/><path d="M24 0Q27 50 24 84M74 0Q71 40 76 85" stroke="#8a4053" stroke-width="2" fill="none" opacity=".7"/></svg>';
    cab.appendChild(cloth);

    function layout() {
      var g = api.geo(), W = g.W, top = 56, bot = g.H - g.ph - 2, cw = Math.min(W - 16, 440), ch = Math.min(bot - top, cw * 1.55);
      cab.style.left = (W - cw) / 2 + 'px'; cab.style.width = cw + 'px'; cab.style.top = top + (bot - top - ch) / 2 + 'px'; cab.style.height = ch + 'px';
      var rh = (ch - 26) / 3, art = !!el.querySelector('.s1-watch.art'), ww = Math.min((cw - 20) / 4 * (art ? 0.74 : 0.7), (rh - 12) / (art ? 2.4 : 1.5));
      el.classList.toggle('arted', art);
      el.style.setProperty('--ww', ww + 'px'); el.style.setProperty('--rh', rh + 'px');
      if (phase === 1) place();
    }
    /* 쓸기 */
    function twang(it, dir) {
      var first = !it.hit; it.hit = true; if (first && it.tg) it.tg.classList.add('down');
      var k = it.r * 4 + it.c;
      if (it.none) {
        if (it.glT) return; it.glT = setTimeout(function () { it.glT = 0; }, 500);
        it.e.classList.remove('shine'); void it.e.offsetWidth; it.e.classList.add('shine'); api.sfx('glint');
      } else {
        api.sfx('rustle', k); api.vib(6);
        var a = RM ? 8 : 34 * dir;
        anim(it.tg, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(' + -a + 'deg)', offset: 0.1 }, { transform: 'rotate(' + a * 0.66 + 'deg)', offset: 0.27 }, { transform: 'rotate(' + -a * 0.42 + 'deg)', offset: 0.45 }, { transform: 'rotate(' + a * 0.24 + 'deg)', offset: 0.64 }, { transform: 'rotate(' + -a * 0.1 + 'deg)', offset: 0.82 }, { transform: 'rotate(0deg)' }], { duration: 1100, easing: 'ease-out' });
        anim(it.sway, [{ transform: 'rotate(0)' }, { transform: 'rotate(' + -dir * 5 + 'deg)' }, { transform: 'rotate(' + dir * 2.5 + 'deg)' }, { transform: 'rotate(0)' }], { duration: 700, easing: 'ease-out' });
        it.e.classList.add('rang'); clearTimeout(it.rt); it.rt = setTimeout(function () { it.e.classList.remove('rang'); }, 380);
      }
      if (first) {
        var sh = shelves[it.r];
        if (!sh.done && sh.items.every(function (q) { return q.hit; })) {
          sh.done = true; sh.e.classList.add('done');
          if (stopF) { stopF(); stopF = null; }
          if (shelves.every(function (q) { return q.done; })) { phase = -1; setTimeout(function () { if (api.alive()) line(); }, 620); }
        }
      }
    }
    var last = null;
    function sweep(e) {
      var x = e.clientX, y = e.clientY;
      if (!last) last = { x: x, y: y };
      var n = Math.max(1, Math.ceil(Math.max(Math.abs(x - last.x), Math.abs(y - last.y)) / 12)), i, dir = x >= last.x ? 1 : -1;
      var rects = items.map(function (it) { return it.e.getBoundingClientRect(); });
      for (i = 1; i <= n; i++) {
        var px = last.x + (x - last.x) * i / n, py = last.y + (y - last.y) * i / n;
        items.forEach(function (it, j) {
          var r = rects[j], inside = px >= r.left + r.width * 0.14 && px <= r.right - r.width * 0.14 && py >= r.top - 4 && py <= r.bottom + 4;
          if (inside && !it.in) { it.in = true; twang(it, dir); } else if (!inside) it.in = false;
        });
      }
      last = { x: x, y: y };
    }
    var down = false;
    function release() { down = false; last = null; items.forEach(function (q) { q.in = false; }); }
    api.on(el, 'pointerdown', function (e) { if (phase !== 0) return; down = true; last = null; if (stopF) { stopF(); stopF = null; } try { el.setPointerCapture(e.pointerId); } catch (x) {} sweep(e); });
    api.on(el, 'pointermove', function (e) { if (phase === 0 && (down || e.pointerType === 'mouse')) sweep(e); });
    api.on(el, 'pointerup', release); api.on(el, 'pointercancel', release);

    /* 셋이 앞으로 */
    var trio = [], echo = null, names = ['lag', 'ok', 'early'];
    function line() {
      phase = 1; api.unhint();
      names = MYS.rng.shuffle(rng, names.slice());
      var none = items.filter(function (i) { return i.none; }), hr = el.getBoundingClientRect();
      var from = none.map(function (it) { return it.e.querySelector('.s1-watch').getBoundingClientRect(); });
      el.classList.add('two'); api.sfx('cloth');
      names.forEach(function (kind, i) {
        var b = mk('button', { type: 'button', class: 'bw', 'aria-label': L((i + 1) + '번째 시계', 'Watch ' + (i + 1)) }, [mk('i', { class: 'halo' }), mk('div', { class: 'face' })]);
        b.lastChild.innerHTML = bigWatch(); stage.appendChild(b);
        var t = { e: b, f: b.lastChild, kind: kind, last: null, from: from[i] };
        trio.push(t); MYS.dev.reg('toy.cabinet.' + kind, b);
        api.on(b, 'click', function (ev) { ev.stopPropagation(); pick(t); });
      });
      echo = mk('div', { class: 'echo' }, [mk('em', { text: L('화면 시계', 'SCREEN CLOCK') }), mk('div', { class: 'dial' }), mk('b', { text: '' })]);
      echo.children[1].innerHTML = S.faceSvg(C.now(), { paper: '#f7f0dc', rim: '#b98a3a', rimw: 6, ink: '#14162c', sec: false });
      var sec = echo.querySelector('.h'), ns = 'http://www.w3.org/2000/svg', g2 = document.createElementNS(ns, 'g'), ln = document.createElementNS(ns, 'line'), tk = '', i;
      for (i = 0; i < 60; i++) if (i % 5) tk += '<line x1="50" y1="6" x2="50" y2="8.6" stroke="#14162c" stroke-width=".7" opacity=".55" transform="rotate(' + i * 6 + ' 50 50)"/>';
      sec.parentNode.insertAdjacentHTML('afterbegin', tk);
      ln.setAttribute('x1', 50); ln.setAttribute('y1', 61); ln.setAttribute('x2', 50); ln.setAttribute('y2', 9); ln.setAttribute('stroke', '#c5371f'); ln.setAttribute('stroke-width', '2.4'); ln.setAttribute('stroke-linecap', 'round');
      g2.appendChild(ln); sec.parentNode.appendChild(g2); echo.sec = g2; echo.h = sec;
      stage.appendChild(echo);
      place();
      /* 선반에서 걸어 나온다 */
      trio.forEach(function (t, i) {
        var to = t.f.getBoundingClientRect(), f = t.from, s = f.height / to.height;
        anim(t.f, [{ transform: 'translate(' + (f.left + f.width / 2 - to.left - to.width / 2) + 'px,' + (f.top + f.height / 2 - to.top - to.height / 2) + 'px) scale(' + s + ')' }, { transform: 'none' }], { duration: RM ? 1 : 520, delay: i * 70, easing: 'cubic-bezier(.2,1.15,.35,1)', fill: 'backwards' });
      });
      /* 화면 시계가 윗줄에서 내려온다 */
      var hc = S.hud && S.hud.clock;
      if (hc) {
        anim(hc, [{ filter: 'none' }, { filter: 'brightness(1.8) drop-shadow(0 0 14px #f2b441)' }, { filter: 'brightness(1.3) drop-shadow(0 0 8px #f2b441)' }, { filter: 'none' }], { duration: 1400 });
        var a = hc.getBoundingClientRect(), d = echo.getBoundingClientRect();
        anim(echo, [{ transform: 'translate(' + (a.left + a.width / 2 - d.left - d.width / 2) + 'px,' + (a.top + a.height / 2 - d.top - d.height / 2) + 'px) scale(.24)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: RM ? 1 : 560, delay: 220, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' });
      }
      void hr;
      api.hint('1초도 안 틀리는 시계는 어느 것?', 'Which one is right to the second?');
      api.help(function () { if (busy) return; var t = trio.filter(function (q) { return q.kind === 'ok'; })[0]; t.e.classList.add('tip'); busy = true; setTimeout(function () { busy = false; pick(t); }, 900); });
    }
    function place() {
      if (!trio.length) return;
      var g = api.geo(), W = g.W, top = 58, bot = g.H - g.ph - 2, H = bot - top, bw = Math.min((Math.min(W, 460) - 16) / 3, H * 0.52 / 1.7), es = Math.min(W * 0.52, H * 0.36, 208);
      var gap = Math.min(92, Math.max(60, H * 0.13)), total = es + gap + bw * 1.7, y0 = top + Math.max(0, (H - total) * 0.55);
      echo.style.width = es + 'px'; echo.style.left = (W - es) / 2 + 'px'; echo.style.top = y0 + 'px';
      trio.forEach(function (t, i) { t.e.style.width = bw + 'px'; t.e.style.height = bw * 1.7 + 'px'; t.e.style.left = W / 2 + (i - 1.5) * bw + 'px'; t.e.style.top = y0 + es + gap + 'px'; });
    }
    var lastE = null;
    api.raf(function () {
      if (phase < 1 || !echo) return;
      var now = C.now() + 1e-6, v = Math.floor(now);
      if (v !== lastE) {
        var had = lastE != null; lastE = v;
        echo.h.innerHTML = S.hands(v, { sec: false, ink: '#14162c' }); echo.sec.setAttribute('transform', 'rotate(' + (v % 60) * 6 + ' 50 50)'); echo.lastChild.textContent = C.fmt(v);
        if (had) { api.sfx('tick'); beat(echo.children[1]); }
      }
      trio.forEach(function (t) {
        var w = Math.floor(t.kind === 'lag' ? now - 3 : t.kind === 'early' ? now + 0.5 : now);
        if (w !== t.last) { var h2 = t.last != null; t.last = w; setWatch(t.f, w); if (h2) beat(t.f.firstChild); }
      });
    });
    function beat(n) {
      anim(n, [{ transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(242,180,65,0))' }, { transform: 'scale(1.055)', filter: 'drop-shadow(0 0 11px rgba(242,180,65,.95))', offset: 0.18 }, { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(242,180,65,0))' }], { duration: 430, easing: 'ease-out' });
    }
    function pick(t) {
      if (phase !== 1 || busy) return;
      if (t.kind === 'ok') {
        phase = 2; busy = true; api.unhint(); api.help(null); api.sfx('badge'); api.vib([14, 40, 24]);
        t.e.classList.add('win'); el.classList.add('won');
        echo.classList.add('win');
        api.wait(1250).then(api.done); return;
      }
      busy = true; api.sfx('nope'); api.vib([12, 40, 12]); if (!missed) { missed = true; api.miss(); }
      t.e.classList.add('no');
      api.wait(420).then(function () {
        el.classList.add('mute'); api.unhint();
        return api.say('jg', 'rule', t.kind === 'lag' ? '3초 늦습니다.' : '반 박자 빠릅니다.', t.kind === 'lag' ? 'Three seconds slow.' : 'Half a beat early.');
      }).then(function () {
        if (!api.alive()) return;
        el.classList.remove('mute'); busy = false; t.e.classList.add('out');
        api.hint('1초도 안 틀리는 시계는 어느 것?', 'Which one is right to the second?');
      });
    }
    api.on(document, 'keydown', function (e) {
      if (busy || (phase !== 0 && phase !== 1)) return;
      var k = e.key, n = phase ? 3 : 3;
      if (k === 'ArrowLeft' || k === 'ArrowUp') { kb = kb < 0 ? 0 : (kb + n - 1) % n; e.preventDefault(); }
      else if (k === 'ArrowRight' || k === 'ArrowDown') { kb = (kb + 1) % n; e.preventDefault(); }
      else if (k === 'Enter' || k === ' ') {
        if (phase === 1 && e.target.closest && e.target.closest('.bw')) return;      // Tab 으로 고른 시계: 그 단추의 누르기에 맡긴다
        e.preventDefault(); if (kb < 0) kb = 0;
        if (phase === 1) { pick(trio[kb]); return; }
        shelves[kb].items.forEach(function (it, i) { setTimeout(function () { if (api.alive() && phase === 0) twang(it, 1); }, i * 90); });
      } else return;
      shelves.forEach(function (s, i) { s.e.classList.toggle('kb', phase === 0 && i === kb); });
      trio.forEach(function (t, i) { t.e.classList.toggle('kb', i === kb); });
    });
    api.on(document, 'keyup', function (e) { if (e.key === ' ' && !(e.target.closest && e.target.closest('.bw'))) e.preventDefault(); });
    api.bus('s1:layout', layout);
    layout();
    shelves.forEach(function (s, i) { MYS.dev.reg('toy.cabinet.shelf' + i, s.e); });
    api.sfx('cloth');
    api.hint('선반을 손끝으로 쓸어 보세요', 'Sweep your finger along a shelf');
    api.wait(650).then(function () {
      if (phase !== 0 || shelves.some(function (s) { return s.done; }) || items.some(function (i) { return i.hit; })) return;
      var a = shelves[0].e.getBoundingClientRect(), h = el.getBoundingClientRect(), y = (a.top - h.top + a.height * 0.6) / h.height;
      stopF = S.finger(el, [[(a.left - h.left + 14) / h.width, y], [(a.right - h.left - 14) / h.width, y]], { ms: 1200, loop: 6 });
    });
    api.help(function () {
      if (phase !== 0) return;
      items.filter(function (i) { return !i.hit; }).forEach(function (it, i) { setTimeout(function () { if (api.alive()) twang(it, 1); }, i * 110); });
    });
    api.onend(function () { items.forEach(function (i) { clearTimeout(i.glT); clearTimeout(i.rt); }); });
  });
})();
