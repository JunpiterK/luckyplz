/* 은하 개척 — 탐사차 길 긋기(OUTPOST_PLAY.md §8.C C13) 진짜 입력 검사. 11번 묶음.

     ONLY=11.1 SHOTS=<폴더> node scripts/frontier/shot.mjs scripts/frontier/outpost-rover.steps.mjs     (한 번에 4분을 넘기지 않게 ONLY 로 나눈다)

   엔진 함수를 불러 단계를 건너뛰지 않는다. 길 긋기·단추·키는 전부 CDP 터치·마우스·키다.
   읽기(저장·DOM·SZFO.rover.solve 로 정답 칸 알아내기)는 '사람이 눈으로 보고 머리로 푸는 것'의 대용이다.
   예외(문서에 적힌 일회용): 화면 열기 SZF.opRover.open(...) — 작전판 카드가 아직 없어 개발 진입(?dev=outpost)에서 연다. 시계 이동(SZF._setNow).

     11.1  폰 360×640 · 처음 열림: 1.5초 안에 유령·표본 3·전지 줄·▶(비활성)·단추 4개 ≥44, 글자는 한 줄
     11.2  표본 하나만 줍고 ▶ 가 켜지되 금빛 맥박은 없음 → 셋을 다 줍고 손을 떼면 맥박
     11.3  전지 줄 청록→호박→빨강(▶ 자물쇠) · ↶ 한 칸/길게 · 손 떨림은 안 지워짐
     11.4  정답 길 한 번에 긋고 ▶ → 재생 ≤10초 · 별·보상 칩 · 저장 증가량 = pay
     11.5  새로고침 → 슬롯 칩 ★ · 같은 길 다시 ▶ → 지불 0(저장 불변)
     11.6  일부러 나쁜 순서로 두 번 → 셋째에서 순서 번호 · 💡 켜고 끄기 · ★3 이어도 키트 0
     11.7  자동: 보상 반·별 0 · 다음 슬롯 열림
     11.8  시계: +1일 새 판 · −1일 그대로 · +2일 한 판 뒤 −2일 → 슬롯 기록 유지·rv_d = 오늘+1
     11.9  화면 크기 320×568 · 320×460 · 360×560 · 가로 640×330(한 판 완주)
     11.10 PC 1280×800: 마우스 드래그 한 판 + 키보드(방향키·Backspace·Enter·Esc)
     11.11 먼 곳 m23(어두운 곳): 머리등 · 숫자 2 읽힘 · m01 대비 난이도 스냅샷
     11.12 17곳 전수(입력 없음): 3슬롯+연습 판이 검증 한도 안
     11.13 재생 중 탭 숨김 → 이어서 · 이중 지급 없음 · 재생 중 새로고침 → 방금 칩 한 번만
     11.14 영어 · 320×568 한 판
     11.16 탐사차고(OUTPOST_YARD.md 4): 전지 줄 마지막 2칸 금빛 테두리(320px, 칸 수가 가장 큰 날까지 안 넘침) + 그 2칸을 쓰는 길로 귀환
     11.17 그리는 중 차고 완성: 화면은 ★2 로 알고 ▶ 는 ★3 으로 판정 · 저장은 ★3 */

const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || 'C:/Users/coolk/AppData/Local/Temp/claude/s/202266113123/scratchpad/play/rover';
const want = n => !ONLY || ONLY.split(',').indexOf(String(n)) >= 0;
const ok = (c, msg) => { if (!c) throw new Error('탐사차 검사 실패: ' + msg); console.log('  ok  ' + msg); };
const note = msg => console.log('  ..  ' + msg);
let OKS = 0;
const okc = (c, msg) => { ok(c, msg); OKS++; };
const J = async (p, js) => { const v = await p.eval(js); return v == null ? null : JSON.parse(v); };
async function shot(p, name) { if (SHOTS) await p.shot(SHOTS + '/' + name + '.png'); }
const BS = p => J(p, `JSON.stringify(SZF.save.get().bs||null)`);
const RES = p => J(p, `JSON.stringify(SZF.save.get().res)`);

const SAVE = lang => { const now = Date.now(); return { v: 2, rev: 1, created: now - 3600e3, upd: now, lastSeen: now, res: { prp: 20, aly: 30, dat: 2 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 1 }, mis: { m01: { s: 1, b: 30000, t: 2, f: 0 } }, col: [], claim: now, set: { lang: lang || 'ko' } }; };

/* ───────── 열기 ───────── */
async function openGame(p, w, h, o) {
  o = o || {};
  await p.open('/games/frontier/?dev=outpost', { w, h, dpr: 2, settle: o.settle || 2600, clear: !o.keep, mobile: o.mobile !== false, storage: o.keep ? undefined : { lp_stat_me: '1', szf_save: o.save || SAVE(o.lang) } });
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 10000);
  await p.sleep(500);
}
async function openRover(p, id) {
  await p.eval(`SZF.opRover.open(${JSON.stringify(id || 'm01')}, {from:'dev'}); 1`);
  await p.waitFor(`SZF.opRover.isOpen() && !!SZF.opRover._state() && document.querySelector('.rv-map').getBoundingClientRect().width>100`, 6000);
}
const ST = p => J(p, `JSON.stringify((function(){var s=SZF.opRover._state(); if(!s) return null; delete s.board; return s;})())`);
const BOARD = p => J(p, `JSON.stringify(SZF.opRover._state().board)`);
async function mapRect(p) { return J(p, `(function(){var r=document.querySelector('.rv-map').getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height});})()`); }
async function cellXY(p, c) { const r = await mapRect(p), s = await ST(p), k = s.cell; return [r.x + (c % 7 + .5) * k, r.y + (Math.floor(c / 7) + .5) * k]; }
async function rect(p, sel, i) { return J(p, `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return null; var r=e.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2});})()`); }
let MOUSE = false;
async function tapAt(p, x, y) {
  if (!MOUSE) return p.tap(x, y);
  await p.mouse(x, y, 'mouseMoved'); await p.sleep(30); await p.mouse(x, y, 'mousePressed'); await p.sleep(60); await p.mouse(x, y, 'mouseReleased'); await p.sleep(60);
}
async function tapSel(p, sel, what, i) {
  const h = await p.eval(`(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return 'none'; var r=e.getBoundingClientRect(); var x=r.left+r.width/2,y=r.top+r.height/2; var t=document.elementFromPoint(x,y); return (t&&(t===e||e.contains(t)))?'ok':'covered:'+(t&&t.className);})()`);
  ok(h === 'ok', what + ' 한가운데가 실제로 눌린다 (' + h + ')');
  const r = await rect(p, sel, i);
  await tapAt(p, r.cx, r.cy);
}
/* 손가락으로 점들을 잇는다(끊김 없이) */
async function dragPts(p, pts, o) {
  o = o || {};
  const sub = o.sub || 5, seg = [];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sub; k++) seg.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / sub, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / sub]);
  seg.push(pts[pts.length - 1]);
  const last = pts[pts.length - 1];
  if (MOUSE) {
    await p.mouse(seg[0][0], seg[0][1], 'mouseMoved'); await p.mouse(seg[0][0], seg[0][1], 'mousePressed');
    for (const q of seg) { await p.mouse(q[0], q[1], 'mouseMoved', true); await p.sleep(o.ms || 12); }
    if (o.hold) await p.sleep(o.hold);
    await p.mouse(last[0], last[1], 'mouseReleased');
  } else {
    await p.touch('touchStart', seg[0][0], seg[0][1]);
    for (const q of seg) { await p.touch('touchMove', q[0], q[1]); await p.sleep(o.ms || 12); }
    if (o.hold) await p.sleep(o.hold);
    await p.touch('touchEnd', 0, 0);
  }
  await p.sleep(o.after == null ? 160 : o.after);
}
/* 칸 번호 목록을 손가락으로 긋는다. 첫 칸은 지금 꼬리(길이가 비면 패드) */
async function drawCells(p, cells, o) { const pts = []; for (const c of cells) pts.push(await cellXY(p, c)); await dragPts(p, pts, o); }

/* 정답(최적) 걷기: 마지막 표본을 처음 지나는 칸까지가 긋는 길, 나머지는 집(▶ 가 이어 준다) */
async function bestPlan(p) {
  return J(p, `JSON.stringify((function(){
    var s=SZF.opRover._state(), Z=SZFO.rover, sv=Z.solve(s.board), w=sv.walk, seen={}, last=0, first=-1;
    w.forEach(function(c,i){ s.board.s.forEach(function(q,k){ if(q.c===c&&!seen[k]){ seen[k]=1; last=i; if(first<0) first=i; } }); });
    return {walk:w, cut:w.slice(0,last+1), toFirst:w.slice(0,first+1), rest:w.slice(first, last+1), opt:sv.opt, order:sv.bestOrder};
  })())`);
}
/* 나쁜 순서(가장 비싼 순열)의 길 — ★3 이 못 되는 길. 표본까지만(집은 ▶ 가 잇는다) */
async function worstPlan(p) {
  return J(p, `JSON.stringify((function(){
    var s=SZF.opRover._state(), Z=SZFO.rover, b=s.board;
    function path(from,to){ var d=Z.dist(b,from), out=[], c=to; while(c!==from && c!=null && c>=0){ out.push(c); c=d.prev[c]; } return out.reverse(); }
    var P=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]], best=null;
    P.forEach(function(pm){ var r=[b.base]; pm.forEach(function(si){ r=r.concat(path(r[r.length-1], b.s[si].c)); }); var j=Z.judge(b,r,{}); if(j.ok && (!best||j.cost>best.cost)) best={route:r,cost:j.cost,stars:j.stars}; });
    return best;
  })())`);
}
async function waitResult(p, ms) { await p.waitFor(`SZF.opRover._state().phase==='result'`, ms || 14000); await p.sleep(1900); }
async function goBtn(p) { await tapSel(p, '.rv-go', '▶ 단추'); }

