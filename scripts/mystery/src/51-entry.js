/* 그룹 미스터리 — room: 진입 화면(혼자 하기 / 같이 하기)·솔로 시작 (ENGINE.md §6 entry).
   show() 가 true 를 돌려주면 core 의 부팅 덮개가 걷힌다. 단계가 entry 로 돌아오면(나가기·한 판 더 끝) 스스로 다시 뜨고, 판이 시작되면 스스로 사라진다.
   링크(?r=·?lpr=)로 들어온 사람은 방 참가가 끝날 때까지 '들어가는 중' 한 줄만 본다 — 솔로 단추를 눌러 방 참가를 가로채지 않게. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var E = MYS.entry = MYS.entry || {};
  var el = null, hero = null, shown = false, joining = false;

  function t(k, v) { return MYS.i18n.t(k, v); }
  function layer() { return MYS.ui.layer('sheet'); }
  function linkCode() {
    var m = /[?&](?:r|lpr)=([A-Za-z0-9-]{3,12})/.exec(location.search + location.hash);
    return m ? m[1] : '';
  }

  /* 진입 화면 배경 그림(S1): 스테이지 그림(상태 'stage' 자산 — 무대 판이 곧 받는 같은 파일이라 추가 내려받기 없음)을 꽉 채워(cover) 깔고 남색 막으로 눌러 글자를 지킨다.
     비율·크기 상수 없이 CSS 의 object-fit + 분수 기준점만 쓴다(그림이 바뀌어도 그대로). 페이지는 이 그림을 기다리지 않는다 — 디코드가 끝나면 서서히 나타나고 그 전에는 남색 바탕. */
  function stageAsset() {
    var r = null; ((MYS.data.plan && MYS.data.plan.items) || []).forEach(function (it) { if (it.state === 'stage' && !r) r = it.id; });
    return r;
  }
  function buildHero() {
    var u = MYS.ui, id = stageAsset(), src = id && MYS.assets && MYS.assets.url ? MYS.assets.url(id) : '';
    var h = u.el('div', { class: 'mys-r-hero', 'aria-hidden': 'true' });
    if (src) {
      var im = new Image(); im.className = 'mys-r-hero-img'; im.alt = ''; im.draggable = false; im.decoding = 'async';
      var on = function () { im.classList.add('on'); };
      im.onload = function () { if (im.decode) im.decode().then(on, on); else on(); };
      im.onerror = function () { if (im.parentNode) im.parentNode.removeChild(im); };
      h.appendChild(im); im.src = src;
      if (MYS.dev && MYS.dev.reg) MYS.dev.reg('entry.hero', im);
    }
    h.appendChild(u.el('div', { class: 'mys-r-hero-scrim' }));
    return h;
  }

  function build() {
    var u = MYS.ui;
    var solo = u.el('button', { class: 'mys-r-big', type: 'button', 'data-k': 'solo', onclick: function () { E.startSolo({}); } }, [
      u.el('b', { text: t('r.entry.solo') }), u.el('span', { text: t('r.entry.soloSub') })]);
    var group = u.el('button', { class: 'mys-r-big pri', type: 'button', 'data-k': 'group', onclick: function () { if (MYS.room && MYS.room.openHub) MYS.room.openHub(); } }, [
      u.el('b', { text: t('r.entry.group') }), u.el('span', { text: t('r.entry.groupSub') })]);
    var note = u.el('p', { class: 'mys-r-entry-note', 'data-k': 'note', text: '' });
    var wrap = u.el('div', { class: 'mys-r-entry mys-r-has-hero', role: 'dialog', 'aria-label': t('title.game') }, [
      u.el('div', { class: 'mys-r-entry-in' }, [
        u.el('div', { class: 'mys-r-series', text: t('title.series') }),
        u.el('h1', { class: 'mys-r-title', text: t('title.game') }),
        u.el('p', { class: 'mys-r-tag', text: t('r.entry.tag') }),
        u.el('div', { class: 'mys-r-btns' }, [group, solo]),
        note,
        u.el('p', { class: 'mys-r-free', text: t('r.entry.free') })
      ])
    ]);
    wrap._solo = solo; wrap._group = group; wrap._note = note;
    if (MYS.dev && MYS.dev.reg) { MYS.dev.reg('entry.solo', solo); MYS.dev.reg('entry.group', group); }
    return wrap;
  }
  function paint() {
    if (!el) return;
    var code = linkCode(), room = MYS.room && MYS.room.ready && MYS.room.ready();
    joining = !!code && !(MYS.room && MYS.room.active());
    el._note.textContent = joining ? t('r.entry.joining', { code: code.toUpperCase() }) : (room === false ? t('r.entry.waitLoad') : '');
    el._group.disabled = joining; el._solo.disabled = joining;
  }

  E.show = function () {
    if (MYS.room && MYS.room.active && MYS.room.active()) return false;
    var L = layer(); if (!L) return false;
    if (!el) el = build();
    if (!hero) hero = buildHero();
    if (!el.parentNode) L.appendChild(el);
    if (hero.parentNode !== L || hero.nextSibling !== el) L.insertBefore(hero, el);
    hero.hidden = false; el.hidden = false; shown = true; paint();
    return true;
  };
  E.hide = function () { if (el) { el.hidden = true; } if (hero) hero.hidden = true; shown = false; };
  E.shown = function () { return shown; };

  /* 혼자 하기. practice: 연습 사건(시드 0)으로 */
  E.startSolo = function (opts) {
    opts = opts || {};
    if (MYS.room && MYS.room.active && MYS.room.active()) return false;     // 방 안에서는 솔로를 열지 않는다
    E.hide();
    try { MYS.clock.useRoom(null); } catch (e) {}
    return MYS.round.begin({ mode: 'solo', practice: !!opts.practice, seed: opts.seed });
  };

  MYS.bus.on('phase', function (p) {
    if (!p) return;
    if (p.phase === 'entry' && p.meta && p.meta.reset && p.meta.to === 'entry') E.show();
    else if (p.phase !== 'entry' && p.phase !== 'lobby') E.hide();
  });
  MYS.bus.on('room:ready', paint);
  MYS.bus.on('lang', function () { if (el) { el.remove(); el = null; if (hero) { hero.remove(); hero = null; } if (shown) E.show(); } });
  MYS.mods.add('room.entry');
})();
