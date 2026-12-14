/* 개척지 놀이 C — 탐사차 길 긋기. 전역 SZF.opRover (설계: docs/spacez_frontier/OUTPOST_PLAY.md §8.C, 계약 §7.5).
   충전 패드에서 출발하는 무인 탐사차의 길을 손가락으로 그어 표본 3개를 줍고 전지가 떨어지기 전에 집으로 돌려보낸다. 7×10 지형, 하루 3판.
   규칙(판 만들기·긋기·판정·보상)은 전부 SZFO.rover(38 순수)와 SZF.outpostOps.rover(38 거래)가 한다 — 이 화면은 보여 주고 입력만 보낸다.
   · 지도는 <div class="rv-map"> 하나 + 캔버스 한 장(매 프레임 다시 그림, 캐시 캔버스 없음). Pointer Events + setPointerCapture 한 요소.
   · 모든 단추는 진짜 <button>(canvas 모달 클릭 함정 회피). 화면 전체는 흔들지 않는다 — 튕김은 요소·스프라이트 하나의 scale/회전.
   · ▶ 를 누르는 순간 결과를 저장에 먼저 적고(go) 재생은 그 뒤다 — 재생 도중 닫거나 새로고침해도 이중 지급·유실이 없다.
   · 숨은 탭에서는 재생이 멈춘다(dt 상한 50ms). 그림이 아직 안 왔으면 코드로 그린 탐사차·표본으로 대신한다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui || !SZF.opHand){ return; }
const D = document;
const ui = SZF.ui;
const H = SZF.opHand;
const t = (k, v) => SZF.t(k, v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const el = H.el, ic = H.ic;

if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'op.rv.title':'탐사차', 'op.rv.hint':'길을 그려 표본을 모아요', 'op.rv.go':'출발', 'op.rv.auto':'자동', 'op.rv.undo':'한 칸 지우기 (길게=전부)',
    'op.rv.hintBtn':'순서', 'op.rv.slot':'{n}번째', 'op.rv.again':'다시', 'op.rv.next':'다음 판', 'op.rv.prac':'연습 · 보상 없음', 'op.rv.low':'집까지 못 가요',
    'op.rv.need':'표본을 하나 이상', 'op.rv.arrive':'귀환', 'op.rv.perfect':'최고예요', 'op.rv.until':'{n}시간 뒤 새 판', 'op.rv.rock':'암석', 'op.rv.ice':'얼음',
    'op.rv.chip':'옛 기록판', 'op.rv.cost':'비용 {n}', 'op.rv.last':'방금 받았어요', 'op.rv.map':'탐사 지도',
    'op.rv.w.stale':'새 하루가 시작됐어요', 'op.rv.w.locked':'앞 판을 먼저', 'op.rv.w.over':'전지가 모자라요', 'op.rv.w.bad':'길이 맞지 않아요', 'op.rv.w.none':'표본을 하나 이상' },
  en:{ 'op.rv.title':'Rover', 'op.rv.hint':'Draw a route to the samples', 'op.rv.go':'Go', 'op.rv.auto':'Auto', 'op.rv.undo':'Undo (hold = all)',
    'op.rv.hintBtn':'Order', 'op.rv.slot':'Run {n}', 'op.rv.again':'Again', 'op.rv.next':'Next', 'op.rv.prac':'Practice · no reward', 'op.rv.low':"Can't get home",
    'op.rv.need':'Reach a sample', 'op.rv.arrive':'Home', 'op.rv.perfect':'Perfect', 'op.rv.until':'New runs in {n}h', 'op.rv.rock':'Rock', 'op.rv.ice':'Ice',
    'op.rv.chip':'Old data plate', 'op.rv.cost':'Cost {n}', 'op.rv.last':'Just earned', 'op.rv.map':'Survey map',
    'op.rv.w.stale':'A new day began', 'op.rv.w.locked':'Do the previous run first', 'op.rv.w.over':'Battery too low', 'op.rv.w.bad':'That route is invalid', 'op.rv.w.none':'Reach a sample' }
});

/* ───── 새 소리 3개 — 이 파일 안에서 등록한다(48·47 의 표는 건드리지 않는다). 등록이 안 되면 기존 소리로 대신 ───── */
const SND = {
  rvMotor: [{ f: 92, f2: 200, d: 0.22, ty: 'sawtooth', v: 0.22 }, { f: 180, f2: 340, t: 0.1, d: 0.2, ty: 'square', v: 0.09 }],
  rvTick:  [{ f: 230, f2: 130, d: 0.045, ty: 'square', v: 0.2 }],
  rvArm:   [{ f: 420, f2: 680, d: 0.1, ty: 'triangle', v: 0.22 }, { f: 700, f2: 520, t: 0.1, d: 0.09, ty: 'triangle', v: 0.18 }],
  rvHop:   [{ f: 340, f2: 250, d: 0.03, ty: 'triangle', v: 0.1 }]
};
const SND_FB = { rvMotor: 'opHSweep', rvTick: 'opHThud', rvArm: 'opHSnap', rvHop: 'opHSweep' };
let sndOk = false;
try{ sndOk = !!(SZF.audio && SZF.audio.add && SZF.audio.add(SND) > 0); }catch(_){ sndOk = false; }
function sx(name){ if(sndOk){ try{ SZF.audio.sfx(name); return; }catch(_){} } H.sfx(SND_FB[name] || name); }

const KIND_COL = { rock: '#9fb4d6', ice: '#7ce7ff', chip: '#ffd86b' };
const KIND_CELL = { rock: 'smp_rock', ice: 'smp_ice', chip: 'smp_chip' };
const COL_OK = '#7ce7ff', COL_WARN = '#ffcf5a', COL_BAD = '#ff6b6b';
const W = 7, HH = 10, BASE = 66;
const ZR = () => (root.SZFO && root.SZFO.rover) || null;
const OPS = () => (SZF.outpostOps && SZF.outpostOps.rover) || null;
const art = () => SZF.opArt;

/* ───── 아틀라스 이미지 한 장(캔버스로 그릴 때 쓴다). 못 받으면 코드 그림 ───── */
let ATL = null, atlOk = false, atlScale = 1;
function atlas(){
  if(ATL || typeof Image === 'undefined' || !art() || !art().GRID) return;
  ATL = new Image();
  ATL.onload = () => { atlOk = ATL.naturalWidth > 0; atlScale = atlOk ? ATL.naturalWidth / (art().GRID.cols * art().GRID.cell) : 1; if(live) live.dirty = true; };
  ATL.onerror = () => { atlOk = false; };
  ATL.src = '/assets/frontier/outpost/atlas' + (((root.devicePixelRatio || 1) >= 1.5) ? '@2x' : '') + '.webp?v=' + (art().VERSION || '');
}
/* 칸 이름 → 캔버스에 그린다. 칸이 없거나 그림이 안 왔으면 false(호출자가 코드 그림을 그린다) */
function blit(g, name, cx, cy, size, o){
  if(!atlOk || !art() || !art().CELLS) return false;
  const k = art().CELLS[name]; if(!k) return false;
  o = o || {};
  const c = art().GRID.cell * atlScale;
  const dw = size * k.w, dh = size * k.h;
  g.save();
  g.translate(cx, cy + (o.dy || 0));
  if(o.rot) g.rotate(o.rot);
  g.scale((o.flip ? -1 : 1) * (o.sx || 1), o.sy || 1);
  if(o.alpha != null) g.globalAlpha *= o.alpha;
  g.drawImage(ATL, k.c * c, k.r * c, k.w * c, k.h * c, -dw / 2, -dh / 2, dw, dh);
  g.restore();
  return true;
}

/* 색을 곱해 칠한 칸(능선 바위는 흰 마스크 그림이라 땅 색으로 물들인다). 작은 임시 캔버스를 매번 새로 쓴다 — 오래 들고 있는 캐시가 아니다 */
let SCR = null;
function shade(hex, f){
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  if(!m) return '#7d7f92';
  const q = i => Math.max(0, Math.min(255, Math.round(parseInt(m[i], 16) * f)));
  return 'rgb(' + q(1) + ',' + q(2) + ',' + q(3) + ')';
}
function blitTint(g, name, cx, cy, size, col, o){
  if(!atlOk || !art() || !art().CELLS || !art().CELLS[name]) return false;
  o = o || {};
  const px = Math.max(8, Math.round(size * Math.min(2, root.devicePixelRatio || 1)));
  if(!SCR) SCR = D.createElement('canvas');
  if(SCR.width !== px || SCR.height !== px){ SCR.width = px; SCR.height = px; }
  const h = SCR.getContext('2d'); if(!h) return false;
  const k = art().CELLS[name], c = art().GRID.cell * atlScale;
  h.globalCompositeOperation = 'source-over'; h.clearRect(0, 0, px, px);
  h.drawImage(ATL, k.c * c, k.r * c, k.w * c, k.h * c, 0, 0, px, px);
  h.globalCompositeOperation = 'multiply'; h.fillStyle = col; h.fillRect(0, 0, px, px);
  h.globalCompositeOperation = 'destination-in'; h.drawImage(ATL, k.c * c, k.r * c, k.w * c, k.h * c, 0, 0, px, px);
  g.save(); g.translate(cx, cy); g.scale(o.flip ? -1 : 1, 1); g.drawImage(SCR, -size / 2, -size / 2, size, size); g.restore();
  return true;
}