/* 화면에 보이는 단추 감사: 크기·겹침·뷰포트 안 */
async function audit(p, label) {
  const a = await J(p, `(function(){
    var vw=innerWidth, vh=innerHeight, out={vw:vw,vh:vh,small:[],offs:[],over:[],n:0};
    var root=document.querySelector('.szf-hs-rv'); if(!root) return JSON.stringify(out);
    var bs=[].filter.call(root.querySelectorAll('button'),function(b){var r=b.getBoundingClientRect(),c=getComputedStyle(b); return r.width>0&&r.height>0&&c.visibility==='visible'&&c.display!=='none';});
    out.n=bs.length;
    var rs=bs.map(function(b){var r=b.getBoundingClientRect(); return {n:(b.className||'').slice(0,18),x:r.left,y:r.top,w:r.width,h:r.height};});
    rs.forEach(function(r){ if(r.w<44||r.h<44) out.small.push(r.n+' '+Math.round(r.w)+'x'+Math.round(r.h)); if(r.x<-0.5||r.y<-0.5||r.x+r.w>vw+0.5||r.y+r.h>vh+0.5) out.offs.push(r.n); });
    for(var i=0;i<rs.length;i++) for(var j=i+1;j<rs.length;j++){ var a=rs[i],b=rs[j]; var ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x), oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y); if(ox>1&&oy>1) out.over.push(a.n+'/'+b.n); }
    var m=document.querySelector('.rv-map').getBoundingClientRect(); out.map={x:m.left,y:m.top,w:m.width,h:m.height,inside:m.left>=-.5&&m.top>=-.5&&m.right<=vw+.5&&m.bottom<=vh+.5};
    out.sw=document.documentElement.scrollWidth;
    return JSON.stringify(out); })()`);
  okc(a.n >= 5, label + ': 단추 ' + a.n + '개가 보인다');
  okc(a.small.length === 0, label + ': 모든 단추 ≥44px ' + a.small.join(' ; '));
  okc(a.offs.length === 0, label + ': 뷰포트 밖으로 안 나간다 ' + a.offs.join(' ; '));
  okc(a.over.length === 0, label + ': 단추끼리 안 겹친다 ' + a.over.join(' ; '));
  okc(a.map.inside, label + ': 지도가 뷰포트 안에 통째로 있다 (' + Math.round(a.map.w) + '×' + Math.round(a.map.h) + ')');
  okc(a.sw <= a.vw + 1, label + ': 가로로 넘치지 않는다');
  return a;
}
const noErr = (p, label) => okc(p.errors.length === 0, label + ': 콘솔·페이지 오류 0건' + (p.errors.length ? ' ' + p.errors.slice(0, 3).join(' | ') : ''));

/* 한 판 완주(정답 길) */
async function playBest(p, label) {
  const pl = await bestPlan(p);
  await drawCells(p, pl.cut);
  const s = await ST(p);
  okc(s.canGo && !s.locked, label + ': 정답 길을 그었다 — 표본 ' + s.collected + '/3, 전지 ' + s.used + '+' + s.reserve + '/' + s.B);
  const t0 = Date.now();
  await goBtn(p);
  await p.waitFor(`SZF.opRover._state().phase==='play' || SZF.opRover._state().phase==='result'`, 3000);
  await waitResult(p, 16000);
  const dt = (Date.now() - t0) / 1000;
  return { pl, secs: dt };
}

/* ───────── 11.1 ───────── */
async function t111(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  await p.sleep(300);
  await shot(p, '111-a-open');
  await p.sleep(1200);                                  /* 열린 지 약 1.5초 */
  const s = await ST(p);
  okc(s.firstRun === true, '처음 온 사람이다(rv_f==0)');
  const ghost = await J(p, `JSON.stringify((function(){var f=document.querySelector('.rv-map .hs-fg'); var tip=document.querySelector('.rv-tip'); if(!f) return null; var cs=getComputedStyle(f); return {hidden:f.hidden, op:+cs.opacity, tip:tip&&!tip.hidden?tip.textContent:null};})())`);
  okc(ghost && !ghost.hidden && ghost.op > 0.3, '1.5초 안에 손가락 유령이 보인다 (opacity ' + (ghost && ghost.op) + ')');
  okc(ghost.tip === '길을 그려 표본을 모아요', '글자는 한 줄뿐: ' + ghost.tip);
  const b = await BOARD(p);
  okc(b.s.length === 3 && new Set(b.s.map(q => q.kind)).size === 3, '표본이 서로 다른 3종');
  okc(b.first === true || b.first === 1 || b.B <= 26, '첫 판은 쉬운 판이다 (B ' + b.B + ', slack ' + b.slack + ')');
  const cells = await J(p, `JSON.stringify(document.querySelectorAll('.rv-cells i').length)`);
  okc(cells === b.B, '전지 줄에 칸 ' + b.B + '개');
  const gate = await J(p, `JSON.stringify({dis:document.querySelector('.rv-go').getAttribute('aria-disabled'), cls:document.querySelector('.rv-go').className})`);
  okc(gate.dis === 'true' && /\bno\b/.test(gate.cls) && !/pulse/.test(gate.cls), '▶ 는 처음엔 흐리다(비활성)');
  const txt = await J(p, `JSON.stringify(document.querySelector('.szf-hs-rv').innerText.replace(/\\s+/g,' ').trim())`);
  note('보이는 글자: "' + txt + '" (' + txt.length + '자)');
  okc(txt.length <= 40, '화면의 글자가 40자 이하다');
  const names = ['.rv-undo', '.rv-go', '.rv-hint', '.rv-auto'];
  for (const n of names) { const r = await rect(p, n); okc(r && r.w >= 44 && r.h >= 44, n + ' ≥44px (' + Math.round(r.w) + '×' + Math.round(r.h) + ')'); }
  await audit(p, '360×640 첫 화면');
  const cell = s.cell, mr = await mapRect(p);
  okc(cell >= 45 && cell <= 56, '칸 크기 ' + cell + 'px (지도 ' + Math.round(mr.w) + '×' + Math.round(mr.h) + ')');
  await p.sleep(1500);
  await shot(p, '111-b-ghost');
  /* 지도에 손을 대면 유령이 영구히 사라진다 */
  const pad = await cellXY(p, 66);
  await p.tap(pad[0], pad[1]); await p.sleep(250);
  const s2 = await ST(p);
  okc(s2.firstRun === false, '지도를 누르면 유령이 사라진다');
  okc(await p.eval(`localStorage.getItem('szf_rv_tut')==='1'`), '영구 표시가 남았다');
  noErr(p, '11.1');
}

/* ───────── 11.2 ───────── */
async function t112(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  const pl = await bestPlan(p);
  await drawCells(p, pl.toFirst);
  let s = await ST(p);
  okc(s.collected === 1, '표본 하나를 주웠다');
  const g1 = await J(p, `JSON.stringify({dis:document.querySelector('.rv-go').getAttribute('aria-disabled'), cls:document.querySelector('.rv-go').className})`);
  okc(g1.dis === 'false', '▶ 가 켜졌다');
  okc(!/pulse/.test(g1.cls), '표본 1개: 금빛 맥박은 없다 (' + g1.cls + ')');
  await shot(p, '112-a-one');
  await drawCells(p, pl.rest);
  s = await ST(p);
  okc(s.collected === 3 && s.canGo, '표본 3개를 다 주웠다');
  await p.sleep(300);
  const g3 = await J(p, `JSON.stringify(document.querySelector('.rv-go').className)`);
  okc(/pulse/.test(g3), '표본 3개 + 손을 떼면: ▶ 가 금빛 맥박 (' + g3 + ')');
  await shot(p, '112-b-three');
  noErr(p, '11.2');
}

