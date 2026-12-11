/* 증인 등록 — 조종사 고르기 → 후원 연합 고르기. (DESIGN §1 규칙 11·13, SIEGE §1·§12)
   · 첫 출격 전에 한 번(세 번 탭: 조종사 확인 → 옆으로 넘기기(선택) → 시작). 기존 저장은 연합전 탭을 처음 열 때 연합 고르기만.
   · 기지 > 설정에서 언제든 다시. 연합은 성능 차이가 없다 — 후원 띠 색·말을 거는 대표·편만 달라진다.
   · 규칙(첫 변경 무료·주말은 다음 월요일·시즌에 한 번)은 10-core.js(SZF.econ.setBloc)가 갖는다. 여기는 화면뿐. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui){ return; }
const ui = SZF.ui, h = ui.h, press = ui.press;
const BLOCS = ['commons', 'league', 'assembly', 'choir'];
const SEEN_BLOC = 1024;      /* war.seen 비트 — 연합전 탭에서 연합 고르기를 한 번 보였다 */

SZF.i18n.add({
  ko: { 'wt.reg': '증인 등록', 'wt.sp': '후원 연합 고르기', 'wt.pilot': '조종사 고르기', 'wt.blocs': '연합 — 같은 시계를 쓰는 사람들.',
    'wt.hi': '어서 와요. 증인 등록부터 해요.', 'wt.pick': '이 조종사로', 'wt.start': '이 연합으로 시작', 'wt.switch': '이 연합으로 바꾸기', 'wt.mine': '지금 후원 연합',
    'wt.lock': '{n}일 뒤 바꿀 수 있어요', 'wt.later': '다음 월요일부터 적용돼요', 'wt.changed': '후원 연합을 바꿨어요', 'wt.prev': '이전 연합', 'wt.next': '다음 연합',
    'wt.set': '증인', 'wt.set.p': '조종사', 'wt.set.s': '후원 연합', 'wt.none': '아직 안 골랐어요', 'wt.pend': '{n}일 뒤 {b}', 'wt.lockn': '시즌에 한 번만 바꿀 수 있어요 · {n}일 뒤 가능', 'wt.free': '첫 변경은 무료예요',
    'wt.trait.kai': '침착한 손. 곧은 항로를 좋아해.', 'wt.trait.sena': '눈이 빨라. 틈을 먼저 봐.',
    'wt.role.commons': '의장', 'wt.role.league': '중개인', 'wt.role.assembly': '대변인', 'wt.role.choir': '선창자' },
  en: { 'wt.reg': 'Witness Licence', 'wt.sp': 'Choose a Sponsor', 'wt.pilot': 'Choose a Pilot', 'wt.blocs': 'Blocs: people who share one clock.',
    'wt.hi': 'Welcome. Let us register you first.', 'wt.pick': 'This pilot', 'wt.start': 'Start with this bloc', 'wt.switch': 'Switch to this bloc', 'wt.mine': 'Current sponsor',
    'wt.lock': 'You can switch in {n} days', 'wt.later': 'Takes effect next Monday', 'wt.changed': 'Sponsor changed', 'wt.prev': 'Previous bloc', 'wt.next': 'Next bloc',
    'wt.set': 'Witness', 'wt.set.p': 'Pilot', 'wt.set.s': 'Sponsor', 'wt.none': 'Not chosen yet', 'wt.pend': '{b} in {n} days', 'wt.lockn': 'One change per season · again in {n} days', 'wt.free': 'First change is free',
    'wt.trait.kai': 'Steady hands. Likes a straight lane.', 'wt.trait.sena': 'Quick eyes. Sees the gap first.',
    'wt.role.commons': 'Moderator', 'wt.role.league': 'Factor', 'wt.role.assembly': 'Speaker', 'wt.role.choir': 'Cantor' },
  ja: { 'wt.reg': '証人登録', 'wt.sp': 'スポンサー連合を選ぶ', 'wt.pilot': 'パイロットを選ぶ', 'wt.blocs': '連合――同じ時計を使う人たち。',
    'wt.hi': 'ようこそ。まず証人登録をしましょう。', 'wt.pick': 'このパイロットで', 'wt.start': 'この連合で始める', 'wt.switch': 'この連合に変える', 'wt.mine': '今のスポンサー',
    'wt.lock': '{n}日後に変更できます', 'wt.later': '次の月曜から反映されます', 'wt.changed': 'スポンサー連合を変えました', 'wt.prev': '前の連合', 'wt.next': '次の連合',
    'wt.set': '証人', 'wt.set.p': 'パイロット', 'wt.set.s': 'スポンサー', 'wt.none': '未選択', 'wt.pend': '{n}日後に{b}', 'wt.lockn': 'シーズンに1回のみ変更可 · {n}日後', 'wt.free': '最初の変更は無料です',
    'wt.trait.kai': '落ち着いた手。直線の航路が好き。', 'wt.trait.sena': '目が速い。隙間を先に見る。',
    'wt.role.commons': '議長', 'wt.role.league': '仲買人', 'wt.role.assembly': '報道官', 'wt.role.choir': '先唱者' },
  zh: { 'wt.reg': '见证人登记', 'wt.sp': '选择赞助联盟', 'wt.pilot': '选择飞行员', 'wt.blocs': '联盟——共用同一块时钟的人。',
    'wt.hi': '欢迎。先来做见证人登记吧。', 'wt.pick': '选这位', 'wt.start': '以此联盟开始', 'wt.switch': '改为此联盟', 'wt.mine': '当前赞助联盟',
    'wt.lock': '{n}天后可更换', 'wt.later': '下周一起生效', 'wt.changed': '已更换赞助联盟', 'wt.prev': '上一个联盟', 'wt.next': '下一个联盟',
    'wt.set': '见证人', 'wt.set.p': '飞行员', 'wt.set.s': '赞助联盟', 'wt.none': '尚未选择', 'wt.pend': '{n}天后换为{b}', 'wt.lockn': '每赛季只能更换一次 · {n}天后可换', 'wt.free': '首次更换免费',
    'wt.trait.kai': '手很稳。喜欢笔直的航线。', 'wt.trait.sena': '眼睛快。先看见缝隙。',
    'wt.role.commons': '议长', 'wt.role.league': '中介人', 'wt.role.assembly': '发言人', 'wt.role.choir': '领唱' },
  es: { 'wt.reg': 'Licencia de testigo', 'wt.sp': 'Elige un patrocinador', 'wt.pilot': 'Elige piloto', 'wt.blocs': 'Bloques: gente que comparte un reloj.',
    'wt.hi': 'Bienvenido. Primero, tu registro.', 'wt.pick': 'Este piloto', 'wt.start': 'Empezar con este bloque', 'wt.switch': 'Cambiar a este bloque', 'wt.mine': 'Patrocinador actual',
    'wt.lock': 'Podrás cambiar en {n} días', 'wt.later': 'Vale desde el próximo lunes', 'wt.changed': 'Patrocinador cambiado', 'wt.prev': 'Bloque anterior', 'wt.next': 'Bloque siguiente',
    'wt.set': 'Testigo', 'wt.set.p': 'Piloto', 'wt.set.s': 'Patrocinador', 'wt.none': 'Sin elegir', 'wt.pend': '{b} en {n} días', 'wt.lockn': 'Un cambio por temporada · de nuevo en {n} días', 'wt.free': 'El primer cambio es gratis',
    'wt.trait.kai': 'Pulso firme. Le gusta la ruta recta.', 'wt.trait.sena': 'Ojo rápido. Ve el hueco primero.',
    'wt.role.commons': 'Moderador', 'wt.role.league': 'Intermediario', 'wt.role.assembly': 'Portavoz', 'wt.role.choir': 'Cantor' },
  pt: { 'wt.reg': 'Licença de testemunha', 'wt.sp': 'Escolha um patrocinador', 'wt.pilot': 'Escolha o piloto', 'wt.blocs': 'Blocos: gente que divide um relógio.',
    'wt.hi': 'Bem-vindo. Primeiro, o seu registro.', 'wt.pick': 'Este piloto', 'wt.start': 'Começar com este bloco', 'wt.switch': 'Trocar para este bloco', 'wt.mine': 'Patrocinador atual',
    'wt.lock': 'Você poderá trocar em {n} dias', 'wt.later': 'Vale a partir da próxima segunda', 'wt.changed': 'Patrocinador trocado', 'wt.prev': 'Bloco anterior', 'wt.next': 'Próximo bloco',
    'wt.set': 'Testemunha', 'wt.set.p': 'Piloto', 'wt.set.s': 'Patrocinador', 'wt.none': 'Não escolhido', 'wt.pend': '{b} em {n} dias', 'wt.lockn': 'Uma troca por temporada · de novo em {n} dias', 'wt.free': 'A primeira troca é grátis',
    'wt.trait.kai': 'Mão firme. Gosta de rota reta.', 'wt.trait.sena': 'Olho rápido. Vê a brecha primeiro.',
    'wt.role.commons': 'Moderador', 'wt.role.league': 'Intermediário', 'wt.role.assembly': 'Porta-voz', 'wt.role.choir': 'Cantor' }
});

