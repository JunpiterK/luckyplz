/* 그룹 미스터리 — core: 플레이어 state 컨테이너·변이 함수·저장(persist) (ENGINE.md §4).
   state 객체의 정체성(참조)은 판이 바뀌어도 유지된다 — 다른 영역이 MYS.state 를 붙들고 있어도 된다. 쓰기는 변이 함수로만. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;

  var DATA_KEYS = ['v', 'mode', 'practice', 'caseId', 'code', 'phase', 'seed', 'round', 't0', 'dur', 'ent', 'me', 'at', 'photos', 'cards', 'notes', 'seenTalk', 'hints', 'draft', 'submitted', 'result', 'flags'];
  function fresh() {
    return {
      v: 1, mode: 'solo', practice: false, caseId: 'c01', code: null, phase: 'entry',
      seed: 0, round: null, t0: 0, dur: 0 /* 0 = 무제한(솔로) */, ent: null,
      me: { pid: null, name: '' },
      at: { view: 'stage', spot: null, eye: null, yaw: 0, pitch: 0, standing: [] },
      photos: [], cards: [], notes: {}, seenTalk: {},
      hints: { used: 0, byMile: {}, lastProgressAt: 0, relief: false },
      draft: null, submitted: false, result: null, flags: {}
    };
  }
  var S = fresh();
  var lastGate = '';

  function def(name, fn) { Object.defineProperty(S, name, { value: fn, enumerable: false, writable: true, configurable: true }); }
  function persist() { if (MYS.persist) MYS.persist.save(); }
  function progress() { S.hints.lastProgressAt = MYS.clock.now(); }
  function gateNow() {
    var g = MYS.rules && MYS.rules.gate ? MYS.rules.gate(S.photos) : { A: false, B: false, open: false };
    var k = (g.A ? 1 : 0) + ',' + (g.B ? 1 : 0) + ',' + (g.open ? 1 : 0);
    if (k !== lastGate) { lastGate = k; MYS.bus.emit('gate:changed', g); }
    return g;
  }

  def('reset', function (init) {
    DATA_KEYS.forEach(function (k) { delete S[k]; });
    var f = fresh();
    DATA_KEYS.forEach(function (k) { S[k] = f[k]; });
    if (init) Object.keys(init).forEach(function (k) { S[k] = init[k]; });
    lastGate = '';
    return S;
  });
  def('set', function (path, val) {
    var p = String(path).split('.'), o = S;
    for (var i = 0; i < p.length - 1; i++) { if (o[p[i]] == null || typeof o[p[i]] !== 'object') o[p[i]] = {}; o = o[p[i]]; }
    o[p[p.length - 1]] = val; persist(); return val;
  });
  def('setAt', function (part) { Object.keys(part).forEach(function (k) { S.at[k] = part[k]; }); persist(); });
  def('addPhoto', function (rec) {
    var r = MYS.rules && MYS.rules.photoPut ? MYS.rules.photoPut(S.photos, rec) : { photos: S.photos.concat([rec]), replaced: null, added: true };
    if (!r.added) return { added: false, replaced: null, reason: r.reason || 'dup' };
    S.photos = r.photos; progress();
    MYS.bus.emit('photo:added', { photo: rec, replaced: r.replaced || null });
    gateNow(); persist();
    return { added: true, replaced: r.replaced || null };
  });
  def('addCard', function (card) {
    for (var i = 0; i < S.cards.length; i++) if (S.cards[i].id === card.id) return { added: false };
    var c = {}; Object.keys(card).forEach(function (k) { c[k] = card[k]; }); if (c.at == null) c.at = MYS.clock.now();
    S.cards.push(c); progress(); persist();
    MYS.bus.emit('card:added', { card: c });
    return { added: true };
  });
  def('setNote', function (person, mark) {
    if (mark) S.notes[person] = mark; else delete S.notes[person];
    persist(); MYS.bus.emit('note:set', { person: person, mark: mark || null });
  });
  def('useHint', function (mile, level) {
    var b = S.hints.byMile; b[mile] = Math.max(b[mile] || 0, level);
    var n = 0; Object.keys(b).forEach(function (k) { n += b[k]; }); S.hints.used = n; persist();
  });
  def('setDraft', function (d) { S.draft = d; persist(); });
  def('markFlag', function (k, v) { S.flags[k] = v == null ? true : v; persist(); });
  def('touchProgress', function () { progress(); });
  def('gate', function () { return gateNow(); });
  def('data', function () { var o = {}; DATA_KEYS.forEach(function (k) { o[k] = S[k]; }); return o; });
  MYS.state = S;

  /* ── persist: 방 sessionStorage lpmys:<code>:<seed> · 솔로 lpmys:solo:<seed> ── */
  var tmr = 0;
  function key() { return S.mode === 'room' && S.code ? 'lpmys:' + S.code + ':' + S.seed : 'lpmys:solo:' + S.seed; }
  function doSave() {
    tmr = 0;
    if (S.phase === 'entry' || S.phase === 'lobby') return;
    var d = S.data(); delete d.round; /* round 는 시드에서 다시 계산한다 */
    MYS.store.sset(key(), { v: 1, ts: Date.now(), d: d });
  }
  MYS.persist = {
    key: key,
    save: function () { if (!tmr) tmr = setTimeout(doSave, 200); },
    saveNow: function () { if (tmr) { clearTimeout(tmr); } doSave(); },
    clear: function () { if (tmr) { clearTimeout(tmr); tmr = 0; } MYS.store.sdel(key()); },
    /* prefix 로 시작하는 키 중 가장 최근 것 */
    latest: function (prefix) {
      var best = null, ts = 0;
      try {
        for (var i = 0; i < sessionStorage.length; i++) {
          var k = sessionStorage.key(i); if (k.indexOf(prefix || 'lpmys:') !== 0) continue;
          var v = MYS.store.sget(k, null); if (v && v.ts > ts) { ts = v.ts; best = k; }
        }
      } catch (e) {}
      return best;
    },
    load: function (k) {
      var v = MYS.store.sget(k, null); if (!v || !v.d) return false;
      S.reset(v.d);
      if (MYS.rules && MYS.rules.pickCase && MYS.data.case) S.round = MYS.rules.pickCase(MYS.data.case, S.seed, { practice: !!S.practice });
      return true;
    }
  };
  MYS.mods.add('core.state');
})();
