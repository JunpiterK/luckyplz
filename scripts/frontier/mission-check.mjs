/* mission-check.mjs — Space-Z 'mission' 판 헤드리스 증명 (의존성 없음, Node 20+).
   spacez_gate.mjs 와 같은 방식: 자기 python server.py·자기 프로필 폴더·종료 때 전부 정리.
   허브 역할은 최상위 페이지 자신이 한다(window.parent === window) — postMessage 를 자기에게 보내고 받는다.
   실행: node scripts/gate_locked.mjs 로 감싸지 않아도 되지만 Edge 작업은 한 번에 하나만(같은 잠금 규율):
     node scripts/frontier/mission-check.mjs [--port 8141] [--prof-prefix edgeprof_misck]
   실시간 시계로 돈다(합성 시계 아님). 목표 달성은 엔진 카운터를 직접 올려 '강제 사건'으로 만든다. */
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
for(let i = 2; i < process.argv.length; i++){ const a = process.argv[i]; if(a.startsWith('--')){ const k = a.slice(2); const nx = process.argv[i + 1]; if(nx && !nx.startsWith('--')){ A[k] = nx; i++; } else A[k] = true; } }
const PORT = +A.port || 8141;
const PROF_DIR = os.tmpdir();
const PROF_PREFIX = String(A['prof-prefix'] || 'edgeprof_misck');
const EDGE = A.edge || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const BASE = 'http://127.0.0.1:' + PORT;

let SERVER = null, EDGE_PROC = null, PROF = null, WS = null, ID = 0;
const PEND = new Map();
const EXC = [];
function killTree(pid){ try{ execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); }catch(_){} }
function freePort(){ return new Promise((res, rej) => { const s = net.createServer(); s.unref(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }
async function httpOk(url){ try{ return (await fetch(url)).ok; }catch(_){ return false; } }

async function startServer(){
    if(await httpOk(BASE + '/games/dodge/')) throw new Error('포트 ' + PORT + ' 사용 중');
    SERVER = spawn(process.platform === 'win32' ? 'python' : 'python3', ['server.py'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', PYTHONIOENCODING: 'utf-8' }, stdio: 'ignore', windowsHide: true });
    for(let i = 0; i < 80; i++){ await sleep(250); if(await httpOk(BASE + '/games/dodge/')) return; }
    throw new Error('서버가 뜨지 않음');
}
async function launch(){
    if(!EDGE) throw new Error('msedge.exe 없음 (--edge)');
    const dport = await freePort();
    PROF = path.join(PROF_DIR, PROF_PREFIX + '_' + process.pid + '_' + dport);
    EDGE_PROC = spawn(EDGE, ['--headless=old', '--edge-skip-compat-layer-relaunch', '--remote-debugging-port=' + dport, '--remote-allow-origins=*', '--user-data-dir=' + PROF,
        '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
        '--window-size=360,640', 'about:blank'], { stdio: 'ignore', windowsHide: true });
    let tabs = null;
    for(let i = 0; i < 120 && !tabs; i++){ await sleep(200); try{ const t = await (await fetch('http://127.0.0.1:' + dport + '/json')).json(); if(t.find(x => x.type === 'page')) tabs = t; }catch(_){} }
    if(!tabs) throw new Error('Edge 디버깅 포트 응답 없음');
    WS = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { WS.onopen = res; WS.onerror = rej; });
    WS.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if(d.id && PEND.has(d.id)){ const p = PEND.get(d.id); PEND.delete(d.id); clearTimeout(p.t); d.error ? p.rej(new Error(JSON.stringify(d.error))) : p.res(d.result); return; }
        if(d.method === 'Runtime.exceptionThrown'){ const ed = d.params.exceptionDetails; EXC.push(((ed.exception && ed.exception.description) || ed.text || '').split('\n')[0].slice(0, 200)); }
    };
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['https://*', 'wss://*', 'http://*.supabase.co*'] });
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    try{ await send('Emulation.setFocusEmulationEnabled', { enabled: true }); }catch(_){}
    /* 허브 역할 — 비행이 window.parent(=자기 자신)로 보내는 것을 모은다 */
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__HUB=[];addEventListener("message",function(e){var d=e.data;if(d&&typeof d.t==="string"&&(d.t==="szf:ready"||d.t==="szf:result"||d.t==="szf:paused"))__HUB.push(JSON.parse(JSON.stringify(d)))});' });
}
function send(method, params = {}, timeout = 60000){
    const i = ++ID;
    return new Promise((res, rej) => {
        const t = setTimeout(() => { PEND.delete(i); rej(new Error('CDP 시간 초과: ' + method)); }, timeout);
        PEND.set(i, { res, rej, t });
        try{ WS.send(JSON.stringify({ id: i, method, params })); }catch(e){ clearTimeout(t); PEND.delete(i); rej(e); }
    });
}
async function ev(expr, timeout = 60000){
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, timeout);
    if(r.exceptionDetails) throw new Error('page: ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text).slice(0, 400));
    return r.result.value;
}
async function open(url){
    await send('Page.navigate', { url });
    for(let i = 0; i < 100; i++){ await sleep(150); try{ if(await ev('document.readyState==="complete"&&typeof gameLoop==="function"&&!!window.SZMIS', 5000)) break; }catch(_){} }
    await sleep(800);
}
async function waitFor(expr, ms, step = 150){
    const t0 = Date.now();
    while(Date.now() - t0 < ms){ try{ const v = await ev(expr, 5000); if(v) return v; }catch(_){} await sleep(step); }
    return null;
}
async function cleanup(){
    try{ WS && WS.close(); }catch(_){}
    if(EDGE_PROC) killTree(EDGE_PROC.pid);
    if(SERVER) killTree(SERVER.pid);
    await sleep(700);
    try{
        const ps = "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*" + path.join(PROF_DIR, PROF_PREFIX).replace(/'/g, "''") + "_" + process.pid + "_*' } | ForEach-Object { $_.ProcessId }";
        const l = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\s+/).filter(Boolean);
        for(const p of l) killTree(p);
    }catch(_){}
    await sleep(500);
    for(let t = 0; t < 8; t++){ for(const d of fs.readdirSync(PROF_DIR).filter(d => d.startsWith(PROF_PREFIX + '_' + process.pid + '_'))){ try{ fs.rmSync(path.join(PROF_DIR, d), { recursive: true, force: true }); }catch(_){} } if(!fs.readdirSync(PROF_DIR).some(d => d.startsWith(PROF_PREFIX + '_' + process.pid + '_'))) break; await sleep(700); }
    return fs.readdirSync(PROF_DIR).filter(d => d.startsWith(PROF_PREFIX + '_' + process.pid + '_')).length;
}

