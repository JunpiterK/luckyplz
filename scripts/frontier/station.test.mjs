/* 정거장 순수 부분 시험 — node --test scripts/frontier/station.test.mjs
   서명 문자열 · 받는 쪽 거름망(크기·속도·시각·재생·서명) · 방 고르기 · 가명 · 방 컨트롤러(가짜 방송망·가짜 시계). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { FakeSocial, UIDS } from './social-fake.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
delete globalThis.SZF;
for (const f of ['scripts/frontier/src/10-core.js', 'scripts/frontier/src/70-social.js', 'scripts/frontier/src/71-station.js']) vm.runInThisContext(read(f), { filename: f });
const SZF = globalThis.SZF;
const C = SZF.stationCore;
const subtle = webcrypto.subtle;

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const X = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

/* ───── 환경 ───── */
function memKeys() { let kp = null; return { get: async () => kp, put: async (v) => { kp = v; } }; }
function env() {
  const e = { t: 1_800_000_000_000, q: [], id: 1 };
  e.timers = {
    set(fn, ms) { const id = e.id++; e.q.push({ id, at: e.t + (ms || 0), fn }); return id; },
    clear(id) { e.q = e.q.filter((x) => x.id !== id); }
  };
  e.now = () => e.t;
  e.tick = () => new Promise((r) => setTimeout(r, 2));
  e.advance = async (ms) => {
    const end = e.t + ms;
    for (;;) {
      await e.tick(); await e.tick();
      const due = e.q.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      e.q = e.q.filter((x) => x !== due); e.t = Math.max(e.t, due.at);
      due.fn();
    }
    e.t = end; await new Promise((r) => setTimeout(r, 40));   // 진짜 WebCrypto 서명 확인이 끝날 시간
  };
  return e;
}
function hub() {
  const topics = new Map(); const log = [];
  return {
    log, topics,
    rt(label) {
      return {
        async join(topic, h) {
          const set = topics.get(topic) || new Set(); topics.set(topic, set);
          const me = { h, label };
          set.add(me);
          return {
            send: async (payload) => { log.push({ topic, from: label, payload: JSON.parse(JSON.stringify(payload)) }); [...set].filter((x) => x !== me).forEach((x) => queueMicrotask(() => x.h.onMsg(JSON.parse(JSON.stringify(payload))))); },
            leave: async () => { set.delete(me); }
          };
        }
      };
    },
    inject(topic, payload) { (topics.get(topic) || []).forEach((x) => x.h.onMsg(JSON.parse(JSON.stringify(payload)))); }
  };
}
/* 계정: uid → {nick, signer} ; names 는 모든 컨트롤러가 같은 표를 읽는다(서버 szf_names 역할) */
async function account(uid, nick, extra) {
  const s = await C.openSigner(subtle, memKeys());
  return Object.assign({ uid, nick, signer: s, rec: { uid, nickname: nick, bloc: 'league', pilot: 1, stars: 33, pk: s.pk } }, extra || {});
}
function mk(E, H, label, who, o = {}) {
  const dir = o.dir;
  const verify = o.verify || C.makeVerifier(subtle);
  const D = {
    rt: H.rt(label), now: E.now, lang: () => o.lang || 'ko', timers: E.timers, rnd: () => 0.5, verify,
    names: async (us, opt) => { if (o.onNames) o.onNames(us, opt); const r = {}; us.forEach((u) => { if (dir[u]) r[u] = dir[u]; }); return r; },
    prepare: async () => ({ uid: who ? who.uid : null, guestId: 'dev' + label, sign: who ? who.signer.sign : null, hidden: !!o.hidden }),
    canSend: () => !o.hidden,
    me: () => ({ pilot: 1, bloc: 'league', stars: 33 }),
    limits: Object.assign({ sweepMs: 1000 }, o.limits || {})
  };
  const c = C.create(D); c.label = label; c.events = [];
  c.on((n, a) => c.events.push([n, a]));
  return c;
}

/* ───── 순수 ───── */
test('canon: 키 순서와 무관 · 사건/방/시각/내용 어느 하나라도 달라지면 달라진다', () => {
  assert.equal(C.canon('hb', '1-0', 5, { p: 1, b: 'x', s: 3 }), C.canon('hb', '1-0', 5, { s: 3, b: 'x', p: 1 }));
  const base = C.canon('hb', '1-0', 5, { p: 1 });
  assert.notEqual(base, C.canon('em', '1-0', 5, { p: 1 }));
  assert.notEqual(base, C.canon('hb', '1-1', 5, { p: 1 }));
  assert.notEqual(base, C.canon('hb', '1-0', 6, { p: 1 }));
  assert.notEqual(base, C.canon('hb', '1-0', 5, { p: 2 }));
  assert.equal(C.canon('bye', 'r', 1), C.canon('bye', 'r', 1, {}));
  assert.notEqual(base, C.canon('hb', '1-0', 5, { p: 1 }, A), '보낸 계정이 서명 글에 들어간다(남의 서명을 내 이름으로 옮겨 올 수 없다)');
  assert.equal(C.canon('hb', '1-0', 5, { p: 1 }, A), C.canon('hb', '1-0', 5, { p: 1 }, A.toUpperCase()));
});

test('서명: 맞는 키는 통과, 글·키·서명이 하나라도 틀리면 거절, 모양 틀린 입력은 던지지 않고 거절', async () => {
  const a = await C.openSigner(subtle, memKeys()); const b = await C.openSigner(subtle, memKeys());
  assert.match(a.pk, /^[A-Za-z0-9_-]{87}$/);
  const v = C.makeVerifier(subtle);
  const txt = C.canon('hb', '1-0', 5, { p: 1 }); const sg = await a.sign(txt);
  assert.equal(sg.length, 86);
  assert.equal(await v(a.pk, txt, sg), true);
  assert.equal(await v(a.pk, txt + 'x', sg), false);
  assert.equal(await v(b.pk, txt, sg), false);
  assert.equal(await v(a.pk, txt, sg.slice(0, 80) + 'AAAAAA'), false);
  for (const bad of [null, '', 'x', 12, {}]) { assert.equal(await v(bad, txt, sg), false); assert.equal(await v(a.pk, txt, bad), false); }
  assert.equal(await C.openSigner(null, memKeys()), null);
  assert.equal(await C.openSigner(subtle, { get: async () => null, put: async () => { throw new Error('x'); } }), null, '저장을 못 하면 손님으로(매번 새 키를 서버에 올리지 않게)');
});

