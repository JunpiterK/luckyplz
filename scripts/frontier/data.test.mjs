// 20-data.js 계약 시험:  node --test scripts/frontier/data.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, 'src', '20-data.js');
const BIBLE = path.join(HERE, '..', 'stagebg', 'bible.json');

function load(pre) {
  delete globalThis.SZF;
  delete globalThis.SZF_SCN;
  if (pre) pre();
  vm.runInThisContext(fs.readFileSync(SRC, 'utf8'), { filename: SRC });
  return globalThis.SZF.data;
}

const D = load();
const ids = JSON.parse(fs.readFileSync(BIBLE, 'utf8')).stages.map((s) => s.id);
const len = (s) => Array.from(s).length;

function strings(o, out = [], p = '') {
  if (typeof o === 'string') out.push([p, o]);
  else if (Array.isArray(o)) o.forEach((v, i) => strings(v, out, p + '[' + i + ']'));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) strings(o[k], out, p + '.' + k);
  return out;
}

test('47 destinations, ORDER m01..m47', () => {
  assert.equal(D.ORDER.length, 47);
  assert.equal(Object.keys(D.DEST).length, 47);
  D.ORDER.forEach((id, i) => {
    assert.equal(id, 'm' + String(i + 1).padStart(2, '0'));
    assert.equal(D.DEST[id].id, id);
    assert.equal(D.DEST[id].n, i + 1);
  });
});

test('scene ids exist in bible and are unique among destinations', () => {
  const seen = new Set();
  for (const id of D.ORDER) {
    const s = D.DEST[id].scene;
    assert.ok(ids.includes(s), id + ' scene ' + s + ' not in bible');
    assert.ok(!seen.has(s), 'duplicate scene ' + s);
    seen.add(s);
  }
  for (const sec of D.SECTORS) assert.ok(ids.includes(sec.scene), 'sector scene ' + sec.scene);
});

test('sectors: 8, contiguous, one last each, live flags, gates', () => {
  assert.equal(D.SECTORS.length, 8);
  assert.deepEqual(D.SECTORS.map((s) => s.needStars), [0, 10, 20, 32, 42, 56, 66, 78]);
  assert.deepEqual(D.SECTORS.map((s) => s.jumpPrp), [0, 40, 90, 160, 250, 360, 490, 640]);
  D.SECTORS.forEach((s, i) => {
    assert.equal(s.n, i + 1);
    assert.equal(s.live, i < 5);
    assert.ok(s.mut === null || s.mut === 'dust' || s.mut === 'cold');
  });
  assert.equal(D.SECTORS[1].mut, 'dust');
  assert.equal(D.SECTORS[3].mut, 'cold');
  let prev = 0;
  for (const id of D.ORDER) {
    const sec = D.DEST[id].sec;
    assert.ok(sec === prev || sec === prev + 1, 'sector jump at ' + id);
    prev = sec;
  }
  for (const s of D.SECTORS) {
    const list = D.inSector(s.n);
    assert.ok(list.length > 0);
    assert.equal(list.filter((id) => D.DEST[id].last).length, 1, 'sector ' + s.n + ' last count');
    assert.ok(D.DEST[list[list.length - 1]].last, 'last must be the final mission of sector ' + s.n);
  }
  assert.equal(D.ORDER.filter((id) => D.SECTORS[D.DEST[id].sec - 1].live).length, 29);
});

const GOALS = ['tr', 'lk', 'gz', 'fv', 'cb', 'bs', 'pr', 'ir', 'al'];
function checkGoal(g, id, inAl) {
  assert.ok(GOALS.includes(g.t), id + ' goal ' + g.t);
  if (['lk', 'gz', 'fv', 'cb'].includes(g.t)) assert.ok(Number.isInteger(g.n) && g.n > 0, id + ' n');
  if (g.t === 'bs') assert.ok(typeof g.id === 'string');
  if (g.t === 'pr') assert.ok(g.f0 > 0 && g.f0 < 1, id + ' f0');
  if (g.t === 'al') {
    assert.ok(!inAl, id + ' nested al');
    assert.equal(g.of.length, 2);
    g.of.forEach((x) => checkGoal(x, id, true));
  }
}

