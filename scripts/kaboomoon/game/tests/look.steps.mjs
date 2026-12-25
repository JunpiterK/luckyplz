/* 카붐문 — 화면 사진. 포탄·꼬리·대포가 실제 크기에서 어떻게 보이는지 눈으로 본다.

     node scripts/frontier/shot.mjs scripts/kaboomoon/game/tests/look.steps.mjs --timeout 200

   환경변수: SZ=360x640 · DPR=2.25 · N=4|8|12 · Q=화질 칸(0=가장 좋음, 비우면 0) · TAG=파일 이름 앞머리 · OUT=폴더
            PAGE=games/kaboomoon/ (앞 빗금 없이 — Git Bash 가 빗금으로 시작하는 값을 윈도 경로로 바꾼다. 고치기 전과 견줄 때는 옛 페이지를 다른 이름으로 두고 그 주소를 준다)
            VIEW=wide|close (시점이 있는 판에서만) · SHOTS=찍을 장면 수(기본 2) · AIM=1 당기는 중의 화면(<TAG>_aim.png) · AIMDX·AIMDY=당기는 폭
   헤드리스 Edge 는 그래픽 카드 없이 돌아 프레임이 느리다 → 화질 칸을 고정해 두고 찍는다(안 그러면 느린 기기로 알고 해상도를 낮춘다).
   사진: <TAG>_<n>.png(화면 전체) · <TAG>_<n>_me.png · <TAG>_<n>_ot.png(내 포탄·남의 포탄 둘레를 화소 그대로 4배) */
import fs from 'node:fs';
import path from 'node:path';

const E = process.env, [W, H] = (E.SZ || '360x640').split('x').map(Number), DPR = +(E.DPR || 2.25), N = +(E.N || 4), TAG = E.TAG || 'look', OUT = E.OUT || 'scripts/kaboomoon/game/tests/out', PAGE = '/' + (E.PAGE || 'games/kaboomoon/').replace(/^\/+/, ''), QL = E.Q == null || E.Q === '' ? 0 : +E.Q, SHOTS = +(E.SHOTS || 2);

export default async function (p) {
  /* 옛 판은 한번 낮춘 해상도를 되돌릴 길이 없다 → 페이지가 뜨기 전에 낮추는 함수부터 막아 둔다 */
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window,'KBV',{configurable:true,get:function(){return undefined;},set:function(v){ if(v && !v.quality) v.lowerRes=function(){return false;}; Object.defineProperty(window,'KBV',{value:v,writable:true,configurable:true}); }});` });
  await p.open(PAGE + '?lp_stat=0', { w: W, h: H, dpr: DPR, settle: 1500, clear: true, storage: { lp_stat_me: '1', luckyplz_lang: 'ko' } });
  await p.waitFor(`document.querySelector('#bGo') && !document.querySelector('#bGo').disabled`, 40000);
  /* 화질 고정: 새 판은 KBV.quality, 옛 판은 낮추는 함수를 막는다 */
  await p.eval(`KBV.quality ? KBV.quality(${QL}) : (KBV.lowerRes = function () { return false; })`);
  await p.eval(`(function(){ var b=[].slice.call(document.querySelectorAll('#segN button')).filter(function(x){return x.textContent.trim()==='${N}';})[0]; if(b) b.click(); })()`);
  await p.sleep(200); await p.click('#bGo');
  await p.waitFor(`KBM.m && KBM.m.view.k > 30`, 30000);
  if (E.FX) await p.eval(`(function(){ var v=${JSON.stringify(E.FX)}.split(',').map(Number), f=KBG.fx; if(f){ f.th=v[0]; f.k=v[1]; f.bl=v[2]; f.wt=v[3]; } })()`);      /* 번짐 값을 바꿔 가며 견줄 때: FX=문턱,넓은단,세기,하양 */
  if (E.VIEW) await p.eval(`KBV.look && KBV.look.set && KBV.look.set(${JSON.stringify(E.VIEW)})`);
  const crop = async (file, cx, cy, half) => {
    const url = await p.eval(`(function(){ KBV.render(); var cv=document.getElementById('cv'), d=cv.width/innerWidth, s=Math.round(${half * 2}*d), Z=4, c=document.createElement('canvas'); c.width=c.height=s*Z; var g=c.getContext('2d'); g.imageSmoothingEnabled=false; g.fillStyle='#000'; g.fillRect(0,0,s*Z,s*Z); g.drawImage(cv, Math.round(${cx}*d-s/2), Math.round(${cy}*d-s/2), s, s, 0, 0, s*Z, s*Z); return c.toDataURL('image/png'); })()`);
    const out = path.resolve(process.cwd(), file); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); console.log('crop', out);
  };
  if (E.AIM) {      /* 당기고 있는 동안의 화면: 조준 길·착탄 표시 */
    await p.waitFor(`KBM.m && KBM.m.view.k > 60`, 20000);
    const x0 = W * 0.5, y0 = H * 0.6, ADX = +(E.AIMDX || W * 0.16), ADY = +(E.AIMDY || Math.min(H * 0.15, 110));      /* 당기는 폭(px). 작게 당기면 가까이 떨어져 표적 확대 창이 뜬다 */
    await p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i <= 8; i++) { await p.cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ADX * i / 8, y: y0 + ADY * i / 8, id: 1 }] }); await p.sleep(40); }
    await p.sleep(500); await p.shot(`${OUT}/${TAG}_aim.png`);
    await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  for (let n = 1; n <= SHOTS; n++) {
    await p.eval(`KBM.hold(false)`);
    /* 진짜 손가락으로 한 발: 가운데 아래쪽에서 비스듬히 당겼다 놓는다 */
    const x0 = W * 0.5, y0 = H * 0.62, dx = (n % 2 ? 1 : -1) * W * 0.12, dy = Math.min(H * 0.17, 120);
    await p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i <= 6; i++) { await p.cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / 6, y: y0 + dy * i / 6, id: 1 }] }); await p.sleep(30); }
    await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    /* 내 포탄이 0.3초 넘게 날고, 남의 포탄도 하나는 떠 있을 때 멈춘다(8초 안에 안 되면 있는 대로) */
    const got = await p.eval(`new Promise(function(done){ var n=0, t=setInterval(function(){ var m=KBM.m; n++; if(!m){ clearInterval(t); done(null); return; } var live=m.view.shots.filter(function(s){return !s.pre;}), me=live.filter(function(s){return s.seat===m.seat && s.trail && s.trail.length>=18;}), ot=live.filter(function(s){return s.seat!==m.seat && s.trail && s.trail.length>=10;}); if((me.length&&ot.length)||n>500){ clearInterval(t); KBM.hold(true); var P=function(s){ var q=KBV.scr(s.x,s.y); return [Math.round(q[0]),Math.round(q[1]),s.w||'',Math.round(Math.hypot(s.vx,s.vy))]; }; done({k:m.view.k, me:me.map(P), ot:ot.map(P), all:live.length, counts:KBV.counts, size:KBV.size, cam:{s:KBV.cam.s}}); } },16); })`);
    console.log('scene', n, JSON.stringify(got));
    await p.sleep(120);
    await p.shot(`${OUT}/${TAG}_${n}.png`);
    if (got && got.me[0]) await crop(`${OUT}/${TAG}_${n}_me.png`, got.me[0][0], got.me[0][1], 46);
    if (got && got.ot[0]) await crop(`${OUT}/${TAG}_${n}_ot.png`, got.ot[0][0], got.ot[0][1], 46);
  }
  if (p.errors.length) console.log('errors', JSON.stringify(p.errors.slice(0, 6)));
}
