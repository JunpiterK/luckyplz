/* 개척지 놀이 — 황금 수확(Golden Vine). 전역 SZF.opGold.
   덩굴 하나 + 열매 7개 + 빛 한 점. 빛이 열매에 닿을 때 톡 — 정확할수록 풍작이 길다(최대 12시간). 자동 단추가 늘 있다.
   규칙(판 · 창 · 점수 · 풍작 등급)은 SZFO.gold(38-opgold-logic)·SZFO.bump(36)가 하고 저장은 SZF.outpostOps.gold 가 한다.
   이 화면은 보여 주고 입력만 보낸다. 놀이 시계(Q.t)는 보이는 rAF 프레임에서만 가고 한 프레임 0.05초를 넘는 몫은 버린다.
   누름·키 처리기는 그 순간의 Q.t 를 읽는다(event.timeStamp 가 아니다). 화면 흔들림 없음. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui || !SZF.opHand){ return; }
const D = document;
const ui = SZF.ui;
const H = SZF.opHand;
const t = (k, v) => SZF.t(k, v);
const clamp = H.clamp, el = H.el, ic = H.ic;

if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'op.gd.title':'황금 수확', 'op.gd.tip':'빛이 열매에 닿을 때 톡', 'op.gd.auto':'자동', 'op.gd.res':'풍작', 'op.gd.grow':'성장 ×{m}',
    'op.gd.rate':'생산 +{p}%', 'op.gd.hours':'{h}시간', 'op.gd.ok':'확인' },
  en:{ 'op.gd.title':'Golden Vine', 'op.gd.tip':'Tap when the light hits a fruit', 'op.gd.auto':'Auto', 'op.gd.res':'Bumper crop', 'op.gd.grow':'Growth ×{m}',
    'op.gd.rate':'Output +{p}%', 'op.gd.hours':'{h}h', 'op.gd.ok':'OK' }
});

const AUTO_SECS = 2.4;
const FRUIT_K = 1.2;                           /* 열매 그림 지름 = 1.2 × 따는 반경(이하, 설계서 5.3) */
const PERF_COL = '#ffd86b', GOOD_COL = '#cfd8ff', MISS_COL = '#8892a6';
const Gd = () => root.SZFO && root.SZFO.gold;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/* 선분 ab 와 원(c, r) 이 만나는가 — 가장 가까운 점까지의 거리 */
function segHits(a, b, c, r){
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  const k = L2 > 0 ? clamp(((c.x - a.x) * dx + (c.y - a.y) * dy) / L2, 0, 1) : 0;
  return Math.hypot(a.x + dx * k - c.x, a.y + dy * k - c.y) <= r;
}
const ease = u => u * u * (3 - 2 * u);

let live = null;

