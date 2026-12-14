/* 개척지 화면 — 전체 화면 층. 전역 SZF.outpost.
   6×7 땅(DOM 버튼 41개) · 막대 4개 · 놓기(유령 + 확인) · 연결관 긋기 · 길게 눌러 옮기기 · 거들기 · 서두르기 · 되돌리기 ·
   손놀이 3종 입구 · 낮밤 분위기 · 무인 공사 드론 · 글 없는 튜토리얼 · 진입 단추 3경로.
   규칙은 여기서 다시 만들지 않는다: 결과는 SZFO(36)와 SZF.outpostOps(37)만 쓴다. 모든 탭 대상은 진짜 DOM 버튼이다(부모 touchstart preventDefault 함정 회피). */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui){ return; }
const D = document;
const ui = SZF.ui;
const h = ui.h, press = ui.press;

/* ───────── 낱말 (5.8 표 — 이 밖의 글자는 화면에 올리지 않는다) ───────── */
if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{
    'op.ui.open':'개척지', 'op.ui.remote':'무인 건설 장비를 궤도에서 움직여요. 신호가 늦게 닿아요', 'op.ui.power':'전력', 'op.ui.water':'물', 'op.ui.food':'식량',
    'op.ui.crew':'인원', 'op.ui.bal':'균형', 'op.ui.balanced':'균형이 맞아요!', 'op.ui.need':'{m} 먼저', 'op.ui.ok':'짓기', 'op.ui.cancel':'취소',
    'op.ui.undo':'되돌리기', 'op.ui.undone':'되돌렸어요', 'op.ui.move':'옮기기', 'op.ui.remove':'철거', 'op.ui.cancelBuild':'공사 취소',
    'op.ui.assist':'거들기', 'op.ui.hurry':'서두르기', 'op.ui.survey':'지층 분석', 'op.ui.solar':'햇빛 맞추기', 'op.ui.harvest':'수확',
    'op.ui.auto':'자동 재배', 'op.ui.kit':'키트', 'op.ui.level':'코어 Lv {n}', 'op.ui.fog':'코어를 올리면 땅이 넓어져요', 'op.ui.capped':'산출 상한에 닿았어요',
    'op.ui.gift':'첫 선물! 합금 {a} · 키트 {k}', 'op.ui.skip':'건너뛰기', 'op.ui.hint':'개척지가 열렸어요 — 땅에 기지를 지어요', 'op.ui.close':'닫기',
    'op.ui.needSurvey':'지층 분석 먼저', 'op.ui.plot':'빈 땅', 'op.ui.next':'다음 칸', 'op.ui.sprout':'싹이 자라는 중',
    'op.live.ripe':'개척지에서 수확할 수 있어요', 'op.live.done':'개척지 공사가 끝났어요',
    'op.help.title':'도움말', 'op.help.link':'이어 붙이기', 'op.help.shade':'그늘 피하기', 'op.help.bars':'막대 초록',
    'op.ui.labRate':'자료 +{n}/h', 'op.ui.capChip':'상한', 'op.ui.research':'연구', 'op.ui.fabNext':'다음 키트 {t}', 'op.ui.fabShelf':'선반에 키트 {n}개',
    'op.ui.fabStall':'수령하면 다시 만들어요', 'op.ui.fabTake':'키트 꺼내기', 'op.ui.kitFull':'키트가 가득이에요', 'op.ui.kitGot':'키트 +{n}',
    'op.ui.mirOn':'패널 {n}장 전력 +50%', 'op.ui.mirNone':'옆에 패널이 없어요', 'op.ui.newCards':'새 건물이 열렸어요', 'op.ui.needGuide':'안내를 마치면 열려요',
    'op.help.lab':'자료·연구', 'op.help.fab':'키트', 'op.help.mir':'옆 패널 +50%',
    'op.help.bea':'포드 과녁 · 감속선', 'op.help.gar':'탐사차 전지 +2',
    'op.ui.beaOn':'감속선 · 손으로 내리면 과녁 보너스', 'op.ui.garOn':'전지 +2 · 별 셋 여유 +1', 'op.ui.bumpOn':'풍작 ×{m} · {h}시간'
  },
  en:{
    'op.ui.open':'Outpost', 'op.ui.remote':'Builder drones run from orbit. Signals arrive late', 'op.ui.power':'Power', 'op.ui.water':'Water', 'op.ui.food':'Food',
    'op.ui.crew':'Crew', 'op.ui.bal':'Balanced', 'op.ui.balanced':'In balance!', 'op.ui.need':'{m} first', 'op.ui.ok':'Build', 'op.ui.cancel':'Cancel',
    'op.ui.undo':'Undo', 'op.ui.undone':'Undone', 'op.ui.move':'Move', 'op.ui.remove':'Remove', 'op.ui.cancelBuild':'Cancel build',
    'op.ui.assist':'Give a hand', 'op.ui.hurry':'Hurry', 'op.ui.survey':'Survey', 'op.ui.solar':'Sun tune', 'op.ui.harvest':'Harvest',
    'op.ui.auto':'Auto replant', 'op.ui.kit':'Kits', 'op.ui.level':'Core Lv {n}', 'op.ui.fog':'Upgrade the core to clear more land', 'op.ui.capped':'Output capped',
    'op.ui.gift':'First gift! Alloy {a} · {k} kits', 'op.ui.skip':'Skip', 'op.ui.hint':'Outposts are open — build on the ground', 'op.ui.close':'Close',
    'op.ui.needSurvey':'Survey first', 'op.ui.plot':'Empty plot', 'op.ui.next':'Next plots', 'op.ui.sprout':'Sprout growing',
    'op.live.ripe':'Outpost crops are ready', 'op.live.done':'Outpost builds are done',
    'op.help.title':'Help', 'op.help.link':'Link up', 'op.help.shade':'Dodge shade', 'op.help.bars':'Bars green',
    'op.ui.labRate':'Data +{n}/h', 'op.ui.capChip':'cap', 'op.ui.research':'Research', 'op.ui.fabNext':'Next kit {t}', 'op.ui.fabShelf':'{n} on the shelf',
    'op.ui.fabStall':'Collect to resume', 'op.ui.fabTake':'Take kits', 'op.ui.kitFull':'Kits are full', 'op.ui.kitGot':'Kits +{n}',
    'op.ui.mirOn':'{n} panels: power +50%', 'op.ui.mirNone':'No panel next to it', 'op.ui.newCards':'New buildings unlocked', 'op.ui.needGuide':'Opens after the guide',
    'op.help.lab':'Data · Research', 'op.help.fab':'Kits', 'op.help.mir':'Panel +50%',
    'op.help.bea':'Pod target · brake line', 'op.help.gar':'Rover battery +2',
    'op.ui.beaOn':'Brake line · target bonus on hand landings', 'op.ui.garOn':'Battery +2 · easier 3 stars', 'op.ui.bumpOn':'Bumper ×{m} · {h}h'
  }
});

/* ───────── 작은 도구 ───────── */
const K = (x, y) => x + ',' + y;
const ops = () => SZF.outpostOps;
const Z = () => root.SZFO;
const art = () => SZF.opArt;
const fx = () => SZF.outpostFx;
const now = () => SZF.now();
const t = (k, v) => SZF.t(k, v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ic = (n, s) => (art() && art().icon) ? art().icon(n, s) : (SZF.icon ? SZF.icon(n, s) : '');
const OD = () => SZF.outpostData || {};
const VOIDS = ['0,0', '5,0'];
const fmtN = n => { n = +n || 0; const a = Math.abs(n); return a < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n)); };
const sgn = n => (n > 0 ? '+' : '') + fmtN(n);
const sfx = n => { const f = fx(); if(f) f.sfx(n); };
const hap = ms => { const f = fx(); if(f) f.haptic(ms); };
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 3600 ? Math.floor(s / 3600) + 'h' : (s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '0:' + String(s).padStart(2, '0')); };
function el(tag, cls, html){ const e = D.createElement(tag); if(cls) e.className = cls; if(html != null) e.innerHTML = html; return e; }

/* 손놀이 화면이 떠 있는 동안에는 알림을 붙잡아 두었다가 닫힌 뒤에 보인다 */
function toast(o){
  if(S && D.querySelector('.szf-hs-layer')){ S.tq.push(o); if(S.tq.length > 3) S.tq.shift(); return; }
  try{ ui.toast(o); }catch(_){}
}
function flushToasts(){
  if(!S || !S.tq.length || D.querySelector('.szf-hs-layer')) return;
  S.tq.splice(0).forEach(o => { try{ ui.toast(o); }catch(_){} });
}
/* 말풍선: 동작 뒤 · 3초 무손길 · 바깥 탭에 저절로 닫힌다 */
function bubTouch(){
  clearTimeout(S.bubT);
  if(S.bub) S.bubT = setTimeout(() => { if(S && S.bub) closeBub(); }, 3000);
}
function closeBub(){
  if(!S) return;
  clearTimeout(S.bubT); clearTimeout(S.rmT);
  S.rmArm = false;
  if(S.bub){ S.bub = null; renderBubble(); }
}

const TRAY = ['sol', 'tube', 'bat', 'hab', 'gh', 'drill', 'tank', 'elec', 'smelt', 'lab', 'fab', 'mir', 'bea', 'gar', 'rtg'];
/* 네 번째 조각의 두 카드(착륙 신호등·탐사차고)는 안내가 끝나고 작전판이 열린 뒤에만 트레이에 있다 — 그 전의 트레이·도움말은 예전과 같다.
   '먼저 이것'은 모듈이 아니라 놀이(pod·rover) → 선 아이콘으로 그린다 */
const PRE = { bat: 'sol', hab: 'sol', drill: 'vein', tank: 'drill', elec: 'drill', smelt: 'hab', gh: 'hab', rtg: 'sol', lab: 'hab', fab: 'smelt', mir: 'sol', bea: 'pod', gar: 'rover' };
const YARD2 = ['bea', 'gar'];
/* 세 번째 조각 카드 — nw(본 것) 비트. 안내가 끝나기 전에는 잠겨 있고, 열린 뒤 처음 무장하면 점이 꺼진다 */
const NEWBIT = { lab: 1, fab: 2, mir: 4, bea: 1, gar: 2 };
const NEWKEY = { bea: 'nw2', gar: 'nw2' };   /* 네 번째 조각의 본 것 비트는 새 키(nw 는 0..15 로 잘려 있어 옛 페이지가 깎는다) */
const NEWIDS = ['lab', 'fab', 'mir'];
/* 본 것 판정은 이 도우미 하나로(마스크로 NEWBIT 를 직접 쓰지 말 것) — 읽기는 seenOf, 쓰기는 ops().seen(NEWBIT[id], NEWKEY[id]) */
const seenOf = (v, id) => (((NEWKEY[id] === 'nw2' ? v.nw2 : v.nw) | 0) & NEWBIT[id]);
const yardOn = v => !!(v && !v.gate && (((v.bs && v.bs.tut) | 0) & 16));
const NUDGED = new Set();   /* 이번 페이지에서 알려 준 카드 — 알림 자체는 계정에 한 번(nw 비트)이고, 이 집합은 다시 읽기 전까지 되풀이를 막는다 */
const NEWDOT = new Set();   /* 알림을 기록(seen)한 카드 — 새로 읽기 전까지 무장할 때까지 NEW 점을 남긴다 */
const kitMax = () => ((OD().BUILD && OD().BUILD.kitMax) | 0) || 6;
const SPARK = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1l1.6 5.4L15 8l-5.4 1.6L8 15l-1.6-5.4L1 8l5.4-1.6z" fill="currentColor"/></svg>';
/* 남은 시간: 1시간 넘으면 '5h 20m', 아니면 '45m' — 단위 글자는 어느 언어에서나 같다 */
const hm = ms => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + 'm'; };

let S = null;          /* 열려 있는 동안의 화면 상태. 닫히면 null */

/* ═════════════════════════════════ 열기 · 닫기 ═════════════════════════════════ */
function eligible(id){ try{ return !!(ops() && ops().enabled() && ops().eligible(id)); }catch(_){ return false; } }

function open(id, o){
  o = o || {};
  if(S) return S.handle;
  const none = { close(){ return Promise.resolve(); } };
  if(!ops() || !Z() || !eligible(id)) return none;
  let r = null;
  try{ r = ops().ensure(id); }catch(e){ console.error(e); }
  if(!r || !r.ok) return none;
  const prevChrome = !ui.el.classList.contains('nochrome');
  ui.chrome(false);
  const L = ui.screen({ cls: 'szf-op-layer', onClose: () => closed() });
  S = { id, L, from: o.from || '', prevChrome, v: null, cell: 56, arm: null, sel: null, pend: null, lift: null, moveFrom: null, bub: null,
    undo: null, total: {}, cells: {}, list: [], prev: new Map(), tray: {}, ptr: null, timers: [], offs: [], trayKey: '', first: true, bal: false,
    drone: null, ghost: null, hubCs: null, lastNight: -1, pvKey: '', hearts: '', nq: -1, wq: -1, tq: [], insets: null, cinfoKey: '', fitKey: '', nudged: [], hbLang: '' };
  S.handle = { close(){ L.close(); return L.closed.then(() => {}); } };
  build();
  /* 트레이를 손가락·휠로 만졌거나 밀었다면 1.5초 동안은 새 카드 알림이 트레이를 끌어가지 않는다(알림 자신의 부드러운 밀림은 빼고) */
  ['pointerdown', 'touchstart', 'wheel'].forEach(n => S.e.tray.addEventListener(n, () => { if(S) S.trayTouch = performance.now(); }, { passive: true }));
  S.e.tray.addEventListener('scroll', () => { if(S && performance.now() - (S.trayScrollAt || 0) > 900) S.trayTouch = performance.now(); }, { passive: true });
  fit();
  render();
  S.first = false;
  fit(); requestAnimationFrame(() => { if(S){ fit(); } });
  /* 갱신: 1초마다 · 저장이 바뀔 때 · 다시 보일 때 */
  S.timers.push(setInterval(() => { if(!D.hidden) schedule(); }, 1000));
  S.offs.push(SZF.on('save', schedule), SZF.on('outpost', schedule), SZF.on('lang', () => { if(S){ S.trayKey = ''; S.hdKey = ''; S.upKey = ''; S.cinfoKey = ''; schedule(true); } }));
  const vis = () => { if(!D.hidden) schedule(); };
  D.addEventListener('visibilitychange', vis); S.offs.push(() => D.removeEventListener('visibilitychange', vis));
  if(r.first && r.gift && (r.gift.aly || r.gift.kit)){
    setTimeout(() => { if(S) toast({ icon: 'gift', text: t('op.ui.gift', { a: r.gift.aly, k: r.gift.kit }), ms: 2600 }); }, 500);
    sfx('opDone');
  }
  return S.handle;
}
function close(){ if(S) S.L.close(); }
function closed(){
  const s = S;
  if(!s) return;
  S = null;
  s.timers.forEach(clearInterval);
  clearTimeout(s.rmT); clearTimeout(s.bubT);
  if(s.ptr && s.ptr.timer) clearTimeout(s.ptr.timer);
  s.offs.forEach(f => { try{ f(); }catch(_){} });
  if(s.raf) cancelAnimationFrame(s.raf);
  if(s.ro){ try{ s.ro.disconnect(); }catch(_){} }
  if(s.droneOff) s.droneOff();
  try{ fx() && fx().unmount(); }catch(_){}
  ui.chrome(s.prevChrome);
  try{ SZF.emit('outpostclose', { id: s.id }); }catch(_){}
}
function isOpen(){ return !!S; }

let pendingRender = false;
function schedule(force){
  if(!S || pendingRender) return;
  pendingRender = true;
  requestAnimationFrame(() => { pendingRender = false; if(S) render(); });
}

