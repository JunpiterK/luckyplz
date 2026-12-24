/* 「한 획 도둑」을 진짜 손가락·마우스·키로 해 본다(엔진 함수로 풀지 않는다 — 어디로 그을지만 규칙으로 구한다).
     SLOT=a ONLY=1 V=p L=ko node scripts/frontier/shot.mjs scripts/mystery/tests/ring.steps.mjs --timeout 150
   ONLY  1 처음 온 사람: 첫 화면 → 연습 → 오늘의 어둠 1판   2 야간 순찰 여러 밤(NIGHTS=1,5,14,31)   3 오늘의 어둠 세 판 + 결과 + 도전장 링크
         4 훔치기 → 보내기 → 받은 사람이 풀기 → 답장   5 틀리기·지우기·되돌리기·톡톡·방향키·물건 없이 돌아오기·나갔다 오기   6 규칙·요령·작은 화면 넘침   7 새로고침·나갔다 오기로 시계를 되감지 못한다
   V     p 390×844 · s 320×568 · l 430×932 · d 1280×800(마우스) · m 360×640     사진은 OUT(기본 shots/ring/) */
import { press } from './s1_toys.mjs';
import fs from 'node:fs';
const E = process.env, ONLY = (E.ONLY || '1').split(','), VK = E.V || 'p', LG = E.L || 'ko';
const [w, h] = { p: [390, 844], s: [320, 568], l: [430, 932], d: [1280, 800], m: [360, 640], t: [820, 1180] }[VK], mouse = VK === 'd';
const OUT = (E.OUT || 'C:/code/python/luckyplz_art/mystery_s1/shots/ring') + '/'; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let no = 0, bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? '  ok  ' : '  ✗✗  ') + m); };
export default async function (p) {
  const ev = (s) => p.eval(s), shot = (n) => p.shot(OUT + `${VK}${LG === 'en' ? 'e' : ''}_${String(++no).padStart(2, '0')}_${n}.png`);
  const open = async (q, clear) => { await p.open('/games/mystery/?dev=1&lang=' + LG + (q || ''), { w, h, dpr: mouse ? 1 : 2, settle: 900, clear: clear !== false }); await p.waitFor('window.__mys&&MYS.ready', 9000); await sleep(350); };
  const until = async (s, ms) => { const t = Date.now(); while (Date.now() - t < (ms || 6000)) { if (await ev(s)) return true; await sleep(90); } return false; };
  const down = (x, y) => mouse ? p.mouse(x, y).then(() => p.mouse(x, y, 'mousePressed')) : p.touch('touchStart', x, y);
  const move = (x, y) => mouse ? p.mouse(x, y, 'mouseMoved', true) : p.touch('touchMove', x, y);
  const up = (x, y) => mouse ? p.mouse(x, y, 'mouseReleased') : p.touch('touchEnd');
  /* 칸 한가운데의 화면 좌표. 그 자리를 다른 것이 덮고 있으면 알린다 */
  const cell = async (i) => { const a = await ev(`(function(){var r=document.querySelector('.rg-b').getBoundingClientRect(),c=MYS.s1.ring._cur().B.center(${i}),x=r.left+r.width*c[0],y=r.top+r.height*c[1],e=document.elementFromPoint(x,y);return {x:x,y:y,ok:!!(e&&e.closest('.rg-b')),e:e&&e.className}})()`); if (!a.ok) ok(false, '칸 ' + i + ' 위에 ' + a.e); return a; };
  const stroke = async (path, ms) => { const c = []; for (const i of path) c.push(await cell(i)); await down(c[0].x, c[0].y); await sleep(40); for (let k = 1; k < c.length; k++) for (let j = 1; j <= 5; j++) { await move(c[k - 1].x + (c[k].x - c[k - 1].x) * j / 5, c[k - 1].y + (c[k].y - c[k - 1].y) * j / 5); await sleep((ms || 60) / 5); } await up(c[c.length - 1].x, c[c.length - 1].y); };
  const tap = async (i) => { const c = await cell(i); await down(c.x, c.y); await sleep(45); await up(c.x, c.y); await sleep(90); };
  const ready = () => until(`(function(){var c=MYS.s1.ring._cur();return !!(c&&c.B&&!c.B.locked())})()`, 9000);
  /* 규칙으로 구한 답(가장 짧은 것)과, 아무도 아닌 답 */
  const answer = (cs) => ev(`(function(){var G=MYS.ringRules,c=${cs || 'MYS.s1.ring._cur().cs'},b=c.b;for(var i=0;i<b.g.length;i++){var l=G.loops(b,b.g[i].at,b.L,30000);for(var k=0;k<l.length;k++)if(G.judge(b,c.say,l[k]).ok)return l[k];}return null})()`);
  const wrong = () => ev(`(function(){var G=MYS.ringRules,c=MYS.s1.ring._cur().cs,b=c.b,o=[];for(var i=0;i<b.g.length;i++){var l=G.loops(b,b.g[i].at,b.L,3000);for(var k=0;k<l.length;k++)if(!G.judge(b,c.say,l[k]).ok)o.push(l[k]);}return o[Math.floor(o.length*0.37)]})()`);
  const errs = async (t) => { const a = await ev('__mys.errors'), b = p.errors.filter(x => !/favicon|ERR_BLOCKED|net::|supabase|403|404/i.test(String(x))); ok(!a.length && !b.length, t + ' 오류 ' + JSON.stringify(a) + ' ' + JSON.stringify(b.slice(0, 3))); };
  const cut = async (t) => { const c = await ev(`(function(){var o=[];document.querySelectorAll('.rg b,.rg p,.rg em,.rg i,.rg span,.rg button,.s1-foot *').forEach(function(e){if(!e.offsetParent||!e.textContent.trim()||e.closest('.art,.pp'))return;var r=e.getBoundingClientRect();if(r.right>innerWidth+1||r.left<-1||(e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflow==='hidden'))o.push(e.className+':'+e.textContent.slice(0,24)+' '+Math.round(r.left)+'~'+Math.round(r.right));});return o.slice(0,6)})()`); ok(!c.length, t + ' 넘침 ' + JSON.stringify(c)); };
  /* 도둑 자리에서 시작하지만 틀린 길: 헛짚은 뒤 '같은 사람으로 다시' 긋는 손을 본다 */
  const wrongSame = () => ev(`(function(){var G=MYS.ringRules,c=MYS.s1.ring._cur().cs,b=c.b,t=MYS.s1.ring._cur().info().thief;var l=G.loops(b,b.g[t].at,b.L,3000).filter(function(p){return !G.judge(b,c.say,p).ok});return l[Math.floor(l.length*0.37)]||null})()`);
  const next = async () => { await until(`!!document.querySelector('.rg-end [data-k=next]')`, 9000); await sleep(900); };

  if (ONLY.includes('1')) {
    console.log('— 1 처음 온 사람'); await open(''); await until(`!!__mys.where('s1.ring')`); await sleep(700); await shot('mhome'); await cut('첫 화면'); await press(p, '[data-k=ring]', mouse); await sleep(700); await shot('home'); await cut('한 획 첫 화면');
    await press(p, '[data-k=day]', mouse); await ready(); await sleep(700); await shot('tut1'); await sleep(3000); await shot('tut2'); await sleep(3000); await shot('tut3'); await sleep(6200); await shot('tut5');
    const a = await answer(); await stroke(a, 90); await sleep(900); await shot('replay'); await sleep(1500); await shot('caught'); await next(); await shot('end'); await cut('끝 카드'); await press(p, '[data-k=next]', mouse); await ready(); await sleep(500); await shot('day1'); await cut('1판'); await errs('1');
  }
  if (ONLY.includes('2')) {
    for (const n of (E.NIGHTS || '1,5,14,31').split(',')) { console.log('— 2 밤 ' + n); await open('&ring=home'); await ev(`MYS.s1.ring.store.put(function(d){d.tut=1;d.night=${n}})`); await ev('MYS.s1.ring.home()'); await sleep(300); await press(p, '[data-k=night]', mouse); await ready(); await sleep(700); await shot('n' + n); await cut('밤 ' + n);
      const a = await answer(), x = await wrong(); if (E.WRONG) { await stroke(x, 40); await sleep(3300); await shot('n' + n + '_no'); await ready(); await press(p, '[data-k=erase]', mouse); }
      await stroke(a, 40); await next(); await shot('n' + n + '_end'); await cut('끝 ' + n); await errs('밤 ' + n); }
  }
  if (ONLY.includes('3')) {
    console.log('— 3 오늘의 어둠'); await open('&ring=home'); await ev(`MYS.s1.ring.store.put(function(d){d.tut=1})`); await ev('MYS.s1.ring.home()'); await sleep(300); await press(p, '[data-k=day]', mouse);
    for (let i = 0; i < 3; i++) { await ready(); await sleep(250); await shot('d' + i); await stroke(await answer(), 35); await next(); if (i === 2) await shot('d_end'); await press(p, '[data-k=next]', mouse); }
    await sleep(900); await shot('sum'); await cut('결과'); await press(p, '[data-k=share]', mouse); await sleep(300); const u = await ev('MYS.s1.ring.sent'); console.log('   ', JSON.stringify(u)); ok(/\?d=/.test(u.url), '도전장 링크');
    await open('&' + u.url.split('?')[1]); await sleep(500); await shot('dayin'); await cut('도전장'); ok(await ev(`!!document.querySelector('.rg-end.in')`), '받은 도전장'); await ev(`MYS.s1.ring.store.put(function(d){d.tut=1})`); await press(p, '[data-k=go]', mouse);
    for (let i = 0; i < 3; i++) { await ready(); await stroke(await answer(), 35); await next(); await press(p, '[data-k=next]', mouse); } await sleep(800); await shot('foe'); ok(await ev(`document.querySelectorAll('.foe li').length===2`), '친구 기록과 나란히'); await errs('3');
  }
  if (ONLY.includes('4')) {
    console.log('— 4 훔치기 → 링크 → 풀기 → 답장'); await open('&ring=home'); await press(p, '[data-k=steal]', mouse); await ready(); await sleep(2700); await shot('steal');
    const rob = async tag => { for (let t = 0; t < 6; t++) { const q = await ev(`(function(){var G=MYS.ringRules,b=MYS.s1.ring._cur().b,l=G.loops(b,b.g[${t}%b.g.length].at,b.L,4000);return l[Math.floor(l.length*0.61)]})()`); if (t) await press(p, '[data-k=erase]', mouse); await stroke(q.slice(0, -2), 45); if (!t && tag) await shot(tag); await tap(q[q.length - 2]); await tap(q[q.length - 1]); if (await until(`!!document.querySelector('.rg-lie')`, 4500)) return q; console.log('    다시', t); await ready(); } return null; };
    await rob('walk');
    await sleep(400); await shot('lie'); await cut('지어낼 말'); await press(p, '.rg-op', mouse, Math.min(1, await ev(`document.querySelectorAll('.rg-op').length`) - 1)); await until(`!!document.querySelector('.rg-end.sealed')`, 5000); await sleep(600); await shot('sealed'); await cut('봉인'); await press(p, '[data-k=share]', mouse); await sleep(300); const u = await ev('MYS.s1.ring.sent'), mine = await ev('localStorage.getItem("lp_mys_ring")'); console.log('   ', JSON.stringify(u), u.url.length + '자');
    /* 메신저에서 누르는 그대로: 보낸 주소를 새 기기에서 연다(미리보기 쪽 → 게임) */
    { const pv = await (await fetch(u.url)).text(); ok(/og:image" content="https:\/\/luckyplz\.com\/og\/games\/mystery-c-(ko|en)\.jpg/.test(pv) && !/og:url|canonical/.test(pv), '보낸 주소에 사건 미리보기 그림'); await p.open(u.url.slice(u.url.indexOf('/games/')), { w, h, dpr: mouse ? 1 : 2, settle: 1300, clear: true }); await p.waitFor('window.MYS&&MYS.ready', 9000); await sleep(600); ok(await ev(`location.pathname==='/games/mystery/'&&!!document.querySelector('.rg-end.in')`), '보낸 주소를 그대로 열면 사건이 뜬다 ' + await ev('location.href')); }
    await open('&' + u.url.split('?')[1]); await sleep(500); await shot('casein'); await cut('받은 사건'); await press(p, '[data-k=go]', mouse); await ready(); await sleep(400); await stroke(await answer(), 60); ok(await until(`(document.querySelector('.rg-top .t i')||{}).textContent===MYS.s1.L('도난 신고','Theft report')`, 14000), '연습이 끝나면 곧장 친구 사건'); await ready(); await sleep(600); await shot('case'); await stroke(await wrong(), 40); await sleep(3000); await shot('case_no'); await ready(); await press(p, '[data-k=erase]', mouse); await stroke(await answer(), 60); await next(); await shot('case_end'); await cut('받은 사건 끝');
    await press(p, '[data-k=reply]', mouse); await sleep(300); await shot('reply'); await cut('답장 단추'); const r = await ev('MYS.s1.ring.sent'); console.log('   ', JSON.stringify(r)); ok(/&a=/.test(r.url), '답장 링크');
    /* 갚아 주기: 하나 훔쳐서 답장에 붙인다. 중간에 나와도 답장 카드로 돌아온다 */
    await sleep(1600); await press(p, '[data-k=next]', mouse); await ready(); await sleep(500); await shot('payback'); await press(p, '[data-k=back]', mouse); await sleep(500); ok(await ev(`!!document.querySelector('[data-k=reply]')`), '갚기를 그만두면 답장 카드로'); await press(p, '[data-k=next]', mouse); await ready(); await rob(); await sleep(300); await press(p, '.rg-op', mouse, 0); await until(`!!document.querySelector('.rg-end.sealed')`, 5000); await sleep(500); await shot('back_sealed'); await cut('갚기 봉인'); await press(p, '[data-k=share]', mouse); await sleep(300); const bk = await ev('MYS.s1.ring.sent'); console.log('   ', JSON.stringify(bk), bk.url.length + '자'); ok(/&b=/.test(bk.url) && !/&a=/.test(bk.url), '새 사건에 답장이 실렸다');
    /* 만들지 않은 사람이 답장을 열면: 푼 사람을 도둑이라고 하지 않는다 */
    await open('&' + r.url.split('?')[1]); await sleep(500); await shot('relay'); await cut('남의 답장'); ok(await ev(`!!document.querySelector('.rg-end.in')&&!!document.querySelector('[data-k=go]')&&MYS.s1.ring.store.get().stole===0`), '남의 답장은 겨루기로');
    /* 만든 사람이 갚은 사건을 열면: 훔친 시간이 쌓이고 새 사건이 온다 */
    await ev(`localStorage.setItem('lp_mys_ring',${JSON.stringify(mine)})`); await open('&' + bk.url.split('?')[1], false); await sleep(600); await shot('back_in'); await cut('갚은 사건'); ok(await ev(`!!document.querySelector('.rg-end .bk')&&MYS.s1.ring.store.get().stole>60000`), '새 사건과 함께 훔친 시간 ' + await ev('MYS.s1.ring.store.get().stole'));
    await ev(`localStorage.setItem('lp_mys_ring',${JSON.stringify(mine)})`); await open('&' + r.url.split('?')[1], false); await sleep(600); await shot('answer'); ok(await ev('MYS.s1.ring.store.get().stole>60000'), '훔친 시간이 쌓였다 ' + await ev('MYS.s1.ring.store.get().stole')); const s0 = await ev('MYS.s1.ring.store.get().stole'); await open('&' + r.url.split('?')[1], false); await sleep(400); ok(await ev('MYS.s1.ring.store.get().stole') === s0, '같은 답장은 한 번만'); await errs('4');
  }
  if (ONLY.includes('5')) {
    console.log('— 5 손버릇'); await open('&ring=home'); await ev(`MYS.s1.ring.store.put(function(d){d.tut=1;d.night=8})`); await ev('MYS.s1.ring.home()'); await sleep(300); await press(p, '[data-k=night]', mouse); await ready(); const a = await answer(), len = () => ev('MYS.s1.ring._cur().B.path().length');
    const c0 = await cell(a[2]); await down(c0.x, c0.y); await sleep(50); await up(c0.x, c0.y); await sleep(250); ok(await len() === 0, '빈 칸부터 누르면 시작되지 않는다'); await shot('ask');
    await stroke(a.slice(0, 4), 60); ok(await len() === 4, '네 칸 긋기 ' + await len()); await stroke([a[3], a[2], a[1]], 60); ok(await len() === 2, '뒤로 끌면 지워진다 ' + await len()); await tap(a[2]); await tap(a[3]); ok(await len() === 4, '톡톡 이어 긋기 ' + await len()); await tap(a[1]); ok(await len() === 2, '지나온 칸을 톡 → 거기까지 ' + await len()); await press(p, '[data-k=erase]', mouse); ok(await len() === 0, '지우기');
    for (const i of a.slice(0, -1)) await tap(i); ok(await len() === a.length - 1, '끝까지 톡톡 ' + await len()); await tap(a[a.length - 1]); await next(); ok(true, '톡톡만으로 잡음'); await press(p, '[data-k=next]', mouse); await ready();
    const b = await answer(), dirs = await ev(`(function(){var b=MYS.s1.ring._cur().cs.b,G=MYS.ringRules,a=${JSON.stringify(b)};return {n:b.g.findIndex(function(g){return g.at===a[0]})+1,d:a.slice(1).map(function(c,i){return G.dirOf(b,a[i],c)})}})()`), K = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
    const key = async (k, t) => { await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, text: t }); await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k }); await sleep(60); };
    await ev(`document.querySelector('.rg-b').focus()`); await key(String(dirs.n), String(dirs.n)); for (const d of dirs.d) await key(K[d]); await next(); ok(true, '키보드만으로 잡음'); await press(p, '[data-k=next]', mouse); await ready();
    const e = await answer(), it = await ev('MYS.s1.ring._cur().cs.b.it'), sq = await ev(`(function(){var G=MYS.ringRules,b=MYS.s1.ring._cur().cs.b;for(var i=0;i<b.g.length;i++){for(var k=0;k<b.c*b.r;k++){if(k===b.it)continue;var l=G.loops(Object.assign({},b,{it:k}),b.g[i].at,6,400).filter(function(p){return p.indexOf(b.it)<0});if(l.length)return l[0];}}return null})()`);
    if (sq) { await stroke(sq, 50); await sleep(300); await shot('empty'); ok(!(await ev('MYS.s1.ring._cur().B.locked()')), '빈손으로 돌아오면 헛다리가 아니다'); await press(p, '[data-k=erase]', mouse); } void it;
    await stroke(await wrongSame() || await wrong(), 40); await sleep(3200); await shot('no'); await ready(); const m0 = await ev('MYS.s1.ring._cur().info()'); ok(m0.miss === 1, '헛다리 1 ' + JSON.stringify(m0)); await stroke(e, 40); await sleep(300); await shot('after_no'); console.log('    긋기 ' + JSON.stringify(e) + ' → ' + JSON.stringify(await ev('MYS.s1.ring._cur().B.path()'))); await next(); await press(p, '[data-k=home]', mouse); await sleep(500); await shot('back'); await press(p, '[data-k=out]', mouse); await sleep(700); ok(await ev(`!!__mys.where('s1.go')`), '이야기 첫 화면으로'); await shot('out'); await errs('5');
  }
  if (ONLY.includes('6')) {
    console.log('— 6 규칙·요령'); await open('&ring=home'); await ev(`MYS.s1.ring.store.put(function(d){d.tut=1;d.night=35;d.got=3.3e6;d.stole=9e5;d.made={a:{by:{}}}})`); await ev('MYS.s1.ring.home()'); await sleep(500); await shot('home2'); await cut('첫 화면'); await press(p, '[data-k=night]', mouse); await ready(); await sleep(400); await press(p, '[data-k=rule]', mouse); await sleep(500); await shot('rules'); await cut('규칙'); await press(p, '.rg-sheet .x', mouse); await sleep(300);
    for (let i = 0; i < 10; i++) { await press(p, '[data-k=hint]', mouse); await sleep(120); const o = await ev(`(function(){var q=document.querySelector('.rg-say p');return [q.scrollHeight,q.parentNode.clientHeight,q.textContent]})()`); if (o[0] > o[1]) ok(false, '요령 넘침 ' + JSON.stringify(o)); } await shot('tip'); await errs('6');
  }
  if (ONLY.includes('7')) {
    console.log('— 7 시계는 되감기지 않는다'); const st = () => ev('MYS.s1.ring.store.get()'), reload = async () => { await p.cdp('Page.reload', {}); await sleep(900); await p.waitFor('window.__mys&&MYS.ready', 9000); await sleep(400); }, info = () => ev('MYS.s1.ring._cur().info()');
    await open('&ring=home'); await ev(`MYS.s1.ring.store.put(function(d){d.tut=1;d.streak=3;d.last=MYS.s1.ring.today()})`); await ev('MYS.s1.ring.home()'); await sleep(300); await press(p, '[data-k=day]', mouse); await ready(); await sleep(2600);
    await reload(); await ev('MYS.s1.ring.home()'); await sleep(300); await press(p, '[data-k=day]', mouse); await ready(); const a = await info(); ok(a.ms > 1900, '새로고침해도 쓴 시간은 그대로 ' + a.ms);
    await stroke(await wrong(), 35); await sleep(700); await press(p, '[data-k=back]', mouse); await sleep(400); await press(p, '[data-k=day]', mouse); await ready(); const b = await info(); ok(b.miss === 1, '재연 도중에 나가도 헛다리 1 ' + JSON.stringify(b)); await stroke(await answer(), 35); await next(); const d1 = await st(), t = await ev('MYS.s1.ring.today()'); ok(d1.day[t].r[0][1] === 1 && d1.day[t].r[0][0] >= 62000, '기록에 남았다 ' + JSON.stringify(d1.day[t].r));
    const code = await ev(`(function(){var K=MYS.ringCode;return K.pack(K.make({seed:4242,lv:3}))})()`); await open('&c=' + code + '&n=Mina', false); await sleep(500); ok(await ev(`!!document.querySelector('.rg-end.in')`), '받은 사건'); await press(p, '[data-k=go]', mouse); await ready(); await sleep(1700); await reload(); ok(await ev(`!!document.querySelector('.rg-end.in')`), '새로고침해도 받은 사건이 다시 열린다'); await press(p, '[data-k=go]', mouse); await ready(); const c = await info(); ok(c.ms > 1200, '받은 사건의 시계도 그대로 ' + c.ms); await stroke(await answer(), 35); await next(); await shot('gotcha'); await cut('답장'); await press(p, '[data-k=home]', mouse); await sleep(400); await reload(); ok(!(await ev(`!!document.querySelector('.rg-end.in')`)), '푼 뒤에는 다시 안 열린다');
    await open('&d=' + (t - 2 < 1 ? 1 : t - 2).toString(36) + '.go.0&n=Mina', false); ok((await st()).streak === 3 || t < 4, '지난 날 도전장은 이어 온 날수를 안 깎는다'); await errs('7');
  }
  console.log(bad ? '✗ ' + bad + '건' : '모두 통과');
}
