/* 델타-브이 4·5번의 마지막 몇 미터를 여러 손버릇으로 내려 본다. obey_orbit.mjs(말풍선대로 하는 손)만으로는 못 잡는 고장이 있다
   (2026-12-24: 땅 가까이에서 뗐다가 다시 꾹 누르면 내려앉지 않고 끝없이 올라가 연료가 바닥났다 — 처음 온 사람이 찾았다).
     BASE=http://127.0.0.1:8080 node scripts/firstplay/hands_orbit.mjs fpa <4|5> [판수 12] [반응 초 0.2,0.35,0.5] [손버릇 번호 0,1,3]
   SHOW=1 이면 앞 세 판의 '높이/빠르기'(●=누름) 자취도 찍는다. 봐야 할 것: 어느 손도 떠 있거나 다시 올라가지 않는다 · 꾹 = 4.6 m/s(별 둘) · 8 m 부터 톡톡 = 3.5 이하(별 셋) */
import { attach } from './attach.mjs';
const [slot = 'fpa', no = '4', N = '12', lags = '0.2,0.35,0.5', only = ''] = process.argv.slice(2), mi = +no - 1;
if (mi !== 3 && mi !== 4) { console.error('임무는 4·5'); process.exit(1); }
const A = await attach(slot), t = await A.tab({ w: 390, h: 844, base: process.env.BASE || 'http://127.0.0.1:8080', url: process.env.PAGE || '/games/orbit/', save: { luckyplz_lang: 'ko' }, settle: 1200 });

/* ── 4·5번 ── */
const land = function land(mi, N, lags, KIND) {
  const out = []; let seed = 5; const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const M = DV.MISSIONS[mi], IN = DV.IN, dt = 1 / 120, off = mi === 3 ? 27.9 : 25; /* 닿을 때 기체 가운데의 높이 */
  function fly(react, hold) {
    DV.start(mi); DV.GAME.run = false; const st = DV.st, v = st.v, lag = Math.round(react * 120), hist = [], rows = [], tr = [], dw = [], both = R() < 0.5;
    v.x += (R() * 2 - 1) * 30; v.vx += (R() * 2 - 1) * 4;
    let said = '', c = null, prev = null, t0 = 0, dir = 0, left = 0, rest = 0, on = 0, gap = 0, thr = 0, legs = 0, flip = 0, end = {}, n = 0;
    while (st.phase === 'fly' && n < 120 * 120) {
      if (n % 18 === 0) c = M.coach(st); /* 게임도 0.15초마다 고른다 */
      const h = v.y - off, side = c && c.t ? (/left/.test(c.t) ? -1 : /right/.test(c.t) ? 1 : 0) : 0, key = c ? c.k + side : '';
      if (!v.lit) { prev = null; t0 = n; } else if (key !== prev) { if (prev) dw.push((n - t0) / 120); prev = key; t0 = n; }
      hist.push([c ? c.k : '', side, v.vy, h, DV.ignAt(v, DV.P[mi]), v.x]);
      const q = hist[Math.max(0, hist.length - 1 - lag)], k = q[0];
      if (k !== said) { said = k; rows.push(Math.round(h) + 'm ' + v.vy.toFixed(0) + ' ' + (k || '-')); }
      const low = v.lit && q[3] < KIND.h, vs = -q[2], pulse = (a, b) => { if (on > 0) { on--; thr = 1; if (!on) gap = Math.round(b * (0.85 + R() * 0.3) * 120); } else if (gap > 0) { gap--; thr = 0; } else { on = Math.round(a * (0.85 + R() * 0.3) * 120); thr = 1; } };
      if (low && KIND.k === 'hold') thr = 1;
      else if (low && KIND.k === 'let') thr = 0;
      else if (low && KIND.k === 'pulse') pulse(KIND.a, KIND.b);
      else if (low && KIND.k === 'tap') { if (on > 0 || gap > 0 || vs > KIND.v) pulse(KIND.a, KIND.b); else thr = 0; if (gap <= 0 && on <= 0 && vs <= KIND.v) thr = 0; }
      else if (k === 'co_burn') thr = q[3] <= q[4] ? 1 : 0; else if (k === 'co_burn2') thr = 1; else if (k === 'co_beam') thr = both && v.lit ? thr : 0;
      else if (k === 'co_tap') { if (on > 0) { on--; thr = 1; if (!on) gap = Math.round((0.2 + R() * 0.15) * 120); } else if (gap > 0) { gap--; thr = 0; } else if (vs > 3.8) { on = Math.round((0.16 + R() * 0.14) * 120); thr = 1; } else thr = 0; }
      else thr = 0;
      if (k === 'co_legs' && !legs) { IN._act = 1; legs = 1; }
      if ((k === 'co_flip' || k === 'h_flipLate') && !flip) { IN._act = 1; flip = 1; }
      if (hold) { if (dir) { if (q[1] !== dir) { dir = 0; rest = 24; } } else if (rest > 0) rest--; else if (q[1]) dir = q[1]; }
      else if (dir) { if (--left <= 0) { dir = 0; rest = Math.round((0.5 + R() * 0.5) * 120); } } else if (rest > 0) rest--; else if (q[1]) { dir = q[1]; left = Math.round((0.3 + R() * 0.3) * 120); }
      IN.thrust = IN.up = !!thr; IN.left = dir < 0; IN.right = dir > 0; end = { vy: -v.vy, vx: Math.abs(v.vx), a: Math.abs(v.a) * 57.3, x: Math.abs(v.x) }; M.step(st, dt); n++; if (v.lit && v.y - off < 26 && n % 18 === 0) tr.push((v.y - off).toFixed(0) + '/' + (-v.vy).toFixed(1) + (thr ? '●' : ''));
    }
    IN.thrust = IN.up = IN.left = IN.right = false; return { ok: st.phase === 'landed', fuel: Math.max(0, v.fuel) / st.fuel0 * 100, rows, tr, dw, ...end };
  }
  for (const hold of [0]) for (const react of lags) {
    seed = 5; let ok = 0, vy = 0, fuel = 0, ch = 0, fast = 0, first = '', s3 = 0, mid = 0, mx = 0; const why = {}, shown = [];
    for (let i = 0; i < N; i++) {
      const r = fly(react, hold); if (KIND.show && i < 3) shown.push(r.vy.toFixed(1) + ' ← ' + r.rows.slice(-8).join(' | ') + '  ::  ' + r.tr.join(' ')); fuel += r.fuel; ch += r.dw.length; fast += r.dw.filter(d => d < 0.75).length; if (r.ok) { ok++; vy += r.vy; s3 = (s3 || 0) + (Math.round(r.vy * 10) / 10 <= 3.5 ? 1 : 0); mid = (mid || 0) + (Math.round(r.x * 10) / 10 <= (mi === 3 ? 6 : 8) ? 1 : 0); mx = Math.max(mx || 0, r.vy); continue; }
      const w = r.x > off ? '자리' : r.vy > 6.5 ? '빠름' : r.vx > 4 ? '옆' : '기움'; why[w] = (why[w] || 0) + 1;
      if (!first) first = '\n    첫 실패 ' + r.vy.toFixed(1) + ' m/s, 가운데서 ' + r.x.toFixed(0) + ' m, 연료 ' + r.fuel.toFixed(0) + '% ← ' + r.rows.slice(-9).join(' | ');
    }
    out.push((mi + 1) + '번 ' + KIND.n + ' · 반응 ' + react + '초: 착륙 ' + ok + '/' + N + ' · 3.5 까지 ' + s3 + ' · 가운데 ' + mid + ' · 평균 ' + (vy / Math.max(1, ok)).toFixed(1) + ' 최고 ' + mx.toFixed(1) + ' · 연료 ' + (fuel / N).toFixed(0) + '%' + (KIND.show ? '\n    ' + shown.join('\n    ') : '') + (ok < N ? ' · 실패 ' + JSON.stringify(why) + first : ''));
  }
  return out.join('\n');
};