const SVG_PLAY = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 4.6v14.8L19.4 12z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const SVG_BULB = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18.2h6M10 21h4M12 3.2a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3.2z"/></svg>';
const SVG_STAR = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 2.8l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.7 6.2 20.8l1.1-6.5L2.6 9.7l6.5-.9z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';

let live = null;

function open(id, o){
  o = o || {};
  if(live) return live.handle;
  const none = { close(){ return Promise.resolve(); } };
  const Z = ZR(), ops = OPS();
  if(!Z || !ops) return none;
  let v = null;
  try{ v = ops.view(id); }catch(e){ console.error(e); }
  if(!v) return none;
  atlas();
  try{ if(art() && art().ready) art().ready(); }catch(_){}

  const L = ui.screen({ cls: 'szf-hs-layer', onClose: () => closed() });
  const Q = live = {
    id, L, v, o, timers: [], handle: { close(){ L.close(); return L.closed.then(() => {}); } }, ro: null, raf: 0, last: 0, dirty: true,
    k: v.cur, pn: 0, board: null, route: [BASE], phase: 'draw', cell: 40, wide: false, drag: null, fx: null, fg: null,
    col: [0, 0, 0], popT: [9, 9, 9], flash: null, wig: 0, ghosts: [], tailFl: 0, settle: 0, bump: {}, pb: null, j: null, used: 0, reserve: 0, free: 0,
    hintOn: false, redWas: false, ghost: -1, ghostHome: 0, ghostPts: null, holdT: 0, holdRan: false, holdIv: 0, last2: null, lastPay: null, solve: null, trail: []
  };
  const T = (fn, ms) => { const h = setTimeout(() => { if(live === Q) fn(); }, ms); Q.timers.push(h); return h; };
  let env = null;
  try{ env = SZF.econ.outpostEnv(SZF.now())[id] || null; }catch(_){}
  const sh = H.shell(L, id, { env }, 'szf-hs-rv');
  const R = sh.root, wrap = sh.wrap;
  Q.wrapEl = wrap;
  let pal = { g: '#d6d4da', r: '#bab8c0' };
  try{ pal = art().palette(env ? env.pal : 'moon'); }catch(_){}

  /* ───── DOM ───── */
  const head = el('header', 'hs-head rv-head');
  const xb = H.xBtn(() => L.close()); xb.classList.add('rv-x');
  const nameE = el('div', 'rv-name'); nameE.setAttribute('aria-hidden', 'true');
  const slotsE = el('div', 'rv-slots');
  const slotB = [0, 1, 2].map(k => {
    const b = el('button', 'rv-sl', '<b></b><span class="pp"><i></i><i></i><i></i></span>'); b.type = 'button'; b.dataset.k = k;
    b.addEventListener('click', () => pickSlot(k));
    slotsE.append(b); return b;
  });
  head.append(xb, nameE, slotsE);
  const bat = el('div', 'rv-bat'); bat.setAttribute('role', 'img');
  const cellsE = el('div', 'rv-cells');
  const leftE = el('b', 'szf-num rv-left');
  const smpE = el('div', 'rv-smp');
  const smpI = [0, 1, 2].map(() => { const i = el('i', 'rv-si'); smpE.append(i); return i; });
  bat.append(cellsE, leftE, smpE);
  const mapw = el('div', 'rv-mapw');
  const map = el('div', 'rv-map'); map.tabIndex = 0; map.setAttribute('role', 'application'); map.setAttribute('aria-label', t('op.rv.map'));
  const cv = el('canvas', 'rv-cv'); cv.setAttribute('aria-hidden', 'true');
  const tip = el('div', 'rv-tip'); tip.hidden = true; tip.setAttribute('aria-hidden', 'true');
  const ban = el('div', 'rv-ban'); ban.hidden = true;
  const lastE = el('div', 'rv-lastp'); lastE.hidden = true;
  map.append(cv, tip, ban, lastE);
  mapw.append(map);
  const g = cv.getContext('2d');
  const foot = el('div', 'rv-foot');
  const fl = el('div', 'rv-fl'), fr = el('div', 'rv-fr');
  const undoB = el('button', 'hs-btn rv-undo', ic('undo', 22)); undoB.type = 'button'; undoB.setAttribute('aria-label', t('op.rv.undo')); undoB.dataset.quiet = '';
  const goB = el('button', 'hs-btn gold rv-go', SVG_PLAY + '<span class="lb"></span><i class="lk">' + ic('lock', 14) + '</i>'); goB.type = 'button';
  goB.querySelector('.lb').textContent = t('op.rv.go');
  const hintB = el('button', 'hs-btn cy rv-hint', SVG_BULB); hintB.type = 'button'; hintB.setAttribute('aria-label', t('op.rv.hintBtn')); hintB.setAttribute('aria-pressed', 'false');
  const autoB = el('button', 'hs-btn cy rv-auto', ic('auto', 22)); autoB.type = 'button'; autoB.setAttribute('aria-label', t('op.rv.auto'));
  fl.append(undoB); fr.append(goB, hintB, autoB);
  const rf = el('div', 'rv-rf');
  const againB = el('button', 'hs-btn rv-again', ic('retry', 22) + '<span class="lb"></span>'); againB.type = 'button';
  againB.querySelector('.lb').textContent = t('op.rv.again');
  const nextB = el('button', 'hs-btn gold rv-next', '<span class="lb"></span>' + ic('next', 20)); nextB.type = 'button';
  nextB.querySelector('.lb').textContent = t('op.rv.next');
  const xb2 = el('button', 'hs-btn rv-x2', ic('close', 22)); xb2.type = 'button'; xb2.setAttribute('aria-label', t('op.ui.close'));
  rf.append(againB, nextB, xb2);
  foot.append(fl, fr, rf);
  wrap.append(head, bat, mapw, foot);
  Q.fx = H.mkFx(map);
  Q.fg = H.finger(map);

  /* 누르기 한 번 = 한 번(0.25초 안의 겹친 클릭은 버린다) — 눌림이 막혀 있어도 눌림 자체는 받는다(흔들림으로 알린다) */
  function bind(b, fn){
    let last = 0;
    b.addEventListener('click', ev => {
      const now = performance.now(); if(now - last < 250) return; last = now;
      try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
      fn.call(b, ev);
    });
  }

  /* ───── 보드·칸 도우미 ───── */
  const ctr = c => ({ x: ((c % W) + .5) * Q.cell, y: (((c / W) | 0) + .5) * Q.cell });
  const sampleAt = c => { const s = Q.board.s; for(let i = 0; i < s.length; i++) if(s[i].c === c) return i; return -1; };
  const costOf = c => Z.cost1(Q.board.t, c);

  function setBoard(board, k){
    Q.board = board; Q.k = k; Q.route = [BASE]; Q.col = [0, 0, 0]; Q.popT = [9, 9, 9]; Q.ghosts = []; Q.pb = null; Q.trail = [];
    Q.solve = null; Q.ghostPts = null; Q.redWas = false;
    Q.hintOn = !!(k < 3 && Q.v.slots[k] && Q.v.slots[k].hint);
    Q.phase = 'draw';
    R.classList.remove('res'); ban.hidden = true; ban.innerHTML = '';
    hintB.setAttribute('aria-pressed', Q.hintOn ? 'true' : 'false'); hintB.classList.toggle('on', Q.hintOn);
    fitBat(); recompute(true); chrome(); Q.dirty = true;
    startGhost();
  }
  function solveOf(){ if(!Q.solve){ try{ Q.solve = Z.solve(Q.board); }catch(e){ console.error(e); Q.solve = { bestOrder: [0, 1, 2], walk: [BASE] }; } } return Q.solve; }

  /* 위쪽 줄: 이름·슬롯 칩 */
  function chrome(){
    const prac = Q.k >= 3;
    nameE.textContent = prac ? t('op.rv.prac') : t('op.rv.title');
    slotB.forEach((b, k) => {
      const s = Q.v.slots[k]; if(!s) return;
      b.disabled = !s.open;
      b.classList.toggle('cur', Q.k === k); b.classList.toggle('done', !!s.done);
      b.querySelector('b').textContent = s.done ? '★' + (s.stars || 0) : String(k + 1);
      [].forEach.call(b.querySelectorAll('.pp i'), (p, i) => p.classList.toggle('on', i < (s.stars | 0)));
      b.setAttribute('aria-label', t('op.rv.slot', { n: k + 1 }) + (s.done ? ' ★' + s.stars : ''));
      b.setAttribute('aria-current', Q.k === k ? 'true' : 'false');
    });
    smpI.forEach((i, n) => {
      const s = Q.board.s[n];
      i.dataset.kind = s ? s.kind : '';
      i.setAttribute('aria-label', s ? t('op.rv.' + s.kind) : '');
      i.innerHTML = s && KIND_CELL[s.kind] ? atlasIcon(KIND_CELL[s.kind]) : '';
    });
    tip.hidden = !(Q.firstRun && Q.route.length < 2 && Q.phase === 'draw');
  }
  function atlasIcon(name){
    const k = art() && art().CELLS && art().CELLS[name]; if(!k) return '';
    const G = art().GRID;
    return '<u style="background-position:' + (k.c / (G.cols - 1) * 100).toFixed(2) + '% ' + (k.r / (G.rows - 1) * 100).toFixed(2) + '%"></u>';
  }

  /* ───── 전지 줄 ───── */
  function fitBat(){
    const B = Q.board.B;
    cellsE.innerHTML = '';
    Q.cellI = [];
    const gN = Q.board.gar ? ((Z.TABLE && Z.TABLE.garB) | 0) : 0;    // 탐사차고가 더한 마지막 칸들 — 금빛 테두리(속성이라 renderBat 의 className 다시 쓰기에 안 지워진다)
    for(let i = 0; i < B; i++){ const c = el('i'); if(gN && i >= B - gN) c.setAttribute('data-g', '1'); cellsE.append(c); Q.cellI.push(c); }
    const bw = bat.clientWidth || (Q.wide ? 300 : 340);
    let pitch = clamp(Math.floor((bw - 76) / B), 6, 9);
    /* 76 은 숫자·표본 아이콘 자리를 적게 잡은 값이라 B 가 큰 날(탐사차고 판 최대 33)에 줄이 넘쳤다 — 실제 자리(간격 12 + 숫자 22 + 아이콘 줄)를 넘으면 6 까지 줄인다. 안 넘치는 판은 그대로 */
    const side = 12 + 22 + (smpE.offsetWidth || 72);
    if(B * pitch + side > bw) pitch = Math.max(6, Math.floor((bw - side) / B));
    cellsE.style.setProperty('--p', pitch + 'px');
  }
  function recompute(quiet){
    const b = Q.board, r = Q.route, tail = r[r.length - 1];
    Q.used = Z.used(b, r);
    Q.reserve = Z.distHome(b)[tail];
    if(!(Q.reserve < 1e8)) Q.reserve = 99;
    Q.free = b.B - Q.used - Q.reserve;
    Q.j = Z.judge(b, r, {});
    const col = Q.free >= 3 ? COL_OK : (Q.free >= 0 ? COL_WARN : COL_BAD);
    Q.color = col;
    bat.style.setProperty('--bc', col);
    renderBat();
    const red = Q.free < 0;
    if(red && !Q.redWas && !quiet){ H.sfx('opHFail'); if(!ui.calm && undoB.animate) undoB.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 700 }); }
    Q.redWas = red;
    /* 표본 */
    let n = 0;
    b.s.forEach((s, i) => {
      const inn = r.indexOf(s.c) >= 0;
      if(inn && !Q.col[i] && !quiet){ collect(i, n); }
      Q.col[i] = inn ? 1 : 0; if(inn) n++;
    });
    smpI.forEach((i, k) => i.classList.toggle('on', !!Q.col[k]));
    Q.nCol = n;
    updGo();
    if(Q.firstRun && r.length >= 2){ tip.hidden = true; }
    Q.dirty = true; kick();
  }
  function renderBat(){
    const B = Q.board.B, play = Q.phase === 'play' && Q.pb;
    const used = play ? Q.pb.spent : Q.used, res = play || Q.phase === 'result' ? 0 : Math.min(B - used, Math.max(0, Q.reserve));
    Q.cellI.forEach((c, i) => {
      c.className = play || Q.phase === 'result' ? (i < used ? 'sp' : '') : (i < used ? 'u' : (i < used + res ? 'r' : ''));
    });
    leftE.textContent = String(Math.max(0, B - used));
    bat.setAttribute('aria-label', t('op.rv.cost', { n: used }) + ' / ' + B);
    leftE.classList.toggle('bad', !play && Q.free < 0);
  }
  function updGo(){
    const j = Q.j, can = !!(j && j.ok), red = Q.free < 0;
    goB.classList.toggle('no', !can && !red);
    goB.classList.toggle('lk', red);
    goB.setAttribute('aria-disabled', can ? 'false' : 'true');
    const pulse = can && Q.nCol >= 3 && !Q.drag && Q.phase === 'draw' && !ui.calm;
    goB.classList.toggle('pulse', pulse);
    undoB.classList.toggle('hot', red);
    undoB.setAttribute('aria-disabled', Q.route.length > 1 ? 'false' : 'true');
    undoB.classList.toggle('no', Q.route.length <= 1);
  }

  /* ───── 크기 ───── */
  function fit(){
    if(live !== Q) return;
    const s = H.size(L);
    Q.wide = s.wide;
    R.classList.toggle('wide', Q.wide);
    const mr = mapw.getBoundingClientRect();
    if(mr.width < 10 || mr.height < 10) return;
    const c = clamp(Math.floor(Math.min(mr.width / W, mr.height / HH)), 26, 56);
    Q.cell = c;
    const mw = c * W, mh = c * HH;
    map.style.width = mw + 'px'; map.style.height = mh + 'px';
    map.style.left = Math.round((mr.width - mw) / 2) + 'px'; map.style.top = Math.max(0, Math.round((mr.height - mh) / 2)) + 'px';
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    cv.width = Math.round(mw * dpr); cv.height = Math.round(mh * dpr);
    cv.style.width = mw + 'px'; cv.style.height = mh + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    R.style.setProperty('--rv-c', c + 'px');
    if(Q.board){ fitBat(); renderBat(); }
    if(Q.fx) Q.fx.resize();
    Q.dirty = true;
  }

  /* ───── 슬롯·다음 판 ───── */
  function pickSlot(k){
    if(Q.phase !== 'draw') return;
    const s = Q.v.slots[k]; if(!s || !s.open) return;
    if(Q.k === k) { H.wiggle(slotB[k]); return; }
    let b = null; try{ b = ops.boardFor(id, k); }catch(_){}
    if(!b){ return; }
    H.sfx('opHPop');
    setBoard(b, k);
  }
  function refreshView(){ try{ Q.v = ops.view(id) || Q.v; }catch(_){} }
  function startSlot(k){
    refreshView();
    let b = null;
    if(k >= 3){
      let p = null; try{ p = ops.practice(id, Q.pn); }catch(_){}
      b = p && p.board; k = 3;
    } else { try{ b = ops.boardFor(id, k); }catch(_){} }
    if(!b){ b = Q.v.board; }
    setBoard(b, k);
  }
  function toNext(){
    refreshView();
    if(Q.k >= 3){ Q.pn++; startSlot(3); return; }
    const c = Q.v.cur;
    if(c >= 3){ Q.pn = Q.k >= 3 ? Q.pn + 1 : 0; startSlot(3); }
    else startSlot(c);
  }

  /* ───── 첫 10초: 손가락 유령 ───── */
  Q.firstRun = false;
  try{
    const cd = ops.card(id);
    Q.firstRun = !!(cd && cd.isNew) && !(root.localStorage && root.localStorage.getItem('szf_rv_tut') === '1');
  }catch(_){}
  tip.textContent = t('op.rv.hint');
  function startGhost(){
    if(!Q.fg) return;
    if(!Q.firstRun || Q.phase !== 'draw' || Q.k !== 0 && Q.k !== 3){ Q.fg.stop(); Q.ghost = -1; return; }
    /* 설계서 C2: 패드에서 가장 가까운 표본 → 다음 → 세 번째, 세 번째에서 집을 가리킨다. 가까운 순서(autoRoute)가 세 표본을 다 줍지 못하면 최적 길로 */
    const walkOf = w => { const seen = {}; let last = 0, cnt = 0; w.forEach((c, i) => { const si = sampleAt(c); if(si >= 0 && !seen[si]){ seen[si] = 1; cnt++; last = i; } }); return { last: last, cnt: cnt }; };
    let wk = [], info = { last: 0, cnt: 0 };
    try{ wk = Z.autoRoute(Q.board) || []; info = walkOf(wk); }catch(_){ wk = []; }
    if(info.cnt < 3){ const sv = solveOf(); wk = sv.walk || []; info = walkOf(wk); }
    Q.ghostPts = wk.slice(0, info.last + 1);
    Q.ghostHomeFrom = wk.slice(info.last);
    /* 표본 → 표본 한 구간이 약 1.5초가 되게 한 칸의 시간을 잡는다 */
    const segs = Math.max(1, info.cnt), cellMs = Math.max(110, Math.min(260, Math.round(1500 * segs / Math.max(1, Q.ghostPts.length - 1))));
    Q.fg.drag(() => Q.ghostPts.map(c => ctr(c)), { seg: cellMs, delay: 700, gap: 200,
      onStart(){ Q.ghost = 0; Q.ghostHome = 0; Q.dirty = true; },
      onMove(q, ii){ Q.ghost = ii; Q.dirty = true; if(Q.ghostPts && ii === Q.ghostPts.length - 1){ Q.ghostHome = performance.now() + 1500; } } });
  }
  function stopGhost(){
    if(Q.fg) Q.fg.stop();
    Q.ghost = -1; Q.ghostHome = 0;
    if(Q.firstRun){
      Q.firstRun = false; tip.hidden = true;
      try{ root.localStorage && root.localStorage.setItem('szf_rv_tut', '1'); }catch(_){}
    }
  }

  /* ───── 입력: 지도 위 긋기 ───── */
  const local = e => { const r = map.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function pulseTail(){ Q.tailFl = .35; Q.dirty = true; }
  map.addEventListener('pointerdown', e => {
    if(e.pointerType === 'mouse' && e.button !== 0) return;
    if(Q.phase === 'play'){ speedUp(); return; }
    if(Q.phase !== 'draw') return;
    if(Q.drag) return;                                   // 첫 손가락이 긋는 동안 둘째 손가락은 무시
    stopGhost();
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    const p = local(e), tc = ctr(Q.route[Q.route.length - 1]);
    if(Math.hypot(p.x - tc.x, p.y - tc.y) > 1.5 * Q.cell){ pulseTail(); return; }
    Q.drag = { id: e.pointerId };
    try{ map.setPointerCapture(e.pointerId); }catch(_){}
    e.preventDefault();
    dragStep(p);
    updGo();
  });
  map.addEventListener('pointermove', e => {
    if(!Q.drag || Q.drag.id !== e.pointerId || Q.phase !== 'draw') return;
    const ev = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    if(ev.length > 1) ev.forEach(c => dragStep(local(c))); else dragStep(local(e));
  });
  const endDrag = e => {
    if(!Q.drag || (e && Q.drag.id !== e.pointerId)) return;
    Q.drag = null;
    try{ map.releasePointerCapture(e.pointerId); }catch(_){}
    Q.settle = .12;
    updGo(); Q.dirty = true;
  };
  map.addEventListener('pointerup', endDrag);
  map.addEventListener('pointercancel', endDrag);
  map.addEventListener('lostpointercapture', e => { if(Q.drag && Q.drag.id === e.pointerId){ Q.drag = null; updGo(); } });
  map.addEventListener('contextmenu', e => e.preventDefault());

  function dragStep(p){
    for(let guard = 0; guard < 12; guard++){
      const route = Q.route, tail = route[route.length - 1], tc = ctr(tail);
      const dx = p.x - tc.x, dy = p.y - tc.y, ax = Math.abs(dx), ay = Math.abs(dy);
      let nx = tail % W, ny = (tail / W) | 0, dom;
      if(ax >= ay){ nx += dx > 0 ? 1 : -1; dom = ax; } else { ny += dy > 0 ? 1 : -1; dom = ay; }
      if(nx < 0 || nx >= W || ny < 0 || ny >= HH) return;
      const n = ny * W + nx;
      const back = route.length >= 2 && n === route[route.length - 2];
      if(dom < (back ? .85 : .5) * Q.cell) return;
      if(!stepTo(n)) return;
    }
  }
  /* 한 칸 넣기·지우기·되돌아 나오기를 규칙에 묻는다. 꼬리가 바뀌면 true */
  function stepTo(n){
    const r = Z.extend(Q.board, Q.route, n);
    if(r.status === 'add' || r.status === 'turn'){
      Q.route = r.route; Q.tailFl = .1;
      H.sfx('opHSweep'); H.hap(4);
      recompute(); return true;
    }
    if(r.status === 'erase'){
      Q.ghosts.push({ cell: Q.route[Q.route.length - 1], t: 0 });
      Q.route = r.route; H.sfx('opHWipe'); recompute(); return true;
    }
    const now = performance.now();
    if(!Q.bump[n] || now - Q.bump[n] > 250){
      Q.bump[n] = now;
      if(r.status === 'blocked'){ Q.flash = { cell: n, t: 0 }; Q.wig = .3; H.sfx('opHThud'); H.hap(10); }
      else if(r.status === 'over'){ H.wiggle(bat); H.sfx('opHFail'); H.hap(8); Q.flashBat = 1; }
      Q.dirty = true;
    }
    return false;
  }
  function collect(i, nBefore){
    const s = Q.board.s[i], c = ctr(s.c);
    Q.popT[i] = 0;
    Q.fx.burst(c.x, c.y, 'crys', 8, { v0: 40, v1: 130, up: 20 });
    Q.fx.ring(c.x, c.y, KIND_COL[s.kind], Q.cell * .8);
    H.pick(nBefore); H.hap(10);
    H.pop(smpI[i], 1.5);
  }
  function undoOne(){
    if(Q.phase !== 'draw') return false;
    if(Q.route.length <= 1) return false;
    Q.ghosts.push({ cell: Q.route[Q.route.length - 1], t: 0 });
    Q.route = Q.route.slice(0, -1);
    H.sfx('opHWipe'); recompute();
    return true;
  }
  /* ↶ : 한 번 = 한 칸, 0.4초 넘게 누르면 0.12초마다 한 칸씩 */
  undoB.addEventListener('pointerdown', e => {
    if(e.button > 0) return;
    Q.holdRan = false; clearTimeout(Q.holdT); clearInterval(Q.holdIv);
    Q.holdT = setTimeout(() => {
      if(live !== Q) return;
      Q.holdIv = setInterval(() => {
        if(live !== Q || Q.phase !== 'draw' || Q.route.length <= 1){ clearInterval(Q.holdIv); return; }
        Q.holdRan = true; undoOne();
      }, 120);
    }, 400);
  });
  const stopHold = () => { clearTimeout(Q.holdT); clearInterval(Q.holdIv); };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => undoB.addEventListener(n, stopHold));
  undoB.addEventListener('click', () => {
    if(Q.holdRan){ Q.holdRan = false; return; }
    if(Q.phase !== 'draw') return;
    if(!undoOne()){ H.wiggle(undoB); }
  });
  bind(hintB, () => {
    if(Q.phase !== 'draw') return;
    Q.hintOn = !Q.hintOn; hintB.setAttribute('aria-pressed', Q.hintOn ? 'true' : 'false'); hintB.classList.toggle('on', Q.hintOn);
    H.sfx('opHPop'); Q.dirty = true;
  });
  bind(autoB, () => { if(Q.phase === 'draw') runGo(true); });
  bind(goB, () => {
    if(Q.phase !== 'draw') return;
    if(Q.free < 0){ H.wiggle(undoB); H.sfx('opHFail'); toast(t('op.rv.low')); return; }
    if(!Q.j || !Q.j.ok){ H.wiggle(bat); H.sfx('opHFail'); toast(t('op.rv.need')); return; }
    runGo(false);
  });
  bind(againB, () => { if(Q.phase === 'result') startSlot(Q.k); });
  bind(nextB, () => { if(Q.phase === 'result') toNext(); });
  bind(xb2, () => L.close());
  const toast = text => { try{ ui.toast({ icon: 'lock', text }); }catch(_){} };

  /* 키보드(PC) — 방향키·WASD 로 꼬리에서 한 칸, Backspace 지우기, Enter ▶, Z 자동(A 는 왼쪽 이동), H 순서 */
  const onKey = e => {
    Q.kbd = true;
    if(live !== Q || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key, tg = e.target, inBtn = tg && tg.tagName === 'BUTTON';
    if(Q.phase === 'play'){ if(k === 'Enter' || k === ' '){ e.preventDefault(); speedUp(); } return; }
    if(Q.phase === 'result'){ if(k === 'Enter' && !inBtn){ e.preventDefault(); toNext(); } return; }
    if(Q.phase !== 'draw') return;
    /* 설계서는 WASD 와 A=자동을 둘 다 말했다 — A 가 겹치니 자동은 Z 로 뒀다 */
    const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0] };
    if(dirs[k]){
      e.preventDefault(); stopGhost();
      const tail = Q.route[Q.route.length - 1], nx = (tail % W) + dirs[k][0], ny = ((tail / W) | 0) + dirs[k][1];
      if(nx < 0 || nx >= W || ny < 0 || ny >= HH) return;
      stepTo(ny * W + nx); updGo(); return;
    }
    if(k === 'Backspace'){ e.preventDefault(); stopGhost(); if(!undoOne()) H.wiggle(undoB); return; }
    if(k === 'Enter' && !inBtn){ e.preventDefault(); goB.click(); return; }
    if(k === 'h' || k === 'H'){ e.preventDefault(); hintB.click(); return; }
    if(k === 'z' || k === 'Z'){ e.preventDefault(); autoB.click(); }
  };
  D.addEventListener('keydown', onKey);

  /* ───── ▶ 와 자동: 저장에 먼저 적고 재생은 그 뒤 ───── */
  function runGo(auto){
    if(Q.phase !== 'draw') return;
    stopGhost();
    const b = Q.board;
    let res = null, pay = null, same = false, rewarded = false;
    if(Q.k >= 3){
      /* 연습 — 저장·보상 없음 */
      const route = auto ? Z.autoRoute(b) : Q.route;
      const j = Z.judge(b, route, { auto: !!auto });
      if(!j.ok){ toast(t('op.rv.w.' + (j.why === 'over' ? 'over' : (j.why === 'none' ? 'none' : 'bad')))); return; }
      res = { walk: j.walk, cost: j.cost, got: j.got, stars: j.stars, B: b.B, opt: b.opt };
      pay = { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 }; same = true;
    } else {
      let r = null;
      try{ r = ops.go(id, { d: Q.v.day, k: Q.k, route: auto ? undefined : Q.route, auto: !!auto }); }catch(e){ console.error(e); }
      if(!r || !r.ok){
        const why = r && r.why;
        toast(t('op.rv.w.' + (why === 'stale' || why === 'locked' || why === 'over' || why === 'none' ? why : (why === 'day' ? 'stale' : 'bad'))));
        H.sfx('opHFail');
        if(why === 'stale' || why === 'day'){ refreshView(); startSlot(Q.v.cur); }
        return;
      }
      res = r.res; pay = r.pay; same = !!r.same;
      rewarded = !!(pay.aly || pay.prp || pay.dat || pay.water || pay.food || pay.kit);
      refreshView();
      try{ root.sessionStorage && root.sessionStorage.setItem('szf_rv_last', JSON.stringify({ id, day: Q.v.day, k: Q.k, pay, stars: res.stars })); }catch(_){}
      try{ if(typeof o.onDone === 'function') o.onDone({ play: 'rover', rewarded, stars: res.stars, grade: res.stars, got: { aly: pay.aly | 0, prp: pay.prp | 0, dat: pay.dat | 0, kit: pay.kit | 0, water: pay.water | 0, food: pay.food | 0 } }); }catch(e){ console.error(e); }
    }
    Q.res = res; Q.pay = pay; Q.same = same; Q.auto = !!auto;
    if(auto){ Q.route = Z.autoRoute(b); }
    beginPlay(res);
  }

  /* ───── 재생 ───── */
  function beginPlay(res){
    Q.phase = 'play';
    Q.drag = null; stopHold();
    R.classList.add('playing');
    const walk = res.walk, n = walk.length - 1;
    Q.pb = { walk, n, i: 0, t: 0, step: clamp(6 / Math.max(1, n), .15, .25), speed: 1, ph: 'intro', it: 0, pickT: 0, pickI: -1, picked: {}, nPick: 0, spent: 0,
      sq: 0, facing: 1, vert: 0, rot: 0, pause: 0, got: res.got.slice(), tap: 0, lamp: 0, armed: false, endT: 0, arrived: false };
    Q.trail = [];
    sx('rvMotor'); H.hap(12);
    renderBat(); updGo(); goB.classList.remove('pulse');
    Q.dirty = true; kick();
  }
  function speedUp(){
    const pb = Q.pb; if(!pb || Q.phase !== 'play') return;
    if(pb.tap === 0){ pb.tap = 1; pb.speed = 2.5; }
    else if(pb.tap === 1){ pb.tap = 2; skipEnd(); }
  }
  function skipEnd(){
    const pb = Q.pb; if(!pb) return;
    pb.i = pb.n; pb.t = 0; pb.spent = Q.res.cost; pb.ph = 'home';
    Q.board.s.forEach((s, i) => { if(pb.got.indexOf(i) >= 0) pb.picked[i] = 1; });
    pb.nPick = pb.got.length;
    renderBat();
    arrive(true);
  }
  function landOn(){
    const pb = Q.pb, c = pb.walk[pb.i], pc = pb.walk[pb.i - 1];
    pb.spent += costOf(c);
    const rough = Q.board.t[c] === 1;
    pb.sq = 1; pb.rough = rough ? 1 : 0;
    const p = ctr(c);
    Q.trail.push({ x: p.x, y: p.y, t: 0 });
    Q.fx.burst(p.x, p.y + Q.cell * .22, 'dust', rough ? 5 : 2, { v0: 12, v1: rough ? 50 : 34, dir: -1.57, spread: 1.6, life: .8 });
    if(rough){ sx('rvTick'); H.hap(6); } else sx('rvHop');
    renderBat();
    const si = sampleAt(c);
    if(si >= 0 && !pb.picked[si] && pb.got.indexOf(si) >= 0){
      pb.picked[si] = 1; pb.pickI = si; pb.ph = 'pick'; pb.pickT = 0; pb.armed = false;
    }
    if(pb.i >= pb.n && pb.ph !== 'pick'){ pb.ph = 'home'; arrive(false); }
  }
  function updatePlay(dt){
    const pb = Q.pb; if(!pb || Q.phase !== 'play') return;
    if(pb.freeze > 0){ pb.freeze -= dt; return; }
    pb.sq = Math.max(0, pb.sq - dt / .09);
    pb.lamp = Math.min(1, pb.lamp + dt * 4);
    const d = dt * pb.speed;
    if(pb.ph === 'intro'){
      pb.it += d; if(pb.it >= .35){ pb.ph = 'move'; pb.t = 0; }
      return;
    }
    if(pb.ph === 'pick'){
      if(!pb.armed){ pb.armed = true; sx('rvArm'); flySample(pb.pickI); }
      pb.pickT += d;
      if(pb.pickT >= .28){
        pb.ph = pb.i >= pb.n ? 'home' : 'move';
        if(pb.ph === 'home') arrive(false);
      }
      return;
    }
    if(pb.ph === 'move'){
      pb.t += d / pb.step;
      while(pb.t >= 1 && pb.ph === 'move'){
        pb.t -= 1; pb.i++;
        const a = pb.walk[pb.i - 1], b = pb.walk[pb.i];
        const dx = (b % W) - (a % W), dy = ((b / W) | 0) - ((a / W) | 0);
        if(dx) { pb.facing = dx > 0 ? 1 : -1; pb.vert = 0; } else pb.vert = dy > 0 ? 1 : -1;
        landOn();
        if(pb.ph === 'pick') { pb.t = 0; break; }
      }
      if(pb.ph === 'move' && pb.i < pb.n){
        const a = pb.walk[pb.i], b = pb.walk[pb.i + 1];
        const dx = (b % W) - (a % W), dy = ((b / W) | 0) - ((a / W) | 0);
        if(dx) { pb.facing = dx > 0 ? 1 : -1; pb.vert = 0; } else pb.vert = dy > 0 ? 1 : -1;
      }
    }
  }
  /* 표본이 호를 그리며 전지 줄 위의 표본 칸으로 날아간다 */
  function flySample(i){
    const s = Q.board.s[i], c = ctr(s.c);
    Q.fx.burst(c.x, c.y, 'crys', 8, { v0: 40, v1: 140, up: 30 });
    H.pick(Q.pb.nPick); Q.pb.nPick++;
    Q.popT[i] = 0;
    const k = art() && art().CELLS && art().CELLS[KIND_CELL[s.kind]];
    const f = el('i', 'rv-fly'); f.dataset.kind = s.kind; f.innerHTML = atlasIcon(KIND_CELL[s.kind]);
    const mr = map.getBoundingClientRect(), wr = wrap.getBoundingClientRect(), tr = smpI[i].getBoundingClientRect();
    const sx0 = mr.left - wr.left + c.x, sy0 = mr.top - wr.top + c.y, ex = tr.left - wr.left + tr.width / 2, ey = tr.top - wr.top + tr.height / 2;
    f.style.left = sx0 + 'px'; f.style.top = sy0 + 'px';
    wrap.append(f);
    const done = () => { f.remove(); smpI[i].classList.add('on'); H.pop(smpI[i], 1.5); };
    if(f.animate && !ui.calm){
      const a = f.animate([{ transform: 'translate(-50%,-50%) scale(1)', offset: 0 }, { transform: 'translate(calc(-50% + ' + ((ex - sx0) * .5) + 'px),calc(-50% + ' + (Math.min(ey - sy0, 0) * .5 - 30) + 'px)) scale(1.25)', offset: .5 },
        { transform: 'translate(calc(-50% + ' + (ex - sx0) + 'px),calc(-50% + ' + (ey - sy0) + 'px)) scale(.7)', offset: 1 }], { duration: 460 / Math.max(1, Q.pb.speed), easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
      a.onfinish = done;
      setTimeout(() => { if(f.parentNode) done(); }, 900);
    } else done();
  }
  function arrive(skipped){
    const pb = Q.pb; if(!pb || pb.arrived) return;
    pb.arrived = true; pb.endT = 0;
    const c = ctr(pb.walk[pb.n]);
    const res = Q.res, B = Q.board.B;
    H.hap(16);
    /* 집 도착 — 차체 팝 + 남은 전지 칸이 하나씩 반짝 */
    pb.homePop = 1;
    if(res.stars >= 3 && !skipped && !ui.calm) pb.freeze = .14;
    const rest = Math.max(0, B - res.cost);
    const cells = Q.cellI.slice(res.cost, res.cost + rest);
    cells.forEach((cc, n) => {
      const delay = skipped ? 0 : n * 45;
      T(() => { cc.classList.add('snap'); if(n < 6 && !skipped) H.sfx('opHSnap'); }, delay);
    });
    const base = skipped ? 120 : Math.min(900, cells.length * 45 + 250);
    T(() => showResult(), base);
    /* 반짝이 끝나면 전지 줄은 쓴 칸만 어둡다 */
    Q.fx.burst(c.x, c.y, 'spark', 8, { v0: 30, v1: 110, up: 40 });
  }
  function showResult(){
    if(Q.phase !== 'play') return;
    const res = Q.res, pay = Q.pay || {}, st = res.stars | 0;
    Q.phase = 'result';
    R.classList.remove('playing'); R.classList.add('res');
    try{ root.sessionStorage && root.sessionStorage.removeItem('szf_rv_last'); }catch(_){}
    ban.hidden = false; ban.innerHTML = '';
    const sr = el('div', 'rv-stars');
    for(let i = 0; i < 3; i++) sr.append(el('i', 'rv-st', SVG_STAR));
    const nm = el('div', 'rv-bnm'); nm.textContent = st >= 3 ? t('op.rv.perfect') : (Q.auto ? t('op.rv.auto') : t('op.rv.arrive'));
    const chips = el('div', 'rv-chips');
    ['aly', 'prp', 'dat', 'water', 'food', 'kit'].forEach(k => {
      if(!(pay[k] > 0)) return;
      const c = el('span', 'rv-chip ' + k, ic(k, 18) + '<b class="szf-num">+' + pay[k] + '</b>'); chips.append(c);
    });
    ban.append(sr, nm);
    if(chips.children.length) ban.append(chips);
    if(Q.k >= 3) ban.append(el('div', 'rv-bsub', t('op.rv.prac').replace(/&/g, '&amp;').replace(/</g, '&lt;')));
    else if(Q.v.cur >= 3){ const u = el('div', 'rv-bsub'); u.textContent = t('op.rv.until', { n: Q.v.hours }); ban.append(u); }
    if(ban.animate && !ui.calm) ban.animate([{ transform: 'translateY(-16px) scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.3,1.3,.5,1)' });
    nextB.querySelector('.lb').textContent = t('op.rv.next');
    /* 별이 하나씩 켜진다 — ★3 은 140ms 얼음 정지 + 고리 + 오름 소리 */
    const stE = [].slice.call(sr.children);
    stE.forEach((s, i) => {
      if(i < st){
        T(() => {
          s.classList.add('on'); H.pop(s, 1.5); H.pick(i * 2 + 1); H.hap(10);
          const q = s.getBoundingClientRect(), mr = map.getBoundingClientRect();
          Q.fx.burst(q.left - mr.left + q.width / 2, q.top - mr.top + q.height / 2, 'glint', 5, { v0: 20, v1: 80 });
          if(i === 2){ const c = ctr(BASE); Q.fx.ring(c.x, c.y, '#ffe9a0', Q.cell * 2.4); T(() => H.sfx('opHDing'), 40); }
        }, 160 + i * 200);
      }
    });
    if(st === 0 || st === 1) T(() => H.sfx(st ? 'opHPop' : 'opHSnap'), 120);
    /* 보상 칩 — 위로 떠오르며 coin 입자 */
    [].forEach.call(chips.children, (c, i) => {
      c.style.opacity = '0';
      T(() => {
        c.style.opacity = '';
        if(c.animate && !ui.calm) c.animate([{ transform: 'translateY(26px) scale(.8)', opacity: 0 }, { transform: 'translateY(0) scale(1.12)', opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'ease-out' });
        const q = c.getBoundingClientRect(), mr = map.getBoundingClientRect();
        Q.fx.burst(q.left - mr.left + q.width / 2, q.top - mr.top + q.height / 2, 'coin', 6, { v0: 30, v1: 100, up: 70, dir: -1.57, spread: 1 });
        H.sfxOp('opDone');
      }, 200 + st * 200 + i * 150);
    });
    chrome(); updGo(); Q.dirty = true;
  }

  /* ───── 그리기 ───── */
  function hash(n){ n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; }
  function terrain(){
    const c = Q.cell, b = Q.board;
    for(let i = 0; i < W * HH; i++){
      const x = (i % W) * c, y = ((i / W) | 0) * c, k = b.t[i];
      g.fillStyle = k === 1 ? pal.r : pal.g;
      g.fillRect(x, y, c + .5, c + .5);
      const hv = hash(i * 7 + 13);
      if(((i % W) + ((i / W) | 0)) & 1){ g.fillStyle = 'rgba(0,0,0,.045)'; g.fillRect(x, y, c + .5, c + .5); }
      /* 자갈 — 칸 번호로 모양이 고정된다 */
      const np = k === 1 ? 7 : 3;
      g.fillStyle = k === 1 ? 'rgba(60,40,24,.28)' : 'rgba(0,0,0,.13)';
      for(let p = 0; p < np; p++){
        const hx = hash(i * 31 + p * 17 + 3), hy = hash(i * 47 + p * 29 + 9);
        g.beginPath(); g.arc(x + (.12 + hx * .76) * c, y + (.14 + hy * .72) * c, c * (.025 + hash(i + p * 5) * .035), 0, 6.283); g.fill();
      }
      if(k === 1){
        g.fillStyle = 'rgba(255,255,255,.1)';
        for(let p = 0; p < 3; p++){ const hx = hash(i * 13 + p * 7 + 1), hy = hash(i * 19 + p * 3 + 5); g.beginPath(); g.arc(x + (.15 + hx * .7) * c, y + (.15 + hy * .7) * c, c * .035, 0, 6.283); g.fill(); }
      }
      g.strokeStyle = 'rgba(0,0,0,.1)'; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, c - 1, c - 1);
      if(k === 2){                                       /* 구덩이 */
        const rg = g.createRadialGradient(x + c * .5, y + c * .55, c * .05, x + c * .5, y + c * .55, c * .5);
        rg.addColorStop(0, 'rgba(8,6,16,.95)'); rg.addColorStop(.7, 'rgba(12,10,22,.8)'); rg.addColorStop(1, 'rgba(12,10,22,.15)');
        g.fillStyle = rg; g.beginPath(); g.ellipse(x + c * .5, y + c * .56, c * .46, c * .36, 0, 0, 6.283); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x + c * .5, y + c * .56, c * .44, c * .34, 0, .15, 3); g.stroke();
      }
    }
  }
  function ridges(){
    const c = Q.cell, b = Q.board;
    for(let i = 0; i < W * HH; i++){
      if(b.t[i] !== 3) continue;
      const p = ctr(i), flip = hash(i * 3 + 1) > .5;
      g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(p.x, p.y + c * .3, c * .42, c * .14, 0, 0, 6.283); g.fill();
      if(!blitTint(g, 'rock', p.x, p.y - c * .04, c * 1.12, shade(pal.r, .66), { flip })){
        g.fillStyle = '#7d7f92'; g.beginPath(); g.moveTo(p.x - c * .4, p.y + c * .3); g.lineTo(p.x - c * .25, p.y - c * .2); g.lineTo(p.x, p.y - c * .38); g.lineTo(p.x + c * .3, p.y - c * .1); g.lineTo(p.x + c * .42, p.y + c * .3); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(p.x - c * .25, p.y - c * .2); g.lineTo(p.x, p.y - c * .38); g.lineTo(p.x + c * .05, p.y + c * .1); g.closePath(); g.fill();
      }
    }
  }
  function costNums(){
    const c = Q.cell, b = Q.board;
    g.font = '800 ' + Math.round(c * .3) + 'px monospace';
    g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    for(let i = 0; i < W * HH; i++){
      if(b.t[i] !== 1) continue;
      const x = (i % W) * c + c - c * .1, y = ((i / W) | 0) * c + c - c * .12;
      g.lineWidth = Math.max(2, c * .08); g.strokeStyle = 'rgba(30,18,10,.85)'; g.strokeText('2', x, y);
      g.fillStyle = '#fff3d6'; g.fillText('2', x, y);
    }
  }
  function vignette(){
    const c = Q.cell, w = c * W, h = c * HH;
    const rg = g.createRadialGradient(w / 2, h * .55, Math.min(w, h) * .3, w / 2, h * .55, Math.max(w, h) * .78);
    rg.addColorStop(0, 'rgba(8,12,32,0)'); rg.addColorStop(1, 'rgba(8,12,32,.34)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  }
  function darkness(now){
    if(Q.board.bright) return;
    /* 머리등 원뿔 — 꼬리 주변만 밝다. 숫자·표본은 이 뒤에 그려서 늘 읽힌다 */
    const c = Q.cell, tail = Q.phase === 'play' && Q.pb ? roverPos().c : ctr(Q.route[Q.route.length - 1]);
    const rg = g.createRadialGradient(tail.x, tail.y, c * .8, tail.x, tail.y, c * 4.4);
    rg.addColorStop(0, 'rgba(3,5,16,0)'); rg.addColorStop(1, 'rgba(3,5,16,.56)');
    g.fillStyle = rg; g.fillRect(0, 0, c * W, c * HH);
  }
  function pad(now){
    const c = Q.cell, p = ctr(BASE), ph = ui.calm ? 0 : (now / 1000) % 1.6 / 1.6;
    if(!blit(g, 'bcn', p.x, p.y + c * .02, c * 1.15)){
      g.fillStyle = '#2a3250'; g.beginPath(); g.ellipse(p.x, p.y, c * .46, c * .38, 0, 0, 6.283); g.fill();
      g.strokeStyle = '#e8f0ff'; g.lineWidth = 2; g.stroke();
    }
    /* 쉐브론 + 맥박 링 */
    g.save(); g.translate(p.x, p.y); g.strokeStyle = 'rgba(124,231,255,.95)'; g.lineWidth = Math.max(2, c * .07); g.lineCap = 'round'; g.lineJoin = 'round';
    for(let i = 0; i < 2; i++){ const yy = -c * .06 - i * c * .13; g.globalAlpha = i ? .55 : .95; g.beginPath(); g.moveTo(-c * .15, yy + c * .08); g.lineTo(0, yy - c * .04); g.lineTo(c * .15, yy + c * .08); g.stroke(); }
    g.restore(); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(124,231,255,' + (.7 * (1 - ph)).toFixed(3) + ')'; g.lineWidth = 2.5;
    g.beginPath(); g.ellipse(p.x, p.y, c * (.34 + ph * .5), c * (.26 + ph * .4), 0, 0, 6.283); g.stroke();
  }
  function samples(now){
    const c = Q.cell, b = Q.board, sv = Q.hintOn ? solveOf() : null;
    b.s.forEach((s, i) => {
      const p = ctr(s.c), col = KIND_COL[s.kind];
      const pb = Q.pb && (Q.phase === 'play' || Q.phase === 'result') ? Q.pb : null, got = pb ? !!pb.picked[i] : !!Q.col[i];
      if(pb && pb.picked[i]) return;                     /* 줍힌 것은 날아가 버렸다 */
      const bob = ui.calm ? 0 : Math.sin(now / 380 + i * 2) * c * .035;
      let sc = 1;
      if(Q.popT[i] < 1){ const q = Q.popT[i]; sc = 1 + .28 * Math.sin(q * 3.14159) * (1 - q * .4); }
      /* 바닥 빛 */
      const rg = g.createRadialGradient(p.x, p.y + c * .1, 0, p.x, p.y + c * .1, c * .62);
      rg.addColorStop(0, col + (got ? '66' : 'aa')); rg.addColorStop(1, col + '00');
      g.fillStyle = rg; g.beginPath(); g.arc(p.x, p.y + c * .1, c * .62, 0, 6.283); g.fill();
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(p.x, p.y + c * .3, c * .26, c * .08, 0, 0, 6.283); g.fill();
      const nm = KIND_CELL[s.kind];
      if(!blit(g, nm, p.x, p.y + bob - c * .02, c * .95 * sc, { alpha: got ? .62 : 1 })){
        g.save(); g.translate(p.x, p.y + bob); g.scale(sc, sc); g.globalAlpha = got ? .62 : 1;
        g.fillStyle = col; g.strokeStyle = 'rgba(10,14,30,.85)'; g.lineWidth = 2;
        g.beginPath();
        if(s.kind === 'rock'){ g.moveTo(-c * .3, c * .18); g.lineTo(-c * .18, -c * .22); g.lineTo(c * .08, -c * .3); g.lineTo(c * .3, c * .02); g.lineTo(c * .2, c * .22); }
        else if(s.kind === 'ice'){ for(let k = 0; k < 6; k++){ const a = k * 1.0472 - .5236; g.lineTo(Math.cos(a) * c * .3, Math.sin(a) * c * .3); } }
        else { g.rect(-c * .26, -c * .2, c * .52, c * .4); }
        g.closePath(); g.fill(); g.stroke(); g.restore();
      }
      if(got){                                           /* 줍힌 표시 — 고리 + 체크 */
        g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.arc(p.x, p.y, c * .4, 0, 6.283); g.stroke();
        g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x - c * .12, p.y + c * .02); g.lineTo(p.x - c * .02, p.y + c * .12); g.lineTo(p.x + c * .16, p.y - c * .1); g.stroke();
      }
      if(sv){                                            /* 💡 순서 번호 */
        const n = sv.bestOrder.indexOf(i) + 1;
        const bx = p.x + c * .3, by = p.y - c * .32, rr = c * .22;
        g.fillStyle = '#ffd86b'; g.strokeStyle = 'rgba(30,20,0,.85)'; g.lineWidth = 2; g.beginPath(); g.arc(bx, by, rr, 0, 6.283); g.fill(); g.stroke();
        g.fillStyle = '#2a1c00'; g.font = '900 ' + Math.round(rr * 1.35) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), bx, by + 1);
      }
    });
  }
  function pathLine(cells, col, a, w){
    if(cells.length < 1) return;
    g.beginPath();
    cells.forEach((cc, i) => { const p = ctr(cc); if(i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
    g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); g.globalAlpha = 1;
  }
  function route(now){
    const c = Q.cell, col = Q.color || COL_OK;
    const r = Q.phase === 'play' && Q.pb ? Q.pb.walk : Q.route;
    if(r.length < 1) return;
    const k = Q.settle > 0 ? 1 - (Q.settle / .12) * .25 : 1;
    const play = Q.phase === 'play' && Q.pb;
    const upto = play ? Q.pb.i : r.length - 1;
    /* 집으로 가는 점선(미리보기) */
    if(!play && Q.phase === 'draw'){
      let hm = null; try{ hm = Z.home(Q.board, Q.route); }catch(_){}
      if(hm && hm.length){
        g.save(); g.setLineDash([c * .1, c * .16]); g.lineDashOffset = ui.calm ? 0 : -now / 90;
        const tail = Q.route[Q.route.length - 1];
        pathLine([tail].concat(hm), col, .7, c * .13);
        g.restore();
      }
    }
    const dim = play ? .38 : (Q.phase === 'result' ? .5 : 1);
    pathLine(r, 'rgba(6,10,26,1)', .42 * dim, c * .4 * k);
    pathLine(r, col, .3 * dim, c * .5 * k);
    pathLine(r, col, .95 * dim, c * .26 * k);
    pathLine(r, '#ffffff', .5 * dim, c * .08);
    if(play) pathLine(r.slice(0, upto + 1), col, .95, c * .3);
    /* 진행 방향 쉐브론 */
    g.fillStyle = 'rgba(255,255,255,.72)';
    for(let i = 1; i < r.length; i++){
      if(play && i > upto) break;
      const a = ctr(r[i - 1]), b = ctr(r[i]), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ang = Math.atan2(b.y - a.y, b.x - a.x);
      g.save(); g.translate(mx, my); g.rotate(ang); g.globalAlpha = .65 * dim;
      g.beginPath(); g.moveTo(c * .08, 0); g.lineTo(-c * .06, -c * .08); g.lineTo(-c * .06, c * .08); g.closePath(); g.fill(); g.restore();
    }
    g.globalAlpha = 1;
  }
  function ghostLine(now){
    if(Q.ghost < 0 || !Q.ghostPts || Q.phase !== 'draw') return;
    const c = Q.cell, pts = Q.ghostPts.slice(0, Q.ghost + 1);
    if(pts.length > 1){ g.save(); g.setLineDash([c * .12, c * .12]); pathLine(pts, '#ffffff', .6, c * .12); g.restore(); }
    if(Q.ghostHome > now && Q.ghostHomeFrom && Q.ghostHomeFrom.length > 1){
      const fl = (Math.floor(now / 160) & 1) ? .85 : .35;
      g.save(); g.setLineDash([c * .1, c * .14]); pathLine(Q.ghostHomeFrom, '#7ce7ff', fl, c * .1); g.restore();
    }
  }
  function tailMarker(now){
    if(Q.phase !== 'draw') return;
    const c = Q.cell, p = ctr(Q.route[Q.route.length - 1]), col = Q.color || COL_OK;
    const pulse = ui.calm ? 0 : Math.sin(now / 220) * .06;
    const wig = (Q.wig > 0 && !ui.calm) ? Math.sin(Q.wig * 60) * c * .07 : 0;
    const boost = 1 + (Q.tailFl > 0 ? Q.tailFl * 1.4 : 0);
    const rg = g.createRadialGradient(p.x + wig, p.y, 0, p.x + wig, p.y, c * .62 * boost);
    rg.addColorStop(0, col + 'cc'); rg.addColorStop(.55, col + '55'); rg.addColorStop(1, col + '00');
    g.fillStyle = rg; g.beginPath(); g.arc(p.x + wig, p.y, c * .62 * boost, 0, 6.283); g.fill();
    g.strokeStyle = col; g.lineWidth = Math.max(2, c * .07); g.beginPath(); g.arc(p.x + wig, p.y, c * (.5 + pulse), 0, 6.283); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x + wig, p.y, c * .12, 0, 6.283); g.fill();
  }
  function roverPos(){
    const pb = Q.pb, c = Q.cell;
    const a = ctr(pb.walk[Math.min(pb.i, pb.n)]);
    let x = a.x, y = a.y, hop = 0;
    if(pb.ph === 'move' && pb.i < pb.n){
      const b = ctr(pb.walk[pb.i + 1]), u = pb.t, e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      x = a.x + (b.x - a.x) * (.15 * u + .85 * e); y = a.y + (b.y - a.y) * (.15 * u + .85 * e);
      const hp = Q.v.hop || 6, H0 = hp * 1.8 * c / 44;
      const low = hp >= 15, high = hp <= 4;
      const shape = low ? 1 - Math.pow(Math.abs(2 * u - 1), 3.5) : 1 - Math.pow(2 * u - 1, 2);
      hop = H0 * shape * (high ? .8 : 1);
    }
    return { x, y, hop, c: { x, y } };
  }
  function rover(now){
    const pb = Q.pb, c = Q.cell; if(!pb) return;
    const rp = roverPos();
    const introK = pb.ph === 'intro' ? (pb.it / .35) : 1;
    let sc = pb.ph === 'intro' ? (introK < .7 ? introK / .7 * 1.15 : 1.15 - (introK - .7) / .3 * .15) : 1;
    if(pb.homePop > 0) sc *= 1 + .18 * Math.sin(Math.min(1, pb.endT / .35) * 3.14159);
    const sq = pb.sq > 0 ? .15 * pb.sq : 0;
    const sy = 1 - sq + (pb.ph === 'move' && pb.t < .12 ? .06 : 0), sxv = 1 + sq * .6;
    const rough = pb.ph === 'move' && Q.board.t[pb.walk[Math.min(pb.i + 1, pb.n)]] === 1;
    const rot = rough ? Math.sin(pb.t * 12.566) * .07 : 0;
    const wx = rp.x, wy = rp.y - rp.hop;
    /* 그림자 */
    g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(rp.x, rp.y + c * .3, c * .32 * (1 - rp.hop / (c * 2)), c * .08, 0, 0, 6.283); g.fill();
    /* 머리등 빛 */
    if(!Q.board.bright && pb.lamp > 0){
      const lx = pb.vert ? 0 : pb.facing * c * .5, ly = pb.vert ? pb.vert * c * .5 : 0;
      const rg = g.createRadialGradient(wx + lx, wy + ly, 0, wx + lx, wy + ly, c * 1.5);
      rg.addColorStop(0, 'rgba(255,244,200,.32)'); rg.addColorStop(1, 'rgba(255,244,200,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(wx + lx, wy + ly, c * 1.5, 0, 6.283); g.fill();
    }
    const size = c * 1.3;
    let drawn = false;
    if(pb.ph === 'pick'){
      drawn = blit(g, 'rvr_p', wx, wy - c * .05, size, { flip: pb.facing > 0, sx: sc * sxv, sy: sc * sy, rot });
    } else if(pb.vert){
      drawn = blit(g, 'rover', wx, wy - c * .05, size * .92, { sx: sc * sxv, sy: sc * sy, rot });
      if(drawn && pb.vert < 0){ g.fillStyle = '#ff5a5a'; g.beginPath(); g.arc(wx - c * .14, wy + c * .02, c * .035, 0, 6.283); g.arc(wx + c * .14, wy + c * .02, c * .035, 0, 6.283); g.fill(); }
    } else {
      drawn = blit(g, 'rvr_s', wx, wy - c * .05, size, { flip: pb.facing > 0, sx: sc * sxv, sy: sc * sy, rot });
    }
    if(!drawn){
      g.save(); g.translate(wx, wy); g.rotate(rot); g.scale(sc * sxv, sc * sy);
      g.fillStyle = '#e9e2cf'; g.strokeStyle = 'rgba(10,14,30,.9)'; g.lineWidth = 2;
      g.beginPath(); g.roundRect ? g.roundRect(-c * .32, -c * .2, c * .64, c * .34, c * .08) : g.rect(-c * .32, -c * .2, c * .64, c * .34); g.fill(); g.stroke();
      g.fillStyle = '#2b3350';
      for(let i = 0; i < 3; i++){ [-1, 1].forEach(s => { g.beginPath(); g.arc(-c * .22 + i * c * .22, c * .17, c * .075, 0, 6.283); g.fill(); }); }
      g.fillStyle = '#ffd86b'; g.fillRect(pb.facing > 0 ? c * .22 : -c * .3, -c * .12, c * .08, c * .08);
      g.restore();
    }
  }
  function overlays(){
    const c = Q.cell;
    if(Q.flash){                                         /* 막힌 칸 — 빨강 번쩍 */
      const p = ctr(Q.flash.cell), a = Math.max(0, 1 - Q.flash.t / .35);
      g.strokeStyle = 'rgba(255,90,90,' + a.toFixed(3) + ')'; g.lineWidth = 3; g.strokeRect(p.x - c / 2 + 1.5, p.y - c / 2 + 1.5, c - 3, c - 3);
      g.fillStyle = 'rgba(255,60,60,' + (a * .22).toFixed(3) + ')'; g.fillRect(p.x - c / 2, p.y - c / 2, c, c);
    }
    Q.ghosts.forEach(gh => {                             /* 지운 꼬리 칸이 오그라든다 */
      const p = ctr(gh.cell), k = 1 - gh.t / .2;
      g.fillStyle = (Q.color || COL_OK); g.globalAlpha = .6 * k; g.beginPath(); g.arc(p.x, p.y, c * .3 * k, 0, 6.283); g.fill(); g.globalAlpha = 1;
    });
    /* 바퀴 자국 */
    Q.trail.forEach(tr => { g.fillStyle = 'rgba(30,20,10,' + (.35 * (1 - tr.t / .8)).toFixed(3) + ')'; g.beginPath(); g.ellipse(tr.x, tr.y + c * .26, c * .2, c * .05, 0, 0, 6.283); g.fill(); });
  }

  function draw(now){
    g.clearRect(0, 0, Q.cell * W, Q.cell * HH);
    terrain(); ridges();
    vignette();
    darkness(now);
    costNums();
    pad(now);
    ghostLine(now);
    route(now);
    samples(now);
    tailMarker(now);
    if(Q.pb && (Q.phase === 'play' || Q.phase === 'result')) rover(now);
    overlays();
  }

  /* ───── 프레임 ───── */
  function tick(now){
    Q.raf = 0;
    if(live !== Q) return;
    const dt = Math.min(.05, Math.max(0, (now - Q.last) / 1000)); Q.last = now;
    /* 시간으로 줄어드는 값들 */
    if(Q.flash){ Q.flash.t += dt; if(Q.flash.t > .35) Q.flash = null; }
    if(Q.wig > 0) Q.wig = Math.max(0, Q.wig - dt);
    if(Q.tailFl > 0) Q.tailFl = Math.max(0, Q.tailFl - dt);
    if(Q.settle > 0){ Q.settle = Math.max(0, Q.settle - dt); }
    for(let i = 0; i < 3; i++) if(Q.popT[i] < 1) Q.popT[i] = Math.min(1, Q.popT[i] + dt / .35);
    for(let i = Q.ghosts.length - 1; i >= 0; i--){ Q.ghosts[i].t += dt; if(Q.ghosts[i].t > .2) Q.ghosts.splice(i, 1); }
    for(let i = Q.trail.length - 1; i >= 0; i--){ Q.trail[i].t += dt; if(Q.trail[i].t > .8) Q.trail.splice(i, 1); }
    if(Q.pb){ Q.pb.endT += dt; if(Q.pb.homePop > 0 && Q.pb.endT > .35) Q.pb.homePop = 0; }
    if(Q.phase === 'play') updatePlay(dt);
    draw(now);
    Q.dirty = false;
    const busy = Q.phase === 'play' || !ui.calm || Q.flash || Q.wig > 0 || Q.tailFl > 0 || Q.settle > 0 || Q.ghosts.length || Q.trail.length || Q.popT.some(p => p < 1) || (Q.pb && Q.pb.homePop > 0);
    if(busy && !D.hidden) Q.raf = requestAnimationFrame(tick);
  }
  function kick(){ if(Q.raf || live !== Q || D.hidden) return; Q.last = performance.now(); Q.raf = requestAnimationFrame(tick); }
  const kickDirty = () => { if(live === Q){ Q.dirty = true; kick(); } };
  const onVis = () => { if(D.hidden){ if(Q.raf){ cancelAnimationFrame(Q.raf); Q.raf = 0; } stopHold(); } else { Q.last = performance.now(); fit(); kick(); } };
  D.addEventListener('visibilitychange', onVis);
  /* 입력·상태가 바뀌었는데 루프가 꺼져 있으면 깨운다 */
  Q.wake = setInterval(() => { if(live === Q && !Q.raf && (Q.dirty || Q.phase === 'play')) kick(); }, 120);

  if(root.ResizeObserver){ Q.ro = new root.ResizeObserver(() => { fit(); kickDirty(); }); Q.ro.observe(L.body); }
  /* ───── 시작 ───── */
  startSlot(v.cur);
  fit();
  /* 방금 받은 것(재생 도중 새로고침한 경우) — 한 번만 보이고 지운다 */
  try{
    const raw = root.sessionStorage && root.sessionStorage.getItem('szf_rv_last');
    if(raw){
      root.sessionStorage.removeItem('szf_rv_last');
      const d = JSON.parse(raw);
      if(d && d.id === id && d.day === v.day && d.pay){
        lastE.innerHTML = '<span>' + t('op.rv.last') + '</span>';
        ['aly', 'prp', 'dat', 'water', 'food', 'kit'].forEach(k => { if(d.pay[k] > 0) lastE.insertAdjacentHTML('beforeend', '<em>' + ic(k, 16) + '<b class="szf-num">+' + (d.pay[k] | 0) + '</b></em>'); });
        if(lastE.children.length > 1){ lastE.hidden = false; T(() => { lastE.hidden = true; }, 3200); }
      }
    }
  }catch(_){}
  kick();
  /* 층이 처음 단추(✕)에 포커스를 얹어 터치에서도 링이 보인다 — 열린 직후 내려놓는다(키 입력은 문서 전체가 받는다) */
  [30, 420].forEach(ms => T(() => { const a = D.activeElement; if(a && a !== D.body && a.classList && a.classList.contains('hs-x') && !Q.kbd) a.blur(); }, ms));

  return Q.handle;

  function closed(){
    const q = live; if(!q) return;
    live = null;
    q.timers.forEach(clearTimeout);
    clearInterval(q.wake); clearTimeout(q.holdT); clearInterval(q.holdIv);
    if(q.raf) cancelAnimationFrame(q.raf);
    D.removeEventListener('keydown', onKey);
    D.removeEventListener('visibilitychange', onVis);
    if(q.ro){ try{ q.ro.disconnect(); }catch(_){} }
    try{ q.fg && q.fg.destroy(); }catch(_){}
    try{ q.fx && q.fx.destroy(); }catch(_){}
    [].forEach.call(q.wrapEl ? q.wrapEl.querySelectorAll('.rv-fly') : [], f => f.remove());
  }
}

function snapshot(){
  const Q = live; if(!Q) return null;
  const mr = Q.board && Q.fx ? null : null;
  const Z = ZR();
  return {
    open: true, id: Q.id, phase: Q.phase, k: Q.k, practice: Q.k >= 3, cell: Q.cell, wide: Q.wide, B: Q.board.B, opt: Q.board.opt, sec: Q.board.sec, bright: Q.board.bright,
    route: Q.route.slice(), used: Q.used, reserve: Q.reserve, free: Q.free, color: Q.color, collected: Q.nCol | 0, hintOn: Q.hintOn, firstRun: Q.firstRun,
    canGo: !!(Q.j && Q.j.ok), locked: Q.free < 0, ghost: Q.ghost, drag: Q.drag ? Q.drag.id : null, day: Q.v.day, hours: Q.v.hours, board: Q.board,
    speed: Q.pb ? Q.pb.speed : 0, playI: Q.pb ? Q.pb.i : -1, playN: Q.pb ? Q.pb.n : -1, res: Q.res || null, pay: Q.pay || null, same: !!Q.same,
    slots: Q.v.slots.map(s => ({ open: s.open, done: s.done, stars: s.stars, tries: s.tries, hint: s.hint })), fxCount: Q.fx ? Q.fx.count() : 0
  };
}

SZF.opRover = { open, isOpen: () => !!live, close(){ if(live) live.L.close(); }, _state: snapshot };
if(typeof module !== 'undefined' && module.exports) module.exports = SZF.opRover;
})();
