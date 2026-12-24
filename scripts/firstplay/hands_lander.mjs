/* 로켓 착륙 다섯 단계를 '화면이 시키는 대로만 하는 사람'으로 내려 본다. 게임의 진짜 계산(step)과 진짜 말(drawGuides)을 부른다.
     BASE=http://127.0.0.1:8080 node scripts/firstplay/hands_lander.mjs fpa [판수 40] [반응 초 0.25,0.4,0.55] [단계 2,3,4,5]
   기본 = 처음 자리에서부터: ✕ 가 빨가면 화살표+분사로 옮기고, '지금 분사!·그대로 꾹!' 은 누르고, '톡톡!' 은 짧게 끊어 누르고, '함께!' 는 화살표까지 누른다.
   DROP=1 = 착륙장 바로 위에서 떨어지며 STOP 신호만 본다(손버릇 셋) · FIRST=1 = 처음 온 사람(도우미의 느린 시간) · SHOW=fast 처럼 까닭을 적으면 그 까닭으로 터진 두 판의 자취를 찍는다
   (자취 = 높이/내려오는 빠르기/옆 빠르기/연료%, ●=분사 ◀▶=화살표). 까닭 뒤의 '·연료0' 은 그 전에 연료가 떨어졌다는 뜻이다.
   (2026-12-24: 위에서 떨어지는 것만 재다가 2~5단계에서 옮기느라 연료를 다 쓰는 것을 놓쳤다 — 반드시 처음 자리에서부터 잰다) */
import { attach } from './attach.mjs';
const [slot = 'fpa', N = '40', lags = '0.25,0.4,0.55', only = ''] = process.argv.slice(2);
const A = await attach(slot), t = await A.tab({ w: 360, h: 640, base: process.env.BASE || 'http://127.0.0.1:8080', url: process.env.PAGE || '/games/starship-lander/', save: { luckyplz_lang: 'ko', lp_lander_ok: '5' }, settle: 1200 });

const run = (N, lags, only, DROP, FIRST, SHOW) => {
  const Q = window.__lander, S = Q.S, ST = Q.STAGES, T = Q.words(), out = []; let seed = 11;
  const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, fps = 60;
  for (const kind of DROP ? ['말대로', '신호 뒤 끝까지 꾹', '신호 뒤 0.25/0.25 톡톡'] : ['말대로']) for (const r of lags) {
    const row = [];
    for (let st = 0; st < 5; st++) {
      if (only.length && !only.includes(st + 1)) continue;
      let ok = 0, G = 0, P = 0, F = 0, F1 = 9, shown = 0; const why = {};
      for (let i = 0; i < N; i++) {
        try { localStorage.setItem('lp_lander_ok', FIRST ? String(st) : '5'); } catch (_) {}
        S.failAt = -1; S.failN = 0; Q.startStage(st); S.margin = 999; S.cueOn = false; S.say = S.side = '';
        let k = 0, acc = 0, on = 0, gap = 0, seen = null, begun = false; const q = [], tr = [], lag = Math.max(2, Math.round(r * (0.85 + R() * 0.3) * fps)), hi = 130 + R() * 60;
        const pulse = (a, b) => { if (on > 0) { on--; if (!on) gap = Math.round(b * (0.85 + R() * 0.3) * fps); return true; } if (gap > 0) { gap--; return false; } on = Math.round(a * (0.85 + R() * 0.3) * fps); return true; };
        while (S.phase === 'fly' && k < fps * 80) {
          if (DROP) { S.ship.x = S.terrain.padX; S.ship.vx = 0; S.ship.angle = 0; }
          const slow = Q.coachK(1 / fps); Q.drawGuides(k * 16.7); const cm = Q.coach(), alt = Q.groundAt(S.ship.x) - S.ship.y - 19;
          q.push({ aim: S.aim, both: !!S.side || cm === 'co_aim' || cm === 'co_slide', off: cm === 'co_off', say: cm === 'co_burn' || cm === 'co_burn_pc' ? T.burn : cm === 'co_hold' ? T.co_hold : cm === 'co_tap' ? T.tap : S.say, h: alt, vy: S.ship.vy });
          if (q.length > lag) seen = q.shift();
          let f = false, d = 0;
          if (seen) {
            const press = seen.say === T.burn || seen.say === T.co_hold; if (press) begun = true;
            if (DROP && kind !== '말대로') f = begun && (/꾹/.test(kind) || pulse(0.25, 0.25));
            else if (seen.off) on = gap = 0;
            else if (seen.both && !DROP) { d = seen.aim; f = true; on = gap = 0; }
            else if (press) { f = true; on = gap = 0; if (seen.aim && seen.h > 60 && !DROP) d = seen.aim; }
            else if (seen.aim && seen.h > hi && seen.vy > -10 && !DROP) { d = seen.aim; f = true; }
            else if (seen.say === T.tap) f = pulse(0.2, 0.25); else on = gap = 0;
          }
          if (SHOW && k % 12 === 0) tr.push(alt.toFixed(0) + '/' + S.ship.vy.toFixed(0) + '/' + S.ship.vx.toFixed(0) + '/' + (S.ship.fuel / ST[st].fuel * 100).toFixed(0) + '%' + (f ? '●' : '') + (d < 0 ? '◀' : d > 0 ? '▶' : ''));
          S.thrust.main = f; S.thrust.left = d < 0; S.thrust.right = d > 0;
          acc += slow / fps; while (acc >= Q.STEP && S.phase === 'fly') { Q.step(Q.STEP); acc -= Q.STEP; } k++;
        }
        S.thrust.main = S.thrust.left = S.thrust.right = false;
        const z = S.result, left = Math.max(0, S.ship.fuel) / ST[st].fuel; F += left; F1 = Math.min(F1, left);
        if (z && z.ok) { ok++; if (z.grade === 'perfect') P++; else if (z.grade === 'good') G++; }
        else { const w = (z ? z.reason : '안 끝남') + (left <= 0 ? '·연료0' : ''); why[w] = (why[w] || 0) + 1; if (SHOW && w.startsWith(SHOW) && shown++ < 2) out.push('  [' + (st + 1) + '단계 ' + w + '] ' + tr.slice(-40).join(' ')); }
      }
      row.push((st + 1) + '단계 ' + ok + '/' + N + ' (P' + P + ' G' + G + ') 연료 평균 ' + Math.round(F / N * 100) + '% 최소 ' + Math.round(F1 * 100) + '%' + (ok < N ? ' ' + JSON.stringify(why) : ''));
    }
    out.push(kind + ' · 반응 ' + r + '초: ' + row.join('  |  '));
  }
  return out.join('\n');
};
console.log(await t.ev(`(${String(run)})(${+N}, [${lags}], [${only}], ${process.env.DROP === '1'}, ${process.env.FIRST === '1'}, '${process.env.SHOW || ''}')`));
console.log('페이지 오류', t.errors.length, t.errors[0] || ''); await t.close(); A.end(); process.exit(0);
