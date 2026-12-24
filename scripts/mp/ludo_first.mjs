/* 루도 방 — 2026-12-25 첫 판 규칙(말 2개 · 말 둘 출발 · 삼세번 · 잡힌 흔적)이 방에서도 그대로인가
   node scripts/mp/ludo_first.mjs        사람 2 + 봇 2, 한 판을 끝까지 두고 '한 판 더'까지 · 약 1분
   로컬 중계만 쓴다. MP_PORT(기본 8461) · MP_SCRATCH · MP_SHOTS */
import { startRelay } from './relay.mjs';
import { Edge, R, ok, sleep } from './h.mjs';
import { gamePage, closePages, openRoom, inviteToLocal, eqAll } from './turn_h.mjs';
const HK = '__ludoV2', k = HK + '.K';
const relay = await startRelay({ port: +(process.env.MP_PORT || 8461) }), E = new Edge(relay.base);
let pages = [];
/* 페이지 안에서 상태가 바뀔 때마다 적는다: 잇달아 못 움직인 최댓값 · 잡힌 흔적이 카드에 보였나 · 봇 차례 길이 */
const WATCH = `(()=>{const W=window.__w={dry:0,hits:0,shown:0,miss:0,third:0,aids:0};let last=0;setInterval(()=>{const V=${HK}.V;if(!V||V.phase!=='play'||window.__ludo.busy)return;if(V.aid===last)return;last=V.aid;W.aids++;
 (V.dry||[]).forEach(d=>W.dry=Math.max(W.dry,d));if(V.last&&V.last.third)W.third++;
 (V.hit||[]).forEach((h,i)=>{const el=document.querySelector('.pp[data-seat="'+i+'"] .pp-hit');const on=el&&el.classList.contains('show');if(h.length){W.hits++;if(on&&el.textContent.trim())W.shown++;else W.miss++}else if(on)W.miss++})},40);return 1})()`;
try {
    await E.start();
    const H = await gamePage(E, 'fH', { nick: 'Ann' }); pages.push(H);
    await H.nav('/games/ludo/index.html?rooms=v2'); await H.wait('!!window.' + HK, 15000); await openRoom(H, HK); await H.wait(`${HK}.on&&${k}.room.isHost`, 20000);
    const url = await H.ev(`${k}.inviteUrl()`), g = await gamePage(E, 'fG', { nick: 'Bob' }); pages.push(g);
    await g.nav(inviteToLocal(url, E.base)); await g.wait(`window.${HK}&&${HK}.on`, 25000);
    await H.ev(`${k}.addBot()`); await sleep(300); await H.ev(`${k}.addBot()`); await g.ev(`${k}.ready(true)`); await H.ev(`${k}.setOpt('fast',true)`); await sleep(500);
    await H.shot('first_lobby');
    for (const p of pages) await p.ev(WATCH);
    await H.ev(`${k}.start()`);
    let eq = await eqAll(pages, `${k}.S().phase==='playing'&&${k}.S().game.sid`, 15000);
    const tok = await g.ev(`JSON.stringify(${k}.S().game.tok)`), op = await g.ev(`JSON.stringify(${k}.S().game.opts)`);
    ok('L1', /"len":2/.test(op) && /"easy":true/.test(op) && /"fast":true/.test(op), '아무것도 안 바꾸면 말 2개 · 쉬운 출발', op);
    ok('L2', eq.ok && tok === JSON.stringify([0, 1, 2, 3].map(() => [0, 0, 56, 56])), '말 둘은 출발칸 · 안 쓰는 말은 집', tok);
    const t0 = Date.now(); let shot = 0;
    while (Date.now() - t0 < 200000) {
        for (const p of pages) await p.ev(`(()=>{const L=${HK};if(L.canRoll()){L.act('roll');return 1}if(L.canMove()){L.act('move',L.V.legal[L.V.legal.length-1]);return 2}return 0})()`).catch(() => 0);
        if (!shot && await g.ev(`!!document.querySelector('.pp-hit.show')`)) { shot = 1; await g.shot('first_hit_guest'); await H.shot('first_hit_host'); }
        if (await H.ev(`${k}.S().phase==='result'`)) break;
        await sleep(150);
    }
    const secs = Math.round((Date.now() - t0) / 1000);
    eq = await eqAll(pages, `${k}.S().phase==='result'&&${k}.S().game.order.join()`, 8000);
    ok('L3', eq.ok, '한 판이 끝까지 가고 두 화면의 순위가 같다', { order: eq.v || eq.vals, secs });
    await sleep(3500);
    const W = await Promise.all(pages.map(p => p.ev(`window.__w`)));
    ok('L4', W.every(w => w.dry <= 2), '아무도 세 번 잇달아 못 움직이지 않는다', W);
    ok('L5', W.every(w => w.miss === 0) && W.some(w => w.shown > 0), '잡힌 흔적이 두 화면의 자리 카드에 나왔다가 지워진다', W.map(w => [w.hits, w.shown, w.miss]));
    const vis = await Promise.all(pages.map(p => p.ev(`document.getElementById('result').classList.contains('show')`)));
    ok('L6', vis.every(Boolean), '결과 화면이 두 곳에 뜬다', vis); await g.shot('first_result_guest');
    const sid = await H.ev(`${k}.S().game.sid`);
    await H.ev(`document.getElementById('btnAgain').click()`); await sleep(1200);
    await g.ev(`${k}.S().phase==='lobby'&&${k}.ready(true)`); await sleep(500); await H.ev(`${k}.S().phase==='lobby'&&${k}.start()`);
    eq = await eqAll(pages, `${k}.S().phase==='playing'&&${k}.S().game.sid!=='${sid}'&&${k}.S().game.sid`, 12000);
    ok('L7', eq.ok, "'한 판 더'로 새 판이 두 화면에서 시작한다", eq.ok ? eq.v : eq.vals);
    const exc = pages.map(p => p.exc.slice(0, 3)).filter(x => x.length); ok('L8', !exc.length, '페이지 예외 0', exc);
} catch (e) { ok('RUN', false, 'runner crashed', String(e && e.stack || e).slice(0, 700)); }
finally { await closePages(E, pages); await E.stop(); await relay.stop(); }
const fail = R.rows.filter(r => !r.pass).length;
console.log((R.rows.length - fail) + ' pass / ' + fail + ' fail'); process.exit(fail ? 1 : 0);
