/* 그룹 미스터리 — 첫 판 시험 공용 도우미(shot.mjs 의 p 를 감싼다).
   - T(name): 등록 이름의 단추를 '가려지지 않을 때까지' 기다렸다가 진짜 터치로 누른다. 가려진 채 5초면 실패.
   - audit(label): 지금 화면의 넘침·잘림·겹침·화면 밖·가려진 단추·'누를 것이 있는가'를 한 번에 잰다.
   - 모든 입력은 p.tap / p.touch / p.mouse / p.key (CDP 입력 이벤트). 게임 함수를 불러 단계를 건너뛰지 않는다. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
/* 화면 캡처 폴더: MYS_OUT 이 있으면 그것, 없으면 이 기계의 임시 폴더 아래 mys-test (경로를 코드에 박지 않는다) */
export const OUT = (process.env.MYS_OUT ? process.env.MYS_OUT.replace(/[\\/]*$/, '/') : path.join(os.tmpdir(), 'mys-test').replace(/\\/g, '/') + '/');
fs.mkdirSync(OUT, { recursive: true });

export const T0 = Date.now();
export const fails = [];
export const notes = [];
export function check(cond, msg) { if (!cond) { fails.push(msg); console.log('  FAIL ' + msg); } else console.log('  ok   ' + msg); return !!cond; }
export function note(msg) { notes.push(msg); console.log('  note ' + msg); }
export function finish(name) {
  console.log((fails.length ? 'RESULT FAIL ' : 'RESULT PASS ') + name + (fails.length ? ' (' + fails.length + '): ' + fails.join(' | ') : ''));
  if (fails.length) process.exitCode = 1;
}