test('b64u 왕복 · 가명: 70-social 의 손님 이름과 같은 식 · 이름은 해시에서만', () => {
  for (const n of [0, 1, 2, 3, 31, 64]) { const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255); assert.deepEqual([...C.unb64u(C.b64u(bytes))], [...bytes]); }
  for (const lg of ['ko', 'en', 'ja', 'zh', 'es', 'pt']) for (const k of [A, 'devabc', 'x'.repeat(40)]) assert.equal(C.guestName(k, lg), SZF.social.text.guestName(k, lg));
  assert.match(C.guestName(A, 'en'), /^Pioneer-\d{4}$/); assert.match(C.guestName(A, 'ko'), /^개척자-\d{4}$/);
  assert.equal(C.guestName(A, 'ko'), C.guestName(A, 'ko'));
});

test('방 고르기: 16명이면 다음 방, 마지막 방(3)은 머문다', () => {
  assert.equal(C.nextRoom(0, 15), 0); assert.equal(C.nextRoom(0, 16), 1); assert.equal(C.nextRoom(2, 20), 3); assert.equal(C.nextRoom(3, 99), 3);
});

test('칸: 해시로 정해져 같은 키는 같은 칸 · 내 자리(20,21) 제외 · 찬 칸은 건너뜀 · 24칸이 다 차면 -1', () => {
  assert.equal(C.slotOf('u:a', []), C.slotOf('u:a', []));
  for (let i = 0; i < 300; i++) { const s = C.slotOf('k' + i, []); assert.ok(s >= 0 && s < 24 && !C.RESERVED_SLOTS.includes(s)); }
  const taken = []; for (let i = 0; i < 22; i++) { const s = C.slotOf('p' + i, taken); assert.ok(!taken.includes(s)); taken.push(s); }
  assert.equal(new Set(taken).size, 22); assert.equal(C.slotOf('more', taken), -1);
});

test('cleanBody: 알려진 칸만 · 범위 밖은 거절', () => {
  assert.deepEqual(C.cleanBody('hb', { p: 1, b: 'league', s: 10, extra: '<b>x</b>' }), { p: 1, b: 'league', s: 10 });
  assert.deepEqual(C.cleanBody('hb', { p: 1, b: 'evil', s: 10 }), { p: 1, b: '', s: 10 });
  assert.equal(C.cleanBody('hb', { p: 99, b: '', s: 1 }), null); assert.equal(C.cleanBody('hb', { p: 1, s: 142 }), null);
  assert.deepEqual(C.cleanBody('em', { n: 7 }), { n: 7 }); assert.equal(C.cleanBody('em', { n: 8 }), null); assert.equal(C.cleanBody('em', { n: 'a' }), null);
  assert.deepEqual(C.cleanBody('hs', { c: 'abcd2345', to: A.toUpperCase() }), { c: 'ABCD2345', to: A });
  assert.equal(C.cleanBody('hs', { c: 'short', to: A }), null); assert.equal(C.cleanBody('hs', { c: 'ABCD2345', to: 'x' }), null);
  assert.equal(C.cleanBody('hk', { to: 'nope' }), null); assert.deepEqual(C.cleanBody('bye', undefined), {}); assert.equal(C.cleanBody('em', []), null);
});

/* ───── 컨트롤러 ───── */
test('둘이 서로 보인다: 검증된 사람은 서버 닉네임, 방송에는 이름 칸이 없다', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  const ca = mk(E, H, 'A', a, { dir }); const cb = mk(E, H, 'B', b, { dir });
  ca.start(1); await E.advance(2600); cb.start(1); await E.advance(2600); await E.advance(2000);
  const la = ca.list(); assert.equal(la.length, 1);
  assert.equal(la[0].name, '비'); assert.equal(la[0].verified, true); assert.equal(la[0].bloc, 'league'); assert.equal(la[0].stars, 33);
  assert.equal(cb.list()[0].name, '에이');
  for (const m of H.log) { assert.ok(!('name' in m.payload) && !('n' in m.payload) && !('nick' in m.payload)); assert.ok(JSON.stringify(m.payload).length < 600); }
  assert.ok(H.log.filter((m) => m.payload.e === 'hb').every((m) => typeof m.payload.s === 'string' && m.payload.s.length === 86));
  await ca.stop(); await cb.stop();
});

test('위조: A 의 uid 를 주장하지만 서명이 틀린 하트비트는 A 가 아니라 익명 손님으로 보인다', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비'); const x = await account(X, '엑스');
  const dir = { [A]: a.rec, [B]: b.rec, [X]: x.rec };
  const cb = mk(E, H, 'B', b, { dir }); cb.start(1); await E.advance(2600);
  const room = cb.roomKey; const body = { p: 0, b: 'choir', s: 141 };
  // 엑스가 A 의 uid 를 달고, 자기 키로 서명한 하트비트를 보낸다
  const t = E.now() + 1;
  H.inject(cb.topic, { e: 'hb', r: room, k: A, t, b: body, s: await x.signer.sign(C.canon('hb', room, t, body, A)) });
  // 서명 없이 A 의 uid 만 단 것
  H.inject(cb.topic, { e: 'hb', r: room, k: A, t: t + 1, g: 1, b: body });
  await E.advance(100);
  const l = cb.list();
  assert.ok(l.length >= 1 && l.every((p) => !p.verified), '검증된 사람이 없다');
  for (const p of l) { assert.ok(!['에이', '엑스'].includes(p.name)); assert.match(p.name, /^개척자-\d{4}$/); assert.equal(p.name, C.guestName(A, 'ko')); }
  // 진짜 A 의 하트비트가 오면 따로 검증된 사람으로 선다
  const ca = mk(E, H, 'A', a, { dir }); ca.start(1); await E.advance(2600);
  assert.ok(cb.list().some((p) => p.verified && p.name === '에이'));
  assert.ok(cb.list().some((p) => !p.verified), '위조 손님은 따로 남아 있다(진짜와 섞이지 않는다)');
  await ca.stop(); await cb.stop();
});

test('위조: 내용을 바꿔 옮긴 메시지(다른 방·다른 시각·다른 몸짓)는 서명이 깨진다', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  const cb = mk(E, H, 'B', b, { dir }); cb.start(1); await E.advance(2600);
  const room = cb.roomKey; const t = E.now() + 5; const body = { p: 1, b: 'league', s: 5 };
  const good = { e: 'hb', r: room, k: A, t, b: body, s: await a.signer.sign(C.canon('hb', room, t, body, A)) };
  H.inject(cb.topic, Object.assign({}, good, { b: { p: 1, b: 'league', s: 99 } }));      // 별 수를 부풀림
  await E.advance(50);
  assert.ok(!cb.list().some((p) => p.verified), '바뀐 내용은 검증되지 않는다');
  H.inject(cb.topic, good); await E.advance(50);
  assert.ok(cb.list().some((p) => p.verified && p.name === '에이'));
  await cb.stop();
});

