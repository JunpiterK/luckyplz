/* /js/opsEval.js — 상황판 '일일 평가' 계산기 (관리자 /ops/ 전용)
 *
 * 매일 06:00(KST) 기준으로 지난 28일의 방문(세션)을
 *   봇 · 운영자 · 단골 묶음 · 단체 접속 · 사람 · 판별 불가
 * 로 나누고, 최근 7일과 그 앞 7일을 비교·검정해 결론 문장까지 만든다.
 * 네트워크·DOM 을 건드리지 않는 순수 계산이다.
 *
 * 쓰는 곳: public/ops/index.html(브라우저) · scripts/ops-eval.mjs(분석용 CLI, 같은 결과)
 * 규칙 근거: 2026-12-02 첫 유입 진단 — 11-12~12-02 상황판 1,004세션 전수 분석.
 *   상황판 숫자의 34%가 봇, 15%가 한 회사망 묶음, 하루 급증의 대부분이 단체 접속 1건이었다.
 *   그래서 '사람 방문'을 따로 세지 않으면 유입이 늘었는지 판단할 수 없다.
 *
 * 입력: lp_ops_sessions 의 rows (p_f = {inc_me:true, inc_dc:true} 로 받은 것)
 *
 * v3(2026-12-06) — 게임 성적표 games(): "실제 사람이 어떤 게임을 더 하고 더 오래 하는가"를
 *   조회 수가 아니라 유효 시간·해 본 비율·다시 온 사람·편중으로 본다. 같은 날 손으로 한 분석에서
 *   윷놀이 시간의 99%가 두 집단이었고 '카톡 단체 18명'은 운영자 집 회선이었다 — 그래서
 *   운영자 주변(추정)·아는 사람 표시와 편중 지표가 들어갔다. 근거: docs/ops/OPS_FACTORS.md
 */
