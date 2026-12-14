/* 은하 개척 — 개척지 놀이 '보급 포드 착륙'(OUTPOST_PLAY.md 8.B) 진짜 입력 검사. 10번 묶음.

     ONLY=10.1 SHOTS=<폴더> node scripts/frontier/shot.mjs scripts/frontier/outpost-pod.steps.mjs     (한 번에 4분을 넘기지 않게 ONLY 로 나눈다)

   엔진 함수를 불러 단계를 건너뛰지 않는다. 비행은 CDP 터치·마우스·키로만 조종한다. 예외는 일회용 시작(`?dev=outpost` 저장 · 도우미 단계용 pod_st 심기 ·
   작전판이 아직 없을 때 SZF.opPod.open 으로 여는 것)뿐이다. 페이지 안의 SZF.opPod._state() 는 '사람이 눈으로 보는 것'의 대용이다.

     10.1  폰 360×640: 첫 1.5초(유령·한 줄 글·가이드 점선·패드 두 띠) → 유령 포드가 레슨을 날아 줌(높이·화살표 색·손가락 동기) → 첫 누름에 사라짐 →
           진짜 터치로 한 판(화살표 색 변화·라이브=재생) → 저장 한 번만 반영 → 새로고침해도 다시 안 준다
     10.2  연습 비행 쿵: 누르고 있다 연료가 끝난다 → '한 번 더'·pod_n 불변·같은 시작
     10.3  긴 누르기 3초(메뉴·선택·취소 없음) · 키보드 Space+←/→ 로 스크롤 안 움직임
     10.4  새로고침: 비행 중 → 같은 pod_n·같은 시작 / 착륙 직후 → 다음 포드
     10.5  하루 3대 → '내일 다시' → 시계를 UTC 경계로 → 풀림 · 한 해 앞으로 갔다 되돌려도 최대 하루
     10.6  도우미 사다리(pod_st 2·4·6): 아이콘·연료 막대·가이드 점선·완벽 안 나옴
     10.7  화면 크기: 320×568 · 가로 폰 640×360 · PC 1280×800(마우스 + 키 한 판)
     10.8  영어 한 판 · 최악 두 세계(m23 ga 9 · m24 ga 30) · 숨은 탭 일시정지와 '계속'
     10.9  착륙 신호등 화면(OUTPOST_YARD.md 3.3): 감속선·유도등·빛기둥·과녁 고리 — 신호등 없는 같은 판과 견준다 · 320px 에서도 고리가 14px 이상
     10.10 과녁 착륙: 자동조종 입력표를 진짜 터치로 → 금빛 고리 · 결과 칩 하나 더(+N, 글자 없음) · 저장 합금 증가 = 화물 칩 + 과녁 칩 · 320 폭·가로 폰 결과 카드
     10.11 비행 중 신호등이 완공: 시작에 본 0 으로 판정(과녁 없음) → 다음 포드·연습은 새로 읽어 1 */
const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';
const want = n => !ONLY || ONLY.split(',').indexOf(String(n)) >= 0;
const ok = (c, msg) => { if (!c) throw new Error('포드 검사 실패: ' + msg); console.log('  ok  ' + msg); };
const note = msg => console.log('  ..  ' + msg);
const J = async (p, js) => { const v = await p.eval(js); return v == null ? null : JSON.parse(v); };
const shot = async (p, name) => { if (SHOTS) await p.shot(SHOTS + '/' + name + '.png'); };

const RECT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return null; var r=e.getBoundingClientRect(), c=getComputedStyle(e); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2,vis:c.visibility,disp:c.display,op:+c.opacity,hid:!!e.hidden,cls:e.className});})()`;
const HIT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return 'none'; var r=e.getBoundingClientRect(); var x=r.left+r.width/2, y=r.top+r.height/2; if(x<0||y<0||x>innerWidth||y>innerHeight) return 'offscreen'; var t=document.elementFromPoint(x,y); if(!t) return 'null'; if(e===t||e.contains(t)) return 'ok'; return 'covered:'+(t.className||t.tagName);})()`;
const rect = (p, sel, i) => J(p, RECT(sel, i));
const POD_SAVE = `(function(){var b=SZF.save.get().bs||{}; var r=SZF.save.get().res; return JSON.stringify({n:b.pod_n|0,d:b.pod_d|0,dn:b.pod_dn|0,kd:b.pod_kd|0,dd:b.pod_dd|0,st:b.pod_st|0,tu:b.pod_tu|0,pk:b.pk_d|0,kit:b.kit|0,aly:r.aly,prp:r.prp,dat:r.dat,rev:SZF.save.get().rev|0,w:b.b&&b.b.m01?b.b.m01.w:0,f:b.b&&b.b.m01?b.b.m01.f:0});})()`;
const podSave = p => J(p, POD_SAVE);
const state = p => J(p, `JSON.stringify(SZF.opPod.isOpen() ? SZF.opPod._state() : null)`);
/* 가이드 점선이 캔버스에 실제로 그려졌는가: 논리 높이 gy(땅에서 위로)의 가로줄 5행에서 점선 색(연노랑) 픽셀을 센다 */
const GUIDE_PX = gy => `(function(){var c=document.querySelector('.szf-hs-pd .pd-cv'); var F=SZF.opPod._state().F; var k=c.width/c.getBoundingClientRect().width; var y=Math.round((F.oy+(446-${gy})*F.s)*k); var d=c.getContext('2d').getImageData(0,Math.max(0,y-2),c.width,5).data; var n=0; for(var i=0;i<d.length;i+=4){ if(d[i]>220&&d[i+1]>190&&d[i+2]<205&&d[i+3]>180) n++; } return JSON.stringify({n:n,y:y}); })()`;
/* 비행 중 화살표 색·금빛 띠 기록기(25ms 마다 _state().cues 를 본다) */
const CUES_ON = `window.__cs={vy:{},vx:{},gold:0,n:0}; if(window.__csT) clearInterval(window.__csT); window.__csT=setInterval(function(){ if(!SZF.opPod.isOpen()) return; var s=SZF.opPod._state(); if(s.phase!=='fly'||!s.cues) return; window.__cs.n++; window.__cs.vy[s.cues.vy]=1; window.__cs.vx[s.cues.vx]=1; if(s.cues.gold) window.__cs.gold++; },25); 1`;
/* 라이브 = 재생: 결과 상태의 로그를 규칙의 replay 에 다시 먹여 최종 x·틱·연료가 라이브와 같은지 */
const REPLAY_CMP = `(function(){var s=SZF.opPod._state(); if(!s||s.phase!=='res'||!s.log) return JSON.stringify({ok:false,why:'no log'}); var r=SZFO.pod.replay(s.seed, s.id, s.assist, s.log); return JSON.stringify({ok:!!r.ok, dx:Math.abs(r.x-s.ps.x), dt:r.ticks-s.ps.tick, df:Math.abs(r.fuelLeft-s.ps.fuel), n:s.log.length});})()`;
const CUES_GET = p => J(p, `JSON.stringify(window.__cs)`);

let MOUSE = false;
async function tapAt(p, x, y) {
  if (!MOUSE) return p.tap(x, y);
  await p.mouse(x, y, 'mouseMoved'); await p.sleep(30); await p.mouse(x, y, 'mousePressed'); await p.sleep(60); await p.mouse(x, y, 'mouseReleased'); await p.sleep(60);
}
async function tapSel(p, sel, what, i) {
  const h = await p.eval(HIT(sel, i));
  ok(h === 'ok', what + ' 한가운데가 실제로 눌린다 (' + h + ')');
  const r = await rect(p, sel, i);
  await tapAt(p, r.cx, r.cy);
  return r;
}

/* ───────── 패드 조종: (thr, side8) → 패드 위의 한 점 ───────── */
function padPt(pr, thr, side8) {
  const a = side8 === 0 ? 0 : (0.12 + (Math.abs(side8) / 8) * 0.704 + 0.01);
  const x = pr.x + pr.w / 2 + Math.sign(side8) * Math.min(1, a) * (pr.w / 2) * 0.98;
  const y = pr.y + pr.h * (thr ? 0.8 : 0.18);
  return [x, y];
}
class Finger {
  constructor(p) { this.p = p; this.down = false; this.last = null; }
  async to(pr, thr, side8, mouse) {
    const [x, y] = padPt(pr, thr, side8);
    if (this.last && Math.abs(this.last[0] - x) < 0.5 && Math.abs(this.last[1] - y) < 0.5) return;
    if (mouse) {
      if (!this.down) { await this.p.mouse(x, y, 'mouseMoved'); await this.p.mouse(x, y, 'mousePressed'); this.down = true; }
      else await this.p.mouse(x, y, 'mouseMoved', true);
    } else if (!this.down) { await this.p.touch('touchStart', x, y); this.down = true; }
    else await this.p.touch('touchMove', x, y);
    this.last = [x, y];
  }
  async up(mouse) {
    if (!this.down) return;
    if (mouse) await this.p.mouse(this.last[0], this.last[1], 'mouseReleased'); else await this.p.touch('touchEnd', 0, 0);
    this.down = false; this.last = null;
  }
}

