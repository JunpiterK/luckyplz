// 빛길 클라이언트 코어(70-social.js) 시험 — node --test scripts/frontier/social.test.mjs
// 가짜 통신(transport) · 가짜 시계 · 가짜 저장소. 서버 계약 = docs/spacez_frontier/SOCIAL.md §2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

function loadAll() {
  delete globalThis.SZF;
  for (const f of ['scripts/frontier/src/10-core.js', 'scripts/frontier/src/70-social.js']) {
    vm.runInThisContext(read(f), { filename: f });
  }
  return globalThis.SZF;
}
const SZF = loadAll();
const T = SZF.social.TABLES;
const LANGS = SZF.social.LANGS;

const UID = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

function memStore() {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, v); }, remove: (k) => { m.delete(k); }, m };
}
function mk(o = {}) {
  const clock = { t: 1_800_000_000_000 };
  const calls = []; const emitted = []; const grants = [];
  const store = o.store || memStore(); const session = o.session || memStore();
  const handlers = Object.assign({
    szf_ping: () => ({ v: 1, uid: o.guest ? null : UID, day: 20000, season: 714 }),
    szf_me_sync: (a) => ({ uid: UID, bloc: null, bloc_changed_season: null, pilot: a.pilot, sec: a.sec, stars: a.stars, relays: a.relays })
  }, o.handlers || {});
  const state = { fail: null };
  const timers = []; let vis = true; const visCbs = [];
  const transport = async (name, args) => {
    calls.push({ name, args });
    if (state.fail) throw state.fail;
    const h = handlers[name];
    if (!h) throw Object.assign(new Error('Could not find the function public.' + name), { code: 'PGRST202' });
    return h(args);
  };
  const snap = { pilot: 2, sec: 3, stars: 10, relays: ['m02', 'm01'] };
  const s = SZF._socialCreate({
    transport, clock: () => clock.t, store, session, hint: () => true,
    snapshot: () => Object.assign({}, snap), localBloc: () => o.localBloc || null,
    grant: o.noGrant ? undefined : (r) => { grants.push(r); },
    lang: () => o.lang || 'en', emit: (ev, a) => emitted.push([ev, a]),
    timer: { set: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; }, clear: (id) => { if (timers[id]) timers[id].live = false; } },
    visible: { get: () => vis, on: (cb) => visCbs.push(cb) }
  });
  return { s, calls, clock, store, session, handlers, state, emitted, grants, snap, timers,
    setVisible(v) { vis = v; visCbs.forEach((cb) => cb()); },
    count: (n) => calls.filter((c) => c.name === n).length };
}
const sqlMissing = () => Object.assign(new Error('Could not find the function public.szf_ping without parameters in the schema cache'), { code: 'PGRST202' });
const MIN = 60000;

/* ───────── 꺼진 상태 ───────── */
test('운영자가 함수를 닫으면(권한 없음 42501) SQL 없음과 똑같다: offWhy sql, 30분 기억, 다시 묻지 않는다', async () => {
  const denied = () => Object.assign(new Error('permission denied for function szf_ping'), { code: '42501' });
  const session = memStore();
  const x = mk({ session, handlers: { szf_ping: () => { throw denied(); } } });
  assert.equal(await x.s.ready(), false);
  assert.equal(x.s.offWhy, 'sql');
  assert.equal(JSON.parse(session.get('szf_soc_off')).ttl, 30 * MIN);
  const y = mk({ session, handlers: { szf_ping: () => { throw denied(); } } }); y.clock.t = x.clock.t + 3 * MIN;
  await y.s.ready(); assert.equal(y.count('szf_ping'), 0, 'no second ping after 3 minutes');
  assert.deepEqual(await y.s.links.list(), []);
});

test('SQL 이 없으면 꺼진 채 조용하다: 핑 1번, 모든 호출이 빈 값, 던지지 않는다', async () => {
  const x = mk({ handlers: { szf_ping: () => { throw sqlMissing(); } } });
  assert.equal(x.s.on, false);
  assert.equal(await x.s.ready(), false);
  assert.equal(x.s.on, false); assert.equal(x.s.offWhy, 'sql');
  assert.deepEqual(await x.s.links.list(), []);
  assert.deepEqual(await x.s.mail.box(), { arrived: [], transit: [] });
  assert.deepEqual(await x.s.traces.view('m01'), { clears: 0, first: null, beacons: [] });
  assert.equal(await x.s.world.get(), null);
  assert.deepEqual(await x.s.names([UID]), {});
  for (const r of [await x.s.links.offer(), await x.s.links.accept('ABCD2345'), await x.s.mail.send(U2, 'cheer', 1, 1),
    await x.s.mail.open(5), await x.s.traces.clear('m01', 'clear'), await x.s.traces.put('m01', 1, 1), await x.s.traces.thanks(),
    await x.s.world.pledge('league'), await x.s.world.claim(1), await x.s.sync()]) {
    assert.equal(r.ok === false || r.skipped !== undefined, true);
  }
  assert.equal(x.calls.length, 1, '핑 한 번뿐: ' + x.calls.map((c) => c.name));
  assert.equal(x.count('szf_ping'), 1);
});

test('핑 부정 답은 sessionStorage 에 30분(통신 장애는 2분) 기억한다', async () => {
  const session = memStore();
  const a = mk({ session, handlers: { szf_ping: () => { throw sqlMissing(); } } });
  await a.s.ready();
  // 같은 세션의 새 페이지: 핑 없이 꺼진 채
  const b = mk({ session, handlers: { szf_ping: () => { throw sqlMissing(); } } });
  b.clock.t = a.clock.t + 29 * MIN;
  await b.s.ready();
  assert.equal(b.count('szf_ping'), 0); assert.equal(b.s.on, false);
  // 31분 뒤엔 다시 묻는다 — 이번엔 켜져 있다
  const c = mk({ session });
  c.clock.t = a.clock.t + 31 * MIN;
  await c.s.ready();
  assert.equal(c.count('szf_ping'), 1); assert.equal(c.s.on, true);
  assert.equal(session.get('szf_soc_off'), null, '켜지면 부정 기억을 지운다');
  // 통신 장애는 짧게(2분)
  const s2 = memStore();
  const d = mk({ session: s2 }); d.state.fail = new TypeError('fetch failed');
  await d.s.ready(); assert.equal(d.s.offWhy, 'net');
  const e = mk({ session: s2 }); e.clock.t = d.clock.t + 119000; await e.s.ready(); assert.equal(e.count('szf_ping'), 0);
  const f = mk({ session: s2 }); f.clock.t = d.clock.t + 121000; await f.s.ready(); assert.equal(f.count('szf_ping'), 1);
});

test('핑은 동시에 여러 번 불러도 한 번, 손님은 쓰기가 login 으로 끝난다', async () => {
  const x = mk({ guest: true });
  await Promise.all([x.s.ready(), x.s.ready(), x.s.links.list()]);
  assert.equal(x.count('szf_ping'), 1);
  assert.equal(x.s.on, true); assert.equal(x.s.me.uid, null);
  const r = await x.s.links.offer();
  assert.deepEqual([r.ok, r.error], [false, 'login']);
  assert.equal(x.count('szf_hs_offer'), 0, '손님은 서버를 부르지 않는다');
  // 읽기는 손님도(anon 허용)
  x.handlers.szf_dest_view = () => ({ clears: 3, first: { nickname: 'A' }, beacons: [] });
  assert.equal((await x.s.traces.view('m05')).clears, 3);
  assert.deepEqual(await x.s.links.list(), []);
  assert.equal(x.count('szf_links'), 0);
});

test('로그인 흔적이 없는 손님의 쓰기는 Supabase 를 싣지도 않는다', async () => {
  const calls = [];
  const s = SZF._socialCreate({ transport: async (n) => { calls.push(n); return {}; }, hint: () => false, store: memStore(), session: memStore() });
  const r = await s.traces.clear('m01', 'clear');
  assert.equal(r.error, 'login'); assert.equal(calls.length, 0);
});

