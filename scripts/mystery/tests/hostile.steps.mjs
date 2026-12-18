/* 적대적 입력 시험. ONLY=6.1 … 6.20 node scripts/frontier/shot.mjs scripts/mystery/tests/hostile.steps.mjs --timeout 200
   6.1 더블탭 · 6.2 표식에서 시작하는 끌기 · 6.3 파노라마 중 회전 · 6.4 30초 백그라운드(수사·공개) · 6.5 단계마다 새로고침 · 6.6 WebGL 끔 · 6.7 느린 회선 · 6.8 표식 탭 정확도(8자리·4단서) · 6.14 두 표식 한가운데 누름 → 고르기 창 · 6.15 320 판 전 표식 점 한가운데 누름 · 6.16 넓은 판의 막이 */
import fs from 'node:fs';
import { check, note, finish, fails, truth } from './_drive.mjs';
const require_exists = (f) => { try { return fs.statSync(f).size > 2000; } catch (e) { return false; } };
import * as R from './_round.mjs';

const CASES = {};
const reg = (id, fn) => { CASES[id] = fn; };
const st = (p) => p.eval(`JSON.stringify({ph:MYS.state.phase,view:MYS.state.at.view,spot:MYS.state.at.spot,eye:MYS.state.at.eye,photos:MYS.state.photos.map(x=>x.id),cards:MYS.state.cards.length,round:MYS.state.round&&MYS.state.round.seed,errs:__mys.errors.length})`).then(JSON.parse);
async function start(p, tag, o) {
  const run = R.newRun(p, tag, Object.assign({ lang: 'ko', seed: 21, w: 360, h: 780, audit: false, snap: false }, o || {}));
  await R.open(run); await R.pins(run); return run;
}

reg('6.1', async (p) => {
  const run = await start(p, 'h1', { snap: true }); const { H } = run;
  /* 진입 단추 더블탭은 이미 지나갔다(pins). 여기서는 판 안 더블탭 */
  const w = await H.where('spot.corridor_clock');
  await p.tap(w.x + w.w / 2, w.y + w.h / 2); await p.tap(w.x + w.w / 2, w.y + w.h / 2); await p.sleep(1800);
  let s = await st(p); check(s.spot === 'corridor_clock' && s.view === 'stage', '표식 더블탭: 한 번 간 것과 같다 ' + JSON.stringify(s));
  const b = await H.where('btn.stand');
  await p.tap(b.x + b.w / 2, b.y + b.h / 2); await p.tap(b.x + b.w / 2, b.y + b.h / 2); await p.sleep(2000);
  s = await st(p); check(s.view === 'pano', '서서 보기 더블탭: 파노라마에 한 번만 들어간다(view=' + s.view + ')');
  await H.T('chip.eye.toby', { wait: 400 }); await H.T('hot.window', { wait: 1500 }); await H.T('btn.place', { wait: 500 }); await H.T('chip.stand.hale', { wait: 300 });
  /* 셔터 더블탭 → 사진 1장 */
  const sw = await H.where('shutter');
  await p.tap(sw.x + sw.w / 2, sw.y + sw.h / 2); await p.tap(sw.x + sw.w / 2, sw.y + sw.h / 2); await p.sleep(1500);
  s = await st(p); check(s.photos.filter(x => x === 'toby' || /^toby/.test(x)).length === 1 && s.photos.length === 1, '셔터 더블탭: 사진이 1장(' + s.photos.join(',') + ')');
  /* 칩 더블탭은 세웠다 눕힘(토글) — 상태가 일관된가 */
  await H.T('btn.accuse', { wait: 300 }); await H.T('btn.accuse', { wait: 300 });
  s = await st(p); check(s.ph === 'investigate', '잠긴 지목 더블탭: 지목 화면이 안 열린다');
  /* 지목 화면 열어 제출 더블 길게누름은 한 번만 제출 */
  const tr = await truth(p);
  for (const who of ['hale', 'oscar']) await R.claimPhoto(run, who);
  await R.accuse(run, { who: tr.c, where: tr.hide, how: true });
  /* bus.log 는 200칸 고리라 틱에 밀려 0 으로 센다 — 누적 카운터(bus.count)로 센다 */
  const subs = await p.eval(`MYS.bus.count('accuse:submit')`);
  check(subs === 1, '제출 이벤트는 정확히 한 번(' + subs + ')');
  await R.reveal(run); await R.errorsCheck(run);
});

/* 6.9 제출 정확히 한 번: 길게 누름 두 번 · 넘어가는 동안 다시 누름 · 키보드 · 새로고침 직후 */
reg('6.9', async (p) => {
  const run = await start(p, 'h9', { snap: true }); const { H } = run;
  await R.tobyPhoto(run);
  const tr = await truth(p);
  for (const who of ['hale', 'oscar']) await R.claimPhoto(run, who);
  /* 지목 화면을 열고 채운 뒤, 제출 단추를 두 번 연달아 길게 누른다(첫 번째가 제출되는 600ms 뒤에도 손을 떼지 않고, 곧바로 두 번째를 시작) */
  await H.T('btn.accuse', { wait: 1200 });
  await H.T('acc.who.' + tr.c, { wait: 400 });
  await p.eval(`document.querySelector('.mys-s-accb').scrollTop=9999`); await p.sleep(250);
  const w = await H.where('acc.submit'), cx = w.x + w.w / 2, cy = w.y + w.h / 2;
  const c0 = await p.eval(`MYS.bus.count('accuse:submit')`);
  await p.touch('touchStart', cx, cy); await p.sleep(900);          /* 첫 길게 누름: 600ms 에 제출 */
  await p.touch('touchEnd'); await p.touch('touchStart', cx, cy); await p.sleep(300);   /* 두 번째 누름이 바로 이어진다 */
  await p.touch('touchEnd');
  await p.tap(cx, cy); await p.tap(cx, cy);                           /* 넘어가는 동안 터치 */
  await p.eval(`(function(){var b=document.querySelector('.mys-s-accb button.open,.mys-s-acc .open');['pointerdown','pointerup'].forEach(function(n){(b||document.body).dispatchEvent(new Event(n,{bubbles:true}));});})()`);
  await p.key('Enter'); await p.key(' ');
  await p.eval(`MYS.shell.accuse.submit(true);MYS.shell.accuse.submit(false);MYS.shell.accuse.submit(true)`);
  await p.sleep(1500);
  const n1 = (await p.eval(`MYS.bus.count('accuse:submit')`)) - c0;
  check(n1 === 1, '제출은 정확히 한 번(길게 누름 둘 · 터치 · 키 · 직접 호출 뒤) ' + n1);
  const s1 = await st(p); note('제출 직후 ' + JSON.stringify(s1));
  const ans = await p.eval(`JSON.stringify(MYS.state.result&&MYS.state.result.score||null)`);
  check(ans && ans !== 'null', '점수가 저장됐다 ' + ans);
  /* 새로고침 직후: 결과 화면으로 복원, 다시 제출하지 않는다, 점수 그대로 */
  await p.cdp('Page.reload', {}); await p.sleep(4000);
  const s2 = await st(p), n2 = await p.eval(`MYS.bus.count('accuse:submit')`);
  const ans2 = await p.eval(`JSON.stringify(MYS.state.result&&MYS.state.result.score||null)`);
  const ph2 = typeof s2 === 'string' ? JSON.parse(s2).ph : s2.ph;
  check(ph2 === 'result' || ph2 === 'reveal', '새로고침 뒤 결과(또는 공개)로 돌아온다 ' + ph2);
  check(n2 === 0, '새로고침 뒤 제출 이벤트 0 (' + n2 + ')');
  check(ans2 === ans, '새로고침 뒤 점수 그대로');
  await H.snap('reload-after-submit');
  await R.errorsCheck(run);
});

