/* 그룹 미스터리 — shell: 공개 재생(S7, 약 1분). CASE01 §9 · DESIGN §2.1.
   - 결정론적 로컬 재생: 시드에서 정해진 장면·자막을 시계(MYS.clock.now())에 맞춰 보인다. 방에서는 같은 시계라 모두 같은 박자를 본다.
     시작 시각은 phase('reveal') 의 meta.at(= MYS.clock 기준 ms) 또는 play({at, from}) — 없으면 지금.
   - 틀린 지목자는 R3·R2 에서 자기가 지목한 사람의 말·키를 같은 형식으로 본다(rules.revealText 가 accusedId 로 글을 고른다). 단정하지 않고 장면으로 알린다.
   - 끝나거나 건너뛰면 'reveal:done' → (코어가 안 받으면) go('result').
   - 솔로는 탭이 숨은 동안 재생이 멈춘다(돌아오면 이어서). 방은 방장 시계가 정하니 멈추지 않는다. 결과 화면의 '공개 다시 보기'(replay)는 어느 쪽이든 멈춘다.
   - 그림 크기·좌표는 전부 데이터에서(Sh.u.pic). 최종 그림은 초상이 커지고 공개 컷이 480x360 으로 바뀐다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Sh = MYS.shell = MYS.shell || {};
  var S = MYS.state, el = MYS.ui.el, U = null;
  function t(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }

  var root = null, stageEl = null, capEl = null, dotsEl = null, skipEl = null, tmr = 0;
  var run = null;   /* {round, accused, texts, startAt, beat, total, node, stepAt, replay} */
  var hiddenAt = 0;  /* 탭이 숨은 시각(MYS.clock). 0 이면 흐르는 중 */

  function slotDef(sid) { var r = null; C().slots.forEach(function (s) { if (s.id === sid) r = s; }); return r; }
  function stillImg(id, cls) {
    var im = el('img', { class: 'mys-s-still ' + (cls || ''), alt: '', decoding: 'async', draggable: 'false' });
    if (id) {
      im.src = MYS.assets.url(id); MYS.assets.load(id);
      var sz = MYS.assets.size(id); if (sz && sz.w && sz.h) im.style.aspectRatio = sz.w + ' / ' + sz.h;   /* 컷 크기는 데이터에서 — 그림이 오기 전에도 자리가 안 움직인다 */
    }
    return im;
  }

  /* ───── 파노에서 말한 자리의 시야를 잘라 그린다(가림막 변형 레이어 합성 — 좌표·크기는 Sh.u.pic 이 데이터에서) ───── */
  function sightView(round, sid, bin) {
    var box = el('div', { class: 'mys-s-sightbox' });
    var cv = el('canvas', { class: 'mys-s-sight', width: 1, height: 1 });
    box.appendChild(cv);
    U.pic.sight(cv, round, sid, bin);
    if (cv.width > 1) cv.style.aspectRatio = cv.width + ' / ' + cv.height;
    return box;
  }

  /* ───── 토비의 창 + 키 눈금 ───── */
  function toby(round, accused) {
    var wrap = el('div', { class: 'mys-s-r2' });
    var K = round.K;
    var cv = el('canvas', { class: 'mys-s-zoomc', width: 1, height: 1 });
    U.pic.shadow(cv, round, K);
    if (cv.width > 1) cv.style.aspectRatio = cv.width + ' / ' + cv.height;
    wrap.appendChild(el('div', { class: 'win' }, [cv, el('span', { class: 'tag', text: t('s.rv.shadow') })]));
    /* 키 눈금 — 범위는 등장인물의 키에서 */
    var hs = C().cast.map(function (c) { return c.h; }), lo = Math.floor(Math.min.apply(null, hs) * 10) / 10 - 0.1, hi = Math.ceil(Math.max.apply(null, hs) * 10) / 10 + 0.1;
    var ruler = el('div', { class: 'mys-s-ruler', 'aria-hidden': 'true' });
    C().cast.forEach(function (c) {
      var k = round.cls[c.id] === K, pos = Math.round(100 * (c.h - lo) / (hi - lo));
      var m = el('span', { class: 'rk' + (k ? ' k' : '') + (c.id === accused && c.id !== round.c ? ' mine' : ''), style: { bottom: pos + '%' } }, [el('i'), el('b', { text: t('name.' + c.id) })]);
      ruler.appendChild(m);
    });
    wrap.appendChild(ruler);
    return wrap;
  }

  /* ───── 장면 만들기 ───── */
  function stageFor(i, round, accused) {
    var d = el('div', { class: 'mys-s-scene b' + (i + 1) });
    var cs = C();
    if (i === 0) {
      d.appendChild(el('div', { class: 'mys-s-stamp' }, [U.face(round.c, 176, true)]));   /* 범인을 부르는 순간 = '붙잡힌' 초상(늦게 오면 도착하는 즉시 교체) */
      if (accused && accused !== round.c) d.appendChild(el('p', { class: 'mys-s-mine', text: t('s.rv.mine', { name: t('name.' + accused) }) }));
    } else if (i === 1) d.appendChild(toby(round, accused));
    else if (i === 2) {
      var who = accused || round.c, sid = round.slotOf[who], bin = round.bin[who];
      var top = sightView(round, sid, bin);
      d.appendChild(top);
      if (who === round.c) { d.classList.add('split'); d.appendChild(stillImg('r98', 'real')); d.appendChild(el('span', { class: 'tag2', text: t('s.rv.actual') })); }
      else d.appendChild(el('span', { class: 'tag2', text: t('s.rv.pickedHere') + ' · ' + t('name.' + who) }));
    } else if (i === 3) {
      var st = (cs.reveal[3].stills || {})[round.l];
      d.appendChild(stillImg(st, 'story')); d.appendChild(el('div', { class: 'who' }, [U.face(round.l, 56), el('b', { text: t('name.' + round.l) })]));
    } else if (i === 4) {
      d.appendChild(stillImg(cs.reveal[4].stills[0], 'ice'));
    } else if (i === 5) {
      d.appendChild(resultBlock());
    }
    return d;
  }

  function resultBlock() {
    var w = el('div', { class: 'mys-s-r6' });
    var res = S.result || (MYS.room && MYS.room.board && MYS.room.board()) || null;
    var rows = res && res.rows, me = MYS.room && MYS.room.pid ? MYS.room.pid() : null;
    var stars = 0;
    if (res && res.score) stars = res.score.stars; else if (rows && me) rows.forEach(function (r) { if (r.pid === me) stars = r.stars; });
    var st = el('div', { class: 'stars', 'aria-label': stars + '/3' });
    for (var i = 0; i < 3; i++) { var s = U.svg('star', 44); if (i < stars) s.classList.add('on'); st.appendChild(s); }
    w.appendChild(st);
    if (rows && rows.length) {
      var ol = el('ol', { class: 'top' });
      rows.slice(0, 3).forEach(function (r) { ol.appendChild(el('li', null, [el('b', { text: String(r.rank) }), el('span', { class: 'nmw' }, [el('span', { class: 'nm', text: r.name || '?' })].concat(r.left ? [el('small', { text: t('r.res.left') })] : [])), el('em', { text: r.total + ' ' + t('s.res.pts') })])); });
      w.appendChild(ol);
    } else if (!res && S.mode === 'room') w.appendChild(el('p', { class: 'wt', text: t('s.rv.wait') }));
    return w;
  }

  /* ───── 재생 ───── */
  function setBeat(i) {
    run.beat = i; run.stepAt = -1;
    var node = stageFor(i, run.round, run.accused);
    var old = run.node; run.node = node;
    stageEl.appendChild(node);
    if (old) { old.classList.add('out'); setTimeout(function () { old.remove(); }, 450); }
    var lines = (run.texts[i] && run.texts[i].lines) || [];
    capEl.textContent = '';
    lines.forEach(function (ln) { capEl.appendChild(el('p', { text: ln })); });
    [].forEach.call(dotsEl.children, function (d, k) { d.className = k < i ? 'done' : k === i ? 'on' : ''; });
    if (Sh.sound) if (i === 0) Sh.sound.play('bell');   /* 공개의 부드러운 종은 범인을 부르는 한 번뿐 */
  }
  function frame() {
    if (!run || hiddenAt) return;
    var now = MYS.clock.now() - run.startAt;
    if (now >= run.total) { finish(); return; }
    var B = C().reveal, i = 0;
    for (var k = 0; k < B.length; k++) if (now >= B[k].t) i = k;
    if (i !== run.beat) setBeat(i);
    if (i === 4) {   /* 얼음 6컷(약 1.1초) → 숨긴 곳 열림 */
      var seq = C().reveal[4].stills, local = now - B[4].t, step = Math.min(6, Math.floor(local / 1150));
      if (step !== run.stepAt) {
        run.stepAt = step;
        var im = run.node && run.node.querySelector('.ice');
        var id = step < 6 ? seq[step] : (C().hides.filter(function (h) { return h.id === run.round.hide; })[0].open);
        if (im) im.src = MYS.assets.url(id);
        
        if (step === 6) { var lines = run.texts[4].lines; capEl.textContent = ''; lines.forEach(function (ln) { capEl.appendChild(el('p', { text: ln })); }); }
      }
    }
    if (i === 5 && run.node && !run.node.dataset.r6 && (S.result || (MYS.room && MYS.room.board && MYS.room.board()))) {
      run.node.dataset.r6 = '1'; var nn = resultBlock(); run.node.textContent = ''; run.node.appendChild(nn);
    }
  }
  function finish() {
    if (!run) return;
    var rp = run.replay;
    clearInterval(tmr); tmr = 0; run = null; hiddenAt = 0;
    if (root) { root.remove(); root = null; }
    if (rp) { MYS.bus.emit('reveal:replayed', {}); if (Sh.focusIfLost) Sh.focusIfLost(); return; }   /* 다시 보기는 결과 화면으로 그냥 돌아간다 */
    MYS.bus.emit('reveal:done', {});
    if (S.phase === 'reveal') MYS.round.go('result');
  }

  function play(o) {
    o = o || {};
    if (run) return;
    var round = o.round || S.round; if (!round) { MYS.bus.emit('reveal:done', {}); if (S.phase === 'reveal') MYS.round.go('result'); return; }
    var acc = o.accused || (Sh._answer && Sh._answer.w) || (S.draft && S.draft.w) || null;
    var rv = C().reveal, total = rv[rv.length - 1].t + rv[rv.length - 1].len;
    run = { round: round, accused: acc, texts: MYS.rules.revealText(round, acc, t, C()), startAt: (o.at != null ? o.at : MYS.clock.now()) - (o.from || 0), beat: -1, total: total, node: null, stepAt: -1, replay: !!o.replay };
    hiddenAt = 0; U.warmCaught();
    root = el('div', { class: 'mys-s-rv mys-modal', role: 'region', 'aria-label': t('s.rv.skip') });
    stageEl = el('div', { class: 'mys-s-rvstage' });
    capEl = el('div', { class: 'mys-s-cap', 'aria-live': 'polite' });
    dotsEl = el('div', { class: 'mys-s-dots', 'aria-hidden': 'true' }, rv.map(function () { return el('i'); }));
    skipEl = el('button', { type: 'button', class: 'mys-s-skip', text: t('s.rv.skip') });
    skipEl.addEventListener('click', skip);
    root.appendChild(skipEl); root.appendChild(stageEl); root.appendChild(capEl); root.appendChild(dotsEl);
    MYS.ui.layer('fx').appendChild(root);
    MYS.dev.reg('reveal.skip', skipEl);
    if (!run.replay) MYS.bus.emit('reveal:start', {});
    if (document.hidden && (S.mode === 'solo' || run.replay)) hiddenAt = MYS.clock.now();
    frame(); tmr = setInterval(frame, 100);
    if (Sh.focusIfLost) Sh.focusIfLost();
  }
  function skip() { if (run) finish(); }

  /* 결과 화면에서 다시 보기: 단계는 그대로 result, 지금부터 처음부터. 내 지목(맞든 틀리든)을 같은 형식으로 본다 */
  function replay() {
    if (run || !S.round) return false;
    play({ replay: true, round: S.round, accused: (Sh._answer && Sh._answer.w) || (S.draft && S.draft.w) || null, at: MYS.clock.now(), from: 0 });
    return !!run;
  }

  Sh.reveal = { play: play, skip: skip, replay: replay, isPlaying: function () { return !!run; },
    /* 시험용: 지금 장면 번호·재생 ms·멈춤 여부 */
    state: function () { return run ? { beat: run.beat, ms: (hiddenAt || MYS.clock.now()) - run.startAt, paused: !!hiddenAt, replay: run.replay } : null; } };

  function wire() {
    U = Sh.u;
    MYS.bus.on('phase', function (p) {
      if (p.phase === 'reveal') play({ at: p.meta && p.meta.at, from: p.meta && p.meta.from });
      else if (run) { clearInterval(tmr); tmr = 0; run = null; hiddenAt = 0; if (root) { root.remove(); root = null; } }
    });
    MYS.bus.on('result', function () { /* R6 는 frame() 이 결과가 오는 대로 채운다 */ });
    /* 솔로(와 다시 보기)는 탭이 숨은 동안 멈춘다 — 돌아오면 숨은 만큼 시작 시각을 뒤로 민다. 방의 본 공개는 방장 시계가 정한다 */
    document.addEventListener('visibilitychange', function () {
      if (!run || !(S.mode === 'solo' || run.replay)) return;
      if (document.hidden) { if (!hiddenAt) hiddenAt = MYS.clock.now(); }
      else if (hiddenAt) { run.startAt += MYS.clock.now() - hiddenAt; hiddenAt = 0; }
    });
    if (S.phase === 'reveal') play({});
  }
  (Sh._inits = Sh._inits || []).push(wire);
  MYS.mods.add('shell.reveal');
})();
