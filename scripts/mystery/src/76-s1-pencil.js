/* 10분 사건부 시즌 1 — pencil: 여섯 화를 다 푼 사람의 '빨간 연필로 다시 보기'.
   대본의 @mark 가 "지금 이 자리에 흔적이 있다"는 창을 연다(처음 볼 때는 아무 일도 하지 않는다).
   창이 열린 동안 연필을 누르면 바로 그 자리에 빨간 동그라미가 그려지고 여백에 한 줄이 적힌다. 헛누르면 심이 준다(화마다 다섯).
   한 줄이 지나간 뒤 1.5초까지는 받아 준다 — "어, 방금 그거!" 하고 누르기 때문이다. 12개를 다 찾으면 사진의 뒷면이 나온다. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.run || !S.talk) return;
  var el = S.el, L = S.L, R = S.run, T = S.talk, P = S.pencil = { on: false, n: 0 }, LEAD = 5, GRACE = 1500;
  var cur = null, late = null, ui = null, lead = 0, busy = false, all = {}, flat = [];

  S.eps.forEach(function (e) { all[e.n] = []; S.walk(e.ops, function (o) { if (o.op === 'mark') { all[e.n].push(o); flat.push(o); } }); });
  P.total = flat.length;
  P.of = function (n) { return n ? all[n] || [] : flat; };
  function saved() { return S.save.get().mk || {}; }
  P.has = function (id) { return !!saved()[id]; };
  P.got = function (n) { var m = saved(); return P.of(n).filter(function (o) { return m[o.id]; }).length; };
  P.open = function () { return P.total > 0 && !S.save.next(); };
  P.icon = function () { var i = el('i', { class: 's1-penic', 'aria-hidden': 'true' }); i.innerHTML = '<svg viewBox="0 0 64 64"><g transform="rotate(45 32 32)"><path d="M26 4h12v38H26z" fill="#c5371f" stroke="#14162c" stroke-width="2.4" stroke-linejoin="round"/><path d="M30 5v36M34.4 5v36" stroke="#8c2213" stroke-width="1.5"/><path d="M26 4h12v7H26z" fill="#e3b04b" stroke="#14162c" stroke-width="2.4" stroke-linejoin="round"/><path d="M26 42h12l-6 15z" fill="#f0d9ac" stroke="#14162c" stroke-width="2.4" stroke-linejoin="round"/><path d="M29.7 51.5h4.6L32 57z" fill="#c5371f" stroke="#14162c" stroke-width="1.6" stroke-linejoin="round"/></g></svg>'; return i; };

  /* ── 판의 시작과 끝 ── */
  P.begin = function (n) {
    cur = late = null; busy = false; if (ui) { ui.e.remove(); ui = null; }
    P.on = (R.mode === 'solo' && P.open() || R.mode === 'dev' && /[?&]pencil=1/.test(location.search)) && P.of(n).length > 0; P.n = n; S.stage.d.root.classList.toggle('penned', P.on); if (!P.on) return;
    lead = LEAD; ui = {}; ui.e = el('button', { type: 'button', class: 's1-pen off', 'aria-label': L('빨간 연필: 지금 이 순간에 동그라미', 'Red pencil: circle this moment'), onclick: press }, [P.icon(), ui.n = el('em'), ui.l = el('u', { 'aria-hidden': 'true' })]);
    S.stage.d.over.appendChild(ui.e); MYS.dev.reg('s1.pencil', ui.e); paint();
  };
  P.live = function () { return cur ? cur.o.id : null; };   // 시험용
  function paint() { if (!ui) return; ui.n.textContent = P.got(P.n) + '/' + P.of(P.n).length; ui.l.textContent = ''; for (var i = 0; i < LEAD; i++) ui.l.appendChild(el('i', { class: i < lead ? 'on' : '' })); ui.e.classList.toggle('dull', lead <= 0); }
  function vis(b) { if (ui) ui.e.classList.toggle('off', !b); }
  var HIDE = { choice: 1, all: 1, ask: 1, pick: 1, look: 1, inspect: 1, toy: 1, title: 1, slip: 1, big: 1, end: 1 }, SKIP = { mark: 1, off: 1, music: 1, scene: 1 };

  /* 해석기가 명령 하나를 시작할 때마다 부른다 */
  P.step = function (o) {
    if (!P.on || SKIP[o.op]) return;
    if (cur && cur.left-- <= 0) { late = { o: cur.o, until: performance.now() + GRACE, ghost: ghost(cur.o), q: cur.o.at === 'box' ? null : rect({ o: cur.o }) }; cur = null; }
    if (o.op === 'say' || o.op === 'nar' || o.op === 'clack' || o.op === 'see') vis(true); else if (HIDE[o.op]) vis(false);
  };
  P.mark = function (o) { if (P.on) { late = null; cur = { o: o, left: o.k }; } };
  var hint0 = T.hint; T.hint = function (t) { vis(false); return hint0(t); };
  function ghost(o) { if (o.at !== 'box' || !T.d.box) return null; var g = T.d.box.cloneNode(true); g.hidden = false; g.classList.add('in', 'full'); return g; }

  /* ── 누르기 ── */
  function press(e) {
    e.stopPropagation(); if (busy || !P.on || !ui || ui.e.classList.contains('off')) return;
    var w = cur ? { o: cur.o } : late && performance.now() < late.until ? late : null; MYS.ui.vib(10);
    if (lead <= 0) { say(L('심이 다 닳았어요', 'Worn to a stub')); return; }
    if (w) return found(w);
    lead--; paint(); S.sfx('nope'); say(lead ? L('여긴 아니에요', 'Not this one') : L('심이 다 닳았어요', 'Worn to a stub')); ui.e.classList.remove('miss'); void ui.e.offsetWidth; ui.e.classList.add('miss');
  }
  function say(t) { var o = ui.e.querySelector('.say'); if (o) o.remove(); o = el('span', { class: 'say', role: 'status', text: t }); ui.e.appendChild(o); setTimeout(function () { o.remove(); }, 1300); }

  /* 동그라미를 칠 자리(무대 기준 px). 못 찾으면 null */
  function rect(w) {
    var root = S.stage.d.root, b = root.getBoundingClientRect(), o = w.o, G = S.stage.geo(), q, r, m;
    function box(r, px, py) { return r && r.width ? { x: r.left - b.left - px, y: r.top - b.top - py, w: r.width + px * 2, h: r.height + py * 2 } : null; }
    if (o.at === 'box') {
      q = (w.g || T.d.box).querySelector('.s1-txt'); if (!q || !q.firstChild) return null; r = document.createRange(); r.selectNodeContents(q); return box(r.getBoundingClientRect(), 16, 11);
    }
    if (o.at === 'prop') { q = S.stage.propBox(); return q ? box(q.getBoundingClientRect(), -q.clientWidth * 0.2, -q.clientHeight * 0.02) : null; }
    if (o.at === 'hud') return box(S.hud.clock.getBoundingClientRect(), 12, 9);
    if (o.at === 'staff') { q = root.querySelector('.s1-trace'); r = q && q.getBoundingClientRect(); return r ? { x: G.W * 0.3, y: r.top - b.top + r.height * 0.06, w: G.W * 0.4, h: r.height * 0.42 } : null; }
    if (o.at === 'star') { q = root.querySelector('.s1-star'); return q ? box(q.getBoundingClientRect(), 26, 26) : null; }
    m = /^face:(\w+)$/.exec(o.at); if (m) { q = root.querySelector('.s1-ch[data-who=' + m[1] + ']'); r = q && q.getBoundingClientRect(); if (!r) return null; var f = (S.meta.who[m[1]] || {}).face || [0.5, 0.24], z = r.width * 0.21; return { x: r.left - b.left + r.width * f[0] - z, y: r.top - b.top + r.height * f[1] - z * 1.12, w: z * 2, h: z * 2.24 }; }
    return null;
  }
  /* 손으로 두 바퀴 가까이 돌린 고리 */
  function loop(q, seed) {
    var rnd = MYS.rng.mulberry32(seed), cx = q.x + q.w / 2, cy = q.y + q.h / 2, flat = q.w > q.h * 2.2, rx = q.w / 2 * (flat ? 1.04 : 1.1), ry = q.h / 2 * (flat ? 1.36 : 1.1), a0 = -2.2 + rnd() * 0.5, turn = 1.22 + rnd() * 0.12, n = 84, d = '', i, p = rnd() * 6, p2 = rnd() * 6;
    for (i = 0; i <= n; i++) { var k = i / n, a = a0 + k * turn * Math.PI * 2, s = 0.97 + 0.075 * k + 0.012 * Math.sin(a * 2 + p) + 0.008 * Math.sin(a * 5 + p2); d += (i ? 'L' : 'M') + (cx + Math.cos(a) * rx * s).toFixed(1) + ' ' + (cy + Math.sin(a) * ry * s + k * 2.5).toFixed(1); }
    return d;
  }
  function found(w) {
    var o = w.o, old = P.has(o.id), quick = S.quick, G = S.stage.geo(), ov, svg, q, note, t0 = performance.now(), full;
    busy = true; S.quick = false; if (!old) S.save.put(function (d) { d.mk = d.mk || {}; d.mk[o.id] = 1; }); full = !old && P.got() === P.total; paint();
    ov = el('div', { class: 's1-mk', role: 'button', tabindex: '0', 'aria-label': S.tx(o) }); S.stage.d.over.appendChild(ov);
    if (w.ghost) { w.g = w.ghost; ov.classList.add('was'); ov.appendChild(w.g); }
    q = w.q || rect(w); if (!q) q = { x: G.W * 0.14, y: G.H * 0.3, w: G.W * 0.72, h: G.H * 0.2 };
    svg = '<svg viewBox="0 0 ' + G.W + ' ' + G.H + '" aria-hidden="true"><path pathLength="1" d="' + loop(q, MYS.rng.hash(o.id)) + '"/></svg>'; ov.insertAdjacentHTML('beforeend', svg);
    note = el('div', { class: 'nt' }, [el('b', { text: S.tx(o) }), el('i', { text: old ? L('찾았던 흔적', 'Already found') : L('흔적 ' + P.got() + '/' + P.total, 'Trace ' + P.got() + ' of ' + P.total) })]); ov.appendChild(note);
    if (q.y + q.h / 2 > G.H * 0.5) note.style.bottom = Math.min(G.H - 190, G.H - q.y + (q.w > q.h * 2.2 ? q.h * 0.2 : 0) + 18) + 'px'; else note.style.top = Math.min(G.H - 190, q.y + q.h + 24) + 'px';
    S.sfx('pen'); MYS.ui.vib([12, 60, 20]); S.wait(430).then(function () { if (!old) S.sfx('tagon'); });
    function shut(e) {
      if (e) { e.stopPropagation(); e.preventDefault(); } if (performance.now() - t0 < 520 || !ov) return; var x = ov; ov = null; x.classList.add('leave'); setTimeout(function () { x.remove(); }, 200); document.removeEventListener('keydown', key, true); busy = false; late = null; if (cur && cur.o === o) cur = null;
      if (full) { P.reward(go); } else go();
    }
    function go() { S.quick = quick; if (quick && T.waiting()) { T.tap(); T.tap(); } }
    function key(e) { if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') shut(e); }
    ov.addEventListener('click', shut); document.addEventListener('keydown', key, true); MYS.dev.reg('s1.mk', ov);
    var g = S.gen; MYS.bus.on('s1:start', function () { if (g !== S.gen) document.removeEventListener('keydown', key, true); });
  }

  /* ── 열두 개를 다 찾으면: 두 사람 사진의 뒷면 ── */
  P.reward = function (then) {
    var im = S.url('p_photo'), t0 = performance.now(), host = S.stage.d.root && S.stage.d.root.isConnected ? S.stage.d.over : S.host(), e;
    e = el('div', { class: 's1 s1-back2', role: 'dialog', 'data-lang': S.lang(), 'aria-label': L('사진 뒷면', 'The back of the photograph') }, [el('div', { class: 'cd' }, [
      el('div', { class: 'f', style: { backgroundImage: 'url("' + im + '")' } }), el('div', { class: 'b' }, [el('p', null, L('박자는 내가 지키마.|너는 마음껏 훔쳐라.', 'I’ll keep the time.|You go ahead and steal it.').split('|').map(function (t, i) { return el('span', { text: t, style: { animationDelay: 1.9 + i * 0.7 + 's' } }); })), el('i', { text: L('— 한결', '— Han-gyeol') })])
    ]), el('div', { class: 'cp', text: L('열두 개를 다 찾은 사람만 보는, 그 사진의 뒷면', 'The back of the photo. Only for those who find all twelve.') })]);
    e.style.setProperty('--u', (Math.min((host.clientWidth || 390), 620) / 100) + 'px'); host.appendChild(e); S.sfx('paper'); setTimeout(function () { S.sfx('flip'); }, 1100); setTimeout(function () { S.sfx('pen'); }, 2000);
    e.addEventListener('click', function (v) { v.stopPropagation(); if (performance.now() - t0 < 2600) return; e.classList.add('leave'); setTimeout(function () { e.remove(); }, 260); if (then) { var f = then; then = null; f(); } }); MYS.dev.reg('s1.back2', e);
  };

  /* 끝 카드: 찾은 수와, 놓친 것 하나의 귀띔 */
  P.result = function () { if (!P.on) return null; var m = saved(), a = P.of(P.n), miss = a.filter(function (o) { return !m[o.id]; }); return { n: a.length, got: a.length - miss.length, hint: miss.length ? L(miss[0].h[0], miss[0].h[1]) : null }; };
  MYS.mods.add('s1.pencil');
})();
