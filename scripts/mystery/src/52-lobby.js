/* 그룹 미스터리 — room: 대기실 보조(룰 아이콘 3개·6초 시연·내기 설정·P1 선적재)와 늦참 대기 화면 (ENGINE.md §6 room.lobby).
   대기실 본체는 사이트 공용 UI(lpRoomsUI)가 그린다. 여기는 그 안에 한 칸(.mys-r-lobbybox)을 끼우고,
   판이 도는 중에 들어온 사람(참가자 명단에 없음)에게 '다음 판을 기다려요' 화면을 보여 준다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Rm = MYS.room = MYS.room || {};
  var box = null, wait = null, boundRoom = null, offs = [], demoOn = false;

  function t(k, v) { return MYS.i18n.t(k, v); }
  function u() { return MYS.ui; }
  function fmt(ms) { var s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }

  /* ── 대기실 칸: 룰 3줄 + 6초 시연 + (방장) 내기·옵션 ── */
  function buildBox() {
    var el = u().el, e = el('div', { class: 'mys-r-lobbybox' });
    var icons = el('div', { class: 'mys-r-rules' }, ['r1', 'r2', 'r3'].map(function (k, i) {
      return el('div', { class: 'mys-r-rule' }, [el('i', { text: ['🔍', '☝', '🎞'][i], 'aria-hidden': 'true' }), el('span', { text: t('r.lobby.' + k) })]);
    }));
    var demo = el('div', { class: 'mys-r-demo', 'data-k': 'demo' });
    /* 시연·안내 글은 접는다 — 큰 화면에서만 펼쳐 둔다. 세로 폰에서 명단과 [시작] 을 밀어내지 않게(2026-12-18 G1) */
    var how = el('details', { class: 'mys-r-how', 'data-k': 'how' }, [el('summary', { text: t('r.lobby.demo') }), demo, el('p', { class: 'mys-r-fresh', text: t('r.lobby.fresh') })]);
    if (window.innerHeight >= 880) how.open = true;
    e.appendChild(icons); e.appendChild(how);
    var set = el('div', { class: 'mys-r-set', 'data-k': 'set' });
    e.appendChild(set);
    e._demo = demo; e._set = set;
    return e;
  }
  /* 대기실 설정 칸. 방 상태가 바뀔 때마다 불리지만 값이 같으면 건드리지 않고, 값만 바뀌면 입력을 그 자리에서 고친다(통째로 다시 그리면 키보드 초점이 사라진다) */
  function paintSet() {
    if (!box) return;
    var el = u().el, set = box._set, S = Rm.settings ? Rm.settings() : {}, host = Rm.isHost();
    var mode = host ? 'h' : 'g', sig = JSON.stringify([mode, S.bet, !!S.noPenaltyIfAllRight, !!S.includeAbstain]);
    if (set._mode === mode && set._sig === sig) return;
    if (set._mode === mode && host && set.firstChild) {
      var inp = set.querySelector('[data-k=bet]'), np = set.querySelector('[data-k=np]'), ab = set.querySelector('[data-k=ab]');
      if (!set._busy && inp && inp.value !== (S.bet || '')) inp.value = S.bet || '';
      if (np) np.checked = !!S.noPenaltyIfAllRight;
      if (ab) ab.checked = !!S.includeAbstain;
      set._sig = sig; return;
    }
    if (set._busy) return;
    set.innerHTML = ''; set._mode = mode; set._sig = sig;
    if (!host) {
      if (S.bet) set.appendChild(el('p', { class: 'mys-r-betis', text: t('r.lobby.betIs', { bet: S.bet }) }));
      if (S.includeAbstain) set.appendChild(el('p', { class: 'mys-r-abis', text: t('r.lobby.abIs') }));      // 손님도 규칙을 안다: 안 고르면 오답
      return;
    }
    form(set, S, function (busy) { set._busy = busy; });
  }
  /* 내기 입력 + 토글 둘 — 대기실과 결과 화면의 '내기 바꾸기' 시트가 같이 쓴다. 바꾼 값은 Rm.setSettings 로 방 전체에 방송된다 */
  function form(into, S, onBusy) {
    var el = u().el;
    var inp = el('input', { class: 'mys-r-bet', type: 'text', maxlength: '20', placeholder: t('r.lobby.bet'), 'aria-label': t('r.lobby.bet'), value: S.bet || '', 'data-k': 'bet' });
    inp.value = S.bet || '';
    var last = inp.value;
    function push() { if (inp.value === last) return; last = inp.value; Rm.setSettings({ bet: inp.value }); }
    inp.addEventListener('focus', function () { if (onBusy) onBusy(true); });
    inp.addEventListener('blur', function () { if (onBusy) onBusy(false); push(); });
    inp.addEventListener('change', push);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { push(); inp.blur(); } });
    function chk(label, on, key, k) {
      var c = el('input', { type: 'checkbox', 'data-k': k }); c.checked = !!on;
      c.addEventListener('change', function () { var o = {}; o[key] = c.checked; Rm.setSettings(o); });
      return el('label', { class: 'mys-r-chk' }, [c, el('span', { text: label })]);
    }
    into.appendChild(inp);
    into.appendChild(chk(t('r.lobby.np'), S.noPenaltyIfAllRight, 'noPenaltyIfAllRight', 'np'));
    into.appendChild(chk(t('r.lobby.ab'), S.includeAbstain, 'includeAbstain', 'ab'));
    return inp;
  }
  function mount() {
    var lb = document.querySelector('.lpr-lobby .lpr-lb') || document.querySelector('.lpr-lobby');
    if (!lb) return false;
    if (!box) box = buildBox();
    if (box.parentNode !== lb) lb.insertBefore(box, lb.firstChild);
    paintSet();
    try { if (!demoOn && MYS.shell && MYS.shell.onboard && MYS.shell.onboard.demo) { MYS.shell.onboard.demo.start(box._demo); demoOn = true; } } catch (e) { MYS.dev.err('lobby.demo', e); }
    try { MYS.assets.phase('P1'); } catch (e) {}      // 대기실에서 미리 받아 둔다 — 카운트다운 3초 뒤 바로 시작
    return true;
  }
  function unmount() {
    try { if (demoOn && MYS.shell && MYS.shell.onboard) MYS.shell.onboard.demo.stop(); } catch (e) {}
    demoOn = false;
    if (box && box.parentNode) box.parentNode.removeChild(box);
  }

  /* ── 늦참 대기 화면 ── */
  /* 대기 화면이 떠 있는 동안: 오른쪽 위에 방 알약이 뜨므로 사이트 메신저 말풍선을 감춘다(같은 자리라 알약의 인원 표시를 덮는다 — 50-room.css) */
  function waitCls(on) { try { document.documentElement.classList.toggle('mys-waitroom', !!on); } catch (e) {} }
  function paintWait(info) {
    var L = u().layer('sheet'); if (!L) return;
    if (!info || !info.on) { if (wait) wait.hidden = true; waitCls(false); return; }
    var el = u().el;
    if (!wait) {
      var solo = el('button', { class: 'mys-r-big', type: 'button', 'data-k': 'waitsolo', onclick: function () {
        var R = Rm.room && Rm.room(); /* 방은 그대로 두고 연습 사건을 혼자 본다 */
        wait.hidden = true; waitCls(false); MYS.clock.useRoom(null); if (Rm.soloAway) Rm.soloAway(true);
        MYS.round.begin({ mode: 'solo', practice: true });
      } }, [el('b', { text: t('r.wait.solo') })]);
      wait = el('div', { class: 'mys-r-wait', role: 'status' }, [el('div', { class: 'mys-r-wait-in' }, [
        el('h2', { 'data-k': 'wt', text: t('r.wait.title') }), el('p', { 'data-k': 'ws', text: t('r.wait.sub') }),
        el('p', { class: 'mys-r-count', 'data-k': 'wc' }), el('p', { class: 'mys-r-count', 'data-k': 'wl' }),
        el('ol', { class: 'mys-r-rank', 'data-k': 'wr' }), solo])]);
      L.appendChild(wait);
    }
    wait.hidden = false; waitCls(true);
    var q = function (k) { return wait.querySelector('[data-k=' + k + ']'); };
    q('wc').textContent = t('r.wait.sent', { n: info.n, m: info.m });
    q('wl').textContent = info.reveal ? t('r.wait.done') : (info.left > 0 ? t('r.wait.left', { t: fmt(info.left) }) : t('r.wait.reveal'));
    var ol = q('wr'); ol.innerHTML = '';
    (info.rows || []).slice(0, 12).forEach(function (r) {
      ol.appendChild(el('li', { text: (r.name || '?') + (r.left ? ' ' + t('r.res.left') : '') + ' · ' + r.total + (r.forfeit ? ' · ' + (info.bet || '✗') : '') }));
    });
  }

  Rm.lobby = {
    show: function () { return mount(); },
    hide: function () { unmount(); },
    wait: paintWait,
    form: function (into) { return form(into, Rm.settings ? Rm.settings() : {}); },
    onBind: function (room) {
      boundRoom = room;
      var UI = window.LpRoomsUI;
      if (UI && UI.on) offs.push(UI.on('lobby', function () { setTimeout(mount, 0); }));
      offs.push(room.on('state', function () { if (box && box.parentNode) paintSet(); else if (room.state() && room.state().phase === 'lobby') mount(); }));
      offs.push(room.on('phase', function (ph) { if (ph !== 'lobby') unmount(); }));
      setTimeout(function () { if (room.state() && room.state().phase === 'lobby') mount(); }, 0);
    },
    onUnbind: function () { offs.forEach(function (f) { try { f(); } catch (e) {} }); offs = []; boundRoom = null; unmount(); paintWait(null); }
  };
  MYS.bus.on('room:wait', paintWait);
  MYS.bus.on('lang', function () { if (box && box._set) { box._set._sig = ''; box._set._mode = ''; box._set._busy = false; paintSet(); } });      // 낱말이 바뀌었으니 한 번 다시 그린다
  MYS.mods.add('room.lobby');
})();
