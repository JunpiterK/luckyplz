/* 상황판 '일일 평가'를 터미널에서 — /ops/ 화면과 같은 계산(public/js/opsEval.js)을 쓴다.
 *
 *   node scripts/ops-eval.mjs                     # 가장 최근 06:00(KST) 기준
 *   node scripts/ops-eval.mjs --date 2026-12-02   # 그날 06:00 기준(그 전날까지 28일)
 *   node scripts/ops-eval.mjs --json out.json     # 계산 결과 전체 저장
 *   node scripts/ops-eval.mjs --games             # 게임 성적표 · 행동 지표(화면의 '게임 성적표'와 같은 계산)
 *   node scripts/ops-eval.mjs --games --aud solo  # 관객: units(기본, 집단은 1로) · solo(한 명씩 온 사람) · wide(아는 사람 포함)
 *   node scripts/ops-eval.mjs --rows rows.json    # 받은 원본 세션도 저장(다른 분석용 — 방문자 id 가 들어 있으니 커밋 금지)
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

async function call(fn, args, soft) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/lp_ops_read', {
    method: 'POST', headers: { apikey: SB_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ p_key: key, p_fn: fn, p_args: args }) });
  if (!r.ok) { if (soft) return null; console.error('요청 실패', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
  return r.json();
}
const has = n => process.argv.includes(n);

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
/* 운영자가 상황판에서 붙인 표시(내 기기·아는 사람). 2026-12-07 SQL 적용 전에는 없다 → 빈 목록 */
const tags = (await call('tags', {}, true)) || [];
if (arg('--rows')) fs.writeFileSync(arg('--rows'), JSON.stringify({ evalDate, from, to, rows }));

if (has('--games')) {
  const G = E.games(rows, { evalDate, tags });
  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(G, null, 1));
  const k = arg('--aud') || 'units', A = G.aud[k];
  if (!A) { console.error('관객은 units · solo · wide 중 하나'); process.exit(1); }
  const pc = w => (w.p == null ? '  -' : String(Math.round(w.p * 100)).padStart(3) + '%'), ci = w => (w.p == null ? '' : `[${Math.round(w.lo * 100)}-${Math.round(w.hi * 100)}]`);
  const mm = s => (s >= 60 ? Math.floor(s / 60) + '분' + String(s % 60).padStart(2, '0') : s + '초');
  const mark = { ok: '✓', set: '△', diff: '✗' };
  console.log(`== 게임 성적표 · ${evalDate} 06:00 KST 기준 · ${G.start} ~ ${G.last} · 관객 ${k} ==`);
  console.log(`방문 ${A.sessions}건 · 방문자 ${A.visitors}명 → 서로 다른 사람·모임 ${A.units} (접은 묶음 ${A.fold.cohort} · 단체 ${A.fold.event}) · 표시 ${tags.length}건`);
  console.log(`분류: ${Object.entries(G.who.counts).map(x => x.join(' ')).join(' · ')}`);
  console.log(`순위 확인(상위 3위 ${G.check.top3.join(' > ')}): 한 명씩만 ${mark[G.check.solo]} · 아는 사람 포함 ${mark[G.check.wide]} · 판별 불가 포함 ${mark[G.check.plus]}`);
  console.log('\n게임            해 본   연  사람  해 본 비율    유효(중앙) 5분+ 다시옴  편중        7일추이  순위');
  A.rows.forEach(r => console.log(`${(r.grade === 'low' ? '· ' : '  ') + r.g.padEnd(15)} ${String(r.e).padStart(4)} ${String(r.u).padStart(4)} ${String(r.people).padStart(5)}  ${pc(r.eng)} ${ci(r.eng).padEnd(8)} ${mm(r.tMed).padStart(8)} ${String(r.u5).padStart(4)} ${String(r.ret).padStart(5)}  ${(r.flag ? (r.flag === 'place' ? '한 곳 ' : '한 사람 ') + r.top + '%' : r.top + '%').padEnd(11)} ${(r.trend.prev + '→' + r.trend.recent).padStart(6)}  ${r.stab ? (r.stab.p1 >= 85 ? '1위 확정' : r.stab.p1 >= 60 ? '1위 유력' : r.stab.p3 >= 85 ? '상위권' : '공동') : r.grade === 'low' ? '표본 부족' : ''}${r.groups.length ? '  [' + r.groups.map(g => (g.kind === 'cohort' ? '묶음 ' : '단체 ') + g.n + '명').join(', ') + ']' : ''}`));
  console.log('  (해 본 = 해 본 독립 단위 수, 순위 기준 · 연 = 게임을 연 단위 수 · 앞의 점 = 연 단위 15 미만이라 순위에서 뺌 / 유효 시간 추정 비중 ' + (A.rows[0] ? A.rows[0].estShare : 0) + '% — 조작 신호 수집률 ' + G.site.sig.share + '%)');
  const F = G.site, fr = w => `${w.x}/${w.n}${w.p == null ? '' : ' ' + Math.round(w.p * 100) + '%'}`;
  console.log(`\n[깔때기 — 한 명씩 온 사람] 방문 ${F.funnel.sessions} → 게임 연 ${F.funnel.game} → 해 본 ${F.funnel.played} → 2종 이상 ${F.funnel.multi}`);
  console.log(`[첫날 해 보면 다시 오나 · 7일 안] 해 봄 ${fr(F.firstDay.play)} · 열기만 ${fr(F.firstDay.short)} · 게임 안 감 ${fr(F.firstDay.none)}`);
  console.log('[어디서 온 사람이 해 보나] ' + F.sources.map(x => `${x.n} ${x.s}건 게임 ${pc(x.game).trim()} · 해 봄 ${pc(x.played).trim()} · ${mm(x.med)}`).join(' | '));
  if (F.flows.length) console.log('[게임에서 게임으로] ' + F.flows.map(x => `${x.a}→${x.b} ${x.n}`).join(' · '));
  if (F.handoff.length) console.log('[넘겨 주는 비율] ' + F.handoff.map(x => `${x.g} ${fr(x)}`).join(' · '));
  console.log('[돌아온 사람] ' + ['human', 'cohort', 'event'].map(g => `${{ human: '사람', cohort: '묶음', event: '단체' }[g]} ${F.ret[g].vids}명 다른 날 ${fr(F.ret[g].d1)} · 7일 뒤 ${fr(F.ret[g].d7)}`).join(' | '));
  console.log(`[초대] 초대 링크 방문 ${F.invite.sessions} · 해 봄 ${fr(F.invite.played)}` + (F.invite.rooms ? ` · 방 ${F.invite.rooms}개 · 방당 ${F.invite.perRoom}명 · 2명 이상 ${F.invite.multi}` : ' · 방 단위는 수집 전'));
  if (G.who.near.length) console.log(`\n[운영자 주변(추정)] ${G.who.near.length}명 — ` + G.who.near.slice(0, 5).map(n => `${n.where} ${n.ua} ${n.min}분`).join(' | '));
  if (G.who.cohorts.length) console.log('[단골 묶음] ' + G.who.cohorts.map(c => `${c.org} ${c.vids}명 ${c.days}일${c.tag ? ' (' + c.tag + ')' : ''}`).join(' | '));
  process.exit(0);
}

const R = E.evaluate(rows, { evalDate, tags });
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
