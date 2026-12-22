/* 처음 온 사람의 첫 판 — 진짜 터치·마우스·키로 설정부터 결과·다시 하기·명단 바꾸기까지. (팀 뽑기는 team.steps.mjs)

     G=omok V=p SLOT=a node scripts/frontier/shot.mjs scripts/setup_kit/first_run.steps.mjs --timeout 95
       G   roulette ladder car-racing glory-racing dice lots balloon bingo lotto omok reversi janggi 중 하나
       V   p 폰 · s 작은 폰(320) · l 가로 폰 · d PC          L=<언어>   OUT=<폴더> 이면 화면도 남긴다
     reversi 는 한 판을 끝까지 두므로 --timeout 150, 레이스 둘은 --timeout 120 */
const V={p:[390,844,true],s:[320,568,true],l:[844,390,true],d:[1280,800,false]},O=process.env.OUT;
const RUN={};
RUN.dice=async({p,g,v,w,h,mobile,press,shot,type,vis,until,ok,names})=>{
  await press('.st-add input');await type('민수, 지영, 철수, 하늘, 유진, 도윤');await press('.st-add button');
  await press('#diceCountOpts [data-dice="2"]');await press('#penHighest');await press('.preset-btn[data-preset=drinks]');await p.sleep(1200);await shot('set');
  ok((await p.eval(`[...document.querySelectorAll('#resultInputs input')].map(e=>e.placeholder).join()`)).startsWith('세 잔,두 잔'),'지는 자리부터 벌칙',await p.eval(`[...document.querySelectorAll('#resultInputs input')].map(e=>e.placeholder).join()`));
  await press('#startBtn');await p.sleep(900);ok(await vis('rollBtn'),'굴리기 단추');await shot('ready');await press('#rollBtn');await p.sleep(3200);await shot('roll');
  ok(await until('resultScreen',25000),'결과');await p.sleep(900);await shot('res');
  await press('#againBtn');await p.sleep(700);ok(await vis('rollBtn')&&!(await vis('resultScreen')),'다시 하기 → 바로 굴리기');await press('#rollBtn');ok(await until('resultScreen',25000),'두 번째 결과');
  await press('#replayBtn');await p.sleep(700);ok(await vis('setupWrap')&&(await names()).slice(0,6).join()==='민수,지영,철수,하늘,유진,도윤','명단 바꾸기 → 이름 그대로');
  ok(await p.eval(`!!document.querySelector('#heroDice .dx-stage')`),'앞그림 주사위 돌아옴');await shot('back');
  await press('.mode-card[data-mode=pig]');for(let i=0;i<7;i++)await press('[data-range=targetScore] button:first-of-type');await p.sleep(300);await shot('pigset');await press('#startBtn');await p.sleep(700);await press('#pigRollBtn');await p.sleep(2600);await shot('pig');ok(await vis('pigHoldBtn'),'돼지 게임');
};
RUN.lots=async({p,g,v,w,h,mobile,press,shot,type,vis,until,ok,names})=>{
  const y0=await p.eval(`JSON.stringify(document.getElementById('startBtn').getBoundingClientRect())`);
  for(const k of ['role','order','pen','custom','win'])await press(`#presets [data-p=${k}]`);
  await press('.st-add input');await type('민수, 지영, 철수, 하늘, 유진, 도윤');await press('.st-add button');await p.sleep(200);
  await press('#rows .orow:first-child input');await type('치킨');await press('#rows .orow:first-child .st-step button:last-of-type');await p.sleep(200);await p.eval('document.activeElement.blur()');await p.sleep(600);await shot('set');
  ok(y0===await p.eval(`JSON.stringify(document.getElementById('startBtn').getBoundingClientRect())`),'시작 단추 그대로');
  ok(await p.eval(`document.getElementById('setupSum').textContent`)==='6명 · 🏆2  💨4','요약 줄',await p.eval(`document.getElementById('setupSum').textContent`));
  await press('#startBtn');await p.sleep(1900);ok(await vis('board'),'제비판');await shot('board');
  await press('#gridIn .tk:nth-child(2)');await p.sleep(700);await shot('zoom');
  const r=JSON.parse(await p.eval(`(()=>{const c=document.querySelector('#bigCard .win').getBoundingClientRect();return JSON.stringify([c.left,c.top,c.width,c.height])})()`));
  const pts=[];for(let i=0;i<=40;i++)pts.push([r[0]+r[2]*(.08+.84*((i%8)/7)),r[1]+r[3]*(.12+.76*i/40)]);
  if(mobile){await p.cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pts[0][0],y:pts[0][1]}]});for(const q of pts){await p.cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:q[0],y:q[1]}]});await p.sleep(16)}await p.cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
  else{await p.mouse(pts[0][0],pts[0][1]);await p.mouse(pts[0][0],pts[0][1],'mousePressed');for(const q of pts){await p.cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:q[0],y:q[1],buttons:1,button:'left'});await p.sleep(16)}await p.mouse(pts[40][0],pts[40][1],'mouseReleased')}
  await p.sleep(1200);ok(await p.eval(`__lots.B().rev[1]===1`),'손으로 긁어 공개');await shot('scratch');await press('#zBack');await p.sleep(500);
  await press('#allBtn');for(let i=0;i<40&&!(await p.eval(`__lots.B().allDone`));i++)await p.sleep(250);await p.sleep(2600);
  if(!(await p.eval(`document.getElementById('sum').classList.contains('on')`)))await press('#sheetBtn');await p.sleep(900);await shot('res');
  ok((await p.eval(`document.getElementById('sumList').innerText`)).split('치킨').length===3,'직접 쓴 이름 2장');
  await press('#sAgain');await p.sleep(1500);ok(await vis('board')&&await p.eval(`__lots.B().nRev===0`),'다시 하기 → 새 판');
  await press('#moreBtn');await p.sleep(500);ok(await vis('setupWrap')&&(await names()).join()==='민수,지영,철수,하늘,유진,도윤','설정으로 → 이름 그대로',await names());ok(await vis('resumeBtn'),'이어서 긁기 단추');await p.sleep(400);await shot('back');
  await press('#resumeBtn');await p.sleep(400);ok(await vis('board'),'이어서');
};
RUN.balloon=async({p,g,v,w,h,mobile,press,shot,type,vis,until,ok,names})=>{
  const R=()=>p.eval(`JSON.stringify(document.getElementById('startBtn').getBoundingClientRect())`),B=()=>p.eval(`JSON.stringify(['btnPump','btnPass'].map(i=>{const r=document.getElementById(i).getBoundingClientRect();return [r.left,r.top,r.width,r.height]}))`);
  const y0=await R();await press('#heroZone');await p.sleep(150);
  await press('.st-add input');await type('민수, 지영, 철수, 하늘');await press('.st-add button');await p.sleep(200);await p.eval('document.activeElement.blur()');await p.sleep(400);
  ok(y0===await R(),'시작 단추 그대로');ok(await p.eval(`document.getElementById('setupSum').textContent`)==='4명 · 민수부터','요약 줄',await p.eval(`document.getElementById('setupSum').textContent`));
  await shot('set');await press('#startBtn');await p.sleep(900);ok(await vis('gameScreen'),'게임 화면');await shot('game');
  const b0=await B();let n=0,over=false,turns=[];
  for(let i=0;i<40&&!over;i++){
    turns.push(await p.eval(`document.getElementById('turnName').textContent`));
    for(let k=0;k<2&&!over;k++){await press('#btnPump');n++;await p.sleep(330);over=await p.eval(`document.getElementById('btnPump')&&__lpv2.dbg().popped`)}
    if(over)break;if(n===8)await shot('mid');await press('#btnPass');await p.sleep(120);
  }
  ok(b0===await B(),'펌프·넘기기 자리 그대로');ok(over,'터짐 ('+n+'번)');ok(turns.slice(0,4).join()===['민수','지영','철수','하늘'].slice(0,turns.length).join()||turns.length<4,'차례 순서',turns);
  await p.sleep(120);await shot('pop');await until('resultOv',4000);await p.sleep(700);await shot('res');
  ok(await p.eval(`document.getElementById('stPumps').textContent`)===String(n)&&await p.eval(`document.getElementById('loserName').textContent`)===turns[turns.length-1],'결과 숫자·이름');
  await press('#btnAgain');await p.sleep(700);ok(await vis('gameScreen')&&await p.eval(`__lpv2.dbg().pumps===0&&!document.getElementById('resultOv').classList.contains('on')`),'다시 하기');
  ok(await p.eval(`document.getElementById('turnName').textContent`)===turns[turns.length-1],'진 사람이 첫 펌프');
  over=false;while(!over){await press('#btnPump');await p.sleep(300);over=await p.eval(`__lpv2.dbg().popped`)}
  await until('resultOv',4000);await p.sleep(500);await press('#btnEdit');await p.sleep(900);
  ok(await vis('setupWrap')&&(await names()).join()==='민수,지영,철수,하늘','명단 바꾸기 → 이름 그대로',await names());await shot('back');
  ok(await p.eval(`document.getElementById('bcv').parentNode.id`)==='heroZone','앞그림 되돌아옴');
};
// 진짜 누름으로 첫 판: 5x5 그대로 시작 → 몇 개 뽑기 → 설정 → 3x3 → 끝까지 → 다시 하기 → 설정
RUN.bingo=async({p,g,v,w,h,mobile,press,shot,type,vis,until,ok,names})=>{
  const n=()=>p.eval(`+document.getElementById('calledCount').textContent`);
  const box=q=>p.eval(`(()=>{const r=document.querySelector(${JSON.stringify(q)}).getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round)})()`);
  const draw=async()=>{const a=await n();for(let i=0;i<40&&await p.eval(`document.getElementById('drawLever').disabled&&!document.getElementById('resultScreen').classList.contains('active')`);i++)await p.sleep(150);if(!(await p.eval(`document.getElementById('resultScreen').classList.contains('active')`)))await press('#drawLever');return a};
  await press('#startBtn');await p.sleep(900);const b0=await box('#drawLever');ok(b0[3]<=h&&b0[1]>=0,'뽑기 단추가 화면 안',b0);await shot('g0');
  await press('#drawLever');await p.sleep(1500);await shot('g1');
  for(let i=0;i<+(process.env.K||5);i++)await draw();await p.sleep(3200);await shot('g2');
  const c=await n();ok(c>=4,'번호가 나왔다',c);const b1=await box('#drawLever');ok(b0.join()===b1.join(),'뽑는 동안 단추 자리 그대로',[b0,b1]);
  ok(await p.eval(`(()=>{const e=document.getElementById('gameScreen');return e.scrollHeight-e.clientHeight})()`)<=1,'게임이 한 화면에 들어온다',await p.eval(`(()=>{const e=document.getElementById('gameScreen');return [e.scrollHeight,e.clientHeight]})()`));
  await press('#setupBackBtn');await p.sleep(500);ok(await vis('setupWrap'),'← 설정으로 돌아온다');
  await press('.variant-chip[data-size="3"]');await press('#startBtn');await p.sleep(600);
  for(let i=0;i<30&&!(await vis('resultScreen'));i++){await draw();if(i===2)await shot('g3')}
  ok(await until('resultScreen',9000),'이기면 결과가 뜬다',await n());await p.sleep(900);await shot('r');
  await press('#replayBtn');await p.sleep(700);ok(await vis('gameScreen')&&await n()===0,'다시 하기 = 바로 새 판');
  await draw();await p.sleep(400);await press('#setupBackBtn');await p.sleep(500);ok(await vis('setupWrap'),'설정으로');
  ok(await p.eval(`document.querySelector('.variant-chip.selected').dataset.size`)==='3','고른 크기를 기억한다');
};
RUN.lotto=async({p,g,v,w,h,mobile,press,shot,type,vis,until,ok,names})=>{
  const txt=q=>p.eval(`(document.querySelector(${JSON.stringify(q)})||{}).textContent||''`),n=q=>p.eval(`document.querySelectorAll(${JSON.stringify(q)}).length`);
  const val=id=>p.eval(`document.getElementById('${id}').value`);
  await press('#heroTap');await p.sleep(900);await shot('h');
  /* 숫자 고치기 → 직접 정하기로 */
  await press('#numEnd');await type('30');await p.key('Enter','Enter','keyDown',13);await p.key('Enter','Enter','keyUp',13);await p.sleep(200);
  ok(await val('numEnd')==='30','번호 끝을 30으로',await val('numEnd'));ok((await txt('#lottoPresetRow .on')).startsWith('직접'),'숫자를 고치면 직접 정하기',await txt('#lottoPresetRow .on'));
  await press('[data-preset="us"]');ok(await val('numEnd')==='69'&&await val('bonusCount')==='1','파워볼 = 1–69 · 5+1');
  await press('[data-speed="1"]');await press('.st-step[data-range="setCountIn"] button:last-of-type');
  ok(/2줄/.test(await txt('#setupSum')),'요약 줄',await txt('#setupSum'));await shot('s');
  await press('#startBtn');await p.sleep(1200);ok(await vis('gameScreen')&&!(await vis('setupWrap')),'한 번에 추첨 시작');await shot('g0');
  await p.sleep(3200);await shot('g1');await p.sleep(+(process.env.K||12000));await shot('g2');
  ok((await p.eval(`drawnResults.length`))>=2,'공이 나온다',await p.eval(`drawnResults.map(b=>b.label).join()`));
  const got=await p.eval(`JSON.stringify(drawnResults.map(b=>b.label))`);
  await press('#skipBtn');await p.sleep(1300);ok(await vis('resultScreen'),'바로 결과');await shot('r');
  ok(await n('.tix-ln')===2,'두 줄이 나왔다');const first=await p.eval(`JSON.stringify(batch[0].main.map(b=>b.n))`);ok(JSON.parse(got).every(x=>JSON.parse(first).includes(x)),'이미 나온 공은 그대로',[got,first]);
  ok(await p.eval(`batch.every(e=>new Set(e.main.map(b=>b.n)).size===5&&e.bonus.length===1&&e.bonus[0].n<=26)`),'번호가 규칙에 맞다');
  await press('#saveRecordBtn');await p.sleep(200);ok(await p.eval(`JSON.parse(localStorage.luckyplz_lotto_saved).length`)===2,'저장됨',await txt('#saveRecordBtn'));
  await press('#viewRecordsBtn3');await p.sleep(400);await shot('rec');ok(await n('.rec-card')===2,'내 번호 목록');await press('#recordsCloseBtn');
  await press('#replayBtn');await p.sleep(700);ok(await vis('gameScreen')&&!(await vis('resultScreen')),'다시 하기 = 바로 추첨');
  await press('#setupBackBtn');await p.sleep(500);ok(await vis('setupWrap')&&!(await vis('gameScreen')),'추첨 중 설정으로');
  await p.sleep(4500);ok(!(await vis('resultScreen')),'돌아온 뒤 뒤늦은 결과가 안 뜬다');
  await press('[data-speed="0"]');await press('[data-preset="kr"]');for(let i=0;i<8;i++)await press('.st-step[data-range="setCountIn"] button:last-of-type');
  await press('#startBtn');await p.sleep(1500);ok(await vis('resultScreen')&&await n('.tix-ln')===10,'바로 = 열 줄 결과');await shot('r10');
  await press('#editBtn');await p.sleep(500);ok(await vis('setupWrap'),'설정 바꾸기');
  await press('.st-step[data-range="setCountIn"] button:first-of-type');
  await p.eval(`(()=>{$('presetMore').value='jp7';$('presetMore').dispatchEvent(new Event('change',{bubbles:true}))})()`);await p.sleep(150);ok(await p.eval(`document.querySelectorAll('#lottoPresetRow button')[4].dataset.preset`)==='jp7','다른 나라가 다섯째 칸에');
  for(let i=0;i<9;i++)await press('.st-step[data-range="setCountIn"] button:first-of-type');
  await press('#startBtn');await p.sleep(1300);await shot('r1');ok(await p.eval(`(()=>{const e=batch[0],m=e.main.map(b=>b.n);return m.length===7&&e.bonus.length===2&&e.bonus.every(b=>!m.includes(b.n)&&b.n<=37)})()`),'같은 통 보너스 규칙');
};
RUN.omok=RUN.reversi=RUN.janggi=async({p,g,v,w,h,mobile,press,tapAt:tap0,shot,type,vis,until,ok})=>{
  const tapAt=async(x,y)=>{await tap0(x,y);await p.sleep(120)};
  const st=e=>p.eval(e),sum=()=>st(`document.getElementById('setupSum').textContent`);
  const hid=id=>st(`getComputedStyle(document.getElementById('${id}')).visibility==='hidden'`);
  const jg=g==='janggi',nmA=jg?'#name0':'#nameB',nmB=jg?'#name1':'#nameW';
  await press('.mode[data-mode=local]');await p.sleep(200);ok(await hid('optAi')&&!(await hid('optLocal')),'둘이서 → 이름 칸');
  await press(nmA);await type('민수');await press(nmB);await type('지영');await st('document.activeElement.blur()');await p.sleep(150);
  ok((await sum()).includes('민수 vs 지영'),'요약 줄',await sum());await shot('local');
  await press('.mode[data-mode=ai]');await press('#segLevel [data-v=hard]');await p.sleep(700);ok((await sum()).includes('어려움'),'아빠 판다 고르기',await sum());await shot('ai');
  if(jg){await press('.rbtn[data-rule=x]');await p.sleep(400);ok((await sum()).includes('象棋'),'상치 고르기',await sum());await shot('x');await press('.rbtn[data-rule=j]')}
  await press('#segLevel [data-v=easy]');await press('#startBtn');await p.sleep(1100);ok(await vis('game')&&!(await vis('setupWrap')),'시작 → 판');await shot('g0');
  const R=async()=>JSON.parse(await st(`(()=>{const r=document.getElementById('cv').getBoundingClientRect();return JSON.stringify([r.left,r.top,r.width,r.height])})()`));
  const cell=async(f,r)=>{const [x,y,W]=await R();if(g==='omok'){const c=W/(14+1.96);return[x+c*(.98+f),y+c*(.98+r)]}const c=W*.115;return[x+W/2+(f-3.5)*c,y+W/2+(r-3.5)*c]};
  const put=async(f,r)=>{const c=await cell(f,r);await tapAt(...c);if(g==='omok'&&mobile)await tapAt(...c)};
  const n=()=>st(g==='omok'?`__omok.state().mv.length`:g==='janggi'?`__janggi.state().mv.length`:`document.getElementById('ctB').textContent*1+document.getElementById('ctW').textContent*1`);
  const wait=async(f,ms)=>{const t=Date.now();while(Date.now()-t<ms){if(await f())return true;await p.sleep(200)}return false};
  if(g==='omok'){await put(7,7);ok(await wait(async()=>await n()>=2,9000),'내가 두고 판다가 뒀다',await n());await p.sleep(700);
    const free=JSON.parse(await st(`JSON.stringify([[9,10],[10,9],[4,4]].filter(([f,r])=>!__omok.G.board[r*15+f]))`));await put(...free[0]);await wait(async()=>await n()>=4,9000)}
  else if(g==='reversi'){await put(3,2);ok(await wait(async()=>await n()>=6,12000),'내가 두고 판다가 뒀다',await n())}
  else{for(let k=0;k<2;k++){const m=await st(`(()=>{const L=__janggi.legal();return L[${k}*3+5]})()`),fr=m&127,to=m>>7;for(const q of [fr,to]){const c=JSON.parse(await st(`JSON.stringify(__janggi.pt(${q}))`));await tapAt(...c);await p.sleep(200)}const c0=2*(k+1);ok(await wait(async()=>await n()>=c0,14000),'내가 두고 판다가 뒀다',await n());await p.sleep(500)}}
  await p.sleep(500);await shot('g1');const had=await n();
  await press('#bMenu');await p.sleep(700);ok(await vis('setupWrap')&&await vis('resumeBtn'),'메뉴 → 이어하기 단추');await shot('res0');
  await press('#resumeBtn');await p.sleep(900);ok(await vis('game')&&await n()===had,'이어하기 → 두던 판',[had,await n()]);
  await press('#bMenu');await p.sleep(500);await press('.mode[data-mode=local]');
  if(g==='omok'){await press('#startBtn');await p.sleep(700);for(let i=0;i<5;i++){await put(3+i,5);await p.sleep(260);if(i<4){await put(3+i,9);await p.sleep(260)}}}
  else if(g==='janggi'){await press('#startBtn');await p.sleep(700);await press('#bResign');await p.sleep(500);const c=await st(`(()=>{const b=[...document.querySelectorAll('button[data-v="1"]')].find(e=>e.textContent==='✓');if(!b)return null;const r=b.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);if(c)await tapAt(...c)}
  else{await press('#startBtn');await p.sleep(900);const t0=Date.now();let q=0;
    while(Date.now()-t0<100000){const m=await st(`(()=>{const R=__reversiV2,G=R.G;if(G.over)return -2;if(!R.canAct())return -1;return R.E.moves(G.board,G.turn)[0]})()`);if(m===-2)break;if(m==null||m<0){await p.sleep(120);continue}q++;await put(m&7,m>>3);await p.sleep(60)}
    ok(q>20,'끝까지 뒀다',q)}
  ok(await until('endOv',16000),'끝 카드');await p.sleep(1200);await shot('end');
  const cut=await st(`(()=>{const r=document.querySelector('#endOv .modal').getBoundingClientRect();return [Math.round(r.top),Math.round(r.bottom),innerHeight]})()`);ok(cut[0]>=0&&cut[1]<=cut[2],'끝 카드가 화면 안',cut);
  await press('#bAgain');await p.sleep(900);ok(await vis('game')&&!(await vis('endOv')),'한 판 더');
};
RUN.roulette=async({p,v,press,tapAt,shot,type,vis,until,ok,names})=>{
  await press('.st-add input');await type('민수, 지영, 철수, 하늘');await press('.st-add button');await p.sleep(200);await p.eval('document.activeElement.blur()');await p.sleep(400);
  ok((await names()).join()==='민수,지영,철수,하늘','이름 넣기',await names());await shot('set');
  await press('#startBtn');await p.sleep(700);ok(await vis('gameScreen')&&!(await vis('setupWrap')),'시작 → 돌림판');
  const spin=async()=>{const c=await p.eval(`(()=>{const r=wheelCanvas.getBoundingClientRect();return[r.left+cx,r.top+cy]})()`);await tapAt(...c)};
  await spin();await p.sleep(1200);await shot('spin');ok(await until('resultScreen',25000),'결과');await p.sleep(900);await shot('res');
  await press('#replayBtn');await p.sleep(700);ok(await vis('gameScreen')&&!(await vis('resultScreen')),'다시 돌리기 → 바로 돌림판');
  if(!(await p.eval(`!!window.spinning||typeof isSpinning!=='undefined'&&isSpinning`)))await spin();ok(await until('resultScreen',25000),'두 번째 결과');await p.sleep(700);
  await press('#backToSetupBtn');await p.sleep(600);ok(await vis('setupWrap')&&(await names()).join()==='민수,지영,철수,하늘','명단 바꾸기 → 이름 그대로',await names());await shot('back');
};
RUN.ladder=async({p,v,press,tapAt,shot,type,vis,until,ok,names})=>{
  await press('.st-add input');await type('민수, 지영, 철수, 하늘');await press('.st-add button');await p.sleep(200);await p.eval('document.activeElement.blur()');await p.sleep(400);
  ok((await names()).join()==='민수,지영,철수,하늘','이름 넣기',await names());await press('.preset-btn[data-preset]');await press('#modeRow [data-m=seq]');await p.sleep(200);await shot('set');
  const play=async k=>{let n=0;const t0=Date.now();while(Date.now()-t0<45000&&!(await vis('resultScreen'))){const r=await p.eval(`(()=>{const r=document.getElementById('gameCanvas').getBoundingClientRect();return[r.left,r.top,r.width,r.height]})()`);await tapAt(r[0]+r[2]/2,r[1]+r[3]/2);n++;if(n===3)await shot(k);await p.sleep(450)}return vis('resultScreen')};
  await press('#startBtn');await p.sleep(900);ok(await vis('gameWrap')&&!(await vis('setupWrap')),'시작 → 사다리');await shot('g0');
  ok(await play('g1'),'한 명씩 누르면 결과까지');await p.sleep(900);await shot('res');
  await press('#againBtn');await p.sleep(800);ok(!(await vis('resultScreen'))&&!(await vis('setupWrap')),'다시 하기 → 바로 새 사다리');
  await press('#backBtn');await p.sleep(600);ok(await vis('setupWrap')&&(await names()).join()==='민수,지영,철수,하늘','명단 바꾸기 → 이름 그대로',await names());
  await press('#modeRow [data-m=all]');await press('#startBtn');await p.sleep(900);ok(await play('all'),'한꺼번에');await p.sleep(600);
  await press('#replayBtn');await p.sleep(600);ok(await vis('setupWrap'),'결과 → 명단 바꾸기');await shot('back');
};
RUN['car-racing']=RUN['glory-racing']=async({p,g,v,press,shot,type,vis,until,ok,names})=>{
  await press('.st-add input');await type('민수, 지영, 철수, 하늘, 유진');await press('.st-add button');await p.sleep(200);
  for(let i=0;i<6;i++)await press('.st-step[data-range=gameSpeed] button:last-of-type');
  if(g==='car-racing'){await press('.st-step[data-range=lapCount] button:first-of-type');await press('#rewardSeg [data-rm=ratio]');await press('#rewardTotalAmount');await type('50000');await press('.rw-row input');await type('60');await press('.rw-row:nth-child(2) input');await type('40')}
  else{for(let i=0;i<6;i++)await press('.st-step[data-range=raceTime] button:first-of-type');await press('#lunchPick [data-v=coffee]')}
  await p.sleep(200);await shot('set');await press('#startBtn');await p.sleep(6500);await shot('play');
  ok(await until('resultScreen',60000),'결과 화면');await p.sleep(1100);await shot('res');
  const t=await p.eval(`document.getElementById('finalRankings').innerText`);ok(['민수','지영','철수','하늘','유진'].every(n=>t.includes(n)),'다섯 명 모두 순위에');
  await press(g==='glory-racing'?'#raceAgainBtn':'#againBtn');await p.sleep(5200);ok(!(await vis('setupWrap'))&&!(await vis('resultScreen')),'다시 하기 → 바로 경주');
  await p.eval(`window.confirm=()=>true;document.getElementById('exitBtn').click()`);await p.sleep(500);ok(await vis('setupWrap')&&(await names()).join()==='민수,지영,철수,하늘,유진','나가기 → 이름 그대로',await names());
};
export default async function(p){
  await p.cdp('Network.enable');await p.cdp('Network.setBlockedURLs',{urls:['*googletagmanager*','*googlesyndication*','*google-analytics*','*kakaocdn*','*kakao.com*','*doubleclick*']});
  const g=process.env.G||'roulette',v=process.env.V||'p',[w,h,mobile]=V[v];let bad=0;
  await p.open('/games/'+g+'/',{w,h,dpr:1,mobile,clear:true,storage:{luckyplz_lang:process.env.L||'ko'},settle:1000});
  const ok=(c,t,x)=>{if(!c)bad++;console.log(c?'PASS':'FAIL',g,v,t,x===undefined?'':JSON.stringify(x))};
  const tapAt=async(x,y)=>{if(mobile)await p.tap(x,y);else{await p.mouse(x,y);await p.mouse(x,y,'mousePressed');await p.mouse(x,y,'mouseReleased')}};
  const press=async q=>{const c=await p.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(q)})].find(x=>x.getClientRects().length);if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);return [x,y,!!t&&(t===e||e.contains(t)),t&&(t.id||t.className)]})()`);
    if(!c)return ok(false,'없음 '+q);if(!c[2])ok(false,'가려져 있다 '+q,c[3]);await tapAt(c[0],c[1]);await p.sleep(90)};
  const shot=k=>O?p.shot(O+'/rn_'+g+'_'+v+'_'+k+'.png'):null,type=text=>p.cdp('Input.insertText',{text});
  const vis=id=>p.eval(`(()=>{const e=document.getElementById(${JSON.stringify(id)});return !!e&&getComputedStyle(e).display!=='none'&&e.getClientRects().length>0})()`);
  const until=async(id,ms)=>{const t0=Date.now();while(Date.now()-t0<ms){if(await vis(id))return true;await p.sleep(250)}return false};
  const names=async()=>JSON.parse(await p.eval(`JSON.stringify([...document.querySelectorAll('.st-chips .st-chip input')].map(e=>e.value).filter(Boolean))`));
  await RUN[g]({p,g,v,w,h,mobile,press,tapAt,shot,type,vis,until,ok,names});
  if(p.errors.length)ok(false,'페이지 오류',p.errors.slice(0,6));
  console.log(bad?'실패 '+bad:'전부 통과',g,v);if(bad)process.exitCode=1;
}
