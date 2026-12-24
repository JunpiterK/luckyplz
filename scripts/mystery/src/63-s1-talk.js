/* 10분 사건부 시즌 1 — talk: 말 상자·서술·고르기·세 칸 답·살펴보기·꼬리표 수첩·지난 말.
   화면 아무 데나 누르면 넘어간다. 글이 찍히는 중에 누르면 먼저 다 보인다. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.stage) return;
  var el = S.el, T = S.talk = {}, d = {}, log = [], tags = [], st = null, met = {};

  T.build = function () {
    var host = S.stage.d.talk; if (d.box) return;
    d.box = el('div', { class: 's1-box', hidden: true }, [
      d.name = el('div', { class: 's1-name' }), d.txt = el('p', { class: 's1-txt' }), d.more = el('i', { class: 's1-more', 'aria-hidden': 'true' })
    ]);
    d.live = el('div', { class: 's1-sr', 'aria-live': 'polite' });
    d.pick = el('div', { class: 's1-pick', hidden: true });
    host.appendChild(d.pick); host.appendChild(d.box); host.appendChild(d.live);
    S.stage.d.root.addEventListener('click', function (e) { if (st && !(e.target.closest && e.target.closest('button,a,input,.s1-toy,.s1-sheet,.s1-title,.s1-spots,.s1-hud'))) T.tap(); });
    MYS.dev.reg('s1.box', d.box);
  };
  T.d = d;

  /* ── 한 줄 말하기: 누를 때까지 기다린다 ── */
  function type(text, cps) {
    var i = 0, n = text.length, g = S.gen, done = false, on = el('span', { class: 'on' }), off = el('span', { class: 'off', text: text }), t0 = performance.now();
    d.txt.textContent = ''; d.txt.appendChild(on); d.txt.appendChild(off);
    function put(k) { on.textContent = text.slice(0, k); off.textContent = text.slice(k); }
    return { full: function () { if (!done) { done = true; put(n); d.box.classList.add('full'); } }, isDone: function () { return done; },
      run: function () { var me = this; (function f() { if (done || g !== S.gen) return; var k = Math.min(n, Math.floor((performance.now() - t0) / 1000 * cps)); if (k !== i) { if (S.sfx && k % 3 === 0 && k > i) S.sfx('type'); i = k; put(i); } if (i >= n) { me.full(); return; } requestAnimationFrame(f); })(); } };
  }
  function line(kind, who, text, opt) {
    T.build(); opt = opt || {}; var w = who && S.meta.who[who], g = S.gen;
    d.box.hidden = false; d.box.className = 's1-box k-' + kind + (opt.off ? ' voice' : ''); d.box.setAttribute('data-who', who || '');
    d.name.textContent = w ? S.tx(w) : ''; d.name.hidden = !w;
    /* 그 화에서 처음 입을 열 때만 이름 옆에 무슨 사람인지 붙인다 — 여덟 명을 외우게 하지 않는다 */
    if (w && w.r && kind === 'say' && met[who] !== 2) { if (!met[who] || !opt.off) { d.name.appendChild(el('small', { text: S.L(w.r, w.re) })); } met[who] = opt.off && !met[who] ? 1 : 2; } if (w) d.box.style.setProperty('--nc', w.c); else d.box.style.removeProperty('--nc');
    void d.box.offsetWidth; d.box.classList.add('in'); d.live.textContent = (w ? S.tx(w) + ': ' : '') + text;
    log.push({ who: who, t: text }); if (log.length > 160) log.shift();
    var ty = type(text, S.lang() === 'ko' ? 34 : 62); d.txt.classList.toggle('long', S.lang() === 'ko' ? text.length > 34 : text.length > 78);
    if (S.fast || S.quick || MYS.ui.reduceMotion()) ty.full(); else ty.run();
    if (opt.stay) return Promise.resolve(ty);
    return new Promise(function (ok) {
      var t0 = performance.now(), me = st = { tap: function () { if (g !== S.gen) return; if (!ty.isDone()) { ty.full(); return; } if (performance.now() - t0 < 120) return; if (st === me) st = null; ok(); } };
      if (S.fast) setTimeout(function () { ty.full(); t0 = 0; me.tap(); }, S.auto || 60);
      else if (S.quick) setTimeout(function () { if (S.quick && st === me) { ty.full(); t0 = 0; me.tap(); } }, S.pencil && S.pencil.on ? 800 + text.length * (S.lang() === 'ko' ? 45 : 24) : 260);   // 빨간 연필을 든 사람은 읽으며 찾는다
    });
  }
  T.tap = function () { if (st) st.tap(); };
  /* 말 없는 장면: 누르면(min ms 뒤부터) 넘어가고, max ms 가 지나면 저절로 넘어간다. max 0 = 누를 때까지 */
  T.gate = function (min, max) {
    var g = S.gen, t0 = performance.now(); if (S.fast) return S.wait(60);
    return new Promise(function (ok) {
      var me = st = { tap: function () { if (g !== S.gen || st !== me || performance.now() - t0 < min) return; st = null; ok(); } };
      if (S.quick) max = Math.min(max || 1e9, min + 260); if (max) setTimeout(function () { me.tap(); }, Math.max(min, max) + 20);
    });
  };
  /* 소품에 적힌 글: 이미 눈앞에 적혀 있다 → 아래에 되풀이하지 않고 지난 말과 읽어 주기에만 남긴다 */
  T.see = function (text) {
    T.build(); T.hide(); d.live.textContent = text; log.push({ who: null, t: text });
    var m = el('i', { class: 's1-seen', 'aria-hidden': 'true' }); S.stage.d.talk.appendChild(m); S.wait(1500).then(function () { m.classList.add('on'); });
    return T.gate(650, 0).then(function () { m.remove(); });
  };
  T.waiting = function () { return !!st; };
  T.say = function (who, ex, text) {
    var off = ex === 'off', p = off ? Promise.resolve() : S.stage.show(who, ex);
    if (off) S.stage.focus(S.stage.has(who) ? who : null);
    return p.then(function () { return line('say', who, text, { off: off && !S.stage.has(who) }); });
  };
  T.nar = function (text) { S.stage.focus(null); return line('nar', null, text); };
  T.hint = function (text) { return line('hint', null, text, { stay: true }); };
  T.hide = function () { st = null; if (d.box) { d.box.classList.remove('in'); d.box.hidden = true; } if (d.pick) { d.pick.hidden = true; d.pick.textContent = ''; } };
  T.log = function () { return log; };
  T.reset = function () { T.hide(); log = []; tags = []; met = {}; if (S.stage.d.talk) [].forEach.call(S.stage.d.talk.querySelectorAll('.s1-seen'), function (m) { m.remove(); }); };

  /* ── 짐표 단추 ── */
  /* 대사를 연달아 넘기던 손가락이 막 뜬 보기를 고르지 않게: 뜨고 0.7초, 그 사이에 또 누르면 조금 더(길어도 1.9초) */
  var born = 0, shut = 0;
  function fresh() { born = performance.now(); shut = born + 700; }
  function early(e) { var n = performance.now(); if (!e.isTrusted || S.fast || n >= shut || n > born + 1900) return false; shut = n + 350; return true; }
  function tagBtn(o, i, fn, cls) {
    var b = el('button', { type: 'button', class: 's1-tag ' + (cls || ''), 'data-i': i, style: { animationDelay: (i * 55) + 'ms' } }, [el('i', { class: 'hole' }), el('span', { text: S.tx(o) })]);
    b.addEventListener('click', function (e) { e.stopPropagation(); if (b.disabled || early(e)) return; fn(b, i); }); return b;
  }
  T.tagBtn = tagBtn;
  /* 고르기: 하나 고르면 끝 */
  T.choose = function (items, o) {
    T.build(); fresh(); o = o || {}; var g = S.gen; d.pick.hidden = false; d.pick.textContent = ''; d.pick.className = 's1-pick n' + items.length;
    return new Promise(function (ok) {
      items.forEach(function (it, i) {
        var b = tagBtn(it, i, function (bt) {
          if (g !== S.gen) return; S.sfx('tag'); MYS.ui.vib(10); d.pick.classList.add('done'); bt.classList.add('sel'); S.wait(S.fast ? 20 : 210).then(function () { d.pick.hidden = true; d.pick.textContent = ''; log.push({ who: 'me', t: S.tx(it) }); ok(i); });
        }, it.seen ? 'seen' : ''); d.pick.appendChild(b); if (i === 0) MYS.dev.reg('s1.choice0', b);
      });
      if (S.fast) setTimeout(function () { var bs = d.pick.querySelectorAll('.s1-tag:not(.seen)'); if (bs[0]) bs[0].click(); }, 60);
    });
  };

  /* ── 세 칸 답 ── 한 칸씩. 틀리면 그 인물이 되받고 그 보기만 떨어진다 */
  T.ask = function (slots, onWrong) {
    T.build(); opts0(slots); var g = S.gen, form, picks = [], miss = 0;      // 틀린 보기를 지운 채 나갔다 와도 처음부터
    S.stage.offAll(); T.hide();
    form = el('div', { class: 's1-form' }, [el('div', { class: 'h' }, [el('b', { text: S.L('분실 경위서', 'WHAT HAPPENED') }), el('i', { text: S.L('조수가 채운다', 'Assistant fills in') })])].concat(slots.map(function (s, i) { return el('div', { class: 'row', 'data-i': i }, [el('span', { text: S.tx(s) }), el('b')]); })));
    S.stage.d.over.appendChild(form); S.sfx('paper');
    function slot(i) {
      if (i >= slots.length) return Promise.resolve();
      var s = slots[i], opts = MYS.rng.shuffle(MYS.rng.mulberry32(MYS.rng.hash(s.ko + s.opts[0].ko)), s.opts), row = form.querySelector('.row[data-i="' + i + '"]');
      [].forEach.call(form.querySelectorAll('.row'), function (r) { r.classList.toggle('now', r === row); }); form.classList.remove('away');
      function again() {
        fresh(); d.pick.hidden = false; d.pick.className = 's1-pick n4 grid'; d.pick.textContent = '';
        return new Promise(function (ok) {
          opts.forEach(function (o, k) { if (o.gone) return; var b = tagBtn(o, k, function (bt) { if (g !== S.gen || d.pick.classList.contains('done')) return; d.pick.classList.add('done'); bt.classList.add('sel'); S.sfx('tag'); setTimeout(function () { if (g === S.gen) ok(o); }, S.fast ? 10 : 200); }); if (o.ok && (MYS.dev.on || S.fast)) b.setAttribute('data-ok', '1'); d.pick.appendChild(b); });
          if (S.fast) setTimeout(function () { var b = d.pick.querySelector('[data-ok]') || d.pick.querySelector('.s1-tag'); if (b) b.click(); }, 80);
        }).then(function (o) {
          if (o.ok) { d.pick.hidden = true; row.querySelector('b').textContent = S.tx(o); row.classList.add('ok'); picks.push(S.tx(o)); S.sfx('write'); MYS.ui.vib(14); return S.wait(420); }
          miss++; o.gone = true; if (onWrong) onWrong(s, o); S.sfx('nope'); MYS.ui.vib([12, 40, 12]); d.pick.hidden = true; form.classList.add('away');
          return T.say(o.re.who, o.re.ex, S.tx(o.re)).then(function () { S.stage.offAll(); T.hide(); form.classList.remove('away'); return again(); });
        });
      }
      return again().then(function () { return slot(i + 1); });
    }
    return slot(0).then(function () { opts0(slots); form.classList.add('full'); S.sfx('stamp'); MYS.ui.vib(20); return S.wait(850); }).then(function () { form.classList.add('leave'); setTimeout(function () { form.remove(); }, 260); return { miss: miss, picks: picks }; });
  };
  function opts0(slots) { slots.forEach(function (s) { s.opts.forEach(function (o) { delete o.gone; }); }); }

  /* ── 살펴보기 ── 배경(look) 또는 소품(inspect) 위의 자리들. 하나 누를 때마다 run(ops) */
  T.look = function (items, spots, host, run) {
    var left = items.length, g = S.gen, wrap = host, btns = [];
    wrap.textContent = ''; wrap.classList.add('on'); S.stage.offAll();
    function hint() { T.hint(S.L('빛나는 곳을 눌러 보세요', 'Tap what glows') + '  ' + (items.length - left) + '/' + items.length); }
    return new Promise(function (ok) {
      items.forEach(function (it, i) {
        var p = spots[it.k]; if (!p) { left--; return; }
        var b = el('button', { type: 'button', class: 's1-spot', 'data-k': it.k, style: { left: p[0] * 100 + '%', top: p[1] * 100 + '%', animationDelay: (i * 0.35) + 's' }, 'aria-label': S.tx(it) }, [el('i'), el('span', { text: S.tx(it).split(/[:.(]/)[0] })]);
        b.addEventListener('click', function (e) {
          e.stopPropagation(); if (g !== S.gen || wrap.classList.contains('busy') || b.classList.contains('seen')) return;
          wrap.classList.add('busy'); S.sfx('tag'); MYS.ui.vib(10); T.hide();
          Promise.resolve(run(it)).then(function () { if (g !== S.gen) return; b.classList.add('seen'); left--; wrap.classList.remove('busy'); if (left <= 0) { wrap.classList.remove('on'); wrap.textContent = ''; T.hide(); ok(); } else { S.stage.offAll(); hint(); if (S.fast) auto(); } });
        });
        wrap.appendChild(b); btns.push(b); MYS.dev.reg('s1.spot.' + it.k, b);
      });
      /* 이름표가 화면 옆으로 나가지 않게 */
      var hr = (host.closest ? host.closest('.s1') || host : host).getBoundingClientRect();
      btns.forEach(function (b) { var s = b.lastChild, r = s.getBoundingClientRect(), dx = r.left < hr.left + 5 ? hr.left + 5 - r.left : r.right > hr.right - 5 ? hr.right - 5 - r.right : 0; if (dx) s.style.marginLeft = dx * 2 + 'px'; });
      /* 이름표끼리 겹치면 아래쪽 것을 더 내린다(320px 영어에서 둘이 포개졌다) */
      var put = []; btns.map(function (b) { return b.lastChild; }).sort(function (x, y) { return x.getBoundingClientRect().top - y.getBoundingClientRect().top; }).forEach(function (s) {
        var r = s.getBoundingClientRect(), t = r.top; put.forEach(function (q) { if (r.left < q.r + 3 && r.right > q.l - 3 && t < q.b + 3 && t + r.height > q.t - 3) t = q.b + 3; });
        if (t > r.top) s.style.marginTop = Math.ceil(t - r.top) + 'px'; put.push({ l: r.left, r: r.right, t: t, b: t + r.height });
      });
      hint(); if (S.fast) auto();
      function auto() { setTimeout(function () { var b = btns.filter(function (q) { return !q.classList.contains('seen'); })[0]; if (b) b.click(); }, 60); }
      if (left <= 0) ok();
    });
  };

  /* ── 꼬리표 수첩 ── */
  T.addTag = function (id, silent) {
    if (tags.indexOf(id) >= 0) return; tags.push(id); MYS.bus.emit('s1:tags', { n: tags.length }); if (silent) return;
    var m = S.meta.tag[id], t = el('div', { class: 's1-toast' }, [el('i', { class: 'hole' }), el('b', { text: S.tx(m) }), el('span', { text: S.L('꼬리표를 달았다', 'Tagged') })]);
    S.stage.d.over.appendChild(t); S.sfx('tagon'); setTimeout(function () { t.classList.add('leave'); setTimeout(function () { t.remove(); }, 400); }, 1500);
  };
  T.tags = function () { return tags.slice(); };
  T.setTags = function (a) { tags = a.slice(); MYS.bus.emit('s1:tags', { n: tags.length }); };
  function card(id) { var m = S.meta.tag[id]; return el('div', { class: 's1-card', 'data-id': id }, [el('i', { class: 'hole' }), el('b', { text: S.tx(m) }), el('span', { text: S.L(m.ko2, m.en2) })]); }
  /* 수첩에서 하나 고르기(정답 꼬리표를 찾을 때까지). no = 이번에는 빼고 보일 꼬리표(방금 본 것이라 물으나 마나 한 것) */
  T.pick = function (want, onWrong, title, no) {
    var g = S.gen; fresh(); return new Promise(function (ok) {
      var sh = sheet(title || S.L('어느 꼬리표일까?', 'Which tag?'), tags.filter(function (id) { return id === want || !no || no.indexOf(id) < 0; }).reverse().map(function (id) {
        var c = card(id); c.setAttribute('role', 'button'); c.setAttribute('tabindex', '0'); c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); c.click(); } }); if (id === want && MYS.dev.on) { c.setAttribute('data-ok', '1'); MYS.dev.reg('s1.pickok', c); }
        c.addEventListener('click', function (e) { e.stopPropagation(); if (g !== S.gen || c.classList.contains('no') || early(e)) return; if (id === want) { c.classList.add('yes'); S.sfx('tagon'); MYS.ui.vib(16); S.wait(420).then(function () { sh.close(); ok(id); }); } else { c.classList.add('no'); S.sfx('nope'); MYS.ui.vib([10, 30, 10]); if (onWrong) onWrong(id); } }); return c;
      }), { lock: true });
      if (S.fast) setTimeout(function () { var c = sh.e.querySelector('[data-id="' + want + '"]'); if (c) c.click(); }, 80);
    });
  };

  /* ── 시트(수첩·지난 말·메뉴가 같이 쓴다) ── */
  function sheet(title, kids, o) {
    o = o || {}; var e, me = { close: function () { if (!e) return; var q = e; e = null; q.classList.add('leave'); setTimeout(function () { q.remove(); }, 200); if (o.onclose) o.onclose(); } };
    e = me.e = el('div', { class: 's1-sheet mys-sheet ' + (o.cls || ''), role: 'dialog', 'aria-label': title }, [el('div', { class: 'in' }, [el('div', { class: 'h' }, [el('b', { text: title }), o.lock ? null : el('button', { type: 'button', class: 'x', 'aria-label': S.L('닫기', 'Close'), onclick: function (ev) { ev.stopPropagation(); me.close(); } }, '✕')]), el('div', { class: 'body' }, kids)])]);
    e.addEventListener('click', function (ev) { ev.stopPropagation(); if (ev.target === e && !o.lock) me.close(); });
    S.stage.d.sheet.appendChild(e); S.sfx('paper'); return me;
  }
  T.sheet = sheet;
  T.openBook = function () {
    var kids = tags.length ? tags.slice().reverse().map(card) : [el('p', { class: 'none', text: S.L('아직 단 꼬리표가 없어요.', 'No tags yet.') })];
    return sheet(S.L('꼬리표 수첩', 'Tag book') + ' ' + tags.length, kids, { onclose: S.run.hold() });
  };
  T.openLog = function () {
    var kids = log.slice(-60).map(function (l) { var w = S.meta.who[l.who]; return el('p', { class: 'lg' + (w ? '' : l.who === 'me' ? ' me' : ' nar') }, [w ? el('b', { text: S.tx(w), style: { color: w.c } }) : null, l.t]); });
    var sh = sheet(S.L('지난 말', 'Log'), kids, { cls: 'log', onclose: S.run.hold() }); var b = sh.e.querySelector('.body'); b.scrollTop = b.scrollHeight; return sh;
  };

  document.addEventListener('keydown', function (e) {
    if (!S.stage.d || !S.stage.d.root.isConnected || e.altKey || e.ctrlKey || e.metaKey) return; var t = e.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
    if (S.stage.d.sheet.firstChild) { if (e.key === 'Escape') { var x = S.stage.d.sheet.querySelector('.x'); if (x) { x.click(); e.preventDefault(); } } return; }
    if (e.key === ' ' || e.key === 'Enter') { if (t && t.tagName === 'BUTTON' && t.isConnected && t !== document.body) return; if (st) { e.preventDefault(); T.tap(); } }
    if (/^[1-6]$/.test(e.key) && d.pick && !d.pick.hidden) { var b = d.pick.querySelectorAll('.s1-tag')[+e.key - 1]; if (b) { e.preventDefault(); b.click(); } }
  });
  MYS.mods.add('s1.talk');
})();
