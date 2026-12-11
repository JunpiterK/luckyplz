// 성채전 서버 흉내 — 화면 검수(shot.mjs)와 화면 시험이 쓴다. 진짜 Supabase 는 한 번도 부르지 않는다.
//
//   import { installFake, FAKE_SRC } from './siege-fake.mjs';
//   await installFake(p, { uid: 'u-1', bloc: 'commons', keeps: { 2: { owner: 'league', ... } } });   // 페이지가 뜬 뒤, 연합전 탭·지도를 열기 전에
//   await p.eval('__fake.set({ hidden: true })');                                                   // 장면을 바꾼다
//   await p.eval('__fake.bump(21000)');                                                              // 가짜 시계(window.__T 를 읽는 steps 의 시계)를 21초 앞으로 — 전황 20초 규칙을 넘긴다
//
// 어떻게: 페이지 안에서 SZF._socialCreate 와 SZF._siegeNetCreate 를 '주입 가능한 통신(transport)'으로 만들어 SZF.social·SZF.siegeNet 을 갈아 끼운다.
// 주소 매개변수로는 켜지지 않는다(운영 코드에 이 길이 없다 — 이 파일을 거쳐 steps 에서 평가할 때만 생긴다).
// 모양은 supabase/migrations/2026-12-11-frontier-siege.sql 의 szf_siege_view 와 같다(숫자는 천분율: 점수 × 1000).
//
// 장면(scn) 칸 — 모두 생략할 수 있다:
//   uid    로그인한 계정(없으면 손님)         bloc   내 연합                  phase  'peace'|'siege'|'judged'(생략하면 가짜 시계가 정한다)
//   hidden 일요일 낮 가림                      support 지원 요청 연합          g      참가 규모
//   keeps  { 2:{owner,keeper,weeks,atk:{연합:점수|null},def,garrison,fort,preset,fresh,lead,pending}, 3:…, 4:…, 5:… }  (점수 단위)
//   my     { pts_today, pts_week, target, voted, can_vote, keeper_of:[sec], share_ready, claimable:[주] }
//   last   { week, judged_ago_ms, results:[{sec,prev,owner,flipped,keeper}] }   targets { 연합: sec }
//   fail   null | 'net' | 'sql'(함수 없음)     pot  손님 몫(점수)  potFull  true 면 손님 점수는 0 이 들어간다
//   swallow true 면 쓰기(add·guest)를 서버가 받고도 답을 못 준다(통신 오류)
//   err    { 함수이름: '서버코드' } — 그 함수가 szf:코드 로 거절한다(예: { szf_siege_fort: 'not_owner' })   slow  쓰기(vote·fort·preset)가 답하기까지 걸리는 ms(두 번 누르기 시험)
//   lag    막대(atk·def)의 어깨너머 표 나이(ms, 기본 15000 = 진짜 서버). 받아 준 점수(szf_siege_add·guest)는 곧바로 '진짜 값'에 더해지고, 전황에는 표가 새로 만들어진 뒤에야 보인다.
//          0 이면 전황마다 최신 값. __fake.set({keeps:{…atk…}}) 처럼 장면이 막대를 바꾸면 표를 곧바로 새로 만든다. 내 점수(my.pts_*)는 표에 굽지 않으므로 늘 최신이다
//   install(scn, deps) 의 deps 는 통신·전황 모듈 만들 때 그대로 넘긴다(시험이 timer·store·clock 을 갈아 끼운다)
export const FAKE_SRC = String.raw`(function(){
  var SZF = window.SZF, Z = window.SZFS;
  var BL = ['commons', 'league', 'assembly', 'choir'];
  var F = window.__fake = { calls: [], scn: null, off: 0, social: null, net: null, snap: null };
  function defScn(){ return { uid: null, bloc: null, phase: null, hidden: null, support: null, g: 12, keeps: {}, my: {}, last: null, targets: {}, kw: {}, fail: null, pot: 0, potFull: false, swallow: false, ptsToday: 0, ptsWeek: 0, lag: 15000, err: {}, slow: 0 }; }
  F.set = function(p){
    var s = F.scn;
    Object.keys(p || {}).forEach(function(k){
      if(k === 'keeps'){ Object.keys(p.keeps).forEach(function(sec){ s.keeps[sec] = Object.assign({}, s.keeps[sec] || {}, p.keeps[sec]); }); }
      else if(k === 'my'){ s.my = Object.assign({}, s.my, p.my); }
      else s[k] = p[k];
    });
    if(p && p.keeps) F.snap = null;
    return s;
  };
  F.bump = function(ms){ if(window.__T !== undefined){ window.__T += ms; } return window.__T; };   // 가짜 시계만 앞으로. 서버와 기기 시계의 오차는 __fake.off 로 따로
  var M = function(x){ return (x === null || x === undefined) ? null : Math.round(x * 1000); };
  function now(){ return SZF.now(); }
  function cal(){ return Z.phaseAt(now()); }
  // 막대의 어깨너머 표: lag 보다 오래됐으면 이 호출이 새로 만든다(진짜 서버와 같다)
  function bars(){
    var s = F.scn, t = now();
    if(s.lag > 0 && F.snap && t - F.snap.at < s.lag) return F.snap.b;
    var b = {};
    [2, 3, 4, 5].forEach(function(sec){ var k = s.keeps[sec] || {}; b[sec] = { atk: Object.assign({}, k.atk || {}), def: (k.def === undefined ? null : k.def) }; });
    F.snap = { at: t, b: b };
    return b;
  }
  function credit(a, n){
    var s = F.scn, k = s.keeps[a.p_sec] = s.keeps[a.p_sec] || {};
    if(a.p_side === 'a'){ k.atk = k.atk || {}; if(k.atk[s.bloc] !== null) k.atk[s.bloc] = (k.atk[s.bloc] || 0) + n; }
    else if(k.def !== null) k.def = (k.def || 0) + n;
  }
  function view(){
    var s = F.scn, c = cal(), wk = c.week, ph = s.phase || c.phase, ws = Z.weekStartMs(wk), bb = bars();
    var hidden = s.hidden === null ? (ph === 'siege' && now() >= ws + Z.K.HIDE_FROM_MS) : !!s.hidden;
    var keeps = [2, 3, 4, 5].map(function(sec){
      var k = s.keeps[sec] || {}, atk = {}, key, bs = bb[sec];
      Object.keys(bs.atk).forEach(function(b){ atk[b] = M(bs.atk[b]); });
      return { sec: sec, owner: k.owner || null, keeper: k.keeper ? { nickname: k.keeper } : null, weeks: k.owner ? (k.weeks === undefined ? 1 : k.weeks) : null,
        preset: k.preset === undefined ? 1 : k.preset, fort: k.fort | 0, garrison: M(k.garrison === undefined ? 19.2 : k.garrison), atk: atk, def: M(bs.def),
        fresh: k.fresh !== false, lead: k.lead === undefined ? null : k.lead, pending: !!k.pending };
    });
    var my = Object.assign({ bloc: s.bloc, next: null, eff_week: null, target: null, target_frozen: false, pts_today: s.uid ? s.ptsToday : 0, pts_week: s.uid ? s.ptsWeek : 0, convoy: 0,
      keeper_of: [], voted: null, can_vote: false, share_ready: false, claimable: [] }, s.my);
    var last = null;
    if(s.last){ last = { week: s.last.week === undefined ? wk - 1 : s.last.week, judged_at_ms: now() + F.off - (s.last.judged_ago_ms === undefined ? 3600000 : s.last.judged_ago_ms),
      results: (s.last.results || []).map(function(r){ return { sec: r.sec, prev: r.prev || null, owner: r.owner || null, flipped: !!r.flipped, atk_bloc: r.atk_bloc || null, atk_milli: 0, def_milli: 0, garrison_milli: 19200, g: 12, keeper: r.keeper ? { nickname: r.keeper } : null }; }) }; }
    return { v: 1, now_ms: now() + F.off, week: wk, season: Z.seasonOf(wk), phase: ph, hidden: hidden, ends_at: now() + 3600000, g: s.g, support: s.support, vote_open: ph === 'peace',
      held: {}, kw: s.kw, targets: s.targets, my: my, keeps: keeps, last: last };
  }
  F.view = view;
  F.install = function(scn, deps){
    F.scn = Object.assign(defScn(), scn || {}); F.snap = null;
    F.calls.length = 0;
    var transport = async function(name, a){
      var s = F.scn; F.calls.push({ name: name, args: a, t: now() });
      if(s.fail === 'net') throw new Error('Failed to fetch');
      if(s.err && s.err[name]) throw new Error('szf:' + s.err[name]);
      if(s.slow && /^szf_siege_(vote|fort|preset)$/.test(name)) await new Promise(function(r){ setTimeout(r, s.slow); });
      if(s.fail === 'sql' && name !== 'szf_ping') throw Object.assign(new Error('Could not find the function public.' + name + ' in the schema cache'), { code: 'PGRST202' });
      var c = cal();
      switch(name){
        case 'szf_ping': return { v: 1, uid: s.uid, day: Z.kdayOf(now()), week: c.week, season: Z.seasonOf(c.week), now_ms: now() + F.off, susp: false };
        case 'szf_siege_view': return view();
        case 'szf_siege_add': {
          if(s.swallow) throw new Error('Failed to fetch');
          var n = a.p_kind === 'stock' ? Math.max(1, a.p_stars | 0) : (a.p_kind === 'flight' ? 3 + (a.p_stars | 0) : (a.p_won ? 5 : 2));
          s.ptsToday += n; s.ptsWeek += n; credit(a, n);
          return { pts_added: n, pts_today: s.ptsToday, pts_week: s.ptsWeek, bloc: s.bloc, live: false, capped: false, reason: '' };
        }
        case 'szf_siege_guest': {
          if(s.swallow) throw new Error('Failed to fetch');
          var g = a.p_kind === 'stock' ? Math.max(1, a.p_stars | 0) : (a.p_kind === 'flight' ? 3 + (a.p_stars | 0) : (a.p_won ? 5 : 2));
          var room = s.potFull ? 0 : Math.max(0, 6 - s.pot), add = Math.min(g, room);
          s.pot += add; if(add > 0) credit(a, add);
          return { pts_added: add, pot: s.pot, bloc: a.p_bloc };
        }
        case 'szf_pledge': return { ok: true, bloc: a.bloc, next: null, eff_week: 0, changed: true };
        case 'szf_siege_claim': return { week: a.p_week, bloc: s.bloc, pods: 2, muster: { base: 1, bonus: 1, support: 0 }, season: { pods: 0, qualifying: 0, top: false } };
        case 'szf_keep_share': s.my.share_ready = false; return { pods: 1 };
        case 'szf_siege_vote': s.my.voted = a.p_sec; return { ok: true, sec: a.p_sec, target: a.p_sec };
        case 'szf_siege_fort': { var k = s.keeps[a.p_sec] = s.keeps[a.p_sec] || {}; var add2 = Math.min(a.p_units, Math.max(0, 5 - (k.fort | 0))); k.fort = (k.fort | 0) + add2; return { fort: k.fort, cap: 5, added: add2 }; }
        case 'szf_siege_preset': { var k2 = s.keeps[a.p_sec] = s.keeps[a.p_sec] || {}; k2.preset = a.p_preset; return { ok: true, sec: a.p_sec, preset: a.p_preset }; }
      }
      return {};            // 성채전이 아닌 빛길 호출(정거장·우편 등)은 빈 답 — 없다고 답하면 빛길 전체가 꺼진다
    };
    var timers = [];
    var dd = deps || {};
    var social = SZF._socialCreate(Object.assign({ transport: transport, hint: function(){ return !!F.scn.uid; }, localBloc: function(){ return SZF.econ.bloc(); } }, dd.social || {}));
    var net = SZF._siegeNetCreate(Object.assign({ social: social }, dd.net || {}));
    social.LANGS = SZF.social && SZF.social.LANGS; social.BLOCS = SZF.social && SZF.social.BLOCS;
    F.social = social; F.net = net;
    SZF.social = social; SZF.siegeNet = net;
    return F;
  };
  return F;
})()`;

