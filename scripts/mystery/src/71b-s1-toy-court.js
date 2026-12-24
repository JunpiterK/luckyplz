/* 10분 사건부 시즌 1 — 5화 손놀이: rebut(셋을 연달아 친다) · envelope(지금 진짜 몇 시?)
   sfx: claim = 큰 종이 띠가 탁 내리꽂히는 소리
   sfx: fuse = 도화선이 3초 남았을 때의 짧은 '치직' (1초 간격)
   sfx: whoosh = 짐표가 날아가는 바람 소리(0.25초)
   sfx: slash = 종이 띠가 둘로 갈라지는 '좍'
   sfx: notch = 시곗바늘이 1분 걸리는 작은 '딱' (끄는 동안 연달아)
   sfx: seal = 봉랍을 꾹 누르는 묵직한 소리 */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.toy) return;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ════ rebut ════ */
  var ROUNDS = [
    { hko: '숨긴 게 아니라 누가 재웠죠. 왜 재웠을까요?', hen: "He didn't hide it. Someone put it to sleep. Why?", ko: '시계를 잃어버렸다더니, 보관장에 있었소! 숨긴 거요!', en: 'He says his watch was lost, yet it was in the cabinet! He hid it!', ok: 'rulecard', no: ['exempt', 'bigclock', 'flask'], t: 11, who: 'yeon', ex: 'oops', wko: '제가 넣었어요! 제가요!', wen: 'I put it there! Me!' },
    { hko: '반지 낀 손, 몇 명이 잡았죠?', hen: 'How many people held that ringed hand?', ko: '불이 꺼졌을 때 손을 놓은 자가 있소! 이자요!', en: 'Someone let go in the dark! This man!', ok: 'tworings', no: ['knot', 'flask', 'torn'], t: 10, who: 'cha', ex: 'caught', wko: '…제 손이었습니다.', wen: '…That was my hand.' },
    { hko: '그 오븐, 열면 흔적이 남지 않아요?', hen: "Wouldn't opening that oven leave a mark?", ko: '부엌의 오븐도 이자가 건드렸소!', en: 'He tampered with the kitchen oven too!', ok: 'seal', no: ['wall12', 'china', 'bigclock'], t: 9, who: 'chef', ex: 'fury', wko: '내 오븐은 아무도 못 열어!', wen: 'NOBODY opens my oven!' }
  ];
  /* 6화의 마지막 한 판(@toy rebut final): 시즌이 여기로 모인다 */
  var FINAL = { hko: '그 숫자, 오늘 밤 또 어디서 봤죠?', hen: 'Where else did we see that number tonight?', ko: '그건 내가 곡을 끝낸 시각이오!', en: 'That is the moment I finished it!', ok: 'star7', no: ['boast', 'china', 'tworings'], t: 11, who: 'bom', ex: 'serious', wko: '그 시각에 별이 꺼졌어요. 오늘 밤.', wen: 'A star went out at that very second. Tonight.', face: 'angry', burn: '23:32:00' };
  S.toyArt = S.toyArt || {};
  S.toyArt.rebut = ['c_ch_2', 'c_ch_3', 'c_ch_4', 'c_ch_5', 'c_yeon_2', 'c_cha_2', 'c_chef_2', 'c_bom_6'];

  S.toy('rebut', function (api) {
    var mk = api.mk, el = api.el, St = S.stage, g = api.geo();
    var fin = api.args[0] === 'final', list = fin ? [FINAL] : ROUNDS, wantHelp = false;
    var round = 0, state = 'wait', t0 = 0, left = 0, dur = 9, hand, cards = [], claimbox, claim, fuse, spark, rope, tip, dots = [], lastSec = 9, typing = null, cutEl = null, cutDone = null, wrongs = {};
    el.appendChild(mk('div', { class: 'shade' }));
    var count = mk('div', { class: 'count' }, list.map(function () { var i = mk('i'); dots.push(i); return i; })); if (!fin) el.appendChild(count);
    el.appendChild(hand = mk('div', { class: 'hand' }));
    el.appendChild(tip = mk('div', { class: 'tip', text: api.L('꼬리표를 던져 받아치세요', 'Throw a tag back at him') }));
    api.onend(function () { St.offAll(); if (cutDone) cutDone = null; var c = St.d.chars.style; c.top = ''; c.bottom = ''; });
    /* 낮은 화면에서는 종이 띠가 회장의 얼굴을 덮는다 → 띠 아래로 그만큼 내려 세운다 */
    function seatChair() {
      g = api.geo();
      var face = g.H - g.ph + 28 - g.sh * 0.78, under = claimbox.offsetTop + claimbox.offsetHeight + 24, off = Math.round(clamp(under - (face - g.sh * 0.11), 0, g.H * 0.16));
      St.d.chars.style.top = off + 'px'; St.d.chars.style.bottom = -off + 'px';
    }

    function chair(ex) { return St.show('ch', ex); }
    function recoil(kind) {
      var c = St.d.chars.querySelector('.s1-ch[data-who="ch"]'); if (!c || !c.animate || MYS.ui.reduceMotion()) return;
      var f = kind === 'big' ? [{ transform: 'none' }, { transform: 'translate(0,26px) rotate(6deg) scale(.9)', offset: 0.14 }, { transform: 'translate(0,16px) rotate(-2deg) scale(.95)', offset: 0.42 }, { transform: 'translate(0,8px) rotate(1deg) scale(.97)' }]
        : kind === 'hit' ? [{ transform: 'none' }, { transform: 'translate(0,14px) rotate(3.4deg) scale(.95)', offset: 0.16 }, { transform: 'translate(0,6px) rotate(-1.2deg) scale(.98)', offset: 0.45 }, { transform: 'none' }]
        : [{ transform: 'none' }, { transform: 'translateY(-6px) scale(1.07)', offset: 0.3 }, { transform: 'none' }];
      c.animate(f, { duration: kind === 'big' ? 720 : kind === 'hit' ? 520 : 420, easing: 'ease-out', fill: kind === 'big' ? 'forwards' : 'none' });
    }

    /* ── 주장 ── */
    function makeClaim(R) {
      var w = S.meta.who.ch, p = mk('p'), on = mk('span'), off = mk('em'); p.appendChild(on); p.appendChild(off);
      var box = mk('div', { class: 'claimbox in' }, [mk('div', { class: 'claim' }, [mk('b', { class: 'by', text: S.tx(w) }), p])]);
      var text = api.L(R.ko, R.en), n = text.length, start = performance.now(), last = -1;
      off.textContent = text;
      typing = function (now) {
        var k = Math.min(n, Math.floor((now - start) / 600 * n)); if (k === last) return; if (k % 4 < 2 && k < n) api.sfx('type'); last = k; on.textContent = text.slice(0, k); off.textContent = text.slice(k);
        if (k >= n) typing = null;
      };
      return box;
    }
    function makeFuse() { var f = mk('div', { class: 'fuse' }, [rope = mk('i', { class: 'rope' }), spark = mk('i', { class: 'spark' })]); return f; }
    function setFuse(u) { rope.style.width = (u * 100) + '%'; spark.style.left = (u * 100) + '%'; }

    /* ── 손패 ── */
    function deal(R) {
      var list = MYS.rng.shuffle(MYS.rng.mulberry32(MYS.rng.hash('rebut' + R.ok)), [R.ok].concat(R.no));
      hand.textContent = ''; cards = [];
      var cw = Math.min(108, Math.floor((g.W - 34) / 3.86)), ch = Math.round(clamp(cw * 1.42, 112, (g.H - g.ph) * 0.3));
      hand.style.setProperty('--cw', cw + 'px'); hand.style.setProperty('--ch', ch + 'px'); el.style.setProperty('--hh', (ch + 14) + 'px');
      var step = Math.min(cw * 0.97, (g.W - 36 - cw) / 3), live = list.filter(function (id) { return !wrongs[id]; }), n = 0;
      list.forEach(function (id, i) {
        /* 빠진 짐표 자리는 남은 것들이 가운데로 모여 메운다 */
        var m = S.meta.tag[id], a = wrongs[id] ? 0 : (n++) - (live.length - 1) / 2;
        var b = mk('button', { type: 'button', class: 'card deal', 'data-id': id }, [mk('span', { text: S.tx(m) })]);
        b.style.setProperty('--x', (a * step) + 'px'); b.style.setProperty('--y', (Math.abs(a) * Math.abs(a) * 5 - 9) + 'px'); b.style.setProperty('--r', (a * 6) + 'deg');
        b.style.animationDelay = (i * 45) + 'ms';
        var c = { id: id, e: b };
        if (wrongs[id]) b.classList.add('out');
        if (id === R.ok && (MYS.dev.on || api.fast)) { b.setAttribute('data-ok', '1'); MYS.dev.reg('toy.rebut.ok', b); }
        b.addEventListener('animationend', function () { b.classList.remove('deal'); });
        grab(c); hand.appendChild(b); cards.push(c);
      });
      api.sfx('paper');
    }
    function grab(c) {
      var e = c.e, down = null;
      e.addEventListener('pointerdown', function (ev) {
        if (state !== 'aim' || down) return; ev.preventDefault();
        down = { x: ev.clientX, y: ev.clientY, bx: e.style.getPropertyValue('--x'), by: e.style.getPropertyValue('--y'), br: e.style.getPropertyValue('--r'), trail: [[ev.clientY, performance.now()]], moved: false };
        try { e.setPointerCapture(ev.pointerId); } catch (x) {}
        e.classList.remove('deal'); e.classList.add('held'); api.sfx('tag'); api.vib(8);
      });
      e.addEventListener('pointermove', function (ev) {
        if (!down) return; var dx = ev.clientX - down.x, dy = ev.clientY - down.y, now = performance.now();
        if (Math.hypot(dx, dy) > 9) down.moved = true;
        down.trail.push([ev.clientY, now]); while (down.trail.length > 2 && now - down.trail[0][1] > 110) down.trail.shift();
        e.style.setProperty('--x', (parseFloat(down.bx) + dx) + 'px'); e.style.setProperty('--y', (parseFloat(down.by) + Math.min(14, dy)) + 'px'); e.style.setProperty('--r', (clamp(dx * 0.09, -16, 16)) + 'deg');
        e.classList.toggle('ready', -dy > 90);
      });
      function end(ev, cancel) {
        if (!down) return; var d = down; down = null; e.classList.remove('held', 'ready');
        var dy = ev.clientY - d.y, tr = d.trail[0], vy = (ev.clientY - tr[0]) / Math.max(16, performance.now() - tr[1]);
        if (!cancel && state === 'aim' && (!d.moved || -dy > 90 || (vy < -0.55 && -dy > 30))) { toss(c, d); return; }
        e.style.setProperty('--x', d.bx); e.style.setProperty('--y', d.by); e.style.setProperty('--r', d.br);
      }
      e.addEventListener('pointerup', function (ev) { end(ev, false); });
      e.addEventListener('pointercancel', function (ev) { end(ev, true); });
      e.addEventListener('click', function (ev) { if (ev.detail === 0 && state === 'aim') toss(c, null); });   /* 키보드 */
    }

    /* ── 던지기 ── */
    function toss(c, d) {
      if (state !== 'aim' || wrongs[c.id]) return; state = 'fly'; hand.classList.add('lock'); tip.style.opacity = 0; typing = null;
      var on = claim.querySelector('p span'), off = claim.querySelector('p em'); on.textContent += off.textContent; off.textContent = '';
      var host = el.getBoundingClientRect(), from = c.e.getBoundingClientRect(), to = claim.getBoundingClientRect();
      var w = c.e.offsetWidth, h = c.e.offsetHeight, fx = from.left + from.width / 2 - host.left - w / 2, fy = from.top + from.height / 2 - host.top - h / 2;
      var tx = to.left - host.left + to.width * 0.76 - w / 2, ty = to.top - host.top + to.height * 0.5 - h * 0.3;
      if (d) { c.e.style.setProperty('--x', d.bx); c.e.style.setProperty('--y', d.by); c.e.style.setProperty('--r', d.br); }
      var f = c.e.cloneNode(true); f.className = 'card fly'; f.style.left = fx + 'px'; f.style.top = fy + 'px'; el.appendChild(f); c.e.classList.add('out');
      api.sfx('whoosh'); api.vib(10);
      var good = c.id === list[round].ok;
      if (good && fin) { tx = to.left - host.left + to.width * 0.9 - w / 2; ty = to.top - host.top - h * 0.42; }
      var ms = api.fast ? 10 : 230;
      var endT = 'translate(' + (tx - fx) + 'px,' + (ty - fy) + 'px) rotate(' + (good ? 372 : 340) + 'deg) scale(.6)';
      if (f.animate) f.animate([{ transform: 'rotate(0deg) scale(1.08)' }, { transform: endT }], { duration: ms, easing: 'cubic-bezier(.55,0,.9,.5)', fill: 'forwards' });
      api.wait(ms).then(function () { if (!api.alive()) return; if (good) hit(f, to, host); else bounce(c, f, endT, tx - fx, ty - fy); });
    }

    function hit(f, to, host) {
      var R = list[round]; state = 'hit'; api.help(null); fuse.classList.add('off'); claimbox.classList.remove('late', 'in');
      f.classList.add('pinned'); api.sfx('pen'); api.vib(30); claimbox.classList.add('flash'); recoil(fin ? 'big' : 'hit'); chair('shock');
      if (fin) { api.sfx('sting'); burst(); }
      /* 0.12초 정지 → (마지막 판은 그 시각이 띠에 타올랐다가) → 띠가 둘로 */
      api.wait(fin ? 220 : 120).then(function () {
        if (!api.alive()) return;
        claimbox.classList.remove('flash');
        if (!R.burn) { tear(); return; }
        var bn = mk('b', { class: 'burn', text: R.burn }); claim.appendChild(bn); claim.classList.add('burning'); api.sfx('bell'); api.vib(20);
        api.wait(720).then(function () { if (!api.alive()) return; bn.classList.add('set'); tear(); });
      });
      function tear() {
        var h = claim.parentNode, a = claim.cloneNode(true), b = claim.cloneNode(true), wa = mk('div', { class: 'half a' }, [a]), wb = mk('div', { class: 'half b' }, [b]);
        claim.style.visibility = 'hidden'; h.appendChild(wa); h.appendChild(wb); h.appendChild(mk('i', { class: 'slash' }));
        if (f.animate) f.animate([{ marginTop: '0px', opacity: 1 }, { marginTop: '240px', marginLeft: '60px', opacity: 0 }], { duration: 640, delay: 60, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
        burst();
        dots[round].classList.remove('now'); dots[round].classList.add('done'); api.sfx('slash'); api.stamp(fin ? 'hit' : 'denied', 760);
        api.wait(fin ? 640 : 520).then(function () {
          if (!api.alive()) return; f.remove(); if (fin) hand.classList.add('gone');
          cutIn(R.who, R.ex, api.L(R.wko, R.wen), round % 2 === 1, fin ? 1700 : 1150, function () {
            round++; wrongs = {};
            if (round >= list.length) { state = 'done'; claimbox.remove(); api.wait(200).then(function () { if (api.alive()) api.done(); }); return; }
            claimbox.remove(); begin();
          }, fin ? 500 : 260);
        });
      }
    }
    function burst() { if (!MYS.ui.reduceMotion()) { var ln = mk('i', { class: 'lines' }); el.appendChild(ln); setTimeout(function () { ln.remove(); }, 420); } }
    function bounce(c, f, endT, dx, dy) {
      state = 'miss'; fuse.classList.add('off'); wrongs[c.id] = 1; api.miss(); api.sfx('nope'); api.vib([14, 40, 14]);
      claimbox.classList.remove('in'); void claimbox.offsetWidth; claimbox.classList.add('shake');
      if (f.animate) f.animate([{ transform: endT, opacity: 1 }, { transform: 'translate(' + (dx * 0.6 + 40) + 'px,' + (dy + 70) + 'px) rotate(440deg) scale(.7)', opacity: 1, offset: 0.35 }, { transform: 'translate(' + (dx * 0.4 + 90) + 'px,' + (dy + 620) + 'px) rotate(620deg) scale(.7)', opacity: 0.2 }], { duration: 700, easing: 'cubic-bezier(.3,0,.8,.6)', fill: 'forwards' });
      setTimeout(function () { f.remove(); }, 720);
      chair('boast'); recoil('loom');
      cutIn('ch', null, api.L('하! 그게 어쨌단 말이오?', 'Ha! And what of it?'), false, 1150, again);
    }
    function timeout() {
      state = 'miss'; api.sfx('nope'); api.vib([20, 50, 20]); tip.style.opacity = 0;      /* 늦은 것은 헛다리로 세지 않는다: 귀띔을 얻고 시간만 잃는다 */ hand.classList.add('lock'); fuse.classList.add('off'); claimbox.classList.remove('late');
      cards.forEach(function (c) { c.e.classList.remove('held', 'ready'); });
      chair('cold'); recoil('loom');
      cutIn('ch', null, api.L('대답이 없군.', 'No answer, I see.'), false, 1050, again);
    }
    function again() { claimbox.remove(); begin(true); }

    /* ── 끼어드는 한마디: 0.9초면 넘어간다. 누르면 바로 ── */
    function cutIn(who, ex, text, right, ms, then, min) {
      var w = S.meta.who[who], bust = who === 'ch' ? null : S.bust(who, ex);
      var big = fin && who === 'bom';
      cutEl = mk('div', { class: 'cut' + (right ? ' right' : '') + (big ? ' big' : '') }, [bust, mk('div', { class: 'say', style: { '--nc': big ? '#8a5a06' : w.c } }, [mk('small', { text: S.tx(w) }), text])]);
      cutEl.style.bottom = big ? '12%' : 'calc(var(--hh, 150px) + 26px)';
      if (who === 'ch') { cutEl.style.bottom = 'auto'; cutEl.style.top = Math.round((g.H - g.ph) * 0.56) + 'px'; }
      el.appendChild(cutEl);
      var born = performance.now(), me = cutEl, done = false;
      function go() { if (done || !api.alive()) return; done = true; cutDone = null; me.classList.add('leave'); setTimeout(function () { me.remove(); }, 160); then(); }
      cutDone = function () { if (performance.now() - born > (min || 260)) go(); };
      api.wait(ms).then(go);
    }
    api.on(el, 'pointerup', function () { if (cutDone) cutDone(); });

    function begin(retry) {
      var R = list[round]; if (!retry) { wrongs = {}; wantHelp = false; }
      state = 'intro'; dur = R.t + (retry ? 3 : 0); left = dur; lastSec = 9;
      /* 한 번 놓치면 설명 줄 자리에 봄이 귀띔한다. 그 판이 끝날 때까지 남는다 */
      tip.classList.toggle('whisper', !!retry); tip.textContent = '';
      if (retry) { tip.appendChild(mk('b', { text: api.L('봄: ', 'Bom: ') })); tip.appendChild(document.createTextNode(api.L(R.hko, R.hen))); }
      else tip.textContent = api.L('꼬리표를 던져 받아치세요', 'Throw a tag back at him');
      tip.style.opacity = retry || round === 0 ? 1 : 0;
      dots.forEach(function (d, i) { d.classList.toggle('now', i === round); });
      chair(R.face && S.whoArt('ch', R.face) ? R.face : round === 1 ? 'boast' : 'cold');
      claimbox = makeClaim(R); claim = claimbox.querySelector('.claim'); claimbox.appendChild(fuse = makeFuse()); el.appendChild(claimbox);
      setFuse(1); if (!retry && round === 0) seatChair(); api.sfx('claim'); api.vib(14); hand.classList.remove('lock');
      if (!MYS.ui.reduceMotion()) { var ln = mk('i', { class: 'lines' }); el.appendChild(ln); setTimeout(function () { ln.remove(); }, 420); }
      deal(R);
      var mine = claimbox;
      /* 도움 단추는 판마다 한 번만 건다: 틀리거나 시간이 다 돼도 25초는 계속 흐른다 */
      if (!retry) api.help(function () { wantHelp = true; helpNow(); });
      api.wait(!retry && round === 0 ? 950 : 480).then(function () {      /* 말을 넘기던 손이 첫 꼬리표를 던지지 않게 처음엔 더 기다린다 */
        if (!api.alive() || mine !== claimbox || state !== 'intro') return; state = 'aim'; t0 = performance.now();
        if (api.fast || wantHelp) helpNow();
      });
    }
    function helpNow() { var c = cards.filter(function (x) { return x.id === list[round].ok; })[0]; if (state === 'aim' && c) toss(c, null); }

    var prev = performance.now();
    api.raf(function (now) {
      var dt = Math.min(100, now - prev); prev = now;
      if (typing) typing(now);
      if (state !== 'aim' || document.hidden || api.clock.paused()) return;   /* 자리 비움으로 멈춘 동안 도화선도 선다 */
      left -= dt / 1000; setFuse(Math.max(0, left / dur));
      var s = Math.ceil(left);
      if (left <= 3) { fuse.classList.add('hot'); claimbox.classList.toggle('late', (left % 1) > 0.55); if (s !== lastSec && s > 0) { lastSec = s; api.sfx('fuse'); api.vib(6); } }
      if (left <= 0) timeout();
    });
    api.on(document, 'keydown', function (e) {
      var i = '1234'.indexOf(e.key); if (e.repeat) return;
      if (i >= 0 && e.key.length === 1 && cards[i]) { e.preventDefault(); if (state === 'aim') toss(cards[i], null); }
    });
    return Promise.all([S.img(fin ? 'c_ch_5' : 'c_ch_3'), S.img('c_ch_4'), S.img('c_ch_2')]).then(function () { if (api.alive()) begin(); return new Promise(function () {}); });
  });

  /* ════ envelope ════ */
  var LO = 30, HI = 65;   /* 23:00 부터의 분: 23:30 ~ 00:05 */
  function hhmm(m) { return S.clock.fmt(23 * 3600 + m * 60, false); }
  function waxSvg() {
    var d = '', i, a, r;
    for (i = 0; i <= 40; i++) { a = i / 40 * 6.283; r = 44 + Math.sin(a * 5 + 1) * 3 + Math.sin(a * 11) * 1.6; d += (i ? 'L' : 'M') + (50 + Math.cos(a) * r).toFixed(1) + ' ' + (50 + Math.sin(a) * r).toFixed(1); }
    return '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="' + d + 'Z" fill="#c5371f" stroke="#6d160a" stroke-width="3"/><circle cx="50" cy="50" r="29" fill="#a92b17" stroke="#e8705a" stroke-width="2"/><circle cx="50" cy="50" r="21" fill="none" stroke="#f0a08c" stroke-width="2.4"/><path d="M50 50 V34 M50 50 L62 56" stroke="#f6c4b4" stroke-width="4" stroke-linecap="round" fill="none"/></svg>';
  }
  /* 그린 봉투(p_env)를 세 겹으로: 봉랍을 지운 앞판 · 열린 뚜껑 · 나중에 찍을 봉랍 */
  function envArt(im) {
    var W = 600, H = 433;
    function cv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
    var clean = cv(W, H), x = clean.getContext('2d'); x.drawImage(im, 0, 0, W, H);
    var px = x.getImageData(150, 232, 1, 1).data;
    x.fillStyle = 'rgb(' + px[0] + ',' + px[1] + ',' + px[2] + ')'; x.beginPath(); x.ellipse(302, 235, 82, 80, 0, 0, 6.283); x.fill();
    x.fillStyle = '#14162c';
    x.beginPath(); x.moveTo(214, 193); x.quadraticCurveTo(262, 226, 305, 258); x.lineTo(300, 274); x.quadraticCurveTo(252, 250, 214, 227); x.fill();
    x.beginPath(); x.moveTo(390, 189); x.quadraticCurveTo(340, 224, 297, 258); x.lineTo(303, 274); x.quadraticCurveTo(352, 246, 390, 222); x.fill();
    function cut(poly) { var c = cv(W, H), y = c.getContext('2d'), i; y.beginPath(); y.moveTo(poly[0], poly[1]); for (i = 2; i < poly.length; i += 2) y.lineTo(poly[i], poly[i + 1]); y.closePath(); y.clip(); y.drawImage(clean, 0, 0); return c; }
    var wax = cv(148, 144), w = wax.getContext('2d'); w.beginPath(); w.ellipse(74, 72, 71, 69, 0, 0, 6.283); w.clip(); w.drawImage(im, 0, 0, W, H, 74 - 301, 72 - 233, W, H);
    var v = [0, 74, 150, 191, 232, 242, 302, 281, 372, 238, 460, 181, 600, 68];
    return { front: cut(v.concat([600, 433, 0, 433])), flap: cut([0, 0, 600, 0].concat([600, 70, 460, 183, 372, 240, 302, 283, 232, 244, 150, 193, 0, 76])), wax: wax };
  }
  S.toyArt.envelope = ['p_env'];
  S.toy('envelope', function (api) {
    var mk = api.mk, el = api.el, C = api.clock, g = api.geo();
    var room = g.H - g.ph - 52, D = Math.round(clamp(room - 196, 150, Math.min(290, g.W - 90)));
    var v = C.now(); v = ((v % 86400) + 86400) % 86400; var m0 = Math.floor(v / 60) - 23 * 60; if (m0 < -600) m0 += 24 * 60;
    var min = clamp(m0, LO, HI), ang = min * 6, shown = null, sealed = false, down = null, stopFinger = null;
    var painted = null;
    api.img('p_env').then(function (im) { if (im && api.alive()) { try { painted = envArt(im); } catch (e) { painted = null; } } });

    var dial = mk('div', { class: 'dial', tabindex: '0', role: 'slider', 'aria-label': api.L('진짜 시각', 'Real time'), 'aria-valuemin': LO, 'aria-valuemax': HI });
    var ticks = '', i;
    for (i = 0; i < 60; i++) if (i % 5) ticks += '<line x1="50" y1="6" x2="50" y2="8.4" stroke="#14162c" stroke-width=".55" transform="rotate(' + i * 6 + ' 50 50)"/>';
    var nums = '';
    [12, 3, 6, 9].forEach(function (n, k) { var a = k * Math.PI / 2; nums += '<text x="' + (50 + Math.sin(a) * 31) + '" y="' + (50 - Math.cos(a) * 31 + 3.4) + '" text-anchor="middle" font-size="9.5" font-family="S1B,Georgia,serif" font-weight="700" fill="#14162c">' + n + '</text>'; });
    dial.innerHTML = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#a77c37" stroke="#14162c" stroke-width="1.2"/><circle cx="50" cy="50" r="46" fill="none" stroke="#e8c474" stroke-width="1"/><circle cx="50" cy="50" r="44.6" fill="#f8efd8" stroke="#14162c" stroke-width=".9"/>' + S.ticks({}) + ticks + nums +
      '<g class="hr"><path d="M48.2 54 L48.8 27 L50 23.5 L51.2 27 L51.8 54 Z" fill="#14162c"/></g>' +
      '<g class="mn"><path d="M48.8 58 L49.3 14 L50 9.5 L50.7 14 L51.2 58 Z" fill="#c5371f" stroke="#6d160a" stroke-width=".4"/><circle cx="50" cy="12" r="5.2" fill="rgba(197,55,31,.2)" stroke="#c5371f" stroke-width="1.3"/></g><circle cx="50" cy="50" r="3.6" fill="#a77c37" stroke="#14162c" stroke-width="1"/></svg>';
    var hr = dial.querySelector('.hr'), mn = dial.querySelector('.mn');
    var read = mk('div', { class: 'read' }), btn = mk('button', { type: 'button', class: 'seal' }, api.L('봉해 둔다', 'Seal it'));
    var paper = mk('div', { class: 'paper', style: { '--d': D + 'px' } }, [mk('div', { class: 'q', text: api.L('지금 진짜 시각은?', 'What time is it really?') }), dial, read, btn]);
    el.appendChild(paper);

    function show(a) {
      mn.setAttribute('transform', 'rotate(' + a + ' 50 50)'); hr.setAttribute('transform', 'rotate(' + ((23 + a / 360) % 12) * 30 + ' 50 50)');
      var m = clamp(Math.round(a / 6), LO, HI);
      if (m !== shown) {
        if (shown != null) { api.sfx('notch'); api.vib(5); read.classList.remove('tick'); void read.offsetWidth; read.classList.add('tick'); }
        shown = m; read.textContent = hhmm(m); dial.setAttribute('aria-valuenow', m); dial.setAttribute('aria-valuetext', hhmm(m));
      }
    }
    function angleOf(e) { var r = dial.getBoundingClientRect(); return Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)) * 180 / Math.PI; }
    function unfinger() { if (stopFinger) { stopFinger(); stopFinger = null; } }
    api.on(dial, 'pointerdown', function (e) {
      if (sealed) return; e.preventDefault(); unfinger(); try { dial.setPointerCapture(e.pointerId); } catch (x) {}
      down = { a: angleOf(e) };
      var r = dial.getBoundingClientRect(), dist = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
      if (dist > r.width * 0.18) { var diff = ((down.a - ang) % 360 + 540) % 360 - 180; ang = clamp(ang + diff, LO * 6, HI * 6); show(ang); }
      down.raw = ang;
    });
    api.on(dial, 'pointermove', function (e) {
      if (!down) return; var a = angleOf(e), diff = ((a - down.a) % 360 + 540) % 360 - 180; down.a = a; down.raw += diff;
      var lo = LO * 6, hi = HI * 6; down.raw = clamp(down.raw, lo - 60, hi + 60);
      ang = down.raw < lo ? lo - (lo - down.raw) * 0.18 : down.raw > hi ? hi + (down.raw - hi) * 0.18 : down.raw;
      show(ang);
    });
    function up() { if (!down) return; down = null; ang = Math.round(clamp(ang, LO * 6, HI * 6) / 6) * 6; show(ang); }
    api.on(dial, 'pointerup', up); api.on(dial, 'pointercancel', up);
    function step(d) { if (sealed) return; unfinger(); ang = clamp(Math.round(ang / 6) + d, LO, HI) * 6; show(ang); }
    api.on(document, 'keydown', function (e) {
      if (sealed) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
      else if (e.key === 'Enter' && e.target !== btn) { e.preventDefault(); seal(); }
    });

    function seal() {
      if (sealed) return; sealed = true; down = null; unfinger(); api.help(null); api.unhint(); btn.disabled = true;
      var m = clamp(Math.round(ang / 6), LO, HI);
      S.save.put(function (d) { d.guess = 23 * 3600 + m * 60; d.guessAt = Math.floor(S.clock.toReal(S.clock.now()) / 60) * 60; });      // 봉한 순간의 진짜 시각(분) — 6화가 이것과 견준다
      api.sfx('paper'); api.vib(12);
      var ew = Math.min(300, g.W - 50), eh = ew * (painted ? 433 / 600 : 0.64), etop = Math.round(Math.min(52 + room * 0.66, g.H - g.ph - eh / 2 - 14) - eh / 2);
      var svg = function (body) { return '<svg viewBox="0 0 300 192" aria-hidden="true">' + body + '</svg>'; };
      var env = mk('div', { class: 'env', style: { '--ew': ew + 'px', top: etop + 'px' } });
      var back = mk('i', { class: 'back' }), front = mk('i', { class: 'front' }), flap = mk('i', { class: 'flap' });
      back.innerHTML = svg('<rect x="2" y="2" width="296" height="188" rx="5" fill="#c9a86c" stroke="#14162c" stroke-width="3"/><rect x="10" y="10" width="280" height="90" fill="#a5854e"/>');
      front.innerHTML = svg('<path d="M2 4 L150 112 L298 4 V187 Q298 190 295 190 H5 Q2 190 2 187 Z" fill="#e3c98f" stroke="#14162c" stroke-width="3" stroke-linejoin="round"/><path d="M4 188 L118 89 M296 188 L182 89" stroke="#14162c" stroke-width="2" opacity=".45"/>');
      flap.innerHTML = svg('<path d="M2 3 H298 L158 112 Q150 118 142 112 Z" fill="#d9bb7d" stroke="#14162c" stroke-width="3" stroke-linejoin="round"/>');
      if (painted) {
        env.classList.add('art'); back.innerHTML = ''; front.innerHTML = ''; flap.innerHTML = '';
        back.appendChild(mk('i', { class: 'inner' })); front.appendChild(painted.front); flap.appendChild(painted.flap);
      }
      env.appendChild(back); env.appendChild(front); env.appendChild(flap); el.appendChild(env);
      /* 뒤 → 종이 → 앞: 종이가 사이로 들어간다 */
      paper.style.zIndex = 2;
      var r = paper.getBoundingClientRect(), host = el.getBoundingClientRect(), sc = Math.min(0.56, (ew - 40) / r.width, (eh * 1.05) / r.height);
      var dy = (etop + eh * 0.5) - (r.top - host.top + r.height / 2);
      env.style.zIndex = 'auto';
      paper.classList.add('fold'); paper.style.transform = 'translateY(' + Math.round(dy - eh * 0.7) + 'px) scale(' + sc + ')';
      api.wait(440).then(function () {
        if (!api.alive()) return;
        paper.style.transition = 'transform .28s cubic-bezier(.5,0,.8,.6), opacity .12s .18s'; paper.style.transform = 'translateY(' + Math.round(dy + eh * 0.06) + 'px) scale(' + sc + ')';
        api.wait(300).then(function () {
          if (!api.alive()) return; paper.style.visibility = 'hidden'; env.classList.add('shut'); api.sfx('flip');
          api.wait(360).then(function () {
            if (!api.alive()) return;
            var wax = mk('i', { class: 'wax' }); if (painted) wax.appendChild(painted.wax); else wax.innerHTML = waxSvg(); env.appendChild(wax);
            api.wait(200).then(function () {
              if (!api.alive()) return; env.classList.add('thump'); api.sfx('seal'); api.vib(30);
              api.wait(260).then(function () {
                if (!api.alive()) return; api.stamp('sealed', 900);
                var st = S.stage.d.over.lastChild; if (st) { st.style.paddingBottom = '0'; st.style.bottom = (g.H - etop + 6) + 'px'; st.style.top = '52px'; }
                api.wait(1050).then(function () { if (api.alive()) api.done(); });
              });
            });
          });
        });
      });
    }
    api.on(btn, 'click', function (e) { e.stopPropagation(); seal(); });
    show(ang);
    api.hint('바늘을 끌어서 맞추세요', 'Drag the hand to set it');
    var rr = dial.getBoundingClientRect(), hh = el.getBoundingClientRect();
    api.wait(420).then(function () {
      if (!api.alive() || sealed || down) return; rr = dial.getBoundingClientRect(); hh = el.getBoundingClientRect();
      var cx = rr.left - hh.left + rr.width / 2, cy = rr.top - hh.top + rr.height / 2, rad = rr.width * 0.38, pts = [], j;
      for (j = 0; j < 5; j++) { var a = (ang - j * 17) * Math.PI / 180; pts.push([(cx + Math.sin(a) * rad) / g.W, (cy - Math.cos(a) * rad) / g.H]); }
      stopFinger = S.finger(el, pts, { ms: 1300, loop: 2 });
    });
    api.onend(unfinger);
    api.help(seal);
    MYS.dev.reg('toy.envelope.dial', dial); MYS.dev.reg('toy.envelope.seal', btn);
    if (api.fast) seal();
  });
  MYS.mods.add('s1.toy.court');
})();
