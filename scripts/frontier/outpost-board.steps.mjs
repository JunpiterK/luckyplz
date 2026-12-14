/* 은하 개척 — 작전판(OUTPOST_PLAY.md 1·6.3절) 진짜 입력 검사. 12번 묶음.

     ONLY=12.1 node scripts/frontier/shot.mjs scripts/frontier/outpost-board.steps.mjs     (한 번에 4분을 넘기지 않게 ONLY 로 나눈다)

   오직 CDP 터치·마우스·키만 쓴다. 예외(문서에 적힌 일회용 준비): 저장 심기, 그리고 세 놀이 화면이 아직 없을 때 같은 모양의 '가짜 놀이'를 페이지에 꽂는 것.
   가짜 놀이는 SZF.outpostOps.<play>.card 와 SZF.opDaily/opPod/opRover.open 만 흉내 낸다 — 진짜 놀이 모듈이 이미 있으면 덮어쓰지 않는다(STUB=1 이면 덮어씀).

     12.1  360×640 터치: 작전판 단추·배지·시트·카드 → 가짜 놀이 → 닫으면 카드 갱신 · 없는 놀이는 카드가 숨는다 · 비트 1024 전에는 조용하다
     12.2  320×568 터치: 작업 바 단추 여섯이 모두 보이고 겹치지 않고 44px 이상(가장 빡빡한 폭) · 시트가 화면 80% 안
     12.3  개척지가 있고 튜토리얼을 끝낸 사람 — 작전판 → 지층 카드 → 튜토리얼 판을 진짜 터치로 → 합금 +8 · dyf=1 · 배지 2
     12.4  작전판 → 포드 카드 → 연습 비행(진짜 터치) → pod_tu=1 · 배지 2
     12.5  세 놀이를 작전판으로 연달아(지층 · 포드 · 탐사차) → 배지 0 · 걸린 시간 기록 · pk_d 키트 최대 1
     12.6  완전히 새 사람: 비트 16 전에는 단추가 안 보이고, 첫 씨앗을 심는 순간 조용히(맥박 없이, 배지 3) 나타난다 · 손가락 안내가 가려지지 않는다
     12.7  비트 1024 뒤 처음 보는 세션에서 한 번 맥박 · 건너뛰기(tutSkip)를 누르면 즉시 나타나고 한 번 맥박
     12.8  어두운 곳(m23)을 먼저 연 사람: 비트 16 전에는 작전판이 안 보임 · 놀이를 해도 bs.tut 불변
     12.9  360×640 · 375×667 · 390×844: 지층·햇빛·수확·작전판이 다 보여도(수령 · 되돌리기 칩 상태 모두) 단추가 안 겹치고 수령 글자가 안 잘린다
     12.10 ~ 12.15  320×568 에서 언어별(ja · zh · es · pt · en · ko)로 세 놀이를 진짜 터치로 끝까지 — 사진을 찍는 자리마다 보이는 글자가
           화면·단추·잘리는 상자 밖으로 나가지 않는지, 다른 언어에 한글이 새지 않는지 잰다(캔버스에 그린 글자는 사진으로 본다)

   시계는 boot() 가 UTC 정오(2026-12-12 12:00)로 고정한다 — 요일·하루 경계에 따라 결과가 흔들리지 않게(outpost-daily.steps.mjs 의 CLK 와 같은 방식).
   '새 사람' 경로(빈 저장 → 첫 거점 → 손가락 튜토리얼)는 outpost.steps.mjs 1번이 진짜로 몬다 — 여기 12.6 은 그 뒤쪽(씨앗 이후)을 본다. */

const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';
const STUBFORCE = process.env.STUB === '1';
const want = n => !ONLY || ONLY.split(',').indexOf(String(n)) >= 0;
const ok = (c, msg) => { if (!c) throw new Error('작전판 검사 실패: ' + msg); console.log('  ok  ' + msg); };
const note = msg => console.log('  ..  ' + msg);
const J = async (p, js) => { const v = await p.eval(js); return v == null ? null : JSON.parse(v); };

