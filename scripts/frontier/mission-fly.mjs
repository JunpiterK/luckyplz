/* mission-fly.mjs — 은하 개척 미션 '플레이테스트' 하네스 (의존성 없음, Node 20+).
   실제 스페이스-Z 엔진(/games/dodge/?mission=<id>&mv=1)을 헤드리스 Edge 에서 '합성 시계'로 돌리며 가상 조종사가 날아 본다.
   · 계약은 허브 코드 그대로: 10-core.js + 20-data.js 를 node 에서 불러 SZF.econ.contract(id) 를 부른다(새 저장 / 후반 저장).
   · 시작은 실제 postMessage(szf:start) 경로. 결과는 엔진이 만든 szf:result 객체(SZMIS.state().res) 그대로 읽는다.
   · 카운터(links·graze·fever·combo)는 절대 직접 쓰지 않는다 — 조종사는 키 이벤트(방향키·R)와 BEAM 으로만 움직인다.
   · 합성 시계: performance.now 를 VT 로 고정하고 rAF 를 끊은 뒤 gameLoop(VT) 를 직접 부른다(scripts/spacez_gate.mjs 와 같은 방식).
     그리기는 끈다(window.drawFrame). 시드·조종사 난수가 같으면 결과가 같다.

   조종사 3종
     ideal  불멸(목숨을 매 프레임 채움) + 목표 추구. '이 목표가 capMs 안에 오기는 하는가, 언제인가'를 잰다. 별은 의미 없음.
     plain  정직한 회피 + 느린 반응(140~300ms) + 10% 놓침. 위성(중계)은 목표가 연결일 때만 잡는다. 스침·별가루는 쫓지 않는다.
     seek   plain 의 회피 + 스침 쫓기 + 별가루 쫓기 + 중계·부표 항상 잡기. 스침·피버·콤보형 목표를 노린다.

   실행:  node scripts/frontier/mission-fly.mjs [--ids m01,m02 | --live] [--seeds 5] [--pilots ideal,plain,seek]
              [--save fresh,late] [--port 8151] [--json out.json] [--md] [--step 16.667] [--quiet]
   Edge 작업은 한 번에 하나만 돌릴 것(자기 server.py·프로필·종료 때 정리). 엔진 파일은 읽기만 한다. */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const A = {};
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) { const k = a.slice(2); const nx = process.argv[i + 1]; if (nx && !nx.startsWith('--')) { A[k] = nx; i++; } else A[k] = true; } }
const PORT = +A.port || 8151;
const PROF_DIR = os.tmpdir();
const PROF_PREFIX = String(A['prof-prefix'] || 'edgeprof_msfly');
const EDGE = A.edge || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'http://127.0.0.1:' + PORT;
const STEP = +A.step || 1000 / 60;
const NSEEDS = +A.seeds || 5;
const PILOTS = String(A.pilots || 'ideal,plain,seek').split(',');
const SAVES = String(A.save || 'fresh,late').split(',');
const QUIET = !!A.quiet;
const LANG = String(A.lang || 'en');

/* ───────────────── 허브 쪽 계약 (node) ───────────────── */
function loadHub(lateGame) {
  delete globalThis.SZF; delete globalThis.SZF_SCN;
  for (const f of ['10-core.js', '20-data.js', '32-siege.js']) {
    const p = path.join(HERE, 'src', f);
    vm.runInThisContext(fs.readFileSync(p, 'utf8'), { filename: p });
  }
  const SZF = globalThis.SZF;
  SZF._setNow(() => 1.7e12);
  if (lateGame) {
    SZF.save.commit((s) => {
      s.sec.open = 5;
      Object.keys(s.tech).forEach((k) => { s.tech[k] = 1; });
    });
  }
  return SZF;
}
/* 성채 비행 계약(--keeps): SZFS.flightSpec + 허브의 contractFor — 허브가 실제로 보내는 것과 같다. 단계 = min(성채 섹터, 내가 연 섹터), 그래서 섹터 5 + open=단계 로 단계 1~5 를 모두 잰다 */
function keepContract(tier, side, preset, k, cv) {
  const h = hub('fresh');
  const spec = globalThis.SZFS.flightSpec({ sec: 5, open: tier, week: 1000 + k, side, preset });
  const c = JSON.parse(JSON.stringify(h.econ.contractFor(spec, { cv, dest: { scene: 's084', name: { ko: 'k5', en: 'k5' } } })));
  c.lang = LANG;
  const ov = A['over' + preset];                     // 시험용: --over0 '{"limits":{"hearts":3}}' 처럼 계약 칸을 덮어 균형 숫자를 소스 수정 없이 찾는다
  if (ov) { const P = JSON.parse(String(ov)); for (const k of Object.keys(P)) c[k] = (P[k] && typeof P[k] === 'object') ? { ...c[k], ...P[k] } : P[k]; }
  return c;
}
const HUBS = {};
function hub(kind) { if (!HUBS[kind]) { const SZF = loadHub(kind === 'late'); HUBS[kind] = { SZF, data: SZF.data, econ: SZF.econ }; } return HUBS[kind]; }
function liveIds() {
  const h = hub('fresh');
  return h.data.ORDER.filter((id) => h.data.SECTORS[h.data.DEST[id].sec - 1].live);
}
/* 새 계약. 시드 0 = 허브가 정한 고정 시드(50000+37n), 그 밖은 변형 코스 */
function contractFor(id, kind, k, cv) {
  const h = hub(kind);
  const c = JSON.parse(JSON.stringify(h.econ.contract(id, { mercy: false, cv })));
  if (k > 0) c.seed = (c.seed + 7919 * k) % 0x7ffffffe || 1;
  c.lang = LANG;
  return c;
}
function starsFor(id, kind, res) {
  const h = hub(kind);
  try { return h.econ.starsOf(id, res, { mercy: false }); } catch (e) { return [0, 0, 0]; }
}