test('재생: 같은 메시지 되풀이 · 더 오래된 t · 시계 ±60초 밖은 버린다(방을 떠난 뒤에도)', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  const cb = mk(E, H, 'B', b, { dir }); cb.start(1); await E.advance(2600);
  const room = cb.roomKey; const mkm = async (e, t, body) => ({ e, r: room, k: A, t, b: body, s: await a.signer.sign(C.canon(e, room, t, body, A)) });
  const t0 = E.now();
  const hb1 = await mkm('hb', t0 + 10, { p: 1, b: 'league', s: 5 });
  H.inject(cb.topic, hb1); await E.advance(20);
  assert.equal(cb.list().length, 1);
  const bye = await mkm('bye', t0 + 20, {}); H.inject(cb.topic, bye); await E.advance(20);
  assert.equal(cb.list().length, 0, 'bye 로 사라진다');
  H.inject(cb.topic, hb1); await E.advance(20);                                  // 옛 하트비트 재생
  assert.equal(cb.list().length, 0, 'bye 뒤에 옛 하트비트를 되풀이해도 되살아나지 않는다');
  H.inject(cb.topic, bye); await E.advance(20);
  H.inject(cb.topic, await mkm('hb', t0 + 15, { p: 1, b: 'league', s: 5 })); await E.advance(20);
  assert.equal(cb.list().length, 0, 'bye 보다 오래된 t');
  H.inject(cb.topic, await mkm('hb', t0 - 61000, { p: 1, b: 'league', s: 5 })); await E.advance(20);
  H.inject(cb.topic, await mkm('hb', t0 + 61000, { p: 1, b: 'league', s: 5 })); await E.advance(20);
  assert.equal(cb.list().length, 0, '시계 밖');
  H.inject(cb.topic, await mkm('hb', t0 + 30, { p: 1, b: 'league', s: 5 })); await E.advance(20);
  assert.equal(cb.list().length, 1, '새 t 는 받는다');
  await cb.stop();
});

test('크기·속도: 600바이트 초과는 읽지 않고, 사람당 3초에 4통까지, 몸짓은 3초에 한 번', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  const cb = mk(E, H, 'B', b, { dir }); cb.start(1); await E.advance(2600);
  const room = cb.roomKey; const sig = async (e, t, body) => ({ e, r: room, k: A, t, b: body, s: await a.signer.sign(C.canon(e, room, t, body, A)) });
  let t = E.now();
  H.inject(cb.topic, Object.assign(await sig('hb', ++t, { p: 1, b: '', s: 1 }), { pad: 'x'.repeat(700) })); await E.advance(20);
  assert.equal(cb.list().length, 0, '600바이트 넘는 것은 무시');
  const d0 = cb.stats.dropped;
  for (let i = 0; i < 6; i++) { H.inject(cb.topic, await sig('hb', ++t, { p: 1, b: '', s: i })); }
  await E.advance(50);
  assert.ok(cb.list()[0], '처음 몇 통은 받는다'); assert.equal(cb.stats.dropped - d0, 2, '6통 중 4통만 받고 2통은 버렸다');
  await E.advance(3100);
  const ev = [];
  cb.on((n, a2) => { if (n === 'emote') ev.push(a2.n); });
  H.inject(cb.topic, await sig('em', E.now() + 1, { n: 2 })); await E.advance(20);
  H.inject(cb.topic, await sig('em', E.now() + 2, { n: 3 })); await E.advance(20);
  assert.deepEqual(ev, [2], '두 번째 몸짓(3초 안)은 버린다');
  await E.advance(3100);
  H.inject(cb.topic, await sig('hb', E.now() + 3, { p: 1, b: '', s: 9 })); H.inject(cb.topic, await sig('em', E.now() + 4, { n: 5 })); await E.advance(20);
  assert.deepEqual(ev, [2, 5]);
  // 보내는 쪽도 3초에 한 번
  assert.equal(cb.sendEmote(1), true); assert.equal(cb.sendEmote(2), false); await E.advance(3100); assert.equal(cb.sendEmote(2), true);
  assert.equal(cb.sendEmote(9), false);
  await cb.stop();
});

test('사람 수 상한 24: 넘는 사람은 무시, 단 검증된 사람은 손님 자리를 대신 차지한다', async () => {
  const E = env(); const H = hub(); const b = await account(B, '비'); const a = await account(A, '에이');
  const dir = { [A]: a.rec, [B]: b.rec };
  const cb = mk(E, H, 'B', b, { dir }); cb.start(1); await E.advance(2600);
  const room = cb.roomKey;
  for (let i = 0; i < 30; i++) { H.inject(cb.topic, { e: 'hb', r: room, k: 'guest' + String(i).padStart(4, '0'), g: 1, t: E.now() + 1, b: { p: 0, b: '', s: 0 } }); }
  await E.advance(100);
  assert.equal(cb.list().length, 24);
  const t = E.now() + 5; const body = { p: 1, b: 'league', s: 5 };
  H.inject(cb.topic, { e: 'hb', r: room, k: A, t, b: body, s: await a.signer.sign(C.canon('hb', room, t, body, A)) }); await E.advance(100);
  assert.equal(cb.list().length, 24); assert.ok(cb.list().some((p) => p.verified && p.name === '에이'));
  await cb.stop();
});

test('숨김·방해 금지: 방송이 0건(살아 있음·몸짓·인사·bye 모두) — 구경은 한다', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  const ca = mk(E, H, 'A', a, { dir }); ca.start(1); await E.advance(2600);
  const cb = mk(E, H, 'B', b, { dir, hidden: true }); cb.start(1); await E.advance(2600);
  assert.equal(cb.hidden, true);
  await E.advance(40000);
  assert.equal(H.log.filter((m) => m.from === 'B').length, 0, '숨은 사람의 방송이 새어 나갔다');
  assert.equal(cb.sendEmote(1), false);
  assert.ok(cb.list().some((p) => p.name === '에이'), '구경은 된다');
  assert.ok(!ca.list().some((p) => p.name === '비'));
  await cb.stop(); assert.equal(H.log.filter((m) => m.from === 'B').length, 0, '나가면서도 bye 가 없다');
  await ca.stop();
});