const RECT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return null; var r=e.getBoundingClientRect(), c=getComputedStyle(e); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2,vis:c.visibility,disp:c.display,op:+c.opacity,hid:!!e.hidden,cls:e.className});})()`;
const HIT = (sel, i) => `(function(){var e=document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}]; if(!e) return 'none'; var r=e.getBoundingClientRect(); var x=r.left+r.width/2, y=r.top+r.height/2; if(x<0||y<0||x>innerWidth||y>innerHeight) return 'offscreen'; var t=document.elementFromPoint(x,y); if(!t) return 'null'; if(e===t||e.contains(t)) return 'ok'; return 'covered:'+(t.className||t.tagName)+'';})()`;
const rect = (p, sel, i) => J(p, RECT(sel, i));
async function tapSel(p, sel, what, i) {
  const h = await p.eval(HIT(sel, i));
  ok(h === 'ok', what + ' 한가운데가 실제로 눌린다 (' + h + ')');
  const r = await rect(p, sel, i);
  await p.tap(r.cx, r.cy); await p.sleep(80);
  return r;
}
let HOOK = null;                                   /* 12.10~ : 사진을 찍는 자리마다 글자 넘침을 잰다 */
async function shot(p, name) { if (HOOK) await HOOK(p, name); if (SHOTS) await p.shot(SHOTS + '/' + (HOOK && HOOK.tag ? HOOK.tag + '-' : '') + name + '.png'); }
const bsOf = p => J(p, `JSON.stringify(SZF.save.get().bs||null)`);

const FIX = Date.UTC(2026, 11, 12, 12, 0, 0);   // 고정 UTC 정오
const NOW = () => FIX;
const PIN = `(function(){var b=${FIX},s=Date.now(); SZF._setNow(function(){return b+(Date.now()-s);}); return b;})()`;
const pin = p => p.eval(PIN);
/* 개척지가 이미 있는 저장(bs 는 개척지를 처음 열 때 만들어진다) */
const SAVE = lang => { const now = NOW(); return { v: 2, rev: 1, created: now - 3600e3, upd: now, lastSeen: now, res: { prp: 20, aly: 900, dat: 30 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 1 }, mis: { m01: { s: 1, b: 30000, t: 2, f: 0 } }, col: [{ id: 'm01', b: 'ice', lv: 1 }], claim: now, set: { lang: lang || 'ko' } }; };

/* 가짜 놀이 — 세 놀이가 아직 없을 때만. card()·open() 의 모양은 OUTPOST_PLAY.md 7.2·7.5 */
const STUB = `(function(force){
  window.__st = { daily:{state:'ready',fresh:true,isNew:true,n:null,m:null,stars:null,hint:['aly','dat']},
    pod:{state:'ready',fresh:true,isNew:true,n:3,m:null,stars:null,hint:['aly','prp','dat']},
    rover:{state:'ready',fresh:true,isNew:true,n:null,m:0,stars:null,hint:['aly','prp','dat']} };
  var O = SZF.outpostOps, made = [];
  [['daily','opDaily'],['pod','opPod'],['rover','opRover']].forEach(function(a){
    var k=a[0], nm=a[1];
    if(!force && SZF[nm] && SZF[nm].open && O[k] && O[k].card) return;
    made.push(k);
    O[k] = { card: function(){ var c = window.__st[k]; return c ? Object.assign({play:k}, c) : null; } };
    var open = null;
    SZF[nm] = { open: function(id, o){
        if(open) return open.h;
        var L = SZF.ui.screen({cls:'szf-hs-layer stub-'+k, onClose:function(){ open = null; }});
        var b = document.createElement('button'); b.className='stub-x'; b.textContent='x';
        b.style.cssText='position:absolute;right:8px;top:8px;width:48px;height:48px;z-index:5;font-size:22px';
        b.onclick = function(){ var c = window.__st[k]; c.fresh=false; c.isNew=false; c.state='done'; c.stars=2; SZF.save.commit(function(x){ x.upd = x.upd; }); SZF.emit('outpost',{id:id,kind:k}); if(o && o.onDone) o.onDone({play:k}); L.close(); };
        L.body.append(b);
        open = { h:{ close:function(){ L.close(); return Promise.resolve(); } } };
        return open.h; },
      isOpen: function(){ return !!open; } };
  });
  return JSON.stringify(made);
})(${STUBFORCE})`;

/* 처음 한 번의 일회용 준비: 저장·가짜 놀이·튜토리얼 비트 */
async function boot(p, w, h, o) {
  o = o || {};
  await p.open('/games/frontier/?dev=map', { w, h, dpr: 2, settle: 2200, clear: true, storage: { lp_stat_me: '1', szf_save: SAVE(o.lang) } });
  await pin(p);
  const made = await J(p, STUB);
  note('가짜로 꽂은 놀이: ' + JSON.stringify(made));
  /* 개척지를 한 번 열어 bs 를 만들게 하고 닫는다(공개 열기 함수) */
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
  await p.sleep(500);
  await p.eval(`SZF.outpost.close()`); await p.sleep(700);
  if (o.tut != null) await p.eval(`SZF.save.commit(function(x){ x.bs.tut = ${o.tut}; x.bs.nw = 7; })`);   /* nw 7: 세 번째 조각의 새 카드 알림이 트레이를 밀지 않게(이 묶음은 새 카드가 아니라 작전판을 본다) */
  if (o.mods) await p.eval(`SZF.save.commit(function(x){ x.bs.b.m01.m = ${JSON.stringify(o.mods)}; })`);
  if (o.stage) await p.eval(`window.__st && (window.__st.stage = 1)`);
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
  await p.sleep(1200);
  return made;
}

/* 작업 바의 보이는 단추를 모아 크기·겹침·밖으로 나감을 잰다 */
async function actAudit(p, label) {
  const a = await J(p, `(function(){
    var act=document.querySelector('.szf-op-act'), ar=act.getBoundingClientRect(), out={bt:[],vw:innerWidth};
    [].forEach.call(act.children,function(b){ var c=getComputedStyle(b), r=b.getBoundingClientRect(); if(b.hidden||c.display==='none'||r.width===0) return; out.bt.push({n:(b.className||'').replace(/szf-op-/g,'').split(' ').slice(0,2).join('.'),x:r.left,y:r.top,w:r.width,h:r.height,sw:b.scrollWidth,cw:b.clientWidth}); });
    out.ar=[ar.left,ar.right];
    return JSON.stringify(out); })()`);
  note(label + ' 작업 바: ' + a.bt.map(b => b.n + ' ' + Math.round(b.w) + '×' + Math.round(b.h) + '@' + Math.round(b.x)).join(' | '));
  for (let i = 0; i < a.bt.length; i++) {
    const b = a.bt[i];
    ok(b.x >= -0.5 && b.x + b.w <= a.vw + 0.5, label + ': ' + b.n + ' 가 화면 안에 있다');
    if (i > 0) ok(b.x >= a.bt[i - 1].x + a.bt[i - 1].w - 0.5, label + ': ' + a.bt[i - 1].n + ' 와 ' + b.n + ' 가 안 겹친다');
    if (/^stock/.test(b.n)) continue;                       /* 키트 칩은 36 폭 + 눌림 영역 확장(::after) */
    ok(b.w >= 44 - 0.5 && b.h >= 44 - 0.5, label + ': ' + b.n + ' 가 44px 이상이다 (' + Math.round(b.w) + '×' + Math.round(b.h) + ')');
  }
  return a;
}

/* ───────── 12.1 ───────── */
async function t121(p) {
  /* 비트 16 만 켜진 '조용한' 상태(1024 전)부터 */
  await boot(p, 360, 640, { tut: 31 });
  let r = await rect(p, '.szf-op-a.board');
  ok(r && !r.hid && r.disp !== 'none', '비트 16 이 켜지면 작전판 단추가 보인다');
  ok(!(await p.eval(`document.querySelector('.szf-op-a.board').classList.contains('ring')`)), '비트 1024 전에는 맥박 고리가 없다(조용히)');
  ok(!(await p.eval(`sessionStorage.getItem('szf_bd_seen')`)), '맥박 표시(sessionStorage)가 아직 없다');
  ok(r.w >= 44 - 0.5 && r.h >= 44 - 0.5, '단추가 44px 이상이다(≤419px 압축 작업 바) (' + Math.round(r.w) + '×' + Math.round(r.h) + ')');
  ok(await p.eval(`document.querySelector('.szf-op-a.board .dt').textContent`) === '3', '배지 숫자가 3 이다(오늘 아직 안 만진 놀이 셋)');
  const col = await rect(p, '.szf-op-a.collect');
  ok(col.w >= 96, '수령 단추가 밀려 좁아지지 않았다 (' + Math.round(col.w) + 'px)');
  await actAudit(p, '360 조용한 상태');
  await shot(p, '12.1-a-quiet-360');

  /* 비트 1024 가 켜지면(균형 달성을 흉내) 이 세션에서 한 번 맥박 */
  await p.eval(`SZF.save.commit(function(x){ x.bs.tut = (x.bs.tut|0) | 1024; })`);
  await p.waitFor(`document.querySelector('.szf-op-a.board').classList.contains('ring')`, 4000);
  ok(true, '비트 1024 뒤 처음 보는 세션에서 단추가 한 번 맥박한다');
  ok((await p.eval(`sessionStorage.getItem('szf_bd_seen')`)) === '1', 'sessionStorage.szf_bd_seen 이 켜졌다(저장에는 안 남는다)');
  const tutBefore = (await bsOf(p)).tut;
  await shot(p, '12.1-b-pulse-360');

  /* 장식 신호: 포드 비콘·서 있는 탐사차(오늘 아직 안 만졌을 때). 눌리지 않고 칸 탭을 가로채지 않는다 */
  const cue = await J(p, `(function(){function q(s){var e=document.querySelector(s); if(!e) return null; var r=e.getBoundingClientRect(); return {hid:e.hidden, pe:getComputedStyle(e).pointerEvents, w:r.width, h:r.height, x:r.left, y:r.top, kids:e.children.length};} var g=document.querySelector('.szf-op-grid').getBoundingClientRect(); return JSON.stringify({pb:q('.szf-op-cue.pb'), rv:q('.szf-op-cue.rv'), gx:g.left, gy:g.top, gw:g.width, ah:document.querySelector('.szf-op-cues').getAttribute('aria-hidden'), pe:getComputedStyle(document.querySelector('.szf-op-cues')).pointerEvents});})()`);
  ok(cue.pb && !cue.pb.hid && cue.rv && !cue.rv.hid, '오늘 아직 안 만졌으니 포드 비콘과 탐사차 장식이 보인다');
  ok(cue.pe === 'none' && cue.pb.pe === 'none' && cue.ah === 'true', '장식은 pointer-events:none · aria-hidden 이다');
  ok(cue.pb.x >= cue.gx && cue.pb.x + cue.pb.w <= cue.gx + cue.gw + 1 && cue.pb.y >= cue.gy - 1, '비콘이 땅 안(오른쪽 위 구석)에 있다');
  ok(cue.rv.kids >= 1, '서 있는 탐사차 그림이 들어 있다');
  await shot(p, '12.1-b2-cues');
  /* 장식 아래의 구석 칸을 눌러도 칸이 받는다(장식이 탭을 가로채지 않는다) */
  ok(await p.eval(`(function(){var c=document.querySelector('.szf-op-cue.pb').getBoundingClientRect(); var t=document.elementFromPoint(c.left+c.width/2,c.top+c.height/2); return !t.closest('.szf-op-cues');})()`), '비콘 자리를 눌러도 장식이 아니라 아래 칸이 눌린다');

  /* 시트 열기(진짜 터치) */
  await tapSel(p, '.szf-op-a.board', '작전판 단추');
  await p.waitFor(`!!document.querySelector('.szf-bd-layer.in .szf-bd')`, 4000); await p.sleep(450);
  const sh = await rect(p, '.szf-bd');
  ok(sh.h <= 640 * 0.8 + 1, '시트 높이가 화면의 80% 이하다 (' + Math.round(sh.h) + ' ≤ 512)');
  const cards = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-bd-card'),function(b){var r=b.getBoundingClientRect(); return {p:b.dataset.play,st:b.dataset.st,nw:!!b.dataset.new,fr:!!b.dataset.fresh,h:Math.round(r.height),w:Math.round(r.width),hid:b.hidden,t:b.querySelector('.st').textContent,y:Math.round(r.top)};}))`);
  note('카드: ' + JSON.stringify(cards));
  ok(cards.length === 3 && cards.every(c => !c.hid), '카드 세 장이 모두 보인다');
  ok(cards.every(c => c.st === 'ready' && c.nw && c.fr), '세 카드 모두 ready · NEW · 오늘 아직 안 만짐');
  ok(cards.every(c => c.h >= 44), '모든 카드가 44px 이상이다');
  ok(cards.every(c => c.y + c.h <= 640 + 1), '카드가 화면 밖으로 나가지 않는다');
  ok((await p.eval(`document.querySelector('.szf-bd-until').textContent`)).length > 2, '머리에 새 판까지 시간이 보인다');
  await shot(p, '12.1-c-sheet-360');

  /* 카드 → 놀이가 시트 위에 뜬다 → 닫으면 카드가 갱신 */
  await tapSel(p, '.szf-bd-card[data-play="daily"]', '지층 카드');
  await p.waitFor(`!!document.querySelector('.szf-hs-layer')`, 4000); await p.sleep(400);
  ok(await p.eval(`!!document.querySelector('.szf-bd-layer')`), '놀이가 떠도 시트는 그대로 아래에 있다');
  await shot(p, '12.1-d-play-open');
  const stubOn = await p.eval(`!!document.querySelector('.stub-x')`);
  if (stubOn) {
    await tapSel(p, '.stub-x', '가짜 놀이 닫기');
    await p.waitFor(`!document.querySelector('.szf-hs-layer')`, 4000); await p.sleep(500);
    const d = await J(p, `JSON.stringify(SZF.opBoard._state())`);
    const dc = d.cards.filter(c => c.play === 'daily')[0];
    ok(dc.st === 'done' && !dc.fresh, '놀이를 닫자 그 카드가 done·안 만짐 아님으로 갱신된다 (' + dc.text + ')');
    await shot(p, '12.1-e-card-done');
  } else {
    note('진짜 놀이가 떠 있어 가짜 닫기는 건너뜀 — 12.3 이 진짜 놀이를 다룬다');
    await p.eval(`SZF.opDaily.open('m01').close()`); await p.sleep(600);
  }
  /* 지층은 장식이 없고, 포드·탐사차를 만지면 그 장식이 사라진다는 것은 아래 12.4·12.5 가 진짜 놀이로 본다 */
  /* 시트를 ✕ 로 닫으면 배지가 2 */
  await tapSel(p, '.szf-bd-x', '시트 ✕');
  await p.waitFor(`!document.querySelector('.szf-bd-layer')`, 3000);
  if (stubOn) ok((await p.eval(`document.querySelector('.szf-op-a.board .dt').textContent`)) === '2', '시트를 닫으니 배지가 2 로 내려갔다');
  ok((await bsOf(p)).tut === tutBefore, '작전판을 열고 놀이를 하는 것만으로 bs.tut 이 바뀌지 않았다');

  /* 바깥(veil)·Esc 로 닫기 */
  await tapSel(p, '.szf-op-a.board', '작전판 단추(다시)');
  await p.waitFor(`!!document.querySelector('.szf-bd-layer.in .szf-bd')`, 4000); await p.sleep(400);
  await p.tap(180, 60); await p.sleep(700);
  ok(!(await p.eval(`!!document.querySelector('.szf-bd-layer')`)), '시트 바깥(어두운 면)을 누르면 닫힌다');
  await tapSel(p, '.szf-op-a.board', '작전판 단추(세 번째)');
  await p.waitFor(`!!document.querySelector('.szf-bd-layer.in .szf-bd')`, 4000); await p.sleep(400);
  await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(800);
  ok(!(await p.eval(`!!document.querySelector('.szf-bd-layer')`)), 'Esc 로 시트가 닫힌다');
  ok(await p.eval(`!!document.querySelector('.szf-op')`), 'Esc 한 번은 시트만 닫고 개척지는 그대로다');

  /* 처음 초점은 보이는 첫 카드다(보이지 않는 전체 화면 '닫기' 단추가 아니다) — Tab 다음 Enter 가 시트를 닫으면 안 된다 */
  await tapSel(p, '.szf-op-a.board', '작전판 단추(초점 검사)');
  await p.waitFor(`!!document.querySelector('.szf-bd-layer.in .szf-bd')`, 4000); await p.sleep(450);
  const fo = await J(p, `(function(){var a=document.activeElement; return JSON.stringify({play:a&&a.dataset&&a.dataset.play||null, cls:a&&a.className||'', veil:!!(a&&a.classList&&a.classList.contains('szf-bd-veil'))});})()`);
  ok(!fo.veil && fo.play === 'daily', '시트가 열리면 초점이 보이는 첫 카드(지층)에 있다 (' + JSON.stringify(fo) + ')');
  await p.key('Tab', 'Tab', 'keyDown', 9); await p.key('Tab', 'Tab', 'keyUp', 9); await p.sleep(150);
  const fo2 = await p.eval(`(document.activeElement&&document.activeElement.dataset&&document.activeElement.dataset.play)||''`);
  ok(fo2 === 'pod', 'Tab 한 번이면 다음 카드(포드)로 간다 (' + fo2 + ')');
  await p.key('Enter', 'Enter', 'keyDown', 13); await p.key('Enter', 'Enter', 'keyUp', 13); await p.sleep(500);
  ok(await p.eval(`!!document.querySelector('.szf-bd-layer')`), 'Tab 다음 Enter 가 시트를 닫지 않았다(시트는 그대로 있다)');
  /* 이 도구의 Enter 는 keyDown 만 보내 단추 click 을 만들지 못할 수 있다 — 그래서 '닫히지 않음'은 위 초점 검사(첫 카드·veil 아님)가 근거이고, 놀이가 열렸으면 닫는다 */
  if (await p.eval(`!!document.querySelector('.szf-hs-layer')`)) {
    if (await p.eval(`!!document.querySelector('.stub-x')`)) { await tapSel(p, '.stub-x', '가짜 놀이 닫기'); }
    else { await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); }
    await p.waitFor(`!document.querySelector('.szf-hs-layer')`, 4000); await p.sleep(400);
  }
  await tapSel(p, '.szf-bd-x', '시트 ✕(초점 검사 끝)');
  await p.waitFor(`!document.querySelector('.szf-bd-layer')`, 3000);

  /* 없는 놀이는 카드가 숨는다 */
  await p.eval(`delete SZF.opPod; SZF.save.commit(function(x){ x.upd = x.upd; })`); await p.sleep(300);
  await tapSel(p, '.szf-op-a.board', '작전판 단추(포드 모듈 없음)');
  await p.waitFor(`!!document.querySelector('.szf-bd-layer.in .szf-bd')`, 4000); await p.sleep(400);
  let vis = await J(p, `JSON.stringify([].filter.call(document.querySelectorAll('.szf-bd-card'),function(b){return !b.hidden;}).map(function(b){return b.dataset.play;}))`);
  ok(vis.indexOf('pod') < 0 && vis.length === 2, '포드 모듈이 없으면 포드 카드가 숨는다 (' + vis.join(',') + ')');
  await shot(p, '12.1-f-two-cards');
  await tapSel(p, '.szf-bd-x', '시트 ✕');
  await p.waitFor(`!document.querySelector('.szf-bd-layer')`, 3000);
  await p.eval(`delete SZF.opDaily; delete SZF.opRover; SZF.save.commit(function(x){ x.upd = x.upd; })`); await p.sleep(500);
  const gone = await rect(p, '.szf-op-a.board');
  ok(gone && gone.hid, '세 놀이가 다 없으면 작전판 단추도 숨는다');
}

