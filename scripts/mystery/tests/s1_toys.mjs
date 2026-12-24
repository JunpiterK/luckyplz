/* 시즌 1 놀이 17종을 진짜 입력(손가락 또는 마우스)으로 푼다. s1_play.steps.mjs 가 부른다.
     await solve(p, name, { w, h, mouse, wrong })  → 놀이가 끝나면 true
   엔진 함수는 부르지 않는다 — 자리만 __mys.where(이름)·화면 요소에서 읽고, 나머지는 끌기·누르기다. */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/* 화면 요소를 진짜 손(터치·마우스)으로 누른다. shot.mjs 의 p.click 은 코드로 누르는 것(element.click)이라 '눌러도 안 되는 단추'를 못 잡는다.
   그 자리에 다른 것이 덮여 있으면 여기서 멈춘다. nth = 여러 개일 때 몇 번째 */
export async function press(p, sel, mouse, nth) {
  const q = `document.querySelectorAll(${JSON.stringify(sel)})[${nth || 0}]`;
  const at = await p.eval(`(function(){var e=${q};if(!e)return null;var r=e.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight)e.scrollIntoView({block:'center'});r=e.getBoundingClientRect();
    var x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);return {x:x,y:y,ok:!!h&&(h===e||e.contains(h)),h:h?(h.className&&h.className.baseVal==null?h.tagName+'.'+h.className:h.tagName):'없음'};})()`);
  if (!at) throw new Error('press: 없음 ' + sel); if (!at.ok) throw new Error('press: ' + sel + ' 위에 ' + at.h);
  if (mouse) { await p.mouse(at.x, at.y, 'mouseMoved'); await p.mouse(at.x, at.y, 'mousePressed'); await sleep(45); await p.mouse(at.x, at.y, 'mouseReleased'); }
  else { await p.touch('touchStart', at.x, at.y); await sleep(45); await p.touch('touchEnd'); }
  await sleep(70);
}
export async function solve(p, name, V) {
  const where = (n) => p.eval(`__mys.where(${JSON.stringify(n)})`);
  const ev = (s) => p.eval(s);
  const alive = () => ev(`(function(){var t=document.querySelector('.s1-toy');return !!(t&&!t.hidden&&t.getAttribute('data-toy')===${JSON.stringify(name)}&&!t.classList.contains('leave'))})()`);
  const down = (x, y) => V.mouse ? p.mouse(x, y).then(() => p.mouse(x, y, 'mousePressed')) : p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  const move = (x, y) => V.mouse ? p.mouse(x, y, 'mouseMoved', true) : p.cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  const up = (x, y) => V.mouse ? p.mouse(x, y, 'mouseReleased') : p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const tap = async (x, y) => { await down(x, y); await sleep(40); await up(x, y); };
  const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
  /* 점들을 잇는 끌기. ms = 전체 시간 */
  const drag = async (pts, ms, hold) => {
    const n = Math.max(6, Math.round((ms || 500) / 22)); await down(pts[0][0], pts[0][1]); await sleep(30);
    for (let i = 1; i <= n; i++) { const u = i / n * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(u)), f = u - k; await move(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f); await sleep(14); }
    if (hold) await sleep(hold); const e = pts[pts.length - 1]; await up(e[0], e[1]);
  };
  const until = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(120); } return null; };
  const gone = (ms) => until(async () => !(await alive()), ms);
  /* 놀이 안의 대사는 눌러 넘긴다 */
  const talk = async () => { for (let i = 0; i < 10; i++) { const on = await ev(`(function(){var b=document.querySelector('.s1-box');return !!(b&&!b.hidden&&b.offsetParent&&!b.classList.contains('k-hint'))})()`); if (!on) return; await tap(V.w / 2, V.h * 0.3); await sleep(260); } };
  const shot = V.shot || (async () => {});
  const F = {
    hang: async () => {   // 꼬리표를 끌어 건다. wrong = 끌어서 한 번, 눌러서 한 번 틀린 뒤
      await sleep(500); const c = async (w) => mid(await where('toy.hang.p_' + w)), t = async () => mid(await where('toy.hang.tag'));
      if (V.wrong) { const a = await t(), b = await c('cha'); await drag([a, [a[0] + 40, a[1] - 150], b], 600); await sleep(800); await shot('wrong_cha'); await sleep(1100); await tap(...await c('ch')); await sleep(800); await shot('wrong_ch'); await sleep(1100); await tap(...await c('jg')); await sleep(800); await shot('wrong_jg'); await sleep(1300); }
      const a = await t(), b = mid(await where('toy.hang.ok')), m = await c('cha');
      await down(a[0], a[1]); await sleep(40); for (let i = 1; i <= 12; i++) { await move(a[0] + (m[0] - a[0]) * i / 12, a[1] + (m[1] - a[1]) * i / 12); await sleep(16); } await sleep(180); await shot('drag');
      for (let i = 1; i <= 10; i++) { await move(m[0] + (b[0] - m[0]) * i / 10, m[1] + (b[1] - m[1]) * i / 10); await sleep(16); } await sleep(120); await up(b[0], b[1]); await sleep(850); await shot('hung'); return gone(4000);
    },
    link: async () => {   // 로비 시계를 화면 위 시계로 끈다
      await sleep(600); await shot('start'); const b = await where('toy.link.puck'), c = await ev(`(function(){var r=document.querySelector('.s1-clock').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`), m = mid(b);
      await drag([m, [m[0] + (c[0] - m[0]) * 0.5 + 14, m[1] + (c[1] - m[1]) * 0.5], [c[0], c[1] + 8]], 620); await shot('snap'); return gone(4000);
    },
    cabinet: async () => {
      await sleep(700); for (let i = 0; i < 3; i++) { const b = await where('toy.cabinet.shelf' + i); await drag([[b.x + 6, b.y + b.h * 0.55], [b.x + b.w - 6, b.y + b.h * 0.6]], 520); if (i === 1) await shot('sweep'); await sleep(200); }
      await until(() => where('toy.cabinet.ok'), 4000); await sleep(1300); await shot('three');
      if (V.wrong) { const b = await where('toy.cabinet.lag'); await tap(...mid(b)); await sleep(900); await talk(); await sleep(400); }
      const b = await where('toy.cabinet.ok'); await tap(...mid(b)); await sleep(500); await shot('win'); return gone(4000);
    },
    circle: async () => {
      await sleep(500); const ids = ['ch', 'cha', 'eh', 'bom', 'jg', 'yeon', 'ju'], c = [], seats = {};
      for (const i of await ev(`__mys.names().filter(function(n){return /^toy\\.circle\\./.test(n)})`)) { const b = await where(i); seats[i] = b; c.push(mid(b)); } void ids;
      const cx = c.reduce((a, q) => a + q[0], 0) / c.length, cy = c.reduce((a, q) => a + q[1], 0) / c.length, path = [[cx, cy]].concat(c.concat([c[0]]).map(q => [cx + (q[0] - cx) * 0.55, cy + (q[1] - cy) * 0.55]));
      await drag(path, 3200); await sleep(700); await shot('all');
      if (V.wrong) { await tap(...mid(seats['toy.circle.yeon'])); await sleep(700); await talk(); await sleep(300); }
      await tap(...mid(seats['toy.circle.cha'])); await sleep(1300); await shot('solve'); return gone(6000);
    },
    knock: async () => {
      await sleep(400); let k = -1; for (let i = 0; i < 6; i++) { const b = await where('toy.knock.loaf' + i); await tap(...mid(b)); await sleep(240); if (i === 0) await shot('tok'); if (await ev(`!!document.querySelector('.s1-toy .cell.gold')`)) { k = i; break; } }
      await sleep(300); await shot('ting');
      if (V.wrong) { const j = k === 0 ? 1 : 0, b = await where('toy.knock.loaf' + j); await tap(...mid(b)); await sleep(500); const q = await where('toy.knock.cut' + j); await tap(...mid(q)); await sleep(1100); await talk(); await sleep(300); const g = await where('toy.knock.loaf' + k); await tap(...mid(g)); await sleep(500); }
      const b = await where('toy.knock.loaf' + k), m = mid(b); await drag([m, [m[0] + Math.min(100, b.w * 0.7), m[1]]], 360); await sleep(900); await shot('win'); return gone(5000);
    },
    rub: async () => {
      await sleep(500); const b = await where('toy.rub.paper');
      for (let r = 0; r < 3 && await alive(); r++) { const pts = []; for (let i = 0; i <= 16; i++) pts.push([b.x + b.w * (i % 2 ? 0.92 : 0.08), b.y + b.h * (0.16 + 0.72 * i / 16)]); await drag(pts, 3600); if (!r) await shot('rubbed'); await sleep(500); }
      return gone(4000);
    },
    star: async () => {
      await sleep(600); await shot('wait'); const b = await where('toy.star.view'); await tap(...mid(b)); await sleep(500);
      await until(() => ev(`MYS.s1.clock.now()>=23*3600+39*60`), 16000); await sleep(200); await tap(...mid(b)); await sleep(350); await shot('out'); return gone(6000);
    },
    rebut: async () => {
      const missed = {}; for (let i = 0; i < 10 && await alive(); i++) {
        const ok = await until(async () => { const s = await ev(`(function(){var t=document.querySelector('.s1-toy .card[data-ok="1"]:not(.out):not(.fly)');return !!t})()`); return s && where('toy.rebut.ok'); }, 5000); if (!ok) break; await sleep(620); await shot('aim' + i);
        const claim = await ev(`(function(){var c=document.querySelector('.s1-toy .claim p');return c?c.textContent:''})()`);
        if (V.wrong && !missed[claim]) { missed[claim] = 1; const n = await ev(`(function(){var c=document.querySelector('.s1-toy .card:not([data-ok]):not(.out)'),r=c.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`); await tap(...n); await sleep(1000); await shot('miss' + i); await sleep(900); continue; }
        const b = await where('toy.rebut.ok'), m = mid(b); if (i % 2) await tap(...m); else await drag([m, [m[0], m[1] - 150]], 220); await sleep(620); await shot('cut' + i); if (await ev(`!!document.querySelector('.s1-toy .burn')`)) { await sleep(500); await shot('tear'); await sleep(800); await shot('bom'); } await sleep(1100);
      }
      return gone(5000);
    },
    envelope: async () => {
      await sleep(600); const b = await where('toy.envelope.dial'), [cx, cy] = mid(b), R = b.w * 0.34, pts = []; for (let i = 0; i <= 10; i++) { const a = (180 + i * 4 - 90) * Math.PI / 180; pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
      await drag(pts, 700); await sleep(300); await shot('set'); const s = await where('toy.envelope.seal'); await tap(...mid(s)); await sleep(1500); await shot('sealed'); return gone(6000);
    },
    glimpse: async () => {
      await sleep(700); await shot('cover'); for (let i = 0; i < 3 && await alive(); i++) { const b = await where('toy.glimpse.cover'); if (!b) break; const x = b.x + b.w * 0.5, y = Math.max(b.y + b.h * 0.3, V.h * 0.25); await drag([[x, y], [x + 8, Math.min(V.h - 10, y + V.h * 0.38)]], 420); await sleep(600); }
      await sleep(2200); await shot('clocks'); return gone(16000);
    },
    twoclocks: async () => { await sleep(2700); await shot('ne'); await tap(V.w / 2, V.h * 0.4); return gone(4000); },
    ratio: async () => {
      await sleep(800); await shot('start'); const r = await where('toy.ratio.rail'), k = await where('toy.ratio.knob'), m = mid(k), x = r.x + r.w * ((6 / 7 - 0.8) / 0.2) - k.w / 2;
      await drag([m, [m[0] + (x - m[0]) * 0.8, m[1]], [x - 18, m[1]]], 1700); await sleep(1500); await shot('seven'); return gone(7000);
    },
    pull: async () => {
      await sleep(1300); const b = await where('toy.pull.dial'), [cx, cy] = mid(b), R = b.w * 0.42; let a = -20; await shot('start');
      for (let r = 0; r < 6; r++) { const pts = []; for (let i = 0; i <= 12; i++) { const q = (a - i * 9) * Math.PI / 180; pts.push([cx + Math.cos(q) * R, cy + Math.sin(q) * R]); } a -= 108; await drag(pts, 620); if (!r) await shot('turn'); if (await ev(`!!document.querySelector('.s1-toy.snapped')`)) break; await sleep(120); }
      await sleep(1500); await shot('plus'); return gone(7000);
    },
    rewind: async () => {
      await sleep(700); await shot('start'); const b = await where('toy.rewind.reel'), y = b.y + b.h * 0.5;
      for (let i = 0; i < 14; i++) { const inGap = () => ev(`!!document.querySelector('.s1-toy .reel.gap,.s1-toy .reel.solved')`); if (await inGap()) break; await down(b.x + b.w * 0.8, y); for (let k = 1; k <= 12; k++) { await move(b.x + b.w * (0.8 - 0.045 * k), y); await sleep(16); if (await inGap()) break; } if (await inGap()) { await sleep(900); await up(0, 0); break; } await sleep(110); await up(b.x + b.w * 0.26, y); await sleep(120); if (i === 2) await shot('notes'); }
      await sleep(700); await shot('gap'); return gone(6000);
    },
    lever: async () => { await sleep(600); await shot('start'); const k = await where('toy.lever.knob'), q = await where('toy.lever.plate'), m = mid(k); await drag([m, [m[0], q.y + q.h + 30]], 1100, 500); await sleep(500); await shot('latched'); return gone(7000); },
    overlay: async () => { await sleep(700); await shot('start'); const o = await ev(`(function(){var t=document.querySelector('.ov-thin'),m=/translate\\((-?[\\d.]+)px, ?(-?[\\d.]+)px\\)/.exec(t.style.transform),r=t.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,+m[1],+m[2]]})()`); await drag([[o[0], o[1]], [o[0] - o[2] * 0.7, o[1] - o[3] * 0.6], [o[0] - o[2], o[1] - o[3]]], 1100); await sleep(1300); await shot('match'); return gone(6000); },
    pendulum: async () => { await sleep(900); await shot('swing'); const c = await where('toy.pendulum.bob'), y = c.y + c.h / 2; await down(V.w / 2, y); for (let i = 0; i < 30 && await alive(); i++) { await move(V.w / 2 + (i % 2), y); await sleep(140); if (i === 10) await shot('hold'); } await up(V.w / 2, y); return gone(5000); },
    stars: async () => { await sleep(2500); await shot('few'); await tap(V.w * 0.6, V.h * 0.4); await sleep(500); await shot('glare'); await sleep(5000); await shot('many'); return gone(24000); },
    returns: async () => {
      await sleep(600); await shot('card'); const a = await where('toy.returns.stamp0'), z = await where('toy.returns.stamp4'); await drag([mid(a), mid(z)], 900); await sleep(1300); await shot('exact'); await sleep(2600); await shot('lost');
      for (let i = 0; i < 40 && await alive(); i++) { const e = await where('toy.returns.env'); if (e) { await tap(e.x + e.w / 2, e.y + e.h * 0.6); await sleep(1700); await shot('env'); break; } await sleep(250); }
      for (let i = 0; i < 12 && await alive(); i++) { await sleep(600); await tap(V.w / 2, V.h * 0.5); } return gone(8000);
    }
  };
  if (!F[name]) throw new Error('푸는 법이 없는 놀이: ' + name);
  const r = await F[name](); if (!r) console.log('!! 놀이가 안 끝남', name); return !!r;
}
