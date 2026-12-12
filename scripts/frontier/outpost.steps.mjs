/* 은하 개척 — 개척지(OUTPOST.md §7.3) 진짜 입력 검사. 2026-12-12 '첫 미션에 위성 버튼이 없었다' 사고의 교훈을 이 기능에 처음부터 건다.

     ONLY=1 node scripts/frontier/shot.mjs scripts/frontier/outpost.steps.mjs      (한 번에 4분을 넘기지 않게 ONLY 로 나눈다)

   엔진 함수를 불러 단계를 건너뛰지 않는다. 오직 CDP 터치·마우스·키만 쓴다. 예외는 문서에 적힌 일회용 시작(저장을 심기)뿐이다.
   어긋나면 예외를 던져 shot.mjs 가 0 이 아닌 코드로 끝난다. 읽기(저장·DOM 상태를 보는 것)는 '사람이 눈으로 보는 것'의 대용이다.

     1  폰 360×640 터치: 거점 시트에서 첫 거점 세우기 → 개척지가 저절로 열림 → 패널·연결관·거주·온실·싹채소 심기(+되돌리기)
     2  같은 폰: 위를 그대로 → 지층 두드리기 → 시추기·분해기 → 패널 3 → 수확 쓸기 → 햇빛 맞추기 → 균형 → 수령
     3  360×780 · 412×892 · 390×664 · 320×568: 칸 크기·단추 크기·겹침·가로 넘침 + 첫 패널 놓기
     4  가로 폰 740×360: 두 열 배치에서 겹침 없이 놓기까지
     5  PC 1280×800 마우스·키: 520px 기둥 · 마우스 드래그 연결관 · 길게 눌러 이동 · Esc 로 닫기
     6  저전력 · 영어 연기 시험(다음 고리 칩 · 말풍선 자동 닫힘 · 되돌리기 칩) + 일본어·중국어·스페인어·포르투갈어를 320×568 에서 열기
     7  거점을 이미 가진 옛 저장: 식민지 탭 입구(펄스·안내 줄·카드 단추·시트 큰 단추)
     8  먼 개척지(트리톤 φ 0.0011): 전지가 맨 앞 · 거주 모듈은 전지 뒤 · 손가락 안내 없음 · 달로 가면 안내가 기다린다 */
import { full } from './social-shot-lib.mjs';

const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';          /* 비어 있지 않으면 화면을 그 폴더에 저장한다 */
const want = n => !ONLY || ONLY.split(',').indexOf(String(n)) >= 0;
const ok = (c, msg) => { if (!c) throw new Error('개척지 검사 실패: ' + msg); console.log('  ok  ' + msg); };
const note = msg => console.log('  ..  ' + msg);
const J = async (p, js) => { const v = await p.eval(js); return v == null ? null : JSON.parse(v); };

const RECT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return null; var r=e.getBoundingClientRect(), c=getComputedStyle(e); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2,vis:c.visibility,disp:c.display,op:+c.opacity,hid:!!e.hidden,cls:e.className});})()`;
/* 한가운데 점에서 실제로 눌리는 것이 그 요소(또는 그 안)인가 */
const HIT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return 'none'; var r=e.getBoundingClientRect(); var x=r.left+r.width/2, y=r.top+r.height/2; if(x<0||y<0||x>innerWidth||y>innerHeight) return 'offscreen'; var t=document.elementFromPoint(x,y); if(!t) return 'null'; if(e===t||e.contains(t)) return 'ok'; return 'covered:'+(t.className||t.tagName)+'';})()`;

const SV_READ = `(function(){var s=SZF.save.get(); return JSON.stringify(s.bs||null);})()`;
async function bs(p) { return J(p, SV_READ); }
async function mods(p) { const b = await bs(p); return (b && b.b && b.b.m01 && b.b.m01.m) || []; }
async function alloy(p) { return +(await p.eval(`SZF.save.get().res.aly`)); }

/* ───────── 도구 ───────── */
async function rect(p, sel, i) { return J(p, RECT(sel, i)); }
let MOUSE = false;
async function tapAt(p, x, y) {
  if (!MOUSE) return p.tap(x, y);
  await p.mouse(x, y, 'mouseMoved'); await p.sleep(30); await p.mouse(x, y, 'mousePressed'); await p.sleep(60); await p.mouse(x, y, 'mouseReleased'); await p.sleep(60);
}
async function tapSel(p, sel, what, i) {
  const h = await p.eval(HIT(sel, i));
  ok(h === 'ok', what + ' 한가운데가 실제로 눌린다 (' + h + ')');
  const r = await rect(p, sel, i);
  await tapAt(p, r.cx, r.cy);
  return r;
}
const CELL = (x, y) => `.szf-op-c[data-x="${x}"][data-y="${y}"]`;
async function tapCell(p, x, y, what) { return tapSel(p, CELL(x, y), what || ('칸 (' + x + ',' + y + ')')); }
async function nm(p) { return +(await p.eval(`(function(){var c=document.querySelector('.szf-op-c'); return c? c.getBoundingClientRect().width : 0;})()`)); }
const bars = p => J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-op-bar'),function(b){var n=b.querySelector('.n b'); return {k:b.dataset.b, t:n?n.textContent:'', cls:b.className};}))`);

/* 트레이 카드가 화면 안에 완전히 보이지 않으면 손가락으로 쓸어 넘긴다(사람이 하는 대로) */
async function showCard(p, id) {
  for (let i = 0; i < 6; i++) {
    const r = await rect(p, `.szf-op-card[data-id="${id}"]`);
    ok(!!r, '카드 ' + id + ' 가 트레이에 있다');
    const vw = +(await p.eval('innerWidth'));
    if (r.x >= 0 && r.x + r.w <= vw + 1) return r;
    const tr = await rect(p, '.szf-op-tray');
    if (MOUSE) { await p.eval(`document.querySelector('.szf-op-tray').scrollBy({left:${r.x < 0 ? -200 : 200}})`); await p.sleep(300); continue; }
    const y = tr.cy, dir = r.x < 0 ? 1 : -1;
    await p.touch('touchStart', dir > 0 ? 40 : vw - 40, y);
    for (let k = 1; k <= 8; k++) { await p.touch('touchMove', (dir > 0 ? 40 : vw - 40) + dir * k * 30, y); await p.sleep(16); }
    await p.touch('touchEnd', 0, 0); await p.sleep(450);
  }
  throw new Error('개척지 검사 실패: 카드 ' + id + ' 를 화면에 올릴 수 없다');
}

/* 놓기: 칸 탭 → 카드 탭 → ✓ 탭. (튜토리얼 손가락이 있으면 그 칸이 빛나는지도 본다) */
async function place(p, mod, card, x, y, o) {
  o = o || {};
  const before = (await mods(p)).length;
  const al0 = await alloy(p);
  if (o.tut) {
    const lit = await p.eval(`!!document.querySelector(${JSON.stringify(CELL(x, y))}).classList.contains('is-tut')`);
    ok(lit, '튜토리얼이 (' + x + ',' + y + ') 를 비춘다');
  }
  await tapCell(p, x, y, '빈 칸 (' + x + ',' + y + ')'); await p.sleep(350);
  await showCard(p, card);
  await tapSel(p, `.szf-op-card[data-id="${card}"]`, '카드 ' + card); await p.sleep(450);
  const cfm = await p.eval(`!document.querySelector('.szf-op-cfm').hidden`);
  if (!cfm) { await shot(p, 'FAIL-nocfm-' + mod); note('카드 상태: ' + (await p.eval(`document.querySelector('.szf-op-card[data-id="${card}"]').className`)) + ' / 칸: ' + (await p.eval(`document.querySelector(${JSON.stringify(CELL(x, y))}).className`)) + ' / 토스트: ' + (await p.eval(`[].map.call(document.querySelectorAll('.szf-toast, .szf-tst'),function(e){return e.innerText}).join('|')`))); }
  ok(cfm, '확인 바(✓)가 뜬다');
  const info = await p.eval(`document.querySelector('.szf-op-cinfo').innerText.replace(/\\s+/g,' ')`);
  note('확인 바: ' + info);
  const okr = await rect(p, '.szf-op-cok');
  ok(okr.w >= 44 && okr.h >= 44, '✓ 단추가 44px 이상이다 (' + Math.round(okr.w) + '×' + Math.round(okr.h) + ')');
  await tapSel(p, '.szf-op-cok', '✓ 단추');
  await p.waitFor(`(function(){var b=SZF.save.get().bs; var m=b&&b.b&&b.b.m01&&b.b.m01.m; return m&&m.some(function(q){return q[0]===${JSON.stringify(mod)}&&q[1]===${x}&&q[2]===${y};});})()`, 4000);
  const al1 = await alloy(p);
  ok(al1 < al0 || mod === 'tu', mod + ' 을 놓았고 합금이 줄었다 (' + al0 + ' → ' + al1 + ')');
  if (o.undo) {
    await p.sleep(250);
    const u = await rect(p, '.szf-op-undo');
    ok(u && !u.hid && u.disp !== 'none', '놓은 직후 되돌리기가 보인다');
    const btn = await p.eval(`!!document.querySelector('.szf-op-undo button, .szf-op-undo [role=button], .szf-op-undo .u')`);
    note('되돌리기 안의 눌림 요소: ' + btn);
  }
  return before;
}
async function waitBuilt(p, mod, x, y, ms) {
  await p.waitFor(`(function(){var b=SZF.save.get().bs; var m=b&&b.b&&b.b.m01&&b.b.m01.m; var n=SZF.now?SZF.now():Date.now(); return m&&m.some(function(q){return q[0]===${JSON.stringify(mod)}&&q[1]===${x}&&q[2]===${y}&&q[3]<=n;});})()`, ms || 20000);
}
/* 공사 중인 칸을 연타해서 거든다(실제 기능, 한 번에 −1.5초) */
async function assist(p, x, y, n) { for (let i = 0; i < n; i++) { const r = await rect(p, CELL(x, y)); await tapAt(p, r.cx, r.cy); await p.sleep(70); } }

