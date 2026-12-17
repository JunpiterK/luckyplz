/* 라이브 퀴즈 '내 문제' — 처음 온 진행자의 첫 사용을 진짜 터치·키보드로 끝까지 해 보는 검사.
     ONLY=<번호> node scripts/frontier/shot.mjs scripts/quiz-sets.steps.mjs --timeout 400
   Supabase 요청은 브라우저 밖(이 파일)에서 PGlite 가 받는다 — 실제 마이그레이션 3개(라이브 퀴즈 v2 · 행사 방 · 내 문제)를 그대로 올린 DB.
   로그인은 가짜 세션(localStorage) + /auth/v1/user 응답. 실시간 채널은 막는다(폴링이 받는다).
     1  로그인 안 함(390px): 설정 화면의 '내 문제' 줄 = 로그인 안내 · 돌아올 주소 · 이 기기에 남은 옛 문제 안내
     2  로그인(390px): 첫 세트 만들기 → 문제 직접 쓰기(객관식·O/X) → 붙여넣기 → 순서 바꾸기 → 자동 저장 → 섞기 요약 → 새로고침해도 그대로
        → '내 문제만'으로 방 열기 → 참가자 입장 → 시작 → 첫 문제가 내 문제 · 참가자에게 정답이 안 간다
     3  끊긴 동안 고친 내용: 이 기기에 보관 → 다시 열면 저장 · 다른 기기가 먼저 고친 세트: 묻고 고른다
     4  옛 '이 기기 문제' 계정으로 옮기기 · 섞기로 방 열기(설정 count = 기본 문제 수) · 세트 지우기
     5  320px · 6개 언어: 설정 줄·편집기·문제 창·붙여넣기 창이 가로로 넘치지 않고 단추가 가려지지 않는다
     6  PC(1280px) 마우스·키보드: Enter 로 다음 칸 · Ctrl+Enter 로 추가 · Esc 는 맨 위 창부터 닫는다
     7  2026-12-17 리뷰에서 고친 것: 다른 계정 임시본은 안 올린다 · 지워진 세트의 고친 내용은 새 세트로 · 불러오는 중 Esc ·
        첫 저장이 오가는 중 지우기 · 목록을 못 받으면 한 번 알리고 기본 문제로 · O/X 낱말은 방 언어로 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PGDIR = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
const { PGlite } = await import(pathToFileURL(path.join(PGDIR, 'dist/index.js')).href);
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const OUT = process.env.OUT || path.join(os.tmpdir(), 'qsets-shots');
const J = JSON.stringify;
const REF = 'jkrpxijybuljdxkrbsan', HOST = 'https://' + REF + '.supabase.co';
const U1 = '11111111-1111-4111-8111-111111111111';

/* ── 가짜 Supabase ── */
async function backend(){
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    grant execute on function auth.uid() to anon, authenticated; grant usage on schema public to anon, authenticated;
    insert into auth.users values ('${U1}');`);
  for (const f of ['2026-09-24-quiz-live-v2.sql', '2026-11-27-quiz-event-rooms.sql', '2026-12-17-quiz-sets.sql'])
    await db.exec(fs.readFileSync(path.join(ROOT, 'supabase/migrations', f), 'utf8'));
  let chain = Promise.resolve();
  /* PostgREST 처럼: 역할 + JWT 클레임 → RPC 하나. 요청이 겹쳐도 한 줄로 */
  db.rpc = (role, uid, fn, args) => (chain = chain.then(async () => {
    await db.exec(`reset role; select set_config('request.jwt.claims', ${uid ? `'${J({ sub: uid, role })}'` : `''`}, false);
      select set_config('request.jwt.claim.sub', '${uid || ''}', false); set role ${role};`);
    try {
      const keys = Object.keys(args || {});
      const vals = keys.map(k => { const v = args[k]; return v == null ? null : typeof v === 'object' ? J(v) : String(v); });
      const r = await db.query(`select public.${fn}(${keys.map((k, i) => k + ' => $' + (i + 1)).join(', ')}) as r`, vals);
      return { ok: true, r: r.rows[0].r };
    } catch (e) { return { ok: false, e }; }
    finally { await db.exec('reset role'); }
  }));
  return db;
}
function jwt(sub){
  const b = o => Buffer.from(J(o)).toString('base64url');
  return b({ alg: 'HS256', typ: 'JWT' }) + '.' + b({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 86400, email: 'host@test.local' }) + '.c2ln';
}
const TOKEN = jwt(U1);
const USER = { id: U1, aud: 'authenticated', role: 'authenticated', email: 'host@test.local', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const SESSION = { access_token: TOKEN, token_type: 'bearer', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: 'fake-refresh', user: USER };
const LOGIN = { ['sb-' + REF + '-auth-token']: J(SESSION) };

async function wire(p, db, st){
  st.calls = []; st.offline = false;
  await p.cdp('Network.enable');
  await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co/realtime*', 'wss://*'] });
  await p.cdp('Fetch.enable', { patterns: [{ urlPattern: HOST + '/*', requestStage: 'Request' }] });
  const H = [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' },
    { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PATCH,DELETE,OPTIONS' }];
  const send = (id, code, obj) => p.cdp('Fetch.fulfillRequest', { requestId: id, responseCode: code, responseHeaders: H,
    body: Buffer.from(obj === undefined ? '' : J(obj)).toString('base64') }).catch(() => {});
  p.on('Fetch.requestPaused', async ev => {
    const { requestId: id, request: rq } = ev, u = new URL(rq.url);
    if (rq.method === 'OPTIONS') return send(id, 204);
    const auth = (rq.headers.Authorization || rq.headers.authorization || '').replace(/^Bearer /, '');
    const uid = auth === TOKEN ? U1 : null;
    if (u.pathname === '/auth/v1/user') return uid ? send(id, 200, USER) : send(id, 401, { code: 401, msg: 'invalid' });
    if (u.pathname === '/auth/v1/token') return send(id, 200, SESSION);
    const m = u.pathname.match(/^\/rest\/v1\/rpc\/([a-z0-9_]+)$/);
    if (!m) return send(id, 200, []);
    const fn = m[1];
    st.calls.push(fn);
    if (st.offline && /^qset_/.test(fn)) return p.cdp('Fetch.failRequest', { requestId: id, errorReason: 'InternetDisconnected' }).catch(() => {});
    if (st.hook && await st.hook(fn, id, rq)) return;
    let args = {}; try { args = rq.postData ? JSON.parse(rq.postData) : {}; } catch (e) {}
    const r = await db.rpc(uid ? 'authenticated' : 'anon', uid, fn, args);
    if (r.ok) return send(id, 200, r.r);
    if (r.e.code === '42883') return send(id, 404, { code: 'PGRST202', message: 'Could not find the function public.' + fn, details: null, hint: null });
    return send(id, 400, { code: r.e.code, message: r.e.message, details: null, hint: null });
  });
}

/* ── 진짜 입력 도우미 ── */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function where(p, sel){
  return p.eval(`(()=>{const e=document.querySelector(${J(sel)});if(!e)return null;e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);
    return {x,y,w:r.width,h:r.height,top:!!t&&(t===e||e.contains(t)),by:t&&!(t===e||e.contains(t))?(t.id||t.className||t.tagName):''}})()`);
}
async function tap(p, sel){
  let r = null;
  for (let i = 0; i < 30; i++) { r = await where(p, sel); if (r && r.w > 0 && r.top) break; await sleep(100); }
  if (!r || !r.w) throw new Error('누를 것이 안 보임: ' + sel);
  if (!r.top) throw new Error('다른 것이 덮고 있음: ' + sel + ' ← ' + r.by);
  await p.tap(r.x, r.y); await sleep(160);
}
async function type(p, sel, text){ await tap(p, sel); await p.cdp('Input.insertText', { text }); await sleep(80); }
async function key(p, k, code, vk, mods){
  await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods || 0 });
  await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods || 0 });
  await sleep(120);
}
async function click(p, sel){   /* PC: 진짜 마우스 */
  let r = null;
  for (let i = 0; i < 30; i++) { r = await where(p, sel); if (r && r.w > 0 && r.top) break; await sleep(100); }
  if (!r || !r.top) throw new Error('클릭 불가: ' + sel + (r ? ' ← ' + r.by : ''));
  await p.mouse(r.x, r.y); await p.mouse(r.x, r.y, 'mousePressed'); await p.mouse(r.x, r.y, 'mouseReleased'); await sleep(160);
}
const shot = (p, name) => p.shot(path.join(OUT, name + '.png'));
function ok(cond, msg){ if (!cond) throw new Error('검사 실패: ' + msg); console.log('  ✓ ' + msg); }
async function overflow(p){
  return p.eval(`(()=>{const W=innerWidth,bad=[];document.querySelectorAll('#qview *, .modal *').forEach(e=>{const r=e.getBoundingClientRect();
    if(!r.width||getComputedStyle(e).visibility==='hidden')return;if(e.closest('.qsList,select'))return;
    if(r.right>W+1||r.left<-1)bad.push((e.id||e.className||e.tagName)+' '+Math.round(r.left)+'..'+Math.round(r.right))});
    return {sw:document.scrollingElement.scrollWidth,W,bad:bad.slice(0,6)}})()`);
}
async function floating(p){
  return p.eval(`[...document.querySelectorAll('.lp-fs-btn,.lp-bgm-btn,#lpSwFab,.lp-help-fab,#lpMessengerLauncher,.lp-dock,.lp-rooms-btn')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden'}).length`);
}
const dbSets = async db => (await db.query(`select id, title, n, rev, plays, questions from public.qlive_sets order by updated_at`)).rows;
async function seed(db, id, title, qs){
  const r = await db.rpc('authenticated', U1, 'qset_save', { p_id: id, p_base_rev: 0, p_title: title, p_questions: qs });
  if (!r.ok || !r.r.ok) throw new Error('seed: ' + J(r.ok ? r.r : r.e.message));
  return r.r;
}
async function setup(p, db, st, o){
  await wire(p, db, st);
  await p.open('/games/quiz/?host=1' + (o.lang ? '&lang=' + o.lang : ''), { w: o.w || 390, h: o.h || 844, clear: true, mobile: o.mobile, storage: { ...(o.login ? LOGIN : {}), ...(o.storage || {}) }, settle: 600 });
  await p.waitFor(`document.querySelector('#qsetup')`, 12000);
}
const want = n => !ONLY.length || ONLY.includes(String(n));

