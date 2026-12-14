/* 은하 개척 — 진짜 입력으로 미션을 깨 보는 검사(2026-12-12 '첫 구슬에 위성 버튼이 없다' 사고 뒤에 추가).

     node scripts/frontier/shot.mjs scripts/frontier/input.steps.mjs

   mission-check.mjs 는 엔진 함수를 직접 불러서 목표·결과 계약을 본다 — 그래서 '사람 손이 닿는 버튼이 화면에 있는가'는
   거기서 안 잡힌다. 이 검사는 CDP 로 진짜 터치·마우스·키 입력을 보낸다:
     1) 폰(360×640 터치): 처음 온 사람 흐름 그대로 m01 → 중계 창이 열리면 위성 버튼이 보이고, 두 번 누르면 구슬이 이어지고, 성공 화면까지
     2) PC(1280×800 마우스·키보드): m01 을 R 두 번으로 / 위성 버튼 두 번 클릭으로, 마우스로 조종이 되는지
     3) 폰: 빔+위성이 다 있는 m06 — 길게 = BEAM(위성은 안 걸림), 짧게 두 번 = 위성, 일시정지 중에는 안내가 숨는다
     4) 가로로 눕힌 폰(740×360): 옆 여백 배치에서 버튼끼리 안 겹치고 위성이 눌린다
     5) 조종 방식을 '클래식'으로 저장해 둔 폰: 미션에서는 그래도 버튼이 판 위에 뜬다
     6) 실제 폰 크기들(360×780 · 412×892 · 390×664 · 320×568 · 393×851): 첫 미션이 시작하자마자 위성 버튼이 보이고 10초 안에 켜진다
   하나라도 어긋나면 예외를 던져 shot.mjs 가 0 이 아닌 코드로 끝난다. ONLY=1,2 처럼 구간을 고른다(한 번에 4분을 넘기지 않게 1,2 / 3,4,5 / 6 으로 나눠 돌린다).

   2026-12-12 두 번째 사고 — 운영자 폰(세로로 긴 화면)에서 "여전히 조작부가 안 보인다". 버튼은 중계 창이 열려야만 나왔고, 첫 비행은 첫 창을
   건너뛰어 27.5초 동안 누를 것이 하나도 없었다. 이 검사는 그때까지 '창이 열린 뒤'만 봤다. 그래서 지금은 **시작 1.5초**에 먼저 본다(early):
   위성 버튼이 대기 모습으로 화면에 있는가 · 무엇을 기다리는지 안내가 있는가 · 첫 창이 10초 안에 열리는가. */
import { full } from './social-shot-lib.mjs';

const ONLY = process.env.ONLY || '';
/* IF = 비행 창 안에서 참인가. 창이 아직 뜨는 중이면(변수 준비 전) 오류가 나는데, 그것을 참으로 읽으면 기다림이 그냥 통과한다 — 반드시 false */
/* 비행 창은 꼭 이름(.szf-fl-ifr)으로 찾는다 — 실제 사이트에서는 Cloudflare 가 봇 판별용 숨은 iframe 을 페이지에 끼워 넣어(cdn-cgi/challenge-platform)
   'iframe' 만으로 찾으면 그 빈 창을 잡는다(2026-12-12, 배포 뒤 검사가 70초를 기다리다 실패했다) */