/* 페이지 안의 결정기: 지금 입력을 6틱(약 0.1초) 그대로 유지했을 때의 상태에 자동조종 규칙을 적용한다(입력 지연 보정). '사람의 눈과 손' 역할 */
const DECIDE_SRC = `window.__podDecide = function(look){
  var s = SZF.opPod.isOpen() ? SZF.opPod._state() : null;
  if(!s) return JSON.stringify({ph:null});
  if(s.phase !== 'fly') return JSON.stringify({ph:s.phase});
  var Z = SZFO.pod, o = s.ps, ps = {x:o.x,y:o.y,vx:o.vx,vy:o.vy,fuel:o.fuel,fuel0:o.fuel0,tick:o.tick,done:false,ga:o.ga,aM:o.aM,assist:o.assist,cargo:{kind:o.cargo},bump:0};
  for(var i=0;i<(look==null?6:look)&&!ps.done;i++) Z.step(ps, s.thr?1:0, s.side8);
  var a = Z.autopilot(ps);
  return JSON.stringify({ph:'fly', thr:a.thr, side:a.side8, y:o.y, vy:o.vy, fuel:o.fuel});
};`;

/* 한 판 날린다. mode: 'ap' 자동조종 규칙으로 손가락을 움직인다 · 'hold' 아래 띠를 계속 누른다 · 'idle' 첫 눌림 뒤 놓고 아무것도 안 한다 */
async function fly(p, o) {
  o = o || {};
  const mode = o.mode || 'ap', mouse = !!o.mouse;
  await p.eval(DECIDE_SRC);
  let s = await state(p);
  ok(s && (s.phase === 'hold' || s.phase === 'fly'), '비행 화면이 열려 있다 (' + (s && s.phase) + ')');
  const f = new Finger(p);
  let pr = s.pad;
  const t0 = Date.now();
  if (s.phase === 'hold') {
    /* 첫 눌림: 아래 띠 한가운데 — 집게가 풀린다 */
    if (mode === 'idle') { const q = padPt(pr, 0, 0); if (mouse) { await p.mouse(q[0], q[1], 'mouseMoved'); await p.mouse(q[0], q[1], 'mousePressed'); await p.mouse(q[0], q[1], 'mouseReleased'); } else { await p.touch('touchStart', q[0], q[1]); await p.touch('touchEnd', 0, 0); } }
    else await f.to(pr, mode === 'hold' ? 1 : 0, 0, mouse);
    await p.waitFor(`SZF.opPod._state().phase!=='hold'`, 4000);
  }
  let n = 0;
  for (;;) {
    if (Date.now() - t0 > 45000) throw new Error('포드 검사 실패: 비행이 45초 안에 안 끝났다');
    if (mode === 'hold') { const st = await state(p); if (!st || st.phase !== 'fly') break; await p.sleep(60); continue; }
    if (mode === 'idle') { const st = await state(p); if (!st || st.phase !== 'fly') break; await p.sleep(80); continue; }
    const d = await J(p, `window.__podDecide(${o.look == null ? 6 : o.look})`);
    if (!d || d.ph !== 'fly') break;
    await f.to(pr, d.thr, d.side, mouse);
    n++;
    await p.sleep(16);
  }
  await f.up(mouse);
  if (o.landShot) { await p.sleep(o.landDelay || 520); await shot(p, o.landShot); }
  note('손가락 갱신 ' + n + '번 · ' + ((Date.now() - t0) / 1000).toFixed(1) + '초');
  await p.waitFor(`SZF.opPod.isOpen() && SZF.opPod._state().phase==='res'`, 8000);
  return state(p);
}
/* 키보드 한 판: 같은 결정기, Space/←/→ 키 */
async function flyKeys(p) {
  await p.eval(DECIDE_SRC);
  const KEYS = { thr: ['Space', ' ', 32], l: ['ArrowLeft', 'ArrowLeft', 37], r: ['ArrowRight', 'ArrowRight', 39] };
  const held = { thr: false, l: false, r: false };
  const set = async (k, on) => { if (held[k] === on) return; held[k] = on; const [code, key, vk] = KEYS[k]; await p.key(key, code, on ? 'keyDown' : 'keyUp', vk); };
  let s = await state(p);
  const t0 = Date.now();
  if (s.phase === 'hold') { await set('thr', true); await p.waitFor(`SZF.opPod._state().phase!=='hold'`, 4000); }
  for (;;) {
    if (Date.now() - t0 > 45000) throw new Error('포드 검사 실패: 키보드 비행이 45초 안에 안 끝났다');
    const d = await J(p, `window.__podDecide(4)`);
    if (!d || d.ph !== 'fly') break;
    await set('thr', !!d.thr); await set('l', d.side < 0); await set('r', d.side > 0);
    await p.sleep(16);
  }
  for (const k of ['thr', 'l', 'r']) await set(k, false);
  await p.waitFor(`SZF.opPod.isOpen() && SZF.opPod._state().phase==='res'`, 8000);
  return state(p);
}

async function bootOutpost(p, w, h, o) {
  o = o || {};
  await p.open('/games/frontier/?dev=outpost', { w, h, dpr: 2, settle: 2800, clear: !o.keep, mobile: o.mobile, storage: o.keep ? undefined : Object.assign({ lp_stat_me: '1' }, o.storage || {}) });
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
  await p.sleep(500);
}
async function openPod(p, id) {
  await p.eval(`SZF.opPod.open(${JSON.stringify(id || 'm01')}, { from: 'dev' }); 1`);
  await p.waitFor(`SZF.opPod.isOpen() && !!SZF.opPod._state().pad && SZF.opPod._state().pad.w>0`, 5000);
}
async function closePod(p) {
  if (await p.eval(`SZF.opPod.isOpen()`)) { await tapSel(p, '.szf-hs-pd .hs-x', '닫기 X'); await p.waitFor(`!SZF.opPod.isOpen()`, 3000); await p.sleep(350); }
}
async function setBs(p, kv) { await p.eval(`SZF.save.commit(function(x){ var k=${JSON.stringify(kv)}; for(var i in k) x.bs[i]=k[i]; }); 1`); }
const UTC_NOON = () => Math.floor(Date.now() / 86400000) * 86400000 + 12 * 3600e3;

/* 화면에 보이는 단추 감사(포드 층 안): 44px 이상 · 겹침 없음 · 층 밖으로 안 나감 */
async function audit(p, label) {
  const a = await J(p, `(function(){
    var vw=innerWidth, vh=innerHeight, out={vw:vw,vh:vh,sw:document.documentElement.scrollWidth,small:[],over:[],offs:[],n:0};
    var root=document.querySelector('.szf-hs-pd'); if(!root) return JSON.stringify(out);
    var bs=[].filter.call(root.querySelectorAll('button'),function(b){var r=b.getBoundingClientRect(),c=getComputedStyle(b); return r.width>0&&r.height>0&&c.visibility==='visible'&&!b.disabled&&!b.closest('[hidden]')&&c.display!=='none'&&r.bottom>0&&r.top<vh;});
    out.n=bs.length;
    var rects=bs.map(function(b){var r=b.getBoundingClientRect(); return {n:(b.className||'').replace(/szf-|hs-/g,'').slice(0,18)+'|'+(b.getAttribute('aria-label')||b.textContent||'').trim().slice(0,8), x:r.left,y:r.top,w:r.width,h:r.height};});
    rects.forEach(function(r){ if(r.w<44||r.h<44) out.small.push(r.n+' '+Math.round(r.w)+'x'+Math.round(r.h)); if(r.x<-1||r.y<-1||r.x+r.w>vw+1||r.y+r.h>vh+1) out.offs.push(r.n+' @'+Math.round(r.x)+','+Math.round(r.y)); });
    var pad=document.querySelector('.szf-hs-pd .pd-pad'); if(pad){ var pr=pad.getBoundingClientRect(); out.pad={x:pr.left,y:pr.top,w:pr.width,h:pr.height}; rects.forEach(function(r){ var ox=Math.min(pr.right,r.x+r.w)-Math.max(pr.left,r.x), oy=Math.min(pr.bottom,r.y+r.h)-Math.max(pr.top,r.y); if(ox>2&&oy>2) out.over.push(r.n+' x pad'); }); }
    for(var i=0;i<rects.length;i++) for(var j=i+1;j<rects.length;j++){ var a=rects[i], b=rects[j]; var ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x), oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y); if(ox>2&&oy>2) out.over.push(a.n+' x '+b.n); }
    return JSON.stringify(out); })()`);
  ok(a.sw <= a.vw + 1, label + ': 가로로 넘치지 않는다 (scrollWidth ' + a.sw + ' / ' + a.vw + ')');
  ok(a.offs.length === 0, label + ': 화면 밖으로 삐져나간 단추가 없다 ' + a.offs.join(' ; '));
  ok(a.over.length === 0, label + ': 단추끼리·패드와 안 겹친다 ' + a.over.join(' ; '));
  ok(a.small.length === 0, label + ': 모든 단추가 44px 이상이다 ' + a.small.join(' ; '));
  return a;
}
/* 캔버스가 실제로 그려졌는가(빈 화면이 아닌가): 필드 한복판 근처의 서로 다른 색 수 */
async function inked(p) {
  return p.eval(`(function(){ var c=document.querySelector('.szf-hs-pd .pd-cv'); if(!c) return 0; var g=c.getContext('2d'); var d=g.getImageData(0,0,c.width,c.height).data; var n=0; for(var i=3;i<d.length;i+=4*97){ if(d[i]>20) n++; } return n; })()`);
}


