/* 37-outpostops.js — 개척지 저장 연결 (SZF.outpostOps). OUTPOST.md 5.3.
 * 규칙(SZFO, 36-outpostrules.js)의 순수 결과를 SZF.save.commit 한 번으로 저장에 적는다. DOM·소리·그림 없음.
 * 모든 쓰기: fresh() → commit 안에서 SZFO.advance 로 그 땅을 now 까지 굴린 뒤 사건을 적용 → 실패하면 던져서 commit 이 되돌린다(저장 불변).
 * SZFO 가 안 실린 페이지(온라인 전쟁 방)에서는 enabled() 가 false 이고 쓰기는 전부 {ok:false, why:'none'} 이다.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  const Z = () => root.SZFO || null;
  const S = () => SZF.save.get();
  const KIT_KINDS = { orbit: 1, colony: 1, wp: 1, boss: 1, finale: 1 };   // 키트 크레딧을 세는 목적지 종류(home 제외)
  const UNDO_MS = 4000;
  const OPEN_BITS = 2047;                                                  // 튜토리얼 비트 1~1024 한꺼번에(건너뛰기)

  const fail = (why) => ({ __opfail: true, r: { ok: false, why } });

  /* ───────── 기본 조회 ───────── */
  function enabled() {
    if (!Z()) return false;
    try { if (root.location && /[?&]outpost=0(&|$)/.test(String(root.location.search || ''))) return false; } catch (e) { /* 무시 */ }
    try { if (root.localStorage && root.localStorage.getItem('szf_op_off') === '1') return false; } catch (e) { /* 무시 */ }
    return true;
  }
  function eligible(id) {
    const z = Z();
    if (!z || typeof id !== 'string') return false;
    const c = S().col.find((x) => x.id === id);
    if (!c || c.b === 'relay') return false;
    const d = SZF.data && SZF.data.DEST && SZF.data.DEST[id];
    return !!(d && z.eligible(d).ok);
  }
  function ids() { return S().col.filter((c) => eligible(c.id)).map((c) => c.id); }
  function firstEligible() { const a = ids(); return a.length ? a[0] : null; }
  function keyIds() {
    const D = SZF.data && SZF.data.DEST ? SZF.data.DEST : {};
    return Object.keys(D).filter((k) => KIT_KINDS[D[k].kind]);
  }

  /* ───────── 읽기 전용 ───────── */
  function view(id, now) {
    const z = Z();
    if (!z) return null;
    now = (now === undefined) ? SZF.now() : now;
    const s = S();
    const env = SZF.econ.outpostEnv(now)[id];
    if (!env) return null;
    const opened = !!(s.bs.b && s.bs.b[id]);
    const base0 = opened ? s.bs.b[id] : z.newBase(id, now);
    const adv = z.advance({ base: base0, bs: s.bs, env, now });
    const base = adv.base;
    const D = SZF.outpostData || {};
    const cph = D.CAP_PER_LV || { prp: 6.4, aly: 4.8, dat: 2.4 };
    return {
      id, env, site: env.site, base, bs: adv.bs, opened,
      st: z.steady(base, env, now), bars: z.bars(base, env, now), badge: opened ? z.badge(base0, env, now) : { ripe: 0, done: 0, dust: false, idle: 0, ready: false },
      cells: { open: z.openCells(env.lv), rocks: z.rocks(id, env.created, env.lv) },
      kit: adv.bs.kit | 0,
      fab: z.fab.state(base, env, now),                                                         // 키트 공방 선반(OUTPOST_LAB.md 2.3)
      lab: z.research.labState(base, env, now),                                                 // 이 땅 분석실의 가장 좋은 상태('none' 포함)
      gate: z.tutPending(adv.bs, env),                                                          // 안내가 아직 남았다 → 세 번째 조각 카드는 잠김
      nw: s.bs.nw | 0,                                                                          // 본 것 비트
      nw2: s.bs.nw2 | 0,                                                                        // 네 번째 조각 카드 본 것 비트(없으면 0)
      res: { prp: s.res.prp, aly: s.res.aly, dat: s.res.dat },
      pending: { prp: base.acc.prp, aly: base.acc.aly, dat: base.acc.dat },                       // 이 땅에 쌓인 날 값(코어 승수 전)
      cap: { prp: cph.prp * env.lv, aly: cph.aly * env.lv, dat: cph.dat * env.lv },             // 시간당 상한(§2.11)
      tut: z.tutNext(adv.bs, base, env)
    };
  }

  /* ───────── 쓰기 틀 ───────── */
  // fn(c) 안에서 fail(why) 를 던지면 commit 이 되돌리고 {ok:false, why} 를 돌려준다. 성공하면 fn 이 돌려준 객체를 그대로 반환
  function tx(id, needBase, fn) {
    const z = Z();
    if (!z) return { ok: false, why: 'none' };
    try { SZF.save.sync(); } catch (e) { /* 현재 캐시로 */ }
    const now = SZF.now();
    let out = null;
    try {
      SZF.save.commit((x) => {
        if (x.v > SZF.save.cur || !isObj(x.bs) || (x.bs.v | 0) > z.V) throw fail('none');
        let c = null;
        if (id !== null) {
          const env = SZF.econ.outpostEnv(now)[id];
          if (!env) throw fail('none');
          const have = x.bs.b && x.bs.b[id];
          if (needBase && !have) throw fail('none');
          const base0 = have ? (((+have.t || 0) > now) ? Object.assign({}, have, { t: Math.min(+have.t, Math.max(0, Math.min(now, +env.claim || now))) }) : have) : z.newBase(id, now);   // 앞섰던 시계가 남긴 미래 t 는 지금으로 당긴다
          const adv = z.advance({ base: base0, bs: x.bs, env, now });
          c = { x, id, env, now, base: adv.base, bs: adv.bs, opened: !!have };
        } else c = { x, id: null, now, bs: x.bs };
        out = fn(c);
      });
    } catch (e) {
      if (e && e.__opfail) return e.r;
      throw e;
    }
    return out;
  }
  const cxOf = (c) => ({ base: c.base, bs: c.bs, env: c.env, res: c.x.res, now: c.now, tech: Z().research.lv(c.bs.ot | 0, 'thump') > 0 });
  // 결과를 저장에 적는다: base·bs 교체, 전역 자원 증감, 튜토리얼 비트(+균형이면 1024)
  function put(c, base, bs, d, bits) {
    const z = Z();
    const nbs = Object.assign({}, bs);
    nbs.b = Object.assign({}, bs.b);
    const wb = (c.id !== null) ? (base || c.base) : null;   // base 가 null 이어도(놀이 3종 — _play.put) 앞으로 간 base 는 bs 와 같이 쓴다 — 안 쓰면 bs.fk 만 켜지고 첫 전기분해기 선물이 사라진다
    if (wb) nbs.b[c.id] = wb;
    let t = (nbs.tut | 0) | (bits | 0);
    if (wb) { try { if (z.steady(wb, c.env, c.now).bal) t |= 1024; } catch (e) { /* 무시 */ } }
    nbs.tut = t;
    if (d && d.kit) nbs.kit = Math.max(0, Math.min(6, (nbs.kit | 0) + (d.kit | 0)));   // 키트 상한 6
    c.x.bs = nbs;
    if (d) {
      if (d.aly) c.x.res.aly += d.aly;
      if (d.dat) c.x.res.dat += d.dat;
      if (d.prp) c.x.res.prp += d.prp;
    }
  }
  function done(id, kind, r) {
    if (r && r.ok) { try { SZF.emit('outpost', { id, kind }); } catch (e) { /* 무시 */ } }
    return r;
  }
  const must = (r) => { if (!r || !r.ok) throw fail((r && r.why) || 'none'); return r; };

  /* ───────── 열기 · 선물 · 키트 ───────── */
  function ensure(id) {
    const z = Z();
    if (!z) return { ok: false, why: 'none' };
    try { SZF.save.sync(); } catch (e) { /* 무시 */ }
    if (!eligible(id)) return { ok: false, why: 'none' };
    // 바뀔 게 없으면(이미 열었고 비트 1 이 켜졌고 새 키트가 없으면) 쓰지 않는다 — 열 때마다 저장 이벤트가 나지 않게
    const s0 = S();
    if (isObj(s0.bs) && (s0.bs.v | 0) <= z.V && s0.bs.b && s0.bs.b[id] && ((s0.bs.tut | 0) & 1) && z.kits(s0.bs, s0.mis, keyIds()).add === 0) {
      return { ok: true, first: false, gift: { aly: 0, kit: 0 }, kits: 0 };
    }
    const r = tx(id, false, (c) => {
      let bs = c.bs; let base = c.base;
      const first = !c.opened;
      let gift = { aly: 0, kit: 0 };
      if (first) {
        const g = z.gift(bs);
        bs = g.bs; gift = { aly: g.aly, kit: g.kit };
      }
      const k = z.kits(bs, c.x.mis, keyIds());
      bs = k.bs;
      put(c, base, bs, { aly: gift.aly, dat: 0 }, 1);
      return { ok: true, first, gift, kits: k.add };
    });
    return done(id, 'ensure', r);
  }

  /* ───────── 짓기 · 이어 붙이기 · 옮기기 · 철거 ───────── */
  let lastPlace = null;                    // 되돌리기용(메모리) — {id, x, y, at, code, cost, nb, fkBit}
  const paid = new Map();                  // 이번 접속에서 놓은 모듈이 실제로 낸 값 — 공사 취소 때 전액 돌려주려고
  const pkey = (id, x, y) => id + '|' + x + ',' + y;
  function place(id, code, x, y) {
    const r = tx(id, true, (c) => {
      const p = must(Z().place(cxOf(c), code, x, y));
      const bit = code === 'tube' ? 4 : (2 | (code === 'hab' ? 8 : 0) | (code === 'drill' ? 64 : 0) | (code === 'elec' ? 128 : 0));
      const nbInc = code !== 'tube';
      const fkBit = code === 'gh' ? 1 : (code === 'elec' ? 2 : 0);
      const fkNew = fkBit && !((c.bs.fk | 0) & fkBit) ? fkBit : 0;
      put(c, p.base, p.bs, p.d, bit);
      lastPlace = { id, x, y, at: c.now, code, cost: p.cost, nb: nbInc, fkBit: fkNew };
      if (code !== 'tube') { paid.set(pkey(id, x, y), { aly: p.cost.aly | 0, dat: p.cost.dat | 0, kit: p.cost.kit | 0 }); if (paid.size > 60) paid.delete(paid.keys().next().value); }
      return { ok: true, doneMs: p.doneMs, cost: p.cost, linked: p.linked };
    });
    return done(id, 'place', r);
  }
  function tube(id, cells) {
    const r = tx(id, true, (c) => {
      const p = must(Z().tubePath(cxOf(c), cells));
      put(c, p.base, p.bs, p.d, p.n > 0 ? 4 : 0);
      return { ok: true, n: p.n, cost: { aly: -(p.d.aly | 0) } };
    });
    return done(id, 'tube', r);
  }
  function move(id, fx, fy, tx2, ty) {
    const r = tx(id, true, (c) => {
      const p = must(Z().move(cxOf(c), fx, fy, tx2, ty));
      put(c, p.base, p.bs, p.d, 0);
      const k = paid.get(pkey(id, fx, fy));
      if (k) { paid.delete(pkey(id, fx, fy)); paid.set(pkey(id, tx2, ty), k); }
      return { ok: true };
    });
    return done(id, 'move', r);
  }
  function remove(id, x, y) {
    const r = tx(id, true, (c) => {
      const key = pkey(id, x, y);
      const full = paid.get(key) || null;
      const p = must(Z().remove(cxOf(c), x, y, full ? { full } : undefined));
      put(c, p.base, p.bs, p.d, 0);
      paid.delete(key);
      return { ok: true, refund: p.refund };
    });
    return done(id, 'remove', r);
  }
  function assist(id, x, y) {
    const r = tx(id, true, (c) => {
      const p = must(Z().assist(cxOf(c), x, y));
      put(c, p.base, c.bs, null, 0);
      return { ok: true, left: p.left };
    });
    return done(id, 'assist', r);
  }
  function hurry(id, x, y) {
    const r = tx(id, true, (c) => {
      const p = must(Z().hurry(cxOf(c), x, y));
      put(c, p.base, p.bs, p.d, 0);
      return { ok: true, dat: -(p.d.dat | 0) };
    });
    return done(id, 'hurry', r);
  }
  // 마지막 놓기가 4초 안이고 아직 공사 중일 때만. 기록은 메모리라 새로고침하면 사라진다
  function undo(id) {
    const z = Z();
    if (!z) return { ok: false, why: 'none' };
    const L = lastPlace;
    if (!L || L.id !== id || SZF.now() - L.at > UNDO_MS) return { ok: false, why: 'time' };
    const r = tx(id, true, (c) => {
      const i = c.base.m.findIndex((m) => m[1] === L.x && m[2] === L.y && m[0] === z.CODE[L.code]);
      if (i < 0) throw fail('none');
      const m = z.mod(c.base.m[i], c.now);
      if (m.built || m.taps === -1) throw fail('done');
      const p = must(z.remove(cxOf(c), L.x, L.y, { full: { aly: L.cost.aly | 0, dat: L.cost.dat | 0, kit: L.cost.kit | 0 } }));
      const bs = Object.assign({}, p.bs);
      if (L.nb) bs.nb = Math.max(0, (bs.nb | 0) - 1);
      if (L.fkBit) bs.fk = (bs.fk | 0) & ~L.fkBit;
      put(c, p.base, bs, p.d, 0);
      return { ok: true };
    });
    if (r.ok) { lastPlace = null; paid.delete(pkey(id, L.x, L.y)); }
    return done(id, 'undo', r);
  }

  /* ───────── 온실 ───────── */
  function plant(id, x, y, trayNo, crop) {
    const r = tx(id, true, (c) => {
      const p = must(Z().farm.plant(cxOf(c), x, y, trayNo, crop));
      put(c, p.base, p.bs, null, 16);
      return { ok: true };
    });
    return done(id, 'plant', r);
  }
  function harvest(id, picks) {
    const r = tx(id, true, (c) => {
      const p = must(Z().farm.harvest(cxOf(c), picks));
      put(c, p.base, p.bs, { aly: 0, dat: p.dat | 0 }, 256);
      return { ok: true, food: p.food, dat: p.dat, got: p.got, blocked: p.blocked };
    });
    return done(id, 'harvest', r);
  }
  function setAuto(on) {
    const r = tx(null, false, (c) => {
      const bs = Object.assign({}, c.bs); bs.ar = on ? 1 : 0;
      c.x.bs = bs;
      return { ok: true };
    });
    return done(null, 'auto', r);
  }

  /* ───────── 지층 · 햇빛 ───────── */
  const survey = {
    start(id) {
      const r = tx(id, true, (c) => {
        const p = must(Z().survey.begin(cxOf(c)));
        put(c, p.base, p.bs, p.d, 0);
        return { ok: true, seed: p.seed, limits: p.limits, cost: p.cost, pre: p.pre, first: p.first };
      });
      return done(id, 'survey', r);
    },
    done(id, res) {
      const hits = Math.max(0, Math.min(99, Math.floor(Number(res && res.hits) || 0)));
      const auto = !!(res && res.auto);
      const r = tx(id, true, (c) => {
        const p = must(Z().survey.finish(cxOf(c), { hits, auto }));
        put(c, p.base, p.bs, null, 32);
        return { ok: true, g: p.g, improved: p.improved, vg: p.base.vg };
      });
      return done(id, 'survey', r);
    }
  };
  const solar = {
    start(id) {
      const r = tx(id, true, (c) => {
        const phiMin = (SZF.outpostData && SZF.outpostData.ECON && SZF.outpostData.ECON.solarPhiMin) || 0.1;
        if (!((+c.env.phi || 0) >= phiMin)) throw fail('none');
        const first = !((c.bs.tut | 0) & 512);
        const su = c.base.su | 0;
        const base = Object.assign({}, c.base); base.su = su + 1;
        put(c, base, c.bs, null, 0);
        return { ok: true, seed: Z().solar.seedOf(id, su), first };
      });
      return done(id, 'solar', r);
    },
    done(id, res) {
      const auto = !!(res && res.auto);
      const score = Math.max(0, Math.min(1, Number(res && res.score) || 0));
      const r = tx(id, true, (c) => {
        const z = Z();
        const tune = auto ? z.solar.auto(c.env.kind) : z.solar.tune(score, c.env.kind);
        const p = must(z.solar.apply(cxOf(c), tune));
        put(c, p.base, c.bs, null, 512);
        return { ok: true, tune };
      });
      return done(id, 'solar', r);
    }
  };

  /* ───────── 연구 · 키트 공방 · 본 것 (OUTPOST_LAB.md 3.3) ───────── */
  const RES_PCT = { cell: 1, jet: 1, mold: 1 };   // 화면 값이 퍼센트인 연구
  function researchView(id, now) {
    const z = Z();
    if (!z || !z.research) return null;
    now = (now === undefined || now === null) ? SZF.now() : now;
    const s = S();
    if (!isObj(s.bs) || (s.bs.v | 0) > z.V) return null;
    const v = view(id, now);
    if (!v) return null;
    const R = z.research;
    const ot = v.bs.ot | 0;
    const rows = R.ids().map((rid) => {
      const lv = R.lv(ot, rid), max = R.max(rid);
      const p = R.canBuy({ base: v.base, bs: v.bs, env: v.env, res: s.res, now }, rid);
      const e = R.eff(R.set(ot, rid, Math.min(max, lv + 1)))[rid];
      return { id: rid, lv, max, cost: R.cost(rid, lv), ok: p.ok, why: p.why, v: RES_PCT[rid] ? Math.round(e * 100) : e };
    });
    return { dat: s.res.dat, lab: v.lab, rows };
  }
  // 연구는 계정 것이라 다른 땅의 산출식도 바꾼다 — commit 한 번 안에서 모든 개척지를 먼저 now 까지 굴려 지나간 시간을 옛 배율로 굳힌 뒤 산다
  function researchBuy(id, tech) {
    const z = Z();
    if (!z || !z.research || typeof tech !== 'string') return { ok: false, why: 'none' };
    const r = tx(id, true, (c) => {
      const bs1 = z.advanceAll(c.x.bs, SZF.econ.outpostEnv(c.now), c.now);
      const base = bs1.b && bs1.b[id];
      if (!base) throw fail('none');
      const p = z.research.buy({ base, bs: bs1, env: c.env, res: c.x.res, now: c.now }, tech);
      if (!p.ok) throw fail(p.why);
      c.x.bs = p.bs;
      c.x.res.dat += p.d.dat;
      return { ok: true, lv: p.lv, cost: -p.d.dat };
    });
    return done(id, 'research', r);
  }
  const research = { view: researchView, buy: researchBuy };
  // 공방 선반의 온전한 키트를 재고(상한 6)로 꺼낸다. {ok, n} / {ok:false, why:'none'|'empty'|'kit'}
  const fab = {
    take(id) {
      const r = tx(id, true, (c) => {
        const p = must(Z().fab.take({ base: c.base, bs: c.bs, env: c.env, now: c.now }));
        put(c, p.base, p.bs, null, 0);
        return { ok: true, n: p.n };
      });
      return done(id, 'fab', r);
    }
  };
  // 본 것 비트(1 분석실 카드 · 2 공방 카드 · 4 거울 카드 · 8 연구 시트). 이미 켜졌으면 쓰지 않는다. 쓸 수 없는 저장이면 조용히 {ok:false}
  // key 가 'nw2' 이면 비트 1(신호등 카드)·2(차고 카드)만 받고 bs.nw2 에 쓴다. key 가 없으면 위와 똑같다
  function seen(bit, key) {
    bit = Number(bit);
    const k = key === 'nw2' ? 'nw2' : 'nw';
    if (key !== undefined && key !== null && key !== 'nw' && key !== 'nw2') return { ok: false, why: 'none' };
    const hi = k === 'nw2' ? 2 : 8;
    if (!Number.isInteger(bit) || bit < 1 || bit > hi || (bit & (bit - 1)) !== 0) return { ok: false, why: 'none' };
    const z = Z();
    if (!z) return { ok: false, why: 'none' };
    if (((S().bs[k] | 0) & bit) === bit) return { ok: true };
    const r = tx(null, false, (c) => {
      const cur = c.bs[k] | 0;
      if ((cur & bit) === bit) return { ok: true, same: true };
      const bs = Object.assign({}, c.bs); bs[k] = cur | bit;
      c.x.bs = bs;
      return { ok: true };
    });
    return (r && r.ok && !r.same) ? done(null, 'seen', r) : r;
  }

  /* ───────── 튜토리얼 · 안내 ───────── */
  function setBits(bits, kind) {
    const r = tx(null, false, (c) => {
      const cur = c.bs.tut | 0;
      if ((cur & bits) === bits) return { ok: true, same: true };
      const bs = Object.assign({}, c.bs); bs.tut = cur | bits;
      c.x.bs = bs;
      return { ok: true };
    });
    return done(null, kind, r);
  }
  function tut(bit) {
    bit = Math.floor(Number(bit) || 0);
    if (bit < 1 || bit > 4096 || (bit & (bit - 1)) !== 0) return { ok: false, why: 'none' };
    const z = Z();
    if (z && ((S().bs.tut | 0) & bit) === bit) return { ok: true };   // 이미 켜졌으면 쓰지 않는다
    return setBits(bit, 'tut');
  }
  function tutSkip() { return (Z() && ((S().bs.tut | 0) & OPEN_BITS) === OPEN_BITS) ? { ok: true } : setBits(OPEN_BITS, 'tut'); }
  const hint = {
    pulse() { return ((S().bs.tut | 0) & 2048) ? { ok: true } : setBits(2048, 'hint'); },
    dismiss() { return ((S().bs.tut | 0) & 4096) ? { ok: true } : setBits(4096, 'hint'); }
  };

  /* ───────── 점·한 줄 (읽기 전용, 5초 캐시) ───────── */
  let bcache = null;   // {rev, bs, at, badges}
  function badges(now) {
    const z = Z(); const s = S();
    if (!z || !isObj(s.bs) || !isObj(s.bs.b) || !Object.keys(s.bs.b).length) return {};
    const c = bcache;
    if (c && c.rev === s.rev && c.bs === s.bs && now >= c.at && now - c.at < 5000) return c.badges;
    let out = {};
    try { out = z.preview(s.bs, SZF.econ.outpostEnv(now), now).badges || {}; } catch (e) { out = {}; }
    bcache = { rev: s.rev, bs: s.bs, at: now, badges: out };
    return out;
  }
  const ZB = () => ({ ripe: 0, done: 0, dust: false, idle: 0, ready: false });
  function badge(id) { const b = badges(SZF.now())[id]; return b ? Object.assign(ZB(), b) : ZB(); }
  function anyReady() { const b = badges(SZF.now()); return Object.keys(b).some((k) => b[k] && b[k].ready); }
  function live() {
    const b = badges(SZF.now());
    let ripe = 0; let dn = 0;
    Object.keys(b).forEach((k) => { ripe += b[k].ripe | 0; dn += b[k].done | 0; });
    if (ripe > 0) return { ic: 'colony', cls: 'gold', text: SZF.t('op.live.ripe'), kind: 'outpost' };
    if (dn > 0) return { ic: 'colony', cls: '', text: SZF.t('op.live.done'), kind: 'outpost' };
    return null;
  }

  /* ───────── 작전판 (읽기 전용, 5초 캐시) — OUTPOST_PLAY.md 1.5·7.1·7.4절 ─────────
   * 지층·포드·탐사차의 card(id, now) 를 늦게 찾아 모은다. 그 놀이의 ops 가 없거나 card 가 없거나 던지면 그 놀이는 '없음'(카드 null, fresh false). */
  const PLAYS = ['daily', 'pod', 'rover'];
  let bdcache = null;   // {rev, bs, id, at, out}
  function board(now) {
    now = (now === undefined || now === null) ? SZF.now() : now;
    const s = S();
    const id = firstEligible();
    const c = bdcache;
    if (c && c.rev === s.rev && c.bs === s.bs && c.id === id && now >= c.at && now - c.at < 5000) return c.out;
    const fresh = { daily: false, pod: false, rover: false };
    const cards = { daily: null, pod: null, rover: null };
    let count = 0;
    PLAYS.forEach((k) => {
      const o = SZF.outpostOps && SZF.outpostOps[k];
      if (!o || typeof o.card !== 'function') return;
      let card = null;
      try { card = o.card(id, now) || null; } catch (e) { card = null; }
      if (!card) return;
      cards[k] = card;
      fresh[k] = !!card.fresh;
      if (fresh[k]) count++;
    });
    const z = Z();
    const out = { fresh, count, cards, hours: z && z.play ? z.play.hoursLeft(now) : 24 };
    bdcache = { rev: s.rev, bs: s.bs, id, at: now, out };
    return out;
  }

  /* 놀이 3종이 같은 거래 틀을 쓰도록 노출한다(각 38-*-logic.js). done 과 emitDone 은 같은 함수 */
  const emitDone = (id, kind) => { try { SZF.emit('outpost', { id, kind }); } catch (e) { /* 무시 */ } };
  const _play = { tx, put, done: emitDone, emitDone };

  SZF.outpostOps = {
    enabled, eligible, ids, firstEligible, view, ensure,
    place, tube, move, remove, assist, hurry, undo, plant, harvest, setAuto,
    survey, solar, research, fab, seen, tut, tutSkip, hint, badge, anyReady, live, board, _play
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = SZF.outpostOps;
})();
