/* 은하 개척 — 개척지 네 번째 조각의 기지 화면(OUTPOST_YARD.md 2.2·2.5·2.6·5.6, 9.2) 진짜 입력 검사. 14번 묶음.

     ONLY=14.1 SHOTS=<폴더> node scripts/frontier/shot.mjs scripts/frontier/outpost-yard.steps.mjs     (한 번에 4분을 넘기지 않게 ONLY 로 나눈다)

   오직 CDP 터치·마우스·키만으로 '하려는 일'을 한다. SZF.outpostOps.* / SZFO.* 는 한 번도 '하는 데' 쓰지 않는다(읽기 전용 관찰만).
   문서에 적힌 일회용 준비(이것만 예외): 저장을 localStorage 에 미리 심는다 · 시계를 UTC 정오로 고정한다 · 짓는 시간을 기다리지 않으려고 완공 시각을 당겨 심는다 ·
   놀이 화면을 닫는 것은 SZF.opPod/opRover.close() (놀이 화면 자체의 검사는 10·11번 묶음이 한다).
   '내려놓는' 모든 동작(카드 누르기·칸 누르기·✓·말풍선 단추·수확 단추·도움말)은 진짜 터치·마우스다.
   놀이를 해 본 저장은 nw: 7 · nw2: 3 도 같이 심는다 — '새 건물이 열렸어요' 알림이 트레이를 밀어 손가락 아래에서 카드가 움직이지 않게(알림을 시험하는 14.1·14.2 만 뺀다).

     14.1  포드를 해 본 사람(360×640): 신호등 카드 알림(토스트·트레이가 밀림·NEW) → 짓기 → 완공 → 말풍선 한 줄 + 포드 단추 → 누르면 포드 화면이 열린다 · 차고 카드는 아직 잠김
     14.2  포드·탐사차 둘 다 해 본 사람: 알림 한 번에 비트 3 · 차고 짓기 → 말풍선 → 탐사차 단추 → 탐사차 화면
     14.3  안내 중인 새 사람: 두 카드가 트레이에 아예 없다 · 도움말 낱말 줄 3 · 수확 단추는 예전 그대로 → 건너뛰면 두 카드가 잠긴 채 나타나고 도움말 줄이 5가 된다
     14.4  안내는 끝났고 놀이는 안 해 본 사람: 잠긴 두 카드에 선 아이콘(포드·탐사차) · 누르면 그 놀이를 하라는 한 줄 + 작전판 단추가 한 번 맥박 · NEW·알림·저장 키 없음
     14.5  먼 곳(트리톤 φ 0.0011): 카드가 열리고 신호등·차고가 전지 없이도 '일하는 중'이다
     14.6.1 ~ 14.6.4  320×568 · 360×640 · 가로 폰 740×360 · PC 1280×800(마우스·Esc): 트레이·말풍선 셋·도움말·단추 44px
     14.7 ~ 14.12  320×568 에서 언어별(ja zh es pt en ko) 글자 넘침: 토스트·트레이·도움말·확인 바·말풍선 셋
     14.13 옛 저장 바이트 불변 · 판 3/2/1(짓기 → 3 · 철거 → 내려감)
     14.14 풍작: 일하는 온실의 금빛 반짝임 · 말풍선 한 줄 · 수확 단추 금빛 점은 '익은 것 없음 + 준비됨'일 때만 · 눌러 온실 카드가 열린다 · 아직 3번 못 거둔 사람은 예전 그대로 */

const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';
const want = n => !ONLY || ONLY.split(',').some(o => o === String(n) || String(n).indexOf(o + '.') === 0);   /* ONLY=13.6 은 13.6.1~3 을 모두 돌린다 */
const FAILS = [];
const ok = (c, msg) => { if (!c) throw new Error('마당 검사 실패: ' + msg); console.log('  ok  ' + msg); };
/* 관찰형 검사: 어긋나면 기록하고 그 묶음을 끝까지 돌린 뒤 한꺼번에 실패시킨다 */
const chk = (c, msg) => { if (c) console.log('  ok  ' + msg); else { console.log('  FAIL ' + msg); FAILS.push(msg); } };
const note = msg => console.log('  ..  ' + msg);
const J = async (p, js) => { const v = await p.eval(js); return v == null ? null : JSON.parse(v); };

const RECT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return null; var r=e.getBoundingClientRect(), c=getComputedStyle(e); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2,vis:c.visibility,disp:c.display,op:+c.opacity,hid:!!e.hidden,cls:e.className});})()`;
const HIT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return 'none'; var r=e.getBoundingClientRect(); var x=r.left+r.width/2, y=r.top+r.height/2; if(x<0||y<0||x>innerWidth||y>innerHeight) return 'offscreen'; var t=document.elementFromPoint(x,y); if(!t) return 'null'; if(e===t||e.contains(t)) return 'ok'; return 'covered:'+(t.className||t.tagName)+'';})()`;
const rect = (p, sel, i) => J(p, RECT(sel, i));
let MOUSE = false;
async function tapAt(p, x, y) {
  if (!MOUSE) { await p.tap(x, y); await p.sleep(40); return; }
  await p.mouse(x, y, 'mouseMoved'); await p.sleep(30); await p.mouse(x, y, 'mousePressed'); await p.sleep(60); await p.mouse(x, y, 'mouseReleased'); await p.sleep(60);
}
async function tapSel(p, sel, what, i) {
  const h = await p.eval(HIT(sel, i));
  ok(h === 'ok', what + ' 한가운데가 실제로 눌린다 (' + h + ')');
  const r = await rect(p, sel, i);
  await tapAt(p, r.cx, r.cy);
  return r;
}
const CELL = (x, y) => `.szf-op-c[data-x="${x}"][data-y="${y}"]`;
const tapCell = (p, x, y, what) => tapSel(p, CELL(x, y), what || ('칸 (' + x + ',' + y + ')'));
const toastTxt = p => p.eval(`[].map.call(document.querySelectorAll('.szf-h-toast *'),function(e){return e.innerText||''}).join('|')`);
const bsOf = p => J(p, `JSON.stringify(SZF.save.get().bs||null)`);
const resOf = p => J(p, `JSON.stringify(SZF.save.get().res)`);
const baseOf = async (p, id) => { const b = await bsOf(p); return (b && b.b && b.b[id || 'm01']) || null; };
const viewOf = (p, id) => J(p, `JSON.stringify(SZF.outpostOps.view(${JSON.stringify(id || 'm01')}))`);
const T = (p, key, v) => p.eval(`SZF.t(${JSON.stringify(key)}, ${JSON.stringify(v || {})})`);

let HOOK = null;
async function shot(p, name) { if (HOOK) await HOOK(p, name); if (SHOTS) await p.shot(SHOTS + '/' + (HOOK && HOOK.tag ? HOOK.tag + '-' : '') + name + '.png'); }

