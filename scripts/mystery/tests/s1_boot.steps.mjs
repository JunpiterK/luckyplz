/* 10분 사건부 시즌 1 — 첫 화면이 뜨는지, 오류가 없는지, 화 고르기·언어·크기별 모습을 본다.
     SLOT=a node scripts/frontier/shot.mjs scripts/mystery/tests/s1_boot.steps.mjs --timeout 90 */
import { press } from './s1_toys.mjs';
const OUT = 'C:/code/python/luckyplz_art/mystery_s1/shots/';
export default async function (p) {
  const V = [['p', 390, 844, 'ko'], ['s', 320, 568, 'en'], ['d', 1280, 800, 'ko']];
  for (const [k, w, h, lang] of V) {
    await p.open('/games/mystery/?dev=1&lang=' + lang, { w, h, dpr: k === 'd' ? 1 : 2, settle: 1500, clear: true });
    await p.waitFor('window.__mys&&MYS.ready&&__mys.where("s1.go")', 8000);
    await p.sleep(700); await p.shot(OUT + 'boot_' + k + '_home.png');
    await press(p, '[data-k=list]', k === 'd'); await p.sleep(600); await p.shot(OUT + 'boot_' + k + '_list.png');
    console.log(k, 'errors', JSON.stringify(await p.eval('__mys.errors')), 'mods', await p.eval('__mys.mods().join(" ")'));
  }
  console.log('page errors', JSON.stringify(p.errors.slice(0, 6)));
}
