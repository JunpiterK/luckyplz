/* 느린 폰 흉내: CPU 를 늦추고(CPU=6) 회선을 조인다(NET=4g|3g). 첫 화면이 눌리기까지, 1화 첫 그림까지, 한 획 도둑 첫 판까지 걸리는 시간과 받은 양을 잰다.
     SLOT=a CPU=6 NET=4g node scripts/frontier/shot.mjs scripts/mystery/tests/s1_perf.steps.mjs --timeout 170 [--base https://luckyplz.com]
   PC 가 바쁘면 숫자가 커진다. 고치기 전후를 같은 조건에서 견줄 때만 쓴다. */
import { press } from './s1_toys.mjs';
const E = process.env, CPU = +(E.CPU || 6), NET = { '4g': [9000, 170], '3g': [1600, 300], off: null }[E.NET || '4g'], L = E.L || 'ko';
export default async function (p) {
  await p.cdp('Network.enable', {}); await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google*', '*gstatic*'] });
  let bytes = 0, n = 0; const urls = []; p.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength || 0; n++; }); p.on('Network.responseReceived', (e) => { urls.push(e.response.url); });
  const slow = async (on) => {
    await p.cdp('Emulation.setCPUThrottlingRate', { rate: on ? CPU : 1 });
    if (NET) await p.cdp('Network.emulateNetworkConditions', on ? { offline: false, latency: NET[1], downloadThroughput: NET[0] * 125, uploadThroughput: NET[0] * 50 } : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  };
  await p.open('/build.json', { w: 390, h: 844, dpr: 2, settle: 200, clear: true }); await p.cdp('Network.clearBrowserCache', {});
  const go = async (name, url, cond, then) => {
    bytes = 0; n = 0; urls.length = 0; await slow(true); const t0 = Date.now();
    await p.cdp('Page.navigate', { url: p.base + url }); let t = null;
    while (Date.now() - t0 < 45000) { try { if (await p.eval(`!!(${cond})`)) { t = Date.now() - t0; break; } } catch (e) {} await p.sleep(60); }
    const paint = await p.eval(`(function(){var a=performance.getEntriesByType('paint').map(function(x){return x.name.replace('first-','')+' '+Math.round(x.startTime)}),l=0;return a.join(' · ');})()`);
    console.log(name, t === null ? '45초 안에 안 떴다' : (t / 1000).toFixed(1) + 's', '·', paint, '· 받은 것', (bytes / 1e6).toFixed(2) + 'MB', n + '개'); if (then) await then(); await slow(false);
  };
  await go('첫 화면이 눌린다', '/games/mystery/?lang=' + L, `document.querySelector('.s1-go[data-k=go]')&&document.querySelector('.s1-go[data-k=go]').offsetParent`, async () => {
    const t1 = Date.now(); await press(p, '.s1-go[data-k=go]'); let first = 0, ready = 0;
    while (Date.now() - t1 < 45000) { const s = await p.eval(`(function(){var b=document.querySelector('.s1-filebtn:not(.down),.s1-box:not([hidden]) .s1-txt');var i=document.querySelector('.s1-bg,.s1-stage');return {b:!!(b&&b.offsetParent),t:!!document.querySelector('.s1-title')};})()`); if (s.t && !first) first = Date.now() - t1; if (s.b) { ready = Date.now() - t1; break; } await p.sleep(60); }
    console.log('  1화: 제목', (first / 1000).toFixed(1) + 's', '· 첫 말·첫 손길', (ready / 1000).toFixed(1) + 's', '· 지금까지 받은 것', (bytes / 1e6).toFixed(2) + 'MB', n + '개');
  });
  await p.cdp('Network.clearBrowserCache', {});
  await go('한 획 도둑 첫 화면', '/games/mystery/?dev=1&lang=' + L + '&ring=home', `document.querySelector('.rg-home [data-k=day]')`, async () => {
    const t1 = Date.now(); await press(p, '.rg-home [data-k=day]'); let r = 0; while (Date.now() - t1 < 45000) { if (await p.eval(`!!document.querySelector('.rg-bd canvas,.rg-bd svg,.rg canvas')`)) { r = Date.now() - t1; break; } await p.sleep(60); }
    console.log('  연습 판', (r / 1000).toFixed(1) + 's', '· 받은 것', (bytes / 1e6).toFixed(2) + 'MB');
  });
  await slow(false);
}