/* ───────────────── Edge / CDP ───────────────── */
let SERVER = null, EDGE_PROC = null, PROF = null, WS = null, ID = 0;
const PEND = new Map();
const EXC = [];
function killTree(pid) { try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch (_) {} }
function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.unref(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }
async function httpOk(url) { try { return (await fetch(url)).ok; } catch (_) { return false; } }
async function startServer() {
  if (await httpOk(BASE + '/games/dodge/')) throw new Error('포트 ' + PORT + ' 사용 중');
  SERVER = spawn(process.platform === 'win32' ? 'python' : 'python3', ['server.py'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', PYTHONIOENCODING: 'utf-8' }, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 80; i++) { await sleep(250); if (await httpOk(BASE + '/games/dodge/')) return; }
  throw new Error('서버가 뜨지 않음');
}
function send(method, params = {}, timeout = 60000) {
  const i = ++ID;
  return new Promise((res, rej) => {
    const t = setTimeout(() => { PEND.delete(i); rej(new Error('CDP 시간 초과: ' + method)); }, timeout);
    PEND.set(i, { res, rej, t });
    try { WS.send(JSON.stringify({ id: i, method, params })); } catch (e) { clearTimeout(t); PEND.delete(i); rej(e); }
  });
}
async function launch() {
  if (!EDGE) throw new Error('msedge.exe 없음 (--edge)');
  const dport = await freePort();
  PROF = path.join(PROF_DIR, PROF_PREFIX + '_' + process.pid + '_' + dport);
  EDGE_PROC = spawn(EDGE, ['--headless=old', '--edge-skip-compat-layer-relaunch', '--remote-debugging-port=' + dport, '--remote-allow-origins=*', '--user-data-dir=' + PROF,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--window-size=360,640', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let tabs = null;
  for (let i = 0; i < 120 && !tabs; i++) { await sleep(200); try { const t = await (await fetch('http://127.0.0.1:' + dport + '/json')).json(); if (t.find((x) => x.type === 'page')) tabs = t; } catch (_) {} }
  if (!tabs) throw new Error('Edge 디버깅 포트 응답 없음');
  WS = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { WS.onopen = res; WS.onerror = rej; });
  WS.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && PEND.has(d.id)) { const p = PEND.get(d.id); PEND.delete(d.id); clearTimeout(p.t); d.error ? p.rej(new Error(JSON.stringify(d.error))) : p.res(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') { const ed = d.params.exceptionDetails; EXC.push(((ed.exception && ed.exception.description) || ed.text || '').split('\n')[0].slice(0, 200)); }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*', 'wss://*', 'http://*.supabase.co*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try { await send('Emulation.setFocusEmulationEnabled', { enabled: true }); } catch (_) {}
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__HUB=[];addEventListener("message",function(e){var d=e.data;if(d&&typeof d.t==="string"&&d.t.indexOf("szf:")===0)__HUB.push(JSON.parse(JSON.stringify(d)))});' });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + pageLib.toString() + ')();' });
}
async function ev(expr, timeout = 60000) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, timeout);
  if (r.exceptionDetails) throw new Error('page: ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text).slice(0, 500));
  return r.result.value;
}
async function open(url) {
  await send('Page.navigate', { url });
  for (let i = 0; i < 120; i++) { await sleep(120); try { if (await ev('document.readyState==="complete"&&typeof gameLoop==="function"&&!!window.SZMIS&&!!window.__F&&__HUB.some(function(x){return x.t==="szf:ready"})', 5000)) return true; } catch (_) {} }
  return false;
}
async function cleanup() {
  try { WS && WS.close(); } catch (_) {}
  if (EDGE_PROC) killTree(EDGE_PROC.pid);
  if (SERVER) killTree(SERVER.pid);
  await sleep(700);
  try {
    const ps = "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*" + path.join(PROF_DIR, PROF_PREFIX).replace(/'/g, "''") + "_" + process.pid + "_*' } | ForEach-Object { $_.ProcessId }";
    const l = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\s+/).filter(Boolean);
    for (const p of l) killTree(p);
  } catch (_) {}
  await sleep(500);
  for (let t = 0; t < 8; t++) {
    for (const d of fs.readdirSync(PROF_DIR).filter((d) => d.startsWith(PROF_PREFIX + '_' + process.pid + '_'))) { try { fs.rmSync(path.join(PROF_DIR, d), { recursive: true, force: true }); } catch (_) {} }
    if (!fs.readdirSync(PROF_DIR).some((d) => d.startsWith(PROF_PREFIX + '_' + process.pid + '_'))) break;
    await sleep(700);
  }
  return fs.readdirSync(PROF_DIR).filter((d) => d.startsWith(PROF_PREFIX + '_' + process.pid + '_')).length;
}

/* ───────────────── 페이지 쪽 (문자열로 주입) ─────────────────
   엔진 전역(running, bullets, player, keys, depots, SZMIS …)은 호출 시점에만 읽는다. */
function pageLib() {
  if (window.__F) return;
  const F = window.__F = {};
  const mb = (s) => { let a = s | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const realPN = performance.now.bind(performance);
  F.realPN = realPN;

  /* 키 이벤트 — 실제 핸들러(keydown/keyup)를 거친다 */
  const kev = (type, key, code) => document.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }));
  const ARR = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  const held = { ArrowLeft: false, ArrowRight: false, ArrowUp: false, ArrowDown: false };
  function setKey(name, on) { if (held[name] === on) return; held[name] = on; kev(on ? 'keydown' : 'keyup', name, name); }
  function releaseAll() { for (const k of ARR) setKey(k, false); }
  function tapSat() { kev('keydown', 'r', 'KeyR'); kev('keyup', 'r', 'KeyR'); }
  let beamKeyOn = false;
  function beam(on) { if (on === beamKeyOn) return; beamKeyOn = on; kev(on ? 'keydown' : 'keyup', 'f', 'KeyF'); }

  const DIRS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707]];

  F.fly = async function (P) {
    const out = { id: P.c.id, seed: P.c.seed, pilot: P.pilot, errs: [] };
    const mode = P.pilot;
    const br = mb(P.rs), bm = mb(P.rs ^ 0x5bd1e995);
    const step = P.step;
    const ideal = mode === 'ideal', seek = mode === 'seek' || mode === 'ideal';
    const wantsLinks = (g) => g.t === 'lk' || (g.t === 'al' && g.of.some((x) => x.t === 'lk'));
    const takeSat = seek || wantsLinks(P.c.goal);
    const SP = PLAYER_SPEED, HR = HIT_RADIUS, MAXL = MAX_LIVES;
    const GW = ideal || mode === 'seek' ? (P.gw != null ? P.gw : 1.6) : 0;

    /* 합성 시계 */
    let VT = 1e6;
    performance.now = () => VT;
    window.requestAnimationFrame = () => 0;
    window.szRAF = () => 0;
    window.__szLockTier = 1;
    window.drawFrame = function () {};
    releaseAll(); beam(false);
    const oAnchor = window._consumeTimeAnchorIfArmed;
    if (ideal) window._consumeTimeAnchorIfArmed = function () { return true; };   /* 불멸 — 목숨이 0 이 돼도 이어 간다 */

    /* 시작 — 실제 계약 경로 */
    window.postMessage({ t: 'szf:start', c: P.c }, location.origin);
    for (let i = 0; i < 40 && !SZMIS.state(); i++) await new Promise((r) => setTimeout(r, 25));
    if (!SZMIS.state()) { out.errs.push('start 거절'); out.res = (window.__HUB.filter((x) => x.t === 'szf:result').pop()) || null; return out; }
    lastFrame = VT;
    const T0 = SZMIS.state().T0;
    out.T0 = T0;

    const pure = [['checkSolarFlareCollision', 0], ['checkSupernovaRingCollision', 0], ['checkPulsarBeamCollision', 1], ['checkCometCollision', 0], ['checkSplitterCollision', 0], ['checkBlackHoleJetCollision', 0]]
      .filter(([n]) => typeof window[n] === 'function');
    if (typeof checkZoneBossCollision === 'function') pure.push(['checkZoneBossCollision', 1]);
    const NOW_USE = { mini: 1, whipple: 1, lidar: 1, laser: 1, aerogel: 1 };
    const DEF_ORDER = ['shield', 'antigrav', 'ion', 'rail', 'wipe'];
    const fuelLv = () => { try { return SZP.mode >= 1 ? 0 : Math.min(SZP.ch4, SZP.lox); } catch (_) { return 1; } };
    const pickable = (d) => !d.collected && !d.collectedByPeer && (d.item === 'fuel' ? true : d.item === 'heart' ? lives < MAXL : inventoryHasSpace());
    const HZ = 6, DT = 0.05;   /* 0.3 초를 0.05 초 간격 6점으로 내다본다 — 상대 속도가 한 점 사이에 충돌 지름(22px)을 넘지 않게 */

    const score = (d, tgt) => {
      let s = 0, gz = 0;
      const ox = player.x, oy = player.y;
      const seenG = seek ? new Set() : null;
      for (let k = 1; k <= HZ; k++) {
        const t = k * DT;
        const px = Math.max(16, Math.min(CW - 16, ox + d[0] * SP * t)), py = Math.max(18, Math.min(CH - 18, oy + d[1] * SP * t));
        for (const b of bullets) {
          const dx = b.x + b.vx * t - px, dy = b.y + b.vy * t - py;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const dd = dist - (HR + 6) - 3;
          s += dd < 0 ? 400 / k : 40 / (k * (dd + 6) * (dd + 6));
          if (seenG && !b.creditedNearMiss && dist > 15 && dist < 29 && !seenG.has(b)) { seenG.add(b); gz++; }
        }
        if (typeof asteroidClusters !== 'undefined') for (const c of asteroidClusters) for (const r of c.rocks) { const dd = Math.hypot(r.x + (r.vx || c.vx || 0) * t - px, r.y + (r.vy || c.vy || 0) * t - py) - r.r - HR - 3; s += dd < 0 ? 400 / k : 30 / (k * (dd + 6) * (dd + 6)); }
        if (typeof magneticMines !== 'undefined') for (const m of magneticMines) { const dd = Math.hypot(m.x - px, m.y - py) - (typeof MINE_R !== 'undefined' ? MINE_R : 10) - HR - 3; s += dd < 0 ? 400 / k : 30 / (k * (dd + 6) * (dd + 6)); }
        player.x = px; player.y = py;
        let hk = null, ha = 0; try { hk = SZM.hitKind; ha = SZM.hitAt; } catch (_) {}
        for (const [n, withNow] of pure) { try { if (withNow ? window[n](VT + t * 1000) : window[n]()) s += 300 / k; } catch (_) {} }
        try { SZM.hitKind = hk; SZM.hitAt = ha; } catch (_) {}
        player.x = ox; player.y = oy;
        try { if (isBlackHoleZone()) { const hd = Math.hypot(px - blackHole.cx, py - blackHole.cy) - blackHole.r - 4; s += hd < 0 ? 400 / k : 30 / (k * (hd + 6) * (hd + 6)); } } catch (_) {}
        if (tgt) s += 0.00006 * ((px - tgt[0]) ** 2 + (py - tgt[1]) ** 2);
        else s += 0.00002 * ((px - CW * 0.5) ** 2 + (py - CH * 0.62) ** 2);
      }
      return s - GW * gz;
    };

    const slow = mode === 'plain';
    let nextDecide = 0, dir = DIRS[0], frames = 0, lives0 = lives;
    let misKey = '', misState = 0, misAt = 0, tap1At = 0;
    const picks = {}, uses = {};
    let nTapped = 0, linkLog = [], latLog = [];
    let fuelMin = 1, moved = 0, mx = player.x, my = player.y;
    let lastLink = 0, lastGraze = 0, lastFever = 0, lastCombo = 0;
    const sdt = Math.round(P.maxMs / step);

    const oPick = window.onDepotCollected;
    window.onDepotCollected = function (d) { picks[d.item] = (picks[d.item] || 0) + 1; return oPick.apply(this, arguments); };

    let ended = false;
    for (; frames < sdt; frames++) {
      VT += step;
      const el = elapsedMs;
      if (ideal && lives < 3) lives = 3;
      if (el >= nextDecide) {
        const e0 = VT;
        nextDecide = el + (slow ? 140 + br() * 160 : 70 + br() * 90);
        /* 노릴 것 — 보급(원뿔로 끌기), 탱커, 별가루 */
        let tgt = null, bd = 1e9;
        const fl = fuelLv();
        const fuelOn = P.c.feat.fuel;
        for (const d of depots) {
          if (!pickable(d) || d.y < -10 || d.y > CH - 40) continue;
          if (d.item === 'fuel' && !fuelOn) continue;
          if (d.item === 'fuel' && fl > 0.7 && !seek) continue;
          let q = Math.hypot(d.x - player.x, d.y + 90 - player.y);
          if (d.item === 'fuel') q *= 0.25 + fl;
          if (q < bd) { bd = q; tgt = [d.x, Math.min(CH - 30, d.y + 90)]; }
        }
        if (seek && !tgt) {
          try { const F2 = SZFUN; if (F2 && F2.dust) for (const m of F2.dust) { if (m.st !== 0 || m.y < 40 || m.y > CH - 120) continue; const q = Math.hypot(m.x - player.x, m.y - player.y); if (q < bd && q < 220) { bd = q; tgt = [m.x, m.y]; } } } catch (_) {}
        }
        let best = Infinity;
        if (!slow || br() > 0.10) {
          for (const d of DIRS) { const s = score(d, tgt) + br() * 0.002; if (s < best) { best = s; dir = d; } }
        }
        setKey('ArrowLeft', dir[0] < -0.1); setKey('ArrowRight', dir[0] > 0.1); setKey('ArrowUp', dir[1] < -0.1); setKey('ArrowDown', dir[1] > 0.1);
        /* BEAM — 주울 수 있는 캡슐이 원뿔 안이면 켠다 */
        let inCone = false;
        for (const d of depots) {
          if (!pickable(d) || (d.item === 'fuel' && !fuelOn)) continue;
          const dx = d.x - player.x, dy = d.y - player.y, dl = Math.hypot(dx, dy);
          if (dl < 172 && dl > 8 && Math.abs(Math.atan2(dx, -dy)) < 0.72) { inCone = true; break; }
        }
        try { if (inCone && !gravityFieldActive) beam(true); else if (!inCone && gravityFieldActive) beam(false); } catch (_) {}
        /* 아이템 */
        if (P.c.feat.items) {
          const danger = best >= (lives <= 2 ? 90 : 160);
          for (let i = 0; i < inventory.length; i++) { const it = inventory[i]; if (!it) continue; if (NOW_USE[it] || (it === 'repair' && lives < MAXL)) { const n0 = inventory[i]; inventoryUseSlot(i); if (!inventory[i]) uses[n0] = (uses[n0] || 0) + 1; } }
          if (danger) {
            for (const want of DEF_ORDER) {
              const i = inventory.indexOf(want); if (i < 0) continue;
              if (want === 'shield' && typeof shieldBubbleUntil !== 'undefined' && performance.now() < shieldBubbleUntil) continue;
              inventoryUseSlot(i); if (!inventory[i]) { uses[want] = (uses[want] || 0) + 1; break; }
            }
          }
        }
        out.decN = (out.decN || 0) + 1;
      }
      /* 위성(중계·부표) — R 키 두 번 탭. 사람의 손: 열린 뒤 0.5~2 초에 첫 탭, 0.25~0.6 초 뒤 둘째 탭 */
      if (takeSat && missionState === 'active' && missionKind != null) {
        const key = missionZoneIdx + ':' + missionKind + ':' + missionBuoyK;
        if (key !== misKey) { misKey = key; misState = 0; misAt = elapsedMs + (slow ? 700 + bm() * 1500 : 150 + bm() * 500); }
        if (misState === 0 && elapsedMs >= misAt) { tapSat(); misState = 1; misAt = elapsedMs + 250 + bm() * 350; nTapped++; }
        else if (misState === 1 && elapsedMs >= misAt) { tapSat(); misState = 2; }
      }
      try { gameLoop(VT); } catch (e) { out.errs.push(String(e && e.stack || e).split('\n').slice(0, 2).join(' | ').slice(0, 240)); break; }
      { const f = fuelLv(); if (f < fuelMin) fuelMin = f; moved += Math.hypot(player.x - mx, player.y - my); mx = player.x; my = player.y; }
      if (P.dbg && frames % 120 === 0) { (out.dbg = out.dbg || []).push([Math.round((elapsedMs - T0) / 1000), depots.filter((d) => !d.collected).map((d) => d.item + '@' + Math.round(d.x) + ',' + Math.round(d.y)).join(' '), gravityFieldActive ? 1 : 0, Math.round(player.x) + ',' + Math.round(player.y), SZP.k, Math.round(SZP.nextAt), fuelLv().toFixed(2), SZP.picks]); }
      const st = SZMIS.state();
      if (st) {
        const rel = Math.round(elapsedMs - T0);
        if (szLinkN > lastLink) { lastLink = szLinkN; linkLog.push(rel); }
        if (st.ended) { ended = true; break; }
      }
    }
    window.onDepotCollected = oPick;
    releaseAll(); beam(false);
    window._consumeTimeAnchorIfArmed = oAnchor;
    const st = SZMIS.state();
    out.res = st && st.res ? st.res : null;
    out.lat = st ? st.lat : null;
    out.hitsEng = st ? st.hits : null;
    out.frames = frames; out.ended = ended; out.timedOut = !ended;
    out.linkLog = linkLog; out.nTapped = nTapped; out.picks = picks; out.uses = uses;
    out.fuelMin = Math.round(fuelMin * 100) / 100;
    out.pxs = elapsedMs > T0 ? Math.round(moved / ((elapsedMs - T0) / 1000)) : 0;
    out.relEnd = Math.round(elapsedMs - T0);
    return out;
  };

  /* 정보: 이 미션의 연결(중계·부표) 기회와 보스 시각 (미션 상대 ms) */
  F.opps = function (z0, capMs) {
    const T0 = ZONES[z0].s * 1000, o = { relay: [], buoy: [], boss: [] };
    for (let z = z0; z < ZONES.length; z++) {
      if (ZONES[z].s * 1000 - T0 > capMs) break;
      if (MISSION_ZONES.has(z)) { const w = szMissionWin(z); if (w && w.end > T0 && w.on - T0 < capMs) o.relay.push({ z, on: w.on - T0, end: w.end - T0 }); }
      for (const b of szBuoyWins(z)) if (b.end > T0 && b.on - T0 < capMs) o.buoy.push({ z, on: b.on - T0, end: b.end - T0 });
    }
    for (const b of SZB_BOSS) if (b.end > T0 && b.warn - T0 < capMs + 5000) o.boss.push({ id: b.id, warn: b.warn - T0, t0: b.t0 - T0, end: b.end - T0 });
    return o;
  };
}

