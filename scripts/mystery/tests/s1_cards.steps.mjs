/* 끝 카드 여섯 장과 화 고르기 목록(다 푼 상태)을 크기·언어별로 찍는다.  V=p,s,d L=ko|en  N=1,2,3,4,5,6 */
const E = process.env, out = 'C:/code/python/luckyplz_art/mystery_s1/shots', VS = { p: [390, 844], s: [320, 568], m: [360, 640], d: [1280, 900], t: [768, 1024] };
export default async function (p) {
  if (p.cdp) { await p.cdp('Network.enable', {}); await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google*', '*gstatic*'] }); }
  const L = E.L || 'ko';
  for (const v of (E.V || 'p').split(',')) {
    const [w, h] = VS[v]; await p.open('/games/mystery/?dev=1&lang=' + L, { w, h, dpr: 1, settle: 1200, clear: true });
    await p.waitFor('window.__mys&&MYS.ready', 8000);
    for (const n of (E.N || '1,2,3,4,5,6').split(',')) {
      /* 6화 끝 카드는 앞 화의 기록·봉투·짐작이 다 있을 때 줄이 가장 많다 */
      if (n === '6') await p.eval(`MYS.s1.save.put(function(x){for(var i=1;i<7;i++)x.ep[i]={s:3,m:0,ms:214000,t:214000};x.env={2:'piano',3:'clock',4:'chicken'};x.guess=85800;})`);
      await p.eval(`(function(){MYS.s1.fast=1;MYS.s1.run.mode='solo';MYS.s1.ring.store.put(function(d){d.ep={};d.got=${[0, 10, 58, 40, 50, 41][n - 1]}*60000;});MYS.s1.menu.end({ep:${n},ms:${200000 + n * 17000},stars:${[3, 2, 3, 1, 3, 2][n - 1]},miss:${[0, 1, 0, 2, 0, 1][n - 1]}});})()`);
      await p.sleep(1300); await p.shot(`${out}/card_${v}${L}_${n}.png`);
      const o = await p.eval(`(function(){var c=document.querySelector('.s1-endc'),r=[];c.querySelectorAll('b,span,em,h2,button').forEach(function(e){var b=e.getBoundingClientRect();if(b.width&&(b.right>innerWidth+1||b.left<-1||e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).display!=='inline'))r.push(e.className+':'+e.textContent.slice(0,20));});return JSON.stringify({n:${n},sh:c.scrollHeight,ch:c.clientHeight,over:r});})()`);
      console.log(v, L, o);
    }
    await p.eval(`(function(){MYS.s1.save.put(function(x){for(var i=1;i<7;i++)x.ep[i]={s:[0,3,2,3,1,3,2][i],m:[0,0,1,0,2,0,1][i],t:200000};});MYS.s1.menu.show();MYS.s1.menu.list();})()`);
    await p.sleep(800); await p.shot(`${out}/card_${v}${L}_list.png`);
  }
  console.log('오류', JSON.stringify(p.errors.slice(0, 5)));
}
