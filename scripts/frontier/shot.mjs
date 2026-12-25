#!/usr/bin/env node
/* 은하 개척 — 화면을 직접 보고 검수하기 위한 헤드리스 Edge 조종기(의존성 없음).

     node scripts/frontier/shot.mjs <steps.mjs> [--base http://127.0.0.1:8080] [--timeout 300]

   steps.mjs 는  export default async function(p){ ... }  한 개를 내보낸다. p 의 도구:
     await p.open('/games/frontier/', {w:390, h:844, dpr:2, settle:1200, storage:{키:값}, clear:true})
     await p.eval('식 또는 여러 문장')   → 값(JSON 으로 돌아올 수 있는 것)        await p.waitFor('식', 5000)
     await p.click('.css 선택자')         await p.tap(x, y)        await p.sleep(ms)
     await p.shot('out.png')              await p.text('.선택자')   p.errors (페이지 예외·console.error 목록)
     await p.cdp('도메인.명령', {…})      p.on('도메인.이벤트', fn)   ← 브라우저 조종 명령을 직접(느린 회선 흉내 · 요청 가로채기)

   한 번에 한 대만 돈다(잠금) — 여러 에이전트가 동시에 Edge 를 띄우면 PC 가 멎는다(2026-10-08 사고).
   끝나면 자기 Edge 프로세스 트리와 프로필 폴더를 지운다. 개발 서버가 안 떠 있으면 python server.py 를 잠깐 띄운다. */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const args = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const stepsFile = args.find(a => !a.startsWith('--') && !/^--(base|timeout)$/.test(args[args.indexOf(a) - 1] || ''));
if(!stepsFile){ console.error('usage: node scripts/frontier/shot.mjs <steps.mjs> [--base URL]'); process.exit(2); }
let BASE = flag('base', 'http://127.0.0.1:8080');

/* SLOT=b 처럼 칸을 나누면 서로 다른 잠금·프로필로 나란히 돈다(2~3개까지). 비우면 예전과 같다 */
const SLOT = (process.env.SLOT || '').replace(/[^a-z0-9]/g, '');
const PROF = 'edgeprof_szf' + SLOT + '_';
const LOCK = path.join(os.tmpdir(), 'szf_shot' + (SLOT ? '_' + SLOT : '') + '.lock');
async function lock(){
  for(let i = 0; i < 1200; i++){
    try{ fs.mkdirSync(LOCK); fs.writeFileSync(path.join(LOCK, 'pid'), String(process.pid)); return; }
    catch(_){
      try{
        const pid = +fs.readFileSync(path.join(LOCK, 'pid'), 'utf8');
        let alive = true;
        try{ process.kill(pid, 0); }catch(e){ alive = false; }
        if(!alive || Date.now() - fs.statSync(LOCK).mtimeMs > 6 * 60 * 1000){
          /* 주인이 죽은 잠금: 그 실행이 띄운 서버도 같이 치운다 */
          try{ const sp = +fs.readFileSync(path.join(LOCK, 'server'), 'utf8'); if(sp) killTree(sp); }catch(e){}
          fs.rmSync(LOCK, { recursive: true, force: true }); continue;
        }
      }catch(e){}
      await sleep(500);
    }
  }
  throw new Error('shot lock: 10분 기다려도 비지 않았다');
}
const unlock = () => { try{ fs.rmSync(LOCK, { recursive: true, force: true }); }catch(_){} };
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });
async function alive(url){ try{ const r = await fetch(url, { cache: 'no-store' }); return r.ok; }catch(_){ return false; } }
function killTree(pid){ try{ execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); }catch(_){} }

/* 앞 실행이 강제 종료되면(바깥 timeout 등) 정리 코드가 돌지 못해 Edge 와 프로필이 남는다 — 실제로 7개가 쌓여 PC 가 멎었다(2026-12-10).
   잠금을 쥔 직후에 부른다: 이때 살아 있는 edgeprof_szf_* Edge 는 전부 주인이 없다. */
function sweep(){
  try{
    const out = execFileSync('powershell', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -match '" + PROF + "' -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.ProcessId }"],
      { encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'ignore'] });
    out.split(/\s+/).filter(Boolean).forEach(killTree);
  }catch(_){}
  try{
    for(const d of fs.readdirSync(os.tmpdir())) if(d.startsWith(PROF)){ try{ fs.rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true }); }catch(_){} }
  }catch(_){}
}

