/* 은하 개척 — 개척지 세 번째 조각(OUTPOST_LAB.md 7절 '진짜 입력') 검사. 13번 묶음.

     ONLY=13.1 SHOTS=<폴더> node scripts/frontier/shot.mjs scripts/frontier/outpost-lab.steps.mjs     (한 번에 4분을 넘기지 않게 ONLY 로 나눈다)

   오직 CDP 터치·마우스·키만으로 '하려는 일'을 한다. SZF.outpostOps.* / SZFO.* 는 한 번도 '하는 데' 쓰지 않는다.
   문서에 적힌 일회용 준비(이것만 예외):
     · 저장을 localStorage 에 미리 심는다(유효한 szf_save v2 + bs). 모듈·키트 선반(base.kq)·연구 단계(bs.ot)·자료(res.dat)·안내 비트(bs.tut)는 심을 수 있다
     · 시계를 UTC 정오로 고정한다(SZF._setNow — 하루 경계·수령 창이 흔들리지 않게)
     · 읽기 전용 관찰: SZF.save.get(), SZF.outpost._state(), SZF.opLab._state(), SZF.opPod._state(), SZF.outpostOps.view(...)(= 사람이 눈으로 보는 값의 대용), DOM 사각형
     · 개척지 화면을 여는 것은 공개 함수 SZF.outpost.open(id) (다른 묶음과 같다)
     · 13.1 에서 '짓는 시간을 기다리지 않으려고' 완공 시각을 당겨 심는 일이 필요하면 그 자리에 적는다
   '내려놓는' 모든 동작(카드 누르기·칸 누르기·✓·말풍선 단추·연구 값 단추·포드 조종·지층 두드리기)은 진짜 터치·마우스다.

     13.1  안내를 끝낸 사람(360×640): 열기 → 토스트 + 트레이가 밀림 + NEW 점 → 분석실 카드 무장 → 칸 → ✓ → 칸의 점 → 말풍선 → 연구 시트 → 첫 연구 사기(700ms 안 두 번째는 안 산다)
     13.2  공방: 선반에 키트 → 상자 배지 → 칸 누르기 → 키트 칩 +n → 다음 누름은 말풍선 · 재고 6 이면 말풍선 줄 · 수령 창이 닫히면 '수령하면 다시'
     13.3  거울: 패널 옆 → 미리보기 + → 반짝임·금색 점 → 전력 숫자 증가 → 말풍선 글
     13.4  안내 중인 새 사람: 세 카드 잠김(안내 아이콘) · 토스트 '안내를 마치면…' · NEW 없음 → 건너뛰면 열리고 밀어 줌
     13.5  먼 곳(트리톤 φ 0.0011) · 세레스(0.13): 거울 카드 없음 · 분석실은 전지로 일함 · 달에는 거울 카드가 있다
     13.6  320×568 · 가로 폰 740×360 · PC 1280×800(마우스·Esc)
     13.7 ~ 13.12  320×568 에서 언어별(ja zh es pt en ko) 글자 넘침: 트레이·말풍선 셋·연구 시트·확인 바·도움말
     13.13 옛 저장(v1, 새 키 없음): 바이트 불변 → 분석실을 지으면 bs.v 2 → 철거하면 1
     13.15 빈 칸이 하나도 없는 땅: 안내가 끝나고 제련로가 없으면 공방 카드가 잠겨 있다(isLocked 경로)
     13.14 연구 jet → 포드 한 대(연료 막대 길어짐·320px 안 넘침·착륙 보상) · 포드 장면 기지 실루엣 · thump → 지층 두드리기 빗나감 +1 */

const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';
const want = n => !ONLY || ONLY.split(',').some(o => o === String(n) || String(n).indexOf(o + '.') === 0);   /* ONLY=13.6 은 13.6.1~3 을 모두 돌린다 */
const FAILS = [];
const ok = (c, msg) => { if (!c) throw new Error('분석실 검사 실패: ' + msg); console.log('  ok  ' + msg); };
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
  throw new Error('분석실 검사 실패: 카드 ' + id + ' 를 화면에 올릴 수 없다');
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

/* 연구 시트 열기: 칸 → 말풍선 → 연구 단추(진짜 터치) */
async function openSheetFromCell(p, x, y) {
  await tapCell(p, x, y, '분석실 칸');
  await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.lab')`, 3000); await p.sleep(250);
  await tapSel(p, '.szf-op-bub .bt.lab', '말풍선 연구 단추');
  await p.waitFor(`SZF.opLab.isOpen()`, 3000);
  await p.waitFor(`!!document.querySelector('.szf-lab-layer.in .szf-lab')`, 3000); await p.sleep(450);
}
const labSt = p => J(p, `JSON.stringify(SZF.opLab._state())`);

/* 알려 준(NEW 점이 붙은) 카드는 첫~끝 묶음이 트레이 폭에 들어가면 하나도 빠짐없이 60% 이상 보여야 하고, 묶음이 트레이보다 넓을 때만 첫 카드가 온전히 보이면 된다(B2) */
async function newCardsInView(p, label) {
  const r = await J(p, `(function(){var tr=document.querySelector('.szf-op-tray').getBoundingClientRect(), out=[]; [].forEach.call(document.querySelectorAll('.szf-op-card.has-new'),function(c){var q=c.getBoundingClientRect(); var iw=Math.max(0,Math.min(q.right,tr.right)-Math.max(q.left,tr.left)); out.push({id:c.dataset.id,f:iw/q.width,l:Math.round(q.left),r:Math.round(q.right)});}); return JSON.stringify({o:out,tl:Math.round(tr.left),tr:Math.round(tr.right)});})()`);
  ok(r.o.length > 0, label + ': NEW 점이 붙은 카드가 있다 (' + r.o.map(c => c.id + ' ' + Math.round(c.f * 100) + '%').join(', ') + ')');
  const spanL = Math.min.apply(null, r.o.map(c => c.l)), spanR = Math.max.apply(null, r.o.map(c => c.r)), fits = (spanR - spanL) <= (r.tr - r.tl) + 0.5;
  const lst = r.o.map(c => c.id + ' ' + Math.round(c.f * 100) + '%').join(', ') + ' · 트레이 ' + r.tl + '..' + r.tr + ' · 묶음 ' + (spanR - spanL) + 'px';
  if (fits) chk(r.o.every(c => c.f >= 0.6), label + ': 묶음이 트레이 폭에 들어가니 알려 준 카드가 하나도 빠짐없이 60% 이상 보인다 (' + lst + ')');
  else chk(r.o[0].f >= 0.99, label + ': 묶음이 트레이보다 넓으니 첫 카드가 온전히 보인다 (' + lst + ')');
}
/* 미리보기 증감(+/-)이 숫자와 다투지 않는다: 숫자 안 잘림 · 알약이 화면 안 · 한가운데가 가려지지 않음(B8) */
async function deltaAudit(p, label) {
  const r = await J(p, `(function(){var out=[]; ['pw','wt','fd','cw'].forEach(function(k){var n=document.querySelector('.szf-op-bar.'+k+' .n'); var u=n.querySelector('u'); var q=u.getBoundingClientRect(); var vis=u.textContent!==''&&getComputedStyle(u).display!=='none'; var hit='na'; if(vis){var x=q.left+q.width/2,y=q.top+q.height/2; var t=document.elementFromPoint(x,y); hit=(t&&(t===u||u.contains(t)))?'ok':'covered:'+(t&&(t.className||t.tagName));} out.push({k:k,sw:n.scrollWidth,cw:n.clientWidth,num:n.querySelector('b').textContent,vis:vis,l:q.left,r:q.right,t:q.top,b:q.bottom,hit:hit,txt:u.textContent});}); return JSON.stringify({o:out,vw:innerWidth,vh:innerHeight});})()`);
  note(label + ' 막대 숫자: ' + r.o.map(q => q.k + ' ' + q.num + (q.vis ? ' [' + q.txt + ']' : '')).join(' · '));
  r.o.forEach(q => chk(q.sw <= q.cw + 0.5, label + ': ' + q.k + ' 막대 숫자가 안 잘린다 (scroll ' + q.sw + ' / ' + q.cw + ', ' + q.num + ')'));
  chk(r.o.some(q => q.vis), label + ': 미리보기 증감이 하나 이상 떠 있다');
  r.o.filter(q => q.vis).forEach(q => {
    chk(q.l >= -0.5 && q.r <= r.vw + 0.5 && q.t >= -0.5 && q.b <= r.vh + 0.5, label + ': ' + q.k + ' 증감 [' + q.txt + '] 이 화면 안에 통째로 있다 (' + Math.round(q.l) + '..' + Math.round(q.r) + ')');
    chk(q.hit === 'ok', label + ': ' + q.k + ' 증감 한가운데가 가려지지 않는다 (' + q.hit + ')');
  });
}
/* 연구 시트의 줄: 단계 점은 아이콘 밑 가운데 · 값 단추는 줄 한가운데 · 칸끼리 안 겹친다(B5) */
async function sheetAudit(p, label) {
  const r = await J(p, `(function(){return JSON.stringify([].map.call(document.querySelectorAll('.szf-lab-row'),function(w){var g=function(s){var e=s===':scope'?w:w.querySelector(s); if(!e||e.hidden) return null; var q=e.getBoundingClientRect(); return {l:q.left,r:q.right,t:q.top,b:q.bottom,cx:q.left+q.width/2,cy:q.top+q.height/2};}; return {t:w.dataset.tech,row:g(':scope'),ic:g('.ic'),dots:g('.dots'),ik:g('.ik'),tx:g('.tx'),buy:g('.buy'),mx:g('.mx'),rr:w.getBoundingClientRect().top+w.getBoundingClientRect().height/2};}));})()`);
  r.forEach(w => {
    chk(w.dots && w.ic && w.dots.t >= w.ic.b - 1, label + ': ' + w.t + ' 단계 점이 아이콘 밑에 있다');
    chk(w.dots && w.ic && Math.abs(w.dots.cx - w.ic.cx) <= 3, label + ': ' + w.t + ' 단계 점이 아이콘 밑 가운데다');
    const act = w.buy || w.mx;
    chk(act && Math.abs(act.cy - w.rr) <= 3, label + ': ' + w.t + ' 값 단추가 줄 한가운데다 (' + (act && Math.round(act.cy - w.rr)) + ')');
    chk(w.ik && w.tx && w.ik.r <= w.tx.l + 1, label + ': ' + w.t + ' 아이콘 칸과 글 칸이 안 겹친다');
    chk(act && w.tx && w.tx.r <= act.l + 1, label + ': ' + w.t + ' 글 칸과 값 단추가 안 겹친다 (' + (act && Math.round(act.l - w.tx.r)) + ')');
    chk(w.dots && w.row && w.dots.t >= w.row.t && w.dots.b <= w.row.b, label + ': ' + w.t + ' 단계 점이 줄 안에 있다');
  });
}
/* 연구 시트 띠: 긴 글(분석실 없음·공사 중)도 잘리지 않고 줄바꿈된다(B6) */
async function stripFit(p, label) {
  for (const key of ['op.lab.none', 'op.lab.build']) {
    const r = await J(p, `(function(){var s=document.querySelector('.szf-lab-strip'); s.textContent=SZF.t(${JSON.stringify(key)}); var q=s.getBoundingClientRect(), sh=document.querySelector('.szf-lab').getBoundingClientRect(); return JSON.stringify({sw:s.scrollWidth,cw:s.clientWidth,sh:s.scrollHeight,ch:s.clientHeight,h:q.height,l:q.left,r:q.right,vw:innerWidth,txt:s.textContent,shb:sh.bottom,vh:innerHeight});})()`);
    chk(r.sw <= r.cw + 1 && r.sh <= r.ch + 1 && r.h <= 40 && r.l >= 0 && r.r <= r.vw + 0.5 && r.shb <= r.vh + 0.5, label + ': 띠 글 "' + r.txt + '" 이 잘리지 않는다 (가로 ' + r.sw + '/' + r.cw + ', 세로 ' + r.sh + '/' + r.ch + ', 높이 ' + Math.round(r.h) + ')');
  }
  await p.eval(`SZF.emit && SZF.emit('outpost', {id:'m01', kind:'research'})`);   /* 띠 글을 원래대로(다시 그리기) */
  await p.sleep(200);
}