/* ───────── 12.2 ───────── */
async function t122(p) {
  /* 가장 빡빡한 조합: 지층·햇빛·수확·작전판이 다 보이고 수령은 쌓인 것이 있을 때 */
  const mods = [['so', 2, 5, 0, 0], ['gh', 1, 5, 0, 0, 0, 0, 0, 0, 0, 0]];
  await boot(p, 320, 568, { tut: 2047, mods });
  const vis = await J(p, `JSON.stringify({so:!document.querySelector('.szf-op-a.solar').hidden, hv:!document.querySelector('.szf-op-a.harvest').hidden, bd:!document.querySelector('.szf-op-a.board').hidden})`);
  note('보이는 것: ' + JSON.stringify(vis));
  ok(vis.bd, '320: 작전판 단추가 보인다');
  ok(vis.so && vis.hv, '320: 지층·햇빛·수확·작전판 네 손놀이 단추가 모두 보인다(가장 빡빡한 조합)');
  let a = await actAudit(p, '320 대기');
  const col = a.bt.filter(b => /collect/.test(b.n))[0];
  ok(col && col.w >= 60, '320: 수령 단추에 글자를 둘 자리가 남는다 (' + Math.round(col.w) + 'px)');
  ok(col.sw <= col.cw + 1, '320: 수령 단추의 글자가 넘치지 않는다 (scroll ' + col.sw + ' / ' + col.cw + ')');
  await shot(p, '12.2-a-320-wait');

  /* 쌓인 것이 있을 때(금빛 수령): 합금·추진제·자료가 다 있어도 가장 큰 것 하나만 */
  await p.eval(`SZF.save.commit(function(x){ x.claim = SZF.now() - 6*3600e3; })`);
  await p.waitFor(`document.querySelector('.szf-op-a.collect').classList.contains('ready')`, 6000);
  await p.sleep(400);
  a = await actAudit(p, '320 수령 준비');
  const c2 = a.bt.filter(b => /collect/.test(b.n))[0];
  ok(c2.sw <= c2.cw + 1, '320: 금빛 수령 단추의 글자가 넘치지 않는다 (scroll ' + c2.sw + ' / ' + c2.cw + ')');
  const shown = await p.eval(`[].filter.call(document.querySelectorAll('.szf-op-a.collect .cs span'),function(s){return getComputedStyle(s).display!=='none'}).length`);
  ok(+shown === 1, '320: 수령 단추에 자원이 하나만 보인다 (' + shown + ')');
  await shot(p, '12.2-b-320-ready');

  /* 되돌리기 칩과 같이 있을 때(놓은 직후 4초) 겹치지 않는다 */
  await tapSel(p, '.szf-op-c[data-x="4"][data-y="4"]', '빈 칸 (4,4)'); await p.sleep(400);
  await tapSel(p, '.szf-op-card[data-id="sol"]', '패널 카드'); await p.sleep(450);
  await tapSel(p, '.szf-op-cok', '✓ 단추'); await p.sleep(500);
  if (await p.eval(`!document.querySelector('.szf-op-undo').hidden`)) {
    const u = await rect(p, '.szf-op-undo'), b = await rect(p, '.szf-op-a.board');
    ok(u.x >= b.x + b.w - 0.5, '320: 되돌리기 칩이 작전판 단추와 안 겹친다');
    ok(u.x + u.w <= 320 + 0.5 && u.w >= 60, '320: 되돌리기 칩이 화면 안에 있고 쓸 만한 폭이다 (' + Math.round(u.w) + 'px)');
    ok((await J(p, `JSON.stringify({s:document.querySelector('.szf-op-undo').scrollWidth,c:document.querySelector('.szf-op-undo').clientWidth,l:document.querySelector('.szf-op-undo').getAttribute('aria-label')})`)).l.length > 0, '320: 글자는 감췄지만 되돌리기 단추에 aria-label 이 있다');
    await shot(p, '12.2-c-320-undo');
  } else throw new Error('작전판 검사 실패: 칸을 놓았는데 되돌리기 칩이 안 떴다');
  await p.sleep(4200);

  /* 시트 */
  await tapSel(p, '.szf-op-a.board', '작전판 단추 (320)');
  await p.waitFor(`!!document.querySelector('.szf-bd-layer.in .szf-bd')`, 4000); await p.sleep(450);
  const sh = await rect(p, '.szf-bd');
  ok(sh.h <= 568 * 0.8 + 1, '320: 시트 높이가 화면의 80% 이하다 (' + Math.round(sh.h) + ' ≤ 454)');
  const cs = await J(p, `JSON.stringify([].map.call(document.querySelectorAll('.szf-bd-card'),function(b){var r=b.getBoundingClientRect(), s=b.querySelector('.st'), n=b.querySelector('.tx b'); return {p:b.dataset.play,h:r.height,x:r.left,r:r.right,sw:s.scrollWidth,cw:s.clientWidth,nsw:n.scrollWidth,ncw:n.clientWidth};}))`);
  ok(cs.length >= 1 && cs.every(c => c.h >= 44 && c.x >= 0 && c.r <= 320.5), '320: 카드가 화면 폭 안에 있고 44px 이상이다');
  ok(cs.every(c => c.sw <= c.cw + 1 && c.nsw <= c.ncw + 1), '320: 카드의 이름·상태 글자가 잘리지 않는다');
  await shot(p, '12.2-d-320-sheet');
  await tapSel(p, '.szf-bd-x', '시트 ✕ (320)');
  await p.waitFor(`!document.querySelector('.szf-bd-layer')`, 3000);
  ok(!(await p.eval(`document.documentElement.scrollWidth > innerWidth + 1`)), '320: 가로로 넘치지 않는다');
}

