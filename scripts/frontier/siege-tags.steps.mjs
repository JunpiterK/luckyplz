// 성채전 태그·시트 글 잘림 점검(말줄임·가로 넘침·터치 44px). 사용: LANGS=ko,es VW=360 VH=640 SHOT=1 node scripts/frontier/shot.mjs scripts/frontier/siege-tags.steps.mjs
// 연합전 탭의 성채전 밖 카드(szf-sub·szf-chip)는 이 점검 대상이 아니다 — 'sg-' 로 시작하는 항목의 지적만 성채전 몫이다.
import { installFake, openOffline } from './siege-fake.mjs';
import os from 'node:os';
import path from 'node:path';
const H = 3600000, DAY = 86400000;
const OFF = { wed: 2*DAY + 12*H, sat9: 5*DAY + 9*H, sat12: 5*DAY + 12*H, sun13: 6*DAY + 13*H, sun2158: 6*DAY + 21*H + 58*60000, sun2201: 6*DAY + 22*H + 60000, mon: 7*DAY + 10*H };
// 프로필을 만들고(소속·진행·시계), 흉내 서버를 설치한 뒤 연합전 탭을 연다
async function prep(p, w, h, off, scn, o){
  o = o || {};
  await openOffline(p, '/games/frontier/?dev=siege' + (o.q || ''), { w, h, dpr: o.dpr || 1, settle: 2200, mobile: o.mobile });
  await p.waitFor('window.SZF && SZF.siegeUI', 8000);
  await p.eval(`(function(){
    SZF.save.commit(function(s){ s.mis.m01={s:7,b:1,t:1,f:1}; s.mis.m02={s:7,b:1,t:1,f:1}; s.mis.m03={s:7,b:1,t:1,f:1}; s.sec.open=${o.open||2}; s.res.prp=1200;s.res.aly=900;s.res.dat=300; });
    ${o.lang ? 'SZF.setLang("' + o.lang + '");' : ''}
    SZF.ui.calm = true; history.back = function(){};
    var w = SZFS.phaseAt(Date.now()).week; window.__W = w + ${o.dw || 0};
    window.__T = SZFS.weekStartMs(window.__W) + ${off};
    SZF._setNow(function(){ return window.__T; });
    return 0; })()`);
  await installFake(p, Object.assign({ bloc: 'commons' }, scn || {}));
  if(o.pre) await p.eval(o.pre);
  if(o.tab !== null) await p.eval(`SZF.ui.tabs.show("${o.tab || 'war'}", true); 0`);
  await p.sleep(o.wait || 900);
}
const LANGS = (process.env.LANGS || 'ko,en,ja,zh,es,pt').split(',');
const W = +(process.env.VW || 360), Hh = +(process.env.VH || 640);
const A = { 2: { owner: 'commons', weeks: 3, atk: { league: 4 } }, 3: { owner: 'league', weeks: 12, atk: { commons: 3 }, def: 8 }, 4: { owner: 'choir', weeks: 1 }, 5: { owner: 'assembly', weeks: 2 } };
const B = { 2: { owner: 'commons', weeks: 1 }, 3: { owner: 'commons', weeks: 24 }, 4: { owner: 'league', weeks: 24, atk: { commons: 3 } }, 5: { owner: 'commons', weeks: 12 } };
const L = { 2: { owner: 'commons', weeks: 3, pending: true, fresh: false }, 3: { owner: 'league', weeks: 12, pending: true, fresh: false }, 4: { owner: 'commons', weeks: 24, pending: true, fresh: false }, 5: { owner: 'assembly', weeks: 2, pending: true, fresh: false } };
const K = { 2: { owner: 'commons', weeks: 3, keeper: 'WWWWWWWWWWWWWWWWWWWW' }, 3: { owner: 'league', weeks: 12, keeper: '가나다라마바사아자차카타파하가나다라마바' }, 4: { owner: 'commons', weeks: 24, keeper: 'mmmmmmmmmmmmmmmmmmmm' }, 5: { owner: 'assembly', weeks: 2, keeper: 'ABCDEFGHIJKLMNOPQRST' } };
const JU = { 2: { owner: 'commons', weeks: 3 }, 3: { owner: 'league', weeks: 12 }, 4: { owner: 'choir', weeks: 1 }, 5: { owner: 'commons', weeks: 24 } };
const results = (o) => [{ sec: 2, prev: 'league', owner: 'commons', flipped: true, keeper: 'WWWWWWWWWWWWWWWWWWWW' }, { sec: 3, prev: 'commons', owner: 'commons', flipped: false, keeper: '가나다라마바사아자차카타파하가나다라마바' }, { sec: 4, prev: 'commons', owner: 'choir', flipped: true }, { sec: 5, prev: 'assembly', owner: 'assembly', flipped: false }];
const STATES = [
  ['target', OFF.sat12, { uid: 'u1', keeps: A, targets: { commons: 3 }, my: { target: 3 } }, null],
  ['ours', OFF.sat12, { uid: 'u1', keeps: B, targets: { commons: 4 }, my: { target: 4 } }, null],
  ['ours_weeks', OFF.sat12, { uid: 'u1', keeps: B, targets: { commons: 4 }, my: { target: 4, keeper_of: [3] } }, null],
  ['late', OFF.sat12, { uid: 'u1', keeps: L, targets: { commons: 3 }, my: { target: 3 } }, null],
  ['keeper', OFF.sat12, { uid: 'u1', keeps: K, targets: { commons: 3 }, my: { target: 3, keeper_of: [2, 4] } }, null],
  ['guestfull', OFF.sat12, { uid: null, keeps: A, targets: { commons: 3 }, pot: 6, potFull: true }, 'guest'],
  ['judged', OFF.sun2201, { uid: 'u1', phase: 'judged', keeps: JU, targets: { commons: 3 }, my: { target: 3, keeper_of: [2], share_ready: true }, last: { week: 'cur', judged_ago_ms: 60000, results: results() } }, null]
];
const probe = (root) => `(function(){
  var out=[], root=${root};
  if(!root) return JSON.stringify([{bad:'no-root'}]);
  var vw=document.documentElement.clientWidth, seen=0;
  root.querySelectorAll('*').forEach(function(e){
    var r=e.getBoundingClientRect(); if(r.width<=0||r.height<=0) return;
    var cs=getComputedStyle(e); if(cs.visibility==='hidden'||cs.display==='none') return;
    var txt=(e.childNodes.length&&Array.from(e.childNodes).some(function(n){return n.nodeType===3&&n.textContent.trim()}))?e.textContent.trim().slice(0,28):'';
    var bad=[];
    if(txt){ seen++;
      if((cs.overflowX!=='visible') && e.scrollWidth>e.clientWidth+1) bad.push('clipX '+e.scrollWidth+'>'+e.clientWidth);
      if(cs.textOverflow==='ellipsis' && e.scrollWidth>e.clientWidth+0.5) bad.push('ellipsis');
      if((cs.overflowY!=='visible') && e.scrollHeight>e.clientHeight+1) bad.push('clipY '+e.scrollHeight+'>'+e.clientHeight);
      if(/\u2026|\.\.\./.test(e.textContent) && e.textContent.trim().length<60 && /[\u2026]$/.test(e.textContent.trim())) bad.push('endsWithEllipsisChar');
      if(r.right>vw+0.5||r.left<-0.5) bad.push('offscreenX '+Math.round(r.left)+'..'+Math.round(r.right));
    }
    var tap=e.matches('button,a,input,select,[role=button],.sg-row,.szf-btn,.szf-ib,.szf-chip[tabindex]');
    if(tap && (r.height<43.5||r.width<43.5)) bad.push('tap '+Math.round(r.width)+'x'+Math.round(r.height));
    if(bad.length) out.push({ c:(e.className&&e.className.baseVal===undefined?e.className:e.tagName).toString().slice(0,40), t:txt, bad:bad.join(',') });
  });
  return JSON.stringify({ n:seen, issues:out });
})()`;
const FAIL = [];
export default async function (p) {
  for (const lg of LANGS) for (const [nm, off, scn, kind] of STATES) {
    await prep(p, W, Hh, off, scn, { lang: lg });
    if (kind === 'guest') {
      await p.eval('(function(){ try{ SZF.siege.stock("prp",200); }catch(e){} return 0 })()'); await p.sleep(400);
    }
    await p.eval('__fake.bump(25000); SZF.siegeNet.refresh({force:true}); 0'); await p.sleep(900);
    const war = JSON.parse(await p.eval(probe('document.querySelector(".szf-wr-tab")')));
    const log = (where, r) => { let is = r.issues || r; if (where === 'card') is = is.filter((x) => /^sg-/.test(x.c));   /* 성채전 밖 카드는 제외 */ console.log(lg, nm, where, 'texts', r.n, 'issues', is.length, is.length ? JSON.stringify(is.slice(0, 6)) : ''); if (is.length) FAIL.push([lg, nm, where, is.length].join(' ')); };
    log('card', war);
    // keep sheets
    for (const sec of [2, 3, 4, 5]) {
      await p.eval('SZF.siegeUI.openKeep(' + sec + '); 0'); await p.sleep(600);
      const sh = JSON.parse(await p.eval(probe('document.querySelector(".sg-sheet")||document.querySelector(".szf-sheet")')));
      log('sheet' + sec, sh);
      await p.eval('Array.from(document.querySelectorAll(".sg-sheet .szf-ib")).forEach(function(b){b.click()}); 0'); await p.sleep(350);
    }
    if (process.env.SHOT && ['es', 'ja'].includes(lg)) await p.shot(path.join(os.tmpdir(), 'siege_tags_' + W + '_' + lg + '_' + nm + '.png'));
  }
  console.log('FAILS', FAIL.length, JSON.stringify(FAIL)); console.log(JSON.stringify(p.errors).slice(0, 300));
}