/* ───────────────── 집계 ───────────────── */
const q = (a, p) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))]; };
const fmt = (v, d = 1) => v == null ? '-' : (typeof v === 'number' ? (Math.round(v * 10 ** d) / 10 ** d).toString() : String(v));
const sec = (ms) => ms == null ? '-' : (ms / 1000).toFixed(1);
function goalMsOf(r) { return r && r.won ? r.goalMs : null; }

async function runOne(id, kind, k, pilot) {
  const c = contractFor(id, kind, k, 2);
  let ok = false;
  for (let t = 0; t < 3 && !ok; t++) ok = await open(BASE + '/games/dodge/?mission=' + id + '&mv=1&from=frontier&lang=' + LANG);
  if (!ok) return { id, kind, k, pilot, err: 'load' };
  c.cv = await ev('SZ_CV');
  const t0 = Date.now();
  const rs = (k + 1) * 1315423911 ^ (pilot === 'plain' ? 0x1111 : pilot === 'seek' ? 0x2222 : 0x3333) ^ (id.charCodeAt(2) * 7919 + id.charCodeAt(1) * 131);
  const out = await ev('__F.fly(' + JSON.stringify({ c, pilot, step: STEP, rs, maxMs: c.capMs + 20000, dbg: !!A.dbg }) + ')', 600000);
  if (A.dbg && out.dbg) console.log(out.dbg.map((x) => x.join(' | ')).join('\n'));
  out.kind = kind; out.k = k; out.wall = Date.now() - t0;
  if (out.res) out.stars = starsFor(id, kind, { ...out.res, mercy: 0 });
  return out;
}