reg('6.2', async (p) => {
  const run = await start(p, 'h2', { snap: true }); const { H } = run;
  /* 표식 한가운데에서 시작해 크게 끌고 놓는다 → 이동이 아니라 아무 일 없음 */
  const w = await H.where('spot.globe');
  await H.drag(w.x + w.w / 2, w.y + w.h / 2, w.x + w.w / 2 - 120, w.y + w.h / 2 - 150, 14);
  let s = await st(p); check(s.spot !== 'globe' || s.view === 'stage', '표식에서 시작한 큰 끌기: 이상한 화면으로 안 간다 ' + JSON.stringify(s));
  note('끌기 뒤 상태 ' + JSON.stringify(s));
  /* 짧은 끌기(손떨림 6px)는 탭으로 본다 */
  const c = await H.where('spot.side_table');
  await H.drag(c.x + c.w / 2, c.y + c.h / 2, c.x + c.w / 2 + 5, c.y + c.h / 2 + 4, 4);
  await p.sleep(1500); s = await st(p); note('손떨림 5px 끌기 뒤 spot=' + s.spot);
  check(s.spot === 'side_table', '손떨림 5px 는 탭으로 받아 그 자리로 간다');
  /* 파노라마에서 표식(고리) 위에서 시작한 끌기가 시선을 돌린다 */
  await H.T('spot.corridor_clock', { wait: 1500 }); await H.T('btn.stand', { wait: 1800 });
  const a0 = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  const vf = await H.where('vf');
  await H.drag(vf.x + vf.w * 0.7, vf.y + vf.h * 0.5, vf.x + vf.w * 0.2, vf.y + vf.h * 0.5, 14);
  const a1 = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  check(Math.abs(a1.yaw - a0.yaw) > 10, '파노라마 끌기: yaw ' + a0.yaw.toFixed(0) + '→' + a1.yaw.toFixed(0));
  const ring = await H.where('hot.window');
  if (ring) { await H.drag(ring.x + ring.w / 2, ring.y + ring.h / 2, ring.x + ring.w / 2 - 90, ring.y + ring.h / 2, 10); const a2 = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`)); const z = await H.where('zoom.view'); check(!z, '고리 위에서 시작한 끌기는 확대 창을 열지 않고 시선만 돌린다(yaw ' + a2.yaw.toFixed(0) + ')'); }
  await R.errorsCheck(run);
});

reg('6.3', async (p) => {
  const run = await start(p, 'h3', { snap: true }); const { H } = run;
  await H.T('spot.corridor_clock', { wait: 1500 }); await H.T('btn.stand', { wait: 1800 });
  await H.drag(250, 300, 120, 300, 10);
  const before = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  await p.cdp('Emulation.setDeviceMetricsOverride', { width: 780, height: 360, deviceScaleFactor: 1, mobile: true }); await p.sleep(1200);
  await H.snap('rot-land');
  await p.cdp('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 1, mobile: true }); await p.sleep(1500);
  const after = JSON.parse(await p.eval(`JSON.stringify(__mys.pano())`));
  await H.snap('rot-back');
  check(after.view === 'pano' && after.spot === before.spot && after.eye === before.eye, '회전 후에도 같은 자리·같은 눈 ' + JSON.stringify(after));
  note('회전 전후 yaw ' + before.yaw.toFixed(1) + ' → ' + after.yaw.toFixed(1));
  const vf = await H.where('vf'); check(vf && vf.w >= 300 && vf.h >= 250, '회전 뒤 시야 창 크기 정상 ' + JSON.stringify(vf));
  /* 더 좁은 폭(320)으로 바꿔도 시야 창이 따라 줄어드는가 */
  await p.cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 1, mobile: true }); await p.sleep(1500);
  const v2 = await H.where('vf'); note('320 으로 바꾼 뒤 시야 창 ' + JSON.stringify(v2));
  check(v2 && v2.w <= 320, '폭을 320 으로 줄이면 시야 창도 320 이하로(' + (v2 && v2.w) + ')');
  await H.audit('pano-320-after-resize'); await H.snap('pano-small');
  /* 회전 뒤에도 조작이 된다: 다시 들어가서 창 확대 */
  await H.T('btn.back', { wait: 1500 }); await H.T('btn.stand', { wait: 1800 });
  await H.T('chip.eye.toby', { wait: 500 }); await H.T('hot.window', { wait: 1500 });
  check(!!(await H.where('zoom.view')), '회전·크기 변경 뒤에도 창 확대가 열린다');
  await H.audit('zoom-320-after-rotate'); await H.snap('zoom-small');
  await R.errorsCheck(run);
});

/* 백그라운드 모의: 헤드리스에는 진짜 앱 전환이 없어 visibilityState 를 hidden 으로 바꾸고 visibilitychange·blur 를 보낸다(사이트 자리 비움 코드는 이 이벤트를 듣는다). 진짜 폰 백그라운드는 못 시험했다. */
async function freeze(p, ms) {
  await p.eval(`(function(){ Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'hidden';}}); Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}}); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('blur')); })()`);
  await p.sleep(ms);
  await p.eval(`(function(){ delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); })()`);
  await p.sleep(800);
}
reg('6.4', async (p) => {
  const run = await start(p, 'h4', { snap: true }); const { H } = run;
  await R.tobyPhoto(run);
  const e0 = await p.eval(`MYS.clock.now()-MYS.state.t0`);
  await freeze(p, 30000);
  const ov = await p.eval(`!!document.querySelector('.lp-ap-ov.on')`);
  note('30초 뒤 자리 비움 창: ' + ov);
  await H.snap('away');
  if (ov) { await p.eval(`document.querySelector('[data-ap=go]').click()`); await p.sleep(700); }
  const e1 = await p.eval(`MYS.clock.now()-MYS.state.t0`);
  note('경과(ms) 전 ' + e0 + ' 후 ' + e1 + ' 차이 ' + (e1 - e0));
  check(ov, '백그라운드 복귀 시 계속하기 창이 뜬다');
  check(e1 - e0 < 12000, '떠난 30초는 판 시간에서 빠진다(증가 ' + Math.round((e1 - e0) / 1000) + '초)');
  let s = await st(p); check(s.photos.length === 1 && s.view !== undefined, '복귀 뒤 사진·상태 그대로 ' + JSON.stringify(s));
  await R.errorsCheck(run);
});
reg('6.4.2', async (p) => {
  const run = await start(p, 'h4b', { snap: true }); const { H } = run;
  await R.tobyPhoto(run);
  const tr = await truth(p);
  for (const who of ['hale', 'oscar']) await R.claimPhoto(run, who);
  await R.accuse(run, { who: tr.c, where: tr.hide, how: true });
  await p.sleep(1500);
  const ph1 = (await st(p)).ph; note('제출 직후 phase ' + ph1);
  await freeze(p, 30000);
  if (await p.eval(`!!document.querySelector('.lp-ap-ov.on')`)) { note('공개 중 복귀: 자리 비움 창이 뜸'); await p.eval(`document.querySelector('[data-ap=go]').click()`); await p.sleep(600); } else note('공개 중 복귀: 창 없음(자동 진행)');
  await H.snap('reveal-after-away');
  await R.reveal(run); await R.errorsCheck(run);
});

reg('6.5', async (p) => {
  const run = await start(p, 'h5', { snap: true }); const { H } = run;
  const reload = async (label) => { await p.cdp('Page.reload', {}); await p.sleep(3500); await H.snap('reload-' + label); return st(p); };
  /* 1) 수사 초반(사진 0장) */
  let s = await reload('early'); note('초반 새로고침 → ' + JSON.stringify(s));
  note('초반(사진 0): 복원 ' + (s.ph === 'investigate' ? '됨' : '진입 화면으로(' + s.ph + ')'));
  if (s.ph !== 'investigate') { await H.T('entry.solo', { wait: 1200 }); for (let i = 0; i < 3 && await H.where('onboard.next'); i++) await H.T('onboard.next', { wait: 300 }); }
  await R.tobyPhoto(run);
  const tr = await truth(p); const seed0 = tr.c;
  await R.claimPhoto(run, 'hale');
  s = await reload('invest'); check(s.ph === 'investigate' && s.photos.length === 2, '수사 중 새로고침: 사진 2장 그대로 ' + JSON.stringify(s));
  const tr2 = await truth(p); check(tr2.c === seed0, '새로고침 뒤에도 같은 범인(판이 안 바뀜)');
  /* 2) 지목 입력 중 (초안) */
  await R.claimPhoto(run, 'oscar');
  await H.T('btn.accuse', { wait: 1200 }); await H.T('acc.who.' + tr2.c, { wait: 400 }); await H.T('acc.photoA', { wait: 400 });
  s = await reload('accuse'); note('지목 중 새로고침 → ' + JSON.stringify(s));
  check(s.ph === 'accuse', '지목 화면에서 새로고침: 지목 화면으로 복원(phase=' + s.ph + ')');
  const picked = await p.eval(`(function(){var b=MYS.dev.el('acc.who.${tr2.c}'); return b&&b.getAttribute('aria-pressed');})()`);
  check(picked === 'true', '지목 초안(고른 사람)이 살아 있다: ' + picked);
  /* 3) 제출 직후 공개 중 */
  const bn = (await H.names()).filter(n => /^acc\.photoB/.test(n)); await H.T('acc.photoB', { wait: 300 }).catch(() => {});
  const w = await H.where('acc.submit'); await p.touch('touchStart', w.x + w.w / 2, w.y + w.h / 2); await p.sleep(2300); await p.touch('touchEnd'); await p.sleep(1500);
  s = await reload('reveal'); note('공개 중 새로고침 → ' + JSON.stringify(s));
  check(s.errs === 0, '공개 중 새로고침: 오류 없음');
  note('공개 중 새로고침 뒤 phase=' + s.ph + (s.ph === 'entry' ? ' (진입 화면으로 — 점수·결과는 잃음)' : ''));
  /* 4) 결과 화면 */
  if (s.ph === 'entry') { note('결과에서 새로고침은 같은 진입으로'); }
  await R.errorsCheck(run);
});

reg('6.6', async (p) => {
  await p.cdp('Page.enable', {}).catch(() => {});
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(function(){var o=HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext=function(t){ if(/webgl|experimental/.test(t)) return null; return o.apply(this,arguments); }; })();` });
  const run = await start(p, 'h6', { snap: true }); const { H } = run;
  const gl = await p.eval(`(function(){var c=document.createElement('canvas'); return !!c.getContext('webgl');})()`);
  check(!gl, 'WebGL 이 꺼진 환경');
  await R.tobyPhoto(run); await H.snap('toby-nogl');
  await R.claimPhoto(run, 'hale');
  const mode = await p.eval(`(MYS.views.pano&&MYS.views.pano._&&MYS.views.pano._.mode)||(__mys.pano&&'?')`);
  note('파노 렌더러 모드: ' + mode);
  await H.audit('nogl-pano');
  const tr = await truth(p); await R.claimPhoto(run, 'oscar');
  await R.accuse(run, { who: tr.c, where: tr.hide, how: true }); await R.reveal(run); await R.errorsCheck(run);
});

