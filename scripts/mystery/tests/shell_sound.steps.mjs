/* shell: 소리 시험(S4). AudioContext 를 페이지보다 먼저 감싸 시작된 노드·게이트 게인을 센다 */
const PROBE = `(function(){
  var P=window.__sp={ctx:0,starts:0,names:[],list:[]};
  var AC=window.AudioContext||window.webkitAudioContext; if(!AC) return;
  function W(Cls){ var C=function(){ var c=new (Function.prototype.bind.apply(AC,[null].concat([].slice.call(arguments))))(); P.ctx++; P.list.push(c); return c; }; C.prototype=AC.prototype; return C; }
  window.AudioContext=W(); window.webkitAudioContext=window.AudioContext;
  ['OscillatorNode','AudioBufferSourceNode'].forEach(function(n){ var K=window[n]; if(!K) return; var s=K.prototype.start; K.prototype.start=function(){ P.starts++; return s.apply(this,arguments); }; });
})();`;
let bad = 0;
function chk(ok, msg) { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) bad++; }
export default async function (p) {
  await p.open('/games/mystery/?dev=1&lang=ko', { w: 390, h: 844, dpr: 1, settle: 0, clear: true, mobile: true });
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
  await p.open('/games/mystery/?dev=1&lang=ko', { w: 390, h: 844, dpr: 1, settle: 0, clear: true, mobile: true });
  await p.sleep(2500);
  const g = async (e) => JSON.parse(await p.eval('JSON.stringify(' + e + ')'));
  let r = await g('({ctx:__sp.ctx,starts:__sp.starts,muted:MYS.shell.sound.muted()})');
  chk(r.ctx === 0 && r.starts === 0, '첫 손가락 전에는 문맥·소리 0 ' + JSON.stringify(r));
  /* 첫 터치(진입 화면 아무 곳) 뒤 효과음 */
  await p.tap(195, 420); await p.sleep(400);
  await p.eval(`MYS.shell.sound.play('shutter');MYS.shell.sound.play('bell');MYS.shell.sound.play('paper');MYS.shell.sound.play('stamp');MYS.shell.sound.play('rain')`);
  await p.sleep(300);
  r = await g('({ctx:__sp.ctx,starts:__sp.starts,state:__sp.list[0]&&__sp.list[0].state})');
  chk(r.ctx === 1, '문맥은 하나 ' + JSON.stringify(r));
  chk(r.starts >= 1 && r.starts <= 12, '시작 노드 수가 작다(셔터·종·종이, 빗소리·도장·휙 없음) ' + r.starts);
  const gate = async () => (await g('({g:__sp.list[0].__lpG?__sp.list[0].__lpG.gain.value:-1,m:MYS.shell.sound.muted()})')).g;
  chk((await gate()) > 0.9, '자리 비움 가드 게이트 열림 ' + (await gate()));
  await p.eval(`window.LpAway&&LpAway.hold('probe')`); await p.sleep(500);
  const gh = await gate(); chk(gh < 0.05, '가드 hold → 게이트 0 ' + gh);
  await p.eval(`LpAway.release('probe')`); await p.sleep(500);
  const gr = await gate(); chk(gr > 0.9, '가드 release → 게이트 1 ' + gr);
  /* 음소거 저장 */
  await p.eval(`MYS.shell.sound.mute(true)`);
  const before = (await g('({s:__sp.starts})')).s;
  await p.eval(`MYS.shell.sound.play('shutter')`); await p.sleep(200);
  chk((await g('({s:__sp.starts})')).s === before, '음소거 중에는 새 소리 없음');
  await p.open('/games/mystery/?dev=1&lang=ko', { w: 390, h: 844, dpr: 1, settle: 0, clear: false, mobile: true });
  await p.sleep(2000);
  r = await g('({m:MYS.shell.sound.muted(),ctx:__sp.ctx,s:__sp.starts})');
  chk(r.m === true && r.ctx === 0 && r.s === 0, '새로고침 뒤에도 음소거 유지, 소리 없음 ' + JSON.stringify(r));
  await p.eval(`MYS.shell.sound.mute(false)`);
  console.log(bad ? 'RESULT FAIL sound ' + bad : 'RESULT PASS sound');
  if (bad) process.exitCode = 1;
}