let server = null, edge = null, prof = null, dbg = 0;
/* 띄운 msedge 는 곧 다른 프로세스에 일을 넘기고 사라지기도 한다 → pid 만 끄면 진짜 브라우저가 남는다(2026-12-23, 7개 누적). 브라우저에게 직접 닫으라고 한다 */
async function closeEdge(){
  try{
    const v = await (await fetch('http://127.0.0.1:' + dbg + '/json/version', { signal: AbortSignal.timeout(2500) })).json();
    const w = new WebSocket(v.webSocketDebuggerUrl);
    await new Promise(r => { w.onopen = () => w.send('{"id":1,"method":"Browser.close"}'); w.onclose = w.onerror = r; setTimeout(r, 2500); });
  }catch(_){}
}
/* 끝날 때 한 번 더: 이 실행의 프로필을 쓰는 msedge 가 남았으면 끈다. PC 가 바쁘면 '닫아라'(2.5초)가 닿기 전에 우리가 먼저 끝나고,
   띄운 pid 는 이미 일을 넘기고 사라진 뒤라 진짜 브라우저가 남는다 — 다음 실행이 없으면 아무도 안 치운다(2026-12-25, 남은 한 대가 3분 반 동안 CPU 를 716초 썼다) */
function sweepOwn(dir){
  try{
    const out = execFileSync('powershell', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -match '" + path.basename(dir).replace(/[^A-Za-z0-9_]/g, '.') + "' -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.ProcessId }"],
      { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] });
    out.split(/\s+/).filter(Boolean).forEach(killTree);
  }catch(_){}
}
async function cleanup(){
  if(dbg){ const live = dbg; await closeEdge(); if(live === dbg) dbg = 0; }
  if(edge){ killTree(edge.pid); edge = null; }
  if(server){ killTree(server.pid); server = null; }
  if(prof) sweepOwn(prof);
  if(prof){ for(let i = 0; i < 8; i++){ try{ fs.rmSync(prof, { recursive: true, force: true }); break; }catch(_){ await sleep(300); } } prof = null; }
  unlock();
}
process.on('SIGINT', async () => { await cleanup(); process.exit(130); });

