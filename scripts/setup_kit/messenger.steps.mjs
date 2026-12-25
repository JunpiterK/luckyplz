/* 떠 있는 대화(메신저) 단추가 놀이를 덮지 않는가 — 자리는 public/js/lpChrome.js 의 '대화 단추 자리'가 고른다.
     G=burger,tetris SLOT=a node scripts/frontier/shot.mjs scripts/setup_kit/messenger.steps.mjs --timeout 110
       G  게임(쉼표, 비우면 전부 — 네댓 개씩 나눠 SLOT=a|b 로)   S  화면(기본 360x640,844x390)   L  언어(기본 ko)
       ROLL=1  첫 화면만 굴려 본다(G 에 list = /games/ 목록도)   TOUCH=1  진짜 터치로 열기·닫기·새 메시지 숫자·끌어 옮기기까지   SHOT=<폴더>  사진
   화면을 손가락·휠로 굴리는 동안에는 단추가 한 번도 안 움직인다(굴리면 비켜 줄 것을 피하느라 단추가 뛰어다닌 적이 있다).
   첫 화면: 단추 밑에 누를 것이 없고 ▦(모든 게임)가 보인다(시작 카드 뒤에 깔린 판은 누를 수 없으니 세지 않는다) · 놀이 중: 판·누를 것·글자가 하나도 없다.
   화면을 다 채우는 캔버스(마작 둘·구미)는 윗줄 띠도 캔버스라 사각형으로는 못 가린다 → 윗줄(48px 안)에 앉았는지를 본다.
   새 게임은 START 에 '놀이까지 누르는 순서' 한 줄을 넣는다. 공용 설정 화면을 쓰는 13종은 자기 규칙이 있어 여기서 보지 않는다.
   소개 페이지 24장·레이스 순위 칸·마작 패를 가리는 ⋮ 손잡이는 messenger_pages.steps.mjs 가 본다. */
const START={
  brick:['#btnStart',1200], bubble:['#btnStart',1200], burger:['#ovBtn',1500], dodge:['#ovBtn',2500,'.szh-launch',2500], gummy:['#btnGo',1800], 'lucky-merge':['#btnStart',1200],
  ludo:['#btnStart',1800], 'mahjong-solitaire':['#btnStart',2000], 'mahjong-tw':['#btnSolo',500,'#btnSoloStart',4500], pacman:['#ovBtn',2500], 'prism-hex':['#btnModeLocal',500,'#btnStart',2500],
  quiz:['#qsolo',900,'.big.pri',4500], snake:['#ovBtn',1500], tetris:['#ovBtn',1800], yacht:['#mSolo',500,'#btnSolo',1800] };
const FULL=['mahjong-solitaire','mahjong-tw','gummy'];
const G=(process.env.G||Object.keys(START).join(',')).split(','),S=(process.env.S||'360x640,844x390').split(','),L=(process.env.L||'ko').split(','),D=process.env.SHOT;
/* 단추 밑에 있는 것: press 누를 것, board 판(캔버스), text 글자, full 화면을 채우는 캔버스 */
const LOOK=`(()=>{const l=document.getElementById('lpMessengerLauncher');if(!l)return null;const r=l.getBoundingClientRect(),c=getComputedStyle(l),b=l.querySelector('.lp-m-badge'),q=b&&b.getBoundingClientRect(),W=innerWidth,H=innerHeight;
  const out={x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),seen:c.display!=='none'&&c.visibility!=='hidden'&&!l.hidden&&r.width>0,fold:l.dataset.spot==='fold',n:document.querySelector('.lp-dock-handle')?.getAttribute('data-n')||'',
    badge:b&&!b.hidden?{t:b.textContent,in:q.left>=0&&q.top>=0&&q.right<=W&&q.bottom<=H}:null,list:[...document.querySelectorAll('.lp-game-entry-nav>[data-lp-game-list]')].some(e=>e.checkVisibility({checkVisibilityCSS:true,checkOpacity:true})),
    mode:LpChrome.state().msg.mode,at:LpChrome.state().msg.spot&&LpChrome.state().msg.spot.kind||'기본',press:[],board:[],text:[],full:false};
  if(!out.seen)return out;
  const hit=(e)=>{const t=e.getBoundingClientRect();return t.width>1&&t.height>1&&Math.min(t.right,r.right)-Math.max(t.left,r.left)>1&&Math.min(t.bottom,r.bottom)-Math.max(t.top,r.top)>1&&t},rng=document.createRange();
  const top=(t)=>{const x=(Math.max(t.left,r.left)+Math.min(t.right,r.right))/2,y=(Math.max(t.top,r.top)+Math.min(t.bottom,r.bottom))/2;return document.elementsFromPoint(x,y).filter(e=>e!==l&&!l.contains(e))};
  const alpha=e=>{const p=(getComputedStyle(e).backgroundColor.match(/rgba?\\(([^)]+)/)||[,'0,0,0,0'])[1].split(',');return p.length>3?+p[3]:1};
  for(const e of document.body.querySelectorAll('*')){const t=hit(e);if(!t||l.contains(e)||!e.checkVisibility({checkVisibilityCSS:true,checkOpacity:true}))continue;const s=getComputedStyle(e),name=e.tagName.toLowerCase()+(e.id?'#'+e.id:'');
    const veil=top(t).some(v=>v!==e&&!v.contains(e)&&!e.contains(v)&&(v.compareDocumentPosition(e)&2)&&alpha(v)>.25);
    if(e.tagName==='CANVAS'){if(s.pointerEvents==='none'&&t.width>=W*.98&&t.height>=H*.98||veil)continue;if(t.width*t.height>W*H*.6)out.full=true;else out.board.push(name)}
    else if(t.width*t.height<W*H*.6&&!veil&&(e.matches('button,a[href],input,select,textarea,label,[role=button]')||s.cursor==='pointer'&&getComputedStyle(e.parentElement).cursor!=='pointer'))out.press.push(name+' '+(e.textContent||'').trim().slice(0,10));
    for(let k=e.firstChild;k;k=k.nextSibling)if(k.nodeType===3&&/\\S/.test(k.nodeValue)){rng.selectNodeContents(k);for(const q2 of rng.getClientRects())if(Math.min(q2.right,r.right)-Math.max(q2.left,r.left)>1&&Math.min(q2.bottom,r.bottom)-Math.max(q2.top,r.top)>2&&!veil)out.text.push(k.nodeValue.trim().slice(0,12))}}
  return out})()`;