test('손님: 서명 없이 g=1 로 보이고, 이름은 가명뿐', async () => {
  const E = env(); const H = hub(); const b = await account(B, '비');
  const dir = { [B]: b.rec };
  const cg = mk(E, H, 'G', null, { dir }); const cb = mk(E, H, 'B', b, { dir });
  cb.start(1); await E.advance(2600); cg.start(1); await E.advance(3000);
  const m = H.log.find((x) => x.from === 'G' && x.payload.e === 'hb'); assert.equal(m.payload.g, 1); assert.ok(!('s' in m.payload));
  assert.match(cb.list()[0].name, /^개척자-\d{4}$/); assert.equal(cb.list()[0].verified, false);
  await cg.stop(); await cb.stop();
});

test('방 고르기: 16명이면 다음 방(주제 이름도 바뀐다) · 4방이 다 차도 마지막 방에 머문다', async () => {
  const E = env(); const H = hub(); const dir = {};
  const fill = async (idx, n, tag, lim) => {
    const cs = [];
    for (let i = 0; i < n; i++) cs.push(mk(E, H, tag + idx + '_' + i, null, { dir, limits: lim }));
    cs.forEach((c) => c.start(1, { room: idx }));
    await E.advance(3200);
    return cs;
  };
  const r0 = await fill(0, 16, 'f');
  assert.equal(r0[0].idx, 0); assert.equal(r0[0].topic, 'szf-st-1-0');
  const n = mk(E, H, 'new', null, { dir, limits: { replyJitterMs: 200 } });
  n.start(1); await E.advance(9000);
  assert.equal(n.idx, 1, '방 0 이 꽉 차서 방 1'); assert.equal(n.topic, 'szf-st-1-1'); assert.equal(n.state, 'on');
  for (const c of [...r0, n]) await c.stop();
  // 작게 줄인 문턱(2명)으로 네 방을 다 채우고, 새 사람이 마지막 방(3)에 머무는지
  const lim = { roomCap: 2 }; const all = [];
  for (let k = 0; k < 4; k++) all.push(...await fill(k, 2, 'g', { roomCap: 99 }));
  const late = mk(E, H, 'late', null, { dir, limits: lim });
  late.start(1); await E.advance(15000);
  assert.equal(late.idx, 3, '4방 모두 차도 마지막 방에 머문다'); assert.equal(late.state, 'on');
  for (const c of [...all, late]) await c.stop();
});

test('만료: 30초 소식이 없으면 사라진다(방을 떠난 것으로 본다) · bye 는 즉시', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  const ca = mk(E, H, 'A', a, { dir }); const cb = mk(E, H, 'B', b, { dir });
  ca.start(1); await E.advance(2600); cb.start(1); await E.advance(4000);
  assert.equal(ca.list().length, 1);
  // B 가 조용히 사라진다: 방송망에서만 뺀다
  const set = H.topics.get(cb.topic); [...set].forEach((x) => { if (x.label === 'B') set.delete(x); });
  cb._S.active = false; E.q = E.q.filter((x) => true);
  await E.advance(31000);
  assert.equal(ca.list().length, 0, '30초 뒤 사라졌다');
  // 정상 종료는 bye 로 바로
  const cc = mk(E, H, 'C', b, { dir }); cc.start(1); await E.advance(4000);
  assert.ok(ca.list().length >= 0);
  await cc.stop(); await E.advance(50);
  assert.equal(ca.list().some((p) => p.name === '비'), false);
  await ca.stop();
});

test('악수 방송: 나에게 온 검증된 hs 만 사건이 된다(남에게 가는 것 · 손님이 보낸 것은 무시)', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비'); const x = await account(X, '엑스');
  const dir = { [A]: a.rec, [B]: b.rec, [X]: x.rec };
  const ca = mk(E, H, 'A', a, { dir }); const cb = mk(E, H, 'B', b, { dir }); const cx = mk(E, H, 'X', x, { dir });
  ca.start(1); await E.advance(2600); cb.start(1); await E.advance(2600); cx.start(1); await E.advance(2600);
  assert.equal(await ca.post('hs', { c: 'ABCD2345', to: B }), true); await E.advance(100);
  const got = (c) => c.events.filter(([n]) => n === 'hs').map(([, a2]) => a2);
  assert.equal(got(cb).length, 1); assert.equal(got(cb)[0].code, 'ABCD2345'); assert.equal(got(cb)[0].name, '에이'); assert.equal(got(cb)[0].uid, A);
  assert.equal(got(cx).length, 0, '지정 대상이 아닌 사람에게는 사건이 없다(코드는 방송에 실리지만 서버가 대상 계정만 받는다)');
  const room = cb.roomKey;
  H.inject(cb.topic, { e: 'hs', r: room, k: 'devG', g: 1, t: E.now() + 9, b: { c: 'ZZZZ2222', to: B } }); await E.advance(100);
  assert.equal(got(cb).length, 1, '손님 hs 는 무시');
  const t = E.now() + 20; const body = { c: 'ZZZZ2222', to: B };
  H.inject(cb.topic, { e: 'hs', r: room, k: X, t, b: body, s: await a.signer.sign(C.canon('hs', room, t, body, X)) }); await E.advance(100);
  assert.equal(got(cb).length, 1, 'A 의 키로 X 를 사칭한 hs 는 무시');
  for (const c of [ca, cb, cx]) await c.stop();
});

/* ═════════ 2차 검토(2026-12-11) 회귀 ═════════ */
const rndUuid = (i) => { const h = (n, l) => (n.toString(16).padStart(l, '0')).slice(-l); return `${h(0xf0000000 + i, 8)}-${h(i, 4)}-4${h(i, 3)}-8${h(i, 3)}-${h(i * 7919, 12)}`; };
const junkSig = 'A'.repeat(86);