/* 성채 항로 측정: 조종사(기본 plain) × 단계 × 방어진(돌파) · 순찰.  --keeps [--tiers 1,2,3,4,5] [--sides a,d] [--presets 0,1,2] [--seeds 30] */
async function keepsMain() {
  const tiers = String(A.tiers || '1,2,3,4,5').split(',').map(Number), sides = String(A.sides || 'a,d').split(','), presets = String(A.presets || '0,1,2').split(',').map(Number);
  const pilots = String(A.pilots || 'plain').split(',');
  await startServer(); await launch();
  const T = {}; const t00 = Date.now();
  try {
    for (const tier of tiers) for (const side of sides) for (const preset of (side === 'a' ? presets : [-1])) for (const pilot of pilots) {
      const key = 't' + tier + ' ' + side + (side === 'a' ? ' p' + preset : '') + ' ' + pilot;
      const a = T[key] = { n: 0, w: 0, reasons: {}, errs: 0, hits: [], gz: [], lk: [] };
      for (let k = 0; k < NSEEDS; k++) {
        const c = keepContract(tier, side, preset, k, 2);
        let ok = false;
        for (let t = 0; t < 3 && !ok; t++) ok = await open(BASE + '/games/dodge/?mission=k5&mv=1&from=frontier&lang=' + LANG);
        if (!ok) { a.errs++; continue; }
        c.cv = await ev('SZ_CV');
        const rs = (k + 1) * 1315423911 ^ (pilot === 'plain' ? 0x1111 : pilot === 'seek' ? 0x2222 : 0x3333) ^ (tier * 7919 + (side === 'a' ? 131 : 977) + (preset + 1) * 31);
        let out;
        try { out = await ev('__F.fly(' + JSON.stringify({ c, pilot, step: STEP, rs, maxMs: c.capMs + 20000 }) + ')', 600000); } catch (e) { a.errs++; continue; }
        a.n++;
        if (out.res) { if (out.res.won) a.w++; a.reasons[out.res.reason] = (a.reasons[out.res.reason] || 0) + 1; a.hits.push(out.res.stats.hits); a.gz.push(out.res.stats.graze); a.lk.push(out.res.stats.links); } else a.reasons.none = (a.reasons.none || 0) + 1;
      }
      const m = (x) => x.length ? x.slice().sort((p, q) => p - q)[x.length >> 1] : '-';
      console.log(key.padEnd(18) + ' win ' + String(a.w).padStart(2) + '/' + a.n + ' (' + (a.n ? Math.round(100 * a.w / a.n) : 0) + '%)  hits~' + m(a.hits) + ' gz~' + m(a.gz) + ' lk~' + m(a.lk) + '  ' + JSON.stringify(a.reasons) + (a.errs ? ' errs ' + a.errs : ''));
    }
    if (A.json) fs.writeFileSync(String(A.json), JSON.stringify(T, null, 1));
    console.log('\n전체 ' + ((Date.now() - t00) / 1000).toFixed(0) + '초 · 페이지 예외 ' + EXC.length + (EXC.length ? ' · ' + EXC.slice(0, 3).join(' || ') : ''));
  } finally { const left = await cleanup(); if (left) console.log('경고: 프로필 폴더 ' + left + '개 잔존'); }
  process.exit(0);
}

