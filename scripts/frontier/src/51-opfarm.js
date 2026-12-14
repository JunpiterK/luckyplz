/* 개척지 손놀이 3 — 온실 카드 + 수확 쓸기. 전역 SZF.opFarm.
   open(id,{x,y,onDone}) : 지은 온실을 카드로 펼친다. 빈 트레이는 한 번 눌러 심고(고른 씨앗), 익은 열매는 손가락으로 훑어서 거둔다.
   sweep(id,{onDone})    : 같은 화면 + 손가락 유령. 익은 게 없으면 안 열고 '할 게 없어요'만 알린다.
   규칙·저장은 전부 SZFO.farm(36) · SZF.outpostOps.plant/harvest/setAuto(37) 몫 — 여기서는 보여 주고 누른 것을 넘기기만 한다.
   수확은 훑기가 끝나는 순간 한 번에 ops.harvest(picks) 로 확정한다(도중에 닫혀도 잃는 게 없다). */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui || !SZF.opHand){ return; }
const D = document;
const ui = SZF.ui;
const H = SZF.opHand;
const t = (k, v) => SZF.t(k, v);
const clamp = H.clamp, el = H.el, ic = H.ic;

if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'op.fm.title':'온실', 'op.fm.tray':'트레이 {n}', 'op.fm.plant':'심기', 'op.fm.empty':'빈 트레이', 'op.fm.ripe':'익었어요', 'op.fm.left':'{t} 남음',
    'op.fm.sweep':'훑어서 수확', 'op.fm.locked':'수확 {n}번 뒤에 열려요', 'op.fm.first':'첫 수확! 자료 +1', 'op.fm.bump':'풍작 ×{m} · {h}시간' },
  en:{ 'op.fm.title':'Greenhouse', 'op.fm.tray':'Tray {n}', 'op.fm.plant':'Plant', 'op.fm.empty':'Empty tray', 'op.fm.ripe':'Ripe', 'op.fm.left':'{t} left',
    'op.fm.sweep':'Swipe to harvest', 'op.fm.locked':'Opens after {n} harvests', 'op.fm.first':'First harvest! Data +1', 'op.fm.bump':'Bumper ×{m} · {h}h' }
});

const K = (x, y, tr) => x + ',' + y + '#' + tr;
let live = null;
let seedPick = 0;                              /* 마지막에 고른 씨앗 — 다시 열어도 기억(저장소에도 적어 둔다) */
try{ seedPick = +(root.localStorage && root.localStorage.getItem('szf_op_seed')) || 0; }catch(_){}

function open(id, o){ return start(id, o || {}, false); }
function sweep(id, o){ return start(id, o || {}, true); }