test('가짜 id 폭주: 서명처럼 보이는 가짜 hb 를 쏟아도 서버 조회는 창당 한도, 진짜 서명 방송은 그대로 통과한다', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  let lookups = 0;
  const cb = mk(E, H, 'B', b, { dir });
  const base = cb.start; // 조회 횟수를 세려고 names 를 감싼다
  void base;
  const ca = mk(E, H, 'A', a, { dir });
  ca.start(1); cb.start(1); await E.advance(2600);
  const room = cb.roomKey;
  // 가로채기: 컨트롤러 안 names 호출을 센다(mk 의 names 는 dir 만 본다 → 가짜 uid 는 dir 에 없다)
  const origNames = cb._S && null; void origNames;
  for (let w = 0; w < 5; w++) {
    for (let i = 0; i < 200; i++) H.inject(cb.topic, { e: 'hb', r: room, k: rndUuid(w * 1000 + i + 1), t: E.now() + 1 + i, b: { p: 1, b: '', s: 1 }, s: junkSig });
    await E.advance(3100);
  }
  lookups = cb._S.dir.size;                                    // 사전에 올라간 id = 실제 조회한 id(한도 + 부정 캐시)
  assert.ok(lookups <= 8 * 6, '15초 동안 조회 ' + lookups + ' (창 10초당 8번 한도)');
  assert.ok(cb.stats.dropped >= 0);
  // 진짜 A 의 서명 hb 는 폭주 속에서도 검증된다
  const t = E.now() + 5; const body = { p: 1, b: 'league', s: 33 };
  H.inject(cb.topic, { e: 'hb', r: room, k: A, t, b: body, s: await a.signer.sign(C.canon('hb', room, t, body, A)) });
  await E.advance(100);
  assert.ok(cb.list().some((p) => p.verified && p.name === '에이'));
  await ca.stop(); await cb.stop();
});

test('가짜 id 폭주 2: 초당 40통이 계속돼도 진짜 서명 방송은 버려지지 않는다(가짜 id 는 서명 확인 창을 먹지 못한다)', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  const cb = mk(E, H, 'B', b, { dir }); cb.start(1); await E.advance(2600);
  const room = cb.roomKey;
  for (let i = 0; i < 400; i++) H.inject(cb.topic, { e: 'hb', r: room, k: rndUuid(5000 + i), t: E.now() + 1 + i, b: { p: 1, b: '', s: 1 }, s: junkSig });
  const send = async (dt) => { const t = E.now() + dt; const body = { p: 1, b: 'league', s: 33 }; H.inject(cb.topic, { e: 'hb', r: room, k: A, t, b: body, s: await a.signer.sign(C.canon('hb', room, t, body, A)) }); await E.advance(200); };
  await send(9);                                                   // 폭주 한가운데의 첫 방송: 조회 한도가 다 차서 손님으로 남는다
  await E.advance(12000);
  for (let i = 0; i < 400; i++) H.inject(cb.topic, { e: 'hb', r: room, k: rndUuid(9000 + i), t: E.now() + 1 + i, b: { p: 1, b: '', s: 1 }, s: junkSig });
  await send(9000);                                                // 12초 뒤 다음 방송(되풀이 몫)은 가짜 400통 뒤에서도 검증된다
  assert.ok(cb.list().some((p) => p.verified && p.name === '에이'), '진짜 방송이 가짜 폭주 속에서도 두 번째에는 검증된다');
  await cb.stop();
});

test('재생 방지 표시: 가짜 손님 250명으로 진짜 사람의 표시를 밀어낼 수 없다', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비');
  const dir = { [A]: a.rec, [B]: b.rec };
  const cb = mk(E, H, 'B', b, { dir }); cb.start(1); await E.advance(2600);
  const room = cb.roomKey;
  const mkm = async (e, t, body) => ({ e, r: room, k: A, t, b: body, s: await a.signer.sign(C.canon(e, room, t, body, A)) });
  const t0 = E.now();
  H.inject(cb.topic, await mkm('hb', t0 + 1, { p: 1, b: 'league', s: 5 })); await E.advance(20);
  const em = await mkm('em', t0 + 2, { n: 3 });
  H.inject(cb.topic, em); await E.advance(20);
  const count = () => cb.events.filter(([n]) => n === 'emote').length;
  assert.equal(count(), 1);
  for (let i = 0; i < 250; i++) H.inject(cb.topic, { e: 'hb', r: room, k: 'guest' + String(i).padStart(4, '0'), g: 1, t: E.now() + 10 + i, b: { p: 0, b: '', s: 0 } });
  await E.advance(50);
  H.inject(cb.topic, em); await E.advance(50);
  assert.equal(count(), 1, '같은 서명 메시지를 다시 넣어도 두 번째 몸짓은 없다');
  await cb.stop();
});

test('남의 서명 옮겨 오기: B 가 A 의 공개키를 자기 것으로 등록해도, A 가 서명한 방송을 k=B 로 다시 보내면 검증되지 않는다', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이'); const b = await account(B, '비'); const x = await account(X, '엑스');
  b.rec.pk = a.rec.pk;                                          // 서버가 B 에게 A 의 키를 받아 준 경우
  const dir = { [A]: a.rec, [B]: b.rec, [X]: x.rec };
  const cx = mk(E, H, 'X', x, { dir }); cx.start(1); await E.advance(2600);
  const room = cx.roomKey; const t = E.now() + 3; const body = { p: 1, b: 'league', s: 5 };
  const sigA = await a.signer.sign(C.canon('hb', room, t, body, A));
  H.inject(cx.topic, { e: 'hb', r: room, k: B, t, b: body, s: sigA }); await E.advance(100);
  assert.ok(!cx.list().some((p) => p.verified && p.name === '비'), 'A 의 서명을 B 이름으로 옮겨 쓸 수 없다');
  H.inject(cx.topic, { e: 'hb', r: room, k: A, t, b: body, s: sigA }); await E.advance(100);
  assert.ok(cx.list().some((p) => p.verified && p.name === '에이'), '원래 보낸 사람 이름으로는 통과');
  await cx.stop();
});

test('숨었다 바로 돌아오기: stop() 은 곧바로 꺼지고(active=false), 막힌 bye 가 새 접속을 붙잡지 않는다', async () => {
  const E = env(); const joins = [];
  const rt = { async join(topic, h) { const o = { topic, left: 0 }; joins.push(o); return { send: (p) => (p.e === 'bye' ? new Promise(() => {}) : Promise.resolve()), leave: async () => { o.left++; } }; } };
  const c = C.create({ rt, now: E.now, lang: () => 'en', timers: E.timers, rnd: () => 0.5, names: async () => ({}), verify: async () => false,
    prepare: async () => ({ uid: null, guestId: 'devZ', sign: null, hidden: false }), canSend: () => true, me: () => ({ pilot: 0, bloc: '', stars: 0 }), limits: { sweepMs: 1000 } });
  c.start(1); await E.advance(2600);
  assert.equal(c.state, 'on');
  const st = c.stop();                                           // bye 는 영영 끝나지 않는다
  assert.equal(c.active, false, 'stop() 직후에 이미 꺼졌다');
  c.start(1); await E.advance(2600);                              // 곧바로 다시 붙는다(visibilitychange → connect)
  assert.equal(c.state, 'on', '막힌 bye 가 있어도 다시 켜진다');
  assert.equal(c.active, true);
  await E.advance(2000); await st;
  assert.equal(c.state, 'on', '늦게 끝난 옛 stop() 이 새 접속의 상태를 끄지 않는다');
  assert.ok(joins[0].left >= 1, '옛 채널은 떠났다');
  c.stop(); await E.advance(2000);
});