test('mission contract field ranges', () => {
  let plain = 0;
  for (const id of D.ORDER) {
    const m = D.DEST[id].mission;
    assert.ok(Number.isInteger(m.z0) && m.z0 >= 0 && m.z0 <= 29, id + ' z0');
    assert.ok(m.capMs >= 45000 && m.capMs <= 160000, id + ' capMs');
    assert.ok(m.limits.hearts >= 1 && m.limits.hearts <= 5, id + ' hearts');
    assert.ok(m.limits.fuel >= 0 && m.limits.fuel <= 1, id + ' fuel');
    assert.ok(m.mods.floorMs >= 400 && m.mods.floorMs <= 1400, id + ' floorMs');
    assert.ok(m.mods.speedCap >= 100 && m.mods.speedCap <= 400, id + ' speedCap');
    for (const k of ['fuel', 'beam', 'items', 'sat']) assert.ok(m.feat[k] === 0 || m.feat[k] === 1, id + ' feat ' + k);
    checkGoal(m.goal, id, false);
    if (m.goal.t === 'ir') assert.equal(m.limits.hearts, 1, id + ' ir hearts');
    if (m.goal.t === 'pr') assert.equal(m.limits.fuel, m.goal.f0, id + ' pr fuel');
    if (m.goal.t === 'tr') plain++;
    // 라운드트립: 직렬화 가능(계약으로 그대로 보낼 수 있다)
    assert.deepEqual(JSON.parse(JSON.stringify(m)), m);
  }
  assert.ok(plain <= 5, 'plain tr count ' + plain);
});

test('campaign shape rules from DESIGN section 4', () => {
  const m01 = D.DEST.m01;
  assert.equal(m01.scene, 's008');
  assert.deepEqual(m01.mission.goal, { t: 'lk', n: 1 });
  assert.equal(m01.mission.mods.noFail, true);
  assert.equal(m01.mission.capMs, 66000);
  assert.deepEqual(m01.mission.feat, { fuel: 0, beam: 0, items: 0, sat: 1 });
  assert.equal(D.DEST.m03.scene, 's098');
  assert.equal(D.DEST.m03.mission.goal.t, 'gz');
  assert.deepEqual(D.DEST.m02.mission.feat, { fuel: 0, beam: 0, items: 0, sat: 0 });
  assert.equal(D.DEST.m04.mission.feat.fuel, 1);
  assert.equal(D.DEST.m04.mission.feat.beam, 1); // 유조선은 빔으로만 줍는다(플레이테스트로 켬)
  assert.equal(D.DEST.m05.mission.feat.beam, 1);
  assert.equal(D.DEST.m05.mission.feat.items, 1);
  assert.equal(D.DEST.m11.mission.capMs, 88000);
  assert.equal(D.DEST.m25.name.en, 'Red Dusk Settlement');
  assert.equal(D.DEST.m25.name.ko, '붉은 저녁 정착지');
  assert.equal(D.DEST.m25.fictional, true);
  assert.equal(D.DEST.m46.kind, 'finale');
  // 섹터 2 부터 기능 전부 켬
  for (const id of D.ORDER.slice(6)) assert.deepEqual(D.DEST[id].mission.feat, { fuel: 1, beam: 1, items: 1, sat: 1 }, id);
  // 섹터 1 은 50~66초
  for (const id of D.inSector(1)) assert.ok(D.DEST[id].mission.capMs >= 50000 && D.DEST[id].mission.capMs <= 66000, id);
  // 섹터 첫 미션 중 복합(al) 3곳 이상
  const firsts = D.SECTORS.map((s) => D.DEST[D.inSector(s.n)[0]]);
  assert.ok(firsts.filter((d) => d.mission.goal.t === 'al').length >= 3);
  // 목표 종류가 한 가지로 쏠리지 않음
  assert.ok(new Set(D.ORDER.map((id) => D.DEST[id].mission.goal.t)).size >= 8);
});