reg('6.7', async (p) => {
  await p.cdp('Network.enable', {}); await p.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await p.cdp('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 120 * 1024, uploadThroughput: 120 * 1024 });
  const run = await start(p, 'h7', { snap: true }); const { H } = run;
  await H.snap('slow-stage');
  await H.T('spot.corridor_clock', { wait: 1200 }); await H.T('btn.stand', { wait: 800 });
  await H.snap('slow-pano-early');
  const loading = await p.eval(`!!document.querySelector('.mys-v-ld,.mys-v-load,[class*=load]:not(script)')`);
  const sh0 = await p.eval(`(function(){var e=MYS.dev.el('shutter'); return e&&e.getAttribute('aria-disabled');})()`);
  note('느린 회선 첫 순간: 로딩 요소=' + loading + ' 셔터 aria-disabled=' + sh0);
  await H.audit('slow-loading', { allowLow: true });
  const bk = await H.where('btn.back'); check(!!bk, '불러오는 중에도 돌아가기 단추가 있다(갇히지 않는다)');
  const t0 = Date.now(); let ok = false;
  for (let i = 0; i < 160; i++) { const t = await p.eval(`document.body.innerText.indexOf('불러오는 중')<0`); if (t) { ok = true; break; } await p.sleep(500); }
  note('토비 파노가 도착해 "불러오는 중" 문구가 사라질 때까지 ' + ((Date.now() - t0) / 1000).toFixed(1) + '초(120KB/s·300ms)');
  await H.snap('slow-pano-late');
  check(ok, '느린 회선에서도 결국 그림이 도착해 문구가 사라진다');
  await p.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await R.errorsCheck(run);
});

reg('6.8', async (p) => {
  const run = await start(p, 'h8', { snap: false }); const { H } = run;
  for (const s of (await H.names()).filter(n => /^(spot|hot)\./.test(n))) {
    let q = await st(p); if (q.view !== 'stage') await H.T(q.view === 'closeup' || q.view === 'still' ? 'btn.closeback' : 'btn.back', { wait: 1500 });
    const w = await H.where(s); const x = w.x + w.w / 2, y = w.y + w.h / 2;
    await p.tap(x, y); await p.sleep(1700); q = await st(p);
    const want = s.startsWith('spot.') ? (q.spot === s.slice(5) && q.view === 'stage') : (q.view === 'closeup' || q.view === 'still');
    check(want, s + ' 중심 탭 → ' + q.view + '/' + q.spot);
  }
  await R.errorsCheck(run);
});

/* 6.10 숨김 정지 그림(망원경·상자)을 기록하면 카드는 정확히 한 장(판이 정한 ev.scope.T/N · ev.chest.D/N)이고, 수첩에서 그 카드를 누르면 정지 그림이 다시 열린다 */
reg('6.10', async (p) => {
  const run = await start(p, 'h10', { snap: true }); const { H } = run;
  await H.T('spot.corridor_clock', { wait: 1500 }); await H.T('btn.stand', { wait: 1800 });
  await R.seeLooks(run);
  const ids = JSON.parse(await p.eval(`JSON.stringify(MYS.state.cards.map(function(c){return c.id}))`));
  note('카드 ' + ids.join(','));
  const sc = ids.filter(i => /^ev\.scope/.test(i)), ch = ids.filter(i => /^ev\.chest/.test(i));
  check(sc.length === 1 && /^ev\.scope\.[TN]$/.test(sc[0]), '망원경 카드는 한 장, 판이 정한 id (' + sc.join(',') + ')');
  check(ch.length === 1 && /^ev\.chest\.[DN]$/.test(ch[0]), '상자 카드는 한 장, 판이 정한 id (' + ch.join(',') + ')');
  check(ids.length === 4, '네 곳을 기록하면 카드는 네 장(' + ids.length + ')');
  /* 수첩 카드 누르기 → 정지 그림 */
  await H.T('btn.notebook', { wait: 800 }); await H.T('tab.photo', { wait: 500 });
  const raw = await p.eval(`JSON.stringify([].map.call(document.querySelectorAll('.mys-s-card b'),function(b){return b.textContent}))`);
  check(!/ev\./.test(raw), '수첩 카드 이름에 날것의 id 가 없다 ' + raw);
  await H.T('card.' + sc[0], { wait: 1500 });      /* 진짜 탭 */
  const ob = await p.eval(`getComputedStyle(document.documentElement).overscrollBehaviorY+'|'+getComputedStyle(document.body).overscrollBehaviorY+'|'+document.querySelector('meta[name=viewport]').content`);
  check(/^none\|none\|/.test(ob) && !/user-scalable|maximum-scale/.test(ob), '위로 끌어 새로고침 방지 · 확대 허용 ' + ob);
  const s2 = await st(p);
  check(s2.view === 'still', '카드를 누르면 정지 그림이 열린다(view=' + s2.view + ')');
  await R.errorsCheck(run);
});

/* 6.11 1인칭 확대 알약(1× | 1.8×): 단추 이름이 실제로 등록돼 있어야 하고(없으면 즉시 실패), 눌러서 확대 → 스크린샷 → 1× 로 되돌림 */
reg('6.11', async (p) => {
  const run = await start(p, 'h11', { snap: true }); const { H } = run;
  await H.T('spot.corridor_clock', { wait: 1500 }); await H.T('btn.stand', { wait: 1800 });
  const names = await H.names();
  check(names.includes('btn.pz1') && names.includes('btn.pz2'), '확대 알약 단추 두 개가 등록돼 보인다(' + names.filter(n => /pz|zoom/.test(n)).join(',') + ')');
  const zst = async () => JSON.parse(await p.eval(`JSON.stringify({z:MYS.views.pano.zoom(),max:MYS.views.pano.zoomMax()})`));
  const z0 = await zst(); check(Math.abs(z0.z - 1) < 0.02, '처음은 1× (' + z0.z.toFixed(2) + ')');
  await H.T('btn.pz2', { wait: 800 });
  const z1 = await zst(); check(Math.abs(z1.z - Math.min(1.8, z1.max)) < 0.03, '1.8× 단추 → ' + z1.z.toFixed(2) + ' (한계 ' + z1.max.toFixed(2) + ')');
  const f = await H.snap('pano-zoom-1.8x'); check(!!f && require_exists(f), '1.8× 스크린샷이 실제로 찍혔다 ' + f);
  await H.T('btn.pz1', { wait: 800 });
  const z2 = await zst(); check(Math.abs(z2.z - 1) < 0.03, '1× 단추로 되돌림 (' + z2.z.toFixed(2) + ')');
  await R.errorsCheck(run);
});

/* 6.12 표식 이름표: 모든 표식의 이름표를 한꺼번에 켜고(개발 전용 labelsAll) 320·360 × ko·en 에서 판 안 · 토스트 구역 밖 · 서로·토큰·자기 점을 안 가리는지 */
reg('6.12', async (p) => {
  for (const [w, h] of [[320, 568], [360, 780]]) for (const lang of ['ko', 'en']) {
    const run = await start(p, 'h12' + lang + w, { w, h, lang, snap: false }); const { H } = run;
    await H.T('spot.corridor_clock', { wait: 1500 });      /* 토큰이 판 위에 서 있게 */
    await p.eval(`MYS.views._.labelsAll(true)`); await p.sleep(400);
    const r = JSON.parse(await p.eval(`JSON.stringify((function(){
      var sc=document.querySelector('.mys-v-stagescene').getBoundingClientRect(), bd=document.querySelector('.mys-v-board[data-board=stage]').getBoundingClientRect();
      var L=[].slice.call(document.querySelectorAll('.mys-v-board[data-board=stage] .mys-v-lbl')).filter(function(l){return !l.hidden;}).map(function(l){var q=l.getBoundingClientRect(),d=l.parentNode.querySelector('.dot').getBoundingClientRect();return {n:l.textContent,x:q.left,y:q.top,w:q.width,h:q.height,dot:{x:d.left,y:d.top,w:d.width,h:d.height}};});
      var tk=document.querySelector('.mys-v-board[data-board=stage] .mys-v-token').getBoundingClientRect();
      var dd=MYS.views._.lblDbg(); var dbg=dd&&{res:dd.res,items:dd.items.map(function(i){return [i.id,i.m.x,i.m.y,i.sz.w,i.sz.h];})};
      return {sc:{x:sc.left,y:sc.top,w:sc.width},bd:{x:bd.left,y:bd.top,w:bd.width,h:bd.height},L:L,tok:{x:tk.left,y:tk.top,w:tk.width,h:tk.height},dbg:dbg};})())`));
    const ov = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
    const tag = lang + ' ' + w + 'px';
    check(r.L.length >= 8, tag + ' 이름표 ' + r.L.length + '개 켜짐');
    const zone = { x: r.sc.x - 50, y: r.sc.y - 50, w: r.sc.w + 100, h: 50 + 76 };
    const bad = [];
    r.L.forEach((a, i) => {
      if (a.x < r.bd.x - 0.5 || a.y < r.bd.y - 0.5 || a.x + a.w > r.bd.x + r.bd.w + 0.5 || a.y + a.h > r.bd.y + r.bd.h + 0.5) bad.push(a.n + ' 판 밖');
      if (ov(a, zone)) bad.push(a.n + ' 토스트 구역');
      if (ov(a, r.tok)) bad.push(a.n + ' 토큰');
      if (ov(a, a.dot)) bad.push(a.n + ' 자기 점');
      r.L.forEach((b, j) => { if (j > i && ov(a, b)) bad.push(a.n + ' × ' + b.n); });
    });
    if (bad.length) console.log('  DIAG ' + tag + ' board=' + JSON.stringify(r.bd) + ' L=' + JSON.stringify(r.L.map(l => [l.n, Math.round(l.x), Math.round(l.y), Math.round(l.w), Math.round(l.h)])) + ' dbg=' + JSON.stringify(r.dbg));
    check(!bad.length, tag + ' 이름표 배치 문제 없음 ' + bad.join(' | '));
    await H.snap('labels-all'); await H.audit('labels-' + tag, { needTarget: false });
    await p.eval(`MYS.views._.labelsAll(false)`);
    await R.errorsCheck(run);
  }
});

/* 6.13 스테이지 그림이 장면 배경으로 이어진다(가장자리 색 그라데이션) · 비가 장면 전체를 덮는다 · 판이 좌우로 꽉 찬다 */
reg('6.13', async (p) => {
  const run = await start(p, 'h13', { w: 360, h: 780, snap: true }); const { H } = run;
  const r = JSON.parse(await p.eval(`JSON.stringify((function(){
    var sc=document.querySelector('.mys-v-stagescene'), q=sc.getBoundingClientRect(), b=document.querySelector('.mys-v-board[data-board=stage]').getBoundingClientRect();
    var rain=document.querySelector('.mys-v-srain'), rr=rain&&rain.getBoundingClientRect(), ok=0;
    if(rain){ var d=rain.getContext('2d').getImageData(0,0,rain.width,rain.height).data; for(var i=3;i<d.length;i+=4) if(d[i]>0){ok++;} }
    return {bg:sc.style.background, sc:{x:q.left,y:q.top,w:q.width,h:q.height}, bd:{x:b.left,y:b.top,w:b.width,h:b.height}, rain:rain?{w:rr.width,h:rr.height,cw:rain.width,ch:rain.height,px:ok,run:(MYS.views.ambient.stageState()||{}).running}:null, edge:MYS.dev.edge||null};})())`));
  note('장면 ' + JSON.stringify(r.sc) + ' 판 ' + JSON.stringify(r.bd) + ' 배경 ' + r.bg);
  check(/linear-gradient/.test(r.bg), '장면 배경이 가장자리 색 그라데이션이다');
  check(r.bd.h < r.sc.h - 20, '360x780 에서 판 위·아래에 빈 띠가 있다(' + Math.round(r.sc.h - r.bd.h) + 'px)');
  check(Math.abs(r.bd.w - r.sc.w) <= 1, '판이 좌우로 꽉 찬다(' + r.bd.w + '/' + r.sc.w + ')');
  check(!!r.rain && Math.abs(r.rain.w - r.sc.w) < 1.5 && Math.abs(r.rain.h - r.sc.h) < 1.5, '비 캔버스가 장면 전체를 덮는다 ' + JSON.stringify(r.rain));
  await p.sleep(600);
  const px = await p.eval(`(function(){var c=document.querySelector('.mys-v-srain'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=0;for(var i=3;i<d.length;i+=4)if(d[i]>0)n++;return n;})()`);
  check(px > 20, '비가 실제로 그려진다(픽셀 ' + px + ')');
  /* 띠(판 위쪽 빈 곳) 한가운데의 화면 색과 판 맨 위 줄의 색이 가깝다 — 이음매가 안 보인다 */
  await H.snap('stage-blend');
  const col = JSON.parse(await p.eval(`JSON.stringify(MYS.dev.edge)`));
  check(col && Object.keys(col).length >= 1, '가장자리 색을 읽었다 ' + JSON.stringify(col));
  /* 1인칭에 들어갔다 나와도 배경이 남는다 */
  await H.T('spot.corridor_clock', { wait: 1500 }); await H.T('btn.stand', { wait: 1800 }); await H.T('btn.back', { wait: 1500 });
  const bg2 = await p.eval(`document.querySelector('.mys-v-stagescene').style.background`);
  check(/linear-gradient/.test(bg2), '1인칭을 다녀와도 그라데이션 배경 유지');
  await R.errorsCheck(run);
});


/* ───── 6.14~6.16 스테이지 표식 누르기(최종 그림 — 표식 점 사이가 15~25px) ─────
   6.14 가장 가까운 두 표식의 한가운데를 320·360·390 에서 누르면 고르기 창이 뜨고 두 선택이 모두 제 몫을 한다 · 막이는 좁은 판에 없다 · dais_mark 는 따로 안 눌린다 · Esc·바깥 누름·키보드
   6.15 320 판에서 모든 자리·단서 표식을 점 한가운데로 눌러 맞는 것이 열린다
   6.16 넓은 판(1280x1000 — 800 높이에서는 판이 474 라 좁은 판이다)에서는 막이가 보이고, 자리·단서 24px 안에서는 막이가 지며 막이만 있는 곳에서는 설명이 뜬다 */
const MARKS = `JSON.stringify([].map.call(document.querySelectorAll('.mys-v-board[data-board=stage] .mys-v-spot,.mys-v-board[data-board=stage] .mys-v-hot'),function(b){var r=b.getBoundingClientRect();return r.width?{n:b.getAttribute('aria-label'),k:b.dataset.spot?'spot:'+b.dataset.spot:'hot:'+b.dataset.hot,x:r.left+r.width/2,y:r.top+r.height/2}:null}).filter(Boolean))`;
const marks = async (p) => JSON.parse(await p.eval(MARKS));
const openedOf = (p) => p.eval(`JSON.stringify({view:MYS.state.at.view,spot:MYS.state.at.spot,pick:!!document.querySelector('.mys-v-pick'),hot:MYS.views._.st.hotMap})`).then(JSON.parse);
const backToStage = async (p, H) => { for (let i = 0; i < 3; i++) { const v = (await openedOf(p)).view; if (v === 'stage') return; const b = (await H.where('btn.closeback')) || (await H.where('btn.back')); if (b) await p.tap(b.x + b.w / 2, b.y + b.h / 2); await p.sleep(900); } };
/* 어떤 표식을 눌렀을 때 맞게 열렸는가 */
async function opened(p, mk) {
  await p.sleep(1700);
  const o = await openedOf(p);
  if (mk.k.startsWith('spot:')) return o.spot === mk.k.slice(5) && !o.pick;
  const h = o.hot[mk.k.slice(4)]; return !!h && o.spot === h.spot && (o.view === 'closeup' || o.view === 'still') && !o.pick;
}

reg('6.14', async (p) => {
  for (const [w, h] of [[320, 568], [360, 780], [390, 844]]) {
    const run = await start(p, 'h14_' + w, { w, h, snap: false }); const { H } = run;
    const ms = await marks(p);
    let best = null;
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) { const d = Math.hypot(ms[i].x - ms[j].x, ms[i].y - ms[j].y); if (!best || d < best.d) best = { a: ms[i], b: ms[j], d }; }
    note(w + 'px 가장 가까운 두 표식 ' + best.a.k + ' | ' + best.b.k + ' = ' + best.d.toFixed(1) + 'px');
    const blk = await p.eval(`(function(){var n=0,v=0;[].forEach.call(document.querySelectorAll('.mys-v-blk'),function(b){n++;if(b.getBoundingClientRect().width)v++;});return JSON.stringify({n:n,v:v,dm:document.querySelectorAll('[data-mk="dais_mark"]').length});})()`).then(JSON.parse);
    check(blk.v === 0 && blk.n >= 1, w + 'px: 막이 표식은 좁은 판(<480)에서 그려지지 않는다(만든 ' + blk.n + ' · 보임 ' + blk.v + ')');
    check(blk.dm === 0, w + 'px: dais_mark 는 따로 누르는 단추가 아니다');
    const mx = (best.a.x + best.b.x) / 2, my = (best.a.y + best.b.y) / 2;
    for (const which of [0, 1]) {
      await p.tap(mx, my); await p.sleep(500);
      let pk = JSON.parse(await p.eval(`JSON.stringify([].map.call(document.querySelectorAll('.mys-v-pick button'),function(b){var r=b.getBoundingClientRect();return {n:b.textContent,x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height};}))`));
      check(pk.length >= 2 && pk.length <= 3, w + 'px: 가운데를 누르면 고르기 창(' + pk.length + '개)');
      if (which === 0) { await H.snap('pick-' + w); check(pk.every(b => Math.abs(b.h - 44) < 1.5), w + 'px: 알약 높이 44px'); }
      const a = pk.find(b => b.n === best.a.n), b = pk.find(b => b.n === best.b.n);
      check(!!a && !!b, w + 'px: 두 표식의 이름이 알약에 있다(' + pk.map(x => x.n).join(' / ') + ')');
      const inBoard = await p.eval(`(function(){var q=document.querySelector('.mys-v-pick'),bd=document.querySelector('.mys-v-board[data-board=stage]');if(!q)return 0;var r=q.getBoundingClientRect(),b=bd.getBoundingClientRect();return r.left>=b.left-0.5&&r.right<=b.right+0.5&&r.top>=b.top-0.5&&r.bottom<=b.bottom+0.5?1:0;})()`);
      check(inBoard === 1, w + 'px: 고르기 창이 판 안에 있다');
      if (!a || !b) break;
      const pick = which ? b : a, mk = which ? best.b : best.a;
      await p.tap(pick.x, pick.y);
      check(await opened(p, mk), w + 'px: 알약 [' + pick.n + '] 을 누르면 그 표식이 열린다');
      const gone = await p.eval(`document.querySelector('.mys-v-pick')?0:1`);
      check(gone === 1, w + 'px: 고른 뒤 창이 닫힌다');
      await backToStage(p, H);
    }
    if (w === 360) {
      /* 닫기: Esc · 바깥 누름 · 키보드로 알약 사이 이동 */
      await p.tap(mx, my); await p.sleep(400);
      let on = await p.eval(`document.querySelector('.mys-v-pick')?1:0`); check(on === 1, 'Esc 시험: 창이 뜬다');
      const f0 = await p.eval(`document.activeElement&&document.activeElement.classList.contains('mys-v-pickb')?document.activeElement.textContent:''`);
      check(!!f0, '키보드: 열리면 첫 알약에 초점(' + f0 + ')');
      await p.key('Tab'); await p.sleep(100);
      const f1 = await p.eval(`document.activeElement&&document.activeElement.classList.contains('mys-v-pickb')?document.activeElement.textContent:''`);
      check(!!f1 && f1 !== f0, '키보드: Tab 으로 다음 알약(' + f1 + ')');
      await p.key('Escape'); await p.sleep(200);
      on = await p.eval(`document.querySelector('.mys-v-pick')?1:0`); check(on === 0, 'Esc 로 닫힌다');
      const ph = await p.eval(`MYS.state.phase`); check(ph === 'investigate', 'Esc 가 판을 닫지 않는다(' + ph + ')');
      await p.tap(mx, my); await p.sleep(400);
      const bd = await p.eval(`(function(){var r=document.querySelector('.mys-v-board[data-board=stage]').getBoundingClientRect();return JSON.stringify({x:r.left+14,y:r.top+14});})()`).then(JSON.parse);
      await p.tap(bd.x, bd.y); await p.sleep(300);
      on = await p.eval(`document.querySelector('.mys-v-pick')?1:0`); check(on === 0, '바깥(빈 판) 누름으로 닫힌다');
    }
    await R.errorsCheck(run);
  }
});