/* ───────── 동기화 ───────── */
test('sync: 값이 같으면 건너뛰고, 바뀌어도 60초에 한 번, 새로고침해도 이어진다', async () => {
  const x = mk();
  let r = await x.s.sync();
  assert.equal(r.ok, true); assert.equal(x.count('szf_me_sync'), 1);
  assert.deepEqual(x.calls.find((c) => c.name === 'szf_me_sync').args, { pilot: 2, sec: 3, stars: 10, relays: ['m02', 'm01'] });
  x.clock.t += 61 * MIN / 60 * 61 / 61; // 61초
  r = await x.s.sync(); assert.equal(r.skipped, 'same'); assert.equal(x.count('szf_me_sync'), 1);
  x.snap.stars = 11;
  x.clock.t += 20000;                       // 총 81초가 아니라 방금 시도 이후 20초
  r = await x.s.sync();
  // 첫 push 로부터 61+20=81초 지났으므로 보낸다
  assert.equal(x.count('szf_me_sync'), 2);
  x.snap.stars = 12; x.clock.t += 30000;
  r = await x.s.sync(); assert.equal(r.skipped, 'wait'); assert.ok(r.retryMs > 0 && r.retryMs <= 30000);
  assert.equal(x.count('szf_me_sync'), 2, '60초 안에는 통신 없음');
  x.clock.t += 31000; await x.s.sync(); assert.equal(x.count('szf_me_sync'), 3);
  // 새로고침(같은 저장소): 같은 값이면 핑 외 통신 없음
  const y = mk({ store: x.store, session: x.session }); y.clock.t = x.clock.t + 5 * MIN; y.snap.stars = 12;
  r = await y.s.sync(); assert.equal(r.skipped, 'same'); assert.equal(y.count('szf_me_sync'), 0);
  // 새로고침 직후 60초 안이면 값이 달라도 기다린다(핑도 안 한다)
  const z = mk({ store: x.store }); z.clock.t = x.clock.t + 10000; z.snap.stars = 99;
  r = await z.s.sync(); assert.equal(r.skipped, 'wait'); assert.equal(z.calls.length, 0);
});

test('sync: 서버에 연합이 없고 기기에 고른 연합이 있으면 한 번 서약한다. 로그아웃이면 아무 것도 안 한다', async () => {
  const x = mk({ localBloc: 'choir', handlers: { szf_pledge: (a) => ({ uid: UID, bloc: a.bloc, bloc_changed_season: null }) } });
  const r = await x.s.sync();
  assert.equal(x.count('szf_pledge'), 1); assert.equal(r.bloc, 'choir'); assert.equal(x.s.me.bloc, 'choir');
  const g = mk({ guest: true }); const r2 = await g.s.sync();
  assert.equal(r2.skipped, 'login'); assert.equal(g.count('szf_me_sync'), 0);
});

test('autoSync: 시작 20초는 쉬고 60초 간격을 지킨다(로그인 흔적 필요)', async () => {
  const x = mk();
  x.s._autoSync(); assert.equal(x.timers.length, 0, '사회 화면을 연 적 없으면 예약도 없다'); assert.equal(x.calls.length, 0);
  await x.s.ready(); x.s._autoSync();
  assert.equal(x.timers.length, 1); assert.ok(x.timers[0].ms >= 20000 - 1, '첫 20초 쉼: ' + x.timers[0].ms);
  x.s._autoSync(); assert.equal(x.timers.length, 1, '예약은 하나');
  const noHint = SZF._socialCreate({ hint: () => false, transport: async () => ({}), store: memStore(), session: memStore(), timer: { set: () => { throw new Error('x'); }, clear() {} } });
  noHint._autoSync();   // 던지지 않고 예약도 없다
});

/* ───────── 우편 ───────── */
const POD = { kind: 'pod', reward: { prp: 8, aly: 0, dat: 0 } };
test('우편 열기: 보상은 한 번만 — 동시 호출·재시도·새로고침·서버 opened 모두', async () => {
  const x = mk({ handlers: { szf_mail_open: () => POD } });
  const [a, b] = await Promise.all([x.s.mail.open(5), x.s.mail.open(5)]);
  assert.equal(a.ok, true); assert.deepEqual(a, b);
  assert.equal(x.count('szf_mail_open'), 1); assert.equal(x.grants.length, 1);
  assert.deepEqual(x.grants[0], { prp: 8, aly: 0, dat: 0 });
  const r = await x.s.mail.open(5);
  assert.deepEqual([r.ok, r.error], [false, 'opened']); assert.equal(x.grants.length, 1); assert.equal(x.count('szf_mail_open'), 1);
  // 새로고침: 같은 저장소
  const y = mk({ store: x.store, handlers: { szf_mail_open: () => POD } });
  const r2 = await y.s.mail.open(5);
  assert.equal(r2.error, 'opened'); assert.equal(y.grants.length, 0); assert.equal(y.count('szf_mail_open'), 0);
  // 다른 계정은 같은 번호도 새로
  const z = mk({ store: x.store, handlers: { szf_ping: () => ({ v: 1, uid: U2, day: 1, season: 1 }), szf_mail_open: () => POD } });
  assert.equal((await z.s.mail.open(5)).ok, true); assert.equal(z.grants.length, 1);
  // 응답을 잃은 뒤 서버가 opened 라고 하면 그 번호는 기억하고 보상은 없다
  const w = mk({ handlers: { szf_mail_open: () => { throw new Error('szf:opened'); } } });
  assert.equal((await w.s.mail.open(9)).error, 'opened'); assert.equal(w.grants.length, 0);
  assert.equal((await w.s.mail.open(9)).error, 'opened'); assert.equal(w.count('szf_mail_open'), 1);
  // 응원은 보상 없음 · 거절(한도)은 기억하지 않아 내일 다시 열 수 있다
  const c = mk({ handlers: { szf_mail_open: () => ({ kind: 'cheer', reward: { prp: 0, aly: 0, dat: 0 } }) } });
  assert.equal((await c.s.mail.open(1)).kind, 'cheer'); assert.equal(c.grants.length, 0);
  const l = mk({ handlers: { szf_mail_open: () => { throw new Error('szf:pod_open_limit'); } } });
  assert.equal((await l.s.mail.open(1)).error, 'pod_open_limit');
  l.handlers.szf_mail_open = () => POD; assert.equal((await l.s.mail.open(1)).ok, true);
  assert.equal((await l.s.mail.open('x')).error, 'bad_arg');
});

test('우편 열기는 실제 경제 함수(SZF.econ.grant)로 보상을 넣고 한도를 넘는 값은 자른다', async () => {
  const st = memStore(); SZF._setStore(st); SZF._setNow(() => 1_800_000_000_000);
  const x = SZF._socialCreate({
    transport: async (n) => (n === 'szf_ping' ? { v: 1, uid: UID, day: 1, season: 1 } : { kind: 'pod', reward: { prp: 8, aly: 5, dat: 99999 } }),
    store: memStore(), session: memStore(), hint: () => true
  });
  const before = { ...SZF.save.get().res };
  const r = await x.mail.open(77);
  assert.equal(r.ok, true);
  const after = SZF.save.get().res;
  assert.equal(after.prp - before.prp, 8); assert.equal(after.aly - before.aly, 5); assert.equal(after.dat - before.dat, 1000);
  await x.mail.open(77);
  assert.equal(SZF.save.get().res.prp - before.prp, 8, '두 번째는 없다');
  // 감사·시즌도 같은 길
  const y = SZF._socialCreate({
    transport: async (n, a) => (n === 'szf_ping' ? { v: 1, uid: UID, day: 1, season: 1 }
      : n === 'szf_thanks_claim' ? { thanks: 3, reward: { prp: 0, aly: 0, dat: 3 } } : { pods: 3, won: true, winner: 'league', reward: { prp: 24, aly: 0, dat: 0 } }),
    store: memStore(), session: memStore(), hint: () => true
  });
  const d0 = SZF.save.get().res.dat;
  assert.equal((await y.traces.thanks()).thanks, 3); assert.equal(SZF.save.get().res.dat - d0, 3);
  const p0 = SZF.save.get().res.prp;
  assert.equal((await y.world.claim(713)).ok, true); assert.equal(SZF.save.get().res.prp - p0, 24);
  assert.equal((await y.world.claim(713)).error, 'claimed'); assert.equal(SZF.save.get().res.prp - p0, 24);
  SZF._setStore(null); SZF._setNow(null);
});

test('우편함: 도착 목록에서 이미 연 것을 거르고, 개수 변화에만 social:mail 을 낸다(폴링·가시성)', async () => {
  const arrived = [{ id: 1, kind: 'cheer', uid: U2, nickname: 'B', bloc: 'league', pilot: 1, phrase: 3, emote: 1, sent_at: 'x', deliver_at: 'y' },
    { id: 2, kind: 'pod', uid: U2, nickname: 'B', bloc: 'league', pilot: 1, phrase: 0, emote: 0, sent_at: 'x', deliver_at: 'y' }];
  const box = { arrived, transit: [{ sent_at: 's', deliver_at: 'd1', sec: 4 }] };
  const x = mk({ handlers: { szf_mail_box: () => JSON.parse(JSON.stringify(box)), szf_mail_open: () => POD } });
  x.s.mail.watch(true); await new Promise((r) => setTimeout(r, 5));
  assert.equal(x.count('szf_mail_box'), 1);
  assert.equal(x.emitted.filter((e) => e[0] === 'social:mail').length, 1);
  assert.deepEqual(x.s.mail.counts(), { arrived: 2, transit: 1 });
  assert.equal(x.timers.filter((t) => t.live).length, 1); assert.equal(x.timers.at(-1).ms, 60000);
  // 같은 내용 → 알림 없음
  x.clock.t += 61000; { const tm = x.timers.at(-1); tm.live = false; await tm.fn(); } await new Promise((r) => setTimeout(r, 5));
  assert.equal(x.count('szf_mail_box'), 2);
  assert.equal(x.emitted.filter((e) => e[0] === 'social:mail').length, 1);
  // 하나 열면 알림(열림) · 다음 목록에서 빠진다
  await x.s.mail.open(2);
  assert.equal((await x.s.mail.box({ fresh: true })).arrived.length, 1);
  // 숨으면 타이머가 멈추고, 돌아오면(20초 넘게 지났으면) 한 번 확인한다
  x.setVisible(false); assert.equal(x.timers.filter((t) => t.live).length, 0);
  x.clock.t += 5000; const n0 = x.count('szf_mail_box'); x.setVisible(true); await new Promise((r) => setTimeout(r, 5));
  assert.equal(x.count('szf_mail_box'), n0, '5초 만에 돌아오면 다시 묻지 않는다');
  x.clock.t += 30000; x.setVisible(false); x.setVisible(true); await new Promise((r) => setTimeout(r, 5));
  assert.equal(x.count('szf_mail_box'), n0 + 1);
  assert.equal(x.timers.filter((t) => t.live).length, 1);
  x.s.mail.watch(false); assert.equal(x.timers.filter((t) => t.live).length, 0);
});

