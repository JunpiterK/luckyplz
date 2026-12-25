/* 시험판: 조준 없이 똑같이 당기기만 하는 사람이 로봇을 다 이기지 않는가.
   node scripts/kaboomoon/game/tests/lab-spam.cjs <rt|vol|main> <몇 번째 판 1|2|3> <판수> [대포 0|1] [사람 수 4] [박자 5]   (main = 본판 규칙 그대로, 견줄 때)
   몇 번째 판: 1 = 처음(nw 2 · 쉬운 로봇) · 2 = 둘째(nw 1 · 쉬운 로봇) · 3 = 셋째부터(도움 없음)
   사람 흉내: 왼쪽·오른쪽을 번갈아 같은 각도·세기로만 당긴다(뛰지 않는다). 로봇 솜씨는 첫 화면(60-ui.js 의 botLv)과 같은 식으로 뽑는다
   나오는 값: 각도×세기마다 이긴 판 · 내 점수 : 가장 잘한 로봇 점수 */
const R = require('../src/10-rules.js'), HZ = R.HZ, [, , flow = 'vol', nth = '1', G = '12', cl = '0', N = '4', vb = '5'] = process.argv;
const botLv = (r, rnd) => { const x = r + (rnd() - 0.5) * 340; return x < 520 ? 0 : x < 690 ? 1 : x < 840 ? 2 : 3; };
const T0 = Date.now(), out = [];
for (const ang of (process.env.AS || '15,35,60').split(',').map(Number)) for (const p of (process.env.PS || '.45,.7,.95').split(',').map(Number)) {
  let win = 0, me = 0, op = 0, g = 0;
  for (; g < +G && Date.now() - T0 < 100000; g++) {
    const rnd = R.rng(g * 17 + 5), base = 600 - (+nth < 3 ? 220 : 0), seats = Array.from({ length: +N }, (_, i) => i ? { bot: 1, lv: botLv(base, rnd), team: -1, cl: (i + g) % 2 } : { bot: 0, team: -1, cl: +cl, nw: +nth === 1 ? 2 : +nth === 2 ? 1 : 0 });
    const cfg = flow === 'main' ? { v: 3, tune: 0, seats: seats.map(q => Object.assign({}, q, { cl: 0 })), order: ['full', R.MK[(g * 3 + 1) % R.MK.length], ['iron', 'star', 'heart'][g % 3]], dur: 100, seed: g * 7 + 3, wait: 9 } : { v: 3, lab: 1, one: 1, tune: 0, seats, order: ['star'], dur: 100, seed: g * 7 + 3, wait: 9 }; if (flow === 'vol') cfg.vb = +vb;
    const A = new R.Auth(cfg, g * 131 + 7), u = A.units[0]; let c = A.k, at = 1.2 * HZ, side = 1, cnt = 1, vn = -1;
    while (!A.over && c < 130 * HZ) {
      c += 2; A.think(3); A.advance(c); A.take(); if (A.calm) { if (u.cn < A.oi && A.k - A.calmK > 1.5 * HZ) A.pick(0, u.cn, Math.floor(rnd() * 3)); continue; }
      if (flow === 'vol') { if (A.vn !== vn && A.k > 0 && A.k % A.vb > 1.2 * HZ) { vn = A.vn; side = -side; A.lock(0, { a: side > 0 ? ang : 180 - ang, p }); } }
      else if (A.k >= at && u.st === 'idle' && !u.hop && A.k >= u.rl && A.k < A.end) { side = -side; A.fire(0, { a: side > 0 ? ang : 180 - ang, p, k: A.k, n: cnt++ }); at = A.k + (1.2 + rnd() * 0.6) * HZ; }
    }
    const o = Math.max(...A.units.slice(1).map(x => x.score)); if (u.score > o) win++; me += u.score; op += o;
  }
  out.push(`${ang}°×${p} ${win}/${g} ${(me / g).toFixed(0)}:${(op / g).toFixed(0)}`);
}
console.log(`${flow} ${nth}번째 판 · 대포 ${cl} · ${N}명 | ` + out.join(' | '));
