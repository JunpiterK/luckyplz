/* 화면 뼈대 — 호스트·탭·윗줄·시트·토스트·뒤로가기. 화면 모듈(41 흐름 · 42 지도 · 43 거점/기지 · 50 전쟁)은
   DOM 을 직접 body 에 붙이지 않고 여기 것만 쓴다: 층(z)과 뒤로가기 순서가 한 곳에서 정해져야 서로 가리지 않는다.
   캔버스 부모에 touchstart preventDefault 를 걸지 않는다 — 모달 버튼이 폰에서만 안 눌리는 함정(CLAUDE.md)을 피하려는 것. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined'){ return; }
const D = document;

/* ── 작은 도구 ── */
function h(tag, attrs){
  const e = D.createElement(tag);
  if(attrs) for(const k in attrs){
    const v = attrs[k];
    if(v == null || v === false) continue;
    if(k === 'class') e.className = v;
    else if(k === 'html') e.innerHTML = v;
    else if(k === 'text') e.textContent = v;
    else if(k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if(k === 'on'){ for(const ev in v) e.addEventListener(ev, v[ev]); }
    else if(k === 'press') press(e, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for(let i = 2; i < arguments.length; i++){
    const c = arguments[i];
    if(c == null || c === false) continue;
    if(Array.isArray(c)) c.forEach(x => { if(x != null && x !== false) e.append(x); });
    else e.append(c);
  }
  return e;
}
/* 탭 한 번 = 한 번만. 0.25초 안의 겹친 클릭은 버린다(터치+합성 클릭, 연타로 시트 두 장 열림 방지). */
function press(el, fn){
  let last = 0;
  el.addEventListener('click', function(ev){
    const now = performance.now();
    if(now - last < 250) return;
    last = now;
    if(el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    try{ SZF.audio && SZF.audio.unlock && SZF.audio.unlock(); }catch(_){}
    if(el.dataset.quiet == null){ try{ SZF.audio && SZF.audio.sfx && SZF.audio.sfx('tap'); }catch(_){} }
    fn.call(el, ev);
  });
  return el;
}
const sfx = name => { try{ SZF.audio && SZF.audio.sfx && SZF.audio.sfx(name); }catch(_){} };
const t = (k, v) => (SZF.t ? SZF.t(k, v) : k);

/* 뼈대가 쓰는 낱말 — 다른 모듈이 같은 키를 다시 등록해도 뜻이 같으면 무방하다 */
if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{ 'tab.map':'은하', 'ui.locked':'아직 잠겨 있어요', 'ui.yes':'좋아요', 'ui.no':'아니요', 'res.prp':'추진제', 'res.aly':'합금', 'res.dat':'관측 데이터' },
  en:{ 'tab.map':'Map', 'ui.locked':'Locked for now', 'ui.yes':'OK', 'ui.no':'No', 'res.prp':'Propellant', 'res.aly':'Alloys', 'res.dat':'Science data' },
  ja:{ 'tab.map':'銀河', 'ui.locked':'まだロック中', 'ui.yes':'OK', 'ui.no':'いいえ', 'res.prp':'推進剤', 'res.aly':'合金', 'res.dat':'観測データ' },
  zh:{ 'tab.map':'星图', 'ui.locked':'尚未解锁', 'ui.yes':'好的', 'ui.no':'不', 'res.prp':'推进剂', 'res.aly':'合金', 'res.dat':'观测数据' },
  es:{ 'tab.map':'Mapa', 'ui.locked':'Aún bloqueado', 'ui.yes':'Vale', 'ui.no':'No', 'res.prp':'Propelente', 'res.aly':'Aleaciones', 'res.dat':'Datos' },
  pt:{ 'tab.map':'Mapa', 'ui.locked':'Ainda bloqueado', 'ui.yes':'OK', 'ui.no':'Não', 'res.prp':'Propelente', 'res.aly':'Ligas', 'res.dat':'Dados' },
});

const mq = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
const ui = SZF.ui = {
  h, press,
  el: null, col: null, hosts: {},
  /* 저사양: 흐림(backdrop-filter)·상시 애니메이션을 줄인다 */
  lo: ((navigator.hardwareConcurrency || 8) <= 4) || ((navigator.deviceMemory || 8) <= 3),
  calm: !!(mq && mq.matches),
};

/* ── 뒤로가기: 열린 층을 위에서부터 닫는다. 층 하나 = 기록 한 칸 ── */
const stack = [];
let ignorePop = 0;
ui.route = {
  /* fn = 뒤로가기로 닫힐 때 부를 함수. opts.can===false 면 닫지 않고 opts.onBack 만 부른다(비행 중 = 일시정지). */
  push(fn, opts){
    const ent = { fn, can: !(opts && opts.can === false), onBack: opts && opts.onBack };
    stack.push(ent);
    try{ history.pushState({ szf: stack.length }, ''); }catch(_){}
    return ent;
  },
  drop(ent, fromPop){
    const i = stack.indexOf(ent);
    if(i < 0) return;
    stack.splice(i, 1);
    if(!fromPop){ ignorePop++; try{ history.back(); }catch(_){ ignorePop--; } }
  },
  depth(){ return stack.length; },
};
/* Esc = 뒤로가기(맨 위 층을 닫는다) */
root.addEventListener('keydown', function(e){
  if(e.key === 'Escape' && stack.length && !e.defaultPrevented){ try{ history.back(); }catch(_){} }
});
root.addEventListener('popstate', function(){
  if(ignorePop > 0){ ignorePop--; return; }
  const ent = stack[stack.length - 1];
  if(!ent) return;
  if(!ent.can){
    try{ history.pushState({ szf: stack.length }, ''); }catch(_){}
    if(ent.onBack) ent.onBack();
    return;
  }
  ent.fn();
});

/* ── 뼈대 ── */
ui.mount = function(){
  if(ui.el) return ui;
  const el = ui.el = D.getElementById('szf');
  if(ui.lo) el.classList.add('lo');
  if(ui.calm) el.classList.add('calm');
  const H = ui.hosts;
  const col = ui.col = h('div', { class: 'szf-col' },
    H.stage  = h('div', { class: 'szf-h-stage', id: 'szfStage' }),
    H.view   = h('div', { class: 'szf-h-view', id: 'szfView', hidden: true }),
    H.top    = h('div', { class: 'szf-h-top', id: 'szfTop' }),
    H.float  = h('div', { class: 'szf-h-float', id: 'szfFloat' }),
    H.tabs   = h('nav', { class: 'szf-h-tabs', id: 'szfTabs' }),
    H.sheets = h('div', { class: 'szf-h-sheets', id: 'szfSheets' }),
    H.over   = h('div', { class: 'szf-h-over', id: 'szfOver' }),
    H.fx     = h('div', { class: 'szf-h-fx', id: 'szfFx' }),
    H.flight = h('div', { class: 'szf-h-flight', id: 'szfFlight', hidden: true }),
    H.toast  = h('div', { class: 'szf-h-toast', id: 'szfToast' })
  );
  ui.wide = h('div', { class: 'szf-wide' });
  const boot = D.getElementById('szfBoot');
  el.insertBefore(col, boot || null);
  el.insertBefore(ui.wide, col);
  if(boot) col.append(boot);        /* 부팅 제목은 기둥 안에서 걷힌다 */
  buildTop();
  buildTabs();
  if(SZF.on){
    SZF.on('save', () => { ui.top.refresh(); });
    SZF.on('lang', () => { buildTop(); buildTabs(); ui.tabs.rerender(); });
  }
  return ui;
};
ui.bootDone = function(){
  const b = D.getElementById('szfBoot');
  if(!b) return;
  b.classList.add('off');
  setTimeout(() => b.remove(), 600);
};
/* 윗줄·탭·떠 있는 버튼을 한꺼번에 감춘다(제목·비행·전쟁 방) */
ui.chrome = function(on){
  ui.el.classList.toggle('nochrome', !on);
};
/* 몰입 화면(비행·전쟁 방)에서는 사이트 공용 독(전체화면·? 버튼)을 접는다 */
ui.immersive = function(on){
  try{ if(root.LpChrome && root.LpChrome.setPlaying) root.LpChrome.setPlaying(on ? true : null); }catch(_){}
};
/* PC 양옆 흐린 배경 */
ui.wideScene = function(url){
  if(ui.wide && url){ ui.wide.style.backgroundImage = 'url(' + url + ')'; ui.wide.style.setProperty('--ws', 'url(' + url + ')'); }
};

/* ── 윗줄: 자원 3개 ── */
const RES = ['prp', 'aly', 'dat'];
const chipEl = {};
function buildTop(){
  const H = ui.hosts.top;
  if(!H) return;
  H.innerHTML = '';
  const row = h('div', { class: 'szf-top-res' });
  RES.forEach(r => {
    const c = chipEl[r] = h('button', { class: 'szf-chip ' + r, 'data-res': r, 'aria-label': t('res.' + r), html: SZF.icon(r, 15) + '<b class="szf-num">0</b>' });
    press(c, () => ui.toast({ icon: r, text: t('res.' + r) }));
    row.append(c);
  });
  ui.top.slot = h('div', { class: 'szf-top-slot' });     /* 오른쪽 자리: 화면 모듈이 작은 버튼을 넣는다 */
  H.append(row, ui.top.slot);
  /* 도움말(게임 소개 글) — 사이트 공용 독은 허브 화면을 가려서 감췄고(40-ui.css), 그 '?' 를 여기로 옮겼다 */
  ui.top.help = h('button', { class: 'szf-ib', 'aria-label': 'help', html: SZF.icon('info', 20), press: () => {
    try{ if(root.LpHelp && root.LpHelp.open) root.LpHelp.open(); }catch(_){}
  } });
  ui.top.slot.append(ui.top.help);
  ui.top.refresh(true);
}
const shown = { prp: 0, aly: 0, dat: 0 };
ui.top = {
  slot: null,
  refresh(instant){
    if(!SZF.save) return;
    const res = SZF.save.get().res || {};
    RES.forEach(r => {
      const c = chipEl[r];
      if(!c) return;
      const to = Math.floor(res[r] || 0), b = c.querySelector('b');
      if(instant || ui.calm || shown[r] === to){ b.textContent = SZF.fmt ? SZF.fmt(to) : to; shown[r] = to; return; }
      ui.tween(b, shown[r], to, 500);
      c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
      shown[r] = to;
    });
  },
  anchor(r){ const c = chipEl[r]; return c ? c.getBoundingClientRect() : null; },
};

/* ── 탭 ── */
const TAB = Object.create(null);   /* 프로토타입 없음 — ?dev=constructor 같은 값이 탭으로 읽히지 않게 */
let curTab = 'map';
/* 지도 탭은 뼈대가 등록한다 — 화면 모듈이 하나도 안 떠도 지도는 선다 */
TAB.map = { id: 'map', icon: 'map', label: 'tab.map', order: 1 };
ui.tabs = {
  /* def: {id, icon, label(i18n 키), order, render(el)?, onShow?, onHide?, locked?() → false | 안내 문자열} — 'map' 탭은 render 없이 지도(무대)를 보인다 */
  register(def){ TAB[def.id] = def; if(ui.el) buildTabs(); },
  current(){ return curTab; },
  show(id, force){
    const def = TAB[id];
    if(!def) return false;
    const why = def.locked && def.locked();
    if(why){ sfx('deny'); ui.toast({ icon: 'lock', text: why === true ? t('ui.locked') : why }); return false; }
    if(id === curTab && !force) return true;
    const prev = TAB[curTab];
    if(prev && prev.onHide) try{ prev.onHide(); }catch(e){ console.error(e); }
    curTab = id;
    const V = ui.hosts.view;
    V.innerHTML = '';
    V.scrollTop = 0;
    V.hidden = (id === 'map');
    if(SZF.stage && SZF.stage.show) SZF.stage.show(id === 'map' ? 'map' : 'none');
    ui.hosts.float.hidden = (id !== 'map');
    if(def.render && id !== 'map'){ try{ def.render(V); }catch(e){ console.error(e); } }
    if(def.onShow) try{ def.onShow(); }catch(e){ console.error(e); }
    mark();
    if(SZF.emit) SZF.emit('tab', id);
    return true;
  },
  /* 지금 탭을 다시 그린다(저장이 바뀐 뒤) */
  rerender(){
    const def = TAB[curTab];
    if(def && def.render && curTab !== 'map'){
      const V = ui.hosts.view, y = V.scrollTop;
      V.innerHTML = '';
      try{ def.render(V); }catch(e){ console.error(e); }
      V.scrollTop = y;
    }
    mark();
  },
  refresh(){ buildTabs(); },
  badge(id, on){ const b = ui.hosts.tabs && ui.hosts.tabs.querySelector('[data-tab="' + id + '"]'); if(b) b.classList.toggle('dot', !!on); },
};
function mark(){
  const H = ui.hosts.tabs;
  if(!H) return;
  H.querySelectorAll('.szf-tab').forEach(b => {
    const def = TAB[b.dataset.tab];
    b.classList.toggle('on', b.dataset.tab === curTab);
    b.classList.toggle('lock', !!(def && def.locked && def.locked()));
  });
}
function buildTabs(){
  const H = ui.hosts.tabs;
  if(!H) return;
  const dots = {};
  H.querySelectorAll('.szf-tab.dot').forEach(b => { dots[b.dataset.tab] = 1; });
  H.innerHTML = '';
  Object.values(TAB).sort((a, b) => (a.order || 0) - (b.order || 0)).forEach(def => {
    const b = h('button', { class: 'szf-tab' + (dots[def.id] ? ' dot' : ''), 'data-tab': def.id,
      html: '<span class="ic">' + SZF.icon(def.icon, 22) + '</span><span class="lb">' + t(def.label) + '</span><span class="lk">' + SZF.icon('lock', 12) + '</span>' });
    press(b, () => ui.tabs.show(def.id));
    H.append(b);
  });
  mark();
}

/* ── 층: 바닥 시트 · 전체 화면 ── */
let topUp = 0;
/* 층이 떠 있는 동안 그 뒤(은하·탭·윗줄)와 아래층은 초점·읽기 대상에서 뺀다 — 키보드 사용자가 뒤 화면을 헤매지 않게 */
function syncInert(){
  const Hs = ui.hosts;
  if(!Hs || !Hs.sheets) return;
  const live = Array.prototype.filter.call(Hs.sheets.children, n => !n.classList.contains('out') && !n.hasAttribute('data-closing'));
  const any = live.length > 0 || !!ui.flying;   // 비행 중에는 허브 전체가 잠긴다(키보드 포커스가 가려진 지도 위를 걷지 않게)
  [Hs.stage, Hs.view, Hs.top, Hs.float, Hs.tabs].forEach(n => { if(n){ if(any) n.setAttribute('inert', ''); else n.removeAttribute('inert'); } });
  /* 호스트 밖(col 직속)에 떠 있는 지도 층 조각도 같이 잠근다 — 시트 아래에 가려진 채 Tab 으로 닿으면 안 된다(개척지 안내 줄) */
  if(ui.col) Array.prototype.forEach.call(ui.col.children, n => { if(n.classList.contains('szf-op-hint')){ if(any) n.setAttribute('inert', ''); else n.removeAttribute('inert'); } });
  live.forEach((n, i) => { if(i < live.length - 1) n.setAttribute('inert', ''); else n.removeAttribute('inert'); });
  /* 사이트 메신저 단추는 허브 밖(body)에 있어 inert 가 안 닿는다 — 층이 떠 있는 동안 Tab 순서에서만 뺀다(누르는 것은 그대로) */
  const ml = D.getElementById('lpMessengerLauncher');
  if(ml){ if(any) ml.setAttribute('tabindex', '-1'); else ml.removeAttribute('tabindex'); }
}
function layer(kind, opts){
  opts = opts || {};
  const wrap = h('div', { class: 'szf-layer ' + kind + (opts.cls ? ' ' + opts.cls : '') });
  const body = h('div', { class: kind === 'sheet' ? 'szf-sheet' : 'szf-screen' });
  let veil = null;
  if(kind === 'sheet'){
    veil = h('div', { class: 'szf-veil' });
    wrap.append(veil);
    if(opts.grab !== false) body.append(h('div', { class: 'szf-grab' }));
  }
  wrap.append(body);
  const prevFocus = D.activeElement;
  (opts.host || ui.hosts.sheets).append(wrap);
  syncInert();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    wrap.classList.add('in');
    // 키보드로 연 층은 첫 단추로 초점이 들어가야 한다(주 단추 우선) — 안 그러면 Tab 을 수십 번 눌러야 닿는다
    if(!wrap.contains(D.activeElement)){
      const f = body.querySelector('.szf-btn.pri:not([disabled])') || body.querySelector('button:not([disabled]),[tabindex="0"]');
      if(f && f.focus) try{ f.focus({ preventScroll: true }); }catch(_){}
    }
  }));
  let done = false, resolve;
  const closed = new Promise(r => { resolve = r; });
  let ent = null;
  /* opts.top: 이 층이 떠 있는 동안 윗줄(자원)을 층 위로 올린다 — 결과 화면에서 자원이 날아가 쌓이는 걸 보여 주려는 것 */
  if(opts.top){ topUp++; ui.el.classList.add('topup'); }
  function close(result, fromPop){
    if(done) return;
    done = true;
    if(opts.top && --topUp <= 0){ topUp = 0; ui.el.classList.remove('topup'); }
    wrap.classList.remove('in');
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), ui.calm ? 10 : 280);
    wrap.setAttribute('inert', '');
    setTimeout(syncInert, 0);
    if(prevFocus && prevFocus.focus && D.contains(prevFocus)) setTimeout(() => { if(!prevFocus.closest('[inert]')) try{ prevFocus.focus({ preventScroll: true }); }catch(_){} }, 0);
    ui.route.drop(ent, fromPop);
    if(opts.onClose) try{ opts.onClose(result); }catch(e){ console.error(e); }
    resolve(result);
  }
  const can = opts.dismiss !== false;
  ent = ui.route.push(() => close(undefined, true), can ? null : { can: false, onBack: opts.onBack });
  if(veil && can) press(veil, () => close());
  if(veil) veil.dataset.quiet = '';
  if(kind === 'sheet' && can){            /* 아래로 끌어내려 닫기 */
    let y0 = null, dy = 0;
    const grab = body.querySelector('.szf-grab');
    const start = e => { y0 = (e.touches ? e.touches[0] : e).clientY; dy = 0; body.style.transition = 'none'; };
    const move = e => { if(y0 == null) return; dy = Math.max(0, (e.touches ? e.touches[0] : e).clientY - y0); body.style.transform = 'translateY(' + dy + 'px)'; };
    const end = () => { if(y0 == null) return; y0 = null; body.style.transition = ''; body.style.transform = ''; if(dy > 90) close(); };
    if(grab){
      grab.addEventListener('touchstart', start, { passive: true });
      grab.addEventListener('touchmove', move, { passive: true });
      grab.addEventListener('touchend', end);
    }
  }
  if(opts.sfx !== false) sfx('open');
  return { el: wrap, body, close, closed };
}
/* 바닥 시트. opts: {cls, dismiss(기본 true), onBack, onClose, grab, host} → {el, body, close(result), closed:Promise} */
ui.syncInert = syncInert;
ui.sheet = opts => layer('sheet', opts);
/* 전체 화면 층(제목·결과·전쟁 방) */
ui.screen = opts => layer('screen', opts);