/* ───────── 13.1 ───────── */
async function t131(p) {
  await openLab(p, 360, 640, { mods: L_BASE, dat: 200, nb: 0, after: 0 });
  /* 열자마자: 토스트 + 트레이가 분석실 카드까지 밀림 + NEW 점 */
  const tNew = await T(p, 'op.ui.newCards');
  await p.waitFor(`document.querySelector('.szf-h-toast') && document.querySelector('.szf-h-toast').innerText.indexOf(${JSON.stringify(tNew)})>=0`, 2500);
  ok(true, '열자 토스트 "' + tNew + '" 한 줄이 떴다');
  await p.sleep(1300);
  const tray = await J(p, `JSON.stringify({sl:document.querySelector('.szf-op-tray').scrollLeft, cw:document.querySelector('.szf-op-tray').clientWidth, sw:document.querySelector('.szf-op-tray').scrollWidth, nudged:document.querySelector('.szf-op-tray').dataset.nudged||''})`);
  ok(tray.sw > tray.cw + 20, '트레이가 화면보다 길다(카드 13장 — 꼬리가 화면 밖) scroll ' + tray.sw + ' / ' + tray.cw);
  ok(tray.sl > 0 && /lab/.test(tray.nudged), '트레이가 저절로 밀렸다 (scrollLeft ' + Math.round(tray.sl) + ', nudged=' + tray.nudged + ')');
  const lr = await rect(p, '.szf-op-card[data-id="lab"]');
  const vw = 360;
  ok(lr.x >= 0 && lr.x + lr.w <= vw + 0.5, '분석실 카드가 손가락을 대지 않고도 화면 안에 보인다 (' + Math.round(lr.x) + '..' + Math.round(lr.x + lr.w) + ')');
  await newCardsInView(p, '360');
  const ids = await trayIds(p);
  note('트레이: ' + ids.join(' '));
  ok(ids.indexOf('lab:new') >= 0 && ids.indexOf('fab:new') >= 0, '분석실·공방 카드에 NEW 점이 붙었다');
  chk(ids.some(s => /^mir:lock/.test(s)) && !/new/.test(ids.filter(s => /^mir/.test(s))[0] || ''), '거울 카드는 패널이 없어 잠겼고 NEW 가 없다');
  const dot = await p.eval(`!!document.querySelector('.szf-op-card[data-id="lab"] i.nw')`);
  ok(dot, '분석실 카드 안에 NEW 점 요소(i.nw)가 있다');
  const b0 = await bsOf(p);
  ok(!('ot' in b0) && b0.v === 1 && (b0.nw | 0) === 3, '알림은 계정에 한 번: 밀어 주는 순간 본 것 비트 1·2 가 바로 저장됐다(nw ' + b0.nw + ', 거울은 잠겨 있어 빠진다) · ot 없음 · v 는 1');
  ok(await p.eval(HIT('.szf-op-card[data-id="lab"]')) === 'ok', '분석실 카드 한가운데가 실제로 눌린다');
  await shot(p, '13.1-a-tray-new');

  /* 무장 → 칸 → ✓ */
  const free = await freeCells(p);
  note('빈 칸: ' + JSON.stringify(free));
  const cell = free.filter(c => c[0] === 1 && c[1] === 5)[0] || free[0];
  ok(!!cell, '이어진 빈 칸이 있다 (' + JSON.stringify(cell) + ')');
  const [LX, LY] = cell;
  await tapCell(p, LX, LY, '빈 칸 (' + LX + ',' + LY + ')'); await p.sleep(350);
  await showCard(p, 'lab');
  await tapSel(p, '.szf-op-card[data-id="lab"]', '분석실 카드'); await p.sleep(500);
  ok(await p.eval(`!document.querySelector('.szf-op-cfm').hidden`), '확인 바(✓)가 떴다');
  const info = await p.eval(`document.querySelector('.szf-op-cinfo').innerText.replace(/\\s+/g,' ')`);
  note('확인 바: ' + info);
  ok(await p.eval(`!!document.querySelector('.szf-op-cinfo .pd') && /\\+\\d/.test(document.querySelector('.szf-op-cinfo .pd').innerText)`), '확인 바에 자료 +n/h 미리보기가 있다');
  const pw = await p.eval(`document.querySelector('.szf-op-bar.pw').innerText.replace(/\\s+/g,' ')`);
  const cw = await p.eval(`document.querySelector('.szf-op-bar.cw').innerText.replace(/\\s+/g,' ')`);
  note('미리보기 막대: 전력 ' + pw + ' · 일꾼 ' + cw);
  ok(await p.eval(`document.querySelector('.szf-op-bars').classList.contains('pvw')`), '전력·일꾼 막대에 미리보기가 같이 뜬다(분석실 −4 전력 · 일꾼 1)');
  await deltaAudit(p, '360 분석실 미리보기');
  ok(((await bsOf(p)).nw | 0) === 3, '무장해도 본 것 비트는 그대로 3 이다(알림 때 이미 기록)');
  chk(!(await trayIds(p)).some(s => /^lab:.*new/.test(s)) && (await trayIds(p)).some(s => /^fab:.*new/.test(s)), '분석실 카드의 NEW 점은 꺼지고 공방 카드는 그대로다');
  await shot(p, '13.1-b-confirm');
  await tapSel(p, '.szf-op-cok', '✓ 단추');
  await p.waitFor(`(function(){var m=SZF.save.get().bs.b.m01.m; return m.some(function(q){return q[0]==='lb'&&q[1]===${LX}&&q[2]===${LY};});})()`, 4000);
  ok(true, '분석실을 놓았다(저장에 lb)');
  const b1 = await bsOf(p);
  ok(b1.v === 2, '분석실을 놓은 commit 에서 bs.v 가 2 가 됐다');
  const ms = await J(p, `JSON.stringify(SZF.save.get().bs.b.m01.m.filter(function(q){return q[0]==='lb';})[0])`);
  const left = ms[3] - (await p.eval(`SZF.now()`));
  note('공사 남은 시간 ' + Math.round(left / 1000) + '초');
  await shot(p, '13.1-c-building');
  if (left > 9000) {
    /* 처음 5건이 아니라 평소 시간 — 문서의 허용 준비: 완공 시각을 당겨 심는다 */
    note('빠른 공사가 아니어서 완공 시각을 당겨 심었다(문서 허용 준비)');
    await p.eval(`SZF.save.commit(function(x){ x.bs.b.m01.m.forEach(function(q){ if(q[0]==='lb') q[3]=${OLD}; }); })`);
  } else {
    await p.waitFor(`SZF.save.get().bs.b.m01.m.some(function(q){return q[0]==='lb'&&q[3]<=SZF.now();})`, 12000);
  }
  await p.sleep(900);
  ok(await p.eval(`SZF.outpostOps.view('m01').lab==='work'`), '다 지어진 분석실이 일한다(전력·일꾼이 맞는다)');
  await p.waitFor(`!!document.querySelector('${CELL(LX, LY)} i.ld')`, 3000);
  ok(true, '완공·일하는 분석실 칸에 연구 점이 있다');
  await shot(p, '13.1-d-lab-dot');

  /* 말풍선 → 연구 */
  await tapCell(p, LX, LY, '분석실 칸');
  await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.lab')`, 3000); await p.sleep(300);
  const ln = await p.eval(`(document.querySelector('.szf-op-bub .ln')||{innerText:''}).innerText.replace(/\\s+/g,' ')`);
  ok(/\+\d+(\.\d)?\s*\/h/.test(ln), '말풍선 한 줄에 자료 +n/h 가 있다 (' + ln + ')');
  const bl = await rect(p, '.szf-op-bub .bt.lab');
  ok(bl.w >= 44 && bl.h >= 44, '연구 단추가 44px 이상이다 (' + Math.round(bl.w) + '×' + Math.round(bl.h) + ')');
  ok(await p.eval(`!!document.querySelector('.szf-op-bub .bt.lab i.dtp')`), '연구 단추에 점(안 본 시트)이 있다');
  const bub = await rect(p, '.szf-op-bub');
  ok(bub.x >= 0 && bub.x + bub.w <= 360.5, '말풍선이 화면 안에 있다 (' + Math.round(bub.x) + '..' + Math.round(bub.x + bub.w) + ')');
  await shot(p, '13.1-e-bubble');
  await tapSel(p, '.szf-op-bub .bt.lab', '연구 단추');
  await p.waitFor(`SZF.opLab.isOpen() && !!document.querySelector('.szf-lab-layer.in .szf-lab')`, 3000); await p.sleep(500);
  ok(((await bsOf(p)).nw | 0) === 11, '시트를 열자 본 것 비트 8 이 더해졌다 (nw ' + (await bsOf(p)).nw + ')');
  const sh = await rect(p, '.szf-lab');
  const st0 = await labSt(p);
  note('시트: ' + JSON.stringify(st0));
  ok(st0.rows.length === 5 && st0.lab === 'work', '다섯 줄 · 분석실 일함');
  ok(sh.y >= 0 && sh.y + sh.h <= 640.5 && sh.h <= 640 * 0.88 + 1, '시트가 화면 안(88% 이하)이다 (' + Math.round(sh.h) + 'px)');
  const rows = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-lab-row'),function(r){var b=r.querySelector('.buy').getBoundingClientRect(), q=r.getBoundingClientRect(); return {t:r.dataset.tech,h:q.height,bw:b.width,bh:b.height,st:r.dataset.st,y:q.top,b:q.bottom};}))`);
  ok(rows.every(r => Math.abs(r.h - 60) <= 1), '다섯 줄 높이가 60px 로 고정이다 (' + rows.map(r => Math.round(r.h)).join(',') + ')');
  ok(rows.every(r => r.bw >= 44 && r.bh >= 44), '값 단추가 모두 44px 이상이다');
  ok(rows.every(r => r.b <= 640), '다섯 줄이 모두 화면 안에 보인다(스크롤 없이)');
  await sheetAudit(p, '360 시트');
  await shot(p, '13.1-f-sheet');
  /* 첫 번째로 살 수 있는 줄 */
  const pick = st0.rows.filter(r => r.st === 'buy')[0];
  ok(!!pick, '살 수 있는 줄이 있다 (' + (pick && pick.id) + ')');
  const dat0 = st0.dat, ot0 = (await bsOf(p)).ot | 0, price = pick.price;
  const BUY = `.szf-lab-row[data-tech="${pick.id}"] .buy`;
  await tapSel(p, BUY, '첫 연구 값 단추(' + pick.id + ' ' + price + ')');
  /* 700ms 안의 두 번째 누름: 같은 자리에 다음 값이 떠도 두 번째 단계를 사면 안 된다 */
  await p.tap((await rect(p, BUY)).cx, (await rect(p, BUY)).cy);
  await p.sleep(250);
  const st1 = await labSt(p), r1 = st1.rows.filter(r => r.id === pick.id)[0];
  ok(r1.lv === 1, '두 번 눌러도 한 단계만 올랐다 (lv ' + r1.lv + ')');
  ok(Math.floor(st1.dat) === Math.floor(dat0 - price) || Math.abs(st1.dat - (dat0 - price)) < 2, '자료 칩이 값만큼 줄었다 (' + Math.round(dat0) + ' → ' + Math.round(st1.dat) + ', 값 ' + price + ')');
  const ot1 = (await bsOf(p)).ot | 0;
  ok(ot1 !== ot0 && ot1 === (ot0 + (1 << (2 * ['cell', 'auto', 'thump', 'jet', 'mold'].indexOf(pick.id)))), '저장 bs.ot 가 한 단계만큼 바뀌었다 (' + ot0 + ' → ' + ot1 + ')');
  ok(await p.eval(`document.querySelectorAll('.szf-lab-row[data-tech="${pick.id}"] .dots u.on').length`) === 1, '단계 점이 하나 찼다');
  await shot(p, '13.1-g-bought');
  /* 700ms 뒤에는 다시 살 수 있다 */
  await p.sleep(800);
  ok(await p.eval(`!document.querySelector('${BUY}').dataset.lock`), '700ms 뒤에는 단추 잠금이 풀린다');
  const dat1 = st1.dat;
  await tapSel(p, BUY, '둘째 단계 값 단추');
  await p.sleep(300);
  const st2 = await labSt(p), r2 = st2.rows.filter(r => r.id === pick.id)[0];
  chk(r2.lv === 2, '잠금이 풀린 뒤에는 다음 단계를 산다 (lv ' + r2.lv + ')');
  chk(st2.dat < dat1, '자료가 더 줄었다 (' + Math.round(dat1) + ' → ' + Math.round(st2.dat) + ')');
  await shot(p, '13.1-h-bought2');
  await tapSel(p, '.szf-lab-x', '시트 ×');
  await p.waitFor(`!SZF.opLab.isOpen()`, 3000); await p.sleep(500);
  ok(await p.eval(`!!document.querySelector('.szf-op-c.is-open')`), '시트를 닫아도 개척지는 그대로다');
  ok(await p.eval(`!document.querySelector('${CELL(LX, LY)} i.ld')`), '연구 시트를 한 번 봤으니 칸의 점이 사라졌다');
  /* 새로 읽으면 알림도 점도 없다(B3): 트레이는 처음 자리 */
  const nwBefore = (await bsOf(p)).nw | 0;
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 1800 });
  await pin(p);
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
  await p.sleep(2600);
  ok(((await bsOf(p)).nw | 0) === nwBefore, '새로 읽어도 본 것 비트가 그대로다 (' + nwBefore + ')');
  ok(!(await toastTxt(p)).includes(tNew), '새로 읽으면 "' + tNew + '" 토스트가 없다');
  ok(!(await trayIds(p)).some(s => /new/.test(s)), '새로 읽으면 NEW 점이 하나도 없다 (' + (await trayIds(p)).join(' ') + ')');
  const tr2 = await J(p, `JSON.stringify({sl:document.querySelector('.szf-op-tray').scrollLeft, nudged:document.querySelector('.szf-op-tray').dataset.nudged||''})`);
  ok(tr2.sl < 2 && !tr2.nudged, '새로 읽으면 트레이가 처음 자리에 있고 밀어 주기 기록이 없다 (scrollLeft ' + tr2.sl + ')');
  await shot(p, '13.1-i-reloaded');
}