test('stars: three conditions, first is win, known kinds', () => {
  const KINDS = ['win', 'hearts', 'hits', 'graze', 'links', 'combo', 'fever', 'fuel'];
  for (const id of D.ORDER) {
    const s = D.DEST[id].stars;
    assert.equal(s.length, 3, id);
    assert.deepEqual(s[0], { t: 'win' }, id);
    for (const c of s) {
      assert.ok(KINDS.includes(c.t), id + ' ' + c.t);
      if (c.t !== 'win') assert.ok(typeof c.n === 'number' && c.n >= 0, id + ' n');
      if (c.t === 'fuel') assert.ok(c.n > 0 && c.n <= 1, id + ' fuel star');
      if (c.t === 'hearts') assert.ok(c.n <= D.DEST[id].mission.limits.hearts, id + ' hearts star reachable');
    }
  }
});

test('kinds, lean, colony/relay capacity, map positions', () => {
  const KIND = ['home', 'orbit', 'colony', 'wp', 'boss', 'finale'];
  const cc = D.ORDER.filter((id) => D.canColony(id));
  const rc = D.ORDER.filter((id) => D.canRelay(id));
  for (const id of D.ORDER) {
    const d = D.DEST[id];
    assert.ok(KIND.includes(d.kind), id);
    if (D.canColony(id)) assert.ok(['ice', 'foundry', 'obs'].includes(d.lean), id + ' lean');
    else assert.equal(d.lean, null, id + ' lean');
    assert.ok(d.xy[0] >= 14 && d.xy[0] <= 86 && d.xy[1] >= 8 && d.xy[1] <= 92, id + ' xy');
    if (d.kind === 'boss') assert.equal(d.mission.goal.t, 'bs');
  }
  // 47곳에서 거점 불가(home 5·boss 5·finale 1)가 11이라 relay 는 19 까지 간다 — 범위는 그 산수에 맞춤
  assert.ok(cc.length >= 14 && cc.length <= 18, 'colony-capable ' + cc.length);
  assert.ok(rc.length >= 12 && rc.length <= 20, 'relay-capable ' + rc.length);
  assert.equal(D.ORDER.filter((id) => D.DEST[id].kind === 'boss').length, 5);
  // 사람이 사는 곳은 약 25광년 안: 거점 가능한 곳은 m25(프록시마 b 쪽)까지, 그 뒤는 중계 기지뿐
  for (const id of D.ORDER.slice(25)) assert.ok(!D.canColony(id), id + ' far colony');
  // 각 섹터 안에서 y 가 플레이 순서대로 올라간다
  for (const s of D.SECTORS) {
    const ys = D.inSector(s.n).map((id) => D.DEST[id].xy[1]);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] > ys[i - 1], 'y order sector ' + s.n);
  }
});

test('needStars reachable from earlier sectors', () => {
  D.SECTORS.forEach((s) => {
    const earlier = D.ORDER.filter((id) => D.DEST[id].sec < s.n).length;
    assert.ok(earlier * 3 >= s.needStars, 'sector ' + s.n);
  });
});

