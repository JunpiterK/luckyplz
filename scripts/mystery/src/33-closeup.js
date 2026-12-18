/* 그룹 미스터리 — views: 클로즈업(유리 조각·젖은 줄)과 탐정 1인칭 정지(망원경 접안구·해도 궤).
   [기록]을 누르면 'evidence:found' 를 보내 카드가 수첩으로 간다. 숨김(scope/chest)의 켜짐·꺼짐은 판이 정하고(rules.hideView),
   화면은 그 상태의 그림과 카드 문장만 쓴다 — 정지 그림이 말하는 것을 글자가 앞질러 설명하지 않는다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var V = MYS.views = MYS.views || {};
  var U = V._ = V._ || {};
  var el = MYS.ui.el;
  function T(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }
  function S() { return MYS.state; }
  var K = V.closeup = V.closeup || {};
  var cs = { built: false, open: false, cur: null };

  K.build = function (scene) {
    if (cs.built) return;
    cs.scene = scene;
    cs.imgBox = el('div', { class: 'mys-v-cimg', role: 'img' });
    cs.cap = el('div', { class: 'mys-v-ccap', 'aria-live': 'polite' });
    cs.back = el('button', { type: 'button', class: 'mys-v-zbtn', 'aria-label': T('v.back') }, [U.icon('back', 20)]);
    cs.rec = el('button', { type: 'button', class: 'mys-v-zbtn lamp' }, [U.icon('book', 20), el('span', { text: T('v.record') })]);
    var row = el('div', { class: 'mys-v-crow' }, [cs.back, cs.rec]);
    scene.appendChild(cs.imgBox); scene.appendChild(cs.cap); scene.appendChild(row);
    cs.back.addEventListener('click', function () { V.show('stage'); });
    cs.rec.addEventListener('click', function () { record(); });
    cs.built = true;
    MYS.dev.reg('btn.record', function () { return cs.open ? cs.rec : null; });
    MYS.dev.reg('closeup.img', function () { return cs.open ? cs.imgBox : null; });
    MYS.dev.reg('btn.closeback', function () { return cs.open ? cs.back : null; });
    MYS.dev.reg('btn.cretry', function () { var b = cs.open && cs.imgBox.querySelector('.mys-v-retry'); return b || null; });
    MYS.bus.on('lang', function () { if (cs.open && cs.cur) show(cs.cur, true); });
  };
  K.isOpen = function () { return cs.open; };

  function evOf(id) { var r = null; (C().evidence || []).forEach(function (e) { if (e.id === id) r = e; }); return r; }
  function spec(kind, id) {
    var c = C();
    if (kind === 'still') {
      var hv = MYS.rules.hideView(S().round, c, id); if (!hv) return null;
      var h = null; c.hides.forEach(function (x) { if (x.id === id) h = x; });
      return { kind: 'still', id: id, evId: hv.ev, asset: hv.still, title: hv.ev, line: hv.ev + '.l', spot: h.spot, found: { id: hv.ev, via: 'still', extra: null } }; /* 카드 id 는 판이 정한 ev.scope.T/N 하나뿐 — 숨김 키 카드를 따로 만들지 않는다 */
    }
    var e = evOf(id); if (!e || !e.asset) return null;
    return { kind: 'closeup', id: id, evId: id, asset: e.asset, title: id, line: id + '.l', spot: e.spot, found: { id: id, via: 'closeup', extra: null } };
  }

  /* 그림 한 장 올리기. 받는 중이면 덮개(로딩), 못 받았으면 덮개 + 다시 시도. 받은 그림만 img 로 쓴다(자리표시 그림을 단서로 내보이지 않는다) */
  function cover(failed) {
    var v = el('div', { class: 'mys-v-veil' + (failed ? ' bad' : ''), role: 'status' });
    var inner = el('div', null, [el('div', { text: T(failed ? 'v.loadFail' : 'v.loadPano') })]);
    if (failed) {
      var b = el('button', { type: 'button', class: 'mys-v-retry' }, [el('span', { text: T('v.retry') })]);
      b.addEventListener('click', function () { loadImage(cs.cur, true); });
      inner.appendChild(b);
    } else inner.appendChild(el('i'));
    v.appendChild(inner); return v;
  }
  function loadImage(sp, retry) {
    if (!sp) return;
    var tok = cs.tok = (cs.tok || 0) + 1, id = sp.asset, box = cs.imgBox;
    [].forEach.call(box.querySelectorAll('.mys-v-veil,img,canvas'), function (n) { n.remove(); });
    cs.failed = false;
    function put() { box.appendChild(U.imgFor(id, sp.kind === 'still' ? 'mys-v-drift' : '')); }
    if (MYS.assets.ready(id)) { put(); return; }
    box.appendChild(cover(false));
    (retry ? MYS.assets.retry([id]) : MYS.assets.load(id, { prio: 7 })).then(function (r) {
      if (tok !== cs.tok) return;
      [].forEach.call(box.querySelectorAll('.mys-v-veil'), function (n) { n.remove(); });
      if (r && r.ok) put(); else { cs.failed = true; box.appendChild(cover(true)); }
    });
  }
  /* 그림 상자는 그림의 비율 그대로(assets.json 의 w·h) — 정사각으로 자르지 않는다. 한 변이 --mys-cs 인 정사각 안에 들어간다 */
  K.relayout = function () {
    if (!cs.built) return;
    var rc = cs.cur && MYS.assets.rec(cs.cur.asset), side = U.csPx || 360, b = U.lay.aspectBox(rc && rc.w, rc && rc.h, side);
    cs.imgBox.style.setProperty('--mys-cw', b.w + 'px'); cs.imgBox.style.setProperty('--mys-ch', b.h + 'px');
    cs.box = b;
  };
  K.box = function () { return cs.box || null; };
  function show(sp, relabelOnly) {
    cs.cur = sp; K.relayout();
    cs.imgBox.className = 'mys-v-cimg' + (sp.kind === 'still' ? ' still' : '');
    if (!relabelOnly || cs.failed) loadImage(sp, false);
    cs.imgBox.setAttribute('aria-label', T(sp.title));
    cs.cap.textContent = ''; cs.cap.appendChild(el('b', { text: T(sp.title) })); cs.cap.appendChild(el('span', { text: T(sp.line) }));
    syncRec();
    if (relabelOnly) return;
  }
  function syncRec() {
    var done = cs.cur && U.hasCard(cs.cur.evId);
    cs.rec.disabled = !!done;
    cs.rec.lastChild.textContent = T(done ? 'v.recorded' : 'v.record');
    cs.rec.firstChild.replaceWith(U.icon(done ? 'check' : 'book', 20));
    cs.rec.classList.toggle('lamp', !done);
  }
  function record() {
    var sp = cs.cur; if (!sp || U.hasCard(sp.evId)) return;
    U.found(sp.found.id, sp.found.via, sp.found.extra);
    MYS.bus.emit('sound', { name: sp.kind === 'still' ? 'paper' : 'glass' });
    U.markHot(); syncRec();
  }

  function enter(sp) {
    if (!cs.built || !sp) return false;
    var fromStage = U.st.view === 'stage' || U.st.view === 'plan';
    var wasPano = U.st.view === 'pano' || U.st.view === 'zoom';
    if (wasPano) V.pano.close(true);
    if (V.zoomWindow && V.zoomWindow.isOpen()) V.zoomWindow.close(true);
    U.layout();
    show(sp);
    cs.open = true;
    U.showScene('closeup');
    if (fromStage) U.diveIn(U.st.spot);
    U.setView(sp.kind === 'still' ? 'still' : 'closeup');
    MYS.bus.emit('sound', { name: 'whoosh' });
    return true;
  }
  K.open = function (id) {
    id = String(id || '');
    var hm = /^(?:ev\.)?(scope|chest)(?:\.[A-Za-z]+)?$/.exec(String(id)); if (hm) return K.openStill(hm[1]);
    return enter(spec('closeup', id));
  };
  K.openStill = function (hideId) { return enter(spec('still', String(hideId).replace(/^ev\./, ''))); };
  K.close = function (quiet) {
    if (!cs.open) return;
    cs.open = false; cs.cur = null; cs.tok = (cs.tok || 0) + 1;
    if (!quiet) { /* 장면 전환은 호출한 쪽(V.show)이 한다 */ }
  };
  MYS.bus.on('card:added', function () { if (cs.open) syncRec(); });
  MYS.mods.add('views.closeup');
})();