/* ───────── 13.2 ───────── */
async function t132(p) {
  /* (가) 선반에 키트 2개(가득) */
  await openLab(p, 360, 640, { mods: L_ALL, kit: 1, kq: 2, dat: 50 });
  await p.sleep(2400);
  const fabCell = CELL(4, 6);
  const badge = await J(p, `JSON.stringify((function(){var c=document.querySelector('${fabCell}'); var k=c&&c.querySelector('b.kb'); if(!k) return null; var r=k.getBoundingClientRect(), cr=c.getBoundingClientRect(); return {t:k.innerText, cls:c.className, bcls:k.className, y:r.top, cy:cr.top, h:r.height, x:r.left, w:r.width, cx:cr.left, cw:cr.width, ds:(k.parentElement.dataset||{}).s};})())`);
  ok(badge && /has-kit/.test(badge.cls), '공방 칸에 상자 배지가 떠 있다 (' + JSON.stringify(badge) + ')');
  ok(String(badge.t).replace(/\D/g, '') === '2', '배지 숫자가 선반의 키트 수 2 이다 (' + badge.t + ')');
  chk(badge.y >= badge.cy - 20 && badge.x >= badge.cx - 8 && badge.x + badge.w <= badge.cx + badge.cw + 8, '배지가 칸 위쪽 가까이에 붙어 있다');
  await shot(p, '13.2-a-badge');
  const kit0 = (await bsOf(p)).kit;
  note('재고 키트 ' + kit0 + ' (심은 값 1)');
  ok(kit0 >= 0 && kit0 <= 4, '재고 키트가 읽힌다 (' + kit0 + ')');
  await tapSel(p, fabCell, '공방 칸(배지가 있다)');
  await p.sleep(110);
  /* 먼저 세고 찍는다 — 비행은 0.65초뿐이라 사진이 느린 날에는 찍는 사이에 끝난다 */
  const fly = await p.eval(`document.querySelectorAll('.szf-op-kitfly').length`);
  await shot(p, '13.2-b-flying');
  chk(fly >= 1, '상자(키트 아이콘)가 칸에서 키트 칩으로 날아가는 중이다 (' + fly + '개)');
  const tGot = await T(p, 'op.ui.kitGot', { n: 2 });
  ok(await p.eval(`[].some.call(document.querySelectorAll('.szf-op-fl'),function(e){return e.innerText.indexOf(${JSON.stringify(tGot)})>=0;})`), '칸 위에 "' + tGot + '" 글자가 떴다');
  await p.sleep(1200);
  const b1 = await bsOf(p), base1 = await baseOf(p);
  ok(b1.kit === kit0 + 2, '키트 재고가 ' + kit0 + ' → ' + (kit0 + 2) + ' 로 2 늘었다 (' + b1.kit + ')');
  ok(base1.kq < 0.1, '선반이 비었다 (kq ' + base1.kq + ')');
  ok((await p.eval(`document.querySelector('.szf-op-stock b').textContent`)) === String(kit0 + 2), '키트 칩 숫자가 ' + (kit0 + 2) + ' 이다');
  ok(!(await p.eval(`document.querySelector('${fabCell}').classList.contains('has-kit')`)), '상자 배지가 사라졌다');
  ok(!(await p.eval(`!!document.querySelector('.szf-op-bub')`)), '꺼낸 직후에는 말풍선이 안 뜬다');
  await shot(p, '13.2-c-taken');
  /* 다음 누름은 말풍선 */
  await tapSel(p, fabCell, '공방 칸(다음 누름)'); await p.sleep(450);
  ok(await p.eval(`!!document.querySelector('.szf-op-bub')`), '다음 누름은 말풍선을 연다');
  ok(!(await p.eval(`!!document.querySelector('.szf-op-bub .bt.take')`)), '선반이 비면 말풍선에 꺼내기 단추가 없다');
  const ln = await p.eval(`(document.querySelector('.szf-op-bub .ln')||{innerText:''}).innerText.replace(/\\s+/g,' ')`);
  const fnx = await T(p, 'op.ui.fabNext', { t: '#' }), fst = await T(p, 'op.ui.fabStall');
  const fv = await J(p, `JSON.stringify(SZF.outpostOps.view('m01').fab)`);
  note('공방 상태(꺼낸 직후): ' + JSON.stringify(fv) + ' · 말풍선 줄: ' + ln);
  ok(ln === fst || ln.indexOf(fnx.split('#')[0].trim()) === 0, '말풍선 한 줄이 문서의 두 글 중 하나다: 다음 키트 시간 또는 "' + fst + '"');
  if (ln === fst) note('주의: 공방이 "' + fst + '" 라고 한다 — 현재 규칙에서 stalled 는 수령 창이 지금 닫혀 있을 때만이다(창이 열려 있으면 다음 키트 시간 또는 퍼센트). 상태(' + JSON.stringify(fv) + ')의 창이 정말 닫혔는지 확인할 것');
  ok((await bsOf(p)).kit === kit0 + 2, '말풍선을 여는 것만으로는 키트가 더 안 나간다');
  await shot(p, '13.2-d-bubble-next');

  /* (나) 재고 6 */
  await openLab(p, 360, 640, { mods: L_ALL, kit: 6, kq: 1.5, dat: 50 });
  await p.sleep(2400);
  ok(await p.eval(`document.querySelector('${fabCell}').classList.contains('has-kit')`), '재고 6 이어도 선반에 키트가 있으면 배지는 뜬다');
  chk(await p.eval(`!!document.querySelector('${fabCell} b.kb.cap')`), '재고가 가득이면 배지가 가득 표시(.cap)다');
  await shot(p, '13.2-e-full-badge');
  await tapSel(p, fabCell, '공방 칸(재고 6)'); await p.sleep(500);
  ok((await bsOf(p)).kit === 6, '재고 6 에서는 칸을 눌러도 키트가 안 나온다');
  ok(await p.eval(`!!document.querySelector('.szf-op-bub')`), '말풍선이 열린다');
  const ln2 = await p.eval(`(document.querySelector('.szf-op-bub .ln')||{innerText:''}).innerText.replace(/\\s+/g,' ')`);
  const tFull = await T(p, 'op.ui.kitFull');
  ok(ln2.indexOf(tFull) >= 0, '말풍선 줄이 이유를 말한다: "' + tFull + '" (' + ln2 + ')');
  const tShelf = await T(p, 'op.ui.fabShelf', { n: 1 });
  ok(ln2.indexOf(tShelf) >= 0, '키트가 선반에 있으면 선반 줄도 같이 보인다: "' + tShelf + '" (' + ln2 + ')');
  ok(!(await p.eval(`!!document.querySelector('.szf-op-bub .bt.take')`)), '꺼내기 단추는 없다');
  ok((await p.eval(`document.querySelectorAll('.szf-op-kitfly').length`)) === 0, '날아가는 상자가 없다');
  await shot(p, '13.2-f-full-bubble');

  /* (다) 수령 창이 닫힘 → 수령하면 다시 */
  await openLab(p, 360, 640, { mods: L_ALL, kit: 1, kq: 0.4, dat: 50, claim: FIX - 20 * 3600e3 });
  await p.sleep(2400);
  await tapSel(p, fabCell, '공방 칸(수령 창이 닫혔다)'); await p.sleep(500);
  const ln3 = await p.eval(`(document.querySelector('.szf-op-bub .ln')||{innerText:''}).innerText.replace(/\\s+/g,' ')`);
  const tSt = await T(p, 'op.ui.fabStall');
  ok(ln3.indexOf(tSt) >= 0, '수령 창이 닫혔으면 말풍선이 "' + tSt + '" 라고 한다 (' + ln3 + ')');
  await shot(p, '13.2-g-stalled');

  /* (라) 창이 열려 있고 키트가 이번 창 안에 안 끝난다(수령 3시간 전, 키트 30%) → 퍼센트 */
  await openLab(p, 360, 640, { mods: L_ALL, kit: 1, kq: 0.3, dat: 50, claim: FIX - 5 * 3600e3 });
  await p.sleep(2400);
  const fvP = await J(p, `JSON.stringify(SZF.outpostOps.view('m01').fab)`);
  note('창 열림·멀리: ' + JSON.stringify(fvP));
  ok(fvP.work && !fvP.stalled && fvP.nextMs == null && fvP.ready === 0 && fvP.prog > 0.2 && fvP.prog < 0.5, '심은 상태가 맞다: 일함 · 안 멈춤 · 이번 창 안에 안 끝남 · 진행 30% 안팎');
  await tapSel(p, fabCell, '공방 칸(창 열림·멀리)'); await p.sleep(500);
  const ln4 = await p.eval(`(document.querySelector('.szf-op-bub .ln')||{innerText:''}).innerText.replace(/\\s+/g,' ')`);
  const pre4 = (await T(p, 'op.ui.fabNext', { t: '#' })).split('#')[0].trim();
  ok(ln4.indexOf(pre4) === 0 && /\d+%/.test(ln4), '창이 열려 있고 멀리 있으면 퍼센트를 말한다: "' + ln4 + '"');
  ok(ln4.indexOf(await T(p, 'op.ui.fabStall')) < 0, '"수령하면 다시…" 가 아니다');
  await shot(p, '13.2-h-percent');

  /* (마) 창이 열려 있고 이번 창 안에 끝난다(수령 직후, 키트 60%) → 시간 */
  await openLab(p, 360, 640, { mods: L_ALL, kit: 1, kq: 0.6, dat: 50 });
  await p.sleep(2400);
  const fvT = await J(p, `JSON.stringify(SZF.outpostOps.view('m01').fab)`);
  note('창 열림·곧 끝남: ' + JSON.stringify(fvT));
  ok(fvT.work && !fvT.stalled && fvT.nextMs != null, '심은 상태가 맞다: 일함 · 안 멈춤 · 이번 창 안에 끝남 (nextMs ' + Math.round(fvT.nextMs / 60000) + '분)');
  await tapSel(p, fabCell, '공방 칸(창 열림·곧 끝남)'); await p.sleep(500);
  const ln5 = await p.eval(`(document.querySelector('.szf-op-bub .ln')||{innerText:''}).innerText.replace(/\\s+/g,' ')`);
  const pre5 = (await T(p, 'op.ui.fabNext', { t: '#' })).split('#')[0].trim();
  ok(ln5.indexOf(pre5) === 0 && !/%/.test(ln5) && /\d+\s*(h|m)/.test(ln5.slice(pre5.length)), '이번 창 안에 끝나면 남은 시간을 말한다: "' + ln5 + '"');
  await shot(p, '13.2-i-time');
}

