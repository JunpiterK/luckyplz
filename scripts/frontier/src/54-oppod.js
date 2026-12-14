/* 개척지 놀이 — 보급 포드 착륙. 전역 SZF.opPod.
   하루 3대, 개척지 하늘에 도착하는 무인 포드를 엄지 하나(패드: 위 띠 = 옆분사 · 아래 띠 = 주분사 + 옆분사)로 내 기지 위 데크에 내려앉힌다. 진공이라 공기 저항이 없다.
   규칙(물리·판정·보상·씨앗)은 전부 SZFO.pod(38)와 SZF.outpostOps.pod(38)가 한다 — 이 화면은 '보여 주고 입력만 보낸다'. 화면이 쓰는 step 이 곧 검증에 쓰는 step 이다.
   · 시뮬은 60Hz 고정 틱(acc += min(dt,.05))이고, 입력은 SZFO.pod.recorder 가 틱에 묶어 기록한다(라이브 = 재생).
   · 그림은 캔버스 한 장 + rAF 하나. 입자는 이 파일 안의 진공 풀(공기 저항 0, 상한 120 · ui.lo 40). 48 의 mkFx 는 쓰지 않는다.
   · 패드는 Pointer Events + setPointerCapture 한 요소. 나머지 탭 대상은 전부 진짜 <button>(캔버스 모달 클릭 함정).
   · 화면 전체는 절대 흔들지 않는다. 찌그러짐·떨림은 포드 하나의 변형이다. 숨은 탭에서는 시계가 멈춘다. */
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
const PI = Math.PI;

if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'op.pd.title':'보급 포드', 'op.pd.chip':'보급 포드 {n}', 'op.pd.tip':'눌러서 분사 · 밀어서 방향', 'op.pd.pad':'분사 패드', 'op.pd.fuel':'연료',
    'op.pd.auto':'자동 착륙', 'op.pd.autoRes':'자동', 'op.pd.practice':'연습', 'op.pd.next':'다음 포드', 'op.pd.retry':'한 번 더',
    'op.pd.perfect':'완벽!', 'op.pd.soft':'부드럽게!', 'op.pd.hard':'쿵!', 'op.pd.dry':'연료 끝!', 'op.pd.guide':'여기서 눌러요',
    'op.pd.assist':'도우미 켜짐', 'op.pd.tomorrow':'내일 다시', 'op.pd.stale':'다른 창에서 이미 착륙했어요', 'op.pd.kitAly':'키트 대신 합금 +{n}',
    'op.pd.resume':'계속', 'op.pd.today':'오늘 {n}/{m}', 'op.pd.cargo.aly':'합금 상자', 'op.pd.cargo.prp':'추진제 통', 'op.pd.cargo.wet':'물·식량 상자', 'op.pd.noRw':'보상을 받지 못했어요', 'op.pd.ctr':'과녁' },
  en:{ 'op.pd.title':'Supply Pod', 'op.pd.chip':'Supply pods {n}', 'op.pd.tip':'Press to burn · slide to steer', 'op.pd.pad':'Thruster pad', 'op.pd.fuel':'Fuel',
    'op.pd.auto':'Auto-land', 'op.pd.autoRes':'Auto', 'op.pd.practice':'Practice', 'op.pd.next':'Next pod', 'op.pd.retry':'Again',
    'op.pd.perfect':'Perfect!', 'op.pd.soft':'Soft!', 'op.pd.hard':'Bonk!', 'op.pd.dry':'Out of fuel!', 'op.pd.guide':'Burn here',
    'op.pd.assist':'Assist on', 'op.pd.tomorrow':'Back tomorrow', 'op.pd.stale':'Already landed elsewhere', 'op.pd.kitAly':'Alloy +{n} instead of a kit',
    'op.pd.resume':'Resume', 'op.pd.today':'Today {n}/{m}', 'op.pd.cargo.aly':'Alloy crate', 'op.pd.cargo.prp':'Propellant tank', 'op.pd.cargo.wet':'Water & food crate', 'op.pd.noRw':'No reward this time', 'op.pd.ctr':'Target' }
});

/* ═════════════════════════════ 소리 12개 (이 파일 안에서 등록 — 48·47 의 SND 는 건드리지 않는다) ═════════════════════════════ */
const SND = {
  opPdDrop: [{ f: 140, f2: 90, d: .12, ty: 'triangle', v: .7 }, { f: 700, t: .02, d: .05, ty: 'square', v: .15 }],
  opPdBurn: [{ f: 90, f2: 70, d: .09, ty: 'sawtooth', v: .18 }],
  opPdSide: [{ f: 600, f2: 380, d: .05, ty: 'square', v: .1 }],
  opPdBump: [{ f: 200, f2: 120, d: .07, ty: 'triangle', v: .4 }],
  opPdWarn: [{ f: 880, d: .05, ty: 'square', v: .18 }],
  opPdLow:  [{ f: 440, d: .08, v: .22 }, { f: 330, t: .1, d: .1, v: .22 }],
  opPdSput: [{ f: 140, f2: 60, d: .2, ty: 'sawtooth', v: .22 }],
  opPdPerf: [{ f: 523, d: .07 }, { f: 659, t: .07, d: .07 }, { f: 784, t: .14, d: .08 }, { f: 1047, t: .22, d: .3, v: .5 }],
  opPdSoft: [{ f: 523, d: .08 }, { f: 784, t: .09, d: .18, v: .4 }],
  opPdBonk: [{ f: 110, f2: 50, d: .22, ty: 'triangle', v: .8 }, { f: 880, t: .24, d: .05, ty: 'square', v: .2 }, { f: 760, t: .34, d: .05, ty: 'square', v: .16 }],
  opPdAuto: [{ f: 392, d: .2, v: .3 }],
  opPdCrate: [{ f: 660, f2: 990, d: .12, ty: 'square', v: .2 }],
  opPdLamp: [{ f: 520, d: .04, ty: 'square', v: .12 }]                  /* 집게 점등(스펙 12개 밖의 작은 보조음) */
};
let sndOk = false;
function regSnd(){
  if(sndOk) return;
  try{ if(SZF.audio && SZF.audio.add){ SZF.audio.add(SND); sndOk = true; } }catch(e){ console.error(e); }
}
regSnd();
const sfx = n => { try{ regSnd(); if(SZF.audio && SZF.audio.sfx) SZF.audio.sfx(n); }catch(_){} };

