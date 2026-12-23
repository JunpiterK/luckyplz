/* 왼쪽 위 떠 있는 단추 묶음(.lp-dock)이 접힘↔펼침을 되풀이하지 않는가 — 공용 설정 화면을 쓰는 13종.
     G=lotto,team SLOT=a node scripts/frontier/shot.mjs scripts/setup_kit/dock.steps.mjs --timeout 110
       G  게임(쉼표, 비우면 전부 — 전부는 2분을 넘으니 네댓 개씩 셋으로 나눠 SLOT=a|b|c 로 나란히, 약 1분)   L  언어(기본 ko)   S  화면(기본 390x844,320x568)
   2026-12-23 로또: 접힘과 펼침의 자리가 달라 '겹친다 → 접는다 → 안 겹친다 → 편다'가 매 프레임 되풀이됐다(3.5초에 258번).
   설정 화면과 시작 뒤 화면을 각각 2.4초(겹침 재검사 주기 2초보다 길게) 지켜보며 모양이 바뀐 횟수를 센다. */
const G=(process.env.G||'balloon,bingo,car-racing,dice,glory-racing,janggi,ladder,lots,lotto,omok,reversi,roulette,team').split(','),L=(process.env.L||'ko').split(','),S=(process.env.S||'390x844,320x568').split(',');
const COUNT=`new Promise(r=>{const d=document.querySelector('.lp-dock');if(!d)return r(null);let n=0,was=d.classList.contains('is-compact');const o=new MutationObserver(()=>{const c=d.classList.contains('is-compact');if(c!==was){was=c;n++}});o.observe(d,{attributes:true,attributeFilter:['class']});
  setTimeout(()=>{o.disconnect();r({n,compact:was,btn:[...d.children].filter(e=>!e.matches('.lp-dock-handle')&&getComputedStyle(e).display!=='none').length})},2400)})`;
export default async function(p){
  await p.cdp('Network.enable');await p.cdp('Network.setBlockedURLs',{urls:['*googletagmanager*','*googlesyndication*','*google-analytics*','*kakaocdn*','*kakao.com*','*doubleclick*','*supabase.co*']});
  let bad=0;
  for(const g of G)for(const l of L)for(const s of S){const [w,h]=s.split('x').map(Number),row=[];
    await p.open(`/games/${g}/`,{w,h,dpr:1,mobile:w<900,clear:true,storage:{luckyplz_lang:l},settle:900});
    for(const at of ['설정','시작 뒤']){if(at!=='설정'){await p.eval(`document.getElementById('startBtn').click()`);await p.sleep(500)}
      const r=await p.eval(COUNT);if(!r||r.n>2){bad++;row.push(at+' FAIL '+(r?r.n+'번 바뀜':'묶음 없음'))}else row.push(at+' '+r.n+(r.compact?' 접힘':' 펼침')+' 단추'+r.btn)}
    console.log((row.some(x=>x.includes('FAIL'))?'  FAIL ':'  ok   ')+[g,l,s,...row].join(' · '))}
  console.log(bad?'실패 '+bad:'전부 통과');if(bad)process.exitCode=1;
}
