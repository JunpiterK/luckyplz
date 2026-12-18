/* 그룹 미스터리 — shell: 상단/하단 바(HUD)·토스트·카운트다운·공용 도우미(Sh.u)·가리키는 고리(Sh.point) (ENGINE.md §6 shell).
   shell 의 다른 파일(41~47)은 이 파일이 먼저 만든 MYS.shell 위에 얹힌다. 영역끼리는 공개 API·이벤트로만 말한다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Sh = MYS.shell = MYS.shell || {};
  var S = MYS.state, el = MYS.ui.el;
  function t(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }

  /* 파일마다 init 을 여기에 건다(boot 가 Sh.init 한 번만 부른다) */
  Sh._inits = Sh._inits || [];

  /* ───────── 공용 도우미 ───────── */
  var ICON = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    snd: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
    mut: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
    cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M8 4v16M11 9h5"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    plan: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h8V4M12 16h8"/>',
    room: '<path d="M3 20V9l9-5 9 5v11z"/><path d="M9 20v-6h6v6"/>',
    back: '<path d="M14 5l-7 7 7 7M7 12h13"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    point: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8M13 8l4 4-4 4"/>',
    star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
    flag: '<path d="M6 21V4M6 5h11l-2 4 2 4H6"/>'
  };
  function svg(name, size) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size || 24); s.setAttribute('height', size || 24);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICON[name] || '';
    return s;
  }
  function iconBtn(cls, icon, aria, extra) {
    var b = el('button', Object.assign({ type: 'button', class: cls, 'aria-label': aria }, extra || {}));
    b.appendChild(svg(icon, 24));
    return b;
  }

  function nameOf(id) { return t('name.' + id); }
  function castOf(id) { var r = null; (C().cast || []).forEach(function (c) { if (c.id === id) r = c; }); return r; }
  function isFirst() { return !!S.practice || !MYS.store.get('lp_mys_done', false); }
  /* 인물 얼굴(평온 초상). 그림이 없으면 이니셜 원 */
  function face(id, size, caught) {
    var d = el('span', { class: 'mys-s-face', style: { width: size + 'px', height: size + 'px' } });
    var c = castOf(id), pid = null;
    if (c) pid = caught ? c.portrait.caught : c.portrait.calm;
    else if (id === 'toby') pid = C().witness.portrait;
    else if (id === 'finn') pid = C().pin && C().pin.portrait;
    d.appendChild(el('i', { text: nameOf(id).slice(0, 1) }));
    if (pid) {
      var img = el('img', { alt: '', draggable: 'false', decoding: 'async' });
      img.onload = function () { d.classList.add('has'); };
      img.onerror = function () { img.remove(); };
      /* '붙잡힌' 초상은 공개 단계(P2) 그림이라 늦게 올 수 있다 — 안 왔으면 평온 초상을 먼저 두고 도착하는 즉시 바꾼다. 지목하는 순간 글자 이니셜이 뜨지 않게 */
      if (caught && c && !MYS.assets.ready(pid)) {
        img.src = MYS.assets.url(c.portrait.calm);
        Promise.resolve(MYS.assets.load(pid, { prio: 6 })).then(function (r) { if (r && r.ok && img.parentNode) img.src = MYS.assets.url(pid); });
      } else img.src = MYS.assets.url(pid);
      d.appendChild(img);
    }
    return d;
  }
  /* 범인이 지목되는 순간에 쓸 '붙잡힌' 초상 네 장을 미리(누가 범인인지 드러내지 않게 전원 것을). 지목·공개 화면이 열릴 때 부른다 */
  function warmCaught() {
    (C().cast || []).forEach(function (c) { if (c.portrait && c.portrait.caught) MYS.assets.load(c.portrait.caught, { prio: 6 }); });
  }
  /* 사진·증거 카드의 글: 사진 도장(결과 낱말 없음) / 증거 카드 */
  function stampText(p) {
    var s = p.stamp || { key: 'ev.sight', vars: {}, ref: 1 };
    return { name: MYS.rules.textOf(t, s.key, s.vars, s.ref), line: MYS.rules.textOf(t, s.key + '.l', s.vars, s.ref) };
  }
  function cardText(c) { return { name: t(c.id), line: t(c.id + '.l') }; }
  function thumbEl(p, cls) {
    var d = el('span', { class: 'mys-s-thumb ' + (cls || '') });
    if (p && p.thumb) d.style.backgroundImage = 'url("' + p.thumb + '")';
    else d.appendChild(svg('eye', 28));
    return d;
  }
  function fmtTime(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function fx(name) { return MYS.ui.layer(name || 'fx'); }
  function addRaf(fn) { return window.requestAnimationFrame ? window.requestAnimationFrame(fn) : setTimeout(fn, 16); }

  /* ───────── 공개·결과 공용 그림 ─────────
     크기·좌표는 전부 데이터(geom.json·assets.json·plan)에서 읽는다 — 최종 그림은 크기가 달라진다. 그림이 안 왔으면 캔버스는 비어 있고(배경색), 그림이 오면 그린다. */
  function clampN(v, a, b) { return v < a ? a : v > b ? b : v; }
  function slotDef(sid) { var r = null; (C().slots || []).forEach(function (x) { if (x.id === sid) r = x; }); return r; }
  function loadImgs(ids) { return Promise.resolve(MYS.assets.load(ids)); }
  /* 토비 확대 창에서 가로대와 두 체격의 그림자 머리가 함께 보이는 구간(확대 창 그림 픽셀) */
  function zoomCrop() {
    var Z = MYS.data.geom.zoom, cb = Z.crossbar, sh = Z.shadow || {}, zw = Z.px[0], zh = Z.px[1];
    var heads = [cb.y]; Object.keys(sh).forEach(function (k) { heads.push(sh[k].rect[1]); });
    var cw = Math.min(zw, Math.round((cb.x1 - cb.x0) * 1.44)), ch = Math.min(zh, Math.round(cw * 0.75));
    var cx = Z.mark && Z.mark.x != null ? Z.mark.x : (cb.x0 + cb.x1) / 2;
    return { x: Math.round(clampN(cx - cw / 2, 0, zw - cw)), y: Math.round(clampN(Math.min.apply(null, heads) - ch * 0.22, 0, zh - ch)), w: cw, h: ch };
  }
  function drawShadow(cv, round, K) {
    var Z = MYS.data.geom.zoom, cr = zoomCrop(), zid = C().witness.zoom, sh = Z.shadow && Z.shadow[K || round.K];
    var k = Math.min(1, 480 / cr.w); cv.width = Math.round(cr.w * k); cv.height = Math.round(cr.h * k);
    var ids = [zid]; if (sh) ids.push(sh.id);
    function draw() {
      var g = cv.getContext('2d'), b = MYS.assets.get(zid); if (!g || !b || !b.img) return;
      var f = (b.img.width || Z.px[0]) / Z.px[0];     /* 실제 파일이 데이터 크기와 다르면 그 비율로 */
      g.setTransform(k, 0, 0, k, 0, 0);
      try { g.drawImage(b.img, cr.x * f, cr.y * f, cr.w * f, cr.h * f, 0, 0, cr.w, cr.h); } catch (e) {}
      var o = sh && MYS.assets.get(sh.id);
      if (o && o.img) { try { g.drawImage(o.img, 0, 0, o.img.width, o.img.height, sh.rect[0] - cr.x, sh.rect[1] - cr.y, sh.rect[2], sh.rect[3]); } catch (e) {} }
    }
    return loadImgs(ids).then(draw, draw);
  }
  /* 그 자리·그 눈 높이에서 말한 대상 쪽 시야(가림막 변형 합성). 가로로 이어진 파노라마라 ±폭으로 한 번씩 더 그려 이음매를 넘긴다 */
  function drawSight(cv, round, sid, bin) {
    var G = MYS.data.geom, sd = slotDef(sid), pid = sd && sd.panos[bin], gp = G.pano && G.pano[pid], tg = gp && gp.targets && gp.targets[sid];
    if (!gp || !tg) return Promise.resolve();
    var pp = MYS.data.plan.pano || { ppd: 9, pitchTop: 45, pitchBottom: -65 }, fr = G.frame || { hfov: 75, vfov: 75 };
    var sz = MYS.assets.size(pid), W = sz.w, ppd = sz.w ? sz.w / 360 : pp.ppd; /* 실제 그림 폭에서(최종 그림은 크기가 다르다) */
    var sw = Math.round(fr.hfov * ppd), sh = Math.round(fr.vfov * ppd);
    var topP = clampN(tg.pitch + fr.vfov / 2, pp.pitchBottom + fr.vfov, pp.pitchTop);
    var sy = Math.round((pp.pitchTop - topP) * ppd), sx = ((Math.round((tg.yaw - fr.hfov / 2 + 180) * ppd) % W) + W) % W;
    var k = Math.min(1, 480 / sw); cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
    var ids = [pid]; (gp.blockers || []).forEach(function (b) { Object.keys(b.layers).forEach(function (v) { ids.push(b.layers[v].id); }); });
    function draw() {
      var g = cv.getContext('2d'), base = MYS.assets.get(pid); if (!g || !base || !base.img) return;
      g.setTransform(k, 0, 0, k, 0, 0);
      [-W, 0, W].forEach(function (dx) {
        try { g.drawImage(base.img, dx - sx, -sy, W, sz.h); } catch (e) {}
        (gp.blockers || []).forEach(function (b) {
          var ly = b.layers[round.variants[b.slot]], a = ly && MYS.assets.get(ly.id);
          if (a && a.img) { try { g.drawImage(a.img, dx + ly.rect[0] - sx, ly.rect[1] - sy, ly.rect[2], ly.rect[3]); } catch (e) {} }
        });
      });
    }
    return loadImgs(ids).then(draw, draw);
  }

  Sh.u = { svg: svg, iconBtn: iconBtn, nameOf: nameOf, castOf: castOf, face: face, stampText: stampText, cardText: cardText,
    thumbEl: thumbEl, isFirst: isFirst, fmtTime: fmtTime, t: t, el: el, raf: addRaf, warmCaught: warmCaught, slotDef: slotDef,
    pic: { shadow: drawShadow, sight: drawSight, zoomCrop: zoomCrop } };

  /* ───────── 토스트 ───────── */
  var toastEl = null, toastTmr = 0;
  function toast(keyOrText, o) {
    o = o || {};
    if (!toastEl) return;
    var txt = MYS.i18n.has(keyOrText) ? t(keyOrText, o.vars) : MYS.i18n.fmt(String(keyOrText), o.vars);
    toastEl.textContent = txt;
    toastEl.classList.add('on');
    /* 알림이 떠 있는 동안 파노의 확대 알약을 한 칸 내려 가리지 않게 한다 */
    var rt = MYS.ui.root(); if (rt) rt.classList.add('mys-toasting');
    clearTimeout(toastTmr);
    toastTmr = setTimeout(function () { toastEl.classList.remove('on'); if (rt) rt.classList.remove('mys-toasting'); }, o.ms || 2400);
  }
  Sh.toast = toast;

  /* ───────── 가리키는 고리 (온보딩·힌트 공용) ───────── */
  var ptrs = [];
  function relRect(r) {
    var root = MYS.ui.root().getBoundingClientRect();
    return { x: r.x - root.left, y: r.y - root.top, w: r.w, h: r.h };
  }
  /* names: 이름 하나 또는 후보 배열(처음 보이는 것). 돌려주는 객체의 stop() 으로 끈다. */
  function point(names, o) {
    o = o || {};
    names = [].concat(names);
    var ring = el('div', { class: 'mys-s-ptr', 'aria-hidden': 'true' }, [el('i')]);
    fx('fx').appendChild(ring);
    var alive = true, tm = 0;
    function upd() {
      if (!alive) return;
      var r = null;
      /* 수첩이 열려 있으면 그 안의 것만 가리킨다 — 시트 뒤 화면의 고리가 시트 위에 떠 보이지 않게 */
      var nbOpen = !!(Sh.notebook && Sh.notebook.isOpen && Sh.notebook.isOpen());
      for (var i = 0; i < names.length && !r; i++) {
        var inSheet = /^(tab|talk|tray|claim|card|mark)\./.test(names[i]);
        if (nbOpen !== inSheet) continue;
        r = MYS.dev.where(names[i]);
      }
      if (r) {
        var q = relRect(r), pad = 6;
        ring.style.display = 'block';
        ring.style.left = (q.x - pad) + 'px'; ring.style.top = (q.y - pad) + 'px';
        ring.style.width = (q.w + pad * 2) + 'px'; ring.style.height = (q.h + pad * 2) + 'px';
      } else ring.style.display = 'none';
      tm = setTimeout(upd, 250);
    }
    upd();
    var h = { stop: function () { if (!alive) return; alive = false; clearTimeout(tm); ring.remove(); var i = ptrs.indexOf(h); if (i >= 0) ptrs.splice(i, 1); } };
    ptrs.push(h);
    if (o.ms) setTimeout(h.stop, o.ms);
    return h;
  }
  Sh.point = point;
  Sh.pointStop = function () { ptrs.slice().forEach(function (h) { h.stop(); }); };

  /* ───────── HUD ───────── */
  var top, bot, ui = {}, curView = 'stage', timerOn = true, menuOpen = false, lampFn = null;
  var cd = null, goEl = null, lastLeft = null;

  function build() {
    var hud = MYS.ui.layer('hud');
    /* 윗줄은 DOM 에서 무대보다 앞에 둔다(Tab 순서 = 윗줄 → 장면 → 아랫줄, S4). 겹침 순서는 z-index 가 정하므로 보이는 모습은 그대로 — 자기 층 'hudtop' 이 hud 와 같은 z */
    var rootEl = MYS.ui.root(), topL = MYS.ui.layer('hudtop');
    if (rootEl && topL && rootEl.firstChild !== topL) rootEl.insertBefore(topL, rootEl.firstChild);
    /* 상단 바 */
    ui.menu = iconBtn('mys-s-ib', 'menu', t('s.hud.menu'), { 'aria-haspopup': 'true', 'aria-expanded': 'false' });
    ui.timer = el('div', { class: 'mys-s-chip', 'aria-live': 'off' });
    ui.cnt = el('b', { text: '0/2' });
    ui.pips = [el('i', { class: 'a' }), el('i', { class: 'b' })];
    ui.photos = el('div', { class: 'mys-s-photos', role: 'status', 'aria-label': t('s.hud.photos') }, [svg('cam', 20), ui.pips[0], ui.pips[1], ui.cnt]);
    ui.hint = iconBtn('mys-s-ib mys-s-lamp', 'bulb', t('s.hud.hint'));
    ui.hintCost = el('span', { class: 'mys-s-cost', text: '' });
    ui.hint.appendChild(ui.hintCost);
    top = el('div', { class: 'mys-s-top mys-modal', hidden: true }, [ui.menu, ui.timer, el('div', { class: 'mys-s-right' }, [ui.photos, ui.hint])]);
    (topL || hud).appendChild(top);
    /* 메뉴 팝오버 */
    ui.snd = el('button', { type: 'button', class: 'mys-s-mi', 'aria-label': t('s.hud.sound') });
    ui.sndIcon = el('span'); ui.sndTxt = el('span');
    ui.snd.appendChild(ui.sndIcon); ui.snd.appendChild(ui.sndTxt);
    ui.leave = el('button', { type: 'button', class: 'mys-s-mi' }, [svg('flag', 22), el('span', { text: t('s.hud.leave') })]);
    ui.pop = el('div', { class: 'mys-s-pop mys-modal', hidden: true, role: 'menu' }, [ui.snd, ui.leave]);
    (topL || hud).appendChild(ui.pop);
    /* 하단 바 */
    ui.nb = iconBtn('mys-s-bb mys-s-bnb', 'book', t('s.hud.notebook'));
    ui.badge = el('span', { class: 'mys-s-badge', hidden: true, text: '0' });
    ui.nb.appendChild(ui.badge);
    ui.main = el('button', { type: 'button', class: 'mys-s-main' });
    ui.mainI = el('span', { class: 'ic' }); ui.mainT = el('span', { class: 'tx' });
    ui.main.appendChild(ui.mainI); ui.main.appendChild(ui.mainT);
    ui.plan = el('button', { type: 'button', class: 'mys-s-bb mys-s-bplan' });
    ui.accuse = el('button', { type: 'button', class: 'mys-s-bb mys-s-bacc', 'aria-disabled': 'true' });
    ui.accI = el('span', { class: 'ic' }); ui.accT = el('span', { class: 'tx', text: t('s.hud.accuse') });
    ui.accuse.appendChild(ui.accI); ui.accuse.appendChild(ui.accT);
    bot = el('div', { class: 'mys-s-bot mys-modal', hidden: true }, [ui.nb, ui.main, ui.plan, ui.accuse]);
    hud.appendChild(bot);
    /* 토스트 */
    toastEl = el('div', { class: 'mys-s-toast', role: 'status', 'aria-live': 'polite' });
    MYS.ui.layer('toast').appendChild(toastEl);

    ui.menu.addEventListener('click', function () { setMenu(!menuOpen); });
    ui.snd.addEventListener('click', function () { Sh.sound.mute(!Sh.sound.muted()); });
    ui.leave.addEventListener('click', onLeave);
    ui.nb.addEventListener('click', function () { setMenu(false); if (Sh.notebook.isOpen && Sh.notebook.isOpen()) Sh.notebook.close(); else Sh.notebook.open(); });
    ui.hint.addEventListener('click', function () { setMenu(false); if (Sh.hints.press) Sh.hints.press(); });
    ui.main.addEventListener('click', onMain);
    ui.plan.addEventListener('click', onPlan);
    ui.accuse.addEventListener('click', function () { setMenu(false); Sh.accuse.open(); });
    document.addEventListener('pointerdown', function (e) { if (menuOpen && !ui.pop.contains(e.target) && !ui.menu.contains(e.target)) setMenu(false); }, true);

    var D = MYS.dev.reg;
    D('btn.menu', ui.menu); D('btn.sound', ui.snd); D('btn.leave', ui.leave); D('btn.notebook', ui.nb); D('btn.hint', ui.hint);
    D('btn.stand', ui.main); D('btn.plan', ui.plan); D('btn.accuse', ui.accuse); D('hud.photos', ui.photos); D('hud.timer', ui.timer);
    D('hud.toast', toastEl);
    refreshAll();
  }

  function setMenu(on) {
    menuOpen = !!on; ui.pop.hidden = !menuOpen; ui.menu.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
    if (menuOpen) { syncSound(); ui.leave.hidden = S.mode === 'room'; }
  }
  function onLeave() {
    setMenu(false);
    ask(t('s.hud.leaveAsk'), [{ txt: t('s.hud.no'), cls: '' }, { txt: t('s.hud.yes'), cls: 'lamp', fn: function () {
      Sh.pointStop(); MYS.round.reset({ to: 'entry' }); if (MYS.entry && MYS.entry.show) MYS.entry.show();
    } }]);
  }
  /* 아주 작은 확인 창(HUD 전용) */
  function ask(msg, btns) {
    var host = MYS.ui.layer('modal');
    var box = el('div', { class: 'mys-s-ask mys-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': msg });
    var card = el('div', { class: 'mys-s-askc' }, [el('p', { text: msg })]);
    var row = el('div', { class: 'mys-s-askr' });
    btns.forEach(function (b) {
      var x = el('button', { type: 'button', class: 'mys-c-btn ' + (b.cls || ''), text: b.txt });
      x.addEventListener('click', function () { closeAsk(box); if (b.fn) b.fn(); });
      row.appendChild(x);
    });
    card.appendChild(row); box.appendChild(card); host.appendChild(box);
    askBox = box;
    var f1 = row.querySelector('button'); if (f1) f1.focus({ preventScroll: true });   /* 첫 단추 = 취소(계속하기) */
    return box;
  }
  var askBox = null;
  function closeAsk(box) { if (box && box.parentNode) box.remove(); if (askBox === box) askBox = null; }
  Sh.ask = ask;

  /* ───────── 키보드 (S7) ─────────
     Tab: 아무것도 초점이 없을 때 첫 Tab 은 사이트 단추가 아니라 게임 안(표식 또는 주 단추·열린 시트)에서 시작한다.
     Esc: 가장 위의 시트 하나만 닫는다(확인 창 > 수첩/대질 > 메뉴 > 힌트 카드 > 지목 화면). 처리했으면 true. */
  var FOC = 'button,[tabindex="0"],a[href],input,select,textarea';
  function visEl(e) { return !!(e && !e.disabled && e.getClientRects().length && window.getComputedStyle(e).visibility !== 'hidden' && !(e.closest && e.closest('[hidden]'))); }
  function firstIn(root) {
    if (!root) return null;
    var l = root.querySelectorAll(FOC);
    for (var i = 0; i < l.length; i++) if (visEl(l[i])) return l[i];
    return null;
  }
  function focusStart() {
    var r = MYS.ui.root(); if (!r) return null;
    var q = function (sel) { return r.querySelector(sel); };
    if (askBox && askBox.parentNode) return firstIn(askBox);
    if (Sh.notebook && Sh.notebook.isOpen && Sh.notebook.isOpen()) return firstIn(q('.mys-s-cmp')) || firstIn(q('.mys-s-nbp'));
    if (Sh.reveal && Sh.reveal.isPlaying && Sh.reveal.isPlaying()) return firstIn(q('.mys-s-rv'));
    if (Sh.result && Sh.result.isShown && Sh.result.isShown()) return firstIn(q('.mys-s-res'));
    if (Sh.accuse && Sh.accuse.isOpen && Sh.accuse.isOpen()) return firstIn(q('.mys-s-acc'));
    if (S.phase === 'investigate') {
      var v = S.at && S.at.view;
      if (v === 'stage' || v === 'plan') { var sp = [].filter.call(r.querySelectorAll('.mys-v-spot'), visEl)[0]; if (sp) return sp; }
      return visEl(ui.main) ? ui.main : firstIn(top);
    }
    var en = q('.mys-r-entry'); if (en && !en.hidden) return firstIn(en);
    return null;
  }
  function focusIfLost() {
    var a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement && visEl(a)) return;
    var f = focusStart(); if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
  }
  Sh.focusStart = focusStart; Sh.focusIfLost = focusIfLost; Sh.u.vis = visEl;
  function escTop() {
    if (askBox && askBox.parentNode) { closeAsk(askBox); return true; }
    if (Sh.notebook && Sh.notebook.isOpen && Sh.notebook.isOpen() && Sh.notebook.esc) return Sh.notebook.esc();
    if (menuOpen) { setMenu(false); try { ui.menu.focus({ preventScroll: true }); } catch (e) {} return true; }
    if (Sh.hints && Sh.hints.card && Sh.hints.card()) { Sh.hints.hide(); return true; }
    if (Sh.accuse && Sh.accuse.isOpen && Sh.accuse.isOpen() && Sh.accuse.close()) return true;
    return false;
  }
  Sh.esc = escTop;

  /* 같은 자리에서 '서서 보기'↔'돌아가기'가 바뀌므로 더블탭이 들어갔다 바로 나온다(첫 판 시험 6.1) — 화면 전환 직후 0.7초는 이 두 단추를 무시한다 */
  var lastNav = 0;
  function navGuard() { var n = Date.now(); if (n - lastNav < 700) return true; lastNav = n; return false; }
  function onMain() {
    if (navGuard()) return;
    setMenu(false);
    if (curView === 'stage' || curView === 'plan') {
      var spot = S.at && S.at.spot;
      if (!spot) { toast('s.hud.pickSpot'); return; }
      MYS.bus.emit('view:go', { view: 'pano', spot: spot, from: 'hud' });
    } else MYS.bus.emit('view:go', { view: 'stage', from: 'hud' });
  }
  function onPlan() {
    if (navGuard()) return;
    setMenu(false);
    MYS.bus.emit('view:go', { view: curView === 'plan' ? 'stage' : 'plan', from: 'hud' });
  }

  function syncSound() {
    var m = Sh.sound.muted();
    ui.sndIcon.innerHTML = ''; ui.sndIcon.appendChild(svg(m ? 'mut' : 'snd', 22));
    ui.sndTxt.textContent = t(m ? 's.hud.soundOff' : 's.hud.soundOn');
    ui.snd.setAttribute('aria-pressed', m ? 'false' : 'true');
  }

  /* 하단 바: 시점에 따라 주 버튼·전환 버튼이 바뀐다 */
  function syncBottom() {
    var fp = !(curView === 'stage' || curView === 'plan');
    ui.mainI.innerHTML = ''; ui.mainI.appendChild(svg(fp ? 'back' : 'eye', 22));
    var label = fp ? t('s.hud.back') : t('ui.stand');
    ui.mainT.textContent = label; ui.main.setAttribute('aria-label', label);
    ui.main.classList.toggle('back', fp);
    ui.plan.innerHTML = ''; ui.plan.appendChild(svg(curView === 'plan' ? 'room' : 'plan', 24));
    var pl = curView === 'plan' ? t('s.hud.room') : t('ui.plan');
    ui.plan.setAttribute('aria-label', pl); ui.plan.title = pl;
    ui.plan.style.visibility = fp ? 'hidden' : 'visible';
    ui.plan.disabled = fp;
  }

  function gateNow() { return MYS.rules && MYS.rules.gate ? MYS.rules.gate(S.photos || []) : { A: false, B: false, open: false }; }
  function syncPhotos() {
    var g = gateNow(), n = (g.A ? 1 : 0) + (g.B ? 1 : 0);
    ui.cnt.textContent = n + '/2';
    ui.pips[0].classList.toggle('on', !!g.A); ui.pips[1].classList.toggle('on', !!g.B);
    ui.photos.setAttribute('aria-label', t('s.hud.photos') + ' ' + n + '/2');
    var open = g.open && S.phase === 'investigate';
    ui.accI.innerHTML = ''; ui.accI.appendChild(svg(g.open ? 'point' : 'lock', 22));
    ui.accuse.classList.toggle('open', !!g.open);
    ui.accuse.setAttribute('aria-disabled', g.open ? 'false' : 'true');
    ui.accuse.setAttribute('aria-label', g.open ? t('ui.accuse') : t('ui.locked'));
    return open;
  }
  var prevOpen = false;
  function onGate() {
    var o = gateNow().open;
    syncPhotos();
    if (o && !prevOpen && S.phase === 'investigate') toast('s.toast.accuseReady');
    prevOpen = o;
  }

  function syncTimer(left, phase) {
    var show = timerOn && S.mode === 'room' && (phase === 'investigate' || phase === 'accuse');
    if (S.mode === 'solo' && S.practice) { ui.timer.textContent = t('s.hud.practice'); ui.timer.classList.add('prac'); ui.timer.hidden = false; return; }
    ui.timer.classList.remove('prac');
    ui.timer.hidden = !show;
    if (!show) return;
    var l = left == null || !isFinite(left) ? 0 : left;
    var full = null;
    if (phase === 'accuse') {
      /* 320px 방에서는 윗줄 타이머 칸이 65px 뿐이라 '마감 m:ss'(70px+)가 말줄임으로 잘렸다 → 윗줄은 시간만, 낱말은 지목 화면 머리와 aria-label 에 있다 */
      var rest = fmtTime(Math.max(0, S.t0 + S.dur + (C().time.accuseExtraMs || 60000) - MYS.clock.now()));
      ui.timer.textContent = rest; full = t('s.acc.deadline', { t: rest });
    } else ui.timer.textContent = fmtTime(l);
    ui.timer.classList.toggle('low', l <= 60000 && phase === 'investigate');
    ui.timer.classList.toggle('crit', l <= 10000 && phase === 'investigate');
    ui.timer.setAttribute('aria-label', full || (t('s.hud.left') + ' ' + ui.timer.textContent));
  }

  function refreshAll() {
    var ph = S.phase, play = ph === 'investigate';
    top.hidden = !(play || ph === 'accuse');
    bot.hidden = !(play);
    if (S.at && S.at.view) curView = S.at.view;
    syncBottom(); syncPhotos(); syncSound(); syncTimer(MYS.round.left(), ph);
    if (Sh.hints && Sh.hints.refresh) Sh.hints.refresh();
    if (Sh.notebook && Sh.notebook.refreshBadge) Sh.notebook.refreshBadge();
  }

  /* 카운트다운(방): 3·2·1 + 사건명 */
  function cdShow(on) {
    if (on && !cd) {
      cd = el('div', { class: 'mys-s-cd mys-modal', role: 'status', 'aria-live': 'polite' }, [
        el('div', { class: 'ser', text: t('title.series') }), el('div', { class: 'ti', text: t('c01.title') }), el('div', { class: 'nu', text: '3' })]);
      fx('fx').appendChild(cd);
    } else if (!on && cd) { cd.remove(); cd = null; }
  }
  function cdTick() {
    if (!cd) return;
    var s = Math.max(1, Math.ceil((S.t0 - MYS.clock.now()) / 1000));
    var nu = cd.querySelector('.nu'); if (nu.textContent !== String(s)) { nu.textContent = s; nu.classList.remove('pop'); void nu.offsetWidth; nu.classList.add('pop'); if (Sh.sound) Sh.sound.play('clock'); }
  }
  function flashGo() {
    if (S.mode !== 'room') return;
    if (goEl) goEl.remove();
    goEl = el('div', { class: 'mys-s-go', text: t('s.cd.go'), 'aria-hidden': 'true' });
    fx('fx').appendChild(goEl);
    if (Sh.sound) Sh.sound.play('bell');
    setTimeout(function () { if (goEl) { goEl.remove(); goEl = null; } }, 900);
  }

  Sh.hud = {
    set: function (o) {
      o = o || {};
      if (o.phase) { var ph = o.phase; top.hidden = !(ph === 'investigate' || ph === 'accuse'); bot.hidden = ph !== 'investigate'; }
      if (o.left != null) syncTimer(o.left, S.phase);
      if (o.photos) { ui.cnt.textContent = ((o.photos[0] ? 1 : 0) + (o.photos[1] ? 1 : 0)) + '/2'; ui.pips[0].classList.toggle('on', !!o.photos[0]); ui.pips[1].classList.toggle('on', !!o.photos[1]); }
      if (o.lamp != null && Sh.hints && Sh.hints.setLamp) Sh.hints.setLamp(!!o.lamp);
      if (o.accuseState != null) { ui.accuse.classList.toggle('open', o.accuseState === 'open'); }
    },
    showTimer: function (b) { timerOn = !!b; syncTimer(MYS.round.left(), S.phase); },
    ui: function () { return ui; },
    bottomHeight: function () { return bot && !bot.hidden ? bot.getBoundingClientRect().height : 0; },
    sync: refreshAll,
    syncSound: syncSound
  };

  /* ───────── 이벤트 ───────── */
  function wire() {
    var B = MYS.bus;
    B.on('phase', function (p) {
      var ph = p.phase;
      cdShow(ph === 'countdown');
      refreshAll();
      if (ph === 'investigate' && p.prev === 'countdown') flashGo();
      if (ph !== 'investigate') setMenu(false);
      prevOpen = gateNow().open;
    });
    B.on('round:ready', function () { prevOpen = gateNow().open; refreshAll(); });
    B.on('tick', function (p) {
      lastLeft = p.left;
      if (p.phase === 'countdown') cdTick(); else syncTimer(p.left, p.phase);
    });
    B.on('view:changed', function (p) { curView = p.view || curView; syncBottom(); });
    B.on('gate:changed', onGate);
    B.on('photo:added', function (p) { syncPhotos(); onGateSoft(p); });
    B.on('lang', function () { refreshStatic(); refreshAll(); });
    B.on('toast', function (p) { toast(p.key || p.text || '', { vars: p.vars, ms: p.ms }); });
    B.on('photo:rejected', function (p) {
      if (p.reason === 'noframe') toast('ui.frame'); else if (p.reason === 'cap') toast('s.toast.cap'); else if (p.reason === 'dup') toast('s.toast.dup');
    });
    B.on('eye:changed', function (p) { if (p && p.same) toast('ui.same'); });
    var failed = false;
    B.on('assets:fail', function () { if (!failed) { failed = true; toast('c.assetFail', { ms: 3200 }); } });
    B.on('card:added', function (p) {
      if (!p || !p.card) return;
      if (Sh.notebook && Sh.notebook.isOpen && Sh.notebook.isOpen()) return;
      toast('s.toast.card', { vars: { name: t(p.card.id) } });
    });
    B.on('sound:muted', function () { syncSound(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { if (escTop()) e.preventDefault(); return; }
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        var a = document.activeElement;
        if (a && a !== document.body && a !== document.documentElement) return;
        var f = focusStart(); if (f) { e.preventDefault(); try { f.focus({ preventScroll: true }); } catch (x) {} }
      }
    });
  }
  /* 사진 증거: 토비 사진이면 한 줄 안내(ui.afterA), 교체면 알림 */
  function onGateSoft(p) {
    if (!p || !p.photo) return;
    if (p.photo.kind === 'toby' && !p.replaced) setTimeout(function () { toast('ui.afterA', { ms: 3600 }); }, 500);
    else if (p.replaced) toast('s.toast.replaced');
    else toast('s.toast.photo', { ms: 1400 });
  }
  function refreshStatic() {
    ui.menu.setAttribute('aria-label', t('s.hud.menu')); ui.hint.setAttribute('aria-label', t('s.hud.hint')); ui.nb.setAttribute('aria-label', t('s.hud.notebook'));
    ui.accT.textContent = t('s.hud.accuse'); ui.leave.querySelector('span').textContent = t('s.hud.leave');
  }

  /* 방 알약(.lpr-hud — 사이트 공용, 오른쪽 위 고정)이 윗줄 오른쪽(사진 계수·귀띔 램프)을 덮지 않게, 알약의 실제 폭을 재서 --mys-pill-w 로 윗줄 오른쪽 여백에 비워 둔다.
     폭은 코드 글자를 감춘 뒤(50-room.css html.mys-inroom.mys-run)의 값이고, 알약이 커지거나(인원 두 자리) 사라지면 ResizeObserver·DOM 관찰로 다시 잰다. 공용 파일은 건드리지 않는다. */
  function pillWatch() {
    var root = MYS.ui.root(), htm = document.documentElement, ro = null, seen = null, raf = 0;
    if (!root || !window.requestAnimationFrame) return;
    function sync() {
      raf = 0;
      var pill = document.querySelector('.lpr-hud'), w = 0;
      if (pill && htm.classList.contains('mys-run')) {
        var cs = getComputedStyle(pill);
        if (cs.display !== 'none' && cs.position === 'fixed') {
          var r = pill.getBoundingClientRect(), g = root.getBoundingClientRect();
          if (r.width && r.left < g.right && r.bottom > g.top) w = Math.max(0, Math.ceil(g.right - r.left + 4));
        }
      }
      root.style.setProperty('--mys-pill-w', w + 'px');
      if (pill !== seen) { if (ro) ro.disconnect(); ro = null; seen = pill; if (pill && window.ResizeObserver) { ro = new ResizeObserver(q); ro.observe(pill); } }
    }
    function q() { if (!raf) raf = requestAnimationFrame(sync); }
    try { new MutationObserver(q).observe(document.body, { childList: true }); new MutationObserver(q).observe(htm, { attributes: true, attributeFilter: ['class'] }); } catch (e) { /* 관찰 불가면 리사이즈·단계만 */ }
    window.addEventListener('resize', q); window.addEventListener('orientationchange', q);
    MYS.bus.on('phase', q); MYS.bus.on('lang', q);
    q();
    Sh._pillSync = sync;
  }

  Sh.init = function (rootEl) {
    if (Sh._ready) return; Sh._ready = true;
    build(); wire(); pillWatch();
    Sh._inits.forEach(function (fn) { try { fn(rootEl); } catch (e) { MYS.dev.err('shell.init', e); } });
    refreshAll();
  };
  MYS.mods.add('shell.hud');
})();