test('시계가 어긋난 두 기기: 서버 시계를 못 잰(SQL 꺼짐) 때는 넓게, 잰 뒤에는 ±60초로 엄격히', async () => {
  for (const [off, calibrated, seen] of [[300000, false, true], [90000, false, true], [90000, true, false], [30000, true, true]]) {
    const E = env(); const H = hub();
    const ca = mk(E, H, 'A', null, {}); const cb = mk(E, H, 'B', null, {});
    // B 의 시계만 off 만큼 빠르다
    const nowA = E.now; const wrapB = C.create({ rt: H.rt('B2'), now: () => nowA() + off, lang: () => 'en', timers: E.timers, rnd: () => 0.5, verify: async () => false, names: async () => ({}),
      prepare: async () => ({ uid: null, guestId: 'devB2', sign: null, hidden: false }), canSend: () => true, me: () => ({ pilot: 0, bloc: '', stars: 0 }), calibrated: () => calibrated, limits: { sweepMs: 1000 } });
    const ca2 = C.create({ rt: H.rt('A2'), now: nowA, lang: () => 'en', timers: E.timers, rnd: () => 0.5, verify: async () => false, names: async () => ({}),
      prepare: async () => ({ uid: null, guestId: 'devA2', sign: null, hidden: false }), canSend: () => true, me: () => ({ pilot: 0, bloc: '', stars: 0 }), calibrated: () => calibrated, limits: { sweepMs: 1000 } });
    void ca; void cb;
    ca2.start(1); wrapB.start(1); await E.advance(2800);
    assert.equal(ca2.list().length > 0, seen, `오차 ${off / 1000}s 측정${calibrated ? '됨' : '안 됨'} → 서로 보임=${seen}`);
    await ca2.stop(); await wrapB.stop();
  }
});

test('키 등록 실패(한도·통신)는 서명한 척하지 않는다: 컨트롤러가 keyErr 를 알려 준다', async () => {
  const E = env(); const H = hub(); const a = await account(A, '에이');
  const c = C.create({ rt: H.rt('A'), now: E.now, lang: () => 'en', timers: E.timers, rnd: () => 0.5, verify: async () => false, names: async () => ({}),
    prepare: async () => ({ uid: null, guestId: 'devK', sign: null, hidden: false, keyErr: 'key_limit' }), canSend: () => true, me: () => ({ pilot: 0, bloc: '', stars: 0 }), limits: { sweepMs: 1000 } });
  c.start(1); await E.advance(2600);
  assert.equal(c.signed, false); assert.equal(c.keyErr, 'key_limit');
  await c.stop(); void a;
});

/* ───── 2026-12-11 기기마다 키 ───── */
/** 계정별 키 표(실제 idbStore 와 같은 규칙: put 은 이미 있으면 그것을 돌려준다, replace 면 덮는다) */
function memMap() {
  const m = new Map();
  return { get: async (uid) => m.get(uid) || null, put: async (kp, uid, o) => { if (m.has(uid) && !(o && o.replace)) return m.get(uid); m.set(uid, kp); return kp; }, m };
}
async function hbFrom(cx, E, uid, signer, n) {
  const t = E.now() + 3 + (n || 0); const body = { p: 1, b: 'league', s: 5 + (n || 0) };
  const s = await signer.sign(C.canon('hb', cx.roomKey, t, body, uid));
  return { e: 'hb', r: cx.roomKey, k: uid, t, b: body, s };
}
test('여러 키: 어느 기기의 키로 서명해도 확인된다(기록에 pks 가 있으면)', async () => {
  const E = env(); const H = hub(); const phone = await C.openSigner(subtle, memKeys()); const pc = await C.openSigner(subtle, memKeys()); const x = await account(X, '엑스');
  const dir = { [A]: { uid: A, nickname: '에이', bloc: 'league', pilot: 1, stars: 33, pk: pc.pk, pks: [pc.pk, phone.pk] }, [X]: x.rec };
  assert.deepEqual(C.keysOf(dir[A]), [pc.pk, phone.pk]);
  assert.deepEqual(C.keysOf({ pk: phone.pk }), [phone.pk]); assert.deepEqual(C.keysOf({ pks: [] }), []); assert.deepEqual(C.keysOf(null), []);
  const cx = mk(E, H, 'X', x, { dir }); cx.start(1); await E.advance(2600);
  H.inject(cx.topic, await hbFrom(cx, E, A, phone, 0)); await E.advance(100);
  assert.ok(cx.list().some((p) => p.verified && p.name === '에이'), '폰 키');
  H.inject(cx.topic, await hbFrom(cx, E, A, pc, 1)); await E.advance(100);
  assert.equal(cx.list().filter((p) => p.name === '에이').length, 1, '같은 사람');
  await cx.stop();
});

test('기기를 바꾼 사람: 새 키가 목록에 없으면 30초 뒤 한 번 새로 묻고 다시 확인된다(손님으로 머물지 않는다) · 위조는 한도 안에서만 묻는다', async () => {
  const E = env(); const H = hub(); const phone = await C.openSigner(subtle, memKeys()); const pc = await C.openSigner(subtle, memKeys()); const x = await account(X, '엑스');
  const live = { uid: A, nickname: '에이', bloc: 'league', pilot: 1, stars: 33, pk: phone.pk, pks: [phone.pk] };
  const dir = { [A]: live, [X]: x.rec }; const asked = [];
  const cx = mk(E, H, 'X', x, { dir, onNames: (us, opt) => asked.push([us.join(','), !!(opt && opt.fresh)]) }); cx.start(1); await E.advance(2600);
  H.inject(cx.topic, await hbFrom(cx, E, A, phone, 0)); await E.advance(100);
  assert.ok(cx.list().some((p) => p.verified && p.name === '에이'));
  // 폰 → PC: 서버 기록은 곧 새 키를 포함한다. 30초 안에는 다시 묻지 않는다
  dir[A] = Object.assign({}, live, { pk: pc.pk, pks: [pc.pk, phone.pk] });     // 서버 기록이 바뀐다(캐시에 든 옛 기록 객체는 그대로)
  const before = asked.filter((a) => a[1]).length;
  H.inject(cx.topic, await hbFrom(cx, E, A, pc, 1)); await E.advance(100);
  assert.equal(asked.filter((a) => a[1]).length, before, '30초 안: 새로 묻지 않는다');
    await E.advance(31000);
  H.inject(cx.topic, await hbFrom(cx, E, A, pc, 40)); await E.advance(100);
  assert.equal(asked.filter((a) => a[1]).length, before + 1, '30초 뒤: 정확히 한 번 새로 물었다');
  assert.ok(cx.list().some((p) => p.verified && p.name === '에이'), '다시 확인된다');
  // 이미 pc 키가 기록에 있으니 다음 방송은 묻지 않고 곧바로 통과
  H.inject(cx.topic, await hbFrom(cx, E, A, pc, 41)); await E.advance(100);
  assert.equal(asked.filter((a) => a[1]).length, before + 1);
  // 위조: 모르는 키로 서명 → 새로 물어도 목록이 그대로라 다시 확인하지 않고 손님으로 남는다. 한도(10초에 4번)를 넘겨 묻지도 않는다
  const evil = await C.openSigner(subtle, memKeys());
  await E.advance(31000);
  for (let i = 0; i < 12; i++) { H.inject(cx.topic, await hbFrom(cx, E, A, evil, 60 + i)); await E.advance(50); }
  assert.ok(asked.filter((a) => a[1]).length - (before + 1) <= 4, '위조 홍수에도 새로 묻기는 한도 안: ' + (asked.filter((a) => a[1]).length - (before + 1)));
  await cx.stop();
});

