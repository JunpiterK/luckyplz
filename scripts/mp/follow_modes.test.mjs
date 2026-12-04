/* 친구 따라가기(follow mode) 라이브 종단 검증 (2026-12-05)
   node scripts/mp/follow_modes.test.mjs        (포트 MP_PORT, 기본 8452 · 약 2~3분)

   방 계층에서 본다: 방장 페이지의 LpRooms.current()._followMode() / _helloData().fo, 제3 페이지의
   LpRooms.probeFriendRoom(code, fp, gameId)(모드 문자열 | false), 그리고 ?fj=1 경로의 LpRooms.join 입장.
   [스텁 — 이것만 가짜다]
   - 친구 경로(join 의 friendRoute)는 confirmFriendTarget 이 Supabase 세션 + RPC get_friend_join_target 을 요구한다.
     하네스 shim 은 세션이 비어 있으므로 입장 페이지에서 window.getSupabase 를 가짜(auth.getSession → 세션,
     rpc().setHeader() → [{game_id, room_code, room_fp}])로 바꾸고, window.lpGameSocialReady 는 빈 함수로 둔다.
   - sessionStorage.lp_friend_join(viewer·friend·activity·game·code·fp·nick·mode) 을 LpPresence.joinFriend 대신 직접 심고,
     history.replaceState 로 ?r=CODE&fj=1 을 붙인다. (LpPresence.joinFriend 클릭 경로 · confirm 대화상자는 자동화하지 않음)
   - 판(phase) 은 setState 로 직접 바꾼다(reversi·tetris 하네스 페이지: 판 내용 없이 연결·정책만 본다). yut 은 실제 게임 페이지 + 실제 턴 커널. */
import { startRelay } from './relay.mjs';
import { Edge, R, ok, sleep } from './h.mjs';
import { create, closeAll } from './suites.mjs';
import { gamePage, closePages } from './turn_h.mjs';

const J = JSON.stringify;
const PORT = +(process.env.MP_PORT || 8452);
const ADP = {
    reversi: { kind: 'turn', seats: [2, 2], lateJoin: 'spectate' },
    tetris: { kind: 'race', seats: [2, 8], lateJoin: 'nextRound' },
    roulette: { kind: 'draw', seats: null, lateJoin: 'anytime' }
};
const pages = [];
let E, relay;
const hp = async (label, gid, nick) => {
    const p = await E.page({ label, adapter: ADP[gid], noResume: true, pre: `try{localStorage.setItem('lp_profile',${J(J({ nick: nick || label, av: 0, v: 1 }))})}catch(e){}` });
    await p.go('/games/' + gid + '/'); pages.push(p); return p;
};
const mode = (H) => H.ev('LpRooms.current()._followMode()');
const helloFo = (H) => H.ev('(function(){var d=LpRooms.current()._helloData();return {fo:d.fo||null,fe:d.friendOpen}})()');
const probe = (P, c, gid) => P.ev(`LpRooms.probeFriendRoom(${J(c.code)},${J(c.fp)},${J(gid)})`, 20000);
const setPhase = (H, ph, extra) => H.ev(`LpRooms.current().setState(function(S){S.phase=${J(ph)};${extra || ''}})`);

