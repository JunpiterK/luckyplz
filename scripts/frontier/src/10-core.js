/* 스페이스-Z: 은하 개척 — 허브 뼈대 (SZF)
 * i18n · 저장 · 경제 · 소리 · 광고 훅. DOM 없이 돈다(시험은 node).
 * 데이터는 20-data.js 가 SZF.data 로 붙인다 — 여기서는 호출 시점에 읽는다(로드 순서 무관).
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};
  SZF.V = 1;
  // 비행 엔진(public/games/dodge/index.html 의 SZ_CV)과 같은 계약 판. 엔진이 ready 메시지로 알려 주면 그 값이 우선이고, 이건 알려 주기 전의 기본값이다. 시험(core.test.mjs)이 엔진 소스와 같은지 본다.
  SZF.CV = 2;

  /* ───────── 작은 도구 ───────── */
  const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : (d || 0);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // JSON.parse 는 "__proto__" 를 진짜 칸으로 만든다 — 그 이름으로 읽으면 Object.prototype 이 나와 전 객체가 오염된다
  const badKey = (k) => k === '__proto__' || k === 'constructor' || k === 'prototype';

  // UTF-8 바이트 (TextEncoder 없는 환경 대비 직접)
  function utf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
        const d = str.charCodeAt(i + 1);
        if (d >= 0xdc00 && d < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function fromUtf8(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length;) {
      const b = bytes[i++];
      let c;
      if (b < 0x80) c = b;
      else if (b < 0xe0) c = ((b & 31) << 6) | (bytes[i++] & 63);
      else if (b < 0xf0) { c = ((b & 15) << 12) | ((bytes[i++] & 63) << 6); c |= bytes[i++] & 63; }
      else { c = ((b & 7) << 18) | ((bytes[i++] & 63) << 12); c |= (bytes[i++] & 63) << 6; c |= bytes[i++] & 63; }
      if (c >= 0x10000) { c -= 0x10000; s += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023)); }
      else s += String.fromCharCode(c);
    }
    return s;
  }
  function fnv1a32(str) {
    const bytes = utf8(String(str));
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function b64urlEnc(str) {
    const b = utf8(str);
    let o = '';
    for (let i = 0; i < b.length; i += 3) {
      const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      o += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
      if (i + 1 < b.length) o += B64[(n >> 6) & 63];
      if (i + 2 < b.length) o += B64[n & 63];
    }
    return o;
  }
  function b64urlDec(s) {
    if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new Error('b64');
    const b = [];
    for (let i = 0; i < s.length; i += 4) {
      const c = [0, 1, 2, 3].map((k) => (i + k < s.length ? B64.indexOf(s[i + k]) : -1));
      const n = (c[0] << 18) | (c[1] << 12) | ((c[2] < 0 ? 0 : c[2]) << 6) | (c[3] < 0 ? 0 : c[3]);
      b.push((n >> 16) & 255);
      if (c[2] >= 0) b.push((n >> 8) & 255);
      if (c[3] >= 0) b.push(n & 255);
    }
    return fromUtf8(b);
  }

  /* ───────── 시간 ───────── */
  let nowFn = () => Date.now();
  SZF.now = () => nowFn();
  SZF._setNow = (fn) => { nowFn = (typeof fn === 'function') ? fn : (() => Date.now()); };
  // 기기 현지 달력의 '하루 번호'(1970-01-01 = 0). 시각대와 무관하게 자정에서 바뀐다
  function dayNum(ms) { const d = new Date(ms); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); }
  function ymdOf(dn) { const d = new Date(dn * 86400000); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); }
  function msToMidnight(ms) { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - ms; }
  /* 로컬 개발 주소에서만 저장·시계를 건드리는 검수 입구(?dev=siege)를 연다 — localhost · 127.0.0.1 · [::1] · *.localhost · *.test · file: */
  function isDevHost(hostname, protocol) {
    if (String(protocol || '').toLowerCase() === 'file:') return true;
    const h = String(hostname || '').toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || /\.(localhost|test)$/.test(h);
  }
  SZF.util = { fnv1a32, dayNum, ymdOf, clamp, isDevHost };

  /* ───────── 이벤트 ───────── */
  const handlers = {};
  SZF.on = (ev, fn) => {
    (handlers[ev] = handlers[ev] || []).push(fn);
    return () => { const a = handlers[ev]; const i = a ? a.indexOf(fn) : -1; if (i >= 0) a.splice(i, 1); };
  };
  SZF.emit = (ev, a) => {
    (handlers[ev] || []).slice().forEach((fn) => { try { fn(a); } catch (e) { if (typeof console !== 'undefined') console.error('[SZF]', ev, e); } });
  };

  /* ───────── 확장 고리 — 더하기만 한다. 비어 있으면 동작이 한 글자도 달라지지 않는다 ─────────
   * rateMul  목록의 fn(sec) -> 곱(양수). rates() 가 거점 산출에 중계 보너스와 함께 곱한다(성채전의 '맞춘 시계').
   * preBloc  목록의 fn() — 소속을 바꾸기 직전에 부른다(밀린 성채전 판정을 옛 소속으로 끝내 두려고). */
  SZF.hooks = SZF.hooks || {};
  SZF.hooks.rateMul = SZF.hooks.rateMul || [];
  SZF.hooks.preBloc = SZF.hooks.preBloc || [];
  function hookMul(sec) {
    let m = 1;
    SZF.hooks.rateMul.forEach((fn) => { try { const v = fn(sec); if (typeof v === 'number' && isFinite(v) && v > 0) m *= Math.min(v, 3); } catch (e) { /* 한 고리가 죽어도 산출은 돈다 */ } });
    return m;
  }

  /* ───────── 저장소 어댑터 (막히면 메모리) ───────── */
  const mem = new Map();
  function ls() { try { return root.localStorage || null; } catch (e) { return null; } }
  const defaultStore = {
    get(k) { try { const l = ls(); if (l) { const v = l.getItem(k); if (v !== null && v !== undefined) return v; } } catch (e) { /* 메모리로 */ } return mem.has(k) ? mem.get(k) : null; },
    set(k, v) { try { const l = ls(); if (!l) throw new Error('no ls'); l.setItem(k, v); mem.delete(k); return true; } catch (e) { mem.set(k, v); return false; } },
    remove(k) { mem.delete(k); try { const l = ls(); if (l) l.removeItem(k); } catch (e) { /* 무시 */ } }
  };
  let store = defaultStore;
  SZF._setStore = (s) => { store = s || defaultStore; if (SZF.save && SZF.save._reload) SZF.save._reload(); };

  /* ───────── i18n ───────── */
  const LANGS = ['ko', 'en', 'ja', 'zh', 'es', 'pt'];
  const tables = {};
  function normLang(c) {
    c = String(c || '').toLowerCase().split(/[-_]/)[0];
    return LANGS.indexOf(c) >= 0 ? c : 'en';
  }
  let curLang = null;
  function resolveLang() {
    let l = '';
    try { l = SZF.save.get().set.lang || ''; } catch (e) { /* 아래로 */ }
    if (!l) { try { l = store.get('luckyplz_lang') || ''; } catch (e) { /* */ } }
    if (!l) { try { l = (root.navigator && root.navigator.language) || ''; } catch (e) { /* */ } }
    return normLang(l);
  }
  Object.defineProperty(SZF, 'lang', {
    enumerable: true, configurable: true,
    get() { if (!curLang) curLang = resolveLang(); return curLang; },
    set(v) { SZF.setLang(v); }
  });
  SZF.setLang = (code) => {
    const l = normLang(code);
    curLang = l;
    if (SZF.save.get().set.lang !== l) SZF.save.commit((s) => { s.set.lang = l; });
    SZF.emit('lang', l);
    return l;
  };
  SZF.i18n = {
    add(t) {
      Object.keys(t || {}).forEach((lg) => { tables[lg] = Object.assign(tables[lg] || {}, t[lg]); });
    }
  };
  SZF.t = (key, vars) => {
    const lg = SZF.lang;
    let s;
    const order = [lg, 'en', 'ko'];
    for (let i = 0; i < order.length; i++) { const tb = tables[order[i]]; if (tb && typeof tb[key] === 'string') { s = tb[key]; break; } }
    if (s === undefined) s = key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
    return s;
  };
  SZF.L = (o) => {
    if (o === null || o === undefined) return '';
    if (typeof o === 'string') return o;
    const lg = SZF.lang;
    return o[lg] !== undefined ? o[lg] : (o.en !== undefined ? o.en : (o.ko !== undefined ? o.ko : ''));
  };
  SZF.fmt = (n) => {
    n = Math.floor(num(n));
    const neg = n < 0 ? '-' : '';
    n = Math.abs(n);
    const sc = (v, u) => neg + (v < 10 ? (Math.floor(v * 10) / 10).toString() : Math.floor(v).toString()) + u;
    if (n >= 1e6) return sc(n / 1e6, 'M');
    if (n >= 1e3) return sc(n / 1e3, 'k');
    return neg + n;
  };
  SZF.fmtDur = (ms) => {
    const t = Math.max(0, Math.floor(num(ms) / 1000));
    if (t >= 3600) return Math.floor(t / 3600) + 'h ' + Math.floor((t % 3600) / 60) + 'm';
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  };

  /* ───────── 저장 szf_save v2 (v2 = 개척지 bs 가 더해진 판 — OUTPOST.md 4절) ───────── */
  const SAVE_KEY = 'szf_save';
  const CUR = 2;
  const MAX_CODE = 120000;
  const PILOT_RE = /^[a-z][a-z0-9-]{1,15}$/;
  const BLOC_IDS = ['commons', 'league', 'assembly', 'choir'];
  const TECH_IDS = ['hull', 'damp', 'tank', 'shield', 'spec', 'relay'];
  const KINDS = ['ice', 'foundry', 'obs', 'relay'];

  /* 성채전 기록(sg) — 모양과 걸러내기는 32-siege.js(SZFS)가 쥔다. 그 파일이 안 실린 페이지(온라인 전쟁 방·시험)에서는
   * 있는 값을 모양만 걸러(JSON 값만 · 깊이·길이 제한 · __proto__ 류 제거) 그대로 보존한다 — 이 페이지의 저장이 허브의 기록을 지우지 않게. */
  const SG_FALLBACK = () => ({ v: 1, hw: 0, seen: -1, vote: { w: -1, sec: 0 }, pt: {}, convoy: { w: -1, bits: 0 }, fort: { w: -1, sec: 0, n: 0 }, held: {}, wk: -1, kw: {}, claim: [], share: 0, drill: 0, sp: -1 });
  function sgEmpty() { const Z = root.SZFS; return (Z && Z.emptyState) ? Z.emptyState() : SG_FALLBACK(); }
  function plainJson(v, depth) {
    if (v === null) return null;
    const t = typeof v;
    if (t === 'number') return isFinite(v) ? v : 0;
    if (t === 'string') return v.slice(0, 64);
    if (t === 'boolean') return v;
    if (depth <= 0) return undefined;
    if (Array.isArray(v)) return v.slice(0, 40).map((x) => plainJson(x, depth - 1)).filter((x) => x !== undefined);
    if (isObj(v)) {
      const o = {};
      Object.keys(v).slice(0, 40).forEach((k) => { if (!badKey(k) && k.length <= 16) { const x = plainJson(v[k], depth - 1); if (x !== undefined) o[k] = x; } });
      return o;
    }
    return undefined;
  }
  function sgClean(x) {
    const Z = root.SZFS;
    if (Z && Z.sanitize) return Z.sanitize(x);
    const o = isObj(x) ? plainJson(x, 5) : null;
    return o ? fill(o, SG_FALLBACK()) : SG_FALLBACK();
  }
  /* 개척지(bs) — 규칙·정리는 36-outpostrules.js(SZFO)가 쥔다. 그 파일이 안 실린 페이지(온라인 전쟁 방·시험)에서는
   * 모양만 보고 있는 그대로 보존한다 — 이 페이지의 저장이 허브의 개척지를 지우지 못하게. 모든 접점은 SZFO 가 없으면 통과다. */
  function bsEmpty() {
    const Z = root.SZFO;
    if (Z && Z.emptyBs) { try { return Z.emptyBs(); } catch (e) { /* 아래 기본값 */ } }
    return { v: 1, kit: 0, kc: 0, gift: 0, nb: 0, fk: 0, hv: 0, hvk: 0, ar: 1, tut: 0, b: {} };
  }
  function bsClean(x, strict) {
    const Z = root.SZFO;
    if (Z && Z.sanitize) { try { return Z.sanitize(x); } catch (e) { /* 규칙이 던지면 지우지 말고 아래 '모양만 보고 보존'으로 — 저장된 개척지는 절대 안 잃는다 */ } }
    if (!isObj(x) || !isObj(x.b)) return bsEmpty();
    if (strict) { const o = plainJson(x, 6); return (isObj(o) && isObj(o.b)) ? o : bsEmpty(); }   // 가져오기: 깊이·길이·__proto__ 를 걸러 통과
    return x;   // 저장 정리: 그대로(바이트 불변)
  }
  // 손대지 않은 개척지인가 — 선물을 안 받았고 어느 땅에도 모듈이 없다
  function bsUntouched(b) {
    if (!isObj(b)) return true;
    if (b.gift) return false;
    if (!isObj(b.b)) return true;
    return !Object.keys(b.b).some((k) => isObj(b.b[k]) && Array.isArray(b.b[k].m) && b.b[k].m.length > 0);
  }
  function bsModCount(b) {
    let n = 0;
    if (isObj(b) && isObj(b.b)) Object.keys(b.b).forEach((k) => { const v = b.b[k]; if (isObj(v) && Array.isArray(v.m)) n += v.m.length; });
    return Math.min(600, n);
  }
  function defaults(now) {
    return {
      v: CUR, rev: 0, created: now || 0, upd: now || 0, lastSeen: now || 0,
      res: { prp: 0, aly: 0, dat: 0 },
      tech: { hull: 0, damp: 0, tank: 0, shield: 0, spec: 0, relay: 0 },
      sec: { open: 1 },
      mis: {}, col: [], claim: 0, carry: { prp: 0, aly: 0, dat: 0 },
      earth: { pods: 0, lastDay: 0, streak: 0 },
      daily: { day: 0, id: '', done: 0 },
      cl: { day: 0, dat: 0 },
      war: { fr: {}, sk: { w: 0, l: 0 }, seen: 0 },
      codex: [], seen: [],
      set: { lang: '', mute: 0, motion: 1, pilot: '' },
      bloc: { id: '', since: 0, n: 0, chg: -1, next: '', eff: 0 },
      sg: sgEmpty(),
      bs: bsEmpty(),
      stats: { flights: 0, wins: 0, pods: 0, ms: 0 }
    };
  }
  // 없는 칸·형이 다른 칸만 기본값으로. 모르는 칸은 그대로 둔다.
  function fill(t, d) {
    Object.keys(d).forEach((k) => {
      const dv = d[k];
      if (isObj(dv)) {
        if (!isObj(t[k])) t[k] = clone(dv); else fill(t[k], dv);
      } else if (Array.isArray(dv)) {
        if (!Array.isArray(t[k])) t[k] = [];
      } else if (typeof dv === 'number') {
        if (typeof t[k] !== 'number' || !isFinite(t[k])) t[k] = dv;
      } else if (typeof dv === 'string') {
        if (typeof t[k] !== 'string') t[k] = dv;
      }
    });
    return t;
  }
  function sanitize(s) {
    ['prp', 'aly', 'dat'].forEach((k) => { s.res[k] = Math.max(0, Math.floor(s.res[k])); });
    TECH_IDS.forEach((k) => { s.tech[k] = s.tech[k] ? 1 : 0; });
    s.sec.open = clamp(Math.floor(s.sec.open), 1, 8);
    Object.keys(s.mis).forEach((id) => {
      const m = s.mis[id];
      if (badKey(id) || !isObj(m)) { delete s.mis[id]; return; }
      m.s = clamp(Math.floor(num(m.s)), 0, 7); m.b = Math.max(0, num(m.b)); m.t = Math.max(0, Math.floor(num(m.t))); m.f = Math.max(0, Math.floor(num(m.f)));
    });
    s.col = s.col.filter((c) => isObj(c) && typeof c.id === 'string' && KINDS.indexOf(c.b) >= 0)
      .map((c) => { c.lv = clamp(Math.floor(num(c.lv, 1)), 1, 5); return c; }).slice(0, 40);
    s.earth.pods = clamp(Math.floor(s.earth.pods), 0, 3);
    s.earth.streak = Math.max(0, Math.floor(s.earth.streak));
    s.codex = s.codex.map((x) => (typeof x === 'number' && isFinite(x) ? Math.floor(x) : 0));
    s.seen = s.seen.filter((x) => typeof x === 'string').slice(-8);
    s.set.mute = s.set.mute ? 1 : 0;
    if (!PILOT_RE.test(s.set.pilot)) s.set.pilot = '';
    const bl = s.bloc;
    if (BLOC_IDS.indexOf(bl.id) < 0) bl.id = '';
    if (BLOC_IDS.indexOf(bl.next) < 0) bl.next = '';
    bl.since = Math.max(0, Math.floor(num(bl.since))); bl.n = Math.max(0, Math.floor(num(bl.n)));
    bl.chg = Math.max(-1, Math.floor(num(bl.chg, -1))); bl.eff = Math.max(0, Math.floor(num(bl.eff)));
    if (!bl.next || !bl.id) { bl.next = ''; bl.eff = 0; }
    s.sg = sgClean(s.sg);
    s.bs = bsClean(s.bs);
    if (!isObj(s.war.fr)) s.war.fr = {};
    Object.keys(s.war.fr).forEach((id) => { if (badKey(id) || !isObj(s.war.fr[id])) delete s.war.fr[id]; });
    ['prp', 'aly', 'dat'].forEach((k) => { const c = s.carry[k]; s.carry[k] = (c > 0 && c < 1) ? c : 0; });
    return s;
  }
  // 가져온 코드는 아는 칸만 얕게 다시 짓는다 — 모르는 칸·깊은 중첩·__proto__ 는 버린다(체크섬은 인증이 아니다)
  function pickSave(o) {
    const d = defaults(0); const out = {};
    const flat = (src, keys) => {
      const r = {};
      if (isObj(src)) keys.forEach((k) => { if (!badKey(k) && own(src, k) && (typeof src[k] === 'number' || typeof src[k] === 'string')) r[k] = src[k]; });
      return r;
    };
    ['v', 'rev', 'created', 'upd', 'lastSeen', 'claim'].forEach((k) => { if (typeof o[k] === 'number' && isFinite(o[k])) out[k] = o[k]; });
    ['res', 'tech', 'sec', 'earth', 'daily', 'cl', 'set', 'stats', 'carry', 'bloc'].forEach((k) => { out[k] = flat(o[k], Object.keys(d[k])); });
    out.mis = {};
    if (isObj(o.mis)) Object.keys(o.mis).slice(0, 200).forEach((id) => {
      if (badKey(id) || id.length > 12 || !isObj(o.mis[id])) return;
      out.mis[id] = flat(o.mis[id], ['s', 'b', 't', 'f']);
    });
    out.col = Array.isArray(o.col) ? o.col.slice(0, 40).filter(isObj).map((c) => flat(c, ['id', 'b', 'lv'])) : [];
    const w = isObj(o.war) ? o.war : {};
    out.war = { fr: {}, sk: flat(w.sk, ['w', 'l']), seen: (typeof w.seen === 'number' && isFinite(w.seen)) ? w.seen : 0 };
    if (isObj(w.fr)) Object.keys(w.fr).slice(0, 60).forEach((id) => {
      if (badKey(id) || id.length > 16 || !isObj(w.fr[id])) return;
      out.war.fr[id] = flat(w.fr[id], ['st', 'w']);
    });
    out.sg = isObj(o.sg) ? sgClean(o.sg) : sgEmpty();
    out.bs = isObj(o.bs) ? bsClean(o.bs, true) : undefined;   // 없으면 normalize 의 fill 이 기본값을 채운다
    out.codex = Array.isArray(o.codex) ? o.codex.slice(0, 64).map((x) => (typeof x === 'number' && isFinite(x) ? Math.floor(x) : 0)) : [];
    out.seen = Array.isArray(o.seen) ? o.seen.filter((x) => typeof x === 'string' && x.length < 80).slice(-8) : [];
    return out;
  }
  // 어느 저장이 더 멀리 갔나 — 섹터 → 별 → 기술·거점 순. 커밋 횟수(rev)는 자주 열기만 해도 올라서 기준이 못 된다
  function progressOf(s) {
    let st = 0; Object.keys(s.mis).forEach((k) => { const m = s.mis[k].s | 0; st += (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1); });
    let tc = 0; TECH_IDS.forEach((k) => { if (s.tech[k]) tc += 1; });
    let lv = 0; s.col.forEach((c) => { lv += num(c.lv); });
    return s.sec.open * 1e6 + Math.min(999, st) * 1e3 + Math.min(999, tc * 3 + lv + bsModCount(s.bs));
  }
  // 옛 판 → 새 판. 앞으로 판이 오르면 여기에 한 줄씩 붙인다.
  const MIG = {
    0: (o) => { o.v = 1; return o; },
    1: (o) => { o.v = 2; return o; }   // v2 = 개척지 bs. 칸은 fill 이 기본값으로 채운다(코어 칸은 읽지도 쓰지도 않는다)
  };
  function migrate(o) {
    let g = 0;
    while (typeof o.v !== 'number' || o.v < CUR) {
      const from = (typeof o.v === 'number' && o.v >= 0) ? Math.floor(o.v) : 0;
      if (!MIG[from] || ++g > 20) { o.v = CUR; break; }
      o = MIG[from](o);
      if (o.v === from) o.v = from + 1;
    }
    return o; // 더 높은 판(v>CUR)은 건드리지 않고 보존
  }
  function normalize(o, now) {
    if (!isObj(o)) o = {};
    o = migrate(o);
    fill(o, defaults(now));
    sanitize(o);
    // 시계가 앞서 있던 때 받은 보급은 '미래의 날'을 남긴다 — 그대로 두면 그날이 올 때까지 포드가 얼어붙는다
    if (now && o.earth.lastDay > dayNum(now) + 1) o.earth.lastDay = dayNum(now);
    return o;
  }

  /* ───────── 관제 시각 (한국 표준시 고정, 서머타임 없음) — 소속·주말·시즌이 모두 이 시계 하나를 쓴다 ───────── */
  const KST = 9 * 3600e3; const DAY_MS = 86400e3; const WEEK0 = Date.UTC(2026, 0, 5);   // 2026-01-05 = 월요일
  const kdayOf = (ms) => Math.floor((ms + KST) / DAY_MS);
  const weekOf = (ms) => Math.floor((ms + KST - WEEK0) / (7 * DAY_MS));
  const seasonOf = (week) => Math.floor(week / 4);
  const dowOf = (ms) => (((kdayOf(ms) + 3) % 7) + 7) % 7;   // 월 = 0 … 일 = 6 (1970-01-01 은 목요일)
  const weekStartMs = (week) => WEEK0 + week * 7 * DAY_MS - KST;   // 그 주 월요일 00:00(관제 시각)의 UTC ms — 날 수 세기용
  SZF.core = { kdayOf, weekOf, seasonOf, dowOf, weekStartMs };
  // 예약된 소속이 켜질 주가 되었으면 지금 소속으로 굳힌다(저장할 때마다)
  function materialiseBloc(s, week) {
    const b = s.bloc;
    if (b && b.next && week >= b.eff) { b.id = b.next; b.next = ''; b.eff = 0; }
  }

  let cache = null;
  let lastRaw = null;     // 마지막으로 읽거나 쓴 문자열 — 다른 탭이 바꿨는지 비교한다
  const EP_KEY = SAVE_KEY + '_ep';
  let epoch = null;       // 이 탭이 아는 초기화 세대 — 저장소의 표지와 다르면 다른 탭이 처음부터 시작한 것
  let readOnly = false;   // 더 새 판(v>CUR)이 만든 저장 — 이 판은 읽기만 한다(모르는 칸을 지운 채 덮어쓰지 않게)
  const saveState = { failed: false, newer: false, bad: false };
  function load() {
    const now = SZF.now();
    let raw = null;
    try { raw = store.get(SAVE_KEY); } catch (e) { raw = null; }
    let o = null;
    if (raw) {
      try { o = JSON.parse(raw); } catch (e) {
        o = null;
        saveState.bad = true;   // 읽지 못한 저장 — 새로 시작하고, 부팅 때 한 줄 알린다
        try { if (!store.get(SAVE_KEY + '_bad')) store.set(SAVE_KEY + '_bad', raw); } catch (e2) { /* 무시 */ }   // 먼저 남긴 사본은 덮지 않는다
      }
    }
    const fresh = !isObj(o);
    readOnly = !fresh && typeof o.v === 'number' && o.v > CUR;
    // v1 → v2 로 올라가는 순간 옛 원본을 한 번만 사본으로 남긴다(_bad 사본과 같은 방식 — 이미 있으면 덮지 않는다)
    if (!fresh && o.v === 1 && raw) { try { if (!store.get(SAVE_KEY + '_v1bak')) store.set(SAVE_KEY + '_v1bak', raw); } catch (e2) { /* 무시 */ } }
    cache = normalize(fresh ? {} : o, now);
    if (fresh || !cache.created) cache.created = now;
    lastRaw = raw;
    try { epoch = store.get(EP_KEY) || ''; } catch (e) { epoch = ''; }
    return cache;
  }
  function persist() {
    if (readOnly) { if (!saveState.newer) { saveState.newer = true; SZF.emit('savefail', 'newer'); } return; }
    let ok = true; let raw = null;
    try { raw = JSON.stringify(cache); ok = store.set(SAVE_KEY, raw) !== false; } catch (e) { ok = false; /* 메모리로 계속 */ }
    if (ok) lastRaw = raw;
    // 저장이 막혔으면(사생활 보호 모드·공간 가득) 한 번 알린다 — 모르고 하다가 새로고침에 다 잃지 않게
    if (!ok && !saveState.failed) { saveState.failed = true; SZF.emit('savefail', 'store'); }
    else if (ok && saveState.failed) { saveState.failed = false; SZF.emit('saveok'); }
  }
  // 다른 탭이 저장을 바꿨으면 그쪽을 다시 읽는다 — 안 그러면 묵은 캐시가 그 탭의 진행(미션 승리 등)을 통째로 덮어쓴다
  function syncFromStore() {
    if (!cache || saveState.failed || readOnly) return false;
    let raw = null;
    try { raw = store.get(SAVE_KEY); } catch (e) { return false; }
    if (!raw || raw === lastRaw) return false;
    let o = null;
    try { o = JSON.parse(raw); } catch (e) { return false; }
    lastRaw = raw;
    if (isObj(o) && typeof o.v === 'number' && o.v > CUR) { readOnly = true; return false; }   // 다른 탭이 더 새 판으로 올렸다 — 이 탭은 이제 읽기만
    let ep = epoch;
    try { ep = store.get(EP_KEY) || ''; } catch (e) { ep = epoch; }
    const wasReset = ep !== epoch;                       // 다른 탭이 처음부터 시작했다 — rev 가 낮아도 그 저장을 받는다
    if (!isObj(o) || !(wasReset || num(o.rev) > num(cache.rev))) return false;
    epoch = ep;
    const fresh = normalize(o, SZF.now());
    Object.keys(cache).forEach((k) => { delete cache[k]; });
    Object.assign(cache, fresh);
    curLang = null;
    return true;
  }
  const save = SZF.save = {
    get() { return cache || load(); },
    _reload() { cache = null; curLang = null; lastRaw = null; epoch = null; readOnly = false; saveState.failed = false; saveState.newer = false; saveState.bad = false; },
    migrate,
    cur: CUR,   // 이 페이지가 아는 저장 판 — 개척지 쓰기 함수가 더 새 판의 저장을 건드리지 않게 본다
    state: saveState,
    // 다른 탭이 바꾼 저장을 받아들인다. 바뀌었으면 true(화면은 'save' 이벤트로 다시 그린다)
    sync() { const ch = syncFromStore(); if (ch) SZF.emit('save', cache); return ch; },
    commit(fn) {
      const s = save.get();
      syncFromStore();
      let snap = null;
      try { snap = JSON.stringify(s); } catch (e) { snap = null; }
      try { fn(s); } catch (e) {
        // 중간에 던지면 되돌린다(자원이 반쯤 깎인 채 남지 않게)
        if (snap) {
          const back = JSON.parse(snap);
          Object.keys(s).forEach((k) => { delete s[k]; });
          Object.assign(s, back);
        }
        throw e;
      }
      sanitize(fill(s, defaults(0)));
      const now = SZF.now();
      materialiseBloc(s, weekOf(now));
      s.rev = Math.floor(num(s.rev)) + 1; s.upd = now; s.lastSeen = now;
      persist();
      SZF.emit('save', s);
      return s;
    },
    reset() {
      const now = SZF.now();
      // 옛 판에서 날아 둔 비행(미수령 결과·출격 장부·클래식 대기열)이 새 판에 들어오지 않게 비운다
      try { store.remove('szf_result'); store.remove('szf_run'); store.remove('szf_classic_q'); } catch (e) { /* 무시 */ }
      try { runMeta.clear(); } catch (e) { /* 아직 선언 전 */ }
      cache = normalize({}, now); cache.created = now;
      // 초기화 표지(세대)를 먼저 남긴다 — rev 는 0 으로 돌아가 다른 탭의 캐시보다 낮으니, 이 표지가 달라진 것으로 '초기화됐다'를 알린다
      epoch = Math.floor(now) + '.' + Math.random().toString(36).slice(2, 8);
      try { store.set(EP_KEY, epoch); } catch (e) { /* 표지를 못 남기면 다른 탭은 예전처럼 rev 로만 판단 */ }
      persist(); curLang = null;
      SZF.emit('save', cache);
      return cache;
    },
    exportCode() {
      const body = b64urlEnc(JSON.stringify(save.get()));
      return 'SZF1.' + body + '.' + fnv1a32(body).toString(36);
    },
    importCode(str) {
      str = String(str || '').replace(/\s+/g, '');
      if (str.length > MAX_CODE) return { ok: false, why: 'size' };
      const p = str.split('.');
      if (p.length !== 3 || p[0] !== 'SZF1') return { ok: false, why: 'format' };
      if (fnv1a32(p[1]).toString(36) !== p[2]) return { ok: false, why: 'sum' };
      let inc;
      try { inc = JSON.parse(b64urlDec(p[1])); } catch (e) { return { ok: false, why: 'parse' }; }
      if (!isObj(inc) || typeof inc.v !== 'number' || !isObj(inc.res)) return { ok: false, why: 'schema' };
      if (inc.v > CUR) return { ok: false, why: 'newer' };
      const now = SZF.now();
      inc = normalize(pickSave(inc), now);
      fresh();   // 다른 탭의 진행부터 받는다 — 묵은 캐시가 이기거나 비기면 그 진행을 통째로 지운다
      const cur = save.get();
      const pi = progressOf(inc); const pc = progressOf(cur);
      const incWins = pi > pc || (pi === pc && inc.rev > cur.rev); // 더 멀리 간 쪽이 남는다. 같으면 최근 것, 그것도 같으면 지금 것
      const win = incWins ? inc : clone(cur);
      const lose = incWins ? cur : inc;
      mergeMax(win, lose);
      win.rev = Math.max(inc.rev, cur.rev); // commit 이 +1 해서 양쪽보다 커진다
      if (!win.created) win.created = now;
      save.commit((s) => {
        Object.keys(s).forEach((k) => { delete s[k]; });
        Object.assign(s, win);
      });
      curLang = null;
      return { ok: true, took: incWins ? 'incoming' : 'current', rev: save.get().rev };
    }
  };
  // 별·기록·통계만 큰 쪽(자원·기술·거점은 합치지 않는다 = 이중 지급 방지)
  function mergeMax(w, l) {
    // 소속·조종사: 이긴 쪽에 소속이 없고 진 쪽에 있으면 통째로 넘겨받는다(변경 횟수·시즌 잠금과 함께) — 안 그러면 무료 첫 변경이 되살아난다
    if (isObj(l.bloc) && l.bloc.id && isObj(w.bloc) && !w.bloc.id) w.bloc = clone(l.bloc);
    if (isObj(l.set) && l.set.pilot && isObj(w.set) && !w.set.pilot) w.set.pilot = l.set.pilot;
    // 개척지(bs): 코어·자원과 같이 이긴 저장의 것이 통째로 간다(합치면 이중 지급). 단 이긴 쪽이 손대지 않았고 진 쪽이 아니면 넘겨받는다 —
    // 옛 코드(v1)를 가져와도 지은 개척지가 사라지지 않게
    if (bsUntouched(w.bs) && !bsUntouched(l.bs)) w.bs = clone(l.bs);
    // 성채전 기록(sg): 수령 장부·보유 지도·내 점수는 이긴 저장의 것을 통째로 쓴다(합집합은 보상을 되돌리면서 장부만 남겨 잃게 한다). 시계 최고값만 큰 쪽
    if (isObj(w.sg) && isObj(l.sg)) w.sg.hw = Math.max(num(w.sg.hw), num(l.sg.hw));
    Object.keys(l.mis).forEach((id) => {
      const b = l.mis[id];
      if (badKey(id) || !isObj(b)) return;
      if (!own(w.mis, id) || !isObj(w.mis[id])) { w.mis[id] = clone(b); return; }
      const a = w.mis[id];
      a.s = (a.s | b.s) & 7; a.b = Math.max(a.b, b.b); a.t = Math.max(a.t, b.t);
    });
    const n = Math.max(w.codex.length, l.codex.length);
    for (let i = 0; i < n; i++) w.codex[i] = (w.codex[i] || 0) | (l.codex[i] || 0);
    Object.keys(l.stats).forEach((k) => { if (typeof l.stats[k] === 'number') w.stats[k] = Math.max(num(w.stats[k]), l.stats[k]); });
    Object.keys(l.war.fr || {}).forEach((id) => {
      const b = l.war.fr[id];
      if (badKey(id) || !isObj(b)) return;
      if (!own(w.war.fr, id) || !isObj(w.war.fr[id])) { w.war.fr[id] = clone(b); return; }
      const a = w.war.fr[id];
      a.st = (num(a.st) | num(b.st)) & 7; a.w = Math.max(num(a.w), num(b.w)); // st 는 별 마스크 — 큰 값이 아니라 합집합
    });
  }

  /* ───────── 경제 ───────── */
  const D = () => { if (!SZF.data) throw new Error('SZF.data missing (20-data.js)'); return SZF.data; };
  const S = () => save.get();
  // 확인하기 전에 다른 탭이 저장한 것부터 받는다 — 묵은 캐시로 확인하고 두 번 받거나 부분 값으로 사는 일을 막는다(바뀌었으면 'save' 가 한 번 나간다)
  const fresh = () => { try { save.sync(); } catch (e) { /* 저장 읽기 실패는 현재 캐시로 */ } };
  const dest = (id) => D().DEST[id] || null;
  const popc = (m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
  const ZERO = () => ({ prp: 0, aly: 0, dat: 0 });
  const HOUR = 3600000;

  function stars(id) { const m = S().mis[id]; return m ? popc(m.s) : 0; }
  function totalStars() { const m = S().mis; let n = 0; Object.keys(m).forEach((k) => { n += popc(m[k].s); }); return n; }
  function colOf(id) { return S().col.find((c) => c.id === id) || null; }
  function hasTech(id) { return !!S().tech[id]; }

  function relayCount() { return S().col.filter((c) => c.b === 'relay').length; }
  function relayBonus() { const R = D().BUILD.relay; return Math.min(0.10, relayCount() * (R.bonus || 0.02)); }
  function capH() {
    const R = D().BUILD.relay;
    const st = Math.min(4, relayCount() * (R.capH || 1));
    return Math.min(12, 8 + st + (hasTech('relay') ? 4 : 0));
  }
  function rates() {
    const out = ZERO();
    const B = D().BUILD; const off = D().LEAN_OFF;
    const mul = 1 + relayBonus();
    const hooked = SZF.hooks.rateMul.length > 0;
    S().col.forEach((c) => {
      const b = B[c.b];
      if (!b || !b.res) return;
      const d = dest(c.id);
      // lean 이 없는 목적지는 성향 불이익이 없다(100%). 성향이 있는데 다른 건물이면 LEAN_OFF
      const eff = (!d || !d.lean || d.lean === c.b) ? 1 : off;
      out[b.res] += b.rate * c.lv * eff * (hooked ? mul * hookMul(d ? d.sec : 0) : mul);
    });
    return out;
  }
  /* 개척지 몫 — 36-outpostrules.js(SZFO)가 실려 있고 개척지가 하나라도 있을 때만. 코어 몫의 식은 한 글자도 안 바뀐다(위의 rates()).
   * 시계는 하나(s.claim)다: 개척지도 [claim, claim+capH] 창 안에서만 쌓이고, 수령·settle 이 코어 몫과 같이 비운다. */
  const OP_TTL = 5000;
  let opCache = null;   // pending() 용 미리보기 — {rev, bs, at, per, full}. 같은 저장·5초 안이면 구간 분할 계산을 다시 안 돈다
  function hasOutposts(s) {
    if (!(root.SZFO && isObj(s.bs) && isObj(s.bs.b) && Object.keys(s.bs.b).length)) return false;
    try { return (s.bs.v | 0) <= root.SZFO.V; } catch (e) { return false; }   // 더 새 판의 bs 는 읽지도 쓰지도 않는다(코어 몫만)
  }
  // 시계가 한때 앞서 있었다면 base.t 가 미래에 남는다 — 지금 시계로 당겨 쌓기가 다시 시작되게 한다(바뀐 것이 없으면 같은 객체)
  function clampBsClock(bs, now, claim) {
    let out = bs;
    Object.keys(bs.b).forEach((id) => {
      const b = bs.b[id];
      if (isObj(b) && (+b.t || 0) > now) {
        if (out === bs) out = Object.assign({}, bs, { b: Object.assign({}, bs.b) });
        out.b[id] = Object.assign({}, b, { t: Math.min(+b.t, Math.max(0, Math.min(now, +claim || now))) });   // 창의 시작(claim)으로 — 코어 몫과 같은 출발점
      }
    });
    return out;
  }
  // 개척지 환경: 거점 목록에서 relay 를 빼고 SZFO.eligible 인 곳만. SZFO 가 없으면 {}
  function outpostEnv(now) {
    const Z = root.SZFO; const out = {};
    if (!Z || !Z.eligible) return out;
    now = (now === undefined) ? SZF.now() : now;
    const s = S(); const cap = capH();
    s.col.forEach((c) => {
      if (c.b === 'relay') return;
      const d = dest(c.id);
      const e = d ? Z.eligible(d) : null;
      if (!e || !e.ok) return;
      out[c.id] = { id: c.id, lv: c.lv, kind: c.b, sec: e.sec, pal: e.pal, phi: e.phi, remote: e.remote, site: e.site, created: s.created, claim: s.claim, capH: cap, ot: (s.bs.ot | 0), now };
    });
    return out;
  }
  // 모듈 완공처럼 시간이 지나서 생기는 변화는 rev 가 안 바뀌어 미리보기가 5초 묵는다 — 화면이 알려 주면 바로 버린다(첫 가동 선물이 눈앞에서 보이게)
  function opPoke() { opCache = null; }
  // 개척지가 쌓은 양(코어와 같은 승수 — 중계 보너스 · 성채전 시계). exact 면 collectAll 로 정확히(다음 bs 도 돌려준다), 아니면 캐시된 미리보기
  function opShare(now, exact) {
    const z = { prp: 0, aly: 0, dat: 0, full: false, bs: null, any: false };
    const Z = root.SZFO; const s = S();
    if (!hasOutposts(s)) return z;
    let per; let full; let bs = null;
    try {
      if (exact) {
        const r = Z.collectAll(clampBsClock(s.bs, now, s.claim), outpostEnv(now), now);
        per = r.per; full = r.full; bs = r.bs;
      } else {
        const c = opCache;
        if (c && c.rev === s.rev && c.bs === s.bs && now >= c.at && now - c.at < OP_TTL) { per = c.per; full = c.full; }
        else {
          const r = Z.preview(clampBsClock(s.bs, now, s.claim), outpostEnv(now), now);
          per = r.per; full = r.full;
          opCache = { rev: s.rev, bs: s.bs, at: now, per, full };
        }
      }
      if (!Array.isArray(per)) return z;
    } catch (e) { return z; }   // 개척지 규칙의 오류는 개척지 몫만 잃는다 — 코어 수령·거점 세우기·올리기는 막지 않는다
    const mul = 1 + relayBonus(); const hooked = SZF.hooks.rateMul.length > 0;
    per.forEach((p) => {
      const m = hooked ? mul * hookMul(p.sec) : mul;
      z.prp += num(p.add.prp) * m; z.aly += num(p.add.aly) * m; z.dat += num(p.add.dat) * m;
    });
    z.full = !!full; z.bs = bs; z.any = true;
    return z;
  }
  // 쌓인 양(소수 포함). 받고 남은 소수(carry)를 얹는다 — 자주 받을수록 버림으로 손해 보던 것을 막는다
  function accr(now, exact) {
    const s = S(); const out = { prp: 0, aly: 0, dat: 0, full: false, any: false, bs: null };
    if (!s.col.length || !s.claim) return out;
    const el = now - s.claim;
    if (el <= 0) return out; // 시계 역행은 0
    const cap = capH() * HOUR;
    out.full = el >= cap;
    const h = Math.min(el, cap) / HOUR;
    const r = rates(); const c = isObj(s.carry) ? s.carry : {};
    out.prp = r.prp * h + num(c.prp); out.aly = r.aly * h + num(c.aly); out.dat = r.dat * h + num(c.dat);
    out.any = true;
    const op = opShare(now, !!exact);
    if (op.any) { out.prp += op.prp; out.aly += op.aly; out.dat += op.dat; if (op.full) out.full = true; out.bs = op.bs; }
    return out;
  }
  const whole = (a) => ({ prp: Math.floor(a.prp + 1e-9), aly: Math.floor(a.aly + 1e-9), dat: Math.floor(a.dat + 1e-9) });
  // 받고 남은 소수는 다음 번으로. 저장 한도에 닿아 있었으면 버린다(한도 위로 새지 않게)
  function takeCarry(x, a, got) {
    if (!isObj(x.carry)) x.carry = { prp: 0, aly: 0, dat: 0 };
    ['prp', 'aly', 'dat'].forEach((k) => { const f = a.full ? 0 : a[k] - got[k]; x.carry[k] = (f > 0 && f < 1) ? f : 0; });
  }
  function pending(now) {
    now = (now === undefined) ? SZF.now() : now;
    const a = accr(now, false); const out = whole(a);   // 개척지 몫은 5초 캐시 미리보기 — 티커가 불러도 가볍다
    out.full = a.full;
    return out;
  }
  function collect(now) {
    now = (now === undefined) ? SZF.now() : now;
    fresh();
    const s = S();
    if (s.claim && now < s.claim) { save.commit((x) => { x.claim = now; }); return ZERO(); } // 역행 복구
    const a = accr(now, true); const got = whole(a);
    if (!(got.prp || got.aly || got.dat)) return ZERO(); // 0 이면 시계를 밀지 않는다(소수 부분 보존)
    save.commit((x) => { x.res.prp += got.prp; x.res.aly += got.aly; x.res.dat += got.dat; takeCarry(x, a, got); x.claim = now; if (a.bs) x.bs = a.bs; });
    return got;
  }
  // 산출이 바뀌기 전에 쌓인 몫을 먼저 받아 둔다(새 거점이 지난 시간까지 거슬러 벌지 않게)
  function settle(x, now) {
    if (!x.col.length || !x.claim) { x.claim = now; return; }
    const a = accr(now, true);   // 거점을 세우거나 올리기 직전 — 코어 몫과 개척지 몫(레벨이 바뀌면 상한이 바뀐다)을 같이 받아 둔다
    if (!a.any) { x.claim = now; return; }
    const got = whole(a);
    x.res.prp += got.prp; x.res.aly += got.aly; x.res.dat += got.dat;
    takeCarry(x, a, got);
    x.claim = now;
    if (a.bs) x.bs = a.bs;
  }

  function foundCost() {
    const F = D().FOUND; const n = S().col.length;
    return n === 0 ? 0 : Math.round(F.base * Math.pow(F.mult, n));
  }
  function canFound(id) {
    const d = dest(id); const cost = foundCost();
    const r = { ok: false, cost, kinds: [] };
    if (!d) { r.why = 'dest'; return r; }
    if (d.kind === 'orbit' || d.kind === 'colony') r.kinds = ['ice', 'foundry', 'obs'];
    else if (d.kind === 'wp') r.kinds = ['relay'];
    if (!r.kinds.length) { r.why = 'kind'; return r; }
    if (colOf(id)) { r.why = 'have'; return r; }
    if (stars(id) < 1) { r.why = 'stars'; return r; }
    if (S().col.length >= 40) { r.why = 'full'; return r; }
    if (S().res.aly < cost) { r.why = 'aly'; return r; }
    r.ok = true;
    return r;
  }
  function found(id, kind) {
    fresh();
    const c = canFound(id);
    if (!c.ok) return { ok: false, why: c.why, cost: c.cost };
    if (c.kinds.indexOf(kind) < 0) return { ok: false, why: 'kind', cost: c.cost };
    const now = SZF.now();
    save.commit((x) => { settle(x, now); x.res.aly -= c.cost; x.col.push({ id, b: kind, lv: 1 }); });
    return { ok: true, cost: c.cost };
  }
  function upCost(id) {
    const c = colOf(id);
    if (!c || c.b === 'relay' || c.lv >= 5) return null;
    const u = D().UP[c.lv + 1];
    return u ? { aly: u.aly || 0, prp: u.prp || 0 } : null;
  }
  function upgrade(id) {
    fresh();
    const cost = upCost(id);
    if (!cost) return { ok: false, why: 'max' };
    const s = S();
    if (s.res.aly < cost.aly || s.res.prp < cost.prp) return { ok: false, why: 'res', cost };
    const now = SZF.now();
    save.commit((x) => {
      settle(x, now);
      x.res.aly -= cost.aly; x.res.prp -= cost.prp;
      x.col.find((c) => c.id === id).lv += 1;
    });
    return { ok: true, cost };
  }

  function techState() {
    const open = S().sec.open;
    return D().TECH.map((t) => ({ id: t.id, own: hasTech(t.id), cost: t.cost, locked: (t.sec || 1) > open }));
  }
  function buyTech(id) {
    fresh();
    const t = D().TECH.find((x) => x.id === id);
    if (!t) return { ok: false, why: 'tech' };
    if (hasTech(id)) return { ok: false, why: 'own' };
    if ((t.sec || 1) > S().sec.open) return { ok: false, why: 'locked' };
    if (S().res.dat < t.cost) return { ok: false, why: 'dat' };
    save.commit((x) => { x.res.dat -= t.cost; x.tech[id] = 1; });
    return { ok: true };
  }

  /* 지구 보급 */
  function podValue() {
    const E = D().EARTH; const open = S().sec.open;
    const m = 1 + E.perSector * (open - 1);
    return { prp: E.pod.prp * m, aly: E.pod.aly * m, dat: E.pod.dat * m };
  }
  function accrued(now) {
    const e = S().earth; const dn = dayNum(now);
    const add = e.lastDay === 0 ? 1 : Math.max(0, dn - e.lastDay);
    return Math.min(D().EARTH.maxPods, e.pods + add);
  }
  // 시계가 앞서 있을 때 받았으면 lastDay 가 미래다 — 오늘로 당겨 놓는다(오늘 몫은 없고 내일부터 다시 쌓인다)
  function healDay(now) {
    const dn = dayNum(now);
    if (S().earth.lastDay > dn + 1) save.commit((x) => { x.earth.lastDay = dn; });
  }
  function pods(now) {
    now = (now === undefined) ? SZF.now() : now;
    healDay(now);
    const n = accrued(now);
    return { n, nextMs: n >= D().EARTH.maxPods ? 0 : msToMidnight(now) };
  }
  function claimPods(now) {
    now = (now === undefined) ? SZF.now() : now;
    fresh();
    healDay(now);
    const n = accrued(now);
    if (n <= 0) return ZERO();
    const E = D().EARTH; const dn = dayNum(now);
    const e = S().earth;
    let streak = e.streak;
    if (e.lastDay === 0) streak = 1;
    else if (dn - e.lastDay === 1) streak += 1;
    else if (dn - e.lastDay > 1) streak = Math.max(1, streak - (dn - e.lastDay - 1)); // 빠진 날마다 -1, 0 은 안 됨
    streak = Math.min(streak, 1 + Math.round(E.streakMax / E.streakStep));
    const bonus = Math.min(E.streakMax, E.streakStep * (streak - 1));
    const v = podValue();
    const got = {
      prp: Math.floor(v.prp * n * (1 + bonus)),
      aly: Math.floor(v.aly * n * (1 + bonus)),
      dat: Math.floor(v.dat * n * (1 + bonus))
    };
    save.commit((x) => {
      x.res.prp += got.prp; x.res.aly += got.aly; x.res.dat += got.dat;
      x.earth.pods = 0; x.earth.lastDay = dn; x.earth.streak = streak;
    });
    return got;
  }

  /* 섹터 */
  function lastOf(n) {
    const d = D();
    const ids = d.ORDER.filter((id) => d.DEST[id].sec === n);
    return ids.find((id) => d.DEST[id].last) || ids[ids.length - 1] || null;
  }
  function sectorInfo(n) {
    const sc = D().SECTORS[n - 1];
    const s = S();
    const info = { state: 'locked', needStars: sc ? sc.needStars : 0, haveStars: totalStars(), jumpPrp: sc ? sc.jumpPrp : 0, havePrp: s.res.prp, finaleOk: true };
    if (!sc) { info.state = 'soon'; return info; }
    if (n > 1) { const l = lastOf(n - 1); info.finaleOk = !!l && stars(l) >= 1; }
    if (n <= s.sec.open) { info.state = 'open'; return info; }
    if (!sc.live) { info.state = 'soon'; return info; }
    const conds = n === s.sec.open + 1 && info.finaleOk && info.haveStars >= info.needStars && info.havePrp >= info.jumpPrp;
    info.state = conds ? 'ready' : 'locked';
    return info;
  }
  const sectorState = (n) => sectorInfo(n).state;
  function openSector(n) {
    fresh();
    const info = sectorInfo(n);
    if (info.state !== 'ready') return { ok: false, why: info.state };
    save.commit((x) => { x.res.prp -= info.jumpPrp; x.sec.open = n; });
    return { ok: true };
  }

  /* 미션 길목 */
  function available(id) {
    const d = D(); const t = d.DEST[id];
    if (!t) return false;
    const sc = d.SECTORS[t.sec - 1];
    if (!sc || !sc.live || t.sec > S().sec.open) return false;
    const i = d.ORDER.indexOf(id);
    return i <= 0 || stars(d.ORDER[i - 1]) >= 1;
  }
  function current() {
    const o = D().ORDER;
    for (let i = 0; i < o.length; i++) if (available(o[i]) && stars(o[i]) < 1) return o[i];
    return null;
  }
  const mercySuggested = (id) => { const m = S().mis[id]; return !!m && m.f >= 2; };

  /* 하루 임무 */
  function dailyInfo(now) {
    now = (now === undefined) ? SZF.now() : now;
    const dn = dayNum(now);
    const dl = S().daily;
    if (dl.day === dn && dl.id) return { id: dl.id, done: !!dl.done, day: dn };
    const cur = current();
    const cand = D().ORDER.filter((id) => available(id) && (stars(id) >= 1 || id === cur));
    if (!cand.length) return { id: '', done: false, day: dn };
    const id = cand[fnv1a32(String(ymdOf(dn))) % cand.length];
    save.commit((x) => { x.daily = { day: dn, id, done: 0 }; });
    return { id, done: false, day: dn };
  }

  /* 계약 */
  let runCtr = 0;
  const runMeta = new Map();
  function techClamp() {
    const out = { hearts: 0, fuel: 0, iframeMs: 0, startItems: [] };
    D().TECH.forEach((t) => {
      if (!hasTech(t.id) || !t.eff) return;
      const e = t.eff;
      if (e.hearts) out.hearts += e.hearts;
      if (e.fuel) out.fuel += e.fuel;
      if (e.iframeMs) out.iframeMs += e.iframeMs;
      if (e.startItems) e.startItems.forEach((it) => out.startItems.push(it));
    });
    out.hearts = clamp(out.hearts, 0, 1); out.fuel = clamp(out.fuel, 0, 0.25);
    out.iframeMs = clamp(out.iframeMs, 0, 500); out.startItems = out.startItems.slice(0, 1);
    return out;
  }
  function contract(id, opts) {
    opts = opts || {};
    const d = dest(id);
    if (!d) throw new Error('no dest ' + id);
    const now = SZF.now();
    const m = d.mission;
    const mercy = opts.mercy === undefined ? mercySuggested(id) : !!opts.mercy;
    /* 도전장(opts.seed): 같은 목적지 id 에 보낸 사람의 씨앗만 고정한다. 하루 임무가 될 수 없고(daily 0), 장부에 ch 표시가 남는다 */
    const chSeed = opts.seed === undefined ? 0 : Math.floor(Number(opts.seed));
    const isCh = chSeed >= 1 && chSeed <= 0x7ffffffe;
    let isDaily = false;
    if (opts.daily && !isCh) { const di = dailyInfo(now); isDaily = di.id === id && !di.done; }
    let seed = 50000 + 37 * d.n;
    if (isDaily) seed = 100000 + (fnv1a32(ymdOf(dayNum(now)) + '|' + id) % 900000);
    if (isCh) seed = chSeed;
    return contractFor({
      id, seed, z0: m.z0, capMs: m.capMs, goal: m.goal, feat: m.feat, limits: m.limits, mods: m.mods || {}, mercy: mercy ? 1 : 0
    }, { cv: opts.cv, dest: d, daily: isDaily, meta: isCh ? { ch: 1 } : undefined });
  }
  /* 계약 한 장을 짓고 장부(run·meta·szf_run)를 적는다 — DEST 표의 한 줄(contract)이든 표에 없는 계약(성채 비행)이든 같은 길.
     spec: { id, seed, z0, capMs, goal, feat, limits, mods, mercy, tech? }  tech 가 없으면 허브의 기술 보너스(techClamp), 있으면 그 값 그대로(성채 비행은 전부 0).
     o: { cv, dest:{scene,name}, daily, meta:{…} }  meta 의 칸은 결과가 돌아왔을 때 metaOf(run) 로 읽힌다(귀속할 주·날 같은 것). */
  function contractFor(spec, o) {
    o = o || {};
    if (!spec || typeof spec !== 'object' || typeof spec.id !== 'string' || !spec.id) throw new Error('bad spec');
    const d = o.dest || null;
    const now = SZF.now();
    const id = spec.id;
    const run = id + '.' + now.toString(36) + '.' + (++runCtr).toString(36) + Math.floor(Math.random() * 1296).toString(36);
    const scene = d && d.scene ? d.scene : (spec.bg && spec.bg.scene) || '';
    const c = {
      v: 1, id, run, seed: spec.seed, cv: o.cv === undefined ? SZF.CV : o.cv,
      z0: spec.z0, capMs: spec.capMs, goal: clone(spec.goal), feat: clone(spec.feat), limits: clone(spec.limits), mods: clone(spec.mods || {}),
      tech: spec.tech ? clone(spec.tech) : techClamp(), bg: { scene }, mercy: spec.mercy ? 1 : 0, lang: SZF.lang
    };
    /* 보이는 것만(서명에 들어가지 않는다): 조종사 표정표 · 후원 연합 색 */
    try { const pv = SZF.cast && SZF.cast.url && SZF.cast.url(SZF.cast.pilot()); if (typeof pv === 'string') c.pv = pv; } catch (e) { /* 그림 없음 */ }
    try { const bi = bloc(); const bh = bi && SZF.data && SZF.data.BLOCS && SZF.data.BLOCS[bi] && SZF.data.BLOCS[bi].hex; if (typeof bh === 'string' && /^#[0-9a-fA-F]{6}$/.test(bh)) c.bc = bh; } catch (e) { /* 소속 없음 */ }
    /* 미션 이름(조종석 띠에 한 줄) — 현재 언어, 없으면 영어·한국어. 서명에는 들어가지 않는다 */
    try { const nn = d && d.name && (d.name[SZF.lang] || d.name.en || d.name.ko); if (typeof nn === 'string') c.mn = nn.slice(0, 24); } catch (e) { /* 이름 없음 */ }
    const meta = Object.assign({ run, id, seed: spec.seed, mercy: c.mercy, daily: o.daily ? 1 : 0, day: dayNum(now), at: now }, isObj(o.meta) ? clone(o.meta) : {});
    runMeta.set(run, meta);
    if (runMeta.size > 6) runMeta.delete(runMeta.keys().next().value);
    try { store.set('szf_run', JSON.stringify(meta)); } catch (e) { /* 무시 */ }
    return c;
  }
  function metaOf(run) {
    if (runMeta.has(run)) return runMeta.get(run);
    try { const m = JSON.parse(store.get('szf_run') || 'null'); if (m && m.run === run) return m; } catch (e) { /* 무시 */ }
    return null;
  }

  /* 결과 서명 (장난 방지 수준) */
  /* 정식 형식 = 엔진(스페이스-Z sz:mod:mis)이 만드는 그대로: fnv1a32( v|id|seed|true/false|relMs|JSON(stats) ) 의 16진 8자리.
     stats 의 키 순서는 엔진이 만든 순서가 postMessage·localStorage 를 거쳐도 유지된다. 다른 철자(36진수·십진수)는 받지 않는다. */
  const sigCanon = (r) => [r.v, r.id, r.seed, !!r.won, r.relMs, JSON.stringify(r.stats || {})].join('|');
  const hex8 = (h) => (h >>> 0).toString(16).padStart(8, '0');
  const sigOf = (r) => hex8(fnv1a32(sigCanon(r)));
  function verifySig(r) {
    return typeof r.sig === 'string' && r.sig === sigOf(r);
  }
  function sign(r) { r.sig = sigOf(r); return r; }

  /* 별 판정 */
  function starsOf(id, r, opts) {
    const d = dest(id); const out = [0, 0, 0];
    if (!d || !r || !r.won) return out;
    const st = r.stats || {};
    const mercy = opts && opts.mercy !== undefined ? !!opts.mercy : !!r.mercy;
    (d.stars || []).slice(0, 3).forEach((c, i) => {
      let ok = false; const n = c.n;
      switch (c.t) {
        case 'win': ok = true; break;
        case 'hearts': ok = num(r.hearts) >= n; break;
        case 'hits': ok = num(st.hits, 99) <= n; break;
        case 'graze': ok = num(st.graze) >= n; break;
        case 'links': ok = num(st.links) >= n; break;
        case 'combo': ok = num(st.comboMax) >= n; break;
        case 'fever': ok = num(st.fever) >= n; break;
        case 'fuel': ok = num(st.fuelEnd) >= n; break;
        default: ok = false;
      }
      out[i] = ok ? 1 : 0;
    });
    if (mercy) out[2] = 0; // 회수 드론: 최대 2개
    return out;
  }

  function readySet() {
    const o = [];
    for (let n = 2; n <= 8; n++) if (sectorState(n) === 'ready') o.push(n);
    return o;
  }

  function applyResult(r) {
    const out = { ok: false, won: false, gained: ZERO(), newStars: 0, stars: 0, first: false, unlocked: [], daily: false, dup: false, invalid: false };
    if (!r || typeof r !== 'object' || !dest(r.id) || typeof r.run !== 'string' || !r.run || !verifySig(r)) { out.invalid = true; return out; }
    fresh();
    // 이 저장에서 지금 날 수 없는 미션(잠긴 섹터·앞 미션 미클리어)의 결과는 무효 — 허브는 그런 출격을 띄우지 않는다(옛 저장의 남은 결과가 새 저장에 들어오는 길도 막는다)
    if (!available(r.id)) { out.invalid = true; clearPending(r.run); return out; }
    const d = dest(r.id);
    const s0 = S();
    if (s0.seen.indexOf(r.run) >= 0) { out.dup = true; out.won = !!r.won; clearPending(r.run); return out; }
    const meta = metaOf(r.run);
    const won = !!r.won;
    out.won = won;
    // 엔진이 계약을 거절했거나(cv) 스스로 나간(quit) 판은 비행으로 세지 않는다
    if (!won && (r.reason === 'cv' || r.reason === 'quit')) {
      save.commit((x) => { x.seen.push(r.run); x.seen = x.seen.slice(-8); });
      clearPending(r.run);
      out.ok = true; out.noop = true; out.stars = stars(r.id);
      return out;
    }
    const mercy = meta ? !!meta.mercy : !!r.mercy;
    const bits = starsOf(r.id, r, { mercy });
    const mask = bits[0] | (bits[1] << 1) | (bits[2] << 2);
    const prevMask = (s0.mis[r.id] || { s: 0 }).s;
    const newMask = mask & ~prevMask;
    const newStars = popc(newMask);
    const sec = d.sec; const R = D().REWARD;
    const base = R.base(sec);
    // 하루 임무는 '출격한 날' 기준 — 비행 중에 자정이 지나도 보너스를 잃지 않는다(같은 판은 seen 이 한 번만 받게 막는다)
    let dailyHit = false; let runDay = 0;
    if (won && meta && meta.daily) {
      runDay = num(meta.day) || dayNum(num(meta.at) || SZF.now());
      const dl = s0.daily;
      if (dl.day === runDay) dailyHit = dl.id === r.id && !dl.done;
      else if (dl.day > runDay) dailyHit = true;
    }
    const g = ZERO();
    let first = false;
    if (won) {
      first = !(prevMask & 1);
      const mult = first ? 1 : R.replay;
      const dm = dailyHit ? R.daily : 1;
      g.aly = Math.floor(base.aly * mult * dm);
      g.prp = Math.floor(base.prp * mult * dm);
      const specMul = 1 + (hasTech('spec') ? (techEff('spec', 'datMul') || 0) : 0);
      g.dat = Math.floor((base.dat * mult + newStars * R.starDat(sec)) * specMul * dm);
    } else {
      const p = clamp(num(r.prog), 0, 1);
      const f = R.failMin + R.failSpan * p;
      g.aly = Math.floor(base.aly * f); g.prp = Math.floor(base.prp * f);
    }
    const beforeReady = readySet();
    const hadStar = stars(r.id) > 0;
    save.commit((x) => {
      x.res.prp += g.prp; x.res.aly += g.aly; x.res.dat += g.dat;
      const m = x.mis[r.id] = x.mis[r.id] || { s: 0, b: 0, t: 0, f: 0 };
      m.s |= mask; m.b = Math.max(m.b, num(r.relMs)); m.t += 1; m.f = won ? 0 : m.f + 1;
      x.stats.flights += 1; if (won) x.stats.wins += 1; if (r.reason === 'pod') x.stats.pods += 1;
      x.stats.ms += Math.max(0, Math.floor(num(r.relMs)));
      if (dailyHit && x.daily.day === runDay) x.daily.done = 1;
      x.seen.push(r.run); x.seen = x.seen.slice(-8);
    });
    clearPending(r.run);
    if (won && !hadStar && canFound(r.id).kinds.length) out.unlocked.push('found:' + r.id);
    readySet().forEach((n) => { if (beforeReady.indexOf(n) < 0) out.unlocked.push('sector:' + n); });
    out.ok = true; out.gained = g; out.newStars = newStars; out.stars = stars(r.id); out.first = won && first; out.daily = dailyHit;
    return out;
  }
  function techEff(id, key) { const t = D().TECH.find((x) => x.id === id); return t && t.eff ? t.eff[key] : 0; }
  function clearPending(run) {
    save.get();
    if (readOnly) return;   // 더 새 판의 저장 — 이 판은 받은 척하며 지우지 않는다(다음 판이 받는다)
    try { const m = JSON.parse(store.get('szf_run') || 'null'); if (m && m.run === run) store.remove('szf_run'); } catch (e) { /* 무시 */ }
    try {
      const raw = store.get('szf_result');
      if (!raw) return;
      let p = null; try { p = JSON.parse(raw); } catch (e) { p = null; }
      if (!p || p.run === run) store.remove('szf_result');
    } catch (e) { /* 무시 */ }
  }
  // 페이지가 죽는 바람에 못 받은 결과를 주워 온다
  function claimPending() {
    save.get();   // 읽기 전용 여부는 저장을 읽어야 안다
    if (readOnly) return null;
    let raw = null;
    try { raw = store.get('szf_result'); } catch (e) { raw = null; }
    if (!raw) return null;
    let p = null;
    try { p = JSON.parse(raw); } catch (e) { p = null; }
    if (!p) { try { store.remove('szf_result'); } catch (e) { /* */ } return null; }
    // 성채 비행(id 가 k2~k5)은 목적지 표에 없다 — 성채전 컨트롤러가 받는다
    const isKeep = typeof p.id === 'string' && /^k\d$/.test(p.id) && SZF.siege && typeof SZF.siege.applyFlight === 'function';
    const res = isKeep ? SZF.siege.applyFlight(p) : applyResult(p);
    try { store.remove('szf_result'); } catch (e) { /* */ }
    if (!res.ok || res.dup || res.noop) return null;
    res.id = p.id;
    return res;
  }

  /* 클래식 다리 */
  function drainClassic(now) {
    now = (now === undefined) ? SZF.now() : now;
    save.get();
    if (readOnly) return 0;
    let raw = null;
    try { raw = store.get('szf_classic_q'); } catch (e) { raw = null; }
    if (!raw) return 0;
    try { store.remove('szf_classic_q'); } catch (e) { /* */ }
    let q = null;
    try { q = JSON.parse(raw); } catch (e) { return 0; }
    if (!Array.isArray(q) || !q.length) return 0;
    q = q.slice(0, 5);
    const dn = dayNum(now); let total = 0;
    save.commit((x) => {
      if (x.cl.day !== dn) { x.cl.day = dn; x.cl.dat = 0; }
      q.forEach((e) => {
        if (!isObj(e) || typeof e.run !== 'string' || !e.run) return;
        const key = 'c:' + e.run;
        if (x.seen.indexOf(key) >= 0) return;
        x.seen.push(key); x.seen = x.seen.slice(-8);
        const per = Math.min(40, Math.floor(Math.min(Math.max(0, num(e.ms)), 400000) / 10000) + 2 * Math.max(0, Math.floor(num(e.links))));
        const g = Math.max(0, Math.min(per, 40 - x.cl.dat));
        x.cl.dat += g; x.res.dat += g; total += g;
      });
    });
    return total;
  }

  // 서버가 정한 소량 보상(빛 우편·감사·시즌)을 자원에 더한다. 0 이상의 정수만, 칸당 1000 상한. 더한 양을 돌려준다
  function grantAmount(r) {
    const g = ZERO();
    ['prp', 'aly', 'dat'].forEach((k) => { g[k] = clamp(Math.floor(num(r && r[k])), 0, 1000); });
    return g;
  }
  function grant(r) {
    const g = grantAmount(r);
    if (!(g.prp || g.aly || g.dat)) return g;
    save.commit((x) => { x.res.prp += g.prp; x.res.aly += g.aly; x.res.dat += g.dat; });
    return g;
  }
  // 이미 열린 commit 안에서(초안 x) 같은 양을 더한다 — 보상과 장부를 같은 저장 한 번에 적으려는 호출자용. 더한 양을 돌려준다
  function grantInto(x, r) {
    const g = grantAmount(r);
    x.res.prp += g.prp; x.res.aly += g.aly; x.res.dat += g.dat;
    return g;
  }
  // 포드 n 개의 값(지구 보급 포드와 같은 식, 연속 출석 보너스 없음). 성채전 포드가 earth.pods 를 건드리지 않고 자원으로만 받게
  function podRes(n) {
    const v = podValue(); n = Math.max(0, num(n));
    return { prp: Math.floor(v.prp * n), aly: Math.floor(v.aly * n), dat: Math.floor(v.dat * n) };
  }

  /* ───────── 소속(후원 연합) — 규칙: docs/spacez_frontier/SIEGE.md §1 ───────── */
  function effBloc(b, week) { return (b.next && week >= b.eff) ? b.next : b.id; }
  function bloc() { const id = effBloc(S().bloc, weekOf(SZF.now())); return id || null; }
  function blocState() {
    const now = SZF.now(); const wk = weekOf(now); const ssn = seasonOf(wk); const b = S().bloc;
    const id = effBloc(b, wk);
    const lockedNow = !!id && b.n > 0 && b.chg >= ssn;   // 시계를 되돌려도(chg 가 지금 시즌보다 앞서도) 잠긴 채다
    return {
      id: id || null, next: (b.next && wk < b.eff) ? b.next : '', eff: (b.next && wk < b.eff) ? b.eff : 0,
      canChange: !lockedNow, freeLeft: (id && b.n === 0) ? 1 : 0, unlockWeek: lockedNow ? (Math.max(ssn, b.chg) + 1) * 4 : 0
    };
  }
  function setBloc(id) {
    if (BLOC_IDS.indexOf(id) < 0) return { ok: false, error: 'bad', until: 0 };
    fresh();
    const now = SZF.now(); const wk = weekOf(now); const ssn = seasonOf(wk);
    let res = { ok: true, eff: 0 };
    SZF.hooks.preBloc.forEach((fn) => { try { fn(); } catch (e) { /* 소속 변경을 막지 않는다 */ } });
    save.commit((s) => {
      materialiseBloc(s, wk);
      const b = s.bloc;
      if (!b.id) { b.id = id; b.since = wk; b.next = ''; b.eff = 0; return; }            // 첫 등록: 바로
      if (b.n > 0 && b.chg >= ssn) { res = { ok: false, error: 'locked', until: (Math.max(ssn, b.chg) + 1) * 4 }; return; }   // 시즌에 한 번(예약 중이어도)
      if (b.next) {                                                                          // 예약 중(첫 변경의 주말 예약): 되돌리거나 바꿔 예약
        if (id === b.id) { b.next = ''; b.eff = 0; return; }
        if (id !== b.next) b.next = id;
        res = { ok: true, eff: b.eff }; return;
      }
      if (id === b.id) return;                                                               // 이미 그 소속
      if (b.n === 0) {                                                                       // 첫 변경은 무료 — 주말이면 다음 월요일
        b.n = 1;
        if (dowOf(now) >= 5) { b.next = id; b.eff = wk + 1; res = { ok: true, eff: b.eff }; } else { b.id = id; }
        return;
      }
      b.n += 1; b.chg = ssn; b.next = id; b.eff = wk + 1; res = { ok: true, eff: b.eff };
    });
    return res;
  }
  // 로그인한 사람은 서버가 기준 — 서버 값을 기기에 덮어쓴다(변경 횟수·시즌 잠금은 건드리지 않는다)
  function adoptBloc(id, next, eff) {
    if (isObj(next)) { eff = next.eff; next = next.next; }
    if (BLOC_IDS.indexOf(id) < 0) return false;
    const nx = BLOC_IDS.indexOf(next) >= 0 && next !== id ? next : '';
    const ef = nx ? Math.max(0, Math.floor(num(eff))) : 0;
    const b = S().bloc;
    if (b.id === id && b.next === nx && b.eff === ef) return false;
    const wk = weekOf(SZF.now());
    save.commit((s) => { s.bloc.id = id; s.bloc.next = nx; s.bloc.eff = ef; if (!s.bloc.since) s.bloc.since = wk; });
    return true;
  }

  SZF.econ = {
    bloc, blocState, setBloc, adoptBloc,
    grant, grantInto, podRes, contractFor, metaOf, verifySig, clearPending, rates, capH, pending, collect, canFound, found, upCost, upgrade, techState, buyTech,
    pods, claimPods, stars, totalStars, sectorInfo, sectorState, openSector,
    contract, applyResult, starsOf, daily: dailyInfo, drainClassic, mercySuggested,
    claimPending, available, current, sigOf, sign, relayBonus, outpostEnv, opPoke
  };

  /* ───────── 소리 (WebAudio 합성, 파일 없음) ───────── */
  const SFX = {
    tap: [{ f: 880, d: 0.05, v: 0.5 }],
    open: [{ f: 523, d: 0.08 }, { f: 784, t: 0.06, d: 0.12 }],
    launch: [{ f: 110, f2: 880, d: 0.7, ty: 'triangle', v: 0.6 }, { f: 220, f2: 1320, t: 0.1, d: 0.6, ty: 'sine', v: 0.3 }],
    star1: [{ f: 659, d: 0.25, v: 0.7 }],
    star2: [{ f: 659, d: 0.14 }, { f: 784, t: 0.12, d: 0.28 }],
    star3: [{ f: 659, d: 0.12 }, { f: 784, t: 0.1, d: 0.12 }, { f: 988, t: 0.2, d: 0.4 }, { f: 1976, t: 0.2, d: 0.4, v: 0.2 }],
    coin: [{ f: 988, d: 0.07, ty: 'square', v: 0.25 }, { f: 1319, t: 0.07, d: 0.18, ty: 'square', v: 0.25 }],
    found: [{ f: 392, d: 0.14 }, { f: 494, t: 0.1, d: 0.14 }, { f: 587, t: 0.2, d: 0.14 }, { f: 784, t: 0.3, d: 0.4 }],
    beam: [{ f: 400, f2: 1200, d: 0.55, v: 0.35 }],
    tech: [{ f: 523, d: 0.08 }, { f: 659, t: 0.07, d: 0.08 }, { f: 784, t: 0.14, d: 0.08 }, { f: 1047, t: 0.21, d: 0.3 }],
    pod: [{ f: 440, d: 0.12 }, { f: 554, t: 0.1, d: 0.12 }, { f: 659, t: 0.2, d: 0.3 }],
    deny: [{ f: 170, d: 0.09, ty: 'square', v: 0.2 }, { f: 150, t: 0.11, d: 0.12, ty: 'square', v: 0.2 }],
    win: [{ f: 523, d: 0.14 }, { f: 659, t: 0.12, d: 0.14 }, { f: 784, t: 0.24, d: 0.14 }, { f: 1047, t: 0.36, d: 0.5 }],
    lose: [{ f: 392, d: 0.25, v: 0.5 }, { f: 330, t: 0.22, d: 0.25, v: 0.5 }, { f: 262, t: 0.44, d: 0.5, v: 0.5 }],
    warMove: [{ f: 330, f2: 392, d: 0.12, v: 0.4 }],
    warClash: [{ f: 110, f2: 60, d: 0.3, ty: 'sawtooth', v: 0.3 }, { f: 165, f2: 90, t: 0.03, d: 0.25, ty: 'triangle', v: 0.3 }],
    warFlip: [{ f: 523, f2: 784, d: 0.18, v: 0.5 }],
    warWin: [{ f: 392, d: 0.15 }, { f: 523, t: 0.14, d: 0.15 }, { f: 659, t: 0.28, d: 0.15 }, { f: 784, t: 0.42, d: 0.15 }, { f: 1047, t: 0.56, d: 0.7 }]
  };
  let actx = null; let master = null; let lastAt = {};
  const AC = () => root.AudioContext || root.webkitAudioContext || null;
  const audio = SZF.audio = {
    unlock() {
      if (actx) { try { if (actx.state === 'suspended') actx.resume(); } catch (e) { /* */ } return true; }
      const C = AC();
      if (!C) return false;
      try {
        actx = new C();
        master = actx.createGain(); master.gain.value = 0.22; master.connect(actx.destination);
        if (actx.state === 'suspended') actx.resume();
        return true;
      } catch (e) { actx = null; return false; }
    },
    sfx(name) {
      if (!actx || !master || S().set.mute) return false;
      const seq = SFX[name];
      if (!seq) return false;
      const t0 = actx.currentTime;
      if (lastAt[name] !== undefined && t0 - lastAt[name] < 0.03) return false; // 같은 소리 겹침 방지
      lastAt[name] = t0;
      try {
        seq.forEach((n) => {
          const o = actx.createOscillator(); const g = actx.createGain();
          const st = t0 + (n.t || 0); const v = (n.v || 0.6);
          o.type = n.ty || 'sine';
          o.frequency.setValueAtTime(n.f, st);
          if (n.f2) o.frequency.exponentialRampToValueAtTime(n.f2, st + n.d);
          g.gain.setValueAtTime(0.0001, st);
          g.gain.linearRampToValueAtTime(v, st + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, st + n.d + 0.05);
          o.connect(g); g.connect(master);
          o.start(st); o.stop(st + n.d + 0.08);
        });
        return true;
      } catch (e) { return false; }
    },
    // 개척지 소리처럼 다른 파일이 소리 정의를 더한다 — 같은 이름은 덮는다. 더한 개수를 돌려준다
    add(map) {
      let n = 0;
      if (isObj(map)) Object.keys(map).forEach((k) => { if (!badKey(k) && Array.isArray(map[k]) && map[k].length) { SFX[k] = map[k]; n++; } });
      return n;
    },
    setMute(b) {
      const v = b ? 1 : 0;
      if (S().set.mute !== v) save.commit((x) => { x.set.mute = v; });
      return !!v;
    },
    isMuted() { return !!S().set.mute; },
    _reset() { actx = null; master = null; lastAt = {}; }
  };

  /* ───────── 광고 훅 (빈 구현 — 애드센스 승인 뒤 채운다) ───────── */
  SZF.ads = { slot(id, ctx) { return Promise.resolve({ shown: false }); } };

  /* ───────── 공용 낱말 ───────── */
  SZF.i18n.add({
    ko: {
      'res.prp': '추진제', 'res.aly': '합금', 'res.dat': '관측 데이터', collect: '수령', launch: '출격', retry: '다시', back: '뒤로',
      locked: '잠김', soon: '곧 열림', free: '무료', level: 'Lv {n}', perHour: '{n}/시간', full: '가득', podHome: '캡슐 회수',
      win: '성공!', found: '거점 세우기', upgrade: '올리기', buy: '구입', owned: '보유', need: '{n} 필요', ok: '확인', cancel: '취소',
      close: '닫기', sound: '소리', daily: '오늘의 임무', supply: '지구 보급', sector: '섹터 {n}', mission: '미션', stars: '별',
      'sv.fail': '이 브라우저에서는 진행이 저장되지 않아요. 기지 > 설정에서 저장 코드를 받아 두세요', 'sv.bad': '저장을 읽지 못해 새로 시작했어요', 'sv.newer': '더 새 버전에서 만든 저장이에요. 새로고침해 주세요',
      'tab.map': '은하', 'tab.colony': '식민지', 'tab.war': '연합전', 'tab.base': '기지'
    },
    en: {
      'res.prp': 'Propellant', 'res.aly': 'Alloy', 'res.dat': 'Data', collect: 'Collect', launch: 'Launch', retry: 'Retry', back: 'Back',
      locked: 'Locked', soon: 'Coming soon', free: 'Free', level: 'Lv {n}', perHour: '{n}/h', full: 'Full', podHome: 'Capsule recovered',
      win: 'Cleared!', found: 'Found base', upgrade: 'Upgrade', buy: 'Buy', owned: 'Owned', need: 'Need {n}', ok: 'OK', cancel: 'Cancel',
      close: 'Close', sound: 'Sound', daily: 'Daily mission', supply: 'Earth supply', sector: 'Sector {n}', mission: 'Mission', stars: 'Stars',
      'sv.fail': 'Progress is not being saved in this browser. Get a save code in Base > Settings', 'sv.bad': 'Couldn\'t read the saved game, so a new one started', 'sv.newer': 'This save was made by a newer version. Please reload',
      'tab.map': 'Galaxy', 'tab.colony': 'Colony', 'tab.war': 'War', 'tab.base': 'Base'
    },
    ja: {
      'res.prp': '推進剤', 'res.aly': '合金', 'res.dat': '観測データ', collect: '受け取る', launch: '出撃', retry: '再挑戦', back: '戻る',
      locked: 'ロック中', soon: '近日公開', free: '無料', level: 'Lv {n}', perHour: '{n}/時', full: '満タン', podHome: 'カプセル回収',
      win: '成功!', found: '拠点を築く', upgrade: '強化', buy: '購入', owned: '所持', need: '{n} 必要', ok: 'OK', cancel: 'キャンセル',
      close: '閉じる', sound: 'サウンド', daily: '今日のミッション', supply: '地球補給', sector: 'セクター{n}', mission: 'ミッション', stars: '星',
      'sv.fail': 'このブラウザでは進行が保存されません。基地 > 設定でセーブコードを控えてください', 'sv.bad': 'セーブを読み込めず、新しく始めました', 'sv.newer': '新しいバージョンのセーブです。再読み込みしてください',
      'tab.map': '銀河', 'tab.colony': '植民地', 'tab.war': '連合戦', 'tab.base': '基地'
    },
    zh: {
      'res.prp': '推进剂', 'res.aly': '合金', 'res.dat': '观测数据', collect: '领取', launch: '出击', retry: '重试', back: '返回',
      locked: '未解锁', soon: '即将开放', free: '免费', level: 'Lv {n}', perHour: '{n}/时', full: '已满', podHome: '胶囊回收',
      win: '成功!', found: '建立据点', upgrade: '升级', buy: '购买', owned: '已拥有', need: '需要 {n}', ok: '确定', cancel: '取消',
      close: '关闭', sound: '声音', daily: '今日任务', supply: '地球补给', sector: '星区 {n}', mission: '任务', stars: '星',
      'sv.fail': '此浏览器无法保存进度。请在 基地 > 设置 中获取存档码', 'sv.bad': '无法读取存档，已重新开始', 'sv.newer': '这是更新版本的存档,请刷新页面',
      'tab.map': '银河', 'tab.colony': '殖民地', 'tab.war': '联盟战', 'tab.base': '基地'
    },
    es: {
      'res.prp': 'Propelente', 'res.aly': 'Aleación', 'res.dat': 'Datos', collect: 'Recoger', launch: 'Lanzar', retry: 'Reintentar', back: 'Atrás',
      locked: 'Bloqueado', soon: 'Próximamente', free: 'Gratis', level: 'Nv {n}', perHour: '{n}/h', full: 'Lleno', podHome: 'Cápsula recuperada',
      win: '¡Éxito!', found: 'Fundar base', upgrade: 'Mejorar', buy: 'Comprar', owned: 'Obtenido', need: 'Faltan {n}', ok: 'OK', cancel: 'Cancelar',
      close: 'Cerrar', sound: 'Sonido', daily: 'Misión diaria', supply: 'Suministro terrestre', sector: 'Sector {n}', mission: 'Misión', stars: 'Estrellas',
      'sv.fail': 'Este navegador no guarda el progreso. Consigue un código en Base > Ajustes', 'sv.bad': 'No se pudo leer la partida; se empezó una nueva', 'sv.newer': 'Partida creada con una versión más nueva. Recarga la página',
      'tab.map': 'Galaxia', 'tab.colony': 'Colonia', 'tab.war': 'Guerra', 'tab.base': 'Base'
    },
    pt: {
      'res.prp': 'Propelente', 'res.aly': 'Liga', 'res.dat': 'Dados', collect: 'Coletar', launch: 'Lançar', retry: 'Tentar de novo', back: 'Voltar',
      locked: 'Bloqueado', soon: 'Em breve', free: 'Grátis', level: 'Nv {n}', perHour: '{n}/h', full: 'Cheio', podHome: 'Cápsula recuperada',
      win: 'Sucesso!', found: 'Fundar base', upgrade: 'Melhorar', buy: 'Comprar', owned: 'Obtido', need: 'Faltam {n}', ok: 'OK', cancel: 'Cancelar',
      close: 'Fechar', sound: 'Som', daily: 'Missão diária', supply: 'Suprimento da Terra', sector: 'Setor {n}', mission: 'Missão', stars: 'Estrelas',
      'sv.fail': 'Este navegador não está salvando o progresso. Pegue um código em Base > Ajustes', 'sv.bad': 'Não foi possível ler o save; foi iniciado um novo', 'sv.newer': 'Save criado por uma versão mais nova. Recarregue a página',
      'tab.map': 'Galáxia', 'tab.colony': 'Colônia', 'tab.war': 'Guerra', 'tab.base': 'Base'
    }
  });

  // 사이트 언어를 다른 탭에서 바꾸면 따라간다(허브에서 직접 고른 적이 없을 때만)
  try {
    if (root.addEventListener && typeof window !== 'undefined') {
      root.addEventListener('storage', (e) => {
        if (e && e.key === 'luckyplz_lang' && !S().set.lang) { curLang = normLang(e.newValue); SZF.emit('lang', curLang); }
        if (e && e.key === SAVE_KEY && cache) { const l0 = curLang; if (save.sync() && l0 && SZF.lang !== l0) SZF.emit('lang', SZF.lang); }
      });
    }
  } catch (e) { /* 무시 */ }

  if (typeof module !== 'undefined' && module.exports) module.exports = SZF;
})();
