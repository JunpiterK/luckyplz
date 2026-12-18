/* shell: 수첩(S2) — 판의 첫 열기는 사진·증거 탭, 한 판 안에서는 마지막 탭을 기억, 320px 말 탭의 목록 칸이 쟁반 위에서 끝나고 카드는 통째로 보인다.
   실행: node scripts/frontier/shot.mjs scripts/mystery/tests/shell_notebook.steps.mjs --timeout 280 */
import { check, note, finish, OUT } from './_drive.mjs';
import * as R from './_round.mjs';
export default async function (p) {
  const run = R.newRun(p, 'shell_nb', { lang: 'ko', w: 320, h: 568, });
  const { H } = run;
  await R.open(run); await R.pins(run);
  const g = async (e) => JSON.parse(await p.eval('JSON.stringify(' + e + ')'));
  /* 판의 첫 열기 = 사진·증거 탭(이전 판·이전 방문에서 어떤 탭을 봤든) */
  await p.eval(`MYS.shell.notebook.open('talk')`); await p.sleep(300); await p.eval(`MYS.shell.notebook.close()`); await p.sleep(300);
  await p.eval(`MYS.bus.emit('round:ready',{})`);
  await H.T('btn.notebook', { wait: 700 });
  check((await g('MYS.shell.notebook.tab()')) === 'photo', '새 판의 첫 열기는 사진·증거 탭');
  await H.T('tab.talk', { wait: 400 });
  await p.eval(`MYS.shell.notebook.close()`); await p.sleep(400);
  await H.T('btn.notebook', { wait: 700 });
  check((await g('MYS.shell.notebook.tab()')) === 'talk', '같은 판의 다시 열기는 마지막 탭(말)을 기억');
  await p.eval(`MYS.shell.notebook.close()`); await p.sleep(300);
  if (await g('MYS.shell.notebook.isOpen()')) { await p.eval(`MYS.shell.notebook.close()`); await p.sleep(400); }
  for (const who of ['hale', 'oscar']) await R.claimPhoto(run, who);
  await H.T('btn.notebook', { wait: 800 });
  await H.T('tab.talk', { wait: 500 });
  const m = await g(`(function(){var b=document.querySelector('.mys-s-nbbody'),f=document.querySelector('.mys-s-nbfoot'),br=b.getBoundingClientRect(),fr=f.getBoundingClientRect();
    var cs=[].map.call(document.querySelectorAll('.mys-s-talk'),function(e){var r=e.getBoundingClientRect();return [Math.round(r.top),Math.round(r.bottom),Math.round(r.height)];});
    return {bodyTop:br.top,bodyBot:br.bottom,footTop:fr.top,footH:fr.height,padBot:getComputedStyle(b).paddingBottom,cards:cs,sh:b.scrollHeight,ch:b.clientHeight};})()`);
  note('talk 320x568 ' + JSON.stringify(m));
  check(m.bodyBot <= m.footTop + 0.5, '목록 칸이 쟁반 위에서 끝남 body=' + m.bodyBot + ' tray=' + m.footTop);
  await H.snap('talk-top');
  /* 스크롤 끝까지 내렸을 때 마지막 카드가 통째로 보이고, 위로 올렸을 때 맨 위 카드가 통째로 보인다 */
  const vis = async () => g(`(function(){var b=document.querySelector('.mys-s-nbbody'),br=b.getBoundingClientRect();return [].map.call(document.querySelectorAll('.mys-s-talk'),function(e){var r=e.getBoundingClientRect();return r.top>=br.top-0.5&&r.bottom<=br.bottom+0.5;});})()`);
  const top = await vis();
  note('맨 위 통째로 보이는 카드: ' + JSON.stringify(top));
  check(top[0] === true, '맨 위 카드는 통째로 보임');
  await p.eval(`(function(){var b=document.querySelector('.mys-s-nbbody');b.scrollTop=b.scrollHeight;})()`); await p.sleep(500);
  const bot = await vis();
  note('끝에서 통째로 보이는 카드: ' + JSON.stringify(bot));
  check(bot[bot.length - 1] === true, '맨 아래 카드는 통째로 보임');
  await H.snap('talk-bottom');
  /* 스크롤을 멈춘 자리에서 카드가 반쯤 잘려 보이지 않는다(카드에 맞춰 멈춤): 중간 위치에서 놓았을 때 */
  await p.eval(`(function(){var b=document.querySelector('.mys-s-nbbody');b.scrollTop=90;})()`); await p.sleep(600);
  const mid = await g(`(function(){var b=document.querySelector('.mys-s-nbbody');return {snap:getComputedStyle(b).scrollSnapType,st:b.scrollTop};})()`);
  note('중간 스크롤 ' + JSON.stringify(mid));
  finish('shell_notebook');
}