/* ═════════════════════════════════ 뼈대 ═════════════════════════════════ */
function build(){
  const b = S.L.body;
  const R = S.root = el('div', 'szf-op');
  const E = S.e = {};
  R.append(
    E.head = el('header', 'szf-op-head'),
    E.bars = el('div', 'szf-op-bars'),
    E.hz = el('div', 'szf-op-hz', '<div class="im"></div><div class="st"></div><div class="wm"></div><div class="fd"></div><div class="ttl"><b></b><i></i></div>'),
    E.field = el('div', 'szf-op-field'),
    E.dock = el('div', 'szf-op-dock')
  );
  E.hz.setAttribute('aria-hidden', 'true');
  b.append(R);
  /* 하늘 띠 — 그 목적지의 지도 그림(허브가 쓰는 주소 그대로, 지문 쿼리 포함)을 어둡게 */
  try{
    const dd = SZF.data && SZF.data.DEST && SZF.data.DEST[S.id];
    if(dd && SZF.data.full){
      const sc = SZF.data.scene(dd.scene);
      E.hz.querySelector('.im').style.backgroundImage = 'url("' + SZF.data.full(dd.scene) + '"),linear-gradient(160deg,' + sc.a + ',' + sc.b + ')';
    }
  }catch(_){}
  /* 머리줄 */
  E.nm = el('div', 'szf-op-nm', '<b></b><i></i>');
  E.al = el('button', 'szf-chip aly szf-op-al', ic('aly', 15) + '<b class="szf-num">0</b>');
  E.al.setAttribute('aria-label', t('res.aly'));
  press(E.al, () => toast({ icon: 'aly', text: t('res.aly') + ' ' + Math.floor(S.v ? S.v.res.aly : 0) }));
  E.up = el('button', 'szf-op-up'); press(E.up, doUpgrade);
  E.hp = el('button', 'szf-ib szf-op-hp', ic('info', 20)); E.hp.setAttribute('aria-label', t('op.help.title')); press(E.hp, toggleHelp);
  E.x = el('button', 'szf-ib szf-op-x', ic('close', 22)); E.x.setAttribute('aria-label', t('op.ui.close')); press(E.x, close);
  E.head.append(E.nm, E.al, E.up, E.hp, E.x);
  /* 막대 4개 (+ 전력 막대 곁의 작은 해·달) */
  [['pw', 'power'], ['wt', 'water'], ['fd', 'food'], ['cw', 'crew']].forEach(a => {
    const bar = el('div', 'szf-op-bar ' + a[0], ic(a[1], 16) + '<span class="n"><b class="szf-num"></b><u></u></span><span class="tr"><i></i><s></s></span>');
    bar.dataset.b = a[0];
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', t('op.ui.' + a[1 ] ));
    E.bars.append(bar);
    E['b_' + a[0]] = { root: bar, num: bar.querySelector('b'), dl: bar.querySelector('u'), fill: bar.querySelector('.tr i'), pv: bar.querySelector('.tr s') };
  });
  E.sm = el('i', 'szf-op-sm is-day'); E.sm.setAttribute('aria-hidden', 'true');
  E.b_pw.root.append(E.sm);
  /* 땅 */
  E.fin = el('div', 'szf-op-fin');
  E.grid = el('div', 'szf-op-grid');
  E.field.append(E.fin); E.fin.append(E.grid);
  for(let y = 0; y < 7; y++) for(let x = 0; x < 6; x++){
    if(x === 3 && y === 6) continue;
    const hubC = (x === 2 && y === 6), k = K(x, y);
    const btn = el('button', 'szf-op-c' + (hubC ? ' is-hub' : ''));
    btn.dataset.x = x; btn.dataset.y = y; btn.type = 'button';
    btn.style.gridColumn = hubC ? '3 / span 2' : String(x + 1);
    btn.style.gridRow = String(y + 1);
    btn.style.setProperty('--i', String((x * 3 + y * 5) % 11));
    const cs = { x, y, k, el: btn, gnd: null, gk: '', spr: null, mid: '', kind: '', built: null, tile: '', ovr: null, state: '' };
    S.cells[k] = cs; S.list.push(cs);
    if(hubC) S.cells['3,6'] = cs;
    if(VOIDS.indexOf(k) >= 0){ btn.setAttribute('aria-disabled', 'true'); }
    btn.addEventListener('keydown', ev => { if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); tapCell(x, y); } });
    E.grid.append(btn);
  }
  E.ov = el('div', 'szf-op-ov');
  E.hearts = el('div', 'szf-op-hearts');
  E.pv = el('div', 'szf-op-pv');
  /* 다음 코어 레벨이 여는 고리의 자물쇠 칩 */
  E.lk = el('button', 'szf-op-lk', ic('lock', 12) + '<b></b>'); E.lk.hidden = true; E.lk.type = 'button';
  E.lk.setAttribute('aria-label', t('op.ui.fog'));
  press(E.lk, () => { fx().pop(E.lk, 1.15); pulseBtn(E.up); sfx('opSel'); hap(6); });
  E.glints = el('div', 'szf-op-glints');
  E.ov.append(E.hearts, E.glints, E.pv, E.lk);
  E.grid.append(E.ov);
  /* 밤·새벽 빛 — 땅 위 한 겹(모듈은 그 밑이라 읽힌다) */
  E.nite = el('div', 'szf-op-nite'); E.nite.setAttribute('aria-hidden', 'true');
  E.fin.append(E.nite);
  /* 작전판의 장식 신호 둘 — 비상호작용(pointer-events none · aria-hidden). 윗줄 양끝의 빈 구석 두 칸(0,0)·(5,0)에 앉아 칸 탭을 가로채지 않는다 */
  E.cues = el('div', 'szf-op-cues'); E.cues.setAttribute('aria-hidden', 'true');
  E.cuePb = el('i', 'szf-op-cue pb'); E.cuePb.hidden = true;
  E.cueRv = el('i', 'szf-op-cue rv'); E.cueRv.hidden = true;
  E.cues.append(E.cueRv, E.cuePb);
  E.fin.append(E.cues);
  /* 작업 바 · 확인 바 · 트레이 */
  E.act = el('div', 'szf-op-act');
  E.stock = el('button', 'szf-op-stock', '<span class="r">' + ic('kit', 15) + '<b class="szf-num"></b></span>');
  E.stock.setAttribute('aria-label', t('op.ui.kit'));
  press(E.stock, () => toast({ icon: 'kit', text: t('op.ui.kit') + ' ' + (S.v ? S.v.kit : 0) }));
  const mk = (a, icn, fn) => { const bt = el('button', 'szf-op-a ' + a, ic(icn, 26) + '<i class="bd"></i><em class="dt"></em>'); bt.dataset.a = a; press(bt, fn); return bt; };
  E.aSv = mk('survey', 'vein', openSurvey); E.aSv.setAttribute('aria-label', t('op.ui.survey'));
  E.aSo = mk('solar', 'sun', openSolar); E.aSo.setAttribute('aria-label', t('op.ui.solar'));
  E.aHv = mk('harvest', 'ripe', openHarvest); E.aHv.setAttribute('aria-label', t('op.ui.harvest'));
  /* 작전판(OUTPOST_PLAY.md 1.1) — 첫 씨앗을 심은 뒤부터 보인다. 이름·번역은 56-opboard.js 가 낱말 표를 가진다 */
  E.aBd = mk('board', 'chal', openBoard); E.aBd.setAttribute('aria-label', t('op.bd.open')); E.aBd.hidden = true;
  E.aCo = el('button', 'szf-op-a collect', '<span class="ci"></span><span class="cs"></span><em class="dt"></em>'); E.aCo.dataset.a = 'collect'; press(E.aCo, doCollect);
  E.aCo.setAttribute('aria-label', t('collect'));
  E.cap = el('button', 'szf-op-cap', '<b>MAX</b>'); E.cap.hidden = true; E.cap.type = 'button'; E.cap.setAttribute('aria-label', t('op.ui.capped'));
  press(E.cap, () => toast({ icon: 'flag', text: t('op.ui.capped'), ms: 1600 }));
  /* 되돌리기 칩은 작업 바 안(수령 단추 자리)에 앉는다 — 땅 칸을 덮지 않는다 */
  E.undo = el('div', 'szf-op-undo'); E.undo.hidden = true;
  E.act.append(E.stock, E.aSv, E.aSo, E.aHv, E.aBd, E.undo, E.aCo, E.cap);
  E.cfm = el('div', 'szf-op-cfm'); E.cfm.hidden = true;
  E.cNo = el('button', 'szf-op-cno', ic('close', 24)); E.cNo.setAttribute('aria-label', t('op.ui.cancel')); press(E.cNo, cancelPend);
  E.cInfo = el('div', 'szf-op-cinfo');
  E.cOk = el('button', 'szf-op-cok', ic('check', 30)); E.cOk.setAttribute('aria-label', t('op.ui.ok')); press(E.cOk, doPlace);
  E.cfm.append(E.cNo, E.cInfo, E.cOk);
  E.tray = el('div', 'szf-op-tray');
  E.dock.append(E.act, E.cfm, E.tray);
  /* 떠 있는 것들: 도움말 · 튜토리얼 손가락 · 건너뛰기 · 균형 알림 */
  E.helpbox = el('div', 'szf-op-helpbox'); E.helpbox.hidden = true;
  E.helpbox.setAttribute('role', 'dialog'); E.helpbox.setAttribute('aria-label', t('op.help.title'));
  E.helpbox.append(...[['link', 'op.help.link'], ['sun', 'op.help.shade'], ['bal', 'op.help.bars']].map(a => el('div', 'it', ic(a[0], 20) + '<b>' + t(a[1]) + '</b>')));
  /* 둘째 줄 — 세 번째 조각의 키워드 셋(글자는 render 가 언어에 맞춰 채운다) */
  E.hbNew = el('div', 'it2');
  NEWIDS.forEach(id => { const k = el('span', 'k', ic(id, 16) + '<b></b>'); k.dataset.id = id; E.hbNew.append(k); });
  E.helpbox.append(E.hbNew);
  E.hbRemote = el('div', 'it rem', ic('outpost', 20) + '<b></b>'); E.hbRemote.hidden = true;
  E.helpbox.append(E.hbRemote);
  E.tf = el('div', 'szf-op-tf', '<svg viewBox="0 0 40 56" width="40" height="56" aria-hidden="true"><path d="M15 4.5a5 5 0 0 1 10 0V24l8.2 2.1a6 6 0 0 1 4.3 7.2L34.4 52H16.3L8.5 37.6a4 4 0 0 1 5.9-5.1L15 33z" fill="rgba(255,255,255,.88)" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg><span class="rp"></span>');
  E.tf.hidden = true;
  E.skip = el('button', 'szf-op-skip', '<span></span>' + ic('next', 18)); E.skip.hidden = true; E.skip.setAttribute('aria-label', t('op.ui.skip')); E.skip.firstChild.textContent = t('op.ui.skip');
  press(E.skip, () => { try{ ops().tutSkip(); }catch(_){} schedule(); });
  E.bal = el('div', 'szf-op-balfx', ic('flag', 34)); E.bal.hidden = true;
  E.glow = el('div', 'szf-op-glow'); E.glow.hidden = true;
  R.append(E.helpbox, E.tf, E.skip, E.bal, E.glow);
  art() && art().applyPal(R, S.v ? S.v.env.pal : 'moon');
  /* 입자 캔버스 + 제스처 */
  fx() && fx().mount(E.fin);
  E.grid.addEventListener('pointerdown', onDown);
  E.grid.addEventListener('pointermove', onMove);
  E.grid.addEventListener('pointerup', onUp);
  E.grid.addEventListener('pointercancel', onCancel);
  E.grid.addEventListener('lostpointercapture', ev => { if(S && S.ptr && S.ptr.id === ev.pointerId && !S.ptr.done) onCancel(ev); });
  E.helpbox.addEventListener('click', () => { E.helpbox.hidden = true; });
  /* 말풍선: 바깥을 누르면 닫는다(땅 안의 탭은 tapCell 이 정한다) */
  R.addEventListener('pointerdown', ev => {
    if(!S || !S.bub) return;
    const tg = ev.target;
    if(tg && tg.closest && (tg.closest('.szf-op-bub') || tg.closest('.szf-op-grid'))) return;
    closeBub();
  }, true);
  if(root.ResizeObserver){ S.ro = new root.ResizeObserver(() => { fit(true); schedule(true); }); S.ro.observe(S.L.body); }
}

/* ═════════════════════════════════ 크기 ═════════════════════════════════ */
function safeInsets(force){
  if(S.insets && !force) return S.insets;
  const p = el('div'); p.style.cssText = 'position:absolute;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);left:0;top:0';
  S.root.append(p);
  const cs = getComputedStyle(p), r = { t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0 };
  p.remove();
  return S.insets = r;
}
const RW = 232;     /* 가로 폰의 오른쪽 열 폭 */
function fit(force){
  if(!S) return;
  const b = S.L.body.getBoundingClientRect();
  const W = b.width, H = b.height;
  if(!W || !H) return;
  const E = S.e;
  const sa = safeInsets(force === true);
  const wide = H < 520 && W > H;
  S.root.classList.toggle('wide', wide);
  let c;
  if(wide) c = clamp(Math.floor(Math.min((H - sa.t - sa.b - 16) / 7, (W - RW - 20) / 6)), 44, 64);
  else{
    /* 머리줄 + 막대 + 아래 묶음이 실제로 차지하는 높이를 잰다 — 남는 세로는 전부 하늘 띠가 먹는다(땅과 작업 바 사이에 빈 틈이 없다) */
    const fixed = (E.head.offsetHeight || 48) + (E.bars.offsetHeight || 40) + (E.dock.offsetHeight || 140);
    c = clamp(Math.min(Math.floor((W - 24) / 6), Math.floor((H - sa.t - sa.b - fixed - 6) / 7)), 44, 64);
  }
  S.cell = c;
  const R = S.root;
  R.style.setProperty('--op-c', c + 'px');
  R.style.setProperty('--op-cue', (c * .84).toFixed(1) + 'px');
  R.style.setProperty('--op-st', sa.t + 'px');
  R.style.setProperty('--op-sb', sa.b + 'px');
  R.classList.toggle('tiny', c < 52);
  /* 하늘 띠: 남은 높이가 40px 미만이면 접는다(짧은 화면에서 땅·트레이를 밀어내지 않는다) */
  const hh = E.hz.getBoundingClientRect().height;
  const show = hh >= 40;
  R.classList.toggle('has-hz', show); E.hz.classList.toggle('off', !show);
  S.hzH = hh;
  const f = fx(); if(f && f.resize) f.resize();
}

/* ═════════════════════════════════ 그리기(차이만) ═════════════════════════════════ */
function cxOf(){ return { base: S.v.base, bs: S.v.bs, env: S.v.env, res: S.v.res, now: now() }; }
function kindOf(x, y){
  const c = S.cells[K(x, y)]; return c ? c.kind : 'void';
}
function nightNow(){
  const ph = (now() % 1440000) / 1440000;                       /* 24분 주기 — 어느 기기에서나 같은 시각 */
  const sun = Math.sin(ph * Math.PI * 2);
  const night = clamp(.5 - sun * .95, 0, 1);
  return { night, tilt: Math.cos(ph * Math.PI * 2) * -13, warm: clamp(1 - Math.abs(night - .5) / .3, 0, 1), dawn: Math.cos(ph * Math.PI * 2) > 0 };
}
function groundEl(gk){
  const e = art() ? art().ground(gk) : el('div', 'szf-op-g');
  e.classList.add('szf-op-gnd');
  return e;
}
function tubeMaskAt(x, y, modMap){
  let m = 0;
  const hit = (xx, yy) => (xx >= 2 && xx <= 3 && yy === 6) || modMap.has(K(xx, yy));
  if(hit(x, y - 1)) m |= 1; if(hit(x + 1, y)) m |= 2; if(hit(x, y + 1)) m |= 4; if(hit(x - 1, y)) m |= 8;
  return m;
}
function tubeWet(x, y, modMap){
  const w = id => { const p = modMap.get(K(x, y)); return false; };
  const ns = [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]];
  return ns.some(n => { const p = modMap.get(K(n[0], n[1])); return p && (p.id === 'drill' || p.id === 'tank' || p.id === 'elec' || p.id === 'gh'); });
}

