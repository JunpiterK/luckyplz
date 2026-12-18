/* 그룹 미스터리 — 진짜 페이지 3~4장으로 하는 그룹 시험(G1~G14).
   실행: node scripts/mystery/tests/group_online.mjs            (전부)
         ONLY=G1,G2,G3 node …                                    (고른 것만 — 같은 방에서 이어지는 묶음 단위)
   로컬 릴레이(scripts/mp/relay.mjs)가 실시간 백엔드를 대신한다(지연·손실·분할 주입, 과금 공식 계수). 운영 백엔드에는 절대 붙지 않는다.
   사람 입력은 진짜 터치. 정답 구성은 개발용 고리(__mys.round())로 읽는다(시험이 정답을 알려고만 쓴다). */
import * as D from './group_lib.mjs';
import * as RR from './_round.mjs';
import { betFocusCheck } from './group_focus.mjs';
import { check as dchk, fails as dfails, truth } from './_drive.mjs';
const { sleep, J, OUT } = D;
const L = await D.mpLoad();
const { ok } = L;
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (g) => !ONLY.length || ONLY.includes(g);
const FOCUS_ONLY = process.env.ONLY === 'G14';   // ONLY=G14: 방장 내기 입력 초점 시험만(새 방 하나, 약 1분)
const HIDE_S = +(process.env.HIDE_S || 40);   // G8 숨김 시간(개발 중 줄여 쓴다 — 보고용 실행은 40)
const PORT = +(process.env.PORT || 8741);

const relay = await L.startRelay({ port: PORT });
const E = new L.Edge(relay.base);
await E.start();
const pages = [];
const dev = async (label, o) => { const P = await D.newDevice(L, E, label, o); pages.push(P); return P; };
const errs = (P) => P.exc.concat(P.log.filter(l => /^error/.test(l) && !/supabase\.co|favicon|ERR_|net::|404|Failed to load resource/i.test(l)));
const eqAll = async (list, expr, ms = 12000) => {
  const t0 = Date.now(); let vals;
  while (Date.now() - t0 < ms) { vals = await Promise.all(list.map(P => P.ev(expr).catch(e => 'ERR ' + e.message))); if (vals.every(v => v === vals[0] && v != null && v !== '' && v !== false && !String(v).startsWith('ERR'))) return { ok: true, v: vals[0] }; await sleep(200); }
  return { ok: false, vals };
};
const DUR = +(process.env.DUR || 150000), AX = +(process.env.AX || 45000);
const MT = '&mt=' + DUR + ',' + AX;   // 판 시간 단축(?dev=1 전용 — 10-core.js)
const url = (code, key, extra) => '/games/mystery/index.html?dev=1' + MT + '&r=' + code + (extra || '') + key;
let H, A, B, Lc;

