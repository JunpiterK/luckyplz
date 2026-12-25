/* Kaboomoon 규칙 — 순수 계산만. DOM · Date · 소리 없음. 브라우저와 Node 양쪽에서 돈다.
   시각은 걸음(k) 하나로만 센다: 1초 = 120걸음, 0 = '발사!' 순간. World 는 모든 기기가 하나씩, Auth(판정)는 한 기기만 돌린다.
   Auth 가 낸 사건(ev)을 World.apply 에 넣으면 어느 기기에서나 같은 달·같은 자리·같은 점수가 된다. */
(function (root) {
'use strict';
const TAU = Math.PI * 2, D2R = Math.PI / 180, HZ = 120, DT = 1 / HZ;
const R0 = 300, CORE = 64, GM = 620 * R0 * R0, OUT = 1050;
const PMIN = 170, PMAX = 445, WALL = 20;
const BODY_H = 44, BODY_R = 46, BALL_R = 11, PIV = 52, BARREL = 59, SLOTS = 180;
const CS = 4, EXT = 460, GW = EXT * 2 / CS;
const RELOAD = 1.1 * HZ, HOP = Math.round(0.42 * HZ), HOP_CD = 0.9 * HZ, SAFE = 1.5 * HZ, DIZZY = 0.45 * HZ;
const KING_FROM = 12 * HZ, KING_GAP = 2;
/* 한 판 = 달 셋. 두 번 달이 깨지고, 그동안(CALM_MIN~cfg.wait초) 모두 떠서 카드를 고른다. 시계도 그만큼 쉰다. 마지막 달은 점수 두 배 */
const BREAK = [0.38, 0.77], CALM_MIN = 2.6 * HZ, FLOAT = 356, TINY = new Array(720).fill(40);
const ITEMS = ['big', 'tri', 'drl', 'mag', 'shd'];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4;
const powOf = p => PMIN + (PMAX - PMIN) * Math.pow(clamp(p, 0, 1), 0.85);
/* 달을 얼마나 돌았나 → 단계. 1 = 두 배, 2 = 세 배, 4 = 한 바퀴. 넷 이하면 옆 사람이 90도에 앉아 있어 기준이 높다:
   90도부터 두 배였을 때는 낮고 세게만 당기면 늘 옆 사람이 두 배로 맞아 아무렇게나 해도 127:47 로 이겼다 */
const CURL = { few: [118 * D2R, 200 * D2R], many: [90 * D2R, 180 * D2R] }, qOf = (acc, n) => { const a = Math.abs(acc), c = n <= 4 ? CURL.few : CURL.many; return a >= TAU ? 4 * Math.floor(a / TAU) : a >= c[1] ? 2 : a >= c[0] ? 1 : 0; };
const multOf = q => Math.min(3, 1 + q);
const bodyScale = n => n <= 4 ? 1 : n <= 6 ? 0.9 : n <= 8 ? 0.8 : 0.7;
const biteOf = n => n <= 3 ? 62 : n <= 6 ? 52 : n <= 9 ? 42 : 36;
/* ───────────── 카드 ─────────────
   판 동안 계속 남는 능력. 같은 카드를 다시 고르면 max 까지 세진다. 숫자 하나로 묶어 보낸다(카드마다 두 비트 자리) */
const CARDS = { twin: 2, bnc: 2, big: 2, rap: 2, hom: 2, spl: 1, clu: 1, ice: 1, shd: 1, hop: 1, sat: 2, pnt: 2, king: 1, rain: 1 }, CK = Object.keys(CARDS);
/* 나눠 주는 것은 써 보면 바로 티가 나는 아홉 장뿐이다. 나머지는 규칙만 남겨 두었다. 석 장은 서로 다른 묶음에서 나오고, 모두에게 같은 패가 나온다. 탄이 늘어나는 첫 묶음은 한 사람이 하나만 */
const HAND = [['twin', 'spl', 'clu'], ['big', 'rap'], ['bnc', 'hom'], ['shd', 'hop']], DEAL = HAND.flat(), MORE = HAND[0];
const pack = md => { let v = 0; for (let i = CK.length - 1; i >= 0; i--) v = v * 4 + (md[CK[i]] || 0); return v; };
const unpack = v => { const md = {}; for (const c of CK) { const q = v % 4; if (q) md[c] = q; v = (v - q) / 4; } return md; };
/* 고를 석 장: 판 씨앗과 몇 번째인지로 정해져서 누구 기기에서나 같다. 처음 온 사람이 있으면 첫 패는 가장 알기 쉬운 셋 */
function offer(cfg, u, n, gold) {
  const R = rng(((cfg.seed || 1) ^ (n * 104729 + 13)) >>> 0), mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, next = cfg.order[(n + 1) % cfg.order.length], more = MORE.some(c => u.md[c]);
  const ok = c => !u.md[c] && !(more && MORE.includes(c)) && !(c === 'bnc' && next === 'jelly') && !(gold && CARDS[c] < 2), G = R() >= 0 && !n && cfg.seats.some(s => s.nw === 2) ? [['twin'], ['bnc'], ['shd']] : mix(HAND).map(mix), o = [];
  for (const g of G) { const c = g.find(ok); if (c && o.length < 3) o.push(c); } for (const c of mix(DEAL)) if (o.length < 3 && ok(c) && !o.includes(c)) o.push(c); return o;      /* 금색(꼴찌)은 두 단계가 있는 카드만 */
}
const reloadOf = md => Math.round(RELOAD * Math.pow(0.7, md.rap || 0));
const hopCd = md => Math.round(HOP_CD * (md.hop ? 0.4 : 1));
/* ───────────── 시험판 ─────────────
   대포 종류(cfg.seats[].cl) · 한꺼번에 쏘기(cfg.vb = 박자 초) · 달 하나로 끝까지(cfg.one).
   셋 다 없는 판(본판과 방)은 아래 값을 한 번도 읽지 않는다 — 셈이 한 글자도 달라지지 않는다(tests/lab.test.mjs 가 지킨다).
   CLS[1] 중포: rl 장전 배수 · hop 폴짝 거리 · body 몸 크기(판정·그림·포구 자리) · dig 터지는 크기 · side 곁에 맞혀도 받는 점수 · kb 밀려나는 세기 · plant 뛴 박자에는 못 쏜다(한꺼번에 쏘기) */
const CLS = [null, { rl: 1.7 / 1.1, hop: 0.6, body: 1.2, dig: 1.35, side: 2, kb: 0.75, plant: 1 }];
/* 한꺼번에 쏘기: late 박자에 떠 있던 대포가 내려앉아 쏠 수 있는 시간 · slip 박자를 살짝 놓친 조준을 받아 주는 시간 · tail 마지막 박자 뒤에 남기는 시간 · lead 로봇이 박자 몇 초 전에 조준을 잠그나(솜씨의 gap 에 곱한다) */
const VB = { late: 1.6 * HZ, slip: 0.6 * HZ, tail: 2.5 * HZ, lead: 0.9, look: 1.2 * HZ };
const volley = (w, md) => { const t = w === 'mag' ? 0 : md.twin || 0; return (w === 'tri' ? [0, 9, -9] : [0]).concat(t > 0 ? [w === 'tri' ? 4.5 : 6] : [], t > 1 ? [w === 'tri' ? -4.5 : -6] : []); };

/* ───────────── 달 열 가지 ─────────────
   g 중력 · d 파이는 크기 · b 튀는 정도 · x 상자가 나오는 빠르기 · f(각도, 자리) 테두리 반지름 */
const lob = (a, n, k) => Math.pow(Math.abs(Math.cos(a * n / 2)), k);
const MOONS = {
  full: { g: 1, d: 1, f: a => 300 + 5 * Math.sin(3 * a + 1) + 4 * Math.sin(7 * a) + 2.5 * Math.sin(13 * a + 2) },
  light: { g: 0.66, d: 1.1, f: a => 296 + 13 * Math.sin(5 * a) + 5 * Math.sin(11 * a + 1) },
  iron: { g: 1.5, d: 0.72, f: a => { const n = 8, q = ((a / TAU * n) % 1 + 1) % 1 - 0.5; return 306 * Math.cos(Math.PI / n) / Math.cos(q * TAU / n) - 2; } },
  jelly: { g: 0.9, d: 0.95, b: 1, f: a => 294 + 20 * Math.sin(4 * a + 0.6) },
  cookie: { g: 1, d: 1.25, f: a => { let r = 306 + 3 * Math.sin(17 * a); for (const [c, w, h] of [[0.9, 0.34, 78], [3.3, 0.2, 40], [4.9, 0.24, 48]]) { const q = Math.abs(wrap(a - c)) / w; if (q < 1) r -= h * Math.sqrt(1 - q * q); } return r; } },
  star: { g: 1, d: 1, f: a => 236 + 104 * lob(a, 5, 2.2) },
  heart: { g: 1, d: 1, f: a => { const x = Math.abs(wrap(a)), t = x / Math.PI; return 214 + 128 * Math.pow(Math.sin(Math.min(1, t * 1.85) * Math.PI / 2), 1.1) * (t < 0.54 ? 1 : 1 - 0.55 * Math.pow((t - 0.54) / 0.46, 0.9)) + (t > 0.9 ? 60 * (t - 0.9) / 0.1 : 0); } },
  square: { g: 1, d: 1, f: a => { const c = Math.pow(Math.pow(Math.abs(Math.cos(a)), 7) + Math.pow(Math.abs(Math.sin(a)), 7), 1 / 7); return 262 / c; } },
  gift: { g: 1, d: 1, x: 2.6, f: a => 286 + 24 * lob(a, 6, 1.3) },
  gear: { g: 1, d: 0.9, f: a => { const q = Math.cos(10 * a); return 288 + 22 * clamp(q * 3.2, -1, 1); } }
}, MK = Object.keys(MOONS), profs = {};
function profOf(id) { if (Array.isArray(id)) return id; return profs[id] || (profs[id] = Array.from({ length: 720 }, (_, i) => Math.round(clamp(MOONS[id].f(i / 720 * TAU), 130, 352) * 100) / 100)); }
function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ───────────── 달 ───────────── */
class Moon {
  constructor(prof) { this.grid = new Uint8Array(GW * GW); this.reset(prof); }
  reset(prof) {
    this.prof = prof; this.bites = []; this.total = 0; this.left = 0; const n = prof.length;
    for (let gy = 0; gy < GW; gy++) for (let gx = 0; gx < GW; gx++) {
      const x = (gx + 0.5) * CS - EXT, y = (gy + 0.5) * CS - EXT, r = Math.hypot(x, y); let v = 0;
      if (r < CORE) v = 2;
      else if (r < 380) { const f = ((Math.atan2(x, -y) / TAU) % 1 + 1) % 1 * n, i = Math.floor(f), a = prof[i % n]; if (r < a + (prof[(i + 1) % n] - a) * (f - i)) { v = 1; this.total++; } }
      this.grid[gy * GW + gx] = v;
    }
    this.left = this.total;
  }
  solid(x, y) { const gx = Math.floor((x + EXT) / CS), gy = Math.floor((y + EXT) / CS); return gx < 0 || gy < 0 || gx >= GW || gy >= GW ? 0 : this.grid[gy * GW + gx]; }
  top(th) { const ux = Math.sin(th), uy = -Math.cos(th); for (let r = 372; r > CORE; r -= 1.5) if (this.solid(ux * r, uy * r)) return r + 0.8; return CORE; }
  dig(x, y, r) {
    this.bites.push([r2(x), r2(y), r2(r)]);
    const g0 = v => clamp(Math.floor((v + EXT) / CS), 0, GW - 1);
    for (let gy = g0(y - r); gy <= g0(y + r); gy++) for (let gx = g0(x - r); gx <= g0(x + r); gx++) {
      const px = (gx + 0.5) * CS - EXT - x, py = (gy + 0.5) * CS - EXT - y, o = gy * GW + gx;
      if (px * px + py * py <= r * r && this.grid[o] === 1) { this.grid[o] = 0; this.left--; }
    }
  }
  eaten() { return 1 - this.left / (this.total || 1); }
  full(x, y) { const p = this.prof, n = p.length, f = ((Math.atan2(x, -y) / TAU) % 1 + 1) % 1 * n, i = Math.floor(f), a = p[i % n]; return Math.hypot(x, y) < a + (p[(i + 1) % n] - a) * (f - i); }      /* 파이기 전의 달이라면 땅속인가(시험판: 달이 새로 돋을 때 묻힐 자리) */
}

/* ───────────── 모두가 들고 있는 세계 ───────────── */
class World {
  /* cfg = { seats:[{team,bot,lv}], order:[달 이름…], dur:초, seed } */
  constructor(cfg) {
    this.cfg = cfg; this.n = cfg.seats.length; this.K = bodyScale(this.n); this.bite = biteOf(this.n); this.bore = this.n <= 3 ? 0.9 : 0.76;      /* 파이는 크기는 맞는 크기보다 작다 — 달이 깨질 때까지 설 땅이 남게 */
    this.k = -3.5 * HZ | 0; this.end = this.dur = Math.round(cfg.dur * HZ); this.vb = cfg.vb ? Math.round(cfg.vb * HZ) : 0; this.vn = 0; this.vlast = this.vb ? Math.floor((this.dur - VB.tail) / this.vb) * this.vb : 0; this.pickK = (cfg.wait || 5) * HZ; this.calm = 0; this.calmK = 0; this.ext = 0; this.mi = 0; this.over = false; this.kingSeat = -1; this.finalOn = false;
    this.own = new Int8Array(SLOTS).fill(-1); this.oi = 0; this.gold = []; this.setMoon(); this.moon = new Moon(profOf(this.moonId())); this.shots = []; this.boxes = []; this.mags = [];
    this.units = cfg.seats.map((s, i) => ({ i, team: s.team == null ? -1 : s.team, bot: !!s.bot, lv: s.lv || 0, st: 'idle', k0: 0, th: 0, x: 0, y: 0, vx: 0, vy: 0,
      score: 0, it: '', sh: false, nem: -1, safe: s.nw ? 8 * HZ : -1, nw: s.nw || 0, f0: 0, rl: 0, hc: 0, hop: null, bounce: 0, fall: 0, wait: 0, gone: false, md: {}, cn: 0, ice: -1, shk: 0, rlt: RELOAD, cl: s.cl | 0, bs: 0,
      s: { fired: 0, hit: 0, took: 0, best: 0, rev: 0, king: 0, far: 0, dj: 0 } }));
    this.units.forEach((u, i) => this.place(u, i / this.n * TAU));
    for (const u of this.units) { const c = CLS[u.cl]; if (c) { u.bs = c.body; u.rlt = this.rlOf(u); } }
    this.on = null;                                                   /* 화면이 듣는 귀: on(이름, …) */
  }
  tell(a, b, c, d) { if (this.on) this.on(a, b, c, d); }
  moonId() { const o = this.cfg.order; return o[this.mi % o.length]; }
  setMoon() { this.mo = MOONS[this.moonId()] || MOONS.full; this.G = GM * this.mo.g; this.vk = Math.pow(this.mo.g, 0.36); }
  place(u, th) { u.th = wrap(th); const r = this.moon.top(u.th); u.x = Math.sin(u.th) * r; u.y = -Math.cos(u.th) * r; u.vx = u.vy = 0; u.fall = 0; }
  up(u) { const r = Math.hypot(u.x, u.y) || 1; return [u.x / r, u.y / r]; }
  /* 시험판 손잡이를 한곳에서: 장전 · 폴짝 거리 · 다음 박자 · 다음 폴짝 */
  rlOf(u) { const v = reloadOf(u.md), c = CLS[u.cl]; return c ? Math.round(v * c.rl) : v; }
  hopArc(u) { const a = 0.4 * (0.55 + 0.45 * this.K), c = CLS[u.cl]; return c ? a * c.hop : a; }
  nextBeat(k) { const b = this.vb, t = Math.max(1, Math.floor(k / b) + 1) * b; return t <= this.vlast ? t : this.end; }      /* 마지막 박자 뒤에는 판 끝 */
  hcOf(u, k) { return this.vb ? this.nextBeat(k) : k + hopCd(u.md); }      /* 한꺼번에 쏘기: 폴짝은 한 박자에 한 번 */
  body(u) { const r = Math.hypot(u.x, u.y) || 1, h = u.bs ? BODY_H * this.K * u.bs : BODY_H * this.K; return [u.x + u.x / r * h, u.y + u.y / r * h]; }
  foe(a, b) { return a !== b && (a.team < 0 || a.team !== b.team); }
  isSafe(u) { return u.st === 'fly' || u.st === 'float' || u.st === 'dizzy' || this.k < u.safe || !!u.hop; }      /* 폴짝 뛰는 동안에는 포탄이 발밑으로 지나간다 — 낮게 스쳐 오는 탄을 피할 길이 이것뿐이다 */
  /* 왕관은 네 점 넘게 앞서야 빼앗는다 — 한 방마다 옮겨 다니면 아무도 못 알아본다 */
  king(k) { if (k < KING_FROM) return -1; let m = null, tie = false; for (const u of this.units) { if (u.gone || !u.score) continue; if (!m || u.score > m.score) { m = u; tie = false; } else if (u.score === m.score) tie = true; } const h = this.units[this.kingSeat]; if (h && !h.gone && h.score && m && m.score - h.score < (this.cfg.one ? 1 : KING_GAP)) return h.i; return !m || tie ? -1 : m.i; }
  /* 이 사람 포탄의 카드. 처음 온 사람은 두 번 맞힐 때까지(길어야 30초) 살짝 쏠린다 */
  gun(u) { return u.nw && u.s.hit < 2 && this.k < 30 * HZ ? Object.assign({}, u.md, { hom: 2 }) : u.md; }
  muzzle(u, ang) {
    const [ux, uy] = this.up(u), tx = -uy, ty = ux, a = ang * D2R, c = Math.cos(a), s = Math.sin(a), K = u.bs ? this.K * u.bs : this.K, dx = c * tx + s * ux, dy = c * ty + s * uy;
    return { x: u.x + ux * PIV * K + dx * BARREL * K, y: u.y + uy * PIV * K + dy * BARREL * K, dx, dy };
  }

  /* 포탄 하나를 한 걸음. dry = 미리 재 보기(달을 파지 않는다) · noUnits = 친구는 안 본다 */
  stepShot(s, dry, noUnits, pb) {
    const K = this.K, drill = s.w === 'drl', r = Math.hypot(s.x, s.y), md = s.md, br = BALL_R * (0.5 + 0.5 * K) * (s.w === 'big' ? 1.9 : 1 + 0.3 * (md.big || 0)) * (s.mini ? 0.7 : 1);
    if (!(drill && s.in === 1)) { const rc = r < 60 ? 60 : r, g = this.G / (rc * rc); s.vx -= s.x / (r || 1) * g * DT; s.vy -= s.y / (r || 1) * g * DT; if (r < 430) { const f = 1 - HAZE.v * DT * Math.min(1, (430 - r) / 110); s.vx *= f; s.vy *= f; } }
    if (md.hom && s.w !== 'mag' && s.k - s.k0 > 36) {      /* 쏠림: 가까운 상대 쪽으로 휜다 */
      let b = null, bd = 200 + 50 * md.hom; const me = this.units[s.seat]; if (pb) { for (const c of pb) { const x = c.x - s.x, y = c.y - s.y, d = Math.hypot(x, y); if (d < bd && this.foe(me, c.u)) { bd = d; b = [x, y]; } } } else for (const u of this.units) { if (u.gone || !this.foe(me, u) || (dry ? u.st === 'fly' : this.isSafe(u))) continue; const [bx, by] = this.body(u), d = Math.hypot(bx - s.x, by - s.y); if (d < bd) { bd = d; b = [bx - s.x, by - s.y]; } }
      if (b) { const v0 = Math.hypot(s.vx, s.vy), f = 1150 * md.hom * DT / (bd || 1); s.vx += b[0] * f; s.vy += b[1] * f; const v1 = Math.hypot(s.vx, s.vy) || 1, m = Math.max(260, v0) / v1; if (m < 1) { s.vx *= m; s.vy *= m; } }
    }
    const n = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vy) * DT / 3)), hx = s.vx * DT / n, hy = s.vy * DT / n; s.k++;
    for (let i = 0; i < n; i++) {
      s.x += hx; s.y += hy;
      if (s.x * s.x + s.y * s.y > OUT * OUT) return { k: 'gone' };
      if (dry && pb) { const q = BODY_R * K + br, q2 = q * q; for (const c of pb) { const dx = s.x - c.x, dy = s.y - c.y, qq = c.u.bs ? (BODY_R * K * c.u.bs + br) * (BODY_R * K * c.u.bs + br) : q2; if (dx * dx + dy * dy < qq && !(c.u.i === s.seat && s.k - s.k0 < 54)) return { k: 'unit', u: c.u }; } }
      else if (!noUnits) for (const u of this.units) {
        if (u.gone || (u.i === s.seat && s.k - s.k0 < 54) || (dry ? u.st === 'fly' : this.isSafe(u))) { if (u.hop && !u.hop.dj && !dry && this.emit && !s.dg && !u.gone && u.i !== s.seat && this.foe(this.units[s.seat], u)) { const [bx, by] = this.body(u); if (Math.hypot(s.x - bx, s.y - by) < (BODY_R * K + br) * 1.5) { s.dg = u.hop.dj = 1; this.emit(['j', this.k, u.i, s.seat, s.read > 1 && u.bot ? 1 : 0]); this.warn(s); } } continue; }
        const [bx, by] = this.body(u), dx = s.x - bx, dy = s.y - by, q = (u.bs ? BODY_R * K * u.bs : BODY_R * K) + br; if (dx * dx + dy * dy < q * q) return { k: 'unit', u };
      }
      const q = Math.hypot(s.x, s.y) || 1, hard = this.moon.solid(s.x - s.x / q * br * 0.7, s.y - s.y / q * br * 0.7);
      if (drill) {
        const here = this.moon.solid(s.x, s.y);
        if (!s.in && here) { s.in = 1; const v = Math.hypot(s.vx, s.vy) || 1; s.vx *= 400 / v; s.vy *= 400 / v; s.len = 0; s.dug = 99; if (!dry) this.tell('drill', s); break; }
        if (s.in === 1) {
          const d = Math.hypot(hx, hy); s.len += d; s.dug += d;
          if (s.dug > 15) { s.dug = 0; if (!dry) { const w = 21 * (0.6 + 0.4 * K); this.moon.dig(s.x, s.y, w); this.tell('dig', s.x, s.y, w, s.seat); } }
          if (!here && !this.moon.solid(s.x + hx * 6, s.y + hy * 6) && s.len > 24) { s.in = 2; if (!dry) this.tell('undrill', s); }
          else if (s.len > 760) return { k: 'moon' };
        } else if (s.in === 2 && hard) return { k: 'moon' };
      } else if (hard) return { k: 'moon' };
    }
    const a = Math.atan2(s.x, -s.y); s.acc += wrap(a - s.a0); s.a0 = a; s.q = qOf(s.acc, this.n);
    return null;
  }
  mk(seat, w, x, y, vx, vy, k0) { return { id: 0, seat, w, x, y, vx, vy, k0, k: k0, a0: Math.atan2(x, -y), acc: 0, q: 0, b: 0, in: 0, len: 0, dug: 0, lead: 0, md: {}, mini: 0, sp: 0 }; }
  aimShot(u, ang, pow, w, k0) { const m = this.muzzle(u, ang), v = pow * this.vk, s = this.mk(u.i, w, r2(m.x), r2(m.y), r2(m.dx * v), r2(m.dy * v), k0); s.md = this.gun(u); return s; }
  /* 끝까지 재 보기. each(s) 는 걸음마다 */
  plan(s0, maxK, each) { const s = Object.assign({}, s0), pb = []; for (const u of this.units) if (!u.gone && u.st !== 'fly') { const [x, y] = this.body(u); pb.push({ u, x, y }); } while (s.k - s0.k < maxK) { const h = this.stepShot(s, true, false, pb); if (h) return { h, s }; if (each) each(s); } return { h: { k: 'air' }, s }; }
  addShot(s) { const f = this.plan(s, 9 * HZ); s.fate = { k: f.s.k, x: f.s.x, y: f.s.y, h: f.h.k, u: f.h.u ? f.h.u.i : -1 }; this.shots.push(s); return s; }
  boxPos(b, k) { const t = ((k == null ? this.k : k) - b.k0) / HZ, a = b.a + b.w * t, r = b.r + Math.sin(t * 1.7 + b.a) * 14; return [Math.sin(a) * r, -Math.cos(a) * r, a]; }

  /* ── 친구 한 명을 한 걸음 ── */
  stepUnit(u) {
    const m = this.moon;
    if (u.st === 'float') { const t = (this.k - this.calmK) / HZ, r = u.f0 + (FLOAT - u.f0) * (1 - Math.exp(-3 * t)) + Math.sin(t * 2.4 + u.i * 1.9) * 7 * Math.min(1, t); u.x = Math.sin(u.th) * r; u.y = -Math.cos(u.th) * r; return; }
    if (u.st === 'fly') {
      const r = Math.hypot(u.x, u.y) || 1, g = this.G / (r * r) + Math.max(0, u.air / HZ - 0.5) * 900, jb = this.mo.b;      /* 뜬 지 0.5초가 지나면 점점 세게 끌어내린다 — 깃털 달에서 10초 넘게 못 돌아오던 것이 2.3초 안으로 */
      u.vx -= u.x / r * g * DT; u.vy -= u.y / r * g * DT; u.x += u.vx * DT; u.y += u.vy * DT; u.air++;
      const q = Math.hypot(u.x, u.y) || 1, ux = u.x / q, uy = u.y / q, vn = u.vx * ux + u.vy * uy;
      if (vn < 0 && (m.solid(u.x, u.y) || q < CORE)) {
        let guard = 0; while ((m.solid(u.x, u.y) || Math.hypot(u.x, u.y) < CORE) && guard++ < 400) { u.x += ux; u.y += uy; }
        u.th = Math.atan2(u.x, -u.y);
        if (u.bounce > 0) { u.bounce--; const vt = (u.vx * -uy + u.vy * ux) * (jb ? 0.7 : 0.5), up = Math.min(jb ? 240 : 170, -vn * (jb ? 0.72 : 0.42)); u.vx = -uy * vt + ux * up; u.vy = ux * vt + uy * up; this.tell('bump', u, -vn); }
        else { u.vx = u.vy = 0; u.st = 'dizzy'; u.wait = this.k + DIZZY; u.s.far = Math.max(u.s.far, u.air); this.tell('land', u, -vn); this.landed(u); }
      }
      return;
    }
    if (u.hop) {
      const h = u.hop, e0 = clamp((this.k - h.k0) / HOP, 0, 1), e = e0 * e0 * (3 - 2 * e0), th = h.a + wrap(h.b - h.a) * e, r = m.top(th) + Math.sin(e0 * Math.PI) * 74;
      u.th = wrap(th); u.x = Math.sin(th) * r; u.y = -Math.cos(th) * r; if (e0 >= 1) { u.hop = null; u.safe = Math.max(u.safe, this.k + 16); this.place(u, h.b); this.tell('hopped', u); } return;
    }
    if (u.st === 'dizzy' && this.k >= u.wait) { u.st = 'idle'; u.safe = this.k + SAFE; this.tell('woke', u); }
    const r = Math.hypot(u.x, u.y) || 1, ux = u.x / r, uy = u.y / r;            /* 발밑이 파이면 내려앉는다 */
    if (!m.solid(u.x - ux * 3, u.y - uy * 3) && r > CORE + 2) { u.fall += 900 * DT; const st = Math.min(8, u.fall * DT); u.x -= ux * st; u.y -= uy * st; }
    else if (u.fall) { if (u.fall > 90) this.tell('settle', u); u.fall = 0; }
  }
  landed() {}
  pull(g) {     /* 왕자석: 둘레 친구가 그쪽으로 미끄러진다 */
    const at = Math.atan2(g.x, -g.y);
    for (const u of this.units) { if (u.gone || u.st !== 'idle' || u.hop) continue; const [bx, by] = this.body(u); if (Math.hypot(bx - g.x, by - g.y) > g.r) continue; const d = wrap(at - u.th), v = 190 * DT / R0; if (Math.abs(d) > 0.07) this.place(u, u.th + clamp(d, -v, v)); u.pulled = this.k; }
  }

  /* ── 사건 하나를 그대로 옮긴다 ── */
  apply(e) {
    const U = this.units;
    switch (e[0]) {
      case 's': { const [, k0, id, seat, w, x, y, vx, vy, nn, mp, mini] = e, u = U[seat], md = mp ? unpack(mp) : {};
        if (mini) { const s = this.mk(seat, w, x, y, vx, vy, k0); s.id = id; s.mini = mini; this.addShot(s); this.tell('mini', s, u); break; }
        u.rlt = this.rlOf(u); { const T = this.end - 5 * HZ; u.rl = Math.max(u.rl, k0 < T && this.k >= T ? T : k0 + u.rlt); } if (!nn || nn % 8 === 0) u.s.fired++;
        const old = this.shots.find(s => s.nn === nn && s.seat === seat && nn); if (old) { old.id = id; old.w = w; if (Math.abs(old.k0 - k0) > 3) { Object.assign(old, this.mk(seat, w, x, y, vx, vy, k0), { id, nn, md, trail: old.trail, lead: old.lead, lead0: old.lead0, fate: old.fate }); } this.tell('adopt', old); break; }
        if (u.it === w) u.it = '';
        const s = this.mk(seat, w, x, y, vx, vy, k0); s.id = id; s.nn = nn; s.md = md; this.addShot(s); this.tell('shot', s, u); break; }
      case 'q': { const s = this.shots.find(a => a.id === e[2]); if (s) s.sp = 1; const par = s || {}; e[4].forEach((a, j) => { const c = this.mk(e[3], 'ball', a[0], a[1], a[2], a[3], e[1]); c.id = e[5] + j; c.mini = 1; c.sp = 1; c.lead = par.lead || 0; c.lead0 = par.lead0 || 0; c.acc = par.acc || 0; this.addShot(c); if (!j) this.tell('split', c); }); break; }
      case 'b': { const [, , id, x, y, w, r, bx, by, hits, cont, q] = e, s = this.shots.find(a => a.id === id), by0 = U[e[12]];
        if (r) { this.moon.dig(bx, by, r); this.paint(bx, by, r * (1 + 0.55 * (by0.md.pnt || 0)), by0.i); }
        let sum = 0; for (const h of hits) { const v = U[h[0]]; this.hit(v, h); sum += h[3]; v.score = Math.max(0, v.score - h[4]); if (h[5] & 8) { v.sh = false; v.shk = e[1] + 16 * HZ; continue; } if (h[5] & 16) { v.ice = e[1] + Math.round(3 * HZ); v.rl = Math.max(v.rl, v.ice); } if (h[0] !== by0.i) { v.s.took++; if (h[3]) { by0.s.hit++; if (h[5] & 2) by0.s.king++; if (h[5] & 4) { by0.s.rev++; if (by0.nem === v.i) by0.nem = -1; } if (this.foe(by0, v)) v.nem = by0.i; } } }
        by0.score += sum; by0.s.best = Math.max(by0.s.best, sum); const was = this.kingSeat; this.kingSeat = this.king(e[1]);
        if (s) { if (cont) { s.x = cont[0]; s.y = cont[1]; s.vx = cont[2]; s.vy = cont[3]; s.k = e[1]; s.b++; s.hold = 0; s.lead = 0; } else { this.shots.splice(this.shots.indexOf(s), 1); } }
        if (w === 'mag') this.mags = this.mags.filter(g => g.id !== id);
        this.tell('boom', { x, y, w, r, bx, by, q, seat: by0.i, hits, sum, cont: !!cont, s }, this.kingSeat !== was); break; }
      case 'p': { const s = this.shots.find(a => a.id === e[2]); if (s) this.shots.splice(this.shots.indexOf(s), 1); this.mags.push({ id: e[2], x: e[3], y: e[4], r: e[5], k0: e[1], seat: e[6] }); this.tell('mag', e[3], e[4], e[6], s); break; }
      case 'l': { const u = U[e[2]]; if (u.st === 'fly') { u.st = 'dizzy'; } const d = Math.abs(wrap(u.th - e[3])); u.wait = e[4]; if (u.st === 'dizzy') { if (d > 0.05) { u.hop = { k0: Math.max(this.k, e[1]), a: u.th, b: e[3] }; } else this.place(u, e[3]); } break; }
      case 'h': { const u = U[e[2]]; if (u.hn === e[4] && e[4]) { u.hn = 0; if (u.hop) u.hop.b = e[3]; else if (u.st === 'idle') this.place(u, e[3]); if (this.vb) { u.hc = this.hcOf(u, e[1]); u.hb = this.vn; } break; } u.hop = { k0: e[1], a: u.th, b: e[3] }; u.hc = this.hcOf(u, e[1]); u.hb = this.vn; this.tell('hop', u); break; }
      case 'y': e[2].forEach((th, i) => { const u = U[i]; if (th != null && u && u.st === 'idle' && !u.hop && !u.hn && Math.abs(wrap(u.th - th)) > 0.05) u.hop = { k0: this.k, a: u.th, b: th }; }); e[4].forEach((v, i) => { if (U[i]) U[i].score = v; }); this.tell('beat', this.moon.left - e[3]); break;
      case 'x': this.boxes.push({ id: e[2], k0: e[1], a: e[3], r: e[4], w: e[5] }); this.tell('box'); break;
      case 'g': { const b = this.boxes.findIndex(a => a.id === e[2]), u = U[e[3]]; let p = null; if (b >= 0) { p = this.boxPos(this.boxes[b], e[1]); this.boxes.splice(b, 1); } if (e[4] === 'shd') u.sh = true; else u.it = e[4]; this.tell('got', u, e[4], p); break; }
      case 'm': { const was = this.calm; if (was) { const d = e[1] - this.calmK; this.ext += d; this.end += d; this.calm = 0; } this.newMoon(e[2], was); if (was && this.oi >= BREAK.length) { this.finalOn = true; this.tell('final'); } break; }
      case 't': e[2].forEach((v, i) => { if (U[i]) U[i].score += v; }); this.kingSeat = this.king(e[1]); this.tell('tally', e[2]); break;      /* 달에 칠한 만큼 점수 */
      case 'o': this.oi = e[2] + 1; this.gold = e[3]; this.crack(e[1]); this.tell('offer', e[2], e[3]); break;
      case 'c': { const u = U[e[2]]; u.md[e[3]] = Math.min(CARDS[e[3]], (u.md[e[3]] || 0) + (e[4] ? 2 : 1)); u.cn = e[5]; u.rlt = this.rlOf(u); this.tell('card', u, e[3], e[4]); break; }
      case 'j': { const u = U[e[2]]; u.s.dj++; if (u.rl > e[1]) u.rl = e[1]; this.tell('dodge', u, e[3], e[4]); break; }      /* 때맞춰 뛰어 피했다 → 바로 장전 */
      case 'd': U[e[2]].sh = true; this.tell('guard', U[e[2]]); break;
      case 'e': this.tell('emote', e[2], e[3]); break;
      case 'a': U[e[2]].bot = !!e[3]; U[e[2]].gone = !!e[4]; this.tell('seat', U[e[2]]); break;
      case 'r': { const i = this.shots.findIndex(s => s.seat === e[1] && s.nn && Math.floor(s.nn / 8) === e[2] && !s.id); if (i >= 0) { for (const s of this.shots.filter(s => s.seat === e[1] && s.nn && Math.floor(s.nn / 8) === e[2] && !s.id)) this.shots.splice(this.shots.indexOf(s), 1); } if (e.length > 3) { U[e[1]].it = e[3]; U[e[1]].rl = e[4]; } this.tell('reject', e[1], e[2]); break; }
      case 'w': this.vn = e[2]; this.tell('volley', e[2]); break;      /* 시험판: 박자 — 잠가 둔 조준이 한꺼번에 나간다 */
      case 'v': { const u = U[e[2]]; u.la = e[3]; this.tell('lock', u); break; }      /* 시험판: 누가 조준을 잠갔다(각도만 알린다) */
      case 'n': this.tell('held', U[e[2]]); break;      /* 시험판: 이번 박자에는 못 쐈다(뛴 중포) */
      case 'z': this.over = true; e[2].forEach((v, i) => { U[i].score = v; }); this.tell('over'); break;
    }
  }
  hit(u, h) {
    if (h[5] & 8) return;                                                 /* 방패가 막았다 */
    u.hop = null; u.st = 'fly'; u.air = 0; u.k0 = this.k; const [ux, uy] = this.up(u); u.x = r2(h[6]) + ux * 3; u.y = r2(h[7]) + uy * 3; u.vx = h[1]; u.vy = h[2]; u.bounce = h[5] & 1 ? 1 : 0; u.fall = 0;
  }
  /* 터진 자리의 테두리를 쏜 사람 색으로 */
  paint(x, y, r, seat) { const d = Math.hypot(x, y), h = Math.asin(clamp(r / Math.max(d, 90), 0, 0.98)), a = Math.atan2(x, -y), i0 = Math.round((a - h) / TAU * SLOTS), i1 = Math.round((a + h) / TAU * SLOTS); for (let i = i0; i <= i1; i++) this.own[((i % SLOTS) + SLOTS) % SLOTS] = seat; this.tell('paint', i0, i1, seat); }
  /* 한 바퀴 다 칠하면 12점 */
  tally() { const c = this.units.map(() => 0); for (const o of this.own) if (o >= 0) c[o]++; return c.map(v => Math.round(v * 12 / SLOTS)); }
  /* 달이 깨진다: 날던 것은 다 사라지고 모두 둥실 뜬다 */
  crack(k) {
    this.calm = 1; this.calmK = k; this.shots = []; this.mags = []; this.boxes = []; this.moon.reset(TINY); this.own.fill(-1);
    for (const u of this.units) { if (u.gone) continue; if (u.st === 'fly') u.th = Math.atan2(u.x, -u.y); u.hop = null; u.hn = 0; u.st = 'float'; u.f0 = Math.hypot(u.x, u.y); u.vx = u.vy = 0; u.fall = 0; }
    this.tell('crack');
  }
  newMoon(mi, soft) {
    this.mi = mi; this.setMoon(); this.moon.reset(profOf(this.moonId())); this.own.fill(-1); const one = this.cfg.one; if (one) this.shots = this.shots.filter(s => !this.moon.solid(s.x, s.y) || (this.tell('gone', s), false)); else { this.shots = []; this.mags = []; }      /* 시험판(달 하나): 날던 포탄·자석은 그대로 간다 — 새로 돋은 땅에 묻힌 것만 사라진다 */
    for (const u of this.units) { if (u.gone) continue; if (one && u.st === 'fly') u.th = Math.atan2(u.x, -u.y); u.hop = null; const r = Math.max(this.moon.top(u.th) + 6, Math.hypot(u.x, u.y)), ux = Math.sin(u.th), uy = -Math.cos(u.th); u.x = ux * r; u.y = uy * r; u.st = 'fly'; u.air = 0; const v = soft ? 40 : 215 + u.i * 37 % 50; u.vx = ux * v; u.vy = uy * v; u.bounce = 0; }
    if (one) for (const s of this.shots) if (s.fate) { const f = this.plan(s, 9 * HZ); s.fate = { k: f.s.k, x: f.s.x, y: f.s.y, h: f.h.k, u: f.h.u ? f.h.u.i : -1 }; }      /* 땅이 바뀌었으니 떨어질 자리도 다시 */
    this.tell('moon', mi);
  }
  /* 한 걸음(포탄 빼고). 포탄은 부르는 쪽이 정한 만큼 */
  stepRest() {
    this.k++;
    if (this.k === this.end - 5 * HZ) { for (const u of this.units) if (u.rl <= this.k + u.rlt) u.rl = Math.min(u.rl, this.k); this.tell('last'); }      /* 끝나기 5초 전: 모두 바로 장전 */
    for (const u of this.units) if (!u.gone) this.stepUnit(u);
    for (const g of this.mags) this.pull(g);
    if (this.boxes.length) this.boxes = this.boxes.filter(b => this.k - b.k0 < 15 * HZ);
  }
  snap() {
    const o = { k: this.k, mi: this.mi, bt: this.moon.bites.slice(), ks: this.kingSeat, ov: this.over ? 1 : 0,
      u: this.units.map(u => [u.st, r4(u.th), r2(u.x), r2(u.y), r2(u.vx), r2(u.vy), u.bounce, u.wait, u.safe, u.rl, u.hc, u.score, u.it, u.sh ? 1 : 0, u.nem, u.bot ? 1 : 0, u.gone ? 1 : 0, u.hop ? [u.hop.k0, r4(u.hop.a), r4(u.hop.b)] : 0, Object.values(u.s), pack(u.md), u.cn, u.ice, u.shk, r2(u.f0), u.air || 0]),
      ow: Array.from(this.own), oi: this.oi, og: this.gold, ca: [this.calm, this.calmK, this.ext],
      s: this.shots.filter(s => s.id).map(s => [s.id, s.seat, s.w, r2(s.x), r2(s.y), r2(s.vx), r2(s.vy), s.k0, s.k, r4(s.acc), s.b, s.in, r2(s.len), pack(s.md), s.mini, s.sp]),
      b: this.boxes.map(b => [b.id, b.k0, b.a, b.r, b.w]), g: this.mags.map(g => [g.id, g.x, g.y, g.r, g.k0, g.seat]) };
    if (this.vb) o.vn = this.vn; return o;
  }
  restore(o) {
    this.k = o.k; this.mi = o.mi; this.vn = o.vn || 0; this.kingSeat = o.ks; this.over = !!o.ov; [this.calm, this.calmK, this.ext] = o.ca; this.end = this.dur + this.ext;
    this.oi = o.oi; this.gold = o.og; this.finalOn = this.oi >= BREAK.length && !this.calm; this.setMoon(); this.moon.reset(this.calm ? TINY : profOf(this.moonId())); this.own.set(o.ow); for (const b of o.bt) this.moon.dig(b[0], b[1], b[2]);
    o.u.forEach((a, i) => { const u = this.units[i]; if (!u) return; [u.st, u.th, u.x, u.y, u.vx, u.vy, u.bounce, u.wait, u.safe, u.rl, u.hc, u.score, u.it] = a; u.air = a[24] || 0; u.sh = !!a[13]; u.nem = a[14]; u.bot = !!a[15]; u.gone = !!a[16]; u.hop = a[17] ? { k0: a[17][0], a: a[17][1], b: a[17][2] } : null; Object.keys(u.s).forEach((n, j) => { u.s[n] = a[18][j] || 0; }); u.md = unpack(a[19]); u.cn = a[20]; u.ice = a[21]; u.shk = a[22]; u.f0 = a[23] || 0; u.rlt = this.rlOf(u); });
    this.shots = []; for (const a of o.s) { const s = this.mk(a[1], a[2], a[3], a[4], a[5], a[6], a[7]); s.id = a[0]; s.k = a[8]; s.acc = a[9]; s.q = qOf(s.acc, this.n); s.b = a[10]; s.in = a[11]; s.len = a[12]; s.md = unpack(a[13]); s.mini = a[14]; s.sp = a[15]; this.addShot(s); }
    this.boxes = o.b.map(a => ({ id: a[0], k0: a[1], a: a[2], r: a[3], w: a[4] })); this.mags = o.g.map(a => ({ id: a[0], x: a[1], y: a[2], r: a[3], k0: a[4], seat: a[5] }));
    this.tell('restore');
  }
}

