/* 은하 개척 — 오늘의 지층(Daily Strata) 진짜 입력 검사 (OUTPOST_PLAY.md 8.A 의 A13, 번호 9.x).

     ONLY=9.1 SHOTS=<폴더> node scripts/frontier/shot.mjs scripts/frontier/outpost-daily.steps.mjs      (한 번에 4분을 넘기지 않게 ONLY 로 나눈다)

   엔진 함수를 불러 단계를 건너뛰지 않는다. 오직 CDP 터치·마우스·키만 쓴다. 예외는 ① 일회용 시작(저장을 심기·시계 고정) ② 정답 좌표를 아는 읽기(SZFO.daily.script) ③ 화면 상태를 읽는 것.
   어긋나면 예외를 던져 shot.mjs 가 0 이 아닌 코드로 끝난다.

     9.1   튜토리얼 판(첫 10초): 글 없이 읽힘 · 손가락 유령 0.4초 · 터치로 끝까지 · 합금 +8 · dyf=1 · 닫고 다시 열면 오늘 판
     9.2   완벽한 판(토 · 6×6 k7 lv3) 터치로 끝까지 — 별 3 · 합금 22 + 자료 1 · 카드 done 9.3 · 공유 9.4 · 새로고침 9.5(연습판 · 보상 0)
     9.6   헛삽·추측(바위 칸 · 이미 확정된 칸은 벌점 없음 · 두 번 연속이면 힌트 맥박) + 9.7 도움 사다리(줄 힌트 · 칸 힌트 · 별 2)
     9.8   자동 풀이(확인 한 번 · 5초 안 · 별 1 · 합금 6 · 보상 기회 소모)
     9.9   시계 이동(하루 뒤 #2 · 이틀 건너뜀 연속 1 · 되돌리면 받은 날은 got) + 9.10 다른 개척지(m23)
     9.11  화면 크기: 360×640 · 320×568 · 640×300(가로 전치) · 1280×800, 6×7(일) · 5×6(수)
     9.12  PC 키보드(방향키·Enter·H·A·S·Esc) + 9.14 손가락 빗나감(다른 칸에서 떼면 파기 없음)
     9.13  영어 · 320 폭
     9.15  낡은 판(이틀 뒤 끝냄) · 연습 결과엔 공유 없음 · 카드가 뜨기 전에 닫으면 토스트
     (9.11 에는 짧은 세로 화면 360×520·320×480·412×500·320×400 이 들어 있다) */
const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';
const SEEN = new Set(), RAN = new Set();           /* 묻힌 구역 이름 · 실제로 돈 구역 — ONLY 가 틀리면 아무것도 안 돌고 '성공'으로 끝나지 않게 */
const want = (...ns) => { ns.forEach(n => SEEN.add(String(n))); const on = !ONLY || ns.some(n => ONLY.split(',').indexOf(String(n)) >= 0); if(on) ns.forEach(n => RAN.add(String(n))); return on; };
const ok = (c, msg) => { if (!c) throw new Error('지층 검사 실패: ' + msg); console.log('  ok  ' + msg); };
const note = msg => console.log('  ..  ' + msg);
const J = async (p, js) => { const v = await p.eval(js); return v == null ? null : JSON.parse(v); };
const RECT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return null; var r=e.getBoundingClientRect(), c=getComputedStyle(e); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2,vis:c.visibility,disp:c.display,op:+c.opacity,hid:!!e.hidden,cls:e.className,txt:(e.innerText||'').replace(/\\s+/g,' ').trim()});})()`;
const HIT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return 'none'; var r=e.getBoundingClientRect(); var x=r.left+r.width/2, y=r.top+r.height/2; if(x<0||y<0||x>innerWidth||y>innerHeight) return 'offscreen'; var t=document.elementFromPoint(x,y); if(!t) return 'null'; if(e===t||e.contains(t)) return 'ok'; return 'covered:'+(t.className||t.tagName)+'';})()`;
async function rect(p, sel, i){ return J(p, RECT(sel, i)); }
let MOUSE = false;
async function tapAt(p, x, y){
  if(!MOUSE) return p.tap(x, y);
  await p.mouse(x, y, 'mouseMoved'); await p.sleep(30); await p.mouse(x, y, 'mousePressed'); await p.sleep(60); await p.mouse(x, y, 'mouseReleased'); await p.sleep(60);
}
async function tapSel(p, sel, what, i){
  const h = await p.eval(HIT(sel, i));
  ok(h === 'ok', what + ' 한가운데가 실제로 눌린다 (' + h + ')');
  const r = await rect(p, sel, i);
  await tapAt(p, r.cx, r.cy);
  return r;
}
async function shot(p, name){ if(SHOTS) await p.shot(SHOTS + '/' + name + '.png'); }

const NOON = 12 * 3600e3;
const SAVE = (lang, aly) => { const now = Date.now(); return { v: 2, rev: 1, created: now - 3600e3, upd: now, lastSeen: now, res: { prp: 20, aly: aly == null ? 100 : aly, dat: 2 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 1 }, mis: { m01: { s: 1, b: 30000, t: 2, f: 0 } }, col: [{ id: 'm01', b: 'ice', lv: 1 }], claim: now, set: { lang: lang || 'ko' } }; };
const CLK = (day, ms) => `(function(){var b=${day}*86400000+${ms == null ? NOON : ms},s=Date.now(); SZF._setNow(function(){return b+(Date.now()-s);}); return b;})()`;
const BS = async p => J(p, `JSON.stringify(SZF.save.get().bs)`);
const RES = async p => J(p, `JSON.stringify(SZF.save.get().res)`);
const ST = async p => J(p, `JSON.stringify(SZF.opDaily._state())`);
const cons = p => (p.errors || []).slice();