/* 친구 경로 입장 — 위 스텁. o.fm: 호스트로 보낼 fm 을 덮어쓴다(위조·낡은 값 시험), o.kernel: 실제 게임 페이지의 턴 커널을 방에 붙인다 */
async function friendJoin(P, c, gid, intentMode, o = {}) {
    return P.ev(`(async function(){try{
      var code=${J(c.code)},fp=${J(c.fp)},gid=${J(gid)};
      sessionStorage.setItem('lp_friend_join',JSON.stringify({viewer:'v1',friend:'f1',activity:'a1',game:gid,code:code,fp:fp,nick:'Fol',mode:${J(intentMode)}}));
      ${o.fm ? `var dm=await LpRooms.create({gameId:'reversi'});var pr=Object.getPrototypeOf(dm),orig=pr._joinPayload;dm.leave();
        pr._joinPayload=function(x){x=Object.assign({},x,{fm:${o.fm === 'none' ? 'undefined' : J(o.fm)}});return orig.call(this,x)};` : ''}
      window.lpGameSocialReady=async function(){};
      var real=window.__sbReal||(window.__sbReal=(typeof window.getSupabase==='function'&&window.getSupabase())||window.supabase.createClient('http://x','k'));
      var fake={auth:{getSession:async function(){return {data:{session:{user:{id:'v1'},access_token:'t'}}}}},
        rpc:function(){var p=Promise.resolve({data:[{game_id:gid,room_code:code,room_fp:fp}],error:null});p.setHeader=function(){return p};return p}};
      var px=new Proxy(real,{get:function(t,k){if(k in fake)return fake[k];var v=t[k];return typeof v==='function'?v.bind(t):v}});
      window.getSupabase=function(){return px};
      history.replaceState(null,'','?r='+code+'&fj=1');
      ${o.kernel ? 'await __yutV2.v2Ready();' : ''}
      var r=await LpRooms.join({code:code});
      ${o.kernel ? '__yutV2.K._bind(r);' : 'if(window.T)T.bind(r);'}
      return {ok:true,role:r.me.role,seat:r.me.seat,followed:r.followed===undefined?null:r.followed}
    }catch(e){return {ok:false,reason:e.reason||String(e&&e.message||e)}}})()`, 40000);
}
const memberOf = (H, pid) => H.ev(`(function(){var m=LpRooms.current()._S.roster.find(function(x){return x.p===${J(pid)}});return m?{r:m.r,seat:m.seat,wq:!!m.wq}:null})()`);
const pidOf = (P) => P.ev('LpRooms.current().me.pid');
const sameMode = (a, b) => (a === null || a === false ? 'null' : a) === (b === null || b === false ? 'null' : b);

async function s1_reversi() {
    const H = await hp('rv-h', 'reversi', 'Ann'), P = await hp('rv-p', 'reversi', 'Pat');
    const c = await create(H, { gameId: 'reversi', opts: { access: 'public' } });
    /* 1a 대기실 한 자리 비음 */
    let m = await mode(H), pr = await probe(P, c, 'reversi');
    ok('1a', m === 'play' && pr === 'play', 'reversi lobby, 1 seat free → play', { host: m, probe: pr, hello: await helloFo(H) });
    /* 1b 두 명 착석 */
    const G2 = await hp('rv-g2', 'reversi', 'Gus');
    const j = await G2.ev(`(async()=>{try{const x=LpRooms.parseInvite(${J(c.url)});const r=await LpRooms.join({code:x.code,inv:x.inv});T.bind(r);return {ok:true,role:r.me.role,seat:r.me.seat}}catch(e){return {ok:false,reason:e.reason||String(e)}}})()`);
    await sleep(800);
    m = await mode(H); pr = await probe(P, c, 'reversi');
    ok('1b', j.ok && j.seat != null && m === 'watch' && pr === 'watch', 'reversi lobby, two seated → watch', { join: j, host: m, probe: pr, hello: await helloFo(H) });
    /* 1c 시작 후 */
    await setPhase(H, 'playing'); await sleep(800);
    m = await mode(H); pr = await probe(P, c, 'reversi');
    ok('1c', m === 'watch' && pr === 'watch', 'reversi playing → watch', { host: m, probe: pr });
    /* 1d 진행 중 친구 경로 입장 = 관전 */
    const F = await hp('rv-f', 'reversi', 'Fol');
    const fj = await friendJoin(F, c, 'reversi', 'watch');
    await sleep(800);
    const mm = fj.ok ? await memberOf(H, await pidOf(F)) : null;
    ok('1d', fj.ok && fj.role === 'spec' && mm && mm.r === 'spec', 'follower admitted mid-game is r:spec (client + host roster)', { fj, host: mm });
    /* 1e 결과 화면(자리 없음) */
    await setPhase(H, 'result'); await sleep(800);
    m = await mode(H);
    ok('1e', m === 'watch', 'reversi result, no seat → watch', m);
    await closeAll(E, [H, P, G2, F]);
}

