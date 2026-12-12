/* 개척지 손놀이 2 — 햇빛 맞추기. 전역 SZF.opSolar.
   1단계 먼지 닦기(최대 8초): 손가락으로 패널 위 먼지를 문지르면 줄무늬로 지워진다(8×5 칸 마스크, 80% 지우면 다음).
   2단계 따라가기(12초): 반원 다이얼을 끌어 해를 따라간다 — 맞으면 금빛으로 '딱' 붙는다. 점수 = 평균 정렬도 × (0.6 + 0.4 × 닦은 비율).
   자동 조율 단추가 늘 있다(손 없이 ×1.10 · 4시간). 규칙(해 각도·정렬도·점수·조율 시간)은 SZFO.solar(36), 저장은 SZF.outpostOps.solar(37).
   먼지 캔버스는 지운 자국 목록에서 다시 그릴 수 있다 — 브라우저가 캔버스 내용을 버려도(숨은 탭 복귀) 되살린다. 숨은 탭에서는 시계가 멈춘다. */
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
  ko:{ 'op.so.title':'햇빛 맞추기', 'op.so.wipe':'먼지를 닦아요', 'op.so.follow':'해를 따라가요', 'op.so.auto':'자동 조율', 'op.so.done':'조율 {h}시간',
    'op.so.score':'맞춤 {n}%', 'op.so.dusty':'먼지가 쌓였어요' },
  en:{ 'op.so.title':'Sun tune', 'op.so.wipe':'Wipe off the dust', 'op.so.follow':'Follow the sun', 'op.so.auto':'Auto tune', 'op.so.done':'Tuned for {h}h',
    'op.so.score':'Match {n}%', 'op.so.dusty':'Panels are dusty' }
});

const WIPE_SECS = 8, FOLLOW_SECS = 12, AUTO_SECS = 2.4;
const GX = 8, GY = 5;                      /* 먼지 마스크 8×5 */
const CLEAN_GO = 0.8;                      /* 80% 지우면 바로 2단계 */
const DIAL = { cx: 160, cy: 172, R: 136, head: 116, tol: 25, max: 70 };
const sinD = d => Math.sin(d * Math.PI / 180), cosD = d => Math.cos(d * Math.PI / 180);
const hex = c => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || ''); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [200, 180, 140]; };
function mulberry(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }

/* ───── 그림 조각 (전부 코드) ───── */
const DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
  '<linearGradient id="hsSoCell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b86ff"/><stop offset="1" stop-color="#1c2fa0"/></linearGradient>' +
  '<linearGradient id="hsSoGloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".42" stop-color="#fff" stop-opacity=".05"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
  '<radialGradient id="hsSoSun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff8cf"/><stop offset=".55" stop-color="#ffd86b"/><stop offset="1" stop-color="#ff9d2e"/></radialGradient>' +
  '<linearGradient id="hsSoWedge" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd86b" stop-opacity="0"/><stop offset="1" stop-color="#ffd86b" stop-opacity=".34"/></linearGradient>' +
  '</defs></svg>';

