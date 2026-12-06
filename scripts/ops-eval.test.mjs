/* 상황판 계산기(public/js/opsEval.js) 시험 — 만든 방문 기록으로 분류·게임 성적표의 규칙을 고정한다.
 *
 *   node scripts/ops-eval.test.mjs
 *
 * 실제 방문 기록은 쓰지 않는다(방문자 id 가 들어 있어 저장소에 두지 않는다).
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const E = createRequire(import.meta.url)(path.join(ROOT, 'public/js/opsEval.js'));
const EVAL = '2026-12-06';

let seq = 0;
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (day, hm) => new Date(`${day}T${hm}:00+09:00`).toISOString();
/** 방문 1건. pv: [[path, 초, {i,w,a,f,r,rm}?]], ev: [[name, game]] */
function ses(vid, day, hm, o = {}) {
  const t0 = at(day, hm), pv = (o.pv || [['/', 30]]).map(([p, d, x], i) => Object.assign({ p, d: d * 1000, t: new Date(Date.parse(t0) + i * 1000).toISOString() },
    x ? { i: x.i, w: x.w == null ? undefined : x.w * 1000, a: x.a == null ? undefined : x.a * 1000, f: x.f == null ? undefined : x.f * 1000, r: x.r, rm: x.rm } : {}));
  return { sid: uid(900000 + ++seq), vid: uid(vid), t0, t1: t0, pv, pages: pv.length, dur: pv.reduce((a, p) => a + p.d, 0),
    ev: (o.ev || []).map(([n, g]) => ({ n, g, t: t0 })), country: o.country || 'KR', city: o.city || 'Busan', asorg: o.asorg || 'Home ISP ' + vid, dev: o.dev || 'mobile',
    br: 'Chrome', os: 'Android', src: o.src || 'direct', ref: null, vn: o.vn || 1, nw: !!o.nw, me: !!o.me, dc: !!o.dc, inapp: null, lang: 'ko', blang: 'ko-KR' };
}
const grpOf = (rows, tags) => { const S = rows.map(E.prep); E.pipeline(S, tags); return S; };
const row = (R, k, g) => R.aud[k].rows.find(r => r.g === g);
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

ok('윌슨 구간(90%)', () => {
  const w = E.wilson(5, 10);
  assert.equal(w.p, 0.5); assert.ok(w.lo > 0.26 && w.lo < 0.29, 'lo ' + w.lo); assert.ok(w.hi > 0.71 && w.hi < 0.74, 'hi ' + w.hi);
  assert.equal(E.wilson(0, 0).p, null);
});

ok('경로 → 게임: 본체와 랜딩을 같은 게임으로', () => {
  assert.deepEqual(E.gameOf('/games/yut/'), { g: 'yut', landing: false });
  assert.deepEqual(E.gameOf('/team-generator/'), { g: 'team', landing: true });
  assert.deepEqual(E.gameOf('/ja/amidakuji/'), { g: 'ladder', landing: true });
  assert.equal(E.gameOf('/arcade/'), null); assert.equal(E.gameOf('/'), null);
});

ok("'해 봤다'의 세 가지 근거", () => {
  const S = grpOf([
    ses(1, '2026-12-01', '10:00', { pv: [['/games/roulette/', 8]], ev: [['game_start', 'roulette']] }),          // 시작 기록
    ses(2, '2026-12-01', '10:00', { pv: [['/games/offroad/', 400, { i: 40, w: 300, a: 250, f: 2, r: 1 }]] }),   // 조작 신호
    ses(3, '2026-12-01', '10:00', { pv: [['/games/offroad/', 400, { i: 1, w: 15, a: 5 }]] }),                   // 신호는 있는데 거의 안 건드림
    ses(4, '2026-12-01', '10:00', { pv: [['/games/dice/', 90]] }),                                               // 신호 없던 때: 60초 이상
    ses(5, '2026-12-01', '10:00', { pv: [['/games/dice/', 20]] }),                                               // 신호 없던 때: 짧음
  ]);
  const g = (i, id) => E.sessGames(S[i])[id];
  assert.equal(g(0, 'roulette').played, true); assert.equal(g(0, 'roulette').basis, 'ev');
  assert.equal(g(1, 'offroad').played, true); assert.equal(g(1, 'offroad').basis, 'inp'); assert.equal(g(1, 'offroad').w, 300);
  assert.equal(g(2, 'offroad').played, false);
  assert.equal(g(3, 'dice').played, true); assert.equal(g(3, 'dice').basis, 'est');
  assert.equal(g(4, 'dice').played, false);
});