async function tapCell(p, x, y, what) { return tapSel(p, `.szf-op-c[data-x="${x}"][data-y="${y}"]`, what || ('칸 (' + x + ',' + y + ')')); }

/* ───────── 12.3 ~ 12.8 : 세 놀이를 작전판으로 진짜 터치로 ───────── */
const badge = p => p.eval(`document.querySelector('.szf-op-a.board .dt').textContent`);
const sheetOpen = async p => {
  await tapSel(p, '.szf-op-a.board', '작전판 단추');
  await p.waitFor(`!!document.querySelector('.szf-bd-layer.in .szf-bd')`, 4000); await p.sleep(450);
};
const sheetClose = async p => {
  await tapSel(p, '.szf-bd-x', '시트 ✕');
  await p.waitFor(`!document.querySelector('.szf-bd-layer')`, 3000); await p.sleep(300);
};
const stOf = (p, play) => J(p, `JSON.stringify(SZF.opBoard._state().cards.filter(function(c){return c.play===${JSON.stringify(play)};})[0]||null)`);

/* 보이는 닫기 단추 하나를 터치 */
async function tapFirstVisible(p, sels, what) {
  for (const s of sels) {
    const r = await rect(p, s);
    if (r && r.w > 0 && r.disp !== 'none' && r.vis !== 'hidden' && !r.hid) { await tapSel(p, s, what); return s; }
  }
  throw new Error('작전판 검사 실패: ' + what + ' — 보이는 단추가 없다 (' + sels.join(', ') + ')');
}

/* 지층(튜토리얼 판 또는 오늘 판) — script 순서대로 진짜 터치로 끝까지 */
async function playDaily(p) {
  const t0 = Date.now();
  await tapSel(p, '.szf-bd-card[data-play="daily"]', '지층 카드');
  await p.waitFor(`(function(){var s=SZF.opDaily.isOpen()&&SZF.opDaily._state(); return s&&s.ready&&document.querySelector('.szf-hs-dy .dy-c');})()`, 8000);
  await p.sleep(450);
  const s0 = await J(p, `JSON.stringify(SZF.opDaily._state())`);
  const mode = s0.mode;
  const st = await J(p, `JSON.stringify(SZFO.daily.script(SZFO.daily.puzzle(${JSON.stringify(mode)}, ${mode === 'tutorial' ? 0 : s0.day}, ${mode === 'tutorial' ? 0 : s0.k | 0})))`);
  note('지층 모드 ' + mode + ' · 풀이 ' + st.length + '탭');
  await shot(p, '12-daily-open-' + mode);
  for (let i = 0; i < st.length; i++) {
    const q = st[i];
    const b = await J(p, `JSON.stringify(SZF.opDaily._state())`);
    if (b.g[q.y][q.x] !== 0) continue;
    await tapSel(p, `.szf-hs-dy .dy-c[data-x="${q.x}"][data-y="${q.y}"]`, '칸 (' + q.x + ',' + q.y + ')');
    await p.sleep(220);
  }
  await p.waitFor(`(function(){var r=document.querySelector('.szf-hs-dy .hs-res'); return r&&!r.hidden&&r.querySelector('.dy-card');})()`, 8000);
  await p.sleep(1700);
  await shot(p, '12-daily-result-' + mode);
  await tapSel(p, '.szf-hs-dy .dy-cls', '지층 닫기');
  await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(500);
  return { mode, secs: (Date.now() - t0) / 1000 };
}

/* 포드 — 자동조종 규칙을 눈과 손 대신 쓰는 진짜 터치 한 판(연습이든 진짜든) */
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
    if (Date.now() - t0 > 45000) throw new Error('작전판 검사 실패: 포드 비행이 45초 안에 안 끝났다');
    const d = await J(p, `window.__podDecide(6)`);
    if (!d || d.ph !== 'fly') break;
    await to(d.thr, d.side);
    await p.sleep(16);
  }
  if (down) await p.touch('touchEnd', 0, 0);
  await p.waitFor(`SZF.opPod.isOpen() && SZF.opPod._state().phase==='res'`, 8000);
  return podState(p);
}
async function playPod(p) {
  const t0 = Date.now();
  await tapSel(p, '.szf-bd-card[data-play="pod"]', '포드 카드');
  await p.waitFor(`SZF.opPod.isOpen() && !!SZF.opPod._state().pad && SZF.opPod._state().pad.w>0`, 5000);
  await p.sleep(600);
  const s0 = await podState(p);
  note('포드 열림: phase ' + s0.phase + ' · 연습 ' + s0.tut + ' · n ' + s0.n);
  await shot(p, '12-pod-open');
  let r = await flyOnce(p);
  for (let k = 0; k < 4 && r.retry; k++) {
    await shot(p, '12-pod-retry' + k);
    await tapSel(p, '.pd-prim', '한 번 더');
    await p.waitFor(`SZF.opPod._state().phase==='hold'`, 3000);
    r = await flyOnce(p);
  }
  ok(!r.retry, '포드 한 판이 정산됐다 (등급 ' + r.grade + ')');
  await p.sleep(1200);
  await shot(p, '12-pod-result');
  await tapSel(p, '.szf-hs-pd .hs-x', '포드 닫기');
  await p.waitFor(`!SZF.opPod.isOpen()`, 3000); await p.sleep(500);
  return { secs: (Date.now() - t0) / 1000, grade: r.grade };
}

/* 탐사차 — 정답 길을 진짜 터치로 긋고 ▶ */
const rvSt = p => J(p, `JSON.stringify((function(){var s=SZF.opRover._state(); if(!s) return null; delete s.board; return s;})())`);
async function rvCell(p, c) { const m = await rect(p, '.rv-map'), s = await rvSt(p); return [m.x + (c % 7 + .5) * s.cell, m.y + (Math.floor(c / 7) + .5) * s.cell]; }
async function playRover(p) {
  const t0 = Date.now();
  await tapSel(p, '.szf-bd-card[data-play="rover"]', '탐사차 카드');
  await p.waitFor(`SZF.opRover.isOpen() && !!SZF.opRover._state() && document.querySelector('.rv-map').getBoundingClientRect().width>100`, 6000);
  await p.sleep(600);
  await shot(p, '12-rover-open');
  const pl = await J(p, `JSON.stringify((function(){
    var s=SZF.opRover._state(), Z=SZFO.rover, sv=Z.solve(s.board), w=sv.walk, seen={}, last=0;
    w.forEach(function(c,i){ s.board.s.forEach(function(q,k){ if(q.c===c&&!seen[k]){ seen[k]=1; last=i; } }); });
    return {cut:w.slice(0,last+1)};
  })())`);
  const pts = []; for (const c of pl.cut) pts.push(await rvCell(p, c));
  const seg = [];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 5; k++) seg.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / 5, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / 5]);
  seg.push(pts[pts.length - 1]);
  await p.touch('touchStart', seg[0][0], seg[0][1]);
  for (const q of seg) { await p.touch('touchMove', q[0], q[1]); await p.sleep(12); }
  await p.touch('touchEnd', 0, 0); await p.sleep(200);
  const s1 = await rvSt(p);
  ok(s1.canGo && !s1.locked, '정답 길을 그었다 — 표본 ' + s1.collected + '/3');
  await shot(p, '12-rover-drawn');
  await tapSel(p, '.rv-go', '▶ 단추');
  await p.waitFor(`SZF.opRover._state().phase==='result'`, 18000); await p.sleep(1900);
  await shot(p, '12-rover-result');
  await tapFirstVisible(p, ['.rv-x2', '.rv-x'], '탐사차 닫기');
  await p.waitFor(`!SZF.opRover.isOpen()`, 3000); await p.sleep(500);
  return { secs: (Date.now() - t0) / 1000 };
}