reg('6.15', async (p) => {
  const run = await start(p, 'h15', { w: 320, h: 568, snap: false }); const { H } = run;
  const ms = await marks(p); check(ms.length >= 12, '자리·단서 표식 ' + ms.length + '개(>=12)');
  let ok = 0;
  for (const mk of ms) {
    await backToStage(p, H);
    const cur = (await marks(p)).find(m => m.k === mk.k); if (!cur) { check(false, mk.k + ' 표식이 사라졌다'); continue; }
    await p.tap(cur.x, cur.y);
    const good = await opened(p, mk); if (good) ok++;
    check(good, '점 한가운데 누름 → ' + mk.k + ' (' + mk.n + ') 이 열린다');
  }
  check(ok === ms.length, '전 표식 ' + ok + '/' + ms.length);
  await R.errorsCheck(run);
});

reg('6.16', async (p) => {
  const run = await start(p, 'h16', { w: 1280, h: 1000, snap: true }); const { H } = run;
  const bw = await p.eval(`document.querySelector('.mys-v-board[data-board=stage]').getBoundingClientRect().width`);
  note('넓은 화면 판 폭 ' + bw);
  const blks = JSON.parse(await p.eval(`JSON.stringify([].map.call(document.querySelectorAll('.mys-v-blk'),function(b){var r=b.getBoundingClientRect();return r.width?{k:b.dataset.mk,x:r.left+r.width/2,y:r.top+r.height/2}:null;}).filter(Boolean))`));
  if (bw < 480) { check(blks.length === 0, '판이 480 미만이면 막이 없다'); await R.errorsCheck(run); return; }
  check(blks.length >= 4, '넓은 판에서는 막이 표식이 보인다(' + blks.length + ')');
  const ms = await marks(p);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lone = blks.find(b => ms.every(m => dist(b, m) > 30)), crowded = blks.find(b => ms.some(m => dist(b, m) <= 23.5));
  if (lone) { await p.tap(lone.x, lone.y); await p.sleep(400); const c = await p.eval(`document.querySelector('.mys-v-cap')?1:0`); check(c === 1, '막이만 있는 곳(' + lone.k + ')을 누르면 설명이 뜬다'); }
  else note('근처에 자리·단서가 없는 막이가 없음');
  if (crowded) {
    const near = ms.filter(m => dist(crowded, m) <= 23.5).sort((a, b) => dist(crowded, a) - dist(crowded, b));
    await p.tap(crowded.x, crowded.y); await p.sleep(500);
    const o = await openedOf(p); const c = await p.eval(`document.querySelector('.mys-v-cap')?1:0`);
    check(c === 0, '자리·단서가 24px 안에 있는 막이(' + crowded.k + ')는 누름을 못 이긴다(설명이 뜨지 않음)');
    check(o.pick || o.spot != null || o.view !== 'stage', '그 누름은 가까운 자리·단서(' + near.map(n => n.k).join(',') + ')로 갔다 ' + JSON.stringify({ pick: o.pick, spot: o.spot, view: o.view }));
  } else {
    /* 막이 가까이에 자리·단서가 없으면 판정 함수로 직접: 막이 중심 쪽 점이라도 24px 안에 자리·단서가 있으면 막이는 못 이긴다 */
    let best = null; blks.forEach(b => ms.forEach(m => { const d = dist(b, m); if (!best || d < best.d) best = { b, m, d }; }));
    const k = best.d > 21 ? (best.d - 21) / best.d : 0;       // 막이 → 자리·단서 쪽으로 가서 자리·단서와 21px 떨어진 점
    const P = { x: best.b.x + (best.m.x - best.b.x) * k, y: best.b.y + (best.m.y - best.b.y) * k };
    const r = JSON.parse(await p.eval(`(function(){var bd=document.querySelector('.mys-v-board[data-board=stage]'),r=MYS.views._.tapResolve(bd,${P.x},${P.y});return JSON.stringify({kind:r.kind,el:r.el?r.el.className:'',set:(r.set||[]).map(function(t){return t.el.className;})});})()`));
    note('막이 ' + best.b.k + ' ↔ ' + best.m.k + ' ' + best.d.toFixed(1) + 'px, 점 ' + JSON.stringify(r));
    check(r.kind !== 'none' && !/mys-v-blk/.test(r.el + r.set.join('')), '자리·단서가 24px 안에 있으면 막이는 판정에서 진다');
  }
  await R.errorsCheck(run);
});


