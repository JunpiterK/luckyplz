/* 그룹 미스터리 — rules: 데이터 린트. 호출: MYS.rules.lint(caseData, stringsByLang, geom, plan) → {errors:[], warnings:[]}
   사건 데이터·문자열·기하·렌더 목록이 설계(DESIGN §8·CASE01 §14)를 지키는지 본다. 순수(DOM·시간 없음). */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var R = MYS.rules = MYS.rules || {};
  var LANGS = ['ko', 'en'];
  /* 사진 도장에 쓰면 안 되는 결과 낱말 / 변형을 드러내는 낱말 */
  var RESULT_WORDS = {
    ko: /보임|보인다|보이|가림|가려|막힘|막힌|막혀|위쪽|아래쪽|높다|낮다|위\s|아래/,
    en: /\b(blocked|hidden|visible|visibly|above|below|seen|unseen|can see|cannot see|could not see|upper|lower|higher|lower)\b/i
  };
  var VARIANT_WORDS = /병풍|걸개|folding screen|hanging chart|screen panel/i;

  R.lint = function (cd, strings, geom, plan) {
    var errors = [], warnings = [];
    function err(m) { errors.push(m); }
    function warn(m) { warnings.push(m); }
    cd = cd || (MYS.data && MYS.data.case); strings = strings || (MYS.data && MYS.data.strings) || {};
    if (!cd) { err('case: 없음'); return { errors: errors, warnings: warnings }; }
    var lim = cd.limits || {};

    /* ── 사건 구조 ── */
    if (cd.schema !== 4) warn('case.schema ' + cd.schema + ' (기대 4)');
    var ids = cd.cast.map(function (p) { return p.id; });
    var bins = Object.keys(cd.bins || {});
    if (ids.length !== 4) err('cast: 4명이어야 한다 (' + ids.length + ')');
    var byCls = {}; cd.cast.forEach(function (p) { (byCls[p.cls] = byCls[p.cls] || []).push(p); if (p.bin !== p.cls) err('cast ' + p.id + ': bin ≠ cls'); });
    bins.forEach(function (b) { if ((byCls[b] || []).length !== 2) err('cast: 체격 ' + b + ' 는 정확히 2명이어야 한다'); });
    if (bins.length === 2) {
      var mean = function (b) { var e = byCls[b] || [], t = 0; e.forEach(function (x) { t += x.eye; }); return e.length ? t / e.length : 0; };
      var order = bins.slice().sort(function (x, y) { return mean(x) - mean(y); });
      var lowMax = Math.max.apply(null, (byCls[order[0]] || []).map(function (x) { return x.eye; }));
      var highMin = Math.min.apply(null, (byCls[order[1]] || []).map(function (x) { return x.eye; }));
      var gap = highMin - lowMax;
      if (gap < 0.3 - 1e-9) warn('cast: 두 체격의 눈 간격 ' + gap.toFixed(2) + 'm (< 0.30)');
      cd.cast.forEach(function (p) { if (Math.abs(p.eye - cd.bins[p.bin].eye) > 0.031) err('cast ' + p.id + ': 눈 ' + p.eye + ' 이 빈 ' + p.bin + ' (' + cd.bins[p.bin].eye + ') 에서 3cm 넘게 벗어남'); });
    }
    if (cd.slots.length !== 4) err('slots: 4개여야 한다');
    cd.slots.forEach(function (s) { bins.forEach(function (b) { if (!s.panos || !s.panos[b]) err('slot ' + s.id + ': 빈 ' + b + ' 파노 없음'); }); });
    var sv = {}; Object.keys(cd.streams).forEach(function (k) { if (sv[cd.streams[k]]) err('streams: ' + k + ' 가 ' + sv[cd.streams[k]] + ' 와 같은 값 — 독립 스트림이 아니다'); sv[cd.streams[k]] = k; });
    var hideIds = cd.hides.map(function (h) { return h.id; });
    if (hideIds.length !== 2 || hideIds[0] === hideIds[1]) err('hides: 서로 다른 2개여야 한다');
    cd.hides.forEach(function (h) { if (bins.indexOf(h.id) >= 0) err('hides ' + h.id + ': 체격 id 와 겹친다'); });
    if (cd.how.options.indexOf(cd.how.answer) < 0) err('how.answer 가 보기에 없다');
    var sc = cd.score, maxScore = sc.who + sc.A + sc.B + sc.where + sc.how + sc.speedMax;
    if (maxScore !== 240) warn('score: 최고점 ' + maxScore + ' (설계 240)');
    var p = cd.practice || {};
    if (p.c && p.l) {
      var cc = cd.cast.filter(function (x) { return x.id === p.c; })[0], ll = cd.cast.filter(function (x) { return x.id === p.l; })[0];
      if (!cc || !ll || cc.cls === ll.cls) err('practice: c·l 이 서로 반대 체격이어야 한다');
      var pv = Object.keys(p.perm || {}).map(function (k) { return p.perm[k]; }).sort().join();
      if (pv !== ids.slice().sort().join()) err('practice.perm 은 네 사람 모두의 배치여야 한다');
      if (hideIds.indexOf(p.hide) < 0) err('practice.hide 가 hides 에 없다');
    }
    /* 공개 박자: 이어 붙고 합이 revealMs */
    var tt = 0; cd.reveal.forEach(function (b) { if (b.t !== tt) err('reveal ' + b.beat + ': 시작 ' + b.t + ' ≠ ' + tt); tt = b.t + b.len; });
    if (tt !== cd.time.revealMs) err('reveal: 총 ' + tt + 'ms ≠ time.revealMs ' + cd.time.revealMs);
    if (cd.hints.length !== 6) err('hints: 6 막힘이어야 한다');
    cd.hints.forEach(function (h) { if (h.levels.length !== 3) err('hints ' + h.mile + ': 3단이어야 한다'); if (!h.fx || h.fx.length !== 3) err('hints ' + h.mile + ': fx 3개'); });

    /* ── 카드 수 ── */
    var cardMax = 6 + 1 + cd.slots.length;
    if (cd.evidence.length !== 6) err('evidence: 6장이어야 한다 (' + cd.evidence.length + ')');
    if (cardMax > (lim.cardsMax || 14)) err('카드·사진 최대 ' + cardMax + ' > ' + lim.cardsMax);
    if (MYS.rules.talk) {
      var rd = MYS.rules.buildRound(cd, { c: ids[0], l: ids[2], perm: ids, hide: hideIds[0] }, 0);
      ids.forEach(function (id) { var n = MYS.rules.talk(rd, id).length; if (n > (lim.talkMax || 2)) err('말 카드 ' + id + ': ' + n + '장 > ' + lim.talkMax); });
    }

    /* ── 렌더 목록·기하 ── */
    if (plan && plan.items) {
      var pid = {}; plan.items.forEach(function (it) { pid[it.id] = it; });
      var refs = {}; (function walk(o, path) {
        if (typeof o === 'string') { if (/^r\d+$/.test(o)) refs[o] = path; return; }
        if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { walk(o[k], path + '.' + k); });
      })(cd, 'case');
      Object.keys(refs).forEach(function (r) { if (!pid[r]) err('렌더 목록에 없는 에셋 ' + r + ' (' + refs[r] + ')'); });
      if (geom && geom.pano) Object.keys(geom.pano).forEach(function (r) { if (!pid[r]) err('geom.pano 에셋 ' + r + ' 가 렌더 목록에 없다'); });
    }
    if (geom && geom.pano) {
      cd.slots.forEach(function (s) { bins.forEach(function (b) {
        var gp = geom.pano[s.panos[b]];
        if (!gp) { err('geom.pano 에 ' + s.panos[b] + ' (' + s.id + '/' + b + ') 없음'); return; }
        if (gp.slot !== s.id || gp.bin !== b || gp.spot !== s.spot) err('geom.pano ' + s.panos[b] + ': spot/slot/bin 이 case 와 다르다');
        if (!gp.targets || !gp.targets[s.id]) err('geom.pano ' + s.panos[b] + ': 대상(targets.' + s.id + ') 없음');
        (gp.blockers || []).forEach(function (bl) { ['L', 'U'].forEach(function (v) {
          var ly = bl.layers && bl.layers[v];
          if (!ly) { err('geom.pano ' + s.panos[b] + ' 가림막 ' + bl.slot + ': 변형 ' + v + ' 레이어 없음 (두 변형을 항상 함께 받아야 한다)'); return; }
          if (plan && plan.items && !plan.items.some(function (it) { return it.id === ly.id; })) err('가림막 레이어 ' + ly.id + ' 가 렌더 목록에 없다');
        }); });
      }); });
      var tp = geom.pano[cd.witness.pano];
      if (!tp || !tp.targets || !tp.targets.toby) err('geom.pano ' + cd.witness.pano + ': 토비 대상 없음');
      if (!geom.frame || !geom.frame.yawTol) err('geom.frame.yawTol 없음');
    }

    /* ── 문자열 ── */
    var S = {}; LANGS.forEach(function (l) { S[l] = strings[l] || {}; });
    function T(l, key, vars) { var s = S[l][key]; if (s == null) s = S.en[key]; if (s == null) return null; return String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] != null ? vars[k] : m; }); }
    function len(s) { return Array.from(String(s)).length; }
    /* 두 언어의 키 집합이 같아야 한다 */
    Object.keys(S.ko).forEach(function (k) { if (S.en[k] == null) err('문자열 en 에 없음: ' + k); });
    Object.keys(S.en).forEach(function (k) { if (S.ko[k] == null) err('문자열 ko 에 없음: ' + k); });
    /* 사건 데이터가 참조하는 키 전부 */
    var need = [cd.titleKey, cd.seriesKey, cd.how.qKey, 'ev.toby', 'ev.toby.l', 'ev.sight', 'ev.sight.l', 'toby.say', 'name.toby', 'name.finn',
      'ui.stand', 'ui.eye', 'ui.same', 'ui.place', 'ui.plan', 'ui.shutter', 'ui.frame', 'ui.accuse', 'ui.locked', 'ui.afterA', 'ui.where', 'ui.scope', 'ui.chest', 'ui.how',
      'res.escaped', 'res.forfeit', 'set.noPenaltyAllRight', 'set.forfeitAbstain'];
    bins.forEach(function (b) { need.push('rv.build.' + b); });
    cd.cast.forEach(function (c) { need.push('name.' + c.id, 'name.' + c.id + '.topic', 'name.' + c.id + '.subj', 'say.' + c.id, 'line2.' + c.id, 'rv.reason.' + c.id); });
    cd.slots.forEach(function (s) { need.push(s.place, s.target, s.target + '.subj', s.target + '.obj'); });
    cd.hides.forEach(function (h) { need.push(h.whereKey, h.chip, h.ev.on, h.ev.on + '.l', h.ev.off, h.ev.off + '.l'); });
    cd.evidence.forEach(function (e) { if (!/^ev\.(scope|chest)$/.test(e.id)) need.push(e.id, e.id + '.l'); });
    cd.how.options.forEach(function (o) { need.push('how.' + o); });
    cd.hints.forEach(function (h) { h.levels.forEach(function (k) { need.push(k); }); });
    cd.pin.open.forEach(function (k) { need.push(k); });
    cd.reveal.forEach(function (b) { b.lines.forEach(function (l) { l.split('|').forEach(function (k) { if (k.indexOf('<') < 0) need.push(k); }); }); });
    LANGS.forEach(function (l) { need.forEach(function (k) { if (k && S[l][k] == null) err('필요한 문자열 없음 [' + l + ']: ' + k); }); });

    var sayMax = { ko: lim.sayKo || 60, en: lim.sayEn || 80 };
    var nameOf = function (l, id) { return S[l]['name.' + id]; };
    LANGS.forEach(function (l) {
      /* 말 카드: 자리·대상 짝 4 × 이름 4 = 16 개 말 (자리·대상은 짝이라 4×4 전수는 불필요) */
      cd.cast.forEach(function (c) { cd.slots.forEach(function (s) {
        var tx = T(l, 'say.' + c.id, { place: T(l, s.place), tgt: T(l, s.target + '.subj') });
        if (tx == null) return;
        if (len(tx) > sayMax[l]) err('말 [' + l + '] ' + c.id + '@' + s.id + ' ' + len(tx) + '자 > ' + sayMax[l] + ': ' + tx);
        if (/\{\w+\}/.test(tx)) err('말 [' + l + '] ' + c.id + '@' + s.id + ': 풀리지 않은 변수 ' + tx);
      }); });
      /* 짧은 카드류(말 한도 적용) */
      cd.cast.forEach(function (c) { var k = 'line2.' + c.id, tx = S[l][k]; if (tx != null && len(tx) > sayMax[l]) err('문자열 [' + l + '] ' + k + ' ' + len(tx) + '자 > ' + sayMax[l]); });
      ['toby.say'].concat(cd.pin.open).forEach(function (k) { var tx = S[l][k]; if (tx != null && len(tx) > sayMax[l]) err('문자열 [' + l + '] ' + k + ' ' + len(tx) + '자 > ' + sayMax[l]); });
      cd.hints.forEach(function (h) { h.levels.forEach(function (k) {
        var tx = S[l][k]; if (tx == null) return;
        if (len(tx) > sayMax[l]) err('힌트 [' + l + '] ' + k + ' ' + len(tx) + '자 > ' + sayMax[l]);
        ids.forEach(function (id) { var nm = nameOf(l, id); if (nm && tx.indexOf(nm) >= 0) err('힌트 [' + l + '] ' + k + ' 가 이름(' + nm + ')을 말한다'); });
      }); });
      /* 증거 카드: 이름 ≤12/24 · 한 줄 ≤40/60 */
      var nameLim = l === 'ko' ? 12 : 24, lineLim = l === 'ko' ? 40 : 60;
      Object.keys(S[l]).forEach(function (k) {
        if (!/^ev\./.test(k)) return;
        var isLine = /\.l$/.test(k), v = S[l][k];
        if (k === 'ev.sight' || k === 'ev.sight.l') return;
        if (len(v) > (isLine ? lineLim : nameLim)) err('증거 [' + l + '] ' + k + ' ' + len(v) + '자 > ' + (isLine ? lineLim : nameLim));
      });
      cd.cast.forEach(function (c) { cd.slots.forEach(function (s) {
        var a = T(l, 'ev.sight', { name: T(l, 'name.' + c.id) }), b = T(l, 'ev.sight.l', { place: T(l, s.place), tgt_name: T(l, s.target) });
        if (a != null && len(a) > nameLim) err('도장 [' + l + '] ev.sight(' + c.id + ') ' + len(a) + '자 > ' + nameLim);
        if (b != null && len(b) > lineLim) err('도장 [' + l + '] ev.sight.l(' + s.id + ') ' + len(b) + '자 > ' + lineLim);
        [a, b].forEach(function (tx) { if (tx != null && RESULT_WORDS[l].test(tx)) err('도장 [' + l + '] 에 결과 낱말: ' + tx); });
      }); });
      ['ev.toby', 'ev.toby.l'].forEach(function (k) { var tx = S[l][k]; if (tx != null && RESULT_WORDS[l].test(tx)) err('도장 [' + l + '] ' + k + ' 에 결과 낱말: ' + tx); });
      /* 증거 카드(숨김 두 쪽 포함)는 어느 쪽이든 결과 낱말이 아니라 '본 것'만 말한다 — 여기선 변형 낱말만 막는다 */
      Object.keys(S[l]).forEach(function (k) { if (VARIANT_WORDS.test(S[l][k])) err('문자열 [' + l + '] ' + k + ' 가 가림막 변형을 드러낸다: ' + S[l][k]); });
      /* '어떻게' 보기: 길이를 비슷하게, 정답만 튀지 않게, 괄호 없음 */
      var lens = cd.how.options.map(function (o) { return len(S[l]['how.' + o] || ''); }), ans = len(S[l]['how.' + cd.how.answer] || '');
      var others = cd.how.options.filter(function (o) { return o !== cd.how.answer; }).map(function (o) { return len(S[l]['how.' + o] || ''); });
      var omax = Math.max.apply(null, others), omin = Math.min.apply(null, others);
      if (ans > omax * 1.15 || ans < omin * 0.85) err('how 보기 [' + l + ']: 정답 길이 ' + ans + ' 가 다른 보기(' + omin + '~' + omax + ')에서 튄다');
      if (Math.max.apply(null, lens) > Math.min.apply(null, lens) * 1.5) warn('how 보기 [' + l + ']: 길이 차가 크다 ' + lens.join('/'));
      cd.how.options.forEach(function (o) { if (/[()（）]/.test(S[l]['how.' + o] || '')) err('how 보기 [' + l + '] ' + o + ': 괄호가 붙어 튄다'); });
    });
    /* 한국어 조사: 이름·대상 필드가 받침에 맞는가 */
    function josaOk(base, withParticle, kind) { return withParticle === base + R.josa(base, kind); }
    cd.cast.forEach(function (c) {
      var n = S.ko['name.' + c.id]; if (n == null) return;
      if (!josaOk(n, S.ko['name.' + c.id + '.topic'], 'topic')) err('조사: name.' + c.id + '.topic = ' + S.ko['name.' + c.id + '.topic'] + ' (기대 ' + n + R.josa(n, 'topic') + ')');
      if (!josaOk(n, S.ko['name.' + c.id + '.subj'], 'subj')) err('조사: name.' + c.id + '.subj = ' + S.ko['name.' + c.id + '.subj'] + ' (기대 ' + n + R.josa(n, 'subj') + ')');
    });
    cd.slots.forEach(function (s) {
      ['subj', 'obj'].forEach(function (kind) {
        var full = S.ko[s.target + '.' + kind]; if (full == null) return;
        var stem = full.slice(0, -1), par = full.slice(-1);
        if (par !== R.josa(stem, kind)) err('조사: ' + s.target + '.' + kind + ' = ' + full + ' (기대 ' + stem + R.josa(stem, kind) + ')');
        /* 대상 이름이 그 낱말로 끝나는가 */
        var base = S.ko[s.target]; if (base && stem.slice(-base.length) !== base) err('조사: ' + s.target + '.' + kind + ' 가 ' + base + ' 로 끝나지 않는다');
      });
    });
    /* 변수 자리표: 정의되지 않은 {x} 가 남아 있는지 (공개·UI 문장의 알려진 변수만 허용) */
    var known = { name: 1, name_topic: 1, place: 1, tgt: 1, tgt_obj: 1, tgt_name: 1, build: 1, a: 1, b: 1, where: 1 };
    LANGS.forEach(function (l) { Object.keys(S[l]).forEach(function (k) {
      String(S[l][k]).replace(/\{(\w+)\}/g, function (m, v) { if (!known[v]) err('문자열 [' + l + '] ' + k + ': 알 수 없는 변수 {' + v + '}'); return m; });
    }); });
    return { errors: errors, warnings: warnings };
  };
  MYS.mods.add('rules.lint');
})();
