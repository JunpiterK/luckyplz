/* 첫 판 시험(진짜 입력). 번호별 실행:  ONLY=1 node scripts/frontier/shot.mjs scripts/mystery/tests/first-run.steps.mjs --timeout 300
   1 첫 방문자 솔로 360x780 ko(고리만 따라가기) · 2.1 390x844+안전영역 · 2.2 320x568 · 2.3 가로폰 780x360 · 3 PC 1280x800 마우스·키보드 · 4 영어 320 전 화면
   5.1~5.3 시드 7/21/1234 정답(화면 읽기) · 5.4 오답 · 5.5 사진 0장(문 닫힘) · 5.6 힌트 3단 전부
   6.x 적대적 입력(hostile.steps.mjs) · 7 그룹(room.test.mjs 만 — 여기서는 안 돎)
   기본(WHO 없음)은 무인: 범인을 데이터에서 읽어 바로 지목한다(WHO=right). WHO=ask 로 열면 사람이 답한다.
   '화면 읽기(ask, WHO=ask 일 때만)'는 스크립트가 캡처를 만들고 ASK 줄을 찍은 뒤 OUT/ans_<key>.txt 를 기다린다(사람=나 가 캡처를 보고 답을 적는다). */
import { check, note, finish, fails, truth, OUT } from './_drive.mjs';
import * as R from './_round.mjs';

const ONLY = process.env.ONLY;
const CASES = {};
const reg = (id, fn) => { CASES[id] = fn; };

/* 알려진 ask 답 보관: 환경변수 ANS_<key>="hale scope" 로 미리 주면 기다리지 않는다 */
async function photosShot(run) {
  const { H, p } = run;
  await H.T('btn.notebook', { wait: 700 });
  await H.T('tab.photo', { wait: 500 });
  const f = await H.snap('photos-tab');
  await H.audit('notebook-photos', { allowLow: true });
  await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(500);
  const open = await p.eval(`!!(MYS.shell.notebook&&MYS.shell.notebook.isOpen&&MYS.shell.notebook.isOpen())`);
  check(!open, run.H.tag + ' Esc 로 수첩이 닫힘');
  if (open) await H.T('btn.notebook', { wait: 400 });
  return f;
}
async function readAndAccuse(run, key, o) {
  const { H, p } = run;
  if (process.env.HINTS) { await p.eval(`__mys.skip(100000)`); for (let i = 0; i < +process.env.HINTS; i++) { await H.T('btn.hint', { wait: 500 }); if (i < 2 && await H.where('hint.next')) { /* 다음 귀띔 */ } } note('힌트 사용 ' + (await p.eval(`MYS.state.hints.used`))); }
  const aShot = OUT + run.H.tag + '_A-all-standing.png';
  await photosShot(run);
  const stillShots = [];
  let who, where;
  if (o.who === 'right' || o.who === 'wrong' || o.who === 'truth') {
    const tr = await truth(p); who = o.who === 'wrong' ? tr.l : tr.c; where = tr.hide;
    note(run.H.tag + ' (정답 구성에서 고름: ' + o.who + ' → ' + who + ')');
  } else {
    const ans = await R.askMe(run, key);
    who = ans[0]; where = ans[1];
  }
  const tr = await truth(p); run.truth = tr;
  await R.accuse(run, { who, where, how: o.how !== false, photoB: true });
  return { who, tr };
}

/* ───────── 1. 첫 방문자 솔로 ───────── */
reg('1', async (p) => {
  const run = R.newRun(p, 'c1', { lang: 'ko', w: 360, h: 780 });
  await R.open(run);
  await R.pins(run);
  const caps = await R.followRings(run);
  note('안내 캡션 순서: ' + caps.join(' > '));
  /* 안내가 끝난 뒤 화면: 지금 누를 것이 보이는가 */
  await run.H.audit('after-guide');
  for (const who of ['hale', 'oscar', 'hannah', 'maya']) await R.claimPhoto(run, who);
  run.mark('말 자리 사진 4장');
  check(await run.H.hasPhotoCounter(), '사진 계수 보임');
  await R.seeLooks(run);
  const r = await readAndAccuse(run, 'c1', { who: process.env.WHO || 'right', how: true });
  await R.reveal(run);
  const out = await R.errorsCheck(run);
  const res = await p.eval(`JSON.stringify(MYS.state.result)`);
  note('결과 ' + res + ' | 정답 ' + JSON.stringify(r.tr));
  run.table();
  const total = run.marks[run.marks.length - 1][1];
  note('총 기계 시간 ' + total.toFixed(0) + '초 (CASE01 §7 첫 판 예산 275초=수사 4:35 중 읽기 포함 — 기계 값은 하한)');
});

