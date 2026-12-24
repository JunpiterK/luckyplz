/* 10분 사건부 시즌 1 — stage: 배경·카메라·인물·소품·전표·도장·큰 글자·먹 번짐 전환.
   그림 상자(.s1-art, 9:16)는 화면 폭에 맞춰 위에 붙고, 남는 아래는 말 상자 자리다 — 옆을 잘라 단서를 놓치지 않게. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.D) return;
  var el = S.el, St = S.stage = {}, d = {}, cur = { bg: 'black', cam: null, face: null, chars: {}, order: [], prop: null }, G = {};
  var RATIO = 9 / 16, RM = MYS.ui.reduceMotion();

  /* ── 뼈대 ── */
  St.build = function () {
    if (d.root) return d.root;
    d.root = el('div', { class: 's1', 'data-lang': S.lang() }, [
      d.view = el('div', { class: 's1-view' }, [
        d.cam = el('div', { class: 's1-cam' }, [
          d.art = el('div', { class: 's1-art' }, [
            d.a = el('img', { class: 's1-bg', alt: '', draggable: 'false' }), d.b = el('img', { class: 's1-bg', alt: '', draggable: 'false' }),
            d.dial = el('div', { class: 's1-dial', hidden: true }), d.fx = el('canvas', { class: 's1-fx' }), d.spots = el('div', { class: 's1-spots' })
          ])
        ]),
        d.shade = el('div', { class: 's1-shade' })
      ]),
      d.chars = el('div', { class: 's1-chars' }),
      d.prop = el('div', { class: 's1-prop', hidden: true }),
      d.toy = el('div', { class: 's1-toy', hidden: true }),
      d.talk = el('div', { class: 's1-talk' }),
      d.over = el('div', { class: 's1-over' }),
      d.ink = el('canvas', { class: 's1-ink', hidden: true }),
      d.hud = el('div', { class: 's1-hud' }),
      d.sheet = el('div', { class: 's1-sheets' })
    ]);
    St.d = d;
    window.addEventListener('resize', St.layout);
    if (window.ResizeObserver) try { new ResizeObserver(St.layout).observe(d.root); } catch (e) {}
    return d.root;
  };
  St.mount = function (host) { St.build(); if (d.root.parentNode !== host) host.appendChild(d.root); d.root.setAttribute('data-lang', S.lang()); St.layout(); fxLoop(); };
  St.unmount = function () { if (d.root && d.root.parentNode) d.root.parentNode.removeChild(d.root); if (d.sides) d.sides.hidden = true; };
  St.geo = function () { return G; };

  St.layout = function () {
    if (!d.root || !d.root.clientWidth) return;
    var W = d.root.clientWidth, H = d.root.clientHeight;
    var res = Math.min(H * 0.2, 170), aw = Math.max(W, (H - res) * RATIO), ah = aw / RATIO;
    if (ah < H - res) { ah = H - res; aw = ah * RATIO; }
    var ph = Math.round(Math.max(132, Math.min(H * 0.2, 190))), sh = Math.min(H * 0.665, W * 1.46);
    G = { W: W, H: H, aw: aw, ah: ah, ax: (W - aw) / 2, ay: 0, ph: ph, sh: sh, sw: sh * 0.75 };
    var st = d.root.style;
    st.setProperty('--W', W + 'px'); st.setProperty('--H', H + 'px'); st.setProperty('--aw', aw + 'px'); st.setProperty('--ah', ah + 'px');
    st.setProperty('--ax', G.ax + 'px'); st.setProperty('--ph', ph + 'px'); st.setProperty('--sh', sh + 'px'); st.setProperty('--u', (Math.min(W, 620) / 100) + 'px');
    var k = Math.min(1.5, window.devicePixelRatio || 1); fx.k = Math.min(1, 520 / aw) * k > 1 ? 1 : Math.min(1, 520 / aw) * k;
    d.fx.width = Math.round(aw * fx.k); d.fx.height = Math.round(ah * fx.k);
    camApply(true); placeChars();
    MYS.bus.emit('s1:layout', G);
  };

  /* ── 배경 ── */
  var front = null;
  function putBg(id, im) {
    var next = front === d.a ? d.b : d.a, prev = front;
    if (id === 'black' || !im) { d.a.classList.remove('on'); d.b.classList.remove('on'); front = null; }
    else { next.src = im.src; next.classList.add('on'); next.style.zIndex = 2; if (prev && prev !== next) { prev.style.zIndex = 1; } front = next; }
    d.root.setAttribute('data-bg', id);
    setDial(id); fxSet(S.bgMeta(id), id); var sx = d.art.querySelector('.s1-star'); if (sx) sx.remove();
    if (prev && prev !== front) { var p = prev; setTimeout(function () { if (p !== front) p.classList.remove('on'); }, 460); }
    sides(im);
  }
  function sides(im) {
    if (!d.sides) { d.sides = el('div', { class: 's1-sides', 'aria-hidden': 'true' }); document.body.insertBefore(d.sides, document.body.firstChild); }
    d.sides.hidden = false; d.sides.style.backgroundImage = im ? 'url("' + im.src + '")' : 'none';
  }
  /* how: cut 바로 · ink 먹이 번졌다 걷힌다 · slow 천천히 · (없음) 짧은 겹침 */
  St.bg = function (id, how) {
    var g = S.gen; cur.bg = id;
    return (id === 'black' ? Promise.resolve(null) : S.img(S.bgArt(id))).then(function (im) {
      if (g !== S.gen) return new Promise(function () {});
      St.cam(null, true); St.offAll(how === 'cut'); St.prop(null);
      if (how === 'ink' && !RM && !S.fast) return ink(1, 230).then(function () { d.root.classList.add('cutbg'); putBg(id, im); void d.root.offsetWidth; d.root.classList.remove('cutbg'); return ink(0, 300); });
      if (how === 'cut' || how === undefined || S.fast) { d.root.classList.toggle('cutbg', how === 'cut'); putBg(id, im); void d.root.offsetWidth; d.root.classList.remove('cutbg'); return S.wait(how === 'cut' ? 60 : 260); }
      d.root.classList.add('slowbg'); putBg(id, im); return S.wait(1100).then(function () { d.root.classList.remove('slowbg'); });
    });
  };
  St.curBg = function () { return cur.bg; };

  /* 그림 속 빈 시계 판에 바늘 */
  var dialAt = null, dialT = null;
  function dialNow() { return dialT == null ? S.clock.wall() : dialT; }
  function setDial(id) {
    var m = S.bgMeta(id); dialAt = m.dial || null; dialT = m.t ? m.t.split(':').reduce(function (a, b) { return a * 60 + +b; }, 0) : null; d.dial.hidden = !dialAt; if (!dialAt) return;
    var x = dialAt[0], y = dialAt[1], r = dialAt[2];
    d.dial.style.left = (x - r) * 100 + '%'; d.dial.style.top = (y - r * RATIO) * 100 + '%'; d.dial.style.width = r * 200 + '%'; d.dial.style.height = r * 200 * RATIO + '%';
    d.dial.style.transform = dialAt[3] ? 'scaleX(' + dialAt[3] + ')' : '';
    d.dial.innerHTML = S.faceSvg(dialNow(), { plate: false });
  }
  St.tickDial = function () { if (dialAt) { var h = d.dial.querySelector('.h'); if (h) h.innerHTML = S.hands(dialNow()); } };
  St.dial = function (html) { if (html != null) { d.dial.hidden = false; d.dial.innerHTML = html; } return d.dial; };

  /* ── 카메라: 배경만 당긴다. face 는 인물 층을 당긴다 ── */
  function camApply(now) {
    var c = cur.cam, t = 'none';
    if (c) {
      var s = c[2], px = G.ax + c[0] * G.aw, py = c[1] * G.ah, tx = G.W / 2 - px * s, ty = Math.min(G.H * 0.40, G.H * 0.5) - py * s;
      tx = Math.min(-G.ax * s, Math.max(G.W - (G.ax + G.aw) * s, tx)); ty = Math.min(0, Math.max(G.H - G.ph * 0.6 - G.ah * s, ty));
      t = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
    }
    d.cam.style.transition = now ? 'none' : ''; d.cam.style.transform = t; if (now) { void d.cam.offsetWidth; d.cam.style.transition = ''; }
  }
  St.cam = function (name, now) {
    var m = S.bgMeta(cur.bg); cur.cam = name && m.cams && m.cams[name] ? m.cams[name] : null;
    d.root.classList.toggle('zoomed', !!cur.cam); camApply(now || S.fast);
    if (cur.face) { cur.face = null; d.chars.style.transform = ''; }
    return S.wait(now ? 0 : 200);
  };
  /* 천천히 밀어 넣기(push-in): 긴 한 장면. 누르면 끊는다 */
  St.push = function (c, ms) {
    if (!c) return S.wait(0); cur.cam = c; d.root.classList.add('zoomed'); camApply(); if (!RM && !S.fast) d.cam.style.transition = 'transform ' + ms + 'ms cubic-bezier(.25,.1,.25,1)';
    return S.talk.gate(700, ms);
  };
  /* 달 옆의 별(배경 sky). on 어두운 가장자리 바로 앞 · gone 달 뒤 · back 반대편에서 한 프레임에 툭 */
  St.star = function (k) {
    var o = d.art.querySelector('.s1-star'), m = S.bgMeta(cur.bg).moon; if (o) o.remove(); if (k === 'gone' || !m) return;
    var a = k === 'back' ? -0.67 : Math.PI + 0.13, q = k === 'back' ? 1.045 : 1.09;
    d.art.appendChild(el('i', { class: 's1-star' + (k === 'back' ? ' back' : ''), style: { left: (m[0] + Math.cos(a) * m[2] * q) * 100 + '%', top: (m[1] + Math.sin(a) * m[2] * q * RATIO) * 100 + '%' } }));
  };
  St.camTo = function (x, y, s) { cur.cam = [x, y, s]; d.root.classList.add('zoomed'); camApply(); };
  /* 얼굴로 확 당기기: 0.12초 멈춤 + 1.35배 */
  St.face = function (who) {
    var c = cur.chars[who]; if (!c) return S.wait(0);
    cur.face = who; var f = (S.meta.who[who] || {}).face || [0.5, 0.24], bx = c.x * G.W, x = bx + (f[0] - 0.5) * G.sw, y = G.H - G.ph + 26 - G.sh * (1 - f[1]);
    d.chars.style.transformOrigin = x + 'px ' + y + 'px'; d.chars.classList.add('punch'); d.chars.style.transform = 'scale(1.34)';
    return S.wait(170).then(function () { d.chars.classList.remove('punch'); });
  };

  /* ── 인물 ── */
  function names() { return cur.order.filter(function (w) { return cur.chars[w]; }); }
  function placeChars() {
    var n = names(), one = n.length < 2;
    n.forEach(function (w) {
      var c = cur.chars[w], left = w === 'bom' || (n.indexOf('bom') < 0 && n[0] === w);
      c.x = one ? 0.5 : left ? 0.31 : 0.73; c.e.style.left = c.x * 100 + '%'; c.e.classList.toggle('two', !one);
    });
  }
  St.show = function (who, ex) {
    var id = S.whoArt(who, ex); if (!id) return Promise.resolve();
    var g = S.gen; if (cur.prop === 'score') d.prop.classList.add('aside');   /* 악보가 말하는 얼굴을 가리지 않게 옆으로 비킨다 */
    return S.img(id).then(function (im) {
      if (g !== S.gen || !im) return;
      var c = cur.chars[who], fresh = !c;
      if (fresh) {
        c = cur.chars[who] = { e: el('div', { class: 's1-ch enter', 'data-who': who }), im: null, ex: null };
        d.chars.appendChild(c.e); cur.order = cur.order.filter(function (w) { return w !== who; }); cur.order.push(who);
        /* 세 사람째면 가장 먼저 온 사람이 물러난다(봄은 남는다) */
        var n = names(); if (n.length > 2) St.off(n.filter(function (w) { return w !== who && w !== 'bom'; })[0] || n[0]);
      }
      if (c.ex !== ex) {
        var old = c.im, ni = el('img', { class: 's1-chi', alt: '', src: im.src, draggable: 'false' }); c.e.appendChild(ni); c.im = ni; c.ex = ex;
        if (old) { ni.classList.add('swap'); setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); ni.classList.remove('swap'); }, S.fast ? 10 : 130); }
      }
      placeChars(); St.focus(who);
      if (fresh) { void c.e.offsetWidth; c.e.classList.remove('enter'); }
    });
  };
  St.focus = function (who) { names().forEach(function (w) { cur.chars[w].e.classList.toggle('dim', !!who && w !== who); cur.chars[w].e.classList.toggle('talk', w === who); }); };
  St.off = function (who, now) {
    if (who === 'all' || !who) return St.offAll(now);
    var c = cur.chars[who]; if (!c) return; delete cur.chars[who]; cur.order = cur.order.filter(function (w) { return w !== who; });
    if (now) { c.e.remove(); } else { c.e.classList.add('leave'); setTimeout(function () { c.e.remove(); }, 240); }
    if (cur.face === who) { cur.face = null; d.chars.style.transform = ''; }
    placeChars(); if (names().length === 1) St.focus(names()[0]);
  };
  St.offAll = function (now) { names().forEach(function (w) { St.off(w, now); }); cur.face = null; if (d.chars) d.chars.style.transform = ''; };
  St.has = function (who) { return !!cur.chars[who]; };

  /* ── 소품: 그림 + 위에 얹는 글(S.propKit[id](상자)) ── */
  S.propKit = S.propKit || {};
  St.prop = function (id, args) {
    St.propArg = args || [];
    if (!id || id === 'off') { cur.prop = null; d.root.classList.remove('propped'); if (!d.prop.hidden) { d.prop.classList.add('leave'); var p = d.prop; setTimeout(function () { if (!cur.prop) { p.hidden = true; p.textContent = ''; } p.classList.remove('leave'); }, S.fast ? 0 : 190); } return Promise.resolve(); }
    cur.prop = id; var g = S.gen;
    return Promise.all(S.propArt(id).map(S.img)).then(function (ims) {
      var im = ims[0]; if (g !== S.gen || cur.prop !== id) return;
      d.prop.textContent = ''; d.prop.hidden = false; d.prop.classList.remove('aside'); d.prop.setAttribute('data-p', id); d.root.classList.add('propped');
      var box = el('div', { class: 's1-pbox' }); if (im) box.appendChild(el('img', { class: 's1-pimg', alt: '', src: im.src, draggable: 'false' }));
      if (S.propKit[id]) try { S.propKit[id](box, im); } catch (e) { MYS.dev.err('prop:' + id, e); }
      d.prop.appendChild(box); return S.wait(260).then(function () { return box; });
    });
  };
  St.propBox = function () { return d.prop.querySelector('.s1-pbox'); };

  /* ── 분실물 신고서 ── */
  var slip = null;
  St.slip = function (k, o) {
    var L = S.L;
    if (k === 'off') { if (slip) { var s0 = slip; slip = null; s0.classList.add('leave'); setTimeout(function () { s0.remove(); }, 260); } return S.wait(260); }
    if (!slip) {
      slip = el('div', { class: 's1-slip' }, [
        el('div', { class: 'h' }, [el('b', { text: L('분실물 신고서', 'LOST PROPERTY') }), el('i', { text: L('섬 호텔 · 분실물 센터', 'Island Hotel · Lost & Found') })]),
        el('div', { class: 'r', 'data-r': 'what' }, [el('span', { text: L('무엇을', 'What') }), el('b')]),
        el('div', { class: 'r', 'data-r': 'when' }, [el('span', { text: L('잃어버린 때', 'When lost') }), el('b')]),
        el('div', { class: 'r', 'data-r': 'who' }, [el('span', { text: L('신고인', 'Filed by') }), el('b', { text: L('루바토', 'Rubato') })])
      ]);
      d.over.appendChild(slip); S.sfx('paper');
    }
    if (k === 'file') return fileSlip();
    var row = slip.querySelector('[data-r=' + (k === 'found' ? 'what' : k) + '] b'); if (!row) return S.wait(0);
    if (k === 'when' && !slip.classList.contains('nowho')) { var lab = slip.querySelector('[data-r=when] span'); lab.innerHTML = L('잃어버<s>린</s><em>릴</em> 때', 'When <s>lost</s><em class="b">to be lost</em>'); }
    row.textContent = S.tx(o); row.className = 'w'; oneLine(row); S.sfx('pen');
    if (k === 'found') { var fw = slip.querySelector('[data-r=when]'); fw.querySelector('span').textContent = L('찾은 때', 'When found'); fw.querySelector('b').textContent = L('0시 20분', '00:20'); fw.querySelector('b').className = 'w';
      var st = el('i', { class: 's1-stampx', text: L('찾음', 'FOUND') }); slip.appendChild(st); S.sfx('stamp'); MYS.ui.vib(18); }
    if (k === 'what' && slip.querySelector('[data-r=who] b')) slip.classList.toggle('nowho', !!o && /2월|FEB/.test(o.ko + o.en));
    return S.wait(420);
  };

  /* 손글씨 한 줄: 좁은 화면의 긴 영어는 두 줄로 겹치지 않게 글자를 줄인다 */
  function oneLine(b) { b.style.fontSize = ''; var z = parseFloat(getComputedStyle(b).fontSize), lo = z * 0.62; while (z > lo && b.offsetHeight > z * 1.7) { z -= 0.75; b.style.fontSize = z + 'px'; } }

  /* 시즌의 첫 손길: 신고서에 접수 도장을 찍는다. 누르는 순간 찍히고, 가만히 있으면 4초 뒤 저절로 찍힌다 */
  function fileSlip() {
    var L = S.L, g = S.gen, sl = slip; S.talk.hide();
    return new Promise(function (ok) {
      var done = false, b = el('button', { type: 'button', class: 's1-filebtn', 'aria-label': L('접수 도장 찍기', 'Stamp it as received') }, [el('i'), el('span', { text: L('접수', 'FILE') })]);
      function go() {
        if (done || g !== S.gen) return; done = true; b.classList.add('down');
        S.wait(110).then(function () { b.remove(); sl.appendChild(el('i', { class: 's1-stampx file', text: L('접수', 'FILED') })); sl.classList.add('thunk'); S.sfx('stamp'); MYS.ui.vib(26); return S.wait(780); }).then(ok);
      }
      b.addEventListener('pointerdown', function (e) { e.stopPropagation(); e.preventDefault(); go(); });
      b.addEventListener('click', function (e) { e.stopPropagation(); go(); });
      sl.appendChild(b); MYS.dev.reg('s1.file', b); S.wait(S.fast ? 20 : 4200).then(go);
    });
  }

  /* ── 큰 글자 · 제목 · 도장 ── */
  St.big = function (txt, ms, cls) {
    var b = el('div', { class: 's1-big ' + (cls || '') }, [el('b', { text: txt })]); d.over.appendChild(b);
    return S.wait(ms || 900).then(function () { b.classList.add('leave'); setTimeout(function () { b.remove(); }, 200); });
  };
  St.title = function (ep) {
    var t = el('div', { class: 's1-title' }, [el('i', { text: S.L('10분 사건부', 'TEN-MINUTE CASEBOOK') }), el('em', { text: S.L(ep.n + '화', 'EPISODE ' + ep.n) }), el('b', { text: S.tx(ep) })]);
    d.over.appendChild(t); return new Promise(function (ok) {
      var g = S.gen, done = false, f = function () { if (done || g !== S.gen) return; done = true; t.classList.add('leave'); setTimeout(function () { t.remove(); }, 300); ok(); };
      t.addEventListener('click', f); setTimeout(f, S.fast ? 60 : 2100);
    });
  };
  var STAMP = { solved: ['해결', 'SOLVED'], clear: ['결백', 'CLEARED'], denied: ['기각', 'DENIED'], late: ['늦음', 'LATE'], sealed: ['봉인', 'SEALED'], hit: ['반박', 'OBJECTION'] };
  St.stamp = function (k, ms) {
    var w = STAMP[k] || STAMP.solved, s = el('div', { class: 's1-stamp k-' + k }, [el('b', { text: S.L(w[0], w[1]) })]); d.over.appendChild(s); S.sfx('stamp'); MYS.ui.vib(24);
    return S.wait(ms || 900).then(function () { s.classList.add('leave'); setTimeout(function () { s.remove(); }, 260); });
  };
  St.flash = function (cls) { var f = el('div', { class: 's1-flash ' + (cls || '') }); d.over.appendChild(f); setTimeout(function () { f.remove(); }, 420); };
  St.clearOver = function () { d.over.textContent = ''; slip = null; };

  /* ── 먹 번짐: 90×160 노이즈 문턱값 마스크를 부드럽게 키운다 ── */
  var nz = null, IW = 72, IH = 128, inkRaf = 0;
  function noiseMap() {
    if (nz) return nz; nz = new Float32Array(IW * IH);
    function grid(n, seed) { var r = MYS.rng.mulberry32(seed), a = []; for (var i = 0; i < (n + 1) * (n + 1); i++) a.push(r()); return function (u, v) { var x = u * n, y = v * n, i = x | 0, j = y | 0, fx1 = x - i, fy = y - j; fx1 = fx1 * fx1 * (3 - 2 * fx1); fy = fy * fy * (3 - 2 * fy); var A = a[j * (n + 1) + i], B = a[j * (n + 1) + i + 1], C1 = a[(j + 1) * (n + 1) + i], D = a[(j + 1) * (n + 1) + i + 1]; return A + (B - A) * fx1 + (C1 - A) * fy + (A - B - C1 + D) * fx1 * fy; }; }
    var g1 = grid(3, 7), g2 = grid(7, 19), g3 = grid(17, 23), g4 = grid(34, 5), i, j;
    for (j = 0; j < IH; j++) for (i = 0; i < IW; i++) { var u = i / IW, v = j / IH, dx = u - 0.5, dy = (v - 0.45) * 1.3, r0 = Math.sqrt(dx * dx + dy * dy); nz[j * IW + i] = 0.42 * g1(u, v) + 0.22 * g2(u, v) + 0.12 * g3(u, v) + 0.06 * g4(u, v) + 0.34 * r0; }
    var lo = 9, hi = -9; for (i = 0; i < nz.length; i++) { if (nz[i] < lo) lo = nz[i]; if (nz[i] > hi) hi = nz[i]; } for (i = 0; i < nz.length; i++) nz[i] = (nz[i] - lo) / (hi - lo);
    return nz;
  }
  function ink(to, ms) {
    var m = noiseMap(), c = d.ink, x, g = S.gen; c.width = IW; c.height = IH; x = c.getContext('2d'); var id = x.createImageData(IW, IH), px = id.data, i, from = to ? 0 : 1;
    for (i = 0; i < m.length; i++) { px[i * 4] = 12; px[i * 4 + 1] = 13; px[i * 4 + 2] = 28; }
    c.hidden = false; cancelAnimationFrame(inkRaf);
    return new Promise(function (ok) {
      var t0 = performance.now(), ended = false;
      function draw(k) { for (var q = 0; q < m.length; q++) { var a = (k * 1.24 - m[q]) / 0.2; px[q * 4 + 3] = a <= 0 ? 0 : a >= 1 ? 255 : a * 255; } x.putImageData(id, 0, 0); }
      function end() { if (ended) return; ended = true; draw(to); if (!to) c.hidden = true; if (g === S.gen) ok(); }
      function step(t) { if (ended) return; var u = Math.min(1, (t - t0) / ms), e = u * u * (3 - 2 * u); draw(from + (to - from) * e); if (u < 1) inkRaf = requestAnimationFrame(step); else end(); }
      draw(from); inkRaf = requestAnimationFrame(step); setTimeout(end, ms + 160);
    });
  }
  St.ink = ink;

  /* ── 공기: 먼지·별·불꽃·등불 빛(한 장의 캔버스, 30fps) ── */
  var fx = { k: 1, amb: null, glow: [], ps: [], on: false, last: 0, works: [], next: 0 };
  function fxSet(m, id) {
    fx.amb = m.amb || null; fx.glow = (m.glow || []).map(function (g, i) { return { x: g[0], y: g[1], r: g[2] || 0.055, p: i * 1.7, a: 1 }; }); fx.ps = []; fx.works = [];
    var n = fx.amb === 'dust' ? 16 : fx.amb === 'stars' ? 46 : 0, r = MYS.rng.mulberry32(MYS.rng.hash(id)), top = m.sky || 0.42;
    for (var i = 0; i < n; i++) fx.ps.push({ x: r(), y: fx.amb === 'stars' ? r() * top : r() * 0.8, v: 0.004 + r() * 0.01, s: 0.6 + r() * 1.5, p: r() * 6.28, w: 0.4 + r() * 1.6 });
  }
  St.dimLights = function (b) { fx.off = !!b; d.root.classList.toggle('dark', !!b); };
  function fxLoop() {
    if (fx.on) return; fx.on = true;
    (function f(t) {
      if (!d.root || !d.root.isConnected) { fx.on = false; return; }
      requestAnimationFrame(f); if (document.hidden || t - fx.last < 32) return; var dt = Math.min(0.1, (t - fx.last) / 1000); fx.last = t; fxDraw(t / 1000, dt);
    })(performance.now());
  }
  var COL = ['255,196,92', '255,120,90', '255,232,170', '150,190,255', '255,150,200'];
  function fxDraw(t, dt) {
    var c = d.fx, x = c.getContext('2d'), W = c.width, H = c.height, i, p; if (!W) return; x.clearRect(0, 0, W, H); if (RM || cur.bg === 'black') return;
    x.globalCompositeOperation = 'lighter';
    if (!fx.off) for (i = 0; i < fx.glow.length; i++) {
      p = fx.glow[i]; var fl = 0.62 + 0.2 * Math.sin(t * 2.1 + p.p) + 0.12 * Math.sin(t * 7.3 + p.p * 3) + 0.06 * Math.sin(t * 17 + p.p), R = p.r * W * (1.5 + 0.12 * fl), gx = p.x * W, gy = p.y * H, g = x.createRadialGradient(gx, gy, 0, gx, gy, R);
      g.addColorStop(0, 'rgba(255,190,90,' + (0.34 * fl) + ')'); g.addColorStop(0.4, 'rgba(255,160,60,' + (0.13 * fl) + ')'); g.addColorStop(1, 'rgba(255,140,40,0)'); x.fillStyle = g; x.fillRect(gx - R, gy - R, R * 2, R * 2);
    }
    for (i = 0; i < fx.ps.length; i++) {
      p = fx.ps[i];
      if (fx.amb === 'dust') { p.y -= p.v * dt * 1.4; p.x += Math.sin(t * 0.4 + p.p) * 0.0006; if (p.y < 0) { p.y = 0.8; } var a = 0.10 + 0.14 * (0.5 + 0.5 * Math.sin(t * p.w + p.p)); x.fillStyle = 'rgba(255,220,150,' + a + ')'; x.beginPath(); x.arc(p.x * W, p.y * H, p.s * W / 420, 0, 6.3); x.fill(); }
      else { var b = 0.25 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(t * p.w + p.p), 3); x.fillStyle = 'rgba(230,238,255,' + b * 0.8 + ')'; x.beginPath(); x.arc(p.x * W, p.y * H, p.s * W / 700, 0, 6.3); x.fill(); }
    }
    if (fx.amb === 'works') {
      if (t > fx.next) { fx.next = t + 0.5 + Math.random() * 0.8; var big = cur.bg === 'city', cx = 0.2 + Math.random() * 0.6, cy = big ? 0.16 + Math.random() * 0.24 : 0.3 + Math.random() * 0.14, n = big ? 46 : 26, col = COL[(Math.random() * (big ? 5 : 3)) | 0], sp = big ? 0.34 : 0.17; for (i = 0; i < n; i++) { var an = i / n * 6.283, v = sp * (0.55 + Math.random() * 0.5); fx.works.push({ x: cx, y: cy, vx: Math.cos(an) * v, vy: Math.sin(an) * v * RATIO, l: 1, c: col }); } }
      for (i = fx.works.length - 1; i >= 0; i--) { p = fx.works[i]; p.l -= dt * 0.75; if (p.l <= 0) { fx.works.splice(i, 1); continue; } p.vx *= 0.965; p.vy = p.vy * 0.965 + dt * 0.03; var ox = p.x, oy = p.y; p.x += p.vx * dt; p.y += p.vy * dt; x.strokeStyle = 'rgba(' + p.c + ',' + p.l * 0.9 + ')'; x.lineWidth = W / 300; x.beginPath(); x.moveTo(ox * W - p.vx * W * 0.03, oy * H - p.vy * H * 0.03); x.lineTo(p.x * W, p.y * H); x.stroke(); }
    }
    x.globalCompositeOperation = 'source-over';
  }

  /* 새 화·나가기: 전부 비운다 */
  St.reset = function () { cancelAnimationFrame(inkRaf); if (!d.root) return; St.offAll(true); fx.off = false; if (d.sheet) d.sheet.textContent = ''; cur.prop = null; d.prop.hidden = true; d.prop.textContent = ''; d.toy.hidden = true; d.toy.textContent = ''; St.clearOver(); d.ink.hidden = true; d.spots.textContent = ''; St.cam(null, true); d.root.className = 's1'; putBg('black', null); cur.bg = 'black'; };
  MYS.mods.add('s1.stage');
})();