ok('신호 없던 페이지뷰의 유효 시간은 한 장 10분까지', () => {
  const S = grpOf([ses(1, '2026-12-01', '10:00', { pv: [['/games/quiz/', 3000]] })]);
  assert.equal(E.sessGames(S[0]).quiz.w, 600); assert.equal(E.sessGames(S[0]).quiz.est, 600);
});

ok('초대 링크의 자동 2장은 사람 행동이 아니다', () => {
  const S = grpOf([
    ses(1, '2026-12-01', '10:00', { pv: [['/r/*', 0], ['/games/offroad/', 0]], src: 'facebook' }),
    ses(2, '2026-12-01', '11:00', { pv: [['/r/*', 1], ['/games/offroad/', 200]] }),
    ses(3, '2026-12-01', '12:00', { pv: [['/', 2], ['/games/dice/', 2]] }),
  ]);
  assert.notEqual(S[0].grp, 'human'); assert.equal(S[1].grp, 'human'); assert.equal(S[2].grp, 'human');
});

/* 회사망 묶음: 6명이 5일 동안 같은 시각에 PC 로 윷놀이 — 단위로는 1 */
const cohortRows = [];
['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-30'].forEach(day => {
  for (let v = 101; v <= 106; v++) cohortRows.push(ses(v, day, '11:0' + (v - 101), { asorg: 'ACME CORP NET', city: 'Seoul', dev: 'desktop', pv: [['/ko/', 5], ['/games/yut/', 600]], ev: [['game_end', 'yut']] }));
});
const strangers = [];
for (let v = 201; v <= 220; v++) strangers.push(ses(v, '2026-11-2' + (v % 9), '15:00', { nw: true, pv: [['/team-generator/', 120]], ev: [['game_start', 'team'], ['game_end', 'team']], src: 'chatgpt' }));
strangers.push(ses(201, '2026-11-30', '15:00', { vn: 2, pv: [['/games/team/', 100]], ev: [['game_start', 'team']] }));   // 201 은 다른 날 또 옴
for (let v = 301; v <= 303; v++) strangers.push(ses(v, '2026-12-02', '20:00', { pv: [['/games/yut/', 70]] }));

ok('단골 묶음은 1단위로 접고, 시간 합이 커도 순위는 단위 수로', () => {
  const R = E.games(cohortRows.concat(strangers), { evalDate: EVAL });
  assert.equal(R.who.cohorts.length, 1); assert.equal(R.who.cohorts[0].vids, 6);
  const y = row(R, 'units', 'yut'), t = row(R, 'units', 'team');
  assert.equal(y.u, 4, '묶음 1 + 개인 3'); assert.equal(y.e, 4); assert.equal(y.people, 9); assert.equal(y.flag, 'place'); assert.ok(y.top >= 90);
  assert.equal(t.u, 20); assert.equal(t.ret, 1);
  assert.ok(y.min > t.min, '시간 합은 윷놀이가 더 크다'); assert.equal(R.aud.units.rows[0].g, 'team', '그래도 1위는 단위가 많은 팀 뽑기');
  assert.equal(R.aud.units.fold.cohort, 1);
  assert.equal(row(R, 'solo', 'yut').u, 3, '한 명씩 온 사람만 보면 묶음이 빠진다');
  assert.equal(t.eng.x, 20); assert.equal(t.grade, 'mid'); assert.equal(y.grade, 'low');
  assert.ok(t.stab && t.stab.p1 === 100, '순위 배지: 반으로 나눠도 1위');
});