const T = (k, v) => SZF.t(k, v);
const L = o => SZF.L(o);
const sfx = n => { try{ SZF.audio && SZF.audio.sfx && SZF.audio.sfx(n); }catch(_){} };
const safe = (fn, d) => { try{ return fn(); }catch(e){ console.error(e); return d; } };
const DAY = 86400e3;

/* 큰 그림 높이: 화면 높이의 1/4 안팎(120~210px) — 작은 폰에서 머리가 잘리지 않게 */
const heroH = () => Math.round(Math.max((root.innerHeight || 800) < 520 ? 72 : 120, Math.min(210, (root.innerHeight || 800) * 0.25)));
/* 연합 카드의 큰 그림: 키가 큰 폰(700px 넘는 만큼)에서는 남는 세로를 그림이 쓴다 — 점과 단추 사이가 비지 않게. 640px 이하에서는 위와 같다 */
const blocHeroH = () => { const H_ = root.innerHeight || 800; return Math.round(Math.max(H_ < 520 ? 72 : 120, Math.min(340, H_ * 0.25 + Math.max(0, H_ - 700) * 0.75))); };

/* 오늘 며칠 남았나(시각이 아니라 날 수) */
function daysUntilWeek(w){
  const c = SZF.core;
  return Math.max(1, Math.ceil((c.weekStartMs(w) - SZF.now()) / DAY));
}

