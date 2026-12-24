/* 10분 사건부 시즌 1 — menu: 첫 화면(제목 그림 + 시작/이어 하기) · 화 고르기(줄에 걸린 짐표) · 끝 카드 · 봉투. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.run) return;
  var el = S.el, L = S.L, M = S.menu = {}, host, home, list, card;
  var TEASE = {
    1: ['2억짜리 옆에서, 2만 원짜리만 없어졌다.', 'The $15 watch is gone. The $150,000 one beside it isn’t.'],
    2: ['모두 손을 잡고 있었다. 그런데 손이 하나 남았다.', 'Everyone was holding hands. Somebody had one to spare.'],
    3: ['정확히 12분을 구웠는데, 설익었다.', 'Baked for exactly twelve minutes. Raw in the middle.'],
    4: ['별은 지각하지 않는다.', 'Stars are never late.'],
    5: ['한 번도 안 늦은 사람이, 다섯 번 늦었다.', 'The man who is never late was late five times.'],
    6: ['지금, 몇 시예요?', 'What time is it, right now?']
  };
  var FOUND = { 1: ['손목시계 하나', 'One wristwatch'], 2: ['남는 손 하나', 'One spare hand'], 3: ['닭 타이머 하나', 'One chicken timer'], 4: ['종이 한 장', 'One torn page'], 5: ['정각의 배지', 'Sharp’s badge'], 6: ['10분, 그리고 문한결', 'Ten minutes,\nand Moon Han-gyeol'] };
  M.TEASE = TEASE;
  var AT = { 1: 22 * 3600 + 50 * 60, 3: 23 * 3600 + 26 * 60, 5: 24 * 3600 };       // 끝 카드 그림 속 시계: 그 화가 끝난 시각
  function dialEl(D, ar, v) { var i = el('i', { style: { left: (D[0] - D[2]) * 100 + '%', top: (D[1] - D[2] * ar) * 100 + '%', width: D[2] * 200 + '%', height: D[2] * 200 * ar + '%', transform: D[3] ? 'scaleX(' + D[3] + ')' : 'none' } }); i.innerHTML = S.faceSvg(v, { plate: false }); return i; }
  var PIC = { 1: 'lobby', 2: 'hands', 3: 'kitchen', 4: 'sky', 5: 'slump', 6: 'stars' };   // 끝 카드 뒤 그림(그 화에서 이미 받은 것)

  function layer() { if (!host) { host = MYS.ui.layer('s1'); } return host; }
  S.host = layer;

  function btn(cls, k, kids, fn) { return el('button', { type: 'button', class: cls, 'data-k': k, onclick: function (e) { e.stopPropagation(); S.sfx('tag'); MYS.ui.vib(10); fn(); } }, kids); }
  /* ── 첫 화면 ── */
  function buildHome() {
    var d = S.save.get(), nx = S.save.next(), at = d.at, first = !Object.keys(d.ep).length && !at, epN = at ? at.ep : (nx || 1), ep = S.ep(epN), all = !nx && !at;
    var h = el('div', { class: 's1 s1-home', 'data-lang': S.lang(), style: { '--ac': '#f2b441' } });
    h.style.setProperty('--u', (Math.min(layer().clientWidth || 390, 620) / 100) + 'px');
    var art = el('div', { class: 's1-key' }); h.appendChild(art);
    S.img('bg_key').then(function (im) { if (im) { keyArt(art, im, all); art.classList.add('on'); sides(im.src); } });
    h.appendChild(el('div', { class: 's1-keyshade' }));
    h.appendChild(el('div', { class: 's1-logo' }, [el('i', { text: L('시즌 1 · 자정 10분 전', 'Season 1 · Ten to Midnight') }), el('h1', null, [el('b', { text: L('10분', 'TEN') }), el('span', { text: L('사건부', 'MINUTES') })])]));
    if (S.ring && S.ring.story) Object.keys(d.ep).forEach(function (n) { S.ring.story(+n, d.ep[n].miss); });      // 끝 카드를 못 보고 닫은 화도 계급에 쌓는다
    var rk = S.ring && S.ring.rank && S.ring.rank(), bg = S.ring && S.ring.badge && S.ring.badge();
    var pn = all && S.pencil && S.pencil.open() && S.pencil.got() < S.pencil.total;
    var main = btn('s1-go', 'go', [el('b', { text: pn ? L('빨간 연필로 다시 보기', 'Red-pencil replay') : all ? L('다시 보기', 'Play again') : first ? L('시작하기', 'Start') : L('이어 하기', 'Continue') }), el('span', { text: pn ? L('숨은 흔적 ' + S.pencil.got() + '/' + S.pencil.total, 'Hidden traces ' + S.pencil.got() + '/' + S.pencil.total) : all ? L('여섯 화 모두 해결', 'All six cases solved') : L(ep.n + '화 ', 'Ep. ' + ep.n + ' · ') + S.tx(ep) })], function () { if (all) return M.list(); go(epN, at ? { scene: at.scene, miss: at.miss, ms: at.ms, choices: at.ch } : {}); });
    var foot = el('div', { class: 's1-foot' }, [rk ? btn('s1-hook rk', 'rank', [el('b', { text: L(rk.rk.ko, rk.rk.en) }), el('i', { 'aria-hidden': 'true' }, [el('u', { style: { width: rk.rk.k * 100 + '%' } })]), el('em', null, [el('span', { text: L('되찾은 시간 ', 'Time back ') }), S.ring.dur(rk.got)])], function () { S.ring.ladder(h); }) : el('p', { class: 's1-hook', text: L('누가 10분을 훔쳐 갔다.', 'Somebody stole ten minutes.') }), main, S.ring ? btn('s1-ringb', 'ring', [el('i', { 'aria-hidden': 'true' }), el('span', null, [el('b', { text: L('한 획 도둑', 'One-Line Thief') }), el('em', { text: bg || L('훔치고, 보내고, 서로 잡기', 'Steal it, send it, catch each other') })])], function () { S.ring.home(); }) : null, el('div', { class: 's1-two' }, [
      btn('s1-sub', 'list', L('화 고르기', 'Episodes'), function () { M.list(); }),
      btn('s1-sub', 'group', L('같이 하기', 'With friends'), function () { S.group.open(); })
    ])]);
    h.appendChild(foot); if (S.ring && S.ring.wall) S.ring.wall.tell(function (t) { var m = foot.querySelector('[data-k=ring] em'); if (m) m.textContent = t; });
    MYS.dev.reg('s1.go', main); MYS.dev.reg('entry.solo', main); MYS.dev.reg('s1.list', foot.querySelector('[data-k=list]')); MYS.dev.reg('s1.ring', foot.querySelector('[data-k=ring]')); MYS.dev.reg('entry.group', foot.querySelector('[data-k=group]'));
    return h;
  }
  /* 제목 그림 속 시계는 진짜로 간다. 그런데 이 기기의 시계보다 10분 빠르다 — 6화를 풀고 나면 맞아 있다 */
  var KEY = [0.4997, 0.2663, 0.097], kbox = null, ktick = 0;
  function keyArt(art, im, right) {
    var ar = im.naturalWidth / im.naturalHeight, dial = el('div', { class: 'dial' }); kbox = el('div', { class: 'box' }, [el('img', { alt: '', src: im.src, draggable: 'false' }), dial]); art.appendChild(kbox);
    dial.style.cssText = 'left:' + (KEY[0] - KEY[2]) * 100 + '%;width:' + KEY[2] * 200 + '%;top:' + (KEY[1] - KEY[2] * ar) * 100 + '%;height:' + KEY[2] * 200 * ar + '%';
    dial.innerHTML = S.faceSvg(0, { plate: false }); kbox._ar = ar; keyFit(); clearInterval(ktick);
    function f() { if (!dial.isConnected) { clearInterval(ktick); return; } var n = new Date(); dial.querySelector('.h').innerHTML = S.hands(n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds() + (right ? 0 : 600)); }
    f(); ktick = setInterval(f, 1000);
  }
  function keyFit() { if (!kbox || !kbox.parentNode) return; var W = kbox.parentNode.clientWidth, H = kbox.parentNode.clientHeight, w = Math.max(W, H * kbox._ar); if (!W) return; kbox.style.width = w + 'px'; kbox.style.height = w / kbox._ar + 'px'; kbox.style.marginLeft = -w / 2 + 'px'; }
  window.addEventListener('resize', keyFit);
  function sides(src) { var q = S.stage.d && S.stage.d.sides; if (!q) { q = document.querySelector('.s1-sides') || el('div', { class: 's1-sides', 'aria-hidden': 'true' }); document.body.insertBefore(q, document.body.firstChild); S.stage.build(); S.stage.d.sides = q; } q.hidden = false; q.style.backgroundImage = 'url("' + src + '")'; }
  M.sides = sides;
  function drop() { [home, list, card].forEach(function (x) { if (x) x.remove(); }); home = list = card = null; listing(false); }
  function listing(b) { document.documentElement.classList.toggle('s1-listing', b); }

  M.show = function () {
    drop(); if (S.run.on) S.run.stop(); S.stage.unmount(); document.documentElement.classList.add('s1-page', 'mys-entry'); document.documentElement.classList.remove('mys-run', 's1-on');
    home = buildHome(); layer().appendChild(home); return true;
  };
  M.hide = function () { drop(); };
  M.shown = function () { return !!home; };

  function go(n, o) { drop(); S.stage.mount(layer()); S.run.start(n, o || {}); }
  M.go = go;

  /* ── 화 고르기 ── */
  M.list = function () {
    if (list) list.remove(); var d = S.save.get(), nx = S.save.next();
    list = el('div', { class: 's1 s1-list', 'data-lang': S.lang() }); list.style.setProperty('--u', (Math.min(layer().clientWidth || 390, 620) / 100) + 'px');
    list.appendChild(el('div', { class: 'h' }, [btn('s1-back', 'back', '‹', function () { if (list) { list.remove(); list = null; } listing(false); if (!home) M.show(); }), el('b', { text: L('자정 10분 전', 'Ten to Midnight') }), el('i', { text: L('여섯 화 · 한 화 3~5분', 'Six episodes · 3 to 5 min each') })]));
    var pen = S.pencil && S.pencil.open(), full = pen && S.pencil.got() === S.pencil.total;
    if (pen) list.appendChild(el(full ? 'button' : 'div', { class: 's1-penbar', type: full ? 'button' : null, 'data-k': 'pen', onclick: full ? function () { S.pencil.reward(); } : null }, [S.pencil.icon(), el('b', { text: full ? L('흔적을 다 찾았어요. 사진 뒷면 다시 보기', 'All found. Turn the photo over again') : L('다시 보다가 이상한 순간에 빨간 연필을 누르세요', 'Play one again. When something feels off, press the red pencil') }), el('em', { text: S.pencil.got() + '/' + S.pencil.total })]));
    var rows = el('div', { class: 'rows' });
    S.eps.forEach(function (ep, i) {
      var o = S.save.open(ep.n), r = d.ep[ep.n], b = btn('s1-ep' + (o ? '' : ' lock') + (ep.n === nx ? ' next' : ''), 'ep' + ep.n, [
        el('i', { class: 'n', text: String(ep.n) }), el('span', { class: 't' }, [el('b', { text: S.tx(ep), 'aria-hidden': o ? null : 'true' }), pen && S.pencil.of(ep.n).length ? el('em', { class: 'mk' }, [L('흔적', 'Traces')].concat(S.pencil.of(ep.n).map(function (o) { return el('i', { class: S.pencil.has(o.id) ? 'on' : '' }); }))) : el('em', { text: L(TEASE[ep.n][0], TEASE[ep.n][1]) })]),
        r ? el('span', { class: 'st', 'aria-label': L('추리 3점 만점에 ' + r.s + '점', r.s + ' of 3') }, [0, 1, 2].map(function (k) { return el('i', { class: k < r.s ? 'on' : '' }); })) : null,
        S.art('u_eps') ? el('span', { class: 'th', 'aria-hidden': 'true', style: { backgroundImage: 'url("' + S.url('u_eps') + '")', backgroundPosition: '0 ' + i * 20 + '%' } }) : null
      ], function () { if (!o) { S.sfx('nope'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); lockNote(b); return; } go(ep.n, {}); });
      b.style.setProperty('--ac', ep.accent); b.style.animationDelay = i * 60 + 'ms'; rows.appendChild(b); MYS.dev.reg('s1.ep' + ep.n, b);
    });
    list.appendChild(rows); layer().appendChild(list); listing(true);
  };

  /* 잠긴 화를 누르면 그 자리에서만 잠깐 알려 준다 */
  function lockNote(b) { var n = b.querySelector('.lk'); if (n) n.remove(); n = el('span', { class: 'lk', role: 'status', text: L('앞 화를 풀면 열려요', 'Solve the one before it') }); b.appendChild(n); setTimeout(function () { n.remove(); }, 1500); }

  /* ── 봉투: '무엇이 제일 마음에 걸립니까?' ── 2~4화 끝 카드에서 하고 싶은 사람만. 6화 끝 카드에서 연다 */
  var G8 = [['clock', '큰 시계', 'The great clock'], ['piano', '피아노', 'The piano'], ['vault', '금고', 'The vault'], ['cabinet', '보관장', 'The cabinet'], ['chicken', '닭', 'The chicken'], ['star', '별', 'The star'], ['ch', '회장', 'The Chairman'], ['yeon', '연', 'Yeon']];
  M.G8 = G8;
  M.envelope = envelope;
  function envelope(n) {
    return new Promise(function (ok) {
      var picked = false, sh, d = S.save.get(), g8 = G8.filter(function (g) { return (g[0] !== 'chicken' || n >= 3) && (g[0] !== 'star' || n >= 4); }); if (d.env[n]) return ok();
      sh = S.talk.sheet(L('제일 마음에 걸리는 건?', 'What bothers you most?'), [el('p', { class: 's1-envp', text: L('하나 골라 봉투에 넣어 둬요. 6화에서 엽니다.', 'Pick one and seal it. We open it in Episode 6.') }), el('div', { class: 's1-env8' + (g8.length < 7 ? ' six' : '') }, g8.map(function (g) {
        return btn('s1-g8 g-' + g[0], g[0], [icon(g[0]), el('span', { text: L(g[1], g[2]) })], function () { if (picked) return; picked = true; S.save.put(function (x) { x.env[n] = g[0]; }); sh.e.querySelector('[data-k=' + g[0] + ']').classList.add('on'); S.sfx('stamp'); setTimeout(function () { sh.close(); }, 420); });
      })), btn('s1-skip', 'skip', L('그냥 넘어가기', 'Skip'), function () { sh.close(); })], { lock: true, onclose: ok }); MYS.dev.reg('s1.envskip', sh.e.querySelector('[data-k=skip]')); MYS.dev.reg('s1.env0', sh.e.querySelector('.s1-g8'));
    });
  }
  /* 그림에서 잘라 온 작은 창 */
  var CROP = { clock: ['bg_lobby', 0.448, 0.39, 0.2], piano: ['bg_lobby', 0.67, 0.6, 0.3], vault: ['bg_lobby', 0.625, 0.53, 0.22], cabinet: ['bg_lobby', 0.13, 0.52, 0.27], star: ['bg_sky', 0.5, 0.45, 0.6], chicken: ['p_chickenpic', 0.5, 0.5, 0.9], ch: ['c_ch_1', 0.5, 0.2, 0.34], yeon: ['c_yeon_1', 0.5, 0.24, 0.36] };
  function icon(k) {
    var c = CROP[k], a = c && S.art(c[0]); if (!a) return el('i', { class: 'pic' });
    var w = c[3], ar = a.h / a.w, sz = 100 / w, px = (c[1] - w / 2) / (1 - w) * 100, hh = w / ar, py = (c[2] - hh / 2) / (1 - hh) * 100;
    var e = el('i', { class: 'pic', style: { backgroundImage: 'url("' + S.url(c[0]) + '")', backgroundSize: sz + '% auto', backgroundPosition: px + '% ' + py + '%' } });
    if (k === 'clock') { var f = el('i', { class: 'fc' }); f.innerHTML = S.faceSvg(23 * 3600 + 50 * 60, { plate: false }); e.appendChild(f); }     // 그림 속 시계 판은 비어 있다
    return e;
  }
  M.icon = icon;

  /* ── 끝 카드 ── */
  M.end = function (res) {
    var ep = S.ep(res.ep), n = res.ep, C = S.clock, wallMs = n >= 2 && n <= 5 ? res.ms * 7 / 6 : res.ms, lose = n === 5, d = S.save.get(), nx = S.ep(n + 1);
    if (S.sound && S.sound.music) S.sound.music('end', []);
    if (card) card.remove();
    card = el('div', { class: 's1 s1-endc' + (lose ? ' lose' : n === 6 ? ' fin' : ''), 'data-lang': S.lang() }); card.style.setProperty('--ac', ep.accent); card.style.setProperty('--u', (Math.min(layer().clientWidth || 390, 620) / 100) + 'px');
    var A = S.art('bg_' + PIC[n]), D = A && S.bgMeta(PIC[n]).dial, ar = A ? A.w / A.h : 1;
    if (A) card.appendChild(el('div', { class: 'pic', 'aria-hidden': 'true' }, [el('div', { class: 'in', style: { paddingBottom: 100 / ar + '%', backgroundImage: 'url("' + S.url('bg_' + PIC[n]) + '")' } }, [D ? dialEl(D, ar, AT[n] == null ? C.wall() : AT[n]) : null])]));
    var cr = S.run.mode === 'solo' && S.ring && S.ring.story ? S.ring.story(n, res.miss) : null, bar;      // 이야기와 한 획 도둑은 계급이 하나다
    if (cr) { card.appendChild(el('div', { class: 's1-rkp' + (cr.up ? ' up' : ''), role: 'status' }, [cr.up ? el('s', { text: L('승진', 'Promoted') }) : null, el('b', { text: L(cr.to.ko, cr.to.en) }), el('i', { 'aria-hidden': 'true' }, [bar = el('u', { style: { width: (cr.up ? 0 : cr.from.k * 100) + '%' } })]), el('em', { text: '+' + Math.round(cr.add / 60000) + L('분', ' min') })])); setTimeout(function () { bar.style.width = cr.to.k * 100 + '%'; }, S.fast ? 5 : 1700); }
    function row(k, b, em, cls) { return el('div', { class: 'row ' + (cls || '') }, [el('span', { text: k }), typeof b === 'string' ? el('b', { text: b }) : b, em ? el('em', null, [em.map ? em[0] : em, em.map ? el('s', { text: em[1] }) : null]) : null]); }
    var rows = [el('i', { class: 'k', text: L(n + '화', 'Episode ' + n) }), el('h2', { text: S.tx(ep) }), row(lose ? L('잃은 것', 'Lost') : L('찾은 것', 'Found'), L(FOUND[n][0], FOUND[n][1]))];
    if (n === 6) {
      /* 이 사람만의 결산: 2~5화 동안 호텔 시계가 더 센 시간(1/6) · 5화에 봉한 시각 · 2~4화에 봉한 의심 */
      var ex = 0, k, got = [], knew = 0; for (k = 2; k <= 5; k++) { if (d.ep[k]) ex += d.ep[k].ms / 6; if (d.env[k]) { got.push(d.env[k]); if (!knew && (d.env[k] === 'clock' || d.env[k] === 'piano')) knew = k; } }
      if (ex > 1000) rows.push(row(L('되찾은 시간', 'Given back'), C.dur(ex), L('벽시계가 빨리 간 만큼', 'what the clocks ran ahead')));
      if (d.guess != null && isFinite(d.guess)) { var gv = d.guess < 43200 ? d.guess + 86400 : d.guess, ga = d.guessAt || 23 * 3600 + 42 * 60, gt = C.fmt(ga, false), df = Math.round(Math.abs(gv - ga) / 60); rows.push(row(L('5화의 봉투', 'Envelope'), C.fmt(gv).slice(0, 5), df ? [L('진짜는 ' + gt, 'real: ' + gt), L(' · ' + df + '분 차이', ' · off by ' + df)] : L('진짜 ' + gt + '. 딱 맞혔어요', 'spot on'))); }
      if (got.length) rows.push(row(L('걸렸던 것', 'Hunches'), el('b', { class: 'ics' }, got.map(function (g) { var i = icon(g); if (g === 'clock' || g === 'piano') i.classList.add('hit'); return i; })), knew ? L(knew + '화에 눈치챔', 'right in ep. ' + knew) : '', 'hun'));
    } else if (res.pencil) { var ph = [], pi; for (pi = 0; pi < res.pencil.n; pi++) ph.push(el('i', { class: pi < res.pencil.got ? 'on' : '' })); rows.push(row(L('숨은 흔적', 'Traces'), el('b', { class: 'tr' }, ph), res.pencil.hint ? L('놓친 곳: ', 'Missed: ') + res.pencil.hint : L('다 찾았어요', 'All found'))); }
    else rows.push(row(L('걸린 시간', 'Time taken'), el('b', { class: 'tm', text: C.dur(wallMs) }), L('호텔 시계로', 'hotel time')));
    rows.push(row(L('추리', 'Deduction'), el('b', { class: 'dots' }, [0, 1, 2].map(function (i) { return el('i', { class: i < res.stars ? 'on' : '', style: { animationDelay: 0.35 + i * 0.16 + 's' } }); })), res.miss ? L('헛다리 ' + res.miss + '번', res.miss + ' wrong turn' + (res.miss > 1 ? 's' : '')) : L('한 번에 다 맞혔어요', 'Flawless')));
    if (n === 6) rows.push(el('p', { class: 'ps', text: L('첫 화면의 시계도 10분 빨랐어요. 이제 맞아요.', 'The clock on the title screen was ten minutes fast, too. Not anymore.') }));
    if (n >= 2 && n <= 4 && !res.pencil) { var hu = btn('s1-hunch', 'hunch', [], function () { if (!S.save.get().env[n]) envelope(n).then(paint); }), paint = function () { var v = S.save.get().env[n]; hu.textContent = ''; hu.classList.toggle('done', !!v); hu.appendChild(v ? icon(v) : el('i', { class: 'en' })); hu.appendChild(el('span', { text: v ? L('봉해 뒀어요. 6화에서 열어요', 'Sealed. We open it in Episode 6') : L('6화에 열 의심 하나 봉하기', 'Seal one hunch for Ep. 6') })); }; paint(); rows.push(hu); MYS.dev.reg('s1.hunch', hu); G8.forEach(function (g) { if (CROP[g[0]]) S.img(CROP[g[0]][0]); }); }
    rows.push(el('i', { class: 's1-stampx', text: lose ? L('미해결', 'UNSOLVED') : L('해결', 'SOLVED') }));
    card.appendChild(el('div', { class: 'pap' }, rows));
    var bs = el('div', { class: 'bs' }), pen = !nx && S.pencil && S.pencil.open();
    if (nx) { var b = btn('s1-go', 'next', [el('b', { text: L('다음 화', 'Next episode') }), el('span', { text: L(TEASE[n + 1][0], TEASE[n + 1][1]) })], function () { go(n + 1, {}); }); bs.appendChild(b); MYS.dev.reg('s1.next', b); }
    else if (S.ring) bs.appendChild(btn('s1-go', 'ring', [el('b', { text: L('이번엔 내가 훔칠 차례', 'Now you be the thief') }), el('span', { text: L('한 획 도둑 · 날마다 새 사건', 'One-Line Thief · new cases daily') })], function () { S.ring.home(); }));
    else bs.appendChild(btn('s1-go', 'share', [el('b', { text: L('친구도 풀어 보게 하기', 'Dare a friend') }), el('span', { text: L('줄거리는 안 새요', 'No spoilers inside') })], function () { share(res); }));
    if (nx || S.ring) bs.appendChild(el('div', { class: 's1-two' }, [btn('s1-sub', 'share', L('친구에게 보내기', 'Send to a friend'), function () { share(res); }), btn('s1-sub' + (pen ? ' pen' : ''), 'home', pen ? [S.pencil.icon(), el('span', null, [el('b', { text: L('빨간 연필', 'Red pencil') }), el('i', { text: L('숨은 흔적 ', 'Traces ') + S.pencil.got() + '/' + S.pencil.total })])] : L('목록으로', 'Episodes'), function () { M.show(); M.list(); })]));
    else bs.appendChild(btn('s1-sub pen', 'home', S.pencil && S.pencil.open() ? [S.pencil.icon(), el('span', null, [el('b', { text: L('빨간 연필로 다시 보기', 'Red-pencil replay') }), el('i', { text: L('숨은 흔적 ' + S.pencil.got() + '/' + S.pencil.total, 'Hidden traces ' + S.pencil.got() + '/' + S.pencil.total) })])] : L('목록으로', 'Episodes'), function () { M.show(); M.list(); }));
    card.appendChild(bs); layer().appendChild(card); listing(true); S.sfx('stamp'); MYS.dev.reg('s1.endcard', card);
  };
  function share(res) {
    var ep = S.ep(res.ep), url = location.origin + '/games/mystery/', t = L('10분 사건부 ' + res.ep + '화 「' + ep.ko + '」 ' + (res.miss ? '헛다리 ' + res.miss + '번 만에' : '한 번에') + ' 풀었어요. ' + TEASE[res.ep][0], 'I solved episode ' + res.ep + ' of the Ten-Minute Casebook, “' + ep.en + '”' + (res.miss ? '' : ' without a single mistake') + '. ' + TEASE[res.ep][1]);
    if (navigator.share) { navigator.share({ title: L('10분 사건부', 'Ten-Minute Casebook'), text: t, url: url }).catch(function () {}); return; }
    try { navigator.clipboard.writeText(t + ' ' + url).then(function () { var b = card && card.querySelector('[data-k=share]'), q = b && (b.querySelector('b') || b); if (q) { var o = q.textContent; q.textContent = L('복사했어요', 'Copied'); setTimeout(function () { q.textContent = o; }, 1600); } }, function () {}); } catch (e) {}
  }

  /* 부팅: 새 시즌이 첫 화면이다. 방 링크(?r=)로 온 사람은 방 쪽이 맡는다 */
  var old = MYS.entry && MYS.entry.show; MYS.entry = MYS.entry || {}; MYS.entry.legacy = old;
  MYS.entry.show = function () {
    var m = /[?&]s1=(\d)(?::(\w+))?/.exec(location.search), t = /[?&]toy=(\w+)/.exec(location.search);
    if (MYS.dev.on && m) { go(+m[1], { scene: m[2] || null, toy: t ? t[1] : null, mode: 'dev', onend: function (r) { M.end(r); } }); return true; }
    M.show(); if (S.group && S.group.linkCode() && !S.group.on() && home) S.group.joining(home);
    return true;
  };
  MYS.bus.on('lang', function () { if (list) { M.list(); } else if (home) M.show(); });
  MYS.mods.add('s1.menu');
})();
