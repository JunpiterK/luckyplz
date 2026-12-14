/* 은하 개척 — 느린 회선에서 미션 비행이 열리는가 (2026-12-15).

     ONLY=16.1 SHOTS=<폴더> node scripts/frontier/shot.mjs scripts/frontier/flight-wait.steps.mjs

   사고: 허브는 비행 창을 만든 때부터 8초 안에 준비 신호(szf:ready)가 안 오면 창을 닫고 '다시?' 를 물었다. 그런데 준비 신호는
   비행 페이지(2MB)를 **다 받은 뒤**에야 온다 — 회선이 느리면 받는 도중에 닫혔고, 다시 눌러도 처음부터 다시 받아 같은 일이 되풀이됐다
   (배포 뒤 실사이트 검사에서 이 PC 회선이 잠깐 느려졌을 때 첫 미션이 안 열렸다).
   지금: 받는 동안은 60초까지 · 다 받은 뒤 8초 · 5초가 넘으면 '불러오는 중' 한 줄과 뒤로 단추.

   비행을 띄우는 법: 16.1·16.5 는 처음 온 사람 화면의 단추를 눌러서(DOM click), 16.2 는 목적지 시트의 출격 단추를 진짜 터치로,
   나머지는 SZF.flight.launch 로 바로. 안내·확인 창의 단추는 전부 진짜 터치·마우스로 누른다(elementFromPoint 로 눌리는 자리인지도 본다).
   16.3·16.4·16.6~16.15 는 SZF.flight._t 로 기다리는 시간을 줄여 쓴다. 16.5 는 PC 가 한가할 때 돌린다(바쁘면 5초를 넘겨 안내가 뜬다 — 그건 옳은 동작이다).

   묶음(한 번에 하나 — ONLY 는 꼭 준다. 없는 번호·'16' 만 주면 실패한다. 다 돌리면 8분쯤이라 shot.mjs 의 5분 상한을 넘는다):
     16.1  진짜 속도 제한(약 110KB/초) · 처음 온 사람 흐름 그대로 m01 — 8초를 넘겨도 닫히지 않고 열린다, 5초쯤 안내가 뜬다
     16.2  받는 중에 '뒤로' 를 진짜 터치로 — 지도로 돌아오고, 묻는 창 없음, 저장 그대로, 다시 출격하면 열린다
     16.3  받는 한도를 넘기면(검사용 4초) '출격 준비가 늦어요' → '다시' 를 누르면 열린다
     16.4  다 받았는데 준비 신호가 없으면(빈 문서) 받은 뒤 한도(검사용 2.5초)에 묻는다 — 60초를 기다리지 않는다
     16.5  빠른 회선: 안내가 한 번도 뜨지 않고 그대로 열린다(첫 5분은 그대로)
     16.6.1~5  화면 크기(320×568 · 390×844 · 844×390 · 740×360 · PC 1280×800): 안내·단추가 화면 안, 겹침·잘림 없음, 눌린다
     16.7~16.12  언어별(ja·zh·es·pt·en·ko) 320px: 글자가 넘치지 않는다
     16.13  차분 모드(움직임 줄이기): 안내가 바로 보이고 눌린다
     16.14  받는 동안 23초가 지나도 장면 덮개가 남아 있다(옛 덮개 안전장치 20초에 걷히면 잠긴 지도 위에 고리만 남았다)
     16.15  작은 화면(320px · es)에서 '다시?' 창의 단추를 개척지 안내 줄이 덮지 않는다(옛 층 값이 시트 위였다) */
import { full } from './social-shot-lib.mjs';

const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';
/* 16.1 의 속도 제한(KB/초). 로컬 서버는 압축 없이 2MB 를 주므로 110 이면 넉넉히 8초를 넘긴다. 실제 사이트는 압축(약 0.7MB)이라 KB=60 으로 돌린다 */
const KB = +process.env.KB || 110;
const ok = (c, msg) => { if (!c) throw new Error('비행 대기 검사 실패: ' + msg); console.log('  ok  ' + msg); };
const note = (m) => console.log('  ·   ' + m);
const shot = async (p, name) => { if (SHOTS) await p.shot(SHOTS + '/' + name + '.png'); };
const J = async (p, js) => JSON.parse(await p.eval(js));
const IF = (js) => `(function(){var f=document.querySelector('iframe.szf-fl-ifr'); if(!f) return false; var w=f.contentWindow; try{ return w.eval(${JSON.stringify(js)}) === true; }catch(e){ return false; } })()`;
const HAS_IFR = `!!document.querySelector('iframe.szf-fl-ifr')`;
const RUNNING = IF('running === true && !!(window.SZMIS && SZMIS.state()) && !SZMIS.state().ended');