function start(id, o, sweepMode){
  if(live) return live.handle;
  const none = { close(){ return Promise.resolve(); } };
  const ops = SZF.outpostOps, Z = root.SZFO;
  if(!ops || !Z || !Z.farm) return none;
  let v = null;
  try{ v = ops.view(id); }catch(e){ console.error(e); }
  if(!v) return none;
  const ripe0 = Z.farm.ripe(v.base, v.env, SZF.now());
  if(sweepMode && !ripe0.length){ H.deny('none'); return none; }

  const L = ui.screen({ cls: 'szf-hs-layer', onClose: () => closed() });
  const Q = live = { id, L, v, handle: { close(){ L.close(); return L.closed.then(() => {}); } }, timers: [], slots: new Map(), keys: '', busy: false,
    sw: null, swept: 0, ro: null, got: 0, any: false, fg: null, demoed: false, focus: o && o.x != null ? K(o.x, o.y, 0).split('#')[0] : '' };
  const T = (fn, ms) => { const h = setTimeout(() => { if(live === Q) fn(); }, ms); Q.timers.push(h); return h; };

  const sh = H.shell(L, id, v, 'szf-hs-fm');
  const R = sh.root, wrap = sh.wrap;
  const head = el('header', 'hs-head');
  const ttl = el('div', 'fm-ttl', ic('gh', 22) + '<b></b>'); ttl.querySelector('b').textContent = t('op.fm.title');
  const chip = el('div', 'fm-food', ic('food', 22) + '<b class="szf-num">0</b><u class="szf-num"></u>');
  head.append(ttl, chip, H.xBtn(() => L.close()));
  const list = el('div', 'fm-list');
  const seeds = el('div', 'fm-seeds');
  const foot = el('footer', 'hs-foot fm-foot');
  const allB = H.btn('gold', 'ripe', t('mt.harvest'), () => harvestAll()); allB.classList.add('fm-all'); allB.setAttribute('title', t('op.fm.sweep'));
  allB.insertAdjacentHTML('beforeend', '<i class="cnt szf-num"></i>');
  const arB = el('button', 'fm-ar', ic('auto', 22) + '<span class="lb"></span><i class="sw"></i>'); arB.type = 'button';
  arB.querySelector('.lb').textContent = t('op.ui.auto');
  ui.press(arB, () => toggleAuto());
  foot.append(arB, allB);
  wrap.append(head, list, seeds, foot);
  /* 황금 수확 입구(OUTPOST_YARD.md 5.6): 머리줄 바로 아래 44px 전체 폭 줄. st.avail 이 아니면 DOM 에 없다 — 첫 5분의 카드는 그대로 */
  const bumpB = el('button', 'fm-bump'); bumpB.type = 'button';
  ui.press(bumpB, () => onBump());
  const fxHost = el('div', 'fm-fxh'); R.append(fxHost);
  Q.fx = H.mkFx(fxHost);

  /* ───── 읽기 ───── */
  const now = () => SZF.now();
  function refresh(force){
    let nv = null;
    try{ nv = ops.view(id); }catch(e){ console.error(e); }
    if(!nv) return;
    Q.v = nv;
    paint(force);
  }
  function ghs(){
    const out = [];
    const mods = (root.SZFO && root.SZFO.mod) ? Q.v.base.m.map(m => Z.mod(m, now())) : [];
    mods.forEach(m => { if(m && m.id === 'gh' && m.built) out.push(m); });
    out.sort((a, b) => (a.y - b.y) || (a.x - b.x));
    return out;
  }
  const fmt = ms => SZF.fmtDur(ms);
  const stageOf = tr => !tr ? -1 : (tr.grown >= tr.need - 1e-6 ? 2 : (tr.grown >= tr.need * .45 ? 1 : 0));

  /* ───── 그리기 ───── */
  function buildList(gl){
    list.innerHTML = '';
    Q.slots.clear();
    gl.forEach((m, gi) => {
      const card = el('section', 'fm-gh');
      card.dataset.k = m.x + ',' + m.y;
      const cap = el('div', 'fm-gcap', ic('gh', 18) + '<b class="szf-num">' + (gi + 1) + '</b>');
      const row = el('div', 'fm-row');
      [0, 1].forEach(tr => {
        const b = el('button', 'fm-s'); b.type = 'button';
        b.dataset.x = m.x; b.dataset.y = m.y; b.dataset.tr = tr; b.dataset.k = K(m.x, m.y, tr);
        b.innerHTML = '<span class="pic"></span><span class="fm-dots"><i></i><i></i><i></i></span>' +
          '<span class="fm-tm"><svg viewBox="0 0 26 26" aria-hidden="true"><circle class="bg" cx="13" cy="13" r="10.5"/><circle class="fg" cx="13" cy="13" r="10.5" pathLength="100"/></svg><b class="szf-num"></b></span>';
        b.setAttribute('aria-label', t('op.fm.tray', { n: tr + 1 }));
        b.addEventListener('click', () => onSlotClick(b));
        row.append(b);
        Q.slots.set(b.dataset.k, { b, st: -9, crop: 0 });
      });
      card.append(cap, row);
      list.append(card);
    });
  }
  function paintSlot(S, tr){
    const b = S.b, st = stageOf(tr);
    const need = tr ? tr.need : 0, grown = tr ? tr.grown : 0;
    const key = st + ':' + (tr ? tr.crop : seedPick);
    if(S.key !== key){
      S.key = key;
      const pic = b.querySelector('.pic'); pic.innerHTML = '';
      if(st >= 0){
        const svg = SZF.opArt && SZF.opArt.crop ? SZF.opArt.crop(tr.crop, st) : null;
        if(svg) pic.append(svg);
      } else {                                     /* 빈 트레이: 고른 씨앗이 흐리게 + 더하기 — 한 번 누르면 이게 심긴다 */
        const gh = SZF.opArt && SZF.opArt.crop ? SZF.opArt.crop(seedPick || 1, 2) : null;
        if(gh){ const w = el('span', 'fm-ghost'); w.append(gh); pic.append(w); }
        pic.insertAdjacentHTML('beforeend', '<svg class="fm-plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>');
      }
      b.dataset.st = st < 0 ? 'empty' : st === 2 ? 'ripe' : 'grow';
      b.dataset.crop = tr ? tr.crop : 0;
      if(st === 2){ b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
      [].forEach.call(b.querySelector('.fm-dots').children, (d, i) => d.classList.toggle('on', i <= st));
    }
    const frac = st < 0 ? 0 : clamp(grown / Math.max(1e-6, need), 0, 1);
    const tm = b.querySelector('.fm-tm');
    tm.querySelector('.fg').style.strokeDashoffset = String((100 - frac * 100).toFixed(1));
    tm.hidden = st < 0 || st === 2;
    const s = st < 0 || st === 2 ? '' : fmt(Math.max(0, need - grown) * 60000);       /* 한 시간 미만 m:ss · 이상 N h M m — 허브 서식 하나로 */
    const bt = tm.querySelector('b');
    if(bt.textContent !== s) bt.textContent = s;
    b.setAttribute('aria-label', t('op.fm.tray', { n: +b.dataset.tr + 1 }) + ' · ' + (st < 0 ? t('op.fm.empty') : st === 2 ? t('op.fm.ripe') : t('op.fm.left', { t: s })));
  }
  function paintSeeds(){
    const un = Z.farm.unlocked(Q.v.bs);
    if(!seedPick || un.indexOf(seedPick) < 0) seedPick = un.length ? un[un.length - 1] : 1;
    const C = (SZF.outpostData || {}).CROPS || {};
    if(!seeds.children.length){
      for(let c = 1; c <= 4; c++){
        const b = el('button', 'fm-sd'); b.type = 'button'; b.dataset.c = c;
        const svg = SZF.opArt && SZF.opArt.crop ? SZF.opArt.crop(c, 2) : null;
        b.innerHTML = '<span class="pic"></span><span class="nm"></span><span class="lk">' + ic('lock', 18) + '</span>';
        if(svg) b.querySelector('.pic').append(svg);
        b.querySelector('.nm').textContent = t('op.crop.' + c);
        ui.press(b, () => pickSeed(c));
        seeds.append(b);
      }
    }
    Array.from(seeds.children).forEach(b => {
      const c = +b.dataset.c, ok = un.indexOf(c) >= 0;
      b.classList.toggle('lock', !ok);
      b.classList.toggle('sel', ok && c === seedPick);
      b.setAttribute('aria-pressed', String(ok && c === seedPick));
      b.dataset.need = C[c] ? C[c].hv : 0;
    });
  }
  function paint(force){
    const gl = ghs();
    const keys = gl.map(m => m.x + ',' + m.y).join('|');
    if(force || keys !== Q.keys){ Q.keys = keys; buildList(gl); }
    let ripeN = 0;
    gl.forEach(m => { [0, 1].forEach(tr => { const S = Q.slots.get(K(m.x, m.y, tr)); if(S){ const q = m.trays ? m.trays[tr] : null; paintSlot(S, q); if(stageOf(q) === 2) ripeN++; } }); });
    Q.ripeN = ripeN;
    list.classList.toggle('none', !gl.length);
    const cnt = allB.querySelector('.cnt'); cnt.textContent = ripeN ? String(ripeN) : '';
    allB.classList.toggle('no', !ripeN);
    allB.classList.toggle('hot', ripeN > 0);
    paintSeeds();
    paintBump(gl);
    const cap = Q.v.st && Q.v.st.food ? Q.v.st.food.cap : 0;
    chip.querySelector('b').textContent = String(Math.floor(Q.v.base.f || 0));
    chip.querySelector('u').textContent = cap ? '/' + Math.floor(cap) : '';
    const on = Q.v.bs.ar !== 0;
    arB.classList.toggle('on', on); arB.setAttribute('aria-pressed', String(on));
    if(Q.focus && !Q.focused){ Q.focused = true; const c = list.querySelector('.fm-gh[data-k="' + Q.focus + '"]'); if(c && c.scrollIntoView) c.scrollIntoView({ block: 'center' }); c && c.classList.add('hl'); }
  }

  /* ───── 황금 수확 입구 ───── */
  function bumpState(){
    if(!SZF.opGold || !SZF.opGold.open || !Z.bump || !Q.v || !Q.v.base) return null;
    try{ return Z.bump.state(Q.v.base, Q.v.env, now(), Q.v.bs); }catch(e){ return null; }
  }
  const IDLE_ICON = { power: 'power', water: 'water', crew: 'crew', link: 'link' };
  function idleWord(gl){                         /* 쉬는 온실의 지금 상태 낱말: 전력 · 물 · 일꾼 · 연결 */
    const tiles = (Q.v.st && Q.v.st.tiles) || {};
    for(let i = 0; i < gl.length; i++){
      const st = tiles[gl[i].x + ',' + gl[i].y];
      if(!st || st === 'work') continue;
      if(st === 'link') return 'link';
      if(st.indexOf('idle:') === 0) return st.slice(5);
      return 'off';
    }
    return 'off';
  }
  function paintBump(gl){
    const st = bumpState();
    if(!st || !st.avail){
      if(bumpB.parentNode){ bumpB.remove(); wrap.classList.remove('has-bump'); }
      Q.bumpKey = ''; return;
    }
    const mode = st.active ? 'active' : (st.work ? 'ready' : 'idle');
    let label, icn = 'gold';
    if(mode === 'active') label = t('op.fm.bump', { m: (+st.grow || 1).toFixed(2), h: Math.max(1, Math.ceil(((+st.endMs || 0) - now()) / 3600000)) });
    else label = t('op.gd.title');
    const word = mode === 'idle' ? idleWord(gl) : '';
    if(mode === 'idle') icn = IDLE_ICON[word] || 'gh';
    Q.bumpWord = word;
    const key = mode + '|' + label + '|' + icn;
    if(key !== Q.bumpKey){
      Q.bumpKey = key;
      bumpB.className = 'fm-bump ' + mode;
      bumpB.innerHTML = ic(icn, 24) + '<b class="lb"></b>';
      bumpB.querySelector('.lb').textContent = label;
      bumpB.setAttribute('aria-label', label);
    }
    bumpB.dataset.mode = mode;
    if(!bumpB.parentNode){ wrap.insertBefore(bumpB, list); wrap.classList.add('has-bump'); }
  }
  function onBump(){
    if(Q.busy) return;
    const st = bumpState();
    if(!st || !st.avail) return;
    stopDemo();
    if(!st.active && !st.work){                  /* 쉬는 온실: 놀이를 열지 않고 지금 상태를 한 줄로 */
      H.sfx('opHFail'); H.hap(8); H.wiggle(bumpB);
      const w = Q.bumpWord || 'off';
      ui.toast({ icon: IDLE_ICON[w] || 'gh', text: t('op.st.' + w), ms: 1800 });
      return;
    }
    H.sfx('opHPop'); H.hap(8);
    Q.busy = true;
    const h = SZF.opGold.open(id, { from: 'farm', onDone: () => { Q.busy = false; if(live === Q) refresh(true); } });
    if(!h || live !== Q){ Q.busy = false; return; }
    /* 놀이가 안 열렸으면(시작을 거절당함) busy 를 바로 푼다 */
    if(!SZF.opGold.isOpen()) Q.busy = false;
  }

  /* ───── 누르기 ───── */
  function pickSeed(c){
    const un = Z.farm.unlocked(Q.v.bs);
    if(un.indexOf(c) < 0){
      const need = (((SZF.outpostData || {}).CROPS || {})[c] || {}).hv || 0;
      const have = Q.v.bs.hv | 0;
      H.sfx('opHFail'); H.hap(8);
      ui.toast({ icon: 'lock', text: t('op.fm.locked', { n: Math.max(1, need - have) }), ms: 1800 });
      const b = seeds.querySelector('[data-c="' + c + '"]'); if(b) H.wiggle(b);
      return;
    }
    seedPick = c; try{ root.localStorage && root.localStorage.setItem('szf_op_seed', String(c)); }catch(_){} paintSeeds(); paint(); H.sfx('opHPop');
    const b = seeds.querySelector('[data-c="' + c + '"]'); if(b) H.pop(b, 1.12);
  }
  function slotCenter(b){
    const r = b.getBoundingClientRect(), f = fxHost.getBoundingClientRect();
    return { x: r.left - f.left + r.width / 2, y: r.top - f.top + r.height / 2 };
  }
  function onSlotClick(b){
    if(Q.busy) return;
    if(Q.swept && performance.now() - Q.swept < 350) return;    /* 훑기 직후의 클릭은 훑기가 이미 처리했다 */
    const st = b.dataset.st, x = +b.dataset.x, y = +b.dataset.y, tr = +b.dataset.tr;
    stopDemo();
    if(st === 'empty'){
      const r = ops.plant(id, x, y, tr, seedPick);
      if(r && r.ok){
        Q.any = true;
        H.sfx('opHPlant'); H.hap(12); H.pop(b.querySelector('.pic'), 1.3);
        const c = slotCenter(b); Q.fx.burst(c.x, c.y + 10, 'leaf', 7, { v0: 30, v1: 90, up: 40 }); Q.fx.burst(c.x, c.y + 14, 'dust', 4, { v0: 20, v1: 60 });
        refresh();
      } else { H.deny(r && r.why); H.wiggle(b); }
    } else if(st === 'ripe'){
      doHarvest([{ x, y, tray: tr }]);
    } else {
      H.sfx('opHPop'); H.wiggle(b);
    }
  }
  function toggleAuto(){
    const on = Q.v.bs.ar !== 0;
    const r = ops.setAuto(!on);
    if(r && r.ok){ H.sfx('opHPop'); H.hap(6); refresh(); H.pop(arB, 1.08); }
    else H.deny(r && r.why);
  }
  function harvestAll(){
    if(Q.busy) return;
    const rp = Z.farm.ripe(Q.v.base, Q.v.env, now());
    if(!rp.length){ H.deny('none'); H.wiggle(allB); return; }
    stopDemo();
    doHarvest(rp.map(r => ({ x: r.x, y: r.y, tray: r.tray })), true);
  }

  /* ───── 훑기 ───── */
  function slotAt(cx, cy){
    const els = D.elementsFromPoint ? D.elementsFromPoint(cx, cy) : [D.elementFromPoint(cx, cy)];
    for(let i = 0; i < els.length; i++){ const e = els[i]; if(e && e.classList && e.classList.contains('fm-s')) return e; }
    return null;
  }
  function onDown(ev){
    if(Q.busy || Q.sw) return;                       /* 두 번째 손가락은 무시 — 진행 중인 훑기를 덮어쓰지 않는다(S-F6) */
    const b = slotAt(ev.clientX, ev.clientY);
    if(!b || b.dataset.st !== 'ripe') return;
    Q.sw = { id: ev.pointerId, set: new Map(), moved: false, last: [ev.clientX, ev.clientY], n: 0, fxAt: 0 };
    try{ list.setPointerCapture(ev.pointerId); }catch(_){}
    stopDemo();
    try{ if(SZF.audio && SZF.audio.unlock) SZF.audio.unlock(); }catch(_){}
    mark(b);
    autoScroll();
  }
  function mark(b){
    if(!Q.sw || b.dataset.st !== 'ripe' || Q.sw.set.has(b.dataset.k)) return;
    Q.sw.set.set(b.dataset.k, { x: +b.dataset.x, y: +b.dataset.y, tray: +b.dataset.tr, b });
    b.classList.add('pick');
    Q.sw.n++;
    H.sfx('opHSweep'); H.hap(5);
    const pic = b.querySelector('.pic'); H.pop(pic, 1.5);
    const c = slotCenter(b);
    Q.fx.burst(c.x, c.y, 'glint', 5, { v0: 30, v1: 100 }); Q.fx.burst(c.x, c.y, 'coin', 3, { v0: 40, v1: 110, up: 90 }); Q.fx.ring(c.x, c.y, '#ffd86b', 30);
  }
  function sweepAt(x, y){
    const s = Q.sw; if(!s) return;
    const a = s.last, dx = x - a[0], dy = y - a[1], n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 14));
    for(let i = 1; i <= n; i++){ const b = slotAt(a[0] + dx * i / n, a[1] + dy * i / n); if(b) mark(b); }
    s.last = [x, y]; s.moved = true;
  }
  function onMove(ev){
    const s = Q.sw; if(!s || s.id !== ev.pointerId) return;
    ev.preventDefault();
    sweepAt(ev.clientX, ev.clientY);
    const now = performance.now();
    if(now - s.fxAt > 60){                           /* 손가락이 지나는 자리에 반짝이 — 과일이 길을 따라 터지는 느낌 */
      s.fxAt = now;
      const fh = fxHost.getBoundingClientRect();
      Q.fx.burst(ev.clientX - fh.left, ev.clientY - fh.top, 'glint', 1, { v0: 10, v1: 40, up: 10 });
    }
  }
  /* 손가락이 목록 위·아래 끝 가까이 가면 목록이 저절로 밀린다 — 멀리 있는 트레이까지 한 번에 훑는다 */
  function autoScroll(){
    if(Q.asRaf) return;
    const step = () => {
      Q.asRaf = 0;
      const s = Q.sw; if(!s || live !== Q || D.hidden) return;
      const r = list.getBoundingClientRect(), y = s.last[1], zone = 58;
      let v = 0;
      if(y < r.top + zone) v = -Math.min(16, (r.top + zone - y) * .32);
      else if(y > r.bottom - zone) v = Math.min(16, (y - (r.bottom - zone)) * .32);
      if(v && Math.abs(v) > .5){
        const before = list.scrollTop; list.scrollTop = before + v;
        if(list.scrollTop !== before) sweepAt(s.last[0], s.last[1]);      /* 밀린 만큼 손가락 아래 트레이가 바뀌었다 */
      }
      Q.asRaf = requestAnimationFrame(step);
    };
    Q.asRaf = requestAnimationFrame(step);
  }
  function endSweep(ev, commit){
    const s = Q.sw; if(!s || s.id !== ev.pointerId) return;
    Q.sw = null;
    if(Q.asRaf){ cancelAnimationFrame(Q.asRaf); Q.asRaf = 0; }
    try{ list.releasePointerCapture(ev.pointerId); }catch(_){}
    Q.swept = performance.now();
    const picks = Array.from(s.set.values());
    picks.forEach(p => p.b.classList.remove('pick'));
    if(commit && picks.length) doHarvest(picks.map(p => ({ x: p.x, y: p.y, tray: p.tray })));
  }
  list.addEventListener('pointerdown', onDown);
  list.addEventListener('pointermove', onMove);
  list.addEventListener('pointerup', ev => endSweep(ev, true));
  list.addEventListener('pointercancel', ev => endSweep(ev, false));       /* 시스템 제스처로 끊겼다 — 거두지 않고 접는다(S-F6) */

  /* ───── 거두기 확정 ───── */
  function doHarvest(picks, all){
    if(Q.busy) return;
    const before = new Map();
    picks.forEach(p => { const S = Q.slots.get(K(p.x, p.y, p.tray)); if(S){ const m = Q.v.base.m; before.set(K(p.x, p.y, p.tray), { rect: S.b.getBoundingClientRect(), crop: +S.b.dataset.crop }); } });
    const r = ops.harvest(id, picks);
    if(!r || !r.ok){
      H.deny(r && r.why);
      picks.forEach(p => { const S = Q.slots.get(K(p.x, p.y, p.tray)); if(S) H.wiggle(S.b); });
      return;
    }
    Q.any = true; Q.got += (r.got || []).length;
    const got = r.got || [];
    H.sfxOp('opHarvest'); H.hap(got.length > 2 ? [10, 30, 14] : 12);
    const cr = chip.getBoundingClientRect(), fh = fxHost.getBoundingClientRect();
    const tx = cr.left - fh.left + 22, ty = cr.top - fh.top + cr.height / 2;
    got.forEach((g, i) => {
      const bf = before.get(K(g.x, g.y, g.tray)); if(!bf) return;
      const sx = bf.rect.left - fh.left + bf.rect.width / 2, sy = bf.rect.top - fh.top + bf.rect.height / 2;
      T(() => flyFruit(g.crop, sx, sy, tx, ty, () => { chipPop(i); }), ui.calm ? 0 : i * 80);
      T(() => { Q.fx.burst(sx, sy, 'leaf', 6, { v0: 40, v1: 120, up: 60 }); Q.fx.burst(sx, sy, 'coin', 4, { v0: 30, v1: 100, up: 80 }); }, ui.calm ? 0 : i * 80);
    });
    if(r.dat > 0) T(() => ui.toast({ icon: 'dat', text: t('op.fm.first'), ms: 2200 }), 260);
    if(r.blocked && r.blocked.length){
      T(() => ui.toast({ icon: 'food', text: t('op.why.cap'), ms: 1800 }), 320);
      r.blocked.forEach(p => { const S = Q.slots.get(K(p.x, p.y, p.tray)); if(S) H.wiggle(S.b); });
    }
    refresh();
  }
  function flyFruit(crop, sx, sy, tx, ty, done){
    const f = el('div', 'fm-fly'); f.style.left = sx + 'px'; f.style.top = sy + 'px';
    const svg = SZF.opArt && SZF.opArt.crop ? SZF.opArt.crop(crop || 1, 2) : null; if(svg) f.append(svg);
    fxHost.append(f);
    const dx = tx - sx, dy = ty - sy;
    if(!f.animate || ui.calm){ f.remove(); done(); return; }
    const a = f.animate([
      { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1 },
      { transform: 'translate(calc(-50% + ' + (dx * .35) + 'px),calc(-50% + ' + (dy * .35 - 46) + 'px)) scale(1.3)', opacity: 1, offset: .38 },
      { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(.5)', opacity: .9 }
    ], { duration: 640, easing: 'cubic-bezier(.4,.1,.5,1)' });
    a.onfinish = () => { f.remove(); if(live === Q) done(); };
    a.oncancel = () => { f.remove(); };
  }
  function chipPop(i){
    H.pop(chip, 1.16); H.pick(i); H.hap(4);                  /* 한 알씩 들어갈 때마다 한 음 위로 */
    const cr = chip.getBoundingClientRect(), fh = fxHost.getBoundingClientRect();
    Q.fx.burst(cr.left - fh.left + 22, cr.top - fh.top + cr.height / 2, 'glint', 4, { v0: 20, v1: 70 });
  }

  /* ───── 유령 손가락 ───── */
  function stopDemo(){ if(Q.fg){ Q.fg.stop(); } }
  function startDemo(){
    if(Q.demoed || Q.busy) return;
    const ripe = Array.from(Q.slots.values()).filter(S => S.b.dataset.st === 'ripe');
    if(!ripe.length) return;
    Q.demoed = true;
    if(!Q.fg) Q.fg = H.finger(R);
    Q.fg.drag(() => {
      const rr = R.getBoundingClientRect();
      const rp = Array.from(Q.slots.values()).filter(S => S.b.dataset.st === 'ripe');
      if(!rp.length) return [];
      const pts = rp.map(S => { const r = S.b.getBoundingClientRect(); return { x: r.left - rr.left + r.width / 2, y: r.top - rr.top + r.height / 2 }; });
      if(pts.length === 1){ const p = pts[0]; return [{ x: p.x - 36, y: p.y }, { x: p.x + 36, y: p.y }]; }
      pts.sort((a, b) => (a.y - b.y) || (a.x - b.x));
      return pts;
    }, { seg: 380, delay: 100, gap: 900 });
  }

  paint(true);
  const fitWide = () => { try{ R.classList.toggle('wide', H.size(L).wide); }catch(_){} if(Q.fx) Q.fx.resize(); };
  fitWide();
  if(root.ResizeObserver){ Q.ro = new root.ResizeObserver(fitWide); Q.ro.observe(L.body); }
  const tick = setInterval(() => { if(live !== Q || D.hidden || Q.sw) return; refresh(); }, 1000);
  Q.timers.push(tick);
  const onVis = () => { if(!D.hidden && live === Q) refresh(); };
  D.addEventListener('visibilitychange', onVis);
  if(sweepMode || (ripe0.length && !((Q.v.bs.hv | 0) > 0))) T(startDemo, sweepMode ? 700 : 1200);
  return Q.handle;

  function closed(){
    const q = live; if(!q) return;
    live = null;
    q.timers.forEach(clearTimeout); q.timers.forEach(clearInterval);
    if(q.asRaf) cancelAnimationFrame(q.asRaf);
    if(q.ro){ try{ q.ro.disconnect(); }catch(_){} }
    D.removeEventListener('visibilitychange', onVis);
    try{ q.fg && q.fg.destroy(); }catch(_){}
    try{ q.fx && q.fx.destroy(); }catch(_){}
    try{ if(typeof o.onDone === 'function') o.onDone(q.any ? { got: q.got } : null); }catch(e){ console.error(e); }
  }
}

SZF.opFarm = { open, sweep, isOpen: () => !!live, close(){ if(live) live.L.close(); }, _state: () => live };
if(typeof module !== 'undefined' && module.exports) module.exports = SZF.opFarm;
})();