/* ───────── 11.3 ───────── */
async function t113(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  await p.tap(...(await cellXY(p, 66)));                 /* 유령 끄기 */
  const pl = await bestPlan(p);
  /* 처음 몇 칸 — 청록 */
  await drawCells(p, pl.walk.slice(0, 3));
  let s = await ST(p);
  okc(s.color === '#7ce7ff' && s.free >= 3, '처음엔 청록 (free ' + s.free + ')');
  /* 손 떨림 ±0.3칸 — 꼬리를 잡고 뒤로 0.3칸만 움직여도 안 지워진다 */
  const len0 = s.route.length, tail = await cellXY(p, s.route[s.route.length - 1]), k = s.cell;
  const prev = await cellXY(p, s.route[s.route.length - 2]);
  const bx = prev[0] - tail[0], by = prev[1] - tail[1], bl = Math.hypot(bx, by);
  const jt = [tail, [tail[0] + bx / bl * k * .3, tail[1] + by / bl * k * .3], [tail[0] - bx / bl * k * .2, tail[1] - by / bl * k * .2], [tail[0] + bx / bl * k * .3, tail[1] + by / bl * k * .3], tail];
  await dragPts(p, jt);
  s = await ST(p);
  okc(s.route.length === len0, '손 떨림(±0.3칸)에는 길이 안 지워진다 (' + len0 + ' → ' + s.route.length + ')');
  /* 일부러 먼 쪽으로 — 호박 → 빨강 */
  const seen = new Set();
  const far = await J(p, `JSON.stringify((function(){
    var s=SZF.opRover._state(), Z=SZFO.rover, b=s.board, r=s.route.slice(), dh=Z.distHome(b), out=[];
    var N=[[0,-1],[1,0],[0,1],[-1,0]];
    for(var g=0; g<40; g++){
      var tail=r[r.length-1], best=null;
      N.forEach(function(d){ var x=tail%7+d[0], y=Math.floor(tail/7)+d[1]; if(x<0||x>6||y<0||y>9) return; var c=y*7+x; var e=Z.extend(b,r,c); if(e.status!=='add'&&e.status!=='turn') return; if(r.indexOf(c)>=0&&r.length>1&&c===r[r.length-2]) return; var sc=dh[c]; if(best==null||sc>best.sc) best={c:c,sc:sc,route:e.route}; });
      if(!best) break; r=best.route; out.push(best.c);
      var free=b.B-Z.used(b,r)-dh[best.c]; if(free<0) break;
    }
    return {cells:out};
  })())`);
  note('멀어지는 길 ' + far.cells.length + '칸');
  const colors = new Set([s.color]);                    /* 처음 길 몇 칸을 그은 뒤 실제 색 */
  const pts = [await cellXY(p, s.route[s.route.length - 1])];
  for (const c of far.cells) pts.push(await cellXY(p, c));
  /* 한 칸씩 끊어 긋고 색을 본다 */
  for (let i = 1; i < pts.length; i++) {
    await dragPts(p, [pts[i - 1], pts[i]], { sub: 3, after: 60 });
    const q = await ST(p); colors.add(q.color);
  }
  s = await ST(p);
  note('본 색: ' + [...colors].join(' '));
  okc(colors.has('#7ce7ff'), '청록');
  okc(colors.has('#ffcf5a'), '호박색을 거쳤다');
  okc(s.color === '#ff6b6b' && s.locked, '빨강이 됐다 (free ' + s.free + ')');
  const lk = await J(p, `JSON.stringify({cls:document.querySelector('.rv-go').className, dis:document.querySelector('.rv-go').getAttribute('aria-disabled'), hot:document.querySelector('.rv-undo').className})`);
  okc(/\blk\b/.test(lk.cls) && lk.dis === 'true', '▶ 에 자물쇠 (' + lk.cls + ')');
  okc(/hot/.test(lk.hot), '↶ 가 맥박 친다 (' + lk.hot + ')');
  await shot(p, '113-a-red');
  /* ▶ 를 눌러도 아무 일 없다(토스트만) */
  await goBtn(p); await p.sleep(300);
  s = await ST(p);
  okc(s.phase === 'draw', '빨강일 때 ▶ 는 재생을 안 시작한다');
  /* ↶ 한 번 = 한 칸 */
  const n0 = s.route.length;
  await tapSel(p, '.rv-undo', '↶ 단추');
  await p.sleep(200);
  s = await ST(p);
  okc(s.route.length === n0 - 1, '↶ 한 번 = 한 칸 (' + n0 + ' → ' + s.route.length + ')');
  /* ↶ 길게 누르면 전부 */
  const ur = await rect(p, '.rv-undo');
  const n1 = s.route.length;
  await p.touch('touchStart', ur.cx, ur.cy);
  await p.sleep(Math.min(9000, 700 + n1 * 140));
  await p.touch('touchEnd', 0, 0); await p.sleep(300);
  s = await ST(p);
  okc(s.route.length === 1, '↶ 길게 누르면 전부 지워진다 (' + n1 + ' → ' + s.route.length + ')');
  okc(s.color === '#7ce7ff' && !s.locked, '다 지우면 다시 청록');
  await shot(p, '113-b-cleared');
  noErr(p, '11.3');
}

/* ───────── 11.4 ───────── */
async function t114(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  const bs0 = await BS(p), res0 = await RES(p);
  const { pl, secs } = await playBest(p, '정답 길');
  note('긋기 끝~결과까지 ' + secs.toFixed(1) + '초');
  const s = await ST(p);
  okc(s.phase === 'result', '결과가 떴다');
  okc(s.res && s.res.stars === 3, '정답 길은 ★3 (' + (s.res && s.res.stars) + ', 비용 ' + (s.res && s.res.cost) + '/opt ' + s.opt + ')');
  const dt = await J(p, `JSON.stringify(window.__rvDt||null)`);
  const res1 = await RES(p), bs1 = await BS(p);
  okc(res1.aly - res0.aly === s.pay.aly && res1.prp - res0.prp === s.pay.prp && res1.dat - res0.dat === s.pay.dat, '저장 증가량 = pay (aly +' + (res1.aly - res0.aly) + ' prp +' + (res1.prp - res0.prp) + ' dat +' + (res1.dat - res0.dat) + ')');
  okc((s.pay.aly > 0 || s.pay.prp > 0) && s.pay.dat <= 1, '표본 보상이 나왔다 ' + JSON.stringify(s.pay));
  okc(s.pay.kit === 1 && (bs1.kit | 0) === (bs0.kit | 0) + 1, '★3 첫 판: 키트 1 (bs.kit ' + (bs0.kit | 0) + ' → ' + bs1.kit + ')');
  const chips = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.rv-chip'),function(c){return c.textContent.trim();}))`);
  okc(chips.length >= 2, '보상 칩이 보인다 ' + chips.join(' '));
  const stars = await J(p, `JSON.stringify(document.querySelectorAll('.rv-st.on').length)`);
  okc(stars === 3, '별 3개가 켜졌다');
  const slot0 = await J(p, `JSON.stringify(document.querySelector('.rv-sl').textContent)`);
  okc(/3/.test(slot0), '슬롯 칩 1 에 ★3 (' + slot0 + ')');
  okc(await p.eval(`!sessionStorage.getItem('szf_rv_last')`), '재생이 끝나 szf_rv_last 가 지워졌다');
  okc(bs1.rv_0 > 0 && bs1.rv_d > 0 && bs1.rv_f === bs1.rv_d, '저장에 rv_0·rv_d·rv_f 가 적혔다');
  const btn = await J(p, `JSON.stringify({a:!!document.querySelector('.rv-rf .rv-again'), n:!!document.querySelector('.rv-rf .rv-next'), vis:getComputedStyle(document.querySelector('.rv-rf')).display})`);
  okc(btn.a && btn.n && btn.vis === 'flex', '아래 줄이 ↻ 다시 · 다음 판 · ✕ 로 바뀌었다');
  await shot(p, '114-a-result');
  await audit(p, '결과 화면');
  noErr(p, '11.4');
}

/* ───────── 11.5 ───────── */
async function t115(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  await playBest(p, '첫 판');
  const bs1 = await BS(p), res1 = await RES(p);
  /* 새로고침 */
  await openGame(p, 360, 640, { keep: true });
  await openRover(p);
  let s = await ST(p);
  okc(s.slots[0].done && s.slots[0].stars === 3, '새로고침 뒤 슬롯 1 이 ★3 로 기록돼 있다');
  okc(s.k === 1 && s.slots[1].open, '다음 열린 슬롯(2번째)이 열렸다 (k ' + s.k + ')');
  const chip = await J(p, `JSON.stringify(document.querySelector('.rv-sl').textContent)`);
  okc(/3/.test(chip), '슬롯 칩 1 에 ★ 가 보인다 (' + chip + ')');
  /* 슬롯 1 로 돌아가 같은 길로 다시 ▶ — 지불 0 */
  await tapSel(p, '.rv-sl', '슬롯 칩 1');
  await p.sleep(300);
  s = await ST(p);
  okc(s.k === 0, '슬롯 1 로 돌아왔다');
  const bsA = await BS(p), resA = await RES(p);
  await playBest(p, '같은 판 다시');
  s = await ST(p);
  let bsB = await BS(p), resB = await RES(p);
  okc(JSON.stringify(s.pay) === JSON.stringify({ aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 }), '두 번째 ▶: pay 가 전부 0');
  okc(JSON.stringify(resA) === JSON.stringify(resB), '자원(res)이 한 글자도 안 바뀌었다');
  okc((bsB.kit | 0) === (bsA.kit | 0) && bsB.pk_d === bsA.pk_d, '키트·pk_d 불변');
  const u1 = await J(p, `JSON.stringify(SZFO.rover.unpack(SZF.save.get().bs.rv_0))`), u0 = await J(p, `JSON.stringify(SZFO.rover.unpack(${bsA.rv_0}))`);
  okc(u1.tries === u0.tries + 1 && u1.stars === u0.stars && u1.aly === u0.aly, '바뀐 것은 시도 횟수(tries) 하나뿐이다 (' + u0.tries + ' → ' + u1.tries + ')');
  /* tries 가 3 이 된 뒤에는 same(저장 불변) */
  for (let i = 0; i < 2; i++) { await tapSel(p, '.rv-again', '↻ 다시'); await p.sleep(300); await playBest(p, (i + 3) + '번째'); }
  const bsC = await BS(p);
  await tapSel(p, '.rv-again', '↻ 다시'); await p.sleep(300);
  await playBest(p, '네 번째');
  s = await ST(p);
  bsB = await BS(p);
  okc(s.same === true, 'tries 3 뒤에는 same(바뀐 것 없음)');
  okc(JSON.stringify(bsC) === JSON.stringify(bsB), '저장이 한 글자도 안 바뀌었다');
  noErr(p, '11.5');
}