test('우편 보내기: 인자 범위를 먼저 검사하고 서버 오류를 그대로 코드로 돌려준다', async () => {
  const x = mk({ handlers: { szf_mail_send: () => ({ id: 7, deliver_at: 'z' }) } });
  assert.equal((await x.s.mail.send('nope', 'cheer', 1, 1)).error, 'bad_arg');
  assert.equal((await x.s.mail.send(U2, 'gift', 1, 1)).error, 'bad_arg');
  assert.equal((await x.s.mail.send(U2, 'cheer', 24, 1)).error, 'bad_arg');
  assert.equal((await x.s.mail.send(U2, 'cheer', 1, 8)).error, 'bad_arg');
  assert.equal(x.count('szf_mail_send'), 0);
  assert.deepEqual(await x.s.mail.send(U2, 'pod'), { ok: true, id: 7, deliver_at: 'z' });
  assert.deepEqual(x.calls.at(-1).args, { to: U2, kind: 'pod', phrase: 0, emote: 0 });
  x.handlers.szf_mail_send = () => { throw new Error('szf:mail_full'); };
  const r = await x.s.mail.send(U2, 'cheer', 2, 2); assert.deepEqual([r.ok, r.error, r.msg], [false, 'mail_full', 'sx.err.mail_full']);
});

/* ───────── 악수 ───────── */
test('악수: 코드 정규화·모양 검사·링크 만들기와 읽기', async () => {
  const x = mk({ handlers: { szf_hs_accept: (a) => (a.code === 'ABCD2345' ? { ok: true, uid: U2, nickname: 'B' } : { ok: false, error: 'hs_bad' }), szf_links: () => [{ uid: U2 }] } });
  assert.deepEqual(await x.s.links.accept('abcd 2345'), { ok: true, uid: U2, nickname: 'B' });
  assert.equal(x.calls.at(-1).args.code, 'ABCD2345');
  assert.equal((await x.s.links.accept('short')).error, 'hs_bad'); assert.equal(x.count('szf_hs_accept'), 1, '모양이 틀리면 서버에 묻지 않는다');
  const bad = await x.s.links.accept('ZZZZ2345'); assert.deepEqual([bad.ok, bad.error], [false, 'hs_bad']);
  assert.equal((await x.s.links.list()).length, 1); assert.equal((await x.s.links.list()).length, 1); assert.equal(x.count('szf_links'), 1, '30초 캐시');
  await x.s.links.accept('ABCD2345'); await x.s.links.list(); assert.equal(x.count('szf_links'), 2, '링크가 바뀌면 캐시를 버린다');
  const url = x.s.links.url('abcd2345', 'https://luckyplz.com/');
  assert.equal(url, 'https://luckyplz.com/games/frontier/?hs=ABCD2345');
  assert.equal(x.s.links.parse(url), 'ABCD2345'); assert.equal(x.s.links.parse('?a=1&hs=abcd2345'), 'ABCD2345');
  assert.equal(x.s.links.parse('?hs=<script>'), null); assert.equal(x.s.links.parse('?x=1'), null); assert.equal(x.s.links.parse(''), null);
  assert.equal((await x.s.links.unlink('x')).error, 'bad_arg');
});

/* ───────── 흔적 · 줄 ───────── */
test('흔적 읽기 캐시 2분 · clear 가 비운다 · 목적지 모양 검사', async () => {
  const x = mk({ handlers: { szf_dest_view: () => ({ clears: 5, first: null, beacons: [{ id: 1 }] }), szf_clear: () => ({ clears: 6, pts_added: 1, pts_today: 1 }) } });
  await x.s.traces.view('m05'); await x.s.traces.view('m05');
  assert.equal(x.count('szf_dest_view'), 1);
  x.clock.t += 2 * MIN - 1; await x.s.traces.view('m05'); assert.equal(x.count('szf_dest_view'), 1);
  x.clock.t += 2; await x.s.traces.view('m05'); assert.equal(x.count('szf_dest_view'), 2, '2분 뒤 만료');
  const r = await x.s.traces.clear('m05', 'clear'); assert.deepEqual(r, { ok: true, clears: 6, pts_added: 1, pts_today: 1 });
  assert.equal(x.s.me.pts_today, 1);
  await x.s.traces.view('m05'); assert.equal(x.count('szf_dest_view'), 3, 'clear 뒤엔 다시 읽는다');
  assert.deepEqual(await x.s.traces.view('m99'), { clears: 0, first: null, beacons: [] }); assert.equal(x.count('szf_dest_view'), 3);
  assert.equal((await x.s.traces.clear('m05', 'bad')).error, 'bad_arg');
  assert.equal((await x.s.traces.put('m05', 12, 0)).error, 'bad_arg');
  assert.equal((await x.s.traces.put('m05', 0, 40)).error, 'bad_arg');
  assert.equal((await x.s.traces.ack(0)).error, 'bad_arg');
});

test('끊긴 동안의 clear 는 줄(최대 20·중복 없음)에 넣고 나중에 순서대로 다시 보낸다', async () => {
  const x = mk({ handlers: { szf_clear: () => ({ clears: 1, pts_added: 1, pts_today: 2 }) } });
  await x.s.ready();
  const real = x.handlers.szf_clear;
  x.handlers.szf_clear = () => { throw new TypeError('fetch failed'); };
  const r = await x.s.traces.clear('m01', 'clear');
  assert.deepEqual([r.ok, r.error, r.queued], [false, 'net', true]);
  await x.s.traces.clear('m01', 'clear');
  assert.equal(JSON.parse(x.store.get('szf_soc_q')).items.length, 1, '같은 것은 한 번만');
  for (let i = 2; i <= 30; i++) await x.s.traces.clear('m' + String(i).padStart(2, '0'), 'clear');
  const q = JSON.parse(x.store.get('szf_soc_q')); assert.equal(q.items.length, 20); assert.equal(q.items.at(-1).d, 'm30');
  // 회선이 돌아오면 줄이 비워진다(새 페이지에서도)
  const sent = []; x.handlers.szf_clear = (a) => { sent.push(a.dest); return real(a); };
  const y = mk({ store: x.store, handlers: { szf_clear: (a) => { sent.push(a.dest); return real(a); } } });
  assert.equal(await y.s.traces.flush(), 20);
  assert.equal(sent.length, 20); assert.equal(sent[0], 'm11');
  assert.equal(y.store.get('szf_soc_q'), null);
  // 줄 안에 영구 거절이 섞이면 버리고 계속
  const z = mk({ handlers: { szf_clear: () => { throw new TypeError('fetch failed'); } } });
  await z.s.traces.clear('m02', 'daily'); await z.s.traces.clear('m03', 'daily');
  let n = 0; z.handlers.szf_clear = (a) => { n++; if (a.dest === 'm02') throw new Error('szf:not_cleared'); return { clears: 1, pts_added: 2, pts_today: 2 }; };
  assert.equal(await z.s.traces.flush(), 1); assert.equal(n, 2); assert.equal(z.store.get('szf_soc_q'), null);
  // 일시 거절(rate)이면 남기고 멈춘다
  const w = mk({ handlers: { szf_clear: () => { throw new Error('szf:rate'); } } });
  const wr = await w.s.traces.clear('m04', 'war'); assert.equal(wr.queued, true);
  assert.equal(await w.s.traces.flush(), 0); assert.equal(JSON.parse(w.store.get('szf_soc_q')).items.length, 1);
  // 3일 지난 것은 버린다
  w.clock.t += 3 * 86400000 + 1; w.handlers.szf_clear = () => ({ clears: 1, pts_added: 0, pts_today: 0 });
  assert.equal(await w.s.traces.flush(), 0); assert.equal(w.store.get('szf_soc_q'), null);
  // 영구 거절(손님 등)은 줄에 넣지 않는다
  const g = mk({ guest: true }); assert.equal((await g.s.traces.clear('m01', 'clear')).queued, undefined); assert.equal(g.store.get('szf_soc_q'), null);
});

