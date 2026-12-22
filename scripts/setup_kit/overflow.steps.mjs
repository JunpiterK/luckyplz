/* 설정 화면 글자 넘침 — 15개 언어 × 좁은 폰(320px)과 PC.   G=team,roulette node scripts/frontier/shot.mjs scripts/setup_kit/overflow.steps.mjs --timeout 110
   SHOT=<폴더> 이면 언어별 화면도 남긴다(LS=ko,de … 로 언어 고르기) */
const CHECK=`(()=>{const out=[],q='.st-h1,.st-hd h2,.st-hd h3,.st-lb,.st-seg button,.st-pick button,.st-add button,.st-step b,.st-sum,.st-ghost,.st-ghost span,#startBtn,.st-link,.st-card button:not(.st-x),.st-chk';
  document.querySelectorAll('#setupWrap '+q.split(',').join(',#setupWrap ')).forEach(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);if(!r.width||c.visibility==='hidden')return;
    const w=e.scrollWidth-e.clientWidth,h=e.scrollHeight-e.clientHeight;
    if(c.display!=='inline'&&(w>1||(h>3&&c.overflow!=='visible')))out.push((e.id||e.className)+' "'+e.textContent.trim().slice(0,26)+'" +'+w+'/'+h);
    if(r.right>innerWidth+1&&!e.closest('.st-recent'))out.push('화면 밖 '+(e.id||e.className)+' "'+e.textContent.trim().slice(0,20)+'"')});
  if(document.querySelector('.st-cards').scrollWidth>document.querySelector('.st-cards').clientWidth+1)out.push('카드 가로 넘침');return out})()`;
export default async function(p){
  await p.cdp('Network.enable');await p.cdp('Network.setBlockedURLs',{urls:['*googletagmanager*','*googlesyndication*','*google-analytics*','*kakaocdn*','*kakao.com*','*doubleclick*']});
  let bad=0;for(const g of (process.env.G||'team').split(','))for(const [w,h,m] of [[320,640,true],[1280,800,false]]){
    await p.open('/games/'+g+'/',{w,h,dpr:1,mobile:m,clear:true,storage:{luckyplz_lang:'ko'},settle:900});
    const all=await p.eval(`[...document.querySelectorAll('.st-lang option')].map(o=>o.value)`),ls=process.env.LS?process.env.LS.split(','):all,rows=[];
    for(const L of ls){await p.eval(`(()=>{const s=document.querySelector('.st-lang select');s.value='${L}';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await p.sleep(L==='ko'?80:360);await p.eval(`document.fonts.ready.then(()=>new Promise(r=>setTimeout(r,120))).then(()=>1)`);
      const r=await p.eval(CHECK);if(r.length)rows.push('   '+L+': '+r.join(' · '));if(process.env.SHOT)await p.shot(process.env.SHOT+'/ov_'+g+'_'+w+'_'+L+'.png')}
    bad+=rows.length;console.log((rows.length?'FAIL ':'PASS ')+g+' '+w+' · '+ls.length+'개 언어');rows.forEach(x=>console.log(x));}
  if(bad)process.exitCode=1;
}
