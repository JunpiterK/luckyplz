/* 은하 개척 — 개척지 놀이 '황금 수확'(OUTPOST_YARD.md 5절) 진짜 입력 검사. 15번 묶음.

     ONLY=15.1 SHOTS=<폴더> node scripts/frontier/shot.mjs scripts/frontier/outpost-gold.steps.mjs     (한 번에 3분을 넘기지 않게 ONLY 로 나눈다)

   엔진 함수를 불러 단계를 건너뛰지 않는다. 열매는 CDP 터치·마우스·키로만 딴다. 예외는 일회용 시작(저장 심기 · 온실 카드를 SZF.opFarm.open 으로 여는 것)과
   시계 보조(숨김 탭 흉내)뿐이다. 박자는 페이지 안 SZF.opGold._state() 의 놀이 시계 t · plan.at · px 로 맞춘다(눈과 손의 대용).
   심는 저장은 '일하는 온실 + hv 3 + 안내 끝 + 신호등·차고 카드도 본 것'(nw 7 · nw2 3)이라 새 건물 알림이 트레이를 밀지 않는다.

     15.1  첫 판(360×640): 입구 줄 ready → 진짜 터치로 열기 → 시범 열매(유령이 톡) → 나머지 여섯을 박자 맞춰 터치 → 결과 → 줄이 풍작으로
     15.2  자동 단추: 약 2.4초에 전부 터지고 자동 등급(4시간 ×1.10) · 별 줄 없음 · 자료 +1
     15.3  훑기(선분이 반지름 안으로 들어옴) · 올려 둔 손가락(가장자리 등급) · 키보드 Space · 마우스 · 키 반복 무시
     15.4  크기 넷: 320×568 · 360×640 · 가로 폰 640×360(눕힌 판) · PC 1280×800
     15.5  숨김 탭: 놀이 시계가 멈추고 돌아오면 튀지 않는다
     15.6  아무것도 안 하기(첫 판 아님): 전부 저절로 → 자동 등급 4시간
     15.7~15.12  언어별(ja zh es pt en ko) 320px 글자 넘침
     15.13 먼 곳(φ<0.1, 트리톤): 입구 줄 · 한 판 · 결과
     15.14 놀이 중 새로고침: 잃는 것 없음, 여전히 첫 판
     15.15 다시 하기: 자동 → 손(덮어씀·자료는 차액만) → 자동(kept)
     15.17 화면 모드: 저사양(.lo) · 차분(.calm) 로 첫 판 한 판씩
     15.18 거친 입력: 두 손가락 · pointercancel · 밖으로 나갔다 열매를 지나 돌아옴 · 놀이 중 판 크기 바뀜 · 손가락을 댄 채 탭 숨김
     15.19 일부만 상한에 눌린 땅: 칩이 표의 +10% 가 아니라 실제 반올림 %, 0 이면 칩이 없다
     15.16 온실이 쉬는 땅: 줄이 흐리고 눌러도 놀이가 안 열린다 · 입구 없음(hv 2)일 때 카드가 그대로 */
import { buildOut } from './outpost-sim.mjs';
const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';
const want = n => !ONLY || ONLY.split(',').indexOf(String(n)) >= 0;
const ok = (c, msg) => { if (!c) throw new Error('황금 수확 검사 실패: ' + msg); console.log('  ok  ' + msg); };
const note = msg => console.log('  ..  ' + msg);
const J = async (p, js) => { const v = await p.eval(js); return v == null ? null : JSON.parse(v); };
const shot = async (p, name) => { if (SHOTS) await p.shot(SHOTS + '/' + name + '.png'); };
const RECT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return null; var r=e.getBoundingClientRect(), c=getComputedStyle(e); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2,r:r.right,b:r.bottom,vis:c.visibility,disp:c.display,op:+c.opacity,hid:!!e.hidden,cls:e.className,txt:e.innerText});})()`;
const HIT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return 'none'; var r=e.getBoundingClientRect(); var x=r.left+r.width/2, y=r.top+r.height/2; if(x<0||y<0||x>innerWidth||y>innerHeight) return 'offscreen'; var t=document.elementFromPoint(x,y); if(!t) return 'null'; if(e===t||e.contains(t)) return 'ok'; return 'covered:'+(t.className||t.tagName);})()`;
const rect = (p, sel, i) => J(p, RECT(sel, i));
const gs = p => J(p, `JSON.stringify(SZF.opGold._state())`);
const sv = p => J(p, `(function(){var s=SZF.save.get(), b=s.bs||{}, m=(b.b&&b.b.m01)||{}; var f=function(id){var x=b.b&&b.b[id]; return x?{bmt:x.bmt||0,bmq:x.bmq||0,bmn:x.bmn||0}:null;}; return JSON.stringify({bmt:m.bmt||0,bmq:m.bmq||0,bmn:m.bmn||0,gd:b.gd_d||0,tut:b.tut|0,dat:s.res.dat,aly:s.res.aly,rev:s.rev|0,v:b.v|0,has:{bmt:'bmt' in m,bmn:'bmn' in m,gd:'gd_d' in b},m19:f('m19'),now:SZF.now()});})()`);

let MOUSE = false;
async function tapAt(p, x, y) {
  if (!MOUSE) { await p.touch('touchStart', x, y); await p.sleep(40); await p.touch('touchEnd', 0, 0); await p.sleep(60); return; }
  await p.mouse(x, y, 'mouseMoved'); await p.sleep(30); await p.mouse(x, y, 'mousePressed'); await p.sleep(60); await p.mouse(x, y, 'mouseReleased'); await p.sleep(60);
}
async function tapSel(p, sel, what, i) {
  const h = await p.eval(HIT(sel, i));
  ok(h === 'ok', what + ' 한가운데가 실제로 눌린다 (' + h + ')');
  const r = await rect(p, sel, i);
  await tapAt(p, r.cx, r.cy);
  return r;
}

/* ───────── 저장 심기 ───────── */
const ONE = { s: 1, b: 30000, t: 2, f: 0 };
const GHM = ['gh', 1, 5, 0, 0, 2, 0, 180, 0, 0, 0];
function mkSave(o) {
  o = o || {};
  const now = Date.now(), old = now - 600e3, id = o.id || 'm01';
  const mods = o.mods || [['ha', 1, 6, old, 0], ['rt', 2, 5, old, 0], ['rt', 3, 5, old, 0], ['gh', 1, 5, old, 0, 2, 0, 180, 0, 0, 0]];
  const s = { v: 2, rev: 1, created: now - 86400e3, upd: now, lastSeen: now, res: { prp: 50, aly: 900, dat: 30 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 },
    sec: { open: id === 'm19' ? 4 : 1 }, mis: { m01: ONE }, col: [{ id: 'm01', b: o.kind || 'ice', lv: (id === 'm01' && o.lv) || 1 }], claim: now, set: Object.assign({ lang: o.lang || 'ko' }, o.set || {}) };
  if (id !== 'm01') { s.mis[id] = ONE; s.col.push({ id, b: 'ice', lv: o.lv || 2 }); }
  const b = { t: now, n: 1, su: 0, vg: 1, w: 40, f: 40, tun: 0, tq: 0, sv: 0, acc: { prp: 0, aly: 0, dat: 0 }, m: mods.map(q => q.slice()) };
  if (o.bump) Object.assign(b, o.bump);
  s.bs = { v: 1, kit: 1, kc: Object.keys(s.mis).length, gift: 1, nb: 0, fk: 31, hv: o.hv == null ? 3 : o.hv, hvk: 0, ar: 1, tut: o.tut == null ? 2047 : o.tut, nw: 7, nw2: 3, pod_tu: 1, rv_f: 1, b: {} };
  s.bs.b[id] = b;
  if (o.gd) s.bs.gd_d = o.gd;
  return s;
}
const DONE_BEFORE = { bmn: 1, bmq: 1, bmt: Date.now() - 3 * 3600e3 };         // 지난번 판을 끝낸 땅(첫 판 아님) — 풍작은 이미 끝났다
async function boot(p, w, h, o) {
  o = o || {};
  await p.open('/games/frontier/?dev=map', { w, h, dpr: 2, settle: 1800, clear: true, mobile: o.mobile, storage: { lp_stat_me: '1', szf_save: mkSave(o) } });
  if (o.gdOnly) return;
  await openFarm(p, o.id || 'm01');
}
async function openFarm(p, id) {
  await p.eval(`SZF.opFarm.open(${JSON.stringify(id || 'm01')}, {}); 1`);
  await p.waitFor(`!!document.querySelector('.szf-hs-fm .fm-list')`, 5000);
  await p.sleep(500);
}
async function closeLayer(p, sel, api) {
  if (await p.eval(`${api}.isOpen()`)) { await tapSel(p, sel, '닫기 X'); await p.waitFor(`!${api}.isOpen()`, 3000); await p.sleep(400); }
}
const closeGold = p => closeLayer(p, '.szf-hs-gd .hs-x', 'SZF.opGold');
const closeFarm = p => closeLayer(p, '.szf-hs-fm .hs-x', 'SZF.opFarm');
async function openGoldViaRow(p, what) {
  const r = await tapSel(p, '.fm-bump', what || '입구 줄');
  await p.waitFor(`SZF.opGold.isOpen() && SZF.opGold._state().px.length===7 && SZF.opGold._state().px[0].r>0`, 5000);
  return r;
}

