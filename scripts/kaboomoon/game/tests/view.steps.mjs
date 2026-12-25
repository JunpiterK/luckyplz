/* 카붐문 — 시점(전체 ↔ 가까이 · 돌려 보기 · 표적 확대 창)을 진짜 손가락·마우스·키로 눌러 본다.

     node scripts/frontier/shot.mjs scripts/kaboomoon/game/tests/view.steps.mjs --timeout 240

   환경변수: SZ=360x640(기본) · DPR=2.25 · N=4|8|12 · ONLY=phone|pc(비우면 화면 폭으로 고른다) · STEP=aim(폰 ①~③ 겨누기·단추)|hands(폰 ④~⑥ 두 손가락·단추 밀기)|hop(폰 ⑦ 돌려 본 채 폴짝)|first(폰: 처음 온 사람 — 안내가 떠 있는 동안 단추가 쉰다). 비우면 폰은 ①~⑦ 전부(느린 PC 에서는 판이 먼저 끝나니 나눠 돌린다) · OUT=사진 폴더 · TAG=이름 앞머리 · SHOTS=0(사진 안 찍기) · Q=화질 칸(0 = 가장 좋게) · SLOW=기다리는 시간 배수
            이 PC 가 바쁘면 판(100초)이 검사보다 먼저 끝난다 — 그때는 '판이 먼저 끝났다'로 멈춘다(게임 탓이 아니다). DPR=1 SHOTS=0 으로 가볍게 다시 돌린다
            PAGE=games/kaboomoon/ (앞 빗금 없이)
   한 번에 하나만 돌린다(SLOT=a|b 로 둘까지). 틀리면 '실패'를 던지고 끝난다.
   폰: 겨누면 확대 창이 뜬다 → 단추를 톡 = 가까이 → 가까이에서 멀리 겨누면 물러난다 → 두 손가락으로 돌리기·벌리기(쏘지 않는다) → 단추를 밀어 돌리기 → 손을 떼면 돌아온다
   PC: 휠 = 확대 · V = 전체/가까이 · Q·E = 돌리기 · 오른쪽 단추로 끌기 = 돌리기 */
const E = process.env, [W, H] = (E.SZ || '360x640').split('x').map(Number), DPR = +(E.DPR || 2.25), N = +(E.N || 4), TAG = E.TAG || 'view', OUT = E.OUT || 'scripts/kaboomoon/game/tests/out', PAGE = '/' + (E.PAGE || 'games/kaboomoon/').replace(/^\/+/, ''), MODE = E.ONLY || (W >= 900 ? 'pc' : 'phone');

