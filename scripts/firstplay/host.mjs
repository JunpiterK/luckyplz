#!/usr/bin/env node
/* 브라우저 한 대에 탭 여럿 — 처음 온 사람 시험을 나란히 돌린다(브라우저는 동시에 둘까지, 탭은 한 대에 둘씩).

     node scripts/firstplay/host.mjs <칸이름>          ← 메인 세션이 뒤에서 띄워 둔다. 손길이 오래 없으면 스스로 닫는다
   사람(작업자)은 start.sh 로 자기 탭을 열고 do.mjs 로 누른다. 탭마다 저장소(localStorage)가 따로다.
   끝내기: <FP_ROOT>/_host/<칸이름>.stop 파일을 만든다 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import play from './play.steps.mjs';
const ROOT = process.env.FP_ROOT || 'C:/code/python/luckyplz_art/firstplay', SLOT = (process.argv[2] || 'fpa').replace(/[^a-z0-9]/g, ''), Q = path.join(ROOT, '_host');
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(Q, { recursive: true });
const PIDF = path.join(Q, SLOT + '.pid'), STOP = path.join(Q, SLOT + '.stop');
const running = pid => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };
if (fs.existsSync(PIDF) && running(+fs.readFileSync(PIDF, 'utf8'))) { console.error('이미 떠 있다: ' + SLOT); process.exit(2); }
fs.writeFileSync(PIDF, String(process.pid)); fs.rmSync(STOP, { force: true });
for (const f of fs.readdirSync(Q)) if (f.startsWith(SLOT + '.open.')) fs.rmSync(path.join(Q, f), { force: true });
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(f => fs.existsSync(f));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeprof_fp' + SLOT + '_')), port = await freePort();
const edge = spawn(exe, ['--headless=old', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
async function conn(url) {
  const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pend = new Map(), subs = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const q = pend.get(m.id); pend.delete(m.id); m.error ? q.rej(new Error(m.error.message)) : q.res(m.result); return; }
    if (m.method && subs.has(m.method)) subs.get(m.method).forEach(f => { try { f(m.params); } catch (e) { console.error(e); } });
  };
  ws.onclose = () => { for (const q of pend.values()) q.rej(new Error('연결이 끊겼다')); pend.clear(); };
  return { ws, send: (method, params) => new Promise((res, rej) => { const id = ++seq; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); }),
    on: (m, f) => { if (!subs.has(m)) subs.set(m, []); subs.get(m).push(f); } };
}
let br = null;
for (let i = 0; i < 240 && !br; i++) { try { const v = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); br = await conn(v.webSocketDebuggerUrl); } catch (e) { await sleep(150); } }
if (!br) { console.error('Edge 에 붙지 못했다'); process.exit(1); }
let live = 0, last = Date.now();
async function person(job) {
  live++; let ctx = null, c = null, tid = null;
  try {
    ctx = (await br.send('Target.createBrowserContext', {})).browserContextId;
    tid = (await br.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx, width: job.w, height: job.h })).targetId;
    c = await conn('ws://127.0.0.1:' + port + '/devtools/page/' + tid); const errors = []; let loaded = null;
    c.on('Runtime.exceptionThrown', q => { const d = q.exceptionDetails; errors.push('EXC ' + ((d.exception && d.exception.description) || d.text) + ' @' + (d.url || '') + ':' + d.lineNumber); });
    c.on('Runtime.consoleAPICalled', q => { if (q.type === 'error') errors.push('ERR ' + q.args.map(a => a.value || a.description || '').join(' ')); });
    c.on('Page.loadEventFired', () => { if (loaded) { loaded(); loaded = null; } });
    await c.send('Page.enable'); await c.send('Runtime.enable'); const BASE = job.base;
    const p = {
      errors, base: BASE, sleep, cdp: c.send, on: c.on,
      async eval(js) {
        const r = await Promise.race([c.send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, userGesture: true }), sleep(60000).then(() => { throw new Error('eval 60초 초과: ' + String(js).slice(0, 60)); })]);
        if (r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text)); return r.result.value;
      },
      async go(url, max) { const d = new Promise(r => { loaded = r; }); await c.send('Page.navigate', { url }); await Promise.race([d, sleep(max || 20000)]); },
      async open(url, o) {
        await c.send('Emulation.setDeviceMetricsOverride', { width: o.w, height: o.h, deviceScaleFactor: o.dpr || 2, mobile: o.mobile !== false }); await c.send('Emulation.setTouchEmulationEnabled', { enabled: o.mobile !== false });
        await p.go(BASE + '/build.json', 6000);
        await p.eval(`(function(){localStorage.clear();sessionStorage.clear();var s=${JSON.stringify(o.storage || {})};for(var k in s)localStorage.setItem(k,typeof s[k]==='string'?s[k]:JSON.stringify(s[k]));})()`);
        await p.go(/^https?:/.test(url) ? url : BASE + url); await sleep(o.settle == null ? 1200 : o.settle);
      },
      async mouse(x, y, type, held) { const t = type || 'mouseMoved', b = (t === 'mouseMoved' && !held) ? 'none' : 'left'; await c.send('Input.dispatchMouseEvent', { type: t, x, y, button: b, buttons: (t === 'mousePressed' || held) ? 1 : 0, clickCount: t === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' }); },
    };
    await play(p, job);
  } catch (e) { console.error(job.WHO, e && e.stack || e); try { fs.writeFileSync(path.join(ROOT, job.WHO, 'closed.txt'), '오류로 닫힘: ' + e.message); } catch (x) {} }
  try { if (c) c.ws.close(); } catch (e) {}
  try { if (tid) await br.send('Target.closeTarget', { targetId: tid }); } catch (e) {}
  try { if (ctx) await br.send('Target.disposeBrowserContext', { browserContextId: ctx }); } catch (e) {}
  live--; last = Date.now();
}
console.log('준비됨', SLOT, 'pid', process.pid, 'edge', edge.pid);
const IDLE = +(process.env.IDLE_HOST || 2400) * 1000; let why = '';
while (!why) {
  for (const f of fs.readdirSync(Q)) if (f.startsWith(SLOT + '.open.') && f.endsWith('.json') && live < 3) {
    let j = null; try { j = JSON.parse(fs.readFileSync(path.join(Q, f), 'utf8')); } catch (e) { continue; }
    fs.rmSync(path.join(Q, f), { force: true }); last = Date.now(); console.log('열기', j.WHO, j.VP, j.URL); person(j);
  }
  if (fs.existsSync(STOP)) why = '멈춤 신호'; else if (!live && Date.now() - last > IDLE) why = '오래 쉼'; else if (br.ws.readyState > 1) why = '브라우저가 닫힘';
  await sleep(120);
}
console.log('닫음 —', why);
try { await Promise.race([br.send('Browser.close'), sleep(3000)]); } catch (e) {}
try { execFileSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {}
for (let i = 0; i < 10; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch (e) { await sleep(300); } }   /* 방금 mkdtemp 로 만든 이 실행의 프로필 */
fs.rmSync(PIDF, { force: true }); fs.rmSync(STOP, { force: true }); process.exit(0);
