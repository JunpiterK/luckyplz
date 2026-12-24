/* 10분 사건부 시즌 1 — boot: 맨 마지막. 덮개를 걷고 첫 화면을 연다. (옛 사건 모듈을 함께 싣는 빌드 --legacy 에서는 99-boot 가 맡는다) */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core || MYS.shell) return;
  var S = MYS.s1;
  function exposeDev() {
    window.__mys = { MYS: MYS, S: S, run: function () { return S.run; }, where: function (n) { return MYS.dev.where(n); }, names: function () { return MYS.dev.names(); }, events: function (n) { return MYS.bus.log(n || 30); }, errors: MYS.dev.errors, mods: function () { return MYS.mods.list(); } };
  }
  function boot() {
    var root = MYS.ui.root(), e = document.getElementById('mys-boot'), ok = false; if (!root) return;
    if (MYS.dev.on) exposeDev();
    /* 눕힌 폰은 화면이 낮아 인물과 말이 함께 안 들어간다 — 돌려 달라는 안내만 덮는다(CSS 로만 켜고 끈다) */
    root.appendChild(MYS.ui.el('div', { class: 'mys-rotate', role: 'alert' }, [MYS.ui.el('b', { text: S.L('화면을 세워 주세요', 'Please turn your phone upright') }), MYS.ui.el('span', { text: S.L('세로 화면에서 이야기가 이어져요', 'The story continues in portrait') })]));
    document.title = S.L('10분 사건부', 'Ten-Minute Casebook') + ' — Lucky Please';
    try { ok = MYS.entry.show(); } catch (x) { MYS.dev.err('boot', x); }
    if (e) { if (ok) e.hidden = true; else { var s = document.getElementById('mys-boot-s'); if (s) s.textContent = S.L('열지 못했어요. 새로고침해 주세요.', 'Could not open. Please reload.'); } }
    root.removeAttribute('data-boot'); MYS.ready = true; MYS.bus.emit('boot', {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