test('texts: ko/en present and within length limits', () => {
  for (const id of D.ORDER) {
    const d = D.DEST[id];
    for (const f of ['name', 'brief', 'win']) {
      assert.ok(d[f].ko && d[f].en, id + ' ' + f);
    }
    assert.ok(len(d.brief.ko) <= 28, id + ' brief.ko ' + len(d.brief.ko));
    assert.ok(len(d.brief.en) <= 60, id + ' brief.en ' + len(d.brief.en));
    assert.ok(len(d.win.ko) <= 32, id + ' win.ko ' + len(d.win.ko));
    assert.ok(len(d.win.en) <= 60, id + ' win.en ' + len(d.win.en));
  }
  for (const s of D.SECTORS) {
    for (const f of ['name', 'open', 'close']) assert.ok(s[f].ko && s[f].en, 'sector ' + s.n + ' ' + f);
    assert.ok(len(s.open.ko) <= 40 && len(s.close.ko) <= 40, 'sector ' + s.n + ' line');
    assert.ok(len(s.open.en) <= 70 && len(s.close.en) <= 70, 'sector ' + s.n + ' en line');
  }
  assert.ok(D.STORY.barks.length === 10);
  D.STORY.barks.forEach((b) => { assert.ok(len(b.ko) <= 24, b.id); assert.ok(b.en); });
  assert.equal(D.STORY.pilot.win.length, 6);
  assert.equal(D.STORY.pilot.fail.length, 6);
  [...D.STORY.pilot.win, ...D.STORY.pilot.fail].forEach((l) => { assert.ok(l.ko && l.en); assert.ok(len(l.ko) <= 24); });
  D.STORY.bora.pod.concat(D.STORY.bora.away).forEach((l) => { assert.ok(l.ko && l.en); assert.ok(len(l.ko) <= 40); });
  // 보라는 느낌표를 쓰지 않는다 (사실 -> 다정함)
  D.STORY.bora.pod.concat(D.STORY.bora.away, D.STORY.bora.ready).forEach((l) => assert.ok(!/!/.test(l.ko + l.en)));
  // 실패 한마디는 '죽음'을 말하지 않는다
  D.STORY.pilot.fail.forEach((l) => assert.ok(!/죽|death|dead|die/i.test(l.ko + l.en)));
});

test('archive: 18-23 entries, grades, ko/en, limits, valid unlocks', () => {
  const A = D.ARCHIVE;
  assert.ok(A.length >= 18 && A.length <= 23, 'archive count ' + A.length);
  const seen = new Set();
  for (const e of A) {
    assert.ok(!seen.has(e.id)); seen.add(e.id);
    assert.ok(['A', 'B', 'C', 'D'].includes(e.grade), e.id);
    assert.ok(e.title.ko && e.title.en && e.body.ko && e.body.en, e.id);
    const lim = e.id === 'a22' ? [190, 340] : [170, 260];   // a22 는 SIEGE §12 의 문안 그대로(조금 더 길다)
    assert.ok(len(e.body.ko) <= lim[0], e.id + ' body.ko ' + len(e.body.ko));
    assert.ok(len(e.body.en) <= lim[1], e.id + ' body.en ' + len(e.body.en));
    if (e.unlock.dest) assert.ok(D.DEST[e.unlock.dest], e.id + ' unlock dest');
    else assert.ok(e.unlock.sec >= 1 && e.unlock.sec <= 8, e.id + ' unlock sec');
  }
  assert.equal(A[0].grade, 'D');            // 0번: 도약은 사변
  assert.match(A[0].body.en, /speculative/);
  assert.ok(A.some((e) => e.id === 'a05' && e.grade === 'C'));   // 증인 규칙 = 관례
  assert.ok(A.some((e) => /Pod Clause/.test(e.title.en)));
  // 사실 점검(물리 박사 검수용 핵심 숫자)
  const text = A.map((e) => e.body.ko + ' ' + e.body.en).join(' ');
  assert.match(text, /4\.2/);               // 프록시마 4.2광년
  assert.match(text, /550|16년|16 years/);
  assert.ok(!/메탄.*전기분해/.test(text) || /사바티에/.test(text));
});

