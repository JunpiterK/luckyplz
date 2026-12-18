/* 그룹 미스터리 — shell: 결과(S8). 점수 내역·별, '왜 그런가' 두 줄(맞든 틀리든) + 작은 그림 둘 + [공개 다시 보기], 방이면 순위와 벌칙 패널(누가 내는가·방장의 내기 문구·[이름 복사][룰렛 열기]).
   결과는 솔로면 MYS.state.result, 방이면 'result' 이벤트·MYS.room.board(). 방은 순위가 늦을 수 있어 '모으는 중' 표시가 먼저 뜬다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Sh = MYS.shell = MYS.shell || {};
  var S = MYS.state, el = MYS.ui.el, U = null;
  function t(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }

  var root = null, shown = false, res = null;
  var PARTS = ['who', 'A', 'B', 'where', 'how', 'speed', 'hint'];

  function myPid() { return MYS.room && MYS.room.pid ? MYS.room.pid() : null; }
  function resolve() {
    var r = res || S.result || (MYS.room && MYS.room.board && MYS.room.board()) || null;
    return r;
  }
  function mine(r) {
    if (!r) return null;
    if (r.score) return r.score;
    var me = myPid(), row = null;
    (r.rows || []).forEach(function (x) { if (x.pid === me) row = x; });
    return row ? { correct: row.correct, abstain: row.abstain, lost: row.lost, total: row.total, parts: row.parts || {}, stars: row.stars, rank: row.rank, forfeit: row.forfeit } : null;
  }
  function stars(n, size) {
    var w = el('div', { class: 'mys-s-stars', role: 'img', 'aria-label': n + '/3' });
    for (var i = 0; i < 3; i++) { var s = U.svg('star', size || 40); if (i < n) s.classList.add('on'); w.appendChild(s); }
    return w;
  }
  /* 이름 + 방을 나갔으면 짧은 꼬리표(나감). 이름이 비면 물음표 — 빈 이름·id 는 보이지 않는다 */
  function who(x) { return (x.name || '?') + (x.left ? ' ' + t('r.res.left') : ''); }
  function sgn(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); }

  function render() {
    if (!root) return;
    var r = resolve(), sc = mine(r), cs = C(), room = S.mode === 'room';
    var box = root.querySelector('.mys-s-resb'); box.textContent = '';
    var culprit = (r && r.culprit) || (S.round && S.round.c);
    /* 범인 한 줄 */
    if (culprit) box.appendChild(el('div', { class: 'mys-s-cul' }, [U.face(culprit, 56, true), el('b', { text: t('rv.r1', { name: t('name.' + culprit) }) })]));
    if (!sc && room) { box.appendChild(el('p', { class: 'mys-s-wait', role: 'status', text: t('s.res.wait') })); finish(box); return; }
    sc = sc || { correct: false, abstain: true, total: 0, parts: {}, stars: 0 };
    /* 내 점수 */
    var card = el('div', { class: 'mys-s-score' + (sc.correct ? ' ok' : '') });
    card.appendChild(stars(sc.stars || 0, 40));
    card.appendChild(el('div', { class: 'tot' }, [el('b', { text: String(sc.total || 0) }), el('span', { text: t('s.res.pts') })]));
    if (S.practice) card.appendChild(el('p', { class: 'pr', text: t('s.res.practice') }));
    if (sc.correct) {
      var ul = el('ul', { class: 'mys-s-parts' });
      PARTS.forEach(function (k) {
        var v = (sc.parts && sc.parts[k]) || 0;
        if (!v && (k === 'hint' || k === 'speed')) return;
        ul.appendChild(el('li', { class: v ? 'on' : '' }, [el('span', { text: t('s.res.p.' + k) }), el('b', { text: v ? sgn(v) : '·' })]));
      });
      card.appendChild(ul);
    } else card.appendChild(el('p', { class: 'wr', text: sc.lost ? t('r.res.lost') : sc.abstain ? t('s.res.abstain') : t('s.res.wrong') }));
    box.appendChild(card);
    var why = whyBlock(culprit); if (why) box.appendChild(why);
    /* 순위 + 벌칙(방) */
    if (room && r && r.rows) {
      var me = myPid();
      box.appendChild(el('h3', { class: 'mys-s-h3', text: t('s.res.rank') }));
      var ol = el('ol', { class: 'mys-s-rank' });
      r.rows.forEach(function (x) {
        ol.appendChild(el('li', { class: (x.pid === me ? 'me ' : '') + (x.forfeit ? 'fo' : '') + (x.correct ? ' ok' : '') }, [
          el('b', { class: 'rk', text: String(x.rank) }), el('span', { class: 'nm', text: who(x) + (x.pid === me ? ' · ' + t('s.res.me') : '') }),
          el('span', { class: 'st', text: x.lost ? '?' : x.abstain ? '–' : '★'.repeat(x.stars || 0) || '·' }), el('em', { text: String(x.total || 0) })]));
      });
      box.appendChild(ol);
      if (r.rows.some(function (x) { return x.tie; })) box.appendChild(el('p', { class: 'mys-s-note', text: t('s.res.tie') }));
      box.appendChild(forfeitPanel(r));
    }
    finish(box);
  }

  /* ───── 왜 그런가(S1): 맞은 사람도 틀린 사람도 같은 두 줄.
     ① 그림자 머리가 가로대 위/아래 → 체격 ② 범인이 말한 자리에서는 말한 대상이 가려진다.
     그림은 내가 찍은 사진이 있으면 그것을, 없으면 그 장면을 그려서 보인다(Sh.u.pic — 크기·좌표는 데이터에서). 긴 글은 쓰지 않는다. ───── */
  function myPhoto(pred) { var r = null; (S.photos || []).forEach(function (p) { if (!r && pred(p) && p.thumb) r = p; }); return r; }
  function picFig(own, draw, tag, reg) {
    var fig = el('figure', { class: 'mys-s-whyf' });
    if (own) fig.appendChild(U.thumbEl(own, 'why'));
    else { var cv = el('canvas', { class: 'mys-s-whyc', width: 1, height: 1 }); draw(cv); fig.appendChild(cv); }
    fig.appendChild(el('figcaption', { text: tag + (own ? ' · ' + t('s.res.why.mine') : '') }));
    if (reg) MYS.dev.reg(reg, fig);
    return fig;
  }
  function whyBlock(culprit) {
    var rd = S.round; if (!rd || !culprit || culprit !== rd.c) return null;
    var c = rd.c, sid = rd.slotOf[c], bin = rd.bin[c];
    var pics = el('div', { class: 'mys-s-whyp' }, [
      picFig(myPhoto(function (p) { return p.kind === 'toby'; }), function (cv) { U.pic.shadow(cv, rd, rd.K); }, t('s.rv.shadow'), 'res.why.shadow'),
      picFig(myPhoto(function (p) { return p.kind === 'sight' && p.slot === sid && p.bin === bin; }), function (cv) { U.pic.sight(cv, rd, sid, bin); }, t('name.' + c), 'res.why.sight')
    ]);
    var vars = { name: t('name.' + c), name_topic: t('name.' + c + '.topic'), place: t('place.' + sid), tgt: t('tgt.' + sid), tgt_obj: t('tgt.' + sid + '.obj') };
    var w = el('section', { class: 'mys-s-why' }, [
      el('h3', { class: 'mys-s-h3', text: t('s.res.why') }), pics,
      el('p', { class: 'l1', text: t('s.res.why.k.' + rd.K) }),
      el('p', { class: 'l2', text: t('s.res.why.blk', vars) })
    ]);
    /* 다시 보기는 지목 화면을 거친 판에서만(공개를 본 적이 있는 판) */
    var rp = el('button', { type: 'button', class: 'mys-c-btn ghost mys-s-replay', text: t('s.res.replay') });
    rp.addEventListener('click', function () { if (Sh.reveal && Sh.reveal.replay) Sh.reveal.replay(); });
    MYS.dev.reg('res.replay', rp);
    w.appendChild(rp);
    return w;
  }

  function forfeitPanel(r) {
    var fo = r.forfeit || { ids: [], reason: 'none' };
    var pay = (r.rows || []).filter(function (x) { return x.forfeit; });
    var names = pay.map(function (x) { return x.name || '?'; });
    var p = el('section', { class: 'mys-s-fo' }, [el('h3', { class: 'mys-s-h3', text: t('s.res.forfeit') })]);
    if (fo.reason === 'allWrong') p.appendChild(el('p', { class: 'esc', text: t('res.escaped') }));
    else if (!names.length) p.appendChild(el('p', { class: 'esc', text: t('s.res.none') }));
    else {
      var chips = el('div', { class: 'pay' }); pay.forEach(function (x) { chips.appendChild(el('span', { class: 'who', text: who(x) })); });
      p.appendChild(chips);
      var anyAb = (r.rows || []).some(function (x) { return x.abstain; });     // 기권을 오답으로 안 세는 방(방장이 끈 경우)에서만 생긴다 — '전원 정답' 이라 말하면 거짓
      var onlyAb = pay.every(function (x) { return x.abstain || x.lost; });      // 낸 사람 중에는 걸린 사람이 없다 — '오답자 중' 이라 말하면 거짓
      p.appendChild(el('p', { class: 'why', text: t(fo.reason === 'allRight' ? (anyAb ? 'r.res.allRightAb' : 's.res.allRight') : onlyAb ? 'r.res.abPay' : 's.res.normal') }));
      var bet = r.bet || '';      // 이 판을 치른 내기(결과에 박제) — 방장이 나중에 바꾼 값(다음 판부터)이 아니다
      if (bet) p.appendChild(el('p', { class: 'bet' }, [el('em', { text: t('s.res.bet') }), el('span', { text: bet })]));
    }
    var host = MYS.room && MYS.room.isHost && MYS.room.isHost();
    if (host && S.mode === 'room') {          // 2판째부터 방장이 내기를 바꿀 자리 — 조용한 글자 단추 하나
      var eb = el('button', { type: 'button', class: 'mys-s-betedit', text: t('r.set.open') });
      eb.addEventListener('click', openBetSheet); MYS.dev.reg('res.betedit', eb); p.appendChild(eb);
    }
    var row = el('div', { class: 'btns' });
    var bc = el('button', { type: 'button', class: 'mys-c-btn', text: t('s.res.copy') }); bc.disabled = !names.length;
    bc.addEventListener('click', function () { if (MYS.room && MYS.room.copyNames) MYS.room.copyNames(); Sh.toast('s.res.copied'); });
    var br = el('button', { type: 'button', class: 'mys-c-btn', text: t('s.res.roulette') }); br.disabled = !names.length;
    br.addEventListener('click', function () { if (MYS.room && MYS.room.openRoulette) MYS.room.openRoulette(); });
    MYS.dev.reg('res.copy', bc); MYS.dev.reg('res.roulette', br);
    row.appendChild(bc); row.appendChild(br); p.appendChild(row);
    return p;
  }

  /* 내기 바꾸기 시트(방장) — 대기실과 같은 입력 셋. 다음 판부터 적용되고 방 전체에 방송된다 */
  var sheet = null;
  function closeBetSheet() { if (sheet) { var b = sheet.querySelector('.mys-r-bet'); if (b) b.blur(); sheet.remove(); sheet = null; } }
  function openBetSheet() {
    if (sheet || !MYS.room || !MYS.room.lobby || !MYS.room.lobby.form) return;
    var set = el('div', { class: 'mys-r-set', 'data-k': 'set' });
    MYS.room.lobby.form(set);
    var done = el('button', { type: 'button', class: 'mys-c-btn lamp', text: t('r.set.done') });
    done.addEventListener('click', closeBetSheet);
    var back = el('div', { class: 'mys-s-betback' });
    back.addEventListener('click', closeBetSheet);
    sheet = el('div', { class: 'mys-s-betsheet mys-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('r.set.title') }, [back,
      el('div', { class: 'mys-s-betin' }, [el('h3', { class: 'mys-s-h3', text: t('r.set.title') }), set, done])]);
    MYS.ui.layer('fx').appendChild(sheet);
    MYS.dev.reg('res.betdone', done);
    var inp = set.querySelector('.mys-r-bet'); MYS.dev.reg('res.bet.input', inp);
    MYS.dev.reg('res.bet.np', set.querySelector('[data-k=np]')); MYS.dev.reg('res.bet.ab', set.querySelector('[data-k=ab]'));
  }
  function finish(box) {
    var room = S.mode === 'room', host = room && MYS.room && MYS.room.isHost && MYS.room.isHost();
    var foot = root.querySelector('.mys-s-resf'); foot.textContent = '';
    var sc = mine(resolve());
    var sh = el('button', { type: 'button', class: 'mys-c-btn', text: t('s.res.share') });
    sh.addEventListener('click', function () {
      var s = sc || { stars: 0, total: 0 };
      var txt = t('s.res.shareText', { stars: '★'.repeat(s.stars || 0) + '☆'.repeat(3 - (s.stars || 0)), score: s.total || 0 }) + ' ' + location.origin + '/games/mystery/';
      try { if (navigator.share) { navigator.share({ text: txt }).catch(function () {}); return; } } catch (e) {}
      try { navigator.clipboard.writeText(txt).then(function () { Sh.toast('s.res.shared'); }); } catch (e) { Sh.toast('s.res.shared'); }
    });
    var ex = el('button', { type: 'button', class: 'mys-c-btn', text: t('s.res.exit') });
    ex.addEventListener('click', function () { leave(false); });
    var again = null;
    if (!room || host) { again = el('button', { type: 'button', class: 'mys-c-btn lamp', text: t('s.res.again') }); again.addEventListener('click', function () { leave(true); }); MYS.dev.reg('res.again', again); }
    else foot.appendChild(el('p', { class: 'mys-s-note', text: t('s.res.hostNext') }));
    if (again) foot.appendChild(again);
    foot.appendChild(sh); foot.appendChild(ex);
    MYS.dev.reg('res.exit', ex); MYS.dev.reg('res.share', sh);
  }

  function leave(again) {
    var room = S.mode === 'room';
    hide();
    MYS.round.reset({ to: room ? 'lobby' : 'entry' });
    if (!room) {
      if (again && MYS.entry && MYS.entry.startSolo) MYS.entry.startSolo({});
      else if (MYS.entry && MYS.entry.show) MYS.entry.show();
    } else if (again && MYS.room && MYS.room.hostStart) MYS.room.hostStart({});
  }

  function remember() {
    /* 첫 판 표식: 온보딩·눈 미리 선택·고리는 한 번만. 연습 판도 '해 본 조합' 표식을 남겨 다음 솔로는 안 해 본 조합으로 간다 */
    MYS.store.set('lp_mys_done', true);
    if (S.mode === 'solo' && S.practice && MYS.rules.seenAdd) MYS.store.set('lp_mys_seen', MYS.rules.seenAdd(MYS.store.get('lp_mys_seen', []), S.round, true));
  }

  function show(result) {
    if (result) res = result;
    if (!shown) {
      shown = true;
      root = el('div', { class: 'mys-s-res mys-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('s.res.title') }, [
        el('h2', { class: 'mys-s-acct', text: t('s.res.title') }), el('div', { class: 'mys-s-resb' }), el('div', { class: 'mys-s-resf' })]);
      MYS.ui.layer('fx').appendChild(root);
      remember();
    }
    render();
    var sc = mine(resolve());
    if (sc && sc.correct && Sh.sound) Sh.sound.play('bell');
    if (Sh.focusIfLost) Sh.focusIfLost();
  }
  function hide() { closeBetSheet(); shown = false; res = null; if (root) { root.remove(); root = null; } }

  Sh.result = { show: show, hide: hide, isShown: function () { return shown; } };

  function wire() {
    U = Sh.u;
    MYS.bus.on('result', function (p) { res = p && p.result || res; if (shown) render(); });
    MYS.bus.on('phase', function (p) {
      if (p.phase === 'result') show(null);
      else if (shown) hide();
    });
    MYS.bus.on('lang', function () { if (shown) render(); });
    MYS.bus.on('round:ready', function () { res = null; });
    if (S.phase === 'result') show(null);
  }
  (Sh._inits = Sh._inits || []).push(wire);
  MYS.mods.add('shell.result');
})();
