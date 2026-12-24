/* 10분 사건부 시즌 1 — 6화의 두 정점: ratio(손잡이 하나로 넷이 동시에 맞는다) · pull(내 화면의 시계를 내 손으로 되돌린다).
   도우미 S.turn 은 72-s1-toy-turn.js.

   sfx: gear  = 태엽 톱니 한 칸(작고 짧게, 연속으로 불린다)
   sfx: lock  = 놋쇠 자물쇠가 '딸깍' 풀린다(둘째 인자 0~3 = 조금씩 높아짐)
   sfx: ratio = 셋이 맞은 뒤 '7 : 6' 이 박히는 순간. 깊은 북 + 맑은 화음, 1.5초 여운(시즌 최고의 순간)
   sfx: snap  = 시계가 진짜 시각에 '찰칵' 붙는다(맑은 쇠 소리 + 종 한 점)
   sfx: drop  = '+10:17' 이 툭 떨어져 박히는 묵직한 소리 */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.toy || !S.turn) return;
  var H = S.turn, el = H.el;

  /* ══════════ ratio — 열쇠 하나로 자물쇠 셋 ══════════ */
  var LO = 0.8, HI = 1, GOAL = 6 / 7, TOL = 0.006, NEAR = 0.016;
  var ICON = {
    chicken: '<path d="M8 22c0-7 5-10 10-9 1-5 4-8 8-7-1 1-1 2 0 3 3 1 4 4 3 7l3 2-4 2c-1 7-5 10-11 10s-9-3-9-8z"/><path d="M26 6c-1-3 2-4 3-2M15 33v3M21 33v3"/><circle cx="24" cy="13" r="1.2" class="f"/>',
    steps: '<path d="M12 6c5-1 6 6 4 11-1 3-6 3-7 0C7 12 7 7 12 6zM10 22h6c1 4-1 7-3 7s-4-3-3-7zM27 13c5 1 5 6 3 11-1 3-6 3-7 0-2-5-1-12 4-11zM23 29h6c1 4-1 7-3 7s-4-3-3-7z"/>',
    piano: '<path d="M15 29V9l15-3v20"/><path d="M15 14l15-3"/><ellipse cx="11" cy="29" rx="4.6" ry="3.6" class="f"/><ellipse cx="26" cy="26" rx="4.6" ry="3.6" class="f"/>'
  };
  /* 앞의 둘은 잰 것. 셋째(shut)는 비율이 맞아야 열려서 스스로 채워진다: 내내 들리던 배경음악 — 벽으로 재면 1초에 한 박, 정각의 시계로 재면 1분에 70박.
     별과 금고는 여기 넣지 않는다. 시작 시각을 알아야 나오는 값이고, 별은 은하의 장면·금고는 진짜 자정에 저마다 처음 맞아야 한다 */
  var ROWS = [
    { k: 'chicken', ko: '닭 타이머', en: 'Chicken timer', sec: 14 * 60, wko: '닭', wen: 'Chicken', len: 0.74 },
    { k: 'steps', ko: '정각의 한 바퀴', en: 'Sharp’s round', sec: 700, wko: '600걸음', wen: '600 steps', len: 0.86 },
    { k: 'piano', ko: '피아노 70박', en: 'Piano, 70 beats', sec: 70, wko: '정각 시계', wen: 'Sharp’s watch', len: 1, shut: ['아까보다 바쁜 곡', 'busier than before'] }
  ];
  function minsec(s) { s = Math.round(s); var m = Math.floor(s / 60), r = s % 60; return S.L(m + '분' + (r ? ' ' + (r < 10 ? '0' : '') + r + '초' : ''), r ? m + 'm ' + (r < 10 ? '0' : '') + r + 's' : m + ' min'); }
  var PAD = '<svg viewBox="0 0 24 28" aria-hidden="true"><path class="sh" d="M6 13V8a6 6 0 0 1 12 0v5"/><rect x="2.5" y="12.5" width="19" height="14" rx="3"/><circle cx="12" cy="18.5" r="2.2"/><path d="M12 20v3"/></svg>';

  S.toy('ratio', function (api) {
    var L = api.L, host = api.el, rm = H.rm();
    if (api.fast) { setTimeout(api.done, 120); return; }
    var rows = ROWS.map(function (r, i) {
      var val = el('b'), wall = el('i', { class: 'bar wall' }, [el('span', {}, [el('em', { text: L('벽', 'Wall') }), val])]);
      var wit = el('i', { class: 'bar wit' }, [el('span', {}, [el('em', { text: L(r.wko, r.wen) }), el('b', { text: minsec(r.sec * GOAL) })])]);
      var over = el('i', { class: 'over' }), goal = el('i', { class: 'goal' });
      wall.style.width = r.len * 100 + '%'; wit.style.width = r.len * GOAL * 100 + '%'; goal.style.left = r.len * GOAL * 100 + '%';
      var node = el('div', { class: 'row', style: { animationDelay: (i * 70) + 'ms' } }, [
        el('i', { class: 'ic', html: '<svg viewBox="0 0 40 40" aria-hidden="true">' + ICON[r.k] + '</svg>' }),
        el('div', { class: 'body' }, [
          el('div', { class: 'nm' }, [el('span', { text: L(r.ko, r.en) }), el('i', { class: 'pad', html: PAD })]),
          el('div', { class: 'track' }, [wall, over, wit, goal, r.shut ? el('i', { class: 'shut' }, [el('i', { class: 'pad', html: PAD }), el('span', { text: L(r.shut[0], r.shut[1]) })]) : null])
        ])
      ]);
      node.style.setProperty('--len', r.len * GOAL * 100 + '%');
      if (r.shut) { node.classList.add('closed'); wall.style.width = wit.style.width = '0%'; }
      return { d: r, node: node, wall: wall, val: val, over: over };
    });
    var list = el('div', { class: 'rows' }, rows.map(function (r) { return r.node; }));
    var knob = el('i', { class: 'knob', html: '<i></i>' }), times = el('b', { class: 'times', text: '×1.00' });
    var rail = el('div', { class: 'rail', role: 'slider', tabindex: '0', 'aria-label': L('배율 손잡이', 'Scale handle'), 'aria-valuemin': '0.80', 'aria-valuemax': '1.00', 'aria-valuenow': '1.00' }, [el('i', { class: 'slot' }), knob]);
    var ctl = el('div', { class: 'ctl' }, [el('div', { class: 'lab' }, [el('span', { text: L('벽시계 전부', 'Every wall clock') }), times]), rail]);
    var wrap = el('div', { class: 'wrap' }, [list, ctl]);
    var rays = el('i', { class: 'rays' }), big = el('div', { class: 'big' }, [el('b', { html: '<i>7</i><u>:</u><i>6</i>' }), el('span', {}, [el('em', { text: L('벽', 'wall') }), el('em', { text: L('진짜', 'real') })])]);
    var dim = el('i', { class: 'dim' });
    host.appendChild(dim); host.appendChild(wrap); host.appendChild(rays); host.appendChild(big);
    MYS.dev.reg('toy.ratio.rail', rail); MYS.dev.reg('toy.ratio.knob', knob);

    var k = 1, locked = false, down = false, stop = null, step = 100, kw = 56;
    function endGuide() { if (stop) { stop(); stop = null; } }
    function draw() {
      var p = (k - LO) / (HI - LO);
      knob.style.left = (p * 100) + '%';
      times.textContent = '×' + k.toFixed(2);
      rail.setAttribute('aria-valuenow', k.toFixed(3));
      var near = Math.max(0, 1 - Math.abs(k - GOAL) / 0.05);
      host.style.setProperty('--near', locked ? 1 : near.toFixed(3));
      rows.forEach(function (r) {
        if (r.d.shut) return;
        var len = r.d.len, w = len * k, g = len * GOAL;
        r.wall.style.width = w * 100 + '%';
        r.val.textContent = minsec(r.d.sec * k);
        r.over.style.left = Math.min(w, g) * 100 + '%'; r.over.style.width = Math.abs(w - g) * 100 + '%';
        r.node.classList.toggle('short', k < GOAL - 0.001);
      });
    }
    function set(v) {
      if (locked) return;
      var prev = k; v = Math.max(LO, Math.min(HI, v));
      /* 천천히 지나치면(창을 한 걸음에 건너뛰면) 붙여 준다. 확 휙 넘기면 그냥 지나간다 */
      var crossed = (prev - GOAL) * (v - GOAL) < 0 && Math.abs(v - prev) < 0.022;
      k = v;
      if (Math.abs(k - GOAL) <= TOL || crossed) { lock(); return; }
      var s = Math.round(k * 100); if (s !== step) { step = s; api.sfx('gear'); api.vib(6); }
      draw();
    }
    function lock() {
      locked = true; k = GOAL; api.help(null); endGuide(); api.unhint(); draw();
      host.classList.add('locked'); times.textContent = '×6/7';
      if (S.hud && S.hud.clock) { S.hud.clock.classList.add('new'); setTimeout(function () { S.hud.clock.classList.remove('new'); }, 1400); }
      var T0 = 90, DT = rm ? 60 : 150, TF = T0 + 2 * DT + 180, GAPT = rm ? 120 : 330, DONE = TF + 900;
      rows.forEach(function (r, i) {
        if (!r.d.shut) { setTimeout(function () { if (!api.alive()) return; r.node.classList.add('open'); api.sfx('lock', i); api.vib(22); }, T0 + i * DT); return; }
        setTimeout(function () { if (api.alive()) fill(r, i); }, TF + (i - 2) * GAPT);
      });
      /* 셋이 다 풀리면 한 박자 정적, 그리고 7 : 6 */
      setTimeout(function () {
        if (!api.alive()) return;
        host.classList.add('boom'); api.sfx('ratio'); api.vib([30, 40, 90]);
        burst();
      }, DONE);
      api.wait(DONE + 2100).then(function () { api.done(); });
    }
    /* 닫힌 줄: 벽이 잰 만큼 차오르고, 같은 비율로 눌려 증인의 막대에 딱 맞는다 */
    function fill(r, i) {
      var len = r.d.len * 100 + '%';
      r.node.classList.remove('closed'); r.val.textContent = minsec(r.d.sec); api.sfx('gear'); api.vib(10);
      void r.wall.offsetWidth; r.wall.style.width = len; r.over.style.left = len; r.over.style.width = '0%';
      setTimeout(function () {
        if (!api.alive()) return;
        var t0 = performance.now(), D = rm ? 60 : 230, wit = r.node.querySelector('.wit');
        wit.style.width = r.d.len * GOAL * 100 + '%';
        (function f() {
          if (!api.alive()) return;
          var u = Math.min(1, (performance.now() - t0) / D), q = 1 - (1 - GOAL) * u * u;
          r.wall.style.width = r.d.len * q * 100 + '%'; r.val.textContent = minsec(r.d.sec * q);
          if (u < 1) requestAnimationFrame(f); else { r.node.classList.add('open'); api.sfx('lock', i); api.vib(26); }
        })();
      }, rm ? 80 : 300);
    }
    /* 빛 가루 */
    function burst() {
      if (rm) return;
      var cv = el('canvas', { class: 'dust' }), W = host.clientWidth, Hh = host.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = W * dpr; cv.height = Hh * dpr; host.appendChild(cv);
      var g = cv.getContext('2d'); if (!g) return; g.scale(dpr, dpr);
      var rng = MYS.rng.mulberry32(76), r = big.getBoundingClientRect(), hr = host.getBoundingClientRect(), cx = W / 2, cy = r.top - hr.top + r.height / 2, ps = [], i, t0 = performance.now(), last = t0;
      for (i = 0; i < 90; i++) { var a = rng() * 6.283, sp = 90 + rng() * 430; ps.push({ x: cx + Math.cos(a) * 30, y: cy + Math.sin(a) * 18, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.75, r: 0.8 + rng() * 2.6, c: rng() < 0.7 ? '#f2b441' : '#f3e9d2', life: 0.7 + rng() * 1.1 }); }
      api.raf(function () {
        var now = performance.now(), dt = Math.min(0.04, (now - last) / 1000), age = (now - t0) / 1000; last = now;
        g.clearRect(0, 0, W, Hh);
        ps.forEach(function (p) {
          if (age > p.life) return;
          p.vx *= Math.pow(0.09, dt); p.vy = p.vy * Math.pow(0.09, dt) + 40 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
          g.globalAlpha = Math.max(0, 1 - age / p.life); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
        });
      });
    }
    function fromX(x) { var r = rail.getBoundingClientRect(); return LO + Math.max(0, Math.min(1, (x - r.left + kw / 2) / Math.max(1, r.width))) * (HI - LO); }
    var grab = 0;
    H.drag(api, ctl, function (e) {
      if (locked) return false; down = true; endGuide(); rail.classList.add('held'); api.vib(8);
      var kr = knob.getBoundingClientRect(), cx = kr.left + kr.width / 2;
      /* 손잡이를 잡으면 튀지 않게 그 자리에서, 레일 다른 곳을 누르면 그쪽으로 */
      if (Math.abs(e.clientX - cx) < kr.width * 0.8) grab = e.clientX - cx; else { grab = 0; set(fromX(e.clientX)); }
    }, function (e) { if (down) set(fromX(e.clientX - grab)); }, function () {
      down = false; rail.classList.remove('held');
      if (!locked && Math.abs(k - GOAL) <= NEAR) lock();      /* 눈으로 맞는 자리(막대 끝 3px 안)에서 손을 떼면 붙는다 */
    });
    api.on(rail, 'keydown', function (e) {
      var d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.006 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.006 : 0;
      if (d) { e.preventDefault(); endGuide(); set(k + d); }
    });
    draw();
    api.hint('두 줄이 함께 맞는 곳은?', 'One ratio that fits both');
    setTimeout(function () { if (!api.alive() || locked || down) return; stop = S.finger(ctl, [[0.88, 0.7], [0.5, 0.7]], { ms: 1100, loop: 3 }); }, 500);
    api.help(function () {
      endGuide(); var from = k, t0 = performance.now();
      (function f() { if (!api.alive() || locked) return; var q = Math.min(1, (performance.now() - t0) / 1100), e = 1 - Math.pow(1 - q, 2); if (q >= 1) { lock(); return; } set(from + (GOAL - from) * e); requestAnimationFrame(f); })();
    });
  });

  /* ══════════ pull — 내 화면의 10분을 되찾는다 ══════════ */
  var GEAR = 4;   /* 테두리를 1도 돌리면 4초 */
  function odo() {
    var box = el('b', { class: 'odo' }), cells = [], i;
    for (i = 0; i < 8; i++) {
      if (i === 2 || i === 5) { box.appendChild(el('u', { text: ':' })); continue; }
      var strip = el('span', { html: '0<br>1<br>2<br>3<br>4<br>5<br>6<br>7<br>8<br>9' }), c = el('i', {}, [strip]); box.appendChild(c); cells.push({ c: c, s: strip, v: -1 });
    }
    return { e: box, cells: cells, set: function (v, ref) {
      var a = S.clock.fmt(v).replace(/:/g, ''), b = ref == null ? '' : S.clock.fmt(ref).replace(/:/g, ''), same = true;
      for (var j = 0; j < 6; j++) {
        var n = +a.charAt(j), x = cells[j]; if (x.v !== n) { x.v = n; x.s.style.transform = 'translateY(' + (-n * 10) + '%)'; }
        /* 앞자리부터 아래 시계와 같은 만큼 불이 들어온다 */
        same = same && !!b && a.charAt(j) === b.charAt(j); x.c.classList.toggle('same', same && j < 4);
      }
    } };
  }
  function bezel() {
    var s = '<svg viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="tpg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe3a0"/><stop offset=".38" stop-color="#b98a3a"/><stop offset=".66" stop-color="#6f4f1a"/><stop offset="1" stop-color="#e8bc62"/></linearGradient></defs>', d = '', i, a, r;
    for (i = 0; i < 144; i++) { a = i / 144 * 6.28319; r = (i % 4 < 2) ? 99 : 92; d += (i ? 'L' : 'M') + (100 + r * Math.cos(a)).toFixed(1) + ' ' + (100 + r * Math.sin(a)).toFixed(1); }
    s += '<path d="' + d + 'Z" fill="url(#tpg)" stroke="#14162c" stroke-width="2" stroke-linejoin="round"/><circle cx="100" cy="100" r="83" fill="#2a2440" stroke="#14162c" stroke-width="2"/>';
    for (i = 0; i < 12; i++) { a = i / 12 * 6.28319; s += '<circle cx="' + (100 + 87.5 * Math.cos(a)).toFixed(1) + '" cy="' + (100 + 87.5 * Math.sin(a)).toFixed(1) + '" r="' + (i === 9 ? 3.6 : 2) + '" fill="#14162c"/>'; }
    return s + '</svg>';
  }
  function dial() { return '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48.5" fill="#f3e9d2" stroke="#14162c" stroke-width="1.6"/><circle cx="50" cy="50" r="45" fill="none" stroke="#b98a3a" stroke-width=".8"/>' + S.ticks({ ink: '#14162c' }) + '<path class="lag" d=""/><g class="h"></g></svg>'; }

  S.toy('pull', function (api) {
    var C = api.clock, L = api.L, host = api.el, rm = H.rm();
    /* 다음 사건의 1초 전까지(대본이 정한 상한) */
    var at = S.run && S.run.at, cap = at && at.op === 'toy' && at.a[0] === 'pull' && at.cap ? at.cap : 86396;
    function toReal() { var r = C.toReal(C.now()); C.setMode('real'); C.setRate(1); C.set(r, cap); }
    if (api.fast) { toReal(); setTimeout(api.done, 100); return; }

    var hudClock = S.hud && S.hud.clock;
    var ring = el('i', { class: 'bez', html: bezel() }), face = el('i', { class: 'dl', html: dial() });
    var dialBox = el('div', { class: 'dialbox', role: 'slider', tabindex: '0', 'aria-label': L('화면 시계를 뒤로 돌리기', 'Wind your clock back') }, [ring, face]);
    var od = odo(), od2 = odo();
    var digits = el('div', { class: 'digits' }, [od.e]);
    var mine = el('div', { class: 'mine' }, [el('span', { class: 'who', text: L('지금 내 화면', 'Your screen') }), dialBox, digits]);
    var wt = S.watch(0);
    var theirs = el('div', { class: 'theirs' }, [wt.e, el('div', {}, [el('span', { class: 'who', text: L('정각의 시계', 'Sharp’s watch') }), od2.e])]);
    var light = el('i', { class: 'light' }), dim = el('i', { class: 'dim' });
    var plusV = el('b'), plusT = el('small'), plus = el('div', { class: 'plus' }, [el('div', { class: 'num' }, [plusV, plusT]), el('span', { text: L('지금도 늘고 있어요', 'and still growing') })]);
    var wrap = el('div', { class: 'wrap' }, [mine, theirs]);
    host.appendChild(dim); host.appendChild(light); host.appendChild(wrap); host.appendChild(plus);
    MYS.dev.reg('toy.pull.dial', dialBox); MYS.dev.reg('toy.pull.digits', digits);

    var off = 0, snapped = false, down = false, mode = '', la = 0, lx = 0, ly = 0, ringA = 0, stop = null, lastMin = null, speed = 0, ready = false, lastR = null;
    function lag() { return C.now() - C.toReal(C.now()); }
    function endGuide() { if (stop) { stop(); stop = null; } }
    function mineV() { return snapped ? C.now() : C.now() - off; }
    function draw() {
      var v = mineV(), r = snapped ? C.now() : C.toReal(C.now()), vi = Math.floor(v + 1e-6), ri = Math.floor(r + 1e-6);
      od.set(vi, ri); od2.set(ri);
      H.hands(face, vi);
      if (ri !== lastR) { lastR = ri; wt.set(ri); }
      var m = Math.floor(v / 60);
      if (lastMin != null && m !== lastMin && !snapped && ready) { api.sfx('gear'); api.vib(9); dialBox.classList.remove('nk'); void dialBox.offsetWidth; dialBox.classList.add('nk'); }
      lastMin = m;
      /* 눈금 위의 붉은 부채꼴 = 아직 남은 차이 */
      var p = face.querySelector('.lag'), d = '';
      if (!snapped) {
        var a0 = (r / 60 % 60) * 6, span = Math.max(0, Math.min(359, (v - r) / 60 * 6));
        if (span > 0.5) { var R = 44.5, q = function (a) { a = (a - 90) * Math.PI / 180; return (50 + R * Math.cos(a)).toFixed(2) + ' ' + (50 + R * Math.sin(a)).toFixed(2); }; d = 'M50 50L' + q(a0) + 'A' + R + ' ' + R + ' 0 ' + (span > 180 ? 1 : 0) + ' 1 ' + q(a0 + span) + 'Z'; }
      }
      p.setAttribute('d', d);
      host.style.setProperty('--close', snapped ? 1 : Math.max(0, 1 - Math.abs(off - lag()) / 240).toFixed(3));
    }
    function turn(sec, deg) {
      if (snapped) return;
      var target = lag(), prev = off, next = Math.max(-60, Math.min(900, off + sec));
      ringA += deg != null ? deg : -(next - off) / GEAR; ring.style.transform = 'rotate(' + ringA + 'deg)';
      off = next; speed = Math.min(1, speed + Math.abs(off - prev) / 120);
      var crossed = (prev - target) * (off - target) < 0 && Math.abs(off - prev) <= 70;
      if (Math.abs(off - target) <= 20 || crossed) { snap(); return; }
      draw();
    }
    function snap() {
      if (snapped) return;
      var gap = lag();
      snapped = true; down = false; api.help(null); endGuide(); api.unhint(); speed = 0;
      toReal();
      off = 0; draw();
      host.classList.add('snapped'); api.sfx('snap'); api.vib([25, 30, 50]);
      if (S.stage && S.stage.flash) S.stage.flash('lamp');
      var t = Math.floor(gap);
      function show() {
        var g = C.wall() - C.now(), s = Math.floor(g + 1e-6), m = Math.floor(s / 60); s %= 60;
        plusV.textContent = '+' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
        plusT.textContent = '.' + Math.floor((g - Math.floor(g)) * 10);
      }
      show(); plus.setAttribute('data-gap', String(t));
      setTimeout(function () {
        if (!api.alive()) return;
        /* 내 시계는 가리지 않는다: 숫자 바로 아래에 떨어진다 */
        plus.style.top = (digits.getBoundingClientRect().bottom - host.getBoundingClientRect().top + 18) + 'px';
        host.classList.add('dropped'); api.sfx('drop'); api.vib(45); }, rm ? 200 : 620);
      api.raf(function () { show(); draw(); });
      api.wait(rm ? 2400 : 3300).then(function () {
        if (!api.alive()) return;
        flyBack();
      });
    }
    /* 윗줄로 돌아간다 */
    function flyBack() {
      if (!hudClock || !mine.animate || rm) { restore(); api.done(); return; }
      var a = digits.getBoundingClientRect(), b = hudClock.getBoundingClientRect(), m = mine.getBoundingClientRect(), k = b.width / Math.max(1, a.width);
      var dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
      mine.style.transformOrigin = (a.left + a.width / 2 - m.left) + 'px ' + (a.top + a.height / 2 - m.top) + 'px';
      host.classList.add('away'); api.sfx('flip');
      var an = mine.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + k + ')', opacity: 0.85 }], { duration: 460, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' });
      an.onfinish = function () {
        if (!api.alive()) return; mine.style.visibility = 'hidden'; restore();
        hudClock.classList.add('new'); setTimeout(function () { hudClock.classList.remove('new'); }, 1400);
        setTimeout(function () { if (api.alive()) api.done(); }, 260);
      };
    }
    function restore() { if (hudClock) hudClock.style.visibility = ''; }
    api.onend(restore);

    function angle(e) { var r = dialBox.getBoundingClientRect(); return { a: Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI, d: Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2), R: r.width / 2, inside: e.clientY < r.bottom + 6 }; }
    H.drag(api, host, function (e) {
      if (snapped || (e.target.closest && e.target.closest('button'))) return false;
      var q = angle(e); down = true; ready = true; endGuide(); lx = e.clientX; ly = e.clientY; la = q.a;
      mode = q.d < q.R * 1.3 && q.inside ? 'turn' : 'slide'; dialBox.classList.add('held'); api.vib(8); api.sfx('gear');
    }, function (e) {
      if (!down || snapped) return;
      if (mode === 'turn') {
        var q = angle(e), d = q.a - la; la = q.a; if (d > 180) d -= 360; if (d < -180) d += 360;
        /* 한가운데를 스치면 각도가 튄다 */
        if (q.d < q.R * 0.16 || Math.abs(d) > 70) d = 0;
        turn(-d * GEAR, d);
      } else {
        /* 숫자를 잡으면: 왼쪽·아래로 끌수록 과거 */
        var s = (ly - e.clientY) * -3 + (lx - e.clientX) * 3; lx = e.clientX; ly = e.clientY; turn(s);
      }
    }, function () {
      down = false; dialBox.classList.remove('held');
      if (snapped) return;
      var rest = lag() - off;
      if (Math.abs(rest) <= 45) { snap(); return; }
      if (off > 30) api.hint(rest > 0 ? '아래 시계와 같아질 때까지' : '조금 지나쳤어요. 앞으로 살짝', rest > 0 ? 'Until it matches the watch' : 'A bit too far. Nudge it forward');
    });
    api.on(dialBox, 'keydown', function (e) {
      var d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? 30 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? -30 : 0;
      if (d && !snapped) { e.preventDefault(); ready = true; endGuide(); turn(d); }
    });
    api.raf(function () {
      if (!snapped) { draw(); speed *= 0.88; host.style.setProperty('--speed', speed.toFixed(3)); }
    });

    /* 윗줄의 시계가 떨어져 나온다 */
    draw();
    if (hudClock && mine.animate && !rm) {
      var a = digits.getBoundingClientRect(), b = hudClock.getBoundingClientRect(), m = mine.getBoundingClientRect(), k = b.width / Math.max(1, a.width);
      var dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
      mine.style.transformOrigin = (a.left + a.width / 2 - m.left) + 'px ' + (a.top + a.height / 2 - m.top) + 'px';
      mine.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + k + ')' }, { transform: 'translate(' + dx + 'px,' + (dy - 3) + 'px) scale(' + (k * 1.12) + ')', offset: 0.22 }, { transform: 'none' }], { duration: 820, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'backwards' });
      hudClock.style.visibility = 'hidden'; api.sfx('hook'); api.vib(14);
    } else if (hudClock) hudClock.style.visibility = 'hidden';
    setTimeout(function () {
      if (!api.alive() || snapped || ready) return;
      api.hint('화면 시계를 뒤로 돌리세요', 'Wind your clock back');
      /* 첫 손짓: 위에서 왼쪽으로 도는 호 */
      var r = dialBox.getBoundingClientRect(), hr = host.getBoundingClientRect(), pts = [], i, an;
      for (i = 0; i <= 6; i++) { an = (-20 - i * 24) * Math.PI / 180; pts.push([(r.left - hr.left + r.width / 2 + Math.cos(an) * r.width * 0.45) / hr.width, (r.top - hr.top + r.height / 2 + Math.sin(an) * r.height * 0.45) / hr.height]); }
      stop = S.finger(host, pts, { ms: 1300, loop: 4 });
    }, rm ? 100 : 850);
    api.help(function () {
      endGuide(); ready = true;
      var from = off, t0 = performance.now();
      (function f() { if (!api.alive() || snapped) return; var q = Math.min(1, (performance.now() - t0) / 1300), e = 1 - Math.pow(1 - q, 2); if (q >= 1) { snap(); return; } turn(from + (lag() - from) * e - off); requestAnimationFrame(f); })();
    });
  });
})();