(function (root) {
'use strict';

const VERSION = 3;   /* 3: 게임 성적표·운영자 주변·아는 사람 — 바꾸면 /ops/ 의 저장된 평가를 다시 계산한다 */
const DAY = 864e5, KOFF = 9 * 36e5, CUT = 6 * 36e5, WINDOW = 28;

/* 클라우드·호스팅 회선. 수집 단계 dc 목록(functions/api/p.js)보다 넓다 —
   여기서는 '단일 페이지 · 15초 이하 · 플레이 없음' 일 때만 봇으로 본다(프록시 경유 사람 보호) */
const CLOUD = /naver cloud|palo alto|aceville|collyer quay|hostroyale|tencent|huawei|hetzner|digitalocean|ovh|amazon|aws|google llc|google cloud|microsoft corp|azure|guanghuan|sinnet|ntt america|nhn-net|bluevps|akamai|melbikomas|alibaba|linode|vultr|cloudflare|oracle|m247|contabo|leaseweb|choopa|scaleway|datacamp|cdn77|zenlayer|hostinger|ionos|kamatera|psychz|colocrossing|quadranet/i;

const CHANNELS = [
  /* 초대 링크(/r/CODE)는 Referrer-Policy: no-referrer 라 출처가 '직접'으로 찍힌다 — 첫 페이지로 따로 센다(2026-12-03 유입 진단) */
  { k: 'invite', n: '초대 링크', m: (s, e) => /^\/r\//.test(e || '') },
  { k: 'direct', n: '직접', m: s => s === 'direct' },
  { k: 'ai', n: 'AI 추천', m: s => /chatgpt|openai|perplexity|gemini|claude|copilot/.test(s) },
  { k: 'search', n: '검색', m: s => /^(google|naver|daum|bing|yahoo|duckduckgo|baidu|yandex|ecosia)$/.test(s) },
  { k: 'msg', n: '메신저·커뮤니티', m: s => /^(kakaotalk|kakao|line|telegram|discord|band|everytime|whatsapp)$/.test(s) },
  { k: 'social', n: '소셜', m: s => /^(facebook|instagram|x|youtube|reddit|threads|tiktok)$/.test(s) },
  { k: 'pwa', n: '홈 화면 앱', m: s => s === 'pwa' },
  { k: 'ref', n: '다른 사이트', m: () => true },
];
function channelOf(src, entry) { for (const c of CHANNELS) if (c.m(src || 'unknown', entry)) return c.k; return 'ref'; }

/* ---------- 날짜 (모두 한국 시간) ---------- */
const kday = ms => new Date(ms + KOFF).toISOString().slice(0, 10);
const dayStart = d => Date.parse(d + 'T00:00:00+09:00');
const addDays = (d, n) => kday(dayStart(d) + n * DAY);
const khour = ms => new Date(ms + KOFF).getUTCHours();
/** now 이전의 가장 최근 06:00(KST) 시각(ms) */
function asOfFor(now) { let t = dayStart(kday(now)) + CUT; if (now < t) t -= DAY; return t; }
/** 평가일(06:00 이 있는 날) 기준으로 받아 올 범위 — 그 전날까지 28일 */
function fetchRange(evalDate) {
  return { from: new Date(dayStart(addDays(evalDate, -WINDOW))).toISOString(), to: new Date(dayStart(evalDate)).toISOString() };
}

/* ---------- 통계 ---------- */
function erf(x) { /* Abramowitz-Stegun 7.1.26 */
  const s = x < 0 ? -1 : 1; x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
const pnorm2 = z => 1 - erf(Math.abs(z) / Math.SQRT2);   /* 양측 p */
/** Mann-Kendall 추세 검정(동점 보정, 정규 근사). n<8 이면 null */
function mannKendall(x) {
  const n = x.length; if (n < 8) return null;
  let S = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) S += Math.sign(x[j] - x[i]);
  const ties = {}; x.forEach(v => { ties[v] = (ties[v] || 0) + 1; });
  let tv = 0; Object.values(ties).forEach(t => { if (t > 1) tv += t * (t - 1) * (2 * t + 5); });
  const v = (n * (n - 1) * (2 * n + 5) - tv) / 18;
  const z = v > 0 ? (S > 0 ? (S - 1) / Math.sqrt(v) : S < 0 ? (S + 1) / Math.sqrt(v) : 0) : 0;
  return { S, z, p: pnorm2(z), tau: S / (n * (n - 1) / 2) };
}
/** 두 묶음 평균 차이의 정확 순열검정(양측). 한쪽이 3일 미만이면 null */
function permP(a, b) {
  if (a.length < 3 || b.length < 3) return null;
  const all = a.concat(b), n = all.length, k = b.length, tot = all.reduce((x, y) => x + y, 0);
  const diff = sb => Math.abs(sb / k - (tot - sb) / (n - k));
  const obs = diff(b.reduce((x, y) => x + y, 0)) - 1e-9;
  let hit = 0, cnt = 0;
  (function rec(start, left, sum) {
    if (!left) { cnt++; if (diff(sum) >= obs) hit++; return; }
    for (let i = start; i <= n - left; i++) rec(i + 1, left - 1, sum + all[i]);
  })(0, k, 0);
  return hit / cnt;
}
/** 로그 선형 기울기 → 하루 변화율 */
function dailyRate(x) {
  const n = x.length; if (n < 8) return null;
  const y = x.map(v => Math.log(v + 1)), mx = (n - 1) / 2, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0; y.forEach((v, i) => { sxy += (i - mx) * (v - my); sxx += (i - mx) * (i - mx); });
  return Math.exp(sxy / sxx) - 1;
}
/** 두 비율 차이 z 검정(양측) */
function propP(x1, n1, x2, n2) {
  if (n1 < 5 || n2 < 5) return null;
  const p = (x1 + x2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se ? pnorm2((x2 / n2 - x1 / n1) / se) : null;
}
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
function median(a) { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

/** 판정: 유의(p<0.05) / 경계(p<0.15) / 변화 없음 */
function verdict(p, up) {
  if (p == null) return { k: 'na', t: '판단 보류' };
  if (p < 0.05) return up ? { k: 'up', t: '늘었음' } : { k: 'down', t: '줄었음' };
  if (p < 0.15) return up ? { k: 'maybe-up', t: '늘어난 듯 · 아직 불확실' } : { k: 'maybe-down', t: '줄어든 듯 · 아직 불확실' };
  return { k: 'flat', t: '변화 없음' };
}

/* ---------- 세션 정리 ---------- */
function prep(r) {
  const t = Date.parse(r.t0), pv = r.pv || [], ev = r.ev || [];
  /* 페이지뷰 상세(초 단위). w·a·i·f 는 2026-12 행동 신호 — 없던 때의 행은 null */
  const sec = v => (v == null ? null : v / 1000);
  const P = pv.map(p => ({ p: p.p || '', t: Date.parse(p.t) || t, d: (p.d || 0) / 1000, w: sec(p.w), a: sec(p.a), i: p.i == null ? null : +p.i, f: sec(p.f), r: p.r == null ? null : +p.r, rm: p.rm || '' }));
  const sig = P.some(p => p.i != null);
  return {
    sid: r.sid, vid: r.vid, t, day: kday(t), hour: khour(t),
    dur: Math.round((r.dur || 0) / 100) / 10, pages: r.pages || pv.length || 1,
    plays: ev.filter(e => e.n === 'game_end').length,
    games: ev.filter(e => e.n === 'game_end' && e.g && e.g !== '-').map(e => e.g),
    npath: new Set(pv.map(p => p.p)).size || 1, entry: (pv[0] && pv[0].p) || '',
    asorg: r.asorg || '', country: r.country || '??', city: r.city || '', dev: r.dev || '',
    src: r.src || 'unknown', ref: r.ref || '', vn: r.vn || 1,
    me: !!r.me || pv.some(p => /^\/ops(\/|$)/.test(p.p || '')), dc: !!r.dc,
    nw: !!r.nw, br: r.br || '', os: r.os || '', inapp: r.inapp || '',
    pv: P, ev: ev.map(e => ({ n: e.n, g: e.g && e.g !== '-' ? e.g : '', t: Date.parse(e.t) || t })),
    sig, inp: sig ? P.reduce((a, p) => a + (p.i || 0), 0) : null,
  };
}

/* 분류 — 위에서부터 처음 맞는 규칙 */
function classify(S) {
  const meVids = new Set(S.filter(s => s.me).map(s => s.vid));
  const zByVid = {};
  S.forEach(s => {
    /* 초대 링크(/r/CODE)는 로비가 게임으로 자동으로 넘겨 페이지가 2장이 된다. 그 한 장은 사람 행동의 증거가 아니다
       (2026-12-03 facebook 미리보기 0초 2장짜리가 '사람'으로 잡혔다) */
    s.pg = s.pages - (/^\/r\//.test(s.entry) && s.pages > 1 ? 1 : 0);
    s.Z = s.dur <= 1 && s.pg === 1 && s.plays === 0;
    s.cloud = !!s.asorg && CLOUD.test(s.asorg);
    if (s.Z) zByVid[s.vid] = (zByVid[s.vid] || 0) + 1;
  });
  /* 0초 단일 페이지가 같은 나라에서 ±30분 안에 몰린 수 */
  const zs = S.filter(s => s.Z && !s.dc && !s.me).sort((a, b) => a.t - b.t);
  const byC = {}; zs.forEach(s => (byC[s.country] = byC[s.country] || []).push(s));
  S.forEach(s => {
    s.burst = 0; if (!s.Z) return;
    for (const o of byC[s.country] || []) if (o !== s && Math.abs(o.t - s.t) <= 18e5) s.burst++;
  });
  S.forEach(s => {
    const vz = zByVid[s.vid] || 0;
    let c, w;
    if (s.me || meVids.has(s.vid)) { c = 'me'; w = '운영자 기기'; }
    else if (s.dc) { c = 'bot'; w = '데이터센터 IP'; }
    else if (s.cloud && s.pg === 1 && s.plays === 0 && s.dur <= 15) { c = 'bot'; w = '클라우드 회선 · 무반응'; }
    else if (s.Z && vz >= 5) { c = 'bot'; w = '같은 기기 0초 반복'; }
    else if (s.Z && s.burst >= 3) { c = 'bot'; w = '0초 방문 몰림'; }
    else if (s.dur < 3 && s.pages >= 2 && s.npath === 1 && s.plays === 0) { c = 'bot'; w = '새로고침 반복'; }
    else if (s.cloud || vz >= 5 || s.Z) { c = 'uncertain'; w = '판별 근거 없음'; }
    /* 조작 신호(inp)는 여기서 쓰지 않는다 — 신호가 생긴 날부터 '사람'이 계단처럼 늘어 28일 추세가 거짓으로 '늘었음'이 된다 */
    else if (s.dur >= 10 || s.pg >= 2 || s.plays > 0) { c = 'human'; w = '사람 행동'; }
    else { c = 'uncertain'; w = '10초 미만 이탈'; }
    s.cls = c; s.why = w;
  });
}

/* 단골 묶음: 같은 회선에서 여러 명이 같은 시각에 반복해서 오는 집단(회사·학교망 등).
   조건 — 방문자 5명+, 그중 2일 이상 온 사람 4명+, PC 80%+, 방문의 절반 이상이
   다른 2명 이상과 15분 안에 함께 시작, 그런 날이 3일+ */
function findCohorts(S) {
  const by = {};
  S.filter(s => (s.cls === 'human' || s.cls === 'uncertain') && s.asorg && !s.near).forEach(s => (by[s.asorg] = by[s.asorg] || []).push(s));
  const out = [];
  Object.keys(by).forEach(org => {
    const g = by[org].sort((a, b) => a.t - b.t), vids = new Set(g.map(s => s.vid));
    if (vids.size < 5) return;
    const vd = {}; g.forEach(s => (vd[s.vid] = vd[s.vid] || new Set()).add(s.day));
    if (Object.values(vd).filter(d => d.size >= 2).length < 4) return;
    if (g.filter(s => s.dev === 'desktop').length / g.length < 0.8) return;
    const syncDays = new Set(); let synced = 0;
    g.forEach(s => {
      const o = new Set();
      for (const x of g) { if (x.t - s.t > 9e5) break; if (s.t - x.t <= 9e5 && x.vid !== s.vid) o.add(x.vid); }
      if (o.size >= 2) { synced++; syncDays.add(s.day); }
    });
    if (synced / g.length < 0.5 || syncDays.size < 3) return;
    g.forEach(s => { s.cohort = org; });
    out.push(org);
  });
  return out;
}

/* 단체 접속: 같은 나라 · 같은 첫 페이지로 1시간 안에 8명+ 이 몰리고,
   그 1시간이 그날 그 조합 방문의 절반 이상인 경우(QR·단톡방 공유 등 일회성) */
function findEvents(S) {
  const by = {};
  S.filter(s => (s.cls === 'human' || s.cls === 'uncertain') && !s.cohort && !s.near && !s.known).forEach(s => {
    const k = s.country + '|' + s.entry; (by[k] = by[k] || []).push(s);
  });
  Object.values(by).forEach(g => {
    g.sort((a, b) => a.t - b.t);
    const perDay = {}; g.forEach(s => { perDay[s.day] = (perDay[s.day] || 0) + 1; });
    for (let i = 0, j = 0; i < g.length; i++) {
      if (j < i) j = i;
      while (j + 1 < g.length && g[j + 1].t - g[i].t <= 36e5) j++;
      const win = g.slice(i, j + 1), v = new Set(win.map(s => s.vid)).size;
      if (v >= 8 && win.length >= perDay[g[i].day] * 0.5) win.forEach(s => { s.event = true; });
    }
  });
  /* 이어진 표시를 행사 하나로 묶는다 */
  const ev = S.filter(s => s.event).sort((a, b) => (a.country + a.entry).localeCompare(b.country + b.entry) || a.t - b.t);
  const out = []; let cur = null;
  ev.forEach(s => {
    if (cur && cur.country === s.country && cur.entry === s.entry && s.t - cur.t1 <= 36e5) { cur.list.push(s); cur.t1 = s.t; }
    else { cur = { country: s.country, entry: s.entry, t0: s.t, t1: s.t, list: [s] }; out.push(cur); }
  });
  return out.map(e => {
    const id = e.t0 + '|' + e.country + '|' + e.entry; e.list.forEach(s => { s.eventId = id; });
    const src = {}; e.list.forEach(s => { const k = s.ref || s.src; src[k] = (src[k] || 0) + 1; });
    return { day: kday(e.t0), t0: e.t0, t1: e.t1, country: e.country, entry: e.entry,
      vids: new Set(e.list.map(s => s.vid)).size, sessions: e.list.length,
      people: e.list.filter(s => s.cls === 'human').length, plays: e.list.reduce((a, s) => a + s.plays, 0),
      src: Object.entries(src).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]) };
  }).sort((a, b) => a.t0 - b.t0);
}

/* ---------- 표시(tags) · 운영자 주변 ----------
   tags: [{kind:'vid'|'org', key, tag:'me'|'known'|'ok'}] — 운영자가 상황판에서 붙인 표시.
     me    내 기기(운영자 표시 기기와 같게 뺀다)      known 아는 사람(지인·동료 — 따로 센다)
     ok    모르는 사람 맞음('운영자 주변' 추정을 푼다) */
function applyTags(S, tags) {
  const T = { vid: {}, org: {} };
  (tags || []).forEach(t => { if (t && T[t.kind] && t.key) T[t.kind][t.key] = t.tag; });
  S.forEach(s => {
    const v = T.vid[s.vid], o = s.asorg ? T.org[s.asorg] : null;
    if (v === 'me' || o === 'me') s.me = true;
    if (v === 'known' || o === 'known') s.known = true;
    if (v === 'ok') s.okTag = true;
  });
}
/* 운영자 주변(추정): 운영자 표시 기기가 PC 로 여러 번 쓴 회선(통신사+도시)에서 온 다른 방문.
   그 회선 방문의 40% 이상이 운영자 것일 때만 — 대도시 통신사 전체를 운영자 주변으로 몰지 않는다.
   2026-12-02 '카톡 단체 접속 18명'이 전부 운영자 PC 와 같은 유선 회선의 폰·맥이었다 */
function findNear(S) {
  const key = s => (s.asorg && s.city ? s.asorg + '|' + s.city : '');
  const me = {}, oth = {};
  S.forEach(s => {
    const k = key(s); if (!k) return;
    if (s.cls === 'me') { const o = me[k] || (me[k] = { n: 0, pc: 0 }); o.n++; if (s.dev === 'desktop') o.pc++; }
    else if (s.cls !== 'bot') oth[k] = (oth[k] || 0) + 1;
  });
  /* PC 방문이 절반 이상인 회선만(집·사무실 유선). 휴대전화 통신망은 도시 표시가 그때그때 달라 '같은 회선'이 아니다 */
  const nets = Object.keys(me).filter(k => me[k].pc >= 3 && me[k].n >= 5 && me[k].pc / me[k].n >= 0.5 && me[k].n / (me[k].n + (oth[k] || 0)) >= 0.4);
  const set = new Set(nets), meDays = {};
  S.forEach(s => { if (s.cls === 'me' && set.has(key(s))) (meDays[key(s)] = meDays[key(s)] || new Set()).add(s.day); });
  S.forEach(s => {
    if (s.cls === 'me' || s.cls === 'bot' || s.okTag || s.known || !set.has(key(s))) return;   /* 사람이 붙인 표시가 추정보다 앞선다 */
    const d = meDays[key(s)];   /* 운영자가 그 회선에 있던 날과 그 앞뒤 하루만 */
    if (d && (d.has(s.day) || d.has(addDays(s.day, -1)) || d.has(addDays(s.day, 1)))) s.near = true;
  });
  return nets;
}

function group(s) {
  if (s.cls === 'me') return 'me';
  if (s.cls === 'bot') return 'bot';
  if (s.known) return 'known';
  if (s.near) return 'near';
  if (s.cohort) return 'cohort';
  if (s.event) return 'event';
  return s.cls === 'human' ? 'human' : 'unsure';
}
/** 분류 한 번에: 표시 적용 → 봇·사람 → 운영자 주변 → 단골 묶음 → 단체 접속 → 묶음 이름표 */
function pipeline(S, tags) {
  applyTags(S, tags);
  classify(S);
  const nets = findNear(S), cohorts = findCohorts(S), events = findEvents(S);
  S.forEach(s => { s.grp = group(s); });
  return { nets, cohorts, events };
}

const fx1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
function cmp(series, days, recent, prev) {
  const a = prev.map(d => series[d] || 0), b = recent.map(d => series[d] || 0);
  const all = days.map(d => series[d] || 0), p = permP(a, b), ma = mean(a), mb = mean(b);
  const mk = mannKendall(all), rate = dailyRate(all);
  return { prev: ma, recent: mb, ratio: ma ? mb / ma : null, p, v: verdict(p, mb >= ma),
    mk: mk && { p: mk.p, tau: mk.tau }, rate, tv: mk ? verdict(mk.p, mk.S >= 0) : verdict(null) };
}

/**
 * evaluate(rows, {now?, evalDate?})
 * evalDate(YYYY-MM-DD) 를 주면 그날 06:00 기준, 없으면 now 직전 06:00 기준.
 */
function evaluate(rows, opt) {
  opt = opt || {};
  const evalDate = opt.evalDate || kday(asOfFor(opt.now || Date.now()));
  const end = evalDate, start = addDays(end, -WINDOW);
  const S = rows.map(prep).filter(s => s.day >= start && s.day < end);
  const { cohorts, events } = pipeline(S, opt.tags);

  /* 평가에 쓰는 날: 수집이 이 28일 안에서 시작됐으면 그 첫날(하루 일부)과 그 전은 뺀다 */
  const firstDay = S.length ? S.reduce((m, s) => s.day < m ? s.day : m, '9999') : end;
  const days = [];
  for (let d = start; d < end; d = addDays(d, 1)) if (firstDay === start || d > firstDay) days.push(d);
  const recent = days.slice(-7), prev = days.slice(-14, -7);
  const yday = days[days.length - 1];

  /* 일별 집계 — 상황판 숫자 = 운영자·데이터센터를 뺀 방문(상황판 기본값과 같다) */
  const Z = () => Object.fromEntries(days.map(d => [d, 0]));
  const D = { board: Z(), bot: Z(), cohort: Z(), event: Z(), human: Z(), unsure: Z(), near: Z(), known: Z(), dcBot: Z(),
    people: Z(), core: Z(), peopleVid: {}, playsOther: Z(), playsCohort: Z() };
  const inDays = new Set(days);
  S.forEach(s => {
    if (!inDays.has(s.day) || s.grp === 'me') return;
    if (s.dc) { D.dcBot[s.day]++; return; }
    D.board[s.day]++; D[s.grp][s.day]++;
    if (s.cls === 'human' && !s.cohort && !s.near && !s.known) { D.people[s.day]++; (D.peopleVid[s.day] = D.peopleVid[s.day] || new Set()).add(s.vid); }
    if (s.grp === 'human') D.core[s.day]++;
    if (s.cohort) D.playsCohort[s.day] += s.plays; else if (s.grp !== 'bot') D.playsOther[s.day] += s.plays;
  });
  const vidCount = Object.fromEntries(days.map(d => [d, D.peopleVid[d] ? D.peopleVid[d].size : 0]));

  const C = {
    board: cmp(D.board, days, recent, prev),
    people: cmp(D.people, days, recent, prev),
    core: cmp(D.core, days, recent, prev),
    visitors: cmp(vidCount, days, recent, prev),
    plays: cmp(D.playsOther, days, recent, prev),
  };
  const sumIn = (o, ds) => ds.reduce((a, d) => a + (o[d] || 0), 0);
  const botShare = ds => { const b = sumIn(D.board, ds); return b ? sumIn(D.bot, ds) / b : 0; };

  /* 경로(사람 방문, 묶음 제외) */
  const inR = new Set(recent), inP = new Set(prev);
  const peopleS = S.filter(s => s.cls === 'human' && !s.cohort && !s.near && !s.known && inDays.has(s.day));
  const chan = CHANNELS.map(c => ({ k: c.k, n: c.n, prev: 0, recent: 0 }));
  const ci = Object.fromEntries(chan.map((c, i) => [c.k, i]));
  peopleS.forEach(s => { const c = chan[ci[channelOf(s.src, s.entry)]]; if (inR.has(s.day)) c.recent++; else if (inP.has(s.day)) c.prev++; });
  const oldRefs = new Set(peopleS.filter(s => !inR.has(s.day) && s.ref).map(s => s.ref));
  const newRefs = {}; peopleS.filter(s => inR.has(s.day) && s.ref && !oldRefs.has(s.ref)).forEach(s => { newRefs[s.ref] = (newRefs[s.ref] || 0) + 1; });

  /* 질(사람 방문, 단체·묶음 제외) */
  const q = ds => { const L = S.filter(s => s.grp === 'human' && ds.has(s.day));
    return { n: L.length, played: L.filter(s => s.plays > 0).length, med: median(L.map(s => s.dur)), pages: mean(L.map(s => s.pages)) }; };
  const qR = q(inR), qP = q(inP);
  const quality = { prev: qP, recent: qR, playP: propP(qP.played, qP.n, qR.played, qR.n) };

  /* 재방문: 최근 7일 사람 방문자 중 전에 온 적 있는 사람 */
  const firstSeen = {};
  S.filter(s => s.grp !== 'bot' && s.grp !== 'me').forEach(s => { if (!firstSeen[s.vid] || s.day < firstSeen[s.vid]) firstSeen[s.vid] = s.day; });
  const rv = {}; peopleS.filter(s => inR.has(s.day)).forEach(s => { rv[s.vid] = rv[s.vid] || s.vn > 1 || firstSeen[s.vid] < recent[0]; });
  const multi = {}; peopleS.forEach(s => (multi[s.vid] = multi[s.vid] || new Set()).add(s.day));
  const returning = { recentVids: Object.keys(rv).length, returning: Object.values(rv).filter(Boolean).length,
    windowVids: Object.keys(multi).length, multiDay: Object.values(multi).filter(d => d.size >= 2).length };

  /* 묶음 · 단체 접속 요약 */
  const cohortInfo = cohorts.map(org => {
    const L = S.filter(s => s.cohort === org && inDays.has(s.day)), R = L.filter(s => inR.has(s.day));
    const g = {}; R.forEach(s => s.games.forEach(x => { g[x] = (g[x] || 0) + 1; }));
    const hrs = L.map(s => s.hour).sort((a, b) => a - b);
    const cities = {}; L.forEach(s => { if (s.city) cities[s.city] = (cities[s.city] || 0) + 1; });
    return { org, vids: new Set(L.map(s => s.vid)).size, days: new Set(L.map(s => s.day)).size, sessions: L.length,
      recentSessions: R.length, recentPlays: R.reduce((a, s) => a + s.plays, 0),
      games: Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]),
      hours: hrs.length ? [hrs[Math.floor(hrs.length * 0.1)], hrs[Math.floor(hrs.length * 0.9)]] : null,
      cities: Object.entries(cities).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]) };
  });
  const evList = events.filter(e => inDays.has(e.day));

  /* 어제가 평소와 달랐나(앞 14일 중앙값 대비) */
  const anomalies = [];
  if (yday && days.length >= 8) {
    const base = days.slice(-15, -1);
    const chk = (key, name, min) => {
      const med = median(base.map(d => D[key][d] || 0)), v = D[key][yday] || 0;
      if (v >= Math.max(2 * med, med + min)) {
        const ys = S.filter(s => s.day === yday && s.grp !== 'me' && !s.dc && (key === 'board' || (s.cls === 'human' && !s.cohort && !s.near && !s.known)));
        const top = (f) => { const o = {}; ys.forEach(s => { const k = f(s); if (k) o[k] = (o[k] || 0) + 1; }); return Object.entries(o).sort((a, b) => b[1] - a[1])[0]; };
        anomalies.push({ key, name, day: yday, v, med, parts: { bot: D.bot[yday], cohort: D.cohort[yday], event: D.event[yday], human: D.human[yday], unsure: D.unsure[yday] },
          country: top(s => s.country), src: top(s => s.ref || s.src), org: key === 'board' ? top(s => s.grp === 'bot' ? s.asorg : '') : null });
      }
    };
    chk('board', '상황판 방문', 15); chk('people', '사람 방문', 8);
  }

  /* ---------- 결론 문장 ---------- */
  const lines = [];
  const pfx = p => p == null ? '' : ` · p=${p < 0.001 ? '<0.001' : p.toFixed(p < 0.1 ? 3 : 2)}`;
  const span = `앞 7일 → 최근 7일 하루 평균`;
  lines.push({ k: C.board.v.k, t: `상황판 숫자 ${fx1(C.board.prev)} → ${fx1(C.board.recent)}건`, s: C.board.v.t + pfx(C.board.p) });
  lines.push({ k: C.people.v.k, t: `사람 방문 ${fx1(C.people.prev)} → ${fx1(C.people.recent)}건`, s: C.people.v.t + pfx(C.people.p) });
  const evRecentPrev = evList.filter(e => inR.has(e.day) || inP.has(e.day));
  if (evRecentPrev.length) lines.push({ k: C.core.v.k, t: `단체 접속 ${evRecentPrev.length}건 빼면 ${fx1(C.core.prev)} → ${fx1(C.core.recent)}건`, s: C.core.v.t + pfx(C.core.p) });
  const bsP = botShare(prev), bsR = botShare(recent);
  lines.push({ k: 'info', t: `상황판 숫자 중 봇 ${Math.round(bsP * 100)}% → ${Math.round(bsR * 100)}%`, s: `서버 IP 로 이미 뺀 것 하루 ${fx1(mean(recent.map(d => D.dcBot[d])))}건 별도` });
  const pr = sumIn(D.playsOther, recent), pc = sumIn(D.playsCohort, recent);
  if (cohortInfo.length) lines.push({ k: 'info', t: `단골 묶음 ${cohortInfo.length}곳이 최근 7일 플레이 ${pr + pc}판 중 ${pc}판`, s: `묶음 빼고 플레이 하루 ${fx1(C.plays.prev)} → ${fx1(C.plays.recent)}판 · ${C.plays.v.t}` });
  else lines.push({ k: C.plays.v.k, t: `게임 플레이 ${fx1(C.plays.prev)} → ${fx1(C.plays.recent)}판`, s: C.plays.v.t + pfx(C.plays.p) });
  if (C.core.mk) lines.push({ k: C.core.tv.k, t: `${days.length}일 추세(사람, 단체·묶음 제외) 하루 ${C.core.rate >= 0 ? '+' : ''}${Math.round(C.core.rate * 1000) / 10}%`, s: C.core.tv.t + pfx(C.core.mk.p) });
  anomalies.forEach(a => lines.push({ k: 'warn', t: `어제 ${a.name} ${a.v}건 — 평소(${fx1(a.med)}건)의 ${fx1(a.med ? a.v / a.med : a.v)}배`,
    s: `봇 ${a.parts.bot} · 묶음 ${a.parts.cohort} · 단체 ${a.parts.event} · 사람 ${a.parts.human}` + (a.country ? ` · 최다 ${a.country[0]}` : '') }));

  /* 총평 한 줄 */
  const up = k => k === 'up', dn = k => k === 'down';
  let summary;
  if (days.length < 10) summary = `아직 ${days.length}일치라 판단하기 이릅니다. 10일 이상 쌓이면 추세를 판정합니다.`;
  else if (up(C.core.v.k) || (up(C.people.v.k) && !evRecentPrev.length)) summary = '사람 방문이 늘고 있습니다.';
  else if (up(C.people.v.k)) summary = '사람 방문이 늘었지만 단체 접속 몫이 큽니다. 빼고 보면 아직 확실하지 않습니다.';
  else if (dn(C.core.v.k) || dn(C.people.v.k)) summary = '사람 방문이 줄었습니다.';
  else if (up(C.board.v.k)) summary = '상황판 숫자는 늘었지만 사람 방문은 그대로입니다.';
  else if (C.core.v.k === 'maybe-up' || C.people.v.k === 'maybe-up') summary = '사람 방문이 조금 늘어난 듯하지만 아직 확정할 수 없습니다.';
  else summary = '큰 변화는 없습니다.';

  return {
    ver: VERSION, evalDate, asOf: dayStart(evalDate) + CUT, days, recent, prev, summary, lines, span,
    daily: { board: D.board, bot: D.bot, cohort: D.cohort, event: D.event, human: D.human, unsure: D.unsure, near: D.near, known: D.known, dcBot: D.dcBot,
      people: D.people, core: D.core, visitors: vidCount, playsOther: D.playsOther, playsCohort: D.playsCohort },
    cmp: C, botShare: { prev: bsP, recent: bsR }, channels: chan, newRefs: Object.entries(newRefs).sort((a, b) => b[1] - a[1]),
    quality, returning, cohorts: cohortInfo, events: evList, anomalies,
    counts: S.reduce((o, s) => { o[s.grp] = (o[s.grp] || 0) + 1; return o; }, {}),
    sessions: S.length,
  };
}