async function main(){
  await lock();
  sweep();
  /* 전체 상한(기본 5분, --timeout 초): 넘으면 Edge·프로필·잠금을 치우고 끝낸다 — 멈춘 실행이 다음 실행을 막지 않게 */
  const limit = (+flag('timeout', 300) || 300) * 1000;
  setTimeout(async () => { console.error('shot: 전체 시간 초과 ' + limit / 1000 + 's'); await cleanup(); process.exit(3); }, limit).unref();
  if(!(await alive(BASE + '/build.json'))){
    const port = await freePort();
    server = spawn('python', ['server.py'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: 'ignore' });
    BASE = 'http://127.0.0.1:' + port;
    try{ fs.writeFileSync(path.join(LOCK, 'server'), String(server.pid)); }catch(_){}
    for(let i = 0; i < 60 && !(await alive(BASE + '/build.json')); i++) await sleep(250);
  }
  const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(f => fs.existsSync(f));
  if(!exe) throw new Error('msedge.exe 를 찾지 못했다');
  prof = fs.mkdtempSync(path.join(os.tmpdir(), PROF));
  const dport = await freePort(); dbg = dport;
  edge = spawn(exe, ['--headless=old', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--remote-debugging-port=' + dport, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  let wsUrl = null;
  for(let i = 0; i < 240 && !wsUrl; i++){   /* PC 가 바쁠 때 Edge 가 뜨는 데 30초 가까이 걸린다 */
    try{ const list = await (await fetch('http://127.0.0.1:' + dport + '/json/list')).json(); const pg = list.find(x => x.type === 'page'); if(pg) wsUrl = pg.webSocketDebuggerUrl; }catch(_){}
    if(!wsUrl) await sleep(150);
  }
  if(!wsUrl) throw new Error('Edge 디버그 포트에 붙지 못했다');
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pend = new Map(), errors = [], subs = new Map();
  let loadFired = null;
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if(m.id && pend.has(m.id)){ const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; }
    if(m.method === 'Runtime.exceptionThrown'){ const d = m.params.exceptionDetails; errors.push('EXC ' + ((d.exception && d.exception.description) || d.text) + ' @' + (d.url || '') + ':' + d.lineNumber); }
    if(m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error'){ errors.push('ERR ' + m.params.args.map(a => a.value || a.description || '').join(' ')); }
    if(m.method === 'Page.loadEventFired' && loadFired){ loadFired(); loadFired = null; }
    if(m.method && subs.has(m.method)) subs.get(m.method).forEach(fn => { try{ fn(m.params); }catch(e){ console.error(e); } });
  };
  const send = (method, params) => new Promise((res, rej) => { const id = ++seq; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  await send('Page.enable'); await send('Runtime.enable');

  const p = {
    errors, base: BASE, sleep,
    cdp: (method, params) => send(method, params),
    on(method, fn){ if(!subs.has(method)) subs.set(method, []); subs.get(method).push(fn); },
    async open(url, o){
      o = o || {};
      const w = o.w || 390, hgt = o.h || 844;
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: hgt, deviceScaleFactor: o.dpr || 2, mobile: o.mobile !== false });
      await send('Emulation.setTouchEmulationEnabled', { enabled: o.mobile !== false });
      if(o.clear || o.storage){
        /* 같은 출처의 빈 문서에서 저장소를 먼저 채운다 — 페이지 스크립트가 읽기 전에 들어가 있어야 한다 */
        const done = new Promise(r => { loadFired = r; });
        await send('Page.navigate', { url: BASE + '/build.json' });
        await Promise.race([done, sleep(4000)]);
        const st = JSON.stringify(o.storage || {});
        await p.eval(`(function(){ ${o.clear ? 'localStorage.clear(); sessionStorage.clear();' : ''} var s=${st}; for(var k in s) localStorage.setItem(k, typeof s[k]==='string'?s[k]:JSON.stringify(s[k])); })()`);
      }
      const done = new Promise(r => { loadFired = r; });
      await send('Page.navigate', { url: /^https?:/.test(url) ? url : BASE + url });
      await Promise.race([done, sleep(15000)]);
      await sleep(o.settle == null ? 1200 : o.settle);
    },
    async eval(js){
      /* 끝나지 않는 Promise 를 기다리다 통째로 멈추지 않게 30초에서 끊는다 */
      const r = await Promise.race([
        send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, userGesture: true }),
        sleep(30000).then(() => { throw new Error('eval 30초 초과: ' + String(js).slice(0, 80)); }),
      ]);
      if(r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
      return r.result.value;
    },
    async waitFor(expr, ms){
      const t0 = Date.now();
      while(Date.now() - t0 < (ms || 5000)){ if(await p.eval('!!(' + expr + ')')) return true; await sleep(100); }
      throw new Error('waitFor 시간 초과: ' + expr);
    },
    async click(sel){
      const ok = await p.eval(`(function(){ var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true; })()`);
      if(!ok) throw new Error('click: 없음 ' + sel);
      await sleep(60);
    },
    async tap(x, y){
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(60);
    },
    /* 진짜 마우스·키보드 입력(PC 조작 검수용) — type: mouseMoved | mousePressed | mouseReleased, keyDown | keyUp */
    async touch(type, x, y){   /* touchStart | touchEnd */
      await send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    },
    async mouse(x, y, type, held){   /* held=true: 버튼을 누른 채 움직이는 끌기(없으면 브라우저가 끌기를 끝난 것으로 본다) */
      const t = type || 'mouseMoved', btn = (t === 'mouseMoved' && !held) ? 'none' : 'left';
      await send('Input.dispatchMouseEvent', { type: t, x, y, button: btn, buttons: (t === 'mousePressed' || held) ? 1 : 0, clickCount: t === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' });
    },
    async key(key, code, type, vk){
      await send('Input.dispatchKeyEvent', { type: type || 'keyDown', key, code, windowsVirtualKeyCode: vk || 0, nativeVirtualKeyCode: vk || 0 });
    },
    async text(sel){ return p.eval(`(function(){ var e=document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText : null; })()`); },
    async shot(file){
      const r = await send('Page.captureScreenshot', { format: 'png' });
      const out = path.resolve(process.cwd(), file);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(r.data, 'base64'));
      console.log('shot', out);
    },
  };
  const mod = await import(pathToFileURL(path.resolve(process.cwd(), stepsFile)).href);
  await mod.default(p);
  try{ ws.close(); }catch(_){}
  if(errors.length){ console.log('--- 페이지 오류 ' + errors.length + '건 ---'); errors.slice(0, 30).forEach(e => console.log(e)); }
  else console.log('페이지 오류 0건');
}

main().then(async () => { await cleanup(); process.exit(0); }, async e => { console.error(e && e.stack || e); await cleanup(); process.exit(1); });