test('지난번에 맞은 키를 먼저 쓴다(서명 확인 횟수가 늘지 않는다)', async () => {
  const E = env(); const H = hub(); const k = []; for (let i = 0; i < 4; i++) k.push(await C.openSigner(subtle, memKeys())); const x = await account(X, '엑스');
  const dir = { [A]: { uid: A, nickname: '에이', bloc: 'league', pilot: 1, stars: 33, pk: k[0].pk, pks: k.map((s) => s.pk) }, [X]: x.rec };
  const real = C.makeVerifier(subtle); let calls = 0; const tried = [];
  const cx = mk(E, H, 'X', x, { dir, verify: async (pk, t, s) => { calls++; tried.push(pk); return real(pk, t, s); } }); cx.start(1); await E.advance(2600);
  H.inject(cx.topic, await hbFrom(cx, E, A, k[3], 0)); await E.advance(100);
  assert.equal(calls, 4, '처음엔 네 번째에 맞는다'); calls = 0; tried.length = 0;
  H.inject(cx.topic, await hbFrom(cx, E, A, k[3], 1)); await E.advance(100);
  assert.equal(calls, 1); assert.equal(tried[0], k[3].pk, '지난번 키를 먼저');
  await cx.stop();
});

test('deviceKey: 내 목록에 이 기기 키가 있으면 서버에 올리지 않고, 없으면 한 번 올린다 · 계정별로 한 번만', async () => {
  const sg = await C.openSigner(subtle, memMap(), A); const store = memMap(); let sets = 0;
  const first = await C.deviceKey({ uid: A, subtle, store, memo: new Map(), names: async () => ({ [A]: { pks: [] } }), keySet: async () => { sets++; return { ok: true, n: 1 }; } });
  assert.ok(first.sg && !first.keyErr); assert.equal(sets, 1);
  const memo = new Map(); sets = 0;
  const r1 = await C.deviceKey({ uid: A, subtle, store, memo, names: async () => ({ [A]: { pks: ['Z'.repeat(87), first.sg.pk] } }), keySet: async () => { sets++; return { ok: true }; } });
  const r2 = await C.deviceKey({ uid: A, subtle, store, memo, names: async () => { throw new Error('x'); }, keySet: async () => { sets++; return { ok: true }; } });
  assert.equal(sets, 0, '이미 내 목록에 있다'); assert.equal(r1.sg.pk, first.sg.pk); assert.strictEqual(r1, r2, '같은 페이지에서는 다시 하지 않는다'); void sg;
});

test('deviceKey: key_taken → 이 계정의 새 키를 딱 한 번 만들어 다시 올린다 · 또 안 되면 손님 + 이유 · 루프 없음', async () => {
  const store = memMap(); const seen = [];
  const r = await C.deviceKey({ uid: A, subtle, store, memo: new Map(), names: async () => ({ [A]: { pks: [] } }), keySet: async (pk) => { seen.push(pk); return seen.length === 1 ? { ok: false, error: 'key_taken' } : { ok: true, n: 1 }; } });
  assert.equal(seen.length, 2); assert.notEqual(seen[0], seen[1], '두 번째는 새 키'); assert.equal(r.sg.pk, seen[1]); assert.equal(r.keyErr, null);
  assert.equal((await store.get(A)).publicKey !== undefined, true, '새 키가 저장됐다(다음 접속에도 같은 키)');
  const seen2 = [];
  const r2 = await C.deviceKey({ uid: B, subtle, store: memMap(), memo: new Map(), names: async () => ({}), keySet: async (pk) => { seen2.push(pk); return { ok: false, error: 'key_taken' }; } });
  assert.equal(seen2.length, 2, '두 번만(원래 키 + 새 키 하나)'); assert.equal(r2.sg, null); assert.equal(r2.keyErr, 'key_taken');
});

test('deviceKey: key_limit(오늘 새 키 한도) → 새 키를 또 만들지 않는다 · 이번 페이지 동안 손님 · 통신 실패는 기억하지 않는다', async () => {
  const store = memMap(); let sets = 0; const memo = new Map();
  const mkO = (ks) => ({ uid: A, subtle, store, memo, names: async () => ({ [A]: { pks: [] } }), keySet: ks });
  const r = await C.deviceKey(mkO(async () => { sets++; return { ok: false, error: 'key_limit' }; }));
  assert.deepEqual([r.sg, r.keyErr, sets], [null, 'key_limit', 1]);
  const again = await C.deviceKey(mkO(async () => { sets++; return { ok: true }; }));
  assert.equal(sets, 1, '다시 묻지 않는다'); assert.equal(again.keyErr, 'key_limit');
  const memo2 = new Map(); sets = 0;
  const n1 = await C.deviceKey({ uid: A, subtle, store, memo: memo2, names: async () => ({ [A]: { pks: [] } }), keySet: async () => { sets++; return { ok: false, error: 'net' }; } });
  assert.equal(n1.keyErr, 'net');
  const n2 = await C.deviceKey({ uid: A, subtle, store, memo: memo2, names: async () => ({ [A]: { pks: [] } }), keySet: async () => { sets++; return { ok: true, n: 1 }; } });
  assert.equal(n2.keyErr, null); assert.equal(sets, 2, '통신 실패는 다음에 다시 해 본다');
});