/* 6.17 클로즈업·정지 화면(320x568 ko·en): [기록하기] 단추가 화면 안(좌우 12px 여백)에 온전히 있다 · 내용이 위로 몰리지 않는다
   6.18 사진 썸네일 크기 = min(320, 160×DPR 올림): DPR 1 → 160, 2·3 → 320. 장당 용량 · 사진 장수·용량 상한 · 결과 '왜 그럴까요?' 블록에서 쓰인다 */
for (const lang of ['ko', 'en']) {
  reg(lang === 'ko' ? '6.17' : '6.17en', async (p) => {
    for (const [w, h] of [[320, 568], [360, 780]]) {
      const run = await start(p, 'h17' + lang + w, { w, h, lang, snap: false }); const { H } = run;
      for (const hot of ['hot.shards', 'hot.scope']) {
        await H.T(hot, { wait: 1600 });
        const r = JSON.parse(await p.eval(`JSON.stringify((function(){var W=innerWidth,q=function(n){var e=MYS.dev.el(n);if(!e)return null;var r=e.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom,w:r.width};};
          var img=document.querySelector('.mys-v-cimg').getBoundingClientRect(),row=document.querySelector('.mys-v-crow').getBoundingClientRect(),sc=document.querySelector('.mys-v-cscene').getBoundingClientRect();
          var rec=q('btn.record'),back=q('btn.closeback'),sp=document.querySelector('.mys-v-crow .mys-v-zbtn.lamp span'),rg=document.createRange();rg.selectNodeContents(sp);var tr=rg.getBoundingClientRect();
          return {W:W,rec:rec,back:back,txt:{l:tr.left,r:tr.right},spanClip:sp.scrollWidth>sp.clientWidth+1,img:{t:img.top,b:img.bottom},row:{l:row.left,r:row.right},sc:{t:sc.top,b:sc.bottom}};})())`));
        await H.snap('closeup-' + hot + '-' + w);
        check(r.rec && r.rec.l >= 12 - 0.5 && r.rec.r <= r.W - 12 + 0.5, `${lang} ${w}px ${hot}: [기록] 단추가 좌우 12px 여백 안에 있다 (${Math.round(r.rec && r.rec.l)}..${Math.round(r.rec && r.rec.r)} / ${r.W})`);
        check(r.back && r.back.l >= 12 - 0.5, `${lang} ${w}px ${hot}: 돌아가기 단추도 안쪽`);
        check(r.txt.r <= r.rec.r - 8 && r.txt.l >= r.rec.l + 8 && !r.spanClip, `${lang} ${w}px ${hot}: 글자가 알약 안(오른쪽 여백 ${Math.round(r.rec.r - r.txt.r)}px)`);
        const room = r.sc.b - r.sc.t, used = r.row.l >= 0 ? 0 : 0;
        note(`${lang} ${w}px ${hot}: 장면 높이 ${Math.round(room)} · 그림 ${Math.round(r.img.t - r.sc.t)}..${Math.round(r.img.b - r.sc.t)}`);
        const topGap = r.img.t - r.sc.t;
        check(topGap > 8 || room < 540, `${lang} ${w}px ${hot}: 키 큰 화면에서 내용이 맨 위에 붙어 있지 않다(윗 여백 ${Math.round(topGap)})`);
        await H.T('btn.record', { wait: 500 }); await H.T('btn.closeback', { wait: 1200 });
      }
      await R.errorsCheck(run);
    }
  });
}

