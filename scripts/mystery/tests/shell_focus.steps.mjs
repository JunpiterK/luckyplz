/* shell: 키보드 초점(S4) — 조사 화면에서 Tab 으로 닿는 모든 곳에 눈에 보이는 고리가 있고, 순서는 윗줄 → 장면 → 아랫줄.
   고리 = 실제 계산된 outline(3px 이상, none 아님) 또는 box-shadow. 실행: node scripts/frontier/shot.mjs scripts/mystery/tests/shell_focus.steps.mjs --timeout 280 */
import { check, note, finish, OUT } from './_drive.mjs';
import * as R from './_round.mjs';
const KEY = (p, mods) => async (k, code, vk) => {
  await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods || 0 });
  await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods || 0 });
};
const DESC = `(function(){ var a=document.activeElement; if(!a||a===document.body) return null; var mine=a.closest&&a.closest('.mys'); if(!mine) return {out:1};
  var cs=getComputedStyle(a), r=a.getBoundingClientRect();
  var region = a.closest('.mys-s-top,.mys-s-pop')?0 : a.closest('.mys-s-bot')?2 : 1;
  var ow=parseFloat(cs.outlineWidth)||0, ring = cs.outlineStyle!=='none' && ow>=3, halo = cs.boxShadow!=='none';
  /* 고리 바깥 끝(윤곽 + 틈 2 + 3px)이 게임 상자 밖으로 잘리지 않는가 */
  var m=document.querySelector('.mys').getBoundingClientRect(); var pad=ow+(parseFloat(cs.outlineOffset)||0);
  var inside = r.left-pad>=m.left-0.5 && r.right+pad<=m.right+0.5 && r.top-pad>=m.top-0.5 && r.bottom+pad<=m.bottom+0.5;
  var nm = (a.getAttribute('data-spot')||'') ? 'spot.'+a.getAttribute('data-spot') : a.tagName.toLowerCase()+'.'+String(a.className&&a.className.baseVal!==undefined?a.className.baseVal:a.className).trim().split(/\\s+/).slice(0,2).join('.');
  return {n:nm,box:[Math.round(m.left),Math.round(m.top),Math.round(m.right),Math.round(m.bottom)],bb:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)],region:region,ring:ring,halo:halo,oc:cs.outlineColor,ow:ow,w:Math.round(r.width),h:Math.round(r.height),inside:inside,x:Math.round(r.left),y:Math.round(r.top)};})()`;
const ENDS = `(function(){ var l=[].filter.call(document.querySelectorAll('.mys button,.mys [tabindex="0"],.mys a[href],.mys input,.mys select,.mys textarea'),function(e){ if(e.disabled||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden'||e.closest('[hidden]')) return false; return true; });
  l.forEach(function(e){ e.removeAttribute('data-fend'); }); if(l.length){ l[0].setAttribute('data-fend','first'); l[l.length-1].setAttribute('data-fend','last'); } return l.length; })()`;
