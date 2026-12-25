/* 떠 있는 대화(메신저) 단추 — 공용 자리 규칙(messenger.steps.mjs)이 보지 않는 화면 넷.
     ONLY=land SLOT=a node scripts/frontier/shot.mjs scripts/setup_kit/messenger_pages.steps.mjs --timeout 110      (실제 사이트는 --base https://luckyplz.com)
       land   도구 소개 페이지 24장(게임을 창으로 품은 쪽) — 단추는 바깥 하나뿐이고, 좁은 화면에서는 윗줄에 앉아 링크도 게임 창도 덮지 않는다. TOUCH=1 이면 눌러서 열고 닫기까지
       tiles  마작 솔리테어 — 패마다 25곳을 짚어 본다: ⋮ 손잡이·대화 단추가 가리는 패 0. TOUCH=1 이면 ⋮ 를 눌러 펴 본다
       race   카레이싱·브롤런 12명 — 달리는 동안 단추 밑에 순위 줄·글자·단추가 없다
       bar    냠냠 애벌레 — 윗줄의 '← 전체 홈' 이 어느 언어에서나 한 줄이고 아무것도 넘치지 않는다
     P 소개 페이지 · LAY 배치 · G 레이스 · S 화면 · L 언어(전부 쉼표로) · SHOT=<폴더> 사진. 한 번에 2분 안쪽이 되게 나눠 돌린다(land 는 PART=1/3 처럼) */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const E=process.env,ONLY=E.ONLY||'land',list=(v,d)=>(v||d).split(','),D=E.SHOT;