/* ───────── 저장 심기 ───────── */
const FIX = Date.UTC(2026, 11, 12, 12, 0, 0);
const OLD = FIX - 600e3;
const PIN = `(function(){var b=${FIX},s=Date.now(); SZF._setNow(function(){return b+(Date.now()-s);}); return b;})()`;
const pin = p => p.eval(PIN);
const SAVE = lang => ({ v: 2, rev: 1, created: FIX - 3600e3, upd: FIX, lastSeen: FIX, res: { prp: 20, aly: 900, dat: 30 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 1 }, mis: { m01: { s: 1, b: 30000, t: 2, f: 0 } }, col: [{ id: 'm01', b: 'ice', lv: 1 }], claim: FIX, set: { lang: lang || 'ko' } });
const M = (c, x, y) => [c, x, y, OLD, 0];
/* 모듈 배치. 바위 없는 8칸(레벨 1): (1,6)(4,6)(2,5)(3,5)(1,5)(4,5)(4,4)(3,4) — 허브는 (2,6)(3,6) */
const L_BASE = [M('ha', 1, 6), M('rt', 2, 5), M('rt', 3, 5), M('sm', 4, 5)];                                            /* 거주·제련로 있음 → 분석실·공방 카드가 열린다(패널 없음 → 거울은 잠김) */
const L_ALL = L_BASE.concat([M('lb', 1, 5), M('fb', 4, 6), M('so', 3, 4), M('mi', 4, 4)]);                                /* 7종 8채: 여섯 칸 넘게 서로 다른 열 */
const L_MIR = [M('ha', 1, 6), M('so', 3, 5), M('so', 4, 5), M('so', 4, 4)];                                              /* 거울 자리 (3,4): 패널 (3,5)·(4,4) 가 닿는다 */
const L_FAR = [M('ha', 1, 6), M('rt', 2, 5), M('rt', 3, 5), M('lb', 1, 5), M('fb', 4, 6)];
const NEWBIE = lang => { const s = SAVE(lang); const old = FIX - 600e3;
  s.bs = { v: 1, kit: 1, kc: 0, gift: 1, nb: 0, fk: 0, hv: 0, hvk: 0, ar: 0, tut: 15,
    b: { m01: { t: old, n: 1, su: 0, vg: 1, w: 0, f: 0, tun: 0, tq: 0, sv: 0, acc: { prp: 0, aly: 0, dat: 0 },
      m: [['so', 2, 5, old, 0], ['so', 4, 4, old, 0], ['tu', 4, 5, 0, 0], ['tu', 3, 5, 0, 0], ['ha', 1, 6, old, 0], ['gh', 1, 5, old, 0, 0, 0, 0, 0, 0, 0]] } } };
  return s; };