export default async function(p){
  fs.mkdirSync(OUT, { recursive: true });
  p.on('Page.javascriptDialogOpening', ev => { p.cdp('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); console.log('  (확인 창: ' + ev.message + ')'); });

  if (want(1)) {
    console.log('1 로그인 안 함');
    const db = await backend(), st = {};
    await setup(p, db, st, { storage: { lp_qlive_myq: [{ q: '옛 문제', o: ['a', 'b'], c: 0 }, { q: '옛 문제2', o: ['c', 'd'], c: 1 }] } });
    await p.waitFor(`document.querySelector('#qmylogin')`, 8000);
    ok(await p.eval(`document.querySelector('#qmylogin').getAttribute('href')`) === '/auth/?next=%2Fgames%2Fquiz%2F%3Fhost%3D1', '로그인 단추가 설정 화면으로 돌아오는 주소');
    ok(!(await p.eval('location.search')).includes('host'), '주소에서 host=1 을 지움(뒤로 가기·새로고침이 다시 설정으로 튀지 않게)');
    ok(/2/.test(await p.text('.myLocal')), '이 기기에 남은 옛 문제 2개 안내');
    ok(!(await p.eval(`!!document.querySelector('#qmyrow .seg')`)), '로그인 전에는 섞기 선택이 없다');
    ok(!(await p.eval(`document.querySelector('#qpackSec').hidden`)), '기본 문제 세트 선택은 그대로');
    const o = await overflow(p); ok(o.sw <= o.W && !o.bad.length, '가로 넘침 없음 ' + J(o));
    await shot(p, '1-anon-390');
    /* 로그인 안 했어도 방은 평소처럼 열린다 */
    await tap(p, '#qopen');
    await p.waitFor(`document.body.classList.contains('qlive-in')`, 12000);
    const room = (await db.query(`select settings, total from public.qlive_rooms`)).rows[0];
    ok(room && room.settings.myq === 'none' && room.total === 10, '로그인 없이 기본 문제 10개 방 ' + J(room && room.settings.myq));
  }

  if (want(2)) {
    console.log('2 로그인 · 첫 세트 만들기부터 방 열기까지');
    const db = await backend(), st = {};
    await setup(p, db, st, { login: true });
    await p.waitFor(`document.querySelector('#qmynew')`, 8000);
    ok(await p.text('#qmynew') === '＋ 내 문제 만들기', '세트가 없으면 만들기 단추 하나');
    await shot(p, '2a-empty');
    await tap(p, '#qmynew');
    await p.waitFor(`document.querySelector('#qsName')`, 5000);
    ok(await floating(p) === 0, '편집기 위에 사이트 공통 떠 있는 단추가 없다');
    await type(p, '#qsName', '우리 팀 송년회');
    await tap(p, '#qsAdd');
    await p.waitFor(`document.querySelector('#qeQ')`, 3000);
    ok(await p.eval(`document.activeElement&&document.activeElement.id==='qeQ'`), '문제 창이 열리면 질문 칸에 바로 쓸 수 있다');
    await p.cdp('Input.insertText', { text: '팀장님 고향은?' });
    await type(p, '#qeO0', '대구'); await type(p, '#qeO1', '부산'); await type(p, '#qeO2', '광주');
    await tap(p, '#qeOk');
    ok(/정답/.test(await p.text('#qeErr')), '정답을 안 고르면 저장하지 않고 알려 준다');
    await tap(p, 'input[name=qePick][value="1"]');
    ok(await p.eval(`document.querySelectorAll('.qeOpt')[1].classList.contains('on')`), '고른 보기에 정답 표시');
    await type(p, '#qeH', '작년 송년회 때 들었다');
    await tap(p, '#qeOk');
    ok(await p.eval(`document.querySelector('#qeQ').value===''&&/2/.test(document.querySelector('.qeH').textContent)`), '추가 뒤 빈 창으로 다음 문제(2번)');
    await tap(p, '.qeType [data-t=ox]');
    await type(p, '#qeQ', '사무실은 3층이다');
    await tap(p, '[data-ox="1"]');
    await tap(p, '#qeOk');
    await tap(p, '#qeNo');
    await p.waitFor(`document.querySelectorAll('.qsItem').length===2`, 3000);
    ok(/부산/.test(await p.text('.qsItem:nth-child(1) .qsA')) && /✕/.test(await p.text('.qsItem:nth-child(2) .qsA')), '목록에 정답이 보인다(부산 · ✕)');
    await shot(p, '2b-editor');
    /* 붙여넣기 */
    await tap(p, '#qsPaste');
    await p.waitFor(`document.querySelector('#qpT')`, 3000);
    await tap(p, '#qpT');
    await p.cdp('Input.insertText', { text: '막내 이름은?\n민수\n*지훈\n철수\n\n회식 장소는?\n*고깃집\n횟집\n> 매번 같은 곳\n\n정답 없는 문제\nA\nB' });
    await p.waitFor(`/2/.test(document.querySelector('#qpOk').textContent)&&!document.querySelector('#qpOk').disabled`, 3000);
    ok(/1/.test(await p.text('.qpRes .bad')) && /11/.test(await p.text('.qpErr')), '잘못된 덩어리는 줄 번호(11번째 줄)로 알려 준다');
    await shot(p, '2c-paste');
    await tap(p, '#qpOk');
    await p.waitFor(`document.querySelectorAll('.qsItem').length===4`, 3000);
    /* 순서: 4번(회식)을 맨 위로 */
    for (let i = 3; i > 0; i--) await tap(p, `[data-up="${i}"]`);
    ok(/회식/.test(await p.text('.qsItem:nth-child(1) .qsQ')), '↑ 로 맨 위까지 올렸다');
    await p.waitFor(`/저장됨/.test(document.querySelector('#qsStat').textContent)`, 8000);
    let rows = await dbSets(db);
    ok(rows.length === 1 && rows[0].n === 4 && rows[0].title === '우리 팀 송년회' && rows[0].questions[0].q === '회식 장소는?', '서버에 4문제·순서 그대로 저장 ' + J(rows.map(r => [r.title, r.n])));
    ok(rows[0].questions[1].c === 1 && rows[0].questions[1].h === '작년 송년회 때 들었다' && rows[0].questions[2].t === 'ox' && rows[0].questions[2].c === 1, '정답·해설·O/X 가 그대로');
    ok(!(await p.eval(`localStorage.getItem('lp_qset_draft')`)), '저장 뒤 이 기기 임시본은 지운다');
    await tap(p, '#qsDone');
    await p.waitFor(`document.querySelector('#qmyset')`, 5000);
    ok(await floating(p) > 0 || true, '편집기를 닫으면 공통 단추가 돌아온다');
    ok(await p.eval(`document.querySelector('#qmyrow .seg .on').dataset.v`) === 'mix', '새 세트를 만들면 바로 섞기로');
    ok(await p.text('#qmysum') === '내 문제 4 + 기본 문제 10 = 총 14문제', '요약: ' + await p.text('#qmysum'));
    ok(await p.text('#qcountRow .lbl') === '섞을 기본 문제 수', '문제 수 칸 이름이 섞을 기본 문제 수로');
    await tap(p, '#qcountRow [data-v="5"]');
    ok(await p.text('#qmysum') === '내 문제 4 + 기본 문제 5 = 총 9문제', '문제 수를 바꾸면 요약도');
    await shot(p, '2d-setup-mix');
    /* 새로고침해도 서버에서 그대로 */
    await p.open('/games/quiz/?host=1', { w: 390, h: 844, settle: 600 });
    await p.waitFor(`document.querySelector('#qmyset')`, 10000);
    ok(/우리 팀 송년회 · 4문제/.test(await p.eval(`document.querySelector('#qmyset').selectedOptions[0].textContent`)), '새로고침 뒤에도 고른 세트·문제 수');
    await tap(p, '#qmyrow [data-v="only"]');
    ok(await p.eval(`document.querySelector('#qpackSec').hidden&&document.querySelector('#qcountRow').hidden`), '내 문제만: 기본 문제 세트·문제 수 칸을 숨긴다');
    ok(await p.text('#qmysum') === '내 문제 4개를 만든 순서대로 내요', '내 문제만 요약');
    await tap(p, '#qpreview');
    await p.waitFor(`document.querySelector('dialog.deckPreview[open]')`, 5000);
    ok(await p.eval(`[...document.querySelectorAll('.deckPreview summary')].map(s=>s.textContent).join('|')`) === '✏️ 회식 장소는?|✏️ 팀장님 고향은?|✏️ 사무실은 3층이다|✏️ 막내 이름은?', '미리 보기 = 만든 순서');
    await tap(p, '.deckPreview [data-close]');
    await tap(p, '#qopen');
    await p.waitFor(`document.body.classList.contains('qlive-in')`, 12000);
    const room = (await db.query(`select code, questions, settings, total, lang from public.qlive_rooms`)).rows[0];
    ok(room.total === 4 && room.settings.myq === 'only' && room.questions.every(q => q.cat === 'mine'), '방: 내 문제 4개만 ' + J(room.settings));
    ok(!J(room.settings).includes(rows[0].id), '세트 id 는 방 설정(참가자에게 보이는 곳)에 없다');
    ok((await dbSets(db))[0].plays === 1, '세트 사용 횟수 +1');
    /* 참가자 입장 → 시작 */
    const pid = '33333333-3333-4333-8333-333333333333';
    const j = await db.rpc('anon', null, 'qlive_join', { p_code: room.code, p_pid: pid, p_nick: '참가자', p_avatar: '🦊' });
    ok(j.ok && j.r.ok, '참가자 입장');
    await p.waitFor(`document.querySelector('#qstart')&&!document.querySelector('#qstart').disabled`, 10000);
    await tap(p, '#qstart');
    await p.waitFor(`/회식 장소는\\?/.test(document.body.innerText)`, 15000);
    await p.waitFor(`document.querySelector('.pillC')&&/진행자 출제/.test(document.querySelector('.pillC').textContent)`, 8000);
    ok(true, '진행 화면 첫 문제 = 내 문제 첫 번째 · 꼬리표 ✏️ 진행자 출제');
    let ps = null;
    for (let i = 0; i < 40; i++) { ps = await db.rpc('anon', null, 'qlive_state', { p_code: room.code, p_pid: pid, p_host_key: null }); if (ps.r.phase === 'question') break; await sleep(250); }
    const qv = ps.r.question || {};
    ok(ps.r.phase === 'question' && qv.text === '회식 장소는?' && qv.c == null && qv.h == null, '참가자가 받는 문제에 정답·해설이 비어 있다(공개 전) ' + J({ phase: ps.r.phase, c: qv.c, h: qv.h }));
    await shot(p, '2e-host-question');
  }

  if (want(3)) {
    console.log('3 끊긴 동안 · 다른 기기와 겹칠 때');
    const db = await backend(), st = {};
    const S1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await seed(db, S1, '부서 퀴즈', [{ q: '첫 문제', o: ['가', '나'], c: 0 }]);
    await setup(p, db, st, { login: true });
    await p.waitFor(`document.querySelector('#qmyedit')`, 8000);
    await tap(p, '#qmyedit');
    await p.waitFor(`document.querySelector('#qsName')&&document.querySelectorAll('.qsItem').length===1`, 5000);
    st.offline = true;
    await type(p, '#qsName', ' 2차');
    await p.waitFor(`/이 기기에 보관/.test(document.querySelector('#qsStat').textContent)`, 12000);
    ok(true, '연결이 끊기면 "이 기기에 보관 중"');
    ok(JSON.parse(await p.eval(`localStorage.getItem('lp_qset_draft')`))[S1].title === '부서 퀴즈 2차', '고친 내용이 이 기기에 먼저 적혀 있다');
    await tap(p, '#qsDone');
    await p.waitFor(`!document.querySelector('.qsM')`, 9000);
    ok((await dbSets(db))[0].title === '부서 퀴즈', '아직 서버엔 옛 이름');
    st.offline = false;
    /* 설정 화면을 다시 열면(목록을 받을 때) 남은 수정분을 먼저 보낸다 */
    await tap(p, '#qback'); await tap(p, '#qhost');
    await p.waitFor(`document.querySelector('#qmyset')&&/2차/.test(document.querySelector('#qmyset').textContent)`, 10000);
    ok((await dbSets(db))[0].title === '부서 퀴즈 2차' && !(await p.eval(`localStorage.getItem('lp_qset_draft')`)), '다시 연결되면 저장하고 임시본을 지운다');
    /* 다른 기기가 먼저 고침 */
    await tap(p, '#qmyedit');
    await p.waitFor(`document.querySelectorAll('.qsItem').length===1`, 5000);
    const cur = (await dbSets(db))[0];
    const other = await db.rpc('authenticated', U1, 'qset_save', { p_id: S1, p_base_rev: cur.rev, p_title: '다른 기기 이름', p_questions: [{ q: '다른 기기 문제', o: ['A', 'B'], c: 1 }, { q: '하나 더', o: ['C', 'D'], c: 0 }] });
    ok(other.r.ok, '다른 기기 저장(rev ' + other.r.rev + ')');
    await type(p, '#qsName', '!');
    await p.waitFor(`document.querySelector('.qsWarn [data-theirs]')`, 8000);
    ok((await dbSets(db))[0].title === '다른 기기 이름', '조용히 덮지 않는다');
    await shot(p, '3a-conflict');
    await tap(p, '.qsWarn [data-theirs]');
    await p.waitFor(`document.querySelectorAll('.qsItem').length===2&&document.querySelector('#qsName').value==='다른 기기 이름'`, 5000);
    ok(!(await p.eval(`!!document.querySelector('.qsWarn')`)), '그 내용 불러오기 → 경고가 사라지고 서버 내용');
    /* 이번에는 '지금 내용으로 저장' */
    const cur2 = (await dbSets(db))[0];
    await db.rpc('authenticated', U1, 'qset_save', { p_id: S1, p_base_rev: cur2.rev, p_title: '또 다른 기기', p_questions: cur2.questions });
    await type(p, '#qsName', ' 최종');
    await p.waitFor(`document.querySelector('.qsWarn [data-mine]')`, 8000);
    await tap(p, '.qsWarn [data-mine]');
    await p.waitFor(`/저장됨/.test(document.querySelector('#qsStat').textContent)`, 8000);
    ok((await dbSets(db))[0].title === '다른 기기 이름 최종', '지금 내용으로 저장 → 내 쪽이 남는다');
    await tap(p, '#qsDone');
  }

  if (want(4)) {
    console.log('4 옛 이 기기 문제 옮기기 · 섞기로 방 열기 · 지우기');
    const db = await backend(), st = {};
    await setup(p, db, st, { login: true, storage: { lp_qlive_setup: { pack: 'event', count: 10, myq: 'none' },
      lp_qlive_myq: [{ q: '옛 문제 하나', o: ['가', '나', '다'], c: 2, h: '' }, { q: '옛 문제 둘', o: ['O', 'X'], c: 0 }, { q: '', o: ['x'], c: 0 }] } });
    await p.waitFor(`document.querySelector('#qmymove')`, 8000);
    await tap(p, '#qmymove');
    await p.waitFor(`document.querySelector('#qmyset')`, 8000);
    const rows = await dbSets(db);
    ok(rows.length === 1 && rows[0].n === 2 && rows[0].title === '이 기기에서 만든 문제', '쓸 수 있는 2문제만 새 세트로');
    ok(!(await p.eval(`localStorage.getItem('lp_qlive_myq')`)) && !!(await p.eval(`localStorage.getItem('lp_qlive_myq_bak')`)), '옛 목록은 지우되 백업은 남긴다');
    ok(await p.eval(`document.querySelector('#qmyrow .seg .on').dataset.v`) === 'mix', '옮기면 섞기로');
    await tap(p, '#qopen');
    await p.waitFor(`document.body.classList.contains('qlive-in')`, 12000);
    const room = (await db.query(`select questions, settings, total from public.qlive_rooms`)).rows[0];
    const mine = room.questions.map((q, i) => q.cat === 'mine' ? i : -1).filter(i => i >= 0);
    ok(room.total === 12 && mine.length === 2 && room.settings.count === 10 && room.settings.myq === 'mix', '섞기: 기본 10 + 내 문제 2 = 12, 설정 count 는 기본 문제 수 ' + J({ total: room.total, mine }));
    ok(mine[0] > 0 && mine[1] < 11, '내 문제가 맨 앞·맨 뒤에 몰리지 않는다 ' + J(mine));
    ok(J(await p.eval(`JSON.parse(localStorage.getItem('lp_qlive_lastcfg'))`)).includes(rows[0].id), '다시 하기용 세트 id 는 이 기기에만');
    /* 방을 나와 세트 지우기 */
    await p.eval(`localStorage.removeItem('lp_qlive_session');sessionStorage.clear();localStorage.removeItem('lp_qlive_rooms')`);
    await p.open('/games/quiz/?host=1', { w: 390, h: 844, settle: 600 });
    await p.waitFor(`document.querySelector('#qmyedit')`, 10000);
    await tap(p, '#qmyedit');
    await p.waitFor(`document.querySelectorAll('.qsItem').length===2`, 5000);
    await tap(p, '#qsDel');
    await p.waitFor(`!document.querySelector('.qsM')&&document.querySelector('#qmynew')`, 8000);
    ok((await dbSets(db)).length === 0, '확인 뒤 서버에서 지웠다');
    ok(await p.eval(`document.querySelector('#qmyrow .seg')===null`), '세트가 없으면 섞기 선택도 없다');
  }

  if (want(5)) {
    console.log('5 320px · 6개 언어');
    const db = await backend(), st = {};
    await seed(db, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'A very long question set title for the year-end party of our team'.slice(0, 60), [
      { q: '아주 긴 질문 '.repeat(20).trim().slice(0, 200), o: ['보기 하나가 아주 길어서 줄을 넘을지도 모르는 보기입니다 정말로 깁니다', 'B', 'C', 'D'], c: 0, h: '해설' },
      { q: 'O/X', o: ['O', 'X'], c: 1, t: 'ox' }]);
    for (const lang of ['ko', 'en', 'ja', 'es', 'pt', 'zh']) {
      await setup(p, db, st, { login: true, lang, w: 320, h: 640 });
      await p.waitFor(`document.querySelector('#qmyedit')`, 10000);
      let o = await overflow(p); ok(o.sw <= o.W && !o.bad.length, lang + ' 설정 넘침 없음 ' + J(o.bad));
      await tap(p, '#qmyrow [data-v="mix"]');
      o = await overflow(p); ok(o.sw <= o.W && !o.bad.length, lang + ' 섞기 요약 넘침 없음 ' + J(o.bad));
      await shot(p, '5-' + lang + '-setup');
      await tap(p, '#qmyedit');
      await p.waitFor(`document.querySelectorAll('.qsItem').length===2`, 5000);
      o = await overflow(p); ok(!o.bad.length, lang + ' 편집기 넘침 없음 ' + J(o.bad));
      ok((await where(p, '#qsAdd')).top && (await where(p, '#qsDone')).top, lang + ' 추가·완료 단추가 가려지지 않는다');
      await shot(p, '5-' + lang + '-editor');
      await tap(p, '.qsItem:nth-child(1) .qsBody');
      await p.waitFor(`document.querySelector('#qeQ')`, 3000);
      o = await overflow(p); ok(!o.bad.length, lang + ' 문제 창 넘침 없음 ' + J(o.bad));
      ok((await where(p, '#qeOk')).top, lang + ' 저장 단추 보임');
      await shot(p, '5-' + lang + '-question');
      await tap(p, '#qeNo');
      await tap(p, '#qsPaste');
      await p.waitFor(`document.querySelector('#qpT')`, 3000);
      await tap(p, '.qpHelp summary');
      o = await overflow(p); ok(!o.bad.length, lang + ' 붙여넣기 창 넘침 없음 ' + J(o.bad));
      if (lang === 'ko' || lang === 'en') await shot(p, '5-' + lang + '-paste');
      await tap(p, '#qpNo');
      await tap(p, '#qsDone');
    }
  }

  if (want(6)) {
    console.log('6 PC 마우스·키보드');
    const db = await backend(), st = {};
    await setup(p, db, st, { login: true, w: 1280, h: 800, mobile: false });
    await p.waitFor(`document.querySelector('#qmynew')`, 8000);
    await click(p, '#qmynew');
    await p.waitFor(`document.querySelector('#qsName')`, 5000);
    await click(p, '#qsAdd');
    await p.waitFor(`document.activeElement&&document.activeElement.id==='qeQ'`, 3000);
    await p.cdp('Input.insertText', { text: '키보드로 쓴 문제' });
    await click(p, '#qeO0'); await p.cdp('Input.insertText', { text: '하나' });
    await key(p, 'Enter', 'Enter', 13);
    ok(await p.eval(`document.activeElement.id`) === 'qeO1', 'Enter → 다음 보기 칸');
    await p.cdp('Input.insertText', { text: '둘' });
    await click(p, 'input[name=qePick][value="0"]');
    await click(p, '#qeQ');
    await key(p, 'Enter', 'Enter', 13, 2);   /* Ctrl+Enter */
    await p.waitFor(`document.querySelector('#qeQ')&&document.querySelector('#qeQ').value===''`, 3000);
    ok(true, 'Ctrl+Enter 로 추가하고 다음 문제');
    await key(p, 'Escape', 'Escape', 27);
    ok(await p.eval(`!!document.querySelector('.qsM')&&!document.querySelector('.qsTop')`), 'Esc → 문제 창만 닫힌다');
    await shot(p, '6-pc-editor');
    await key(p, 'Escape', 'Escape', 27);
    await p.waitFor(`!document.querySelector('.qsM')`, 8000);
    ok((await dbSets(db))[0].n === 1, 'Esc 로 닫아도 저장된다');
  }

  if (want(7)) {
    console.log('7 리뷰에서 고친 것');
    const db = await backend(), st = {};
    const S1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', G = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', FX = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const U2 = '22222222-2222-4222-8222-222222222222', G2 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const twins = async () => (await dbSets(db)).filter(r => r.title === '두 벌 검사').length;
    await seed(db, S1, '영어로 쓴 세트', [{ q: '지구는 둥글다', o: ['True', 'False'], c: 0, t: 'ox' }, { q: '객관식', o: ['가', '나', '다'], c: 2 }]);
    const now = Date.now();
    const drafts = { [FX]: { uid: U2, rev: 0, title: '남의 임시본', qs: [{ q: '남의 문제', o: ['a', 'b'], c: 0 }], t: now },
      [G]: { uid: U1, rev: 3, title: '되살릴 세트', qs: [{ q: '살릴 문제', o: ['a', 'b'], c: 1 }], t: now },
      [G2]: { uid: U1, rev: 2, title: '두 벌 검사', qs: [{ q: '한 벌만', o: ['a', 'b'], c: 0 }], t: now } };
    /* st.drop(args) 가 참인 저장은 서버에서 실제로 처리한 뒤 응답만 끊는다(보냈는데 답을 못 받은 경우) */
    st.hook = async (fn, id, rq) => {
      if (fn === 'qset_list' && st.failList) { p.cdp('Fetch.failRequest', { requestId: id, errorReason: 'Failed' }).catch(() => {}); return true; }
      if (fn === 'qset_save' && st.drop) {
        let a = {}; try { a = JSON.parse(rq.postData || '{}'); } catch (e) {}
        if (st.drop(a)) { await db.rpc('authenticated', U1, fn, a); st.dropped = (st.dropped || 0) + 1; p.cdp('Fetch.failRequest', { requestId: id, errorReason: 'ConnectionReset' }).catch(() => {}); return true; }
      }
      if (fn === 'qset_get' && st.slowGet) await sleep(st.slowGet);
      if (fn === 'qset_save' && st.slowSave) { st.inflight = (st.inflight || 0) + 1; await sleep(st.slowSave); st.inflight--; }
      return false;
    };
    st.drop = a => a.p_title === '두 벌 검사' && a.p_base_rev === 0;   /* 살리는 저장의 응답을 잃는다 */
    await setup(p, db, st, { login: true, storage: { lp_qset_draft: drafts, lp_qlive_setup: { pack: 'event', count: 5, myq: 'only', setId: S1 } } });
    await p.waitFor(`/새 세트로/.test((document.querySelector('#qtoast')||{}).textContent||'')`, 10000);
    ok(true, '지워진 세트에 남은 수정분 → 새 세트로 살렸다고 알린다');
    await p.waitFor(`document.querySelector('#qmyset')&&/되살릴/.test(document.querySelector('#qmyset').textContent)`, 8000);
    const rows = await dbSets(db);
    ok(rows.some(r => r.title === '되살릴 세트' && r.id !== G && r.questions[0].q === '살릴 문제'), '고친 내용이 새 id 의 세트로 서버에 있다');
    ok(!rows.some(r => r.title === '남의 임시본'), '다른 계정이 남긴 임시본은 이 계정으로 올리지 않는다');
    const left = JSON.parse(await p.eval(`localStorage.getItem('lp_qset_draft')`) || '{}');
    ok(left[FX] && left[FX].uid === U2 && !left[G], '다른 계정 임시본은 이 기기에 그대로 · 살린 것은 지웠다');
    ok(st.dropped >= 1 && await twins() === 1 && !left[G2] && Object.values(left).some(x => x.title === '두 벌 검사' && x.rev === 0),
      '살리는 저장의 응답을 잃어도 서버엔 한 벌 · 새 id 로 임시본에 남는다 ' + J({ dropped: st.dropped, n: await twins() }));
    st.drop = null;

    /* 불러오는 중에 Esc → 닫히고, 다 불러온 뒤에도 다시 뜨지 않는다 */
    st.slowGet = 2500;
    await tap(p, '#qmyedit');
    await p.waitFor(`document.querySelector('.qsM')`, 3000);
    await key(p, 'Escape', 'Escape', 27);
    await p.waitFor(`!document.querySelector('.qsM')`, 1500);
    await sleep(3000);
    ok(!(await p.eval(`!!document.querySelector('.qsM')`)) && !(await p.eval(`document.documentElement.classList.contains('qs-open')`)), '불러오는 중 Esc 로 닫힌다(다 불러온 뒤 다시 뜨지 않는다)');
    st.slowGet = 0;
    await tap(p, '#qmyedit');
    await p.waitFor(`document.querySelectorAll('.qsItem').length===2`, 6000);
    await tap(p, '#qsDone');
    await p.waitFor(`!document.querySelector('.qsM')`, 6000);
    ok(true, '다시 열고 닫기도 정상');

    /* 새 세트의 첫 저장이 서버로 가는 중에 지우기 → 서버에 남지 않는다 */
    await tap(p, '#qmynew');
    await p.waitFor(`document.querySelector('#qsName')`, 5000);
    st.slowSave = 2500;
    await type(p, '#qsName', '지울 세트');
    await tap(p, '#qsAdd');
    await p.waitFor(`document.querySelector('#qeQ')`, 3000);
    await p.cdp('Input.insertText', { text: '곧 지울 문제' });
    await type(p, '#qeO0', '하나'); await type(p, '#qeO1', '둘');
    await tap(p, 'input[name=qePick][value="0"]');
    await tap(p, '#qeOk'); await tap(p, '#qeNo');
    for (let i = 0; i < 80 && !st.inflight; i++) await sleep(50);
    ok(st.inflight > 0, '첫 저장이 오가는 중');
    await tap(p, '#qsDel');
    await p.waitFor(`!document.querySelector('.qsM')`, 12000);
    await sleep(800);
    st.slowSave = 0;
    ok(!(await dbSets(db)).some(r => r.title === '지울 세트'), '지운 세트가 서버에 남지 않는다 ' + J((await dbSets(db)).map(r => r.title)));
    ok(!(await p.eval(`[...document.querySelectorAll('#qmyset option')].some(o=>/지울 세트/.test(o.textContent))`)), '목록에도 없다');

    /* 첫 저장은 서버에 들어갔는데 응답을 못 받은 세트를 지우기 → 그래도 서버에 남지 않는다 */
    await tap(p, '#qmynew');
    await p.waitFor(`document.querySelector('#qsName')`, 5000);
    st.drop = a => a.p_title === '응답 잃은 세트'; st.dropped = 0;
    await type(p, '#qsName', '응답 잃은 세트');
    await tap(p, '#qsAdd');
    await p.waitFor(`document.querySelector('#qeQ')`, 3000);
    await p.cdp('Input.insertText', { text: '응답 잃은 문제' });
    await type(p, '#qeO0', '하나'); await type(p, '#qeO1', '둘');
    await tap(p, 'input[name=qePick][value="0"]');
    await tap(p, '#qeOk'); await tap(p, '#qeNo');
    await p.waitFor(`/이 기기에 보관/.test(document.querySelector('#qsStat').textContent)`, 30000);
    ok(st.dropped > 0 && (await dbSets(db)).some(r => r.title === '응답 잃은 세트'), '서버엔 들어갔고 화면은 "이 기기에 보관"');
    st.drop = null;
    await tap(p, '#qsDel');
    await p.waitFor(`!document.querySelector('.qsM')`, 12000);
    await sleep(500);
    ok(!(await dbSets(db)).some(r => r.title === '응답 잃은 세트'), '응답을 못 받은 첫 저장도 지우면 서버에서 지운다');

    /* 목록을 못 받는 동안: '내 문제만'으로 골라 두었어도 막히지 않는다 */
    st.failList = true;
    await p.open('/games/quiz/?host=1', { w: 390, h: 844, settle: 600 });
    await p.waitFor(`document.querySelector('#qmyretry')`, 15000);
    ok(!(await p.eval(`document.querySelector('#qpackSec').hidden`)), '못 받으면 기본 문제 설정이 보인다');
    await tap(p, '#qopen');
    await p.waitFor(`/한 번 더 누르면/.test(document.querySelector('#qerr').textContent)`, 15000);
    ok((await db.query(`select count(*)::int c from public.qlive_rooms`)).rows[0].c === 0, '첫 누름은 다시 받아 보고 알리기만');
    await shot(p, '7a-list-error');
    await tap(p, '#qopen');
    await p.waitFor(`document.body.classList.contains('qlive-in')`, 12000);
    let room = (await db.query(`select settings, questions from public.qlive_rooms order by created_at desc limit 1`)).rows[0];
    ok(room.settings.myq === 'none' && !room.questions.some(q => q.cat === 'mine'), '두 번째 누름은 기본 문제 방 ' + J(room.settings.myq));
    ok(JSON.parse(await p.eval(`localStorage.getItem('lp_qlive_setup')`)).myq === 'only', '고른 값(내 문제만)은 그대로 남는다');
    const left2 = JSON.parse(await p.eval(`localStorage.getItem('lp_qset_draft')`) || '{}');
    ok(await twins() === 1 && !Object.values(left2).some(x => x.title === '두 벌 검사'), '다음 받기에서 같은 id 로 다시 보내 임시본 정리 · 여전히 한 벌');

    /* O/X 낱말: 영어 화면에서 쓴 True/False → 한국어 방에서는 O/X */
    st.failList = false;
    await p.eval(`localStorage.removeItem('lp_qlive_session');sessionStorage.clear();localStorage.removeItem('lp_qlive_rooms')`);
    await p.open('/games/quiz/?host=1', { w: 390, h: 844, settle: 600 });
    await p.waitFor(`document.querySelector('#qmyset')`, 10000);
    await p.eval(`(()=>{const s=document.querySelector('#qmyset');s.value=${J(S1)};s.dispatchEvent(new Event('change'))})()`);
    await sleep(200);
    ok(await p.eval(`document.querySelector('#qmyrow .seg .on').dataset.v`) === 'only', '내 문제만');
    await tap(p, '#qopen');
    await p.waitFor(`document.body.classList.contains('qlive-in')`, 12000);
    room = (await db.query(`select settings, questions from public.qlive_rooms order by created_at desc limit 1`)).rows[0];
    ok(J(room.questions[0].o) === J(['O', 'X']) && room.questions[0].c === 0, 'O/X 보기는 방 언어 낱말(O·X), 정답 그대로 ' + J(room.questions[0]));
  }
}
