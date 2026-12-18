/* 화면 담당 — 크기 상수가 없는지(그림 교체 안전망) 시험.
   30-views.js 의 mys-layout 울타리 안 순수 함수(U.lay)만 잘라 불러, 현재 데이터(case01)와 최종 후보(_staging/c01)
   두 벌의 geom.json · assets.json 으로 같은 검사를 한다. 실행: node --test scripts/mystery/tests/views-geom.test.mjs  (읽기 전용 — 어떤 데이터도 쓰지 않는다) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, json } from './_env.mjs';

const src = fs.readFileSync(path.join(ROOT, 'src/30-views.js'), 'utf8');
const a = src.indexOf('/*mys-layout:start*/'), b = src.indexOf('/*mys-layout:end*/');
assert.ok(a > 0 && b > a, '순수 배치 울타리가 있다');
const U = {};
new Function('U', src.slice(a + '/*mys-layout:start*/'.length, b))(U);
const LAY = U.lay;

const SETS = { 'case01(현재)': ['case01/geom.json', 'case01/assets.json'] };
/* 새 그림 세트를 굽는 중이면(_staging/c01 이 있으면) 그 후보도 같은 검사를 한다 — 올린 뒤에는 폴더를 지우므로 없을 수 있다 */
if (fs.existsSync(path.join(ROOT, '_staging/c01/geom.json')) && fs.existsSync(path.join(ROOT, '_staging/c01/assets.json'))) SETS['_staging(최종 후보)'] = ['_staging/c01/geom.json', '_staging/c01/assets.json'];
const WIDTHS = [320, 360, 390, 430, 500];
const near = (x, y, tol, msg) => assert.ok(Math.abs(x - y) <= tol, msg + ' (' + x + ' vs ' + y + ')');