const OPENED = 2047;
async function bootBoard(p, o) { return boot(p, 360, 640, Object.assign({ tut: OPENED }, o || {})); }

/* ───────── 12.3 ───────── */
async function t123(p) {
  await bootBoard(p);
  const al0 = +(await p.eval(`SZF.save.get().res.aly`)), b0 = await bsOf(p);
  ok((b0.dyf | 0) === 0, '지층 튜토리얼 전: dyf 0');
  ok((await badge(p)) === '3', '시작 배지 3');
  await sheetOpen(p);
  const r = await playDaily(p);
  ok(r.mode === 'tutorial', '처음 여는 지층은 튜토리얼 판이다 (' + r.mode + ')');
  const al1 = +(await p.eval(`SZF.save.get().res.aly`)), b1 = await bsOf(p);
  ok(al1 - al0 === 8, '합금 +8 (' + al0 + ' → ' + al1 + ')');
  ok(b1.dyf === 1 && (b1.dyn | 0) === 0, 'dyf 1 · dyn 0 (튜토리얼은 오늘 판을 먹지 않는다)');
  ok(b1.tut === b0.tut, '놀이를 해도 bs.tut 불변');
  const c = await stOf(p, 'daily');
  note('지층 카드: ' + JSON.stringify(c));
  ok(c && c.fresh, '튜토리얼은 오늘 판이 아니라 카드는 아직 안 만진 상태다');
  ok(!(await p.eval(`!!document.querySelector('.szf-hs-dy')`)), '지층 화면이 닫혔다');
  await shot(p, '12.3-sheet-after');
  await sheetClose(p);
  ok(!!(await badge(p)) && (await badge(p)) === '3', '튜토리얼만 한 배지는 그대로 3 (오늘 판은 아직)');
  /* 오늘 판: 같은 길로 한 번 더 — 튜토리얼 뒤에는 오늘 판이 열린다 */
  await sheetOpen(p);
  const r2 = await playDaily(p);
  ok(r2.mode === 'daily', '다시 열면 오늘 판 (' + r2.mode + ')');
  const al2 = +(await p.eval(`SZF.save.get().res.aly`));
  ok(al2 > al1, '오늘 판 보상 합금이 들어왔다 (' + al1 + ' → ' + al2 + ')');
  await sheetClose(p);
  ok((await badge(p)) === '2', '오늘 판을 끝내자 배지 2');
  note('지층 두 판: ' + r.secs.toFixed(0) + '초 + ' + r2.secs.toFixed(0) + '초');
}

/* ───────── 12.4 ───────── */
async function t124(p) {
  await bootBoard(p);
  const b0 = await bsOf(p);
  ok((b0.pod_tu | 0) === 0 && (b0.pod_n | 0) === 0, '포드 연습 전');
  await sheetOpen(p);
  const r = await playPod(p);
  const b1 = await bsOf(p);
  ok(b1.pod_tu === 1 && b1.pod_n === 1, 'pod_tu 1 · pod_n 1 (' + b1.pod_tu + ', ' + b1.pod_n + ')');
  ok(b1.tut === b0.tut, '놀이를 해도 bs.tut 불변');
  const c = await stOf(p, 'pod');
  note('포드 카드: ' + JSON.stringify(c) + ' · ' + r.secs.toFixed(0) + '초');
  ok(c && c.st !== 'wait', '카드가 갱신됐다');
  await sheetClose(p);
  const bd = await badge(p);
  ok(bd === '2', '배지 2 (' + bd + ')');
}

/* ───────── 12.5 ───────── */
async function t125(p) {
  await bootBoard(p);
  const b0 = await bsOf(p);
  const res0 = await J(p, `JSON.stringify(SZF.save.get().res)`);
  const T0 = Date.now();
  await sheetOpen(p);
  const d = await playDaily(p);
  const d2 = await playDaily(p).catch(async e => { throw e; });
  ok(true, '지층 두 판(튜토리얼 + 오늘) ' + d.secs.toFixed(0) + '초 + ' + d2.secs.toFixed(0) + '초');
  const pd = await playPod(p);
  ok(await p.eval(`!!document.querySelector('.szf-bd-layer')`), '포드를 닫아도 시트는 그대로 있다');
  const rv = await playRover(p);
  await p.sleep(400);
  await shot(p, '12.5-sheet-all-done');
  const cs = await J(p, `JSON.stringify(SZF.opBoard._state().cards.map(function(c){return c.play+':'+c.st+':'+(c.fresh?'F':'-');}))`);
  note('카드: ' + cs.join(' '));
  await sheetClose(p);
  ok((await badge(p)) === '0' || (await p.eval(`document.querySelector('.szf-op-a.board .dt').textContent`)) === '', '세 놀이가 끝나자 배지가 0(숫자 없음)이다');
  const total = (Date.now() - T0) / 1000;
  console.log('  ##  세 놀이 합쳐 걸린 시간 ' + total.toFixed(0) + '초 (지층 ' + (d.secs + d2.secs).toFixed(0) + ' · 포드 ' + pd.secs.toFixed(0) + ' · 탐사차 ' + rv.secs.toFixed(0) + ')');
  const b1 = await bsOf(p), res1 = await J(p, `JSON.stringify(SZF.save.get().res)`);
  ok(b1.tut === b0.tut, '세 놀이를 해도 bs.tut 불변');
  const today = Math.floor((await p.eval(`SZF.now()`)) / 86400000);
  ok(((b1.kit | 0) - (b0.kit | 0)) <= 1, '세 놀이로 늘어난 키트는 최대 1개 (' + b0.kit + ' → ' + b1.kit + ')');
  ok((b1.pk_d | 0) === 0 || b1.pk_d === today, '하루 키트 문 pk_d 는 오늘 날짜이거나 안 열림 (' + b1.pk_d + ' / 오늘 ' + today + ')');
  /* 보상 상한 — 논리 파일이 런타임에 내놓는 표에서 계산한다(숫자를 여기 박지 않는다). 지층 두 판(튜토리얼 + 오늘) · 포드 한 번 · 탐사차 한 번 */
  const mx = await J(p, `(function(){
    var D=SZFO.daily.TABLE, P=SZFO.pod.TABLE.eco, R=SZFO.rover.TABLE, env=SZF.econ.outpostEnv(SZF.now()).m01, lv=env.lv|0||1, sec=env.sec|0||1;
    var bon=0; for(var k in D.tiers){ bon=Math.max(bon, D.tiers[k].bonus|0); }
    var dayAly=D.reward.s3+bon+D.reward.kitAly, dayDat=D.reward.dat3|0;
    var mul=Math.max.apply(null,P.mul);
    var podAly=Math.floor(Math.max(P.alyBase+P.alyLv*lv, P.prpBase+P.prpLv*lv)*mul)+P.kitToAly, podPrp=Math.floor((P.prpBase+P.prpLv*lv)*mul), podDat=Math.max.apply(null,P.datG);
    var rs=R[sec]; var rvAly=(rs.aly|0)+(R.kitToAly|0), rvPrp=rs.prp|0;
    return JSON.stringify({aly:D.reward.tut+dayAly+podAly+rvAly, prp:podPrp+rvPrp, dat:dayDat+podDat+1, parts:{tut:D.reward.tut, dayAly:dayAly, podAly:podAly, rvAly:rvAly, podPrp:podPrp, rvPrp:rvPrp}});})()`);
  const dAly = res1.aly - res0.aly, dPrp = res1.prp - res0.prp, dDat = res1.dat - res0.dat, dKit = (b1.kit | 0) - (b0.kit | 0);
  console.log('  ##  실제 늘어난 양 — 합금 +' + dAly + ' (상한 ' + mx.aly + ') · 추진제 +' + dPrp + ' (상한 ' + mx.prp + ') · 자료 +' + dDat + ' (상한 5) · 키트 +' + dKit + ' (상한 1)  [' + JSON.stringify(mx.parts) + ']');
  ok(dAly >= 0 && dPrp >= 0 && dDat >= 0, '자원이 깎이지 않았다');
  ok(dAly <= mx.aly, '합금 증가가 표에서 계산한 상한 이하다 (' + dAly + ' ≤ ' + mx.aly + ')');
  ok(dPrp <= mx.prp, '추진제 증가가 표에서 계산한 상한 이하다 (' + dPrp + ' ≤ ' + mx.prp + ')');
  ok(dDat <= 5, '자료 증가가 5 이하다 (' + dDat + ')');
  ok(dKit <= 1, '키트 증가가 1 이하다 (' + dKit + ')');
  const todayN = Math.floor((await p.eval(`SZF.now()`)) / 86400000);
  ok(b1.rv_f === todayN, '탐사차 오늘 판 날짜 rv_f 가 오늘 날짜다 (' + b1.rv_f + ' / ' + todayN + ') · 슬롯 ' + [b1.rv_0, b1.rv_1, b1.rv_2].join(','));
}

