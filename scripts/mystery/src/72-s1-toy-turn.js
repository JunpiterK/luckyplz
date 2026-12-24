/* 10분 사건부 시즌 1 — 6화 앞쪽 놀이 가운데 twoclocks · rewind · lever 와, 72b(ratio · pull)가 함께 쓰는 도우미(S.turn).

   sfx: tickA = 벽시계의 똑(높고 마른 나무 소리, 아주 짧게)
   sfx: tickB = 정각 손목시계의 딱(작고 맑은 쇠 소리, 아주 짧게)
   sfx: noteR = 오른손 피아노 음 하나(둘째 인자 0~7 = 음높이, 높은 음역, 0.4초)
   sfx: noteL = 왼손 피아노 음 하나(둘째 인자 0~7 = 음높이, 낮은 음역, 0.5초)
   sfx: clack = (이미 있음) 2화의 그 손잡이 (딸깍)
   sfx: gear  = 태엽 톱니 한 칸(작고 짧게, 연속으로 불린다)
   sfx: notch = 무거운 손잡이가 톱니 하나를 넘는 '덜컥'
   sfx: latch = 손잡이가 끝에 걸리는 묵직한 '철컥' + 낮은 여운 */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.toy) return;
  var H = S.turn = {};
  /* S.el 은 'html' 을 속성으로 붙여 버린다 → 안쪽 그림은 여기서 넣는다 */
  var el = H.el = function (tag, attrs, kids) {
    var html = attrs && attrs.html; if (html != null) delete attrs.html;
    var e = S.el(tag, attrs, kids); if (html != null) e.innerHTML = html; return e;
  };
  S.toyArt = S.toyArt || {};
  S.toyArt.lever = ['p_lever', 'p_handle', 'p_pendulum'];

  H.rm = function () { return MYS.ui.reduceMotion(); };
  H.digits = function (v) { return S.clock.fmt(v).replace(/\d/g, '<i>$&</i>').replace(/:/g, '<u>:</u>'); };
  /* 끌기: 마우스·터치 하나로. down 이 false 를 돌려주면 받지 않는다 */
  H.drag = function (api, node, down, move, up) {
    var id = null;
    api.on(node, 'pointerdown', function (e) {
      if (id != null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (down(e) === false) return;
      id = e.pointerId; try { node.setPointerCapture(id); } catch (x) {} e.preventDefault();
    });
    api.on(node, 'pointermove', function (e) { if (e.pointerId === id) move(e); });
    function end(e) { if (e.pointerId !== id) return; id = null; if (up) up(e); }
    api.on(node, 'pointerup', end); api.on(node, 'pointercancel', end);
  };
  /* 놋쇠 벽시계(SVG). 바늘은 .h 에 다시 그린다 */
  H.brass = function (uid) {
    var s = '<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="' + uid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe3a0"/><stop offset=".35" stop-color="#b98a3a"/><stop offset=".62" stop-color="#7d5a1f"/><stop offset="1" stop-color="#e2b35a"/></linearGradient></defs>';
    s += '<circle cx="60" cy="60" r="57" fill="url(#' + uid + ')" stroke="#14162c" stroke-width="2"/><circle cx="60" cy="60" r="49" fill="#7d5a1f" stroke="#14162c" stroke-width="1"/><circle cx="60" cy="60" r="46.5" fill="#f3e9d2" stroke="#14162c" stroke-width="1.5"/>';
    for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 + Math.PI / 8; s += '<circle cx="' + (60 + 53 * Math.cos(a)).toFixed(1) + '" cy="' + (60 + 53 * Math.sin(a)).toFixed(1) + '" r="1.7" fill="#14162c" opacity=".7"/>'; }
    return s + '<g transform="translate(10 10)"><g transform="translate(3 3) scale(.94)">' + S.ticks({ ink: '#14162c' }) + '<g class="h"></g></g></g></svg>';
  };
  H.hands = function (node, v, o) { var h = node.querySelector('.h'); if (h) h.innerHTML = S.hands(v, o || { ink: '#14162c', red: '#c5371f' }); };

  /* ══════════ twoclocks — 두 시계 ══════════ */
  S.toy('twoclocks', function (api) {
    var C = api.clock, L = api.L, host = api.el;
    if (api.fast) { setTimeout(api.done, 60); return; }
    var wall = el('i', { class: 'obj wall', html: H.brass('t2b') }), wt = S.watch(0), digA = el('b', { class: 'dig' }), digB = el('b', { class: 'dig' });
    var colA = el('div', { class: 'col a' }, [el('span', { class: 'lab', text: L('벽시계', 'The walls') }), el('div', { class: 'face' }, [el('i', { class: 'halo' }), wall]), digA]);
    var colB = el('div', { class: 'col b' }, [el('span', { class: 'lab', text: L('정각의 시계', 'Sharp’s watch') }), el('div', { class: 'face' }, [el('i', { class: 'halo' }), wt.e]), digB]);
    var ne = el('em', { class: 'ne', html: '<svg viewBox="0 0 64 56" aria-label="≠"><path d="M7 20C22 17 42 19 57 17M8 37C24 36 40 38 56 35M43 4C36 20 28 36 19 52"/></svg>' });
    var box = el('div', { class: 'two' }, [el('div', { class: 'pair' }, [colA, colB]), ne]); host.appendChild(box);
    MYS.dev.reg('toy.twoclocks.box', box);
    var t0 = performance.now(), lastA = null, lastB = null, showB = 650, over = false;
    function punch(col) { col.classList.remove('tk'); void col.offsetWidth; col.classList.add('tk'); }
    function fin() { if (over) return; over = true; api.done(); }
    api.sfx('tickA');
    api.raf(function () {
      var t = performance.now() - t0, a = Math.floor(C.now() + 1e-6), b = Math.floor(C.toReal(C.now()) + 1e-6);
      if (t > showB && !colB.classList.contains('in')) { colB.classList.add('in'); api.sfx('tickB'); api.vib(10); }
      if (a !== lastA) { digA.innerHTML = H.digits(a); H.hands(wall, a); if (lastA != null) { punch(colA); api.sfx('tickA'); } lastA = a; }
      if (b !== lastB) { digB.innerHTML = H.digits(b); wt.set(b); if (lastB != null && t > showB) { punch(colB); api.sfx('tickB'); } lastB = b; }
      if (t > 1500 && !ne.classList.contains('in')) { ne.classList.add('in'); api.sfx('stamp'); api.vib(18); }
      if (t > 4200) fin();
    });
    colA.classList.add('in');
    api.on(host, 'pointerdown', function () { if (performance.now() - t0 > 2400) fin(); });
    api.on(window, 'keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && performance.now() - t0 > 2400) { e.preventDefault(); fin(); } });
  });

  /* ══════════ rewind — 어둠 속 40초 ══════════ */
  var LEN = 40, PX = 30, GAP0 = 23, GAP1 = 26;
  S.toy('rewind', function (api) {
    var C = api.clock, L = api.L, host = api.el, rng = MYS.rng.mulberry32(40), notes = [], i, W = 0;
    if (api.fast) { setTimeout(api.done, 80); return; }
    var width = LEN * PX, svg = '', yR = [20, 32, 44, 56, 68], yL = [128, 140, 152, 164, 176];
    function lines(ys) { return ys.map(function (y) { return '<line x1="-400" x2="' + (width + 400) + '" y1="' + y + '" y2="' + y + '"/>'; }).join(''); }
    function note(hand, t, p) {
      var x = t * PX, base = hand === 'R' ? 68 : 176, y = base - p * 6, up = p < 4, idx = notes.length;
      svg += '<g class="n" data-i="' + idx + '"><ellipse cx="' + x + '" cy="' + y + '" rx="7.2" ry="5.4" transform="rotate(-20 ' + x + ' ' + y + ')"/><path d="' + (up ? 'M' + (x + 6.6) + ' ' + (y - 1) + 'v-30' : 'M' + (x - 6.6) + ' ' + (y + 1) + 'v30') + '"/></g>';
      notes.push({ t: t, p: p, hand: hand, on: false });
    }
    for (i = 0; i <= LEN; i++) {
      note('L', i, [0, 4, 2, 4][i % 4] + (i % 8 > 3 ? 1 : 0));
      var rt = i + 0.5; if (i < LEN && !(rt > GAP0 && rt < GAP1)) note('R', rt, Math.floor(rng() * 8));
    }
    var bars = ''; for (i = 0; i <= LEN; i += 4) bars += '<path class="bar" d="M' + (i * PX - 13) + ' 20V68M' + (i * PX - 13) + ' 128V176"/>';
    var hx = GAP0 * PX, hw = (GAP1 - GAP0) * PX;
    var hole = '<g class="hole"><rect x="' + hx + '" y="12" width="' + hw + '" height="66" rx="6"/><text x="' + (hx + hw / 2) + '" y="49">' + L('3초 침묵', '3 s silent') + '</text></g>';
    var marks = ''; for (i = 0; i <= LEN; i += 10) marks += '<text x="' + i * PX + '" y="106">' + (i === 0 ? L('불 꺼짐', 'lights out') : i + L('초', 's')) + '</text>';
    var gx = (GAP0 + GAP1) / 2 * PX, grx = (GAP1 - GAP0) / 2 * PX + 4;
    var ring = '<path class="ring" d="M' + (gx - 6) + ' 6 C' + (gx + grx + 12) + ' 2 ' + (gx + grx + 16) + ' 84 ' + gx + ' 86 C' + (gx - grx - 16) + ' 88 ' + (gx - grx - 12) + ' 6 ' + (gx + 8) + ' 9"/>';
    var tape = el('div', { class: 'tape', html: '<svg width="' + width + '" height="196" viewBox="0 0 ' + width + ' 196" overflow="visible"><g class="st">' + lines(yR) + lines(yL) + '</g>' + hole + bars + marks + svg + ring + '</svg>' });
    var cap = el('b', { class: 'cap', text: L('(딸깍)', '(clack)') }), burst = el('i', { class: 'burst' });
    function vu() { var e = el('i', { class: 'vu', html: '<b></b><b></b><b></b><b></b>' }); return e; }
    var vuR = vu(), vuL = vu();
    function pulse(n) { n.classList.remove('on'); void n.offsetWidth; n.classList.add('on'); }
    var needle = el('i', { class: 'needle' }), time = el('b', { class: 'time', text: '0' });
    var reel = el('div', { class: 'reel', role: 'slider', tabindex: '0', 'aria-label': L('테이프', 'Tape'), 'aria-valuemin': '0', 'aria-valuemax': String(LEN), 'aria-valuenow': '0' }, [
      tape, needle, el('span', { class: 'hand r' }, [el('em', { text: L('오른손', 'Right hand') }), vuR]), el('span', { class: 'hand l' }, [el('em', { text: L('왼손', 'Left hand') }), vuL]), time]);
    reel.appendChild(burst); reel.appendChild(cap); reel.appendChild(el('i', { class: 'ar' })); host.appendChild(el('div', { class: 'wrap' }, [el('b', { class: 'title', text: L('어둠 속 40초', 'Forty seconds of dark') }), reel]));
    MYS.dev.reg('toy.rewind.reel', reel);
    var gs = tape.querySelectorAll('.n'), ringEl = tape.querySelector('.ring');
    var pos = 0.0, vel = 0, down = false, lx = 0, sx = 0, sy = 0, moved = 0, lt = 0, inGap = false, dwell = 0, solved = false, last = performance.now(), stop = null, shown = -1, flashes = 0;
    function clamp(v) { return Math.max(0, Math.min(LEN, v)); }
    function place() { tape.style.transform = 'translate3d(' + (W / 2 - pos * PX) + 'px,0,0)'; }
    function light() {
      for (var k = 0; k < notes.length; k++) { var d = Math.abs(notes[k].t - pos), near = d < 2.6; if (near !== notes[k].near) { notes[k].near = near; gs[k].classList.toggle('near', near); } }
    }
    function measure() { W = reel.clientWidth; place(); }
    /* 바늘이 지나간 음만 울린다 */
    function sweep(a, b) {
      var lo = Math.min(a, b), hi = Math.max(a, b), fired = 0, k, n;
      for (k = 0; k < notes.length; k++) {
        n = notes[k]; if (!(n.t > lo && n.t <= hi)) continue;
        gs[k].classList.add('heard'); gs[k].classList.remove('hit'); void gs[k].getBoundingClientRect(); gs[k].classList.add('hit');
        pulse(n.hand === 'R' ? vuR : vuL);
        if (fired < 3) { api.sfx(n.hand === 'R' ? 'noteR' : 'noteL', n.p); fired++; }
      }
    }
    function to(v) { v = clamp(v); if (v === pos) return; sweep(pos, v); pos = v; place(); light(); var s = Math.round(pos); if (s !== shown) { shown = s; time.textContent = s + L('초', 's'); reel.setAttribute('aria-valuenow', String(s)); } }
    function gapped() { return pos > GAP0 + 0.25 && pos < GAP1 - 0.25; }
    function enter() {
      flashes++; reel.classList.add('gap'); api.sfx('clack'); api.vib([14, 60, 8]);
      vuR.classList.remove('on'); pulse(cap); pulse(burst);
    }
    function leave() { reel.classList.remove('gap'); }
    /* 맞히면 빈 곳을 한 번 다시 틀어 준다: 왼손은 또박또박, 오른손만 조용하다 */
    function solve() {
      if (solved) return; solved = true; api.help(null); vel = 0;
      var from = pos, t0 = performance.now(), a = GAP0 - 1.2, b = GAP1 + 1.2, BACK = 240, PLAY = H.rm() ? 300 : 1500, played = false;
      reel.classList.add('solved'); api.unhint();
      (function f() {
        if (!api.alive()) return;
        var t = performance.now() - t0, k, e;
        if (t < BACK) { k = t / BACK; e = 1 - Math.pow(1 - k, 3); pos = from + (a - from) * e; place(); light(); requestAnimationFrame(f); return; }
        k = Math.min(1, (t - BACK) / PLAY); to(a + (b - a) * k); var g = gapped(); if (g) reel.classList.add('gap'); else reel.classList.remove('gap');
        if (!played && pos >= (GAP0 + GAP1) / 2) { played = true; api.sfx('clack'); api.vib([14, 60, 8]); pulse(cap); pulse(burst); }
        if (k < 1) { requestAnimationFrame(f); return; }
        pos = (GAP0 + GAP1) / 2; place(); light(); time.textContent = Math.round(pos) + L('초', 's'); reel.classList.add('gap'); ringEl.classList.add('draw'); api.sfx('pen'); api.vib(20);
        setTimeout(function () { if (api.alive()) api.done(); }, 1300);
      })();
    }
    function endGuide() { if (stop) { stop(); stop = null; } }
    function guide() { endGuide(); stop = S.finger(reel, [[0.78, 0.52], [0.2, 0.52]], { ms: 1100, loop: 3 }); }
    /* 밀지 않고 누르기만 하면 띠가 스스로 조금 미끄러지고 손짓이 다시 나온다(열 번을 눌러도 아무 일이 없어 고장인 줄 알았다) */
    function nudge() { vel = pos > GAP0 ? -6 : 6; if (!reel.classList.contains('moved')) guide(); }
    H.drag(api, host, function (e) {
      if (solved) return false;
      down = true; lx = sx = e.clientX; sy = e.clientY; moved = 0; vel = 0; lt = performance.now(); endGuide(); reel.classList.add('held');
    }, function (e) {
      if (!down || solved) return;
      var dx = e.clientX - lx, now = performance.now(), dt = Math.max(8, now - lt), d = -dx / PX; lx = e.clientX; lt = now; moved += Math.abs(dx);
      vel = vel * 0.4 + (d / dt * 1000) * 0.6; to(pos + d); if (moved > 24) reel.classList.add('moved');
    }, function (e) {
      down = false; reel.classList.remove('held'); if (solved) return;
      if (moved < 8 && Math.abs(e.clientY - sy) < 12) {
        /* 누르기: 빈 곳이면 바로 정답, 다른 곳이면 거기로 바늘을 옮긴다 */
        var r = reel.getBoundingClientRect(), at = pos + (e.clientX - r.left - W / 2) / PX, inside = e.clientY > r.top && e.clientY < r.bottom;
        if (gapped() || (inside && at > GAP0 && at < GAP1 && e.clientY < r.top + r.height * 0.5)) { if (!inGap) enter(); solve(); }
        else if (inside && Math.abs(at - pos) > 1.2) vel = (at - pos) * 4.2;
        else nudge();
        return;
      }
      if (performance.now() - lt > 90) vel = 0;
    });
    api.on(reel, 'keydown', function (e) {
      if (solved) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); endGuide(); vel = 0; to(pos + (e.key === 'ArrowRight' ? 0.5 : -0.5)); }
      else if (e.key === 'Enter' && gapped()) { e.preventDefault(); solve(); }
    });
    api.raf(function () {
      var now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!solved) {
        if (!down && Math.abs(vel) > 0.05) { to(pos + vel * dt); vel *= Math.pow(0.04, dt); if (gapped()) vel *= Math.pow(0.001, dt); if (pos <= 0 || pos >= LEN) vel = 0; }
        var g = gapped(); if (g !== inGap) { inGap = g; dwell = 0; if (g) enter(); else leave(); }
        if (g) { dwell += dt; if (dwell > (down ? 0.75 : 0.5)) solve(); }
      }
    });
    api.bus('s1:layout', measure); measure(); light(); shown = 0; time.textContent = '0' + L('초', 's');
    api.hint('띠를 밀어, 한 손이 멈춘 곳을 찾으세요', 'Slide the tape. Which hand stops?');
    guide(); api.wait(8000).then(function () { if (api.alive() && !solved && !down && !reel.classList.contains('moved')) guide(); });
    setTimeout(function () { if (api.alive() && !solved && pos === 0) { sweep(-0.1, 0.01); } }, 260);
    api.help(function () {
      endGuide(); var from = pos, t0 = performance.now(), mid = (GAP0 + GAP1) / 2, dur = 1100;
      (function f() { if (!api.alive() || solved) return; var k = Math.min(1, (performance.now() - t0) / dur); to(from + (mid - from) * (1 - Math.pow(1 - k, 2))); if (k < 1) requestAnimationFrame(f); })();
    });
  });

  /* ══════════ lever — 토끼에서 거북이로 ══════════ */
  function rabbit() {
    return '<svg viewBox="0 0 80 60" aria-hidden="true"><path d="M14 44c-6-2-8-12-1-15 3-1 6 0 7 1 6-8 17-12 27-9 2-6-2-14 1-17 4-2 8 7 8 15 2-7 7-13 10-11 3 3-1 11-5 15 7 2 12 8 11 13-1 4-6 5-10 4-3 5-8 8-12 8l6 7H43l-7-7c-6 1-10 1-13-1l-9 6-5-3z"/><circle cx="62" cy="29" r="1.8" class="eye"/></svg>';
  }
  function tortoise() {
    return '<svg viewBox="0 0 80 60" aria-hidden="true"><path d="M12 40c1-17 13-28 27-28s25 10 26 26c3-1 5-6 9-6 5 0 7 5 4 9-2 3-6 3-9 4-2 3-6 4-10 4l2 7h-9l-3-6H27l-4 6h-9l3-8c-3 0-7 1-12-1 3-2 5-5 7-7z"/><path class="ln" d="M24 37l6-13 17-1 8 13-9 7H31zM30 24l-7-6M47 23l5-7M55 36l8 0M24 37l-10 1M31 43l-4 6M46 43l4 6"/><circle cx="72" cy="37" r="1.6" class="eye"/></svg>';
  }
  /* 추의 길이 L 과 편도 시간 t: t = π√(L/g) → 0.857초 = 73.0cm, 1.000초 = 99.4cm */
  var T_HARE = 6 / 7, T_TORT = 1;
  function cmOf(t) { return 981 * t * t / (Math.PI * Math.PI); }
  S.toy('lever', function (api) {
    var C = api.clock, L = api.L, host = api.el;
    if (api.fast) { C.freezeLag(); setTimeout(api.done, 80); return; }
    var clk = el('i', { class: 'wclk', html: H.brass('tlv') }), bpm = el('b', { class: 'bpm', html: L('1분에 <em>70</em>번', '<em>70</em> ticks a minute') });
    var top = el('div', { class: 'top' }, [clk, bpm]);
    var painted = !!(S.url('p_lever') && S.url('p_handle'));
    var plate = el('div', { class: 'lv' + (painted ? ' pic' : ''), role: 'slider', tabindex: '0', 'aria-label': L('손잡이', 'Lever'), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' });
    var knob = el('i', { class: 'kn' }), view = null, art = null, slot = null, knobEl = null;
    if (painted) art = S.leverArt(plate);
    if (art) { plate.appendChild(knob); view = function (c) { art.set(1 - c); knob.style.top = ((308 + 288 * c) / 8.8 - 8.6 * (1 - 2 * c)) + '%'; }; }
    else {
      knobEl = el('div', { class: 'knob' }, [el('i', { class: 'arm' }), el('i', { class: 'grip' })]);
      slot = el('div', { class: 'slot' }, [el('i', { class: 'groove' }), el('i', { class: 'nt n1' }), el('i', { class: 'nt n2' }), el('i', { class: 'nt n3' }), knobEl]);
      plate.className = 'plate';
      [el('i', { class: 'mark hare on', html: rabbit() }), slot, el('i', { class: 'mark tort', html: tortoise() })].forEach(function (n) { plate.appendChild(n); });
      view = function (c) { knobEl.style.transform = 'translate3d(0,' + (c * travel) + 'px,0)'; };
    }
    var rod = el('i', { class: 'rod' }), bob = el('i', { class: 'bob' + (S.url('p_pendulum') ? ' pic' : '') }), arm = el('i', { class: 'swing' }, [rod, bob]);
    if (S.url('p_pendulum')) bob.style.backgroundImage = 'url("' + S.url('p_pendulum') + '")';
    var cm = el('b'), sec = el('span');
    var pend = el('div', { class: 'pend', 'aria-hidden': 'true' }, [el('i', { class: 'pin' }), arm, el('div', { class: 'read' }, [cm, sec])]);
    var lamp = el('i', { class: 'lamp' });
    host.appendChild(lamp); host.appendChild(top); host.appendChild(pend); host.appendChild(plate);
    MYS.dev.reg('toy.lever.plate', plate); MYS.dev.reg('toy.lever.knob', art ? knob : knobEl);
    var target = 0, cur = 0, notch = 0, latched = false, down = false, y0 = 0, p0 = 0, travel = 1, lastW = null, stop = null, floor = 0, rodMax = 100, idle = null, phase = Math.PI / 2;
    function endGuide() { if (stop) { stop(); stop = null; } clearTimeout(idle); }
    function place(n, x, y, w, h) { n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.width = w + 'px'; n.style.height = h + 'px'; }
    function measure() {
      var G = api.geo(), W = G.W, t0 = 56, bot = G.H - G.ph - 6, th = G.H < 640 ? 66 : 100;
      var bh = Math.min(600, bot - t0 - th - 4, (W - 128) / 0.45), bw = bh * 0.75;
      var pw = Math.max(96, Math.min(150, W - bh * 0.45 - 40)), x0 = (W - pw - bh * 0.45) / 2, bx = x0 + pw - bw * 0.295;
      var y = t0 + Math.max(0, (bot - t0 - th - bh) / 2);
      place(top, 0, y, W, th);
      if (art) place(plate, bx, y + th, bw, bh); else place(plate, x0 + pw, y + th + 6, bh * 0.45, bh - 12);
      place(pend, x0, y + th + bh * 0.07, pw, bh * 0.86);
      rodMax = bh * 0.86 - 112;
      travel = art ? bh * 439 / 880 : Math.max(60, slot.clientHeight - knobEl.offsetHeight);
      draw();
    }
    function half() { return T_HARE + (T_TORT - T_HARE) * cur; }
    var shownCm = '';
    function draw() {
      view(cur); plate.setAttribute('aria-valuenow', String(Math.round(cur * 100)));
      var t = half(), len = cmOf(t), px = rodMax * len / cmOf(T_TORT), s = len.toFixed(1);
      rod.style.height = px + 'px'; bob.style.top = px + 'px';
      if (s !== shownCm) { shownCm = s; cm.textContent = s + ' cm'; sec.textContent = L('한쪽 ', 'one swing ') + t.toFixed(3) + L('초', ' s'); }
    }
    function latch() {
      if (latched) return; latched = true; api.help(null); cur = target = 1; draw(); endGuide(); api.unhint();
      C.freezeLag();
      api.sfx('latch'); api.vib([40, 30, 60]);
      host.classList.add('latched');
      if (!art) { plate.querySelector('.hare').classList.remove('on'); plate.querySelector('.tort').classList.add('on'); }
      bpm.innerHTML = L('1분에 <em>60</em>번', '<em>60</em> ticks a minute');
      api.wait(2300).then(function () { api.done(); });
    }
    H.drag(api, plate, function (e) {
      if (latched) return false; down = true; y0 = e.clientY; p0 = cur; endGuide(); plate.classList.add('held'); api.sfx('gear'); api.vib(10);
    }, function (e) {
      if (!down || latched) return;
      target = Math.max(floor, Math.min(1, p0 + (e.clientY - y0) / (travel * 1.12)));
    }, function () {
      down = false; plate.classList.remove('held'); if (latched) return;
      if (target > 0.9) target = 1; else target = floor;
    });
    api.on(plate, 'keydown', function (e) {
      if (latched) return;
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); endGuide(); target = Math.min(1, floor + 0.26); }
    });
    var last = performance.now();
    api.raf(function () {
      var now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!latched) {
        /* 무게: 손가락보다 늦게, 톱니 앞에서 한 번 걸린다 */
        var sp = H.rm() ? 30 : 11, next = cur + (target - cur) * Math.min(1, dt * sp), maxV = dt * 2.3;
        next = Math.max(cur - maxV * 1.6, Math.min(cur + maxV, next)); if (Math.abs(target - next) < 0.002) next = target;
        if (next !== cur) { cur = next; draw(); }
        var n = cur > 0.745 ? 3 : cur > 0.495 ? 2 : cur > 0.245 ? 1 : 0;
        if (n > notch) { notch = n; floor = n * 0.25; api.sfx('notch'); api.vib(22); plate.classList.remove('nk'); void plate.offsetWidth; plate.classList.add('nk'); plate.setAttribute('data-n', String(n)); }
        if (cur >= 0.975 && target >= 0.99) latch();
      }
      /* 흔들림은 지금 길이의 주기로. 끝에 닿아 있을 때는 벽시계의 째깍(정수 초 = 가운데를 지남)에 맞춘다 */
      phase += dt * Math.PI / half();
      if (cur === 0 || cur === 1) { var want = Math.PI * C.wall(), d = Math.atan2(Math.sin(want - phase), Math.cos(want - phase)); phase += d * Math.min(1, dt * 4); }
      arm.style.transform = 'rotate(' + ((H.rm() ? 3 : 8) * Math.sin(phase)).toFixed(2) + 'deg)';
      var w = Math.floor(C.wall() + 1e-6);
      if (w !== lastW) {
        H.hands(clk, w); if (lastW != null) { api.sfx('tickA'); lamp.classList.remove('tk'); clk.classList.remove('tk'); void lamp.offsetWidth; lamp.classList.add('tk'); clk.classList.add('tk'); }
        lastW = w;
      }
    });
    api.bus('s1:layout', measure); measure();
    api.hint('제 걸음으로 돌려놓으세요', 'Give it back its own pace');
    idle = setTimeout(function () {
      if (!api.alive() || latched || down || cur > 0) return;
      var k = (art ? knob : knobEl).getBoundingClientRect(), r = host.getBoundingClientRect(), x = (k.left + k.width / 2 - r.left) / r.width, y = (k.top + k.height / 2 - r.top) / r.height;
      stop = S.finger(host, [[x, y], [x, y + travel / r.height]], { ms: 1200, loop: 4 });
    }, 5000);
    api.onend(function () { clearTimeout(idle); });
    api.help(function () { endGuide(); floor = 0.75; target = 1; });
  });
})();
