/* 은하 지도 + 연출 층 (SZF.stage).
   지도 = 세로로 긴 스크롤러 하나. 섹터 8 이 맨 위, 섹터 1(지구)이 맨 아래.
   좌표는 전부 '지도 폭 = 100' 단위(세로도 같은 눈금)라서 폭이 바뀌어도 길·빔을 다시 그리지 않는다.
   DOM 은 한 번 만들고, 저장이 바뀌면 상태 클래스·배지·길·빔만 갱신한다(상시 움직임은 CSS 뿐).
   fx = 캔버스 한 장을 ui.hosts.fx 에 필요할 때만 만들고, 끝나면 치운다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined') return;
const D = document;
const NS = 'http://www.w3.org/2000/svg';

/* ── 낱말 ── */
if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'st.sector':'섹터 {n}', 'st.jump':'도약', 'st.soon':'곧', 'st.gate':'섹터 {n} 문', 'st.here':'지금 갈 곳' },
  en:{ 'st.sector':'Sector {n}', 'st.jump':'Jump', 'st.soon':'Soon', 'st.gate':'Sector {n} gate', 'st.here':'Next stop' },
  ja:{ 'st.sector':'セクター{n}', 'st.jump':'ジャンプ', 'st.soon':'近日', 'st.gate':'セクター{n}ゲート', 'st.here':'次の目的地' },
  zh:{ 'st.sector':'星区 {n}', 'st.jump':'跃迁', 'st.soon':'将开', 'st.gate':'星区 {n} 之门', 'st.here':'下一站' },
  es:{ 'st.sector':'Sector {n}', 'st.jump':'Salto', 'st.soon':'Pronto', 'st.gate':'Puerta del sector {n}', 'st.here':'Próximo destino' },
  pt:{ 'st.sector':'Setor {n}', 'st.jump':'Salto', 'st.soon':'Em breve', 'st.gate':'Portal do setor {n}', 'st.here':'Próximo destino' },
});

/* ── 작은 도구 ── */
const t = (k, v) => (SZF.t ? SZF.t(k, v) : k);
const L = o => (SZF.L ? SZF.L(o) : (o && (o.en || o.ko)) || '');
const sfx = n => { try{ SZF.audio && SZF.audio.sfx && SZF.audio.sfx(n); }catch(_){} };
const icon = (n, s, c) => (SZF.icon ? SZF.icon(n, s, c) : '');
const calm = () => !!(SZF.ui && SZF.ui.calm);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const popc = m => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
const wait = ms => new Promise(r => setTimeout(r, ms));
const ease = u => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
const ease2 = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
function el(tag, cls, html){ const e = D.createElement(tag); if(cls) e.className = cls; if(html != null) e.innerHTML = html; return e; }
function sv(tag, attrs){ const e = D.createElementNS(NS, tag); for(const k in attrs) e.setAttribute(k, attrs[k]); return e; }
function safe(fn, dflt){ try{ return fn(); }catch(e){ console.error(e); return dflt; } }

/* ── 지도 기하(폭 100 단위) ── */
const BH = 200, G = 16, TOTAL = 8 * BH + 7 * G;          /* 띠 높이 · 문 높이 · 전체 */
const Y0 = 9, Y1 = 80;                                    /* DEST.xy 의 y(8~92)를 띠 안쪽(아래 9% ~ 80%)에 편다 — 위는 이름 자리 */
const bandTop = n => (8 - n) * (BH + G);
const bp = yp => Y0 + (yp - 8) * (Y1 - Y0) / 84;
function nodeU(id){ const d = SZF.data.DEST[id]; return [d.xy[0], bandTop(d.sec) + BH * (1 - bp(d.xy[1]) / 100)]; }
const gateU = n => [50, bandTop(n) + BH + G / 2];
function cubicPt(c, u){
  const v = 1 - u, a = v * v * v, b = 3 * v * v * u, d = 3 * v * u * u, e = u * u * u;
  return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]];
}
function scurve(a, b){ const m = (a[1] - b[1]) * .5; return [a[0], a[1], a[0], a[1] - m, b[0], b[1] + m, b[0], b[1]]; }
const cstr = c => 'C' + c[2].toFixed(2) + ' ' + c[3].toFixed(2) + ' ' + c[4].toFixed(2) + ' ' + c[5].toFixed(2) + ' ' + c[6].toFixed(2) + ' ' + c[7].toFixed(2);
const mstr = c => 'M' + c[0].toFixed(2) + ' ' + c[1].toFixed(2);

/* ── 상태 ── */
const S = {
  host: null, root: null, scroller: null, stack: null, svg: null, defs: null, gPa: null, gPd: null, gBm: null,
  nodes: {}, bands: {}, gates: {}, w: 390, sig: '', off: false, placed: false, touched: false, curSec: 0,
  held: new Set(), heldBeam: new Set(), prevCols: null, beams: [], segs: {}, io: null, bio: null, ro: null,
  nodeH: [], gateH: [], tween: 0, tickSec: 0, cover: null, coverTimer: 0,
};
let built = false;

/* ═══════════ 짓기 ═══════════ */
function build(){
  const data = SZF.data;
  if(!data || !data.SECTORS || !data.DEST) return;
  const r = S.root = el('div', 'szf-st');
  S.scroller = el('div', 'szf-st-scroll');
  S.stack = el('div', 'szf-st-stack');
  S.svg = sv('svg', { class: 'szf-st-svg', viewBox: '0 0 100 ' + TOTAL, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  S.svg.style.setProperty('--sth', String(TOTAL / 100));
  S.defs = sv('defs', {});
  S.gPa = sv('path', { class: 'szf-st-pa' });
  S.gPd = sv('g', {});
  S.gBm = sv('g', {});
  S.svg.append(S.defs, S.gPa, S.gPd, S.gBm);
  S.stack.append(S.svg);
  for(let n = 8; n >= 1; n--){
    S.stack.append(mkBand(n));
    if(n >= 2) S.stack.append(mkGate(n));
  }
  S.scroller.append(el('div', 'szf-st-pad-t'), S.stack, el('div', 'szf-st-pad-b'));
  r.append(S.scroller);

  /* 그림은 보일 때만 받는다(한 화면 위아래 여유) */
  if('IntersectionObserver' in root){
    S.io = new IntersectionObserver(es => es.forEach(e => { if(e.isIntersecting) loadBand(e.target); }), { root: S.scroller, rootMargin: '110% 0px' });
    S.bio = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('run', e.isIntersecting)), { root: S.scroller, rootMargin: '40% 0px' });
    Object.keys(S.bands).forEach(n => S.io.observe(S.bands[n].el));
  } else {
    Object.keys(S.bands).forEach(n => loadBand(S.bands[n].el));
  }
  const stop = () => { S.touched = true; if(S.tween){ cancelAnimationFrame(S.tween); S.tween = 0; } };
  ['touchstart', 'wheel', 'pointerdown'].forEach(ev => S.scroller.addEventListener(ev, stop, { passive: true }));
  S.scroller.addEventListener('scroll', () => { if(!S.tickSec) S.tickSec = requestAnimationFrame(watchSector); }, { passive: true });
  built = true;
}