async function s2_yut() {
    const mk = (l, n) => gamePage(E, l, { nick: n, lang: 'en' });
    const H = await mk('yt-h', 'Ann'), F = await mk('yt-f', 'Fia'), G = await mk('yt-g', 'Gil');
    pages.push(H, F, G);
    try {
        await H.nav('/games/yut/index.html?rooms=v2');
        await H.wait('!!window.__yutV2', 15000); await H.ev('__yutV2.v2Create()');
        await H.wait('__yutV2.on&&__yutV2.K.room.isHost', 20000);
        const k = '__yutV2.K';
        const c = { code: await H.ev(`${k}.room.code`), fp: await H.ev(`${k}.room.fp`) };
        await H.ev(`${k}.setOpt('access','public')`);
        for (let i = 0; i < 3; i++) { await H.ev(`${k}.addBot()`); await sleep(250); }
        await sleep(600);
        const bots = () => H.ev(`${k}.S().roster.filter(m=>m.r==='bot').length`);
        const nb0 = await bots();
        for (const P of [F, G]) { await P.nav('/games/yut/index.html?rooms=v2'); await P.wait('!!window.__yutV2', 15000); }
        let m = await mode(H), pr = await probe(F, c, 'yut');
        ok('2a-mode', nb0 === 3 && m === 'play' && pr === 'play', 'yut lobby full of bots → play', { bots: nb0, host: m, probe: pr });
        const fj = await friendJoin(F, c, 'yut', 'play', { kernel: true });
        const fpid = fj.ok ? await F.ev('LpRooms.current().me.pid') : null;
        let seated = null;
        for (let i = 0; i < 40 && !(seated && seated.seat != null && seated.r !== 'spec'); i++) { await sleep(250); seated = await memberOf(H, fpid); }
        const nb1 = await bots();
        ok('2a-seat', fj.ok && seated && seated.seat != null && seated.r !== 'spec' && nb1 === 2, 'follower ends seated, a bot swapped out', { fj, host: seated, botsAfter: nb1 });

        /* 2b 판이 시작된 뒤 — 봇이 있으면 'bot' */
        await F.ev(`__yutV2.K.ready(true)`); await sleep(500);
        await H.ev(`${k}.start()`);
        await H.wait(`${k}.S().phase==='playing'&&!!${k}.S().game`, 15000);
        await sleep(800);
        m = await mode(H); pr = await probe(G, c, 'yut');
        ok('2b-mode', m === 'bot' && pr === 'bot', 'yut mid-game with a bot → bot', { host: m, probe: pr, hello: await helloFo(H) });
        const gj = await friendJoin(G, c, 'yut', 'bot', { kernel: true });
        const gpid = gj.ok ? await G.ev('LpRooms.current().me.pid') : null;
        let held = false, snap = null;
        for (let i = 0; i < 60 && !held; i++) {
            await sleep(250);
            snap = await H.ev(`(function(){var S=${k}.S();return {seatOf:${k}.seatOf(${J(gpid)},S),tk:S.tk.seats.map(function(s){return (s.bot?'B':'H')+':'+(s.p===${J(gpid)}?'G':'')}).join(',')}})()`);
            held = snap.seatOf != null;
        }
        ok('2b-claim', gj.ok && held, 'follower holds a seat after auto-claim (kernel _followClaim)', { gj, snap });
        const dup = await H.ev(`${k}.S().tk.seats.filter(function(s){return s.p===${J(gpid)}}).length`);
        ok('2b-once', dup === 1, 'follower occupies exactly one seat', dup);
    } finally { await closePages(E, [H, F, G]); }
}

async function s3_race() {
    const H = await hp('tt-h', 'tetris', 'Ann'), P = await hp('tt-p', 'tetris', 'Pat');
    const c = await create(H, { gameId: 'tetris', opts: { access: 'public' } });
    let m = await mode(H), pr = await probe(P, c, 'tetris');
    ok('3a', m === 'play' && pr === 'play', 'tetris race lobby → play', { host: m, probe: pr });
    const run = (remainMs) => `S.game={heat:1,st:'run',t0:LpRooms.current().clock()-(180000-${remainMs}),dur:180000}`;
    await setPhase(H, 'playing', run(175000)); await sleep(800);
    m = await mode(H); pr = await probe(P, c, 'tetris');
    ok('3b', m === null && pr === false, 'race just started (>2 min left) → false', { host: m, probe: pr, hello: await helloFo(H) });
    await setPhase(H, 'playing', run(100000)); await sleep(800);
    m = await mode(H); pr = await probe(P, c, 'tetris');
    ok('3c', m === 'next' && pr === 'next', 'race near the end (<=2 min left) → next', { host: m, probe: pr });
    const F = await hp('tt-f', 'tetris', 'Fol');
    const fj = await friendJoin(F, c, 'tetris', 'next');
    await sleep(800);
    const mm = fj.ok ? await memberOf(H, await pidOf(F)) : null;
    ok('3d', fj.ok && mm && mm.r === 'spec' && mm.wq, "'next' follower waits as spec + wq", { fj, host: mm });
    await closeAll(E, [H, P, F]);
}

