/* 처음 온 사람처럼 화면만 보고 놀게 하는 조종기(브라우저 쪽) — 쓰는 법은 README.md */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = process.env.FP_ROOT || 'C:/code/python/luckyplz_art/firstplay';
const KEYS = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32, Enter: 13, Escape: 27, ShiftLeft: 16, Tab: 9, Backspace: 8 };
const keyOf = k => { if (/^Digit\d$|^Key[A-Z]$/.test(k)) k = k.slice(-1).toLowerCase(); if (k === 'Shift') k = 'ShiftLeft'; if (k === 'Esc') k = 'Escape'; if (KEYS[k]) return { key: k === 'Space' ? ' ' : k === 'ShiftLeft' ? 'Shift' : k, code: k, vk: KEYS[k], text: k === 'Space' ? ' ' : k === 'Enter' ? '\r' : undefined };
  const u = k.toUpperCase(); return { key: k.length === 1 ? k.toLowerCase() : k, code: /^[A-Z]$/.test(u) ? 'Key' + u : /^\d$/.test(k) ? 'Digit' + k : k, vk: u.charCodeAt(0), text: k.length === 1 ? k.toLowerCase() : undefined }; };
export default async function (p, E) {
  if (!/^[a-z0-9][a-z0-9_-]{0,40}$/i.test(E.WHO || '')) throw new Error('이름이 이상하다: ' + E.WHO);
  const D = path.join(ROOT, E.WHO).replace(/\\/g, '/') + '/', [w, h] = (E.VP || '390x844').split('x').map(Number), PC = E.PC ? E.PC === '1' : w >= 1000, DPR = +(E.DPR || (PC ? 1 : 2)), FREEZE = E.FREEZE !== '0';
  fs.mkdirSync(D, { recursive: true });
  for (const f of fs.readdirSync(D)) if (/^(\d+|_raw)\.png$|^(cmd|done|tmp)_\d+(\.json|\.txt)?$|^(log\.jsonl|notes\.txt|errors\.txt|closed\.txt)$/.test(f)) fs.rmSync(D + f, { force: true });   /* 앞 기록만 하나씩 지운다 */
  const py = spawn('python', ['-u', path.join(HERE, 'compose.py')], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  let waiters = []; py.stdout.on('data', b => String(b).split('\n').filter(Boolean).forEach(l => { const f = waiters.shift(); if (f) f(l.trim()); }));
  const compose = j => new Promise(r => { waiters.push(r); py.stdin.write(JSON.stringify(j) + '\n'); });
  await p.cdp('Network.enable', {});
  await p.cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*googletagmanager*', '*google-analytics*', '*googlesyndication*', '*doubleclick*', '*/api/p*'] });   /* 운영 서버·통계에는 아무것도 보내지 않는다 */
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(HERE, 'clock.js'), 'utf8') });
  if (!PC) await p.cdp('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', acceptLanguage: E.L === 'en' ? 'en-US,en' : 'ko-KR,ko,en-US,en' });
  let dialog = null, bad = 0; p.on('Page.javascriptDialogOpening', e => { dialog = e; });
  let save = {}; if (E.SAVE) save = JSON.parse(E.SAVE);
  await p.open(E.URL, { w, h, dpr: DPR, mobile: !PC, settle: +(E.SETTLE || 1500), clear: true, storage: { lp_stat_me: '1', ...(E.L ? { luckyplz_lang: E.L } : {}), ...save } });
  const freeze = async () => { if (FREEZE) { await p.eval('window.__fp&&__fp.freeze()'); } };
  await freeze();
  let game = 0, held = new Map(), strip = [];
  const snap = async (fmt, q) => (await p.cdp('Page.captureScreenshot', { format: fmt, ...(q ? { quality: q } : {}) })).data;
  const step = async ms => { if (ms <= 0 || dialog) return; game += ms; if (FREEZE) { for (let left = ms; left > 0 && !dialog; left -= 500) await Promise.race([p.eval('window.__fp?__fp.step(' + Math.min(500, left) + '):0').catch(() => {}), new Promise(r => { const k = setInterval(() => { if (dialog) { clearInterval(k); r(); } }, 50); setTimeout(() => clearInterval(k), 29000); })]); } else await p.sleep(ms); };
  /* 시간을 흘리며 중간 화면을 남긴다: 짧으면 2장, 길면 6장 */
  const flow = async (ms, k) => { k = k == null ? (ms <= 90 ? 0 : ms <= 350 ? 2 : ms <= 1600 ? 4 : 6) : k; for (let i = 0; i < k; i++) { await step(ms / (k + 1)); if (dialog) return; strip.push([game, await snap('jpeg', 60)]); } await step(ms / (k + 1)); };
  const out = async n => {
    if (dialog) return D + (n - 1) + '.png';
    const raw = D + '_raw.png'; fs.writeFileSync(raw, Buffer.from(await snap('png'), 'base64'));
    const r = await compose({ main: raw, frames: strip.slice(-8).map(([t, b]) => [(game - t) / 1000, b]), out: D + n + '.png', w, h }); if (r !== 'ok') console.log('compose', r);
    return D + n + '.png';
  };
  const pt = async type => p.cdp('Input.dispatchTouchEvent', { type, touchPoints: [...held.entries()].map(([id, q]) => ({ x: q[0], y: q[1], id })) });
  const down = async (id, x, y) => { if (PC) { await p.mouse(x, y); await p.mouse(x, y, 'mousePressed'); held.set(id, [x, y]); } else { held.set(id, [x, y]); await pt('touchStart'); } };
  const mv = async (id, x, y) => { held.set(id, [x, y]); if (PC) await p.mouse(x, y, 'mouseMoved', true); else await pt('touchMove'); };
  const up = async id => { const q = held.get(id); held.delete(id); if (!q) return; if (PC) await p.mouse(q[0], q[1], 'mouseReleased'); else await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: q[0], y: q[1], id }] }); };   /* 뗀 손가락의 점을 넣어야 그 손가락만 떨어진다 */
  const kd = async k => { const q = keyOf(k); await p.cdp('Input.dispatchKeyEvent', { type: q.text ? 'keyDown' : 'rawKeyDown', key: q.key, code: q.code, windowsVirtualKeyCode: q.vk, nativeVirtualKeyCode: q.vk, ...(q.text ? { text: q.text } : {}) }); };
  const ku = async k => { const q = keyOf(k); await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: q.key, code: q.code, windowsVirtualKeyCode: q.vk, nativeVirtualKeyCode: q.vk }); };
  const say = (n, file, extra) => { const er = (p.errors || []).length; const s = file + '   (놀이 시간 ' + (game / 1000).toFixed(1) + '초' + (er > bad ? ' · 페이지 오류 ' + (er - bad) + '건' : '') + ')' + (extra ? '\n' + extra : '') + (dialog ? '\n확인 창이 떴습니다: "' + dialog.message + '" → do.mjs … ok 또는 no' : ''); bad = er; return s; };
  await out(0); fs.writeFileSync(D + 'done_0.txt', say(0, D + '0.png'));
  const t0 = Date.now(); let n = 1, idle = Date.now(), why = '정해진 시간이 다 됐습니다';
  while (Date.now() - t0 < +(E.LIFE || 2400) * 1000) {
    if (Date.now() - idle > +(E.IDLE || 600) * 1000) { why = '오래 손길이 없었습니다'; break; }
    const f = D + 'cmd_' + n + '.json'; if (!fs.existsSync(f)) { await p.sleep(40); continue; }
    let c; try { c = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { await p.sleep(60); continue; }
    idle = Date.now(); strip = []; let extra = '';
    if (c.op === 'quit') { fs.writeFileSync(D + 'done_' + n + '.txt', '닫았습니다'); why = '스스로 닫음'; break; }
    try {
      if (c.op === 'ok' || c.op === 'no') { if (dialog) { dialog = null; await p.cdp('Page.handleJavaScriptDialog', { accept: c.op === 'ok' }); await flow(500); } else extra = '떠 있는 확인 창이 없습니다'; }
      else if (dialog) extra = '먼저 확인 창에 답하세요';
      else if (c.op === 'tap') { for (let i = 0; i < c.pts.length; i++) { const [x, y] = c.pts[i]; await down(1, x, y); await step(50); await up(1); if (i < c.pts.length - 1) { await step(330); if (c.pts.length <= 6) strip.push([game, await snap('jpeg', 60)]); } } await flow(c.pts.length > 1 ? 450 : 600, 2); }
      else if (c.op === 'dtap') { const [x, y] = c.pts[0]; for (let i = 0; i < 2; i++) { await down(1, x, y); await step(40); await up(1); await step(90); } await flow(500, 2); }
      else if (c.op === 'hold') { let id = 1; for (const q of c.pts.slice(0, PC ? 1 : 4)) await down(id++, q[0], q[1]); await flow(c.ms); while (--id) await up(id); await step(34); }
      else if (c.op === 'drag') {
        const P = c.pts, len = P.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - P[i][0], q[1] - P[i][1]), 0), ms = c.ms || Math.max(180, Math.min(1400, len * 1.6)); await down(1, P[0][0], P[0][1]); await step(50);
        for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = ms * L / (len || 1), k = Math.max(2, Math.round(t / 24)); for (let j = 1; j <= k; j++) { await mv(1, Math.round(a[0] + (b[0] - a[0]) * j / k), Math.round(a[1] + (b[1] - a[1]) * j / k)); await step(t / k); } if (P.length < 7) strip.push([game, await snap('jpeg', 60)]); }
        await step(50); await up(1); await flow(500, 2);
      }
      else if (c.op === 'fingers' || c.op === 'keys') {   /* "0 down A 60,580; 0 down B 300,580; 500 up A; 900 up B" · "0 down ArrowLeft; 400 up ArrowLeft" */
        const ev = c.line.split(/[;|]/).map(s => s.trim()).filter(Boolean).map(s => { const m = s.split(/\s+/); return { t: +m[0], act: m[1], id: m[2], q: m[3] ? m[3].split(',').map(Number) : null }; }).sort((a, b) => a.t - b.t);
        if (!ev.length || ev.some(e => isNaN(e.t) || !/^(down|move|up)$/.test(e.act) || !e.id)) throw new Error('쓰는 법: "0 down A 60,580; 500 up A"'); const ids = {}; let t = 0, z = 1, on = new Set();
        for (const e of ev) { if (e.t > t) { await flow(e.t - t, e.t - t > 500 ? 2 : e.t - t > 140 ? 1 : 0); t = e.t; } if (c.op === 'keys') { if (e.act === 'down') { on.add(e.id); await kd(e.id); } else { on.delete(e.id); await ku(e.id); } } else { ids[e.id] = ids[e.id] || z++; if (e.act === 'down') { on.add(e.id); await down(ids[e.id], ...e.q); } else if (e.act === 'move') await mv(ids[e.id], ...e.q); else { on.delete(e.id); await up(ids[e.id]); } } }
        for (const k of on) c.op === 'keys' ? await ku(k) : await up(ids[k]); await step(60);
      }
      else if (c.op === 'key') { await kd(c.key); await flow(c.ms); await ku(c.key); await step(c.ms < 100 ? 300 : 34); }
      else if (c.op === 'move') { for (const q of c.pts) { await p.mouse(q[0], q[1]); await step(80); } await flow(300, 1); }
      else if (c.op === 'scroll') { const q = c.pts ? c.pts[0] : [w / 2, h / 2]; if (PC) await p.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: q[0], y: q[1], deltaX: 0, deltaY: c.dy }); else { const y1 = Math.max(4, Math.min(h - 4, q[1] - c.dy)); await down(1, q[0], q[1]); for (let j = 1; j <= 12; j++) { await mv(1, q[0], Math.round(q[1] + (y1 - q[1]) * j / 12)); await step(17); } await up(1); } await flow(700, 1); }
      else if (c.op === 'type') { await p.cdp('Input.insertText', { text: c.text }); await flow(300, 0); }
      else if (c.op === 'wait') await flow(c.ms);
      else if (c.op === 'reload') { await p.cdp('Page.reload', {}); await p.sleep(3500); await freeze(); }
      else if (c.op === 'back') { await p.eval('history.back()'); await p.sleep(3000); await freeze(); }
      else if (c.op === 'note') fs.appendFileSync(D + 'notes.txt', '[' + n + ' · ' + (game / 1000).toFixed(1) + 's] ' + c.text + '\n');
      /* 다른 쪽으로 넘어갔으면 새 화면의 시계도 멈춘다 */
      if (!dialog && FREEZE) { const fr = await p.eval('(function(){var a=window.__fp;if(!a)return 0;if(a._n)return 1;a._n=1;return 2})()').catch(() => 0); if (fr === 2 && n > 1) { await p.sleep(1500); await freeze(); } else if (fr === 2) await freeze(); }
    } catch (e) { extra = '못 했습니다: ' + e.message; for (const id of [...held.keys()]) await up(id).catch(() => {}); }
    if (!dialog) { const sh = await p.eval('(function(){var a=window.__fp,s=a&&a.shared||"";if(s)a.shared="";return s})()').catch(() => ''); if (sh) extra += (extra ? '\n' : '') + '휴대폰의 공유 창이 열렸습니다(카카오톡 등을 고르는 창). 넘긴 글: ' + sh; }
    fs.appendFileSync(D + 'log.jsonl', JSON.stringify({ n, game: Math.round(game), ...c }) + '\n');
    let file; try { file = await out(n); } catch (e) { file = D + n + '.png'; extra += ' 사진을 못 찍음: ' + e.message; }
    if ((p.errors || []).length) fs.writeFileSync(D + 'errors.txt', p.errors.slice(-60).join('\n'));
    fs.writeFileSync(D + 'done_' + n + '.txt', say(n, file, extra)); n++; idle = Date.now();
  }
  fs.writeFileSync(D + 'closed.txt', why); try { py.stdin.end(); py.kill(); } catch (e) {}
  console.log('끝', E.WHO, n - 1, '번 · 놀이 시간', (game / 1000).toFixed(1) + '초 ·', why, '· 오류', JSON.stringify((p.errors || []).slice(0, 8)));
}