const IF = (js) => `(function(){var f=document.querySelector('iframe.szf-fl-ifr'); if(!f) return false; var w=f.contentWindow; try{ return w.eval(${JSON.stringify(js)}) === true; }catch(e){ return false; } })()`;
const STATE = `(function(){var f=document.querySelector('iframe.szf-fl-ifr'); if(!f) return null; var w=f.contentWindow, d=w.document, fr=f.getBoundingClientRect();
  function R(e){ if(!e) return null; var r=e.getBoundingClientRect(), c=w.getComputedStyle(e); return {x:r.left+fr.left,y:r.top+fr.top,w:r.width,h:r.height,vis:c.visibility,op:+c.opacity}; }
  var o={vw:innerWidth,vh:innerHeight}; o.sat=R(d.getElementById('satBtn')); o.beam=R(d.getElementById('gravBtn')); o.tip=R(d.getElementById('szMisTip')); o.cv=R(d.getElementById('canvasWrap'));
  o.pause=R(d.getElementById('szMisPause')); o.rews=[].map.call(d.querySelectorAll('#rewardRow .reward-slot'),R); o.arc=d.body.classList.contains('szf-arc'); o.arcTxt=(d.querySelector('#satBtn .szf-arc-txt.c')||{}).textContent||''; (function(){ var b=d.getElementById('satBtn'); if(!b){ o.hitSat=false; return; } var r=b.getBoundingClientRect(), e=d.elementFromPoint(r.left+r.width/2, r.top+r.height/2); o.hitSat=!!e&&b.contains(e); })();
  o.tipText=(d.getElementById('szMisTip')||{}).textContent||''; o.chip=(d.getElementById('satChip')||{}).textContent||''; o.satCls=(d.getElementById('satBtn')||{}).className||'';
  try{ o.ms=w.eval('missionState'); o.armed=w.eval('szSatArmed'); o.lk=w.eval('szLinkN'); o.beamOn=w.eval('gravityFieldActive'); o.float=w.SZCTL.on; o.px=w.eval('player.x'); o.el=Math.round(w.eval('SZMIS.state().rel')); }catch(e){ o.err=e.message; }
  return JSON.stringify(o); })()`;
const WHY = `(function(){var f=document.querySelector('iframe.szf-fl-ifr'); if(!f) return 'iframe 없음 · 허브: '+(document.querySelector('.szf-fl-bubble')?'안내 말풍선':'')+' '+document.body.className; var w=f.contentWindow, o={}; try{ o.ready=w.document.readyState; o.html=w.document.documentElement.className; o.body=w.document.body&&w.document.body.className; }catch(e){ o.e1=e.message; } try{ o.running=w.eval('running'); o.paused=w.eval('paused'); }catch(e){ o.e2=e.message; } try{ o.mis=JSON.stringify(w.SZMIS&&w.SZMIS.state&&w.SZMIS.state()); }catch(e){ o.e3=e.message; } o.vis=document.visibilityState; o.focus=document.hasFocus(); return JSON.stringify(o); })()`;
const ok = (c, msg) => { if (!c) throw new Error('입력 검사 실패: ' + msg); console.log('  ok  ' + msg); };
const hit = (a, b) => !!a && !!b && a.vis === 'visible' && b.vis === 'visible' && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const HUB = (sel) => `(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; var r=e.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height}); })()`;
const shown = (r, st, op) => !!r && r.vis === 'visible' && r.op >= (op || 0.6) && r.w >= 40 && r.x >= 0 && r.y >= 0 && r.x + r.w <= st.vw + 1 && r.y + r.h <= st.vh + 1;
/* BEAM 은 충전 전에는 흐리다(진하기 0.44 — 클래식과 같은 모습). 자리에 있는지만 본다 */
const seen = (r, st) => shown(r, st, 0.3);