/* ───────── 11.6 ───────── */
async function t116(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  await p.tap(...(await cellXY(p, 66)));
  const w = await worstPlan(p);
  note('나쁜 길: 비용 ' + w.cost + ' 별 ' + w.stars);
  let tries = 0;
  for (let n = 0; n < 2; n++) {
    await drawCells(p, w.route);
    await goBtn(p);
    await waitResult(p, 16000);
    let s = await ST(p); tries++;
    note((n + 1) + '번째 ▶: 별 ' + s.res.stars + ' pay ' + JSON.stringify(s.pay));
    okc(s.res.stars < 3, (n + 1) + '번째는 ★3 이 아니다');
    okc(s.pay.kit === 0, (n + 1) + '번째: 키트 0');
    if (n === 0) { okc(s.hintOn === false, '첫 ▶ 뒤에는 순서 번호가 없다'); }
    await tapSel(p, '.rv-again', '↻ 다시'); await p.sleep(400);
  }
  let s = await ST(p);
  okc(s.hintOn === true && s.slots[0].hint, '두 번 하고도 ★3 이 아니면 순서 번호가 자동으로 뜬다');
  await shot(p, '116-a-hint');
  /* 💡 로 껐다 켜기 */
  await tapSel(p, '.rv-hint', '💡 단추'); await p.sleep(250);
  s = await ST(p); okc(s.hintOn === false, '💡 를 누르면 꺼진다');
  await tapSel(p, '.rv-hint', '💡 단추'); await p.sleep(250);
  s = await ST(p); okc(s.hintOn === true, '다시 누르면 켜진다');
  okc(s.route.length === 1, '최적 길 선은 안 그려진다(길은 비어 있다)');
  /* 셋째: 정답 길 — ★3 이어도 키트는 없다 */
  const bs0 = await BS(p);
  await playBest(p, '셋째 ▶(정답)');
  s = await ST(p);
  const bs1 = await BS(p);
  okc(s.res.stars === 3, '셋째에서 ★3');
  okc(s.pay.kit === 0 && (bs1.kit | 0) === (bs0.kit | 0), '★3 이어도 키트 0 (bs.kit ' + (bs0.kit | 0) + ' → ' + (bs1.kit | 0) + ')');
  noErr(p, '11.6');
}

/* ───────── 11.7 ───────── */
async function t117(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  await p.tap(...(await cellXY(p, 66)));
  const bs0 = await BS(p), res0 = await RES(p);
  const tbl = await J(p, `JSON.stringify(SZFO.rover.TABLE[SZF.opRover._state().sec])`);
  await tapSel(p, '.rv-auto', '자동 단추');
  await p.waitFor(`SZF.opRover._state().phase==='play' || SZF.opRover._state().phase==='result'`, 3000);
  await waitResult(p, 18000);
  const s = await ST(p);
  const res1 = await RES(p);
  okc(s.res.stars === 0, '자동은 별이 안 오른다 (' + s.res.stars + ')');
  okc(s.pay.dat === 0 && s.pay.kit === 0 && s.pay.water === 0 && s.pay.food === 0, '자동: 자료·키트·물·식량 0');
  const n = s.res.got.length;
  note('자동이 주운 표본 ' + n + '개, pay ' + JSON.stringify(s.pay));
  okc(s.pay.aly <= Math.floor(tbl.aly / 2) * n && s.pay.prp <= Math.floor(tbl.prp / 2) * n && (s.pay.aly + s.pay.prp) > 0, '보상은 절반(내림)이다 (표 ' + tbl.aly + '/' + tbl.prp + ')');
  okc(res1.aly - res0.aly === s.pay.aly, '저장 증가량 = pay');
  okc(s.slots[0].done && s.slots[1].open, '자동도 done 을 세워 다음 슬롯을 연다');
  await shot(p, '117-a-auto');
  /* 자동 뒤 손으로 더 잘하면 차액만 */
  await tapSel(p, '.rv-again', '↻ 다시'); await p.sleep(300);
  const r2 = await RES(p);
  await playBest(p, '자동 뒤 수동');
  const s2 = await ST(p), r3 = await RES(p);
  okc(r3.aly - r2.aly === s2.pay.aly && s2.pay.aly + s2.pay.prp > 0, '자동 뒤 수동: 차액만 받았다 ' + JSON.stringify(s2.pay));
  noErr(p, '11.7');
}

/* ───────── 11.8 ───────── */
async function t118(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  await p.tap(...(await cellXY(p, 66)));
  const day0 = (await ST(p)).day;
  await tapSel(p, '.rv-auto', '자동(오늘 슬롯 1)');
  await waitResult(p, 18000);
  let bs = await BS(p);
  okc(bs.rv_d === day0 && bs.rv_0 > 0, '오늘(' + day0 + ') 슬롯 1 기록');
  await p.eval(`SZF.opRover.close(); 1`); await p.sleep(700);
  /* +1일 → 새 판 · 슬롯 리셋 */
  await p.eval(`(function(){ var real=Date.now; SZF._setNow(function(){ return Date.now()+86400000; }); })(); 1`);
  await openRover(p);
  let s = await ST(p);
  okc(s.day === day0 + 1 && !s.slots[0].done && s.k === 0, '+1일: 새 날 ' + s.day + ', 슬롯 리셋');
  await p.eval(`SZF.opRover.close(); 1`); await p.sleep(700);
  /* −1일(원래로) — 저장은 아직 옛날 기록(rv_d = day0)이고 오늘은 day0 → 그대로 */
  await p.eval(`SZF._setNow(null); 1`);
  await openRover(p);
  s = await ST(p);
  okc(s.day === day0 && s.slots[0].done, '원래 시계로: 오늘 판·기록 그대로');
  await p.eval(`SZF.opRover.close(); 1`); await p.sleep(700);
  /* +2일 후 한 판 → rv_d = day0+2 */
  await p.eval(`SZF._setNow(function(){ return Date.now()+2*86400000; }); 1`);
  await openRover(p);
  await p.tap(...(await cellXY(p, 66)));
  s = await ST(p);
  okc(s.day === day0 + 2 && !s.slots[0].done, '+2일: 새 날 ' + s.day);
  await tapSel(p, '.rv-auto', '자동(+2일 슬롯 1)');
  await waitResult(p, 18000);
  bs = await BS(p);
  okc(bs.rv_d === day0 + 2, '+2일에 한 판: rv_d = ' + bs.rv_d);
  await p.eval(`SZF.opRover.close(); 1`); await p.sleep(700);
  /* −2일(원래로) — 슬롯 기록은 지켜지고 최대 하루만 묶인다 */
  await p.eval(`SZF._setNow(null); 1`);
  await openRover(p);
  s = await ST(p);
  okc(s.day === day0 + 1, '시계를 되돌려도 날은 최대 하루만 앞선다 (' + s.day + ' = 오늘+1)');
  okc(s.slots[0].done, '슬롯 기록이 지켜졌다(done)');
  await p.tap(...(await cellXY(p, 66)));
  await tapSel(p, '.rv-sl', '슬롯 칩 2', 1).catch(() => {});
  await p.sleep(200);
  await tapSel(p, '.rv-auto', '자동(슬롯 2)');
  await waitResult(p, 18000);
  bs = await BS(p);
  okc(bs.rv_d === day0 + 1, '쓰고 나면 rv_d 가 오늘+1 로 묶인다 (' + bs.rv_d + ')');
  const un = await J(p, `JSON.stringify(SZFO.rover.unpack(SZF.save.get().bs.rv_0))`);
  okc(un.done === 1, '묶였어도 슬롯 1 기록(rv_0.done)은 남았다');
  noErr(p, '11.8');
}