function render(){
  if(!S) return;
  const t0 = now();
  let v = null;
  try{ v = ops().view(S.id, t0); }catch(e){ console.error(e); }
  if(!v){ close(); return; }
  const pv = S.v; S.v = v;
  const first = S.first;
  const E = S.e, R = S.root;
  art() && art().applyPal(R, v.env.pal);
  const envA = v.env;
  /* 머리줄 */
  const siteNm = t('op.site.' + S.id), bodyNm = t('op.body.' + S.id) + ' · ' + t('level', { n: envA.lv });
  const hk = siteNm + '|' + bodyNm;
  if(S.hdKey !== hk){
    S.hdKey = hk;
    E.nm.querySelector('b').textContent = siteNm;
    /* 하늘 띠가 보이면 띠가 이름·천체를 말한다 — 머리줄은 레벨만 남긴다(같은 줄이 두 번 보이지 않게, 영어에서 잘리지 않게) */
    const ni = E.nm.querySelector('i'); ni.textContent = '';
    ni.append(el('span', 'bd', ''), el('span', 'lv', ''));
    ni.querySelector('.bd').textContent = t('op.body.' + S.id) + ' · '; ni.querySelector('.lv').textContent = t('level', { n: envA.lv });
    E.hz.querySelector('.ttl b').textContent = siteNm; E.hz.querySelector('.ttl i').textContent = t('op.body.' + S.id);
  }
  E.al.querySelector('b').textContent = SZF.fmt(v.res.aly);
  const uc = SZF.econ.upCost(S.id);
  E.up.hidden = !uc;
  if(uc){
    const can = v.res.aly >= uc.aly && v.res.prp >= uc.prp;
    E.up.classList.toggle('no', !can);
    const uk = uc.aly + '|' + uc.prp + '|' + SZF.lang;
    if(S.upKey !== uk){
      S.upKey = uk;
      E.up.setAttribute('aria-label', t('upgrade'));
      E.up.innerHTML = ic('up', 18) + '<span class="cs"><span class="aly">' + SZF.fmt(uc.aly) + '</span>' + (uc.prp ? '<span class="prp">' + SZF.fmt(uc.prp) + '</span>' : '') + '</span>';
    }
  }
  /* 궤도 건설 안내 문장은 도움말 줄에만 둔다 */
  E.hbRemote.hidden = !(v.site && v.site.remote);
  if(!E.hbRemote.hidden){ const rb = E.hbRemote.querySelector('b'), rt = t('op.ui.remote'); if(rb.textContent !== rt) rb.textContent = rt; }
  /* 낮밤 — 값은 잘게 끊어 넣는다(1초마다 모든 땅 칸의 필터를 다시 칠하지 않게) */
  const nn = nightNow();
  const nq = Math.round(nn.night * (ui.lo ? 10 : 40)) / (ui.lo ? 10 : 40), wq = Math.round(nn.warm * 20) / 20;
  if(S.nq !== nq){
    S.nq = nq; R.style.setProperty('--op-night', String(nq));
    E.sm.classList.toggle('is-day', nq < .3); E.sm.classList.toggle('is-dusk', nq >= .3 && nq < .7); E.sm.classList.toggle('is-night', nq >= .7);
  }
  if(S.wq !== wq){ S.wq = wq; R.style.setProperty('--op-warm', String(wq)); }
  const tq = Math.round(nn.tilt * 2) / 2;
  if(S.tq2 !== tq){ S.tq2 = tq; R.style.setProperty('--op-sun', String(tq)); }
  /* 칸 */
  const openD = new Map(v.cells.open.map(o => [K(o.x, o.y), o.d]));
  const rockK = new Set(v.cells.rocks.map(r => K(r.x, r.y)));
  const modMap = new Map();
  v.base.m.forEach(m => { const p = Z().mod(m, t0); if(p && p.id) modMap.set(K(p.x, p.y), p); });
  const tiles = (v.st && v.st.tiles) || {};
  const shade = (v.st && v.st.shade) || {};
  const ripeSet = new Set();
  try{ Z().farm.ripe(v.base, v.env, t0).forEach(r => ripeSet.add(K(r.x, r.y) + '#' + r.tray)); }catch(_){}
  S.modMap = modMap; S.ripeSet = ripeSet;
  try{ S.bumpSt = Z().bump ? Z().bump.state(v.base, v.env, t0, v.bs) : null; }catch(_){ S.bumpSt = null; }
  S.hasGh = false; modMap.forEach(p => { if(p.id === 'gh') S.hasGh = true; });
  const night = nn.night;
  const nextRing = (envA.lv < 5 && Z().RING) ? Z().RING[envA.lv] : -1;
  const dones = [], powered = [], placed = [];
  S.gh = null;
  S.list.forEach(cs => {
    const k = cs.k;
    let kind;
    if(VOIDS.indexOf(k) >= 0) kind = 'void';
    else if(cs.x === 2 && cs.y === 6) kind = 'hub';
    else if(!openD.has(k)) kind = 'fog';
    else if(rockK.has(k)) kind = 'rock';
    else if(modMap.has(k)) kind = 'mod';
    else kind = 'free';
    const gk = kind === 'void' ? '' : kind === 'rock' ? 'rock' : 'ground';   /* 아직 안 열린 칸도 진짜 땅 — 푸른 장막(CSS)만 덮는다 */
    if(cs.kind === 'fog' && kind !== 'fog' && !first){
      cs.unfog = true;
      cs.el.classList.add('is-unfogging'); const ce = cs.el; setTimeout(() => ce.classList.remove('is-unfogging'), 1000);
    }
    if(cs.gk !== gk){
      const old = cs.gnd;
      if(old) old.remove();
      cs.gnd = null;
      if(gk){
        cs.gnd = groundEl(gk);
        if(((cs.x + cs.y) & 1) && gk === 'ground') cs.gnd.classList.add('szf-op-flip');
        cs.el.insertBefore(cs.gnd, cs.el.firstChild);
      }
      cs.gk = gk;
    }
    if(cs.unfog){
      cs.unfog = false;
      const f = fx(), c = cellCenter(cs.x, cs.y);
      if(f){ f.burst(c.x, c.y, 'dust', 8, { v0: 20, v1: 70 }); f.burst(c.x, c.y, 'glint', 4, { v0: 20, v1: 60 }); f.ring(c.x, c.y, '#cfe3ff', S.cell * .6); }
    }
    cs.kind = kind;
    cs.el.classList.toggle('is-next', kind === 'fog' && nextRing >= 0 && Z().ringOf(cs.x, cs.y) === nextRing);
    cs.el.classList.toggle('is-free', kind === 'free'); cs.el.classList.toggle('is-fog', kind === 'fog');
    cs.el.classList.toggle('is-rock', kind === 'rock'); cs.el.classList.toggle('is-void', kind === 'void');
    cs.el.classList.toggle('is-mod', kind === 'mod'); cs.el.classList.toggle('is-open', kind === 'free' || kind === 'mod');
    /* 모듈 */
    if(kind === 'mod'){
      const p = modMap.get(k);
      paintMod(cs, p, tiles[k], t0, modMap, shade[k], night, first, dones, powered, placed, ripeSet);
    } else if(cs.mid){
      if(cs.spr){ cs.spr.remove(); cs.spr = null; }
      if(cs.ovr){ cs.ovr.remove(); cs.ovr = null; }
      if(!first){ const c = cellCenter(cs.x, cs.y), f = fx(); if(f){ f.burst(c.x, c.y, 'dust', 6, { v0: 15, v1: 60 }); } }
      cs.mid = ''; cs.built = null; cs.tile = ''; cs.sig = ''; cs.el.classList.remove('has-kit');
      delete S.total[k];
    }
    if(kind === 'hub') paintHub(cs, v, night);
    const ab = kind === 'mod' ? t('op.mod.' + (modMap.get(k) || {}).id) : kind === 'free' ? t('op.ui.plot') : kind === 'fog' ? t('op.ui.fog') : kind === 'hub' ? t('op.mod.hub') : '';
    if(cs.ab !== ab){ cs.ab = ab; if(ab) cs.el.setAttribute('aria-label', ab); else cs.el.removeAttribute('aria-label'); }
  });
  /* 하트(온실-거주 이웃) */
  const hs = JSON.stringify((v.st && v.st.hearts) || []);
  if(hs !== S.hearts){
    S.hearts = hs; E.hearts.innerHTML = '';
    ((v.st && v.st.hearts) || []).forEach(pr => {
      const a = pr[0].split(',').map(Number), b2 = pr[1].split(',').map(Number);
      const hx = ((a[0] + b2[0]) / 2 + .5) / 6 * 100, hy = ((a[1] + b2[1]) / 2 + .5) / 7 * 100;
      const hh = el('i', 'szf-op-heart', ic('heart', 16)); hh.style.left = hx + '%'; hh.style.top = hy + '%';
      E.hearts.append(hh);
    });
  }
  /* 집광 거울: 거울과 덕을 보는 패널 사이의 금색 반짝임(하트와 같은 방식) */
  const gs = JSON.stringify((v.st && v.st.glints) || []);
  if(gs !== S.glintsKey){
    S.glintsKey = gs; E.glints.innerHTML = '';
    ((v.st && v.st.glints) || []).forEach(pr => {
      const a = pr[0].split(',').map(Number), b2 = pr[1].split(',').map(Number);
      const gl = el('i', 'szf-op-glint', SPARK);
      gl.style.left = (((a[0] + b2[0]) / 2 + .5) / 6 * 100) + '%'; gl.style.top = (((a[1] + b2[1]) / 2 + .5) / 7 * 100) + '%';
      E.glints.append(gl);
    });
  }
  /* 도움말 둘째 줄 — 안내가 끝난 뒤에만 */
  /* 네 번째 조각의 두 낱말은 그 카드가 트레이에 있을 때만 줄에 있다(안내 중의 도움말은 예전과 같다) */
  let hbCh = false;
  YARD2.forEach(id => {
    const has = !!S.tray[id], cur = E.hbNew.querySelector('.k[data-id="' + id + '"]');
    if(has && !cur){ const k = el('span', 'k', ic(id, 16) + '<b></b>'); k.dataset.id = id; E.hbNew.append(k); hbCh = true; }
    else if(!has && cur){ cur.remove(); hbCh = true; }
  });
  if(S.hbLang !== SZF.lang || hbCh){
    S.hbLang = SZF.lang;
    E.hbNew.querySelectorAll('.k').forEach(k => { k.querySelector('b').textContent = t('op.help.' + k.dataset.id); });
  }
  E.hbNew.hidden = !!v.gate;
  /* 다음 코어 레벨이 여는 고리: 점선 가장자리(CSS is-next) + 한가운데의 자물쇠 칩 */
  {
    const nx = S.list.filter(cs => cs.kind === 'fog' && cs.el.classList.contains('is-next'));
    if(nx.length){
      let mx = 0, my = 0; nx.forEach(c => { mx += c.x; my += c.y; }); mx /= nx.length; my /= nx.length;
      nx.sort((a, b) => (Math.abs(a.x - mx) + Math.abs(a.y - my)) - (Math.abs(b.x - mx) + Math.abs(b.y - my)));
      const c0 = nx[0], lk = E.lk;
      lk.style.left = ((c0.x + .5) * S.cell) + 'px'; lk.style.top = ((c0.y + .5) * S.cell) + 'px';
      const tx = t('level', { n: envA.lv + 1 });
      const lb = lk.querySelector('b'); if(lb.textContent !== tx) lb.textContent = tx;
      lk.hidden = false;
    } else E.lk.hidden = true;
  }
  /* 막대 · 작업 바 · 트레이 · 확인 바 */
  renderBars();
  renderAct(v);
  renderTray(v);
  renderConfirm();
  renderPend();
  renderBubble();
  renderUndo();
  /* 효과: 완공 · 켜짐 · 놓임 · 균형 */
  if(!first){
    dones.forEach(cs => onDone(cs));
    if(powered.length) onPowered(powered);
    placed.forEach(cs => onPlaced(cs));
    if(v.st.bal && !S.bal){ onBalanced(); }
  }
  S.bal = !!v.st.bal;
  R.classList.toggle('is-bal', !!v.st.bal);
  /* 드론 · 입자 · 튜토리얼 */
  tickDrone();
  renderTut();
  flushToasts();
  S.cmp = pv;
}

function cellCenter(x, y){
  const g = S.e.grid, c = S.cell;
  const cx = (x === 3 && y === 6) ? 3 : x;
  return { x: g.offsetLeft + (cx + .5) * c, y: g.offsetTop + (y + .5) * c };
}

/* 모듈 한 칸 */
function paintMod(cs, p, tile, t0, modMap, shadeF, night, first, dones, powered, placed, ripeSet){
  const id = p.id, k = cs.k;
  const state = p.moving ? 'moving' : (!p.built ? 'build' : (!tile || tile === 'work') ? '' : tile.indexOf('idle') === 0 ? 'idle' : tile);
  const A = art();
  if(!A) return;
  let isNew = false;
  if(id === 'tube'){
    const mask = tubeMaskAt(cs.x, cs.y, modMap), kind = tubeWet(cs.x, cs.y, modMap) ? 'water' : 'power';
    const sig = 'tube|' + mask + '|' + kind;
    if(cs.sig !== sig){
      if(cs.spr) cs.spr.remove();
      cs.spr = A.module('tube', { mask, kind });
      cs.spr.classList.add('szf-op-mod');
      cs.el.insertBefore(cs.spr, cs.ovr || null);
      if(cs.mid !== 'tube') isNew = true;
      cs.sig = sig; cs.mid = 'tube';
    }
    const svg = cs.spr.querySelector('svg');
    if(svg) svg.classList.toggle('is-dry', state === 'link');
  } else {
    if(cs.mid !== id){
      if(cs.spr) cs.spr.remove();
      cs.spr = A.module(id, { state });
      cs.spr.classList.add('szf-op-mod');
      cs.el.append(cs.spr);
      cs.mid = id; cs.sig = id; isNew = true;
      if(cs.ovr){ cs.ovr.remove(); cs.ovr = null; }
    }
    ['build', 'moving', 'idle', 'off', 'link'].forEach(s => cs.spr.classList.toggle('is-' + s, s === state));
    cs.spr.classList.toggle('is-work', !state);
    cs.spr.classList.toggle('is-bump', id === 'gh' && !state && !!(S.bumpSt && S.bumpSt.active));   /* 풍작 중 일하는 온실 — 옅은 금빛 반짝임(CSS) */
  }
  if(!cs.ovr){ cs.ovr = el('div', 'szf-op-mo'); cs.el.append(cs.ovr); cs.ovr.dataset.k = k; }
  const o = cs.ovr;
  /* 공사 중: 진행 막대 + 남은 시간 */
  let pg = o.querySelector('.pg'), tm = o.querySelector('.tm');
  if(state === 'build' || state === 'moving'){
    const left = Math.max(0, p.doneMs - t0);
    if(!(S.total[k] > 0) || left > S.total[k]) S.total[k] = left;
    const tot = Math.max(S.total[k], 1);
    if(!pg){ pg = el('i', 'pg', '<u></u>'); tm = el('b', 'tm szf-num'); o.append(pg, tm); }
    pg.firstChild.style.width = clamp((1 - left / tot) * 100, 2, 100) + '%';
    tm.textContent = mmss(left);
  } else {
    if(pg){ pg.remove(); tm && tm.remove(); }
    delete S.total[k];
  }
  /* 쉬는 이유 아이콘 */
  let why = o.querySelector('.why');
  const wk = (state === 'idle' && tile) ? tile.split(':')[1] : '';
  if(wk){
    const ik = wk === 'power' ? 'power' : wk === 'crew' ? 'crew' : 'water';
    if(!why){ why = el('i', 'why'); o.append(why); }
    if(why.dataset.w !== ik){ why.dataset.w = ik; why.innerHTML = ic(ik, 14); }
  } else if(why) why.remove();
  /* 패널: 그늘 · 먼지 */
  if(id === 'sol'){
    cs.el.classList.toggle('is-shade', shadeF != null && shadeF < 1);
    cs.el.style.setProperty('--sh', shadeF != null ? clamp(1 - shadeF, 0, .5) * 2 : 0);
    /* 먼지는 패널마다 점을 찍지 않는다 — 조율이 끝났고, 사람이 이미 햇빛 맞추기를 만나 봤을 때만 패널 위에 은은한 막으로 보인다(부름 점은 해 단추 하나뿐) */
    let ds = o.querySelector('.film');
    const dusty = !!(S.v.badge && S.v.badge.dust) && ((S.v.bs.tut | 0) & 512) !== 0 && state === '';
    if(dusty && !ds){ ds = el('i', 'film'); o.append(ds); } else if(!dusty && ds) ds.remove();
  } else cs.el.classList.remove('is-shade');
  /* 패널: 거울 덕을 보면 모서리에 금색 점 하나(밝기는 건드리지 않는다) */
  if(id === 'sol'){
    const bp = o.querySelector('.bp'), boosted = !!(p.built && ((S.v.st && S.v.st.boost) || {})[k] > 1);
    if(boosted && !bp) o.append(el('i', 'bp')); else if(!boosted && bp) bp.remove();
  }
  /* 분석실: 일하는 중이고 연구 시트를 아직 안 열어 봤으면 칸에 작은 점 */
  if(id === 'lab'){
    const ld = o.querySelector('.ld'), on = !!(p.built && !p.moving && tile === 'work' && !((S.v.nw | 0) & 8));
    if(on && !ld) o.append(el('i', 'ld')); else if(!on && ld) ld.remove();
  }
  /* 키트 공방: 선반에 온전한 키트가 있으면 상자 배지(누르면 바로 꺼낸다) */
  if(id === 'fab'){
    const f = S.v.fab || {}, ready = (p.built && !p.moving) ? (f.ready | 0) : 0;
    let kb = o.querySelector('.kb');
    cs.el.classList.toggle('has-kit', ready > 0);
    if(ready > 0){
      const full = (S.v.kit | 0) >= kitMax(), sig = ready + '|' + (full ? 1 : 0);
      if(!kb){
        kb = el('b', 'kb');
        const sh = (A.ANCHORS && A.ANCHORS.fab && A.ANCHORS.fab.shelf) || [.5, .54];
        kb.style.left = (sh[0] * 100) + '%'; kb.style.top = Math.max(8, sh[1] * 100 - 30) + '%';
        o.append(kb);
      }
      if(kb.dataset.s !== sig){ kb.dataset.s = sig; kb.innerHTML = ic('kit', 12) + '<span class="szf-num">' + ready + '</span>'; }
      kb.classList.toggle('cap', full);
    } else if(kb) kb.remove();
  } else cs.el.classList.remove('has-kit');
  /* 거주·분해기·분석실: 밤 창 불빛 */
  if((id === 'hab' || id === 'elec' || id === 'lab') && !state){
    let wl = o.querySelector('.win');
    if(!wl){
      wl = el('div', 'win');
      const an = (A.ANCHORS && A.ANCHORS[id]) || {};
      const pts = id === 'hab' ? [an.win0, an.win1, an.win2] : id === 'lab' ? [an.win] : [an.window];
      pts.forEach(q => { if(!q) return; const d = el('i'); d.style.left = (q[0] * 100) + '%'; d.style.top = (q[1] * 100) + '%'; wl.append(d); });
      o.append(wl);
    }
  } else { const wl = o.querySelector('.win'); if(wl) wl.remove(); }
  /* 온실: 트레이 작물 */
  if(id === 'gh'){
    let cr = o.querySelector('.cr');
    if(!cr){
      cr = el('div', 'cr');
      const an = (A.ANCHORS && A.ANCHORS.gh) || { tray0: [.35, .47], tray1: [.65, .47] };
      [an.tray0, an.tray1].forEach((q, i) => { const s = el('span', 'tr'); s.dataset.i = i; s.style.left = (q[0] * 100) + '%'; s.style.top = (q[1] * 100) + '%'; cr.append(s); });
      o.append(cr);
    }
    const trs = p.trays || [null, null];
    cr.classList.toggle('off', !p.built);
    [0, 1].forEach(i => {
      const sp = cr.children[i], tr = trs[i];
      const ripe = ripeSet.has(k + '#' + i);
      let sig = 'e';
      if(tr){ const st = ripe ? 2 : (tr.grown / Math.max(tr.need, 1e-6) < .34 ? 0 : 1); sig = tr.crop + '|' + st; }
      if(sp.dataset.s !== sig){
        sp.dataset.s = sig; sp.innerHTML = '';
        if(tr){ const sv = A.crop(tr.crop, Number(sig.split('|')[1])); sp.append(sv); }
        else sp.innerHTML = ic('plus', 12);
      }
      sp.classList.toggle('is-ripe', ripe); sp.classList.toggle('is-empty', !tr);
    });
    const anyRipe = trs.some((tr, i) => ripeSet.has(k + '#' + i));
    cs.el.classList.toggle('has-ripe', anyRipe);
    /* 싹 타이머 — 익은 것이 없고 자라는 것이 있을 때, 가장 빨리 익는 트레이의 남은 시간(전속력 기준 어림) */
    let sp = o.querySelector('.sp');
    let grow = Infinity;
    if(p.built) trs.forEach(tr => { if(tr && tr.grown < tr.need - 1e-6) grow = Math.min(grow, (tr.need - tr.grown) * 60000); });
    if(!anyRipe && grow < Infinity){
      if(!sp){ sp = el('b', 'sp szf-num'); sp.setAttribute('aria-label', t('op.ui.sprout')); o.append(sp); }
      const tx = mmss(grow), ik = ic('ripe', 11);
      if(sp.dataset.v !== tx){ sp.dataset.v = tx; sp.innerHTML = ik + '<span>' + tx + '</span>'; }
    } else if(sp) sp.remove();
    S.gh = { k, grow: anyRipe ? 0 : grow };
  } else cs.el.classList.remove('has-ripe');
  /* 변화 감지 */
  if(!first){
    if(isNew && cs.built == null) placed.push(cs);
    else if(cs.built === false && p.built) dones.push(cs);
    if(p.built && cs.tile === 'link' && tile === 'work' && id !== 'tube') powered.push(cs);
  }
  cs.built = !!p.built; cs.tile = tile || ''; cs.state = state;
  if(isNew && first) cs.built = !!p.built;
}

