/* 이미 떠 있는 시험용 브라우저(host.mjs)에 탭 하나를 더 열어 실제 시간으로 잰다 — 새 브라우저를 띄우지 않는다.
   쓰는 법: const A = await attach('fpa'), t = await A.tab({ w, h, base, url, save }); await t.ev('…'); await t.close(); A.end();
   처음 온 사람(고른 언어 없음)은 save: { luckyplz_lang: null }, 기기 언어는 accept: 'ja-JP,ja'. before = 페이지보다 먼저 돌릴 글.
   탭마다 저장소가 따로이고, 운영 서버·통계로 가는 요청은 막는다. LIMIT 초(기본 80)가 지나면 탭을 닫고 끝난다 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const OPEN_TABS = new Set(); let ending = false;
async function bail(code, msg) { if (ending) return; ending = true; if (msg) console.error(msg); await Promise.race([Promise.all([...OPEN_TABS].map(t => t.close().catch(() => {}))), new Promise(r => setTimeout(r, 4000))]); process.exit(code); }
process.on('uncaughtException', e => bail(1, e)); process.on('unhandledRejection', e => bail(1, e)); setTimeout(() => bail(2, '시간 초과(' + (process.env.LIMIT || 80) + '초) - 탭을 닫고 끝낸다'), (process.env.LIMIT || 80) * 1000).unref();
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function attach(slot) {
  const cl = execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'msedge.exe' -and $_.CommandLine -match 'edgeprof_fp" + slot + "_' -and $_.CommandLine -match 'remote-debugging-port' -and $_.CommandLine -notmatch '--type=' } | Select-Object -First 1 -ExpandProperty CommandLine"], { encoding: 'utf8' });
  const port = (/--remote-debugging-port=(\d+)/.exec(cl) || [])[1]; if (!port) throw new Error('떠 있는 브라우저를 못 찾았다: ' + slot);
  const conn = async url => {
    const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); let seq = 0; const pend = new Map(), subs = new Map();
    ws.onmessage = ev => { const q = JSON.parse(ev.data); if (q.id && pend.has(q.id)) { const z = pend.get(q.id); pend.delete(q.id); q.error ? z.rej(new Error(q.error.message)) : z.res(q.result); return; } if (q.method && subs.has(q.method)) subs.get(q.method).forEach(f => f(q.params)); };
    return { ws, send: (method, params) => new Promise((res, rej) => { const id = ++seq; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); }), on: (k, f) => { if (!subs.has(k)) subs.set(k, []); subs.get(k).push(f); } };
  };
  const v = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(), br = await conn(v.webSocketDebuggerUrl);
  return {
    async tab(o) {
      const ctx = (await br.send('Target.createBrowserContext', {})).browserContextId, tid = (await br.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx, width: o.w, height: o.h })).targetId;
      const c = await conn('ws://127.0.0.1:' + port + '/devtools/page/' + tid), errors = []; let loaded = null; const pc = o.w >= 1000 && !o.touch;
      c.on('Runtime.exceptionThrown', q => { const d = q.exceptionDetails; errors.push('EXC ' + ((d.exception && d.exception.description) || d.text) + ' @' + (d.url || '') + ':' + d.lineNumber); });
      c.on('Page.loadEventFired', () => { if (loaded) { loaded(); loaded = null; } });
      await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
      await c.send('Network.setBlockedURLs', { urls: ['*supabase.co*', '*googletagmanager*', '*google-analytics*', '*googlesyndication*', '*doubleclick*', '*/api/p*'] });
      if (!pc) await c.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', acceptLanguage: o.accept || 'ko-KR,ko' });
      else if (o.accept) await c.send('Emulation.setUserAgentOverride', { userAgent: String(v['User-Agent']).replace('Headless', ''), acceptLanguage: o.accept });
      if (o.before) await c.send('Page.addScriptToEvaluateOnNewDocument', { source: o.before });
      await c.send('Emulation.setDeviceMetricsOverride', { width: o.w, height: o.h, deviceScaleFactor: o.dpr || (pc ? 1 : 2), mobile: !pc }); await c.send('Emulation.setTouchEmulationEnabled', { enabled: !pc });
      const t = {
        errors, c, pc, async ev(js) { const r = await c.send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; },
        async go(url) { const d = new Promise(r => { loaded = r; }); await c.send('Page.navigate', { url }); await Promise.race([d, sleep(20000)]); },
        async tap(x, y) { if (pc) { for (const k of ['mouseMoved', 'mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type: k, x, y, button: k === 'mouseMoved' ? 'none' : 'left', buttons: k === 'mousePressed' ? 1 : 0, clickCount: 1 }); } else { await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await sleep(50); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } },
        async shot(f, q) { fs.writeFileSync(f, Buffer.from((await c.send('Page.captureScreenshot', { format: q ? 'jpeg' : 'png', ...(q ? { quality: q } : {}) })).data, 'base64')); },
        async close() { OPEN_TABS.delete(t); try { c.ws.close(); } catch (e) {} await br.send('Target.closeTarget', { targetId: tid }).catch(() => {}); await br.send('Target.disposeBrowserContext', { browserContextId: ctx }).catch(() => {}); },
      };
      OPEN_TABS.add(t); const B = o.base || 'https://luckyplz.com'; await t.go(B + '/build.json');
      await t.ev(`(function(){localStorage.clear();var s=${JSON.stringify({ lp_stat_me: '1', luckyplz_lang: 'ko', ...(o.save || {}) })};for(var k in s)s[k]===null?localStorage.removeItem(k):localStorage.setItem(k,typeof s[k]==='string'?s[k]:JSON.stringify(s[k]));})()`);
      await t.go(/^https?:/.test(o.url) ? o.url : B + o.url); await sleep(o.settle == null ? 1500 : o.settle); return t;
    },
    end() { try { br.ws.close(); } catch (e) {} },
  };
}
