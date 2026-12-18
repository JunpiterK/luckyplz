/* 그룹 미스터리 — 방 안 화면 배치 시험(UI 담당): 방 알약(.lpr-hud) × 윗줄·램프, 대기실 하단 바·채팅 입력, 자리 비움 창(G), 지목 안내 줄(D).
   방장(360x780 ko) + 게스트(320x568 en) 2장, 로컬 릴레이(PORT=8761)만 쓴다. group_lib.mjs 는 읽기만 한다.
   실행: MYS_OUT=<폴더> node scripts/mystery/tests/group_hud.mjs   (ONLY=lobby,top,away,accuse 로 고른다) */
import * as D from './group_lib.mjs';
import { fails as dfails } from './_drive.mjs';
import * as RR from './_round.mjs';
const { sleep, J, OUT } = D;
const L = await D.mpLoad();
const { ok } = L;
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (g) => !ONLY.length || ONLY.includes(g);
const PORT = +(process.env.PORT || 8761);
const MT = '&mt=150000,60000';
const relay = await L.startRelay({ port: PORT });
const E = new L.Edge(relay.base);
await E.start();
const pages = [];
const dev = async (label, o) => { const P = await D.newDevice(L, E, label, o); pages.push(P); return P; };
const url = (code, key, extra) => '/games/mystery/index.html?dev=1' + MT + '&r=' + code + (extra || '') + key;
const BOX = `(function(sel){var e=document.querySelector(sel);if(!e)return null;var r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,vis:r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none'};})`;
const box = (P, sel) => P.ev(`JSON.stringify(${BOX}(${J(sel)}))`).then(JSON.parse);
const hit = (a, b) => !(a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t + 0.5 || b.b <= a.t + 0.5);
const topAt = (P, x, y) => P.ev(`(function(){var e=document.elementFromPoint(${x},${y});return e?(e.className&&e.className.baseVal!==undefined?e.className.baseVal:e.className)+'|'+e.tagName:null})()`);
let H, A;
try {
  H = await dev('H', { nick: 'Hana', w: 360, h: 780, lang: 'ko' });
  await H.nav('/games/mystery/index.html?dev=1' + MT + '&lang=ko');
  await H.wait('window.__mys&&MYS.entry.shown()', 20000);
  await D.tapName(H, 'entry.group', 900);
  await H.wait(`!!document.querySelector('.lpr-sheet .lpr-btn.go')`, 10000);
  await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 900);
  await D.tapSel(H, '.lpr-sheet .lpr-btn.go', 2500);
  await H.wait(`MYS.room.active()&&MYS.room.isHost()&&!!document.querySelector('.lpr-lobby')`, 20000);
  const inv = await H.ev(`MYS.room.room().inviteUrl()`);
  const m = /\/r\/([0-9A-Z]{6})\?g=mystery(#.*)$/.exec(inv);
  const code = m && m[1], key = m && m[2];
  A = await dev('A', { nick: 'Aria', w: 320, h: 568, lang: 'en' });
  await A.nav(url(code, key, '&lang=en'));
  await A.wait(`MYS.room.active()`, 30000);
  await sleep(1500);

  /* ───── 대기실: 채팅 입력·보내기가 붙박이 줄에 가리지 않고, 시작/준비가 보이고, 명단이 스크롤로 닿고, 제목이 안 잘리고, 메신저 단추가 머리 줄 옆 ───── */
  if (want('lobby')) {
    for (const P of [H, A]) {
      await D.snap(P, 'lobby_' + P.label + '_' + P.dev.w);
      const g = JSON.parse(await P.ev(`(function(){function b(s){var e=document.querySelector(s);if(!e)return null;var r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom};}
        var lb=document.querySelector('.lpr-lobby .lpr-lb'),gn=document.querySelector('.lpr-lobby .lpr-gn');
        function top(s){var e=document.querySelector(s);if(!e)return null;var r=e.getBoundingClientRect();var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t));}
        return JSON.stringify({H:innerHeight,W:innerWidth,ft:b('.lpr-lobby .lpr-ft'),go:b('.lpr-lobby .lpr-ft .lpr-btn.go'),inp:b('.lpr-lobby .lpr-chat-in'),send:b('.lpr-lobby .lpr-chat-form .lpr-btn'),body:b('.lpr-lobby .lpr-body'),
          head:b('.lpr-lobby .lpr-hd'),bub:b('#lpMessengerLauncher'),gn:gn&&[gn.scrollWidth,gn.clientWidth],lb:lb&&[lb.clientHeight,lb.scrollHeight],
          hitInp:top('.lpr-lobby .lpr-chat-in'),hitSend:top('.lpr-lobby .lpr-chat-form .lpr-btn'),hitGo:top('.lpr-lobby .lpr-ft .lpr-btn.go')})})()`));
      const tag = P.label + '@' + g.W;
      ok('LB1 ' + tag, g.inp && g.send && g.inp.b <= g.ft.t + 1 && g.send.b <= g.ft.t + 1 && g.hitInp && g.hitSend, '대기실 채팅 입력·보내기가 붙박이 줄 위에 온전히 보이고 눌린다', J(g));
      ok('LB2 ' + tag, g.go && g.go.b <= g.H + 0.5 && g.hitGo, '시작/준비 단추가 늘 보이고 눌린다');
      ok('LB3 ' + tag, g.gn && g.gn[0] <= g.gn[1] + 1, '방 제목이 말줄임 없이 다 보인다', J(g.gn));
      const hd = await P.ev(`(function(){var h=document.querySelector('.lpr-lobby .lpr-hd'),bub=document.querySelector('#lpMessengerLauncher');if(!h||!bub)return 'none';var bb=bub.getBoundingClientRect(),cs=[].map.call(h.children,function(c){return c.getBoundingClientRect()}).filter(function(r){return r.width});return cs.some(function(r){return r.left<bb.right&&r.right>bb.left&&r.top<bb.bottom&&r.bottom>bb.top})?'overlap':'clear'})()`);
      ok('LB4 ' + tag, hd !== 'overlap', '머리 줄 안 어떤 칸도 메신저 단추 아래에 놓이지 않는다', hd);
      await P.ev(`(function(){var lb=document.querySelector('.lpr-lobby .lpr-lb');lb.scrollTop=lb.scrollHeight;return 1})()`); await sleep(250);
      const bd = await P.ev(`(function(){var e=document.querySelector('.lpr-lobby .lpr-list .lpr-m:last-child');if(!e)return null;e.scrollIntoView({block:'nearest'});var r=e.getBoundingClientRect(),f=document.querySelector('.lpr-lobby .lpr-ft').getBoundingClientRect();return r.bottom<=f.top+1&&r.top>=0})()`);
      ok('LB6 ' + tag, bd === true, '스크롤하면 마지막 참가자까지 닿는다');
      await P.ev(`(function(){var lb=document.querySelector('.lpr-lobby .lpr-lb');lb.scrollTop=0;return 1})()`);
    }
  }
  const pins = async (P) => { for (let i = 0; i < 8; i++) { const w = await D.where(P, 'onboard.next'); if (!w) break; await D.tapName(P, 'onboard.next', 350); } };
  const STARTED = want('top') || want('away') || want('accuse') || want('screens');
  if (STARTED) {
    await D.tapSel(H, '.lpr-lobby .lpr-ft .lpr-btn.go', 300);
    await Promise.all([H, A].map(P => P.wait(`MYS.state.phase==='investigate'`, 20000)));
    await sleep(1200);
    await pins(H); await pins(A);
    await sleep(800);
  }

  /* ───── 윗줄: 햄버거·타이머·사진 계수·램프·방 알약 다섯 상자가 안 겹치고, 램프·알약이 각자 눌린다 ───── */
  const TOPB = `(function(){function b(e){if(!e)return null;var r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};}
    var top=document.querySelector('.mys-s-top');return JSON.stringify({W:innerWidth,menu:b(top.querySelector('button')),timer:b(top.querySelector('.mys-s-chip')),photos:b(top.querySelector('.mys-s-photos')),lamp:b(top.querySelector('.mys-s-lamp')),pill:b(document.querySelector('.lpr-hud')),
      pillCls:(document.querySelector('.lpr-hud')||{}).className,pw:getComputedStyle(document.querySelector('.mys')).getPropertyValue('--mys-pill-w'),timerTxt:top.querySelector('.mys-s-chip').textContent,timerClip:(function(e){return e.scrollWidth>e.clientWidth+1})(top.querySelector('.mys-s-chip'))});})()`;
  const inter = (a, b) => a && b && hit(a, b);
  const checkTop = async (P, tag) => {
    const g = JSON.parse(await P.ev(TOPB));
    const names = ['menu', 'timer', 'photos', 'lamp', 'pill'], bad = [];
    for (let i = 0; i < 5; i++) for (let k = i + 1; k < 5; k++) if (inter(g[names[i]], g[names[k]])) bad.push(names[i] + '×' + names[k]);
    ok('TOP1 ' + tag, g.pill && g.pill.w > 0 && !bad.length, '윗줄 다섯 상자(햄버거·타이머·사진 계수·램프·방 알약)가 안 겹친다', J({ bad, g }));
    ok('TOP2 ' + tag, g.pill && g.pill.h >= 28 && g.pill.l > g.lamp.r, '알약은 램프 오른쪽(램프 가장자리 밖)에 있다', J({ pill: g.pill, lamp: g.lamp }));
    ok('TOP3 ' + tag, !g.timerClip, '타이머 글자가 잘리지 않는다', g.timerTxt);
    const cx = (g.lamp.l + g.lamp.r) / 2, cy = (g.lamp.t + g.lamp.b) / 2;
    const el0 = await P.ev(`(function(){var e=document.elementFromPoint(${cx},${cy});var l=e&&e.closest('.mys-s-lamp');return l?'lamp':(e?(e.className.baseVal!==undefined?e.className.baseVal:e.className)+'|'+e.tagName:'null')})()`);
    ok('TOP4 ' + tag, el0 === 'lamp', '램프 한가운데를 누르면 맨 위 요소가 램프다', el0);
    return g;
  };
  const lampOpens = async (P, tag) => {
    await P.ev(`(function(){var t=document.querySelector('.mys-s-toast');if(t){t.classList.remove('on');t.textContent='';}return 1})()`);
    const w = await D.where(P, 'btn.hint'); if (!w) { ok('TOP5 ' + tag, false, '램프가 보이는 단추 목록에 없다'); return; }
    await P.p.tap(w.x + w.w / 2, w.y + w.h / 2); await sleep(500);
    const r = await P.ev(`(function(){var t=document.querySelector('.mys-s-toast'),c=document.querySelector('.mys-s-hint');return JSON.stringify({toast:!!t&&t.classList.contains('on')&&!!t.textContent,card:!!c,txt:(t&&t.textContent)||''})})()`);
    const o = JSON.parse(r);
    ok('TOP5 ' + tag, o.toast || o.card, '램프를 누르면 귀띔(카드 또는 안내 줄)이 열린다', r);
    await P.ev(`(function(){try{MYS.shell.hints.hide()}catch(e){};var t=document.querySelector('.mys-s-toast');if(t)t.classList.remove('on');return 1})()`);
  };
  const pillOpens = async (P, tag) => {
    const w = await box(P, '.lpr-hud'); const cx = (w.l + w.r) / 2, cy = (w.t + w.b) / 2;
    await P.p.tap(cx, cy); await sleep(700);
    const open = await P.ev(`!!document.querySelector('.lpr-sheet')`);
    ok('TOP6 ' + tag, open, '알약을 누르면 방 시트가 열린다');
    await P.ev(`(function(){var x=document.querySelector('.lpr-sheet .lpr-x');if(x)x.click();return 1})()`); await sleep(500);
    /* 알약 터치 면 44px: 알약 + ::before(-6px) */
    const hh = await P.ev(`(function(){var e=document.querySelector('.lpr-hud');var r=e.getBoundingClientRect();var pts=[[r.left-5,r.top+r.height/2],[r.right+5,r.top+r.height/2],[r.left+r.width/2,r.top-5],[r.left+r.width/2,r.bottom+5]];return JSON.stringify(pts.map(function(p){var t=document.elementFromPoint(p[0],p[1]);return [Math.round(p[0]),Math.round(p[1]),!!t&&(t===e||e.contains(t)),t&&(t.className.baseVal!==undefined?t.className.baseVal:t.className)]}))})()`);
    if (JSON.parse(hh).some(x => !x[2])) console.log('  sweep', await P.ev(`(function(){var e=document.querySelector('.lpr-hud'),r=e.getBoundingClientRect(),o=[];for(var d=-8;d<=14;d+=2){var t=document.elementFromPoint(r.right+d,r.top+16);o.push(d+':'+(t===e||e.contains(t)?'P':'x'))}var cs=getComputedStyle(e,'::before');return o.join(' ')+' | before '+cs.left+' '+cs.top+' '+cs.width+' '+cs.height+' '+cs.position+' '+cs.pointerEvents+' | pill '+getComputedStyle(e).overflow+' '+r.width+'x'+r.height})()`));
    ok('TOP7 ' + tag, JSON.parse(hh).every(x => x[2]), '알약 둘레 5px 밖까지 알약이 눌린다(터치 면 44px)', hh);
  };
  if (want('top')) {
    for (const P of [A, H]) {
      const tag = P.label + '@' + P.dev.w + P.dev.lang;
      await D.snap(P, 'top_invest_' + P.label + '_' + P.dev.w);
      await checkTop(P, tag);
      await lampOpens(P, tag);
      await pillOpens(P, tag);
      /* 인원 두 자리 + 안 읽은 채팅 배지: 알약이 커져도 안 겹친다 */
      await P.ev(`(function(){var h=document.querySelector('.lpr-hud');h.querySelector('.n').textContent='👥12';var u=h.querySelector('.u');u.textContent='9+';u.classList.add('on');return 1})()`);
      await sleep(400);
      await D.snap(P, 'top_invest12_' + P.label + '_' + P.dev.w);
      await checkTop(P, tag + ' 12명+배지');
      await lampOpens(P, tag + ' 12명+배지');
    }
  }
  /* ───── G: 방 판에서 탭을 3초 숨겼다 돌아와도 '일시정지됨' 창이 뜨지 않는다(방 시계는 안 멈춘다) ───── */
  if (want('away')) {
    for (const P of [A, H]) {
      const tag = P.label + '@' + P.dev.w + P.dev.lang;
      const reg = await P.ev(`JSON.stringify({mode:MYS.state.mode,phase:MYS.state.phase,active:MYS.dev.away?MYS.dev.away.isActive():null})`);
      await P.hide(false); await sleep(3000); await P.show(); await sleep(900);
      /* 창 초점만 잃었다 돌아오는 길(다른 창 클릭·알림창)도 같다 */
      await sleep(400); await P.ev(`window.dispatchEvent(new Event('blur'));1`); await sleep(1500); await P.ev(`window.dispatchEvent(new Event('focus'));1`); await sleep(700);
      const ov2 = await P.ev(`!!document.querySelector('.lp-ap-ov.on')`);
      ok('AWAY3 ' + tag, !ov2, '창 초점을 잃었다 돌아와도(blur→focus) 일시정지 창이 안 뜬다');
      await D.snap(P, 'away_back_' + P.label + '_' + P.dev.w);
      const ov = await P.ev(`JSON.stringify({on:!!document.querySelector('.lp-ap-ov.on'),txt:(document.querySelector('.lp-ap-ov.on .lp-ap-t')||{}).textContent||'',left:(MYS.clock&&MYS.clock.now)?MYS.clock.now():null,t0:MYS.state.t0,dur:MYS.state.dur})`);
      const o = JSON.parse(ov);
      ok('AWAY1 ' + tag, !o.on, '방 판에서 숨겼다 돌아와도 "일시정지됨/Paused" 창이 뜨지 않는다', reg + ' ' + ov);
      const left = (await D.st(P)).left;
      ok('AWAY2 ' + tag, left == null || left > 0, '돌아온 뒤에도 방 시계는 흐르고 있다(남은 시간 > 0)', String(left));
    }
  }

  /* ───── 그 밖 방 안 화면: 아랫줄 [지목] 글자, 확대 알약·알림 × 방 알약, 지목 화면(D 안내 줄·머리 줄), 공개·결과 ───── */
  const tr = (P) => P.ev(`JSON.stringify({c:MYS.state.round.c,l:MYS.state.round.l,hide:MYS.state.round.hide})`).then(JSON.parse);
  const rr = (P, tag) => RR.newRun(P.p, tag, { lang: P.dev.lang, w: P.dev.w, h: P.dev.h, audit: false, snap: false });
  if (want('screens')) {
    for (const P of [A, H]) {
      const tag = P.label + '@' + P.dev.w + P.dev.lang;
      const g = JSON.parse(await P.ev(`(function(){var b=document.querySelector('.mys-s-bacc'),t=b&&b.querySelector('.tx');if(!b||!t)return 'null';var br=b.getBoundingClientRect(),tr=t.getBoundingClientRect();return JSON.stringify({bl:br.left,br:br.right,tl:tr.left,tr:tr.right,tw:t.scrollWidth,cw:t.clientWidth,txt:t.textContent,w:br.width,h:br.height})})()`));
      ok('SCR1 ' + tag, g && g.tl >= g.bl + 2 && g.tr <= g.br - 2 && g.tw <= g.cw + 1, '아랫줄 [지목] 글자가 단추 안쪽 여백을 두고 들어간다', J(g));
      await D.snap(P, 'screens_stage_' + P.label + '_' + P.dev.w);
    }
    /* 확대 알약: 알림이 떠 있어도 방 알약과 안 겹친다 */
    for (const P of [A, H]) {
      const tag = P.label + '@' + P.dev.w + P.dev.lang;
      await P.ev(`MYS.shell.toast('Sample toast text that is long enough to wrap on a small phone screen',{ms:4000});1`); await sleep(500);
      const pill = await box(P, '.lpr-hud'), tt = await box(P, '.mys-s-toast');
      ok('SCR2 ' + tag, pill && tt && !hit(pill, tt), '알림(토스트)이 방 알약과 겹치지 않는다', J({ pill, tt }));
      const pz = await box(P, '.mys-v-pz');
      if (pz && pz.vis) ok('SCR3 ' + tag, !hit(pill, pz), '확대 알약이 방 알약과 겹치지 않는다', J({ pill, pz }));
      await D.snap(P, 'screens_toast_' + P.label + '_' + P.dev.w);
    }
    /* 시계 자리에서 서서 보기 → 확대 창 */
    for (const P of [A, H]) {
      const run0 = rr(P, 'z' + P.label);
      try {
        await run0.H.T('spot.corridor_clock', { wait: 1500 });
        await run0.H.T('btn.stand', { wait: 1800 });
        await run0.H.T('chip.eye.toby', { wait: 500 });
        await D.snap(P, 'screens_pano_' + P.label + '_' + P.dev.w);
        const pz = await box(P, '.mys-v-pz'), pill = await box(P, '.lpr-hud');
        if (pz && pz.vis) ok('SCR3b ' + P.label, !hit(pill, pz), '파노 확대 알약이 방 알약과 겹치지 않는다', J({ pill, pz }));
        await run0.H.T('hot.window', { wait: 1500 });
        await D.snap(P, 'screens_zoom_' + P.label + '_' + P.dev.w);
        const z = await P.ev(`(function(){var out=[];['.mys-v-zbar','.mys-v-zpill','.mys-v-pz','.mys-s-toast'].forEach(function(s){var e=document.querySelector(s);if(e){var r=e.getBoundingClientRect();out.push([s,Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)])}});return JSON.stringify(out)})()`);
        const pill2 = await box(P, '.lpr-hud');
        const zr = JSON.parse(z).filter(x => x[0] !== '.mys-s-toast').map(x => ({ l: x[1], t: x[2], r: x[3], b: x[4] }));
        ok('SCR4 ' + P.label, zr.every(r => !hit(pill2, r)), '확대 창의 알약·막대가 방 알약과 겹치지 않는다', z + ' ' + J(pill2));
        await run0.H.T('btn.place', { wait: 600 });
        for (const id of ['hale', 'oscar', 'hannah', 'maya']) await run0.H.T('chip.stand.' + id, { wait: 250 });
        await run0.H.T('shutter', { wait: 1400 });
        const trr = await tr(P);
        await RR.claimPhoto(run0, trr.c);
      } catch (e) { console.log('  zoom flow', P.label, e.message.slice(0, 200)); }
    }
    /* 노트: 방 안에서 열린 수첩 */
    for (const P of [A, H]) { try { await D.tapName(P, 'btn.notebook', 800); await D.snap(P, 'screens_notebook_' + P.label + '_' + P.dev.w); await P.p.key('Escape', 'Escape', 'keyDown', 27); await P.p.key('Escape', 'Escape', 'keyUp', 27); await sleep(500); } catch (e) { console.log('  nb', e.message); } }
  }

  /* ───── 지목 화면: 방에서 "안 고르면 오답" 한 줄(D) · 머리 줄이 방 알약 아래로 안 들어간다 · 이어서 공개(E 꼬리표)·결과 ───── */
  if (want('accuse')) {
    for (const P of [A, H]) {
      const tag = P.label + '@' + P.dev.w + P.dev.lang;
      const opened = await P.ev(`MYS.state.phase==='accuse'||MYS.shell.accuse.open()`);
      await sleep(900);
      await D.snap(P, 'accuse_room_' + P.label + '_' + P.dev.w);
      const g = JSON.parse(await P.ev(`(function(){function b(s){var e=document.querySelector(s);if(!e)return null;var r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,vis:!e.hidden&&r.width>0}}return JSON.stringify({ab:b('.mys-s-accab'),abTxt:(document.querySelector('.mys-s-accab')||{}).textContent,chip:b('.mys-s-acchd .mys-s-chip'),back:b('.mys-s-acchd button'),title:b('.mys-s-acct'),pill:b('.lpr-hud')})})()`));
      ok('ACC0 ' + tag, opened, '지목 화면이 열렸다');
      ok('ACC1 ' + tag, g.ab && g.ab.vis && g.chip && g.chip.vis && g.ab.t >= g.chip.b - 2 && g.ab.t - g.chip.b < 30, '방 지목 화면: 마감 시각 바로 아래에 "안 고르면 오답" 한 줄', J(g));
      ok('ACC2 ' + tag, g.pill && g.chip && !hit(g.pill, g.chip) && !hit(g.pill, g.back) && !hit(g.pill, g.ab), '지목 화면 머리 줄(돌아가기·마감 시각·안내 줄)이 방 알약과 안 겹친다', J(g));
      /* 윗줄 타이머(지목 단계 '마감 m:ss')가 좁은 폭에서 말줄임으로 잘리지 않는다 · 돌아가기 링크 글자는 종이색(대비) — 2차 검증 F1·F3 */
      const g3 = JSON.parse(await P.ev(`(function(){var t=document.querySelector('.mys-s-top .mys-s-chip'),b=document.querySelector('.mys-s-acchd .mys-s-back'),a=document.querySelector('.mys-s-accb'),h=document.querySelector('.mys-s-acct');function br(e){var r=e.getBoundingClientRect();return {t:r.top,b:r.bottom}}return JSON.stringify({clip:t?t.scrollWidth>t.clientWidth+1:null,txt:t&&t.textContent,al:t&&t.getAttribute('aria-label'),m:t&&[t.scrollWidth,t.clientWidth,t.className,getComputedStyle(t).fontSize,getComputedStyle(t).letterSpacing],col:b&&getComputedStyle(b).color,title:h&&br(h),list:a&&br(a)})})()`));
      const rgb = (g3.col || '').match(/\d+/g) || [0, 0, 0];
      ok('ACC3 ' + tag, g3.clip === false && /^\d+:\d\d$/.test(g3.txt || '') && /Closes|마감/.test(g3.al || '') && +rgb[0] > 220 && g3.title && g3.list && g3.list.t >= g3.title.b - 0.5, '지목 단계 윗줄 타이머가 잘리지 않고, 돌아가기 글자는 종이색이며, 제목과 목록 사이가 겹치지 않는다', J(g3));
    }
    /* 제출 → 공개: 결과 행에 나간 사람 표시를 심어 공개 3위 목록이 같은 꼬리표를 다는지 본다(상태 심기 — 실제 나감은 group_online G13 소관) */
    for (const P of [A, H]) await P.ev(`MYS.bus.on('result',function(){try{var r=MYS.state.result&&MYS.state.result.rows;if(r&&r.length>1){r[1].left=true;}}catch(e){}});1`);
    const flow = async (P) => {
      const run0 = rr(P, 'a' + P.label);
      const trr = await tr(P);
      const T0 = run0.H.T;      // 지목 화면이 이미 열려 있다 — [지목] 단추 누르기만 건너뛴다(group_online accuseOpen 과 같다)
      run0.H.T = async (n, op) => (n === 'btn.accuse' ? null : T0(n, op));
      await RR.accuse(run0, { who: trr.c, where: trr.hide, how: true, photoB: false });
    };
    await Promise.all([flow(A), flow(H)]);
    await Promise.all([A, H].map(P => P.wait(`MYS.state.phase==='reveal'||MYS.state.phase==='result'`, 30000).catch(() => null)));
    await sleep(1500);
    await Promise.all([A, H].map(async (P) => {
      const tag = P.label + '@' + P.dev.w + P.dev.lang;
      let seenTop = false;
      for (let k = 0; k < 180; k++) {
        const ph = await P.ev(`MYS.state.phase`);
        if (ph !== 'reveal') break;
        if (k % 20 === 0) console.log('  rv', P.label, k, ph, await P.ev(`JSON.stringify(MYS.shell.reveal.state())`));
        if (k % 30 === 0) await D.snap(P, 'reveal_' + P.label + '_' + P.dev.w + '_' + (k / 30));
        const top = await P.ev(`(function(){var l=document.querySelector('.mys-s-r6 .top');return l&&l.getClientRects().length?l.innerText.replace(/\\n+/g,' | '):null})()`);
        if (top && !seenTop) {
          seenTop = true; await D.snap(P, 'reveal_top3_' + P.label + '_' + P.dev.w);
          ok('REV1 ' + tag, /\((나감|left)\)/.test(top), '공개 3위 목록: 나간 사람 이름 뒤에 (나감)/(left) 꼬리표(상태 심기)', top);
          const clip = await P.ev(`(function(){var n=document.querySelector('.mys-s-r6 .top li .nm');return n?(n.scrollWidth>n.clientWidth+1)||!n.textContent:null})()`);
          ok('REV2 ' + tag, clip === false, '이름이 비어 있지 않고 잘리지 않는다', String(clip));
        }
        await sleep(700);
      }
      if (!seenTop) ok('REV1 ' + tag, false, '공개 3위 목록 화면에 닿지 못했다');
      await P.wait(`MYS.state.phase==='result'`, 15000).catch(() => null);
      await sleep(1200);
      await D.snap(P, 'result_room_' + P.label + '_' + P.dev.w);
      const rg = JSON.parse(await P.ev(`(function(){var h=document.querySelector('.mys-s-res .mys-s-acct');if(h){var rg=document.createRange();rg.selectNodeContents(h);var q=rg.getBoundingClientRect();h={getBoundingClientRect:function(){return q}}}var c=document.querySelector('.mys-s-res .mys-s-cul'),p=document.querySelector('.lpr-hud');function b(e){if(!e)return null;var r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom}}return JSON.stringify({title:b(h),cul:b(c),pill:b(p)})})()`));
      ok('RES1 ' + tag, rg.title && rg.cul && rg.cul.t - rg.title.b <= 20, '결과 화면: 제목과 범인 줄 사이 틈이 20px 이하', J(rg));
      ok('RES2 ' + tag, !rg.pill || !hit(rg.pill, rg.title) , '결과 제목이 방 알약과 겹치지 않는다', J(rg));
    }));
  }

  console.log('code', code);
  await sleep(500);
} catch (e) { console.log('ERR', e.stack || e.message); dfails.push(String(e.message)); }
for (const P of pages) { try { await P.close(); } catch (e) { /* 무시 */ } }
try { await E.stop(); } catch (e) { /* 무시 */ }
try { await relay.stop(); } catch (e) { /* 무시 */ }
/* ok(...) 의 FAIL 도 센다(예전엔 _drive 의 fails 만 봐서 FAIL 줄이 있어도 RESULT PASS 가 나왔다 — 2차 검증 때 발견) */
const okFails = L.R.rows.filter(r => !r.pass).map(r => r.id || r.name || r.label || String(r.msg || '').slice(0, 40) || 'check');
const allFails = dfails.concat(okFails);
console.log(allFails.length ? 'RESULT FAIL group_hud (' + allFails.length + ') ' + allFails.join(' | ') : 'RESULT PASS group_hud (' + L.R.rows.length + ' checks)');
process.exit(allFails.length ? 1 : 0);
