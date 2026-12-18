/* 그룹 미스터리 — 그룹 시험 도우미(group_online.mjs 가 쓴다).
   사이트 공용 하네스(scripts/mp: relay.mjs 로컬 릴레이 + h.mjs 헤드리스 Edge + turn_h.mjs 게임 페이지)만 쓴다. 운영 백엔드에는 절대 붙지 않는다.
   모든 사람 입력은 진짜 터치(CDP Input.dispatchTouchEvent). 판 시간은 사건 데이터의 time 을 문서 앞 스크립트로 줄여 쓴다(모든 페이지가 같은 값). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MP = pathToFileURL(path.resolve(import.meta.dirname, '..', '..', 'mp') + path.sep).href;
export const OUT = process.env.MYS_OUT ? process.env.MYS_OUT.replace(/[\\/]*$/, '/') : path.join(os.tmpdir(), 'mys-test', 'room').replace(/\\/g, '/') + '/';
fs.mkdirSync(OUT, { recursive: true });
process.env.MYS_OUT = OUT;          // _drive.mjs 가 읽는다 — 그 모듈을 부르기 전에 정한다
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export const J = JSON.stringify;

export async function mpLoad() {
  const { startRelay } = await import(MP + 'relay.mjs');
  const h = await import(MP + 'h.mjs');
  const t = await import(MP + 'turn_h.mjs');
  return { startRelay, Edge: h.Edge, ok: h.ok, R: h.R, gamePage: t.gamePage, closePages: t.closePages };
}

/* mp 하네스 페이지 P 를 shot.mjs 의 p 모양으로 감싼다(_drive/_round 가 쓰는 도구만) */
export function shim(P) {
  const c = P.c;
  const p = {
    sleep, cdp: (m, a) => c.send(m, a),
    eval: (js) => P.ev(js),
    async tap(x, y) { await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(60); },
    async touch(type, x, y) { await c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); },
    async mouse(x, y, type, held) { const t = type || 'mouseMoved', b = (t === 'mouseMoved' && !held) ? 'none' : 'left'; await c.send('Input.dispatchMouseEvent', { type: t, x, y, button: b, buttons: (t === 'mousePressed' || held) ? 1 : 0, clickCount: t === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' }); },
    async key(key, code, type, vk) { await c.send('Input.dispatchKeyEvent', { type: type || 'keyDown', key, code, windowsVirtualKeyCode: vk || 0, nativeVirtualKeyCode: vk || 0 }); },
    async shot(file) { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
    errors: P.exc
  };
  return p;
}


/* ───────── 진단 기록기(시험 전용) — 어떤 wait 가 시간 초과되든 막힌 화면의 방 상태를 파일로 남긴다 ─────────
   페이지에 문서 앞 스크립트로 심는다(제품 코드는 건드리지 않는다): 버스 이벤트·방 코어가 받은 봉투(_gApply)·보낸 봉투(_gsend/_hsend)·
   스냅샷 요청·남은 타이머(지연 300ms 이상)를 시각과 함께 고리 버퍼에 쌓고, window.__ddump() 가 한 번에 내놓는다. */
export const DIAG_SRC = `(function(){
  if(window.__dlog)return; var LOG=window.__dlog=[], T0=Date.now();
  function lg(k,v){LOG.push([Date.now()-T0,k,v]); if(LOG.length>700)LOG.shift();}
  function brief(p){ try{ if(p==null)return null; var s=JSON.stringify(p); return s.length>160?s.slice(0,160)+'…':s; }catch(e){return '?'} }
  var TM={}, oST=window.setTimeout, oCT=window.clearTimeout, tn=0;
  window.setTimeout=function(f,ms){ var a=[].slice.call(arguments); var d=+ms||0; var id;
    if(d>=300){ var k=++tn, st=''; try{st=(new Error().stack||'').split('\\n')[2]||''}catch(e){} st=st.replace(/^\\s+at\\s+/,'').slice(-110);
      var w=function(){ delete TM[id]; return typeof f==='function'?f.apply(this,arguments):undefined };
      a[0]=typeof f==='function'?w:f; id=oST.apply(window,a); TM[id]={at:Date.now()-T0,ms:d,st:st}; return id; }
    return oST.apply(window,a); };
  window.clearTimeout=function(id){ delete TM[id]; return oCT.call(window,id) };
  function sumEnv(env,d){ var o={e:env&&env.e,s:env&&env.s}; try{
    if(env.e==='state'&&d){o.seq=d.seq;o.ph=d.phase;o.g=d.game&&{rd:d.game.rd,st:d.game.st,seed:d.game.seed,ent:(d.game.ent||[]).length}}
    else if(env.e==='delta'&&d){o.base=d.base;o.seq=d.seq;o.ops=(d.ops||[]).length}
    else if(env.e==='hb'&&d){o.hs=d.hs;o.vis=d.vis}
    else if(env.e==='phase'&&d){o.ph=d.phase}
    else if(env.e==='x'&&d){o.k=d.k}
    else if(env.e==='roster'&&d){o.n=(d.r||[]).length}
    }catch(e){} return o }
  function hookRoom(R){
    if(R.__dh)return; R.__dh=1;
    ['_gApply'].forEach(function(n){ var f=R[n]; if(typeof f!=='function')return; R[n]=function(env,d){ lg('rx',Object.assign(sumEnv(env,d),{ls:R._lastS})); return f.apply(this,arguments) } });
    ['_gsend','_hsend'].forEach(function(n){ var f=R[n]; if(typeof f!=='function')return; R[n]=function(e,d,o){ if(e!=='tick')lg('tx:'+n.slice(1,2),sumEnv({e:e},d)); return f.apply(this,arguments) } });
    var sr=R._snapReq; if(typeof sr==='function')R._snapReq=function(force){ lg('snapReq',{force:!!force,ls:R._lastS,st:R._state}); return sr.apply(this,arguments) };
    var em=R.emit; if(typeof em==='function')R.emit=function(ev){ if(ev==='state'||ev==='phase'||ev==='takeover'||ev==='left'||ev==='kicked'){ var S=R._S; lg('ev:'+ev,{seq:S&&S.seq,ph:S&&S.phase,g:S&&S.game&&{rd:S.game.rd,st:S.game.st}}) } return em.apply(this,arguments) };
  }
  var iv=oST.call(window,function tk(){ try{
    if(window.MYS&&MYS.bus&&!window.__dbus&&MYS.bus.emit){ window.__dbus=1; var e=MYS.bus.emit; MYS.bus.emit=function(n,p){ if(n!=='tick'&&n!=='lang'&&n!=='gate:changed'&&n!=='note:set')lg('bus:'+n,brief(p&&p.phase!==undefined?{phase:p.phase,prev:p.prev,meta:p.meta}:p)); return e.apply(this,arguments) } }
    var R=window.MYS&&MYS.room&&MYS.room.room&&MYS.room.room(); if(R&&R!==window.__dR){ window.__dR=R; hookRoom(R); lg('room-bound',{code:R.code,host:!!R.isHost,ep:R.ep}) }
  }catch(e){} oST.call(window,tk,150) },150);
  window.__ddump=function(){ var o={t:Date.now()-T0,vis:document.visibilityState,focus:document.hasFocus&&document.hasFocus()}; try{
    var M=window.MYS,S=M&&M.state; if(S){ o.page={phase:S.phase,mode:S.mode,seed:S.seed,t0:S.t0,dur:S.dur,ent:S.ent&&S.ent.length,code:S.code,me:S.me&&S.me.pid,submitted:S.submitted,hasResult:!!S.result,clk:M.clock&&M.clock.now&&M.clock.now()} }
    var Rm=M&&M.room; if(Rm){ var t=Rm._t||{}, cu=t.cur&&t.cur(), G=t.G&&t.G(), H=t.H&&t.H();
      o.adapter={active:Rm.active&&Rm.active(),isHost:Rm.isHost&&Rm.isHost(),pid:Rm.pid&&Rm.pid(),waiting:Rm.waiting&&Rm.waiting(),cur:cu,G:G&&{final:!!G.final,acked:G.acked,tries:G.tries,stop:G.stop,sending:G.sending,autoDone:G.autoDone},H:H&&{rd:H.rd,subs:Object.keys(H.subs||{}).length,fin:H.fin,force:H.force}};
      var R=Rm.room&&Rm.room(); if(R){ var RS=R._S||{}; var g=RS.game;
        o.core={isHost:!!R.isHost,state:R._state,ep:R.ep,lastS:R._lastS,seq:RS.seq,phase:RS.phase,bufKeys:Object.keys(R._buf||{}),snapAt:R._snapAt&&(R._snapAt-T0),left:!!R._left,me:R.me&&{pid:R.me.pid,role:R.me.role,seat:R.me.seat},
          game:g&&{rd:g.rd,st:g.st,seed:g.seed,t0:g.t0,ent:g.ent,n:g.n,sub:g.sub},
          roster:(RS.roster||[]).map(function(m){return {p:m.p.slice(-5),n:m.n,r:m.r,c:m.c,seat:m.seat}})};
        if(R._H){ o.hostView={members:Object.keys(R._H.members||{}).map(function(p){var mb=R._H.members[p];return {p:p.slice(-5),seenAgo:Date.now()-mb.seen,vis:mb.vis,bye:!!mb.bye,offAt:mb.offAt?Date.now()-mb.offAt:0}})} } } }
    }catch(e){o.err=String(e&&e.message||e)}
    o.timers=Object.keys(TM).map(function(k){return {id:+k,ago:Date.now()-T0-TM[k].at,ms:TM[k].ms,st:TM[k].st}}).slice(-40);
    o.log=LOG.slice(-90); return JSON.stringify(o) };
})();`;

export const ALLP = [];
let dumpN = 0, dumping = false;
export async function dumpAll(reason) {
  if (dumping) return null; dumping = true;
  const out = { reason, at: new Date().toISOString(), pages: {} };
  try {
    for (const P of ALLP) {
      try { out.pages[P.label] = JSON.parse(await Promise.race([P.ev('window.__ddump?__ddump():"null"', 8000), new Promise((_, r) => setTimeout(() => r(new Error('dump timeout')), 9000))])); }
      catch (e) { out.pages[P.label] = { error: String(e && e.message || e) }; }
    }
    const f = OUT + 'diag_' + (++dumpN) + '_' + Date.now() + '.json';
    fs.writeFileSync(f, JSON.stringify(out, null, 1));
    console.log('DIAG dump →', f, '(' + reason.slice(0, 120) + ')');
    return f;
  } finally { dumping = false; }
}

export async function newDevice(L, E, label, o = {}) {
  const w = o.w || 360, h = o.h || 780;
  const P = await L.gamePage(E, label, { nick: o.nick === undefined ? label : o.nick, lang: o.lang || 'ko', });
  if (o.nick === null) await P.c.send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.removeItem('lp_profile');localStorage.removeItem('luckyplz_nick')}catch(e){}` });
  await P.c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  await P.c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  P.dev = { w, h, lang: o.lang || 'ko' };
  P.p = shim(P);
  await P.c.send('Page.addScriptToEvaluateOnNewDocument', { source: DIAG_SRC });
  const wait0 = P.wait;      // 어떤 wait 가 시간 초과되든 모든 화면의 방 상태를 파일로 남긴다
  P.wait = async (...a) => { try { return await wait0(...a); } catch (e) { if (/wait timeout/.test(e.message)) await dumpAll(e.message).catch(() => {}); throw e; } };
  ALLP.push(P);
  return P;
}
export const where = (P, n) => P.ev(`JSON.stringify(__mys.where(${J(n)}))`).then(JSON.parse);
export async function tapName(P, n, wait = 250) { const w = await where(P, n); if (!w) throw new Error(P.label + ': 보이는 단추 없음 ' + n); await P.p.tap(w.x + w.w / 2, w.y + w.h / 2); await sleep(wait); return w; }
export async function tapSel(P, sel, wait = 250) {
  const r = JSON.parse(await P.ev(`(function(){var e=document.querySelector(${J(sel)});if(!e)return 'null';var r=e.getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()`));
  if (!r) throw new Error(P.label + ': 없는 요소 ' + sel); await P.p.tap(r.x, r.y); await sleep(wait); return r;
}
export const st = (P) => P.ev(`(function(){var S=MYS.state,R=MYS.room.room&&MYS.room.room();var g=R&&R.state&&R.state()&&R.state().game;return JSON.stringify({ph:S.phase,mode:S.mode,seed:S.seed,t0:S.t0,dur:S.dur,ent:S.ent,sub:g&&g.sub,gst:g&&g.st,rd:g&&g.rd,n:g&&g.n,host:MYS.room.isHost(),pid:MYS.room.pid(),photos:S.photos.length,cards:S.cards.length,notes:Object.keys(S.notes).length,submitted:S.submitted,round:S.round&&{c:S.round.c,l:S.round.l,hide:S.round.hide,cls:S.round.cls,slotOf:S.round.slotOf,bin:S.round.bin,perm:S.round.perm},left:MYS.round.left(),room:R&&R.state()&&R.state().phase})})()`).then(JSON.parse);

/* 화면 캡처 */
export async function snap(P, name) { try { await P.p.shot(OUT + name + '.png'); } catch (e) { /* 캡처 실패는 시험을 막지 않는다 */ } }

/* 탭 숨김(얼림)에서 돌아온 페이지: 헤드리스는 얼림이 풀려도 입력이 막힌 채라(첫 터치가 끝내 응답하지 않는다 — 실측) 앞으로 불러 초점을 준다 */
export async function wake(P) {
  await P.show();
  try { await P.c.send('Page.bringToFront'); await P.c.send('Emulation.setFocusEmulationEnabled', { enabled: true }); } catch (e) { /* 무시 */ }
  await sleep(600);
}
