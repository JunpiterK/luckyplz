/* 놀이 도중에 나갔다 오기 · 처음부터 다시 · '건너뛰기' 단추 — 엔진이 남긴 듣개가 다음 놀이의 누름을 먹지 않는지(2026-12-24 심사에서 나온 고장).
     ONLY=skip    풀어 본 화에서 놀이마다 '건너뛰기' 를 진짜로 눌러 넘어가는지
     ONLY=leave   놀이를 조금 만지다가 메뉴 → 나가기, 이어서 보관장을 끝까지 푼다. 남은 듣개 수도 센다
     ONLY=again   놀이를 조금 만지다가 메뉴 → 이 화 처음부터, 이어서 보관장
     ONLY=keys    키보드: 시트가 떠 있을 때·메뉴 단추에 초점이 있을 때 놀이가 키를 빼앗지 않는지, 4화 꼬리표를 Enter 로
     T=cabinet,circle(놀이 이름만) V=p|s|l|d L=ko|en
     SLOT=a ONLY=leave node scripts/frontier/shot.mjs scripts/mystery/tests/s1_leave.steps.mjs --timeout 300 */
import { solve, press } from './s1_toys.mjs';
const E = process.env, only = E.ONLY || 'skip', out = 'C:/code/python/luckyplz_art/mystery_s1/shots';
const VS = { p: [390, 844], s: [320, 568], l: [412, 915], m: [360, 640], d: [1280, 900] }, V = VS[E.V || 'p'], lang = E.L || 'ko';
const EP = { link: 1, cabinet: 1, circle: 2, knock: 3, rub: 4, star: 4, rebut: 5, envelope: 5, glimpse: 5, twoclocks: 6, ratio: 6, pull: 6, rewind: 6, lever: 6, overlay: 6, pendulum: 6, stars: 6, returns: 6, hang: 6 };
const names = (E.T || Object.keys(EP).join(',')).split(',');
export default async function (p) {
  if (p.cdp) { await p.cdp('Network.enable', {}); await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google*', '*gstatic*'] }); }
  const tapOn = (sel) => press(p, sel, E.V === 'd');
  let bad = 0; const no = (s) => { bad++; console.log('  실패:', s); };
  const fresh = async (solved) => {
    await p.open(`/games/mystery/?dev=1&lang=${lang}`, { w: V[0], h: V[1], dpr: 1, settle: 1100, clear: true });
    await p.eval(`(function(){ if(${solved ? 1 : 0}) MYS.s1.save.put(function(d){for(var i=1;i<7;i++)d.ep[i]={s:3,miss:0,ms:200000};d.guess=84600;});
      if(!window.__live){ var A=EventTarget.prototype.addEventListener,R=EventTarget.prototype.removeEventListener; window.__live=[];
        EventTarget.prototype.addEventListener=function(t,f,o){ if(this===document||this===window||(this.classList&&this.classList.contains('s1-toy'))) __live.push([this,t,f]); return A.call(this,t,f,o); };
        EventTarget.prototype.removeEventListener=function(t,f,o){ var me=this; __live=__live.filter(function(x){return !(x[0]===me&&x[1]===t&&x[2]===f);}); return R.call(this,t,f,o); }; } })()`);
  };
  const go = async (name) => {
    if (name === 'link') { await p.eval(`MYS.s1.menu.go(1,{scene:'lobby'})`); await p.sleep(1600); await p.eval(`void MYS.s1.runToy('link',[22*3600+43*60])`); }      // @hook 이 부르는 놀이(대본에 @toy 로 적혀 있지 않다)
    else await p.eval(`MYS.s1.menu.go(${EP[name]},{toy:'${name}'})`);
    for (let i = 0; i < 60; i++) { if (await p.eval(`(function(){var t=document.querySelector('.s1-toy.t-${name}');return !!(t&&!t.hidden&&MYS.s1.run.toy&&MYS.s1.run.toy.name==='${name}'&&MYS.s1.run.toy.alive());})()`)) return true; await p.sleep(120); }
    no(name + ' 이 안 떴다'); return false;
  };
  const has = (sel) => p.eval(`(function(){var b=document.querySelector(${JSON.stringify(sel)});return !!b&&!b.hidden&&b.offsetParent!==null;})()`);
  const poke = async () => { const x = V[0] / 2, y = V[1] * 0.45; if (E.V === 'd') { await p.mouse(x, y, 'mouseMoved'); await p.mouse(x, y, 'mousePressed'); await p.mouse(x + 30, y + 8, 'mouseMoved', true); await p.mouse(x + 30, y + 8, 'mouseReleased'); } else { await p.touch('touchStart', x, y); await p.touch('touchMove', x + 30, y + 8); await p.touch('touchEnd', x + 30, y + 8); } };
  const chip = () => p.eval(`(function(){var c=MYS.s1.hud.clock;return c.style.visibility+'|'+c.className;})()`);

  if (only === 'skip') for (const name of names) {
    await fresh(true); if (!(await go(name))) continue; let on = false;
    for (let i = 0; i < 30 && !on; i++) { on = await has('.s1-toy .s1-help'); if (!on) await p.sleep(120); }
    if (!on) { console.log(name, '건너뛰기 단추가 없다'); no(name); continue; }
    await p.sleep(250); await p.shot(`${out}/leave_skip_${name}.png`); const t0 = Date.now(); await tapOn('.s1-help'); let end = false;
    for (let i = 0; i < 90 && !end; i++) { end = !(await p.eval(`!!MYS.s1.run.toy&&MYS.s1.run.toy.name==='${name}'&&MYS.s1.run.toy.alive()`)); if (!end) await p.sleep(120); }
    console.log(name, end ? '넘어감 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's' : '안 넘어감'); if (!end) { await p.shot(`${out}/leave_stuck_${name}.png`); no(name + ' 건너뛰기'); }
  }
  if (only === 'leave' || only === 'again') for (const name of names) {
    await fresh(false); const n0 = await p.eval('__live.length'); if (!(await go(name))) continue; await p.sleep(700); await poke(); await p.sleep(420);      // 사람이 손을 옮기는 시간(크롬은 튕긴 직후 0.1초 안의 누름을 버린다)
    const n1 = await p.eval('__live.length'); await tapOn('.s1-ib[data-k=menu]'); await p.sleep(420);
    await tapOn(only === 'leave' ? '.s1-sheet [data-k=list]' : '.s1-sheet [data-k=again]'); await p.sleep(700);
    const n2 = await p.eval('__live.length'), home = await has('.s1-home'), c = await chip(), gone = await p.eval('MYS.s1.run.toyOff==null');
    if (n2 > n0) no(`${name}: 듣개 ${n0} → 놀이 ${n1} → 나간 뒤 ${n2}`); if (only === 'leave' && !home) no(name + ': 첫 화면이 아니다'); if (c.split('|')[0] || /empty|near|jump/.test(c)) no(`${name}: 윗줄 시계가 이상하다 ${c}`); if (!gone) no(name + ': toyOff 가 남았다');
    if (!(await go('cabinet'))) continue; await p.sleep(600); let ok = false; try { ok = await solve(p, 'cabinet', { w: V[0], h: V[1], mouse: E.V === 'd', shot: async () => {} }); } catch (e) { no(name + ' 뒤 보관장 ' + String(e.message || e).slice(0, 90)); }
    console.log(name, `듣개 ${n0}/${n1}/${n2}`, ok ? '→ 보관장 풀림' : '→ 보관장 막힘'); if (!ok) { await p.shot(`${out}/leave_after_${name}.png`); no(name + ' 뒤 보관장이 안 풀린다'); }
  }
  if (only === 'keys') {
    const K = async (k, code, vk) => { const o = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }, tx = k === 'Enter' ? '\r' : k === ' ' ? ' ' : /^\d$/.test(k) ? k : null; await p.cdp('Input.dispatchKeyEvent', Object.assign({ type: tx ? 'keyDown' : 'rawKeyDown' }, tx ? { text: tx } : {}, o)); await p.cdp('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, o)); };      // 글자(text)가 있어야 단추가 Enter 로 눌린다
    await fresh(false); await go('envelope'); await p.sleep(700); await tapOn('.s1-ib[data-k=menu]'); await p.sleep(420); await K('Enter', 'Enter', 13); await p.sleep(300);
    if (!(await p.eval('MYS.s1.run.toy&&MYS.s1.run.toy.alive()&&MYS.s1.save.get().guess==null'))) no('시트가 떠 있는데 Enter 가 봉투를 봉했다'); else console.log('시트 뒤 봉투: 키가 새지 않는다');
    await p.eval(`(function(){var x=document.querySelector('.s1-sheet .x');if(x)x.click();document.querySelector('.s1-ib[data-k=menu]').focus();})()`); await p.sleep(300); await K('Enter', 'Enter', 13); await p.sleep(400);
    if (!(await has('.s1-sheet')) || (await p.eval('MYS.s1.save.get().guess!=null'))) no('메뉴 단추에서 Enter 가 메뉴를 열지 못했다'); else console.log('메뉴 단추의 Enter: 메뉴가 열린다');
    await fresh(false); await p.eval(`MYS.s1.menu.go(4,{scene:'page'})`); let got = false;
    for (let i = 0; i < 160 && !got; i++) { got = await p.eval(`!!document.querySelector('.s1-card[data-ok="1"]')`); if (got) break; if (await p.eval(`!!document.querySelector('.s1-pick .s1-tag')&&!document.querySelector('.s1-pick').hidden`)) await K('1', 'Digit1', 49); else await K(' ', 'Space', 32); await p.sleep(160); }
    if (!got) no('4화 꼬리표 고르기까지 키보드로 못 갔다'); else { await p.eval(`document.querySelector('.s1-card[data-ok="1"]').focus()`); await K('Enter', 'Enter', 13); await p.sleep(900); if (await has('.s1-sheet')) no('꼬리표가 Enter 로 안 골라진다'); else console.log('꼬리표: Enter 로 골라진다'); }
    await fresh(false); await go('cabinet'); await p.sleep(700); for (let i = 0; i < 3; i++) { await K('ArrowDown', 'ArrowDown', 40); await K('Enter', 'Enter', 13); await p.sleep(700); }
    let two = false; for (let i = 0; i < 30 && !two; i++) { two = await p.eval(`document.querySelectorAll('.t-cabinet .bw').length===3`); if (!two) await p.sleep(150); }
    if (!two) no('보관장 선반이 키보드로 안 쓸린다'); else { await p.sleep(900); await p.eval(`MYS.dev.el('toy.cabinet.ok').focus()`); await K('Enter', 'Enter', 13); await p.sleep(300); if (!(await p.eval(`!!document.querySelector('.t-cabinet .bw.win')`))) no('초점이 놓인 시계가 Enter 로 안 골라진다'); else console.log('보관장: 초점이 놓인 시계가 골라진다'); }
  }
  console.log(only, E.V || 'p', lang, bad ? '실패 ' + bad : '모두 통과', '· 오류', JSON.stringify((p.errors || []).slice(0, 5)), JSON.stringify(await p.eval('__mys.errors')));
}
