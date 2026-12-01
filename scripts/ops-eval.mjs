/* 상황판 '일일 평가'를 터미널에서 — /ops/ 화면과 같은 계산(public/js/opsEval.js)을 쓴다.
 *
 *   node scripts/ops-eval.mjs                     # 가장 최근 06:00(KST) 기준
 *   node scripts/ops-eval.mjs --date 2026-12-02   # 그날 06:00 기준(그 전날까지 28일)
 *   node scripts/ops-eval.mjs --json out.json     # 계산 결과 전체 저장
 *
 * 읽기 전용 키(.keys/ops-read.key, 깃 제외 · 또는 LP_OPS_KEY)로 lp_ops_read 를 부른다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const E = createRequire(import.meta.url)(path.join(ROOT, 'public/js/opsEval.js'));
const SB_URL = 'https://jkrpxijybuljdxkrbsan.supabase.co';
const SB_KEY = 'sb_publishable_Ypa1NMQCVGxFWidBOd5iEA_ECBldTAb';   // 공개 키(supabase-config.js 와 같음)

const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
let key = process.env.LP_OPS_KEY || '';
const kp = path.join(ROOT, '.keys', 'ops-read.key');
if (!key && fs.existsSync(kp)) key = fs.readFileSync(kp, 'utf8').trim();
if (!key) { console.error('읽기 키가 없어요: .keys/ops-read.key 또는 LP_OPS_KEY'); process.exit(1); }

async function call(fn, args) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/lp_ops_read', {
    method: 'POST', headers: { apikey: SB_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ p_key: key, p_fn: fn, p_args: args }) });
  if (!r.ok) { console.error('요청 실패', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
  return r.json();
}

const evalDate = arg('--date') || E.kday(E.asOfFor(Date.now()));
const { from, to } = E.fetchRange(evalDate);
const f = { inc_me: true, inc_dc: true };
const first = await call('sessions', { from, to, f, limit: 200, offset: 0 });
let rows = first.rows;
const rest = [];
for (let off = 200; off < first.total; off += 200) rest.push(off);
for (let i = 0; i < rest.length; i += 4) {
  const got = await Promise.all(rest.slice(i, i + 4).map(off => call('sessions', { from, to, f, limit: 200, offset: off })));
  got.forEach(g => { rows = rows.concat(g.rows); });
}
const R = E.evaluate(rows, { evalDate });
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(R, null, 1));

const fx = v => (Math.round(v * 10) / 10).toString();
console.log(`== 일일 평가 · ${evalDate} 06:00 KST 기준 · 평가한 날 ${R.days.length}일 (${R.days[0]} ~ ${R.days[R.days.length - 1]}) · 세션 ${rows.length}건 ==`);
console.log(`최근 7일 ${R.recent[0]}~${R.recent[R.recent.length - 1]} / 앞 7일 ${R.prev[0] || '-'}~${R.prev[R.prev.length - 1] || '-'}`);
console.log('\n총평: ' + R.summary);
R.lines.forEach(l => console.log(`  - ${l.t}  (${l.s})`));
if (R.cohorts.length) {
  console.log('\n[단골 묶음]');
  R.cohorts.forEach(c => console.log(`  ${c.org} (${c.cities.join('·')}) 방문자 ${c.vids}명 · ${c.days}일 · 최근 7일 ${c.recentSessions}회 ${c.recentPlays}판 · ${c.hours ? c.hours[0] + '~' + c.hours[1] + '시' : ''} · ${c.games.join(', ')}`));
}
if (R.events.length) {
  console.log('\n[단체 접속]');
  R.events.forEach(e => console.log(`  ${e.day} ${new Date(e.t0 + 324e5).toISOString().slice(11, 16)}~${new Date(e.t1 + 324e5).toISOString().slice(11, 16)} ${e.country} ${e.entry} 방문자 ${e.vids}명 · 플레이 ${e.plays}판 · ${e.src.join(', ')}`));
}
console.log('\n[유입 경로 — 사람 방문, 앞 7일 → 최근 7일]');
console.log('  ' + R.channels.filter(c => c.prev || c.recent).map(c => `${c.n} ${c.prev}→${c.recent}`).join(' · '));
if (R.newRefs.length) console.log('  새로 나타난 사이트: ' + R.newRefs.map(x => `${x[0]} ${x[1]}`).join(', '));
const q = R.quality;
console.log(`\n[질 — 사람 방문, 단체·묶음 제외] 게임까지 ${Math.round(q.prev.played / (q.prev.n || 1) * 100)}% → ${Math.round(q.recent.played / (q.recent.n || 1) * 100)}% · 체류 중앙값 ${fx(q.prev.med)}초 → ${fx(q.recent.med)}초 · 페이지 ${fx(q.prev.pages)} → ${fx(q.recent.pages)}`);
console.log(`[재방문] 최근 7일 사람 방문자 ${R.returning.recentVids}명 중 전에 온 적 있음 ${R.returning.returning}명 · ${R.days.length}일 동안 이틀 이상 온 사람 ${R.returning.multiDay}/${R.returning.windowVids}명`);
const d = R.daily;
console.log('\n날짜        상황판  봇 묶음 단체 사람 판별불가 | 서버IP | 플레이(묶음 제외/묶음)');
R.days.forEach(x => console.log(`${x}  ${[d.board, d.bot, d.cohort, d.event, d.human, d.unsure].map(o => String(o[x]).padStart(4)).join(' ')}   | ${String(d.dcBot[x]).padStart(5)}  | ${d.playsOther[x]}/${d.playsCohort[x]}`));
