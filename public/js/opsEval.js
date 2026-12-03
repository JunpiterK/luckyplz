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
 */
(function (root) {
'use strict';

const VERSION = 2;   /* 2: '초대 링크' 경로 추가 — 바꾸면 /ops/ 의 저장된 평가를 다시 계산한다 */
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
  return {
    sid: r.sid, vid: r.vid, t, day: kday(t), hour: khour(t),
    dur: Math.round((r.dur || 0) / 100) / 10, pages: r.pages || pv.length || 1,
    plays: ev.filter(e => e.n === 'game_end').length,
    games: ev.filter(e => e.n === 'game_end' && e.g && e.g !== '-').map(e => e.g),
    npath: new Set(pv.map(p => p.p)).size || 1, entry: (pv[0] && pv[0].p) || '',
    asorg: r.asorg || '', country: r.country || '??', city: r.city || '', dev: r.dev || '',
    src: r.src || 'unknown', ref: r.ref || '', vn: r.vn || 1,
    me: !!r.me || pv.some(p => /^\/ops(\/|$)/.test(p.p || '')), dc: !!r.dc,
  };
}

/* 분류 — 위에서부터 처음 맞는 규칙 */
function classify(S) {
  const meVids = new Set(S.filter(s => s.me).map(s => s.vid));
  const zByVid = {};
  S.forEach(s => {
    s.Z = s.dur <= 1 && s.pages === 1 && s.plays === 0;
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
    else if (s.cloud && s.pages === 1 && s.plays === 0 && s.dur <= 15) { c = 'bot'; w = '클라우드 회선 · 무반응'; }
    else if (s.Z && vz >= 5) { c = 'bot'; w = '같은 기기 0초 반복'; }
    else if (s.Z && s.burst >= 3) { c = 'bot'; w = '0초 방문 몰림'; }
    else if (s.dur < 3 && s.pages >= 2 && s.npath === 1 && s.plays === 0) { c = 'bot'; w = '새로고침 반복'; }
    else if (s.cloud || vz >= 5 || s.Z) { c = 'uncertain'; w = '판별 근거 없음'; }
    else if (s.dur >= 10 || s.pages >= 2 || s.plays > 0) { c = 'human'; w = '사람 행동'; }
    else { c = 'uncertain'; w = '10초 미만 이탈'; }
    s.cls = c; s.why = w;
  });
}

/* 단골 묶음: 같은 회선에서 여러 명이 같은 시각에 반복해서 오는 집단(회사·학교망 등).
   조건 — 방문자 5명+, 그중 2일 이상 온 사람 4명+, PC 80%+, 방문의 절반 이상이
   다른 2명 이상과 15분 안에 함께 시작, 그런 날이 3일+ */
function findCohorts(S) {
  const by = {};
  S.filter(s => (s.cls === 'human' || s.cls === 'uncertain') && s.asorg).forEach(s => (by[s.asorg] = by[s.asorg] || []).push(s));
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
  S.filter(s => (s.cls === 'human' || s.cls === 'uncertain') && !s.cohort).forEach(s => {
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
    const src = {}; e.list.forEach(s => { const k = s.ref || s.src; src[k] = (src[k] || 0) + 1; });
    return { day: kday(e.t0), t0: e.t0, t1: e.t1, country: e.country, entry: e.entry,
      vids: new Set(e.list.map(s => s.vid)).size, sessions: e.list.length,
      people: e.list.filter(s => s.cls === 'human').length, plays: e.list.reduce((a, s) => a + s.plays, 0),
      src: Object.entries(src).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]) };
  }).sort((a, b) => a.t0 - b.t0);
}

function group(s) {
  if (s.cls === 'me') return 'me';
  if (s.cls === 'bot') return 'bot';
  if (s.cohort) return 'cohort';
  if (s.event) return 'event';
  return s.cls === 'human' ? 'human' : 'unsure';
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
  classify(S);
  const cohorts = findCohorts(S), events = findEvents(S);
  S.forEach(s => { s.grp = group(s); });

  /* 평가에 쓰는 날: 수집이 이 28일 안에서 시작됐으면 그 첫날(하루 일부)과 그 전은 뺀다 */
  const firstDay = S.length ? S.reduce((m, s) => s.day < m ? s.day : m, '9999') : end;
  const days = [];
  for (let d = start; d < end; d = addDays(d, 1)) if (firstDay === start || d > firstDay) days.push(d);
  const recent = days.slice(-7), prev = days.slice(-14, -7);
  const yday = days[days.length - 1];

  /* 일별 집계 — 상황판 숫자 = 운영자·데이터센터를 뺀 방문(상황판 기본값과 같다) */
  const Z = () => Object.fromEntries(days.map(d => [d, 0]));
  const D = { board: Z(), bot: Z(), cohort: Z(), event: Z(), human: Z(), unsure: Z(), dcBot: Z(),
    people: Z(), core: Z(), peopleVid: {}, playsOther: Z(), playsCohort: Z() };
  const inDays = new Set(days);
  S.forEach(s => {
    if (!inDays.has(s.day) || s.grp === 'me') return;
    if (s.dc) { D.dcBot[s.day]++; return; }
    D.board[s.day]++; D[s.grp][s.day]++;
    if (s.cls === 'human' && !s.cohort) { D.people[s.day]++; (D.peopleVid[s.day] = D.peopleVid[s.day] || new Set()).add(s.vid); }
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
  const peopleS = S.filter(s => s.cls === 'human' && !s.cohort && inDays.has(s.day));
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
        const ys = S.filter(s => s.day === yday && s.grp !== 'me' && !s.dc && (key === 'board' || (s.cls === 'human' && !s.cohort)));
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
    daily: { board: D.board, bot: D.bot, cohort: D.cohort, event: D.event, human: D.human, unsure: D.unsure, dcBot: D.dcBot,
      people: D.people, core: D.core, visitors: vidCount, playsOther: D.playsOther, playsCohort: D.playsCohort },
    cmp: C, botShare: { prev: bsP, recent: bsR }, channels: chan, newRefs: Object.entries(newRefs).sort((a, b) => b[1] - a[1]),
    quality, returning, cohorts: cohortInfo, events: evList, anomalies,
    counts: S.reduce((o, s) => { o[s.grp] = (o[s.grp] || 0) + 1; return o; }, {}),
    sessions: S.length,
  };
}

const api = { VERSION, WINDOW, evaluate, asOfFor, fetchRange, kday, addDays, mannKendall, permP, dailyRate, verdict, prep, classify, findCohorts, findEvents, group };
root.LpOpsEval = api;
if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