/* ───────── 12.6 ───────── */
/* 일회용 준비: 첫 개척지(m01) · 패널 둘 · 연결관 · 거주 · 온실이 이미 지어졌고 씨앗만 안 심은 새 사람(bs.tut = 비트 1·2·4·8) */
const NEWBIE = (lang) => { const s = SAVE(lang); const old = NOW() - 600e3; s.col = [{ id: 'm01', b: 'ice', lv: 1 }];
  s.bs = { v: 1, kit: 1, kc: 0, gift: 1, nb: 0, fk: 0, hv: 0, hvk: 0, ar: 0, tut: 15,
    b: { m01: { t: old, n: 1, su: 0, vg: 1, w: 0, f: 0, tun: 0, tq: 0, sv: 0, acc: { prp: 0, aly: 0, dat: 0 },
      m: [['so', 2, 5, old, 0], ['so', 4, 4, old, 0], ['tu', 4, 5, 0, 0], ['tu', 3, 5, 0, 0], ['ha', 1, 6, old, 0], ['gh', 1, 5, old, 0, 0, 0, 0, 0, 0, 0]] } } };
  return s; };
async function openNewbie(p, o) {
  o = o || {};
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 2200, clear: true, storage: { lp_stat_me: '1', szf_save: o.save || NEWBIE(o.lang) } });
  await pin(p);
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000);
  await p.sleep(1400);
}
async function t126(p) {
  await openNewbie(p);
  const b0 = await bsOf(p);
  ok((b0.tut & 16) === 0 && (b0.tut & 15) === 15, '첫 씨앗 전(비트 16 꺼짐): tut ' + b0.tut);
  const hid = await p.eval(`(function(){var e=document.querySelector('.szf-op-a.board'); return !e || e.hidden || getComputedStyle(e).display==='none';})()`);
  ok(hid, '비트 16 전에는 작전판 단추가 안 보인다');
  ok(await p.eval(`(function(){var c=document.querySelectorAll('.szf-op-cue'); return [].every.call(c,function(e){return e.hidden;});})()`), '장식 신호(비콘·탐사차)도 숨어 있다');
  await shot(p, '12.6-a-before-seed');
  /* 온실 → 말풍선 → 농사 → 첫 빈 트레이(진짜 터치) */
  await tapCell(p, 1, 5, '온실 칸'); await p.sleep(600);
  await tapSel(p, '.szf-op-bub .bt.farm', '말풍선 농사 단추'); await p.sleep(900);
  await tapSel(p, '.szf-hs .fm-s', '첫 빈 트레이'); await p.sleep(1000);
  const closeX = await rect(p, '.szf-hs .hs-x');
  if (closeX) { await tapSel(p, '.szf-hs .hs-x', '온실 닫기'); await p.sleep(700); }
  const b1 = await bsOf(p);
  ok((b1.tut & 16) === 16, '첫 씨앗 — 비트 16 이 켜졌다 (tut ' + b1.tut + ')');
  await p.waitFor(`(function(){var e=document.querySelector('.szf-op-a.board'); return e && !e.hidden && getComputedStyle(e).display!=='none';})()`, 4000);
  ok(true, '첫 씨앗을 심자 작전판 단추가 나타났다');
  await p.sleep(1600);
  ok(!(await p.eval(`document.querySelector('.szf-op-a.board').classList.contains('ring')`)), '조용히 나타났다(맥박 고리 없음 — 비트 1024 전)');
  ok((await badge(p)) === '3', '배지 3');
  ok(!(await p.eval(`sessionStorage.getItem('szf_bd_seen')`)), '맥박 표시가 안 남았다');
  await shot(p, '12.6-b-after-seed');
  /* 손가락 안내는 계속 다음 대상을 가리키고, 작전판 단추에 가려지지 않는다 */
  const tf = await J(p, `(function(){var f=document.querySelector('.szf-op-tf'); var a=document.querySelector('.szf-op .is-tut'); var b=document.querySelector('.szf-op-a.board').getBoundingClientRect(); var out={finger:!!f&&!f.hidden, lit:a?a.className:null, ov:false, litOv:false};
    function ov(r){ return Math.min(r.right,b.right)-Math.max(r.left,b.left)>1 && Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1; }
    if(f&&!f.hidden) out.ov=ov(f.getBoundingClientRect());
    if(a) out.litOv=ov(a.getBoundingClientRect());
    return JSON.stringify(out); })()`);
  note('손가락 안내: ' + JSON.stringify(tf));
  ok(tf.finger && tf.lit, '손가락 유령이 다음 대상(지층 분석)을 계속 가리킨다');
  ok(!tf.ov && !tf.litOv, '손가락·비춰진 단추가 작전판 단추와 겹치지 않는다');
  const sv = await rect(p, '.szf-op-a.survey');
  ok(sv && !sv.hid && (await p.eval(HIT('.szf-op-a.survey', 0))) === 'ok', '지층 분석 단추가 작전판에 가려지지 않고 눌린다');
  await actAudit(p, '새 사람 첫 씨앗 뒤');
  /* 작전판의 놀이를 해도 안내는 하던 자리에서 이어진다 */
  const tutB = (await bsOf(p)).tut;
  await sheetOpen(p);
  await tapSel(p, '.szf-bd-card[data-play="daily"]', '지층 카드');
  await p.waitFor(`SZF.opDaily.isOpen() && document.querySelector('.szf-hs-dy .dy-c')`, 8000); await p.sleep(600);
  await tapSel(p, '.szf-hs-dy .hs-x', '지층 닫기(판 도중 ✕)'); await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(400);
  await sheetClose(p);
  ok((await bsOf(p)).tut === tutB, '놀이를 열었다 닫아도 bs.tut 불변');
  ok(await p.eval(`!!document.querySelector('.szf-op .is-tut')`), '닫으면 손가락 안내가 하던 자리에서 이어진다');
}