async function state(p) { return JSON.parse(await p.eval(STATE)); }
async function untilWindow(p, again) {
  for (let i = 0; ; i++) {
    await p.waitFor(`!!document.querySelector('iframe.szf-fl-ifr')`, 30000);
    /* 허브는 준비 신호가 한도(받는 동안 60초 · 다 받은 뒤 8초) 안에 안 오면 창을 닫고 '다시?' 를 묻는다 — 그러면 처음부터 다시 띄운다.
       2026-12-15 전에는 창을 만든 때부터 8초여서 회선이 느린 순간 여기서 떨어졌다(flight-wait.steps.mjs 가 그 경우를 따로 본다) */
    try { await p.waitFor(`!document.querySelector('iframe.szf-fl-ifr') || ${IF('running === true')}`, 85000); }
    catch (e) { console.log('  비행 창 상태', await p.eval(WHY)); throw e; }
    if (await p.eval(`!!document.querySelector('iframe.szf-fl-ifr')`)) break;
    if (!again || i >= 2) throw new Error('입력 검사 실패: 비행 창이 준비 신호 전에 닫혔다(허브의 준비 한도)');
    console.log('  (비행 창이 늦어 허브가 닫았다 — 다시 띄운다)');
    await p.sleep(1500); await again();
  }
  /* 시작 직후 — 창이 열리기 전의 화면(처음 온 사람이 맨 먼저 보는 것) */
  await p.sleep(1500);
  const early = await state(p);
  await p.waitFor(IF(`missionState === 'active'`), 60000);
  const at = (await state(p)).el;
  await p.sleep(800);
  const st = await state(p);
  st.early = early; st.openAt = at;
  if (process.env.DEBUG) console.log('  state', JSON.stringify(st));
  return st;
}
/* 위성만 있는 미션(첫 구슬)의 시작 화면: 버튼이 대기 모습으로 보이고, 안내가 무엇을 기다리는지 말해 주고, 첫 창이 곧 열린다 */
function firstSight(st, key) {
  const e = st.early;
  ok(e.ms !== 'active' && e.el < 5000, '시작 직후를 봤다 (' + (e.el / 1000).toFixed(1) + '초, 창은 아직 닫힘)');
  ok(shown(e.sat, e, 0.5) && /disabled/.test(e.satCls), '시작하자마자 위성 버튼이 화면 안에 보인다(대기 모습, 진하기 ' + e.sat.op + ')');
  /* 원호 배치는 칩을 감추고 같은 글자를 버튼 얼굴(SVG)에 옮겨 그린다 — 사람이 보는 쪽을 읽는다 */
  ok(/\d/.test(e.arc ? e.arcTxt : e.chip), '버튼에 남은 초가 적혀 있다: ' + (e.arc ? e.arcTxt : e.chip));
  ok(e.tip && e.tip.vis === 'visible' && (key ? /R/ : /두 번/).test(e.tipText), '무엇을 기다리는지 안내가 있다: ' + e.tipText);
  ok(e.sat.y + e.sat.h <= e.cv.y + e.cv.h + 1, '버튼이 판 안에 있다(아래 인물 칸에 깔리지 않는다)');
  ok(e.tip.x >= 0 && e.tip.y >= 0 && e.tip.x + e.tip.w <= e.vw + 1 && e.tip.y + e.tip.h <= e.vh + 1 && !hit(e.tip, e.sat), '안내가 화면 안에 있고 버튼을 안 가린다');
  ok(st.openAt <= 10000, '첫 중계 창이 10초 안에 열린다 (' + (st.openAt / 1000).toFixed(1) + '초)');
  ok(st.sat.op >= 0.9 && st.sat.op > e.sat.op && /armed/.test(st.satCls), '창이 열리면 버튼에 불이 들어온다(대기 ' + e.sat.op + ' → ' + st.sat.op + ')');
  ok(st.hitSat === true, '불이 들어온 버튼 한가운데가 실제로 눌리는 자리다(다른 것이 덮고 있지 않다)');
}
/* 저장을 심고 지도에서 그 미션을 바로 띄운 뒤, 중계 창이 열릴 때까지 */
async function fly(p, o, id) {
  const go = async () => {
    const sv = full(); sv.set.lang = 'ko';
    await p.open('/games/frontier/?dev=map', Object.assign({ settle: 2500, clear: true }, o, { storage: Object.assign({ szf_save: sv, lp_stat_me: '1' }, o.storage || {}) }));
    await p.eval(`void SZF.flight.launch(${JSON.stringify(id)})`);
  };
  await go();
  return untilWindow(p, go);
}