/* =====================================================================
 * 게임 성적표 · 행동 지표 (v3)
 *
 * 질문: "실제 사람이 어떤 게임을 더 하고, 더 오래 하고, 다시 오는가"
 * 원칙(2026-12-06 28일치 전수로 확인한 것):
 *  - 머문 시간 합계는 순위로 못 쓴다. 한 회사망 18명이 윷놀이 시간의 76%였고, 반으로 나눠 다시 세면
 *    1위가 39%만 같았다. 집단(단골 묶음·단체 접속)을 1단위로 접은 '독립 단위 수'는 상관 0.90 으로 안정적이다
 *  - 순위는 조회 수도 '연' 단위도 아니고 '해 본' 단위 수다. 시작 이벤트는 12종에만 있으므로 조작 신호(2026-12 수집 시작)와
 *    유효 시간으로 판정하고, 신호가 없던 때의 행은 머문 시간으로 추정한다(est)
 *  - 표본이 작다. 비율에는 90% 구간을 붙이고 단위 15 미만은 순위에서 뺀다
 * ===================================================================== */
const LANDING = (function () {
  const m = { roulette: ['wheel-spinner', 'es/ruleta', 'pt/roleta', 'ja/roulette'], team: ['team-generator', 'es/sorteo-equipos', 'pt/sorteio-times', 'ja/team-generator'],
    dice: ['dice-roller', 'es/tirar-dados', 'pt/rolar-dados', 'ja/saikoro'], bingo: ['bingo-caller', 'es/bingo', 'pt/bingo', 'ja/bingo'],
    'car-racing': ['race-picker', 'es/carrera-aleatoria', 'pt/corrida-aleatoria', 'ja/random-race'], ladder: ['ladder-draw', 'es/escalera', 'pt/escada', 'ja/amidakuji'] };
  const o = {}; Object.keys(m).forEach(g => m[g].forEach(p => { o['/' + p + '/'] = g; })); return o;
})();
/** 경로 → {g, landing} (게임 본체 /games/<id>/ 또는 그 게임을 iframe 으로 넣은 랜딩). 게임이 아니면 null */
function gameOf(path) {
  const m = /^\/games\/([a-z0-9-]+)\//.exec(path || '');
  if (m) return { g: m[1], landing: false };
  const g = LANDING[path || ''];
  return g ? { g, landing: true } : null;
}
const LEGACY_CAP = 600;   /* 조작 신호가 없던 페이지뷰: 머문 시간을 유효 시간으로 치되 한 장에 10분까지 */
const ENGAGE_SEC = 60;    /* 해 본 것으로 치는 유효 시간(시작 이벤트·조작 신호가 없을 때의 기준) */
const GRADE = [15, 30];   /* 단위 15 미만 '표본 부족'(순위 제외) · 30 미만 '참고' */
const AUD = {
  units: ['human', 'event', 'cohort'],                    /* 기본 — 집단은 1단위로 접는다 */
  solo: ['human'],                                        /* 한 명씩 스스로 온 사람만 */
  wide: ['human', 'event', 'cohort', 'known', 'near'],    /* 아는 사람·운영자 주변까지 */
  plus: ['human', 'event', 'cohort', 'unsure'],           /* 판별 불가를 사람으로 쳤을 때(민감도) */
};
/** 비율의 윌슨 구간(기본 90%) → {x, n, p, lo, hi} */
function wilson(x, n, z) {
  if (!n) return { x: 0, n: 0, p: null, lo: null, hi: null };
  z = z || 1.645; const p = x / n, d = 1 + z * z / n, c = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return { x, n, p, lo: Math.max(0, (c - w) / d), hi: Math.min(1, (c + w) / d) };
}
const unitOf = s => (s.cohort ? 'c:' + s.cohort : s.event && s.eventId ? 'e:' + s.eventId : 'v:' + s.vid);
/* FNV-1a 뒤에 섞기(fmix32). 섞지 않으면 최하위 비트가 '홀수 글자 수의 홀짝'뿐이라 반분이 두 가지로만 나온다 */
function hash32(str) {
  let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}