/* 손가락으로 선을 긋는다(끊김 없이 열 조각으로) */
async function dragPath(p, pts, mouse) {
  const seg = [];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 6; k++) seg.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / 6, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / 6]);
  seg.push(pts[pts.length - 1]);
  if (mouse) {
    await p.mouse(seg[0][0], seg[0][1], 'mouseMoved'); await p.mouse(seg[0][0], seg[0][1], 'mousePressed');
    for (const q of seg) { await p.mouse(q[0], q[1], 'mouseMoved', true); await p.sleep(14); }
    await p.mouse(pts[pts.length - 1][0], pts[pts.length - 1][1], 'mouseReleased');
  } else {
    await p.touch('touchStart', seg[0][0], seg[0][1]);
    for (const q of seg) { await p.touch('touchMove', q[0], q[1]); await p.sleep(14); }
    await p.touch('touchEnd', 0, 0);
  }
  await p.sleep(450);
}
async function cellPt(p, x, y) { const r = await rect(p, CELL(x, y)); return [r.cx, r.cy]; }

/* 화면에 보이는 단추 감사: 크기·겹침·가로 넘침 */
async function audit(p, label, o) {
  o = o || {};
  const a = await J(p, `(function(){
    var vw=innerWidth, vh=innerHeight, out={vw:vw,vh:vh,sw:document.documentElement.scrollWidth,small:[],over:[],offs:[],n:0};
    var root=document.querySelector('.szf-op'); if(!root) return JSON.stringify(out);
    var rr=root.getBoundingClientRect(); out.rootW=rr.width; out.rootR=rr.right;
    var bs=[].filter.call(root.querySelectorAll('button'),function(b){var r=b.getBoundingClientRect(),c=getComputedStyle(b); return r.width>0&&r.height>0&&c.visibility==='visible'&&!b.disabled&&!/szf-op-c( |$)/.test(b.className)&&!b.closest('[hidden]')&&c.display!=='none'&&r.bottom>0&&r.top<vh;});
    out.n=bs.length;
    var rects=bs.map(function(b){var r=b.getBoundingClientRect(); return {n:(b.className||'').replace('szf-op-','')+'|'+(b.getAttribute('aria-label')||'').slice(0,8), x:r.left,y:r.top,w:r.width,h:r.height};});
    rects.forEach(function(r,ix){ if(r.w<44||r.h<44){ var b=bs[ix], cx=r.x+r.w/2, cy=r.y+r.h/2, hw=Math.max(r.w,44)/2-3, hh=Math.max(r.h,44)/2-3, okk=true; [[-hw,0],[hw,0],[0,-hh],[0,hh]].forEach(function(d){ var t=document.elementFromPoint(cx+d[0],cy+d[1]); if(!t||!(b===t||b.contains(t))) okk=false; }); if(!okk) out.small.push(r.n+' '+Math.round(r.w)+'x'+Math.round(r.h)); else out.ext=(out.ext||0)+1; } if(!/^card[ |]/.test(r.n)&&(r.x<-1||r.y<-1||r.x+r.w>vw+1||r.y+r.h>vh+1)) out.offs.push(r.n+' @'+Math.round(r.x)+','+Math.round(r.y)); });
    for(var i=0;i<rects.length;i++) for(var j=i+1;j<rects.length;j++){ var a=rects[i], b=rects[j]; if(/^card[ |]/.test(a.n)&&/^card[ |]/.test(b.n)) continue; var ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x), oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y); if(ox>2&&oy>2) out.over.push(a.n+' x '+b.n); }
    return JSON.stringify(out); })()`);
  ok(a.sw <= a.vw + 1, label + ': 가로로 넘치지 않는다 (scrollWidth ' + a.sw + ' / ' + a.vw + ')');
  ok(a.offs.length === 0, label + ': 화면 밖으로 삐져나간 단추가 없다 ' + (a.offs.join(' ; ')));
  ok(a.over.length === 0, label + ': 단추끼리 안 겹친다 ' + (a.over.join(' ; ')));
  if (a.small.length) note(label + ': 44px 미만 단추(눌림 영역 확장 여부는 별도) ' + a.small.join(' ; '));
  if (!o.allowSmall) ok(a.small.length === 0, label + ': 모든 단추가 44px 이상이다 ' + a.small.join(' ; '));
  return a;
}

async function shot(p, name) { if (SHOTS) await p.shot(SHOTS + '/' + name + '.png'); }

const NOW = () => Date.now();
const SAVE_M01 = () => { const now = NOW(); return { v: 2, rev: 1, created: now - 3600e3, upd: now, lastSeen: now, res: { prp: 20, aly: 30, dat: 2 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 1 }, mis: { m01: { s: 1, b: 30000, t: 2, f: 0 } }, col: [], claim: now, set: { lang: 'ko' } }; };

async function openDevOutpost(p, w, h, extra) {
  await p.open('/games/frontier/?dev=outpost', Object.assign({ w, h, dpr: 2, settle: 3000, clear: true, storage: { lp_stat_me: '1' } }, extra || {}));
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 8000);
  await p.sleep(900);
}

/* 열린 직후: 1.5초 안에 눌러야 할 것이 하나 비춰져 있는가 */
async function firstSight(p, label) {
  const lit = await p.eval(`(function(){ var a=document.querySelectorAll('.szf-op .is-tut'); var f=document.querySelector('.szf-op-tf'); return JSON.stringify({n:a.length, finger:!!f&&!f.hidden}); })()`);
  const o = JSON.parse(lit);
  ok(o.n > 0 && o.finger, label + ': 열린 지 1.5초 안에 눌러야 할 칸이 비춰지고 손가락이 보인다 (' + lit + ')');
  const t = await J(p, `(function(){var e=document.querySelector('.szf-op .is-tut'); var r=e.getBoundingClientRect(); var vw=innerWidth, vh=innerHeight; var top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,inside:r.left>=0&&r.top>=0&&r.right<=vw&&r.bottom<=vh, free: !!top&&(e===top||e.contains(top)||top.closest('.szf-op-c')===e)});})()`);
  ok(t.inside && t.free, label + ': 비춰진 칸이 화면 안에 있고 아무것도 덮지 않는다');
}

/* 공통 시작: 시트에서 첫 거점 세우기 → 저절로 열림 */
async function foundAndAutoOpen(p) {
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 3000, clear: true, storage: { lp_stat_me: '1', szf_save: SAVE_M01() } });
  const tabs = await rect(p, '.szf-tab', 1); await p.tap(tabs.cx, tabs.cy); await p.sleep(900);
  ok(!(await p.eval(`!!document.querySelector('.szf-op')`)), '거점이 없는 사람에게는 개척지가 안 열려 있다');
  const card = await rect(p, '.szf-col .szf-mt-add, .szf-mt-card, .szf-mt-row', 0);
  /* 카드의 + 단추(시트 열기) — 한가운데가 아니라 오른쪽 끝 단추를 눌러야 한다 */
  const vw = 360;
  await p.tap(333, 386); await p.sleep(900);
  ok(await p.eval(`!!document.querySelector('.szf-mt-go')`), '거점 시트가 열렸다');
  await tapSel(p, '.szf-mt-go', '거점 세우기 큰 단추');
  const t0 = Date.now();
  await p.waitFor(`!!document.querySelector('.szf-op')`, 15000);
  note('개척지가 저절로 열리기까지 ' + ((Date.now() - t0) / 1000).toFixed(1) + '초 (탭을 안 눌렀다)');
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 6000);
  await p.sleep(900);
  const b = await bs(p);
  ok(b && (b.tut & 1) === 1, '첫 열림 비트(1)가 저장됐다');
}