test('blocs: 6 entries with fixed colours and shapes', () => {
  const B = D.BLOCS;
  assert.deepEqual(Object.keys(B).sort(), ['assembly', 'choir', 'commons', 'free', 'lantern', 'league']);
  const exp = { commons: ['#4DA3FF', 'circle'], league: ['#FF9A3C', 'triangle'], assembly: ['#7BE08A', 'square'],
    choir: ['#E070C0', 'hex'], free: ['#A8B4C8', 'diamond'], lantern: ['#3FD9C4', 'penta'] };
  for (const k of Object.keys(exp)) {
    assert.equal(B[k].id, k);
    assert.equal(B[k].hex, exp[k][0]);
    assert.equal(B[k].shape, exp[k][1]);
    assert.ok(B[k].name.ko && B[k].name.en && B[k].motto.ko && B[k].motto.en);
    assert.ok(B[k].say.win.ko && B[k].say.win.en && B[k].say.lose.ko && B[k].say.lose.en);
  }
  assert.equal(B.commons.name.en, 'Helio Commons');
  assert.equal(B.league.name.ko, '아펠리온 연맹');
  assert.equal(B.assembly.name.ko, '프록시마 의회');
  assert.equal(B.choir.name.en, 'Listening Choir');
  for (const k of Object.keys(B)) assert.ok(!/kuiper|trojan/i.test(B[k].id + B[k].name.ko + B[k].name.en));
});

test('economy constants and tech / buildings', () => {
  assert.equal(D.LEAN_OFF, 0.6);
  assert.deepEqual(D.FOUND, { base: 30, mult: 1.25 });
  assert.deepEqual(D.UP, { 2: { aly: 40 }, 3: { aly: 90 }, 4: { aly: 180, prp: 60 }, 5: { aly: 320, prp: 120 } });
  assert.deepEqual(D.REWARD.base(3), { aly: 46, prp: 22, dat: 5 });
  assert.equal(D.REWARD.starDat(2), 4);
  assert.equal(D.REWARD.replay, 0.35);
  assert.equal(D.REWARD.failMin, 0.05); assert.equal(D.REWARD.failSpan, 0.25); assert.equal(D.REWARD.daily, 1.5);
  assert.ok(D.REWARD.failMin + D.REWARD.failSpan < D.REWARD.replay);   // 일부러 지는 쪽이 다시 이기는 쪽보다 벌이가 좋으면 안 된다
  assert.deepEqual(D.EARTH, { pod: { aly: 30, prp: 12, dat: 2 }, perSector: 0.25, maxPods: 3, streakStep: 0.05, streakMax: 0.35 });
  assert.deepEqual(D.TECH.map((t) => [t.id, t.cost, t.sec]),
    [['hull', 10, 1], ['damp', 25, 1], ['tank', 25, 2], ['shield', 45, 3], ['spec', 40, 2], ['relay', 30, 1]]);
  assert.deepEqual(D.TECH.find((t) => t.id === 'shield').eff, { startItems: ['shield'] });
  D.TECH.forEach((t) => { assert.ok(t.name.ko && t.name.en && t.desc.ko && t.desc.en); assert.ok(len(t.desc.ko) <= 24, t.id); });
  assert.deepEqual([D.BUILD.ice.res, D.BUILD.ice.rate, D.BUILD.foundry.res, D.BUILD.foundry.rate, D.BUILD.obs.res, D.BUILD.obs.rate],
    ['prp', 8, 'aly', 6, 'dat', 3]);
  assert.deepEqual([D.BUILD.relay.res, D.BUILD.relay.rate, D.BUILD.relay.capH, D.BUILD.relay.bonus], [null, 0, 1, 0.02]);
  Object.values(D.BUILD).forEach((b) => { assert.ok(b.name.ko && b.name.en && b.desc.ko && b.desc.en); assert.ok(len(b.desc.ko) <= 24); });
});

