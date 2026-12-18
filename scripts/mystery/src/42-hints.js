/* 그룹 미스터리 — shell: 💡 램프·3단 힌트·'아무도 막히지 않기'. DESIGN §7, CASE01 §10.
   - 램프: 새 카드·사진 없이 90초가 지나면 켜진다. 힌트는 누를 때만 나온다. 같은 막힘의 다음 단계는 카드의 [다음 귀띔]으로 바로(대기 없음).
   - 비용: 단계당 −5점(최대 −15). 점수에는 답안의 hn(쓴 단계 수) 로 들어가고, 자동 구제는 무료라 hn 에서 뺀다.
   - 자동 구제(그룹): 4:30 에 M1·M2·M3 중 못 한 사람에게 무료 1단 한 번.
   - 지목 단추가 잠겨 있을 때 누르면 램프가 그 칸에 맞는 막힘을 가리킨다(rules.nextHint 가 막힘 순서대로 고른다). */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Sh = MYS.shell = MYS.shell || {};
  var S = MYS.state, el = MYS.ui.el, U = null;
  function t(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }

  var cardEl = null, cardTmr = 0, ptr = null, lit = false, last = null, pulseUntil = 0;

  function idleBase() { return Math.max((S.hints && S.hints.lastProgressAt) || 0, S.t0 || 0); }
  function lampLit() {
    if (S.phase !== 'investigate') return false;
    return MYS.clock.now() - idleBase() >= ((C().time && C().time.lampIdleMs) || 90000);
  }
  function setLamp(on) {
    lit = !!on;
    var b = Sh.hud && Sh.hud.ui && Sh.hud.ui().hint; if (!b) return;
    b.classList.toggle('lit', lit); b.setAttribute('data-lit', lit ? '1' : '0');
    var h = nextHint();
    Sh.hud.ui().hintCost.textContent = lit && h ? '−' + C().score.hintCost : '';
  }
  function gateOpen() { return !!(MYS.rules && MYS.rules.gate && MYS.rules.gate(S.photos || []).open); }
  function nextHint() { return MYS.rules.nextHint(S, C()); }
  function paid() { return Math.max(0, ((S.hints && S.hints.used) || 0) - ((S.hints && S.hints.free) || 0)); }

  /* fx 문자열 → 가리킬 화면 요소 이름들 */
  function targetsOf(fx) {
    if (!fx || fx === 'say') return null;
    var m = /^(glow|eye):(.+)$/.exec(fx); if (!m) return null;
    var k = m[2];
    if (m[1] === 'eye') return k === 'talker' ? null : ['chip.eye.' + k];
    if (k === 'tab.talk') return ['btn.notebook'];
    if (k === 'plan') return ['btn.plan'];
    return ['ring.' + k, 'spot.' + k];
  }
  function stopPtr() { if (ptr) { ptr.stop(); ptr = null; } }

  function hideCard() { if (cardEl) { cardEl.remove(); cardEl = null; } clearTimeout(cardTmr); stopPtr(); }
  function showCard(h, free) {
    hideCard();
    var dots = el('span', { class: 'dots', 'aria-label': h.level + '/3' }, [0, 1, 2].map(function (i) { return el('i', { class: i < h.level ? 'on' : '' }); }));
    var cost = free ? t('s.hint.free') : t('s.hint.cost', { n: C().score.hintCost });
    var nx = el('button', { type: 'button', class: 'mys-c-btn mys-s-hnext' }, [el('span', { text: t('s.hint.next') })]);
    var after = MYS.rules.nextHint(S, C());
    var more = !!after && (after.mile === h.mile);
    nx.hidden = !after;
    nx.addEventListener('click', function () { ask(true); });
    var x = U.iconBtn('mys-s-ib mys-s-x', 'x', t('s.hint.close')); x.addEventListener('click', hideCard);
    cardEl = el('div', { class: 'mys-s-hint mys-modal', role: 'status', 'aria-live': 'polite' }, [
      U.face('finn', 40),
      el('div', { class: 'bd' }, [
        el('div', { class: 'hd' }, [el('b', { text: t('s.hint.title') }), dots, el('span', { class: 'cost' + (free ? ' free' : ''), text: cost })]),
        el('p', { text: t(h.key) })]),
      x, nx]);
    MYS.ui.layer('hud').appendChild(cardEl);
    MYS.dev.reg('hint.card', cardEl); MYS.dev.reg('hint.next', nx); MYS.dev.reg('hint.close', x);
    var tg = targetsOf(h.fx);
    if (tg) { ptr = Sh.point(tg, { ms: 9000 }); }
    cardTmr = setTimeout(hideCard, 16000);
    last = h;
  }

  /* 힌트 하나를 쓴다. keepOpen: 카드가 열려 있어 대기 없이 다음 단계 */
  function ask(keepOpen) {
    if (S.phase !== 'investigate' && S.phase !== 'accuse') return null;
    var h = nextHint();
    if (!h) { Sh.toast(gateOpen() && S.phase === 'investigate' ? 's.hint.accuse' : 's.hint.none'); return null; }
    MYS.state.useHint(h.mile, h.level);
    showCard(h, false);
    MYS.bus.emit('hint:shown', { mile: h.mile, level: h.level, key: h.key, fx: h.fx });
    setLamp(false);
    return { mile: h.mile, level: h.level };
  }

  /* 💡 단추 */
  function press() {
    if (S.phase !== 'investigate') return;
    if (cardEl) { hideCard(); return; }
    /* 상태마다 참인 한 줄: 귀띔이 더 없음 → 지목 쪽으로(사진 두 칸이 찼으면) 아니면 '없음' · 시간이 덜 됨 → 지목이 열렸으면 지목 쪽으로, 아니면 '한동안 새 단서가 없으면 켜짐' · 켜짐 → 귀띔 */
    if (!nextHint()) { Sh.toast(gateOpen() ? 's.hint.accuse' : 's.hint.none'); return; }
    if (!lit && !(pulseUntil > Date.now())) { Sh.toast(gateOpen() ? 's.hint.accuse' : 's.hint.wait'); return; }
    ask(false);
  }

  /* 지목 단추가 잠긴 채 눌림: 램프를 잠깐 켜 막힘을 가리킨다 */
  function nudgeLocked() { pulseUntil = Date.now() + 20000; setLamp(true); }

  /* 자동 구제(그룹) */
  function relief(elapsed) {
    if (S.mode !== 'room' || S.phase !== 'investigate' || (S.hints && S.hints.relief)) return;
    var h = MYS.rules.relief(S, elapsed, C()); if (!h) return;
    MYS.state.useHint(h.mile, h.level);
    MYS.state.set('hints.relief', true); MYS.state.set('hints.free', ((S.hints && S.hints.free) || 0) + 1);
    Sh.toast('s.toast.relief');
    showCard(h, true);
    MYS.bus.emit('hint:shown', { mile: h.mile, level: h.level, key: h.key, fx: h.fx, free: true });
  }

  function refresh() { setLamp(lampLit() || pulseUntil > Date.now()); }

  Sh.hints = {
    ping: refresh, lamp: function () { return lit; },
    ask: function () { return ask(false); }, press: press, refresh: refresh, setLamp: setLamp,
    cost: paid, nudgeLocked: nudgeLocked, hide: hideCard, card: function () { return !!cardEl; }, last: function () { return last; }
  };

  function wire() {
    U = Sh.u; var B = MYS.bus;
    B.on('tick', function (p) {
      if (p.phase !== 'investigate') return;
      var on = lampLit() || pulseUntil > Date.now();
      if (on !== lit) setLamp(on);
      relief(p.elapsed);
    });
    B.on('photo:added', function () { pulseUntil = 0; refresh(); });
    B.on('card:added', function () { pulseUntil = 0; refresh(); });
    B.on('phase', function (p) { if (p.phase !== 'investigate') hideCard(); pulseUntil = 0; refresh(); });
    B.on('round:ready', function () { pulseUntil = 0; hideCard(); refresh(); });
    B.on('lang', function () { if (cardEl && last) showCard(last, false); });
  }
  (Sh._inits = Sh._inits || []).push(wire);
  MYS.mods.add('shell.hints');
})();