/* ───────────── 판정(한 기기만) ───────────── */
/* 땅에 붙어 가는 포탄은 달 먼지에 조금씩 느려진다. 없으면 '낮고 세게'가 딱 도는 속도라 누가 맞을 때까지 돈다(28판 중 27판을 이겼다) */
const HAZE = { v: 0.15 };
const TUNE = { free: 3, per: 4.5, up: 3, down: 1.4, eye: 0.14 }, DOZY = { err: 14, gap: [3.6, 5.6], tries: 9, dodge: 0 };      /* 몇 점 앞서면 세지기 시작하나 · 몇 점마다 한 단계 · 위아래 한도 */
const BOT = [{ err: 8, gap: [2.7, 4.3], tries: 14, dodge: 0.08 }, { err: 4.2, gap: [1.9, 3.1], tries: 22, dodge: 0.25 }, { err: 1.8, gap: [1.25, 2.1], tries: 34, dodge: 0.5 }, { err: 0.7, gap: [1.1, 1.4], tries: 44, dodge: 0.6 }];
class Auth extends World {
  constructor(cfg, seed) {
    super(cfg); this.R = rng(seed == null ? 1 : seed); this.out = []; this.id = 1; this.nextBox = 12 * HZ; this.heat = 0; this.brain = {}; this.bi = 0; this.moonAt = 0; this.bombs = []; this.done = 0;
  }
  static resume(cfg, snap, seed) { const a = new Auth(cfg, seed); a.restore(snap); a.id = 1 + Math.max(0, ...snap.s.map(s => s[0]), ...snap.b.map(b => b[0]), ...snap.g.map(g => g[0])) + 500; a.nextBox = Math.max(12 * HZ, a.k + 2 * HZ); a.moonAt = a.k; return a; }
  rnd(a, b) { return a + this.R() * (b - a); }
  emit(e) { this.out.push(e); this.apply(e); }
  take() { const o = this.out; this.out = []; return o; }

