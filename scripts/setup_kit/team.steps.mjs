/* 팀 뽑기 첫 판 — 진짜 터치·마우스·키보드로 처음부터 끝까지.
     ONLY=1 node scripts/frontier/shot.mjs scripts/setup_kit/team.steps.mjs --timeout 90      (1 폰 · 2 PC · 3 공유 링크·이상한 이름 · 4 접근: 저장된 명단) */
const ONLY=(process.env.ONLY||'1,2,3,4').split(',');
export default async function(p){
  await p.cdp('Network.enable');await p.cdp('Network.setBlockedURLs',{urls:['*googletagmanager*','*googlesyndication*','*google-analytics*','*kakaocdn*','*kakao.com*','*doubleclick*']});
  let bad=0;const ok=(c,m,x)=>{if(!c)bad++;console.log((c?'  ok   ':'  FAIL ')+m+(x!==undefined?' — '+JSON.stringify(x):''))};
  const open=(url,w,h,mobile,storage)=>p.open(url,{w,h,dpr:1,mobile,clear:storage!=='keep',storage:storage==='keep'?undefined:Object.assign({luckyplz_lang:'ko'},storage),settle:900});
  let mob=true;
  const at=q=>p.eval(`(()=>{const e=document.querySelector(${JSON.stringify(q)});if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);return [x,y,!!t&&(t===e||e.contains(t)||t.contains(e)),t&&(t.id||t.className)]})()`);
  const press=async q=>{const c=await at(q);if(!c){ok(false,'없음 '+q);return}if(!c[2])ok(false,'가려져 있다 '+q,c[3]);if(mob)await p.tap(c[0],c[1]);else{await p.mouse(c[0],c[1]);await p.mouse(c[0],c[1],'mousePressed');await p.mouse(c[0],c[1],'mouseReleased')}await p.sleep(120)};
  const type=s=>p.cdp('Input.insertText',{text:s}).then(()=>p.sleep(50));
  const key=async(k,vk,mod)=>{await p.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:k,code:k,windowsVirtualKeyCode:vk,modifiers:mod||0,...(vk===13&&!mod?{text:'\r',unmodifiedText:'\r'}:{})});await p.cdp('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k,windowsVirtualKeyCode:vk,modifiers:mod||0});await p.sleep(80)};
  const E=js=>p.eval(js),names=()=>E(`NM.names().map(x=>x.name||x)`),members=()=>E(`teamResults.flat().map(m=>m.name).sort()`);
  /* 손잡이를 손가락(또는 마우스)으로 한 바퀴 — 원을 따라 움직인다 */
  const turn=async()=>{await p.waitFor(`TD._dial().wait`,9000);await p.sleep(250);const d=await E('TD._dial()'),R=d.r*.7,pt=a=>[d.x+Math.cos(a)*R,d.y+Math.sin(a)*R],a0=-Math.PI/2;
    const mv=async(t,a)=>{const [x,y]=pt(a);if(mob)await p.cdp('Input.dispatchTouchEvent',{type:t==='down'?'touchStart':t==='up'?'touchEnd':'touchMove',touchPoints:t==='up'?[]:[{x,y}]});else await p.mouse(x,y,t==='down'?'mousePressed':t==='up'?'mouseReleased':'mouseMoved',t==='move')};
    await mv('down',a0);for(let i=1;i<=14;i++){await mv('move',a0+i*Math.PI*2/14);await p.sleep(16);if(await E(`TD.phase!=='crank'`))break}await mv('up',a0);for(let i=0;i<14&&await E(`TD.phase==='crank'&&TD._dial().wait`);i++)await p.sleep(50);return E('TD.phase')}   /* 캡슐이 가라앉는 0.34초를 기다린다. 저절로 도는 건 1.1초 뒤라 이 안에 넘어가면 손이 한 것 */;
  if(ONLY.includes('1')){mob=true;console.log('1 폰 — 이름 넣고 손으로 돌려 끝까지');
    await open('/games/team/',390,844,true);
    ok(await E(`getComputedStyle(document.getElementById('setupWrap')).display!=='none'`),'첫 화면이 바로 설정 화면');
    await press('.st-add input');await type('민수');await key('Enter',13);await type('지영');await key('Enter',13);ok(await E(`document.activeElement===document.querySelector('.st-add input')`),'Enter 뒤에도 입력칸에 머문다');
    await type('철수, 영희 하늘\n바다');await press('.st-add button');ok(true,'명단',await names());
    await press('.st-chips .st-chip:nth-child(2) .st-x');const n1=await names();ok(!n1.includes('지영')&&n1.includes('민수'),'누른 사람만 빠진다',n1);
    await press('.st-toast button');ok((await names()).includes('지영'),'되돌리기',await names());
    await press('[data-tc="3"]');ok(await E(`teamCount===3&&document.getElementById('setupSum').textContent`),'요약',await E(`document.getElementById('setupSum').textContent`));
    const want=(await names()).slice().sort();
    await press('#startBtn');ok(await E('TD.running'),'기계가 돈다');
    ok((await turn())!=='crank','손으로 돌리면 캡슐이 나온다');await p.waitFor('TD.landed>=1',9000);ok(true,'첫 사람이 판에 적힌다');
    const ph2=await turn();ok(ph2!=='crank','두 번째도 손으로',ph2);
    await p.waitFor('TD.landed>=3',16000);ok(true,'안 돌리고 있으면 저절로 이어진다');
    await press('.tg-skip');await p.waitFor(`document.getElementById('resultScreen').style.display==='flex'`,6000);await p.sleep(700);
    const got=await members();ok(JSON.stringify(got)===JSON.stringify(want),'모두 한 번씩 뽑혔다',got);ok(await E(`teamResults.length===3&&Math.max(...teamResults.map(t=>t.length))-Math.min(...teamResults.map(t=>t.length))<=1`),'팀 인원이 고르다');
    await press('#againBtn');ok(await E(`TD.running&&document.getElementById('resultScreen').style.display==='none'`),'다시 뽑기 = 같은 명단으로 바로');
    await press('.tg-skip');await p.waitFor(`document.getElementById('resultScreen').style.display==='flex'`,6000);await p.sleep(600);
    await press('#replayBtn');ok(await E(`getComputedStyle(document.getElementById('setupWrap')).display!=='none'`)&&(await names()).length===want.length,'명단 바꾸기 = 명단이 그대로');}
  if(ONLY.includes('2')){mob=false;console.log('2 PC — 마우스·키보드');
    await open('/games/team/',1280,800,false);
    await press('.st-add input');await type('A, B, C, D, E, F, G');await key('Enter',13);ok((await names()).length===7,'7명',await names());
    await press('[data-split="size"]');await press('[data-ts="2"]');ok(await E('teamCount===4'),'2명씩 = 4팀');
    await press('[data-bal="balanced"]');await press('.st-chips .st-chip:nth-child(1) .tier-btn');await press('.st-chips .st-chip:nth-child(2) .tier-btn');ok(await E(`NM.rows().filter(r=>rowTier(r)===1).length===2`),'별 셋 두 명');
    await key('Enter',13,2);ok(await E('TD.running'),'Ctrl+Enter 로 시작');
    ok((await turn())!=='crank','마우스로 손잡이');await p.waitFor('TD.landed>=1',9000);
    await press('.tg-skip');await p.waitFor(`document.getElementById('resultScreen').style.display==='flex'`,6000);
    ok(await E(`teamResults.every(t=>t.filter(m=>m.tier===1).length<=1)`),'별 셋 둘이 다른 팀');}
  if(ONLY.includes('3')){mob=true;console.log('3 이상한 이름 · 공유 링크');
    await open('/games/team/',390,844,true);
    const evil='<img src=x onerror=window.__x=1>';await E(`NM.set([${JSON.stringify(evil)},'"q\\'','a&b','아주아주아주긴이름입니다열여섯자','😀😀','x'])`);
    await press('#startBtn');await p.sleep(400);await press('.tg-skip');await p.waitFor(`document.getElementById('resultScreen').style.display==='flex'`,6000);await p.sleep(500);
    ok(!(await E('window.__x')),'이름 속 태그가 실행되지 않는다');ok(await E(`document.getElementById('resultContent').scrollWidth<=document.getElementById('resultContent').clientWidth+1`),'긴 이름이 넘치지 않는다');
    const url=await E('window._su||encodeResultUrl()'),m=await members();
    await open(url.replace(/^https?:\/\/[^/]+/,''),390,844,true);await p.sleep(500);
    ok(await E(`document.getElementById('resultScreen').style.display==='flex'`),'공유 링크 = 결과가 바로 보인다');ok(JSON.stringify(await members())===JSON.stringify(m),'이름이 같다',await members());ok(!(await E('window.__x')),'링크 속 태그도 실행되지 않는다');
    await press('#replayBtn');ok(await E(`getComputedStyle(document.getElementById('setupWrap')).display!=='none'`),'나도 해 보기 → 설정 화면');}
  if(ONLY.includes('4')){mob=true;console.log('4 다시 온 사람');
    await open('/games/team/',360,740,true);await E(`NM.set(['가','나','다','라'])`);await press('#startBtn');await p.sleep(300);await press('.tg-skip');await p.waitFor(`document.getElementById('resultScreen').style.display==='flex'`,6000);
    await open('/games/team/',360,740,true,'keep');const c=await E(`document.querySelectorAll('#presetsMount .lp-preset-chip').length`);ok(c>=1,'최근 명단 단추',c);
    await press('#presetsMount .lp-preset-chip');ok((await names()).length===4,'한 번에 불러오기',await names());
    await press('.st-hero canvas');await p.sleep(300);ok(await E('HERO.busy'),'기계를 건드리면 흔들린다');}
  if(p.errors.length){bad++;console.log('페이지 오류',p.errors.slice(0,6))}
  console.log(bad?'실패 '+bad:'전부 통과');if(bad)process.exitCode=1;
}