reg('6.18', async (p) => {
  for (const dpr of [1, 2, 3]) {
    const run = await start(p, 'h18_' + dpr, { w: 360, h: 780, dpr, snap: false }); const { H } = run;
    const got = await p.eval(`window.devicePixelRatio`); note('DPR ' + got);
    await R.tobyPhoto(run);
    const want = Math.min(320, Math.ceil(160 * dpr));
    const info = JSON.parse(await p.eval(`(async function(){var ph=MYS.state.photos.filter(function(x){return x.thumb;});var out=[];for(var i=0;i<ph.length;i++){var im=new Image();im.src=ph[i].thumb;await im.decode().catch(function(){});out.push({id:ph[i].id,w:im.naturalWidth,h:im.naturalHeight,kb:Math.round(ph[i].thumb.length/1024)});}return JSON.stringify(out);})()`));
    check(info.length >= 1 && info.every(x => x.w === want && x.h === want), `DPR ${dpr}: 썸네일 ${want}px (${JSON.stringify(info)})`);
    check(info.every(x => x.kb <= 60), `DPR ${dpr}: 장당 60KB 이하(${info.map(x => x.kb).join(',')}KB)`);
    if (dpr === 2) {
      const tr = await truth(p);
      for (const who of ['hale', 'oscar']) await R.claimPhoto(run, who);
      const tot = await p.eval(`MYS.state.photos.reduce(function(a,x){return a+(x.thumb||'').length;},0)/1024|0`); const st = await H.st(); check(st.photos.length <= 5 && tot <= 150, '사진 ≤ 5장(토비 1 + 말 자리 4 상한)·썸네일 합계 150KB 이하(' + st.photos.length + '장 ' + tot + 'KB)');
      await R.accuse(run, { who: tr.c, where: tr.hide, how: true });
      await R.reveal(run);
      const w = JSON.parse(await p.eval(`(async function(){var els=[].slice.call(document.querySelectorAll('.mys-s-why .mys-s-thumb'));var out=[];for(var i=0;i<els.length;i++){var m=/url\\("?(.+?)"?\\)/.exec(els[i].style.backgroundImage||'');if(!m){out.push({n:0});continue;}var im=new Image();im.src=m[1];await im.decode().catch(function(){});var r=els[i].getBoundingClientRect();out.push({n:im.naturalWidth,css:Math.round(r.width)});}return JSON.stringify(out);})()`));
      note('결과 왜-블록 썸네일 ' + JSON.stringify(w));
      check(w.length >= 1 && w.some(x => x.n === 320), '결과 "왜 그럴까요?" 블록이 320px 썸네일을 쓴다');
      await p.eval(`var b=document.querySelector('.mys-s-resb'); if(b) b.scrollTop=9999`); await p.sleep(300);
      await H.snap('result-why-dpr2');
    }
    await R.errorsCheck(run);
  }
});


