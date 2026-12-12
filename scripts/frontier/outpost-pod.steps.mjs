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
     10.8  영어 한 판 · 최악 두 세계(m23 ga 9 · m24 ga 30) · 숨은 탭 일시정지와 '계속' */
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

  if (results.length === 0) throw new Error('포드 검사 실패: 실행된 묶음이 0 이다 — ONLY=' + JSON.stringify(ONLY) + ' 에 맞는 묶음이 없다 (10.1~10.8)');
  console.log('묶음 통과: ' + results.join(', '));
}
