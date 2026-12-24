/* 처음 온 사람(고른 언어 없음)에게 게임이 어느 말로 열리는가 — 보이는 글과 캔버스에 그린 글에서 남은 영어·한글을 적고 사진을 남긴다.
   node scripts/firstplay/first_visit.mjs <칸> <기기 언어> <게임,…|all> [폭x높이] [사진 폴더]     예: fpa ko-KR,ko brick,snake 360x640 C:/tmp/seen
   주소는 BASE(기본 http://127.0.0.1:8080). all 은 1분을 넘기니 열두 개쯤씩 나눠 부른다. */
import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import { attach } from './attach.mjs';
const [slot, accept, list, vp = '390x844', out = ''] = process.argv.slice(2), base = process.env.BASE || 'http://127.0.0.1:8080', [w, h] = vp.split('x').map(Number);
const dir = fileURLToPath(new URL('../../public/games/', import.meta.url)), games = list === 'all' ? fs.readdirSync(dir).filter(d => fs.existsSync(dir + d + '/index.html')) : list.split(',');
/* 캔버스에 쓴 글을 모은다 — 페이지보다 먼저 돈다 */
const HOOK = `(function(){var S=window.__drawn=new Set();[window.CanvasRenderingContext2D,window.OffscreenCanvasRenderingContext2D].forEach(function(C){if(!C)return;['fillText','strokeText'].forEach(function(k){var o=C.prototype[k];C.prototype[k]=function(s){try{S.add(String(s))}catch(e){}return o.apply(this,arguments)}})})})()`;
const LIST = `(function(){var dom=[],w=document.createTreeWalker(document.documentElement,4),n;while(n=w.nextNode()){var s=n.nodeValue.replace(/\\s+/g,' ').trim(),p=n.parentElement;if(!s||!p||p.closest('.lp-game-about,script,style,noscript,head,title'))continue;
if(p.checkVisibility&&!p.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue;var r=document.createRange();r.selectNodeContents(n);var b=r.getBoundingClientRect();if(b.width<1||b.right<0||b.left>innerWidth||b.bottom<0||b.top>innerHeight)continue;
dom.push([s.slice(0,60),p.id||String(p.className&&(p.className.baseVal||p.className)||p.tagName).split(' ')[0]])}return JSON.stringify({ls:localStorage.getItem('luckyplz_lang'),dom:dom,drawn:Array.from(window.__drawn||[])})})()`;
const ko = s => /[가-힣]/.test(s), la = s => /[A-Za-z]{2}/.test(s) && !ko(s), A = await attach(slot); let i = 0; if (out) fs.mkdirSync(out, { recursive: true });
async function one() { while (i < games.length) { const g = games[i++]; let t; try {
  t = await A.tab({ w, h, base, url: '/games/' + g + '/', save: { luckyplz_lang: null }, accept, before: HOOK, settle: 2600 }); const r = JSON.parse(await t.ev(LIST)), f = q => r.dom.filter(x => q(x[0])).map(x => x[0] + '<' + x[1] + '>');
  console.log(`■ ${g} [저장된 말 ${r.ls}] 글 한글 ${f(ko).length} · 영문 ${f(la).length} | 캔버스 한글 ${r.drawn.filter(ko).length} · 영문 ${r.drawn.filter(la).length}${t.errors.length ? ' | 오류 ' + t.errors[0].slice(0, 90) : ''}`);
  const left = accept.startsWith('ko') ? la : ko, L = [...f(left), ...r.drawn.filter(left)]; if (L.length) console.log('    남은 ' + (left === la ? '영문' : '한글') + ': ' + L.slice(0, 30).join(' | ')); if (out) await t.shot(out + '/' + g + '.jpg', 72);
} catch (e) { console.log('■ ' + g + ' 실패 ' + String(e).slice(0, 120)); } if (t) await t.close(); } }
await Promise.all([one(), one(), one()]); A.end(); process.exit(0);