/** 진짜 Supabase 를 부르지 않게, 페이지를 열기 '전에' 빛길의 연결 안 됨 기억을 심어 둔다(같은 탭의 sessionStorage 는 이동해도 남는다). open 대신 이 함수로 연다 */
export async function openOffline(p, url, o) {
  o = o || {};
  await p.open('/build.json', { w: o.w, h: o.h, dpr: o.dpr, mobile: o.mobile, settle: 50 });
  await p.eval("(function(){ localStorage.clear(); sessionStorage.clear(); sessionStorage.setItem('szf_soc_off', JSON.stringify({ t: Date.now(), ttl: 3600000, why: 'net' })); })()");
  await p.open(url, { w: o.w, h: o.h, dpr: o.dpr, mobile: o.mobile, settle: o.settle });
}

/** 페이지에 흉내를 설치한다. steps 의 p 는 shot.mjs 가 건네는 조종기. 연합전 탭·지도를 열기 전에 부른다 */
export async function installFake(p, scn) {
  await p.eval(FAKE_SRC);
  // 페이지가 뜰 때 진짜 빛길이 남긴 '연결 안 됨' 기억이 있으면 지운다(흉내는 새로 시작한다)
  // 페이지가 뜰 때 진짜 통신 모듈이 시작한 전황 호출이 끝나며 남긴 기록(20초 규칙의 호출 시각·상자 자리)도 지운다 — 흉내는 처음부터 시작한다
  await p.sleep(250);
  await p.eval("sessionStorage.removeItem('szf_soc_off'); sessionStorage.removeItem('szf_sn_neg'); ['szf_sn_view', 'szf_sn_lease', 'szf_sn_pts', 'szf_sn_who'].forEach(function(k){ localStorage.removeItem(k); }); 0");
  await p.eval('__fake.install(' + JSON.stringify(scn || {}) + '); 0');
}