/* ───────── 세계 · 이름 ───────── */
test('세계 전선 60초 캐시 · 서약이 비운다 · 내 연합을 읽는다', async () => {
  const W = { day: 1, season: 1, days_left: 5, my: { bloc: 'league', pts_today: 4 }, secs: [], held: {}, prev: null };
  const x = mk({ handlers: { szf_world: () => W, szf_pledge: (a) => ({ uid: UID, bloc: a.bloc, bloc_changed_season: 1 }) } });
  assert.deepEqual(await x.s.world.get(), W); await x.s.world.get(); assert.equal(x.count('szf_world'), 1);
  assert.equal(x.s.me.bloc, 'league'); assert.equal(x.s.me.pts_today, 4);
  x.clock.t += 60001; await x.s.world.get(); assert.equal(x.count('szf_world'), 2);
  assert.equal((await x.s.world.pledge('nope')).error, 'bad_arg'); assert.equal(x.count('szf_pledge'), 0);
  assert.equal((await x.s.world.pledge('choir')).bloc, 'choir'); await x.s.world.get(); assert.equal(x.count('szf_world'), 3);
  x.handlers.szf_pledge = () => { throw new Error('szf:bloc_locked'); };
  assert.equal((await x.s.world.pledge('league')).error, 'bloc_locked');
  // 서버 일시 오류는 캐시하지 않는다
  const y = mk({ handlers: { szf_world: () => { throw new TypeError('fetch failed'); } } });
  assert.equal(await y.s.world.get(), null); y.handlers.szf_world = () => W; assert.deepEqual(await y.s.world.get(), W);
});

test('이름: 10분 캐시 · 32명씩 묶어서 · 없는 계정도 기억 · 같은 요청은 합친다', async () => {
  const id = (i) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
  const x = mk({ handlers: { szf_names: (a) => a.uids.filter((u) => u !== id(3)).map((u) => ({ uid: u, nickname: 'n' + u.slice(-3), bloc: null, pilot: 0, stars: 0 })) } });
  const all = Array.from({ length: 40 }, (_, i) => id(i + 1));
  const o = await x.s.names(all);
  assert.equal(x.count('szf_names'), 2); assert.equal(x.calls.filter((c) => c.name === 'szf_names')[0].args.uids.length, 32);
  assert.equal(Object.keys(o).length, 39, '없는 계정은 빠진다');
  await x.s.names(all); assert.equal(x.count('szf_names'), 2, '없는 계정(3번)도 다시 묻지 않는다');
  const [p, q] = await Promise.all([x.s.names([id(50)]), x.s.names([id(50), id(51)])]);
  assert.equal(x.count('szf_names'), 4); assert.ok(p[id(50)] && q[id(50)] && q[id(51)]);
  x.clock.t += 10 * MIN + 1; await x.s.names([id(1)]); assert.equal(x.count('szf_names'), 5, '10분 뒤 만료');
  assert.deepEqual(await x.s.names(['bad', 5, null]), {}); assert.equal(x.count('szf_names'), 5);
});

/* ───────── 지연 · 문구 · 오류 ───────── */
test('빛 지연표 = 서버 SQL 함수(64쌍) = SOCIAL.md 표', () => {
  // 선택: 공유 상수 주석이 아니라 SQL 파일을 직접 읽어 같은 규칙(자르기·절댓값·5 이상)으로 계산해 견준다
  const sql = read('supabase/migrations/2026-12-10-frontier-social.sql');
  const fn = /function public\.szf_lag_seconds[\s\S]*?\$\$;/.exec(sql)[0];
  assert.match(fn, /least\(abs\(greatest\(1, least\(8, coalesce\(sec_a, 1\)\)\) - greatest\(1, least\(8, coalesce\(sec_b, 1\)\)\)\), 5\)/, 'SQL 의 자르기·절댓값 규칙이 바뀌었다 — 클라이언트도 같이 고칠 것');
  const whens = [...fn.matchAll(/when (\d) then (\d+)/g)].map((m) => [+m[1], +m[2]]);
  const els = /else (\d+) end/.exec(fn)[1];
  const sqlTable = [0, 1, 2, 3, 4].map((d) => whens.find((w) => w[0] === d)[1]).concat([+els]);
  assert.deepEqual(sqlTable, T.LAG);
  let n = 0;
  for (let a = 1; a <= 8; a++) for (let b = 1; b <= 8; b++) { assert.equal(SZF.social.lag.seconds(a, b), sqlTable[Math.min(5, Math.abs(a - b))]); n++; }
  assert.equal(n, 64);
  assert.equal(SZF.social.lag.seconds(null, null), 10); assert.equal(SZF.social.lag.seconds(0, 99), 21600); assert.equal(SZF.social.lag.seconds(undefined, 3), 600);
  const doc = read('docs/spacez_frontier/SOCIAL.md');
  const row = /^\s*\| 지연 \| (.+) \|\s*$/m.exec(doc)[1].split('|').map((s) => s.trim());
  const secs = row.map((s) => (/시간/.test(s) ? 3600 : /분/.test(s) ? 60 : 1) * parseInt(s, 10));
  assert.deepEqual(secs, T.LAG);
});

test('지연 문구 6개 언어', () => {
  const s = SZF.social.lag;
  const want = { ko: ['10초', '2분', '6시간'], en: ['10 s', '2 min', '6 h'], ja: ['10秒', '2分', '6時間'], zh: ['10秒', '2分钟', '6小时'], es: ['10 s', '2 min', '6 h'], pt: ['10 s', '2 min', '6 h'] };
  for (const lg of LANGS) {
    assert.deepEqual([s.span(10, lg), s.span(120, lg), s.span(21600, lg)], want[lg]);
    assert.ok(s.text(120, lg).includes(want[lg][1]), s.text(120, lg));
  }
  assert.equal(s.text(120, 'en'), 'arrives in 2 min'); assert.equal(s.text(120, 'ko'), '2분 뒤 도착'); assert.equal(s.span(1800, 'en'), '30 min'); assert.equal(s.span(7200, 'en'), '2 h');
  const x = mk();
  assert.equal(x.s.lag.eta(x.clock.t + 120000, 'en'), 'arrives in 2 min'); assert.equal(x.s.lag.eta(x.clock.t - 1, 'en'), 'arrived');
  assert.equal(x.s.lag.eta(new Date(x.clock.t + 21600000).toISOString(), 'ja'), '6時間後に到着');
});

/* 한글 받침 — 시험은 구현과 따로 짠다 */
const batchim = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : -1; };
const KO_PAIR = { '{을/를}': (b) => (b ? '을' : '를'), '{이/가}': (b) => (b ? '이' : '가'), '{은/는}': (b) => (b ? '은' : '는'), '{과/와}': (b) => (b ? '과' : '와'), '{으로/로}': (b) => (b && b !== 8 ? '으로' : '로') };