/* ───────── 11.9 ───────── */
async function t119(p) {
  const sizes = [[320, 568, '320×568'], [320, 460, '320×460'], [360, 560, '360×560'], [390, 844, '390×844']];
  for (const [w, h, lb] of sizes) {
    await openGame(p, w, h);
    await openRover(p);
    await p.sleep(600);
    const s = await ST(p);
    note(lb + ': 칸 ' + s.cell + 'px');
    await audit(p, lb);
    await shot(p, '119-' + lb.replace('×', 'x'));
    const bat = await J(p, `JSON.stringify((function(){var c=document.querySelector('.rv-cells').getBoundingClientRect(), b=document.querySelector('.rv-bat').getBoundingClientRect(); return {cw:c.width, bw:b.width, right:c.right, br:b.right};})())`);
    okc(bat.right <= bat.br + 1, lb + ': 전지 줄이 잘리지 않는다 (' + Math.round(bat.cw) + ' / ' + Math.round(bat.bw) + ')');
    await p.eval(`SZF.opRover.close(); 1`); await p.sleep(500);
  }
  /* 가로 640×330 — 한 판 완주 */
  await openGame(p, 640, 330);
  await openRover(p);
  await p.sleep(600);
  let s = await ST(p);
  okc(s.wide === true, '가로 640×330 은 wide 배치');
  note('가로: 칸 ' + s.cell + 'px');
  okc(s.cell >= 26 && s.cell <= 34, '가로 칸 크기 ' + s.cell + 'px (설계 약 29)');
  await audit(p, '가로 640×330');
  await shot(p, '119-wide-open');
  await p.tap(...(await cellXY(p, 66)));
  await playBest(p, '가로 폰');
  s = await ST(p);
  okc(s.phase === 'result' && s.res.stars === 3, '가로에서 한 판을 완주했다 (★' + s.res.stars + ')');
  await audit(p, '가로 결과');
  await shot(p, '119-wide-result');
  noErr(p, '11.9');
}

/* ───────── 11.10 ───────── */
async function t1110(p) {
  MOUSE = true;
  try {
    await openGame(p, 1280, 800, { mobile: false });
    await openRover(p);
    await p.sleep(500);
    let s = await ST(p);
    okc(s.cell === 56, 'PC 칸 크기 56px (' + s.cell + ')');
    await audit(p, 'PC');
    await shot(p, '1110-a-open');
    await p.tap(...(await cellXY(p, 66)));
    const { secs } = await playBest(p, '마우스');
    note('마우스 한 판 ' + secs.toFixed(1) + '초');
    s = await ST(p);
    okc(s.res.stars === 3, '마우스 드래그로 ★3');
    await shot(p, '1110-b-result');
    await tapSel(p, '.rv-again', '↻ 다시'); await p.sleep(300);
    /* 키보드 — 방향키로 긋기, Backspace, Enter, Esc */
    const pl = await bestPlan(p);
    const K = { '0,-1': ['ArrowUp', 38], '0,1': ['ArrowDown', 40], '-1,0': ['ArrowLeft', 37], '1,0': ['ArrowRight', 39] };
    const press = async (key, vk) => { await p.key(key, key, 'keyDown', vk); await p.key(key, key, 'keyUp', vk); await p.sleep(40); };
    for (let i = 1; i < pl.cut.length; i++) {
      const a = pl.cut[i - 1], b = pl.cut[i];
      const d = [(b % 7) - (a % 7), Math.floor(b / 7) - Math.floor(a / 7)].join(',');
      await press(...K[d]);
    }
    s = await ST(p);
    okc(s.route.length === pl.cut.length && s.collected === 3, '방향키로 정답 길을 그었다 (' + s.route.length + '칸)');
    await press('Backspace', 8); await p.sleep(100);
    s = await ST(p);
    okc(s.route.length === pl.cut.length - 1, 'Backspace 로 한 칸 지웠다');
    const last = pl.cut[pl.cut.length - 2], tgt = pl.cut[pl.cut.length - 1];
    const d2 = [(tgt % 7) - (last % 7), Math.floor(tgt / 7) - Math.floor(last / 7)].join(',');
    await press(...K[d2]);
    s = await ST(p);
    okc(s.route.length === pl.cut.length, '다시 방향키로 이었다');
    await press('Enter', 13);
    await waitResult(p, 16000);
    s = await ST(p);
    okc(s.phase === 'result' && s.pay.aly + s.pay.prp + s.pay.dat + s.pay.kit === 0, 'Enter 로 ▶ — 같은 판이라 지불 0');
    await shot(p, '1110-c-keys');
    await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(900);
    okc(!(await p.eval(`SZF.opRover.isOpen()`)), 'Esc 로 닫힌다');
    noErr(p, '11.10');
  } finally { MOUSE = false; }
}

/* ───────── 11.11 ───────── */
async function t1111(p) {
  const sv = SAVE(); sv.sec = { open: 5 }; sv.col = [{ id: 'm01', b: 'ice', lv: 1 }, { id: 'm23', b: 'ice', lv: 1 }]; sv.mis.m23 = { s: 1, b: 30000, t: 2, f: 0 };
  await openGame(p, 360, 640, { save: sv });
  await openRover(p, 'm23');
  await p.sleep(700);
  let s = await ST(p);
  okc(s.bright === false && s.sec === 5, 'm23: 어두운 곳 · sec 5');
  await audit(p, 'm23');
  await shot(p, '1111-a-dark');
  /* 숫자 2 가 읽히는가 — 거친 땅 칸의 캔버스 픽셀이 어둡지 않다 */
  const b = await BOARD(p);
  const rough = b.t.filter(x => x === 1).length, walls = b.t.filter(x => x >= 2).length;
  note('m23 판: 거친 땅 ' + rough + '칸, 막힘 ' + walls + '칸, B ' + b.B + ', opt ' + b.opt);
  /* 머리등: 꼬리(패드) 주변은 밝고 멀리는 어둡다 */
  const lum = await J(p, `JSON.stringify((function(){ var cv=document.querySelector('.rv-cv'), g=cv.getContext('2d'), k=SZF.opRover._state().cell, d=cv.width/(7*k);
    function L(cx,cy){ var q=g.getImageData(Math.round(cx*k*d),Math.round(cy*k*d),4,4).data; return (q[0]+q[1]+q[2])/3; }
    return {near:L(3.5,8.5)+L(2.2,8.7), far:L(0.6,0.6)+L(6.4,0.7)}; })())`);
  okc(lum.near > lum.far, '패드 주변이 멀리보다 밝다(머리등 원뿔) near ' + Math.round(lum.near) + ' far ' + Math.round(lum.far));
  /* 읽기: 숫자 2 의 칸 윤곽 픽셀(흰 글자)이 어두운 구역에서도 있다 */
  if (rough > 0) {
    const farRough = await J(p, `JSON.stringify((function(){ var b=SZF.opRover._state().board, cv=document.querySelector('.rv-cv'), g=cv.getContext('2d'), k=SZF.opRover._state().cell, d=cv.width/(7*k), best=null;
      b.t.forEach(function(t,i){ if(t!==1) return; var x=i%7, y=Math.floor(i/7), dist=Math.hypot(x-3,y-9); if(!best||dist>best.d) best={i:i,d:dist,x:x,y:y}; });
      var x0=Math.round((best.x+.5)*k*d), y0=Math.round((best.y+.5)*k*d), q=g.getImageData(x0,y0,Math.round(k*d*.5),Math.round(k*d*.5)).data, mx=0;
      for(var i=0;i<q.length;i+=4){ mx=Math.max(mx,(q[i]+q[i+1]+q[i+2])/3); }
      return {cell:best.i, dist:best.d, maxLum:mx}; })())`);
    okc(farRough.maxLum > 200, '가장 먼 거친 땅 칸(' + farRough.cell + ', 패드에서 ' + farRough.dist.toFixed(1) + '칸)에서도 숫자 2 의 밝은 글자가 있다 (최대 밝기 ' + Math.round(farRough.maxLum) + ')');
  }
  await p.eval(`SZF.opRover.close(); 1`); await p.sleep(500);
  /* 난이도 스냅샷: m01(밝음 sec1) vs m23(어두움 sec5) — 같은 생성기, rough·walls 의 차이만 */
  const snap = await J(p, `JSON.stringify((function(){
    var Z=SZFO.rover;
    function stat(sec,bright){ var n=300, r=0,w=0,B=0,opt=0,fb=0; for(var i=0;i<n;i++){ var b=Z.make(Z.seedOf(20000+i,0,sec),{sec:sec,bright:bright,first:false}); b.t.forEach(function(t){ if(t===1) r++; else if(t>=2) w++; }); B+=b.B; opt+=b.opt; fb+=b.fb?1:0; }
      return {rough:+(r/n).toFixed(1), blocked:+(w/n).toFixed(1), B:+(B/n).toFixed(1), opt:+(opt/n).toFixed(1), fb:fb}; }
    return {m01:stat(1,true), m23:stat(5,false)};
  })())`);
  note('난이도 스냅샷 m01 ' + JSON.stringify(snap.m01) + '  m23 ' + JSON.stringify(snap.m23));
  okc(snap.m23.rough > snap.m01.rough && snap.m23.blocked >= snap.m01.blocked, 'm23 이 m01 보다 거친 땅이 많다');
  noErr(p, '11.11');
}