/* ───────── 13.3 ───────── */
async function t133(p) {
  await openLab(p, 360, 640, { mods: L_MIR, dat: 50, aly: 900, nb: 0 });
  await p.sleep(2400);
  const v0 = await viewOf(p);
  const gen0 = v0.st.gen;
  note('거울 전 발전 ' + gen0);
  const ids = await trayIds(p);
  ok(ids.some(s => /^mir(:new)?$/.test(s)) && ids.some(s => /^mir:new$/.test(s)), '패널이 있고 해가 밝은 달에서는 거울 카드가 열려 있고 NEW 다 (' + ids.filter(s => /^mir/.test(s)) + ')');
  const free = await freeCells(p);
  ok(free.some(c => c[0] === 3 && c[1] === 4), '거울 자리 (3,4) 가 빈 칸이다');
  await tapCell(p, 3, 4, '빈 칸 (3,4)'); await p.sleep(350);
  await showCard(p, 'mir');
  await tapSel(p, '.szf-op-card[data-id="mir"]', '거울 카드'); await p.sleep(550);
  ok(await p.eval(`!document.querySelector('.szf-op-cfm').hidden`), '확인 바(✓)가 떴다');
  const pv = await J(p, `JSON.stringify({pvw:document.querySelector('.szf-op-bars').classList.contains('pvw'), n:document.querySelector('.szf-op-bar.pw .n b').innerText, u:document.querySelector('.szf-op-bar.pw .n u').innerText})`);
  note('미리보기 전력 막대: ' + JSON.stringify(pv));
  const genPv = parseFloat(String(pv.n).split('/')[0]);
  ok(pv.pvw && /^\+/.test(pv.u), '전력 막대 위에 + 미리보기가 뜬다 (' + pv.u + ')');
  ok(genPv > gen0 + 1.4, '미리보기 발전이 지금(' + gen0 + ')보다 늘었다 (' + genPv + ')');
  ok(((await bsOf(p)).nw | 0) === 5, '알림 때 본 것 비트 1(분석실)·4(거울)가 저장됐고 무장해도 그대로다 (nw ' + (await bsOf(p)).nw + ')');
  await shot(p, '13.3-a-preview');
  await tapSel(p, '.szf-op-cok', '✓ 단추');
  await p.waitFor(`SZF.save.get().bs.b.m01.m.some(function(q){return q[0]==='mi'&&q[1]===3&&q[2]===4;})`, 4000);
  const mi = await J(p, `JSON.stringify(SZF.save.get().bs.b.m01.m.filter(function(q){return q[0]==='mi';})[0])`);
  const left = mi[3] - (await p.eval(`SZF.now()`));
  if (left > 9000) { note('빠른 공사가 아니어서 완공 시각을 당겨 심었다(문서 허용 준비)'); await p.eval(`SZF.save.commit(function(x){ x.bs.b.m01.m.forEach(function(q){ if(q[0]==='mi') q[3]=${OLD}; }); })`); }
  else await p.waitFor(`SZF.save.get().bs.b.m01.m.some(function(q){return q[0]==='mi'&&q[3]<=SZF.now();})`, 12000);
  await p.sleep(1200);
  const v1 = await viewOf(p);
  note('거울 뒤 발전 ' + v1.st.gen + ' · 반짝임 ' + JSON.stringify(v1.st.glints));
  ok(v1.st.glints.length === 2, '거울이 닿은 패널 2장 → 반짝임 쌍 2 (' + v1.st.glints.length + ')');
  ok(Math.abs(v1.st.gen - gen0 - 3) < 0.06, '전력이 패널 2장 × 1.5 = +3 만큼 늘었다 (' + gen0 + ' → ' + v1.st.gen + ')');
  const g = await J(p, `JSON.stringify({n:document.querySelectorAll('.szf-op-glints i.szf-op-glint').length, bp:document.querySelectorAll('.szf-op-c i.bp').length})`);
  ok(g.n === 2, '화면에 반짝임 별 2개가 있다 (' + g.n + ')');
  ok(g.bp === 2, '덕을 보는 패널 모서리에 금색 점 2개가 있다 (' + g.bp + ')');
  const gl = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-op-glints i.szf-op-glint'),function(e){var r=e.getBoundingClientRect(); return {x:r.left,y:r.top,w:r.width,h:r.height};}))`);
  const g1 = await rect(p, '.szf-op-grid');
  chk(gl.every(q => q.x >= g1.x - 2 && q.x <= g1.x + g1.w + 2 && q.y >= g1.y - 2 && q.y <= g1.y + g1.h + 2), '반짝임이 땅 안에 있다');
  await shot(p, '13.3-b-glints');
  const pwTxt = await p.eval(`document.querySelector('.szf-op-bar.pw .n b').innerText`);
  ok(parseFloat(pwTxt.split('/')[0]) >= gen0 + 2.9, '위 전력 막대 숫자가 올랐다 (' + pwTxt + ')');
  await tapCell(p, 3, 4, '거울 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub')`, 3000); await p.sleep(300);
  const ln = await p.eval(`(document.querySelector('.szf-op-bub .ln')||{innerText:''}).innerText.replace(/\\s+/g,' ')`);
  const exp = await T(p, 'op.ui.mirOn', { n: 2 });
  ok(ln.indexOf(exp) >= 0, '말풍선이 "' + exp + '" 라고 한다 (' + ln + ')');
  await shot(p, '13.3-c-bubble');
}

/* ───────── 13.4 ───────── */
async function t134(p) {
  await openLab(p, 360, 640, { save: NEWBIE('ko'), after: 0 });
  const tNew = await T(p, 'op.ui.newCards'), tGuide = await T(p, 'op.ui.needGuide');
  await p.sleep(1600);
  const ids0 = await trayIds(p);
  note('트레이: ' + ids0.join(' '));
  ok(['lab', 'fab', 'mir'].every(k => ids0.some(s => s.indexOf(k + ':lock') === 0)), '세 카드가 잠겨 있다');
  ok(!ids0.some(s => /^(lab|fab|mir).*new/.test(s)), 'NEW 점이 없다');
  const kinds = await J(p, `JSON.stringify(['lab','fab','mir'].map(function(k){var c=document.querySelector('.szf-op-card[data-id="'+k+'"]'); var pr=c.querySelector('.lk .pr')||c.querySelector('.pr'); return {k:k, p:pr&&pr.dataset.p, svg:!!(pr&&pr.querySelector('svg')), w:pr?pr.getBoundingClientRect().width:0};}))`);
  note('잠금 표시: ' + JSON.stringify(kinds));
  ok(kinds.every(q => q.p === 'guide' && q.svg && q.w > 8), '세 카드의 잠금 표시가 모두 안내(guide) 아이콘이다');
  ok(!(await p.eval(`document.querySelector('.szf-op-tray').dataset.nudged`)), '밀어 주기 기록이 없다');
  ok(!(await toastTxt(p)).includes(tNew), '"새 건물이 열렸어요" 토스트가 없다');
  const sk = await rect(p, '.szf-op-skip');
  ok(sk && !sk.hid && sk.disp !== 'none', '안내 건너뛰기 단추가 보인다');
  await shot(p, '13.4-a-locked');
  await showCard(p, 'lab');
  await shot(p, '13.4-b-locked-cards');
  await tapSel(p, '.szf-op-card[data-id="lab"]', '잠긴 분석실 카드'); await p.sleep(400);
  const tt = await toastTxt(p);
  ok(tt.includes(tGuide), '잠긴 카드를 누르면 "' + tGuide + '" 라고 한다 (' + tt.slice(0, 60) + ')');
  ok(!(await p.eval(`!document.querySelector('.szf-op-cfm').hidden`)), '확인 바가 뜨지 않는다(무장 안 됨)');
  ok(((await bsOf(p)).nw | 0) === 0, '잠긴 카드를 눌러도 NEW 비트는 안 바뀐다');
  await shot(p, '13.4-c-toast');
  /* 건너뛰기 → 열린다. 트레이를 방금(1.5초 안) 만졌으니 알림은 미뤄졌다가 나온다 */
  await tapSel(p, '.szf-op-card[data-id="lab"]', '잠긴 분석실 카드(다시 — 트레이를 방금 만진 상태를 만든다)');
  const tTouch = Date.now();
  await tapSel(p, '.szf-op-skip', '건너뛰기');
  await p.waitFor(`((SZF.save.get().bs.tut|0)&2046)===2046`, 4000);
  ok(true, '건너뛰자 안내 비트가 다 켜졌다 (tut ' + (await bsOf(p)).tut + ')');
  /* 고정 대기 없이 바로 한 번에 읽는다 — 트레이를 만진 뒤 1.5초가 지나기 전이면 알림이 아직 나올 수 없다. 느려서 1.4초를 넘겼으면 판정이 안 되는 시료라 실패로 적고 다시 돌린다(조용히 건너뛰지 않게) */
  const dfr = await J(p, `JSON.stringify({nudged:document.querySelector('.szf-op-tray').dataset.nudged||'', nw:(SZF.save.get().bs.nw|0)})`);
  const dfrToast = (await toastTxt(p)).includes(tNew);
  const sinceTouch = Date.now() - tTouch;
  if (sinceTouch < 1400) ok(!dfr.nudged && dfr.nw === 0 && !dfrToast, '트레이를 방금 만졌으면 알림이 미뤄진다(밀어 주기 기록·본 것 비트·토스트 없음) — 만진 지 ' + sinceTouch + 'ms 에 읽음');
  else chk(false, '무효 시료: 만진 뒤 ' + sinceTouch + 'ms 가 지나 미뤄짐을 가를 수 없다(느린 실행 — 한 번 더 돌린다) — nudged "' + dfr.nudged + '" nw ' + dfr.nw);
  const ids1a = await trayIds(p);
  ok(ids1a.some(s => /^lab:new/.test(s)), '미뤄진 동안에도 NEW 점은 붙어 있다 (' + ids1a.join(' ') + ')');
  await p.waitFor(`/lab/.test(document.querySelector('.szf-op-tray').dataset.nudged||'')`, 4500);
  ok((await toastTxt(p)).includes(tNew), '1.5초가 지나자 알림 "' + tNew + '" 토스트가 나왔다');
  await p.sleep(300);
  const ids1 = await trayIds(p);
  note('건너뛴 뒤 트레이: ' + ids1.join(' '));
  ok(!ids1.some(s => /^lab:lock/.test(s)) && ids1.some(s => /^lab:new/.test(s)), '분석실 카드가 열리고 NEW 점이 붙었다');
  ok(ids1.some(s => /^mir:new/.test(s)) && !ids1.some(s => /^mir:lock/.test(s)), '패널이 있으니 거울 카드도 열린다');
  ok(((await bsOf(p)).nw | 0) === 5, '알림이 나가자 본 것 비트 1(분석실)·4(거울)가 저장됐다 (nw ' + (await bsOf(p)).nw + ')');
  chk(ids1.some(s => /^fab:lock/.test(s)), '제련로가 없으니 공방은 아직 잠겨 있다');
  const kinds2 = await p.eval(`(document.querySelector('.szf-op-card[data-id="fab"] .pr')||{dataset:{}}).dataset.p`);
  chk(kinds2 === 'smelt', '공방의 잠금 표시가 이제 안내가 아니라 제련로다 (' + kinds2 + ')');
  await p.sleep(1100);
  const lr = await rect(p, '.szf-op-card[data-id="lab"]');
  ok(lr.x >= 0 && lr.x + lr.w <= 360.5, '트레이가 밀려 분석실 카드가 화면 안에 있다 (' + Math.round(lr.x) + '..' + Math.round(lr.x + lr.w) + ')');
  ok(/lab/.test(await p.eval(`document.querySelector('.szf-op-tray').dataset.nudged||''`)), '밀어 준 카드 기록에 lab 이 있다');
  await shot(p, '13.4-d-unlocked');
  await newCardsInView(p, '13.4');
  /* 새로 읽으면 알림도 점도 없고 트레이는 처음 자리 */
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 1800 });
  await pin(p);
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
  await p.sleep(2600);
  const idsR = await trayIds(p);
  ok(!idsR.some(s => /new/.test(s)), '새로 읽으면 NEW 점이 없다 (' + idsR.join(' ') + ')');
  ok(!(await toastTxt(p)).includes(tNew), '새로 읽으면 알림 토스트가 없다');
  const trR = await J(p, `JSON.stringify({sl:document.querySelector('.szf-op-tray').scrollLeft, nudged:document.querySelector('.szf-op-tray').dataset.nudged||''})`);
  ok(trR.sl < 2 && !trR.nudged, '새로 읽으면 트레이가 처음 자리다 (scrollLeft ' + trR.sl + ')');
  await shot(p, '13.4-e-reloaded');
}

/* ───────── 13.5 ───────── */
async function t135(p) {
  /* 달 — 거울 카드가 있다(기준) */
  await openLab(p, 360, 640, { mods: L_MIR, id: 'm01' });
  chk((await trayIds(p)).some(s => /^mir/.test(s)), '달(φ 1): 거울 카드가 있다');
  /* 트리톤 */
  await openLab(p, 360, 780, { mods: L_FAR, id: 'm19', dat: 60, after: 1800 });
  const t0 = await trayIds(p);
  note('트리톤 트레이: ' + t0.join(' '));
  ok(await p.eval(`/트리톤/.test(document.querySelector('.szf-op').innerText)`), '열린 곳이 트리톤이다');
  ok(!t0.some(s => /^mir/.test(s)), '트리톤: 거울 카드가 아예 없다');
  ok(t0.some(s => /^lab/.test(s)) && t0.some(s => /^fab/.test(s)), '트리톤: 분석실·공방 카드는 있다');
  const v = await viewOf(p, 'm19');
  note('트리톤 상태: lab=' + v.lab + ' · 발전 ' + v.st.gen + ' · 자료/h ' + JSON.stringify(v.st.rateCapped));
  ok(v.lab === 'work' && v.st.gen >= 16 && v.st.gen < 16.05, '분석실이 전지(발전 ' + v.st.gen + ')로 일한다');
  await shot(p, '13.5-a-triton');
  await openSheetFromCell(p, 1, 5);
  const ss = await labSt(p);
  ok(ss.lab === 'work', '트리톤 시트: 분석실 일함 (' + ss.strip + ')');
  await shot(p, '13.5-b-triton-sheet');
  await tapSel(p, '.szf-lab-x', '시트 ×'); await p.waitFor(`!SZF.opLab.isOpen()`, 3000); await p.sleep(400);
  const fab = await J(p, `JSON.stringify(SZF.outpostOps.view('m19').fab)`);
  chk(fab && fab.built && fab.work, '트리톤 공방도 전지로 일한다 (' + JSON.stringify(fab) + ')');
  /* 세레스 */
  await openLab(p, 360, 780, { mods: L_FAR, id: 'm09', dat: 60, after: 1800 });
  const t1 = await trayIds(p);
  note('세레스 트레이: ' + t1.join(' '));
  ok(await p.eval(`/세레스/.test(document.querySelector('.szf-op').innerText)`), '열린 곳이 세레스다');
  ok(!t1.some(s => /^mir/.test(s)), '세레스(φ 0.13): 거울 카드가 없다');
  ok(t1.some(s => /^lab/.test(s)), '세레스: 분석실 카드는 있다');
  await shot(p, '13.5-c-ceres');
}

/* ───────── 13.6 ───────── */
async function sizeRun(p, w, h, tag, o) {
  o = o || {};
  MOUSE = !!o.mouse;
  await openLab(p, w, h, { mods: L_ALL, kit: 1, kq: 1.5, dat: 200, mobile: o.mobile, after: 1500 });
  await shot(p, '13.6-' + tag + '-a-open');
  if (w === 320) await newCardsInView(p, tag);
  for (const id of ['lab', 'fab', 'mir']) {
    const r = await showCard(p, id);
    ok(r.x >= 0 && r.x + r.w <= w + 1, tag + ': ' + id + ' 카드가 넘기면 화면 안에 완전히 들어온다');
    ok((await p.eval(HIT(`.szf-op-card[data-id="${id}"]`))) === 'ok', tag + ': ' + id + ' 카드 한가운데가 눌린다');
  }
  await shot(p, '13.6-' + tag + '-b-tray');
  if (w === 320) {
    /* 분석실 놓기를 앞둔 미리보기: 숫자가 안 잘리고 증감 알약이 화면 안 */
    const fcs = await freeCells(p);
    ok(fcs.length > 0, tag + ': 빈 칸이 있다');
    await tapCell(p, fcs[0][0], fcs[0][1], '빈 칸'); await p.sleep(350);
    await showCard(p, 'lab');
    await tapSel(p, '.szf-op-card[data-id="lab"]', '분석실 카드'); await p.sleep(550);
    await shot(p, '13.6-' + tag + '-b2-pending');
    await deltaAudit(p, tag + ' 분석실 미리보기');
    await tapSel(p, '.szf-op-cno', '취소'); await p.sleep(350);
  }
  await btnAudit(p, '.szf-op-act > *', tag + ' 작업 바');
  /* 새 건물 셋의 말풍선: 화면 안 · 단추 44px */
  for (const q of [[1, 5, 'lab'], [4, 6, 'fab'], [4, 4, 'mir']]) {
    if (q[2] === 'fab') await p.eval(`SZF.save.commit(function(x){ x.bs.b.m01.kq = 0.2; })`);   /* 칸 누름 = 키트 꺼내기가 되지 않게 선반을 비운 상태로 말풍선을 본다(읽기 아닌 심기 — 말풍선 모양 검사용) */
    await p.sleep(300);
    await tapCell(p, q[0], q[1], q[2] + ' 칸'); await p.sleep(600);
    const b = await rect(p, '.szf-op-bub');
    ok(!!b, tag + ': ' + q[2] + ' 말풍선이 열렸다');
    chk(b.x >= -0.5 && b.x + b.w <= w + 0.5 && b.y >= -0.5, tag + ': ' + q[2] + ' 말풍선이 화면 안에 있다 (' + Math.round(b.x) + '..' + Math.round(b.x + b.w) + ', y ' + Math.round(b.y) + ')');
    await btnAudit(p, '.szf-op-bub .bt', tag + ' ' + q[2] + ' 말풍선 단추');
    await shot(p, '13.6-' + tag + '-c-bub-' + q[2]);
    await tapCell(p, q[0], q[1], q[2] + ' 칸(닫기)'); await p.sleep(300);
  }
  /* 시트 */
  await openSheetFromCell(p, 1, 5);
  const sh = await J(p, `(function(){var s=document.querySelector('.szf-lab'), r=s.getBoundingClientRect(), l=document.querySelector('.szf-lab-list'); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,b:r.bottom,sh:l.scrollHeight,ch:l.clientHeight,vw:innerWidth,vh:innerHeight});})()`);
  note('시트: ' + JSON.stringify(sh));
  ok(sh.h <= sh.vh * 0.88 + 1 && sh.y >= -0.5 && sh.b <= sh.vh + 0.5, tag + ': 시트가 화면 안이고 88% 이하다');
  chk(sh.w <= 420 + 1, tag + ': 시트 폭이 420 이하다 (' + Math.round(sh.w) + ')');
  chk(Math.abs((sh.x + sh.w / 2) - sh.vw / 2) <= 2 || sh.vw <= 420, tag + ': 넓은 화면에서 시트가 가운데에 있다');
  await shot(p, '13.6-' + tag + '-d-sheet');
  await sheetAudit(p, tag + ' 시트');
  if (w === 320) await stripFit(p, tag);
  if (!o.land) {
    chk(sh.sh <= sh.ch + 1, tag + ': 다섯 줄이 스크롤 없이 들어간다 (scrollHeight ' + sh.sh + ' / ' + sh.ch + ')');
    const all = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-lab-row .buy'),function(b){var r=b.getBoundingClientRect(); return {y:r.top,b:r.bottom};}))`);
    chk(all.every(r => r.y >= 0 && r.b <= h), tag + ': 다섯 값 단추가 모두 화면 안이다');
  } else {
    chk(await p.eval(`(function(){var s=document.querySelector('.szf-lab-list'); return s.scrollHeight > s.clientHeight + 1;})()`), tag + ': (가로 폰) 줄 목록이 화면보다 길어 목록 안에서 민다');
    /* 맨 아래 줄(금형)을 손가락으로 밀어 올려 값 단추를 누른다 */
    const lr = await rect(p, '.szf-lab-list');                 /* 스크롤하는 것은 줄 목록이다(머리·×·띠는 고정) */
    const sx = lr.cx, sy0 = Math.min(lr.y + lr.h - 24, +(await p.eval('innerHeight')) - 24);
    for (let k = 0; k < 4; k++) {
      const b = await rect(p, '.szf-lab-row[data-tech="mold"] .buy');
      if (b.y >= lr.y && b.y + b.h <= Math.min(lr.y + lr.h, sh.vh) - 2) break;
      await p.touch('touchStart', sx, sy0);
      for (let s2 = 1; s2 <= 8; s2++) { await p.touch('touchMove', sx, sy0 - s2 * 16); await p.sleep(16); }
      await p.touch('touchEnd', 0, 0); await p.sleep(550);
    }
    note('목록 스크롤 ' + (await p.eval(`Math.round(document.querySelector('.szf-lab-list').scrollTop)`)) + 'px');
    ok(((await rect(p, '.szf-lab-x')).y >= 0) && (await p.eval(HIT('.szf-lab-x'))) === 'ok', tag + ': 목록을 밀어도 × 가 제자리에 있고 눌린다');
    ok(await p.eval(`(function(){var c=document.querySelector('.szf-lab-chip').getBoundingClientRect(); return c.top>=0&&c.bottom<=innerHeight;})()`), tag + ': 자료 칩도 제자리에 보인다');
    await shot(p, '13.6-' + tag + '-e-sheet-scrolled');
  }
  /* 맨 아래 줄 사기(금형 45) — 실제 입력 */
  const dat0 = (await labSt(p)).dat;
  await tapSel(p, '.szf-lab-row[data-tech="mold"] .buy', tag + ': 금형 값 단추');
  await p.sleep(400);
  const s1 = await labSt(p);
  ok(s1.rows.filter(r => r.id === 'mold')[0].lv === 1 && s1.dat < dat0, tag + ': 맨 아래 줄을 살 수 있다 (자료 ' + Math.round(dat0) + ' → ' + Math.round(s1.dat) + ')');
  await shot(p, '13.6-' + tag + '-f-bought');
  if (o.mouse) {
    await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(700);
    ok(!(await p.eval(`SZF.opLab.isOpen()`)), tag + ': Esc 한 번으로 시트가 닫힌다');
    ok(await p.eval(`!!document.querySelector('.szf-op')`), tag + ': 개척지는 그대로 열려 있다');
    await shot(p, '13.6-' + tag + '-g-after-esc');
    await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(900);
    ok(!(await p.eval(`!!document.querySelector('.szf-op')`)), tag + ': Esc 한 번 더로 개척지가 닫힌다');
  } else {
    await tapSel(p, '.szf-lab-x', tag + ': 시트 ×'); await p.waitFor(`!SZF.opLab.isOpen()`, 3000); await p.sleep(400);
  }
  await noHScroll(p, tag);
}
const t1361 = async p => { try { await sizeRun(p, 320, 568, '320x568'); } finally { MOUSE = false; } };
async function wideConfirm(p) {
  /* 740×360 (.wide 도크 232px): 분석실·공방 확인 바에서 자료/키트 미리보기 칩이 잘리거나 겹치지 않는다(B10) */
  await openLab(p, 740, 360, { mods: L_BASE, kit: 1, dat: 200, after: 1500 });
  for (const q of [['lab', '자료', 1, 5], ['fab', '키트', 4, 6]]) {   /* 이어진 칸 — 안 이어진 칸이면 미리보기 칩이 안 뜬다 */
    await tapCell(p, q[2], q[3], '이어진 빈 칸 (' + q[2] + ',' + q[3] + ')'); await p.sleep(350);
    await showCard(p, q[0]);
    await tapSel(p, '.szf-op-card[data-id="' + q[0] + '"]', q[0] + ' 카드'); await p.sleep(550);
    await shot(p, '13.6-740x360-h-confirm-' + q[0]);
    const r = await J(p, `(function(){var ci=document.querySelector('.szf-op-cinfo'), cf=document.querySelector('.szf-op-cfm'), cb=ci.getBoundingClientRect(), fb=cf.getBoundingClientRect(); var chips=[].map.call(ci.querySelectorAll('.cc > span, .mi'),function(e){var q=e.getBoundingClientRect(); return {c:e.className,l:q.left,r:q.right,t:q.top,b:q.bottom,txt:e.innerText.replace(/\\s+/g,' ')};}); var ok=document.querySelector('.szf-op-cok').getBoundingClientRect(), no=document.querySelector('.szf-op-cno').getBoundingClientRect(); return JSON.stringify({chips:chips,ci:{l:cb.left,r:cb.right,t:cb.top,b:cb.bottom,sh:ci.scrollHeight,ch:ci.clientHeight,sw:ci.scrollWidth,cw:ci.clientWidth},cf:{l:fb.left,r:fb.right,t:fb.top,b:fb.bottom},ok:{l:ok.left,r:ok.right,t:ok.top,b:ok.bottom},no:{l:no.left,r:no.right},vw:innerWidth,vh:innerHeight});})()`);
    note(q[0] + ' 확인 바 칩: ' + r.chips.map(c => c.c + '[' + c.txt + '] ' + Math.round(c.l) + '..' + Math.round(c.r) + '×' + Math.round(c.t) + '..' + Math.round(c.b)).join(' | '));
    const want = q[0] === 'lab' ? 'pd' : 'pf';
    chk(r.chips.some(c => c.c.indexOf(want) >= 0), q[1] + ' 미리보기 칩(' + want + ')이 있다');
    chk(r.chips.every(c => c.l >= r.ci.l - 0.5 && c.r <= r.ci.r + 0.5 && c.t >= r.ci.t - 0.5 && c.b <= r.ci.b + 0.5), q[0] + ' 확인 바: 칩이 정보 칸 밖으로 잘려 나가지 않는다');
    chk(r.ci.sh <= r.ci.ch + 1 && r.ci.sw <= r.ci.cw + 1, q[0] + ' 확인 바: 정보 칸이 넘치지 않는다 (세로 ' + r.ci.sh + '/' + r.ci.ch + ', 가로 ' + r.ci.sw + '/' + r.ci.cw + ')');
    let overlap = '';
    for (let i = 0; i < r.chips.length; i++) for (let j = i + 1; j < r.chips.length; j++) {
      const a = r.chips[i], b = r.chips[j];
      if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) overlap += a.c + '×' + b.c + ' ';
    }
    chk(!overlap, q[0] + ' 확인 바: 칩끼리 겹치지 않는다 ' + overlap);
    chk(r.ci.l >= r.no.r - 1 && r.ci.r <= r.ok.l + 1, q[0] + ' 확인 바: 정보 칸이 취소·✓ 단추와 안 겹친다');
    chk(r.ok.r <= r.vw + 0.5 && r.cf.b <= r.vh + 0.5 && r.cf.l >= -0.5, q[0] + ' 확인 바: ✓ 단추·바가 화면 안이다');
    const aud = await J(p, TEXT_AUDIT('ko', '.szf-op-cfm'));
    chk(aud.bad.length === 0, q[0] + ' 확인 바: 글자가 잘리거나 밖으로 나가지 않는다 ' + aud.bad.join(' / '));
    await tapSel(p, '.szf-op-cno', '취소'); await p.sleep(350);
  }
}
const t1362 = async p => { try { await sizeRun(p, 740, 360, '740x360', { land: true }); await wideConfirm(p); } finally { MOUSE = false; } };
const t1363 = async p => { try { await sizeRun(p, 1280, 800, '1280x800', { mouse: true, mobile: false }); } finally { MOUSE = false; } };