/* ── 토스트 ── */
let toastT = 0;
ui.toast = function(o){
  if(typeof o === 'string') o = { text: o };
  const H = ui.hosts.toast;
  if(!H) return;
  H.innerHTML = '';
  const el = h('div', { class: 'szf-toast' + (o.cls ? ' ' + o.cls : ''), html: (o.icon ? SZF.icon(o.icon, 18) : '') + '<span></span>' });
  el.querySelector('span').textContent = o.text || '';
  H.append(el);
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, o.ms || 1900);
};

/* ── 확인 창 ── */
ui.confirm = function(o){
  return new Promise(res => {
    const L = layer('sheet', { cls: 'dlg', grab: false, onClose: r => res(!!r) });
    L.body.append(
      o.title ? h('h3', { class: 'szf-ttl', text: o.title }) : null,
      o.text ? h('p', { class: 'szf-dim', text: o.text }) : null,
      h('div', { class: 'szf-row' },
        h('button', { class: 'szf-btn', text: o.no || t('ui.no'), press: () => L.close(false) }),
        h('button', { class: 'szf-btn pri', text: o.yes || t('ui.yes'), press: () => L.close(true) }))
    );
  });
};

/* ── 숫자 올라가기 ── */
ui.tween = function(el, from, to, ms, fmt){
  fmt = fmt || (SZF.fmt || String);
  if(ui.calm || !ms){ el.textContent = fmt(to); return Promise.resolve(); }
  return new Promise(res => {
    const t0 = performance.now();
    (function step(now){
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(from + (to - from) * e));
      if(k < 1 && el.isConnected) requestAnimationFrame(step); else { el.textContent = fmt(to); res(); }
    })(t0);
  });
};

