/* 델타-브이 2~5번을 '말풍선이 시키는 대로만 하는 사람' 으로 처음부터 끝까지 날려 본다.
   화면이 시키는 대로 했는데 터지면 말풍선·표시·착륙 도움 가운데 하나가 틀린 것이다. 말풍선이나 판의 값을 고치면 네 임무 다 돌린다
   (2026-12-24: 4·5번만 보다가 2번이 0/24 인 것을 늦게 알았다 — 'MAX-Q 를 지났다' 고 너무 일찍 말해 다시 켜자 부서졌다).
     node scripts/firstplay/host.mjs fpa                                   # 브라우저가 먼저 떠 있어야 한다
     BASE=http://127.0.0.1:8080 node scripts/firstplay/obey_orbit.mjs fpa 4 [판수 30] [반응 초 0.35,0.5]
   사람 모형: 반응 시간만큼 늦게 본다 · 말풍선이 짚는 단추만 누른다 · 옆 단추는 '짧게 톡톡' 과 '말이 사라질 때까지 꾹' 둘 다 본다
   (꾹 누르는 사람은 기울기가 남아 지나치기 쉽다). 진짜 사람보다 서툴다 — 고치기 전 판과 견주는 데만 쓰고, 나온 숫자를 '사람 성공률' 로 말하지 말 것 */
import { attach } from './attach.mjs';
const [slot = 'fpa', no = '4', N = '30', lags = '0.35,0.5'] = process.argv.slice(2), mi = +no - 1;
if (!(mi >= 1 && mi <= 4)) { console.error('임무는 2·3·4·5'); process.exit(1); }
const A = await attach(slot), t = await A.tab({ w: 390, h: 844, base: process.env.BASE || 'http://127.0.0.1:8080', url: process.env.PAGE || '/games/orbit/', save: { luckyplz_lang: 'ko' }, settle: 1200 });

/* ── 2번: 초록 선 따라가기 + 공기 압력 ── */
const ascent = function ascent(mi, N, lags) {
  const M = DV.MISSIONS[1], IN = DV.IN, out = [];
  function run(seed, react, one) {
    let s = seed * 7919 + 13; const R = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    DV.start(1); DV.GAME.run = false; const st = DV.st, v = st.v, hist = [], lag = Math.round(react * 60), dt = 1 / 60; let real = 0, dir = 0, hold = 0, acted = 0, press = 0, maxT = 0, sw = 0, prev = '', over = 0, wait = Math.round(R() * 12), smax = 0;
    while (real < 200 && st.phase !== 'dead' && st.phase !== 'orbit') {
      const c = M.coach(st), k = c ? c.k : ''; if (k !== prev) { sw++; prev = k; }
      hist.push([k, M.guide(st) - v.a, st.q, st.resid]); const q = hist[Math.max(0, hist.length - 1 - lag)];
      let thr = 0, d = 0;
      if (q[0] === 'co_m2maxq') { thr = 1; maxT += dt; }
      if (!(one && thr) && (q[0] === 'co_m2pitch' || q[0] === 'co_m2back' || dir)) { const e = q[1]; d = Math.abs(e) > (dir ? 0.03 : 0.08) ? Math.sign(e) : 0; }
      if (hold > 0) hold--; else if (d !== dir) { dir = d; hold = 6 + Math.round(R() * 6); }
      IN.right = dir > 0; IN.left = dir < 0; IN.down = !!thr; IN.thrust = false;
      if (q[0] === 'co_launch' && !acted) { IN._act = 1; acted = 1; }
      if (q[0] === 'co_m2sep') IN._act = 1; /* 단 분리도 말이 '지금!' 이 된 뒤에만 — 일찍 누르면 부딪힌다 */
      if (st.q > 26000) over += dt; smax = Math.max(smax, st.stress);
      const W = st.warp || 1, n = Math.max(1, Math.ceil(W)); for (let i = 0; i < n * 2 && st.phase !== 'dead' && st.phase !== 'orbit'; i++) M.step(st, dt * W / n / 2);
      real += dt;
    }
    IN.right = IN.left = IN.down = false;
    return { ok: st.phase === 'orbit', q: st.qMax / 1000, fuel: v.s2f / M.S2F * 100, why: st.phase === 'orbit' ? '' : st.stress > 1 ? '공기 압력' : st.aoaT > 0.5 ? '꺾임' : v.stage === 2 && v.s2f <= 0 ? '속도 모자람' : '기타 ' + st.phase, maxT, sw, real, over, smax };
  }
  for (const one of [1, 0]) { for (const r of lags) { let ok = 0, s3 = 0, q = 0, qx = 0, f = 0, mt = 0, sw = 0, re = 0, sm = 0; const why = {}; for (let i = 0; i < N; i++) { const o = run(i + 1, r, one); q += o.q; qx = Math.max(qx, o.q); mt += o.maxT; sw += o.sw; re += o.real; sm = Math.max(sm, o.smax); if (o.ok) { ok++; f += o.fuel; if (o.fuel >= 6 && Math.round(o.q * 10) / 10 <= 25.5) s3++; } else why[o.why] = (why[o.why] || 0) + 1; }
    out.push('2번 · ' + (one ? '한 번에 단추 하나' : '두 손') + ' · 반응 ' + r + '초: 궤도 ' + ok + '/' + N + ' · 별셋 ' + s3 + ' · 공기 압력 평균 ' + (q / N).toFixed(1) + ' 최대 ' + qx.toFixed(1) + ' (몸통 부담 최대 ' + Math.round(sm * 100) + '%) · 남은 연료 ' + (f / Math.max(1, ok)).toFixed(1) + '% · 추력 줄이기 말 ' + (mt / N).toFixed(1) + '초 · 말 바뀜 ' + (sw / N).toFixed(1) + '번 · 한 판 ' + (re / N).toFixed(0) + '초 ' + JSON.stringify(why)); } }
  return out.join('\n');
};

