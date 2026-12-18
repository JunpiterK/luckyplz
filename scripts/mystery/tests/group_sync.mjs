/* 그룹 미스터리 — 라운드 동기 시험(group_online.mjs 의 G1 → 늦참 → G9(방장 탭 닫기) → G10(망 장애) → 한 판 더 → G13 만 추린 빠른 길).
   "한 판 더" 뒤 모든 연결된 화면이 새 판에 들어오는지(한 명이 옛 판에 남지 않는지)를 반복해서 본다.
   실행: node scripts/mystery/tests/group_sync.mjs        환경변수: TAKEOVER=0(방장 탭 닫기 건너뜀) FAULT_S(장애 유지 초, 기본 60) AGAIN=<판 수, 기본 2> PART_S·HEAL_S(L 연결 끊기 시험) PORT MYS_OUT
   로컬 릴레이만 쓴다. 어느 wait 든 시간 초과면 모든 화면의 방 상태를 diag_*.json 으로 남긴다(group_lib.dumpAll). */
import * as D from './group_lib.mjs';
import * as RR from './_round.mjs';
const { sleep, J, OUT } = D;
const L = await D.mpLoad();
const { ok } = L;
const TAKEOVER = process.env.TAKEOVER !== '0', FAULT_S = +(process.env.FAULT_S || 60), AGAIN = +(process.env.AGAIN || 2);
const PORT = +(process.env.PORT || 8751);
const PART_S = +(process.env.PART_S || 0), HEAL_S = +(process.env.HEAL_S || 1);   // PART_S: 결과가 난 뒤 늦참자 L 의 연결을 이만큼 초 끊었다 잇는다(방장은 45초 조용하면 끊김 처리) → HEAL_S 초 뒤 한 판 더
const DUR = +(process.env.DUR || 150000), AX = +(process.env.AX || 45000);
const MT = '&mt=' + DUR + ',' + AX;
const relay = await L.startRelay({ port: PORT });
const E = new L.Edge(relay.base);
await E.start();
const pages = [];
const dev = async (label, o) => { const P = await D.newDevice(L, E, label, o); pages.push(P); return P; };
const url = (code, key, extra) => '/games/mystery/index.html?dev=1' + MT + '&r=' + code + (extra || '') + key;
const seedOf = (P) => P.ev(`MYS.state.seed`);
const run = (P, tag) => RR.newRun(P.p, tag, { lang: P.dev.lang, w: P.dev.w, h: P.dev.h, audit: false, snap: false });
const RUNS = {};
const submitAs = (P, lvl) => P.ev(`(function(lvl){ var R=MYS.state.round, cd=MYS.data.case, a={fin:1,hn:0,rp:0,pa:0,pb:null,wh:null,hw:null,w:R.c};
    if(lvl>=2) a.pa=1; if(lvl>=3) a.pb=R.slotOf[R.c]+':'+R.bin[R.c]; if(lvl>=4){a.wh=R.hide;a.hw=cd.how.answer}
    MYS.bus.emit('accuse:submit',{answer:a}); return 1})(${J(lvl)})`);