/* ───────── 13.7 ~ 13.12 : 언어별 글자 넘침 ───────── */
const tLang = (lang) => async function (p) {
  const seen = { bad: [], ell: [], n: 0, at: 0 };
  HOOK = async (pp, name) => {
    const a = await J(pp, TEXT_AUDIT(lang));
    seen.n += a.n; seen.at++;
    a.bad.forEach(b => { const m = name + ' · ' + b; if (seen.bad.indexOf(m) < 0) seen.bad.push(m); });
    a.ell.forEach(b => { const m = name + ' · ' + b; if (seen.ell.indexOf(m) < 0) seen.ell.push(m); });
  };
  HOOK.tag = '13.L-' + lang;
  MOUSE = false;
  try {
    await openLab(p, 320, 568, { mods: L_ALL, kit: 2, kq: 1.5, dat: 33, lang, after: 0 });
    ok((await p.eval(`SZF.lang`)) === lang, '언어가 ' + lang + ' 이다');
    await p.sleep(500);
    await shot(p, 'a-open-toast');                        /* 밀어 주기 토스트가 떠 있는 때 */
    await p.sleep(2200);
    for (const id of ['lab', 'fab', 'mir']) { await showCard(p, id); await shot(p, 'b-tray-' + id); }
    await btnAudit(p, '.szf-op-act > *', lang + ' 작업 바');
    /* 도움말 상자(셋째 줄 키워드) */
    await tapSel(p, '.szf-op-hp', '도움말 단추'); await p.sleep(500);
    await shot(p, 'c-help');
    await tapSel(p, '.szf-op-hp', '도움말 닫기'); await p.sleep(300);
    /* 확인 바 미리보기(분석실) */
    const free = await freeCells(p);
    ok(free.length > 0, '빈 칸이 있다');
    const fc = free[0];
    await tapCell(p, fc[0], fc[1], '빈 칸'); await p.sleep(350);
    await showCard(p, 'lab');
    await tapSel(p, '.szf-op-card[data-id="lab"]', '분석실 카드'); await p.sleep(550);
    await shot(p, 'd-confirm-lab');
    await showCard(p, 'fab');
    await tapSel(p, '.szf-op-cno', '취소'); await p.sleep(350);
    /* 공방: 상자 → 꺼내기(글자·날아가는 모습) → 말풍선 */
    await tapCell(p, 4, 6, '공방 칸'); await p.sleep(180);
    await shot(p, 'e-fab-taken');
    await p.sleep(1500);
    await tapCell(p, 4, 6, '공방 칸(말풍선)'); await p.sleep(500);
    await shot(p, 'f-bubble-fab');
    await tapCell(p, 4, 6, '공방 칸(닫기)'); await p.sleep(300);
    await tapCell(p, 4, 4, '거울 칸'); await p.sleep(500);
    await shot(p, 'g-bubble-mir');
    await tapCell(p, 4, 4, '거울 칸(닫기)'); await p.sleep(300);
    await tapCell(p, 1, 5, '분석실 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.lab')`, 3000); await p.sleep(400);
    await shot(p, 'h-bubble-lab');
    await tapSel(p, '.szf-op-bub .bt.lab', '연구 단추');
    await p.waitFor(`SZF.opLab.isOpen() && !!document.querySelector('.szf-lab-layer.in .szf-lab')`, 3000); await p.sleep(600);
    await shot(p, 'i-sheet');
    await sheetAudit(p, lang + ' 시트');
    await stripFit(p, lang);
    const sh = await J(p, `(function(){var s=document.querySelector('.szf-lab'), l=document.querySelector('.szf-lab-list'); return JSON.stringify({sh:l.scrollHeight,ch:l.clientHeight,ssh:s.scrollHeight,sch:s.clientHeight});})()`);
    chk(sh.sh <= sh.ch + 1 && sh.ssh <= sh.sch + 1, lang + ': 연구 시트가 스크롤 없이 들어간다 (list ' + sh.sh + '/' + sh.ch + ', sheet ' + sh.ssh + '/' + sh.sch + ')');
    /* 자료가 모자란 줄을 눌러 '… 부족' 글줄을 띄운다(긴 언어에서 가장 긴 줄) */
    const sts = await labSt(p);
    const short = sts.rows.filter(r => r.st === 'short')[0];
    ok(!!short, '자료가 모자란 줄이 있다 (' + (short && short.id) + ')');
    await tapSel(p, `.szf-lab-row[data-tech="${short.id}"] .buy`, '모자란 줄 값 단추'); await p.sleep(250);
    await shot(p, 'j-sheet-short');
    const s2 = await labSt(p);
    chk(/\d/.test(s2.rows.filter(r => r.id === short.id)[0].text), lang + ': 모자란 줄이 부족한 양을 말한다 (' + s2.rows.filter(r => r.id === short.id)[0].text + ')');
    await p.sleep(1700);
    /* 살 수 있는 줄 하나를 사서 단계 점·글자가 어떻게 바뀌는지 */
    await tapSel(p, '.szf-lab-row[data-tech="cell"] .buy', '고효율 셀 값 단추'); await p.sleep(300);
    await shot(p, 'k-sheet-bought');
    await tapSel(p, '.szf-lab-x', '시트 ×'); await p.waitFor(`!SZF.opLab.isOpen()`, 3000); await p.sleep(400);
    await shot(p, 'z-after');
  } finally { HOOK = null; }
  note(lang + ': 잰 자리 ' + seen.at + '곳 · 글자 ' + seen.n + '개');
  seen.ell.forEach(m => console.log('  !!  말줄임표(글자가 잘려 … 로 보인다): ' + m));
  seen.bad.forEach(m => console.log('  !!  ' + m));
  ok(seen.at >= 12 && seen.n >= 80, lang + ': 충분히 쟀다 (' + seen.at + '곳, 글자 ' + seen.n + '개)');
  chk(seen.bad.length === 0, lang + ': 320px 에서 보이는 글자가 화면·단추·상자 밖으로 나가지 않고 한글이 새지 않는다 (' + seen.bad.length + '건)');
  chk(seen.ell.length === 0, lang + ': 320px 에서 말줄임표로 잘린 글자가 없다 (' + seen.ell.length + '건)');
  await noHScroll(p, lang);
};

/* ───────── 13.13 ───────── */
async function t1313(p) {
  const save = mkSave({ mods: L_BASE, kit: 1, dat: 50, nb: 3 });
  /* 옛 저장 = 새 키가 하나도 없다 */
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 2200, clear: true, storage: { lp_stat_me: '1', szf_save: save } });
  await pin(p);
  const raw0 = await p.eval(`localStorage.getItem('szf_save')`);
  const b00 = await bsOf(p);
  ok(!('ot' in b00) && !('nw' in b00) && !('kq' in b00.b.m01) && b00.v === 1, '옛 저장이 그대로 읽힌다: ot·nw·kq 없음, bs.v 1');
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000); await p.sleep(3000);
  await shot(p, '13.13-a-opened');
  const b01 = await bsOf(p);
  note('열고 3초 뒤 bs 키: ' + Object.keys(b01).join(','));
  chk(!('ot' in b01) && !('kq' in b01.b.m01) && b01.v === 1 && (b01.nw | 0) === 3, '열어 보기만 한 뒤: ot·kq 는 안 생겼고 v 는 1, 알림(분석실·공방)만 본 것 비트 3 으로 기록됐다 (nw ' + b01.nw + ')');
  const mods0 = JSON.stringify(b00.b.m01.m), mods1 = JSON.stringify(b01.b.m01.m);
  chk(mods0 === mods1, '모듈 배열이 한 글자도 안 바뀌었다');
  const raw1 = await p.eval(`localStorage.getItem('szf_save')`);
  const ref0 = JSON.parse(raw0);
  const stripT = s => { const o = JSON.parse(s); delete o.rev; delete o.upd; delete o.lastSeen; if (o.daily) delete o.daily.day; if (o.bs) Object.keys(o.bs).forEach(k => { if (k === 'nw') delete o.bs[k]; else if (/^(pk_d|dy[a-z]|pod_|rv_)/.test(k) && !(ref0.bs && k in ref0.bs) && o.bs[k] === 0) delete o.bs[k]; }); if (o.bs && o.bs.b) Object.keys(o.bs.b).forEach(k => { delete o.bs.b[k].t; }); return JSON.stringify(o); };
  chk(raw0 === raw1 || stripT(raw0) === stripT(raw1), '저장 바이트: ' + (raw0 === raw1 ? '완전히 같다' : '시각 필드(rev·upd·lastSeen·t)와 알림 비트(nw)·원래 없던 놀이 키(값이 정확히 0 인 것만)·daily.day 를 빼면 같다'));
  note('저장 길이 ' + raw0.length + ' → ' + raw1.length);
  if (raw0 !== raw1 && stripT(raw0) !== stripT(raw1)) { const A = JSON.parse(stripT(raw0)), B = JSON.parse(stripT(raw1)); const d = []; const walk = (x, y, pth) => { if (x && y && typeof x === 'object' && typeof y === 'object') { new Set(Object.keys(x).concat(Object.keys(y))).forEach(k => walk(x[k], y[k], pth + '.' + k)); } else if (JSON.stringify(x) !== JSON.stringify(y)) d.push(pth + ': ' + JSON.stringify(x) + ' → ' + JSON.stringify(y)); }; walk(A, B, ''); note('달라진 곳: ' + d.slice(0, 8).join(' | ')); }
  /* 새 기능을 쓴다: 분석실 놓기(진짜 터치) */
  const free = await freeCells(p);
  const cell = free.filter(c => c[0] === 1 && c[1] === 5)[0] || free[0];
  await tapCell(p, cell[0], cell[1], '빈 칸'); await p.sleep(350);
  await showCard(p, 'lab');
  await tapSel(p, '.szf-op-card[data-id="lab"]', '분석실 카드'); await p.sleep(450);
  await tapSel(p, '.szf-op-cok', '✓ 단추');
  await p.waitFor(`SZF.save.get().bs.b.m01.m.some(function(q){return q[0]==='lb';})`, 4000);
  const b2 = await bsOf(p);
  ok(b2.v === 2, '분석실을 놓자 bs.v 가 2 다');
  ok((b2.nw | 0) === 3, '알림 때 생긴 nw 3 이 그대로다 (' + b2.nw + ')');
  await p.waitFor(`SZF.save.get().bs.b.m01.m.some(function(q){return q[0]==='lb'&&q[3]<=SZF.now();})`, 12000).catch(async () => { note('빠른 공사가 아니어서 완공 시각을 당겨 심었다'); await p.eval(`SZF.save.commit(function(x){ x.bs.b.m01.m.forEach(function(q){ if(q[0]==='lb') q[3]=${OLD}; }); })`); });
  await p.sleep(900);
  ok((await bsOf(p)).v === 2, '완공 뒤에도 v 2');
  await shot(p, '13.13-b-lab-built');
  /* 철거: 말풍선 → 휴지통(한 번 무장 → 두 번째 확정) */
  await tapCell(p, cell[0], cell[1], '분석실 칸'); await p.waitFor(`!!document.querySelector('.szf-op-bub .bt.rm')`, 3000); await p.sleep(300);
  await tapSel(p, '.szf-op-bub .bt.rm', '철거 단추(무장)'); await p.sleep(400);
  await tapSel(p, '.szf-op-bub .bt.rm', '철거 단추(확정)'); await p.sleep(700);
  ok(!(await hasMod(p, 'lb', cell[0], cell[1])), '분석실이 철거됐다');
  const b3 = await bsOf(p);
  ok(b3.v === 1, '다 철거하니 bs.v 가 다시 1 이다 (' + b3.v + ')');
  chk(!('ot' in b3), '연구는 안 샀으니 ot 는 여전히 없다');
  note('철거 뒤 bs 키: ' + Object.keys(b3).join(',') + ' · nw ' + b3.nw);
  await shot(p, '13.13-c-demolished');
}

/* ───────── 13.14 ───────── */
const DECIDE_SRC = `window.__podDecide = function(look){
  var s = SZF.opPod.isOpen() ? SZF.opPod._state() : null;
  if(!s) return JSON.stringify({ph:null});
  if(s.phase !== 'fly') return JSON.stringify({ph:s.phase});
  var Z = SZFO.pod, o = s.ps, ps = {x:o.x,y:o.y,vx:o.vx,vy:o.vy,fuel:o.fuel,fuel0:o.fuel0,tick:o.tick,done:false,ga:o.ga,aM:o.aM,assist:o.assist,cargo:{kind:o.cargo},bump:0};
  for(var i=0;i<(look==null?6:look)&&!ps.done;i++) Z.step(ps, s.thr?1:0, s.side8);
  var a = Z.autopilot(ps);
  return JSON.stringify({ph:'fly', thr:a.thr, side:a.side8, y:o.y, vy:o.vy, fuel:o.fuel});
};`;
const padPt = (pr, thr, side8) => {
  const a = side8 === 0 ? 0 : (0.12 + (Math.abs(side8) / 8) * 0.704 + 0.01);
  return [pr.x + pr.w / 2 + Math.sign(side8) * Math.min(1, a) * (pr.w / 2) * 0.98, pr.y + pr.h * (thr ? 0.8 : 0.18)];
};
const podState = p => J(p, `JSON.stringify(SZF.opPod.isOpen() ? SZF.opPod._state() : null)`);
async function flyOnce(p) {
  await p.eval(DECIDE_SRC);
  let s = await podState(p);
  ok(s && (s.phase === 'hold' || s.phase === 'fly'), '비행 화면이 열려 있다 (' + (s && s.phase) + ')');
  const pr = s.pad; let down = false, last = null;
  const to = async (thr, side) => {
    const [x, y] = padPt(pr, thr, side);
    if (last && Math.abs(last[0] - x) < 0.5 && Math.abs(last[1] - y) < 0.5) return;
    if (!down) { await p.touch('touchStart', x, y); down = true; } else await p.touch('touchMove', x, y);
    last = [x, y];
  };
  const t0 = Date.now();
  if (s.phase === 'hold') { await to(1, 0); await p.waitFor(`SZF.opPod._state().phase!=='hold'`, 4000); }
  for (;;) {
    if (Date.now() - t0 > 45000) throw new Error('분석실 검사 실패: 포드 비행이 45초 안에 안 끝났다');
    const d = await J(p, `window.__podDecide(6)`);
    if (!d || d.ph !== 'fly') break;
    await to(d.thr, d.side);
    await p.sleep(16);
  }
  if (down) await p.touch('touchEnd', 0, 0);
  await p.waitFor(`SZF.opPod.isOpen() && SZF.opPod._state().phase==='res'`, 8000);
  return podState(p);
}
const POD0 = { pod_tu: 1, pod_n: 1, pod_dn: 0 };
async function openPodViaBoard(p) {
  await tapSel(p, '.szf-op-a.board', '작전판 단추');
  await p.waitFor(`!!document.querySelector('.szf-bd-layer.in .szf-bd')`, 4000); await p.sleep(450);
  await tapSel(p, '.szf-bd-card[data-play="pod"]', '포드 카드');
  await p.waitFor(`SZF.opPod.isOpen() && !!SZF.opPod._state().pad && SZF.opPod._state().pad.w>0`, 5000);
  await p.sleep(900);
}
const gauge = p => J(p, `JSON.stringify((function(){var f=document.querySelector('.szf-hs-pd .pd-fuel'); var r=f.getBoundingClientRect(); var tr=f.querySelector('.tr'), tq=tr.getBoundingClientRect(), cs=getComputedStyle(tr), ps=getComputedStyle(tr,'::after'), tk=getComputedStyle(tr,'::before'); var s=SZF.opPod._state(); return {x:r.left,r:r.right,w:r.width,tw:tq.width,basis:parseFloat(cs.flexBasis)||0,bon:tr.classList.contains('bon'),segW:ps.content==='none'?0:parseFloat(ps.width)||0,segBg:ps.backgroundColor,segImg:ps.backgroundImage,segBorder:ps.borderLeftColor,tickW:tk.content==='none'?0:parseFloat(tk.width)||0,tickBg:tk.backgroundColor,tickLeft:tk.content==='none'?-1:parseFloat(tk.left)||0,f:getComputedStyle(f).getPropertyValue('--f'),bw:getComputedStyle(f).getPropertyValue('--bw'),fb:getComputedStyle(f).getPropertyValue('--fb'),fw:getComputedStyle(f).getPropertyValue('--fw'),fuel0:s.ps.fuel0,fuel:s.ps.fuel,vw:innerWidth,assist:s.assist};})())`);
async function podBoot(p, w, h, ot) {
  await openLab(p, w, h, { mods: L_ALL, dat: 10, ot: ot || 0, pod: POD0, kit: 1, after: 1200 });
}
async function t1314(p) {
  /* (가) 노즐 0 단계: 기준 연료·막대 */
  await podBoot(p, 320, 568, 0);
  await openPodViaBoard(p);
  await shot(p, '13.14-a-pod-jet0');
  const g0 = await gauge(p);
  note('노즐 0: ' + JSON.stringify(g0));
  await tapSel(p, '.szf-hs-pd .hs-x', '포드 닫기'); await p.waitFor(`!SZF.opPod.isOpen()`, 3000); await p.sleep(400);
  /* (나) jet 2단계(ot = 2<<6 = 128) */
  await podBoot(p, 320, 568, 128);
  ok(((await bsOf(p)).ot | 0) === 128, '심은 연구: jet 2단계(ot 128)');
  await openPodViaBoard(p);
  const g2 = await gauge(p);
  note('노즐 2: ' + JSON.stringify(g2));
  const ratio = g2.fuel0 / g0.fuel0;
  ok(Math.abs(ratio - 1.2) < 0.01, '시작 연료가 20% 늘었다 (' + g0.fuel0 + ' → ' + g2.fuel0 + ', ×' + ratio.toFixed(3) + ')');
  const clamped = g2.tw < g2.basis - 1;
  note('막대 칸 ' + Math.round(g0.tw) + ' → ' + Math.round(g2.tw) + 'px (기준 ' + Math.round(g2.basis) + 'px) · ' + (clamped ? '폭이 막혀 더 길어질 수 없다' : '자리가 있다'));
  if (!clamped) chk(g2.tw > g0.tw + 1, '자리가 있는 곳에서는 연료 막대가 눈에 띄게 길어졌다 (' + Math.round(g0.tw) + ' → ' + Math.round(g2.tw) + 'px, --fw ' + g0.fw + ' → ' + g2.fw + ')');
  chk(!g0.bon && g0.segW === 0, '노즐 0 단계: 금빛 토막이 없다 (bon ' + g0.bon + ', --fb ' + g0.fb + ')');
  chk(g2.bon && g2.segW >= 6, '노즐 2 단계(320px): 막대 끝에 금빛 토막이 보인다 (폭 ' + Math.round(g2.segW) + 'px, --fb ' + g2.fb + ', 배경 ' + g2.segBg + ')');
  chk(g2.segW <= g2.tw * 0.3 && /repeating-linear-gradient/.test(g2.segImg) && /255, 2\d\d, /.test(g2.segImg), '토막 폭이 막대의 몫(≈17%)이고 금빛 줄무늬다 (' + Math.round(g2.segW / g2.tw * 100) + '%)');
  const wantShare = 1 - g0.fuel0 / g2.fuel0;
  chk(Math.abs(g2.segW / g2.tw - wantShare) < 0.04, '가득 찬 탱크에서 토막이 막대의 정확한 몫이다: ' + (g2.segW / g2.tw).toFixed(3) + ' vs 1 − ' + g0.fuel0 + '/' + g2.fuel0 + ' = ' + wantShare.toFixed(3));
  chk(g2.tw >= g0.tw - 1, '연구를 해도 막대가 짧아지지 않는다(폭이 막혀도) (' + Math.round(g0.tw) + ' → ' + Math.round(g2.tw) + 'px)');
  chk(g2.tickW >= 1.5 && g2.tickW <= 2.5 && /255, 2\d\d, /.test(g2.tickBg), '보통 탱크가 끝나는 자리에 가는 금빛 눈금이 있다 (폭 ' + g2.tickW + 'px, ' + g2.tickBg + ')');
  chk(!g0.bon || g0.tickW === 0, '보너스가 없으면 눈금도 없다');
  ok(g2.x >= 0 && g2.r <= g2.vw + 0.5, '320px 에서 막대가 화면 안에 있다 (' + Math.round(g2.x) + '..' + Math.round(g2.r) + ' / ' + g2.vw + ')');
  ok(await p.eval(`document.documentElement.scrollWidth <= innerWidth + 1`), '가로로 넘치지 않는다');
  const pa = await J(p, `(function(){var root=document.querySelector('.szf-hs-pd'); var out=[]; [].forEach.call(root.querySelectorAll('button'),function(b){var r=b.getBoundingClientRect(),c=getComputedStyle(b); if(r.width>0&&c.visibility==='visible'&&r.right>innerWidth+1) out.push(b.className);}); return JSON.stringify(out);})()`);
  ok(pa.length === 0, '단추가 오른쪽으로 삐져나가지 않는다');
  await shot(p, '13.14-b-pod-jet2-320');
  const res0 = await resOf(p), bs0 = await bsOf(p);
  const r = await flyOnce(p);
  note('비행 결과: retry ' + r.retry + ' · 등급 ' + r.grade + ' · 최종 연료 ' + (r.ps && r.ps.fuel));
  await p.sleep(1300);
  await shot(p, '13.14-c-pod-result');
  chk(!r.retry, '한 판이 정산됐다(쿵 아님) — 정밀 노즐 단계에서도 착륙·보상이 정상이다');
  if (!r.retry) {
    const res1 = await resOf(p), bs1 = await bsOf(p);
    chk((bs1.pod_n | 0) === (bs0.pod_n | 0) + 1, 'pod_n 이 하나 늘었다 (' + bs0.pod_n + ' → ' + bs1.pod_n + ')');
    chk(res1.aly > res0.aly || res1.prp > res0.prp || res1.dat > res0.dat || (bs1.kit | 0) > (bs0.kit | 0), '보상이 들어왔다 (합금 ' + res0.aly + '→' + res1.aly + ' · 추진제 ' + res0.prp + '→' + res1.prp + ' · 자료 ' + res0.dat + '→' + res1.dat + ' · 키트 ' + bs0.kit + '→' + bs1.kit + ')');
  }
  await tapSel(p, '.szf-hs-pd .hs-x', '포드 닫기'); await p.waitFor(`!SZF.opPod.isOpen()`, 3000); await p.sleep(400);

  /* (나-2) 진짜로 추력을 눌러 연료가 보통 탱크 아래로 내려가면: 토막 폭 0 · 눈금은 남는다 */
  await podBoot(p, 320, 568, 128);
  await openPodViaBoard(p);
  const gf = await gauge(p);
  chk(gf.segW > 4 && gf.tickW > 0, '비행 전: 토막과 눈금이 둘 다 있다 (토막 ' + Math.round(gf.segW) + 'px · 눈금 ' + gf.tickW + 'px)');
  const sb = await podState(p), [bx, by] = padPt(sb.pad, 1, 0), fbShare = (parseFloat(gf.fb) || 0) / 100;
  chk(fbShare > 0.05 && fbShare < 0.4, '--fb = ' + gf.fb);
  await p.touch('touchStart', bx, by);
  let mid = null;
  try {
    await p.waitFor(`(function(){var s=SZF.opPod._state(); return s.phase==='fly' && s.ps.fuel/s.ps.fuel0 < ${(1 - fbShare - 0.03).toFixed(3)};})()`, 9000);
    await p.sleep(250);
    mid = await gauge(p);
    await shot(p, '13.14-b2-pod-jet2-320-burnt');
  } finally { await p.touch('touchEnd', 0, 0); }
  ok(!!mid, '진짜 추력으로 연료가 보통 탱크 아래로 내려갔다 (연료 ' + (mid && (mid.fuel / mid.fuel0).toFixed(3)) + ')');
  note('연료를 태운 뒤: ' + JSON.stringify(mid));
  chk(mid.segW === 0, '보너스 연료가 다 타면 줄무늬 토막 폭이 0 이다 (' + mid.segW + 'px, --bw ' + mid.bw + ')');
  chk(mid.tickW > 0 && mid.tickLeft > 0, '눈금은 그대로 남아 있다 (폭 ' + mid.tickW + 'px, 왼쪽 ' + Math.round(mid.tickLeft) + 'px)');
  await tapSel(p, '.szf-hs-pd .hs-x', '포드 닫기'); await p.waitFor(`!SZF.opPod.isOpen()`, 3000); await p.sleep(400);

  /* (다) 기지 실루엣: 서로 다른 모듈 7종이 여러 열에 선 기지로 포드 장면을 열어 사진 */
  await podBoot(p, 360, 640, 0);
  await openPodViaBoard(p);
  await p.sleep(700);
  await shot(p, '13.14-d-pod-silhouettes-360');
  const mods = await J(p, `JSON.stringify(SZF.save.get().bs.b.m01.m.map(function(q){return q[0]+'@'+q[1];}))`);
  note('기지 모듈(칸 열): ' + mods.join(' '));
  await tapSel(p, '.szf-hs-pd .hs-x', '포드 닫기'); await p.waitFor(`!SZF.opPod.isOpen()`, 3000); await p.sleep(400);

  /* (라) thump: 지층 두드리기 빗나감 한도 +1 — 같은 저장에서 기준과 비교 */
  async function surveyPips(label, ot) {
    await openLab(p, 360, 640, { mods: L_BASE, dat: 10, ot: ot, nb: 0, kit: 1, after: 1200 });
    ok((await p.eval(`SZF.save.get().bs.ot|0`)) === ot, label + ': 심은 연구 ot=' + ot);
    ok((await p.eval(HIT('.szf-op-a.survey'))) === 'ok', label + ': 지층 분석 단추가 눌린다');
    await tapSel(p, '.szf-op-a.survey', label + ': 지층 분석 단추');
    await p.waitFor(`!!document.querySelector('.hs-pips .pp')`, 5000); await p.sleep(900);
    const n = await p.eval(`document.querySelectorAll('.hs-pips .pp').length`);
    await shot(p, '13.14-e-survey-' + label);
    return +n;
  }
  const m0 = await surveyPips('thump0', 0);
  note('thump 0단계: 빗나감 점 ' + m0 + '개');
  const m1 = await surveyPips('thump1', 16);
  note('thump 1단계: 빗나감 점 ' + m1 + '개');
  ok(m1 === m0 + 1, '진동 탐침 1단계: 빗나감 한도가 +1 이다 (' + m0 + ' → ' + m1 + ')');
  /* 몇 번 진짜로 두드린다 */
  const cells = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.hs-c'),function(b){return [+b.dataset.x,+b.dataset.y];}).slice(0,60))`);
  ok(cells.length >= 9, '두드릴 칸이 있다 (' + cells.length + ')');
  const t0 = await J(p, `JSON.stringify({taps:document.querySelector('.hs-taps b')?document.querySelector('.hs-taps b').textContent:null})`);
  let tapped = 0;
  for (const c of cells.slice(0, 5)) {
    const sel = `.hs-c[data-x="${c[0]}"][data-y="${c[1]}"]`;
    if ((await p.eval(HIT(sel))) !== 'ok') continue;
    const rr = await rect(p, sel); await p.tap(rr.cx, rr.cy); await p.sleep(350); tapped++;
  }
  const t1 = await J(p, `JSON.stringify({taps:document.querySelector('.hs-taps b')?document.querySelector('.hs-taps b').textContent:null, miss:document.querySelectorAll('.hs-pips .pp.used').length, tot:document.querySelectorAll('.hs-pips .pp').length})`);
  ok(tapped >= 3, '진짜 터치로 ' + tapped + '칸을 두드렸다');
  note('두드림 남은 수 ' + t0.taps + ' → ' + t1.taps + ' · 빗나감 ' + t1.miss + '/' + t1.tot);
  chk(+t1.taps < +t0.taps, '두드릴 때마다 두드림 수가 줄어든다');
  await shot(p, '13.14-f-survey-tapped');
}