  /* 쏘기 요청: {n:번호, a:각도, d:쪽, p:힘 0..1, k:누른 걸음} → 받아들이면 true */
  fire(i, q) {
    const u = this.units[i], no = () => { if (u && q.n) this.out.push(['r', i, q.n, u.it, u.rl]); return false; };
    if (!u || u.gone || this.over || this.k >= this.end || this.k < 0) return no();
    let k0 = clamp(Math.round(+q.k || this.k), this.k - 32, this.k); if (k0 < 0) k0 = 0;
    if (u.st !== 'idle' || u.hop) return no(); if (u.rl > k0) { if (u.rl - k0 > 30) return no(); k0 = Math.min(this.k, u.rl); if (u.rl > this.k + 6) return no(); }
    const ang = clamp(+q.a || 0, -14, 194), w = u.it || 'ball', pow = powOf(+q.p || 0), L = volley(w, u.md), mp = pack(this.gun(u)); u.last = { a: ang, p: +q.p || 0 };
    const hb = u.habit || (u.habit = {}), sd = ang > 90 ? 1 : 0, o = hb[sd], read = o && Math.abs(o.a - ang) < 8 && Math.abs(o.p - u.last.p) < 0.1 ? o.n + 1 : 0; hb[sd] = { a: ang, p: u.last.p, n: read };      /* 같은 쪽으로 똑같이 쏜 횟수 */
    if (w !== 'ball') u.it = '';
    L.forEach((off, j) => { const s = this.aimShot(u, ang + off, pow, w, k0), e = ['s', k0, this.id++, i, w, s.x, s.y, s.vx, s.vy, q.n ? q.n * 8 + j : 0, mp]; this.emit(e); });
    for (const s of this.shots.slice(-L.length)) { s.read = read; this.catchUp(s); this.warn(s); }
    return true;
  }
  catchUp(s) { while (s.k < this.k && this.shots.includes(s)) this.stepOne(s); }
  hopTo(i, dir, n) {
    const u = this.units[i]; if (!u || u.gone || u.st !== 'idle' || u.hop || this.k < u.hc || this.over || this.k < 0 || this.k >= this.end) return false;
    const b = this.freeSpot(u, u.th + (dir < 0 ? -1 : 1) * this.hopArc(u)); this.emit(['h', this.k, i, r4(b), n || 0]); if (u.md.hop) this.bombs.push({ k: this.k + HOP + 2, th: b, seat: i, w: 'hop' }); return true;
  }
  freeSpot(u, th) {
    const gap = 0.26 * this.K, at = o => o.hop ? o.hop.b : o.th, ok = a => this.units.every(o => o === u || o.gone || o.st === 'fly' || Math.abs(wrap(at(o) - a)) > gap);
    if (ok(th)) return wrap(th); for (let j = 1; j < 14; j++) for (const s of [1, -1]) { const a = th + s * j * gap * 0.5; if (ok(a)) return wrap(a); } return wrap(th);
  }
  landed(u) { const th = this.freeSpot(u, u.th), until = this.k + (DIZZY | 0); this.emit(['l', this.k, u.i, r4(th), until]); }