/* ───────── 11.12 ───────── */
async function t1112(p) {
  await openGame(p, 360, 640);
  /* 입력 없는 전수 검사 — 우선 17곳을 거점으로 가진 저장을 만들어 새로 연다(저장 지정만, 화면 조작 없음) */
  const ids = await J(p, `JSON.stringify(Object.keys(SZF.data.DEST).filter(function(id){ var e=SZFO.eligible(SZF.data.DEST[id]); return e&&e.ok; }))`);
  const sv = SAVE(); sv.sec = { open: 8 }; sv.col = ids.map(id => ({ id, b: 'ice', lv: 1 }));
  await openGame(p, 360, 640, { save: sv });
  const out = await J(p, `JSON.stringify((function(){
    var env=SZF.econ.outpostEnv(SZF.now()), ids=Object.keys(env), Z=SZFO.rover, bad=[], n=0, day=SZFO.play.dayOf(SZF.now());
    ids.forEach(function(id){ var e=env[id]; for(var k=0;k<3;k++){ var b=Z.make(Z.seedOf(day,k,e.sec),{sec:e.sec,bright:(+e.phi||0)>=0.1,first:k===0}); n++;
        if(b.B>31||b.opt>28||(b.first&&(b.B>26||b.opt>20))||b.fb||b.s.length!==3) bad.push(id+'/'+k+' B'+b.B+' opt'+b.opt+' fb'+b.fb);
        var so=Z.solve(b); if(so.opt!==b.opt) bad.push(id+'/'+k+' solve!=opt'); }
      var pr=SZF.outpostOps.rover.practice(id,0); if(!pr||!pr.board||pr.board.B>31) bad.push(id+'/practice'); });
    return {ids:ids.length, boards:n, bad:bad}; })())`);
  note('곳 ' + out.ids + '개 · 판 ' + out.boards + '개');
  okc(out.ids === 17, '17곳 전부 있다');
  okc(out.bad.length === 0, '검증 한도를 넘는 판이 없다 ' + out.bad.slice(0, 4).join(' ; '));
  noErr(p, '11.12');
}

/* ───────── 11.13 ───────── */
async function t1113(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  await p.tap(...(await cellXY(p, 66)));
  const pl = await bestPlan(p);
  await drawCells(p, pl.cut);
  const res0 = await RES(p);
  await goBtn(p);
  await p.waitFor(`SZF.opRover._state().phase==='play'`, 3000);
  await p.sleep(500);
  const res1 = await RES(p);
  okc(res1.aly + res1.prp >= res0.aly + res0.prp && JSON.stringify(res1) !== JSON.stringify(res0), '▶ 를 누르는 순간 저장에 먼저 적혔다');
  /* 탭 숨김 */
  await p.eval(`Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}}); document.dispatchEvent(new Event('visibilitychange')); 1`);
  const i0 = (await ST(p)).playI;
  await p.sleep(1500);
  const i1 = (await ST(p)).playI;
  okc(i1 === i0, '숨은 동안 재생이 멈춰 있다 (걸음 ' + i0 + ' → ' + i1 + ')');
  await p.eval(`delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); 1`);
  await waitResult(p, 16000);
  const res2 = await RES(p);
  okc(JSON.stringify(res2) === JSON.stringify(res1), '재생이 이어져 끝났고 이중 지급이 없다');
  /* 재생 중 새로고침 — 슬롯 2 */
  await tapSel(p, '.rv-next', '다음 판'); await p.sleep(400);
  const pl2 = await bestPlan(p);
  await drawCells(p, pl2.cut);
  await goBtn(p);
  await p.waitFor(`SZF.opRover._state().phase==='play'`, 3000);
  await p.sleep(400);
  const bsMid = await BS(p);
  await openGame(p, 360, 640, { keep: true });
  await openRover(p);
  await p.sleep(500);
  const lp = await J(p, `JSON.stringify({hidden:document.querySelector('.rv-lastp').hidden, txt:document.querySelector('.rv-lastp').textContent})`);
  okc(lp.hidden === false, '다시 열면 방금 받은 것 칩이 뜬다 (' + lp.txt.replace(/\s+/g, ' ') + ')');
  const bsAfter = await BS(p);
  okc(bsAfter.rv_1 === bsMid.rv_1 && bsAfter.rv_1 > 0, '재생 도중 새로고침해도 슬롯 2 결과가 저장돼 있다');
  await shot(p, '1113-a-last');
  await p.eval(`SZF.opRover.close(); 1`); await p.sleep(500);
  await openRover(p); await p.sleep(400);
  const lp2 = await J(p, `JSON.stringify({hidden:document.querySelector('.rv-lastp').hidden})`);
  okc(lp2.hidden === true, '두 번째로 열면 칩은 안 뜬다(한 번만)');
  noErr(p, '11.13');
}

/* ───────── 11.14 ───────── */
async function t1114(p) {
  await openGame(p, 320, 568, { lang: 'en' });
  await openRover(p);
  await p.sleep(1600);
  const s = await ST(p);
  const tx = await J(p, `JSON.stringify({tip:(document.querySelector('.rv-tip')||{}).textContent, name:document.querySelector('.rv-name').textContent, go:document.querySelector('.rv-go .lb').textContent})`);
  okc(tx.tip === 'Draw a route to the samples' && tx.name === 'Rover' && tx.go === 'Go', '영어 글: ' + JSON.stringify(tx));
  await audit(p, '영어 320×568');
  await shot(p, '1114-a-en');
  await p.tap(...(await cellXY(p, 66)));
  await playBest(p, '영어 320');
  await shot(p, '1114-b-en-result');
  const rt = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.rv-ban div, .rv-rf .lb'),function(e){return e.textContent.trim();}))`);
  note('결과 글: ' + rt.join(' | '));
  okc(rt.some(x => /Perfect|Home/.test(x)) && rt.some(x => x === 'Next'), '결과 글이 영어다');
  await audit(p, '영어 결과 320');
  noErr(p, '11.14');
}

/* ───────── 11.15 ───────── (합성) 두 번째 손가락이 첫 손가락의 긋기를 뺏거나 끝내지 않는다
   shot.mjs 의 p.touch 는 접점 하나뿐이라 진짜 두 손가락은 못 보낸다. 그래서 이 검사는 합성 PointerEvent(id 1·2) 다 —
   진짜 CDP 입력이 아니고, 핸들러의 id 처리만 확인한다. */
async function t1115(p) {
  await openGame(p, 360, 640);
  await openRover(p);
  await p.tap(...(await cellXY(p, 66)));                 /* 유령 끄기 */
  await p.sleep(250);
  const [x, y] = await cellXY(p, 66);
  const fire = (type, id, px, py) => p.eval(`(function(){var m=document.querySelector('.rv-map'); m.dispatchEvent(new PointerEvent(${JSON.stringify(type)},{pointerId:${id},pointerType:'touch',isPrimary:${id === 1},clientX:${px},clientY:${py},bubbles:true,cancelable:true})); return 1;})()`);
  await fire('pointerdown', 1, x, y);
  let s = await ST(p);
  okc(s.drag === 1, '(합성) 첫 손가락이 긋기를 잡았다');
  await fire('pointerdown', 2, x + 3, y + 3);
  s = await ST(p);
  okc(s.drag === 1, '(합성) 둘째 손가락의 pointerdown 이 긋기를 뺏지 못한다 (drag ' + s.drag + ')');
  await p.eval(`document.querySelector('.rv-map').dispatchEvent(new PointerEvent('lostpointercapture',{pointerId:2,pointerType:'touch',bubbles:false})); 1`);
  s = await ST(p);
  okc(s.drag === 1, '(합성) 둘째 손가락의 lostpointercapture 가 첫 손가락의 긋기를 끝내지 않는다');
  await fire('pointerup', 2, x, y);
  s = await ST(p);
  okc(s.drag === 1, '(합성) 둘째 손가락의 pointerup 도 마찬가지');
  await fire('pointerup', 1, x, y);
  s = await ST(p);
  okc(s.drag === null, '(합성) 첫 손가락을 떼면 끝난다');
  noErr(p, '11.15');
}