async function s4_draw() {
    const H = await hp('rl-h', 'roulette', 'Ann'), P = await hp('rl-p', 'roulette', 'Pat');
    const c = await create(H, { gameId: 'roulette', opts: { access: 'public' } });
    let m = await mode(H), pr = await probe(P, c, 'roulette');
    ok('4a', m === 'play' && pr === 'play', 'roulette public idle → play', { host: m, probe: pr });
    const F = await hp('rl-f', 'roulette', 'Fol');
    const fj = await friendJoin(F, c, 'roulette', 'play');
    await sleep(600);
    const mm = fj.ok ? await memberOf(H, await pidOf(F)) : null;
    ok('4b', fj.ok && mm && mm.r === 'player', 'draw follower joins as player', { fj, host: mm });
    m = await mode(H);
    ok('4c', m === 'play', 'draw room stays play with 2 humans', m);
    await closeAll(E, [H, P, F]);
}

async function s5_gates() {
    const H = await hp('gt-h', 'reversi', 'Ann'), G2 = await hp('gt-g', 'reversi', 'Gus'), P = await hp('gt-p', 'reversi', 'Pat');
    const c = await create(H, { gameId: 'reversi', opts: { access: 'public' } });
    await G2.ev(`(async()=>{const x=LpRooms.parseInvite(${J(c.url)});const r=await LpRooms.join({code:x.code,inv:x.inv});T.bind(r);return 1})()`);
    await sleep(800);
    const phases = [['lobby', ''], ['playing', ''], ['result', '']];
    const gates = {
        hidden: [`LpRooms.current().setState(function(S){S.opts.access='hidden'})`, `LpRooms.current().setState(function(S){S.opts.access='public'})`],
        lock: [`LpRooms.current().lock(true)`, `LpRooms.current().lock(false)`],
        appr: [`LpRooms.current().approval(true)`, `LpRooms.current().approval(false)`],
        max: [`LpRooms.current()._H.max=2`, `LpRooms.current()._H.max=12`]
    };
    const base = await mode(H);
    ok('5-base', base === 'watch', 'gate baseline (2 seated, public) → watch', base);
    for (const [name, [on, off]] of Object.entries(gates)) {
        const res = {};
        await H.ev(on);
        for (const [ph] of phases) { await setPhase(H, ph); await sleep(500); res[ph] = { host: await mode(H), probe: await probe(P, c, 'reversi') }; }
        await H.ev(off);
        ok('5-' + name, Object.values(res).every(x => x.host === null && x.probe === false), `gate ${name} → false in lobby/playing/result`, res);
    }
    await setPhase(H, 'lobby'); await sleep(500);
    ok('5-restore', (await mode(H)) === 'watch', 'gates released → watch again', await mode(H));
    /* 잠금 중 실제 입장 시도도 거절되는가(호스트 재계산) */
    await H.ev(gates.lock[0]); await sleep(300);
    const F = await hp('gt-f', 'reversi', 'Fol');
    const fj = await friendJoin(F, c, 'reversi', 'watch');
    ok('5-lockjoin', !fj.ok, 'friend join into a locked room is refused', fj);
    await closeAll(E, [H, G2, P, F]);
}

async function s6_fm() {
    const H = await hp('fm-h', 'reversi', 'Ann'), G2 = await hp('fm-g', 'reversi', 'Gus'), P = await hp('fm-p', 'reversi', 'Pat');
    const c = await create(H, { gameId: 'reversi', opts: { access: 'public' } });
    await G2.ev(`(async()=>{const x=LpRooms.parseInvite(${J(c.url)});const r=await LpRooms.join({code:x.code,inv:x.inv});T.bind(r);return 1})()`);
    await sleep(800);
    const m = await mode(H);
    const pr = await probe(P, c, 'reversi');
    ok('6-pre', m === 'watch' && pr === 'watch', 'room is watch', { m, pr });
    /* fm 을 위조·낡은 값으로 덮어쓰고(follower 는 watch 를 봤다고 믿는다) 입장 */
    for (const [id, fm] of [['6a', 'bot'], ['6b', 'next'], ['6c', 'play'], ['6d', 'none']]) {
        const F = await hp('fm-f' + id, 'reversi', 'Fo' + id);
        const fj = await friendJoin(F, c, 'reversi', 'watch', { fm });
        ok(id, !fj.ok && /denied/.test(fj.reason || ''), `host denies fm=${fm === 'none' ? '(absent = play)' : fm} while mode is watch`, fj);
        await closeAll(E, [F]);
    }
    const F = await hp('fm-fok', 'reversi', 'Fok');
    const fj = await friendJoin(F, c, 'reversi', 'watch', { fm: 'watch' });
    ok('6e', fj.ok && fj.role === 'spec', 'control: fm=watch matches → admitted as spec', fj);
    await closeAll(E, [H, G2, P, F]);
}

