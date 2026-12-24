/* 「한 획 도둑」 같이 하기를 진짜 페이지 세 장으로 본다(로컬 중계만. 운영 백엔드에는 절대 붙지 않는다). 먼저 python scripts/mystery/build.py.
     node scripts/mystery/tests/ring_room_live.mjs          (HUB=1 = '한 획 도둑' 화면의 '모두가 도둑' 카드로 방을 연다)
   방·대기실 단추는 진짜 터치. 훔치기·잡기 화면(82/83)은 진짜로 띄우되, 한 획 긋기 자체는 흉내 내지 않고 화면이 받은 onDone 을 부른다(긋기는 화면 시험의 몫).
   사진: C:/code/python/luckyplz_art/mystery_s1/shots/ring_*.png */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.MYS_OUT = process.env.MYS_OUT || 'C:/code/python/luckyplz_art/mystery_s1/shots/';
const D = await import('./group_lib.mjs');
const { sleep, J } = D;
const LOCK = path.join(os.tmpdir(), 'szf_shot_' + (process.env.SLOT || 'a') + '.lock');
for (let i = 0; ; i++) {
  try { fs.mkdirSync(LOCK); fs.writeFileSync(path.join(LOCK, 'pid'), String(process.pid)); break; } catch (e) {
    let alive = true; try { process.kill(+fs.readFileSync(path.join(LOCK, 'pid'), 'utf8'), 0); } catch (x) { alive = x.code === 'EPERM'; if (x.code === 'ENOENT') alive = true; }
    if (!alive) { fs.rmSync(LOCK, { recursive: true, force: true }); continue; }
    if (i > 400) { console.error('잠금을 못 얻었다'); process.exit(3); } await sleep(500);
  }
}
const L = await D.mpLoad(), { ok } = L, PORT = +(process.env.PORT || 8748);
const relay = await L.startRelay({ port: PORT }), E = new L.Edge(relay.base); await E.start();
const pages = [], T0 = Date.now(), say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1) + 's', ...a);
const dev = async (label, o) => { const P = await D.newDevice(L, E, label, o); pages.push(P); return P; };
const snap = (P, n) => D.snap(P, 'ring_' + n);
const url = (code, key, lang) => '/games/mystery/index.html?dev=1&lang=' + lang + '&r=' + code + key;
const G = P => P.ev('JSON.stringify((MYS.s1.group.room().state()||{}).game||null)').then(JSON.parse);
/* 화면이 받은 설정을 적어 둔다(화면은 그대로 뜬다) */
const spy = P => P.ev(`(function(){var r=MYS.s1.ring;if(r.__spy)return 1;r.__spy=1;['steal','solve'].forEach(function(k){var f=r[k];r[k]=function(h,o){window.__ro={kind:k,opts:o,n:(window.__ro?window.__ro.n:0)+1};return f.apply(this,arguments)}});return 1})()`);
const opened = (P, kind, ms = 20000) => P.wait(`!!window.__ro&&window.__ro.kind==='${kind}'&&!!document.querySelector('html.ring-play')`, ms);
const steal = P => P.ev(`(function(){var G=MYS.ringRules,b=window.__ro.opts.b;for(var c=0;c<b.g.length;c++){var l=G.loops(b,b.g[c].at,b.L,60);for(var i=0;i<l.length;i++){var th=G.theft(b,l[i]);if(th){var z=G.seal(th,th.opts[0].v);window.__ro.opts.onDone({b:z.b,say:z.say,th:0,im:0});return 1}}}return 0})()`);
const solve = (P, won, ms, miss) => P.ev(`(window.__ro.opts.onDone({ok:${won},ms:${ms},miss:${miss}}),1)`);
const press = (P, k) => D.tapSel(P, '.s1-rb [data-k=' + k + ']', 300);
let H, A, B;
try {
  H = await dev('H', { nick: '하나', w: 390, h: 844, lang: 'ko' });
  /* HUB=1: 이야기 첫 화면이 아니라 '한 획 도둑' 화면의 '모두가 도둑' 카드로 방을 연다 → 놀이가 이미 골라져 있어야 한다 */
  const HUB = process.env.HUB === '1';
  if (HUB) { await H.nav('/games/mystery/index.html?dev=1&lang=ko&ring=home'); await H.wait(`window.__mys&&MYS.ready&&!!document.querySelector('.rg-home [data-k=room]')`, 20000); await sleep(500); await D.tapSel(H, '.rg-home [data-k=room]', 900); }
  else { await H.nav('/games/mystery/index.html?dev=1&lang=ko'); await H.wait('window.__mys&&MYS.ready&&__mys.where("entry.group")', 20000); await D.tapName(H, 'entry.group', 900); }
  await H.wait(`!!document.querySelector('.lpr-sheet .lpr-btn.go')`, 10000);
  if (HUB) { ok('R0a', await H.ev(`!!document.querySelector('.rg-home')&&/모두가 도둑/.test(document.querySelector('.lpr-create-sheet .lpr-sh-t').textContent)`), '제목 화면으로 튀지 않고 그 자리에서 방 만들기 창이 뜬다'); await snap(H, 'hub_create'); }
  else await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 900);
  await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 1500);
  await H.wait(`MYS.s1.group.on()&&MYS.s1.group.room().isHost&&!!document.querySelector('.lpr-lobby')`, 20000);
  const inv = await H.ev('MYS.s1.group.room().inviteUrl()'), m = /\/r\/([0-9A-Z]{6})\?g=mystery(#.*)$/.exec(inv);
  await H.ev(`(function(){var x=document.querySelector('.lpr-sheet .lpr-x');if(x)x.click();return 1})()`); await sleep(400);
  [A, B] = await Promise.all([dev('A', { nick: 'Aria', w: 320, h: 568, lang: 'en' }), dev('B', { nick: '보노', w: 360, h: 780, lang: 'ko' })]);
  await Promise.all([A.nav(url(m[1], m[2], 'en')), B.nav(url(m[1], m[2], 'ko'))]); await Promise.all([A, B].map(P => P.wait('MYS.s1.group.on()', 30000)));
  await H.wait(`MYS.s1.group.room().roster().length===3`, 15000); say('셋이 모임');
  const all = () => [H, A, B];
  if (HUB) { const g0 = await G(H); ok('R0', g0 && g0.kind === 'ring', '한 획 도둑 화면에서 연 방은 놀이가 이미 골라져 있다', J(g0 && g0.kind)); await snap(H, 'hub_lobby'); } else await D.tapSel(H, '.s1-lob [data-k=kring]', 1200);
  const sw = await Promise.all(all().map(P => P.ev(`!!document.querySelector('.s1-lob [data-k=kring].on')`))); ok('R1', sw.every(Boolean), '놀이 고르기가 세 화면에 보인다', J(sw));
  await Promise.all([snap(H, 'lobby_h'), snap(A, 'lobby_a')]); await Promise.all(all().map(spy));
  await D.tapSel(H, '.lpr-lobby .lpr-ft .lpr-btn.go', 200); await Promise.all(all().map(P => P.wait(`!!document.querySelector('.s1-gcd')`, 9000))); await snap(A, 'count_a');
  await Promise.all(all().map(P => opened(P, 'steal'))); await sleep(900); ok('R2', true, '세 화면에 훔치기'); await Promise.all(all().map((P, i) => snap(P, 'steal_' + 'hab'[i])));
  await steal(B); await sleep(1200); await snap(B, 'wait_steal_b'); await steal(A); await steal(H);
  await Promise.all(all().map(P => opened(P, 'solve'))); await sleep(900); await Promise.all(all().map((P, i) => snap(P, 'solve1_' + 'hab'[i])));
  let g = await G(A); ok('R3', g.ph === 'solve' && Object.values(g.as).every(a => a.length === 3), '남의 것 둘 + 집 사건 하나', J(g.as));
  await solve(B, true, 20000, 0); await sleep(1500);
  await B.p.cdp('Page.reload', {}); await B.wait('window.MYS&&MYS.s1&&MYS.s1.group&&MYS.s1.group.on()&&!!document.querySelector("html.ring-play")', 30000); await sleep(800); await snap(B, 'reload_b');
  g = await G(B); ok('R4', g.ph === 'solve' && Object.values(g.fin).some(f => f && f[0] && f[0][1] === 20000), '새로고침해도 결과가 남는다', J(g.fin)); await spy(B);
  /* 새로고침한 화면은 spy 앞에 열렸다: 방장이 마감할 때까지 두고, 나머지 둘만 푼다 */
  for (let i = 0; i < 3; i++) { await solve(H, true, 30000 + i, 0); await solve(A, i < 2, 40000, 1); await sleep(1500); }
  await sleep(800); await snap(H, 'wait_solve_h'); await press(H, 'close'); await press(H, 'close');
  await Promise.all(all().map(P => P.wait(`!!document.querySelector('.s1-rb [data-k=again], .s1-rb li .sum')`, 9000))); await sleep(900); await Promise.all(all().map((P, i) => snap(P, 'result_' + 'hab'[i])));
  g = await G(A); ok('R5', g.st === 'res' && g.res.rows.length === 3, '결과', J(g.res));
  await press(H, 'again'); await Promise.all(all().map(P => P.wait(`((MYS.s1.group.room().state()||{}).game||{}).rd===2`, 9000))); await Promise.all([H, A].map(P => opened(P, 'steal'))); ok('R6', true, '한 번 더');
  /* 방장 끊김 */
  await Promise.all([A, B].map(P => P.ev('(Object.assign(LpRooms._t.TM,{wd1:3500,wd2:5000,wd3:6500,gPlay:2500}),1)')));
  await H.close(); say('방장 끊김'); let nh = null; for (let i = 0; i < 160 && !nh; i++) { for (const P of [A, B]) if (await P.ev('MYS.s1.group.room()&&MYS.s1.group.room().isHost').catch(() => false)) nh = P; if (!nh) await sleep(250); } if (!nh) throw new Error('아무도 방장을 이어받지 않았다'); say('이어받음', nh.label);
  await steal(A); await sleep(500); await nh.ev('(MYS.s1.ringRoom.close(),1)'); await sleep(5000); await nh.ev('(MYS.s1.ringRoom.close(),1)'); await sleep(1500);
  g = await G(B); ok('R7', g.st === 'res', '새 방장이 끝까지 진행한다', J({ st: g.st, ph: g.ph })); await press(nh, 'lobby'); await Promise.all([A, B].map(P => P.wait(`!!document.querySelector('.lpr-lobby')&&!document.querySelector('.s1-rb')`, 9000))); await sleep(900); await snap(nh, 'lobby2');
  await D.tapSel(nh, '.s1-lob [data-k=kstory]', 800); await D.tapSel(nh, '.lpr-lobby .lpr-ft .lpr-btn.go', 200); await Promise.all([A, B].map(P => P.wait('MYS.s1.run.on', 20000))); ok('R8', true, '이어서 이야기 한 판');
  const errs = pages.filter(P => P !== H).map(P => P.label + ':' + P.exc.concat(P.log.filter(l => /^error/.test(l) && !/supabase\.co|favicon|ERR_|net::|404|Failed to load resource|s1:toy/i.test(l))).slice(0, 3).join(' | ')).filter(s => !/:$/.test(s)); ok('Z', !errs.length, '페이지 오류 없음', errs.join('\n'));
} catch (e) { console.error('실패', e.message); for (const P of pages) await snap(P, 'fail_' + P.label); process.exitCode = 1; } finally {
  say('끝'); try { await L.closePages(E, pages); } catch (e) {} try { await E.stop(); } catch (e) {} try { await (relay.stop || relay.close).call(relay); } catch (e) {} fs.rmSync(LOCK, { recursive: true, force: true }); setTimeout(() => process.exit(), 300);
}