  stepOne(s) {
    const h = this.stepShot(s);
    if (!h && s.md.spl && !s.sp && s.w === 'ball' && s.k - s.k0 > 30 && s.vx * s.x + s.vy * s.y < 0) {      /* 꼭대기에서 셋으로 쪼개진다 */
      const c = [0.2, -0.2].map(a => [r2(s.x), r2(s.y), r2(s.vx * Math.cos(a) * 1.05 - s.vy * Math.sin(a)), r2(s.vx * Math.sin(a) + s.vy * Math.cos(a) * 1.05)]), id = this.id; this.id += 2; this.emit(['q', s.k, s.id, s.seat, c, id]);
    }
    if (!h || h.k !== 'gone') for (const b of this.boxes) { const [x, y] = this.boxPos(b); if (Math.hypot(s.x - x, s.y - y) < 46) { this.emit(['g', this.k, b.id, s.seat, this.gift(this.units[s.seat])]); break; } }
    if (!h) return; if (h.k === 'gone') { this.shots.splice(this.shots.indexOf(s), 1); return; }
    if (s.w === 'mag') { this.emit(['p', this.k, s.id, r2(s.x), r2(s.y), 270 * (0.55 + 0.45 * this.K), s.seat]); return; }
    this.explode(s, h);
  }
  /* 뒤처질수록 센 것이 나온다 */
  gift(u) {
    const rank = this.units.filter(o => !o.gone && o.score > u.score).length / Math.max(1, this.n - 1);
    const W = rank < 0.26 ? { tri: 3, drl: 3, shd: 2.4, big: 0.6, mag: 0.4 } : rank < 0.67 ? { tri: 2.4, drl: 2.4, shd: 1.6, big: 1.8, mag: 1.6 } : { tri: 1.6, drl: 1.8, shd: 1, big: 3.4, mag: 3 };
    let sum = 0; for (const k in W) sum += W[k]; let r = this.R() * sum; for (const k in W) if ((r -= W[k]) <= 0) return k; return 'big';
  }
  explode(s, h, wide) {
    const K = this.K, w = s.w, x = s.x, y = s.y, r = Math.hypot(x, y) || 1, ux = x / r, uy = y / r, me = this.units[s.seat], md = s.md, big = (w === 'big' ? 1.62 : w === 'mag' ? 1.25 : w === 'tri' ? 0.85 : w === 'clu' || w === 'hop' ? 0.62 : [1, 1.4, 1.7][md.big || 0]) * (s.mini ? 0.62 : 1) * (s.b ? 0.75 : 1) * (md.twin && w === 'ball' ? 0.88 : 1), small = s.mini || w === 'clu' || w === 'hop', low = small || s.b > 0, plus = low ? 1 : 2;      /* 작은 탄·옆 불꽃·튄 뒤의 터짐은 점수도 작다 */
    const cm = CLS[me.cl], dg = cm ? cm.dig : 0, br = w === 'hop' ? 0 : dg ? this.bite * big * this.mo.d * this.bore * dg : this.bite * big * this.mo.d * this.bore, th = Math.atan2(x, -y), gr = this.moon.top(th), at = Math.min(r, gr + br * 0.12), reach = (dg ? this.bite * big * (w === 'big' ? 1.25 : 1) * dg : this.bite * big * (w === 'big' ? 1.25 : 1)) + BODY_R * K + 22 * K, mult = multOf(s.q), final = this.finalOn ? 2 : 1, king = this.kingSeat, hits = [];
    for (const u of this.units) {
      if (u.gone || (w === 'hop' && u === me) || (this.isSafe(u) && !(h && h.u === u))) continue; const [bx, by] = this.body(u), direct = !!(h && h.u === u), d = Math.hypot(bx - x, by - y), rc = u.bs ? reach + BODY_R * K * (u.bs - 1) : reach; if (!direct && d > (wide || rc)) continue;
      const f = direct || wide ? 1 : clamp(1 - d / rc, 0.1, 0.85), foe = this.foe(me, u); let fl = direct ? 1 : 0, gain = 0, loss = 0;
      if (u.sh && u !== me) { hits.push([u.i, 0, 0, 0, 0, fl | 8, r2(u.x), r2(u.y)]); continue; }
      if (foe) { gain = low ? (direct && s.b < 2 ? 2 : 1) : Math.round((direct ? 3 : cm && cm.side ? cm.side : f > 0.42 ? 2 : 1) * mult); gain *= final; if (u.i === king) { gain += plus * (me.md.king ? 2 : 1); fl |= 2; } if (md.ice) fl |= 16; if (me.nem === u.i) { gain += plus; fl |= 4; } loss = Math.min(u.score, direct && !low ? 2 : 1); }
      let nx = bx - x, ny = by - y; const q = Math.hypot(nx, ny) || 1; nx /= q; ny /= q; const [vx0, vy0] = this.up(u), v0 = (direct ? 385 : 150 + 200 * f) * (w === 'big' ? 1.12 : small ? 0.6 : 1), cu = CLS[u.cl], v = cu ? v0 * cu.kb : v0, t = nx * -vy0 + ny * vx0, sg = Math.abs(t) < 0.12 ? (this.R() < 0.5 ? -1 : 1) : Math.sign(t), tt = sg * clamp(Math.abs(t) + 0.2, 0.35, 0.62), uu = Math.sqrt(1 - tt * tt);
      hits.push([u.i, r2((-vy0 * tt + vx0 * uu) * v), r2((vx0 * tt + vy0 * uu) * v), gain, loss, fl, r2(u.x), r2(u.y)]);
    }
    let cont = 0; if (!small && w !== 'mag' && w !== 'drl' && s.b < (md.bnc || 0) + (this.mo.b || 0)) { const vt = s.vx * -uy + s.vy * ux, up = 235; const px = ux * (Math.max(r, gr) + 6), py = uy * (Math.max(r, gr) + 6); cont = [r2(px), r2(py), r2(-uy * vt * 0.62 + ux * up), r2(ux * vt * 0.62 + uy * up)]; }
    this.emit(['b', this.k, s.id, r2(x), r2(y), w, r2(br), r2(ux * at), r2(uy * at), hits, cont, s.q, s.seat]);
    if (!small && this.bombs.length < 24) {
      if (md.clu && !cont) for (const o of [-1, 1]) this.bombs.push({ k: this.k + (o < 0 ? 20 : 32), x: ux * (at + 14) - uy * o * br * 1.15, y: uy * (at + 14) + ux * o * br * 1.15, seat: s.seat, w: 'clu' });
      if (me.md.rain && hits.some(a => a[3])) for (let j = 0; j < 3; j++) this.bombs.push({ k: this.k + 40 + j * 16, th, seat: s.seat, w: 'rain' });
    }
    if (cont && this.shots.includes(s)) this.warn(s);
  }
  /* 잠시 뒤에 터지거나 떨어질 것들 */
  late(b) {
    if (b.w === 'hop') { const u = this.units[b.seat]; if (u.gone || u.st !== 'idle') return; const s = this.mk(b.seat, 'hop', u.x, u.y, 0, 0, this.k); s.id = -1; return this.explode(s, null); }      /* 쿵쿵 발: 내려앉은 자리에서 작게 터진다 */
    if (b.w === 'clu') { const s = this.mk(b.seat, 'clu', b.x, b.y, 0, 0, this.k); s.id = -1; return this.explode(s, null); } if (this.shots.length > 70) return;
    const a = b.th + this.rnd(-0.42, 0.42), r = 640, v = 250 * this.vk, c = a + this.rnd(-0.16, 0.16); this.emit(['s', this.k, this.id++, b.seat, 'ball', r2(Math.sin(a) * r), r2(-Math.cos(a) * r), r2(-Math.sin(c) * v), r2(Math.cos(c) * v), 0, 0, 2]);
  }
  /* 꼬마 위성: 가까운 상대에게 작은 탄을 */
  satel(u) {
    let best = null; const b = this.body(u); for (let j = 0; j < 12; j++) { const a = this.rnd(-1.25, 1.25) + u.th, v = this.rnd(230, 400) * this.vk, s0 = this.mk(u.i, 'ball', r2(b[0] + Math.sin(u.th) * 60), r2(b[1] - Math.cos(u.th) * 60), r2(Math.sin(a) * v), r2(-Math.cos(a) * v), this.k); s0.mini = 1; const r = this.plan(s0, 4 * HZ); let d = r.h.k === 'gone' ? 900 : 500; for (const f of this.units) if (this.foe(u, f) && !f.gone && f.st !== 'fly') { const q = this.body(f); d = Math.min(d, Math.hypot(q[0] - r.s.x, q[1] - r.s.y)); } if (!best || d < best.d) best = { d, s0 }; if (d < 40) break; }
    if (best.d < 260) { const s = best.s0; this.emit(['s', this.k, this.id++, u.i, 'ball', s.x, s.y, s.vx, s.vy, 0, 0, 1]); }
  }
  /* 카드 고르기: n 번째 차례의 c 번째 장 */
  pick(i, n, c) { const u = this.units[i]; if (!u || u.gone || this.over || n !== u.cn || n >= this.oi) return false; const g = this.gold.includes(i) && n === this.oi - 1 ? 1 : 0, o = offer(this.cfg, u, n, g), id = o[clamp(c | 0, 0, 2)] || o[0]; if (!id) { u.cn = n + 1; return false; } this.emit(['c', this.k, i, id, g, n + 1]); return true; }
  /* 달이 깨질 때와 새 달이 뜰 때. 사람이 다 골랐으면 일찍 끝난다 */
  cards(now) {
    if (this.calm) {
      const t = now - this.calmK; for (const u of this.units) if (!u.gone && u.cn < this.oi) { if (u.cn < this.oi - 1 || t >= (u.bot ? 40 + (u.i * 37) % 130 : this.pickK)) this.pick(u.i, u.cn, u.bot ? Math.floor(this.R() * 3) : 0); }
      if (t >= this.pickK || (t >= CALM_MIN && this.units.every(u => u.gone || u.cn >= this.oi))) { this.emit(['m', now, this.mi + 1]); this.moonAt = now; this.nextBox = now + 3 * HZ; } return;
    }
    const n = this.oi; if (this.cfg.demo || this.cfg.one || n >= BREAK.length || now < Math.round(BREAK[n] * this.dur) + this.ext) return; this.bombs = []; if (this.units[0].team >= 0) this.emit(['t', now, this.tally()]);
    const L = this.units.filter(u => !u.gone), sc = L.map(u => u.score), low = Math.min(...sc); this.emit(['o', now, n, Math.max(...sc) > low ? L.filter(u => u.score === low).map(u => u.i).slice(0, Math.max(1, this.n >> 2)) : []]);
  }
  /* 날아오는 포탄을 본 로봇은 가끔 피한다. 똑같이만 쏘면 읽힌다(세 번째부터) — 낮고 세게만 당겨도 다 이기던 것을 막는다 */
  warn(s) {
    if (!s.fate) return; const f = this.plan(s, 9 * HZ); s.fate = { k: f.s.k, x: f.s.x, y: f.s.y, h: f.h.k, u: f.h.u ? f.h.u.i : -1 };
    for (const u of this.units) if (u.bot && !u.gone && u.i !== s.seat && u.st === 'idle') { const [bx, by] = this.body(u); if (Math.hypot(bx - s.fate.x, by - s.fate.y) < this.bite + 70 * this.K && this.R() < Math.max(this.skill(u).dodge, s.read > 1 ? Math.min(0.95, 0.35 * (s.read - 1) + 0.1) : 0)) this.mind(u).dodge = { k: Math.max(this.k + 4, s.fate.k - this.rnd(12, 46)), d: Math.sign(wrap(u.th - Math.atan2(s.fate.x, -s.fate.y))) || 1 }; }
  }
  /* 로봇의 솜씨. 혼자 하는 판(cfg.tune = 사람 자리)에서는 사람이 앞서면 세지고 뒤지면 무뎌진다 — 처음 온 사람이 아무렇게나 당겨 30:1 로 이기고 '겨루는 맛이 없다'고 했다 */
  skill(u) {
    const v = clamp(u.lv + (this.cfg.tune >= 0 ? this.heat : 0), -1, 3), i = Math.min(2, Math.floor(v)), f = v - i, a = i < 0 ? DOZY : BOT[i], b = BOT[i + 1], m = (x, y) => x + (y - x) * f; return { err: m(a.err, b.err), gap: [m(a.gap[0], b.gap[0]), m(a.gap[1], b.gap[1])], tries: Math.round(m(a.tries, b.tries)), dodge: m(a.dodge, b.dodge) };
  }
  warm() { const me = this.units[this.cfg.tune]; if (!me) return; const foes = this.units.filter(u => u.bot && !u.gone && this.foe(me, u)); if (!foes.length) return; const T = me.team >= 0, sum = t => this.units.reduce((a, u) => a + (u.team === t ? u.score : 0), 0), lead = T ? (sum(me.team) - sum(1 - me.team)) / (this.n / 2) : me.score - Math.max(...foes.map(u => u.score)), to = clamp((lead - TUNE.free) / TUNE.per, -TUNE.down, TUNE.up); this.heat += (to - this.heat) * 0.2; }
  mind(u) { return this.brain[u.i] || (this.brain[u.i] = { at: this.k + this.rnd(0.3, 2) * HZ, tries: 0, best: null, foe: null }); }
  think(budget) {
    if (this.k < 0 || this.k >= this.end || this.calm) return;
    for (let g = 0; g < this.n && budget > 0; g++) {
      const u = this.units[this.bi = (this.bi + 1) % this.n]; if (!u.bot || u.gone || u.st !== 'idle' || u.hop) continue; const m = this.mind(u), L = this.skill(u);
      if (m.dodge && this.k >= m.dodge.k) { this.hopTo(u.i, m.dodge.d); m.dodge = null; continue; }
      if (this.vb) { budget = this.thinkV(u, m, L, budget); continue; }
      if (this.k < m.at || this.k < u.rl) continue;
      if (!m.foe || m.foe.gone || m.foe.st === 'fly') {
        let best = null; for (const f of this.units) if (this.foe(u, f) && !f.gone && f.st !== 'fly') { const s = this.R() + (f.i === this.kingSeat ? 0.35 : 0) + (f.i === this.cfg.tune ? TUNE.eye * Math.max(0, this.heat) : 0) + (f.i === u.nem ? 0.4 : 0); if (!best || s > best.s) best = { s, f }; } if (!best) continue; m.foe = best.f; m.tries = 0; m.best = null;
      }
      const boxy = this.boxes.length && !u.it && (u.i + this.id) % 3 === 0 ? this.boxes[0] : null;
      for (let j = 0; j < 2 && budget > 0; j++, budget--) {
        const ang = this.rnd(10, 170), p = this.rnd(0.15, 1), side = ang > 90 ? -1 : 1; let near = 1e9; const [tx, ty] = this.body(m.foe), s0 = this.aimShot(u, ang, powOf(p), u.it || 'ball', this.k);
        const r = this.plan(s0, 4.5 * HZ, boxy ? s => { const b = this.boxPos(boxy, s.k); near = Math.min(near, Math.hypot(s.x - b[0], s.y - b[1])); } : null);
        const d = (boxy && near < 40 ? 0 : Math.hypot(r.s.x - tx, r.s.y - ty)) + (r.h.k === 'gone' || r.h.k === 'air' ? 900 : 0) + (r.h.u === u ? 900 : 0) - Math.min(2, r.s.q) * 14; if (!m.best || d < m.best.d) m.best = { d, ang, p, side }; m.tries++;
      }
      if (m.tries >= L.tries || m.best.d < 20) { const b = m.best, a = b.ang + this.rnd(-1, 1) * L.err, sd = b.side; this.fire(u.i, { a: sd > 0 ? Math.min(a, 95) : Math.max(a, 85), d: sd, p: clamp(b.p + this.rnd(-1, 1) * L.err * 0.006, 0, 1), k: this.k, n: 0 }); m.at = this.k + this.rnd(L.gap[0], L.gap[1]) * HZ; if (CLS[u.cl]) m.at += (CLS[u.cl].rl - 1) * RELOAD; m.foe = null; }
    }
  }
  /* 시험판 로봇(한꺼번에 쏘기): 박자 앞에서 재 보다가 솜씨만큼 늦게(= 더 새로운 자리를 보고) 조준을 잠근다. 못 재 봤으면 앞 박자의 조준이 그대로 나간다 */
  thinkV(u, m, L, budget) {
    const nb = this.nextBeat(this.k); if (this.k >= this.vlast) return budget;
    if (m.nb !== nb) { m.nb = nb; m.tries = 0; m.best = null; m.foe = null; m.done = 0; m.lockK = nb - Math.round((clamp(L.gap[0] * VB.lead, 0.45, 3.2) + this.rnd(0, 0.5)) * HZ); }
    if (m.done || this.k < m.lockK - VB.look) return budget;
    if (!m.foe || m.foe.gone || m.foe.st === 'fly') {
      let best = null; for (const f of this.units) if (this.foe(u, f) && !f.gone && f.st !== 'fly') { const s = this.R() + (f.i === this.kingSeat ? 0.35 : 0) + (f.i === this.cfg.tune ? TUNE.eye * Math.max(0, this.heat) : 0) + (f.i === u.nem ? 0.4 : 0); if (!best || s > best.s) best = { s, f }; } if (!best) return budget; m.foe = best.f; m.tries = 0; m.best = null;
    }
    if (m.tries < L.tries) for (let j = 0; j < 2 && budget > 0; j++, budget--) {
      const ang = this.rnd(10, 170), p = this.rnd(0.15, 1), side = ang > 90 ? -1 : 1, [tx, ty] = this.body(m.foe), r = this.plan(this.aimShot(u, ang, powOf(p), u.it || 'ball', this.k), 4.5 * HZ);
      const d = Math.hypot(r.s.x - tx, r.s.y - ty) + (r.h.k === 'gone' || r.h.k === 'air' ? 900 : 0) + (r.h.u === u ? 900 : 0) - Math.min(2, r.s.q) * 14; if (!m.best || d < m.best.d) m.best = { d, ang, p, side }; m.tries++;
    }
    if (this.k >= m.lockK && m.best) { const b = m.best, a = b.ang + this.rnd(-1, 1) * L.err; this.lock(u.i, { a: b.side > 0 ? Math.min(a, 95) : Math.max(a, 85), p: clamp(b.p + this.rnd(-1, 1) * L.err * 0.006, 0, 1) }); m.done = 1; }
    return budget;
  }
  /* 시험판 — 한꺼번에 쏘기. 조준을 잠가 두면(lock) 박자마다 다 같이 나간다. 잠근 조준은 바꿀 때까지 남는다 */
  lock(i, q, live) {      /* live = 아직 당기는 중(손을 떼지 않았다) */
    const u = this.units[i]; if (!this.vb || !u || u.gone || this.over || this.k >= this.end) return false;
    if (!q) { u.lk = null; return true; }      /* 처음 당기다 그만뒀다 — 잠근 것이 없던 때로 */
    u.lk = { a: clamp(+q.a || 0, -14, 194), p: clamp(+q.p || 0, 0, 1), lv: live ? 1 : 0 }; this.emit(['v', this.k, i, Math.round(u.lk.a)]); return true;
  }
  wave(now) {
    if (now % this.vb === 0 && now <= this.vlast) {
      this.emit(['w', now, now / this.vb]);
      for (const u of this.units) { if (u.gone) continue; const c = CLS[u.cl]; u.vf = 0; u.vs = u.lk ? 0 : 1; u.vq = now + (u.lk ? VB.late : VB.slip); if (c && c.plant && u.hb === this.vn - 1) { u.vf = 1; if (u.lk) this.emit(['n', now, u.i]); } }
    }
    for (const u of this.units) if (!u.gone && u.lk && !u.vf && now <= u.vq && !(u.vs && u.lk.lv) && u.st === 'idle' && !u.hop && now >= u.rl) { u.vf = 1; this.fire(u.i, { a: u.lk.a, p: u.lk.p, k: now, n: 0 }); }
  }
  advance(k) {
    let guard = 0;
    while (this.k < k && guard++ < 600 && !this.over) {
      this.stepRest(); const now = this.k;
      if (this.cfg.tune >= 0 && now > 0 && now % HZ === 0 && !this.calm) this.warm();
      if (now > 0 && now < this.end) this.cards(now); if (this.vb && now > 0 && now < this.end) this.wave(now); if (this.calm) { if (now % HZ === 0) this.out.push(['y', now, this.units.map(() => null), this.moon.left, this.units.map(u => u.score)]); continue; }
      if (this.bombs.length) { const go = this.bombs.filter(b => b.k <= now); if (go.length) { this.bombs = this.bombs.filter(b => b.k > now); for (const b of go) this.late(b); } }
      for (const u of this.units) if (!u.gone && now < this.end) { if (u.md.shd && !u.sh && now >= u.shk) { u.shk = now + 16 * HZ; this.emit(['d', now, u.i]); } if (u.md.sat && now >= (u.sk || 0) && u.st === 'idle') { u.sk = now + Math.round(3.4 * HZ / u.md.sat) + (u.i * 11) % 30; this.satel(u); } }
      for (const g of this.mags.slice()) if (now - g.k0 >= 0.75 * HZ) { const s = this.mk(g.seat, 'mag', g.x, g.y, 0, 0, g.k0); s.id = g.id; this.explode(s, null, 150 * (0.55 + 0.45 * this.K) + 20); this.mags = this.mags.filter(q => q !== g); }
      for (const s of this.shots.slice()) if (this.shots.includes(s) && s.k < now) this.stepOne(s);
      if (now % HZ === 0 && now > 0) this.out.push(['y', now, this.units.map(u => u.st === 'idle' && !u.hop && !u.gone ? r4(u.th) : null), this.moon.left, this.units.map(u => u.score)]);
      if (now >= this.nextBox && now < this.end - 3 * HZ) { this.nextBox = now + (this.n <= 3 ? 6 : this.n <= 7 ? 4.5 : 3.2) * HZ / (this.mo.x || 1); if (this.boxes.length < (this.n <= 4 ? 2 : 3) + (this.mo.x ? 3 : 0)) this.emit(['x', now, this.id++, r4(this.R() * TAU), Math.round(this.rnd(408, 455)), r4((this.R() < 0.5 ? -1 : 1) * this.rnd(0.16, 0.3))]); }
      if (this.cfg.demo && now - this.moonAt > 16 * HZ && this.moon.eaten() > 0.42) { this.moonAt = now; this.bombs = []; this.emit(['m', now, this.mi + 1]); }      /* 첫 화면의 구경판은 쉬지 않고 달만 바꾼다 */
      if (this.cfg.one && now - this.moonAt > 12 * HZ && now < this.end - 9 * HZ) { const ea = this.moon.eaten(); if (ea > 0.5 && (!this.vb || ea > 0.62 || (!this.shots.length && !this.bombs.length && !this.mags.length))) { if (!this.dueAt) this.dueAt = now; if (now - this.dueAt > 1.5 * HZ || !this.shots.some(s => this.moon.full(s.x, s.y))) { this.moonAt = now; this.dueAt = 0; this.emit(['m', now, this.mi + 1]); } } else this.dueAt = 0; }      /* 시험판: 달이 반 넘게 파이면 같은 달이 새로 돋는다. 한꺼번에 쏘기에서는 하늘이 빌 때를 기다리되 더 파이면(0.62) 그냥 돋는다 — 날던 포탄은 그대로 간다. 새 땅에 묻힐 포탄(방금 구덩이에서 쏜 것)이 있으면 빠져나올 때까지 길어도 1.5초 기다린다 */
      if (now >= this.end && (!this.shots.length && !this.mags.length && !this.bombs.length || now > this.end + 4 * HZ)) { if (this.units[0].team >= 0) this.emit(['t', now, this.tally()]); this.emit(['z', now, this.units.map(u => u.score)]); }
    }
  }
}
/* 다른 기기(와 방장의 화면): 사건을 받아 정해진 시각까지 따라간다 */
class View extends World {
  constructor(cfg) { super(cfg); this.queue = []; this.mineSeat = -1; }
  push(list) { for (const e of list) this.queue.push(e); }
  /* 누른 즉시 보이는 내 포탄. kc = 판정 쪽 지금 시각 */
  guess(i, q, kc) {
    const u = this.units[i], w = u.it || 'ball', pow = powOf(q.p); u.rlt = this.rlOf(u); u.rl = kc + u.rlt; u.it = '';
    volley(w, u.md).forEach((off, j) => { const s = this.aimShot(u, q.a + off, pow, w, kc); s.nn = q.n * 8 + j; s.lead = Math.max(0, kc - this.k); s.lead0 = s.lead; this.addShot(s); if (!j) this.tell('shot', s, u); else s.pre = 1; });
  }
  follow(k) {
    if (k - this.k > 8 * HZ) this.k = Math.max(this.k, Math.floor(k - 8 * HZ));
    let guard = 0;
    do {
      let i = 0; while (i < this.queue.length && (this.queue[i][0] === 'r' || this.queue[i][1] <= this.k)) { const e = this.queue[i++]; this.apply(e); for (const s of this.shots) if (s.k < this.k) this.run(s); } if (i) this.queue.splice(0, i);
      if (this.k >= k) break; this.stepRest(); for (const s of this.shots) { if (s.lead > 0) s.lead = Math.max(0, s.lead - Math.max(0.08, s.lead0 / 96)); this.run(s); }
    } while (guard++ < 1200);
  }
  run(s) {
    const to = this.k + (s.lead > 0 ? s.lead : 0); let g = 0;
    while (s.k < to && !s.hold && g++ < 400) { const h = this.stepShot(s, false, true); if (h) { s.hold = this.k; if (h.k === 'gone') s.dead = 1; } else this.tell('fly', s); }
    if (s.dead) this.tell('gone', s);
  }
  sweep() { this.shots = this.shots.filter(s => !(s.dead || (s.hold && this.k - s.hold > 70))); }
}
root.KBR = { TUNE, HAZE, CURL, World, Auth, View, Moon, rng, wrap, clamp, powOf, multOf, bodyScale, HZ, DT, R0, CORE, GM, OUT, WALL, BODY_H, BODY_R, BALL_R, PIV, BARREL, D2R, TAU, RELOAD, HOP, ITEMS, BOT, CARDS, CK, DEAL, BREAK, MOONS, MK, SLOTS, offer, volley, reloadOf, hopCd, profOf, pack, unpack, CLS, VB };
if (typeof module !== 'undefined') module.exports = root.KBR;
})(typeof window !== 'undefined' ? window : globalThis);
