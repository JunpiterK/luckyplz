/* 스페이스-Z: 은하 개척 — 정거장 탭 (SZF.station · SZF.stationCore)
 * 규칙·서버 계약 = docs/spacez_frontier/SOCIAL.md §1.1~1.3 · §4, 서버 호출은 전부 SZF.social(70-social.js)을 지난다.
 * 앞부분(stationCore)은 DOM 없이 돈다 — 서명 문자열 · 받는 쪽 거름망 · 방 고르기 · 가명 · 방 컨트롤러. 시험은 node(station.test.mjs).
 * 뒷부분은 화면(탭 · 카드 · 사슬 · 우편함 · 세계 전선 띠 · ?hs= 초대).
 *
 * 약속
 *  - 정거장 탭이 화면에 떠 있는 동안만 실시간 채널에 붙는다(탭을 바꾸거나 페이지가 숨거나 비행이 시작되면 떠난다).
 *  - 방송은 이름을 싣지 않는다. 계정 사용자는 {k: 계정 id, t, s: 서명} — 받는 쪽이 서버에서 닉네임과 공개키를 찾아 검증한다.
 *    검증을 못 하면(손님·키 없음·서명 불일치·서버 SQL 꺼짐) 어떤 경우에도 '개척자-0412' 가명으로만 보인다. 이름은 방송에서 읽지 않는다.
 *  - '오프라인으로 표시'·'방해 금지'·상태를 읽을 수 없는 로그인 사용자는 구경만(방송 0건: 살아 있음·몸짓·악수·hi 모두).
 *  - 사람 사이의 자유 글 없음 — 몸짓 8가지(SZF.social.text.emotes)와 우편 문구 표뿐. */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  /* ═════════ 순수 부분 ═════════ */
  const LANGS = ['ko', 'en', 'ja', 'zh', 'es', 'pt'];
  const BLOCS = ['commons', 'league', 'assembly', 'choir'];
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const LIM = {
    maxBytes: 600, maxPeers: 24, roomCap: 16, rooms: 4, listenMs: 2500, hbMs: 12000, ttlMs: 30000, skewMs: 60000,
    rateN: 4, rateWinMs: 3000, emoteGapMs: 3000, replyGapMs: 2000, replyJitterMs: 1200, verifyN: 40, verifyPerUid: 8, slots: 24, showMax: 22, tombs: 200, tombsHard: 4000,
    looseSkewMs: 600000, lookN: 4, lookRepeat: 4, lookWinMs: 10000, dirMax: 256, dirPosMs: 300000, dirNegMs: 120000, byeMs: 300, refetchMs: 30000
  };
  const RESERVED_SLOTS = [20, 21];                       // 아래 가운데 두 칸 = 내 자리
  const GUEST = { ko: '개척자', en: 'Pioneer', ja: '開拓者', zh: '开拓者', es: 'Pionero', pt: 'Pioneiro' };   // 70-social.js 의 GUEST 와 같은 표(시험이 견준다)
  const EVENTS = ['hb', 'em', 'hs', 'hk', 'bye', 'hi', 'ch'];

  function fnv(str) {
    let h = 0x811c9dc5; const s = String(str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i) & 255; h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  const normLang = (l) => { l = String(l || '').toLowerCase().split(/[-_]/)[0]; return LANGS.indexOf(l) >= 0 ? l : 'en'; };
  /** 손님·검증 못 한 사용자의 가명 — 주장한 id 의 해시에서만 만든다(방송의 어떤 글자도 이름으로 쓰지 않는다) */
  function guestName(key, lang) { return GUEST[normLang(lang)] + '-' + String(fnv(key) % 10000).padStart(4, '0'); }

  /** 키 순서와 무관한 JSON(서명 문자열용) */
  function stable(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  }
  /** 서명하는 글: 사건 · 방 · 시각 · 보낸 계정 · 내용. 어느 하나라도 바뀌면 서명이 깨진다(다른 방·다른 시각·다른 계정 이름으로 옮겨 재생 불가) */
  function canon(ev, room, t, body, uid) { return 'szf-st2|' + ev + '|' + room + '|' + t + '|' + String(uid || '').toLowerCase() + '|' + stable(body || {}); }

  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function b64u(bytes) {
    let o = ''; let i = 0;
    for (; i + 2 < bytes.length; i += 3) { const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]; o += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63]; }
    if (i + 1 === bytes.length) { const n = bytes[i] << 16; o += B64[n >> 18] + B64[(n >> 12) & 63]; }
    else if (i + 2 === bytes.length) { const n = (bytes[i] << 16) | (bytes[i + 1] << 8); o += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63]; }
    return o;
  }
  function unb64u(s) {
    s = String(s || ''); if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
    const out = []; let acc = 0; let bits = 0;
    for (let i = 0; i < s.length; i++) { acc = (acc << 6) | B64.indexOf(s[i]); bits += 6; if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); acc &= (1 << bits) - 1; } }
    return Uint8Array.from(out);
  }
  const utf8 = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Uint8Array.from(unescape(encodeURIComponent(s)).split('').map((c) => c.charCodeAt(0))));
  const bytesLen = (s) => utf8(s).length;

  /** 방이 꽉 찼나(≥16) → 다음 방. 마지막 방(3번)에서는 머문다 */
  function nextRoom(idx, count, cap) { return (count >= (cap || LIM.roomCap) && idx < LIM.rooms - 1) ? idx + 1 : idx; }
  /** 사람 → 칸(해시). 이미 찬 칸·내 자리를 건너뛰며 한 칸씩 민다 */
  function slotOf(key, taken) {
    const used = new Set(taken || []); RESERVED_SLOTS.forEach((s) => used.add(s));
    let s = fnv('slot|' + key) % LIM.slots;
    for (let i = 0; i < LIM.slots; i++) { if (!used.has(s)) return s; s = (s + 1) % LIM.slots; }
    return -1;
  }

  /** 받은 내용(body) 거르기 — 알려진 칸만, 범위 안으로. 못 쓰면 null */
  function cleanBody(ev, b) {
    if (b === undefined || b === null) b = {};
    if (typeof b !== 'object' || Array.isArray(b)) return null;
    const int = (v, lo, hi) => { v = Math.floor(Number(v)); return (isFinite(v) && v >= lo && v <= hi) ? v : null; };
    if (ev === 'hb') {
      const p = int(b.p, 0, 63); const s = int(b.s, 0, 141);
      if (p === null || s === null) return null;
      return { p, b: BLOCS.indexOf(b.b) >= 0 ? b.b : '', s };
    }
    if (ev === 'em') { const n = int(b.n, 0, 7); return n === null ? null : { n }; }
    if (ev === 'hs') {
      const c = typeof b.c === 'string' ? b.c.toUpperCase() : '';
      if (!/^[A-Z0-9]{8}$/.test(c) || typeof b.to !== 'string' || !UUID_RE.test(b.to)) return null;
      return { c, to: b.to.toLowerCase() };
    }
    if (ev === 'hk') { return (typeof b.to === 'string' && UUID_RE.test(b.to)) ? { to: b.to.toLowerCase() } : null; }
    if (ev === 'ch') {                                                           // 도전장(72-traces): 짧은 영숫자·점 글자 하나 + 받는 사람. 내용 검증은 받는 쪽이 한 번 더 한다
      if (typeof b.ch !== 'string' || !/^[0-9a-z.]{10,120}$/.test(b.ch) || typeof b.to !== 'string' || !UUID_RE.test(b.to)) return null;
      return { ch: b.ch, to: b.to.toLowerCase() };
    }
    return {};
  }

  /* ----- 서명 (WebCrypto ECDSA P-256) ----- */
  function makeVerifier(subtle) {
    const cache = new Map();
    return async function verify(pk, text, sig) {
      try {
        if (!subtle || typeof pk !== 'string' || typeof sig !== 'string') return false;
        const raw = unb64u(pk); const sg = unb64u(sig);
        if (!raw || raw.length !== 65 || raw[0] !== 4 || !sg || sg.length !== 64) return false;
        let key = cache.get(pk);
        if (!key) {
          key = await subtle.importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
          if (cache.size > 64) cache.delete(cache.keys().next().value);
          cache.set(pk, key);
        }
        return !!(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sg, utf8(text)));
      } catch (e) { return false; }
    };
  }
  /** 서버가 아는 어느 사람의 서명 확인용 공개키 목록(기기마다 하나, 최대 4). 순서에 의미를 두지 않는다 — 어느 키로든 맞으면 된다 */
  function keysOf(rec) {
    const a = [];
    if (!rec || typeof rec !== 'object') return a;
    const add = (k) => { if (typeof k === 'string' && k.length >= 80 && k.length <= 90 && a.indexOf(k) < 0 && a.length < 4) a.push(k); };
    if (Array.isArray(rec.pks)) rec.pks.forEach(add);
    add(rec.pk);
    return a;
  }
  /** 이 기기의 키 쌍을 만들거나 저장소(IndexedDB)에서 꺼낸다. 못 하면 null → 손님으로 간다.
   *  store = {get(uid): Promise<pair|null>, put(pair, uid, {replace}): Promise<pair|void>} — 기기 키는 '계정마다' 따로다(한 브라우저를 두 계정이 나눠 써도 서로의 키를 올리지 않는다).
   *  put 이 이미 저장돼 있던 키를 돌려주면(다른 탭이 먼저 만든 경우) 그것을 쓴다. opt.fresh = 저장된 것을 버리고 새로 만든다 */
  async function openSigner(subtle, store, uid, opt) {
    try {
      if (!subtle || !store) return null;
      const fresh = !!(opt && opt.fresh);
      let kp = null;
      if (!fresh) { try { kp = await store.get(uid); } catch (e) { kp = null; } }
      if (!kp || !kp.privateKey || !kp.publicKey) {
        kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
        let kept = null;
        try { kept = await store.put(kp, uid, { replace: fresh }); } catch (e) { return null; }   // 저장 못 하면 다음 방문에 다른 키 → 매번 서버 키를 바꾸게 된다. 손님으로 둔다
        if (kept && kept.privateKey && kept.publicKey) kp = kept;
      }
      const pk = b64u(new Uint8Array(await subtle.exportKey('raw', kp.publicKey)));
      return { pk, sign: async (text) => b64u(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, utf8(text)))) };
    } catch (e) { return null; }
  }
  const KEY_RETRY = ['net', 'rate', 'off', 'login'];            // 이런 실패는 다음 접속 때 다시 해 본다(그 밖은 이번 페이지 동안 확정)
  /** 이 기기의 서명 키를 준비해 서버에 올린다. 결과 {sg, keyErr}.
   *  - 서버가 아는 내 키 목록(pks)에 이 기기 키가 없을 때만 올린다(다른 기기의 키는 건드리지 않는다)
   *  - key_taken(다른 계정이 쓰는 키 — 한 브라우저를 두 계정이 쓸 때): 이 계정의 새 키를 '딱 한 번' 만들어 저장하고 한 번 더 올린다. 그래도 안 되면 손님
   *  - key_limit(오늘 새 키 한도): 새 키를 또 만들지 않는다. 이번 페이지 동안 손님, 다음 접속에 다시
   *  - 결과는 계정별로 이 페이지 동안 기억한다(되풀이하지 않는다). 통신 실패는 기억하지 않는다.
   *  o = {uid, subtle, store, names(uids), keySet(pk), memo: Map} */
  async function deviceKey(o) {
    const uid = String(o.uid || '').toLowerCase();
    const memo = o.memo || new Map();
    if (memo.has(uid)) return memo.get(uid);
    const p = (async () => {
      let sg = await openSigner(o.subtle, o.store, uid);
      if (!sg) return { sg: null, keyErr: 'key_bad' };
      let rec = null;
      try { rec = (await o.names([uid]))[uid] || null; } catch (e) { return { sg: null, keyErr: 'net' }; }
      if (keysOf(rec).indexOf(sg.pk) >= 0) return { sg, keyErr: null };
      let r = await o.keySet(sg.pk);
      if (!r.ok && r.error === 'key_taken') {
        const sg2 = await openSigner(o.subtle, o.store, uid, { fresh: true });
        if (!sg2) return { sg: null, keyErr: 'key_taken' };
        sg = sg2; r = await o.keySet(sg.pk);
      }
      return r.ok ? { sg, keyErr: null } : { sg: null, keyErr: r.error || 'net' };
    })();
    memo.set(uid, p);
    const res = await p;
    if (res.keyErr && KEY_RETRY.indexOf(res.keyErr) >= 0 && memo.get(uid) === p) memo.delete(uid);
    return res;
  }

  /** ?hs=코드 초대 — 누가 건넨 초대인지 한 번 미리 보고(szf_hs_peek) 화면이 그릴 결과를 돌려준다.
   *  페이지를 열 때마다 미리 보기는 많아야 한 번이다(틀린 코드는 악수 받기와 같은 '틀린 코드 20번' 에 세어지므로 자동으로 다시 하지 않는다).
   *  D = {soc(), store(): sessionStorage 비슷한 것 | null, now()}
   *  결과 kind: skip(할 일 없음) · off(서버 SQL 없음 → 아무것도 그리지 않는다; why='net' 이면 연결 문제) · signin(로그인 안내) · card(누가 건넸는지 + 받기) · mine(내가 만든 초대 + 공유) · linked(이미 이어짐) · over(끝난 초대 — 모든 실패 이유 공통) · error(그 밖의 서버 오류) */
  const INV_KEY = 'szf_hs_pending';
  function createInvite(D) {
    let busy = false; let peeked = false;
    return {
      get peeked() { return peeked; },
      async resume() {
        if (busy || peeked) return { kind: 'skip' };
        const w = D.store(); if (!w) return { kind: 'skip' };
        let rec = null; try { rec = JSON.parse(w.getItem(INV_KEY) || 'null'); } catch (e) { rec = null; }
        if (!rec || !rec.c || D.now() - rec.t > 10 * 60000) { w.removeItem(INV_KEY); return { kind: 'skip' };  }     // 코드는 10분짜리
        busy = true;
        try {
          const s = D.soc();
          await s.ready();
          if (!s.on) { w.removeItem(INV_KEY); return { kind: 'off', why: s.offWhy }; }
          if (!s.me.uid) return { kind: 'signin', code: rec.c };                 // 코드는 남겨 둔다(로그인하고 같은 링크로 돌아온다)
          w.removeItem(INV_KEY); peeked = true;                                  // 한 번만 — 어떤 답이 와도 다시 묻지 않는다
          const r = await s.links.peek(rec.c);
          if (r.ok) return r.mine ? { kind: 'mine', code: rec.c } : (r.linked ? { kind: 'linked' } : { kind: 'card', code: rec.c, who: r });
          if (r.error === 'off') return { kind: 'off', why: 'sql' };
          if (r.error === 'login') return { kind: 'signin', code: rec.c };
          if (r.error === 'hs_bad') return { kind: 'over' };
          return { kind: 'error', error: r.error };
        } finally { busy = false; }
      }
    };
  }

  /* ═════════ 방 컨트롤러 (DOM 없음) ═════════
   * D = {
   *   rt: { join(topic, {onMsg, onState}) → Promise<{send(payload), leave()}> },
   *   now(), lang(), names(uids)→Promise<{uid:{nickname,bloc,pilot,stars,pk}}>, verify(pk,text,sig)→Promise<bool>,
   *   prepare()→Promise<{uid|null, guestId, sign|null, hidden:bool}>     접속 때 한 번(신원·상태)
   *   canSend()→bool      방송해도 되는 상태인가(숨김·방해 금지·상태 불명이면 false) — 방송할 때마다 읽는다
   *   me()→{pilot, bloc, stars}      내 겉모습(방송 내용)
   *   timers:{set,clear}, rnd(), limits?:{…LIM 일부 덮어쓰기(시험용 — URL 로는 못 바꾼다)}
   * } */
  function create(D) {
    const L = Object.assign({}, LIM, D.limits || {});
    const timers = D.timers || { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id) };
    const rnd = D.rnd || Math.random;
    const subs = new Set();
    const emit = (n, a) => { subs.forEach((f) => { try { f(n, a); } catch (e) { if (root.console) console.error(e); } }); };
    const S = {
      active: false, gen: 0, idx: 0, sector: 1, roomKey: '', topic: '', ch: null, id: { uid: null, guestId: '', sign: null, keyErr: null }, hidden: false,
      peers: new Map(), lastT: new Map(), rates: new Map(), chains: new Map(), sendT: 0, sendChain: Promise.resolve(), lastEmoteAt: 0,
      vWin: { t0: 0, n: 0, per: new Map() }, lookWin: { t0: 0, n: 0, r: 0 }, again: new Map(), dir: new Map(), keyOk: new Map(), lastReply: 0, replyTimer: null, hbTimer: null, sweepTimer: null, state: 'off', lastIdx: 0, stats: { dropped: 0 }
    };
    const myKey = () => (S.id.uid ? 'u:' + S.id.uid : 'g:' + S.id.guestId);
    const now = () => D.now();
    const sleep = (ms) => new Promise((res) => timers.set(res, ms));

    /* ----- 받기 ----- */
    function onRaw(p) {
      if (!S.active || !p || typeof p !== 'object') return;
      let txt; try { txt = JSON.stringify(p); } catch (e) { return; }
      if (bytesLen(txt) > L.maxBytes) { S.stats.dropped++; return; }          // 600바이트 넘으면 읽지도 않는다
      if (typeof p.e !== 'string' || EVENTS.indexOf(p.e) < 0 || p.r !== S.roomKey) return;
      if (typeof p.k !== 'string' || p.k.length < 4 || p.k.length > 40) return;
      if (typeof p.t !== 'number' || !isFinite(p.t)) return;
      if (p.e === 'hi') { onHi(); return; }
      // 같은 주장 id 의 메시지는 순서대로 처리한다(서명 확인이 비동기라 뒤바뀌면 단조 증가 규칙이 멀쩡한 메시지를 버린다)
      const ck = String(p.k);
      const prev = S.chains.get(ck) || Promise.resolve();
      const next = prev.then(() => process(p), () => process(p)).catch((e) => { if (root.console) console.error(e); });
      S.chains.set(ck, next);
      next.then(() => { if (S.chains.get(ck) === next) S.chains.delete(ck); });
    }
    function onHi() {
      if (!D.canSend() || S.replyTimer !== null || now() - S.lastReply < L.replyGapMs) return;
      S.replyTimer = timers.set(() => { S.replyTimer = null; S.lastReply = now(); sendHb().catch(() => {}); }, Math.floor(rnd() * L.replyJitterMs));
    }
    const skewMs = () => ((D.calibrated ? D.calibrated() : true) ? L.skewMs : L.looseSkewMs);   // 서버 시계를 못 잰 기기끼리는 넓게(시계가 몇 분 틀린 두 폰이 서로 못 보지 않게)
    /* 계정 사전: 방송이 주장한 id → 서버가 아는 사람(또는 '모름'). 모르는 id 를 물어보는 횟수에 한도를 둬서 가짜 id 폭주가 서버 조회 폭주가 되지 못하게 한다 */
    function dirGet(uid, t) {
      const e = S.dir.get(uid);
      if (!e) return undefined;
      if (t - e.t > (e.rec ? L.dirPosMs : L.dirNegMs)) { S.dir.delete(uid); return undefined; }
      return e.rec;
    }
    function dirPut(uid, rec, t) {
      S.dir.delete(uid); S.dir.set(uid, { rec, t });
      if (S.dir.size > L.dirMax) {
        let victim = null;
        for (const [k, v] of S.dir) { if (!v.rec) { victim = k; break; } }          // 모르는 id 부터 버린다(아는 사람은 쫓아내지 않는다)
        if (victim === null) victim = S.dir.keys().next().value;
        S.dir.delete(victim);
      }
    }
    /** 키 목록 중 하나로 서명이 맞으면 그 키를 돌려준다(없으면 ''). 지난번에 맞은 키를 먼저 써 본다 */
    async function verifyAny(uid, keys, text, sig) {
      const last = S.keyOk.get(uid);
      const order = (last && keys.indexOf(last) >= 0) ? [last].concat(keys.filter((k) => k !== last)) : keys;
      for (let i = 0; i < order.length; i++) {
        if (await D.verify(order[i], text, sig)) {
          S.keyOk.delete(uid); S.keyOk.set(uid, order[i]);
          if (S.keyOk.size > L.dirMax) S.keyOk.delete(S.keyOk.keys().next().value);
          return order[i];
        }
      }
      return '';
    }
    async function process(m) {
      const gen = S.gen;
      const t0 = now();
      if (Math.abs(m.t - t0) > skewMs()) { S.stats.dropped++; return; }          // 시계 ±60초 밖 = 재생이거나 엉터리
      const body = cleanBody(m.e, m.b);
      if (!body) { S.stats.dropped++; return; }
      let key = null; let verified = false; let info = null;
      const wantsId = m.g !== 1 && typeof m.s === 'string' && m.s.length >= 80 && m.s.length <= 90 && UUID_RE.test(m.k);
      if (wantsId) {
        const uid = m.k.toLowerCase();
        let rec = dirGet(uid, t0);
        if (rec === undefined) {                                                 // 처음 보는 id: 조회는 창마다 몇 번만(남은 한도가 없으면 손님으로 둔다 — 다음 방송 때 다시 시도)
          const lw = S.lookWin;
          if (t0 - lw.t0 > L.lookWinMs) { lw.t0 = t0; lw.n = 0; lw.r = 0; }
          // 한 번 보고 못 묻고 넘어간 id 가 다시 오면 '되풀이' 몫으로 묻는다(진짜 사람은 12초마다 다시 오고, 가짜 id 는 매번 새로 만들어야 한다)
          const rep = S.again.has(uid);
          if (rep ? lw.r < L.lookRepeat : lw.n < L.lookN) {
            if (rep) { lw.r++; S.again.delete(uid); } else lw.n++;
            try { rec = (await D.names([uid]))[uid] || null; } catch (e) { rec = null; }
            if (gen !== S.gen) return;
            dirPut(uid, rec, now());
          } else {                                                               // 한도 초과: 이 방송은 버린다(손님으로 세우면 진짜 사람이 '개척자-0000' 유령으로 겹쳐 보인다 · 가짜 id 가 명단을 채운다). 진짜는 12초 안에 다시 온다
            if (!rep) { S.again.set(uid, t0); if (S.again.size > 512) S.again.delete(S.again.keys().next().value); }
            S.stats.dropped++; return;
          }
        }
        const ks = keysOf(rec);
        if (ks.length) {
          const w = S.vWin;                                                      // 서명 확인 폭주 방어: 실제 계정에 대해서만 센다 — 가짜 id 가 진짜 방송의 몫을 먹지 못한다
          if (t0 - w.t0 > L.rateWinMs) { w.t0 = t0; w.n = 0; w.per.clear(); }
          const pu = (w.per.get(uid) || 0) + 1; w.per.set(uid, pu);
          if (++w.n > L.verifyN || pu > L.verifyPerUid) { S.stats.dropped++; return; }
          const text = canon(m.e, S.roomKey, m.t, m.b === undefined ? {} : m.b, uid);
          let hit = await verifyAny(uid, ks, text, m.s);
          if (gen !== S.gen) return;
          if (!hit) {
            // 기기를 바꿔 쓰는 사람(폰 → PC)은 새 키로 서명한다. 아는 기록이 30초보다 오래됐으면 이 사람 것만 한 번 새로 묻고(처음 보는 id 조회와 같은 한도 안에서) 다시 맞춰 본다.
            // 한도가 없거나 기록이 30초 안에 받은 것이면 묻지 않는다 — 서명이 틀린 방송은 그냥 손님으로 남는다
            const ent = S.dir.get(uid); const lw = S.lookWin; const tn = now();
            if (ent && ent.rec && tn - ent.t > L.refetchMs) {
              if (tn - lw.t0 > L.lookWinMs) { lw.t0 = tn; lw.n = 0; lw.r = 0; }
              if (lw.n < L.lookN) {
                lw.n++;
                let rec2 = null;
                try { rec2 = (await D.names([uid], { fresh: true }))[uid] || null; } catch (e) { rec2 = null; }
                if (gen !== S.gen) return;
                dirPut(uid, rec2, now());
                const ks2 = keysOf(rec2);
                if (ks2.some((k) => ks.indexOf(k) < 0)) {
                  hit = await verifyAny(uid, ks2, text, m.s);
                  if (gen !== S.gen) return;
                  if (hit) rec = rec2;
                }
              }
            }
          }
          if (hit) { verified = true; key = 'u:' + uid; info = rec; }
        }
      }
      if (!verified) key = 'g:' + m.k;                                           // 서명이 없거나 틀리면 주장한 id 가 무엇이든 손님
      if (key === myKey()) return;
      // t 는 사람마다 엄격히 증가해야 한다 — 같은 메시지 되풀이(재생)는 속도 몫도 쓰지 않고 버린다(재생으로 진짜 사람의 몫을 갉아먹지 못하게)
      const lt = S.lastT.get(key);
      if (lt !== undefined && m.t <= lt) { S.stats.dropped++; return; }
      // 사람당 3초에 4통까지(서명이 맞은 것만 사람으로 세므로, 남의 id 를 사칭한 위조는 그 사람의 몫을 쓰지 못한다)
      const r = S.rates.get(key) || [];
      const rc = r.filter((x) => t0 - x < L.rateWinMs);
      if (rc.length >= L.rateN) { S.stats.dropped++; S.rates.set(key, rc); return; }
      rc.push(t0); S.rates.set(key, rc);
      if (S.rates.size > 120) { S.rates.forEach((v, k) => { if (!v.length || t0 - v[v.length - 1] > L.rateWinMs) S.rates.delete(k); }); }
      S.lastT.delete(key); S.lastT.set(key, m.t);                                // 갱신하면 맨 뒤로(오래된 것이 앞)
      if (S.lastT.size > L.tombs) {                                              // 재생 방지 표시는 시간(sweep)으로만 지운다 — 가짜 손님 수백 명으로 진짜 사람의 표시를 밀어낼 수 없게, 넘치면 손님 것부터
        let victim = null;
        for (const k of S.lastT.keys()) { if (k !== key && k.charCodeAt(0) === 103) { victim = k; break; } }   // 'g'
        if (victim === null && S.lastT.size > L.tombsHard) { const first = S.lastT.keys().next().value; if (first !== key) victim = first; }
        if (victim !== null) S.lastT.delete(victim);
      }
      apply(m, body, key, verified, info);
    }
    function pubOf(peer) { return { key: peer.key, verified: peer.verified, uid: peer.uid, k: peer.k, name: peer.verified ? peer.nick : guestName(peer.k, D.lang()), nick: peer.nick, bloc: peer.bloc, pilot: peer.pilot, stars: peer.stars, slot: peer.slot, seen: peer.seen, first: peer.first }; }
    function apply(m, body, key, verified, info) {
      const t = now();
      let peer = S.peers.get(key);
      if (m.e === 'bye') { if (peer) { S.peers.delete(key); emit('peers'); } return; }
      if (m.e === 'hb') {
        if (!peer) {
          if (S.peers.size >= L.maxPeers) {
            let victim = null;
            if (verified) S.peers.forEach((p) => { if (!p.verified && (!victim || p.seen < victim.seen)) victim = p; });   // 손님이 자리를 다 채웠어도 검증된 사람은 들어온다
            if (!victim) { S.stats.dropped++; return; }
            S.peers.delete(victim.key);
          }
          const taken = []; S.peers.forEach((p) => taken.push(p.slot));
          peer = { key, verified, uid: verified ? key.slice(2) : null, k: m.k, nick: info ? String(info.nickname || '') : '', bloc: '', pilot: 0, stars: 0, slot: slotOf(key, taken), seen: t, first: t, emoteAt: 0 };
          S.peers.set(key, peer);
          if (D.canSend() && S.sendT) onHi();                                    // 새 얼굴이 보이면 한 번 나도 인사한다(그가 나를 곧 보게)
        }
        peer.verified = verified; peer.seen = t; peer.k = m.k;
        if (info) {                                                              // 검증된 사람의 연합·조종사·별은 서버 값이 먼저다
          peer.nick = String(info.nickname || '');
          peer.bloc = BLOCS.indexOf(info.bloc) >= 0 ? info.bloc : body.b;
          peer.pilot = Number.isInteger(info.pilot) ? info.pilot : body.p;
          peer.stars = Math.max(0, Math.min(141, Number.isFinite(Number(info.stars)) ? Math.floor(Number(info.stars)) : body.s));
        } else { peer.bloc = body.b; peer.pilot = body.p; peer.stars = body.s; }
        emit('peers');
        return;
      }
      if (m.e === 'em') {
        if (!peer) return;
        if (t - peer.emoteAt < L.emoteGapMs) { S.stats.dropped++; return; }     // 몸짓은 3초에 한 번(받는 쪽도 지킨다)
        peer.emoteAt = t; peer.seen = t;
        emit('emote', { key, n: body.n });
        return;
      }
      if (m.e === 'hs') {
        if (!verified || !S.id.uid || body.to !== S.id.uid) return;
        emit('hs', { key, uid: key.slice(2), name: info ? String(info.nickname || '') : '', code: body.c, bloc: info && info.bloc, pilot: info && info.pilot });
        return;
      }
      if (m.e === 'hk') {
        if (!verified || !S.id.uid || body.to !== S.id.uid) return;
        emit('hk', { key, uid: key.slice(2) });
        return;
      }
      if (m.e === 'ch') {
        if (!verified || !S.id.uid || body.to !== S.id.uid) return;
        emit('ch', { key, uid: key.slice(2), name: info ? String(info.nickname || '') : '', ch: body.ch, bloc: info && info.bloc, pilot: info && info.pilot });
      }
    }

    /* ----- 보내기 ----- */
    function post(ev, body) {
      const run = async () => {
        if (!S.ch || !S.active) return false;
        if (!D.canSend()) return false;
        const t = Math.max(now(), S.sendT + 1); S.sendT = t;
        const signed = !!(S.id.uid && S.id.sign);
        const m = { e: ev, r: S.roomKey, k: signed ? S.id.uid : S.id.guestId, t };
        if (body !== undefined) m.b = body;
        if (signed) m.s = await S.id.sign(canon(ev, S.roomKey, t, body === undefined ? {} : body, S.id.uid)); else m.g = 1;
        try { await S.ch.send(m); return true; } catch (e) { return false; }
      };
      const p = S.sendChain.then(run, run);
      S.sendChain = p.catch(() => {});
      return p;
    }
    function sendHb() { const me = D.me(); return post('hb', { p: me.pilot | 0, b: BLOCS.indexOf(me.bloc) >= 0 ? me.bloc : '', s: Math.max(0, Math.min(141, me.stars | 0)) }); }
    function sendEmote(n) {
      n = Math.floor(Number(n));
      if (!(n >= 0 && n < 8) || !D.canSend()) return false;
      const t = now();
      if (t - S.lastEmoteAt < L.emoteGapMs) return false;                        // 보내는 쪽도 3초에 한 번
      S.lastEmoteAt = t;
      post('em', { n }).catch(() => {});
      return true;
    }

    /* ----- 방 들어가기 / 나가기 ----- */
    function sweep() {
      const t = now(); let ch = false;
      S.peers.forEach((p, k) => { if (t - p.seen > L.ttlMs) { S.peers.delete(k); ch = true; } });
      const cut = t - skewMs() * 2;
      S.lastT.forEach((v, k) => { if (v < cut) S.lastT.delete(k); });
      if (ch) emit('peers');
    }
    function setState(s) { if (S.state !== s) { S.state = s; emit('state', s); } }
    async function start(sector, opt) {
      if (S.active) return;
      const gen = ++S.gen;
      S.active = true; S.sector = Math.max(1, Math.min(8, Math.floor(Number(sector)) || 1));
      setState('joining');
      let id;
      try { id = await D.prepare(); } catch (e) { id = { uid: null, guestId: 'g' + Math.floor(rnd() * 1e9).toString(36), sign: null, hidden: true }; }
      if (gen !== S.gen) return;
      S.id = { uid: id.uid || null, guestId: id.guestId, sign: id.sign || null, keyErr: id.keyErr || null };
      S.hidden = !!id.hidden;
      emit('ident', { signed: !!(S.id.uid && S.id.sign), hidden: S.hidden, keyErr: S.id.keyErr });
      let idx = Math.max(0, Math.min(L.rooms - 1, (opt && opt.room !== undefined) ? opt.room : S.lastIdx));
      for (;;) {
        S.idx = idx; S.roomKey = S.sector + '-' + idx; S.topic = 'szf-st-' + S.roomKey;
        S.peers.clear(); emit('peers');
        let ch = null;
        try { ch = await D.rt.join(S.topic, { onMsg: onRaw, onState: (s) => onChanState(s, gen) }); } catch (e) { ch = null; }
        if (gen !== S.gen) { if (ch) ch.leave(); return; }
        if (!ch) { setState('error'); retry(gen); return; }
        S.ch = ch;
        if (D.canSend()) post('hi').catch(() => {});                              // 보이지 않는 인사: 있는 사람들이 살아 있음 신호로 답한다(나는 아직 명단에 없다)
        await sleep(L.listenMs);
        if (gen !== S.gen) return;
        const nx = nextRoom(idx, S.peers.size, L.roomCap);
        if (nx === idx) break;
        const old = S.ch; S.ch = null; S.peers.clear();
        try { old.leave(); } catch (e) { /* 무시 */ }
        idx = nx;
      }
      S.lastIdx = idx;
      setState('on');
      emit('room', { sector: S.sector, room: idx });
      sendHb().catch(() => {});
      S.hbTimer = timers.set(function tick() {
        if (gen !== S.gen) return;
        if (D.canSend()) sendHb().catch(() => {});
        S.hbTimer = timers.set(tick, L.hbMs);
      }, L.hbMs);
      S.sweepTimer = timers.set(function tk() {
        if (gen !== S.gen) return;
        sweep();
        S.sweepTimer = timers.set(tk, L.sweepMs || 1000);
      }, L.sweepMs || 1000);
    }
    function onChanState(s, gen) {
      if (gen !== S.gen || !S.active) return;
      if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { setState('error'); retry(gen); }
    }
    function retry(gen) {
      timers.set(() => { if (gen !== S.gen || !S.active) return; const room = S.idx; stopInner(); start(S.sector, { room }).catch(() => {}); }, 3000);
    }
    function stopInner() {
      S.gen++; S.active = false;
      timers.clear(S.hbTimer); timers.clear(S.sweepTimer); timers.clear(S.replyTimer);
      S.hbTimer = S.sweepTimer = S.replyTimer = null;
    }
    /** 떠나는 인사(bye): 서명해 보내되 보내는 줄·상태에 걸리지 않는다 — 막힌 회선이 다음 접속을 붙잡지 못하게 */
    async function sendBye(ch, room, id) {
      const t = Math.max(now(), S.sendT + 1); S.sendT = t;
      const signed = !!(id.uid && id.sign);
      const m = { e: 'bye', r: room, k: signed ? id.uid : id.guestId, t, b: {} };
      if (signed) m.s = await id.sign(canon('bye', room, t, {}, id.uid)); else m.g = 1;
      await ch.send(m);
    }
    /** 즉시 '꺼짐'이 된다(active 가 곧바로 false) — 숨었다 바로 돌아와도 connect() 가 새로 붙는다. bye·leave 는 뒤에서 짧게(300ms) 기다린다 */
    async function stop() {
      if (!S.active && !S.ch) return;
      const ch = S.ch; const room = S.roomKey; const id = S.id; const wasActive = S.active;
      const byeP = (ch && wasActive && D.canSend()) ? sendBye(ch, room, id).catch(() => {}) : Promise.resolve();
      stopInner();
      S.ch = null; S.peers.clear(); S.chains.clear(); S.sendChain = Promise.resolve();
      setState('off'); emit('peers');
      if (ch) {
        await Promise.race([byeP, sleep(L.byeMs)]);
        try { await Promise.race([Promise.resolve(ch.leave()), sleep(L.byeMs * 4)]); } catch (e) { /* 무시 */ }
      }
    }

    return {
      on(f) { subs.add(f); return () => subs.delete(f); },
      start, stop, sendEmote, post, sendHb,
      list() { return Array.from(S.peers.values()).sort((a, b) => a.first - b.first).map(pubOf); },
      get(key) { const p = S.peers.get(key); return p ? pubOf(p) : null; },
      get state() { return S.state; }, get hidden() { return S.hidden; }, get idx() { return S.idx; }, get roomKey() { return S.roomKey; }, get topic() { return S.topic; },
      get signed() { return !!(S.id.uid && S.id.sign); }, get keyErr() { return S.id.keyErr; }, get uid() { return S.id.uid; }, get active() { return S.active; }, get stats() { return S.stats; },
      get cooldownLeft() { return Math.max(0, L.emoteGapMs - (now() - S.lastEmoteAt)); },
      _S: S
    };
  }

  SZF.stationCore = { LIM, BLOCS, EVENTS, RESERVED_SLOTS, fnv, guestName, stable, canon, b64u, unb64u, utf8, nextRoom, slotOf, cleanBody, makeVerifier, openSigner, keysOf, deviceKey, createInvite, create, UUID_RE };
  if (typeof document === 'undefined') { if (typeof module !== 'undefined' && module.exports) module.exports = SZF.stationCore; return; }

  /* ═════════ 화면 ═════════ */
  const ui = SZF.ui;
  if (!ui || !SZF.i18n) return;
  const D_ = document;
  const h = ui.h; const press = ui.press;
  const T = (k, v) => SZF.t(k, v);
  const L10 = (o) => SZF.L(o);
  const soc = () => SZF.social;
  const safe = (fn, d) => { try { return fn(); } catch (e) { if (root.console) console.error(e); return d; } };
  const icon = (n, s, c) => SZF.icon(n, s, c);

  const N = (ko, en, ja, zh, es, pt) => ({ ko, en, ja, zh, es, pt });
  const STR = {
    'sn.tab': N('정거장', 'Station', '宇宙駅', '驿站', 'Estación', 'Estação'),
    'sn.locked': N('첫 미션을 깨면 열려요', 'Clear the first mission', '最初のミッションで解放', '完成首个任务后解锁', 'Completa la primera misión', 'Conclua a primeira missão'),
    'sn.empty': N('아직 아무도 없어요', 'Nobody here yet', 'まだ誰もいません', '这里还没有人', 'Aún no hay nadie', 'Ninguém aqui ainda'),
    'sn.watch': N('숨김 상태 — 구경만', 'Hidden — watching only', '非表示中 — 見るだけ', '隐身中 — 仅围观', 'Oculto: solo mirar', 'Oculto: só olhando'),
    'sn.conn': N('연결 중…', 'Connecting…', '接続中…', '连接中…', 'Conectando…', 'Conectando…'),
    'sn.err': N('연결이 불안정해요', 'Connection is shaky', '接続が不安定です', '连接不稳定', 'Conexión inestable', 'Conexão instável'),
    'sn.invite': N('초대 링크', 'Invite link', '招待リンク', '邀请链接', 'Enlace de invitación', 'Link de convite'),
    'sn.invite.text': N('은하 개척에서 악수해요', 'Shake hands in Galaxy Frontier', '銀河開拓で握手しよう', '来银河开拓握手吧', 'Démonos la mano en Frontera Galáctica', 'Vamos dar um aperto de mão na Fronteira Galáctica'),
    'sn.invite.copied': N('링크를 복사했어요', 'Link copied', 'リンクをコピーしました', '链接已复制', 'Enlace copiado', 'Link copiado'),
    'sn.shake': N('악수', 'Handshake', '握手', '握手', 'Dar la mano', 'Aperto de mão'),
    'sn.shake.sent': N('악수를 건넸어요', 'Handshake offered', '握手を差し出しました', '已伸出手', 'Mano tendida', 'Mão estendida'),
    'sn.shake.ask': N('{n}님이 악수를 청해요', '{n} offers a handshake', '{n}さんから握手', '{n}想与你握手', '{n} te tiende la mano', '{n} estende a mão'),
    'sn.shake.linked': N('{n}님과 이어졌어요', 'Linked with {n}', '{n}とつながりました', '已与{n}相连', 'Enlazado con {n}', 'Ligado com {n}'),
    'sn.shake.already': N('이미 이어진 사이', 'Already linked', '接続済み', '已经相连', 'Ya enlazados', 'Já ligados'),
    'sn.shake.guest': N('계정이 없는 조종사예요', 'No account to link with', 'アカウントのない操縦士です', '该飞行员没有账号', 'Piloto sin cuenta', 'Piloto sem conta'),
    'sn.accept': N('받기', 'Accept', '受ける', '接受', 'Aceptar', 'Aceitar'),
    'sn.signin': N('로그인', 'Sign in', 'ログイン', '登录', 'Entrar', 'Entrar'),
    'sn.duel': N('대전 신청', 'Link War duel', '対戦申込', '发起对战', 'Duelo de enlaces', 'Duelo de elos'),
    'sn.duel.q': N('링크 워 방을 만들러 가요. 만든 뒤 초대 링크를 보내 주세요.', 'Go make a Link War room, then send the invite link.', 'リンクウォーの部屋を作りに行きます。招待リンクを送ってください。', '去创建链路战房间，然后发送邀请链接。', 'Crea una sala de Guerra de Enlaces y envía el enlace.', 'Crie uma sala de Guerra de Elos e envie o link.'),
    'sn.duel.go': N('방 만들러 가기', 'Make a room', '部屋を作る', '去创建房间', 'Crear sala', 'Criar sala'),
    'sn.stars': N('별 {n}', '{n} stars', '星 {n}', '{n} 颗星', '{n} estrellas', '{n} estrelas'),
    'sn.guest': N('손님', 'Guest', 'ゲスト', '访客', 'Invitado', 'Convidado'),
    'sn.chain': N('내 사슬', 'My chain', '私のチェーン', '我的链', 'Mi cadena', 'Minha corrente'),
    'sn.mail.arr': N('도착 {n}', 'Arrived {n}', '到着 {n}', '已到 {n}', 'Llegaron {n}', 'Chegaram {n}'),
    'sn.mail.tr': N('오는 빛 {n}', 'Inbound {n}', '届く光 {n}', '来光 {n}', 'En camino {n}', 'A caminho {n}'),
    'sn.cheer': N('응원 보내기', 'Send cheer', '応援を送る', '发送加油', 'Enviar ánimo', 'Enviar torcida'),
    'sn.pod': N('보급 포드 보내기', 'Send supply pod', '補給ポッドを送る', '发送补给舱', 'Enviar suministros', 'Enviar suprimentos'),
    'sn.pod.left': N('오늘 {n}개 남음', '{n} left today', '今日あと{n}個', '今天还剩{n}个', 'Quedan {n} hoy', 'Restam {n} hoje'),
    'sn.unlink': N('끊기', 'Unlink', 'リンク解除', '断开', 'Desenlazar', 'Desfazer elo'),
    'sn.unlink.q': N('{n}님과의 링크를 끊을까요?', 'Unlink from {n}?', '{n}とのリンクを解除しますか？', '断开与{n}的链接？', '¿Desenlazar de {n}?', 'Desfazer o elo com {n}?'),
    'sn.unlinked': N('링크를 끊었어요', 'Unlinked', 'リンクを解除しました', '已断开', 'Desenlazado', 'Elo desfeito'),
    'sn.send': N('보내기', 'Send', '送る', '发送', 'Enviar', 'Enviar'),
    'sn.pick': N('문구와 몸짓을 하나씩', 'Pick a phrase and a gesture', 'ひとこととジェスチャーを選ぶ', '选一句话和一个动作', 'Elige frase y gesto', 'Escolha frase e gesto'),
    'sn.open': N('열기', 'Open', '開ける', '打开', 'Abrir', 'Abrir'),
    'sn.ok': N('확인', 'OK', 'OK', '好的', 'Vale', 'OK'),
    'sn.podin': N('보급 포드가 도착했어요', 'A supply pod arrived', '補給ポッドが届きました', '补给舱到了', 'Llegó un paquete', 'Chegou um pacote'),
    'sn.world': N('오늘의 우세', 'Today’s lead', '今日の優勢', '今日领先', 'Ventaja hoy', 'Vantagem hoje'),
    'sn.thanks': N('감사 {n}', 'Thanks {n}', '感謝 {n}', '感谢 {n}', 'Gracias {n}', 'Gratidão {n}'),
    'sn.thanks.wait': N('내일 받을 수 있어요', 'You can collect more tomorrow', '明日また受け取れます', '明天可以继续领取', 'Mañana podrás recoger más', 'Amanhã você poderá receber mais'),
    'sn.inv.over': N('초대가 끝났어요', 'This invite has ended', '招待は終了しました', '邀请已结束', 'Esta invitación terminó', 'Este convite acabou'),
    'sn.inv.mine': N('내가 만든 초대예요', 'This is your own invite', '自分で作った招待です', '这是你自己创建的邀请', 'Es tu propia invitación', 'Este é o seu convite'),
    'sn.inv.linked': N('이미 이어져 있어요', 'Already linked', '接続済み', '已经相连', 'Ya estáis enlazados', 'Vocês já estão ligados'),
    'sn.report': N('신고', 'Report', '通報', '举报', 'Denunciar', 'Denunciar'),
    'sn.yday': N('어제', 'Prior', '昨日', '昨天', 'ayer', 'ontem'),
    'sn.me': N('나', 'Me', '私', '我', 'Yo', 'Eu'),
    'sn.invited': N('악수 초대가 도착했어요', 'A handshake invite arrived', '握手の招待が届きました', '收到握手邀请', 'Llegó una invitación', 'Chegou um convite'),
    'sn.off': N('지금은 쓸 수 없어요', 'Not available right now', '今は使えません', '目前无法使用', 'No disponible ahora', 'Indisponível agora'),
    'sn.cool': N('잠깐만요', 'One moment', '少し待って', '稍等一下', 'Un momento', 'Um momento'),
    'sn.close': N('닫기', 'Close', '閉じる', '关闭', 'Cerrar', 'Fechar'),
    'sn.mute': N('이번엔 무시', 'Ignore for now', '今回は無視', '本次忽略', 'Ignorar por ahora', 'Ignorar por ora'),
    'sn.muted': N('이번 접속 동안 무시해요', 'Ignoring until you leave', 'この接続の間は無視します', '本次连接期间已忽略', 'Ignorado hasta que salgas', 'Ignorado até você sair'),
    'sn.unmute': N('무시 풀기', 'Stop ignoring', '無視をやめる', '取消忽略', 'Dejar de ignorar', 'Parar de ignorar'),
    'sn.sectorlbl': N('섹터 {n}', 'Sector {n}', 'セクター{n}', '星区{n}', 'Sector {n}', 'Setor {n}')
  };
  (function reg() { const t = {}; LANGS.forEach((lg) => { t[lg] = {}; Object.keys(STR).forEach((k) => { t[lg][k] = STR[k][lg]; }); }); SZF.i18n.add(t); })();

  /* ----- 기본 환경 ----- */
  function loadScript(src) { return new Promise((res, rej) => { const s = D_.createElement('script'); s.src = src; s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error('load ' + src)); D_.head.appendChild(s); }); }
  function defaultRt() {
    let cp = null;
    const client = () => cp || (cp = (async () => {
      if (!root.supabase) await loadScript('/vendor/supabase.min.js');
      if (typeof root.getSupabase !== 'function') await loadScript('/js/supabase-config.js');
      return root.getSupabase();
    })().catch((e) => { cp = null; throw e; }));
    return {
      async join(topic, hd) {
        const sb = await client();
        const ch = sb.channel(topic, { config: { broadcast: { self: false, ack: false } } });
        ch.on('broadcast', { event: 'm' }, (msg) => { try { hd.onMsg(msg && msg.payload); } catch (e) { /* 무시 */ } });
        await new Promise((res, rej) => {
          let done = false; const to = setTimeout(() => { if (!done) { done = true; rej(new Error('subscribe timeout')); } }, 9000);
          ch.subscribe((s) => { if (hd.onState) hd.onState(s); if (s === 'SUBSCRIBED' && !done) { done = true; clearTimeout(to); res(); } else if ((s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') && !done) { done = true; clearTimeout(to); rej(new Error(s)); } });
        }).catch((e) => { Promise.resolve(sb.removeChannel(ch)).catch(() => {}); throw e; });
        return {
          send: (payload) => ch.send({ type: 'broadcast', event: 'm', payload }),
          leave: () => Promise.resolve(sb.removeChannel(ch)).catch(() => {})
        };
      }
    };
  }
  /* 기기 서명 키 저장소 — 계정 id → 키 쌍 표(최대 4개, 오래된 것부터 버린다)를 'map' 한 칸에 둔다. 한 브라우저를 두 계정이 나눠 써도 계정마다 자기 키를 쓴다.
     읽고-고치고-쓰기는 한 트랜잭션 안에서 해서 두 탭이 동시에 처음 열어도 키가 하나로 모인다. 옛 단일 칸 'kp' 는 처음 묻는 계정이 물려받는다 */
  function idbStore() {
    const open = () => new Promise((res, rej) => {
      if (!root.indexedDB) return rej(new Error('no idb'));
      const rq = root.indexedDB.open('szf-station', 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore('k'); };
      rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
    });
    const run = async (fn) => { const db = await open(); try { return await new Promise((res, rej) => { const t = db.transaction('k', 'readwrite'); const out = { v: null }; fn(t.objectStore('k'), out); t.oncomplete = () => res(out.v); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); } finally { try { db.close(); } catch (e) { /* 무시 */ } } };
    const MAXA = 4;
    return {
      get: (uid) => run((s, out) => {
        const rq = s.get('map');
        rq.onsuccess = () => {
          let m = Array.isArray(rq.result) ? rq.result.slice() : [];
          const hit = m.find((x) => x && x.uid === uid);
          if (hit) { out.v = hit.kp; return; }
          const rl = s.get('kp');                                                  // 옛 판(계정 구분 없는 한 칸)
          rl.onsuccess = () => {
            if (!rl.result) return;
            out.v = rl.result; m.push({ uid, kp: rl.result, at: Date.now() });
            while (m.length > MAXA) m.shift();
            s.put(m, 'map'); s.delete('kp');
          };
        };
      }),
      put: (kp, uid, o) => run((s, out) => {
        out.v = kp;
        const rq = s.get('map');
        rq.onsuccess = () => {
          let m = Array.isArray(rq.result) ? rq.result.slice() : [];
          const hit = m.find((x) => x && x.uid === uid);
          if (hit && !(o && o.replace)) { out.v = hit.kp; return; }                // 다른 탭이 먼저 저장했다 — 그 키를 쓴다
          m = m.filter((x) => !(x && x.uid === uid)); m.push({ uid, kp, at: Date.now() });
          while (m.length > MAXA) m.shift();
          s.put(m, 'map');
        };
      })
    };
  }
  function authHint() {
    try { const l = root.localStorage; for (let i = 0; i < l.length; i++) { const k = l.key(i); if (k && /^sb-.*-auth-token$/.test(k)) return true; } } catch (e) { /* 무시 */ }
    return false;
  }
  function loggedIn() { const s = soc(); return !!(s && s.me && s.me.uid) || authHint(); }
  /* 사이트 상태: 'guest'(로그인 흔적 없음) · 'online' · 'hidden'(오프라인으로 표시·방해 금지·읽을 수 없음).
     LpPresence 규칙 그대로 — 로그인했는데 내 상태를 못 읽으면 숨김으로 친다 */
  function presenceNow() {
    if (!loggedIn()) return 'guest';
    const P = root.LpPresence;
    if (!P || typeof P.getMyStatus !== 'function') return 'hidden';
    try {
      if (P.hiddenNow && P.hiddenNow()) return 'hidden';
      if (P.isStatusKnown && !P.isStatusKnown()) return 'hidden';
      return P.getMyStatus() === 'online' ? 'online' : 'hidden';
    } catch (e) { return 'hidden'; }
  }
  async function presenceWait() {
    if (!loggedIn()) return 'guest';
    for (let i = 0; i < 25 && !root.LpPresence; i++) { try { if (i === 0 && root.lpGameSocialReady) root.lpGameSocialReady().catch(() => {}); } catch (e) { /* 무시 */ } await new Promise((r) => setTimeout(r, 200)); }
    try { if (root.LpPresence && root.LpPresence.isHidden) await root.LpPresence.isHidden(); } catch (e) { return 'hidden'; }
    return presenceNow();
  }
  /* 손님의 방송 id = 이번 접속(탭) 한정 무작위 값. 기기를 따라다니며 알아볼 수 없게 localStorage 에 두지 않는다 */
  function guestDeviceId() {
    try { let v = root.sessionStorage.getItem('szf_st_dev'); if (!v || !/^[0-9a-f]{16}$/.test(v)) { v = Array.from(root.crypto.getRandomValues(new Uint8Array(8))).map((b) => ('0' + b.toString(16)).slice(-2)).join(''); root.sessionStorage.setItem('szf_st_dev', v); } return v; } catch (e) { return Math.floor(Math.random() * 1e16).toString(16).padStart(16, '0').slice(0, 16); }
  }
  const pilotIdOf = (idx) => { const P = (SZF.cast && SZF.cast.PILOTS) || ['kai']; return P[((idx | 0) % P.length + P.length) % P.length]; };
  const pilotIdx = () => { const P = (SZF.cast && SZF.cast.PILOTS) || []; return Math.max(0, P.indexOf(ui.pilotId())); };
  const myBloc = () => safe(() => SZF.econ.bloc(), null) || null;
  const myStars = () => safe(() => SZF.econ.totalStars(), 0) | 0;
  const mySector = () => safe(() => Math.max(1, Math.min(8, SZF.save.get().sec.open | 0)), 1);

  const station = SZF.station = {
    /** 시험·검수용 덮어쓰기(코드로만 — 주소 값으로는 못 바꾼다). 방을 만들기 전에 넣는다 */
    deps: {},
    /** 사람 카드의 추가 단추: 함수 (ctx) => HTMLElement | null, ctx = {peer, close}. 도전장(다음 담당)이 여기에 단추를 단다 */
    extras: [],
    /** 탭 안 칸 채우기(72-traces): slots.world = (host, {world, mySec}) → 세계 전선 띠를 host 에 그린다. 없으면 아래 기본 띠 */
    slots: {},
    ctl: null, view: null
  };
  station.notice = (o) => notice(o);

  /* 컨트롤러 만들기(처음 정거장을 열 때 한 번) */
  function makeCtl() {
    const ov = station.deps || {};
    const keyStore = idbStore(); const keyMemo = new Map();
    const verify = makeVerifier(root.crypto && root.crypto.subtle);
    const D = Object.assign({
      rt: defaultRt(),
      now: () => Date.now() + ((soc() && soc().me && soc().me.skew) || 0),
      lang: () => SZF.lang,
      names: (u, o) => (soc() ? soc().names(u, o) : Promise.resolve({})),
      verify,
      calibrated: () => { const m = soc() && soc().me; return !!(m && m.nowMs !== null && m.nowMs !== undefined); },
      prepare: async () => {
        const gid = guestDeviceId();
        const pres = await presenceWait();
        let uid = null;
        try { await soc().ready(); if (soc().on) uid = soc().me.uid || null; } catch (e) { uid = null; }
        // 기기 키는 계정마다 하나. 서버가 아는 내 키 목록(pks)에 없을 때만 올리고, 다른 기기의 키는 건드리지 않는다(deviceKey)
        let sg = null; let keyErr = null;
        if (uid) {
          const kr = await deviceKey({ uid, subtle: root.crypto && root.crypto.subtle, store: keyStore, memo: keyMemo,
            names: (u) => soc().names(u), keySet: (pk) => soc().keySet(pk) });
          sg = kr.sg; keyErr = kr.keyErr;
        }
        // 서버가 이 기기의 키를 받아 주지 않았으면(하루 새 키 한도·다른 계정의 키·통신 실패) 서명해도 받는 쪽이 못 믿는다 — 서명한 척하지 않고 손님으로 선다
        const ok = !!(uid && sg && !keyErr);
        return { uid: ok ? uid : null, guestId: gid, sign: ok ? sg.sign : null, hidden: pres === 'hidden', keyErr };
      },
      canSend: () => presenceNow() !== 'hidden',
      me: () => ({ pilot: pilotIdx(), bloc: myBloc(), stars: myStars() })
    }, ov);
    return create(D);
  }
  const ctl = () => station.ctl || (station.ctl = makeCtl());

  /* ═════════ 연결 시점 ═════════ */
  const flightHost = () => ui.hosts.flight;
  function wanted() {
    return ui.tabs.current() === 'station' && !D_.hidden && !!station.view && !(flightHost() && !flightHost().hidden) && !isLocked();
  }
  function isLocked() { return safe(() => SZF.econ.stars('m01') <= 0, false); }
  function connect() { if (!wanted()) return; const c = ctl(); if (c.active) return; c.start(mySector()).catch((e) => console.error(e)); }
  function disconnect() { if (station.ctl) station.ctl.stop().catch(() => {}); }
  D_.addEventListener('visibilitychange', () => { if (D_.hidden) disconnect(); else connect(); });
  root.addEventListener('pagehide', () => disconnect());
  /* 비행 층이 뜨면 방을 떠난다. 층은 ui.mount() 뒤에 생기므로 처음 화면을 그릴 때 한 번 붙인다(모듈이 읽힐 때는 아직 없다) */
  let flightObs = null;
  function watchFlight() {
    const f = flightHost();
    if (flightObs || !f || !root.MutationObserver) return;
    flightObs = new MutationObserver(() => { const fh = flightHost(); if (fh && !fh.hidden) disconnect(); else connect(); });
    flightObs.observe(f, { attributes: true, attributeFilter: ['hidden'] });
  }

  /* ═════════ 작은 화면 조각 ═════════ */
  const blocHex = (b) => safe(() => SZF.blocHex(b), '#9AA6B8') || '#9AA6B8';
  const blocName = (b) => { const B = safe(() => SZF.data.BLOCS[b]); return B ? L10(B.name) : ''; };
  function faceFor(p, size) {            // p = {verified, pilot, bloc}: 검증된 사람은 조종사 얼굴, 손님은 연합 색 헬멧
    const hex = blocHex(p.bloc);
    const who = p.verified ? pilotIdOf(p.pilot) : (SZF.cast ? SZF.cast.avatarOf(p.bloc) : 'a-guest');
    return ui.face(who, 'smile', size, { head: true, ring: hex });
  }
  function toast(text, ic) { ui.toast({ icon: ic || 'info', text, ms: 2200 }); }
  const errText = (c) => (soc() ? soc().err.text(c) : T('sn.off'));
  function loginUrl(code) { return '/auth/?return=' + encodeURIComponent('/games/frontier/' + (code ? '?hs=' + encodeURIComponent(code) : '')); }

  /* 가벼운 안내 카드(모달 아님) — 악수 받기 · 도전장 · 로그인 안내. 한 번에 한 장만 뜬다.
     남이 보낸 것(악수·도전장)은 claim() 을 먼저 지난다: 이번 접속 동안 무시한 사람은 막고, 같은 사람의 같은 종류는 30초에 한 번, 떠 있는 카드가 있으면 새로 오는 남의 것은 버린다(악수는 도전장보다 먼저) */
  let noteEl = null; let noteT = 0; let noteKind = '';
  const IGN = new Set();                                         // 이번 접속 동안 무시하는 방송 key('u:<id>' · 'g:<id>')
  const GAP = new Map();                                         // 'kind|key' → 마지막으로 받아 준 시각
  function claim(kind, key) {
    if (IGN.has(key)) return false;
    const t = Date.now(); const gk = kind + '|' + key;
    if (t - (GAP.get(gk) || 0) < 30000) return false;
    if (noteEl && noteEl.isConnected && noteKind && !(kind === 'hs' && noteKind !== 'hs')) return false;
    GAP.set(gk, t);
    if (GAP.size > 200) { const f = GAP.keys().next().value; GAP.delete(f); }
    return true;
  }
  function notice(o) {
    if (noteEl) { noteEl.remove(); noteEl = null; }
    clearTimeout(noteT);
    const el = noteEl = h('div', { class: 'szf-sn-note' + (o.cls ? ' ' + o.cls : ''), role: 'status' });
    noteKind = o.kind || '';
    if (o.face) el.append(o.face);
    else if (o.icon) el.append(h('span', { class: 'ic', html: icon(o.icon, 22) }));
    el.append(h('span', { class: 'tx szf-grow', text: o.text }));
    (o.btns || []).forEach((b) => { const bt = h('button', { class: 'szf-btn' + (b.pri ? ' pri' : ''), text: b.text, press: () => { if (bt.disabled) return; let rv; try { rv = b.fn(); } catch (e) { rv = null; } if (rv && typeof rv.then === 'function') { bt.disabled = true; rv.then((v) => { bt.disabled = false; if (v !== 'retry') closeNote(el); }, () => { bt.disabled = false; closeNote(el); }); } else closeNote(el); } }); el.append(bt); });
    el.append(h('button', { class: 'szf-ib x', 'aria-label': T('sn.close'), html: icon('close', 18), press: () => closeNote(el) }));
    ui.hosts.over.append(el);
    noteT = setTimeout(() => closeNote(el), o.ms || 20000);
    return el;
  }
  function closeNote(el) { if (el && el.isConnected) { el.classList.add('out'); setTimeout(() => el.remove(), 220); } if (noteEl === el) { noteEl = null; noteKind = ''; } }
  function loginHint(code) {
    notice({ cls: 'lg', icon: 'lock', text: errText('login'), btns: [{ text: T('sn.signin'), pri: true, fn: () => { try { location.href = loginUrl(code); } catch (e) { /* 무시 */ } } }] });
  }

  /* 악수 연출: 두 얼굴이 가운데로 모이고, 구슬이 켜진다 */
  function shakeFx(otherFace, label) {
    const host = ui.hosts.over;
    const fx = h('div', { class: 'szf-sn-fx' });
    const me = ui.face(ui.pilotId(), 'happy', 76, { head: true, ring: ui.blocHex() });
    me.classList.add('l'); otherFace.classList.add('r');
    fx.append(me, otherFace,
      h('div', { class: 'bead', html: icon('shake', 40) }),
      h('div', { class: 'lb', text: label || '' }));
    host.append(fx);
    safe(() => SZF.audio && SZF.audio.sfx && SZF.audio.sfx('star2'));
    setTimeout(() => { fx.classList.add('out'); setTimeout(() => fx.remove(), 300); }, ui.calm ? 900 : 2100);
  }

  /* ═════════ 사슬 · 우편 · 세계 전선 (서버가 켜져 있고 로그인했을 때만 그린다) ═════════ */
  const SOC = { links: [], box: { arrived: [], transit: [] }, world: null, at: 0 };
  async function loadSocial(fresh) {
    const s = soc(); if (!s) return;
    try {
      await s.ready();
      if (!s.on) { SOC.links = []; SOC.box = { arrived: [], transit: [] }; SOC.world = null; paintSocial(); queuePaint(); return; }
      s.sync().catch(() => {});                              // 연합·키를 서버와 맞춘다(서버가 기준 — 70-social 이 social:bloc 로 기기에 반영)
      const w = s.world.get({ fresh: !!fresh }).catch(() => null);
      if (s.me.uid) {
        const [l, b] = await Promise.all([s.links.list({ fresh: !!fresh }), s.mail.box({ fresh: !!fresh })]);
        SOC.links = l || []; SOC.box = b || SOC.box;
      } else { SOC.links = []; SOC.box = { arrived: [], transit: [] }; }
      SOC.world = await w;
    } catch (e) { /* 조용히 */ }
    SOC.at = Date.now();
    paintSocial(); queuePaint();
  }

  /* ═════════ 탭 화면 ═════════ */
  const V = { room: null, els: new Map(), social: null, tick: null, bub: new Map(), raf: 0 };
  const ROW_TOP = 52; const ROW_H = 68;

  function scenePic() {
    return safe(() => { const sec = SZF.data.SECTORS[mySector() - 1]; return sec ? SZF.data.full(sec.scene) : ''; }, '');
  }
  function sectorName() { return safe(() => L10(SZF.data.SECTORS[mySector() - 1].name), '') || T('sn.sectorlbl', { n: mySector() }); }

  function render(host) {
    watchFlight();
    const room = h('section', { class: 'szf-sn-room' });
    const pic = scenePic();
    const bg = h('div', { class: 'bg', style: pic ? { backgroundImage: 'url(' + pic + ')' } : {} });
    const head = h('div', { class: 'hd' },
      h('span', { class: 'szf-chip sec', html: icon('station', 15) + '<b class="nm"></b>' }),
      h('span', { class: 'szf-chip cnt', html: icon('users', 14) + '<b class="szf-num n">0</b>' }),
      h('span', { class: 'szf-grow' }));
    head.querySelector('.nm').textContent = sectorName();
    const thx = h('button', { class: 'szf-chip thx', hidden: true, html: icon('heart', 14) + '<b class="szf-num"></b><i class="szf-num n" aria-hidden="true"></i>' });
    press(thx, () => claimThanks());
    head.insertBefore(thx, head.querySelector('.szf-grow'));
    const invite = h('button', { class: 'szf-ib inv', 'aria-label': T('sn.invite'), html: icon('share', 22), press: () => inviteLink() });
    head.append(invite);
    const watch = h('div', { class: 'szf-chip watch', hidden: true, html: icon('eyeoff', 14) + '<span></span>' });
    watch.querySelector('span').textContent = T('sn.watch');
    const conn = h('div', { class: 'szf-chip conn', hidden: true, html: '<span></span>' });
    const layer = h('div', { class: 'ps' });
    const empty = h('div', { class: 'em', hidden: true },
      h('p', { text: T('sn.empty') }),
      h('button', { class: 'szf-btn pri', html: icon('share', 20) + '<span></span>', press: () => inviteLink() }));
    empty.querySelector('.szf-btn span').textContent = T('sn.invite');
    const me = h('button', { class: 'me', 'aria-label': T('sn.me'), press: () => tryEmote(0) });
    me.append(h('span', { class: 'fc' }, ui.face(ui.pilotId(), 'smile', 62, { head: true, ring: ui.blocHex() })),
      h('span', { class: 'nm', text: T('sn.me') }));
    const bar = h('div', { class: 'bar', role: 'group' });
    for (let i = 0; i < 8; i++) {
      const b = h('button', { class: 'e', 'data-n': i, 'aria-label': soc() ? soc().text.emote(i) : String(i), html: icon('em' + i, 24), press: () => tryEmote(i) });
      bar.append(b);
    }
    room.append(bg, h('div', { class: 'shade' }), head, watch, conn, layer, empty, me, bar);
    const sw = h('div', { class: 'szf-sn-soc' });
    host.append(room, sw);
    V.room = { el: room, layer, head, invite, thx, watch, conn, empty, me, bar, cnt: head.querySelector('.n') };
    V.social = sw; V.els = new Map(); V.bub = new Map();
    station.view = V.room;
    paintRoom(); paintSocial();
  }

  /* ----- 감사 칩: 받을 감사가 있을 때만 · 누르면 한 번 받는다 · 오늘 받을 수 있는 몫이 0 이면 흐리게 + 한 줄(서버를 부르지 않는다) ----- */
  function paintThanks() {
    const R = V.room; if (!R || !R.thx) return;
    const s = soc();
    const on = !!(s && s.on === true && s.me && s.me.uid);
    const info = on ? s.mail.thanksInfo() : { waiting: 0, left: 0, n: 0 };
    const show = info.waiting > 0;
    R.thx.hidden = !show;
    if (!show) return;
    R.thx.classList.toggle('dim', info.left <= 0);
    R.thx.querySelector('b').textContent = T('sn.thanks', { n: info.n });
    R.thx.querySelector('i.n').textContent = String(info.n);
    R.thx.setAttribute('aria-label', T('sn.thanks', { n: info.n }));
  }
  let thxBusy = false;
  async function claimThanks() {
    const s = soc(); if (!s || thxBusy) return;
    const info = s.mail.thanksInfo();
    if (!(info.waiting > 0)) return;
    if (info.left <= 0) { toast(T('sn.thanks.wait'), 'clock'); return; }
    thxBusy = true;
    const el = V.room && V.room.thx;
    try {
      const r = await s.traces.thanks();                                      // 서버 호출은 한 번(여러 번 눌러도 같은 약속을 받는다)
      if (!r.ok) { toast(errText(r.error)); return; }
      if (r.thanks > 0) { toast(T('tr.thanks', { n: r.thanks }), 'heart'); safe(() => ui.fly(el || ui.hosts.tabs, r.reward)); }
    } finally { thxBusy = false; paintThanks(); }
  }

  /** 손님 이름은 번호(구분하는 부분)를 자르지 않는다 — 앞 낱말만 줄임표 */
  function nameEl(p) {
    if (!p.verified) { const m = /^(.*?-?)(\d{3,})$/.exec(p.name || ''); if (m && m[1]) return h('span', { class: 'nm g' }, h('span', { class: 'gp', text: m[1] }), h('span', { class: 'gn', text: m[2] })); }
    return h('span', { class: 'nm' + (p.verified ? '' : ' g'), text: p.name });
  }

  function paintRoom() {
    const R = V.room; if (!R || !R.el.isConnected) return;
    const c = ctl(); const list = c.list();
    const shown = list.slice(0, LIM.showMax);
    const keep = new Set(shown.map((p) => p.key));
    V.els.forEach((el, k) => { if (!keep.has(k)) { el.remove(); V.els.delete(k); } });
    shown.forEach((p) => {
      let el = V.els.get(p.key);
      const sig = [p.verified ? 1 : 0, p.pilot, p.bloc, p.name].join('|');
      if (!el) {
        el = h('button', { class: 'p', 'data-k': 'p' + (V.seq = (V.seq | 0) + 1), press: () => openPerson(p.key) });   // 다른 사람의 계정 id 는 화면(DOM)에 싣지 않는다
        V.els.set(p.key, el); R.layer.append(el);
      }
      if (el.dataset.sig !== sig) {
        el.dataset.sig = sig;
        const bub = el.querySelector('.bub');
        el.textContent = '';
        el.append(h('span', { class: 'fc' }, faceFor(p, 48)), h('span', { class: 'em', html: SZF.emblem(p.bloc || 'none', 15) }), nameEl(p));
        el.setAttribute('aria-label', p.name);
        if (bub) el.append(bub);
      }
      const col = p.slot % 6; const row = Math.floor(p.slot / 6);
      el.style.left = ((col + 0.5) / 6 * 100) + '%'; el.style.top = (ROW_TOP + row * ROW_H) + 'px';
    });
    R.cnt.textContent = String(list.length + 1);
    const lone = list.length === 0 && c.state === 'on';
    const srvOn = !!(soc() && soc().on === true);                               // 서버가 꺼져 있으면 초대 단추는 아예 그리지 않는다(눌러도 갈 데가 없다)
    R.empty.hidden = !lone; R.invite.hidden = lone || !srvOn;
    const eb = R.empty.querySelector('.szf-btn'); if (eb) eb.hidden = !srvOn;
    const quiet = !!(c.hidden || (station.deps.canSend ? !station.deps.canSend() : presenceNow() === 'hidden'));
    R.watch.hidden = !(quiet && c.state !== 'off');
    const cn = c.state === 'joining' ? T('sn.conn') : (c.state === 'error' ? T('sn.err') : '');
    R.conn.hidden = !cn; if (cn) R.conn.firstChild.textContent = cn;
    const off = !!(quiet || c.state !== 'on' || (c.cooldownLeft > 0));
    R.bar.classList.toggle('off', off);
    R.me.classList.toggle('off', off);
  }
  const queuePaint = () => { if (V.raf) return; V.raf = requestAnimationFrame(() => { V.raf = 0; paintRoom(); }); };

  function bubbleOn(key, n) {
    const R = V.room; if (!R) return;
    const el = key === 'me' ? R.me : V.els.get(key); if (!el) return;
    const old = V.bub.get(key); if (old) { old.remove(); }
    const b = h('span', { class: 'bub', html: icon('em' + n, 24) });
    el.append(b); V.bub.set(key, b);
    setTimeout(() => { b.remove(); if (V.bub.get(key) === b) V.bub.delete(key); }, 2000);
  }
  function tryEmote(n) {
    const c = ctl();
    if (c.hidden || c.state !== 'on') return;
    if (c.sendEmote(n)) { bubbleOn('me', n); paintRoom(); setTimeout(paintRoom, 3050); } else toast(T('sn.cool'), 'clock');
  }

  /* ----- 사람 카드 ----- */
  function openPerson(key) {
    const c = ctl(); const p = c.get(key); if (!p) return;
    const sh = ui.sheet({ cls: 'szf-sn-card' });
    const b = sh.body;
    b.append(h('div', { class: 'who' },
      faceFor(p, 72),
      h('div', { class: 'szf-grow' },
        h('h3', { class: 'szf-ttl', text: p.name }),
        h('div', { class: 'sub', html: SZF.emblem(p.bloc || 'none', 16) + '<span></span>' + (p.verified ? '' : '<i class="g"></i>') }),
        h('div', { class: 'szf-chip st', html: icon('star', 14) + '<b class="szf-num">' + (p.stars | 0) + '</b>' }))));
    const sub = b.querySelector('.sub span'); sub.textContent = p.bloc ? blocName(p.bloc) : '';
    const gi = b.querySelector('.sub .g'); if (gi) gi.textContent = T('sn.guest');
    const acts = h('div', { class: 'acts' });
    const linked = p.verified && SOC.links.some((l) => String(l.uid).toLowerCase() === p.uid);
    const quiet = !!(c.hidden || presenceNow() === 'hidden');
    const sk = h('button', { class: 'szf-btn' + (p.verified && !linked ? ' pri' : ''), html: icon('shake', 20) + '<span></span>' });
    sk.querySelector('span').textContent = linked ? T('sn.shake.already') : T('sn.shake');
    // 내 기기 키를 서버가 받아 주지 않아 내가 손님으로 서 있으면 악수는 안 된다 — 이유를 단추에 붙인다
    const keyBad = !!(p.verified && !linked && loggedIn() && !c.signed && c.keyErr);
    if (!p.verified && loggedIn()) { sk.setAttribute('aria-disabled', 'true'); sk.classList.add('dis'); sk.title = T('sn.shake.guest'); }
    if (linked) { sk.setAttribute('aria-disabled', 'true'); sk.classList.add('dis'); }
    else if (keyBad) { sk.setAttribute('aria-disabled', 'true'); sk.classList.add('dis'); sk.title = errText(c.keyErr); }
    else if (p.verified && quiet) { sk.setAttribute('aria-disabled', 'true'); sk.classList.add('dis'); }            // 구경만 하는 중에는 방송이 안 나간다 — 코드만 만들어 두지 않는다
    press(sk, () => {
      if (sk.classList.contains('dis')) { toast(linked ? T('sn.shake.already') : (keyBad ? errText(c.keyErr) : (p.verified ? T('sn.watch') : T('sn.shake.guest')))); return; }
      offerHandshake(p, sh);
    });
    const dl = h('button', { class: 'szf-btn', html: icon('war', 20) + '<span></span>' });
    dl.querySelector('span').textContent = T('sn.duel');
    const susp = !!(soc() && soc().me && soc().me.susp);
    if (susp) { dl.setAttribute('aria-disabled', 'true'); dl.classList.add('dis'); }
    press(dl, () => { if (susp) { toast(errText('suspended')); return; } duel(p, sh); });
    acts.append(sk, dl);
    const mu = h('button', { class: 'szf-btn ghost', html: icon('eyeoff', 18) + '<span></span>' });
    const muPaint = () => { mu.querySelector('span').textContent = T(IGN.has(p.key) ? 'sn.unmute' : 'sn.mute'); };
    muPaint();
    press(mu, () => { if (IGN.has(p.key)) IGN.delete(p.key); else { IGN.add(p.key); toast(T('sn.muted'), 'eyeoff'); } muPaint(); });
    acts.append(mu);
    if (p.verified && p.uid && loggedIn()) {                                        // 서명으로 확인된 계정만 신고할 수 있다(손님·가명에는 계정 id 가 없다)
      const rp = h('button', { class: 'szf-btn ghost', html: icon('flag', 18) + '<span></span>' });
      rp.querySelector('span').textContent = T('sn.report');
      press(rp, () => reportPeer(p, rp));
      acts.append(rp);
    }
    (station.extras || []).forEach((fn) => { const x = safe(() => fn({ peer: p, close: () => sh.close() })); if (x) acts.append(x); });
    b.append(acts);
  }
  /* 신고 — 사이트 공용 신고 창(public/js/lpModeration.js)을 첫 사용 때 늦게 싣는다. 방 멤버 카드·메신저와 같은 방식(계정 id + 이름 + 짧은 출처 꼬리표) */
  let modP = null;
  function loadModeration() {
    if (root.LpModeration) return Promise.resolve(root.LpModeration);
    if (modP) return modP;
    modP = new Promise((res, rej) => {
      const n = D_.createElement('script'); const meta = D_.querySelector('meta[name="lp-build"]'); const v = meta && meta.content;
      const src = '/js/lpModeration.js'; n.src = src + (v && src.indexOf('?') < 0 ? '?v=' + encodeURIComponent(v) : '');
      n.onload = () => (root.LpModeration ? res(root.LpModeration) : rej(new Error('moderation')));
      n.onerror = () => { n.remove(); rej(new Error('moderation')); };
      D_.head.appendChild(n);
    }).catch((e) => { modP = null; throw e; });
    return modP;
  }
  function reportPeer(p, btn) {
    btn.disabled = true;
    loadModeration().then((M) => M.report({ userId: p.uid, name: p.nick || p.name || '', context: { game: 'frontier', source: 'station' } }))
      .catch(() => { toast(errText('net')); }).then(() => { btn.disabled = false; });
  }
  async function offerHandshake(p, sh) {
    if (!loggedIn()) { sh.close(); loginHint(); return; }
    const s = soc(); const c = ctl();
    if (!c.signed || !p.verified) { toast(c.keyErr ? errText(c.keyErr) : T('sn.off')); return; }
    const r = await s.links.offer(p.uid);
    if (!r.ok) { toast(errText(r.error)); return; }
    const sent = await c.post('hs', { c: r.code, to: p.uid });
    if (!sent) { toast(T('sn.off')); return; }
    PENDING.set(p.uid, { t: Date.now(), name: p.name, face: { verified: true, pilot: p.pilot, bloc: p.bloc } });
    sh.close(); toast(T('sn.shake.sent'), 'shake');
    pollLinked();
  }
  /* 건넨 악수가 맺어졌는지 — 방송(hk)이 빠른 길이고, 받는 쪽이 숨김이면 방송이 없으니 5초마다 링크 목록을 본다(최대 2분) */
  const PENDING = new Map(); let pollT = 0;
  function pollLinked() {
    if (pollT) return;
    const t0 = Date.now();
    const step = async () => {
      pollT = 0;
      if (!PENDING.size || Date.now() - t0 > 120000) { PENDING.clear(); return; }
      if (!D_.hidden) {
        const l = await soc().links.list({ fresh: true }).catch(() => []);
        PENDING.forEach((v, uid) => { if (l.some((x) => String(x.uid).toLowerCase() === uid)) { linkedWith(uid, v); } });
      }
      if (PENDING.size) pollT = setTimeout(step, 5000);
    };
    pollT = setTimeout(step, 5000);
  }
  function linkedWith(uid, v) {
    if (!PENDING.has(uid)) return;
    PENDING.delete(uid);
    shakeFx(faceFor(v.face, 76), T('sn.shake.linked', { n: v.name }));
    SOC.at = 0; loadSocial(true);
  }
  function onHs(e) {                                           // 방에서 나에게 온 악수
    if (!ctl().uid || !claim('hs', e.key)) return;
    const nm = e.name || guestName(e.uid, SZF.lang);
    const el = notice({ kind: 'hs', face: faceFor({ verified: true, pilot: e.pilot || 0, bloc: e.bloc || '' }, 44), text: T('sn.shake.ask', { n: nm }),
      btns: [{ text: T('sn.accept'), pri: true, fn: () => acceptCode(e.code, nm, { verified: true, pilot: e.pilot || 0, bloc: e.bloc || '' }, e.uid) }] });
    el.dataset.code = e.code;
  }
  async function acceptCode(code, name, faceSpec, fromUid) {
    let r;
    try { r = await soc().links.accept(code); } catch (e) { toast(errText('net')); return 'retry'; }
    if (!r.ok) { toast(errText(r.error)); return (r.error === 'net' || r.error === 'rate') ? 'retry' : false; }
    const nm = r.nickname || name;
    shakeFx(faceFor(faceSpec || { verified: false, bloc: '' }, 76), T('sn.shake.linked', { n: nm }));
    if (fromUid && ctl().signed) ctl().post('hk', { to: fromUid }).catch(() => {});   // 건넨 사람에게 맺어졌다고 알린다(숨김 사용자는 방송이 안 나간다 — 건넨 쪽 5초 확인이 받는다)
    SOC.at = 0; loadSocial(true);
    return true;
  }
  function onHk(e) { const v = PENDING.get(e.uid); if (v) linkedWith(e.uid, v); }

  function duel(p, sh) {
    ui.confirm({ title: T('sn.duel'), text: T('sn.duel.q'), yes: T('sn.duel.go'), no: T('ui.no') }).then((ok) => {
      if (!ok) return;
      sh.close();
      disconnect();
      try { sessionStorage.setItem('szf_make_ok', String(Date.now())); } catch (e) { /* 무시 */ }          // 방 만들기는 이 화면에서 눌렀을 때만 자동으로 — 남이 준 ?make=1 링크로는 안 만들어진다(60-room)
      setTimeout(() => { location.href = '/games/frontier-war/?make=1'; }, 150);
    });
  }

  /* ----- 초대 링크 ----- */
  const INV = { r: null, uid: null };
  async function inviteLink() {
    if (!loggedIn()) { loginHint(); return; }
    const s = soc();
    let r = INV.r && Date.parse(INV.r.expires_at) - Date.now() > 120000 && INV.uid === s.me.uid ? INV.r : null;        // 아직 넉넉히 살아 있는 열린 코드는 다시 쓴다(누를 때마다 새로 만들면 먼저 보낸 링크가 죽는다)
    if (!r) { const o = await s.links.offer(); if (!o.ok) { toast(errText(o.error)); return; } r = INV.r = o; INV.uid = s.me.uid; }
    await shareInviteUrl(s.links.url(r.code));
  }
  async function shareInviteUrl(url) {
    const text = T('sn.invite.text');
    try {
      if (root.LpShare && root.LpShare.kakao) { root.LpShare.kakao(text, url); return; }
      if (root.navigator && navigator.share) { await navigator.share({ text, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); toast(T('sn.invite.copied'), 'check'); } catch (e) { toast(url); }
  }

  /* ?hs=코드 로 들어온 사람 — 90-boot 이 station.boot() 를 부른다 */
  const PKEY = 'szf_hs_pending';
  function ss() { try { return root.sessionStorage; } catch (e) { return null; } }
  function takeUrlCode() {
    const code = safe(() => soc().links.parse(location.search), null);
    if (/[?&]hs=/.test(location.search)) {
      safe(() => { const u = new URL(location.href); u.searchParams.delete('hs'); history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash); });
    }
    if (code) { const w = ss(); if (w) w.setItem(PKEY, JSON.stringify({ c: code, t: Date.now() })); }
  }
  /* 링크를 열었다고 곧바로 이어지지는 않는다 — 누가 건넨 초대인지 한 번 미리 보고(페이지당 한 번), '받기'를 눌러야 맺는다.
     로그인 안 함 → 로그인 안내(같은 링크로 돌아온다) · 내 초대 → 공유 · 이미 이어짐 → 한 줄 · 끝난 초대 → 이유와 상관없이 같은 한 줄 · 서버 SQL 없음 → 아무것도 그리지 않는다 */
  const INVITE = createInvite({ soc, store: ss, now: () => Date.now() });
  function pvFace(spec) {                                         // 건넨 사람 얼굴 + 연합 휘장
    return h('span', { class: 'szf-sn-pv' }, faceFor(spec, 44), h('i', { class: 'em', html: SZF.emblem(spec.bloc || 'none', 16) }));
  }
  async function resumeInvite() {
    const o = await INVITE.resume();
    switch (o.kind) {
      case 'signin':
        notice({ icon: 'shake', text: T('sn.invited'), btns: [{ text: T('sn.signin'), pri: true, fn: () => { location.href = loginUrl(o.code); } }], ms: 60000 });
        break;
      case 'off': if (o.why === 'net') toast(errText('net')); break;       // SQL 없음 = 깨끗한 화면
      case 'over': toast(T('sn.inv.over'), 'info'); break;
      case 'linked': toast(T('sn.inv.linked'), 'shake'); break;
      case 'mine':
        notice({ kind: 'inv', icon: 'shake', text: T('sn.inv.mine'), ms: 60000, btns: [{ text: T('sn.invite'), pri: true, fn: () => { shareInviteUrl(soc().links.url(o.code)).catch(() => {}); } }] });
        break;
      case 'card': {
        const spec = { verified: true, pilot: o.who.pilot, bloc: o.who.bloc || '' };
        notice({ kind: 'inv', face: pvFace(spec), text: T('sn.shake.ask', { n: o.who.nickname }), ms: 60000,
          btns: [{ text: T('sn.accept'), pri: true, fn: () => acceptCode(o.code, o.who.nickname, spec, null) }] });
        break;
      }
      case 'error': toast(errText(o.error)); break;
      default: break;
    }
  }
  station.boot = function () {
    takeUrlCode();
    if (ss() && ss().getItem(PKEY)) setTimeout(() => resumeInvite().catch((e) => console.error(e)), 1500);
    // 로그인해서 돌아온 사람: 사이트 인증 상태가 바뀌면 보류 중인 초대를 이어 간다
    safe(() => SZF.on && SZF.on('social:on', () => { if (ss() && ss().getItem(PKEY)) resumeInvite().catch(() => {}); }));
  };

  /* ----- 사슬 · 우편 · 세계 전선 ----- */
  function paintSocial() {
    paintThanks();
    const sw = V.social; if (!sw || !sw.isConnected) return;
    sw.textContent = '';
    const s = soc();
    if (!s || !s.on) { ui.tabs.badge('station', false); return; }                // 서버가 꺼져 있으면 그리지 않는다
    const uid = s.me && s.me.uid;
    if (uid && SOC.links.length) {
      sw.append(h('div', { class: 'szf-sec' }, h('span', { text: T('sn.chain') }), h('span', { class: 'szf-num', text: String(SOC.links.length) })));
      const strip = h('div', { class: 'szf-sn-chain' });
      const mine = mySector();
      SOC.links.forEach((l) => {
        const lag = s.lag.span(s.lag.seconds(mine, l.sec));
        const card = h('button', { class: 'lk', 'aria-label': l.nickname },
          faceFor({ verified: true, pilot: l.pilot, bloc: l.bloc }, 46),
          h('span', { class: 'nm', text: l.nickname }),
          h('span', { class: 'bl', html: SZF.emblem(l.bloc || 'none', 14) }),
          h('span', { class: 'lag szf-chip', html: icon('clock', 12) + '<b></b>' }));
        card.querySelector('.lag b').textContent = lag;
        press(card, () => openLink(l));
        strip.append(card);
      });
      sw.append(strip);
    }
    if (uid && (SOC.links.length || SOC.box.arrived.length || SOC.box.transit.length)) {
      const mb = h('button', { class: 'szf-card szf-sn-mail' + (SOC.box.arrived.length ? ' has' : ''), html: icon('mail', 22) + '<span class="a"></span><span class="szf-grow"></span><span class="szf-chip t">' + icon('beam', 14) + '<b></b></span>' });
      mb.querySelector('.a').textContent = T('sn.mail.arr', { n: SOC.box.arrived.length });
      mb.querySelector('.t b').textContent = T('sn.mail.tr', { n: SOC.box.transit.length });
      press(mb, () => openMail());
      sw.append(mb);
    }
    ui.tabs.badge('station', !!(uid && SOC.box.arrived.length));
    let w = SOC.world;
    if (w && Array.isArray(w.secs) && w.secs.length && typeof station.slots.world === 'function') {
      try { station.slots.world(sw, { world: w, mySec: mySector() }); w = null; } catch (e) { if (root.console) console.error(e); }
    }
    if (w && Array.isArray(w.secs) && w.secs.length) {
      sw.append(h('div', { class: 'szf-sec' }, h('span', { text: T('sn.world') })));
      const band = h('div', { class: 'szf-sn-band' });
      w.secs.forEach((x) => {
        let lead = x.owner || null;
        if (!lead && x.blocs) { let best = 0; let tie = false; BLOCS.forEach((b) => { const sc = x.blocs[b] ? Number(x.blocs[b].score) || 0 : 0; if (sc > best) { best = sc; lead = b; tie = false; } else if (sc === best && sc > 0) tie = true; }); if (tie) lead = null; }
        const cell = h('div', { class: 'c' + (x.fresh ? '' : ' far') + (x.sec === mySector() ? ' mine' : ''), style: { '--bc': lead ? blocHex(lead) : '#5d6886' } },
          h('b', { class: 'szf-num', text: String(x.sec) }),
          lead ? h('i', { html: SZF.emblem(lead, 14) }) : h('i', { class: 'none' }),
          x.fresh ? null : h('em', { text: T('sn.yday') }));
        band.append(cell);
      });
      sw.append(band);
    }
  }
  if (SZF.on) {
    SZF.on('social:mail', () => { if (soc() && soc().me.uid) { SOC.box = Object.assign({}, SOC.box, { arrived: soc().mail.counts().arrived ? SOC.box.arrived : [] }); } safe(() => { ui.tabs.badge('station', soc().mail.counts().arrived > 0); }); if (ui.tabs.current() === 'station') loadSocial(false); });
    SZF.on('social:links', () => { if (ui.tabs.current() === 'station') loadSocial(true); });
    SZF.on('social:on', () => { if (ui.tabs.current() === 'station') loadSocial(false); });
  }

  /* 층을 닫으면 history.back() 이 비동기로 돈다 — 끝나기 전에 다음 층(pushState)을 열면 기록이 어긋난다(41-flow.js 의 settleAfter 와 같은 약속).
     닫고 → popstate 를 기다린 뒤에 다음 층을 연다 */
  function settle(fn) {
    return new Promise((res) => {
      let d = false;
      const f = () => { if (d) return; d = true; root.removeEventListener('popstate', f); setTimeout(res, 0); };
      root.addEventListener('popstate', f);
      setTimeout(f, 500);
      try { fn(); } catch (e) { console.error(e); f(); }
    });
  }
  /* ----- 링크 시트: 응원 · 포드 · 끊기 ----- */
  function podsToday() {
    const s = soc(); const day = s.ctl.today().day;
    try { const v = JSON.parse(root.localStorage.getItem('szf_st_pods') || 'null'); return (v && v.day === day) ? v.n : 0; } catch (e) { return 0; }
  }
  function podsMark(n) { try { root.localStorage.setItem('szf_st_pods', JSON.stringify({ day: soc().ctl.today().day, n })); } catch (e) { /* 무시 */ } }
  function openLink(l) {
    const s = soc();
    const sh = ui.sheet({ cls: 'szf-sn-card' });
    const b = sh.body;
    const lagSec = s.lag.seconds(mySector(), l.sec);
    b.append(h('div', { class: 'who' }, faceFor({ verified: true, pilot: l.pilot, bloc: l.bloc }, 64),
      h('div', { class: 'szf-grow' }, h('h3', { class: 'szf-ttl', text: l.nickname }),
        h('div', { class: 'sub', html: SZF.emblem(l.bloc || 'none', 16) + '<span></span>' }),
        h('div', { class: 'szf-chip', html: icon('clock', 13) + '<b></b>' }))));
    b.querySelector('.sub span').textContent = blocName(l.bloc);
    b.querySelector('.szf-chip b').textContent = s.lag.span(lagSec);
    const acts = h('div', { class: 'acts col' });
    const bc = h('button', { class: 'szf-btn pri', html: icon('heart', 20) + '<span></span>' }); bc.querySelector('span').textContent = T('sn.cheer');
    press(bc, async () => { await settle(() => sh.close()); composeCheer(l); });
    const left = Math.max(0, 3 - podsToday());
    const bp = h('button', { class: 'szf-btn' + (left ? '' : ' dis'), html: icon('pod', 20) + '<span></span><i class="szf-chip"></i>' });
    bp.querySelector('span').textContent = T('sn.pod'); bp.querySelector('i').textContent = T('sn.pod.left', { n: left });
    let podBusy = false;   // 응답이 오기 전 다시 눌러도 하루 3개를 한 번에 쓰지 않게
    press(bp, async () => {
      if (!left) { toast(errText('pod_limit')); return; }
      if (podBusy) return;
      podBusy = true; bp.disabled = true;
      let r;
      try { r = await s.mail.send(l.uid, 'pod', 0, 0); } finally { if (!(r && r.ok)) { podBusy = false; bp.disabled = false; } }
      if (!r.ok) { if (r.error === 'pod_limit') podsMark(3); toast(errText(r.error)); return; }
      podsMark(podsToday() + 1);
      sh.close(); toast(l.nickname + ' · ' + s.lag.text(lagSec), 'pod');
    });
    const bu = h('button', { class: 'szf-btn ghost', html: icon('close', 18) + '<span></span>' }); bu.querySelector('span').textContent = T('sn.unlink');
    press(bu, async () => {
      const ok = await ui.confirm({ title: T('sn.unlink'), text: T('sn.unlink.q', { n: l.nickname }), yes: T('sn.unlink'), no: T('ui.no') });
      if (!ok) return;
      const r = await s.links.unlink(l.uid);
      if (!r.ok) { toast(errText(r.error)); return; }
      sh.close(); toast(T('sn.unlinked'), 'check'); loadSocial(true);
    });
    acts.append(bc, bp, bu);
    b.append(acts);
  }
  function composeCheer(l) {
    const s = soc();
    const sh = ui.sheet({ cls: 'szf-sn-card cmp' });
    const b = sh.body; let ph = -1; let em = -1;
    b.append(h('h3', { class: 'szf-ttl', text: T('sn.cheer') + ' · ' + l.nickname }));
    const list = h('div', { class: 'phr' });
    s.text.phrases().forEach((t, i) => { const p = h('button', { class: 'pill', text: t, press: () => { ph = i; list.querySelectorAll('.pill').forEach((x, j) => x.classList.toggle('on', j === i)); upd(); } }); list.append(p); });
    const ems = h('div', { class: 'ems' });
    for (let i = 0; i < 8; i++) ems.append(h('button', { class: 'e', 'aria-label': s.text.emote(i), html: icon('em' + i, 26), press: () => { em = i; ems.querySelectorAll('.e').forEach((x, j) => x.classList.toggle('on', j === i)); upd(); } }));
    const go = h('button', { class: 'szf-btn pri', html: icon('beam', 20) + '<span></span>' }); go.querySelector('span').textContent = T('sn.send');
    const upd = () => { go.disabled = !(ph >= 0 && em >= 0); }; upd();
    press(go, async () => {
      if (ph < 0 || em < 0) return;
      go.disabled = true;
      const r = await s.mail.send(l.uid, 'cheer', ph, em);
      if (!r.ok) { go.disabled = false; toast(errText(r.error)); return; }
      sh.close(); toast(l.nickname + ' · ' + s.lag.text(s.lag.seconds(mySector(), l.sec)), 'beam');
    });
    b.append(list, ems, go);
  }

  /* ----- 우편함 ----- */
  function openMail() {
    const s = soc();
    const sh = ui.sheet({ cls: 'szf-sn-card mail', onClose: () => { clearInterval(tick); } });
    const b = sh.body;
    const stage = h('div', { class: 'stg' }); const tr = h('div', { class: 'trn' });
    b.append(stage, tr);
    let busy = false;
    const arrived = () => SOC.box.arrived;
    function paint() {
      stage.textContent = ''; tr.textContent = '';
      const a = arrived()[0];
      if (a) {
        const k = a.kind;
        if (k === 'cheer') {
          stage.append(h('div', { class: 'who' }, faceFor({ verified: true, pilot: a.pilot, bloc: a.bloc }, 64),
            h('div', { class: 'szf-grow' }, h('h3', { class: 'szf-ttl', text: a.nickname }), h('div', { class: 'sub', html: SZF.emblem(a.bloc || 'none', 16) + '<span></span>' }))),
            h('div', { class: 'msg' }, h('span', { text: s.text.phrase(a.phrase) }), h('i', { html: icon('em' + (a.emote | 0), 30) })));
          stage.querySelector('.sub span').textContent = blocName(a.bloc);
          const ok = h('button', { class: 'szf-btn pri', html: icon('check', 20) + '<span></span>' }); ok.querySelector('span').textContent = T('sn.ok');
          press(ok, () => take(a, ok)); stage.append(ok);
        } else {
          const pod = h('div', { class: 'pod' }, h('span', { class: 'lid', html: icon('pod', 72) }), h('span', { class: 'gl' }));
          const nm = h('p', { class: 'szf-dim', text: T('sn.podin') });
          const op = h('button', { class: 'szf-btn gold', html: icon('gift', 20) + '<span></span>' }); op.querySelector('span').textContent = T('sn.open');
          press(op, () => take(a, op, pod));
          stage.append(pod, nm, op);
        }
      }
      (SOC.box.transit || []).forEach((x) => { tr.append(h('div', { class: 'row', 'data-at': x.deliver_at, html: icon('beam', 20) + '<span class="szf-grow t"></span>' })); });
      tickNow();
      if (!a && !(SOC.box.transit || []).length) { sh.close(); }
    }
    function tickNow() { tr.querySelectorAll('.row').forEach((r) => { r.querySelector('.t').textContent = s.lag.eta(r.dataset.at); }); }
    const tick = setInterval(() => { tickNow(); }, 1000);
    async function take(a, btn, podEl) {
      if (busy) return; busy = true; btn.disabled = true;
      const r = await s.mail.open(a.id);
      busy = false;
      if (!r.ok && r.error !== 'opened') { btn.disabled = false; toast(errText(r.error)); if (r.error === 'no_mail') { SOC.box.arrived = SOC.box.arrived.filter((x) => x.id !== a.id); paint(); } return; }
      if (r.ok && r.kind === 'pod') {
        if (podEl) podEl.classList.add('open');
        const chips = h('div', { class: 'rw', html: ui.res(r.reward, { plus: true }) });
        stage.append(chips);
        safe(() => ui.fly(podEl || btn, r.reward));
        await new Promise((res) => setTimeout(res, ui.calm ? 200 : 1100));
      }
      SOC.box.arrived = SOC.box.arrived.filter((x) => x.id !== a.id);
      paintSocial(); paint();
    }
    paint();
  }

  /* ═════════ 탭 등록 ═════════ */
  function onShow() {
    connect();
    if (loggedIn()) safe(() => soc().mail.watch(true));                          // 우편함 확인은 정거장을 처음 연 뒤부터(혼자 비행하는 동안은 아무것도 하지 않는다)
    if (SOC.at === 0 || Date.now() - SOC.at > 20000) loadSocial(false);
    safe(() => SZF.traces && SZF.traces.onStation && SZF.traces.onStation());     // 감사 수령 같은 한 번짜리 일(72-traces)
  }
  // 컨트롤러 사건 → 화면
  function bindCtl() {
    const c = ctl();
    if (c._bound) return; c._bound = true;
    c.on((n, a) => {
      if (n === 'peers' || n === 'state' || n === 'ident') queuePaint();
      else if (n === 'emote') { if (!IGN.has(a.key)) bubbleOn(a.key, a.n); }
      else if (n === 'hs') onHs(a);
      else if (n === 'hk') onHk(a);
      else if (n === 'ch') { if (claim('ch', a.key)) { try { (station.onCh || (() => {}))(a); } catch (e) { if (root.console) console.error(e); } } }
    });
  }
  ui.tabs.register({ id: 'station', icon: 'station', label: 'sn.tab', order: 2.5, render: (hostEl) => { bindCtl(); render(hostEl); }, onShow,
    onHide: () => { disconnect(); V.room = null; station.view = null; V.els = new Map(); }, locked: () => (isLocked() ? T('sn.locked') : false) });
})();