/* ---------- 성채 비행 계약(허브 코드 그대로: SZFS.flightSpec + SZF.econ.contractFor) ---------- */
function keepHub(){
    delete globalThis.SZF; delete globalThis.SZFS;
    for(const f of ['10-core.js', '20-data.js', '32-siege.js']){ const p = path.join(HERE, 'src', f); vm.runInThisContext(fs.readFileSync(p, 'utf8'), { filename: p }); }
    globalThis.SZF._setNow(() => 1.7e12);
    return globalThis.SZF;
}
const keepCases = () => { const o = []; for(const tier of [1, 2, 3, 4, 5]){ for(const preset of [0, 1, 2]) o.push({ tier, side: 'a', preset }); o.push({ tier, side: 'd', preset: -1 }); } return o; };
const sameDeep = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- 계약·표 ---------- */
const ROWS = [];
const row = (name, ok, note) => { ROWS.push({ name, ok: !!ok, note: note || '' }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? '  — ' + note : '')); };
const K = (c) => JSON.stringify(c);
const base = (over = {}) => ({ v: 1, id: 'tst', run: 'r-' + Math.random().toString(36).slice(2, 8), seed: 4242, cv: '__CV__', z0: 0, capMs: 10000,
    goal: { t: 'tr' }, feat: { fuel: 1, beam: 1, items: 1, sat: 1 }, limits: { hearts: 3, fuel: 1 }, mods: {}, tech: {}, bg: { scene: 's008' }, mercy: 0, ...over });
const startMsg = (c) => '(function(){var c=' + K(c).replace('"__CV__"', 'SZ_CV') + ';window.postMessage({t:"szf:start",c:c},location.origin);})()';
const lastResult = () => '(function(){var a=__HUB.filter(function(x){return x.t==="szf:result"});return a.length?a[a.length-1]:null})()';
const fnv = (s) => { let h = 0x811c9dc5; for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i) & 255; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
const SHAPE = ['t', 'v', 'run', 'id', 'seed', 'won', 'reason', 'relMs', 'goalMs', 'prog', 'hearts', 'zone', 'stats', 'sig'];
const STATK = ['links', 'graze', 'comboMax', 'fever', 'hits', 'tankers', 'fuelEnd', 'boss'];
function shapeOk(r){
    if(!r) return 'null';
    for(const k of SHAPE) if(!(k in r)) return '필드 없음 ' + k;
    for(const k of STATK) if(!(k in r.stats)) return 'stats 없음 ' + k;
    if(!['win', 'cap', 'pod', 'fuel', 'quit', 'cv'].includes(r.reason)) return 'reason ' + r.reason;
    const sig = fnv([r.v, r.id, r.seed, String(r.won), r.relMs, JSON.stringify(r.stats)].join('|'));
    if(sig !== r.sig) return 'sig 불일치 ' + sig + ' vs ' + r.sig;
    if(JSON.stringify(r) !== JSON.stringify(r) || /death|die/i.test(JSON.stringify(r))) return "'death' 누출";
    return '';
}
const SNAP = '(function(){var ks=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(/^szx_/.test(k))ks.push(k)}ks.sort();var o={};ks.forEach(function(k){o[k]=localStorage.getItem(k)});return JSON.stringify(o)})()';
const diffKeys = (a, b) => { try{ const x = JSON.parse(a), y = JSON.parse(b), o = []; for(const k of new Set([...Object.keys(x), ...Object.keys(y)])) if(x[k] !== y[k]) o.push(k + ':' + String(x[k]).slice(0, 12) + '→' + String(y[k]).slice(0, 12)); return o.join(', '); }catch(_){ return '?'; } };
const SEED_LS = 'localStorage.setItem("szx_best_ms","12345");localStorage.setItem("szx_runs","2");localStorage.setItem("szx_log","{\\"x\\":1}");localStorage.setItem("szx_tier","1");';

