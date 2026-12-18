/* 그룹 미스터리 — core: 라운드 상태기계·tick (ENGINE.md §4). 단계를 바꾸는 곳은 MYS.round.go() 하나. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var S = MYS.state;
  var PHASES = ['entry', 'lobby', 'countdown', 'investigate', 'accuse', 'reveal', 'result'];
  var LEGAL = {
    entry: ['lobby', 'investigate'],
    lobby: ['countdown', 'entry'],
    countdown: ['investigate', 'lobby', 'entry'],
    investigate: ['accuse', 'entry'],
    accuse: ['investigate', 'reveal', 'entry'],
    reveal: ['result', 'entry'],
    result: ['entry', 'lobby']
  };
  var timer = 0, p2Started = false, p1Promise = null, loadingEl = null;

  function html() { return document.documentElement; }
  function urlSeed() { var m = /[?&]seed=(\d+)(&|$)/.exec(location.search); return m ? (+m[1]) >>> 0 : null; }

  /* 첫 화면(P0)이 아직이면 로더 덮개. P1(토비 묶음·클로즈업·정지)은 막지 않고 뒤에서 받는다 — 먼저 닿는 그림은 파노 덮개("그림을 받는 중")가 맡고,
     방은 시계가 계속 흐르니 덮개 뒤에서 시간을 잃지 않게 한다(2026-12-18 통합) */
  function showLoading(on) {
    if (on && !loadingEl) {
      var bar = MYS.ui.el('div', { class: 'mys-c-bar' }, [MYS.ui.el('i')]);
      loadingEl = MYS.ui.el('div', { class: 'mys-c-boot', role: 'status', 'aria-live': 'polite' },
        [MYS.ui.el('div', null, [MYS.ui.el('div', { class: 'mys-c-boot-s', text: MYS.i18n.t('c.loading') }), bar])]);
      MYS.ui.layer('boot').appendChild(loadingEl);
    } else if (!on && loadingEl) { loadingEl.remove(); loadingEl = null; }
  }
  MYS.bus.on('assets:progress', function (p) {
    if (loadingEl && p.phase === 'P0') { var i = loadingEl.querySelector('.mys-c-bar>i'); if (i) i.style.width = Math.round(100 * p.done / p.total) + '%'; }
  });

  function go(phase, meta) {
    if (PHASES.indexOf(phase) < 0) return false;
    var prev = S.phase;
    if (prev === phase) return true;
    if (!(meta && meta.jump) && (LEGAL[prev] || []).indexOf(phase) < 0) { MYS.dev.log('illegal phase', prev, '->', phase); return false; }
    S.phase = phase;
    var playing = phase === 'countdown' || phase === 'investigate' || phase === 'accuse' || phase === 'reveal';
    html().classList.toggle('mys-playing', playing);
    /* 판이 도는 동안(결과 포함)은 사이트 공통 떠 있는 단추(전체화면·도움말·메신저)를 감춘다 — 결과·지목 화면 글자를 가렸다 */
    html().classList.toggle('mys-run', playing || phase === 'result');
    if (phase === 'investigate' && !MYS.assets.ready('r00')) { showLoading(true); MYS.assets.phase('P0').then(function () { showLoading(false); }); }
    if (phase !== 'investigate') showLoading(false);
    /* 3분 전에 지목으로 넘어가는 빠른 판도 공개 그림(P2)을 지목 화면 동안 미리 받는다 */
    if ((phase === 'accuse' || phase === 'reveal') && !p2Started) { p2Started = true; MYS.assets.phase('P2'); }
    MYS.persist.save();
    MYS.bus.emit('phase', { phase: phase, prev: prev, meta: meta || {} });
    return true;
  }

  function tick() {
    var ph = S.phase;
    if (ph !== 'countdown' && ph !== 'investigate' && ph !== 'accuse') return;
    var now = MYS.clock.now();
    if (ph === 'countdown' && now >= S.t0) go('investigate');
    var left = S.dur ? Math.max(0, S.t0 + S.dur - now) : Infinity;
    var el = now - S.t0;
    var T = MYS.data.case.time || {};
    if (!p2Started && S.phase === 'investigate' && el >= (T.p2AtMs || 180000)) { p2Started = true; MYS.assets.phase('P2'); }
    MYS.bus.emit('tick', { now: now, left: left, elapsed: el, phase: S.phase });
    if (S.mode === 'room' && S.dur && left <= 0 && S.phase === 'investigate') { MYS.bus.emit('time:up', {}); go('accuse', { forced: true }); }
  }
  function startTick() { if (!timer) timer = setInterval(tick, 250); }
  function stopTick() { if (timer) { clearInterval(timer); timer = 0; } }

  function begin(o) {
    o = o || {};
    var C = MYS.data.case, mode = o.mode === 'room' ? 'room' : 'solo', seed, practice = false;
    if (mode === 'solo') {
      if (o.seed != null) seed = o.seed >>> 0;
      else if (urlSeed() != null) seed = urlSeed();
      else if (o.practice) { seed = 0; practice = true; }
      else {
        var p = MYS.rules && MYS.rules.pickSolo ? MYS.rules.pickSolo(MYS.store.get('lp_mys_seen', []), Date.now()) : { seed: (Date.now() >>> 0), practice: false };
        seed = p.seed >>> 0; practice = !!p.practice;
      }
    } else seed = (o.seed != null ? o.seed : (urlSeed() || 0)) >>> 0;
    p2Started = false;
    S.reset({
      mode: mode, practice: practice, caseId: C.id, code: o.code || null, phase: 'entry', seed: seed,
      t0: o.t0 != null ? o.t0 : MYS.clock.now(),
      dur: mode === 'room' ? (o.dur != null ? o.dur : C.time.investigateMs) : 0,
      ent: o.ent || null, me: o.me || { pid: null, name: '' }
    });
    S.round = MYS.rules.pickCase(C, seed, { practice: practice });
    p1Promise = MYS.assets.phase('P1');
    MYS.bus.emit('round:ready', { state: S });
    startTick();
    if (mode === 'room') go('countdown', { jump: S.phase === 'entry' });
    else {
      go('investigate', { jump: true });
    }
    return S;
  }

  function reset(o) {
    stopTick(); showLoading(false); p1Promise = null;
    MYS.persist.clear();
    var prev = S.phase;
    S.reset();
    html().classList.remove('mys-playing'); html().classList.remove('mys-run');
    MYS.bus.emit('phase', { phase: 'entry', prev: prev, meta: { reset: true, to: (o && o.to) || 'entry' } });
    startTick();
    if (o && o.to === 'lobby') { S.phase = 'lobby'; MYS.bus.emit('phase', { phase: 'lobby', prev: 'entry', meta: {} }); }
  }

  /* 솔로 제출: 채점 → result → reveal. 방은 room 이 같은 일을 방장에서 한다 */
  function soloSubmit(answer) {
    var C = MYS.data.case, sec = (MYS.clock.now() - S.t0) / 1000;
    var score = MYS.rules && MYS.rules.scoreOf ? MYS.rules.scoreOf(C, S.seed, answer, { s: sec, practice: S.practice }) : { correct: false, total: 0, parts: {}, stars: 0 };
    var result = { score: score, rows: null, forfeit: null, culprit: S.round && S.round.c, round: S.round, mode: 'solo', practice: S.practice };
    S.result = result; S.submitted = true;
    if (!S.practice) {
      var seen = MYS.store.get('lp_mys_seen', []);
      var ck = MYS.rules && MYS.rules.comboKey ? MYS.rules.comboKey(S.round) : String(S.seed);
      if (seen.indexOf(ck) < 0) { seen.push(ck); MYS.store.set('lp_mys_seen', seen); }
    }
    MYS.bus.emit('result', { result: result });
    go('reveal');
    return result;
  }

  /* 새로고침 복원 후: 같은 단계로 돌아온다(영역은 phase meta.resumed 를 본다) */
  function resume() {
    if (!S.round) return false;
    p2Started = false; startTick();
    MYS.assets.phase('P1');
    MYS.bus.emit('round:ready', { state: S, resumed: true });
    var ph = S.phase; S.phase = 'entry';
    return go(ph, { jump: true, resumed: true });
  }

  MYS.round = {
    PHASES: PHASES, go: go, begin: begin, reset: reset, soloSubmit: soloSubmit, resume: resume,
    left: function () { return S.dur ? Math.max(0, S.t0 + S.dur - MYS.clock.now()) : Infinity; },
    elapsed: function () { return MYS.clock.now() - S.t0; },
    urlSeed: urlSeed,
    loading: showLoading
  };
  MYS.mods.add('core.round');
})();