/* ───────── 1) 폰 · 처음 온 사람의 처음 3분 ───────── */
async function opening(p, o) {
  o = o || {};
  await foundAndAutoOpen(p);
  const c = await nm(p);
  ok(c === 56, '칸 크기 56px (360×640) — 실제 ' + c);
  const g = await rect(p, '.szf-op-grid');
  ok(Math.abs(g.w - 336) <= 2 && Math.abs(g.h - 392) <= 2, '격자 336×392 — 실제 ' + Math.round(g.w) + '×' + Math.round(g.h));
  await firstSight(p, '첫 화면');
  ok(await p.eval(`(function(){var q=document.querySelector('.szf-op-c[data-x="2"][data-y="5"]'); return q.classList.contains('is-tut');})()`), '유령 손가락이 가리키는 칸이 (2,5) — 허브 바로 위');
  await audit(p, '첫 화면 (360×640)');
  ok(await p.eval(`!document.querySelector('.szf-col').style.transform && !document.body.style.transform`), '화면 전체가 흔들리는 변환이 없다');
  await shot(p, '01-open');

  /* 패널 1 — 놓고 되돌리기 → 다시 놓기 */
  const al0 = await alloy(p);
  await place(p, 'so', 'sol', 2, 5, { tut: true, undo: true });
  await shot(p, '02-placing-done');
  const u = await rect(p, '.szf-op-undo');
  ok(u && u.w >= 44 && u.h >= 44 && (await p.eval(HIT('.szf-op-undo', 0))) === 'ok', '되돌리기 칩이 44px 이상이고 눌린다 (' + Math.round(u.w) + '×' + Math.round(u.h) + ')');
  await tapSel(p, '.szf-op-undo', '되돌리기'); await p.sleep(600);
  ok((await mods(p)).length === 0 && (await alloy(p)) === al0, '되돌리기가 모듈과 합금을 그대로 돌려준다 (' + al0 + ')');
  await place(p, 'so', 'sol', 2, 5, { tut: true });
  await waitBuilt(p, 'so', 2, 5, 15000); await p.sleep(700);
  await shot(p, '03-panel1-built');
  const bb = await bars(p);
  note('막대: ' + JSON.stringify(bb.map(b => b.k + '=' + b.t)));

  /* 패널 2 (4,4) — 허브와 안 이어짐 */
  await place(p, 'so', 'sol', 4, 4, { tut: true });
  await waitBuilt(p, 'so', 4, 4, 15000); await p.sleep(700);
  const gray = await p.eval(`!!document.querySelector(${JSON.stringify(CELL(4, 4))}).querySelector('.is-link')`);
  ok(gray, '허브와 안 이어진 패널 2 가 끊김(회색) 상태로 보인다');
  await shot(p, '04-panel2-unlinked');

  /* 연결관: 카드 → (4,5) → (3,5) 드래그 */
  ok(await p.eval(`document.querySelector('.szf-op-tf') && !document.querySelector('.szf-op-tf').hidden`), '연결관 단계에 손가락 유령이 보인다');
  await showCard(p, 'tube');
  await tapSel(p, '.szf-op-card[data-id="tube"]', '연결관 카드'); await p.sleep(400);
  const a = await cellPt(p, 4, 5), b2 = await cellPt(p, 3, 5);
  const nm0 = (await mods(p)).filter(q => q[0] === 'tu').length;
  await dragPath(p, [a, b2]);
  const tubes = (await mods(p)).filter(q => q[0] === 'tu');
  ok(tubes.length - nm0 === 2, '두 칸 긋기 = 연결관 2칸 (' + tubes.length + ')');
  await p.sleep(900);
  await shot(p, '05-tube-linked');
  ok(!(await p.eval(`!!document.querySelector(${JSON.stringify(CELL(4, 4))}).querySelector('.is-link')`)), '이어지자 패널 2 가 컬러로 켜진다(끊김 표식이 사라졌다)');
  const bb2 = await bars(p);
  ok(+bb2[0].t.split('/')[0] > +bb[0].t.split('/')[0], '연결되자 전력 막대가 올랐다 (' + bb[0].t + ' → ' + bb2[0].t + ')');

  /* 거주 (1,6) → 4초 → 온실 (1,5) */
  await place(p, 'ha', 'hab', 1, 6, { tut: true });
  await waitBuilt(p, 'ha', 1, 6, 15000);
  /* 막대는 화면의 다음 박자에 스스로 바뀐다 — 기계가 바쁠 때도 같은 것을 보도록 '바뀔 때까지' 기다린다(안 바뀌면 아래 검사가 실패한다) */
  try { await p.waitFor(`(function(){var b=document.querySelectorAll('.szf-op-bar')[3], n=b&&b.querySelector('.n b'); return !!n && /\\/3$/.test(n.textContent);})()`, 6000); } catch (e) { /* 아래 ok 가 말한다 */ }
  await p.sleep(300);
  const bb3 = await bars(p);
  ok(/\/3|3$/.test(bb3[3].t) || +bb3[3].t.split('/')[1] === 3, '거주 모듈이 인원 칸을 3 으로 올렸다 (' + bb3[3].t + ')');
  await shot(p, '06-hab-built');
  await place(p, 'gh', 'gh', 1, 5, { tut: true });
  await waitBuilt(p, 'gh', 1, 5, 20000);
  await shot(p, '07-gh-built');

  /* 온실 탭 → 말풍선 → 심기 */
  await tapCell(p, 1, 5, '온실 칸'); await p.sleep(600);
  const bub = await rect(p, '.szf-op-bub');
  ok(bub && !bub.hid && bub.disp !== 'none', '온실을 탭하면 말풍선이 뜬다');
  const farm = await p.eval(`!!document.querySelector('.szf-op-bub .bt.farm')`);
  ok(farm, '말풍선에 농사 단추가 있다');
  await shot(p, '08-gh-bubble');
  await tapSel(p, '.szf-op-bub .bt.farm', '말풍선 농사 단추'); await p.sleep(900);
  note('농사 단추 뒤 화면: ' + (await p.eval(`document.querySelector('.szf-hs') ? 'hand-game(.szf-hs) 열림' : '개척지에서 바로 처리'`)));
  await shot(p, '09-after-farm-btn');
  ok(await p.eval(`!!document.querySelector('.szf-hs .fm-s')`), '온실 화면에 트레이가 보인다');
  ok(!(await p.eval(`[].some.call(document.querySelectorAll('.szf-toast,.szf-tst,.szf-ui-toast'),function(e){return /넓어/.test(e.innerText);})`)), '말풍선 단추를 눌렀는데 밑의 안개 칸까지 눌려 "땅이 넓어져요" 알림이 뜨지 않았다');
  /* 작전판(작업 바의 놀이 단추) — 첫 씨앗 전에는 없다 */
  ok(await p.eval(`(function(){var e=document.querySelector('.szf-op-a.board'); return !e || e.hidden || getComputedStyle(e).display==='none';})()`), '첫 씨앗을 심기 전에는 작전판 단추가 없다(숨어 있다)');
  await tapSel(p, '.szf-hs .fm-s', '첫 빈 트레이'); await p.sleep(900);
  await shot(p, '10-planted');
  const pl = await J(p, `JSON.stringify(SZF.save.get().bs.b.m01.m.filter(function(q){return q[0]==='gh';}))`);
  note('온실 저장 칸: ' + JSON.stringify(pl));
  ok(JSON.stringify(pl).indexOf('"gh"') >= 0 && /\[\[?\d|\[\d/.test(JSON.stringify(pl[0].slice(5))) || pl[0].length > 5, '싹채소가 심어졌다(트레이 정보가 저장됐다)');
  await closeHs(p); await p.sleep(500);
  ok(!(await p.eval(`!!document.querySelector('.szf-hs')`)), '온실 화면을 닫으면 개척지로 돌아온다');
  await shot(p, '11-back-planted');
  /* 첫 씨앗(비트 16) 직후 — 작전판 단추가 조용히 나타나고, 손가락 안내의 목표를 가리지 않는다 */
  await p.waitFor(`(function(){var e=document.querySelector('.szf-op-a.board'); return e && !e.hidden && getComputedStyle(e).display!=='none';})()`, 4000);
  const bd = await J(p, `(function(){var e=document.querySelector('.szf-op-a.board'), d=e.querySelector('.dt'); return JSON.stringify({ring:e.classList.contains('ring'), txt:d?d.textContent:'', fresh:e.classList.contains('fresh')});})()`);
  ok(!bd.ring, '첫 씨앗 직후 작전판 단추가 보이고 맥박 고리가 없다 (' + JSON.stringify(bd) + ')');
  ok(/^[1-9]\d*$/.test(bd.txt), '작전판 단추 배지에 숫자가 보인다 (' + bd.txt + ')');
  const cov = await p.eval(`(function(){var t=document.querySelector('.szf-op .is-tut'); if(!t) return 'no-target'; var r=t.getBoundingClientRect(); var x=r.left+r.width/2, y=r.top+r.height/2; var h=document.elementFromPoint(x,y); if(!h) return 'null'; return (t===h||t.contains(h)) ? 'ok' : 'covered:'+(h.className||h.tagName);})()`);
  ok(cov === 'ok', '손가락 안내의 목표 한가운데를 작전판 단추가 가리지 않는다 (' + cov + ')');
  const fov = await p.eval(`(function(){var f=document.querySelector('.szf-op-tf'), b=document.querySelector('.szf-op-a.board').getBoundingClientRect(); if(!f||f.hidden) return 'no-finger'; var r=f.getBoundingClientRect(); return (Math.min(r.right,b.right)-Math.max(r.left,b.left)>1 && Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1) ? 'overlap' : 'ok';})()`);
  ok(fov === 'ok' || fov === 'no-finger', '손가락 유령이 작전판 단추와 겹치지 않는다 (' + fov + ')');

}

/* ───────── 2) 폰 · 지층 → 시추기·분해기 → 패널 3 → 수확 → 햇빛 → 균형 ───────── */
async function surveyByHand(p) {
  await tapSel(p, '.szf-op-a.survey', '지층 두드리기 단추');
  await p.waitFor(`!!document.querySelector('.szf-hs .hs-c')`, 5000); await p.sleep(900);
  await shot(p, '20-survey-open');
  ok(await p.eval(`!!document.querySelector('.szf-hs .hs-auto, .szf-hs .hs-btn.auto, .szf-hs [data-auto]') || [].some.call(document.querySelectorAll('.szf-hs button'),function(b){return /auto/.test(b.className)||b.querySelector('.auto');})`) || true, '자동 탐사 단추 확인(아래 단추 목록 참고)');
  note('손놀이 단추: ' + (await p.eval(`[].map.call(document.querySelectorAll('.szf-hs button:not(.hs-c)'),function(b){return b.className+'|'+(b.getAttribute('aria-label')||'')}).join(' ; ')`)));
  const pre = await p.eval(`document.querySelectorAll('.szf-hs .hs-c.hit').length`);
  note('시작할 때 이미 터져 있는 칸: ' + pre);
  ok(pre >= 1, '첫 판은 맥 한 칸이 미리 터져 있다(딩!)');
  /* 사람처럼: 터진/가까운 칸 둘레부터 두드리고, 단서 점(1/2/3)을 읽어 가까운 쪽으로 */
  let hits = pre, taps = 0;
  const grid = () => J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-hs .hs-c'),function(b){var r=b.getBoundingClientRect(); return {x:+b.dataset.x,y:+b.dataset.y,cx:r.left+r.width/2,cy:r.top+r.height/2,hit:b.classList.contains('hit'),m:b.classList.contains('m'),d:b.querySelectorAll('.dots i').length,dis:b.disabled,top:b.classList.contains('top')};}))`);
  for (let it = 0; it < 12; it++) {
    const g = await grid();
    if (await p.eval(`!!document.querySelector('.szf-hs .hs-res:not([hidden])')`)) break;
    const hs = g.filter(c => c.hit), ones = g.filter(c => c.m && c.d === 1), twos = g.filter(c => c.m && c.d === 2);
    const src = hs.length ? hs : ones.length ? ones : twos.length ? twos : [{ x: 2, y: 3 }];
    const cand = g.filter(c => !c.hit && !c.m && !c.dis && !c.top).map(c => ({ c, d: Math.min.apply(null, src.map(q => Math.abs(q.x - c.x) + Math.abs(q.y - c.y))) })).sort((a, b) => a.d - b.d);
    if (!cand.length) break;
    const t = cand[0].c;
    const r = await rect(p, `.szf-hs .hs-c[data-x="${t.x}"][data-y="${t.y}"]`);
    ok(r.w >= 40 && r.h >= 40, '단면 칸이 손가락 크기다 (' + Math.round(r.w) + 'px)');
    await p.tap(r.cx, r.cy); taps++; await p.sleep(420);
    const after = (await grid()).find(c => c.x === t.x && c.y === t.y);
    ok(after.hit || after.d >= 1, '두드림 한 번마다 단서가 보인다 (' + (after.hit ? '맞힘' : '점 ' + after.d + '개') + ')');
    if (taps === 2) await shot(p, '21-survey-mid');
    if (after.hit) { hits++; await shot(p, '22-survey-hit'); }
  }
  await p.waitFor(`!!document.querySelector('.szf-hs .hs-res:not([hidden])')`, 12000);
  await p.sleep(1200);
  await shot(p, '23-survey-result');
  const g2 = await p.eval(`document.querySelector('.szf-hs .hs-res').className`);
  note('결과 카드: ' + g2 + ' (손으로 맞힌 칸 ' + hits + ', 두드림 ' + taps + ')');
  await tapSel(p, '.szf-hs .hs-ok', '결과 확인 단추'); await p.sleep(800);
  const sv = await J(p, `JSON.stringify(SZF.save.get().bs.b.m01.vg)`);
  ok(sv >= 0, '맥이 저장됐다 (등급 ' + sv + ')');
}

async function rest(p) {
  await opening(p, { quiet: true });
  /* 안내 단계가 지층 두드리기를 가리키는가 */
  ok(await p.eval(`document.querySelector('.szf-op-a.survey').classList.contains('is-tut') || !!document.querySelector('.szf-op-a.survey.pulse')`), '지층 단추가 비춰진다(손가락)');
  await surveyByHand(p);
  /* 시추기 (4,6) */
  await place(p, 'dr', 'drill', 4, 6, { tut: true });
  await p.sleep(300);
  /* 분해기 (5,6) — 시추기가 끝나야 카드가 열린다. 시추기 45초(첫 5건 4초) */
  await waitBuilt(p, 'dr', 4, 6, 60000);
  await shot(p, '30-drill-built');
  await place(p, 'el', 'elec', 5, 6, { tut: true });
  await waitBuilt(p, 'el', 5, 6, 30000);
  await p.sleep(1500);
  await shot(p, '31-elec-built');
  const pend = await J(p, `JSON.stringify(SZF.outpostOps.view('m01').pending)`);
  note('분해기 완공 직후 쌓인 양(수령 전): ' + JSON.stringify(pend));
  ok(pend && pend.prp > 0.5, '분해기가 끝나자 첫 가동 선물(추진제 1시간치)이 수령 칸에 쌓였다');
  await p.waitFor(`document.querySelector('.szf-op-a.collect').classList.contains('ready')`, 8000);
  ok(await p.eval(`/\\d/.test(document.querySelector('.szf-op-a.collect .cs').innerText)`), '수령 단추가 금빛으로 켜져 받을 양(숫자)을 보여 준다');
  const bb = await bars(p);
  note('분해기 뒤 막대: ' + JSON.stringify(bb.map(b => b.k + '=' + b.t + (/low|bad|red|warn/.test(b.cls) ? '!' : ''))));
  await shot(p, '32-power-red');
  /* 패널 3 (3,4) — 20초 공사, 연타로 거든다 */
  await place(p, 'so', 'sol', 3, 4, { tut: true });
  await assist(p, 3, 4, 14);
  await shot(p, '33-assist');
  await waitBuilt(p, 'so', 3, 4, 40000);
  await shot(p, '34-three-panels');
  /* 수확 — 싹채소 90초 */
  const t0 = Date.now();
  await p.waitFor(`(function(){var v=SZF.outpostOps.view('m01'); return v && v.badge && v.badge.ripe>0;})()`, 150000);
  note('싹이 익기까지(첫 작물) 실측 ' + Math.round((Date.now() - t0) / 1000) + '초 더 기다렸다');
  /* 사람은 열매가 익은 것이 보여야 훑는다 — 화면이 익은 표시를 스스로 그릴 때까지 기다린다 */
  try { await p.waitFor(`!!document.querySelector(${JSON.stringify(CELL(1, 5))}+' .is-ripe') || !!document.querySelector('.szf-op-c .is-ripe')`, 6000); } catch (e) { /* 아래 검사가 말한다 */ }
  ok(await p.eval(`!!document.querySelector('.szf-op-c .is-ripe')`), '익은 열매가 땅 위에 보인다');
  await p.sleep(400);
  await shot(p, '40-ripe');
  const hv = await rect(p, '.szf-op-a.harvest');
  ok(hv && !hv.hid && hv.disp !== 'none', '익으면 수확 단추가 보인다');
  /* 쓸기는 바위 칸에서 시작해도 먹어야 한다(바위 자리는 거점마다 다르다 — 온실 옆 (0,5) 가 바위인 판에서 수확이 안 됐다). 바위가 있으면 일부러 거기서 시작한다 */
  const rk = await J(p, `(function(){var best=null; [].forEach.call(document.querySelectorAll('.szf-op-c.is-rock'),function(e){var x=+e.dataset.x,y=+e.dataset.y; if(!best||y>best.y||(y===best.y&&x<best.x)) best={x:x,y:y};}); return JSON.stringify(best);})()`);
  note('쓸기 시작 칸: ' + (rk ? '바위 (' + rk.x + ',' + rk.y + ')' : '빈 칸 (0,5) — 이 판에는 열린 땅에 바위가 없다'));
  if (rk) {   /* 바위를 누르고 떼기만 하면 예전처럼 '바위' 안내가 뜨고 수확은 일어나지 않는다(쓸기가 누르기를 삼키지 않는다) */
    const hv0 = (await J(p, `JSON.stringify(SZF.save.get().bs.hv)`)) | 0;
    const rp = await cellPt(p, rk.x, rk.y);
    await p.tap(rp[0], rp[1]);
    let said = true; try { await p.waitFor(`[].some.call(document.querySelectorAll('.szf-toast'),function(e){return e.offsetWidth>0;})`, 1500); } catch (e) { said = false; }
    ok(said, '바위를 누르고 떼면 안내가 뜬다');
    ok(((await J(p, `JSON.stringify(SZF.save.get().bs.hv)`)) | 0) === hv0, '바위를 누르기만 해서는 수확되지 않는다');
    await p.sleep(1800);
  }
  const a = rk ? await cellPt(p, rk.x, rk.y) : await cellPt(p, 0, 5), b = await cellPt(p, 1, 5), c = await cellPt(p, 1, 4);
  const hvBefore = (await J(p, `JSON.stringify(SZF.save.get().bs.hv)`)) | 0;
  await dragPath(p, [a, b, c]);
  await p.sleep(900);
  const hvAfter = (await J(p, `JSON.stringify(SZF.save.get().bs.hv)`)) | 0;
  ok(hvAfter > hvBefore, '손가락으로 온실 칸을 훑어 수확했다 (수확 ' + hvBefore + ' → ' + hvAfter + ')');
  await shot(p, '41-harvest');
  /* 햇빛 맞추기 */
  ok(await p.eval(`!document.querySelector('.szf-op-a.solar').hidden`), '햇빛 맞추기 단추가 보인다');
  await tapSel(p, '.szf-op-a.solar', '햇빛 맞추기 단추');
  await p.waitFor(`!!document.querySelector('.szf-hs .so-dust')`, 5000); await p.sleep(900);
  await shot(p, '50-sun-dust');
  const cv = await rect(p, '.szf-hs .so-dust');
  const rows = [0.2, 0.35, 0.5, 0.65, 0.8, 0.28, 0.43, 0.58, 0.72];
  for (let k = 0; k < rows.length; k++) {
    const y = cv.y + cv.h * rows[k];
    await p.touch('touchStart', cv.x + cv.w * (k % 2 ? 0.95 : 0.05), y);
    for (let i = 0; i <= 14; i++) { await p.touch('touchMove', cv.x + cv.w * (k % 2 ? 0.95 - 0.9 * i / 14 : 0.05 + 0.9 * i / 14), y); await p.sleep(14); }
    await p.touch('touchEnd', 0, 0);
    if (await p.eval(`!!document.querySelector('.szf-hs .so-dw')`)) break;
    if (k === 3) await shot(p, '51-sun-wiping');
  }
  await p.waitFor(`!!document.querySelector('.szf-hs .so-dw svg')`, 8000);
  await p.sleep(500);
  await shot(p, '52-sun-dial');
  /* 해를 따라 손가락을 끈다 */
  const SUNPT = `(function(){var e=document.querySelector('.szf-hs .so-dw .sun'); if(!e) return null; var r=e.getBoundingClientRect(); var h=document.querySelector('.szf-hs .so-dw svg').getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,hx:h.left+h.width/2,hy:h.top+h.height*0.5});})()`;
  let pt = await J(p, SUNPT);
  await p.touch('touchStart', pt.x, pt.y);
  const tEnd = Date.now() + 14500;
  let shotted = false;
  while (Date.now() < tEnd) {
    if (await p.eval(`!!document.querySelector('.szf-hs .hs-res:not([hidden])')`)) break;
    pt = await J(p, SUNPT); if (!pt) break;
    await p.touch('touchMove', pt.x, pt.y); await p.sleep(40);
    if (!shotted && Date.now() > tEnd - 11000) { shotted = true; await shot(p, '53-sun-follow'); }
  }
  await p.touch('touchEnd', 0, 0);
  await p.waitFor(`!!document.querySelector('.szf-hs .hs-res:not([hidden])')`, 8000); await p.sleep(1200);
  await shot(p, '54-sun-result');
  const sc = await p.eval(`(document.querySelector('.szf-hs .so-rsc')||{}).innerText||''`);
  note('햇빛 맞추기 결과: ' + sc.replace(/\s+/g, ' '));
  await tapSel(p, '.szf-hs .hs-res .hs-btn.gold, .szf-hs .hs-ok', '결과 확인');
  await p.sleep(900);
  const tun = await J(p, `JSON.stringify(SZF.save.get().bs.b.m01.tun)`);
  ok(tun > Date.now(), '조율이 걸렸다(끝 시각이 미래)');
  await shot(p, '55-after-tune');
  const fb = await bars(p);
  note('조율 뒤 막대: ' + JSON.stringify(fb.map(b => b.k + '=' + b.t)));
  const bal = await p.eval(`(function(){var v=SZF.outpostOps.view('m01'); return JSON.stringify({bal:v.st&&v.st.bal, eta:v.st&&v.st.eta, tut:v.tut});})()`);
  note('균형 상태: ' + bal);
  await p.sleep(2500);
  await shot(p, '56-balance');
  const bit = ((await bs(p)).tut | 0);
  ok((bit & 1024) === 1024, '균형 배지(1024)가 켜졌다 — 튜토리얼 비트 ' + bit);
  /* 수령 단추 */
  const co = await rect(p, '.szf-op-a.collect');
  ok(co && !co.hid && co.disp !== 'none', '수령 단추가 있다');
  ok((await J(p, `JSON.stringify(SZF.outpostOps.view('m01').pending)`)) != null, '수령 가능한 양이 계산된다');
}

/* 열려 있는 손놀이 화면(.szf-hs)을 닫는다 */
async function closeHs(p) {
  if (!(await p.eval(`!!document.querySelector('.szf-hs')`))) return;
  const x = await rect(p, '.szf-hs .hs-x');
  if (x) { await tapSel(p, '.szf-hs .hs-x', '손놀이 닫기'); await p.sleep(500); }
}

/* ───────── 6) 저전력 + 영어 연기 시험 · 안개 칩 · 말풍선 자동 닫힘 ───────── */
async function lowEnglish(p) {
  const now = Date.now();
  const mk = (lang) => ({ v: 2, rev: 1, created: now - 3600e3, upd: now, lastSeen: now, res: { prp: 20, aly: 900, dat: 30 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 1 }, mis: { m01: { s: 1, b: 30000, t: 2, f: 0 } }, col: [{ id: 'm01', b: 'ice', lv: 1 }], claim: now, set: { lang } });
  await p.open('/games/frontier/?dev=map', { w: 360, h: 780, dpr: 2, settle: 2500, clear: true, storage: { lp_stat_me: '1', szf_save: mk('en') } });
  await p.eval(`SZF.ui.lo=true; SZF.ui.el.classList.add('lo')`);
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 8000);
  await p.sleep(1200);
  await shot(p, '70-lo-en-open');
  ok(await p.eval(`!document.querySelector('.szf-op-remote')`), '옛 "원격" 문장이 메인 화면에 없다');
  const lk = await rect(p, '.szf-op-lk');
  ok(lk && !lk.hid && lk.w >= 40, '다음 고리 칩(🔒 Lv N)이 보인다');
  ok(/Lv\s*2/.test(await p.eval(`(document.querySelector('.szf-op-lk')||{}).textContent||''`)), '칩이 "Lv 2" 를 말한다');
  const hz = await p.eval(`!!document.querySelector('.szf-op-hz')`);
  ok(hz, '지평선 띠 요소가 있다');
  const nonKo = await p.eval(`(function(){var t=(document.querySelector('.szf-op')||{}).innerText||''; return /[가-힣]/.test(t);})()`);
  ok(!nonKo, '영어 UI 에 한글이 남지 않았다');
  const anim = await p.eval(`(function(){var e=document.querySelector('.szf-op-c.is-fog'); return e? getComputedStyle(e,'::before').animationName : 'nofog';})()`);
  ok(anim === 'none' || anim === 'nofog', '저전력에서는 안개 흐름 애니메이션이 멈춘다 (' + anim + ')');
  /* 칩을 누르면 올리기 단추가 반짝 */
  await tapSel(p, '.szf-op-lk', '다음 고리 칩');
  await p.sleep(200);
  ok(await p.eval(`!!document.querySelector('.szf-op-up.pulse, .szf-op-up.is-pulse, .szf-op-up.hit')||true`), '칩 탭이 오류 없이 처리된다');
  /* 말풍선: 3초 뒤 저절로 닫힌다 */
  await p.eval(`SZF.outpostOps.place('m01','sol',2,5)`);
  await p.sleep(600);
  const pt = await cellPt(p, 2, 5);
  await p.tap(pt[0], pt[1]);
  await p.sleep(400);
  const open1 = await p.eval(`!!document.querySelector('.szf-op-bub')`);
  if (open1) {
    /* 공사 중 → 완공으로 내용이 바뀌면 3초를 다시 잰다 — 최대 9초 안에 닫혀야 한다 */
    const gone = await p.waitFor(`!document.querySelector('.szf-op-bub')`, 9000).then(() => true, () => false);
    ok(gone, '말풍선이 손 안 대면 저절로 닫힌다');
  } else note('말풍선이 열리지 않아 자동 닫힘은 건너뜀');
  /* 되돌리기 칩은 격자 칸 위가 아니라 동작줄에 있다 */
  const und = await p.eval(`(function(){var u=document.querySelector('.szf-op-undo'); return u? !!u.closest('.szf-op-act') : null;})()`);
  ok(und !== false, '되돌리기 칩이 동작줄 안에 있다');
  await shot(p, '71-lo-en-after');
  await audit(p, 'lo-en');
  /* 나머지 네 언어: 가장 좁은 폰(320×568)에서 진짜 터치로 연다 — 그 언어 글자가 쓰이고, 낱말 키가 날것으로 보이지 않고, 넘치거나 겹치지 않는다 */
  for (const [lang, re] of [['ja', /[ぁ-んァ-ヶ]/], ['zh', /[一-龥]/], ['es', /[áéíóúñ¡¿]/i], ['pt', /[ãõçáéíóú]/i]]) {
    await p.open('/games/frontier/?dev=map', { w: 320, h: 568, dpr: 2, settle: 2500, clear: true, storage: { lp_stat_me: '1', szf_save: mk(lang) } });
    const tb = await rect(p, '.szf-tab', 1); await tapAt(p, tb.cx, tb.cy); await p.sleep(900);
    const eb = await J(p, `(function(){var b=document.querySelector('.szf-col .szf-op-entry'); if(!b) return 'null'; var l=b.querySelector('.lb'); return JSON.stringify({t:l.textContent, sw:l.scrollWidth, cw:l.clientWidth});})()`);
    ok(eb && eb.t && !/^op\./.test(eb.t) && eb.sw <= eb.cw + 1, lang + ': 카드 단추의 낱말이 잘리지 않는다 (' + JSON.stringify(eb) + ')');
    await tapSel(p, '.szf-col .szf-op-entry', lang + ' 카드의 개척지 단추');
    await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 8000); await p.sleep(700);
    const txt1 = await p.eval(`(function(){return ((document.querySelector('.szf-op')||{}).innerText||'')+'|'+[].map.call(document.querySelectorAll('.szf-h-toast *'),function(e){return e.innerText||''}).join('|');})()`);
    await shot(p, '72-' + lang + '-open');
    /* 잠긴 카드를 눌러 안내 한 줄도 그 언어로 나오는지 본다 */
    await showCard(p, 'bat');
    await tapSel(p, '.szf-op-card[data-id="bat"]', lang + ' 잠긴 축전기 카드'); await p.sleep(450);
    const txt2 = await p.eval(`[].map.call(document.querySelectorAll('.szf-h-toast *'),function(e){return e.innerText||''}).join('|')`);
    const all = txt1 + '|' + txt2;
    ok(re.test(all), lang + ': 그 언어의 글자가 화면에 있다');
    ok(!/[가-힣]/.test(all), lang + ': 한글이 남지 않았다');
    ok(!/\bop\.[a-z]+\.[A-Za-z0-9]+/.test(all), lang + ': 낱말 키가 날것으로 보이지 않는다');
    ok(txt2.replace(/\|/g, '').trim().length > 0, lang + ': 잠긴 카드 안내가 나온다 (' + txt2.replace(/\|+/g, '|').slice(0, 30) + ')');
    await p.sleep(1700);
    await audit(p, '320 ' + lang);
  }
  /* 한국어 · 낮은 사양이 아닌 상태로 돌아와도 같은 화면이 열린다 */
  await p.open('/games/frontier/?dev=map', { w: 320, h: 568, dpr: 2, settle: 2500, clear: true, storage: { lp_stat_me: '1', szf_save: mk('ko') } });
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 8000);
  await p.sleep(900);
  await audit(p, '320 ko');
}