/* ───────── 박자 맞춰 따기 ───────── */
const WAITAT = (i, dt) => `new Promise(function(res){ var go=function(){ var s=SZF.opGold._state(); if(!s.open||s.phase!=='play'||s.active>${i}||s.t>=s.plan.at[${i}]+(${dt})) res(JSON.stringify({t:s.t,ph:s.phase,act:s.active})); else requestAnimationFrame(go); }; go(); })`;
async function pickOne(p, i, mode, dt, pre) {
  const w0 = await J(p, WAITAT(i, dt));
  if (w0.ph !== 'play' || w0.act !== i) return { skipped: true, w: w0 };
  const s = await gs(p), c = s.px[i], R = c.r;
  if (mode === 'touch') { await p.touch('touchStart', c.x, c.y); await p.sleep(30); await p.touch('touchEnd', 0, 0); }
  else if (mode === 'mouse') { await p.mouse(c.x, c.y, 'mouseMoved'); await p.mouse(c.x, c.y, 'mousePressed'); await p.sleep(30); await p.mouse(c.x, c.y, 'mouseReleased'); }
  else if (mode === 'key') { await p.key(' ', 'Space', 'keyDown', 32); await p.sleep(20); await p.key(' ', 'Space', 'keyUp', 32); }
  else if (mode === 'sweep') { await p.touch('touchMove', c.x, c.y); await p.sleep(30); await p.touch('touchEnd', 0, 0); }
  await p.sleep(70);
  const s2 = await gs(p);
  return { skipped: false, res: s2.results[i] || null, t: s2.t, at: s.plan.at[i] };
}
/* 한 판: mode 로 열매마다 at + dt 에 딴다. first 면 0번은 유령의 시범에 맡긴다. 'sweep' 은 매번 반지름 밖에 손가락을 올려 두었다가 박자에 맞춰 안으로 끌어 들인다 */
async function playHand(p, o) {
  o = o || {};
  const mode = o.mode || 'touch', dt = o.dt == null ? -0.03 : o.dt, out = [];
  let s = await gs(p);
  for (let i = o.from || 0; i < 7; i++) {
    if (i === 0 && s.first && !o.own0) { await p.waitFor(`SZF.opGold._state().active>=1`, 6000); out.push({ ghost: true }); continue; }
    if (mode === 'sweep') {
      const st = await gs(p), c = st.px[i], R = c.r;
      const vwid = await p.eval('innerWidth');
      await p.touch('touchStart', (c.x - R * 2.2 >= 4) ? c.x - R * 2.2 : Math.min(vwid - 4, c.x + R * 2.2), c.y);
      await p.sleep(20);
    }
    const r = await pickOne(p, i, mode, dt);
    if (mode === 'sweep') { try { await p.touch('touchEnd', 0, 0); } catch (e) { /* 이미 뗐다 */ } }
    out.push(r);
  }
  await p.waitFor(`SZF.opGold._state().phase==='result'`, 8000);
  return { picks: out, s: await gs(p) };
}
const CHIPS = p => J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-hs-gd .gd-chip'),function(c){return {k:c.className.replace('gd-chip ',''),t:c.innerText.trim()};}))`);
const STARS = p => p.eval(`document.querySelectorAll('.szf-hs-gd .gd-stars .st').length`);
const ERRS = (p, label) => ok(p.errors.length === 0, label + ': 페이지 예외·console.error 가 없다 (' + p.errors.slice(0, 2).join(' | ').slice(0, 160) + ')');

/* 글자·단추 감사: 화면 안 · 잘림(text-overflow) 없음 · 44px 이상 단추 · 겹침 없음 */
const AUDIT = (roots, lang) => `(function(){
  var vw=innerWidth, vh=innerHeight, bad=[], n=0, hang=[];
  [].slice.call(document.querySelectorAll(${JSON.stringify(roots)})).forEach(function(r){
    [r].concat([].slice.call(r.querySelectorAll('*'))).forEach(function(e){
      var cs=getComputedStyle(e); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return;
      if(e.closest('[hidden]')) return;
      var q=e.getBoundingClientRect(); if(!q.width||!q.height) return;
      var who=(e.className&&e.className.baseVal===undefined?e.className:e.tagName)+'';
      var txt=''; [].forEach.call(e.childNodes,function(c){ if(c.nodeType===3) txt+=c.textContent; }); txt=txt.trim();
      if(txt){ n++; if(e.scrollWidth>e.clientWidth+1) bad.push('잘림 '+who+' "'+txt.slice(0,16)+'" '+e.scrollWidth+'>'+e.clientWidth); if(q.left<-1||q.right>vw+1) bad.push('화면 밖 '+who+' "'+txt.slice(0,12)+'" '+Math.round(q.left)+'..'+Math.round(q.right)); if(${JSON.stringify(lang)}!=='ko' && /[가-힣]/.test(txt)) hang.push(who+' "'+txt.slice(0,14)+'"'); }
    });
  });
  var bs=[].filter.call(document.querySelectorAll('.szf-hs-gd button, .szf-hs-fm .fm-bump'),function(b){var q=b.getBoundingClientRect(),c=getComputedStyle(b); return q.width>0&&q.height>0&&c.visibility==='visible'&&!b.closest('[hidden]')&&c.display!=='none';});
  var small=[]; bs.forEach(function(b){var q=b.getBoundingClientRect(); if(q.height<43.5||q.width<43.5) small.push((b.className||'')+' '+Math.round(q.width)+'x'+Math.round(q.height)); if(q.bottom>vh+1||q.right>vw+1||q.left<-1||q.top<-1) bad.push('단추 밖 '+b.className);});
  for(var i=0;i<bs.length;i++) for(var j=i+1;j<bs.length;j++){ var a=bs[i].getBoundingClientRect(), b=bs[j].getBoundingClientRect(); var ox=Math.min(a.right,b.right)-Math.max(a.left,b.left), oy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top); if(ox>2&&oy>2&&!bs[i].contains(bs[j])&&!bs[j].contains(bs[i])) bad.push('겹침 '+bs[i].className+' x '+bs[j].className); }
  return JSON.stringify({bad:bad,small:small,hang:hang,n:n,sw:document.documentElement.scrollWidth,vw:vw}); })()`;
async function audit(p, roots, lang, label) {
  const a = await J(p, AUDIT(roots, lang));
  ok(a.sw <= a.vw + 1, label + ': 가로로 넘치지 않는다');
  ok(a.bad.length === 0, label + ': 글자 잘림·화면 밖·겹침이 없다 (글자 ' + a.n + '개) ' + a.bad.slice(0, 3).join(' ; '));
  ok(a.small.length === 0, label + ': 단추가 44px 이상 ' + a.small.slice(0, 3).join(' ; '));
  ok(a.hang.length === 0, label + ': 한글이 샌 곳이 없다 ' + a.hang.slice(0, 3).join(' ; '));
  return a;
}

