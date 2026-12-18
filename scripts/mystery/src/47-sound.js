/* 그룹 미스터리 — shell: 합성 효과음 9개 (오디오 파일 없음). DESIGN §4.2.
   name: rain clock bell shutter whoosh glass paper ice stamp. 방 모드 기본 음소거(12대가 한 식탁에서 동시에 울리지 않게), 솔로는 켬.
   사이트 자리 비움 가드(LpAway)는 AudioNode.connect 를 가로채 destination 앞에 게이트를 단다 — 여기서는 평범하게 destination 에 연결하면 된다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Sh = MYS.shell = MYS.shell || {};
  var S = MYS.state;
  var ctx = null, master = null, noiseBuf = null, loops = {}, lastAt = {};
  var PREF = 'lp_mys_mute';

  function AC() { return window.AudioContext || window.webkitAudioContext; }
  function muted() {
    var p = MYS.store.get(PREF, null);
    if (p === 0 || p === 1) return p === 1;
    return S.mode === 'room';
  }
  function ensure() {
    if (muted()) return null;
    var A = AC(); if (!A) return null;
    if (!ctx) {
      try { ctx = new A(); } catch (e) { return null; }
      master = ctx.createGain(); master.gain.value = 0.45; master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    return ctx;
  }
  function noise() {
    if (noiseBuf) return noiseBuf;
    var n = ctx.sampleRate * 1.2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), seed = 1234567;
    for (var i = 0; i < n; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = (seed / 4294967296) * 2 - 1; }
    return (noiseBuf = b);
  }
  function env(g, t0, a, peak, dec) {
    g.gain.cancelScheduledValues(t0); g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec);
  }
  function tone(f0, f1, t0, dur, peak, type, dest) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    env(g, t0, 0.004, peak, dur);
    o.connect(g); g.connect(dest || master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function burst(t0, dur, peak, type, f, q, f1, dest) {
    var s = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise(); flt.type = type; flt.frequency.setValueAtTime(f, t0); flt.Q.value = q || 1;
    if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    env(g, t0, Math.min(0.01, dur / 3), peak, dur);
    s.connect(flt); flt.connect(g); g.connect(dest || master); s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.05);
  }

  /* 팔레트(2026-12-18 S4): 셔터 · 종이 넘김 · 시계 종(방 카운트다운) · 공개의 부드러운 종 — 넷뿐. 빗소리 반복·휙·유리·얼음·도장은 뺐다(시끄럽고 겹친다). 모르는 이름은 무시. */
  var CUE = {
    clock: function (t0) { burst(t0, 0.035, 0.35, 'bandpass', 2400, 3); burst(t0 + 0.46, 0.04, 0.26, 'bandpass', 1700, 3); },
    bell: function (t0) { [[660, .3, 1.4], [1819, .1, .9]].forEach(function (p) { tone(p[0], 0, t0, p[2], p[1], 'sine'); }); },
    shutter: function (t0) { burst(t0, 0.03, 0.4, 'highpass', 1800, 1); burst(t0 + 0.06, 0.05, 0.28, 'bandpass', 900, 2); },
    paper: function (t0) { burst(t0, 0.09, 0.28, 'bandpass', 3200, 0.9); burst(t0 + 0.07, 0.11, 0.2, 'bandpass', 2600, 0.9); }
  };
  var ALIAS = { glass: 'paper', ice: 'paper', whoosh: null, stamp: null, rain: null };

  function rainOn() {}
  function rainOff() {}

  function play(name) {
    if (ALIAS.hasOwnProperty(name)) name = ALIAS[name];
    var f = name && CUE[name]; if (!f || muted()) return;
    var now = Date.now(); if (lastAt[name] && now - lastAt[name] < 60) return; lastAt[name] = now;
    if (!ensure()) return;
    try { f(ctx.currentTime + 0.005); } catch (e) { MYS.dev.err('sound:' + name, e); }
  }
  function mute(b) {
    MYS.store.set(PREF, b ? 1 : 0);
    if (!b && S.phase === 'investigate') ensure();
    MYS.bus.emit('sound:muted', { muted: !!b });
  }

  Sh.sound = { play: play, mute: mute, muted: muted, stop: function (n) { if (n === 'rain') rainOff(); },
    /* 사이트 자리 비움(소리 잠금)에서 되돌아올 때 */
    pauseLoops: rainOff, resumeLoops: function () { if (S.phase === 'investigate') rainOn(); } };

  /* 이벤트 → 소리 */
  function wire() {
    var B = MYS.bus;
    B.on('sound', function (p) { if (p && p.name) play(p.name); });
    B.on('photo:added', function () { play('shutter'); MYS.ui.vib(22); });
    B.on('card:added', function (p) {
      var id = p && p.card && p.card.id || '';
      play('paper');
    });
    B.on('phase', function (p) {
      if (p.phase === 'investigate' && !muted() && !(p.meta && p.meta.resumed)) ensure();
    });
    /* 첫 손가락 닿음에서 오디오를 깨운다(브라우저 자동재생 정책) */
    var unlock = function () { if (!muted() && ctx == null) ensure(); else if (ctx && ctx.state === 'suspended') ensure(); };
    document.addEventListener('pointerdown', unlock, true);
    document.addEventListener('keydown', unlock, true);
    /* 혼자 하는 판만 사이트 공용 자리 비움 일시정지에 등록: 소리 루프를 멈추고, 떠난 시간은 개인 기록에서 뺀다 */
    var awayAt = 0;
    var awayEntry = {
      isActive: function () { return S.mode === 'solo' && (S.phase === 'investigate' || S.phase === 'accuse') && !S.submitted; },
      pause: function () { awayAt = MYS.clock.now(); rainOff(); },
      resume: function () { if (awayAt) { var away = MYS.clock.now() - awayAt; MYS.state.set('t0', S.t0 + away); if (S.hints && S.hints.lastProgressAt) MYS.state.set('hints.lastProgressAt', S.hints.lastProgressAt + away); awayAt = 0; } if (S.phase === 'investigate') rainOn(); },
      quit: function () { MYS.round.reset({ to: 'entry' }); if (MYS.entry && MYS.entry.show) MYS.entry.show(); }
    };
    (window.LpAutoPauseQ = window.LpAutoPauseQ || []).push(awayEntry);
    if (MYS.dev && MYS.dev.on) MYS.dev.away = awayEntry;   /* 시험용: 자리 비움 항목을 직접 부른다 */
  }
  (Sh._inits = Sh._inits || []).push(wire);
  MYS.mods.add('shell.sound');
})();