test('표지 문구: 6개 언어 × 12 틀 × 40 낱말 = 2880 조합 전부 — 빈 칸·조사 겹침·금칙어 없음', () => {
  const BAD = /연방|federation|federación|federação|連邦|联邦|\bfederal/i;
  let n = 0;
  for (const lg of LANGS) {
    assert.equal(T.WORDS[lg].length, 40, lg + ' 낱말 수'); assert.equal(T.TPLS[lg].length, 12, lg + ' 틀 수');
    assert.equal(T.PHRASES[lg].length, 24, lg + ' 문구 수'); assert.equal(T.EMOTES[lg].length, 8, lg + ' 몸짓 수');
    assert.equal(new Set(T.WORDS[lg]).size, 40, lg + ' 낱말 중복'); assert.equal(new Set(T.PHRASES[lg]).size, 24);
    for (const tpl of T.TPLS[lg]) assert.equal((tpl.match(/\{w\}/g) || []).length, 1, lg + ' 틀에 {w} 가 정확히 하나: ' + tpl);
    for (let t = 0; t < 12; t++) for (let w = 0; w < 40; w++) {
      const s = SZF.social.text.compose(t, w, lg); n++;
      assert.ok(s, `${lg} ${t}/${w} 빈 문구`);
      assert.ok(!/[{}]/.test(s), `${lg} ${t}/${w} 남은 칸: ${s}`);
      assert.ok(s.includes(T.WORDS[lg][w]), `${lg} ${t}/${w} 낱말 없음: ${s}`);
      assert.equal(s, s.trim()); assert.ok(!/ {2}/.test(s), `이중 공백: ${s}`);
      assert.ok(!BAD.test(s), '금칙어: ' + s);
      assert.ok(s.length <= 40, `너무 김(${s.length}): ${s}`);
      assert.ok(!/(을를|를을|이가|가이|은는|는은|과와|와과)/.test(s) || false, '조사 겹침: ' + s);
      if (lg === 'ko') {
        assert.ok(!/[()/]/.test(s), '미결정 조사: ' + s);
        const tpl = T.TPLS.ko[t]; const word = T.WORDS.ko[w];
        const m = /\{w\}(\{[^}]+\})/.exec(tpl);
        if (m) {
          const want = tpl.replace('{w}', word).replace(m[1], KO_PAIR[m[1]](batchim(word)));
          assert.equal(s, want, `조사 틀림 ${t}/${w}`);
        }
        assert.ok(batchim(word) >= 0, '한국어 낱말 끝이 한글이 아님: ' + word);
      }
    }
  }
  assert.equal(n, 2880);
  // 조사 표본
  assert.equal(SZF.social.text.compose(0, 0, 'ko'), '여기서는 연료를 조심해요');      // 료: 받침 없음
  assert.equal(SZF.social.text.compose(0, 1, 'ko'), '여기서는 왼쪽을 조심해요');      // 쪽: 받침 ㄱ
  assert.equal(SZF.social.text.compose(7, 17, 'ko'), '브레이크로 가요');
  assert.equal(SZF.social.text.compose(7, 14, 'ko'), '어둠으로 가요');
  assert.equal(SZF.social.text.compose(7, 28, 'ko'), '길로 가요');                     // ㄹ 받침 → 로
  assert.equal(SZF.social.text.compose(1, 13, 'ko'), '빛이 답이에요');
  assert.equal(SZF.social.text.compose(9, 26, 'ko'), '친구와 함께라면 괜찮아요' .replace('와', '와'));
  assert.equal(SZF.social.text.compose(12, 0, 'en'), ''); assert.equal(SZF.social.text.compose(0, 40, 'en'), ''); assert.equal(SZF.social.text.compose('a', 0, 'en'), '');
  assert.equal(SZF.social.text.compose(0, 0, 'xx'), 'Careful here: fuel', '모르는 언어는 영어');
  // 미리보기(고르는 화면용)
  assert.equal(SZF.social.text.preview(0, 'en'), 'Careful here: …'); assert.equal(SZF.social.text.preview(0, 'ko'), '여기서는 …을(를) 조심해요');
  assert.equal(SZF.social.text.templates('en').length, 12);
});

test('우편 문구·몸짓·손님 이름', () => {
  for (const lg of LANGS) {
    for (let i = 0; i < 24; i++) { const p = SZF.social.text.phrase(i, lg); assert.ok(p && !/연방|federation|federación|federação|連邦|联邦/i.test(p), lg + i); }
    for (let i = 0; i < 8; i++) assert.ok(SZF.social.text.emote(i, lg));
    assert.match(SZF.social.text.guestName('dev-1', lg), /^.+-\d{4}$/);
  }
  assert.equal(SZF.social.text.phrase(24, 'en'), ''); assert.equal(SZF.social.text.emote(-1, 'en'), '');
  assert.equal(SZF.social.text.guestName('dev-1', 'ko'), SZF.social.text.guestName('dev-1', 'ko'));
  assert.notEqual(SZF.social.text.guestName('dev-1', 'ko'), SZF.social.text.guestName('dev-2', 'ko'));
  assert.match(SZF.social.text.guestName('a', 'ko'), /^개척자-/);
});

test('오류 문구가 SOCIAL.md 의 모든 코드를 덮는다(새 코드가 문서에만 있으면 실패)', () => {
  const doc = read('docs/spacez_frontier/SOCIAL.md');
  const codes = new Set();
  const line = /오류 코드 전체:(.*)/.exec(doc)[1];
  for (const m of line.matchAll(/`([a-z_]+)`/g)) codes.add(m[1]);
  for (const m of doc.matchAll(/szf:([a-z_]+)/g)) codes.add(m[1]);
  // 서버 SQL 이 실제로 던지는 코드와도 맞춘다
  const sql = read('supabase/migrations/2026-12-10-frontier-social.sql');
  for (const m of sql.matchAll(/raise exception 'szf:([a-z_]+)'/g)) codes.add(m[1]);
  assert.ok(codes.size >= 23, '문서에서 코드를 못 읽었다: ' + [...codes]);
  codes.add('hs_bad'); codes.add('net'); codes.add('off'); codes.add('unknown');   // 클라이언트가 만드는 것
  for (const c of codes) for (const lg of LANGS) {
    assert.ok(T.ERR[lg][c] && T.ERR[lg][c].length > 2, `메시지 없음: ${lg}/${c}`);
    assert.ok(!/연방|federation/i.test(T.ERR[lg][c]));
  }
  assert.equal(SZF.social.err.key('mail_full'), 'sx.err.mail_full'); assert.equal(SZF.social.err.key('zzz'), 'sx.err.unknown');
  // SZF.t 로 나온다
  SZF.setLang('ko'); assert.equal(SZF.t(SZF.social.err.key('login')), T.ERR.ko.login);
  SZF.setLang('pt'); assert.equal(SZF.t('sx.err.opened'), T.ERR.pt.opened); SZF.setLang('en');
  assert.equal(SZF.social.err.text('rate', 'ja'), T.ERR.ja.rate);
});

test('서버 오류 → 코드 대응', async () => {
  const x = mk();
  const co = x.s._internal.codeOf;
  assert.equal(co(new Error('szf:link_full')), 'link_full');
  assert.equal(co(Object.assign(new Error('permission denied for function'), { code: '42501' })), 'login');
  assert.equal(co(new TypeError('fetch failed')), 'net');
  assert.equal(co(sqlMissing()), 'off');
});

test('서버 응답이 이상해도 던지지 않는다 (null·빈 객체)', async () => {
  const x = mk({ handlers: { szf_mail_box: () => null, szf_links: () => null, szf_dest_view: () => ({}), szf_world: () => null, szf_mail_send: () => null } });
  assert.deepEqual(await x.s.mail.box(), { arrived: [], transit: [] });
  assert.deepEqual(await x.s.links.list(), []);
  assert.deepEqual(await x.s.traces.view('m01'), { clears: 0, first: null, beacons: [] });
  await x.s.world.get();
  const r = await x.s.mail.send(U2, 'cheer', 1, 1).catch(() => 'threw');
  assert.notEqual(r, 'threw');
});

/* ───────── 통제 시간(한 시계) · 기기 키 · 지정 악수 · 서약 ───────── */
test('통제 시간 상수: SQL 파일과 70-social.js 의 32400 · 20458 · 7 · 4 가 같다(두 곳이 어긋나면 하루·시즌 경계가 둘이 된다)', () => {
  const sql = read('supabase/migrations/2026-12-10-frontier-social.sql');
  const js = read('scripts/frontier/src/70-social.js');
  // 머리표: -- szf-clock: offset=… base=… week=… season_weeks=…  /  * szf-clock: …
  const mark = (t) => { const m = /szf-clock: offset=(\d+) base=(\d+) week=(\d+) season_weeks=(\d+)/.exec(t); return m && m.slice(1).map(Number); };
  assert.deepEqual(mark(sql), [32400, 20458, 7, 4]);
  assert.deepEqual(mark(js), [32400, 20458, 7, 4]);
  // 머리표만 믿지 않는다 — 실제 식에 쓰인 상수를 읽는다
  const sqlDay = /function public\.szf_day\(\)[\s\S]*?floor\(\(extract\(epoch from public\.szf_now\(\)\) \+ (\d+)\) \/ (\d+)\)/.exec(sql);
  const sqlWeek = /function public\.szf_kweek\(p_day int\)[\s\S]*?floor\(\(p_day - (\d+)\) \/ (\d+)\.0\)/.exec(sql);
  const sqlSeason = /function public\.szf_kseason\(p_week int\)[\s\S]*?floor\(p_week \/ (\d+)\.0\)/.exec(sql);
  const sqlStart = /function public\.szf_season_start\(p_season int\)[\s\S]*?select (\d+) \+ p_season \* (\d+)/.exec(sql);
  assert.deepEqual([sqlDay[1], sqlDay[2], sqlWeek[1], sqlWeek[2], sqlSeason[1], sqlStart[1], sqlStart[2]], ['32400', '86400', '20458', '7', '4', '20458', '28']);
  const jsC = /const CTL = \{ off: (\d+), base: (\d+), week: (\d+), season: (\d+) \}/.exec(js);
  assert.deepEqual(jsC.slice(1).map(Number), [32400, 20458, 7, 4]);
  assert.equal(Number(sqlStart[2]), Number(jsC[3]) * Number(jsC[4]), '28 = 7 × 4');
  // 서버 SQL 에 옛 UTC 식(나눗셈만)이 남아 있지 않다
  assert.doesNotMatch(sql, /floor\(extract\(epoch from public\.szf_now\(\)\) \/ 86400\)/);
  assert.doesNotMatch(sql, /p_day \/ 28\.0|\* 28 \+ 27/);
});