/* ───────── 12.7 ───────── */
async function t127(p) {
  /* (a) 비트 1024 가 이미 켜진 사람이 새 세션에서 개척지를 처음 연다 → 한 번 맥박 */
  const s = SAVE('ko'); s.bs = { v: 1, kit: 0, kc: 0, gift: 1, nb: 0, fk: 0, hv: 0, hvk: 0, ar: 0, tut: 2047,
    b: { m01: { t: NOW() - 3600e3, n: 1, su: 0, vg: 1, w: 0, f: 0, tun: 0, tq: 0, sv: 0, acc: { prp: 0, aly: 0, dat: 0 }, m: [['so', 2, 5, NOW() - 3600e3, 0]] } } };
  s.col = [{ id: 'm01', b: 'ice', lv: 1 }];
  await openNewbie(p, { save: s });
  await p.waitFor(`document.querySelector('.szf-op-a.board').classList.contains('ring')`, 4000);
  ok(true, '비트 1024 뒤 새 세션의 첫 개척지: 단추가 한 번 맥박한다');
  ok((await p.eval(`sessionStorage.getItem('szf_bd_seen')`)) === '1', 'szf_bd_seen 이 켜졌다');
  await shot(p, '12.7-a-pulse');
  await p.sleep(3200);
  ok(!(await p.eval(`document.querySelector('.szf-op-a.board').classList.contains('ring')`)), '고리는 2.6초 뒤 사라진다');
  /* 닫고 다시 열어도 같은 세션에서는 다시 안 뛴다 */
  await p.eval(`SZF.outpost.close()`); await p.sleep(800);
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 6000); await p.sleep(1600);
  ok(!(await p.eval(`document.querySelector('.szf-op-a.board').classList.contains('ring')`)), '같은 세션에서 다시 열어도 또 뛰지 않는다');
  /* (b) 건너뛰기를 진짜 터치로 누르면 즉시 나타나고 한 번 맥박 */
  const n = SAVE('ko'); n.col = [{ id: 'm01', b: 'ice', lv: 1 }];
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 2200, clear: true, storage: { lp_stat_me: '1', szf_save: n } });
  await pin(p);
  await p.eval(`SZF.outpost.open('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000); await p.sleep(1500);
  ok(await p.eval(`(function(){var e=document.querySelector('.szf-op-a.board'); return !e || e.hidden || getComputedStyle(e).display==='none';})()`), '건너뛰기 전에는 작전판 단추가 안 보인다');
  await tapSel(p, '.szf-op-skip', '건너뛰기');
  await p.waitFor(`(function(){var e=document.querySelector('.szf-op-a.board'); return e && !e.hidden && getComputedStyle(e).display!=='none';})()`, 4000);
  ok(true, '건너뛰기를 누르자 작전판 단추가 즉시 나타났다');
  await p.waitFor(`document.querySelector('.szf-op-a.board').classList.contains('ring')`, 4000);
  ok(true, '그리고 한 번 맥박한다');
  await shot(p, '12.7-b-skip-pulse');
  const b = await bsOf(p);
  ok((b.tut & 1024) === 1024 && (b.tut & 16) === 16, '건너뛰면 비트가 모두 켜진다 (tut ' + b.tut + ')');
}

/* ───────── 12.8 ───────── */
async function t128(p) {
  const now = NOW(), ID = 'm23';
  const one = { s: 1, b: 30000, t: 2, f: 0 };
  const sv = { v: 2, rev: 1, created: now - 86400e3, upd: now, lastSeen: now, res: { prp: 50, aly: 900, dat: 60 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 5 }, mis: { m01: one, m19: one, m23: one }, col: [{ id: ID, b: 'ice', lv: 2 }], claim: now, set: { lang: 'ko' } };
  await p.open('/games/frontier/?dev=map', { w: 360, h: 640, dpr: 2, settle: 2200, clear: true, storage: { lp_stat_me: '1', szf_save: sv } });
  await pin(p);
  ok(await p.eval(`SZF.save.get().col.length === 1`), '저장에 어두운 곳(' + ID + ') 하나뿐');
  await p.eval(`SZF.outpost.open(${JSON.stringify(ID)})`);
  await p.waitFor(`!!document.querySelector('.szf-op-c.is-open')`, 9000); await p.sleep(1500);
  const b0 = await bsOf(p);
  ok(b0 && (b0.tut & 16) === 0, '비트 16 꺼짐 (tut ' + b0.tut + ')');
  ok(await p.eval(`(function(){var e=document.querySelector('.szf-op-a.board'); return !e || e.hidden || getComputedStyle(e).display==='none';})()`), '어두운 곳을 먼저 열면 비트 16 전에는 작전판이 안 보인다');
  ok(!(await p.eval(`!!document.querySelector('.szf-op .is-tut')`)), '손가락 안내도 없다');
  await shot(p, '12.8-a-dark-open');
  /* 일회용 준비: 첫 씨앗을 심은 것으로(비트 16) — 먼 곳에서 온실 농사까지 하는 것은 outpost.steps 8번이 본다 */
  await p.eval(`SZF.save.commit(function(x){ x.bs.tut = (x.bs.tut|0) | 16; })`);
  await p.waitFor(`(function(){var e=document.querySelector('.szf-op-a.board'); return e && !e.hidden && getComputedStyle(e).display!=='none';})()`, 4000);
  ok(true, '비트 16 이 켜지자 작전판 단추가 나타난다');
  const tut1 = (await bsOf(p)).tut;
  ok(!(await p.eval(`document.querySelector('.szf-op-a.board').classList.contains('ring')`)), '조용히 나타난다');
  await sheetOpen(p);
  await shot(p, '12.8-b-sheet');
  const r = await playDaily(p);
  await p.sleep(300);
  ok((await bsOf(p)).tut === tut1, '어두운 곳에서 놀이(' + r.mode + ')를 해도 bs.tut 불변');
  await sheetClose(p);
  ok(!(await p.eval(`!!document.querySelector('.szf-op .is-tut')`)), '닫아도 안내가 새로 생기지 않는다(어두운 곳)');
  /* 달을 열면(안내는 햇빛 곳에서만) — 비트가 닳지 않았다 */
  await p.eval(`SZF.save.commit(function(x){ if(!x.col.some(function(c){return c.id==='m01';})) x.col.push({id:'m01',b:'ice',lv:1}); })`);
}

/* ───────── 12.9 ───────── */
/* 작업 바 단추가 가장 많은 상태(지층·햇빛·수확·작전판 + 수령 / 되돌리기 칩)를 흔한 폰 폭에서 본다. 겹침·밖으로 나감·수령 글자 잘림·44px */
async function t129(p) {
  const sizes = [[360, 640], [375, 667], [390, 844]];
  const mods = [['so', 2, 5, 0, 0], ['gh', 1, 5, 0, 0, 0, 0, 0, 0, 0, 0]];
  for (const sz of sizes) {
    const W = sz[0], H = sz[1], tag = W + 'x' + H;
    await boot(p, W, H, { tut: 2047, mods });
    const vis = await J(p, `JSON.stringify({sv:!document.querySelector('.szf-op-a.survey').hidden, so:!document.querySelector('.szf-op-a.solar').hidden, hv:!document.querySelector('.szf-op-a.harvest').hidden, bd:!document.querySelector('.szf-op-a.board').hidden, on:document.querySelector('.szf-op').classList.contains('bd-on')})`);
    ok(vis.sv && vis.so && vis.hv && vis.bd, tag + ': 지층·햇빛·수확·작전판 단추가 모두 보인다 (' + JSON.stringify(vis) + ')');
    ok(vis.on, tag + ': 작전판이 보이면 루트에 bd-on 이 있다');
    const barOk = async (label) => {
      const a = await actAudit(p, tag + ' ' + label);
      const bar = await J(p, `(function(){var r=document.querySelector('.szf-op-act').getBoundingClientRect(); return JSON.stringify({l:r.left,r:r.right,sw:document.querySelector('.szf-op-act').scrollWidth,cw:document.querySelector('.szf-op-act').clientWidth});})()`);
      ok(bar.sw <= bar.cw + 1, tag + ' ' + label + ': 작업 바 밖으로 넘치지 않는다 (scroll ' + bar.sw + ' / ' + bar.cw + ')');
      a.bt.forEach(b => { if (!/^stock/.test(b.n)) ok(b.w >= 44 - 0.5 && b.h >= 44 - 0.5, tag + ' ' + label + ': ' + b.n + ' 가 44px 이상'); });
      const col = a.bt.filter(b => /collect/.test(b.n))[0];
      if (col) ok(col.sw <= col.cw + 1, tag + ' ' + label + ': 수령 글자가 잘리지 않는다 (scroll ' + col.sw + ' / ' + col.cw + ', ' + Math.round(col.w) + 'px)');
      const kids = await J(p, `(function(){var c=document.querySelector('.szf-op-a.collect'); if(!c||c.offsetWidth===0) return JSON.stringify({n:0}); var cr=c.getBoundingClientRect(), bad=0; [].forEach.call(c.querySelectorAll('.cs span'),function(s){ if(getComputedStyle(s).display==='none') return; var r=s.getBoundingClientRect(); if(r.left<cr.left-0.5||r.right>cr.right+0.5) bad++; }); return JSON.stringify({n:1,bad:bad});})()`);
      if (kids.n) ok(kids.bad === 0, tag + ' ' + label + ': 수령의 자원 숫자가 알약 안에 있다');
      return a;
    };
    await barOk('대기');
    await shot(p, '12.9-' + tag + '-wait');
    await p.eval(`SZF.save.commit(function(x){ x.claim = SZF.now() - 6*3600e3; })`);
    await p.waitFor(`document.querySelector('.szf-op-a.collect').classList.contains('ready')`, 6000); await p.sleep(400);
    await barOk('수령 준비');
    await shot(p, '12.9-' + tag + '-ready');
    /* 되돌리기 칩 — 패널을 하나 놓으면 4초간 수령 자리에 뜬다 */
    await tapSel(p, '.szf-op-c[data-x="4"][data-y="4"]', '빈 칸 (4,4)'); await p.sleep(400);
    await tapSel(p, '.szf-op-card[data-id="sol"]', '패널 카드'); await p.sleep(450);
    await tapSel(p, '.szf-op-cok', '✓ 단추'); await p.sleep(500);
    ok(await p.eval(`!document.querySelector('.szf-op-undo').hidden`), tag + ': 되돌리기 칩이 떴다');
    await barOk('되돌리기 칩');
    const u = await rect(p, '.szf-op-undo'), bd = await rect(p, '.szf-op-a.board');
    ok(u.x >= bd.x + bd.w - 0.5 && u.x + u.w <= W + 0.5 && u.w >= 60, tag + ': 되돌리기 칩이 작전판 단추 뒤 화면 안에 있다 (' + Math.round(u.w) + 'px)');
    await shot(p, '12.9-' + tag + '-undo');
    await p.sleep(4200);
  }
}

/* ───────── 12.10 ~ 12.15 : 언어별 글자 넘침 ───────── */
const TEXT_AUDIT = (lang) => `(function(){
  var roots=[].slice.call(document.querySelectorAll('.szf-bd-layer, .szf-hs-dy, .szf-hs-pd, .szf-hs-rv, .szf-op-act')), bad=[], ell=[], vw=innerWidth, n=0;
  function shown(e, stop){ for(var a=e; a && a!==stop; a=a.parentElement){ var c=getComputedStyle(a); if(a.hidden||c.display==='none'||c.visibility==='hidden'||+c.opacity<0.05) return false; } return true; }
  roots.forEach(function(root){
    if(!shown(root, document.documentElement)) return;
    var w=document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), t;
    while((t=w.nextNode())){
      var s=t.nodeValue.replace(/[ \\t\\n\\r]+/g,' ').trim(); if(!s) continue;
      var e=t.parentElement; if(!e || !shown(e, root.parentElement)) continue;
      var rg=document.createRange(); rg.selectNodeContents(t); var rr=rg.getBoundingClientRect(); if(rr.width<1||rr.height<1) continue;
      n++;
      var who='['+s.slice(0,28)+'] '+(e.tagName.toLowerCase())+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ').slice(0,2).join('.'):'');
      if(${JSON.stringify(lang)}!=='ko' && /[\uac00-\ud7a3]/.test(s)) bad.push('한글이 샜다: '+who);
      if(rr.left<-0.5||rr.right>vw+0.5) bad.push('화면 밖: '+who+' '+Math.round(rr.left)+'..'+Math.round(rr.right));
      var fs=parseFloat(getComputedStyle(e).fontSize)||12, r0=rg.getClientRects()[0], lh=(r0&&r0.height)||rr.height, tolY=Math.max(2, (lh-fs*0.8)/2+1), abs=false;   /* 글자 줄 상자(약 1.2~1.5em)의 위아래 빈 곳은 글자가 아니다 — 글자 몸통(약 0.8em)이 깎일 때만 잘림 */
      for(var b=e; b && b!==root.parentElement; b=b.parentElement){
        var cs=getComputedStyle(b), clipX=cs.overflowX!=='visible', clipY=cs.overflowY!=='visible', btn=b.tagName==='BUTTON';
        var wasAbs=abs;                                             /* 이 상자 '안쪽'에 일부러 띄워 놓은 것(NEW 딱지 등)이 있었나 — 상자 자신은 세지 않는다 */
        if(/absolute|fixed/.test(cs.position)) abs=true;
        if(cs.maxWidth!=='none' && !clipX && !btn && !wasAbs){              /* 폭을 묶어 둔 상자(max-width)인데 자르지도 않는다 — 글자가 옆으로 삐져나와 이웃을 덮는 자리 */
          var cr=b.getBoundingClientRect();
          if(rr.left<cr.left-1.5||rr.right>cr.right+1.5) bad.push('상자보다 넓다: '+who+' 글자 '+Math.round(rr.left)+'..'+Math.round(rr.right)+' 상자 '+Math.round(cr.left)+'..'+Math.round(cr.right)+' ('+(b.className&&typeof b.className==='string'?b.className.split(' ')[0]:b.tagName)+')');
        }
        if(!(clipX||clipY||btn)) continue;
        var br=b.getBoundingClientRect(), scr=/auto|scroll/.test(cs.overflowX+cs.overflowY);
        var outX=rr.left<br.left-1.5||rr.right>br.right+1.5, outY=rr.top<br.top-tolY||rr.bottom>br.bottom+tolY;
        if(btn && !(clipX||clipY) && wasAbs){ continue; }           /* 단추 모서리에 걸쳐 띄운 딱지는 '단추 밖' 이 아니다(화면 밖 검사는 위에서 따로 한다) */
        if((outX&&(clipX||btn)) || (outY&&(clipY||btn))){
          if(scr){ /* 스크롤 상자 안의 글자는 밀어서 본다 */ }
          else if(outX&&clipX&&cs.textOverflow==='ellipsis') ell.push(who);
          else bad.push((clipX||clipY?'잘림':'단추 밖')+': '+who+' 글자 '+Math.round(rr.left)+'..'+Math.round(rr.right)+'×'+Math.round(rr.top)+'..'+Math.round(rr.bottom)+' 상자 '+Math.round(br.left)+'..'+Math.round(br.right)+'×'+Math.round(br.top)+'..'+Math.round(br.bottom));
        }
        if(clipX||clipY) break;
      }
    }
  });
  return JSON.stringify({bad:bad, ell:ell, n:n});
})()`;
const tLang = (lang) => async function (p) {
  const seen = { bad: [], ell: [], n: 0, at: 0, drill: null };
  HOOK = async (pp, name) => {
    /* 포드 결과의 두 단추: 글자가 더 길어져도 둘째가 아래로 내려가고 카드 밖으로 나가지 않는다(긴 낱말을 잠깐 넣어 본다) */
    if (name === '12-pod-result' && !seen.drill) seen.drill = await J(pp, `(function(){var row=document.querySelector('.szf-hs-pd .pd-rrow'); if(!row||row.children.length<2) return JSON.stringify({skip:1}); var lb=row.children[0].querySelector('.lb'); if(!lb) return JSON.stringify({skip:2}); var old=lb.textContent; lb.textContent='XXXXXXXXXXXXXXXX'; var card=row.closest('.pd-card').getBoundingClientRect(), a=row.children[0].getBoundingClientRect(), b=row.children[1].getBoundingClientRect(); var r={wrapped:b.top>a.top+10, inCard:a.left>=card.left-1&&a.right<=card.right+1&&b.left>=card.left-1&&b.right<=card.right+1, a:Math.round(a.width), b:Math.round(b.width), card:Math.round(card.width)}; lb.textContent=old; return JSON.stringify(r);})()`);
    const a = await J(pp, TEXT_AUDIT(lang));
    seen.n += a.n; seen.at++;
    a.bad.forEach(b => { const m = name + ' · ' + b; if (seen.bad.indexOf(m) < 0) seen.bad.push(m); });
    a.ell.forEach(b => { const m = name + ' · ' + b; if (seen.ell.indexOf(m) < 0) seen.ell.push(m); });
  };
  HOOK.tag = '12.L-' + lang;
  try {
    await boot(p, 320, 568, { tut: OPENED, lang });
    ok((await p.eval(`SZF.lang`)) === lang, '언어가 ' + lang + ' 이다');
    await shot(p, 'a-bar');
    await sheetOpen(p); await shot(p, 'b-sheet-fresh');
    await playDaily(p);                       /* 튜토리얼 판 */
    await playDaily(p);                       /* 오늘 판 */
    /* 받은 날 다시 열면 연습판 — '오늘 완료' 칩과 연습 꼬리표가 320px 에 들어가는지(긴 언어에서 잘리던 자리) */
    await tapSel(p, '.szf-bd-card[data-play="daily"]', '지층 카드(연습)');
    await p.waitFor(`(function(){var s=SZF.opDaily.isOpen()&&SZF.opDaily._state(); return s&&s.ready&&document.querySelector('.szf-hs-dy .dy-c');})()`, 8000);
    await p.sleep(450);
    ok((await J(p, `JSON.stringify(SZF.opDaily._state())`)).mode === 'practice', lang + ': 받은 날 다시 열면 연습판이다');
    await shot(p, '12-daily-practice');
    await tapSel(p, '.szf-hs-dy .dy-xw button', '지층 닫기(머리 ×)');
    await p.waitFor(`!SZF.opDaily.isOpen()`, 3000); await p.sleep(500);
    await playPod(p);
    await playRover(p);
    await p.sleep(400); await shot(p, 'z-sheet-done');
    await sheetClose(p);
    await shot(p, 'z-bar-after');
  } finally { HOOK = null; }
  note(lang + ': 잰 자리 ' + seen.at + '곳 · 글자 ' + seen.n + '개');
  seen.ell.forEach(m => console.log('  !!  말줄임표(글자가 잘려 … 로 보인다): ' + m));
  seen.bad.forEach(m => console.log('  !!  ' + m));
  ok(seen.at >= 10 && seen.n >= 80, lang + ': 충분히 쟀다 (' + seen.at + '곳, 글자 ' + seen.n + '개)');
  ok(seen.bad.length === 0, lang + ': 320px 에서 보이는 글자가 화면·단추·상자 밖으로 나가지 않고 한글이 새지 않는다 (' + seen.bad.length + '건)');
  ok(seen.ell.length === 0, lang + ': 320px 에서 말줄임표로 잘린 글자가 없다 (' + seen.ell.length + '건)');
  ok(!!seen.drill && (seen.drill.skip || (seen.drill.wrapped && seen.drill.inCard)), lang + ': 포드 결과 단추는 글자가 길어지면 둘째가 아래로 내려가고 카드 안에 남는다 (' + JSON.stringify(seen.drill) + ')');
  ok(!(await p.eval(`document.documentElement.scrollWidth > innerWidth + 1`)), lang + ': 가로로 넘치지 않는다');
};

export default async function (p) {
  let ran = 0;
  const run = async (n, title, f) => { if (want(n)) { ran++; console.log('· ' + n + ' ' + title); await f(p); } };
  await run('12.1', '360×640 작전판 단추·시트·카드', t121);
  await run('12.2', '320×568 작업 바 압축·시트', t122);
  await run('12.3', '지층 튜토리얼 → 오늘 판 (작전판 · 진짜 터치)', t123);
  await run('12.4', '포드 연습 비행', t124);
  await run('12.5', '세 놀이 연달아', t125);
  await run('12.6', '완전히 새 사람 · 첫 씨앗', t126);
  await run('12.7', '비트 1024 · 건너뛰기 맥박', t127);
  await run('12.8', '어두운 곳 먼저', t128);
  await run('12.9', '작업 바 폭 360·375·390 — 단추 겹침·수령 글자', t129);
  const LG = ['ja', 'zh', 'es', 'pt', 'en', 'ko'];
  for (let i = 0; i < LG.length; i++) await run('12.' + (10 + i), '320×568 ' + LG[i] + ' — 세 놀이 글자 넘침', tLang(LG[i]));
  if (ran === 0) throw new Error('작전판 검사 실패: ONLY=' + ONLY + ' 에 맞는 묶음이 없다(12.1 ~ 12.15)');
  if (p.errors && p.errors.length) { console.log('  페이지 오류: ' + JSON.stringify(p.errors.slice(0, 5))); throw new Error('작전판 검사 실패: 페이지 오류 ' + p.errors.length + '건'); }
  console.log('작전판 검사 통과 (ONLY=' + (ONLY || '전체') + ', 묶음 ' + ran + '개)');
}
