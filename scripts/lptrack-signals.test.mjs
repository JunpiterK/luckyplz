/* lpTrack.js 행동 신호(wat·act·inp·fi·rd·rm) 시험 — 가짜 window·시계로 vm 안에서 돌린다.
   실행: node scripts/lptrack-signals.test.mjs
   비컨 횟수·dur 는 행동 신호 이전 판(커밋 ff83c3c4d1f)의 lpTrack.js 와 같은 시나리오로 맞대어 달라지지 않았음을 확인한다. */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NEW = fs.readFileSync(path.join(ROOT, 'public/js/lpTrack.js'), 'utf8');
let OLD = null;
try { OLD = execFileSync('git', ['show', 'ff83c3c4d1f:public/js/lpTrack.js'], { cwd: ROOT, encoding: 'utf8' }); } catch (e) {}
let fail = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} (기대 ${b}±${tol})`);

/* 한 페이지(window) 만들기. clock 은 여러 window 가 공유 */
function world() {
  const W = { now: 1_700_000_000_000, timers: [], seq: 0, sent: [] };
  W.advance = ms => {
    const end = W.now + ms;
    for (;;) {
      W.timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const t = W.timers[0];
      if (!t || t.at > end) break;
      W.timers.shift(); W.now = Math.max(W.now, t.at);
      if (t.every) { t.at += t.every; W.timers.push(t); }
      t.fn();
    }
    W.now = end;
  };
  W.page = (o = {}) => {
    const L = {}, D = {}, store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
    const loc = { hostname: 'luckyplz.com', host: 'luckyplz.com', pathname: o.path || '/games/yut/', search: o.search || '' };
    let uid = 0;
    const win = {
      Date: { now: () => W.now }, location: loc, URL, URLSearchParams, JSON, Math,
      navigator: { language: 'ko-KR', maxTouchPoints: 0, sendBeacon: (u, b) => { W.sent.push({ w: win, final: true, b: JSON.parse(b) }); return true; } },
      document: { visibilityState: 'visible', referrer: '', addEventListener: (n, f) => (D[n] = D[n] || []).push(f) },
      localStorage: o.ls || store(), sessionStorage: store(),
      crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(++uid + (o.uidBase || 0)).padStart(12, '0')}` },
      innerWidth: 400, innerHeight: 800,
      ...(o.noPointer ? (o.touch ? { ontouchstart: null } : {}) : { PointerEvent: function () {} }),
      fetch: (u, op) => { W.sent.push({ w: win, final: false, b: JSON.parse(op.body) }); return Promise.resolve(); },
      setTimeout: (fn, ms) => { const id = ++W.seq; W.timers.push({ id, at: W.now + (ms || 0), fn }); return id; },
      clearTimeout: id => { W.timers = W.timers.filter(t => t.id !== id); },
      setInterval: (fn, ms) => { const id = ++W.seq; W.timers.push({ id, at: W.now + ms, fn, every: ms }); return id; },
      clearInterval: id => { W.timers = W.timers.filter(t => t.id !== id); },
      addEventListener: (nm, f) => (L[nm] = L[nm] || []).push(f),
      console,
    };
    win.window = win; win.self = win; win.top = o.top || win; win.parent = o.parent || win;
    win.fire = (nm, e) => (L[nm] || []).forEach(f => f(Object.assign({ type: nm }, e)));
    win.fireDoc = nm => (D[nm] || []).forEach(f => f({ type: nm }));
    win.hide = () => { win.document.visibilityState = 'hidden'; win.fireDoc('visibilitychange'); win.fire('pagehide'); };
    win.show = () => { win.document.visibilityState = 'visible'; win.fireDoc('visibilitychange'); };
    win.click = () => win.fire('pointerdown');
    vm.createContext(win);
    win.run = code => vm.runInContext(code, win);
    return win;
  };
  return W;
}
const mine = (W, w) => W.sent.filter(s => s.w === w).map(s => s.b);
const last = (W, w) => mine(W, w).at(-1);
const fnv = s => { let h = 2166136261; for (const c of s.toUpperCase()) { h ^= c.charCodeAt(0) & 255; h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };

/* 1. 시작 5초 뒤 클릭 1번, 200초 방치 */
function s1(code) {
  const W = world(), w = W.page(); w.run(code);
  W.advance(5000); w.click(); W.advance(200000); w.hide();
  return { W, w };
}
{
  const { W, w } = s1(NEW), b = last(W, w);
  near(b.wat, 180000, 50, '1 wat'); near(b.act, 10000, 50, '1 act'); ok(b.inp === 1, '1 inp'); near(b.fi, 5000, 50, '1 fi'); ok(b.rd === 1, '1 rd');
  ok(b.rm === undefined, '1 rm 없음');
  if (OLD) {
    const o = s1(OLD), ob = mine(o.W, o.w), nb = mine(W, w);
    ok(ob.length === nb.length, `비컨 횟수 옛 ${ob.length} == 새 ${nb.length}`);
    ok(JSON.stringify(ob.map(x => x.dur)) === JSON.stringify(nb.map(x => x.dur)), 'dur 열이 옛 것과 같다');
    ok(ob.at(-1).wat === undefined, '옛 본문에는 wat 없음(시험 정합)');
  } else console.log('SKIP: 옛 판(ff83c3c4d1f) 비교');
}
/* 2. 신호 0: 조작 없으면 0 이 실리고 fi 는 없다. wheel·scroll·touchstart 는 안 센다 */
{
  const W = world(), w = W.page(); w.run(NEW);
  W.advance(3000); w.fire('wheel'); w.fire('scroll'); w.fire('touchstart'); W.advance(20000); w.hide();
  const b = last(W, w);
  ok(b.wat === 0 && b.act === 0 && b.inp === 0 && b.rd === 0, '2 전부 0 으로 실림');
  ok(!('fi' in b), '2 fi 없음'); ok(b.dur > 0, '2 dur 는 wheel 로 살아 있음');
  ok(mine(W, w)[0].wat === 0 && 'inp' in mine(W, w)[0], '2 시작 비컨에도 0 이 실림');
}
/* 3. 25초마다 클릭 4번 → rd 4 / 10초 간격 클릭은 한 묶음 */
{
  const W = world(), w = W.page(); w.run(NEW);
  for (let i = 0; i < 4; i++) { W.advance(i ? 25000 : 1000); w.click(); }
  W.advance(1000); w.hide();
  const b = last(W, w); ok(b.rd === 4 && b.inp === 4, `3 rd ${b.rd} inp ${b.inp}`);
  const W2 = world(), w2 = W2.page(); w2.run(NEW);
  for (let i = 0; i < 5; i++) { W2.advance(i ? 10000 : 1000); w2.click(); }
  w2.hide(); ok(last(W2, w2).rd === 1 && last(W2, w2).inp === 5, '3b 10초 간격 → rd 1');
  const W3 = world(), w3 = W3.page(); w3.run(NEW);
  W3.advance(1000); w3.click(); W3.advance(20000); w3.click(); w3.hide(); ok(last(W3, w3).rd === 2, '3c 정확히 20초 → 새 묶음');
  const W4 = world(), w4 = W4.page(); w4.run(NEW);
  w4.click(); w4.click(); w4.click(); W4.advance(2000); w4.hide();
  near(last(W4, w4).act, 2000, 20, '3d 연타 act'); ok(last(W4, w4).inp === 3, '3d inp');
}
/* 4. 숨김 동안은 늘지 않고, 다시 보이는 것만으로는 재개하지 않는다. 다음 조작부터 */
{
  const W = world(), w = W.page(); w.run(NEW);
  W.advance(1000); w.click(); W.advance(4000); w.hide();
  const a = last(W, w); near(a.wat, 4000, 50, '4 숨김 직전 wat'); near(a.act, 4000, 50, '4 act');
  W.advance(100000); w.show(); W.advance(50000); w.hide();
  const b = last(W, w); near(b.wat, 4000, 50, '4 보이기만 해서는 wat 불변'); near(b.act, 4000, 50, '4 act 불변');
  w.show(); w.click(); W.advance(5000); w.hide();
  const c = last(W, w); near(c.wat, 9000, 50, '4 조작 뒤 재개 wat'); ok(c.inp === 2 && c.rd === 2, '4 inp·rd');
  near(c.fi, 1000, 50, '4 fi 는 첫 조작 값 유지');
}
/* 5. LpStat.ev 는 wat 만 살린다 */
{
  const W = world(), w = W.page(); w.run(NEW);
  W.advance(5000); w.run("LpStat.ev('game_start',{game:'yut'})"); W.advance(100000); w.hide();
  const b = last(W, w);
  near(b.wat, 100000, 50, '5 ev → wat'); ok(b.act === 0 && b.inp === 0 && b.rd === 0 && !('fi' in b), '5 act·inp·rd·fi 불변');
  const W2 = world(), w2 = W2.page(); w2.run(NEW);
  w2.click(); W2.advance(60000); w2.run("LpStat.ev('game_end',{game:'yut'})"); W2.advance(60000); w2.hide();
  const c = last(W2, w2); near(c.wat, 120000, 50, '5b 조작 60초 뒤 ev 로 창 연장'); near(c.act, 10000, 50, '5b act 는 ev 로 안 늘어남');
}
/* 6. iframe 자식 → 부모 */
{
  const W = world(), parent = W.page(); parent.run(NEW);
  const child = W.page({ top: parent, parent, uidBase: 500 }); child.run(NEW);
  W.advance(7000); child.click(); W.advance(3000); child.fire('keydown'); child.run("LpStat.ev('game_start',{game:'yut'})");
  W.advance(200000); parent.hide();
  const b = last(W, parent);
  ok(b.inp === 2, `6 부모 inp ${b.inp}`); near(b.fi, 7000, 50, '6 fi'); ok(b.rd === 1, '6 rd'); near(b.wat, 183000, 60, '6 wat(7초 조작 → 마지막 ev 10초 + 180초)');
  ok(mine(W, child).length === 0, '6 자식은 비컨을 안 보낸다');
  // 다른 origin 부모: 접근이 던져도 조용히
  const evil = { get LpStat() { throw new Error('cross-origin'); } };
  const c2 = W.page({ top: {}, parent: evil, uidBase: 900 }); c2.run(NEW);
  let threw = false; try { c2.click(); c2.fire('keydown'); c2.run("LpStat.ev('x',{})"); } catch (e) { threw = true; }
  ok(!threw, '6 부모가 다른 origin 이어도 조용히 무시');
}
/* 7. rm */
{
  const a = world(), wa = a.page({ path: '/r/AB12CD' }); wa.run(NEW); wa.hide();
  const b = world(), wb = b.page({ path: '/', search: '?r=ab12cd' }); wb.run(NEW); wb.hide();
  const ra = mine(a, wa)[0], rb = mine(b, wb)[0];
  ok(ra.rm === fnv('AB12CD') && ra.rm === rb.rm, `7 rm 같음 ${ra.rm} ${rb.rm}`);
  ok(/^[0-9a-f]{8}$/.test(ra.rm), '7 rm 형식');
  ok(!/ab12cd/i.test(JSON.stringify(ra).replace(/"path":"[^"]*"/, '')), '7 본문 어디에도 코드 원문 없음');
  ok(ra.path === '/r/*', '7 path 는 기존대로 /r/*');
  const c = world(), wc = c.page({ path: '/games/yut/' }); wc.run(NEW); wc.hide();
  ok(!('rm' in mine(c, wc)[0]), '7 코드 없으면 rm 없음');
  ok(fnv('A') === 'c40bf6cc', '7 FNV-1a 알려진 값(A)');
}
/* 8. 키를 누르고 있을 때의 자동 반복은 조작으로 세지 않는다 */
{
  const W = world(), w = W.page(); w.run(NEW);
  W.advance(1000); w.fire('keydown'); for (let i = 0; i < 300; i++) { W.advance(33); w.fire('keydown', { repeat: true }); }
  w.hide(); const b = last(W, w);
  ok(b.inp === 1 && b.rd === 1, `8 반복 키 300번 → inp ${b.inp} rd ${b.rd}`); near(b.act, 9900, 60, '8 act 는 첫 누름 뒤 10초 창');
  const W2 = world(), parent = W2.page(); parent.run(NEW);
  const child = W2.page({ top: parent, parent, uidBase: 700 }); child.run(NEW);
  W2.advance(1000); child.fire('keydown'); for (let i = 0; i < 50; i++) child.fire('keydown', { repeat: true });
  parent.hide(); ok(last(W2, parent).inp === 1, '8b iframe 자식의 반복 키도 안 올린다');
}
/* 9. ?room= 과 구분자 낀 코드도 같은 방 */
{
  const h = sr => { const W = world(), w = W.page(sr); w.run(NEW); w.hide(); return mine(W, w)[0].rm; };
  const a = h({ path: '/r/K7M2QX' });
  ok(a === h({ path: '/games/yut/', search: '?room=k7m-2qx' }) && a === h({ path: '/r/k7m-2qx' }) && a === h({ path: '/', search: '?r=K7M_2QX' }), '9 rm: ?room=·하이픈·소문자가 같은 방으로');
  ok(h({ path: '/', search: '?ref=K7M2QX' }) === undefined, '9 ?ref= 는 방 코드가 아니다');
}
/* 10. 첫 조작까지는 화면이 보인 시간으로(백그라운드로 열어 둔 시간은 뺀다) */
{
  const W = world(), w = W.page(); w.document.visibilityState = 'hidden'; w.run(NEW);
  W.advance(600000); w.show(); W.advance(3000); w.click(); W.advance(1000); w.hide();
  near(last(W, w).fi, 3000, 60, '10 fi 는 보인 뒤 3초');
}
/* 11. Pointer Events 가 없는 구형 웹뷰: 터치 기기는 touchstart, 아니면 mousedown 을 조작으로 */
{
  const W = world(), w = W.page({ noPointer: true, touch: true }); w.run(NEW);
  W.advance(1000); w.fire('touchstart'); w.fire('mousedown'); w.fire('pointerdown'); W.advance(1000); w.hide();
  ok(last(W, w).inp === 1, `11 터치 구형 inp ${last(W, w).inp}`);
  const W2 = world(), w2 = W2.page({ noPointer: true }); w2.run(NEW);
  W2.advance(1000); w2.fire('mousedown'); w2.fire('touchstart'); W2.advance(1000); w2.hide();
  ok(last(W2, w2).inp === 1, `11b 마우스 구형 inp ${last(W2, w2).inp}`);
}
/* 12. 30분 넘게 떠났다 돌아오면 새 페이지뷰 — 앞 값이 새지 않는다. bfcache 복귀도 같다 */
{
  const W = world(), w = W.page(); w.run(NEW);
  W.advance(1000); w.click(); W.advance(5000); w.hide();
  const id1 = last(W, w).id; W.advance(31 * 60000); w.show();
  const b = last(W, w); ok(b.id !== id1 && b.inp === 0 && b.wat === 0 && b.rd === 0 && !('fi' in b), '12 새 세션의 첫 비컨은 0 에서 시작');
  w.click(); W.advance(2000); w.hide(); const c = last(W, w); ok(c.inp === 1 && c.rd === 1, '12 새 페이지뷰에서 다시 센다'); near(c.fi, 0, 60, '12 fi 도 새로');
  w.show(); w.fire('pageshow', { persisted: true }); ok(last(W, w).inp === 0 && last(W, w).id !== c.id, '12b bfcache 복귀 = 새 페이지뷰');
}
/* 13. iframe 속 게임만 오래 해도 부모의 머문 시간이 같이 살아 있고, 유효 시간이 머문 시간을 넘지 않는다 */
{
  const W = world(), parent = W.page(); parent.run(NEW);
  const child = W.page({ top: parent, parent, uidBase: 800 }); child.run(NEW);
  for (let i = 0; i < 80; i++) { W.advance(30000); child.click(); }   /* 40분 동안 30초마다 */
  parent.hide(); const b = last(W, parent);
  ok(b.dur >= 39 * 60000, `13 부모 dur ${Math.round(b.dur / 60000)}분`); ok(b.wat <= b.dur + 50, `13 wat ${b.wat} <= dur ${b.dur}`);
}
/* 14. 숨기기 직전 조작이 있어도 마지막 비컨은 한 번(숨김 + pagehide 연속) */
if (OLD) {
  const run = code => { const W = world(), w = W.page(); w.run(code); W.advance(2000); w.click(); w.hide(); w.show(); w.click(); W.advance(500); w.hide(); return mine(W, w).length; };
  ok(run(NEW) === run(OLD), `14 비컨 횟수 옛 ${run(OLD)} == 새 ${run(NEW)}`);
  const idle = code => { const W = world(), w = W.page(); w.run(code); W.advance(16000); W.advance(46000); W.advance(241000); w.hide(); return mine(W, w).length; };
  ok(idle(NEW) === idle(OLD), `14b 방치 중 주기 비컨 옛 ${idle(OLD)} == 새 ${idle(NEW)}`);
}
console.log(fail ? `FAIL ${fail}/${n}` : `OK ${n} 단언 통과`);
process.exit(fail ? 1 : 0);