function mkBand(n){
  const data = SZF.data, sc = data.SECTORS[n - 1], sn = data.scene(sc.scene);
  const b = el('section', 'szf-st-band');
  b.dataset.n = n;
  b.style.setProperty('--ca', sn.a); b.style.setProperty('--cb', sn.b);
  const img = el('img', 'szf-st-img');
  img.alt = ''; img.decoding = 'async'; img.draggable = false;
  img.dataset.src = data.full(sc.scene);
  img.onload = () => img.classList.add('ld');
  const hd = el('div', 'szf-st-hd');
  const row = el('div', 'szf-st-hr');
  const kk = el('span', 'szf-st-kk'), hc = el('span', 'szf-st-hc');
  row.append(kk, hc);
  const hn = el('h2', 'szf-st-hn');
  hd.append(row, hn);
  b.append(el('div', 'szf-st-bg'), img, el('div', 'szf-st-veil'), hd);
  data.inSector(n).forEach(id => b.append(mkNode(id)));
  S.bands[n] = { el: b, img, kk, hc, hn, loaded: false };
  return b;
}
function loadBand(b){
  const rec = S.bands[b.dataset.n];
  if(!rec || rec.loaded) return;
  rec.loaded = true;
  if(S.io) S.io.unobserve(b);
  const src = rec.img.dataset.src;
  if(src) rec.img.src = src;
}

function mkNode(id){
  const data = SZF.data, d = data.DEST[id], sn = data.scene(d.scene);
  const b = el('button', 'szf-st-node' + ((d.kind === 'boss' || d.kind === 'finale') ? ' boss' : '') + (d.last ? ' fin' : '') + ' lock');
  b.type = 'button';
  b.dataset.id = id;
  b.style.left = d.xy[0] + '%';
  b.style.top = (100 - bp(d.xy[1])) + '%';
  b.style.setProperty('--ca', sn.a); b.style.setProperty('--cb', sn.b);
  b.innerHTML = '<span class="szf-st-halo"></span>'
    + '<span class="szf-st-mw"><span class="szf-st-pls"></span><span class="szf-st-med"><img alt="" decoding="async" loading="lazy" draggable="false"></span>'
    + '<span class="szf-st-lk">' + icon('lock', 20) + '</span></span>'
    + '<span class="szf-st-sr"></span><span class="szf-st-bd"></span><span class="szf-st-nm"></span>';
  const img = b.querySelector('img');
  img.src = data.thumb(d.scene);
  img.onerror = () => { img.style.display = 'none'; };
  let last = 0;
  b.addEventListener('click', () => {
    const now = performance.now();
    if(now - last < 250) return;
    last = now;
    onTap(id);
  });
  S.nodes[id] = { el: b, id, st: 'lock', mask: -1, ck: null, mk: null, mkKey: '', wigT: 0,
    med: b.querySelector('.szf-st-mw'), sr: b.querySelector('.szf-st-sr'), bd: b.querySelector('.szf-st-bd'), nm: b.querySelector('.szf-st-nm'), img };
  return b;
}

function mkGate(n){
  const g = el('div', 'szf-st-gate locked');
  g.dataset.n = n;
  const btn = el('button', 'szf-st-gb');
  btn.type = 'button';
  g.append(el('i', 'szf-st-gl'), btn);
  let last = 0;
  btn.addEventListener('click', () => {
    const now = performance.now();
    if(now - last < 250) return;
    last = now;
    onGateTap(n);
  });
  S.gates[n] = { el: g, btn, st: '', key: '' };
  return g;
}

/* ═══════════ 누르기 ═══════════ */
const nodeFns = [], gateFns = [];
function onTap(id){
  const rec = S.nodes[id];
  if(!rec) return;
  if(rec.st === 'lock'){
    sfx('deny');
    rec.el.classList.remove('wig'); void rec.el.offsetWidth; rec.el.classList.add('wig');
    clearTimeout(rec.wigT);
    rec.wigT = setTimeout(() => rec.el.classList.remove('wig'), 450);
    return;
  }
  sfx('tap');
  nodeFns.slice().forEach(fn => { try{ fn(id); }catch(e){ console.error(e); } });
}
function onGateTap(n){
  const g = S.gates[n];
  if(!g) return;
  sfx('tap');
  if(g.st === 'open'){                    /* 이미 지난 문: 그 섹터의 첫 목적지로 스르르 */
    const ids = SZF.data.inSector(n);
    if(ids.length) stage.focus(ids[0], { smooth: true });
    return;
  }
  gateFns.slice().forEach(fn => { try{ fn(n); }catch(e){ console.error(e); } });
}

