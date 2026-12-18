/* 그룹 미스터리 — core: 부팅. 데이터 확인 → P0 → 영역 init → 진입 화면 (ENGINE.md §0·§8·§9). 맨 마지막에 실행된다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;

  function bootText(msg) { var e = document.getElementById('mys-boot-s'); if (e) e.textContent = msg; }
  function safe(name, fn) { try { return fn(); } catch (e) { MYS.dev.err('boot:' + name, e); return undefined; } }

  function exposeDev() {
    window.__mys = {
      MYS: MYS,
      state: function () { return MYS.state; },
      round: function () { return MYS.state.round; },       // 이 판의 정답 구성(시험이 정답을 알려고)
      where: function (n) { return MYS.dev.where(n); },
      names: function () { return MYS.dev.names(); },
      events: function (n) { return MYS.bus.log(n || 30); },
      pano: function () { var c = MYS.views.current ? MYS.views.current() : {}; var l = MYS.views.look ? MYS.views.look() : {}; return { view: c.view, spot: c.spot, eye: c.eye, yaw: l.yaw, pitch: l.pitch, target: l.target, inFrame: l.inFrame }; },
      skip: function (ms) { return MYS.clock.skew(ms); },    // 시계만 앞당긴다(상태는 못 바꾼다)
      errors: MYS.dev.errors,
      mods: function () { return MYS.mods.list(); }
    };
  }

  function boot() {
    var root = MYS.ui.root();
    if (!root) return;
    if (MYS.dev.on) exposeDev();
    /* 진입 화면에서만: 사이트의 떠 있는 단추(독·메신저)를 윗줄로 모은다(40-shell.css 의 html.mys-entry). 판이 시작되면 mys-run 이 전부 숨긴다 */
    var htm = document.documentElement;
    htm.classList.toggle('mys-entry', MYS.state.phase === 'entry');
    MYS.bus.on('phase', function (p) { htm.classList.toggle('mys-entry', p.phase === 'entry'); });
    /* 가로로 눕힌 폰(낮은 화면)에서는 1인칭·지목 화면이 안 들어가 누를 수 없는 단추가 생긴다(첫 판 시험 780x360). 깨진 화면 대신 돌려 달라는 안내만 덮는다 — CSS 미디어 쿼리로만 켜고 꺼서 판 상태를 건드리지 않는다. */
    var rot = MYS.ui.el('div', { class: 'mys-rotate', role: 'alert' }, [MYS.ui.el('b', { 'data-k': 't', text: MYS.i18n.t('s.rotate.t') }), MYS.ui.el('span', { 'data-k': 's', text: MYS.i18n.t('s.rotate.s') })]);
    root.appendChild(rot);
    MYS.bus.on('lang', function () { var a = rot.querySelector('[data-k=t]'), b = rot.querySelector('[data-k=s]'); if (a) a.textContent = MYS.i18n.t('s.rotate.t'); if (b) b.textContent = MYS.i18n.t('s.rotate.s'); });
    var C = MYS.data.case;
    if (!C) { bootText('데이터를 읽지 못했어요 / data missing'); MYS.dev.err('boot', 'case data missing'); return; }
    bootText(MYS.i18n.t('title.game'));
    document.title = MYS.i18n.t('title.game') + ' — Lucky Please';

    MYS.assets.phase('P0');
    ['views', 'shell', 'room'].forEach(function (a) { var o = MYS[a]; if (o && o.init) safe(a + '.init', function () { o.init(root); }); });

    /* 새로고침 복원: 솔로만 여기서. 방은 room 이 참가 뒤에 MYS.persist.load 를 부른다 */
    var restored = false;
    safe('restore', function () {
      var k = MYS.persist.latest('lpmys:solo:');
      if (k && MYS.persist.load(k)) {
        var ph = MYS.state.phase;
        if (ph === 'investigate' || ph === 'accuse') restored = MYS.round.resume();
        /* 제출한 직후(공개 중)·결과에서 새로고침: 채점은 이미 끝났으니 결과 화면으로 돌아온다. 이전에는 진입 화면이 뜨고 낡은 state 만 남았다(제출을 다시 할 수는 없지만 점수를 잃었다) */
        else if ((ph === 'reveal' || ph === 'result') && MYS.state.mode === 'solo' && MYS.state.submitted && MYS.state.result) { MYS.state.phase = 'result'; restored = MYS.round.resume(); }
      }
    });

    var shown = false;
    if (!restored) shown = !!safe('entry.show', function () { return MYS.entry && MYS.entry.show(); });
    var bootEl = document.getElementById("mys-boot");
    if (shown || restored) { if (bootEl) bootEl.hidden = true; }
    else { bootText('진입 화면을 열지 못했어요 / entry missing'); MYS.dev.err('boot', 'entry.show failed'); }
    root.removeAttribute('data-boot');
    MYS.ready = true;
    MYS.bus.emit('boot', {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