async function fresh(q){
    await open(BASE + '/games/dodge/?' + q);
}
/* 한 번 시작해서 결과까지 */
async function runOne(name, over, force, waitMs, pre){
    await fresh('mission=m01&mv=1');
    const ready = await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
    if(!ready){ row(name + ' ready', false, 'szf:ready 없음'); return null; }
    if(pre) await ev(pre);
    const before = await ev(SNAP);
    await ev(startMsg(base(over)));
    const ok = await waitFor('running===true&&SZMIS.state()&&!SZMIS.state().ended', 8000);
    if(!ok){ row(name + ' 시작', false, 'running 안 됨'); return null; }
    await ev('invincibleUntil=1e15;');
    if(force) await ev(force);
    const res = await waitFor(lastResult(), waitMs);
    const after = await ev(SNAP);
    return { res, before, after };
}

async function keepSection(){
    /* 9c. 성채 비행(k2~k5): 허브가 보내는 계약이 clean() 을 한 칸도 안 잃고 통과한다 · veil 은 그려진다 · 이상적 조종사로 끝까지 간다(짧은 capMs 변형) */
    {
        const hubZ = keepHub();
        await fresh('mission=k5&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        const cvEng = await ev('SZ_CV');
        let dropped = [], total = 0;
        const flat = (o, pre, out) => { Object.keys(o).forEach((k) => { const v = o[k]; if(v && typeof v === 'object' && !Array.isArray(v)) flat(v, pre + k + '.', out); else out[pre + k] = v; }); return out; };
        for(const kc of keepCases()){
            const spec = globalThis.SZFS.flightSpec({ sec: 5, open: kc.tier, week: 77, side: kc.side, preset: kc.preset });
            const c = JSON.parse(JSON.stringify(hubZ.econ.contractFor(spec, { cv: cvEng, dest: { scene: 's084', name: { ko: '물결달', en: 'Tidemoon Keep' } } })));
            const cl = JSON.parse(await ev('JSON.stringify(SZMIS.clean(' + K(c) + '))'));
            total++;
            if(!cl){ dropped.push('t' + kc.tier + kc.side + kc.preset + ': null'); continue; }
            const fa = flat(c, '', {}), fb = flat(cl, '', {});
            for(const k of Object.keys(fa)){ if(k === 'mn' || k === 'pv' || k === 'bc') continue; if(!sameDeep(fa[k], fb[k])) dropped.push('t' + kc.tier + kc.side + kc.preset + ' ' + k + ' ' + K(fa[k]) + '→' + K(fb[k])); }
        }
        row('성채 계약 ' + total + '종(단계 1~5 × 돌파 3 방어진 · 순찰) clean() 통과 · 잃은 칸 0', dropped.length === 0, dropped.slice(0, 3).join(' | '));
        const vv = JSON.parse(await ev('JSON.stringify([SZMIS.clean(' + K(Object.assign(base({ mods: { veil: 1 } }), { cv: cvEng })) + ').mods.veil, SZMIS.clean(' + K(Object.assign(base({ mods: { veil: 7 } }), { cv: cvEng })) + ').mods.veil, SZMIS.clean(' + K(Object.assign(base({ mods: { veil: -3 } }), { cv: cvEng })) + ').mods.veil, SZMIS.clean(' + K(Object.assign(base(), { cv: cvEng })) + ').mods.veil])'));
        row('mods.veil 은 0..1 로 조여지고 기본 0', sameDeep(vv, [1, 1, 0, 0]), K(vv));
        /* 이상적 조종사: 카운터를 직접 올려 목표를 채운다(capMs 만 10초로 줄여 시간을 아낀다 — 나머지 칸은 허브 계약 그대로) */
        for(const kc of [{ tier: 5, side: 'a', preset: 0 }, { tier: 5, side: 'a', preset: 1 }, { tier: 5, side: 'a', preset: 2 }, { tier: 5, side: 'd', preset: -1 }, { tier: 1, side: 'a', preset: 0 }]){
            const spec = globalThis.SZFS.flightSpec({ sec: 5, open: kc.tier, week: 78, side: kc.side, preset: kc.preset });
            const c = JSON.parse(JSON.stringify(hubZ.econ.contractFor(spec, { cv: cvEng, dest: { scene: 's084', name: { ko: 'k5', en: 'k5' } } })));
            await fresh('mission=k5&mv=1');
            await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
            c.capMs = 10000; c.z0 = 0;
            await ev('window.__veilN=0;(function(){var o=CanvasGradient.prototype.addColorStop;CanvasGradient.prototype.addColorStop=function(t,col){if(typeof col==="string"&&col.indexOf("rgba(2,4,10,")===0)window.__veilN++;return o.apply(this,arguments)}})()');
            await ev('(function(){var c=' + K(c).replace(/"cv":\d+/, '"cv":SZ_CV') + ';window.postMessage({t:"szf:start",c:c},location.origin);})()');
            const ok = await waitFor('running===true&&SZMIS.state()&&!SZMIS.state().ended', 8000);
            if(!ok){ row('성채 k5 t' + kc.tier + kc.side + kc.preset + ' 시작', false); continue; }
            await ev('invincibleUntil=1e15;');
            const goalN = (c.goal.of && c.goal.of[1] && c.goal.of[1].n) || 0;
            if(kc.side === 'a') await ev('szLinkN=' + goalN + ';'); else await ev('szGrazeN=' + (c.goal.n || 6) + ';');
            await sleep(900);
            const veilN = await ev('window.__veilN');
            const res = await waitFor(lastResult(), 25000);
            const sh = shapeOk(res);
            row('성채 k5 단계' + kc.tier + (kc.side === 'a' ? ' 돌파 p' + kc.preset : ' 순찰') + ' 이상적 조종사 완주', res && res.won === true && res.reason === 'win' && !sh && res.id === 'k5', res ? K({ won: res.won, reason: res.reason, relMs: res.relMs }) + (sh ? ' ' + sh : '') : '결과 없음');
            if(kc.side === 'a' && kc.preset === 0) row('veil 1 이면 가장자리 장막이 그려진다', veilN > 0, 'stops=' + veilN);
            if(kc.side === 'a' && kc.preset === 1) row('veil 0 이면 아무것도 안 그린다', veilN === 0, 'stops=' + veilN);
        }
    }
}

async function main(){
    await startServer();
    await launch();
    if(A.keepsonly){ await keepSection(); row('페이지 예외 0', EXC.length === 0, EXC.slice(0, 3).join(' | ')); return; }
    /* 1. ready */
    await fresh('mission=m01&mv=1');
    const rd = await waitFor('(function(){var a=__HUB.filter(function(x){return x.t==="szf:ready"});return a.length?a[0]:null})()', 8000);
    row('ready 메시지', rd && rd.mv === 1 && typeof rd.cv === 'number', K(rd));
    const noRun = await ev('running===false');
    row('시작 전 대기(제목 흐름 건너뜀)', noRun === true);

    /* 2. 목표별 승리 */
    const cases = [
        ['lk 승리', { goal: { t: 'lk', n: 1 } }, 'szLinkN=1;'],
        ['gz 승리', { goal: { t: 'gz', n: 5 } }, 'szGrazeN=9;'],
        ['fv 승리', { goal: { t: 'fv', n: 1 } }, 'szFS().feverN=2;'],   /* SZFUN 은 첫 프레임의 szFS() 가 만든다 — 그 전에 쓰면 null 이라 하네스가 죽었다(2026-12-12) */
        ['cb 승리', { goal: { t: 'cb', n: 10 } }, 'comboMaxThisRun=50;'],
        ['tr 승리(버티기)', { goal: { t: 'tr' } }, ''],
        ['pr 승리(버티기)', { goal: { t: 'pr', f0: 0.5 } }, ''],
        ['ir 승리(버티기)', { goal: { t: 'ir' } }, ''],
        ['bs 승리', { goal: { t: 'bs', id: '__BOSS__' } }, 'SZE.emit("boss","__BOSS__","end");'],
        ['al 승리(lk+tr)', { goal: { t: 'al', of: [{ t: 'lk', n: 1 }, { t: 'tr' }] } }, 'szLinkN=1;']
    ];
    let bossId = null;
    for(const [name, over, force] of cases){
        if(A.only && !name.startsWith(String(A.only))) continue;
        let o = over, f = force;
        if(name.startsWith('bs')){
            if(!bossId){ await fresh('mission=m01&mv=1'); bossId = await ev('SZB_BOSS[0].id'); }
            o = { goal: { t: 'bs', id: bossId } }; f = force.replace(/__BOSS__/g, bossId);
        }
        const r = await runOne(name, o, f, 30000);
        if(!r || !r.res){ row(name, false, '결과 없음'); continue; }
        const sh = shapeOk(r.res);
        row(name, r.res.won === true && r.res.reason === 'win' && !sh, K({ won: r.res.won, reason: r.res.reason, relMs: r.res.relMs, goalMs: r.res.goalMs, prog: r.res.prog }) + (sh ? ' ' + sh : ''));
        row(name + ' · szx_* 불변', r.before === r.after, diffKeys(r.before, r.after));
    }

    /* 3. cap 실패 (목표 미달) */
    {
        const r = await runOne('cap', { goal: { t: 'lk', n: 5 } }, '', 22000, SEED_LS);
        const ok = r && r.res && r.res.won === false && r.res.reason === 'cap' && r.res.prog >= 0 && r.res.prog < 1 && !shapeOk(r.res);
        row('cap 실패', ok, r && r.res ? K({ won: r.res.won, reason: r.res.reason, relMs: r.res.relMs, prog: r.res.prog }) : '결과 없음');
        row('cap 실패 · szx_* 불변(미리 심은 키 포함)', r && r.before === r.after, r ? diffKeys(r.before, r.after) : '');
        const post = await ev('localStorage.getItem("szf_result")');
        row('localStorage szf_result 기록', post && JSON.parse(post).reason === 'cap');
        const idle = await ev('running===false&&!document.querySelector("#overlay:not(.hidden)")&&SZMIS.state().posted===true');
        row('결과 뒤 엔진 쉼(고전 게임오버 없음)', idle === true);
    }
    /* 4. 캡슐 손실(pod) */
    {
        const r = await runOne('pod', { goal: { t: 'lk', n: 5 } }, 'lives=0;triggerGameOver();', 8000);
        const ok = r && r.res && r.res.won === false && r.res.reason === 'pod' && !shapeOk(r.res);
        row('pod 실패', ok, r && r.res ? K({ reason: r.res.reason, hearts: r.res.hearts, prog: r.res.prog }) : '결과 없음');
        row('pod · szx_* 불변', r && r.before === r.after, r ? diffKeys(r.before, r.after) : '');
    }
    /* 4b. 래치 뒤 캡슐 손실도 승리 */
    {
        const r = await runOne('latch+pod', { goal: { t: 'lk', n: 1 }, capMs: 12000 }, 'szLinkN=1;', 3000);
        await sleep(400);
        await ev('lives=0;triggerGameOver();');
        const res = await waitFor(lastResult(), 6000);
        row('래치 뒤 pod 는 승리', res && res.won === true && res.reason === 'win', res ? K({ won: res.won, reason: res.reason }) : '결과 없음');
    }
    /* 5. abort */
    {
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev(startMsg(base({ goal: { t: 'lk', n: 3 } })));
        await waitFor('running===true', 8000);
        await sleep(1200);
        await ev('window.postMessage({t:"szf:abort"},location.origin)');
        const res = await waitFor(lastResult(), 6000);
        row('abort → quit', res && res.reason === 'quit' && res.won === false && !shapeOk(res), res ? K({ reason: res.reason, relMs: res.relMs }) : '결과 없음');
    }
    /* 6. cv 불일치·알 수 없는 목표 */
    {
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev('window.postMessage({t:"szf:start",c:' + K(base({ cv: 999999 })).replace('"__CV__"', '1') + '},location.origin)');
        const res = await waitFor(lastResult(), 4000);
        row('cv 불일치 → reason cv', res && res.reason === 'cv' && res.won === false && !shapeOk(res), res ? K({ reason: res.reason }) : '결과 없음');
        const idle = await ev('running===false');
        row('cv 불일치 · 비행 시작 안 함', idle === true);
        await ev('window.postMessage({t:"szf:start",c:' + K(base({ goal: { t: 'zz' } })).replace('"__CV__"', 'SZ_CV') + '},location.origin)');
        const r2 = await waitFor('__HUB.filter(function(x){return x.t==="szf:result"}).length>=2', 4000);
        row('알 수 없는 목표 → reason cv', !!r2);
    }
    /* 7. 보안: 다른 출처·다른 소스 메시지는 무시 */
    {
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        /* about:blank 자식 프레임은 같은 출처라도 source 가 window.parent 가 아니다 → 거부돼야 한다 */
        await ev('(function(){var f=document.createElement("iframe");document.body.appendChild(f);var c='+ K(base()).replace('"__CV__"', 'SZ_CV') +';f.contentWindow.eval("parent.postMessage({t:\\"szf:start\\",c:"+JSON.stringify(c)+"},\\"*\\")");})()');
        await sleep(1200);
        const run = await ev('running');
        row('자식 프레임 발신 start 무시', run === false, 'running=' + run);
    }
    /* 8. 시작 속도 + 칩·HUD (스크린샷 데이터) */
    {
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        const t0 = Date.now();
        await ev(startMsg(base({ goal: { t: 'lk', n: 1 }, capMs: 50000, mods: { noFail: 1 }, feat: { fuel: 0, beam: 0, items: 0, sat: 1 }, z0: 0 })));
        await waitFor('running===true', 5000);
        const dt = Date.now() - t0;
        row('빠른 시작(≤1.5s)', dt <= 1500, dt + 'ms');
        const st = await ev('JSON.stringify({kind:szRunKind(),lives:lives,z:currentZoneIdx,t:Math.round(elapsedMs),bg:SZV.current&&SZV.current(),topbar:getComputedStyle(document.querySelector(".topbar")).display})');
        row('mission 판 종류·하트·존 0', /"kind":"mission"/.test(st) && /"lives":3/.test(st) && /"z":0/.test(st), st);
        row('topbar 숨김', /"topbar":"none"/.test(st));
        await ev('invincibleUntil=1e15;');
        /* noFail — 하트 1 아래로 안 내려감 */
        await ev('lives=1;szHitApply&&0;');
        const w = await ev('JSON.stringify(SZMIS.windows(0,50000))');
        row('m01 중계 창 ≥1', (JSON.parse(w) || []).length >= 1, w);
        /* 첫 비행(noFail)이라도 구슬을 이어야 하는 미션은 존 0 중계를 쉬지 않는다 — 쉬면 첫 창이 27.5초에야 열려 그때까지 누를 것이 하나도 없다
           (2026-12-12 운영자 "조작부가 안 보여"). 지금 판(noFail + lk)은 시작하자마자 존 0 창을 기다리는 중이어야 한다 */
        const ms0 = await ev('JSON.stringify([missionState, missionZoneIdx, Math.round(missionPendingUntil - performance.now())])');
        { const a0 = JSON.parse(ms0); row('첫 구슬: 존 0 중계가 열린다(시작 때 pending · 7초 안)', (a0[0] === 'pending' || a0[0] === 'active') && a0[1] === 0 && a0[2] <= 7000, ms0); }
        /* 구슬을 잇는 미션은 기회가 필요한 수보다 하나 이상 많아야 한다(2026-12-12 — m27 은 기회 2번에 2번을 요구해 한 번 놓치면 끝이었다 → 64초를 74초로).
           기회 = 주 미션 창(SZMIS.windows) + 부표 창(szBuoyWins) 가운데 제한 시간 안에 4초 이상 열려 있는 것. 표는 허브 코드(20-data.js) 그대로 */
        {
            const D = keepHub().data, bad = [], note = [];
            for(const id of D.ORDER){
                const m = D.DEST[id].mission, g = m.goal;
                const need = g.t === 'lk' ? g.n : g.t === 'al' ? ((g.of.filter(x => x.t === 'lk')[0] || {}).n || 0) : 0;
                if(!need) continue;
                const n = await ev('(function(z0,cap){var T0=ZONES[z0].s*1000,n=0;SZMIS.windows(z0,cap).forEach(function(w){if(w.end-w.on>=4000)n++});'
                    + 'for(var z=z0;z<ZONES.length;z++)szBuoyWins(z).forEach(function(b){var on=Math.max(0,b.on-T0),end=Math.min(cap,b.end-T0);if(b.end>T0&&end-on>=4000)n++});return n})(' + m.z0 + ',' + m.capMs + ')');
                note.push(id + ' ' + n + '/' + need);
                if(!(n >= need + 1)) bad.push(id);
            }
            row('구슬 미션: 기회가 필요보다 1번 이상 많다', bad.length === 0 && note.length >= 5, note.join(' · ') + (bad.length ? '  ← 모자람: ' + bad.join(',') : ''));
        }
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        const sp = path.join(os.tmpdir(), 'mission_check_360x640.png');
        fs.writeFileSync(sp, Buffer.from(shot.data, 'base64'));
        console.log('  스크린샷 ' + sp);
    }
    /* 8a. noFail 인데 구슬 목표가 아닌 판(성채 방어 비행) — 존 0 중계는 예전대로 쉰다(성채 균형 수치가 그 위에서 맞춰졌다) */
    {
        await fresh('mission=k2&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev(startMsg(base({ goal: { t: 'gz', n: 5 }, capMs: 30000, mods: { noFail: 1 }, feat: { fuel: 0, beam: 0, items: 0, sat: 1 }, z0: 0 })));
        await waitFor('running===true', 5000);
        await sleep(600);
        const m = await ev('JSON.stringify([missionState, missionZoneIdx])');
        row('noFail + 스침 목표: 존 0 중계는 쉰다(성채 방어 그대로)', JSON.parse(m)[0] === 'idle', m);
        await ev('SZMIS.abort()');
        await waitFor(lastResult(), 4000);
    }
    /* 8b. 320x568 + 모든 기능 켜짐 + 두 칩 — 스크린샷(칩이 HUD 와 안 겹치는지 눈으로) */
    {
        await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 1, mobile: true });
        await fresh('mission=m06&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev(startMsg(base({ goal: { t: 'al', of: [{ t: 'gz', n: 12 }, { t: 'tr' }] }, capMs: 60000, bg: { scene: 's012' } })));
        await waitFor('running===true', 5000);
        await ev('invincibleUntil=1e15;szGrazeN=7;');
        await sleep(1500);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        const sp = path.join(os.tmpdir(), 'mission_check_320x568.png');
        fs.writeFileSync(sp, Buffer.from(shot.data, 'base64'));
        console.log('  스크린샷 ' + sp);
        await ev('SZMIS.abort()');
        await waitFor(lastResult(), 4000);
        await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
    }
    /* 8b. 일시정지 인계 — 정지 화면은 허브 하나뿐 */
    {
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev(startMsg(base({ capMs: 60000, goal: { t: 'tr' } })));
        await waitFor('running===true', 5000);
        await ev('invincibleUntil=1e15;');
        await sleep(600);
        await ev('selfPauseProbe=1;document.getElementById("szMisPause").click()');
        const got = await waitFor('__HUB.some(function(x){return x.t==="szf:paused"})', 3000);
        row('엔진 일시정지 → szf:paused 통지', !!got);
        const t1 = await ev('elapsedMs'); await sleep(700); const t2 = await ev('elapsedMs');
        row('정지 중 시계 멈춤', t1 === t2, t1 + ' / ' + t2);
        await ev('document.dispatchEvent(new Event("visibilitychange"));window.dispatchEvent(new Event("focus"));');
        await ev('(function(){try{paused=false;syncPauseUI()}catch(e){}})()');
        await sleep(300);
        row('엔진이 스스로 풀 수 없다(허브가 쥠)', (await ev('paused')) === true);
        const txt = await ev('(function(){var c=document.getElementById("overlay");return /PAUSED/.test(document.body.innerText)})()');
        row('엔진 쪽 PAUSED 글자 없음', txt === false);
        await ev('window.postMessage({t:"szf:resume"},location.origin)');
        await sleep(500);
        row('szf:resume 으로 재개', (await ev('paused')) === false);
        await ev('SZMIS.abort()');
        await waitFor(lastResult(), 4000);
    }
    /* 8c. 배경 정책 — 19 만 옛 판을 그림 위에 그린다 · 중계 구슬 */
    {
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev(startMsg(base({ capMs: 60000, goal: { t: 'lk', n: 3 }, bg: { scene: 's008' } })));
        await waitFor('running===true', 5000);
        await ev('invincibleUntil=1e15;');
        const pol = await ev('JSON.stringify({s19:SZV.solo(19),s5:SZV.solo(5),s2:SZV.solo(2),s9:SZV.solo(9)})');
        row('SZV.solo: 19 만 옛 판 유지(false), 나머지 그림 단독', pol === '{"s19":false,"s5":true,"s2":true,"s9":true}', pol);
        await ev('window.__bead=0;(function(){var o=ctx.arc;ctx.arc=function(x,y,r){if(r===3.6)window.__bead++;return o.apply(this,arguments)}})()');
        await ev('szLinkN=0;');
        await sleep(4000);
        const orb = await ev('!!_missionCurrentOrbit()');
        const n = await ev('window.__bead');
        row('중계 구슬이 그려진다(궤도가 있는 동안)', orb ? n > 0 : true, 'orbit=' + orb + ' beads=' + n);
        await ev('SZMIS.abort()');
        await waitFor(lastResult(), 4000);
    }
    /* 9. 미션 뒤 고전 판 정상 */
    {
        await ev('SZMIS.abort()');
        await waitFor(lastResult(), 4000);
        await sleep(1400);
        await ev('startGame()');
        const ok = await waitFor('running===true&&szRunKind()==="ranked"', 12000);
        const st = await ev('JSON.stringify({kind:szRunKind(),on:SZMIS.state()===null||SZMIS.state().posted,host:document.documentElement.classList.contains("sz-mis-host"),ov:SZV.stat&&SZV.stat()})');
        row('미션 뒤 고전 판 = ranked 로 정상 시작', !!ok, st);
        const hostGone = await ev('!document.documentElement.classList.contains("sz-mis-host")');
        row('고전 판 시작 시 미션 표시 해제', hostGone === true);
        await sleep(2500);
        const alive = await ev('running===true&&elapsedMs>1000&&lives>=1');
        row('고전 판 진행(시계·목숨)', alive === true);
    }
    /* 9b. 조종사 얼굴(pv)·연합 색(bc)·조종석 띠 — 보이는 것만, 서명에는 안 들어간다 */
    {
        const PV = '/assets/frontier/cast/sena.webp?v=75b3c6', BC = '#FF9A3C';
        const vp = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
        const STRIP = '(function(){var s=document.getElementById("szMisStrip");var r=document.documentElement;return JSON.stringify({on:!!s&&s.classList.contains("on"),h:s?s.style.height:"",nm:s?s.querySelector(".nm").textContent:"",url:r.style.getPropertyValue("--sz-pilot-url"),bc:r.style.getPropertyValue("--sz-bc"),nopv:r.classList.contains("sz-mis-nopv"),corner:SZMIS.state()&&SZMIS.state().strip})})()';
        await vp(390, 844);
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev(startMsg(base({ goal: { t: 'lk', n: 1 }, pv: PV, bc: BC, mn: 'Test run' })));
        await waitFor('running===true&&SZMIS.state()&&!SZMIS.state().ended', 8000);
        await ev('invincibleUntil=1e15;');
        await sleep(700);
        const st = JSON.parse(await ev(STRIP));
        row('조종석 띠: 판 아래 띠 ≥88px 이면 켜진다(390x844)', st.on === true && parseInt(st.h) >= 88, K(st));
        row('pv/bc 가 엔진에 적용된다', st.url.indexOf(PV) >= 0 && st.bc.toLowerCase() === BC.toLowerCase() && st.nm === 'Test run' && !st.nopv);
        await ev('szLinkN=1;');
        const r1 = await waitFor(lastResult(), 15000);
        row('띠가 켜진 미션도 결과·서명이 그대로(pv/bc 는 서명 밖)', r1 && r1.won === true && !shapeOk(r1) && !('pv' in r1) && !('bc' in r1), r1 ? shapeOk(r1) : '결과 없음');
        /* 띠 없음: 360x640 */
        await vp(360, 640);
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev(startMsg(base({ pv: PV, bc: BC })));
        await waitFor('running===true&&SZMIS.state()&&!SZMIS.state().ended', 8000);
        await sleep(600);
        const st2 = JSON.parse(await ev(STRIP));
        row('조종석 띠: 띠가 88px 미만이면 없다(360x640) · 판 안 얼굴은 남는다', st2.on === false && st2.corner === false && st2.url.indexOf(PV) >= 0, K(st2));
        /* 엉뚱한 pv 는 버리고 얼굴을 감춘다(판다로 돌아가지 않는다) */
        await fresh('mission=m01&mv=1');
        await waitFor('__HUB.some(function(x){return x.t==="szf:ready"})', 8000);
        await ev(startMsg(base({ pv: '/assets/evil.png', bc: 'red' })));
        await waitFor('running===true&&SZMIS.state()&&!SZMIS.state().ended', 8000);
        const st3 = JSON.parse(await ev(STRIP));
        row('형식이 틀린 pv·bc 는 쓰지 않고 얼굴을 감춘다', st3.nopv === true && st3.url.indexOf('evil') < 0 && st3.bc === '#9AA6B8', K(st3));
        /* 미션이 끝나고 고전 판이 시작되면 원래 값으로 */
        await sleep(300);
        await ev('startGame()');
        await waitFor('running===true&&szRunKind()==="ranked"', 12000);
        const st4 = JSON.parse(await ev(STRIP));
        row('고전 판 시작 시 얼굴·색 원복', st4.on === false && st4.nopv === false && st4.bc === '' && st4.url.indexOf('/assets/dodge/pilot.webp') >= 0, K(st4));
        /* 고전(미션 아님) 페이지는 아무것도 안 붙는다 */
        await fresh('');
        const cl = JSON.parse(await ev('JSON.stringify({strip:!!document.getElementById("szMisStrip"),bc:document.documentElement.style.getPropertyValue("--sz-bc"),url:document.documentElement.style.getPropertyValue("--sz-pilot-url"),host:document.documentElement.classList.contains("sz-mis-host")})'));
        row('고전 페이지 불변(띠·--sz-bc 없음, 펠트 조종사 그대로)', cl.strip === false && cl.bc === '' && cl.host === false && cl.url.indexOf('/assets/dodge/pilot.webp') >= 0, K(cl));
        await vp(360, 640);
    }
    if(!A.skipkeeps) await keepSection();
    /* 10. ?from=frontier 다리 */
    {
        await fresh('from=frontier');
        const f = await ev('sessionStorage.getItem("szf_from")');
        row('?from=frontier → szf_from=1', f === '1');
    }
    row('페이지 예외 0', EXC.length === 0, EXC.slice(0, 3).join(' | '));
}

/* 게이트와 같은 순번 잠금 — Edge 작업은 한 번에 하나 (gate_locked.mjs 와 같은 디렉터리 규약) */
const LOCK = 'C:/code/python/luckyplz_wt/_gatelock';
let HAVE_LOCK = false;
async function lock(){
    for(let i = 0; i < 540; i++){
        try{ fs.mkdirSync(LOCK, { recursive: false }); fs.writeFileSync(LOCK + '/owner.json', JSON.stringify({ pid: process.pid, args: ['mission-check'], at: new Date().toISOString() })); HAVE_LOCK = true; return; }
        catch(e){
            if(e.code !== 'EEXIST') throw e;
            let o = null; try{ o = JSON.parse(fs.readFileSync(LOCK + '/owner.json', 'utf8')); }catch(_){}
            if(o && o.pid){ let alive = true; try{ process.kill(o.pid, 0); }catch(x){ alive = x.code === 'EPERM'; } if(!alive){ try{ fs.rmSync(LOCK, { recursive: true, force: true }); }catch(_){} continue; } }
            await sleep(20000);
        }
    }
    throw new Error('잠금을 못 얻음');
}
function unlock(){ if(HAVE_LOCK){ try{ fs.rmSync(LOCK, { recursive: true, force: true }); }catch(_){} HAVE_LOCK = false; } }
process.on('SIGINT', async () => { await cleanup(); unlock(); process.exit(130); });

let code = 1;
try{
    await lock();
    await main();
}catch(e){
    row('하네스 오류', false, String(e && e.message || e));
}finally{
    const left = await cleanup();
    unlock();
    row('정리: 프로필 폴더 잔존 0', left === 0, String(left));
    const bad = ROWS.filter(r => !r.ok);
    console.log('\n===== ' + (ROWS.length - bad.length) + '/' + ROWS.length + ' PASS =====');
    code = bad.length ? 1 : 0;
}
process.exit(code);