async function phoneFirstBead(p) {
  console.log('1) 폰 · 처음 온 사람 · m01');
  await p.open('/games/frontier/', { w: 360, h: 640, settle: 2500, clear: true, storage: { lp_stat_me: '1' } });
  await p.click('.szf-fl-go'); await p.sleep(1400);
  await p.click('.szf-wt-go'); await p.sleep(1400);
  await p.click('.szf-wt-go'); await p.sleep(2000);
  const st = await untilWindow(p);
  ok(st.float === true, '떠 있는 조종판이 켜져 있다');
  firstSight(st);
  ok(shown(st.sat, st), '중계 창이 열리면 위성 버튼이 화면 안에 또렷이 보인다');
  ok(st.tip && st.tip.vis === 'visible' && /두 번/.test(st.tipText), '안내 한 줄이 뜬다: ' + st.tipText);
  const x = st.sat.x + st.sat.w / 2, y = st.sat.y + st.sat.h / 2;
  await p.tap(x, y); await p.sleep(450);
  let s2 = await state(p);
  ok(s2.armed === true && s2.lk === 0, '첫 터치 = 준비(1/2)');
  ok(!s2.tip || s2.tip.vis !== 'visible', '한 번 누르면 안내가 사라진다');
  await p.tap(x, y); await p.sleep(700);
  s2 = await state(p);
  ok(s2.lk === 1, '둘째 터치 = 구슬 이어짐');
  await p.waitFor(`!document.querySelector('iframe.szf-fl-ifr') || ${IF('!!(window.SZMIS && SZMIS.state && SZMIS.state().ended)')}`, 60000);
  await p.sleep(4500);
  const txt = await p.eval(`(document.querySelector('.szf-screen')||document.body).innerText`);
  ok(/성공/.test(txt), '허브가 성공 화면을 띄운다');
}

async function pcFirstBead(p, how) {
  console.log('2) PC · m01 · ' + (how === 'key' ? 'R 두 번' : '위성 버튼 두 번 클릭'));
  const st = await fly(p, { w: 1280, h: 800, mobile: false }, 'm01');
  ok(st.float === true, 'PC 에서도 버튼이 판 위에 뜬다');
  firstSight(st, true);
  ok(shown(st.sat, st), '위성 버튼이 화면 안에 보인다');
  ok(st.tip && st.tip.vis === 'visible' && /R/.test(st.tipText), '안내가 키를 알려 준다: ' + st.tipText);
  await p.mouse(st.cv.x + st.cv.w * 0.8, st.cv.y + st.cv.h * 0.5, 'mouseMoved'); await p.sleep(900);
  const s1 = await state(p);
  ok(Math.abs(s1.px - st.px) > 20, '마우스로 조종이 된다 (x ' + Math.round(st.px) + ' → ' + Math.round(s1.px) + ')');
  const x = st.sat.x + st.sat.w / 2, y = st.sat.y + st.sat.h / 2;
  const press = async () => {
    if (how === 'key') { await p.key('r', 'KeyR', 'keyDown', 82); await p.sleep(70); await p.key('r', 'KeyR', 'keyUp', 82); }
    else { await p.mouse(x, y, 'mouseMoved'); await p.mouse(x, y, 'mousePressed'); await p.sleep(70); await p.mouse(x, y, 'mouseReleased'); }
  };
  await press(); await p.sleep(450);
  ok((await state(p)).armed === true, '첫 입력 = 준비');
  await press(); await p.sleep(700);
  ok((await state(p)).lk === 1, '둘째 입력 = 구슬 이어짐');
}

