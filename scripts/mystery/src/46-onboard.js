/* 그룹 미스터리 — shell: 첫 3분 안내 · 대기실 6초 시연. DESIGN §6. 보여 주고, 말하지 않는다 — 첫 1분 화면 글자 50어절 미만.
   - 핀 카드 3장(탭으로 한 장씩) → 시계 앞 고리 → (솔로 첫 판만) 서서 보기 → 토비의 눈 → 창 확대 → 사람 세우기 → 셔터 → 수첩 '말' → 헤일의 말 → 다른 눈.
     각 단계는 가리키는 고리(Sh.point)와 서너 낱말 캡션 하나뿐이고, 손이 그 일을 하면 다음으로 넘어간다. 가리킬 요소는 MYS.dev.reg 이름으로 찾는다(views 가 등록).
   - 핀 카드는 매 판 보이고(규칙 한 줄이 들어 있다), 고리·단계 안내는 첫 판에만. 방 손님은 핀 카드 + 고리(15초)까지.
   - 6초 시연(demo.start(el)): 같은 지구의 곁에서 큰 눈으로 주전자가 보임 → 눈높이가 낮아짐 → 병풍이 가림. 글 없음. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Sh = MYS.shell = MYS.shell || {};
  var S = MYS.state, el = MYS.ui.el, U = null;
  function t(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }

  var act = null, tmr = 0, fact = null, pinEl = null, capEl = null, ptr = null, offs = [];

  function newFact() { return { view: (S.at && S.at.view) || 'stage', spot: (S.at && S.at.spot) || null, eye: (S.at && S.at.eye) || null, zoom: false, standing: 0, talk: false, eyeN: 0, eyeAtTalk: 0, shot: false }; }
  function hasToby() { return (S.photos || []).some(function (p) { return p.kind === 'toby'; }); }
  function pick() { return (C().practice && C().practice.talkPick) || 'hale'; }
  function otherEye() {
    var pk = null; C().cast.forEach(function (c) { if (c.id === pick()) pk = c; });
    var r = null; C().cast.forEach(function (c) { if (!r && pk && c.bin !== pk.bin) r = c.id; });
    return r || 'hannah';
  }

  /* 단계 표: target = 가리킬 이름(들), cap = 캡션 키, done = 끝났는가 */
  function stepsFor(kind) {
    var ring = { id: 'ring', cap: 's.ob.clock', target: ['ring.corridor_clock', 'spot.corridor_clock'], done: function () { return fact.spot === 'corridor_clock' || (S.at && S.at.spot === 'corridor_clock'); } };
    if (kind === 'room') return [{ id: 'pins' }, ring];
    if (kind === 'pins') return [{ id: 'pins' }];
    return [
      { id: 'pins' }, ring,
      { id: 'stand', cap: 's.ob.stand', target: ['btn.stand'], done: function () { return fact.view !== 'stage' && fact.view !== 'plan'; } },
      { id: 'eye', cap: 's.ob.eye', target: ['chip.eye.toby'], done: function () { return fact.eye === 'toby' || fact.zoom || hasToby(); } },
      { id: 'window', cap: 's.ob.window', target: ['hot.window'], done: function () { return fact.zoom || hasToby(); } },
      { id: 'place', cap: 's.ob.place', target: ['btn.place', 'chip.stand.' + pick()], done: function () { return fact.standing > 0 || hasToby(); } },
      { id: 'shot', cap: 's.ob.shot', target: ['shutter'], done: function () { return hasToby(); } },
      { id: 'book', cap: 's.ob.book', target: ['btn.notebook'], done: function () { return fact.talk || (Sh.notebook.isOpen && Sh.notebook.isOpen()); } },
      { id: 'talk', cap: 's.ob.talk', target: function () { return Sh.notebook.tab() === 'talk' ? ['talk.' + pick() + '.go'] : ['tab.talk']; }, done: function () { return fact.talk; } },
      { id: 'eye2', cap: 's.ob.eye2', target: function () { return ['chip.eye.' + otherEye()]; }, done: function () { return fact.eyeN > fact.eyeAtTalk; } },
      { id: 'lie' }
    ];
  }

  /* ───── 핀 카드 ───── */
  function pins(done) {
    var keys = (C().pin && C().pin.open) || [], i = 0;
    pinEl = el('div', { class: 'mys-s-pin mys-modal', role: 'dialog', 'aria-live': 'polite', tabindex: '0' });
    function paint() {
      pinEl.textContent = '';
      var dots = el('span', { class: 'dots', 'aria-hidden': 'true' }, keys.map(function (k, n) { return el('i', { class: n <= i ? 'on' : '' }); }));
      pinEl.appendChild(U.face('finn', 48));
      pinEl.appendChild(el('div', { class: 'bd' }, [el('p', { text: t(keys[i]) }), el('div', { class: 'ft' }, [dots, el('span', { class: 'nx', text: t('s.ob.next') + ' ›' })])]));
    }
    function adv() { i++; if (i >= keys.length) { pinEl.remove(); pinEl = null; done(); } else paint(); }
    pinEl.addEventListener('click', adv);
    pinEl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); adv(); } });
    MYS.ui.layer('fx').appendChild(pinEl);
    MYS.dev.reg('onboard.next', pinEl);
    paint();
  }

  function clearStep() { if (ptr) { ptr.stop(); ptr = null; } if (capEl) { capEl.remove(); capEl = null; } }
  function endAll() {
    clearInterval(tmr); tmr = 0;
    clearStep();
    if (pinEl) { pinEl.remove(); pinEl = null; }
    offs.forEach(function (f) { f(); }); offs = [];
    act = null;
  }
  function goStep(n) {
    clearStep();
    if (!act) return;
    act.n = n;
    var st = act.steps[n];
    if (!st) { endAll(); return; }
    if (st.id === 'pins') { pins(function () { goStep(n + 1); }); return; }
    if (st.id === 'lie') {
      capEl = el('div', { class: 'mys-s-ocap lie', role: 'status' }, [U.face('finn', 32), el('span', { text: t('s.ob.lie') })]);
      MYS.ui.layer('fx').appendChild(capEl);
      setTimeout(function () { if (act && act.n === n) endAll(); }, 6000);
      return;
    }
    if (st.done && st.done()) { goStep(n + 1); return; }
    var skip = el('button', { type: 'button', class: 'sk', 'aria-label': t('s.ob.skip') }, [U.svg('x', 18)]);
    skip.addEventListener('click', endAll);
    capEl = el('div', { class: 'mys-s-ocap mys-modal', role: 'status' }, [el('span', { text: t(st.cap) }), skip]);
    MYS.ui.layer('fx').appendChild(capEl);
    MYS.dev.reg('onboard.skip', skip);
    var names = [].concat(typeof st.target === 'function' ? st.target() : st.target);
    act.lastTg = names.join('|');
    ptr = Sh.point(names);
    placeCap();
  }
  /* 안내 캡션은 위 가운데에 뜨지만, 화면마다 그 자리에 다른 단추(1인칭 창의 확대 단추 등)가 생긴다. 겹치면 그 단추들 아래로 내려 앉힌다(고정 좌표 없이 실제 위치를 잰다).
     너무 내려가야 하면(화면 위쪽 45% 를 넘으면) 기본 자리로 돌아간다. */
  function placeCap() {
    if (!capEl || !capEl.isConnected) return;
    var root = MYS.ui.root(); if (!root) return;
    capEl.style.top = '';
    var rr = root.getBoundingClientRect(), base = capEl.getBoundingClientRect().top - rr.top, top = base;
    var obs = [].filter.call(root.querySelectorAll('button,[role=button]'), function (b) { return !capEl.contains(b) && !/mys-v-(spot|hot|blk)/.test(b.className) && Sh.u.vis(b); })
      .map(function (b) { return b.getBoundingClientRect(); }).filter(function (r) { return r.height > 2 && r.top - rr.top > base - 2 && r.top - rr.top < rr.height * 0.45; });
    for (var k = 0; k < 6; k++) {
      var c = capEl.getBoundingClientRect(), hit = obs.filter(function (r) { return r.left < c.right - 2 && r.right > c.left + 2 && r.top < c.bottom - 2 && r.bottom > c.top + 2; });
      if (!hit.length) break;
      top = Math.max.apply(null, hit.map(function (r) { return r.bottom - rr.top; })) + 6;
      if (top > rr.height * 0.45) { capEl.style.top = ''; return; }
      capEl.style.top = top + 'px';
    }
  }
  function tick() {
    if (!act) return;
    placeCap();
    var st = act.steps[act.n];
    if (!st || st.id === 'pins' || st.id === 'lie') return;
    if (typeof st.target === 'function') { /* 동적 대상은 매번 다시 고른다 */
      var want = st.target().join('|');
      if (act.lastTg !== want) { act.lastTg = want; if (ptr) ptr.stop(); ptr = Sh.point(st.target()); }
    }
    if (st.done && st.done()) goStep(act.n + 1);
  }

  function start(kind) {
    kind = kind || 'solo-first';
    if (act) return false;
    fact = newFact();
    var steps = stepsFor(kind);
    /* 고리·단계 안내는 첫 판에만 */
    if (kind === 'room' && !U.isFirst()) steps = [{ id: 'pins' }];
    act = { kind: kind, steps: steps, n: 0, lastTg: '' };
    var B = MYS.bus;
    offs = [
      B.on('view:changed', function (p) { fact.view = p.view; fact.spot = p.spot; fact.eye = p.eye || fact.eye; tick(); }),
      B.on('spot:arrive', function (p) { fact.spot = p.spot; tick(); }),
      B.on('eye:changed', function (p) { fact.eye = p.eye; fact.eyeN++; tick(); }),
      B.on('zoomwin', function (p) { fact.zoom = !!p.open || fact.zoom; fact.standing = (p.standing || []).length; tick(); }),
      B.on('photo:added', function () { tick(); }),
      B.on('view:go', function (p) { if (p && p.from === 'talk') { fact.talk = true; fact.eyeAtTalk = fact.eyeN; } })
    ];
    tmr = setInterval(tick, 300);
    goStep(0);
    return true;
  }

  /* ───── 6초 시연(글 없음) ───── */
  var demoEl = null;
  function demoStart(host) {
    demoStop();
    if (!host) return;
    var ns = 'http://www.w3.org/2000/svg';
    demoEl = el('div', { class: 'mys-s-demo', 'aria-hidden': 'true' });
    demoEl.innerHTML = '<svg viewBox="0 0 320 200" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">' +
      '<rect x="0" y="0" width="320" height="200" fill="#1b2142"/>' +
      '<path d="M0 168h320" stroke="#5e7c8a" stroke-width="3"/>' +
      '<g class="dm-pitcher"><rect x="266" y="118" width="22" height="30" rx="4" fill="#25305a" stroke="#f1e7d0" stroke-width="2"/><path d="M266 126h-8" stroke="#f1e7d0" stroke-width="2"/><circle class="gl" cx="277" cy="133" r="26" fill="#f2b441" opacity="0"/></g>' +
      '<rect x="252" y="148" width="50" height="20" fill="#141627" stroke="#f1e7d0" stroke-width="2"/>' +
      '<g class="dm-screen"><path d="M170 168V100l14 8v60zM184 108l14-8v68H184zM198 100l14 8v60h-14z" fill="#3b4a86" stroke="#f1e7d0" stroke-width="2" stroke-linejoin="round"/></g>' +
      '<line class="dm-los hi" x1="76" y1="44" x2="268" y2="128" stroke="#f2b441" stroke-width="3" stroke-dasharray="7 6"/>' +
      '<line class="dm-los lo" x1="76" y1="96" x2="176" y2="112" stroke="#e2452b" stroke-width="3" stroke-dasharray="7 6"/>' +
      '<g class="dm-fig"><circle cx="64" cy="32" r="13" fill="#f1e7d0" stroke="#141627" stroke-width="2"/><circle cx="72" cy="30" r="4" fill="#141627"/>' +
      '<path d="M64 46v66M64 112l-12 56M64 112l12 56M64 60l-20 22M64 60l20 22" stroke="#f1e7d0" stroke-width="7" stroke-linecap="round" fill="none"/></g>' +
      '</svg>';
    host.appendChild(demoEl);
  }
  function demoStop() { if (demoEl) { demoEl.remove(); demoEl = null; } }

  Sh.onboard = {
    start: start, skip: function () { endAll(); }, isActive: function () { return !!act; },
    demo: { start: demoStart, stop: demoStop }
  };

  function wire() {
    U = Sh.u;
    MYS.bus.on('phase', function (p) {
      if (p.phase === 'investigate' && (p.prev === 'countdown' || p.prev === 'entry' || p.prev === 'lobby') && !(p.meta && p.meta.resumed)) {
        var kind = S.mode === 'room' ? 'room' : (S.practice && !MYS.store.get('lp_mys_done', false) ? 'solo-first' : 'pins');
        setTimeout(function () { if (S.phase === 'investigate') start(kind); }, 400);
      } else if (p.phase !== 'investigate' && act) endAll();
    });
    MYS.bus.on('round:ready', function () { if (act) endAll(); });
  }
  (Sh._inits = Sh._inits || []).push(wire);
  MYS.mods.add('shell.onboard');
})();