/* 6.19 자리 비움에서 돌아오면 '조용한 시간'도 비운 만큼 밀린다(램프가 돌아오자마자 켜지지 않는다) — 등록한 자리 비움 항목(MYS.dev.away)을 그대로 부른다 */
reg('6.19', async (p) => {
  const run = await start(p, 'h19', { w: 360, h: 780, snap: false });
  await p.eval(`__mys.skip(150000)`);                                    // 시작 150초 뒤에 진행(사진·카드)이 있었다고 치고
  await p.eval(`MYS.state.set('hints.lastProgressAt', MYS.clock.now())`);
  const L = await p.eval(`MYS.state.hints.lastProgressAt`);
  const t0a = await p.eval(`MYS.state.t0`);
  await p.eval(`window.__q=MYS.dev.away; window.__q.pause();`);
  await p.eval(`__mys.skip(100000)`);                                     // 100초 자리를 비운다
  await p.eval(`window.__q.resume(); MYS.shell.hints.refresh();`);
  const r = JSON.parse(await p.eval(`JSON.stringify({L:MYS.state.hints.lastProgressAt,t0:MYS.state.t0,lamp:MYS.shell.hints.lamp()})`));
  note('lastProgressAt ' + L + ' → ' + r.L + ' · t0 ' + t0a + ' → ' + r.t0);
  check(Math.abs((r.L - L) - 100000) < 800, '돌아오면 lastProgressAt 도 비운 시간(≈100초)만큼 밀린다(' + (r.L - L) + 'ms)');
  check(Math.abs((r.t0 - t0a) - 100000) < 800, 't0 도 같은 만큼 밀린다');
  check(r.lamp === false, '돌아온 직후 램프가 켜지지 않는다');
  await R.errorsCheck(run);
});