/* 페이지 안 기록기: 묻는 창이 뜬 때 · 안내가 뜬 때 · 비행 창이 생긴 때 */
const SPY = `(function(){ if(window.__fw) return 1; window.__fw={cf:[],hint:0,t0:0,tHint:0,tCf:0,tGone:0,tReady:0};
  window.addEventListener('message', function(e){ if(e.origin===location.origin && e.data && e.data.t==='szf:ready' && !__fw.tReady) __fw.tReady=performance.now(); });
  var c=SZF.ui.confirm; SZF.ui.confirm=function(o){ __fw.cf.push(o&&o.title); __fw.tCf=performance.now(); return c.apply(this,arguments); };
  var had=false;
  var mo=new MutationObserver(function(){
    var f=!!document.querySelector('iframe.szf-fl-ifr');
    if(f && !had){ had=true; __fw.t0=performance.now(); __fw.tHint=0; __fw.tGone=0; __fw.tReady=0; }
    if(!f && had){ had=false; __fw.tGone=performance.now(); }
    if(document.querySelector('.szf-fl-wait') && !__fw.tHint){ __fw.hint++; __fw.tHint=performance.now(); }
  });
  mo.observe(document.body,{childList:true,subtree:true}); return 1; })()`;
const FW = (p) => J(p, `JSON.stringify(window.__fw)`);
const WAITBOX = `(function(){ var w=document.querySelector('.szf-fl-wait'); if(!w) return 'null'; var pe=w.querySelector('p'), b=w.querySelector('button'), rg=document.querySelector('.szf-fl-ring');
  function R(e){ if(!e) return null; var r=e.getBoundingClientRect(), c=getComputedStyle(e); return {x:r.left,y:r.top,w:r.width,h:r.height,op:+c.opacity,vis:c.visibility}; }
  var br=b.getBoundingClientRect(), hit=document.elementFromPoint(br.left+br.width/2, br.top+br.height/2), cs=getComputedStyle(pe);
  return JSON.stringify({ vw:innerWidth, vh:innerHeight, txt:pe.textContent, btn:b.textContent, role:pe.getAttribute('role'), p:R(pe), b:R(b), ring:R(rg), wop:+getComputedStyle(w).opacity,
    hit: hit===b || (!!hit && b.contains(hit)), clipped: pe.scrollWidth>pe.clientWidth+1 || b.scrollWidth>b.clientWidth+1,
    lines: Math.round(pe.getBoundingClientRect().height/parseFloat(cs.lineHeight)), fs: parseFloat(cs.fontSize), host: w.parentNode && w.parentNode.id, inert: !!w.closest('[inert]') }); })()`;
const HUBSTATE = `JSON.stringify({ flying: !!SZF.ui.flying, ifr: ${HAS_IFR}, hint: !!document.querySelector('.szf-fl-wait'), ring: !!document.querySelector('.szf-fl-ring'),
  inert: ['szfStage','szfView','szfTop','szfTabs'].map(function(i){ var e=document.getElementById(i); return e ? (e.hasAttribute('inert')?1:0) : -1; }),
  flightHidden: document.getElementById('szfFlight').hidden, dlg: !!document.querySelector('.szf-layer.dlg'), fly: !!document.querySelector('.szf-wide.fly, .fly') })`;
const COVER = `(function(){ var c=document.querySelector('.szf-st-cover'); return c ? +getComputedStyle(c).opacity : -1; })()`;
const SAVEKEY = `JSON.stringify([SZF.save.get().mis, SZF.save.get().res, SZF.save.get().stats])`;