function paintHub(cs, v, night){
  let hx = cs.hubx;
  if(!cs.spr){
    cs.spr = art() ? art().module('hub', {}) : el('div', 'szf-op-sp');
    cs.spr.classList.add('szf-op-mod'); cs.el.append(cs.spr);
  }
  if(!hx){
    hx = cs.hubx = el('div', 'szf-op-hubx', '<i class="kd"></i><span class="pp"></span><i class="fl"></i>');
    cs.el.append(hx);
    const an = (art() && art().ANCHORS && art().ANCHORS.hub) || { badge: [.305, .21] };
    const kd = hx.querySelector('.kd'); kd.style.left = (an.badge[0] * 100) + '%'; kd.style.top = (an.badge[1] * 100) + '%';
  }
  const kd = hx.querySelector('.kd');
  const ik = v.env.kind === 'ice' ? 'ice' : v.env.kind === 'foundry' ? 'foundry' : 'obs';
  if(kd.dataset.k !== ik){ kd.dataset.k = ik; kd.innerHTML = SZF.icon(ik, 13); }
  const pp = hx.querySelector('.pp'); let s = '';
  for(let i = 1; i <= 5; i++) s += '<u' + (i <= v.env.lv ? ' class="on"' : '') + '></u>';
  if(pp.dataset.l !== String(v.env.lv)){ pp.dataset.l = String(v.env.lv); pp.innerHTML = s; }
  hx.querySelector('.fl').innerHTML = v.st.bal ? ic('flag', 18) : '';
  hx.classList.toggle('bal', !!v.st.bal);
  S.hubCs = cs;
}

/* 막대 */
function renderBars(){
  const v = S.v, st = v.st, E = S.e;
  let d = null;
  if(S.pend && !S.pvOff){
    try{ d = Z().deltaIf(cxOf(), S.pend.mod, S.pend.x, S.pend.y); }catch(_){ d = null; }
  } else if(S.hover && S.arm && S.arm !== 'tube'){
    try{ d = Z().deltaIf(cxOf(), S.arm, S.hover.x, S.hover.y); }catch(_){ d = null; }
  }
  const gen = st.gen + (d ? d.pw.gen : 0), draw = st.draw + (d ? d.pw.draw : 0);
  const eta = draw <= .0001 ? 1 : Math.min(1, gen / draw);
  const setB = (b, num, ratio, cls, dl, pvr) => {
    b.num.textContent = num;
    b.fill.style.width = clamp(ratio * 100, 0, 100) + '%';
    b.root.classList.remove('ok', 'mid', 'bad');
    b.root.classList.add(cls);
    b.dl.textContent = dl || '';
    b.dl.className = dl ? (dl[0] === '-' ? 'neg' : 'pos') : '';
    b.pv.style.width = pvr == null ? '0%' : clamp(pvr * 100, 0, 100) + '%';
  };
  setB(E.b_pw, fmtN(gen) + '/' + fmtN(draw), draw <= .0001 ? 1 : eta, eta >= .95 ? 'ok' : eta >= .5 ? 'mid' : 'bad', d ? sgn(d.pw.gen - d.pw.draw) : '', null);
  const wsock = st.water.stock, wcap = Math.max(1, st.water.cap);
  const wnet = st.water.net + (d ? d.wt.net : 0);
  setB(E.b_wt, String(Math.round(wsock)), wsock / wcap, wsock <= .01 ? 'bad' : (wnet < -.01 ? 'mid' : 'ok'), (Math.abs(wnet) >= .05 || (d && Math.abs(d.wt.net) >= .05)) ? sgn(wnet) : '', null);
  const fsock = st.food.stock, fcap = Math.max(1, st.food.cap);
  const fnet = st.food.net + (d ? d.fd.net : 0);
  setB(E.b_fd, String(Math.round(fsock)), fsock / fcap, fsock <= .01 ? 'bad' : 'ok', (d && Math.abs(d.fd.net) >= .05) ? sgn(fnet) : '', null);
  const used = st.crew.used + (d ? d.cw.used : 0), sup = st.crew.supply + (d ? d.cw.supply : 0);
  const need = st.crew.need;
  setB(E.b_cw, used + '/' + sup, sup > 0 ? used / sup : 0, need > used ? 'bad' : (used === sup ? 'ok' : 'mid'), d && (d.cw.used || d.cw.supply) ? sgn(d.cw.supply - d.cw.used) : '', null);
  E.bars.classList.toggle('pvw', !!d);
  E.bars.classList.toggle('is-bal', !!st.bal);
}

/* 작업 바 */
/* 다음 한 알이 쌓이기까지 — 코어 몫 + 이 땅의 시간당 산출 중 가장 빠른 자원 하나 기준 어림 */
function nextReadyMs(v){
  let r = {};
  try{ r = SZF.econ.rates() || {}; }catch(_){}
  const c = (v.st && v.st.rateCapped) || {};
  let mx = 0;
  ['prp', 'aly', 'dat'].forEach(k => { mx = Math.max(mx, (+r[k] || 0) + (+c[k] || 0)); });
  return mx > 0 ? 3600000 / mx : 0;
}
function renderAct(v){
  const E = S.e;
  E.stock.querySelector('b').textContent = String(v.kit);
  const hasSol = Object.keys((v.st && v.st.tiles) || {}).some(k => { const p = S.modMap.get(k); return p && p.id === 'sol' && p.built && v.st.tiles[k] !== 'link'; });
  const phiOk = (+v.env.phi || 0) >= ((OD().ECON && OD().ECON.solarPhiMin) || .1);
  E.aSo.hidden = !(phiOk && hasSol);
  const sg = v.base.vg | 0;
  E.aSv.querySelector('.dt').textContent = (v.base.vg >= 0) ? String(sg + 1) : '';
  E.aSv.classList.toggle('done', v.base.vg >= 0);
  const left = (+v.base.tun || 0) - now();
  E.aSo.classList.toggle('tuned', left > 0);
  E.aSo.classList.toggle('dusty', !!(v.badge && v.badge.dust));
  E.aSo.querySelector('.dt').textContent = left > 0 ? Math.ceil(left / 3600000) + 'h' : '';
  const ripe = (v.badge && v.badge.ripe) | 0;
  E.aHv.hidden = !(S.ripeSet && (S.ripeSet.size > 0 || S.hasGh));
  E.aHv.classList.toggle('ripe', ripe > 0);
  E.aHv.classList.toggle('gold', ripe === 0 && !!(S.bumpSt && S.bumpSt.ready));   /* 익은 것이 없고 풍작 놀이가 준비됐다 — 햇빛 단추의 먼지 점과 같은 모양·자리 */
  E.aHv.querySelector('.dt').textContent = ripe > 0 ? String(ripe) : '';
  renderBoardBtn(v);
  /* 수령: 쌓인 것이 있으면 자원 아이콘 + 수량(허브와 같은 얼굴), 없으면 다음 한 알까지의 시간 */
  let pd = { prp: 0, aly: 0, dat: 0, full: false };
  try{ pd = SZF.econ.pending(now()); }catch(_){}
  const any = (pd.prp + pd.aly + pd.dat) > 0;
  E.aCo.classList.toggle('ready', any); E.aCo.classList.toggle('full', !!(any && pd.full));
  const cs = E.aCo.querySelector('.cs'), ci = E.aCo.querySelector('.ci');
  let sig;
  if(any){
    S.nrT = 0;
    sig = 'r|' + [pd.prp, pd.aly, pd.dat].join('|');
    if(cs.dataset.s !== sig){
      cs.dataset.s = sig;
      ci.innerHTML = SZF.icon('down', 22);
      /* 폭 ≤ 359px 에서는 가장 많은 자원 하나(.big)만 보인다 — 45-outpost.css */
      const bigR = ['prp', 'aly', 'dat'].reduce((m, r) => (pd[r] > pd[m] ? r : m), 'prp');
      cs.innerHTML = ['prp', 'aly', 'dat'].filter(r => pd[r] > 0).map(r => '<span class="' + r + (r === bigR ? ' big' : '') + '">' + SZF.icon(r, 14) + '<b class="szf-num">' + SZF.fmt(pd[r]) + '</b></span>').join('');
    }
  } else {
    const t0 = now(), ms = nextReadyMs(v);
    if(!S.nrT || S.nrT < t0 - 1500) S.nrT = t0 + ms;
    const tx = ms > 0 ? mmss(Math.max(1000, S.nrT - t0)) : '–';
    sig = 'w|' + tx;
    if(cs.dataset.s !== sig){
      cs.dataset.s = sig;
      ci.innerHTML = SZF.icon('clock', 18);
      cs.innerHTML = '<span class="tm"><b class="szf-num">' + tx + '</b></span>';
    }
  }
  E.aCo.disabled = false;
  /* 산출 상한 칩 — 모듈을 더 깔아도 시간당 산출이 안 오르는 구간임을 알린다 */
  const st = v.st || {};
  const capped = !!(st.rate && st.rateCapped && ['prp', 'aly', 'dat'].some(r => (+st.rate[r] || 0) > (+st.rateCapped[r] || 0) + 1e-6));
  E.cap.hidden = !capped;
}

/* 작전판 단추 — 비트 16(첫 씨앗)이 켜진 뒤 보이고, 보일 놀이 카드가 하나라도 있을 때만. 숫자 = 오늘 아직 안 만진 놀이 수.
   비트 1024(균형) 전에는 조용히 있다. 맥박은 1024 뒤 이 세션에서 처음 보일 때 한 번(저장 안 함, sessionStorage) */
function openBoard(){
  const B = SZF.opBoard;
  if(!S || !B || !B.open) return;
  sfx('opSel'); hap(6);
  B.open(S.id);
}
/* 포드가 오늘 아직 안 내렸으면 비콘이 깜박이고, 탐사차가 오늘 아직 안 나갔으면 작은 탐사차가 서 있다(둘 다 '오늘 안 만짐' = 카드 fresh) */
function renderCues(on){
  const E = S.e;
  let f = { pod: false, rover: false };
  try{ if(on && SZF.opBoard && SZF.opBoard.fresh) f = SZF.opBoard.fresh(); }catch(_){}
  if(E.cuePb.hidden === !!f.pod) E.cuePb.hidden = !f.pod;
  if(E.cueRv.hidden === !!f.rover) E.cueRv.hidden = !f.rover;
  if(f.rover && !E.cueRv.firstChild){
    try{ const sp = art() && art().sprite && art().sprite('rover'); if(sp) E.cueRv.append(sp); }catch(_){}
  }
}
function renderBoardBtn(v){
  const E = S.e, B = SZF.opBoard;
  const tut = (v.bs && v.bs.tut) | 0;
  let on = false, n = 0;
  try{ on = !!((tut & 16) && B && B.avail && B.avail() > 0); if(on) n = B.count() | 0; }catch(_){ on = false; }
  if(E.aBd.hidden === on) E.aBd.hidden = !on;
  S.root.classList.toggle('bd-on', on);   // 폭 ≤419px 에서 작업 바 압축(45-outpost.css)
  renderCues(on && !!(tut & 1024));       // 장식 신호(포드 비콘·탐사차)는 균형(1024) 전엔 없다 — 튜토리얼 손가락·건너뛰기를 가리지 않게
  if(!on) return;
  const dt = E.aBd.querySelector('.dt'), txt = n > 0 ? String(n) : '';
  if(dt.textContent !== txt) dt.textContent = txt;
  E.aBd.classList.toggle('fresh', n > 0);
  if((tut & 1024) && !S.bdPulsed){
    S.bdPulsed = true;
    let seen = false;
    try{ seen = root.sessionStorage.getItem('szf_bd_seen') === '1'; }catch(_){}
    if(!seen){
      try{ root.sessionStorage.setItem('szf_bd_seen', '1'); }catch(_){}
      setTimeout(() => {
        if(!S || E.aBd.hidden) return;
        pulseBtn(E.aBd);
        if(!ui.calm){ E.aBd.classList.add('ring'); setTimeout(() => E.aBd.classList.remove('ring'), 2600); }
      }, 700);
    }
  }
}

/* 트레이 순서는 햇빛을 따른다 — 어두운 곳에서 패널부터 권하면 전력 0 인 기지가 된다.
   햇빛 넉넉(φ≥0.5): 전지 없음 · 어스름(0.1~0.5): 패널 다음이 전지 · 먼 곳(<0.1): 전지가 맨 앞, 패널·축전기는 맨 뒤 */
function sunTier(env){
  const E2 = OD().ECON || {}, phi = +(env && env.phi) || 0;
  return phi < (E2.solarPhiMin || .1) ? 2 : phi < (E2.rtgPhiBelow || .5) ? 1 : 0;
}
function trayIds(env, v){
  const tier = sunTier(env);
  /* 세 순서 모두 TRAY 한 줄에서 나온다 — 모듈을 더하면 TRAY 만 고친다 */
  /* 집광 거울은 햇빛이 모자란 땅(φ < mirPhiMin)에서 값을 못 하므로 카드를 숨긴다 */
  const mirMin = (OD().ECON && OD().ECON.mirPhiMin) || .4;
  const y2 = yardOn(v);
  const base = TRAY.filter(id => id !== 'rtg' && !(id === 'mir' && (+(env && env.phi) || 0) < mirMin) && !(YARD2.indexOf(id) >= 0 && !y2));
  if(tier === 2) return ['rtg'].concat(base.filter(id => id !== 'sol' && id !== 'bat'), ['sol', 'bat']);
  if(tier === 1){ base.splice(base.indexOf('sol') + 1, 0, 'rtg'); return base; }
  return base;
}
/* 잠긴 카드가 '먼저 지을 것'으로 보여 줄 모듈 — 먼 곳의 거주 모듈은 패널이 아니라 전지가 연다 */
function preOf(id){
  if(NEWBIT[id] && S.v && S.v.gate) return 'guide';   /* 안내(손가락)가 진행 중이면 먼저 할 것은 건물이 아니라 안내다 */
  return (id === 'hab' && S.v && sunTier(S.v.env) === 2) ? 'rtg' : PRE[id];
}
/* 트레이 */
function renderTray(v){
  const E = S.e;
  const cx = cxOf();
  let probe = null;
  for(const cs of S.list){ if(cs.kind === 'free'){ probe = cs; break; } }
  const ids = trayIds(v.env, v);
  const key = ids.join(',') + '|' + SZF.lang;
  if(S.trayKey !== key){
    S.trayKey = key; E.tray.innerHTML = ''; S.tray = {};
    ids.forEach(id => {
      const c = el('button', 'szf-op-card');
      c.dataset.id = id; c.type = 'button';
      c.setAttribute('aria-label', t('op.mod.' + id));
      const ico = el('span', 'ico');
      const sp = art() ? art().module(id, id === 'tube' ? { mask: 10, kind: 'power' } : {}) : null;
      if(sp) ico.append(sp);
      c.append(ico, el('span', 'cs', '<span class="al">' + SZF.icon('aly', 12) + '<b class="szf-num"></b></span><i class="kt">' + ic('kit', 11) + '</i>'),
        el('span', 'lk', ic('lock', 16) + '<span class="pr"></span>'), el('span', 'ct'));
      if(NEWBIT[id]) c.append(el('i', 'nw'));
      press(c, () => onCard(id));
      c.dataset.quiet = '';
      E.tray.append(c);
      S.tray[id] = c;
    });
  }
  ids.forEach(id => {
    const c = S.tray[id]; if(!c) return;
    let why = null, cost = null;
    try{ cost = Z().cost(id, v.env, v.bs); }catch(_){ cost = { aly: 0, kit: 0 }; }
    if(probe){ try{ const cp = Z().canPlace(cx, id, probe.x, probe.y); if(!cp.ok) why = cp.why; }catch(_){} }
    let locked = why === 'locked';
    const maxed = why === 'max';
    if(NEWBIT[id] && !probe){ try{ locked = !!(Z().isLocked && Z().isLocked(id, v.base, v.env, Array.from(S.modMap.values()), v.bs)); }catch(_){} }
    c.classList.toggle('is-lock', locked);
    c.classList.toggle('is-max', maxed);
    c.classList.toggle('is-poor', why === 'aly' || why === 'dat');
    c.classList.toggle('is-busy', why === 'slots');
    c.classList.toggle('is-arm', S.arm === id);
    c.classList.toggle('is-weak', id === 'sol' && sunTier(v.env) === 2);
    c.querySelector('.al b').textContent = String(cost.aly | 0);
    c.querySelector('.cs').classList.toggle('free', !(cost.aly > 0));
    c.querySelector('.kt').hidden = !cost.kit;
    const pre = preOf(id);
    const pr = c.querySelector('.pr');
    if(locked && pre && pr.dataset.p !== pre){ pr.dataset.p = pre; const line = pre === 'vein' || pre === 'guide' || pre === 'pod' || pre === 'rover'; pr.innerHTML = (line || !art()) ? ic(line ? pre : 'lock', 14) : ''; if(!line){ const s2 = art().module(pre, {}); if(s2){ pr.innerHTML = ''; pr.append(s2); } } }
    if(NEWBIT[id]){
      const isNew = !locked && !v.gate && !maxed && (NEWDOT.has(id) || (!seenOf(v, id) && !NUDGED.has(id)));
      c.classList.toggle('has-new', isNew);
      c.dataset.new = isNew ? '1' : '';
    }
    const cnt = c.querySelector('.ct');
    if(maxed && v.base){ cnt.textContent = '×'; } else cnt.textContent = '';
  });
  nudgeNew(v, ids);
}
/* 새 카드가 열린 순간 한 번(계정에 한 번 — 알릴 때 바로 seen 을 기록해 새로 읽으면 점도 알림도 없다): 토스트 한 줄 + 트레이를 새 카드들이 보이게 부드럽게 민다.
   무장 중·옮기는 중·말풍선·손가락을 대고 있는 동안·안내 중·다른 층이 위에 떠 있는 동안·트레이를 방금(1.5초) 만졌거나 밀었을 때는
   이번 그리기를 건너뛴다(표시도 안 한다 — 조건이 풀린 다음 그리기에 한다) */