async function phoneBeamAndSat(p) {
  console.log('3) 폰 · m06 · 빔과 위성이 한 자리');
  const st = await fly(p, { w: 360, h: 640 }, 'm06');
  ok(seen(st.early.beam, st.early), '시작하자마자 가운데에 BEAM 버튼이 보인다(충전 전이라 흐리다: ' + st.early.beam.op + ')');
  ok(shown(st.sat, st), '중계 창이 열리면 가운데가 위성 얼굴로 바뀐다');
  /* 조향 — 버튼이 없는 자리를 손가락으로 끌면 기체가 따라온다 */
  const dx0 = st.cv.x + st.cv.w * 0.62, dy0 = st.cv.y + st.cv.h * 0.5;
  await p.touch('touchStart', dx0, dy0); await p.sleep(80);
  for (let i = 1; i <= 6; i++) { await p.touch('touchMove', dx0 + i * 12, dy0); await p.sleep(40); }
  await p.sleep(250);
  const sd = await state(p);
  await p.touch('touchEnd', dx0 + 72, dy0); await p.sleep(200);
  ok(sd.px - st.px > 20, '손가락으로 끌면 조향된다 (x ' + Math.round(st.px) + ' → ' + Math.round(sd.px) + ')');
  ok(sd.armed === false && sd.beamOn === false, '조향하는 동안 위성·BEAM 은 안 눌린다');
  const x = st.sat.x + st.sat.w / 2, y = st.sat.y + st.sat.h / 2;
  await p.touch('touchStart', x, y); await p.sleep(520);
  let s2 = await state(p);
  ok(s2.beamOn === true && s2.armed === false, '길게 = BEAM (위성은 안 걸린다)');
  ok(s2.beam && s2.beam.vis === 'visible', '누르는 동안은 BEAM 얼굴');
  await p.touch('touchEnd', x, y); await p.sleep(400);
  s2 = await state(p);
  ok(s2.beamOn === false && s2.lk === 0, '떼면 BEAM 꺼짐');
  /* 일시정지 — 허브 시트가 뜨는 동안 안내는 숨고, 계속하면 다시 뜬다 */
  ok(s2.tip && s2.tip.vis === 'visible' && s2.tip.op > 0.9, '안내가 다시 보인다(아직 한 번도 안 이었다)');
  await p.tap(st.pause.x + st.pause.w / 2, st.pause.y + st.pause.h / 2); await p.sleep(900);
  const rs = JSON.parse(await p.eval(HUB('.szf-fl-pause .szf-btn.pri')) || 'null');
  ok(!!rs, '일시정지 단추 → 허브의 정지 시트');
  ok(((await state(p)).tip || {}).op < 0.05, '정지 중에는 안내가 숨는다');
  await p.tap(rs.x + rs.w / 2, rs.y + rs.h / 2); await p.sleep(1300);
  ok(((await state(p)).tip || {}).op > 0.9, '계속하면 안내가 돌아온다');
  await p.tap(x, y); await p.sleep(420);
  ok((await state(p)).armed === true, '짧게 한 번 = 준비');
  await p.tap(x, y); await p.sleep(700);
  ok((await state(p)).lk === 1, '짧게 두 번 = 구슬 이어짐');
}