async function s7_friends() {
    /* access 'friends'(친구에게 열기): 목록엔 없지만 방장의 친구는 따라 들어온다. 게스트는 자기 친구에게 방을 내보내지 않는다 */
    const H = await hp('fr-h', 'reversi', 'Ann'), G2 = await hp('fr-g', 'reversi', 'Gus'), P = await hp('fr-p', 'reversi', 'Pat');
    const c = await create(H, { gameId: 'reversi', opts: { access: 'friends' } });
    let m = await mode(H), pr = await probe(P, c, 'reversi');
    const hj = await H.ev('LpRooms.current().friendJoinable()');
    ok('7a', m === 'play' && pr === 'play' && hj === true, 'friends room, one seat free → host mode play, probe play, host friendJoinable', { host: m, probe: pr, hj, hello: await helloFo(H) });
    await G2.ev(`(async()=>{const x=LpRooms.parseInvite(${J(c.url)});const r=await LpRooms.join({code:x.code,inv:x.inv});T.bind(r);return 1})()`);
    await sleep(800);
    const gj = await G2.ev('LpRooms.current().friendJoinable()');
    m = await mode(H); pr = await probe(P, c, 'reversi');
    ok('7b', gj === false && m === 'watch' && pr === 'watch', 'guest member of a friends room is not friendJoinable (host still watch)', { guest: gj, host: m, probe: pr });
    const F = await hp('fr-f', 'reversi', 'Fol');
    const fj = await friendJoin(F, c, 'reversi', 'watch');
    await sleep(800);
    const mm = fj.ok ? await memberOf(H, await pidOf(F)) : null;
    ok('7c', fj.ok && mm && mm.r === 'spec', 'friend-route join into a friends room is admitted', { fj, host: mm });
    await H.ev(`LpRooms.current().setState(function(S){S.opts.access='hidden'})`); await sleep(500);
    m = await mode(H); pr = await probe(P, c, 'reversi');
    ok('7d', m === null && pr === false, 'hidden still refuses friend follow', { host: m, probe: pr });
    await H.ev(`LpRooms.current().setState(function(S){S.opts.access='friends'});LpRooms.current().lock(true)`); await sleep(500);
    m = await mode(H);
    ok('7e', m === null, 'friends room still honours lock', m);
    await closeAll(E, [H, G2, P, F]);
}

async function main() {
    relay = await startRelay({ port: PORT });
    E = new Edge(relay.base);
    const dog = setTimeout(async () => { console.log('WATCHDOG 5 min'); try { await E.stop(); } catch (_) {} process.exit(3); }, 300000);
    try {
        await E.start();
        for (const [n, f] of [['S1', s1_reversi], ['S2', s2_yut], ['S3', s3_race], ['S4', s4_draw], ['S5', s5_gates], ['S6', s6_fm], ['S7', s7_friends]]) {
            try { await f(); } catch (e) { ok(n + '-CRASH', false, 'scenario crashed', String(e && e.stack || e).slice(0, 700)); }
        }
    } catch (e) { ok('RUN', false, 'runner crashed', String(e && e.stack || e).slice(0, 900)); }
    finally { clearTimeout(dog); try { await E.stop(); } catch (_) {} try { await relay.stop(); } catch (_) {} }
    const pass = R.rows.filter(r => r.pass).length, fail = R.rows.length - pass;
    console.log('\n| ID | 결과 | 항목 | 비고 |\n|---|---|---|---|');
    R.rows.forEach(r => console.log('| ' + r.id + ' | ' + (r.pass ? 'PASS' : '**FAIL**') + ' | ' + r.name + ' | ' + String(r.info).replace(/\|/g, '/').slice(0, 260) + ' |'));
    console.log('\n' + pass + ' pass / ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
