/* 성채전 계약 시험 — 진짜 클라이언트(70-social · 73-siegenet · 34-siegeops) 와 진짜 서버 SQL(PGlite) 을 맞붙인다.
   실행: node --test scripts/frontier/siegenet-sql.test.mjs   (PGlite 없으면 건너뜀)
   한 주말을 통째로: 계정 셋(두 연합) + 손님 하나 + 길이 끊겨 있던 계정 하나 → 평시 선포·보강·방어진 → 토·일 비축·함대전·비행 →
   일요일 숨김 → 판정 → 월요일 포드·성채 몫. 서버 시계(szf_clock)와 기기 시계를 같은 순간으로 움직인다.
   각 단계에서 '클라이언트 화면 모델 = 같은 사람이 서버에 직접 물은 전황' 을 대조한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const PG = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
let PGlite;
try { ({ PGlite } = await import(pathToFileURL(path.join(PG, 'dist/index.js')).href)); }
catch (e) { console.log('SKIP: PGlite 없음(' + PG + ') — ' + e.message); process.exit(0); }

const SOCIAL = fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-12-10-frontier-social.sql'), 'utf8').replace(/\r\n/g, '\n');
const SIEGE = fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-12-11-frontier-siege.sql'), 'utf8').replace(/\r\n/g, '\n');
const SRC = (f) => path.join(HERE, 'src', f);

/* ---------- 서버 ---------- */
async function mkdb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      nickname text not null, email text, avatar_url text, bio text,
      profile_complete boolean not null default false,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      role text not null default 'user', manual_status text default 'online', last_seen_at timestamptz, banned_at timestamptz);
    revoke all on table public.profiles from public, anon, authenticated;
    grant select (id, nickname, avatar_url, bio, profile_complete, created_at) on public.profiles to anon, authenticated;`);
  await db.exec(SOCIAL);
  await db.exec(SIEGE);
  await db.exec('update public.szf_siege_snap set ttl_ms = 0');
  return db;
}
const q = async (db, text, args = []) => (await db.query(text, args)).rows;
const ts = (w, d, h = 0, m = 0, s = 0) => new Date(((20458 + 7 * w) * 86400 + d * 86400 + h * 3600 + m * 60 + s - 32400) * 1000).toISOString();
const kdayOf = (w, d) => 20458 + 7 * w + d;
let nickN = 0;
async function user(db, bloc, name) {
  const id = (await db.query('select gen_random_uuid() as id')).rows[0].id;
  await db.query('insert into auth.users(id) values ($1)', [id]);
  await db.query(`insert into public.profiles(id, nickname, profile_complete, created_at) values ($1, $2, true, now() - interval '90 days')`, [id, name || ('Sg' + (++nickN))]);
  await db.query('insert into public.szf_pilots(uid, bloc, sec) values ($1, $2, 3)', [id, bloc]);
  return id;
}

/* ---------- 클라이언트 ---------- */
function bootClient() {
  delete globalThis.SZF; delete globalThis.SZFS; delete globalThis.SZFR;
  for (const f of ['10-core.js', '20-data.js', '30-rules.js', '32-siege.js', '34-siegeops.js', '70-social.js', '73-siegenet.js']) vm.runInThisContext(fs.readFileSync(SRC(f), 'utf8'), { filename: f });
  return globalThis.SZF;
}
function memStore() { const m = new Map(); return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } }; }

test('계약: 한 주말을 진짜 클라이언트와 진짜 SQL 로 — 화면 = 서버 전황, 포드 한 번, lo 주는 아무것도 안 올린다', { timeout: 600000 }, async () => {
  const t0 = Date.now();
  const db = await mkdb();
  const W = 4002;                                       // 시즌 첫 주(4000) 아님
  const world = { T: Date.parse(ts(W, 0, 9)) };
  async function setTime(w, d, h = 0, m = 0, s = 0) { world.T = Date.parse(ts(w, d, h, m, s)); await db.query('update public.szf_clock set t = $1::timestamptz, hk_rate = 0 where id = 1', [ts(w, d, h, m, s)]); }
  async function advance(ms) { world.T += ms; await db.query('update public.szf_clock set t = $1::timestamptz, hk_rate = 0 where id = 1', [new Date(world.T).toISOString()]); }

  // PGlite 는 연결 하나 — role·sub 설정과 호출이 섞이지 않게 줄 세운다
  let lane = Promise.resolve();
  const serial = (fn) => { const p = lane.then(fn, fn); lane = p.then(() => {}, () => {}); return p; };
  function rpcAs(uid, name, args = {}) {
    return serial(async () => {
      const keys = Object.keys(args);
      const ph = keys.map((k, i) => `${k} => $${i + 1}`).join(', ');
      await db.exec(`select set_config('request.jwt.claim.sub', '${uid || ''}', false); set role ${uid ? 'authenticated' : 'anon'}`);
      try { return (await db.query(`select public.${name}(${ph}) as r`, keys.map((k) => args[k]))).rows[0].r; }
      finally { await db.exec('reset role'); }
    });
  }

  // 계정 · 연합 · 성채 몫(서버 쪽 시작 상태)
  const U = {};
  U.A = await user(db, 'commons', 'Aria'); U.B = await user(db, 'commons', 'Bo'); U.C = await user(db, 'league', 'Cyd'); U.L = await user(db, 'league', 'Lee');
  await setTime(W, 0, 9);
  await db.exec(`insert into public.szf_siege_state (week, judged_at, g, w) values (${W - 1}, '2000-01-01', 12, 0)`);
  await db.exec(`update public.szf_keep set owner = 'commons', since_week = ${W - 2}, keeper_uid = '${U.A}' where sec = 2;
                 update public.szf_keep set owner = 'league', since_week = ${W - 3}, keeper_uid = '${U.C}' where sec = 3`);
  for (const [u, b] of [[U.A, 'commons'], [U.B, 'commons'], [U.C, 'league'], [U.L, 'league']]) await db.query(`insert into public.szf_siege_me (uid, week, kday, bloc, pts) values ($1, $2, $3, $4, 5)`, [u, W - 1, kdayOf(W - 1, 5), b]);

  const A_ = { A: { uid: U.A, bloc: 'commons' }, B: { uid: U.B, bloc: 'commons' }, C: { uid: U.C, bloc: 'league' }, G: { uid: null, bloc: 'commons' }, L: { uid: U.L, bloc: 'league' } };
  Object.values(A_).forEach((a) => { a.save = memStore(); a.net = memStore(); a.first = true; a.down = false; a.calls = []; });
  const nick = { [U.A]: 'Aria', [U.B]: 'Bo', [U.C]: 'Cyd', [U.L]: 'Lee' };

  /** 이 사람의 기기를 새로 연다(= 페이지 새로 고침). 저장소는 사람마다 그대로 이어진다 */
  function open(name) {
    const a = A_[name], Z = bootClient();
    Z._setNow(() => world.T); Z._setStore(a.save);
    if (a.first) { Z.save.reset(); a.first = false; Z.econ.setBloc(a.bloc); Z.save.commit((x) => { x.res.prp += 2000; x.res.aly += 2000; x.res.dat += 2000; }); }
    const transport = async (fn, args) => { a.calls.push(fn); if (a.down) throw new Error('Failed to fetch'); return rpcAs(a.uid, fn, args || {}); };
    const session = memStore();
    const social = Z._socialCreate({
      transport, clock: () => world.T, store: a.net, session, hint: () => !!a.uid, snapshot: () => ({ pilot: 0, sec: 1, stars: 0, relays: [] }),
      localBloc: () => Z.econ.bloc(), grant: (r) => Z.econ.grant(r), lang: () => 'ko', emit: () => {}, timer: { set: () => 0, clear: () => {} }, visible: { get: () => true, on: () => {} }
    });
    const net = Z._siegeNetCreate({ social, clock: () => world.T, store: a.net, session, timer: { set: () => 0, clear: () => {} }, visible: { get: () => true, on: () => {} }, localBloc: () => Z.econ.bloc(), siege: () => Z.siege, emit: () => {} });
    Z.siegeNet = net;
    return { Z, net, social, a, name, vmx: () => Z.siege.viewModel(), sg: () => Z.save.get().sg };
  }
  const flyResult = (Z, f, won = true) => {
    const c = Z.econ.contractFor(f.spec, { cv: 2, dest: f.dest, meta: f.meta });
    return Z.econ.sign({ t: 'szf:result', v: 1, run: c.run, id: c.id, seed: c.seed, won, reason: won ? 'win' : 'cap', relMs: 30000, goalMs: 30000, prog: won ? 1 : 0.4, hearts: 3, zone: 0,
      stats: { links: 3, graze: 40, comboMax: 20, fever: 1, hits: 0, tankers: 0, fuelEnd: 0.5, boss: 0 } });
  };
  const round = (m) => Math.round(m / 1000);
  const SZFS = () => globalThis.SZFS;

  /** 화면 모델 = 서버 전황(같은 사람이 같은 순간에 직접 물은 것) */
  async function agree(name, tag) {
    const w = open(name); await advance(25000);
    const r = await w.net.refresh({}); assert.equal(r.ok, true, tag + ' refresh ' + JSON.stringify(r).slice(0, 200));
    const sv = await rpcAs(w.a.uid, 'szf_siege_view');
    const m = w.vmx();
    assert.equal(m.world, 'shared', tag); assert.equal(m.mode, 'sv', tag); assert.equal(m.net.shared, true, tag);
    assert.equal(m.phase === 'clock' ? 'clock' : m.cal, sv.phase, tag + ' phase');
    assert.equal(m.hideNumbers, sv.hidden, tag + ' hidden');
    for (const k of m.keeps) {
      const s = sv.keeps.find((x) => x.sec === k.sec), t = tag + ' k' + k.sec;
      assert.equal(k.owner || '', s.owner || '', t + ' owner');
      assert.equal(k.fort, s.fort | 0, t + ' fort'); assert.equal(k.garrison, round(s.garrison), t + ' garrison');
      assert.equal(k.fresh, s.fresh !== false, t + ' fresh'); assert.equal(!!k.pending, !!s.pending, t + ' pending');
      assert.equal(k.keeperName, s.keeper ? s.keeper.nickname : '', t + ' keeper nick');
      const mine = !!(sv.my.keeper_of || []).includes(k.sec);
      assert.equal(k.keeperMe, mine, t + ' keeper is me'); assert.equal(k.keeper, mine ? 'me' : (s.keeper ? s.keeper.nickname : ''), t + ' keeper');
      if (s.keeper) assert.ok(Object.values(nick).includes(s.keeper.nickname), t + ' nickname only');
    }
    assert.ok(!JSON.stringify(sv).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/), tag + ': the view never carries an account id');
    if (w.a.uid) {
      assert.equal(m.points.server.week, sv.my.pts_week, tag + ' own week pts'); assert.equal(m.points.server.today, sv.my.pts_today, tag + ' own day pts');
      const want = sv.phase === 'peace' ? (sv.my.target || 0) : ((sv.targets || {})[w.a.bloc] || 0);
      assert.equal(m.target, want, tag + ' target');
      assert.deepEqual(m.keeperOf, sv.my.keeper_of || [], tag + ' keeper_of');
    } else {
      const owners = {}; sv.keeps.forEach((k) => { owners[k.sec] = k.owner || null; });
      const bi = SZFS().K.BLOCS.indexOf(w.a.bloc);
      const want = sv.phase === 'peace' ? SZFS().autoTarget(sv.week, bi, owners) : ((sv.targets || {})[w.a.bloc] || 0);
      assert.equal(m.target, want || 0, tag + ' guest target');
    }
    if (!sv.hidden && sv.phase !== 'peace') {
      const kt = m.keeps.find((k) => k.sec === m.target), s = sv.keeps.find((x) => x.sec === m.target);
      if (kt && s && s.atk && typeof s.atk[w.a.bloc] === 'number') assert.equal(kt.ours, round(s.atk[w.a.bloc]), tag + ' ours bar');
    }
    return { w, sv, m };
  }

  /* ───── 월요일 평시: 목표 · 수비대의 기기 식 = 서버 ───── */
  const mon = {};
  for (const n of ['A', 'B', 'C', 'G']) mon[n] = await agree(n, 'mon ' + n);
  {
    const B = mon.B, owners = { 2: 'commons', 3: 'league', 4: null, 5: null }, gar = {};
    B.sv.keeps.forEach((k) => { gar[k.sec] = k.garrison; });
    const G = B.sv.g, S = SZFS();
    // 수비대: 서버의 숫자 = 기기 식(SZFS.garrisonMilli)
    const heldN = (b) => B.sv.keeps.filter((x) => x.owner === b).length;
    B.sv.keeps.forEach((k) => assert.equal(k.garrison, S.garrisonMilli({ G, owner: k.owner || null, heldByOwner: k.owner ? heldN(k.owner) : 0, fort: k.fort | 0 }), 'garrison k' + k.sec));
    assert.equal(B.sv.my.target, S.pickTarget({ 2: 0, 3: 0, 4: 0, 5: 0 }, { week: W, blocIndex: S.K.BLOCS.indexOf('commons'), owners, garrison: gar }), 'pick without votes = server');
    assert.equal(mon.G.m.target, B.sv.my.target, 'a guest sees the same peace-day target as an account of the same bloc');
    assert.equal(mon.A.m.net.guest.active, false); assert.equal(mon.G.m.net.guest.active, true);
    assert.equal(mon.G.m.vote.can, false); assert.equal(mon.G.m.fort.canFort, false);
  }
  // 첫 서버 주는 한 번만 안내한다
  assert.equal(mon.A.m.net.opened, true);

  /* ───── 월요일: 선포 · 보강 · 방어진(서버를 거친다) ───── */
  {
    const A = open('A'); await advance(25000); await A.net.refresh({});
    A.Z.save.commit((x) => { x.res.aly = 600; });
    const vr = await A.Z.siege.vote(4); assert.equal(vr.ok, true, JSON.stringify(vr));
    assert.equal((await q(db, 'select sec from public.szf_siege_vote where week = $1 and uid = $2', [W, U.A]))[0].sec, 4);
    const fr = await A.Z.siege.fort(2, 3); assert.equal(fr.ok, true, JSON.stringify(fr)); assert.equal(fr.added, 3);
    assert.equal(A.Z.save.get().res.aly, 600 - 180, 'alloy is charged for what the server took');
    assert.equal(Number((await q(db, 'select fort from public.szf_siege_fort where week = $1 and sec = 2', [W]))[0].fort), 3);
    const pr = await A.Z.siege.setPreset(2, 2); assert.equal(pr.ok, true, JSON.stringify(pr));
    assert.equal((await q(db, 'select preset from public.szf_keep where sec = 2'))[0].preset, 2);
    // 성채지기가 아닌 사람은 방어진을 못 고르고, 남의 성채는 보강할 수 없다
    const B = open('B'); await advance(25000); await B.net.refresh({});
    assert.equal((await B.Z.siege.setPreset(2, 1)).reason, 'not_keeper');
    assert.equal(B.vmx().keeps.find((k) => k.sec === 2).canPreset, false); assert.equal(A.vmx().keeps.find((k) => k.sec === 2).canPreset, true);
    const bf = await B.Z.siege.fort(2, 2); assert.equal(bf.ok, true, JSON.stringify(bf));
    assert.equal((await B.Z.siege.vote(2)).reason, 'own_keep');
    // 표가 반영된 임시 목표가 서버 계산과 같다
    const sv = await rpcAs(U.A, 'szf_siege_view'); await advance(25000); await A.net.refresh({});
    assert.equal(A.Z.siege.target(), sv.my.target);
  }
  for (const n of ['A', 'B', 'C', 'G']) await agree(n, 'mon2 ' + n);

  /* ───── 토요일: 길이 끊긴 사람(L)은 기기 방식으로 잠긴다 ───── */
  await setTime(W, 5, 12);
  A_.L.down = true;
  const L1 = open('L');
  L1.Z.siege.tick();
  const lt = L1.Z.siege.target(); assert.ok(lt, 'device target while offline');
  const ls = L1.Z.siege.stock('prp', 400); assert.equal(ls.ok, true, JSON.stringify(ls));
  assert.equal(L1.sg().pt[W].m, 'lo'); assert.equal(L1.net.outbox().n, 0);

  /* ───── 토요일: 목표가 얼어 있고, 모두가 같은 화면 ───── */
  const sat0 = {};
  for (const n of ['A', 'B', 'C', 'G']) sat0[n] = await agree(n, 'sat ' + n);
  const tgt = { A: sat0.A.m.target, B: sat0.B.m.target, C: sat0.C.m.target, G: sat0.G.m.target };
  assert.equal(tgt.A, tgt.B); assert.equal(tgt.A, tgt.G); assert.ok(tgt.A >= 2 && tgt.C >= 2);
  assert.equal(sat0.A.sv.my.target_frozen, true);

  async function playDay(name, side, sec, o = {}) {
    const w = open(name); await w.net.refresh({});
    const log = [];
    for (let i = 0; i < (o.fleets === undefined ? 2 : o.fleets); i++) { const f = w.Z.siege.fleetStart(side, sec); assert.equal(f.ok, true, name + ' fleetStart ' + JSON.stringify(f)); log.push(w.Z.siege.fleetResult(side, sec, true, false)); }
    for (let i = 0; i < (o.flights === undefined ? 2 : o.flights); i++) { const f = w.Z.siege.flightStart(side, sec); assert.equal(f.ok, true, name + ' flightStart ' + JSON.stringify(f)); log.push(w.Z.siege.applyFlight(flyResult(w.Z, f, true))); }
    log.push(w.Z.siege.stock('prp', 400, { side, sec }));
    log.forEach((r, i) => assert.equal(r.ok, true, name + ' play ' + i + ' ' + JSON.stringify(r)));
    const fl = await w.net.flush();
    assert.equal(fl.blocked, '', name + ' flush ' + JSON.stringify(fl)); assert.equal(w.net.outbox().n, 0);
    return w;
  }
  // 공격: 같은 연합 둘이 같은 성채로 · 방어: 가진 성채를 지킨다
  await advance(60000);
  const wA = await playDay('A', 'a', tgt.A);
  const wB = await playDay('B', 'a', tgt.B, { fleets: 1, flights: 1 });
  const wC = await playDay('C', 'a', tgt.C);
  await advance(60000);
  const wB2 = await playDay('B', 'd', 2, { fleets: 1, flights: 1 });
  const wC2 = await playDay('C', 'd', 3, { fleets: 0, flights: 1 });
  for (const w of [wA, wB, wC, wB2, wC2]) void w;

  // 올린 점수 = 서버가 센 점수(기기 식과 서버 식이 같다)
  for (const n of ['A', 'B', 'C']) {
    const w = open(n); await advance(25000); await w.net.refresh({});
    const m = w.vmx();
    assert.equal(m.points.server.today, m.points.today, n + ': the device record and the server count the same points today');
    assert.equal(m.points.server.week, m.points.weekPts, n + ': ... and for the week');
  }
  // 손님: 한 칸 6점 — 가득 차면 한 줄
  {
    await advance(60000);
    const g = open('G'); await g.net.refresh({});
    const f1 = g.Z.siege.fleetStart('a', tgt.G); assert.equal(f1.ok, true);
    assert.equal(g.Z.siege.fleetResult('a', tgt.G, true, false).ok, true);
    const f2 = g.Z.siege.fleetStart('a', tgt.G); assert.equal(f2.ok, true);
    assert.equal(g.Z.siege.fleetResult('a', tgt.G, true, false).ok, true);
    await g.net.flush();
    const gm = g.vmx();
    assert.equal(gm.net.guest.full, true); assert.equal(gm.net.guest.line, '손님 몫 가득 — 로그인하면 내 점수가 따로 더해져요');
    const pot = await q(db, `select sum(pts)::int n from public.szf_siege_guest where week = $1 and bloc = 'commons' and side = 'a' and sec = $2`, [W, tgt.G]);
    assert.equal(pot[0].n, 6, 'the pot is exactly full, never over');
    assert.equal((await q(db, 'select count(*)::int n from public.szf_siege_me where uid is null')).length, 1);
  }
  // 길이 돌아온 L: 그 주는 기기 방식으로 잠겨 있다 — 서버에는 한 줄도 안 올라간다
  A_.L.down = false; await advance(60000);
  const L2 = open('L'); const lr = await L2.net.refresh({}); assert.equal(lr.ok, true);
  assert.equal(L2.Z.siege.modeOf(W), 'lo'); assert.equal(L2.vmx().mode, 'lo');
  L2.Z.siege.stock('prp', 400); await L2.net.flush();
  assert.equal((await q(db, 'select count(*)::int n from public.szf_siege_me where uid = $1 and week = $2', [U.L, W]))[0].n, 0, 'a lo week uploads nothing');
  assert.ok(!A_.L.calls.includes('szf_siege_add') && !A_.L.calls.includes('szf_siege_guest'));

  /* ───── 일요일: 오전에 A 가 한 번 더 · 정오부터 숫자 숨김 ───── */
  await setTime(W, 6, 10);
  await playDay('A', 'a', tgt.A, { fleets: 2, flights: 1 });
  await setTime(W, 6, 14);
  for (const n of ['A', 'B', 'C', 'G']) {
    const r = await agree(n, 'sun-hidden ' + n);
    assert.equal(r.m.hideNumbers, true, n);
    const sv = r.sv;
    // 서버가 가린 숫자(null)는 화면에서도 null — 기기가 만들어 내지 않는다
    for (const k of r.m.keeps) {
      const s = sv.keeps.find((x) => x.sec === k.sec);
      if (k.target || k.mine) {
        const hiddenBySrv = (k.target ? s.def == null : (Object.keys(s.atk || {}).some((b) => b !== r.w.a.bloc && s.atk[b] == null)));
        if (hiddenBySrv && !(k.mine && Object.keys(s.atk || {}).filter((b) => b !== r.w.a.bloc).length === 0)) assert.equal(k.theirs, null, n + ' k' + k.sec + ' theirs stays hidden');
      }
    }
  }

  /* ───── 판정 ───── */
  await setTime(W, 6, 22, 0, 1);
  const post = {};
  for (const n of ['A', 'B', 'C', 'G']) post[n] = await agree(n, 'judged ' + n);
  const res = await q(db, 'select sec, old_owner, new_owner, flipped, atk_bloc from public.szf_siege_result where week = $1 order by sec', [W]);
  assert.equal(res.length, 4);
  for (const n of ['A', 'B', 'C', 'G']) {
    const lastR = post[n].m.last.results;
    // 서버가 이 사람에게 보여 주는 결과(빛이 아직 안 닿은 성채는 빠진다)만큼, 그대로
    const owned = (post[n].sv.last.results || []).filter((r) => r.owner);
    assert.equal(lastR.length, owned.length, n + ' last results');
    for (const r of owned) { const x = lastR.find((y) => y.sec === r.sec); assert.ok(x, n + ' k' + r.sec); assert.equal(x.owner, r.owner, n + ' result owner k' + r.sec); assert.equal(!!x.flipped, !!r.flipped, n + ' flipped'); const d = res.find((y) => y.sec === r.sec); assert.equal(d.new_owner, r.owner, 'the view agrees with the stored result'); }
  }
  const flips = res.filter((r) => r.flipped);
  // 이어받은 성채의 성채지기: 서버가 정한 사람만 '내 것'
  const keepers = await q(db, 'select sec, keeper_uid, owner from public.szf_keep order by sec');
  for (const k of keepers) {
    if (!k.keeper_uid) continue;
    for (const n of ['A', 'B', 'C']) {
      const kv = post[n].m.keeps.find((x) => x.sec === k.sec);
      if (kv.owner !== k.owner) continue;
      assert.equal(kv.keeperMe, k.keeper_uid === A_[n].uid, n + ' keeper of k' + k.sec);
      if (k.keeper_uid !== A_[n].uid) assert.equal(kv.keeperName, nick[k.keeper_uid], n + ' sees the keeper by name');
    }
  }
  assert.ok(flips.length >= 1, 'the weekend flipped at least one keep (so the keeper path is exercised): ' + JSON.stringify(res));

  /* ───── 월요일: 포드는 한 번 · 이 기기가 판정하지 않는다 ───── */
  await setTime(W + 1, 0, 9);
  for (const n of ['A', 'B', 'C']) {
    const w = open(n); await advance(25000); await w.net.refresh({});
    const sv = await rpcAs(w.a.uid, 'szf_siege_view');
    assert.deepEqual(sv.my.claimable, [W], n + ' claimable');
    const m = w.vmx(); assert.ok(m.claims.muster && m.claims.muster.week === W, n + ' chip');
    const before = w.Z.save.get().res.prp;
    const out = w.Z.siege.tick(); assert.equal(out.pods | 0, 0, 'the device never pays an sv week');
    const r1 = await w.Z.siege.claimMuster(); assert.equal(r1.ok, true, n + JSON.stringify(r1));
    assert.ok(w.Z.save.get().res.prp > before);
    const prp1 = w.Z.save.get().res.prp;
    const r2 = await w.Z.siege.claimMuster(); assert.equal(r2.ok, false, n + ' second claim');
    assert.equal(w.Z.save.get().res.prp, prp1);
    // 새로 고쳐도 다시 받지 못한다
    const w2 = open(n); await advance(25000); await w2.net.refresh({});
    const r3 = await w2.Z.siege.claimMuster(); assert.equal(r3.ok, false);
    assert.equal(w2.Z.save.get().res.prp, prp1);
    assert.equal((await q(db, 'select count(*)::int n from public.szf_siege_claims where uid = $1 and week = $2', [w.a.uid, W]))[0].n, 1, n + ' one claim row');
  }
  {   // 손님: 서버가 정한 결과로 기기에서 센다
    const g = open('G'); await advance(25000); await g.net.refresh({});
    const sv = await rpcAs(null, 'szf_siege_view');
    const m = g.vmx(); assert.ok(m.claims.muster, 'guest chip'); assert.equal(m.claims.muster.week, W);
    const r = await g.Z.siege.claimMuster(); assert.equal(r.ok, true, JSON.stringify(r)); assert.ok(r.pods >= 1);
    assert.equal((await g.Z.siege.claimMuster()).ok, false);
    assert.equal(sv.last.week, W);
  }
  // 성채 몫(하루 한 번): 쥔 연합 사람
  for (const n of ['A', 'C']) {
    const w = open(n); await advance(25000); await w.net.refresh({});
    const sv = await rpcAs(w.a.uid, 'szf_siege_view');
    if (!sv.my.share_ready) continue;
    const r = await w.Z.siege.claimShare(); assert.equal(r.ok, true, n + JSON.stringify(r)); assert.equal(r.pods, 1);
    assert.equal((await w.Z.siege.claimShare()).ok, false);
    assert.equal((await q(db, 'select count(*)::int n from public.szf_siege_share where uid = $1', [w.a.uid]))[0].n, 1);
  }
  // 기기 방식으로 잠겨 있던 L: 서버 포드를 받지 않는다(기록이 서버에 없다)
  {
    const l = open('L'); await advance(25000); await l.net.refresh({});
    const sv = await rpcAs(U.L, 'szf_siege_view');
    assert.ok(!(sv.my.claimable || []).includes(W), 'the server has nothing to pay for a lo week');
    assert.equal(l.Z.siege.modeOf(W), 'lo');
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log('siegenet-sql contract suite: ' + secs + ' s (one PGlite boot)');
});