function layerAbove(){
  let n = S.L && S.L.el ? S.L.el.nextElementSibling : null;
  for(; n; n = n.nextElementSibling){ if(!n.classList.contains('out') && !n.hasAttribute('data-closing')) return true; }
  return !!D.querySelector('.szf-hs-layer, .szf-lab-layer, .szf-bd-layer');
}
function nudgeNew(v, ids){
  if(v.gate) return;
  const fresh = ids.filter(id => NEWBIT[id] && S.tray[id] && S.tray[id].dataset.new === '1' && !NUDGED.has(id));
  if(!fresh.length) return;
  if(S.arm || S.moveFrom || S.bub || S.pend || S.ptr || S.lift) return;
  if(layerAbove() || performance.now() - (S.trayTouch || 0) < 1500) return;
  fresh.forEach(id => {
    NUDGED.add(id);
    try{ ops().seen(NEWBIT[id], NEWKEY[id]); }catch(_){}
    NEWDOT.add(id);     /* 읽기 전용 저장(seen 이 ok:false)이어도 점은 남긴다 — 안 그러면 알림 한 번 뒤 다음 그리기에서 사라진다 */
  });
  S.nudged.push.apply(S.nudged, fresh);
  S.e.tray.dataset.nudged = S.nudged.join(',');
  toast({ icon: 'outpost', text: t('op.ui.newCards'), ms: 2200 });
  const tr = S.e.tray, a = S.tray[fresh[0]], z = S.tray[fresh[fresh.length - 1]];
  if(a && z && tr.clientWidth){
    const left = a.offsetLeft, rw = z.offsetLeft + z.offsetWidth - left, cw = tr.clientWidth;
    /* 다 들어가면 묶음을 가운데로, 아니면 첫 카드를 왼쪽에 온전히(다음 카드가 빼꼼) */
    let ts = rw <= cw ? left - (cw - rw) / 2 : left - 6;
    ts = Math.max(0, Math.min(ts, Math.max(0, tr.scrollWidth - cw)));
    S.trayScrollAt = performance.now();
    try{ tr.scrollTo({ left: ts, behavior: ui.calm ? 'auto' : 'smooth' }); }catch(_){ tr.scrollLeft = ts; }
  }
}

/* 확인 바 */
function renderConfirm(){
  const E = S.e, p = S.pend;
  const on = !!p || !!S.moveFrom;
  E.act.hidden = on; E.cfm.hidden = !on;
  S.root.classList.toggle('cfm', on);
  if(!on) return;
  if(S.moveFrom){
    if(S.cinfoKey !== 'mv'){ S.cinfoKey = 'mv'; E.cInfo.innerHTML = '<span class="mv">' + ic('move', 22) + '</span>'; }
    E.cOk.hidden = true;
    return;
  }
  E.cOk.hidden = false;
  let cp = null;
  try{ cp = Z().canPlace(cxOf(), p.mod, p.x, p.y); }catch(_){ cp = { ok: false, why: 'none' }; }
  const cost = cp.cost || Z().cost(p.mod, S.v.env, S.v.bs);
  S.pendOk = !!cp.ok; S.pendWhy = cp.why; S.pendLinked = cp.linked;
  const need = cost.aly > (S.v.res.aly || 0);
  /* 분석실·공방은 막대에 없는 이득(자료/h · 키트 주기)을 미리 보여 준다 — deltaIf 가 말한 값 그대로 */
  let pdat = 0, pfab = 0;
  if(p.mod === 'lab' || p.mod === 'fab'){
    try{ const dd = Z().deltaIf(cxOf(), p.mod, p.x, p.y); pdat = Math.round((+dd.dat || 0) * 10) / 10; pfab = (+dd.fab || 0) > .0001 ? Math.round(10 / dd.fab) / 10 : 0; }catch(_){}
  }
  const ck = [p.mod, cost.aly, cost.dat, cost.kit, cost.secs, need ? 1 : 0, cp.ok ? 1 : 0, cp.why, cp.linked ? 1 : 0, pdat, pfab, SZF.lang].join('|');
  if(S.cinfoKey !== ck){
  S.cinfoKey = ck;
  E.cInfo.innerHTML = '<span class="mi"></span><span class="cc">' +
    '<span class="al' + (need ? ' no' : '') + '">' + SZF.icon('aly', 15) + '<b class="szf-num">' + (cost.aly | 0) + '</b></span>' +
    (cost.dat ? '<span class="dt">' + SZF.icon('dat', 15) + '<b class="szf-num">' + (cost.dat | 0) + '</b></span>' : '') +
    (cost.kit ? '<span class="kit">' + ic('kit', 15) + '<b class="szf-num">1</b></span>' : '') +
    (p.mod !== 'tube' ? '<span class="tm">' + ic('clock', 14) + '<b class="szf-num">' + mmss(cost.secs * 1000) + '</b></span>' : '') +
    (pdat > 0 ? '<span class="pd" aria-label="' + t('op.ui.labRate', { n: fmtN(pdat) }) + '">' + SZF.icon('dat', 14) + '<b class="szf-num">+' + fmtN(pdat) + '/h</b></span>' : '') +
    (pfab > 0 ? '<span class="pf" aria-label="' + t('op.ui.fabNext', { t: fmtN(pfab) + 'h' }) + '">' + ic('kit', 14) + '<b class="szf-num">' + fmtN(pfab) + 'h</b></span>' : '') +
    (cp.ok && !cp.linked && p.mod !== 'tube' ? '<span class="lnk">' + ic('link', 16) + '</span>' : '') +
    (!cp.ok ? '<span class="why">' + ic(cp.why === 'aly' || cp.why === 'dat' ? 'aly' : 'lock', 15) + '</span>' : '') + '</span>';
  const mi = E.cInfo.querySelector('.mi');
  const spr = art() ? art().module(p.mod, p.mod === 'tube' ? { mask: 10 } : {}) : null;
  if(spr) mi.append(spr);
  }
  E.cOk.classList.toggle('no', !cp.ok);
  E.cOk.setAttribute('aria-disabled', cp.ok ? 'false' : 'true');
}

/* 고른 칸 · 유령 · 대상 강조 */
function renderPend(){
  const E = S.e;
  S.list.forEach(cs => {
    cs.el.classList.toggle('is-sel', !!S.sel && S.sel.x === cs.x && S.sel.y === cs.y);
    cs.el.classList.toggle('is-tgt', !!S.arm && cs.kind === 'free' || (!!S.moveFrom && cs.kind === 'free') || (!!S.lift && cs.kind === 'free'));
    cs.el.classList.toggle('is-from', !!S.moveFrom && S.moveFrom.x === cs.x && S.moveFrom.y === cs.y);
  });
  if(S.pend && !(S.ptr && S.ptr.mode === 'ghost' && S.ptr.moved)) showGhost(S.pend.mod, cellCenter(S.pend.x, S.pend.y), true);
  else if(!S.pend && !(S.ptr && (S.ptr.mode === 'ghost' || S.ptr.mode === 'lift'))) hideGhost();
}

/* ═════════════════════════════════ 유령(손가락 위에 뜬다) ═════════════════════════════════ */
function showGhost(mod, c, rest){
  const E = S.e;
  let g = S.ghost;
  if(!g || g.mod !== mod){
    if(g) g.el.remove();
    const e = el('div', 'szf-op-ghost');
    const sp = art() ? art().module(mod, mod === 'tube' ? { mask: 10, state: 'ghost' } : { state: 'ghost' }) : null;
    if(sp) e.append(sp);
    E.fin.append(e);
    g = S.ghost = { el: e, mod, sx: fx().spring(260, 17), sy: fx().spring(260, 17), init: false, off: false };
  }
  g.rest = !!rest;
  g.sx.t = c.x; g.sy.t = c.y + (rest ? 0 : 0);
  if(!g.init){ g.sx.set(c.x); g.sy.set(c.y + 10); g.sy.t = c.y; g.init = true; g.sy.v = -120; }
  g.el.hidden = false;
  /* 합당한가 — 색 */
  g.el.classList.toggle('ok', !!S.pendOk), g.el.classList.toggle('bad', S.pend ? !S.pendOk : false);
  if(!g.off){ g.off = fx().tick(dt => ghostStep(dt)); }
}
function ghostStep(dt){
  const g = S && S.ghost;
  if(!g){ return false; }
  const c = S.cell;
  const x = g.sx.step(dt), y = g.sy.step(dt);
  g.el.style.transform = 'translate3d(' + (x - c / 2) + 'px,' + (y - c / 2) + 'px,0)';
  if(g.rest && g.sx.rest() && g.sy.rest()){ g.off = false; return false; }
  return true;
}
function hideGhost(){
  const g = S.ghost;
  if(!g) return;
  g.el.remove(); S.ghost = null;
}
function ghostFollow(px, py){
  /* 손가락 좌표(화면) → 격자 좌표. 터치는 손가락 위로 띄운다 */
  const gr = S.e.grid.getBoundingClientRect();
  const off = (S.ptr && S.ptr.touch) ? S.cell * .95 : 0;
  const gx = px - gr.left + S.e.grid.offsetLeft, gy = py - gr.top + S.e.grid.offsetTop - off;
  const g = S.ghost;
  if(g){ g.rest = false; g.sx.t = gx; g.sy.t = gy; if(!g.off) g.off = fx().tick(dt => ghostStep(dt)); }
  return { x: px - gr.left, y: py - gr.top - off };
}

/* ═════════════════════════════════ 낱칸 동작 ═════════════════════════════════ */
function deny(why, extra){
  sfx('deny'); hap(16);
  const m = why ? t('op.why.' + why) : '';
  if(m && m !== 'op.why.' + why) toast({ icon: 'lock', text: extra ? extra : m, ms: 1500 });
}
function hitCell(px, py){
  const gr = S.e.grid.getBoundingClientRect(), c = S.cell;
  const x = Math.floor((px - gr.left) / c), y = Math.floor((py - gr.top) / c);
  if(x < 0 || x > 5 || y < 0 || y > 6) return null;
  return { x, y };
}
function isOpenKind(k){ return k === 'free' || k === 'mod' || k === 'hub'; }

function tapCell(x, y){
  if(!S) return;
  const cs = S.cells[K(x, y)]; if(!cs) return;
  const kind = cs.kind;
  closeHelp();
  if(S.moveFrom){
    if(S.moveFrom.x === x && S.moveFrom.y === y){ S.moveFrom = null; render(); return; }
    if(kind === 'free'){ doMove(S.moveFrom.x, S.moveFrom.y, x, y); return; }
    deny(kind === 'fog' ? 'fog' : kind === 'rock' ? 'rock' : kind === 'void' ? 'void' : 'occupied'); return;
  }
  if(kind === 'free'){
    closeBub();
    if(S.arm === 'tube'){ drawTube([[x, y]]); return; }
    if(!S.arm && S.sel && S.sel.x === x && S.sel.y === y){ S.sel = null; syncPend(); render(); return; }
    S.sel = { x, y }; syncPend();
    sfx('opSel'); hap(6);
    const f = fx(), c = cellCenter(x, y); f && f.ring(c.x, c.y, '#7ce7ff', S.cell * .55);
    pulseCell(cs);
    render();
  } else if(kind === 'mod'){
    const p = S.modMap.get(cs.k);
    if(!p) return;
    /* 키트 공방: 상자 배지가 떠 있고 재고에 자리가 있으면 칸을 누르는 것만으로 전부 꺼낸다(그다음 누름부터 말풍선) */
    if(p.id === 'fab' && p.built && !p.moving && cs.el.classList.contains('has-kit') && (S.v.kit | 0) < kitMax() && takeKits(x, y)) return;
    S.sel = null; syncPend();
    if(S.arm === 'tube'){ fx().wiggle(cs.el); return; }
    if(!p.built && !p.moving){ doAssist(x, y); S.bub = { x, y }; render(); return; }
    S.bub = (S.bub && S.bub.x === x && S.bub.y === y) ? null : { x, y };
    sfx('opSel'); hap(6); pulseCell(cs);
    render();
  } else if(kind === 'hub'){
    closeBub(); pulseCell(cs); sfx('opSel');
  } else if(kind === 'fog'){
    closeBub(); deny('fog', t('op.ui.fog')); fx().wiggle(cs.el);
    if(cs.el.classList.contains('is-next')) pulseBtn(S.e.up);
  } else if(kind === 'rock'){ closeBub(); deny('rock'); fx().wiggle(cs.el); }
  else { closeBub(); deny('void'); }
}
/* 공방 선반의 키트를 모두 꺼낸다 — 상자 아이콘이 칸에서 키트 칩으로 날아간다(flowTo 와 같은 결: 칸에서 출발해 목적지로) */
function takeKits(x, y){
  const cs = S.cells[K(x, y)];
  let r = null;
  try{ r = ops().fab.take(S.id); }catch(e){ console.error(e); }
  if(!r || !r.ok){ deny(null); if(cs) fx().wiggle(cs.el); return false; }
  closeBub();
  sfx('opKit'); hap(12);
  const c = cellCenter(x, y);
  popText(c, ic('kit', 12) + '<span>' + t('op.ui.kitGot', { n: r.n }) + '</span>', 'pos');
  flyKit(cs, r.n);
  render();
  return true;
}
function flyKit(cs, n){
  const E = S.e;
  if(!cs || !E.stock.offsetParent) return;
  const rr = S.root.getBoundingClientRect(), a = cs.el.getBoundingClientRect(), b = E.stock.getBoundingClientRect();
  if(!b.width) return;
  const x0 = a.left + a.width / 2 - rr.left, y0 = a.top + a.height * .4 - rr.top, dx = b.left + b.width / 2 - rr.left - x0, dy = b.top + b.height / 2 - rr.top - y0;
  const cnt = Math.max(1, Math.min(3, n | 0));
  for(let i = 0; i < cnt; i++){
    const q = el('i', 'szf-op-kitfly', ic('kit', 20));
    q.style.left = x0 + 'px'; q.style.top = y0 + 'px';
    S.root.append(q);
    const fin = () => { q.remove(); if(i === cnt - 1 && S) fx().pop(S.e.stock, 1.22); };
    setTimeout(() => q.remove(), 1600);
    if(!q.animate || ui.calm){ setTimeout(fin, 60); continue; }
    const an = q.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: 'translate(calc(-50% + ' + (dx * .45) + 'px),calc(-50% + ' + (dy * .45 - 36) + 'px)) scale(1.25)', opacity: 1, offset: .45 },
      { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(.7)', opacity: .9 }
    ], { duration: 560, delay: i * 90, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' });
    an.onfinish = fin;
  }
}
function pulseCell(cs){ const f = fx(); if(f && cs.spr) f.pop(cs.spr, 1.1); else if(f) f.pop(cs.el, 1.05); }

function syncPend(){
  S.pend = (S.arm && S.arm !== 'tube' && S.sel && kindOf(S.sel.x, S.sel.y) === 'free') ? { mod: S.arm, x: S.sel.x, y: S.sel.y } : null;
  if(S.pend){ try{ const cp = Z().canPlace(cxOf(), S.pend.mod, S.pend.x, S.pend.y); S.pendOk = !!cp.ok; S.pendWhy = cp.why; }catch(_){ S.pendOk = false; } }
  S.hover = null;
}
function onCard(id){
  sfx('opSel'); hap(6);
  const c = S.tray[id];
  /* 잠김·최대·부족을 먼저 알려 준다 */
  if(c && c.classList.contains('is-lock')){
    const pre0 = preOf(id);
    if(pre0 === 'pod' || pre0 === 'rover'){   /* 놀이를 먼저 — 일반 문장 대신 그 놀이의 안내 한 줄 + 작전판 단추를 한 번 맥박 */
      deny(pre0 === 'pod' ? 'needPod' : 'needRover'); fx().wiggle(c); pulseBtn(S.e.aBd); return;
    }
    deny('locked', pre0 === 'vein' ? t('op.ui.needSurvey') : pre0 === 'guide' ? t('op.ui.needGuide') : t('op.ui.need', { m: t('op.mod.' + (pre0 || id)) }));
    fx().wiggle(c); if(pre0 === 'vein') pulseBtn(S.e.aSv); return;
  }
  if(c && c.classList.contains('is-max')){ deny('max'); fx().wiggle(c); return; }
  S.bub = null; S.moveFrom = null;
  if(S.arm === id){ S.arm = null; S.pend = null; hideGhost(); render(); return; }
  S.arm = id;
  markSeen(id);
  if(id === 'tube'){ S.sel = null; S.pend = null; hideGhost(); }
  else syncPend();
  fx().pop(c, 1.06);
  render();
}
/* 새 카드를 처음 무장하면 NEW 점을 끈다(잠긴 카드를 눌러서는 꺼지지 않는다 — 열리는 순간이 신호) */
function markSeen(id){
  const bit = NEWBIT[id];
  if(!bit) return;
  NEWDOT.delete(id); NUDGED.add(id);
  if(!S.v || seenOf(S.v, id)) return;
  try{ ops().seen(bit, NEWKEY[id]); }catch(_){}
}
function pulseBtn(b){ if(b && !b.hidden) fx().pop(b, 1.12); }
function cancelPend(){
  if(S.moveFrom){ S.moveFrom = null; render(); return; }
  S.pend = null; S.sel = null; S.arm = null; hideGhost(); render();
}

