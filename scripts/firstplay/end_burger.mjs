/* 버거 셰프 — 시간이 끝난 줄 모르고 접시를 계속 치는 손이 결과 카드를 보는가 (진짜 터치)
   node scripts/firstplay/end_burger.mjs <칸> [360x640]      BASE=http://127.0.0.1:8080  YY=.5(접시의 어느 높이를 치나)  STOP=1500(끝나고 몇 ms 뒤에 손이 멎나)  PL=0,1,2,3(접시)  SHOT=<폴더>  LIMIT=150(접시 넷에 1분 반쯤)
   카드의 '다시하기'·'게임 홈'이 접시 자리에 뜬다. 막 뜬 단추에 걸려 새 판이 시작되거나 나가면 ★. 손이 멎은 뒤에는 '다시하기'가 한 번에 눌려야 한다 */
import { mkdirSync } from 'node:fs'; import { attach, sleep } from './attach.mjs';
const E = process.env, [slot = 'fpa', vp = '360x640'] = process.argv.slice(2), [w, h] = vp.split('x').map(Number), PL = (E.PL || '0,1,2,3').split(',').map(Number); if (E.SHOT) mkdirSync(E.SHOT, { recursive: true });
const A = await attach(slot); let bad = 0;
/* 한 판에 한 번만: 끝난 때를 적고, 그때부터 STOP 이 지난 누름은 버린다(손이 멎은 셈). 판이 새로 시작되면 again */
const HOOK = `(()=>{window.__e={end:0,again:0,log:[]};const g=gameOver,s=startGame,now=()=>performance.now();gameOver=function(){__e.end=now();return g.apply(this,arguments)};
  const late=()=>__e.end&&!__e.free&&now()-__e.end>${+(E.STOP || 1500)};for(const k of ['pointerdown','pointerup','touchstart','touchend','click'])addEventListener(k,e=>{if(late()){e.preventDefault();e.stopImmediatePropagation()}},{capture:true,passive:false});
  document.getElementById('overlay').addEventListener('click',e=>{if(e.target.id==='ovBtn')__e.again++},true);addEventListener('pointerdown',e=>{if(__e.end)__e.log.push(Math.round(now()-__e.end)+' '+(e.target.id||e.target.textContent||'').trim().slice(0,8))},true);timeLeft=Math.min(timeLeft,1)})()`;
const mid = s => `(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`;
for (const n of PL) {
  const t = await A.tab({ w, h, base: E.BASE || 'http://127.0.0.1:8080', url: '/games/burger/', save: { luckyplz_lang: 'ko' }, settle: 1500 }), go = await t.ev(mid('#ovBtn')); await t.tap(...go); await sleep(700);
  const p = await t.ev(`(()=>{const r=canvas.getBoundingClientRect();return[r.left+(PLATE_ROW_X0+${n}*(PLATE_W+PLATE_GAP)+PLATE_W/2)*r.width/W,r.top+(PLATE_ROW_Y+PLATE_W*${+(E.YY || .5)})*r.height/H]})()`);
  const touch = (type, on) => t.c.send('Input.dispatchTouchEvent', { type, touchPoints: on ? [{ x: p[0], y: p[1], id: 1 }] : [] }).catch(() => {});
  await t.ev(HOOK); const t0 = Date.now(); while (Date.now() - t0 < 2800) { touch('touchStart', 1); await sleep(50); touch('touchEnd'); await sleep(150); }
  await sleep(700); const r = await t.ev(`window.__e?{again:__e.again,log:__e.log.join(' · '),card:!running&&document.getElementById('ovBtn').checkVisibility({checkVisibilityCSS:true})}:{left:1}`).catch(() => ({ left: 1 }));
  if (E.SHOT) await t.shot(`${E.SHOT}/end-${vp}-${n + 1}.png`);
  let again = null; if (r.card && !r.again) { await t.ev('__e.free=1'); await t.tap(...await t.ev(mid('#ovBtn'))); await sleep(500); again = await t.ev('running&&__e.again===1'); }
  const ok = r.card && !r.again && again; if (!ok) bad++; console.log(`${vp} ${ok ? 'ok ' : '★  '} 접시 ${n + 1} · ${r.left ? '다른 데로 나갔다' : r.again ? '결과를 못 보고 새 판이 시작됐다' : again ? '결과를 보고, 다시하기도 한 번에' : '결과는 봤는데 다시하기가 안 눌렸다'}${ok ? '' : '  ' + (r.log || '')}`);
  await t.close();
}
console.log(bad ? '★ ' + bad : '모두 통과'); A.end(); process.exit(bad ? 1 : 0);