test('통제 시간 계산: 14:59:59Z / 15:00:00Z 는 다른 날, 일요일 23:59:59 / 월요일 00:00:00 은 다른 주, 3주 → 4주에 시즌', () => {
  const { ctl } = mk().s;
  const ms = (iso) => Date.parse(iso);
  assert.equal(ctl.day(ms('2031-03-05T15:00:00Z')), ctl.day(ms('2031-03-05T14:59:59Z')) + 1);
  assert.equal(ctl.day(ms('2026-01-04T15:00:00Z')), 20458, '2026-01-05 00:00(통제 시간) = 기준 월요일');
  assert.equal(ctl.dow(20458), 0); assert.equal(ctl.dow(20463), 5); assert.equal(ctl.dow(20464), 6); assert.equal(ctl.dow(20457), 6);
  const mon = ctl.dayStartMs(20458 + 70);
  assert.equal(ctl.week(ctl.day(mon - 1000)) + 1, ctl.week(ctl.day(mon)));
  assert.equal(ctl.dow(ctl.day(mon - 1000)), 6); assert.equal(ctl.dow(ctl.day(mon)), 0);
  assert.deepEqual([3, 4, 7, 8, -1].map(ctl.season), [0, 1, 1, 2, -1]);
  assert.equal(ctl.season(ctl.week(20458 + 27)), 0); assert.equal(ctl.season(ctl.week(20458 + 28)), 1);
  assert.equal(ctl.seasonStartDay(2), 20458 + 56);
  assert.equal(ctl.dayStartMs(ctl.day(ms('2031-03-05T15:00:00Z'))), ms('2031-03-05T15:00:00Z'));
});

test('핑: now_ms 로 시계 오차를 어림하고, susp·week 를 담는다(옛 서버 값이 없어도 안전)', async () => {
  const x = mk({ handlers: { szf_ping: () => ({ v: 1, uid: UID, day: 20500, week: 6, season: 1, now_ms: 1_800_000_030_000, susp: true }) } });
  await x.s.ready();
  const me = x.s.me;
  assert.equal(me.susp, true); assert.equal(me.week, 6); assert.equal(me.nowMs, 1_800_000_030_000);
  assert.equal(me.skew, 30000, '서버가 30초 앞섬(요청·응답이 같은 순간이면)');
  assert.equal(x.s.ctl.serverNow(), x.clock.t + 30000);
  const t = x.s.ctl.today(); assert.deepEqual([t.day, t.week], [ctl0(x.clock.t + 30000), ctl1(ctl0(x.clock.t + 30000))]);
  const y = mk();                                          // now_ms·susp·week 없음
  await y.s.ready();
  assert.deepEqual([y.s.me.susp, y.s.me.nowMs, y.s.me.skew, y.s.me.week], [false, null, 0, Math.floor((20000 - 20458) / 7)]);
  function ctl0(ms) { return Math.floor((Math.floor(ms / 1000) + 32400) / 86400); }
  function ctl1(day) { return Math.floor((day - 20458) / 7); }
});