const KINDS = [
  { n: '말풍선대로', k: 'obey', h: 0 }, { n: '끝까지 꾹(30 m 부터 안 뗀다)', k: 'hold', h: 30 }, { n: '끝까지 꾹(6 m 부터)', k: 'hold', h: 6 }, { n: '1초 꾹·잠깐 떼고 또 꾹(30 m)', k: 'pulse', h: 30, a: 1.1, b: 0.04 },
  { n: '0.6초 꾹·0.4초 쉼(20 m)', k: 'pulse', h: 20, a: 0.6, b: 0.4 }, { n: '박자 톡톡 0.2/0.25(20 m)', k: 'pulse', h: 20, a: 0.2, b: 0.25 }, { n: '박자 톡톡 0.2/0.25(8 m)', k: 'pulse', h: 8, a: 0.2, b: 0.25 }, { n: '빠른 톡톡 0.1/0.1(20 m)', k: 'pulse', h: 20, a: 0.1, b: 0.1 },
  { n: '느린 톡톡 0.2/0.5(12 m)', k: 'pulse', h: 12, a: 0.2, b: 0.5 }, { n: '3 넘으면 톡(12 m)', k: 'tap', h: 12, v: 3, a: 0.2, b: 0.22 }, { n: '2 m 에서 손 뗌', k: 'let', h: 2 }, { n: '4 m 에서 손 뗌', k: 'let', h: 4 }];
for (const K of only ? only.split(',').map(i => ({ ...KINDS[+i], show: !!process.env.SHOW })) : KINDS) console.log(await t.ev(`(${String(land)})(${mi}, ${+N}, [${lags}], ${JSON.stringify(K)})`));
console.log('페이지 오류', t.errors.length, t.errors[0] || ''); await t.close(); A.end(); process.exit(0);