const OPEN=`document.querySelectorAll('dialog#lpMessengerSheet[open]').length>0`;
export default async function(p){
  await p.cdp('Network.enable');await p.cdp('Network.setBlockedURLs',{urls:['*googletagmanager*','*googlesyndication*','*google-analytics*','*kakaocdn*','*kakao.com*','*doubleclick*','*supabase.co*','*/api/p*']});
  let bad=0;const line=(c,m)=>{if(!c)bad++;console.log((c?'  ok   ':'  FAIL ')+m)};
  const press=async(sel,mob)=>{const c=await p.eval(`(()=>{const t=${JSON.stringify(sel)},v=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';const e=[...document.querySelectorAll(t)].find(v);if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);
    if(!c){console.log('       (누를 것이 없다: '+sel+')');return}if(mob)return p.tap(c[0],c[1]);await p.mouse(c[0],c[1]);await p.mouse(c[0],c[1],'mousePressed');await p.mouse(c[0],c[1],'mouseReleased')};
  const begin=async(g,mob)=>{for(const s of START[g])typeof s==='number'?await p.sleep(s):await press(s,mob);await p.sleep(900)};
  /* 두 번 올리고 한 번 내리며 0.3초마다 자리를 적는다 */
  const roll=async(tag,w,h,mob)=>{const at=()=>p.eval(`(()=>{const r=document.getElementById('lpMessengerLauncher').getBoundingClientRect();return Math.round(r.left)+','+Math.round(r.top)})()`),far=()=>p.eval(`Math.round(scrollY+[...document.querySelectorAll('body *')].reduce((n,e)=>n+e.scrollTop,0))`),seen=[await at()];let went=0;
    for(const dy of[-.4,-.4,.4]){const x=w*.4,y=h*(dy<0?.8:.4),f=await far();
      if(mob){await p.touch('touchStart',x,y);for(let i=1;i<9;i++){await p.cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+dy*h*i/8}]});await p.sleep(20)}await p.touch('touchEnd',x,y+dy*h)}
      else await p.cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:-dy*h});
      for(let i=0;i<6;i++){await p.sleep(300);const a=await at();if(a!==seen[seen.length-1])seen.push(a)}went+=Math.abs(await far()-f)}
    line(seen.length===1,tag+(went?`굴려도(${went}px) 단추는 그대로`:'굴러가지 않는 화면')+(seen.length>1?' — 옮겨 다님 '+seen.join(' → '):''))};
  for(const l of L)for(const s of S)for(const g of G){const [w,h]=s.split('x').map(Number),mob=w<900,o={w,h,dpr:1,mobile:mob,settle:1700},tag=[g,l,s].join(' · ')+' · ';
    await p.open(g==='list'?'/games/':`/games/${g}/`,{...o,clear:true,storage:{luckyplz_lang:l}});
    /* 바쁜 PC 에서는 단추가 늦게 붙는다 */
    for(let i=0;i<30&&!(await p.eval(`!!document.getElementById('lpMessengerLauncher')&&!!window.LpChrome`));i++)await p.sleep(200);if(!(await p.eval(`!!document.getElementById('lpMessengerLauncher')`))){line(false,tag+'단추가 없다');continue}await p.sleep(500);
    if(process.env.ROLL||g==='list'){await roll(tag,w,h,mob);continue}
    const a=await p.eval(LOOK);if(D)await p.shot(`${D}/${g}_${s}_${l}_first.png`);
    line(a&&a.seen&&!a.press.length&&a.list,tag+`첫 화면 (${a.x},${a.y}) ${a.w}px ${a.press.length?'누를 것을 덮음: '+a.press.join(' | '):''}${a.list?'':' ▦ 가 안 보인다'}`);
    await begin(g,mob);const b=await p.eval(LOOK);if(D)await p.shot(`${D}/${g}_${s}_${l}_play.png`);
    line((b.seen||b.fold)&&b.mode==='board'&&!b.press.length&&!b.board.length&&!b.text.length&&(!b.full||FULL.includes(g)&&b.y<48),tag+`놀이 중 (${b.x},${b.y}) ${b.w}px ${b.at}${[...b.press,...b.board,...b.text].length?' 덮음: '+[...b.press,...b.board,...b.text].join(' | '):''}`);
    if(!process.env.TOUCH||!mob||b.fold)continue;
    await p.eval(`window.dispatchEvent(new CustomEvent('lp:messenger-update',{detail:{unread:7,requests:0}}))`);await p.sleep(250);
    let c=await p.eval(LOOK);line(c.badge&&c.badge.t==='7'&&c.badge.in&&c.x===b.x&&c.y===b.y,tag+'새 메시지 숫자가 보이고 자리는 그대로');
    await p.tap(b.x+b.w/2,b.y+b.w/2);await p.sleep(900);line(await p.eval(OPEN),tag+'누르면 메신저가 열린다');
    const x=await p.eval(`(()=>{const e=[...document.querySelectorAll('dialog#lpMessengerSheet button')].filter(e=>e.getClientRects().length).find(e=>/접기|닫기|Close|Collapse/.test((e.getAttribute('aria-label')||'')+e.textContent));if(!e)return null;const r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);
    if(x)await p.tap(x[0],x[1]);await p.sleep(900);c=await p.eval(LOOK);line(x&&!(await p.eval(OPEN))&&c.seen&&c.x===b.x&&c.y===b.y,tag+'닫으면 같은 자리로 돌아온다');
    /* 0.7초 눌렀다 떼기만 한 것은 끌어 옮긴 것이 아니다 — 자리가 저장되면 다른 게임에서도 여기에 박힌다 */
    await p.touch('touchStart',b.x+b.w/2,b.y+b.w/2);await p.sleep(700);await p.touch('touchEnd',b.x+b.w/2,b.y+b.w/2);await p.sleep(700);
    if(await p.eval(OPEN)){await p.eval(`LpMessengerPanel.collapse()`);await p.sleep(700)}
    c=await p.eval(LOOK);line(c.x===b.x&&c.y===b.y&&!(await p.eval(`localStorage.getItem('lp_messenger_position_v1_portrait')||localStorage.getItem('lp_messenger_position_v1_landscape')`)),tag+'느리게 눌러도 자리가 박히지 않는다');
    /* 길게 눌러 화면 가운데로 끈다 → 그 뒤로는 어디서나 그 자리 */
    const X=w/2,Y=h/2;await p.touch('touchStart',b.x+b.w/2,b.y+b.w/2);await p.sleep(650);for(let i=1;i<9;i++){await p.cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:b.x+b.w/2+(X-b.x-b.w/2)*i/8,y:b.y+b.w/2+(Y-b.y-b.w/2)*i/8}]});await p.sleep(30)}await p.touch('touchEnd',X,Y);
    await p.sleep(2600);c=await p.eval(LOOK);const near=e=>Math.abs(e.x+e.w/2-X)<28&&Math.abs(e.y+e.w/2-Y)<28;line(near(c),tag+`끌어다 놓은 자리 (${c.x},${c.y})`);
    await p.open(`/games/${g}/`,o);const d=await p.eval(LOOK);await begin(g,mob);const e=await p.eval(LOOK);line(near(d)&&near(e),tag+'새로고침 뒤에도 그 자리');}
  console.log(bad?'실패 '+bad:'전부 통과');if(bad)process.exitCode=1;
}