/* ───────── 2. 화면 크기 ───────── */
function sized(id, cfg) {
  reg(id, async (p) => {
    const run = R.newRun(p, 'c' + id, cfg);
    await R.open(run);
    await R.pins(run);
    await R.tobyPhoto(run);
    await run.H.audit('after-A');
    await R.claimPhoto(run, 'hale');
    await run.H.audit('claim-pano');
    await R.claimPhoto(run, 'oscar');
    await R.seeLooks(run);
    const tr = await truth(p);
    await R.accuse(run, { who: tr.c, where: tr.hide, how: true });
    await R.reveal(run);
    await R.errorsCheck(run);
    run.table();
  });
}
sized('2.1', { lang: 'ko', seed: 21, w: 390, h: 844, safe: { top: 47, bottom: 34, left: 0, right: 0 }, bottomInset: 34 });
sized('2.2', { lang: 'ko', seed: 21, w: 320, h: 568 });
/* 가로 폰은 아래에서 따로 */

/* 4. 영어 320 */
sized('4', { lang: 'en', seed: 1234, w: 320, h: 640 });

/* 3. PC: 마우스·키보드 */
reg('3', async (p) => {
  const run = R.newRun(p, 'c3', { lang: 'ko', seed: 7, w: 1280, h: 800, input: 'mouse', dpr: 1 });
  const { H } = run;
  await R.open(run);
  await R.pins(run);
  /* 가운데 열(최대 520)이고 양옆 여백에 게임 UI 가 새지 않는다 */
  const col = JSON.parse(await p.eval(`JSON.stringify(document.querySelector('.mys').getBoundingClientRect())`));
  check(col.width <= 522 && Math.abs((col.left + col.width / 2) - 640) < 3, 'PC: 게임 열 폭 ' + Math.round(col.width) + ' 가운데 정렬');
  await H.audit('pc-stage');
  /* Tab: 첫 조작 요소(시계 앞 표식)에 초점을 둔 뒤 눌러 본다. 헤드리스 Edge 는 문서 처음에서 Tab 을 누르면 창 밖으로 나가 blur 가 난다.
     끝(지목 단추) 다음에 사이트 링크·창 밖으로 나가는 건 브라우저 기본 동작이고, 그때 자리 비움 일시정지 창이 뜨는 것도 설계다. */
  await p.eval(`MYS.dev.el('spot.corridor_clock').focus()`);
  const seq = [], noRing = [];
  for (let i = 0; i < 30; i++) {
    const d = await p.eval(`(function(){var a=document.activeElement; if(!a||a===document.body) return 'body'; var mine=a.closest&&a.closest('.mys'); var cs=getComputedStyle(a), dot=a.querySelector&&a.querySelector('.dot'), cd=dot?getComputedStyle(dot):null; var vis=(cs.outlineStyle!=='none'&&parseFloat(cs.outlineWidth)>0)||(cs.boxShadow&&cs.boxShadow!=='none')||(cd&&cd.outlineStyle!=='none'&&parseFloat(cd.outlineWidth)>0)||/(lamp|on|cur)/.test(a.className); return (mine?'mys':'site')+':'+String(a.className).split(' ').slice(0,2).join('.')+'|'+(a.getAttribute('aria-label')||a.textContent||'').trim().slice(0,10)+'|ring='+(vis?1:0);})()`);
    seq.push(d); if (!d.startsWith('mys') ) break;
    if (d.endsWith('ring=0')) noRing.push(d);
    await p.key('Tab', 'Tab', 'keyDown', 9); await p.key('Tab', 'Tab', 'keyUp', 9); await p.sleep(70);
  }
  const mysSeen = new Set(seq.filter(x => x.startsWith('mys')));
  check(mysSeen.size >= 14, 'Tab 이 게임 안 서로 다른 조작 요소 ' + mysSeen.size + '곳에 닿는다(표식 8+단서 4+하단 바…)');
  note('Tab 순서(앞 14): ' + seq.slice(0, 14).join(' > '));
  note('초점 표시를 못 알아본 요소 ' + noRing.length + '개: ' + noRing.slice(0, 6).join(' ; '));
  let ov = false; for (let k = 0; k < 12 && !ov; k++) { await p.sleep(300); ov = await p.eval(`!!document.querySelector('.lp-ap-ov.on')`); }
  note('Tab 이 게임 밖으로 나가면 자리 비움 창: ' + ov);
  if (ov) { await p.eval(`document.querySelector('[data-ap=go]').click()`); await p.sleep(500); }
  const ring = await p.eval(`(function(){var a=document.activeElement; if(!a) return ''; var cs=getComputedStyle(a); var d=a.querySelector&&a.querySelector('.dot'); var cd=d?getComputedStyle(d):null; return (cs.outlineStyle+' '+cs.outlineWidth)+' | dot:'+(cd?cd.outlineStyle+' '+cd.outlineWidth:'-');})()`);
  note('Tab 초점 표시(마지막 요소): ' + ring);
  await H.snap('tab-focus');
  await p.eval(`document.activeElement&&document.activeElement.blur()`);
  /* Tab 으로 창 밖까지 나갔다 오면 돌아온 초점이 자리 비움 창을 늦게 띄운다(부하가 크면 클릭 뒤에 뜨기도, 앞에 뜨기도 한다 — 2026-12-18 CPU 4배 제한에서 재현: 창이 먼저 떠서 표식 누름을 삼켰다).
     상태가 가라앉을 때까지 보고 창을 치운 뒤에 누른다. */
  const away = await H.settleAway();
  if (away) note('복귀 후 자리 비움 창 → 계속하기 ' + away + '번');
  await H.T('spot.corridor_clock', { wait: 1500, mouse: true });
  await H.settleAway();
  await H.T('btn.stand', { wait: 1800, mouse: true });
  /* 마우스로 끌어 둘러보기 */
  const a0 = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  let vf = await H.where('vf');
  if (!vf) { await R.dumpWhy(run, 'vf 없음(btn.stand 뒤)'); }
  await H.mdrag(vf.x + vf.w * 0.6, vf.y + vf.h * 0.5, vf.x + vf.w * 0.3, vf.y + vf.h * 0.5);
  const a1 = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  note('끌기: yaw ' + a0.yaw + ' → ' + a1.yaw);
  check(Math.abs(a1.yaw - a0.yaw) > 5, 'PC: 마우스로 끌면 시선이 돈다');
  /* 휠은 파노라마를 깨지 않고 페이지를 스크롤하지도 않는다 */
  const y0 = await p.eval(`window.scrollY`);
  for (let k = 0; k < 4; k++) { await p.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: vf.x + vf.w / 2, y: vf.y + vf.h / 2, deltaX: 0, deltaY: 240 }); await p.sleep(120); }
  const a2 = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  const y1 = await p.eval(`window.scrollY`);
  note('휠 후 pano ' + JSON.stringify(a2) + ' scrollY ' + y0 + '→' + y1);
  check(y1 === y0, 'PC: 휠로 페이지가 스크롤되지 않는다');
  check(a2.view === 'pano' && isFinite(a2.yaw) && isFinite(a2.pitch), 'PC: 휠 뒤에도 파노라마 시선 값이 정상');
  await H.snap('pc-pano-after-wheel');
  await H.audit('pc-pano');
  /* 방향키로 둘러보기 */
  const b0 = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  await p.eval(`(document.activeElement&&document.activeElement.blur&&document.activeElement.blur(),0)`);
  for (let k = 0; k < 6; k++) { await p.key('ArrowRight', 'ArrowRight', 'keyDown', 39); await p.sleep(60); await p.key('ArrowRight', 'ArrowRight', 'keyUp', 39); }
  const b1 = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  note('방향키 → : yaw ' + b0.yaw + ' → ' + b1.yaw);
  if (Math.abs(b1.yaw - b0.yaw) < 1) note('방향키로는 시선이 안 돌아간다(마우스 끌기·화살표 단추만)');
  /* 나머지 한 판을 마우스로 끝낸다 */
  await H.T('btn.back', { wait: 1500, mouse: true }); await H.T('btn.stand', { wait: 1800, mouse: true });
  await H.T('chip.eye.toby', { wait: 500, mouse: true });
  await H.T('hot.window', { wait: 1500, mouse: true });
  await H.T('btn.place', { wait: 600, mouse: true });
  await H.T('chip.stand.hale', { wait: 250, mouse: true });
  await H.T('shutter', { wait: 1400, mouse: true });
  await R.claimPhoto(run, 'hale');
  await R.seeLooks(run);
  const tr = await truth(p);
  await R.accuse(run, { who: tr.c, where: tr.hide, how: true });
  await R.reveal(run);
  /* Esc 로 수첩·지목 화면이 닫히는가는 5.x 에서(photosShot) */
  await R.errorsCheck(run);
  run.table();
});

