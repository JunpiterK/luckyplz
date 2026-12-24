/* 시즌 1 을 진짜 누르기로 처음부터 끝까지 넘기며 사진을 남긴다.
     EP=1 V=p|s|l|d L=ko|en OUT=<폴더> EVERY=1 SCENE=<표식> MAX=<누름 수> WRONG=1(일부러 틀리기) SKIP=1(놀이는 건너뛰기)
     PEN=1 다 푼 사람의 '빨간 연필로 다시 보기'(첫 화면 → 목록 → 화) · PEN=last 이 화의 흔적만 남긴 상태(다 찾으면 사진 뒷면)
     node scripts/frontier/shot.mjs scripts/mystery/tests/s1_play.steps.mjs --timeout 240 */
import fs from 'node:fs';
import { solve, press } from './s1_toys.mjs';
const E = process.env, ep = +(E.EP || 1), lang = E.L || 'ko', out = E.OUT || 'C:/code/python/luckyplz_art/mystery_s1/shots';
const V = { p: [390, 844], s: [320, 568], l: [412, 915], m: [360, 640], d: [1280, 900], t: [768, 1024] }[E.V || 'p'];
const every = +(E.EVERY || 1), max = +(E.MAX || 260), tag = `${ep}${E.V || 'p'}${lang === 'ko' ? '' : lang}`;
export default async function (p) {
  const tapOn = (sel) => press(p, sel, E.V === 'd');      // 단추도 진짜 손으로
  if (p.cdp) { await p.cdp('Network.enable', {}); await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google*', '*gstatic*'] }); }
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) if (f.startsWith(tag + '_')) fs.unlinkSync(`${out}/${f}`);   // 이 대본이 전에 남긴 같은 이름표 사진만
  await p.open(`/games/mystery/?dev=1&lang=${lang}&s1=${ep}${E.SCENE ? ':' + E.SCENE : ''}`, { w: V[0], h: V[1], dpr: +(E.DPR || 1), settle: 900, clear: true });
  if (E.QUICK) {   // 이미 푼 화로 만들고 진짜 길(첫 화면 → 목록 → 화)로 들어가 '빨리 넘기기'로 끝까지: 말은 저절로, 놀이는 건너뛰기 단추로
    await p.eval(`MYS.s1.save.put(function(d){for(var i=1;i<7;i++)d.ep[i]={s:3,miss:0,ms:200000};})`);
    await p.open(`/games/mystery/?dev=1&lang=${lang}`, { w: V[0], h: V[1], dpr: 1, settle: 1600, clear: false });
    if (await p.eval(`!!document.querySelector('.s1-sub[data-k=list]')`)) { await tapOn('.s1-sub[data-k=list]'); await p.sleep(700); }
    await tapOn(`.s1-ep[data-k=ep${ep}]`); await p.sleep(1500);
    console.log('빨리 넘기기 단추 보임', await p.eval(`(function(){var b=document.querySelector('.s1-quick');return !!b&&!b.hidden&&b.offsetParent!==null;})()`)); await tapOn('.s1-quick');
  }
  const penShot = async (k) => { await p.shot(`${out}/${tag}_pen_${k}.png`); }; let pens = [], missed = 0;
  if (E.PEN) {
    await p.eval(`MYS.s1.save.put(function(d){for(var i=1;i<7;i++)d.ep[i]={s:3,miss:0,ms:200000};${E.PEN === 'last' ? `d.mk={};MYS.s1.pencil.of().forEach(function(o){if(MYS.s1.pencil.of(${ep}).indexOf(o)<0)d.mk[o.id]=1;});` : ''}})`);
    await p.open(`/games/mystery/?dev=1&lang=${lang}`, { w: V[0], h: V[1], dpr: +(E.DPR || 1), settle: 1700, clear: false }); await penShot('home'); await tapOn('.s1-go[data-k=go]'); await p.sleep(800); await penShot('list'); await tapOn(`.s1-ep[data-k=ep${ep}]`); await p.sleep(1200);
  }
  const T0 = Date.now(); let skips = 0;
  const st = () => p.eval(`(function(){var q=function(s){var e=document.querySelector(s);return e&&!e.hidden&&e.offsetParent!==null?e:null;};var d=MYS.s1.run;
    var o=d.at||{};return {op:o.op,k:(o.a||[o.id||o.who]).join(' '),t:(o.ko||'').slice(0,40),scene:d.scene,miss:d.miss,clock:document.querySelector('.s1-clock b')&&document.querySelector('.s1-clock b').textContent,
    pick:!!q('.s1-pick .s1-tag'),spot:document.querySelectorAll('.s1-spot:not(.seen)').length,busy:!!q('.s1-spots.busy'),sheet:!!document.querySelector('.s1-sheet'),card:!!document.querySelector('.s1-card[data-ok="1"]'),toy:q('.s1-toy')?document.querySelector('.s1-toy').getAttribute('data-toy'):'',box:!!q('.s1-box'),title:!!document.querySelector('.s1-title'),end:!!document.querySelector('.s1-endc'),file:!!q('.s1-filebtn:not(.down)'),err:(window.__mys&&__mys.errors||[]).slice(-3)};})()`);
  let n = 0, shots = 0, last = '', still = 0, seen = [];
  const shot = async (k) => { const f = `${out}/${tag}_${String(shots).padStart(3, '0')}_${k}.png`; await p.shot(f); shots++; };
  for (let i = 0; i < max; i++) {
    const s = await st(); const sig = JSON.stringify([s.op, s.k, s.t, s.pick, s.spot, s.toy, s.sheet, s.end]);
    if (sig !== last) { still = 0; last = sig; seen.push(`${s.clock || ''} ${s.op} ${s.k || ''} ${s.t || ''}`); if (n++ % every === 0) { await p.sleep(420); await shot(`${s.op}_${(s.k || '').replace(/[^\w가-힣]+/g, '-').slice(0, 24)}`); } } else still++;
    if (E.PEN) {
      const q = await p.eval(`(function(){var P=MYS.s1.pencil,b=document.querySelector('.s1-pen'),v=b&&!b.classList.contains('off');return {v:!!v,id:v?P.live():null,has:!!(P.live()&&P.has(P.live())),mk:!!document.querySelector('.s1-mk'),rw:!!document.querySelector('.s1-back2')};})()`);
      if (q.rw) { await p.sleep(4300); await penShot('reward'); await p.tap(Math.round(V[0] / 2), Math.round(V[1] * 0.3)); await p.sleep(500); continue; }
      if (q.mk) { await p.sleep(900); await penShot('mk_' + pens[pens.length - 1]); await p.tap(Math.round(V[0] / 2), Math.round(V[1] * 0.12)); await p.sleep(400); continue; }
      if (q.v && !q.id && !missed) { missed = 1; await tapOn('.s1-pen'); await p.sleep(250); await penShot('miss'); continue; }
      if (q.v && q.id && !q.has && !pens.includes(q.id)) { pens.push(q.id); await p.sleep(250); await tapOn('.s1-pen'); await p.sleep(250); continue; }
    }
    if (s.err && s.err.length) { console.log('ERR', s.err.join('\n')); }
    if (s.end) { await p.sleep(900); await shot('end'); break; }
    if (still > 40) { console.log('멈춤', sig); await shot('stuck'); break; }
    if (s.toy && E.QUICK) { const b = await p.eval(`(function(){var b=document.querySelector('.s1-toy .s1-help,.s1-help');return !!b&&b.offsetParent!==null;})()`); if (b) { try { await tapOn('.s1-help'); skips++; } catch (e) {} } await p.sleep(400); continue; }
    if (E.QUICK && !s.pick && !s.card && !s.sheet && !s.spot && !(await p.eval(`!!document.querySelector('.s1-choice button,.s1-opt')`))) { await p.sleep(250); continue; }
    if (s.toy && !E.SKIP) { const ok = await solve(p, s.toy, { w: V[0], h: V[1], mouse: E.V === 'd', wrong: !!E.WRONG, shot: (k) => shot('toy-' + s.toy + '-' + k) }); if (!ok) { await shot('toy-stuck'); break; } await p.sleep(420); continue; }
    if (s.toy) { await p.eval(`(function(){var a=MYS.s1.run.toy;if(window.__toyT!==a){window.__toyT=a;setTimeout(function(){a.done();},${E.TOY || 1200});}})()`); await p.sleep(500); continue; }
    if (s.file && !E.QUICK) { await p.sleep(500); await shot('file'); await tapOn('.s1-filebtn'); await p.sleep(330); await shot('filed'); await p.sleep(600); continue; }   // 첫 손길: 접수 도장
    if (s.card) { try { await tapOn('.s1-card[data-ok="1"]'); } catch (e) {} await p.sleep(500); continue; }
    if (s.sheet) { await p.eval(`(function(){var b=document.querySelector('.s1-sheet .x,.s1-sheet [data-k=skip]');if(b)b.click();})()`); await p.sleep(300); continue; }
    if (s.pick) { const ok = await p.eval(`!!document.querySelector('.s1-pick .s1-tag[data-ok="1"]')`); if (E.WRONG && ok && !s.miss) await tapOn('.s1-pick .s1-tag:not([data-ok="1"])'); else await tapOn(ok ? '.s1-pick .s1-tag[data-ok="1"]' : '.s1-pick .s1-tag:not(.seen)'); await p.sleep(420); continue; }
    if (s.spot && !s.busy && !(await p.eval(`(function(){var b=document.querySelector('.s1-box');return b&&!b.hidden&&!b.classList.contains('k-hint');})()`))) { await tapOn('.s1-spot:not(.seen)'); await p.sleep(400); continue; }
    await p.tap(Math.round(V[0] / 2), Math.round(V[1] * 0.3)); await p.sleep(160);
  }
  fs.writeFileSync(`${out}/${tag}_log.txt`, seen.join('\n'));
  if (E.PEN) console.log('빨간 연필', JSON.stringify(pens), await p.eval('MYS.s1.pencil.got()+"/"+MYS.s1.pencil.total'), '헛누름', missed);
  if (E.QUICK) console.log('빨리 넘기기로 걸린 시간', ((Date.now() - T0) / 1000).toFixed(0) + 's', '놀이 건너뜀', skips);
  console.log(tag, '사진', shots, '장 · 오류', JSON.stringify((p.errors || []).slice(0, 6)));
}