function doPlace(){
  const p = S.pend;
  if(!p) return;
  let cp = null;
  try{ cp = Z().canPlace(cxOf(), p.mod, p.x, p.y); }catch(_){ cp = { ok: false, why: 'none' }; }
  if(!cp.ok){ deny(cp.why); fx().wiggle(S.e.cOk); return; }
  const r = ops().place(S.id, p.mod, p.x, p.y);
  if(!r || !r.ok){ deny(r && r.why); return; }
  S.justPlaced = K(p.x, p.y);
  if(cp.cost && cp.cost.aly > 0) popText(cellCenter(p.x, p.y), '−' + (cp.cost.aly | 0) + ic('aly', 12), 'neg');
  S.total[K(p.x, p.y)] = Math.max(1, r.doneMs - now());
  S.undo = { at: now(), mod: p.mod };
  S.pend = null; S.sel = null; S.arm = null; hideGhost();
  sfx('opPlace'); hap(12);
  render();
}
function doUndo(){
  const r = ops().undo(S.id);
  S.undo = null;
  if(r && r.ok){ sfx('opUndo'); hap(8); toast({ icon: 'back', text: t('op.ui.undone'), ms: 1200 }); }
  else deny('time');
  render();
}
function renderUndo(){
  const u = S.e.undo;
  if(!S.undo){ u.hidden = true; S.e.act.classList.remove('undoing'); return; }
  const left = 4000 - (now() - S.undo.at);
  if(left <= 0){ S.undo = null; u.hidden = true; S.e.act.classList.remove('undoing'); return; }
  S.e.act.classList.add('undoing');
  if(u.hidden){
    u.hidden = false;
    u.innerHTML = ic('undo', 20) + '<b>' + t('op.ui.undo') + '</b><i class="ring"></i>';
    u.setAttribute('aria-label', t('op.ui.undo'));
    u.onclick = () => { if(S && S.undo) doUndo(); };
    if(!u.dataset.b){ u.dataset.b = '1'; }
  }
  const ring = u.querySelector('.ring');
  ring.style.transition = 'none';
  ring.style.width = clamp(left / 4000 * 100, 0, 100) + '%';
}
function doAssist(x, y){
  bubTouch();
  const r = ops().assist(S.id, x, y);
  const cs = S.cells[K(x, y)], c = cellCenter(x, y), f = fx();
  if(r && r.ok){
    sfx('opAssist'); hap(7);
    if(f){ f.burst(c.x, c.y, 'spark', 7, { v0: 40, v1: 120, dir: -1.57, spread: 1.6, up: 40 }); if(cs.spr) f.pop(cs.spr, 1.07); }
  } else if(r && r.why === 'max'){ f && cs.spr && f.wiggle(cs.spr); }
}
function doHurry(x, y){
  const r = ops().hurry(S.id, x, y);
  if(r && r.ok){
    closeBub();
    sfx('opDone'); hap(14);
    const c = cellCenter(x, y), f = fx(); f && f.burst(c.x, c.y, 'spark', 14, { v0: 60, v1: 170 }); f && f.ring(c.x, c.y, '#ffd86b', S.cell * .7);
    ui.fly(S.cells[K(x, y)].el, { dat: 0 });
  } else deny(r && r.why);
  render();
}
function doRemove(x, y){
  const cs = S.cells[K(x, y)], c = cellCenter(x, y);
  const r = ops().remove(S.id, x, y);
  if(r && r.ok){
    sfx('opRemove'); hap(10); S.bub = null;
    const f = fx(); f && f.burst(c.x, c.y, 'dust', 10, { v0: 20, v1: 80 });
    if(r.refund && r.refund.aly > 0){ ui.fly(cs.el, { aly: r.refund.aly }); popText(c, '+' + (r.refund.aly | 0) + ic('aly', 12), 'pos'); }
  } else deny(r && r.why);
  render();
}
function doMove(fx0, fy0, tx, ty){
  const r = ops().move(S.id, fx0, fy0, tx, ty);
  S.moveFrom = null; S.lift = null; hideGhost(); S.bub = null;
  if(r && r.ok){ sfx('opPlace'); hap(12); const c = cellCenter(tx, ty), f = fx(); f && f.burst(c.x, c.y, 'dust', 7, { v0: 20, v1: 70 }); }
  else deny(r && r.why);
  render();
}

/* 연결관 */
function drawTube(path){
  const r = ops().tube(S.id, path);
  clearPv();
  if(r && r.ok){
    /* 안내 중에는 한 번 긋고 나면 연결관 모드를 푼다 — 안 그러면 다음 안내 칸을 탭했을 때 칸 선택이 아니라 연결관이 깔린다(첫 판 실제 사고) */
    if(S.v && S.v.tut && r.n > 0){ S.arm = null; S.pend = null; }
    if(r.n > 0){
      sfx('opLink'); hap(10);
      const f = fx();
      path.forEach((c, i) => setTimeout(() => { if(!S) return; const cs = S.cells[K(c[0], c[1])]; if(cs && cs.spr) f.pop(cs.spr, 1.14); const q = cellCenter(c[0], c[1]); f.burst(q.x, q.y, 'glint', 2, { v0: 10, v1: 40 }); }, 40 + i * 55));
    }
  } else { deny(r && r.why === 'aly' ? 'aly' : 'noPath'); }
  render();
}
function clearPv(){ S.e.pv.innerHTML = ''; S.pvKey = ''; }
function showPv(path, okAll){
  const key = path.map(c => c[0] + ',' + c[1]).join(';') + (okAll ? 'o' : 'x');
  if(key === S.pvKey) return; S.pvKey = key;
  const pv = S.e.pv; pv.innerHTML = '';
  const set = new Set(path.map(c => K(c[0], c[1])));
  path.forEach((c, i) => {
    let m = 0;
    const has = (x, y) => set.has(K(x, y));
    if(has(c[0], c[1] - 1)) m |= 1; if(has(c[0] + 1, c[1])) m |= 2; if(has(c[0], c[1] + 1)) m |= 4; if(has(c[0] - 1, c[1])) m |= 8;
    if(i === 0 && kindOf(c[0], c[1]) !== 'free' && path.length > 1){ /* 시작점이 모듈이면 그 칸은 그리지 않는다 */ return; }
    const e = el('div', 'szf-op-pvc' + (okAll ? '' : ' bad'));
    e.style.left = (c[0] * S.cell) + 'px'; e.style.top = (c[1] * S.cell) + 'px';
    const sp = art() ? art().module('tube', { mask: m, kind: 'power' }) : null; if(sp) e.append(sp);
    pv.append(e);
  });
}

/* ═════════════════════════════════ 말풍선(고른 모듈) ═════════════════════════════════ */
function renderBubble(){
  const E = S.e;
  let bub = S.bubEl;
  const b = S.bub;
  const cs = b && S.cells[K(b.x, b.y)];
  const p = b && S.modMap && S.modMap.get(K(b.x, b.y));
  if(!b || !cs || !p){ if(bub){ bub.remove(); S.bubEl = null; } S.bubKey = ''; clearTimeout(S.bubT); return; }
  const tile = (S.v.st.tiles || {})[K(b.x, b.y)] || '';
  const building = !p.built && !p.moving;
  const left = Math.max(0, p.doneMs - now());
  let hk = 0;
  if(building && left > 8000){ const cut = Math.floor(left / 2); hk = Math.ceil(cut / 30000 - 1e-9); }
  const xt = bubExtra(p, tile);
  const key = [b.x, b.y, p.id, building ? 'b' : 'd', hk, tile, S.rmArm ? 1 : 0, SZF.lang, xt.key].join('|');
  if(!bub){ bub = S.bubEl = el('div', 'szf-op-bub'); E.ov.append(bub); bub.addEventListener('pointerdown', bubTouch); }
  const below = b.y <= 1;
  bub.classList.toggle('below', below);
  if(S.bubKey === key){ placeBub(bub, b, below); return; }
  S.bubKey = key;
  bubTouch();
  bub.innerHTML = '';
  const nm = el('div', 'nm' + (NEWBIT[p.id] ? ' wr' : ''), '<b>' + t('op.mod.' + p.id) + '</b>');
  if(p.built && tile.indexOf('idle') === 0) nm.append(el('i', 'st', t('op.st.' + tile.split(':')[1])));
  else if(p.built && (tile === 'link')) nm.append(el('i', 'st', t('op.st.link')));
  bub.append(nm);
  /* 새 건물의 한 줄(분석실 자료/h · 공방 선반 · 거울 닿은 패널) — 이름 밑에 따로, 줄바꿈 허용 */
  if(xt.ln.length){
    const ln = el('div', 'ln');
    xt.ln.forEach((s2, i) => { if(i) ln.append(D.createTextNode(' · ')); ln.append(s2 && s2.nodeType ? s2 : D.createTextNode(s2)); });
    bub.append(ln);
  }
  const row = el('div', 'rw');
  const bt = (cls, icn, label, fn, extra) => { const x = el('button', 'bt ' + cls, ic(icn, 22) + (extra || '')); x.setAttribute('aria-label', label); press(x, fn); row.append(x); return x; };
  if(!building && p.built && xt.lab) bt('lab', 'flask', t('op.ui.research'), openLab, xt.labDot ? '<i class="dtp"></i>' : '');
  if(!building && p.built && xt.take > 0) bt('take', 'kit', t('op.ui.fabTake'), () => { takeKits(b.x, b.y); if(S) bubTouch(); }, '<i class="cn szf-num">' + xt.take + '</i>');
  if(building){
    if(left > 8000) bt('hurry', 'hurry', t('op.ui.hurry'), () => doHurry(b.x, b.y), '<span class="szf-chip dat">' + SZF.icon('dat', 12) + '<b class="szf-num">' + hk + '</b></span>');
    bt('assist', 'assist', t('op.ui.assist'), () => doAssist(b.x, b.y));
    bt('rm', 'close', t('op.ui.cancelBuild'), () => doRemove(b.x, b.y));
  } else {
    if(p.id === 'gh' && p.built) bt('farm', 'ripe', t('op.ui.harvest'), () => openFarm(b.x, b.y));
    if(p.built && xt.go) bt('go ' + xt.go, xt.go, t('op.bd.' + xt.go), () => openPlay(xt.go));
    if(p.built) bt('mv', 'move', t('op.ui.move'), () => { S.moveFrom = { x: b.x, y: b.y }; S.bub = null; S.rmArm = false; sfx('opLift'); render(); });
    const rm = bt('rm' + (S.rmArm ? ' arm' : ''), S.rmArm ? 'check' : 'trash', t('op.ui.remove'), () => {
      if(!S.rmArm){ S.rmArm = true; clearTimeout(S.rmT); S.rmT = setTimeout(() => { if(S){ S.rmArm = false; S.bubKey = ''; schedule(); } }, 3000); S.bubKey = ''; render(); return; }
      S.rmArm = false; doRemove(b.x, b.y);
    });
  }
  bub.append(row);
  placeBub(bub, b, below);
}
/* 말풍선 자리 — 좌우 물림은 잰 폭의 절반(글줄이 길어져도 땅 밖으로 안 나간다) */
function placeBub(bub, b, below){
  const c = S.cell, gx = (b.x + .5) * c, gy = b.y * c;
  const half = Math.min(c * 3, Math.max(76, Math.ceil((bub.offsetWidth || 152) / 2) + 2));
  const lx = clamp(gx, half, c * 6 - half);
  bub.style.left = lx + 'px';
  bub.style.top = (below ? (b.y + 1) * c + 6 : gy - 6) + 'px';
  bub.style.setProperty('--ax', clamp(gx - lx, -half + 14, half - 14) + 'px');
}
/* 새 건물 셋의 말풍선 내용(OUTPOST_LAB.md 4.2) — 값·상태는 모두 view() 가 준 것 그대로 읽는다. key 는 다시 그릴 때를 정한다 */
function bubExtra(p, tile){
  const o = { key: '', ln: [], lab: false, labDot: false, take: 0, go: '' };
  const v = S.v;
  if(!p.built || p.moving) return o;
  if(p.id === 'gh'){   /* 온실: 풍작 중이면 한 줄(온실은 NEWBIT 에 없어 따로 가지) */
    const bs = S.bumpSt;
    if(bs && bs.active){
      const h = Math.max(1, Math.ceil((bs.endMs - now()) / 3600000));
      o.ln.push(t('op.ui.bumpOn', { m: bs.grow.toFixed(2), h }));
      o.key = 'G' + bs.q + 'h' + h;
    }
    return o;
  }
  if(!NEWBIT[p.id]) return o;
  if(p.id === 'lab'){
    const st = v.st || {}, rate = +((st.rateCapped || {}).dat) || 0, raw = +((st.rate || {}).dat) || 0;
    const cap = raw > rate + 1e-6, work = tile === 'work';
    o.lab = true; o.labDot = !((v.nw | 0) & 8);
    if(work){
      o.ln.push(t('op.ui.labRate', { n: fmtN(rate) }));
      if(cap) o.ln.push(el('i', 'cp', t('op.ui.capChip')));
    }
    o.key = 'L' + Math.round(rate * 10) + (cap ? 'c' : '') + (o.labDot ? 'd' : '') + (work ? 'w' : '');
  } else if(p.id === 'fab'){
    const f = v.fab || {}, ready = f.ready | 0, kfull = (v.kit | 0) >= kitMax();
    const pct = Math.floor((+f.prog || 0) * 100);
    if(!f.work){ if(ready >= 1) o.ln.push(t('op.ui.fabShelf', { n: ready })); }   /* 멈춘 작업장: 예전 그대로 */
    else if(f.stalled) o.ln.push(t('op.ui.fabStall'));
    else if(ready >= 1) o.ln.push(t('op.ui.fabShelf', { n: ready }));
    else if(f.nextMs != null) o.ln.push(t('op.ui.fabNext', { t: hm(f.nextMs) }));
    else o.ln.push(t('op.ui.fabNext', { t: pct + '%' }));
    if(ready >= 1 && kfull) o.ln.push(t('op.ui.kitFull'));
    if(ready >= 1 && !kfull) o.take = Math.min(ready, kitMax() - (v.kit | 0));
    o.key = 'F' + ready + (f.full ? 'f' : '') + (f.stalled ? 's' : '') + (kfull ? 'k' : '') + (f.nextMs != null ? Math.floor(f.nextMs / 60000) : 'x') + (f.work ? 'w' : '') + 'p' + pct;
  } else if(p.id === 'mir'){
    const mk = K(p.x, p.y);
    const n = ((v.st && v.st.glints) || []).filter(g => g[1] === mk).length;
    o.ln.push(n > 0 ? t('op.ui.mirOn', { n }) : t('op.ui.mirNone'));
    o.key = 'M' + n;
  } else if(p.id === 'bea' || p.id === 'gar'){
    /* 일하는 중(연결·공사 끝)이어야 말풍선 한 줄과 놀이 단추가 있다 — 건물이 곧 입구 */
    if(tile === 'work'){ o.ln.push(t(p.id === 'bea' ? 'op.ui.beaOn' : 'op.ui.garOn')); o.go = p.id === 'bea' ? 'pod' : 'rover'; }
    o.key = 'Y' + (o.go ? 1 : 0);
  }
  return o;
}
/* 신호등·차고 말풍선의 놀이 단추 — 말풍선을 닫고 그 놀이 화면을 연다(놀이가 닫히면 기지 화면은 사건·1초 시계로 스스로 다시 그린다) */
function openPlay(kind){
  const m = kind === 'pod' ? SZF.opPod : SZF.opRover;
  closeBub();
  if(m && typeof m.open === 'function'){
    m.open(S.id, { from: 'base' });
    if(typeof m.isOpen !== 'function' || m.isOpen()){ sfx('opSel'); hap(6); }
  }
}
function openLab(){
  const L = SZF.opLab;
  closeBub();
  if(L && typeof L.open === 'function'){
    L.open(S.id);
    if(typeof L.isOpen !== 'function' || L.isOpen()){ sfx('opSel'); hap(6); }     /* 시트가 정말 열렸을 때만 소리·진동 */
  }
}

