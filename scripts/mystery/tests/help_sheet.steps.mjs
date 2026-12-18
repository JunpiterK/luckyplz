/* 도움말 시트(진짜 입력): 진입 화면의 사이트 공통 ? 단추 → 짧은 설명(lpHelpText) → [자세히] → 하단 소개 글(lp-game-about)이 시트 안에서 보인다.
   사이트 공통 lpHelp.js 가 소개 글을 화면 흐름에서 숨기므로(모든 게임 공통), 이 글에 닿는 길은 이 시트뿐이다.
   ONLY=1 → 360x780 ko, ONLY=2 → 320x568 en.  실행: ONLY=1 node scripts/frontier/shot.mjs scripts/mystery/tests/help_sheet.steps.mjs --timeout 120 */
import { check, note, finish, mk } from './_drive.mjs';
export default async function (p) {
  const only = process.env.ONLY || '1';
  const cfg = only === '2' ? { lang: 'en', w: 320, h: 568 } : { lang: 'ko', w: 360, h: 780 };
  const H = mk(p, 'help_' + cfg.w + cfg.lang, cfg);
  /* 도움말 시트의 언어는 ?lang= 이 아니라 사이트 언어(luckyplz_lang)를 따른다 — 실제 사용자와 같게 저장값으로 맞춘다 */
  const o = { w: cfg.w, h: cfg.h, dpr: 1, settle: 0 };
  await p.open('/games/mystery/?dev=1', Object.assign({ clear: true }, o));
  await p.sleep(400);
  await p.eval(`localStorage.setItem('luckyplz_lang', '${cfg.lang}')`);
  await p.open('/games/mystery/?dev=1&_r=1', Object.assign({ clear: false }, o));
  await p.sleep(2500);
  const fab = await p.eval(`(function(){var b=document.querySelector('.lp-help-fab'); if(!b) return null; var r=b.getBoundingClientRect(), cs=getComputedStyle(b);
    var cx=r.left+r.width/2, cy=r.top+r.height/2, top=document.elementFromPoint(cx,cy);
    return {x:cx,y:cy,w:r.width,h:r.height,vis:cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0, hit: !!top&&(top===b||b.contains(top)), by: top?(top.className||top.id||top.tagName):''}; })()`);
  check(!!fab && fab.vis, '진입 화면에 ? 단추가 보인다');
  if (!fab || !fab.vis) return finish('help_sheet');
  check(fab.hit, '? 단추가 다른 것에 덮이지 않았다' + (fab.hit ? '' : ' (위에 놓인 것: ' + fab.by + ')'));
  check(Math.min(fab.w, fab.h) >= 30, '? 단추 크기 ' + Math.round(fab.w) + 'x' + Math.round(fab.h));
  await p.tap(fab.x, fab.y); await p.sleep(800);
  const s1 = await p.eval(`(function(){var ov=document.querySelector('.lp-help-ov'); if(!ov) return null; var t=ov.querySelector('.lp-help-t'), l=ov.querySelectorAll('.lp-help-l li'), m=ov.querySelector('.lp-help-more'), sh=ov.querySelector('.lp-help-sheet');
    var r=m&&m.getBoundingClientRect(), q=sh&&sh.getBoundingClientRect();
    return {open:document.body.classList.contains('lp-help-open'), t:(t&&t.textContent)||'', n:l.length, li:[].map.call(l,function(x){return x.textContent}).join(' | '),
      more: r&&r.width>0?{x:r.left+r.width/2,y:r.top+r.height/2,txt:m.textContent}:null, sheet:q?[Math.round(q.left),Math.round(q.top),Math.round(q.right),Math.round(q.bottom)]:null, vw:innerWidth, vh:innerHeight}; })()`);
  check(!!s1 && s1.open, '시트가 열렸다');
  if (!s1) return finish('help_sheet');
  note('제목: ' + s1.t + ' · 줄 ' + s1.n + ' · ' + s1.li.slice(0, 160));
  check(/사건부|Casebook/i.test(s1.t), '제목이 이 게임 이름이다');
  check(s1.n >= 2, '짧은 설명이 두 줄 이상이다');
  check(cfg.lang === 'ko' ? /[가-힣]/.test(s1.li) : !/[가-힣]/.test(s1.li), '짧은 설명이 화면 언어(' + cfg.lang + ')다');
  check(!!s1.sheet && s1.sheet[0] >= -0.5 && s1.sheet[2] <= s1.vw + 0.5 && s1.sheet[3] <= s1.vh + 0.5, '시트가 화면 안에 있다 ' + JSON.stringify(s1.sheet));
  await H.snap('open');
  check(!!s1.more, '[자세히] 단추가 있다');
  if (s1.more) {
    await p.tap(s1.more.x, s1.more.y); await p.sleep(700);
    const s2 = await p.eval(`(function(){var b=document.querySelector('.lp-help-ov .lp-help-body'); if(!b) return null; var a=b.querySelector('.lp-game-about')||b; var r=b.getBoundingClientRect();
      return {len:(a.textContent||'').replace(/\\s+/g,' ').length, h2:b.querySelectorAll('h2,h3').length, faq:b.querySelectorAll('dl.lp-faq dt').length, vis:r.height>40, sw:b.scrollWidth, cw:b.clientWidth}; })()`);
    check(!!s2 && s2.vis && s2.len > 800, '소개 글이 시트 안에 보인다(글자 ' + (s2 && s2.len) + ')');
    check(!!s2 && s2.faq === 6, '자주 묻는 질문 6개가 그 안에 있다(' + (s2 && s2.faq) + ')');
    check(!!s2 && s2.sw <= s2.cw + 1, '소개 글이 가로로 넘치지 않는다');
    const cov = await p.eval(`(function(){var x=document.querySelector('.lp-help-ov .lp-help-x'); if(!x) return 'x 없음'; var r=x.getBoundingClientRect(), t=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
      var m=document.getElementById('lpMessengerLauncher'), q=m&&getComputedStyle(m).display!=='none'?m.getBoundingClientRect():null;
      var over=q&&!(q.right<=r.left||q.left>=r.right||q.bottom<=r.top||q.top>=r.bottom);
      return (t===x||x.contains(t)) && !over ? '' : '닫기 단추가 덮였다' + (over ? '(메신저 말풍선)' : ''); })()`);
    check(!cov, '펼친 시트의 닫기 단추가 다른 단추와 겹치지 않는다' + (cov ? ' — ' + cov : ''));
    await H.snap('more');
  }
  await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(500);
  const closed = await p.eval(`!document.body.classList.contains('lp-help-open')`);
  if (!closed) { const x = await p.eval(`(function(){var b=document.querySelector('.lp-help-ov .lp-help-x'); if(!b) return null; var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`); if (x) { await p.tap(x.x, x.y); await p.sleep(500); } }
  check(await p.eval(`!document.body.classList.contains('lp-help-open')`), '시트가 닫힌다');
  const names = await H.names();
  check(names.includes('entry.solo') && names.includes('entry.group'), '닫은 뒤 진입 단추가 그대로 있다');
  finish('help_sheet ' + cfg.w + cfg.lang);
}