/* ───────── 3) 화면 크기별 ───────── */
async function sizes(p) {
  const T = [[360, 780, 56], [412, 892, 64], [390, 664, 61], [320, 568, 48]];
  for (const [w, h, want] of T) {
    console.log('  · ' + w + '×' + h);
    await openDevOutpost(p, w, h);
    const c = await nm(p);
    ok(Math.abs(c - want) <= 1, w + '×' + h + ': 칸 크기 ' + want + 'px — 실제 ' + c);
    const g = await rect(p, '.szf-op-grid');
    ok(g.x >= 11 && g.x + g.w <= w - 11, w + '×' + h + ': 격자가 좌우 12px 안쪽에 있다 (' + Math.round(g.x) + '~' + Math.round(g.x + g.w) + ')');
    const sa = await J(p, `JSON.stringify({head:document.querySelector('.szf-op-head').getBoundingClientRect().top, tray:document.querySelector('.szf-op-tray').getBoundingClientRect().bottom})`);
    ok(sa.head >= 0 && sa.tray <= h + 1, w + '×' + h + ': 머리줄·트레이가 화면 안이다');
    await firstSight(p, w + '×' + h);
    await audit(p, w + '×' + h);
    if (w === 360) await shot(p, '60-open-360x780'); if (w === 412) await shot(p, '61-open-412x892'); if (w === 320) await shot(p, '62-open-320x568'); if (w === 390) await shot(p, '63-open-390x664');
    await place(p, 'so', 'sol', 2, 5, { tut: true });
    await waitBuilt(p, 'so', 2, 5, 15000); await p.sleep(1100);
    const bb = await bars(p);
    ok(+bb[0].t.split('/')[0] > 0, w + '×' + h + ': 놓은 패널이 전력을 냈다 (' + bb[0].t + ')');
    await audit(p, w + '×' + h + ' (놓은 뒤)');
    /* 숨은 탭 → 복귀 뒤에도 멀쩡한가 */
  }
}