/* ── 자주 쓰는 조각 ── */
/* 별 3개. v = 개수(0~3) 또는 opts.mask 가 참이면 3비트 마스크 */
ui.stars = function(v, size, opts){
  const on = i => (opts && opts.mask) ? !!(v >> i & 1) : i < v;
  let s = '<span class="szf-stars">';
  for(let i = 0; i < 3; i++) s += on(i) ? SZF.icon('starf', size || 16, 'on') : SZF.icon('star', size || 16);
  return s + '</span>';
};
/* 자원 칩들. obj {prp,aly,dat}; opts.plus → '+12', opts.all → 0 도 보인다 */
ui.res = function(obj, opts){
  let s = '';
  RES.forEach(r => {
    const n = Math.floor((obj && obj[r]) || 0);
    if(!n && !(opts && opts.all)) return;
    s += '<span class="szf-chip ' + r + '">' + SZF.icon(r, 14) + '<b class="szf-num">' + ((opts && opts.plus && n > 0) ? '+' : '') + (SZF.fmt ? SZF.fmt(n) : n) + '</b></span>';
  });
  return s;
};
/* 인물 얼굴. who = 인물 id(kai sena bora theo neri kesi haru ode · a-<연합> 아바타), expr = 표정표 칸.
   기본은 정사각 '가슴 위' 한 칸 그대로. opts.head = 머리만 확대한 동그란 교신 창(작은 크기용), opts.ring = 인물 색 테두리.
   표정표의 칸은 정사각이고 얼굴 자리가 모든 칸에서 같다(CAST_ART §3) — 그래서 칸을 늘이지 않고 확대·자르기만 한다.
   그림이 아직 없으면(url null) 인물 색 고리 + 이름 머리글자. */
