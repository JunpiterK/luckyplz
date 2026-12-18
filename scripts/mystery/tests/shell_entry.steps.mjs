/* shell: 진입 화면(S1) — 배경 그림이 뜨고, 글자 대비가 충분하고, 사이트의 떠 있는 단추와 겹치지 않는다.
   크기 5종 × ko/en. 대비는 글자를 감춘 화면 사진에서 글자 상자 아래 픽셀의 가장 밝은 쪽(95퍼센타일)을 잰다 — 달·등불빛 종이 같은 가장 밝은 곳 기준.
   실행: node scripts/frontier/shot.mjs scripts/mystery/tests/shell_entry.steps.mjs --timeout 280 */
import { check, note, finish, OUT } from './_drive.mjs';
const SIZES = [[320, 568, 'ko'], [360, 780, 'en'], [390, 844, 'ko'], [430, 932, 'en'], [1280, 800, 'ko'], [1280, 800, 'en']];
const MINC = { 'h1': 3.0, 'p': 4.5 };   // 큰 제목(32px 굵게)은 3:1, 본문 글자는 4.5:1
const CONTRAST = `(function(b64,rects){ return new Promise(function(res){
  var im=new Image(); im.onload=function(){
    var c=document.createElement('canvas'); c.width=im.width; c.height=im.height; var x=c.getContext('2d'); x.drawImage(im,0,0);
    var sx=im.width/innerWidth, sy=im.height/innerHeight;
    function lin(v){ v/=255; return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4); }
    function L(r,g,b){ return .2126*lin(r)+.7152*lin(g)+.0722*lin(b); }
    res(JSON.stringify(rects.map(function(q){
      var X=Math.max(0,Math.round(q.x*sx)),Y=Math.max(0,Math.round(q.y*sy)),W=Math.max(1,Math.min(im.width-X,Math.round(q.w*sx))),Hh=Math.max(1,Math.min(im.height-Y,Math.round(q.h*sy)));
      var d=x.getImageData(X,Y,W,Hh).data, ls=[], rr=0,gg=0,bb=0,n=0;
      for(var i=0;i<d.length;i+=4*3){ ls.push(L(d[i],d[i+1],d[i+2])); }
      ls.sort(function(a,b){return a-b;}); var p95=ls[Math.min(ls.length-1,Math.floor(ls.length*.95))];
      /* 글자색(알파 포함)을 가장 밝은 배경 위에 얹은 실효색 */
      var t=q.rgba, a=t[3]; var bg=Math.round(255*Math.pow(p95,1/2.2));
      var er=t[0]*a+bg*(1-a),eg=t[1]*a+bg*(1-a),eb=t[2]*a+bg*(1-a);
      var lt=L(er,eg,eb), hi=Math.max(lt,p95), lo=Math.min(lt,p95);
      return {n:q.n,cr:+(((hi+.05)/(lo+.05)).toFixed(2)),bgL:+p95.toFixed(3)};
    })));
  }; im.src='data:image/png;base64,'+b64; }); })`;
