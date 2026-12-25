/* 카붐문 시험판(?lab=1) — 처음 온 사람이 진짜 손가락·키로 첫 판부터 '다른 방식으로 한 판'까지 해 본다.

     node scripts/frontier/shot.mjs scripts/kaboomoon/game/tests/lab.steps.mjs --timeout 330

   환경변수: ONLY=phone(기본: 폰, 한꺼번에 쏘기 한 판을 끝까지 → 실시간으로 바꿔 한 발) | pc(키보드·마우스로 한꺼번에 쏘기) | fit(여섯 언어 × 좁은 폰에서 글자가 넘치는지) | old(주소에 ?lab 이 없으면 본판 그대로인지)
            SZ=360x640 · DPR=2 · SHOTS=0(사진 안 찍기) · OUT=사진 폴더 · PAGE=games/kaboomoon/
   한 번에 하나만 돌린다(SLOT=a|b 로 둘까지). 틀리면 '실패'를 던지고 끝난다.
   이 PC 가 바쁘면 판(100초)이 검사보다 먼저 흘러가 '다시:' 로 멈춘다 — 게임 탓이 아니니 DPR=1 SHOTS=0 으로 다시 돌린다. */
const E = process.env, ONLY = E.ONLY || 'phone', [W, H] = (E.SZ || (ONLY === 'pc' ? '1280x720' : '360x640')).split('x').map(Number), DPR = +(E.DPR || (ONLY === 'pc' ? 1 : 2)), OUT = E.OUT || 'scripts/kaboomoon/game/tests/out', PAGE = '/' + (E.PAGE || 'games/kaboomoon/').replace(/^\/+/, '');

