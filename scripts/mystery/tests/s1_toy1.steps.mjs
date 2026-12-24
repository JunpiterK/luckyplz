/* 놀이만 골라 진짜 손(터치·마우스)으로 풀며 크기마다 사진을 남긴다.
     T=cabinet,circle  V=p,s,l,d  L=ko|en  WRONG=1(먼저 틀려 보기)  AT=6(다른 화의 같은 놀이: 6화의 rebut)
     SLOT=a T=cabinet,circle V=s L=en node scripts/frontier/shot.mjs scripts/mystery/tests/s1_toy1.steps.mjs --timeout 90 */
import { solve } from './s1_toys.mjs';
const E = process.env, out = 'C:/code/python/luckyplz_art/mystery_s1/shots', VS = { p: [390, 844], s: [320, 568], l: [412, 915], m: [360, 640], d: [1280, 900], w: [844, 390], t: [768, 1024] };
const EP = { link: 1, cabinet: 1, circle: 2, knock: 3, rub: 4, star: 4, rebut: 5, envelope: 5, glimpse: 5, twoclocks: 6, ratio: 6, pull: 6, rewind: 6, lever: 6, overlay: 6, pendulum: 6, stars: 6, returns: 6, hang: 6 };
export default async function (p) {
  if (p.cdp) { await p.cdp('Network.enable', {}); await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google*', '*gstatic*'] }); }
  const lang = E.L || 'ko';
  for (const name of (E.T || 'cabinet').split(',')) for (const v of (E.V || 'p').split(',')) {
    const [w, h] = VS[v]; let n = 0, on = false; const e0 = p.errors.length;
    await p.open(`/games/mystery/?dev=1&lang=${lang}&s1=${E.AT || EP[name]}&toy=${name}`, { w, h, dpr: +(E.DPR || 1), settle: 700, clear: true });
    for (let i = 0; i < 50 && !on; i++) { on = await p.eval(`(function(){var t=document.querySelector('.s1-toy.t-${name}');return !!(t&&!t.hidden);})()`); if (!on) await p.sleep(150); }
    if (!on) { console.log(name, v, lang, '실패: 놀이가 안 떴다'); continue; }
    await p.sleep(700); const shot = async (k) => { await p.shot(`${out}/toy_${name}_${v}${lang === 'ko' ? '' : lang}_${n++}_${k}.png`); };
    await shot('first'); const t0 = Date.now(); let ok = false, er = '';
    try { ok = await solve(p, name, { w, h, mouse: v === 'd', wrong: !!E.WRONG, shot }); } catch (e) { er = String(e.message || e).slice(0, 160); }
    await p.sleep(200); await shot('after');
    console.log(name, v, lang, ok ? '풀림' : '실패: 못 풀었다 ' + er, ((Date.now() - t0) / 1000).toFixed(1) + 's', '오류', JSON.stringify(await p.eval('__mys.errors')), JSON.stringify(p.errors.slice(e0, e0 + 3)));
  }
}