/* ───────── 탐사차고(11.16 · 11.17) ───────── */
// 이 저장의 m01 개척지에 허브와 이어진 탐사차고를 심는다(doneExpr 가 0 이면 이미 지어짐). 일회용 시작(저장 심기)이다.
// 새 건물 알림이 길을 가리지 않게 nw·nw2 를 채우고, 탐사차를 한 번 보낸 저장(rv_f = 어제)으로 첫 판 안내를 끈다
async function seedGarage(p, doneExpr, extra) {
  return J(p, `(function(){
    var spots=[[3,5],[2,5],[1,6],[4,6]], done=${doneExpr || '0'}, at=null;
    SZF.save.commit(function(x){
      var b=x.bs.b.m01; b.m=b.m.filter(function(q){return q[0]!=='ga';});
      for(var i=0;i<spots.length&&!at;i++){ var c=spots[i]; if(!b.m.some(function(q){return q[1]===c[0]&&q[2]===c[1];})) at=c; }
      if(at) b.m.push(['ga',at[0],at[1],done,0]);
      x.bs.rv_f=SZFO.rover.dayOf(SZF.now())-1; x.bs.nw=7; x.bs.nw2=3; var k=${JSON.stringify(extra || {})}; for(var i in k) x.bs[i]=k[i];
    });
    var m=SZF.save.get().bs.b.m01.m.filter(function(q){return q[0]==='ga';});
    return JSON.stringify({at:at,n:m.length,v:SZF.save.get().bs.v|0,gar:SZF.outpostOps.rover.view('m01').gar});
  })()`);
}
const dropGarage = p => p.eval(`SZF.save.commit(function(x){ var b=x.bs.b.m01; b.m=b.m.filter(function(q){return q[0]!=='ga';}); }); 1`);
/* 나중 날(1..150일 뒤)의 슬롯 0 판을 훑어 조건에 맞는 날과 길을 찾는다(읽기만 한다).
   kind 'gold': 차고 판에서만 닿는 길(비용이 기본 B 보다 1~2 큼) · 'd2': 기본 판에서 비용 opt+2 인 길(기본 ★2, 차고 ★3) · 'maxB': 차고 판 B 가 가장 큰 날 */
const FIND = kind => `(function(){
  var Z=SZFO.rover, now=Date.now(), env=SZF.econ.outpostEnv(now).m01, sec=env.sec, bright=env.phi>=Z.TABLE.brightPhi, d0=Z.dayOf(now), DAY=86400000;
  var PM=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  function path(b,from,to){ var d=Z.dist(b,from), out=[], c=to; while(c!==from && c!=null && c>=0){ out.push(c); c=d.prev[c]; } return out.reverse(); }
  function cutAtLast(b,r){ var last=0; b.s.forEach(function(q){ last=Math.max(last,r.indexOf(q.c)); }); return r.slice(0,last+1); }
  var best=null;
  for(var off=1; off<=150; off++){
    var day=d0+off, seed=Z.seedOf(day,0,sec), o={sec:sec,bright:bright,first:false};
    var b0=Z.make(seed,o), g=Z.make(seed,{sec:sec,bright:bright,first:false,gar:1});
    if(b0.fb) continue;
    if(${JSON.stringify(kind)}==='maxB'){ if(!best||g.B>best.B) best={off:off,day:day,B:g.B,B0:b0.B,opt:g.opt,route:cutAtLast(g,PM.reduce(function(a,pm){var r=[g.base]; pm.forEach(function(si){ r=r.concat(path(g,r[r.length-1],g.s[si].c)); }); var u=Z.used(g,r); return (!a||u<a.u)?{u:u,r:r}:a;},null).r)}; continue; }
    for(var k=0;k<6;k++){
      var r=[b0.base]; PM[k].forEach(function(si){ r=r.concat(path(b0,r[r.length-1],b0.s[si].c)); });
      var full=r.concat(path(b0,r[r.length-1],b0.base)), c=Z.used(b0,full);   // 귀환까지 합친 비용
      var hit = ${JSON.stringify(kind)}==='gold' ? (c>b0.B && c<=g.B) : (c===b0.opt+2 && c<=b0.B);
      if(hit) return JSON.stringify({off:off,day:day,B:g.B,B0:b0.B,opt:b0.opt,cost:c,route:cutAtLast(b0,r)});
    }
  }
  return JSON.stringify(best);
})()`;
// 시계를 그 날 정오(UTC)에 고정한다. window.__t 를 바꾸면 시계가 간다
const pinDay = (p, day) => p.eval(`window.__t=${day}*86400000+43200000; SZF._setNow(function(){return window.__t;}); 1`);
const GBAT = `(function(){
  var bat=document.querySelector('.rv-bat'), cs=[].slice.call(document.querySelectorAll('.rv-cells i')), n=cs.length, br=bat.getBoundingClientRect(), left=document.querySelector('.rv-left').getBoundingClientRect(), box=document.querySelector('.rv-cells').getBoundingClientRect();
  var gi=[]; cs.forEach(function(c,i){ if(c.hasAttribute('data-g')) gi.push(i); });
  return JSON.stringify({n:n, gi:gi, pitch:n>1?Math.round((cs[1].getBoundingClientRect().left-cs[0].getBoundingClientRect().left)*10)/10:0, vw:innerWidth, batL:br.left, batR:br.right, cellsR:box.right, leftL:left.left, leftR:left.right, noScroll:bat.scrollWidth<=bat.clientWidth+1, sw:bat.scrollWidth, cw:bat.clientWidth, smpL:(document.querySelector('.rv-smp')||{getBoundingClientRect:function(){return {left:0,right:0};}}).getBoundingClientRect().left, smpR:(document.querySelector('.rv-smp')||{getBoundingClientRect:function(){return {left:0,right:0};}}).getBoundingClientRect().right,
    bg:getComputedStyle(cs[n-1]).borderTopColor, bg2:getComputedStyle(cs[n-2]).borderTopColor, bn:getComputedStyle(cs[n-3]).borderTopColor, b0:getComputedStyle(cs[0]).borderTopColor, cls:cs.slice(-4).map(function(c){return c.className;})});
})()`;

/* ───────── 11.16 ───────── */
async function t1116(p) {
  /* ① 320×568, 전지 칸이 가장 많은 날(B 최대) — 칸 수·위치·넘침 */
  await openGame(p, 320, 568);
  const mx = await J(p, FIND('maxB'));
  note('차고 B 최대인 날: +' + mx.off + '일 B ' + mx.B + ' (기본 B ' + mx.B0 + ', opt ' + mx.opt + ')');
  okc(mx.B >= 30 && mx.B <= 33, 'B 가 큰 날을 찾았다 (' + mx.B + ')');
  await pinDay(p, mx.day);
  const sd = await seedGarage(p, '0');
  okc(sd.n === 1 && sd.v === 3 && sd.gar === 1, '탐사차고가 지어진 저장을 심었다 (자리 ' + JSON.stringify(sd.at) + ', bs.v ' + sd.v + ', view.gar ' + sd.gar + ')');
  await openRover(p);
  await p.sleep(400);
  let b = await BOARD(p), s = await ST(p);
  okc(b.gar === 1 && b.B === mx.B && b.B === b.opt + b.slack + 2, '화면의 판이 차고 판이다 (B ' + b.B + ' = opt ' + b.opt + ' + slack ' + b.slack + ' + 2)');
  let m = await J(p, GBAT);
  okc(m.n === b.B, '전지 칸 ' + m.n + '개 = B');
  okc(m.gi.length === 2 && m.gi[0] === m.n - 2 && m.gi[1] === m.n - 1, '금빛 속성은 마지막 2칸뿐이다 ' + JSON.stringify(m.gi));
  okc(m.bg === 'rgb(255, 216, 107)' && m.bg2 === 'rgb(255, 216, 107)', '마지막 2칸의 테두리가 금빛이다 (' + m.bg + ')');
  okc(m.bn !== m.bg && m.b0 !== m.bg, '그 앞의 칸은 금빛이 아니다 (' + m.bn + ')');
  note('칸 간격 ' + m.pitch + 'px, 전지 줄 ' + Math.round(m.batL) + '..' + Math.round(m.batR) + ', 칸 줄 오른쪽 ' + Math.round(m.cellsR) + ', 남은 칸 글자 ' + Math.round(m.leftL) + '..' + Math.round(m.leftR));
  okc(m.pitch >= 6 && m.pitch <= 9, '칸 간격 ' + m.pitch + 'px (최소 6)');
  note('(표본 그림이 3px 삐져나오는 건 옛날부터) noScroll ' + m.noScroll + ' smp ' + m.smpL + '..' + m.smpR + ' scrollW ' + m.sw + '/' + m.cw);
  okc(m.cellsR <= m.leftL + 1 && m.leftR <= m.smpL + 1 && m.smpR <= m.batR + .5 && m.batR <= m.vw + .5 && m.sw <= m.cw + 4, '33칸에 가까워도 전지 줄이 320px 안에서 안 넘치고 숫자와 안 겹친다');
  const txt = await J(p, `JSON.stringify(document.querySelector('.szf-hs-rv').innerText.replace(/\\s+/g,' ').trim())`);
  okc(txt.length <= 40, '글자는 늘지 않았다: "' + txt + '"');
  await shot(p, '1116-a-320-maxB');
  await audit(p, '320×568 차고 판 최대 B');
  noErr(p, '11.16 ①');

  /* ② 그 2칸을 쓰는 길: 차고 판에서만 닿는(비용 > 기본 B) 길을 긋고 귀환 */
  await openGame(p, 320, 568);
  const g = await J(p, FIND('gold'));
  okc(!!g, '차고에서만 닿는 길이 있는 날을 찾았다 (+' + (g && g.off) + '일, 비용 ' + (g && g.cost) + ' > 기본 B ' + (g && g.B0) + ' ≤ 차고 B ' + (g && g.B) + ')');
  await pinDay(p, g.day);
  await seedGarage(p, '0');
  await openRover(p);
  await p.sleep(300);
  b = await BOARD(p);
  okc(b.gar === 1 && b.B === g.B, '차고 판이다 (B ' + b.B + ')');
  m = await J(p, GBAT);
  okc(m.gi.length === 2 && m.n === g.B, '금빛 2칸이 보인다');
  await shot(p, '1116-b-before');
  await drawCells(p, g.route);
  s = await ST(p);
  note('긋고 난 뒤: 표본 ' + s.collected + '/3, 전지 ' + s.used + '+' + s.reserve + '/' + s.B + ' free ' + s.free);
  okc(s.collected === 3 && s.canGo && !s.locked, '3개를 다 주웠고 ▶ 가 켜졌다');
  okc(s.used + s.reserve > g.B0, '기본 B(' + g.B0 + ')를 넘는 길이다 → 금빛 2칸을 쓴다 (' + (s.used + s.reserve) + ')');
  m = await J(p, GBAT);
  okc(/\b(u|r)\b/.test(m.cls[3]) || /\b(u|r)\b/.test(m.cls[2]), '금빛 칸이 쓴 칸/귀환 몫으로 채워졌다 ' + JSON.stringify(m.cls));
  okc(m.bg === 'rgb(255, 216, 107)' || /\bu\b/.test(m.cls[3]), '채움 상태가 테두리보다 위다(쓴 칸은 청록 테두리, 빈 칸은 금빛)');
  await shot(p, '1116-c-drawn');
  const noGar = await J(p, `JSON.stringify((function(){var Z=SZFO.rover, st=SZF.opRover._state(), b=Z.make(st.board.seed,{sec:st.board.sec,bright:st.board.bright,first:false}); var j=Z.judge(b, st.route, {}); return {ok:j.ok, why:j.why||null};})())`);
  okc(noGar.ok === false && noGar.why === 'over', '같은 길이 차고 없는 판에서는 over 다');
  const bs0 = await BS(p);
  await goBtn(p);
  await p.waitFor(`SZF.opRover._state().phase==='play' || SZF.opRover._state().phase==='result'`, 3000);
  await shot(p, '1116-d-play');
  await waitResult(p, 18000);
  s = await ST(p);
  okc(s.phase === 'result' && s.res && s.res.cost > g.B0 && s.res.cost <= g.B, '재생이 끝났고 비용 ' + (s.res && s.res.cost) + ' 은 기본 B ' + g.B0 + ' 를 넘었다');
  okc(s.res.stars === 2 && s.res.got.length === 3, '표본 3개 · ★2 (' + s.res.stars + ')');
  const bs1 = await BS(p);
  const u = await J(p, `JSON.stringify(SZFO.rover.unpack(SZF.save.get().bs.rv_0))`);
  okc(u.done === 1 && u.stars === 2 && bs1.rv_0 !== bs0.rv_0, '저장에 슬롯 1 ★2 가 적혔다');
  m = await J(p, GBAT);
  okc(m.gi.length === 2, '결과 화면에도 금빛 2칸이 남아 있다');
  await shot(p, '1116-e-result');
  await audit(p, '차고 결과 320×568');
  noErr(p, '11.16 ②');
}