test('fronts F1..F4', () => {
  assert.deepEqual(D.FRONTS.map((f) => f.id), ['F1', 'F2', 'F3', 'F4']);
  const RULES = ['NET', 'BUILD', 'KESSLER', 'LAG', 'DICE', 'UPKEEP'];
  const maps = ['m0', 'm1', 'm1', 'm2'];
  D.FRONTS.forEach((f, i) => {
    assert.equal(f.map, maps[i]);
    assert.ok(f.rounds >= 6 && f.rounds <= 8);
    assert.ok(f.seats.length >= 2 && f.seats[0].human === true);
    f.seats.slice(1).forEach((s) => { assert.ok(D.BLOCS[s.bloc]); assert.ok(s.bot === 1 || s.bot === 2); });
    f.rules.forEach((r) => assert.ok(RULES.includes(r), f.id + ' rule ' + r));
    assert.ok(f.name.ko && f.name.en && f.brief.ko && f.brief.en && f.toast.ko && f.toast.en);
    assert.equal(f.stars.length, 3);
    // 첫 별 = 통과 기준. 2인전은 승리, 4인전(F4)은 2위 안
    assert.deepEqual(f.stars[0], f.seats.length > 2 ? { t: 'top', n: 2 } : { t: 'win' });
    f.stars.forEach((c) => assert.ok(['win', 'top', 'rounds', 'hubs', 'norelaylost'].includes(c.t)));
    // 허브 별은 그 지도에 있는 허브 수 안에서만 딸 수 있다(30-rules.js MAPS: m0=3, m1=4, m2=4) — 5 로 적혀 있어 영영 못 따던 별이 있었다
    f.stars.forEach((c) => { if (c.t === 'hubs') assert.ok(c.n >= 2 && c.n <= { m0: 3, m1: 4, m2: 4 }[f.map], f.id + ' hubs ' + c.n); });
    f.stars.forEach((c) => { if (c.t === 'rounds') assert.ok(c.n < f.rounds, f.id + ' rounds ' + c.n); });
    assert.equal(f.reward.dat.length, 3);
    assert.ok(D.DEST[f.unlock.dest]);
    if (i > 0) assert.ok(f.rules.length >= D.FRONTS[i - 1].rules.length);   // 규칙은 한 층씩 쌓인다
  });
  assert.deepEqual(D.FRONTS.map((f) => f.unlock.dest), ['m03', 'm06', 'm11', 'm17']);
  assert.deepEqual(D.FRONTS[0].rules, []);
  assert.deepEqual(D.FRONTS[3].rules, ['NET', 'BUILD', 'KESSLER', 'DICE']);
});

test('banned words, years and franchise terms absent from every string', () => {
  const BAN = /federation|concord|centauri|meridian|starship|spacex|starlink|star trek|star wars|\bnasa\b|\bwarp\b/i;
  const bad = [];
  for (const [p, s] of strings({ ...D, scene: undefined })) {
    if (BAN.test(s)) bad.push(p + ': ' + s);
    if (/\b(19|20)\d{2}\b/.test(s)) bad.push('year in ' + p + ': ' + s);
    if (/\bdeath\b|\bdie[sd]?\b|죽|사망/i.test(s)) bad.push('death word in ' + p + ': ' + s);
  }
  assert.deepEqual(bad, []);
});

test('accessors: scene fallback without SZF_SCN, and with it', () => {
  const s = D.scene('s008');
  assert.ok(s && typeof s.i === 'string' && s.i.length === 6 && typeof s.l === 'number');
  assert.equal(D.thumb('s008'), '/assets/frontier/th/s008.webp?v=' + s.i);
  assert.equal(D.full('s008'), '/assets/tetris/stage/s008.webp?v=' + s.i);
  const D2 = load(() => { globalThis.SZF_SCN = { s008: { n: 'ORBITAL SUNRISE', f: 'sol', a: '#ff9a3c', b: '#102040', l: 0.31, i: 'abc123' } }; });
  assert.deepEqual(D2.scene('s008'), { n: 'ORBITAL SUNRISE', f: 'sol', a: '#ff9a3c', b: '#102040', l: 0.31, i: 'abc123' });
  assert.equal(D2.thumb('s008'), '/assets/frontier/th/s008.webp?v=abc123');
  assert.equal(D2.full('s008'), '/assets/tetris/stage/s008.webp?v=abc123');
  assert.doesNotThrow(() => D2.scene('s999'));
});