/** 한 세션이 게임마다 무엇을 했나 */
function sessGames(s) {
  if (s._g) return s._g;
  const G = {}, hop = /^\/r\//.test(s.entry) ? 1 : 0;
  s.pv.forEach((p, i) => {
    const k = gameOf(p.p); if (!k) return;
    const o = G[k.g] || (G[k.g] = { g: k.g, t: p.t, d: 0, w: 0, est: 0, a: 0, i: 0, rd: 0, sig: false, f: null, first: false, landing: false, start: 0, end: 0, duel: 0, share: 0 });
    o.d += p.d;
    if (p.i != null) { const w = p.w == null ? Math.min(p.d, LEGACY_CAP) : p.d > 0 ? Math.min(p.w, p.d) : p.w;
      o.sig = true; o.w += w; o.a += Math.min(p.a || 0, w); o.i += p.i; o.rd += p.r || 0; if (o.f == null && p.f != null) o.f = p.f; }
    else { const e = Math.min(p.d, LEGACY_CAP); o.w += e; o.est += e; }
    if (i <= hop) o.first = true;
    if (k.landing) o.landing = true;
  });
  s.ev.forEach(e => {
    const o = e.g && G[e.g]; if (!o) return;
    if (e.n === 'game_start') o.start++; else if (e.n === 'game_end') o.end++;
    else if (e.n === 'duel_start' || e.n === 'duel_rematch') o.duel++; else if (e.n === 'share_click') o.share++;
  });
  Object.values(G).forEach(o => {
    const evPlays = Math.max(o.start, o.end, o.duel ? 1 : 0);
    o.played = evPlays > 0 || (o.sig ? (o.i >= 3 && o.w >= 20) : o.w >= ENGAGE_SEC);
    o.plays = evPlays || (o.played ? Math.max(1, o.sig ? o.rd : 1) : 0);
    o.basis = evPlays ? 'ev' : o.sig ? 'inp' : 'est';
  });
  return (s._g = G);
}