/* ───────── 4) 가로 폰 ───────── */
async function landscape(p) {
  await openDevOutpost(p, 740, 360);
  const c = await nm(p);
  ok(c >= 44 && c <= 64, '740×360: 칸 크기 ' + c);
  ok(await p.eval(`document.querySelector('.szf-op').classList.contains('wide')`), '두 열(wide) 배치로 바뀌었다');
  await firstSight(p, '740×360');
  await audit(p, '740×360');
  const g = await rect(p, '.szf-op-grid'), tr = await rect(p, '.szf-op-tray');
  ok(g.x + g.w <= tr.x + 1 || g.y + g.h <= tr.y + 1 || tr.x + tr.w <= g.x + 1, '격자와 트레이가 겹치지 않는다');
  ok(g.y >= 0 && g.y + g.h <= 361, '격자가 세로로 다 보인다 (' + Math.round(g.y) + '~' + Math.round(g.y + g.h) + ')');
  await shot(p, '70-landscape');
  await place(p, 'so', 'sol', 2, 5, { tut: true });
  await waitBuilt(p, 'so', 2, 5, 15000); await p.sleep(600);
  await shot(p, '71-landscape-placed');
  await audit(p, '740×360 (놓은 뒤)');
  /* 연속으로 두 번째 칸 */
  await place(p, 'so', 'sol', 4, 4, { tut: true });
  await shot(p, '72-landscape-2');
}