try {
if (FOCUS_ONLY) {
  await betFocusCheck({ L, E, dev, url, MT, ok });
} else {
  /* ───────── G1: 방 만들기·링크·QR·코드, 게스트 둘 참가 ───────── */
  H = await dev('H', { nick: 'Hana', w: 360, h: 780, lang: 'ko' });
  await H.nav('/games/mystery/index.html?dev=1' + MT + '&lang=ko');
  await H.wait('window.__mys&&MYS.entry.shown()', 20000);
  await D.snap(H, 'g1_entry_ko');
  await D.tapName(H, 'entry.group', 900);
  await H.wait(`!!document.querySelector('.lpr-sheet .lpr-btn.go')`, 10000);
  await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 900);                 // 허브 → 방 만들기 시트
  await D.snap(H, 'g1_create_ko');
  await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 2500);                // 방 만들기
  await H.wait(`MYS.room.active()&&MYS.room.isHost()&&!!document.querySelector('.lpr-lobby')`, 20000);
  const inv = await H.ev(`MYS.room.room().inviteUrl()`);
  const m = /\/r\/([0-9A-Z]{6})\?g=mystery(#.*)$/.exec(inv);
  const code = m && m[1], key = m && m[2];
  const lob = await H.ev(`JSON.stringify({code:(document.querySelector('.lpr-code')||{}).textContent||'',inv:[].some.call(document.querySelectorAll('.lpr-lobby button'),function(b){return /초대|Invite/.test(b.textContent)}),qr:[].some.call(document.querySelectorAll('.lpr-lobby button'),function(b){return /QR/.test(b.textContent)}),box:!!document.querySelector('.mys-r-lobbybox')})`).then(JSON.parse);
  await D.snap(H, 'g1_lobby_host_ko');
  ok('G1a', !!m && lob.inv && lob.qr && lob.code.replace(/[^0-9A-Z]/g, '') === code && lob.box, '방장: 로그인 없이 방 만들기 → 대기실에 코드·초대·QR·룰 칸', J({ code, lob }));
  /* QR 단추를 눌러 QR 이 실제로 그려지는지 */
  await D.tapSel(H, '.lpr-lobby .lpr-btn:not(.pri):not(.go)', 700);
  const qr = await H.ev(`!!document.querySelector('.lpr-sheet canvas, .lpr-sheet svg, .lpr-sheet img, .lpr-qr')`);
  await D.snap(H, 'g1_qr_ko');
  ok('G1b', qr, 'QR 단추 → QR 그림이 뜸');
  await H.ev(`(function(){var x=document.querySelector('.lpr-sheet .lpr-x');if(x)x.click();return 1})()`); await sleep(400);

  A = await dev('A', { nick: 'Aria', w: 320, h: 568, lang: 'en' });
  await A.nav(url(code, key, '&lang=en'));
  await A.wait(`MYS.room.active()`, 30000);
  /* 닉네임을 직접 치는 손님: 저장된 이름 없이 열고 키 입력으로 */
  B = await dev('B', { nick: 'Bono', w: 360, h: 780, lang: 'ko' });
  await B.nav(url(code, key, '&lang=ko'));
  await B.wait(`MYS.room.active()`, 30000);
  const eq = await eqAll([H, A, B], `MYS.room.roster().map(function(m){return m.name}).sort().join(',')`, 15000);
  /* 방장이 벌칙·내기를 직접 친다(진짜 키 입력) → 게스트 대기실에 '내기: …' 로 보인다 */
  await D.tapSel(H, '.mys-r-bet', 300);
  await H.c.send('Input.insertText', { text: '커피 쏘기' });
  await D.tapSel(H, '.mys-r-rules', 400);                      // 다른 곳을 눌러 입력을 확정(blur)
  await sleep(1200);
  const betGuest = await Promise.all([A, B].map(P => P.ev(`(document.querySelector('.mys-r-betis')||{}).textContent||''`)));
  ok('G1d', betGuest.every(t => /커피 쏘기/.test(t)), '방장이 친 벌칙·내기가 게스트 대기실에 보인다', J(betGuest));
  /* R1: 새 방의 기본 — '안 고르면 오답 처리' 는 켜져 있고 '전원 정답이면 벌칙 없음' 은 꺼져 있다 */
  const tg0 = await H.ev(`JSON.stringify({ab:(document.querySelector('.mys-r-set [data-k=ab]')||{}).checked,np:(document.querySelector('.mys-r-set [data-k=np]')||{}).checked,lab:[].map.call(document.querySelectorAll('.mys-r-set .mys-r-chk span'),function(e){return e.textContent})})`).then(JSON.parse);
  ok('G1e', tg0.ab === true && tg0.np === false && tg0.lab[1] === '안 고르면 오답 처리', '새 방 기본: "안 고르면 오답 처리" 체크됨 · "전원 정답이면 벌칙 없음" 꺼짐', J(tg0));
  await sleep(600);
  await D.snap(H, 'g1_lobby_3_host'); await D.snap(A, 'g1_lobby_guest_en320'); await D.snap(B, 'g1_lobby_guest_ko');
  ok('G1c', eq.ok && eq.v === 'Aria,Bono,Hana', '게스트 둘이 링크로 참가 → 세 화면 명단 동일', eq.ok ? eq.v : J(eq.vals));

  /* ───────── G2: 시작 → 세 화면 같은 판·같은 남은 시간 ───────── */
  const roundKey = `JSON.stringify(MYS.state.round)`;
  await D.tapSel(H, '.lpr-lobby .lpr-ft .lpr-btn.go', 300);
  await H.wait(`MYS.state.phase==='countdown'||MYS.state.phase==='investigate'`, 15000);
  await Promise.all([H, A, B].map(P => P.wait(`MYS.state.phase==='investigate'`, 15000)));
  await sleep(1500);
  const sts = [];
  for (let i = 0; i < 3; i++) { sts.push(await Promise.all([H, A, B].map(P => D.st(P)))); await sleep(700); }
  const s0 = sts[2];
  const sameRound = s0.every(x => J(x.round) === J(s0[0].round) && x.seed === s0[0].seed && J(x.ent) === J(s0[0].ent) && x.t0 === s0[0].t0 && x.dur === s0[0].dur);
  const lefts = s0.map(x => x.left);
  const spread = Math.max(...lefts) - Math.min(...lefts);
  ok('G2', sameRound && spread < 1000 && s0[0].ent.length === 3, '시작 → 세 화면 같은 판(범인·자리·가림막·숨긴 곳·시드·참가자)·같은 남은 시간', J({ seed: s0[0].seed, c: s0[0].round.c, hide: s0[0].round.hide, lefts, spread }));
  await D.snap(H, 'g2_start_host'); await D.snap(A, 'g2_start_a_en320'); await D.snap(B, 'g2_start_b');

  /* ───────── 공용 도우미 ───────── */
  const rec = (P) => P.ev(`(function(){if(window.__ph)return 1;window.__ph=[];MYS.bus.on('phase',function(p){__ph.push([p.phase,Date.now(),MYS.clock.now()])});MYS.bus.on('result',function(){__ph.push(['result:evt',Date.now(),MYS.clock.now()])});return 1})()`);
  const ph = (P, k) => P.ev(`JSON.stringify(window.__ph||[])`).then(JSON.parse).then(a => a.filter(x => x[0] === k));
  const pins = async (P) => { for (let i = 0; i < 8; i++) { const w = await D.where(P, 'onboard.next'); if (!w) break; await D.tapName(P, 'onboard.next', 350); } };
  const run = (P, tag, o) => RR.newRun(P.p, tag, Object.assign({ lang: P.dev.lang, w: P.dev.w, h: P.dev.h, audit: false, snap: false }, o || {}));
  const audit = async (run0, label, o) => run0.H.audit(label, Object.assign({ needTarget: false, allowLow: true }, o || {}));
  const tr = (P) => P.ev(`JSON.stringify({c:MYS.state.round.c,l:MYS.state.round.l,hide:MYS.state.round.hide,cls:MYS.state.round.cls})`).then(JSON.parse);
  const resOf = (P) => P.ev(`JSON.stringify(MYS.state.result?{rows:MYS.state.result.rows.map(function(r){return [r.pid,r.name,r.rank,r.correct,r.abstain,r.total,r.forfeit,r.tie]}),fo:MYS.state.result.forfeit,c:MYS.state.result.culprit}:null)`).then(JSON.parse);
  /* 지목 화면이 이미 열려 있을 때(시간이 다 돼 강제로 열림) 쓰는 지목 흐름 — 공용 RR.accuse 는 [지목] 단추부터 누른다 */
  const accuseOpen = async (run0, o) => {
    const T0 = run0.H.T;
    run0.H.T = async (n, op) => (n === 'btn.accuse' ? null : T0(n, op));
    try { await RR.accuse(run0, o); } finally { run0.H.T = T0; }
  };
  const ALL = () => [H, A, B].concat(Lc ? [Lc] : []);
  const RUNS = {};
  for (const P of [H, A, B]) await rec(P);
  relay.resetStats();
  const t0Wall = Date.now();

  /* ───────── 1라운드(진짜 터치): G6 늦참 · G7 새로고침 · G8 탭 숨김 · G3 지목·공개·결과 ───────── */
  for (const P of [H, A, B]) await pins(P);
  const T1 = await tr(A);
  const wrongPick = ['hale', 'oscar', 'hannah', 'maya'].find(x => x !== T1.c);

  /* G6: 수사 중에 링크를 연 사람은 '다음 판을 기다려요' */
  Lc = await dev('L', { nick: null, w: 320, h: 568, lang: 'ko' });        // 저장된 이름 없음 → 참가 시트에서 직접 친다
  await Lc.nav(url(code, key, '&lang=ko'));
  await Lc.wait(`!!document.querySelector('.lpr-sheet input')`, 20000);
  await D.snap(Lc, 'g1_join_nick_ko320');
  await D.tapSel(Lc, '.lpr-sheet input[type=text], .lpr-sheet input:not([type])', 300);
  await Lc.ev(`(function(){var i=document.querySelector('.lpr-sheet input[type=text], .lpr-sheet input:not([type])');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  await Lc.c.send('Input.insertText', { text: 'Lena' });
  await D.tapSel(Lc, '.lpr-sheet .lpr-btn.go', 600);
  await Lc.wait(`MYS.room.active()`, 30000);
  await Lc.wait(`!!document.querySelector('.mys-r-wait:not([hidden])')`, 15000);
  await sleep(800);
  const wtxt = await Lc.ev(`document.querySelector('.mys-r-wait').innerText`);
  const lcSt = await D.st(Lc);
  const hostSt = await D.st(H);
  await D.snap(Lc, 'g6_wait_ko320');
  const lcRun = run(Lc, 'L');
  const wa = await audit(lcRun, 'late-wait', { needTarget: true });
  ok('G6a', /기다려요/.test(wtxt) && /\d+\/\d+/.test(wtxt) && lcSt.ph === 'entry' && !lcSt.ent && lcSt.photos === 0, '수사 중 링크를 연 사람 → "다음 판을 기다려요" + 제출 n/m + 남은 시간(판에는 못 낌)', wtxt.replace(/\s+/g, ' ').slice(0, 120));
  ok('G6b', hostSt.ent.length === 3 && !hostSt.ent.includes(lcSt.pid), '늦참자는 이 판 참가자 명단에 없다(ent 3명 그대로)', J(hostSt.ent));
  /* R4: 늦참자가 [연습 사건 해 보기] 를 진짜 터치로 누른다 → 1.5초·3.5초 뒤에도 연습 판이 보이고 대기 화면은 안 보인다 → 나가면 대기 화면이 돌아온다 */
  const waitShown = (P) => P.ev(`(function(){var w=document.querySelector('.mys-r-wait');if(!w||w.hidden)return false;var r=w.getBoundingClientRect(),c=getComputedStyle(w);return r.width>0&&r.height>0&&c.display!=='none'&&c.visibility!=='hidden'})()`);
  const soloView = async (P) => ({ mode: await P.ev(`MYS.state.mode`), ph: await P.ev(`MYS.state.phase`), menu: !!(await D.where(P, 'btn.menu')), wait: await waitShown(P) });
  await D.tapSel(Lc, '.mys-r-wait [data-k=waitsolo]', 1500);
  const so15 = await soloView(Lc); await D.snap(Lc, 'r4_solo_1500ms_ko320');
  await sleep(2000);
  const so35 = await soloView(Lc); await D.snap(Lc, 'r4_solo_3500ms_ko320');
  const okSolo = (v) => v.mode === 'solo' && v.ph !== 'entry' && v.menu && !v.wait;
  ok('R4a', okSolo(so15) && okSolo(so35), '늦참 대기에서 [연습 사건 해 보기] 실제 터치 → 1.5초·3.5초 뒤 연습 판이 보이고 대기 화면은 안 보인다(깜빡 되돌아옴 없음)', J({ so15, so35 }));
  await D.tapName(Lc, 'btn.menu', 400); await D.tapName(Lc, 'btn.leave', 500); await D.tapSel(Lc, '.mys-s-askr .lamp', 800);       // 메뉴 → 나가기 → 예
  let backWait = false; for (let i = 0; i < 24 && !backWait; i++) { await sleep(500); backWait = await waitShown(Lc); }
  ok('R4b', backWait, '연습 판을 나가면 "다음 판을 기다려요" 대기 화면이 돌아온다', J({ backWait, ph: await Lc.ev(`MYS.state.phase`), mode: await Lc.ev(`MYS.state.mode`) }));
  await D.snap(Lc, 'r4_wait_returns_ko320');
  await rec(Lc);

  /* A: 정답을 증거로 푼다(토비 사진 → 범인 말 자리 사진 → 지목). 동시에 B 는 새로고침·숨김을 겪는다 */
  RUNS.A = run(A, 'A'); RUNS.B = run(B, 'B'); RUNS.H = run(H, 'H');
  const tA = (async () => {
    await RR.tobyPhoto(RUNS.A);
    await RR.claimPhoto(RUNS.A, T1.c);
    await audit(RUNS.A, 'A-investigate');
    await D.snap(A, 'g12_invest_a_en320');
    await D.snap(H, 'g12_invest_host_ko360');
  })();
  const tB = (async () => {
    await RR.tobyPhoto(RUNS.B);
    await RR.claimPhoto(RUNS.B, wrongPick);                    // 말 자리 사진 한 장 더
    await RR.seeLooks(RUNS.B);                                  // 단서 4곳 → 수첩 카드가 쌓인다
    await D.tapName(B, 'btn.notebook', 600);
    await D.tapName(B, 'tab.people', 400);
    await D.tapName(B, 'mark.' + wrongPick + '.x', 300);       // 메모 두 개
    await D.tapName(B, 'mark.' + T1.c + '.q', 300);
    await B.p.key('Escape', 'Escape', 'keyDown', 27); await B.p.key('Escape', 'Escape', 'keyUp', 27); await sleep(500);
    const before = await D.st(B);
    const leftBefore = before.left;
    await D.snap(B, 'g7_before_reload');
    /* G7: 새로고침 */
    const tReload = Date.now();
    await B.reload2();
    await B.wait(`window.__mys&&MYS.room.active()&&MYS.state.phase==='investigate'`, 30000);
    await sleep(800);
    await rec(B);
    const after = await D.st(B), hostNow = await D.st(H);
    await D.snap(B, 'g7_after_reload');
    ok('G7', after.ph === 'investigate' && J(after.round) === J(hostNow.round) && after.seed === hostNow.seed && Math.abs(after.left - hostNow.left) < 1500 &&
      after.photos === before.photos && after.cards === before.cards && after.notes === before.notes && before.photos >= 1 && before.cards >= 4 && before.notes === 2,
      '게스트 새로고침 → 같은 판·같은 남은 시간(±1.5초)·사진·말 카드·메모 그대로', J({ before: [before.photos, before.cards, before.notes, Math.round(leftBefore)], after: [after.photos, after.cards, after.notes, Math.round(after.left)], hostLeft: Math.round(hostNow.left), url: await B.ev('location.search') }));
    await pins(B);
    /* G8: 탭을 숨겼다 40초 뒤 돌아온다(진짜 얼림) */
    const tHide = Date.now();
    await B.hide(true);
    await sleep(HIDE_S * 1000);
    await D.wake(B);
    await sleep(800);
    const back = await D.st(B), hostB = await D.st(H);
    const elapsed = Date.now() - tHide;
    ok('G8', back.ph === 'investigate' && Math.abs(back.left - hostB.left) < 1500 && back.photos === after.photos && J(back.round) === J(hostB.round),
      '탭을 40초 숨겼다 복귀 → 같은 판·시계가 방과 일치(±1.5초)·사진 그대로', J({ backLeft: Math.round(back.left), hostLeft: Math.round(hostB.left), hiddenFor: Math.round(elapsed / 1000) + 's', ph: back.ph }));
    await D.snap(B, 'g8_after_hide');
  })();
  await Promise.all([tA, tB]);

  /* ───────── G3: A 정답 지목(진짜 터치) · B 오답 · 방장 무제출 → 마감·공개·결과 ───────── */
  const pidOf = {}; for (const P of [H, A, B, Lc]) pidOf[P.label] = (await D.st(P)).pid;
  const tAcc = (async () => {
    await RR.accuse(RUNS.A, { who: T1.c, where: T1.hide, how: true });
    await sleep(1500);
    const sub = await D.st(H);
    await D.snap(A, 'g12_waiting_a_en320');
    await audit(RUNS.A, 'A-waiting');
    if (process.env.CHIPDBG) console.log('CHIPDBG', await A.ev(`(function(){var c=document.querySelector('.mys-s-acchd .mys-s-chip'),h=c&&c.parentElement;if(!c)return 'none';var r=c.getBoundingClientRect(),q=document.createRange();q.selectNodeContents(c);var t=q.getBoundingClientRect(),hr=h.getBoundingClientRect(),cs=getComputedStyle(c);return JSON.stringify({txt:c.textContent,box:[r.left,r.right,r.width],text:[t.left,t.right],hd:[hr.left,hr.right],fs:cs.fontSize,fl:cs.flex,w:cs.width,ov:cs.overflowX,sw:c.scrollWidth,cw:c.clientWidth,hdPad:getComputedStyle(h).padding,pill:getComputedStyle(document.querySelector('.mys')).getPropertyValue('--mys-pill-w'),back:getComputedStyle(h.firstChild).display,hidden:c.hidden})})()`));
    ok('G3a', !!(sub.sub && sub.sub[pidOf.A]) && sub.n === 1, '지목 제출 → 방장이 받고 제출 표시(n=1)가 모두에게 퍼진다', J({ sub: sub.sub, n: sub.n }));
  })();
  const tAccB = (async () => {
    /* B 는 G8 끝난 뒤 오답 지목. 지목 문은 사진 두 칸이 차야 열리므로(B 는 증거를 못 모은 사람) 시간이 다 돼 지목이 강제로 열릴 때까지 기다린다 */
    await tB;
    await B.wait(`MYS.state.phase==='accuse'`, 200000);
    await accuseOpen(RUNS.B, { who: wrongPick, photoB: true });
    await sleep(1200);
    await D.snap(B, 'g12_waiting_b_ko');
    await audit(RUNS.B, 'B-waiting');
  })();
  await Promise.all([tAcc, tAccB]);
  const subs2 = await eqAll([H, A, B, Lc], `JSON.stringify(MYS.room.room().state().game.sub||{})`, 6000);
  const submitCounts = await Promise.all([A, B].map(P => P.ev(`MYS.bus.count('submit:ack')`)));
  ok('G3b', subs2.ok && Object.keys(JSON.parse(subs2.v)).length === 2 && submitCounts.every(n => n === 1), '제출 표시가 네 화면(늦참자 포함)에서 같다 · 각자 확인(ack) 정확히 1번', J({ sub: subs2.v, ack: submitCounts }));
  /* 마감: 방장이 안 냈으니 지목 시간(수사 끝+지목 추가)이 다 돼야 끝난다 */
  const g0 = await D.st(H);
  const deadlineRoom = g0.t0 + g0.dur + AX + 2500;
  await Promise.all([H, A, B].map(P => P.wait(`MYS.state.phase==='reveal'||MYS.state.phase==='result'`, 200000)));
  await sleep(500);
  const revs = await Promise.all([H, A, B].map(P => ph(P, 'reveal')));
  const rw = revs.map(a => a[0] && a[0][1]), rc = revs.map(a => a[0] && a[0][2]);
  const spreadW = Math.max(...rw) - Math.min(...rw);
  const lateBy = (rc[0] - (g0.t0 + g0.dur + AX));
  ok('G3c', spreadW < 1500 && lateBy >= 0 && lateBy < 5000, '마감은 지목 시간이 다 됐을 때(+유예 2.5초) · 공개는 모든 화면에서 같은 순간(±1.5초)', J({ spreadMs: spreadW, afterDeadlineMs: Math.round(lateBy) }));
  await D.snap(H, 'g3_reveal_host'); await D.snap(A, 'g3_reveal_a_en320');
  for (const P of [H, A, B]) await RR.reveal(RUNS[P.label]);
  await sleep(1200);
  const rs = await Promise.all([H, A, B].map(resOf));
  const same = rs.every(r => r && J(r) === J(rs[0]));
  const rowsH = rs[0].rows;                    // [pid,name,rank,correct,abstain,total,forfeit,tie]
  const rA = rowsH.find(r => r[0] === pidOf.A), rB = rowsH.find(r => r[0] === pidOf.B), rH = rowsH.find(r => r[0] === pidOf.H);
  ok('G3d', same && rA[3] && !rB[3] && rH[4] && rA[2] === 1 && rA[5] > 100 && rB[5] === 0 && rs[0].c === T1.c, '결과: 세 화면 같은 순위·점수 · A 정답 1위 · B 오답 0점 · 방장 기권 · 범인 공개', J(rs[0]));
  /* G4(오답자 있음): 오답 B 한 명(K=1)만 벌칙 */
  const foIds = rs[0].fo.ids; const tied0 = rowsH.filter(r => !r[3]).map(r => r[0]);      // 오답 B 와 기권 H — 둘 다 0점(기권 = 오답 기본)
  ok('G4a', same && foIds.length === 1 && J(tied0.slice().sort()) === J([pidOf.B, pidOf.H].sort()) && tied0.includes(foIds[0]) && !foIds.includes(pidOf.A) && rs[0].fo.reason === 'normal', '벌칙: 기권도 오답으로 센다(기본) — B(오답)·H(기권) 0점 동률에서 K=clamp(round(3×.25),1,3)=1 → 추첨 한 명 · 정답자 A 는 안 걸린다 · 세 화면 같음', J({ fo: rs[0].fo, tied0 }));
  for (const P of [H, A, B, Lc]) { await P.ev(`var b=document.querySelector('.mys-s-resb'); if(b) b.scrollTop=0; 1`); }
  await sleep(500);
  await D.snap(H, 'g12_result_host_ko360'); await D.snap(A, 'g12_result_a_en320'); await D.snap(B, 'g12_result_b_ko360'); await D.snap(Lc, 'g12_waitdone_l_ko320');
  for (const P of [H, A, B]) { await audit(RUNS[P.label], 'result-top'); await P.ev(`var b=document.querySelector('.mys-s-resb'); if(b) b.scrollTop=9999; 1`); await sleep(300); await D.snap(P, 'g12_result_bottom_' + P.label); await audit(RUNS[P.label], 'result-bottom'); }
  const sn1 = relay.snapshot();
  console.log('R1 relay bill', sn1.bill, 'sends', sn1.sends, 'recvs', sn1.recvs, 'ms', sn1.ms);
  console.log('R1 byEvent', J(Object.fromEntries(Object.entries(sn1.byEvent).map(([k, v]) => [k, v.n + '/' + v.bill]))));

  /* ───────── 빠른 판들: 시드가 정한 정답을 개발용 고리로 읽어 각 화면이 지목 이벤트를 낸다(사람 입력 대신) ───────── */
  /* 단계: 1 = 누구만 · 2 = +토비 사진 · 3 = +범인 자리 사진 · 4 = +어디·어떻게 · 'wrong' · 'abstain' */
  const submitAs = (P, lvl) => P.ev(`(function(lvl){ if(lvl==='abstain') return 'abstain';
    var R=MYS.state.round, cd=MYS.data.case, a={fin:1,hn:0,rp:0,pa:0,pb:null,wh:null,hw:null,w:R.c};
    if(lvl==='wrong') a.w=['hale','oscar','hannah','maya'].filter(function(x){return x!==R.c})[0];
    if(lvl>=2) a.pa=1; if(lvl>=3) a.pb=R.slotOf[R.c]+':'+R.bin[R.c]; if(lvl>=4){a.wh=R.hide;a.hw=cd.how.answer}
    MYS.bus.emit('accuse:submit',{answer:a}); return JSON.stringify(a)})(${J(lvl)})`);
  const sheetCheck = (P) => P.ev(`(function(){var s=document.querySelector('.mys-s-betsheet');if(!s)return 'null';var w=innerWidth,h=innerHeight,bad=[];
    s.querySelectorAll('button,input,label,h3').forEach(function(e){var r=e.getBoundingClientRect();if(r.width<1)return;
      if(r.left<-0.5||r.right>w+0.5||r.top<-0.5||r.bottom>h+0.5)bad.push(['out',e.className||e.tagName,Math.round(r.left),Math.round(r.right),Math.round(r.top),Math.round(r.bottom)]);
      if(e.tagName==='BUTTON'&&r.height<43.5)bad.push(['small',e.className,Math.round(r.height)]);
      if(e.tagName!=='INPUT'&&e.scrollWidth>e.clientWidth+1)bad.push(['clip',e.className||e.tagName,e.scrollWidth,e.clientWidth])});
    return JSON.stringify(bad)})()`).then(x => (x === 'null' ? null : JSON.parse(x)));
  /* 결과 화면에서 방장이 내기를 바꾼다 — 진짜 터치. 시트 열기 → (입력 비우고 새 글 치기) → 기권 토글 끄고 켜기 → [확인] */
  const editBet = async (P, text, tag) => {
    await P.ev(`var b=document.querySelector('.mys-s-resb'); if(b) b.scrollTop=9999; 1`); await sleep(250);
    await D.tapName(P, 'res.betedit', 500);
    const chk = await sheetCheck(P); await D.snap(P, 'r2_sheet_' + tag);
    const st0 = await P.ev(`JSON.stringify({ab:document.querySelector('.mys-s-betsheet [data-k=ab]').checked,np:document.querySelector('.mys-s-betsheet [data-k=np]').checked,bet:document.querySelector('.mys-s-betsheet .mys-r-bet').value})`).then(JSON.parse);
    await D.tapSel(P, '.mys-s-betsheet .mys-r-bet', 300);
    await P.ev(`(function(){var i=document.querySelector('.mys-s-betsheet .mys-r-bet');i.value='';return 1})()`);
    await P.c.send('Input.insertText', { text });
    await D.tapName(P, 'res.bet.ab', 500);                                  // 끈다 (입력이 빠지며 내기 문구도 같이 확정된다)
    const offSeen = await P.ev(`MYS.room.settings().includeAbstain===false&&MYS.room.settings().bet===${J(text)}`);
    await D.tapName(P, 'res.bet.ab', 500);                                  // 다시 켠다
    await D.tapName(P, 'res.betdone', 700);
    const closed = await P.ev(`!document.querySelector('.mys-s-betsheet')`);
    return { chk, st0, offSeen, closed };
  };
  const expectForfeit = (rows, n, np, ab = true) => {          // 감독 규칙을 시험이 다시 적은 것(코드와 독립)
    if (n < 2) return { ids: [], reason: 'solo' };
    const K = Math.min(3, Math.max(1, Math.round(n * 0.25)));
    const rights = rows.filter(r => r[3] && !r[4]), wrongs = rows.filter(r => !r[3] && (!r[4] || ab));
    if (!rights.length) return { ids: [], reason: wrongs.length ? 'allWrong' : 'none', K };
    if (!wrongs.length) { if (np) return { ids: [], reason: 'allRight', K }; const low = Math.min(...rights.map(r => r[5])); return { ids: rights.filter(r => r[5] === low).map(r => r[0]), reason: 'allRight', K }; }
    const sorted = wrongs.slice().sort((a, b) => a[5] - b[5]); const edge = sorted[Math.min(K, sorted.length) - 1][5];
    return { ids: sorted.filter(r => r[5] <= edge).map(r => r[0]), reason: 'normal', K, cap: Math.min(K, sorted.length) };
  };
  const where2 = (P, n) => D.where(P, n).then(w => !!w);
  const phaseOf = (P) => P.ev(`MYS.state.phase`);
  const seedOf = (P) => P.ev(`MYS.state.seed`);
  /* 한 판 더(방장이 결과 화면에서 진짜로 누른다) → 모두 새 판의 수사로 */
  const nextRound = async (host, group, prevSeed) => {
    await RR.reveal(RUNS[host.label]);
    await D.tapName(host, 'res.again', 600);
    await Promise.all(group.map(P => P.wait(`MYS.state.phase==='investigate'&&MYS.state.seed!==${prevSeed}`, 40000)));
    await sleep(600);
  };
  const waitResult = (group, ms) => Promise.all(group.map(P => P.wait(`!!MYS.state.result&&(MYS.state.phase==='reveal'||MYS.state.phase==='result')`, ms || 60000)));
  const resultsEq = async (group) => { const rs = await Promise.all(group.map(resOf)); return { same: rs.every(r => r && J(r) === J(rs[0])), r: rs[0] }; };
  const roundSeed = (await D.st(H)).seed;

  /* ───────── G5 + G4(전원 정답 → 최저점 한 명): 한 판 더 ───────── */
  for (const P of [H, A, B, Lc]) { RUNS[P.label] = RUNS[P.label] || run(P, P.label); await rec(P); }
  const prev1 = { seed: roundSeed, round: T1 };
  /* 늦참자는 결과 화면의 '이번 판이 끝났어요' 를 본다 */
  const lcDone = await Lc.ev(`(document.querySelector('.mys-r-wait:not([hidden])')||{}).innerText||''`);
  ok('G6c', /끝났어요/.test(lcDone), '늦참자 화면: 판이 끝나면 "이번 판이 끝났어요" + 순위 · 방장이 다음 판을 시작할 때까지 기다린다', lcDone.replace(/\s+/g, ' ').slice(0, 100));
  /* R2: 방장이 결과 화면에서 내기를 바꾼다 → 손님 결과 화면의 내기 줄이 따라 바뀐다 · 다음 판에 적용 */
  const guestsBet = (list) => Promise.all(list.map(P => P.ev(`(document.querySelector('.mys-s-fo .bet span')||{}).textContent||''`)));
  const bet0 = await guestsBet([A, B]); const guestEdit = await Promise.all([A, B].map(P => where2(P, 'res.betedit')));
  const e1 = await editBet(H, '피자 쏘기', 'host_ko360');
  await sleep(1500);      // F7: 이미 치른 판의 내기는 방장이 바꿔도 그대로 — 새 값은 다음 판에 적용된다
  const seenNew = await eqAll([A, B, H], `(document.querySelector('.mys-s-fo .bet span')||{}).textContent||''`, 8000);
  const setsAll = await Promise.all([H, A, B, Lc].map(P => P.ev(`JSON.stringify(MYS.room.settings())`)));
  ok('R2a', e1.chk && e1.chk.length === 0 && e1.st0.ab === true && e1.st0.np === false && e1.st0.bet === '커피 쏘기' && e1.offSeen && e1.closed && seenNew.ok && seenNew.v === '커피 쏘기' && bet0.every(t => t === '커피 쏘기') && guestEdit.every(x => !x) && setsAll.every(x => x === setsAll[0]) && JSON.parse(setsAll[0]).includeAbstain === true,
    '결과 화면(방장, 360x780 ko): [내기 바꾸기] → 시트(기본 토글 켜짐/꺼짐 · 현재 내기) → 새 내기 입력·기권 토글 끄고 켜기 → [확인] · 세 화면의 결과 내기 줄은 이미 치른 판 그대로 "커피 쏘기"(다음 판 G5 에서 "피자 쏘기") · 손님에겐 단추 없음 · 네 화면 설정 동일', J({ e1, bet0, guestEdit, seenNew: seenNew.ok ? seenNew.v : seenNew.vals, set: setsAll[0] }));
  await D.snap(A, 'r2_guest_bet_a_en320'); await D.snap(B, 'r2_guest_bet_b_ko');
  await nextRound(H, [H, A, B, Lc], roundSeed);
  const s5 = await Promise.all([H, A, B, Lc].map(D.st));
  const newRound = s5.every(x => J(x.round) === J(s5[0].round) && x.seed === s5[0].seed && x.ent.length === 4);
  const changed = s5[0].seed !== roundSeed && J(s5[0].round) !== J(prev1.round);
  const betKept = await H.ev(`MYS.room.settings().bet`);
  const scoreCarry = await H.ev(`MYS.state.result`);
  ok('G5', newRound && changed && betKept === '피자 쏘기' && scoreCarry === null && s5[3].ent.includes(s5[3].pid), '한 판 더 → 새 시드·새 구성(범인/자리/가림막) · 4명(늦참자 합류) · 점수는 판마다 새로(누적 없음) · 결과 화면에서 바꾼 내기 문구가 다음 판에 적용', J({ seed: s5[0].seed, c: s5[0].round.c, prevC: prev1.round.c, bet: betKept, ent: s5[0].ent.length }));
  /* 전원 정답: H 4단계 · A 3단계 · L 2단계 · B 1단계(최저) */
  const LV = { H: 4, A: 3, L: 2, B: 1 };
  for (const P of [H, A, B, Lc]) await submitAs(P, LV[P.label]);
  await waitResult([H, A, B, Lc]);
  await sleep(500);
  let rr = await resultsEq([H, A, B, Lc]);
  let ex = expectForfeit(rr.r.rows, 4, false, true);
  ok('G4b', rr.same && J(rr.r.fo.ids) === J(ex.ids) && ex.ids.length === 1 && rr.r.fo.reason === 'allRight' && rr.r.rows.find(r => r[0] === pidOf.B)[6] === true, '전원 정답 → 총점이 가장 낮은 한 명(B)만 벌칙 · 네 화면 같음', J({ fo: rr.r.fo, exp: ex, rows: rr.r.rows.map(r => r[1] + ':' + r[5]) }));
  for (const P of [H, A, B, Lc]) { await P.ev(`var b=document.querySelector('.mys-s-resb'); if(b) b.scrollTop=0; 1`); }
  await RR.reveal(RUNS.A); await RR.reveal(RUNS.B); await RR.reveal(RUNS.L); await RR.reveal(RUNS.H);
  await D.snap(H, 'g12_result_allright_host_ko'); await D.snap(A, 'g12_result_allright_a_en320'); await D.snap(Lc, 'g12_result_allright_l_ko320');
  for (const P of [H, A, Lc]) await audit(RUNS[P.label], 'result-allright');
  const seed2 = s5[0].seed;

  /* ───────── G4: 전원 정답 + '벌칙 없음' 토글 ───────── */
  await H.ev(`MYS.room.setSettings({noPenaltyIfAllRight:true})`);
  await D.tapName(H, 'res.again', 600);
  await Promise.all([H, A, B, Lc].map(P => P.wait(`MYS.state.phase==='investigate'&&MYS.state.seed!==${seed2}`, 40000)));
  const seed3 = await seedOf(H);
  for (const P of [H, A, B, Lc]) await submitAs(P, LV[P.label]);
  await waitResult([H, A, B, Lc]); await sleep(500);
  rr = await resultsEq([H, A, B, Lc]); ex = expectForfeit(rr.r.rows, 4, true, true);
  ok('G4c', rr.same && rr.r.fo.ids.length === 0 && rr.r.fo.reason === 'allRight', '전원 정답 + "전원 정답이면 벌칙 없음" 켬 → 벌칙 없음', J(rr.r.fo));
  await RR.reveal(RUNS.H);
  await D.snap(H, 'g12_result_nopenalty_host');
  await H.ev(`MYS.room.setSettings({noPenaltyIfAllRight:false})`);

  /* ───────── G4: 전원 오답 → 범인이 달아났어요 ───────── */
  await D.tapName(H, 'res.again', 600);
  await Promise.all([H, A, B, Lc].map(P => P.wait(`MYS.state.phase==='investigate'&&MYS.state.seed!==${seed3}`, 40000)));
  const seed4 = await seedOf(H);
  for (const P of [H, A, B, Lc]) await submitAs(P, 'wrong');
  await waitResult([H, A, B, Lc]); await sleep(500);
  rr = await resultsEq([H, A, B, Lc]);
  for (const P of [A, B, Lc]) await RR.reveal(RUNS[P.label]); await RR.reveal(RUNS.H);
  const esc = await Promise.all([H, A, B, Lc].map(P => P.ev(`(document.querySelector('.mys-s-res .esc, .esc')||{}).textContent||''`)));
  ok('G4d', rr.same && rr.r.fo.ids.length === 0 && rr.r.fo.reason === 'allWrong' && esc.every(t => t.length > 3), '전원 오답 → 벌칙 없음 + "범인이 달아났어요" 자막(네 화면)', J({ fo: rr.r.fo, esc }));
  await D.snap(H, 'g12_result_escaped_host_ko'); await D.snap(A, 'g12_result_escaped_a_en320');
  await audit(RUNS.A, 'result-escaped'); await audit(RUNS.H, 'result-escaped');

  /* ───────── G4: 오답 동점 → 추첨, 모든 화면이 같은 사람 ───────── */
  await D.tapName(H, 'res.again', 600);
  await Promise.all([H, A, B, Lc].map(P => P.wait(`MYS.state.phase==='investigate'&&MYS.state.seed!==${seed4}`, 40000)));
  const seed5 = await seedOf(H);
  const LV5 = { A: 4, H: 'wrong', B: 'wrong', L: 'wrong' };
  for (const P of [H, A, B, Lc]) await submitAs(P, LV5[P.label]);
  await waitResult([H, A, B, Lc]); await sleep(500);
  rr = await resultsEq([H, A, B, Lc]); ex = expectForfeit(rr.r.rows, 4, false, true);
  const wrongSet = rr.r.rows.filter(r => !r[3]).map(r => r[0]);
  ok('G4e', rr.same && rr.r.fo.ids.length === 1 && wrongSet.includes(rr.r.fo.ids[0]) && !rr.r.rows.find(r => r[0] === pidOf.A)[6] && rr.r.fo.drawn !== false, '오답 셋이 같은 0점(동점) → 추첨으로 한 명 · 정답자 A 는 안 걸림 · 네 화면이 같은 사람', J({ fo: rr.r.fo, wrongSet: wrongSet.length }));
  for (const P of [A, B, Lc]) await RR.reveal(RUNS[P.label]); await RR.reveal(RUNS.H);
  await D.snap(H, 'g12_result_tie_host_ko'); await D.snap(B, 'g12_result_tie_b_ko'); await D.snap(A, 'g12_result_tie_a_en320');

  /* ───────── G9: 방장이 수사 중에 탭을 닫는다 → 다른 화면이 방장을 이어받고 판은 끝까지 간다 ───────── */
  await D.tapName(H, 'res.again', 600);
  await Promise.all([H, A, B, Lc].map(P => P.wait(`MYS.state.phase==='investigate'&&MYS.state.seed!==${seed5}`, 40000)));
  const seed6 = await seedOf(H);
  await sleep(1500);
  const tClose = Date.now();
  await H.close(); try { await E.disposeContext(H.ctx); } catch (e) { /* 무시 */ }
  const survivors = [A, B, Lc];
  /* 방장이 없는 동안(승계 전)에 셋이 모두 제출한다 — 죽은 방장에게 보낸 제출이 승계 뒤 새 방장에게 다시 도착해야 한다 */
  const LV6 = { A: 4, B: 'wrong', L: 3 };
  await sleep(1200);
  for (const P of survivors) await submitAs(P, LV6[P.label]);
  let newHost = null;
  for (let i = 0; i < 400 && !newHost; i++) {
    for (const P of survivors) if (await P.ev(`MYS.room.isHost()`).catch(() => false)) { newHost = P; break; }
    if (!newHost) await sleep(250);
  }
  const takeoverS = (Date.now() - tClose) / 1000;
  ok('G9a', !!newHost, '방장이 탭을 닫음 → 다른 화면이 방장을 이어받는다', J({ newHost: newHost && newHost.label, afterSec: takeoverS }));
  await sleep(1500);
  const tSub = tClose;
  await waitResult(survivors, 90000);
  const endS = (Date.now() - tSub) / 1000;
  await sleep(500);
  rr = await resultsEq(survivors);
  const r6 = rr.r;
  ex = expectForfeit(r6.rows, r6.rows.length, false, true);
  ok('G9b', rr.same && r6.rows.length === 4 && r6.rows.filter(r => r[4]).length === 1 && r6.fo.ids.length === 1 && [pidOf.B, pidOf.H].includes(r6.fo.ids[0]) && r6.fo.reason === 'normal', '방장 이탈 판(승계 전에 낸 제출 포함): 남은 셋의 제출이 모두 반영 · 이탈한 방장은 기권(= 오답, 기본) → B(오답)·H(기권) 0점 동률 추첨 한 명 · 결과·벌칙이 세 화면에서 같다', J({ endAfterCloseSec: endS, fo: r6.fo, rows: r6.rows.map(r => r[1] + ':' + r[5] + (r[4] ? '(기권)' : '')) }));
  await D.snap(A, 'g9_result_a_en320'); await D.snap(B, 'g9_result_b_ko');
  /* 다음 판을 새 방장이 시작할 수 있다 */
  RUNS[newHost.label] = RUNS[newHost.label] || run(newHost, newHost.label);
  const others = survivors.filter(P => P !== newHost);
  await RR.reveal(RUNS[newHost.label]);
  for (const P of others) { RUNS[P.label] = RUNS[P.label] || run(P, P.label); await RR.reveal(RUNS[P.label]); }
  const hasAgain = await where2(newHost, 'res.again');
  const guestNote = await Promise.all(others.map(P => P.ev(`(document.querySelector('.mys-s-resf .mys-s-note')||{}).textContent||''`)));
  /* R2 두 번째 확인: 새 방장(320 폭)도 같은 시트를 쓴다 — 글자 넘침·화면 밖·작은 단추 없음 */
  const e2 = await editBet(newHost, newHost.dev.lang === 'en' ? 'Buy lunch' : '점심 쏘기', 'newhost_' + newHost.dev.lang + newHost.dev.w);
  ok('R2b', e2.chk && e2.chk.length === 0 && e2.offSeen && e2.closed, '새 방장(' + newHost.dev.w + 'px ' + newHost.dev.lang + '): 같은 시트로 내기 변경 · 넘침·잘림·작은 단추 없음', J(e2));
  await D.tapName(newHost, 'res.again', 600);
  await Promise.all(survivors.map(P => P.wait(`MYS.state.phase==='investigate'&&MYS.state.seed!==${seed6}`, 40000)));
  const s9 = await Promise.all(survivors.map(D.st));
  ok('G9c', hasAgain && guestNote.every(t => t.length > 2) && s9.every(x => x.ent.length === 3 && J(x.round) === J(s9[0].round)), '새 방장 화면에만 [한 판 더] · 게스트는 "방장이 다음 판을" 안내 · 새 방장이 3명으로 다음 판을 시작', J({ ent: s9[0].ent.length, guestNote }));

  /* ───────── G10: 망 장애(지연 800ms + 손실 20%) 1분 — 아무도 안 멈추고 제출은 한 번씩만 ───────── */
  const ack0 = await Promise.all(survivors.map(P => P.ev(`MYS.bus.count('submit:ack')`)));
  relay.resetStats();
  relay.setFault({ lat: [800, 800], loss: 0.2 });
  const tFault = Date.now();
  const seed7 = await seedOf(newHost);
  const LV7 = { A: 4, B: 3, L: 2 };
  await sleep(3000);
  for (const P of survivors) await submitAs(P, LV7[P.label]);
  let done10 = true;
  try { await waitResult(survivors, 100000); } catch (e) { done10 = false; }
  const tDone = (Date.now() - tFault) / 1000;
  const snF = relay.snapshot();
  const left = 60000 - (Date.now() - tFault);
  if (left > 0) await sleep(left);                         // 장애는 꼬박 1분 유지
  relay.setFault({});
  await sleep(2000);
  rr = await resultsEq(survivors);
  const acks = (await Promise.all(survivors.map(P => P.ev(`MYS.bus.count('submit:ack')`)))).map((n, i) => n - ack0[i]);
  const ids10 = rr.r.rows.map(r => r[0]), live10 = rr.r.rows.filter(r => !r[4]);
  ok('G10', done10 && rr.same && rr.r.rows.length === 3 && acks.every(n => n <= 1) && live10.length === 3 && new Set(ids10).size === ids10.length && J(rr.r.fo.ids) === J(expectForfeit(rr.r.rows, 4, false, true).ids),
    '지연 800ms·손실 20% 1분: 세 화면 모두 결과에 도착 · 제출은 한 번씩(ack 1회 이하 — 결과가 먼저 오면 늦은 ack 는 필요 없음 · 결과 행 중복 없음) · 같은 결과·벌칙', J({ doneAfterSec: tDone, acks, drops: snF.drops, dropsByE: snF.dropsByE, fo: rr.r.fo }));
  console.log('G10 relay byEvent', J(Object.fromEntries(Object.entries(snF.byEvent).map(([k, v]) => [k, v.n + '/' + v.bill]))));
  await RR.reveal(RUNS[newHost.label]);
  await D.snap(newHost, 'g10_result_after_fault');


  /* ───────── G13 (E1): 수사 중 방을 나간 사람 — 결과 표와 벌칙 줄에 '(나감)' 꼬리표, 이름은 그대로 ───────── */
  {
    const seed10 = await seedOf(newHost);
    await D.tapName(newHost, 'res.again', 600);
    await Promise.all(survivors.map(P => P.wait(`MYS.state.phase==='investigate'&&MYS.state.seed!==${seed10}`, 40000)));
    const stayers = survivors.filter(P => P !== newHost);
    const leaver = stayers[0], stay = stayers[1], remain = [newHost, stay];
    await sleep(1200);
    await leaver.ev(`MYS.room.room().leave()`);       // 사이트 방 알약의 '나가기' 와 같은 호출
    await sleep(2500);
    await submitAs(newHost, 4); await submitAs(stay, 3);
    await waitResult(remain, 90000);
    for (const P of remain) { RUNS[P.label] = RUNS[P.label] || run(P, P.label); await RR.reveal(RUNS[P.label]); }
    await sleep(600);
    const view = (P) => P.ev(`JSON.stringify({rows:MYS.state.result.rows.filter(function(r){return r.left}).map(function(r){return [r.pid,r.name,r.forfeit,r.abstain]}),
      rank:[].map.call(document.querySelectorAll('.mys-s-rank li.fo .nm'),function(e){return e.textContent}),
      chips:[].map.call(document.querySelectorAll('.mys-s-fo .pay .who'),function(e){return e.textContent}),
      why:(document.querySelector('.mys-s-fo .why')||{}).textContent||'',
      all:[].map.call(document.querySelectorAll('.mys-s-rank li .nm'),function(e){return e.textContent})})`).then(JSON.parse);
    const vs = await Promise.all(remain.map(view));
    const tagRe = /\((나감|left)\)/;
    ok('G13', vs.every(v => v.rows.length === 1 && v.rows[0][1] && v.rows[0][2] && v.rows[0][3] && v.rank.length === 1 && tagRe.test(v.rank[0]) && v.chips.length === 1 && tagRe.test(v.chips[0]) && v.chips[0].startsWith(v.rows[0][1]) && /안 고르면|No pick/.test(v.why) && v.all.filter(x => tagRe.test(x)).length === 1),
      '수사 중 방을 나간 사람: 남은 두 화면의 순위표·벌칙 줄에 이름 + "(나감)/(left)" · 규칙대로 기권(오답)으로 걸림 · 이유 줄은 "안 고르면 오답" · 남은 사람에겐 꼬리표 없음', J(vs));
    await D.snap(newHost, 'g13_left_result_' + newHost.dev.lang); await D.snap(stay, 'g13_left_result_' + stay.dev.lang);
  }

  /* ───────── G12: 화면 점검 종합 ───────── */
  const bad = dfails.filter(f => !/^G\d/.test(f));
  ok('G12', bad.length === 0, '화면 점검(360x780·320x568, ko·en): 로비·수사 상단 바·"다른 사람을 기다려요"·결과(벌칙)·늦참 대기·전원 오답·동점 — 겹침·잘림·밖으로 나감·누르기 작음 없음', J(bad.slice(0, 8)));
  /* ───────── G14: 방장 내기 입력 — 치는 도중 손님 합류·설정 에코가 와도 키보드 초점 유지(새 방) ───────── */
  await betFocusCheck({ L, E, dev, url, MT, ok });
}
} catch (e) { console.log('ERROR', e && e.stack || e); ok('GX', false, 'exception', String(e && e.message || e)); }
finally {
  for (const P of pages) console.log(P.label, 'errors:', errs(P).slice(0, 4).join(' || '));
  await E.stop(); await relay.stop();
}
const f = L.R.rows.filter(r => !r.pass).length;
console.log('\n' + L.R.rows.length + ' checks · ' + f + ' fail');
process.exit(f ? 1 : 0);
