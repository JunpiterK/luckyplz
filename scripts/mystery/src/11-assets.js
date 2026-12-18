/* 그룹 미스터리 — core: 에셋 로더 (ENGINE.md §8).
   단계(P0·P1·P1b·P2) · 동시 4개 · 실패 시 0.8/1.6/3.2초 뒤 3회 재시도 → 글자가 쓰인 자리표시 캔버스(절대 reject 안 함, 방을 막지 않는다).
   소비자는 img.width 가 아니라 rec.w/rec.h(인덱스 크기)로 배치한다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var IDX = MYS.data.assets || { files: {}, base: '/assets/mystery/c01/' };
  var PLAN = MYS.data.plan || { items: [] };
  var BASE = IDX.base || PLAN.base || '/assets/mystery/c01/';
  var cache = {}, pend = {}, failedIds = {};
  var queue = [], active = 0, MAXC = 4, ATTEMPT_MS = 20000;
  var planById = {};
  (PLAN.items || []).forEach(function (it) { planById[it.id] = it; });

  function rec(id) { var f = IDX.files && IDX.files[id]; if (!f) return null; var o = { id: id }; for (var k in f) o[k] = f[k]; return o; }
  function size(id) {
    var r = IDX.files && IDX.files[id], p = planById[id];
    if (r && r.w) return { w: r.w, h: r.h };
    if (p && p.px) return { w: p.px[0], h: p.px[1] };
    return { w: 64, h: 64 };
  }
  function url(id) { var r = IDX.files && IDX.files[id]; if (!r) return null; return BASE + r.f + (r.v ? '?v=' + r.v : ''); }

  /* 글자가 쓰인 자리표시(최대 변 256px — 큰 파노를 메모리에 통째로 만들지 않는다) */
  function placeholder(id) {
    var s = size(id), k = Math.min(1, 256 / Math.max(s.w, s.h));
    var c = document.createElement('canvas'); c.width = Math.max(8, Math.round(s.w * k)); c.height = Math.max(8, Math.round(s.h * k));
    var g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#25305a'; g.fillRect(0, 0, c.width, c.height);
      g.strokeStyle = '#f2b441'; g.lineWidth = 2; g.strokeRect(2, 2, c.width - 4, c.height - 4);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(c.width, c.height); g.moveTo(c.width, 0); g.lineTo(0, c.height); g.globalAlpha = .35; g.stroke(); g.globalAlpha = 1;
      /* 글자·id 를 쓰지 않는다 — 못 받은 그림의 종류(숨김 변형 등)를 보이지 않게 */
    }
    return c;
  }

  function fetchImg(id) {
    return new Promise(function (res) {
      var u = url(id); if (!u) { res(null); return; }
      var im = new Image(), done = false;
      var t = setTimeout(function () { if (!done) { done = true; im.onload = im.onerror = null; res(null); } }, ATTEMPT_MS);
      im.onload = function () { if (done) return; done = true; clearTimeout(t); res(im); };
      im.onerror = function () { if (done) return; done = true; clearTimeout(t); res(null); };
      im.decoding = 'async';
      im.src = u;
    });
  }

  function runOne(id, resolve) {
    var n = 0;
    (function go() {
      fetchImg(id).then(function (im) {
        if (im) {
          var s = size(id), r = IDX.files[id] || {};
          delete failedIds[id];   /* 다시 받아 성공하면 실패 목록에서 뺀다 */
          resolve(cache[id] = { id: id, img: im, ok: true, ph: !!r.ph, w: s.w, h: s.h });
        } else if (IDX.files && IDX.files[id] && n < 3) {
          setTimeout(go, 800 * Math.pow(2, n++));
        } else {
          failedIds[id] = 1;
          var s2 = size(id);
          resolve(cache[id] = { id: id, img: placeholder(id), ok: false, ph: true, w: s2.w, h: s2.h });
          if (IDX.files && IDX.files[id]) MYS.bus.emit('assets:fail', { id: id });
          else MYS.dev.err('assets', 'unknown id ' + id);
        }
      });
    })();
  }

  function pump() {
    while (active < MAXC && queue.length) {
      queue.sort(function (a, b) { return (b.prio - a.prio) || (a.seq - b.seq); });
      var q = queue.shift(); active++;
      (function (q) {
        runOne(q.id, function (r) { active--; q.resolve(r); delete pend[q.id]; pump(); });
      })(q);
    }
  }
  var seq = 0;

  function load(id, opts) {
    if (Array.isArray(id)) return Promise.all(id.map(function (i) { return load(i, opts); }));
    var c = cache[id]; if (c && c.ok) return Promise.resolve(c);
    var prio = (opts && opts.prio) || 0;
    if (pend[id]) {
      /* 아직 줄을 서 있는 낮은 우선순위 요청이 있으면, 지금 급하게 필요한 쪽(prio 높음)에 맞춰 올린다 */
      for (var qi = 0; qi < queue.length; qi++) if (queue[qi].id === id && queue[qi].prio < prio) queue[qi].prio = prio;
      return pend[id];
    }
    pend[id] = new Promise(function (resolve) { queue.push({ id: id, prio: prio, seq: seq++, resolve: resolve }); pump(); });
    return pend[id];
  }

  function itemsOf(pred) {
    return (PLAN.items || []).filter(pred).sort(function (a, b) {
      var oa = a.order == null ? 1e9 : a.order, ob = b.order == null ? 1e9 : b.order;
      return (oa - ob) || (parseInt(a.id.slice(1), 10) - parseInt(b.id.slice(1), 10));
    });
  }
  function loadList(name, list, prio) {
    var total = list.length, done = 0, bad = 0;
    if (!total) return Promise.resolve({ ok: 0, fail: 0 });
    return new Promise(function (resolve) {
      list.forEach(function (it) {
        load(it.id, { prio: prio || 0 }).then(function (r) {
          done++; if (!r.ok) bad++;
          MYS.bus.emit('assets:progress', { phase: name, done: done, total: total, failed: bad });
          if (done === total) { MYS.bus.emit('assets:ready', { phase: name }); resolve({ ok: total - bad, fail: bad }); }
        });
      });
    });
  }
  var phaseP = {};
  MYS.assets = {
    url: url, rec: rec, size: size, load: load,
    get: function (id) { var c = cache[id]; return c || null; },
    ready: function (id) { return !!(cache[id] && cache[id].ok); },
    /* 단계 전체(P0·P1·P2). 같은 단계를 다시 불러도 한 번만 받는다 */
    phase: function (name) {
      if (phaseP[name]) return phaseP[name];
      return (phaseP[name] = loadList(name, itemsOf(function (it) { return it.phase === name; }), name === 'P0' ? 2 : name === 'P1' ? 1 : 0));
    },
    /* 한 자리(group)의 파노 둘 + 모든 가림막 레이어를 항상 함께(요청이 판을 알리지 않게) */
    group: function (name) { return loadList('G:' + name, itemsOf(function (it) { return it.group === name && it.phase === 'P1b'; }), 3); },
    /* 파노 하나를 쓰는 데 필요한 그림 전부 = 파노 + 가림막 레이어(두 변형 모두) + 패치. 판 상태(변형)를 요청이 알리지 않게 항상 전부 함께 받는다. geom 에서만 읽는다 */
    panoSet: function (panoId) {
      var out = [panoId], g = MYS.data.geom, gp = g && g.pano && g.pano[panoId];
      if (gp) {
        (gp.blockers || []).forEach(function (b) { Object.keys(b.layers || {}).sort().forEach(function (v) { out.push(b.layers[v].id); }); });
        Object.keys(gp.patches || {}).sort().forEach(function (k) { if (gp.patches[k] && gp.patches[k].id) out.push(gp.patches[k].id); });
      }
      return out.filter(function (x, i, a) { return a.indexOf(x) === i; });
    },
    /* 일부 그림만 다시 받는다(덮개의 '다시 시도'). 실패 기록·자리표시 캐시를 버리고 새로 요청한다 */
    retry: function (ids) {
      ids = [].concat(ids || []);
      ids.forEach(function (i) { delete failedIds[i]; if (cache[i] && !cache[i].ok) delete cache[i]; });
      return load(ids, { prio: 7 });
    },
    busy: function () { return active > 0 || queue.length > 0; },
    retryFailed: function () {
      var ids = Object.keys(failedIds); ids.forEach(function (i) { delete failedIds[i]; delete cache[i]; });
      return Promise.all(ids.map(function (i) { return load(i); }));
    },
    failed: function () { return Object.keys(failedIds); },
    isPlaceholderSet: function () { return !!IDX.placeholder; },
    plan: planById
  };
  MYS.mods.add('core.assets');
})();