/* ───────── 13.15 : 빈 칸이 하나도 없는 땅에서도 잠금이 맞다 ───────── */
async function t1315(p) {
  /* 바위 없는 8칸을 전부 채웠다(제련로·패널 없음) → 놓을 칸을 시험해 볼 수 없어 카드의 잠금은 isLocked 로 판단한다 */
  const FULL = [M('ha', 1, 6), M('rt', 2, 5), M('rt', 3, 5), M('lb', 1, 5), M('tu', 4, 5), M('tu', 4, 6), M('tu', 4, 4), M('tu', 3, 4),
    M('tu', 2, 3), M('tu', 3, 3), M('tu', 1, 4), M('tu', 2, 4), M('tu', 0, 5), M('tu', 0, 6), M('tu', 5, 6)];
  await openLab(p, 360, 640, { mods: FULL, kit: 1, dat: 50, after: 1500 });
  const fc = await freeCells(p);
  ok(fc.length === 0, '빈 칸이 하나도 없다 (' + JSON.stringify(fc) + ')');
  const ids = await trayIds(p);
  note('트레이: ' + ids.join(' '));
  ok(ids.some(s => /^fab:lock/.test(s)), '안내가 끝났어도 제련로가 없으면 공방 카드는 잠겨 있다');
  ok(ids.some(s => /^mir:lock/.test(s)), '패널이 없으면 거울 카드도 잠겨 있다');
  ok(!ids.some(s => /^lab:lock/.test(s)), '거주 모듈이 있으니 분석실 카드는 열려 있다');
  ok(!ids.some(s => /^(fab|mir)/.test(s) && /new/.test(s)), '잠긴 카드에는 NEW 점이 없다');
  await shot(p, '13.15-a-full-land');
}

