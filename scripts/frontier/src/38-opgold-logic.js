/* 38-opgold-logic.js - 황금 수확(Golden Vine): 규칙(SZFO.gold) + 저장 거래(SZF.outpostOps.gold).
 * 원천: docs/spacez_frontier/OUTPOST_YARD.md 5.2 · 5.4 · 5.5. DOM·시계·난수 호출 없음 — 시각과 씨앗은 전부 인자.
 * 36(SZFO, SZFO.bump, SZFO.play)·37(SZF.outpostOps._play) 뒤에 읽는다. 클래식 스크립트이고 module.exports 가 있다.
 *
 * 구현 메모(설계서가 말하지 않은 곳)
 *  - 좌표는 0..1(판 상자 안). x 는 열매마다 가운데에서 좌우 번갈아 0.16~0.34 떨어진다. 화면이 상자·가로 배치로 바꾼다.
 *  - 열매 i 의 창 = [at[i] - wide, at[i] + wide]. 창끼리 겹치지 않는다(gapMin 1.3 > 2 × wide 0.4 = 0.8).
 *  - first 판: perf = perfFirst(0.22). 점수 바닥 firstMin(0.7). '시범 열매'는 화면이 q = 1 로 센다.
 *  - 계정 키 gd_d(UTC 일수 × 4 + 그날 받은 자료 0..3)와 땅 키 bmn(시작 횟수)은 처음 쓸 때 생긴다.
 *  - 2026-12-14 손질: perf 0.12→0.08 · wide 0.5→0.4(사람 모형으로 잰 값, 시험 참조) · eff.pct(실제 생산 증가율) 추가 · gd_d 일수×4+받은 자료.
 *  - start 도 save 를 쓴다(bmn + 1). 열었다 나가도 bmq 는 안 생기므로 '첫 판' 은 그대로다.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  const TABLE = {
    n: 7, t0: 2.0, gapMin: 1.3, gapSpan: 1.0,
    perf: 0.08, perfFirst: 0.22, wide: 0.4, qEdge: 0.4, qMiss: 0.3, firstMin: 0.7,
    r: 0.12, rMinPx: 26, y0: 0.86, dy: 0.12, xMin: 0.16, xSpan: 0.18, root: [0.5, 0.97]
  };
  const fin = (n) => typeof n === 'number' && isFinite(n);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const PLAY = () => root.SZFO.play;
  const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach((k) => deepFreeze(o[k])); } return o; };

  function seedOf(id, n) { return PLAY().fnv(id + '|gold|' + (fin(n) ? Math.floor(n) : 0)); }

  function make(seed, o) {
    const first = !!(o && o.first);
    const r = PLAY().mul(PLAY().fnv(seed + '|g'));
    let side = r() < 0.5 ? -1 : 1;
    const pts = [], at = [];
    for (let i = 0; i < TABLE.n; i++) {
      const x = 0.5 + side * (TABLE.xMin + TABLE.xSpan * r());
      const y = TABLE.y0 - i * TABLE.dy;
      at.push(i ? at[i - 1] + TABLE.gapMin + TABLE.gapSpan * r() : TABLE.t0);
      pts.push({ x: x, y: y });
      side = -side;
    }
    return deepFreeze({ v: 1, seed: seed, first: first, n: TABLE.n, pts: pts, at: at, perf: first ? TABLE.perfFirst : TABLE.perf, wide: TABLE.wide, end: at[TABLE.n - 1] + TABLE.wide + 0.5 });
  }

  // 지금 딸 열매 i 를 시각 t 에 눌렀을 때. 창이 안 열렸으면 null(벌 없음)
  function quality(plan, i, t) {
    const a = plan.at[i], w = plan.wide;
    if (!(t >= a - w)) return null;
    const dt = Math.abs(t - a);
    if (dt <= plan.perf + 1e-9) return { q: 1, k: 'perfect' };          // 1e-9: 경계의 부동소수 오차(a ± perf)를 같은 쪽으로
    if (t <= a + w) return { q: Math.min(1, 1 - (1 - TABLE.qEdge) * (dt - plan.perf) / (w - plan.perf)), k: 'good' };
    return { q: TABLE.qMiss, k: 'miss' };
  }
  function due(plan, i, t) { return t > plan.at[i] + plan.wide; }

  // 빛의 자리. root → pts[0] → … → pts[6] 꺾은선 위를 열매마다 박자에 맞춰 곧게 오른다
  function bead(plan, t) {
    const n = plan.n, rt = TABLE.root;
    const V = [{ x: rt[0], y: rt[1] }].concat(plan.pts);
    if (!(t > 0)) return { x: V[0].x, y: V[0].y, seg: 0 };
    for (let i = 0; i < n; i++) {
      if (t <= plan.at[i]) {
        const a = i ? plan.at[i - 1] : 0, k = (t - a) / (plan.at[i] - a), p = V[i], q = V[i + 1];
        return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, seg: i };
      }
    }
    // 끝 열매를 지난 뒤: 마지막 마디와 같은 속도로 위(y 감소)로 빠져나간다
    const p5 = V[n - 1], p6 = V[n], dtl = plan.at[n - 1] - (n > 1 ? plan.at[n - 2] : 0);
    const sp = Math.hypot(p6.x - p5.x, p6.y - p5.y) / dtl;
    return { x: p6.x, y: p6.y - sp * (t - plan.at[n - 1]), seg: n };
  }

  function score(plan, qs) {
    let s = 0;
    for (let i = 0; i < plan.n; i++) {
      let q = qs && qs[i] != null ? qs[i] : null;
      if (q && typeof q === 'object') q = q.q;
      s += fin(q) ? clamp(q, 0, 1) : TABLE.qMiss;
    }
    s /= plan.n;
    return plan.first ? Math.max(s, TABLE.firstMin) : s;
  }
  function stars(sc) { return sc >= 0.9 - 1e-12 ? 3 : sc >= 0.7 - 1e-12 ? 2 : 1; }

  const gold = { TABLE: TABLE, seedOf: seedOf, make: make, quality: quality, due: due, bead: bead, score: score, stars: stars };
  if (root.SZFO) root.SZFO.gold = gold;

  /* ------------------------------------------------------------------ 저장 거래 (SZF.outpostOps.gold) */
  const bail = (r) => ({ __opfail: true, r: r });
  const anyDone = (bs, id, base) => Object.keys(bs.b || {}).some((k) => (((k === id && base) ? base : bs.b[k]).bmq | 0) > 0);

  // gd_d = UTC 일수 × 4 + 그날 받은 자료(0..3). 자동 단추가 먼저 1을 받아도 뒤의 손 판이 차액을 받는다(탐사차와 같은 규칙)
  const gdDay = (v) => Math.floor(Math.max(0, (v | 0)) / 4);
  const gdPaid = (v) => Math.max(0, (v | 0)) % 4;

  function opsView(id, now) {
    const O = SZF.outpostOps, Z = root.SZFO;
    if (!O || !Z || !Z.bump || !Z.farm || !SZF.save || !SZF.econ) return null;
    now = (now === undefined || now === null) ? SZF.now() : now;
    const s = SZF.save.get();
    if (!s || !s.bs || typeof s.bs !== 'object' || (s.bs.v | 0) > Z.V) return null;
    const v = O.view(id, now);
    if (!v || !v.opened) return null;
    const un = Z.farm.unlocked(v.bs) || [];
    // paid = 오늘 받을 자료를 더 받을 수 없다(그날 3 을 다 받았거나, 시계가 앞섰던 저장이라 오늘이 잠겼다). 읽기 전용 정보이고 화면은 읽지 않는다
    const dn = PLAY().dayOf(now), sd = gdDay(v.bs.gd_d), sp = gdPaid(v.bs.gd_d);
    const paid = sd > dn || (sd === dn && sp >= 3);
    return {
      id: id, st: Z.bump.state(v.base, v.env, now, v.bs), n: v.base.bmn | 0,
      first: !anyDone(v.bs, id, v.base), crop: un.length ? Math.max.apply(null, un) : 1,
      paid: paid, pal: v.env.pal
    };
  }

  function opsStart(id) {
    const O = SZF.outpostOps, Z = root.SZFO;
    if (!O || !O._play || !Z || !Z.bump) return { ok: false, why: 'none' };
    const out = O._play.tx(id, true, (c) => {
      if ((c.bs.v | 0) > Z.V) throw bail({ ok: false, why: 'none' });
      const st = Z.bump.state(c.base, c.env, c.now, c.bs);
      if (!(st.avail && st.work)) throw bail({ ok: false, why: 'none' });
      const n = c.base.bmn | 0, seed = seedOf(id, n), first = !anyDone(c.bs, id, c.base);
      const nb = Object.assign({}, c.base, { bmn: n + 1 });
      O._play.put(c, nb, c.bs, null, 0);
      return { ok: true, n: n, seed: seed, first: first };
    });
    if (out && out.ok) O._play.done(id, 'gold');
    return out;
  }

  function opsDone(id, res) {
    const O = SZF.outpostOps, Z = root.SZFO;
    if (!O || !O._play || !Z || !Z.bump) return { ok: false, why: 'none' };
    if (!res || typeof res !== 'object') return { ok: false, why: 'none' };
    const out = O._play.tx(id, true, (c) => {
      if ((c.bs.v | 0) > Z.V) throw bail({ ok: false, why: 'none' });
      if ((c.base.bmn | 0) < 1) throw bail({ ok: false, why: 'none' });
      const st = Z.bump.state(c.base, c.env, c.now, c.bs);
      if (!st.has) throw bail({ ok: false, why: 'none' });
      const sc = fin(res.score) ? clamp(res.score, 0, 1) : 0, auto = !!res.auto;
      const tune = auto ? Z.bump.auto() : Z.bump.tune(sc);
      const ap = Z.bump.apply({ base: c.base, now: c.now }, tune);
      const nb = ap.base;
      const S = Z.steady(nb, c.env, c.now);
      const b = S.bump || { q: 0, grow: 1, rate: 0, gain: 0 };
      // pct = 풍작이 실제로 더한 생산의 비율(상한에 눌린 뒤의 값). 칩은 표의 +10% 가 아니라 이 값을 보인다
      const rc = S.rateCapped || {}, tot = (+rc.prp || 0) + (+rc.aly || 0) + (+rc.dat || 0), base0 = tot - (+b.gain || 0);
      const pct = (b.gain > 0 && base0 > 1e-9) ? b.gain / base0 : 0;
      const eff = { q: b.q, grow: b.grow, rate: b.rate, gain: b.gain, pct: pct, endMs: +nb.bmt || 0 };
      let dat = 0, nbs = c.bs;
      // gd_d = 일수 × 4 + 그날 받은 자료. 그날 이미 받은 만큼을 빼고 차액만 준다(자동 → 손 이어도 손해 없음)
      // 시계가 되감긴 저장(일수가 내일보다 앞)은 오늘만 잠그고 키를 오늘로 되돌린다 — clampDay 만 쓰면 키가 따라올 때까지 그 땅의 자료가 계속 잠긴다
      const dn = PLAY().dayOf(c.now), sd = gdDay(c.bs.gd_d), sp = gdPaid(c.bs.gd_d);
      const want = Math.min(3, Math.max(0, Z.bump.dat(stars(sc), auto || tune.q < 2) | 0));
      if (dn >= 0) {
        if (sd > dn + 1) nbs = Object.assign({}, c.bs, { gd_d: dn * 4 + 3 });
        else if (sd < dn) { dat = want; nbs = Object.assign({}, c.bs, { gd_d: dn * 4 + want }); }
        else if (sd === dn && want > sp) { dat = want - sp; nbs = Object.assign({}, c.bs, { gd_d: dn * 4 + want }); }
      }
      O._play.put(c, nb, nbs, dat ? { dat: dat } : null, 0);
      return { ok: true, tune: tune, eff: eff, kept: !ap.changed, dat: dat };
    });
    if (out && out.ok) O._play.done(id, 'gold');
    return out;
  }

  if (SZF.outpostOps) SZF.outpostOps.gold = { view: opsView, start: opsStart, done: opsDone };
  if (typeof module !== 'undefined' && module.exports) module.exports = gold;
})();
