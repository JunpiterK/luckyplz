/* 소품 열 가지를 한 장씩 찍는다: L=ko|en V=p|s node scripts/frontier/shot.mjs scripts/mystery/tests/s1_props.steps.mjs */
export default async function (p) {
  if (p.cdp) { await p.cdp('Network.enable', {}); await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google*', '*gstatic*'] }); }
  const E = process.env, s = E.V === 's', out = E.OUT || 'C:/code/python/luckyplz_art/mystery_s1/shots', L = E.L || 'ko';
  await p.open(`/games/mystery/?dev=1&lang=${L}&s1=1`, { w: s ? 320 : 390, h: s ? 568 : 844, dpr: 1, settle: 2500, clear: true });
  await p.eval(`(function(){MYS.s1.gen++;MYS.s1.talk&&MYS.s1.talk.hide();MYS.s1.stage.offAll(true);document.querySelectorAll('.s1-slip').forEach(function(e){e.remove()});MYS.s1.stage.bg&&MYS.s1.stage.bg('lobby');})()`);
  for (const id of (E.P || 'note boast page card score tray chickenpic two fallen perfect').split(' ')) {
    await p.eval(`MYS.s1.stage.prop(${JSON.stringify(id)})`); await p.sleep(700); await p.shot(`${out}/prop_${L}${s ? 's' : ''}_${id}.png`);
  }
  console.log('오류', JSON.stringify(await p.eval('__mys.errors')));
}