/* 가로로 눕힌 폰(낮은 창) — 옆 여백 배치: 이쪽 여백 아이템+BEAM, 반대쪽 여백 보상+SAT. 서로 안 겹치고 위성이 눌린다 */
async function phoneLandscape(p) {
  console.log('4) 가로 폰(740×360) · m06 · 옆 여백 배치');
  const st = await fly(p, { w: 740, h: 360 }, 'm06');
  ok(st.float === true && st.arc === false, '옆 여백 배치를 탄다');
  ok(shown(st.early.sat, st.early, 0.5) && seen(st.early.beam, st.early), '시작하자마자 위성(대기)·BEAM 버튼이 둘 다 보인다');
  ok(shown(st.sat, st), '위성 버튼이 화면 안에 보인다');
  ok(shown(st.beam, st), 'BEAM 버튼이 화면 안에 보인다');
  ok(!hit(st.sat, st.beam), '위성과 BEAM 이 안 겹친다');
  ok(!st.rews.some(r => hit(r, st.beam) || hit(r, st.sat) || hit(r, st.pause)), '보상 칸이 BEAM·위성·일시정지와 안 겹친다');
  ok(st.tip && st.tip.vis === 'visible' && /두 번/.test(st.tipText), '안내 한 줄이 뜬다');
  ok(!st.rews.some(r => hit(r, st.tip)) && !hit(st.tip, st.pause) && !hit(st.tip, st.beam), '안내 한 줄이 보상 칸·일시정지·BEAM 을 안 가린다');
  const x = st.sat.x + st.sat.w / 2, y = st.sat.y + st.sat.h / 2;
  await p.tap(x, y); await p.sleep(420);
  ok((await state(p)).armed === true, '위성 한 번 = 준비');
  await p.tap(x, y); await p.sleep(700);
  ok((await state(p)).lk === 1, '위성 두 번 = 구슬 이어짐');
  /* 같은 가로 폰에서 첫 미션(위성만) — 옆 여백 배치의 대기 버튼·안내도 시작부터 보인다 */
  console.log('4b) 가로 폰(740×360) · m01 · 옆 여백 배치');
  const s1 = await fly(p, { w: 740, h: 360 }, 'm01');
  ok(s1.float === true && s1.arc === false, '옆 여백 배치를 탄다');
  firstSight(s1);
  const x1 = s1.sat.x + s1.sat.w / 2, y1 = s1.sat.y + s1.sat.h / 2;
  await p.tap(x1, y1); await p.sleep(420);
  await p.tap(x1, y1); await p.sleep(700);
  ok((await state(p)).lk === 1, '두 번 눌러 구슬 이어짐');
}

/* 클래식 비행에서 조종 방식을 '클래식'으로 저장해 둔 사람 — 미션에서는 그래도 버튼이 판 위에 뜬다 */
async function classicPref(p) {
  console.log("5) 폰 · 조종 방식 '클래식' 저장 · m06");
  const st = await fly(p, { w: 360, h: 640, storage: { szx_ctl: 'classic' } }, 'm06');
  ok(st.float === true, '떠 있는 조종판이 켜진다');
  ok(shown(st.sat, st), '위성 버튼이 화면 안에 보인다');
  const x = st.sat.x + st.sat.w / 2, y = st.sat.y + st.sat.h / 2;
  await p.tap(x, y); await p.sleep(420);
  await p.tap(x, y); await p.sleep(700);
  ok((await state(p)).lk === 1, '두 번 눌러 구슬 이어짐');
  ok(await p.eval(`localStorage.getItem('szx_ctl')`) === 'classic', "저장된 '클래식' 설정은 그대로다(클래식 비행은 안 바뀐다)");
}

/* 실제 폰 크기들 — 세로로 긴 폰은 판(가로:세로 0.6) 아래에 인물 칸이 따로 생긴다. 거기서도 첫 미션이 시작하자마자 버튼이 보여야 한다 */
async function realSizes(p) {
  for (const [w, h] of [[360, 780], [412, 892], [390, 664], [320, 568], [393, 851]]) {
    console.log('6) 폰 ' + w + '×' + h + ' · m01');
    const st = await fly(p, { w, h }, 'm01');
    ok(st.float === true && st.arc === true, '원호 배치의 떠 있는 조종판');
    firstSight(st);
    const x = st.sat.x + st.sat.w / 2, y = st.sat.y + st.sat.h / 2;
    await p.tap(x, y); await p.sleep(420);
    await p.tap(x, y); await p.sleep(700);
    ok((await state(p)).lk === 1, '두 번 눌러 구슬 이어짐');
  }
}

export default async function (p) {
  const on = (k) => !ONLY || ONLY.split(',').includes(k);
  if (on('1')) await phoneFirstBead(p);
  if (on('2')) { await pcFirstBead(p, 'key'); await pcFirstBead(p, 'click'); }
  if (on('3')) await phoneBeamAndSat(p);
  if (on('4')) await phoneLandscape(p);
  if (on('5')) await classicPref(p);
  if (on('6')) await realSizes(p);
  ok(p.errors.length === 0, '페이지 오류 0건' + (p.errors.length ? ' — ' + JSON.stringify(p.errors.slice(-3)) : ''));
  console.log('입력 검사 통과');
}
