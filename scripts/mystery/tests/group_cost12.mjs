/* 그룹 미스터리 — 12명 방의 메시지 비용(G11 보조). 무거운 게임 페이지 12장 대신 공용 하네스의 가벼운 페이지 12장이 같은 방 코어(lpRoomsCore)를
   그림 없이 돌린다. 어댑터는 미스터리와 같은 모양(draw·좌석 없음·max 12·nextRound·승계·delta). 릴레이의 과금 공식(방송 1건 = 발신 1 + 수신자 수)으로 센다.
   실행: node scripts/mystery/tests/group_cost12.mjs      (BASE_S=초 측정 길이, 기본 90 · 로컬 릴레이만) */
import * as D from './group_lib.mjs';
const L = await D.mpLoad();
const { sleep, J } = D;
const MPH = await import(new URL('../../mp/suites.mjs', import.meta.url).href);
const N = +(process.env.N || 12), SEC = +(process.env.BASE_S || 90);
const ADP = { kind: 'draw', seats: null, max: 12, lateJoin: 'nextRound', migratable: true, delta: true };
const relay = await L.startRelay({ port: +(process.env.PORT || 8751) });
const E = new L.Edge(relay.base); await E.start();
const devs = [];
const top = (s, n = 8) => Object.entries(s.byEvent).sort((a, b) => b[1].bill - a[1].bill).slice(0, n).map(([k, v]) => k + '×' + v.n + '=' + v.bill).join(' ');
try {
  const H = await MPH.device(E, 'H', 'mystery', { adapter: ADP, noResume: true }); devs.push(H);
  const c = await MPH.create(H, { gameId: 'mystery', max: 12 });
  for (let i = 1; i < N; i++) { const g = await MPH.device(E, 'g' + i, 'mystery', { adapter: ADP, noResume: true }); devs.push(g); const j = await MPH.join(g, c.url); if (!j.ok) throw new Error('join ' + J(j)); }
  await sleep(6000);
  const out = {};
  for (const hbx of [1, 1.5]) {
    await H.ev(`T.room.setState(function(S){S.hbx=${hbx === 1 ? 'undefined' : hbx}})`); await sleep(500);
    await H.ev(`T.room.start({countdownMs:0})`); await sleep(9000);
    relay.resetStats(); await sleep(SEC * 1000);
    const s = relay.snapshot(), off = await H.ev(`T.room.roster().filter(function(m){return m.c==='off'}).length`);
    out[hbx] = { rate: +(s.bill / (s.ms / 1000)).toFixed(2), per540: Math.round(s.bill / (s.ms / 1000) * 540), off, top: top(s) };
    console.log('hbx', hbx, J(out[hbx]));
    await H.ev(`T.room.toLobby&&T.room.toLobby()`).catch(() => {}); await sleep(1500);
  }
  console.log('RESULT', J(out));
} finally { for (const d of devs) { try { await d.close(); } catch (e) {} try { await E.disposeContext(d.ctx); } catch (e) {} } await E.stop(); await relay.stop(); }
