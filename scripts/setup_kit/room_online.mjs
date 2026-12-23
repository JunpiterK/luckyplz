/* 설정 화면 + 방(Rooms v2 추첨 게임) — 진짜 페이지 3장, 로컬 릴레이(운영 백엔드에 붙지 않는다).
     G=team node scripts/setup_kit/room_online.mjs        (G=team|roulette|dice|ladder|lots — LPV2 · car-racing|glory-racing|bingo|lotto|balloon — 자체 연결 · SHOT=<폴더> 이면 화면 저장 · LAND=1 가로 전용 게임 · PRE='<JS>' 방 열기 전 설정 · POST='<JS>' 시작 뒤 방장이 할 일 · FULL=1 대기실이 전체 화면인 게임(좌석·준비) · TURN='<단추,단추>' 각자 자기 차례에 켜진 단추를 누른다)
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
/* 셋 다 비어 있지 않고 서로 같아질 때까지 */
async function same(all,q,ms){const t0=Date.now();let v=[];while(Date.now()-t0<ms){v=await Promise.all(all.map(P=>P.ev(q)));if(v[0]&&v.every(x=>x===v[0]))return{ok:true,v:v[0]};await sleep(250)}return{ok:false,vals:v}}
const errs=P=>P.exc.concat(P.log.filter(l=>/^error/.test(l)&&!/supabase\.co|favicon|ERR_|net::|404|Failed to load resource/i.test(l)));
/* 게임마다 방 연결 이름이 다르다 — 여기서 하나로 맞춘다: room() · cfg()(보이는 설정) · res()(끝난 결과, 없으면 '') */
const ST=`window.__st||(window.__st=(()=>{const V=()=>window.LPV2?LPV2._v:(window.__crv2||window.__grv2||window.__bv2||window.__lpv2||{});return{room:()=>V().room,guest:()=>window.LPV2?LPV2.guest():!!(V().room&&!V().room.isHost),
  cfg:()=>window.LPV2?JSON.stringify(LPV2._v.G.params()):V().cfg(),res:()=>window.LPV2?(r=>r.length?JSON.stringify(r[r.length-1])+r.length:'')(Object.values(LPV2._v.dbg.res)):V().res(),ended:()=>window.LPV2?!!(LPV2._v.cur&&LPV2._v.cur.ended):!!V().res()}})())`;