for (const [name, [gf, af]] of Object.entries(SETS)) {
  const geom = json(gf), assets = json(af), F = assets.files;

  test(name + ': 데이터 일관성 — 판·평면 크기는 assets.json, 확대 창 안의 사각형은 창 그림 안', () => {
    const z = geom.zoom;
    assert.deepEqual(geom.stage.px, [F.r00.w, F.r00.h], '스테이지 px = r00');
    assert.deepEqual(geom.plan.px, [F.r02.w, F.r02.h], '평면 px = r02');
    const zid = Object.values(geom.pano).length && null;   // (창 그림 id 는 case.witness.zoom — 아래에서 case.json 으로)
    const cd = json('case01/case.json'), zr = F[cd.witness.zoom];
    assert.ok(zr, '창 그림이 assets.json 에 있다');
    assert.deepEqual(z.px, [zr.w, zr.h], 'geom.zoom.px = 창 그림 w,h');
    for (const [p, q] of Object.entries(z.sil)) {
      const r = q.rect, im = F[q.id];
      assert.ok(r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= z.px[0] && r[1] < z.px[1], p + ' 윤곽 사각형이 창 그림 안(아래로는 그림 밖까지 늘어날 수 있다)');
      assert.deepEqual([r[2], r[3]], [im.w, im.h], p + ' 윤곽 크기 = 그림 크기');
      assert.ok(q.headY >= r[1] && q.headY < r[1] + r[3], p + ' 머리 행이 사각형 안');
    }
    for (const [k, q] of Object.entries(z.shadow)) {
      const r = q.rect, im = F[q.id];
      assert.ok(r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= z.px[0] && r[1] < z.px[1], k + ' 그림자 사각형 시작이 창 그림 안(아래는 그림 밖까지 늘어날 수 있다)');
      assert.deepEqual([r[2], r[3]], [im.w, im.h], k + ' 그림자 크기 = 그림 크기');
    }
    assert.ok(z.crossbar.y > 0 && z.crossbar.y < z.px[1] && z.mark.x > 0 && z.mark.x < z.px[0]);
  });

  for (const W of WIDTHS) {
    for (const H of [300, 460]) {
      for (const whole of [false, true]) {
        test(name + ': 확대 창 ' + W + 'x' + H + (whole ? ' 전체' : ' 1:1'), () => {
          const z = geom.zoom, K = 'T';
          const starts = [[z.mark.x, z.crossbar.y + z.ppd * 0.67], [0, 0], [z.px[0], z.px[1]], [z.px[0] / 2, z.px[1] / 2]];
          for (const [cx, cy] of starts) {
            const P = LAY.zoomPlace(z, W, H, cx, cy, whole, K), s = P.s;
            /* 그림이 화면보다 크면 화면을 덮고, 작으면 화면 안 */
            if (P.img.w >= W) assert.ok(P.img.x <= 1e-6 && P.img.x + P.img.w >= W - 1e-6, '가로를 덮는다'); else assert.ok(P.img.x >= -1e-6 && P.img.x + P.img.w <= W + 1e-6, '가로 안');
            if (P.img.h >= H) assert.ok(P.img.y <= 1e-6 && P.img.y + P.img.h >= H - 1e-6, '세로를 덮는다'); else assert.ok(P.img.y >= -1e-6 && P.img.y + P.img.h <= H + 1e-6, '세로 안');
            /* 한 가지 배율: 그림 폭·높이 모두 px × s */
            near(P.img.w, z.px[0] * s, 1e-6, '폭'); near(P.img.h, z.px[1] * s, 1e-6, '높이');
            /* 보이는 그림 픽셀 폭: 1:1 은 12° 분(그림보다 크지 않게), 전체는 그림 전체 */
            near(W / s, whole ? z.px[0] : Math.min(z.px[0], LAY.VIS_DEG * z.ppd), 1e-6, '보이는 가로 픽셀');
            /* 가로대 줄 = geom 의 y 를 같은 배율로 */
            near(P.crossY, P.img.y + z.crossbar.y * (P.img.h / z.px[1]), 1e-6, '가로대 줄');
            /* 사람 윤곽: 머리 행이 정확한 화면 행(1px 안) · 사각형은 그림 위 같은 자리 */
            for (const [p, q] of Object.entries(z.sil)) {
              const o = P.sil[p], want = P.img.y + q.headY * (P.img.h / z.px[1]);
              near(o.headY, want, 1, p + ' 머리 행');
              near(o.y + o.headRow * s, o.headY, 1, p + ' 사각형 안 머리 행');
              near(o.x, P.img.x + q.rect[0] * s, 1e-6, p + ' x'); near(o.w, q.rect[2] * s, 1e-6, p + ' w');
              assert.ok(o.x >= P.img.x - 1e-6 && o.x + o.w <= P.img.x + P.img.w + 1e-6 && o.headY >= P.img.y && o.headY <= P.img.y + P.img.h, p + ' 가로가 그림 안, 머리 행이 그림 안');
            }
            const sh = P.shadow; assert.ok(sh, '그림자'); assert.ok(sh.x >= P.img.x - 1e-6 && sh.x + sh.w <= P.img.x + P.img.w + 1e-6 && sh.y >= P.img.y - 1e-6);
            /* 보이는 창(0..W,0..H)이 가리키는 그림 픽셀은 그림 안 */
            assert.ok(P.src.x0 >= -1e-6 && P.src.x1 <= z.px[0] + 1e-6 || P.img.w < W, '보이는 가로 범위');
            assert.ok(P.src.y0 >= -1e-6 && P.src.y1 <= z.px[1] + 1e-6 || P.img.h < H, '보이는 세로 범위');
          }
          /* 처음 열 때(1:1) 가로대 줄과 그림자 머리쪽이 화면 안 */
          if (!whole) {
            const P = LAY.zoomPlace(z, W, H, z.mark.x, z.crossbar.y + z.ppd * 0.67, false, 'S');
            assert.ok(P.crossY > 0 && P.crossY < H, '시작 화면에 가로대 줄이 보인다');
          }
        });
      }
    }
  }

  test(name + ': 클로즈업·정지 그림 상자는 그림 비율 그대로 (자르지 않는다)', () => {
    const cd = json('case01/case.json'), ids = [];
    cd.evidence.forEach(e => { if (e.asset) ids.push(e.asset); });
    cd.hides.forEach(h => { ids.push(h.still.on, h.still.off); });
    assert.ok(ids.length >= 6);
    for (const id of ids) {
      const r = F[id]; assert.ok(r && r.w > 0 && r.h > 0, id);
      for (const side of [220, 300, 360, 420, 500]) {
        const bx = LAY.aspectBox(r.w, r.h, side);
        assert.equal(Math.max(bx.w, bx.h), side, id + ' 긴 변 = 상자 한 변');
        near(bx.w / bx.h, r.w / r.h, 0.01 * (r.w / r.h) + 0.02, id + ' 비율');
      }
    }
    /* 정사각이 아닌 최종 그림도 같은 규칙 */
    for (const [w, h] of [[1200, 800], [800, 1200], [640, 640], [328, 328], [1920, 1080]]) {
      const bx = LAY.aspectBox(w, h, 360);
      near(bx.w / bx.h, w / h, 0.02 * (w / h), w + 'x' + h);
      assert.ok(bx.w <= 360 && bx.h <= 360);
    }
    assert.deepEqual(LAY.aspectBox(undefined, undefined, 300), { w: 300, h: 300 }, '기록이 없으면 정사각');
  });

  for (const W of WIDTHS) {
    for (const H of [452, 664, 700]) {
      test(name + ': 스테이지·평면 판 ' + W + 'x' + H + ' — 비율·표식이 판 안', () => {
        for (const [kind, rid] of [['stage', 'r00'], ['plan', 'r02']]) {
          const r = F[rid], pad = kind === 'stage' ? 0 : 8, f = LAY.fit(r.w, r.h, W, H, pad, pad);
          assert.ok(f.left >= 0 && f.top >= 0 && f.left + f.w <= W && f.top + f.h <= H, kind + ' 판이 장면 안');
          near(f.w / f.h, r.w / r.h, 0.01, kind + ' 비율');
          const g = geom[kind], all = [].concat(Object.values(g.spots), Object.values(g.markers || {}), Object.values(g.hot || {}), Object.values(g.start ? [g.start] : []));
          for (const q of all) { assert.ok(q.u >= 0 && q.u <= 1 && q.v >= 0 && q.v <= 1); const x = f.left + q.u * f.w, y = f.top + q.v * f.h; assert.ok(x >= f.left && x <= f.left + f.w && y >= f.top && y <= f.top + f.h); }
        }
      });
    }
  }

  /* 표식 이름표: 켜진 이름표 전부(최악) — 판 안 · 토스트 구역 밖 · 서로·토큰·자기 점을 안 가림 */
  for (const lang of ['ko', 'en']) {
    const S = json('case01/strings.views.' + lang + '.json');
    for (const W of [320, 360]) {
      test(name + ': 표식 이름표 전부 켜기 ' + lang + ' ' + W + 'px', () => {
        const H = W === 320 ? 452 : 664, ZONE = 76;
        const f = LAY.fit(F.r00.w, F.r00.h, W, H, 0, 0), g = geom.stage, box = { x: 0, y: 0, w: f.w, h: f.h };
        const avoid = [{ x: -f.left - 50, y: -f.top - 50, w: W + 100, h: ZONE + 50, k: 'zone' }];
        const ids = Object.keys(g.spots).sort((p, q) => (g.spots[p].v - g.spots[q].v) || (g.spots[p].u - g.spots[q].u));
        const cur = g.spots[ids[0]];
        avoid.push({ x: cur.u * f.w - 18, y: cur.v * f.h - 42, w: 36, h: 50, k: 'tok' });
        ids.forEach(id => avoid.push({ x: g.spots[id].u * f.w - 11, y: g.spots[id].v * f.h - 11, w: 22, h: 22, k: 'dot', id }));
        Object.values(g.hot || {}).concat(Object.values(g.markers || {})).forEach(q => avoid.push({ x: q.u * f.w - 14, y: q.v * f.h - 14, w: 28, h: 28, k: 'dot' }));
        const items = ids.map(id => {
          /* 이름표는 최대 폭 LBL_MAXW 에서 줄을 바꾼다(CSS max-width) — 글자 폭은 어림 */
          const t = S['v.spot.' + id], tw = Array.from(t).length * (lang === 'ko' ? 14.5 : 7.6), LBL_MAXW = 128, w = Math.round(Math.min(tw + 18, LBL_MAXW)), lines = Math.max(1, Math.ceil(tw / (w - 18)));
          return { id, m: { x: g.spots[id].u * f.w, y: g.spots[id].v * f.h }, sz: { w, h: 4 + lines * 18 } };
        });
        const res = LAY.labelPlaceAll(items, box, avoid), placed = [];
        for (const it of items) {
          const r = res[it.id], rc = { x: r.x, y: r.y, w: it.sz.w, h: it.sz.h }, id = it.id, m = it.m;
          assert.ok(rc.x >= 0 && rc.y >= 0 && rc.x + rc.w <= box.w && rc.y + rc.h <= box.h, id + ' 이름표가 판 안 ' + JSON.stringify(rc));
          assert.equal(LAY.ov(rc, avoid[0]), 0, id + ' 이름표가 토스트 구역을 가린다');
          placed.forEach(o => assert.equal(LAY.ov(rc, o), 0, id + ' 이름표가 ' + o.id + ' 이름표와 겹친다'));
          assert.equal(LAY.ov(rc, avoid[1]), 0, id + ' 이름표가 토큰을 가린다');
          assert.equal(LAY.ov(rc, { x: m.x - 12, y: m.y - 12, w: 24, h: 24 }), 0, id + ' 이름표가 자기 점을 가린다');
          placed.push(Object.assign({ id }, rc));
        }
      });
    }
  }

  test(name + ': 가장자리 색 그라데이션 문자열', () => {
    const g = LAY.edgeGradient([10, 20, 30], [40, 50, 60], 80, 500, 664);
    assert.match(g, /^linear-gradient\(180deg,rgb\(10,20,30\) 0,rgb\(10,20,30\) 80px,rgb\(40,50,60\) 580px,rgb\(40,50,60\) 664px\)$/);
  });
}