/* 개척지를 가진 새 프로필로 시작: 시계를 날(day)의 정오로 고정하고 튜토리얼을 끝낸 것으로(dyf=1) 심는다(o.tut 이면 안 심음) */
async function boot(p, o){
  o = o || {};
  await p.open('/games/frontier/?dev=outpost', { w: o.w || 360, h: o.h || 640, dpr: 2, mobile: o.mobile !== false, settle: 3000, clear: true, storage: { lp_stat_me: '1', szf_save: SAVE(o.lang, o.aly) } });
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 10000);
  await p.sleep(500);
  await p.eval(CLK(o.day || 20799));
  if(!o.tut) await p.eval(`SZF.save.commit(function(s){ s.bs.dyf=1; })`);
  if(o.bs) await p.eval(`SZF.save.commit(function(s){ var o=${JSON.stringify(o.bs)}; for(var k in o) s.bs[k]=o[k]; })`);
}
async function openDaily(p, id){
  await p.eval(`SZF.opDaily.open(${JSON.stringify(id || 'm01')}, {from:'dev'}); 1`);
  await p.waitFor(`(function(){var s=SZF.opDaily.isOpen()&&SZF.opDaily._state(); return s&&s.ready&&document.querySelector('.szf-hs-dy .dy-c');})()`, 8000);
  await p.sleep(450);
}
const CELLQ = (x, y) => `.szf-hs-dy .dy-c[data-x="${x}"][data-y="${y}"]`;
async function tapPuz(p, x, y, what){ return tapSel(p, CELLQ(x, y), what || ('칸 (' + x + ',' + y + ')')); }
async function script(p, mode, day, k){ return J(p, `JSON.stringify(SZFO.daily.script(SZFO.daily.puzzle(${JSON.stringify(mode)}, ${day}, ${k || 0})))`); }
async function foundNow(p){ const s = await ST(p); return s.found; }
/* script 순서대로 진짜 터치로 끝까지 판다. 각 탭 뒤 결정 수가 늘었는지 본다 */
async function solveByTouch(p, steps, o){
  o = o || {};
  let last = await foundNow(p);
  for(let i = 0; i < steps.length; i++){
    const q = steps[i];
    const before = await ST(p);
    if(before.g[q.y][q.x] !== 0) continue;                       /* 이미 자동 정리로 열렸다 */
    await tapPuz(p, q.x, q.y);
    await p.sleep(o.gap == null ? 220 : o.gap);
    const after = await ST(p);
    if(q.v === 1){ ok(after.found === last + 1, '탭 ' + (i + 1) + ' (' + q.x + ',' + q.y + ') 뒤 결정이 ' + last + ' → ' + after.found); last = after.found; }
    if(o.shotAt === i) await shot(p, o.shotName);
  }
}
async function waitResult(p, ms){ await p.waitFor(`(function(){var r=document.querySelector('.szf-hs-dy .hs-res'); return r&&!r.hidden&&r.querySelector('.dy-card');})()`, ms || 6000); await p.sleep(1700); }

/* 판의 버튼·칸 감사: 크기·겹침·가로 넘침 */
async function audit(p, label, o){
  o = o || {};
  const a = await J(p, `(function(){
    var vw=innerWidth, vh=innerHeight, out={vw:vw,vh:vh,sw:document.documentElement.scrollWidth,small:[],over:[],offs:[],cells:0,minCell:999,n:0};
    var root=document.querySelector('.szf-hs-dy'); if(!root) return JSON.stringify(out); var rs=root.querySelector('.hs-res'); var hasRes=!!(rs&&!rs.hidden);
    var bs=[].filter.call(root.querySelectorAll('button'),function(b){var r=b.getBoundingClientRect(),c=getComputedStyle(b); return r.width>0&&r.height>0&&c.visibility==='visible'&&c.display!=='none'&&!b.closest('[hidden]');});
    out.n=bs.length;
    var rects=bs.map(function(b){var r=b.getBoundingClientRect(); var cell=/(^| )dy-c( |$)/.test(b.className); if(cell){out.cells++; out.minCell=Math.min(out.minCell,Math.min(r.width,r.height));} return {n:(b.className||'').replace(/ +/g,'.')+'|'+(b.getAttribute('aria-label')||'').slice(0,8), x:r.left,y:r.top,w:r.width,h:r.height, cell:cell};});
    rects.forEach(function(r){ if(r.w<43.5||r.h<43.5){ if(!(${!!o.cell40} && r.cell && r.w>=40 && r.h>=40)) out.small.push(r.n+' '+Math.round(r.w)+'x'+Math.round(r.h)); } if(r.x<-1||r.y<-1||r.x+r.w>vw+1||r.y+r.h>vh+1) out.offs.push(r.n+' @'+Math.round(r.x)+','+Math.round(r.y)); });
    for(var i=0;i<rects.length;i++) for(var j=i+1;j<rects.length;j++){ var a=rects[i], b=rects[j]; var ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x), oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y); if(ox>2&&oy>2&&!(hasRes&&(a.cell||b.cell))) out.over.push(a.n+' x '+b.n); }
    return JSON.stringify(out); })()`);
  ok(a.sw <= a.vw + 1, label + ': 가로로 넘치지 않는다 (scrollWidth ' + a.sw + ' / ' + a.vw + ')');
  ok(a.offs.length === 0, label + ': 화면 밖으로 삐져나간 단추·칸이 없다 ' + a.offs.join(' ; '));
  ok(a.over.length === 0, label + ': 단추끼리 안 겹친다 ' + a.over.join(' ; '));
  ok(a.small.length === 0, label + ': 모든 단추·칸이 ' + (o.cell40 ? '40' : '44') + 'px 이상이다 (칸 최소 ' + Math.round(a.minCell) + ') ' + a.small.join(' ; '));
  return a;
}
async function overlayOk(p, label){
  /* 판 · 머리줄 · 규칙 줄 · 바닥 단추가 한 화면 안에 다 있다(잘림 없음) */
  const r = await J(p, `(function(){var q=function(s){var e=document.querySelector(s); if(!e) return null; var r=e.getBoundingClientRect(); return {t:r.top,b:r.bottom,l:r.left,r:r.right,w:r.width,h:r.height};};
    return JSON.stringify({vh:innerHeight,vw:innerWidth,board:q('.szf-hs-dy .dy-board'),head:q('.szf-hs-dy .dy-head'),rule:q('.szf-hs-dy .dy-rule'),foot:q('.szf-hs-dy .dy-foot'),hint:q('.szf-hs-dy .dy-rb.hnt'),auto:q('.szf-hs-dy .dy-rb.aut'),ruleTxt:(function(){var e=document.querySelector('.szf-hs-dy .dy-rule span'); if(!e) return null; var r=e.getBoundingClientRect(); return {h:r.height,sw:e.scrollWidth,cw:e.clientWidth};})()});})()`);
  ok(r.board && r.board.t >= 0 && r.board.b <= r.vh + 1 && r.board.l >= -1 && r.board.r <= r.vw + 1, label + ': 판이 화면 안에 다 있다 (' + Math.round(r.board.l) + '..' + Math.round(r.board.r) + ' × ' + Math.round(r.board.t) + '..' + Math.round(r.board.b) + ' / ' + r.vw + '×' + r.vh + ')');
  ok(r.hint && r.hint.b <= r.vh + 1 && r.hint.t >= 0 && r.auto && r.auto.b <= r.vh + 1, label + ': 힌트·자동 단추가 화면 안에 있다');
  ok(r.ruleTxt && (r.vw > r.vh || r.ruleTxt.h < 24) && r.ruleTxt.sw <= r.ruleTxt.cw + 1, label + ': 규칙 줄이 한 줄에 들어간다 (' + JSON.stringify(r.ruleTxt) + ')');
  return r;
}

