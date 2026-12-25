/* 버거 셰프 — 멈춘 화면을 누르면 이어지는가, 그 손길이 재료나 다른 단추로 새지 않는가 (진짜 터치·마우스·키)
   node scripts/firstplay/pause_burger.mjs <칸>      VP=360x640,390x844,844x390,1280x800  BASE=http://127.0.0.1:8080  SHOT=<사진 폴더>  LIMIT=200
   멈추는 길 셋을 다 본다: ① 위쪽 단추·Space ② 앱을 나갔다 와서 뜬 '계속하기' 창 ③ 창은 보이는데 다른 창을 보느라 멈춘 판.
   앱 나가기는 흉내다(visibilitychange·blur 를 보낸다) — 실제 폰에서 나갔다 오는 것은 따로 봐야 한다.
   잇따라 누르는 시험은 누름이 제때 닿은 것만 센다 — 바쁜 컴퓨터에서는 1초 넘게 늦게 닿아, 버려야 할 누름이 제대로 된 새 누름이 된다 */
import { mkdirSync } from 'node:fs'; import { attach, sleep } from './attach.mjs';
const base = process.env.BASE || 'http://127.0.0.1:8080', VP = (process.env.VP || '360x640,390x844,844x390,1280x800').split(','), SHOT = process.env.SHOT; if (SHOT) mkdirSync(SHOT, { recursive: true });
/* 접시로 간 누름 · 눌린 단추 · 멈추거나 이어진 뒤 마지막 누름까지의 시간(gap) · 창이 뜬 뒤 누름까지의 시간(late) — 재기만 한다 */
const HOOK = `(()=>{window.__n={tap:0,click:[],at:0,gap:0,shown:0};const o=onTap,q=syncPauseUI,now=()=>performance.now();
  onTap=function(){__n.tap++;return o.apply(this,arguments)};syncPauseUI=function(){__n.at=now();return q.apply(this,arguments)};
  addEventListener('pointerdown',()=>{sessionStorage.gap=__n.gap=Math.round(now()-__n.at);if(__n.shown)sessionStorage.late=Math.round(now()-__n.shown)},true);
  addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button,a');if(b)__n.click.push(b.id||b.className||b.textContent.slice(0,12))},true)})()`;
