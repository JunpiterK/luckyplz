/* 32-siege.js - SZFS: 주간 성채전(Keep Siege)의 순수 규칙. 원천 문서 docs/spacez_frontier/SIEGE.md (v2).
 * 순수 + 결정적: 같은 입력 = 같은 결과. DOM · Math.random · Date 지역 시각 · localStorage 를 쓰지 않는다.
 * 시간은 에포크 밀리초를 인자로 받아 산술만 한다(관제 시각 = 한국 시각 고정, 기기 시간대와 무관). 클래식 스크립트(import/export 없음).
 *
 * 단위: 'milli' = 점수 × 1000 (천분율 정수). 화면에는 반올림한 점수만. 서버(SQL)와 한 자리도 다르지 않게 전부 정수 계산.
 * 반올림은 두 곳뿐이다 — ① 곱셈 뒤 나눗셈은 내림(양수만): mulMilli(x, c) = floor(x·(1000+c)/1000)
 *                      ② 수비대 점수는 사사오입(0.5 올림): floor((600·G·f + 500000) / 10^6), 보강 한도도 같은 식.
 *
 * 공개 API (SZFS):
 *   K, make(override)                          상수(동결) · 상수를 덮어 쓴 새 인스턴스(균형 시험용)
 *   kdayOf weekOf dowOf seasonOf weekStartMs judgeMs phaseAt        달력
 *   emptyWeek addPoints weekTotal coreTotal splitOf convoyPips       한 사람의 점수 기록
 *   scoreMilli catchupMilli gOf garrisonMilli fortCap                 점수·수비대
 *   droneMilli droneParts                                              무인 함대 기본값(SQL 대조용)
 *   autoTarget pickTarget                                              목표
 *   judgeKeep judgeWeek stepWorld advance emptyWorld ownersOf effectiveOwners   판정·기기 안 세계 (effectiveOwners = 그 주 판정이 실제로 보는 주인, 화면은 이걸로)
 *   weekSummary musterPods keepShare syncedClock seasonPods            보상
 *   flightSpec flightPoints                                            성채 비행
 *   emptyState sanitize prune effWeek lockMode                         저장 접합
 *
 * 저장 접합(sg): {v:1, hw, seen, vote:{w,sec}, pt:{'<주>': 주기록}, convoy:{w,bits}, fort:{w,sec,n},
 *               held:{'<섹터>':{b,since,k,pre}}, wk, kw:{'<연합>':n}, claim:[주…], share, drill}
 *   주기록(weekRec) = {m:'lo'|'sv'|'', d:{'<kday>':[fleetPts,fleetN,flightPts,flightN,stockPts]}, sec:{'a3':pts,'d2':pts}, cv:0..5}
 *   기기 안 세계(world) = {wk, held, kw} — sg.wk / sg.held / sg.kw 를 그대로 묶은 것.
 *   내 기록(my) = {bloc, target, a:{섹터:pts}, d:{섹터:pts}, fort:{섹터:n}} — splitOf(weekRec) 가 a·d 를 준다.
 * 연합 id 는 ASCII 소문자(commons league assembly choir)이고 무인 함대 씨앗 문자열에 그대로 들어간다.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;

  const fl = Math.floor;
  const mod = function (a, n) { return ((a % n) + n) % n; };
  const isNum = function (v) { return typeof v === 'number' && isFinite(v); };
  const isInt = function (v) { return isNum(v) && v === fl(v); };
  function ci(v, lo, hi, d) { if (!isNum(v)) return d; v = fl(v); return v < lo ? lo : v > hi ? hi : v; }
  const hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  function fnv1a32(str) {
    str = String(str);
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i) & 255; h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(function (k) { deepFreeze(o[k]); }); }
    return o;
  }
  function merge(base, ov) {
    if (!ov || typeof ov !== 'object') return JSON.parse(JSON.stringify(base));
    const out = Array.isArray(base) ? base.slice() : {};
    Object.keys(base).forEach(function (k) {
      const b = base[k];
      if (hasOwn(ov, k) && b && typeof b === 'object' && !Array.isArray(b) && ov[k] && typeof ov[k] === 'object') out[k] = merge(b, ov[k]);
      else if (hasOwn(ov, k)) out[k] = ov[k];
      else out[k] = (b && typeof b === 'object') ? JSON.parse(JSON.stringify(b)) : b;
    });
    return out;
  }

  const HOUR = 3600000, DAY = 86400000, WEEK = 7 * DAY;
  const K0 = {
    V: 1,
    // 달력 — 관제 시각(한국, UTC+9 고정). 주 0 은 2026-01-05(월) 00:00 관제 시각.
    EPOCH_MS: Date.UTC(2026, 0, 5), OFFSET_MS: 9 * HOUR, DAY_MS: DAY, WEEK_MS: WEEK, DAY0: 20458, SEASON_WEEKS: 4,
    SIEGE_FROM_MS: 5 * DAY,                 // 토 00:00 (주 시작 기준)
    HIDE_FROM_MS: 6 * DAY + 12 * HOUR,      // 일 12:00 — 남의 숫자를 가린다
    JUDGE_MS: 6 * DAY + 22 * HOUR,          // 일 22:00 — 판정
    FLIGHT_LOCK_MS: 150000,                 // 판정 2분 30초 전부터 출격 잠금
    SECS: [2, 3, 4, 5],
    BLOCS: ['commons', 'league', 'assembly', 'choir'],
    // 여덟 기둥: 1/√k (천분율) + 그 뒤 꼬리
    W: [1000, 707, 577, 500, 447, 408, 378, 354], TAIL: 100,
    TAIL_PTS: 240,                          // 꼬리로 세는 점수의 상한(여덟 기둥 뒤 사람들 점수 합) — 꼬리도 끝없이 늘 수는 없다(계정 천 개 = 5천 점이던 구멍)
    CAP: { day: 24, weekend: 48, newDay: 12, newWeekend: 24, convoy: 5 },
    PTS: {
      fleet: { win: 5, loss: 2 }, live: { win: 6, loss: 3 }, fleetPlays: 2,
      flightFirst: 3, flightRepeat: 1, flightRepeats: 3,
      stockUnits: 40, stockDay: 4, stockWeekend: 6
    },
    G: { min: 12, max: 30, perW: 2, unknown: 12 },
    // 수비대(천분율 of G): 중립 1.6·G · 가진 성채 round(1.1·G·max(0.4, 1−0.15·(가진 수−1))) + 보강(≤ round(0.4·G))
    // (SIEGE 문서의 시작값은 중립 1.0 · 0.6 이었고 siege-sim 합격선에 맞추려 바꿨다 — docs/spacez_frontier/siege_balance.md)
    GAR: { neutral: 1600, base: 1100, step: 150, floor: 400, fort: 400 },
    CATCH: { step: 120, max: 360 },
    // 무인 함대 기본값 = G × U(lo, hi) (천분율 of G). 공격 시작값은 400~1100 이었다
    DRONE: { a: { lo: 0, hi: 1800 }, d: { lo: 100, hi: 500 } },
    REWARD: {
      muster: { min: 6, core: 3, bonusMin: 8, base: 1, bonus: 2, support: 1 },
      share: { pods: 1 },
      clockValidMs: 7 * DAY,
      season: { minWeeks: 2, qualPts: 3, pods: 2, topPods: 1 }
    },
    // 성채 비행 단계표(SIEGE 3.2): z0 · 시간(초) · 돌파 악수 n · 순찰 스침 n. MODS 는 단계 섹터의 완화값(20-data.js MODS 와 같다)
    FLIGHT: {
      tiers: { 1: { z0: 2, s: 60, lk: 2, gz: 6 }, 2: { z0: 4, s: 70, lk: 2, gz: 6 }, 3: { z0: 5, s: 72, lk: 3, gz: 8 }, 4: { z0: 10, s: 80, lk: 3, gz: 8 }, 5: { z0: 11, s: 92, lk: 3, gz: 10 } },
      mods: { 1: { floorMs: 1250, speedCap: 140 }, 2: { floorMs: 950, speedCap: 190 }, 3: { floorMs: 820, speedCap: 220 }, 4: { floorMs: 740, speedCap: 250 }, 5: { floorMs: 680, speedCap: 270 } },
      hearts: 3, seedBase: 200000, seedMod: 900000, defaultPreset: 1, longFuel: { 1: 0.19, 2: 0.24, 3: 0.25, 4: 0.32, 5: 0.37 }, presetHearts: 3, crowdFloor: 0.68
    },
    SAVE: { weeks: 3, claims: 8 },
    CLOCK: { maxStep: 1 }                   // 확인된 행동 한 번에 시계 최고값(hw)이 앞서 갈 수 있는 최대 주 수
  };

  function build(K) {
    deepFreeze(K);
    const SECS = K.SECS, BLOCS = K.BLOCS;

    /* ───────── 달력 ───────── */
    const num0 = function (ms) { ms = +ms; return isFinite(ms) ? ms : 0; };
    // 관제 시각의 '벽시계'를 UTC 처럼 읽은 값 − 에포크 = 주 0 시작 이후 경과(ms)
    const ctl = function (ms) { return num0(ms) + K.OFFSET_MS - K.EPOCH_MS; };
    function kdayOf(ms) { return fl((num0(ms) + K.OFFSET_MS) / K.DAY_MS); }
    function weekOf(ms) { return fl(ctl(ms) / K.WEEK_MS); }
    function dowOf(ms) { return mod(kdayOf(ms) - K.DAY0, 7); }
    const seasonOf = function (week) { return fl(week / K.SEASON_WEEKS); };
    const weekStartMs = function (week) { return K.EPOCH_MS + week * K.WEEK_MS - K.OFFSET_MS; };
    const judgeMs = function (week) { return weekStartMs(week) + K.JUDGE_MS; };
    function phaseAt(ms) {
      const t = ctl(ms), week = fl(t / K.WEEK_MS), inW = t - week * K.WEEK_MS, ws = weekStartMs(week);
      const kday = kdayOf(ms), dow = fl(inW / K.DAY_MS);
      let phase, nextAt;
      if (inW < K.SIEGE_FROM_MS) { phase = 'peace'; nextAt = ws + K.SIEGE_FROM_MS; }
      else if (inW < K.JUDGE_MS) { phase = 'siege'; nextAt = ws + K.JUDGE_MS; }
      else { phase = 'judged'; nextAt = ws + K.WEEK_MS; }
      return {
        phase: phase, week: week, dow: dow, kday: kday, nextAt: nextAt,
        flightOk: phase === 'siege' && inW < K.JUDGE_MS - K.FLIGHT_LOCK_MS,
        hideNumbers: phase === 'siege' && inW >= K.HIDE_FROM_MS
      };
    }

    /* ───────── 한 사람의 점수 기록 ───────── */
    const emptyWeek = function () { return { m: '', d: {}, sec: {}, cv: 0 }; };
    const dayTotal = function (a) { return (a[0] | 0) + (a[2] | 0) + (a[4] | 0); };
    function weekDays(rec) { return (rec && rec.d && typeof rec.d === 'object') ? rec.d : {}; }
    function weekPlay(rec) { let t = 0; const d = weekDays(rec); for (const k in d) if (hasOwn(d, k) && Array.isArray(d[k])) t += dayTotal(d[k]); return t; }
    function weekStock(rec) { let t = 0; const d = weekDays(rec); for (const k in d) if (hasOwn(d, k) && Array.isArray(d[k])) t += d[k][4] | 0; return t; }
    function coreTotal(rec) { let t = 0; const d = weekDays(rec); for (const k in d) if (hasOwn(d, k) && Array.isArray(d[k])) t += (d[k][0] | 0) + (d[k][2] | 0); return t; }
    const weekTotal = function (rec) { return weekPlay(rec) + ((rec && isNum(rec.cv)) ? rec.cv | 0 : 0); };
    function splitOf(rec) {
      const out = { a: {}, d: {} }, s = (rec && rec.sec && typeof rec.sec === 'object') ? rec.sec : {};
      for (const k in s) {
        if (!hasOwn(s, k)) continue;
        const m = /^([ad])([2-5])$/.exec(k);
        if (m && isNum(s[k])) out[m[1]][m[2]] = s[k] | 0;
      }
      return out;
    }
    const convoyPips = function (bits) { bits = ci(bits, 0, 31, 0); let n = 0; for (let i = 0; i < 5; i++) n += (bits >> i) & 1; return n; };

    function flightPoints(result, first) {
      if (!result || typeof result !== 'object') return 0;
      if (!(result.won === true || result.won === 1)) return 0;
      let stars;
      if (isNum(result.stars)) stars = ci(result.stars, 0, 3, 0);
      else stars = 1 + ((isNum(result.hearts) && result.hearts >= 2) ? 1 : 0) + ((result.stats && result.stats.hits === 0) ? 1 : 0);
      return first ? K.PTS.flightFirst + stars : K.PTS.flightRepeat;
    }

    function addPoints(rec, kday, src, opts) {
      const bad = { added: 0, today: 0, week: 0, reason: 'bad' };
      try {
        if (!rec || typeof rec !== 'object' || !src || typeof src !== 'object') return bad;
        if (!isInt(kday) || kday < K.DAY0 || kday > 1e7) return bad;
        const kind = src.kind, side = src.side;
        if (['fleet', 'fleet_live', 'flight', 'stock', 'convoy'].indexOf(kind) < 0) return bad;
        if (side !== 'a' && side !== 'd') return bad;
        if (SECS.indexOf(src.sec) < 0) return bad;
        const nw = !!(opts && opts.newAcct);
        const dayCap = nw ? K.CAP.newDay : K.CAP.day, wkCap = nw ? K.CAP.newWeekend : K.CAP.weekend;
        const days = (rec.d && typeof rec.d === 'object') ? rec.d : null;
        const old = (days && Array.isArray(days[kday]) && days[kday].length === 5) ? days[kday] : [0, 0, 0, 0, 0];
        const a = old.map(function (x) { return isNum(x) ? fl(x) : 0; });
        const stat = function (added, reason) { return { added: added, today: dayTotal(a), week: weekTotal(rec), reason: reason }; };
        if (mod(kday - K.DAY0, 7) < 5) return stat(0, 'not_window');
        // 선택 인자: opts.week(이 기록이 속한 주) · opts.ms(지금 시각) — 주어지면 SQL 과 같은 창 규칙을 여기서도 쓴다(주 불일치 · 판정 뒤 일 22시 이후 거절)
        if (opts && opts.week !== undefined && (!isNum(opts.week) || fl((kday - K.DAY0) / 7) !== fl(opts.week))) return stat(0, 'not_window');
        if (opts && opts.ms !== undefined) {
          if (!isNum(opts.ms)) return bad;
          if (kdayOf(opts.ms) !== kday) return stat(0, 'not_window');
          if (phaseAt(opts.ms).phase !== 'siege') return stat(0, 'closed');
        }
        const secKey = side + src.sec;
        const won = src.won;
        const wonOk = (won === true || won === false || won === 1 || won === 0);
        let raw = 0, reason = '', slot = 0;
        if (kind === 'convoy') {
          if (!isInt(src.pips) || src.pips < 0 || src.pips > K.CAP.convoy) return bad;
          if ((rec.cv | 0) > 0) return stat(0, 'dup');
          if (src.pips === 0) return stat(0, '');
          rec.cv = src.pips;
          if (!rec.sec || typeof rec.sec !== 'object') rec.sec = {};
          rec.sec[secKey] = (rec.sec[secKey] | 0) + src.pips;
          return { added: src.pips, today: dayTotal(a), week: weekTotal(rec), reason: '' };
        }
        if (kind === 'fleet' || kind === 'fleet_live') {
          if (!wonOk) return bad;
          if (a[1] >= K.PTS.fleetPlays) return stat(0, 'limit');
          const t = kind === 'fleet' ? K.PTS.fleet : K.PTS.live;
          raw = won ? t.win : t.loss; a[1]++; slot = 0;
        } else if (kind === 'flight') {
          if (!wonOk) return bad;
          if (!won) return stat(0, 'fail');
          if (!isInt(src.stars) || src.stars < 0 || src.stars > 3) return bad;
          if (a[3] >= 1 + K.PTS.flightRepeats) return stat(0, 'limit');
          raw = flightPoints({ won: true, stars: src.stars }, a[3] === 0); a[3]++; slot = 2;
        } else { // stock
          if (!isNum(src.units) || src.units < 0) return bad;
          const n = fl(src.units / K.PTS.stockUnits);
          raw = Math.min(n, K.PTS.stockDay - a[4], K.PTS.stockWeekend - weekStock(rec));
          if (raw <= 0) return stat(0, 'limit');
          slot = 4;
        }
        const room = Math.min(dayCap - dayTotal(a), wkCap - weekPlay(rec));
        const added = Math.max(0, Math.min(raw, room));
        a[slot] += added;
        // 기록: 스탬프 갱신은 여기서 한 번에(검사 중에는 rec 를 건드리지 않았다)
        if (!rec.d || typeof rec.d !== 'object') rec.d = {};
        if (!rec.sec || typeof rec.sec !== 'object') rec.sec = {};
        rec.d[kday] = a;
        if (added > 0) rec.sec[secKey] = (rec.sec[secKey] | 0) + added;
        return { added: added, today: dayTotal(a), week: weekTotal(rec), reason: added < raw ? 'cap' : '' };
      } catch (e) {
        return bad;
      }
    }

    /* ───────── 점수 · 수비대 ───────── */
    function scoreMilli(points) {
      if (!Array.isArray(points)) return 0;
      const p = [];
      for (let i = 0; i < points.length; i++) { const v = points[i]; if (isNum(v) && v >= 1) p.push(fl(v)); }
      p.sort(function (x, y) { return y - x; });
      let s = 0, tail = 0;
      for (let k = 0; k < p.length; k++) { if (k < K.W.length) s += p[k] * K.W[k]; else tail += p[k]; }
      return s + K.TAIL * Math.min(tail, K.TAIL_PTS);
    }
    function catchupMilli(leaderHeld, ourHeld) {
      const d = ci(leaderHeld, 0, 4, 0) - ci(ourHeld, 0, 4, 0);
      return d <= 0 ? 0 : Math.min(K.CATCH.max, K.CATCH.step * d);
    }
    const mulMilli = function (x, c) { const n = x * (1000 + c); return (n - n % 1000) / 1000; };
    function gOf(participants) {
      if (!isNum(participants) || participants < 0) return K.G.unknown;
      return Math.max(K.G.min, Math.min(K.G.max, K.G.perW * fl(participants)));
    }
    const rdiv = function (n, d) { return fl((n + (d >> 1)) / d); };   // 사사오입(양수)
    const fortCap = function (G) { return rdiv(K.GAR.fort * G, 1000); };
    function garrisonMilli(x) {
      const G = ci(x && x.G, 1, 10000, K.G.unknown);
      if (!x || !x.owner) return G * K.GAR.neutral;
      const held = ci(x.heldByOwner, 1, 4, 1);
      const f = Math.max(K.GAR.floor, 1000 - K.GAR.step * (held - 1));
      const pts = rdiv(K.GAR.base * G * f, 1000000);
      const fort = ci(x.fort, 0, fortCap(G), 0);
      return (pts + fort) * 1000;
    }

    /* ───────── 무인 함대 기본값 (SQL 에서 비트 단위로 같아야 한다) ───────── */
    function droneParts(week, sec, bloc, side) {
      const h = fnv1a32('siege|' + week + '|' + sec + '|' + bloc + '|' + side);
      const x0 = (h % 2147483646) + 1;
      const prod = x0 * 48271;
      if (!(prod < 9007199254740992)) throw new Error('siege: drone product exceeds 2^53');
      const x1 = prod % 2147483647;
      return { h: h, x0: x0, x1: x1, u: x1 % 1001 };
    }
    function droneMilli(G, week, sec, bloc, side) {
      const r = side === 'd' ? K.DRONE.d : K.DRONE.a;
      const u = droneParts(week, sec, bloc, side).u;
      const span = (r.hi - r.lo) * u;
      return G * (r.lo + (span - span % 1000) / 1000);
    }

    /* ───────── 목표 ───────── */
    function normOwners(owners) {
      const o = {};
      SECS.forEach(function (s, i) {
        let v = null;
        if (Array.isArray(owners)) v = owners[i]; else if (owners && typeof owners === 'object') v = owners[s];
        o[s] = (typeof v === 'string' && v) ? v : null;
      });
      return o;
    }
    // 시즌 첫 주(주 % 4 == 0)에는 지난 시즌 보유가 판정에서 쓰이지 않는다 — 화면이 보여 주는 목표·수비대도 같은 눈으로 본다
    const isReset = function (week) { return mod(week, K.SEASON_WEEKS) === 0; };
    function autoTarget(week, blocIndex, owners) {
      const bloc = BLOCS[blocIndex], o = normOwners(isReset(week) ? null : owners);
      if (bloc === undefined) return null;
      const list = SECS.filter(function (s) { return o[s] !== bloc; });
      if (!list.length) return null;
      return list[mod(blocIndex + week, list.length)];
    }
    // votes: {섹터: 표} · ctx: {week, blocIndex, owners, garrison?:{섹터:milli}}
    function pickTarget(votes, ctx) {
      const week = ctx.week, bi = ctx.blocIndex, bloc = BLOCS[bi];
      const o = normOwners(isReset(week) ? null : (ctx.world ? effectiveOwners(ctx.world, week) : ctx.owners));
      const auto = autoTarget(week, bi, o);
      if (auto === null || isReset(week)) return auto;
      const gar = ctx.garrison || {};
      const cand = SECS.filter(function (s) { return o[s] !== bloc && votes && isNum(votes[s]) && votes[s] > 0; });
      if (!cand.length) return auto;
      const key = function (s) { return [-(votes[s] | 0), o[s] ? 1 : 0, isNum(gar[s]) ? gar[s] : 0, fnv1a32('siege|vote|' + week + '|' + bloc + '|' + s)]; };
      cand.sort(function (x, y) { const a = key(x), b = key(y); for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; });
      return cand[0];
    }

    /* ───────── 판정 ───────── */
    // input: {week, sec, G, owner|null, held:{연합:성채 수}, fort, attackers:[연합], a:{연합:[사람별 점수]}, d:{연합:[…]}}
    function judgeKeep(inp) {
      const G = ci(inp.G, 1, 10000, K.G.unknown), week = inp.week, sec = inp.sec;
      const held = inp.held || {}, owner = inp.owner || null;
      let leader = 0; BLOCS.forEach(function (b) { leader = Math.max(leader, held[b] | 0); });
      const side = function (b, s, pts) {
        const base = droneMilli(G, week, sec, b, s) + scoreMilli(pts && pts[b]);
        return mulMilli(base, catchupMilli(leader, held[b] | 0));
      };
      const atk = {};
      const atkList = (inp.attackers || []).filter(function (b) { return BLOCS.indexOf(b) >= 0 && b !== owner; });
      atkList.forEach(function (b) { atk[b] = side(b, 'a', inp.a); });
      // 도전자 = 가장 높은 공격 점수. 같으면 ① 성채를 덜 가진 쪽 ② 'siege|tie|주|섹터|연합' 해시가 작은 쪽
      let chal = null;
      atkList.forEach(function (b) {
        if (chal === null) { chal = b; return; }
        if (atk[b] !== atk[chal]) { if (atk[b] > atk[chal]) chal = b; return; }
        const hb = held[b] | 0, hc = held[chal] | 0;
        if (hb !== hc) { if (hb < hc) chal = b; return; }
        if (fnv1a32('siege|tie|' + week + '|' + sec + '|' + b) < fnv1a32('siege|tie|' + week + '|' + sec + '|' + chal)) chal = b;
      });
      const gar = garrisonMilli({ G: G, owner: owner, heldByOwner: owner ? (held[owner] | 0) : 0, fort: inp.fort | 0 });
      const def = owner ? gar + side(owner, 'd', inp.d) : gar;
      const atkMilli = chal === null ? 0 : atk[chal];
      const flipped = chal !== null && atkMilli > def;
      return { owner: flipped ? chal : owner, flipped: flipped, atkBloc: chal, atkMilli: atkMilli, defMilli: def, garrisonMilli: gar, atk: atk };
    }

    const emptyWorld = function () { return { wk: -1, held: {}, kw: {} }; };
    function copyWorld(w) {
      const o = { wk: (w && isNum(w.wk)) ? fl(w.wk) : -1, held: {}, kw: {} };
      SECS.forEach(function (s) { const h = w && w.held && w.held[s]; if (h && typeof h.b === 'string' && h.b) o.held[s] = { b: h.b, since: h.since | 0, k: h.k | 0, pre: typeof h.pre === 'string' ? h.pre : '' }; });
      BLOCS.forEach(function (b) { if (w && w.kw && isNum(w.kw[b])) o.kw[b] = w.kw[b] | 0; });
      return o;
    }
    // 그 주 판정이 실제로 출발하는 세계: 시즌 첫 주이거나 세계가 이전 시즌 것이면 빈 세계(시즌마다 중립으로 시작한다)
    function baseWorld(world, week) {
      const w = copyWorld(world);
      return (isReset(week) || (w.wk >= 0 && seasonOf(w.wk) !== seasonOf(week))) ? emptyWorld() : w;
    }
    // 화면이 보여 줄 '그 주의' 주인 — 마지막으로 판정한 세계를 그대로 넘겨도 된다
    function effectiveOwners(world, week) { return ownersOf(baseWorld(world, week)); }
    function ownersOf(world) { const o = {}; SECS.forEach(function (s) { const h = world && world.held && world.held[s]; o[s] = (h && typeof h.b === 'string' && h.b) ? h.b : null; }); return o; }
    function heldCounts(owners) { const c = {}; BLOCS.forEach(function (b) { c[b] = 0; }); SECS.forEach(function (s) { if (owners[s] && hasOwn(c, owners[s])) c[owners[s]]++; }); return c; }

    // people: {targets?:{연합:섹터}, a:{연합:{섹터:[점수…]}}, d:{…}, fort:{섹터:n}} — 서버가 없는 기기 안 세계와 시뮬이 같은 길을 쓴다
    function judgeWeek(world, week, people, opts) {
      people = people || {}; opts = opts || {};
      week = ci(week, 0, 1e6, 0);
      const G = ci(opts.G, 1, 10000, K.G.unknown);
      const reset = isReset(week);
      const base = baseWorld(world, week);
      const owners = ownersOf(base), cnt = heldCounts(owners);
      const targets = {};
      BLOCS.forEach(function (b, i) {
        const t = people.targets && people.targets[b];
        targets[b] = (!reset && SECS.indexOf(t) >= 0 && owners[t] !== b) ? t : autoTarget(week, i, owners);
      });
      const nw = { wk: week, held: {}, kw: {} };
      BLOCS.forEach(function (b) { nw.kw[b] = reset ? 0 : (base.kw[b] | 0); });
      const results = [];
      SECS.forEach(function (s) {
        const owner = owners[s];
        const atkB = BLOCS.filter(function (b) { return targets[b] === s; });
        const pick = function (side) { const m = {}; BLOCS.forEach(function (b) { const arr = people[side] && people[side][b] && people[side][b][s]; if (Array.isArray(arr)) m[b] = arr; }); return m; };
        const fort = (owner && people.fort && isNum(people.fort[s])) ? Math.max(0, fl(people.fort[s])) : 0;
        const r = judgeKeep({ week: week, sec: s, G: G, owner: owner, held: cnt, fort: fort, attackers: atkB, a: pick('a'), d: pick('d') });
        const prevH = base.held[s];
        if (r.owner) nw.held[s] = r.flipped ? { b: r.owner, since: week, k: 0, pre: owner || '' } : { b: prevH.b, since: prevH.since, k: prevH.k, pre: prevH.pre };
        results.push({ sec: s, week: week, prev: owner || '', owner: r.owner || '', flipped: r.flipped, atkBloc: r.atkBloc || '', atkMilli: r.atkMilli, defMilli: r.defMilli, garrisonMilli: r.garrisonMilli, G: G });
      });
      BLOCS.forEach(function (b) { SECS.forEach(function (s) { if (nw.held[s] && nw.held[s].b === b) nw.kw[b]++; }); });
      return { world: nw, results: results, targets: targets };
    }

    // 기기 안 세계: 내 점수는 내 연합에만 더해진다. my = {bloc, target, a, d, fort}
    function stepWorld(world, week, my, opts) {
      const w0 = copyWorld(world);
      if (!isInt(week) || week < 0 || week > 1e6 || w0.wk >= week) return { world: w0, results: [], keeperMe: [], skipped: true };
      const bloc = (my && typeof my.bloc === 'string' && BLOCS.indexOf(my.bloc) >= 0) ? my.bloc : null;
      const reset = isReset(week);
      const pre = baseWorld(w0, week), owners = ownersOf(pre);
      const people = { targets: {}, a: {}, d: {}, fort: {} };
      let myTarget = 0;
      if (bloc) {
        const bi = BLOCS.indexOf(bloc);
        myTarget = (!reset && SECS.indexOf(my.target) >= 0 && owners[my.target] !== bloc) ? my.target : autoTarget(week, bi, owners);
        people.targets[bloc] = myTarget;
        people.a[bloc] = {}; people.d[bloc] = {};
        const ap = my.a && myTarget ? ci(my.a[myTarget], 0, 1000, 0) : 0;
        if (ap > 0) people.a[bloc][myTarget] = [ap];
        SECS.forEach(function (s) {
          if (owners[s] !== bloc) return;
          const dp = my.d ? ci(my.d[s], 0, 1000, 0) : 0;
          if (dp > 0) people.d[bloc][s] = [dp];
          const fp = my.fort ? ci(my.fort[s], 0, 1000, 0) : 0;
          if (fp > 0) people.fort[s] = fp;
        });
      }
      const j = judgeWeek(w0, week, people, opts);
      const keeperMe = [];
      if (bloc) {
        j.results.forEach(function (r) {
          if (r.owner !== bloc) return;
          const did = r.flipped ? (people.a[bloc][r.sec] || [0])[0] : (people.d[bloc][r.sec] || [0])[0];
          if (did > 0) { keeperMe.push(r.sec); j.world.held[r.sec].k++; }
        });
      }
      return { world: j.world, results: j.results, keeperMe: keeperMe, skipped: false };
    }
    // 빠진 주를 사람 점수 없이(또는 myOf(주) 로) 차례로 채운다. 시즌마다 중립으로 시작하니, 세계 자신의 시즌만 끝까지 돌리고
    // 그 뒤는 toWeek 시즌 첫 주로 건너뛴다(손실 없음 · 단계 수 ≤ 3 + 4). prevSeasonKw = {season, kw} — 막 끝난 시즌의 최종 kw(seasonPods 의 재료), 없으면 null.
    function advance(world, toWeek, myOf, opts) {
      let w = copyWorld(world), prevSeasonKw = null;
      toWeek = ci(toWeek, -1, 1e6, -1);
      const all = [];
      if (toWeek < 0) return { world: w, steps: all, prevSeasonKw: null };
      const run = function (k) {
        if (w.wk >= 0 && mod(w.wk + 1, K.SEASON_WEEKS) === 0 && isReset(k) && k > w.wk) prevSeasonKw = { season: seasonOf(w.wk), kw: JSON.parse(JSON.stringify(w.kw)) };
        const r = stepWorld(w, k, typeof myOf === 'function' ? myOf(k) : null, opts);
        w = r.world; all.push(r);
      };
      const start = toWeek - mod(toWeek, K.SEASON_WEEKS);
      let from = w.wk < 0 ? start : w.wk + 1;
      if (w.wk >= 0 && from < start) {
        const end = (seasonOf(w.wk) + 1) * K.SEASON_WEEKS - 1;
        for (let k = from; k <= end; k++) run(k);
        from = start;
      }
      for (let k = from; k <= toWeek; k++) run(k);
      return { world: w, steps: all, prevSeasonKw: prevSeasonKw };
    }

    /* ───────── 보상 ───────── */
    function weekSummary(rec) { return { total: weekTotal(rec), core: coreTotal(rec), convoy: (rec && isNum(rec.cv)) ? rec.cv | 0 : 0, split: splitOf(rec) }; }
    // results: stepWorld/judgeWeek 의 results(그 주). opts.support = 사람이 가장 적은 연합(서버가 알린다)
    function musterPods(rec, bloc, results, opts) {
      const R = K.REWARD.muster, sm = weekSummary(rec);
      const out = { pods: 0, base: 0, bonus: 0, support: 0 };
      if (sm.total < R.min || sm.core < R.core) return out;
      out.base = R.base;
      (results || []).forEach(function (r) {
        if (!r || r.owner !== bloc) return;
        const side = r.flipped ? sm.split.a[r.sec] : (r.prev === bloc ? sm.split.d[r.sec] : 0);
        if ((side | 0) >= R.bonusMin) out.bonus = R.bonus;
      });
      if (opts && opts.support) out.support = R.support;
      out.pods = out.base + out.bonus + out.support;
      return out;
    }
    function keepShare(held, bloc, kday, lastKday) {
      let n = 0;
      SECS.forEach(function (s) { if (held && held[s] && held[s].b === bloc && bloc) n++; });
      return (n > 0 && isNum(kday) && kday > (isNum(lastKday) ? lastKday : -1)) ? K.REWARD.share.pods : 0;
    }
    function syncedClock(world, bloc, nowMs) {
      if (!world || !isNum(world.wk) || world.wk < 0 || !bloc) return [];
      if (num0(nowMs) - judgeMs(world.wk) > K.REWARD.clockValidMs) return [];
      return SECS.filter(function (s) { return world.held && world.held[s] && world.held[s].b === bloc; });
    }
    // x = {weekPts:[그 시즌 주별 내 점수…], bloc, keepWeeks:{연합:성채×주}}
    function seasonPods(x) {
      const R = K.REWARD.season, w = (x && Array.isArray(x.weekPts)) ? x.weekPts : [];
      const q = w.filter(function (p) { return isNum(p) && p >= R.qualPts; }).length;
      const out = { pods: 0, qualifying: q, top: false };
      if (q < R.minWeeks) return out;
      out.pods = R.pods;
      const kw = (x && x.keepWeeks) || {};
      let mx = 0; BLOCS.forEach(function (b) { mx = Math.max(mx, kw[b] | 0); });
      if (mx > 0 && (kw[x.bloc] | 0) === mx) { out.top = true; out.pods += R.topPods; }
      return out;
    }

    /* ───────── 성채 비행 ───────── */
    // 다른 연합이 쥔(또는 중립) 성채를 돌파할 때의 방어진 번호 0..2. (주, 섹터)로만 정해진다 — 같은 주·같은 성채면 누구에게나 같고, 주마다 바뀐다.
    // 1차(기기 세계)에는 방어진을 고르는 사람이 없다: 내가 안 쥔 성채의 방어진은 이 함수가 정하고, 내가 쥔 성채는 defaultPreset(지키는 쪽의 선택)을 쓴다.
    function presetFor(week, sec) { return fnv1a32('siege|preset|' + ci(week, -1e9, 1e9, 0) + '|' + ci(sec, 2, 5, 2)) % 3; }
    // 성채 비행의 계약 칸: 엔진이 아는 칸만(+ mods.veil 하나 — 아직 엔진이 모른다). run·cv·lang 은 허브(contractFor)가 채운다.
    // 방어진(preset 0 잡음 장막 · 1 먼 접근 · 2 혼잡 항로)은 돌파(side 'a')에만 걸린다. 순찰은 느긋하다.
    function flightSpec(x) {
      x = x || {};
      const sec = ci(x.sec, 2, 5, 2), open = ci(x.open, 1, 8, 1), week = ci(x.week, -1e9, 1e9, 0);
      const side = x.side === 'd' ? 'd' : 'a';
      const tier = Math.min(sec, Math.max(1, open));
      const T = K.FLIGHT.tiers[Math.min(5, tier)], M = K.FLIGHT.mods[Math.min(5, tier)];
      const preset = side === 'a' ? ci(x.preset, 0, 2, K.FLIGHT.defaultPreset) : -1;
      const spec = {
        v: 1, id: 'k' + sec,
        seed: K.FLIGHT.seedBase + fnv1a32('siege|' + week + '|' + sec + '|' + side) % K.FLIGHT.seedMod,
        z0: T.z0, capMs: T.s * 1000,
        goal: side === 'a' ? { t: 'al', of: [{ t: 'tr' }, { t: 'lk', n: T.lk }] } : { t: 'gz', n: T.gz },
        feat: { fuel: 0, beam: 0, items: 0, sat: 1 },
        limits: { hearts: K.FLIGHT.hearts, fuel: 1 },
        mods: { floorMs: M.floorMs, speedCap: M.speedCap },
        tech: { hearts: 0, fuel: 0, iframeMs: 0, startItems: [] },
        mercy: 0
      };
      if (side === 'd') spec.mods.noFail = 1;
      // 방어진 3종의 숫자는 mission-fly.mjs --keeps (정직한 조종사 30 시드)로 맞췄다 — 셋의 승률이 5점 안에 든다(siege_balance 참고)
      if (preset === 0) { spec.limits.hearts = K.FLIGHT.presetHearts; spec.mods.veil = 1; }
      else if (preset === 1) { spec.feat.fuel = 1; spec.limits.fuel = K.FLIGHT.longFuel[Math.min(5, tier)]; }   // 연료 한도는 단계별 — 비행이 길수록 더 먹는다(mission-fly --keeps 로 맞춤)
      else if (preset === 2) { spec.mods.floorMs = Math.round(M.floorMs * K.FLIGHT.crowdFloor); }
      return spec;
    }

    /* ───────── 저장 접합 ───────── */
    function emptyState() {
      return { v: 1, hw: 0, seen: -1, vote: { w: -1, sec: 0 }, pt: {}, convoy: { w: -1, bits: 0 }, fort: { w: -1, sec: 0, n: 0 }, held: {}, wk: -1, kw: {}, claim: [], share: 0, drill: 0, sp: -1 };
    }
    function cleanWeekRec(r) {
      const o = emptyWeek();
      if (!r || typeof r !== 'object') return o;
      o.m = (r.m === 'lo' || r.m === 'sv') ? r.m : '';
      o.cv = ci(r.cv, 0, K.CAP.convoy, 0);
      if (r.d && typeof r.d === 'object') {
        // 주말(토·일) 날짜만, 하루 24 · 주말 합 48 · 비축 주 6 을 넘지 않게(addPoints 가 만든 기록은 그대로 통과한다)
        const ks = Object.keys(r.d).filter(function (k) { return /^\d{4,6}$/.test(k) && Array.isArray(r.d[k]) && mod(+k - K.DAY0, 7) >= 5; })
          .sort(function (x, y) { return x - y; }).slice(-14);
        let wkLeft = K.CAP.weekend, stockLeft = K.PTS.stockWeekend;
        ks.forEach(function (k) {
          const s = r.d[k];
          const a = [ci(s[0], 0, 24, 0), ci(s[1], 0, 2, 0), ci(s[2], 0, 24, 0), ci(s[3], 0, 1 + K.PTS.flightRepeats, 0), Math.min(ci(s[4], 0, K.PTS.stockDay, 0), stockLeft)];
          let over = Math.max(dayTotal(a) - K.CAP.day, dayTotal(a) - wkLeft);
          [4, 2, 0].forEach(function (i) { if (over > 0) { const t = Math.min(over, a[i]); a[i] -= t; over -= t; } });
          wkLeft -= dayTotal(a); stockLeft -= a[4];
          o.d[k] = a;
        });
      }
      if (r.sec && typeof r.sec === 'object') {
        let budget = weekTotal(o);   // 편·섹터별 합은 낸 점수(+호송)를 넘을 수 없다
        Object.keys(r.sec).filter(function (k) { return /^[ad][2-5]$/.test(k); }).sort().forEach(function (k) { const v = ci(r.sec[k], 0, budget, 0); if (v > 0) { o.sec[k] = v; budget -= v; } });
      }
      return o;
    }
    function sanitize(sg) {
      const o = emptyState();
      try {
        if (!sg || typeof sg !== 'object') return o;
        o.hw = ci(sg.hw, 0, 1e6, 0);
        o.seen = ci(sg.seen, -1, 1e6, -1);
        if (sg.vote && typeof sg.vote === 'object') o.vote = { w: ci(sg.vote.w, -1, 1e6, -1), sec: SECS.indexOf(sg.vote.sec) >= 0 ? sg.vote.sec : 0 };
        if (sg.pt && typeof sg.pt === 'object') {
          Object.keys(sg.pt).filter(function (k) { return /^\d{1,7}$/.test(k); }).sort(function (x, y) { return x - y; }).slice(-8)
            .forEach(function (k) { o.pt[k] = cleanWeekRec(sg.pt[k]); });
        }
        if (sg.convoy && typeof sg.convoy === 'object') o.convoy = { w: ci(sg.convoy.w, -1, 1e6, -1), bits: ci(sg.convoy.bits, 0, 31, 0) };
        if (sg.fort && typeof sg.fort === 'object') o.fort = { w: ci(sg.fort.w, -1, 1e6, -1), sec: SECS.indexOf(sg.fort.sec) >= 0 ? sg.fort.sec : 0, n: ci(sg.fort.n, 0, 1000, 0) };
        o.wk = ci(sg.wk, -1, 1e6, -1);
        if (sg.held && typeof sg.held === 'object') {
          SECS.forEach(function (s) {
            const h = hasOwn(sg.held, s) ? sg.held[s] : null;
            if (h && typeof h === 'object' && BLOCS.indexOf(h.b) >= 0) o.held[s] = { b: h.b, since: ci(h.since, 0, 1e6, 0), k: ci(h.k, 0, 1e6, 0), pre: BLOCS.indexOf(h.pre) >= 0 ? h.pre : '' };
          });
        }
        if (sg.kw && typeof sg.kw === 'object') BLOCS.forEach(function (b) { if (hasOwn(sg.kw, b)) o.kw[b] = ci(sg.kw[b], 0, 1e6, 0); });
        if (Array.isArray(sg.claim)) {
          const seen = {};
          sg.claim.forEach(function (w) { if (isInt(w) && w >= 0 && w <= 1e6 && !seen[w]) { seen[w] = 1; o.claim.push(w); } });
          o.claim = o.claim.slice(-K.SAVE.claims);
        }
        o.share = ci(sg.share, 0, 1e7, 0);
        o.drill = ci(sg.drill, 0, 1e7, 0);
        o.sp = ci(sg.sp, -1, 1e6, -1);          // 시즌 보상을 마지막으로 받은 시즌 번호(같은 시즌 보상을 두 번 주지 않는다)
      } catch (e) { return emptyState(); }
      return o;
    }
    function prune(sg, week) {
      const o = sanitize(sg), cut = week - K.SAVE.weeks + 1, pt = {};
      Object.keys(o.pt).forEach(function (k) { if (+k >= cut) pt[k] = o.pt[k]; });
      o.pt = pt;
      o.claim = o.claim.slice(-K.SAVE.claims);
      return o;
    }
    // 기기 시계가 본 주 번호의 최고값(hw)보다 뒤로 가 있으면 성채전과 보상을 막는다.
    // hw 는 읽기만으로는 안 오른다. 점수 기록·보상 수령 같은 '확인된 행동'(confirm=true)에서만, 그것도 한 번에 CLOCK.maxStep 주씩만 오른다 —
    // 잘못된 앞선 시계(한 달·한 해)가 한 번 지나가도 기기가 영영 잠기지 않고, 시계를 고치면 최대 maxStep 주 뒤에 풀린다. 처음(hw=0)은 지금 주로 잡는다.
    // 돌려주는 hw 를 그대로 저장하면 된다.
    function effWeek(nowWeek, highWater, confirm) {
      const now = ci(nowWeek, 0, 1e6, 0), hw = ci(highWater, 0, 1e6, 0);
      if (now < hw) return { week: hw, hw: hw, ok: false, reason: 'clock' };
      const nhw = !confirm ? hw : (hw === 0 ? now : Math.max(hw, Math.min(now, hw + K.CLOCK.maxStep)));
      return { week: now, hw: nhw, ok: true, reason: '' };
    }
    // 그 주의 첫 성채전 행동이 방식을 잠근다: 이미 잠겼으면 잠긴 값을 돌려준다
    function lockMode(rec, want) {
      if (!rec || typeof rec !== 'object') return '';
      if (rec.m !== 'lo' && rec.m !== 'sv') rec.m = (want === 'lo' || want === 'sv') ? want : '';
      return rec.m;
    }

    return {
      V: 1, K: K,
      make: function (ov) { return build(merge(K, ov)); },
      fnv1a32: fnv1a32,
      kdayOf: kdayOf, weekOf: weekOf, dowOf: dowOf, seasonOf: seasonOf, weekStartMs: weekStartMs, judgeMs: judgeMs, phaseAt: phaseAt,
      emptyWeek: emptyWeek, addPoints: addPoints, weekTotal: weekTotal, coreTotal: coreTotal, splitOf: splitOf, convoyPips: convoyPips,
      scoreMilli: scoreMilli, catchupMilli: catchupMilli, mulMilli: mulMilli, gOf: gOf, garrisonMilli: garrisonMilli, fortCap: fortCap,
      droneMilli: droneMilli, droneParts: droneParts,
      autoTarget: autoTarget, pickTarget: pickTarget,
      judgeKeep: judgeKeep, judgeWeek: judgeWeek, stepWorld: stepWorld, advance: advance, emptyWorld: emptyWorld, ownersOf: ownersOf, effectiveOwners: effectiveOwners, heldCounts: heldCounts,
      weekSummary: weekSummary, musterPods: musterPods, keepShare: keepShare, syncedClock: syncedClock, seasonPods: seasonPods,
      flightSpec: flightSpec, flightPoints: flightPoints,
      presetFor: presetFor, emptyState: emptyState, sanitize: sanitize, prune: prune, effWeek: effWeek, lockMode: lockMode
    };
  }

  const SZFS = build(merge(K0, null));
  root.SZFS = SZFS;
  if (typeof module !== 'undefined' && module.exports) module.exports = SZFS;
})();