export default async function (p) {
  const results = [];

  /* ───────── 15.1 첫 판 (360×640 터치) ───────── */
  if (want('15.1')) {
    console.log('— 15.1 첫 판 (360×640, 진짜 터치)');
    await boot(p, 360, 640);
    const s0 = await sv(p);
    ok(!s0.has.bmt && !s0.has.bmn && !s0.has.gd, '시작: 풍작·놀이·자료 키가 아직 없다');
    await shot(p, '15.1-a-card-ready');
    const row = await rect(p, '.fm-bump');
    ok(!!row && row.h >= 43.5 && row.w >= 300 && /ready/.test(row.cls), '온실 카드에 44px 전체 폭 금빛 줄(ready)이 있다 (' + Math.round(row.w) + '×' + Math.round(row.h) + ' ' + row.cls + ')');
    const head = await rect(p, '.szf-hs-fm .hs-head'), list = await rect(p, '.szf-hs-fm .fm-list');
    ok(row.y >= head.b - 1 && row.b <= list.y + 1, '줄이 머리줄 아래 · 목록 위에 있다');
    await openGoldViaRow(p);
    let s = await gs(p);
    ok(s.open && s.phase === 'play' && s.first === true, '진짜 터치로 열렸다 · 첫 판 (phase ' + s.phase + ')');
    ok(s.px.length === 7 && s.px.every(c => c.r >= 26), '열매 7개 · 따는 반지름 ≥ 26px (' + Math.round(s.px[0].r) + ')');
    await p.sleep(600);
    await shot(p, '15.1-b-lead-in');
    ok(!(await p.eval(`SZF.opGold._state().results.length`)), '시범 전에는 아무것도 안 터졌다');
    await p.waitFor(`SZF.opGold._state().t>=SZF.opGold._state().plan.at[0]-0.9`, 6000);
    ok(await p.eval(`!!document.querySelector('.szf-hs-gd .hs-fg') && !document.querySelector('.szf-hs-gd .hs-fg').hidden`), '유령 손가락이 첫 열매로 다가온다');
    await shot(p, '15.1-c-ghost-approach');
    await p.waitFor(`SZF.opGold._state().active>=1`, 6000);
    s = await gs(p);
    ok(s.results[0] && s.results[0].k === 'perfect' && s.results[0].q === 1, '첫 열매는 시범 — 유령이 톡, 완벽 q = 1');
    ok(s.t >= s.plan.at[0] - 0.001 && s.t < s.plan.at[0] + 0.2, '빛이 닿는 바로 그때 터졌다 (t ' + s.t.toFixed(2) + ' / at ' + s.plan.at[0].toFixed(2) + ')');
    await p.sleep(350);                                           // 다음 열매의 불투명도 전환(.25초)이 끝난 뒤에 잰다
    await shot(p, '15.1-d-after-demo');
    const vis = await J(p, `(function(){var c=document.querySelector('.szf-hs-gd .gd-bc'), l=document.querySelector('.szf-hs-gd .gd-lit'), g=document.querySelector('.szf-hs-gd .gd-beadg'), o=[].map.call(document.querySelectorAll('.szf-hs-gd .gd-fr'),function(f){var q=f.querySelector('.gd-orb'); return {c:f.className, op:+getComputedStyle(f).opacity, w:q?q.getBoundingClientRect().width:0, bg:q?getComputedStyle(q).backgroundImage.slice(0,40):''};});
      return JSON.stringify({coreD:c.r.baseVal.value*2, lit:(l.getAttribute('d')||'').split('L').length, litW:+getComputedStyle(l).strokeWidth.replace('px',''), litCol:getComputedStyle(l).stroke, beadOp:+getComputedStyle(g).opacity, orbs:o});})()`);
    ok(vis.coreD >= 14 && vis.coreD <= 18, '빛 알맹이 지름 14~18px (' + vis.coreD + ')');
    ok(vis.lit >= 3 && /255, 210, 77|#ffd24d/i.test(vis.litCol), '지나온 덩굴이 금빛으로 켜져 있다 (점 ' + vis.lit + ' ' + vis.litCol + ')');
    ok(vis.orbs.length === 7 && vis.orbs.every(o => o.w > 20 && /radial/.test(o.bg)), '황금 열매 일곱 — 금빛 구(방사 그라데이션)로 그렸다 (지름 ' + Math.round(vis.orbs[1].w) + ')');
    ok(vis.orbs[1].op > vis.orbs[2].op && vis.orbs[1].op === 1, '따를 열매가 가장 선명하고 기다리는 열매는 흐리다 (' + vis.orbs[1].op + ' / ' + vis.orbs[2].op + ')');
    ok(vis.beadOp === 1, '놀이 중에는 빛이 보인다');
    ok(await p.eval(`!!document.querySelector('.szf-hs-gd .hs-fg') && !document.querySelector('.szf-hs-gd .hs-fg').hidden`), '내가 따기 전까지 유령은 다음 열매를 계속 가리킨다');
    const r = await playHand(p, { mode: 'touch', dt: -0.03 });
    r.picks.forEach((x, i) => { if (!x.ghost) note('열매 ' + (i + 1) + ': ' + (x.res ? x.res.k + ' q=' + x.res.q.toFixed(2) : 'null') + ' (눌린 t ' + (x.t - x.at >= 0 ? '+' : '') + (x.t - x.at).toFixed(3) + ')'); });
    ok(r.picks.filter(x => !x.ghost).every(x => x.res && x.res.k !== 'miss'), '여섯 열매 모두 놓치지 않았다');
    ok(await p.eval(`!document.querySelector('.szf-hs-gd .hs-fg') || document.querySelector('.szf-hs-gd .hs-fg').hidden`), '내가 처음 직접 딴 뒤 유령이 사라졌다');
    const fin = r.s;
    ok(fin.phase === 'result' && fin.score >= 0.7, '결과 단계 · 점수 ' + fin.score.toFixed(2) + ' (첫 판 바닥 0.7)');
    await p.sleep(1100);
    await shot(p, '15.1-e-result');
    const chips = await CHIPS(p), stars = await STARS(p);
    note('칩: ' + chips.map(c => c.k + '[' + c.t + ']').join(' '));
    ok(stars === 3, '별 줄 3칸(자동이 아니다)');
    const endv = await J(p, `(function(){var g=document.querySelector('.szf-hs-gd .gd-beadg'), f=document.querySelector('.szf-hs-gd .gd-field'); var cs=[].map.call(document.querySelectorAll('.szf-hs-gd .gd-chip'),function(c){var n=c.querySelector('.szf-num'); var cc=getComputedStyle(c); return {cls:c.className,txt:c.innerText.trim(),num:n?n.textContent:null,ff:cc.fontFamily,ls:cc.letterSpacing,nf:n?getComputedStyle(n).fontFamily:'',w:c.getBoundingClientRect().width};}); return JSON.stringify({beadOp:+getComputedStyle(g).opacity,end:f.classList.contains('end'),cs:cs});})()`);
    ok(endv.end && endv.beadOp < 0.05, '결과 화면에서 빛(알맹이·꼬리)이 꺼져 남지 않는다 (불투명도 ' + endv.beadOp + ')');
    ok(endv.cs.filter(c => c.cls.indexOf(' dt') < 0).every(c => c.num !== null && c.txt.indexOf('\n') < 0 && !/mono|Mono|Courier/.test(c.ff) && c.ff !== c.nf && (c.ls === 'normal' || parseFloat(c.ls) === 0)), '칩은 본문 글꼴 · 글자 간격 보통, 숫자만 숫자 글꼴 (' + endv.cs.map(c => c.txt + '→' + c.num).join(' | ') + ')');
    ok(chips.some(c => c.k === 'gr' && /×1\.25/.test(c.t)) && chips.some(c => c.k === 'hr' && /(12|8)/.test(c.t)), '성장 ×1.25 · 시간 칩이 있다');
    ok(chips.some(c => c.k === 'dt' && /\+(3|2)/.test(c.t)), '그날 첫 판이라 자료 칩 +N');
    const s1 = await sv(p);
    ok(s1.bmq === 2 && s1.bmt > s1.now && s1.bmn === 1 && s1.gd > 0 && s1.dat > s0.dat, '저장: 손 등급 풍작 · 놀이 1번 · 자료 하루 도장 · 자료 ' + s0.dat + ' → ' + s1.dat);
    ok((s1.tut & 256) === (s0.tut & 256), '튜토리얼 비트 256 은 그대로');
    await tapSel(p, '.szf-hs-gd .hs-ok', '확인 단추');
    await p.waitFor(`!SZF.opGold.isOpen()`, 3000); await p.sleep(500);
    const row2 = await rect(p, '.fm-bump');
    ok(/active/.test(row2.cls) && /×1\.25/.test(row2.txt), '카드를 다시 그렸다 — 줄이 풍작이 됐다 (' + row2.txt.replace(/\s+/g, ' ') + ')');
    await shot(p, '15.1-f-card-active');
    ERRS(p, '15.1');
    results.push('15.1');
  }

  /* ───────── 15.2 자동 ───────── */
  if (want('15.2')) {
    console.log('— 15.2 자동 단추 (360×640)');
    await boot(p, 360, 640);
    const s0 = await sv(p);
    await openGoldViaRow(p);
    const ab = await rect(p, '.szf-hs-gd .hs-auto');
    ok(ab.h >= 43.5 && ab.b <= 640, '자동 단추가 발치에 있다 · 44px 이상 (' + Math.round(ab.h) + ')');
    await p.sleep(500);
    const t0 = Date.now();
    await tapSel(p, '.szf-hs-gd .hs-auto', '자동 단추');
    await p.waitFor(`SZF.opGold._state().auto===true`, 2000);
    await p.sleep(900);
    await shot(p, '15.2-a-auto-mid');
    await p.waitFor(`SZF.opGold._state().phase==='result'`, 6000);
    const dur = (Date.now() - t0) / 1000;
    note('자동이 끝나기까지 ' + dur.toFixed(2) + '초');
    ok(dur >= 1.8 && dur <= 4.6, '약 2.4초 + 맺음에 끝난다');
    const s = await gs(p);
    ok(s.results.length === 7 && s.results.every(x => x.k === 'perfect'), '일곱 개가 전부 스스로 터졌다');
    await p.sleep(1000);
    await shot(p, '15.2-b-result');
    ok((await STARS(p)) === 0, '자동 결과에는 별 줄이 없다');
    const chips = await CHIPS(p);
    ok(chips.some(c => c.k === 'gr' && /×1\.10/.test(c.t)) && chips.some(c => c.k === 'hr' && /4/.test(c.t)), '자동 등급: 성장 ×1.10 · 4시간 (' + chips.map(c => c.t).join(' / ') + ')');
    ok(chips.some(c => c.k === 'dt' && /\+1/.test(c.t)), '자료 +1 (자동 등급)');
    const s1 = await sv(p);
    ok(s1.bmq === 1 && Math.abs((s1.bmt - s1.now) - 4 * 3600e3) < 120e3 && s1.dat === s0.dat + 1, '저장: 자동 등급 · 4시간 · 자료 +1');
    ERRS(p, '15.2');
    results.push('15.2');
  }

  /* ───────── 15.3 훑기 · 올려 둔 손가락 · 키보드 · 마우스 ───────── */
  if (want('15.3')) {
    console.log('— 15.3 훑기 · 올려 둔 손가락 · 키보드 · 마우스 (360×640)');
    await boot(p, 360, 640, { bump: DONE_BEFORE });
    await openGoldViaRow(p);
    let s = await gs(p);
    ok(s.first === false, '첫 판이 아니다(유령 시범 없음)');
    /* (a) 너무 이르게 올려 둔 손가락 → 흔들릴 뿐 · 창이 열리면 가장자리 등급으로 바로 끝 */
    await p.waitFor(`SZF.opGold._state().t>=0.2`, 3000);
    const c0 = s.px[0];
    await p.touch('touchStart', c0.x, c0.y); await p.sleep(80);
    s = await gs(p);
    ok(s.results.length === 0 && s.active === 0, '창이 열리기 전에 누르면 아무것도 정해지지 않는다(흔들릴 뿐) (t ' + s.t.toFixed(2) + ')');
    await p.waitFor(`SZF.opGold._state().active>=1`, 4000);
    await p.touch('touchEnd', 0, 0);
    s = await gs(p);
    ok(s.results[0] && s.results[0].k === 'good' && Math.abs(s.results[0].q - 0.4) < 1e-6, '올려 둔 채 창이 열리면 그 순간 q = 0.4 로 끝난다 (' + J0(s.results[0]) + ')');
    ok(s.t < s.plan.at[0] - s.plan.wide + 0.2, '창이 열린 바로 그 순간에 응답했다 (t ' + s.t.toFixed(2) + ' / 열림 ' + (s.plan.at[0] - s.plan.wide).toFixed(2) + ')');
    /* (b) 훑기: 열매 1~6 — 반지름 밖에 손가락을 올려 두었다 박자에 맞춰 안으로 끌어 들인다 */
    const r = await playHand(p, { mode: 'sweep', dt: -0.03, from: 1 });
    note('picks: ' + JSON.stringify(r.picks.map(x => x.skipped ? x.w : (x.res ? x.res.k : null))));
    const hits = r.picks.map(x => x.res);
    note('훑기 결과: ' + hits.map(h => h ? h.k + ' ' + h.q.toFixed(2) : '-').join(' · '));
    ok(hits.every(h => h && h.k !== 'miss'), '반지름 밖에서 안으로 들어오는 훑기로 여섯 열매를 모두 땄다');
    await p.sleep(900);
    await shot(p, '15.3-a-sweep-result');
    await tapSel(p, '.szf-hs-gd .hs-ok', '확인'); await p.waitFor(`!SZF.opGold.isOpen()`, 3000); await p.sleep(400);
    /* (c) 키보드 */
    await openGoldViaRow(p);
    await p.eval(`document.activeElement && document.activeElement.blur && document.activeElement.blur(); 1`);
    await p.waitFor(`SZF.opGold._state().t>=0.3`, 3000);
    // 키 반복(ev.repeat)은 무시된다 — 창이 열리기 전이라 어차피 null 이지만 활성 열매가 안 바뀐다는 것도 본다
    await p.eval(`document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',repeat:true,bubbles:true})); 1`);
    ok((await gs(p)).results.length === 0, '키 반복(repeat)은 무시된다');
    await p.eval(`document.activeElement && document.activeElement.blur && document.activeElement.blur(); 1`);
    const kk = await playHand(p, { mode: 'key', dt: -0.03, from: (await gs(p)).active });
    note('키보드 결과: ' + kk.s.results.map(h => h ? h.k : '-').join(' · '));
    ok(kk.s.results.length === 7 && kk.s.results.filter(h => h && h.k !== 'miss').length >= 5, '키보드 Space 로 땄다 (놓치지 않은 것 ' + kk.s.results.filter(h => h && h.k !== 'miss').length + '/7)');
    await tapSel(p, '.szf-hs-gd .hs-ok', '확인'); await p.waitFor(`!SZF.opGold.isOpen()`, 3000); await p.sleep(400);
    /* (d) 마우스 */
    MOUSE = true;
    try {
      await openGoldViaRow(p, '입구 줄(마우스)');
      const mm = await playHand(p, { mode: 'mouse', dt: -0.03 });
      note('마우스 결과: ' + mm.s.results.map(h => h ? h.k : '-').join(' · '));
      ok(mm.s.results.filter(h => h && h.k !== 'miss').length >= 5, '마우스 누름으로 땄다 (' + mm.s.results.filter(h => h && h.k !== 'miss').length + '/7)');
      await tapSel(p, '.szf-hs-gd .hs-ok', '확인'); await p.waitFor(`!SZF.opGold.isOpen()`, 3000);
    } finally { MOUSE = false; }
    ERRS(p, '15.3');
    results.push('15.3');
  }

  /* ───────── 15.4 크기 넷 ───────── */
  if (want('15.4')) {
    console.log('— 15.4 크기 넷 (320×568 · 360×640 · 640×360 · 1280×800)');
    const sizes = [[320, 568, '320x568', false], [360, 640, '360x640', false], [640, 360, '640x360', true], [1280, 800, '1280x800', false]];
    for (const [w, h, tag, wideL] of sizes) {
      await boot(p, w, h, { mobile: w < 800, bump: DONE_BEFORE });
      const row = await rect(p, '.fm-bump');
      ok(row && row.h >= 43.5 && row.r <= w + 1 && row.x >= -1, tag + ': 입구 줄이 화면 안에 있고 44px 이상 (' + Math.round(row.x) + '..' + Math.round(row.r) + ', 높이 ' + Math.round(row.h) + ')');
      await shot(p, '15.4-' + tag + '-a-card');
      MOUSE = w >= 800;
      await openGoldViaRow(p, tag + ' 입구 줄');
      await p.sleep(700);
      const s = await gs(p);
      ok(s.wideLayout === wideL || (w >= 800 && s.wideLayout === false), tag + ': 눕힌 판은 정확히 낮은 가로 화면에서만 (wide ' + s.wideLayout + ')');
      const r = s.px[0].r;
      ok(r >= 26 - 1e-9, tag + ': 따는 반지름 ' + r.toFixed(1) + 'px ≥ 26');
      const fl = await rect(p, '.szf-hs-gd .gd-field');
      ok(s.px.every(c => c.x - c.r >= fl.x - 1 && c.x + c.r <= fl.r + 1 && c.y - c.r >= fl.y - 1 && c.y + c.r <= fl.b + 1), tag + ': 일곱 열매의 따는 원이 판 상자 안에 있다');
      let minD = 1e9; for (let i = 1; i < 7; i++) minD = Math.min(minD, Math.hypot(s.px[i].x - s.px[i - 1].x, s.px[i].y - s.px[i - 1].y));
      ok(minD >= 2 * r, tag + ': 이웃 열매의 원이 겹치지 않는다 (간격 ' + minD.toFixed(0) + ' ≥ ' + (2 * r).toFixed(0) + ')');
      const fr = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-hs-gd .gd-fr'),function(f){var q=f.getBoundingClientRect(); return q.width;}))`);
      ok(fr.every(d => d <= 1.2 * r + 0.6), tag + ': 열매 그림 지름 ≤ 1.2 × 반지름 (' + Math.round(fr[0]) + ' ≤ ' + (1.2 * r).toFixed(1) + ')');
      if (wideL) ok(s.px[0].x < s.px[6].x && s.px[0].y !== s.px[6].y, tag + ': 눕힌 판 — 왼쪽에서 오른쪽으로 딴다 (' + Math.round(s.px[0].x) + ' → ' + Math.round(s.px[6].x) + ')');
      else ok(s.px[0].y > s.px[6].y, tag + ': 세로 판 — 아래에서 위로 딴다');
      const ab = await rect(p, '.szf-hs-gd .hs-auto');
      ok(ab.h >= 43.5 && ab.b <= h + 1 && ab.r <= w + 1, tag + ': 자동 단추가 화면 안 · 44px 이상');
      await audit(p, '.szf-hs-gd .hs-head, .szf-hs-gd .gd-tip, .szf-hs-gd .gd-foot', 'ko', tag);
      // 손으로 첫 열매 하나를 딴다(그 크기에서 입력이 정확히 맞는지)
      const pk = await pickOne(p, 0, MOUSE ? 'mouse' : 'touch', -0.03);
      ok(pk.res && pk.res.k !== 'miss', tag + ': 첫 열매를 ' + (MOUSE ? '마우스' : '터치') + ' 로 땄다 (' + (pk.res && pk.res.k) + ')');
      await shot(p, '15.4-' + tag + '-b-play');
      await tapAt(p, ...(await (async () => { const a = await rect(p, '.szf-hs-gd .hs-auto'); return [a.cx, a.cy]; })()));
      await p.waitFor(`SZF.opGold._state().phase==='result'`, 8000); await p.sleep(900);
      const cd = await J(p, `(function(){var c=document.querySelector('.szf-hs-gd .hs-card'), q=c.getBoundingClientRect(); var b=[].map.call(c.querySelectorAll('button'),function(e){var r=e.getBoundingClientRect(); return {h:r.height,b:r.bottom,r:r.right};}); return JSON.stringify({l:q.left,r:q.right,t:q.top,b:q.bottom,btn:b,vw:innerWidth,vh:innerHeight});})()`);
      ok(cd.b <= cd.vh + 1 && cd.t >= -1 && cd.l >= -1 && cd.r <= cd.vw + 1, tag + ': 결과 카드가 화면 안에 있다');
      ok(cd.btn.every(b => b.h >= 43.5 && b.b <= cd.vh + 1), tag + ': 확인 단추 44px 이상 · 화면 안');
      await audit(p, '.szf-hs-gd .hs-card', 'ko', tag + ' 결과');
      await shot(p, '15.4-' + tag + '-c-result');
      MOUSE = false;
    }
    ERRS(p, '15.4');
    results.push('15.4');
  }

  /* ───────── 15.5 숨김 탭 ───────── */
  if (want('15.5')) {
    console.log('— 15.5 숨김 탭: 놀이 시계가 멈춘다');
    await boot(p, 360, 640, { bump: DONE_BEFORE });
    await openGoldViaRow(p);
    await p.sleep(700);
    const a = await gs(p);
    await p.eval(`Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}}); Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'hidden';}}); document.dispatchEvent(new Event('visibilitychange')); 1`);
    await p.sleep(250);
    const b = await gs(p);
    await p.sleep(2200);
    const c = await gs(p);
    ok(Math.abs(c.t - b.t) < 0.001, '숨겨진 2.2초 동안 놀이 시계가 서 있다 (' + b.t.toFixed(3) + ' → ' + c.t.toFixed(3) + ')');
    ok(c.results.length === 0 && c.active === 0, '숨은 동안 열매가 터지지 않았다');
    await p.eval(`delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); 1`);
    await p.sleep(600);
    const d = await gs(p);
    ok(d.t > c.t && d.t - c.t < 1.0, '돌아오면 이어서 간다 — 쉰 시간만큼 뛰지 않는다 (' + c.t.toFixed(2) + ' → ' + d.t.toFixed(2) + ')');
    ERRS(p, '15.5');
    results.push('15.5');
  }

  /* ───────── 15.6 아무것도 안 하기 ───────── */
  if (want('15.6')) {
    console.log('— 15.6 아무것도 안 하기(첫 판 아님): 전부 저절로 → 자동 등급');
    await boot(p, 360, 640, { bump: DONE_BEFORE });
    await openGoldViaRow(p);
    const s0 = await sv(p);
    await p.waitFor(`SZF.opGold._state().phase==='result'`, 30000);
    const s = await gs(p);
    ok(s.results.length === 7 && s.results.every(x => x.k === 'miss'), '일곱 개 전부 저절로 터졌다(놓침)');
    ok(s.score < 0.5, '점수 ' + s.score.toFixed(2) + ' < 0.5');
    await p.sleep(900);
    await shot(p, '15.6-a-result');
    const chips = await CHIPS(p);
    ok(chips.some(c => c.k === 'gr' && /×1\.10/.test(c.t)) && chips.some(c => c.k === 'hr' && /4/.test(c.t)), '자동과 같은 등급: 성장 ×1.10 · 4시간');
    const s1 = await sv(p);
    ok(s1.bmq === 1 && Math.abs((s1.bmt - s1.now) - 4 * 3600e3) < 120e3, '저장: 등급 1 · 4시간');
    ERRS(p, '15.6');
    results.push('15.6');
  }

  /* ───────── 15.7~15.12 언어별 320px ───────── */
  const LANGS = [['15.7', 'ja'], ['15.8', 'zh'], ['15.9', 'es'], ['15.10', 'pt'], ['15.11', 'en'], ['15.12', 'ko']];
  for (const [num, lang] of LANGS) {
    if (!want(num)) continue;
    console.log('— ' + num + ' ' + lang + ' 320×568 글자 넘침');
    await boot(p, 320, 568, { lang, bump: DONE_BEFORE });
    ok((await p.eval(`SZF.lang`)) === lang, '언어가 ' + lang + ' 이다');
    await shot(p, num + '-' + lang + '-a-card');
    const row = await rect(p, '.fm-bump');
    note('입구 줄 글자: "' + row.txt.replace(/\s+/g, ' ') + '"');
    await audit(p, '.szf-hs-fm .fm-bump', lang, lang + ' 입구 줄(ready)');
    await openGoldViaRow(p, lang + ' 입구 줄');
    await p.sleep(500);
    await shot(p, num + '-' + lang + '-b-play');
    await audit(p, '.szf-hs-gd .hs-head, .szf-hs-gd .gd-tip, .szf-hs-gd .gd-foot', lang, lang + ' 놀이 화면');
    note('제목 "' + (await p.eval(`document.querySelector('.szf-hs-gd .gd-ttl b').textContent`)) + '" · 안내 "' + (await p.eval(`document.querySelector('.szf-hs-gd .gd-tip').textContent`)) + '" · 자동 "' + (await p.eval(`document.querySelector('.szf-hs-gd .hs-auto .lb').textContent`)) + '"');
    await tapSel(p, '.szf-hs-gd .hs-auto', lang + ' 자동 단추');
    await p.waitFor(`SZF.opGold._state().phase==='result'`, 8000); await p.sleep(1000);
    await shot(p, num + '-' + lang + '-c-result');
    const chips = await CHIPS(p);
    note('결과 칩: ' + chips.map(c => '[' + c.t + ']').join(' '));
    await audit(p, '.szf-hs-gd .hs-card', lang, lang + ' 결과 카드');
    await tapSel(p, '.szf-hs-gd .hs-ok', lang + ' 확인'); await p.waitFor(`!SZF.opGold.isOpen()`, 3000); await p.sleep(500);
    const row2 = await rect(p, '.fm-bump');
    ok(/active/.test(row2.cls), lang + ': 카드의 줄이 풍작(active)이 됐다 "' + row2.txt.replace(/\s+/g, ' ') + '"');
    await audit(p, '.szf-hs-fm .fm-bump', lang, lang + ' 입구 줄(active)');
    await shot(p, num + '-' + lang + '-d-card-active');
    ERRS(p, num);
    results.push(num);
  }

  /* ───────── 15.13 먼 곳 ───────── */
  if (want('15.13')) {
    console.log('— 15.13 먼 곳(트리톤 m19, φ 0.0011)');
    await boot(p, 360, 640, { id: 'm19', lv: 2, gdOnly: true, mods: [['ha', 1, 6, 0, 0], ['rt', 2, 5, 0, 0]] });
    // 거점 둘레의 바위를 피해 온실 자리를 찾는다(바위는 땅 id·생성 시각으로 정해진다)
    const place = await J(p, `(function(){ var env=SZF.econ.outpostEnv(SZF.now()).m19, rk=SZFO.rocks('m19',env.created,env.lv).map(function(r){return r.x+','+r.y;});
      var cands=[[1,5],[3,5],[4,6],[4,5],[3,4],[1,4],[2,4]]; var pick=null;
      for(var i=0;i<cands.length&&!pick;i++){ if(rk.indexOf(cands[i][0]+','+cands[i][1])>=0) continue;
        var ok=false; SZF.save.commit(function(x){ var b=x.bs.b.m19, old=Date.now()-600e3; b.t=Date.now(); b.m=[['ha',1,6,old,0],['rt',2,5,old,0],['gh',cands[i][0],cands[i][1],old,0,2,0,180,0,0,0]]; b.w=40; b.f=40; });
        var v=SZF.outpostOps.gold.view('m19'); if(v&&v.st.work){ pick=cands[i]; } }
      return JSON.stringify({pick:pick, rocks:rk, phi:env.phi}); })()`);
    ok(!!place.pick && place.phi < 0.1, '먼 곳(φ ' + place.phi + ')에 일하는 온실을 놓았다: ' + JSON.stringify(place.pick) + ' 바위 ' + place.rocks.join(' '));
    await openFarm(p, 'm19');
    const row = await rect(p, '.fm-bump');
    ok(!!row && /ready/.test(row.cls), '먼 곳에도 입구 줄(ready)이 있다');
    await shot(p, '15.13-a-card');
    await openGoldViaRow(p);
    await p.sleep(900);
    await shot(p, '15.13-b-play');
    const fruits = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-hs-gd .gd-fr .gd-orb'),function(a){var q=a.getBoundingClientRect(); return {w:q.width,h:q.height};}))`);
    ok(fruits.length === 7 && fruits.every(f => f.w > 20), '열매 그림 일곱 개가 보인다');
    let s = await gs(p);
    await p.waitFor(`SZF.opGold._state().active>=1`, 6000);
    const r = await playHand(p, { mode: 'touch', dt: -0.03 });
    ok(r.s.phase === 'result' && r.s.results.length === 7, '한 판을 끝냈다');
    await p.sleep(1000);
    await shot(p, '15.13-c-result');
    const sv19 = await J(p, `JSON.stringify(SZF.save.get().bs.b.m19)`);
    ok(sv19.bmq === 2 && sv19.bmt > Date.now() && sv19.bmn === 1, '먼 곳의 땅에 풍작이 걸렸다');
    ERRS(p, '15.13');
    results.push('15.13');
  }

  /* ───────── 15.14 놀이 중 새로고침 ───────── */
  if (want('15.14')) {
    console.log('— 15.14 놀이 중 새로고침: 잃는 것 없음, 여전히 첫 판');
    await boot(p, 360, 640);
    await openGoldViaRow(p);
    await p.waitFor(`SZF.opGold._state().t>=4`, 8000);
    const mid = await sv(p);
    ok(mid.bmn === 1 && mid.bmq === 0 && mid.dat === 30, '놀이 중 저장: 시작 횟수 1 · 풍작 없음 · 자료 그대로');
    await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 1800 });
    const after = await sv(p);
    ok(after.bmn === 1 && after.bmq === 0 && !after.bmt && after.dat === 30 && after.gd === 0, '새로고침 뒤: 잃은 것도 얻은 것도 없다 (bmn ' + after.bmn + ', bmq ' + after.bmq + ', 자료 ' + after.dat + ')');
    await openFarm(p, 'm01');
    const row = await rect(p, '.fm-bump');
    ok(/ready/.test(row.cls), '줄은 아직 ready(열었다 나간 것은 풍작이 아니다)');
    await openGoldViaRow(p);
    const s = await gs(p);
    ok(s.first === true, '여전히 첫 판이다(시범 열매 · 바닥 0.7)');
    const sd = await J(p, `JSON.stringify({seed: SZFO.gold.seedOf('m01', 1), n: SZF.save.get().bs.b.m01.bmn})`);
    ok(sd.n === 2, '두 번째 시작은 다른 판 번호(bmn 2) — 같은 판을 고르지 못한다');
    ERRS(p, '15.14');
    results.push('15.14');
  }

  /* ───────── 15.15 다시 하기 ───────── */
  if (want('15.15')) {
    console.log('— 15.15 다시 하기: 자동 → 손(덮어씀·자료는 차액만) → 자동(kept)');
    await boot(p, 360, 640);
    const s0 = await sv(p);
    // ① 자동
    await openGoldViaRow(p);
    await tapSel(p, '.szf-hs-gd .hs-auto', '자동');
    await p.waitFor(`SZF.opGold._state().phase==='result'`, 8000); await p.sleep(700);
    const s1 = await sv(p);
    ok(s1.bmq === 1 && s1.dat === s0.dat + 1, '① 자동: 등급 1 · 자료 +1');
    await tapSel(p, '.szf-hs-gd .hs-ok', '확인'); await p.waitFor(`!SZF.opGold.isOpen()`, 3000); await p.sleep(500);
    let row = await rect(p, '.fm-bump');
    ok(/active/.test(row.cls) && /×1\.10/.test(row.txt), '줄이 자동 풍작(×1.10)을 보인다 (' + row.txt.replace(/\s+/g, ' ') + ')');
    // ② 손: 눌러서 다시 한다(풍작 중에도 다시 할 수 있다)
    await openGoldViaRow(p, '풍작 중 줄(다시 하기)');
    const s = await gs(p);
    ok(s.first === false, '둘째 판은 첫 판이 아니다');
    const r = await playHand(p, { mode: 'touch', dt: -0.03 });
    note('손 판 점수 ' + r.s.score.toFixed(2));
    await p.sleep(900);
    await shot(p, '15.15-a-hand-result');
    const chips = await CHIPS(p), s2 = await sv(p);
    const wantD = r.s.score >= 0.5 ? (r.s.score >= 0.9 ? 3 : r.s.score >= 0.7 ? 2 : 1) : 1, diff = Math.max(0, wantD - 1);
    ok(diff ? chips.some(c => c.k === 'dt' && c.t.indexOf('+' + diff) >= 0) : !chips.some(c => c.k === 'dt'), '② 자동으로 1 을 받은 날의 손 판은 차액만 준다: 별 ' + wantD + ' → +' + diff);
    ok(s2.dat === s1.dat + diff, '자료가 저장에서도 차액만큼 (' + s1.dat + ' → ' + s2.dat + ')');
    ok(r.s.score >= 0.5 ? (s2.bmq === 2 && s2.bmt > s1.bmt) : (s2.bmq === 1), '손 등급이면 덮어쓴다(등급 2 · 끝이 늘었다) / 못 미치면 그대로 (bmq ' + s2.bmq + ')');
    await tapSel(p, '.szf-hs-gd .hs-ok', '확인'); await p.waitFor(`!SZF.opGold.isOpen()`, 3000); await p.sleep(500);
    // ③ 자동으로 손 풍작을 못 늘린다
    await openGoldViaRow(p);
    await tapSel(p, '.szf-hs-gd .hs-auto', '자동');
    await p.waitFor(`SZF.opGold._state().phase==='result'`, 8000); await p.sleep(900);
    const s3 = await sv(p), chips3 = await CHIPS(p);
    ok(s3.bmq === s2.bmq && s3.bmt === s2.bmt, '③ 자동은 살아 있는 풍작을 바꾸지 않는다 (끝 ' + (s3.bmt === s2.bmt) + ')');
    note('③ 칩: ' + chips3.map(c => c.t).join(' / '));
    if (s2.bmq === 2) ok(chips3.some(c => c.k === 'gr' && /×1\.25/.test(c.t)), '칩은 살아 있는 풍작의 값(×1.25)을 보인다(kept)');
    await shot(p, '15.15-b-kept');
    ERRS(p, '15.15');
    results.push('15.15');
  }

  /* ───────── 15.16 온실이 쉬는 땅 · 입구 없음 ───────── */
  if (want('15.16')) {
    console.log('— 15.16 쉬는 온실: 줄이 흐리고 놀이가 안 열린다 · hv 2 면 줄이 없다');
    await boot(p, 360, 640, { mods: [['ha', 1, 6, Date.now() - 600e3, 0], ['gh', 1, 5, Date.now() - 600e3, 0, 2, 0, 180, 0, 0, 0]], bump: DONE_BEFORE });
    let row = await rect(p, '.fm-bump');
    ok(!!row && /idle/.test(row.cls) && row.op < 0.8, '전력이 없으니 줄이 흐리다 (' + row.cls + ' 불투명도 ' + row.op + ')');
    await shot(p, '15.16-a-idle');
    const s0 = await sv(p);
    await tapSel(p, '.fm-bump', '쉬는 줄');
    await p.sleep(500);
    ok(!(await p.eval(`SZF.opGold.isOpen()`)), '눌러도 놀이가 안 열린다');
    const toast = await p.eval(`[].map.call(document.querySelectorAll('.szf-h-toast'),function(e){return e.innerText;}).join('|')`);
    ok(/전력|일손|물|이어지지|쉬는/.test(toast || ''), '지금 있는 상태 낱말을 한 줄 띄운다 ("' + (toast || '').replace(/\s+/g, ' ').slice(0, 40) + '")');
    await shot(p, '15.16-b-toast');
    const s1 = await sv(p);
    ok(s1.bmn === s0.bmn && s1.rev === s0.rev, '저장이 바뀌지 않았다');
    // 입구 없음: hv 2 → 줄이 DOM 에 없다 · 카드 구조는 그대로
    await boot(p, 360, 640, { hv: 2 });
    ok(!(await p.eval(`!!document.querySelector('.fm-bump')`)), 'hv 2: 입구 줄이 DOM 에 없다');
    ok(!(await p.eval(`document.querySelector('.szf-hs-fm .hs-wrap').classList.contains('has-bump')`)), 'hv 2: has-bump 표식도 없다');
    const kids = await p.eval(`[].map.call(document.querySelector('.szf-hs-fm .hs-wrap').children,function(c){return c.className.split(' ')[0];}).join(',')`);
    ok(kids === 'hs-head,fm-list,fm-seeds,hs-foot', '카드의 자식 구성이 지금과 같다 (' + kids + ')');
    await shot(p, '15.16-c-no-row');
    // 안내가 끝나지 않은 첫 5분도 같다
    await boot(p, 360, 640, { tut: 1 });
    ok(!(await p.eval(`!!document.querySelector('.fm-bump')`)), '안내 중: 입구 줄이 없다');
    ERRS(p, '15.16');
    results.push('15.16');
  }

  /* ───────── 15.17 화면 모드: 저사양(.lo) · 차분(.calm) ───────── */
  const MODE_NUMS = [['15.17', 'lo'], ['15.17c', 'calm']];
  for (const [num, mode] of MODE_NUMS) {
    if (!(want('15.17') || want(num))) continue;
    console.log('— ' + num + ' 화면 모드 ' + mode + ': 첫 판을 손으로 끝까지 (360×640)');
    if (mode === 'calm') await boot(p, 360, 640, { set: { motion: 0 } });
    else {
      await boot(p, 360, 640, { gdOnly: true });
      await p.eval(`SZF.ui.lo=true; document.getElementById('szf').classList.add('lo'); 1`);
      await openFarm(p, 'm01');
    }
    const flags = await J(p, `JSON.stringify({lo:!!SZF.ui.lo, calm:!!SZF.ui.calm, cl:document.getElementById('szf').className})`);
    ok(mode === 'lo' ? (flags.lo && /\blo\b/.test(flags.cl)) : (flags.calm && /\bcalm\b/.test(flags.cl)), mode + ' 모드가 켜졌다 (' + JSON.stringify(flags) + ')');
    const s0 = await sv(p);
    await openGoldViaRow(p);
    let s = await gs(p);
    ok(s.first === true, '첫 판이다(유령 시범이 붙는다)');
    await p.waitFor(`SZF.opGold._state().t>=SZF.opGold._state().plan.at[0]-0.8`, 6000);
    const g1 = await J(p, `(function(){var g=document.querySelector('.szf-hs-gd .hs-fg'); if(!g) return JSON.stringify({none:true}); var q=g.getBoundingClientRect(), c=getComputedStyle(g); return JSON.stringify({hid:g.hidden, op:+c.opacity, tr:g.style.transform, w:q.width, h:q.height, x:q.left, y:q.top});})()`);
    ok(!g1.none && !g1.hid && g1.op > 0.9 && g1.w > 10, '유령 손가락이 보인다 (' + g1.tr + ')');
    await shot(p, num + '-a-ghost');
    await p.waitFor(`SZF.opGold._state().active>=1`, 6000);
    // 두 번째 열매가 '활성'인 동안 같은 자리를 두 번 재서 유령이 정지해 있는지 본다(차분은 정지 · 저사양은 흔들려도 된다)
    await p.sleep(250);
    const g2 = await J(p, `(function(){var g=document.querySelector('.szf-hs-gd .hs-fg'); return JSON.stringify({hid:g.hidden, tr:g.style.transform, ph:SZF.opGold._state().phase, act:SZF.opGold._state().active});})()`);
    await p.sleep(330);
    const g3 = await J(p, `(function(){var g=document.querySelector('.szf-hs-gd .hs-fg'); return JSON.stringify({hid:g.hidden, tr:g.style.transform, act:SZF.opGold._state().active});})()`);
    note('유령 위치 두 번: ' + g2.tr + ' → ' + g3.tr + ' (활성 ' + g2.act + '/' + g3.act + ')');
    if (mode === 'calm' && g2.act === g3.act && g2.act >= 1) ok(g2.tr === g3.tr, '차분 모드: 유령 손가락이 가만히 서 있다(정지 그림)');
    // 박자: 열매 1 의 창이 열리는 순간 — 빛 · 켜진 덩굴 · 활성 열매 · 기다리는 열매를 재고 사진
    await p.waitFor(`(function(){var s=SZF.opGold._state(); return s.phase==='play' && s.active===1 && s.t>=s.plan.at[1]-0.3;})()`, 8000);
    const rd = await J(p, `(function(){
      var q=function(s){return document.querySelector(s);}, cs=function(e){return getComputedStyle(e);};
      var fr=[].slice.call(document.querySelectorAll('.szf-hs-gd .gd-fr')), st=SZF.opGold._state();
      var bc=q('.szf-hs-gd .gd-bc').getBoundingClientRect(), bd=q('.szf-hs-gd .gd-bead').getBoundingClientRect();
      var act=fr[st.active], wt=fr[st.active+2];
      var ha=act.querySelector('.gd-halo');
      return JSON.stringify({act:st.active, core:bc.width, glow:bd.width, litD:(q('.szf-hs-gd .gd-lit').getAttribute('d')||'').length, litW:cs(q('.szf-hs-gd .gd-lit')).strokeWidth,
        aOp:+cs(act).opacity, wOp:+cs(wt).opacity, aCls:act.className, haloOp:+cs(ha).opacity, haloAnim:cs(ha).animationName,
        aFilter:cs(act.querySelector('.gd-orb')).filter, aBox:cs(act.querySelector('.gd-orb')).boxShadow, wFilter:cs(wt.querySelector('.gd-orb')).filter,
        aW:act.getBoundingClientRect().width, wW:wt.getBoundingClientRect().width, tip:q('.szf-hs-gd .gd-tip').innerText});})()`);
    note('가독성: ' + JSON.stringify(rd));
    ok(rd.core >= 12 && rd.glow >= 30, '빛의 알맹이(' + rd.core.toFixed(0) + 'px)와 후광(' + rd.glow.toFixed(0) + 'px)이 보인다');
    ok(rd.litD > 20 && rd.litW !== '0px', '켜진 덩굴이 그려져 있다');
    ok(rd.aOp > 0.95 && rd.wOp < 0.75 && rd.aW > rd.wW, '활성 열매가 기다리는 열매보다 밝고(불투명도 ' + rd.aOp + ' vs ' + rd.wOp + ') 크다(' + rd.aW.toFixed(0) + ' vs ' + rd.wW.toFixed(0) + ')');
    ok(/open/.test(rd.aCls) ? rd.haloOp > 0.9 : true, '창이 열리면 후광이 켜진다 (' + rd.aCls + ' 후광 ' + rd.haloOp + ')');
    if (mode === 'calm') ok(rd.haloAnim === 'none', '차분 모드: 후광이 맥박치지 않는다 (애니메이션 ' + rd.haloAnim + ')');
    if (mode === 'lo') ok(rd.aFilter === 'none' && rd.wFilter === 'none', '저사양: 열매 필터를 쓰지 않는다 (' + rd.aFilter + ')');
    await shot(p, num + '-b-active-fruit');
    // 한 판을 끝까지(열매 1 은 창이 열린 채라 바로 딴다)
    const r = await playHand(p, { mode: 'touch', dt: -0.03, from: 1 });
    await p.sleep(900);
    await shot(p, num + '-c-result');
    const chips = await CHIPS(p);
    ok(chips.some(c => c.k === 'gr') && chips.some(c => c.k === 'hr'), '결과 카드 칩: ' + chips.map(c => c.t).join(' / '));
    ok(r.s.score >= 0.7 && r.s.results.length === 7 && r.s.phase === 'result', '점수 ' + r.s.score.toFixed(2) + ' · 일곱 열매 정해졌다');
    const s1 = await sv(p);
    ok(s1.bmn === 1 && s1.bmq >= 1 && s1.bmt > s1.now && s1.dat > s0.dat && s1.dat <= s0.dat + 3, '저장: 한 번만 지급 (bmn ' + s1.bmn + ' bmq ' + s1.bmq + ' 자료 ' + s0.dat + '→' + s1.dat + ')');
    const bead = await p.eval(`+getComputedStyle(document.querySelector('.szf-hs-gd .gd-beadg')).opacity`);
    ok(bead < 0.05, '결과 화면에서 빛이 꺼졌다 (' + bead + ')');
    ERRS(p, num);
    results.push(num);
  }

  /* ───────── 15.18 거친 입력 ───────── */
  const POINTER = (type, id, x, y) => `(function(){ var f=document.querySelector('.szf-hs-gd .gd-field'); f.dispatchEvent(new PointerEvent(${JSON.stringify(type)},{pointerId:${id},pointerType:'touch',isPrimary:false,clientX:${x},clientY:${y},button:0,bubbles:true,cancelable:true})); return 1; })()`;
  const WINOPEN = (i) => `(function(){var s=SZF.opGold._state(); return s.phase==='play' && s.active===${i} && s.t>=s.plan.at[${i}]-s.plan.wide+0.03;})()`;
  const EARLY = (i, m) => `(function(){var s=SZF.opGold._state(); return s.phase==='play' && s.active===${i} && s.t>=s.plan.at[${i}]-s.plan.wide-${m} && s.t<s.plan.at[${i}]-s.plan.wide-0.08;})()`;
  const rough = async (name, fn, size) => {
    console.log('— 15.18 ' + name);
    await boot(p, size ? size[0] : 360, size ? size[1] : 640, { bump: DONE_BEFORE, mobile: size ? false : undefined });
    const s0 = await sv(p);
    await openGoldViaRow(p);
    await fn(s0);
    // 어떤 경우든: 손가락이 걸려 있지 않고 · 놀이가 끝나고 · 한 번만 지급
    let s = await gs(p);
    if (s.phase !== 'result' && !(s.phase === 'play' && s.active >= 7)) {
      await p.eval(`SZF.opGold._state().ptrs`);
      if (s.phase === 'play') { const r = await playHand(p, { mode: 'touch', dt: -0.03, from: s.active }); s = r.s; }
    }
    await p.waitFor(`SZF.opGold._state().phase==='result'`, 20000);
    s = await gs(p);
    ok(s.results.length === 7, name + ': 일곱 열매가 한 번씩만 정해졌다 (' + s.results.length + ')');
    ok(s.ptrs === 0, name + ': 눌린 채 남은 손가락이 없다 (ptrs ' + s.ptrs + ')');
    await p.sleep(900);
    const s1 = await sv(p), chips = await CHIPS(p);
    ok(s1.bmn === 2 && s1.bmq >= 1 && s1.dat >= s0.dat && s1.dat <= s0.dat + 3, name + ': 한 번만 지급 (bmn ' + s1.bmn + ' bmq ' + s1.bmq + ' 자료 ' + s0.dat + '→' + s1.dat + ' · 칩 ' + chips.map(c => c.t).join('/') + ')');
    await shot(p, '15.18-' + name.split(' ')[0] + '-z-result');
    ERRS(p, '15.18 ' + name);
    results.push('15.18' + name[0]);
  };
  const fieldRect = (p) => rect(p, '.szf-hs-gd .gd-field');
  const wait = (p, e, ms) => p.waitFor(e, ms || 12000);

  if (want('15.18') || want('15.18a')) {
    await rough('a 두 손가락', async () => {
      let s = await gs(p), fl = await fieldRect(p);
      // 손가락 A: 판 안에서 열매 일곱과 가장 먼 곳(모서리 근처)에 눌러 둔다
      let A = null, best = -1;
      for (let gx = 0; gx <= 8; gx++) for (let gy = 0; gy <= 8; gy++) {
        const x = fl.x + 8 + (fl.w - 16) * gx / 8, y = fl.y + 8 + (fl.h - 16) * gy / 8, d = Math.min.apply(null, s.px.map(c => Math.hypot(c.x - x, c.y - y) - c.r));
        if (d > best) { best = d; A = [x, y]; }
      }
      ok(best > 12, '손가락 A 의 자리는 어느 열매 반지름에서도 멀다 (여유 ' + best.toFixed(0) + 'px)');
      await wait(p, `SZF.opGold._state().t>=0.2`);
      await p.touch('touchStart', A[0], A[1]); await p.sleep(60);
      ok((await gs(p)).ptrs === 1, '손가락 A 가 눌렸다');
      // 열매 0: 손가락 B(가짜 포인터 42)가 창이 열린 뒤 열매 한가운데를 누른다
      await wait(p, WINOPEN(0));
      await p.sleep(120);
      s = await gs(p); let c = s.px[0];
      await p.eval(POINTER('pointerdown', 42, c.x, c.y)); await p.sleep(40);
      s = await gs(p);
      ok(s.results.length === 1 && s.active === 1 && s.results[0].k !== 'miss', 'B 의 누름 한 번으로 열매 0 이 정확히 한 번 정해졌다 (' + J0(s.results[0]) + ')');
      ok(s.ptrs === 2, '두 손가락이 눌려 있다 (ptrs ' + s.ptrs + ')');
      await p.eval(POINTER('pointerdown', 42, c.x, c.y)); await p.sleep(30);                    // 같은 id 로 또 눌러도 다음 열매를 따지 않는다(바로 위가 아니니)
      ok((await gs(p)).results.length === 1, '열매 0 자리를 또 눌러도 더 정해지지 않는다');
      await p.eval(POINTER('pointerup', 42, c.x, c.y)); await p.sleep(30);
      ok((await gs(p)).ptrs === 1, 'B 를 떼면 A 만 남는다');
      // 열매 1: A 가 구석에서 열매 한가운데로 미끄러져 들어온다
      await wait(p, WINOPEN(1));
      await p.sleep(100);
      s = await gs(p); c = s.px[1];
      await p.touch('touchMove', c.x, c.y); await p.sleep(60);
      s = await gs(p);
      ok(s.results.length === 2 && s.results[1].k !== 'miss', 'A 의 훑기로 열매 1 이 정해졌다 (' + J0(s.results[1]) + ')');
      // 열매 2: B 를 창이 열리기 전에 한가운데에 올려 둔다(A 는 열매 1 자리에 그대로) → 창이 열리면 그 순간 가장자리 등급 한 번
      await wait(p, EARLY(2, 0.4));
      s = await gs(p); c = s.px[2];
      await p.eval(POINTER('pointerdown', 43, c.x, c.y)); await p.sleep(60);
      ok((await gs(p)).results.length === 2, '창이 열리기 전 B 의 누름은 아무것도 정하지 않는다');
      await wait(p, `SZF.opGold._state().active>=3`, 4000);
      s = await gs(p);
      ok(s.results[2] && s.results[2].k === 'good' && Math.abs(s.results[2].q - 0.4) < 1e-6 && s.results.length === 3, 'B 를 올려 둔 채 창이 열리면 가장자리 등급 한 번 (' + J0(s.results[2]) + ')');
      await p.sleep(250);
      ok((await gs(p)).results.length === 3 && (await gs(p)).active === 3, 'A 가 열매 1 위에 계속 서 있어도 다음 열매는 저절로 안 터진다');
      await p.eval(POINTER('pointerup', 43, c.x, c.y));
      await p.touch('touchEnd', 0, 0); await p.sleep(80);
      ok((await gs(p)).ptrs === 0, '둘 다 떼면 눌린 손가락 0');
      await shot(p, '15.18-a-mid');
    });
  }
  if (want('15.18') || want('15.18b')) {
    await rough('b pointercancel', async () => {
      let s = await gs(p), c = s.px[0];
      await wait(p, EARLY(0, 0.4));
      s = await gs(p); c = s.px[0];
      await p.eval(`window.__pid=0; document.querySelector('.szf-hs-gd .gd-field').addEventListener('pointerdown',function(e){window.__pid=e.pointerId;},true); 1`);
      await p.touch('touchStart', c.x, c.y); await p.sleep(50);
      ok((await gs(p)).ptrs === 1, '창이 열리기 전에 열매 위를 눌렀다');
      // 진짜 터치의 포인터 id 를 들어 두었다가 그 id 로 pointercancel 을 보낸다(CDP touchCancel 은 터치 점이 없어야 해서 p.touch 로 못 보낸다). 손가락은 물리적으로 아직 눌려 있다
      const pid = await p.eval(`window.__pid||0`);
      ok(pid !== 0 && (await gs(p)).ptrs === 1, '진짜 터치의 포인터 id 를 읽었다 (' + pid + ')');
      await p.eval(POINTER('pointercancel', pid, c.x, c.y)); await p.sleep(50);
      ok((await gs(p)).ptrs === 0, 'pointercancel 뒤 눌린 손가락 기록이 지워졌다(손가락은 아직 화면에 있다)');
      await wait(p, WINOPEN(0)); await p.sleep(350);
      s = await gs(p);
      await p.touch('touchEnd', 0, 0); await p.sleep(60);
      ok(s.results.length === 0 && s.active === 0, '취소된 손가락이 창이 열린 뒤 열매를 대신 따지 않는다 (결과 ' + s.results.length + ')');
      const pk = await pickOne(p, 0, 'touch', -0.03);
      note('이어서 정상 탭: ' + (pk.skipped ? 'skipped ' + JSON.stringify(pk.w) : J0(pk.res)));
      s = await gs(p);
      ok(s.results.length <= 1, '이어지는 탭은 한 번만 센다');
    });
  }
  if (want('15.18') || want('15.18c')) {
    await rough('c 밖으로 나갔다 돌아옴', async () => {
      await wait(p, `SZF.opGold._state().t>=0.2`);
      let s = await gs(p), fl = await fieldRect(p), c = s.px[0];
      const near = [Math.min(fl.r - 4, Math.max(fl.x + 4, c.x + (c.x > fl.cx ? -1 : 1) * 2.6 * c.r)), c.y];
      await p.touch('touchStart', near[0], near[1]); await p.sleep(40);
      // 창이 열리기 전에 열매 위를 지나가기 → 흔들릴 뿐
      await p.touch('touchMove', c.x, c.y); await p.sleep(40);
      ok((await gs(p)).results.length === 0, '창이 열리기 전에 열매를 지나가도 따지지 않는다');
      // 판 밖(머리줄 위)으로 나간다
      await p.touch('touchMove', c.x, Math.max(2, fl.y - 24)); await p.sleep(40);
      ok((await gs(p)).ptrs === 1, '판 밖으로 나가도 손가락은 계속 센다(잡힌 포인터)');
      await wait(p, WINOPEN(0)); await p.sleep(80);
      // 판 밖에서 열매 한가운데를 통과해 돌아온다
      await p.touch('touchMove', c.x, c.y); await p.sleep(60);
      s = await gs(p);
      ok(s.results.length === 1 && s.results[0].k !== 'miss', '밖에서 열매를 지나 돌아오면 정확히 한 번 딴다 (' + J0(s.results[0]) + ')');
      await p.touch('touchMove', c.x, fl.y - 20); await p.sleep(40); await p.touch('touchMove', c.x, c.y); await p.sleep(40);
      ok((await gs(p)).results.length === 1, '이미 딴 열매 자리를 다시 지나도 중복으로 세지 않는다');
      await p.touch('touchEnd', 0, 0); await p.sleep(60);
    });
  }
  if (want('15.18') || want('15.18d')) {
    await rough('d 놀이 중 판 크기 바뀜', async () => {
      // 640×640 화면에서 시작 → 층 본문을 520×360(눕힘) → 360×640(세움) → 눕힘 으로 바꾼다. 화면 크기를 바꾸는 CDP 호출이 없어, 관찰 대상(층 본문)의 크기를 바꾼다
      const SIZE = (w, h) => `(function(){ var s=document.querySelector('.szf-hs-gd').closest('.szf-screen'); s.style.cssText+='position:absolute;left:0;top:0;right:auto;bottom:auto;width:${w}px;height:${h}px;'; return 1; })()`;
      const CHECK = async (label) => {
        await p.sleep(250);
        const s = await gs(p), fr = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-hs-gd .gd-fr'),function(f){var q=f.getBoundingClientRect(); return {x:q.left+q.width/2,y:q.top+q.height/2};}))`);
        const bad = s.px.map((c, i) => Math.hypot(c.x - fr[i].x, c.y - fr[i].y)).filter(d => d > 1.5);
        ok(bad.length === 0, label + ': _state().px 가 그림 속 열매 자리와 같다 (어긋남 ' + bad.length + ')');
        return s;
      };
      await wait(p, `SZF.opGold._state().t>=0.2`);
      let s = await CHECK('시작(세로 정사각)');
      ok(s.wideLayout === false, '처음은 눕지 않았다');
      await p.eval(SIZE(520, 360)); s = await CHECK('가로로 눕힘');
      ok(s.wideLayout === true && s.px[0].x < s.px[6].x, '눕힌 판으로 바뀌었다 — 왼쪽에서 오른쪽으로 딴다');
      await shot(p, '15.18-d-a-wide');
      // 눕힌 자리에서 열매 0 을 딴다(옛 자리를 누르면 안 딴다)
      const old = s.px[0];
      await wait(p, WINOPEN(0)); s = await gs(p);
      let pk = await pickOne(p, 0, 'touch', -0.0);
      ok(pk.res && pk.res.k !== 'miss', '눕힌 판에서 그려진 자리의 열매 0 을 땄다 (' + J0(pk.res) + ')');
      await p.eval(SIZE(360, 640)); s = await CHECK('다시 세움');
      ok(s.wideLayout === false && s.px[0].y > s.px[6].y, '세운 판으로 돌아왔다');
      await shot(p, '15.18-d-b-tall');
      await wait(p, WINOPEN(1)); pk = await pickOne(p, 1, 'touch', 0.0);
      ok(pk.res && pk.res.k !== 'miss', '세운 판에서 열매 1 을 땄다 (' + J0(pk.res) + ')');
      // 손가락을 댄 채 눕힌다 → 눌린 손가락은 버려진다(옛 자리에서 자기 마음대로 열매를 따지 않는다)
      await wait(p, EARLY(2, 0.5));
      s = await gs(p); let c = s.px[2];
      await p.touch('touchStart', c.x, c.y); await p.sleep(50);
      await p.eval(SIZE(520, 360)); s = await CHECK('손가락을 댄 채 눕힘');
      ok(s.ptrs === 0, '눕히면 눌려 있던 손가락 기록이 지워진다 (ptrs ' + s.ptrs + ')');
      await wait(p, WINOPEN(2)); await p.sleep(250);
      s = await gs(p);
      ok(s.results.length === 2 && s.active === 2, '지워진 손가락이 새 자리의 열매를 대신 따지 않는다');
      await p.touch('touchEnd', 0, 0); await p.sleep(60);
      pk = await pickOne(p, 2, 'touch', 0.0);
      ok(pk.res && pk.res.k !== 'miss', '눕힌 판에서 다시 탭해 열매 2 를 땄다 (' + J0(pk.res) + ')');
    }, [640, 640]);
  }
  if (want('15.18') || want('15.18e')) {
    await rough('e 손가락을 댄 채 탭 숨김', async () => {
      await wait(p, EARLY(0, 0.5));
      let s = await gs(p), c = s.px[0];
      await p.touch('touchStart', c.x, c.y); await p.sleep(50);
      ok((await gs(p)).ptrs === 1, '창이 열리기 전에 열매 위를 눌렀다');
      await p.eval(`Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}}); Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'hidden';}}); document.dispatchEvent(new Event('visibilitychange')); 1`);
      await p.sleep(200);
      const h1 = await gs(p);
      ok(h1.ptrs === 0, '숨기는 순간 눌린 손가락 기록을 버린다 (ptrs ' + h1.ptrs + ')');
      await p.sleep(1600);
      const h2 = await gs(p);
      ok(Math.abs(h2.t - h1.t) < 0.001 && h2.results.length === 0, '숨은 동안 시계가 서 있고 아무것도 안 터졌다');
      await p.eval(`delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); 1`);
      await wait(p, WINOPEN(0)); await p.sleep(300);
      s = await gs(p);
      ok(s.results.length === 0 && s.active === 0, '돌아온 뒤 창이 열려도 예전에 눌렀던 손가락이 열매를 대신 따지 않는다');
      await p.touch('touchEnd', 0, 0); await p.sleep(60);
      ok((await gs(p)).ptrs === 0, '손가락을 떼도 문제 없다');
      const pk = await pickOne(p, 0, 'touch', -0.0);
      ok(pk.skipped || (pk.res && pk.res.k !== 'miss'), '이어서 정상 탭 (' + (pk.skipped ? 'skipped' : J0(pk.res)) + ')');
    });
  }

  /* ───────── 15.19 일부만 상한에 눌린 땅 ───────── */
  const CASES19 = [['15.19', 'ice', 2, 'hand'], ['15.19b', 'foundry', 2, 'hand'], ['15.19c', 'ice', 1, 'auto']];
  for (const [num, kind, lv, how] of CASES19) {
    if (!(want('15.19') || want(num))) continue;
    console.log('— ' + num + ' 일부만 상한에 눌린 땅 ' + kind + ' Lv' + lv + ' (' + how + ')');
    await boot(p, 360, 640, { gdOnly: true, kind, lv, bump: DONE_BEFORE });
    const env = await J(p, `JSON.stringify(SZF.outpostOps.view('m01').env)`);
    const bo = buildOut({ id: 'm01', lv, kind, sec: 1, pal: env.pal, phi: env.phi, remote: true, created: env.created, claim: Date.now(), capH: 8, now: Date.now() }, { ext: true, food: true });
    const mods = bo.base.m.map(m => (m[0] === 'gh' ? GHM.slice() : m.slice()));
    mods.forEach(m => { m[3] = 0; });
    await p.eval(`SZF.save.commit(function(s){ var b=s.bs.b.m01; b.m=${JSON.stringify(mods)}; b.w=40; b.f=60; }); 1`);
    const wk = await J(p, `JSON.stringify(SZF.outpostOps.gold.view('m01').st)`);
    ok(wk && wk.work, '온실이 일한다 (모듈 ' + mods.length + '개, φ ' + env.phi + ')');
    await openFarm(p, 'm01');
    await openGoldViaRow(p);
    await p.sleep(400);
    if (how === 'auto') { await tapSel(p, '.szf-hs-gd .hs-auto', '자동'); await p.waitFor(`SZF.opGold._state().phase==='result'`, 8000); }
    else {
      // 점수 0.7~0.9 (별 2 = 8시간 등급): 열매마다 박자보다 조금(0.1초) 늦게 딴다
      const r = await playHand(p, { mode: 'touch', dt: 0.1 });
      note('손 판 점수 ' + r.s.score.toFixed(2));
    }
    await p.sleep(1000);
    await shot(p, num + '-a-result');
    const chips = await CHIPS(p), st = await J(p, `JSON.stringify(SZF.opGold._state())`);
    const exp = await J(p, `(function(){ var b=SZF.save.get().bs.b.m01, env=SZF.outpostOps.view('m01').env, now=SZF.now(); var S=SZFO.steady(b,env,now); var off=Object.assign({},b,{bmt:0,bmq:0}); var S0=SZFO.steady(off,env,now); var sum=function(o){return o.prp+o.aly+o.dat;};
      var capped=['prp','aly','dat'].filter(function(k){return S.rate[k]>S.rateCapped[k]+1e-9;}), free=['prp','aly','dat'].filter(function(k){return S.rateCapped[k]>1e-9&&S.rate[k]<=S.rateCapped[k]+1e-9;});
      return JSON.stringify({pct:sum(S0.rateCapped)>0?(sum(S.rateCapped)-sum(S0.rateCapped))/sum(S0.rateCapped):0, rate:S.bump.rate, capped:capped, free:free, bmq:b.bmq}); })()`);
    const shown = Math.round(100 * exp.pct);
    note('실제 증가율 ' + (100 * exp.pct).toFixed(2) + '% → 반올림 ' + shown + ' · 표 ' + (100 * exp.rate) + '% · 눌린 산출 ' + exp.capped + ' / 자유 ' + exp.free + ' · 등급 ' + exp.bmq + ' · 칩 ' + chips.map(c => c.k + '[' + c.t + ']').join(' '));
    if (kind === 'ice' && lv === 2 || kind === 'foundry') ok(exp.capped.length >= 1 && exp.free.length >= 1, '일부만 상한에 눌린 땅이다');
    const rt = chips.filter(c => c.k === 'rt');
    if (shown >= 1) {
      ok(rt.length === 1 && rt[0].t.replace(/\D/g, '') === String(shown), '생산 칩이 실제 반올림 값 +' + shown + '% 를 보인다 ("' + (rt[0] && rt[0].t) + '")');
      ok(!rt.some(c => /10/.test(c.t)), '표의 +10% 가 아니다');
    } else ok(rt.length === 0, '반올림이 0 이면 생산 칩이 없다');
    ok(chips.some(c => c.k === 'gr') && chips.some(c => c.k === 'hr'), '성장·시간 칩은 그대로 있다');
    if (how === 'hand') ok(exp.bmq === 2, '손 등급 풍작(×1.25)이다 (bmq ' + exp.bmq + ')');
    await audit(p, '.szf-hs-gd .hs-card', 'ko', num + ' 결과 카드');
    ERRS(p, num);
    results.push(num);
  }

  if (results.length === 0) throw new Error('황금 수확 검사 실패: 실행된 묶음이 0 이다 — ONLY=' + JSON.stringify(ONLY) + ' 에 맞는 묶음이 없다 (15.1~15.16)');
  console.log('묶음 통과: ' + results.join(', '));
}
function J0(x) { return x ? x.k + ' q=' + (+x.q).toFixed(2) : 'null'; }