/* ═════════════════════════════════ 제스처 ═════════════════════════════════ */
function onDown(ev){
  if(!S || S.ptr) return;
  if(ev.pointerType === 'mouse' && ev.button !== 0) return;
  /* 말풍선의 단추를 누른 손가락이 그 밑의 칸까지 눌러 버리지 않게(밑이 안개면 '땅이 넓어져요' 알림이 같이 떴다 — 첫 판 실측) */
  if(ev.target && ev.target.closest && ev.target.closest('.szf-op-bub, .szf-op-lk')) return;
  const c = hitCell(ev.clientX, ev.clientY);
  const p = S.ptr = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, t0: performance.now(), c0: c, moved: false, mode: 'tap',
    touch: ev.pointerType !== 'mouse', path: [], last: c, sweep: new Set(), done: false };
  try{ S.e.grid.setPointerCapture(ev.pointerId); }catch(_){}
  closeHelp();
  const kind = c ? kindOf(c.x, c.y) : '';
  if(S.moveFrom){ p.mode = 'tap'; return; }
  if(S.arm === 'tube'){
    p.mode = 'draw';
    if(c && isOpenKind(kind)) p.path = [[c.x, c.y]];
    updateDraw(p);
  } else if(S.arm){
    p.mode = 'ghost';
    if(c && kind === 'free'){ S.hover = c; }
    S.sel = null; S.pend = null;
    const w = ghostPrep(); if(w){ const q = ghostFollow(ev.clientX, ev.clientY); }
    renderBars();
  } else if(kind === 'mod' || kind === 'hub'){
    p.mode = 'press';
    const m = S.modMap.get(K(c.x, c.y));
    if(kind === 'mod' && m && m.built && !m.moving){
      p.timer = setTimeout(() => { if(S && S.ptr === p && !p.moved){ startLift(p); } }, 430);
    }
  } else if(kind === 'free' || kind === 'rock'){ p.mode = 'sweep'; }   /* 바위 칸에서 시작한 쓸기도 수확이 된다(바위 자리는 거점마다 달라서, 온실 옆이 바위면 쓸기가 안 먹혔다). 안 움직이면 예전처럼 그 칸을 누른 것 */
}
function ghostPrep(){
  if(!S.arm || S.arm === 'tube') return false;
  const c = { x: S.e.grid.offsetLeft + S.cell * 3, y: S.e.grid.offsetTop + S.cell * 3 };
  showGhost(S.arm, c, false);
  const g = S.ghost; if(g && !g.placed){ g.placed = true; }
  S.pendOk = false;
  return true;
}
function startLift(p){
  const c = p.c0, m = S.modMap.get(K(c.x, c.y));
  if(!m) return;
  p.mode = 'lift'; S.lift = { x: c.x, y: c.y, mod: m.id };
  S.bub = null; S.sel = null; S.pend = null;
  sfx('opLift'); hap(14);
  const cs = S.cells[K(c.x, c.y)]; if(cs.spr) cs.spr.classList.add('is-lifted');
  const cc = cellCenter(c.x, c.y);
  showGhost(m.id === 'tube' ? 'tube' : m.id, cc, false);
  const g = S.ghost; if(g){ g.sx.set(cc.x); g.sy.set(cc.y); }
  ghostFollow(p.x, p.y);
  renderPend();
}
function onMove(ev){
  if(!S || !S.ptr || S.ptr.id !== ev.pointerId) return;
  const p = S.ptr;
  p.x = ev.clientX; p.y = ev.clientY;
  const d = Math.hypot(p.x - p.x0, p.y - p.y0);
  if(!p.moved && d > 9){ p.moved = true; if(p.timer){ clearTimeout(p.timer); p.timer = 0; } }
  const c = hitCell(p.x, p.y);
  if(p.mode === 'press' && p.moved){
    /* 모듈·허브에서 끌기 시작 = 거기서 연결관을 긋는다 */
    if(p.c0){ p.mode = 'draw'; p.path = [[p.c0.x, p.c0.y]]; }
  }
  if(p.mode === 'draw'){ extendPath(p, c); updateDraw(p); }
  else if(p.mode === 'ghost'){
    if(!p.moved) return;
    const q = ghostFollow(p.x, p.y);
    const cc = hitCell(p.x, p.y - (p.touch ? S.cell * .95 : 0));
    S.hover = (cc && kindOf(cc.x, cc.y) === 'free') ? cc : null;
    ghostTint(cc);
    renderBars();
  } else if(p.mode === 'lift'){
    ghostFollow(p.x, p.y);
    const cc = hitCell(p.x, p.y - (p.touch ? S.cell * .95 : 0));
    S.lift.to = cc && kindOf(cc.x, cc.y) === 'free' ? cc : null;
    S.list.forEach(cs => cs.el.classList.toggle('is-hot', !!S.lift.to && cs.x === S.lift.to.x && cs.y === S.lift.to.y));
  } else if(p.mode === 'sweep' && p.moved){
    sweepAt(p, c);
  }
}
function ghostTint(cc){
  const g = S.ghost; if(!g) return;
  let ok = false;
  if(cc && kindOf(cc.x, cc.y) === 'free' && S.arm){ try{ ok = !!Z().canPlace(cxOf(), S.arm, cc.x, cc.y).ok; }catch(_){} }
  g.el.classList.toggle('ok', ok); g.el.classList.toggle('bad', !ok);
}
function extendPath(p, c){
  if(!c) return;
  const last = p.path[p.path.length - 1];
  if(!last){ if(isOpenKind(kindOf(c.x, c.y))) p.path.push([c.x, c.y]); return; }
  /* 한 칸씩 이어서(빠른 손가락은 칸을 건너뛴다) */
  let x = last[0], y = last[1], guard = 0;
  while((x !== c.x || y !== c.y) && guard++ < 12){
    if(Math.abs(c.x - x) >= Math.abs(c.y - y)) x += Math.sign(c.x - x); else y += Math.sign(c.y - y);
    const n = p.path.length;
    if(n >= 2 && p.path[n - 2][0] === x && p.path[n - 2][1] === y){ p.path.pop(); continue; }   /* 되돌아가기 = 지우기 */
    if(p.path.some(q => q[0] === x && q[1] === y)) continue;
    p.path.push([x, y]);
    const dup = p.path.length;
  }
}
function updateDraw(p){
  const path = p.path;
  if(!path.length){ clearPv(); return; }
  const lay = path.filter(c => kindOf(c[0], c[1]) === 'free');
  const ok = path.every(c => isOpenKind(kindOf(c[0], c[1])));
  const have = lay.length * ((Z().cost('tube', S.v.env, S.v.bs).aly) | 0);
  showPv(path, ok && have <= (S.v.res.aly || 0));
}
function sweepAt(p, c){
  if(!c) return;
  const k = K(c.x, c.y);
  const m = S.modMap.get(k);
  if(!m || m.id !== 'gh') return;
  [0, 1].forEach(i => { if(S.ripeSet.has(k + '#' + i) && !p.sweep.has(k + '#' + i)){ p.sweep.add(k + '#' + i); const cc = cellCenter(c.x, c.y); fx().burst(cc.x, cc.y, 'glint', 4, { v0: 20, v1: 60 }); sfx('opSel'); hap(5); } });
}
function onUp(ev){
  if(!S || !S.ptr || S.ptr.id !== ev.pointerId) return;
  const p = S.ptr;
  p.done = true;
  S.ptr = null;
  if(p.timer) clearTimeout(p.timer);
  try{ S.e.grid.releasePointerCapture(ev.pointerId); }catch(_){}
  const cEnd = hitCell(ev.clientX, ev.clientY) || p.c0;
  if(p.mode === 'tap'){ if(!p.moved && p.c0) tapCell(p.c0.x, p.c0.y); renderPend(); return; }
  if(p.mode === 'press'){ if(!p.moved && p.c0) tapCell(p.c0.x, p.c0.y); return; }
  if(p.mode === 'sweep'){
    if(!p.moved && p.c0) tapCell(p.c0.x, p.c0.y);
    else if(p.sweep.size){
      const picks = Array.from(p.sweep).map(s => { const a = s.split('#'), xy = a[0].split(',').map(Number); return { x: xy[0], y: xy[1], tray: +a[1] }; });
      harvestPicks(picks);
    }
    return;
  }
  if(p.mode === 'draw'){
    const path = p.path;
    clearPv();
    if(path.length === 1 && !p.moved){
      const k = kindOf(path[0][0], path[0][1]);
      if(k === 'free') drawTube([path[0]]); else tapCell(path[0][0], path[0][1]);
    } else if(path.length >= 1){
      const lay = path.filter(c => kindOf(c[0], c[1]) === 'free');
      if(!lay.length){ render(); return; }
      drawTube(path);
    } else render();
    return;
  }
  if(p.mode === 'ghost'){
    const tp = hitCell(ev.clientX, ev.clientY - (p.touch ? S.cell * .95 : 0));
    const tgt = p.moved ? tp : (p.c0 || tp);
    if(tgt && kindOf(tgt.x, tgt.y) === 'free'){
      S.sel = { x: tgt.x, y: tgt.y }; syncPend(); sfx('opSel'); hap(6);
      const cc = cellCenter(tgt.x, tgt.y); fx().ring(cc.x, cc.y, '#7ce7ff', S.cell * .55);
    } else if(tgt){
      const k = kindOf(tgt.x, tgt.y);
      deny(k === 'fog' ? 'fog' : k === 'rock' ? 'rock' : k === 'void' ? 'void' : k === 'hub' ? 'hub' : 'occupied');
      hideGhost();
    } else hideGhost();
    S.hover = null;
    render();
    return;
  }
  if(p.mode === 'lift'){
    const to = S.lift && S.lift.to;
    const from = S.lift;
    S.list.forEach(cs => { cs.el.classList.remove('is-hot'); if(cs.spr) cs.spr.classList.remove('is-lifted'); });
    S.lift = null;
    if(to && from) doMove(from.x, from.y, to.x, to.y);
    else { hideGhost(); render(); }
  }
}
function onCancel(ev){
  if(!S || !S.ptr) return;
  const p = S.ptr; p.done = true; S.ptr = null;
  if(p.timer) clearTimeout(p.timer);
  clearPv();
  S.list.forEach(cs => { cs.el.classList.remove('is-hot'); if(cs.spr) cs.spr.classList.remove('is-lifted'); });
  S.lift = null; S.hover = null;
  if(!S.pend) hideGhost();
  render();
}

/* ═════════════════════════════════ 위쪽 단추 ═════════════════════════════════ */
function doUpgrade(){
  const cost = SZF.econ.upCost(S.id);
  if(!cost) return;
  const v = S.v;
  if(v.res.aly < cost.aly || v.res.prp < cost.prp){ deny(null); fx().wiggle(S.e.up); toast({ icon: 'aly', text: t('need', { n: Math.max(cost.aly - v.res.aly, 0) || Math.max(cost.prp - v.res.prp, 0) }) + ' ' + t(v.res.aly < cost.aly ? 'res.aly' : 'res.prp'), ms: 1500 }); return; }
  const r = SZF.econ.upgrade(S.id);
  if(!r.ok){ deny(null); return; }
  sfx('opBal'); hap(18);
  fx().pop(S.e.up, 1.2);
  schedule(true); render();
}
function toggleHelp(){ const b = S.e.helpbox; b.hidden = !b.hidden; }
function closeHelp(){ if(S && S.e.helpbox) S.e.helpbox.hidden = true; }

/* 수령(코어 + 모든 개척지) */
function doCollect(){
  let pd = { prp: 0, aly: 0, dat: 0 };
  try{ pd = SZF.econ.pending(now()); }catch(_){}
  if(!(pd.prp + pd.aly + pd.dat > 0)){ deny(null); fx().wiggle(S.e.aCo); return; }
  const from = S.e.aCo.getBoundingClientRect();
  let got = null;
  try{ got = SZF.econ.collect(now()); }catch(e){ console.error(e); }
  if(!got || !(got.prp + got.aly + got.dat > 0)){ deny(null); return; }
  flyRes(from, got);
  sfx('coin'); hap(14);
  schedule(true); render();
}
function flyRes(from, got){
  ui.el.classList.add('topup');
  try{ ui.fly(from, got); }catch(_){}
  setTimeout(() => ui.el.classList.remove('topup'), 1500);
}

/* ═════════════════════════════════ 손놀이 입구 ═════════════════════════════════ */
function after(){ schedule(true); }
function openSurvey(){
  closeHelp();
  const m = SZF.opSurvey;
  if(m && typeof m.open === 'function'){ m.open(S.id, { onDone: after }); return; }
  const r = ops().survey.start(S.id);
  if(!r || !r.ok){ deny(r && r.why); return; }
  const d = ops().survey.done(S.id, { hits: 1, auto: true });
  if(d && d.ok){ sfx('opCrystal' in fx().SND ? 'opCrystal' : 'opDone'); hap(16); const c = cellCenter(2, 5), f = fx(); f.burst(c.x, c.y, 'crys', 12, { v0: 40, v1: 140 }); }
  render();
}
function openSolar(){
  closeHelp();
  const m = SZF.opSolar;
  if(m && typeof m.open === 'function'){ m.open(S.id, { onDone: after }); return; }
  const r = ops().solar.start(S.id);
  if(!r || !r.ok){ deny(r && r.why); return; }
  const d = ops().solar.done(S.id, { score: 0, auto: true });
  if(d && d.ok){ sfx('opOn'); hap(12); }
  render();
}
function openHarvest(){
  closeHelp();
  const m = SZF.opFarm;
  /* 익은 것이 없는데 풍작 놀이가 열려 있으면 '익은 것이 없어요' 대신 온실 카드를 연다(그 안에 금빛 줄이 있다) */
  if(S.ripeSet.size === 0 && S.bumpSt && S.bumpSt.avail && m && typeof m.open === 'function'){ m.open(S.id, { onDone: after }); return; }
  if(m && typeof m.sweep === 'function'){ m.sweep(S.id, { onDone: after }); return; }
  const picks = [];
  try{ Z().farm.ripe(S.v.base, S.v.env, now()).forEach(r => picks.push({ x: r.x, y: r.y, tray: r.tray })); }catch(_){}
  if(!picks.length){ deny('none'); fx().wiggle(S.e.aHv); return; }
  harvestPicks(picks);
}
function harvestPicks(picks){
  const r = ops().harvest(S.id, picks);
  if(r && r.ok){
    sfx('opHarvest'); hap(14);
    const f = fx();
    (r.got || []).forEach((g, i) => setTimeout(() => { if(!S) return; const c = cellCenter(g.x, g.y); f.burst(c.x, c.y - S.cell * .1, 'leaf', 6, { v0: 40, v1: 120, up: 60 }); f.burst(c.x, c.y, 'coin', 4, { v0: 30, v1: 90, up: 70 }); }, i * 70));
    if(r.dat > 0){ flyRes(S.e.aHv.getBoundingClientRect(), { dat: r.dat }); const g0 = (r.got || [])[0]; if(g0) popText(cellCenter(g0.x, g0.y), '+' + SZF.fmt(r.dat) + ic('dat', 12), 'pos'); }
  } else deny(r && r.why);
  render();
}
function openFarm(x, y){
  closeBub();
  const m = SZF.opFarm;
  if(m && typeof m.open === 'function'){ m.open(S.id, { x, y, onDone: after }); return; }
  /* 온실 카드가 아직 없을 때의 작은 대용: 빈 트레이는 가장 앞 작물을 심고, 익은 트레이는 거둔다 */
  const p = S.modMap.get(K(x, y));
  if(!p || !p.built) return;
  const un = Z().farm.unlocked(S.v.bs);
  const crop = un[un.length - 1] || 1;
  const trs = p.trays || [null, null];
  const ripeK = [0, 1].filter(i => S.ripeSet.has(K(x, y) + '#' + i));
  if(ripeK.length){ harvestPicks(ripeK.map(i => ({ x, y, tray: i }))); return; }
  const i = trs.findIndex(q => !q);
  if(i < 0){ deny('tray'); return; }
  const r = ops().plant(S.id, x, y, i, un.indexOf(1) >= 0 && !(S.v.bs.tut & 16) ? 1 : crop);
  if(r && r.ok){ sfx('opPlace'); hap(10); const c = cellCenter(x, y); fx().burst(c.x, c.y, 'leaf', 6, { v0: 20, v1: 80, up: 40 }); S.bub = null; }
  else deny(r && r.why);
  render();
}

/* ═════════════════════════════════ 연출 ═════════════════════════════════ */
function popText(c, html, cls){
  if(!S || ui.calm || S.e.fin.querySelectorAll('.szf-op-fl').length > 7) return;
  const e = el('i', 'szf-op-fl' + (cls ? ' ' + cls : ''), html);
  e.style.left = c.x + 'px'; e.style.top = c.y + 'px';
  S.e.fin.append(e); setTimeout(() => e.remove(), 1200);
}
function onPlaced(cs){
  const f = fx(), c = cellCenter(cs.x, cs.y);
  if(cs.spr){ f.drop(cs.spr, S.cell * .55); }
  f.burst(c.x, c.y + S.cell * .3, 'dust', 10, { v0: 25, v1: 100, up: 20 });
  f.ring(c.x, c.y + S.cell * .28, '#e8e0f0', S.cell * .55);
  if(S.justPlaced === cs.k){ S.justPlaced = null; }
  else sfx('opPlace');
}
function onDone(cs){
  try{ SZF.econ.opPoke && SZF.econ.opPoke(); }catch(_){}
  const f = fx(), c = cellCenter(cs.x, cs.y);
  if(cs.spr){ f.squash(cs.spr); f.flash(cs.spr); }
  f.burst(c.x, c.y, 'spark', 16, { v0: 60, v1: 170, up: 40 });
  f.burst(c.x, c.y - S.cell * .1, 'glint', 5, { v0: 20, v1: 70 });
  f.ring(c.x, c.y, '#ffd86b', S.cell * .75);
  /* 칸 전체에 하얀 번쩍 */
  const ce = cs.el; ce.classList.remove('is-flash'); void ce.offsetWidth; ce.classList.add('is-flash'); setTimeout(() => ce.classList.remove('is-flash'), 700);
  sfx('opDone'); hap(16);
  if(cs.mid === 'hab'){ for(let i = 0; i < 2; i++){ setTimeout(() => { if(!S) return; const q = el('i', 'szf-op-crewp', ic('crew', 16)); q.style.left = (c.x + (i ? 8 : -8)) + 'px'; q.style.top = (c.y - S.cell * .2) + 'px'; S.e.fin.append(q); setTimeout(() => q.remove(), 1100); }, i * 140); } }
  if(cs.mid === 'sol'){ f.burst(c.x, c.y - S.cell * .15, 'glint', 4, { v0: 10, v1: 50 }); }
}
/* 허브에서 그 칸까지 연결관·모듈을 따라 빛이 달린다(전력이 흐르는 느낌) */
function flowTo(cs){
  const f = fx();
  if(!f || ui.calm || !S.modMap) return;
  const has = (x, y) => (x >= 2 && x <= 3 && y === 6) || S.modMap.has(K(x, y));
  const start = [[2, 6], [3, 6]], seen = new Set(start.map(a => K(a[0], a[1]))), prev = {};
  const q = start.slice();
  let hit = null;
  while(q.length && !hit){
    const cur = q.shift();
    for(const d of [[0, -1], [1, 0], [0, 1], [-1, 0]]){
      const nx = cur[0] + d[0], ny = cur[1] + d[1], kk = K(nx, ny);
      if(seen.has(kk) || !has(nx, ny)) continue;
      seen.add(kk); prev[kk] = cur; q.push([nx, ny]);
      if(nx === cs.x && ny === cs.y){ hit = [nx, ny]; break; }
    }
  }
  if(!hit) return;
  const path = [hit];
  let cur = hit;
  while(prev[K(cur[0], cur[1])]){ cur = prev[K(cur[0], cur[1])]; path.unshift(cur); }
  path.slice(0, 14).forEach((c, i) => setTimeout(() => {
    if(!S) return;
    const p2 = cellCenter(c[0], c[1]), tc = S.cells[K(c[0], c[1])];
    f.burst(p2.x, p2.y, 'glint', 3, { v0: 10, v1: 50 }); f.ring(p2.x, p2.y, '#7ce7ff', S.cell * .38);
    if(tc && tc.spr) f.flash(tc.spr);
  }, i * 70));
}
function onPowered(list){
  const f = fx();
  sfx('opOn'); hap(10);
  list.slice(0, 4).forEach((cs, i) => {
    const c = cellCenter(cs.x, cs.y);
    f.ring(c.x, c.y, '#7ce7ff', S.cell * .7); f.burst(c.x, c.y, 'glint', 5, { v0: 20, v1: 70 });
    if(cs.spr){ f.flash(cs.spr); f.pop(cs.spr, 1.12); }
    flowTo(cs);
  });
}
function onBalanced(){
  const f = fx();
  sfx('opBal'); hap([20, 40, 30]);
  const hubc = { x: S.e.grid.offsetLeft + S.cell * 3, y: S.e.grid.offsetTop + S.cell * 6.5 };
  f.burst(hubc.x, hubc.y - S.cell * .2, 'conf', 22, { v0: 60, v1: 220, up: 90 }); f.ring(hubc.x, hubc.y, '#6ef0a6', S.cell * 1.5);
  setTimeout(() => { if(S){ f.ring(hubc.x, hubc.y, '#7ce7ff', S.cell * 2.1); f.burst(hubc.x, hubc.y - S.cell * 2, 'conf', 18, { v0: 50, v1: 180, up: 60 }); } }, 260);
  S.list.filter(c => c.kind === 'mod').slice(0, 6).forEach((c, i) => setTimeout(() => { if(!S) return; const q = cellCenter(c.x, c.y); f.burst(q.x, q.y, 'glint', 4, { v0: 20, v1: 80 }); if(c.spr) f.pop(c.spr, 1.1); }, 120 + i * 90));
  const b = S.e.bal; b.hidden = false; b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  setTimeout(() => { if(S) S.e.bal.hidden = true; }, 1600);
  /* 막대 네 개가 차례로 초록으로 번쩍 + 가장자리 초록 빛 한 번 */
  S.e.bars.classList.remove('wave'); void S.e.bars.offsetWidth; S.e.bars.classList.add('wave'); setTimeout(() => { if(S) S.e.bars.classList.remove('wave'); }, 1400);
  const g = S.e.glow; g.hidden = false; g.classList.remove('go'); void g.offsetWidth; g.classList.add('go'); setTimeout(() => { if(S) S.e.glow.hidden = true; }, 1300);
  toast({ icon: 'flag', text: t('op.ui.balanced'), ms: 1800 });
}

