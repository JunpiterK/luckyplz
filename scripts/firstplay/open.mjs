/* 떠 있는 브라우저(host.mjs)에 새 탭을 부탁하고 첫 사진이 나올 때까지 기다린다 — start.sh 가 부른다 */
import fs from 'node:fs';
import path from 'node:path';
const e = { ...process.env }, ROOT = e.FP_ROOT || 'C:/code/python/luckyplz_art/firstplay', BASE = e.BASE || 'https://luckyplz.com';
const die = m => { console.log(m); process.exit(1); };
e.U = String(e.U || '').replace(/\|/g, '/');   /* Git Bash 가 /games/… 를 윈도우 경로로 바꾸지 않게 / 를 | 로 적어 온다 */
if (!/^[a-z0-9][a-z0-9_-]{0,40}$/i.test(e.WHO || '')) die('이름은 영문·숫자·- 만: ' + e.WHO);
if (!/^[a-z0-9]{1,12}$/.test(e.SLOT || '')) die('칸 이름이 이상합니다: ' + e.SLOT);
const m = /^(\d{3,4})x(\d{3,4})$/.exec(e.VP || ''); if (!m) die('화면 크기는 360x640 처럼');
const Q = path.join(ROOT, '_host'), D = path.join(ROOT, e.WHO);
if (!fs.existsSync(path.join(Q, e.SLOT + '.pid'))) die('칸 ' + e.SLOT + ' 의 브라우저가 안 떠 있습니다(메인 세션이 host.mjs 를 띄워야 합니다)');
for (const f of ['done_0.txt', 'closed.txt']) fs.rmSync(path.join(D, f), { force: true });
const o = { WHO: e.WHO, VP: e.VP, URL: e.U.startsWith('/') ? BASE + e.U : e.U, L: e.L, SAVE: e.SAVE, base: BASE, w: +m[1], h: +m[2] };
for (const k of ['DPR', 'PC', 'FREEZE', 'LIFE', 'IDLE', 'SETTLE']) if (e[k]) o[k] = e[k];
const out = path.join(Q, e.SLOT + '.open.' + e.WHO + '.json'); fs.writeFileSync(out + '.tmp', JSON.stringify(o)); fs.renameSync(out + '.tmp', out);
for (let i = 0; i < 220; i++) {
  if (fs.existsSync(path.join(D, 'done_0.txt'))) { await new Promise(r => setTimeout(r, 40)); console.log(fs.readFileSync(path.join(D, 'done_0.txt'), 'utf8')); process.exit(0); }
  if (fs.existsSync(path.join(D, 'closed.txt'))) die(fs.readFileSync(path.join(D, 'closed.txt'), 'utf8'));
  await new Promise(r => setTimeout(r, 300));
}
die('1분 안에 뜨지 않았습니다');