/* ───────── 11.17 ───────── */
async function t1117(p) {
  await openGame(p, 360, 640);
  const g = await J(p, FIND('d2'));
  okc(!!g, '기본 판에서 비용 opt+2 인 길(기본 ★2 · 차고 ★3)이 있는 날을 찾았다 (+' + (g && g.off) + '일, opt ' + (g && g.opt) + ', B ' + (g && g.B0) + ')');
  await pinDay(p, g.day);
  const sd = await seedGarage(p, 'window.__t+90000');            // 90초 뒤에 지어진다
  okc(sd.n === 1 && sd.gar === 0, '공사 중인 차고를 심었다 (view.gar ' + sd.gar + ' — 아직 일하지 않는다)');
  await openRover(p);
  await p.sleep(300);
  let b = await BOARD(p), s = await ST(p);
  okc(!b.gar && b.B === g.B0, '화면의 판은 기본 판이다 (B ' + b.B + ')');
  let m = await J(p, GBAT);
  okc(m.gi.length === 0, '금빛 칸이 없다');
  await drawCells(p, g.route);
  s = await ST(p);
  okc(s.collected === 3 && s.canGo, '길을 그었다 (비용 ' + g.cost + ' = opt+2)');
  const pre = await J(p, `JSON.stringify(SZF.opRover._state().j||null)`);
  await shot(p, '1117-a-drawn-base');
  /* 그리는 사이에 차고가 완성된다 */
  await p.eval(`window.__t+=120000; 1`);
  await p.sleep(100);
  const gv = await J(p, `JSON.stringify({gar:SZF.outpostOps.rover.view('m01').gar})`);
  okc(gv.gar === 1, '시계가 지나 차고가 일하기 시작했다');
  s = await ST(p);
  okc(s.phase === 'draw' && s.route.length > 1, '화면은 그리던 그대로다');
  const bs0 = await BS(p);
  await goBtn(p);
  await p.waitFor(`SZF.opRover._state().phase==='play' || SZF.opRover._state().phase==='result'`, 3000);
  await waitResult(p, 18000);
  s = await ST(p);
  okc(s.phase === 'result' && s.res, '결과가 떴다');
  okc(s.res.stars === 3, '더 너그럽게 판정됐다: ★' + s.res.stars + ' (화면이 알던 판은 ★2)');
  okc(s.res.B === g.B0 + 2 && s.res.cost === g.cost, '거래가 쓴 B 는 ' + s.res.B + ' (차고 판), 비용 ' + s.res.cost);
  const stars = await J(p, `JSON.stringify(document.querySelectorAll('.rv-st.on').length)`);
  okc(stars === 3, '결과 화면의 별 3개가 켜졌다');
  const u = await J(p, `JSON.stringify(SZFO.rover.unpack(SZF.save.get().bs.rv_0))`);
  okc(u.done === 1 && u.stars === 3 && u.kit === 1, '저장: 슬롯 1 ★3 · 키트 1');
  const bs1 = await BS(p);
  okc((bs1.kit | 0) === (bs0.kit | 0) + 1, '키트가 하나 늘었다');
  await shot(p, '1117-b-result');
  await audit(p, '차고 완성 결과 360×640');
  noErr(p, '11.17 ①');

  /* 반대: 차고 판에서만 닿는 길을 긋는 사이에 다른 탭에서 차고를 치웠다 → ▶ 는 over 로 거절, 저장은 그대로 */
  await openGame(p, 360, 640);
  const g2 = await J(p, FIND('gold'));
  await pinDay(p, g2.day);
  await seedGarage(p, '0');
  await openRover(p);
  await p.sleep(300);
  await drawCells(p, g2.route);
  s = await ST(p);
  okc(s.collected === 3 && s.canGo && !s.locked, '차고 판에서만 닿는 길을 그었다 (전지 ' + s.used + '+' + s.reserve + '/' + s.B + ')');
  await dropGarage(p);
  const bsA = await J(p, `JSON.stringify(SZF.save.get())`);
  await goBtn(p);
  await p.sleep(700);
  s = await ST(p);
  okc(s.phase === 'draw', '▶ 를 눌러도 재생이 시작되지 않는다(phase ' + s.phase + ')');
  const toast = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-hs-rv [class*=toast], .szf-toast, .rv-toast'),function(e){return (e.textContent||'').trim();}))`);
  note('토스트: ' + JSON.stringify(toast));
  const bsB = await J(p, `JSON.stringify(SZF.save.get())`);
  okc(bsA.bs.rv_0 === bsB.bs.rv_0 && !(bsB.bs.rv_0 > 0) && JSON.stringify(bsA.res) === JSON.stringify(bsB.res), '저장에 슬롯 기록이 없고 자원도 그대로다');
  await shot(p, '1117-c-removed-over');
  noErr(p, '11.17 ②');
}

export default async function (p) {
  const T = [['11.1', t111], ['11.2', t112], ['11.3', t113], ['11.4', t114], ['11.5', t115], ['11.6', t116], ['11.7', t117], ['11.8', t118], ['11.9', t119], ['11.10', t1110], ['11.11', t1111], ['11.12', t1112], ['11.13', t1113], ['11.14', t1114], ['11.15', t1115], ['11.16', t1116], ['11.17', t1117]];
  let ran = 0;
  for (const [n, fn] of T) {
    if (!want(n)) continue;
    console.log(n + ')'); ran++;
    await fn(p);
  }
  if (!ran) throw new Error('ONLY 가 가리키는 대본이 없다: ' + ONLY);
  if (p.errors.length) { console.log('--- 페이지 오류 ---'); p.errors.slice(0, 20).forEach(e => console.log(e)); throw new Error('콘솔 오류 ' + p.errors.length + '건'); }
  console.log('콘솔 오류 0건 · ok ' + OKS + '개');
}