function panelSvg(){
  let cells = '';
  const x0 = 18, y0 = 19, cw = 35.25, ch = 30.4;
  for(let r = 0; r < GY; r++) for(let c = 0; c < GX; c++){
    const x = x0 + c * cw + 1.2, y = y0 + r * ch + 1.2, w = cw - 2.4, h = ch - 2.4;
    cells += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" fill="url(#hsSoCell)"/>' +
      '<path d="M' + (x + 4).toFixed(1) + ' ' + (y + h - 4).toFixed(1) + 'L' + (x + w - 4).toFixed(1) + ' ' + (y + 4).toFixed(1) + '" stroke="rgba(255,255,255,.2)" stroke-width="1.2" stroke-linecap="round"/>';
  }
  return '<svg class="so-pn" viewBox="0 0 320 200" aria-hidden="true">' +
    '<path d="M148 176v16M100 196h120" stroke="#1d1b2e" stroke-width="9" stroke-linecap="round"/><path d="M148 176v16M100 196h120" stroke="#9aa6c4" stroke-width="4.4" stroke-linecap="round"/>' +
    '<rect x="8" y="8" width="304" height="170" rx="13" fill="#e4e8f2" stroke="#1d1b2e" stroke-width="3"/>' +
    '<rect x="14" y="14" width="292" height="158" rx="9" fill="#0e1848" stroke="#1d1b2e" stroke-width="1.5"/>' + cells +
    '<rect x="14" y="14" width="292" height="158" rx="9" fill="url(#hsSoGloss)"/></svg>';
}

/* 해 둘레 허용 부채꼴 — 시간이 갈수록 조금 좁아진다 */
function wedgePath(tol){
  const { cx, cy, R } = DIAL;
  const pt = (deg, r) => [cx + r * sinD(deg), cy - r * cosD(deg)];
  const w0 = pt(-tol, R - 3), w1 = pt(tol, R - 3);
  return 'M' + cx + ' ' + cy + 'L' + w0[0].toFixed(1) + ' ' + w0[1].toFixed(1) + 'A' + (R - 3) + ' ' + (R - 3) + ' 0 0 1 ' + w1[0].toFixed(1) + ' ' + w1[1].toFixed(1) + 'Z';
}

/* 다이얼 SVG — 호 · 눈금 · 해 · 바늘(끝에 작은 패널) */
function dialSvg(){
  const { cx, cy, R, head } = DIAL;
  const pt = (deg, r) => [cx + r * sinD(deg), cy - r * cosD(deg)];
  const arc = (a0, a1, r) => { const p0 = pt(a0, r), p1 = pt(a1, r); return 'M' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1) + 'A' + r + ' ' + r + ' 0 0 1 ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1); };
  let ticks = '';
  for(let d = -70; d <= 70; d += 10){
    const a = pt(d, R - 11), b = pt(d, R - (d % 30 === 0 ? 2 : 6));
    ticks += '<path d="M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + 'L' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) + '"/>';
  }
  const wedge = wedgePath(DIAL.tol);
  let rays = '';
  for(let i = 0; i < 8; i++){ const a = i * 45; const p = [sinD(a), -cosD(a)]; rays += '<path d="M' + (p[0] * 17).toFixed(1) + ' ' + (p[1] * 17).toFixed(1) + 'L' + (p[0] * 24).toFixed(1) + ' ' + (p[1] * 24).toFixed(1) + '"/>'; }
  return '<svg class="so-dl" viewBox="0 0 320 190" aria-hidden="true">' +
    '<path class="bgarc" d="' + arc(-80, 80, R + 8) + '"/>' +
    '<path class="trk" d="' + arc(-76, 76, R) + '"/>' +
    '<g class="tk">' + ticks + '</g>' +
    '<g class="sunz"><path class="wedge" d="' + wedge + '" fill="url(#hsSoWedge)"/>' +
    '<g class="sun" transform="translate(' + cx + ' ' + (cy - R) + ')"><circle r="25" fill="rgba(255,216,107,.22)"/><g class="rays">' + rays + '</g><circle r="14.5" fill="url(#hsSoSun)" stroke="#1d1b2e" stroke-width="2"/></g></g>' +
    '<line class="beam" x1="0" y1="0" x2="0" y2="0"/>' +
    '<g class="ndl"><path class="nd" d="M' + cx + ' ' + cy + 'L' + cx + ' ' + (cy - head + 6) + '"/>' +
    '<g transform="translate(' + cx + ' ' + (cy - head) + ')"><rect x="-27" y="-9" width="54" height="18" rx="4" fill="#0e1848" stroke="#1d1b2e" stroke-width="2.4"/>' +
    '<path d="M-14 -9v18M0 -9v18M14 -9v18M-27 0h54" stroke="#5b86ff" stroke-width="1.2" opacity=".7"/><rect class="hd" x="-27" y="-9" width="54" height="18" rx="4" fill="none" stroke-width="2.4"/></g></g>' +
    '<circle class="hub" cx="' + cx + '" cy="' + cy + '" r="13"/><circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="#1d1b2e"/></svg>';
}

let live = null;

function open(id, o){
  o = o || {};
  if(live) return live.handle;
  const none = { close(){ return Promise.resolve(); } };
  const ops = SZF.outpostOps, Z = root.SZFO;
  if(!ops || !Z || !ops.solar) return none;
  let v = null;
  try{ v = ops.view(id); }catch(e){ console.error(e); }
  if(!v) return none;
  const r0 = ops.solar.start(id);
  if(!r0 || !r0.ok){ H.deny(r0 && r0.why); return none; }
  const first = !!r0.first;
  const seed = r0.seed;
  const now0 = SZF.now();
  const dusty = !((+v.base.tun || 0) > now0);        /* 조율이 풀려 있으면 먼지 가득, 걸려 있으면 가볍게 */

  const L = ui.screen({ cls: 'szf-hs-layer', onClose: () => closed() });
  const Q = live = { id, L, v, stage: 1, clean: 0, last: null, timers: [], handle: { close(){ L.close(); return L.closed.then(() => {}); } }, ro: null, raf: 0, busy: false, auto: false,
    thp: 0, ths: 0, tick: 0, acc: 0, track: [], dens: dusty ? 1 : .5, strokes: [], mask: new Uint8Array(GX * GY), lastP: null, idle: 0, input: false };
  const T = (fn, ms) => { const h = setTimeout(() => { if(live === Q) fn(); }, ms); Q.timers.push(h); return h; };

  const sh = H.shell(L, id, v, 'szf-hs-so');
  const R = sh.root, wrap = sh.wrap;
  R.insertAdjacentHTML('afterbegin', DEFS);
  /* 머리줄: 두 단계 표시 · 시간 막대 · 닫기 */
  const head = el('header', 'hs-head');
  const stg = el('div', 'so-stg');
  const s1 = el('i', 'sg on', ic('dust', 22)); s1.setAttribute('aria-label', t('op.so.wipe'));
  const s2 = el('i', 'sg', ic('sun', 22)); s2.setAttribute('aria-label', t('op.so.follow'));
  stg.append(s1, el('i', 'ar', ic('next', 14)), s2);
  const tm = el('div', 'so-tm', '<i></i><b class="szf-num">0</b>');
  head.append(stg, tm, H.xBtn(() => L.close()));
  const body = el('div', 'so-body');
  const foot = el('footer', 'hs-foot');
  const autoB = H.btn('cy', 'auto', t('op.so.auto'), () => doAuto()); autoB.classList.add('hs-auto');
  foot.append(autoB);
  wrap.append(head, body, foot);
  const res = el('div', 'hs-res'); res.hidden = true; R.append(res);
  const fxHost = el('div', 'so-fxh'); R.append(fxHost);
  Q.fx = H.mkFx(fxHost);

  /* ───── 크기 ───── */
  function fit(){
    if(live !== Q) return;
    const s = H.size(L);
    R.classList.toggle('wide', s.wide);
    let w;
    if(s.wide) w = clamp(Math.min(s.w - 190, (s.h - 130) * 1.6), 220, 340);     /* 누운 폰: 다이얼 옆에 점수 알약 */
    else w = clamp(Math.min(s.w - 24, 340, (s.h - 330) * 1.6), 230, 340);
    R.style.setProperty('--so-w', Math.round(w) + 'px');
    Q.w = w;
    if(Q.fx) Q.fx.resize();
    if(Q.stage === 1) sizeDust(true);
  }

  /* ═════════ 1단계: 먼지 닦기 ═════════ */
  let pb = null, cv = null, g = null, cw = 1, chh = 1, cdpr = 1;
  const dustRGB = (() => { const p = (SZF.opArt && SZF.opArt.palette) ? SZF.opArt.palette(v.env.pal) : { g: '#d6d4da', r: '#bab8c0' }; return hex(p.r); })();

  function paintDust(){
    if(!g) return;
    g.setTransform(cdpr, 0, 0, cdpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, cw, chh);
    const rng = mulberry(seed ^ 0x5bd1e995), d = Q.dens;
    const [r0, g0, b0] = dustRGB;
    /* 바탕 얼룩 + 알갱이 + 긴 바람 줄무늬 */
    g.fillStyle = 'rgba(' + Math.round(r0 * .78 + 40) + ',' + Math.round(g0 * .74 + 30) + ',' + Math.round(b0 * .66 + 14) + ',' + (.78 * d + .08).toFixed(2) + ')';
    g.fillRect(0, 0, cw, chh);
    for(let i = 0; i < 260; i++){
      const x = rng() * cw, y = rng() * chh, r = 2 + rng() * 13, a = (.05 + rng() * .2) * d;
      const k = rng() < .5 ? 1.12 : .8;
      g.fillStyle = 'rgba(' + Math.min(255, Math.round(r0 * k + 30)) + ',' + Math.min(255, Math.round(g0 * k + 20)) + ',' + Math.min(255, Math.round(b0 * k + 6)) + ',' + a.toFixed(3) + ')';
      g.beginPath(); g.ellipse(x, y, r * 1.5, r, rng() * 3, 0, 6.283); g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,' + (.16 * d).toFixed(3) + ')'; g.lineWidth = 2.2;
    for(let i = 0; i < 11; i++){ const y = rng() * chh; g.beginPath(); g.moveTo(rng() * cw * .3, y); g.quadraticCurveTo(cw * .5, y + (rng() - .5) * 24, cw * (.7 + rng() * .3), y + (rng() - .5) * 16); g.stroke(); }
    Q.strokes.forEach(p => stamp(p[0] * cw, p[1] * chh));       /* 자국은 상대좌표(0~1)라 크기가 바뀌어도 다시 그린다 */
  }
  function stamp(x, y){
    if(!g) return;
    const Rr = Math.max(20, cw * .074);
    g.globalCompositeOperation = 'destination-out';
    const gr = g.createRadialGradient(x, y, 0, x, y, Rr);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.72, 'rgba(0,0,0,.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, Rr, 0, 6.283); g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  function sizeDust(redraw){
    if(!pb || !cv) return;
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    cdpr = Math.min(1.5, root.devicePixelRatio || 1);
    if(Math.abs(w - cw) < .5 && Math.abs(h - chh) < .5 && !redraw) return;
    cw = w; chh = h;
    cv.width = Math.round(w * cdpr); cv.height = Math.round(h * cdpr);
    g = cv.getContext('2d');
    paintDust();
  }
  /* 상대좌표 ↔ 캔버스 좌표 */
  function wipeAt(px, py){                         /* px,py: 캔버스 안 css px */
    stamp(px, py);
    Q.strokes.push([px / cw, py / chh]);
    if(Q.strokes.length > 3500) Q.strokes.splice(0, 600);
    const cx = clamp(Math.floor(px / (cw / GX)), 0, GX - 1), cy = clamp(Math.floor(py / (chh / GY)), 0, GY - 1);
    const k = cy * GX + cx;
    if(!Q.mask[k]){ Q.mask[k] = 1; Q.clean = Q.mask.reduce((a, b) => a + b, 0) / (GX * GY); updClean(); sparkle(cx, cy); }
  }
  /* 한 칸이 말끔해지는 순간 별이 반짝 */
  function sparkle(cx, cy){
    if(ui.calm || !pb || Q.stage !== 1) return;
    const sp = el('i', 'so-sp');
    const r = cv.getBoundingClientRect(), pr = pb.getBoundingClientRect();
    sp.style.left = (r.left - pr.left + (cx + .5) * (cw / GX)) + 'px'; sp.style.top = (r.top - pr.top + (cy + .5) * (chh / GY)) + 'px';
    pb.append(sp);
    setTimeout(() => sp.remove(), 700);
    H.sfx('opHPop');
  }
  function updClean(){
    const n = Math.round(Q.clean * 100);
    pcn.querySelector('b').textContent = String(n);
    pcn.querySelector('.fg').style.strokeDashoffset = String(100 - Math.min(100, n / CLEAN_GO));
    pcn.classList.toggle('go', Q.clean >= CLEAN_GO);
  }

  const pcn = el('div', 'so-pc', '<span class="rg"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="bg" cx="22" cy="22" r="19"/><circle class="fg" cx="22" cy="22" r="19" pathLength="100"/></svg>' + ic('dust', 20) + '</span><b class="szf-num">0</b><u>%</u>');
  function buildStage1(){
    body.innerHTML = '';
    body.className = 'so-body s1';
    pb = el('div', 'so-pb');
    pb.insertAdjacentHTML('beforeend', panelSvg());
    cv = el('canvas', 'so-dust');
    pb.append(cv);
    Q.fg = H.finger(pb);
    body.append(pb, pcn);
    cv.addEventListener('pointerdown', onWipeDown);
    cv.addEventListener('pointermove', onWipeMove);
    cv.addEventListener('pointerup', onWipeUp);
    cv.addEventListener('pointercancel', onWipeUp);
    sizeDust(true);
    updClean();
  }
  let sfxAt = 0, fxAt = 0;
  function rel(ev){ const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
  function onWipeDown(ev){
    if(Q.stage !== 1 || Q.busy || Q.ptr != null) return;     /* 두 번째 손가락은 무시 */
    ev.preventDefault();
    try{ cv.setPointerCapture(ev.pointerId); }catch(_){}
    Q.ptr = ev.pointerId; Q.lastP = rel(ev); touched();
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    wipeAt(Q.lastP[0], Q.lastP[1]);
  }
  function onWipeMove(ev){
    if(Q.stage !== 1 || Q.busy || Q.ptr !== ev.pointerId || !Q.lastP) return;
    ev.preventDefault();
    const p = rel(ev), a = Q.lastP;
    const dx = p[0] - a[0], dy = p[1] - a[1], dist = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(dist / 6));
    for(let i = 1; i <= n; i++) wipeAt(a[0] + dx * i / n, a[1] + dy * i / n);
    Q.lastP = p;
    const now = performance.now();
    const rr = cv.getBoundingClientRect(), pr = pb.getBoundingClientRect();
    if(now - sfxAt > 90){ sfxAt = now; H.sfx(Math.random() < .5 ? 'opHWipe' : 'opHWipe2'); H.hap(3); }
    if(now - fxAt > 55){
      fxAt = now;
      const fx = fxHost.getBoundingClientRect();
      const X = ev.clientX - fx.left, Y = ev.clientY - fx.top;
      Q.fx.burst(X, Y, 'dust', 3, { v0: 20, v1: 70, dir: Math.atan2(dy, dx) + Math.PI, spread: .8, up: 10 });
      if(Math.random() < .5) Q.fx.burst(X, Y, 'glint', 2, { v0: 10, v1: 50 });
    }
    if(Q.clean >= CLEAN_GO) goStage2();
  }
  function onWipeUp(ev){
    if(Q.ptr === ev.pointerId){ Q.ptr = null; Q.lastP = null; try{ cv.releasePointerCapture(ev.pointerId); }catch(_){} }
    if(Q.stage === 1 && !Q.busy && Q.clean >= CLEAN_GO) goStage2();
  }
  function touched(){ Q.input = true; Q.idle = 0; if(Q.fg) Q.fg.stop(); }

  /* ═════════ 2단계: 따라가기 ═════════ */
  let dw = null, svg = null, E = {};
  const scoreEl = el('div', 'so-sc', ic('sun', 24) + '<b class="szf-num">0</b><u>%</u>');
  function buildStage2(){
    body.innerHTML = '';
    body.className = 'so-body s2';
    dw = el('div', 'so-dw');
    dw.insertAdjacentHTML('beforeend', dialSvg());
    svg = dw.querySelector('svg');
    E = { wedge: svg.querySelector('.wedge'), sun: svg.querySelector('.sun'), sunz: svg.querySelector('.sunz'), ndl: svg.querySelector('.ndl'), beam: svg.querySelector('.beam') };
    body.append(scoreEl, dw);
    Q.fg = H.finger(dw);
    body.addEventListener('pointerdown', onDialDown);
    body.addEventListener('pointermove', onDialMove);
    body.addEventListener('pointerup', onDialUp);
    body.addEventListener('pointercancel', onDialUp);
  }
  function hubXY(){
    const r = svg.getBoundingClientRect(), k = r.width / 320;
    return { x: r.left + DIAL.cx * k, y: r.top + DIAL.cy * k, k };
  }
  function angleOf(ev){
    const h = hubXY();
    const dx = ev.clientX - h.x, dy = ev.clientY - h.y;
    let a = Math.atan2(dx, -dy) * 180 / Math.PI;
    if(dy > 0 && Math.abs(a) > 90) a = a > 0 ? DIAL.max : -DIAL.max;
    return clamp(a, -DIAL.max, DIAL.max);
  }
  function onDialDown(ev){
    if(Q.stage !== 2 || Q.busy || Q.auto || Q.ptr != null) return;
    if(ev.target.closest && ev.target.closest('button')) return;
    ev.preventDefault();
    try{ body.setPointerCapture(ev.pointerId); }catch(_){}
    Q.ptr = ev.pointerId; touched();
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    Q.thp = angleOf(ev);
  }
  function onDialMove(ev){
    if(Q.stage !== 2 || Q.busy || Q.auto || Q.ptr !== ev.pointerId) return;
    ev.preventDefault();
    Q.thp = angleOf(ev);
  }
  function onDialUp(ev){ if(Q.ptr === ev.pointerId){ Q.ptr = null; try{ body.releasePointerCapture(ev.pointerId); }catch(_){} } }
  function onKey(ev){
    if(Q.stage !== 2 || Q.busy || Q.auto) return;
    if(ev.key === 'ArrowLeft'){ Q.thp = clamp(Q.thp - 4, -DIAL.max, DIAL.max); touched(); ev.preventDefault(); }
    else if(ev.key === 'ArrowRight'){ Q.thp = clamp(Q.thp + 4, -DIAL.max, DIAL.max); touched(); ev.preventDefault(); }
  }
  D.addEventListener('keydown', onKey);

  function setStageIcons(n){
    s1.classList.toggle('on', n === 1); s2.classList.toggle('on', n === 2);
    s1.classList.toggle('ok', n >= 2); s1.innerHTML = n >= 2 ? ic('check', 22) : ic('dust', 22);
  }
  function setTimer(frac, secs){
    tm.querySelector('i').style.transform = 'scaleX(' + clamp(frac, 0, 1).toFixed(3) + ')';
    tm.querySelector('b').textContent = String(Math.max(0, Math.ceil(secs)));
    tm.classList.toggle('low', secs <= 3 && secs > 0);
  }

  function goStage2(){
    if(Q.stage !== 1) return;
    Q.stage = 2; Q.busy = true;
    Q.ptr = null; Q.input = false; Q.idle = 0;
    if(Q.fg){ Q.fg.destroy(); Q.fg = null; }
    setStageIcons(2);
    /* 남은 먼지 한 번에 스르륵 + 패널이 번쩍 */
    H.sfxOp('opOn'); H.hap(14);
    pb.classList.add('shine');
    if(cv.animate && !ui.calm) cv.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'forwards' });
    const rr = pb.getBoundingClientRect(), fh = fxHost.getBoundingClientRect();
    for(let i = 0; i < 4; i++) Q.fx.burst(rr.left - fh.left + rr.width * (.2 + i * .2), rr.top - fh.top + rr.height * .5, 'glint', 5, { v0: 30, v1: 120 });
    T(() => {
      buildStage2();
      Q.stage = 2; Q.busy = false;
      Q.t = 0; Q.acc = 0; Q.track = [];
      Q.thp = 0;
      placeDemo();
      renderDial(0);
      startLoop();
    }, ui.calm ? 40 : 520);
  }

  const sunAt = (ts) => Z.solar.sun(seed, ts, { first });
  /* 부채꼴이 시간이 갈수록 최대 16% 좁아진다(첫 판은 그대로). 규칙의 align 은 건드리지 않고 벗어난 각도를 늘려 넣는다 */
  const narrow = (tt) => first ? 1 : 1 - .16 * clamp(tt / FOLLOW_SECS, 0, 1);
  const alignAt = (sun, user, tt) => Z.solar.align(sun, sun + (user - sun) / narrow(tt));
  function renderDial(dt){
    if(!svg) return;
    const ths = sunAt(Q.t);
    Q.ths = ths;
    if(Q.auto){ Q.thp += (ths - Q.thp) * Math.min(1, dt * 5.5); }
    const a = alignAt(ths, Q.thp, Q.t);
    Q.a = a;
    const kn = narrow(Q.t);
    if(Math.abs(kn - (Q.kn || 1)) > .004){ Q.kn = kn; E.wedge.setAttribute('d', wedgePath(DIAL.tol * kn)); }
    E.sunz.setAttribute('transform', 'rotate(' + ths.toFixed(2) + ' ' + DIAL.cx + ' ' + DIAL.cy + ')');
    E.ndl.setAttribute('transform', 'rotate(' + Q.thp.toFixed(2) + ' ' + DIAL.cx + ' ' + DIAL.cy + ')');
    const sp = [DIAL.cx + DIAL.R * sinD(ths), DIAL.cy - DIAL.R * cosD(ths)];
    const hp = [DIAL.cx + DIAL.head * sinD(Q.thp), DIAL.cy - DIAL.head * cosD(Q.thp)];
    E.beam.setAttribute('x1', sp[0].toFixed(1)); E.beam.setAttribute('y1', sp[1].toFixed(1));
    E.beam.setAttribute('x2', hp[0].toFixed(1)); E.beam.setAttribute('y2', hp[1].toFixed(1));
    E.beam.style.opacity = String(Math.pow(a, 1.4).toFixed(3));
    E.beam.style.strokeWidth = String((2 + 6 * a).toFixed(1));
    const lock = a >= .85;
    if(lock !== !!Q.lock){
      Q.lock = lock; svg.classList.toggle('lock', lock);
      if(lock){
        const now = performance.now();
        if(now - (Q.snapAt || 0) > 450){
          Q.snapAt = now; H.sfx('opHSnap'); H.hap(9);
          const h = hubXY(), fh = fxHost.getBoundingClientRect();
          const X = h.x - fh.left + (hp[0] - DIAL.cx) * h.k, Y = h.y - fh.top + (hp[1] - DIAL.cy) * h.k;
          Q.fx.burst(X, Y, 'glint', 7, { v0: 30, v1: 110 });
          Q.fx.ring(X, Y, '#ffd86b', 34);
          H.pop(scoreEl, 1.18);
        }
      }
    }
    svg.style.setProperty('--a', a.toFixed(3));
  }
  function scoreNow(){
    const m = Q.track.length ? Q.track.reduce((s, x) => s + x, 0) / Q.track.length : 0;
    return m * (0.6 + 0.4 * Q.clean);
  }
  function startLoop(){
    if(Q.raf) return;
    Q.last = performance.now();
    Q.raf = requestAnimationFrame(loop);
  }
  function loop(ts){
    Q.raf = 0;
    if(live !== Q || Q.stage !== 2) return;
    const dt = Math.min(.05, Math.max(0, (ts - Q.last) / 1000)); Q.last = ts;
    if(!Q.busy){
      Q.t += dt; Q.acc += dt;
      const dur = Q.auto ? AUTO_SECS : FOLLOW_SECS;
      while(Q.acc >= .1){ Q.acc -= .1; { const tt = Q.t - Q.acc; Q.track.push(alignAt(sunAt(tt), Q.thp, tt)); } }
      renderDial(dt);
      const pc = Math.round(Z.solar.score(Q.track.length ? Q.track : [0], Q.clean, { first }) * 100);
      const shown = Q.track.length ? pc : 0;
      const sb = scoreEl.querySelector('b');
      if(sb.textContent !== String(shown)){
        if(shown > (Q.shown || 0) && !ui.calm){ scoreEl.classList.remove('tk'); void scoreEl.offsetWidth; scoreEl.classList.add('tk'); }
        Q.shown = shown; sb.textContent = String(shown);
      }
      const inside = Q.a >= .85;
      scoreEl.classList.toggle('hot', inside);
      dw.classList.toggle('in', inside);
      if(inside){                                    /* 안에 있는 동안 낮게 웅 — 오래 붙어 있을수록 별이 이어진다 */
        const nowp = performance.now();
        if(nowp - (Q.humAt || 0) > 270){ Q.humAt = nowp; H.sfx('opHHum'); if(((Q.humN = (Q.humN || 0) + 1) % 3) === 0) H.hap(3); }
        if(Q.humN % 2 === 0 && Math.random() < .35){
          const h = hubXY(), fh = fxHost.getBoundingClientRect();
          const hx = DIAL.cx + DIAL.head * sinD(Q.thp), hy = DIAL.cy - DIAL.head * cosD(Q.thp);
          Q.fx.burst(h.x - fh.left + (hx - DIAL.cx) * h.k, h.y - fh.top + (hy - DIAL.cy) * h.k, 'glint', 1, { v0: 10, v1: 40, up: 20 });
        }
      } else Q.humN = 0;
      setTimer(1 - Q.t / dur, dur - Q.t);
      if(Q.t >= dur){ finishFollow(); return; }
    }
    Q.raf = requestAnimationFrame(loop);
  }
  /* 유령 손가락: 지금부터 2초 동안의 해 각도를 따라 끈다 */
  function placeDemo(){
    if(!Q.fg || Q.input) return;
    Q.demoOn = true;
    const k = hubXY().k, h = hubXY();
    const dr = dw.getBoundingClientRect();
    Q.fg.drag(() => {
      const pts = [];
      const t0 = Q.t || 0;
      for(let i = 0; i < 6; i++){
        const th = sunAt(t0 + .6 + i * .45);
        pts.push({ x: h.x - dr.left + (DIAL.head * k) * sinD(th), y: h.y - dr.top - (DIAL.head * k) * cosD(th) });
      }
      return pts;
    }, { seg: 330, delay: first ? 900 : 2200, gap: 700 });
  }

  /* ───── 끝 ───── */
  function finishFollow(){
    if(Q.stage === 3) return;
    Q.stage = 3; Q.busy = true;
    if(Q.fg){ Q.fg.destroy(); Q.fg = null; }
    const score = Q.auto ? 0 : Z.solar.score(Q.track, Q.clean, { first });
    let d = null;
    try{ d = ops.solar.done(id, { score, auto: !!Q.auto }); }catch(e){ console.error(e); }
    Q.last = d && d.ok ? Object.assign({ score }, d) : null;
    if(!(d && d.ok)) H.deny(d && d.why);            /* 저장이 받아 주지 않았다 — 없는 결과를 보여 주지 않는다(S-F2) */
    showResult(d && d.ok ? d.tune : null, score, !!Q.auto);
  }
  function showResult(tune, score, auto){
    res.innerHTML = '';
    res.className = 'hs-res' + (tune ? '' : ' nil');
    const ok = !!tune;
    const hours = ok ? tune.hours : 0;
    const big = hours >= 12;
    const stars = !ok ? 0 : hours >= 12 ? 3 : hours >= 8 ? 2 : 1;
    const card = el('div', 'hs-card');
    const top = el('div', 'hs-rtop');
    const sun = el('div', 'so-rs' + (big ? ' big' : ''), ic('sun', 44));
    const rate = el('div', 'so-rate');
    for(let i = 0; i < 3; i++) rate.append(el('i', 'st' + (i < stars ? ' on' : ''), ic('sun', 20)));
    const left = el('div', 'so-rl'); left.append(sun, rate);
    let info;
    if(ok){
      const mulT = '×' + (Math.round(tune.mul * 100) / 100).toFixed(2);
      info = el('div', 'so-ri', '<b class="szf-num">' + hours + '<small>h</small></b><u class="szf-num">' + mulT + '</u>');
    } else info = el('div', 'so-ri');
    top.append(left, info);
    const row = el('div', 'hs-rrow');
    if(ok && !auto){ const sc = el('div', 'so-rsc szf-num'); sc.innerHTML = ic('sun', 16) + '<b>' + Math.round(score * 100) + '</b><u>%</u>'; row.append(sc); }
    const okb = H.btn('gold', 'check', t('op.sv.done') || '', () => L.close()); okb.classList.add('hs-ok');
    row.append(okb);
    card.append(top, row);
    res.append(card);
    res.hidden = false;
    autoB.style.visibility = 'hidden';
    tm.style.visibility = 'hidden';
    if(card.animate && !ui.calm) card.animate([{ transform: 'translateY(26px) scale(.92)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.3,1.3,.5,1)' });
    if(ok){ H.sfxOp(big ? 'opBal' : 'opDone'); H.hap(big ? [20, 40, 30] : 16); }
    const fh = fxHost.getBoundingClientRect(), sr = sun.getBoundingClientRect();
    const X = sr.left - fh.left + sr.width / 2, Y = sr.top - fh.top + sr.height / 2;
    if(ok){
      T(() => { Q.fx.burst(X, Y, 'glint', 14, { v0: 40, v1: 150 }); Q.fx.ring(X, Y, '#ffd86b', 60); if(big) Q.fx.burst(X, Y, 'coin', 10, { v0: 50, v1: 160, up: 80 }); }, 200);
      [].forEach.call(rate.children, (st, i) => { if(i < stars) T(() => { H.pop(st, 1.5); H.pick(i * 2 + 1); }, 320 + i * 200); });
    }
    if(svg) svg.classList.add('done');
  }

  /* ───── 자동 조율 ───── */
  function doAuto(){
    if(Q.busy || Q.stage === 3 || Q.auto) return;
    Q.auto = true; Q.busy = true;
    if(Q.fg){ Q.fg.destroy(); Q.fg = null; }
    autoB.disabled = true;
    H.sfx('opHPop');
    if(Q.stage === 1){
      /* 먼지가 저절로 줄무늬로 닦인다 */
      const rowsN = 5, per = 190;
      for(let r = 0; r < rowsN; r++){
        for(let s = 0; s <= 10; s++){
          T(() => {
            if(Q.stage !== 1) return;
            const x = (r % 2 ? 1 - s / 10 : s / 10) * cw, y = ((r + .5) / rowsN) * chh;
            wipeAt(x, y); wipeAt(x, y - chh * .08); wipeAt(x, y + chh * .08);
            if(s % 3 === 0){ H.sfx('opHWipe'); const rr = cv.getBoundingClientRect(), fh = fxHost.getBoundingClientRect(); Q.fx.burst(rr.left - fh.left + x, rr.top - fh.top + y, 'dust', 3, { v0: 20, v1: 70 }); }
          }, ui.calm ? 0 : r * per + s * (per / 11));
        }
      }
      T(() => { Q.mask.fill(1); Q.clean = 1; updClean(); goStage2(); }, ui.calm ? 60 : rowsN * per + 220);
    } else {
      Q.busy = false; Q.t = 0; Q.acc = 0; Q.track = [];
    }
  }
  buildStage1();
  fit();
  if(root.ResizeObserver){ Q.ro = new root.ResizeObserver(fit); Q.ro.observe(L.body); }
  setTimer(1, WIPE_SECS);
  /* 1단계 시계 + 유령 손가락(처음 온 사람 · 가만히 있을 때) */
  Q.t1 = 0;
  const wipeTick = setInterval(() => {
    if(live !== Q || Q.stage !== 1 || Q.busy || D.hidden) return;
    Q.t1 += .1;
    setTimer(1 - Q.t1 / WIPE_SECS, WIPE_SECS - Q.t1);
    if(!Q.input){ Q.idle += .1; if(Q.idle > (first ? .6 : 2.4) && Q.fg && !Q.demo1){ Q.demo1 = true; demoWipe(); } }
    if(Q.t1 >= WIPE_SECS){ goStage2(); }
  }, 100);
  Q.timers.push(wipeTick);
  function demoWipe(){
    const w = () => pb.getBoundingClientRect();
    Q.fg.drag(() => {
      const r = w();
      return [[.12, .2], [.88, .2], [.88, .5], [.12, .5], [.12, .8], [.88, .8]].map(p => ({ x: r.width * p[0], y: r.height * p[1] }));
    }, { seg: 300, delay: 100, gap: 500 });
  }
  /* 가만히 있으면 2단계에서도 다시 */
  if(typeof document !== 'undefined'){ const onVis = () => { if(!D.hidden && Q.stage === 2){ Q.last = performance.now(); } }; D.addEventListener('visibilitychange', onVis); Q.offVis = () => D.removeEventListener('visibilitychange', onVis); }
  const onShow = () => { if(Q.stage === 1 && cv && !D.hidden){ sizeDust(true); } };
  D.addEventListener('visibilitychange', onShow); Q.offShow = () => D.removeEventListener('visibilitychange', onShow);
  return Q.handle;

  function closed(){
    const q = live; if(!q) return;
    live = null;
    q.timers.forEach(clearTimeout); q.timers.forEach(clearInterval);
    if(q.raf) cancelAnimationFrame(q.raf);
    if(q.ro){ try{ q.ro.disconnect(); }catch(_){} }
    D.removeEventListener('keydown', onKey);
    if(q.offVis) q.offVis(); if(q.offShow) q.offShow();
    try{ q.fg && q.fg.destroy(); }catch(_){}
    try{ q.fx && q.fx.destroy(); }catch(_){}
    try{ if(typeof o.onDone === 'function') o.onDone(q.last || null); }catch(e){ console.error(e); }
  }
}

SZF.opSolar = { open, isOpen: () => !!live, close(){ if(live) live.L.close(); }, _state: () => live };
if(typeof module !== 'undefined' && module.exports) module.exports = SZF.opSolar;
})();