const EXPR_OK = ['smile', 'happy', 'wow', 'cheer', 'shock', 'hooray', 'grin', 'oops', 'worry', 'cry', 'salute', 'wince'];
ui.face = function(who, expr, size, opts){
  opts = opts || {};
  size = Math.round(size || 96);
  const C = SZF.cast, c = C && C.get ? C.get(who) : null;
  const hex = (c && c.hex) || '#9AA6B8';
  const url = C && C.url ? C.url(who) : null;
  const cls = 'szf-face' + (opts.head ? ' head' : '') + (opts.ring ? ' ring' : '') + (url ? '' : ' fb');
  const el = h('div', { class: cls, style: { width: size + 'px', height: size + 'px', '--fc': hex } });
  if(who) el.setAttribute('data-who', who);
  if(typeof opts.ring === 'string') el.style.setProperty('--rc', opts.ring);
  if(!url){
    const nm = c && c.name ? String(SZF.L(c.name) || '') : '';
    el.append(h('b', { text: nm ? nm.charAt(0).toUpperCase() : '?', style: { fontSize: Math.round(size * .46) + 'px' } }));
    el.setAttribute('role', 'img'); if(nm) el.setAttribute('aria-label', nm);
    return el;
  }
  const cell = C.cell(EXPR_OK.indexOf(expr) >= 0 ? expr : 'smile');
  const px = cell[0] / 3 * 100 + '% ' + cell[1] / 2 * 100 + '%';
  /* 머리 창: 칸의 x 15~85% · y 2~72% 를 원 전체로 — 칸 전체를 size/0.7 로 키우고 (−15%, −2%) 만큼 당긴다 */
  const big = opts.head ? size / 0.7 : size;
  const inner = h('i', { class: 'szf-face-i', style: {
    width: big + 'px', height: big + 'px', backgroundImage: 'url(' + url + ')', backgroundPosition: px,
    left: opts.head ? (-0.15 * big) + 'px' : '0', top: opts.head ? (-0.02 * big) + 'px' : '0'
  } });
  el.append(inner);
  if(c && c.name){ el.setAttribute('role', 'img'); el.setAttribute('aria-label', String(SZF.L(c.name) || '')); }
  return el;
};
/* 지금 조종사 id · 후원 연합 색(없으면 중립 회색 — 성능과 무관한 표식일 뿐) */
ui.pilotId = function(){ try{ return SZF.cast.pilot(); }catch(e){ return 'kai'; } };
ui.blocHex = function(){
  try{
    const b = SZF.econ && SZF.econ.bloc && SZF.econ.bloc();
    const x = b && SZF.data && SZF.data.BLOCS && SZF.data.BLOCS[b];
    if(x && x.hex) return x.hex;
  }catch(e){ /* 소속 없음 */ }
  return '#9AA6B8';
};
/* 크게 보이는 그림(제목·증인 등록). hero 그림(3:4)이 있으면 그 비율 그대로, 없으면 기본 표정 한 칸(1:1). 늘이지 않는다. */
ui.hero = function(who, hpx){
  hpx = Math.round(hpx || 240);
  const C = SZF.cast, hr = C && C.hero ? C.hero(who) : null;
  if(!hr || !hr.w || !hr.h) return ui.face(who, 'smile', hpx);
  const c = C.get(who);
  const el = h('div', { class: 'szf-hero', style: { height: hpx + 'px', width: Math.round(hpx * hr.w / hr.h) + 'px', backgroundImage: 'url(' + hr.url + ')', '--fc': (c && c.hex) || '#9AA6B8' } });
  if(c && c.name){ el.setAttribute('role', 'img'); el.setAttribute('aria-label', String(SZF.L(c.name) || '')); }
  return el;
};
/* 얻은 자원이 윗줄 칩으로 날아간다. from = DOMRect 또는 요소 */
ui.fly = function(from, gained){
  if(!from || !gained) return;
  const r0 = from.getBoundingClientRect ? from.getBoundingClientRect() : from;
  const host = ui.hosts.over, base = ui.col.getBoundingClientRect();
  RES.forEach((r, ri) => {
    const n = Math.floor(gained[r] || 0), to = ui.top.anchor(r);
    if(n <= 0 || !to || ui.calm) return;
    const k = Math.min(6, Math.max(2, Math.round(Math.log2(n + 1))));
    for(let i = 0; i < k; i++){
      const d = h('div', { class: 'szf-fly ' + r, html: SZF.icon(r, 16) });
      const x0 = r0.left + r0.width / 2 - base.left + (Math.random() - .5) * 40, y0 = r0.top + r0.height / 2 - base.top + (Math.random() - .5) * 24;
      const x1 = to.left + to.width / 2 - base.left, y1 = to.top + to.height / 2 - base.top;
      d.style.left = x0 + 'px'; d.style.top = y0 + 'px';
      host.append(d);
      const a = d.animate([
        { transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1, offset: .2 },
        { transform: 'translate(calc(-50% + ' + (x1 - x0) + 'px),calc(-50% + ' + (y1 - y0) + 'px)) scale(.7)', opacity: .9 },
      ], { duration: 620 + i * 70 + ri * 60, delay: i * 55, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
      a.onfinish = () => d.remove();
    }
  });
  setTimeout(() => sfx('coin'), 420);
};
})();