function mkSave(o) {
  o = o || {};
  const id = o.id || 'm01', s = SAVE(o.lang), one = { s: 1, b: 30000, t: 2, f: 0 };
  s.col = [{ id, b: o.kind || 'ice', lv: o.lv || 1 }];
  if (id !== 'm01') { s.sec = { open: 4 }; s.mis = { m01: one }; s.mis[id] = one; }
  s.res = { prp: o.prp == null ? 20 : o.prp, aly: o.aly == null ? 900 : o.aly, dat: o.dat == null ? 30 : o.dat };
  if (o.claim != null) s.claim = o.claim;
  s.bs = { v: 1, kit: o.kit == null ? 1 : o.kit, kc: Object.keys(s.mis).length,   /* 미션 별로 받는 키트 몫(kits())을 이미 받은 것으로 — 열 때 재고가 몰래 늘지 않게 */
     gift: 1, nb: o.nb || 0, fk: 0, hv: 0, hvk: 0, ar: 0, tut: o.tut == null ? 2047 : o.tut,
    b: {} };
  s.bs.b[id] = { t: FIX, n: 1, su: 0, vg: 1, w: 0, f: 0, tun: 0, tq: 0, sv: 0, acc: { prp: 0, aly: 0, dat: 0 }, m: (o.mods || []).map(q => q.slice()) };
  if (o.kq != null) s.bs.b[id].kq = o.kq;
  if (o.ot) s.bs.ot = o.ot;
  if (o.nw) s.bs.nw = o.nw;
  if (o.pod) Object.assign(s.bs, o.pod);
  return s;
}
/* 일회용 시작: 저장 심기 → 시계 고정 → 개척지 열기 */
async function openLab(p, w, h, o) {
  o = o || {};
  const id = o.id || 'm01';
  await p.open('/games/frontier/?dev=map', { w, h, dpr: 2, settle: o.settle == null ? 1800 : o.settle, clear: true, mobile: o.mobile, storage: { lp_stat_me: '1', szf_save: o.save || mkSave(o) } });
  await pin(p);
  if (o.noOpen) return;
  await p.eval(`SZF.outpost.open(${JSON.stringify(id)})`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
  await p.sleep(o.after == null ? 900 : o.after);
}
async function closeOutpost(p) { await p.eval(`SZF.outpost.close()`); await p.sleep(700); }

/* 트레이 카드가 화면에 완전히 보이지 않으면 손가락(또는 마우스 휠)으로 넘긴다 */
async function showCard(p, id) {
  for (let i = 0; i < 8; i++) {
    const r = await rect(p, `.szf-op-card[data-id="${id}"]`);
    ok(!!r, '카드 ' + id + ' 가 트레이에 있다');
    const vw = +(await p.eval('innerWidth'));
    const tr = await rect(p, '.szf-op-tray');
    if (r.x >= tr.x - 0.5 && r.x + r.w <= tr.x + tr.w + 1 && r.x >= 0 && r.x + r.w <= vw + 1) return r;
    if (MOUSE) { await p.mouse(tr.cx, tr.cy, 'mouseMoved'); await p.eval(`document.querySelector('.szf-op-tray').scrollBy({left:${r.x < tr.x ? -200 : 200}})`); await p.sleep(300); continue; }
    const y = tr.cy, dir = r.x < tr.x ? 1 : -1, x0 = dir > 0 ? tr.x + 40 : tr.x + tr.w - 40;
    await p.touch('touchStart', x0, y);
    for (let k = 1; k <= 8; k++) { await p.touch('touchMove', x0 + dir * k * 30, y); await p.sleep(16); }
    await p.touch('touchEnd', 0, 0); await p.sleep(500);
  }
  throw new Error('마당 검사 실패: 카드 ' + id + ' 를 화면에 올릴 수 없다');
}
const freeCells = p => J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-op-c.is-free'),function(e){return [+e.dataset.x,+e.dataset.y];}))`);
const trayIds = p => J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-op-card'),function(c){return c.dataset.id+(c.classList.contains('is-lock')?':lock':'')+(c.classList.contains('has-new')?':new':'');}))`);
const builtAt = (p, code, x, y, id) => p.eval(`(function(){var b=SZF.save.get().bs; var m=b&&b.b&&b.b[${JSON.stringify(id || 'm01')}]&&b.b[${JSON.stringify(id || 'm01')}].m; var n=SZF.now(); return !!(m&&m.some(function(q){return q[0]===${JSON.stringify(code)}&&q[1]===${x}&&q[2]===${y}&&q[3]<=n;}));})()`);
const hasMod = (p, code, x, y, id) => p.eval(`(function(){var b=SZF.save.get().bs; var m=b&&b.b&&b.b[${JSON.stringify(id || 'm01')}]&&b.b[${JSON.stringify(id || 'm01')}].m; return !!(m&&m.some(function(q){return q[0]===${JSON.stringify(code)}&&q[1]===${x}&&q[2]===${y};}));})()`);

/* ───────── 글자 넘침 감사: 작전판 TEXT_AUDIT 를 베끼고 뿌리를 이 조각의 것으로 바꿨다 ─────────
   바꾼 곳: ① 뿌리 목록 ② 트레이는 좌우로 밀어 보는 상자라 '화면 밖 · 상자 밖'으로 보이는 카드는 그 자리에서는 건너뛴다(밀어서 보인 위치마다 다시 잰다) */
const ROOTS = '.szf-op-tray, .szf-op-bub, .szf-lab, .szf-op-act, .szf-op-cfm, .szf-op-helpbox, .szf-h-toast, .szf-op-fl';
const TEXT_AUDIT = (lang, roots) => `(function(){
  var roots=[].slice.call(document.querySelectorAll(${JSON.stringify(roots || ROOTS)})), bad=[], ell=[], vw=innerWidth, n=0;
  function shown(e, stop){ for(var a=e; a && a!==stop; a=a.parentElement){ var c=getComputedStyle(a); if(a.hidden||c.display==='none'||c.visibility==='hidden'||+c.opacity<0.05) return false; } return true; }
  roots.forEach(function(root){
    if(!shown(root, document.documentElement)) return;
    var w=document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), t;
    while((t=w.nextNode())){
      var s=t.nodeValue.replace(/[ \\t\\n\\r]+/g,' ').trim(); if(!s) continue;
      var e=t.parentElement; if(!e || !shown(e, root.parentElement)) continue;
      var rg=document.createRange(); rg.selectNodeContents(t); var rr=rg.getBoundingClientRect(); if(rr.width<1||rr.height<1) continue;
      var tray=e.closest('.szf-op-tray');
      if(tray){ var tb=tray.getBoundingClientRect(); if(rr.left<tb.left-0.5||rr.right>tb.right+0.5) continue; }
      n++;
      var who='['+s.slice(0,28)+'] '+(e.tagName.toLowerCase())+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ').slice(0,2).join('.'):'');
      if(${JSON.stringify(lang)}!=='ko' && /[가-힣]/.test(s)) bad.push('한글이 샜다: '+who);
      if(rr.left<-0.5||rr.right>vw+0.5) bad.push('화면 밖: '+who+' '+Math.round(rr.left)+'..'+Math.round(rr.right));
      var fs=parseFloat(getComputedStyle(e).fontSize)||12, r0=rg.getClientRects()[0], lh=(r0&&r0.height)||rr.height, tolY=Math.max(2, (lh-fs*0.8)/2+1), abs=false;
      for(var b=e; b && b!==root.parentElement; b=b.parentElement){
        var cs=getComputedStyle(b), clipX=cs.overflowX!=='visible', clipY=cs.overflowY!=='visible', btn=b.tagName==='BUTTON';
        var wasAbs=abs;
        if(/absolute|fixed/.test(cs.position)) abs=true;
        if(cs.maxWidth!=='none' && !clipX && !btn && !wasAbs){
          var cr=b.getBoundingClientRect();
          if(rr.left<cr.left-1.5||rr.right>cr.right+1.5) bad.push('상자보다 넓다: '+who+' 글자 '+Math.round(rr.left)+'..'+Math.round(rr.right)+' 상자 '+Math.round(cr.left)+'..'+Math.round(cr.right)+' ('+(b.className&&typeof b.className==='string'?b.className.split(' ')[0]:b.tagName)+')');
        }
        if(!(clipX||clipY||btn)) continue;
        var br=b.getBoundingClientRect(), scr=/auto|scroll/.test(cs.overflowX+cs.overflowY);
        var outX=rr.left<br.left-1.5||rr.right>br.right+1.5, outY=rr.top<br.top-tolY||rr.bottom>br.bottom+tolY;
        if(btn && !(clipX||clipY) && wasAbs){ continue; }
        if((outX&&(clipX||btn)) || (outY&&(clipY||btn))){
          if(scr){ }
          else if(outX&&clipX&&cs.textOverflow==='ellipsis') ell.push(who);
          else bad.push((clipX||clipY?'잘림':'단추 밖')+': '+who+' 글자 '+Math.round(rr.left)+'..'+Math.round(rr.right)+'×'+Math.round(rr.top)+'..'+Math.round(rr.bottom)+' 상자 '+Math.round(br.left)+'..'+Math.round(br.right)+'×'+Math.round(br.top)+'..'+Math.round(br.bottom));
        }
        if(clipX||clipY) break;
      }
    }
  });
  return JSON.stringify({bad:bad, ell:ell, n:n});
})()`;

/* 눈에 보이는 단추(작업 바·말풍선·시트)가 44px 이상이고 화면 안에 있는가 */
async function btnAudit(p, sel, label) {
  const a = await J(p, `(function(){var out=[]; [].forEach.call(document.querySelectorAll(${JSON.stringify(sel)}),function(b){var r=b.getBoundingClientRect(), c=getComputedStyle(b); if(b.hidden||c.display==='none'||c.visibility==='hidden'||r.width===0) return; out.push({n:(b.className||'').toString().slice(0,24),w:r.width,h:r.height,x:r.left,y:r.top,r:r.right,b:r.bottom});}); return JSON.stringify({o:out,vw:innerWidth,vh:innerHeight});})()`);
  a.o.forEach(b => {
    if (/szf-op-stock/.test(b.n)) return;                  /* 키트 칩은 36 폭 + 눌림 영역 확장(::after) — 작전판 검사와 같은 예외 */
    chk(b.w >= 44 - 0.5 && b.h >= 44 - 0.5, label + ': ' + b.n + ' 가 44px 이상이다 (' + Math.round(b.w) + '×' + Math.round(b.h) + ')');
    chk(b.x >= -0.5 && b.r <= a.vw + 0.5 && b.y >= -0.5 && b.b <= a.vh + 0.5, label + ': ' + b.n + ' 가 화면 안에 있다');
  });
  return a;
}
const noHScroll = (p, label) => p.eval(`document.documentElement.scrollWidth <= innerWidth + 1`).then(v => chk(v, label + ': 가로로 넘치지 않는다'));

/* ───────── 이 조각의 저장·배치 ───────── */
const GH = (x, y) => ['gh', x, y, OLD, 0, 0, 0, 0, 0, 0, 0];
const YB = L_BASE;                                                                         /* 거주·제련로 · 전력 둘 — 신호등·차고 자리(1,5)(4,6)(3,4)가 이어진 빈 칸 */
const YG = [M('ha', 1, 6), M('rt', 2, 5), M('rt', 3, 5), GH(1, 5)];                      /* 일하는 온실 하나(측정으로 확인: 전부 work) */
const Y_ALL = YG.concat([M('be', 4, 6), M('ga', 3, 4)]);                                   /* 온실 + 신호등 + 차고 */
const Y_FAR = [M('ha', 1, 6), M('rt', 2, 5), M('rt', 3, 5), M('be', 1, 5), M('ga', 4, 6)];
const SEEN = { nw: 7, nw2: 3 };                                                            /* 알림이 이미 끝난 저장 */

/* 저장: mkSave + 놀이 흔적(pod_tu · rv_f) · 본 것 · 풍작 · 판 번호. o.pod 에 계정 숫자 키들을 더 얹을 수 있다 */
function ySave(o) {
  o = o || {};
  const id = o.id || 'm01', mods = o.mods || YB;
  const s = mkSave(Object.assign({}, o, { mods }));
  const bs = s.bs;
  bs.v = mods.some(q => q[0] === 'be' || q[0] === 'ga') ? 3 : mods.some(q => q[0] === 'lb' || q[0] === 'fb' || q[0] === 'mi') ? 2 : 1;
  if (o.podTu) bs.pod_tu = 1;
  if (o.rvF) bs.rv_f = 1;
  if (o.seen) Object.assign(bs, SEEN);
  if (o.hv != null) bs.hv = o.hv;
  if (o.bump) { bs.b[id].bmt = FIX + o.bump.ms; bs.b[id].bmq = o.bump.q; bs.b[id].bmn = 1; }
  if (o.pod2) Object.assign(bs, o.pod2);
  return s;
}
const openY = (p, w, h, o) => openLab(p, w, h, Object.assign({}, o, { save: ySave(o) }));
const toastHas = async (p, txt) => (await toastTxt(p)).includes(txt);
const bubText = p => p.eval(`(document.querySelector('.szf-op-bub .ln')||{innerText:''}).innerText.replace(/\\s+/g,' ').trim()`);
const cardInfo = (p, id) => J(p, `(function(){var c=document.querySelector('.szf-op-card[data-id="${id}"]'); if(!c) return JSON.stringify(null); var pr=c.querySelector('.pr'); return JSON.stringify({lock:c.classList.contains('is-lock'),max:c.classList.contains('is-max'),nw:c.classList.contains('has-new'),dot:!!c.querySelector('i.nw'),p:pr?pr.dataset.p||'':'',svg:!!(pr&&pr.querySelector('svg')),sp:!!(pr&&pr.querySelector('.szf-op-sp')),label:c.getAttribute('aria-label')});})()`);
const helpKeys = p => J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-op-helpbox .it2 .k'),function(k){return k.dataset.id+':'+k.querySelector('b').textContent;}))`);
const tileOf = (p, x, y, id) => p.eval(`(SZF.outpostOps.view(${JSON.stringify(id || 'm01')}).st.tiles||{})['${x},${y}']||''`);
const pullDone = (p, code) => p.eval(`SZF.save.commit(function(x){ x.bs.b.m01.m.forEach(function(q){ if(q[0]===${JSON.stringify(code)}) q[3]=${OLD}; }); })`);

/* 새 카드를 처음 놓는 흐름: 카드 → 확인 바 → ✓ → 저장에 코드가 생긴다 */
async function placeCard(p, id, code, x, y) {
  const free = await freeCells(p);
  ok(free.some(c => c[0] === x && c[1] === y), '빈 칸 (' + x + ',' + y + ') 이 있다');
  await tapCell(p, x, y, '빈 칸 (' + x + ',' + y + ')'); await p.sleep(350);
  await showCard(p, id);
  await tapSel(p, '.szf-op-card[data-id="' + id + '"]', id + ' 카드'); await p.sleep(500);
  ok(await p.eval(`!document.querySelector('.szf-op-cfm').hidden`), id + ': 확인 바(✓)가 떴다');
  await shot(p, '14-confirm-' + id);
  await tapSel(p, '.szf-op-cok', '✓ 단추');
  await p.waitFor(`SZF.save.get().bs.b.m01.m.some(function(q){return q[0]===${JSON.stringify(code)}&&q[1]===${x}&&q[2]===${y};})`, 4000);
  ok(true, id + ' 를 놓았다(저장에 ' + code + ')');
}
/* 말풍선의 놀이 단추: 한 줄 + 44px 이상 + 이름표 → 누르면 그 놀이 화면 */
async function bubbleGo(p, x, y, kind, line, label, open) {
  if (!open) await tapCell(p, x, y, kind + ' 건물 칸');
  try { await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.go.${kind}')`, 3000); }
  catch (e) { note('말풍선 상태: ' + (await p.eval(`(function(){var b=document.querySelector('.szf-op-bub'); return b?b.outerHTML.slice(0,600):'none';})()`)) + ' / tile ' + (await tileOf(p, x, y))); await shot(p, '14-bubble-missing-' + kind); throw e; }
  await p.sleep(300);
  const ln = await bubText(p);
  ok(ln === line, '말풍선 한 줄이 "' + line + '" 이다 (' + ln + ')');
  const b = await rect(p, '.szf-op-bub .bt.go.' + kind);
  ok(b.w >= 44 && b.h >= 44, kind + ' 단추가 44px 이상이다 (' + Math.round(b.w) + '×' + Math.round(b.h) + ')');
  const lab = await p.eval(`document.querySelector('.szf-op-bub .bt.go.${kind}').getAttribute('aria-label')`);
  ok(lab === label, kind + ' 단추 이름표가 "' + label + '" 이다 (' + lab + ')');
  ok(await p.eval(`!!document.querySelector('.szf-op-bub .bt.go.${kind} svg')`), kind + ' 단추에 선 아이콘이 있다');
  await shot(p, '14-bubble-' + kind);
  await tapSel(p, '.szf-op-bub .bt.go.' + kind, kind + ' 놀이 단추');
  const api = kind === 'pod' ? 'SZF.opPod' : 'SZF.opRover';
  await p.waitFor(`${api}.isOpen()`, 4000); await p.sleep(800);
  ok(true, kind + ' 놀이 화면이 열렸다');
  ok(await p.eval(`!document.querySelector('.szf-op-bub')`), '말풍선이 닫혔다(놀이가 열리기 전에 closeBub)');
  await shot(p, '14-play-' + kind);
  await p.eval(`${api}.close()`); await p.waitFor(`!${api}.isOpen()`, 4000); await p.sleep(700);
  ok(await p.eval(`!!document.querySelector('.szf-op-c.is-open')`), '놀이를 닫으면 기지 화면이 그대로 열려 있다');
}

/* ───────── 14.1 ───────── */
async function t141(p) {
  await openY(p, 360, 640, { podTu: 1, pod2: { nw: 7 }, after: 0 });
  const tNew = await T(p, 'op.ui.newCards');
  await p.waitFor(`document.querySelector('.szf-h-toast') && document.querySelector('.szf-h-toast').innerText.indexOf(${JSON.stringify(tNew)})>=0`, 2500);
  ok(true, '열자 토스트 "' + tNew + '" 한 줄이 떴다');
  await p.sleep(1300);
  const nd = await p.eval(`document.querySelector('.szf-op-tray').dataset.nudged||''`);
  ok(/bea/.test(nd) && !/gar/.test(nd), '알려 준 카드는 신호등뿐이다 (nudged=' + nd + ')');
  const bea = await cardInfo(p, 'bea'), gar = await cardInfo(p, 'gar');
  ok(bea && !bea.lock && bea.nw && bea.dot, '신호등 카드가 열렸고 NEW 점이 있다 ' + JSON.stringify(bea));
  ok(gar && gar.lock && !gar.nw, '차고 카드는 잠겨 있고 NEW 가 없다(탐사차를 안 해 봄) ' + JSON.stringify(gar));
  const r = await rect(p, '.szf-op-card[data-id="bea"]');
  ok(r.x >= 0 && r.x + r.w <= 360.5, '신호등 카드가 손가락 없이도 화면 안에 보인다 (' + Math.round(r.x) + '..' + Math.round(r.x + r.w) + ')');
  const b0 = await bsOf(p);
  ok((b0.nw2 | 0) === 1 && b0.nw === 7 && b0.v === 1, '알림은 계정에 한 번: nw2 비트 1 이 저장됐고 nw(7)는 그대로, 아직 bs.v 1 (nw2 ' + b0.nw2 + ', nw ' + b0.nw + ', v ' + b0.v + ')');
  await shot(p, '14.1-a-tray-new');
  await placeCard(p, 'bea', 'be', 1, 5);
  ok((await bsOf(p)).v === 3, '신호등을 놓은 commit 에서 bs.v 가 3 이 됐다');
  ok(((await bsOf(p)).nw2 | 0) === 1, '무장·놓기는 nw2 를 더 바꾸지 않는다');
  const left = (await J(p, `JSON.stringify(SZF.save.get().bs.b.m01.m.filter(function(q){return q[0]==='be';})[0])`))[3] - (await p.eval(`SZF.now()`));
  note('공사 남은 시간 ' + Math.round(left / 1000) + '초');
  await shot(p, '14.1-b-building');
  await tapCell(p, 1, 5, '공사 중 신호등 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub')`, 3000); await p.sleep(300);
  ok(await p.eval(`!document.querySelector('.szf-op-bub .bt.go') && !document.querySelector('.szf-op-bub .ln')`), '공사 중 말풍선에는 놀이 단추도 한 줄도 없다');
  await pullDone(p, 'be');
  await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.go.pod')`, 5000);
  ok(true, '열려 있던 말풍선이 완공되자 스스로 다시 그려져 놀이 단추가 생겼다(다시 그리기 열쇠)');
  ok((await tileOf(p, 1, 5)) === 'work', '다 지어진 신호등이 일한다(tile work)');
  await bubbleGo(p, 1, 5, 'pod', await T(p, 'op.ui.beaOn'), await T(p, 'op.bd.pod'), true);
  const c2 = await cardInfo(p, 'bea');
  ok(c2 && c2.max, '신호등 카드는 하나뿐이라 지금 최대(×) 표시다');
  await shot(p, '14.1-c-after-play');
}
/* ───────── 14.2 ───────── */
async function t142(p) {
  await openY(p, 360, 640, { podTu: 1, rvF: 1, pod2: { nw: 7 }, after: 0 });
  const tNew = await T(p, 'op.ui.newCards');
  await p.waitFor(`document.querySelector('.szf-h-toast') && document.querySelector('.szf-h-toast').innerText.indexOf(${JSON.stringify(tNew)})>=0`, 2500);
  await p.sleep(1300);
  const nd = await p.eval(`document.querySelector('.szf-op-tray').dataset.nudged||''`);
  ok(/bea/.test(nd) && /gar/.test(nd), '두 카드가 한 번의 알림에 같이 알려졌다 (nudged=' + nd + ')');
  const b0 = await bsOf(p);
  ok((b0.nw2 | 0) === 3 && b0.nw === 7, '본 것: nw2 비트 1·2 = 3, nw 는 그대로 (nw2 ' + b0.nw2 + ')');
  const ids = await trayIds(p);
  note('트레이: ' + ids.join(' '));
  ok(ids.some(s => /^bea:new$/.test(s)) && ids.some(s => /^gar:new$/.test(s)), '두 카드에 NEW 점이 있다');
  const order = ids.map(s => s.split(':')[0]);
  ok(order.indexOf('mir') >= 0 ? order.indexOf('bea') === order.indexOf('mir') + 1 && order.indexOf('gar') === order.indexOf('bea') + 1 : order.indexOf('gar') === order.indexOf('bea') + 1, '트레이 순서: … mir · bea · gar · rtg 앞에 둘이 이어서 있다 (' + order.join(' ') + ')');
  await shot(p, '14.2-a-tray-new');
  await placeCard(p, 'gar', 'ga', 4, 6);
  ok((await bsOf(p)).v === 3, '차고를 놓은 commit 에서 bs.v 3');
  await pullDone(p, 'ga'); await p.sleep(1500);
  ok((await tileOf(p, 4, 6)) === 'work', '다 지어진 차고가 일한다(전력·일꾼 0 인데도)');
  await bubbleGo(p, 4, 6, 'rover', await T(p, 'op.ui.garOn'), await T(p, 'op.bd.rover'));
  /* 신호등도 이어서 */
  await placeCard(p, 'bea', 'be', 1, 5);
  await pullDone(p, 'be'); await p.sleep(1500);
  await bubbleGo(p, 1, 5, 'pod', await T(p, 'op.ui.beaOn'), await T(p, 'op.bd.pod'));
  await shot(p, '14.2-b-both');
}
/* ───────── 14.3 ───────── */
async function t143(p) {
  await openLab(p, 360, 640, { save: NEWBIE('ko'), after: 0 });
  await p.sleep(1600);
  const ids0 = await trayIds(p);
  note('트레이(안내 중): ' + ids0.join(' '));
  ok(!ids0.some(s => /^(bea|gar)/.test(s)), '안내 중에는 신호등·차고 카드가 트레이에 아예 없다');
  const n0 = await p.eval(`document.querySelectorAll('.szf-op-card').length`);
  ok(ids0.length === n0 && n0 >= 11 && n0 <= 14, '트레이 카드 수는 예전과 같다 (' + n0 + '장)');
  await tapSel(p, '.szf-op-hp', '도움말 단추'); await p.sleep(500);
  const hk0 = await helpKeys(p);
  note('도움말 낱말 줄: ' + hk0.join(' '));
  const vis0 = await p.eval(`(function(){var e=document.querySelector('.szf-op-helpbox .it2'); return !e.hidden && getComputedStyle(e).display!=='none';})()`);
  chk(!vis0, '안내 중에는 도움말의 새 건물 줄 자체가 숨어 있다');
  ok(hk0.length === 3 && !hk0.some(s => /bea|gar/.test(s)), '도움말 낱말은 셋 그대로(lab·fab·mir)');
  await shot(p, '14.3-a-help');
  await tapSel(p, '.szf-op-hp', '도움말 닫기'); await p.sleep(300);
  const hv = await J(p, `JSON.stringify({gold:document.querySelector('.szf-op-a.harvest').classList.contains('gold'),hid:document.querySelector('.szf-op-a.harvest').hidden,after:getComputedStyle(document.querySelector('.szf-op-a.harvest'),'::after').content})`);
  ok(!hv.gold, '수확 단추에 금빛 점(gold)이 없다 — 풍작은 안내가 끝나야 열린다');
  if (!hv.hid) {
    await tapSel(p, '.szf-op-a.harvest', '수확 단추'); await p.sleep(500);
    ok(!(await p.eval(`SZF.opFarm.isOpen()`)), '익은 것이 없고 풍작도 못 여는 사람이 수확 단추를 눌러도 온실 카드가 안 열린다(예전 그대로)');
  }
  await shot(p, '14.3-b-guide');
  /* 건너뛰기 → 두 카드가 잠긴 채 나타난다 */
  await tapSel(p, '.szf-op-skip', '건너뛰기'); await p.sleep(1500);
  const ids1 = await trayIds(p);
  note('트레이(건너뛴 뒤): ' + ids1.join(' '));
  ok(ids1.some(s => /^bea:lock/.test(s)) && ids1.some(s => /^gar:lock/.test(s)), '건너뛰자 두 카드가 잠긴 채 나타났다');
  ok(!ids1.some(s => /^(bea|gar).*new/.test(s)), '잠긴 카드에는 NEW 점이 없다');
  await tapSel(p, '.szf-op-hp', '도움말 단추(건너뛴 뒤)'); await p.sleep(500);
  const hk1 = await helpKeys(p);
  note('도움말 낱말 줄(건너뛴 뒤): ' + hk1.join(' '));
  ok(hk1.length === 5 && hk1.some(s => /^bea:/.test(s)) && hk1.some(s => /^gar:/.test(s)), '두 카드가 트레이에 있으니 도움말 낱말이 다섯이 됐다');
  ok(hk1.some(s => s === 'bea:' + '포드 과녁 · 감속선') && hk1.some(s => s === 'gar:' + '탐사차 전지 +2'), '두 낱말의 글이 맞다');
  await shot(p, '14.3-c-help-after');
}
/* ───────── 14.4 ───────── */
async function t144(p) {
  await openY(p, 360, 640, { pod2: { nw: 7 }, after: 0 });   /* nw 7: 세 번째 조각 카드의 알림은 이미 끝난 사람 */
  await p.sleep(1700);
  const tNew = await T(p, 'op.ui.newCards');
  ok(!(await toastHas(p, tNew)), '잠긴 카드는 알리지 않는다(토스트 없음)');
  const ids = await trayIds(p);
  note('트레이: ' + ids.join(' '));
  ok(ids.some(s => /^bea:lock$/.test(s)) && ids.some(s => /^gar:lock$/.test(s)), '두 카드가 보이고 잠겨 있다 · NEW 없음');
  const b = await cardInfo(p, 'bea'), g = await cardInfo(p, 'gar');
  ok(b.p === 'pod' && b.svg && !b.sp, '신호등 카드의 잠금 표시는 포드 선 아이콘이다(아틀라스 그림이 아니다) ' + JSON.stringify(b));
  ok(g.p === 'rover' && g.svg && !g.sp, '차고 카드의 잠금 표시는 탐사차 선 아이콘이다 ' + JSON.stringify(g));
  const b0 = await bsOf(p);
  ok(!('nw2' in b0), '저장에 nw2 키가 없다(알림을 안 했으니 처음 쓸 때까지 생기지 않는다)');
  await shot(p, '14.4-a-locked');
  await showCard(p, 'bea');
  const tPod = await T(p, 'op.why.needPod'), tRv = await T(p, 'op.why.needRover'), tGen = await T(p, 'op.ui.need', { m: await T(p, 'op.mod.bea') });
  await tapSel(p, '.szf-op-card[data-id="bea"]', '잠긴 신호등 카드');
  const an = await p.eval(`document.querySelector('.szf-op-a.board').getAnimations().length`);
  const hid = await p.eval(`document.querySelector('.szf-op-a.board').hidden`);
  chk(hid || an > 0, '작전판 단추가 한 번 맥박한다 (animations ' + an + ', 숨김 ' + hid + ')');
  note(hid ? '작전판 단추가 숨어 있어 맥박은 못 본다' : '작전판 단추 맥박 확인');
  await p.sleep(250);
  const t1 = await toastTxt(p);
  ok(t1.includes(tPod), '신호등 카드를 누르면 "' + tPod + '" (' + t1.slice(0, 50) + ')');
  ok(!t1.includes(tGen), '일반 문장("' + tGen + '")이 아니다');
  ok(!(await p.eval(`!document.querySelector('.szf-op-cfm').hidden`)), '확인 바가 뜨지 않는다(무장 안 됨)');
  await shot(p, '14.4-b-need-pod');
  await p.sleep(1700);
  await showCard(p, 'gar');
  await tapSel(p, '.szf-op-card[data-id="gar"]', '잠긴 차고 카드'); await p.sleep(250);
  const t2 = await toastTxt(p);
  ok(t2.includes(tRv), '차고 카드를 누르면 "' + tRv + '" (' + t2.slice(0, 50) + ')');
  await shot(p, '14.4-c-need-rover');
  const b1 = await bsOf(p);
  ok(!('nw2' in b1), '눌러 봐도 nw2 가 생기지 않는다');
  /* 작전판을 열어 포드를 해 볼 길이 실제로 있다 */
  const bd = await J(p, `JSON.stringify({hid:document.querySelector('.szf-op-a.board').hidden})`);
  note('작전판 단추 ' + (bd.hid ? '숨김' : '보임'));
}
/* ───────── 14.5 ───────── */
async function t145(p) {
  await openY(p, 360, 780, { mods: Y_FAR, id: 'm19', podTu: 1, rvF: 1, seen: true, dat: 60, after: 1800 });
  ok(await p.eval(`/트리톤/.test(document.querySelector('.szf-op').innerText)`), '열린 곳이 트리톤이다');
  const ids = await trayIds(p);
  note('트리톤 트레이: ' + ids.join(' '));
  ok(ids.some(s => /^bea$/.test(s)) && ids.some(s => /^gar$/.test(s)) || ids.some(s => /^bea:max$/.test(s)), '트리톤: 두 카드가 있다(열림)');
  ok(!ids.some(s => /^mir/.test(s)), '트리톤: 거울 카드는 없다');
  const v = await viewOf(p, 'm19');
  ok((v.st.tiles['1,5']) === 'work' && (v.st.tiles['4,6']) === 'work', '트리톤: 신호등·차고가 전지 없이도 일한다(tile ' + v.st.tiles['1,5'] + '/' + v.st.tiles['4,6'] + ')');
  await shot(p, '14.5-a-triton');
  await tapCell(p, 1, 5, '트리톤 신호등 칸');
  await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.go.pod')`, 3000); await p.sleep(300);
  ok((await bubText(p)) === await T(p, 'op.ui.beaOn'), '트리톤 신호등 말풍선 한 줄이 있다');
  await shot(p, '14.5-b-bubble');
  await tapCell(p, 1, 5, '닫기'); await p.sleep(300);
  await tapCell(p, 4, 6, '트리톤 차고 칸');
  await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.go.rover')`, 3000); await p.sleep(300);
  await shot(p, '14.5-c-bubble-garage');
  await noHScroll(p, '트리톤');
}
/* ───────── 14.6 ───────── */
async function sizeRun(p, w, h, tag, o) {
  o = o || {};
  MOUSE = !!o.mouse;
  await openY(p, w, h, { mods: Y_ALL, podTu: 1, rvF: 1, seen: true, hv: 3, bump: { ms: 7.5 * 3600e3, q: 2 }, dat: 60, mobile: o.mobile, after: 1500 });
  await shot(p, '14.6-' + tag + '-a-open');
  for (const id of ['bea', 'gar']) {
    const r = await showCard(p, id);
    ok(r.w >= 40, tag + ': ' + id + ' 카드가 트레이 안에 온전히 보인다 (' + Math.round(r.x) + '..' + Math.round(r.x + r.w) + ')');
  }
  await shot(p, '14.6-' + tag + '-b-tray');
  await btnAudit(p, '.szf-op-act > *', tag + ' 작업 바');
  const a0 = await J(p, TEXT_AUDIT('ko'));
  chk(a0.bad.length === 0, tag + ': 트레이·작업 바 글자가 안 넘친다 ' + a0.bad.join(' / '));
  await tapSel(p, '.szf-op-hp', tag + ' 도움말 단추'); await p.sleep(450);
  const hk = await helpKeys(p);
  ok(hk.length === 5, tag + ': 도움말 낱말이 다섯이다 (' + hk.join(' ') + ')');
  const hb = await rect(p, '.szf-op-helpbox');
  chk(hb.x >= -0.5 && hb.x + hb.w <= w + 0.5 && hb.y >= -0.5 && hb.y + hb.h <= (+(await p.eval('innerHeight'))) + 0.5, tag + ': 도움말 상자가 화면 안에 통째로 있다 (' + Math.round(hb.x) + '..' + Math.round(hb.x + hb.w) + ' × ' + Math.round(hb.y) + '..' + Math.round(hb.y + hb.h) + ')');
  await shot(p, '14.6-' + tag + '-c-help');
  const a1 = await J(p, TEXT_AUDIT('ko'));
  chk(a1.bad.length === 0, tag + ': 도움말 글자가 안 넘친다 ' + a1.bad.join(' / '));
  await tapSel(p, '.szf-op-hp', tag + ' 도움말 닫기'); await p.sleep(300);
  /* 말풍선 셋 */
  for (const q of [[4, 6, 'be', 'pod'], [3, 4, 'ga', 'rover'], [1, 5, 'gh', null]]) {
    await p.sleep(300);
    await tapCell(p, q[0], q[1], q[2] + ' 칸'); await p.sleep(650);
    const b = await rect(p, '.szf-op-bub');
    ok(!!b, tag + ': ' + q[2] + ' 말풍선이 열렸다');
    chk(b.x >= -0.5 && b.x + b.w <= w + 0.5 && b.y >= -0.5, tag + ': ' + q[2] + ' 말풍선이 화면 안에 있다 (' + Math.round(b.x) + '..' + Math.round(b.x + b.w) + ', y ' + Math.round(b.y) + ')');
    await btnAudit(p, '.szf-op-bub .bt', tag + ' ' + q[2] + ' 말풍선 단추');
    if (q[3]) chk(await p.eval(`!!document.querySelector('.szf-op-bub .bt.go.${q[3]}')`), tag + ': ' + q[2] + ' 말풍선에 ' + q[3] + ' 단추가 있다');
    else chk((await bubText(p)).indexOf('1.25') >= 0, tag + ': 온실 말풍선에 풍작 ×1.25 한 줄이 있다 (' + (await bubText(p)) + ')');
    const a2 = await J(p, TEXT_AUDIT('ko'));
    chk(a2.bad.length === 0, tag + ': ' + q[2] + ' 말풍선 글자가 안 넘친다 ' + a2.bad.join(' / '));
    await shot(p, '14.6-' + tag + '-d-bub-' + q[2]);
    await tapCell(p, q[0], q[1], q[2] + ' 칸(닫기)'); await p.sleep(300);
  }
  /* 놀이 단추 → 화면 → 닫기 */
  await tapCell(p, 4, 6, '신호등 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.go.pod')`, 3000); await p.sleep(300);
  await tapSel(p, '.szf-op-bub .bt.go.pod', tag + ' 포드 단추');
  await p.waitFor(`SZF.opPod.isOpen()`, 4000); await p.sleep(900);
  await shot(p, '14.6-' + tag + '-e-pod');
  if (o.mouse) {
    await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(800);
    ok(!(await p.eval(`SZF.opPod.isOpen()`)), tag + ': Esc 한 번으로 포드 화면이 닫힌다');
    ok(await p.eval(`!!document.querySelector('.szf-op')`), tag + ': 개척지는 그대로 열려 있다');
    await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(900);
    ok(!(await p.eval(`!!document.querySelector('.szf-op')`)), tag + ': Esc 한 번 더로 개척지가 닫힌다');
  } else {
    await p.eval(`SZF.opPod.close()`); await p.waitFor(`!SZF.opPod.isOpen()`, 4000); await p.sleep(600);
  }
  await noHScroll(p, tag);
}
const t1461 = async p => { try { await sizeRun(p, 320, 568, '320x568'); } finally { MOUSE = false; } };
const t1462 = async p => { try { await sizeRun(p, 360, 640, '360x640'); } finally { MOUSE = false; } };
const t1463 = async p => { try { await sizeRun(p, 740, 360, '740x360'); } finally { MOUSE = false; } };
const t1464 = async p => { try { await sizeRun(p, 1280, 800, '1280x800', { mouse: true, mobile: false }); } finally { MOUSE = false; } };

/* ───────── 14.7 ~ 14.12 : 언어별 글자 넘침 ───────── */
const tLang = (lang) => async function (p) {
  const seen = { bad: [], ell: [], n: 0, at: 0 };
  HOOK = async (pp, name) => {
    const a = await J(pp, TEXT_AUDIT(lang));
    seen.n += a.n; seen.at++;
    a.bad.forEach(b => { const m = name + ' · ' + b; if (seen.bad.indexOf(m) < 0) seen.bad.push(m); });
    a.ell.forEach(b => { const m = name + ' · ' + b; if (seen.ell.indexOf(m) < 0) seen.ell.push(m); });
  };
  HOOK.tag = '14.L-' + lang;
  MOUSE = false;
  try {
    /* 1) 두 카드가 막 열린 사람: 알림 토스트 · 트레이 · 도움말 · 확인 바 */
    await openY(p, 320, 568, { podTu: 1, rvF: 1, pod2: { nw: 7 }, lang, after: 0 });
    ok((await p.eval(`SZF.lang`)) === lang, '언어가 ' + lang + ' 이다');
    await p.sleep(500);
    await shot(p, 'a-open-toast');
    await p.sleep(2200);
    for (const id of ['bea', 'gar']) { await showCard(p, id); await shot(p, 'b-tray-' + id); }
    await btnAudit(p, '.szf-op-act > *', lang + ' 작업 바');
    await tapSel(p, '.szf-op-hp', '도움말 단추'); await p.sleep(500);
    await shot(p, 'c-help');
    await tapSel(p, '.szf-op-hp', '도움말 닫기'); await p.sleep(300);
    await tapCell(p, 1, 5, '신호등 자리'); await p.sleep(350);
    await showCard(p, 'bea');
    await tapSel(p, '.szf-op-card[data-id="bea"]', '신호등 카드'); await p.sleep(550);
    await shot(p, 'd-confirm-bea');
    await tapSel(p, '.szf-op-cno', '취소'); await p.sleep(350);
    await tapCell(p, 4, 6, '차고 자리'); await p.sleep(350);
    await showCard(p, 'gar');
    await tapSel(p, '.szf-op-card[data-id="gar"]', '차고 카드'); await p.sleep(550);
    await shot(p, 'e-confirm-gar');
    await tapSel(p, '.szf-op-cno', '취소'); await p.sleep(350);
    /* 2) 다 지은 기지: 말풍선 셋(신호등·차고·풍작 온실) · 잠긴 카드 문장 */
    await openY(p, 320, 568, { mods: Y_ALL, podTu: 1, rvF: 1, seen: true, hv: 3, bump: { ms: 7.5 * 3600e3, q: 2 }, lang, after: 600 });
    for (const q of [[4, 6, 'f-bubble-bea'], [3, 4, 'g-bubble-gar'], [1, 5, 'h-bubble-gh']]) {
      await tapCell(p, q[0], q[1], q[2]); await p.sleep(600);
      await shot(p, q[2]);
      await tapCell(p, q[0], q[1], q[2] + ' 닫기'); await p.sleep(300);
    }
    await openY(p, 320, 568, { lang, after: 600 });
    await p.sleep(1700);
    await showCard(p, 'bea');
    await tapSel(p, '.szf-op-card[data-id="bea"]', '잠긴 신호등 카드'); await p.sleep(250);
    await shot(p, 'i-need-pod');
    await p.sleep(1700);
    await showCard(p, 'gar');
    await tapSel(p, '.szf-op-card[data-id="gar"]', '잠긴 차고 카드'); await p.sleep(250);
    await shot(p, 'j-need-rover');
    ok(await p.eval(`['op.ui.beaOn','op.ui.garOn','op.ui.bumpOn','op.help.bea','op.help.gar','op.why.needPod','op.why.needRover','op.mod.bea','op.mod.gar'].every(function(k){return SZF.t(k,{m:'1.25',h:8})!==k;})`), lang + ': 새 낱말이 모두 번역돼 있다(키 그대로가 아니다)');
  } finally { HOOK = null; }
  note(lang + ': 잰 자리 ' + seen.at + '곳 · 글자 ' + seen.n + '개');
  seen.ell.forEach(m => console.log('  !!  말줄임표(글자가 잘려 … 로 보인다): ' + m));
  seen.bad.forEach(m => console.log('  !!  ' + m));
  ok(seen.at >= 9 && seen.n >= 40, lang + ': 충분히 쟀다 (' + seen.at + '곳, 글자 ' + seen.n + '개)');
  chk(seen.bad.length === 0, lang + ': 320px 에서 보이는 글자가 화면·단추·상자 밖으로 나가지 않고 한글이 새지 않는다 (' + seen.bad.length + '건)');
  chk(seen.ell.length === 0, lang + ': 320px 에서 말줄임표로 잘린 글자가 없다 (' + seen.ell.length + '건)');
  await noHScroll(p, lang);
};

/* ───────── 14.13 ───────── */
async function t1413(p) {
  /* (a) 옛 v1 저장: 새 키가 하나도 없다 → 열어도 바이트가 그대로 → 신호등을 놓으면 3 → 철거하면 1 */
  const save = ySave({ mods: L_BASE, podTu: 1, seen: false, pod2: { nw: 7 } });
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 2200, clear: true, storage: { lp_stat_me: '1', szf_save: save } });
  await pin(p);
  const b00 = await bsOf(p);
  ok(!('nw2' in b00) && !('gd_d' in b00) && !('bmt' in b00.b.m01) && b00.v === 1, '옛 저장이 그대로 읽힌다: nw2·gd_d·bmt 없음, bs.v 1');
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000); await p.sleep(3200);
  const b01 = await bsOf(p);
  note('열고 난 키: ' + Object.keys(b01).filter(k => !(k in b00)).join(',') + ' / nw2 ' + b01.nw2);
  ok((b01.nw2 | 0) === 1, '열자 알림이 한 번 일어나 nw2 만 새로 생겼다(신호등 카드가 열렸다)');
  ok(!('bmt' in b01.b.m01) && !('bmq' in b01.b.m01) && !('bmn' in b01.b.m01) && !('gd_d' in b01), '풍작·황금 키는 쓰기 전에는 생기지 않는다');
  ok(b01.v === 1, '안 지었으니 bs.v 는 1 이다');
  await placeCard(p, 'bea', 'be', 1, 5);
  ok((await bsOf(p)).v === 3, '신호등을 놓으면 bs.v 가 3');
  await pullDone(p, 'be'); await p.sleep(1200);
  /* 철거 → 1 로 내려간다 */
  await tapCell(p, 1, 5, '신호등 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.rm')`, 3000); await p.sleep(300);
  await tapSel(p, '.szf-op-bub .bt.rm', '철거(무장)'); await p.sleep(400);
  await tapSel(p, '.szf-op-bub .bt.rm', '철거(확인)'); await p.sleep(800);
  ok(!(await hasMod(p, 'be', 1, 5)), '신호등이 철거됐다');
  ok((await bsOf(p)).v === 1, '철거하니 bs.v 가 1 로 내려갔다');
  await shot(p, '14.13-a-v1');
  /* (b) 분석실이 이미 있는 v2 저장: 신호등을 놓으면 3, 철거하면 2 */
  const s2 = ySave({ mods: L_BASE.concat([M('lb', 1, 5)]), podTu: 1, seen: true });
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 2200, clear: true, storage: { lp_stat_me: '1', szf_save: s2 } });
  await pin(p);
  ok((await bsOf(p)).v === 2, '분석실이 있는 저장은 v 2 다');
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000); await p.sleep(1500);
  await placeCard(p, 'bea', 'be', 4, 6);
  ok((await bsOf(p)).v === 3, 'v 2 저장에 신호등을 놓으면 3');
  await pullDone(p, 'be'); await p.sleep(1200);
  await tapCell(p, 4, 6, '신호등 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.rm')`, 3000); await p.sleep(300);
  await tapSel(p, '.szf-op-bub .bt.rm', '철거(무장)'); await p.sleep(400);
  await tapSel(p, '.szf-op-bub .bt.rm', '철거(확인)'); await p.sleep(800);
  ok((await bsOf(p)).v === 2, '철거하니 2 로 내려갔다(분석실이 남아 있다)');
  await shot(p, '14.13-b-v2');
}

/* ───────── 14.14 ───────── */
async function t1414(p) {
  /* (a) 풍작이 살아 있다: 반짝임 · 말풍선 한 줄 · 금빛 점은 없다(준비됨이 아니다) */
  await openY(p, 360, 640, { mods: Y_ALL, podTu: 1, rvF: 1, seen: true, hv: 3, bump: { ms: 7 * 3600e3 + 1800e3, q: 2 }, after: 1500 });
  ok((await tileOf(p, 1, 5)) === 'work', '온실이 일한다(tile work)');
  const g = await J(p, `JSON.stringify({cls:document.querySelector('.szf-op-c[data-x="1"][data-y="5"] .szf-op-mod').className, content:getComputedStyle(document.querySelector('.szf-op-c[data-x="1"][data-y="5"] .szf-op-mod'),'::after').content, anim:getComputedStyle(document.querySelector('.szf-op-c[data-x="1"][data-y="5"] .szf-op-mod'),'::after').animationName})`);
  ok(/is-bump/.test(g.cls) && /is-work/.test(g.cls), '풍작 중 일하는 온실에 is-bump 가 붙었다 (' + g.cls + ')');
  ok(g.content !== 'none' && g.anim === 'szfOpBump', '옅은 금빛 반짝임(::after · szfOpBump)이 그려진다');
  const others = await p.eval(`!document.querySelector('.szf-op-c[data-x="3"][data-y="4"] .szf-op-mod.is-bump') && !document.querySelector('.szf-op-c[data-x="4"][data-y="6"] .szf-op-mod.is-bump')`);
  ok(others, '다른 건물에는 반짝임이 없다');
  await shot(p, '14.14-a-shimmer');
  await tapCell(p, 1, 5, '풍작 중 온실 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub')`, 3000); await p.sleep(400);
  const want = await T(p, 'op.ui.bumpOn', { m: '1.25', h: 8 });
  const ln = await bubText(p);
  ok(ln === want, '온실 말풍선 한 줄이 "' + want + '" 이다 (' + ln + ')');
  ok(await p.eval(`!!document.querySelector('.szf-op-bub .bt.farm')`), '온실의 기존 단추(수확)는 그대로 있다');
  await shot(p, '14.14-b-bubble');
  await tapCell(p, 1, 5, '닫기'); await p.sleep(300);
  const hv = await J(p, `JSON.stringify({gold:document.querySelector('.szf-op-a.harvest').classList.contains('gold'),hid:document.querySelector('.szf-op-a.harvest').hidden})`);
  ok(!hv.hid && !hv.gold, '풍작이 살아 있으면 수확 단추에 금빛 점이 없다(준비됨이 아니다)');
  await tapSel(p, '.szf-op-a.harvest', '수확 단추(풍작 중·익은 것 없음)'); await p.sleep(700);
  ok(await p.eval(`SZF.opFarm.isOpen()`), '풍작 중이어도 아직 열려 있는(avail) 사람은 온실 카드가 열린다');
  await shot(p, '14.14-c-farm-card');
  await p.eval(`SZF.opFarm.close()`); await p.waitFor(`!SZF.opFarm.isOpen()`, 4000); await p.sleep(600);
  /* (b) 풍작 없음 + 3번 거둠 + 익은 것 없음 = 준비됨: 금빛 점, 눌러서 온실 카드 */
  await openY(p, 360, 640, { mods: Y_ALL, podTu: 1, rvF: 1, seen: true, hv: 3, after: 1500 });
  const h2 = await J(p, `JSON.stringify({gold:document.querySelector('.szf-op-a.harvest').classList.contains('gold'),hid:document.querySelector('.szf-op-a.harvest').hidden,c:getComputedStyle(document.querySelector('.szf-op-a.harvest'),'::after').content})`);
  ok(!h2.hid && h2.gold && h2.c !== 'none', '준비됨(풍작 없음·3번 거둠·익은 것 없음): 수확 단추에 금빛 점이 있다');
  const rv = await J(p, `JSON.stringify({sol:getComputedStyle(document.querySelector('.szf-op-a.harvest'),'::after').width,pos:getComputedStyle(document.querySelector('.szf-op-a.harvest'),'::after').left+','+getComputedStyle(document.querySelector('.szf-op-a.harvest'),'::after').top})`);
  note('금빛 점: ' + JSON.stringify(rv));
  await shot(p, '14.14-d-gold-dot');
  ok(!(await toastHas(p, await T(p, 'op.why.none'))), '(준비) 토스트 없음');
  await tapSel(p, '.szf-op-a.harvest', '수확 단추(준비됨)'); await p.sleep(700);
  ok(await p.eval(`SZF.opFarm.isOpen()`), '익은 것이 없을 때 누르면 "익은 것이 없어요" 대신 온실 카드가 열린다');
  ok(!(await toastHas(p, await T(p, 'op.why.none'))), '"익은 것이 없어요" 토스트가 없다');
  await shot(p, '14.14-e-farm-card');
  await p.eval(`SZF.opFarm.close()`); await p.waitFor(`!SZF.opFarm.isOpen()`, 4000); await p.sleep(600);
  /* (c) 아직 2번만 거둠: 예전 그대로(금빛 점 없음, 눌러도 카드가 안 열린다) */
  await openY(p, 360, 640, { mods: Y_ALL, podTu: 1, rvF: 1, seen: true, hv: 2, after: 1500 });
  const h3 = await J(p, `JSON.stringify({gold:document.querySelector('.szf-op-a.harvest').classList.contains('gold'),hid:document.querySelector('.szf-op-a.harvest').hidden})`);
  ok(!h3.hid && !h3.gold, '2번만 거둔 사람: 금빛 점이 없다');
  await tapSel(p, '.szf-op-a.harvest', '수확 단추(2번 거둠)'); await p.sleep(700);
  ok(!(await p.eval(`SZF.opFarm.isOpen()`)), '그 사람이 눌러도 온실 카드가 안 열린다(예전 그대로 — 익은 것 없음 알림)');
  await shot(p, '14.14-f-not-yet');
  /* (d) 풍작 중이어도 온실의 풍작 줄은 말풍선에 하나뿐이고, 풍작이 없으면 줄이 없다 */
  await tapCell(p, 1, 5, '풍작 없는 온실 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub')`, 3000); await p.sleep(400);
  ok(!(await p.eval(`!!document.querySelector('.szf-op-bub .ln')`)), '풍작이 없는 온실 말풍선에는 줄이 없다(예전 그대로)');
}

/* ───────── 진입 ───────── */
export default async function (p) {
  let ran = 0;
  const run = async (n, title, f) => {
    if (!want(n)) return;
    ran++; console.log('· ' + n + ' ' + title);
    FAILS.length = 0;
    await f(p);
    if (FAILS.length) throw new Error('마당 검사 실패(' + n + '): ' + FAILS.length + '건 — ' + FAILS.join(' / '));
  };
  await run('14.1', '포드를 해 본 사람 · 신호등 알림 → 짓기 → 말풍선 → 포드 (360×640)', t141);
  await run('14.2', '포드·탐사차 둘 다 · 차고 → 탐사차 화면', t142);
  await run('14.3', '안내 중 두 카드 없음 → 건너뛰면 잠긴 채 나타남', t143);
  await run('14.4', '놀이 전: 선 아이콘 · 누르면 문장 + 작전판 맥박', t144);
  await run('14.5', '먼 곳(트리톤)', t145);
  await run('14.6.1', '320×568', t1461);
  await run('14.6.2', '360×640', t1462);
  await run('14.6.3', '가로 폰 740×360', t1463);
  await run('14.6.4', 'PC 1280×800 마우스·Esc', t1464);
  const LG = ['ja', 'zh', 'es', 'pt', 'en', 'ko'];
  for (let i = 0; i < LG.length; i++) await run('14.' + (7 + i), '320×568 ' + LG[i] + ' — 글자 넘침', tLang(LG[i]));
  await run('14.13', '옛 저장 바이트 불변 · 판 3/2/1', t1413);
  await run('14.14', '풍작: 반짝임 · 말풍선 줄 · 수확 단추 금빛 점 · 온실 카드', t1414);
  if (ran === 0) throw new Error('마당 검사 실패: ONLY=' + ONLY + ' 에 맞는 묶음이 없다(14.1 ~ 14.14)');
  if (p.errors && p.errors.length) { console.log('  페이지 오류: ' + JSON.stringify(p.errors.slice(0, 5))); throw new Error('마당 검사 실패: 페이지 오류 ' + p.errors.length + '건'); }
  console.log('마당 검사 통과 (ONLY=' + (ONLY || '전체') + ', 묶음 ' + ran + '개)');
}
