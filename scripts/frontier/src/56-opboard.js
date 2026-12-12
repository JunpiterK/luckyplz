/* 개척지 작전판 — 오늘의 지층 · 보급 포드 · 탐사차 세 놀이의 입구 시트. 전역 SZF.opBoard.
   설계: docs/spacez_frontier/OUTPOST_PLAY.md 1.1~1.6 · 7.2 · 7.5.
   · 카드 세 장의 상태·배지는 SZF.outpostOps.board(now)(37, 읽기 전용·5초 캐시)가 준다 — 이 파일은 규칙을 다시 계산하지 않는다.
   · 놀이 화면(SZF.opDaily / opPod / opRover)은 '누를 때' 늦게 찾는다. 모듈이나 open 이 없거나 그 놀이의 card 가 없으면 그 카드는 숨긴다.
   · 카드는 진짜 <button>. 시트는 가벼운 ui.screen 이고 바깥 단추(veil)·✕·Esc(ui.route)로 닫는다. 놀이는 시트 위에 뜨고 닫히면 카드가 바로 갱신된다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui){ return; }
const D = document;
const ui = SZF.ui;
const t = (k, v) => SZF.t(k, v);
const ops = () => SZF.outpostOps;
const art = () => SZF.opArt;
const ic = (n, s) => (art() && art().icon) ? art().icon(n, s) : (SZF.icon ? SZF.icon(n, s) : '');
function el(tag, cls, html){ const e = D.createElement(tag); if(cls) e.className = cls; if(html != null) e.innerHTML = html; return e; }

if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'op.bd.title':'작전판', 'op.bd.open':'작전판', 'op.bd.close':'닫기', 'op.bd.until':'{n}시간 뒤', 'op.bd.fresh':'{n}시간 뒤 새 판',
    'op.bd.new':'NEW', 'op.bd.tomorrow':'내일', 'op.bd.done':'완료',
    'op.bd.daily':'오늘의 지층', 'op.bd.pod':'보급 포드', 'op.bd.rover':'탐사차' },
  en:{ 'op.bd.title':'Missions', 'op.bd.open':'Missions', 'op.bd.close':'Close', 'op.bd.until':'In {n}h', 'op.bd.fresh':'New in {n}h',
    'op.bd.new':'NEW', 'op.bd.tomorrow':'Tomorrow', 'op.bd.done':'Done',
    'op.bd.daily':'Daily Strata', 'op.bd.pod':'Supply Pod', 'op.bd.rover':'Rover Route' }
});

/* 놀이 → 화면 모듈 · 카드 그림. 모듈은 부를 때 찾는다(로드 순서·배포 순서에 의존하지 않음).
   cell = 아틀라스 칸(받아졌을 때의 그림), icon = 아틀라스가 아직 없을 때의 선 그림(46 의 ICON) */
const PLAYS = [
  { k: 'daily', mod: () => SZF.opDaily, icon: 'vein', cell: 'gem' },
  { k: 'pod', mod: () => SZF.opPod, icon: 'pod', cell: 'podS' },
  { k: 'rover', mod: () => SZF.opRover, icon: 'rover', cell: 'rvr_s' }
];
const playOf = k => PLAYS.filter(p => p.k === k)[0];
const sfx = n => { try{ SZF.outpostFx && SZF.outpostFx.sfx(n); }catch(_){} };
const hasMod = p => { try{ const m = p.mod(); return !!(m && typeof m.open === 'function'); }catch(_){ return false; } };

/* 지금 보이는 카드(모듈이 있고 card 가 돌아온 놀이) */
function snapshot(now){
  let b = null;
  try{ b = ops() && ops().board ? ops().board(now) : null; }catch(_){ b = null; }
  const out = { cards: [], count: 0, hours: (b && b.hours) || 24 };
  if(!b || !b.cards) return out;
  PLAYS.forEach(p => {
    const c = b.cards[p.k];
    if(!c || !hasMod(p)) return;
    out.cards.push(c);
    if(c.fresh) out.count++;
  });
  return out;
}

