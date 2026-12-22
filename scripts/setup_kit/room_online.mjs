/* 설정 화면 + 방(Rooms v2 추첨 게임) — 진짜 페이지 3장, 로컬 릴레이(운영 백엔드에 붙지 않는다).
     G=team node scripts/setup_kit/room_online.mjs        (G=team|roulette|dice|ladder|lots · SHOT=<폴더> 이면 화면 저장)
   본다: 단추로 방 만들기 → 링크 참가 2명 → 설정이 손님 화면에 그대로 · 손님은 읽기만 → 방장 시작 = 셋 다 같은 결과 → 다시. 방에 들어가도 시작 단추 자리는 그대로. */
import fs from 'node:fs';import path from 'node:path';
const WT=new URL('../mp/',import.meta.url).href;
const {startRelay}=await import(WT+'relay.mjs');const {Edge,sleep,ok,R}=await import(WT+'h.mjs');const {gamePage,eqAll}=await import(WT+'turn_h.mjs');
const G=process.env.G||'team',OUT=process.env.SHOT||null;
const relay=await startRelay({port:+(process.env.PORT||8697)}),E=new Edge(relay.base);await E.start();
const shot=async(P,n)=>{if(!OUT)return;const r=await P.c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(OUT,'rm_'+G+'_'+n+'.png'),Buffer.from(r.data,'base64'))};
async function mk(label,nick,lang,w,h,m=true){const P=await gamePage(E,label,{nick,lang});await P.c.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:m});await P.c.send('Emulation.setTouchEmulationEnabled',{enabled:m,maxTouchPoints:5});
  P.tap=async q=>{const c=await P.ev(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(q)})].find(x=>x.getClientRects().length);if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);return{x,y,hit:!!t&&(e.contains(t)||t.contains(e)),by:t&&(t.id||t.className)+''}})()`);
    if(!c)throw new Error(label+' 없음 '+q);if(!c.hit)ok('X',false,label+' 가려짐 '+q,c.by);const pt=[{x:c.x,y:c.y}];if(m){await P.c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt});await P.c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}else{for(const t of ['mousePressed','mouseReleased'])await P.c.send('Input.dispatchMouseEvent',{type:t,x:c.x,y:c.y,button:'left',buttons:t==='mousePressed'?1:0,clickCount:1})}await sleep(150)};return P}
const rect=(P,q)=>P.ev(`(()=>{const e=document.querySelector(${JSON.stringify(q)});const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round).join()})()`);
const errs=P=>P.exc.concat(P.log.filter(l=>/^error/.test(l)&&!/supabase\.co|favicon|ERR_|net::|404|Failed to load resource/i.test(l)));
let all=[];const dog=setTimeout(async()=>{console.log('전체 시간 초과');await E.stop();process.exit(3)},+(process.env.LIMIT||100)*1000);dog.unref();
try{
  const H=await mk('H','하나','ko',390,844);await H.nav('/games/'+G+'/index.html');await H.wait('!!window.LPV2&&!!document.querySelector(".st-lang")',20000);await sleep(500);
  const r0=await rect(H,'#startBtn'),g0=await rect(H,'[data-st-room]');
  if(await H.ev(`!!document.querySelector('.st-add input')`)){await H.tap('.st-add input');await H.c.send('Input.insertText',{text:'민수, 지영, 철수, 영희'});await H.tap('.st-add button')}
  await H.tap('[data-st-room]');await H.wait(`!!document.querySelector('.lpr-sheet .lpr-btn.go')`,20000);await sleep(300);await shot(H,'1create');
  await H.tap('.lpr-sheet .lpr-btn.go');await H.wait('LPV2._v.room&&LPV2._v.room.isHost',20000);await sleep(900);await shot(H,'2invite');
  const m=/\/r\/([0-9A-Z]{6})(?:\?[^#]*)?(#.*)$/.exec(await H.ev('LPV2._v.room.inviteUrl()'));ok('R1',!!m,'단추로 방 만들기 → 초대 링크');
  await H.ev(`document.querySelectorAll('.lpr-bd').forEach(e=>e.click())`);await H.ev(`[...document.querySelectorAll('.lpr-sheet [aria-label]')].filter(b=>/닫|Close|✕/.test(b.getAttribute('aria-label')+b.textContent)).forEach(b=>b.click())`);await sleep(500);
  const url='/games/'+G+'/index.html?r='+m[1]+m[2];
  const A=await mk('A','Bob','en',390,844),B=await mk('B','さくら','ja',1280,800,false);
  await Promise.all([A,B].map(async P=>{await P.nav(url);await P.wait('window.LPV2&&LPV2._v.room&&LPV2.guest()',30000)}));all=[H,A,B];
  let q=await eqAll(all,`LPV2._v.room.roster().map(m=>m.n).sort().join(',')`,15000);ok('R2',q.ok,'링크로 두 명 참가 · 명단 같다',q.ok?q.v:q.vals);await sleep(500);
  const r1=await rect(H,'#startBtn'),g1=await rect(H,'[data-st-room]');ok('R3',r0===r1&&g0===g1,'방에 들어가도 시작·초대 단추 자리 그대로',{r0,r1,g0,g1});
  ok('R4',await H.ev(`!!document.querySelector('.st-room .lpr-strip')`),'명단 띠가 시작 줄 위 칸에 있다');
  q=await eqAll(all,`JSON.stringify(LPV2._v.G.params())`,12000);ok('R5',q.ok,'손님 설정 = 방장 설정',q.ok?q.v.slice(0,150):q.vals);
  ok('R6',await A.ev(`getComputedStyle(document.getElementById('startBtn')).display==='none'&&getComputedStyle(document.querySelector('.st-wait')).display!=='none'`),'손님: 시작 대신 기다림 안내');
  await shot(H,'3host');await shot(A,'3guest');await shot(B,'3guest_pc');
  await H.tap('#startBtn');q=await eqAll(all,`JSON.stringify(Object.values(LPV2._v.dbg.res).slice(-1)[0]||'')+Object.keys(LPV2._v.dbg.res).length`,25000);ok('R7',q.ok&&!/^""/.test(q.v),'세 화면 결과가 같다',q.ok?q.v.slice(0,120):q.vals);
  await sleep(3500);await shot(H,'4play_host');await shot(A,'4play_guest');await shot(B,'4play_pc');
  if(process.env.END!=='0'){await Promise.all(all.map(P=>P.wait('LPV2._v.cur&&LPV2._v.cur.ended',60000)));await sleep(900);ok('R8',true,'셋 다 결과 화면까지');await shot(H,'5res_host');await shot(A,'5res_guest')}
  for(const P of all){const e=errs(P);ok('ERR',!e.length,P.label+' 페이지 오류 없음',e.slice(0,3))}
}catch(e){console.log('중단',e&&e.message);ok('ERR',false,'중단');for(const P of all)console.log(P.label,JSON.stringify(await P.ev('LPV2._v.dbg.events.slice(-10)').catch(()=>0)))}
finally{await E.stop();await relay.stop()}
const f=R.rows.filter(r=>!r.pass).length;console.log(R.rows.length+' checks · '+f+' fail');process.exit(f?1:0);