async function main() {
  if (A.keeps) return keepsMain();
  if (A.from) {   // 저장된 JSON 을 다시 요약만 한다
    const J = JSON.parse(fs.readFileSync(String(A.from), 'utf8')); const D0 = hub('fresh').data;
    const S0 = summarize(J.rows, J.info, D0); printSummary(S0, D0); if (A.md) console.log('\n' + mdSummary(S0, D0)); process.exit(0);
  }
  const live = liveIds();
  const ids = A.ids ? String(A.ids).split(',') : live;
  const D = hub('fresh').data;
  await startServer();
  await launch();
  const rows = [];
  const t00 = Date.now();
  try {
    /* 기회표 — 미션마다 한 번 */
    const info = {};
    for (const id of ids) {
      const c = contractFor(id, 'fresh', 0, 2);
      if (!info.__open) { info.__open = await open(BASE + '/games/dodge/?mission=m01&mv=1&from=frontier&lang=' + LANG); }
      info[id] = await ev('__F.opps(' + c.z0 + ',' + c.capMs + ')');
      const o = info[id], f = (a) => a.map((w) => (w.on / 1000).toFixed(0) + '-' + (w.end / 1000).toFixed(0)).join(',');
      console.log('[opps] ' + id + ' relay ' + f(o.relay) + ' | buoy ' + f(o.buoy) + ' | boss ' + o.boss.map((b) => b.id + ' ' + (b.t0 / 1000).toFixed(0) + '-' + (b.end / 1000).toFixed(1)).join(','));
    }
    for (const id of ids) {
      const d = D.DEST[id];
      for (const kind of SAVES) for (const pilot of PILOTS) for (let k = 0; k < NSEEDS; k++) {
        if (kind === 'late' && pilot === 'ideal' && k > 1) continue;   // 후반 저장의 불멸 조종사는 2 코스면 충분
        let r;
        try { r = await runOne(id, kind, k, pilot); } catch (e) { r = { id, kind, k, pilot, err: String(e.message).slice(0, 200) }; }
        r.id = id; r.kind = kind; r.k = k; r.pilot = pilot;
        rows.push(r);
        if (!QUIET) {
          const res = r.res;
          console.log([id, kind, pilot, 's' + k, r.err ? 'ERR ' + r.err : (res ? (res.won ? 'WIN ' : 'lose(' + res.reason + ') ') + 'goal=' + sec(res.goalMs) + 's rel=' + sec(res.relMs) + 's hits=' + res.stats.hits + ' lk=' + res.stats.links + ' gz=' + res.stats.graze + ' cb=' + res.stats.comboMax + ' fv=' + res.stats.fever + ' fuel=' + res.stats.fuelEnd + ' hearts=' + res.hearts + ' picks=' + JSON.stringify(r.picks || {}) + ' stars=' + (r.stars || []).join('') : 'no result'), 'wall=' + (r.wall || 0) + 'ms'].join(' '));
        }
      }
      if (A.json) fs.writeFileSync(String(A.json), JSON.stringify({ info, rows, at: new Date().toISOString() }, null, 1));
    }
    const summary = summarize(rows, info, D);
    if (A.json) fs.writeFileSync(String(A.json), JSON.stringify({ info, rows, summary, at: new Date().toISOString() }, null, 1));
    printSummary(summary, D);
    if (A.md) console.log('\n' + mdSummary(summary, D));
    console.log('\n전체 ' + ((Date.now() - t00) / 1000).toFixed(0) + '초 · 페이지 예외 ' + EXC.length + (EXC.length ? ' · ' + EXC.slice(0, 3).join(' || ') : ''));
  } finally {
    const left = await cleanup();
    if (left) console.log('경고: 프로필 폴더 ' + left + '개 잔존');
  }
  process.exit(0);
}