const waitResult = (group, ms) => Promise.all(group.map(P => P.wait(`!!MYS.state.result&&(MYS.state.phase==='reveal'||MYS.state.phase==='result')`, ms || 60000)));
const phases = (g) => Promise.all(g.map(P => P.ev(`MYS.state.phase+':'+MYS.state.seed`)));
let H, A, B, Lc, code, key;
try {
  H = await dev('H', { nick: 'Hana', w: 360, h: 780, lang: 'ko' });
  await H.nav('/games/mystery/index.html?dev=1' + MT + '&lang=ko');
  await H.wait('window.__mys&&MYS.entry.shown()', 20000);
  await D.tapName(H, 'entry.group', 900);
  await H.wait(`!!document.querySelector('.lpr-sheet .lpr-btn.go')`, 10000);
  await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 900);
  await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 2500);
  await H.wait(`MYS.room.active()&&MYS.room.isHost()&&!!document.querySelector('.lpr-lobby')`, 20000);
  const inv = await H.ev(`MYS.room.room().inviteUrl()`);
  const m = /\/r\/([0-9A-Z]{6})\?g=mystery(#.*)$/.exec(inv); code = m[1]; key = m[2];
  A = await dev('A', { nick: 'Aria', w: 320, h: 568, lang: 'en' });
  await A.nav(url(code, key, '&lang=en')); await A.wait(`MYS.room.active()`, 30000);
  B = await dev('B', { nick: 'Bono', w: 360, h: 780, lang: 'ko' });
  await B.nav(url(code, key, '&lang=ko')); await B.wait(`MYS.room.active()`, 30000);
  await sleep(1500);
  await D.tapSel(H, '.lpr-lobby .lpr-ft .lpr-btn.go', 300);
  await Promise.all([H, A, B].map(P => P.wait(`MYS.state.phase==='investigate'`, 15000)));
  /* 늦참자(G6 와 같다): 수사 중 링크로 들어온다 */
  Lc = await dev('L', { nick: null, w: 320, h: 568, lang: 'ko' });
  await Lc.nav(url(code, key, '&lang=ko'));
  await Lc.wait(`!!document.querySelector('.lpr-sheet input')`, 20000);
  await D.tapSel(Lc, '.lpr-sheet input[type=text], .lpr-sheet input:not([type])', 300);
  await Lc.ev(`(function(){var i=document.querySelector('.lpr-sheet input[type=text], .lpr-sheet input:not([type])');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  await Lc.c.send('Input.insertText', { text: 'Lena' });
  await D.tapSel(Lc, '.lpr-sheet .lpr-btn.go', 600);
  await Lc.wait(`MYS.room.active()`, 30000);
  await Lc.wait(`!!document.querySelector('.mys-r-wait:not([hidden])')`, 15000);
  if (process.env.DIAG_TEST) { await Lc.wait('false', 1500).catch(e => console.log('expected timeout:', e.message)); process.exit(0); }   // 진단 덤프가 써지는지 확인용
  const ALL = [H, A, B, Lc];
  /* 판 1: 방장 포함 셋이 빨리 낸다 → 결과. 방장이 [한 판 더] → 판 2(이제 늦참자도 참가자) */
  for (const P of [H, A, B]) await submitAs(P, 3);
  await waitResult([H, A, B], 90000);
  for (const P of [H, A, B]) { RUNS[P.label] = run(P, P.label); await RR.reveal(RUNS[P.label]); }
  let host = H, survivors = [H, A, B, Lc];
  let seed = await seedOf(H);
  const again = async (h, group, tag) => {
    const t = Date.now(), s0 = await seedOf(h);
    RUNS[h.label] = RUNS[h.label] || run(h, h.label);
    await RR.reveal(RUNS[h.label]).catch(() => {});
    await D.tapName(h, 'res.again', 600);
    const outs = await Promise.all(group.map(P => P.wait(`MYS.state.phase==='investigate'&&MYS.state.seed!==${s0}`, 40000).then(() => (Date.now() - t) / 1000, e => e.message)));
    const good = outs.every(x => typeof x === 'number');
    ok(tag, good, '한 판 더 → 연결된 모든 화면이 새 판(수사)에 들어온다', J({ afterSec: outs, ph: await phases(group) }));
    return good;
  };
  if (!(await again(H, ALL, 'S1 한 판 더(방장 H, 넷)'))) throw new Error('S1 failed');

  if (TAKEOVER) {
    /* G9: 판 2 수사 중 방장 탭 닫기 → 승계 */
    await sleep(1500);
    const t = Date.now();
    await H.close(); survivors = [A, B, Lc];
    let nh = null;
    for (let i = 0; i < 600 && !nh; i++) { for (const P of survivors) if (await P.ev(`MYS.room.isHost()`).catch(() => false)) { nh = P; break; } if (!nh) await sleep(250); }
    ok('S2a', !!nh, '방장 탭 닫기 → 승계', J({ newHost: nh && nh.label, afterSec: (Date.now() - t) / 1000 }));
    if (!nh) throw new Error('no takeover');
    host = nh;
    await sleep(1500);
    for (const P of survivors) await submitAs(P, 3);
    await waitResult(survivors, 120000);
  } else {
    survivors = [A, B, Lc]; host = A;
    await H.close();
    await sleep(1500);
  }
  /* G10: 망 장애 */
  relay.resetStats(); relay.setFault({ lat: [800, 800], loss: 0.2 });
  const tF = Date.now();
  if (!TAKEOVER) { /* 승계 없이 시작하면 판 2 를 끝내야 한다 */ await sleep(8000); }
  await sleep(3000);
  for (const P of survivors) await submitAs(P, 3).catch(() => {});
  await waitResult(survivors, 100000).catch(e => console.log('faulted result wait:', e.message));
  const left = FAULT_S * 1000 - (Date.now() - tF); if (left > 0) await sleep(left);
  relay.setFault({});
  await sleep(2000);
  /* 새 방장만 공개를 건너뛴다(G10 과 같다 — 나머지는 자기 공개가 끝나는 대로) */
  if (PART_S > 0) {
    const rosterOf = (P) => P.ev(`JSON.stringify(MYS.room.room().state().roster.map(function(m){return m.n+':'+m.r+':'+m.c}))`);
    relay.partition('L', true); await sleep(PART_S * 1000); relay.partition('L', false); await sleep(HEAL_S * 1000);
    console.log('PART roster as host sees it right after heal:', await rosterOf(host));
  }
  if (process.env.OFF_AT_AGAIN) {
    /* 검증 F2(c): [한 판 더] 순간 방장이 L 을 끊김(off)으로 본다 → L 은 판 밖(대기 화면)이어도 옛 결과 화면에 갇히지 않고, 다음 판에는 낀다.
       PART_S(기본 50 — 45초 넘어야 방장이 끊김 처리)만큼 L 을 끊은 채 다른 셋이 새 판을 연다 → 이은 뒤 L 의 화면을 본다 */
    const secs = PART_S > 0 ? PART_S : 50;
    const others = survivors.filter(P => P !== Lc);
    const rosterOf = (P) => P.ev(`JSON.stringify(MYS.room.room().state().roster.map(function(m){return m.n+':'+m.r+':'+m.c}))`);
    const sL0 = await seedOf(Lc);
    relay.partition('L', true); await sleep(secs * 1000);
    console.log('OFF roster as host sees it before again:', await rosterOf(host));
    const good = await again(host, others, 'S5a 한 판 더(L 은 끊긴 채 — 방장은 off 로 본다)');
    relay.partition('L', false);
    let seen = null;
    for (let i = 0; i < 60 && !seen; i++) {
      seen = await Lc.ev(`(function(){var w=document.querySelector('.mys-r-wait:not([hidden])');return JSON.stringify({ph:MYS.state.phase,seed:MYS.state.seed,wait:!!w,txt:w?w.textContent.slice(0,60):''})})()`).then(JSON.parse).catch(() => null);
      if (seen && !(seen.wait || (seen.ph === 'investigate' && seen.seed !== sL0))) seen = null;
      if (!seen) await sleep(500);
    }
    ok('S5b', !!seen, 'L 이 이은 뒤 옛 결과 화면에 갇히지 않는다(대기 화면 또는 새 판 수사)', J({ seen, sL0, ph: await phases(survivors) }));
    if (good) {
      for (const P of others) await submitAs(P, 3);
      await waitResult(others, 90000);
      const gd2 = await again(host, survivors, 'S5c 다음 한 판 더 — L 도 낀다');
      void gd2;
    }
    process.env.AGAIN = '0';
  }
  for (let n = 1; n <= (process.env.OFF_AT_AGAIN ? 0 : AGAIN); n++) {
    const good = await again(host, survivors, 'S3.' + n + ' 장애 뒤 한 판 더');
    if (!good) break;
    for (const P of survivors) await submitAs(P, 3);
    await waitResult(survivors, 90000);
  }
} catch (e) { console.log('ERROR', e && e.stack || e); ok('GX', false, 'exception', String(e && e.message || e)); }
finally {
  for (const P of pages) console.log(P.label, 'errors:', P.exc.slice(0, 4).join(' || '));
  await E.stop(); await relay.stop();
}
const f = L.R.rows.filter(r => !r.pass).length;
console.log('\n' + L.R.rows.length + ' checks · ' + f + ' fail');
process.exit(f ? 1 : 0);
