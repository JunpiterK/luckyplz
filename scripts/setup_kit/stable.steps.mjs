/* 설정 화면 '자리 고정' 검사 — 운영자 규칙(2026-12-23): 설정을 바꿔도 중요한 단추·위치가 움직이지 않는다.

     G=team,roulette V=p,d node scripts/frontier/shot.mjs scripts/setup_kit/stable.steps.mjs --timeout 110

   진짜 터치·키보드로 이름을 넣고 빼고, 선택 단추를 하나씩 다 눌러 보며 매번 자리를 잰다.
   자리 = 시작·같이 보기·이름 칸·추가·−/+·언어 단추와 모든 카드·선택 줄의 위치와 크기(스크롤 양은 빼고 잰다). 1px 넘게 움직이면 실패. */
const G=(process.env.G||'team').split(','),V={p:[390,844,true],s:[320,568,true],l:[844,390,true],d:[1280,800,false]};
const KEYS=`['#startBtn','[data-st-room]','.st-add input','.st-add button','.st-step button:first-of-type','.st-step button:last-of-type','.st-lang','.st-bar','.st-hero']`;
const MEASURE=`(()=>{const vis=e=>{if(!e)return false;const c=getComputedStyle(e);return c.display!=='none'&&e.getClientRects().length>0};
  const o={},sc=document.querySelector('.st-cards'),st=sc?sc.scrollTop:0,put=(k,e,in_)=>{const r=e.getBoundingClientRect();o[k]=[r.left,r.top+(in_?st:0),r.width,r.height].map(v=>Math.round(v*10)/10)};
  ${KEYS}.forEach(q=>{const e=[...document.querySelectorAll(q)].find(vis);if(e)put(q,e,sc&&sc.contains(e))});
  document.querySelectorAll('.st-cards .st-card').forEach((e,i)=>vis(e)&&put('card'+i,e,true));
  document.querySelectorAll('.st-cards .st-seg,.st-cards .st-pick').forEach((e,i)=>vis(e)&&put('seg'+i+(e.id?'#'+e.id:''),e,true));
  return JSON.stringify(o)})()`;
export default async function(p){
  await p.cdp('Network.enable');await p.cdp('Network.setBlockedURLs',{urls:['*googletagmanager*','*googlesyndication*','*google-analytics*','*kakaocdn*','*kakao.com*','*doubleclick*']});
  let bad=0;
  for(const g of G)for(const v of (process.env.V||'p,d').split(',')){
    const [w,h,mobile]=V[v];
    await p.open('/games/'+g+'/',{w,h,dpr:1,mobile,clear:true,storage:{luckyplz_lang:'ko'},settle:900});
    let base=JSON.parse(await p.eval(MEASURE)),n=0;const fails=[];
    const cmp=async(what,skipText)=>{n++;await p.sleep(120);const m=JSON.parse(await p.eval(MEASURE));
      for(const k in base){const a=base[k],b=m[k];if(!b){if(!/^seg/.test(k))fails.push(what+' → '+k+' 사라짐');continue}
        const d=a.map((x,i)=>Math.abs(x-b[i]));if((skipText?Math.max(d[1],d[3]):Math.max(...d))>1)fails.push(what+' → '+k+' '+a+' ⇒ '+b)}};
    const at=q=>p.eval(`(()=>{const e=${q};if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
    const press=async q=>{const c=await at(q);if(!c)return false;if(mobile)await p.tap(c[0],c[1]);else{await p.mouse(c[0],c[1]);await p.mouse(c[0],c[1],'mousePressed');await p.mouse(c[0],c[1],'mouseReleased')}await p.sleep(60);return true};
    const type=async s=>{await p.cdp('Input.insertText',{text:s});await p.sleep(40)};
    const enter=async()=>{await p.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});await p.key('Enter','Enter','keyUp',13);await p.sleep(60)};
    if(!base['#startBtn'])fails.push('시작 단추가 안 보인다');
    else if(base['#startBtn'][1]+base['#startBtn'][3]>h)fails.push('시작 단추가 화면 밖 '+base['#startBtn']);
    const names=await p.eval(`!!document.querySelector('.st-add input')`);
    if(names){
      await press(`document.querySelector('.st-add input')`);await type('민수');await enter();await cmp('이름 1명 넣기');
      await type('지영, 철수, 아주아주긴이름입니다, Christopher');await press(`document.querySelector('.st-add button')`);await cmp('쉼표로 4명');
      await press(`document.querySelector('.st-chips .st-x')`);await cmp('첫 이름 지우기');
      for(let i=0;i<8;i++)await press(`document.querySelector('.st-step button:last-of-type')`);await cmp('＋ 8번');
      for(let i=0;i<3;i++)await press(`document.querySelector('.st-step button:first-of-type')`);await cmp('− 3번');
    }
    const cnt=await p.eval(`document.querySelectorAll('.st-cards .st-seg button,.st-cards .st-pick button').length`);
    for(let i=0;i<cnt;i++){const lab=await p.eval(`(()=>{const e=document.querySelectorAll('.st-cards .st-seg button,.st-cards .st-pick button')[${i}],c=getComputedStyle(e);return c.visibility==='hidden'||!e.getClientRects().length?'':(e.id||e.textContent).trim().slice(0,20)})()`);if(!lab)continue;await press(`document.querySelectorAll('.st-cards .st-seg button,.st-cards .st-pick button')[${i}]`);await cmp('선택 '+lab)}
    if(await p.eval(`!!document.querySelector('.st-lang select')`))for(const L of ['en','es','ja','ko']){await p.eval(`(()=>{const s=document.querySelector('.st-lang select');s.value='${L}';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await cmp('언어 '+L,true)}
    bad+=fails.length;console.log((fails.length?'FAIL ':'PASS ')+g+' '+w+'x'+h+' · '+n+'번 바꿈'+(fails.length?' · '+fails.length+'곳':''));[...new Set(fails)].slice(0,14).forEach(f=>console.log('   '+f));
  }
  if(p.errors.length){bad++;console.log('페이지 오류',p.errors.slice(0,5))}
  if(bad)process.exitCode=1;
}
