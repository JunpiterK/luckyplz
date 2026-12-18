/* 그룹 미스터리 — views: 토비의 확대 창(3배 별도 렌더)과 사람 세우기.
   창 그림의 크기·°당 픽셀은 geom.zoom(px·ppd)에서만 읽는다. 폰에서는 가로대 둘레 약 12° 를 보여 주고(끌어서 이동), [전체 보기]로 창 전체를 볼 수 있다.
   사람 세우기(견주기): 그림자는 언제나 맨 위에 온전히 그려진다. 세워진 사람은 사람 색 윤곽선 + 아주 옅은 물들임이고, 머리 꼭대기에 짧은 눈금과 이름표가 붙는다.
   이름표를 누르면 그 사람만 또렷하고 나머지는 흐려진다(다시 누르면 풀림). 가로대는 굵은 실선 + 이름표로 분명히 표시한다. ✓✗ 같은 판정 표시는 없다(보일 뿐).
   좌표·크기는 geom.zoom 과 assets.json 에서만 읽는다 — 최종 그림이 창을 다시 짜도 숫자를 박아 두지 않는다(윤곽은 그림의 알파로 그때그때 만든다).
   그림 픽셀 → 화면 픽셀 계산은 30-views.js 의 순수 함수 U.lay.zoomPlace 한 곳이다(시험이 같은 함수를 부른다). */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var V = MYS.views = MYS.views || {};
  var U = V._ = V._ || {};
  var el = MYS.ui.el;
  function T(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }
  function G() { return MYS.data.geom; }
  function S() { return MYS.state; }
  var clamp = MYS.util.clamp;
  var Z = V.zoomWindow = V.zoomWindow || {};
  /* 사람마다 구분되는 차가운 색(따뜻한 색은 등불뿐) */
  var PERSON = { hale: '#4fd8c4', oscar: '#f3f6ff', hannah: '#8ea8ff', maya: '#9be46c' };
  var zs = { built: false, open: false, whole: false, cx: 0, cy: 0, imgs: {}, rings: {}, drag: null, loading: null, tray: false, focus: null, tags: {} };

  function zg() { return G().zoom; }
  function ids() {
    var w = C().witness, g = zg(), out = { base: w.zoom, shadow: null, sil: {} };
    var K = S().round && S().round.K;
    if (K && g.shadow && g.shadow[K]) out.shadow = g.shadow[K].id;
    Object.keys(g.sil || {}).forEach(function (p) { out.sil[p] = g.sil[p].id; });
    return out;
  }
  function imgOf(id) { var c = id && MYS.assets.get(id); return c && c.img || null; }

  /* ───────── 만들기 ───────── */
  Z.build = function (scene) {
    if (zs.built) return;
    zs.scene = scene;
    var zv = zs.zv = el('div', { class: 'mys-v-zv', role: 'img', 'aria-label': T('ui.place') });
    zs.cv = el('canvas'); zv.appendChild(zs.cv); zs.g = zs.cv.getContext('2d');
    zs.tagLayer = el('div', { class: 'mys-v-ztags' }); zv.appendChild(zs.tagLayer);
    zs.flashEl = el('div', { class: 'mys-v-flash' }); zv.appendChild(zs.flashEl);
    var back = zs.back = el('button', { type: 'button', class: 'mys-v-zbtn', 'aria-label': T('v.back') }, [U.icon('back', 20)]);
    var scale = zs.scaleBtn = el('button', { type: 'button', class: 'mys-v-zbtn', 'aria-label': T('v.zoomOut') });
    var shutter = zs._shutter = el('button', { type: 'button', class: 'mys-v-shutter on', 'aria-label': T('ui.shutter') }, [U.icon('cam', 28)]);
    var row = el('div', { class: 'mys-v-zrow' }, [back, scale, shutter]);
    var tray = zs.tray = el('div', { class: 'mys-v-ztray' });
    zs.placeBtn = el('button', { type: 'button', class: 'mys-v-zbtn lamp place' }, [U.icon('stand', 22), el('span', { text: T('ui.place') })]);
    zs.chips = el('div', { class: 'mys-v-chips', hidden: true, role: 'group', 'aria-label': T('ui.place') });
    tray.appendChild(zs.placeBtn); tray.appendChild(zs.chips);
    scene.appendChild(zv); scene.appendChild(row); scene.appendChild(tray);
    back.addEventListener('click', function () { Z.close(); });
    scale.addEventListener('click', function () { setWhole(!zs.whole); });
    shutter.addEventListener('click', function () { MYS.bus.emit('shutter', {}); });
    zs.placeBtn.addEventListener('click', function () { showTray(true); });
    zv.addEventListener('pointerdown', onDown); zv.addEventListener('pointermove', onMove);
    zv.addEventListener('pointerup', onUp); zv.addEventListener('pointercancel', onUp);
    zs.built = true; Z._shutter = shutter;
    MYS.dev.reg('zoom.view', function () { return zs.open ? zv : null; });
    MYS.dev.reg('btn.place', function () { return zs.open && !zs.placeBtn.hidden ? zs.placeBtn : null; });
    MYS.dev.reg('btn.zoomscale', function () { return zs.open ? scale : null; });
    MYS.dev.reg('btn.zoomback', function () { return zs.open ? back : null; });
    MYS.dev.reg('btn.zclear', function () { return zs.open && !zs.clearBtn.hidden ? zs.clearBtn : null; });
    buildChips();
    MYS.bus.on('lang', function () { relabel(); });
  };
  function relabel() {
    if (!zs.built) return;
    zs.placeBtn.lastChild.textContent = T('ui.place');
    zs.back.setAttribute('aria-label', T('v.back'));
    zs.scaleBtn.setAttribute('aria-label', T(zs.whole ? 'v.zoomIn' : 'v.zoomOut'));
    zs._shutter.setAttribute('aria-label', T('ui.shutter'));
    buildChips(); redraw();
  }
  function buildChips() {
    zs.chips.textContent = '';
    (C().cast || []).forEach(function (p) {
      var col = PERSON[p.id] || '#dfe9ff', nm = T('name.' + p.id);
      var b = el('button', { type: 'button', class: 'mys-v-chip mys-v-zchip', 'data-p': p.id, 'aria-pressed': 'false', 'aria-label': T('v.standAria', { name: nm }) });
      b.style.setProperty('--pc', col);
      b.appendChild(el('div', { class: 'sw' })); b.appendChild(el('b', { text: nm })); b.appendChild(el('span', { text: p.h.toFixed(2) + 'm' }));
      b.addEventListener('click', function () { Z.stand(p.id, zs.standing().indexOf(p.id) < 0); });
      zs.chips.appendChild(b);
      MYS.dev.reg('chip.stand.' + p.id, function () { return zs.open && !zs.chips.hidden ? b : null; });
    });
    zs.clearBtn = el('button', { type: 'button', class: 'mys-v-zclr', hidden: true, 'aria-label': T('v.zClearAria') }, [el('span', { text: T('v.zClear') })]);
    zs.clearBtn.addEventListener('click', function () { clearAll(); });
    zs.chips.appendChild(zs.clearBtn);
    buildTags();
    syncChips();
  }
  /* 머리 높이 이름표(DOM 단추 — 진짜 터치 상자·접근성) */
  function buildTags() {
    zs.tagLayer.textContent = ''; zs.tags = {};
    (C().cast || []).forEach(function (p) {
      var nm = T('name.' + p.id), b = el('button', { type: 'button', class: 'mys-v-ztag', hidden: true, 'data-p': p.id, 'aria-pressed': 'false', 'aria-label': T('v.zTag', { name: nm }), text: nm });
      b.style.setProperty('--pc', PERSON[p.id] || '#dfe9ff');
      b.addEventListener('click', function (e) { e.stopPropagation(); zs.focus = zs.focus === p.id ? null : p.id; syncChips(); redraw(); MYS.bus.emit('zoomwin', { open: zs.open, standing: zs.standing(), focus: zs.focus }); });
      zs.tagLayer.appendChild(b); zs.tags[p.id] = b;
      MYS.dev.reg('zoom.tag.' + p.id, function () { return zs.open && !b.hidden ? b : null; });
    });
  }
  function clearAll() {
    zs.standing().forEach(function (p) { Z.stand(p, false); });
    zs.focus = null; showTray(false); redraw();
  }
  zs.standing = function () { return (S().at.standing || []).slice(); };
  function syncChips() {
    var on = zs.standing();
    [].forEach.call(zs.chips.querySelectorAll('.mys-v-zchip'), function (b) { var s = on.indexOf(b.getAttribute('data-p')) >= 0; b.classList.toggle('sel', s); b.setAttribute('aria-pressed', s ? 'true' : 'false'); });
    if (zs.clearBtn) zs.clearBtn.hidden = !(zs.chipsOn && on.length);
  }
  function showTray(on) {
    zs.chipsOn = on; zs.placeBtn.hidden = on; zs.chips.hidden = !on; zs.clearBtn.hidden = !(on && zs.standing().length);
  }

  /* ───────── 열고 닫기 ───────── */
  Z.isOpen = function () { return zs.open; };
  Z.open = function (quick) {
    if (!zs.built || zs.open) return !!zs.open;
    var cur = V.pano.cur(); if (!V.pano.isOpen() || cur.spot !== C().witness.spot) return false;
    zs.open = true; zs.whole = false; zs.focus = null;
    var g = zg(), cb = g.crossbar || { y: g.px[1] / 2 }, mk = g.mark || { x: g.px[0] / 2 };
    zs.cx = mk.x; zs.cy = cb.y + (g.ppd || 30) * 0.67;   /* 가로대 바로 아래 약 0.67° — 그림자 머리 쪽이 보이게 */
    var on = zs.standing();
    showTray(on.length > 0); syncChips(); setWhole(false, true);
    var rp = V.pano.project ? ringPos() : null;
    var scene = zs.scene;
    zs.zv.style.transformOrigin = rp ? rp.x + 'px ' + rp.y + 'px' : '50% 40%';
    U.showScene('zoom', { quick: !!quick });
    U.setView('zoom');
    U.layout(); sizeCanvas();
    if (!quick && !U.reduce() && zs.zv.animate) {
      zs.zv.animate([{ transform: 'scale(.35)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    load().then(function () { redraw(); });
    redraw();
    MYS.bus.emit('zoomwin', { open: true, standing: zs.standing() });
    if (V.camera) V.camera.frameState(V.pano.look());
    return true;
  };
  function ringPos() {
    var win = V.pano._.rings.filter(function (r) { return r.id === 'window'; })[0];
    if (!win) return null; var p = V.pano.project(win.yaw, win.pitch); if (!p) return null;
    var r = V.pano.vfRect(), sr = zs.scene.getBoundingClientRect(); return { x: p.x + r.left - sr.left, y: p.y + r.top - sr.top };
  }
  Z.close = function (quiet) {
    if (!zs.open) return;
    zs.open = false;
    if (!quiet) {
      U.showScene('pano'); U.setView('pano'); V.pano.markDirty(); if (V.pano.wake) V.pano.wake();
      if (V.camera) V.camera.sync();
    }
    MYS.bus.emit('zoomwin', { open: false, standing: zs.standing() });
  };

  /* ───────── 에셋 ───────── */
  function load() {
    var i = ids(), list = [i.base]; if (i.shadow) list.push(i.shadow);
    Object.keys(i.sil).forEach(function (p) { list.push(i.sil[p]); });
    return MYS.assets.load(list, { prio: 5 }).then(function (rs) {
      rs.forEach(function (r) { if (r && r.id) zs.imgs[r.id] = r.img; });
      zs.rings = {};
    });
  }
  /* 사람 윤곽: 그림의 알파를 모양(마스크)으로만 쓴다 — 그림이 단색이든 윤곽선+옅은 채움이든 같은 결과.
     마스크를 사람 색으로 물들여 ① 사방으로 밀어낸 것에서 원래 모양을 빼 바깥 테두리 ② 아주 옅은 안쪽 물들임을 만든다. 화면 배율·기기 픽셀에 맞춰 만들고 캐시한다. */
  function ringOf(person, s, d) {
    var g = zg(), sil = g.sil[person]; if (!sil) return null;
    var img = zs.imgs[sil.id]; if (!img) return null;
    var key = person + '|' + Math.round(s * 1000) + '|' + d, hit = zs.rings[key]; if (hit) return hit;
    if (Object.keys(zs.rings).length > 12) zs.rings = {};
    var col = PERSON[person] || '#dfe9ff', k = s * d, ink = 2.4 * d, pad = Math.ceil(ink + 2);
    var w = Math.max(2, Math.round(sil.rect[2] * k)), h = Math.max(2, Math.round(sil.rect[3] * k));
    function cv() { var c = document.createElement('canvas'); c.width = w + pad * 2; c.height = h + pad * 2; return c; }
    var m = cv(), mg = m.getContext('2d');
    for (var i = 0; i < 4; i++) mg.drawImage(img, pad, pad, w, h);          /* 반투명 알파를 거의 불투명하게 */
    mg.globalCompositeOperation = 'source-in'; mg.fillStyle = col; mg.fillRect(0, 0, m.width, m.height);
    var out = cv(), og = out.getContext('2d');
    og.globalAlpha = .13; og.drawImage(m, 0, 0); og.globalAlpha = 1;       /* 옅은 물들임(그림자 아래층) */
    var ring = cv(), rg = ring.getContext('2d'), N = 16;
    for (var a = 0; a < N; a++) rg.drawImage(m, Math.cos(a / N * 6.2832) * ink, Math.sin(a / N * 6.2832) * ink);
    rg.globalCompositeOperation = 'destination-out'; rg.drawImage(m, 0, 0);   /* 테두리만(그림자 위층, 얇은 선이라 그림자는 그대로 읽힌다) */
    hit = zs.rings[key] = { cv: out, ring: ring, pad: pad / d, k: k };
    return hit;
  }

  /* ───────── 그리기 ───────── */
  function sizeCanvas() {
    var r = zs.zv.getBoundingClientRect(); if (!r.width) return;
    var dpr = U.dpr(), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    zs.cssW = r.width; zs.cssH = r.height; zs.dpr = dpr;
    if (zs.cv.width !== w || zs.cv.height !== h) { zs.cv.width = w; zs.cv.height = h; }
  }
  Z._resize = function () { if (zs.open) { zs.rings = {}; sizeCanvas(); redraw(); } };
  /* 캔버스 폐기 복구용: 윤곽 캐시를 버리고 다시 그린다 */
  Z._rebuild = function () { zs.rings = {}; if (zs.open) { load().then(redraw); } };
  Z.focus = function () { return zs.focus; };
  function placeNow() { return U.lay.zoomPlace(zg(), zs.cssW || 360, zs.cssH || 300, zs.cx, zs.cy, zs.whole, S().round && S().round.K); }
  function scaleNow() { return U.lay.zoomScale(zg(), zs.cssW || 360, zs.whole); }
  function redraw() {
    if (!zs.open || !zs.cssW) return;
    var g2 = zs.g, W = zs.cssW, H = zs.cssH, d = zs.dpr, g = zg(), P = placeNow(), s = P.s, o = { x: P.ox, y: P.oy }, I = ids();
    g2.setTransform(d, 0, 0, d, 0, 0); g2.imageSmoothingEnabled = true; g2.imageSmoothingQuality = 'high';
    g2.fillStyle = '#0a0c18'; g2.fillRect(0, 0, W, H);
    var base = imgOf(I.base);
    if (base) g2.drawImage(base, P.img.x, P.img.y, P.img.w, P.img.h);
    /* 1) 세워진 사람(그림자 아래층) */
    var tags = [], on = zs.standing(), foc = zs.focus && on.indexOf(zs.focus) >= 0 ? zs.focus : null;
    on.forEach(function (p) {
      var sil = g.sil[p], rg = sil && ringOf(p, s, d); if (!rg) return;
      var q = P.sil[p], dim = foc && foc !== p;
      g2.globalAlpha = dim ? .22 : 1;
      g2.drawImage(rg.cv, q.x - rg.pad, q.y - rg.pad, rg.cv.width / d, rg.cv.height / d);
      g2.globalAlpha = 1;
      tags.push({ p: p, y: q.headY, col: PERSON[p] || '#dfe9ff', cx: q.x + q.w / 2, hw: q.w * 0.35, right: q.x + q.w, dim: !!dim });
    });
    /* 2) 그림자: 물들임 위에 온전히 */
    var sh = I.shadow && imgOf(I.shadow);
    if (sh && P.shadow) g2.drawImage(sh, P.shadow.x, P.shadow.y, P.shadow.w, P.shadow.h);
    /* 2b) 사람 색 테두리: 얇은 선만 그림자 위에(겹쳐도 그림자 모양이 가려지지 않는다) */
    on.forEach(function (p) {
      var sil = g.sil[p], rg = sil && ringOf(p, s, d); if (!rg) return;
      g2.globalAlpha = foc && foc !== p ? .22 : .95;
      g2.drawImage(rg.ring, P.sil[p].x - rg.pad, P.sil[p].y - rg.pad, rg.ring.width / d, rg.ring.height / d);
      g2.globalAlpha = 1;
    });
    /* 3) 가로대 자: 굵은 실선(잉크 밑줄 + 호박색) + 양끝 화살표 + 이름표 */
    var cy = P.crossY;
    if (cy > -4 && cy < H + 4) {
      g2.save();
      g2.lineCap = 'butt'; g2.strokeStyle = 'rgba(13,15,28,.85)'; g2.lineWidth = 5.5; g2.beginPath(); g2.moveTo(0, cy); g2.lineTo(W, cy); g2.stroke();
      g2.strokeStyle = '#f2b441'; g2.lineWidth = 2.6; g2.beginPath(); g2.moveTo(0, cy); g2.lineTo(W, cy); g2.stroke();
      g2.restore();
      g2.fillStyle = '#f2b441'; g2.strokeStyle = '#0d0f1c'; g2.lineWidth = 2;
      [[0, 1], [W, -1]].forEach(function (e) {
        g2.beginPath(); g2.moveTo(e[0], cy - 10); g2.lineTo(e[0] + e[1] * 15, cy); g2.lineTo(e[0], cy + 10); g2.closePath(); g2.stroke(); g2.fill();
      });
      g2.font = '800 14px ' + (getComputedStyle(zs.zv).fontFamily || 'sans-serif'); g2.textBaseline = 'middle';
      var lab = T('v.zBar'), tw = g2.measureText(lab).width;
      g2.fillStyle = 'rgba(13,15,28,.9)'; roundRect(g2, 20, cy - 31, tw + 16, 22, 11); g2.fill();
      g2.strokeStyle = '#f2b441'; g2.lineWidth = 1.6; roundRect(g2, 20, cy - 31, tw + 16, 22, 11); g2.stroke();
      g2.fillStyle = '#f2b441'; g2.fillText(lab, 28, cy - 19.5);
    }
    drawTicks(g2, tags, W, H);
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  /* 머리 꼭대기 눈금(사람 색 짧은 가로선) + 이름표까지 가는 선. 이름표는 DOM 단추 — 겹치면 아래로 민다 */
  function drawTicks(g2, tags, W, H) {
    var any = false;
    Object.keys(zs.tags).forEach(function (id) { var t = zs.tags[id], on = tags.some(function (x) { return x.p === id; }); if (!on && !t.hidden) t.hidden = true; });
    if (!tags.length) return;
    tags.sort(function (a, b) { return a.y - b.y; });
    var prev = -99, GAP = 34;
    tags.forEach(function (t) {
      var b = zs.tags[t.p]; if (!b) return;
      if (b.hidden) { b.hidden = false; }
      t.w = b._w || (b._w = b.offsetWidth || 70);
      t.ty = Math.max(t.y, prev + GAP); prev = t.ty;
      t.tx = Math.min(W - t.w - 4, Math.max(4, t.right + 10));
    });
    tags.forEach(function (t) {
      var half = Math.max(16, t.hw), x0 = t.cx - half, x1 = t.cx + half;
      var a = t.dim ? .3 : 1;
      g2.globalAlpha = a;
      g2.strokeStyle = 'rgba(13,15,28,.9)'; g2.lineWidth = 6; g2.lineCap = 'round'; g2.beginPath(); g2.moveTo(x0, t.y); g2.lineTo(x1, t.y); g2.stroke();
      g2.strokeStyle = t.col; g2.lineWidth = 3; g2.beginPath(); g2.moveTo(x0, t.y); g2.lineTo(x1, t.y); g2.stroke();
      g2.lineWidth = 1.6; g2.beginPath(); g2.moveTo(x1, t.y); g2.lineTo(t.tx, t.ty); g2.stroke();
      g2.globalAlpha = 1;
      var b = zs.tags[t.p];
      b.style.transform = 'translate(' + t.tx.toFixed(1) + 'px,' + t.ty.toFixed(1) + 'px)';
      b.classList.toggle('dim', t.dim); b.setAttribute('aria-pressed', zs.focus === t.p ? 'true' : 'false');
    });
  }
  function setWhole(on, silent) {
    zs.whole = on;
    zs.scaleBtn.textContent = ''; zs.scaleBtn.appendChild(U.icon(on ? 'plus' : 'minus', 20)); zs.scaleBtn.appendChild(el('span', { text: T(on ? 'v.zoomIn' : 'v.zoomOut') }));
    zs.scaleBtn.setAttribute('aria-label', T(on ? 'v.zoomIn' : 'v.zoomOut'));
    if (!silent) redraw();
  }

  /* ───────── 끌기(가로대 둘레를 훑어본다) ───────── */
  function onDown(e) {
    if (!zs.open || zs.drag) return;
    if (e.target.closest && e.target.closest('button')) return;
    var r = zs.zv.getBoundingClientRect();
    zs.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: zs.cx, cy: zs.cy };
    try { zs.zv.setPointerCapture(e.pointerId); } catch (_) {}
  }
  function onMove(e) {
    var d = zs.drag; if (!d || d.id !== e.pointerId) return;
    var s = scaleNow();
    zs.cx = d.cx - (e.clientX - d.x) / s; zs.cy = d.cy - (e.clientY - d.y) / s;
    var g = zg(); zs.cx = clamp(zs.cx, 0, g.px[0]); zs.cy = clamp(zs.cy, 0, g.px[1]);
    redraw();
  }
  function onUp(e) { var d = zs.drag; if (!d || d.id !== e.pointerId) return; zs.drag = null; try { zs.zv.releasePointerCapture(e.pointerId); } catch (_) {} }

  /* ───────── 사람 세우기 ───────── */
  Z.stand = function (personId, on) {
    if (!U.castOf(personId)) return;
    var cur = zs.standing(), i = cur.indexOf(personId);
    if (on && i < 0) cur.push(personId); else if (!on && i >= 0) cur.splice(i, 1); else return;
    S().setAt({ standing: cur });
    if (zs.focus && (zs.focus === personId || on)) zs.focus = null;
    syncChips(); redraw();
    MYS.bus.emit('zoomwin', { open: zs.open, standing: cur.slice() });
  };
  Z.standing = function () { return zs.standing(); };

  /* ───────── 사진 ───────── */
  Z.rect = function () { return zs.zv.getBoundingClientRect(); };
  Z.flash = function () { zs.flashEl.classList.remove('go'); void zs.flashEl.offsetWidth; zs.flashEl.classList.add('go'); };
  /* 지금 보이는 확대 창 한가운데 정사각 */
  Z.capture = function (size) {
    if (!zs.open) return null;
    redraw();
    var W = zs.cv.width, H = zs.cv.height, side = Math.min(W, H), out = document.createElement('canvas');
    out.width = out.height = size || 160;
    out.getContext('2d').drawImage(zs.cv, (W - side) / 2, (H - side) / 2, side, side, 0, 0, out.width, out.height);
    return out;
  };
  MYS.mods.add('views.zoom');
})();