/** 한 관객 정의(grp 목록)에 대한 게임 표 */
function gameTable(S, grps, ctx) {
  const inG = new Set(grps), L = S.filter(s => inG.has(s.grp));
  const A = {};
  const get = g => A[g] || (A[g] = { g, units: new Map(), sess: 0, playedSess: 0, replaySess: 0, basis: { ev: 0, inp: 0, est: 0 }, sum: {}, est: 0, w: 0, a: 0, sigW: 0,
    starts: 0, ends: 0, duels: 0, shares: 0, kr: 0, mob: 0, entry: 0, src: {}, fi: [], sigSess: 0, noTouch: 0, rdSess: 0, rdMulti: 0, marks: [] });
  L.forEach(s => {
    const G = sessGames(s), uid = unitOf(s);
    Object.values(G).forEach(o => {
      const a = get(o.g);
      let u = a.units.get(uid);
      if (!u) a.units.set(uid, u = { id: uid, kind: uid[0], mem: new Map(), days: new Set(), played: false, total: 0 });
      u.mem.set(s.vid, (u.mem.get(s.vid) || 0) + o.w); u.total += o.w;
      if (o.played) { u.played = true; u.days.add(s.day); }
      a.sess++; a.w += o.w; a.est += o.est; a.sum[s.grp] = (a.sum[s.grp] || 0) + o.w;
      if (o.sig) { a.sigW += o.w; a.a += o.a; a.sigSess++; if (!o.i) a.noTouch++; if (o.first && o.f != null) a.fi.push(o.f); if (o.played) { a.rdSess++; if (o.rd >= 2) a.rdMulti++; } }
      if (o.played) { a.playedSess++; a.basis[o.basis]++; if (o.plays >= 2) a.replaySess++; }
      a.starts += o.start; a.ends += o.end; a.duels += o.duel; a.shares += o.share;
      if (s.country === 'KR') a.kr++; if (s.dev === 'mobile') a.mob++; if (o.first) a.entry++;
      const c = channelOf(s.src, s.entry); a.src[c] = (a.src[c] || 0) + 1;
      a.marks.push([o.t, s.vid, s.day]);
    });
  });
  const inR = new Set(ctx.recent), inP = new Set(ctx.prev);
  const rows = Object.values(A).map(a => {
    const U = [...a.units.values()];
    U.forEach(u => { u.time = u.kind === 'v' ? u.total : median([...u.mem.values()]); u.eng = u.played; });
    const E = U.filter(u => u.eng), tot = a.w || 1;
    const shares = U.map(u => u.total / tot).sort((x, y) => y - x);
    const topU = U.slice().sort((x, y) => y.total - x.total)[0];
    const top = shares[0] || 0, eff = shares.length ? 1 / shares.reduce((x, y) => x + y * y, 0) : 0;
    const people = new Set(); U.forEach(u => u.mem.forEach((_, v) => people.add(v)));
    /* 같이 한 규모: 15분 안에 그 게임을 연 서로 다른 방문자 수의 최대 */
    const M = a.marks.sort((x, y) => x[0] - y[0]); let coMax = 0; const coDays = new Set();
    for (let i = 0, j = 0; i < M.length; i++) { while (M[i][0] - M[j][0] > 9e5) j++; const v = new Set(M.slice(j, i + 1).map(m => m[1])).size; if (v > coMax) coMax = v; if (v >= 2) coDays.add(M[i][2]); }
    const dayU = ds => U.filter(u => u.eng && [...u.days].some(d => ds.has(d))).length;
    const hands = a.sigW >= 300 ? a.a / a.sigW : null;
    const instr = !!ctx.instr[a.g];
    return {
      g: a.g, e: E.length, u: U.length, people: people.size, groups: U.filter(u => u.kind !== 'v').map(u => ({ kind: u.kind === 'c' ? 'cohort' : 'event', n: u.mem.size, days: u.days.size, name: u.id.slice(2), share: Math.round(u.total / tot * 100) })),
      eng: wilson(E.length, U.length), tMed: Math.round(median(E.map(u => u.time))), u5: U.filter(u => u.time >= 300).length,
      ret: U.filter(u => u.days.size >= 2).length, ret3: U.filter(u => u.days.size >= 3).length,
      top: Math.round(top * 100), topKind: topU ? (topU.kind === 'v' ? 'person' : topU.kind === 'c' ? 'cohort' : 'event') : '', eff: Math.round(eff * 10) / 10,
      flag: U.length >= 3 && top >= 0.5 ? (topU.kind === 'v' ? 'person' : 'place') : '',
      min: Math.round(a.w / 60), sum: Object.fromEntries(Object.entries(a.sum).map(([k, v]) => [k, Math.round(v / 60)])), estShare: a.w ? Math.round(a.est / a.w * 100) : 0,
      hands: hands == null ? null : Math.round(hands * 100), kind: hands == null ? '' : hands >= 0.6 ? 'act' : hands >= 0.2 ? 'turn' : 'watch',
      sess: a.sess, played: a.playedSess, basis: a.basis, instr,
      replay: instr ? wilson(a.replaySess, a.playedSess) : (a.rdSess >= 5 ? Object.assign(wilson(a.rdMulti, a.rdSess), { approx: true }) : null),
      starts: a.starts, ends: a.ends, duels: a.duels, shares: a.shares,
      fi: a.fi.length >= 5 ? Math.round(median(a.fi) * 10) / 10 : null, noTouch: a.sigSess >= 5 ? wilson(a.noTouch, a.sigSess) : null,
      co: coMax, coDays: coDays.size, trend: { prev: dayU(inP), recent: dayU(inR) },
      kr: a.sess ? Math.round(a.kr / a.sess * 100) : 0, mob: a.sess ? Math.round(a.mob / a.sess * 100) : 0, entry: a.entry,
      src: Object.entries(a.src).sort((x, y) => y[1] - x[1]).slice(0, 3),
      grade: U.length < GRADE[0] ? 'low' : U.length < GRADE[1] ? 'mid' : 'ok',
      _units: U,
    };
  }).sort((x, y) => y.e - x.e || y.u - x.u || y.min - x.min);
  return { rows, L };
}