/* ═══════════ 갱신 ═══════════ */
function update(force){
  if(!built || !SZF.data || !SZF.econ || !SZF.save) return;
  const data = SZF.data, econ = SZF.econ, s = SZF.save.get();
  const cur = safe(() => econ.current(), null);
  let sig = s.sec.open + '|' + (cur || '') + '|' + Math.floor(s.res.prp) + '|' + SZF.lang + '|';
  data.ORDER.forEach(id => { const m = s.mis[id]; sig += m ? (m.s & 7) : 0; });
  sig += '|' + s.col.map(c => c.id + c.b + c.lv).join(',');
  sig += '|' + safe(() => SZF.siegeUI ? SZF.siegeUI.sig() : '', '');
  if(!force && sig === S.sig) return;
  S.sig = sig;

  const colOf = {};
  s.col.forEach(c => { colOf[c.id] = c; });
  const first = S.prevCols === null;
  const prev = S.prevCols || new Set();
  const now = new Set();

  data.ORDER.forEach(id => {
    const rec = S.nodes[id];
    if(!rec) return;
    const d = data.DEST[id], m = s.mis[id], mask = m ? (m.s & 7) : 0, done = mask !== 0;
    const st = done ? 'done' : (id === cur ? 'cur' : (econ.available(id) ? 'open' : 'lock'));
    if(rec.st !== st){
      rec.el.classList.remove('done', 'cur', 'open', 'lock');
      rec.el.classList.add(st);
      rec.st = st;
    }
    /* 지금 갈 곳 위의 조종사 표식 — 조종사·후원 연합이 바뀌면 다시 만든다 */
    const mkKey = st === 'cur' && SZF.ui && SZF.ui.pilotId ? SZF.ui.pilotId() + '|' + SZF.ui.blocHex() : '';
    if(rec.mkKey !== mkKey){
      if(rec.mk){ rec.mk.remove(); rec.mk = null; }
      if(mkKey){
        rec.mk = SZF.ui.face(SZF.ui.pilotId(), 'smile', 44, { head: true, ring: SZF.ui.blocHex() });
        rec.mk.classList.add('szf-st-mk');
        rec.el.append(rec.mk);
      }
      rec.mkKey = mkKey;
      if(rec.mk) rec.mk.classList.add(mkSide(id));
    }
    if(rec.mask !== mask){
      rec.sr.innerHTML = done && SZF.ui && SZF.ui.stars ? SZF.ui.stars(mask, 10, { mask: true }) : '';
      rec.mask = mask;
    }
    const nm = L(d.name);
    if(rec.nm.textContent !== nm){ rec.nm.textContent = nm; rec.el.setAttribute('aria-label', nm); }
    /* 거점 배지 */
    const c = colOf[id], ck = c ? c.b + c.lv : '';
    if(c) now.add(id);
    if(rec.ck !== ck){
      rec.ck = ck;
      rec.el.classList.toggle('hascol', !!c);
      if(c){
        let pips = '';
        if(c.b !== 'relay'){ pips = '<span class="szf-st-pips">'; for(let i = 1; i <= 5; i++) pips += '<i' + (i <= c.lv ? ' class="on"' : '') + '></i>'; pips += '</span>'; }
        rec.bd.className = 'szf-st-bd k-' + c.b;
        rec.bd.innerHTML = icon(c.b, 13) + pips;
        if(!first && !prev.has(id)) hold(id);
      } else {
        rec.bd.innerHTML = '';
      }
    }
  });
  S.prevCols = now;

  /* 띠 머리 */
  for(let n = 1; n <= 8; n++){
    const bd = S.bands[n], info = safe(() => econ.sectorInfo(n), { state: 'locked' });
    if(!bd) continue;
    const sc = data.SECTORS[n - 1];
    bd.el.classList.toggle('lk', n > s.sec.open);
    bd.el.classList.toggle('soon', info.state === 'soon');
    bd.kk.textContent = t('st.sector', { n });
    bd.hn.textContent = L(sc.name);
    if(SZF.siegeUI) safe(() => SZF.siegeUI.band(n, bd.el));
    const ids = data.inSector(n);
    let have = 0;
    ids.forEach(id => { const m = s.mis[id]; have += m ? popc(m.s & 7) : 0; });
    const max = ids.length * 3;
    if(info.state === 'soon'){
      bd.hc.className = 'szf-st-hc dim';
      bd.hc.innerHTML = icon('lock', 12) + '<span>' + t('st.soon') + '</span>';
    } else {
      bd.hc.className = 'szf-st-hc' + (n > s.sec.open ? ' dim' : (have >= max && max ? ' full' : ''));
      bd.hc.innerHTML = icon(n > s.sec.open ? 'lock' : 'starf', 12) + '<span>' + have + '/' + max + '</span>';
    }
  }

  /* 섹터 문 */
  for(let n = 2; n <= 8; n++){
    const g = S.gates[n];
    if(!g) continue;
    const info = safe(() => econ.sectorInfo(n), { state: 'locked' });
    const st = info.state;
    let key = st;
    if(st === 'locked') key += '|' + info.haveStars + '|' + info.needStars + '|' + info.havePrp + '|' + info.jumpPrp + '|' + info.finaleOk + '|' + SZF.lang;
    else key += '|' + SZF.lang;
    if(g.key === key) continue;
    g.key = key;
    g.st = st;
    g.el.className = 'szf-st-gate ' + st;
    const sec = t('st.gate', { n });
    g.btn.setAttribute('aria-label', sec);
    let inner;
    if(st === 'open'){
      inner = '<span class="szf-st-gr">' + icon('check', 16) + '</span><span class="szf-st-gt">' + n + '</span>';
    } else if(st === 'ready'){
      inner = '<span class="szf-st-gr">' + icon('up', 18) + '</span><span class="szf-st-gt">' + t('st.jump') + '</span>';
    } else if(st === 'soon'){
      inner = '<span class="szf-st-gr">' + icon('lock', 15) + '</span><span class="szf-st-gt">' + t('st.soon') + '</span>';
    } else {
      const okS = info.haveStars >= info.needStars, okP = info.havePrp >= info.jumpPrp;
      inner = '<span class="szf-st-gr">' + icon('lock', 15) + '</span><span class="szf-st-gt">'
        + '<span class="szf-st-gc' + (okS ? ' ok' : '') + '">' + icon('starf', 11) + info.haveStars + '/' + info.needStars + '</span>'
        + '<span class="szf-st-gc prp' + (okP ? '' : ' no') + '">' + icon('prp', 11) + info.jumpPrp + '</span>'
        + (info.finaleOk ? '' : '<span class="szf-st-gc">' + icon('flag', 11) + '</span>')
        + '</span>';
    }
    g.btn.innerHTML = inner;
  }

  drawPaths(s, cur);
  drawBeams(s);
}

/* 길: 지나온 길 = 청록 실선, 앞길 = 흐린 점선. 섹터 사이는 문 한가운데를 지나간다 */
function drawPaths(s, cur){
  const data = SZF.data, O = data.ORDER, econ = SZF.econ;
  let ahead = '', done = '';
  S.segs = {};
  for(let i = 0; i < O.length - 1; i++){
    const a = O[i], b = O[i + 1], da = data.DEST[a], db = data.DEST[b];
    const pa = nodeU(a), pb = nodeU(b);
    const cleared = econ.stars(a) >= 1;
    let cs;
    if(da.sec === db.sec) cs = [scurve(pa, pb)];
    else { const g = gateU(db.sec); cs = [scurve(pa, g), scurve(g, pb)]; }
    S.segs[a] = cs;
    cs.forEach((c, k) => {
      /* 문 뒤쪽 조각은 그 섹터가 열렸을 때만 '지나온 길' */
      const open = k === 0 ? cleared : (cleared && s.sec.open >= db.sec);
      const str = mstr(c) + cstr(c);
      if(open) done += str; else ahead += str;
    });
  }
  S.gPa.setAttribute('d', ahead);
  while(S.gPd.firstChild) S.gPd.firstChild.remove();
  if(done){
    S.gPd.append(sv('path', { class: 'szf-st-pdg', d: done }), sv('path', { class: 'szf-st-pd', d: done }));
  }
}