/* 5.x 시드 */
for (const [id, seed] of [['5.1', 7], ['5.2', 21], ['5.3', 1234]]) {
  reg(id, async (p) => {
    const run = R.newRun(p, 'c' + id, { lang: 'ko', seed, w: 360, h: 780 });
    await R.open(run);
    await R.pins(run);
    await R.tobyPhoto(run);
    for (const who of ['hale', 'oscar', 'hannah', 'maya']) await R.claimPhoto(run, who);
    await R.seeLooks(run);
    const { who, tr } = await readAndAccuse(run, 'seed' + seed, { who: process.env.WHO || 'right', how: true });
    const out = await R.reveal(run);
    await R.errorsCheck(run);
    note('seed ' + seed + ' 내 답=' + who + ' 정답=' + tr.c + ' 결과=' + JSON.stringify(out));
    check(who === tr.c, 'seed ' + seed + ': 화면을 읽어 고른 범인이 정답과 같다(' + who + ' vs ' + tr.c + ')');
    run.table();
  });
}
reg('5.4', async (p) => {
  const run = R.newRun(p, 'c5.4', { lang: 'ko', seed: 7, w: 360, h: 780 });
  await R.open(run); await R.pins(run); await R.tobyPhoto(run);
  for (const who of ['hale', 'oscar', 'hannah', 'maya']) await R.claimPhoto(run, who);
  const r = await readAndAccuse(run, 'wrong', { who: 'wrong', how: true });
  const out = await R.reveal(run);
  await R.errorsCheck(run);
  note('오답 결과 ' + JSON.stringify(out));
  const res = JSON.parse(await p.eval(`JSON.stringify(MYS.state.result)`));
  check(res && res.score && res.score.correct === false && res.score.total === 0 && res.score.stars === 0, '오답이면 점수 0/별 0: ' + JSON.stringify(res && res.score));
  const txt = await p.eval(`(document.querySelector('.mys-s-res')||document.body).innerText`);
  note('오답 결과 화면 글(앞 400자): ' + String(txt).replace(/\s+/g, ' ').slice(0, 400));
});
reg('5.5', async (p) => {
  const run = R.newRun(p, 'c5.5', { lang: 'ko', seed: 7, w: 360, h: 780 });
  const { H } = run;
  await R.open(run); await R.pins(run);
  const st0 = await H.st();
  check(st0.photos.length === 0, '사진 0장으로 시작');
  const cnt = await p.eval(`(MYS.dev.el('hud.photos')||{}).innerText`);
  check(/0\s*\/\s*2/.test(String(cnt)), '계수 0/2 보임: ' + String(cnt).replace(/\s+/g, ' '));
  await H.snap('gate0');
  const locked = await p.eval(`(function(){var b=MYS.dev.el('btn.accuse'); return b&&(b.disabled||b.getAttribute('aria-disabled')==='true'||b.classList.contains('locked'));})()`);
  note('지목 단추 잠김 표시: ' + locked);
  await H.T('btn.accuse', { wait: 1200 });
  let st = await H.st();
  check(st.ph === 'investigate', '사진 없이 지목 누름 → 지목 화면이 안 열림(phase=' + st.ph + ')');
  const accOpen = await H.where('acc.submit');
  check(!accOpen, '지목 화면 제출 단추가 안 보임');
  await H.snap('gate-after-tap');
  const toast = await p.eval(`(MYS.dev.el('hud.toast')||{}).innerText`);
  note('눌렀을 때 안내: ' + String(toast).replace(/\s+/g, ' '));
  /* 토비 사진만으로도(칸 B 없음) 문은 닫혀 있어야 한다 */
  await R.tobyPhoto(run);
  await H.T('btn.accuse', { wait: 1200 });
  st = await H.st();
  note('토비 사진 1장만: phase=' + st.ph);
  check(st.ph === 'investigate', '말 자리 사진 없이는 여전히 닫힘(phase=' + st.ph + ')');
  await R.errorsCheck(run);
});
reg('5.6', async (p) => {
  const run = R.newRun(p, 'c5.6', { lang: 'ko', seed: 7, w: 360, h: 780 });
  const { H } = run;
  await R.open(run); await R.pins(run);
  const first = await p.eval(`(MYS.state.hints&&MYS.state.hints.used)||0`);
  const seen = [];
  for (let i = 0; i < 5; i++) {
    /* 램프가 꺼져 있으면 첫 누름은 '잠깐 기다려요' 토스트일 수 있다 — 시계를 앞당기지 않고 진짜로 기다려 본다 */
    let lit = await p.eval(`!!MYS.shell.hints.lamp()`);
    if (!lit) { await H.T('btn.accuse', { wait: 600 }); lit = await p.eval(`!!MYS.shell.hints.lamp()`); note('잠긴 지목 단추를 누르면 램프가 켜진다: ' + lit); }
    await H.T('btn.hint', { wait: 700 });
    const card = await H.where('hint.card');
    const txt = card ? await p.eval(`MYS.dev.el('hint.card').innerText`) : null;
    note('힌트 시도 ' + (i + 1) + ' 램프=' + lit + ' 카드=' + (card ? String(txt).replace(/\s+/g, ' ').slice(0, 70) : '없음'));
    if (i === 0) await H.snap('hint1');
    if (card) { seen.push(txt); await H.audit('hint' + i, { needTarget: true }); const nx = await H.where('hint.next'); if (nx) { await H.T('hint.next', { wait: 600 }); const c2 = await p.eval(`MYS.dev.el('hint.card')?MYS.dev.el('hint.card').innerText:null`); if (c2) seen.push(c2); } await H.T('hint.close', { wait: 400 }).catch(() => {}); }
  }
  const used = await p.eval(`JSON.stringify(MYS.state.hints)`);
  note('힌트 상태 ' + used);
  check(seen.length >= 1, '힌트 카드를 한 번 이상 열 수 있다(' + seen.length + ')');
  const hs = JSON.parse(used); check(hs.used >= 3, '힌트 3단을 다 쓸 수 있다(used=' + hs.used + ')');
  await R.errorsCheck(run);
});

