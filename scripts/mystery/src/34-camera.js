/* 그룹 미스터리 — views: 눈 칩 · 셔터 · 사진 캡처 (ENGINE.md §5 사진 증거 경로).
   'shutter' 요청 → shoot() → rules.photoMake → MYS.state.addPhoto. 유효성(가림 여부)은 rules 가 정하고, 여기서는 결과 낱말을 화면 어디에도 쓰지 않는다.
   사진 도장은 '누구의 눈 · 어디서 → 무엇'뿐이고, 썸네일(찍은 순간의 실제 화면)이 스스로 말한다. */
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
  var cam = V.camera = V.camera || {};
  var cs = { built: false, ready: false, frame: { inFrame: false } };

  /* ───────── 만들기 ───────── */
  cam.build = function (scene, vf) {
    if (cs.built) return;
    cs.scene = scene;
    var ctl = cs.ctl = el('div', { class: 'mys-v-ctl' });
    var row = el('div', { class: 'mys-v-shrow' });
    var last = cs.last = el('button', { type: 'button', class: 'mys-v-vbtn', hidden: true, 'aria-label': T('v.photoAria'), style: { position: 'absolute', left: '4px', top: '10px', width: '48px', height: '48px', borderRadius: '8px', overflow: 'hidden', padding: '0' } });
    var sh = cs.shutter = el('button', { type: 'button', class: 'mys-v-shutter', 'aria-label': T('ui.shutter'), 'aria-disabled': 'true' });
    sh.appendChild(U.icon('cam', 28));
    sh.addEventListener('click', function () { MYS.bus.emit('shutter', {}); });
    cs.note = el('span', { class: 'mys-v-shnote', 'aria-hidden': 'true' });
    row.appendChild(last); row.appendChild(sh); row.appendChild(cs.note);
    cs.chips = el('div', { class: 'mys-v-chips', role: 'group', 'aria-label': T('ui.eye') });
    ctl.appendChild(row); ctl.appendChild(cs.chips);
    scene.appendChild(ctl);
    MYS.bus.on('shutter', function () { cam.shoot(); });
    MYS.bus.on('photo:added', function () { cam.sync(); });
    MYS.bus.on('lang', function () { cam.relabel(); });
    MYS.dev.reg('shutter', function () {
      var z = U.scenes.zoom && !U.scenes.zoom.hidden && V.zoomWindow && V.zoomWindow.isOpen() ? V.zoomWindow._shutter : null;
      return z || (!scene.hidden ? sh : null);
    });
    MYS.dev.reg('photo.last', function () { return cs.last.hidden ? null : cs.last; });
    cs.built = true;
  };

  cam.ctlEl = function () { return cs.ctl || null; };

  /* ───────── 눈 칩 ───────── */
  function chipDefs(spot) {
    var c = C(), w = c.witness;
    if (spot === w.spot) return [{ id: 'toby', name: T('name.toby'), eye: w.eye, bin: 'toby' }];
    return (c.cast || []).map(function (p) { return { id: p.id, name: T('name.' + p.id), eye: p.eye, bin: p.bin }; });
  }
  cam.mount = function (spot, eye) {
    if (!cs.built) return;
    cs.spot = spot; cs.chips.textContent = '';
    chipDefs(spot).forEach(function (d) {
      var b = el('button', { type: 'button', class: 'mys-v-chip', 'data-eye': d.id, 'aria-pressed': 'false',
        'aria-label': T('v.eyeAria', { name: d.name, h: d.eye.toFixed(2) }) });
      b.style.setProperty('--bin', U.binColor[d.bin] || '#5e7c8a');
      b.appendChild(U.face(d.id, 28)); b.appendChild(el('b', { text: d.name })); b.appendChild(el('span', { text: d.eye.toFixed(2) + 'm' }));
      b.addEventListener('click', function () { V.setEye(d.id); });
      cs.chips.appendChild(b);
      MYS.dev.reg('chip.eye.' + d.id, function () { return !cs.scene.hidden && b.isConnected ? b : null; });
    });
    cam.sync();
  };
  cam.relabel = function () {
    if (!cs.built) return;
    cs.shutter.setAttribute('aria-label', T('ui.shutter'));
    cam.frameState(cs.frame.raw || V.pano.look());
    if (cs.spot) cam.mount(cs.spot, V.pano.cur().eye);
  };
  cam.glowEye = function (id) {
    [].forEach.call(cs.chips.children, function (b) { b.classList.toggle('glow', b.getAttribute('data-eye') === id); });
    if (id) setTimeout(function () { cam.glowEye(null); }, 6000);
  };

  /* ───────── 상태 맞추기 ───────── */
  function photoIdNow() {
    var cur = V.pano.cur(); if (!cur.spot) return null;
    return cur.spot === C().witness.spot ? 'toby' : (cur.slot ? cur.slot + ':' + cur.bin : null);
  }
  cam.sync = function () {
    if (!cs.built) return;
    var cur = V.pano.cur();
    [].forEach.call(cs.chips.children, function (b) {
      var on = b.getAttribute('data-eye') === cur.eye; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    /* 이 자리·이 눈으로 이미 찍은 사진(같은 id 는 교체되므로 하나) */
    var id = photoIdNow(), ph = null;
    S().photos.forEach(function (p) { if (p.id === id) ph = p; });
    cs.last.hidden = !ph;
    if (ph) { cs.last.textContent = ''; var im = el('img', { alt: '', src: ph.thumb, style: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' } }); cs.last.appendChild(im); }
    cam.frameState(cs.frame.raw || V.pano.look());
  };
  /* 뷰파인더에 대상이 들어왔는가 → 셔터·조준선·안내 */
  cam.frameState = function (f) {
    if (!cs.built || !f) return;
    cs.frame = { raw: f, inFrame: !!f.inFrame };
    var cur = V.pano.cur(), toby = cur.spot === C().witness.spot, zoomed = V.zoomWindow && V.zoomWindow.isOpen();
    var ok = !!f.inFrame && (!toby || zoomed) && !(V.pano.loading && V.pano.loading());
    cs.shutter.classList.toggle('on', ok); cs.shutter.setAttribute('aria-disabled', ok ? 'false' : 'true');
    V.pano.setReticle(!!f.inFrame);
    /* 셔터가 꺼진 까닭을 셔터 옆에 한 줄로(조준선 모서리 안에 링을 넣으라 / 토비 창은 눌러 확대) */
    var loading = !!(V.pano.loading && V.pano.loading());
    cs.note.textContent = ok || zoomed || loading ? '' : T(toby ? 'v.tapWindow' : 'v.noteAim');
    if (zoomed) { return; }
    V.pano.setHint(toby ? T('v.tapWindow') : (f.inFrame ? '' : T('ui.frame')), toby ? !!f.inFrame : false);
  };
  cam.canShoot = function () { return cs.shutter && cs.shutter.classList.contains('on'); };

  /* ───────── 셔터 ───────── */
  cam.shoot = function () {
    if (!cs.built || !MYS.state.round) return null;
    var zoomed = V.zoomWindow && V.zoomWindow.isOpen();
    if (U.st.view !== 'pano' && !zoomed) return null;
    if (V.pano.loading && V.pano.loading()) { MYS.bus.emit('photo:rejected', { reason: 'noframe' }); return null; }
    var cur = V.pano.cur(), toby = cur.spot === C().witness.spot;
    var look = V.pano.look();
    if (toby && !zoomed) { MYS.bus.emit('photo:rejected', { reason: 'noframe' }); nudgeHint(); return null; }
    if (!zoomed && !look.inFrame) { MYS.bus.emit('photo:rejected', { reason: 'noframe' }); nudgeHint(); return null; }
    /* 썸네일은 화면 밀도에 맞춰 뗀다: min(320, 160×DPR 올림). 사진은 최대 두 장이라 메모리·저장은 장당 20~30KB 안에서 끝난다 */
    var tpx = U.thumbPx(), cv = zoomed ? V.zoomWindow.capture(tpx) : V.pano.capture(tpx), thumb = '';
    try { thumb = cv ? cv.toDataURL('image/jpeg', 0.62) : ''; } catch (e) { thumb = ''; }
    var shot = { spot: cur.spot, eyeOf: toby ? 'toby' : cur.eye, yaw: cur.yaw, pitch: cur.pitch, zoom: !!zoomed, t: MYS.clock.now(), thumb: thumb };
    var rec = MYS.rules.photoMake(S().round, shot, G());
    if (!rec) { MYS.bus.emit('photo:rejected', { reason: 'noframe' }); nudgeHint(); return null; }
    var r = S().addPhoto(rec);
    if (!r.added) { MYS.bus.emit('photo:rejected', { reason: r.reason || 'dup' }); return null; }
    effects(rec, thumb, zoomed);
    return rec;
  };
  function nudgeHint() {
    var h = document.querySelector('.mys-v-vfhint'); if (!h || !h.animate || U.reduce()) return;
    h.animate([{ transform: 'translateX(-50%) scale(1)' }, { transform: 'translateX(-50%) scale(1.12)' }, { transform: 'translateX(-50%) scale(1)' }], { duration: 260 });
  }
  /* 찰칵: 번쩍임 · 소리 · 진동 · 폴라로이드가 수첩 쪽으로 날아간다 */
  function effects(rec, thumb, zoomed) {
    if (zoomed) V.zoomWindow.flash(); else V.pano.flash();
    MYS.bus.emit('sound', { name: 'shutter' }); MYS.ui.vib(18);
    var host = MYS.ui.layer('fx'), root = MYS.ui.root(), rr = root.getBoundingClientRect();
    var src = zoomed ? V.zoomWindow.rect() : V.pano.vfRect();
    if (!src) return;
    var stamp = ''; try { stamp = MYS.rules.stampText(rec.stamp, MYS.i18n.t); } catch (e) { stamp = ''; }
    var node = el('div', { class: 'mys-v-fly', 'aria-hidden': 'true' }, [el('img', { alt: '', src: thumb }), el('span', { text: stamp })]);
    host.appendChild(node);
    var x0 = src.left - rr.left + src.width / 2 - 48, y0 = src.top - rr.top + src.height * 0.52 - 60;
    var x1 = rr.width - 58 - 48 + 24, y1 = 8 + 14 - 40;
    var A = 'translate(' + x0 + 'px,' + y0 + 'px)';
    if (node.animate && !U.reduce()) {
      var an = node.animate([
        { transform: A + ' rotate(-5deg) scale(1.05)', opacity: 0, offset: 0 },
        { transform: A + ' rotate(-3deg) scale(1)', opacity: 1, offset: 0.14 },
        { transform: A + ' rotate(-3deg) scale(1)', opacity: 1, offset: 0.58 },
        { transform: 'translate(' + x1 + 'px,' + y1 + 'px) rotate(10deg) scale(.2)', opacity: .15, offset: 1 }
      ], { duration: 1150, easing: 'cubic-bezier(.45,.02,.3,1)' });
      an.onfinish = function () { node.remove(); };
    } else { node.style.transform = A; setTimeout(function () { node.remove(); }, 900); }
    cam.sync();
  }
  MYS.mods.add('views.camera');
})();