/* 빔: 거점끼리 ORDER 순서로 잇는다 — 구슬을 꿴 그물 */
function drawBeams(s){
  const data = SZF.data;
  const cols = data.ORDER.filter(id => s.col.some(c => c.id === id));
  const sigB = cols.join(',');
  if(sigB === S.beamSig) return;
  S.beamSig = sigB;
  if(S.bio) S.beams.forEach(b => S.bio.unobserve(b.main));
  while(S.gBm.firstChild) S.gBm.firstChild.remove();
  while(S.defs.firstChild) S.defs.firstChild.remove();
  S.beams = [];
  for(let i = 0; i < cols.length - 1; i++){
    const a = cols[i], b = cols[i + 1];
    const A = nodeU(a), B = nodeU(b);
    const dx = B[0] - A[0], dy = B[1] - A[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
    const sign = (i % 2) ? 1 : -1, bulge = clamp(len * .22, 6, 22) * sign;
    const cx = clamp((A[0] + B[0]) / 2 + (-dy / len) * bulge, 5, 95), cy = (A[1] + B[1]) / 2 + (dx / len) * bulge;
    const d = 'M' + A[0].toFixed(2) + ' ' + A[1].toFixed(2) + 'Q' + cx.toFixed(2) + ' ' + cy.toFixed(2) + ' ' + B[0].toFixed(2) + ' ' + B[1].toFixed(2);
    const gid = 'szfStG' + i;
    const grad = sv('linearGradient', { id: gid, gradientUnits: 'userSpaceOnUse', x1: A[0], y1: A[1], x2: B[0], y2: B[1] });
    grad.append(sv('stop', { offset: '0', 'stop-color': '#FFD86B' }), sv('stop', { offset: '1', 'stop-color': '#7CE7FF' }));
    S.defs.append(grad);
    const g = sv('g', { class: 'szf-st-bm' });
    const glow = sv('path', { class: 'szf-st-bmg', d, stroke: 'url(#' + gid + ')' });
    const main = sv('path', { class: 'szf-st-bmw', d, stroke: 'url(#' + gid + ')' });
    g.append(glow, main);
    S.gBm.append(g);
    const rec = { a, b, g, main, pts: [A[0], A[1], cx, cy, B[0], B[1]] };
    S.beams.push(rec);
    if(S.bio) S.bio.observe(main); else main.classList.add('run');
  }
  applyBeamHold();
}
function applyBeamHold(flashId){
  S.beams.forEach(b => {
    const h = S.heldBeam.has(b.a) || S.heldBeam.has(b.b);
    b.g.classList.toggle('hold', h);
  });
}

/* 새 거점: 배지·빔은 fx('found')/fx('beam') 가 보여 줄 때까지 숨겨 둔다(안 불러도 몇 초 뒤엔 나온다) */
function hold(id){
  const rec = S.nodes[id];
  if(!rec || S.held.has(id)) return;
  S.held.add(id); S.heldBeam.add(id);
  rec.el.classList.add('hold');
  applyBeamHold();
  setTimeout(() => release(id), 4500);
  setTimeout(() => releaseBeams(id), 9000);
}
function release(id){
  const rec = S.nodes[id];
  if(!S.held.has(id)) return;
  S.held.delete(id);
  if(rec){
    rec.el.classList.remove('hold');
    rec.el.classList.add('rel');
    setTimeout(() => rec.el.classList.remove('rel'), 700);
  }
}
function releaseBeams(id){
  if(!S.heldBeam.has(id)) return;
  S.heldBeam.delete(id);
  applyBeamHold();
  S.beams.forEach(b => {
    if(b.a !== id && b.b !== id) return;
    b.g.classList.remove('flash'); void b.g.getBoundingClientRect(); b.g.classList.add('flash');
    setTimeout(() => b.g.classList.remove('flash'), 1200);
  });
}

/* ═══════════ 스크롤 ═══════════ */
function measure(){
  if(!S.scroller) return;
  const w = S.scroller.clientWidth;
  if(w > 0 && w !== S.w){ S.w = w; S.root.style.setProperty('--w', w + 'px'); reMk(); }
}
const unitsPx = u => u * S.w / 100;
/* 조종사 표식 자리: 기본은 메달 위. 위쪽 이웃의 이름(별·이름 줄)과 겹치면 메달 오른쪽, 그것도 안 되면 왼쪽(좌표는 폭 비례라 계산만으로 안다).
   네모 = 메달(+테) · 별/이름 줄 · 표식(44px, 둥실 5px 위로). 화면 밖으로 나가는 쪽은 고르지 않는다. */
function mkSide(id, w){
  w = w || S.w || 390;
  const data = SZF.data;
  if(!data || !data.DEST[id]) return 'u';
  const px = u => u * w / 100;
  const pos = j => { const u = nodeU(j); return [px(u[0]), px(u[1])]; };
  const [cx, cy] = pos(id);
  const m = (data.DEST[id].kind === 'boss' || data.DEST[id].kind === 'finale') ? 64 : 58;
  const cand = {
    u: [cx - 22, cy - 81, cx + 22, cy - 32],
    r: [cx + m / 2 + 2, cy - 43, cx + m / 2 + 46, cy + 6],
    l: [cx - m / 2 - 46, cy - 43, cx - m / 2 - 2, cy + 6],
    d: [cx - 22, cy + 58, cx + 22, cy + 102]                           /* 이름 아래 — 위·양옆이 모두 막힌 빽빽한 자리(첫 미션) */
  };
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const others = [];
  data.ORDER.forEach(j => {
    if(j === id) return;
    const [x, y] = pos(j), jm = (data.DEST[j].kind === 'boss' || data.DEST[j].kind === 'finale') ? 64 : 58, r = jm / 2 + 6;
    const done = S.nodes[j] && S.nodes[j].st === 'done';
    others.push([x - r, y - r, x + r, y + r]);                         /* 메달 */
    others.push([x - 54, y + (done ? 31 : 33), x + 54, y + (done ? 61 : 53)]);   /* 별·이름 */
  });
  const own = [cx - 54, cy + 31, cx + 54, cy + 48];
  const area = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  let best = 'u', bestA = Infinity;
  for(const k of ['u', 'r', 'l', 'd']){
    const c = cand[k];
    if(k !== 'u' && (c[0] < 4 || c[2] > w - 4)) continue;
    let a = hit(c, own) ? 1e6 : 0;
    others.forEach(o => { a += area(c, o); });
    if(a === 0) return k;
    if(a < bestA){ best = k; bestA = a; }
  }
  return best;      /* 어디도 깨끗하지 않으면 가장 덜 겹치는 쪽 */
}
function reMk(){
  Object.keys(S.nodes).forEach(id => {
    const mk = S.nodes[id].mk;
    if(mk){ const k = mkSide(id); mk.classList.remove('u', 'r', 'l', 'd'); mk.classList.add(k); }
  });
}
function nodeY(id){ return S.stack.offsetTop + unitsPx(nodeU(id)[1]); }
/* 아래에 떠 있는 칩 줄(수확·보급)의 윗변 — 스크롤 영역 기준 px. 칩이 없으면 0 */
function floatTop(){
  const F = SZF.ui && SZF.ui.hosts && SZF.ui.hosts.float;
  if(!F || F.hidden || !S.scroller) return 0;
  const base = S.scroller.getBoundingClientRect().top;
  let top = 0;
  for(const c of F.children){ const r = c.getBoundingClientRect(); if(r.height > 0){ const t = r.top - base; if(!top || t < top) top = t; } }
  return top;
}
function targetTop(id){
  const H = S.scroller.clientHeight, u = nodeU(id);
  let f = .58;
  if(unitsPx(u[0]) + 33 > S.w - 62) f = .65;               /* 오른쪽 끝 메신저 버튼(세로 45~58%)을 비킨다 */
  /* 표식이 이름 아래('d')에 설 때는 칩 줄에 가리지 않게 올린다 — 표식 밑변 = 메달 중심 + 102, 숨 쉴 틈 8 */
  if(H > 0 && mkSide(id) === 'd'){ const ft = floatTop(); if(ft > 110) f = Math.min(f, (ft - 110) / H); }
  return clamp(nodeY(id) - H * f, 0, Math.max(0, S.scroller.scrollHeight - H));
}
function scrollTo(top, smooth){
  if(S.tween){ cancelAnimationFrame(S.tween); S.tween = 0; }
  const from = S.scroller.scrollTop;
  if(!smooth || calm() || Math.abs(top - from) < 2){ S.scroller.scrollTop = top; return Promise.resolve(); }
  const dur = clamp(Math.abs(top - from) * .55, 320, 900), t0 = performance.now();
  return new Promise(res => {
    (function step(now){
      const k = clamp((now - t0) / dur, 0, 1);
      S.scroller.scrollTop = from + (top - from) * ease2(k);
      if(k < 1 && S.tween !== -1){ S.tween = requestAnimationFrame(step); } else { S.tween = 0; res(); }
    })(t0);
    /* 사용자가 손대면 stop() 이 tween 을 취소한다 — 약속은 풀려야 하니 상한 시간 뒤에 푼다 */
    setTimeout(res, dur + 80);
  });
}
function startNode(){
  const econ = SZF.econ, data = SZF.data;
  let id = safe(() => econ.current(), null);
  if(!id){                                                  /* 다 깼으면 가장 멀리 간 깬 곳 */
    for(let i = data.ORDER.length - 1; i >= 0; i--) if(econ.stars(data.ORDER[i]) >= 1){ id = data.ORDER[i]; break; }
  }
  return id || data.ORDER[0];
}
function place(){
  if(S.placed || !built || !S.scroller || S.scroller.clientHeight < 50) return;
  measure();
  const id = startNode();
  if(!id) return;
  S.scroller.scrollTop = targetTop(id);
  S.placed = true;
  watchSector();
}
function watchSector(){
  S.tickSec = 0;
  if(!S.scroller || !SZF.data) return;
  const mid = S.scroller.scrollTop + S.scroller.clientHeight * .5 - S.stack.offsetTop;
  const idx = Math.floor(mid / unitsPx(BH + G));
  const n = clamp(8 - idx, 1, 8);
  if(n !== S.curSec){
    S.curSec = n;
    stage.vista(SZF.data.SECTORS[n - 1].scene);
  }
}
/* 노드가 화면의 쓸 만한 자리(윗줄 아래 ~ 탭·떠 있는 버튼 위)에 있나 */
function isVisible(id){
  const r = stage.nodeRect(id), host = S.scroller.getBoundingClientRect();
  if(!r) return false;
  const cy = r.top + r.height / 2;
  return cy > host.top + 90 && cy < host.bottom - 150;
}
function ensureVisible(id){
  if(!S.nodes[id] || isVisible(id)) return Promise.resolve();
  return scrollTo(targetTop(id), true);
}

/* ═══════════ 연출 엔진 ═══════════ */
const FX = { cv: null, cx: null, list: [], raf: 0, last: 0, cap: null, rect: null, dpr: 1 };
const fxHost = () => (SZF.ui && SZF.ui.hosts && SZF.ui.hosts.fx) || null;
function fxEnsure(){
  const host = fxHost();
  if(!host) return false;
  if(!FX.cv){
    FX.cv = el('canvas', 'szf-st-cv');
    FX.cx = FX.cv.getContext('2d');
    if(!FX.cx){ FX.cv = null; return false; }
  }
  if(FX.cv.parentNode !== host) host.append(FX.cv);
  const r = FX.rect = host.getBoundingClientRect();
  const dpr = Math.min(2, root.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if(FX.cv.width !== w || FX.cv.height !== h){ FX.cv.width = w; FX.cv.height = h; }
  FX.dpr = dpr;
  return true;
}
function capOn(){
  const host = fxHost();
  if(!host || FX.cap) return;
  FX.cap = el('div', 'szf-st-cap');
  FX.cap.addEventListener('pointerdown', ev => { ev.stopPropagation(); skipAll(); });
  host.append(FX.cap);
}
function capOff(){
  if(FX.cap){ FX.cap.remove(); FX.cap = null; }
}
function skipAll(){
  FX.list.forEach(e => { if(e.skippable !== false && !e.skip){ e.skip = true; if(e.onSkip) safe(() => e.onSkip()); } });
}
function finishFx(e){
  const i = FX.list.indexOf(e);
  if(i < 0) return;
  FX.list.splice(i, 1);
  clearTimeout(e.guard);
  safe(() => e.end && e.end());
  e.res();
  if(!FX.list.some(x => x.block)) capOff();
  if(!FX.list.length) fxIdle();
}
function fxIdle(){
  if(FX.raf){ cancelAnimationFrame(FX.raf); FX.raf = 0; }
  if(FX.cv && FX.cv.parentNode) FX.cv.remove();
}
function addFx(def){
  return new Promise(res => {
    def.res = res; def.t = 0;
    if(!fxEnsure()){ res(); return; }
    FX.list.push(def);
    if(def.block) capOn();
    /* 숨은 탭에서는 rAF 가 멈춘다 — 약속이 영영 안 풀리지 않게 상한을 둔다 */
    def.guard = setTimeout(() => finishFx(def), def.dur * 1000 + 2500);
    if(!FX.raf){ FX.last = 0; FX.raf = requestAnimationFrame(loop); }
  });
}
function loop(now){
  FX.raf = 0;
  if(!FX.last) FX.last = now;
  const dt = Math.min(.05, (now - FX.last) / 1000);
  FX.last = now;
  if(!fxEnsure()){ FX.list.slice().forEach(finishFx); return; }
  const cx = FX.cx;
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.clearRect(0, 0, FX.cv.width, FX.cv.height);
  cx.setTransform(FX.dpr, 0, 0, FX.dpr, 0, 0);
  FX.list.slice().forEach(e => {
    e.t += dt * (e.skip ? 14 : 1);
    const k = clamp(e.t / e.dur, 0, 1);
    try{ e.draw(cx, k, e.t, FX.rect); }catch(err){ console.error(err); e.t = e.dur; }
    if(e.t >= e.dur) finishFx(e);
  });
  if(FX.list.length) FX.raf = requestAnimationFrame(loop);
}
/* 화면 좌표(client) → 연출 캔버스 좌표 */
const toC = (x, y) => [x - FX.rect.left, y - FX.rect.top];
function centerOf(id){
  const r = stage.nodeRect(id);
  return r ? toC(r.left + r.width / 2, r.top + r.height / 2) : null;
}
function unitToC(ux, uy){
  const sr = S.stack.getBoundingClientRect();
  return toC(sr.left + ux * S.w / 100, sr.top + uy * S.w / 100);
}
function polyStroke(cx, pts, lw, style, alpha){
  if(pts.length < 2) return;
  cx.globalAlpha = alpha; cx.strokeStyle = style; cx.lineWidth = lw; cx.lineCap = 'round'; cx.lineJoin = 'round';
  cx.beginPath(); cx.moveTo(pts[0][0], pts[0][1]);
  for(let i = 1; i < pts.length; i++) cx.lineTo(pts[i][0], pts[i][1]);
  cx.stroke();
  cx.globalAlpha = 1;
}
function glowDot(cx, x, y, r, rgb, a){
  const g = cx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
  g.addColorStop(.25, 'rgba(' + rgb + ',' + (a * .85) + ')');
  g.addColorStop(1, 'rgba(' + rgb + ',0)');
  cx.fillStyle = g;
  cx.beginPath(); cx.arc(x, y, r, 0, 6.2832); cx.fill();
}
function ring(cx, x, y, r, rgb, a, lw){
  if(a <= 0) return;
  cx.globalAlpha = a; cx.strokeStyle = 'rgb(' + rgb + ')'; cx.lineWidth = lw;
  cx.beginPath(); cx.arc(x, y, Math.max(0.1, r), 0, 6.2832); cx.stroke();
  cx.globalAlpha = 1;
}
const GOLD = '255,216,107', CY = '124,231,255';
const fadeFx = ms => wait(ms);                               /* ui.calm: 0.3초 페이드로 대체 */
function sparkBurst(n, x, y, spd, life){
  const a = [];
  for(let i = 0; i < n; i++){
    const ang = Math.random() * 6.2832, v = spd * (.4 + Math.random() * .8);
    a.push({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v - spd * .25, life: life * (.6 + Math.random() * .6), r: 1.4 + Math.random() * 2 });
  }
  return a;
}
function drawSparks(cx, parts, dt, rgb){
  cx.globalCompositeOperation = 'lighter';
  parts.forEach(p => {
    p.age = (p.age || 0) + dt;
    if(p.age >= p.life) return;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; p.vx *= (1 - 1.6 * dt);
    const a = 1 - p.age / p.life;
    cx.fillStyle = 'rgba(' + (p.rgb || rgb) + ',' + (a * .95) + ')';
    cx.beginPath(); cx.arc(p.x, p.y, p.r * (.5 + a * .7), 0, 6.2832); cx.fill();
  });
  cx.globalCompositeOperation = 'source-over';
}

/* ── 워프 ── */
function ensureCover(sceneId, hold){
  if(S.cover){
    S.cover.getAnimations({ subtree: true }).forEach(a => a.cancel());
    S.cover.remove(); S.cover = null;
  }
  const c = el('div', 'szf-st-cover'), bg = el('div', 'szf-st-cbg'), vg = el('div', 'szf-st-cvg');
  if(sceneId && SZF.data){
    const sn = SZF.data.scene(sceneId);
    bg.style.backgroundImage = 'url(' + SZF.data.full(sceneId) + '),linear-gradient(180deg,' + sn.a + ',' + sn.b + ')';
  } else {
    bg.style.backgroundImage = 'radial-gradient(ellipse at 50% 50%,#10224a,#02030a 75%)';
  }
  c.append(bg, vg);
  fxHost().append(c);
  S.cover = c; c.bg = bg;
  clearTimeout(S.coverTimer);
  /* 덮개가 영영 남아 화면을 막는 일이 없게. hold = 부른 쪽이 더 오래 붙들 때(느린 회선에서 비행을 받는 동안 — 20초에 걷히면 잠긴 지도 위에 고리만 남는다) */
  S.coverTimer = setTimeout(() => { if(S.cover === c) stage.fx('warpOff'); }, Math.max(20000, +hold || 0));
  return c;
}
function fxWarp(o){
  if(!fxHost()) return Promise.resolve();
  const dur = Math.max(.3, +o.dur || 1.2);
  const c = ensureCover(o.scene, o.hold);
  if(calm()){
    c.style.opacity = '1';
    c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    return fadeFx(300);
  }
  sfx('launch');
  const e1 = c.animate([{ opacity: 0 }, { opacity: 1, offset: .55 }, { opacity: 1 }], { duration: dur * 1000, easing: 'ease-out', fill: 'forwards' });
  const e2 = c.bg.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }], { duration: dur * 1000, easing: 'cubic-bezier(.35,0,.2,1)', fill: 'forwards' });
  const rays = [];
  for(let i = 0; i < 60; i++){
    rays.push({ a: Math.random() * 6.2832, r0: 14 + Math.random() * 50, sp: .55 + Math.random() * .6, ln: .16 + Math.random() * .34, w: .8 + Math.random() * 1.8, al: .25 + Math.random() * .7, g: Math.random() < .18 });
  }
  return addFx({ dur, block: true,
    onSkip(){ e1.playbackRate = 14; e2.playbackRate = 14; },
    draw(cx, k, tt, r){
      const W = r.width, H = r.height, mx = W / 2, my = H * .5, R = Math.hypot(W, H) * .62;
      const grow = ease(k / .78), fade = 1 - ease2((k - .8) / .2);
      cx.globalCompositeOperation = 'lighter';
      rays.forEach(q => {
        const head = q.r0 + R * grow * q.sp, tail = Math.max(q.r0, head - R * q.ln * Math.min(1, grow * 1.4));
        const ca = Math.cos(q.a), sa = Math.sin(q.a);
        cx.strokeStyle = q.g ? 'rgba(' + GOLD + ',' + (q.al * fade) + ')' : 'rgba(190,240,255,' + (q.al * fade) + ')';
        cx.lineWidth = q.w * (.6 + grow);
        cx.lineCap = 'round';
        cx.beginPath(); cx.moveTo(mx + ca * tail, my + sa * tail); cx.lineTo(mx + ca * head, my + sa * head); cx.stroke();
      });
      const gr = cx.createRadialGradient(mx, my, 0, mx, my, R * .55);
      gr.addColorStop(0, 'rgba(210,248,255,' + (.34 * Math.sin(Math.PI * clamp(k * 1.1, 0, 1)) * fade) + ')');
      gr.addColorStop(1, 'rgba(124,231,255,0)');
      cx.fillStyle = gr; cx.fillRect(0, 0, W, H);
      cx.globalCompositeOperation = 'source-over';
      const fl = .1 * Math.sin(Math.PI * clamp((k - .55) / .4, 0, 1));          /* 번쩍임 알파 .12 이하 */
      if(fl > 0){ cx.fillStyle = 'rgba(255,255,255,' + fl + ')'; cx.fillRect(0, 0, W, H); }
    },
  });
}
function fxWarpOff(){
  const c = S.cover;
  clearTimeout(S.coverTimer);
  if(!c) return Promise.resolve();
  S.cover = null;
  c.style.pointerEvents = 'none';
  const done = () => { c.remove(); };
  const ms = calm() ? 300 : 460;
  c.getAnimations({ subtree: true }).forEach(a => a.commitStyles && safe(() => a.commitStyles()));
  const a = c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'forwards' });
  if(!calm()) c.bg.animate([{ transform: 'scale(1.15)' }, { transform: 'scale(1.24)' }], { duration: ms, fill: 'forwards' });
  return new Promise(res => { a.onfinish = () => { done(); res(); }; setTimeout(() => { done(); res(); }, ms + 200); });
}