/* 미션 × 저장 × 조종사 */
function summarize(rows, info, D) {
  const S = {};
  for (const r of rows) {
    const key = r.kind + '/' + r.pilot;
    const m = (S[r.id] = S[r.id] || {});
    if (r.err && !r.res) { (m['ERR ' + key] = m['ERR ' + key] || { err: 0 }).err++; continue; }
    const a = (m[key] = m[key] || { n: 0, wins: 0, goalMs: [], relMs: [], hits: [], gz: [], cb: [], fv: [], lk: [], fuel: [], hearts: [], s2: 0, s3: 0, s1: 0, reasons: {}, timeouts: 0, errs: [] });
    a.n++;
    const res = r.res;
    if (!res) { a.reasons['none'] = (a.reasons['none'] || 0) + 1; continue; }
    if (res.won) { a.wins++; a.goalMs.push(res.goalMs); }
    a.reasons[res.reason] = (a.reasons[res.reason] || 0) + 1;
    a.relMs.push(res.relMs);
    a.hits.push(res.stats.hits); a.gz.push(res.stats.graze); a.cb.push(res.stats.comboMax); a.fv.push(res.stats.fever);
    a.lk.push(res.stats.links); a.fuel.push(res.stats.fuelEnd); a.hearts.push(res.hearts);
    if (r.stars) { a.s1 += r.stars[0]; a.s2 += r.stars[1]; a.s3 += r.stars[2]; }
    if (r.timedOut) a.timeouts++;
    if (r.errs && r.errs.length) a.errs.push(r.errs[0]);
  }
  return S;
}
function agg(a) {
  if (!a) return null;
  const mm = (x) => x.length ? [q(x, 0), q(x, 0.5), q(x, 1)] : null;
  return { n: a.n, wins: a.wins, goal: mm(a.goalMs), rel: mm(a.relMs), hits: mm(a.hits), gz: mm(a.gz), cb: mm(a.cb), fv: mm(a.fv), lk: mm(a.lk), fuel: mm(a.fuel), hearts: mm(a.hearts), s: [a.s1, a.s2, a.s3], reasons: a.reasons, errs: a.errs };
}
function printSummary(S, D) {
  console.log('\n══════ 요약 (n 판 중 승리 / 목표 도달 시각 min·med·max 초 / 별 1·2·3 획득 판수) ══════');
  for (const id of Object.keys(S)) {
    const d = D.DEST[id];
    console.log('\n' + id + ' sec' + d.sec + ' ' + JSON.stringify(d.mission.goal) + ' cap=' + d.mission.capMs / 1000 + 's z0=' + d.mission.z0 + ' stars=' + JSON.stringify(d.stars.slice(1)));
    for (const key of Object.keys(S[id])) {
      if (S[id][key].err !== undefined) { console.log('  ' + key + ' (판 실패 ' + S[id][key].err + ')'); continue; }
      const a = agg(S[id][key]);
      if (!a) { console.log('  ' + key + ' (판 실패 ' + S[id][key].err + ')'); continue; }
      const g = a.goal ? a.goal.map((v) => sec(v)).join('/') : '-';
      console.log('  ' + key.padEnd(11) + ' win ' + a.wins + '/' + a.n + ' goal ' + g + ' | hits ' + (a.hits ? a.hits.join('/') : '-') + ' gz ' + (a.gz ? a.gz.join('/') : '-') + ' cb ' + (a.cb ? a.cb.join('/') : '-') + ' fv ' + (a.fv ? a.fv.join('/') : '-') + ' lk ' + (a.lk ? a.lk.join('/') : '-') + ' fuel ' + (a.fuel ? a.fuel.join('/') : '-') + ' | stars ' + a.s.join('/') + ' | ' + JSON.stringify(a.reasons));
    }
  }
}
function mdSummary(S, D) {
  const L = ['| id | goal | cap | save/pilot | win | goal s (min/med/max) | hits | graze | combo | fever | links | fuel | stars 1/2/3 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const id of Object.keys(S)) {
    const d = D.DEST[id];
    for (const key of Object.keys(S[id])) {
      if (S[id][key].err !== undefined) continue; const a = agg(S[id][key]); if (!a) continue;
      L.push('| ' + [id, JSON.stringify(d.mission.goal).replace(/"/g, ''), d.mission.capMs / 1000, key, a.wins + '/' + a.n, a.goal ? a.goal.map((v) => sec(v)).join('/') : '-', a.hits.join('/'), a.gz.join('/'), a.cb.join('/'), a.fv.join('/'), a.lk.join('/'), a.fuel.join('/'), a.s.join('/')].join(' | ') + ' |');
    }
  }
  return L.join('\n');
}

main().catch(async (e) => { console.error('실패:', e && e.stack || e); try { await cleanup(); } catch (_) {} process.exit(1); });