/* ═════════════════════════════════ 무인 공사 드론(반작용 분사 · 날개 없음) ═════════════════════════════════ */
function tickDrone(){
  const f = fx();
  if(!f || ui.calm) return;
  const sites = [];
  S.list.forEach(cs => { if(cs.kind === 'mod' && cs.state === 'build') sites.push(cs); });
  S.droneWant = sites.length ? sites : [];
  if(!S.droneWant.length && !S.drone) return;
  if(!S.drone){
    const e = el('div', 'szf-op-drone', '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><rect x="12" y="14" width="16" height="13" rx="5" fill="#dfe6f5" stroke="#1d1b2e" stroke-width="1.6"/><circle cx="20" cy="20" r="3.2" fill="#ffb86b" stroke="#1d1b2e" stroke-width="1.2"/><path d="M12 18H7M28 18h5M12 24H7M28 24h5" stroke="#1d1b2e" stroke-width="3" stroke-linecap="round"/><path d="M12 18H7M28 18h5M12 24H7M28 24h5" stroke="#9aa6c4" stroke-width="1.4" stroke-linecap="round"/><path d="M20 14v-4" stroke="#1d1b2e" stroke-width="1.6"/><circle cx="20" cy="9" r="1.6" fill="#7ce7ff"/></svg>');
    S.e.fin.append(e);
    const sp = f.spring;
    S.drone = { el: e, sx: sp(70, 7), sy: sp(70, 7), tgt: null, ti: 0, t: 0, puff: 0, weld: 0, leave: false };
    const gx = S.e.grid.offsetLeft, gy = S.e.grid.offsetTop;
    S.drone.sx.set(gx - 40); S.drone.sy.set(gy + 20);
    S.droneOff = f.tick(dt => droneStep(dt));
  }
}
function droneStep(dt){
  const d = S && S.drone;
  if(!d) return false;
  const f = fx();
  d.t += dt;
  const want = S.droneWant || [];
  const gx = S.e.grid.offsetLeft, gy = S.e.grid.offsetTop;
  if(!want.length){
    d.leave = true; d.sx.t = gx + S.cell * 7; d.sy.t = gy - 30;
    if(d.t > 12 || d.sx.x > gx + S.cell * 6.4){ d.el.remove(); S.drone = null; S.droneOff = null; return false; }
  } else {
    d.leave = false;
    if(!d.tgt || want.indexOf(d.tgt) < 0 || (d.t - d.ti) > 4){ d.tgt = want[(want.indexOf(d.tgt) + 1) % want.length] || want[0]; d.ti = d.t; }
    const c = cellCenter(d.tgt.x, d.tgt.y);
    d.sx.t = c.x + Math.cos(d.t * 2.1) * S.cell * .46; d.sy.t = c.y - S.cell * .62 + Math.sin(d.t * 3.3) * 5;
  }
  const ox = d.sx.x, oy = d.sy.x;
  d.sx.step(dt); d.sy.step(dt);
  const ax = d.sx.v, ay = d.sy.v;
  const x = d.sx.x, y = d.sy.x;
  d.el.style.transform = 'translate3d(' + (x - 20) + 'px,' + (y - 20) + 'px,0) rotate(' + clamp(ax * .06, -22, 22) + 'deg)';
  /* 반작용: 가속 반대쪽으로 가스 */
  d.puff -= dt;
  if(d.puff <= 0 && Math.hypot(ax, ay) > 40){ d.puff = .05; f.puff(x - Math.sign(ax) * 12, y + 4, -ax, -ay * .4 + 10); }
  d.weld -= dt;
  if(d.weld <= 0 && !d.leave && d.tgt && Math.hypot(ax, ay) < 60){
    d.weld = .1; const c = cellCenter(d.tgt.x, d.tgt.y);
    f.burst(c.x + (Math.random() - .5) * S.cell * .4, c.y + S.cell * .1, 'spark', 2, { v0: 30, v1: 90, up: 30, dir: -1.57, spread: 1.4 });
  }
  return true;
}

/* ═════════════════════════════════ 튜토리얼(글 없음 — 손가락 유령) ═════════════════════════════════ */
function renderTut(){
  const E = S.e, v = S.v, tut = v.tut;
  const on = !!tut && !(S.ptr && S.ptr.moved);
  E.skip.hidden = !tut;
  /* 건너뛰기는 격자의 맨 윗줄 오른쪽(영원히 닫힌 모서리 칸 위)에 둔다 — 아래에 두면 맨 아랫줄 칸(분해기 자리)을 덮어 못 누른다 */
  if(tut){
    const kk = S.cell + '|' + (S.hzH | 0) + '|' + S.root.classList.contains('wide');
    if(S.skK !== kk){
      const gr = E.grid.getBoundingClientRect(), rr = S.root.getBoundingClientRect();
      if(gr.height){ S.skK = kk; S.root.style.setProperty('--op-skt', Math.round(gr.top - rr.top + 4) + 'px'); S.root.style.setProperty('--op-skr', Math.round(rr.right - gr.right + 4) + 'px'); }
    }
  }
  S.root.classList.toggle('tut', !!tut);
  S.list.forEach(cs => cs.el.classList.remove('is-tut'));
  S.e.dock.querySelectorAll('.is-tut').forEach(n => n.classList.remove('is-tut'));
  S.e.act.querySelectorAll('.is-tut').forEach(n => n.classList.remove('is-tut'));
  if(!tut){ stopFinger(); return; }
  let target = null, path = null;
  const btn = tut.btn || '';
  const cardId = btn.indexOf('card:') === 0 ? btn.slice(5) : (btn === 'tube' ? 'tube' : '');
  const cellEl = a => a && S.cells[K(a[0], a[1])] ? S.cells[K(a[0], a[1])] : null;
  if(cardId){
    const tc = tut.cell ? cellEl(tut.cell) : null;
    const haveCell = S.sel && tut.cell && S.sel.x === tut.cell[0] && S.sel.y === tut.cell[1];
    if(S.pend && S.pend.mod === cardId && (!tut.cell || (S.pend.x === tut.cell[0] && S.pend.y === tut.cell[1]))) target = E.cOk;
    else if(cardId === 'tube'){
      if(S.arm !== 'tube') target = S.tray.tube;
      else if(tut.path){ path = tut.path.map(a => a.slice()); }
    }
    else if(S.arm === cardId && tc && !haveCell) target = tc.el;
    else if(haveCell && S.arm !== cardId) target = S.tray[cardId];
    else target = tc ? tc.el : S.tray[cardId];
    if(tc && cardId !== 'tube') tc.el.classList.add('is-tut');
    if(target && target.classList && target.classList.contains('szf-op-card')) target.classList.add('is-tut');
    else if(S.tray[cardId] && target === (tc && tc.el)) {}
    if(path){ path.forEach(a => { const c2 = S.cells[K(a[0], a[1])]; if(c2) c2.el.classList.add('is-tut'); }); }
  } else if(btn === 'tray'){
    const tc = tut.cell ? cellEl(tut.cell) : null;
    target = tc ? tc.el : null;
    if(S.bub && S.bubEl){ const fb = S.bubEl.querySelector('.bt.farm'); if(fb) target = fb; }
    /* 아직 짓는 중인 온실은 심을 수 없다 — 가리키지 않고 쉰다(공사 막대가 이미 보인다) */
    const ghm = tc && S.modMap.get(tc.k);
    if(ghm && !ghm.built){ target = null; }
    else if(tc) tc.el.classList.add('is-tut');
  } else if(btn === 'survey') target = E.aSv;
  else if(btn === 'solar') target = E.aSo.hidden ? null : E.aSo;
  else if(btn === 'harvest'){
    /* 아직 익은 것이 없으면 못 거둔다 — 싹 타이머를 보이고, 지금 할 수 있는 다음 일을 가리키거나 쉰다 */
    if(S.ripeSet.size > 0 && !E.aHv.hidden) target = E.aHv;
    else if(!E.aSo.hidden && !((S.v.bs.tut | 0) & 512)) target = E.aSo;
    else if(E.aCo.classList.contains('ready') && !((S.v.bs.tut | 0) & 1024)) target = E.aCo;
  }
  else if(btn === 'collect') target = E.aCo.classList.contains('ready') ? E.aCo : null;
  else if(btn === 'close') target = E.x;
  /* 보이지 않는 것(숨김·접힘)은 가리키지 않는다 */
  if(target && target.nodeType === 1 && target.offsetParent === null) target = null;
  if(target && target.closest && target.closest('.szf-op-act') && target.classList) target.classList.add('is-tut');
  if(target && target.classList && (target === E.cOk)) target.classList.add('is-tut');
  if(target === S.tray[cardId] && target){
    const tr = E.tray, ts = target.offsetLeft - tr.clientWidth / 2 + target.offsetWidth / 2;
    if(Math.abs(tr.scrollLeft - ts) > 40 && !S.trayScrolling){ S.trayScrolling = true; try{ tr.scrollTo({ left: Math.max(0, ts), behavior: ui.calm ? 'auto' : 'smooth' }); }catch(_){ tr.scrollLeft = Math.max(0, ts); } setTimeout(() => { if(S) S.trayScrolling = false; schedule(); }, 400); }
  }
  if(path) fingerPath(path);
  else if(target) fingerAt(target);
  else stopFinger();
}
function relPos(elm){
  const rr = S.root.getBoundingClientRect(), r = elm.getBoundingClientRect();
  return { x: r.left + r.width / 2 - rr.left, y: r.top + r.height * .55 - rr.top };
}
function stopFinger(){ const tf = S.e.tf; if(tf.hidden) return; tf.hidden = true; if(S.fAnim){ try{ S.fAnim.cancel(); }catch(_){} S.fAnim = null; } S.fKey = ''; }
function fingerAt(target){
  const tf = S.e.tf, p = relPos(target);
  const key = p.x.toFixed(0) + ',' + p.y.toFixed(0);
  if(S.fKey === key && !tf.hidden) return;
  S.fKey = key;
  if(S.fAnim){ try{ S.fAnim.cancel(); }catch(_){} S.fAnim = null; }
  tf.hidden = false;
  tf.style.left = (p.x - 19) + 'px'; tf.style.top = (p.y - 5) + 'px';
  tf.classList.remove('drag'); tf.classList.add('tap');
}
function fingerPath(path){
  const tf = S.e.tf;
  const pts = path.map(a => { const c = S.cells[K(a[0], a[1])]; return c ? relPos(c.el) : null; }).filter(Boolean);
  if(pts.length < 2) return;
  const key = 'p' + pts.map(q => q.x.toFixed(0) + ',' + q.y.toFixed(0)).join(';');
  if(S.fKey === key && !tf.hidden) return;
  S.fKey = key;
  if(S.fAnim){ try{ S.fAnim.cancel(); }catch(_){} }
  tf.hidden = false; tf.classList.remove('tap'); tf.classList.add('drag');
  tf.style.left = '0px'; tf.style.top = '0px';
  const kf = pts.map((q, i) => ({ transform: 'translate(' + (q.x - 19) + 'px,' + (q.y - 5) + 'px)', offset: .15 + .6 * i / Math.max(1, pts.length - 1) }));
  kf.unshift({ transform: kf[0].transform, offset: 0 }); kf.push({ transform: kf[kf.length - 1].transform, offset: 1 });
  if(tf.animate && !ui.calm) S.fAnim = tf.animate(kf, { duration: 2200, iterations: Infinity });
  else tf.style.transform = kf[0].transform;
}

/* ═════════════════════════════════ 진입 단추 · 안내 · 펄스 ═════════════════════════════════ */
const subs = new Set();
function wireDot(btn, id){
  const upd = () => {
    if(!btn.isConnected){ return false; }
    let b = { ready: false };
    try{ b = ops().badge(id); }catch(_){}
    btn.classList.toggle('has', !!b.ready);
    return true;
  };
  upd();
  const f = () => { if(!upd()) { subs.delete(f); } };
  subs.add(f);
  return upd;
}
SZF.on && SZF.on('save', () => subs.forEach(f => f()));
SZF.on && SZF.on('outpost', () => subs.forEach(f => f()));

function button(id, o){
  if(!eligible(id)) return null;
  /* 입구 단추가 보이는 순간 그림을 미리 받는다 — 처음 열 때 코드 그림이 잠깐 보였다 바뀌는 것을 줄인다 */
  try{ const a0 = art(); const p0 = a0 && a0.ready && a0.ready(); if(p0 && p0.catch) p0.catch(function(){}); }catch(_){}
  o = o || {};
  const big = o.size === 'big';
  const b = h('button', { class: big ? 'szf-btn szf-op-entry big' : 'szf-op-entry card', 'aria-label': t('op.ui.open'),
    html: ic('outpost', big ? 24 : 22) + '<span class="lb">' + t('op.ui.open') + '</span><i class="dot"></i>' });
  b.dataset.id = id;
  press(b, ev => { ev.stopPropagation(); open(id, { from: big ? 'sheet' : 'card' }); });
  b.addEventListener('click', ev => ev.stopPropagation());
  wireDot(b, id);
  return b;
}

function tutBits(){ try{ const id = ops().firstEligible(); const v = id && ops().view(id); return v ? (v.bs.tut | 0) : null; }catch(_){ return null; } }

function afterFound(id){
  try{
    if(!eligible(id)) return;
    if(ops().ids().length !== 1) return;
    const v = ops().view(id);
    if(!v || ((v.bs.tut | 0) & 1)) return;
    autoPending = true; setTimeout(() => { autoPending = false; }, 1500);
    open(id, { from: 'found' });
  }catch(e){ console.error(e); }
}

let autoPending = false;   /* 첫 개척지가 저절로 열리는 순간엔 힌트·탭 깜빡임을 미룬다 */
let hintEl = null;
function hintSync(){
  try{
    const kill = () => { if(hintEl){ hintEl.remove(); hintEl = null; } };
    if(autoPending) return kill();
    if(!ops() || !ops().enabled()) return kill();
    const id = ops().firstEligible();
    if(!id) return kill();
    const bits = tutBits();
    if(bits == null || (bits & 1) || S || (ui.el && ui.el.classList.contains('nochrome'))) return kill();
    if(!(bits & 2048)){
      const tab = D.querySelector('.szf-tab[data-tab="colony"]');
      if(tab){
        ops().hint.pulse();
        tab.classList.remove('szf-op-pulse'); void tab.offsetWidth; tab.classList.add('szf-op-pulse');
        setTimeout(() => tab.classList.remove('szf-op-pulse'), 4400);
      }
    }
    const cur = ui.tabs.current();
    if(!(bits & 4096) && (cur === 'map' || cur === 'colony')){
      if(!hintEl || !hintEl.isConnected){
        hintEl = h('div', { class: 'szf-op-hint' });
        const go = h('button', { class: 'go', html: ic('outpost', 22) + '<span></span>' });
        go.querySelector('span').textContent = t('op.ui.hint');
        press(go, () => open(ops().firstEligible(), { from: 'hint' }));
        const x = h('button', { class: 'x szf-ib', 'aria-label': t('op.ui.close'), html: ic('close', 16) });
        press(x, () => { try{ ops().hint.dismiss(); }catch(_){} if(hintEl){ hintEl.remove(); hintEl = null; } });
        hintEl.append(go, x);
        ui.col.append(hintEl);
        try{ ui.syncInert && ui.syncInert(); }catch(_){}        /* 시트·비행이 떠 있는 동안 생겼다면 가려진 채 잠겨 있어야 한다 */
      }
      /* 떠 있는 수확·보급 칩 바로 위에 앉힌다 — 고정 위치는 칩 줄을 덮었다(옛 저장 실측) */
      const placeHint = () => {
        try{
          if(!hintEl) return;
          const fl = D.querySelector('.szf-h-float'), cb = ui.col.getBoundingClientRect();
          const tops = fl ? Array.prototype.map.call(fl.children, c => c.getBoundingClientRect()).filter(r => r.height > 0 && r.width > 0).map(r => r.top) : [];
          if(tops.length) hintEl.style.bottom = Math.round(cb.bottom - Math.min.apply(null, tops) + 8) + 'px';
        }catch(_){}
      };
      placeHint(); setTimeout(placeHint, 400);
    } else kill();
  }catch(e){ console.error(e); }
}

/* 검수용 ?dev=outpost — 첫 미션을 깬 새 저장. 로컬 개발 주소에서만 */
function devBoot(o){
  o = o || {};
  try{
    if(!SZF.util.isDevHost(root.location && root.location.hostname, root.location && root.location.protocol)) return null;
    SZF.save.commit(x => {
      x.mis = x.mis || {};
      if(!x.mis.m01) x.mis.m01 = { s: 1, b: 30000, t: 2, f: 0 };
      if(x.sec && x.sec.open < 1) x.sec.open = 1;
    });
    if(o.colony){
      if(!SZF.save.get().col.some(c => c.id === 'm01')) SZF.econ.found('m01', o.kind || 'ice');
      ui.chrome(true);
      return open('m01', { from: 'dev' });
    }
  }catch(e){ console.error(e); }
  return null;
}

SZF.outpost = {
  open, close, isOpen, eligible,
  badge: id => { try{ return ops().badge(id); }catch(_){ return { ripe: 0, done: 0, dust: false, idle: 0, ready: false }; } },
  anyReady: () => { try{ return !!(ops() && ops().enabled() && ops().anyReady()); }catch(_){ return false; } },
  live: () => { try{ return ops() && ops().enabled() ? ops().live() : null; }catch(_){ return null; } },
  button, afterFound,
  hint: { sync: hintSync },
  dev: { boot: devBoot },
  /* 검수·시험용 읽기 창 */
  _state: () => S
};
if(typeof module !== 'undefined' && module.exports) module.exports = SZF.outpost;
})();
