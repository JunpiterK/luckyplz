/* 그룹 미스터리 — shell: 지목 화면(S6). 슬롯: 누구 / 증거 A / 증거 B / 지도는 어디에 / 어떻게(선택). DESIGN §3.1·§4.
   - 사진 두 칸이 차야 열린다(gate.open). 시간이 끝나 강제로 넘어오면 사진이 비어도 열리고 고른 ① 만 자동 제출된다.
   - 고르는 즉시 초안(draft)을 state 에 저장하고 'accuse:draft' 를 보낸다(잠긴 폰·새로고침에도 남는다).
   - 제출은 길게 눌러 0.6초 → 'accuse:submit' {answer}. 방은 submit:ack 가 온 뒤에만 '제출했어요'를 보인다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Sh = MYS.shell = MYS.shell || {};
  var S = MYS.state, el = MYS.ui.el, U = null;
  function t(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }

  var abEl = null, root = null, bodyEl = null, subBtn = null, subFill = null, sub = null, chipEl = null, backEl = null, waitEl = null;
  var sel = { w: null, pa: false, pb: null, wh: null, hw: null };
  var shown = false, forced = false, sent = false, acked = false, warned = false, autoDone = false, holdT = 0, holdRaf = 0, holdAt = 0;
  var HOLD = 600;

  function deadline() { return S.t0 + S.dur + ((C().time && C().time.accuseExtraMs) || 60000); }
  function sights() { return (S.photos || []).filter(function (p) { return p.kind === 'sight'; }); }
  function tobyPhoto() { var r = null; (S.photos || []).forEach(function (p) { if (p.kind === 'toby') r = p; }); return r; }

  /* 증거 B 후보: 용의자마다 최대 한 장(= 그 사람이 선 자리의 사진). 그 사람의 눈 높이로 찍은 것이 있으면 그것, 없으면 가장 최근 것.
     어느 사진이 '가려진 말'인지는 이 선택에서 드러나지 않는다 — 눈 높이는 누구나 아는 키이고, 가림 여부는 규칙이 찍은 뒤에만 안다. 순서는 등장인물 순서(고정). */
  function bOptions() {
    var rd = S.round, out = [];
    if (!rd) return sights().slice(0, 4).map(function (p) { return { p: p, who: null }; });
    (C().cast || []).forEach(function (c) {
      var sid = rd.slotOf[c.id], list = sights().filter(function (p) { return p.slot === sid; });
      if (!list.length) return;
      var mine = list.filter(function (p) { return p.bin === rd.bin[c.id]; }), pool = mine.length ? mine : list;
      var best = pool[0]; pool.forEach(function (p) { if ((p.at || 0) >= (best.at || 0)) best = p; });
      out.push({ p: best, who: c.id });
    });
    return out;
  }
  function loadDraft() {
    var d = S.draft || {};
    sel = { w: d.w || null, pa: !!d.pa, pb: d.pb || null, wh: d.wh || null, hw: d.hw || null };
    if (sel.pa && !tobyPhoto()) sel.pa = false;
    if (sel.pb && !bOptions().some(function (o) { return (o.p || o).id === sel.pb; })) sel.pb = null;
  }
  function build(fin) {
    var seen = MYS.store.get('lp_mys_seen', []);
    var raw = { w: sel.w, pa: sel.pa ? 1 : 0, pb: sel.pb, wh: sel.wh, hw: sel.hw,
      hn: Sh.hints && Sh.hints.cost ? Sh.hints.cost() : 0,
      rp: (!S.practice && S.round && MYS.rules.isRepeat(seen, S.round)) ? 1 : 0, fin: fin ? 1 : 0 };
    return MYS.rules.answerClean(C(), raw) || raw;
  }
  function saveDraft() {
    var d = build(false);
    MYS.state.setDraft(d);
    MYS.bus.emit('accuse:draft', { draft: d });
  }

  /* ───── 그리기 ───── */
  function slotBox(title, kids, opt) {
    return el('section', { class: 'mys-s-slot' }, [el('h3', { class: 'mys-s-h3' }, [el('span', { text: title }), opt ? el('em', { text: opt }) : null]), kids]);
  }
  function chip(txt, on, fn, reg) {
    var b = el('button', { type: 'button', class: 'mys-s-chipb' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', text: txt });
    b.addEventListener('click', fn); if (reg) MYS.dev.reg(reg, b);
    return b;
  }
  function render() {
    if (!bodyEl) return;
    var keep = bodyEl.scrollTop;
    bodyEl.textContent = '';
    var cs = C();
    /* ① 누구 */
    var who = el('div', { class: 'mys-s-who' });
    cs.cast.forEach(function (c) {
      var b = el('button', { type: 'button', class: 'mys-s-whob' + (sel.w === c.id ? ' on' : ''), 'aria-pressed': sel.w === c.id ? 'true' : 'false' }, [U.face(c.id, 56), el('span', { text: t('name.' + c.id) })]);
      b.addEventListener('click', function () { sel.w = sel.w === c.id ? null : c.id; saveDraft(); render(); syncSubmit(); });
      MYS.dev.reg('acc.who.' + c.id, b); who.appendChild(b);
    });
    bodyEl.appendChild(slotBox(t('s.acc.who'), who));
    /* ② 증거 A */
    var opt = MYS.rules.photoOptions(S.photos || [], sel.w);
    var a = el('div', { class: 'mys-s-photoopts' });
    if (!opt.A.length) a.appendChild(el('p', { class: 'mys-s-empty', text: t('s.acc.none') }));
    opt.A.forEach(function (p) {
      var tx = U.stampText(p);
      var b = el('button', { type: 'button', class: 'mys-s-popt' + (sel.pa ? ' on' : ''), 'aria-pressed': sel.pa ? 'true' : 'false' }, [U.thumbEl(p), el('b', { text: tx.name }), el('span', { text: tx.line })]);
      b.addEventListener('click', function () { sel.pa = !sel.pa; saveDraft(); render(); });
      MYS.dev.reg('acc.photoA', b); a.appendChild(b);
    });
    bodyEl.appendChild(slotBox(t('s.acc.pa'), a));
    /* ③ 증거 B — 용의자당 한 장, 2×2 (스크롤 없이 한눈에) */
    var bb = el('div', { class: 'mys-s-photoopts mys-s-bgrid' }), bo = bOptions();
    if (!bo.length) bb.appendChild(el('p', { class: 'mys-s-empty', text: t('s.acc.none') }));
    bo.forEach(function (o, i) {
      var p = o.p, tx = U.stampText(p), on = sel.pb === p.id;
      var b = el('button', { type: 'button', class: 'mys-s-popt' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false' }, [U.thumbEl(p), el('b', { text: tx.name }), el('span', { text: tx.line })]);
      b.addEventListener('click', function () { sel.pb = on ? null : p.id; saveDraft(); render(); });
      MYS.dev.reg(i === 0 ? 'acc.photoB' : 'acc.photoB.' + p.id, b); MYS.dev.reg('acc.photoB.' + p.id, b); MYS.dev.reg('acc.photoB.of.' + o.who, b); bb.appendChild(b);
    });
    bodyEl.appendChild(slotBox(t('s.acc.pb'), bb));
    /* ④ 지도는 어디에 */
    var wr = el('div', { class: 'mys-s-chips' });
    cs.hides.forEach(function (h) {
      wr.appendChild(chip(t(h.chip), sel.wh === h.id, function () { sel.wh = sel.wh === h.id ? null : h.id; saveDraft(); render(); }, 'acc.where.' + h.id));
    });
    bodyEl.appendChild(slotBox(t('ui.where'), wr));
    /* ⑤ 어떻게(선택) — 보기 순서는 시드의 독립 스트림 */
    var hw = el('div', { class: 'mys-s-chips col' });
    var order = (S.round && S.round.howOrder) || cs.how.options;
    order.forEach(function (id) {
      hw.appendChild(chip(t('how.' + id), sel.hw === id, function () { sel.hw = sel.hw === id ? null : id; saveDraft(); render(); }, 'acc.how.' + id));
    });
    bodyEl.appendChild(slotBox(t('ui.how'), hw, t('s.acc.optional')));
    bodyEl.scrollTop = keep;
    syncSubmit();
  }

  function syncSubmit() {
    if (!subBtn) return;
    var ok = !!sel.w;
    subBtn.classList.toggle('ready', ok);
    subBtn.setAttribute('aria-disabled', ok ? 'false' : 'true');
  }

  /* ───── 길게 눌러 제출 ───── */
  function holdStart(e) {
    if (sent || S.submitted || holdRaf) return;
    if (e && e.preventDefault && e.cancelable) e.preventDefault();
    if (!sel.w) { Sh.toast('s.acc.pickWho'); return; }
    holdAt = performance.now(); subBtn.classList.add('hold');
    var step = function () {
      var p = Math.min(1, (performance.now() - holdAt) / HOLD);
      subFill.style.transform = 'scaleX(' + p + ')';
      if (p >= 1) { holdStop(); submit(); return; }
      holdRaf = window.requestAnimationFrame(step);
    };
    holdRaf = window.requestAnimationFrame(step);
  }
  function holdStop(e) {
    /* 짧게 톡 눌렀다 뗐다 = 제출이 안 된 이유를 한 줄로(손가락을 뗀 경우만 — 화면 밖으로 미끄러진 것은 알리지 않는다) */
    var early = !!(holdAt && e && (e.type === 'pointerup' || e.type === 'keyup') && performance.now() - holdAt < HOLD && !sent && !S.submitted);
    if (holdRaf) window.cancelAnimationFrame(holdRaf); holdRaf = 0; holdAt = 0;
    if (early) Sh.toast('s.acc.holdTip');
    if (subBtn) subBtn.classList.remove('hold'); if (subFill) subFill.style.transform = 'scaleX(0)';
  }

  /* 제출은 한 판에 정확히 한 번(S6). 길게 누름 두 번 연속 · 넘어가는 동안의 터치 · 새로고침 직후 모두 여기서 막힌다:
     ① sent(이 화면의 잠금) ② S.submitted(저장되는 잠금 — 새로고침해도 남는다) ③ 지목 단계가 아니면 거절 ④ 'accuse:submit' 은 잠금을 건 뒤에만 보낸다 */
  function submit(auto) {
    if (sent || S.submitted || S.phase !== 'accuse') return false;
    if (!sel.w && !auto) { Sh.toast('s.acc.pickWho'); return false; }
    var ans = build(true);
    sent = true; acked = false; Sh._answer = ans;
    holdStop();
    MYS.state.setDraft(ans);
    MYS.bus.emit('accuse:submit', { answer: ans });
    if (S.mode === 'solo' && !S.submitted) MYS.round.soloSubmit(ans);   /* 코어가 안 받았으면 직접 */
    showWait();
    return true;
  }
  function showWait() {
    if (!root) return;
    root.classList.add('sent');
    var room = S.mode === 'room';
    waitEl.textContent = room ? t(acked || S.submitted ? 's.acc.sent' : 's.acc.sending') : '';
    waitEl.hidden = !room;
    backEl.hidden = true;
  }

  /* ───── 열고 닫기 ───── */
  function show(meta) {
    forced = !!(meta && meta.forced);
    if (!shown) { shown = true; root.hidden = false; warned = false; autoDone = false; }
    if (S.submitted) sent = true;
    loadDraft(); render();
    backEl.hidden = forced || sent || S.submitted;
    chipEl.hidden = S.mode !== 'room';
    paintAb();
    root.classList.toggle('sent', sent || !!S.submitted);
    if (sent || S.submitted) showWait();
    if (forced) Sh.toast('s.toast.forced');
    updChip();
    Sh.u.warmCaught();
    if (!sent && !S.submitted) Sh.focusIfLost();
  }
  function hide() { if (!root) return; shown = false; root.hidden = true; holdStop(); }
  /* 방에서 '안 고르면 오답'이 켜져 있으면 마감 시각 바로 아래에 한 줄 — 솔로·방장이 끈 방에서는 없다. 값은 방의 공개 접근자 MYS.room.settings() 에서 읽는다 */
  function paintAb() {
    if (!abEl) return;
    var on = false;
    try { on = S.mode === 'room' && !!(MYS.room && MYS.room.settings && MYS.room.settings().includeAbstain); } catch (e) { on = false; }
    abEl.hidden = !on;
  }
  function updChip() {
    if (!shown || S.mode !== 'room') return;
    var left = deadline() - MYS.clock.now();
    chipEl.textContent = t('s.acc.deadline', { t: U.fmtTime(left) });
    chipEl.classList.toggle('crit', left <= 10000);
  }
  function open() {
    if (S.phase === 'accuse') return true;
    if (S.phase !== 'investigate') return false;
    var g = MYS.rules.gate(S.photos || []);
    if (!g.open) { Sh.toast('ui.locked'); if (Sh.hints && Sh.hints.nudgeLocked) Sh.hints.nudgeLocked(); return false; }
    return MYS.round.go('accuse');
  }
  function close() {
    if (forced || sent || S.submitted) return false;
    return MYS.round.go('investigate');
  }

  Sh.accuse = {
    open: open, close: close,
    draft: function () { return S.draft; },
    submit: function () { return submit(false); },
    answer: function () { return Sh._answer || null; },
    isOpen: function () { return shown; }
  };

  function wire() {
    U = Sh.u;
    var host = MYS.ui.layer('modal');
    backEl = el('button', { type: 'button', class: 'mys-s-back' }, [U.svg('back', 22), el('span', { text: t('s.acc.back') })]);
    backEl.addEventListener('click', close);
    chipEl = el('span', { class: 'mys-s-chip sm', hidden: true });
    abEl = el('p', { class: 'mys-s-accab', hidden: true, text: t('s.acc.abwrong') });
    bodyEl = el('div', { class: 'mys-s-accb' });
    subFill = el('i', { class: 'fill' });
    sub = el('span', { class: 'lb', text: t('s.acc.hold') });
    subBtn = el('button', { type: 'button', class: 'mys-s-sub', 'aria-label': t('s.acc.hold') }, [subFill, sub]);
    waitEl = el('p', { class: 'mys-s-wait', role: 'status', hidden: true });
    ['pointerdown'].forEach(function (n) { subBtn.addEventListener(n, holdStart); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { subBtn.addEventListener(n, holdStop); });
    subBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    subBtn.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); holdStart(); } });
    subBtn.addEventListener('keyup', function (e) { if (e.key === 'Enter' || e.key === ' ') holdStop(); });
    root = el('div', { class: 'mys-s-acc mys-modal', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': t('s.acc.title') }, [
      el('div', { class: 'mys-s-acchd' }, [backEl, chipEl]),
      abEl,
      el('h2', { class: 'mys-s-acct', text: t('s.acc.title') }),
      bodyEl,
      el('div', { class: 'mys-s-accft' }, [waitEl, subBtn])
    ]);
    host.appendChild(root);
    MYS.dev.reg('acc.submit', subBtn); MYS.dev.reg('acc.back', backEl);

    var B = MYS.bus;
    B.on('phase', function (p) {
      if (p.phase === 'accuse') show(p.meta);
      else { hide(); if (p.phase === 'investigate' || p.phase === 'entry' || p.phase === 'lobby') { sent = false; acked = false; Sh._answer = null; } }
    });
    B.on('round:ready', function () { sent = false; acked = false; Sh._answer = null; warned = false; autoDone = false; });
    B.on('photo:added', function () { if (shown) render(); });
    B.on('lang', function () { if (abEl) abEl.textContent = t('s.acc.abwrong'); if (shown) { render(); sub.textContent = t('s.acc.hold'); } });
    B.on('submit:ack', function (p) {
      var me = MYS.room && MYS.room.pid ? MYS.room.pid() : null;
      if (!p || !me || p.pid === me) { acked = true; if (sent) showWait(); }
    });
    B.on('tick', function (p) {
      if (S.mode !== 'room' || p.phase !== 'accuse') return;
      updChip();
      var left = deadline() - p.now;
      if (!sent && !S.submitted && !warned && left <= ((C().time && C().time.autoSubmitWarnMs) || 10000) && sel.w) { warned = true; Sh.toast('s.toast.autosub'); }
      if (!sent && !S.submitted && !autoDone && left <= 0) {
        autoDone = true;
        if (sel.w) submit(true); else { sent = true; showWait(); root.classList.add('late'); waitEl.hidden = false; waitEl.textContent = t('s.acc.late'); }
      }
    });
    /* 새로고침으로 돌아왔을 때 이미 지목 단계 */
    if (S.phase === 'accuse') show({ resumed: true });
  }
  (Sh._inits = Sh._inits || []).push(wire);
  MYS.mods.add('shell.accuse');
})();