const PUB=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../public');
const LANGS='ko,en,ja,zh,es,pt,de,fr,ru,ar,hi,th,id,vi,tr,gb';
const NAMES='민수, 지영, 철수, 하늘, 유진, 도윤, 서연, 하준, 지우, 예린, 태민, 나래';
/* 소개 페이지 = 게임을 창으로 품은 모든 쪽. 목록을 여기 적어 두면 새 페이지가 빠진다 → 파일에서 찾는다 */
const landings=()=>{const out=[];for(const base of['','es','pt','ja'])for(const d of fs.readdirSync(path.join(PUB,base),{withFileTypes:true})){const f=path.join(PUB,base,d.name,'index.html');if(d.isDirectory()&&fs.existsSync(f)&&/<iframe[^>]+src="\/games\//.test(fs.readFileSync(f,'utf8')))out.push((base?base+'/':'')+d.name)}return out.sort()};
/* 단추(또는 q)와 겹치는 것 */
const UNDER=`(q,m)=>{const a=m.getBoundingClientRect();return[...document.querySelectorAll(q)].filter(e=>{const r=e.getBoundingClientRect();return e!==m&&!m.contains(e)&&e.checkVisibility({checkVisibilityCSS:true,checkOpacity:true})&&Math.min(r.right,a.right)-Math.max(r.left,a.left)>1&&Math.min(r.bottom,a.bottom)-Math.max(r.top,a.top)>1}).map(e=>(e.id||e.className||e.tagName).toString().slice(0,24)+' '+(e.textContent||'').trim().slice(0,12))}`;
const OPEN=`document.querySelectorAll('dialog#lpMessengerSheet[open]').length>0`;
export default async function(p){
  await p.cdp('Network.enable');await p.cdp('Network.setBlockedURLs',{urls:['*googletagmanager*','*googlesyndication*','*google-analytics*','*kakaocdn*','*kakao.com*','*doubleclick*','*supabase.co*','*/api/p*']});
  let bad=0;const line=(c,m)=>{if(!c)bad++;console.log((c?'  ok   ':'  FAIL ')+m)};
  const mid=q=>p.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(q)})].find(x=>x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden');if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);
  const press=async(q,mob)=>{const c=Array.isArray(q)?q:await mid(q);if(!c){line(false,'누를 것이 없다: '+q);return}if(mob)return p.tap(c[0],c[1]);await p.mouse(c[0],c[1]);await p.mouse(c[0],c[1],'mousePressed');await p.mouse(c[0],c[1],'mouseReleased')};
  const each=async(names,sizes,langs,fn)=>{for(const g of names)for(const s of list(E.S,sizes))for(const l of list(E.L,langs)){const[w,h]=s.split('x').map(Number);await fn(g,w,h,w<900,l,`${g||'snake'} · ${s} · ${l} · `,D&&`${D}/${ONLY}_${(g||'snake').replace(/\W/g,'_')}_${s}_${l}`)}};
  const go=(u,w,h,l,o={})=>p.open(u,{w,h,dpr:o.dpr||1,mobile:w<900,settle:o.settle||1500,clear:true,storage:{luckyplz_lang:l,...o.storage}});
  if(ONLY==='land'){
    let P=E.P?list(E.P):landings();if(E.PART){const[a,b]=E.PART.split('/').map(Number);P=P.filter((_,i)=>i%b===a-1)}else if(!E.P)line(P.length===24,`소개 페이지 ${P.length}장`);
    const look=()=>p.eval(`(()=>{const f=document.querySelector('iframe[src^="/games/"]'),d=f.contentDocument,all=[...document.querySelectorAll('#lpMessengerLauncher')],m=all[0],r=m&&m.getBoundingClientRect(),in1=d&&d.getElementById('lpMessengerLauncher'),u=${UNDER};
      return{n:all.length,at:r&&[r.left,r.top,r.width].map(Math.round),seen:!!m&&m.checkVisibility({checkVisibilityCSS:true}),on:m?u('.nav a,.nav button',m):[],nav:!!r&&r.top>=0&&r.bottom<=document.querySelector('.nav').getBoundingClientRect().bottom+1,inner:!!in1&&in1.checkVisibility({checkVisibilityCSS:true}),ready:!!(d&&d.defaultView.LpMessengerBar)}})()`);
    await each(P,'360x640','ko',async(u,w,h,mob,l,tag,pic)=>{await go(`/${u}/`,w,h,l,{settle:900});
      let a;for(let i=0;i<50;i++){a=await look();if(a.ready&&a.at)break;await p.sleep(250)}await p.sleep(500);a=await look();   /* 창 속 게임의 메신저 코드까지 다 돈 뒤에 센다 */
      line(a.ready&&a.n===1&&a.seen&&!a.inner&&(w>=960||a.nav&&!a.on.length),tag+`단추 (${a.at}) ${a.inner?'창 속에도 단추가 있다 ':''}${a.ready?'':'창 속 게임이 안 떴다 '}${a.on.length?'덮음: '+a.on.join(' | '):''}`);
      await p.eval(`document.querySelector('iframe[src^="/games/"]').scrollIntoView({block:'start'});scrollBy(0,-52)`);await p.sleep(900);const b=await look();if(pic)await p.shot(pic+'.png');
      line(b.at.join()===a.at.join()&&!b.inner&&(w>=960||b.nav&&!b.on.length),tag+`게임까지 굴려도 같은 자리 ${b.on.length&&w<960?'덮음: '+b.on.join(' | '):''}`);
      if(!E.TOUCH)return;await press([b.at[0]+b.at[2]/2,b.at[1]+b.at[2]/2],mob);await p.sleep(900);line(await p.eval(OPEN),tag+'누르면 열린다');if(pic)await p.shot(pic+'_open.png');
      await p.eval(`LpMessengerPanel.collapse()`);await p.sleep(800);const c=await look();line(!(await p.eval(OPEN))&&c.seen&&c.at.join()===a.at.join(),tag+'닫으면 같은 자리로 돌아온다')});
  }
  if(ONLY==='tiles')await each(list(E.LAY,'garden,butterfly,fortress,pagoda,pyramid,turtle'),'360x640','ko',async(lay,w,h,mob,l,tag,pic)=>{await go('/games/mahjong-solitaire/',w,h,l,{dpr:2,storage:{lp_mjs_lay:JSON.stringify(lay)}});await press('#btnStart',mob);await p.sleep(3600);
    const o=await p.eval(`(()=>{const cv=document.getElementById('cv'),top={};let n=0,hid=0;for(let i=0;i<__mjs.T.length;i++){if(!__mjs.alive[i])continue;const[x,y,W,H]=__mjs.rect(i);n++;let k=0;for(let a=0;a<5;a++)for(let b=0;b<5;b++){const e=document.elementFromPoint(x+W*(.04+.23*a),y+H*(.04+.23*b));if(e!==cv){k++;top[e?e.id||e.className:'화면 밖']=1}}if(k)hid++}
      const m=document.getElementById('lpMessengerLauncher');return{n,hid,top:Object.keys(top),tw:__mjs.geo.tw.toFixed(1),hand:!!document.querySelector('.lp-dock-handle')?.checkVisibility({checkVisibilityCSS:true}),msg:m?.dataset.spot||'기본'}})()`);
    if(pic)await p.shot(pic+'.png');line(o.n>30&&!o.hid&&o.hand,tag+`패 ${o.n}장 · 폭 ${o.tw}px · 가린 패 ${o.hid} ${o.top.join(' | ')} · 대화 단추 ${o.msg}`);
    if(!E.TOUCH)return;await press('.lp-dock-handle',mob);await p.sleep(700);if(pic)await p.shot(pic+'_dock.png');line(await p.eval(`document.querySelector('.lp-dock').classList.contains('is-open')||document.querySelector('.lp-dock-handle').getAttribute('aria-expanded')==='true'`),tag+'⋮ 를 누르면 펴진다')});
  if(ONLY==='race')await each(list(E.G,'car-racing,glory-racing'),'1280x800','ko',async(g,w,h,mob,l,tag,pic)=>{await go(`/games/${g}/`,w,h,l,{settle:2200});await press('.st-add input',mob);await p.cdp('Input.insertText',{text:NAMES});await press('.st-add button',mob);await p.sleep(400);await press('#startBtn',mob);await p.sleep(+(E.WAIT||7000));
    const o=await p.eval(`(()=>{const m=document.getElementById('lpMessengerLauncher'),a=m.getBoundingClientRect(),g=document.createRange(),txt=[];for(const e of document.querySelectorAll('#infoPanel *'))for(const k of e.childNodes)if(k.nodeType===3&&/\\S/.test(k.nodeValue)){g.selectNodeContents(k);for(const q of g.getClientRects())if(Math.min(q.right,a.right)-Math.max(q.left,a.left)>0&&Math.min(q.bottom,a.bottom)-Math.max(q.top,a.top)>0)txt.push(k.nodeValue.trim())}
      return{rows:document.querySelectorAll('.ranking-item').length,on:(${UNDER})('.ranking-item,button,a',m),txt,at:[a.left,a.top,a.width].map(Math.round),seen:m.checkVisibility({checkVisibilityCSS:true})}})()`);
    if(pic)await p.shot(pic+'.png');line(o.rows===12&&(o.seen||h<=520)&&!(o.seen&&(o.on.length||o.txt.length)),tag+`순위 ${o.rows}줄 · 단추 ${o.seen?'('+o.at+')':'숨김'} ${[...o.on,...o.txt].length?'덮음: '+[...o.on,...o.txt].join(' | '):''}`)});
  if(ONLY==='bar')await each([''],'360x640,320x568',LANGS,async(_,w,h,mob,l,tag,pic)=>{await go('/games/snake/',w,h,l,{settle:800});
    const o=await p.eval(`(()=>{const bar=document.querySelector('.topbar'),g=document.createRange(),y=[],h=document.getElementById('homeLink');g.selectNodeContents(h);for(const r of g.getClientRects())if(r.width>1&&!y.some(v=>Math.abs(v-r.top)<5))y.push(r.top);const t=bar.querySelector('h1');return{n:y.length,h:bar.offsetHeight,over:bar.scrollWidth>bar.clientWidth+1||t.scrollWidth>t.clientWidth+1||bar.querySelector('.slot').getBoundingClientRect().right>innerWidth}})()`);
    if(pic)await p.shot(pic+'.png');line(o.n===1&&!o.over&&o.h<=62,tag+`홈 단추 ${o.n}줄 · 윗줄 높이 ${o.h}${o.over?' · 넘침':''}`)});
  if(p.errors.length)line(false,'페이지 오류 '+JSON.stringify(p.errors.slice(0,3)));
  console.log(bad?'실패 '+bad:'전부 통과');if(bad)process.exitCode=1;
}
