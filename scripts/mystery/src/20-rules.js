/* 그룹 미스터리 — rules: 진실·유효성·점수를 정하는 순수 규칙 (ENGINE.md §6 rules).
   순수: DOM·Date·Math.random 금지. 입력이 같으면 결과가 같다. 난수는 시드에서만(core 의 mulberry32 와 같은 식).
   이 파일이 '무엇이 진짜인가'의 유일한 원천이다 — views 는 variantAt/sight 로 그림을 고르고, room 은 evaluate 로 채점한다.
   데이터 모양은 scripts/mystery/case01/case.json, 판정 규칙은 docs/mystery/DESIGN.md §3·CASE01.md §3·§8. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var R = MYS.rules = {};

  /* ───────── 난수 (core 10-core.js 의 rng 와 한 글자도 다르면 안 된다 — rules.test 가 맞대 본다) ───────── */
  function mulberry32(a) {
    a = a >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function stream(seed, xor) { return mulberry32(((seed >>> 0) ^ (xor >>> 0)) >>> 0); }
  function hash(str) { var h = 0x811c9dc5; str = String(str); for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
  function shuffle(r, arr) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }
  R.rng = { mulberry32: mulberry32, stream: stream, hash: hash, pick: pick, shuffle: shuffle };

  function caseOf(cd) { return cd || (MYS.data && MYS.data.case) || null; }
  function geomOf(g) { return g || (MYS.data && MYS.data.geom) || null; }
  function indexOf(arr, v) { return arr.indexOf(v); }

  /* ───────── 1. 사건 뽑기 ───────── */
  /* buildRound: (c, l, perm, hide) 에서 한 판의 모든 파생값을 만든다. pickCase 와 시험(전수 열거)이 같이 쓴다.
     spec = {c, l, perm:[사람 id 4개, q1~q4 순], hide, howOrder?} */
  R.buildRound = function (cd, spec, seed) {
    cd = caseOf(cd);
    var ids = [], cls = {}, bin = {};
    cd.cast.forEach(function (p) { ids.push(p.id); cls[p.id] = p.cls; bin[p.id] = p.bin; });
    var c = spec.c, l = spec.l, K = cls[c];
    var uK = null, uL = null;
    ids.forEach(function (id) {
      if (id !== c && cls[id] === K) uK = id;
      if (id !== l && cls[id] === cls[l]) uL = id;
    });
    var slots = cd.slots.map(function (s) { return s.id; });
    var perm = {}, slotOf = {};
    slots.forEach(function (sid, i) { perm[sid] = spec.perm[i]; slotOf[spec.perm[i]] = sid; });
    /* 가림막 변형은 '자리의 사람'이 정한다: c·uL 의 자리는 K 체격을 막고, l·uK 의 자리는 K 의 반대 체격을 막는다 */
    var blocks = cd.blocks, byClass = {};
    Object.keys(blocks).forEach(function (v) { byClass[blocks[v]] = v; });
    var classes = Object.keys(byClass);
    var notK = classes[0] === K ? classes[1] : classes[0];
    var variants = {};
    slots.forEach(function (sid) {
      var who = perm[sid];
      variants[sid] = byClass[(who === c || who === uL) ? K : notK];
    });
    return {
      v: 1, seed: (seed >>> 0), practice: false,
      c: c, l: l, uK: uK, uL: uL, K: K,
      perm: perm, slotOf: slotOf, variants: variants,
      hide: spec.hide, howOrder: spec.howOrder || cd.how.options.slice(),
      /* 아래는 round 만 받는 함수(sight·truthOf…)를 위한 사본 */
      blocks: { L: blocks.L, U: blocks.U }, cls: cls, bin: bin, slots: slots.slice(), ids: ids
    };
  };

  /* pickCase: 시드 하나에서 독립 스트림 5개로 뽑는다(c · l · 배치 · 숨김 · '어떻게' 보기 순서). */
  R.pickCase = function (cd, seed, opts) {
    cd = caseOf(cd); seed = (Number(seed) || 0) >>> 0;
    var st = cd.streams, ids = cd.cast.map(function (p) { return p.id; });
    var round;
    if (opts && opts.practice && cd.practice) {
      var pr = cd.practice;
      round = R.buildRound(cd, { c: pr.c, l: pr.l, perm: cd.slots.map(function (s) { return pr.perm[s.id]; }), hide: pr.hide,
        howOrder: shuffle(stream(seed, st.how), cd.how.options) }, seed);
      round.practice = true;
      return round;
    }
    var c = pick(stream(seed, st.c), ids);
    var clsOf = {}; cd.cast.forEach(function (p) { clsOf[p.id] = p.cls; });
    var l = pick(stream(seed, st.l), ids.filter(function (id) { return clsOf[id] !== clsOf[c]; }));
    var perm = shuffle(stream(seed, st.perm), ids);
    var hide = pick(stream(seed, st.hide), cd.hides.map(function (h) { return h.id; }));
    var howOrder = shuffle(stream(seed, st.how), cd.how.options);
    return R.buildRound(cd, { c: c, l: l, perm: perm, hide: hide, howOrder: howOrder }, seed);
  };

  /* ───────── 2. 시야 · 말의 참거짓 ───────── */
  R.variantAt = function (round, slotId) { return round.variants[slotId]; };
  /* 그 자리에서 눈 체격 bin('S'|'T') 으로 본 말한 대상이 가림막에 가리는가. 변형 L 은 S 를, U 는 T 를 막는다 */
  R.sight = function (round, slotId, bin) {
    var v = round.variants[slotId];
    return { blocked: !!v && round.blocks[v] === bin };
  };
  /* 모든 자리 × 두 체격의 가림 여부(어떤 눈 체격이 무엇을 보는지 한눈에). 읽기 전용 표 */
  R.sightTable = function (round) {
    var t = {};
    round.slots.forEach(function (sid) {
      t[sid] = {};
      Object.keys(round.blocks).forEach(function (v) { t[sid][round.blocks[v]] = R.sight(round, sid, round.blocks[v]).blocked; });
    });
    return t;
  };
  /* 그 사람의 말이 자기 눈으로 성립(=보임=참)하는가 */
  R.truthOf = function (round, personId) {
    var sid = round.slotOf[personId];
    return !R.sight(round, sid, round.bin[personId]).blocked;
  };
  R.statement = function (round, personId) {
    var sid = round.slotOf[personId];
    return { slot: sid, placeKey: 'place.' + sid, tgtKey: 'tgt.' + sid + '.subj', key: 'say.' + personId };
  };
  /* 말 카드 최대 2장: 그 자리·대상을 끼우는 말 + 두 번째 말(동기). 키만 준다 — 글자는 호출 쪽 i18n */
  R.talk = function (round, personId) {
    var s = R.statement(round, personId);
    return [
      { key: s.key, vars: { place: s.placeKey, tgt: s.tgtKey }, ref: 1, slot: s.slot },
      { key: 'line2.' + personId, vars: {}, ref: 1, slot: null }
    ];
  };
  /* 키 참조(ref) 변수를 t 로 풀어 문장을 만든다 */
  R.textOf = function (t, key, vars, ref) {
    var out = {};
    Object.keys(vars || {}).forEach(function (k) { out[k] = ref ? t(vars[k]) : vars[k]; });
    return t(key, out);
  };

  /* 숨김: 그 판의 숨김 id 와 한 쪽이 '켜짐'(= 실제로 숨긴 곳) */
  R.hideView = function (round, cd, hideId) {
    cd = caseOf(cd);
    var h = null; cd.hides.forEach(function (x) { if (x.id === hideId) h = x; });
    if (!h) return null;
    var on = round.hide === hideId;
    return { id: hideId, spot: h.spot, state: on ? 'on' : 'off', ev: on ? h.ev.on : h.ev.off, still: on ? h.still.on : h.still.off };
  };

  /* 자리 에셋: 데이터만으로 정한다(판과 무관해야 한다 — 요청이 판을 알리면 안 된다). 두 빈 파노 + 그 파노의 모든 가림막 레이어 */
  R.slotAssets = function (cd, geom, slotId) {
    cd = caseOf(cd); geom = geomOf(geom);
    var out = [];
    cd.slots.forEach(function (s) {
      if (s.id !== slotId) return;
      Object.keys(s.panos).sort().forEach(function (b) {
        var pid = s.panos[b]; out.push(pid);
        var gp = geom && geom.pano && geom.pano[pid];
        ((gp && gp.blockers) || []).forEach(function (bl) {
          Object.keys(bl.layers).sort().forEach(function (v) { out.push(bl.layers[v].id); });
        });
      });
    });
    return out;
  };

  /* ───────── 3. 뷰파인더 · 사진 ───────── */
  function angDiff(a, b) { return ((a - b + 540) % 360 + 360) % 360 - 180; }
  function slotBySpot(cd, spot) { var r = null; cd.slots.forEach(function (s) { if (s.spot === spot) r = s; }); return r; }

  /* frame: 지금 뷰파인더에 대상이 들어와 있는가. 결과 낱말(가림 여부)은 절대 싣지 않는다.
     view={spot, bin, yaw, pitch, zoom?} — 토비 자리는 확대 창이 열려 있으면(zoom) 창이 곧 대상이다. */
  R.frame = function (round, view, geom) {
    var cd = caseOf(), g = geomOf(geom), out = { target: null, inFrame: false };
    if (!cd || !view) return out;
    var key, panoId;
    if (view.spot === cd.witness.spot) {
      key = 'toby'; panoId = cd.witness.pano;
      out.target = key;
      if (view.zoom) { out.inFrame = true; return out; }
    } else {
      var s = slotBySpot(cd, view.spot);
      if (!s) return out;
      key = s.id; panoId = s.panos[view.bin];
      out.target = key;
      if (!panoId) return out;
    }
    var gp = g && g.pano && g.pano[panoId], tg = gp && gp.targets && gp.targets[key];
    if (!tg) return out;
    var fr = g.frame || { yawTol: 12, vfov: 75 };
    var dy = Math.abs(angDiff(+view.yaw || 0, tg.yaw)), dp = Math.abs((+view.pitch || 0) - tg.pitch);
    out.inFrame = dy <= fr.yawTol && dp <= (fr.vfov || 75) / 2;
    return out;
  };

  /* photoMake: 셔터를 눌렀을 때 사진 기록을 만든다. shot={spot, eyeOf, yaw, pitch, zoom?, target?, t, thumb}
     - 토비 자리 + 토비의 눈 + 프레임 안 → 사진 A 후보('toby')
     - 말 자리 + 용의자의 눈 + 프레임 안 → 'q2:T'(자리:눈 체격). blocked 는 규칙이 정한다(보는 쪽이 넘기는 occluded 는 믿지 않는다)
     - 그 밖(탐정 눈으로 말 자리, 프레임 밖)은 null
     결과 낱말은 이 기록(찍은 뒤)에만 있고, 도장(stamp)은 '무엇을 어디서'뿐이다. */
  R.photoMake = function (round, shot, geom) {
    var cd = caseOf();
    if (!round || !shot || !cd) return null;
    var spot = shot.spot, rec;
    var base = { yaw: +shot.yaw || 0, pitch: +shot.pitch || 0, at: shot.t == null ? 0 : shot.t, thumb: shot.thumb || '' };
    if (spot === cd.witness.spot) {
      if (shot.eyeOf && shot.eyeOf !== cd.witness.id) return null;
      if (shot.target && shot.target !== 'toby') return null;
      if (!R.frame(round, { spot: spot, bin: 'toby', yaw: shot.yaw, pitch: shot.pitch, zoom: !!shot.zoom }, geom).inFrame) return null;
      rec = { id: 'toby', kind: 'toby', slot: null, spot: spot, eyeOf: 'toby', bin: 'toby', blocked: null, stamp: { key: 'ev.toby', vars: {}, ref: 1 } };
    } else {
      var s = slotBySpot(cd, spot);
      if (!s) return null;
      var who = shot.eyeOf;
      if (!who || !round.bin[who]) return null;
      if (shot.target && shot.target !== s.id) return null;
      var bin = round.bin[who];
      if (!R.frame(round, { spot: spot, bin: bin, yaw: shot.yaw, pitch: shot.pitch }, geom).inFrame) return null;
      rec = { id: s.id + ':' + bin, kind: 'sight', slot: s.id, spot: spot, eyeOf: who, bin: bin,
        blocked: R.sight(round, s.id, bin).blocked,
        stamp: { key: 'ev.sight', vars: { name: 'name.' + who, place: s.place, tgt_name: s.target }, ref: 1 } };
    }
    Object.keys(base).forEach(function (k) { rec[k] = base[k]; });
    return rec;
  };
  /* 도장 글자(결과 낱말 없음). t = MYS.i18n.t */
  R.stampText = function (stamp, t) { return R.textOf(t, stamp.key, stamp.vars, stamp.ref); };

  /* photoPut: 한 장 규칙. 같은 id 는 교체(토비 1장, 말 자리는 (자리,체격)당 1장), 말 사진은 최대 4장 */
  R.photoPut = function (photos, rec, limits) {
    var cap = (limits && limits.photosSlot) || 4;
    var at = -1, n = 0;
    photos.forEach(function (p, i) { if (p.id === rec.id) at = i; if (p.kind === 'sight') n++; });
    var out = photos.slice();
    if (at >= 0) { out[at] = rec; return { photos: out, replaced: rec.id, added: true, reason: null }; }
    if (rec.kind === 'sight' && n >= cap) return { photos: out, replaced: null, added: false, reason: 'cap' };
    out.push(rec);
    return { photos: out, replaced: null, added: true, reason: null };
  };
  /* 어떤 증거인가: 'A' 토비 사진 · 'B' 가려진 말 사진 · 'plain' 그냥 사진(보이는 말) */
  R.proofOf = function (rec) {
    if (!rec) return null;
    if (rec.kind === 'toby') return 'A';
    if (rec.kind === 'sight' && rec.blocked === true) return 'B';
    return 'plain';
  };
  /* 지목 문턱: 토비 사진 ≥1 그리고 가려진 말 사진 ≥1 */
  R.gate = function (photos) {
    var A = false, B = false;
    (photos || []).forEach(function (p) { if (R.proofOf(p) === 'A') A = true; else if (R.proofOf(p) === 'B') B = true; });
    return { A: A, B: B, open: A && B };
  };
  /* 지목 화면의 사진 칸 후보. 칸 B 는 가려진 사진만이 아니라 내 말 사진 전부 — 어느 것이 증거인지 가리는 것도 썸네일을 읽는 일이다 */
  R.photoOptions = function (photos, accusedId) {
    var A = [], B = [];
    (photos || []).forEach(function (p) { if (p.kind === 'toby') A.push(p); else if (p.kind === 'sight') B.push(p); });
    return { A: A, B: B };
  };

  /* ───────── 4. 지목 · 점수 ───────── */
  var PB_RE = /^(q\d+):([A-Za-z])$/;
  /* 방으로 오가는 답안을 정리한다: 모르는 id 는 null, 숫자는 범위 안으로. 항상 같은 모양 {w,pa,pb,wh,hw,hn,rp,fin} (대략 100B) */
  R.answerClean = function (cd, raw) {
    cd = caseOf(cd);
    if (!raw || typeof raw !== 'object') return null;
    var ids = cd.cast.map(function (p) { return p.id; }), slotIds = cd.slots.map(function (s) { return s.id; });
    var hideIds = cd.hides.map(function (h) { return h.id; });
    var w = ids.indexOf(raw.w) >= 0 ? raw.w : null;
    var pb = null;
    if (typeof raw.pb === 'string') { var m = PB_RE.exec(raw.pb); if (m && slotIds.indexOf(m[1]) >= 0 && cd.bins[m[2]]) pb = raw.pb; }
    var hn = Math.floor(+raw.hn || 0); hn = hn < 0 ? 0 : hn > 18 ? 18 : hn;
    return {
      w: w, pa: raw.pa ? 1 : 0, pb: pb,
      wh: hideIds.indexOf(raw.wh) >= 0 ? raw.wh : null,
      hw: cd.how.options.indexOf(raw.hw) >= 0 ? raw.hw : null,
      hn: hn, rp: raw.rp ? 1 : 0, fin: raw.fin === 0 || raw.fin === false ? 0 : 1
    };
  };
  /* 사진 칸 B 의 답: 지목한 사람이 선 자리 + 그 사람의 눈 체격 + 그 자리에서 실제로 가려진 장면 */
  function pbValid(round, w, pb) {
    if (!w || !pb) return false;
    var m = PB_RE.exec(pb); if (!m) return false;
    return m[1] === round.slotOf[w] && m[2] === round.bin[w] && R.sight(round, m[1], m[2]).blocked === true;
  }
  R.photoBValid = pbValid;

  /* scoreOf: 한 사람의 점수. 순수 — 같은 (사건, 시드, 답안, ctx) 는 같은 점수.
     ctx = {s: t0 부터 제출까지 초, practice}. 답안 = answerClean 을 거친 {w,pa,pb,wh,hw,hn,rp,fin}.
     오답이면 이 판 전부 0. 최고 100+40+40+20+20 + 속도 20 = 240. */
  R.scoreOf = function (cd, seed, answer, ctx) {
    cd = caseOf(cd); ctx = ctx || {};
    var S = cd.score, round = R.pickCase(cd, seed, { practice: !!ctx.practice });
    var a = R.answerClean(cd, answer);
    var parts = { who: 0, A: 0, B: 0, where: 0, how: 0, speed: 0, hint: 0 };
    var abstain = !a || !a.w;
    if (abstain || a.w !== round.c) return { correct: false, abstain: abstain, total: 0, parts: parts, stars: 0 };
    parts.who = S.who;
    var okA = !!a.pa && round.K === round.cls[a.w];
    var okB = pbValid(round, a.w, a.pb);
    if (okA) parts.A = S.A;
    if (okB) parts.B = S.B;
    if (a.wh && a.wh === round.hide) parts.where = S.where;
    if (a.hw && a.hw === cd.how.answer) parts.how = S.how;
    if (typeof ctx.s === 'number' && isFinite(ctx.s)) {
      var base = S.speedMax * clamp((S.speedFromSec - ctx.s) / S.speedSpanSec, 0, 1);
      parts.speed = Math.round(base * (a.rp && !ctx.practice ? S.repeatMul : 1));
    }
    parts.hint = -Math.min(S.hintMax, S.hintCost * a.hn);
    var total = parts.who + parts.A + parts.B + parts.where + parts.how + parts.speed + parts.hint;
    return { correct: true, abstain: false, total: Math.max(0, total), parts: parts, stars: 1 + (okA ? 1 : 0) + (okA && okB ? 1 : 0) };
  };

  /* ───────── 5. 순위 · 벌칙 ───────── */
  /* 동점을 가르는 기본 '공정' 추첨(방은 LpFair 를 넘긴다): pid 해시 순. fair(pid 배열) → 뽑힌 순서의 pid 배열 */
  function defaultFair(list) { return list.slice().sort(function (a, b) { return hash(a) - hash(b) || (a < b ? -1 : 1); }); }

  /* rank: entries=[{pid, correct, total, t(제출 ms, t0 기준), abstain?}] → 정렬 + rank(1부터) + tie(공정 추첨으로 갈렸나).
     (정답 ↓, 총점 ↓, 제출 시각 ↑) · 기권은 최하 · 총점이 같고 제출 시각 차 1초 미만이면 fair 로 */
  R.rank = function (entries, fair) {
    fair = fair || defaultFair;
    var list = (entries || []).map(function (e) { var o = {}; Object.keys(e).forEach(function (k) { o[k] = e[k]; }); return o; });
    function grade(e) { return e.abstain ? 0 : e.correct ? 2 : 1; }
    function tm(e) { return e.t == null || !isFinite(e.t) ? Infinity : e.t; }
    list.sort(function (a, b) {
      return (grade(b) - grade(a)) || ((b.total || 0) - (a.total || 0)) || (tm(a) === tm(b) ? 0 : tm(a) < tm(b) ? -1 : 1) ||
        (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0);
    });
    var out = [], i = 0;
    while (i < list.length) {
      var head = list[i], j = i + 1;
      while (j < list.length && grade(list[j]) === grade(head) && (list[j].total || 0) === (head.total || 0) &&
        !head.abstain && tm(head) !== Infinity && tm(list[j]) - tm(head) < 1000) j++;
      var group = list.slice(i, j);
      if (group.length > 1) {
        var order = fair(group.map(function (e) { return e.pid; })), pos = {};
        order.forEach(function (pid, k) { pos[pid] = k; });
        group.sort(function (a, b) { return pos[a.pid] - pos[b.pid]; });
        group.forEach(function (e) { e.tie = true; });
      }
      group.forEach(function (e) { out.push(e); });
      i = j;
    }
    out.forEach(function (e, k) { e.rank = k + 1; });
    return out;
  };

  /* forfeit: DESIGN §3.3. entries=[{pid, correct, total, abstain?}] (전원, 기권 포함)
     opts={ratio,min,max,minPlayers,noPenaltyIfAllRight,includeAbstain} → {ids, reason, k, drawn}
     includeAbstain 기본 켜짐(case.json) — 기권은 총점 0 의 오답과 똑같이 센다. 끄면 기권은 벌칙에서 빠지고, 정답자 혼자 + 나머지 전원 기권이면 벌칙 없음.
     reason: 'solo' 인원 부족 · 'allWrong' 전원 오답(없음) · 'allRight' 전원 정답(최저 1명, 토글이면 없음) · 'normal' · 'none' 대상 없음 */
  R.forfeit = function (entries, opts, fair) {
    fair = fair || defaultFair;
    var d = (caseOf() && caseOf().forfeit) || { ratio: 0.25, min: 1, max: 3, minPlayers: 2, includeAbstain: true };
    var o = {}; Object.keys(d).forEach(function (k) { o[k] = d[k]; }); Object.keys(opts || {}).forEach(function (k) { if (opts[k] != null) o[k] = opts[k]; });
    var all = entries || [], n = all.length;
    var res = { ids: [], reason: 'none', k: 0, drawn: false };
    if (n < (o.minPlayers == null ? 2 : o.minPlayers)) { res.reason = 'solo'; return res; }
    var K = clamp(Math.floor(n * o.ratio + 0.5 + 1e-9), o.min, o.max); res.k = K;
    var rights = all.filter(function (e) { return !e.abstain && e.correct; });
    var wrongs = all.filter(function (e) { return !e.correct && (!e.abstain || o.includeAbstain); });
    if (!rights.length) { res.reason = wrongs.length ? 'allWrong' : 'none'; return res; }
    function lowest(list, cnt) {
      /* 총점 낮은 순으로 cnt 명. 컷오프 줄의 동점자는 fair 로 가린다 */
      var s = list.slice().sort(function (a, b) { return ((a.total || 0) - (b.total || 0)) || (a.pid < b.pid ? -1 : 1); });
      if (cnt >= s.length) return { ids: s.map(function (e) { return e.pid; }), drawn: false };
      var edge = s[cnt - 1].total || 0, below = s.filter(function (e) { return (e.total || 0) < edge; }),
        line = s.filter(function (e) { return (e.total || 0) === edge; });
      var need = cnt - below.length, ids = below.map(function (e) { return e.pid; });
      if (line.length <= need) return { ids: ids.concat(line.map(function (e) { return e.pid; })), drawn: false };
      var drawn = fair(line.map(function (e) { return e.pid; })).slice(0, need);
      return { ids: ids.concat(drawn), drawn: true };
    }
    if (!wrongs.length) {
      if (rights.length < 2) return res;      // 정답자가 혼자(나머지 전원 기권)면 비교 대상이 없다 — 그 한 명을 벌칙으로 세우지 않는다(reason 'none')
      res.reason = 'allRight';
      if (!o.noPenaltyIfAllRight) { var one = lowest(rights, 1); res.ids = one.ids; res.drawn = one.drawn; }
      return res;
    }
    var pk = lowest(wrongs, K);
    res.reason = 'normal'; res.ids = pk.ids; res.drawn = pk.drawn;
    return res;
  };

  /* evaluate: 방장 기기에서 마감 때 한 번. input = {ent:[{pid,name}], subs:{pid:{a: 답안, t: 제출 ms}}}
     opts = {settings:{noPenaltyIfAllRight, includeAbstain}, fair, practice}. 제출 없는 pid 는 기권.
     → {culprit, round, rows:[{pid,name,rank,tie,correct,abstain,total,stars,parts,t,forfeit}], forfeit} (rows 는 순위순) */
  R.evaluate = function (cd, seed, input, opts) {
    cd = caseOf(cd); opts = opts || {};
    var round = R.pickCase(cd, seed, { practice: !!opts.practice });
    var ent = input.ent || [], subs = input.subs || {};
    var raw = ent.map(function (p) {
      var sub = subs[p.pid], a = sub && sub.a ? R.answerClean(cd, sub.a) : null;
      var t = sub && sub.t != null ? +sub.t : null;
      var sc = R.scoreOf(cd, seed, a, { s: t == null ? null : t / 1000, practice: !!opts.practice });
      return { pid: p.pid, name: p.name, correct: sc.correct, abstain: sc.abstain, total: sc.total, stars: sc.stars, parts: sc.parts, t: t };
    });
    var ranked = R.rank(raw, opts.fair);
    var fo = R.forfeit(ranked, { noPenaltyIfAllRight: opts.settings && opts.settings.noPenaltyIfAllRight,
      includeAbstain: opts.settings && opts.settings.includeAbstain }, opts.fair);
    ranked.forEach(function (e) { e.forfeit = fo.ids.indexOf(e.pid) >= 0; });
    return { culprit: round.c, round: round, rows: ranked, forfeit: fo };
  };

  /* ───────── 6. 힌트 ───────── */
  var HINT_MAX = 3;
  function hasCard(cards, prefix) { return (cards || []).some(function (c) { return c.id === prefix || String(c.id).indexOf(prefix + '.') === 0; }); }
  /* 지금까지 한 일에서 읽어 낸 진행: 토비 사진 · 시험해 본 사람의 말(그 사람의 눈으로 찍은 사진)과 가림 여부 */
  R.progressOf = function (state) {
    var round = state && state.round, photos = (state && state.photos) || [];
    var pr = { toby: false, tested: {}, cFound: false, lFound: false };
    photos.forEach(function (p) {
      if (p.kind === 'toby') pr.toby = true;
      else if (p.kind === 'sight' && round) {
        var occ = round.perm[p.slot];
        if (occ && round.bin[occ] === p.bin) pr.tested[occ] = !!p.blocked;
      }
    });
    if (round) {
      Object.keys(pr.tested).forEach(function (id) {
        if (!pr.tested[id]) return;
        if (round.cls[id] === round.K) pr.cFound = true; else pr.lFound = true;
      });
    }
    return pr;
  };
  /* 막힌 지점(순서대로). M1 토비 사진 · M2 아직 거짓을 한 쌍 못 찾음 · M3 거짓 둘을 찾고도 정하지 못함 · M4 유리 · M5 얼음 · M6 숨김 */
  R.stuckList = function (state) {
    var out = [], pr = R.progressOf(state), cards = (state && state.cards) || [], notes = (state && state.notes) || {};
    var byMile = (state && state.hints && state.hints.byMile) || {};
    if (!pr.toby) out.push('M1');
    if (state && state.round && !pr.cFound) out.push('M2');
    var committed = Object.keys(notes).some(function (k) { return notes[k] === 'o'; }) || !!(state && state.draft && state.draft.w);
    if (pr.toby && pr.cFound && pr.lFound && !committed && (byMile.M3 || 0) < HINT_MAX) out.push('M3');
    if (!hasCard(cards, 'ev.shards')) out.push('M4');
    var ice = ['ev.wet', 'ev.puddle', 'ev.prints'].filter(function (id) { return hasCard(cards, id); }).length;
    if (ice < 2) out.push('M5');
    if (!hasCard(cards, 'ev.scope') && !hasCard(cards, 'ev.chest')) out.push('M6');
    return out;
  };
  R.stuck = function (state) { var l = R.stuckList(state); return l.length ? l[0] : null; };
  function hintFor(cd, mile, level) {
    var h = null; cd.hints.forEach(function (x) { if (x.mile === mile) h = x; });
    if (!h || level < 1 || level > h.levels.length) return null;
    return { mile: mile, level: level, key: h.levels[level - 1], fx: (h.fx && h.fx[level - 1]) || 'say' };
  }
  /* 💡 을 누를 때 보여 줄 다음 한 줄: 막힌 지점 중 아직 3단을 다 안 쓴 첫 지점의 다음 단계 */
  R.nextHint = function (state, cd) {
    cd = caseOf(cd);
    var byMile = (state && state.hints && state.hints.byMile) || {}, list = R.stuckList(state);
    for (var i = 0; i < list.length; i++) {
      var lv = (byMile[list[i]] || 0) + 1;
      if (lv <= HINT_MAX) return hintFor(cd, list[i], lv);
    }
    return null;
  };
  /* 자동 구제(그룹): 4:30 에 M1~M3 중 못 한 사람에게 무료 1단 한 번 */
  R.relief = function (state, elapsedMs, cd) {
    cd = caseOf(cd);
    if (!state || (state.hints && state.hints.relief) || elapsedMs < cd.time.reliefAtMs) return null;
    var byMile = (state.hints && state.hints.byMile) || {}, list = R.stuckList(state);
    for (var i = 0; i < list.length; i++) {
      if (['M1', 'M2', 'M3'].indexOf(list[i]) < 0) continue;
      var h = hintFor(cd, list[i], (byMile[list[i]] || 0) + 1);
      if (h) { h.free = true; return h; }
    }
    return null;
  };
  /* 💡 램프: 새 카드·사진 없이 90초 */
  R.lamp = function (state, nowMs, cd) {
    cd = caseOf(cd);
    var last = (state && state.hints && state.hints.lastProgressAt) || 0;
    return nowMs - last >= cd.time.lampIdleMs;
  };

  /* ───────── 7. 해 본 조합 기억 · 솔로 사건 고르기 ───────── */
  var PRACTICE_MARK = 'practice';
  R.PRACTICE_MARK = PRACTICE_MARK;
  R.comboKey = function (round) { return round ? [round.c, round.l, round.hide].join('|') : ''; };
  R.isRepeat = function (seenList, round) { return !!round && (seenList || []).indexOf(R.comboKey(round)) >= 0; };
  /* 기록에 더한 새 목록(순수). 연습은 표식만 남긴다 */
  R.seenAdd = function (seenList, round, practice) {
    var out = (seenList || []).slice(), k = practice ? PRACTICE_MARK : R.comboKey(round);
    if (out.indexOf(k) < 0) out.push(k);
    return out.slice(-64);
  };
  R.allCombos = function (cd) {
    cd = caseOf(cd); var out = [];
    cd.cast.forEach(function (c) { cd.cast.forEach(function (l) {
      if (l.cls === c.cls) return;
      cd.hides.forEach(function (h) { out.push([c.id, l.id, h.id].join('|')); });
    }); });
    return out;
  };
  /* 첫 판(기록이 하나도 없음)은 고정 연습 사건. 이후는 안 해 본 (c·l·숨김) 중에서 고르고 그 조합이 나오는 시드를 찾는다 */
  R.pickSolo = function (seenList, rngSeed, cd) {
    cd = caseOf(cd); var seen = seenList || [];
    var r = stream(hash('solo:' + rngSeed), 0x2F);
    if (!seen.length) return { seed: (Number(rngSeed) || 0) >>> 0, practice: true };
    var all = R.allCombos(cd), unseen = all.filter(function (k) { return seen.indexOf(k) < 0; });
    if (!unseen.length) return { seed: (r() * 4294967296) >>> 0, practice: false };
    var want = pick(r, unseen), s = 0;
    for (var i = 0; i < 65536; i++) {
      s = (r() * 4294967296) >>> 0;
      if (R.comboKey(R.pickCase(cd, s)) === want) break;
    }
    return { seed: s, practice: false };
  };

  /* ───────── 8. 한국어 조사 · 공개 자막 ───────── */
  /* 받침 유무로 조사를 고른다. kind: topic 은/는 · subj 이/가 · obj 을/를 · with 과/와 · dir 으로/로 */
  R.josa = function (word, kind) {
    word = String(word); var ch = word.charCodeAt(word.length - 1) - 0xAC00;
    var has = ch >= 0 && ch <= 11171 ? (ch % 28) !== 0 : false, rieul = ch >= 0 && ch <= 11171 && (ch % 28) === 8;
    switch (kind) {
      case 'topic': return has ? '은' : '는';
      case 'subj': return has ? '이' : '가';
      case 'obj': return has ? '을' : '를';
      case 'with': return has ? '과' : '와';
      case 'dir': return has && !rieul ? '으로' : '로';
    }
    return '';
  };
  /* 공개 자막(R1~R6)의 글. accusedId = 내가 지목한 사람(없으면 범인) — 틀린 지목자는 자기가 지목한 사람의 말을 같은 형식으로 본다(CASE01 §9.1).
     t = MYS.i18n.t. 반환 [{beat, lines:[글]}]. 범인·거짓말쟁이·숨긴 곳은 이 함수가 round 에서 읽는다. */
  R.revealText = function (round, accusedId, t, cd) {
    cd = caseOf(cd);
    var nm = function (id) { return t('name.' + id); };
    var K2 = round.ids.filter(function (id) { return round.cls[id] === round.K; });
    var who = accusedId && round.bin[accusedId] ? accusedId : round.c, sid = round.slotOf[who];
    var r3key = who === round.c ? 'rv.r3' : who === round.l ? 'rv.r3l' : 'rv.r3ok';
    var h = null; cd.hides.forEach(function (x) { if (x.id === round.hide) h = x; });
    return [
      { beat: 'R1', lines: [t('rv.r1', { name: nm(round.c) })] },
      { beat: 'R2', lines: [t('rv.r2'), t('rv.r2b', { build: t('rv.build.' + round.K), a: nm(K2[0]), b: nm(K2[1]) })] },
      { beat: 'R3', lines: [t(r3key, { name: nm(who), name_topic: t('name.' + who + '.topic'), place: t('place.' + sid), tgt: t('tgt.' + sid), tgt_obj: t('tgt.' + sid + '.obj') })] },
      { beat: 'R4', lines: [t('rv.r4', { name: nm(round.l) }), t('rv.reason.' + round.l)] },
      { beat: 'R5', lines: [t('rv.r5'), t('rv.r5b', { where: t(h.whereKey) })] },
      { beat: 'R6', lines: [t('rv.r6')] }
    ];
  };

  R.version = 1;
  MYS.mods.add('rules');
})();