/* ── 비행 페이지 요청 붙잡기(CDP Fetch): hold = 그만큼 뒤에 보낸다 · stub = 준비 신호를 안 보내는 빈 문서로 답한다 ── */
let hook = null, fetchWired = false;
const held = [], seenUrls = [];
async function intercept(p, mode) {
  hook = mode;
  if (!fetchWired) {
    fetchWired = true;
    p.on('Fetch.requestPaused', (ev) => {
      const m = hook, id = ev.requestId;
      seenUrls.push(ev.request.url);
      if (!m) { p.cdp('Fetch.continueRequest', { requestId: id }).catch(() => {}); return; }
      if (m.stub) {
        const body = Buffer.from('<!doctype html><meta charset="utf-8"><title>stub</title><body style="background:#02030a">', 'utf8').toString('base64');
        p.cdp('Fetch.fulfillRequest', { requestId: id, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }, { name: 'Cache-Control', value: 'no-store' }], body }).catch(() => {});
        return;
      }
      const h = { id, t: setTimeout(() => { p.cdp('Fetch.continueRequest', { requestId: id }).catch(() => {}); }, m.hold) };
      held.push(h);
    });
  }
  await p.cdp('Fetch.enable', { patterns: [{ urlPattern: '*/games/dodge/*', resourceType: 'Document' }] });
}
async function release(p) {
  hook = null;
  held.splice(0).forEach((x) => { clearTimeout(x.t); p.cdp('Fetch.continueRequest', { requestId: x.id }).catch(() => {}); });
  await p.cdp('Fetch.disable').catch(() => {});
}
/* 진짜 속도 제한(내려받기 KB/초). 0 = 끔 */
async function throttle(p, kb) {
  await p.cdp('Network.enable');
  await p.cdp('Network.emulateNetworkConditions', kb
    ? { offline: false, latency: 120, downloadThroughput: kb * 1024, uploadThroughput: 64 * 1024 }
    : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
}

async function hub(p, o, lang, mut) {
  const sv = full(); sv.set.lang = lang || 'ko'; if (mut) mut(sv);
  await p.open('/games/frontier/?dev=map', Object.assign({ w: 360, h: 640, settle: 2500, clear: true }, o, { storage: { szf_save: sv, lp_stat_me: '1' } }));
  await p.eval(SPY);
}
const launch = (p, id) => p.eval(`void SZF.flight.launch(${JSON.stringify(id || 'm01')})`);
const center = (r) => [r.x + r.w / 2, r.y + r.h / 2];
const inside = (r, v) => !!r && r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= v.vw + 0.5 && r.y + r.h <= v.vh + 0.5;
const apart = (a, b) => !a || !b || a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5;
const ERRS = (p, label) => ok(p.errors.length === 0, label + ': 페이지 예외·console.error 가 없다 (' + p.errors.slice(0, 2).join(' | ').slice(0, 200) + ')');

/* 안내 상자 한 번 재기 + 공통 판정 */
async function box(p, label, lang) {
  await p.waitFor(`!!document.querySelector('.szf-fl-wait')`, 9000);
  await p.sleep(600);                                        /* 나타나는 0.4초를 지나서 잰다 */
  const w = await J(p, WAITBOX);
  ok(w && w.host === 'szfFx' && !w.inert, label + ': 안내가 효과 층에 있고 잠기지 않았다');
  ok(w.wop >= 0.99 && w.p.vis === 'visible' && w.b.vis === 'visible', label + ': 안내가 다 나타났다(진하기 ' + w.wop + ')');
  ok(w.role === 'status', label + ': 읽어 주는 기기에 상태로 알린다');
  ok(inside(w.p, w) && inside(w.b, w), label + ': 글자와 단추가 화면 안에 있다 (글 ' + Math.round(w.p.y) + '~' + Math.round(w.p.y + w.p.h) + ' · 단추 ' + Math.round(w.b.y) + '~' + Math.round(w.b.y + w.b.h) + ' / ' + w.vh + ')');
  ok(!w.clipped && w.lines <= 2, label + ': 글자가 잘리지 않는다 (' + w.lines + '줄 · "' + w.txt + '" · "' + w.btn + '")');
  ok(w.b.h >= 44 && w.b.w >= 44, label + ': 단추가 44px 이상이다 (' + Math.round(w.b.w) + '×' + Math.round(w.b.h) + ')');
  ok(w.fs >= 12, label + ': 글자가 12px 이상이다 (' + w.fs.toFixed(1) + ')');
  ok(apart(w.p, w.b) && apart(w.ring, w.p) && apart(w.ring, w.b), label + ': 고리·글자·단추가 서로 겹치지 않는다');
  ok(w.hit === true, label + ': 단추 한가운데가 실제로 눌리는 자리다');
  if (lang) ok(w.txt === WORDS[lang][0] && w.btn === WORDS[lang][1], label + ': 그 언어의 낱말이다 ("' + w.txt + '" / "' + w.btn + '")');
  return w;
}
const WORDS = {
  ko: ['비행을 불러오는 중…', '뒤로'], en: ['Loading the flight…', 'Back'], ja: ['飛行を読み込み中…', '戻る'],
  zh: ['正在加载飞行…', '返回'], es: ['Cargando el vuelo…', 'Atrás'], pt: ['Carregando o voo…', 'Voltar'],
};
async function backToCalm(p, label) {
  await p.waitFor(`!(${HAS_IFR}) && !SZF.ui.flying`, 5000);
  await p.sleep(900);
  const s = await J(p, HUBSTATE);
  ok(!s.ifr && !s.flying && !s.hint && !s.ring && s.flightHidden, label + ': 비행 창·고리·안내가 다 치워졌다');
  ok(s.inert.every((x) => x !== 1) && !s.dlg, label + ': 허브가 풀렸고(잠김 없음) 묻는 창이 없다');
  return s;
}

/* ═══ 16.1 ═══ */
async function realSlowFirstRun(p) {
  console.log('16.1) 진짜 속도 제한(' + KB + 'KB/초) · 처음 온 사람 · m01');
  await p.open('/games/frontier/', { w: 360, h: 640, settle: 2500, clear: true, storage: { lp_stat_me: '1' } });
  await p.eval(SPY);
  const T = await J(p, `JSON.stringify(SZF.flight._t)`);
  ok(T.load === 60000 && T.after === 8000 && T.hint === 5000, '기다리는 시간: 받는 동안 60초 · 받은 뒤 8초 · 안내 5초');
  await p.click('.szf-fl-go'); await p.sleep(1400);
  await p.click('.szf-wt-go'); await p.sleep(1400);
  await throttle(p, KB);
  const t0 = Date.now();
  await p.click('.szf-wt-go');
  await p.waitFor(HAS_IFR, 15000);
  await p.sleep(2500);
  ok(!(await p.eval(`!!document.querySelector('.szf-fl-wait')`)), '2.5초: 아직 안내가 없다(고리만)');
  await shot(p, '16.1-a-early');
  const w = await box(p, '느린 회선', 'ko');
  await shot(p, '16.1-b-hint');
  let fw = await FW(p);
  const hintAt = (fw.tHint - fw.t0) / 1000;
  ok(hintAt >= 4.5 && hintAt <= 7.5, '안내가 5초쯤 뜬다 (' + hintAt.toFixed(1) + '초)');
  /* 옛 덮개 안전장치(20초)를 지난 때: 아직 받는 중이면 장면 덮개가 그대로 있어야 한다 */
  await p.waitFor(`!(${HAS_IFR}) || ${RUNNING} || (performance.now() - __fw.t0 > 23000)`, 40000);
  if (await p.eval(`${HAS_IFR} && !__fw.tReady`)) {
    ok((await p.eval(COVER)) >= 0.99, '23초: 아직 받는 중 — 장면 덮개가 그대로 있다(지도가 비치지 않는다)');
    await shot(p, '16.1-b2-23s');
  } else note('23초 전에 준비됐다 — 덮개 확인은 16.14 가 한다');
  await p.waitFor(`!(${HAS_IFR}) || ${RUNNING}`, 100000);
  const took = (Date.now() - t0) / 1000;
  await throttle(p, 0);
  fw = await FW(p);
  const readyAt = (fw.tReady - fw.t0) / 1000;
  ok(await p.eval(HAS_IFR), '비행 창이 닫히지 않았다 — 준비 신호까지 ' + readyAt.toFixed(1) + '초 · 굴러가기까지 ' + took.toFixed(1) + '초');
  ok(fw.tReady > 0 && readyAt > 8.5, '창을 만든 때부터 준비 신호까지 8초를 넘겼다(옛 시계가 재던 바로 그 시간 — 옛 코드였다면 닫혔다): ' + readyAt.toFixed(1) + '초');
  ok(fw.cf.length === 0, '묻는 창이 한 번도 뜨지 않았다');
  await p.waitFor(`!document.querySelector('.szf-fl-ring')`, 6000);
  await p.sleep(600);
  const s = await J(p, HUBSTATE);
  ok(!s.hint && !s.ring && !s.flightHidden, '비행이 열리면 안내와 고리가 사라진다');
  ok(await p.eval(`getComputedStyle(document.getElementById('szfFlight')).opacity === '1'`), '비행 화면이 드러났다');
  await shot(p, '16.1-c-flying');
  /* 열린 비행이 진짜로 굴러간다: 첫 중계 창이 열린다 */
  await p.waitFor(IF(`missionState === 'active'`), 30000);
  ok(true, '첫 중계 창이 열렸다(비행이 정상으로 굴러간다)');
  note('안내 위치: 글 y ' + Math.round(w.p.y) + ' · 단추 y ' + Math.round(w.b.y) + ' / 화면 ' + w.vh);
  ERRS(p, '16.1');
}

/* ═══ 16.2 ═══ */
async function backByTouch(p) {
  console.log('16.2) 받는 중에 뒤로(진짜 터치)');
  await hub(p, { w: 360, h: 640 });
  const before = await p.eval(SAVEKEY);
  await intercept(p, { hold: 40000 });
  await p.eval(`void SZF.flow.openDest('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-layer .szf-fl-go:not([disabled])')`, 5000);
  await p.sleep(700);
  const go = await J(p, `(function(){ var b=document.querySelector('.szf-layer .szf-fl-go:not([disabled])').getBoundingClientRect(); return JSON.stringify({x:b.left,y:b.top,w:b.width,h:b.height}); })()`);
  await p.tap(...center(go));
  await p.waitFor(HAS_IFR, 8000);
  const w = await box(p, '뒤로 단추', 'ko');
  await shot(p, '16.2-a-hint');
  await p.tap(...center(w.b));
  await backToCalm(p, '뒤로');
  const fw = await FW(p);
  ok(fw.cf.length === 0, '묻는 창 없이 조용히 돌아왔다');
  ok(await p.eval(`!!document.querySelector('.szf-st-node[data-id="m01"]')`) && await p.eval(`!document.querySelector('.szf-layer.sheet:not(.out)')`), '지도가 보이고 열린 시트가 없다');
  ok((await p.eval(SAVEKEY)) === before, '저장(미션·자원·통계)이 그대로다');
  await shot(p, '16.2-b-map');
  /* 붙잡힌 요청을 풀고 다시 출격 — 이번에는 열린다 */
  await release(p);
  await p.eval(`void SZF.flow.openDest('m01')`);
  await p.waitFor(`!!document.querySelector('.szf-layer .szf-fl-go:not([disabled])')`, 5000);
  await p.sleep(700);
  const go2 = await J(p, `(function(){ var b=document.querySelector('.szf-layer .szf-fl-go:not([disabled])').getBoundingClientRect(); return JSON.stringify({x:b.left,y:b.top,w:b.width,h:b.height}); })()`);
  await p.tap(...center(go2));
  await p.waitFor(RUNNING, 30000);
  ok(true, '다시 출격하면 비행이 열린다');
  ok((await FW(p)).cf.length === 0, '그동안 묻는 창이 없었다');
  ERRS(p, '16.2');
}

/* ═══ 16.3 ═══ */
async function capThenRetry(p) {
  console.log('16.3) 받는 한도를 넘기면 다시 묻고, 다시 누르면 열린다');
  await hub(p, { w: 360, h: 640 });
  await p.eval(`SZF.flight._t.load = 4000; 1`);
  const before = await p.eval(SAVEKEY);
  await intercept(p, { hold: 40000 });
  await launch(p, 'm01');
  await p.waitFor(HAS_IFR, 8000);
  await p.waitFor(`!!document.querySelector('.szf-layer.dlg')`, 9000);
  await p.sleep(500);
  const fw = await FW(p);
  const at = (fw.tCf - fw.t0) / 1000;
  ok(fw.cf.length === 1 && fw.cf[0] === '출격 준비가 늦어요', '한도에서 묻는 창이 뜬다: ' + fw.cf[0]);
  ok(at >= 3.6 && at <= 6.5, '검사용 한도(4초)에 맞춰 떴다 (' + at.toFixed(1) + '초)');
  ok(fw.hint === 0, '안내(5초)는 한도(4초)보다 늦어 뜨지 않았다');
  const s = await J(p, HUBSTATE);
  ok(!s.ifr && !s.hint && !s.ring, '창·고리·안내가 치워진 뒤에 묻는다');
  ok((await p.eval(SAVEKEY)) === before, '미션은 그대로다(저장 변화 없음)');
  await shot(p, '16.3-a-ask');
  await release(p);
  await p.eval(`SZF.flight._t.load = 60000; 1`);
  const yes = await J(p, `(function(){ var b=document.querySelector('.szf-layer.dlg .szf-btn.pri').getBoundingClientRect(); return JSON.stringify({x:b.left,y:b.top,w:b.width,h:b.height}); })()`);
  await p.tap(...center(yes));
  await p.waitFor(RUNNING, 30000);
  ok(true, "'다시' 를 누르면 비행이 열린다");
  ERRS(p, '16.3');
}

/* ═══ 16.4 ═══ */
async function loadedButSilent(p) {
  console.log('16.4) 다 받았는데 준비 신호가 없다');
  await hub(p, { w: 360, h: 640 });
  await p.eval(`SZF.flight._t.after = 2500; 1`);
  await intercept(p, { stub: true });
  await launch(p, 'm01');
  await p.waitFor(HAS_IFR, 8000);
  await p.waitFor(`!!document.querySelector('.szf-layer.dlg')`, 12000);
  await p.sleep(400);
  const fw = await FW(p);
  const at = (fw.tCf - fw.t0) / 1000;
  ok(fw.cf.length === 1 && fw.cf[0] === '출격 준비가 늦어요', '받은 뒤 한도에서 묻는다: ' + fw.cf[0]);
  ok(at >= 2.2 && at <= 7, '받는 한도 60초가 아니라 받은 뒤 한도(검사용 2.5초)가 울렸다 (' + at.toFixed(1) + '초)');
  ok(seenUrls.some((u) => /\/games\/dodge\/\?mission=m01&mv=1&from=frontier/.test(u)), '가로챈 요청이 비행 페이지였다');
  const no = await J(p, `(function(){ var b=document.querySelector('.szf-layer.dlg .szf-btn:not(.pri)').getBoundingClientRect(); return JSON.stringify({x:b.left,y:b.top,w:b.width,h:b.height}); })()`);
  await p.tap(...center(no));
  await backToCalm(p, '돌아가기');
  await release(p);
  /* 한도를 원래대로 두고: 다 받은 뒤 8초 안에는 닫히지 않는다(빈 문서여도 5초에는 아직 떠 있다) */
  await p.eval(`SZF.flight._t.after = 8000; __fw.cf.length = 0; 1`);
  await intercept(p, { stub: true });
  await launch(p, 'm01');
  await p.waitFor(HAS_IFR, 8000);
  await p.sleep(5200);
  ok(await p.eval(HAS_IFR) && (await FW(p)).cf.length === 0, '기본값에서는 받은 뒤 5초에 아직 기다린다(8초 한도)');
  await box(p, '빈 문서 대기');
  await p.waitFor(`!!document.querySelector('.szf-layer.dlg')`, 6000);
  const fw2 = await FW(p);
  const at2 = (fw2.tCf - fw2.t0) / 1000;
  ok(at2 >= 7.5 && at2 <= 11, '받은 뒤 8초쯤에 묻는다 (' + at2.toFixed(1) + '초)');
  await release(p);
  ERRS(p, '16.4');
}

/* ═══ 16.5 ═══ */
async function fastLine(p) {
  console.log('16.5) 빠른 회선 — 달라진 것이 보이지 않는다');
  await p.open('/games/frontier/', { w: 360, h: 640, settle: 2500, clear: true, storage: { lp_stat_me: '1' } });
  await p.eval(SPY);
  await p.click('.szf-fl-go'); await p.sleep(1400);
  await p.click('.szf-wt-go'); await p.sleep(1400);
  const t0 = Date.now();
  await p.click('.szf-wt-go');
  await p.waitFor(HAS_IFR, 15000);
  await p.waitFor(RUNNING, 30000);
  const took = (Date.now() - t0) / 1000;
  const fw = await FW(p);
  ok(fw.hint === 0 && fw.cf.length === 0, '안내도 묻는 창도 한 번도 없었다 (준비까지 ' + took.toFixed(1) + '초)');
  await p.sleep(5500);
  ok((await FW(p)).hint === 0 && !(await p.eval(`!!document.querySelector('.szf-fl-wait')`)), '비행이 열린 뒤 5초가 지나도 안내가 뒤늦게 뜨지 않는다');
  ok(await p.eval(RUNNING), '비행이 굴러간다');
  ERRS(p, '16.5');
}

/* ═══ 16.6.x 화면 크기 ═══ */
const SIZES = { '16.6.1': [320, 568, true], '16.6.2': [390, 844, true], '16.6.3': [844, 390, true], '16.6.4': [740, 360, true], '16.6.5': [1280, 800, false] };
async function sized(p, num) {
  const [w, h, mob] = SIZES[num];
  console.log(num + ') 화면 ' + w + '×' + h + (mob ? ' 터치' : ' 마우스'));
  await hub(p, { w, h, mobile: mob });
  await p.eval(`SZF.flight._t.hint = 500; 1`);
  await intercept(p, { hold: 40000 });
  await launch(p, 'm01');
  await p.waitFor(HAS_IFR, 8000);
  await p.sleep(1300);                                       /* 고리가 나타나는 0.9초 + 0.4초 뒤에 잰다 */
  const b = await box(p, w + '×' + h, 'ko');
  ok(b.ring && b.ring.op >= 0.99 && inside(b.ring, b), '고리도 화면 안에 다 보인다');
  await shot(p, num + '-' + w + 'x' + h);
  const [x, y] = center(b.b);
  if (mob) await p.tap(x, y);
  else { await p.mouse(x, y, 'mouseMoved'); await p.mouse(x, y, 'mousePressed'); await p.sleep(60); await p.mouse(x, y, 'mouseReleased'); }
  await backToCalm(p, w + '×' + h + ' 뒤로');
  await release(p);
  ERRS(p, num);
}

/* ═══ 16.7~16.12 언어 ═══ */
const LANGS = { '16.7': 'ja', '16.8': 'zh', '16.9': 'es', '16.10': 'pt', '16.11': 'en', '16.12': 'ko' };
async function langed(p, num) {
  const lang = LANGS[num];
  console.log(num + ') 언어 ' + lang + ' · 320×568');
  await hub(p, { w: 320, h: 568 }, lang);
  await p.eval(`SZF.flight._t.hint = 500; SZF.flight._t.load = 4500; 1`);
  await intercept(p, { hold: 40000 });
  await launch(p, 'm01');
  await p.waitFor(HAS_IFR, 8000);
  await p.sleep(1300);
  const b = await box(p, lang + ' 320px', lang);
  ok(b.lines === 1, lang + ': 안내가 한 줄에 들어간다');
  await shot(p, num + '-' + lang + '-hint');
  /* 한도까지 두면 그 언어의 묻는 창이 뜬다 — 글자가 넘치지 않는가 */
  await p.waitFor(`!!document.querySelector('.szf-layer.dlg')`, 8000);
  await p.sleep(700);
  const d = await J(p, `(function(){ var L=document.querySelector('.szf-layer.dlg .szf-sheet'), bad=[]; [].forEach.call(L.querySelectorAll('h3,p,button'), function(e){ var r=e.getBoundingClientRect(); if(e.scrollWidth>e.clientWidth+1 || r.left<-0.5 || r.right>innerWidth+0.5) bad.push(e.tagName+':'+e.textContent); });
    var bs=[].map.call(L.querySelectorAll('button'), function(b){ var r=b.getBoundingClientRect(), e=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); return {x:r.left,y:r.top,w:r.width,h:r.height,t:b.textContent,hit:e===b||(!!e&&b.contains(e))}; });
    return JSON.stringify({bad:bad, bs:bs, title:L.querySelector('h3').textContent, text:L.querySelector('p').textContent}); })()`);
  ok(d.bad.length === 0, lang + ': 묻는 창 글자가 넘치지 않는다 ("' + d.title + '" / "' + d.text + '") ' + d.bad.join(' | '));
  ok(d.bs.length === 2 && d.bs.every((x) => x.h >= 44) && apart(d.bs[0], d.bs[1]), lang + ': 단추 둘이 44px 이상이고 안 겹친다 (' + d.bs.map((x) => x.t).join(' / ') + ')');
  ok(d.bs.every((x) => x.hit === true), lang + ': 두 단추 한가운데가 실제로 눌리는 자리다(다른 것이 덮고 있지 않다)');
  await shot(p, num + '-' + lang + '-ask');
  await p.tap(...center(d.bs[0]));
  await backToCalm(p, lang + ' 돌아가기');
  await release(p);
  ERRS(p, num);
}

/* ═══ 16.13 차분 모드 ═══ */
async function calmMode(p) {
  console.log('16.13) 차분 모드(움직임 줄이기)');
  await hub(p, { w: 360, h: 640 }, 'ko', (sv) => { sv.set.motion = 0; });
  const calm = await p.eval(`!!SZF.ui.calm`);
  ok(calm, '차분 모드가 켜졌다');
  await p.eval(`SZF.flight._t.hint = 500; 1`);
  await intercept(p, { hold: 40000 });
  await launch(p, 'm01');
  await p.waitFor(HAS_IFR, 8000);
  await p.sleep(1300);
  const b = await box(p, '차분 모드', 'ko');
  await shot(p, '16.13-calm');
  await p.tap(...center(b.b));
  await backToCalm(p, '차분 모드 뒤로');
  await release(p);
  ERRS(p, '16.13');
}

/* ═══ 16.14 덮개 ═══ */
async function coverHolds(p) {
  console.log('16.14) 받는 동안 23초가 지나도 장면 덮개가 남아 있다');
  await hub(p, { w: 360, h: 640 });
  await intercept(p, { hold: 60000 });
  await launch(p, 'm01');
  await p.waitFor(HAS_IFR, 8000);
  await p.sleep(3000);
  ok((await p.eval(COVER)) >= 0.99, '3초: 장면 덮개가 있다');
  await p.waitFor(`performance.now() - __fw.t0 > 23000`, 30000);
  const s = await J(p, HUBSTATE);
  ok(s.ifr && s.hint && s.ring, '23초: 아직 기다리는 중이다(창·고리·안내)');
  ok((await p.eval(COVER)) >= 0.99, '23초: 장면 덮개가 그대로 있다 — 잠긴 지도가 비치지 않는다');
  const under = await p.eval(`(function(){ var e=document.elementFromPoint(innerWidth/2, innerHeight*0.3); return e ? (e.className||e.tagName)+'' : ''; })()`);
  note('화면 위쪽 한가운데의 맨 위 요소: ' + under);
  await shot(p, '16.14-23s');
  const b = await J(p, WAITBOX);
  await p.tap(...center(b.b));
  await backToCalm(p, '덮개 뒤로');
  ok((await p.eval(COVER)) === -1, '돌아오면 덮개가 걷혀 있다');
  await release(p);
  ERRS(p, '16.14');
}

/* ═══ 16.15 확인 창과 개척지 안내 줄 ═══ */
async function askNotCovered(p) {
  console.log("16.15) 320px · es — '다시?' 창의 단추를 개척지 안내 줄이 덮지 않는다");
  await hub(p, { w: 320, h: 568 }, 'es');
  await p.waitFor(`!!document.querySelector('.szf-op-hint')`, 12000);
  const R = (sel) => J(p, `(function(){ var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; var r=e.getBoundingClientRect(), t=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,hit:t===e||(!!t&&e.contains(t))}); })()`);
  const h0 = await R('.szf-op-hint .go');
  ok(h0 && h0.hit === true, '시트가 없을 때는 안내 줄이 눌리는 자리다(지도 위에 떠 있다)');
  ok(!(await p.eval(`document.querySelector('.szf-op-hint').hasAttribute('inert')`)), '그때는 잠겨 있지 않다');
  await p.eval(`SZF.flight._t.load = 2500; 1`);
  await intercept(p, { hold: 60000 });
  await launch(p, 'm01');
  await p.waitFor(HAS_IFR, 8000);
  await p.waitFor(`!!document.querySelector('.szf-layer.dlg')`, 9000);
  await p.sleep(900);
  /* 안내 줄은 비행 동안 치워지고 허브가 돌아온 뒤 다음 새로 고침에 다시 뜬다 — 그때를 기다리지 않고 지금 띄운다 */
  await p.eval(`SZF.outpost.hint.sync(); 1`);
  await p.waitFor(`!!document.querySelector('.szf-op-hint .go')`, 4000);
  await p.sleep(600);
  const hint = await R('.szf-op-hint .go');
  ok(!!hint, '확인 창과 안내 줄이 같이 떠 있는 상황이다');
  ok(await p.eval(`document.querySelector('.szf-op-hint').hasAttribute('inert')`), '가려진 안내 줄은 잠겨 있다(Tab 으로 닿지 않는다)');
  const no = await R('.szf-layer.dlg .szf-btn:not(.pri)'), yes = await R('.szf-layer.dlg .szf-btn.pri');
  note('안내 줄 y ' + Math.round(hint.y) + '~' + Math.round(hint.y + hint.h) + ' · 단추 y ' + Math.round(yes.y) + '~' + Math.round(yes.y + yes.h));
  ok(no.hit === true && yes.hit === true, '확인 창의 두 단추가 눌리는 자리다');
  ok(hint.hit === false, '안내 줄은 확인 창(가림막) 아래에 있다 — 눌리지 않는다');
  await shot(p, '16.15-ask');
  await release(p);
  await p.eval(`SZF.flight._t.load = 60000; 1`);
  await p.tap(...center(yes));
  await p.waitFor(RUNNING, 30000);
  ok(true, "'Reintentar' 를 진짜 터치로 누르면 비행이 열린다");
  ERRS(p, '16.15');
}

export default async function (p) {
  const ALL = [
    ['16.1', realSlowFirstRun], ['16.2', backByTouch], ['16.3', capThenRetry], ['16.4', loadedButSilent], ['16.5', fastLine],
    ...Object.keys(SIZES).map((n) => [n, (q) => sized(q, n)]),
    ...Object.keys(LANGS).map((n) => [n, (q) => langed(q, n)]),
    ['16.13', calmMode], ['16.14', coverHolds], ['16.15', askNotCovered],
  ];
  const pick = ONLY.split(',').map((s) => s.trim()).filter(Boolean);
  if (!pick.length) throw new Error('비행 대기 검사 실패: ONLY 를 준다(예: ONLY=16.1) — 다 돌리면 shot.mjs 의 5분 상한을 넘는다 (16.1~16.15 · 16.6.1~5)');
  pick.forEach((n) => { if (!/^16\.\d/.test(n) || !ALL.some(([id]) => id === n || id.indexOf(n + '.') === 0)) throw new Error('비행 대기 검사 실패: 없는 번호 ' + n + ' (16.1~16.15 · 16.6.1~5)'); });
  const run = ALL.filter(([id]) => pick.some((n) => id === n || id.indexOf(n + '.') === 0));
  if (!run.length) throw new Error('비행 대기 검사 실패: 실행된 묶음이 0 이다');
  const done = [];
  for (const [id, fn] of run) {
    try { await fn(p); } finally { await release(p).catch(() => {}); await throttle(p, 0).catch(() => {}); }
    done.push(id);
  }
  console.log('묶음 통과: ' + done.join(', '));
}