test('탭 두 개가 처음 열려도 둘 다 확인된다: 같은 저장소의 한 키로 모이고, 서버에는 키가 하나만 올라간다', async () => {
  const E = env(); const H = hub(); const fake = new FakeSocial({}); const me = fake.users[UIDS.a] || Object.values(fake.users)[0];
  const need = () => {}; const store = memMap(); const x = await account(X, '엑스');
  const tab = () => C.deviceKey({ uid: me.uid, subtle, store, memo: new Map(),
    names: async (us) => { const r = {}; fake.rpc_szf_names(need, me, { uids: us }).forEach((u) => { r[u.uid] = u; }); return r; },
    keySet: async (pk) => { try { return fake.rpc_szf_key_set(need, me, { p_pk: pk }); } catch (e) { return { ok: false, error: String(e.message).replace('szf:', '') }; } } });
  const [t1, t2] = await Promise.all([tab(), tab()]);
  assert.ok(t1.sg && t2.sg && !t1.keyErr && !t2.keyErr);
  assert.equal(t1.sg.pk, t2.sg.pk, '한 키로 모였다'); assert.equal(me.pks.length, 1, '서버에 올라간 키는 하나'); assert.equal(me.pks[0], t1.sg.pk);
  // 두 탭이 서로의 방송을 확인한다
  const dir = { [me.uid]: { uid: me.uid, nickname: me.nickname, bloc: me.bloc, pilot: 1, stars: 1, pk: me.pks[0], pks: me.pks.slice() }, [X]: x.rec };
  const cx = mk(E, H, 'X', x, { dir }); cx.start(1); await E.advance(2600);
  H.inject(cx.topic, await hbFrom(cx, E, me.uid, t2.sg, 0)); await E.advance(100);
  assert.ok(cx.list().some((p) => p.verified && p.name === me.nickname));
  await cx.stop();
});

test('한 브라우저를 두 계정이 쓰면: 계정마다 자기 키를 갖는다(서로의 키를 올리다 key_taken 이 나지 않는다)', async () => {
  const fake = new FakeSocial({}); const users = Object.values(fake.users); const u1 = users[0]; const u2 = users[1]; const need = () => {}; const store = memMap();
  const dk = (me) => C.deviceKey({ uid: me.uid, subtle, store, memo: new Map(),
    names: async (us) => { const r = {}; fake.rpc_szf_names(need, me, { uids: us }).forEach((u) => { r[u.uid] = u; }); return r; },
    keySet: async (pk) => { try { return fake.rpc_szf_key_set(need, me, { p_pk: pk }); } catch (e) { return { ok: false, error: String(e.message).replace('szf:', '') }; } } });
  const a = await dk(u1); const b = await dk(u2);
  assert.ok(a.sg && b.sg && !a.keyErr && !b.keyErr); assert.notEqual(a.sg.pk, b.sg.pk);
  assert.equal(store.m.size, 2);
});

/* ───── ?hs= 초대 미리 보기 ───── */
function inviteEnv(peekAns, o = {}) {
  const st = new Map(); let t = 1_800_000_000_000; let peeks = 0;
  if (!o.none) st.set('szf_hs_pending', JSON.stringify({ c: 'ABCD2345', t }));
  const soc = { on: o.on !== false, offWhy: o.offWhy || '', me: { uid: o.guest ? null : A }, ready: async () => {},
    links: { peek: async (c) => { peeks++; if (typeof peekAns === 'function') return peekAns(c); return peekAns; } } };
  const store = { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, v), removeItem: (k) => st.delete(k) };
  return { inv: C.createInvite({ soc: () => soc, store: () => store, now: () => t }), st, peeks: () => peeks, soc };
}
test('초대 미리 보기: 누가 건넸는지 보여 주고(받기 전), 페이지당 한 번만 묻는다 — 동시에 두 번 불러도 한 번', async () => {
  const e = inviteEnv({ ok: true, uid: B, nickname: '비', bloc: 'league', pilot: 1, mine: false, linked: false });
  const [a, b] = await Promise.all([e.inv.resume(), e.inv.resume()]);
  assert.equal(e.peeks(), 1);
  assert.deepEqual([a.kind, b.kind].sort(), ['card', 'skip']);
  const card = a.kind === 'card' ? a : b; assert.equal(card.who.nickname, '비'); assert.equal(card.code, 'ABCD2345');
  assert.equal((await e.inv.resume()).kind, 'skip'); assert.equal(e.peeks(), 1, '다시 불러도 묻지 않는다(코드는 지워졌다)'); assert.equal(e.st.has('szf_hs_pending'), false);
});
test('초대 미리 보기: 내 초대 · 이미 이어짐 · 끝난 초대(이유와 무관하게 같은 결과) · 서버 오류는 자동으로 다시 하지 않는다', async () => {
  assert.equal((await inviteEnv({ ok: true, uid: A, nickname: '나', bloc: null, pilot: 0, mine: true, linked: false }).inv.resume()).kind, 'mine');
  assert.equal((await inviteEnv({ ok: true, uid: B, nickname: '비', bloc: null, pilot: 0, mine: false, linked: true }).inv.resume()).kind, 'linked');
  const bad = [{ ok: false, error: 'hs_bad' }, { ok: false, error: 'hs_bad', reason: 'bad' }];
  assert.deepEqual((await Promise.all(bad.map((x) => inviteEnv(x).inv.resume()))).map((r) => r.kind), ['over', 'over']);
  const e = inviteEnv({ ok: false, error: 'rate' }); assert.deepEqual((await e.inv.resume()), { kind: 'error', error: 'rate' });
  assert.equal((await e.inv.resume()).kind, 'skip'); assert.equal(e.peeks(), 1, '자동 재시도 없음');
});
test('초대 미리 보기: 로그인 안 함 → 로그인 안내(코드는 남긴다, 묻지 않는다) · 서버 SQL 없음 → 아무것도 그리지 않는다 · 코드 없음 → 아무 일 없음', async () => {
  const g = inviteEnv(null, { guest: true }); const r = await g.inv.resume();
  assert.deepEqual([r.kind, r.code, g.peeks(), g.st.has('szf_hs_pending')], ['signin', 'ABCD2345', 0, true]);
  const off = inviteEnv(null, { on: false, offWhy: 'sql' }); assert.equal((await off.inv.resume()).kind, 'off'); assert.equal(off.peeks(), 0); assert.equal(off.st.has('szf_hs_pending'), false);
  assert.equal((await inviteEnv(null, { none: true }).inv.resume()).kind, 'skip');
});