let Q = null;   /* 열려 있는 동안의 시트 상태 */

const stars = n => { n = Math.max(0, Math.min(3, n | 0)); return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n); };
function stText(c, hours){
  const until = t('op.bd.until', { n: hours });
  if(c.state === 'wait') return t('op.bd.tomorrow') + ' · ' + until;
  if(c.state === 'done') return '✓ ' + (c.stars != null ? stars(c.stars) + ' · ' : '') + until;
  let s;
  if(c.play === 'pod') s = (c.n == null ? 0 : c.n) + '/3';
  else if(c.play === 'rover') s = (c.m == null ? 0 : c.m) + '/3';
  else s = '★ 3';
  if(c.state === 'doing' && c.stars) s += ' ' + stars(c.stars);
  return s;
}

function cardEl(p){
  const b = el('button', 'szf-bd-card');
  b.type = 'button'; b.dataset.play = p.k;
  try{ art() && art().ready && art().ready(); }catch(_){}   // 아틀라스를 받기 시작(이미 받았으면 그대로)
  b.innerHTML = '<i class="ic"><span class="th" style="--op-c:44px"><span class="szf-op-img" data-i="' + p.cell + '"></span></span><span class="fb">' + ic(p.icon, 34) + '</span></i><span class="tx"><b></b><em class="st"></em></span><span class="rw"></span><i class="bd"></i><i class="nw"></i>';
  b.querySelector('b').textContent = t('op.bd.' + p.k);
  b.querySelector('.nw').textContent = t('op.bd.new');
  b.setAttribute('aria-label', t('op.bd.' + p.k));
  ui.press(b, () => openPlay(p.k));
  return b;
}

function render(){
  if(!Q) return;
  const snap = snapshot(SZF.now());
  const by = {}; snap.cards.forEach(c => { by[c.play] = c; });
  Q.until.textContent = t('op.bd.fresh', { n: snap.hours });
  PLAYS.forEach(p => {
    const b = Q.cards[p.k], c = by[p.k];
    b.hidden = !c;
    if(!c) return;
    b.dataset.st = c.state;
    if(c.isNew) b.dataset.new = '1'; else b.removeAttribute('data-new');
    if(c.fresh) b.dataset.fresh = '1'; else b.removeAttribute('data-fresh');
    const st = stText(c, snap.hours);
    const stE = b.querySelector('.st');
    if(stE.textContent !== st) stE.textContent = st;
    const hint = (c.state === 'wait') ? [] : (c.hint || []).slice(0, 3);
    const key = hint.join('|');
    const rw = b.querySelector('.rw');
    if(rw.dataset.k !== key){ rw.dataset.k = key; rw.innerHTML = hint.map(r => '<u data-r="' + r + '">' + ic(r, 18) + '</u>').join(''); }
  });
  Q.list.dataset.n = String(snap.cards.length);
}

/* 놀이를 시트 위에 연다. 닫히면 카드를 다시 그린다 */
function openPlay(k){
  if(!Q) return;
  const p = playOf(k), m = p && p.mod();
  if(!m || typeof m.open !== 'function') return;
  sfx('opSel');
  let h = null;
  try{ h = m.open(Q.id, { from: 'board', onDone: () => { if(Q) render(); } }); }catch(e){ console.error(e); }
  if(!h) return;
  /* 놀이가 닫힐 때까지 지켜본다(모듈이 isOpen 을 노출한다) — 닫히면 카드를 갱신 */
  clearInterval(Q.watch);
  Q.watch = setInterval(() => {
    if(!Q){ return; }
    let open = false;
    try{ open = !!(m.isOpen && m.isOpen()); }catch(_){}
    if(!open){ clearInterval(Q.watch); Q.watch = 0; render(); }
  }, 250);
}