/* ───── 표식 누르기 판정(순수) · 썸네일 크기 · 좁은 판 ───── */
test('tapPick: 막이는 24px 안의 자리·단서에 지고, 애매하면 고르게 하고, 분명하면 바로 연다', () => {
  const P = LAY.tapPick;
  assert.deepEqual(P([]), { kind: 'none' });
  assert.deepEqual(P([{ d: 40 }]), { kind: 'none' }, '30px 밖은 아무것도 아니다');
  assert.deepEqual(P([{ d: 12 }]), { kind: 'one', i: 0 });
  /* 가장 가까운 것이 둘째보다 10px 이상 가까우면 바로 */
  assert.deepEqual(P([{ d: 5 }, { d: 16 }]), { kind: 'one', i: 0 });
  /* 10px 미만 차이는 고르게(둘, 셋) */
  assert.deepEqual(P([{ d: 9 }, { d: 11 }]), { kind: 'choose', set: [0, 1] });
  assert.deepEqual(P([{ d: 12 }, { d: 10 }, { d: 14 }]), { kind: 'choose', set: [1, 0, 2] });
  assert.equal(P([{ d: 10 }, { d: 11 }, { d: 12 }, { d: 13 }]).set.length, 3, '최대 3개');
  /* 24px 밖의 둘째는 애매함에 끼지 않는다 */
  assert.deepEqual(P([{ d: 20 }, { d: 27 }]), { kind: 'one', i: 0 });
  /* 막이: 자리·단서가 24px 안에 있으면 막이가 아무리 가까워도 진다, 없으면 30px 안에서 받는다 */
  assert.deepEqual(P([{ d: 2, blk: true }, { d: 20 }]), { kind: 'one', i: 1 });
  assert.deepEqual(P([{ d: 2, blk: true }, { d: 12 }, { d: 14 }]), { kind: 'choose', set: [1, 2] }, '막이는 고르기 창에 끼지 않는다');
  assert.deepEqual(P([{ d: 2, blk: true }, { d: 27 }]), { kind: 'one', i: 0 }, '자리·단서가 24px 밖이면 막이가 받는다');
  assert.deepEqual(P([{ d: 26, blk: true }]), { kind: 'one', i: 0 });
});

