/* 친구 '따라가기' 기준 검증 (2026-12-05)
   node scripts/mp/follow_policy.test.mjs        (브라우저·네트워크 불필요, 1초)

   1) 등록 검사 — 멀티 게임인데 mp.follow 기준이 없거나 값이 어긋나면 실패한다.
      새 멀티 게임을 lpGames.js 에 넣으면서 기준을 빠뜨리면 여기서 걸린다.
   2) 판정표 — 게임 × 상황마다 따라가기 결과가 아래 EXPECT 와 같아야 한다.
      EXPECT 에 없는 방 v2 게임이 생기면 실패한다(= 새 게임은 이 표에 한 줄을 반드시 추가).
      기준을 바꿀 때는 이 표도 같이 바꾼다 — 표가 곧 "게임별 따라가기 기준"의 명세다. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
createRequire(import.meta.url)(path.join(HERE, '../../public/js/lpGames.js'));
const L = globalThis.LpGames;

let fails = 0;
function ok(name, cond, extra) { if (!cond) { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } }

/* 상황: [phase, 앉을 자리, 봇 좌석, game 상태]. 레이스는 t0=1000·dur=180000 → clock 으로 남은 시간을 바꾼다 */
const RUN = { st: 'run', t0: 1000, dur: 180000 };
const CASES = {
    lobbySeat:   { phase: 'lobby', seat: true },
    lobbyBot:    { phase: 'lobby', seat: false, bot: true },
    lobbyFull:   { phase: 'lobby', seat: false },
    starting:    { phase: 'starting', seat: true, bot: true },
    liveBot:     { phase: 'playing', seat: false, bot: true, game: RUN, clock: 1000 },            /* 남은 3분 */
    liveNoBot:   { phase: 'playing', seat: false, game: RUN, clock: 1000 },
    liveLate:    { phase: 'playing', seat: false, game: RUN, clock: 1000 + 180000 - 90000 },     /* 남은 90초 */
    paused:      { phase: 'paused', seat: false, game: RUN, clock: 1000 + 180000 - 90000 },
    pausedBot:   { phase: 'paused', seat: false, bot: true, game: RUN, clock: 1000 + 180000 - 90000 },   /* 일시정지 중엔 봇 자리를 못 넘겨받는다 */
    resultSeat:  { phase: 'result', seat: true },
    resultBot:   { phase: 'result', seat: false, bot: true },
    resultFull:  { phase: 'result', seat: false },
    drawRunning: { phase: 'lobby', seat: true, game: { run: { id: 1 } } },                        /* 빙고 진행 중 */
    drawDone:    { phase: 'lobby', seat: true, game: { run: { id: 1, end: 1 } } }
};
const _ = null;
const ROWS = {
    /* 추첨 — 좌석 없음, 방은 늘 대기실: 언제든 같이 보기. (코어는 좌석 없는 게임에 seat=true 를 준다) */
    draw:      { lobbySeat: 'play', lobbyBot: _, lobbyFull: _, starting: _, liveBot: _, liveNoBot: _, liveLate: _, paused: _, pausedBot: _, resultSeat: 'play', resultBot: _, resultFull: _, drawRunning: 'play', drawDone: 'play' },
    /* 빙고 — 진행 중에는 카드가 없어 관전 */
    bingo:     { lobbySeat: 'play', lobbyBot: _, lobbyFull: _, starting: _, liveBot: 'watch', liveNoBot: 'watch', liveLate: 'watch', paused: 'watch', pausedBot: 'watch', resultSeat: 'play', resultBot: _, resultFull: _, drawRunning: 'watch', drawDone: 'play' },
    /* 풍선 — 진행 중이면 다음 판 */
    round:     { lobbySeat: 'play', lobbyBot: _, lobbyFull: _, starting: _, liveBot: 'next', liveNoBot: 'next', liveLate: 'next', paused: 'next', pausedBot: 'next', resultSeat: 'play', resultBot: _, resultFull: _, drawRunning: 'play', drawDone: 'play' },
    /* 점수 레이스 — 남은 시간 2분 이내일 때만 다음 판 대기 */
    race:      { lobbySeat: 'play', lobbyBot: _, lobbyFull: _, starting: _, liveBot: _, liveNoBot: _, liveLate: 'next', paused: 'next', pausedBot: 'next', resultSeat: 'play', resultBot: _, resultFull: _, drawRunning: 'play', drawDone: 'play' },
    /* 봇 보드 — 봇 자리 이어받기, 없으면 관전. 결과 화면에 자리가 없으면 불가 */
    takeBot:   { lobbySeat: 'play', lobbyBot: 'play', lobbyFull: 'watch', starting: _, liveBot: 'bot', liveNoBot: 'watch', liveLate: 'watch', paused: 'watch', pausedBot: 'watch', resultSeat: 'play', resultBot: 'play', resultFull: _, drawRunning: 'play', drawDone: 'play' },
    /* 2인 대국 — 자리가 차면 언제든 관전. 나간 사람 자리를 지키는 봇은 대기실·결과에서 내준다 */
    duel:      { lobbySeat: 'play', lobbyBot: 'play', lobbyFull: 'watch', starting: _, liveBot: 'watch', liveNoBot: 'watch', liveLate: 'watch', paused: 'watch', pausedBot: 'watch', resultSeat: 'play', resultBot: 'play', resultFull: 'watch', drawRunning: 'play', drawDone: 'play' },
    /* 구미 — 2인 실시간, 관전 화면 있음 */
    gummy:     { lobbySeat: 'play', lobbyBot: 'watch', lobbyFull: 'watch', starting: _, liveBot: 'watch', liveNoBot: 'watch', liveLate: 'watch', paused: 'watch', pausedBot: 'watch', resultSeat: 'play', resultBot: _, resultFull: _, drawRunning: 'play', drawDone: 'play' },
    /* 오프로드 — 대기실에서만 */
    lobbyOnly: { lobbySeat: 'play', lobbyBot: _, lobbyFull: _, starting: _, liveBot: _, liveNoBot: _, liveLate: _, paused: _, pausedBot: _, resultSeat: 'play', resultBot: _, resultFull: _, drawRunning: 'play', drawDone: 'play' }
};
/* 게임 → 기준 묶음. 방 v2 로 서비스 중인 게임은 전부 여기 있어야 한다 */
const EXPECT = {
    roulette: 'draw', 'car-racing': 'draw', 'glory-racing': 'draw', dice: 'draw', ladder: 'draw', team: 'draw', lots: 'draw', lotto: 'draw',
    bingo: 'bingo', balloon: 'round',
    'lucky-merge': 'race', tetris: 'race', 'starship-lander': 'race', brick: 'race', burger: 'race', 'mahjong-solitaire': 'race',
    yut: 'takeBot', ludo: 'takeBot', 'prism-hex': 'takeBot', yacht: 'takeBot', 'mahjong-tw': 'takeBot', 'frontier-war': 'takeBot',
    reversi: 'duel', omok: 'duel', janggi: 'duel',
    gummy: 'gummy', offroad: 'lobbyOnly', mystery: 'lobbyOnly'
};
/* 따라가기를 지원하지 않는 멀티 게임(옛 채널 · 멀티 예정) — 어떤 상황에서도 null */
const NEVER = ['dodge', 'quiz', 'lobby', 'snake', 'pacman', 'bubble'];

