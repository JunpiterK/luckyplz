/* 10분 사건부 「한 획 도둑」 — play: 첫 화면 · 잡기 · 훔치기 · 결과 · 링크 · 등급. 판은 82, 규칙은 80, 부호·점수는 81.
   같이 하기(84)는 여기의 S.ring.solve / S.ring.steal 두 화면만 빌려 쓴다. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1, G = MYS && MYS.ringRules, K = MYS && MYS.ringCode; if (!S || !G || !K || !S.ringBoard || !S.menu) return;
  var el = S.el, L = S.L, Q = S.ring = {}, TT = MYS.ringText || {}, cur = null, KEY = 'lp_mys_ring';
  function tx(p) { return Array.isArray(p) ? L(p[0], p[1]) : ''; }
  var tipN = 0;                                                // 요령은 쉬운 것부터 차례로(판이 바뀌어도 이어서)
  /* 주머니: 같은 사람의 말은 다 한 번씩 나온 뒤에야 다시 나온다(카드마다 같은 자백이 되풀이돼 안 읽게 됐다) */
  var bags = {}, confessed = null;
  function bag(k, a) {
    if (!a || !a.length) return ''; var b = bags[k]; if (!b) b = bags[k] = { q: [], z: -1 };
    if (!b.q.length) { b.q = a.map(function (_, i) { return i; }); for (var i = b.q.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = b.q[i]; b.q[i] = b.q[j]; b.q[j] = t; } if (b.q.length > 1 && b.q[b.q.length - 1] === b.z) b.q.unshift(b.q.pop()); }
    b.z = b.q.pop(); return tx(a[b.z]);
  }
  function confess(w) { return bag(w, TT.caught && TT.caught[w]) || L('…들켰네요.', '…You got me.'); }
  function any(a, k) { return a && a.length ? tx(a[(k == null ? Math.floor(Math.random() * a.length) : k) % a.length]) : ''; }
  function track(n, p) { try { if (window.lpTrack) window.lpTrack(n, p); else if (window.LpStat && window.LpStat.ev) window.LpStat.ev(n, p); } catch (e) {} }

  /* ══ 이 기기의 기록 ══ */
  function blank() { return { v: 1, got: 0, stole: 0, night: 1, tut: 0, seen: {}, day: {}, streak: 0, last: 0, made: {}, hit: {}, foe: {}, name: '', hold: {}, id: Math.floor(Math.random() * 1679616 + 1679616).toString(36).slice(-4) }; }
  var mem = null, stuck = false;                                             // 저장이 막힌 기기(사생활 보호 창·꽉 참)에서는 이번 방문 동안만 기억한다
  var St = Q.store = {
    get: function () { if (stuck && mem) return mem; var d = MYS.store.get(KEY, null); return d && d.v === 1 && d.day && d.made ? d : mem || (mem = blank()); },
    put: function (fn) { var d = St.get(); fn(d); mem = d; stuck = MYS.store.set(KEY, d) === false; return d; }
  };
  /* 풀다 만 사건은 쓴 시간과 헛다리를 들고 있는다: 새로고침·나갔다 오기로 시계가 되감기지 않게 */
  function held(k) { var h = St.get().hold; return h && h[k] || {}; }
  function holder(k) { return function (x) { St.put(function (d) { var h = d.hold || (d.hold = {}), o = h[k] || { ms: 0, miss: 0 }; delete h[k]; h[k] = { ms: Math.max(o.ms, x.ms | 0), miss: Math.max(o.miss, x.miss | 0) }; trim(h, 12); }); }; }
  function unhold(k) { St.put(function (d) { if (d.hold) delete d.hold[k]; }); }

  /* ══ 판 만들기 ══ 폰에서는 몇 초가 걸리는 판이 있다 → 따로 도는 일꾼(Worker)이 미리 만들어 둔다. 일꾼을 못 쓰면 그 자리에서 만든다 */
  var bank = {}, wk = null, asks = {};
  function qk(q) { return q.seed + ':' + q.lv; }
  function save0(k, z) { bank[k] = z ? JSON.stringify(z) : ''; trim(bank, 12); var a = asks[k]; delete asks[k]; if (a) a.forEach(function (f) { f(); }); }
  function worker() {
    if (wk !== null) return wk; wk = false;
    try {
      var src = ['80-ring-rules.js', '81-ring-code.js'].map(function (n) { return [].slice.call(document.scripts).filter(function (s) { return !s.src && s.textContent.lastIndexOf('/* ── ' + n, 0) === 0; })[0].textContent; }).join('\n;');
      var w = new Worker(URL.createObjectURL(new Blob(['self.MYS={};\n' + src + '\n;onmessage=function(e){var z=null;try{z=self.MYS.ringCode.make(e.data)}catch(x){}postMessage([e.data.seed+":"+e.data.lv,z])};'], { type: 'text/javascript' })));
      w.onmessage = function (e) { save0(e.data[0], e.data[1]); }; w.onerror = function () { wk = false; Object.keys(asks).forEach(function (k) { var a = asks[k]; delete asks[k]; a.forEach(function (f) { f(); }); }); }; wk = w;
    } catch (e) { wk = false; }
    return wk;
  }
  function make(q) { var k = qk(q); if (bank[k] == null) save0(k, K.make(q)); return bank[k] ? JSON.parse(bank[k]) : null; }
  function ahead(list) { var w = worker(); if (w) list.forEach(function (q) { var k = qk(q); if (bank[k] == null && !asks[k]) { asks[k] = []; w.postMessage(q); } }); }
  /* 여러 판을 한꺼번에: 다 되면 fn(판들). 일꾼이 없으면 한 판씩 쉬어 가며 */
  function many(qs, fn) { var n = qs.length; function one() { if (--n < 1) fn(qs.map(make)); } if (!n) { fn([]); return; } if (worker()) { ahead(qs); qs.forEach(function (q) { var k = qk(q); if (bank[k] != null) setTimeout(one, 0); else asks[k].push(one); }); } else (function step(i) { setTimeout(function () { if (i < qs.length) make(qs[i]); one(); if (i + 1 < qs.length) step(i + 1); }, 20); })(0); }
  /* 다 된 판이면 바로, 아니면 '불 끄는 중…' 을 보이고 기다린다 */
  function withCase(q, fn) {
    var k = qk(q); if (bank[k] != null) { fn(make(q)); return; } var here = cur, over = false, v = el('div', { class: 's1 rg-dim', 'data-lang': S.lang(), role: 'status' }, el('b', { text: L('불 끄는 중…', 'Lights out…') })), t;
    function go() { if (over) return; over = true; clearTimeout(t); v.remove(); if (cur === here) fn(make(q)); } size(v); S.host().appendChild(v); if (worker()) { ahead([q]); if (asks[k]) asks[k].push(go); else go(); t = setTimeout(go, 9000); } else t = setTimeout(go, 40);
  }
  function trim(o, n) { var k = Object.keys(o); while (k.length > n) delete o[k.shift()]; }
  Q.today = function () { return K.dayOf(new Date()); };
  /* 되찾은 시간을 적고 등급이 올랐는지 */
  function credit(ms) { var a = carry ? carry.was : St.get().got, d = St.put(function (x) { x.got += ms; }), r0 = K.rank(a), r1 = K.rank(d.got); carry = null; return { add: ms, was: a, now: d.got, from: r0, to: r1, up: r1.i > r0.i }; }
  /* 계급은 하나다: 이야기 한 화를 처음 풀면 그만큼 되찾은 시간이 쌓인다(헛다리만큼 준다). 5화는 잃는 화라 없고 마지막 화는 두 배 → 헛다리 없이 다 풀면 딱 1시간 = '야간 당직' */
  Q.story = function (n, miss) { var d = St.get(); if (d.ep && d.ep[n]) return null; St.put(function (x) { x.ep = x.ep || {}; x.ep[n] = 1; }); return n === 5 ? null : credit(Math.max(K.back(0, miss || 0), 180000) * (n === 6 ? 2 : 1)); };
  function myRk() { return K.rank(St.get().got).i; }
  function myHk() { return K.rank(Q.stole(), K.HANDS).i; }
  /* 남이 보낸 링크에 적힌 그 사람의 계급: ' · 빠른 손 민수' */
  function titled(i, tab, by) { var r = i && tab[i]; return r ? ' · ' + L(r[1], r[2]) + (by ? ' ' + by : '') : ''; }
  Q.rank = function () { var d = St.get(); return d.got ? { got: d.got, rk: K.rank(d.got) } : null; };
  /* 게임 첫 화면의 '한 획 도둑' 단추에 적는 오늘의 한 줄(해 본 사람에게만) */
  Q.badge = function () { var w = Q.wall && Q.wall.badge(); if (w) return w; var d = St.get(), n = Q.today(), dn = d.day[n] ? d.day[n].r.length : 0, st = d.streak > 0 && d.last >= n - 1 ? d.streak : 0; if (!d.tut) return null; return dn > 2 ? L('오늘 세 판 끝' + (st > 1 ? ' · ' + st + '일째' : ' · 내일 새 판'), 'Tonight’s three done' + (st > 1 ? ' · day ' + st : '')) : L('오늘의 어둠 ' + dn + '/3' + (st ? ' · ' + (st + (d.last === n ? 0 : 1)) + '일째 도전' : ''), 'Tonight’s Dark ' + dn + '/3' + (st ? ' · day ' + (st + (d.last === n ? 0 : 1)) : '')); };
  function dur(ms) { var s = Math.max(0, Math.floor(ms / 1000 + 0.02)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? L(h + '시간 ' + m + '분', h + 'h ' + m + 'm') : m ? L(m + '분 ' + s % 60 + '초', m + 'm ' + s % 60 + 's') : L(s + '초', s + 's'); }
  function mmss(ms) { var s = Math.max(0, Math.ceil(ms / 1000 - 0.001)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + s % 60; }
  Q.dur = tidy;

  /* ══ 말 ══ */
  var NUM = [['', ''], ['한 번', 'once'], ['두 번', 'twice'], ['세 번', 'three times'], ['네 번', 'four times'], ['다섯 번', 'five times'], ['여섯 번', 'six times'], ['일곱 번', 'seven times']], SIDE = [['위쪽', 'above'], ['오른쪽', 'right'], ['아래쪽', 'below'], ['왼쪽', 'left']];
  function join(a) { return L(a.join(', '), a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0]); }
  function words(k, v) {
    if (k === 't') return join(G.list(v).map(function (i) { return L(i + '초', i + 's'); }));
    if (k === 'd') return join([3, 0, 2, 1].filter(function (i) { return v >> i & 1; }).map(function (i) { return tx(SIDE[i]); }));
    if (k === 'n') return tx(NUM[v] || [v + '번', v + ' times']);
    return L(v + '초', 'second ' + v);
  }
  var BASE = { q: ['아무도 안 지나갔어요.', 'Nobody passed me.'], t: ['{v}. 바로 옆이었어요.', '{v}. Right next to me.'], d: ['{v}. 그쪽이었어요.', '{v}. That side.'], n: ['{v} 스쳤어요.', 'Brushed {v}.'], f: ['{v}째가 처음이에요.', 'First at {v}.'], l: ['{v}째가 마지막이에요.', 'Last at {v}.'] };
  function said(g, v) { var t = TT.say && TT.say[g.w] || {}, k = v ? g.k : 'q'; return tx(t[k] || BASE[k]).replace('{v}', v ? words(g.k, v) : '').replace(/^[a-z]/, function (c) { return c.toUpperCase(); }); }
  function nameOf(w) { return S.tx(S.meta.who[w]); }
  function itemOf(cs) { return tx((TT.items || [])[(cs.im | 0) % S.ringItems]) || L('시계', 'the watch'); }
  function roomOf(cs) { var r = TT.rooms || [['로비', 'the lobby']]; return tx(r[(cs.th | 0) % r.length]); }

  /* ══ 화면 뼈대 ══ */
  function size(e) { e.style.setProperty('--u', (Math.min(S.host().clientWidth || 390, 620) / 100) + 'px'); }
  function mount(host, cls, kids) { var e = el('div', { class: 's1 rg ' + cls, 'data-lang': S.lang() }, kids); size(e); host.appendChild(e); return e; }
  function btn(cls, k, kids, fn) { var b = el('button', { type: 'button', class: cls, 'data-k': k, onclick: function (e) { e.stopPropagation(); if (b.disabled) return; S.sfx('tag'); MYS.ui.vib(10); fn(b); } }, kids); MYS.dev.reg('rg.' + k, b); return b; }
  function big(k, b, s, fn) { return btn('s1-go', k, [el('b', { text: b }), s ? el('span', { text: s }) : null], fn); }
  function sub(k, t, fn) { return btn('s1-sub', k, t, fn); }
  function page(run) { var c = document.documentElement.classList, u = S.url('bg_curtain'); if (u && S.menu.sides && window.innerWidth > 700) S.menu.sides(u); c.add('s1-page', 'mys-run', 's1-listing'); c.remove('mys-entry', 's1-on'); if (run && S.sound) S.sound.music('60', []); }
  function drop() { if (cur) { var q = cur; cur = null; if (q.stop) q.stop(); else if (q.remove) q.remove(); } }
  var hide0 = S.menu.hide, own = false;
  S.menu.hide = function () { hide0(); if (!own) drop(); };                  // 방이 시작되면 첫 화면과 함께 여기 화면도 걷힌다
  var menu0 = S.menu.show;                                                    // 한 획 도둑 첫 화면 위에서 방을 열었다 닫으면 그 자리로 돌아온다
  S.menu.show = function () { if (cur && cur.classList && cur.classList.contains('rg-home')) { if (!(S.group && S.group.on())) page(); return true; } return menu0(); };
  function show(x) { drop(); own = true; S.menu.hide(); own = false; cur = x; page(); return x; }
  function leave() { drop(); document.documentElement.classList.remove('s1-listing'); if (S.sound) S.sound.music('off'); S.menu.show(); }
  function sheet(host, title, kids, o) {
    o = o || {}; var e = el('div', { class: 's1-sheet mys-sheet rg-sheet ' + (o.cls || ''), role: 'dialog', 'aria-label': title }, [el('div', { class: 'in' }, [el('div', { class: 'h' }, [el('b', { text: title }), o.lock ? null : el('button', { type: 'button', class: 'x', 'aria-label': L('닫기', 'Close'), onclick: function (ev) { ev.stopPropagation(); close(); } }, '✕')]), el('div', { class: 'body' }, kids)])]);
    function close() { if (!e) return; var q = e; e = null; q.classList.add('leave'); setTimeout(function () { q.remove(); }, 200); if (o.onclose) o.onclose(); }
    e.addEventListener('click', function (ev) { ev.stopPropagation(); if (ev.target === e && !o.lock) close(); }); host.appendChild(e); S.sfx('paper'); return { e: e, close: close };
  }

  /* 계급표: 왼쪽은 잡는 쪽(이야기와 함께 쌓인다), 오른쪽은 훔치는 쪽 */
  function tidy(ms) { return dur(ms).replace(/ 0(초|분|s|m)$/, ''); }
  function hm(m) { return m < 60 ? L(m + '분', m + 'm') : L(m / 60 + '시간', m / 60 + 'h'); }
  Q.ladder = function (host) {
    function col(tab, ms, head, cls) {
      var at = K.rank(ms, tab).i; return el('div', { class: 'col ' + cls }, [el('div', { class: 'top' }, [el('span', { text: head }), el('b', { text: ms ? tidy(ms) : L('아직 없음', 'None yet') })])].concat(tab.map(function (r, i) {
        return el('div', { class: 'st' + (i === at ? ' me' : i < at ? ' was' : '') }, [el('b', { text: L(r[1], r[2]) }), el('em', { text: i === at ? L('지금', 'You') : i < at ? '' : i === at + 1 ? tidy(Math.ceil((r[0] * 60000 - ms) / 60000) * 60000) + L(' 남음', ' to go') : hm(r[0]) })]);
      }).reverse()));
    }
    track('ring_ladder'); return sheet(host, L('계급표', 'Ranks'), [el('div', { class: 'rg-lad' }, [col(K.RANKS, St.get().got, L('되찾은 시간', 'Time back'), 'a'), col(K.HANDS, Q.stole(), L('훔친 시간', 'Stolen'), 'b')]), el('p', { class: 'lg', text: L('이야기를 풀거나 도둑을 잡으면 왼쪽이, 내 사건에서 친구가 헤매면 오른쪽이 올라요.', 'Solve the story or catch thieves to climb the left. Friends lost in your cases lift the right.') })], { cls: 'lad' });
  };

  var BG = ['bg_lobby', 'bg_kitchen', 'bg_roof', 'bg_curtain', 'bg_curtain', 'bg_lobby'];
  /* ══ 놀이 화면의 공통 틀: 윗줄 · 어둠의 길이 · 판 · 말 한 줄 · 아랫줄 ══ */
  function frame(host, o, night) {
    var F = {}, b = o.b || o.cs.b;
    F.clk = el('b', { class: 'ck', role: 'timer' }); F.pen = el('i', { class: 'pen', 'aria-hidden': 'true' });
    F.pips = el('span', { class: 'pp', 'aria-hidden': 'true' }); F.len = el('b'); F.st = el('div', { class: 'rg-st' }); F.txt = el('p', { role: 'status' }); F.face = el('span', { class: 'fc' }); F.nm = el('i', { class: 'nm' }); F.art = el('i', { class: 'ar', 'aria-hidden': 'true' }); F.bb = el('div', { class: 'bb' }, [F.face, el('div', { class: 'tx' }, [F.nm, F.txt])]); F.sayE = el('div', { class: 'rg-say' }, [F.art, F.bb]); F.bot = el('div', { class: 'rg-bot' }); F.bg = el('i', { class: 'rg-bg', 'aria-hidden': 'true' });
    F.back = btn('rg-ib', 'back', '‹', function () { o.onQuit(); }); F.back.setAttribute('aria-label', L('나가기', 'Leave'));
    F.root = mount(host, (night ? 'steal' : 'solve') + (o.room ? ' room' : ''), [F.bg,
      el('div', { class: 'rg-top' }, [F.back, el('div', { class: 't' }, [el('b', { text: o.title || '' }), el('i', { text: o.sub || '' })]), el('div', { class: 'rg-clk' }, [F.pen, F.clk])]),
      F.sayE, el('div', { class: 'rg-dk' }, [F.len, F.pips]), F.st, F.bot]);
    var bg = S.url(BG[((o.cs ? o.cs.th : o.th) | 0) % BG.length]); if (bg) F.bg.style.backgroundImage = 'url("' + bg + '")';
    /* 판에 필요한 만큼만 주고, 남는 높이는 말하는 사람이 쓴다 */
    F.lay = function () { size(F.root); var W = F.root.clientWidth, q = Math.min((W - (W < 360 ? 26 : 36)) / b.c, 92); F.st.style.flexBasis = Math.ceil(q * b.r) + 2 + 'px'; var h = F.sayE.clientHeight; F.root.classList.toggle('big', h >= 122); F.sayE.style.setProperty('--h', h + 'px'); };
    window.addEventListener('resize', F.lay); F.off = function () { window.removeEventListener('resize', F.lay); };
    F.dark = function (n, max) { F.len.textContent = night ? L('어둠 최대 ' + max + '초', 'Dark: up to ' + max + 's') : L('어둠 ' + n + '초', n + 's of dark'); F.pips.textContent = ''; for (var i = 0; i < (night ? max : n); i++) F.pips.appendChild(el('i')); };
    F.dark(b.L, b.L);
    /* 쓴 걸음 · 돌아가는 데 드는 걸음 */
    F.steps = function (p) { var k = F.pips.children, u = p ? p.used : 0, h = p ? p.home : 0, late = u + h > b.L; for (var i = 0; i < k.length; i++) k[i].className = i < u ? 'u' : i < u + h ? 'h' : ''; F.pips.classList.toggle('late', late && u > 0); };
    F.say = function (who, t, ex, cls, why) {
      ex = ex || (who === 'bom' ? 'smile' : S.ringFace[who]); var key = who + ex, w = S.meta.who[who];
      if (F.who !== key) { var id = S.whoArt(who, ex), same = F.w === who; F.who = key; F.w = who; F.face.textContent = ''; F.face.appendChild(S.bust(who, ex, 0.46)); F.nm.textContent = nameOf(who); F.nm.style.color = w.c; S.img(id).then(function (im) { if (F.who !== key || !im) return; F.art.style.backgroundImage = 'url("' + im.src + '")'; if (!same) { F.art.classList.remove('go'); void F.art.offsetWidth; F.art.classList.add('go'); } }); }
      F.txt.textContent = t; if (why) F.txt.appendChild(el('em', { class: 'why', text: why })); F.sayE.className = 'rg-say ' + (cls || ''); F.bb.classList.remove('in'); void F.bb.offsetWidth; F.bb.classList.add('in');
    };
    F.lose = function (t) { F.pen.textContent = t; F.pen.classList.remove('on'); void F.pen.offsetWidth; F.pen.classList.add('on'); };
    F.board = function (x) { F.lay(); F.B = S.ringBoard(F.st, x); F.lay(); return F.B; };
    return F;
  }
  /* 이대로면 제자리로 못 돌아온다: 막대가 붉어진 까닭을 한 번 말해 준다(길을 줄이면 다시) */
  function far(F, i, st) { if (!i.late) { st.far = 0; return false; } if (i.add && !st.far) { st.far = 1; F.say('bom', tx(TT.bom.far), 'serious'); } return true; }
  /* 보이는 동안만 가는 시계 */
  function watch(ms) { var a = ms || 0, t = 0, on = false; return { go: function () { if (!on) { on = true; t = performance.now(); } }, stop: function () { if (on) { a += performance.now() - t; on = false; } }, ms: function () { return a + (on ? performance.now() - t : 0); }, on: function () { return on; } }; }

  /* ══ 잡기 ══ o: { cs, thief, title, sub, stake, left, room, by, tut, ms, miss, onDone({ok,ms,miss,thief}), onQuit, onMiss } */
  Q.solve = function (host, o) {
    var cs = o.cs, b = cs.b, stake = o.stake || K.STAKE, miss = o.miss | 0, W = watch(o.ms), dead = false, over = false, at = 0, seen = {}, busy = false, tk = 0, thief = o.thief, F, B, tutN = 0, tutT = 0, stopF = null;
    if (thief == null) { var ch = K.check(cs); thief = ch.ok ? ch.thief : -1; }
    F = frame(host, Object.assign({}, o, { onQuit: function () { if (o.onQuit) o.onQuit({ ms: W.ms(), miss: miss }); } }));
    var era = btn('rg-b2', 'erase', L('지우기', 'Erase'), function () { B.clear(); });
    B = F.board({ b: b, say: cs.say, im: cs.im, path: function (p, i) { clearTimeout(lift.t); F.steps(i); if (i.add && i.used === 1) { stopTut(); if (o.tut && !busy) go(); if (o.tut && !seen.rule) { seen.rule = 1; F.say('bom', tx(TT.bom.go), 'grin'); } } if (!far(F, i, seen) && o.tut && i.add && B) teach(); era.disabled = !p.length; }, bump: bump, close: close, guest: tell, lift: o.tut ? function () { clearTimeout(lift.t); lift.t = setTimeout(lift, S.fast ? 5 : 1200); } : null });
    var hint = btn('rg-b2', 'hint', L('요령', 'Tip'), tip), rule = btn('rg-b2', 'rule', L('규칙', 'Rules'), function () { rules(F.root, hold()); });
    era.disabled = true; F.bot.appendChild(era); if (!o.room) F.bot.appendChild(hint); F.bot.appendChild(rule);
    function left() { return o.left ? Math.min(stake, o.left()) - K.fine(miss, stake) : stake - K.lost(W.ms(), miss, stake); }
    function tick() { if (dead) return; var l = left(); F.clk.textContent = mmss(l); F.clk.classList.toggle('low', l < stake * 0.2); if (o.left && l <= 0 && !busy) { fin(false); } else if (W.on() && Date.now() - at > 1000) keep(); }
    function keep(m) { at = Date.now(); if (!over && !dead && !o.left && o.onHold) o.onHold({ ms: Math.round(W.ms()), miss: m == null ? miss : m }); }
    var mq = window.matchMedia ? window.matchMedia('(orientation:landscape) and (max-height:500px) and (hover:none)') : null; function away() { return document.hidden || !!(mq && mq.matches && !o.left); }
    function go() { if (away()) W.was = 1; else W.go(); }
    function hold() { var w = W.on(); W.stop(); return function () { if (w && !dead && !busy) go(); }; }
    function tell(i) { clearTimeout(lift.t); var g = b.g[i]; F.say(g.w, said(g, cs.say[i])); B.ear(i, true, g.k === 'd' ? cs.say[i] : 15); clearTimeout(tell.t); tell.t = setTimeout(function () { if (!dead) b.g.forEach(function (_, k) { B.ear(k, false); }); }, 1300); }
    /* 이미 못 돌아올 만큼 갔으면 벽·밟은 칸 이야기보다 그 말이 먼저다 */
    function stuck(why) { return (why === 'wall' || why === 'twice' || why === 'late') && B && B.el.classList.contains('late'); }
    function bump(why) { var m = { empty: any(TT.bom && [TT.bom.empty]) || L('빈손이에요. 물건을 지나야 해요.', 'Empty-handed. Go over the item.'), late: any(TT.bom && [TT.bom.late]) || L('불이 켜지기 전에 못 돌아와요.', 'Too late. The lights come back.'), seat: L('손님 자리에서 시작해요.', 'Start from one of the guests.'), twice: L('밟은 칸은 다시 못 밟아요.', 'No square twice.'), wall: o.tut && !seen.wall && tx(TT.bom.wall), furn: tx(TT.bom.wall) }[why]; if (stuck(why)) { F.say('bom', tx(TT.bom.far), 'serious'); return; } if (why === 'wall') seen.wall = 1; if (m) { seen.at = performance.now(); F.say('bom', m, 'smile'); } if (why === 'seat') B.el.classList.add('ask'); }
    function lift() { if (dead || busy || !B || B.path().length < 2) return; var left = S.fast ? 0 : 4000 - (performance.now() - (seen.at || -9999)); if (left > 0) { clearTimeout(lift.t); lift.t = setTimeout(lift, left); return; } var c = B.el.classList, k = c.contains('late') ? 'far' : c.contains('goal') ? 'home' : 'loot'; F.say('bom', tx(TT.bom[k]), k === 'far' ? 'serious' : 'smile'); }
    function tip() {                                                          // 지금 그은 선의 문제부터, 없으면 일반 요령(쉬운 것부터)
      var t = TT.bom && TT.bom.tips || [], r = B.el.querySelector('.ft.bad:not([hidden])'); if (B.el.classList.contains('late')) { F.say('bom', tx(TT.bom.far), 'serious'); return; } if (r) { F.say('bom', whoIn('off', r), 'serious'); return; }
      F.say('bom', any(t, tipN++) || L('제일 늦은 초부터 보세요.', 'Start with the latest second.'), 'grin'); }
    function whoIn(k, ft) { return tx(TT.bom[k]).replace('{who}', nameOf(ft.closest('.rg-g').getAttribute('data-w'))); }
    function close(p) {
      var res = G.judge(b, cs.say, p); busy = true; W.stop(); stopTut(); if (!res.ok) { keep(miss + 1); if (o.onMiss) o.onMiss(miss + 1); /* 재연 도중에 나가도 헛다리는 헛다리 */ } F.root.classList.add('re');
      B.replay(p, res, { ms: o.tut && !miss ? 240 : 0 }).then(function () {
        if (dead) return; if (res.ok) { win(); return; }
        miss++; var g = b.g[res.who], v = cs.say[res.who], got = G.tell(g.k, G.sense(b, p)[res.who]), more = g.k === 't' ? got >> res.t & 1 : g.k === 'd' ? got & ~v : g.k === 'n' ? got > v : !v || got && (g.k === 'f' ? got < v : got > v), n = TT.nope && TT.nope[g.w], t = n && any(more ? n.extra : n.miss);
        S.sfx('nope'); MYS.ui.vib(40); B.light(true); B.no(res.who); F.say(g.w, t || (more ? L('아닌데요. 그때 옆에 아무도 없었어요.', 'No. Nobody was there then.') : L('아닌데요. 그때 누가 지나갔어요.', 'No. Somebody did pass me.')), null, 'no', L('내 말 ' + S.ringTag(g.k, v) + ' · 이 길 ' + S.ringTag(g.k, got), 'Said ' + S.ringTag(g.k, v) + ' · got ' + S.ringTag(g.k, got))); F.lose(L('헛다리 ', 'Miss ') + '−' + mmss(miss * stake / 10)); tick();
        return pause(1500).then(function () { if (dead) return; B.light(); B.unlock(true); F.root.classList.remove('re'); busy = false; if (left() > 0 || !o.left) go(); });
      });
    }
    function pause(ms) { return new Promise(function (ok) { setTimeout(ok, S.fast ? 20 : ms); }); }
    function win() { S.sfx('sting'); B.light(true); B.caught(thief); MYS.ui.vib(30); var w = b.g[thief].w, t = o.tut && tx(TT.bom && TT.bom.why); confessed = t ? null : { w: w, t: t = confess(w) }; F.say(w, t, CAUGHT[w], 'got'); pause(o.tut ? 2700 : o.room ? 1500 : 1150).then(function () { fin(true); }); }
    function fin(ok) { if (dead) return; over = true; var r = { ok: ok, ms: Math.round(o.left ? Math.max(0, Math.min(stake, stake - o.left())) : W.ms()), miss: miss, thief: thief }; W.stop(); clearInterval(tk); busy = true; B.lock(); if (o.onDone) o.onDone(r); }
    /* 첫 판: 한마디씩. 긋기 시작하면 물러난다 */
    function tut() { clearTimeout(tutT);
      var T = TT.bom && TT.bom.tut || [], k = tutN; if (dead || !o.tut || k >= T.length || busy) return; F.say('bom', tx(T[k]), k === 3 ? 'serious' : 'smile'); tutN++;
      B.el.classList.toggle('t-item', k === 0); B.el.classList.toggle('pick', k === 1); if (k === 2) b.g.forEach(function (g, i) { if (cs.say[i] && i !== thief) B.ear(i, true); }); if (k === 3) b.g.forEach(function (g, i) { B.ear(i, false); });
      if (k === 3) { var a = b.g[thief].at, q = o.demo || []; stopF = B.ghost([a].concat(q.slice(1, 3)), { ms: 1700, loop: 12 }); } if (k === 4) return;
      tutT = setTimeout(tut, S.fast ? 60 : [1500, 1900, 2700, 2700][k]);
    }
    /* 초록·빨강을 처음 본 순간에만 한마디 */
    function teach() { var q = function (c) { return B.el.querySelector('.ft.' + c + ':not([hidden])'); }, k = q('bad') && !seen.off ? 'off' : q('ok') && !seen.match ? 'match' : ''; if (!k || !TT.bom || !TT.bom[k]) return; seen[k] = 1; seen.at = performance.now(); F.say('bom', whoIn(k, q(k === 'off' ? 'bad' : 'ok')), k === 'off' ? 'serious' : 'grin'); }
    function stopTut() { clearTimeout(tutT); if (stopF) { stopF(); stopF = null; } if (o.tut) { tutN = 9; B.el.classList.remove('t-item', 'pick'); b.g.forEach(function (g, i) { B.ear(i, false); }); } }
    F.root.querySelector('.rg-say').addEventListener('click', function () { if (o.tut && tutN < 5) { clearTimeout(tutT); tut(); } });
    function vis() { if (dead) return; if (away()) { if (W.on()) { W.stop(); W.was = 1; keep(); } } else if (W.was) { W.was = 0; if (!busy) W.go(); } } function bye() { keep(); } document.addEventListener('visibilitychange', vis); window.addEventListener('pagehide', bye); if (mq && mq.addEventListener) mq.addEventListener('change', vis);
    /* 말이 하나씩 붙는다 → 시계가 간다 */
    B.lock(); b.g.forEach(function (g, i) { B.guest(i).e.classList.add('pre'); setTimeout(function () { if (dead) return; B.guest(i).e.classList.remove('pre'); S.sfx('tagon'); }, S.fast ? 0 : 260 + i * 130); });
    setTimeout(function () { if (dead) return; B.unlock(); if (o.tut) tut(); else go(); }, S.fast ? 10 : 320 + b.g.length * 130);
    var nw = null; b.g.forEach(function (g, i) { if (!nw && g.k !== 't' && cs.say[i] && !St.get().seen[g.w]) nw = g; });
    /* 처음 두 판은 훔친 물건 이야기 대신 규칙 한 줄: 연습을 손만 따라 넘긴 사람도 숫자의 뜻을 안다 */
    var rookie = !o.tut && TT.bom && TT.bom.first && (St.get().seen.op | 0) < 2; if (rookie) { St.put(function (d) { d.seen.op = (d.seen.op | 0) + 1; }); F.say('bom', tx(TT.bom.first), 'grin'); }
    function meet() { if (dead) return; var ni = b.g.indexOf(nw); F.say('bom', tx(TT.bom && TT.bom['new'] && TT.bom['new'][nw.w]) || said(nw, cs.say[ni]), 'grin', 'new'); B.guest(ni).e.classList.add('newb'); setTimeout(function () { if (!dead) B.guest(ni).e.classList.remove('newb'); }, 5200); }
    if (nw && !o.tut) { St.put(function (d) { d.seen[nw.w] = 1; }); if (rookie) setTimeout(function () { if (!busy && !(B.path().length > 1)) meet(); }, S.fast ? 5 : 4200); else meet(); } else if (rookie) { /* 규칙 한 줄이 이미 나갔다 */ } else if (!o.tut) F.say('bom', (any(TT.bom && TT.bom.open) || L('사라진 것: {item}. 거짓말쟁이는 하나.', 'Gone: {item}. One liar.')).replace('{item}', itemOf(cs)).replace(/^[a-z]/, function (c) { return c.toUpperCase(); }), 'smile'); else F.say('bom', tx(TT.bom && TT.bom.tut && TT.bom.tut[0]), 'smile');
    tk = setInterval(tick, 200); tick();
    MYS.dev.reg('rg.solve', F.root);
    return { stop: function () { if (dead) return; dead = true; clearInterval(tk); stopTut(); document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', bye); if (mq && mq.removeEventListener) mq.removeEventListener('change', vis); B.destroy(); F.off(); F.root.remove(); }, root: F.root, B: B, F: F, cs: cs, info: function () { return { ms: Math.round(W.ms()), miss: miss, thief: thief, busy: busy }; } };
  };
  var CAUGHT = { jg: 'accused', eh: 'laughcry', yeon: 'oops', ju: 'shy', chef: 'cry', cha: 'caught', ch: 'shock' };

  /* 규칙 한 장: 그림 네 칸 + 한 줄씩 */
  function rules(host, after) {
    function r(ic, a, b2) { var i = el('i', { class: 'ru' }); i.innerHTML = ic; return el('div', { class: 'rur' }, [i, el('p', null, [el('b', { text: a }), el('span', { text: b2 })])]); }
    var g = '<svg viewBox="0 0 90 60"><path d="M0 0h30v30H0zM30 30h30v30H30zM60 0h30v30H60z" fill="rgba(74,56,34,.22)"/>', f = '</svg>';
    return sheet(host, L('규칙', 'Rules'), [
      r(g + '<path d="M15 45V15H75V45Z" fill="none" stroke="#c5371f" stroke-width="5" stroke-linejoin="round"/><circle cx="15" cy="45" r="9" fill="#2c7f86" stroke="#14162c" stroke-width="2"/><circle cx="75" cy="15" r="7" fill="#e2b64f" stroke="#14162c" stroke-width="2"/>' + f, L('1초에 한 칸, 돌아서 제자리', 'One square a second, and back'), L('도둑은 물건을 지나 자기 자리로 돌아와요. 밟은 칸은 다시 안 밟아요.', 'The thief crossed the item and sat down again. No square twice.')),
      r(g + '<circle cx="45" cy="30" r="10" fill="#3f5fc4" stroke="#14162c" stroke-width="2"/><g stroke="#3f5fc4" stroke-width="4" stroke-linecap="round"><path d="M38 14h14M38 46h14M27 23v14M63 23v14"/></g><text x="74" y="36" font-size="17" font-weight="700" fill="#c5371f">3</text>' + f, L('바로 옆 네 칸이면 느낀다', 'The four squares beside you'), L('“3초” = 3초째에 누가 바로 옆 칸에 있었다는 말. “조용” = 아무도 안 지나갔다는 말.', '“3s” = somebody was beside me at second 3. “quiet” = nobody passed.')),
      r(g + '<circle cx="15" cy="30" r="9" fill="#3d8b4f" stroke="#14162c" stroke-width="2"/><circle cx="45" cy="30" r="9" fill="#7d2333" stroke="#14162c" stroke-width="2"/><circle cx="75" cy="30" r="9" fill="#d9861a" stroke="#14162c" stroke-width="2"/><path d="M36 20l18 20M54 20L36 40" stroke="#c5371f" stroke-width="4" stroke-linecap="round"/>' + f, L('거짓말은 딱 하나', 'Exactly one lie'), L('도둑 말만 지어냈어요. 나머지가 모두 맞으면 잡아요. 초록 ✓는 맞는 말, 빨강은 틀린 길.', 'The thief’s. Everyone else is honest: green ✓ fits, red can’t be right.')),
      r('<svg viewBox="0 0 90 60"><circle cx="45" cy="30" r="22" fill="#fff6df" stroke="#14162c" stroke-width="3"/><path d="M45 30V8A22 22 0 0 1 64 41z" fill="#c5371f" opacity=".8"/><path d="M45 30V14M45 30l11 7" stroke="#14162c" stroke-width="3.500" stroke-linecap="round"/></svg>', L('남은 시간이 내 점수', 'Time left is your score'), L('헛다리를 짚으면 1분, 2분, 3분… 점점 많이 깎여요.', 'Wrong guesses cost 1 minute, then 2, then 3…'))
    ], { onclose: after });
  }

  /* ══ 훔치기 ══ o: { b, im, th, title, sub, left, room, onDone(cs|null), onQuit, reroll } */
  Q.steal = function (host, o) {
    var b = JSON.parse(JSON.stringify(o.b)), im = o.im == null ? G.hash('im' + JSON.stringify(b)) % 64 : o.im, th = o.th == null ? G.hash('th' + JSON.stringify(b)) % 64 : o.th, dead = false, busy = false, late = false, tk = 0, F, B, T, first = !St.get().tutS, stopF = null, farS = {}, S6 = TT.bom && TT.bom.steal || [];
    F = frame(host, Object.assign({}, o, { onQuit: function () { if (o.onQuit) o.onQuit(); } }), true);
    var era = btn('rg-b2', 'erase', L('지우기', 'Erase'), function () { B.clear(); });
    B = F.board({ b: b, say: null, im: im, night: true, path: function (p, i) { F.steps(i); if (B) B.el.classList.toggle('pick', !p.length); far(F, i, farS); era.disabled = !p.length; if (i.add && i.used === 1 && stopF) { stopF(); stopF = null; } if (first && i.add && i.used === 2) F.say('bom', tx(S6[2]) || L('옆을 지나가면 느껴요. 머리 위 숫자가 내가 남기는 흔적이에요.', 'They feel you pass. The numbers are the traces you leave.'), 'smile'); }, bump: bump, close: close, guest: function (i) { var g = b.g[i], t = { t: L('몇 초인지 다 세요', 'counts every second'), d: L('어느 쪽인지만 알아요', 'only knows which side'), n: L('몇 번인지만 알아요', 'only knows how many times'), f: L('처음 스친 초만 알아요', 'only knows the first second'), l: L('마지막 스친 초만 알아요', 'only knows the last second') }[g.k]; F.say(g.w, L(nameOf(g.w) + ' · ' + t, nameOf(g.w) + ' ' + t)); } });
    var re = btn('rg-b2', 'reroll', L('다른 방', 'Other room'), function () { if (!busy && o.reroll) o.reroll(); });
    B.el.classList.add('pick'); era.disabled = true; F.bot.appendChild(era); if (o.reroll) F.bot.appendChild(re); F.bot.appendChild(btn('rg-b2', 'rule', L('규칙', 'Rules'), function () { rules(F.root); }));
    /* 이미 못 돌아올 만큼 갔으면 벽·밟은 칸 이야기보다 그 말이 먼저다 */
    function stuck(why) { return (why === 'wall' || why === 'twice' || why === 'late') && B && B.el.classList.contains('late'); }
    function bump(why) { var m = { empty: any(TT.bom && [TT.bom.empty]) || L('빈손이에요. 물건을 지나야죠.', 'Empty-handed. Go over the item.'), late: any(TT.bom && [TT.bom.late]) || L('더 가면 불이 켜져요.', 'Any further and the lights come on.'), seat: L('누구로 훔칠지 자리부터 골라요.', 'Pick whose seat you start from.'), twice: L('밟은 칸은 다시 못 밟아요.', 'No square twice.'), furn: tx(TT.bom.wall) }[why]; if (stuck(why)) m = tx(TT.bom.far); if (m) F.say('bom', m, 'smile'); }
    function tick() { if (dead || !o.left) return; var l = o.left(); F.clk.textContent = mmss(l); F.clk.classList.toggle('low', l < 15000); if (l > 0) return; clearInterval(tk); late = true; if (T && T.box) { if (!T.box.done) { T.box.done = 1; seal(T.opts[0].v, T.box); } } else if (!busy) out(null); }     // 걸어 둔 길이 있으면 버리지 않는다: 제일 헷갈리는 말로 봉인
    function out(cs) { if (dead) return; busy = true; B.lock(); if (o.onDone) o.onDone(cs); }
    function close(p) {
      busy = true; F.say('bom', L('다들 뭐라고 할지 들어 볼까요…', 'Let’s hear what they have to say…'), 'wait');
      setTimeout(function () {
        if (dead) return; T = null; try { T = G.theft(b, p, K.CAP); } catch (e) { MYS.dev.err('ring:theft', e); }
        if (!T) { S.sfx('nope'); F.say('bom', tx(TT.bom && TT.bom.two) || L('용의자가 둘이나 남아요. 조금 다르게 걸어 봐요.', 'Two suspects fit. Walk it a little differently.'), 'serious'); B.unlock(true); busy = false; if (late) out(null); return; }
        F.dark(T.b.L, T.b.L); F.steps({ used: T.b.L, home: 0 }); B.kinds(T.b.g); var s = b.g.map(function () { return null; }), k = 0, order = b.g.map(function (_, i) { return i; }).filter(function (i) { return i !== T.thief; });
        (function next() { if (dead) return; if (k >= order.length) { lie(); return; } var i = order[k++]; s[i] = T.say[i]; B.say(s); B.guest(i).e.classList.remove('hit'); void B.guest(i).e.offsetWidth; B.guest(i).e.classList.add('hit'); S.sfx('tagon'); setTimeout(next, S.fast || late ? 5 : 230); })();
      }, S.fast ? 5 : 260);
    }
    /* 내 차례: 지어낼 말을 고른다 */
    function lie() {
      if (late) { seal(T.opts[0].v, document.createElement('i')); return; }
      var n = b.g.length - 1, list = T.opts.slice(0, 8), quiet = T.opts.filter(function (x) { return x.v === 0; })[0], pick = [], i; for (i = 0; i < list.length && pick.length < 4; i++) pick.push(list[i]); if (quiet && pick.indexOf(quiet) < 0) { if (pick.length > 3) pick.pop(); pick.push(quiet); }
      F.say('bom', tx(S6[3]) || L('이제 조수 차례. 뭐라고 할래요?', 'Your turn. What will you say?'), 'grin');
      var diff = pick.some(function (x) { return Math.min(3, x.open) !== Math.min(3, pick[0].open); });            // 점이 다 같으면 점을 보이지 않는다
      var box = el('div', { class: 'rg-lie' + (diff ? '' : ' same'), role: 'group', 'aria-label': L('지어낼 말', 'Your alibi') }, [el('b', { class: 'q' }, [pick.length > 1 ? L('거짓말을 하나 골라요', 'Pick your lie') : L(nameOf(T.b.g[T.thief].w) + '의 거짓말, 이것만 통해요', 'Only this lie holds up'), diff ? el('em', null, [el('u', { class: 'on' }), L(' 많을수록 헷갈려요', ' more = trickier')]) : null]), el('div', { class: 'op' }, pick.map(function (x) {
        return btn('rg-op', 'lie' + x.v, [el('b', { text: '“' + S.ringTag(T.b.g[T.thief].k, x.v) + '”' }), el('i', { 'aria-label': L('헷갈리는 정도 ' + Math.min(3, x.open), 'confusion ' + Math.min(3, x.open)) }, [0, 1, 2].map(function (q) { return el('u', { class: q < Math.min(3, x.open) ? 'on' : '' }); }))], function () { if (box.done) return; box.done = 1; seal(x.v, box); });
      }))]);
      T.box = box; F.root.classList.add('lying'); F.root.appendChild(box); var y = F.sayE.offsetTop + F.sayE.offsetHeight - box.offsetHeight; box.style.top = Math.max(52, y) + 'px'; S.sfx('paper');
    }
    function seal(v, box) {
      clearInterval(tk); F.root.classList.remove('lying');
      var cs = G.seal(T, v), s = T.say.slice(); s[T.thief] = v; B.say(s); B.lock(); S.sfx('seal'); MYS.ui.vib(20); cs = { b: cs.b, say: cs.say, th: th, im: im, thief: cs.thief, rate: cs.rate, path: B.path() }; St.put(function (d) { d.tutS = 1; });
      F.say('bom', tx(S6[4]) || L('됐어요. 아무도 얼굴을 못 봤어요.', 'Done. Nobody saw your face.'), 'grin'); box.remove(); setTimeout(function () { out(cs); }, S.fast ? 5 : late ? 60 : 900);
    }
    F.say('bom', tx(S6[first ? 0 : 1]) || L('오늘 밤은 조수가 도둑. 자리를 고르고 한 바퀴 돌아와요.', 'Tonight you are the thief. Pick a seat and walk one loop.'), 'smile');
    if (first) setTimeout(function () { if (dead || B.path().length) return; F.say('bom', tx(S6[1]) || '', 'smile'); var p = G.loops(b, b.g[0].at, b.L, 60).sort(function (x, y) { return x.length - y.length; })[0]; if (p) stopF = B.ghost(p, { ms: 3000, loop: 4 }); }, S.fast ? 5 : 2200);
    if (o.left) { tk = setInterval(tick, 200); tick(); } else F.clk.parentNode.style.display = 'none';
    MYS.dev.reg('rg.steal', F.root);
    return { stop: function () { if (dead) return; dead = true; clearInterval(tk); if (stopF) stopF(); B.destroy(); F.off(); F.root.remove(); }, root: F.root, B: B, F: F, b: b };
  };

  /* ══ 끝 카드 ══ */
  function nextUp(c) { var q = K.RANKS[c.to.i + 1], t = q && tidy(Math.ceil((q[0] * 60000 - c.now) / 60000) * 60000); return q ? L(q[1] + '까지 ' + t, t + ' to ' + q[2]) : L('모은 시간 ' + dur(c.now), dur(c.now) + ' in all'); }
  function bar(c) {
    var e = el('div', { class: 'rk' + (c.up ? ' up' : '') }, [el('b', { text: L(c.to.ko, c.to.en) }), el('span', { class: 'br' }, [el('u')]), el('em', { text: nextUp(c) })]); var u = e.querySelector('u'); u.style.width = (c.up ? 0 : c.from.k * 100) + '%'; setTimeout(function () { u.style.width = c.to.k * 100 + '%'; }, 420); return e;
  }
  function endCard(o) {
    var w = o.who, art = S.whoArt(w, CAUGHT[w]), pic = el('div', { class: 'pic', 'aria-hidden': 'true' }), e = mount(S.host(), 'rg-end', [pic, el('div', { class: 'bub' }, [el('i', { text: nameOf(w), style: { color: S.meta.who[w].c } }), el('p', { text: o.line })]), el('div', { class: 'pap' }, o.rows), el('div', { class: 'bs' }, o.bs)]);
    S.img(art).then(function (im) { if (im && pic.isConnected) { pic.style.backgroundImage = 'url("' + im.src + '")'; pic.classList.add('on'); } }); S.sfx('stamp'); if (o.up) setTimeout(function () { S.sfx('badge'); }, 700); MYS.dev.reg('rg.end', e); setTimeout(function () { fitPic(e); }, 0); return e;
  }
  /* 말풍선 위에 남은 만큼으로 사람 크기를 정한다: 작은 화면에서도 얼굴은 다 보이게 */
  function fitPic(e) { var p = e.querySelector('.pic'), b = e.querySelector('.bub'), H = e.clientHeight; if (!p || !b || !H) return; var top = b.offsetTop; p.style.height = Math.min(H * 0.62, top + 70) + 'px'; p.style.backgroundSize = 'auto ' + Math.round(Math.min(H * 0.756, Math.max(180, top / 0.42))) + 'px'; }
  addEventListener('resize', function () { var e = document.querySelector('.rg-end'); if (e) fitPic(e); });
  /* 손님 얼굴은 미리 받아 둔다(판이 열릴 때 빈 동그라미가 안 보이게) */
  var warm = false; function preload() { if (warm) return; warm = true; setTimeout(function () { S.img(S.whoArt('bom', 'smile')); Object.keys(S.ringFace).forEach(function (w) { S.img(S.whoArt(w, S.ringFace[w])); }); }, S.fast ? 0 : 350); }
  /* 반신들이 한 줄로 선다. list = [{w, ex, on}] · sweep = 등불이 한 사람씩 훑는다 */
  function arts(list, sweep) {
    return el('div', { class: 'lu' + (sweep ? ' sweep' : ''), 'aria-hidden': 'true', style: { '--n': list.length } }, list.map(function (q, i) {
      var p = el('i', { class: q.on ? 'on' : '', style: { '--i': i } }); S.img(S.whoArt(q.w, q.ex)).then(function (im) { if (im) { p.style.backgroundImage = 'url("' + im.src + '")'; p.classList.add('in'); } }); return p;
    }));
  }
  function lineup(g, lit, sly) { return arts(g.map(function (q, i) { return { w: q.w, ex: i === lit && sly ? SLY[q.w] : S.ringFace[q.w], on: i === lit }; }), lit < 0); }
  var SLY = { jg: 'smile', eh: 'gentle', yeon: 'whisper', ju: 'cool', chef: 'hug', cha: 'sell', ch: 'boast' };
  function row(k, v, em, cls) { return el('div', { class: 'row ' + (cls || '') }, [el('span', { text: k }), typeof v === 'string' ? el('b', { text: v }) : v, em ? el('em', { text: em }) : null]); }
  function missT(n) { return n ? L('헛다리 ' + n, n + (n > 1 ? ' misses' : ' miss')) : L('한 번에', 'first try'); }

  /* 제목을 한 획으로 두른다: 시작한 자리로 돌아오는 선 */
  function loop() { var i = el('i', { class: 'lp', 'aria-hidden': 'true' }); i.innerHTML = '<svg viewBox="0 0 400 130" preserveAspectRatio="none"><path pathLength="100" d="M38 104C6 92 4 40 40 24C110 2 300 4 362 26C400 42 396 92 352 106C270 124 110 122 34 100"/></svg>'; return i; }
  /* ══ 첫 화면 ══ */
  Q.home = function () {
    preload(); MYS.store.sset(INK, ''); track('ring_home'); var d = St.get(), n = Q.today(), dy = d.day[n], dn = dy ? dy.r.length : 0, rk = K.rank(d.got), stole = Q.stole(), hk = K.rank(stole, K.HANDS), dt = K.date(n), made = Object.keys(d.made).length;
    function card(k, ic, t, s, r, fn, cls) { var i = el('i', { class: 'ic' }); i.innerHTML = ic; return btn('rg-card ' + (cls || ''), k, [i, el('span', { class: 't' }, [el('b', { text: t }), el('em', { text: s })]), r], fn); }
    var candles = el('span', { class: 'cd', 'aria-hidden': 'true' }, [0, 1, 2].map(function (i) { return el('i', { class: i < dn ? 'on' : '' }); }));
    var e = mount(S.host(), 'rg-home', [
      el('div', { class: 'art', 'aria-hidden': 'true' }), el('div', { class: 'hd' }, [btn('rg-ib', 'out', '‹', leave), el('i', { class: 'kk', text: L('10분 사건부', 'Ten-Minute Casebook') }), el('h1', null, [loop(), el('span', { text: L('한 획 도둑', 'One-Line Thief') })]), el('p', { text: L('한 획으로 훔치고, 한 획으로 잡는다', 'Steal in one stroke. Catch in one.') })]),
      btn('rk', 'ladder', [el('b', { text: L(rk.ko, rk.en) }), el('span', { class: 'br' }, [el('u', { style: { width: rk.k * 100 + '%' } })]), el('em', { text: d.got ? L('되찾은 시간 ', 'Time back ') + tidy(d.got) : L('도둑은 늘 10분을 훔친다', 'Every thief takes ten minutes') }), el('i', { class: 'mo', 'aria-hidden': 'true', text: '›' })], function () { Q.ladder(e); }),
      el('div', { class: 'cs' }, [
        card('day', '<b>' + (dt.getUTCMonth() + 1) + '.' + dt.getUTCDate() + '</b>', L('오늘의 어둠', 'Tonight’s Dark'), dn > 2 ? L(mmss(dy.t) + ' · ' + missT(dy.m) + (d.streak > 1 ? ' · ' + d.streak + '일째' : ''), mmss(dy.t) + ' · ' + missT(dy.m) + (d.streak > 1 ? ' · day ' + d.streak : '')) : dn ? L('오늘 ' + dn + '/3 · 이어 하기', dn + ' of 3 done · keep going') : d.streak > 0 && d.last === n - 1 ? L(d.streak + '일째 · 오늘도 이어 가기', d.streak + '-day streak. Keep it going') : L('모두 같은 세 판', 'Same three for everyone'), candles, function () { day(n); }, dn > 2 ? 'done' : 'main'),
        card('night', S.ringItem(9), L('야간 순찰', 'Night Rounds'), L(nth(d.night), 'Night ' + d.night), null, function () { night(St.get().night); }),
        card('steal', S.ringItem(0), L('내가 훔치기', 'Be the Thief'), made ? stole ? L('만든 사건 ' + made + ' · 훔친 시간 ' + dur(stole), made + ' made · ' + dur(stole) + ' stolen') : L('만든 사건 ' + made + ' · 답장 기다리는 중', made + ' made · waiting for a reply') : L('사건을 만들어 친구에게', 'Make a case, dare a friend'), stole ? el('span', { class: 'hk', text: L(hk.ko, hk.en) }) : null, function () { steal(); }),
        Q.wall ? Q.wall.card(card) : null,
        S.ringRoom || S.group ? card('room', S.ringItem(10), L('모두가 도둑', 'Everyone’s a Thief'), L('다 같이 훔치고, 서로 잡기 · 2~12명', 'Steal, then swap cases · 2–12'), null, function () { room(); }) : null
      ])]);
    var a = e.querySelector('.art'), u = S.url('bg_ring') || S.url('bg_curtain'); if (u) a.style.backgroundImage = 'url("' + u + '")'; show(e); page(false); MYS.dev.reg('rg.home', e);
    setTimeout(function () { if (cur === e) ahead(K.daily(n).slice(dn).concat([K.night(d.night)])); }, S.fast ? 5 : 700);
    if (Q.wall) Q.wall.sync().then(function (w) { if (!w || cur !== e) return; var q = e.querySelector('[data-k=wall]'), c = Q.wall.card(card); if (!c) return; if (q) q.replaceWith(c); else { c.classList.add('late'); e.querySelector('.cs').insertBefore(c, e.querySelector('[data-k=room]')); } });
    return e;
  };
  Q.stole = function () { return St.get().stole + (Q.wall ? Q.wall.stole() : 0); };
  function room() { S.group.open('ring'); }

  /* ══ 한 판씩 이어 가기 ══ */
  function run(o) { var x = Q.solve(S.host(), o); show(x); page(true); return x; }
  var carry = null;                                            // 연습에서 번 시간: 다음 끝 카드에서 함께 차오른다
  function first(then) {                                       // 처음이면 연습 한 판부터. skip = 연습 결과 카드 없이 곧장(링크로 온 사람)
    if (St.get().tut) return false; var t = TUT();
    run({ cs: t.cs, thief: t.thief, title: L('연습 한 판', 'Warm-up'), sub: L('30초면 돼요', 'Takes thirty seconds'), tut: true, demo: t.path, onQuit: function () { if (then.quit) then.quit(); else Q.home(); }, onDone: function (r) {
      var c = credit(K.back(r.ms, r.miss)); St.put(function (d) { d.tut = 1; }); track('ring_tutorial', { ms: Math.round(r.ms), miss: r.miss }); if (then.skip) { carry = c; then.go(); return; } end(r, t.cs, c, { k: L('연습 끝', 'Warm-up done'), next: [L('좋아, 진짜로', 'Now for real'), then.label], go: then.go, side: [] });
    } }); return true;
  }
  function end(r, cs, c, o) {
    var w = cs.b.g[r.thief].w, back = c ? c.add : 0, rows = [el('i', { class: 'k', text: o.k }), row(L('되찾은 시간', 'Time back'), el('b', { class: 'bigt', text: mmss(back) }), c ? L(dur(r.ms) + ' 만에', 'in ' + dur(r.ms)) + ' · ' + missT(r.miss) : o.note), c ? bar(c) : null, o.extra || null];
    if (c && c.up) rows.push(el('i', { class: 's1-stampx', text: L('승진', 'PROMOTED') }));
    var ct = confessed && confessed.w === w ? confessed.t : confess(w); confessed = null; show(endCard({ who: w, line: ct, rows: rows, up: c && c.up, bs: [o.pre || null, big('next', o.next[0], o.next[1], o.go), o.side.length ? el('div', { class: 's1-two' }, o.side) : null] })); if (S.sound) S.sound.music('end', []);
  }
  function nth(n) { return n === 1 ? '첫 번째 밤' : n + '번째 밤'; }
  function homeB() { return sub('home', L('처음으로', 'Home'), function () { Q.home(); }); }

  /* 야간 순찰 */
  function night(n) {
    if (first({ label: L('야간 순찰 ' + nth(1), 'Night 1'), go: function () { night(1); } })) return; withCase(K.night(n), function (z) { nightGo(n, z); }); ahead([K.night(n + 1)]);
  }
  function nightGo(n, z) {
    if (!z) { Q.home(); return; } var h = held('n' + n);
    run({ cs: z, thief: z.thief, title: L(nth(n), 'Night ' + n), sub: L('야간 순찰', 'Night Rounds'), ms: h.ms, miss: h.miss, onHold: holder('n' + n), onQuit: function () { Q.home(); }, onDone: function (r) {
      unhold('n' + n); var c = credit(K.back(r.ms, r.miss)); St.put(function (d) { d.night = Math.max(d.night, n + 1); }); track('ring_catch', { k: 'night', n: n, ms: Math.round(r.ms), miss: r.miss });
      end(r, z, c, { k: L(nth(n), 'Night ' + n), next: [L('다음 밤', 'Next night'), L(nth(n + 1), 'Night ' + (n + 1))], go: function () { night(n + 1); }, side: [sub('mine', L('내가 훔치기', 'Be the thief'), function () { steal(); }), homeB()] });
    } });
  }

  /* 오늘의 어둠: 세 판. 첫 도전만 남는다 */
  function day(n, quit) {
    if (first({ label: L('오늘의 어둠 1/3', 'Tonight’s Dark 1/3'), quit: quit, go: function () { day(n, quit); } })) return; var d = St.get(), dy = d.day[n], i = dy ? dy.r.length : 0; if (i > 2) { daySum(n); return; }
    var qs = K.daily(n); withCase(qs[i], function (z) { dayGo(n, i, z); }); if (i < 2) ahead([qs[i + 1]]);
  }
  function dayGo(n, i, z) {
    var dy = St.get().day[n], c0 = dy && dy.c || {}; if (!z) { Q.home(); return; }
    run({ cs: z, thief: z.thief, title: L('오늘의 어둠', 'Tonight’s Dark') + ' ' + (i + 1) + '/3', sub: L(n + '호', 'No. ' + n), ms: c0.ms, miss: c0.miss, onHold: put, onQuit: function (x) { put(x); Q.home(); }, onDone: function (r) {
      var c = credit(K.back(r.ms, r.miss)); St.put(function (x) { var y = x.day[n] || (x.day[n] = { r: [], t: 0, m: 0 }); if (y.r.length !== i) return; y.r.push([K.lost(r.ms, r.miss), r.miss, z.b.g[z.thief].w]); y.t += K.lost(r.ms, r.miss); y.m += r.miss; delete y.c; if (i === 2 && n > (x.last | 0)) { x.streak = x.last === n - 1 ? (x.streak | 0) + 1 : 1; x.last = n; } trim(x.day, 40); });
      track('ring_catch', { k: 'day', n: n, i: i, ms: Math.round(r.ms), miss: r.miss });
      end(r, z, c, { k: L('오늘의 어둠 ' + (i + 1) + '/3', 'Tonight’s Dark ' + (i + 1) + '/3'), next: i < 2 ? [L('다음 판', 'Next room'), (i + 2) + '/3'] : [L('오늘 결과 보기', 'See tonight’s result'), ''], go: function () { i < 2 ? day(n) : daySum(n); }, side: i < 2 ? [homeB()] : [] });
    } });
    function put(x) { St.put(function (s) { var y = s.day[n] || (s.day[n] = { r: [], t: 0, m: 0 }), o = y.c || { ms: 0, miss: 0 }; if (y.r.length === i) y.c = { ms: Math.max(o.ms, x.ms), miss: Math.max(o.miss, x.miss) }; }); }
  }
  function daySum(n) {
    var d = St.get(), y = d.day[n], foes = (d.foe[n] || []).map(function (f) { return { n: f.by || L('친구', 'Friend'), t: f.ms, m: f.miss }; }), me = { n: d.name || L('나', 'You'), t: y.t, m: y.m, me: 1 }, list = foes.concat([me]).sort(function (a, b) { return a.t - b.t || a.m - b.m; }), dt = K.date(n), won = foes.length && list[0].me;
    var e = mount(S.host(), 'rg-end sum', [arts(y.r.map(function (r) { var w = CAUGHT[r[2]] ? r[2] : 'yeon'; return { w: w, ex: CAUGHT[w], on: 1 }; })), el('div', { class: 'pap' }, [el('i', { class: 'k', text: L((dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일 · ' + n + '호', 'No. ' + n + ' · ' + (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate()) }), el('h2', { text: L('오늘의 어둠', 'Tonight’s Dark') }),
      el('div', { class: 'tri' }, y.r.map(function (r, i) { return el('span', { class: r[1] ? '' : 'ok' }, [el('i', { text: String(i + 1) }), el('b', { text: mmss(r[0]) }), el('em', { text: missT(r[1]) })]); })),
      row(L('잃은 시간', 'Time lost'), el('b', { class: 'bigt', text: mmss(y.t) }), missT(y.m)), d.streak > 1 && d.last === n ? row(L('이어서', 'Streak'), L(d.streak + '일째', d.streak + ' days')) : null,
      foes.length ? el('ol', { class: 'foe' }, list.map(function (r, i) { return el('li', { class: r.me ? 'me' : '' }, [el('i', { text: String(i + 1) }), el('b', { text: r.n }), el('span', { text: mmss(r.t) + ' · ' + missT(r.m) })]); })) : null, won ? el('i', { class: 's1-stampx', text: L('승리', 'WON') }) : null]),
      el('div', { class: 'bs' }, [nameBox(), big('share', foes.length ? L('내 기록 돌려보내기', 'Send my score back') : L('친구에게 도전장 보내기', 'Challenge a friend'), foes.length ? L('누가 더 빨랐는지 보여 줘요', 'Show them who was faster') : L('같은 세 판, 내 기록이 상대', 'Same three rooms against your time'), function (b) { var s = St.get(), t = any(TT.share && TT.share.day) || L('오늘의 어둠 {n}호, {t}. 헛다리 {m}번.', 'Tonight’s Dark No. {n}: {t}, {m} misses.'); track('ring_share', { k: 'day' }); send(b, t.replace('{n}', n).replace('{t}', mmss(y.t)).replace('{m}', y.m), K.qDay(n, { k: myRk(), ms: y.t, miss: y.m, by: s.name })); }), el('div', { class: 's1-two' }, [sub('mine', L('내가 훔치기', 'Be the thief'), function () { steal(); }), homeB()])])]);
    show(e); MYS.dev.reg('rg.sum', e); if (S.sound) S.sound.music('end', []); S.sfx('stamp');
  }
  /* 이름: 보낼 때만, 적고 싶은 사람만 */
  function nameBox() {
    var i = el('input', { type: 'text', maxlength: '10', placeholder: L('친구가 알아볼 이름 (선택)', 'Your name (optional)'), 'aria-label': L('내 이름', 'Your name'), 'data-k': 'name', autocomplete: 'off' }); i.value = St.get().name || '';
    function keep() { var v = K.name(i.value); i.value = v; St.put(function (d) { d.name = v; }); } i.addEventListener('blur', keep); i.addEventListener('change', keep); i.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') i.blur(); }); return el('label', { class: 'nm' }, [el('span', { text: L('이름', 'Name') }), i]);
  }
  function send(b, text, q) {
    /* 미리보기 그림이 다른 세 주소(사건 c · 답장 a · 도전장 d). 열면 곧장 게임으로 넘어온다 — season1/og_ring.py */
    var url = location.origin + '/games/mystery/' + (/[?&]a=/.test(q) ? 'a' : q.charAt(1)) + '/' + (S.lang() === 'ko' ? '' : 'en/') + q; Q.sent = { text: text, url: url };
    if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) { navigator.share({ title: L('한 획 도둑', 'One-Line Thief'), text: text, url: url }).catch(function () {}); return; }
    var x = b.querySelector('b') || b, o = x._o || (x._o = x.textContent); function ok(t) { x.textContent = t; clearTimeout(x._t); x._t = setTimeout(function () { x.textContent = o; }, 2600); }
    try { navigator.clipboard.writeText(text + '\n' + url).then(function () { ok(L('복사! 붙여 넣으세요', 'Copied! Paste it')); }, function () { hand(url); }); } catch (e) { hand(url); }
    function hand(u) { var i = el('input', { type: 'text', readonly: 'readonly', class: 'ln' }); i.value = u; var at = b.closest('.s1-two') || b; [].forEach.call(at.parentNode.querySelectorAll('.ln'), function (q) { q.remove(); }); ok(L('이 주소를 보내요 ↓', 'Send this link ↓')); at.parentNode.insertBefore(i, at.nextSibling); i.focus(); i.select(); }
  }

  /* 훔치기 → 보내기 */
  /* back = 갚아 주기: { code, ms, miss, quit } — 방금 푼 사건의 답장을 새 사건에 붙여 보낸다 */
  function steal(seed, back) {
    var d = St.get(), lv = d.night > 20 ? 6 : d.night > 8 ? 5 : d.night > 3 ? 4 : Object.keys(d.made).length < 2 ? 2 : 3; seed = seed || Math.floor(Math.random() * 4294967295) + 1; var b = G.board(seed, lv); if (!b) { steal(0, back); return; } track('ring_steal_open', back ? { back: 1 } : null);
    var x = Q.steal(S.host(), { b: b, title: back ? L('갚아 줄 차례', 'Payback time') : L('오늘 밤은 내가 도둑', 'You’re the thief'), sub: L('한 획으로 훔치고 돌아오기', 'One stroke, there and back'), reroll: function () { steal(0, back); }, onQuit: function () { if (back) back.quit(); else Q.home(); }, onDone: function (cs) { if (cs) sealed(cs, back); else Q.home(); } }); show(x); page(true);
  }
  function hard(r) { var n = G.open(r); return n < 1 ? [1, L('이번엔 살살 했네요', 'You went easy on them')] : n < 2 ? [2, L('제법 까다로워요', 'Not bad at all')] : n < 3 ? [3, L('꽤 애먹을 거예요', 'This will hurt')] : [4, L('거의 완전범죄', 'Nearly the perfect crime')]; }
  function sealed(cs, back) {
    var code = K.pack(cs), h = hard(cs.rate), w = cs.b.g[cs.thief].w; St.put(function (d) { if (!d.made[code]) d.made[code] = { t: Date.now(), by: {} }; trim(d.made, 40); }); track('ring_steal', { pt: cs.rate.pt, L: cs.b.L, back: back ? 1 : 0 });
    var e = mount(S.host(), 'rg-end sealed', [lineup(cs.b.g, cs.thief, true), el('div', { class: 'pap' }, [el('i', { class: 'k', text: L('봉인된 사건', 'Sealed case') }), el('h2', { text: h[1] }), el('div', { class: 'hd4' }, [el('em', { text: L('잡기 어려움', 'Hard to catch') })].concat([1, 2, 3, 4].map(function (i) { return el('i', { class: i <= h[0] ? 'on' : '' }); }))), row(L('훔친 것', 'Taken'), itemOf(cs)), row(L('도둑', 'Thief'), nameOf(w), L('친구에겐 안 보여요', 'they won’t see this'), 'th'), el('p', { class: 'ps', text: back ? L('내 답장도 이 링크에 같이 실려요.', 'Your reply rides along in the same link.') : L('친구가 답장하면, 헤맨 시간은 내 것.', 'When they reply, every minute they took is yours.') })]),
      el('div', { class: 'bs' }, [nameBox(), big('share', back ? L('답장에 붙여 보내기', 'Send it with my reply') : L('친구에게 보내기', 'Send it to a friend'), back ? L(dur(back.ms) + ' 만에 잡았다, 이번엔 네 차례', 'Caught you in ' + dur(back.ms) + '. Your turn') : L('나를 잡아 봐', 'Catch me if you can'), function (b) { var s = St.get(), t = any(TT.share && (back ? TT.share.back : TT.share.steal)) || L('불이 {L}초 꺼졌고 {item} 없어졌다. 나를 잡아 봐.', 'The lights went out for {L} seconds. {item}: gone. Catch me.'); track('ring_share', { k: back ? 'back' : 'steal' }); send(b, t.replace('{L}', cs.b.L).replace('{item}', itemOf(cs)).replace('{t}', back ? dur(back.ms) : ''), K.qCase(code, s.name, back && { code: back.code, ms: back.ms, miss: back.miss, id: s.id }, myHk())); }), Q.wall ? Q.wall.pin(code) : null, el('div', { class: 's1-two' }, [sub('again', L('하나 더 훔치기', 'Steal again'), function () { steal(); }), homeB()])])]);
    show(e); MYS.dev.reg('rg.sealed', e); if (S.sound) S.sound.music('end', []); S.sfx('stamp'); Q.last = { code: code, cs: cs };
  }

  /* 받은 사건 */
  var INK = 'lp_mys_ring_in';                                                 // 받은 링크: 풀기 전에 새로고침돼도 다시 연다(이 탭에서만)
  function caseIn(o) {
    var by = o.by || L('누군가', 'Somebody'), ch = K.check(o.cs), d = St.get(), own = !!d.made[o.code], done = d.hit[o.code], ck = 'c' + o.code, bk = null; if (!ch.ok) { broken(); return; }
    if (o.back) bk = o.bk = o.bk || got(Object.keys(d.made).filter(function (k) { return K.tagOf(k) === o.back.tag; })[0], o.back);     // 새 사건에 실려 온 지난 사건의 답장
    if (!own && !done && o.src) MYS.store.sset(INK, o.src);
    track('ring_case_open');
    var e = mount(S.host(), 'rg-end sealed in', [lineup(o.cs.b.g, -1), el('div', { class: 'pap' }, [el('i', { class: 'k', text: L('도난 신고', 'Theft report') + titled(o.rk, K.HANDS, o.by) }), el('h2', { text: o.by ? L('범인은 ' + by + '. 이 중 누굴까?', by + ' did it. Which one?') : L('이 중 한 명이 도둑', 'One of them did it') }), row(L('훔친 것', 'Taken'), itemOf(o.cs), L('어둠 ' + o.cs.b.L + '초', o.cs.b.L + 's of dark')), bk ? row(L('내 사건', 'Your case'), L(dur(o.back.ms) + ' 만에 들킴', 'cracked in ' + dur(o.back.ms)), bk.old ? L('이미 적었어요', 'already counted') : '+' + mmss(bk.lost), 'bk') : null, el('p', { class: 'ps', text: own ? L('내가 만든 사건이에요. 풀어 봐도 시간은 안 쌓여요.', 'You made this one. No time to win.') : done ? L('이미 푼 사건이에요.', 'You already solved this.') : L('거짓말쟁이는 딱 한 명. 빨리 잡을수록 고득점.', 'Exactly one is lying. The faster you catch them, the better.') })]),
      el('div', { class: 'bs' }, [big('go', L('잡으러 가기', 'Catch the thief'), St.get().tut ? '' : L('연습 한 판 먼저 · 30초', 'One quick warm-up first'), function () { play(); }), homeB()])]);
    show(e); MYS.dev.reg('rg.case', e);
    function play() {
      if (first({ skip: true, label: '', go: play, quit: function () { caseIn(o); } })) return;
      var free0 = own || St.get().hit[o.code], h = free0 ? {} : held(ck);
      run({ cs: o.cs, thief: ch.thief, title: L(by + '의 사건', by + '’s case'), sub: L('도난 신고', 'Theft report'), by: by, ms: h.ms, miss: h.miss, onHold: free0 ? null : holder(ck), onQuit: function () { caseIn(o); }, onDone: function (r) {
        unhold(ck); MYS.store.sset(INK, ''); var free = own || St.get().hit[o.code], c = free ? null : credit(K.back(r.ms, r.miss)), rec = St.put(function (x) { if (!x.hit[o.code]) x.hit[o.code] = [Math.round(r.ms), r.miss]; trim(x.hit, 200); }).hit[o.code], back = { code: o.code, ms: rec[0], miss: rec[1], quit: function () { fin(c && Object.assign({}, c, { up: false })); } };     // 답장에는 처음 푼 기록만
        track('ring_catch', { k: 'case', ms: Math.round(r.ms), miss: r.miss });
        function reply(b) { var s = St.get(), t = any(TT.share && TT.share.ans) || L('{t} 만에 잡았다.', 'Caught in {t}.'); track('ring_share', { k: 'ans' }); send(b, t.replace('{t}', dur(rec[0])), K.qAns(o.code, { ms: rec[0], miss: rec[1], k: myRk(), id: s.id, by: s.name })); }
        function fin(c) { end(r, o.cs, c, own ? { k: L('내가 만든 사건', 'Your own case'), note: L('내 사건', 'your own'), next: [L('하나 더 훔치기', 'Steal another'), ''], go: function () { steal(); }, side: [homeB()] }
          : { k: L(by + '의 사건', by + '’s case'), note: free ? L('이미 푼 사건', 'already solved') : null, pre: St.get().name ? null : nameBox(), next: [L('갚아 주기', 'Get even'), L('하나 훔쳐서 답장에 붙여 보내요', 'Steal one back and send both')], go: function () { steal(0, back); }, side: [sub('reply', L('답장만 보내기', 'Just reply'), reply), homeB()] }); }
        fin(c);
      } });
    }
  }
  /* 훔친 시간 적기: 내가 만든 사건 code 를 a = { id, ms, miss, by } 가 풀었다. 같은 사람은 한 번만 → { lost, old } */
  function got(code, a) {
    var d = St.get(), m = code && d.made[code]; if (!m) return null; var lost = K.lost(a.ms, a.miss), old = m.by[a.id];
    if (!old && a.id !== d.id) { St.put(function (x) { x.made[code].by[a.id] = [a.ms, a.miss, a.by]; x.stole += lost; }); track('ring_answer'); } return { lost: lost, old: old };
  }
  /* 답장인데 이 기기에는 그 사건이 없다: 단톡방의 다른 친구이거나, 만든 브라우저가 아니다 */
  function relayed(o) {
    var a = o.ans, by = a.by || L('누군가', 'Somebody'); track('ring_relay');
    var e = mount(S.host(), 'rg-end sealed in', [lineup(o.cs.b.g, -1), el('div', { class: 'pap' }, [el('i', { class: 'k', text: L('잡았다는 답장', 'A “gotcha” reply') + titled(o.rk, K.RANKS, o.by) }), el('h2', { text: L(by + '의 기록 ' + mmss(K.lost(a.ms, a.miss)), by + ': ' + mmss(K.lost(a.ms, a.miss))) }), row(L('훔친 것', 'Taken'), itemOf(o.cs), missT(a.miss)), el('p', { class: 'ps', text: L('내가 만든 사건이면, 만든 브라우저에서 열어야 훔친 시간이 쌓여요.', 'Your case? Open this in the browser you made it in to collect the time.') })]),
      el('div', { class: 'bs' }, [big('go', L('나도 잡아 보기', 'Try it myself'), L('더 빨리 잡을 수 있을까?', 'Think you can beat that?'), function () { caseIn({ code: o.code, cs: o.cs, by: '', src: '?c=' + o.code }); }), homeB()])]); show(e); MYS.dev.reg('rg.case', e);
  }
  /* 답장: 내 기기에서 만든 사건이면 훔친 시간이 쌓인다(같은 사람은 한 번) */
  function answer(o) {
    var d = St.get(), m = d.made[o.code], a = o.ans, by = a.by || L('친구', 'A friend'); if (!m) { relayed(o); return; }
    var z = got(o.code, a), lost = z.lost, old = z.old, hk = K.rank(Q.stole(), K.HANDS), ck = K.check(o.cs);
    var e = mount(S.host(), 'rg-end sealed', [lineup(o.cs.b.g, ck.ok ? ck.thief : -1), el('div', { class: 'pap' }, [el('i', { class: 'k', text: L('돌아온 답장', 'The reply') + titled(o.rk, K.RANKS, o.by) }), el('h2', { text: L(by + '에게 ' + dur(a.ms) + ' 만에 잡혔어요', by + ' caught you in ' + dur(a.ms)) }), row(L('헛다리', 'Misses'), String(a.miss)), row(L('훔친 시간', 'Stolen'), el('b', { class: 'bigt', text: '+' + mmss(lost) }), old ? L('이미 적었어요', 'already counted') : null), row(L('모두', 'Total'), dur(Q.stole()), L(hk.ko, hk.en))]),
      el('div', { class: 'bs' }, [big('again', L('하나 더 훔치기', 'Steal again'), L('이번엔 더 헷갈리게', 'Harder this time'), function () { steal(); }), homeB()])]); show(e); MYS.dev.reg('rg.answer', e); S.sfx('stamp');
  }
  function broken() { var e = mount(S.host(), 'rg-end sealed', [arts([{ w: 'bom', ex: 'panic', on: 1 }]), el('div', { class: 'pap' }, [el('h2', { text: L('링크가 잘렸어요', 'This link is cut off') }), el('p', { class: 'ps', text: L('보낸 사람에게 다시 받아 주세요.', 'Ask your friend to send it again.') })]), el('div', { class: 'bs' }, [big('day', L('오늘의 어둠', 'Tonight’s Dark'), '', function () { day(Q.today()); }), homeB()])]); show(e); }
  function dayIn(o) {
    var n = o.day.n, t = Q.today(), by = o.by || L('친구', 'A friend'); if (n > t + 1 || n < t - 30) { Q.home(); return; }
    var s0 = St.get(), y0 = s0.day[n], self = y0 && y0.r.length > 2 && Math.abs(y0.t - o.day.ms) < 100 && (o.by || '') === (s0.name || '');       // 내가 보낸 도전장을 내가 연 것
    if (!self) St.put(function (d) { var f = d.foe[n] || (d.foe[n] = []); if (!f.some(function (x) { return x.by === o.by && x.ms === o.day.ms; }) && f.length < 20) f.push({ by: o.by, ms: o.day.ms, miss: o.day.miss }); trim(d.foe, 12); }); var y = St.get().day[n]; if (y && y.r.length > 2) { daySum(n); return; }
    var e = mount(S.host(), 'rg-end sealed in', [arts([{ w: 'bom', ex: 'serious', on: 1 }]), el('div', { class: 'pap' }, [el('i', { class: 'k', text: L('도전장 · 오늘의 어둠 ' + n + '호', 'Challenge · Tonight’s Dark No. ' + n) }), el('h2', { text: L(by + '의 기록 ' + mmss(o.day.ms), by + ': ' + mmss(o.day.ms)) }), row(L('헛다리', 'Misses'), String(o.day.miss), titled(o.rk, K.RANKS).slice(3)), el('p', { class: 'ps', text: L('같은 세 판, 더 빠른 쪽이 이겨요. 첫 도전만 남아요.', 'Same three rooms. Faster time wins. First try only.') })]), el('div', { class: 'bs' }, [big('go', L('받아들이기', 'Accept'), St.get().tut ? '' : L('연습 한 판 먼저 · 30초', 'One quick warm-up first'), function () { day(n, function () { dayIn(o); }); }), homeB()])]); show(e); MYS.dev.reg('rg.case', e);
  }
  /* 주소에 사건·도전장이 있으면 그것부터. 있으면 true */
  Q.link = function () { var o = null, src = location.search; if (!/[?&][cad]=/.test(src)) src = MYS.store.sget(INK, '') || ''; try { o = K.fromUrl(src); if (o && o.cs && !o.ans) o.src = src; } catch (e) { MYS.dev.err('ring:url', e); } if (!o) return false; preload(); try { var kp = (location.search.match(/[?&]utm_[a-z]+=[\w.-]+/g) || []).map(function (x) { return x.slice(1); }); if (MYS.dev.on) kp.unshift('dev=1'); history.replaceState(null, '', location.pathname + (kp.length ? '?' + kp.join('&') : '')); } catch (e) {} if (o.broken) broken(); else if (o.ans) answer(o); else if (o.cs) caseIn(o); else dayIn(o); return true; };
  Q.kit = { mount: mount, show: show, page: page, btn: btn, big: big, sub: sub, row: row, run: run, end: end, credit: credit, dur: dur, mmss: mmss, missT: missT, homeB: homeB, track: track, itemOf: itemOf, many: many };
  Q.day = day; Q.night = night; Q.mine = steal; Q.close = drop; Q.shown = function () { return !!cur; }; Q._cur = function () { return cur; };

  /* 연습 판(4×4, 어둠 6초): 정각이 2초째, 은하가 4초째에 느꼈다. 2초 만에 정각 옆에 닿고 6초 안에 돌아올 수 있는 사람은 연뿐이다 */
  function TUT() { var at = function (x, y) { return y * 4 + x; }, path = [at(2, 3), at(2, 2), at(2, 1), at(1, 1), at(1, 2), at(1, 3), at(2, 3)], b = { c: 4, r: 4, x: [at(0, 0)], g: [{ w: 'jg', at: at(3, 1), k: 't' }, { w: 'eh', at: at(0, 2), k: 't' }, { w: 'yeon', at: at(2, 3), k: 't' }], it: at(1, 1), L: 6 }; return { cs: { b: b, say: [4, 16, 0], th: 0, im: 5 }, thief: 2, path: path }; }
  Q.TUT = TUT;
  /* 부팅: 사건·도전장 링크(?c= ?d=)로 온 사람은 여기부터. 방 링크(?r=)가 먼저다 */
  var show0 = MYS.entry.show;
  MYS.entry.show = function () {
    var m = MYS.dev.on && /[?&]ring=(\w+)(?::(\d+))?/.exec(location.search); if (S.group && S.group.linkCode()) return show0();
    if (m) { var f = { home: Q.home, day: function () { day(+m[2] || Q.today()); }, night: function () { night(+m[2] || St.get().night); }, steal: function () { steal(+m[2] || 0); } }[m[1]]; if (f) { f(); return true; } }
    return Q.link() || show0();
  };
  MYS.bus.on('lang', function () { if (cur && cur.classList && cur.classList.contains('rg-home')) Q.home(); });
  MYS.mods.add('ring.play');
})();