test('thumbPx: min(320, 160×DPR 올림), 최소 160', () => {
  const T = LAY.thumbPx;
  assert.equal(T(1), 160); assert.equal(T(1.5), 240); assert.equal(T(2), 320); assert.equal(T(3), 320); assert.equal(T(2.625), 320);
  assert.equal(T(0.5), 160); assert.equal(T(undefined), 160);
});

test('narrowBoard: 480 미만이면 막이를 그리지 않는다', () => {
  assert.equal(LAY.narrowBoard(320), true); assert.equal(LAY.narrowBoard(479), true);
  assert.equal(LAY.narrowBoard(480), false); assert.equal(LAY.narrowBoard(520), false);
});

for (const [name, [gf]] of Object.entries(SETS)) {
  test(name + ': 가까운 표식 쌍의 한가운데를 누르면 고르기(320·360·390), 점 한가운데는 바로 그 표식', () => {
    const geom = json(gf), g = geom.stage;
    for (const w of [320, 360, 390]) {
      const h = w * g.px[1] / g.px[0];
      const pts = [];
      Object.entries(g.spots).forEach(([k, q]) => pts.push({ k: 'spot:' + k, x: q.u * w, y: q.v * h }));
      Object.entries(g.hot || {}).forEach(([k, q]) => pts.push({ k: 'hot:' + k, x: q.u * w, y: q.v * h }));
      Object.entries(g.markers || {}).filter(([k]) => /^blocker\./.test(k)).forEach(([k, q]) => pts.push({ k: 'blk:' + k, blk: true, x: q.u * w, y: q.v * h }));
      const at = (x, y) => pts.map(p => ({ d: Math.hypot(p.x - x, p.y - y), blk: !!p.blk }));
      /* 점 한가운데 = 바로 그 표식(좁은 판에서는 막이가 없어도 같다) */
      for (const p of pts.filter(p => !p.blk)) {
        const r = LAY.tapPick(at(p.x, p.y).filter((_, i) => !pts[i].blk));
        const live = pts.filter(q => !q.blk);
        assert.equal(r.kind, 'one', w + 'px ' + p.k + ' 한가운데는 바로 연다');
        assert.equal(live[r.i].k, p.k, w + 'px ' + p.k + ' 한가운데가 다른 표식으로 간다');
      }
      /* 24px 안으로 붙은 모든 쌍의 한가운데는 고르기 창에 둘 다 있다 */
      const live = pts.filter(p => !p.blk);
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const d = Math.hypot(live[i].x - live[j].x, live[i].y - live[j].y);
        if (d > 2 * 22) continue;                       // 한가운데가 둘 다 22px 안일 때만
        const mx = (live[i].x + live[j].x) / 2, my = (live[i].y + live[j].y) / 2;
        const r = LAY.tapPick(live.map(p => ({ d: Math.hypot(p.x - mx, p.y - my) })));
        assert.equal(r.kind, 'choose', w + 'px ' + live[i].k + '|' + live[j].k + ' (' + d.toFixed(1) + 'px) 한가운데는 고르기');
        assert.ok(r.set.includes(i) && r.set.includes(j), w + 'px 고르기 창에 두 표식이 다 있다');
      }
    }
  });
}
