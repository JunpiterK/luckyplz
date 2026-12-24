/* 10분 사건부 「한 획 도둑」 — wall: 도둑 게시판. 모르는 사람이 붙인 사건을 잡고, 내가 붙인 사건은 내가 없는 동안에도 시간을 훔친다.
   이름도 글도 없다. 서버가 준 투숙객 번호뿐이다. 서버 함수 여섯(ring_put · deal · done · mine · top · bad)은 supabase/migrations/2026-12-24-ring-wall.sql,
   아직 안 올린 동안에는(404) 이 화면이 아예 안 보이고 나머지 놀이는 그대로 돈다. 로컬은 ?dev=1&wall=http://127.0.0.1:포트 로만 붙는다(운영 DB 를 건드리지 않게). */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1, K = MYS && MYS.ringCode, G = MYS && MYS.ringRules, Q = S && S.ring, U = Q && Q.kit; if (!U || !K || !G) return;
  var el = S.el, L = S.L, W = Q.wall = {}, KEY = 'lp_mys_wall', N = 4, REST = 6e5;
  /* 공개 키 — public/js/supabase-config.js 와 같은 값 */
  var PUB = 'sb_publishable_Ypa1NMQCVGxFWidBOd5iEA_ECBldTAb', dv = MYS.dev.on && /[?&]wall=(http:\/\/127\.0\.0\.1:\d+)/.exec(location.search), base = dv ? dv[1] : /(^|\.)luckyplz\.com$/.test(location.hostname) ? 'https://jkrpxijybuljdxkrbsan.supabase.co' : '';

  /* ══ 이 기기의 장부 ══ me 는 이 기기만 아는 열쇠, no 는 남에게 보이는 번호 */
  function uuid() { try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {} var a = new Uint8Array(16); crypto.getRandomValues(a); a[6] = a[6] & 15 | 64; a[8] = a[8] & 63 | 128; var h = Array.from(a, function (x) { return (x + 256).toString(16).slice(1); }).join(''); return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-'); }
  function get() { var d = MYS.store.get(KEY, null); if (d && d.v === 1 && d.me) return d; d = { v: 1, me: uuid(), no: null, stole: 0, seen: 0, plays: 0, made: 0, cases: [], at: 0, off: 0, ok: 0, put: {}, got: {}, cut: {}, due: {} }; MYS.store.set(KEY, d); return d; }
  function put(fn) { var d = get(); fn(d); MYS.store.set(KEY, d); return d; }
  function trim(o, n) { var k = Object.keys(o); while (k.length > n) delete o[k.shift()]; }
  function call(fn, a) {
    if (!base) return Promise.reject(new Error('off')); var ac = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ac) ac.abort(); }, 8000);
    return fetch(base + '/rest/v1/rpc/' + fn, { method: 'POST', cache: 'no-store', headers: { apikey: PUB, Authorization: 'Bearer ' + PUB, 'Content-Type': 'application/json' }, body: JSON.stringify(a || {}), signal: ac ? ac.signal : undefined }).then(function (r) { clearTimeout(t); if (r.status === 404) put(function (d) { d.off = Date.now(); d.ok = 0; }); if (!r.ok) throw new Error(fn + ' ' + r.status); return r.json(); }, function (e) { clearTimeout(t); throw e; });
  }
  /* 함수가 없다는 답(404)을 받으면 10분 쉰다. 길게 쉬면 게시판이 열린 뒤에도 그 기기에서만 안 보인다(여섯 시간으로 뒀다가 여는 날 그랬다) */
  function closed(d) { return !base || d.off && Date.now() - d.off < REST; }
  /* 게시판이 있나. 있으면 내 장부까지 받아 둔다(1분에 한 번) → 장부 또는 null */
  W.sync = function (force) {
    if (!base) return Promise.resolve(null); var d = get(); if (closed(d)) return Promise.resolve(null); if (!force && d.ok && Date.now() - d.at < 60000) return Promise.resolve(d);
    return flush().then(function () { return call('ring_mine', { p_me: d.me }); }).then(function (r) {
      if (!r || !r.ok) return null; return put(function (x) { x.ok = 1; x.off = 0; x.at = Date.now(); x.no = r.no; x.stole = +r.stole || 0; x.made = r.made | 0; x.plays = r.plays | 0; x.cases = (r.cases || []).slice(0, 20); });
    }).catch(function () { return null; });
  };
  W.on = function () { if (!base) return false; var d = get(); return !!d.ok && !closed(d); };
  W.stole = function () { return base ? +get().stole || 0 : 0; };
  function gain(d) { return Math.max(0, (+d.stole || 0) - (+d.seen || 0)); }
  /* 이야기 첫 화면: 사건을 붙여 본 사람에게만 한 번 물어, 자리 비운 사이 훔친 시간이 있으면 그 말부터 한다 */
  W.badge = function () { var g = W.on() ? gain(get()) : 0; return g ? L('자리 비운 사이 ' + S.ring.dur(g) + ' 훔쳤어요', S.ring.dur(g) + ' stolen while you were out') : null; };
  W.tell = function (fn) { if (!W.on() || !get().no) return; W.sync().then(function (d) { var t = d && W.badge(); if (t) fn(t); }); };
  function guest(no) { return no ? L('투숙객 ' + no, 'Guest ' + no) : L('분실물 센터', 'Lost & Found'); }
  /* 푼 결과는 적혔다는 답이 올 때까지 들고 있는다 */
  function flush() {
    var d = get(), k = Object.keys(d.due); if (!k.length) return Promise.resolve(); return k.slice(0, 5).reduce(function (p, id) { return p.then(function () { return sendDone(id); }); }, Promise.resolve()).catch(function () {});
  }
  function sendDone(id) { var v = get().due[id]; if (!v) return Promise.resolve(null); return call('ring_done', { p_me: get().me, p_case: +id, p_ms: v[0], p_miss: v[1], p_ok: true }).then(function (r) { put(function (x) { delete x.due[id]; }); return r; }); }

  /* ══ 첫 화면의 카드 ══ */
  var ICON = '<svg viewBox="0 0 60 60" aria-hidden="true"><g stroke="#14162c" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" fill="none"><rect x="5" y="7" width="50" height="46" rx="3" fill="#b98a55"/><path d="M12 15l17-2 2 24-17 2z" fill="#fffaf0"/><path d="M35 17l14 2-3 19-14-2z" fill="#f6ecd4"/><path d="M17 20l8-1M17.500 25l8-1M40 25l5 .7M39.300 29.500l5 .7" stroke-width="1.600"/><circle cx="21" cy="13.500" r="2.600" fill="#c5371f"/><circle cx="42.500" cy="17.500" r="2.600" fill="#c5371f"/><path d="M21 14L42 18" stroke="#c5371f" stroke-width="1.600"/></g></svg>';
  W.card = function (mk) {
    if (!W.on()) return null; var g = gain(get());
    return mk('wall', ICON, L('도둑 게시판', 'The Wanted Wall'), g ? L('자리 비운 사이 ' + S.ring.dur(g) + ' 훔쳤어요', S.ring.dur(g) + ' stolen while you were out') : L('모르는 사람이 붙인 사건 잡기', 'Cases pinned by strangers'), g ? el('i', { class: 'nu', text: '+' + U.mmss(g) }) : null, W.open);
  };

  /* ══ 내 사건 붙이기(봉인 카드의 단추) ══ */
  W.pin = function (code) {
    if (!W.on()) return null; var d = get(), b, busy = false, txt = function (t) { b.textContent = t; };
    b = U.sub('pin', '', function () {
      if (busy || get().put[code]) return; busy = true; b.disabled = true; txt(L('붙이는 중…', 'Pinning…'));
      call('ring_put', { p_me: d.me, p_code: code }).then(function (r) {
        if (r && r.ok) { put(function (x) { x.put[code] = r.id; x.no = r.no; x.at = 0; trim(x.put, 60); }); b.classList.add('done'); txt(L('붙였어요 · 투숙객 ' + r.no, 'Pinned · you are Guest ' + r.no)); S.sfx('tagon'); MYS.ui.vib(20); U.track('ring_pin'); return; }
        var e = r && r.err; txt(e === 'full' ? L('오늘은 게시판이 꽉 찼어요', 'The wall is full for today') : e === 'dup' ? L('똑같은 사건이 벌써 있어요', 'That exact case is already up') : L('이 사건은 못 붙여요', 'This one can’t be pinned')); S.sfx('nope');
      }).catch(function () { busy = false; b.disabled = false; txt(L('안 붙었어요. 다시 누르기', 'That failed. Tap to retry')); S.sfx('nope'); });
    });
    if (d.put[code]) { b.disabled = true; b.classList.add('done'); txt(L('게시판에 붙어 있어요', 'It’s on the wall')); } else txt(L('게시판에도 붙이기', 'Pin it on the wall')); return b;
  };

  /* ══ 게시판 ══ */
  /* 호텔이 붙인 사건: 사람이 붙인 것이 모자란 날에도 네 장은 걸려 있다. 날마다 바뀌고, 순위에는 안 들어간다 */
  function house(k) {
    var d = get(), t = Q.today(), ks = []; for (var i = 0; ks.length < k && i < 8; i++) if (!d.got['h' + t + '.' + i]) ks.push(i);
    return new Promise(function (ok) { U.many(ks.map(function (i) { return { seed: G.hash('wall:' + t + ':' + i), lv: [2, 3, 4, 3, 5, 4, 2, 5][i] }; }), function (zs) { ok(zs.map(function (z, j) { if (z) z.im = (t * 5 + ks[j]) % 64; return z && { key: 'h' + t + '.' + ks[j], id: 0, no: 0, cs: z, thief: z.thief, plays: 0, avg: null }; }).filter(Boolean)); }); });
  }
  function read(c) { var cs = K.unpack(c.code), ch = cs && K.check(cs); if (!ch || !ch.ok) { call('ring_bad', { p_me: get().me, p_case: c.id }).catch(function () {}); return null; } return { key: String(c.id), id: c.id, no: c.no, cs: cs, thief: ch.thief, plays: c.plays | 0, avg: c.avg }; }
  function soon(fn) { return new Promise(function (ok) { setTimeout(function () { var r = null; try { r = fn(); } catch (e) { MYS.dev.err('ring:wall', e); } ok(r); }, 0); }); }
  function deal() {
    var d = get(); return call('ring_deal', { p_me: d.me, p_n: 6 }).then(function (r) { return r && r.ok ? r.cases || [] : []; }, function () { return []; }).then(function (a) {
      a = a.filter(function (c) { return c && c.id && !get().got[c.id]; }); var out = []; return a.reduce(function (p, c) { return p.then(function () { return out.length >= N ? null : soon(function () { return read(c); }).then(function (x) { if (x) out.push(x); }); }); }, Promise.resolve()).then(function () { return out.length < N ? house(N - out.length).then(function (h) { return out.concat(h); }) : out; });
    });
  }
  function poster(c, i) {
    var b = U.btn('wp', 'case' + i, [el('i', { class: 'pn', 'aria-hidden': 'true' }), el('span', { class: 'wl', text: L('수배', 'WANTED') }), el('i', { class: 'im', 'aria-hidden': 'true' }), el('b', { text: c.id ? guest(c.no) : U.itemOf(c.cs) }), el('em', { text: L('어둠 ' + c.cs.b.L + '초 · 손님 ' + c.cs.b.g.length + '명', c.cs.b.L + 's dark · ' + c.cs.b.g.length + ' guests') }), el('em', { class: 'av', text: !c.id ? L('호텔이 붙인 사건', 'Pinned by the hotel') : c.plays ? L('평균 ' + U.mmss(c.avg) + ' 뺏김 · ' + c.plays + '명', 'takes ' + U.mmss(c.avg) + ' · ' + c.plays + (c.plays > 1 ? ' tries' : ' try')) : L('아직 아무도 못 잡았어요', 'Nobody has tried it yet') })], function () { play(c); });
    b.querySelector('.im').innerHTML = S.ringItem(c.cs.im | 0); b.style.setProperty('--ro', [-1.4, 1.1, 0.9, -1.2][i % 4] + 'deg'); b.style.animationDelay = i * 70 + 'ms'; return b;
  }
  W.open = function () {
    U.track('ring_wall'); var d = get(), g = gain(d), grid = el('div', { class: 'wg', 'aria-busy': 'true' }), top = el('div', { class: 'wt', hidden: 'hidden' }), my = mine(d);
    for (var i = 0; i < N; i++) grid.appendChild(el('i', { class: 'wp ph', 'aria-hidden': 'true' }));
    var e = U.mount(S.host(), 'rg-wall', [el('i', { class: 'rg-bg', 'aria-hidden': 'true' }), el('div', { class: 'rg-top' }, [U.btn('rg-ib', 'back', '‹', function () { Q.home(); }), el('div', { class: 't' }, [el('b', { text: L('도둑 게시판', 'The Wanted Wall') }), el('i', { text: d.no ? L('나는 ' + guest(d.no), 'You are ' + guest(d.no)) : L('잡으면 남은 시간이 내 것', 'Catch one, keep the time') })])]),
      g ? el('p', { class: 'wn' }, [el('b', { text: '+' + U.mmss(g) }), L(' 자리 비운 사이 훔친 시간', ' stolen while you were out')]) : null, grid,
      el('div', { class: 'bs' }, [U.sub('more', L('다른 사건', 'Other cases'), function () { fill(); }), U.sub('mine', L('내가 훔치기', 'Be the thief'), function () { Q.mine(); })]), my, top]);
    var bg = S.url('bg_curtain'); if (bg) e.querySelector('.rg-bg').style.backgroundImage = 'url("' + bg + '")'; U.show(e); U.page(false); MYS.dev.reg('rg.wall', e); if (g) { S.sfx('peel'); put(function (x) { x.seen = x.stole; }); }
    var turn = 0; function fill() { var t = ++turn; grid.setAttribute('aria-busy', 'true'); grid.classList.add('wait'); deal().then(function (a) { if (t !== turn || !e.isConnected) return; grid.textContent = ''; grid.classList.remove('wait'); grid.removeAttribute('aria-busy'); a.forEach(function (c, i) { grid.appendChild(poster(c, i)); }); if (!a.length) grid.appendChild(el('p', { class: 'no', text: L('오늘 사건은 다 잡았어요. 하나 붙여 볼래요?', 'You caught every case. Pin one of your own?') })); else S.sfx('tagon'); }); }
    fill(); call('ring_top', {}).then(function (r) { if (!e.isConnected || !r || !r.ok) return; tops(top, r); }).catch(function () {});
  };
  function tops(box, r) {
    var no = get().no, t = (r.thieves || []).slice(0, 5); box.hidden = false; box.appendChild(el('h3', { text: L('이번 주 큰손', 'Biggest hands this week') }));
    if (!t.length) { box.appendChild(el('p', { text: L('아직 비어 있어요. 세 사람 넘게, 다섯 번 풀리면 올라요.', 'Still empty. Five solves by three people get you on it.') })); return; }
    box.appendChild(el('ol', null, t.map(function (q, i) { return el('li', { class: q.no === no ? 'me' : '' }, [el('i', { text: String(i + 1) }), el('b', { text: guest(q.no) }), el('span', { text: L('판당 ' + U.mmss(q.avg), U.mmss(q.avg) + ' a case') })]); }))); if (r.stolen) box.appendChild(el('p', { text: L('이번 주에 털린 시간 ' + U.dur(r.stolen), U.dur(r.stolen) + ' stolen in all this week') }));
  }
  function mine(d) {
    var a = (d.cases || []).filter(function (c) { return c.plays > 0; }).slice(0, 3); if (!d.made) return null;
    return el('div', { class: 'wt' }, [el('h3', { text: L('내 사건 ' + d.made + '건 · ' + d.plays + '번 풀림', 'My ' + d.made + (d.made > 1 ? ' cases' : ' case') + ' · ' + d.plays + ' solves') }), a.length ? el('ol', null, a.map(function (c) { var cs = K.unpack(c.code), i = el('i', { class: 'im' }); i.innerHTML = cs ? S.ringItem(cs.im | 0) : ''; return el('li', null, [i, el('b', { text: cs ? U.itemOf(cs) : '—' }), el('span', { text: L(c.plays + '명 · 평균 ' + U.mmss(c.avg), c.plays + ' × ' + U.mmss(c.avg)) })]); })) : el('p', { text: L('아직 아무도 안 풀었어요. 곧 누가 걸려들 거예요.', 'No victims yet. Give it time.') })]);
  }

  /* ══ 한 건 ══ */
  function play(c) {
    var d = get(), cut = d.cut[c.key] || {}, ti = L(guest(c.no) + '의 사건', guest(c.no) + '’s case'); U.track('ring_wall_open', { h: c.id ? 0 : 1 });
    function hold(x) { put(function (y) { var o = y.cut[c.key] || { ms: 0, miss: 0 }; y.cut[c.key] = { ms: Math.max(o.ms, x.ms | 0), miss: Math.max(o.miss, x.miss | 0) }; trim(y.cut, 20); }); }
    U.run({ cs: c.cs, thief: c.thief, title: ti, sub: L('도둑 게시판', 'The Wanted Wall'), ms: cut.ms, miss: cut.miss, onHold: hold, onQuit: function (x) { hold(x); W.open(); }, onDone: function (r) {
      var c0 = get().got[c.key] ? null : U.credit(K.back(r.ms, r.miss)), note = el('p', { class: 'ps', text: c.id ? L('뺏긴 시간은 ' + guest(c.no) + '에게 갔어요.', 'The time you lost went to ' + guest(c.no) + '.') : L('호텔이 붙인 사건이라 뺏긴 시간은 없던 걸로 해요.', 'A hotel case. Nobody keeps the time you lost.') });
      put(function (x) { x.got[c.key] = 1; delete x.cut[c.key]; trim(x.got, 500); if (c.id) x.due[c.id] = [K.sec(r.ms), r.miss]; }); U.track('ring_catch', { k: 'wall', ms: Math.round(r.ms), miss: r.miss });
      U.end(r, c.cs, c0, { k: ti, extra: note, note: L('이미 푼 사건', 'already solved'), next: [L('다음 사건', 'Next case'), L('게시판으로', 'Back to the wall')], go: W.open, side: [U.sub('mine', L('내가 훔치기', 'Be the thief'), function () { Q.mine(); }), U.homeB()] });
      if (c.id) sendDone(String(c.id)).then(function (z) { if (!z || !z.ok || !note.isConnected) return; note.textContent = z.faster == null ? L('이 사건을 처음 잡은 사람이에요!', 'You are the first to crack this one!') : L('이 사건을 푼 사람 ' + z.faster + '%보다 빨랐어요.', 'Faster than ' + z.faster + '% of everyone who tried it.'); }).catch(function () {});
    } });
  }
  W._get = get; W._call = call;
  MYS.mods.add('ring.wall');
})();