const STATE = `typeof paused==='undefined'?{left:location.pathname}:{p:paused,r:running,g:progress,s:score,c:combo,t:timeLeft,n:__n.tap,k:__n.click.splice(0).join(' '),gap:__n.gap,win:LpAutoPause.isShowing(),mute:!!(window.LpAway&&LpAway.held())}`;
const vis = v => `(()=>{for(const [k,x] of [['hidden',${v === 'hidden'}],['visibilityState','${v}']])Object.defineProperty(document,k,{configurable:true,get:()=>x});document.dispatchEvent(new Event('visibilitychange'))})()`;
const SHOWN = `new Promise(r=>{const e=performance.now()+4000,f=()=>LpAutoPause.isShowing()||performance.now()>e?r(__n.shown=performance.now()):setTimeout(f,4);f()})`;
const A = await attach(process.argv[2] || 'fpa'); let bad = 0;
async function one(vp) {
  const [w, h] = vp.split('x').map(Number), t = await A.tab({ w, h, base, url: '/games/burger/' }), st = () => t.ev(STATE), shot = n => SHOT ? t.shot(`${SHOT}/${vp}-${n}.png`) : 0;
  const ok = (name, good, more) => { if (!good) bad++; console.log(`${vp} ${good ? 'ok ' : '★  '} ${name}${good ? '' : '  ' + JSON.stringify(more)}`); };
  const at = (x, y) => t.ev(`(()=>{const r=canvas.getBoundingClientRect();return [r.left+(${x})*r.width/W,r.top+(${y})*r.height/H]})()`), box = s => t.ev(`(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  const plate = right => at(`PLATE_ROW_X0+TAP_IDS.findIndex(d=>(d===sample[progress])===${right})*(PLATE_W+PLATE_GAP)+PLATE_W/2`, 'PLATE_ROW_Y+10');      /* 접시 윗부분 — 눕힌 폰에서는 그 아래가 이동 단추 줄에 닿는다 */
  const touch = (type, p) => t.c.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [] }), mouse = (type, [x, y]) => t.c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  const down = p => t.pc ? mouse('mousePressed', p) : touch('touchStart', p), up = p => t.pc ? mouse('mouseReleased', p) : touch('touchEnd');
  const space = () => Promise.all(['keyDown', 'keyUp'].map(type => t.c.send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: type === 'keyDown' ? ' ' : undefined })));
  const seq = async steps => { const q = []; for (const [f, ms] of steps) { q.push(f()); await sleep(ms); } await Promise.all(q); };      /* 답을 기다리지 않고 제 박자로 보낸다 */
  const fresh = () => t.ev('timeLeft=timeLevelBudget');      /* 재는 동안 시간 초과로 끝나지 않게 */
  const begin = async () => { await t.ev(HOOK); await t.tap(...await box('#ovBtn')); await sleep(700); }, again = async () => { await t.go(base + '/games/burger/'); await sleep(1500); await begin(); };
  /* 이어진 뒤가 멈추기 전과 같은가 — 재료 누름 0, 진행·점수·콤보 그대로, -2초 없음, 다른 단추 안 눌림, 창과 소리 막힘이 걷힘 */
  const same = (a, b, clicks = '') => b.r && !b.p && !b.win && !b.mute && a.n === b.n && a.g === b.g && a.s === b.s && a.c === b.c && a.t - b.t < 1.6 && b.k === clicks;
  const pause = async () => { await fresh(); if (t.pc) await space(); else await t.tap(...await box('#pauseBtn')); await sleep(600); };
  const away = async () => { await sleep(400); await fresh(); await t.ev(vis('hidden')); await sleep(120); await t.ev(vis('visible')); await t.ev(SHOWN); await sleep(600); };
  /* 두 번 톡톡 — 첫 누름에 이어지고, 0.3초 안의 두 번째는 재료로 새지 않는다 */
  const twice = async (name, prep, where) => { for (let i = 1; ; i++) {
    await prep(); const p = await where(), a = await st(); await seq([[() => down(p), 50], [() => up(p), 90], [() => down(p), 50], [() => up(p), 150]]);
    const b = await st(); if (b.gap < 280 || i > 4) return ok(name, same(a, b), [a, b]);
  } };

  await begin(); await t.tap(...await plate(true)); await sleep(150); let a = await st(), b; ok('시작하고 첫 재료를 맞게 놓았다', a.r && a.g === 1 && a.n === 1, a);
  const mid = await at('W/2', 'H/2+16'), wrong = () => plate(false), btn = await box('#pauseBtn');      /* 단추 자리는 시작한 뒤에 잰다 — 시작하면 옮겨진다 */
  /* 멈춘 직후에 닿은 손길 — 접시 자리에도, 그 위에 곧 뜨는 이동 단추 줄에도 */
  const early = async (name, p) => { for (let i = 1; ; i++) {
    await fresh(); a = await st(); await seq([...(t.pc ? [[space, 60]] : [[() => down(btn), 40], [() => up(btn), 60]]), [() => down(p), 40], [() => up(p), 80]]);
    b = await st(); const gap = +await t.ev('sessionStorage.gap'); const done = gap < 280 || i > 4; if (done) ok(name, b.p && b.n === a.n, [gap, a, b]); if (b.left) await again(); if (done) return;
  } };
  await early('멈춘 직후 접시에 남은 손길은 풀지도 세지도 않는다', await wrong()); await sleep(400); await shot('pause'); const row = await box('#lpPauseNav [data-lp-nav="main"]');
  a = await st(); await t.tap(...mid); await sleep(120); b = await st(); ok('한가운데를 누르면 이어진다', same(a, b), [a, b]);
  await sleep(350); await early('멈춘 직후 그 자리에 뜨는 전체 홈으로도 새지 않는다', row); await sleep(200); await t.tap(...mid); await sleep(400);
  await twice('틀린 접시 자리를 두 번 톡톡 눌러도 이어지기만 한다', pause, wrong);
  await sleep(350); await fresh(); a = await st(); await t.tap(...await plate(true)); await sleep(120); b = await st(); ok('그 다음 누름은 재료로 들어간다', b.n === a.n + 1 && b.c === a.c + 1, [a, b]);

  if (t.pc) {
    await sleep(400); await fresh(); const p = await plate(true); await down(p); await space(); await sleep(350); await up(p); await sleep(80); b = await st(); ok('멈추기 전부터 누르고 있던 손을 떼도 안 풀린다', b.p, b);
    ok('멈춘 판 위에서는 손 모양 커서', await t.ev(`getComputedStyle(canvas).cursor==='pointer'`)); await space(); await sleep(80); b = await st(); ok('Space 로도 이어진다', !b.p && b.r, b); await pause();
  } else {
    await pause(); await seq([[() => touch('touchStart', mid), 20], ...[1, 2, 3, 4, 5, 6].map(i => [() => touch('touchMove', [mid[0], mid[1] - i * 18]), 12]), [() => touch('touchEnd'), 100]]); b = await st(); ok('쓸어 넘기는 손길에는 안 풀린다', b.p, b);
  }
  /* 손으로 멈춰 둔 채 나갔다 오기 — 창 없이 이 화면 그대로 */
  await t.ev(vis('hidden')); await sleep(120); await t.ev(vis('visible')); await sleep(300); a = await st(); ok('멈춰 두고 나갔다 오면 창 없이 그대로', a.p && !a.win, a);
  await t.tap(...mid); await sleep(120); b = await st(); ok('  한가운데를 누르면 이어진다', same(a, b), [a, b]);

  /* 놀다가 나갔다 오기 — 공용 창이 뜬다. 화면 한가운데는 '계속하기' 7px 위라 PC 에서는 눌러도 아무 일이 없었다 */
  await away(); a = await st(); ok('놀다가 나갔다 오면 계속하기 창', a.p && a.win, a); await shot('away'); const home = await box('.lp-ap-ov [data-lp-nav="main"]');
  await twice('  창의 글자를 두 번 톡톡 눌러도 이어지기만 한다', async () => { if (!(await st()).win) await away(); }, () => box('.lp-ap-s'));
  await twice('  화면 한가운데를 두 번 톡톡', away, () => [w / 2, h / 2]); await twice('  계속하기를 두 번 톡톡', away, () => box('.lp-ap-go'));
  if (t.pc) { await away(); a = await st(); await space(); await sleep(120); b = await st(); ok('  창에서 Space 로도 이어진다', same(a, b, 'lp-ap-go'), [a, b]); }

  /* 창은 보이는데 다른 창을 보느라 멈춘 판 — 게임판을 눌러 돌아온다 */
  const look = async () => { await fresh(); await sleep(450); await t.ev(`dispatchEvent(new Event('blur'))`); await sleep(400); return st(); };
  a = await look(); ok('다른 창을 보면 멈춘다', a.p && !a.win, a); await down(mid); await up(mid); await t.ev(`dispatchEvent(new Event('focus'))`); await sleep(300); b = await st(); ok('  게임판을 누르면 이어지고, 이어진 판 위로 창이 뜨지 않는다', same(a, b), [a, b]);
  a = await look(); await down(mid); await t.ev(`dispatchEvent(new Event('focus'))`); await t.ev(SHOWN); const popped = (await st()).win; await up(mid); await sleep(150); b = await st(); ok('  누르는 사이 창이 떠도 이어지고 창은 치워진다', popped && same(a, b), [popped, a, b]);

  /* 창이 막 뜬 자리를 누른 손길 — '전체 홈'으로 나가 버리지 않는다. 창을 보고 누르면 나간다 */
  for (let i = 1; ; i++) {
    await fresh(); await sleep(400); await t.ev(vis('hidden')); await sleep(120); await seq([[() => t.ev(vis('visible') + ';' + SHOWN), 130], [() => down(home), 40], [() => up(home), 600]]);
    b = await st(); const late = +await t.ev('sessionStorage.late'); if (late < 380 && (b.win || b.left) || i > 4) { ok('창이 뜨자마자 그 자리의 전체 홈에 걸린 손길은 버린다', b.p && b.win, [late, b]); break; }
    if (b.left) await again();
  }
  await sleep(300); await down(home); await up(home); for (let i = 0; i < 20 && /games/.test(b = await t.ev('location.pathname')); i++) await sleep(300); ok('  창을 보고 다시 누르면 전체 홈으로 간다', !/games/.test(b), b);
  ok('페이지 오류 0', !t.errors.length, t.errors.slice(0, 2)); await t.close();
}
for (const vp of VP) await one(vp);
console.log(bad ? `★ ${bad}가지가 어긋났다` : '모두 통과'); A.end(); process.exit(bad ? 1 : 0);