/* 페이지 안에서 도는 화면 점검. 반환: {W,H,targets:[…],issues:[…],counter:bool} */
const AUDIT = `(function(opt){
  var W=innerWidth,H=innerHeight, root=document.getElementById('mys-root')||document.body, issues=[];
  var inset=opt.bottomInset||0;
  function vis(e){ for(var n=e;n&&n!==document.documentElement;n=n.parentElement){ if(n.hidden) return false; var cs=getComputedStyle(n); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return false; } var r=e.getBoundingClientRect(); return r.width>1&&r.height>1; }
  function nm(e){ return (e.tagName.toLowerCase())+'.'+String(e.className&&e.className.baseVal!==undefined?e.className.baseVal:e.className||'').trim().split(/\\s+/).slice(0,2).join('.')+(e.textContent?'"'+e.textContent.trim().slice(0,14)+'"':''); }
  var els=[].slice.call(root.querySelectorAll('button,[role=button],input,a,.mys-v-spot,.mys-v-hot')).filter(vis);
  var targets=[];
  els.forEach(function(e){
    var r=e.getBoundingClientRect(); var cx=r.left+r.width/2, cy=r.top+r.height/2;
    var onScreen = r.right>-1 && r.left<W+1 && r.bottom>-1 && r.top<H+1;
    if(!onScreen) return;
    var inClip=true; for(var n=e.parentElement;n&&n!==document.body;n=n.parentElement){ var cs=getComputedStyle(n); if(/(hidden|auto|scroll)/.test(cs.overflowY+cs.overflowX)){ var q=n.getBoundingClientRect(); if(r.bottom<q.top||r.top>q.bottom||r.right<q.left||r.left>q.right){ inClip=false; break; } } }
    if(!inClip) return;
    var top=document.elementFromPoint(Math.min(W-1,Math.max(0,cx)),Math.min(H-1,Math.max(0,cy)));
    var ok= top && (top===e||e.contains(top));
    var t={n:nm(e),x:Math.round(cx),y:Math.round(cy),w:Math.round(r.width),h:Math.round(r.height),ok:!!ok,btn:e.tagName==='BUTTON'};
    if(!ok) t.by=top?nm(top):'null';
    targets.push(t);
    if(e.tagName==='BUTTON' || e.tagName==='INPUT'){
      if(r.left<-0.5||r.right>W+0.5) issues.push('버튼 가로 화면 밖: '+nm(e)+' '+Math.round(r.left)+'..'+Math.round(r.right));
      /* 스크롤 목록 안에서 아래가 잘린 카드는 밀어 올리면 다 보인다 — 그 목록의 아래 끝을 넘은 단추는 세지 않는다(화면 자체에 잘린 단추만 잡는다).
         단, 목록 자체가 안전 영역 안에서 끝날 때만(목록이 홈 표시줄 영역까지 내려가 있으면 밀어 올려도 못 누를 수 있다), 그리고 고정(fixed)된 단추가 아닐 때만 */
      var sc=null, fx=getComputedStyle(e).position==='fixed'; for(var n2=e.parentElement;n2&&n2!==document.body;n2=n2.parentElement){ var c3=getComputedStyle(n2); if(/(auto|scroll)/.test(c3.overflowY)&&n2.scrollHeight>n2.clientHeight+1){ sc=n2; break; } if(c3.position==='fixed') fx=true; }
      var qb= sc ? sc.getBoundingClientRect().bottom : 0;
      var cut= !!sc && !fx && r.bottom>qb+0.5 && qb<=H-inset+0.5;
      if(ok && !cut && r.bottom>H-inset+0.5 && !(opt.allowLow)) issues.push('버튼이 홈 표시줄 영역: '+nm(e)+' bottom='+Math.round(r.bottom)+' > '+(H-inset));
      if(ok && Math.min(r.width,r.height)<30) issues.push('누르기 작음(<30px): '+nm(e)+' '+Math.round(r.width)+'x'+Math.round(r.height));
    }
  });
  /* 눈에 보이는 단추끼리 겹침(위에 놓인 것만) */
  function vr(e){ var r=e.getBoundingClientRect(),L=r.left,T=r.top,R=r.right,B=r.bottom; for(var n=e.parentElement;n&&n!==document.body;n=n.parentElement){ var cs=getComputedStyle(n); if(/(hidden|auto|scroll|clip)/.test(cs.overflowY+cs.overflowX)){ var q=n.getBoundingClientRect(); L=Math.max(L,q.left);T=Math.max(T,q.top);R=Math.min(R,q.right);B=Math.min(B,q.bottom);} } return (R>L&&B>T)?{left:L,top:T,right:R,bottom:B}:null; }
  var bt=targets.filter(function(t){return t.btn&&t.ok;});
  var be=els.filter(function(e){return e.tagName==='BUTTON'&&!/mys-v-(spot|hot|blk)/.test(e.className);}).filter(function(e){ var r=e.getBoundingClientRect(); var top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return top&&(top===e||e.contains(top)); });
  for(var i=0;i<be.length;i++)for(var j=i+1;j<be.length;j++){ var a=be[i],b=be[j]; if(a.contains(b)||b.contains(a)) continue; var A=vr(a),B=vr(b); if(!A||!B) continue; var ix=Math.min(A.right,B.right)-Math.max(A.left,B.left), iy=Math.min(A.bottom,B.bottom)-Math.max(A.top,B.top); if(ix>3&&iy>3) issues.push('단추 겹침: '+nm(a)+' × '+nm(b)+' ('+Math.round(ix)+'x'+Math.round(iy)+')'); }
  /* 글자 넘침·잘림 */
  var leaves=[].slice.call(root.querySelectorAll('*')).filter(function(e){ if(e.children.length) { var own=[].some.call(e.childNodes,function(c){return c.nodeType===3&&c.textContent.trim();}); if(!own) return false; } return (e.textContent||'').trim() && vis(e) && !/^(SCRIPT|STYLE|SVG|svg)$/.test(e.tagName) && !e.closest('svg'); });
  leaves.forEach(function(e){
    var cs=getComputedStyle(e); var rg=document.createRange(); rg.selectNodeContents(e); var q=rg.getBoundingClientRect(); if(!q.width) return;
    /* 화면 밖 */
    var vv=e.closest('[data-offscreen],.mys-offscreen'); 
    if(q.right>W+1 && q.left<W) issues.push('글자 오른쪽 넘침: '+nm(e)+' right='+Math.round(q.right)+'>'+W);
    if(q.left<-1 && q.right>0) issues.push('글자 왼쪽 넘침: '+nm(e)+' left='+Math.round(q.left));
    /* 가장 가까운 잘리는 조상 */
    for(var n=e;n&&n!==document.body;n=n.parentElement){ var c2=getComputedStyle(n); if(/(hidden|clip)/.test(c2.overflowX)&&!/(auto|scroll)/.test(c2.overflowX)){ var p=n.getBoundingClientRect(); if(q.right>p.right+1.5||q.left<p.left-1.5){ if(q.left<p.right&&q.right>p.left) issues.push('글자가 상자 밖으로 잘림(가로): '+nm(e)+' in '+nm(n)+' '+Math.round(q.right)+'>'+Math.round(p.right)); break; } } }
    if(cs.textOverflow==='ellipsis' && e.scrollWidth>e.clientWidth+1) issues.push('말줄임으로 잘림: '+nm(e));
    if(/(hidden|clip)/.test(cs.overflowY)&&!/(auto|scroll)/.test(cs.overflowY)&&e.scrollHeight>e.clientHeight+2&&e.clientHeight>0) issues.push('세로로 잘림: '+nm(e)+' '+e.scrollHeight+'>'+e.clientHeight);
  });
  /* 문서 가로 넘침 */
  if(document.documentElement.scrollWidth>W+1) issues.push('문서 가로 스크롤 생김 '+document.documentElement.scrollWidth+'>'+W);
  var pc=document.querySelector('[class*=hud-photos],.mys-s-ph,.mys-s-photos'); 
  return JSON.stringify({W:W,H:H,targets:targets,issues:issues.filter(function(x,i,a){return a.indexOf(x)===i;}).slice(0,30),n:targets.length});
})`;

