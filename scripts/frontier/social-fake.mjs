/* 가짜 빛길 서버 — docs/spacez_frontier/SOCIAL.md §2 의 RPC 를 메모리에서 흉내 낸다. 시험·화면 검수 전용.
   쓰는 곳 두 가지
     1) node:   const fake = new FakeSocial(); relay.rpcMocks[name] = (args) => fake.call(args.__uid, name, args)   (relay 의 rpc 모의는 args 만 받는다 → 쪽에서 __uid 를 실어 보낸다)
     2) 페이지 안: 이 파일의 글을 읽어 맨 앞 `export ` 를 지우고 evaluate 한다(shot.mjs 단계 파일에서)
   오류는 실제 서버처럼 Error('szf:<코드>') 로 던진다(70-social 의 codeOf 가 읽는다). 서버 SQL 을 대신하지 않는다 — 한도·차단·정지의 일부만 흉내 낸다.
   2026-12-11 계약 맞춤: 기기마다 키(pks 최대 4, 새로 올린 순 · pk = pks[0]) · key_bad/key_limit/key_taken · szf_hs_peek(틀린 코드는 hs_accept 와 같은 계수 20번) · mail_box 의 thanks/thanks_left. */
export const UIDS = {
  me: '11111111-1111-4111-8111-111111111111',
  ann: '22222222-2222-4222-8222-222222222222',
  ben: '33333333-3333-4333-8333-333333333333',
  cho: '44444444-4444-4444-8444-444444444444',
  dan: '55555555-5555-4555-8555-555555555555',
  eve: '66666666-6666-4666-8666-666666666666'
};
export class FakeSocial {
  constructor(o = {}) {
    this.now = o.now || (() => Date.now());
    this.lagMs = o.lagMs === undefined ? 3000 : o.lagMs;           // 우편이 도착하는 데 걸리는 시간(시험용으로 짧게)
    this.on = o.on !== false;                                      // false 면 SQL 이 없는 서버처럼 PGRST202
    this.log = [];
    this.users = {};
    const base = [['me', '나', 'league', 0, 40, 2], ['ann', '에이', 'commons', 1, 61, 3], ['ben', 'Ben', 'assembly', 0, 12, 1], ['cho', '초', 'choir', 1, 90, 5], ['dan', 'ダン', 'league', 0, 7, 1], ['eve', 'Eve', 'commons', 1, 33, 2]];
    base.forEach(([k, nick, bloc, pilot, stars, sec]) => { this.users[UIDS[k]] = { uid: UIDS[k], nickname: nick, bloc, pilot, stars, sec, pks: [], relays: [] }; });
    this.thanksN = o.thanks === undefined ? 0 : o.thanks;          // 받을 수 있게 쌓인 감사
    this.thanksLeft = o.thanksLeft === undefined ? 10 : o.thanksLeft;   // 오늘 더 받을 수 있는 수
    this.fails = {};                                               // uid → 틀린 악수 코드 수(10분 창은 흉내 내지 않는다)
    this.newKeysToday = {};
    this.links = new Set();                                         // 'a|b' (a<b)
    this.codes = new Map();                                         // code → {from, to|null, exp}
    this.mail = []; this.mailId = 1; this.pods = {}; this.nextCode = 0;
    if (o.links) o.links.forEach((p) => this.links.add(this.key(UIDS[p[0]], UIDS[p[1]])));
  }
  key(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  err(c) { return Object.assign(new Error('szf:' + c), { code: 'P0001' }); }
  call(uid, name, args) {
    args = args || {};
    this.log.push({ uid, name, args });
    if (!this.on) throw Object.assign(new Error('Could not find the function public.' + name), { code: 'PGRST202' });
    const me = uid ? this.users[uid] : null;
    const need = () => { if (!me) throw Object.assign(new Error('permission denied'), { code: '42501' }); return me; };
    const f = this['rpc_' + name];
    if (!f) throw Object.assign(new Error('Could not find the function public.' + name), { code: 'PGRST202' });
    return f.call(this, need, me, args, uid);
  }
  rpc_szf_ping(need, me, a, uid) { return { v: 1, uid: me ? me.uid : null, day: 20000, week: 2857, season: 714, now_ms: this.now(), susp: false }; }
  rpc_szf_me_sync(need, me, a) { need(); me.pilot = a.pilot; me.stars = a.stars; me.sec = Math.max(me.sec, a.sec); me.relays = a.relays || []; return { uid: me.uid, bloc: me.bloc, next: null, eff_week: null, bloc_changed_season: null, pilot: me.pilot, sec: me.sec, stars: me.stars, relays: me.relays }; }
  rpc_szf_pledge(need, me, a) {
    need(); if (this.lockWeek && me.bloc && me.bloc !== a.bloc) return { ok: false, error: 'bloc_locked', unlock_week: this.lockWeek };
    const changed = !!(me.bloc && me.bloc !== a.bloc); me.bloc = a.bloc || me.bloc; return { ok: true, uid: me.uid, bloc: me.bloc, next: null, eff_week: null, changed, bloc_changed_season: null };
  }
  /* ----- 기기 키 ----- */
  static keyOk(pk) { return typeof pk === 'string' && /^[A-Za-z0-9_-]{86}[AEIMQUYcgkosw048]=?$/.test(pk); }
  _holder(pk) { const head = pk.slice(0, 87); return Object.values(this.users).find((u) => (u.pks || []).some((k) => k.slice(0, 87) === head)); }
  addKey(uid, pk) { const u = this.users[uid]; u.pks = [pk].concat(u.pks.filter((k) => k !== pk)).slice(0, 4); }       // 시험·검수용: 검사 없이 맨 앞에 더한다
  rpc_szf_key_set(need, me, a) {
    need();
    if (!FakeSocial.keyOk(a.p_pk)) throw this.err('key_bad');
    if (this.keyFail) throw this.err(this.keyFail);                 // 시험: 어느 이유로든 올리기를 거절시킨다
    const own = me.pks.indexOf(a.p_pk) >= 0;
    const holder = this._holder(a.p_pk);
    if (holder && holder.uid !== me.uid) throw this.err('key_taken');
    if (own) return { ok: true, n: me.pks.length };                  // 다시 올리기: 세지 않고 순서도 안 바꾼다
    const n = this.newKeysToday[me.uid] || 0;
    if (n >= 5) throw this.err('key_limit');
    this.newKeysToday[me.uid] = n + 1;
    this.addKey(me.uid, a.p_pk); me.keyCount = (me.keyCount || 0) + 1;
    return { ok: true, n: me.pks.length };
  }
  rpc_szf_names(need, me, a) { need(); return (a.uids || []).map((u) => this.users[u]).filter(Boolean).map((u) => ({ uid: u.uid, nickname: u.nickname, bloc: u.bloc, pilot: u.pilot, stars: u.stars, pk: u.pks[0] || null, pks: u.pks.slice() })); }
  rpc_szf_hs_offer(need, me, a) {
    need(); const to = a.p_to || null;
    if (to === me.uid) throw this.err('hs_self');
    const code = ('HS' + String(++this.nextCode).padStart(2, '0') + 'ABCD23').slice(0, 8);
    this.codes.set(code, { from: me.uid, to, exp: this.now() + 600000 });
    return { code, expires_at: new Date(this.now() + 600000).toISOString() };
  }
  /* 악수 받기·미리 보기가 같은 '틀린 코드' 계수를 쓴다(계정당 20번을 넘으면 맞는 코드도 rate) */
  _failLocked(uid) { if ((this.fails[uid] || 0) >= 20) throw this.err('rate'); }
  _failAdd(uid) { this.fails[uid] = (this.fails[uid] || 0) + 1; }
  _codeFor(me, code) { const c = this.codes.get(code); return (!c || c.exp < this.now() || (c.to && c.to !== me.uid) || (this.users[c.from] || {}).banned || (this.blockedBy && this.blockedBy.has(c.from + '>' + me.uid))) ? null : c; }
  rpc_szf_hs_accept(need, me, a) {
    need(); this._failLocked(me.uid); const c = this._codeFor(me, a.code);
    if (!c || c.from === me.uid) { this._failAdd(me.uid); return { ok: false, error: 'hs_bad' }; }
    this.links.add(this.key(c.from, me.uid));
    return { ok: true, uid: c.from, nickname: this.users[c.from].nickname };
  }
  rpc_szf_hs_peek(need, me, a) {
    need(); this._failLocked(me.uid);
    if (this.peekFail) throw this.err(this.peekFail);               // 시험: blocked · suspended · no_profile · rate …
    const c = this._codeFor(me, a.code);
    if (!c) { this._failAdd(me.uid); return { ok: false, error: 'hs_bad', reason: 'bad' }; }   // 틀림·만료·남에게 지정·정지·차단 모두 같은 답
    const o = this.users[c.from];
    return { ok: true, uid: o.uid, nickname: o.nickname, bloc: o.bloc || null, pilot: Number.isInteger(o.pilot) ? o.pilot : 0, mine: c.from === me.uid, linked: this.links.has(this.key(c.from, me.uid)) };
  }
  rpc_szf_links(need, me) {
    need();
    return [...this.links].map((k) => k.split('|')).filter((p) => p.includes(me.uid)).map((p) => this.users[p[0] === me.uid ? p[1] : p[0]])
      .map((u) => ({ uid: u.uid, nickname: u.nickname, bloc: u.bloc, pilot: u.pilot, stars: u.stars, sec: u.sec, relays: u.relays, pk: u.pks[0] || null, pks: u.pks.slice() }));
  }
  rpc_szf_unlink(need, me, a) { need(); this.links.delete(this.key(me.uid, a.uid)); return { ok: true }; }
  rpc_szf_mail_send(need, me, a) {
    need();
    if (!this.links.has(this.key(me.uid, a.to))) throw this.err('not_linked');
    if (a.kind === 'pod') { const k = me.uid + '|' + Math.floor(this.now() / 86400000); this.pods[k] = (this.pods[k] || 0) + 1; if (this.pods[k] > 3) throw this.err('pod_limit'); }
    const m = { id: this.mailId++, kind: a.kind, from: me.uid, to: a.to, phrase: a.phrase | 0, emote: a.emote | 0, sent_at: this.now(), deliver_at: this.now() + this.lagMs, opened: false };
    this.mail.push(m);
    return { id: m.id, deliver_at: new Date(m.deliver_at).toISOString() };
  }
  rpc_szf_mail_box(need, me) {
    need(); const t = this.now(); const mine = this.mail.filter((m) => m.to === me.uid && !m.opened);
    const iso = (x) => new Date(x).toISOString();
    return {
      arrived: mine.filter((m) => m.deliver_at <= t).map((m) => { const u = this.users[m.from]; return { id: m.id, kind: m.kind, uid: u.uid, nickname: u.nickname, bloc: u.bloc, pilot: u.pilot, phrase: m.phrase, emote: m.emote, sent_at: iso(m.sent_at), deliver_at: iso(m.deliver_at) }; }),
      transit: mine.filter((m) => m.deliver_at > t).map((m) => ({ sent_at: iso(m.sent_at), deliver_at: iso(m.deliver_at), sec: this.users[m.from].sec })),
      thanks: this.thanksN, thanks_left: this.thanksLeft
    };
  }
  rpc_szf_mail_open(need, me, a) {
    need(); const m = this.mail.find((x) => x.id === a.id && x.to === me.uid);
    if (!m || m.deliver_at > this.now()) throw this.err('no_mail');
    if (m.opened) throw this.err('opened');
    m.opened = true;
    return { kind: m.kind, reward: m.kind === 'pod' ? { prp: 120, aly: 60, dat: 20 } : { prp: 0, aly: 0, dat: 0 } };
  }
  /* ----- 빛길 흔적·세계·감사 (traces.test / 화면 검수용) ----- */
  _dest(dest) { this.dests = this.dests || {}; return (this.dests[dest] = this.dests[dest] || { clears: 0, first: null, beacons: [], acks: new Set() }); }
  seedDest(dest, o) {                                               // 화면 검수에서 한 목적지에 흔적을 깔아 둔다
    const d = this._dest(dest);
    d.clears = o.clears === undefined ? 12 : o.clears; d.first = o.first === undefined ? { nickname: this.users[UIDS.ann].nickname } : o.first;
    d.beacons = (o.beacons || []).map((b) => ({ id: this.beaconId = (this.beaconId || 0) + 1, uid: UIDS[b[0]], tpl: b[1], word: b[2], acks: b[3] || 0 }));
    return d;
  }
  rpc_szf_dest_view(need, me, a) {
    const d = this._dest(a.dest); const uid = me ? me.uid : null;
    return { clears: d.clears, first: d.first, beacons: d.beacons.map((b) => ({ id: b.id, nickname: this.users[b.uid].nickname, tpl: b.tpl, word: b.word, acks: b.acks, mine: b.uid === uid, acked: !!(uid && d.acks.has(b.id + '|' + uid)), linked: !!(uid && this.links.has(this.key(uid, b.uid))) })) };
  }
  rpc_szf_clear(need, me, a) {
    need(); const d = this._dest(a.dest); d.clears++; this.pts = this.pts || {};
    const add = this.ptsAdd === undefined ? 3 : this.ptsAdd; this.pts[me.uid] = (this.pts[me.uid] || 0) + add;
    return { clears: d.clears, pts_added: add, pts_today: this.pts[me.uid] };
  }
  rpc_szf_beacon_put(need, me, a) {
    need(); const d = this._dest(a.dest); d.beacons = d.beacons.filter((b) => b.uid !== me.uid);
    d.beacons.push({ id: this.beaconId = (this.beaconId || 0) + 1, uid: me.uid, tpl: a.tpl, word: a.word, acks: 0 }); return { ok: true };
  }
  rpc_szf_beacon_ack(need, me, a) {
    need(); for (const k of Object.keys(this.dests || {})) { const d = this.dests[k]; const b = d.beacons.find((x) => x.id === a.id); if (b) { if (b.uid === me.uid) throw this.err('self'); const key = b.id + '|' + me.uid; if (d.acks.has(key)) throw this.err('acked'); d.acks.add(key); b.acks++; return { ok: true }; } }
    throw this.err('no_beacon');
  }
  rpc_szf_thanks_claim(need, me) {
    need(); const n = Math.min(this.thanksN, this.thanksLeft);
    this.thanksN -= n; this.thanksLeft -= n; this.thanksClaims = (this.thanksClaims || 0) + 1;
    return { thanks: n, reward: { prp: 0, aly: 0, dat: n } };
  }
  rpc_szf_light(need, me, a) { need(); return { by: null }; }
  rpc_szf_season_claim(need, me, a) { need(); if (this.claimed) throw this.err('claimed'); this.claimed = true; return { pods: 2, won: true, winner: 'league', reward: { prp: 240, aly: 120, dat: 40 } }; }
  setWorld(w) { this.worldOverride = w; }
  rpc_szf_world() {
    if (this.worldOverride) return this.worldOverride;
    const blocs = ['commons', 'league', 'assembly', 'choir'];
    return { day: 20000, season: 714, days_left: 5, my: { bloc: 'league', pts_today: 2 }, held: { commons: 3, league: 2, assembly: 2, choir: 1 }, prev: null,
      secs: Array.from({ length: 8 }, (_, i) => ({ sec: i + 1, fresh: i < 5, day: i < 5 ? 20000 : 19999, owner: i % 3 === 2 ? null : blocs[i % 4], blocs: Object.fromEntries(blocs.map((b, j) => [b, { score: ((i + j) % 4) * 3, people: 2 }])) })) };
  }
}
