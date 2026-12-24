/* 루도 한 판의 길이·승률·'아무것도 못 하는 구간'을 잰다 — 페이지의 규칙·봇·박자 함수를 그대로 꺼내 돌린다.
     node scripts/ludo-sim.mjs            기본 네 경우(말 2·4개 × 쉬운 출발 켬/끔), 각 1200판 · 약 20초
     node scripts/ludo-sim.mjs 4000 2e    판 수 · 경우(2e 4e 2o 4o — e 쉬운 출발, o 6 이 나와야만)
   규칙(ludo-rules 울타리)·봇(ludo-bot 울타리)·PACE 를 고치면 다시 재고, 설정 화면의 LEN_MIN(분)과 소개 글의 숫자를 맞춘다. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PAGE = process.env.LUDO_PAGE || path.join(HERE, '../public/games/ludo/index.html');   /* 고치는 중인 사본을 재려면 LUDO_PAGE */

/* 씨앗 고정 난수 — 같은 수면 같은 판 */
export function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* 페이지에서 규칙·봇·혼자 하는 판(hostRoll…)·방(v2Apply…)을 꺼낸다. die() 는 주사위 1~6, rand() 는 그 밖의 무작위 */
export function loadLudo({ die, rand, page = PAGE } = {}) {
  const html = fs.readFileSync(page, 'utf8').replace(/\r\n/g, '\n');
  const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error('페이지에서 못 찾음: ' + a + ' … ' + b); return html.slice(i, j); };
  const src = [cut('/*ludo-rules:start*/', '/*ludo-rules:end*/'), cut('/*ludo-bot:start*/', '/*ludo-bot:end*/'),
    cut('function hostRoll(', '/* ── 봇 ── */'), cut('function v2Init(', 'function v2Deco(')].join('\n');
  const M = Object.create(Math); M.random = rand || Math.random;
  const roll = die || (() => 1 + Math.floor(M.random() * 6));
  return new Function('Math', 'rnd6', `let G=null,K=null;const COLK=['r','g','y','b'];function commit(ns){ns.aid=(G?G.aid:0)+1;G=ns}
${src}
return {START,SAFE,PERS,PACE,absOf,isOn,activeSeats,nextSeat,legalMoves,distinctFroms,progress,capturesAt,finalOrder,pieces,homeCount,easyOn,sureRoll,bareRule,destOf,lobbyState,newGame,rollRule,moveRule,passRule,paceOf,moveMs,deadMs,
  scoreMove,botPick,hostRoll,hostMove,hostPass,v2Init,v2Apply,v2Bot,v2Forced,v2Pace,get G(){return G},set G(v){G=v},set K(v){K=v}}`)(M, roll);
}