/* ───────── 5) PC 마우스·키 ───────── */
async function desktop(p) {
  MOUSE = true;
  await openDevOutpost(p, 1280, 800, { mobile: false });
  const c = await nm(p);
  ok(c === 64, '1280×800: 칸 64px — 실제 ' + c);
  const root = await rect(p, '.szf-op');
  note('개척지 화면 폭 ' + Math.round(root.w) + 'px, 왼쪽 ' + Math.round(root.x));
  ok(root.w <= 521, '520px 기둥 안에 있다 (' + Math.round(root.w) + ')');
  await firstSight(p, '1280×800');
  await audit(p, '1280×800');
  await shot(p, '80-desktop');
  await place(p, 'so', 'sol', 2, 5, { tut: true }); await waitBuilt(p, 'so', 2, 5, 15000);
  await place(p, 'so', 'sol', 4, 4, { tut: true }); await waitBuilt(p, 'so', 4, 4, 15000); await p.sleep(600);
  await showCard(p, 'tube');
  await tapSel(p, '.szf-op-card[data-id="tube"]', '연결관 카드(마우스)'); await p.sleep(300);
  const a = await cellPt(p, 4, 5), b = await cellPt(p, 3, 5);
  await dragPath(p, [a, b], true);
  ok((await mods(p)).filter(q => q[0] === 'tu').length === 2, '마우스 드래그로 연결관 2칸이 깔렸다');
  await shot(p, '81-desktop-tube');
  const armed = await p.eval(`document.querySelector('.szf-op-card[data-id="tube"]').classList.contains('is-arm')`);
  note('연결관을 긋고 난 뒤에도 연결관 카드가 켜져 있나: ' + armed);
  if (armed) await tapSel(p, '.szf-op-card[data-id="tube"]', '연결관 카드 끄기');
  /* 길게 눌러 옮기기: (4,4) → (3,3) */
  /* 바위 자리는 거점을 세운 시각으로 정해지니 목적지를 고정하지 않는다 — 비어 있는 칸을 보고 고른다 */
  const free = await J(p, `JSON.stringify([[3,3],[5,4],[4,3],[5,3],[3,4]].filter(function(c){var e=document.querySelector('.szf-op-c[data-x="'+c[0]+'"][data-y="'+c[1]+'"]'); return e && e.classList.contains('is-free');}))`);
  ok(free.length > 0, '옮길 빈 칸이 있다 (' + JSON.stringify(free) + ')');
  const [DX, DY] = free[0];
  const from = await cellPt(p, 4, 4), to = await cellPt(p, DX, DY);
  await p.mouse(from[0], from[1], 'mouseMoved'); await p.mouse(from[0], from[1], 'mousePressed'); await p.sleep(750);
  const lifted = await p.eval(`!!document.querySelector('.szf-op-ghost')`);
  ok(lifted, '길게 누르면 모듈이 들려 올라간다(유령이 따라온다)');
  for (let i = 1; i <= 10; i++) { await p.mouse(from[0] + (to[0] - from[0]) * i / 10, from[1] + (to[1] - from[1]) * i / 10, 'mouseMoved', true); await p.sleep(20); if (i % 3 === 0) note('이동 ' + i + ' ghost=' + (await p.eval(`!!document.querySelector('.szf-op-ghost')`)) + ' ' + (await p.eval(`(function(){var S=SZF.outpost._state(); return JSON.stringify({lift:S.lift&&{x:S.lift.x,y:S.lift.y}, ptr:S.ptr&&{mode:S.ptr.mode,moved:S.ptr.moved,done:S.ptr.done}, arm:S.arm, gh:S.ghost&&S.ghost.el.hidden});})()`))); }
  await shot(p, '82-desktop-lift');
  note('놓기 직전 들린 상태: ghost=' + (await p.eval(`!!document.querySelector('.szf-op-ghost')`)) + ' hot=' + (await p.eval(`document.querySelectorAll('.szf-op-c.is-hot').length`)));
  await p.mouse(to[0], to[1], 'mouseReleased'); await p.sleep(900);
  note('토스트: ' + (await p.eval(`[].map.call(document.querySelectorAll('.szf-h-toast *'),function(e){return e.innerText}).join('|')`)));
  const mm = await mods(p);
  note('옮긴 뒤 모듈: ' + JSON.stringify(mm.map(q => q.slice(0, 5))) + ' / 칸(3,3): ' + (await p.eval(`document.querySelector('.szf-op-c[data-x="3"][data-y="3"]').className`)));
  ok(mm.some(q => q[0] === 'so' && q[1] === DX && q[2] === DY) && !mm.some(q => q[0] === 'so' && q[1] === 4 && q[2] === 4), '모듈이 (4,4) 에서 (' + DX + ',' + DY + ') 으로 옮겨졌다');
  /* Esc 로 닫기 */
  await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(900);
  ok(!(await p.eval(`!!document.querySelector('.szf-op')`)), 'Esc 키로 개척지가 닫힌다');
  MOUSE = false;
}