export default async function (p) {
  let bad = 0;
  const g = async (e) => JSON.parse(await p.eval('JSON.stringify(' + e + ')'));
  for (const [w, h, lang] of SIZES) {
    const tag = w + 'x' + h + ' ' + lang;
    await p.open('/games/mystery/?dev=1&lang=' + lang, { w, h, dpr: 1, settle: 0, clear: true, mobile: w < 700 });
    await p.sleep(2600);
    /* ① 겹침(사이트 떠 있는 단추 × 진입 화면의 글·단추) */
    const r = await g(`(function(){
      function rc(e){var r=e.getBoundingClientRect();return {x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)};}
      var out={site:[],game:[]};
      ['#lpMessengerLauncher','.lp-dock','.lp-fs-btn','.lp-help-fab','.lp-bgm-btn','.lp-rooms-btn','.lp-dock-handle'].forEach(function(s){ [].forEach.call(document.querySelectorAll(s),function(e){var r=e.getBoundingClientRect(); var cs=getComputedStyle(e); if(r.width>0&&cs.visibility!=='hidden'&&cs.display!=='none') out.site.push({s:s,r:rc(e)});});});
      [].forEach.call(document.querySelectorAll('.mys-r-entry button,.mys-r-entry h1,.mys-r-entry p'),function(e){var r=e.getBoundingClientRect(); if(r.width>0&&e.textContent.trim()||e.tagName==='BUTTON') out.game.push({s:e.tagName+'.'+(e.className.baseVal||e.className),r:rc(e)});});
      return out;})()`);
    const hit = [];
    for (const s of r.site) { if (s.s === '.lp-dock') continue; for (const q of r.game) { const a = s.r, b = q.r; const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ix > 1 && iy > 1) hit.push(s.s + ' x ' + q.s); } }
    check(!hit.length, tag + ' 사이트 단추와 겹침 없음 ' + hit.join(' | '));
    /* ② 그림: 떴고, 꽉 채우고, 화면 밖으로 새지 않고, 글자·단추가 그림 위 */
    const hero = await g(`(function(){var i=document.querySelector('.mys-r-hero-img'); if(!i) return null; var r=i.getBoundingClientRect(), m=document.querySelector('.mys').getBoundingClientRect(), cs=getComputedStyle(i);
      return {on:i.classList.contains('on'),nw:i.naturalWidth,nh:i.naturalHeight,fit:cs.objectFit,op:+cs.opacity,x:r.left,y:r.top,w:r.width,h:r.height,mx:m.left,my:m.top,mw:m.width,mh:m.height};})()`);
    check(!!hero && hero.on && hero.nw > 0 && hero.op > 0.95, tag + ' 배경 그림이 떠 있음 ' + JSON.stringify(hero));
    if (hero) {
      check(hero.fit === 'cover' && Math.abs(hero.w - hero.mw) < 1.5 && Math.abs(hero.h - hero.mh) < 1.5 && Math.abs(hero.x - hero.mx) < 1.5, tag + ' 그림이 게임 상자를 꽉 채움(cover)');
    }
    /* ③ 글자 대비: 글자를 감추고 한 장 찍어, 글자 상자 밑의 가장 밝은 배경과 비교 */
    const rects = await g(`(function(){
      function col(e){var m=/rgba?\\(([^)]+)\\)/.exec(getComputedStyle(e).color).slice(1)[0].split(',').map(Number); return [m[0],m[1],m[2],m.length>3?m[3]:1];}
      var o=[]; [['h1','.mys-r-title'],['p','.mys-r-series'],['p','.mys-r-tag'],['p','.mys-r-free'],['p','.mys-r-entry-note']].forEach(function(a){ var e=document.querySelector('.mys-r-entry '+a[1]); if(!e||!e.textContent.trim()) return;
        var rg=document.createRange(); rg.selectNodeContents(e); var q=rg.getBoundingClientRect(); if(q.width<2) return; o.push({n:a[1].slice(7),k:a[0],x:q.left,y:q.top,w:q.width,h:q.height,rgba:col(e)}); });
      return o;})()`);
    await p.eval(`document.querySelector('.mys-r-entry-in').style.visibility='hidden'; 0`);
    await p.sleep(250);
    const shot = await p.cdp('Page.captureScreenshot', { format: 'png' });
    await p.eval(`document.querySelector('.mys-r-entry-in').style.visibility=''; 0`);
    const cr = JSON.parse(await p.eval(`(${CONTRAST})(${JSON.stringify(shot.data)},${JSON.stringify(rects)})`));
    cr.forEach((c, i) => { const need = MINC[rects[i].k]; check(c.cr >= need, tag + ' 대비 ' + c.n + ' ' + c.cr + ' (>=' + need + ', 배경 밝기 ' + c.bgL + ')'); });
    await p.shot(OUT + 'shell_entry_' + w + 'x' + h + '_' + lang + '.png');
    /* ④ 눌림: 두 단추가 보이고 그림 위에서도 가려지지 않는다 */
    const tops = await g(`['solo','group'].map(function(k){var b=document.querySelector('.mys-r-entry [data-k='+k+']'); var r=b.getBoundingClientRect(); var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return !!(t&&b.contains(t));})`);
    check(tops[0] && tops[1], tag + ' 두 단추가 맨 위에서 눌림');
  }
  /* ⑤ 추가 내려받기 없음: 진입 그림과 무대 판이 같은 파일 — 실제로 네트워크에서 받은 횟수 1 이하 */
  await p.open('/games/mystery/?dev=1&lang=ko', { w: 360, h: 780, dpr: 1, settle: 0, clear: true, mobile: true });
  await p.sleep(2500);
  await p.eval(`MYS.dev.el('entry.solo').click(); 0`); await p.sleep(3500);
  const dl = await g(`(function(){var u=(MYS.assets.url((MYS.data.plan.items.filter(function(i){return i.state==='stage';})[0]||{}).id)||'').split('?')[0].split('/').pop(); var es=performance.getEntriesByType('resource').filter(function(e){return u&&e.name.indexOf(u)>=0;}); return {u:u,n:es.length,net:es.filter(function(e){return e.transferSize>0;}).length};})()`);
  check(dl.u && dl.net <= 1, '무대 그림 파일 ' + dl.u + ' 네트워크 내려받기 ' + dl.net + '번 (<=1) · 항목 ' + dl.n);
  /* ⑥ 글꼴 스타일시트(S6): 첫 판에 구글 글꼴을 받지 않는다 */
  const fonts = await g(`performance.getEntriesByType('resource').filter(function(e){return /fonts\\.(googleapis|gstatic)\\.com/.test(e.name);}).map(function(e){return e.name;})`);
  check(fonts.length === 0, '구글 글꼴 요청 없음 ' + fonts.join(','));
  finish('shell_entry');
}