/** 브라우저가 실제로 내는 모양의 키(P-256 비압축 점 65바이트 → base64url 87자) */
async function stdKey() {
  const kp = await globalThis.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return Buffer.from(new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', kp.publicKey))).toString('base64url');
}
test('기기 키: 표준 모양만(86자 + 끝 글자 16종 + 선택 =) 서버에 올린다(p_pk), 오류는 코드로', async () => {
  const x = mk({ handlers: { szf_key_set: () => ({ ok: true, n: 2 }) } });
  const key = await stdKey();
  assert.match(key, /^[A-Za-z0-9_-]{86}[AEIMQUYcgkosw048]$/, '실제 키는 표준 모양이다');
  for (const bad of ['', 'short', null, undefined, 5, key + '!!', key.slice(1), '+'.repeat(87), key.slice(0, 86) + 'B', key.slice(0, 86) + 'D', key + '==', key.slice(0, 86) + 'B=']) assert.equal((await x.s.keySet(bad)).error, 'key_bad', String(bad));
  assert.equal(x.count('szf_key_set'), 0, '모양이 틀리면 서버에 묻지 않는다(손으로 자르거나 붙인 키는 올리지 않는다)');
  assert.deepEqual(await x.s.keySet(key), { ok: true, n: 2 });
  assert.deepEqual(x.calls.find((c) => c.name === 'szf_key_set').args, { p_pk: key });
  assert.deepEqual(await x.s.keySet(key + '='), { ok: true, n: 2 }, '끝의 = 는 서버가 받는다');
  x.handlers.szf_key_set = () => { throw new Error('szf:key_limit'); };
  const r = await x.s.keySet(await stdKey()); assert.deepEqual([r.ok, r.error, r.msg], [false, 'key_limit', 'sx.err.key_limit']);
  x.handlers.szf_key_set = () => { throw new Error('szf:key_taken'); };
  const r2 = await x.s.keySet(await stdKey()); assert.deepEqual([r2.ok, r2.error, r2.msg], [false, 'key_taken', 'sx.err.key_taken']);
  for (const lg of LANGS) { assert.ok(T.ERR[lg].key_bad && T.ERR[lg].key_limit && T.ERR[lg].key_taken, lg); }
  const g = mk({ guest: true }); assert.equal((await g.s.keySet(key)).error, 'login');
  const off = mk({ handlers: { szf_ping: () => { throw sqlMissing(); } } }); assert.equal((await off.s.keySet(key)).error, 'off');
});

test('지정 악수: offer(to) 는 p_to 를 싣고, 없으면 열린 코드, 모양이 틀린 대상은 서버에 묻지 않는다', async () => {
  const x = mk({ handlers: { szf_hs_offer: (a) => ({ code: a.p_to ? 'TARGET22' : 'OPENCODE', expires_at: 'x' }) } });
  assert.equal((await x.s.links.offer()).code, 'OPENCODE');
  assert.deepEqual(x.calls.find((c) => c.name === 'szf_hs_offer').args, {});
  const t = await x.s.links.offer(U2.toUpperCase());
  assert.equal(t.code, 'TARGET22'); assert.deepEqual(x.calls.filter((c) => c.name === 'szf_hs_offer')[1].args, { p_to: U2 }, '소문자로 맞춘다');
  assert.equal((await x.s.links.offer(null)).code, 'OPENCODE');
  for (const bad of ['x', '', 5, {}]) assert.equal((await x.s.links.offer(bad)).error, 'bad_arg', String(bad));
  assert.equal(x.count('szf_hs_offer'), 3);
  x.handlers.szf_hs_offer = () => { throw new Error('szf:blocked'); };
  assert.equal((await x.s.links.offer(U2)).error, 'blocked');
});

test('이름·링크 목록이 pk · pks 를 그대로 싣는다(키가 없으면 pk null · pks [], 옛 판의 pk 하나는 pks 로)', async () => {
  const K = 'K'.repeat(87); const K2 = 'L'.repeat(87);
  const x = mk({ handlers: {
    szf_names: () => [{ uid: U2, nickname: 'B', bloc: 'league', pilot: 1, stars: 2, pk: K, pks: [K, K2] }, { uid: UID, nickname: 'A', bloc: null, pilot: 0, stars: 0 }],
    szf_links: () => [{ uid: U2, nickname: 'B', bloc: 'league', pilot: 1, stars: 2, sec: 1, relays: [], pk: K, pks: [K, K2] }, { uid: '33333333-3333-4333-8333-333333333333', nickname: 'C', bloc: null, pilot: 0, stars: 0, sec: 1, relays: [], pk: null, pks: [] },
      { uid: '44444444-4444-4444-8444-444444444444', nickname: 'D', bloc: null, pilot: 0, stars: 0, sec: 1, relays: [], pk: K2 }]
  } });
  const n = await x.s.names([U2, UID]);
  assert.equal(n[U2].pk, K); assert.deepEqual(n[U2].pks, [K, K2]); assert.equal(n[UID].pk, null); assert.deepEqual(n[UID].pks, []);
  const l = await x.s.links.list();
  assert.equal(l[0].pk, K); assert.deepEqual(l[0].pks, [K, K2]); assert.equal(l[1].pk, null); assert.deepEqual(l[1].pks, []);
  assert.deepEqual(l[2].pks, [K2], '키 배열이 없는 답은 pk 하나로 만든다');
});

test('names(fresh): 캐시를 건너뛰고 서버에 다시 묻는다 · 나간 묻기는 기다린 뒤 새로 묻는다', async () => {
  let pks = ['K'.repeat(87)]; let n = 0;
  const x = mk({ handlers: { szf_names: (a) => { n++; return a.uids.map((u) => ({ uid: u, nickname: 'B', bloc: null, pilot: 0, stars: 0, pk: pks[0], pks: pks.slice() })); } } });
  assert.equal((await x.s.names([U2]))[U2].pk, 'K'.repeat(87));
  pks = ['L'.repeat(87), 'K'.repeat(87)];
  assert.equal((await x.s.names([U2]))[U2].pk, 'K'.repeat(87), '캐시: 새 키가 안 보인다');
  assert.equal(n, 1);
  const f = (await x.s.names([U2], { fresh: true }))[U2];
  assert.deepEqual(f.pks, pks); assert.equal(n, 2);
  assert.equal((await x.s.names([U2]))[U2].pk, 'L'.repeat(87), '새로 물은 답이 캐시를 갈아 끼운다'); assert.equal(n, 2);
});

test('초대 미리 보기(peek): 모양이 틀린 코드는 묻지 않고, 모든 실패는 같은 hs_bad, 맞는 답은 누가·연합·내 것·이미 이어짐', async () => {
  const x = mk({ handlers: { szf_hs_peek: (a) => (a.code === 'GOODCODE' ? { ok: true, uid: U2.toUpperCase(), nickname: 'Ann', bloc: null, pilot: 0, mine: false, linked: true } : { ok: false, error: 'hs_bad', reason: 'bad' }) } });
  for (const bad of ['', 'short', 'TOOLONGCODE1', null, 5]) assert.equal((await x.s.links.peek(bad)).error, 'hs_bad', String(bad));
  assert.equal(x.count('szf_hs_peek'), 0, '모양이 틀린 코드는 서버에 묻지 않는다(틀린 코드 20번 한도를 아낀다)');
  const w = await x.s.links.peek('wrong-cod'); assert.equal(w.error, 'hs_bad');
  const w2 = await x.s.links.peek('ABCD2345');
  assert.deepEqual([w2.ok, w2.error, w2.msg], [false, 'hs_bad', 'sx.err.hs_bad'], '이유(만료·사용됨·지정·정지·차단)를 가르는 글자가 없다');
  assert.deepEqual(x.calls.find((c) => c.name === 'szf_hs_peek').args, { code: 'WRONGCOD' }, '공백·하이픈·소문자는 정리해서 보낸다');
  const g = await x.s.links.peek('good-code');
  assert.deepEqual(g, { ok: true, uid: U2, nickname: 'Ann', bloc: null, pilot: 0, mine: false, linked: true });
  // 서버 오류는 코드로(blocked = 내가 차단한 사람), 손님은 서버를 부르지 않는다
  x.handlers.szf_hs_peek = () => { throw new Error('szf:blocked'); };
  assert.equal((await x.s.links.peek('ABCD2345')).error, 'blocked');
  x.handlers.szf_hs_peek = () => { throw new Error('szf:rate'); };
  assert.equal((await x.s.links.peek('ABCD2345')).error, 'rate');
  const gu = mk({ guest: true }); assert.equal((await gu.s.links.peek('ABCD2345')).error, 'login'); assert.equal(gu.count('szf_hs_peek'), 0);
});

test('peek 이 서버에 없어도(SQL 일부만) 빛길 전체가 꺼지지는 않는다', async () => {
  const x = mk({});                                                     // szf_hs_peek 핸들러 없음 = PGRST202
  const r = await x.s.links.peek('ABCD2345');
  assert.equal(r.ok, false); assert.equal(r.error, 'off');
  assert.equal(x.s.on, true, '이름 하나가 없다고 전체를 끄지 않는다');
});

test('감사: 우편함이 쌓인 수·오늘 받을 수 있는 수를 준다 → 칩 수 = min, 0 이면 쌓인 수를 흐리게', async () => {
  const box = { arrived: [], transit: [], thanks: 7, thanks_left: 3 };
  const x = mk({ handlers: { szf_mail_box: () => box } });
  assert.deepEqual(x.s.mail.thanksInfo(), { waiting: 0, left: 0, n: 0 }, '아직 모른다');
  const b = await x.s.mail.box();
  assert.equal(b.thanks, 7); assert.equal(b.thanks_left, 3);
  assert.deepEqual(x.s.mail.thanksInfo(), { waiting: 7, left: 3, n: 3 });
  box.thanks = 2; box.thanks_left = 10; await x.s.mail.box({ fresh: true });
  assert.equal(x.s.mail.thanksInfo().n, 2);
  box.thanks = 4; box.thanks_left = 0; await x.s.mail.box({ fresh: true });
  assert.deepEqual(x.s.mail.thanksInfo(), { waiting: 4, left: 0, n: 4 });
  box.thanks = 0; await x.s.mail.box({ fresh: true });
  assert.equal(x.s.mail.thanksInfo().n, 0);
  // 서버가 감사 칸을 안 주면(빈 답) 감사를 모르는 채로 둔다
  const y = mk({ handlers: { szf_mail_box: () => ({ arrived: [], transit: [] }) } });
  assert.deepEqual(await y.s.mail.box(), { arrived: [], transit: [] });
});

test('감사 받기: 여러 번 눌러도 서버 호출 하나 · 보상은 한 번 · 칩 수가 줄고 우편함 캐시를 비운다 · 답을 잃으면 그 보상은 잃는다', async () => {
  let waiting = 5; let left = 10; let claims = 0;
  const x = mk({ handlers: {
    szf_mail_box: () => ({ arrived: [], transit: [], thanks: waiting, thanks_left: left }),
    szf_thanks_claim: async () => { claims++; await new Promise((r) => setTimeout(r, 5)); const n = Math.min(waiting, left); waiting -= n; left -= n; return { thanks: n, reward: { prp: 0, aly: 0, dat: n } }; }
  } });
  await x.s.mail.box();
  const rs = await Promise.all([x.s.traces.thanks(), x.s.traces.thanks(), x.s.traces.thanks()]);
  assert.equal(claims, 1, '서버 호출은 한 번');
  assert.deepEqual(rs.map((r) => r.thanks), [5, 5, 5], '같은 약속을 받는다');
  assert.deepEqual(x.grants, [{ prp: 0, aly: 0, dat: 5 }], '보상은 한 번만 넣는다');
  assert.equal(x.s.mail.thanksInfo().n, 0);
  assert.equal((await x.s.mail.box()).thanks, 0, '캐시를 비웠으니 서버의 새 값을 읽는다');
  // 일부만 받을 수 있는 날: 12 쌓이고 오늘 10 → 받은 뒤 2 가 남고 오늘 몫 0 = 흐린 칩
  waiting = 12; left = 10; await x.s.mail.box({ fresh: true });
  assert.equal(x.s.mail.thanksInfo().n, 10);
  const r = await x.s.traces.thanks(); assert.equal(r.thanks, 10);
  assert.deepEqual(x.s.mail.thanksInfo(), { waiting: 2, left: 0, n: 2 });
  // 받을 게 없다고 하면(0) 칩을 걷는다
  waiting = 0; left = 5; await x.s.mail.box({ fresh: true }); waiting = 3; left = 5;
  const y = mk({ handlers: { szf_mail_box: () => ({ arrived: [], transit: [], thanks: 3, thanks_left: 3 }), szf_thanks_claim: () => ({ thanks: 0, reward: { prp: 0, aly: 0, dat: 0 } }) } });
  await y.s.mail.box(); assert.equal(y.s.mail.thanksInfo().n, 3);
  assert.equal((await y.s.traces.thanks()).thanks, 0); assert.equal(y.s.mail.thanksInfo().n, 0);
  // 답을 잃으면: 서버는 처리했는데 통신이 끊김 → 실패로 돌려주고 보상은 없다(두 번 주지 않는다). 칩은 다음 확인 때 사라진다
  let st = { w: 4 };
  const z = mk({ handlers: { szf_mail_box: () => ({ arrived: [], transit: [], thanks: st.w, thanks_left: 10 }), szf_thanks_claim: () => { st.w = 0; throw new TypeError('fetch failed'); } } });
  await z.s.mail.box(); const lost = await z.s.traces.thanks();
  assert.deepEqual([lost.ok, lost.error], [false, 'net']); assert.deepEqual(z.grants, []);
  assert.equal(z.s.mail.thanksInfo().n, 4, '아직 칩이 보인다');
  assert.equal((await z.s.mail.box({ fresh: true })).thanks, 0);
  assert.equal(z.s.mail.thanksInfo().n, 0, '다음 우편함 확인에 칩이 사라진다');
});

test('우편함 확인 멈춤(pause): 비행 중에는 묻지 않고 돌아오면 한 번 바로 묻는다 · 타이머도 걸지 않는다', async () => {
  const x = mk({ handlers: { szf_mail_box: () => ({ arrived: [], transit: [], thanks: 0, thanks_left: 10 }) } });
  x.s.mail.watch(true); await x.s.ready(); await new Promise((r) => setTimeout(r, 5));
  const n0 = x.count('szf_mail_box'); assert.ok(n0 >= 1);
  assert.equal(x.timers.filter((t) => t.live).length >= 1, true, '보이는 동안은 60초 타이머가 걸려 있다');
  assert.equal(x.s.mail.pause(true), true);
  assert.equal(x.timers.filter((t) => t.live).length, 0, '멈추면 타이머가 없다');
  x.clock.t += 5 * MIN;
  assert.equal(await x.s.mail.tick({ force: true }), false); assert.equal(await x.s.mail.tick(), false);
  x.setVisible(true); await new Promise((r) => setTimeout(r, 5));
  assert.equal(x.count('szf_mail_box'), n0, '멈춘 동안은 보이게 돌아와도 묻지 않는다');
  assert.equal(x.timers.filter((t) => t.live).length, 0);
  x.s.mail.pause(false); await new Promise((r) => setTimeout(r, 5));
  assert.equal(x.count('szf_mail_box'), n0 + 1, '끝나면 한 번 바로 묻는다');
  assert.equal(x.timers.filter((t) => t.live).length, 1, '그리고 다시 60초 타이머');
  assert.equal(x.s.mail.pause(false), false);
});

test('서약: 서버의 지금 연합·예약·변경 여부를 돌려주고, 잠기면 풀리는 주를 알려 준다(정상 반환·예외 둘 다)', async () => {
  const x = mk({ handlers: { szf_pledge: (a) => ({ ok: true, uid: UID, bloc: 'commons', next: a.bloc, eff_week: 30, changed: true, bloc_changed_season: 7 }) } });
  let r = await x.s.pledge('league');
  assert.deepEqual([r.ok, r.bloc, r.next, r.eff, r.changed, r.locked], [true, 'commons', 'league', 30, true, false]);
  assert.deepEqual([x.s.me.bloc, x.s.me.next, x.s.me.eff, x.s.me.bloc_changed_season], ['commons', 'league', 30, 7], 'me 가 서버 값을 싣는다');
  x.handlers.szf_pledge = () => ({ ok: true, uid: UID, bloc: 'league', next: null, eff_week: null, changed: true, bloc_changed_season: 7 });
  r = await x.s.pledge('league'); assert.deepEqual([r.bloc, r.next, r.eff], ['league', null, null]); assert.equal(x.s.me.next, null);
  x.handlers.szf_pledge = () => ({ ok: false, error: 'bloc_locked', locked: true, unlock_week: 32 });
  r = await x.s.pledge('choir');
  assert.deepEqual([r.ok, r.error, r.locked, r.unlock, r.msg], [false, 'bloc_locked', true, 32, 'sx.err.bloc_locked']);
  x.handlers.szf_pledge = () => { throw new Error('szf:bloc_locked'); };
  r = await x.s.pledge('choir'); assert.deepEqual([r.ok, r.error, r.locked], [false, 'bloc_locked', true]);
  assert.equal((await x.s.pledge('nope')).error, 'bad_arg');
});

test('서버가 기준: 로그인한 사람의 연합이 기기 값과 다르면 social:bloc 와 adoptBloc 로 알린다', async () => {
  const adopted = [];
  const x = mk({ localBloc: 'choir', handlers: { szf_me_sync: () => ({ uid: UID, bloc: 'league', next: null, eff_week: null, bloc_changed_season: 3, pilot: 0, sec: 1, stars: 0, relays: [] }) } });
  // mk 는 adoptBloc 을 넘기지 않으므로 직접 만든다
  const emitted = [];
  const s = SZF._socialCreate({ transport: async (n, a) => ({ szf_ping: () => ({ v: 1, uid: UID, day: 20000, season: 1 }),
      szf_me_sync: () => ({ uid: UID, bloc: 'league', next: null, eff_week: null, bloc_changed_season: 3 }) })[n](a),
    clock: () => 1_800_000_000_000, store: memStore(), session: memStore(), hint: () => true, snapshot: () => ({ pilot: 0, sec: 1, stars: 0, relays: [] }),
    localBloc: () => 'choir', adoptBloc: (b) => adopted.push(b), lang: () => 'en', emit: (ev, a) => emitted.push([ev, a]),
    timer: { set: () => 0, clear: () => {} }, visible: { get: () => true, on: () => {} } });
  await s.sync();
  assert.deepEqual(adopted, ['league']);
  assert.deepEqual(emitted.filter((e) => e[0] === 'social:bloc').map((e) => e[1]), [{ bloc: 'league', next: null, eff: null, local: 'choir' }]);
  assert.equal(s.me.bloc, 'league', '서버 값이 이긴다');
  await s.sync({ force: true });
  assert.equal(adopted.length, 1, '같은 값은 다시 알리지 않는다');
  void x;
});

test('기기 연합 읽기: SZF.econ.bloc() → 저장 맨 위 칸 bloc.id → 옛 set.bloc 순서', () => {
  const make = () => SZF._socialCreate({ transport: async () => ({}), clock: () => 1, store: memStore(), session: memStore(), hint: () => false, lang: () => 'en' });
  const save = SZF.save.get(); const had = save.bloc; const hadSet = save.set && save.set.bloc; const hadFn = SZF.econ.bloc;
  try {
    SZF.econ.bloc = () => 'league'; save.bloc = { id: 'choir' };
    assert.equal(make().me.bloc, 'league', 'econ.bloc 가 먼저');
    SZF.econ.bloc = () => null;
    assert.equal(make().me.bloc, null, 'econ.bloc 가 null 이면 소속 없음');
    delete SZF.econ.bloc;
    save.bloc = { id: 'choir' }; assert.equal(make().me.bloc, 'choir', '저장 맨 위 칸');
    save.bloc = { id: 'bogus' }; assert.equal(make().me.bloc, null, '모르는 값은 무시');
    delete save.bloc; save.set = save.set || {}; save.set.bloc = 'assembly'; assert.equal(make().me.bloc, 'assembly', '옛 set.bloc');
  } finally {
    if (hadFn) SZF.econ.bloc = hadFn; else delete SZF.econ.bloc;
    if (had === undefined) delete save.bloc; else save.bloc = had;
    if (hadSet === undefined) { if (save.set) delete save.set.bloc; } else save.set.bloc = hadSet;
  }
});

/* ═════════ 2차 검토(2026-12-11) 회귀 ═════════ */
test('처음 확인이 연결 문제로 실패해도, 2분 뒤 다음 호출이 다시 묻고 켜진다(세션 내내 꺼져 있지 않는다)', async () => {
  const x = mk({});
  x.state.fail = new Error('Failed to fetch');
  assert.equal(await x.s.ready(), false); assert.equal(x.s.offWhy, 'net'); assert.equal(x.s._needsRetry(), true);
  x.state.fail = null;
  assert.equal(await x.s.ready(), false, '2분 안에는 다시 묻지 않는다(음수 캐시)');
  assert.equal(x.count('szf_ping'), 1);
  x.clock.t += 2 * MIN + 1000;
  assert.equal(await x.s.ready(), true); assert.equal(x.s.on, true); assert.equal(x.count('szf_ping'), 2);
  // SQL 이 없는 경우는 다시 묻지 않는다
  const y = mk({ handlers: { szf_ping: () => { throw sqlMissing(); } } });
  await y.s.ready(); y.clock.t += 10 * MIN; await y.s.ready(); assert.equal(y.count('szf_ping'), 1); assert.equal(y.s._needsRetry(), false);
});

test('서버가 기준: 한 번 받아들인 뒤에도 기기 값이 다시 어긋나면 다시 서버 값으로 되돌린다', async () => {
  let local = 'commons'; const ev = [];
  const x = mk({ handlers: { szf_me_sync: () => ({ uid: UID, bloc: 'league', next: null, eff_week: null }), szf_world: () => ({ day: 20000, season: 714, days_left: 5, my: { bloc: 'league', pts_today: 0 }, secs: [] }) } });
  const s2 = SZF._socialCreate({ transport: async (n, a) => x.handlers[n](a), clock: () => x.clock.t, store: memStore(), session: memStore(), hint: () => true, timer: { set: () => 0, clear: () => {} },
    localBloc: () => local, adoptBloc: (b) => { local = b; ev.push('adopt:' + b); }, snapshot: () => ({ pilot: 0, sec: 1, stars: 0, relays: [] }), emit: (e) => ev.push(e) });
  await s2.sync({ force: true });
  assert.equal(local, 'league');
  local = 'assembly';                                              // 연결 문제 중 기기에서만 바뀐 것
  x.clock.t += 11000;
  await s2.world.get({ fresh: true });
  assert.equal(local, 'league', '어긋남이 되돌려졌다');
  assert.ok(ev.filter((e) => e === 'social:bloc').length >= 2);
});

test('사회 화면을 열기 전에는 아무것도 하지 않는다: 만들기만 해서는 타이머도 통신도 없다', async () => {
  const x = mk({});
  assert.equal(x.calls.length, 0); assert.equal(x.timers.length, 0);
  const src = read('scripts/frontier/src/70-social.js');
  assert.ok(!/setTimeout\(\(\) => \{ SZF\.social\.ready\(\)/.test(src), '15초 뒤 자동 접속 확인이 없다');
});

test('동시에 겹친 sync 는 한 번만 나간다(시도 시각을 await 앞에서 잡는다)', async () => {
  const x = mk({});
  await Promise.all([x.s.sync(), x.s.sync(), x.s.sync()]);
  assert.equal(x.count('szf_me_sync'), 1);
});