ok('표시: 아는 사람은 기본 표에서 빠지고 넓은 표에 남는다', () => {
  const tags = [{ kind: 'org', key: 'ACME CORP NET', tag: 'known' }, { kind: 'vid', key: uid(301), tag: 'known' }];
  const R = E.games(cohortRows.concat(strangers), { evalDate: EVAL, tags });
  assert.equal(row(R, 'units', 'yut').u, 2); assert.equal(row(R, 'wide', 'yut').u, 4);
  assert.equal(R.who.cohorts[0].tag, 'known'); assert.equal(R.who.known, 7);
  const Ev = E.evaluate(cohortRows.concat(strangers), { evalDate: EVAL, tags });
  assert.ok(Object.values(Ev.daily.known).reduce((a, b) => a + b, 0) > 0, '일일 평가에도 아는 사람 줄이 생긴다');
});

/* 운영자 주변: 운영자 PC 가 쓰는 집 회선에서 같은 날 들어온 다른 기기 */
const home = { asorg: 'HOME FIBER', city: 'Cheonan' };
const nearRows = [];
['2026-12-01', '2026-12-02', '2026-12-03'].forEach(d => { nearRows.push(ses(1, d, '09:00', Object.assign({ me: true, dev: 'desktop' }, home)), ses(1, d, '21:00', Object.assign({ me: true, dev: 'desktop' }, home))); });
nearRows.push(ses(2, '2026-12-02', '14:00', Object.assign({ pv: [['/r/*', 1], ['/games/offroad/', 120]] }, home)));     // 같은 집 다른 폰
nearRows.push(ses(3, '2026-11-20', '14:00', Object.assign({ pv: [['/games/offroad/', 120]] }, home)));                   // 운영자가 없던 날 — 그냥 사람
nearRows.push(ses(4, '2026-12-02', '14:00', { pv: [['/games/offroad/', 120]] }));                                         // 다른 회선
ok('운영자 주변(추정)과 그 표시', () => {
  let S = grpOf(nearRows);
  const g = v => S.find(s => s.vid === uid(v) && !s.me).grp;
  assert.equal(g(2), 'near'); assert.equal(g(3), 'human'); assert.equal(g(4), 'human');
  S = grpOf(nearRows, [{ kind: 'vid', key: uid(2), tag: 'ok' }]); assert.equal(g(2), 'human', "'모르는 사람' 표시는 추정을 푼다");
  S = grpOf(nearRows, [{ kind: 'vid', key: uid(2), tag: 'me' }]); assert.equal(S.find(s => s.vid === uid(2)).grp, 'me');
  const R = E.games(nearRows, { evalDate: EVAL });
  assert.equal(R.who.near.length, 1); assert.equal(R.who.near[0].vid, uid(2));
  assert.equal(row(R, 'units', 'offroad').u, 2); assert.equal(row(R, 'wide', 'offroad').u, 3);
});

ok('휴대전화 통신망은 운영자 주변으로 묶지 않는다', () => {
  const rows = [];
  ['2026-12-01', '2026-12-02', '2026-12-03'].forEach(d => { rows.push(ses(1, d, '09:00', { me: true, dev: 'mobile', asorg: 'BIG MOBILE', city: 'Seoul' }), ses(1, d, '21:00', { me: true, dev: 'mobile', asorg: 'BIG MOBILE', city: 'Seoul' })); });
  rows.push(ses(2, '2026-12-02', '14:00', { asorg: 'BIG MOBILE', city: 'Seoul', pv: [['/games/dice/', 120]] }));
  assert.equal(grpOf(rows).find(s => s.vid === uid(2)).grp, 'human');
});