/* 2.3 가로 폰: 깨진 화면 대신 '세로로 돌려 주세요'가 덮고, 돌려 세우면 판이 그대로 이어진다 */
reg('2.3', async (p) => {
  const run = R.newRun(p, 'c2.3', { lang: 'ko', seed: 21, w: 780, h: 360 });
  const { H } = run;
  await R.open(run);
  const rot = async () => JSON.parse(await p.eval(`JSON.stringify((function(){var e=document.querySelector('.mys-rotate'); if(!e) return null; var cs=getComputedStyle(e), r=e.getBoundingClientRect(); var t=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); return {disp:cs.display, w:r.width, h:r.height, text:e.innerText.replace(/\\s+/g,' '), top:!!(t&&(t===e||e.contains(t)))};})())`));
  let r = await rot(); note('가로 회전 안내: ' + JSON.stringify(r));
  check(r && r.disp === 'flex' && r.top && r.h >= 340, '가로 780x360 에서 회전 안내가 화면을 덮는다');
  check(r && /세로/.test(r.text), '안내 글이 한국어 "세로로 돌려 주세요"');
  await H.snap('landscape-entry');
  await H.T('entry.solo', { wait: 1300 }).catch(() => {});
  await p.cdp('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 1, mobile: true });
  await p.sleep(1200);
  r = await rot(); check(r && r.disp === 'none', '세로로 돌리면 안내가 사라진다');
  await H.snap('portrait-again');
  await R.pins(run);
  await R.tobyPhoto(run);
  await R.errorsCheck(run);
});

export default async function (p) {
  const ids = Object.keys(CASES);
  if (!ONLY) { console.log('ONLY=<' + ids.join('|') + '> 로 한 번호씩 실행'); process.exitCode = 2; return; }
  const list = ONLY.split(',');
  for (const id of list) {
    if (!CASES[id]) { console.log('없는 번호 ' + id); fails.push('없는 번호 ' + id); continue; }
    console.log('=== case ' + id + ' ===');
    try { await CASES[id](p); } catch (e) { fails.push('case ' + id + ' 예외: ' + (e && e.message)); console.log('  EXC ' + (e && e.stack || e)); }
    finish(id);
  }
  if (fails.length) throw new Error('실패 ' + fails.length + '건');
}
