/* 짧은 확인용: Q="js 식" EP= SCENE= TOY= */
export default async function (p) {
  if (p.cdp) { await p.cdp('Network.enable', {}); await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google*', '*gstatic*'] }); }
  const E = process.env; await p.open(`/games/mystery/?dev=1&lang=ko&s1=${E.EP || 1}${E.SCENE ? ':' + E.SCENE : ''}${E.TOYN ? '&toy=' + E.TOYN : ''}`, { w: 390, h: 844, dpr: 1, settle: 2500, clear: true });
  console.log(JSON.stringify(await p.eval(E.Q)));
}
