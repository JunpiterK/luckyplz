#!/usr/bin/env node
/* 화면만 보고 노는 손 — 쓰는 법은 README.md. 부를 때마다 새 사진 경로가 나온다. */
import fs from 'node:fs';
import path from 'node:path';
const ROOT = process.env.FP_ROOT || 'C:/code/python/luckyplz_art/firstplay';
const [who, op, ...a] = process.argv.slice(2);
const die = m => { console.log(m); process.exit(1); };
if (!who || !op) die('node do.mjs <이름> <손길> …   (README.md 를 보세요)');
const D = path.join(ROOT, who).replace(/\\/g, '/') + '/';
const xy = s => { const q = String(s).split(',').map(Number); if (q.length !== 2 || q.some(isNaN)) die('좌표는 x,y 처럼 붙여 씁니다: ' + s); return q; };
const pairs = l => { const o = []; for (let i = 0; i < l.length; i++) { if (/,/.test(l[i])) o.push(xy(l[i])); else if (i + 1 < l.length && !isNaN(+l[i]) && !isNaN(+l[i + 1])) { o.push([+l[i], +l[i + 1]]); i++; } } return o; };
const c = { op };
if (op === 'tap' || op === 'dtap' || op === 'move') { c.pts = pairs(a); if (!c.pts.length) die(op + ' X Y  (여러 번이면 X,Y X,Y …)'); }
else if (op === 'hold') { const m = a.length > 1 && !/,/.test(a[a.length - 1]) ? +a.pop() : 600; c.ms = Math.min(15000, m); c.pts = pairs(a); if (!c.pts.length || isNaN(m)) die('hold X,Y [X2,Y2 동시에 누를 둘째 손가락] 밀리초'); }
else if (op === 'drag') { if (a.length && !/,/.test(a[a.length - 1])) c.ms = +a.pop(); c.pts = a.map(xy); if (c.pts.length < 2) die('drag x,y x,y … [걸리는 밀리초]'); }
else if (op === 'fingers' || op === 'keys') c.line = a.join(' ');
else if (op === 'key') { c.key = a[0]; c.ms = Math.min(15000, +(a[1] || 60)); if (!c.key) die('key ArrowLeft 300'); }
else if (op === 'wait') c.ms = Math.min(20000, +(a[0] || 500));
else if (op === 'scroll') { c.dy = +(a[0] || 300); if (a[1]) c.pts = [xy(a[1])]; }
else if (op === 'type' || op === 'note') c.text = a.join(' ');
else if (!['look', 'reload', 'back', 'ok', 'no', 'quit'].includes(op)) die('모르는 손길: ' + op);
const last = fs.readdirSync(D).map(f => +(/^cmd_(\d+)\.json$/.exec(f) || [])[1]).filter(Boolean), n = (last.length ? Math.max(...last) : 0) + 1;
fs.writeFileSync(D + 'tmp_' + n, JSON.stringify(c)); fs.renameSync(D + 'tmp_' + n, D + 'cmd_' + n + '.json');
const t0 = Date.now();
while (!fs.existsSync(D + 'done_' + n + '.txt')) {
  if (fs.existsSync(D + 'closed.txt')) die('브라우저가 닫혔습니다: ' + fs.readFileSync(D + 'closed.txt', 'utf8'));
  if (Date.now() - t0 > 170000) { console.log('응답이 없습니다(브라우저가 닫혔을 수 있음)'); process.exit(2); }
  await new Promise(r => setTimeout(r, 60));
}
await new Promise(r => setTimeout(r, 30));
console.log(fs.readFileSync(D + 'done_' + n + '.txt', 'utf8'));
