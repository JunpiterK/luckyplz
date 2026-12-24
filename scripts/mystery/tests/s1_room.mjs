/* 10분 사건부 시즌 1 — 같이 하기를 진짜 페이지 세 장으로 본다(로컬 중계만. 운영 백엔드에는 절대 붙지 않는다).
     ONLY=make node scripts/mystery/tests/s1_room.mjs      방 만들기·대기실·동시 시작·진행 줄·순위·다음 화        (약 1분)
     ONLY=drop node scripts/mystery/tests/s1_room.mjs      새로고침 복원·방장 끊김 → 이어받기·방 닫힘 → 혼자 이어서 (약 1분)
   사진: C:/code/python/luckyplz_art/mystery_s1/shots/room_*.png */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.MYS_OUT = process.env.MYS_OUT || 'C:/code/python/luckyplz_art/mystery_s1/shots/';
const D = await import('./group_lib.mjs');
const { sleep, J } = D;
/* 헤드리스 브라우저는 동시에 두 대까지: 사진 대본(shot.mjs)과 같은 잠금을 쓴다 */
const LOCK = path.join(os.tmpdir(), 'szf_shot_' + (process.env.SLOT || 'a') + '.lock');
for (let i = 0; ; i++) {
  try { fs.mkdirSync(LOCK); fs.writeFileSync(path.join(LOCK, 'pid'), String(process.pid)); break; } catch (e) {
    let alive = true; try { process.kill(+fs.readFileSync(path.join(LOCK, 'pid'), 'utf8'), 0); } catch (x) { alive = x.code === 'EPERM'; if (x.code === 'ENOENT') alive = true; }
    if (!alive) { fs.rmSync(LOCK, { recursive: true, force: true }); continue; }
    if (i > 400) { console.error('잠금을 못 얻었다'); process.exit(3); } await sleep(500);
  }
}
const L = await D.mpLoad(), { ok } = L, ONLY = process.env.ONLY || 'make', PORT = +(process.env.PORT || 8747);
const relay = await L.startRelay({ port: PORT }), E = new L.Edge(relay.base); await E.start();
const pages = [], T0 = Date.now(), say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1) + 's', ...a);
const dev = async (label, o) => { const P = await D.newDevice(L, E, label, o); pages.push(P); return P; };
const snap = (P, n) => D.snap(P, 'room_' + ONLY + '_' + n);
const url = (code, key, lang) => '/games/mystery/index.html?dev=1&lang=' + lang + '&r=' + code + key;
const G = P => P.ev('JSON.stringify(MYS.s1.group._t.game()||null)').then(JSON.parse);
const on = P => P.wait('MYS.s1.run.on', 20000);
/* 끝까지 푼 셈 친다(실제 완주는 s1_play 가 본다): 해석기가 부르는 것과 같은 고리를 부른다 */
const end = (P, miss, ms) => P.ev(`(MYS.s1.run.o.onend({ep:MYS.s1.run.ep,miss:${miss},ms:${ms},stars:${Math.max(1, 3 - miss)},choices:{}}),1)`);
const tapTalk = async (P, n) => { for (let i = 0; i < n; i++) { await P.p.tap(P.dev.w / 2, P.dev.h * 0.55); await sleep(260); } };
let H, A, B;
async function make() {
  H = await dev('H', { nick: '하나', w: 390, h: 844, lang: 'ko' });
  await H.nav('/games/mystery/index.html?dev=1&lang=ko'); await H.wait('window.__mys&&MYS.ready&&__mys.where("entry.group")', 20000);
  await D.tapName(H, 'entry.group', 900); await H.wait(`!!document.querySelector('.lpr-sheet .lpr-btn.go')`, 10000); await snap(H, 'hub');
  await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 900); await snap(H, 'create'); await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 1500);
  await H.wait(`MYS.s1.group.on()&&MYS.s1.group.room().isHost&&!!document.querySelector('.lpr-lobby')`, 20000);
  const inv = await H.ev('MYS.s1.group.room().inviteUrl()'), m = /\/r\/([0-9A-Z]{6})\?g=mystery(#.*)$/.exec(inv);
  await H.ev(`(function(){var x=document.querySelector('.lpr-sheet .lpr-x');if(x)x.click();return 1})()`); await sleep(400);
  [A, B] = await Promise.all([dev('A', { nick: 'Aria', w: 320, h: 568, lang: 'en' }), dev('B', { nick: '보노', w: 360, h: 780, lang: 'ko' })]);
  await Promise.all([A.nav(url(m[1], m[2], 'en')), B.nav(url(m[1], m[2], 'ko'))]); await Promise.all([A, B].map(P => P.wait('MYS.s1.group.on()', 30000)));
  say('셋이 모임'); await H.wait(`MYS.s1.group.room().roster().length===3`, 15000);
}
try {
  await make();
  if (ONLY === 'make') {
    const box = await Promise.all([H, A, B].map(P => P.wait(`!!document.querySelector('.s1-lob')`, 8000).then(() => true, () => false))); ok('R1', box.every(Boolean), '대기실 칸이 세 화면에 다 보인다', J(box));
    await D.tapSel(H, '.s1-lob input', 300); await H.c.send('Input.insertText', { text: '커피 사기' }); await D.tapSel(H, '.s1-lob p', 300); await sleep(1600);
    const bet = await Promise.all([A, B].map(P => P.ev(`(document.querySelector('.s1-lob .bet')||{}).textContent||''`))); ok('R2', bet.every(t => /커피 사기/.test(t)), '벌칙이 손님 대기실에 보인다', J(bet));
    await Promise.all([snap(H, 'lobby_h'), snap(A, 'lobby_a'), snap(B, 'lobby_b')]);
    await D.tapSel(H, '.lpr-lobby .lpr-ft .lpr-btn.go', 200); await Promise.all([H, A, B].map(P => P.wait(`!!document.querySelector('.s1-gcd')`, 9000))); await sleep(900); await Promise.all([snap(H, 'count_h'), snap(A, 'count_a')]);
    await Promise.all([H, A, B].map(on)); const g = await G(H); ok('R3', g.ent.length === 3 && g.n === 1, '세 화면이 같은 화를 동시에 시작', J({ rd: g.rd, n: g.n }));
    await sleep(3500); await tapTalk(H, 8); await A.ev('(MYS.s1.run.missed(1),1)'); await sleep(1500);
    const tw = await H.ev(`(document.querySelector('.s1-gt')||{}).textContent||''`); await snap(H, 'race_h'); await snap(A, 'race_a'); ok('R4', (await H.ev(`document.querySelectorAll('.s1-race i').length`)) === 3, '진행 줄에 세 사람', J(tw));
    await end(B, 0, 181000); await B.wait(`!!document.querySelector('.s1-gb')`, 6000); await sleep(1200); await snap(B, 'board_wait_b'); await end(A, 1, 170000); await end(H, 2, 160000);
    await Promise.all([H, A, B].map(P => P.wait(`(MYS.s1.group._t.game()||{}).st==='res'`, 9000))); await sleep(1300); const r = await G(A);
    ok('R5', r.res.rows.map(x => r.nm[x[0]]).join() === '보노,Aria,하나' && r.res.lose.length === 1 && r.nm[r.res.lose[0]] === '하나', '순위와 벌칙', J(r.res)); await Promise.all([snap(H, 'result_h'), snap(A, 'result_a'), snap(B, 'result_b')]);
    await D.tapSel(H, '.s1-gb [data-k=next]', 200); await Promise.all([H, A, B].map(P => P.wait(`MYS.s1.run.on&&MYS.s1.run.ep===2`, 15000))); ok('R6', true, '방장이 다음 화를 열면 모두 2화로'); await sleep(1200); await snap(B, 'ep2_b');
    await Promise.all([H, A, B].map((P, i) => end(P, i, 200000 + i))); await sleep(900); const env = await Promise.all([H, A, B].map(P => P.ev(`!!document.querySelector('.s1-env8')`))); ok('R7', env.every(Boolean), '2화 끝에 봉투가 뜬다', J(env)); await snap(A, 'env_a');
    await D.tapSel(H, '[data-k=piano]', 200); await D.tapSel(A, '[data-k=clock]', 200); await D.tapSel(B, '[data-k=skip]', 200); await Promise.all([H, A, B].map(P => P.wait(`(MYS.s1.group._t.game()||{}).st==='res'`, 9000))); await sleep(1200); await snap(H, 'result2_h'); const e2 = await G(H); ok('R8', Object.keys(e2.ev[2]).length === 2, '봉투가 모였다', J(e2.ev));
    await D.tapSel(H, '.s1-gb [data-k=lobby]', 300); await Promise.all([H, A, B].map(P => P.wait(`!!document.querySelector('.lpr-lobby')&&!document.querySelector('.s1-gb')`, 9000))); await sleep(900); await snap(H, 'lobby2_h'); ok('R9', (await G(H)).nx === 3, '대기실로 돌아오면 다음 화가 골라져 있다');
  } else {
    await D.tapSel(H, '.lpr-lobby .lpr-ft .lpr-btn.go', 200); await Promise.all([H, A, B].map(on)); await sleep(2500);
    await A.ev(`(MYS.s1.timer.start(50000),MYS.s1.run.missed(1),MYS.s1.run.o.onscene({ep:1,scene:MYS.s1.eps[0].ops.filter(function(o){return o.op==='scene'})[1].id,miss:1,ms:50000,ch:{}}),1)`); await A.p.cdp('Page.reload', {}); await A.wait('window.MYS&&MYS.s1&&MYS.s1.group&&MYS.s1.group.on()&&MYS.s1.run.on', 30000);
    const back = JSON.parse(await A.ev('JSON.stringify({m:MYS.s1.run.miss,ms:MYS.s1.timer.ms()})')); ok('D1', back.m === 1 && back.ms >= 50000, '새로고침한 사람이 보던 장면·헛다리·시간부터 이어 한다', J(back)); await snap(A, 'reload_a');
    /* 공용 코어의 방장 끊김 판정(30~60초)을 이 시험에서만 짧게 줄인다 — 보려는 것은 '이어받은 뒤 우리 판이 어떻게 되나' 다 */
    await Promise.all([A, B].map(P => P.ev('(Object.assign(LpRooms._t.TM,{wd1:3500,wd2:5000,wd3:6500,gPlay:2500}),1)')));
    await end(H, 0, 120000); await sleep(1500); await H.close(); say('방장 끊김'); let nh = null; for (let i = 0; i < 160 && !nh; i++) { for (const P of [A, B]) if (await P.ev('MYS.s1.group.room()&&MYS.s1.group.room().isHost').catch(() => false)) nh = P; if (!nh) await sleep(250); } if (!nh) throw new Error('아무도 방장을 이어받지 않았다'); say('이어받음', nh.label);
    ok('D2', await A.ev('MYS.s1.run.on') && await B.ev('MYS.s1.run.on'), '방장이 바뀌어도 풀던 화가 그대로 돈다'); await end(A, 1, 100000); await end(B, 0, 130000);
    await Promise.all([A, B].map(P => P.wait(`(MYS.s1.group._t.game()||{}).st==='res'`, 15000))); const r = await G(B); await sleep(900); await snap(B, 'takeover_b'); ok('D3', r.res.rows.map(x => r.nm[x[0]]).join() === '하나,보노,Aria', '옛 방장의 기록까지 순위에 남는다', J(r.res.rows));
  }
  const errs = pages.filter(P => P !== (ONLY === 'drop' ? H : null)).map(P => P.label + ':' + P.exc.concat(P.log.filter(l => /^error/.test(l) && !/supabase\.co|favicon|ERR_|net::|404|Failed to load resource|s1:toy/i.test(l))).slice(0, 3).join(' | ')).filter(s => !/:$/.test(s)); ok('Z', !errs.length, '페이지 오류 없음', errs.join('\n'));
} catch (e) { console.error('실패', e.message); for (const P of pages) await snap(P, 'fail_' + P.label); process.exitCode = 1; } finally {
  say('끝'); try { await L.closePages(E, pages); } catch (e) {} try { await E.stop(); } catch (e) {} try { await (relay.stop || relay.close).call(relay); } catch (e) {} fs.rmSync(LOCK, { recursive: true, force: true }); setTimeout(() => process.exit(), 300);
}