export default async function (p) {
  const run = R.newRun(p, 'shell_focus', { lang: 'ko', seed: 7, w: 1280, h: 800, input: 'mouse', dpr: 1 });
  const { H } = run;
  await R.open(run); await R.pins(run);
  const tab = KEY(p, 0), stab = KEY(p, 8);
  const g = async () => JSON.parse(await p.eval('JSON.stringify(' + DESC + ')'));
  await p.eval(`document.activeElement&&document.activeElement.blur&&document.activeElement.blur(); 0`);
  await tab('Tab', 'Tab', 9); await p.sleep(120);
  const first = await g(); note('첫 Tab(초점 없음) → ' + JSON.stringify(first));
  check(first && first.region === 1, '초점이 없을 때 첫 Tab 은 장면(표식)에서 시작');
  /* 게임 안 Tab 정거장의 처음·끝 표시를 해 두고, 그 사이만 걷는다(밖으로 나가면 브라우저가 창 밖으로 보내 자리 비움 창이 뜬다) */
  const nStops = await p.eval(ENDS); note('게임 안 Tab 가능 요소 ' + nStops + '개');
  const atEnd = async (w) => p.eval(`document.activeElement&&document.activeElement.getAttribute('data-fend')==='${w}'`);
  /* 뒤로: 윗줄(처음 요소까지) */
  const back = [];
  for (let i = 0; i < 20; i++) { if (await atEnd('first')) break; await stab('Tab', 'Tab', 9); await p.sleep(90); const d = await g(); if (!d || d.out) break; back.push(d); }
  back.reverse();
  /* 앞으로: 첫 표식에서 끝까지 */
  await p.eval(`MYS.dev.el('spot.corridor_clock').focus(); 0`); await p.sleep(100);
  const fwd = [await g()];
  for (let i = 0; i < 40; i++) { if (await atEnd('last')) break; await tab('Tab', 'Tab', 9); await p.sleep(90); const d = await g(); if (!d || d.out) break; fwd.push(d); }
  const all = back.concat(fwd);
  note('Tab 순서: ' + all.map(d => d.n + '[' + d.region + ']').join(' > '));
  await H.settleAway();
  check(all.length >= 12, 'Tab 정거장 ' + all.length + '곳(윗줄·표식·단서·아랫줄)');
  const regions = all.map(d => d.region);
  const sorted = regions.every((r, i) => i === 0 || r >= regions[i - 1]);
  check(sorted, 'Tab 순서가 윗줄(0) → 장면(1) → 아랫줄(2): ' + regions.join(''));
  check(regions.includes(0) && regions.includes(1) && regions.includes(2), '세 구역이 모두 Tab 으로 닿는다');
  const bad = all.filter(d => !(d.ring && d.halo));
  check(!bad.length, '모든 정거장에 고리(outline>=3px)와 후광(box-shadow)이 있다 — 없는 곳: ' + bad.map(d => d.n + ' oc=' + d.oc).join(' ; '));
  const clip = all.filter(d => !d.inside);
  check(!clip.length, '고리가 게임 상자 밖으로 잘리지 않는다 — 잘리는 곳: ' + clip.map(d => d.n + ' el=' + d.bb + ' box=' + d.box).join(' ; '));
  const small = all.filter(d => d.region === 1 && /^spot\./.test(d.n) && (d.w < 40 || d.h < 40));
  check(!small.length, '표식 단추가 44px 안팎: ' + small.map(d => d.n + ' ' + d.w + 'x' + d.h));
  /* 시계 자리 표식에 초점을 두고 한 장(눈으로 확인) */
  await p.eval(`MYS.dev.el('spot.corridor_clock').focus(); 0`); await tab('Tab', 'Tab', 9); await stab('Tab', 'Tab', 9); await p.sleep(200);
  const clock = await g(); note('시계 표식 초점: ' + JSON.stringify(clock));
  check(clock && clock.ring && clock.halo, '복도 시계 표식에 고리·후광');
  await H.snap('focus-clock');
  /* 시트 안(수첩): 탭·카드·시트 단추도 고리가 있다 */
  await p.eval(`document.activeElement&&document.activeElement.blur(); 0`);
  await H.T('btn.notebook', { wait: 700, mouse: true });
  await H.T('tab.talk', { wait: 500, mouse: true });
  const sheet = [];   /* 마우스로 누른 탭은 focus-visible 이 아니라서 첫 곳은 빼고 Tab 으로 닿은 곳만 본다 */
  for (let i = 0; i < 10; i++) { await tab('Tab', 'Tab', 9); await p.sleep(80); const d = await g(); if (!d || d.out) break; sheet.push(d); }
  note('수첩 안 Tab: ' + sheet.map(d => d.n).join(' > '));
  check(sheet.length >= 4, '수첩 안 Tab 정거장 ' + sheet.length);
  const sb = sheet.filter(d => !d.ring);
  check(!sb.length, '수첩 안 모든 정거장에 고리 — 없는 곳: ' + sb.map(d => d.n).join(' ; '));
  await H.snap('focus-notebook');
  finish('shell_focus');
}