export default async function(p){
  const errs0 = () => (p.errors || []).length;

  /* ───────── 9.1 튜토리얼 ───────── */
  if(want('9.1')){
    console.log('9.1 튜토리얼 (360×640)');
    await boot(p, { tut: true });
    const al0 = (await RES(p)).aly;
    const b0 = await BS(p);
    ok((b0.dyf | 0) === 0, '튜토리얼 전 저장: dyf = 0');
    await p.eval(`SZF.opDaily.open('m01',{from:'dev'}); 1`);
    const t0 = Date.now();
    await p.waitFor(`document.querySelector('.szf-hs-dy .dy-c')`, 3000);
    const s0 = await ST(p);
    ok(s0.mode === 'tutorial', '처음 여는 사람은 튜토리얼 판이다 (' + s0.mode + ')');
    ok(s0.puz.w === 5 && s0.puz.h === 5 && s0.puz.k === 4, '튜토리얼 판은 5×5 · 결정 4개');
    ok(s0.puz.rev.length >= 1, '코어 샘플이 1칸 이상 열려 있다 (' + s0.puz.rev.length + ')');
    await p.waitFor(`(function(){var f=document.querySelector('.szf-hs-dy .hs-fg'); return f&&!f.hidden&&+getComputedStyle(f).opacity>0.3;})()`, 3500);
    note('손가락 유령이 보이기까지 ' + ((Date.now() - t0) / 1000).toFixed(2) + '초');
    await shot(p, '91-first-10s');
    const txt = await p.eval(`document.querySelector('.szf-hs-dy').innerText.replace(/\\s+/g,' ')`);
    note('첫 화면의 글: ' + txt);
    ok(await p.eval(`document.querySelector('.szf-hs-dy .dy-ttl span').textContent`) === '첫 지층', '머리줄은 "첫 지층" 이다');
    ok((await rect(p, '.szf-hs-dy .dy-rule span')).txt.length > 0, '규칙 줄(결정은 서로 닿지 않아요)이 있다');
    ok(await p.eval(`document.querySelectorAll('.szf-hs-dy .dy-cl').length`) === 10, '단서가 열 5 + 행 5 = 10개 있다');
    await audit(p, '튜토리얼');
    await overlayOk(p, '튜토리얼');
    const st = await script(p, 'tutorial', 0);
    note('튜토리얼 풀이 순서 ' + st.map(q => q.x + ',' + q.y + (q.v === 1 ? '◆' : '·')).join(' '));
    /* 유령이 가리키는 칸(후광)이 다음 풀이 칸과 같다 */
    const halo = await p.eval(`(function(){var h=document.querySelector('.szf-hs-dy .dy-c.halo'); return h? h.dataset.x+','+h.dataset.y : null;})()`);
    note('후광 칸 ' + halo);
    ok(halo !== null, '유령이 가리키는 칸에 후광이 붙어 있다');
    await solveByTouch(p, st, { shotAt: 1, shotName: '91-mid' });
    await waitResult(p, 8000);
    await shot(p, '91-result');
    const al1 = (await RES(p)).aly;
    ok(al1 - al0 === 8, '튜토리얼 보상: 합금 +8 (' + al0 + ' → ' + al1 + ')');
    const b1 = await BS(p);
    ok(b1.dyf === 1 && (b1.dyn | 0) === 0 && (b1.dyd | 0) === 0, 'dyf = 1 · dyn·dyd 는 그대로 0');
    const prim = await rect(p, '.szf-hs-dy .dy-share');
    ok(prim && prim.txt === '오늘의 지층', '결과 시트의 주 단추가 "오늘의 지층" (' + (prim && prim.txt) + ')');
    ok(prim.h >= 56, '주 단추 높이 ≥ 56 (' + Math.round(prim.h) + ')');
    await audit(p, '튜토리얼 결과');
    /* 닫고 다시 열면 튜토리얼이 아니라 오늘 판 */
    await tapSel(p, '.szf-hs-dy .dy-cls', '닫기');
    await p.waitFor(`!SZF.opDaily.isOpen()`, 3000);
    await p.sleep(400);
    await openDaily(p);
    const s1 = await ST(p);
    ok(s1.mode === 'daily', '다시 열면 오늘 판이다 (' + s1.mode + ')');
    ok(s1.num === 1, '오늘 판 번호는 #1 (' + s1.num + ')');
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');
  }

  /* ───────── 9.2~9.5 완벽한 판 · 보상 · 공유 · 새로고침 ───────── */
  if(want('9.2', '9.3', '9.4', '9.5')){
    console.log('9.2 완벽한 판 (토 · 6×6 k7 lv3)');
    await boot(p, {});
    const al0 = (await RES(p)).aly, dat0 = (await RES(p)).dat;
    await openDaily(p);
    const s0 = await ST(p);
    ok(s0.mode === 'daily' && s0.puz.w === 6 && s0.puz.h === 6 && s0.puz.k === 7 && s0.puz.lv === 3, '오늘 판: 토요일 6×6 · k7 · lv3 (' + JSON.stringify({ m: s0.mode, w: s0.puz.w, h: s0.puz.h, k: s0.puz.k, lv: s0.puz.lv }) + ')');
    ok(s0.c >= 44, '칸 크기 ≥ 44 (' + s0.c + ')');
    await shot(p, '92-start');
    const st = await script(p, 'daily', 20799);
    const nlook = st.filter(q => q.rule === 'look').length;
    note('script ' + st.length + '단계, 그중 look ' + nlook + ' (' + st.map(q => q.rule[0]).join('') + ')');
    /* 첫 탭 뒤 이웃 칸이 닫히는지 */
    let first = st[0];
    const g0 = (await ST(p)).g;
    const unk0 = g0.reduce((a, r) => a + r.filter(v => v === 0).length, 0);
    await tapPuz(p, first.x, first.y); await p.sleep(700);
    const g1 = (await ST(p)).g;
    const unk1 = g1.reduce((a, r) => a + r.filter(v => v === 0).length, 0);
    ok(unk1 <= unk0 - 2, '첫 결정 뒤 이웃 칸이 바위로 닫혔다 (모름 칸 ' + unk0 + ' → ' + unk1 + ')');
    await shot(p, '92-after-first');
    await solveByTouch(p, st.slice(1), { shotAt: 3, shotName: '92-mid' });
    /* 마지막 탭 뒤 120ms 정지 → 별 */
    await p.waitFor(`(function(){var r=document.querySelector('.szf-hs-dy .hs-res'); return r&&!r.hidden;})()`, 6000);
    await p.sleep(450);
    await shot(p, '92-stars-rising');
    await p.sleep(1500);
    await shot(p, '92-result');
    const s2 = await ST(p);
    ok(s2.result && s2.result.stars === 3 && s2.guess === 0, '별 3 · 추측 0 (' + JSON.stringify({ r: s2.result && s2.result.stars, g: s2.guess, log: s2.log }) + ')');
    const nStar = await p.eval(`document.querySelectorAll('.szf-hs-dy .dy-stars .st.on').length`);
    ok(nStar === 3, '별 3개가 켜졌다');
    console.log('9.3 보상');
    const al1 = (await RES(p)).aly, dat1 = (await RES(p)).dat;
    ok(al1 - al0 === 22, '합금 +22 (16 + 토요일 6) (' + al0 + ' → ' + al1 + ')');
    ok(dat1 - dat0 === 1, '자료 +1');
    const b1 = await BS(p);
    ok(b1.dyd === 20799 && b1.dyn === 1 && b1.dys === 1 && b1.dyq === 3, 'dyd=20799 dyn=1 dys=1 dyq=3 (' + JSON.stringify({ d: b1.dyd, n: b1.dyn, s: b1.dys, q: b1.dyq }) + ')');
    const chips = await p.eval(`[].map.call(document.querySelectorAll('.szf-hs-dy .dy-rw .ch'),function(e){return e.innerText.replace(/\\s+/g,'');}).join('|')`);
    ok(/\+22/.test(chips) && /\+1/.test(chips), '결과 시트에 보상 칩이 있다 (' + chips + ')');
    await audit(p, '완벽한 판 결과');
    console.log('9.4 공유');
    await p.eval(`window.__sh=[]; try{ Object.defineProperty(navigator,'share',{value:function(d){ window.__sh.push(d); return Promise.resolve(); },configurable:true}); }catch(e){ navigator.share=function(d){ window.__sh.push(d); return Promise.resolve(); }; } 1`);
    await tapSel(p, '.szf-hs-dy .dy-share', '공유 단추');
    await p.sleep(500);
    const sh = await J(p, `JSON.stringify(window.__sh)`);
    ok(sh.length === 1, 'navigator.share 가 한 번 불렸다');
    const text = sh[0].text;
    note('공유문: ' + JSON.stringify(text));
    ok(text.length <= 120 && /#1 ★★★/.test(text) && /luckyplz\.com\/games\/frontier\//.test(text) && /^[\p{L}\p{N} #★☆◆◇·?…\n\/.:\-]+$/u.test(text), '공유문 규칙(120자 이하 · 허용 문자 · 번호 · 별 · URL)');
    ok(text.split('\n').length === 3, '3줄이다');
    await tapSel(p, '.szf-hs-dy .dy-cls', '닫기');
    await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(300);
    const cardDone = await J(p, `JSON.stringify(SZF.outpostOps.daily.card('m01'))`);
    ok(cardDone.state === 'done' && cardDone.fresh === false && cardDone.stars === 3, '작전판 카드: done · fresh 거짓 · ★3 (' + JSON.stringify({ s: cardDone.state, f: cardDone.fresh, st: cardDone.stars }) + ')');
    console.log('9.5 새로고침');
    await p.eval(`location.reload()`);
    await p.sleep(3500);
    await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 10000);
    await p.eval(CLK(20799));
    await openDaily(p);
    const s3 = await ST(p);
    ok(s3.mode === 'practice', '새로고침 뒤 다시 열면 연습판이다 (' + s3.mode + ')');
    ok(await p.eval(`document.querySelector('.szf-hs-dy .dy-chip') && !document.querySelector('.szf-hs-dy .dy-chip').hidden`), '"오늘 완료" 칩이 있다');
    ok((await rect(p, '.szf-hs-dy .dy-tag')).txt === '연습 · 보상 없음', '"연습 · 보상 없음" 표시가 있다');
    await shot(p, '95-practice');
    const a2 = (await RES(p)); const bb = await BS(p);
    const st2 = await script(p, 'practice', 20799, 0);
    await solveByTouch(p, st2, { gap: 150 });
    await waitResult(p, 8000);
    const a3 = (await RES(p)); const bb2 = await BS(p);
    ok(a3.aly === a2.aly && a3.dat === a2.dat, '연습판을 끝내도 합금·자료가 안 변한다');
    ok(JSON.stringify(bb) === JSON.stringify(bb2), '연습판을 끝내도 저장(bs)이 한 글자도 안 바뀐다');
    await shot(p, '95-practice-result');
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');
  }

  /* ───────── 9.6 헛삽 · 9.7 도움 사다리 ───────── */
  if(want('9.6', '9.7')){
    console.log('9.6 헛삽·추측 (월 · 6×6 k5 lv1)');
    await boot(p, { day: 20801 });
    await openDaily(p);
    const s0 = await ST(p);
    ok(s0.mode === 'daily' && s0.puz.k === 5, '월요일 판 6×6 k5');
    const gems = {}; s0.puz.gems.forEach(q => { gems[q[0] + ',' + q[1]] = 1; });
    /* 모름 칸 중에서 '근거 없는' 바위 칸 두 개를 찾는다 — 풀이 칸이 아닌 것 */
    const cand = await J(p, `(function(){ var P=SZFO.daily.puzzle('daily',20801,0), st=SZFO.daily.state(P,[]); var out=[]; for(var y=0;y<P.h;y++) for(var x=0;x<P.w;x++) if(st.g[y][x]===0 && !P.gems.some(function(q){return q[0]===x&&q[1]===y;}) && !SZFO.daily.isDeduced(P,st,x,y)) out.push([x,y]); return JSON.stringify(out); })()`);
    ok(cand.length >= 2, '근거 없는 바위 칸이 2개 이상 있다 (' + cand.length + ')');
    await tapPuz(p, cand[0][0], cand[0][1], '추측 칸 1'); await p.sleep(500);
    let s1 = await ST(p);
    ok(s1.guess === 1 && s1.wrong === 1 && s1.g[cand[0][1]][cand[0][0]] === 2, '추측이 바위: 헛삽 1');
    ok((await rect(p, '.szf-hs-dy .dy-wr')).txt === '헛삽 1', '헛삽 칩 "헛삽 1" (' + (await rect(p, '.szf-hs-dy .dy-wr')).txt + ')');
    await shot(p, '96-wrong1');
    ok(!(await p.eval(`document.querySelector('.szf-hs-dy .dy-rb.hnt').classList.contains('nudge')`)), '헛삽 1번에는 힌트가 맥박하지 않는다');
    /* 이미 바위로 확정된 칸(코어 샘플·자동 정리로 열린 칸)을 눌러도 벌점 없음 */
    const known = await J(p, `(function(){ var s=SZF.opDaily._state(); for(var y=0;y<s.puz.h;y++) for(var x=0;x<s.puz.w;x++) if(s.g[y][x]===2) return JSON.stringify([x,y]); return 'null'; })()`);
    ok(!!known, '이미 열린 바위 칸이 있다');
    const g0 = (await ST(p)).guess;
    await tapPuz(p, known[0], known[1], '이미 확정된 바위 칸'); await p.sleep(300);
    const s2 = await ST(p);
    ok(s2.guess === g0 && s2.wrong === 1, '확정된 칸을 눌러도 추측·헛삽이 안 오른다');
    await tapPuz(p, cand[1][0], cand[1][1], '추측 칸 2'); await p.sleep(600);
    const s3 = await ST(p);
    ok(s3.wrong === 2, '두 번째 헛삽 (wrong ' + s3.wrong + ')');
    ok(await p.eval(`document.querySelector('.szf-hs-dy .dy-rb.hnt').classList.contains('nudge')`), '두 번 틀리면 힌트 단추가 맥박한다');
    await shot(p, '96-wrong2');
    console.log('9.7 도움 사다리');
    const nx = await J(p, `JSON.stringify(SZFO.daily.next(SZF.opDaily._state() && SZFO.daily.puzzle('daily',20801,0), {g:SZF.opDaily._state().g}))`);
    note('다음 칸 ' + JSON.stringify(nx));
    await tapSel(p, '.szf-hs-dy .dy-rb.hnt', '힌트 단추'); await p.sleep(350);
    const pulsing = await p.eval(`document.querySelectorAll('.szf-hs-dy .dy-cl.pulse').length`);
    ok(pulsing >= 1, '첫 힌트: 근거 줄 단서가 맥박한다 (' + pulsing + '개)');
    ok(!(await p.eval(`!!document.querySelector('.szf-hs-dy .dy-c.hint')`)), '줄 힌트에는 칸 고리가 없다');
    await shot(p, '97-line-hint');
    const sH = await ST(p);
    ok(sH.hintLine === 1 && sH.hintCell === 0, '줄 힌트는 별에 영향 없음 (hintLine 1 · hintCell 0)');
    await p.sleep(400);
    await tapSel(p, '.szf-hs-dy .dy-rb.hnt', '힌트 단추(두 번째)'); await p.sleep(350);
    ok(await p.eval(`!!document.querySelector('.szf-hs-dy .dy-c.hint')`), '두 번째 힌트: 칸에 금빛 점선 고리');
    const hc = await p.eval(`(function(){var h=document.querySelector('.szf-hs-dy .dy-c.hint'); return h.dataset.x+','+h.dataset.y;})()`);
    ok(hc === nx.x + ',' + nx.y, '고리가 풀이기가 말한 칸이다 (' + hc + ')');
    const sH2 = await ST(p);
    ok(sH2.hintCell === 1, 'hintCell = 1');
    await shot(p, '97-cell-hint');
    /* 끝까지: 헛삽 2 + 칸 힌트 1 이면 별 1 (월 g2=1) → 별이 3 이 아님만 본다 */
    const stp = await script(p, 'daily', 20801);
    await solveByTouch(p, stp, { gap: 160 });
    await waitResult(p, 8000);
    const sF = await ST(p);
    ok(sF.result && sF.result.stars === 1, '헛삽 2 + 칸 힌트 1 → 별 1 (' + (sF.result && sF.result.stars) + ')');
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');

    /* 칸 힌트 한 번만(g2=2 인 금요일): 별 2 */
    console.log('9.7b 칸 힌트 1번 = 별 2 (금 · k7 lv2)');
    await boot(p, { day: 20805 });
    await openDaily(p);
    const s5 = await ST(p);
    ok(s5.puz.k === 7, '금요일 판 k7');
    await tapSel(p, '.szf-hs-dy .dy-rb.hnt', '힌트(줄)'); await p.sleep(300);
    await tapSel(p, '.szf-hs-dy .dy-rb.hnt', '힌트(칸)'); await p.sleep(300);
    const s5b = await ST(p);
    ok(s5b.hintCell === 1, '칸 힌트 1번');
    const st5 = await script(p, 'daily', 20805);
    await solveByTouch(p, st5, { gap: 150 });
    await waitResult(p, 8000);
    const s6 = await ST(p);
    ok(s6.result && s6.result.stars === 2, '칸 힌트 1번 → 별 2 (' + (s6.result && s6.result.stars) + ')');
    ok(errs0() === 0, '콘솔·페이지 오류 0');
  }

  /* ───────── 9.8 자동 풀이 ───────── */
  if(want('9.8')){
    console.log('9.8 자동 풀이 (토 · lv3)');
    await boot(p, {});
    const al0 = (await RES(p)).aly;
    await openDaily(p);
    const found0 = (await ST(p)).found;
    await tapSel(p, '.szf-hs-dy .dy-rb.aut', '자동 단추(첫 누름 = 확인)'); await p.sleep(400);
    const toast = await p.eval(`(document.querySelector('.szf-toast')||{innerText:''}).innerText`);
    ok(/한 번 더 누르면 자동 풀이 · 합금 \+6/.test(toast), '확인 토스트가 값처럼 읽히지 않는다 (' + toast + ')');
    ok((await ST(p)).found === found0 && !(await ST(p)).busy, '첫 누름은 풀지 않는다 (결정 ' + found0 + ' 그대로, busy 아님)');
    ok(await p.eval(`document.querySelector('.szf-hs-dy .dy-rb.aut').classList.contains('armed')`), '첫 누름 뒤 자동 단추가 "armed" 로 보인다');
    await tapSel(p, '.szf-hs-dy .dy-rb.aut', '자동 단추(둘째 누름 = 실행)');
    const t0 = Date.now();
    await p.sleep(1500);
    await shot(p, '98-auto-mid');
    await p.waitFor(`(function(){var s=SZF.opDaily._state(); return s&&s.over;})()`, 9000);
    const dt = (Date.now() - t0) / 1000;
    note('자동 풀이 ' + dt.toFixed(1) + '초');
    ok(dt <= 5.8, '5초 안쪽에 풀린다 (' + dt.toFixed(1) + '초, 실행 시작 기준 근사)');
    await waitResult(p, 6000);
    await shot(p, '98-auto-result');
    const s = await ST(p);
    ok(s.result && s.result.stars === 1 && s.auto === true, '별 1 · auto');
    const al1 = (await RES(p)).aly;
    ok(al1 - al0 === 6, '합금 +6 (' + al0 + ' → ' + al1 + ')');
    const b = await BS(p);
    ok(b.dyd === 20799 && b.dyn === 1, '오늘 보상 기회를 썼다 (dyd=20799 dyn=1)');
    ok(await p.eval(`!!document.querySelector('.szf-hs-dy .hs-res [data-share]')`), '자동 풀이 결과에도 공유 단추가 있다(오늘의 판이므로)');
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');
  }

  /* ───────── 9.9 시계 이동 · 9.10 다른 개척지 ───────── */
  if(want('9.9', '9.10')){
    console.log('9.9 시계 이동');
    await boot(p, { day: 20799 });
    await openDaily(p);
    let stp = await script(p, 'daily', 20799);
    await solveByTouch(p, stp, { gap: 100 }); await waitResult(p, 8000);
    await tapSel(p, '.szf-hs-dy .dy-cls', '닫기'); await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(300);
    let b = await BS(p); ok(b.dyd === 20799 && b.dys === 1 && b.dyn === 1, '첫날 받음: dys 1 dyn 1');
    /* 하루 뒤 */
    await p.eval(CLK(20800)); await openDaily(p);
    let s = await ST(p);
    ok(s.mode === 'daily' && s.num === 2, '하루 뒤: 새 판 #2 (' + s.mode + ' #' + s.num + ')');
    ok(s.puz.w === 6 && s.puz.h === 7 && s.puz.k === 8, '일요일 6×7 k8');
    const wk = await p.eval(`document.querySelectorAll('.szf-hs-dy .dy-dots i.on').length`);
    ok(wk === 1, '최근 7일 점이 1개 켜져 있다 (' + wk + ')');
    stp = await script(p, 'daily', 20800);
    await solveByTouch(p, stp, { gap: 100 }); await waitResult(p, 8000);
    await shot(p, '99-day2-result');
    await tapSel(p, '.szf-hs-dy .dy-cls', '닫기'); await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(300);
    b = await BS(p); ok(b.dys === 2 && b.dyn === 2 && b.dyd === 20800, '연속 2 (dys ' + b.dys + ' dyn ' + b.dyn + ')');
    /* 이틀 건너뜀 */
    await p.eval(CLK(20803)); await openDaily(p);
    s = await ST(p); ok(s.mode === 'daily' && s.num === 5, '이틀 건너뛴 날: 새 판 #5');
    stp = await script(p, 'daily', 20803);
    await solveByTouch(p, stp, { gap: 100 }); await waitResult(p, 8000);
    await tapSel(p, '.szf-hs-dy .dy-cls', '닫기'); await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(300);
    b = await BS(p); ok(b.dys === 1 && b.dyn === 3 && b.dyb === 2, '건너뛰면 연속 1 로 새로 · 누적 3 · 최고 2 (dys ' + b.dys + ' dyn ' + b.dyn + ' dyb ' + b.dyb + ')');
    /* 시계를 되돌림: 이미 받은 날 = 연습(got), 아직 안 받은 날 = 보상 */
    await p.eval(CLK(20799)); await openDaily(p);
    s = await ST(p); ok(s.mode === 'practice', '받은 날로 되돌리면 연습판 (' + s.mode + ')');
    await tapSel(p, '.szf-hs-dy .hs-x', '닫기'); await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(300);
    await p.eval(CLK(20802)); await openDaily(p);
    s = await ST(p); ok(s.mode === 'daily' && s.num === 4, '안 받은 날(#4)로 되돌리면 보상 판 (' + s.mode + ' #' + s.num + ')');
    const al0 = (await RES(p)).aly;
    stp = await script(p, 'daily', 20802);
    await solveByTouch(p, stp, { gap: 100 }); await waitResult(p, 8000);
    const al1 = (await RES(p)).aly;
    ok(al1 > al0, '되돌려 안 받은 날을 풀면 보상이 있다 (' + al0 + ' → ' + al1 + ')');
    b = await BS(p); ok(b.dys === 1 && b.dyn === 4, '연속은 안 건드리고 누적만 4 (dys ' + b.dys + ' dyn ' + b.dyn + ')');
    await tapSel(p, '.szf-hs-dy .dy-cls', '닫기'); await p.waitFor(`!SZF.opDaily.isOpen()`, 3000);

    console.log('9.10 다른 개척지 (m23 dark)');
    await p.eval(`SZF.save.commit(function(s){ s.mis.m23 = s.mis.m23 || {s:1,b:30000,t:2,f:0}; }); try{ SZF.econ.found('m23','ice'); }catch(e){ console.log('found fail '+e); } 1`);
    await p.eval(CLK(20801)); await p.sleep(300);
    await p.eval(`SZF.opDaily.open('m23',{from:'dev'}); 1`);
    await p.waitFor(`SZF.opDaily.isOpen() && document.querySelector('.szf-hs-dy .dy-c')`, 5000); await p.sleep(700);
    const pal = await p.eval(`(function(){var r=document.querySelector('.szf-hs-dy'); return getComputedStyle(r).getPropertyValue('--hs-g').trim()+'|'+SZF.outpostOps.view('m23').env.pal;})()`);
    note('m23 팔레트: ' + pal);
    await shot(p, '910-m23');
    await audit(p, 'm23');
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');
  }

  /* ───────── 9.11 화면 크기 ───────── */
  if(want('9.11')){
    console.log('9.11 화면 크기');
    const cases = [
      { n: '360x640 토 6x6', w: 360, h: 640, day: 20799, c: 49 },
      { n: '360x640 일 6x7', w: 360, h: 640, day: 20800, c: 49 },
      { n: '360x640 수 5x6', w: 360, h: 640, day: 20803, cmin: 52 },
      { n: '320x568 일 6x7', w: 320, h: 568, day: 20800, c: 45 },
      { n: '320x568 토 6x6', w: 320, h: 568, day: 20799, cmin: 45, compact: false },
      /* 짧은 세로 화면(브라우저 막대가 떠 있는 폰): 규칙 줄을 감추고 줄여 쓴다. 칸은 44 밑으로 안 가고 바닥이 안 잘린다 */
      { n: '360x520 일 6x7 짧음', w: 360, h: 520, day: 20800, compact: true },
      { n: '320x480 일 6x7 짧음', w: 320, h: 480, day: 20800, compact: true },
      { n: '412x500 일 6x7 짧음', w: 412, h: 500, day: 20800, compact: true },
      { n: '360x520 토 6x6', w: 360, h: 520, day: 20799 },
      { n: '320x480 수 5x6', w: 320, h: 480, day: 20803 }
    ];
    for(const k of cases){
      await boot(p, { w: k.w, h: k.h, day: k.day });
      await openDaily(p);
      const s = await ST(p);
      note(k.n + ': 칸 ' + s.c + 'px, ' + s.puz.w + '×' + s.puz.h);
      if(k.c) ok(s.c === k.c || s.c === k.c - 1 || s.c === k.c + 1, k.n + ': 칸 크기 ≈ ' + k.c + ' (실제 ' + s.c + ')');
      ok(s.c >= 44 && !s.wide, k.n + ': 칸 ≥ 44, 세로 배치');
      if(k.compact !== undefined) ok((await p.eval(`document.querySelector('.szf-hs-dy').classList.contains('compact')`)) === k.compact, k.n + ': 줄여 쓰는 배치 = ' + k.compact);
      if(k.compact){
        const fit = await J(p, `(function(){var r=function(s){var e=document.querySelector(s).getBoundingClientRect(); return {t:e.top,b:e.bottom};}; return JSON.stringify({vh:innerHeight,foot:r('.szf-hs-dy .dy-foot'),hint:r('.szf-hs-dy .dy-rb.hnt'),auto:r('.szf-hs-dy .dy-rb.aut'),board:r('.szf-hs-dy .dy-board'),head:r('.szf-hs-dy .dy-head'),scroll:document.querySelector('.szf-hs-dy').classList.contains('dscroll')});})()`);
        ok(!fit.scroll && fit.hint.b <= fit.vh && fit.auto.b <= fit.vh && fit.foot.b <= fit.vh + 1, k.n + ': 바닥 단추가 안 잘린다 (바닥 ' + Math.round(fit.foot.b) + ' / ' + fit.vh + ')');
        ok(fit.board.t >= fit.head.b - 1 && fit.board.b <= fit.hint.t + 60, k.n + ': 판이 머리줄과 바닥 사이에 있다 ' + JSON.stringify(fit));
      }
      await audit(p, k.n);
      await overlayOk(p, k.n);
      await shot(p, '911-' + k.n.replace(/ /g, '_'));
      await p.eval(`SZF.opDaily.close(); 1`); await p.sleep(400);
    }
    /* 정말 안 들어가는 320×400: 판 기둥이 세로로 스크롤하고, 스크롤한 뒤에도 터치가 칸에 닿는다 */
    await boot(p, { w: 320, h: 400, day: 20800 });
    await openDaily(p);
    const sc = await J(p, `(function(){var b=document.querySelector('.szf-hs-dy .dy-bw'); return JSON.stringify({sh:b.scrollHeight,ch:b.clientHeight,oy:getComputedStyle(b).overflowY,dscroll:document.querySelector('.szf-hs-dy').classList.contains('dscroll'),hb:document.querySelector('.szf-hs-dy .dy-rb.hnt').getBoundingClientRect().bottom,vh:innerHeight});})()`);
    ok(sc.dscroll && sc.oy === 'auto' && sc.sh > sc.ch, '320×400: 판 기둥이 스크롤한다 (' + JSON.stringify(sc) + ')');
    ok(sc.hb <= sc.vh, '320×400: 그래도 바닥 단추는 화면 안에 있다');
    await shot(p, '911-320x400-scroll');
    const sU = await ST(p);
    let lastY = -1, lastX = -1;
    for(let y = 0; y < sU.puz.h; y++) for(let x = 0; x < sU.puz.w; x++) if(sU.g[y][x] === 0){ lastY = y; lastX = x; }
    await p.eval(`(function(){var b=document.querySelector('.szf-hs-dy .dy-bw'); b.scrollTop=b.scrollHeight; return 1;})()`); await p.sleep(250);
    await tapPuz(p, lastX, lastY, '스크롤 아래쪽 칸 (' + lastX + ',' + lastY + ')'); await p.sleep(300);
    ok((await ST(p)).g[lastY][lastX] !== 0, '스크롤한 뒤 아래 칸을 눌러도 열린다');
    await shot(p, '911-320x400-scrolled');
    await p.eval(`SZF.opDaily.close(); 1`); await p.sleep(400);
    /* 가로 폰 640×300: 전치 */
    await boot(p, { w: 640, h: 300, day: 20800 });
    await openDaily(p);
    let s = await ST(p);
    ok(s.wide === true, '640×300 은 가로 전치 배치');
    ok(s.c >= 44, '가로 폰 칸 ≥ 44 (' + s.c + ')');
    const tr = await J(p, `(function(){var b=document.querySelector('.szf-hs-dy .dy-c[data-x="1"][data-y="2"]'); return JSON.stringify({sx:+b.dataset.sx, sy:+b.dataset.sy});})()`);
    ok(tr.sx === 2 && tr.sy === 1, '전치: 퍼즐 (1,2) 가 화면 (열 2, 행 1) 에 있다 (' + JSON.stringify(tr) + ')');
    await audit(p, '640x300');
    await overlayOk(p, '640x300');
    await shot(p, '911-640x300');
    /* 전치된 칸을 터치로 눌러도 퍼즐 좌표로 되돌아가 풀린다 */
    const stp = await script(p, 'daily', 20800);
    await solveByTouch(p, stp.slice(0, 2), { gap: 200 });
    await shot(p, '911-640x300-mid');
    ok((await ST(p)).found >= 2, '전치 화면에서 터치로 결정을 열었다');
    await solveByTouch(p, stp.slice(2), { gap: 120 });
    await waitResult(p, 8000);
    await shot(p, '911-640x300-result');
    await audit(p, '640x300 결과', {});
    await p.eval(`SZF.opDaily.close(); 1`); await p.sleep(400);
    /* PC */
    MOUSE = true;
    await boot(p, { w: 1280, h: 800, mobile: false, day: 20800 });
    await openDaily(p);
    s = await ST(p);
    ok(s.c >= 52, 'PC 칸 ≥ 52 (' + s.c + ')');
    await audit(p, '1280x800');
    await overlayOk(p, '1280x800');
    await shot(p, '911-1280x800');
    MOUSE = false;
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');
  }

  /* ───────── 9.12 키보드 · 9.14 손가락 빗나감 ───────── */
  if(want('9.12', '9.14')){
    console.log('9.12 PC 키보드');
    MOUSE = true;
    await boot(p, { w: 1280, h: 800, mobile: false, day: 20799 });
    await p.eval(`window.__sh=[]; Object.defineProperty(navigator,'share',{value:function(d){ window.__sh.push(d); return Promise.resolve(); },configurable:true}); 1`);
    await openDaily(p);
    const KEY = async (k, code, vk) => { await p.key(k, code, 'keyDown', vk); await p.key(k, code, 'keyUp', vk); await p.sleep(160); };
    /* 방향키로 칸을 옮기고 Enter 로 판다 */
    const first = await rect(p, '.szf-hs-dy .dy-c[tabindex="0"]');
    ok(!!first, '초점 칸(roving tabindex)이 하나 있다');
    await p.eval(`document.querySelector('.szf-hs-dy .dy-c[tabindex="0"]').focus(); 1`);
    const before = await p.eval(`(function(){var a=document.activeElement; return a.dataset.sx+','+a.dataset.sy;})()`);
    await KEY('ArrowRight', 'ArrowRight', 39); await KEY('ArrowDown', 'ArrowDown', 40);
    const after = await p.eval(`(function(){var a=document.activeElement; return a.dataset.sx+','+a.dataset.sy;})()`);
    ok(before === '0,0' && after === '1,1', '방향키로 초점이 옮겨진다 (' + before + ' → ' + after + ')');
    /* 풀이 첫 칸으로 이동해 Enter */
    const st = await script(p, 'daily', 20799);
    const f0 = st[0];
    await p.eval(`document.querySelector('.szf-hs-dy .dy-c[data-x="${f0.x}"][data-y="${f0.y}"]').focus(); 1`);
    await KEY('Enter', 'Enter', 13);
    ok((await ST(p)).g[f0.y][f0.x] === 1, 'Enter 로 결정 칸이 열렸다');
    await KEY('h', 'KeyH', 72);
    ok((await p.eval(`document.querySelectorAll('.szf-hs-dy .dy-cl.pulse').length`)) >= 1 || (await ST(p)).hintCell === 1, 'H 가 힌트를 부른다');
    await KEY('a', 'KeyA', 65);
    ok(/한 번 더/.test(await p.eval(`(document.querySelector('.szf-toast')||{innerText:''}).innerText`)), 'A 첫 누름 = 확인 토스트');
    await KEY('a', 'KeyA', 65);
    await p.waitFor(`SZF.opDaily._state().over`, 9000);
    await waitResult(p, 6000);
    await shot(p, '912-pc-result');
    await KEY('s', 'KeyS', 83); await p.sleep(400);
    ok((await J(p, `JSON.stringify(window.__sh)`)).length === 1, 'S 가 결과 시트에서 공유를 부른다');
    await KEY('Escape', 'Escape', 27);
    await p.waitFor(`!SZF.opDaily.isOpen()`, 3000);
    ok(true, 'Esc 로 닫혔다');
    MOUSE = false;

    console.log('9.14 손가락 빗나감');
    await boot(p, { day: 20799 });
    await openDaily(p);
    const s0 = await ST(p);
    const unk = await J(p, `(function(){var s=SZF.opDaily._state(); var o=[]; for(var y=0;y<s.puz.h;y++) for(var x=0;x<s.puz.w;x++) if(s.g[y][x]===0) o.push([x,y]); return JSON.stringify(o.slice(0,6));})()`);
    const a = await rect(p, CELLQ(unk[0][0], unk[0][1])), b2 = await rect(p, CELLQ(unk[1][0], unk[1][1]));
    await p.touch('touchStart', a.cx, a.cy);
    for(let k = 1; k <= 6; k++){ await p.touch('touchMove', a.cx + (b2.cx - a.cx) * k / 6, a.cy + (b2.cy - a.cy) * k / 6); await p.sleep(16); }
    await p.touch('touchEnd', 0, 0); await p.sleep(500);
    const s1 = await ST(p);
    ok(s1.g[unk[0][1]][unk[0][0]] === 0 && s1.g[unk[1][1]][unk[1][0]] === 0 && s1.guess === s0.guess, '칸 위에서 눌러 다른 칸으로 끌고 가 떼면 파기가 일어나지 않는다');
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');
  }

  /* ───────── 9.13 영어 · 320 ───────── */
  if(want('9.13')){
    console.log('9.13 영어 (320×568)');
    await boot(p, { w: 320, h: 568, lang: 'en', day: 20800 });
    await p.eval(`document.documentElement.lang='en'; 1`);
    await openDaily(p);
    const txt = await p.eval(`document.querySelector('.szf-hs-dy').innerText.replace(/\\s+/g,' ')`);
    note('영어 화면 글: ' + txt);
    ok(!/[가-힣]/.test(txt), '한글이 남지 않았다');
    ok(/Crystals never touch/.test(txt), '영어 규칙 줄');
    ok(/Left \d/.test(txt), '"Left n" 카운터');
    await audit(p, '영어 320');
    await overlayOk(p, '영어 320');
    await shot(p, '913-en-320');
    const stp = await script(p, 'daily', 20800);
    await solveByTouch(p, stp, { gap: 100 });
    await waitResult(p, 8000);
    const rt = await p.eval(`document.querySelector('.szf-hs-dy .hs-res').innerText.replace(/\\s+/g,' ')`);
    note('영어 결과: ' + rt);
    ok(/Perfect|Nice|Solved/.test(rt) && /Share/.test(rt) && !/[가-힣]/.test(rt), '영어 결과 시트');
    await audit(p, '영어 320 결과');
    await shot(p, '913-en-result');
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');
  }

  /* ───────── 9.15 낡은 판 · 연습 공유 · 카드 전에 닫기 ───────── */
  if(want('9.15')){
    console.log('9.15a 낡은 판: 연 뒤 이틀 넘게 지나 끝냄');
    await boot(p, { day: 20799 });
    await openDaily(p);
    await p.eval(CLK(20802));                                       /* 화면을 켠 채 사흘 뒤가 됨 */
    let stp = await script(p, 'daily', 20799);
    await solveByTouch(p, stp, { gap: 100 }); await waitResult(p, 8000);
    await shot(p, '915a-old');
    let rt = await p.eval(`document.querySelector('.szf-hs-dy .hs-res').innerText.replace(/\\s+/g,' ')`);
    note('낡은 판 결과: ' + rt);
    ok(/새 지층이 나왔어요/.test(rt) && !/이미 받았어요/.test(rt), '낡은 판 카드는 "이미 받았어요" 가 아니라 "새 지층이 나왔어요"');
    ok(!(await p.eval(`!!document.querySelector('.szf-hs-dy .hs-res [data-share]')`)), '낡은 판 결과에는 공유 단추가 없다');
    const pri = await rect(p, '.szf-hs-dy .hs-res .hs-btn.gold');
    ok(pri && /새 판/.test(pri.txt), '큰 단추가 "새 판" 이다 (' + (pri && pri.txt) + ')');
    ok((await BS(p)).dyn === 0 || (await BS(p)).dyn === undefined, '낡은 판은 보상도 기록도 없다');
    await tapSel(p, '.szf-hs-dy .hs-res .hs-btn.gold', '새 판');
    await p.waitFor(`(function(){var s=SZF.opDaily._state(); return s&&s.ready&&!s.over&&s.day===20802;})()`, 6000);
    ok((await ST(p)).mode === 'daily', '"새 판" 은 오늘(20802)의 보상 판을 연다');
    await p.eval(`SZF.opDaily.close(); 1`); await p.sleep(400);

    console.log('9.15b 연습 결과엔 공유가 없다');
    await boot(p, { day: 20799, bs: { dyd: 20799, dym: 1, dyn: 1, dys: 1, dyb: 1, dyq: 3 } });
    await openDaily(p);
    ok((await ST(p)).mode === 'practice', '받은 날은 연습판');
    stp = await script(p, 'practice', 20799, 0);
    await solveByTouch(p, stp, { gap: 100 }); await waitResult(p, 8000);
    await shot(p, '915b-practice');
    ok(!(await p.eval(`!!document.querySelector('.szf-hs-dy .hs-res [data-share]')`)), '연습 결과에는 공유 단추가 없다');
    const pg = await rect(p, '.szf-hs-dy .hs-res .hs-btn.gold');
    ok(pg && /연습/.test(pg.txt), '연습 결과의 큰 단추는 "연습" 이다 (' + (pg && pg.txt) + ')');
    await audit(p, '연습 결과');
    await p.eval(`SZF.opDaily.close(); 1`); await p.sleep(400);

    console.log('9.15c 카드가 뜨기 전에 닫으면 받은 것을 토스트로 알린다');
    await boot(p, { day: 20799 });
    await openDaily(p);
    stp = await script(p, 'daily', 20799);
    await solveByTouch(p, stp.slice(0, -1), { gap: 100 });
    const lastq = stp[stp.length - 1];
    await tapPuz(p, lastq.x, lastq.y, '마지막 칸');
    await p.waitFor(`(function(){var s=SZF.opDaily._state(); return s&&s.over;})()`, 3000);
    const hiddenRes = await p.eval(`(function(){var r=document.querySelector('.szf-hs-dy .hs-res'); return !r||r.hidden;})()`);
    ok(hiddenRes, '판이 끝났지만 결과 카드는 아직 안 떴다');
    await tapSel(p, '.szf-hs-dy .hs-x', '카드 전에 닫기');
    await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(250);
    const tt = await p.eval(`(document.querySelector('.szf-toast')||{innerText:''}).innerText.replace(/\\s+/g,' ')`);
    note('닫은 뒤 토스트: ' + tt);
    ok(/\+22/.test(tt) && /\+1/.test(tt), '받은 합금·자료가 토스트로 보인다 (' + tt + ')');
    ok((await BS(p)).dyd === 20799, '보상은 그대로 저장됐다');
    ok(errs0() === 0, '콘솔·페이지 오류 0 (' + JSON.stringify(cons(p)) + ')');
  }
  if(RAN.size === 0) throw new Error('지층 검사 실패: ONLY=' + ONLY + ' 에 맞는 구역이 없어 아무것도 돌지 않았다 (구역: ' + [...SEEN].join(' ') + ')');
  const bad = ONLY ? ONLY.split(',').filter(n => !SEEN.has(n)) : [];
  if(bad.length) throw new Error('지층 검사 실패: 모르는 구역 ' + bad.join(',') + ' (구역: ' + [...SEEN].join(' ') + ')');
  console.log('끝');
}