/* ───────── 진입 ───────── */
export default async function (p) {
  let ran = 0;
  const run = async (n, title, f) => {
    if (!want(n)) return;
    ran++; console.log('· ' + n + ' ' + title);
    FAILS.length = 0;
    await f(p);
    if (FAILS.length) throw new Error('분석실 검사 실패(' + n + '): ' + FAILS.length + '건 — ' + FAILS.join(' / '));
  };
  await run('13.1', '안내를 끝낸 사람 · 분석실 짓기 → 연구 사기 (360×640)', t131);
  await run('13.2', '키트 공방 · 상자 배지 · 꺼내기', t132);
  await run('13.3', '집광 거울 · 미리보기 · 반짝임', t133);
  await run('13.4', '안내 중인 새 사람 · 잠금 → 건너뛰면 열림', t134);
  await run('13.5', '먼 곳 · 세레스 · 거울 카드 없음', t135);
  await run('13.6.1', '320×568', t1361);
  await run('13.6.2', '가로 폰 740×360', t1362);
  await run('13.6.3', 'PC 1280×800 마우스·Esc', t1363);
  const LG = ['ja', 'zh', 'es', 'pt', 'en', 'ko'];
  for (let i = 0; i < LG.length; i++) await run('13.' + (7 + i), '320×568 ' + LG[i] + ' — 글자 넘침', tLang(LG[i]));
  await run('13.13', '옛 저장 바이트 불변 · v 올림/내림', t1313);
  await run('13.14', '연구 jet·thump → 포드·지층', t1314);
  await run('13.15', '빈 칸이 없는 땅 · 카드 잠금(isLocked 경로)', t1315);
  if (ran === 0) throw new Error('분석실 검사 실패: ONLY=' + ONLY + ' 에 맞는 묶음이 없다(13.1 ~ 13.14)');
  if (p.errors && p.errors.length) { console.log('  페이지 오류: ' + JSON.stringify(p.errors.slice(0, 5))); throw new Error('분석실 검사 실패: 페이지 오류 ' + p.errors.length + '건'); }
  console.log('분석실 검사 통과 (ONLY=' + (ONLY || '전체') + ', 묶음 ' + ran + '개)');
}
