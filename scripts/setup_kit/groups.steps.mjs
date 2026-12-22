/* 이름 묶음(로그인 없이 이 기기에 저장) — 진짜 누름으로 저장 → 비우기 → 불러오기 → 다른 말로 바꾸기 → 지우기.
     G=team,roulette… SLOT=a node scripts/frontier/shot.mjs scripts/setup_kit/groups.steps.mjs --timeout 80 */
const GS=(process.env.G||'team,roulette,ladder,car-racing,glory-racing,dice,lots,balloon').split(',');
export default async function(p){
  await p.cdp('Network.enable');await p.cdp('Network.setBlockedURLs',{urls:['*googletagmanager*','*googlesyndication*','*google-analytics*','*kakaocdn*','*doubleclick*']});
  let keep=null;
  for(const g of GS){
    const land=g==='glory-racing';
    await p.open('/games/'+g+'/',{w:land?844:390,h:land?390:844,dpr:1,mobile:true,clear:true,storage:Object.assign({luckyplz_lang:'ko'},keep?{[keep[0]]:keep[1]}:{}),settle:1100});
    const press=async q=>{const c=await p.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(q)})].find(x=>x.getClientRects().length);if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);return [x,y,!!t&&(e.contains(t)||t.contains(e))]})()`);
      if(!c||!c[2]){console.log('  없음/가려짐',q);return false}await p.tap(c[0],c[1]);await p.sleep(220);return true};
    const names=()=>p.eval(`[...document.querySelectorAll('.st-chips .st-chip input')].map(e=>e.value).filter(Boolean).join()`);
    const items=()=>p.eval(`[...document.querySelectorAll('.lp-groups-name')].map(e=>e.textContent).join('|')`);
    const bad=[];const ok=(c,t,x)=>{if(!c)bad.push(t+(x===undefined?'':' '+JSON.stringify(x)))};
    await p.eval(`window.confirm=()=>true`);
    if(keep){await press('.lp-groups-load-btn');await p.sleep(300);ok((await items()).includes('우리반'),'다른 게임에서 저장한 묶음이 보인다',await items());await press('.lp-groups-load-one');await p.sleep(500);ok(/민수.*지영.*철수/.test(await names()),'다른 게임 묶음 불러오기',await names())}
    else{await press('.st-add input');await p.cdp('Input.insertText',{text:'민수, 지영, 철수'});await press('.st-add button')}
    const n0=await names();ok(/민수.*지영.*철수/.test(n0),'이름 넣기',n0);
    await press('.lp-groups-save-btn');await p.sleep(250);const box=await p.eval(`(()=>{const m=document.querySelector('.lp-groups-menu'),r=m.getBoundingClientRect();return [r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,Math.round(r.top),Math.round(r.bottom)]})()`);ok(box[0],'저장 칸이 화면 안',box);
    await p.eval(`document.querySelector('.lp-groups-form input').select()`);await p.cdp('Input.insertText',{text:g+' 우리반'});await press('.lp-groups-form button');await p.sleep(500);
    await p.eval(`document.querySelectorAll('.st-chips .st-chip input').forEach((e,i)=>{e.value='X'+i;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})`);await p.sleep(300);
    ok(!/민수/.test(await names()),'이름 바꿔 놓기',await names());
    await press('.lp-groups-load-btn');await p.sleep(300);ok((await items()).startsWith(g+' 우리반'),'목록 맨 위에 저장한 묶음',await items());
    await press('.lp-groups-load-one');await p.sleep(500);ok((await names()).startsWith(n0),'불러오기 → 이름 그대로',await names());
    const key=await p.eval(`Object.keys(localStorage).find(k=>(localStorage[k]||'').includes('우리반'))`);keep=[key,await p.eval(`localStorage[${JSON.stringify(key)}]`)];
    await press('.lp-groups-load-btn');await p.sleep(250);const c0=(await items()).split('|').length;await press('.lp-groups-del');await p.sleep(300);const c1=(await items()).split('|').filter(Boolean).length;ok(c1===c0-1,'지우기',[c0,c1]);
    console.log(bad.length?'FAIL':'PASS',g,bad.join(' · '));
  }
}