export function mk(p, tag, o) {
  o = o || {};
  let n = 0;
  const log = [];
  const H = {
    p, tag, log, bottomInset: o.bottomInset || 0,
    t() { return ((Date.now() - T0) / 1000); },
    async where(name) { return JSON.parse(await p.eval(`JSON.stringify(__mys.where(${JSON.stringify(name)}))`)); },
    async names() { return JSON.parse(await p.eval(`JSON.stringify(__mys.names())`)); },
    async top(name) { return p.eval(`(function(){var e=MYS.dev.el(${JSON.stringify(name)}); if(!e||!e.getBoundingClientRect) return 1; var r=e.getBoundingClientRect(); var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return (t&&(t===e||e.contains(t)))?1:('occluded by '+(t&&(t.className||t.tagName)));})()`); },
    /* 진짜 터치로 누른다 */
    async T(name, opt) {
      opt = opt || {};
      await p.eval(`(function(){var e=MYS.dev.el(${JSON.stringify(name)}); var c=e&&e.closest&&e.closest('.mys-s-nbbody,.mys-s-accb,.mys-s-resb'); if(c){ var r=e.getBoundingClientRect(),q=c.getBoundingClientRect(); c.scrollTop+= (r.top+r.height/2)-(q.top+q.height/2); } })()`);
      await p.sleep(120);
      let w = null, why = '';
      const stage = /^(hot|spot|blk|plan|token|tgt|ring)/.test(name);
      for (let k = 0; k < 40; k++) {
        w = await H.where(name);
        if (w) { if (stage) break; const tp = await H.top(name); if (tp === 1) break; why = tp; }
        else why = 'no visible';
        await p.sleep(200);
      }
      if (await H.clearAway()) { w = await H.where(name) || w; }   /* 떠 있는 자리 비움 창이 누름을 삼키지 않게 */
      if (!w || (!stage && why && (await H.top(name)) !== 1)) throw new Error('T(' + name + '): ' + why + ' | have: ' + (await H.names()).join(','));
      /* 누르는 자리의 맨 위 요소가 게임(.mys) 안인지 — 아니면(사이트 바탕·떠 있는 창) 조금씩 기다리며 위치를 다시 잰다. 끝내 아니면 기록을 남기고 누른다 */
      for (let k = 0; k < 12; k++) {
        const hit = await p.eval(`(function(){var e=MYS.dev.el(${JSON.stringify(name)}); if(!e||!e.getBoundingClientRect) return 'ok'; var r=e.getBoundingClientRect(); var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); if(t&&t.closest&&t.closest('.mys')) return 'ok'; return 'miss:'+(t&&(t.className||t.tagName))+' scrollY='+window.scrollY+' focus='+document.hasFocus()+' rect='+Math.round(r.left)+','+Math.round(r.top);})()`);
        if (hit === 'ok') break;
        console.log('  hit[' + name + '] ' + hit);
        await H.clearAway(); await p.sleep(150); w = (await H.where(name)) || w;
      }
      if (opt.mouse) { await H.mclick(w.x + w.w / 2, w.y + w.h / 2); } else await p.tap(w.x + w.w / 2, w.y + w.h / 2);
      await p.sleep(opt.wait || 350);
      return w;
    },
    /* 자리 비움 창(.lp-ap-ov)이 떠 있으면 '계속하기'를 눌러 치운다. 반환: 치웠으면 true */
    async clearAway() {
      const r = await p.eval(`(function(){var o=document.querySelector('.lp-ap-ov.on'); if(!o) return 0; var b=o.querySelector('[data-ap=go]'); if(!b) return 2; b.click(); return 1;})()`);
      if (r === 1) { for (let k = 0; k < 20 && await p.eval(`!!document.querySelector('.lp-ap-ov.on')`); k++) await p.sleep(100); return true; }
      return false;
    },
    /* 창 초점이 오간 뒤(Tab 이 브라우저 주소줄까지 나갔다 돌아온 경우)에는 '돌아온' 초점 이벤트로 자리 비움 창이 늦게 뜬다. 부하가 크면 몇백 ms 늦다.
       시간을 정해 기다리지 않고, 상태(창 초점·창 떠 있음)가 8번 연속(0.8초) 그대로일 때까지 본다. 창이 떠 있으면 그때마다 치운다. 반환: 창을 치운 횟수 */
    async settleAway(maxMs) {
      let stable = 0, cleared = 0, last = '';
      const t0 = Date.now();
      while (Date.now() - t0 < (maxMs || 8000)) {
        const s = await p.eval(`JSON.stringify({ov:!!document.querySelector('.lp-ap-ov.on'),f:document.hasFocus()})`);
        if (JSON.parse(s).ov) { if (await H.clearAway()) cleared++; stable = 0; last = ''; continue; }
        if (s === last) stable++; else { stable = 0; last = s; }
        if (stable >= 8) break;
        await p.sleep(100);
      }
      return cleared;
    },
    async mclick(x, y) { await p.mouse(x, y, 'mouseMoved'); await p.mouse(x, y, 'mousePressed'); await p.mouse(x, y, 'mouseReleased'); },
    async mdrag(x0, y0, x1, y1, steps = 14) { await p.mouse(x0, y0, 'mouseMoved'); await p.mouse(x0, y0, 'mousePressed'); for (let i = 1; i <= steps; i++) { await p.mouse(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, 'mouseMoved', true); await p.sleep(14); } await p.mouse(x1, y1, 'mouseReleased'); await p.sleep(250); },
    async snap(label) { n++; const f = OUT + tag + '_' + String(n).padStart(2, '0') + '_' + label + '.png'; await p.shot(f); return f; },
    async st() {
      return JSON.parse(await p.eval(`JSON.stringify({ph:MYS.state.phase,view:MYS.state.at.view,spot:MYS.state.at.spot,eye:MYS.state.at.eye,photos:MYS.state.photos.map(x=>x.id+':'+x.blocked),cards:MYS.state.cards.length,errs:__mys.errors.slice(0,5)})`));
    },
    async drag(x0, y0, x1, y1, steps = 12, hold = 0) { await p.touch('touchStart', x0, y0); if (hold) await p.sleep(hold); for (let i = 1; i <= steps; i++) { await p.touch('touchMove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await p.sleep(16); } await p.touch('touchEnd'); await p.sleep(250); },
    /* 화면 점검. strict=false 면 issues 를 기록만 한다 */
    async audit(label, opt) {
      opt = opt || {};
      const r = JSON.parse(await p.eval(`(${AUDIT})(${JSON.stringify({ bottomInset: H.bottomInset, allowLow: !!opt.allowLow })})`));
      const occ = [];
      const probs = r.issues.slice();
      if (opt.needTarget !== false && r.targets.filter(t => t.ok).length === 0) probs.push('누를 것이 하나도 안 보임');
      log.push({ label, n: r.n, probs });
      console.log('  audit[' + label + '] 누를것=' + r.targets.filter(t => t.ok).length + (occ.length ? ' 가려진단추=' + occ.map(t => t.n + ' by ' + t.by).join(';') : '') + (probs.length ? ' 문제=' + probs.join(' || ') : ''));
      if (probs.length) fails.push(tag + ' ' + label + ': ' + probs.join(' || '));
      return r;
    },
    async hasPhotoCounter() { return !!(await H.where('hud.photos')); },
    async txt(sel) { return p.eval(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); return e?e.innerText:null;})()`); },
  };
  return H;
}

/* 판의 정답 구성(시험이 정답을 확인하려고만 쓴다 — 풀이에는 쓰지 않는다) */
export async function truth(p) {
  return JSON.parse(await p.eval(`JSON.stringify({c:MYS.state.round.c,l:MYS.state.round.l,cls:MYS.state.round.cls,hide:MYS.state.round.hide,practice:MYS.state.round.practice,howOrder:MYS.state.round.howOrder})`));
}