/* ── 3번: 말풍선이 짚는 단추만 톡톡 ── */
const dock = function dock(mi, N, lags) {
  const M = DV.MISSIONS[2], IN = DV.IN, out = [], dt = 1 / 60;
  function run(seed, react) {
    let s = seed * 7919 + 13; const R = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    DV.start(2); DV.GAME.run = false; const st = DV.st, c = st.c, hist = [], lag = Math.round(react * 60), rows = []; c.y += (R() - 0.5) * 0.6; c.vy += (R() - 0.5) * 0.02;
    let real = 0, co = null, prev = '', hold = 0, rest = 20, taps = 0, says = 0, key = null;
    while (real < 260 && st.phase === 'fly') {
      if (Math.round(real * 60) % 9 === 0) co = M.coach(st); const k = co ? co.k + '|' + (co.t || '') : '';
      if (k !== prev) { if (k) says++; prev = k; rows.push(st.T.toFixed(0) + '초 d' + (st.d || 0).toFixed(0) + ' y' + (c.y * 100).toFixed(0) + ' vy' + (c.vy * 100).toFixed(1) + ' vx' + c.vx.toFixed(2) + ' ' + (co ? co.key + co.k.slice(5) : '-')); }
      hist.push(k); const q = hist[Math.max(0, hist.length - 1 - lag)], m = /data-k=(\w+)/.exec(q);
      if (hold > 0) { if (--hold === 0) { key = null; rest = Math.round((0.35 + R() * 0.3) * 60); } } else if (rest > 0) rest--; else if (m) { key = m[1]; hold = Math.round((0.08 + R() * 0.12) * 60); taps++; }
      IN.up = key === 'up'; IN.down = key === 'down'; IN.left = key === 'left'; IN.right = key === 'right';
      M.step(st, dt * (st.warp || 1)); real += dt;
    }
    IN.up = IN.down = IN.left = IN.right = false; const res = DV.GAME.st;
    return { ok: st.phase === 'docked', s3: st.phase === 'docked' && st.over2 < 3 && st.bumps === 0 && st.rcs > 40, bumps: st.bumps, T: st.T, real, taps, says, rows, ph: st.phase };
  }
  for (const r of lags) { let ok = 0, s3 = 0, T = 0, re = 0, tp = 0, sy = 0, first = ''; for (let i = 0; i < N; i++) { const o = run(i + 1, r); if (o.ok) ok++; else if (!first) first = '\n  첫 실패 ' + o.ph + ' ' + o.rows.slice(-8).join(' | '); if (o.s3) s3++; T += o.T; re += o.real; tp += o.taps; sy += o.says; }
    out.push('3번 · 반응 ' + r + '초: 도킹 ' + ok + '/' + N + ' · 별셋 ' + s3 + ' · 걸린 시간 ' + (T / N).toFixed(0) + '초(화면 ' + (re / N).toFixed(0) + '초) · 톡 ' + (tp / N).toFixed(1) + '번 · 말 ' + (sy / N).toFixed(1) + '번' + first); }
  return out.join('\n');
};