/* 1) 등록 검사 */
ok('issues', L.followIssues().length === 0, L.followIssues());
const mpGames = L.all().filter(e => e.mp);
for (const e of mpGames) {
    ok('declared:' + e.id, !!e.mp.follow && !!e.mp.follow.why, e.id);
    ok('covered:' + e.id, EXPECT[e.id] !== undefined || NEVER.includes(e.id), '새 멀티 게임은 EXPECT 또는 NEVER 에 넣는다');
    if (EXPECT[e.id] === undefined && !NEVER.includes(e.id)) continue;
    ok('never-matches-registry:' + e.id, NEVER.includes(e.id) === (!!e.mp.follow.off || e.mp.v !== 'v2' || !!e.mp.later), e.id);
}
for (const id of Object.keys(EXPECT).concat(NEVER)) ok('exists:' + id, !!(L.get(id) && L.get(id).mp), id);

/* 2) 판정표 */
for (const [id, row] of Object.entries(EXPECT)) {
    for (const [name, ctx] of Object.entries(CASES)) {
        const got = L.followMode(id, ctx), want = ROWS[row][name];
        ok(id + ' / ' + name, got === want, { got, want });
    }
}
for (const id of NEVER) for (const [name, ctx] of Object.entries(CASES)) ok(id + ' / ' + name, L.followMode(id, ctx) === null, L.followMode(id, ctx));

/* 3) 경계 */
ok('unknown game', L.followMode('nope', CASES.lobbySeat) === null);
ok('no context', L.followMode('reversi') === null);
ok('unknown phase', L.followMode('reversi', { phase: 'play', seat: true }) === null);
ok('race: exactly 120s left', L.followMode('tetris', { phase: 'playing', game: RUN, clock: 1000 + 180000 - 120000 }) === 'next');
ok('race: 121s left', L.followMode('tetris', { phase: 'playing', game: RUN, clock: 1000 + 180000 - 121000 }) === null);
ok('race: countdown before t0', L.followMode('tetris', { phase: 'playing', game: RUN, clock: 0 }) === null);
ok('race: no game state', L.followMode('tetris', { phase: 'playing' }) === null);
ok('race: finished heat state', L.followMode('tetris', { phase: 'playing', game: { st: 'res', t0: 1000, dur: 180000 }, clock: 180000 }) === null);
ok('race: bad clock', L.followMode('tetris', { phase: 'playing', game: RUN }) === null);
ok('bingo: probe throws', L.followMode('bingo', { phase: 'lobby', seat: true, game: null }) === 'play');
ok('mode is never "off"', mpGames.every(e => Object.values(CASES).every(c => L.followMode(e.id, c) !== 'off')));

console.log(fails ? 'follow_policy: ' + fails + ' FAILED' : 'follow_policy: all passed (' + mpGames.length + ' multiplayer games)');
process.exit(fails ? 1 : 0);
