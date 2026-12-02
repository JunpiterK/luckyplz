/* BNET_UNIFY Core 일반화 검증 — node scripts/mp/bnet_core.test.mjs   (포트 MP_PORT, 기본 8441)
   inviteUrl ?g= · named 토큰 거부 · listing 조건/서명 · 임대(draw 없음/turn 있음) · 오프로드 문자열 불변 · 유예/임대 시계 */
import { startRelay } from './relay.mjs';
import { Edge, R, ok, sleep } from './h.mjs';
import { create, join, closeAll } from './suites.mjs';

const J = JSON.stringify;
const mk = async (E, label, gid, o = {}) => { const p = await E.page(Object.assign({ label }, o)); await p.go('/games/' + gid + '/'); return p; };

async function main() {
    const relay = await startRelay({ port: +(process.env.MP_PORT || 8441) });
    const E = new Edge(relay.base);
    try {
        await E.start();

        /* ── 1) inviteUrl ?g= ─────────────────────────────── */
        for (const gid of ['yut', 'roulette', 'tetris', 'offroad']) {
            const H = await mk(E, 'i-' + gid, gid);
            try {
                const c = await create(H, { gameId: gid });
                const u = new URL(c.url);
                ok('B1-' + gid, u.pathname === '/r/' + c.code && u.search === '?g=' + gid && u.hash.startsWith('#k=' + c.fp), 'inviteUrl carries ?g=' + gid, c.url);
            } finally { await closeAll(E, [H]); }
        }
        {
            const H = await mk(E, 'i-bad', 'yut');
            try {
                const r = await H.ev(`(async()=>{const r=await LpRooms.create({gameId:'yut'});r.gameId='Bad_ID!';const a=r.inviteUrl();r.gameId='lobby';const b=r.inviteUrl();return {a,b}})()`);
                ok('B1-bad', !/\?g=/.test(r.a) && !/\?g=/.test(r.b), 'invalid gameId / lobby → no ?g=', r);
            } finally { await closeAll(E, [H]); }
        }

        /* ── 2) named: 토큰 불인정 · PIN 요구 ─────────────── */
        {
            const H = await mk(E, 'n-h', 'yut'), g1 = await mk(E, 'n-g1', 'yut'), g2 = await mk(E, 'n-g2', 'yut'), g3 = await mk(E, 'n-g3', 'yut');
            try {
                const c = await create(H, { gameId: 'yut', pin: '4321', opts: { access: 'named' } });
                const a = await join(g1, c.url);
                ok('B2a', !a.ok && a.reason === 'pin_required', 'named + link token, no PIN → pin_required', a);
                const b = await join(g2, c.url, { pin: '4321' });
                ok('B2b', b.ok, 'named + link token + PIN → joins', b);
                const H2 = await mk(E, 'n-h2', 'yut');
                const c2 = await create(H2, { gameId: 'yut', pin: '4321', opts: { access: 'public' } });
                const d = await join(g3, c2.url);
                ok('B2c', d.ok, 'non-named + PIN room + link token → joins without PIN (unchanged)', d);
                await closeAll(E, [H2]);
            } finally { await closeAll(E, [H, g1, g2, g3]); }
        }

        /* ── 3) listing ─────────────────────────────────── */
        {
            const H = await mk(E, 'l-h', 'yut'), G = await mk(E, 'l-g', 'yut');
            try {
                const c = await create(H, { gameId: 'yut', opts: { access: 'public' } });
                const card = (o) => Object.assign({ topic: 'x', g: 'yut', code: c.code, title: 'room', seats: 1, max: 4, at: Date.now() }, o || {});
                const L = (o) => H.ev(`T.room.listing(${J(card(o))}).then(x=>x&&{keys:Object.keys(x).sort().join(),pk:!!x.pk,chain:Array.isArray(x.chain),sig:!!x.sig})`);
                const good = await L();
                ok('B3a', good && good.keys === 'card,chain,pk,sig' && good.pk && good.chain && good.sig, 'public lobby host → listing object', good);
                const ver = await H.ev(`(async()=>{const cd=${J(card())};const x=await T.room.listing(cd);const u=LpRooms.util;return {dom:await u.verify(x.pk.sig,'lpr/list/1/'+u.canon(cd),x.sig),wrong:await u.verify(x.pk.sig,'offroad/list/1/'+u.canon(cd),x.sig)}})()`);
                ok('B3b', ver.dom === true && ver.wrong === false, "signature domain 'lpr/list/1/' only", ver);
                const bad1 = await L({ code: 'AAAAAA' }), bad2 = await L({ g: 'ludo' });
                ok('B3c', bad1 === null && bad2 === null, 'wrong code / wrong g → null', { bad1, bad2 });
                await H.ev(`T.room.setState(S=>{S.opts.access='hidden'})`);
                const hid = await L();
                await H.ev(`T.room.setState(S=>{S.opts.access='named'})`);
                const nam = await L();
                await H.ev(`T.room.setState(S=>{S.opts.access='public';S.lock=true})`);
                const lk = await L();
                await H.ev(`T.room.setState(S=>{S.lock=false})`);
                ok('B3d', hid === null && nam && lk === null, 'hidden → null · named ok · lock → null', { hid, nam: !!nam, lk });
                await join(G, c.url);
                const gl = await G.ev(`T.room.listing(${J(card())}).then(x=>x,()=>'threw')`);
                ok('B3e', gl === null, 'guest → null', gl);
                await H.ev(`T.room.setState(S=>{S.phase='playing'})`);
                const pl = await L();
                ok('B3f', pl === null, 'phase≠lobby → null', pl);
                const off = await H.ev(`T.room.offroadListing?T.room.offroadListing(${J(card())}):'none'`);
                ok('B3g', off === null, 'offroadListing unchanged (non-offroad game → null)', off);
            } finally { await closeAll(E, [H, G]); }
        }
        {
            const H = await mk(E, 'lo-h', 'offroad');
            try {
                const c = await create(H, { gameId: 'offroad', opts: { access: 'public' } });
                const card = { topic: 'x', g: 'offroad', code: c.code, title: 't', seats: 1, max: 4, at: Date.now() };
                const x = await H.ev(`T.room.offroadListing(${J(card)}).then(async x=>{const u=LpRooms.util;return x&&{ok:await u.verify(x.pk.sig,'offroad/list/1/'+u.canon(${J(card)}),x.sig)}})`);
                ok('B3h', x && x.ok === true, "offroadListing still signs 'offroad/list/1/'", x);
            } finally { await closeAll(E, [H]); }
        }

        /* ── 4) 임대: draw 없음 / turn 있음 / 별칭 / 오프로드 타이밍 ─── */
        {
            const Y = await mk(E, 'y', 'yut'), D = await mk(E, 'd', 'roulette', { adapter: { kind: 'draw' } }), O = await mk(E, 'o', 'offroad');
            try {
                await create(Y, { gameId: 'yut' }); await create(D, { gameId: 'roulette' }); await create(O, { gameId: 'offroad' });
                const st = (p) => p.ev(`(()=>{const r=T.room;const a=r.lobbyStatus(),b=r.offroadLobbyStatus();return {a,b,same:JSON.stringify(a&&{aw:a.away,w:a.waiting})===JSON.stringify(b&&{aw:b.away,w:b.waiting}),act:r.hostAction(),act2:r.offroadHostAction(),proto:LpRooms._t.Room.prototype.offroadHostAction!==LpRooms._t.Room.prototype.hostAction}})()`);
                const y = await st(Y), d = await st(D), o = await st(O);
                ok('B4a', y.a && y.a.left > 700000 && y.a.left <= 720000 && y.act === true && y.same, 'turn game (yut) has lease: ~12min alone', y);
                ok('B4b', d.a === null && d.b === null && d.act === false, 'draw game → no lease', d);
                ok('B4c', o.a && o.a.left > 700000 && o.a.left <= 720000 && o.act === true && o.same, 'offroad lease unchanged (720000 alone)', o);
                ok('B4d', y.proto && o.proto, 'offroad* names remain (aliases)', { y: y.proto, o: o.proto });
            } finally { await closeAll(E, [Y, D, O]); }
        }
        /* 시계 +13분: 혼자인 turn 방장은 lobby_idle 로 닫히고 draw 방장은 남는다 */
        {
            const clock = `window.__off=0;(function(){var d=Date.now;Date.now=function(){return d.call(Date)+window.__off}})();`;
            const Y = await mk(E, 'yc', 'yut', { pre: clock }), D = await mk(E, 'dc', 'roulette', { pre: clock, adapter: { kind: 'draw' } });
            try {
                await create(Y, { gameId: 'yut' }); await create(D, { gameId: 'roulette' });
                await Y.ev('window.__off=13*60000'); await D.ev('window.__off=13*60000');
                await sleep(3500);
                const yc = await Y.ev(`({left:!!T.room._left,closed:T.ev.filter(v=>v.e==='closed').map(v=>v.x&&v.x.reason)})`);
                const dc = await D.ev(`({left:!!T.room._left,closed:T.count('closed')})`);
                ok('B4e', yc.left && yc.closed.includes('lobby_idle'), 'yut host alone 13min → closed lobby_idle', yc);
                ok('B4f', !dc.left && dc.closed === 0, 'draw host 13min → stays open', dc);
            } finally { await closeAll(E, [Y, D]); }
        }
        /* ── 5) 방장 유예(대기실 5분)가 draw 에도 적용 / 끊긴 방장은 5분 안엔 승계 안 함, 방장 명시 종료는 즉시 ── */
        {
            const clock = `window.__off=0;(function(){var d=Date.now;Date.now=function(){return d.call(Date)+window.__off}})();`;
            const H = await mk(E, 'gh', 'yut', { pre: clock }), G = await mk(E, 'gg', 'yut', { pre: clock });
            try {
                const c = await create(H, { gameId: 'yut' });
                await join(G, c.url);
                await sleep(1500);
                const hid = `(function(){try{Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'hidden'}});Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true}})}catch(e){}document.dispatchEvent(new Event('visibilitychange'))})()`;
                await H.ev(hid); await sleep(800);
                await H.c.send('Page.setWebLifecycleState', { state: 'frozen' });
                await sleep(25000);
                const lvl = await G.ev(`T.ev.filter(v=>v.e==='hostlost').map(v=>v.x.level).join()`);
                const tk = await G.ev(`T.count('takeover')`);
                ok('B5a', lvl === '' && tk === 0, 'hidden+silent host in lobby 25s → no hostlost / takeover (grace)', { lvl, tk });
                await H.c.send('Page.setWebLifecycleState', { state: 'active' });
                await sleep(500);
                await H.ev(`T.room.close()`);
                const t0 = Date.now();
                await G.wait(`T.count('closed')>0`, 8000).catch(() => {});
                const gc = await G.ev(`T.ev.filter(v=>v.e==='closed').map(v=>v.x.reason).join()`);
                ok('B5b', gc === 'host' && Date.now() - t0 < 8000, 'host explicit close → guest closes at once despite grace', { gc, ms: Date.now() - t0 });
            } finally { await closeAll(E, [H, G]); }
        }
    } catch (e) { ok('RUN', false, 'crashed', String(e && e.stack || e).slice(0, 900)); }
    finally { await E.stop(); await relay.stop(); }
    const pass = R.rows.filter(r => r.pass).length, fail = R.rows.length - pass;
    console.log('\n| ID | 결과 | 항목 | 비고 |\n|---|---|---|---|');
    R.rows.forEach(r => console.log('| ' + r.id + ' | ' + (r.pass ? 'PASS' : '**FAIL**') + ' | ' + r.name + ' | ' + String(r.info).replace(/\|/g, '/').slice(0, 200) + ' |'));
    console.log('\n' + pass + ' pass / ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