test('works when SZF already exists (keeps other members)', () => {
  const D3 = load(() => { globalThis.SZF = { V: 1, keep: 'me' }; });
  assert.equal(globalThis.SZF.keep, 'me');
  assert.equal(globalThis.SZF.V, 1);
  assert.equal(globalThis.SZF.data, D3);
  assert.equal(D3.ORDER.length, 47);
});


/* ───────── 성채 (SIEGE §2 · §12) ───────── */
const LANGS6 = ['ko', 'en', 'ja', 'zh', 'es', 'pt'];

test('KEEPS: k2..k5, one per sector 2..5, names in six languages, scenes reused from the sector backdrop', () => {
  assert.deepEqual(Object.keys(D.KEEPS), ['k2', 'k3', 'k4', 'k5']);
  const names = { k2: ['잿불', 'Cinder Keep'], k3: ['고리빛', 'Ringglow Keep'], k4: ['연무', 'Haze Keep'], k5: ['물결달', 'Tidemoon Keep'] };
  for (const id of Object.keys(D.KEEPS)) {
    const k = D.KEEPS[id];
    assert.equal(k.id, id); assert.equal(k.sec, +id.slice(1));
    assert.equal(k.name.ko, names[id][0]); assert.equal(k.name.en, names[id][1]);
    for (const lg of LANGS6) assert.ok(k.name[lg] && len(k.name[lg]) <= 24, id + ' ' + lg);
    assert.ok(ids.includes(k.scene), id + ' scene in bible');
    assert.equal(k.scene, D.SECTORS[k.sec - 1].scene, id + ' uses its sector backdrop');
    assert.ok(!(id in D.DEST));
    assert.ok(!/citadel|keepstar|fortizar|halo|성주|혈맹|수호탑|가호|관문/i.test(LANGS6.map((l) => k.name[l]).join(' ')));
  }
  assert.equal(Object.keys(D.DEST).length, 47);
  assert.throws(() => { D.KEEPS.k9 = {}; }, TypeError);
});

test('keep lines: takes / loses / holds for the four delegates, six languages, within length limits, no villain words', () => {
  for (const b of ['commons', 'league', 'assembly', 'choir']) {
    const K = D.BLOCS[b].keep;
    assert.ok(K, b);
    for (const f of ['takes', 'loses', 'holds']) {
      for (const lg of LANGS6) assert.ok(K[f][lg], b + ' ' + f + ' ' + lg);
      assert.ok(len(K[f].ko) <= 24, b + ' ' + f + ' ko ' + len(K[f].ko));
      assert.ok(len(K[f].en) <= 40, b + ' ' + f + ' en ' + len(K[f].en));
      assert.ok(!/점령|정복|격파|봉쇄|conquer|siege the|defeat|enemy|적|저쪽/.test(K[f].ko + K[f].en), b + ' ' + f);
    }
    for (const lg of LANGS6) assert.ok(D.BLOCS[b].welcome[lg], b + ' welcome ' + lg);
  }
  assert.equal(D.BLOCS.commons.keep.takes.en, 'Ours now. We keep it for everyone.');
  assert.equal(D.BLOCS.choir.keep.holds.ko, '아직 조용해. 잘 들려.');
  assert.equal(D.BLOCS.free.keep, undefined);
});

test('bloc cards read in one language: name and motto exist in all six languages', () => {
  for (const b of Object.keys(D.BLOCS)) for (const lg of LANGS6) {
    assert.ok(D.BLOCS[b].name[lg] && D.BLOCS[b].motto[lg], b + ' ' + lg);
    assert.ok(len(D.BLOCS[b].name[lg]) <= 24 && len(D.BLOCS[b].motto[lg]) <= 48, b + ' ' + lg);
  }
});