/* ═════════════════════════════ 그림 도우미 ═════════════════════════════ */
const FW = 360, FH = 470, GY = 446, PADX = 180, CEIL = 400;
const PS = 52, FEET = .9;                                         /* 포드 칸 크기(논리) · 발 끝 위치 비율 */
const COL = { g: '#38e08a', y: '#ffd24a', r: '#ff5a4a' };
const hexRgb = h => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h || ''); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [160, 160, 170]; };
const shade = (h, f, a) => { const c = hexRgb(h); return 'rgba(' + Math.round(c[0] * f) + ',' + Math.round(c[1] * f) + ',' + Math.round(c[2] * f) + ',' + (a == null ? 1 : a) + ')'; };
function mulb(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
const easeOut = u => 1 - Math.pow(1 - clamp(u, 0, 1), 3);

/* 아틀라스 — 46 이 받는 파일과 같은 주소(캐시 공유). 못 받으면 코드 폴백 */
let atlas = null;
function atlasLoad(){
  if(atlas) return atlas;
  atlas = { img: null, ok: false, k: 1, url: '' };
  const art = SZF.opArt;
  if(!art || !art.GRID || typeof Image === 'undefined') return atlas;
  try{
    const x2 = (root.devicePixelRatio || 1) >= 1.5;
    atlas.url = '/assets/frontier/outpost/atlas' + (x2 ? '@2x' : '') + '.webp?v=' + art.VERSION;
    const im = new Image();
    im.onload = () => { atlas.k = im.naturalWidth / (art.GRID.cols * art.GRID.cell); atlas.ok = true; };
    im.src = atlas.url; atlas.img = im;
  }catch(_){}
  return atlas;
}
function drawCell(g, name, dx, dy, dw, dh){
  const art = SZF.opArt, c = art && art.CELLS && art.CELLS[name];
  if(!atlas || !atlas.ok || !c) return false;
  const cs = art.GRID.cell * atlas.k;
  try{ g.drawImage(atlas.img, c.c * cs, c.r * cs, c.w * cs, c.h * cs, dx, dy, dw, dh); }catch(_){ return false; }
  return true;
}
/* 상자·포드 그림이 아직 없을 때(코드 폴백) — 캐릭터는 유지한다 */
function rr(g, x, y, w, h, r){ g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fbPod(g, bent){
  g.strokeStyle = '#1d1b2e'; g.lineWidth = 2; g.lineCap = 'round';
  [[-14, -.1], [14, .1]].forEach(l => { g.beginPath(); g.moveTo(l[0] * .5, -18); g.lineTo(l[0] * 1.5, -1); g.stroke(); });
  g.fillStyle = '#ff9a4d'; rr(g, -17, -44, 34, 30, 12); g.fill(); g.stroke();
  g.fillStyle = '#16182c'; rr(g, -10, -35, 20, 12, 4); g.fill();
  g.strokeStyle = '#1d1b2e'; g.beginPath(); g.moveTo(0, -44); g.lineTo(0, -52); g.stroke();
  g.fillStyle = '#ff5a4a'; g.beginPath(); g.arc(0, -52, 2.2, 0, 7); g.fill();
}
function fbDeck(g, x, y, w){
  g.fillStyle = '#5a6384'; rr(g, x - w / 2, y - 4, w, 12, 5); g.fill();
  g.fillStyle = '#ffcf5a'; g.fillRect(x - w / 2 + 4, y + 4, w - 8, 2);
  g.fillStyle = '#ffb347'; g.fillRect(x - w / 2, y - 16, 4, 14); g.fillRect(x + w / 2 - 4, y - 16, 4, 14);
}
const CRATE_COL = { aly: ['#6b86c2', '#aab8e0'], prp: ['#a06ad8', '#d6b8f4'], wet: ['#46c4d6', '#b6f0f6'] };
function fbCrate(g, kind, s){
  const c = CRATE_COL[kind] || CRATE_COL.aly;
  g.strokeStyle = '#1d1b2e'; g.lineWidth = 1.6; g.fillStyle = c[0]; rr(g, -s * .42, -s * .8, s * .84, s * .66, 4); g.fill(); g.stroke();
  g.fillStyle = c[1]; g.fillRect(-s * .3, -s * .62, s * .6, s * .16);
}
const CELL_OF = { aly: 'crAly', prp: 'crPrp', wet: 'crWet' };
function drawCrate(g, kind, cx, cy, s, rot){          /* (cx,cy) = 상자 바닥 가운데 */
  g.save(); g.translate(cx, cy); if(rot) g.rotate(rot);
  if(!drawCell(g, CELL_OF[kind] || 'crAly', -s / 2, -s * .9, s, s)) fbCrate(g, kind, s);
  g.restore();
}
function arrow(g, x, y, dir, len, col){                /* dir: 'd' | 'l' | 'r' — (x,y) 가 꼬리 */
  g.save(); g.translate(x, y); if(dir === 'l') g.rotate(PI / 2); else if(dir === 'r') g.rotate(-PI / 2); else if(dir === 'u') g.rotate(PI);
  const w = 5.2;
  g.lineJoin = 'round'; g.lineWidth = 3.2; g.strokeStyle = 'rgba(8,10,24,.85)'; g.fillStyle = col;
  g.beginPath(); g.moveTo(-w * .55, 0); g.lineTo(w * .55, 0); g.lineTo(w * .55, len - 7); g.lineTo(w * 1.5, len - 7); g.lineTo(0, len + 3); g.lineTo(-w * 1.5, len - 7); g.lineTo(-w * .55, len - 7); g.closePath();
  g.stroke(); g.fill();
  g.restore();
}
/* 눈 램프 — 얼굴판 한가운데 (0,0). kind: ok wide happy blink x spiral zzz dry. look: -1..1 */
function eyes(g, kind, look){
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  const col = '#7ce7ff', dx = 5.4;
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.7;
  const lx = (look || 0) * 1.1;
  for(let s = -1; s <= 1; s += 2){
    const x = s * dx;
    if(kind === 'happy'){ g.beginPath(); g.arc(x, 1.2, 2.5, PI * 1.1, PI * 1.9); g.stroke(); }
    else if(kind === 'x'){ g.beginPath(); g.moveTo(x - 2.3, -2.3); g.lineTo(x + 2.3, 2.3); g.moveTo(x + 2.3, -2.3); g.lineTo(x - 2.3, 2.3); g.stroke(); }
    else if(kind === 'spiral'){ g.beginPath(); for(let a = 0; a < 9; a += .5){ const r = .4 + a * .3; g.lineTo(x + Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); }
    else if(kind === 'zzz'){ g.beginPath(); g.moveTo(x - 2.4, .6); g.lineTo(x + 2.4, .6); g.stroke(); }
    else if(kind === 'blink'){ g.beginPath(); g.ellipse(x, 0, 2.6, .9, 0, 0, 7); g.fill(); }
    else if(kind === 'dry'){ g.beginPath(); g.arc(x, -.4, 2.1, 0, 7); g.fill(); }
    else { const r = kind === 'wide' ? 3.5 : 2.7; g.globalAlpha = .28; g.beginPath(); g.arc(x + lx, 0, r + 2, 0, 7); g.fill(); g.globalAlpha = 1; g.beginPath(); g.arc(x + lx, 0, r, 0, 7); g.fill(); }
  }
  if(kind === 'dry'){ g.beginPath(); g.moveTo(-3, 4.6); g.lineTo(3, 4.6); g.stroke(); }
  g.restore();
}
/* 기지 실루엣 높이(논리 px) */
const SIL = { sol: 14, hab: 26, tank: 22, gh: 22, drill: 34, elec: 24, smelt: 28, rtg: 14, bat: 12, lab: 18, fab: 24, mir: 14, bea: 30, gar: 18, tube: 4, tu: 4 };
/* 정밀 노즐(연구 jet) 연료 배율 — 저장에서 직접 읽는다(연습 비행은 start() 결과가 없다). 노즐이 없으면 1 */
const fuelMulNow = () => { try { return (root.SZFO && root.SZFO.pod && root.SZFO.pod.fuelMul) ? root.SZFO.pod.fuelMul(SZF.save.get().bs) : 1; } catch(e){ return 1; } };
function silhouette(g, kind, cx, by, col, built){
  g.fillStyle = col;
  switch(kind){
    case 'sol': g.beginPath(); g.moveTo(cx - 16, by - 4); g.lineTo(cx - 9, by - 14); g.lineTo(cx + 16, by - 12); g.lineTo(cx + 12, by - 3); g.closePath(); g.fill(); g.fillRect(cx - 1, by - 5, 2, 5); break;
    case 'hab': g.beginPath(); g.arc(cx, by, 15, PI, 0); g.closePath(); g.fill(); g.fillRect(cx - 17, by - 3, 34, 3); break;
    case 'tank': rr(g, cx - 9, by - 22, 18, 22, 7); g.fill(); break;
    case 'gh': g.beginPath(); g.arc(cx, by, 15, PI, 0); g.closePath(); g.fill(); g.fillRect(cx - 16, by - 3, 32, 3); break;
    case 'drill': g.beginPath(); g.moveTo(cx, by - 34); g.lineTo(cx + 12, by); g.lineTo(cx - 12, by); g.closePath(); g.fill(); break;
    case 'elec': g.fillRect(cx - 15, by - 14, 30, 14); g.fillRect(cx + 5, by - 24, 6, 12); break;
    case 'smelt': g.fillRect(cx - 16, by - 15, 32, 15); g.fillRect(cx - 9, by - 28, 6, 14); g.fillRect(cx + 4, by - 22, 6, 8); break;
    case 'rtg': rr(g, cx - 7, by - 14, 14, 14, 3); g.fill(); break;
    case 'bat': g.fillRect(cx - 10, by - 12, 20, 12); break;
    case 'lab': g.fillRect(cx - 16, by - 10, 32, 10); g.beginPath(); g.moveTo(cx - 2, by - 10); g.lineTo(cx + 8, by - 18); g.lineTo(cx + 11, by - 14); g.lineTo(cx + 3, by - 10); g.closePath(); g.fill(); break;
    case 'fab': g.fillRect(cx - 15, by - 22, 4, 22); g.fillRect(cx + 11, by - 22, 4, 22); g.fillRect(cx - 15, by - 24, 30, 4); g.fillRect(cx - 6, by - 8, 12, 8); break;
    case 'mir': g.fillRect(cx - 1, by - 6, 2, 6); g.beginPath(); g.moveTo(cx - 10, by - 8); g.lineTo(cx + 6, by - 14); g.lineTo(cx + 10, by - 10); g.lineTo(cx - 6, by - 4); g.closePath(); g.fill(); break;
    case 'bea': g.fillRect(cx - 1.2, by - 28, 2.4, 28); g.fillRect(cx - 4, by - 22, 8, 1.6); g.fillRect(cx - 3, by - 14, 6, 1.4); g.beginPath(); g.arc(cx, by - 29, 2.4, 0, 7); g.fill();
      if(built !== false && Math.sin(((root.performance && performance.now()) || 0) / 1000 * 4) > 0){ g.save(); g.fillStyle = 'rgba(255,150,120,.95)'; g.beginPath(); g.arc(cx, by - 29, 1.7, 0, 7); g.fill(); g.restore(); } break;
    case 'gar': g.beginPath(); g.moveTo(cx - 17, by); g.quadraticCurveTo(cx - 17, by - 18, cx, by - 18); g.quadraticCurveTo(cx + 17, by - 18, cx + 17, by); g.closePath(); g.fill(); break;
    default: g.fillRect(cx - 14, by - 3, 28, 3);
  }
}

/* ═════════════════════════════ 열기 ═════════════════════════════ */
let live = null;

function open(id, o){
  o = o || {};
  if(live) return live.handle;
  const none = { close(){ return Promise.resolve(); }, closed: Promise.resolve() };
  const ops = SZF.outpostOps, Z = root.SZFO;
  if(!ops || !ops.pod || !Z || !Z.pod) return none;
  let v0 = null;
  try{ v0 = ops.view(id); }catch(e){ console.error(e); }
  const pv0 = ops.pod.view(id);
  const world = Z.pod.world(id);
  if(!v0 || !pv0 || !world){ H.deny('none'); return none; }
  atlasLoad();
  const TAB = Z.pod.TABLE;

  const L = ui.screen({ cls: 'szf-hs-layer', onClose: () => closed() });
  const Q = live = { id, L, v: v0, timers: [], raf: 0, last: 0, G: null, ro: null, pk: Math.floor(SZF.now() / 60000) % 997, listeners: [], dead: false,
    handle: null, F: { x: 0, y: 0, w: 360, h: 380, s: 1, ox: 0, oy: 0, cw: 360, ch: 640 }, parts: [], rings: [], stars: [], kitAly: TAB.eco.kitToAly,
    inp: { thr: 0, side: 0, ptr: null }, keys: { thr: false, l: false, r: false }, paused: false, tipGone: false, ghostRuns: 0 };
  Q.handle = { close(){ L.close(); return L.closed.then(() => {}); }, closed: L.closed.then(() => {}) };
  const T = (fn, ms) => { const h = setTimeout(() => { if(live === Q) fn(); }, ms); Q.timers.push(h); return h; };
  const on = (tgt, ev, fn, opt) => { tgt.addEventListener(ev, fn, opt); Q.listeners.push([tgt, ev, fn, opt]); };

  const sh = H.shell(L, id, v0, 'szf-hs-pd');
  const R = sh.root, wrap = sh.wrap;
  R.classList.add('pd');
  R.addEventListener('contextmenu', e => e.preventDefault());

  /* ───── DOM ───── */
  const cv = el('canvas', 'pd-cv'); cv.setAttribute('aria-hidden', 'true');
  R.insertBefore(cv, wrap);
  const g = cv.getContext('2d');
  const head = el('header', 'pd-head');
  const xb = H.xBtn(() => L.close());
  const fuel = el('div', 'pd-fuel'); fuel.setAttribute('role', 'img'); fuel.setAttribute('aria-label', t('op.pd.fuel'));
  fuel.innerHTML = '<svg class="fi" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2.5c1.2 3.4 5.6 5.6 5.6 10.6A5.6 5.6 0 0 1 12 18.7a5.6 5.6 0 0 1-5.6-5.6c0-2.2 1-3.6 2-4.8.5 1.6 1.2 2.2 2 2.4C10 8.6 10.5 5.4 12 2.5z" fill="#ffb347" stroke="#1d1b2e" stroke-width="1.4" stroke-linejoin="round"/></svg><span class="tr"><i></i></span>';
  const fillEl = fuel.querySelector('.tr i');
  const chip = el('div', 'pd-chip', '<span class="ci"></span><b class="szf-num"></b>');
  head.append(xb, fuel, chip);
  const field = el('div', 'pd-field');
  const tip = el('div', 'pd-tip'); tip.textContent = t('op.pd.tip');
  const pad = el('div', 'pd-pad'); pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', t('op.pd.pad'));
  pad.innerHTML = '<div class="b1"><i class="ar l">' + ic('back', 26) + '</i><i class="ar r">' + ic('next', 26) + '</i></div>' +
    '<div class="b2"><i class="ar l">' + ic('back', 26) + '</i><span class="fl"><svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d="M12 2.5c1.2 3.4 5.6 5.6 5.6 10.6A5.6 5.6 0 0 1 12 18.7a5.6 5.6 0 0 1-5.6-5.6c0-2.2 1-3.6 2-4.8.5 1.6 1.2 2.2 2 2.4C10 8.6 10.5 5.4 12 2.5z" fill="currentColor" stroke="#1d1b2e" stroke-width="1.2" stroke-linejoin="round"/></svg></span><i class="ar r">' + ic('next', 26) + '</i></div><i class="dot"></i>';
  const dot = pad.querySelector('.dot');
  const foot = el('footer', 'pd-foot');
  const autoB = H.btn('cy', 'auto', t('op.pd.auto'), () => doAuto());
  autoB.classList.add('pd-auto');
  const asst = el('div', 'pd-asst', ic('assist', 18) + '<span></span>'); asst.hidden = true;
  asst.querySelector('span').textContent = t('op.pd.assist');
  foot.append(autoB, asst);
  wrap.append(head, field, tip, pad, foot);
  const res = el('div', 'pd-res'); res.hidden = true; field.append(res);
  const pauseEl = el('div', 'pd-pause'); pauseEl.hidden = true;
  const resumeB = H.btn('gold', 'next', t('op.pd.resume'), () => resume()); resumeB.classList.add('pd-resume');
  pauseEl.append(resumeB); field.append(pauseEl);
  const ghost = el('div', 'hs-fg pd-ghost', '<svg viewBox="0 0 40 56" width="40" height="56" aria-hidden="true"><path d="M15 4.5a5 5 0 0 1 10 0V24l8.2 2.1a6 6 0 0 1 4.3 7.2L34.4 52H16.3L8.5 37.6a4 4 0 0 1 5.9-5.1L15 33z" fill="rgba(255,255,255,.9)" stroke="#1d1b2e" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="rp"></span>');
  ghost.hidden = true; R.append(ghost);

  /* ───── 별·능선·기지 실루엣 재료 ───── */
  const rs = mulb(Z.play.fnv('pod-sky|' + id));
  for(let i = 0; i < 70; i++) Q.stars.push({ x: rs(), y: rs() * .85, r: rs() < .12 ? 1.5 : .8, a: .35 + rs() * .55 });
  const ridge = []; { const rr2 = mulb(Z.play.fnv('pod-ridge|' + id)); for(let i = 0; i <= 14; i++) ridge.push(rr2()); }
  const pal = (SZF.opArt && SZF.opArt.palette) ? SZF.opArt.palette(v0.env && v0.env.pal) : { g: '#d6d4da', r: '#bab8c0' };
  const sil = [];                                                    /* 열(0~5)마다 하나 — 키 큰 것 우선 */
  { const nowT = SZF.now(), cols = {};
    ((v0.base && v0.base.m) || []).forEach(m => {
      const k = (Z.ID && Z.ID[m[0]]) || m[0], x = m[1] | 0; if(x < 0 || x > 5 || SIL[k] == null) return;   /* m[0] 은 두 글자 코드 → 모듈 id 로 */
      const built = (+m[3] || 0) <= nowT, h = SIL[k] * (built ? 1 : .8);
      if(!cols[x] || h > cols[x].h) cols[x] = { k, h, built };
    });
    Object.keys(cols).forEach(x => sil.push({ x: +x, k: cols[x].k, built: cols[x].built })); }

  /* ───── 크기 ───── */
  function fit(){
    if(live !== Q) return;
    const rb = R.getBoundingClientRect(), fb = field.getBoundingClientRect();
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(rb.width)), ch = Math.max(1, Math.round(rb.height));
    if(cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)){ cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; }
    const F = Q.F; F.dpr = dpr; F.cw = cw; F.ch = ch;
    F.x = fb.left - rb.left; F.y = fb.top - rb.top; F.w = Math.max(1, fb.width); F.h = Math.max(1, fb.height);
    F.s = Math.max(.2, Math.min(1.2, F.h / FH, F.w / FW));
    F.ox = F.x + (F.w - FW * F.s) / 2; F.oy = F.y + F.h - FH * F.s;
    const s = H.size(L);
    R.classList.toggle('wide', s.wide);
    R.classList.toggle('narrow', s.w < 340);
    Q.wide = s.wide;
  }
  fit();
  if(root.ResizeObserver){ Q.ro = new root.ResizeObserver(fit); Q.ro.observe(R); }
  T(fit, 60); T(fit, 400);

  /* ───── 입자(진공: 공기 저항 0) ───── */
  const cap = () => (ui.lo ? 40 : 120);
  const PG = 90 + world.ga * 7;                                      /* 눈에 보이는 포물선을 위한 연출용 중력 */
  function spawn(kind, x, y, vx, vy, life, size, col, add){
    if(ui.calm || Q.parts.length >= cap()) return;
    Q.parts.push({ k: kind, x, y, vx, vy, life: 0, max: life, s: size, col, add: !!add, rot: Math.random() * 6.28 });
  }
  function ring(x, y, r1, col, lw){ if(ui.calm || Q.rings.length > 12) return; Q.rings.push({ x, y, life: 0, max: .55, r1, col, lw: lw || 3 }); }
  function burstUp(x, y, n, kind, col, v0, v1){
    for(let i = 0; i < n; i++){ const a = -PI / 2 + (Math.random() - .5) * 2.4, sp = v0 + Math.random() * (v1 - v0);
      spawn(kind, x, y, Math.cos(a) * sp, Math.sin(a) * sp, .5 + Math.random() * .5, 1.6 + Math.random() * 1.8, col, kind !== 'dust'); }
  }
  function sideDust(x, y, n, spread){
    for(let i = 0; i < n; i++){ const d = i % 2 ? 1 : -1, sp = 50 + Math.random() * (spread || 90);
      spawn('dust', x + d * 4, y, d * sp, -(8 + Math.random() * 46), .5 + Math.random() * .45, 2.4 + Math.random() * 2.4, '#d8d2c6', false); }
  }

  /* ───── 한 판 ───── */
  const inpNow = () => ({ thr: (Q.inp.thr || Q.keys.thr) ? 1 : 0, side: Q.inp.side !== 0 ? Q.inp.side : ((Q.keys.r ? 8 : 0) - (Q.keys.l ? 8 : 0)) });

  function begin(kind){
    clearTimeout(Q.ghostT); stopGhost();
    Q.timers.forEach(clearTimeout); Q.timers = [];
    Q.parts.length = 0; Q.rings.length = 0;
    res.hidden = true; res.innerHTML = ''; pauseEl.hidden = true;
    let seed, n = -1, assist = 0, tut = false, left = 0;
    let rv = null;
    if(kind === 'real'){
      rv = ops.pod.start(id);
      if(rv && rv.ok){ seed = rv.seed; n = rv.n; assist = rv.assist; tut = !!rv.practice; left = rv.left; }
      else kind = 'prac';                                            /* 오늘 몫이 없다 — 연습만 */
    }
    Q.dayOut = !(rv && rv.ok);
    if(kind === 'prac'){ Q.pk++; seed = Z.pod.seedPractice(id, Q.pk); n = -1; assist = 0; }
    let bw = 0;                                                      /* 착륙 신호등: 진짜 비행은 start() 가 본 값, 연습은 시작할 때마다 새로 읽는다 */
    if(kind === 'real' && rv && rv.ok) bw = rv.bw === 1 ? 1 : 0;
    else { try{ const pv = ops.pod.view(id); bw = pv && pv.bw === 1 ? 1 : 0; }catch(_){ bw = 0; } }
    const fm = fuelMulNow();
    const ps = Z.pod.make(seed, id, assist, fm);
    if(!ps){ L.close(); return; }
    const G = Q.G = { kind, seed, n, assist, tut, left, ps, rec: Z.pod.recorder(), phase: 'hold', hold: 0, lamps: 0, auto: false, acc: 0, thrOn: false, side: 0,
      fl: 0, tilt: 0, sx: 1, sy: 1, bump1: false, bumpW: false, bumpAt: -9, burnT: 0, warnT: 0, lowT: 0, lowFlag: false, sput: false, goldPrev: false, goldFlash: 0,
      t: 0, bw, guide: kind === 'prac' || tut || bw === 1, land: null, demoThr: false, demoSide: 0, gThr: false, gSide: 0, clampOpen: 0, eyeBlink: 0, grade: null, done: null,
      cargo: (rv && rv.ok && rv.cargo && rv.cargo.kind) || ps.cargo.kind, fz: 0 };   /* 실제 짐 = 규칙이 정한 것(창고가 가득이면 물·식량 포드가 합금 상자) */
    if(G.guide){                                                     /* 대기 중에도 '여기서 눌러요' 높이를 미리 보여 준다 — 입력 없는 낙하가 점선과 만나는 높이 */
      const c = Z.pod.make(seed, id, assist, fm);
      for(let i = 0; i < 1500 && !c.done; i++){ const cu = Z.pod.cues(c, { guide: true }); if(c.vy > 0 && cu.guideY != null && cu.guideY >= c.y){ G.holdGuide = c.y; break; } Z.pod.step(c, 0, 0); }
    }
    chip.classList.toggle('prac', kind === 'prac');
    paintChip(rv && rv.ok ? left : 0);
    asst.hidden = !(assist > 0);
    const bl = Math.min(1.3, (assist >= 1 ? TAB.assist.fuelMul : 1) * fm);   /* 막대 그림은 1.3 에서 멈춘다(320px 발치 줄이 안 넘치게) — 규칙 숫자는 그대로 */
    fuel.style.setProperty('--fw', bl.toFixed(2));
    /* 폭이 막혀 막대가 더 길어질 수 없는 곳(320px)에서도 보이는 표: 보너스(보조 ×·연구 ×)가 탱크에서 차지하는 몫을 막대 끝의 금빛 토막으로 */
    const bm = (assist >= 1 ? TAB.assist.fuelMul : 1) * fm, bshare = bm > 1.0001 ? 1 - 1 / bm : 0;
    fuel.style.setProperty('--fb', (bshare * 100).toFixed(1) + '%');
    fuel.querySelector('.tr').classList.toggle('bon', bshare > 0);
    G.fbp = bshare * 100;                                            /* 보너스 몫(%) — fuelPaint 가 '아직 탱크에 남은 보너스' 폭(--bw)을 낸다 */
    autoB.disabled = false; autoB.style.visibility = '';
    fuelPaint(true);
    tip.style.visibility = tut || !Q.tipGone ? '' : 'hidden';
    tip.hidden = false;
    if(tut && !Q.tipGone){ Q.ghostT = setTimeout(() => { if(live === Q && Q.G === G && G.phase === 'hold') startGhost(); }, 700); }
    padLit();
  }
  function paintChip(left){
    const G = Q.G;
    const cb = chip.querySelector('b'), ci = chip.querySelector('.ci');
    if(G && G.kind === 'prac' && Q.dayOut){ ci.innerHTML = ic('lock', 16); cb.textContent = t('op.pd.tomorrow'); chip.classList.add('out'); }
    else if(G && G.kind === 'prac'){ ci.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="9" r="1.4" fill="currentColor"/><circle cx="15" cy="15" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>'; cb.textContent = t('op.pd.practice'); chip.classList.remove('out'); }
    else { ci.innerHTML = ic('pod', 16); cb.textContent = t('op.pd.today', { n: left, m: TAB.eco.dayMax }); chip.classList.remove('out'); }
    chip.setAttribute('aria-label', cb.textContent);
  }

  function release(){
    const G = Q.G; if(!G || G.phase !== 'hold') return;
    G.phase = 'fly'; G.t = 0; G.acc = 0; G.clampAt = 0;
    stopGhost(); Q.tipGone = true; tip.style.visibility = 'hidden';
    G.sy = 1.18; G.sx = .92;
    const p = podPt();
    for(let i = 0; i < 8; i++){ const a = -PI / 2 + (i - 3.5) * .5; spawn('spark', p.x, p.y - 46, Math.cos(a) * 70, Math.sin(a) * 70 + 10, .3, 1.8, '#ffe9a0', true); }
    ring(p.x, p.y - 46, 22, '#ffe9a0', 2.4);
    sfx('opPdDrop'); H.hap(14);
  }
  const podPt = () => ({ x: Q.G.ps.x, y: GY - Q.G.ps.y });

  function doAuto(){
    const G = Q.G;
    if(!G || G.auto || G.phase === 'land' || G.phase === 'res') return;
    G.auto = true; autoB.disabled = true;
    Q.inp.thr = 0; Q.inp.side = 0; Q.keys.thr = Q.keys.l = Q.keys.r = false; padLit();
    if(G.phase === 'hold'){ G.hold = 99; release(); }
  }

  /* ───── 입력: 패드 ───── */
  function padRead(e){
    const r = pad.getBoundingClientRect();
    const nx = clamp((e.clientX - (r.left + r.width / 2)) / (r.width / 2), -1, 1);
    const ny = clamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1);
    const a = Math.abs(nx);
    const s = a < .12 ? 0 : clamp((a - .12) / (.88 * .8), 0, 1) * (nx < 0 ? -1 : 1);
    Q.inp.side = Math.round(s * TAB.side);
    Q.inp.thr = ny >= .38 ? 1 : 0;
    Q.dotX = nx; Q.dotY = ny;
    padLit();
  }
  function padLit(){
    const e = inpNow(), G = Q.G;
    const dT = G && (G.demoThr || G.gThr), dS = G ? (G.demoSide || G.gSide || 0) : 0;
    const thr = e.thr || dT, sd = e.side || dS;
    pad.classList.toggle('thr', !!thr);
    pad.classList.toggle('lt', sd < 0); pad.classList.toggle('rt', sd > 0);
    pad.style.setProperty('--sa', (Math.abs(sd) / 8).toFixed(2));
    pad.classList.toggle('down', Q.inp.ptr != null);
    if(Q.inp.ptr != null){
      dot.style.left = ((Q.dotX + 1) * 50) + '%'; dot.style.top = (Q.dotY * 100) + '%';
    }
  }
  function frozen(){ const G = Q.G; return !G || G.auto || G.phase === 'land' || G.phase === 'res' || Q.paused; }
  on(pad, 'pointerdown', e => {
    if(e.button > 0 || Q.inp.ptr != null) return;
    e.preventDefault();
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    if(frozen()) return;
    Q.inp.ptr = e.pointerId;
    try{ pad.setPointerCapture(e.pointerId); }catch(_){}
    padRead(e);
    if(Q.G.phase === 'hold') release();
    else if(!Q.tipGone){ Q.tipGone = true; tip.style.visibility = 'hidden'; }
  });
  on(pad, 'pointermove', e => { if(e.pointerId === Q.inp.ptr){ e.preventDefault(); padRead(e); } });
  const padUp = e => { if(e.pointerId !== Q.inp.ptr) return; Q.inp.ptr = null; Q.inp.thr = 0; Q.inp.side = 0; padLit(); };
  on(pad, 'pointerup', padUp); on(pad, 'pointercancel', padUp); on(pad, 'lostpointercapture', padUp);
  on(pad, 'contextmenu', e => e.preventDefault());

  /* ───── 입력: 키보드 ───── */
  const KEY = { ' ': 'thr', 'ArrowUp': 'thr', 'w': 'thr', 'W': 'thr', 'ArrowLeft': 'l', 'a': 'l', 'A': 'l', 'ArrowRight': 'r', 'd': 'r', 'D': 'r' };
  on(D, 'keydown', e => {
    if(live !== Q || e.ctrlKey || e.metaKey || e.altKey) return;
    const G = Q.G; if(!G) return;
    const k = KEY[e.key];
    if(G.phase === 'res'){
      if(e.key === 'Enter'){ const p = res.querySelector('.pd-prim'); if(p){ e.preventDefault(); p.click(); } }
      else if(e.key === 'r' || e.key === 'R'){ const p = res.querySelector('.pd-sec.prac'); if(p){ e.preventDefault(); p.click(); } }
      return;
    }
    if(!k || (G.phase !== 'hold' && G.phase !== 'fly')) return;
    e.preventDefault();
    if(e.repeat || Q.paused || G.auto) return;
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    Q.keys[k] = true; padLit();
    if(G.phase === 'hold') release();
  });
  on(D, 'keyup', e => {
    const k = KEY[e.key]; if(!k) return;
    if(Q.G && (Q.G.phase === 'hold' || Q.G.phase === 'fly')) e.preventDefault();
    Q.keys[k] = false; padLit();
  });

  /* ───── 연습 유령: 유령 포드가 진짜 레슨을 날아 주고, 손가락 유령이 그 입력을 따라 누른다 ─────
     유령 비행은 규칙의 순수 함수(make·autopilot·step)를 같은 씨앗에서 따로 돌려 미리 계산한 프레임표다(60Hz 틱).
     진짜 ps·입력 로그·저장은 건드리지 않는다. 첫 누름(release)에서 사라지고, 그 전에는 끝나면 다시 처음부터 돈다.
     움직임 줄이기(ui.calm)에서는 움직이지 않고 두 장면(떨어지는 중 · 누를 높이)만 정지 화면으로 보여 준다. */
  function ghostPlan(G){
    const gp = Z.pod.make(G.seed, id, G.assist, fuelMulNow()), fr = [];
    const snap = (a, cu) => ({ x: gp.x, y: gp.y, vx: gp.vx, vy: gp.vy, thr: a.thr, side: a.side8, c: cu.vy });
    for(let i = 0; i < 1800 && !gp.done; i++){
      const a = Z.pod.autopilot(gp);
      fr.push(snap(a, Z.pod.cues(gp, { guide: true })));
      Z.pod.step(gp, a.thr, a.side8);
    }
    fr.push(snap({ thr: 0, side8: 0 }, Z.pod.cues(gp, { guide: true })));
    /* 손가락용 — 자동조종은 속도 곡선을 따라 분사를 껐다 켜므로, 앞뒤 6틱을 합쳐 '누르고 있는 것'으로 보인다 */
    for(let i = 0; i < fr.length; i++){
      const lo = Math.max(0, i - 6), hi = Math.min(fr.length - 1, i + 6); let p = 0, sd = 0;
      for(let k = lo; k <= hi; k++){ if(fr[k].thr) p = 1; sd += fr[k].side; }
      fr[i].fp = p; fr[i].fs = sd / (hi - lo + 1);
    }
    return fr;
  }
  const ghostRp = () => { const q = ghost.querySelector('.rp'); if(!q) return; q.classList.remove('go'); void q.offsetWidth; q.classList.add('go'); };
  function stopGhost(){
    Q.ghostRun = (Q.ghostRun || 0) + 1; clearTimeout(Q.ghostT);
    Q.gh = null;
    ghost.hidden = true; ghost.style.opacity = 0;
    if(Q.G){ Q.G.demoThr = false; Q.G.demoSide = 0; Q.G.gThr = false; Q.G.gSide = 0; padLit(); }
  }
  function startGhost(){
    stopGhost();
    const G = Q.G; if(!G || G.phase !== 'hold') return;
    const fr = ghostPlan(G);
    const gh = Q.gh = { fr, i: 0, t: 0, st: 'lead', loops: 0, calm: !!ui.calm, fpPrev: 0, a: 0, b: 0 };
    ghost.hidden = false; ghost.style.transition = 'none'; ghost.style.opacity = 0;
    if(gh.calm){                                                     /* 두 장면: 처음 떨어질 때(화살표가 바뀌기 시작) · 누를 높이 */
      let bi = fr.findIndex(f => f.thr); if(bi < 0) bi = fr.length - 1;
      gh.b = bi; gh.a = Math.max(0, Math.floor(bi * .55)); gh.st = 'still'; gh.i = bi;
    }
  }
  function ghostTick(dt){
    const gh = Q.gh, G = Q.G; if(!gh || !G) return;
    const fr = gh.fr, last = fr.length - 1;
    let op = 1;
    gh.t += dt;
    if(gh.st === 'lead'){ op = clamp(gh.t / .4, 0, 1); gh.i = 0; if(gh.t >= .8){ gh.st = 'play'; gh.t = 0; } }
    else if(gh.st === 'play'){ gh.i = Math.min(last, Math.floor(gh.t * 60)); if(gh.i >= last){ gh.st = 'rest'; gh.t = 0; } }
    else if(gh.st === 'rest'){ gh.i = last; if(gh.t >= 1.2){ gh.st = 'fade'; gh.t = 0; } }
    else if(gh.st === 'fade'){ gh.i = last; op = clamp(1 - gh.t / .35, 0, 1); if(gh.t >= .35){ gh.st = 'lead'; gh.t = 0; gh.i = 0; gh.loops++; } }
    const f = fr[gh.i];
    const fp = gh.st === 'lead' ? 0 : f.fp, fs = gh.st === 'lead' ? 0 : f.fs;
    const rb = R.getBoundingClientRect(), pr = pad.getBoundingClientRect();
    const px = pr.left + pr.width / 2 - rb.left + (fs / 8) * pr.width * .34, py = pr.top + pr.height * .72 - rb.top + (1 - op) * 36;
    ghost.style.opacity = op.toFixed(2);
    ghost.style.transform = 'translate(' + Math.round(px - 20) + 'px,' + Math.round(py - 5) + 'px) scale(' + (fp ? .84 : 1) + ')';
    if(fp && !gh.fpPrev) ghostRp();
    gh.fpPrev = fp;
    const th = !!fp, sd = Math.round(fs);
    if(G.gThr !== th || G.gSide !== sd){ G.gThr = th; G.gSide = sd; padLit(); }
  }
  function ghostStill(){                                              /* 움직임 줄이기: 손가락은 누른 자세로 고정 */
    const gh = Q.gh, G = Q.G; if(!gh || !gh.calm || gh.placed) return;
    gh.placed = true;
    const rb = R.getBoundingClientRect(), pr = pad.getBoundingClientRect();
    ghost.style.opacity = 1;
    ghost.style.transform = 'translate(' + Math.round(pr.left + pr.width / 2 - rb.left - 20) + 'px,' + Math.round(pr.top + pr.height * .72 - rb.top - 5) + 'px) scale(.84)';
    G.gThr = true; G.gSide = 0; padLit();
  }

  /* ───── 일시정지 ───── */
  function pause(){
    if(Q.paused || live !== Q) return;
    const G = Q.G; if(!G || (G.phase !== 'hold' && G.phase !== 'fly')) return;
    Q.paused = true; Q.inp.thr = 0; Q.inp.side = 0; Q.inp.ptr = null; Q.keys.thr = Q.keys.l = Q.keys.r = false; padLit();
    pauseEl.hidden = false; stopGhost();
  }
  function resume(){
    if(!Q.paused) return;
    Q.paused = false; pauseEl.hidden = true; Q.last = performance.now();
    if(Q.G && Q.G.tut && Q.G.phase === 'hold' && !Q.tipGone) Q.ghostT = setTimeout(() => { if(live === Q && Q.G && Q.G.phase === 'hold') startGhost(); }, 500);
  }
  on(D, 'visibilitychange', () => { if(D.hidden) pause(); else Q.last = performance.now(); });
  on(root, 'blur', () => { const now = performance.now(); if(Q.lastDown && now - Q.lastDown < 300) return; pause(); });
  on(R, 'pointerdown', () => { Q.lastDown = performance.now(); }, true);

  /* ───── 시뮬 한 걸음 ───── */
  function stepSim(dt){
    const G = Q.G, ps = G.ps;
    G.acc += dt * (G.auto ? TAB.auto.ticksPerFrame : 1);
    let n = 0;
    while(G.acc >= TAB.dt && !ps.done && n < 12){
      G.acc -= TAB.dt; n++;
      let thr, sd;
      if(G.auto){ const a = Z.pod.autopilot(ps); const f = G.rec.feed(ps.tick, a.thr, a.side8); thr = f.thr; sd = f.side8; }
      else { const e = inpNow(); const f = G.rec.feed(ps.tick, e.thr, e.side); thr = f.thr; sd = f.side8; }
      const fuel0 = ps.fuel;
      Z.pod.step(ps, thr, sd);
      G.thrOn = !!thr && fuel0 > 0; G.side = fuel0 > 0 ? sd : 0;
      if(ps.bump === 1 && !G.bump1){ G.bump1 = true; bump(1); } else if(ps.bump !== 1) G.bump1 = false;
      if(ps.bump === 2 && !G.bumpW){ G.bumpW = true; bump(2); } else if(ps.bump !== 2) G.bumpW = false;
      if(ps.fuel <= 0 && fuel0 > 0 && (thr || sd)){ if(!G.sput){ G.sput = true; sfx('opPdSput'); } }
      if(Z.pod.timedOut(ps)){ ps.done = true; ps.y = 0; ps.vy = 99; }
    }
    if(G.acc > .1) G.acc = 0;
    if(ps.done) touchdown();
  }
  function bump(kind){
    const G = Q.G, now = G.t;
    if(now - G.bumpAt < .25) return; G.bumpAt = now;
    const p = podPt();
    if(kind === 1){ G.sy = .86; G.sx = 1.08; for(let i = 0; i < 6; i++){ const a = PI / 2 + (i - 2.5) * .45; spawn('spark', p.x, p.y - 48, Math.cos(a) * 80, Math.sin(a) * 60, .3, 1.8, '#ffe9a0', true); } }
    else { G.sx = .88; G.sy = 1.06; const d = G.ps.x < PADX ? -1 : 1; for(let i = 0; i < 5; i++) spawn('spark', p.x + d * 18, p.y - 22 + i * 3, -d * (30 + Math.random() * 60), (Math.random() - .5) * 80, .3, 1.7, '#ffe9a0', true); }
    sfx('opPdBump'); H.hap(10);
  }

  /* ───── 터치다운 ───── */
  function touchdown(){
    const G = Q.G, ps = G.ps;
    G.phase = 'land';
    Q.inp.thr = 0; Q.inp.side = 0; Q.keys.thr = Q.keys.l = Q.keys.r = false; padLit();
    const lg = Z.pod.grade(ps, ps.assist);
    G.stats = { vy: lg.vy, vx: lg.vx, dx: lg.dx, fuelLeft: ps.fuel };
    let gr = G.auto ? 'auto' : lg.g;
    let dn = null;
    if(G.kind === 'real'){
      try{ dn = ops.pod.done(id, G.auto ? { n: G.n, auto: true, bw: G.bw } : { n: G.n, log: G.rec.log, bw: G.bw }); }catch(e){ console.error(e); }
      if(dn && dn.ok && !dn.retry){ gr = dn.grade; G.assist2 = dn.assist; if(dn.cargo) G.cargo = dn.cargo; G.ctrGot = (dn.got && dn.got.ctr > 0) ? dn.got.ctr | 0 : 0; }
      else if(dn && dn.ok && dn.retry){ gr = 0; G.retry = true; }
      else { G.fail = (dn && dn.why) || 'none'; }
      if(G.fail === 'stale'){ try{ ui.toast({ icon: 'lock', text: t('op.pd.stale'), ms: 2200 }); }catch(_){} }
      else if(G.fail === 'day'){ try{ ui.toast({ icon: 'lock', text: t('op.pd.tomorrow'), ms: 2000 }); }catch(_){} }
      else if(G.fail){ try{ ui.toast({ icon: 'lock', text: t('op.pd.noRw'), ms: 2400 }); }catch(_){} }
    }
    G.done = dn; G.grade = gr;
    if(dn && dn.ok && !dn.retry){
      Q.view = null;
      try{ if(typeof o.onDone === 'function') o.onDone({ play: 'pod', rewarded: true, grade: gr, got: dn.got }); }catch(e){ console.error(e); }
    }
    const gi = gr === 'auto' ? 3 : gr;
    const fz = gi === 2 ? .11 : gi === 1 ? .06 : gi === 0 ? .14 : 0;
    G.land = { t: 0, gi, fz: ui.calm ? 0 : fz, spawned: false, cardAt: gi === 2 ? 1.15 : gi === 1 ? .95 : gi === 0 ? 1.25 : .85, card: false, crate: null, sprite: 'pod', ctr: G.ctrGot | 0 };
    G.freeze = G.land.fz;
    paintChip(dn && dn.ok && !dn.retry ? dn.left : G.left);
    if(gi === 0 && ps.fuel <= 0) G.dry = true;
    autoB.style.visibility = 'hidden';
    G.lastFuel = ps.fuel;
  }
  function landSpawn(){
    const G = Q.G, Ld = G.land, ps = G.ps, p = podPt(), gi = Ld.gi;
    const hop = 6 * (world.ga / 18);
    Ld.hop = hop; Ld.spawned = true;
    if(gi === 2){
      ring(p.x, p.y - 2, 40, '#ffd86b', 3.4); T(() => ring(p.x, p.y - 2, 60, '#fff2b0', 2.2), 120);
      for(let i = 0; i < 16; i++){ const a = -PI / 2 + (Math.random() - .5) * 2.6, sp = 70 + Math.random() * 130; spawn('ember', p.x, p.y - 8, Math.cos(a) * sp, Math.sin(a) * sp, .6 + Math.random() * .4, 1.8 + Math.random() * 1.6, i % 3 ? '#ffd86b' : '#ff9a4a', true); }
      for(let i = 0; i < 6; i++) spawn('glint', p.x + (Math.random() - .5) * 40, p.y - 20 - Math.random() * 20, 0, -(10 + Math.random() * 30), .7 + Math.random() * .4, 2.2, '#fff6c8', true);
      sfx('opPdPerf'); H.hap(20);
    } else if(gi === 1){ sideDust(p.x, p.y - 2, 14, 80); sfx('opPdSoft'); H.hap(10); }
    else if(gi === 0){
      burstUp(p.x, p.y - 6, 10, 'spark', '#ffe9a0', 60, 170); sideDust(p.x, p.y - 2, 8, 100);
      Ld.crate = { x: p.x, y: -6, vx: (ps.x < PADX ? 1 : -1) * 70, vy: -170, rot: 0, vr: 5, bounces: 0 };
      sfx('opPdBonk'); H.hap(35);
    } else { sideDust(p.x, p.y - 2, 6, 50); sfx('opPdAuto'); }
  }
  function landUpdate(dt){
    const G = Q.G, Ld = G.land;
    if(G.freeze > 0){ G.freeze -= dt; return; }
    if(!Ld.spawned){ landSpawn(); if(Ld.ctr > 0){ ring(PADX, GY - 1, 30, '#ffd86b', 2.6); for(let i = 0; i < 6; i++) spawn('glint', PADX + (Math.random() - .5) * 26, GY - 6 - Math.random() * 10, 0, -(14 + Math.random() * 26), .7 + Math.random() * .4, 2, '#fff2b0', true); } }
    Ld.t += dt;
    const u = Ld.t - Ld.fz > 0 ? Ld.t - Ld.fz : Ld.t;
    const gi = Ld.gi;
    Ld.u = u;
    if(gi === 2){ if(u > .5 && Ld.sprite !== 'open'){ Ld.sprite = 'open'; sfx('opPdCrate'); const p = podPt(); for(let i = 0; i < 5; i++) spawn('glint', p.x + (Math.random() - .5) * 20, p.y - 34, (Math.random() - .5) * 30, -(20 + Math.random() * 40), .8, 2.4, '#fff6c8', true); } }
    else if(gi === 1 || gi === 3){ if(u > (gi === 1 ? .4 : .5) && Ld.sprite !== 'open'){ Ld.sprite = 'open'; sfx('opPdCrate'); } }
    if(Ld.ctr > 0 && !Ld.ctrSnd && u > (gi === 2 ? .62 : .52)){ Ld.ctrSnd = true; sfx('opPdCrate'); }
    else if(gi === 0){
      if(u > .16) Ld.sprite = 'bent';
      const c = Ld.crate;
      if(c){
        c.vy += 560 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
        if(c.y > 0){ c.y = 0; if(c.bounces < 2){ c.vy = -Math.abs(c.vy) * .46; c.vx *= .7; c.vr *= .6; c.bounces++; const q = { x: c.x, y: GY + c.y }; for(let i = 0; i < 3; i++) spawn('spark', q.x, q.y - 4, (Math.random() - .5) * 90, -30 - Math.random() * 40, .25, 1.4, '#ffe9a0', true); } else { c.vy = 0; c.vx = 0; c.vr = 0; c.y = 0; } }
      }
    }
    if(!Ld.card && Ld.t >= Ld.cardAt){ Ld.card = true; showResult(); }
  }

  /* ───── 결과 카드 ───── */
  function crateEl(kind, px){
    const c = el('span', 'pd-cr'); c.style.setProperty('--cs', px + 'px');
    const art = SZF.opArt, cell = art && art.CELLS && art.CELLS[CELL_OF[kind]];
    c.innerHTML = '<i class="fb ' + kind + '">' + ic(kind === 'wet' ? 'water' : kind, Math.round(px * .5)) + '</i>';
    if(cell && atlas && atlas.url){
      const im = el('i', 'im'); const gr = art.GRID;
      im.style.backgroundImage = 'url("' + atlas.url + '")';
      im.style.backgroundSize = (gr.cols * px) + 'px ' + (gr.rows * px) + 'px';
      im.style.backgroundPosition = (-cell.c * px) + 'px ' + (-cell.r * px) + 'px';
      c.append(im);
    }
    return c;
  }
  function showResult(){
    const G = Q.G, d = G.done, gi = G.land.gi;
    G.phase = 'res';
    res.innerHTML = ''; res.hidden = false;
    const ok = !!(d && d.ok && !d.retry);
    const card = el('div', 'pd-card g' + gi + (G.fail ? ' fail' : ''));
    const noRw = !!G.fail && G.fail !== 'stale' && G.fail !== 'day';       /* 보상이 안 들어간 실패 — 등급 낱말·상자를 보여 주면 거짓말이다 */
    const word = noRw ? 'op.pd.noRw' : G.dry && gi === 0 ? 'op.pd.dry' : gi === 2 ? 'op.pd.perfect' : gi === 1 ? 'op.pd.soft' : gi === 0 ? 'op.pd.hard' : 'op.pd.autoRes';
    const top = el('div', 'pd-rtop');
    if(gi !== 0 && !noRw) top.append(crateEl(G.cargo, 60));
    const wd = el('div', 'pd-word'); wd.setAttribute('role', 'status'); wd.textContent = t(word);
    top.append(wd);
    card.append(top);
    if(gi !== 0 && !noRw){ const nm = el('div', 'pd-cname'); nm.textContent = t('op.pd.cargo.' + G.cargo); card.append(nm); }
    const chips = el('div', 'pd-chips');
    const got = ok ? d.got : null;
    if(got){
      ['aly', 'prp', 'dat', 'kit', 'water', 'food'].forEach(k => {
        const a = got[k] | 0; if(a <= 0) return;
        const c = el('span', 'pd-rc ' + k, ic(k, 20) + '<b class="szf-num">+' + a + '</b>'); c.style.visibility = 'hidden'; chips.append(c);
      });
    }
    if(got && got.ctr > 0){                                          /* 과녁 상자 — 선 아이콘 + 수. 글자 없음(이름은 이름표로만) */
      const c = el('span', 'pd-rc ctr', ic('ctr', 20) + '<b class="szf-num">+' + (got.ctr | 0) + '</b>');
      c.title = t('op.pd.ctr'); c.setAttribute('aria-label', t('op.pd.ctr') + ' +' + (got.ctr | 0)); c.style.visibility = 'hidden'; chips.append(c);
    }
    card.append(chips);
    if(got && got.kitToAly){ const nt = el('div', 'pd-note'); nt.textContent = t('op.pd.kitAly', { n: Q.kitAly }); card.append(nt); }
    const row = el('div', 'pd-rrow');
    let left = ok ? d.left : 0;
    if(!ok && !G.fail){ try{ const s2 = ops.pod.start(id); left = s2.ok ? s2.left : 0; }catch(_){} }
    const canNext = G.kind === 'real' && !G.fail && left > 0 || (G.kind === 'prac' && !Q.dayOut && left > 0);
    const mkPrac = (primary) => { const b = H.btn(primary ? 'gold' : '', null, null, () => { H.sfx('opHPop'); begin('prac'); }); b.classList.add(primary ? 'pd-prim' : 'pd-sec', 'prac');
      b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="9" r="1.5" fill="currentColor"/><circle cx="15" cy="15" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg><span class="lb"></span>';
      b.querySelector('.lb').textContent = t('op.pd.practice'); return b; };
    const mkNext = (primary) => { const b = H.btn(primary ? 'gold' : '', 'next', t('op.pd.next'), () => { H.sfx('opHPop'); begin('real'); }); b.classList.add(primary ? 'pd-prim' : 'pd-sec'); return b; };
    const mkOk = (primary) => { const b = H.btn(primary ? 'gold' : '', 'check', t('ok'), () => L.close()); b.classList.add(primary ? 'pd-prim' : 'pd-sec'); return b; };
    if(G.retry){ const b = H.btn('gold', 'retry', t('op.pd.retry'), () => { H.sfx('opHPop'); begin('real'); }); b.classList.add('pd-prim'); row.append(b, mkPrac(false)); }
    else if(G.kind === 'prac'){ row.append(mkPrac(true), canNext ? mkNext(false) : mkOk(false)); }
    else if(G.fail){ row.append(mkOk(true)); }
    else { row.append(canNext ? mkNext(true) : mkOk(true), mkPrac(false)); }
    card.append(row);
    res.append(card);
    if(card.animate && !ui.calm) card.animate([{ transform: 'translateY(-18px) scale(.9)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.3,1.3,.5,1)' });
    if(gi !== 0) H.pop(card.querySelector('.pd-cr'), 1.2);
    [].forEach.call(chips.children, (c, i) => { T(() => { c.style.visibility = ''; H.pop(c, 1.2); H.pick(i); }, 200 + i * 150); });
    const pb = row.querySelector('.pd-prim'); if(pb){ try{ pb.focus({ preventScroll: true }); }catch(_){} }
  }

  /* ───── 매 프레임 ───── */
  function fuelPaint(force){
    const G = Q.G; if(!G) return;
    const f = G.ps.fuel / G.ps.fuel0;
    const pct = Math.round(clamp(f, 0, 1) * 1000) / 10;
    if(force || G.fp !== pct){
      G.fp = pct; fuel.style.setProperty('--f', pct + '%');
      /* 보너스 토막 = 아직 탱크에 남은 보너스 연료만: 오른쪽 끝은 채움의 오른쪽 끝, 폭은 max(0, f − (1 − fb)). 보너스가 먼저 타므로 줄어들다 연료 ≤ 1 − fb 에서 사라진다 */
      fuel.style.setProperty('--bw', Math.max(0, pct - (100 - (G.fbp || 0))).toFixed(1) + '%');
    }
    const low = G.ps.fuel > 0 && G.ps.fuel < 20;
    fuel.classList.toggle('low', low);
    fuel.classList.toggle('dry', G.ps.fuel <= 0);
  }
  function update(dt){
    const G = Q.G; if(!G) return;
    const ps = G.ps;
    G.t += dt;
    /* 포드 변형 스프링 */
    const kk = 420, cc = 24;
    const spr = (k, tg) => { const v = (G['v' + k] || 0) + (kk * (tg - G[k]) - cc * (G['v' + k] || 0)) * dt; G['v' + k] = v; G[k] += v * dt; };
    if(G.phase === 'hold' || G.phase === 'fly'){
      const e = inpNow(), thrUi = G.phase === 'fly' ? G.thrOn : (G.demoThr && ps.fuel > 0);
      const tx = thrUi ? .96 : 1, ty = thrUi ? 1.06 : 1;
      if(!Q.paused){ spr('sx', tx); spr('sy', ty); }
      const tgSide = G.phase === 'fly' ? G.side : G.demoSide;
      G.tilt += ((tgSide / 8) * 8 * PI / 180 - G.tilt) * Math.min(1, dt * 9);
      const fgoal = thrUi ? 1 : 0;
      G.fl += (fgoal - G.fl) * Math.min(1, dt * (fgoal ? 11 : 20));
      G.demoOn = thrUi;
    }
    if(Q.paused) return;
    if(G.phase === 'hold'){
      if(Q.gh){ if(Q.gh.calm) ghostStill(); else ghostTick(dt); }
      if(!G.tut){
        G.hold += dt;
        const k = Math.floor(G.hold / .3);
        while(G.lamps < Math.min(3, k)){ G.lamps++; sfx('opPdLamp'); }
        if(G.hold >= 1.0 || G.auto){ release(); }
      }
    } else if(G.phase === 'fly'){
      stepSim(dt);
      if(G.phase !== 'fly') return;
      const cues = Z.pod.cues(ps, { guide: G.guide, bw: G.bw });
      G.cues = cues;
      /* 소리·입자: 분사 · 경고 · 연료 */
      if(G.thrOn){
        G.burnT -= dt; if(G.burnT <= 0){ G.burnT = .09; sfx('opPdBurn'); }
        const p = podPt(), cs = Math.cos(G.tilt), sn = Math.sin(G.tilt);
        const nx = p.x - sn * (-5.2 * 0 + 4), ny = p.y - 4;
        const rate = ui.lo ? 40 : 90;
        G.emb = (G.emb || 0) + rate * dt;
        while(G.emb >= 1){ G.emb -= 1; spawn('ember', nx + (Math.random() - .5) * 4, ny, ps.vx * .0 + (Math.random() - .5) * 14 + sn * 40, 90 + Math.random() * 60 + ps.vy * .0, .22 + Math.random() * .14, 1.4 + Math.random() * 1.3, Math.random() < .5 ? '#ffd86b' : '#ff9a4a', true); }
        if(ps.y < 70){
          G.dustT = (G.dustT || 0) - dt;
          if(G.dustT <= 0){ G.dustT = .05; const d = Math.random() < .5 ? -1 : 1; spawn('dust', p.x + d * 6, GY - 2, d * (60 + Math.random() * 90), -(8 + Math.random() * 30), .5 + Math.random() * .4, 2.2 + Math.random() * 2.2, '#d8d2c6', false); }
        }
      } else G.burnT = 0;
      if(G.side !== 0){
        G.sideT = (G.sideT || 0) - dt; if(G.sideT <= 0){ G.sideT = .12; sfx('opPdSide'); }
        const p = podPt(), d = G.side > 0 ? -1 : 1;
        if(Math.random() < dt * 40) spawn('ember', p.x + d * 12, p.y - 20, d * (60 + Math.random() * 40), (Math.random() - .5) * 14, .18, 1.3, '#bfeaff', true);
      }
      if(cues.danger){ G.warnT -= dt; if(G.warnT <= 0){ G.warnT = .25; sfx('opPdWarn'); } } else G.warnT = 0;
      if(ps.fuel > 0 && ps.fuel < 20){ G.lowT -= dt; if(G.lowT <= 0){ G.lowT = 1.4; sfx('opPdLow'); } }
      if(cues.gold && !G.goldPrev){ G.goldFlash = .5; }
      G.goldPrev = cues.gold;
      if(G.goldFlash > 0) G.goldFlash -= dt;
      fuelPaint();
    } else if(G.phase === 'land' || G.phase === 'res'){
      if(G.phase === 'land') landUpdate(dt);
      else if(G.land && G.land.crate){ landUpdate(dt); }
      fuelPaint();
      G.fl += (0 - G.fl) * Math.min(1, dt * 20);
    }
    /* 입자 */
    if(G.freeze > 0) return;
    for(let i = Q.parts.length - 1; i >= 0; i--){
      const p = Q.parts[i]; p.life += dt;
      if(p.life >= p.max){ Q.parts.splice(i, 1); continue; }
      if(p.k === 'dust' || p.k === 'spark') p.vy += PG * dt;
      else if(p.k === 'ember') p.vy += PG * .25 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if(p.k === 'dust' && p.y > GY){ p.y = GY; p.vy = 0; p.vx *= .9; }
    }
    for(let i = Q.rings.length - 1; i >= 0; i--){ const r = Q.rings[i]; r.life += dt; if(r.life >= r.max) Q.rings.splice(i, 1); }
  }

  /* ───── 그리기 ───── */
  function drawBackdrop(F, ctxT){
    const dpr = F.dpr || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, F.cw, F.ch);
    if(id !== 'm14'){
      g.fillStyle = '#fff';
      for(let i = 0; i < Q.stars.length; i++){ const s = Q.stars[i]; g.globalAlpha = s.a; g.fillRect(Math.round(s.x * F.cw), Math.round(s.y * F.ch), s.r, s.r); }
      g.globalAlpha = 1;
    } else {                                                          /* 얼음 아래 동굴 — 위로 열린 수직 갱 */
      const cx = F.ox + PADX * F.s, topY = F.y;
      g.fillStyle = 'rgba(2,3,10,.62)'; g.fillRect(0, 0, F.cw, F.ch);
      g.save(); g.globalCompositeOperation = 'destination-out';
      const rg = g.createRadialGradient(cx, topY + 6 * F.s, 4, cx, topY + 6 * F.s, 190 * F.s);
      rg.addColorStop(0, 'rgba(0,0,0,.95)'); rg.addColorStop(.55, 'rgba(0,0,0,.5)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(0, 0, F.cw, F.ch); g.restore();
      g.fillStyle = 'rgba(190,235,255,.85)'; g.beginPath(); g.ellipse(cx, topY + 4 * F.s, 52 * F.s, 12 * F.s, 0, 0, 7); g.fill();
    }
    /* 논리 좌표계로 */
    g.setTransform(dpr * F.s, 0, 0, dpr * F.s, dpr * F.ox, dpr * F.oy);
    const xl = -F.ox / F.s, xr = (F.cw - F.ox) / F.s, yb = (F.ch - F.oy) / F.s;
    /* 먼 능선 */
    g.fillStyle = shade(pal.g, .26, .9);
    g.beginPath(); g.moveTo(xl, GY);
    const nR = ridge.length - 1, span = xr - xl;
    for(let i = 0; i <= nR; i++){ const x = xl + span * i / nR; g.lineTo(x, GY - 8 - ridge[i] * 20 - (i % 3 === 0 ? 5 : 0)); }
    g.lineTo(xr, GY); g.closePath(); g.fill();
    /* 기지 실루엣 */
    sil.forEach(s => { silhouette(g, s.k, 30 + 60 * s.x, GY + 1, s.built ? shade(pal.r, .2, .92) : shade(pal.r, .3, .55), s.built); });
    /* 땅 */
    const gg = g.createLinearGradient(0, GY, 0, yb);
    gg.addColorStop(0, shade(pal.g, .62)); gg.addColorStop(.25, shade(pal.r, .44)); gg.addColorStop(1, shade(pal.r, .2));
    g.fillStyle = gg; g.fillRect(xl, GY, xr - xl, yb - GY + 2);
    g.fillStyle = shade(pal.g, .95, .5); g.fillRect(xl, GY - .5, xr - xl, 1.6);
  }
  function drawDeck(G, time){
    const dw = 112, dh = 56, topA = .493;
    const dx = PADX - dw / 2, dy = GY - dh * topA;
    /* 목표 띠 — 초록(±32), 금(±12) */
    const cues = G.cues, gold = cues && cues.gold;
    const gl = G.land && G.land.gi >= 1 ? 1 : 0;
    const pulse = .5 + .5 * Math.sin(time * 4.2);
    g.save();
    g.globalCompositeOperation = 'lighter';
    const base = G.land ? (G.land.gi === 0 ? 0 : .8) : .38 + .22 * pulse;
    g.fillStyle = 'rgba(56,224,138,' + base.toFixed(2) + ')';
    g.beginPath(); g.ellipse(PADX, GY - 1, 32, 5.2, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,210,74,' + ((gold ? .72 : .3) + (G.goldFlash > 0 ? G.goldFlash * 1.1 : 0)).toFixed(2) + ')';
    g.beginPath(); g.ellipse(PADX, GY - 1, 12, 3.2, 0, 0, 7); g.fill();
    g.restore();
    if(!drawCell(g, 'padS', dx, dy, dw, dh)) fbDeck(g, PADX, GY, dw);
    /* 위에 한 번 더 — 접시 위 표시등이 그림에 묻히지 않게 */
    g.save(); g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(56,224,138,' + (G.land && G.land.gi === 0 ? .1 : .55 + .2 * pulse).toFixed(2) + ')'; g.lineWidth = 1.6;
    g.beginPath(); g.ellipse(PADX, GY, 32, 5.4, 0, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,210,74,' + (gold ? .95 : .5) + ')'; g.lineWidth = 1.4;
    g.beginPath(); g.ellipse(PADX, GY, 12, 3.4, 0, 0, 7); g.stroke();
    g.restore();
    /* 비콘 깜빡임 */
    const bl = (Math.sin(time * 5) > 0 ? 1 : .35);
    g.save(); g.globalCompositeOperation = 'lighter';
    [[dx + dw * .112, dy + dh * .204], [dx + dw * .888, dy + dh * .204]].forEach(b => { g.fillStyle = 'rgba(255,190,80,' + (.55 * bl).toFixed(2) + ')'; g.beginPath(); g.arc(b[0], b[1], 5, 0, 7); g.fill(); });
    g.restore();
    /* 완벽 — 데크 조명이 초록으로 달린다 */
    if(G.land && G.land.gi === 2 && G.land.u != null && G.land.u < .9){
      const q = clamp(G.land.u / .8, 0, 1);
      g.save(); g.globalCompositeOperation = 'lighter';
      for(let i = 0; i < 7; i++){ const px = PADX - 48 + i * 16, a = Math.max(0, 1 - Math.abs(q * 8 - i) / 1.6);
        g.fillStyle = 'rgba(120,255,170,' + (a * .9).toFixed(2) + ')'; g.beginPath(); g.arc(px, GY, 3.4, 0, 7); g.fill(); }
      g.restore();
    }
    if(gl && G.land.gi === 1){ g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(56,224,138,.22)'; g.beginPath(); g.ellipse(PADX, GY - 1, 40, 6, 0, 0, 7); g.fill(); g.restore(); }
    if(G.bw === 1) drawBeacon(G, time);
  }
  /* 착륙 신호등(G.bw === 1 일 때만): 중앙으로 모이는 유도등 두 줄 · 마지막 150px 점선 빛기둥 · 과녁 고리. 규칙은 안 건드리고 그림만 더한다 */
  function ringGeom(){
    /* 고리 = 진짜 과녁 반지름(ctr 논리 px) 그대로 — 고리 안 = 과녁 안. 작은 화면에서 눈에 띄는 일은 고리가 아니라 위의 화살촉(mk)이 맡는다 */
    const s = Q.F.s || 1, rx = Z.pod.TABLE.bea.ctr, lw = Math.max(1.6, 2 / s), mk = 14 / s;
    return { rx, ry: rx * .34, lw, mk, css: 2 * rx * s + lw * s, mkCss: mk * s };
  }
  function drawBeacon(G, time){
    const ps = G.ps, Ld = G.land, rg = Q.ringInfo = ringGeom();
    const gold = !!((G.cues && G.cues.ctr) || (Ld && Ld.ctr > 0));
    const chase = (Ld && Ld.ctr > 0 && Ld.u != null && Ld.u < .9) ? clamp(Ld.u / .7, 0, 1) * 4.2 : -1;
    g.save(); g.globalCompositeOperation = 'lighter';
    for(let d = -1; d <= 1; d += 2){
      for(let i = 0; i < 4; i++){
        const x = PADX + d * (54 - i * 12), y = GY + 7 - i * 1.5;
        const a = .35 + .45 * Math.max(0, Math.sin(time * 6 - i * .9));
        const gv = chase >= 0 ? Math.max(0, 1 - Math.abs(chase - i) / 1.2) : 0;
        g.fillStyle = gv > 0 ? 'rgba(255,214,90,' + Math.min(1, .35 + gv).toFixed(2) + ')' : 'rgba(120,255,170,' + a.toFixed(2) + ')';
        g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill();
        g.globalAlpha = .28; g.beginPath(); g.arc(x, y, 5.2, 0, 7); g.fill(); g.globalAlpha = 1;
      }
    }
    if(G.phase === 'fly' && ps.y > 0 && ps.y <= 150){
      const off = (time * 50) % 10;
      for(let k = 0; k < 15; k++){
        const yy = GY - 6 - (k * 10 + off); if(yy < GY - 150) break;
        g.fillStyle = 'rgba(190,250,255,' + (.8 * (1 - k / 16)).toFixed(2) + ')'; g.beginPath(); g.arc(PADX, yy, 1.7, 0, 7); g.fill();
      }
    }
    g.restore();
    g.save();
    g.lineWidth = rg.lw; g.strokeStyle = gold ? 'rgba(255,214,90,.98)' : 'rgba(190,250,255,.9)';
    g.beginPath(); g.ellipse(PADX, GY, rg.rx, rg.ry, 0, 0, 7); g.stroke();
    g.globalCompositeOperation = 'lighter'; g.fillStyle = gold ? 'rgba(255,214,90,.34)' : 'rgba(190,250,255,.14)';
    g.beginPath(); g.ellipse(PADX, GY, rg.rx, rg.ry, 0, 0, 7); g.fill();
    /* 화살촉(V 선): 반지름이 아닌 '여기' 표시. 화면에서 늘 높이 14 CSS px 이상. 안쪽은 비워 둬 빛기둥 점이 그대로 보인다 */
    g.globalCompositeOperation = 'source-over'; g.strokeStyle = gold ? 'rgba(255,214,90,.98)' : 'rgba(190,250,255,.92)';
    g.lineWidth = Math.max(2, 2.4 / (Q.F.s || 1)); g.lineJoin = 'round'; g.lineCap = 'round';
    const tip = GY - rg.ry - 4.5, hw = rg.mk * .42;
    g.beginPath(); g.moveTo(PADX - hw, tip - rg.mk); g.lineTo(PADX, tip); g.lineTo(PADX + hw, tip - rg.mk); g.stroke();
    g.restore();
  }
  function drawGuide(G, time){
    const cs = G.cues, ps = G.ps;
    let gy, passed = false;
    if(G.phase === 'hold'){ if(G.holdGuide == null) return; gy = GY - G.holdGuide; }
    else if(G.phase === 'fly' && cs && cs.guideY != null){ gy = GY - Math.min(CEIL + 20, cs.guideY + 4); passed = (GY - ps.y) >= gy; }
    else return;
    const hl = F2().cw;
    g.save();
    g.strokeStyle = passed ? 'rgba(255,90,74,.95)' : 'rgba(255,236,150,.92)'; g.lineWidth = 2; g.setLineDash([7, 6]);
    g.lineDashOffset = -time * 14;
    const x0 = Math.max(14, ps.x - 62), x1 = Math.min(346, ps.x + 62);
    g.beginPath(); g.moveTo(x0, gy); g.lineTo(x1, gy); g.stroke();
    g.setLineDash([]);
    g.font = '800 11px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
    const txt = t('op.pd.guide'), tw = g.measureText(txt).width + 12;
    const tx = clamp(ps.x, 14 + tw / 2, 346 - tw / 2);
    g.fillStyle = 'rgba(10,12,30,.82)'; rr(g, tx - tw / 2, gy - 18, tw, 15, 7); g.fill();
    g.fillStyle = passed ? '#ff8c7a' : '#ffe9a0'; g.fillText(txt, tx, gy - 5);
    g.restore();
  }
  const F2 = () => Q.F;
  /* 유령 포드 — 반투명. 진짜 비행과 같은 규칙으로 미리 날려 본 모습(속도 화살표 색이 초록 → 노랑 → 빨강 → 다시 초록으로 바뀐다) */
  function drawGhostPod(G){
    const gh = Q.gh; if(!gh || G.phase !== 'hold') return;
    let list = [], al = .5;
    if(gh.calm) list = [gh.a, gh.b];
    else if(gh.st === 'play' || gh.st === 'rest' || gh.st === 'fade'){ list = [gh.i]; if(gh.st === 'fade') al = .5 * clamp(1 - gh.t / .35, 0, 1); }
    list.forEach(i => {
      const f = gh.fr[i], px = f.x, py = GY - f.y;
      g.save(); g.globalAlpha = al; g.translate(px, py); g.rotate(clamp(f.side / 8, -1, 1) * 8 * PI / 180);
      if(f.thr){
        g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,190,80,.9)';
        g.beginPath(); g.moveTo(-5, -4.6); g.quadraticCurveTo(-5.5, 8, 0, 20); g.quadraticCurveTo(5.5, 8, 5, -4.6); g.closePath(); g.fill(); g.restore();
      }
      if(!drawCell(g, 'podS', -PS / 2, -PS * FEET, PS, PS)) fbPod(g, false);
      g.restore();
      g.save(); g.globalAlpha = Math.min(1, al + .2);
      arrow(g, px, py + 6, 'd', clamp(f.vy * 1.15, 6, 62), COL[f.c]);
      g.restore();
    });
  }
  function drawPod(G, time){
    const ps = G.ps, Ld = G.land;
    const p = podPt();
    let sx = G.sx, sy = G.sy, hop = 0, sprite = 'podS', eyeK = 'ok', tilt = G.tilt, look = clamp(ps.vx / 30, -1, 1);
    if(G.phase === 'hold'){
      tilt = Math.sin(time * 2.6) * .035 + G.tilt; sy = G.sy; sx = G.sx;
      eyeK = ps.fuel > 0 ? 'ok' : 'dry';
    } else if(G.phase === 'fly'){
      const c = G.cues;
      eyeK = ps.fuel <= 0 ? 'dry' : (c && c.danger ? 'wide' : 'ok');
    } else if(Ld){
      tilt = 0; look = 0;
      const gi = Ld.gi, u = Ld.t - Ld.fz;
      if(G.freeze > 0 || Ld.t === 0){ sx = gi === 2 ? 1.12 : 1.06; sy = gi === 2 ? .9 : .94; if(gi === 0){ sx = 1.2; sy = .78; } }
      else if(gi === 2){
        sy = 1 - .28 * Math.exp(-u * 4.6) * Math.cos(u * 9.5); sx = 1 + .22 * Math.exp(-u * 4.6) * Math.cos(u * 9.5);
        hop = Ld.hop * Math.max(0, Math.sin(clamp(u / .42, 0, 1) * PI)) * (u < .42 ? 1 : 0); if(u < .42 && u > 0) { sy = 1 + .05 * Math.sin(u * 14); sx = 1 - .04 * Math.sin(u * 14); } else if(u >= .42){ const w = u - .42; sy = 1 - .16 * Math.exp(-w * 7) * Math.cos(w * 14); sx = 1 + .12 * Math.exp(-w * 7) * Math.cos(w * 14); }
        eyeK = 'happy';
      } else if(gi === 1){
        sy = 1 - .15 * Math.exp(-u * 5.5) * Math.cos(u * 10.5); sx = 1 + .12 * Math.exp(-u * 5.5) * Math.cos(u * 10.5);
        eyeK = (Math.floor(u / .16) % 2 === 0 && u < .9) ? 'blink' : 'ok';
      } else if(gi === 0){
        if(u < .15){ sx = 1.35; sy = .55; } else { const w = u - .15; sy = .55 + .45 * (1 - Math.exp(-w * 6) * Math.cos(w * 12)); sx = 1 + .35 * Math.exp(-w * 6) * Math.cos(w * 12) ; sy = clamp(sy, .55, 1.08); sx = clamp(sx, .95, 1.35); if(w > .3){ sx = 1; sy = 1; } }
        eyeK = u < .5 ? 'x' : 'spiral';
      } else { sy = 1 - .06 * Math.exp(-u * 4) * Math.cos(u * 8); sx = 1 + .05 * Math.exp(-u * 4) * Math.cos(u * 8); eyeK = 'zzz'; }
      sprite = Ld.sprite === 'open' ? 'podOpen' : Ld.sprite === 'bent' ? 'podBent' : 'podS';
      /* 짐 상자가 떠오른다 */
      if(!Ld.card && gi !== 0 && Ld.sprite === 'open'){
        const w = clamp((Ld.t - (gi === 2 ? .5 : .4) - Ld.fz) / .5, 0, 1);
        Ld.rise = { x: p.x, y: p.y - 28 - 40 * easeOut(w), a: w < 1 ? 1 : 1 };
      }
    }
    /* 그림자 — 데크 쪽으로 수직 투영한 납작한 타원 */
    const hh = clamp(ps.y / CEIL, 0, 1);
    g.save();
    g.fillStyle = 'rgba(0,0,0,' + (.5 - .35 * hh).toFixed(2) + ')';
    g.beginPath(); g.ellipse(ps.x, GY + 1, 20 * (1 - .55 * hh), 3.6 * (1 - .4 * hh), 0, 0, 7); g.fill();
    g.restore();
    /* 집게(대기 중·막 풀린 뒤) */
    const clampOut = G.phase === 'hold' ? 0 : (G.phase === 'fly' ? clamp(G.t / .3, 0, 1) : 1);
    if(clampOut < 1){
      const top = -F2().oy / F2().s;
      g.save(); g.translate(p.x, p.y - 49 - clampOut * 30);
      g.fillStyle = '#7f89a8'; g.strokeStyle = '#1d1b2e'; g.lineWidth = 1.6;
      g.fillRect(-2.5, top - (p.y - 49), 5, (p.y - 49) - top); g.strokeRect(-2.5, top - (p.y - 49), 5, (p.y - 49) - top);
      rr(g, -9, -4, 18, 8, 3); g.fill(); g.stroke();
      const open = clampOut * .9;
      [-1, 1].forEach(d => { g.save(); g.translate(d * 9, 3); g.rotate(d * (.15 + open)); g.fillStyle = '#9aa6c4'; g.beginPath(); g.moveTo(0, 0); g.lineTo(d * 5, 11); g.lineTo(-d * 1, 13); g.lineTo(-d * 3, 2); g.closePath(); g.fill(); g.stroke(); g.restore(); });
      /* 점등 3개 */
      const nl = G.lamps || 0;
      for(let i = 0; i < 3; i++){ g.fillStyle = (G.phase === 'hold' && !G.tut && i < nl) || clampOut > 0 ? '#ffd24a' : 'rgba(255,210,74,.28)'; g.beginPath(); g.arc(-6 + i * 6, -9, 1.9, 0, 7); g.fill(); }
      g.restore();
    }
    /* 몸체 변환 */
    g.save();
    g.translate(p.x, p.y - hop);
    g.rotate(tilt); g.scale(sx, sy);
    /* 분사 불꽃(몸 뒤) */
    if(G.fl > .02 && !(Ld && G.phase !== 'hold' && G.phase !== 'fly')){
      const len = (7 + 30 * G.fl) * (.88 + .12 * Math.sin(time * 70)), wd = 6.6 * (.6 + .4 * G.fl);
      const ny = -4.6;
      g.save(); g.globalCompositeOperation = 'lighter';
      [[1, 'rgba(255,120,40,.85)'], [.66, 'rgba(255,204,80,.95)'], [.3, 'rgba(255,255,230,1)']].forEach(l => {
        g.fillStyle = l[1]; g.beginPath(); g.moveTo(-wd * l[0], ny); g.quadraticCurveTo(-wd * l[0] * 1.1, ny + len * l[0] * .55, 0, ny + len * l[0]); g.quadraticCurveTo(wd * l[0] * 1.1, ny + len * l[0] * .55, wd * l[0], ny); g.closePath(); g.fill();
      });
      g.restore();
    }
    /* 옆분사 */
    if(G.phase === 'fly' && G.side !== 0){
      const d = G.side > 0 ? -1 : 1, len = 8 + 4 * Math.abs(G.side) / 8, y0 = -20;
      g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(190,232,255,.9)';
      g.beginPath(); g.moveTo(d * 13, y0 - 2.2); g.lineTo(d * (13 + len), y0); g.lineTo(d * 13, y0 + 2.2); g.closePath(); g.fill(); g.restore();
    }
    if(!drawCell(g, sprite, -PS / 2, -PS * FEET, PS, PS)) fbPod(g, sprite === 'podBent');
    /* 눈 램프 */
    g.save();
    const vis = sprite === 'podBent' ? [-6.4, -22.4] : [0, -19.2];
    g.translate(vis[0], vis[1]); eyes(g, eyeK, look); g.restore();
    g.restore();
    /* 데크 위 상자(쿵) / 떠오른 상자 */
    if(Ld && Ld.crate) drawCrate(g, G.cargo, Ld.crate.x, GY + Ld.crate.y, 26, Ld.crate.rot);
    else if(Ld && Ld.rise && !Ld.card) drawCrate(g, G.cargo, Ld.rise.x, Ld.rise.y, 30, 0);
    if(Ld && Ld.ctr > 0 && !Ld.card && !Ld.crate && Ld.sprite === 'open'){      /* 과녁 상자: 화물 상자 옆에 작은 상자가 하나 더 */
      const w2 = clamp((Ld.t - (Ld.gi === 2 ? .5 : .4) - Ld.fz - .12) / .45, 0, 1), sd = p.x > 270 ? -1 : 1;
      if(w2 > 0) drawCrate(g, 'aly', p.x + sd * 32, p.y - 24 - 26 * easeOut(w2), 20, 0);
    }
    /* 속도 화살표 */
    if(G.phase === 'fly' && G.cues && !G.auto || (G.phase === 'fly' && G.auto)){
      const c = G.cues || { vy: 'g', vx: 'g', danger: false };
      const pulse = c.danger ? .55 + .45 * Math.abs(Math.sin(time * 9)) : (G.ps.y < 90 ? .8 + .2 * Math.sin(time * 5) : 1);
      g.save(); g.globalAlpha = pulse;
      const ay = p.y + 6;
      arrow(g, p.x, ay, 'd', clamp(ps.vy * 1.15, 6, 62), COL[c.vy]);
      if(Math.abs(ps.vx) > 1.2){ const d = ps.vx > 0 ? 'r' : 'l'; arrow(g, p.x + (ps.vx > 0 ? 10 : -10), ay - 8 + 0, d, clamp(Math.abs(ps.vx) * 1.7, 5, 46), COL[c.vx]); }
      g.restore();
    }
    /* 입자·고리 */
    for(let i = 0; i < Q.parts.length; i++){
      const q = Q.parts[i], k = q.life / q.max;
      g.globalAlpha = Math.max(0, 1 - k * k) * (q.k === 'dust' ? .6 : 1);
      g.globalCompositeOperation = q.add ? 'lighter' : 'source-over';
      g.fillStyle = q.col; g.strokeStyle = q.col;
      const r = q.s * (q.k === 'dust' ? 1 + k * .7 : 1 - k * .4);
      if(q.k === 'glint'){ g.save(); g.translate(q.x, q.y); g.rotate(q.rot + k * 3); g.beginPath(); g.moveTo(0, -r * 1.7); g.lineTo(r * .4, -r * .4); g.lineTo(r * 1.7, 0); g.lineTo(r * .4, r * .4); g.lineTo(0, r * 1.7); g.lineTo(-r * .4, r * .4); g.lineTo(-r * 1.7, 0); g.lineTo(-r * .4, -r * .4); g.closePath(); g.fill(); g.restore(); }
      else if(q.k === 'spark'){ g.lineWidth = Math.max(.8, r * .7); g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x - q.vx * .035, q.y - q.vy * .035); g.stroke(); }
      else { g.beginPath(); g.arc(q.x, q.y, Math.max(.4, r), 0, 7); g.fill(); }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    for(let i = 0; i < Q.rings.length; i++){
      const r = Q.rings[i], k = r.life / r.max;
      g.globalAlpha = 1 - k; g.strokeStyle = r.col; g.lineWidth = r.lw * (1 - k) + .4; g.globalCompositeOperation = 'lighter';
      g.beginPath(); g.ellipse(r.x, r.y, r.r1 * (.2 + .8 * easeOut(k)), r.r1 * .28 * (.2 + .8 * easeOut(k)), 0, 0, 7); g.stroke();
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  function draw(time){
    const G = Q.G; if(!G) return;
    const F = Q.F;
    drawBackdrop(F);
    drawDeck(G, time);
    drawGuide(G, time);
    drawGhostPod(G);
    drawPod(G, time);
    /* 땅이 가까운 위험 — 필드 가장자리의 붉은 얇은 테두리(화면 전체는 흔들지 않는다) */
    if(G.phase === 'fly' && G.cues && G.cues.danger){
      const dpr = F.dpr || 1; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalAlpha = .35 + .35 * Math.abs(Math.sin(time * 8)); g.strokeStyle = '#ff4a3a'; g.lineWidth = 4;
      g.strokeRect(F.x + 2, F.y + 2, F.w - 4, F.h - 4); g.globalAlpha = 1;
    }
  }
  function frame(now){
    Q.raf = 0;
    if(live !== Q) return;
    const dt = Math.min(.05, Math.max(0, (now - Q.last) / 1000)); Q.last = now;
    try{ update(dt); draw(now / 1000); }catch(e){ console.error(e); }
    Q.raf = requestAnimationFrame(frame);
  }
  Q.last = performance.now(); Q.raf = requestAnimationFrame(frame);

  begin('real');
  return Q.handle;

  function closed(){
    const q = live; if(!q) return;
    live = null; q.dead = true;
    if(q.raf){ cancelAnimationFrame(q.raf); q.raf = 0; }
    q.timers.forEach(clearTimeout); (q.gTimers || []).forEach(clearTimeout); clearTimeout(q.ghostT);
    if(q.ro){ try{ q.ro.disconnect(); }catch(_){} }
    q.listeners.forEach(l => { try{ l[0].removeEventListener(l[1], l[2], l[3]); }catch(_){} });
    q.parts.length = 0;
  }
}

SZF.opPod = {
  open,
  isOpen: () => !!live,
  close(){ if(live) live.L.close(); },
  _state(){
    if(!live) return null;
    const Q = live, G = Q.G, F = Q.F;
    const rect = e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const pad = Q.L.body.querySelector('.pd-pad'), fld = Q.L.body.querySelector('.pd-field');
    return {
      id: Q.id, phase: G ? G.phase : null, kind: G ? G.kind : null, tut: G ? G.tut : null, n: G ? G.n : null, seed: G ? G.seed : null, assist: G ? G.assist : 0,
      bw: G ? G.bw | 0 : 0, guide: G ? !!G.guide : false, ctrGot: G ? G.ctrGot | 0 : 0, ring: G && G.bw === 1 && Q.ringInfo ? { rx: Q.ringInfo.rx, css: Q.ringInfo.css, lw: Q.ringInfo.lw, mk: Q.ringInfo.mk, mkCss: Q.ringInfo.mkCss } : null,
      auto: G ? G.auto : false, paused: Q.paused, grade: G ? G.grade : null, retry: G ? !!G.retry : false, fail: G ? G.fail || null : null, dry: !!(G && G.dry),
      ps: G ? { x: G.ps.x, y: G.ps.y, vx: G.ps.vx, vy: G.ps.vy, fuel: G.ps.fuel, fuel0: G.ps.fuel0, tick: G.ps.tick, ga: G.ps.ga, aM: G.ps.aM, done: G.ps.done, cargo: G.ps.cargo.kind, assist: G.ps.assist } : null,
      cues: G && G.cues ? G.cues : null, thr: G ? !!G.thrOn : false, side8: G ? G.side : 0, logLen: G ? G.rec.log.length : 0, dayOut: !!Q.dayOut, tipHidden: !!Q.tipGone,
      ghost: !Q.L.body.querySelector('.pd-ghost').hidden && +Q.L.body.querySelector('.pd-ghost').style.opacity > 0,
      gh: Q.gh ? { st: Q.gh.st, i: Q.gh.i, loops: Q.gh.loops, calm: Q.gh.calm, y: Q.gh.fr[Q.gh.i].y, c: Q.gh.fr[Q.gh.i].c, thr: Q.gh.fr[Q.gh.i].thr, n: Q.gh.fr.length, fp: Q.gh.fpPrev } : null,
      log: G && G.phase === 'res' ? G.rec.log.map(e => e.slice()) : null,
      guideY: G && G.phase === 'hold' && G.holdGuide != null ? G.holdGuide : null,
      pad: pad ? rect(pad) : null, field: fld ? rect(fld) : null, F: { s: F.s, ox: F.ox, oy: F.oy, w: F.w, h: F.h }, parts: Q.parts.length, wide: !!Q.wide
    };
  }
};
if(typeof module !== 'undefined' && module.exports) module.exports = SZF.opPod;
})();
