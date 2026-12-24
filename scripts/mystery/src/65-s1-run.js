/* 10분 사건부 시즌 1 — run: 대본 명령을 순서대로 돌리는 해석기 + 윗줄(호텔 시계) + 끝 카드 + 이어 하기.
   명령의 뜻은 scripts/mystery/season1/compile.py 머리말. 놀이(장난감)는 S.toy(이름, 함수)로 등록한 것을 부른다. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.talk) return;
  var el = S.el, St = S.stage, T = S.talk, C = S.clock, h = {}, R = S.run = { ep: 0, on: false }, toys = {};
  if (!S.sfx) S.sfx = function (n, a) { if (S.sound && S.sound.sfx) S.sound.sfx(n, a); };
  function music(m, mods) { R.mus = [m, mods]; if (S.sound && S.sound.music) S.sound.music(m, mods || []); }

  /* ── 장난감 등록 ── fn(api) 이 끝나면 api.done() 을 부르거나 Promise 를 돌려준다 */
  S.toy = function (name, fn) { toys[name] = fn; };
  S.toys = toys;

  /* ── 윗줄 ── */
  function buildHud() {
    if (h.el) return; var hud = St.d.hud;
    h.el = hud; hud.appendChild(h.menu = el('button', { type: 'button', class: 's1-ib', 'data-k': 'menu', 'aria-label': S.L('메뉴', 'Menu'), onclick: function () { openMenu(); } }, [el('i', { class: 'ic-menu' })]));
    hud.appendChild(h.clock = el('div', { class: 's1-clock', hidden: true }, [h.mini = el('i', { class: 'f' }), h.dig = el('b', { text: '22:50:00' }), h.staves = el('span', { class: 'staves', hidden: true }, [el('i', { class: 'r' }), el('i', { class: 'l' })])]));
    hud.appendChild(h.book = el('button', { type: 'button', class: 's1-ib', 'data-k': 'book', 'aria-label': S.L('꼬리표 수첩', 'Tag book'), onclick: function () { S.sfx('tag'); T.openBook(); } }, [el('i', { class: 'ic-tag' }), h.n = el('em', { text: '0' })]));
    /* 이미 푼 화에서만 보인다: 말은 저절로 넘어가고 놀이에는 '건너뛰기' 가 바로 뜬다 */
    hud.appendChild(h.quick = el('button', { type: 'button', class: 's1-ib s1-quick', 'data-k': 'quick', hidden: true, 'aria-pressed': 'false', 'aria-label': S.L('빨리 넘기기', 'Fast-forward'), onclick: function () { if (S.stage.d.over.querySelector('.s1-mk')) return; S.sfx('tag'); setQuick(!S.quick); } }, [el('i', { text: '»' })])); MYS.dev.reg('s1.quick', h.quick);
    MYS.dev.reg('s1.clock', h.clock); MYS.dev.reg('s1.menu', h.menu); MYS.dev.reg('s1.book', h.book);
    S.hud = h; MYS.bus.on('s1:tags', function (p) { h.n.textContent = p.n; h.book.classList.add('pop'); setTimeout(function () { h.book.classList.remove('pop'); }, 400); });
  }
  function setQuick(b) { S.quick = !!b; h.quick.setAttribute('aria-pressed', b ? 'true' : 'false'); h.quick.classList.toggle('on', !!b); if (b && T.waiting()) { T.tap(); setTimeout(function () { if (S.quick) T.tap(); }, 60); } }
  var lastSec = -1;
  function digits(v) { return C.fmt(v).replace(/\d/g, '<i>$&</i>').replace(/:/g, '<u>:</u>'); }
  R.digits = digits;
  function tick() {
    if (!R.on) { R.ticking = false; return; }
    requestAnimationFrame(tick);
    var v = Math.floor(C.now() + 1e-6); if (v === lastSec) return; lastSec = v;
    h.dig.innerHTML = digits(v); h.mini.innerHTML = '<svg viewBox="0 0 100 100">' + S.hands(v, { ink: '#f3e9d2', red: '#f2b441' }) + '</svg>';
    St.tickDial(); MYS.bus.emit('s1:sec', { v: v });
  }
  R.clockShow = function (b) { h.clock.hidden = !b; C.on(b); };
  R.clockJump = function (v, cap) {                      // 숫자가 후루룩 넘어가며 새 시각으로
    var a = C.now(), n = 9, i = 0; if (S.fast || h.clock.hidden || Math.abs(v - a) < 2) { C.set(v, cap); lastSec = -1; return Promise.resolve(); }
    var g = S.gen; C.pause(); h.clock.classList.add('jump'); S.sfx('flip');
    return new Promise(function (ok) { (function f() { if (g !== S.gen) return; i++; if (i >= n) { C.set(v, cap); C.resume(); lastSec = -1; h.clock.classList.remove('jump'); ok(); return; } h.dig.innerHTML = digits(a + (v - a) * (i / n)); setTimeout(f, 38); })(); });
  };

  /* ── 해석기 ── */
  var X = {};
  function miss(n) { R.miss += n || 1; MYS.bus.emit('s1:miss', { miss: R.miss }); }
  R.missed = miss;
  function run(ops, from) {
    var i = from || 0, g = S.gen;
    function next() {
      if (g !== S.gen) return new Promise(function () {});
      if (i >= ops.length) return Promise.resolve();
      var o = ops[i++], f = X[o.op]; R.at = o; if (ops === R.def.ops) R.prog = i / ops.length; if (S.pencil) S.pencil.step(o); if (!f) { MYS.dev.err('s1:op', o.op); return next(); }
      var p; try { p = f(o, ops, i); } catch (e) { MYS.dev.err('s1:' + o.op, e); p = null; }
      return Promise.resolve(p).catch(function (e) { MYS.dev.err('s1:' + o.op, e); }).then(next);
    }
    return next();
  }
  S.exec = run;

  X.scene = function (o) { R.scene = o.id; saveAt(); };
  X.say = function (o) { return T.say(o.who, o.ex, S.tx(o)); };
  X.nar = function (o) { return T.nar(S.tx(o)); };
  X.big = function (o) {
    T.hide(); if (!R.sync) return St.big(S.tx(o), 1000);
    /* 카운트다운: 화면 시계의 초가 넘어가는 순간에 맞춘다 */
    var t0 = Math.floor(C.now() + 1e-6), txt = S.tx(o); S.sfx('count');
    var b = St.big(txt, 60000, 'cnt'); void b; var node = St.d.over.lastChild;
    return new Promise(function (ok) { var g = S.gen; (function f() { if (g !== S.gen) return; if (Math.floor(C.now() + 1e-6) > t0 || S.fast) { node.remove(); ok(); return; } requestAnimationFrame(f); })(); });
  };
  X.bg = function (o) { T.hide(); return St.bg(o.a[0], o.a[1]).then(function () { if (!S.trace) return; if (o.a[0] === 'night') S.trace.on(); else S.trace.off(); }); };
  X.cam = function (o) { T.hide(); if (o.a[0] === 'face') return St.face({ 봄: 'bom', 정각: 'jg', 피: 'pi', 회장: 'ch', 은하: 'eh', 연: 'yeon', 차: 'cha', 셰프: 'chef', 주: 'ju' }[o.a[1]] || o.a[1]); return St.cam(o.a[0] === 'reset' ? null : o.a[0]); };
  X.off = function (o) { if (!o.a || o.a[0] === 'all') St.offAll(); else St.off({ 봄: 'bom', 정각: 'jg', 피: 'pi', 회장: 'ch', 은하: 'eh', 연: 'yeon', 차: 'cha', 셰프: 'chef', 주: 'ju' }[o.a[0]] || o.a[0]); };
  X.prop = function (o) { if (o.a[0] !== 'off') St.offAll(); return St.prop(o.a[0], o.a.slice(1)); };
  X.see = function (o) { return T.see(S.tx(o)); };
  X.push = function (o) { T.hide(); return St.push((S.bgMeta(St.curBg()).cams || {})[o.a[0]], +o.a[1] || 2400); };
  X.star = function (o) { St.star(o.a[0]); if (o.a[0] === 'back') { S.sfx('star'); MYS.ui.vib(14); } };
  X.witness = function () { T.hide(); return S.witness ? S.witness() : null; };
  X.slip = function (o) { T.hide(); return St.slip(o.k, o.ko ? o : null); };
  X.title = function () { return St.title(R.def); };
  X.music = function (o) { music(o.a[0], o.a.slice(1)); };
  X.sfx = function (o) { S.sfx(o.a[0]); if (o.a[0] === 'sting') { St.flash('ink'); MYS.ui.vib([18, 30, 40]); return S.wait(420); } if (o.a[0] === 'lightsout') { St.dimLights(true); return S.wait(260); } if (o.a[0] === 'lightson') { if (S.trace) S.trace.off(); St.dimLights(false); St.flash('lamp'); return S.wait(120); } if (o.a[0] === 'crash') { MYS.ui.vib([30, 40, 60]); return S.wait(520); } };
  X.wait = function (o) { return S.wait(+o.a[0]); };
  X.hook = function (o) { return (toys.link && !S.fast && !S.quick ? runToy('link', [o.t]) : Promise.resolve()).then(function () { return R.clockJump(o.t, o.cap); }).then(function () { R.clockShow(true); h.clock.classList.add('new'); S.sfx('hook'); MYS.ui.vib(16); setTimeout(function () { h.clock.classList.remove('new'); }, 1400); return S.wait(500); }); };
  X.clockon = function () { R.clockShow(true); if (R.ep >= 2) h.staves.hidden = false; };
  X.clock = X.cut = function (o) { R.sync = false; if (o.op === 'cut') { T.hide(); } return R.clockJump(o.t, o.cap); };
  X.hold = function (o) { return R.clockJump(o.t, o.t).then(function () { C.pause(); }); };
  X.sync = function (o) { return R.clockJump(o.t, null).then(function () { R.sync = true; }); };
  /* 2화의 범행: 어둠 속 오선에서 오른손 줄이 3초 비고, 그 빈자리에 (딸깍). 그때부터 화면 시계도 7/6 배. 말로 짚지 않는다 */
  X.clack = function () {
    T.hide(); h.staves.hidden = false; h.staves.classList.add('gap'); if (S.sound && S.sound.gap) S.sound.gap(3000); if (S.trace) S.trace.gap(3000);
    return S.wait(1250).then(function () { S.sfx('clack'); C.setRate(C.FAST); MYS.ui.vib(12); if (S.trace) S.trace.mark(S.L('딸깍', 'clack')); return S.wait(1750); }).then(function () { h.staves.classList.remove('gap'); return S.wait(500); });
  };
  X.staves = function () { h.staves.hidden = false; h.staves.classList.add('hot'); setTimeout(function () { h.staves.classList.remove('hot'); }, 3600); };
  X.stamps = function (o) { S.stampsRow = o.a; T.hide(); return S.propStamps ? S.propStamps(o.a) : S.wait(300); };
  X.stamp = function (o) { T.hide(); return St.stamp(o.a[0]); };
  X.tag = function (o) { T.addTag(o.a[0]); return S.wait(260); };
  X.pick = function (o) { T.hide(); return T.pick(o.a[0], function () { miss(1); }, o.ko ? S.tx(o) : null, o.no); };
  X.choice = function (o) { return T.choose(o.items).then(function (i) { if (o.id) { R.choices[o.id] = i; } return run(o.items[i].ops); }); };
  X.all = function (o) {
    var left = o.items.length, seen = {};
    function again() { if (left <= 0) return Promise.resolve(); return T.choose(o.items.map(function (it, i) { return { ko: it.ko, en: it.en, seen: seen[i] }; })).then(function (i) { if (!seen[i]) { seen[i] = 1; left--; } return run(o.items[i].ops).then(function () { St.offAll(); return again(); }); }); }
    return again();
  };
  X.look = function (o) { T.hide(); var m = S.bgMeta(St.curBg()); return T.look(o.items, m.spots || {}, St.d.spots, function (it) { return run(it.ops); }); };
  X.inspect = function (o) {
    T.hide(); return St.prop(o.id).then(function (box) {
      var host = el('div', { class: 's1-spots' }); (box || St.propBox()).appendChild(host);
      return T.look(o.items, (S.meta.prop[o.id] || {}).spots || {}, host, function (it) { return T.nar(S.tx(it)).then(function () { return run(it.ops); }); });
    }).then(function () { return St.prop(null); });
  };
  X.ask = function (o) { T.hide(); return T.ask(o.slots, function () { miss(1); }).then(function (r) { R.asked += o.slots.length; R.picks = r.picks; }); };
  X.toy = function (o) { return runToy(o.a[0], o.a.slice(1)); };
  X.end = function () { return finish(); };
  X.mark = function (o) { if (S.pencil) S.pencil.mark(o); };       // 다 푼 뒤 다시 볼 때만 뜻이 있다(76)

  /* ── 장난감 판 ── */
  /* 판의 단축키가 위에 뜬 시트·글자 칸·판 밖 단추(메뉴·수첩·방)·'도와주세요' 의 키를 빼앗지 않게 */
  function keyTaken(e, host) {
    var t = e.target; if (St.d.sheet.firstChild) return true; if (!t || !t.tagName) return false;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || ((e.key === 'Enter' || e.key === ' ') && t.tagName === 'BUTTON' && (!host.contains(t) || t.classList.contains('s1-help')));
  }
  function runToy(name, args) {
    var fn = toys[name], host = St.d.toy, g = S.gen; T.hide();
    if (!fn) { MYS.dev.err('s1:toy', name); return S.wait(200); }
    return new Promise(function (ok) {
      var ended = false, helpT = 0, helpB = null, helped = false, skip = false, offs = [], api;
      /* 끝났을 때도, 도중에 나가거나 처음부터 다시 할 때도(R.start·R.stop) 반드시 이리로 온다 — 남은 듣개가 다음 놀이의 누름을 먹지 않게 */
      function off() { ended = true; clearTimeout(helpT); if (R.toyOff === off) R.toyOff = null; offs.splice(0).forEach(function (f) { try { f(); } catch (e) {} }); }
      if (R.toyOff) R.toyOff(); R.toyOff = off;
      host.textContent = ''; host.hidden = false; host.className = 's1-toy t-' + name; host.setAttribute('data-toy', name); C.resume();
      function done(v) { if (ended || g !== S.gen) return; off(); if (St.d.root.querySelector('.s1-box.k-hint')) T.hide(); host.classList.add('leave'); setTimeout(function () { if (g !== S.gen) return; host.hidden = true; host.textContent = ''; host.className = 's1-toy'; St.d.root.classList.remove('toying'); ok(v); }, S.fast ? 0 : 240); }
      St.d.root.classList.add('toying');
      api = {
        name: name, args: args || [], el: host, S: S, clock: C, L: S.L, lang: S.lang(), geo: St.geo, img: S.img, url: S.url, mk: el, fast: S.fast,
        sfx: S.sfx, vib: MYS.ui.vib, wait: S.wait, alive: function () { return !ended && g === S.gen; },
        /* 놀이판이 화면을 다 덮고 있어, 말하는 동안에는 판이 누름을 받지 않아야 화면을 눌러 말을 넘길 수 있다(.talking) */
        say: function (who, ex, ko, en) { host.classList.add('talking'); return T.say(who, ex, S.L(ko, en)).then(function () { host.classList.remove('talking'); T.hide(); if (ex !== 'off') St.offAll(); }); },
        nar: function (ko, en) { host.classList.add('talking'); return T.nar(S.L(ko, en)).then(function () { host.classList.remove('talking'); T.hide(); }); },
        hint: function (ko, en) { return T.hint(S.L(ko, en)); }, unhint: function () { T.hide(); },
        miss: miss, stamp: St.stamp, big: St.big,
        /* 25초 동안 못 풀면 '도와줘' 단추가 뜬다 → fn() 이 답을 보여 주고 끝낸다 */
        help: function (f, ms) { helped = true; clearTimeout(helpT); if (helpB) { helpB.remove(); helpB = null; } if (!f) return;
          if (skip) { helpT = setTimeout(function () { if (!ended && g === S.gen) f(); }, 600); return; }      // 단계가 여럿인 놀이: '건너뛰기' 한 번이면 끝까지
          helpT = setTimeout(function () { if (ended || g !== S.gen) return; helpB = el('button', { type: 'button', class: 's1-help', onclick: function (e) { e.stopPropagation(); helpB.remove(); helpB = null; if (R.again) skip = true; else miss(1); f(); } }, R.again ? S.L('건너뛰기', 'Skip') : S.L('도와주세요', 'Help me')); helpB.addEventListener('pointerdown', function (e) { e.stopPropagation(); }); host.appendChild(helpB); MYS.dev.reg('s1.help', helpB); }, R.again ? 500 : ms || 25000); },
        on: function (t, ev, f, o2) { var w = f; if ((t === document || t === window) && /^key/.test(ev)) w = function (e) { if (!keyTaken(e, host)) return f.call(this, e); }; t.addEventListener(ev, w, o2); offs.push(function () { t.removeEventListener(ev, w, o2); }); },
        bus: function (n, f) { offs.push(MYS.bus.on(n, f)); }, onend: function (f) { offs.push(f); }, raf: function (f) { (function s(t) { if (ended || g !== S.gen) return; f(t); requestAnimationFrame(s); })(performance.now()); },
        done: done
      };
      R.toy = api; var p; try { p = fn(api); } catch (e) { MYS.dev.err('s1:toy:' + name, e); done(); }
      if (R.again && !ended && !helped) api.help(function () { done(); });      // 다시 보는 판: 도움말이 없는 놀이에도 '건너뛰기'
      if (p && p.then) p.then(done, function (e) { MYS.dev.err('s1:toy:' + name, e); done(); });
    });
  }
  S.runToy = runToy;

  /* ── 상태만 빨리 감기: 이어 하기·시험에서 장면 표식까지 ── */
  function skim(ops, scene, toy) {
    var t = [], bg = 'black', m = null, i, o, inner = false;
    for (i = 0; i < ops.length; i++) {
      o = ops[i]; if (!toy && o.op === 'scene' && o.id === scene) break;
      if (toy) { if (o.op === 'toy' && o.a[0] === toy) break; S.walk([o], function (q) { if (q.op === 'toy' && q.a[0] === toy) inner = true; }); if (inner) break; }
      if (o.op === 'bg') bg = o.a[0]; if (o.op === 'music') m = o.a;
      if (o.t != null) { C.set(o.t, o.cap); } if (o.op === 'hook' || o.op === 'clockon') { R.clockShow(true); if (R.ep >= 2) h.staves.hidden = false; }
      if (o.op === 'clack') { C.setRate(C.FAST); h.staves.hidden = false; }
      if (o.op === 'toy' && o.a[0] === 'pull') { C.setMode('real'); C.setRate(1); C.set(o.t, o.cap); }
      if (o.op === 'toy' && o.a[0] === 'lever') C.freezeLag();
      S.walk([o], function (q) { if (q.op === 'tag') t.push(q.a[0]); });
    }
    t.forEach(function (x) { T.addTag(x, true); });
    if (m) music(m[0], m.slice(1));
    var j = i; return (bg === 'black' ? Promise.resolve() : St.bg(bg, 'cut')).then(function () { return inner ? runToy(toy, []).then(function () { return j; }) : j; });
  }

  /* ── 한 화 시작 ── o: {scene, room} */
  R.start = function (n, o) {
    o = o || {}; var ep = S.ep(n); if (!ep) return;
    if (R.toyOff) R.toyOff(); S.gen++; var g = S.gen; St.reset(); T.reset(); buildHud(); T.build(); h.clock.style.visibility = ''; h.clock.className = 's1-clock'; try { window.scrollTo(0, 0); } catch (e) {}
    R.def = ep; R.ep = n; R.on = true; R.miss = o.miss || 0; R.asked = 0; R.choices = o.choices || {}; R.sync = false; R.scene = null; R.prog = 0; R.mode = o.mode || 'solo'; R.o = o;
    R.again = R.mode === 'solo' && !!S.save.get().ep[n]; h.quick.hidden = !R.again; setQuick(false);
    St.d.root.style.setProperty('--ac', ep.accent); St.d.root.setAttribute('data-ep', n);
    /* 앞 화에서 단 꼬리표는 이미 수첩에 있다(중간 화부터 시작하는 모임에서도) */
    var prev = []; S.eps.forEach(function (e) { if (e.n < n) S.walk(e.ops, function (q) { if (q.op === 'tag') prev.push(q.a[0]); }); }); T.setTags(prev);
    /* 시계: 2화 (딸깍) 뒤로는 7/6 배 */
    C.pause(); C.setMode('wall'); C.setLag(null); C.setRate(n >= 3 ? C.FAST : 1); C.set(ep.start, ep.cap); C.resume(); lastSec = -1;
    if (S.pencil) S.pencil.begin(n);
    h.staves.hidden = n < 3; h.staves.className = 'staves'; R.clockShow(false); S.timer.start(o.ms || 0);
    document.documentElement.classList.add('mys-run', 's1-on'); document.documentElement.classList.remove('mys-entry');
    if (!R.ticking) { R.ticking = true; requestAnimationFrame(tick); }
    if (S.sound && S.sound.wake) S.sound.wake();
    MYS.bus.emit('s1:start', { ep: n });
    var load = el('div', { class: 's1-load' }, [el('i'), el('b', { text: S.tx(ep) })]), lt = setTimeout(function () { if (g === S.gen) St.d.over.appendChild(load); }, 350);
    S.preload(n, function (k) { load.style.setProperty('--k', k); }).then(function () {
      clearTimeout(lt); load.remove(); if (g !== S.gen) return;
      var p = o.scene || o.toy ? skim(ep.ops, o.scene, o.toy) : Promise.resolve(0);
      return p.then(function (i) { return run(ep.ops, i); });
    });
  };
  R.stop = function () { if (R.toyOff) R.toyOff(); S.gen++; R.on = false; S.quick = false; S.timer.pause(); C.pause(); music('off'); St.reset(); T.reset(); document.documentElement.classList.remove('mys-run', 's1-on'); };
  function saveAt() {
    if (!R.scene) return; var a = { ep: R.ep, scene: R.scene, miss: R.miss, ms: Math.round(S.timer.ms()), ch: R.choices };
    if (R.mode === 'solo') S.save.put(function (d) { d.at = a; }); else if (R.o && R.o.onscene) R.o.onscene(a);
  }
  /* 방이 끝났다: 풀던 화를 혼자 이어 간다(기록도 혼자 하기로) */
  R.toSolo = function () { if (!R.on) return; R.mode = 'solo'; R.o = {}; saveAt(); };

  /* ── 끝 ── */
  function finish() {
    S.quick = false; T.hide(); var ms = Math.round(S.timer.ms()), star = Math.max(1, 3 - R.miss); S.timer.pause();
    var res = { ep: R.ep, miss: R.miss, stars: star, ms: ms, choices: R.choices, pencil: S.pencil ? S.pencil.result() : null };
    if (R.mode === 'solo') S.save.put(function (d) { var p = d.ep[R.ep]; d.ep[R.ep] = { s: Math.max(star, p ? p.s : 0), ms: ms, miss: R.miss, ch: R.choices }; d.at = null; });
    MYS.bus.emit('s1:end', res);
    if (R.o && R.o.onend) { R.o.onend(res); return new Promise(function () {}); }
    if (S.menu && S.menu.end) { S.menu.end(res); return new Promise(function () {}); }
  }

  /* 혼자 할 때는 메뉴·수첩·지난 말을 펴 둔 동안 호텔 시계와 걸린 시간이 함께 선다(별이 꺼지는 순간·도화선을 놓치지 않게). 돌려주는 함수가 다시 흐르게 한다 */
  R.hold = function () { if (!R.on || R.mode === 'room') return null; var g = S.gen, was = C.paused(); C.pause(); S.timer.pause(); return function () { if (g !== S.gen) return; if (!was) C.resume(); S.timer.resume(); }; };

  /* ── 놀이 중 메뉴 ── */
  function openMenu() {
    S.sfx('tag'); var L = S.L, mute = S.sound && S.sound.muted && S.sound.muted(), sh;
    function row(k, t, fn) { return el('button', { type: 'button', class: 's1-row', 'data-k': k, onclick: function (e) { e.stopPropagation(); fn(); } }, t); }
    sh = T.sheet(L('잠깐', 'Pause'), [
      row('go', L('계속하기', 'Resume'), function () { sh.close(); }),
      row('log', L('지난 말 보기', 'Read the log'), function () { sh.close(); T.openLog(); }),
      row('mute', mute ? L('소리 켜기', 'Sound on') : L('소리 끄기', 'Sound off'), function () { if (S.sound) S.sound.mute(!mute); sh.close(); }),
      R.mode === 'room' ? row('room', L('방 · 채팅', 'Room and chat'), function () { sh.close(); if (S.group) S.group.menu(); })
        : row('again', L('이 화 처음부터', 'Restart episode'), function () { sh.close(); R.start(R.ep, R.o && R.o.mode ? { mode: R.o.mode, onend: R.o.onend } : {}); }),
      row('list', R.mode === 'room' ? L('그만하고 순위 보기', 'Stop and see the ranking') : L('나가기 (여기까지 저장돼요)', 'Leave (your place is saved)'), function () { sh.close(); if (R.o && R.o.onquit) R.o.onquit(); else { R.stop(); if (S.menu) S.menu.show(); } })
    ], { cls: 'menu', onclose: R.hold() });
  }
  R.openMenu = openMenu;

  /* ── 자리 비움: 혼자 하는 판은 시계·시간·소리가 함께 멈춘다 ── */
  var was = false;
  (window.LpAutoPauseQ = window.LpAutoPauseQ || []).push({
    isActive: function () { return R.on && R.mode === 'solo'; },
    pause: function () { was = C.paused(); C.pause(); S.timer.pause(); if (S.sound && S.sound.hold) S.sound.hold(true); },
    resume: function () { if (!was) C.resume(); S.timer.resume(); if (S.sound && S.sound.hold) S.sound.hold(false); },
    quit: function () { R.stop(); if (S.menu) S.menu.show(); }
  });
  MYS.mods.add('s1.run');
})();