/** 순위가 우연인지: 단위를 반으로 200번 나눠(날짜로 고정한 씨앗) 1위·상위 3위에 남는 비율 */
function stability(rows, seed) {
  const R = rows.filter(r => r.grade !== 'low'); if (!R.length) return {};
  if (R.length === 1) return { [R[0].g]: { p1: 100, p3: 100 } };   /* 순위에 든 게임이 하나뿐 */
  const N = 200, hit = {}; R.forEach(r => { hit[r.g] = { p1: 0, p3: 0 }; });
  for (let k = 0; k < N; k++) {
    const c = R.map(r => ({ g: r.g, n: r._units.reduce((a, u) => a + (u.eng ? hash32(u.id + '|' + seed + '|' + k) & 1 : 0), 0) })).sort((x, y) => y.n - x.n);
    c.forEach((x, i) => { if (i === 0 || x.n === c[0].n) hit[x.g].p1++; if (i < 3 || x.n === c[Math.min(2, c.length - 1)].n) hit[x.g].p3++; });
  }
  Object.values(hit).forEach(h => { h.p1 = Math.round(h.p1 / N * 100); h.p3 = Math.round(h.p3 / N * 100); });
  return hit;
}

/** 사이트 전체 행동 지표(한 명씩 온 사람 = grp human 기준) */
function siteFactors(S, ctx) {
  const H = S.filter(s => s.grp === 'human'), byV = {};
  S.filter(s => s.grp !== 'bot' && s.grp !== 'me').forEach(s => (byV[s.vid] = byV[s.vid] || []).push(s));
  Object.values(byV).forEach(a => a.sort((x, y) => x.t - y.t));
  const sx = s => { const G = Object.values(sessGames(s)); return { any: G.length > 0, played: G.some(o => o.played), n: G.filter(o => o.played).length, w: G.reduce((a, o) => a + o.w, 0) }; };

  /* 1) 깔때기 */
  const X = H.map(sx);
  const funnel = { sessions: H.length, game: X.filter(x => x.any).length, played: X.filter(x => x.played).length, multi: X.filter(x => x.n >= 2).length };

  /* 2) 첫날 행동 → 7일 안에 다시 옴 (첫 방문이 8일 이상 지난 새 방문자만) */
  const lastOk = addDays(ctx.end, -8), fd = { play: [0, 0], short: [0, 0], none: [0, 0] };
  H.filter(s => s.nw && s.day <= lastOk).forEach(s => {
    const all = byV[s.vid] || []; if (all[0] !== s) return;
    const x = sx(s), k = x.played ? 'play' : x.any ? 'short' : 'none';
    fd[k][1]++; if (all.some(o => o !== s && o.t - s.t >= 36e5 && o.t - s.t <= 7 * DAY)) fd[k][0]++;
  });
  const firstDay = Object.fromEntries(Object.entries(fd).map(([k, v]) => [k, wilson(v[0], v[1])]));

  /* 3) 유입별: 게임까지 · 해 봄 · 유효 시간 중앙 */
  const ch = {}; H.forEach((s, i) => { const k = channelOf(s.src, s.entry), o = ch[k] || (ch[k] = { k, n: 0, game: 0, played: 0, w: [] }); o.n++; if (X[i].any) o.game++; if (X[i].played) { o.played++; o.w.push(X[i].w); } });
  const sources = CHANNELS.map(c => ch[c.k] && { k: c.k, n: c.n, s: ch[c.k].n, game: wilson(ch[c.k].game, ch[c.k].n), played: wilson(ch[c.k].played, ch[c.k].n), med: Math.round(median(ch[c.k].w)) }).filter(Boolean);

  /* 4) 게임 사이 이동(같은 방문 안, 3건 이상만) · 넘겨 주는 비율(연 방문 20건 이상만) */
  const pair = {}, open = {}, next = {};
  H.forEach(s => { const seq = []; s.pv.forEach(p => { const k = gameOf(p.p); if (k && seq[seq.length - 1] !== k.g) seq.push(k.g); });
    new Set(seq).forEach(g => { open[g] = (open[g] || 0) + 1; }); const seen = new Set();
    seq.forEach((g, i) => { if (i + 1 < seq.length) { const k = g + '>' + seq[i + 1]; pair[k] = (pair[k] || 0) + 1; if (!seen.has(g)) { seen.add(g); next[g] = (next[g] || 0) + 1; } } }); });
  const flows = Object.entries(pair).filter(x => x[1] >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => { const [a, b] = k.split('>'); return { a, b, n }; });
  const handoff = Object.keys(open).filter(g => open[g] >= 20).map(g => Object.assign({ g }, wilson(next[g] || 0, open[g]))).sort((a, b) => b.p - a.p);

  /* 5) 돌아온 사람: 처음 본 날 뒤 다른 날에 또 왔나(D1+), 7~13일 뒤에 왔나(D7). 기다릴 수 있었던 사람만 분모 */
  const ret = {};
  ['human', 'cohort', 'event'].forEach(g => {
    const first = {}, days = {}, fresh = {};
    S.filter(s => s.grp === g).sort((x, y) => x.t - y.t).forEach(s => { if (!first[s.vid]) { first[s.vid] = s.day; fresh[s.vid] = s.nw; } (days[s.vid] = days[s.vid] || new Set()).add(s.day); });
    let d1 = [0, 0], d7 = [0, 0];
    Object.keys(first).filter(v => fresh[v]).forEach(v => { const f = first[v];   /* 이 기간에 처음 온 사람만(전부터 오던 사람은 분모에서 뺀다) */
      if (f <= addDays(ctx.end, -2)) { d1[1]++; if ([...days[v]].some(d => d > f)) d1[0]++; }
      if (f <= addDays(ctx.end, -14)) { d7[1]++; if ([...days[v]].some(d => d >= addDays(f, 7) && d <= addDays(f, 13))) d7[0]++; } });
    ret[g] = { vids: Object.keys(first).length, d1: wilson(d1[0], d1[1]), d7: wilson(d7[0], d7[1]) };
  });

  /* 6) 초대: 초대 링크로 들어온 방문과, 방 단위(방 해시가 쌓인 뒤) */
  const inv = S.filter(s => /^\/r\//.test(s.entry) && ['human', 'event', 'cohort', 'known', 'near'].includes(s.grp));
  const invH = inv.filter(s => s.grp === 'human'), ig = {};
  invH.forEach(s => Object.values(sessGames(s)).forEach(o => { if (o.played) ig[o.g] = (ig[o.g] || 0) + 1; }));
  const rooms = {}; inv.forEach(s => s.pv.forEach(p => { if (p.rm) (rooms[p.rm] = rooms[p.rm] || { v: new Set(), test: true }).v.add(s.vid), (rooms[p.rm].test = rooms[p.rm].test && (s.grp === 'near' || s.grp === 'known')); }));
  const RL = Object.values(rooms).filter(r => !r.test);
  const invite = { sessions: invH.length, played: wilson(invH.filter(s => sx(s).played).length, invH.length), games: Object.entries(ig).sort((a, b) => b[1] - a[1]).slice(0, 4),
    rooms: RL.length, perRoom: RL.length ? median(RL.map(r => r.v.size)) : null, multi: RL.filter(r => r.v.size >= 2).length };

  /* 7) 조작 신호가 얼마나 쌓였나 */
  let pvN = 0, pvSig = 0, since = ''; H.forEach(s => s.pv.forEach(p => { pvN++; if (p.i != null) { pvSig++; if (!since || s.day < since) since = s.day; } }));
  return { funnel, firstDay, sources, flows, handoff, ret, invite, sig: { pv: pvN, with: pvSig, share: pvN ? Math.round(pvSig / pvN * 100) : 0, since } };
}

/**
 * games(rows, {evalDate?, now?, tags?})
 * → { ver, evalDate, days, aud:{units,solo,wide}, site, who, check }
 *   aud.*.rows[] = 게임 한 줄: u(독립 단위) · eng(해 본 단위 비율) · tMed(유효 시간 중앙, 초) · ret(이틀 이상) · top/eff(편중) …
 */
function games(rows, opt) {
  opt = opt || {};
  const evalDate = opt.evalDate || kday(asOfFor(opt.now || Date.now()));
  const end = evalDate, start = addDays(end, -WINDOW);
  const S = rows.map(prep).filter(s => s.day >= start && s.day < end);
  const P = pipeline(S, opt.tags);
  const first = S.length ? S.reduce((m, s) => (s.day < m ? s.day : m), '9999') : end;
  const days = []; for (let d = start; d < end; d = addDays(d, 1)) if (first === start || d > first) days.push(d);
  const instr = {}; S.forEach(s => s.ev.forEach(e => { if (e.g && (e.n === 'game_start' || e.n === 'game_end')) instr[e.g] = 1; }));
  const ctx = { end, days, recent: days.slice(-7), prev: days.slice(-14, -7), instr };

  const aud = {}, tables = {};
  Object.keys(AUD).forEach(k => { tables[k] = gameTable(S, AUD[k], ctx); });
  const stab = stability(tables.units.rows, evalDate);
  ['units', 'solo', 'wide'].forEach(k => {
    const T = tables[k], U = new Set(), fold = { cohort: 0, event: 0 };
    T.rows.forEach(r => r._units.forEach(u => { if (!U.has(u.id)) { U.add(u.id); if (u.kind === 'c') fold.cohort++; else if (u.kind === 'e') fold.event++; } }));
    aud[k] = { sessions: T.L.length, visitors: new Set(T.L.map(s => s.vid)).size, units: U.size, fold,
      rows: T.rows.map(r => { const o = Object.assign({}, r); delete o._units; if (k === 'units' && stab[r.g]) o.stab = stab[r.g]; return o; }) };
  });
  /* 분류가 틀렸더라도 상위 3위가 그대로인가 — ok 같은 순서 / set 같은 셋 / diff 달라짐 */
  const top3 = k => tables[k].rows.filter(r => r.grade !== 'low').slice(0, 3).map(r => r.g);
  const base = top3('units'), cmp3 = k => { const t = top3(k); return t.join() === base.join() ? 'ok' : t.slice().sort().join() === base.slice().sort().join() ? 'set' : 'diff'; };
  const check = { top3: base, solo: cmp3('solo'), wide: cmp3('wide'), plus: cmp3('plus'), alt: { solo: top3('solo'), wide: top3('wide'), plus: top3('plus') } };

  /* 누구인지 확인이 필요한 것: 운영자 주변(추정) 방문자 · 단골 묶음 · 단체 접속 */
  const nearV = {}; S.filter(s => s.grp === 'near').forEach(s => { const o = nearV[s.vid] || (nearV[s.vid] = { vid: s.vid, n: 0, sec: 0, days: new Set(), last: 0, where: s.city + ' · ' + s.asorg, ua: [s.dev, s.os, s.br, s.inapp].filter(Boolean).join(' · '), games: {} });
    o.n++; o.sec += s.dur; o.days.add(s.day); if (s.t > o.last) o.last = s.t; Object.keys(sessGames(s)).forEach(g => { o.games[g] = 1; }); });
  const tagOf = {}; (opt.tags || []).forEach(t => { tagOf[t.kind + ':' + t.key] = t.tag; });
  const cnt = {}; S.forEach(s => { cnt[s.grp] = (cnt[s.grp] || 0) + 1; });
  const who = {
    counts: cnt, nets: P.nets,
    near: Object.values(nearV).map(o => ({ vid: o.vid, n: o.n, min: Math.round(o.sec / 60), days: o.days.size, last: o.last, where: o.where, ua: o.ua, games: Object.keys(o.games).slice(0, 4) })).sort((a, b) => b.min - a.min || b.n - a.n),
    cohorts: P.cohorts.map(org => { const L = S.filter(s => s.cohort === org); return { org, vids: new Set(L.map(s => s.vid)).size, days: new Set(L.map(s => s.day)).size, sessions: L.length, tag: tagOf['org:' + org] || '' }; }),
    events: P.events.map(e => ({ day: e.day, country: e.country, entry: e.entry, vids: e.vids, sessions: e.sessions })),
    known: new Set(S.filter(s => s.known).map(s => s.vid)).size,
  };
  return { ver: VERSION, evalDate, start, last: addDays(end, -1), days, recent: ctx.recent, prev: ctx.prev, aud, check, site: siteFactors(S, ctx), who, instr: Object.keys(instr).sort() };
}

const api = { VERSION, WINDOW, evaluate, games, asOfFor, fetchRange, kday, addDays, mannKendall, permP, dailyRate, verdict, wilson,
  prep, classify, findCohorts, findEvents, findNear, applyTags, pipeline, group, gameOf, sessGames, LANDING, CHANNELS, channelOf };
root.LpOpsEval = api;
if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