function open(id){
  if(Q) return Q.handle;
  const none = { close(){ return Promise.resolve(); } };
  if(!ops() || !ops().board) return none;
  const L = ui.screen({ cls: 'szf-bd-layer', onClose: () => closed() });
  const wrap = el('div', 'szf-bd-wrap');
  const veil = el('button', 'szf-bd-veil'); veil.type = 'button'; veil.setAttribute('aria-label', t('op.bd.close'));
  ui.press(veil, () => L.close());
  const sheet = el('div', 'szf-bd'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', t('op.bd.title'));
  const x = el('button', 'szf-bd-x', ic('close', 22)); x.type = 'button'; x.setAttribute('aria-label', t('op.bd.close'));
  ui.press(x, () => L.close());
  const hd = el('div', 'szf-bd-hd', '<b></b><span class="szf-bd-until"></span>');
  hd.querySelector('b').textContent = t('op.bd.title');
  const list = el('div', 'szf-bd-list');
  const cards = {};
  PLAYS.forEach(p => { cards[p.k] = cardEl(p); cards[p.k].hidden = true; list.append(cards[p.k]); });
  sheet.append(x, hd, list);
  wrap.append(veil, sheet);
  L.body.append(wrap);
  Q = { id, L, cards, list, until: hd.querySelector('.szf-bd-until'), offs: [], watch: 0,
    handle: { close(){ L.close(); return L.closed.then(() => {}); } } };
  render();
  /* 첫 초점은 보이는 첫 카드 — veil(보이지 않는 전체 화면 단추)이 아니다. Tab 다음 Enter 가 시트를 닫으면 안 된다 */
  try{ const first = list.querySelector('.szf-bd-card:not([hidden])'); if(first) first.focus({ preventScroll: true }); }catch(_){}
  const f = () => { if(Q) render(); };
  Q.offs.push(SZF.on('save', f), SZF.on('outpost', f), SZF.on('lang', () => { if(Q) location_refresh(); }));
  Q.timer = setInterval(() => { if(!D.hidden) f(); }, 15000);
  return Q.handle;
}
/* 언어가 바뀌면 이름·머리글을 다시 쓴다 */
function location_refresh(){
  if(!Q) return;
  PLAYS.forEach(p => { const b = Q.cards[p.k]; b.querySelector('b').textContent = t('op.bd.' + p.k); b.querySelector('.nw').textContent = t('op.bd.new'); b.setAttribute('aria-label', t('op.bd.' + p.k)); });
  const hb = Q.list.parentNode.querySelector('.szf-bd-hd b'); if(hb) hb.textContent = t('op.bd.title');
  render();
}
function closed(){
  const q = Q; if(!q) return;
  Q = null;
  clearInterval(q.timer); clearInterval(q.watch);
  q.offs.forEach(f => { try{ f && f(); }catch(_){} });
}

SZF.opBoard = {
  open,
  isOpen: () => !!Q,
  refresh: () => { if(Q) render(); },
  /* 개척지 작업 바가 쓰는 읽기 함수: 보이는 카드 수 · 오늘 아직 안 만진 놀이 수 */
  avail: () => snapshot(SZF.now()).cards.length,
  count: () => snapshot(SZF.now()).count,
  /* 보이는 카드 중 '오늘 아직 안 만진' 놀이 — 작업 바의 장식 신호(포드 비콘·탐사차)가 읽는다 */
  fresh: () => { const o = { daily: false, pod: false, rover: false }; snapshot(SZF.now()).cards.forEach(c => { o[c.play] = !!c.fresh; }); return o; },
  _state: () => Q ? { open: true, id: Q.id, cards: PLAYS.map(p => { const b = Q.cards[p.k]; return { play: p.k, hidden: b.hidden, st: b.dataset.st || '', isNew: !!b.dataset.new, fresh: !!b.dataset.fresh, text: b.querySelector('.st').textContent }; }) } : { open: false }
};
})();
