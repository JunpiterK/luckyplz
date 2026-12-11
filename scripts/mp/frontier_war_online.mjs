/* 링크 워 — 온라인(Rooms v2 턴 커널, drive:'game' 동시 턴) 시험 W1~W12: 방장 1 + 게스트 1 + 봇 1 (로컬 릴레이, 실제 게임 페이지)
   node scripts/mp/frontier_war_online.mjs   (포트 PORT=8692 · 스크린샷 MP_SHOTS=<폴더> · 프로필 MP_SCRATCH) */
import fs from 'node:fs';
import path from 'node:path';
const WT = new URL('./', import.meta.url).href;
const { startRelay } = await import(WT + 'relay.mjs');
const { Edge, sleep, ok, R } = await import(WT + 'h.mjs');
const { gamePage, inviteToLocal, eqAll } = await import(WT + 'turn_h.mjs');
const OUT = process.env.MP_SHOTS || null; if (OUT) fs.mkdirSync(OUT, { recursive: true });
const relay = await startRelay({ port: +(process.env.PORT || 8692) });
const E = new Edge(relay.base);
await E.start();
const k = '__fw.K';
const shot = async (P, name) => { if (!OUT) return; try { const r = await P.c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, 'fw_' + name + '.png'), Buffer.from(r.data, 'base64')); } catch (_) {} };
async function mk(label, nick, lang) {
    const P = await gamePage(E, label, { nick, lang });
    await P.c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    return P;
}
const st = (P) => P.ev('JSON.stringify(__fw.state())').then(JSON.parse);
/* 이 기기의 좌석으로 레벨 1 봇이 고른 명령을 화면 경로(View.setOrders → confirm)로 낸다 */
const SUBMIT = `(()=>{const S=__fw.K.S(),st=S.game.st,me=__fw.K.seat();const o=SZFR.bot(1)(st,me,SZFR.rng(st.r*7+me+1))||[];__fw.submit(o);return o.length})()`;
let H, G, all = [];
try {
    H = await mk('wH', 'Ann', 'ko');
    await H.nav('/games/frontier-war/index.html');
    await H.wait('!!window.__fw', 15000);
    await shot(H, '00_home');
    await H.ev('__fw.create()');
    await H.wait(`${k}&&${k}.room&&${k}.isHost`, 20000);
    const url = await H.ev(`${k}.inviteUrl()`);
    ok('W1', /\/games\/frontier-war\/\?r=[A-Z0-9]{6}/.test(url), '방 만들기 → 초대 링크', url.replace(/#.*/, '#…'));
    G = await mk('wG', 'Bob', 'en');
    await G.nav(inviteToLocal(url, E.base));
    await G.wait('window.__fw&&__fw.K&&__fw.K.room', 25000);
    all = [H, G];
    let eq = await eqAll(all, `${k}.S().roster.map(m=>m.r+':'+(m.seat==null?'-':m.seat)).sort().join(',')`);
    ok('W2', eq.ok && /host:0/.test(eq.v) && /player:1/.test(eq.v), '링크 참가 → 명단 동일', eq.ok ? eq.v : eq.vals);
    await H.ev(`${k}.addBot()`); await sleep(500);
    await H.ev(`${k}.room.setState(S=>{S.opts=S.opts||{};S.opts.tm=5})`);   /* 시험 속도: 마감 5초 */
    await G.ev(`${k}.ready(true)`); await sleep(700);
    await shot(H, '01_lobby_host'); await shot(G, '01_lobby_guest');
    const can = await H.ev(`${k}.canStart()`);
    await H.ev(`__fw.start()`);
    if (process.env.MP_DEBUG) { await sleep(2500); console.log('DBG', JSON.stringify(await st(H)), H.exc, H.log.slice(-6)); }
    eq = await eqAll(all, `(()=>{const s=__fw.state();return s.phase==='playing'&&s.n===3&&s.map==='m2'&&s.r===1&&s.hasView?'ok':''})()`, 20000);
    ok('W3', can === true && eq.ok, '봇 1 + 사람 2 → 시작 · 3석 m2 · 두 화면 같은 판', { can, v: eq.ok ? eq.v : eq.vals });
    const s0 = await Promise.all(all.map(st));
    ok('W4', s0[0].pub === s0[1].pub && s0[0].my === 0 && s0[1].my === 1 && s0[0].bots.join() === 'false,false,true', '공개 상태 해시 동일 · 좌석 0/1 · 2번은 봇', s0.map(s => s.pub + ':' + s.my));
    const seedLeak = await G.ev(`__fw.K.S().game.st.seed`);
    ok('W5', seedLeak === 0, '시드는 공개 상태에 없음', seedLeak);

    let goal = 1, shotMid = false;
    const roundOK = async (label) => {
        const e = await eqAll(all, `(()=>{const s=__fw.state();return s.r===${goal}&&!s.busy?s.pub:''})()`, 40000);
        if (!e.ok) throw new Error(label + ' not synced ' + JSON.stringify(e.vals));
        return e.v;
    };
    const rec = [];
    /* 1·2 라운드: 둘 다 낸다 */
    for (let i = 0; i < 2; i++) {
        await roundOK('r' + goal);
        await H.ev(SUBMIT);
        if (i === 0) { await sleep(400); await shot(H, '02_orders_host'); await shot(G, '02_orders_guest_waiting'); }
        const f = await eqAll(all, `__fw.state().sub&&__fw.state().sub[0]===1?'1':''`, 8000);
        await G.ev(SUBMIT);
        goal++;
        if (i === 0) { await sleep(900); await shot(H, '03_resolve_mid'); }
        const h = await roundOK('r' + goal);
        rec.push(['both', f.ok, h]);
    }
    ok('W6', rec.every(r => r[1] && r[2]), '2라운드: 방장 제출 깃발이 양쪽에 보임 → 둘 다 내면 즉시 해결 · 해시 동일', rec.map(r => r[1]));
    /* 3 라운드: 게스트가 안 낸다 → 마감에 해결 */
    await roundOK('r' + goal);
    await H.ev(SUBMIT);
    const t0 = Date.now();
    goal++;
    await roundOK('r' + goal);
    const dt = Date.now() - t0;
    ok('W7', dt >= 3000 && dt < 25000, '게스트 미제출 → 마감(5초)에 해결 · 양쪽 해시 동일', dt + 'ms');
    /* 4 라운드 후 게스트 새로고침 */
    await roundOK('r' + goal);
    await H.ev(SUBMIT);
    await G.ev(SUBMIT);
    goal++;
    await roundOK('r' + goal);
    await G.reload2();
    const back = await G.wait(`window.__fw&&__fw.K&&__fw.K.room&&__fw.state().phase==='playing'&&__fw.state().hasView&&__fw.state().my===1`, 40000).then(() => true).catch(() => false);
    ok('W8', back, '게스트 새로고침 → 같은 좌석으로 복귀');
    /* 새로고침이 몇 초 걸리는 동안 5초 마감 라운드가 더 흘러갈 수 있다 — '같은 라운드 이상이면서 두 화면이 같은 해시' 로 본다(2026-12-10 간헐 실패 수정) */
    eq = await eqAll(all, `(()=>{const s=__fw.state();return s.r>=${goal}&&!s.busy?s.r+':'+s.pub:''})()`, 25000);
    ok('W9', eq.ok, '복귀 뒤 공개 상태 해시 동일', eq.ok ? eq.v : eq.vals);
    /* 끝까지 */
    let guard = 0, last = '';
    while (guard++ < 12) {
        const s = await st(H);
        if (s.over) break;
        await roundOK('r' + goal).catch(() => {});
        await Promise.all([H.ev(SUBMIT).catch(() => {}), G.ev(SUBMIT).catch(() => {})]);
        goal++;
        const e = await eqAll(all, `(()=>{const s=__fw.state();return s.r===${goal}||s.over?s.pub:''})()`, 30000);
        if (!e.ok) { const a = await Promise.all(all.map(st)); if (a.some(x => x.over)) break; throw new Error('stuck at ' + goal + ' ' + JSON.stringify(a.map(x => [x.r, x.over, x.sub]))); }
        const a = await Promise.all(all.map(st));
        if (a.some(x => x.over)) break;
    }
    const fin = await eqAll(all, `__fw.state().end?'1':''`, 30000);
    ok('W10', fin.ok, '끝 화면이 양쪽에 뜸');
    await sleep(1500);
    await shot(H, '04_end_host'); await shot(G, '04_end_guest');
    const rk = await Promise.all(all.map(st));
    ok('W11', rk[0].rank === rk[1].rank && rk[0].pub === rk[1].pub && /^\d(,\d)+$/.test(rk[0].rank), '같은 순위 · 같은 최종 상태', rk.map(x => x.rank));
    const gEnd = await G.ev(`!!document.querySelector('.szf-wr-end')&&!![...document.querySelectorAll('.szf-wr-end button')].length`);
    ok('W12', gEnd === true, '게스트 끝 화면 버튼 존재', gEnd);
} catch (e) { ok('RUN', false, 'crashed', String(e && e.stack || e).slice(0, 900)); }
for (const p of all) { if (p && p.exc && p.exc.length) ok('EXC', false, p.label + ' 예외', p.exc.slice(0, 4).join(' || ')); }
await E.stop(); await relay.stop();
const pass = R.rows.filter(r => r.pass).length;
console.log('\n' + pass + ' pass / ' + (R.rows.length - pass) + ' fail');
process.exit(R.rows.every(r => r.pass) ? 0 : 1);