test('presets and Bora tally lines: six languages, neutral, no exclamation marks', () => {
  assert.deepEqual(D.PRESETS.map((p) => p.id), [0, 1, 2]);
  assert.equal(D.PRESETS[0].name.en, 'Static Veil'); assert.equal(D.PRESETS[1].name.ko, '먼 접근'); assert.equal(D.PRESETS[2].name.en, 'Crowded Lane');
  D.PRESETS.forEach((p) => LANGS6.forEach((lg) => assert.ok(p.name[lg])));
  assert.deepEqual(Object.keys(D.SIEGE_BORA).sort(), ['clock', 'gap', 'hide', 'judged', 'peace', 'score', 'siege']);
  for (const k of Object.keys(D.SIEGE_BORA)) {
    for (const lg of LANGS6) { assert.ok(D.SIEGE_BORA[k][lg], k + ' ' + lg); assert.ok(!/[!！]/.test(D.SIEGE_BORA[k][lg])); }
    assert.ok(len(D.SIEGE_BORA[k].ko) <= 30, k);
    // 같은 자리표만 쓴다
    const ph = (x) => (x.match(/\{\w+\}/g) || []).sort().join(',');
    for (const lg of LANGS6) assert.equal(ph(D.SIEGE_BORA[k][lg]), ph(D.SIEGE_BORA[k].ko), k + ' ' + lg);
  }
});

test('archive a22: the Keep, text as written in SIEGE §12, unlocked by m11, translated', () => {
  const a = D.ARCHIVE.find((e) => e.id === 'a22');
  assert.ok(a); assert.equal(a.grade, 'C'); assert.deepEqual(a.unlock, { dest: 'm11' });
  assert.equal(a.title.ko, '성채'); assert.equal(a.title.en, 'The Keep');
  assert.ok(a.body.ko.startsWith('구슬은 저마다 시각을 방송한다.') && a.body.ko.endsWith('잃는 건 선체뿐, 다친 사람은 없다.'));
  assert.ok(a.body.en.startsWith('Every bead broadcasts the time.') && a.body.en.endsWith('Only hulls are lost; nobody is hurt.'));
  for (const lg of LANGS6) assert.ok(a.title[lg] && a.body[lg], lg);
  assert.equal(D.ARCHIVE.slice(0, 22).every((e) => e.id !== 'a22'), true);
});

/* ───── 인수 검사 1라운드 — 문구 규칙(소스 검사) ───── */
const SRCDIR = path.join(HERE, 'src');
const rd = (f) => fs.readFileSync(path.join(SRCDIR, f), 'utf8');

test('siege hidden-numbers line names no clock time in any language', () => {
  const s = rd('20-data.js');
  const m = s.match(/hide: \{[^\n]*\}/);
  assert.ok(m, 'hide line');
  assert.ok(!/정오|noon|正午|mediod|meio-dia|\d:\d\d/.test(m[0]), m[0]);
});

test('war table: ja zh es pt carry every key the ko table has', () => {
  const s = rd('50-war.js');
  const start = s.indexOf('SZF.i18n.add({');
  const block = s.slice(start, s.indexOf('\n});', start));
  const langs = {};
  for (const lg of ['ko', 'en', 'ja', 'zh', 'es', 'pt']) {
    const i = block.indexOf('\n  ' + lg + ':{');
    assert.ok(i >= 0, lg);
    const j = block.indexOf('\n  }', i);
    langs[lg] = new Set([...block.slice(i, j).matchAll(/'(wr\.[\w.]+)':/g)].map((x) => x[1]));
  }
  for (const lg of ['en', 'ja', 'zh', 'es', 'pt']) {
    const miss = [...langs.ko].filter((k) => !langs[lg].has(k));
    assert.deepEqual(miss, [], lg + ' lacks ' + miss.join(','));
  }
  assert.ok(!/'wr\.title':'Link War'/.test(block.slice(block.indexOf('\n  es:{'))), 'es/pt title translated');
});

test('ko strings never use the 와(과) placeholder or a detached 를 after a quoted name', () => {
  for (const f of fs.readdirSync(SRCDIR).filter((x) => x.endsWith('.js'))) {
    const s = rd(f);
    assert.ok(!/\{\w+\}와\(과\)/.test(s), f + ' has 와(과)');
    assert.ok(!/’ 를 /.test(s), f + ' has detached 를');
  }
});