/* ───────── 착륙 신호등(10.9~10.11) ───────── */
// 허브 옆 빈 칸에 신호등을 심는다(doneMs 0 = 이미 지어짐). 일회용 시작(저장 심기)이다. 새 건물 알림이 길을 가리지 않게 nw·nw2 도 채운다
async function seedBeacon(p, doneExpr, extra) {
  const r = await J(p, `(function(){
    var spots=[[3,5],[2,5],[1,6],[4,6]], done=${doneExpr || '0'}, at=null;
    SZF.save.commit(function(x){
      var b=x.bs.b.m01; b.m=b.m.filter(function(q){return q[0]!=='be';});
      for(var i=0;i<spots.length&&!at;i++){ var c=spots[i]; if(!b.m.some(function(q){return q[1]===c[0]&&q[2]===c[1];})) at=c; }
      if(at) b.m.push(['be',at[0],at[1],done,0]);
      x.bs.pod_tu=1; x.bs.nw=7; x.bs.nw2=3; var k=${JSON.stringify(extra || {})}; for(var i in k) x.bs[i]=k[i];
    });
    var m=SZF.save.get().bs.b.m01.m.filter(function(q){return q[0]==='be';});
    return JSON.stringify({at:at,n:m.length,v:SZF.save.get().bs.v|0,bw:SZF.outpostOps.pod.view('m01').bw});
  })()`);
  return r;
}
const dropBeacon = p => p.eval(`SZF.save.commit(function(x){ var b=x.bs.b.m01; b.m=b.m.filter(function(q){return q[0]!=='be';}); }); 1`);
// 합금 짐이 나오는 포드 번호로 맞추고 오늘 몫을 되돌린다(열기 전에)
const alyPod = p => p.eval(`(function(){ var lv=SZF.econ.outpostEnv(SZF.now()).m01.lv, b=SZF.save.get().bs, n=b.pod_n|0; for(var k=0;k<500;k++,n++){ if(SZFO.pod.cargo(SZFO.pod.seedOf(n),lv).kind==='aly') break; } SZF.save.commit(function(x){ x.bs.pod_n=n; x.bs.pod_dn=0; x.bs.pod_dd=0; }); return n; })()`);
// 캔버스의 논리 사각형 [lx0,lx1]×[ly0,ly1](ly 는 위에서 아래로 GY=446 기준 높이가 아니라 논리 y)에서 색 셈
const PX_COUNT = (lx0, lx1, ly0, ly1) => `(function(){ var c=document.querySelector('.szf-hs-pd .pd-cv'); var F=SZF.opPod._state().F; var k=c.width/c.getBoundingClientRect().width;
  var x0=Math.max(0,Math.round((F.ox+${lx0}*F.s)*k)), x1=Math.min(c.width,Math.round((F.ox+${lx1}*F.s)*k)), y0=Math.max(0,Math.round((F.oy+${ly0}*F.s)*k)), y1=Math.min(c.height,Math.round((F.oy+${ly1}*F.s)*k));
  if(x1<=x0||y1<=y0) return JSON.stringify({cy:0,gold:0,w:0,h:0}); var d=c.getContext('2d').getImageData(x0,y0,x1-x0,y1-y0).data, cy=0, go=0;
  for(var i=0;i<d.length;i+=4){ var r=d[i],g=d[i+1],b=d[i+2]; if(d[i+3]>200){ if(r>150&&r<235&&g>235&&b>235) cy++; else if(r>235&&g>185&&g<240&&b<150) go++; } }
  return JSON.stringify({cy:cy,gold:go,w:x1-x0,h:y1-y0}); })()`;
// 화살촉 상자(고리 바로 위, 폭 ±mk*.36) 안의 밝은 청록/금 픽셀 수
const MARK_PX = s => `(function(){ var c=document.querySelector('.szf-hs-pd .pd-cv'); var F=SZF.opPod._state().F, R=${JSON.stringify(s.ring)}; var k=c.width/c.getBoundingClientRect().width; var hw=R.mk*.42+1, ry=R.rx*.34;
  var x0=Math.round((F.ox+(180-hw)*F.s)*k), x1=Math.round((F.ox+(180+hw)*F.s)*k), y0=Math.round((F.oy+(446-ry-4.5-R.mk)*F.s)*k), y1=Math.round((F.oy+(446-ry-4.5)*F.s)*k);
  var d=c.getContext('2d').getImageData(x0,y0,x1-x0,y1-y0).data, n=0; for(var i=0;i<d.length;i+=4){ if(d[i+3]>200&&d[i]>140&&d[i+1]>170&&d[i+2]>100&&(d[i]+d[i+1]+d[i+2])>520) n++; } return JSON.stringify({n:n}); })()`;
const ringBox = s => { const rx = s.ring.rx; return [180 - rx - 4, 180 + rx + 4, 446 - rx * 0.34 - 3, 446 + rx * 0.34 + 3]; };
/* 비행 중 25ms 마다: 감속선(guideY 있나 · 점선 색 픽셀) · 과녁 신호(cues.ctr) · 고리 색(청록/금) · 빛기둥(포드 아래 세로 띠의 청록 픽셀) */
const BEA_REC = `window.__bz={n:0,guide:0,guideNull:0,guidePx:0,ctr:0,ringCy:0,ringGold:0,ringN:0,col:0,colN:0,colMax:0}; if(window.__bzT) clearInterval(window.__bzT);
window.__bzT=setInterval(function(){ if(!SZF.opPod.isOpen()) return; var s=SZF.opPod._state(); if(s.phase!=='fly'||!s.cues) return;
  var B=window.__bz, c=document.querySelector('.szf-hs-pd .pd-cv'), F=s.F, k=c.width/c.getBoundingClientRect().width, g=c.getContext('2d'); B.n++;
  if(s.cues.guideY!=null){ B.guide++; var y=Math.round((F.oy+(446-Math.min(420,s.cues.guideY+4))*F.s)*k); var d=g.getImageData(0,Math.max(0,y-2),c.width,5).data, n=0; for(var i=0;i<d.length;i+=4){ if(d[i]>220&&d[i+1]>190&&d[i+2]<205&&d[i+3]>180) n++; } if(n>=10) B.guidePx++; } else B.guideNull++;
  if(s.cues.ctr) B.ctr++;
  if(s.ring&&s.ps.y>45){ var rx=s.ring.rx, ry=rx*.34; var x0=Math.round((F.ox+(180-rx-4)*F.s)*k), x1=Math.round((F.ox+(180+rx+4)*F.s)*k), y0=Math.round((F.oy+(446-ry-3)*F.s)*k), y1=Math.round((F.oy+(446+ry+3)*F.s)*k);
    var dd=g.getImageData(x0,y0,x1-x0,y1-y0).data, cy=0, go=0; for(var j=0;j<dd.length;j+=4){ var r=dd[j],gg=dd[j+1],b=dd[j+2]; if(dd[j+3]>200){ if(r>150&&r<235&&gg>235&&b>235) cy++; else if(r>235&&gg>185&&gg<240&&b<150) go++; } }
    B.ringN++; if(s.cues.ctr) B.ringGold+=go; else B.ringCy+=cy; }
  if(s.ps.y<150&&s.ps.y>70){ var cx0=Math.round((F.ox+177*F.s)*k), cx1=Math.round((F.ox+183*F.s)*k), cy0=Math.round((F.oy+(446-(s.ps.y-34))*F.s)*k), cy1=Math.round((F.oy+(446-10)*F.s)*k);
    if(cx1>cx0&&cy1>cy0){ var cd=g.getImageData(cx0,cy0,cx1-cx0,cy1-cy0).data, m=0; for(var q=0;q<cd.length;q+=4){ if(cd[q+3]>200&&cd[q]>150&&cd[q]<235&&cd[q+1]>235&&cd[q+2]>235) m++; } B.colN++; B.col+=m; if(m>B.colMax) B.colMax=m; } } },25); 1`;
const BEA_GET = p => J(p, `JSON.stringify(window.__bz)`);
// 결과 카드의 칩(보이는 것만 아니라 모두): {k, text}
const CHIPS = p => J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-hs-pd .pd-chips .pd-rc'),function(c){ var b=c.querySelector('b'); return {k:c.className.replace('pd-rc','').trim(), t:b?b.textContent:'', aria:c.getAttribute('aria-label')||'', title:c.title||'', txt:c.textContent.replace(/\\s+/g,'')}; }))`);
// 폭이 좁은 곳의 최악 줄 수: 칩 7개로 불려 놓고 카드가 필드 안에 그대로 들어가는지(레이아웃만 보는 일회용 DOM 조작)
async function stress7(p, label) {
  const r = await J(p, `(function(){ var ch=document.querySelector('.szf-hs-pd .pd-chips'); if(!ch) return JSON.stringify({err:'no chips'}); var src=ch.querySelector('.pd-rc'); var kinds=['aly','prp','dat','kit','water','food','ctr'];
    ch.innerHTML=''; kinds.forEach(function(k){ var c=document.createElement('span'); c.className='pd-rc '+k; c.innerHTML=(src?src.querySelector('svg').outerHTML:'')+'<b class="szf-num">+99</b>'; ch.appendChild(c); });
    var card=document.querySelector('.szf-hs-pd .pd-card').getBoundingClientRect(), fld=document.querySelector('.szf-hs-pd .pd-field').getBoundingClientRect(), vh=innerHeight, vw=innerWidth;
    var cs=[].map.call(ch.children,function(c){var r=c.getBoundingClientRect(); return {x:r.left,y:r.top,r:r.right,b:r.bottom};});
    var btn=[].map.call(document.querySelectorAll('.szf-hs-pd .pd-rrow .hs-btn'),function(b){var r=b.getBoundingClientRect(); return {y:r.top,b:r.bottom,x:r.left,r:r.right,h:r.height};});
    return JSON.stringify({chips:ch.children.length,card:{x:card.left,y:card.top,r:card.right,b:card.bottom},fld:{x:fld.left,y:fld.top,r:fld.right,b:fld.bottom},vw:vw,vh:vh,cs:cs,btn:btn,sw:document.documentElement.scrollWidth}); })()`);
  ok(!r.err && r.chips === 7, label + ': 칩 7개로 불려 놓았다');
  ok(r.cs.every(c => c.x >= r.card.x - 1 && c.r <= r.card.r + 1), label + ': 칩 7개가 카드 폭 안에 들어간다');
  ok(r.card.b <= r.vh + 1 && r.card.y >= -1 && r.card.x >= -1 && r.card.r <= r.vw + 1, label + ': 카드가 화면 안에 있다 (y ' + Math.round(r.card.y) + '~' + Math.round(r.card.b) + ' / ' + r.vh + ')');
  ok(r.btn.every(b => b.b <= r.vh + 1 && b.h >= 44), label + ': 결과 단추가 화면 안에 있고 44px 이상이다 (아래 ' + Math.round(Math.max(...r.btn.map(b => b.b))) + ' / ' + r.vh + ')');
  ok(r.sw <= r.vw + 1, label + ': 가로로 넘치지 않는다');
  return r;
}