/* ── 거점 세우기 ── */
function fxFound(o){
  const id = o && o.id, rec = S.nodes[id];
  if(!rec) return Promise.resolve();
  if(calm()){ release(id); return fadeFx(300); }
  return ensureVisible(id).then(() => {
    const dur = 1.8, impact = .62;
    let hit = false, parts = [], lastT = 0;
    return addFx({ dur, block: true,
      draw(cx, k, tt, r){
        const c = centerOf(id);
        if(!c){ this.t = this.dur; return; }
        const dt = Math.max(0, tt - lastT); lastT = tt;
        if(tt < impact){
          const u = tt / impact, y = c[1] - 300 * (1 - u * u * u), x = c[0] + (1 - u) * 26;
          /* 꼬리 불꽃 */
          cx.globalCompositeOperation = 'lighter';
          for(let i = 0; i < 6; i++){
            const f = i / 6, ty = y - 10 - f * 70 * (.3 + u), tx = x - (c[0] + 26 - x) * 0 + f * 8;
            glowDot(cx, tx, ty, 11 - f * 8, f > .5 ? GOLD : CY, .5 * (1 - f) * (.4 + u));
          }
          cx.globalCompositeOperation = 'source-over';
          /* 포드 */
          cx.save(); cx.translate(x, y); cx.rotate(.16 * (1 - u));
          const g = cx.createLinearGradient(-7, 0, 7, 0);
          g.addColorStop(0, '#c9d6f0'); g.addColorStop(.5, '#ffffff'); g.addColorStop(1, '#9fb2d8');
          cx.fillStyle = g;
          cx.beginPath(); cx.moveTo(0, 12); cx.lineTo(-6.5, 2); cx.quadraticCurveTo(-7, -8, 0, -13); cx.quadraticCurveTo(7, -8, 6.5, 2); cx.closePath(); cx.fill();
          cx.fillStyle = 'rgba(255,216,107,.95)'; cx.beginPath(); cx.arc(0, -2, 2.6, 0, 6.2832); cx.fill();
          cx.restore();
        } else {
          if(!hit){
            hit = true;
            release(id);
            sfx('found');
            rec.el.classList.add('landed');
            setTimeout(() => rec.el.classList.remove('landed'), 600);
            parts = sparkBurst(22, c[0], c[1], 210, .85);
          }
          const a = tt - impact;
          /* 충격파 고리 둘 + 남는 불빛 고리 */
          ring(cx, c[0], c[1], 22 + ease(a / .7) * 86, GOLD, Math.pow(1 - clamp(a / .7, 0, 1), 1.4) * .9, 3);
          ring(cx, c[0], c[1], 22 + ease((a - .12) / .7) * 120, CY, Math.pow(1 - clamp((a - .12) / .7, 0, 1), 1.4) * .75, 2);
          const keep = 1 - ease2((a - .3) / (dur - impact - .3));
          ring(cx, c[0], c[1], 36 + Math.sin(a * 7) * 1.2, GOLD, .75 * keep, 2.4);
          cx.globalCompositeOperation = 'lighter';
          glowDot(cx, c[0], c[1], 46, GOLD, .4 * keep * (1 - clamp(a / .5, 0, 1) * .5));
          cx.globalCompositeOperation = 'source-over';
          drawSparks(cx, parts, dt, GOLD);
        }
      },
      end(){ release(id); },
    });
  });
}

