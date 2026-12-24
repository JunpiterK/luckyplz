/* 루도 — 처음 온 사람의 첫 판을 진짜 터치(폰)·키보드(PC)로 처음부터 끝까지 → '한 판 더' → 톱니바퀴. 제 속도로 두므로 2~5분 걸린다.
   방문 통계·Supabase·광고는 막는다 — 배포 뒤 실제 사이트에서도 돌린다.
     SZ=360x640|390x844|1280x800 [L=ko] [OUT=<사진 폴더>] node scripts/frontier/shot.mjs scripts/firstplay/ludo_round.steps.mjs --base https://luckyplz.com --timeout 415 */
import os from 'node:os';
export default async function (p) {
  await p.cdp('Network.enable'); await p.cdp('Network.setBlockedURLs', { urls: ['*googletagmanager*', '*google-analytics*', '*googlesyndication*', '*supabase.co*', '*doubleclick*', '*/api/p*', '*kakao*'] });
  const Z = process.env.SZ || '360x640', [w, h] = Z.split('x').map(Number), m = w < 900, O = process.env.OUT || os.tmpdir(), tag = (process.env.TAG || 'live') + '_' + Z; let bad = 0;
  const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, x === undefined ? '' : typeof x === 'string' ? x : JSON.stringify(x)) };
  await p.open(process.env.PAGE_ || '/games/ludo/', { w, h, dpr: m ? 2 : 1, mobile: m, clear: true, settle: 1500, storage: { luckyplz_lang: process.env.L || 'ko' } });
  const v = await p.eval(`(async()=>{const b=(document.documentElement.innerHTML.match(/var B="([^"]+)"/)||[])[1],j=await (await fetch('/build.json',{cache:'no-store'})).json();return [b,j.v,location.href]})()`); ck('페이지 판 = build.json', v[0] === v[1], v);
  const hit = id => p.eval(`(()=>{const e=document.getElementById('${id}'),r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);return {x,y,top:Math.round(r.top),bottom:Math.round(r.bottom),in:r.top>=0&&r.bottom<=innerHeight,on:!!(t&&t.closest('#${id}'))}})()`);
  const press = async (x, y) => { if (m) return p.tap(x, y); await p.mouse(x, y); await p.mouse(x, y, 'mousePressed'); await p.sleep(40); await p.mouse(x, y, 'mouseReleased') };
  const key = async k => { const o = { ' ': { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' }, Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' } }[k]; await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...o }); await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...o }) };
  let b = await hit('btnStart'); ck('시작 단추가 첫 화면에 있고 눌린다', b.in && b.on, b); await p.shot(`${O}/${tag}_1.png`);
  await press(b.x, b.y); await p.sleep(400); ck('누르면 판이 열린다', await p.eval(`window.__ludo.V.phase==='play'`), await p.eval(`JSON.stringify([window.__ludo.G.opts.len,window.__ludo.G.opts.easy,window.__ludo.G.tok])`));
  const t0 = Date.now(), T = () => (Date.now() - t0) / 1000; let rolls = 0, choices = 0, first = 0, lastMine = T(), worst = 0, hits = 0, shotHit = false, shotPick = false, stuck = 0, badAim = 0;
  while (T() < +(process.env.MAX || 330)) {
    const s = await p.eval(`(()=>{const L=window.__ludo,V=L.V,c=[...document.querySelectorAll('.pp-hit')].filter(e=>e.offsetWidth&&getComputedStyle(e).visibility!=='hidden'&&+getComputedStyle(e).opacity>.1).length;return {ph:V.phase,roll:L.canRoll(),move:L.canMove(),n:new Set((V.legal||[]).map(t=>V.tok[V.turn][t])).size,aid:V.aid,hit:c,res:document.getElementById('result').classList.contains('show')}})()`);
    if (s.hit) { hits++; if (!shotHit) { shotHit = true; await p.shot(`${O}/${tag}_hit.png`) } }
    if (s.res) break;
    if (s.roll) { worst = Math.max(worst, T() - lastMine); if (m) { const d = await hit('dice'); if (!d.on) badAim++; await press(d.x, d.y) } else await key(' '); rolls++; await p.sleep(120); const r = await p.eval(`window.__ludo.G.aid`); if (r === s.aid) stuck++; lastMine = T(); continue }
    if (s.move && s.n > 1) {
      if (!first) first = T(); choices++; if (!shotPick) { shotPick = true; await p.sleep(350); await p.shot(`${O}/${tag}_pick.png`) }
      const t = await p.eval(`window.__ludo.botPick(JSON.parse(JSON.stringify(window.__ludo.V)))`);
      if (m) { const q = await p.eval(`(()=>{const L=window.__ludo,b=document.getElementById('boardWrap').getBoundingClientRect(),u=(b.width-12)/15,c=L.cellOf(L.V.turn,L.V.tok[L.V.turn][${t}],${t});return [b.x+6+c[0]*u,b.y+6+(c[1]-.3)*u]})()`); await press(q[0], q[1]) } else await key('Enter');
      await p.sleep(200); if (await p.eval(`window.__ludo.G.aid`) === s.aid) { stuck++; await p.eval(`window.__ludo.hostMove(window.__ludo.V.turn,window.__ludo.V.legal[0])`) } lastMine = T(); continue
    }
    await p.sleep(70);
  }
  const over = await p.eval(`window.__ludo.V.phase==='over'`), rank = await p.eval(`(window.__ludo.V.order||[]).indexOf(0)+1`), len = T(); ck('첫 판이 끝까지 간다', over, { 초: Math.round(len), 등수: rank, 굴림: rolls, 고름: choices, 첫고름초: +first.toFixed(1), 내차례사이최장: +worst.toFixed(1), 안먹은누름: stuck, 가려진주사위: badAim });
  await p.sleep(1300); await p.shot(`${O}/${tag}_result.png`); b = await hit('btnAgain'); ck("'한 판 더'가 보이고 눌린다", b.in && b.on, b); const sid = await p.eval(`window.__ludo.G.sid`);
  if (m) await press(b.x, b.y); else await key('Enter'); await p.sleep(700); ck("'한 판 더' → 새 판", await p.eval(`window.__ludo.V.phase==='play'&&window.__ludo.G.sid!==${JSON.stringify(sid)}`));
  const g = await hit('btnMenu').catch(() => null); if (g) { await press(g.x, g.y); await p.sleep(350); ck('톱니바퀴 = 설정', await p.eval(`document.getElementById('optSheet').classList.contains('show')`)) }
  ck('잡힌 꼬리표가 한 번은 보였다', hits > 0, String(hits)); ck('페이지 오류 0', p.errors.length === 0, p.errors.slice(0, 3)); console.log(bad ? '실패 ' + bad : '모두 통과'); if (bad) process.exitCode = 1;
}