export default async function (p) {
  const results = [];

  /* ───────── 10.1 첫 착륙 (360×640 터치) ───────── */
  if (want('10.1')) {
    console.log('— 10.1 첫 착륙 (360×640, 진짜 터치)');
    await bootOutpost(p, 360, 640);
    const s0 = await podSave(p);
    ok(s0.n === 0 && s0.tu === 0, '시작: pod_n 0 · 연습 비행 전 (pod_n ' + s0.n + ', pod_tu ' + s0.tu + ')');
    await p.eval(`SZF.opPod.open('m01', { from: 'dev' }); 1`);
    await p.sleep(450);
    await shot(p, '10.1-a-0.5s');
    await p.sleep(1100);
    await shot(p, '10.1-b-1.6s');
    let s = await state(p);
    ok(s.phase === 'hold' && s.tut === true && s.kind === 'real', '대기 상태(집게에 매달림) · 연습 비행 · 눌러야 풀린다 (' + s.phase + ')');
    ok(s.pad && s.pad.w >= 300 && s.pad.h >= 120, '패드가 보인다 ' + Math.round(s.pad.w) + '×' + Math.round(s.pad.h));
    ok(await p.eval(`(function(){var t=document.querySelector('.szf-hs-pd .pd-tip'); return !!t && t.style.visibility!=='hidden' && t.innerText.length>3;})()`), '한 줄 글이 보인다');
    ok(s.ghost === true, '열린 지 1.6초 안에 손가락 유령이 보인다');
    const ink = await inked(p);
    ok(ink > 60, '캔버스에 그림이 그려졌다 (' + ink + ')');
    const kids = await J(p, `JSON.stringify({b1:!!document.querySelector('.pd-pad .b1'),b2:!!document.querySelector('.pd-pad .b2'),h1:document.querySelector('.pd-pad .b1').getBoundingClientRect().height,h2:document.querySelector('.pd-pad .b2').getBoundingClientRect().height})`);
    ok(kids.b1 && kids.b2 && Math.abs(kids.h1 / (kids.h1 + kids.h2) - 0.38) < 0.02, '패드는 위 띠 38% · 아래 띠 62% (' + Math.round(kids.h1) + '/' + Math.round(kids.h2) + ')');
    await audit(p, '10.1 첫 화면');
    ok(await p.eval(`!document.querySelector('.szf-col').style.transform && !document.body.style.transform && !document.querySelector('.szf-hs-pd').style.transform`), '화면 전체가 흔들리는 변환이 없다');
    ok(await p.eval(`!document.querySelector('.szf-hs-pd .pd-ghost').hidden`), '유령이 DOM 에 떠 있다');
    /* 연습 대기 중 가이드 점선이 캔버스에 실제로 보인다 */
    ok(s.guideY != null && s.guideY > 40, '연습 대기: 가이드 높이가 정해져 있다 (' + (s.guideY && s.guideY.toFixed(0)) + ')');
    const gpx = await J(p, GUIDE_PX(s.guideY));
    ok(gpx.n >= 10, '연습 대기: 점선이 캔버스에 그려져 있다 (점선 색 픽셀 ' + gpx.n + ')');
    /* 유령 포드가 진짜 레슨을 날아 준다: 떨어지며 화살표 초록→노랑→빨강, 가이드 높이에서 분사, 데크로 */
    const seen = new Set(); let yFirst = null, yMin = 1e9, fpSync = false, shots = {};
    const tg = Date.now();
    for (;;) {
      if (Date.now() - tg > 20000) throw new Error('포드 검사 실패: 유령 포드가 20초 안에 레슨을 못 보여 줬다 (본 색 ' + [...seen] + ')');
      const gh = (await state(p)).gh;
      if (!gh) { await p.sleep(80); continue; }
      if (gh.st === 'play' || gh.st === 'rest') {
        if (yFirst == null) yFirst = gh.y;
        yMin = Math.min(yMin, gh.y); seen.add(gh.c);
        if (gh.thr && gh.fp) fpSync = true;
        if (!shots.a) { shots.a = 1; await shot(p, '10.1-ghost-a-fall'); }
        if (gh.c === 'r' && !shots.b) { shots.b = 1; await shot(p, '10.1-ghost-b-red'); }
        if (gh.thr && gh.fp && !shots.c) { shots.c = 1; await shot(p, '10.1-ghost-c-burn'); }
        if (seen.has('r') && gh.thr && fpSync && gh.y < 150) break;
      }
      await p.sleep(70);
    }
    ok(yFirst != null && yMin < yFirst - 120, '유령 포드의 높이가 내려간다 (' + Math.round(yFirst) + ' → ' + Math.round(yMin) + ')');
    ok(seen.has('g') && seen.has('r') && seen.size >= 2, '유령 화살표 색이 바뀐다: ' + [...seen].join('→'));
    ok(fpSync, '유령 손가락이 유령 포드의 분사와 같이 눌린다');
    s = await state(p);
    ok(s.phase === 'hold' && s.ps.y === 400 && s.ps.tick === 0 && s.logLen === 0, '진짜 포드·입력 로그는 그대로다 (y ' + s.ps.y + ', tick ' + s.ps.tick + ', log ' + s.logLen + ')');
    ok((await podSave(p)).rev === s0.rev, '유령은 저장을 안 건드린다');
    /* 첫 누름 → 유령이 사라진다 */
    { const q = padPt(s.pad, 1, 0); await p.touch('touchStart', q[0], q[1]); await p.waitFor(`SZF.opPod._state().phase!=='hold'`, 3000); await p.touch('touchEnd', 0, 0); }
    s = await state(p);
    ok(s.gh === null && s.ghost === false, '첫 누름 뒤 유령 포드·손가락이 사라진다');
    await p.eval(CUES_ON);
    /* 한 판: 이어서 자동조종 규칙으로 */
    let r = await fly(p, { mode: 'ap' });
    const cs1 = await CUES_GET(p);
    ok(cs1.n > 20 && Object.keys(cs1.vy).length >= 2, '진짜 비행 중 속도 화살표 색 상태가 바뀐다 (' + Object.keys(cs1.vy).join('→') + ', 표본 ' + cs1.n + ')');
    const rc = await J(p, REPLAY_CMP);
    ok(rc.ok && rc.dx === 0 && rc.dt === 0 && rc.df === 0 && rc.n > 0, '라이브 = 재생(유령이 돌았어도): 로그 ' + rc.n + '줄을 다시 돌리면 x·틱·연료가 비트까지 같다 ' + JSON.stringify(rc));
    await shot(p, '10.1-c-result');
    note('등급 ' + r.grade + ' · 재시도 ' + r.retry + ' · 카드 ' + (await p.text('.pd-card')).replace(/\s+/g, ' '));
    let sv = await podSave(p);
    for (let k = 0; k < 3 && r.retry; k++) {
      ok(sv.n === 0 && sv.tu === 0, '쿵 — 연습 비행이라 pod_n 불변 (' + sv.n + ')');
      await tapSel(p, '.pd-prim', '한 번 더');
      await p.waitFor(`SZF.opPod._state().phase==='hold'`, 3000);
      r = await fly(p, { mode: 'ap' });
      sv = await podSave(p);
    }
    ok(r.retry === false && (r.grade === 1 || r.grade === 2 || r.grade === 'auto'), '첫 한 판이 정산됐다 (등급 ' + r.grade + ')');
    ok(sv.n === 1 && sv.tu === 1 && sv.dn === 1, 'pod_n 0→1 · pod_tu 1 · pod_dn 1 (' + JSON.stringify({ n: sv.n, tu: sv.tu, dn: sv.dn }) + ')');
    ok(sv.aly > s0.aly || sv.prp > s0.prp || sv.f > s0.f || sv.w > s0.w, '자원이 늘었다 (합금 ' + s0.aly + '→' + sv.aly + ' · 추진제 ' + s0.prp + '→' + sv.prp + ')');
    ok(await p.eval(`!!document.querySelector('.pd-card .pd-prim') && ['${'다음 포드'}','Next pod','확인','OK'].some(function(w){return document.querySelector('.pd-prim').innerText.indexOf(w)>=0;})`), '결과 카드에 다음/확인 단추가 보인다');
    await audit(p, '10.1 결과 카드');
    const wd = await p.text('.pd-word');
    ok(wd && wd.length > 1, '결과 한 단어가 있다: ' + wd);
    /* 새로고침해도 다시 안 준다 */
    const before = await podSave(p);
    await p.open('/games/frontier/?dev=outpost', { w: 360, h: 640, dpr: 2, settle: 2800 });
    await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
    const after = await podSave(p);
    ok(after.n === before.n && after.aly === before.aly && after.dat === before.dat, '새로고침해도 다시 안 준다 (합금 ' + before.aly + '→' + after.aly + ', pod_n ' + after.n + ')');
    await openPod(p);
    s = await state(p);
    ok(s.n === 1 && s.tut === false, '다시 열면 다음 포드(n 1) · 연습 비행이 아님');
    await p.sleep(1700);
    s = await state(p);
    ok(s.phase === 'fly', '연습이 끝난 뒤에는 열린 뒤 약 1초 만에 집게가 저절로 풀린다 (' + s.phase + ')');
    await closePod(p);
    results.push('10.1');
  }

  /* ───────── 10.2 연습 비행 쿵 ───────── */
  if (want('10.2')) {
    console.log('— 10.2 연습 비행에서 누르고 있다 연료가 끝난다');
    await bootOutpost(p, 360, 640);
    await openPod(p);
    await p.sleep(300);
    let s = await state(p);
    const x0 = s.ps.x, seed0 = s.seed;
    const r = await fly(p, { mode: 'hold' });
    await shot(p, '10.2-result');
    ok(r.retry === true && r.grade === 0, '쿵 — 연습 비행이라 다시 한다 (retry ' + r.retry + ', 등급 ' + r.grade + ')');
    ok(r.dry === true, '연료가 끝나 쿵이 났다');
    const sv = await podSave(p);
    ok(sv.n === 0 && sv.tu === 0 && sv.dn === 0, 'pod_n·pod_tu·pod_dn 불변 (' + JSON.stringify({ n: sv.n, tu: sv.tu, dn: sv.dn }) + ')');
    const txt = (await p.text('.pd-prim')).replace(/\s+/g, '');
    ok(/한번더|Again/.test(txt), "주 단추가 '한 번 더' (" + txt + ')');
    await tapSel(p, '.pd-prim', '한 번 더');
    await p.waitFor(`SZF.opPod._state().phase==='hold'`, 3000);
    s = await state(p);
    ok(s.seed === seed0 && Math.abs(s.ps.x - x0) < 1e-6 && s.n === 0, '같은 포드·같은 시작 (씨앗 ' + s.seed + ', x ' + s.ps.x.toFixed(2) + ')');
    await shot(p, '10.2-again');
    await closePod(p);
    results.push('10.2');
  }

  /* ───────── 10.3 긴 누르기 + 키보드 ───────── */
  if (want('10.3')) {
    console.log('— 10.3 긴 누르기 3초 · 키보드');
    await bootOutpost(p, 360, 640);
    await openPod(p);
    await p.eval(`window.__ev={cm:0,pc:0,sel:0,lost:0}; var pd=document.querySelector('.pd-pad'); document.addEventListener('contextmenu',function(){window.__ev.cm++;},true); pd.addEventListener('pointercancel',function(){window.__ev.pc++;}); pd.addEventListener('lostpointercapture',function(){window.__ev.lost++;}); document.addEventListener('selectionchange',function(){ if(String(getSelection())) window.__ev.sel++; }); 1`);
    let s = await state(p);
    const q = padPt(s.pad, 1, 0);
    await p.touch('touchStart', q[0], q[1]);
    await p.sleep(3200);
    const mid = await state(p);
    await p.touch('touchEnd', 0, 0);
    await p.sleep(200);
    const ev = await J(p, `JSON.stringify(window.__ev)`);
    ok(ev.cm === 0 && ev.pc === 0 && ev.sel === 0, '3초 넘게 눌러도 메뉴·취소·선택이 없다 ' + JSON.stringify(ev));
    ok(mid.phase !== 'hold', '눌림으로 집게가 풀렸다');
    await p.waitFor(`SZF.opPod._state().phase==='res'`, 15000);
    await tapSel(p, '.pd-prim', '결과 카드의 주 단추');
    await p.waitFor(`SZF.opPod._state().phase==='hold'`, 3000);
    /* 키보드: Space + ← 를 누른 채 */
    MOUSE = false;
    const y0 = await p.eval(`window.scrollY`);
    await p.key(' ', 'Space', 'keyDown', 32);
    await p.key('ArrowLeft', 'ArrowLeft', 'keyDown', 37);
    await p.sleep(600);
    s = await state(p);
    ok(s.phase === 'fly' && s.thr === true && s.side8 === -8, '키보드: Space + ← 가 분사와 옆분사로 읽힌다 (thr ' + s.thr + ', side ' + s.side8 + ')');
    await p.key('ArrowRight', 'ArrowRight', 'keyDown', 39);
    await p.sleep(250);
    s = await state(p);
    ok(s.side8 === -8 || s.side8 === 8 || s.side8 === 0, '← 와 → 를 같이 눌러도 깨지지 않는다 (' + s.side8 + ')');
    await p.key('ArrowRight', 'ArrowRight', 'keyUp', 39); await p.key('ArrowLeft', 'ArrowLeft', 'keyUp', 37); await p.key(' ', 'Space', 'keyUp', 32);
    const y1 = await p.eval(`window.scrollY`);
    ok(y0 === y1 && (await p.eval(`document.documentElement.scrollTop`)) === 0, '키를 눌러도 스크롤이 움직이지 않는다');
    await closePod(p);
    results.push('10.3');
  }

  /* ───────── 10.4 새로고침 ───────── */
  if (want('10.4')) {
    console.log('— 10.4 새로고침');
    await bootOutpost(p, 360, 640);
    await setBs(p, { pod_tu: 1 });
    await openPod(p);
    let s = await state(p);
    const x0 = s.ps.x, n0 = s.n, seed0 = s.seed;
    await p.waitFor(`SZF.opPod._state().phase==='fly'`, 4000);
    await p.sleep(900);
    await p.open('/games/frontier/?dev=outpost', { w: 360, h: 640, dpr: 2, settle: 2800 });
    await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
    let sv = await podSave(p);
    ok(sv.n === n0 && sv.dn === 0, '비행 중 새로고침: pod_n·pod_dn 불변 (' + JSON.stringify({ n: sv.n, dn: sv.dn }) + ')');
    await openPod(p);
    s = await state(p);
    ok(s.seed === seed0 && Math.abs(s.ps.x - x0) < 1e-6, '같은 포드·같은 시작 위치 (x ' + s.ps.x.toFixed(2) + ' = ' + x0.toFixed(2) + ')');
    /* 착륙 직후 새로고침: 자동 착륙으로 빠르게 */
    await tapSel(p, '.pd-auto', '자동 착륙');
    await p.waitFor(`SZF.opPod._state().phase==='land' || SZF.opPod._state().phase==='res'`, 15000);
    await p.sleep(120);
    sv = await podSave(p);
    ok(sv.n === n0 + 1 && sv.dn === 1, '터치다운 즉시 저장됐다 (애니메이션을 기다리지 않는다): pod_n ' + sv.n);
    const aly1 = sv.aly, prp1 = sv.prp;
    await p.open('/games/frontier/?dev=outpost', { w: 360, h: 640, dpr: 2, settle: 2800 });
    await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
    sv = await podSave(p);
    ok(sv.n === n0 + 1 && sv.aly === aly1 && sv.prp === prp1, '새로고침해도 다시 안 준다');
    await openPod(p);
    s = await state(p);
    ok(s.n === n0 + 1 && s.seed !== seed0, '착륙 직후 새로고침 → 다음 포드 씨앗 (n ' + s.n + ')');
    await closePod(p);
    results.push('10.4');
  }

  /* ───────── 10.5 하루 3대 · 시계 ───────── */
  if (want('10.5')) {
    console.log('— 10.5 하루 3대 · 내일 다시 · 시계');
    await bootOutpost(p, 360, 640);
    const D0 = Math.floor(UTC_NOON() / 86400000);
    await p.eval(`SZF._setNow(function(){ return ${UTC_NOON()}; }); 1`);
    await setBs(p, { pod_tu: 1 });
    for (let i = 0; i < 3; i++) {
      await openPod(p);
      let s = await state(p);
      ok(s.kind === 'real', (i + 1) + '번째 포드는 보상이 있는 판이다');
      await tapSel(p, '.pd-auto', '자동 착륙 ' + (i + 1));
      await p.waitFor(`SZF.opPod._state().phase==='res'`, 15000);
      if (i === 2) await shot(p, '10.5-third');
      const prim = (await p.text('.pd-prim')).replace(/\s+/g, '');
      note((i + 1) + '번째 주 단추: ' + prim);
      if (i < 2) ok(/다음포드|Nextpod/.test(prim), '아직 몫이 남아 "다음 포드"');
      else ok(/확인|OK/.test(prim), '3대째는 "확인" 으로 끝난다 (' + prim + ')');
      if (i < 2) await tapSel(p, '.pd-prim', '다음 포드'); else await tapSel(p, '.pd-prim', '확인');
      await p.sleep(400);
      if (i < 2) await closePod(p);
    }
    let sv = await podSave(p);
    ok(sv.dn === 3 && sv.d === D0, 'pod_dn 3 (' + sv.dn + ') · pod_d 오늘');
    await p.sleep(400);
    await openPod(p);
    await p.sleep(300);
    let s = await state(p);
    ok(s.kind === 'prac' && s.dayOut === true, '4번째: 연습만 된다 (' + s.kind + ')');
    const chipTxt = await p.text('.pd-chip');
    ok(/내일 다시|Back tomorrow/.test(chipTxt), '칩에 "내일 다시" (' + chipTxt.trim() + ')');
    await shot(p, '10.5-tomorrow');
    await closePod(p);
    const cd = await J(p, `JSON.stringify(SZF.outpostOps.pod.card('m01'))`);
    ok(cd && cd.state === 'wait' && cd.n === 0, "카드 상태 'wait' · 남은 0 (" + JSON.stringify(cd) + ')');
    /* UTC 경계: 23:59:59.999 → 아직 / 00:00:00.000 → 풀림 */
    const nextMid = (D0 + 1) * 86400000;
    await p.eval(`SZF._setNow(function(){ return ${nextMid - 1}; }); 1`);
    ok((await J(p, `JSON.stringify(SZF.outpostOps.pod.start('m01'))`)).why === 'day', '23:59:59.999 — 아직 오늘이라 0대');
    await p.eval(`SZF._setNow(function(){ return ${nextMid}; }); 1`);
    const st = await J(p, `JSON.stringify(SZF.outpostOps.pod.start('m01'))`);
    ok(st.ok === true && st.left === 3, '00:00:00.000 — 다음 날이라 3대로 풀린다');
    await openPod(p);
    s = await state(p);
    ok(s.kind === 'real', '풀린 뒤 보상이 있는 판이 다시 열린다');
    await closePod(p);
    /* 한 해 앞으로 갔다 되돌려도 최대 하루만 막힌다 */
    await p.eval(`SZF._setNow(function(){ return ${nextMid + 365 * 86400000}; }); 1`);
    await openPod(p);
    await tapSel(p, '.pd-auto', '자동 착륙(미래)');
    await p.waitFor(`SZF.opPod._state().phase==='res'`, 15000);
    await closePod(p);
    await p.eval(`SZF._setNow(function(){ return ${nextMid}; }); 1`);
    sv = await podSave(p);
    note('되돌린 뒤 pod_d ' + sv.d + ' (오늘 ' + (D0 + 1) + ')');
    const back = await J(p, `JSON.stringify(SZF.outpostOps.pod.start('m01'))`);
    ok(back.ok === true && back.left === 2, '되돌린 시계: 미래에서 센 1대는 그대로 두고 남은 2대로 풀려 있다 — 막히지도 새로 3대가 생기지도 않는다 (' + JSON.stringify({ ok: back.ok, left: back.left }) + ')');
    await p.eval(`SZF._setNow(function(){ return ${nextMid + 86400000}; }); 1`);
    const back2 = await J(p, `JSON.stringify(SZF.outpostOps.pod.start('m01'))`);
    ok(back2.ok === true && back2.left === 2, '하루 뒤에도 남은 2대로 풀려 있다 — 잠금은 최대 하루 (남은 ' + back2.left + ')');
    /* 정산이 stale·day 가 아닌 이유로 실패하면: 등급 낱말도 상자도 없이 '보상을 받지 못했어요' */
    await p.eval(`window.__od=SZF.outpostOps.pod.done; SZF.outpostOps.pod.done=function(){ return {ok:false,why:'none'}; }; 1`);
    await openPod(p);
    await tapSel(p, '.pd-auto', '자동 착륙(정산 실패 시험)');
    await p.waitFor(`SZF.opPod._state().phase==='res'`, 15000);
    const wdF = (await p.text('.pd-word')).replace(/\s+/g, ' ').trim();
    ok(/보상을 받지 못했어요|No reward this time/.test(wdF), '정산이 실패하면 카드가 그 사실을 말한다: ' + wdF);
    ok(await p.eval(`!document.querySelector('.pd-card .pd-cr') && !document.querySelector('.pd-card .pd-rc')`), '실패 카드에는 상자·보상 칩이 없다');
    await shot(p, '10.5-norw');
    await closePod(p);
    await p.eval(`SZF.outpostOps.pod.done=window.__od; 1`);
    results.push('10.5');
  }

  /* ───────── 10.6 도우미 사다리 ───────── */
  if (want('10.6')) {
    console.log('— 10.6 도우미 사다리 (pod_st 2·4·6)');
    await bootOutpost(p, 360, 640);
    await setBs(p, { pod_tu: 1, pod_st: 0 });
    await openPod(p); await p.sleep(250);
    let s = await state(p);
    ok(s.assist === 0 && (await p.eval(`document.querySelector('.pd-asst').hidden`)), '쿵 0번: 도우미 없음');
    const bar0 = await J(p, `JSON.stringify(document.querySelector('.pd-fuel .tr').getBoundingClientRect().width)`);
    await closePod(p);
    await setBs(p, { pod_st: 2 });
    await openPod(p); await p.sleep(250);
    s = await state(p);
    const bar1 = await J(p, `JSON.stringify(document.querySelector('.pd-fuel .tr').getBoundingClientRect().width)`);
    ok(s.assist === 1 && s.ps.fuel0 === 120 && !(await p.eval(`document.querySelector('.pd-asst').hidden`)), '쿵 2번: 1단 — 연료 ×1.2 · 도우미 아이콘이 보인다');
    ok(bar1 > bar0 * 1.1, '1단은 연료 막대가 더 길다 (' + Math.round(bar0) + '→' + Math.round(bar1) + 'px)');
    await shot(p, '10.6-assist1');
    await closePod(p);
    await setBs(p, { pod_st: 4 });
    await openPod(p); await p.sleep(250);
    s = await state(p);
    ok(s.assist === 2, '쿵 4번: 2단');
    const pr = s.pad; const q = padPt(pr, 1, 0);
    await p.eval(CUES_ON);
    await p.touch('touchStart', q[0], q[1]); await p.sleep(80); await p.touch('touchEnd', 0, 0);
    await p.waitFor(`SZF.opPod._state().phase==='fly'`, 4000);
    await p.waitFor(`(function(){var c=SZF.opPod._state().cues; return !!c && c.guideY!=null && c.guideY>70 && c.guideY<300;})()`, 6000);   // 공중 한가운데 높이일 때 본다(데크의 금빛 띠와 안 헷갈리게)
    s = await state(p);
    ok(s.cues && s.cues.guideY != null, '2단: 가이드 점선 높이가 있다 (' + (s.cues && s.cues.guideY && s.cues.guideY.toFixed(0)) + ')');
    const gpx2 = await J(p, GUIDE_PX(Math.min(420, s.cues.guideY + 4)));
    ok(gpx2.n >= 6, '2단: 비행 중 가이드 점선이 캔버스에 그려져 있다 (픽셀 ' + gpx2.n + ')');
    await p.waitFor(`SZF.opPod._state().phase!=='fly' || SZF.opPod._state().ps.y<120`, 9000);
    const cs2 = await CUES_GET(p);
    ok(cs2.n > 10 && Object.keys(cs2.vy).length >= 2, '2단 비행: 속도 화살표 색이 초록→노랑→빨강으로 바뀐다 (' + Object.keys(cs2.vy).join(',') + ')');
    await shot(p, '10.6-assist2-guide');
    await closePod(p);
    await setBs(p, { pod_st: 6 });
    await openPod(p); await p.sleep(250);
    s = await state(p);
    ok(s.assist === 3, '쿵 6번: 3단 안전망');
    await p.eval(CUES_ON);
    const r = await fly(p, { mode: 'idle' });
    const cs3 = await CUES_GET(p);
    ok(cs3.n > 10 && !cs3.vy.g && !cs3.vx.g && cs3.gold === 0, '3단: 비행 내내 초록·금빛 신호가 없다 — 완벽을 약속하지 않는다 (' + JSON.stringify(cs3) + ')');
    note('3단 안전망 + 입력 없음: 등급 ' + r.grade);
    ok(r.grade === 0 || r.grade === 1, '3단: 완벽(2)은 나오지 않는다 (등급 ' + r.grade + ')');
    const sv = await podSave(p);
    note('결과 뒤 pod_st ' + sv.st);
    await closePod(p);
    results.push('10.6');
  }

  /* ───────── 10.7 화면 크기 ───────── */
  if (want('10.7')) {
    console.log('— 10.7 화면 크기: 320×568 · 가로 폰 · PC');
    await bootOutpost(p, 320, 568);
    await setBs(p, { pod_tu: 1 });
    await openPod(p); await p.sleep(300);
    let s = await state(p);
    await audit(p, '320×568 대기');
    ok(s.pad.y + s.pad.h <= 568 && s.pad.x >= 0 && s.pad.x + s.pad.w <= 320, '패드가 320×568 안에 다 들어온다 (' + JSON.stringify({ y: Math.round(s.pad.y), h: Math.round(s.pad.h) }) + ')');
    ok(s.field.h >= 300, '필드 높이 ' + Math.round(s.field.h) + ' (>= 300)');
    await shot(p, '10.7-320-hold');
    let r = await fly(p, { mode: 'ap' });
    await shot(p, '10.7-320-result');
    await audit(p, '320×568 결과');
    const cardR = await rect(p, '.pd-card');
    ok(cardR.x >= 0 && cardR.x + cardR.w <= 320 && cardR.y + cardR.h <= 568, '결과 카드가 잘리지 않는다 (' + Math.round(cardR.w) + '×' + Math.round(cardR.h) + ')');
    await closePod(p);
    /* 가로 폰 */
    await bootOutpost(p, 640, 360);
    await setBs(p, { pod_tu: 1 });
    await openPod(p); await p.sleep(300);
    s = await state(p);
    ok(s.wide === true, '가로 폰 배치로 전환됐다');
    const lay = await rect(p, '.szf-hs-pd');
    ok(s.pad.x + s.pad.w >= lay.x + lay.w - 16 && s.pad.w >= 200, '패드가 오른쪽 엄지 자리(층의 오른쪽 끝)에 있다 (x ' + Math.round(s.pad.x) + ', w ' + Math.round(s.pad.w) + ', 층 오른쪽 ' + Math.round(lay.x + lay.w) + ')');
    await audit(p, '가로 640×360 대기');
    await shot(p, '10.7-landscape-hold');
    r = await fly(p, { mode: 'ap' });
    await shot(p, '10.7-landscape-result');
    await audit(p, '가로 640×360 결과');
    const cardL = await rect(p, '.pd-card');
    ok(cardL.x >= 0 && cardL.x + cardL.w <= 640 && cardL.y >= 0 && cardL.y + cardL.h <= 360, '가로에서도 결과 카드가 잘리지 않는다');
    await closePod(p);
    /* PC: 마우스·키 */
    MOUSE = true;
    await bootOutpost(p, 1280, 800, { mobile: false });
    await setBs(p, { pod_tu: 1 });
    await openPod(p); await p.sleep(300);
    s = await state(p);
    await shot(p, '10.7-pc-hold');
    ok(s.pad.w <= 460 && s.field.w <= 460, 'PC 에서도 가운데 열(폭 ≤ 440)에 모인다 (패드 ' + Math.round(s.pad.w) + ')');
    r = await fly(p, { mode: 'ap', mouse: true });
    await shot(p, '10.7-pc-mouse-result');
    ok(r.grade !== undefined, 'PC 마우스 한 판 끝: 등급 ' + r.grade);
    await tapSel(p, '.pd-prim', '결과 주 단추(마우스)');
    await p.sleep(300);
    MOUSE = false;
    ok(await p.eval(`SZF.opPod.isOpen()`), 'PC: 결과 주 단추(다음 포드) 뒤에도 포드 층이 열려 있다');
    await p.waitFor(`SZF.opPod._state().phase==='fly'`, 4000);
    await p.sleep(80);
    /* 키 한 판: 진행 중인 판을 그대로 키로 이어 받는다 */
    ok((await state(p)).phase === 'fly', 'PC: 키 한 판을 이을 수 있도록 비행 중이다');
    const rk = await flyKeys(p);
    ok(rk && rk.phase === 'res', 'PC 키(Space·←·→) 한 판이 결과까지 끝났다: 등급 ' + (rk && rk.grade));
    await shot(p, '10.7-pc-keys-result');
    await closePod(p);
    results.push('10.7');
  }

  /* ───────── 10.8 영어 · 두 세계 · 일시정지 ───────── */
  if (want('10.8')) {
    console.log('— 10.8 영어 · m23/m24 · 숨은 탭');
    await bootOutpost(p, 360, 640, { storage: { lp_stat_me: '1' } });
    await p.eval(`SZF.save.commit(function(x){ x.set.lang='en'; if(!x.col.some(function(c){return c.id==='m23';})) x.col.push({id:'m23',b:'ice',lv:1}); if(!x.col.some(function(c){return c.id==='m24';})) x.col.push({id:'m24',b:'ice',lv:1}); }); 1`);
    await setBs(p, { pod_tu: 1 });
    await p.open('/games/frontier/?dev=outpost', { w: 360, h: 640, dpr: 2, settle: 2600 });
    await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
    const worlds = [];
    for (const id of ['m23', 'm24']) {
      await openPod(p, id); await p.sleep(250);
      let s = await state(p);
      ok(s.ps.ga === (id === 'm23' ? 9 : 30), id + ': 중력 ga ' + s.ps.ga);
      if (id === 'm23') {
        ok(/Today|Supply|pods?/i.test(await p.text('.pd-chip')) && /Auto/i.test(await p.text('.pd-auto')), '영어: 칩·자동 착륙 단추가 영어다 (' + (await p.text('.pd-chip')).trim() + ' / ' + (await p.text('.pd-auto')).trim() + ')');
        await shot(p, '10.8-en-m23-hold');
      } else await shot(p, '10.8-m24-hold');
      const t0 = Date.now();
      const r = await fly(p, { mode: 'ap' });
      const secs = (Date.now() - t0) / 1000;
      await shot(p, '10.8-' + id + '-result');
      const f0 = r.ps.fuel0 - r.ps.fuel;
      worlds.push({ id, grade: r.grade, secs, fuelUsed: Math.round(f0), tick: r.ps.tick });
      await closePod(p);
    }
    note('두 세계: ' + JSON.stringify(worlds));
    ok(worlds[0].tick > worlds[1].tick, '낮은 중력(m23)이 높은 중력(m24)보다 오래 떠 있다 (틱 ' + worlds[0].tick + ' > ' + worlds[1].tick + ')');
    /* 숨은 탭: 일시정지 + 계속 */
    await openPod(p, 'm23'); await p.sleep(250);
    let s = await state(p);
    const q = padPt(s.pad, 1, 0);
    await p.touch('touchStart', q[0], q[1]); await p.sleep(80); await p.touch('touchEnd', 0, 0);
    await p.waitFor(`SZF.opPod._state().phase==='fly'`, 4000);
    await p.sleep(400);
    await p.eval(`Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}}); document.dispatchEvent(new Event('visibilitychange')); 1`);
    await p.sleep(200);
    s = await state(p);
    ok(s.paused === true, '숨는 순간 일시정지');
    const t1 = s.ps.tick; await p.sleep(900); s = await state(p);
    ok(s.ps.tick === t1, '정지 중에는 시계가 멈춘다 (틱 ' + t1 + ' → ' + s.ps.tick + ')');
    await p.eval(`delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); 1`);
    await p.sleep(300);
    ok(await p.eval(`!document.querySelector('.pd-pause').hidden`), "돌아오면 '계속' 단추가 가운데 뜬다");
    await shot(p, '10.8-paused');
    await tapSel(p, '.pd-resume', '계속');
    await p.sleep(400);
    s = await state(p);
    ok(s.paused === false && s.ps.tick > t1, '계속을 누르면 이어진다 (틱 ' + s.ps.tick + ')');
    await closePod(p);
    results.push('10.8');
  }


  /* ───────── 10.9 신호등 화면 ───────── */
  if (want('10.9')) {
    console.log('— 10.9 착륙 신호등 화면 (360×640 → 320×568)');
    await bootOutpost(p, 360, 640);
    let sd = await seedBeacon(p, 0, { pod_tu: 0 });         // 연습 비행(대기가 안 풀린다) + 신호등: 정지 화면을 안정적으로 잰다
    ok(sd.n === 1 && sd.v === 3 && sd.bw === 1, '신호등이 지어진 저장을 심었다 (자리 ' + JSON.stringify(sd.at) + ', bs.v ' + sd.v + ', view.bw ' + sd.bw + ')');
    await openPod(p); await p.sleep(450);
    let s = await state(p);
    ok(s.phase === 'hold' && s.bw === 1 && s.guide === true, '대기 화면: 신호등 있음(bw 1) · 감속선 켜짐');
    ok(s.ring && s.ring.rx === 6 && s.ring.mkCss >= 14 - 1e-6, '과녁 고리 = 진짜 과녁(반지름 ' + (s.ring && s.ring.rx) + '논리px, 정확히 6) · 눈에 띄는 일은 화살촉(높이 ' + (s.ring && s.ring.mkCss.toFixed(1)) + 'px >= 14)');
    const mk0 = await J(p, MARK_PX(s));
    ok(mk0.n >= 20, '화살촉이 캔버스에 실제로 그려졌다 (밝은 픽셀 ' + mk0.n + ')');
    const box = ringBox(s);
    const withBea = await J(p, PX_COUNT(...box));
    await shot(p, '10.9-a-hold-360');
    await audit(p, '10.9 360 대기');
    // 같은 판을 신호등 없이: 고리 상자의 청록 픽셀이 훨씬 적어야 한다
    await closePod(p);
    await dropBeacon(p);
    await openPod(p); await p.sleep(450);
    s = await state(p);
    ok(s.bw === 0 && s.ring === null, '신호등을 치우면 bw 0 · 고리 없음');
    const without = await J(p, PX_COUNT(...box));
    ok(withBea.cy >= without.cy + 12 && withBea.cy >= 2 * without.cy, '고리가 캔버스에 실제로 그려졌다: 청록 픽셀 ' + without.cy + ' → ' + withBea.cy + ' (상자 ' + withBea.w + '×' + withBea.h + ')');
    await shot(p, '10.9-b-hold-360-no-beacon');
    await closePod(p);

    // 비행: 신호등 있음(감속선 늘 · 빛기둥 · 과녁 신호) vs 없음(감속선 없음)
    await seedBeacon(p, 0);
    await alyPod(p);
    await openPod(p);
    await p.eval(BEA_REC);
    let r = await fly(p, { mode: 'ap', landShot: '10.9-c-land' });
    const A = await BEA_GET(p);
    await shot(p, '10.9-d-result');
    note('신호등 있음 비행: ' + JSON.stringify(A));
    ok(A.n > 40 && A.guideNull === 0 && A.guide === A.n, '감속선은 연습이 아니어도 비행 내내 켜져 있다 (' + A.guide + '/' + A.n + ')');
    ok(A.guidePx >= A.guide * 0.4, '감속선 점선이 캔버스에 그려진다 (' + A.guidePx + '/' + A.guide + ' 표본)');
    ok(A.colN > 10 && A.colMax >= 10, '마지막 150px 점선 빛기둥이 포드 아래에 그려진다 (표본 ' + A.colN + ', 청록 픽셀 최대 ' + A.colMax + ', 합 ' + A.col + ')');
    ok(A.ringN > 40 && A.ringCy > 20, '고리가 비행 내내 청록으로 보인다 (표본 ' + A.ringN + ', 청록 ' + A.ringCy + ')');
    ok(A.ctr === 0 ? true : A.ringGold > 0, '과녁 안에 든 순간(' + A.ctr + '표본)에는 고리가 금빛이다 (금 ' + A.ringGold + ')');
    await closePod(p);
    await dropBeacon(p); await alyPod(p);
    await openPod(p);
    await p.eval(BEA_REC);
    r = await fly(p, { mode: 'ap' });
    const B = await BEA_GET(p);
    note('신호등 없음 비행: ' + JSON.stringify(B));
    ok(B.n > 40 && B.guide === 0 && B.ringCy === 0 && B.ctr === 0, '신호등이 없으면 감속선·고리·과녁 신호가 없다 (지금 그림 그대로)');
    ok(B.col < A.col / 3, '빛기둥도 없다: 청록 픽셀 합 ' + B.col + ' ≪ ' + A.col);
    await closePod(p);

    // 320px: 고리 지름과 대기 화면
    await bootOutpost(p, 320, 568);
    sd = await seedBeacon(p, 0, { pod_tu: 0 });
    ok(sd.bw === 1, '320px: 신호등 저장');
    await openPod(p); await p.sleep(450);
    s = await state(p);
    ok(s.bw === 1 && s.ring && s.ring.rx === 6 && s.ring.mkCss >= 14 - 1e-6, '320px: 고리는 진짜 반지름 6(화면 지름 ' + s.ring.css.toFixed(1) + 'px) · 화살촉 높이 ' + s.ring.mkCss.toFixed(1) + 'px (>=14)  F.s ' + s.F.s.toFixed(2));
    const mk320 = await J(p, MARK_PX(s));
    ok(mk320.n >= 20, '320px: 화살촉이 그려졌다 (밝은 픽셀 ' + mk320.n + ')');
    const p320 = await J(p, PX_COUNT(...ringBox(s)));
    ok(p320.cy >= 8, '320px: 고리가 캔버스에 그려졌다 (청록 ' + p320.cy + ')');
    await shot(p, '10.9-e-hold-320');
    await audit(p, '10.9 320 대기');
    await closePod(p);
    results.push('10.9');
  }

  /* ───────── 10.10 과녁 착륙 ───────── */
  if (want('10.10')) {
    console.log('— 10.10 과녁 착륙 (진짜 터치) → 320px · 가로 폰 결과 카드');
    await bootOutpost(p, 360, 640);
    const lv = await p.eval(`SZF.econ.outpostEnv(SZF.now()).m01.lv`);
    let got = null;
    for (let a = 1; a <= 5 && !got; a++) {
      await seedBeacon(p, 0);
      const n = await alyPod(p);
      const s0 = await podSave(p);
      await openPod(p);
      await p.eval(BEA_REC);
      const r = await fly(p, { mode: 'ap', landShot: a === 1 ? '10.10-a-land' : '', landDelay: 930 });
      await shot(p, '10.10-b-result-' + a);
      const Z = await BEA_GET(p);
      const s1 = await podSave(p);
      const chips = await CHIPS(p);
      const dx = Math.abs(r.ps.x - 180);
      const hit = (r.grade === 1 || r.grade === 2) && dx <= 6;
      const aly = chips.filter(c => c.k === 'aly')[0], ctr = chips.filter(c => c.k === 'ctr')[0];
      note('시도 ' + a + ': 등급 ' + r.grade + ' dx ' + dx.toFixed(2) + ' · 칩 ' + JSON.stringify(chips.map(c => c.k + c.t)) + ' · cues.ctr 표본 ' + Z.ctr + ' · 합금 ' + s0.aly + '→' + s1.aly);
      ok(r.bw === 1 && r.guide === true, '시도 ' + a + ': 화면이 신호등(bw 1)으로 시작했다');
      ok(!!ctr === hit, '시도 ' + a + ': 과녁 칩은 (부드러움 이상 + dx<=6) 일 때만 있다 (hit ' + hit + ', 칩 ' + !!ctr + ')');
      if (hit) {
        ok(r.ctrGot === 2 + lv, '과녁 상자 합금 = 2 + 코어 레벨 ' + lv + ' = ' + (2 + lv) + ' (' + r.ctrGot + ')');
        ok(/^\+\d+$/.test(ctr.t) && +ctr.t.slice(1) === r.ctrGot && ctr.txt === '+' + r.ctrGot, '과녁 칩은 아이콘 + "+N" 뿐 — 글자 없음 (' + ctr.txt + ')');
        ok(/과녁|Target/.test(ctr.aria) && /과녁|Target/.test(ctr.title), '이름은 이름표(aria-label·title)로만: ' + ctr.aria);
        ok(!!aly && s1.aly - s0.aly === +aly.t.slice(1) + +ctr.t.slice(1), '저장 합금 증가 ' + (s1.aly - s0.aly) + ' = 화물 칩 ' + aly.t + ' + 과녁 칩 ' + ctr.t);
        ok(Z.ctr > 0 && Z.ringGold > 0, '비행 중 cues.ctr 가 켜졌고(' + Z.ctr + '표본) 고리가 금빛으로 그려졌다 (금 ' + Z.ringGold + ')');
        got = { a, n };
      } else {
        ok(!aly || s1.aly - s0.aly === +aly.t.slice(1), '과녁이 없으면 합금 증가 = 화물 칩만');
      }
      if (!got) { ok(r.ctrGot === 0, '과녁 아님: ctrGot 0'); }
      await closePod(p);
    }
    ok(!!got, '5판 안에 자동조종 입력(진짜 터치)으로 과녁에 내렸다 (시도 ' + (got && got.a) + ')');

    for (const [w, h, name] of [[320, 568, '320'], [640, 360, 'wide']]) {
      await bootOutpost(p, w, h);
      await seedBeacon(p, 0);
      await alyPod(p);
      await openPod(p);
      const r = await fly(p, { mode: 'ap', landShot: '10.10-c-land-' + name });
      await p.sleep(900);
      await shot(p, '10.10-d-card-' + name);
      note(name + ': 등급 ' + r.grade + ' · 칩 ' + (await CHIPS(p)).map(c => c.k + c.t).join(' '));
      await audit(p, '10.10 ' + name + ' 결과 카드');
      const wide = await p.eval(`document.querySelector('.szf-hs-pd').classList.contains('wide')`);
      ok(wide === (name === 'wide'), name + ': 레이아웃이 ' + (wide ? '가로' : '세로') + '다');
      await stress7(p, name);
      await shot(p, '10.10-e-card7-' + name);
      await closePod(p);
    }
    results.push('10.10');
  }

  /* ───────── 10.11 비행 중 공사 완료 ───────── */
  if (want('10.11')) {
    console.log('— 10.11 비행 중에 신호등이 완공 — 화면이 시작에 본 대로 판정');
    await bootOutpost(p, 360, 640);
    await seedBeacon(p, `SZF.now()+3600000`);
    await alyPod(p);
    const s0 = await podSave(p);
    let v = await J(p, `JSON.stringify({bw:SZF.outpostOps.pod.view('m01').bw})`);
    ok(v.bw === 0, '공사 중이라 view.bw 0');
    await openPod(p);
    let s = await state(p);
    ok(s.bw === 0 && s.ring === null, '시작 때 신호등 없음(bw 0 · 고리 없음) — 공사 중');
    // 비행 시작 직후 완공 시각을 3초 뒤로 당긴다 — 비행(약 8~12초) 도중에 끝난다
    await p.eval(`SZF.save.commit(function(x){ x.bs.b.m01.m.forEach(function(q){ if(q[0]==='be') q[3]=SZF.now()+3000; }); }); 1`);
    await p.eval(BEA_REC);
    const r = await fly(p, { mode: 'ap', landShot: '10.11-a-land' });
    const Z = await BEA_GET(p);
    await shot(p, '10.11-b-result');
    v = await J(p, `JSON.stringify({bw:SZF.outpostOps.pod.view('m01').bw})`);
    ok(v.bw === 1, '착륙 뒤에는 신호등이 완성(view.bw 1) — 비행 중에 끝났다');
    ok(r.bw === 0 && r.ring === null && r.ctrGot === 0, '그래도 이번 판은 시작에 본 0 으로 판정된다 (bw ' + r.bw + ', ctrGot ' + r.ctrGot + ')');
    ok(Z.guide === 0 && Z.ringN === 0 && Z.ctr === 0, '비행 내내 감속선·고리·과녁 신호가 없다 (그림이 비행 중에 바뀌지 않았다)');
    const chips = await CHIPS(p), s1 = await podSave(p);
    ok(!chips.some(c => c.k === 'ctr'), '결과 카드에 과녁 칩이 없다 (' + chips.map(c => c.k + c.t).join(' ') + ')');
    const aly = chips.filter(c => c.k === 'aly')[0];
    ok(!!aly && s1.aly - s0.aly === +aly.t.slice(1), '저장 합금 증가 ' + (s1.aly - s0.aly) + ' = 화물 칩 ' + aly.t + ' 뿐');
    // 연습: 누를 때마다 다시 읽는다 → 이제 1
    await tapSel(p, '.pd-rrow .prac', '연습 단추');
    await p.waitFor(`SZF.opPod._state().phase==='hold' || SZF.opPod._state().phase==='fly'`, 3000);
    s = await state(p);
    ok(s.kind === 'prac' && s.bw === 1 && !!s.ring, '연습 비행은 시작할 때 새로 읽는다: bw 1 · 고리 있음 (kind ' + s.kind + ')');
    await shot(p, '10.11-c-practice');
    await closePod(p);
    // 다음 진짜 포드도 1
    await alyPod(p);
    await openPod(p);
    s = await state(p);
    ok(s.kind === 'real' && s.bw === 1 && !!s.ring, '다음 진짜 포드는 시작 때 1: 고리가 보인다');
    await closePod(p);
    results.push('10.11');
  }

  if (results.length === 0) throw new Error('포드 검사 실패: 실행된 묶음이 0 이다 — ONLY=' + JSON.stringify(ONLY) + ' 에 맞는 묶음이 없다 (10.1~10.11)');
  console.log('묶음 통과: ' + results.join(', '));
}