/* ── 빔 ── */
function fxBeam(o){
  const a = o && o.from, b = o && o.to;
  if(!S.nodes[a] || !S.nodes[b]) return Promise.resolve();
  if(calm()){ releaseBeams(a); releaseBeams(b); return fadeFx(300); }
  return ensureVisible(b).then(() => {
    const dur = 1.25, arrive = .66;
    let landed = false;
    const rec = S.beams.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    sfx('beam');
    return addFx({ dur, block: true,
      draw(cx, k, tt){
        const ca = centerOf(a), cb = centerOf(b);
        if(!ca || !cb){ this.t = this.dur; return; }
        let P0 = ca, P1 = cb, ctrl = null;
        if(rec){
          const p = rec.pts;
          const fwd = rec.a === a;
          const A = unitToC(p[fwd ? 0 : 4], p[fwd ? 1 : 5]), B = unitToC(p[fwd ? 4 : 0], p[fwd ? 5 : 1]), C = unitToC(p[2], p[3]);
          P0 = A; P1 = B; ctrl = C;
        }
        const u = ease(tt / arrive), N = 28, pts = [];
        const pt = v => {
          if(!ctrl) return [P0[0] + (P1[0] - P0[0]) * v, P0[1] + (P1[1] - P0[1]) * v];
          const w = 1 - v;
          return [w * w * P0[0] + 2 * w * v * ctrl[0] + v * v * P1[0], w * w * P0[1] + 2 * w * v * ctrl[1] + v * v * P1[1]];
        };
        const lim = Math.max(1, Math.round(N * Math.min(1, u)));
        for(let i = 0; i <= lim; i++) pts.push(pt(i / N));
        const fade = tt < arrive ? 1 : 1 - ease2((tt - arrive) / (dur - arrive));
        const g = cx.createLinearGradient(P0[0], P0[1], P1[0], P1[1]);
        g.addColorStop(0, 'rgb(' + GOLD + ')'); g.addColorStop(1, 'rgb(' + CY + ')');
        const thick = 1 + 2.2 * Math.min(1, u);
        polyStroke(cx, pts, thick * 3.4, g, .22 * fade);
        polyStroke(cx, pts, thick, g, .95 * fade);
        const head = pts[pts.length - 1];
        cx.globalCompositeOperation = 'lighter';
        glowDot(cx, head[0], head[1], 16, tt < arrive ? GOLD : CY, .9 * fade);
        cx.globalCompositeOperation = 'source-over';
        if(tt >= arrive){
          if(!landed){ landed = true; releaseBeams(a); releaseBeams(b); sfx('coin'); }
          const q = (tt - arrive) / (dur - arrive);
          ring(cx, P1[0], P1[1], 18 + ease(q) * 48, CY, (1 - q) * .8, 2.4);
        }
      },
      end(){ releaseBeams(a); releaseBeams(b); },
    });
  });
}

