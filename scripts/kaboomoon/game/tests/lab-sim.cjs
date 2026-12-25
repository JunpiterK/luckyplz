/* 시험판 균형: 로봇끼리 붙여 방식(실시간·한꺼번에)과 대포(균형포·중포)를 잰다.
   node scripts/kaboomoon/game/tests/lab-sim.cjs <rt|vol> <사람 수> <판수> [로봇 솜씨 0..3|mix] [박자 초]
   env: PLANT=1 (중포는 뛴 박자에 못 쏜다) · DIG · SIDE · KB · HOP · BODY (중포 손잡이 덮어쓰기) · MOON=star
   나오는 값: 대포마다 점수 몫(1.00 = 평균) · 이긴 판 · 한 판에 쏜 수/맞힌 수/맞은 수 · 한 판 점수 합 · 달이 새로 돋은 횟수 */
const R = require('../src/10-rules.js'), HZ = R.HZ, [, , flow = 'rt', n = '4', G = '40', lv = 'mix', vb = '5'] = process.argv, E = process.env;
for (const [k, v] of [['plant', E.PLANT], ['dig', E.DIG], ['side', E.SIDE], ['kb', E.KB], ['hop', E.HOP], ['body', E.BODY], ['rl', E.RL]]) if (v != null) R.CLS[1][k] = +v;
const N = +n, tot = [0, 0], cnt = [0, 0], win = [0, 0], st = [[0, 0, 0, 0], [0, 0, 0, 0]]; let sum = 0, moons = 0, dry = 0, T0 = Date.now(), g = 0, airSum = 0, airN = 0, hits0 = 0, direct = 0;
for (; g < +G && Date.now() - T0 < 100000; g++) {
  const seats = Array.from({ length: N }, (_, i) => ({ bot: 1, lv: lv === 'mix' ? ((i >> 1) + g) % 4 : +lv, team: -1, cl: (i + g) % 2 }));
  const cfg = { v: 3, lab: 1, one: 1, tune: -1, seats, order: [E.MOON || 'star'], dur: 100, seed: g * 7 + 3, wait: 3 }; if (flow === 'vol') cfg.vb = +vb;
  const A = new R.Auth(cfg, g * 131 + 7); let c = A.k;
  while (!A.over && c < 130 * HZ) { c += 2; A.think(3); A.advance(c); for (const e of A.take()) { if (e[0] === 'm') moons++; if (e[0] === 'b') { const hs = e[9].filter(h => h[3]); if (!hs.length) dry++; else { hits0 += hs.length; direct += hs.filter(h => h[5] & 1).length; } } } for (const u of A.units) { airN++; if (u.st !== 'idle') airSum++; } }
  const s = A.units.map(u => u.score), mx = Math.max(...s); A.units.forEach((u, i) => { const c2 = u.cl; tot[c2] += s[i]; cnt[c2]++; if (s[i] === mx) win[c2]++; st[c2][0] += u.s.fired; st[c2][1] += u.s.hit; st[c2][2] += u.s.took; st[c2][3] += u.s.dj; sum += s[i]; });
}
const avg = sum / (cnt[0] + cnt[1]), f = (c, i) => (st[c][i] / cnt[c]).toFixed(1);
console.log(`${flow}${flow === 'vol' ? vb + 's' : ''} n${N} lv${lv} ${g}판 | ` + ['균형포', '중포'].map((nm, c) => `${nm} 몫 ${(tot[c] / cnt[c] / avg).toFixed(2)} 이김 ${win[c]} 쏨 ${f(c, 0)} 맞힘 ${f(c, 1)} 맞음 ${f(c, 2)} 피함 ${f(c, 3)}`).join(' | ') + ` | 한 사람 점수 ${avg.toFixed(1)} · 달 ${(moons / g).toFixed(1)} · 떠 있는 시간 ${(airSum / airN * 100).toFixed(0)}% · 빗나간 폭발 ${(dry / (dry + hits0) * 100).toFixed(0)}% · 직격 ${(direct / Math.max(1, hits0) * 100).toFixed(0)}%`);
