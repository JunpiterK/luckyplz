/* 개척지 연구 시트 — 분석실이 만든 자료(dat)로 다섯 연구를 산다. 전역 SZF.opLab.
   설계: docs/spacez_frontier/OUTPOST_LAB.md 4.3 · 4.4.
   · 값·잠금·순서는 SZF.outpostOps.research.view/buy(37)가 준다 — 이 파일은 규칙을 다시 계산하지 않는다.
   · 시트 틀은 56(작전판)과 같다: ui.screen + 어두운 막 + 아래에서 올라오는 시트, 막·×·Esc 로 닫는다. 토스트는 쓰지 않는다. */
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
  ko:{ 'op.lab.title':'연구', 'op.lab.t.cell':'고효율 셀', 'op.lab.t.auto':'작업 로봇', 'op.lab.t.thump':'진동 탐침', 'op.lab.t.jet':'정밀 노즐', 'op.lab.t.mold':'정밀 금형',
    'op.lab.e.cell':'패널 전력 +{v}%', 'op.lab.e.auto':'일꾼 +{v} (먹지 않아요)', 'op.lab.e.thump':'지층 두드리기 여유 +{v}', 'op.lab.e.jet':'보급 포드 연료 +{v}%', 'op.lab.e.mold':'키트 공방 속도 +{v}%',
    'op.lab.max':'MAX', 'op.lab.none':'분석실을 지으면 연구할 수 있어요', 'op.lab.build':'분석실 공사 중이에요', 'op.lab.all':'모든 개척지에 적용돼요',
    'op.lab.needDat':'자료 {n} 부족', 'op.lab.buy':'{name} 연구' },
  en:{ 'op.lab.title':'Research', 'op.lab.t.cell':'High-Yield Cells', 'op.lab.t.auto':'Work Bots', 'op.lab.t.thump':'Seismic Probe', 'op.lab.t.jet':'Trim Nozzles', 'op.lab.t.mold':'Precision Molds',
    'op.lab.e.cell':'Panel power +{v}%', 'op.lab.e.auto':'Crew +{v} (no food)', 'op.lab.e.thump':'Extra survey misses +{v}', 'op.lab.e.jet':'Supply pod fuel +{v}%', 'op.lab.e.mold':'Kit Workshop speed +{v}%',
    'op.lab.max':'MAX', 'op.lab.none':'Build an Analysis Lab first', 'op.lab.build':'Analysis Lab under construction', 'op.lab.all':'Applies to every outpost',
    'op.lab.needDat':'{n} more data', 'op.lab.buy':'Research {name}' }
});

const ORDER = ['cell', 'auto', 'thump', 'jet', 'mold'];
const sfx = n => { try{ const f = SZF.outpostFx; if(f && f.names && f.names.indexOf(n) >= 0) f.sfx(n); }catch(_){} };

let Q = null;   /* 열려 있는 동안의 시트 상태 */

/* 분석실 상태 → 띠 글. 일하면 '모든 개척지에 적용돼요', 못 하면 이유 */
function stripText(lab){
  if(lab === 'work') return t('op.lab.all');
  if(lab === 'none') return t('op.lab.none');
  if(lab === 'build') return t('op.lab.build');
  if(lab === 'idle:power') return t('op.st.power');
  if(lab === 'idle:crew') return t('op.st.crew');
  if(lab === 'link') return t('op.st.link');
  return t('op.st.off');
}

function rowEl(id){
  const r = el('div', 'szf-lab-row');
  r.dataset.tech = id;
  r.innerHTML = '<span class="ik"><i class="ic">' + ic('r_' + id, 26) + '</i><span class="dots"></span></span><span class="tx"><b class="nm"></b><em class="ef"></em></span>' +
    '<button type="button" class="buy"><i class="di">' + (SZF.icon ? SZF.icon('dat', 14) : '') + '</i><b class="pr"></b></button><span class="mx"></span>';
  const btn = r.querySelector('.buy');
  ui.press(btn, () => tap(id));
  return r;
}

function setText(e, s){ if(e.textContent !== s) e.textContent = s; }

function render(){
  if(!Q) return;
  let v = null;
  try{ v = ops() && ops().research ? ops().research.view(Q.id) : null; }catch(_){ v = null; }
  if(!v) return;
  Q.v = v;
  const now = Date.now();
  setText(Q.title, t('op.lab.title'));
  setText(Q.chipN, String(Math.floor(v.dat || 0)));
  setText(Q.strip, stripText(v.lab));
  Q.strip.dataset.lab = v.lab === 'work' ? 'work' : 'off';
  Q.sheet.dataset.lab = v.lab;
  v.rows.forEach(row => {
    const r = Q.rows[row.id];
    if(!r) return;
    const name = t('op.lab.t.' + row.id);
    const st = row.why === 'max' ? 'max' : row.why === 'lab' ? 'idle' : row.why === 'dat' ? 'short' : row.ok ? 'buy' : 'idle';
    r.dataset.st = st;
    setText(r.querySelector('.nm'), name);
    /* 얻는 것 줄: 자료가 모자라 눌렀다면 1.5초 동안 부족한 양을 말한다 */
    const need = Q.need[row.id];
    const ef = r.querySelector('.ef');
    if(need && need.until > now && st === 'short') setText(ef, t('op.lab.needDat', { n: Math.max(1, Math.ceil((row.cost || 0) - (v.dat || 0))) }));
    else setText(ef, t('op.lab.e.' + row.id, { v: row.v }));
    const dk = row.lv + '/' + row.max;
    const dots = r.querySelector('.dots');
    if(dots.dataset.k !== dk){
      dots.dataset.k = dk;
      let h = '';
      for(let i = 0; i < row.max; i++) h += '<u' + (i < row.lv ? ' class="on"' : '') + '></u>';
      dots.innerHTML = h;
    }
    r.dataset.lv = String(row.lv);
    const btn = r.querySelector('.buy');
    const mx = r.querySelector('.mx');
    btn.hidden = (st === 'max');
    mx.hidden = (st !== 'max');
    setText(mx, t('op.lab.max'));
    if(st !== 'max'){
      setText(r.querySelector('.pr'), String(row.cost));
      btn.setAttribute('aria-label', t('op.lab.buy', { name }) + ', ' + row.cost);
      if((Q.lock[row.id] || 0) > now) btn.dataset.lock = '1'; else btn.removeAttribute('data-lock');
    }
    r.setAttribute('aria-label', name);
  });
}