/* ── 작은 입자 터짐 ── (x,y = 화면(client) 좌표) */
function fxBurst(o){
  o = o || {};
  if(calm() || !fxHost()) return Promise.resolve();
  const n = clamp(o.n || 14, 3, 40), rgb = hex2rgb(o.color) || GOLD;
  let parts = null, lastT = 0;
  return addFx({ dur: .9, block: false,
    draw(cx, k, tt){
      if(!parts){
        const p = toC(+o.x || 0, +o.y || 0);
        parts = sparkBurst(n, p[0], p[1], 150, .7);
        parts.forEach(q => { q.rgb = rgb; });
      }
      const dt = Math.max(0, tt - lastT); lastT = tt;
      drawSparks(cx, parts, dt, rgb);
    } });
}
function hex2rgb(c){
  if(!c) return null;
  if(typeof c === 'string' && c[0] === '#'){
    let h = c.slice(1);
    if(h.length === 3) h = h.split('').map(x => x + x).join('');
    if(h.length === 6) return parseInt(h.slice(0, 2), 16) + ',' + parseInt(h.slice(2, 4), 16) + ',' + parseInt(h.slice(4, 6), 16);
  }
  const m = /(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(String(c));
  return m ? m[1] + ',' + m[2] + ',' + m[3] : null;
}

/* ── 섹터 완주: 띠가 밝아지고 구슬 사슬이 끝에서 끝까지 켜진다 ── */
function fxSector(o){
  const n = (o && o.n) | 0, band = S.bands[n];
  const ids = SZF.data ? SZF.data.inSector(n) : [];
  if(!band || !ids.length) return Promise.resolve();
  if(calm()) return fadeFx(300);
  const mid = ids[Math.floor(ids.length / 2)];
  return scrollTo(clamp(S.stack.offsetTop + unitsPx(bandTop(n) + BH * .555) - S.scroller.clientHeight * .43, 0, 1e9), true).then(() => {
    const T0 = .35, STEP = .3, dur = T0 + ids.length * STEP + .9;
    let sparks = [], lastT = 0, lastLit = 0;
    band.el.classList.add('lit');
    setTimeout(() => band.el.classList.remove('lit'), 3000);
    sfx('beam');
    return addFx({ dur, block: true,
      end(){ band.el.classList.remove('lit'); },
      draw(cx, k, tt){
        const dt = Math.max(0, tt - lastT); lastT = tt;
        const lit = clamp(Math.floor((tt - T0) / STEP) + 1, 0, ids.length);
        for(; lastLit < lit; lastLit++){
          const c = centerOf(ids[lastLit]);
          if(c) sparks = sparks.concat(sparkBurst(9, c[0], c[1], 120, .6));
          sfx(lastLit === ids.length - 1 ? 'star3' : 'star1');
        }
        const fin = tt > T0 + ids.length * STEP ? 1 - ease2((tt - T0 - ids.length * STEP) / .9) : 1;
        /* 사슬: 켜진 목적지를 잇는 실제 길을 따라 */
        let line = [];
        for(let i = 0; i < lit; i++){
          const c = centerOf(ids[i]);
          if(!c) continue;
          if(i > 0){
            const segs = S.segs[ids[i - 1]];
            const frac = i === lit - 1 ? ease2(((tt - T0) - (i - 1) * STEP) / STEP + .15) : 1;
            if(segs && segs.length === 1){
              const n2 = 18, up = Math.round(n2 * clamp(frac, 0, 1));
              for(let j = 1; j <= up; j++){ const p = cubicPt(segs[0], j / n2); line.push(unitToC(p[0], p[1])); }
            } else line.push(c);
          } else line.push(c);
        }
        const g = cx.createLinearGradient(0, 0, 0, FX.rect.height);
        g.addColorStop(0, 'rgb(' + CY + ')'); g.addColorStop(1, 'rgb(' + GOLD + ')');
        cx.globalCompositeOperation = 'lighter';
        polyStroke(cx, line, 10, g, .2 * fin);
        polyStroke(cx, line, 3.2, g, .95 * fin);
        for(let i = 0; i < lit; i++){
          const c = centerOf(ids[i]);
          if(!c) continue;
          const age = tt - (T0 + i * STEP);
          glowDot(cx, c[0], c[1], 34, i % 2 ? CY : GOLD, .5 * fin);
          if(age < .6) ring(cx, c[0], c[1], 22 + ease(age / .6) * 54, GOLD, (1 - age / .6) * .85, 2.6);
        }
        cx.globalCompositeOperation = 'source-over';
        drawSparks(cx, sparks, dt, GOLD);
      } });
  });
}

/* ═══════════ 공개 API ═══════════ */
function hasSz(el){ return el && el.clientHeight > 0; }
const stage = SZF.stage = {
  mount(host){
    if(S.host) return;
    S.host = host || (SZF.ui && SZF.ui.hosts && SZF.ui.hosts.stage);
    if(!S.host || !SZF.data) return;
    build();
    if(!built) return;
    S.host.append(S.root);
    measure();
    update(true);
    /* 폭이 바뀌면 --w 만 고친다 — 좌표는 폭에 비례하는 단위라 다시 그릴 것이 없다 */
    if('ResizeObserver' in root){
      S.ro = new ResizeObserver(() => { measure(); if(!S.placed) place(); });
      S.ro.observe(S.scroller);
    } else root.addEventListener('resize', () => { measure(); });
    requestAnimationFrame(() => requestAnimationFrame(() => { measure(); place(); }));
    if(SZF.on){
      SZF.on('save', () => update(false));
      SZF.on('lang', () => update(true));
    }
    S.curSec = 0;
  },
  show(what){
    if(!built) return;
    const on = what === 'map';
    S.off = !on;
    S.root.classList.toggle('off', !on);
    if(on){ measure(); place(); update(false); }
  },
  refresh(){ if(built){ measure(); update(true); } },
  focus(id, o){
    if(!built || !S.nodes[id]) return Promise.resolve();
    if(!hasSz(S.scroller)){ S.pending = id; return Promise.resolve(); }
    measure();
    S.placed = true;
    return scrollTo(targetTop(id), !!(o && o.smooth));
  },
  onNode(fn){ if(typeof fn === 'function') nodeFns.push(fn); return () => { const i = nodeFns.indexOf(fn); if(i >= 0) nodeFns.splice(i, 1); }; },
  onGate(fn){ if(typeof fn === 'function') gateFns.push(fn); return () => { const i = gateFns.indexOf(fn); if(i >= 0) gateFns.splice(i, 1); }; },
  nodeRect(id){
    const rec = S.nodes[id];
    return rec && rec.el.isConnected ? rec.med.getBoundingClientRect() : null;
  },
  /* 오는 빛(72-traces) 연결부 — 지도 위 SVG 한 겹 · 내 표식이 선 목적지 · 두 목적지 사이 길(좌표 단위) · 도착 맥박 */
  lightLayer(){
    if(!built || !S.svg) return null;
    if(!S.gLt){ S.gLt = sv('g', { class: 'szf-st-lights' }); S.svg.append(S.gLt); }
    return S.gLt;
  },
  markerSide(id, w){ return mkSide(id, w); },
  markerId(){
    const O = SZF.data.ORDER; let last = null;
    for(let i = 0; i < O.length; i++){ const r = S.nodes[O[i]]; if(r && r.st === 'cur') return O[i]; if(r && r.st === 'done') last = O[i]; }
    return last;
  },
  /* a → b 로 가는 길을 따라 u(0~1)에 놓인 점 [x, y] 를 돌려주는 함수. 길이 없으면 null */
  route(a, b){
    const O = SZF.data.ORDER, i = O.indexOf(a), j = O.indexOf(b);
    if(i < 0 || j < 0 || i === j || !S.segs) return null;
    const lo = Math.min(i, j), hi = Math.max(i, j);
    let pts = [];
    for(let k = lo; k < hi; k++){ (S.segs[O[k]] || []).forEach(c => { for(let s = (pts.length ? 1 : 0); s <= 12; s++) pts.push(cubicPt(c, s / 12)); }); }
    if(pts.length < 2) return null;
    if(i > j) pts.reverse();
    const cum = [0];
    for(let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const tot = cum[cum.length - 1] || 1;
    return u => {
      const d = clamp(u, 0, 1) * tot; let k = 1;
      while(k < cum.length - 1 && cum[k] < d) k++;
      const f = (d - cum[k - 1]) / ((cum[k] - cum[k - 1]) || 1);
      return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * f, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * f];
    };
  },
  pulse(id){
    const rec = S.nodes[id];
    if(!rec) return;
    rec.el.classList.remove('lpulse'); void rec.el.offsetWidth; rec.el.classList.add('lpulse');
    setTimeout(() => rec.el.classList.remove('lpulse'), 1500);
  },
  /* 와이드 화면 양옆 배경을 그 장면으로 */
  vista(sceneId){
    if(!sceneId || !SZF.data || !SZF.ui || !SZF.ui.wideScene) return;
    safe(() => SZF.ui.wideScene(SZF.data.full(sceneId)));
  },
  fx(name, opts){
    opts = opts || {};
    let p;
    try{
      switch(name){
        case 'warp': p = fxWarp(opts); break;
        case 'warpOff': p = fxWarpOff(); break;
        case 'found': p = fxFound(opts); break;
        case 'beam': p = fxBeam(opts); break;
        case 'burst': p = fxBurst(opts); break;
        case 'sector': p = fxSector(opts); break;
        default: p = Promise.resolve();
      }
    }catch(e){ console.error(e); p = Promise.resolve(); }
    return Promise.resolve(p).catch(e => { console.error(e); });
  },
};
})();