export default async function (p) {
  const T0 = Date.now(), SLOW = +(E.SLOW || 1), say = (...a) => console.log(...a), fail = m => { throw new Error('실패: ' + m); }, ok = (c, m) => { if (!c) fail(m); say('  ✓', m, '[' + Math.round((Date.now() - T0) / 1000) + 's]'); };
  const T = (type, pts, ts) => p.cdp('Input.dispatchTouchEvent', Object.assign({ type, touchPoints: pts }, ts ? { timestamp: ts } : {}));
  /* 톡: 닿은 때와 뗀 때를 적어 보낸다 — 이 PC 가 바빠 두 명령 사이가 벌어져도 손가락은 0.06초 만에 뗀 것이다(진짜 손가락의 시각은 화면이 끊겨도 정확하다) */
  const tap = async (x, y) => { const t = Date.now() / 1000; await T('touchStart', [{ x, y, id: 1 }], t); await T('touchEnd', [], t + 0.06); };
  const shot = async f => { if (E.SHOTS !== '0') await p.shot(f); };
  const st = () => p.eval(`(function(){ var L=KBV.look, m=KBM.m, a=KBM.aim, c=KBV.cam, me=m.view.units[m.seat]; return { mode:L.mode, z:+L.z.toFixed(3), off:+L.off.toFixed(3), lens:+L.lens.toFixed(2), s:+c.s.toFixed(4), k:m.view.k, n:m.n, live:a.live, end:!!a.end, st:me?me.st:'', ang:+a.ang.toFixed(1), act:L.active, fd:+((KBV.V.fd||0)*1000).toFixed(0), deal:!!m.view.calm||document.documentElement.classList.contains('kb-deal'), over:!!(m.over||m.view.over), oi:m.view.oi, k0:me?me.k0:0, held:!!m.held, pend:!!m.pend, rl:me?Math.round(me.rl-m.view.k):0, tip:document.querySelector('#tip').hidden?'':document.querySelector('#tip').className }; })()`);
  class Again extends Error {} const again = m => { throw new Again('다시: ' + m); };      /* 게임 탓이 아니라 이 PC 가 바빠서 못 본 것 — 바깥에서 다시 돌린다 */
  const until = async (f, ms, what) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms * SLOW) { v = await st(); if (f(v)) return v; if (v.over) again('판이 먼저 끝났다 (' + what + ')'); await p.sleep(90); } fail(what + ' — ' + JSON.stringify(v)); };
  /* 한 대목을 해 보다가 달이 깨졌거나(카드 고르기) 내 대포가 맞았으면 그 대목만 다시 한다(두 번까지). 판이 끝났으면 통째로 다시. 다른 까닭의 실패는 그대로 실패다 */
  const stable = async fn => { for (let tr = 0; ; tr++) { await calm(); const a = await st(); try { return await fn(a); } catch (e) { if (e instanceof Again) throw e; try { await T('touchEnd', []); } catch (_) {} const b = await st(); if (b.over) again('판이 먼저 끝났다 (' + e.message.slice(0, 70) + ')'); const why = b.oi !== a.oi || b.deal ? '달이 깨졌다' : b.k0 !== a.k0 || b.st !== 'idle' ? '그사이 내 대포가 맞았다' : ''; if (!why) throw e; if (tr >= 2) again(why + ' ×3 (' + e.message.slice(0, 70) + ')'); say('  · ' + why + ' — 이 대목을 다시 (' + e.message.slice(4, 50) + ')'); await p.sleep(800); } } };
  const calm = async () => { await until(v => v.st === 'idle' && !v.deal, 16000, '내 대포가 땅에 서 있지 않다'); };      /* 맞아서 날아가는 중이거나 달이 깨져 카드를 고르는 중이면 기다린다 */
  const B = () => p.eval(`(function(){ var r=document.querySelector('#bView').getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2, r.width, document.querySelector('#bView').hidden]; })()`);

  await p.open(PAGE + '?lp_stat=0', { w: W, h: H, dpr: DPR, settle: 1500, clear: true, storage: Object.assign({ lp_stat_me: '1', luckyplz_lang: 'ko' }, E.STEP === 'first' ? {} : { kbm_v2: JSON.stringify({ plays: 9, hop: 1 }) }) });      /* 첫 판 안내(손가락 그림)가 떠 있는 동안에는 시점 단추가 쉰다 — 나머지 검사는 해 본 사람으로 */
  await p.waitFor(`document.querySelector('#bGo') && !document.querySelector('#bGo').disabled`, 40000);
  await p.eval(`KBV.quality(${+(E.Q || 0)})`);
  ok(!(await p.eval(`KBV.look.active`)), '첫 화면(시연)에서는 시점 조작이 꺼져 있다');
  ok(await p.eval(`document.querySelector('#bView').hidden`), '첫 화면에는 시점 단추가 없다');
  await p.eval(`(function(){ var b=[].slice.call(document.querySelectorAll('#segN button')).filter(function(x){return x.textContent.trim()==='${N}';})[0]; if(b) b.click(); })()`);
  await p.sleep(200); await p.click('#bGo');
  await p.waitFor(`KBM.m && KBM.m.view.k > 40`, 40000);
  let v = await st(); ok(v.act && v.mode === 'wide' && v.z === 1, '판이 시작되면 전체 보기 · 시점 조작 켜짐');
  const wide = v.s; let btn = await B();
  ok(!btn[3] && btn[2] >= 44, '시점 단추가 보이고 44px 이상(' + Math.round(btn[2]) + 'px)');

  const vis = () => p.eval(`getComputedStyle(document.querySelector('#bView')).visibility`), tipOn = () => p.eval(`!document.querySelector('#tip').hidden`);
  if (E.STEP === 'first') {
    /* 처음 온 사람: 손가락 안내가 떠 있는 동안 단추는 쉬고(안내 글을 덮지 않게), 한 발 쏘고 나면 나온다 */
    const x0 = W * 0.5, y0 = H * 0.72; await p.waitFor(`!document.querySelector('#tip').hidden`, 8000); ok((await vis()) === 'hidden', '첫 판: 손가락 안내가 떠 있는 동안 시점 단추는 쉰다'); await shot(`${OUT}/${TAG}_first_tip.png`);
    await calm(); const n0 = (await st()).n; await T('touchStart', [{ x: x0, y: y0, id: 1 }]); for (let i = 1; i <= 6; i++) { await T('touchMove', [{ x: x0 + 26 * i / 6, y: y0 + 44 * i / 6, id: 1 }]); await p.sleep(40); } await p.sleep(200); await T('touchEnd', []);
    await until(q => q.n > n0, 4000, '첫 발이 나가지 않았다'); const t0 = Date.now(); let seen = false; while (Date.now() - t0 < 6000 && !seen) { seen = !(await tipOn()) && (await vis()) === 'visible'; await p.sleep(120); }
    ok(seen, '첫 발을 쏘고 안내가 걷히면 시점 단추가 나온다'); await shot(`${OUT}/${TAG}_first_after.png`);
    if (p.errors.length) fail('페이지 오류 ' + JSON.stringify(p.errors.slice(0, 5))); say('처음 온 사람 검사 통과'); return;
  }
  ok((await vis()) === 'visible', '해 본 사람에게는 시작부터 단추가 보인다');
  if (MODE === 'phone') {
    const x0 = W * 0.5, y0 = H * 0.72, run = n => !E.STEP || E.STEP === n; let n1 = 0;
    if (run('aim')) {
    const pull = async (dx, dy, n, yy) => { await T('touchStart', [{ x: x0, y: yy, id: 1 }]); for (let i = 1; i <= n; i++) { await T('touchMove', [{ x: x0 + dx * i / n, y: yy + dy * i / n, id: 1 }]); await p.sleep(40); } };
    /* ① 살짝 당겨 가까운 데를 겨눈다 → 떨어질 자리가 생기고 확대 창이 뜬다 */
    v = await stable(async a => { await pull(26, 44, 6, y0); const q = await until(z => z.live && z.end && z.lens > 0.8, 4000, '겨누는데 확대 창이 안 뜬다'); await shot(`${OUT}/${TAG}_1_lens.png`); await T('touchEnd', []); await until(z => z.n > a.n, 3000, '손을 뗐는데 발사되지 않았다'); return q; });
    ok(true, '겨누면 표적 확대 창이 뜬다 (lens ' + v.lens + ')'); ok(true, '손을 떼면 발사');
    await p.sleep(350); v = await st(); say('  · 쏜 뒤 확대 창', v.lens); await shot(`${OUT}/${TAG}_2_lens_fly.png`);
    /* ①-나 당기는 중에 다른 손가락이 닿기만 한 것은 없던 일 — 놓으면 그 발은 나간다 */
    await p.sleep(1300);
    await stable(async a => { await pull(26, 44, 6, y0); await until(z => z.live, 3000, '겨누지 못했다'); await T('touchStart', [{ x: x0 + 26, y: y0 + 44, id: 1 }, { x: W * 0.2, y: H * 0.45, id: 2 }]); await p.sleep(180); if (!(await st()).live) fail('당기는 중에 다른 손가락이 닿기만 했는데 조준이 풀렸다'); await T('touchEnd', []); await until(z => z.n > a.n, 4500, '스친 손가락 때문에 쏘려던 발이 사라졌다'); });
    ok(true, '당기는 중에 다른 손가락이 닿기만 해서는 조준이 풀리지 않는다'); ok(true, '손을 놓으면 그 발은 나간다');
    /* ①-다 둘째 손가락만 먼저 뗀다. 이 브라우저의 손가락 명령으로는 둘 가운데 하나만 뗄 수 없어(둘이 같이 떼어진다) 이 대목만 합성 이벤트로 본다 — 게임의 같은 처리기를 탄다 */
    await p.sleep(1300);
    await stable(async () => { const r = await p.eval(`(function(){ var cv=document.querySelector('#cv'), x=${x0}, y=${y0}, ev=function(t, id, px, py, pri, el){ (el||window).dispatchEvent(new PointerEvent(t, { pointerId:id, pointerType:'touch', isPrimary:pri, clientX:px, clientY:py, bubbles:true, cancelable:true })); };
      ev('pointerdown', 71, x, y, true, cv); for (var i=1;i<=6;i++) ev('pointermove', 71, x+26*i/6, y+44*i/6, true); var r = { live0: KBM.aim.live };
      ev('pointerdown', 72, ${W * 0.2}, ${H * 0.45}, false, cv); r.live1 = KBM.aim.live; ev('pointerup', 72, ${W * 0.2}, ${H * 0.45}, false); r.live2 = KBM.aim.live;
      var n = KBM.m.n; ev('pointerup', 71, x+26, y+44, true); r.fired = KBM.m.n > n || !!KBM.m.pend; return r; })()`); if (!r.live0 || !r.live1 || !r.live2 || !r.fired) fail('둘째 손가락만 먼저 뗐을 때 — ' + JSON.stringify(r)); });
    ok(true, '(합성 이벤트) 둘째 손가락만 먼저 떼도 조준은 그대로이고, 놓으면 나간다');

    /* ② 단추를 톡 → 가까이 */
    await p.sleep(900);
    v = await stable(async a => { await p.eval(`KBV.look.set('wide')`); await p.sleep(300); btn = await B(); await tap(btn[0], btn[1]); const q = await until(z => z.mode === 'close' && z.s > wide * 1.6, 5000, '단추를 눌렀는데 가까이 보기가 안 됐다'); if (q.n !== a.n) fail('단추를 눌렀는데 쏘거나 뛰었다 — ' + JSON.stringify(q)); return q; });
    ok(true, '단추 톡 = 가까이 보기 (' + (v.s / wide).toFixed(2) + '배)'); ok(await p.eval(`localStorage.getItem('lp_kaboomoon_view')`) === 'close', '고른 시점을 기기에 기억한다');
    ok(true, '단추를 눌러도 쏘거나 뛰지 않는다'); await p.sleep(500); await shot(`${OUT}/${TAG}_3_close.png`);

    /* ③ 가까이에서 멀리 겨눈다 → 길이 보일 때까지 물러난다. 겨누는 중에 둘째 손가락: 닿기만 해서는 그대로, 움직이면 시점 손짓이 되어 조준이 풀린다(그 발은 나가지 않는다) */
    v = await stable(async a => { await p.eval(`KBV.look.set('close')`); await p.sleep(500); await pull(70, 96, 8, y0 - 40); const q = await until(z => z.live && z.s < wide * 1.45, 5000, '멀리 겨눠도 물러나지 않는다'); await p.sleep(400); await shot(`${OUT}/${TAG}_4_close_aim.png`);
      await T('touchStart', [{ x: x0 + 70, y: y0 + 56, id: 1 }, { x: W * 0.25, y: H * 0.4, id: 2 }]); await p.sleep(120); if (!(await st()).live) fail('둘째 손가락이 닿기만 했는데 조준이 풀렸다');
      for (let i = 1; i <= 4; i++) { await T('touchMove', [{ x: x0 + 70, y: y0 + 56, id: 1 }, { x: W * 0.25 - 6 * i, y: H * 0.4, id: 2 }]); await p.sleep(35); }
      await until(z => !z.live, 3000, '둘째 손가락을 움직였는데 조준이 안 풀린다'); await T('touchEnd', []); await p.sleep(200); const z = await st(); if (z.n !== a.n) fail('조준을 푼 뒤 손을 다 뗐는데 쏘거나 뛰었다 — ' + JSON.stringify(z)); return q; });
    ok(true, '가까이에서 멀리 겨누면 물러난다 (' + (v.s / wide).toFixed(2) + '배)'); ok(true, '둘째 손가락이 닿기만 해서는 조준이 풀리지 않는다'); ok(true, '겨누는 중에 둘째 손가락을 움직이면 조준이 풀린다(시점 손짓)'); ok(true, '조준을 푼 뒤 손을 다 떼도 쏘거나 뛰지 않는다');
    await until(q => Math.abs(q.off) < 0.02, 6000, '손을 뗐는데 내 대포로 돌아오지 않는다');
    }
    if (run('hands')) {
    /* ④ 두 손가락으로 달을 돌린다 */
    await p.eval(`KBV.look.set('close')`); await p.sleep(700); await calm(); n1 = (await st()).n;
    let ax = x0 + 70, bx = W * 0.25; await T('touchStart', [{ x: ax, y: y0 + 56, id: 1 }]); await T('touchStart', [{ x: ax, y: y0 + 56, id: 1 }, { x: bx, y: H * 0.4, id: 2 }]); await p.sleep(60);
    for (let i = 1; i <= 10; i++) { await T('touchMove', [{ x: ax - 9 * i, y: y0 + 56, id: 1 }, { x: bx - 9 * i, y: H * 0.4, id: 2 }]); await p.sleep(35); }
    v = await until(q => Math.abs(q.off) > 0.12, 5000, '두 손가락으로 밀어도 달이 돌지 않는다'); ok(true, '두 손가락으로 밀면 달이 돈다 (off ' + v.off + ')'); await p.sleep(250); await shot(`${OUT}/${TAG}_5_spin.png`);
    await T('touchEnd', []); await p.sleep(150); v = await st(); ok(v.n === n1, '두 손가락을 쓰는 동안과 뗀 뒤에 쏘거나 뛰지 않는다');
    v = await until(q => Math.abs(q.off) < 0.02, 6000, '손을 뗐는데 내 대포로 돌아오지 않는다'); ok(true, '손을 떼면 잠시 뒤 내 대포로 돌아온다');
    /* ⑤ 오므리면 전체로 */
    await T('touchStart', [{ x: W * 0.2, y: H * 0.5, id: 1 }]); await T('touchStart', [{ x: W * 0.2, y: H * 0.5, id: 1 }, { x: W * 0.8, y: H * 0.5, id: 2 }]);
    for (let i = 1; i <= 12; i++) { await T('touchMove', [{ x: W * 0.2 + W * 0.022 * i, y: H * 0.5, id: 1 }, { x: W * 0.8 - W * 0.022 * i, y: H * 0.5, id: 2 }]); await p.sleep(35); }
    await T('touchEnd', []); v = await until(q => q.mode === 'wide', 3000, '오므려도 전체 보기가 안 된다'); ok(true, '두 손가락을 오므리면 전체 보기 (z ' + v.z + ')');
    ok(await p.eval(`localStorage.getItem('lp_kaboomoon_view')`) === 'wide', '손짓으로 바꾼 시점도 기억한다'); ok((await st()).n === n1, '오므리는 동안 쏘지 않는다');
    /* 벌리면 가까이 */
    await T('touchStart', [{ x: W * 0.42, y: H * 0.5, id: 1 }]); await T('touchStart', [{ x: W * 0.42, y: H * 0.5, id: 1 }, { x: W * 0.58, y: H * 0.5, id: 2 }]);
    for (let i = 1; i <= 12; i++) { await T('touchMove', [{ x: W * 0.42 - W * 0.022 * i, y: H * 0.5, id: 1 }, { x: W * 0.58 + W * 0.022 * i, y: H * 0.5, id: 2 }]); await p.sleep(35); }
    await T('touchEnd', []); v = await until(q => q.mode === 'close', 3000, '벌려도 가까이 보기가 안 된다'); ok(true, '두 손가락을 벌리면 가까이 보기 (z ' + v.z + ')');
    /* ⑥ 단추를 누른 채 옆으로 밀기 */
    await p.sleep(400); await calm(); btn = await B(); await T('touchStart', [{ x: btn[0], y: btn[1], id: 1 }]); for (let i = 1; i <= 10; i++) { await T('touchMove', [{ x: btn[0] - 11 * i, y: btn[1], id: 1 }]); await p.sleep(35); }
    v = await until(q => Math.abs(q.off) > 1.2 && q.mode === 'close', 5000, '단추를 누른 채 밀어도 달이 돌지 않는다'); ok(true, '단추를 누른 채 밀면 달이 돈다 (off ' + v.off + ')'); await p.sleep(450); await shot(`${OUT}/${TAG}_6_slide.png`);      /* 느린 PC 에서는 손가락 움직임이 다음 화면에 묶여 늦게 닿는다 — 기다려 준다 */
    await T('touchEnd', []); await p.sleep(250); v = await st(); ok(v.mode === 'close' && v.n === n1, '밀었다 떼면 시점은 그대로(전체/가까이가 바뀌지 않는다)');
    v = await until(q => Math.abs(q.off) < 0.02, 6000, '단추에서 손을 뗐는데 돌아오지 않는다'); ok(true, '단추에서 손을 떼면 돌아온다');
    }
    if (run('hop')) {
    /* ⑦ 돌려 놓은 채 톡 → 화면에서 본 쪽으로 뛰고 돌아온다. 맞아서 날아가는 중이면 뛸 수 없으니 될 때까지 다섯 번 해 본다(끝내 못 하면 실패 — 건너뛰지 않는다) */
    let hopped = false;
    for (let tr = 0; tr < 5 && !hopped; tr++) {
      await calm(); btn = await B(); await T('touchStart', [{ x: btn[0], y: btn[1], id: 1 }]); for (let i = 1; i <= 14; i++) { await T('touchMove', [{ x: btn[0] - 11 * i, y: btn[1], id: 1 }]); await p.sleep(25); } await T('touchEnd', []);
      /* 돌린 각·내 자리·폴짝 쉬는 시간을 한 번에 읽고(느린 PC 에서 읽는 사이에 시점이 돌아오지 않게) 바로 톡 */
      const q0 = await p.eval(`(function(){ var m=KBM.m, u=m.view.units[m.seat]; return { th:u.th, off:KBV.look.off, n:m.n, ok:u.st==='idle' && !u.hop && m.view.k >= u.hc && !m.view.calm && Math.cos(KBV.look.off) < -0.2 }; })()`);
      if (!q0.ok) { await p.sleep(700); continue; }
      await p.eval(`window.__tap = null; addEventListener('pointerup', function(e){ window.__tap = { dt: Math.round(e.timeStamp - KBM.aim.t0), far: Math.round(KBM.aim.far), on: KBM.aim.on, type: e.type }; }, { once: true, capture: true })`);
      await tap(W * 0.2, H * 0.45); await p.sleep(900);
      const q1 = await p.eval(`(function(){ var m=KBM.m, u=m.view.units[m.seat]; return { th:u.th, n:m.n, st:u.st }; })()`), d = Math.atan2(Math.sin(q1.th - q0.th), Math.cos(q1.th - q0.th));
      if (q1.n === q0.n && q1.st !== 'idle') continue;      /* 누르는 순간 맞았다 — 다시 */
      if (q1.n === q0.n) fail('돌려 본 채 톡 했는데 뛰지 않았다 — ' + JSON.stringify({ q0, q1, tap: await p.eval(`window.__tap`), now: await st() })); ok(true, '돌려 본 채 톡 하면 폴짝 뛴다'); ok(Math.abs(d) > 0.05 && d > 0, '반 바퀴 돌려 본 채 왼쪽을 톡 = 화면에서 왼쪽으로 뛴다 (돌린 각 ' + q0.off.toFixed(2) + ', 움직인 각 ' + d.toFixed(2) + ')'); hopped = true;
    }
    if (!hopped) fail('돌려 본 채 폴짝을 다섯 번 해 봤지만 한 번도 뛸 수 있는 때가 없었다');
    v = await until(q => Math.abs(q.off) < 0.02, 6000, '폴짝 뒤에 시점이 내 대포로 돌아오지 않는다'); ok(true, '폴짝 하면 시점이 내 대포로 돌아온다');
    await shot(`${OUT}/${TAG}_7_end.png`);
    }
  } else {
    /* PC */
    const cx = W * 0.5, cy = H * 0.5; await p.mouse(cx, cy);
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -300 }); await p.sleep(80); await p.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -300 });
    v = await until(q => q.mode === 'close' && q.s > wide * 1.4, 5000, '휠을 굴려도 확대되지 않는다'); ok(true, '휠 = 확대 (z ' + v.z + ')'); await p.sleep(600); await shot(`${OUT}/${TAG}_pc_1_close.png`);
    await p.key('v', 'KeyV', 'keyDown', 86); await p.key('v', 'KeyV', 'keyUp', 86); v = await until(q => q.mode === 'wide', 3000, 'V 를 눌러도 전체 보기가 안 된다'); ok(true, 'V = 전체 보기');
    await p.key('v', 'KeyV', 'keyDown', 86); await p.key('v', 'KeyV', 'keyUp', 86); v = await until(q => q.mode === 'close', 3000, 'V 를 다시 눌러도 가까이 보기가 안 된다'); ok(true, 'V 한 번 더 = 가까이 보기');
    await p.key('e', 'KeyE', 'keyDown', 69); await p.sleep(700); v = await st(); ok(v.off > 0.3, 'E 를 누르고 있으면 달이 돈다 (off ' + v.off + ')'); await shot(`${OUT}/${TAG}_pc_2_spin.png`); await p.key('e', 'KeyE', 'keyUp', 69);
    v = await until(q => Math.abs(q.off) < 0.02, 6000, 'E 를 뗐는데 돌아오지 않는다'); ok(true, '키를 떼면 돌아온다');
    await p.key('q', 'KeyQ', 'keyDown', 81); await p.sleep(500); v = await st(); ok(v.off < -0.2, 'Q 는 반대쪽 (off ' + v.off + ')'); await p.key('q', 'KeyQ', 'keyUp', 81);
    await until(q => Math.abs(q.off) < 0.02, 6000, 'Q 를 뗐는데 돌아오지 않는다');
    /* 오른쪽 단추로 끌기 */
    const n0 = (await st()).n, R = (type, x, y, b) => p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'right', buttons: b, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' });
    await R('mousePressed', cx, cy - 120, 2); for (let i = 1; i <= 10; i++) { await R('mouseMoved', cx + 14 * i, cy - 120, 2); await p.sleep(30); }
    v = await st(); ok(Math.abs(v.off) > 0.1, '오른쪽 단추로 끌면 달이 돈다 (off ' + v.off + ')'); await R('mouseReleased', cx + 140, cy - 120, 0);
    ok((await st()).n === n0, '시점을 바꾸는 동안 쏘거나 뛰지 않는다'); await until(q => Math.abs(q.off) < 0.02, 6000, '오른쪽 단추를 뗐는데 돌아오지 않는다'); ok(true, '놓으면 돌아온다');
    /* 겨누기(마우스) → 전체로 물러나고 확대 창 */
    await p.key('v', 'KeyV', 'keyDown', 86); await p.key('v', 'KeyV', 'keyUp', 86); await until(q => q.mode === 'wide' && q.s < wide * 1.1, 5000, '전체로 돌아오지 않는다'); await calm();
    await p.mouse(cx, cy + 120, 'mousePressed'); for (let i = 1; i <= 6; i++) { await p.mouse(cx + 6 * i, cy + 120 + 9 * i, 'mouseMoved', true); await p.sleep(40); }
    v = await until(q => q.live && q.end && q.lens > 0.8, 4000, 'PC 에서 겨누는데 확대 창이 안 뜬다'); ok(true, 'PC 에서도 겨누면 확대 창'); await shot(`${OUT}/${TAG}_pc_3_lens.png`);
    await p.mouse(cx + 36, cy + 174, 'mouseReleased');
    /* 단추를 마우스로 누른 뒤에도 키가 듣는다(초점이 단추에 남아 키가 죽지 않는다) */
    const sb = await p.eval(`(function(){ var r=document.querySelector('#bSnd').getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2]; })()`);
    await p.mouse(sb[0], sb[1], 'mousePressed'); await p.mouse(sb[0], sb[1], 'mouseReleased'); await p.sleep(150); await p.mouse(sb[0], sb[1], 'mousePressed'); await p.mouse(sb[0], sb[1], 'mouseReleased'); await p.sleep(150);
    say('  · 소리 단추를 누른 뒤 초점:', await p.eval(`document.activeElement && (document.activeElement.id || document.activeElement.tagName)`));
    await p.key('e', 'KeyE', 'keyDown', 69); await p.sleep(450); v = await st(); ok(v.off > 0.2, '단추를 마우스로 누른 뒤에도 E 가 듣는다 (off ' + v.off + ')');
    /* E 를 누른 채 초점이 단추로 가고 Shift 가 섞여도, 떼면 멈춘다 */
    await p.eval(`document.querySelector('#bSnd').focus()`); await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'E', code: 'KeyE', windowsVirtualKeyCode: 69, modifiers: 8 }); await p.sleep(200);
    const o1 = (await st()).off; await p.sleep(350); const o2 = (await st()).off; ok(Math.abs(o2) <= Math.abs(o1) + 0.001, '초점이 단추에 있고 Shift 가 섞여도 뗀 키는 받는다 (off ' + o1 + ' → ' + o2 + ')'); await p.eval(`document.activeElement && document.activeElement.blur()`);
    await until(q => Math.abs(q.off) < 0.02, 6000, '키를 뗐는데 돌아오지 않는다'); ok(true, '뗀 뒤 내 대포로 돌아온다');
    /* 폴짝도: 단추에 초점이 있어도 A 가 듣는다 */
    let hopN = false; for (let tr = 0; tr < 6 && !hopN; tr++) { await calm(); await p.eval(`document.querySelector('#bSnd').focus()`); const q0 = await p.eval(`(function(){ var m=KBM.m, u=m.view.units[m.seat]; return { n:m.n, ok:u.st==='idle' && !u.hop && m.view.k >= u.hc && !m.view.calm }; })()`); if (!q0.ok) { await p.sleep(600); continue; } await p.key('a', 'KeyA', 'keyDown', 65); await p.key('a', 'KeyA', 'keyUp', 65); await p.sleep(300); hopN = (await st()).n > q0.n; }
    ok(hopN, '단추에 초점이 있어도 A 로 폴짝 뛴다'); await p.eval(`document.activeElement && document.activeElement.blur()`);
  }
  if (p.errors.length) fail('페이지 오류 ' + JSON.stringify(p.errors.slice(0, 5)));
  say('시점 검사 통과 (' + MODE + ' ' + W + 'x' + H + ' · ' + N + '명)');
}
