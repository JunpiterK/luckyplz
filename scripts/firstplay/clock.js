/* 멈출 수 있는 게임 시계 — 페이지의 어떤 스크립트보다 먼저 들어간다(Page.addScriptToEvaluateOnNewDocument).
   보통 때는 실제 시간과 같이 흐르다가 __fp.freeze() 뒤에는 __fp.step(ms) 를 부를 때만 초당 60장으로 흐른다.
   → 화면을 보고 생각하는 동안 실시간 게임이 멈춰 있고, 느린 PC 에서도 게임은 정상 속도로 계산된다. */
(() => {
  if (window.__fp) return;
  const W = window, P = performance, RD = Date;
  const raf = W.requestAnimationFrame.bind(W), st = W.setTimeout.bind(W), now = P.now.bind(P);
  const epoch = RD.now() - now(), FR = 1000 / 60;
  let T = now(), last = T, frozen = false, busy = false, seq = 1, rafs = new Map();
  const timers = new Map();
  const add = (fn, ms, every, args) => { const id = seq++; ms = Math.max(0, +ms || 0); timers.set(id, { due: T + ms, fn, args, every: every ? Math.max(4, ms) : 0 }); return id; };
  W.setTimeout = (fn, ms, ...a) => add(fn, ms, false, a);
  W.setInterval = (fn, ms, ...a) => add(fn, ms, true, a);
  W.clearTimeout = W.clearInterval = id => { timers.delete(id); };
  W.requestAnimationFrame = fn => { const id = seq++; rafs.set(id, fn); return id; };
  W.cancelAnimationFrame = id => { rafs.delete(id); };
  P.now = () => T;
  const VD = function (...a) { if (!new.target) return new RD(epoch + T).toString(); return Reflect.construct(RD, a.length ? a : [epoch + T], new.target === VD ? RD : new.target); };
  VD.prototype = RD.prototype; VD.now = () => Math.floor(epoch + T); VD.parse = RD.parse; VD.UTC = RD.UTC; W.Date = VD;
  try { Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get() { return T; } }); } catch (e) {}
  const call = (fn, args) => { try { typeof fn === 'function' ? fn(...args) : (0, eval)(String(fn)); } catch (e) { st(() => { throw e; }, 0); } };
  /* CSS 움직임(transition·animation)도 같은 시계로: 멈춰 있는 동안 사진에 '반쯤 바뀐 단추'가 찍히던 것을 막는다 */
  const mine = new WeakSet();
  function anims(dt) {
    let L; try { L = document.getAnimations(); } catch (e) { return; }
    for (const a of L) try {
      if (a.playState === 'running') { const c = a.currentTime || 0; a.pause(); a.currentTime = c; mine.add(a); }
      if (!mine.has(a) || a.playState !== 'paused' || !dt) continue;
      const c = (+a.currentTime || 0) + dt * (a.playbackRate || 1), end = a.effect ? a.effect.getComputedTiming().endTime : 0;
      if (c >= end || c < 0) a.finish(); else a.currentTime = c;
    } catch (e) {}
  }
  async function tick(dt) {
    T += dt; if (frozen) anims(dt);
    for (let guard = 0; guard < 400; guard++) {
      let id = 0, best = null;
      for (const [k, t] of timers) if (t.due <= T && (!best || t.due < best.due)) { best = t; id = k; }
      if (!best) break;
      if (best.every) best.due = Math.max(best.due + best.every, T - 200); else timers.delete(id);
      call(best.fn, best.args || []); await null;
    }
    const q = rafs; rafs = new Map();
    for (const fn of q.values()) call(fn, [T]);
  }
  const frame = () => new Promise(r => { let d = 0; const f = () => { if (!d) { d = 1; r(); } }; raf(f); st(f, 120); });
  (async function live() {               /* 멈추기 전: 실제 시간 그대로 */
    for (;;) { await frame(); const n = now(), dt = Math.min(250, n - last); last = n; if (!frozen && !busy) { busy = true; await tick(dt); busy = false; } }
  })();
  /* 헤드리스에는 공유 창이 없어 단추가 먹통처럼 보인다 → 넘긴 글을 적어 두고 조종기가 '공유 창이 떴다'고 알려 준다 */
  if (navigator.share && matchMedia('(pointer:coarse)').matches) try { Object.defineProperty(navigator, 'share', { configurable: true, value: o => { W.__fp.shared = [o && o.title, o && o.text, o && o.url].filter(Boolean).join(' / '); return Promise.resolve(); } }); } catch (e) {}
  W.__fp = {
    shared: '',
    freeze() { frozen = true; anims(0); }, get t() { return T; },
    async step(ms) { const n = Math.max(1, Math.round(ms / FR)); for (let i = 0; i < n; i++) { await tick(FR); await frame(); } anims(0); return T; }
  };
})();