/* ── 4·5번 ── */
const land = function land(mi, N, lags) {
  const out = []; let seed = 5; const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const M = DV.MISSIONS[mi], IN = DV.IN, dt = 1 / 120, off = mi === 3 ? 27.9 : 25; /* 닿을 때 기체 가운데의 높이 */
  function fly(react, hold) {
    DV.start(mi); DV.GAME.run = false; const st = DV.st, v = st.v, lag = Math.round(react * 120), hist = [], rows = [], dw = [], both = R() < 0.5;
    v.x += (R() * 2 - 1) * 30; v.vx += (R() * 2 - 1) * 4;
    let said = '', c = null, prev = null, t0 = 0, dir = 0, left = 0, rest = 0, on = 0, gap = 0, thr = 0, legs = 0, flip = 0, end = {}, n = 0;
    while (st.phase === 'fly' && n < 120 * 120) {
      if (n % 18 === 0) c = M.coach(st); /* 게임도 0.15초마다 고른다 */
      const h = v.y - off, side = c && c.t ? (/left/.test(c.t) ? -1 : /right/.test(c.t) ? 1 : 0) : 0, key = c ? c.k + side : '';
      if (!v.lit) { prev = null; t0 = n; } else if (key !== prev) { if (prev) dw.push((n - t0) / 120); prev = key; t0 = n; }
      hist.push([c ? c.k : '', side, v.vy, h, DV.ignAt(v, DV.P[mi])]);
      const q = hist[Math.max(0, hist.length - 1 - lag)], k = q[0];
      if (k !== said) { said = k; rows.push(Math.round(h) + 'm ' + v.vy.toFixed(0) + ' ' + (k || '-')); }
      if (k === 'co_burn') thr = q[3] <= q[4] ? 1 : 0; else if (k === 'co_burn2') thr = 1; else if (k === 'co_beam') thr = both && v.lit ? thr : 0;
      else if (k === 'co_tap') { if (on > 0) { on--; thr = 1; if (!on) gap = Math.round((0.2 + R() * 0.15) * 120); } else if (gap > 0) { gap--; thr = 0; } else if (q[2] < -3.8) { on = Math.round((0.16 + R() * 0.14) * 120); thr = 1; } else thr = 0; }
      else thr = 0;
      if (k === 'co_legs' && !legs) { IN._act = 1; legs = 1; }
      if ((k === 'co_flip' || k === 'h_flipLate') && !flip) { IN._act = 1; flip = 1; }
      if (hold) { if (dir) { if (q[1] !== dir) { dir = 0; rest = 24; } } else if (rest > 0) rest--; else if (q[1]) dir = q[1]; }
      else if (dir) { if (--left <= 0) { dir = 0; rest = Math.round((0.5 + R() * 0.5) * 120); } } else if (rest > 0) rest--; else if (q[1]) { dir = q[1]; left = Math.round((0.3 + R() * 0.3) * 120); }
      IN.thrust = IN.up = !!thr; IN.left = dir < 0; IN.right = dir > 0; end = { vy: -v.vy, vx: Math.abs(v.vx), a: Math.abs(v.a) * 57.3, x: Math.abs(v.x) }; M.step(st, dt); n++;
    }
    IN.thrust = IN.up = IN.left = IN.right = false; return { ok: st.phase === 'landed', fuel: Math.max(0, v.fuel) / st.fuel0 * 100, rows, dw, ...end };
  }
  for (const hold of [0, 1]) for (const react of lags) {
    seed = 5; let ok = 0, s3 = 0, vy = 0, fuel = 0, ch = 0, fast = 0, first = ''; const why = {};
    for (let i = 0; i < N; i++) {
      const r = fly(react, hold); fuel += r.fuel; ch += r.dw.length; fast += r.dw.filter(d => d < 0.75).length; if (r.ok) { ok++; vy += r.vy; if (Math.round(r.vy * 10) <= 35 && Math.round(r.a * 10) < 40 && Math.round(r.x * 10) <= (mi === 3 ? 60 : 80)) s3++; continue; }
      const w = r.x > off ? '자리' : r.vy > 6.5 ? '빠름' : r.vx > 4 ? '옆' : '기움'; why[w] = (why[w] || 0) + 1;
      if (!first) first = '\n    첫 실패 ' + r.vy.toFixed(1) + ' m/s, 가운데서 ' + r.x.toFixed(0) + ' m, 연료 ' + r.fuel.toFixed(0) + '% ← ' + r.rows.slice(-9).join(' | ');
    }
    out.push((mi + 1) + '번 · 옆 단추 ' + (hold ? '말이 사라질 때까지' : '짧게 톡톡') + ' · 반응 ' + react + '초: 착륙 ' + ok + '/' + N + ' · 별셋 ' + s3 + ' · 닿은 속도 평균 ' + (vy / Math.max(1, ok)).toFixed(1) + ' m/s · 남은 연료 ' + (fuel / N).toFixed(0) + '% · 점화 뒤 말 바뀜 ' + (ch / N).toFixed(1) + '번(0.75초 안에 ' + (fast / N).toFixed(1) + '번)' + (ok < N ? ' · 실패 ' + JSON.stringify(why) + first : ''));
  }
  return out.join('\n');
};

const fn = mi === 1 ? ascent : mi === 2 ? dock : land;
console.log(await t.ev(`(${fn})(${mi}, ${+N}, [${lags}])`));
console.log('페이지 오류', t.errors.length, t.errors[0] || ''); await t.close(); A.end(); process.exit(0);