function retrigger(e, cls){
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

function tap(id){
  if(!Q || !Q.v) return;
  const row = Q.v.rows.filter(r => r.id === id)[0];
  const r = Q.rows[id];
  if(!row || !r) return;
  const now = Date.now();
  if((Q.lock[id] || 0) > now) return;      // 방금 산 줄: 다음 값이 같은 자리에 떠서 두 번 사는 것을 막는다
  if(row.why === 'max') return;
  if(row.why === 'lab' || (!row.ok && row.why !== 'dat')){ retrigger(Q.strip, 'bump'); return; }
  if(row.why === 'dat'){
    Q.need[id] = { until: now + 1500 };
    clearTimeout(Q.needT[id]);
    Q.needT[id] = setTimeout(() => { delete Q.need[id]; if(Q) render(); }, 1520);
    retrigger(r.querySelector('.buy'), 'shake');
    render();
    return;
  }
  let res = null;
  try{ res = ops().research.buy(Q.id, id); }catch(e){ console.error(e); }
  if(!res || !res.ok){
    render();
    if(res && res.why === 'lab') retrigger(Q.strip, 'bump');
    return;
  }
  Q.lock[id] = Date.now() + 700;
  clearTimeout(Q.lockT[id]);
  Q.lockT[id] = setTimeout(() => { delete Q.lock[id]; if(Q) render(); }, 720);
  sfx('opLab');
  render();
  retrigger(r, 'flash');
  retrigger(Q.chip, 'bump');
}

function open(id){
  if(Q) return Q.handle;
  const none = { close(){ return Promise.resolve(); } };
  if(!ops() || !ops().research) return none;
  /* 읽을 수 없는 개척지(없는 id·열어 본 적 없음·새 저장)는 층을 만들지 않는다 */
  let v0 = null;
  try{ v0 = ops().research.view(id); }catch(_){ v0 = null; }
  if(!v0) return none;
  const L = ui.screen({ cls: 'szf-lab-layer', onClose: () => closed() });
  const wrap = el('div', 'szf-lab-wrap');
  const veil = el('button', 'szf-lab-veil'); veil.type = 'button'; veil.setAttribute('aria-label', t('op.bd.close'));
  ui.press(veil, () => L.close());
  const sheet = el('div', 'szf-lab'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', t('op.lab.title'));
  const x = el('button', 'szf-lab-x', ic('close', 22)); x.type = 'button'; x.setAttribute('aria-label', t('op.bd.close'));
  ui.press(x, () => L.close());
  const hd = el('div', 'szf-lab-hd', '<b></b><span class="szf-lab-chip">' + (SZF.icon ? SZF.icon('dat', 15) : '') + '<b class="n"></b></span>');
  const strip = el('div', 'szf-lab-strip');
  strip.setAttribute('role', 'status');
  const list = el('div', 'szf-lab-list');
  const rows = {};
  ORDER.forEach(k => { rows[k] = rowEl(k); list.append(rows[k]); });
  sheet.append(x, hd, strip, list);
  wrap.append(veil, sheet);
  L.body.append(wrap);
  Q = { id, L, sheet, rows, strip, title: hd.querySelector('b'), chip: hd.querySelector('.szf-lab-chip'), chipN: hd.querySelector('.n'),
    v: null, need: {}, needT: {}, lock: {}, lockT: {}, offs: [],
    handle: { close(){ L.close(); return L.closed.then(() => {}); } } };
  render();
  try{ if(ops().seen) ops().seen(8); }catch(_){}
  const f = () => { if(Q) render(); };
  Q.offs.push(SZF.on('save', f), SZF.on('outpost', f), SZF.on('lang', f));
  try{ const first = rows[ORDER[0]].querySelector('.buy:not([hidden])') || x; first.focus({ preventScroll: true }); }catch(_){}
  return Q.handle;
}
function closed(){
  const q = Q; if(!q) return;
  Q = null;
  ORDER.forEach(k => { clearTimeout(q.needT[k]); clearTimeout(q.lockT[k]); });
  q.offs.forEach(f => { try{ f && f(); }catch(_){} });
}

SZF.opLab = {
  open,
  close: () => { if(Q) return Q.handle.close(); return Promise.resolve(); },
  isOpen: () => !!Q,
  _state: () => Q ? { open: true, id: Q.id, lab: Q.v && Q.v.lab, dat: Q.v && Q.v.dat, strip: Q.strip.textContent,
    rows: ORDER.map(k => { const r = Q.rows[k], b = r.querySelector('.buy'); return { id: k, st: r.dataset.st, lv: +r.dataset.lv, text: r.querySelector('.ef').textContent, price: b.hidden ? null : r.querySelector('.pr').textContent, lock: !!b.dataset.lock }; }) } : { open: false }
};
})();