const HUMAN = { roll: 1000, think: 2200 };   /* 사람 흉내: 굴리기까지 1.0초 · 고를 때 2.2초 · 조금 엉성하게 고른다 */
export function playOne(E, opts, human, rand) {
  const seats = [0, 1, 2, 3].map(i => ({ kind: i === human ? 'human' : 'bot', name: '' }));
  const s = E.newGame(seats, Object.assign({ triple: true, bonus: true, full: false, fast: false }, opts));
  const M = { rolls: 0, mine: 0, dead: 0, first: 0, run: 0, runMax: 0, skip: 0, skipMax: 0, deadMs: 0, waits: [], caps: 0, hit: 0, picks: 0, pick1: 0, dull: 0 };
  let ms = 0, last = null, from = 0, dull = 0;   /* dull: 고를 것 없이 굴리기만 한 구간의 시작 */
  while (s.phase === 'play') {
    if (M.rolls > 20000) throw new Error('끝나지 않는 판');
    const seat = s.turn, me = seat === human, P = E.paceOf(s, !me);
    if (me && last != null) { M.waits.push(ms - last); last = null; }
    ms += me ? HUMAN.roll : P.think;
    E.rollRule(s, seat, 1 + Math.floor(rand() * 6)); M.rolls++; ms += P.roll;
    if (me) {
      M.mine++;
      if (s.legal.length) { if (!M.first) M.first = M.mine; if (M.run) M.deadMs = Math.max(M.deadMs, ms - from); M.run = 0; }
      else { M.dead++; if (!M.run) from = ms; if (!s.last.forfeit) M.runMax = Math.max(M.runMax, ++M.run); }
    }
    if (!s.legal.length) { const ff = s.last.forfeit; ms += E.deadMs(s, P); E.passRule(s); if (me && s.turn !== seat) { last = ms; if (!ff) M.skipMax = Math.max(M.skipMax, ++M.skip); } continue; }
    if (me) M.skip = 0;
    let ti; if (me && E.distinctFroms(s) > 1) { M.picks++; if (!M.pick1) M.pick1 = ms; M.dull = Math.max(M.dull, ms - dull); ms += HUMAN.think; dull = ms; let bs = -1e9; s.legal.forEach(t => { const v = E.scoreMove(s, seat, t, s.dice) + rand() * 30; if (v > bs) { bs = v; ti = t; } }); }
    else { ms += me ? P.auto : P.think; ti = E.botPick(s); }
    E.moveRule(s, seat, ti); ms += E.moveMs(s.last, P);
    M.caps += s.last.cap.length; if (s.last.cap.some(c => c[0] === human)) { M.hit += s.last.cap.filter(c => c[0] === human).length; ms += 250; }
    if (me && s.turn !== seat) last = ms;
  }
  if (!M.pick1) M.pick1 = ms; M.dull = Math.max(M.dull, ms - dull);
  return { ms, win: s.order[0], M };
}
const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(b.length * p))] : 0; };
const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
export const CASES = { '2e': { len: 2, easy: true }, '4e': { len: 4, easy: true }, '2o': { len: 2, easy: false }, '4o': { len: 4, easy: false } };
export function measure(key, n, page) {
  const rand = mulberry(20261225), E = loadLudo({ rand, page }), a = [], win = [0, 0, 0, 0], wait = []; let human = 0;
  for (let i = 0; i < n; i++) { const r = playOne(E, CASES[key], i % 4, rand); a.push(r); win[r.win]++; if (r.win === i % 4) human++; wait.push(...r.M.waits); }
  const bots = [0, 0, 0, 0]; for (let i = 0; i < n; i++) bots[playOne(E, CASES[key], -1, rand).win]++;
  const min = a.map(r => r.ms / 6e4), run = a.map(r => r.M.runMax), sk = a.map(r => r.M.skipMax), dm = a.map(r => r.M.deadMs / 1000), first = a.map(r => r.M.first), sec = k => a.map(r => r.M[k] / 1000), pk = sec('pick1'), dl = sec('dull'), sh = a.map(r => 100 * r.M.picks / r.M.mine);
  return { key, n, min: [q(min, .5), q(min, .1), q(min, .9)], rolls: q(a.map(r => r.M.rolls), .5), first: [avg(first), q(first, .9), Math.max(...first)], run: [q(run, .5), q(run, .9), Math.max(...run)], skip: [q(sk, .5), q(sk, .9), Math.max(...sk)],
    deadSec: [q(dm, .5), q(dm, .9), Math.max(...dm)], wait: [q(wait, .5) / 1000, q(wait, .9) / 1000, Math.max(...wait) / 1000], pick1: [q(pk, .5), q(pk, .9), Math.max(...pk)], share: [q(sh, .5), q(sh, .1)], dull: [q(dl, .5), q(dl, .9), Math.max(...dl)], caps: avg(a.map(r => r.M.caps)), hit: avg(a.map(r => r.M.hit)),
    human: 100 * human / n, bots: bots.map(x => 100 * x / n) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = +(process.argv[2] || 1200), keys = (process.argv[3] || '2e,4e,2o,4o').split(','), f = (a, d) => a.map(x => x.toFixed(d)).join(' / ');
  for (const k of keys) {
    const r = measure(k, n);
    console.log(`${k} 말 ${CASES[k].len}개 · ${CASES[k].easy ? '쉬운 출발' : '6 이 나와야만'} (${n}판)
   한 판(분) 보통/10%/90%      ${f(r.min, 1)}   · 굴림 ${r.rolls}번
   첫 움직임까지 내 굴림 평균/90%/최악  ${r.first[0].toFixed(1)} / ${r.first[1]} / ${r.first[2]}
   잇달아 못 움직인 굴림 보통/90%/최악   ${r.run.join(' / ')}   · 그 시간(초) ${f(r.deadSec, 0)}   · 잇달아 통째로 날린 차례 ${r.skip.join(' / ')}
   첫 '고르기'까지(초) 보통/90%/최악  ${f(r.pick1, 0)}   · 고를 것 있는 굴림 ${r.share[0].toFixed(0)}% (적은 판 ${r.share[1].toFixed(0)}%) · 고를 것 없는 가장 긴 구간(초) ${f(r.dull, 0)}
   내 차례 사이 기다림(초)        ${f(r.wait, 1)}
   잡기 ${r.caps.toFixed(1)}번 · 내가 잡힘 ${r.hit.toFixed(1)}번 · 사람 흉내 승률 ${r.human.toFixed(0)}% · 봇끼리 자리별 승률 ${f(r.bots, 0)}`);
  }
}