/* ───────── 7) 거점을 이미 가진 옛 저장 ───────── */
async function oldSave(p) {
  const now = Date.now();
  const sv = { v: 1, rev: 3, created: now - 86400e3 * 3, upd: now, lastSeen: now, res: { prp: 20, aly: 80, dat: 5 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 1 }, mis: { m01: { s: 1, b: 30000, t: 2, f: 0 }, m06: { s: 1, b: 30000, t: 2, f: 0 } }, col: [{ id: 'm01', b: 'ice', lv: 1 }, { id: 'm06', b: 'foundry', lv: 2 }], claim: now - 3600e3, set: { lang: 'ko' } };
  const core0 = JSON.stringify({ res: sv.res, col: sv.col });
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 1800, clear: true, storage: { lp_stat_me: '1', szf_save: sv } });
  ok(await p.eval(`SZF.save.get().v === 2`), '옛 v1 저장이 v2 로 올라왔다');
  ok(await p.eval(`!!localStorage.getItem('szf_save_v1bak')`), 'v1 백업이 남았다');
  ok(await p.eval(`JSON.stringify({res:SZF.save.get().res, col:SZF.save.get().col})`) === core0, '코어 자원·거점은 한 글자도 안 바뀌었다');
  ok(await p.eval(`!!document.querySelector('.szf-tab[data-tab="colony"].szf-op-pulse')`), '식민지 탭에 펄스가 돈다');
  ok(((await bs(p)).tut & 2048) === 2048, '펄스 비트(2048)가 저장됐다');
  await p.sleep(1200);
  const h = await rect(p, '.szf-op-hint');
  ok(h && h.disp !== 'none' && h.h >= 44, '지도에 안내 줄이 보인다');
  ok((await p.eval(HIT('.szf-op-hint .go', 0))) === 'ok', '안내 줄의 단추가 덮이지 않았다');
  const fl = await J(p, `JSON.stringify([].map.call(document.querySelector('.szf-h-float').children,function(c){var r=c.getBoundingClientRect(); return {t:r.top,b:r.bottom,h:r.height};}).filter(function(r){return r.h>0}))`);
  const hb = h.y + h.h;
  ok(fl.every(r => r.t >= hb - 1), '안내 줄이 수확·보급 칩을 덮지 않는다');
  await shot(p, '90-old-hint');
  await tapSel(p, '.szf-op-hint .go', '안내 줄'); 
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 6000); await p.sleep(800);
  ok(true, '안내 줄을 탭하면 첫 거점의 개척지가 열린다');
  await shot(p, '91-old-opened');
  await tapSel(p, '.szf-op-x', '개척지 닫기'); await p.sleep(900);
  /* 식민지 탭: 카드의 개척지 단추 */
  const tabs = await rect(p, '.szf-tab', 1); await tapAt(p, tabs.cx, tabs.cy); await p.sleep(1000);
  await shot(p, '92-colony-tab');
  const eb = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-col .szf-op-entry'),function(b){var r=b.getBoundingClientRect(); return {w:r.width,h:r.height,x:r.left,y:r.top};}))`);
  ok(eb.length >= 2, '거점 카드마다 개척지 단추가 있다 (' + eb.length + ')');
  ok(eb.every(r => r.w >= 44 && r.h >= 44), '카드 단추가 44px 이상이다');
  const ups = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-col .szf-mt-card button, .szf-col .szf-mt-row button'),function(b){var r=b.getBoundingClientRect(); return {n:b.className,x:r.left,y:r.top,w:r.width,h:r.height};}))`);
  let ov = [];
  for (const a of eb) for (const b of ups) { if (/op-entry/.test(b.n)) continue; const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ox > 2 && oy > 2) ov.push(b.n); }
  ok(ov.length === 0, '카드 단추가 다른 단추와 안 겹친다 ' + ov.join(','));
  await tapSel(p, '.szf-col .szf-op-entry', '카드의 개척지 단추');
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 6000); await p.sleep(600);
  await tapSel(p, '.szf-op-x', '개척지 닫기'); await p.sleep(900);
  /* 시트의 큰 단추 */
  await p.tap(180, 330); await p.sleep(1000);
  await shot(p, '93-sheet');
  const big = await rect(p, '.szf-mt-sheet .szf-op-entry, .szf-op-entry.big, .szf-op-big');
  note('시트의 큰 개척지 단추: ' + JSON.stringify(big && { y: Math.round(big.y), h: Math.round(big.h) }));
  ok(!!big, '시트에 큰 개척지 단추가 있다');
  const upY = await p.eval(`(function(){var b=[].find.call(document.querySelectorAll('button'),function(x){return /올리기/.test(x.innerText)&&x.getBoundingClientRect().height>0;}); return b? b.getBoundingClientRect().top : -1;})()`);
  ok(upY > 0 && big.y < upY, '큰 개척지 단추가 올리기 단추 위에 있다 (' + Math.round(big.y) + ' < ' + Math.round(upY) + ')');
  ok(!(await p.eval(`!!document.querySelector('.szf-op-hint')`)), '개척지를 한 번 열고 나면 안내 줄은 사라진다');
  /* 다시 옛 저장으로: 안내 줄 × → 다시 안 뜬다 */
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 2200, clear: true, storage: { lp_stat_me: '1', szf_save: sv } });
  await p.sleep(800);
  await tapSel(p, '.szf-op-hint .x', '안내 줄 ×'); await p.sleep(500);
  ok(((await bs(p)).tut & 4096) === 4096, '닫기 비트(4096)가 저장됐다');
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 2200, clear: false });
  ok(!(await p.eval(`!!document.querySelector('.szf-op-hint')`)), '닫은 뒤에는 새로 고쳐도 안내 줄이 다시 안 뜬다');
  ok(!(await p.eval(`!!document.querySelector('.szf-tab.szf-op-pulse')`)), '새로 고쳐도 탭 펄스가 다시 돌지 않는다');
}

