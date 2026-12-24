/* 10분 사건부 「한 획 도둑」 — board: 평면도 종이, 한 획 긋기(밀기 · 톡톡 · 방향키), 불 끄고 하는 재연. 규칙은 80, 화면 흐름은 83.
   낮(종이): 잡는 사람이 빨간 연필로 긋는다. 밤(o.night): 훔치는 사람이 어둠 속을 걷는다. 같은 판, 같은 손놀림이다. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1, G = MYS && MYS.ringRules; if (!S || !G || !S.bust) return;
  var el = S.el, L = S.L, ARW = ['↑', '→', '↓', '←'];

  /* ── 짧은 말(꼬리표) ── */
  S.ringTag = function (k, v) {
    if (!v) return L('조용', 'quiet');
    if (k === 't') return L(G.list(v).join('·') + '초', G.list(v).join('·') + 's');
    if (k === 'd') return [3, 0, 2, 1].filter(function (i) { return v >> i & 1; }).map(function (i) { return ARW[i]; }).join('');
    if (k === 'n') return L(v + '번', '×' + v);
    return k === 'f' ? L('처음:' + v + '초', '1st: ' + v + 's') : L('끝:' + v + '초', 'last: ' + v + 's');
  };

  /* ── 그림(전부 60×60 칸의 벡터) ── 가구는 위에서 본 모양, 물건은 눕혀 놓은 모양 */
  function svg(s) { return '<svg viewBox="0 0 60 60" aria-hidden="true"><g stroke="#14162c" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" fill="none">' + s + '</g></svg>'; }
  function leaf(a) { return '<path d="M30 30Q24 18 30 7Q36 18 30 30Z" fill="#3c6e5a" transform="rotate(' + a + ' 30 30)"/>'; }
  var FURN = [
    '<circle cx="30" cy="30" r="23" fill="#8a5a34"/><circle cx="30" cy="30" r="17.5" stroke="#5e3a1e" stroke-width="1.4"/><circle cx="30" cy="30" r="11" fill="#f2b441" fill-opacity=".34" stroke="none"/><circle cx="30" cy="30" r="5" fill="#fff2cf"/><circle cx="30" cy="30" r="1.8" fill="#c5371f" stroke="none"/>',
    '<rect x="9" y="8" width="42" height="44" rx="11" fill="#7d2333"/><rect x="17" y="19" width="26" height="28" rx="6" fill="#a63b4b"/><path d="M17 15h26" stroke="#4d1420" stroke-width="3"/>',
    [0, 45, 90, 135, 180, 225, 270, 315].map(leaf).join('') + '<circle cx="30" cy="30" r="6.5" fill="#8a5a34"/>',
    '<rect x="7" y="14" width="46" height="33" rx="4" fill="#a9713a"/><path d="M18 14v33M42 14v33" stroke="#5e3a1e" stroke-width="4"/><rect x="26" y="26" width="8" height="8" rx="1.5" fill="#e2b64f"/><path d="M25 14v-3h10v3" stroke-width="2.4"/>',
    '<path d="M8 47V27Q8 9 24 8Q36 8 37 20Q38 27 45 28Q52 30 52 38V47Z" fill="#1b1d36"/><path d="M14 40V28Q14 15 24 14" stroke="#4d538c" stroke-width="1.6"/><rect x="8" y="45" width="44" height="8" fill="#f7efd9"/><path d="M14 45v5M20 45v5M29 45v5M35 45v5M41 45v5" stroke-width="2.6"/>',
    '<rect x="9" y="9" width="42" height="42" rx="3" fill="#b7ab8f"/><circle cx="30" cy="30" r="17" fill="#d9cdae"/><circle cx="30" cy="30" r="11.5" stroke-width="1.4" stroke="#7d7358"/>'
  ];
  var ITEM = [
    '<path d="M30 14q9-12 18-3" stroke="#a87a1e" stroke-width="2.4"/><rect x="26.5" y="9" width="7" height="7" rx="2" fill="#c9983a"/><circle cx="30" cy="34" r="19" fill="#e2b64f"/><circle cx="30" cy="34" r="13.5" fill="#fff8e2"/><path d="M30 34V25M30 34l6 4" stroke-width="2.6"/>',
    '<circle cx="19" cy="24" r="11" fill="#e2b64f"/><circle cx="19" cy="24" r="4.5" fill="#e9dcb8"/><path d="M27 31L48 49M40 42l5-6M45 46l5-6" stroke="#14162c" stroke-width="6.5"/><path d="M27 31L48 49M40 42l5-6M45 46l5-6" stroke="#e2b64f" stroke-width="3"/>',
    '<path d="M11 33h38v16H11z" fill="#26365e"/><path d="M13 33L17 13h26l4 20z" fill="#3a4d80"/><circle cx="30" cy="31" r="8" stroke="#e2b64f" stroke-width="4"/><path d="M30 14l6 5-6 7-6-7z" fill="#bfe3ee"/>',
    '<rect x="8" y="15" width="44" height="31" rx="2" fill="#fbf3de"/><path d="M8 16l22 17 22-17" stroke-width="1.8"/><circle cx="30" cy="33" r="7.5" fill="#c5371f"/><path d="M27 33h6" stroke="#7d1c10" stroke-width="1.8"/>',
    '<path d="M25 6h10v12q8 5 8 13v20q0 3-3 3H20q-3 0-3-3V31q0-8 8-13z" fill="#2f5a44"/><rect x="17" y="33" width="26" height="13" fill="#f7efd9"/><path d="M22 39h16" stroke="#a3282f" stroke-width="2.4"/><rect x="25" y="5" width="10" height="6" fill="#a3282f"/>',
    '<path d="M8 40L46 18q7 7 6 18z" fill="#fff3d6"/><path d="M8 40v10l44-4V36z" fill="#d8925c"/><path d="M9 45l43-5" stroke="#a3282f" stroke-width="3"/><circle cx="40" cy="22" r="6" fill="#c5371f"/><path d="M40 16q1-4 5-5" stroke="#2f5a44"/>',
    '<path d="M14 34q0-17 15-17 5-9 11-3 5-1 5 4l6 3-5 3q6 6 3 15-4 13-18 13-17 0-17-18z" fill="#fff3d6"/><path d="M33 13q0-6 4-5 1-4 4-1 4-1 3 6" fill="#c5371f"/><circle cx="29" cy="37" r="9" fill="#f2b441"/><path d="M29 37v-6" stroke-width="2.4"/><circle cx="42" cy="21" r="1.6" fill="#14162c"/>',
    '<path d="M13 7h29l6 6v40H13z" fill="#fbf3de"/><path d="M18 19h25M18 24h25M18 29h25M18 39h25M18 44h25" stroke="#7d7358" stroke-width="1.2"/><circle cx="25" cy="28" r="3.2" fill="#14162c"/><path d="M28 28V17l9 2v9" stroke-width="1.8"/><circle cx="34" cy="28" r="3.2" fill="#14162c"/>',
    '<circle cx="30" cy="30" r="21" fill="#c9983a"/><circle cx="30" cy="30" r="15.5" fill="#9cc4e4"/><path d="M21 27q2-8 10-9" stroke="#fff" stroke-width="3.4"/><path d="M35 41q5-2 6-7" stroke="#e8f4ff" stroke-width="2"/>',
    '<path d="M9 45q0-25 21-25t21 25z" fill="#e2b64f"/><rect x="6" y="44" width="48" height="7" rx="3" fill="#6b3f22"/><circle cx="30" cy="16" r="4.6" fill="#c9983a"/><path d="M17 39q2-10 10-12" stroke="#fff3d6" stroke-width="3"/>',
    '<circle cx="30" cy="30" r="20" fill="#e2b64f"/><circle cx="30" cy="30" r="14.5" stroke="#a87a1e" stroke-width="1.8"/><path d="M24 24v13M32.500 24q-3 0-3 6.500t3 6.500q4 0 4-6.500t-4-6.500z" stroke-width="3" stroke="#7a5510"/>',
    '<rect x="10" y="9" width="40" height="43" rx="1.500" fill="#fffaf0" transform="rotate(-6 30 30)"/><rect x="15" y="14" width="30" height="26" fill="#26365e" transform="rotate(-6 30 30)"/><circle cx="36" cy="21" r="4.500" fill="#ffe9b4" stroke="none"/><path d="M17 40l9-10 6 6 5-4 8 6" stroke="#e9dcb8" stroke-width="1.800"/>'
  ];
  /* 그림이 생기면(art.json 에 아래 이름이 들어오면) 선 그림 대신 그 그림을 쓴다 — 목록은 docs/mystery/season1/ART_TODO.md */
  var P_ITEM = ['watch', 'key', 'ring', 'letter', 'wine', 'cake', 'chicken', 'page', 'lens', 'bell', 'coin', 'photo'], P_FURN = ['table', 'chair', 'palm', 'trunk', 'piano', 'pillar'];
  function pic(id, s) { var u = S.url(id); return u ? '<img alt="" draggable="false" src="' + u + '">' : svg(s); }
  S.ringItem = function (i) { i = i % ITEM.length; return pic('p_it_' + P_ITEM[i], ITEM[i]); };
  S.ringItems = ITEM.length;
  var HAND = '<svg viewBox="0 0 48 60"><path d="M20 3q6 0 6 6.500V27l2-.4q4-.6 5.500 2.400 4-.8 5.500 2.400 5 0 5 6v7q0 13-13 13h-5q-7 0-10.500-6L6.500 38q-2-4 1-6.200t6.500 1.200V9.500Q14 3 20 3z" fill="#fffaf0" stroke="#14162c" stroke-width="3" stroke-linejoin="round"/><path d="M26 27v9M33.500 29v8M39 31.400v6" stroke="#14162c" stroke-width="2" stroke-linecap="round" fill="none"/></svg>';

  /* ══ 판 ══ o: { b, say(없으면 훔치기), im, night, path(긋는 중 소식), bump(why), close(path), guest(i) } */
  S.ringBoard = function (host, o) {
    var b = o.b, N = b.c * b.r, B = {}, path = [], locked = false, dead = false, drag = null, bumpAt = 0, cell = 60, timers = [], seat = {}, wall = {};
    b.g.forEach(function (g, i) { seat[g.at] = i; }); (b.x || []).forEach(function (i) { wall[i] = 1; });
    var root = el('div', { class: 'rg-b' + (o.night ? ' night' : ''), role: 'application', tabindex: '0', 'aria-label': L('평면도. 손님 자리에서 시작해 한 획으로 그어 보세요', 'Floor plan. Start at a guest and draw one stroke') });
    root.style.setProperty('--c', b.c); root.style.setProperty('--r', b.r);
    function at(e, i) { e.style.left = i % b.c * 100 / b.c + '%'; e.style.top = (i / b.c | 0) * 100 / b.r + '%'; return e; }
    function wait(ms) { return new Promise(function (ok) { timers.push(setTimeout(function () { if (!dead) ok(); }, S.fast ? Math.min(ms, 20) : ms)); }); }

    /* 바닥: 바둑판. 손님 둘레 네 칸은 그 손님 쪽 가장자리에 그 사람 색의 가는 띠(여기를 지나면 느낀다) */
    var floor = el('div', { class: 'rg-floor' }), ears = {}, i;
    for (i = 0; i < N; i++) floor.appendChild(at(el('i', { class: 'q' + (G.dark(b, i) ? ' d' : '') }), i));
    b.g.forEach(function (g, k) { ears[k] = []; for (var d = 0; d < 4; d++) { var t = G.step(b, g.at, d); if (t < 0 || wall[t] || seat[t] != null) continue; var e = at(el('i', { class: 'ear e' + (d + 2) % 4 }), t); e._d = d; e.style.setProperty('--nc', S.meta.who[g.w].c); floor.appendChild(e); ears[k].push(e); } });
    root.appendChild(floor);
    (b.x || []).forEach(function (i) { var e = at(el('i', { class: 'rg-f' }), i); var f = (i * 7 + b.it) % FURN.length; e.innerHTML = pic('p_ring_' + P_FURN[f], FURN[f]); root.appendChild(e); });
    var item = at(el('i', { class: 'rg-it' }), b.it); item.innerHTML = '<u></u>' + S.ringItem(o.im | 0); root.appendChild(item);

    /* 선과 숫자 */
    var line = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); line.setAttribute('viewBox', '0 0 ' + b.c * 100 + ' ' + b.r * 100); line.setAttribute('class', 'rg-l'); line.setAttribute('aria-hidden', 'true'); root.appendChild(line);
    function xy(i, dx, dy) { return (i % b.c * 100 + 50 + (dx || 0)) + ',' + ((i / b.c | 0) * 100 + 50 + (dy || 0)); }
    function drawLine() {
      if (path.length < 1) { line.innerHTML = ''; return; }
      var closed = path.length > 2 && path[path.length - 1] === path[0], pts = path.map(function (i) { return xy(i); }).join(' '), p2 = path.map(function (i, k) { return xy(i, k % 2 ? 2.4 : -1.6, k % 3 ? -2.2 : 1.8); }).join(' '), h = path[path.length - 1], s = '';
      if (o.night) s += '<polyline class="gl" points="' + pts + '"/>';
      s += '<polyline class="a" points="' + pts + '"/><polyline class="b" points="' + p2 + '"/>';
      for (var k = 1; k < path.length - (closed ? 1 : 0); k++) s += '<text x="' + (path[k] % b.c * 100 + 84) + '" y="' + ((path[k] / b.c | 0) * 100 + 29) + '">' + k + '</text>';
      if (!closed && path.length > 1) s += '<circle class="h" cx="' + xy(h).split(',')[0] + '" cy="' + xy(h).split(',')[1] + '" r="17"/>';
      line.innerHTML = s;
    }

    /* 손님 */
    var gs = b.g.map(function (g, k) {
      var w = S.meta.who[g.w], bust = S.bust(g.w, FACE[g.w], 0.46), pill = el('b', { class: 'pl' }), felt = el('em', { class: 'ft', hidden: 'hidden' }), e = at(el('div', { class: 'rg-g', 'data-w': g.w, 'data-i': String(k) }, [felt, bust, pill]), g.at);
      e.style.setProperty('--nc', w.c); root.appendChild(e); return { e: e, bust: bust, pill: pill, felt: felt, g: g };
    });
    function pills(say) { gs.forEach(function (x, k) { var v = say ? say[k] : null; x.pill.textContent = v == null ? (o.night ? S.tx(S.meta.who[x.g.w]) : '?') : S.ringTag(x.g.k, v); x.e.classList.toggle('q', say && v === 0); x.e.setAttribute('aria-label', S.tx(S.meta.who[x.g.w]) + ': ' + x.pill.textContent); }); }
    pills(o.say);
    var night = el('div', { class: 'rg-n', 'aria-hidden': 'true' }), foot = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); foot.setAttribute('viewBox', '0 0 ' + b.c * 100 + ' ' + b.r * 100); foot.setAttribute('class', 'rg-foot'); var glow = el('i', { class: 'rg-w' }); root.appendChild(night); root.appendChild(foot); root.appendChild(glow);
    host.appendChild(root);

    function fit() { if (dead) return; var W = host.clientWidth, H = host.clientHeight; if (!W || !H) return; cell = Math.floor(Math.min(W / b.c, H / b.r, 92)); root.style.width = cell * b.c + 'px'; root.style.height = cell * b.r + 'px'; root.style.setProperty('--q', cell + 'px'); }
    fit(); window.addEventListener('resize', fit); var ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) ro.observe(host);

    /* ── 긋기 ── */
    function used() { return path.length - 1; }
    function hasItem() { return path.indexOf(b.it) > 0; }
    function felt() {
      var c = path.length ? seat[path[0]] : -1, s = path.length > 1 ? G.sense(b, path[path.length - 1] === path[0] ? path : path.concat(-1)) : null;
      gs.forEach(function (x, k) {
        var v = s && k !== c ? G.tell(o.night && !o.kind ? x.g.k : x.g.k, s[k]) : 0, was = x.felt.textContent, t = v ? S.ringTag(x.g.k, v) : ''; x.felt.hidden = !t; x.felt.textContent = t; var f = t && !o.night && o.say ? G.fit(x.g.k, v, o.say[k]) : 1; x.felt.classList.toggle('ok', f === 2); x.felt.classList.toggle('bad', f === 0);
        if (t && t !== was) { x.e.classList.remove('hit'); void x.e.offsetWidth; x.e.classList.add('hit'); }
        x.e.classList.toggle('me', k === c);
      });
    }
    function paint(add) {
      var n = path.length, open = n > 1 && path[n - 1] !== path[0], h = open ? G.dist(b, path[n - 1], path[0]) : 0;
      drawLine(); felt(); item.classList.toggle('got', hasItem()); root.classList.toggle('goal', open && hasItem()); root.classList.toggle('late', open && used() + h > b.L);
      if (o.path) o.path(path.slice(), { used: used(), home: h, item: hasItem(), add: !!add, late: open && used() + h > b.L });
    }
    function bump(why) {
      var t = performance.now(); if (t - bumpAt < 420) return; bumpAt = t; S.sfx('thud'); MYS.ui.vib(12); root.classList.remove('bump'); void root.offsetWidth; root.classList.add('bump'); if (o.bump) o.bump(why);
    }
    /* 머리에서 옆 칸 하나로. 'ok' 옮김 · 'back' 되돌림 · 'end' 닫힘 · 'no' 못 감 */
    function step(to) {
      var n = path.length, h = path[n - 1]; if (to < 0) return 'no';
      if (n > 1 && to === path[n - 2]) { path.pop(); S.sfx('tick'); paint(); return 'back'; }
      if (to === path[0]) { if (!hasItem()) { bump('empty'); return 'no'; } if (n < 4) return 'no'; path.push(to); paint(true); finish(); return 'end'; }
      if (wall[to] || seat[to] != null) { bump('wall'); return 'no'; }
      if (path.indexOf(to) >= 0) { bump('twice'); return 'no'; }
      if (n > b.L - 1) { bump('late'); return 'no'; }
      path.push(to); S.sfx(o.night ? 'tock' : 'pencil'); MYS.ui.vib(6); if (to === b.it) S.sfx('glint'); paint(true); return 'ok';
    }
    function finish() { drag = null; locked = true; S.sfx(o.night ? 'cloth' : 'pen'); MYS.ui.vib(18); if (o.close) o.close(path.slice()); }
    function begin(i) { path = [i]; S.sfx('tag'); paint(); }
    function cut(k) { if (k < path.length - 1) { path.length = k + 1; S.sfx('tick'); paint(); } }
    function pos(e) { var r = root.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * b.c, y: (e.clientY - r.top) / r.height * b.r }; }
    function cellAt(p) { var x = Math.floor(p.x), y = Math.floor(p.y); return x < 0 || y < 0 || x >= b.c || y >= b.r ? -1 : y * b.c + x; }
    /* 손가락 쪽으로 한 칸씩. 가운데에서 0.6칸을 넘어야 옮긴다 → 경계에서 떨지 않는다 */
    function follow(p) {
      for (var k = 0; k < 14; k++) {
        var h = path[path.length - 1], fx = p.x - 0.5 - h % b.c, fy = p.y - 0.5 - (h / b.c | 0), ax = Math.abs(fx), ay = Math.abs(fy); if (Math.max(ax, ay) <= 0.6) return;
        var d1 = ax >= ay ? (fx > 0 ? 1 : 3) : (fy > 0 ? 2 : 0), d2 = ax >= ay ? (ay > 0.6 ? (fy > 0 ? 2 : 0) : -1) : (ax > 0.6 ? (fx > 0 ? 1 : 3) : -1), a = G.step(b, h, d1), c = d2 < 0 ? -1 : G.step(b, h, d2);
        function open(i) { return i >= 0 && !wall[i] && (seat[i] == null || i === path[0]) && (path.indexOf(i) < 0 || i === path[path.length - 2] || i === path[0]); }
        var to = open(a) ? a : open(c) ? c : a, r = step(to); if (r !== 'ok' && r !== 'back') return;
      }
    }
    function inLine(a, z) { return a % b.c === z % b.c || (a / b.c | 0) === (z / b.c | 0); }
    /* 톡: 머리와 한 줄이면 거기까지 곧장 */
    function tapTo(i) {
      var h = path[path.length - 1], hx = h % b.c, hy = h / b.c | 0, x = i % b.c, y = i / b.c | 0; if (hx !== x && hy !== y) { bump('line'); return; }
      var d = hx === x ? (y > hy ? 2 : 0) : x > hx ? 1 : 3, n = 0; while (path[path.length - 1] !== i && n++ < 9) { if (step(G.step(b, path[path.length - 1], d)) !== 'ok') break; }
    }
    root.addEventListener('pointerdown', function (e) {
      if (locked || e.button > 0 || (drag && drag.id !== e.pointerId)) return; e.preventDefault(); try { root.focus({ preventScroll: true }); } catch (x) {}
      var p = pos(e), i = cellAt(p), k; if (i < 0) return; try { root.setPointerCapture(e.pointerId); } catch (x) {}
      drag = { id: e.pointerId, at: i, moved: false, on: false, t: performance.now() }; k = path.lastIndexOf(i);
      if (seat[i] != null) {
        if (path.length > 3 && i === path[0] && inLine(path[path.length - 1], i)) { drag.home = true; if (G.dist(b, path[path.length - 1], i) === 1) return; }
        else if (path.length < 2) { if (path[0] !== i) begin(i); drag.on = true; }
        else drag.guest = i;
        if (o.guest) o.guest(seat[i]); return;
      }
      if (wall[i]) { bump('furn'); drag = null; return; }
      if (!path.length) { bump('seat'); drag = null; return; }
      if (k >= 0) { drag.cut = k; if (k === path.length - 1) drag.on = true; return; }
      drag.tap = true; if (G.dist(b, path[path.length - 1], i) === 1) { drag.on = true; drag.tap = false; var r = step(i); if (r === 'end') return; drag.moved = true; }
    });
    function move(e) {
      if (!drag || e.pointerId !== drag.id || locked) return; e.preventDefault(); var ev = e.getCoalescedEvents ? e.getCoalescedEvents() : null, l = ev && ev.length ? ev : [e];
      for (var k = 0; k < l.length && drag; k++) {
        var p = pos(l[k]);
        if (!drag.on) {
          var dx = p.x - 0.5 - drag.at % b.c, dy = p.y - 0.5 - (drag.at / b.c | 0); if (Math.max(Math.abs(dx), Math.abs(dy)) <= 0.6) continue;
          if (drag.guest != null) { begin(drag.guest); drag.on = true; } else if (drag.cut != null) { cut(drag.cut); drag.on = true; } else if (drag.tap) { drag.on = true; drag.tap = false; } else if (drag.home) { drag.home = false; begin(path[0]); drag.on = true; } else continue;       // 내 자리를 톡 = 닫기, 내 자리에서 끌기 = 처음부터 다시(헛짚은 뒤 같은 사람으로 다시 긋는 손)
        }
        drag.moved = true; follow(p); if (locked) return;
      }
    }
    root.addEventListener('pointermove', move);
    function up(e) {
      if (!drag || e.pointerId !== drag.id) return; var d = drag; drag = null; if (locked || e.type === 'pointercancel') return;
      if (d.home && !d.moved) { tapTo(path[0]); return; }
      if (d.cut != null && !d.moved) { cut(d.cut); return; }
      if (d.tap && !d.moved && path.length) tapTo(d.at); if (o.lift && !locked && path.length > 1 && (d.moved || d.tap)) o.lift();
    }
    root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    root.addEventListener('keydown', function (e) {
      if (locked || e.ctrlKey || e.metaKey || e.altKey) return; var d = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 }[e.key], n = +e.key;
      if (d != null) { e.preventDefault(); if (!path.length) begin(b.g[0].at); else step(G.step(b, path[path.length - 1], d)); }
      else if (n >= 1 && n <= b.g.length) { e.preventDefault(); begin(b.g[n - 1].at); if (o.guest) o.guest(n - 1); }
      else if (e.key === 'Backspace' && path.length > 1) { e.preventDefault(); cut(path.length - 2); }
    });

    /* ── 재연 ── 불을 끄고 발자국을 한 칸씩. res: G.judge 의 답. 어긋나는 순간에서 멈춘다 */
    B.replay = function (p, res, opt) {
      opt = opt || {}; locked = true; path = p.slice(); drawLine(); var n = p.length - 1, stop = res && !res.ok && res.why === 'say' ? Math.max(1, Math.min(n, res.t)) : n, ms = opt.ms || Math.max(105, Math.min(190, 1900 / n)), c = seat[p[0]], s = G.sense(b, p), k = 0, feet = '';
      gs.forEach(function (x) { x.felt.hidden = true; }); root.classList.add('dark'); glowTo(p[0], 0); S.sfx('lampout');
      function glowTo(i, t) { glow.style.transition = t ? 'transform ' + t + 'ms linear' : 'none'; glow.style.transform = 'translate(' + i % b.c * 100 + '%,' + (i / b.c | 0) * 100 + '%)'; }
      function go() {
        if (k >= stop) return wait(120); k++; var i = p[k], d = G.dirOf(b, p[k - 1], i), sd = k % 2 ? 11 : -11, cx = i % b.c * 100 + 50, cy = (i / b.c | 0) * 100 + 50, on = false; glowTo(i, ms);
        feet += '<g transform="translate(' + cx + ',' + cy + ') rotate(' + d * 90 + ') translate(' + sd + ',0)"><ellipse cx="0" cy="-7" rx="7.500" ry="11"/><ellipse cx="0" cy="11" rx="5.500" ry="6.500"/></g>'; foot.innerHTML = k < n || i !== p[0] ? feet : foot.innerHTML;
        gs.forEach(function (x, q) { if (q === c) { x.e.classList.toggle('out', k > 0 && k < n); return; } if (s[q].t >> k & 1) { on = true; x.e.classList.remove('hit'); void x.e.offsetWidth; x.e.classList.add('hit', 'lit'); } });
        S.sfx(on ? 'tocktick' : 'tock'); if (i === b.it) { item.classList.add('gone'); S.sfx('glint'); }
        return wait(ms).then(go);
      }
      return wait(opt.pre || 420).then(go);
    };
    B.light = function (keep) { root.classList.remove('dark'); foot.innerHTML = ''; item.classList.remove('gone'); gs.forEach(function (x) { x.e.classList.remove('lit', 'out', 'no', 'caught'); }); S.sfx('lampon'); if (!keep) { felt(); } };
    /* 어긋난 사람: 흔들고, 말과 길을 나란히 */
    B.no = function (k) { var x = gs[k]; if (!x) return; x.e.classList.add('no'); felt(); x.felt.hidden = false; if (!x.felt.textContent) x.felt.textContent = L('없음', 'none'); };
    B.caught = function (k) { gs[k].e.classList.add('caught'); };
    B.say = function (say) { o.say = say; pills(say); };
    B.kinds = function (g2) { gs.forEach(function (x, k) { x.g.k = g2[k].k; }); };
    B.unlock = function (keep) { if (path.length > 2 && path[path.length - 1] === path[0]) path.pop(); if (!keep) path = []; locked = false; paint(); };
    B.lock = function (v) { locked = v !== false; if (locked) drag = null; };
    B.clear = function () { if (locked) return; path = []; paint(); };
    B.back = function () { if (!locked && path.length > 1) cut(path.length - 2); else if (!locked && path.length) { path = []; paint(); } };
    B.set = function (p) { path = p.slice(); paint(); };
    B.path = function () { return path.slice(); };
    B.guest = function (k) { return gs[k]; };
    B.ear = function (k, on, mask) { (ears[k] || []).forEach(function (e) { e.classList.toggle('on', !!on && (mask == null || !!(mask >> e._d & 1))); }); };
    B.center = function (i) { return [(i % b.c + 0.5) / b.c, ((i / b.c | 0) + 0.5) / b.r]; };
    /* 이렇게 긋는다: 흐린 선이 자라고 손이 따라간다 → 멈추는 함수 */
    B.ghost = function (cells, q) {
      q = q || {}; if (S.fast || !root.animate || cells.length < 2) return function () {};
      var n = cells.length, on = true, sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), h = el('i', { class: 'rg-hand', 'aria-hidden': 'true' }), T = { duration: q.ms || 1700, iterations: q.loop || 6 };
      sv.setAttribute('viewBox', line.getAttribute('viewBox')); sv.setAttribute('class', 'rg-l rg-gh'); sv.innerHTML = '<polyline pathLength="100" points="' + cells.map(function (i) { return xy(i); }).join(' ') + '"/>'; h.innerHTML = HAND; root.appendChild(sv); root.appendChild(h);
      var fr = cells.map(function (i, k) { var c = B.center(i); return { left: c[0] * 100 + '%', top: c[1] * 100 + '%', offset: 0.14 + 0.66 * k / (n - 1) }; }); fr.unshift({ left: fr[0].left, top: fr[0].top, offset: 0 }); fr.push({ left: fr[n].left, top: fr[n].top, offset: 1 });
      var a = h.animate(fr, T), c2 = sv.firstChild.animate([{ strokeDashoffset: 100, offset: 0 }, { strokeDashoffset: 100, offset: 0.14 }, { strokeDashoffset: 0, offset: 0.8 }, { strokeDashoffset: 0, offset: 1 }], T); a.onfinish = stop;
      function stop() { if (!on) return; on = false; try { a.cancel(); c2.cancel(); } catch (x) {} h.remove(); sv.remove(); }
      return stop;
    };
    B.el = root; B.cell = function () { return cell; }; B.fit = fit;
    B.destroy = function () { dead = true; timers.forEach(clearTimeout); window.removeEventListener('resize', fit); if (ro) ro.disconnect(); root.remove(); };
    MYS.dev.reg('rg.board', root); B.locked = function () { return locked; };
    paint(); return B;
  };
  var FACE = { jg: 'rule', eh: 'gentle', yeon: 'bright', ju: 'cool', chef: 'joy', cha: 'sell', ch: 'polite' };
  S.ringFace = FACE;
  MYS.mods.add('ring.board');
})();