ok('첫날 해 보면 다시 오나 · 유입별 · 게임 사이 이동', () => {
  const rows = [
    ses(1, '2026-11-20', '10:00', { nw: true, src: 'chatgpt', pv: [['/games/roulette/', 90], ['/games/team/', 90]] }),
    ses(1, '2026-11-23', '10:00', { vn: 2, pv: [['/games/roulette/', 90]] }),
    ses(2, '2026-11-20', '11:00', { nw: true, src: 'google', pv: [['/games/roulette/', 10]] }),
    ses(3, '2026-11-20', '12:00', { nw: true, pv: [['/about/', 40]] }),
    ses(4, '2026-12-04', '12:00', { nw: true, pv: [['/games/roulette/', 90]] }),   // 8일이 안 지나 분모에서 빠진다
  ];
  for (let v = 10; v < 13; v++) rows.push(ses(v, '2026-11-21', '10:00', { pv: [['/games/roulette/', 90], ['/games/team/', 90]] }));
  const F = E.games(rows, { evalDate: EVAL }).site;
  assert.deepEqual([F.firstDay.play.x, F.firstDay.play.n], [1, 1]); assert.deepEqual([F.firstDay.short.x, F.firstDay.short.n], [0, 1]); assert.deepEqual([F.firstDay.none.x, F.firstDay.none.n], [0, 1]);
  assert.equal(F.funnel.sessions, 8); assert.equal(F.funnel.multi, 4);
  const ai = F.sources.find(s => s.k === 'ai'); assert.equal(ai.s, 1); assert.equal(ai.played.x, 1);
  assert.deepEqual(F.flows[0], { a: 'roulette', b: 'team', n: 4 });
  assert.equal(F.ret.human.d1.x, 1);
});

ok('초대 방: 방 표식이 쌓이면 방 단위로 센다', () => {
  const rows = [
    ses(1, '2026-12-01', '13:00', { pv: [['/r/*', 1, { i: 0, w: 0, a: 0, rm: 'aaaa1111' }], ['/games/yut/', 300, { i: 30, w: 280, a: 60, r: 9, rm: 'aaaa1111' }]] }),
    ses(2, '2026-12-01', '13:01', { pv: [['/r/*', 1, { i: 0, w: 0, a: 0, rm: 'aaaa1111' }], ['/games/yut/', 300, { i: 20, w: 250, a: 50, r: 7, rm: 'aaaa1111' }]] }),
    ses(3, '2026-12-02', '13:00', { pv: [['/r/*', 1, { i: 0, w: 0, a: 0, rm: 'bbbb2222' }], ['/games/yut/', 100, { i: 5, w: 90, a: 20, r: 2, rm: 'bbbb2222' }]] }),
  ];
  const R = E.games(rows, { evalDate: EVAL }), I = R.site.invite, y = row(R, 'units', 'yut');
  assert.equal(I.sessions, 3); assert.equal(I.rooms, 2); assert.equal(I.multi, 1); assert.equal(I.played.x, 3);
  assert.equal(y.kind, 'turn', '손 댄 비중 21% → 턴제'); assert.equal(y.estShare, 0); assert.equal(y.co, 2);
  assert.equal(R.site.sig.share, 100);
});

ok('순위 배지: 비슷한 두 게임은 확정이 아니고, 반분이 실제로 여러 가지다', () => {
  const rows = [];
  for (let v = 1; v <= 18; v++) rows.push(ses(v, '2026-11-2' + (v % 9), '10:00', { pv: [['/games/roulette/', 90]] }));
  for (let v = 101; v <= 116; v++) rows.push(ses(v, '2026-11-2' + (v % 9), '11:00', { pv: [['/games/ladder/', 90]] }));
  const R = E.games(rows, { evalDate: EVAL }), a = row(R, 'units', 'roulette'), b = row(R, 'units', 'ladder');
  assert.equal(a.e, 18); assert.equal(b.e, 16);
  assert.ok(a.stab.p1 > 20 && a.stab.p1 < 95, '18 대 16 은 1위 확정이 아니다: ' + a.stab.p1);
  assert.ok(b.stab.p1 > 5, '뒤진 쪽도 반분에 따라 1위가 된다: ' + b.stab.p1);
  assert.equal(a.stab.p3, 100);
});

ok('순위는 연 단위가 아니라 해 본 단위 수', () => {
  const rows = [];
  /* 날을 흩어 둔다 — 같은 시각에 8명 이상이면 단체 접속 1단위로 접힌다 */
  for (let v = 1; v <= 20; v++) rows.push(ses(v, '2026-11-2' + (v % 9), '10:00', { pv: [['/', 3], ['/games/dice/', v <= 4 ? 90 : 5]] }));   // 20명이 홈에서 들어와 열고 4명만 해 봄
  for (let v = 101; v <= 110; v++) rows.push(ses(v, '2026-11-2' + (v % 9), '11:00', { pv: [['/games/bingo/', 90]] }));                // 10명이 열고 10명 다 해 봄
  const R = E.games(rows, { evalDate: EVAL });
  assert.deepEqual(R.aud.units.rows.map(r => r.g), ['bingo', 'dice']);
  assert.equal(row(R, 'units', 'dice').u, 20); assert.equal(row(R, 'units', 'dice').e, 4);
});

