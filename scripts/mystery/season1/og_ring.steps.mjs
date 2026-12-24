/* 「한 획 도둑」 링크 그림 여섯 장(사건 · 답장 · 도전장 × 한국어 · 영어)을 게임의 진짜 판·인물·글꼴로 찍는다.
     SLOT=a node scripts/frontier/shot.mjs scripts/mystery/season1/og_ring.steps.mjs --timeout 90
     python scripts/mystery/season1/og_ring.py          (png → public/og/games/mystery-<c|a|d>-<ko|en>.jpg + 링크 쪽 여섯 장)
   글을 바꾸면 og_ring.py 의 TEXT 만 고친다(이 파일이 그것을 읽는다). */
import fs from 'node:fs';
const OUT = process.env.OUT || 'C:/code/python/luckyplz_art/mystery_s1/og/'; fs.mkdirSync(OUT, { recursive: true });
const T = JSON.parse(fs.readFileSync(new URL('./og_ring.json', import.meta.url), 'utf8'));
export default async function (p) {
  for (const lang of ['ko', 'en']) {
    await p.open('/games/mystery/?dev=1&lang=' + lang + '&ring=home', { w: 1200, h: 630, dpr: 1, settle: 1200, clear: true }); await p.waitFor('window.__mys&&MYS.ready', 9000);
    for (const kind of ['c', 'a', 'd']) {
      await p.eval(`(async function(){
        var S=MYS.s1,K=MYS.ringCode,G=MYS.ringRules,t=${JSON.stringify(T[kind][lang])},kind='${kind}';var o=document.getElementById('ogx');if(o)o.remove();
        var z=K.make({seed:${{ c: 77, a: 77, d: 31 }[kind]},lv:4});
        o=document.createElement('div');o.id='ogx';o.className='s1 rg';o.setAttribute('data-lang','${lang}');
        o.style.cssText='position:fixed;inset:0;z-index:2147483647;overflow:hidden;background:#0b0c1c;--u:12px;color:#f3e9d2;font-family:var(--fb)';
        o.innerHTML='<i style="position:absolute;inset:0;background:url('+S.url('bg_lobby')+') 50% 38%/cover;filter:brightness(.42) saturate(1.05)"></i><i style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(9,10,26,.94) 0,rgba(9,10,26,.72) 46%,rgba(9,10,26,.2) 74%),linear-gradient(0deg,rgba(9,10,26,.85) 0,transparent 42%)"></i>'
          +'<div class="bd" style="position:absolute;right:46px;top:34px;width:470px;height:564px;transform:rotate(3.2deg);filter:drop-shadow(0 26px 40px rgba(0,0,0,.7))"></div>'
          +'<div class="lu2" style="position:absolute;left:26px;bottom:-6px;width:700px;height:'+(kind==='a'?560:262)+'px"></div>'
          +'<i style="position:absolute;left:0;right:0;bottom:0;height:120px;background:linear-gradient(0deg,rgba(9,10,26,.9),transparent)"></i>'
          +'<div style="position:absolute;left:56px;top:42px;width:640px"><b style="position:relative;display:inline-block;font-size:34px;line-height:1.1;color:#f2b441;padding:4px 10px"><svg viewBox="0 0 260 62" preserveAspectRatio="none" style="position:absolute;left:-12px;right:-12px;top:-7px;bottom:-9px;width:calc(100% + 24px);height:calc(100% + 16px);overflow:visible"><path d="M24 54C6 46 4 18 26 10S228 0 248 16s6 40-34 43S60 60 22 48" fill="none" stroke="#c5371f" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>'+t.tag+'</b><h1 style="margin:26px 0 0;font-size:'+t.size+'px;line-height:1.08;letter-spacing:-.035em;white-space:pre-line;text-shadow:0 5px 26px #05060f">'+t.h+'</h1><p style="margin:16px 0 0;font:400 34px/1.3 var(--fr);color:#ffe4a3;text-shadow:0 2px 12px #05060f;white-space:pre-line">'+t.p+'</p></div>';
        document.body.appendChild(o);
        var bd=o.querySelector('.bd'),B=S.ringBoard(bd,{b:z.b,say:z.say,im:{c:0,a:0,d:4}[kind],kind:1});B.lock();
        var path=z.path||[],xy=function(i){return (i%z.b.c*100+50)+','+((i/z.b.c|0)*100+50)};
        if(kind==='a'){B.light(true);var ln=bd.querySelector('.rg-l'),pt=path.map(xy).join(' ');ln.innerHTML='<polyline class="a" points="'+pt+'"/><polyline class="b" points="'+pt+'"/>';var g=bd.querySelectorAll('.rg-g')[z.thief];g.style.zIndex=9;g.querySelector('.s1-bust').style.cssText+='border-color:#c5371f;box-shadow:0 0 0 3px #14162c,0 0 0 11px rgba(197,55,31,.6);transform:translate(-50%,-50%) scale(1.16)';}
        if(kind==='d'){bd.style.transform='rotate(2.4deg) translateY(4px)';}
        var ws=z.b.g.map(function(g){return g.w}),pick=kind==='a'?[ws[z.thief]]:ws.slice(0,4),lu=o.querySelector('.lu2'),face=${JSON.stringify({ jg: 'rule', eh: 'gentle', yeon: 'bright', ju: 'cool', chef: 'joy', cha: 'sell', ch: 'polite' })},got=${JSON.stringify({ jg: 'sulk', eh: 'gentle', yeon: 'tears', ju: 'shy', chef: 'plea', cha: 'sweat', ch: 'boast' })};
        await Promise.all(pick.map(function(w,i){var ex=kind==='a'?(S.meta.who[w].ex[got[w]]?got[w]:face[w]):face[w];return S.img(S.whoArt(w,ex)).then(function(im){if(!im)return;var e=document.createElement('i'),W=kind==='a'?460:230,H=kind==='a'?520:262;e.style.cssText='position:absolute;bottom:0;left:'+(kind==='a'?236:i*146-14)+'px;width:'+W+'px;height:'+H+'px;background:url('+im.src+') 50% 0/auto '+(kind==='a'?172:206)+'% no-repeat;'+(kind==='a'?'':'filter:brightness(.62) saturate(.85);')+'-webkit-mask:linear-gradient(#000 70%,transparent)';lu.appendChild(e);});}));
        await document.fonts.ready;await new Promise(function(r){setTimeout(r,700)});return [ws.join(),z.b.L,path.length].join('|');
      })()`).then(v => console.log(lang, kind, v));
      await p.sleep(300); await p.shot(OUT + kind + '-' + lang + '.png');
    }
  }
}
