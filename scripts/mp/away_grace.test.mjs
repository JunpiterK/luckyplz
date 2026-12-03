/* 경기 중 '숨김 좌석' 유예 검증 (2026-12-03, docs/stability/LIFECYCLE_AUDIT_2026-12-03.md P1)
   node scripts/mp/away_grace.test.mjs        (포트 MP_PORT, 기본 8445 · 약 4분)
   - A: 보이던 게스트가 조용해지면(앱이 죽음) 기존대로 20초 뒤 'off'
   - B: 숨김 hb 를 남기고 얼어붙은 게스트(iOS 앱 전환·전화)는 25초엔 'away', 60초 지나 'off'
   - C: 숨긴 채 hb 만 계속 오는 게스트(안드로이드 백그라운드)도 60초 지나면 'off' 로 내려가고, 숨김 hb 로는 되살아나지 않으며,
        화면이 보이면 바로 'on' */
import { startRelay } from './relay.mjs';
import { Edge, R, ok, sleep } from './h.mjs';
import { create, join, closeAll } from './suites.mjs';

const mk = async (E, label, gid) => { const p = await E.page({ label }); await p.go('/games/' + gid + '/'); return p; };
const setVis = (p, v) => p.ev(`(function(){try{Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return ${JSON.stringify(v)}}});Object.defineProperty(document,'hidden',{configurable:true,get:function(){return ${v === 'hidden'}}})}catch(e){}document.dispatchEvent(new Event('visibilitychange'));return document.visibilityState})()`);
const freeze = async (p) => { await p.c.send('Debugger.enable'); await p.c.send('Debugger.pause'); };
const thaw = async (p) => { await p.c.send('Debugger.resume').catch(() => {}); await p.c.send('Debugger.disable').catch(() => {}); };

async function main() {
    const relay = await startRelay({ port: +(process.env.MP_PORT || 8445) });
    const E = new Edge(relay.base);
    try {
        await E.start();
        const H = await mk(E, 'ag-h', 'reversi'), G = await mk(E, 'ag-g', 'reversi');
        try {
            const c = await create(H, { gameId: 'reversi' });
            const j = await join(G, c.url);
            ok('AG0', j.ok, 'guest joins', j);
            /* 경기 중 + 게스트 좌석(판 내용은 필요 없다 — 연결 판정만 본다) */
            await H.ev(`T.room.setState(S=>{S.phase='playing';S.roster.forEach(function(m,i){if(m.r!=='spec'){m.r='player';m.seat=i}})})`);
            await sleep(1500);
            const st = () => H.ev(`(function(){var m=T.room._S.roster.find(function(x){return x.p===${JSON.stringify(j.pid)}});return m?m.c+'/'+m.seat:'none'})()`);
            ok('AG1', /^on\/\d/.test(await st()), 'seated guest is on', await st());

            /* A — 보이는 채 얼어붙음 */
            await freeze(G); const a0 = Date.now();
            await sleep(14000); const a14 = await st();
            await sleep(12000); const a26 = await st();
            ok('AG-A', a14.startsWith('on') && a26.startsWith('off'), 'visible guest silent → on at 14 s, off by 26 s (unchanged)', { a14, a26, s: Math.round((Date.now() - a0) / 1000) });
            await thaw(G); await sleep(3000);
            ok('AG-A2', (await st()).startsWith('on'), 'thawed visible guest → on', await st());

            /* B — 숨김 hb 를 남기고 얼어붙음 */
            await setVis(G, 'hidden'); await sleep(1200);
            const b1 = await st();
            await freeze(G); const b0 = Date.now();
            await sleep(25000); const b25 = await st();
            await sleep(40000); const b65 = await st();
            ok('AG-B', b1.startsWith('away') && b25.startsWith('away') && b65.startsWith('off'), 'hidden then frozen → away at 25 s, off after 60 s', { b1, b25, b65, s: Math.round((Date.now() - b0) / 1000) });
            await thaw(G); await sleep(800); await setVis(G, 'visible'); await sleep(3000);
            ok('AG-B2', (await st()).startsWith('on'), 'returns visible → on', await st());

            /* C — 숨긴 채 hb 는 계속(30초 간격) */
            await setVis(G, 'hidden'); const c0 = Date.now();
            await sleep(25000); const c25 = await st();
            await sleep(40000); const c65 = await st();
            await sleep(30000); const c95 = await st();       /* 그 사이 숨김 hb 가 한 번 더 왔어도 off 유지 */
            ok('AG-C', c25.startsWith('away') && c65.startsWith('off') && c95.startsWith('off'), 'hidden but alive → away at 25 s, off after 60 s, stays off on hidden hb', { c25, c65, c95, s: Math.round((Date.now() - c0) / 1000) });
            await setVis(G, 'visible'); await sleep(3000);
            ok('AG-C2', (await st()).startsWith('on'), 'visible again → on', await st());
        } finally { await closeAll(E, [H, G]); }
    } catch (e) { ok('RUN', false, 'runner crashed', String(e && e.stack || e).slice(0, 900)); }
    finally { await E.stop(); await relay.stop(); }
    const pass = R.rows.filter(r => r.pass).length, fail = R.rows.length - pass;
    console.log('\n| ID | 결과 | 항목 | 비고 |\n|---|---|---|---|');
    R.rows.forEach(r => console.log('| ' + r.id + ' | ' + (r.pass ? 'PASS' : '**FAIL**') + ' | ' + r.name + ' | ' + String(r.info).replace(/\|/g, '/').slice(0, 260) + ' |'));
    console.log('\n' + pass + ' pass / ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