/* 처음 보이는 카드: 초대 링크의 ?bloc= → 없으면 기기마다 고정된 무작위(저장 created 에서 뽑는다 — 모두가 같은 카드로 시작하지 않게) */
function firstCard(){
  const m = /[?&]bloc=([a-z]+)/.exec((root.location && root.location.search) || '');
  if(m && BLOCS.indexOf(m[1]) >= 0) return BLOCS.indexOf(m[1]);
  let seed = 0;
  safe(() => { seed = SZF.save.get().created || 0; });
  if(!seed) seed = SZF.now();
  return SZF.util.fnv1a32('szf-bloc|' + seed) % BLOCS.length;
}

const hasBloc = () => !!safe(() => SZF.econ.bloc(), null);
const srvLock = () => { const hk = SZF.traces && SZF.traces.blocHook; return (hk && hk.lock && hk.lock()) || 0; };

/* ───────── 걸음 1: 조종사 ───────── */
function stepPilot(sc, o){
  return new Promise(res => {
    const C = SZF.cast;
    let sel = C.pilot();
    const box = h('div', { class: 'szf-wt' });
    const top = h('div', { class: 'szf-wt-top' });
    if(o.first) top.append(h('div', { class: 'szf-wt-hi' }, ui.face('bora', 'smile', 52, { head: true, ring: true }), h('p', { text: T('wt.hi') })));
    top.append(h('h2', { class: 'szf-ttl', text: T('wt.pilot') }), h('span', { class: 'szf-dim', text: T('wt.reg') }));
    const row = h('div', { class: 'szf-wt-pcs' });
    const cards = C.PILOTS.map(id => {
      const c = C.get(id);
      const tr = T('wt.trait.' + id);
      const b = h('button', { class: 'szf-wt-pc', 'data-id': id, style: { '--fc': c.hex } },
        h('div', { class: 'pic' }, ui.hero(id, heroH())),
        h('b', { class: 'szf-ttl', text: L(c.name) }),
        tr !== 'wt.trait.' + id ? h('span', { text: tr }) : null);
      press(b, () => { sel = id; sfx('tap'); paint(); });
      row.append(b);
      return b;
    });
    const go = h('button', { class: 'szf-btn pri big szf-wt-go', text: T('wt.pick') });
    function paint(){ cards.forEach(b => { const on = b.dataset.id === sel; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
    press(go, () => {
      safe(() => SZF.save.commit(s => { s.set.pilot = sel; }));
      res(sel);
    });
    paint();
    sc.cancel = () => res(null);
    box.append(top, row, h('div', { class: 'sp' }), go);
    sc.body.replaceChildren(box);
  });
}

/* ───────── 걸음 2: 후원 연합(한 번에 한 장) ───────── */
function stepBloc(sc, o){
  return new Promise(res => {
    const C = SZF.cast, D_ = SZF.data;
    let idx = firstCard();
    const box = h('div', { class: 'szf-wt' });
    const top = h('div', { class: 'szf-wt-top' }, h('h2', { class: 'szf-ttl', text: T('wt.sp') }), h('span', { class: 'szf-dim', text: T('wt.blocs') }));
    const stage = h('div', { class: 'szf-wt-stage' });
    const card = h('div', { class: 'szf-wt-bc', 'aria-live': 'polite' });
    const prev = h('button', { class: 'szf-ib szf-wt-ar l', 'aria-label': T('wt.prev'), html: SZF.icon('next', 22) });
    const next = h('button', { class: 'szf-ib szf-wt-ar r', 'aria-label': T('wt.next'), html: SZF.icon('next', 22) });
    stage.append(prev, card, next);
    const dots = h('div', { class: 'szf-wt-dots', role: 'tablist' });
    const dotEls = BLOCS.map((b, k) => {
      const d = h('button', { class: 'd', role: 'tab', 'aria-label': L(D_.BLOCS[b].name), html: SZF.emblem(b, 18) });
      press(d, () => go(k));
      dots.append(d); return d;
    });
    const btn = h('button', { class: 'szf-btn pri big szf-wt-go' });
    const note = h('p', { class: 'szf-wt-note szf-dim' });
    function paint(dir){
      const b = BLOCS[idx], B = D_.BLOCS[b], vid = C.voiceOf(b), vc = C.get(vid);
      const st = SZF.econ.blocState();
      card.style.setProperty('--fc', B.hex);
      card.className = 'szf-wt-bc' + (dir ? ' sl' + (dir > 0 ? 'r' : 'l') : '');
      void card.offsetWidth;
      card.replaceChildren(
        h('div', { class: 'pic' }, ui.hero(vid, blocHeroH())),
        h('div', { class: 'who' }, h('span', { class: 'rl', text: T('wt.role.' + b) }), h('b', { class: 'szf-ttl', text: vc ? L(vc.name) : '' })),
        h('div', { class: 'bn', html: SZF.emblem(b, 22) + '<b class="szf-ttl"></b>' }),
        h('p', { class: 'mo', text: L(B.motto) }),
        h('p', { class: 'wl', text: L(B.welcome) }));
      card.querySelector('.bn b').textContent = L(B.name);
      dotEls.forEach((d, k) => { d.classList.toggle('on', k === idx); d.setAttribute('aria-selected', k === idx ? 'true' : 'false'); });
      /* 단추 */
      const cur = st.id;
      let label = T(cur ? 'wt.switch' : 'wt.start'), dis = false;
      if(cur === b && !st.next){ label = T('wt.mine'); dis = true; }
      else if(!st.canChange){ label = T('wt.lock', { n: daysUntilWeek(st.unlockWeek) }); dis = true; }
      else if(cur && srvLock()){ label = T('wt.lock', { n: daysUntilWeek(srvLock()) }); dis = true; }     /* 서버가 잠겼다고 답했다(로그인한 사람은 서버가 기준) */
      btn.textContent = label; btn.disabled = dis;
      note.textContent = (cur && st.freeLeft) ? T('wt.free') : '';
      note.hidden = !note.textContent;
    }
    function go(k, dir){
      const n = ((k % BLOCS.length) + BLOCS.length) % BLOCS.length;
      const d = dir != null ? dir : (n > idx ? 1 : -1);
      if(n === idx) return;
      idx = n; sfx('tap'); paint(d);
    }
    press(prev, () => go(idx - 1, -1));
    press(next, () => go(idx + 1, 1));
    press(btn, async () => {
      /* 이미 소속이 있고 로그인해 서버가 켜져 있으면 서버를 지난다(서버가 기준). 아니면 기기 안에서만 */
      const hk = SZF.traces && SZF.traces.blocHook;
      let r;
      if(hk && SZF.econ.blocState().id && hk.active()){ btn.disabled = true; r = await hk.change(BLOCS[idx]); btn.disabled = false; }
      else r = SZF.econ.setBloc(BLOCS[idx]);
      if(r.ok){
        sfx('found');
        if(r.eff > 0) ui.toast({ icon: 'clock', text: T('wt.later'), ms: 2600 });
        else if(o.change) ui.toast({ icon: 'check', text: T('wt.changed') });
        res(BLOCS[idx]);
      } else { sfx('deny'); paint(); }
    });
    /* 옆으로 넘기기 */
    let x0 = null, y0 = 0;
    stage.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
    const up = e => {
      if(x0 == null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if(Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) go(idx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', () => { x0 = null; });
    sc.body.addEventListener('keydown', e => {
      if(e.key === 'ArrowLeft') go(idx - 1, -1); else if(e.key === 'ArrowRight') go(idx + 1, 1);
    });
    paint(0);
    box.append(top, stage, dots, note, btn);   /* 스테이지가 남는 세로를 쓴다 — 점과 단추 사이가 비지 않게 */
    sc.body.replaceChildren(box);
    sc.cancel = () => res(null);
  });
}

/* 증인 등록 한 판. opts: {first(첫 출격 전: 닫을 수 없다), pilot(조종사 걸음 포함), bloc(연합 걸음 포함), change} → Promise<{pilot, bloc}> */
let busy = null;
function open(opts){
  opts = opts || {};
  if(busy) return busy;
  const sc = ui.screen({ cls: 'szf-wt-screen', dismiss: !opts.first, sfx: false, onBack: opts.first ? (() => {}) : null });
  let cancelled = false;
  sc.closed.then(() => { cancelled = true; if(sc.cancel) sc.cancel(); });
  const out = { pilot: null, bloc: null };
  busy = (async () => {
    try{
      if(opts.pilot !== false) { out.pilot = await stepPilot(sc, opts); if(cancelled) return out; }
      if(opts.bloc !== false){ out.bloc = await stepBloc(sc, opts); }
    } finally {
      if(!cancelled) sc.close();
      busy = null;
    }
    return out;
  })();
  return busy;
}

/* 첫 출격 전(제목 화면 → 출격): 조종사 + 후원 연합. 이미 정해졌으면 바로 지나간다 */
function first(){
  if(hasBloc()) return Promise.resolve(null);
  return open({ first: true, pilot: true, bloc: true });
}

/* 연합전 탭: 소속이 없는 저장이 처음 열었을 때 한 번 */
function offerOnWar(){
  if(hasBloc() || busy) return;
  const sv = safe(() => SZF.save.get().war.seen | 0, 0);
  if(sv & SEEN_BLOC) return;
  safe(() => SZF.save.commit(s => { s.war.seen |= SEEN_BLOC; }));
  open({ pilot: false, bloc: true }).then(() => { try{ ui.tabs.rerender(); }catch(_){} });
}

/* 설정 시트에 넣는 두 줄 */
function settingsBlock(after){
  const C = SZF.cast, D_ = SZF.data;
  const wrap = h('div', { class: 'szf-wt-set' });
  wrap.append(h('div', { class: 'szf-mt-lab', html: SZF.icon('users', 16) + '<b></b>' }));
  wrap.querySelector('b').textContent = T('wt.set');
  const rows = h('div', { class: 'szf-mt-rows' });
  const pid = C.pilot(), pc = C.get(pid);
  const r1 = h('button', { class: 'szf-mt-row', type: 'button' },
    ui.face(pid, 'smile', 38, { head: true, ring: ui.blocHex() }),
    h('span', { class: 'szf-grow rl', text: T('wt.set.p') }), h('span', { class: 'szf-dim', text: pc ? L(pc.name) : '' }),
    h('span', { class: 'szf-mt-chev', html: SZF.icon('next', 16) }));
  press(r1, async () => { await open({ pilot: true, bloc: false }); if(after) after(); });
  const st = SZF.econ.blocState();
  const B = st.id && D_.BLOCS[st.id];
  const sub = [];
  if(st.next) sub.push(T('wt.pend', { n: daysUntilWeek(st.eff), b: L(D_.BLOCS[st.next].name) }));
  else if(!st.canChange) sub.push(T('wt.lockn', { n: daysUntilWeek(st.unlockWeek) }));
  else if(srvLock()) sub.push(T('wt.lockn', { n: daysUntilWeek(srvLock()) }));
  else if(st.id && st.freeLeft) sub.push(T('wt.free'));
  const r2 = h('button', { class: 'szf-mt-row', type: 'button' },
    h('span', { class: 'ri', html: B ? SZF.emblem(st.id, 22) : SZF.icon('hub', 20) }),
    h('span', { class: 'szf-grow' }, h('span', { class: 'rl', text: T('wt.set.s') }), sub.length ? h('span', { class: 'szf-wt-sub szf-dim', text: sub[0] }) : null),
    h('span', { class: 'szf-dim', text: B ? L(B.name) : T('wt.none') }),
    h('span', { class: 'szf-mt-chev', html: SZF.icon('next', 16) }));
  press(r2, async () => { await open({ pilot: false, bloc: true, change: true }); if(after) after(); });
  rows.append(r1, r2);
  wrap.append(rows);
  return wrap;
}

SZF.witness = { open, first, offerOnWar, settingsBlock, startCard: firstCard, SEEN_BLOC };
})();
