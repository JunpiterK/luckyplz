/* 버거 셰프 — 언어 × 화면마다 ①윗줄 제목 ②시작 카드 ③결과 카드(비로그인 첫 기록 · 로그인 신기록 · 로그인 경고 글)가 칸 안에 다 드는지 잰다.
   node scripts/firstplay/fit_burger.mjs <칸>      LS=ko,en,ja,zh,es,pt  VP=320x568,360x640,390x844  SHOT=<사진 폴더>  BASE=http://127.0.0.1:8080
   ★ 가 붙으면 잘리거나 겹친 것. 화면마다 페이지를 한 번만 열고 말만 바꿔 가며 잰다(언어 여섯 × 화면 셋에 약 30초, 바쁜 컴퓨터는 LIMIT=170). */
import { mkdirSync } from 'node:fs'; import { attach, sleep } from './attach.mjs';
const base = process.env.BASE || 'http://127.0.0.1:8080', LS = (process.env.LS || 'ko,en,ja,zh,es,pt').split(','), VP = (process.env.VP || '320x568,360x640,390x844').split(',');
const SHOT = process.env.SHOT; if (SHOT) mkdirSync(SHOT, { recursive: true });
/* 제목이 몇 줄인지 · 옆 단추와 겹치는지 */
const TITLE = `(()=>{const h=document.querySelector('.topbar h1'),r=document.createRange();r.selectNodeContents(h);const hid=getComputedStyle(h).visibility==='hidden',tops=[...new Set([...r.getClientRects()].filter(x=>x.width>1).map(x=>Math.round(x.top/4)))],q=r.getBoundingClientRect();
const over=!hid&&[...document.querySelectorAll('.topbar a,.topbar button')].filter(e=>e.offsetWidth).some(e=>{const c=e.getBoundingClientRect();return c.x<q.right-1&&c.right>q.x+1});return (h.className||'t0')+' '+(hid?'감춤':tops.length+'줄'+(tops.length>2?' ★세 줄':''))+(over?' ★겹침':'')+(document.documentElement.scrollWidth>innerWidth?' ★가로넘침':'')})()`;
/* 카드 안의 글·단추가 카드와 화면을 벗어나는지 · 글자가 제 칸을 넘치는지 */
const CARD = `(()=>{const o=document.getElementById('overlay'),q=o.getBoundingClientRect(),bad=[...o.querySelectorAll('button,p,h2,.go-stats,.score-big')].filter(e=>e.offsetWidth).filter(e=>{const b=e.getBoundingClientRect();return b.top<q.top-1||b.bottom>q.bottom+1||b.left<q.left-1||b.right>q.right+1||b.bottom>innerHeight+1}).map(e=>e.id||e.className||e.tagName);
const cut=[...o.querySelectorAll('*')].filter(e=>e.children.length===0&&e.offsetWidth&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline').map(e=>e.textContent.slice(0,16));const k=[...o.children].filter(e=>e.offsetHeight),used=k.length?Math.round(k[k.length-1].getBoundingClientRect().bottom-k[0].getBoundingClientRect().top):0;
return used+'/'+o.clientHeight+(o.scrollHeight>o.clientHeight?' 넘침'+(o.scrollHeight-o.clientHeight):'')+(bad.length?' ★'+bad:'')+(cut.length?' ★글자 '+cut:'')})()`;
const A = await attach(process.argv[2] || 'fpa'), jobs = [...VP];
async function one() { let vp; while ((vp = jobs.shift())) { const [w, h] = vp.split('x').map(Number), t = await A.tab({ w, h, base, url: '/games/burger/', save: { luckyplz_lang: LS[0] } }), R = {}, f = (L, n) => SHOT ? t.shot(`${SHOT}/${L}-${vp}-${n}.png`) : 0;
  for (const L of LS) { await t.ev(`LpI18n.setLang('${L}')`); await sleep(250); R[L] = { t0: await t.ev(TITLE), start: await t.ev(CARD) }; await f(L, 0); }
  for (const L of LS) { const r = R[L]; await t.ev(`LpI18n.setLang('${L}');startGame()`); await sleep(250); r.t1 = await t.ev(TITLE);
    await t.ev(`localStorage.removeItem('lp_burger_local_best');score=1240;burgersCompleted=7;maxCombo=14;timeLeft=0.01`); await sleep(1300); r.anon = await t.ev(CARD); r.t2 = await t.ev(TITLE); await f(L, 1);
    await t.ev(`$('ovRankCard').className='rank-card';$('ovRankNum').textContent='🌍 #12,345';$('ovRankPct').textContent=tT('rkTop').replace('{p}','12.5')+' · '+tT('rkOf').replace('{n}','98,765');$('ovRankPb').textContent=tT('pbBest');$('ovRankAcct').innerHTML=esc(tT('acctRec'))+'<strong>Player12345678901234</strong>'`); r.login = await t.ev(CARD); await f(L, 2);
    await t.ev(`$('ovRankCard').className='rank-card msg';$('ovRankNum').textContent=tT('rkFail');$('ovRankPct').textContent=tT('rkNet');$('ovRankPb').textContent=tT('rateLimit');$('ovRankAcct').innerHTML=esc(tT('acctSwitch'))+'<strong>Player12345678901234</strong>'`); r.warn = await t.ev(CARD);
    console.log(`${L} ${vp} | 제목 ${r.t0} → 놀이 ${r.t1} → 결과 ${r.t2} | 시작 ${r.start} | 비로그인 ${r.anon} | 로그인 ${r.login} | 경고 ${r.warn}`); }
  if (t.errors.length) console.log('★ 오류 ' + vp + ' ' + t.errors.slice(0, 2)); await t.close(); } }
await Promise.all([one(), one(), one()]); A.end(); process.exit(0);