function open(id, o){
  o = o || {};
  if(live) return live.handle;
  const none = { close(){ return Promise.resolve(); } };
  const ops = SZF.outpostOps, Z = root.SZFO;
  if(!ops || !Z || !ops.gold || !Gd()) return none;
  const G = Gd(), TB = G.TABLE;
  let v = null, gv = null;
  try{ v = ops.view(id); gv = ops.gold.view(id); }catch(e){ console.error(e); }
  if(!v || !gv) return none;
  const r0 = ops.gold.start(id);
  if(!r0 || !r0.ok){ H.deny(r0 && r0.why); return none; }
  const first = !!r0.first;
  const plan = G.make(r0.seed, { first });
  const n = plan.n;

  const L = ui.screen({ cls: 'szf-hs-layer', onClose: () => closed() });
  const Q = live = { id, L, v, plan, first, handle: { close(){ L.close(); return L.closed.then(() => {}); } }, timers: [], ro: null, raf: 0, last: 0,
    phase: 'play', t: 0, act: 0, res: [], auto: false, bt: 0, bk: 1, endAt: -1, own: false, streak: 0, ptrs: new Map(), wide: false,
    geo: null, lastRes: null, openAct: -1, gx: 0, gy: 0, ghostOn: false };
  const T = (fn, ms) => { const h = setTimeout(() => { if(live === Q) fn(); }, ms); Q.timers.push(h); return h; };

  const sh = H.shell(L, id, v, 'szf-hs-gd');
  const R = sh.root, wrap = sh.wrap;
  const head = el('header', 'hs-head');
  const ttl = el('div', 'gd-ttl', ic('gold', 22) + '<b></b>'); ttl.querySelector('b').textContent = t('op.gd.title');
  const pips = el('div', 'gd-pips'); pips.setAttribute('aria-hidden', 'true');
  for(let i = 0; i < n; i++) pips.append(el('i', 'pp'));
  head.append(ttl, pips, H.xBtn(() => L.close()));
  const fld = el('div', 'gd-field');
  const NS = 'http://www.w3.org/2000/svg';
  const svg = D.createElementNS(NS, 'svg'); svg.setAttribute('class', 'gd-svg'); svg.setAttribute('aria-hidden', 'true');
  const vineOut = D.createElementNS(NS, 'path'), vineIn = D.createElementNS(NS, 'path'), lit = D.createElementNS(NS, 'path'), tail = D.createElementNS(NS, 'path');
  vineOut.setAttribute('class', 'gd-vo'); vineIn.setAttribute('class', 'gd-vi'); lit.setAttribute('class', 'gd-lit'); tail.setAttribute('class', 'gd-tail');
  const defs = D.createElementNS(NS, 'defs');
  defs.innerHTML = '<radialGradient id="szfGdGlow"><stop offset="0" stop-color="#fff3b0" stop-opacity=".95"/><stop offset=".38" stop-color="#ffd24d" stop-opacity=".55"/><stop offset="1" stop-color="#ffb320" stop-opacity="0"/></radialGradient>';
  const bead = D.createElementNS(NS, 'circle'); bead.setAttribute('class', 'gd-bead'); bead.setAttribute('r', '22');
  const beadCore = D.createElementNS(NS, 'circle'); beadCore.setAttribute('class', 'gd-bc'); beadCore.setAttribute('r', '8');
  const beadG = D.createElementNS(NS, 'g'); beadG.setAttribute('class', 'gd-beadg'); beadG.append(tail, bead, beadCore);
  svg.append(defs, vineOut, vineIn, lit, beadG);
  fld.append(svg);
  const frs = [];
  for(let i = 0; i < n; i++){
    const f = el('div', 'gd-fr wait');
    f.append(el('i', 'gd-halo'), el('i', 'gd-orb'));
    fld.append(f); frs.push(f);
  }
  const tip = el('div', 'gd-tip'); tip.textContent = t('op.gd.tip');
  const foot = el('footer', 'hs-foot gd-foot');
  const autoB = H.btn('cy', 'auto', t('op.gd.auto'), () => doAuto()); autoB.classList.add('hs-auto');
  foot.append(autoB);
  wrap.append(head, fld, tip, foot);
  const res = el('div', 'hs-res'); res.hidden = true; R.append(res);
  const fxHost = el('div', 'gd-fxh'); R.append(fxHost);
  Q.fx = H.mkFx(fxHost);
  Q.fg = first ? H.finger(fld) : null;

  /* ───── 크기와 자리 ───── */
  function fit(){
    if(live !== Q) return;
    const s = H.size(L);
    if(!!s.wide !== Q.wide) Q.ptrs.clear();                                /* 판이 눕거나 서면 열매 자리가 바뀐다 — 옛 자리에 눌려 있던 손가락은 버린다 */
    Q.wide = !!s.wide;
    R.classList.toggle('wide', Q.wide);
    layout();
    if(Q.fx) Q.fx.resize();
  }
  function layout(){
    const fr = fld.getBoundingClientRect();
    const fw = Math.max(1, fr.width), fh = Math.max(1, fr.height);
    const rr = Math.max(TB.rMinPx, TB.r * Math.min(fw, fh));
    const map = (x, y) => Q.wide ? { x: (1 - y) * fw, y: x * fh } : { x: x * fw, y: y * fh };
    const pts = plan.pts.map(p => map(p.x, p.y));
    Q.geo = { fw, fh, r: rr, pts, map, root: map(TB.root[0], TB.root[1]) };
    svg.setAttribute('viewBox', '0 0 ' + fw.toFixed(1) + ' ' + fh.toFixed(1));
    const all = [Q.geo.root].concat(pts);
    const d = all.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('');
    /* 마지막 열매 위로 조금 더 — 빛이 빠져나가는 가지 */
    const lastP = pts[n - 1], prev = pts[n - 2];
    const ex = { x: lastP.x + (lastP.x - prev.x) * .35, y: lastP.y + (lastP.y - prev.y) * .35 };
    const dd = d + 'L' + ex.x.toFixed(1) + ' ' + ex.y.toFixed(1);
    vineOut.setAttribute('d', dd); vineIn.setAttribute('d', dd);
    const sz = rr * FRUIT_K;
    frs.forEach((f, i) => {
      f.style.width = f.style.height = sz.toFixed(1) + 'px';
      f.style.left = (pts[i].x - sz / 2).toFixed(1) + 'px'; f.style.top = (pts[i].y - sz / 2).toFixed(1) + 'px';
      f.style.setProperty('--gd-r', rr.toFixed(1) + 'px');
    });
    renderBead();
  }
  /* 화면(CSS px) 좌표 — 검수 대본이 박자를 맞추는 데 쓴다 */
  function pxList(){
    const fr = fld.getBoundingClientRect(), g = Q.geo;
    return g.pts.map(p => ({ x: fr.left + p.x, y: fr.top + p.y, r: g.r }));
  }
  function fxPos(i){
    const fr = fld.getBoundingClientRect(), fh = fxHost.getBoundingClientRect(), p = Q.geo.pts[i];
    return { x: fr.left - fh.left + p.x, y: fr.top - fh.top + p.y };
  }

  /* ───── 그리기 ───── */
  function renderBead(){
    if(!Q.geo) return;
    const tb = Q.auto ? Q.bt : Q.t;
    const b = G.bead(plan, tb), m = Q.geo.map(b.x, b.y);
    bead.setAttribute('cx', m.x.toFixed(1)); bead.setAttribute('cy', m.y.toFixed(1));
    beadCore.setAttribute('cx', m.x.toFixed(1)); beadCore.setAttribute('cy', m.y.toFixed(1));
    let d = '';
    for(let k = 4; k >= 0; k--){                                          /* 짧은 꼬리 — 0.18초어치 */
      const tk = Math.max(0, tb - k * .045 * (Q.auto ? Q.bk : 1)), q = G.bead(plan, tk), mm = Q.geo.map(q.x, q.y);
      d += (d ? 'L' : 'M') + mm.x.toFixed(1) + ' ' + mm.y.toFixed(1);
    }
    tail.setAttribute('d', d);
    /* 빛이 지나온 덩굴 — 뿌리부터 지나친 마디 + 지금 빛의 자리까지 금빛 */
    const V = [Q.geo.root].concat(Q.geo.pts), upto = Math.min(b.seg, n);
    let ld = '';
    for(let k = 0; k <= upto; k++) ld += (k ? 'L' : 'M') + V[k].x.toFixed(1) + ' ' + V[k].y.toFixed(1);
    if(b.seg < n) ld += 'L' + m.x.toFixed(1) + ' ' + m.y.toFixed(1);
    lit.setAttribute('d', ld);
  }
  function paintFruits(){
    const winOpen = Q.phase === 'play' && Q.act < n && G.quality(plan, Q.act, Q.t) !== null;
    frs.forEach((f, i) => {
      if(i < Q.act){ if(!f.classList.contains('gone')){ f.classList.remove('wait', 'act', 'open'); f.classList.add('gone'); } return; }
      const a = i === Q.act && Q.phase !== 'result';
      f.classList.toggle('act', a); f.classList.toggle('wait', !a); f.classList.toggle('open', a && winOpen);
    });
    fld.classList.toggle('end', Q.act >= n || Q.phase === 'result');       /* 마지막 열매가 정해지면 빛은 스르르 꺼진다 */
    [].forEach.call(pips.children, (p, i) => {
      const r = Q.res[i];
      p.className = 'pp' + (r ? ' ' + r.k : '') + (!r && i === Q.act && Q.phase !== 'result' ? ' cur' : '');
    });
  }

  /* ───── 따기 ───── */
  function wobble(i){
    const f = frs[i]; if(!f || ui.calm || !f.animate) return;
    f.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-9deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'rotate(0)' }], { duration: 260 });
    H.sfx('opHPop');
  }
  function resolve(i, qr, src){
    if(Q.phase === 'result' || i !== Q.act || i >= n) return false;
    Q.res[i] = { q: qr.q, k: qr.k };
    Q.act = i + 1;
    if(src === 'own'){ Q.own = true; if(Q.fg){ Q.fg.destroy(); Q.fg = null; } }
    const c = fxPos(i);
    const f = frs[i];
    if(qr.k === 'perfect'){
      H.sfx('opHPick' + clamp(Q.streak + 1, 1, 8)); Q.streak++; H.hap(10);
      Q.fx.burst(c.x, c.y, 'glint', 10, { v0: 40, v1: 150 }); Q.fx.burst(c.x, c.y, 'coin', 6, { v0: 40, v1: 130, up: 70 }); Q.fx.ring(c.x, c.y, PERF_COL, Q.geo.r * 1.5);
      if(f) f.dataset.k = 'perfect';
    } else if(qr.k === 'good'){
      Q.streak = 0; H.sfx('opHPop'); H.hap(5);
      Q.fx.burst(c.x, c.y, 'spark', 5, { v0: 30, v1: 90 }); Q.fx.ring(c.x, c.y, GOOD_COL, Q.geo.r);
      if(f) f.dataset.k = 'good';
    } else {
      Q.streak = 0; H.sfx('opHPlant');
      Q.fx.burst(c.x, c.y, 'dust', 4, { v0: 14, v1: 46 });
      if(f) f.dataset.k = 'miss';
    }
    paintFruits();
    if(Q.act >= n && Q.endAt < 0) Q.endAt = Q.t + (Q.auto ? .5 : .8);
    return true;
  }
  function tryPick(src){
    if(Q.phase !== 'play' || Q.act >= n) return;
    const qr = G.quality(plan, Q.act, Q.t);
    if(!qr){ wobble(Q.act); return; }
    resolve(Q.act, qr, 'own');
  }
  const centerOf = i => Q.geo.pts[i];
  function relOf(ev){ const r = fld.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
  function onDown(ev){
    if(Q.phase !== 'play') return;
    if(ev.button != null && ev.button > 0 && ev.pointerType === 'mouse') return;
    ev.preventDefault();
    try{ fld.setPointerCapture(ev.pointerId); }catch(_){}
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    const p = relOf(ev);
    Q.ptrs.set(ev.pointerId, p);
    if(Q.act < n && dist(p, centerOf(Q.act)) <= Q.geo.r) tryPick('down');
  }
  function onMove(ev){
    const last = Q.ptrs.get(ev.pointerId);
    if(!last || Q.phase !== 'play') return;
    ev.preventDefault();
    const list = (ev.getCoalescedEvents && ev.getCoalescedEvents().length) ? ev.getCoalescedEvents() : [ev];
    let a = last;
    for(let k = 0; k < list.length; k++){
      const b = relOf(list[k]);
      if(Q.phase === 'play' && Q.act < n){
        const c = centerOf(Q.act), r = Q.geo.r;
        if(dist(a, c) > r && segHits(a, b, c, r)) tryPick('move');       /* 반경 밖에서 안으로 들어왔다 */
      }
      a = b;
    }
    Q.ptrs.set(ev.pointerId, a);
  }
  function onUp(ev){
    Q.ptrs.delete(ev.pointerId);
    try{ fld.releasePointerCapture(ev.pointerId); }catch(_){}
  }
  fld.addEventListener('pointerdown', onDown);
  fld.addEventListener('pointermove', onMove);
  fld.addEventListener('pointerup', onUp);
  fld.addEventListener('pointercancel', onUp);
  fld.addEventListener('contextmenu', ev => ev.preventDefault());
  function onKey(ev){
    if(ev.key !== ' ' && ev.key !== 'Enter' && ev.key !== 'Spacebar') return;
    if(ev.repeat) return;
    const tg = ev.target;
    if(tg && tg.closest && tg.closest('button,a,input,textarea,select,[role=button]')) return;     /* 초점이 단추·링크에 있으면 그 단추의 몫 */
    if(Q.phase !== 'play') return;
    ev.preventDefault();
    tryPick('key');
  }
  D.addEventListener('keydown', onKey);

  /* ───── 시계 ───── */
  function advance(dt){
    if(Q.phase === 'auto'){
      Q.bt += dt * Q.bk; Q.t += dt;
      while(Q.act < n && Q.bt >= plan.at[Q.act]) resolve(Q.act, { q: 1, k: 'perfect' }, 'auto');
      if(Q.endAt >= 0 && Q.t >= Q.endAt) finish(true);
      return;
    }
    Q.t += dt;
    /* 지나간 열매는 스스로 터진다(놓침) */
    while(Q.act < n && G.due(plan, Q.act, Q.t)) resolve(Q.act, { q: TB.qMiss, k: 'miss' }, 'due');
    if(Q.act < n){
      /* 손가락이 이미 올라가 있는 채로 창이 열리면 그 순간 가장자리 등급으로 끝난다 */
      if(G.quality(plan, Q.act, Q.t) !== null){
        const c = centerOf(Q.act);
        let rest = false; Q.ptrs.forEach(p => { if(dist(p, c) <= Q.geo.r) rest = true; });
        if(rest) resolve(Q.act, { q: TB.qEdge, k: 'good' }, 'own');
      }
      /* 첫 판의 첫 열매 — 시범: 빛이 닿는 순간 유령 손가락이 톡 눌러 완벽으로 터뜨린다 */
      if(Q.first && !Q.own && Q.act === 0 && Q.t >= plan.at[0]) resolve(0, { q: 1, k: 'perfect' }, 'ghost');
    }
    if(Q.endAt >= 0 && Q.t >= Q.endAt) finish(false);
  }
  function renderGhost(dt){
    const g = Q.fg;
    if(!g) return;
    const act = Q.act, show = Q.phase === 'play' && act < n && (act > 0 || Q.t >= plan.at[0] - 1.15);
    if(!show){ g.el.hidden = true; g.el.style.opacity = 0; Q.ghostOn = false; return; }
    const c = Q.geo.pts[act];
    let tx = c.x, ty = c.y, sc = 1;
    if(act === 0){
      const u = ease(clamp((Q.t - (plan.at[0] - 1.15)) / .9, 0, 1));
      tx = c.x + 30 * (1 - u); ty = c.y + 46 * (1 - u);
      if(Q.t >= plan.at[0] - .06) sc = .84;
    } else if(!ui.calm){
      ty = c.y + 14 + Math.sin(Q.t * 4.2) * 3;
    } else ty = c.y + 14;
    if(ui.calm){ tx = c.x; ty = c.y + (act === 0 ? 0 : 14); sc = 1; }
    if(!Q.ghostOn){ Q.gx = tx; Q.gy = ty; Q.ghostOn = true; }
    else { const k = ui.calm ? 1 : Math.min(1, dt * 9); Q.gx += (tx - Q.gx) * k; Q.gy += (ty - Q.gy) * k; }
    g.el.hidden = false; g.el.style.transition = 'none'; g.el.style.opacity = 1;
    g.el.style.transform = 'translate(' + Math.round(Q.gx - 20) + 'px,' + Math.round(Q.gy - 5) + 'px) scale(' + sc + ')';
  }
  function frame(ts){
    Q.raf = 0;
    if(live !== Q) return;
    const dt = Math.min(.05, Math.max(0, (ts - Q.last) / 1000)); Q.last = ts;
    if(Q.phase !== 'result'){
      if(!D.hidden) advance(dt);
      if(live !== Q) return;
      if(Q.phase !== 'result'){ renderBead(); paintFruits(); renderGhost(dt); }
    }
    if(Q.phase !== 'result') Q.raf = requestAnimationFrame(frame);
  }
  function startLoop(){ if(Q.raf) return; Q.last = performance.now(); Q.raf = requestAnimationFrame(frame); }

  /* ───── 자동 ───── */
  function doAuto(){
    if(Q.phase !== 'play') return;
    Q.phase = 'auto'; Q.auto = true;
    if(Q.fg){ Q.fg.destroy(); Q.fg = null; }
    autoB.disabled = true;
    Q.bt = Math.max(0, Q.t);
    Q.bk = Math.max(1, (plan.at[n - 1] + .1 - Q.bt) / AUTO_SECS);
    H.sfx('opHPop');
    if(Q.act >= n && Q.endAt < 0) Q.endAt = Q.t + .3;
  }

  /* ───── 끝 ───── */
  function finish(auto){
    if(Q.phase === 'result') return;
    Q.phase = 'result';
    if(Q.raf){ cancelAnimationFrame(Q.raf); Q.raf = 0; }
    if(Q.fg){ Q.fg.destroy(); Q.fg = null; }
    const sc = auto ? 0 : G.score(plan, Q.res.map(r => r.q));
    Q.score = sc;
    let d = null;
    try{ d = ops.gold.done(id, { score: sc, auto: !!auto }); }catch(e){ console.error(e); }
    if(!(d && d.ok)){ Q.lastRes = null; T(() => L.close(), 0); return; }      /* 온실이 사라졌다 — 없는 결과를 보여 주지 않고 조용히 닫는다 */
    Q.lastRes = Object.assign({ score: sc, auto: !!auto }, d);
    paintFruits();
    showResult(d, sc, !!auto);
  }
  function showResult(d, sc, auto){
    res.innerHTML = '';
    res.className = 'hs-res';
    const eff = d.eff || {};
    const card = el('div', 'hs-card gd-card');
    const top = el('div', 'gd-rt');
    const lab = el('div', 'gd-rl', ic('gold', 26) + '<b></b>'); lab.querySelector('b').textContent = t('op.gd.res');
    top.append(lab);
    const stars = G.stars(sc);
    const row = el('div', 'gd-stars');
    if(!auto){ for(let i = 0; i < 3; i++) row.append(el('i', 'st' + (i < stars ? ' on' : ''), ic('gold', 26))); top.append(row); }
    const chips = el('div', 'gd-chips');
    /* 낱말은 본문 글꼴로, 숫자만 숫자 글꼴(.szf-num)로 — 숫자 글꼴이 한글·가나에 씌면 글자 사이가 벌어진다 */
    const chip = (cls, key, num, vars) => {
      const c = el('span', 'gd-chip ' + cls), w = el('span', 'gd-ct'), full = t(key, vars), ns = String(num), at = full.indexOf(ns);
      if(at < 0){ w.append(D.createTextNode(full)); }
      else {
        if(at) w.append(D.createTextNode(full.slice(0, at)));
        const nb = el('b', 'szf-num'); nb.textContent = ns; w.append(nb);
        if(at + ns.length < full.length) w.append(D.createTextNode(full.slice(at + ns.length)));
      }
      c.append(w); chips.append(c); return c;
    };
    chip('gr', 'op.gd.grow', (+eff.grow || 1).toFixed(2), { m: (+eff.grow || 1).toFixed(2) });
    const pct = Math.round(100 * (+eff.pct || 0));                          /* 실제로 늘어난 생산 비율 — 상한에 눌린 땅은 1% 미만이라 칩이 없다 */
    if(pct >= 1) chip('rt', 'op.gd.rate', pct, { p: pct });
    const h = Math.max(1, Math.ceil(((+eff.endMs || 0) - SZF.now()) / 3600000));
    chip('hr', 'op.gd.hours', h, { h });
    if(d.dat > 0) chips.append(el('span', 'gd-chip dt', ic('dat', 18) + '<b class="szf-num">+' + (d.dat | 0) + '</b>'));
    const rrow = el('div', 'hs-rrow');
    const okb = H.btn('gold', 'check', t('op.gd.ok'), () => L.close()); okb.classList.add('hs-ok');
    rrow.append(okb);
    card.append(top, chips, rrow);
    res.append(card);
    res.hidden = false;
    autoB.style.visibility = 'hidden'; tip.style.visibility = 'hidden';
    if(card.animate && !ui.calm) card.animate([{ transform: 'translateY(26px) scale(.92)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.3,1.3,.5,1)' });
    H.sfxOp(stars >= 3 && !auto ? 'opBal' : 'opDone'); H.hap(stars >= 3 && !auto ? [20, 40, 30] : 14);
    const fh = fxHost.getBoundingClientRect(), cr = lab.getBoundingClientRect();
    const X = cr.left - fh.left + 24, Y = cr.top - fh.top + cr.height / 2;
    T(() => { Q.fx.burst(X, Y, 'glint', 12, { v0: 40, v1: 150 }); Q.fx.ring(X, Y, PERF_COL, 56); if(stars >= 3 && !auto) Q.fx.burst(X, Y, 'coin', 8, { v0: 50, v1: 150, up: 80 }); }, 200);
    if(!auto) [].forEach.call(row.children, (st, i) => { if(i < stars) T(() => { H.pop(st, 1.5); H.pick(i * 2); }, 320 + i * 200); });
  }

  /* ───── 시작 ───── */
  try{ const a = D.activeElement; if(a && a !== D.body && L.body.contains(a) && a.blur) a.blur(); }catch(_){}
  fit();
  paintFruits();
  if(root.ResizeObserver){ Q.ro = new root.ResizeObserver(fit); Q.ro.observe(L.body); }
  const onVis = () => { Q.last = performance.now(); if(D.hidden) Q.ptrs.clear(); if(!D.hidden && Q.phase !== 'result'){ fit(); startLoop(); } };
  D.addEventListener('visibilitychange', onVis);
  Q.stateOf = stateOf;
  startLoop();
  return Q.handle;

  function closed(){
    const q = live; if(!q) return;
    live = null;
    q.timers.forEach(clearTimeout); q.timers.forEach(clearInterval);
    if(q.raf) cancelAnimationFrame(q.raf);
    if(q.ro){ try{ q.ro.disconnect(); }catch(_){} }
    D.removeEventListener('keydown', onKey);
    D.removeEventListener('visibilitychange', onVis);
    try{ q.fg && q.fg.destroy(); }catch(_){}
    try{ q.fx && q.fx.destroy(); }catch(_){}
    try{ if(typeof o.onDone === 'function') o.onDone(q.lastRes || null); }catch(e){ console.error(e); }
  }

  /* 검수용 상태 — 아래 _state() 가 읽는다 */
  function stateOf(){
    return {
      open: true, phase: Q.phase, t: Q.t, auto: Q.auto, first: Q.first,
      plan: { at: plan.at.slice(), pts: plan.pts.map(p => ({ x: p.x, y: p.y })), perf: plan.perf, wide: plan.wide, end: plan.end },
      px: Q.geo ? pxList() : [], active: Q.act, results: Q.res.map(r => ({ q: r.q, k: r.k })), score: Q.score != null ? Q.score : G.score(plan, Q.res.map(r => r.q)),
      wideLayout: Q.wide, ptrs: Q.ptrs.size, ghost: !!(Q.fg && !Q.fg.el.hidden)
    };
  }
}

SZF.opGold = {
  open, isOpen: () => !!live, close(){ if(live) live.L.close(); },
  _state: () => (live ? live.stateOf() : { open: false, phase: null, t: 0, auto: false, first: false, plan: null, px: [], active: 0, results: [], score: 0 })
};
if(typeof module !== 'undefined' && module.exports) module.exports = SZF.opGold;
})();