ok('짧게 여러 번 연 것만으로는 해 본 단위가 아니다', () => {
  const rows = [1, 2, 3].map(i => ses(1, '2026-11-2' + i, '10:00', { pv: [['/games/dice/', 25]] }));
  const r = row(E.games(rows, { evalDate: EVAL }), 'units', 'dice');
  assert.equal(r.u, 1); assert.equal(r.e, 0); assert.equal(r.ret, 0);
});

ok("'아는 사람' 표시는 운영자 주변 추정보다 앞선다", () => {
  const S = grpOf(nearRows, [{ kind: 'vid', key: uid(2), tag: 'known' }]);
  assert.equal(S.find(s => s.vid === uid(2)).grp, 'known');
});

ok('조작 신호는 일일 평가의 사람 분류를 바꾸지 않는다(신호 도입일의 계단 방지)', () => {
  const S = grpOf([
    ses(1, '2026-12-01', '10:00', { pv: [['/games/roulette/', 6]] }),
    ses(2, '2026-12-01', '10:00', { pv: [['/games/roulette/', 6, { i: 5, w: 6, a: 6 }]] }),
  ]);
  assert.equal(S[0].grp, 'unsure'); assert.equal(S[1].grp, 'unsure');
});

ok('유효 시간은 머문 시간을 넘지 않고, 신호가 섞인 방문도 합쳐진다', () => {
  const S = grpOf([ses(1, '2026-12-01', '10:00', { pv: [['/team-generator/', 100, { i: 9, w: 400, a: 300 }], ['/games/team/', 50]] })]);
  const t = E.sessGames(S[0]).team;
  assert.equal(t.w, 150, '신호 있는 장 100(400 을 100 으로 자름) + 신호 없는 장 50'); assert.equal(t.est, 50); assert.equal(t.a, 100); assert.equal(t.landing, true);
});

ok('같은 날 떨어진 두 단체 접속은 서로 다른 단위', () => {
  const rows = [];
  for (let v = 1; v <= 9; v++) rows.push(ses(v, '2026-12-01', '10:0' + v, { country: 'VN', pv: [['/games/yut/', 300]], ev: [['game_end', 'yut']] }));
  for (let v = 11; v <= 19; v++) rows.push(ses(v, '2026-12-01', '20:0' + (v - 10), { country: 'VN', pv: [['/games/yut/', 300]], ev: [['game_end', 'yut']] }));
  const R = E.games(rows, { evalDate: EVAL });
  assert.equal(R.who.events.length, 2); assert.equal(row(R, 'units', 'yut').u, 2); assert.equal(R.aud.units.fold.event, 2);
});

ok('돌아온 사람은 이 기간에 처음 온 사람만 센다', () => {
  const rows = [
    ses(1, '2026-11-20', '10:00', { nw: true, pv: [['/games/dice/', 90]] }), ses(1, '2026-11-22', '10:00', { vn: 2, pv: [['/games/dice/', 90]] }),
    ses(2, '2026-11-20', '10:00', { vn: 7, pv: [['/games/dice/', 90]] }), ses(2, '2026-11-22', '10:00', { vn: 8, pv: [['/games/dice/', 90]] }),   // 전부터 오던 사람
    ses(3, '2026-11-20', '10:00', { nw: true, pv: [['/games/dice/', 90]] }),
  ];
  const d1 = E.games(rows, { evalDate: EVAL }).site.ret.human.d1;
  assert.deepEqual([d1.x, d1.n], [1, 2]);
});

ok('빈 입력에서도 죽지 않는다', () => {
  const R = E.games([], { evalDate: EVAL });
  assert.equal(R.aud.units.rows.length, 0); assert.equal(R.site.funnel.sessions, 0); assert.deepEqual(R.check.top3, []);
  assert.ok(E.evaluate([], { evalDate: EVAL }).summary);
});

console.log(`\n${n}개 통과`);