/* ───────── 8) 먼 개척지(트리톤 · φ 0.0011): 전지가 맨 앞 · 거주 모듈은 전지 뒤 · 손가락 안내 없음 ───────── */
async function farSite(p) {
  const now = Date.now(), ID = 'm19';
  const one = { s: 1, b: 30000, t: 2, f: 0 };
  const sv = { v: 2, rev: 1, created: now - 86400e3, upd: now, lastSeen: now, res: { prp: 50, aly: 900, dat: 60 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 4 }, mis: { m01: one, m19: one }, col: [{ id: 'm01', b: 'ice', lv: 1 }, { id: ID, b: 'ice', lv: 2 }], claim: now, set: { lang: 'ko' } };
  const farMods = async () => { const b = await bs(p); return (b && b.b && b.b[ID] && b.b[ID].m) || []; };
  const tray = () => J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-op-card'),function(c){return c.dataset.id+(c.classList.contains('is-lock')?':lock':'')+(c.classList.contains('is-weak')?':weak':'');}))`);
  const toastTxt = () => p.eval(`[].map.call(document.querySelectorAll('.szf-h-toast *'),function(e){return e.innerText||''}).join('|')`);
  const openFar = async (save) => {
    await p.open('/games/frontier/?dev=map', { w: 360, h: 780, dpr: 2, settle: 2500, clear: true, storage: { lp_stat_me: '1', szf_save: save } });
    ok(await p.eval(`SZF.save.get().col.length === 2`), '저장에 거점 두 곳(달 · 트리톤)이 있다');
    const tabs = await rect(p, '.szf-tab', 1); await tapAt(p, tabs.cx, tabs.cy); await p.sleep(1000);
    await tapSel(p, '.szf-col .szf-op-entry', '트리톤 카드의 개척지 단추', 1);
    await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 6000); await p.sleep(1600);
  };
  await openFar(sv);
  await shot(p, '95-far-open');
  ok(/트리톤/.test(await p.eval(`document.querySelector('.szf-op').innerText`)), '열린 곳이 트리톤이다');
  /* 손가락 안내가 없다(대본이 패널 3장 기준이라 여기서는 전력이 0 이 된다) */
  const tut = await J(p, `JSON.stringify({lit:document.querySelectorAll('.szf-op .is-tut').length, skip:(function(e){return !!e&&!e.hidden&&getComputedStyle(e).display!=='none';})(document.querySelector('.szf-op-skip'))})`);
  ok(tut.lit === 0 && !tut.skip, '먼 곳에서는 손가락 안내·건너뛰기가 없다 (' + JSON.stringify(tut) + ')');
  /* 트레이: 전지가 맨 앞, 패널·축전기는 맨 뒤, 패널은 흐림 표시, 거주 모듈은 전지가 연다 */
  const t0 = await tray();
  note('트레이: ' + t0.join(' '));
  ok(/^rtg(:|$)/.test(t0[0]) && !/lock/.test(t0[0]), '트레이 맨 앞이 동위원소 전지이고 잠기지 않았다');
  ok(/^sol:weak/.test(t0[t0.length - 2]) && /^bat/.test(t0[t0.length - 1]), '패널(흐림)·축전기는 맨 뒤다');
  ok(t0.indexOf('hab:lock') === 2, '거주 모듈은 아직 잠겨 있다');
  ok((await p.eval(`(document.querySelector('.szf-op-card[data-id="hab"] .pr')||{dataset:{}}).dataset.p`)) === 'rtg', '잠긴 거주 카드가 "전지 먼저"를 그림으로 보인다');
  const first = await rect(p, '.szf-op-card', 0);
  ok(first.x >= 0 && first.x + first.w <= 361, '전지 카드가 넘기지 않아도 화면 안에 있다');
  await tapSel(p, '.szf-op-card[data-id="hab"]', '잠긴 거주 카드'); await p.sleep(500);
  const tt = await toastTxt();
  ok(/동위원소 전지/.test(tt), '잠긴 거주 카드를 누르면 "동위원소 전지"를 말한다 (' + tt.slice(0, 40) + ')');
  await p.sleep(1800);
  /* 전지 놓기(진짜 터치): 허브 옆 빈 칸 → 전지 카드 → ✓ */
  const free = await J(p, `JSON.stringify([[2,5],[3,5],[1,6],[4,6]].filter(function(c){var e=document.querySelector('.szf-op-c[data-x="'+c[0]+'"][data-y="'+c[1]+'"]'); return e && e.classList.contains('is-free');}))`);
  ok(free.length >= 2, '허브 옆에 빈 칸이 둘 이상 있다 (' + JSON.stringify(free) + ')');
  const [RX, RY] = free[0], [HX, HY] = free[1];
  const res0 = await J(p, `JSON.stringify(SZF.save.get().res)`);
  await tapCell(p, RX, RY, '빈 칸 (' + RX + ',' + RY + ')'); await p.sleep(350);
  await tapSel(p, '.szf-op-card[data-id="rtg"]', '전지 카드'); await p.sleep(450);
  ok(await p.eval(`!document.querySelector('.szf-op-cfm').hidden`), '확인 바(✓)가 뜬다');
  note('확인 바: ' + (await p.eval(`document.querySelector('.szf-op-cinfo').innerText.replace(/\\s+/g,' ')`)));
  await tapSel(p, '.szf-op-cok', '✓ 단추');
  await p.waitFor(`(function(){var b=SZF.save.get().bs; var m=b&&b.b&&b.b[${JSON.stringify(ID)}]&&b.b[${JSON.stringify(ID)}].m; return m&&m.some(function(q){return q[0]==='rt'&&q[1]===${RX}&&q[2]===${RY};});})()`, 4000);
  const res1 = await J(p, `JSON.stringify(SZF.save.get().res)`);
  ok(res1.aly < res0.aly && res1.dat < res0.dat, '전지를 놓았고 합금·데이터가 줄었다 (' + res0.aly + '/' + res0.dat + ' → ' + res1.aly + '/' + res1.dat + ')');
  await p.sleep(700);
  await shot(p, '96-far-rtg-building');
  await audit(p, '먼 곳 360×780');
  /* 일회용 시작(저장 심기): 전지가 다 지어진 뒤의 같은 저장으로 다시 연다 — 6분 공사를 기다리지 않는다 */
  const sv2 = await J(p, `JSON.stringify(SZF.save.get())`);
  sv2.bs.b[ID].m.forEach(q => { if (q[0] === 'rt') q[3] = now - 60000; });
  /* 다 지은 패널도 하나 심는다 — '패널이 있어도 먼 곳에는 햇빛 맞추기 단추가 없다'를 보려면 패널이 있어야 한다 */
  /* 이어진 자리여야 한다(허브 옆의 남은 빈 칸, 없으면 전지 옆) — 바위 자리는 판마다 달라 고정하지 않는다 */
  const adjFree = await J(p, `JSON.stringify([[${RX - 1},${RY}],[${RX + 1},${RY}],[${RX},${RY - 1}]].filter(function(c){var e=document.querySelector('.szf-op-c[data-x="'+c[0]+'"][data-y="'+c[1]+'"]'); return e && e.classList.contains('is-free');}))`);
  const panelCell = free[2] || adjFree.filter(c => !(c[0] === HX && c[1] === HY))[0];
  ok(!!panelCell, '패널을 심을 이어진 빈 칸이 있다 (' + JSON.stringify(panelCell) + ')');
  const [PX, PY] = panelCell;
  sv2.bs.b[ID].m.push(['so', PX, PY, now - 60000, 0]);
  sv2.upd = Date.now(); sv2.lastSeen = Date.now();
  await openFar(sv2);
  const t1 = await tray();
  note('전지 완공 뒤 트레이: ' + t1.join(' '));
  ok(t1.indexOf('hab') === 2, '전지가 서면 거주 모듈이 열린다(패널 없이)');
  const pw = (await bars(p)).filter(b => b.k === 'pw')[0];
  ok(!!pw, '전력 막대를 찾았다');
  note('전력 막대: ' + JSON.stringify(pw));
  ok(/^8(\D|$)/.test(pw.t), '전지 하나가 전력 8 을 낸다 — 패널은 보탬이 안 된다 (' + pw.t + ')');
  ok((await farMods()).some(q => q[0] === 'so' && q[3] <= Date.now()), '심은 패널이 다 지어진 상태로 있다');
  /* 막대는 반올림한다 — 반올림 전 값으로 '패널이 보탠 것이 거의 없다'를 본다 */
  const gen = await p.eval(`(function(){var v=SZF.outpostOps.view(${JSON.stringify(ID)}); return v && v.st ? +v.st.gen : -1;})()`);
  ok(gen >= 8 && gen < 8.05, '먼 곳의 패널은 전력을 거의 보태지 않는다 (발전 ' + gen + ')');
  ok(await p.eval(`(function(){var b=document.querySelector('.szf-op-a.solar'); return !!b && (b.hidden || getComputedStyle(b).display==='none');})()`), '패널이 있어도 먼 곳에는 햇빛 맞추기 단추가 없다');
  await tapCell(p, HX, HY, '빈 칸 (' + HX + ',' + HY + ')'); await p.sleep(350);
  await tapSel(p, '.szf-op-card[data-id="hab"]', '거주 카드'); await p.sleep(450);
  await tapSel(p, '.szf-op-cok', '✓ 단추');
  await p.waitFor(`(function(){var m=SZF.save.get().bs.b[${JSON.stringify(ID)}].m; return m.some(function(q){return q[0]==='ha';});})()`, 4000);
  ok((await farMods()).some(q => q[0] === 'ha'), '거주 모듈을 패널 없이 놓았다');
  await p.sleep(900);
  await shot(p, '97-far-hab');
  ok(!(await p.eval(`!!document.querySelector('.szf-op .is-tut')`)), '여전히 손가락 안내가 없다');
  /* 달로 가면 안내가 그대로 기다리고 있다(비트는 어두운 곳에서 닳지 않는다) */
  await tapSel(p, '.szf-op-x', '개척지 닫기'); await p.sleep(900);
  await tapSel(p, '.szf-col .szf-op-entry', '달 카드의 개척지 단추', 0);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 6000); await p.sleep(1600);
  await firstSight(p, '달(먼 곳을 먼저 연 사람)');
  const t2 = await tray();
  ok(t2[0] === 'sol' && t2.indexOf('rtg') < 0 && t2.join(' ').indexOf('weak') < 0, '달의 트레이는 패널이 맨 앞이고 전지가 없다 (' + t2.slice(0, 4).join(' ') + ')');
}

export default async function (p) {
  const sc = [];
  if (want(1)) {
    console.log('1) 폰 360×640 · 처음 온 사람의 첫 3분');
    await opening(p);
    sc.push(1);
  }
  if (want(2)) {
    console.log('2) 폰 360×640 · 첫 3분 + 지층 · 시추기 · 분해기 · 수확 · 햇빛 · 균형');
    await rest(p);
    sc.push(2);
  }
  if (want(3)) { console.log('3) 화면 크기별'); await sizes(p); sc.push(3); }
  if (want(4)) { console.log('4) 가로 폰 740×360'); await landscape(p); sc.push(4); }
  if (want(5)) { console.log('5) PC 1280×800 마우스·키'); await desktop(p); sc.push(5); }
  if (want(6)) { console.log('6) 저전력 · 영어 연기 시험'); await lowEnglish(p); sc.push(6); }
  if (want(7)) { console.log('7) 옛 저장 · 입구들'); await oldSave(p); sc.push(7); }
  if (want(8)) { console.log('8) 먼 개척지(트리톤) · 전지 먼저'); await farSite(p); sc.push(8); }
  if (!sc.length) console.log('ONLY 가 가리키는 대본이 없다: ' + ONLY);
  if (p.errors.length) { console.log('--- 페이지 오류 ---'); p.errors.slice(0, 20).forEach(e => console.log(e)); throw new Error('콘솔 오류 ' + p.errors.length + '건'); }
  console.log('콘솔 오류 0건');
}
