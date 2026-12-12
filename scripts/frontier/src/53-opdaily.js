/* 개척지 놀이 1 — 오늘의 지층. 전역 SZF.opDaily. 설계: docs/spacez_frontier/OUTPOST_PLAY.md 8.A (A7 화면 · A8 손맛 · A9 도움 사다리).
   단면도에 숨은 결정을 줄 개수와 "결정은 서로 닿지 않는다"로 추리하는 하루 한 판 퍼즐. 전 세계가 같은 판을 받고 운이 없다.
   · 규칙·판정·보상·씨앗은 전부 SZFO.daily(38 logic) 와 SZF.outpostOps.daily 가 한다 — 이 화면은 보여 주고 입력만 보낸다. 별·보상을 여기서 계산하지 않는다.
   · 모든 칸·단추는 진짜 DOM <button>(부모 touchstart preventDefault 함정 회피). 파기는 click(같은 칸에서 뗄 때)이라 미끄러지면 취소된다.
   · 화면 전체는 흔들지 않는다. 튕김은 칸·결정·단서 하나의 scale. 입자는 SZF.opHand.mkFx(기존 종류만). 숨은 탭에서는 시계(12초 유령)가 멈춘다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined' && window.SZF) ? window : globalThis;
const SZF = root.SZF = root.SZF || {};

if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'op.dy.title':'오늘의 지층', 'op.dy.tutorial':'첫 지층', 'op.dy.rule':'결정은 서로 닿지 않아요', 'op.dy.left':'남은 결정 {n}', 'op.dy.wrong':'헛삽 {n}',
    'op.dy.hint':'힌트', 'op.dy.look':'여기에 있다면?', 'op.dy.auto':'자동 풀이', 'op.dy.autoAsk':'한 번 더 누르면 자동 풀이 · 합금 +{n}',
    'op.dy.done':'오늘 완료', 'op.dy.got':'이 날은 이미 받았어요', 'op.dy.practice':'연습', 'op.dy.practiceTag':'연습 · 보상 없음',
    'op.dy.share':'공유', 'op.dy.copied':'복사했어요', 'op.dy.shared':'공유했어요', 'op.dy.week':'일지 {n}일', 'op.dy.run':'연속 {n}',
    'op.dy.stars1':'해냈어요', 'op.dy.stars2':'좋아요', 'op.dy.stars3':'완벽해요', 'op.dy.midnight':'새 지층이 나왔어요',
    'op.dy.kit7':'일곱 번째 날! 키트 +1', 'op.dy.loading':'파는 중…', 'op.dy.newday':'새 판',
    'op.dy.cu':'모름', 'op.dy.cr':'바위', 'op.dy.cg':'결정' },
  en:{ 'op.dy.title':'Daily Strata', 'op.dy.tutorial':'First strata', 'op.dy.rule':'Crystals never touch', 'op.dy.left':'Left {n}', 'op.dy.wrong':'Misses {n}',
    'op.dy.hint':'Hint', 'op.dy.look':'What if here?', 'op.dy.auto':'Auto', 'op.dy.autoAsk':'Tap again to auto-solve · +{n} alloy',
    'op.dy.done':'Done today', 'op.dy.got':'Already claimed', 'op.dy.practice':'Practice', 'op.dy.practiceTag':'Practice · no reward',
    'op.dy.share':'Share', 'op.dy.copied':'Copied', 'op.dy.shared':'Shared', 'op.dy.week':'Log {n} days', 'op.dy.run':'Run {n}',
    'op.dy.stars1':'Solved', 'op.dy.stars2':'Nice', 'op.dy.stars3':'Perfect', 'op.dy.midnight':'New strata are in',
    'op.dy.kit7':'Day seven! Kit +1', 'op.dy.loading':'Digging…', 'op.dy.newday':'New strata',
    'op.dy.cu':'Unknown', 'op.dy.cr':'Rock', 'op.dy.cg':'Crystal' }
});

if(typeof document === 'undefined' || !SZF.ui || !SZF.opHand){ return; }
const D = document;
const ui = SZF.ui;
const H = SZF.opHand;
const t = (k, v) => SZF.t(k, v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const el = (tag, cls, html) => H.el(tag, cls, html);
const ic = (n, s) => H.ic(n, s);
const NONE = { close(){ return Promise.resolve(); } };
let live = null;

function open(id, o){
  o = o || {};
  if(live) return live.handle;
  const ops = SZF.outpostOps, ZD = root.SZFO && root.SZFO.daily;
  if(!ops || !ops.daily || !ZD) return NONE;
  let v0 = null;
  try{ v0 = ops.daily.view(); }catch(e){ console.error(e); }
  if(!v0){ H.deny(); return NONE; }
  let ov = null;
  try{ ov = ops.view ? ops.view(id) : null; }catch(_){}
  try{ if(SZF.opArt && SZF.opArt.ready) SZF.opArt.ready(); }catch(_){}
  const TB = ZD.TABLE || {};
  const RW = TB.reward || { tut: 8, auto: 6 };

  const L = ui.screen({ cls: 'szf-hs-layer', onClose: () => closed() });
  const Q = live = { id, L, v: v0, mode: 'daily', day: v0.day, num: v0.num, k: 0, puz: null, G: null, gen: 0, timers: [], items: [], cell: [], clue: { r: [], c: [] },
    c: 49, wide: false, laidWide: null, tiny: false, fx: null, fg: null, ro: null, raf: 0, last: 0, haloEl: null, handle: null, autoArmed: false, lastSwipe: 0 };
  Q.handle = { close(){ L.close(); return L.closed.then(() => {}); } };
  const T = (fn, ms) => { const g = Q.gen; const h = setTimeout(() => { if(live === Q && Q.gen === g) fn(); }, ms); Q.timers.push(h); return h; };
  const clearT = () => { Q.timers.forEach(clearTimeout); Q.timers = []; };

  const sh = H.shell(L, id, ov || { env: { pal: 'moon' } }, 'szf-hs-dy');
  const R = sh.root, wrap = sh.wrap;
  R.dataset.hs = 'dy';

  /* ───── 뼈대 ───── */
  const head = el('header', 'dy-head');
  const wk = el('div', 'dy-wk'), dots = el('div', 'dy-dots'), chip = el('span', 'dy-chip', ic('check', 12) + '<span></span>');
  wk.append(dots, chip);
  const mid = el('div', 'dy-mid'), ttl = el('div', 'dy-ttl'), tag = el('div', 'dy-tag');
  mid.append(ttl, tag);
  const xw = el('div', 'dy-xw');
  const xb = H.xBtn(() => L.close());
  xw.append(xb);
  head.append(wk, mid, xw);
  const bw = el('div', 'dy-bw');
  const board = el('div', 'dy-board');
  board.setAttribute('role', 'grid');
  const strata = el('div', 'dy-st'); strata.setAttribute('aria-hidden', 'true');
  for(let i = 0; i < 4; i++){
    const b = el('i', 's' + i);
    let pts = '0% 100%,';
    for(let k = 0; k <= 10; k++) pts += (k * 10) + '% ' + (i === 0 ? 0 : (1.2 + 1.6 * Math.sin(k * 1.7 + i * 2.3) + .9 * Math.sin(k * 3.1 + i))).toFixed(1) + '%,';
    b.style.clipPath = 'polygon(' + pts + '100% 100%)';
    strata.append(b);
  }
  const ld = el('div', 'dy-ld'); ld.textContent = t('op.dy.loading');
  board.append(strata, ld);
  bw.append(board);
  const rule = el('div', 'dy-rule', '<svg width="30" height="18" viewBox="0 0 30 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 2.5l3.2 3.5L5 15 1.8 6z"/><path d="M25 2.5l3.2 3.5L25 15l-3.2-9z"/><path d="M11.5 15.5l7-13" stroke="#ff8c7a"/></svg><span></span>');
  rule.querySelector('span').textContent = t('op.dy.rule');
  const foot = el('footer', 'dy-foot');
  const rb = (cls, icon, label, fn) => { const b = el('button', 'dy-rb ' + cls, ic(icon, 22) + '<span class="lb"></span>'); b.type = 'button'; b.querySelector('.lb').textContent = label; b.setAttribute('aria-label', label); ui.press(b, fn); b.dataset.quiet = ''; return b; };
  const hintB = rb('hnt', 'assist', t('op.dy.hint'), () => doHint());
  const autoB = rb('aut', 'auto', t('op.dy.auto'), () => doAuto());
  const cnt = el('div', 'dy-cnt'), gms = el('div', 'dy-gms'), lt = el('div', 'dy-lt'), wr = el('div', 'dy-wr'); wr.hidden = true;
  cnt.append(gms, lt, wr);
  foot.append(hintB, cnt, autoB);
  wrap.append(head, bw, rule, foot);
  const res = el('div', 'hs-res'); res.hidden = true;
  R.append(res);
  Q.fx = H.mkFx(board);
  Q.fg = H.finger(board);

  /* ───── 좌표 · 크기 ───── */
  const cellAt = (x, y) => Q.cell[y * Q.puz.w + x];
  function cc(x, y){ const b = cellAt(x, y); return b ? { x: b.offsetLeft + b.offsetWidth / 2, y: b.offsetTop + b.offsetHeight / 2 } : { x: 0, y: 0 }; }
  function fit(){
    if(live !== Q) return;
    const s = H.size(L);
    Q.tiny = s.w < 340;
    R.classList.toggle('tiny', Q.tiny);
    const P = Q.puz;
    if(!P){ return; }
    const ly = ZD.layout(s.w, s.h, P.w, P.h, s.wide);
    let c = ly.c;
    if(!s.wide){
      const m = s.w >= 360 ? 12 : 8;
      c = Math.min(c, Math.floor((Math.min(s.w, 520) - 2 * m - ly.clueW - (P.w - 1) * 2) / P.w));
      c = Math.max(c, 44);                                /* 칸은 44 밑으로 안 간다(스펙 A7.2) */
    }
    /* 짧은 세로 화면: 규칙 줄을 감추고 머리·바닥을 줄인다. 그래도 안 들어가면 판 기둥만 세로로 스크롤 */
    R.classList.toggle('compact', !!ly.compact);
    R.classList.toggle('dscroll', !!ly.scroll);
    Q.c = c;
    const cl = ly.clueW, ch = s.wide ? 24 : 28;
    R.style.setProperty('--c', c + 'px'); R.style.setProperty('--cl', cl + 'px'); R.style.setProperty('--ch', ch + 'px');
    R.style.setProperty('--cols', ly.cols); R.style.setProperty('--rows', ly.rows);
    R.classList.toggle('wide', !!s.wide);
    Q.wide = !!s.wide;
    if(Q.laidWide !== null && Q.laidWide !== Q.wide && Q.puz) relayout();
    if(Q.fx) Q.fx.resize();
  }

  /* ───── 한 판 ───── */
  function startPlay(mode){
    Q.gen++; clearT();
    Q.fg.stop(); setHalo(null);
    Q.autoArmed = false;
    Q.mode = mode;
    Q.G = null; Q.puz = null;
    res.hidden = true; res.className = 'hs-res'; res.innerHTML = ''; R.classList.remove('done');
    try{ Q.v = ops.daily.view() || Q.v; }catch(_){}
    Q.day = Q.v.day; Q.num = Q.v.num;
    Q.items.forEach(e => e.remove()); Q.items = []; Q.cell = []; Q.clue = { r: [], c: [] };
    board.style.minWidth = '220px'; board.style.minHeight = '240px';
    ld.hidden = false; ld.textContent = t('op.dy.loading');
    hintB.disabled = autoB.disabled = true;
    gms.innerHTML = ''; lt.textContent = ''; wr.hidden = true;
    renderHead();
    T(() => {                                           /* 생성은 첫 프레임을 막지 않게 한 박자 뒤에 */
      let puz = null;
      try{ puz = ZD.puzzle(mode, Q.day, Q.k); }catch(e){ console.error(e); }
      if(!puz){ ld.hidden = true; H.deny(); return; }
      Q.puz = puz;
      const G = Q.G = { st: ZD.state(puz, []), dug: [], guess: 0, wrong: 0, wrongRun: 0, hintCell: 0, hintLine: 0, hintKey: null, hintCellKey: null, log: [], opened: 0,
        auto: false, busy: false, over: false, idle: 0, fgOn: false, result: null, rev: {}, snap: false };
      puz.rev.forEach(e => { G.rev[e[0] + ',' + e[1]] = 1; });
      board.style.minWidth = ''; board.style.minHeight = '';
      ld.hidden = true;
      fit();
      relayout();
      renderHead();
      renderCounter(false);
      hintB.disabled = autoB.disabled = false;
      intro();
    }, 30);
  }

  function renderHead(){
    const v = Q.v, st = v.streak || {};
    dots.innerHTML = '';
    (st.week || []).forEach((on, i) => {
      const d = el('i', (on ? 'on' : '') + (i === 6 ? ' td' : '') + (i === 6 && !on && Q.mode === 'daily' ? ' hot' : ''));
      dots.append(d);
    });
    dots.setAttribute('role', 'img'); dots.setAttribute('aria-label', st.showRun ? t('op.dy.run', { n: st.run | 0 }) : t('op.dy.week', { n: st.total | 0 }));
    const prac = Q.mode === 'practice';
    chip.hidden = !prac; chip.querySelector('span').textContent = t('op.dy.done');
    ttl.innerHTML = '';
    ttl.classList.toggle('tut', Q.mode === 'tutorial');
    if(Q.mode === 'tutorial'){ ttl.append(el('span', 'tt', '')); ttl.firstChild.textContent = t('op.dy.tutorial'); }
    else { const n = el('span', 'num'); n.textContent = '#' + Q.num; ttl.append(n); }
    const pips = el('span', 'dy-pips');
    let pp = 1;
    try{ pp = (Q.mode === 'tutorial' ? ZD.tierTutorial() : ZD.tier(ZD.dowOf(Q.day))).pips || 1; }catch(_){}
    for(let i = 0; i < 5; i++) pips.append(el('i', i < pp ? 'on' : ''));
    ttl.append(pips);
    tag.textContent = prac ? t('op.dy.practiceTag') : '';
    tag.hidden = !prac;
  }

  /* 판 DOM 을 지금 방향(세로/전치)으로 다시 만들고 상태에서 칠한다 */
  function relayout(){
    const P = Q.puz, G = Q.G; if(!P || !G) return;
    const W = P.w, Hh = P.h, tr = Q.wide;
    Q.laidWide = tr;
    Q.items.forEach(e => e.remove()); Q.items = []; Q.cell = new Array(W * Hh); Q.clue = { r: [], c: [] };
    const add = e => { board.append(e); Q.items.push(e); return e; };
    const cols = tr ? Hh : W, rows = tr ? W : Hh;
    add(el('i', 'dy-cn'));
    const mkClue = (kind, i, pos) => {
      const e = el('div', 'dy-cl ' + pos);
      e.dataset.k = kind; e.dataset.i = i;
      Q.clue[kind][i] = e; add(e); return e;
    };
    for(let X = 0; X < cols; X++) mkClue(tr ? 'r' : 'c', X, 'top');
    Q.screen = [];
    for(let Y = 0; Y < rows; Y++){
      mkClue(tr ? 'c' : 'r', Y, 'lf');
      const rowEls = [];
      for(let X = 0; X < cols; X++){
        const x = tr ? Y : X, y = tr ? X : Y;
        const b = el('button', 'dy-c u', '<span class="dy-g"></span><span class="dy-gf">' + ic('vein', 26) + '</span><i class="dy-dot"></i>');
        b.type = 'button'; b.dataset.x = x; b.dataset.y = y; b.dataset.quiet = ''; b.tabIndex = -1;
        b.dataset.sx = X; b.dataset.sy = Y;
        b.style.setProperty('--bc', ['rgba(150,100,50,.16)', 'rgba(60,100,170,.16)', 'rgba(110,70,160,.16)'][Math.min(2, Math.floor(y / Math.max(1, Hh) * 3))]);
        ui.press(b, () => tapCell(x, y));
        Q.cell[y * W + x] = b; rowEls.push(b); add(b);
      }
      Q.screen.push(rowEls);
    }
    const first = Q.screen[0] && Q.screen[0][0]; if(first){ first.tabIndex = 0; Q.cur = first; }
    for(let y = 0; y < Hh; y++) for(let x = 0; x < W; x++) paint(x, y);
    syncClues(false);
  }

  function paint(x, y){
    const G = Q.G, b = cellAt(x, y); if(!b) return;
    const v = G.st.g[y][x];
    const keep = ['halo', 'hint', 'pulse'].filter(c => b.classList.contains(c)).join(' ');
    b.className = 'dy-c ' + (v === 1 ? 'k1' : v === 2 ? 'k0' : 'u') + (G.rev[x + ',' + y] ? ' rv' : '') + (keep ? ' ' + keep : '');
    b.setAttribute('aria-disabled', v === 0 ? 'false' : 'true');
    b.setAttribute('aria-label', (x + 1) + ',' + (y + 1) + ' ' + t(v === 1 ? 'op.dy.cg' : v === 2 ? 'op.dy.cr' : 'op.dy.cu'));
  }

  const lineCount = (kind, i) => {
    const P = Q.puz, g = Q.G.st.g; let n = 0;
    if(kind === 'r'){ for(let x = 0; x < P.w; x++) if(g[i][x] === 1) n++; }
    else { for(let y = 0; y < P.h; y++) if(g[y][i] === 1) n++; }
    return n;
  };
  function clueFill(e, n, ok){
    e.innerHTML = '<b class="szf-num">' + n + '</b><span class="gi">' + ic(ok ? 'check' : 'vein', ok ? 13 : 10) + '</span>';
    e.classList.toggle('ok', ok); e.classList.toggle('z', n === 0);
  }
  function syncClues(anim){
    const P = Q.puz; if(!P) return;
    let any = false;
    ['r', 'c'].forEach(kind => {
      const len = kind === 'r' ? P.h : P.w, arr = kind === 'r' ? P.rc : P.cc;
      for(let i = 0; i < len; i++){
        const e = Q.clue[kind][i]; if(!e) continue;
        const ok = lineCount(kind, i) === arr[i], was = e.classList.contains('ok'), has = !!e.firstChild;
        if(!has || ok !== was){
          clueFill(e, arr[i], ok);
          if(anim && ok && !was){ any = true; celebrate(kind, i, e); }
        }
      }
    });
    return any;
  }
  function celebrate(kind, i, e){
    H.pop(e, 1.4);
    if(!ui.calm){
      const P = Q.puz; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      const cells = [];
      if(kind === 'r') for(let x = 0; x < P.w; x++) cells.push(cellAt(x, i)); else for(let y = 0; y < P.h; y++) cells.push(cellAt(i, y));
      cells.forEach(b => { x0 = Math.min(x0, b.offsetLeft); y0 = Math.min(y0, b.offsetTop); x1 = Math.max(x1, b.offsetLeft + b.offsetWidth); y1 = Math.max(y1, b.offsetTop + b.offsetHeight); });
      const sw = el('div', 'dy-sw', '<i></i>');
      sw.style.cssText = 'left:' + x0 + 'px;top:' + y0 + 'px;width:' + (x1 - x0) + 'px;height:' + (y1 - y0) + 'px';
      board.append(sw);
      const bar = sw.firstChild, horiz = (x1 - x0) >= (y1 - y0);
      if(!horiz){ bar.style.cssText = 'left:-10%;right:-10%;top:0;bottom:auto;width:auto;height:36%;background:linear-gradient(180deg,transparent,rgba(255,244,200,.85),transparent);transform:translateY(-120%)'; }
      if(bar.animate) bar.animate(horiz ? [{ transform: 'translateX(-120%) skewX(-18deg)' }, { transform: 'translateX(300%) skewX(-18deg)' }] : [{ transform: 'translateY(-120%)' }, { transform: 'translateY(300%)' }], { duration: 240, easing: 'ease-out' });
      setTimeout(() => sw.remove(), 300);
    }
    if(!Q.G.snap){ Q.G.snap = true; setTimeout(() => { if(Q.G) Q.G.snap = false; }, 120); H.sfx('opHSnap'); }
  }

  function renderCounter(anim){
    const P = Q.puz, G = Q.G; if(!P || !G) return;
    if(gms.children.length !== P.k){ gms.innerHTML = ''; for(let i = 0; i < P.k; i++) gms.append(el('i', 'gm', ic('vein', 18))); }
    [].forEach.call(gms.children, (g, i) => {
      const on = i < G.st.found;
      if(on && !g.classList.contains('on') && anim) H.pop(g, 1.5);
      g.classList.toggle('on', on);
    });
    const left = P.k - G.st.found;
    lt.textContent = t('op.dy.left', { n: left });
    const w = G.wrong | 0;
    if(w > 0){ const was = wr.hidden; wr.hidden = false; wr.textContent = t('op.dy.wrong', { n: w }); if(anim && !was) H.pop(wr, 1.3); else if(anim) H.pop(wr, 1.25); }
    else wr.hidden = true;
  }

  /* 시작 연출 — 칸이 순서대로 올라오고 코어 샘플 표식이 한 번 맥박한다 */
  function intro(){
    const P = Q.puz, G = Q.G;
    if(!ui.calm && !ui.lo){
      Q.cell.forEach((b, i) => { if(b && b.animate) b.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.05)', opacity: 1, offset: .7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 300, delay: (i % 12) * 14 + ((i / 12) | 0) * 10, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'backwards' }); });
    }
    T(() => {
      P.rev.forEach(e => {
        const b = cellAt(e[0], e[1]); if(!b) return;
        b.classList.add('pulse'); setTimeout(() => b.classList.remove('pulse'), 450);
        const c = cc(e[0], e[1]); Q.fx.ring(c.x + Q.c * .25, c.y + Q.c * .25, '#ffffff', Q.c * .55);
      });
    }, 160);
    G.idle = 0;
    if(Q.mode === 'tutorial') T(() => showFinger(), 400);
    else if(G.st.found === 0) updateHalo();
  }

  /* ───── 입력 ───── */
  function tapCell(x, y){
    const G = Q.G, P = Q.puz;
    if(!G || G.over || G.busy) return;
    const b = cellAt(x, y);
    if(b && b.dataset.sx != null){ if(Q.cur && Q.cur !== b) Q.cur.tabIndex = -1; b.tabIndex = 0; Q.cur = b; }
    if(G.st.g[y][x] !== 0){ if(b) H.pop(b, 1.05); return; }
    digCell(x, y, 'tap');
  }

  function digCell(x, y, how){
    const G = Q.G, P = Q.puz;
    if(G.st.g[y][x] !== 0) return false;
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    Q.fg.stop(); G.fgOn = false; G.idle = 0; clearHint(); setHalo(null);
    Q.autoArmed = false; autoB.classList.remove('armed');
    const truth = ZD.dig(P, x, y);
    let kind = 'solve';
    if(how === 'tap'){
      let ded = true;
      try{ ded = ZD.isDeduced(P, G.st, x, y); }catch(e){ console.error(e); }
      if(!ded){
        G.guess++;
        if(truth === 2){ G.wrong++; G.wrongRun++; G.log.push('·'); kind = 'miss'; }
        else { G.wrongRun = 0; G.log.push('◇'); kind = 'luck'; }
      } else { G.wrongRun = 0; if(truth === 1) G.log.push('◆'); }
    }
    G.hintKey = null;
    const before = G.st;
    G.dug.push([x, y]);
    G.st = ZD.state(P, G.dug);
    const b = cellAt(x, y), c = cc(x, y);
    paint(x, y);
    if(truth === 1){
      G.opened++;
      const found = G.st.found;
      popGem(b);
      Q.fx.burst(c.x, c.y, 'crys', 8, { v0: 50, v1: 160, up: 30 });
      Q.fx.burst(c.x, c.y, 'glint', 3, { v0: 10, v1: 60 });
      Q.fx.ring(c.x, c.y, '#9ff0ff', Q.c * .8);
      H.pick(found - 1); H.hap(10);
    } else {
      if(kind === 'miss'){
        if(b && b.animate && !ui.calm) b.animate([{ transform: 'scaleY(.8)' }, { transform: 'scaleY(1.05)', offset: .55 }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
        Q.fx.burst(c.x, c.y + 6, 'dust', 6, { v0: 14, v1: 60, dir: -1.57, spread: 1.4 });
        H.sfx('opHThud'); H.hap(14);
      } else {
        Q.fx.burst(c.x, c.y + 6, 'dust', 2, { v0: 10, v1: 40, dir: -1.57, spread: 1.2 });
        H.sfx('opHWipe2');
      }
    }
    /* 닫힌 이웃·줄의 남은 칸이 바위로 이어서 열린다 — 30ms 간격 */
    const ch = [];
    for(let yy = 0; yy < P.h; yy++) for(let xx = 0; xx < P.w; xx++) if(before.g[yy][xx] === 0 && G.st.g[yy][xx] !== 0 && !(xx === x && yy === y)) ch.push([xx, yy]);
    ch.sort((a, d) => (Math.abs(a[0] - x) + Math.abs(a[1] - y)) - (Math.abs(d[0] - x) + Math.abs(d[1] - y)));
    if(ch.length){
      const step = ch.length > 14 ? 18 : 30;
      ch.forEach((q, i) => {
        const run = () => {
          paint(q[0], q[1]);
          const cb = cellAt(q[0], q[1]), cp = cc(q[0], q[1]);
          if(cb && cb.animate && !ui.calm) cb.animate([{ transform: 'scaleY(.85)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' });
          if(i < 8) Q.fx.burst(cp.x, cp.y + 4, 'dust', 2, { v0: 8, v1: 36, dir: -1.57, spread: 1.4 });
          if(i % 3 === 0) H.sfx('opHWipe2');
        };
        /* 칸 상태는 곧바로 맞춰 두고(눌림·시험이 상태를 본다) 그림만 순서대로 */
        setTimeout(() => { if(live === Q) run(); }, 60 + i * step);
      });
    }
    /* 단서 — 줄이 채워지면 금빛 ✓ */
    const sw = syncClues(true);
    renderCounter(true);
    if(kind === 'miss'){ if(G.wrongRun >= 2) hintB.classList.add('nudge'); } else if(truth === 1) { /* 맞으면 쉬어도 된다 */ }
    if(G.st.done){ G.busy = true; T(() => finishGame(!!G.auto), 0); return true; }
    if(Q.mode === 'tutorial' || G.opened === 0) updateHalo();
    return true;
  }

  function popGem(b){
    if(!b || ui.calm) return;
    [].forEach.call(b.querySelectorAll('.dy-g,.dy-gf'), g => {
      if(g.animate) g.animate([{ transform: 'scale(1.18,.82)', opacity: .3 }, { transform: 'scale(.15)', opacity: 1, offset: .2 }, { transform: 'scale(1.3)', offset: .58 }, { transform: 'scale(.92)', offset: .8 }, { transform: 'scale(1)' }], { duration: 480, easing: 'ease-out' });
    });
    if(b.animate) b.animate([{ transform: 'scale(1.18,.82)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
  }

  /* ───── 손가락 유령 · 후광 ───── */
  function setHalo(q){
    if(Q.haloEl){ Q.haloEl.classList.remove('halo'); Q.haloEl = null; }
    if(q){ const b = cellAt(q.x, q.y); if(b){ b.classList.add('halo'); Q.haloEl = b; } }
  }
  function nextCell(){
    const G = Q.G; if(!G || !Q.puz) return null;
    let n = null;
    try{ n = ZD.next(Q.puz, G.st); }catch(e){ console.error(e); }
    return n;
  }
  function updateHalo(){
    const G = Q.G; if(!G || G.over) return;
    const n = nextCell();
    if(n && n.rule !== 'look' && Q.mode === 'tutorial') setHalo(n); else setHalo(null);
  }
  function showFinger(){
    const G = Q.G; if(!G || G.over || G.busy || G.opened > 0 && Q.mode !== 'tutorial') return;
    const n = nextCell();
    if(!n || n.rule === 'look') return;                 /* 한 칸 가정 단계에서는 유령을 보이지 않는다 */
    G.fgOn = true;
    setHalo(n);
    Q.fg.tap(() => {
      const nn = nextCell(); if(!nn || nn.rule === 'look' || !Q.puz) return null;
      return cc(nn.x, nn.y);
    }, { delay: 0, gap: 500 });
  }
  function tick(now){
    Q.raf = requestAnimationFrame(tick);
    const dt = Math.min(.1, Math.max(0, (now - Q.last) / 1000)); Q.last = now;
    const G = Q.G;
    if(D.hidden || !G || G.over || G.busy || !Q.puz) return;
    G.idle += dt;
    if(Q.mode !== 'tutorial' && G.opened === 0 && !G.fgOn && G.idle >= 12) showFinger();
  }
  Q.last = performance.now();
  Q.raf = requestAnimationFrame(tick);

  /* ───── 힌트 사다리 ───── */
  function clearHint(){
    [].forEach.call(board.querySelectorAll('.dy-c.hint'), b => b.classList.remove('hint'));
    [].forEach.call(board.querySelectorAll('.dy-bub'), b => b.remove());
  }
  function pulseClue(kind, i){
    const e = Q.clue[kind] && Q.clue[kind][i]; if(!e) return;
    e.classList.remove('pulse'); void e.offsetWidth; e.classList.add('pulse');
    setTimeout(() => e.classList.remove('pulse'), 1250);
    const p = { x: e.offsetLeft + e.offsetWidth / 2, y: e.offsetTop + e.offsetHeight / 2 };
    Q.fx.burst(p.x, p.y, 'glint', 3, { v0: 10, v1: 50 });
  }
  function lineHint(n){
    (n.lines || []).forEach(l => pulseClue(l[0], l[1]));
    H.sfx('opHSweep'); H.hap(8);
  }
  function cellHint(n, look, soft){
    const b = cellAt(n.x, n.y); if(!b) return;
    clearHint();
    b.classList.add('hint');
    if(look){ const bub = el('span', 'dy-bub', '?'); b.append(bub); }
    H.sfx('opHSnap'); H.hap(8);
    const c = cc(n.x, n.y); Q.fx.ring(c.x, c.y, '#ffd86b', Q.c * .8);
    if(look && !soft) ui.toast({ icon: 'assist', text: t('op.dy.look'), ms: 1800 });
  }
  function doHint(){
    const G = Q.G; if(!G || G.over || G.busy) return;
    const n = nextCell(); if(!n) return;
    Q.fg.stop(); G.fgOn = false; G.idle = 0; setHalo(null);
    hintB.classList.remove('nudge');
    const key = n.x + ',' + n.y + '|' + G.st.found + '|' + G.dug.length;
    if(n.rule === 'look' || G.hintKey === key){
      if(G.hintCellKey !== key){ G.hintCellKey = key; G.hintCell++; }
      cellHint(n, n.rule === 'look');
      return;
    }
    G.hintKey = key; G.hintLine++;
    lineHint(n);
  }

  /* ───── 자동 풀이 ───── */
  function doAuto(){
    const G = Q.G; if(!G || G.over || G.busy) return;
    if(Q.mode !== 'practice' && !Q.autoArmed){
      Q.autoArmed = true; autoB.classList.add('armed');
      ui.toast({ icon: 'auto', text: t('op.dy.autoAsk', { n: Q.mode === 'tutorial' ? RW.tut : RW.auto }), ms: 3000 });
      T(() => { Q.autoArmed = false; autoB.classList.remove('armed'); }, 3500);
      return;
    }
    Q.autoArmed = false; autoB.classList.remove('armed');
    G.busy = true; G.auto = true; Q.fg.stop(); G.fgOn = false; setHalo(null); clearHint(); hintB.classList.remove('nudge');
    hintB.disabled = autoB.disabled = true;
    const total = Math.max(1, Q.puz.k - G.st.found);
    const per = ui.calm ? 60 : clamp(Math.floor(4300 / total), 230, 600);
    const runOne = () => {
      const n = nextCell();
      if(!n){ finishGame(true); return; }
      if(n.rule === 'look'){
        const b = cellAt(n.x, n.y); if(b){ const bub = el('span', 'dy-bub', '?'); b.append(bub); setTimeout(() => bub.remove(), per); }
      } else (n.lines || []).forEach(l => pulseClue(l[0], l[1]));
      T(() => {
        G.busy = false;                                  /* digCell 이 busy 를 보지 않지만 끝 판정은 아래에서 */
        digCell(n.x, n.y, 'auto');
        if(!G.over && !G.st.done){ G.busy = true; T(runOne, Math.max(40, per * .45)); }
      }, ui.calm ? 30 : Math.round(per * .55));
    };
    runOne();
  }

  /* ───── 끝 ───── */
  function foundCells(st){ const out = []; st.g.forEach((row, y) => row.forEach((v, x) => { if(v === 1) out.push([x, y]); })); return out; }
  const logStr = () => Q.G.log.join('') + '?'.repeat(Math.min(Q.G.hintCell, 6));
  function finishGame(auto){
    const G = Q.G, P = Q.puz;
    if(!G || G.over && G.result) return;
    G.over = true; G.busy = true; G.auto = !!auto;
    Q.fg.stop(); setHalo(null); clearHint(); hintB.disabled = autoB.disabled = true;
    const r = { mode: Q.mode, day: Q.day, guess: G.guess, wrong: G.wrong, hintCell: G.hintCell, hintLine: G.hintLine, auto: !!auto, found: ZD.foundOf(foundCells(G.st)), log: logStr() };
    let d = null;
    try{ d = ops.daily.finish(r); }catch(e){ console.error(e); }
    G.result = d || { ok: false, why: 'none', stars: 0 };
    if(!d || !d.ok) H.deny(d && d.why);                  /* 저장이 받아 주지 않았다 — 결과를 꾸며 보여 주지 않는다 */
    /* 마지막 결정 — 120ms 멈춘 뒤 결정들이 위에서 아래로 60ms 간격으로 빛난다 */
    let freeze = [];
    try{ freeze = board.getAnimations ? board.getAnimations({ subtree: true }) : []; freeze.forEach(a => { try{ a.pause(); }catch(_){} }); }catch(_){}
    const hold = ui.calm ? 0 : 120;
    setTimeout(() => { freeze.forEach(a => { try{ a.play(); }catch(_){} }); }, hold);
    const gems = P.gems.slice();
    T(() => { H.sfx('opHDing'); H.hap(18); }, hold);
    gems.forEach((q, i) => {
      T(() => {
        const b = cellAt(q[0], q[1]), c = cc(q[0], q[1]);
        if(b && b.animate && !ui.calm) b.animate([{ filter: 'brightness(2.4)', transform: 'scale(1.16)' }, { filter: 'brightness(1)', transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
        Q.fx.burst(c.x, c.y, 'glint', 3, { v0: 10, v1: 60 });
      }, hold + 40 + i * 60);
    });
    const tEnd = hold + 40 + gems.length * 60 + (ui.calm ? 80 : 460);
    T(() => showResult(G.result), tEnd);
    try{ Q.v = ops.daily.view() || Q.v; }catch(_){}
    try{
      if(typeof o.onDone === 'function'){
        const dd = G.result;
        o.onDone({ play: 'daily', rewarded: !!dd.rewarded, stars: dd.stars | 0, grade: dd.stars | 0, got: { aly: dd.aly | 0, prp: 0, dat: dd.dat | 0, kit: dd.kit | 0, water: 0, food: 0 } });
      }
    }catch(e){ console.error(e); }
  }

  function shareNow(d){
    const text = ZD.share({ title: t('op.dy.title'), n: Q.num, stars: Math.max(1, d.stars | 0), log: logStr(), auto: !!(Q.G && Q.G.auto) });
    (async () => {
      let how = '';
      try{
        if(root.navigator && root.navigator.share){ await root.navigator.share({ text }); how = 'shared'; }
        else if(root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText){ await root.navigator.clipboard.writeText(text); how = 'copied'; }
      }catch(e){ if(e && e.name === 'AbortError') return; try{ await root.navigator.clipboard.writeText(text); how = 'copied'; }catch(_){} }
      ui.toast({ icon: how === 'shared' ? 'share' : 'check', text: how === 'shared' ? t('op.dy.shared') : (how === 'copied' ? t('op.dy.copied') : text), ms: how ? 1600 : 3200 });
    })();
    return text;
  }

  function showResult(d){
    const G = Q.G; if(!G) return;
    const ok = !!d.ok, stars = ok ? clamp(d.stars | 0, 1, 3) : 0;
    res.innerHTML = ''; res.className = 'hs-res'; res.dataset.stars = stars;
    const card = el('div', 'hs-card dy-card');
    const sr = el('div', 'dy-stars');
    for(let i = 0; i < 3; i++) sr.append(el('span', 'st', ic('starf', 44)));
    const nm = el('div', 'dy-nm'); nm.textContent = ok ? t('op.dy.stars' + stars) : '';
    const rw = el('div', 'dy-rw');
    const got = ok && d.rewarded;
    if(got){
      if(d.aly) rw.append(el('span', 'ch aly', ic('aly', 24) + '<b class="szf-num">+' + (d.aly | 0) + '</b>'));
      if(d.dat) rw.append(el('span', 'ch dat', ic('dat', 24) + '<b class="szf-num">+' + (d.dat | 0) + '</b>'));
      if(d.kit) rw.append(el('span', 'ch kit', ic('kit', 24) + '<b class="szf-num">+' + (d.kit | 0) + '</b>'));
    } else if(ok){
      /* 'old' = 이 판을 연 뒤 이틀 넘게 지나 이미 낡았다(받은 것이 아니다) → 새 지층이 나왔다고 알린다 */
      const nt = el('span', 'nt'); nt.textContent = Q.mode === 'practice' ? t('op.dy.practiceTag') : (d.why === 'old' ? t('op.dy.midnight') : t('op.dy.got')); rw.append(nt);
    }
    const isOld = ok && !got && d.why === 'old' && Q.mode === 'daily';
    renderHead();
    const st = (Q.v && Q.v.streak) || {};
    const sub = el('div', 'dy-sub');
    if(got && Q.mode === 'daily') sub.textContent = st.showRun ? t('op.dy.run', { n: st.run | 0 }) : t('op.dy.week', { n: st.total | 0 });
    const row = el('div', 'hs-rrow');
    let v2 = Q.v;
    try{ v2 = ops.daily.view() || Q.v; }catch(_){}
    const newer = Q.mode === 'daily' && v2 && v2.day !== Q.day;
    if(Q.mode === 'tutorial'){
      const go = H.btn('gold', 'next', t('op.dy.title'), () => { Q.v = v2; startPlay(v2 && v2.claimed ? 'practice' : 'daily'); });
      go.classList.add('dy-share'); row.append(go);
    } else {
      /* 연습·낡은 판 결과는 공유하지 않는다(그날 번호로 나가면 거짓이 된다). 그땐 다음 단추가 큰 단추 */
      const canShare = Q.mode !== 'practice' && !isOld;
      if(canShare){
        const sb = H.btn('gold', 'share', t('op.dy.share'), () => shareNow(d));
        sb.classList.add('dy-share'); sb.dataset.share = '1';
        row.append(sb);
      }
      const nx = newer
        ? H.btn(canShare ? '' : 'gold', 'next', t('op.dy.newday'), () => { Q.k = 0; startPlay(v2.claimed ? 'practice' : 'daily'); })
        : H.btn(canShare ? '' : 'gold', 'retry', t('op.dy.practice'), () => { Q.k++; startPlay('practice'); });
      nx.classList.add(canShare ? 'dy-prac' : 'dy-share');
      row.append(nx);
    }
    const cb = H.btn('', 'close', null, () => L.close()); cb.classList.add('dy-cls'); cb.setAttribute('aria-label', t('op.ui.close'));
    row.append(cb);
    card.append(sr, nm, rw);
    if(sub.textContent) card.append(sub);
    card.append(row);
    res.append(card);
    res.hidden = false; R.classList.add('done');
    if(card.animate && !ui.calm) card.animate([{ transform: 'translateY(26px) scale(.92)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.3,1.3,.5,1)' });
    /* 별이 400ms 간격으로 튕겨 올라온다 */
    [].forEach.call(sr.children, (s, i) => {
      if(i < stars) T(() => { s.classList.add('on'); H.pop(s, 1.6); H.pick(i); H.hap(10); }, 250 + i * 400);
    });
    const tAfter = 250 + stars * 400 + 100;
    T(() => nm.classList.add('on'), 250 + Math.max(0, stars - 1) * 400 + 200);
    if(stars >= 3) T(() => {
      Q.fx.burst(board.offsetWidth / 2, board.offsetHeight / 2, 'coin', 14, { v0: 80, v1: 200, up: 90 });
      Q.fx.burst(board.offsetWidth / 2, board.offsetHeight / 2, 'glint', 8, { v0: 40, v1: 140 });
    }, 250 + 2 * 400);
    if(got) T(() => {
      H.sfx('opHPop');
      if(d.kit7 || d.kit) ui.toast({ icon: 'kit', text: t('op.dy.kit7'), ms: 2200 });
    }, tAfter);
    if(newer && !isOld) T(() => ui.toast({ icon: 'cal', text: t('op.dy.midnight'), ms: 2200 }), tAfter + 300);
    try{ if(SZF.ui.top && SZF.ui.top.refresh) SZF.ui.top.refresh(); }catch(_){}
  }

  /* ───── 키보드(PC) ───── */
  function onKey(e){
    if(live !== Q || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if(!resShown()){
      if(k === 'h' || k === 'H'){ e.preventDefault(); doHint(); return; }
      if(k === 'a' || k === 'A'){ e.preventDefault(); doAuto(); return; }
      if((k === 'Enter' || k === ' ') && D.activeElement && D.activeElement.classList && D.activeElement.classList.contains('dy-c')){ e.preventDefault(); tapCell(+D.activeElement.dataset.x, +D.activeElement.dataset.y); return; }
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
      if(dir && Q.screen && Q.cur){
        const X = (+Q.cur.dataset.sx) + dir[0], Y = (+Q.cur.dataset.sy) + dir[1];
        const nb = Q.screen[Y] && Q.screen[Y][X];
        if(nb){ e.preventDefault(); Q.cur.tabIndex = -1; nb.tabIndex = 0; Q.cur = nb; nb.focus({ preventScroll: true }); }
      }
    } else if(k === 's' || k === 'S'){
      const sb = res.querySelector('[data-share]'); if(sb && Q.G && Q.G.result && Q.mode !== 'tutorial'){ e.preventDefault(); shareNow(Q.G.result); }
    }
  }
  const resShown = () => !res.hidden;
  D.addEventListener('keydown', onKey);

  if(root.ResizeObserver){ Q.ro = new root.ResizeObserver(() => fit()); Q.ro.observe(L.body); }
  fit();
  startPlay(v0.tutorial ? 'tutorial' : (v0.claimed ? 'practice' : 'daily'));
  return Q.handle;

  function closed(){
    const q = live; if(!q) return;
    live = null;
    /* 결과 카드가 뜨기 전(0.6~1.1초)에 닫았다면 방금 받은 것을 토스트로 알린다 — 보상은 이미 저장됐다 */
    try{
      const rr = q.G && q.G.result;
      if(rr && rr.ok && rr.rewarded && res.hidden){
        const parts = [];
        if(rr.aly) parts.push('+' + (rr.aly | 0));
        if(rr.dat) parts.push('+' + (rr.dat | 0));
        if(rr.kit) parts.push('+' + (rr.kit | 0));
        if(parts.length) ui.toast({ icon: rr.aly ? 'aly' : (rr.dat ? 'dat' : 'kit'), text: parts.join(' · '), ms: 2600 });
      }
    }catch(_){}
    q.timers.forEach(clearTimeout);
    if(q.raf) cancelAnimationFrame(q.raf);
    if(q.ro){ try{ q.ro.disconnect(); }catch(_){} }
    D.removeEventListener('keydown', onKey);
    try{ q.fg && q.fg.destroy(); }catch(_){}
    try{ q.fx && q.fx.destroy(); }catch(_){}
  }
}

function snapshot(){
  const Q = live; if(!Q) return null;
  const G = Q.G, P = Q.puz;
  return {
    mode: Q.mode, day: Q.day, num: Q.num, k: Q.k, wide: Q.wide, tiny: Q.tiny, c: Q.c,
    ready: !!(G && P), over: !!(G && G.over), busy: !!(G && G.busy), auto: !!(G && G.auto),
    guess: G ? G.guess : 0, wrong: G ? G.wrong : 0, hintCell: G ? G.hintCell : 0, hintLine: G ? G.hintLine : 0, opened: G ? G.opened : 0,
    found: G ? G.st.found : 0, left: G ? G.st.left : 0, g: G ? G.st.g.map(r => r.slice()) : null, log: G ? G.log.join('') : '',
    finger: !!(G && G.fgOn), result: G && G.result ? Object.assign({}, G.result) : null,
    puz: P ? { w: P.w, h: P.h, k: P.k, lv: P.lv, gems: P.gems.map(q => q.slice()), rc: P.rc.slice(), cc: P.cc.slice(), rev: P.rev.map(q => q.slice()) } : null
  };
}

SZF.opDaily = { open, isOpen: () => !!live, close(){ if(live) live.L.close(); }, _state: snapshot };
if(typeof module !== 'undefined' && module.exports) module.exports = SZF.opDaily;
})();