/* 6.20 지목 제출 단추: 범인을 고르기 전에는 점선(준비 안 됨), 고르면 호박색 테두리(준비됨). 톡 짧게 누르면 제출되지 않고 한 줄 안내 */
reg('6.20', async (p) => {
  const run = await start(p, 'h20', { w: 360, h: 780, snap: false }); const { H } = run;
  await R.tobyPhoto(run);
  const tr = await truth(p);
  for (const who of ['hale', 'oscar']) await R.claimPhoto(run, who);
  await H.T('btn.accuse', { wait: 1200 });
  const look = () => p.eval(`(function(){var b=document.querySelector('.mys-s-sub'),c=getComputedStyle(b);return JSON.stringify({ready:b.classList.contains('ready'),bs:c.borderTopStyle,bc:c.borderTopColor});})()`).then(JSON.parse);
  await p.eval(`document.querySelector('.mys-s-accb').scrollTop=9999`); await p.sleep(250);
  let st = await look(); check(!st.ready && st.bs === 'dashed', '범인을 고르기 전: 점선 테두리(' + st.bs + ')');
  await H.T('acc.who.' + tr.c, { wait: 400 });
  await p.eval(`document.querySelector('.mys-s-accb').scrollTop=9999`); await p.sleep(250);
  st = await look(); check(st.ready && st.bs === 'solid', '고른 뒤: 실선 호박색 테두리(' + st.bs + ' ' + st.bc + ')');
  await H.snap('accuse-ready');
  const w = await H.where('acc.submit'), cx = w.x + w.w / 2, cy = w.y + w.h / 2;
  await p.touch('touchStart', cx, cy); await p.sleep(90); await p.touch('touchEnd'); await p.sleep(350);
  const msg = await p.eval(`(function(){var t=document.querySelector('.mys-s-toast');return t&&t.classList.contains('on')?t.textContent:'';})()`);
  check(/길게|holding/i.test(msg), '짧게 누르면 안내 한 줄(' + msg + ')');
  const subs = await p.eval(`MYS.bus.count('accuse:submit')`); check(subs === 0, '짧게 누른 것은 제출이 아니다(' + subs + ')');
  await R.errorsCheck(run);
});

export default async function (p) {
  const ONLY = process.env.ONLY;
  if (!ONLY) { console.log('ONLY=<' + Object.keys(CASES).join('|') + '>'); process.exitCode = 2; return; }
  for (const id of ONLY.split(',')) {
    if (!CASES[id]) { fails.push('없는 번호 ' + id); console.log('없는 번호 ' + id); continue; }
    console.log('=== case ' + id + ' ===');
    try { await CASES[id](p); } catch (e) { fails.push('case ' + id + ' 예외: ' + (e && e.message)); console.log('  EXC ' + (e && e.stack || e)); }
    finish(id);
  }
  if (fails.length) throw new Error('실패 ' + fails.length + '건');
}