export default async function (p) {
  const T0 = Date.now(), say = (...a) => console.log(...a), fail = m => { throw new Error('실패: ' + m); }, ok = (c, m) => { if (!c) fail(m); say('  ✓', m, '[' + Math.round((Date.now() - T0) / 1000) + 's]'); };
  const T = (type, pts, ts) => p.cdp('Input.dispatchTouchEvent', Object.assign({ type, touchPoints: pts }, ts ? { timestamp: ts } : {}));
  const tap = async (x, y) => { const t = Date.now() / 1000; await T('touchStart', [{ x, y, id: 1 }], t); await T('touchEnd', [], t + 0.06); };
  const mid = sel => p.eval(`(function(){ var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; var r=e.getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2, r.width, r.height]; })()`);
  const tapOn = async sel => { const m = await mid(sel); if (!m) fail('없는 단추 ' + sel); await tap(m[0], m[1]); await p.sleep(220); };
  const shot = async f => { if (E.SHOTS !== '0') await p.shot(`${OUT}/${f}`); };
  const st = () => p.eval(`(function(){ var m=KBM.m; if(!m) return null; var w=m.view, me=w.units[m.seat]; return { k: Math.round(w.k), vn: w.vn, vb: w.vb|0, nb: w.vb ? w.nextBeat(w.k) : 0, last: w.vlast|0, lock: m.lock, st: me.st, hop: !!me.hop, th: +me.th.toFixed(3), cl: me.cl|0, sc: me.score, n: m.n, over: !!w.over, mine: w.shots.filter(function(s){return s.seat===m.seat;}).length, live: KBM.aim.live, lk: KBM.aim.lk, pts: KBM.aim.pts.length, hc: me.hc|0, lab: w.cfg.lab|0, one: w.cfg.one|0, mi: w.mi, deal: document.documentElement.classList.contains('kb-deal') }; })()`);
  class Again extends Error {} const again = m => { throw new Again('다시: ' + m); };
  const until = async (f, ms, what) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await st(); if (v && f(v)) return v; if (v && v.over && !/끝/.test(what)) again('판이 먼저 끝났다 (' + what + ')'); await p.sleep(70); } fail(what + ' — ' + JSON.stringify(v)); };
  const store = () => p.eval(`(function(){ var o={}; for (var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); if(/^lp_kaboomoon_|^kbm_v2$/.test(k)) o[k]=localStorage.getItem(k); } return JSON.stringify(o); })()`);
  const open = async (q, storage, lang) => { await p.open(PAGE + '?' + q + 'lp_stat=0', { w: W, h: H, dpr: DPR, settle: 1200, clear: true, storage: Object.assign({ lp_stat_me: '1', luckyplz_lang: lang || 'ko' }, storage || {}) }); await p.waitFor(`document.querySelector('#bGo') && !document.querySelector('#bGo').disabled`, 40000); };
  const errs = () => { if (p.errors.length) fail('페이지 오류 ' + JSON.stringify(p.errors.slice(0, 5))); };

  if (ONLY === 'old') {
    /* 주소에 ?lab 이 없으면 본판 그대로: 모양 넷 · 친구와 같이 하기 · 판은 예전 규칙 */
    await open('', { kbm_lab: JSON.stringify({ flow: 'vol', cl: 1 }) });
    ok(await p.eval(`document.querySelector('#who').children.length === 4 && !document.querySelector('#who').classList.contains('lab')`), '본판: 모양 고르기 넷 그대로');
    ok(await p.eval(`!document.querySelector('#bRoom').hidden`), '본판: 친구와 같이 하기 단추가 있다');
    ok(await p.eval(`!KBG.labOn && !window.KBA.v['x']`), '본판: 구운 대포 그림을 받지 않는다');
    ok(!(await p.eval(`performance.getEntriesByType('resource').some(function(r){ return /\\/lab\\//.test(r.name); })`)), '본판: lab 그림 요청 0건');
    await tapOn('#bGo'); await p.waitFor(`KBM.m && KBM.m.view.k > 10`, 40000);
    const c = await p.eval(`(function(){ var w=KBM.m.view; return { lab: w.cfg.lab|0, one: w.cfg.one|0, vb: w.vb|0, cl: w.units.map(function(u){return u.cl|0;}).join(''), bs: w.units.map(function(u){return u.bs|0;}).join('') }; })()`);
    ok(!c.lab && !c.one && !c.vb && /^0+$/.test(c.cl) && /^0+$/.test(c.bs), '본판: 시험판 손잡이가 모두 꺼져 있다 ' + JSON.stringify(c));
    errs(); say('본판 그대로 검사 통과'); return;
  }

  if (ONLY === 'fit') {
    /* 여섯 언어 × 좁은 폰: 시험판 첫 화면의 글자가 제 칸을 넘지 않는다 */
    for (const L of (E.L || 'ko,en,ja,es,pt,zh').split(',')) for (const flow of ['vol', 'rt']) {
      await open('lab=1&', { kbm_lab: JSON.stringify({ flow, cl: 1 }) }, L); await p.sleep(500);
      const bad = await p.eval(`(function(){ var out=[], q=function(sel){ [].forEach.call(document.querySelectorAll(sel), function(e){ if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) out.push(sel + ' "' + e.textContent.trim().slice(0,30) + '" ' + e.scrollWidth + '>' + e.clientWidth + ' / ' + e.scrollHeight + '>' + e.clientHeight); }); }; q('#who button'); q('#who small'); q('#who b'); q('#labNote span'); q('#segT button'); q('#segN button'); q('#badge'); q('#bGo');
        var c=document.querySelector('#card').getBoundingClientRect(), s=document.querySelector('#say').getBoundingClientRect(); if (c.bottom > innerHeight + 1 || c.right > innerWidth + 1 || c.left < -1) out.push('카드가 화면 밖 ' + Math.round(c.bottom) + '>' + innerHeight); if (s.bottom > c.top + 2 && s.top < c.bottom - 2 && s.right > c.left + 2 && s.left < c.right - 2) out.push('한마디가 카드와 겹친다 ' + Math.round(s.bottom) + '>' + Math.round(c.top)); if (s.left < -1 || s.right > innerWidth + 1) out.push('한마디가 화면 밖');
        [].forEach.call(document.querySelectorAll('#who small'), function(e){ var n = Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)); if (n > 2) out.push('대포 설명이 ' + n + '줄: ' + e.textContent); }); return out; })()`);
      await shot(`lab_fit_${L}_${flow}_${W}.png`); ok(!bad.length, L + ' · ' + flow + ' · ' + W + 'px 글자가 제 칸 안 ' + (bad.length ? JSON.stringify(bad) : ''));
      /* 시작 안내 두 줄(세는 동안): 화면 안에 있고 한 칸이 두 줄을 넘지 않는다 */
      await p.waitFor(`!document.querySelector('#bGo').disabled`, 20000); await tapOn('#bGo'); await p.waitFor(`!document.querySelector('#two').hidden && document.querySelector('#two span') && document.querySelector('#two span').textContent`, 15000); await p.sleep(200);
      const two = await p.eval(`(function(){ var e=document.querySelector('#two'), r=e.getBoundingClientRect(), out=[]; if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push('안내가 화면 밖 ' + Math.round(r.left) + '~' + Math.round(r.right)); [].forEach.call(e.querySelectorAll('span'), function(s){ var n=Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight)); if (n > 2) out.push('안내가 ' + n + '줄: ' + s.textContent); if (s.scrollWidth > s.clientWidth + 1) out.push('안내 글자 넘침: ' + s.textContent); }); if (r.height > innerHeight * 0.36) out.push('안내가 화면의 ' + Math.round(100 * r.height / innerHeight) + '%'); return out; })()`);
      await shot(`lab_fit_${L}_${flow}_${W}_two.png`); ok(!two.length, L + ' · ' + flow + ' · 시작 안내가 제 자리 ' + (two.length ? JSON.stringify(two) : ''));
    }
    errs(); say('글자 넘침 검사 통과'); return;
  }

  /* ── 처음 온 사람: 시험판 첫 화면 ── */
  await open('lab=1&' + (E.VB ? 'vb=' + E.VB + '&' : ''), {});
  const before = await store();
  ok(await p.eval(`document.querySelector('#who').children.length === 2 && document.querySelector('#bRoom').hidden`), '시험판 첫 화면: 대포 둘 · 방 단추 없음');
  ok(/시험판/.test(await p.text('#badge')), '시험판 표시가 보인다');
  await p.waitFor(`KBG.labOn`, 15000); ok(true, '구운 대포 그림을 받았다');
  await shot(`lab_${ONLY}_1_home.png`);
  if (ONLY === 'phone') {
    await tapOn('#who button:nth-child(2)'); ok(await p.eval(`document.querySelector('#who button:nth-child(2)').getAttribute('aria-pressed') === 'true' && JSON.parse(localStorage.getItem('kbm_lab')).cl === 1`), '중포를 고르면 표시되고 저장된다');
    const s1 = await p.text('#say'); await tapOn('#segT button:nth-child(2)'); const s2 = await p.text('#say'); ok(s1 !== s2 && JSON.parse(await p.eval(`localStorage.getItem('kbm_lab')`)).flow === 'rt', '실시간 쏘기로 바꾸면 한마디도 바뀐다: ' + s2);
    await tapOn('#segT button:nth-child(1)'); ok((await p.text('#say')) === s1, '한꺼번에 쏘기로 되돌린다: ' + s1);
    await shot(`lab_${ONLY}_2_heavy.png`); await tapOn('#bGo');
  } else { await p.click('#bGo'); }
  await p.waitFor(`KBM.m && KBM.m.view.k > -200`, 40000);
  let v = await st(); ok(v.lab && v.one && v.vb === 600, '판: 시험판 · 달 하나 · 5초 박자'); if (ONLY === 'phone') ok(v.cl === 1, '내 대포가 중포다');
  ok(await p.eval(`/초마다/.test(document.querySelector('#two').textContent)`), '시작 안내가 새 방식의 말이다: ' + (await p.text('#two')).replace(/\s+/g, ' '));
  await until(q => q.k > 30, 15000, '판이 시작되지 않는다');

  const x0 = W * 0.5, y0 = H * 0.72;
  const drag = async (dx, dy, n) => { await T('touchStart', [{ x: x0, y: y0, id: 1 }]); for (let i = 1; i <= n; i++) { await T('touchMove', [{ x: x0 + dx * i / n, y: y0 + dy * i / n, id: 1 }]); await p.sleep(35); } };
  const afterBeat = async gap => { const a = await st(), b = await until(q => q.vn > a.vn || q.nb - q.k > 600 - gap, 9000, '박자가 오지 않는다'); if (b.nb - b.k > 600 - gap) await p.sleep(Math.max(0, (gap - (600 - (b.nb - b.k))) / 120 * 1000)); return st(); };

  if (ONLY === 'phone') {
    /* ① 겨눠 두면 박자에 나간다: 당기는 동안 잠기고, 손을 떼도 남고, 박자 전에는 안 나가고, 박자에 나간다 */
    v = await afterBeat(110);      /* 박자 직후의 '늦게 잠가도 나가는' 0.6초를 지나서 */
    await drag(30, 62, 7); let a = await until(q => q.live && q.lock && q.pts > 0, 3000, '당기는데 조준이 잠기지 않는다'); await shot(`lab_${ONLY}_3_aim.png`);
    await T('touchEnd', []); a = await until(q => !q.live && q.lk && q.lock, 2000, '손을 떼면 잠근 조준이 남아야 한다'); ok(true, '당기면 조준이 잠기고 손을 떼도 남는다 ' + JSON.stringify(a.lock));
    ok(a.mine === 0 && a.n === 1, '박자 전에는 내 포탄이 나가지 않는다'); await shot(`lab_${ONLY}_4_locked.png`);
    const vn0 = a.vn; a = await until(q => q.vn > vn0, 8000, '다음 박자'); a = await until(q => q.mine > 0, 1200, '박자에 내 포탄이 나가지 않았다'); ok(true, '박자(' + a.vn + '번째)에 내 포탄이 나갔다'); await shot(`lab_${ONLY}_5_fire.png`);
    /* ①-b 당기다 그만두면(제자리로 돌아와 놓기 · 전화나 알림으로 끊김) 앞에 잠가 둔 조준이 그대로다 */
    { const L0 = JSON.stringify((await st()).lock), n0 = (await st()).n, differs = q => q.live && q.lock && JSON.stringify(q.lock) !== L0;
      await drag(-44, 66, 7); await until(differs, 2500, '다시 당기는데 조준이 따라 잠기지 않는다');
      for (let i = 6; i >= 0; i--) { await T('touchMove', [{ x: x0 - 44 * i / 7, y: y0 + 66 * i / 7, id: 1 }]); await p.sleep(35); }
      await until(q => JSON.stringify(q.lock) === L0, 1500, '제자리로 돌아왔는데 앞의 조준으로 되돌아가지 않는다'); await T('touchEnd', []); await p.sleep(220); let c1 = await st();
      ok(JSON.stringify(c1.lock) === L0 && c1.n === n0 && !c1.live, '당기다 제자리로 돌아와 놓으면 앞에 잠근 조준 그대로(폴짝도 안 한다)');
      await drag(-44, 66, 7); await until(differs, 2500, '다시 당기는데 조준이 따라 잠기지 않는다(두 번째)'); await T('touchCancel', []);
      await until(q => JSON.stringify(q.lock) === L0 && !q.live, 1500, '끊긴 당기기가 앞의 조준으로 되돌아가지 않는다'); ok(true, '당기다 끊기면 앞에 잠근 조준 그대로 ' + L0); }
    /* ② 폴짝은 박자마다 한 번. 중포는 뛴 박자에 못 쏜다 */
    await until(q => q.st === 'idle' && !q.hop && q.nb - q.k > 330 && q.k >= q.hc, 12000, '폴짝할 틈');
    let b = await st(); await tap(W * 0.82, H * 0.5); let c = await until(q => q.n > b.n, 1500, '톡 쳤는데 폴짝하지 않는다'); ok(true, '톡 치면 폴짝');
    c = await until(q => q.st === 'idle' && !q.hop, 3000, '폴짝이 끝나지 않는다'); ok(Math.abs(c.th - b.th) > 0.05, '자리를 옮겼다 (' + b.th + ' → ' + c.th + ')');
    if (c.vn === b.vn && c.nb - c.k > 60) { await tap(W * 0.82, H * 0.5); await p.sleep(250); const d = await st(); ok(d.n === c.n, '같은 박자에 두 번째 폴짝은 안 된다'); await shot(`lab_${ONLY}_6_hop.png`); }
    if (c.vn === b.vn) { const m0 = (await st()).mine; const d = await until(q => q.vn > c.vn, 8000, '뛴 다음 박자'); await p.sleep(700); const e = await st(); if (e.st === 'idle') ok(e.mine <= m0, '중포: 뛴 박자에는 쏘지 못한다'); await shot(`lab_${ONLY}_7_held.png`);
      const f = await until(q => q.vn > d.vn, 8000, '그다음 박자'); await until(q => q.mine > 0 || q.st !== 'idle' || q.vn > f.vn, 1500, '쉬고 난 박자에는 다시 쏜다'); ok(true, '한 박자 쉬고 다시 쏜다'); }
    /* ③ 끝까지: 가끔 다시 겨누며 논다 */
    let re = 0; while (true) { v = await st(); if (!v || v.over) break; if (v.st === 'idle' && v.nb - v.k > 260 && re++ % 2 === 0) { await drag(re % 4 ? -34 : 30, 50 + (re * 7) % 30, 5); await p.sleep(120); await T('touchEnd', []); } await p.sleep(1500); }
    ok(true, '판이 끝났다 (내 점수 ' + v.sc + ' · 달이 새로 돋은 횟수 ' + v.mi + ')');
    await p.waitFor(`!document.querySelector('#end').hidden && !document.querySelector('#bAgain').disabled && document.querySelector('#bCall').offsetParent`, 30000); await p.sleep(900);
    const end = await p.eval(`(function(){ var q=function(s){return document.querySelector(s);}; return { call: q('#bCall').textContent, wait: q('#wait').textContent, rk: q('#rk').textContent.trim(), again: q('#bAgain').textContent, lab: localStorage.getItem('kbm_lab') }; })()`);
    ok(/실시간/.test(end.call) && /1/.test(end.wait) && !end.rk, '결과: 다른 방식 단추 · 판 수 · 계급 칸 없음 ' + JSON.stringify(end)); await shot(`lab_${ONLY}_8_end.png`);
    const after = await store(); ok(JSON.stringify(Object.keys(JSON.parse(after)).filter(k => /^lp_kaboomoon_/.test(k)).sort()) === JSON.stringify(Object.keys(JSON.parse(before)).filter(k => /^lp_kaboomoon_/.test(k)).sort()) && Object.keys(JSON.parse(after)).every(k => !/^lp_kaboomoon_/.test(k) || JSON.parse(after)[k] === JSON.parse(before)[k]), '계급·기록 저장은 그대로다');
    { const sv = JSON.parse(JSON.parse(after).kbm_v2 || '{}'), lb = JSON.parse(end.lab); ok(!(sv.plays > 0) && !sv.hop && lb.st.vol[0] === 1, '본판의 처음 온 사람 도움은 쓰지 않았다(본판 판수 ' + (sv.plays | 0) + ' · 시험판 판수 ' + lb.st.vol[0] + ')'); }
    /* ④ 다른 방식으로 한 판: 실시간 — 놓으면 바로 나간다 */
    await p.sleep(700); await tapOn('#bCall'); await p.waitFor(`KBM.m && !KBM.m.view.over && KBM.m.view.k > 40 && !KBM.m.view.vb`, 40000); v = await st(); ok(v.lab && !v.vb && v.cl === 1, '실시간 판이 열렸다(중포 그대로)');
    ok(JSON.parse(await p.eval(`localStorage.getItem('kbm_lab')`)).st.sw === 1, '방식을 바꾼 횟수 1');
    await until(q => q.st === 'idle' && !q.deal, 9000, '내 대포가 서 있지 않다'); b = await st(); await drag(30, 62, 6); await p.sleep(200); await T('touchEnd', []); await until(q => q.n > b.n && q.mine > 0, 2500, '실시간: 놓았는데 바로 나가지 않는다'); ok(true, '실시간: 놓으면 바로 발사'); await shot(`lab_${ONLY}_9_rt.png`);
    await tapOn('#bOut'); await p.waitFor(`!document.querySelector('#pause').hidden`, 5000); await p.sleep(400); await tapOn('#bQuit');
    await p.waitFor(`!document.querySelector('#home').hidden && document.querySelector('#who').classList.contains('lab')`, 15000).catch(() => fail('나가면 시험판 첫 화면으로 돌아와야 한다')); ok(await p.eval(`document.querySelector('#segT button:nth-child(2)').getAttribute('aria-pressed') === 'true'`), '나가면 시험판 첫 화면 · 마지막 방식(실시간)이 골라져 있다');
  } else {
    /* PC: 키보드 — ↑ 로 각도, 스페이스를 눌렀다 떼면 잠금, 박자에 발사, → 로 폴짝. 마우스로 끌어도 잠긴다 */
    const key = (type, k, code) => p.cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: { ArrowUp: 38, ArrowRight: 39, ' ': 32 }[k] });
    /* ↑ 만 누르고 박자를 넘긴 사람: 잠기지 않고(길은 깜빡인다), 안내가 Space 를 말하고, 박자에 내 포탄은 나가지 않는다 */
    const kbs = () => p.eval(`(function(){ var a = KBM.aim, e = document.querySelector('#tip'); return { kb: !!a.kb, ok: !!a.ok, live: !!a.live, lock: KBM.m.lock || null, tip: e.hidden ? '' : e.querySelector('span').textContent, cls: e.className, finger: e.hidden ? '' : getComputedStyle(e.querySelector('.f')).display, word: KBT.t('labKb'), pops: KBV.popsAt.map(function (q) { return q[0]; }) }; })()`);
    await afterBeat(110); await key('keyDown', 'ArrowUp', 'ArrowUp'); await p.sleep(260); await key('keyUp', 'ArrowUp', 'ArrowUp'); await p.sleep(260); let kq = await kbs();
    ok(kq.kb && kq.live && !kq.ok && !kq.lock, '키보드: ↑ 만 눌러서는 조준이 잠기지 않는다(깜빡이는 길)'); ok(kq.tip === kq.word && kq.cls === 'kb' && kq.finger === 'none', '키보드: 안내가 Space 를 말한다 — ' + kq.tip); await shot(`lab_pc_2_arrow_only.png`);
    { const s0 = await st(), s1 = await until(q => q.vn > s0.vn, 8000, '다음 박자'); await p.sleep(300); kq = await kbs(); const s2 = await st(); ok(s2.mine === 0 && !kq.lock, '키보드: ↑ 만 누르고 넘긴 박자에는 내 포탄이 나가지 않는다'); ok(kq.pops.includes(kq.word), '키보드: 그 박자에 내 대포 위에 까닭이 뜬다 — ' + kq.word); await shot(`lab_pc_2_arrow_beat.png`); }
    await afterBeat(110); await key('keyDown', 'ArrowUp', 'ArrowUp'); await p.sleep(300); await key('keyUp', 'ArrowUp', 'ArrowUp'); await key('keyDown', ' ', 'Space'); await p.sleep(300); const midq = await st(); await p.sleep(150); await key('keyUp', ' ', 'Space');
    ok(!midq.lock || midq.lock.p > 0.5, '키보드: 모으는 동안에는 덜 모은 힘이 잠기지 않는다 ' + JSON.stringify(midq.lock));
    let a = await until(q => q.lock && q.lk && JSON.stringify(q.lock) !== JSON.stringify(midq.lock), 2500, '키보드로 조준이 잠기지 않는다'); ok(a.mine === 0, '키보드: 스페이스를 떼면 잠기고, 박자 전에는 안 나간다 ' + JSON.stringify(a.lock)); await shot(`lab_pc_3_locked.png`);
    a = await until(q => q.vn > a.vn, 8000, '다음 박자'); await until(q => q.mine > 0, 1200, '키보드: 박자에 나가지 않았다'); ok(true, '키보드: 박자에 발사'); await shot(`lab_pc_4_fire.png`);
    await until(q => q.st === 'idle' && !q.hop && q.k >= q.hc && q.nb - q.k > 200, 12000, '폴짝할 틈'); const b = await st(); await key('keyDown', 'ArrowRight', 'ArrowRight'); await p.sleep(80); await key('keyUp', 'ArrowRight', 'ArrowRight'); await until(q => q.n > b.n, 1500, '키보드: → 로 폴짝하지 않는다'); ok(true, '키보드: → 로 폴짝');
    await until(q => q.st === 'idle' && !q.hop, 4000, '폴짝이 끝나지 않는다'); await afterBeat(110);
    const M = async (type, x, y, b) => p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: b, clickCount: 1 });
    const l0 = JSON.stringify((await st()).lock); await M('mousePressed', W * 0.5, H * 0.6, 1); for (let i = 1; i <= 6; i++) { await M('mouseMoved', W * 0.5 - 12 * i, H * 0.6 + 14 * i, 1); await p.sleep(40); } await p.sleep(200); await M('mouseReleased', W * 0.5 - 72, H * 0.6 + 84, 0);
    a = await until(q => q.lk && JSON.stringify(q.lock) !== l0, 2500, '마우스로 끌어도 조준이 바뀌지 않는다'); ok(true, '마우스: 끌면 조준이 바뀌어 잠긴다 ' + JSON.stringify(a.lock)); await shot(`lab_pc_5_mouse.png`);
  }
  errs(); say('시험판 ' + ONLY + ' 검사 통과');
}