let all=[];const dog=setTimeout(async()=>{console.log('전체 시간 초과');await E.stop();process.exit(3)},+(process.env.LIMIT||100)*1000);dog.unref();
try{
  const H=await mk('H','하나','ko',390,844);await H.nav('/games/'+G+'/index.html');await H.wait(`!!document.querySelector(".st-lang")&&!!(${ST})`,20000);await sleep(500);
  const r0=await rect(H,'#startBtn'),g0=await rect(H,'[data-st-room]');
  if(await H.ev(`!!document.querySelector('.st-add input')`)){await H.tap('.st-add input');await H.c.send('Input.insertText',{text:'민수, 지영, 철수, 영희'});await H.tap('.st-add button')}
  if(process.env.PRE)await H.ev(process.env.PRE);   /* 방을 열기 전에 방장이 바꿔 두는 설정 */
  await H.tap('[data-st-room]');await H.wait(`!!document.querySelector('.lpr-sheet .lpr-btn.go')`,20000);await sleep(300);await shot(H,'1create');
  await H.tap('.lpr-sheet .lpr-btn.go');await H.wait('__st.room()&&__st.room().isHost',20000);await sleep(900);await shot(H,'2invite');
  const m=/\/r\/([0-9A-Z]{6})(?:\?[^#]*)?(#.*)$/.exec(await H.ev('__st.room().inviteUrl()'));ok('R1',!!m,'단추로 방 만들기 → 초대 링크');
  await H.ev(`document.querySelectorAll('.lpr-bd').forEach(e=>e.click())`);await H.ev(`[...document.querySelectorAll('.lpr-sheet [aria-label]')].filter(b=>/닫|Close|✕/.test(b.getAttribute('aria-label')+b.textContent)).forEach(b=>b.click())`);await sleep(500);
  const url='/games/'+G+'/index.html?r='+m[1]+m[2];
  const A=await mk('A','Bob','en',390,844),B=await mk('B','さくら','ja',1280,800,false);
  await Promise.all([A,B].map(async P=>{await P.nav(url);await P.wait(`(${ST}).room()&&__st.guest()`,30000)}));all=[H,A,B];
  let q=await eqAll(all,`__st.room().roster().map(m=>m.n).sort().join(',')`,15000);ok('R2',q.ok,'링크로 두 명 참가 · 명단 같다',q.ok?q.v:q.vals);await sleep(500);
  const r1=await rect(H,'#startBtn'),g1=await rect(H,'[data-st-room]');ok('R3',r0===r1&&g0===g1,'방에 들어가도 시작·초대 단추 자리 그대로',{r0,r1,g0,g1});
  if(!process.env.FULL)ok('R4',await H.ev(`!!document.querySelector('.st-room .lpr-strip')`),'명단 띠가 시작 줄 위 칸에 있다');
  q=await eqAll(all,`__st.cfg()`,12000);ok('R5',q.ok,'손님 설정 = 방장 설정',q.ok?q.v.slice(0,150):q.vals);
  ok('R6',await A.ev(`getComputedStyle(document.getElementById('startBtn')).display==='none'&&getComputedStyle(document.querySelector('.st-wait')).display!=='none'`),'손님: 시작 대신 기다림 안내');
  await shot(H,'3host');await shot(A,'3guest');await shot(B,'3guest_pc');
  if(process.env.LAND)for(const P of [H,A])await P.c.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});   /* 가로 전용 게임 */
  if(process.env.FULL){for(const P of [A,B])await P.tap('.lpr-btn.go');await H.wait(`[...document.querySelectorAll('.lpr-btn.go')].some(b=>b.getClientRects().length&&!b.disabled&&b.getAttribute('aria-disabled')!=='true')`,15000);await H.tap('.lpr-btn.go')}
  else await H.tap('#startBtn');
  if(process.env.TURN){const B=process.env.TURN.split(',');let n=0;const t0=Date.now();await sleep(5000);await shot(H,'4turn_host');await shot(A,'4turn_guest');
    while(Date.now()-t0<(+(process.env.WAIT||25))*1000&&!(await H.ev('__st.res()')))for(const P of all)for(const b of B)if(await P.ev(`(()=>{const e=document.querySelector(${JSON.stringify(b)});return !!e&&!e.disabled&&e.getClientRects().length>0&&!__st.res()})()`)){await P.tap(b);n++;await sleep(350)}
    ok('R6b',n>0,'각자 자기 차례에 눌렀다 → '+n+'번')}
  /* 팀뽑기 눌러서·직접: 방장만 뽑고 셋이 같은 캡슐을 본다. 방장이 쉬면 손님도 기다린다 */
  if(G==='team'&&await H.ev(`drawMode!=='auto'`)){
    const N=await H.ev('NM.names().length||memberCount'),L=()=>Promise.all(all.map(P=>P.ev('TD.running?TD.landed:-1')));let mx=0;
    await Promise.all(all.map(P=>P.wait(`TD.running&&TD._dial()&&TD._dial().wait`,20000)));await shot(H,'4wait_host');await shot(A,'4wait_guest');
    await A.ev(`(()=>{const c=document.querySelector('canvas');document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true}))})()`);await sleep(2500);
    ok('T1',(await L()).every(v=>v===0),'방장이 안 누르면 아무도 안 넘어간다(손님이 눌러도)',await L());
    ok('T2',await A.ev(`!document.querySelector('.tg-auto')||getComputedStyle(document.querySelector('.tg-auto')).display==='none'`),"손님에게는 '자동' 단추가 없다");
    const lag=[];let D=H;for(let i=0;i<N;i++){
      if(process.env.DROP&&i===1){   /* 방장이 나갔다 → 새 방장이 이어서 뽑는다 */
        H.c.send('Page.crash').catch(()=>0);all=[A,B];const t1=Date.now();for(;;){D=null;for(const P of all)if(await P.ev('__st.room()&&__st.room().isHost'))D=P;if(D||Date.now()-t1>60000)break;await sleep(400)}
        ok('T4',!!D,'방장이 나가면 남은 사람이 이어받는다',D&&D.label+' '+(Date.now()-t1)+'ms');if(!D)break}
      await D.wait('TD._dial().wait',20000);const d=await D.ev('TD._dial()'),t0=Date.now();if(D===B)for(const ty of ['mousePressed','mouseReleased'])await D.c.send('Input.dispatchMouseEvent',{type:ty,x:d.x,y:d.y,button:'left',clickCount:1});
      else for(const ty of ['touchStart','touchEnd'])await D.c.send('Input.dispatchTouchEvent',{type:ty,touchPoints:ty==='touchStart'?[{x:d.x,y:d.y}]:[]});
      if(process.env.LATE&&i===1){await A.nav(url);await A.wait(`(${ST}).room()&&__st.guest()`,30000);await A.wait('TD.running',20000)}   /* 두 번째에서 새로고침한 손님이 따라잡는다 */
      if(process.env.SKIP&&i===1){await sleep(400);await H.tap('.tg-skip');break}   /* 방장이 '결과 바로 보기' → 손님도 끝까지 간다 */
      if(i===N-1)break;
      const k=i+1;for(;;){const v=await L();mx=Math.max(mx,Math.max(...v)-Math.min(...v));if(v.every(x=>x===k))break;if(Date.now()-t0>14000){ok('T3',false,(i+1)+'번째에서 갈렸다',v);break}await sleep(60)}lag.push(Date.now()-t0)}
    ok('T3',mx<=1||!!process.env.LATE,'셋이 같은 캡슐을 함께 본다(벌어진 최대 '+mx+'개)',lag)}
  q=await same(all,`__st.res()`,+(process.env.WAIT||25)*1000);ok('R7',q.ok,'세 화면 결과가 같다',q.ok?q.v.slice(0,120):q.vals);
  await sleep(3500);await shot(H,'4play_host');await shot(A,'4play_guest');await shot(B,'4play_pc');
  if(process.env.POST)await H.ev(process.env.POST);   /* 사람이 눌러야 끝나는 게임(제비 공개 등) */
  if(process.env.END!=='0'){await Promise.all(all.map(P=>P.wait('__st.ended()',90000)));await sleep(900);ok('R8',true,'셋 다 결과 화면까지');await shot(H,'5res_host');await shot(A,'5res_guest')}
  for(const P of all){const e=errs(P);ok('ERR',!e.length,P.label+' 페이지 오류 없음',e.slice(0,3))}
}catch(e){console.log('중단',e&&e.message);ok('ERR',false,'중단');for(const P of all)console.log(P.label,JSON.stringify(await P.ev('window.LPV2?LPV2._v.dbg.events.slice(-10):(window.__crv2||window.__grv2||window.__bv2||window.__lpv2||{}).dbg').catch(()=>0)))}
finally{await E.stop();await relay.stop()}
const f=R.rows.filter(r=>!r.pass).length;console.log(R.rows.length+' checks · '+f+' fail');process.exit(f?1:0);
