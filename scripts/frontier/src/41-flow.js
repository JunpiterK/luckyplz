/* 은하 개척 — 흐름 (SZF.flow · SZF.flight)
   제목 → (출격) 목적지 시트 → 비행 다리(iframe) → 결과 → 거점 → 지도 / 섹터 도약 시트 / 오늘의 임무 칩.
   · 규칙은 전부 SZF.econ 이 한다(별 계산·보상·잠금). 여기서는 그리고, 누르고, 비행 페이지와 메시지를 주고받을 뿐이다.
   · 저장은 SZF.econ / SZF.save.commit 로만. localStorage 를 직접 만지지 않는다.
   · 다른 모듈(stage·meta)은 이 파일보다 늦게 로드된다 — 부를 때마다 SZF.stage / SZF.meta 를 다시 읽고, 없으면 건너뛴다.
   · 비행 다리 약속(DESIGN §3): 비행 → szf:ready{mv,cv} → 허브 szf:start{c} → … szf:result. 같은 출처 + e.source === iframe.contentWindow 만 믿는다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined') return;
const D = document;

/* ── 낱말 ── */
if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{
    'fl.logo':'스페이스-Z', 'fl.sub':'은하 개척', 'fl.cont':'이어서',
    'fl.live.pods':'보급 포드 {n}개 도착', 'fl.live.full':'창고가 가득 찼어요', 'fl.live.harvest':'거점 수확 가능', 'fl.live.daily':'오늘의 임무 도착',
    'fl.sound':'소리', 'fl.lang':'언어',
    'fl.g.tr':'버티기', 'fl.g.lk':'연결', 'fl.g.gz':'스치기', 'fl.g.fv':'열병', 'fl.g.cb':'콤보', 'fl.g.bs':'보스', 'fl.g.pr':'연료 비행', 'fl.g.ir':'적은 캡슐', 'fl.g.al':'둘 다',
    'fl.c.win':'클리어', 'fl.c.hearts':'생명', 'fl.c.hits':'무피격', 'fl.c.hitsn':'피격', 'fl.c.graze':'스치기', 'fl.c.links':'연결', 'fl.c.combo':'콤보', 'fl.c.fever':'열병', 'fl.c.fuel':'연료',
    'fl.hearts':'생명', 'fl.time':'시간', 'fl.fuel':'시작 연료', 'fl.mut.dust':'먼지', 'fl.mut.cold':'차가운 연료',
    'fl.best':'최고 기록', 'fl.first':'첫 클리어', 'fl.replay':'다시 {p}%', 'fl.mercy':'회수 드론', 'fl.fict':'가상의 세계', 'fl.daily':'오늘의 임무', 'fl.boss':'보스',
    'fl.lock.soon':'곧 열려요', 'fl.lock.sec':'섹터 {n}로 도약해야 해요', 'fl.lock.prev':'먼저 ‘{name}’ 클리어',
    'fl.pause':'일시정지', 'fl.resume':'계속', 'fl.giveup':'포기', 'fl.wait':'비행을 불러오는 중…',
    'fl.err.title':'출격 준비가 늦어요', 'fl.err.text':'다시 해 볼까요? 미션은 그대로예요.',
    'fl.rec.title':'기록하지 못했어요', 'fl.rec.text':'이 비행은 저장되지 않았어요. 다시 해 볼까요?',
    'fl.res.fail':'캡슐 회수 완료', 'fl.next':'다음', 'fl.map':'지도', 'fl.mercy.next':'다음엔 회수 드론이 도와요',
    'fl.jump':'도약', 'fl.gate.far':'앞 섹터부터 열어요', 'fl.gate.fin':'앞 섹터 마지막 미션', 'fl.gate.prp':'추진제', 'fl.gate.stars':'별', 'fl.jump.fail':'아직 도약할 수 없어요'
  },
  en:{
    'fl.logo':'SPACE-Z', 'fl.sub':'Galaxy Frontier', 'fl.cont':'Continue',
    'fl.live.pods':'{n} supply pods landed', 'fl.live.full':'Storage is full', 'fl.live.harvest':'Colonies ready to harvest', 'fl.live.daily':'Daily mission is in',
    'fl.sound':'Sound', 'fl.lang':'Language',
    'fl.g.tr':'Survive', 'fl.g.lk':'Link', 'fl.g.gz':'Graze', 'fl.g.fv':'Fever', 'fl.g.cb':'Combo', 'fl.g.bs':'Boss', 'fl.g.pr':'Fuel run', 'fl.g.ir':'Few pods', 'fl.g.al':'Both',
    'fl.c.win':'Clear', 'fl.c.hearts':'Hearts', 'fl.c.hits':'No hits', 'fl.c.hitsn':'Hits', 'fl.c.graze':'Graze', 'fl.c.links':'Links', 'fl.c.combo':'Combo', 'fl.c.fever':'Fever', 'fl.c.fuel':'Fuel',
    'fl.hearts':'Hearts', 'fl.time':'Time', 'fl.fuel':'Start fuel', 'fl.mut.dust':'Dust', 'fl.mut.cold':'Cold fuel',
    'fl.best':'Best', 'fl.first':'First clear', 'fl.replay':'Replay {p}%', 'fl.mercy':'Tow drone', 'fl.fict':'Fictional world', 'fl.daily':'Daily mission', 'fl.boss':'Boss',
    'fl.lock.soon':'Opens soon', 'fl.lock.sec':'Jump to sector {n} first', 'fl.lock.prev':'Clear "{name}" first',
    'fl.pause':'Paused', 'fl.resume':'Resume', 'fl.giveup':'Give up', 'fl.wait':'Loading the flight…',
    'fl.err.title':'Launch is slow', 'fl.err.text':'Try again? Your mission is untouched.',
    'fl.rec.title':'Could not record this', 'fl.rec.text':'This flight was not saved. Try again?',
    'fl.res.fail':'Capsule recovered', 'fl.next':'Next', 'fl.map':'Map', 'fl.mercy.next':'Next try, a tow drone helps',
    'fl.jump':'Jump', 'fl.gate.far':'Open the sector before it first', 'fl.gate.fin':'Last mission before it', 'fl.gate.prp':'Propellant', 'fl.gate.stars':'Stars', 'fl.jump.fail':'Cannot jump yet'
  },
  ja:{
    'fl.logo':'スペースZ', 'fl.sub':'銀河開拓', 'fl.cont':'続ける',
    'fl.live.pods':'補給ポッド{n}個が到着', 'fl.live.full':'倉庫がいっぱい', 'fl.live.harvest':'拠点を回収できる', 'fl.live.daily':'今日のミッション',
    'fl.sound':'サウンド', 'fl.lang':'言語',
    'fl.g.tr':'生き残る', 'fl.g.lk':'連結', 'fl.g.gz':'かすめる', 'fl.g.fv':'フィーバー', 'fl.g.cb':'コンボ', 'fl.g.bs':'ボス', 'fl.g.pr':'燃料飛行', 'fl.g.ir':'カプセル少なめ', 'fl.g.al':'両方',
    'fl.c.win':'クリア', 'fl.c.hearts':'ライフ', 'fl.c.hits':'被弾なし', 'fl.c.hitsn':'被弾', 'fl.c.graze':'かすめ', 'fl.c.links':'連結', 'fl.c.combo':'コンボ', 'fl.c.fever':'フィーバー', 'fl.c.fuel':'燃料',
    'fl.hearts':'ライフ', 'fl.time':'時間', 'fl.fuel':'開始燃料', 'fl.mut.dust':'塵', 'fl.mut.cold':'冷えた燃料',
    'fl.best':'ベスト', 'fl.first':'初クリア', 'fl.replay':'再挑戦 {p}%', 'fl.mercy':'回収ドローン', 'fl.fict':'架空の世界', 'fl.daily':'今日のミッション', 'fl.boss':'ボス',
    'fl.lock.soon':'近日公開', 'fl.lock.sec':'先にセクター{n}へ', 'fl.lock.prev':'先に「{name}」をクリア',
    'fl.pause':'一時停止', 'fl.resume':'再開', 'fl.giveup':'あきらめる', 'fl.wait':'飛行を読み込み中…',
    'fl.err.title':'出撃の準備が遅れています', 'fl.err.text':'もう一度？ミッションは消費されません。',
    'fl.rec.title':'記録できませんでした', 'fl.rec.text':'この飛行は保存されませんでした。',
    'fl.res.fail':'カプセル回収完了', 'fl.next':'次へ', 'fl.map':'マップ', 'fl.mercy.next':'次は回収ドローンが助けます',
    'fl.jump':'ジャンプ', 'fl.gate.far':'前のセクターから', 'fl.gate.fin':'前セクターの最終ミッション', 'fl.gate.prp':'推進剤', 'fl.gate.stars':'星', 'fl.jump.fail':'まだジャンプできません'
  },
  zh:{
    'fl.logo':'太空Z', 'fl.sub':'银河开拓', 'fl.cont':'继续',
    'fl.live.pods':'{n} 个补给舱已到', 'fl.live.full':'仓库已满', 'fl.live.harvest':'据点可收取', 'fl.live.daily':'今日任务',
    'fl.sound':'声音', 'fl.lang':'语言',
    'fl.g.tr':'坚持', 'fl.g.lk':'连接', 'fl.g.gz':'擦过', 'fl.g.fv':'狂热', 'fl.g.cb':'连击', 'fl.g.bs':'首领', 'fl.g.pr':'燃料飞行', 'fl.g.ir':'胶囊较少', 'fl.g.al':'两者',
    'fl.c.win':'通关', 'fl.c.hearts':'生命', 'fl.c.hits':'零受击', 'fl.c.hitsn':'受击', 'fl.c.graze':'擦过', 'fl.c.links':'连接', 'fl.c.combo':'连击', 'fl.c.fever':'狂热', 'fl.c.fuel':'燃料',
    'fl.hearts':'生命', 'fl.time':'时间', 'fl.fuel':'初始燃料', 'fl.mut.dust':'尘埃', 'fl.mut.cold':'冷燃料',
    'fl.best':'最佳', 'fl.first':'首次通关', 'fl.replay':'重玩 {p}%', 'fl.mercy':'回收无人机', 'fl.fict':'虚构世界', 'fl.daily':'今日任务', 'fl.boss':'首领',
    'fl.lock.soon':'即将开放', 'fl.lock.sec':'先跃迁到星区 {n}', 'fl.lock.prev':'先通关“{name}”',
    'fl.pause':'已暂停', 'fl.resume':'继续', 'fl.giveup':'放弃', 'fl.wait':'正在加载飞行…',
    'fl.err.title':'出击准备较慢', 'fl.err.text':'再试一次？任务不会被消耗。',
    'fl.rec.title':'未能记录', 'fl.rec.text':'这次飞行没有保存。',
    'fl.res.fail':'胶囊已回收', 'fl.next':'下一步', 'fl.map':'星图', 'fl.mercy.next':'下次有回收无人机帮忙',
    'fl.jump':'跃迁', 'fl.gate.far':'先开启前一个星区', 'fl.gate.fin':'前一星区最后任务', 'fl.gate.prp':'推进剂', 'fl.gate.stars':'星', 'fl.jump.fail':'暂时无法跃迁'
  },
  es:{
    'fl.logo':'SPACE-Z', 'fl.sub':'Frontera Galáctica', 'fl.cont':'Continuar',
    'fl.live.pods':'{n} cápsulas de suministro', 'fl.live.full':'Almacén lleno', 'fl.live.harvest':'Bases listas para recoger', 'fl.live.daily':'Misión diaria lista',
    'fl.sound':'Sonido', 'fl.lang':'Idioma',
    'fl.g.tr':'Aguantar', 'fl.g.lk':'Enlazar', 'fl.g.gz':'Rozar', 'fl.g.fv':'Fiebre', 'fl.g.cb':'Combo', 'fl.g.bs':'Jefe', 'fl.g.pr':'Vuelo de combustible', 'fl.g.ir':'Pocas cápsulas', 'fl.g.al':'Ambos',
    'fl.c.win':'Ganar', 'fl.c.hearts':'Vidas', 'fl.c.hits':'Sin golpes', 'fl.c.hitsn':'Golpes', 'fl.c.graze':'Roces', 'fl.c.links':'Enlaces', 'fl.c.combo':'Combo', 'fl.c.fever':'Fiebre', 'fl.c.fuel':'Combustible',
    'fl.hearts':'Vidas', 'fl.time':'Tiempo', 'fl.fuel':'Combustible inicial', 'fl.mut.dust':'Polvo', 'fl.mut.cold':'Combustible frío',
    'fl.best':'Mejor', 'fl.first':'Primera vez', 'fl.replay':'Repetir {p}%', 'fl.mercy':'Dron de rescate', 'fl.fict':'Mundo ficticio', 'fl.daily':'Misión diaria', 'fl.boss':'Jefe',
    'fl.lock.soon':'Próximamente', 'fl.lock.sec':'Salta antes al sector {n}', 'fl.lock.prev':'Supera antes «{name}»',
    'fl.pause':'En pausa', 'fl.resume':'Seguir', 'fl.giveup':'Rendirse', 'fl.wait':'Cargando el vuelo…',
    'fl.err.title':'El despegue tarda', 'fl.err.text':'¿Reintentar? La misión sigue intacta.',
    'fl.rec.title':'No se pudo registrar', 'fl.rec.text':'Este vuelo no se guardó.',
    'fl.res.fail':'Cápsula recuperada', 'fl.next':'Siguiente', 'fl.map':'Mapa', 'fl.mercy.next':'La próxima, un dron te ayuda',
    'fl.jump':'Saltar', 'fl.gate.far':'Abre antes el sector previo', 'fl.gate.fin':'Última misión previa', 'fl.gate.prp':'Propelente', 'fl.gate.stars':'Estrellas', 'fl.jump.fail':'Aún no se puede saltar'
  },
  pt:{
    'fl.logo':'SPACE-Z', 'fl.sub':'Fronteira Galáctica', 'fl.cont':'Continuar',
    'fl.live.pods':'{n} cápsulas de suprimento', 'fl.live.full':'Armazém cheio', 'fl.live.harvest':'Bases prontas para coletar', 'fl.live.daily':'Missão diária pronta',
    'fl.sound':'Som', 'fl.lang':'Idioma',
    'fl.g.tr':'Resistir', 'fl.g.lk':'Ligar', 'fl.g.gz':'Raspar', 'fl.g.fv':'Febre', 'fl.g.cb':'Combo', 'fl.g.bs':'Chefe', 'fl.g.pr':'Voo de combustível', 'fl.g.ir':'Poucas cápsulas', 'fl.g.al':'Ambos',
    'fl.c.win':'Vencer', 'fl.c.hearts':'Vidas', 'fl.c.hits':'Sem acertos', 'fl.c.hitsn':'Acertos', 'fl.c.graze':'Raspões', 'fl.c.links':'Ligações', 'fl.c.combo':'Combo', 'fl.c.fever':'Febre', 'fl.c.fuel':'Combustível',
    'fl.hearts':'Vidas', 'fl.time':'Tempo', 'fl.fuel':'Combustível inicial', 'fl.mut.dust':'Poeira', 'fl.mut.cold':'Combustível frio',
    'fl.best':'Melhor', 'fl.first':'Primeira vez', 'fl.replay':'Repetir {p}%', 'fl.mercy':'Drone de resgate', 'fl.fict':'Mundo fictício', 'fl.daily':'Missão diária', 'fl.boss':'Chefe',
    'fl.lock.soon':'Em breve', 'fl.lock.sec':'Salte antes ao setor {n}', 'fl.lock.prev':'Vença antes "{name}"',
    'fl.pause':'Pausado', 'fl.resume':'Continuar', 'fl.giveup':'Desistir', 'fl.wait':'Carregando o voo…',
    'fl.err.title':'A decolagem está lenta', 'fl.err.text':'Tentar de novo? A missão continua intacta.',
    'fl.rec.title':'Não foi possível registrar', 'fl.rec.text':'Este voo não foi salvo.',
    'fl.res.fail':'Cápsula recuperada', 'fl.next':'Próximo', 'fl.map':'Mapa', 'fl.mercy.next':'Na próxima, um drone ajuda',
    'fl.jump':'Saltar', 'fl.gate.far':'Abra antes o setor anterior', 'fl.gate.fin':'Última missão anterior', 'fl.gate.prp':'Propelente', 'fl.gate.stars':'Estrelas', 'fl.jump.fail':'Ainda não dá para saltar'
  }
});

/* ── 작은 도구 ── */
const t = (k, v) => (SZF.t ? SZF.t(k, v) : k);
const L = o => (SZF.L ? SZF.L(o) : (o && (o.en || o.ko)) || '');
const icon = (n, s, c) => (SZF.icon ? SZF.icon(n, s, c) : '');
const sfx = n => { try{ SZF.audio && SZF.audio.sfx && SZF.audio.sfx(n); }catch(_){} };
const calm = () => !!(SZF.ui && SZF.ui.calm);
const wait = ms => new Promise(r => setTimeout(r, ms));
const DATA = () => SZF.data;
const pilotId = () => (SZF.ui && SZF.ui.pilotId ? SZF.ui.pilotId() : 'kai');
const ECON = () => SZF.econ;
const SAVE = () => SZF.save.get();
const h = (tag, a, ...kids) => SZF.ui.h(tag, a, ...kids);
const press = (el, fn) => SZF.ui.press(el, fn);
const fmt = n => (SZF.fmt ? SZF.fmt(n) : String(n));
function safe(fn, dflt){ try{ return fn(); }catch(e){ console.error(e); return dflt; } }
function popc(m){ return (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1); }
function maskOf(id){ const m = SAVE().mis[id]; return m ? (m.s & 7) : 0; }
function hash(s){ return SZF.util && SZF.util.fnv1a32 ? SZF.util.fnv1a32(String(s)) : 0; }
function pick(list, seed){ return list && list.length ? list[hash(seed) % list.length] : null; }
const isFirstRun = () => safe(() => ECON().stars('m01') === 0, true);
function nowMs(){ return SZF.now ? SZF.now() : Date.now(); }
/* 층을 닫으면 history.back() 이 비동기로 돈다. 끝나기 전에 pushState 를 하면 대기 중이던 되감기가 새 칸까지 삼켜
   기록이 한 칸 모자라게 되고(마지막에 첫 페이지로 튕긴다), 그래서 닫고 → popstate 를 기다린 뒤에 다음 층을 연다. */
function settleAfter(fn){
  return new Promise(res => {
    let d = false;
    const f = () => { if(d) return; d = true; root.removeEventListener('popstate', f); setTimeout(res, 0); };
    root.addEventListener('popstate', f);
    setTimeout(f, 500);
    try{ fn(); }catch(e){ console.error(e); f(); }
  });
}

/* 언어가 바뀌면 열려 있는 화면의 글자를 다시 쓴다 */
const onLang = new Set();

/* ── 목표·별 조건 그림말 ── */
const COND = {
  win:    c => ({ ic: 'check', n: '', k: 'win' }),
  hearts: c => ({ ic: 'heart', n: '≥' + c.n, k: 'hearts' }),
  hits:   c => ({ ic: 'shield', n: c.n === 0 ? '0' : '≤' + c.n, k: c.n === 0 ? 'hits' : 'hitsn' }),
  graze:  c => ({ ic: 'gz', n: '×' + c.n, k: 'graze' }),
  links:  c => ({ ic: 'lk', n: '×' + c.n, k: 'links' }),
  combo:  c => ({ ic: 'cb', n: '×' + c.n, k: 'combo' }),
  fever:  c => ({ ic: 'fv', n: '×' + c.n, k: 'fever' }),
  fuel:   c => ({ ic: 'prp', n: '≥' + Math.round(c.n * 100) + '%', k: 'fuel' }),
};
function goalNum(g, d){
  switch(g.t){
    case 'lk': case 'gz': case 'fv': case 'cb': return '×' + g.n;
    case 'tr': case 'ir': case 'pr': return Math.round(d.mission.capMs / 1000) + 's';
    default: return '';
  }
}
function goalTile(g, d, solo){
  const n = goalNum(g, d);
  const el = h('div', { class: 'szf-fl-goal g-' + g.t + (solo ? ' solo' : ''), role: 'img', 'aria-label': t('fl.g.' + g.t) + ' ' + n });
  el.append(h('div', { class: 'gm' }, h('span', { class: 'gi', html: icon(g.t, solo ? 40 : 30) }), n ? h('b', { class: 'gn szf-num', text: n }) : null),
    h('span', { class: 'gc', text: t('fl.g.' + g.t) }));
  return el;
}
function metaChip(ic, text, cls, label){
  const c = h('span', { class: 'szf-chip szf-fl-mc ' + (cls || ''), html: icon(ic, 14) });
  if(label) c.setAttribute('aria-label', label);
  c.append(h('b', { class: 'szf-num', text }));
  return c;
}

/* ═══════════ 화면 조각: 그림 머리(시트 위쪽) ═══════════ */
function sceneArt(sceneId, o){
  o = o || {};
  const D_ = DATA(), sn = D_.scene(sceneId);
  const art = h('div', { class: 'szf-fl-art' + (o.dim ? ' dim' : '') });
  art.style.backgroundImage = 'linear-gradient(180deg,' + sn.a + ',' + sn.b + ')';
  const img = h('img', { alt: '', decoding: 'async', draggable: 'false' });
  img.addEventListener('load', () => img.classList.add('ld'));
  img.addEventListener('error', () => img.remove());
  img.src = D_.full(sceneId);
  art.append(img, h('div', { class: 'szf-fl-shade' }));
  return art;
}

/* ═══════════ 제목 화면 ═══════════ */
const TT = { sc: null, r: null, panel: null, catcher: null };
const LANG_NAME = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文', es: 'Español', pt: 'Português' };

function liveLine(){
  const E = ECON(), s = SAVE();
  const now = nowMs();
  /* 성채전(52-siege.js): 못 본 지난 주말 결과 · 진행 중이고 오늘 점수가 남았을 때가 맨 앞, 그 밖의 '성채전까지 …'는 맨 뒤 */
  const sl = safe(() => SZF.siegeUI && SZF.siegeUI.live(), null);
  if(sl && sl.top) return sl;
  const pd = safe(() => E.pods(now), { n: 0 });
  if(pd.n > 0) return { ic: 'pod', cls: 'vio', text: t('fl.live.pods', { n: pd.n }) };
  const pe = safe(() => E.pending(now), { prp: 0, aly: 0, dat: 0, full: false });
  if(s.col.length && pe.full) return { ic: 'colony', cls: 'gold', text: t('fl.live.full') };
  if(s.col.length && (pe.prp + pe.aly + pe.dat) > 0) return { ic: 'colony', cls: '', text: t('fl.live.harvest') };
  const op = safe(() => SZF.outpost && SZF.outpost.live(), null);   // 개척지: 익은 작물·끝난 공사(수령·가득 안내 뒤)
  if(op) return op;
  const dl = safe(() => E.daily(now), { id: '', done: true });
  if(dl && dl.id && !dl.done) return { ic: 'bolt', cls: 'gold', text: t('fl.live.daily') };
  return sl || null;
}

function fillTitle(){
  const r = TT.r;
  if(!r || !TT.sc) return;
  const first = isFirstRun();
  r.logoA.textContent = t('fl.logo');
  r.logoB.textContent = t('fl.sub');
  r.btn.querySelector('.lb').textContent = first ? t('launch') : t('fl.cont');
  r.btn.classList.toggle('szf-pulse', first);
  const live = first ? null : liveLine();
  r.live.hidden = !live;
  if(live){
    r.live.className = 'szf-fl-live ' + live.cls;
    r.live.dataset.k = live.kind || '';
    r.live.innerHTML = icon(live.ic, 18) + '<span></span>';
    r.live.querySelector('span').textContent = live.text;
  }
  const muted = safe(() => SZF.audio.isMuted(), false);
  r.snd.innerHTML = icon(muted ? 'mute' : 'sound', 22);
  r.snd.setAttribute('aria-label', t('fl.sound'));
  r.snd.setAttribute('aria-pressed', muted ? 'true' : 'false');
  r.lang.querySelector('.cd').textContent = String(SZF.lang || 'en').toUpperCase();
  r.lang.setAttribute('aria-label', t('fl.lang'));
}

function closeLangs(){
  if(TT.panel){ TT.panel.remove(); TT.panel = null; }
  if(TT.catcher){ TT.catcher.remove(); TT.catcher = null; }
}
function toggleLangs(){
  if(TT.panel){ closeLangs(); return; }
  const body = TT.sc && TT.sc.body;
  if(!body) return;
  const panel = h('div', { class: 'szf-fl-langs szf-glass', role: 'menu' });
  ['ko', 'en', 'ja', 'zh', 'es', 'pt'].forEach(c => {
    const b = h('button', { class: 'szf-fl-lg' + (SZF.lang === c ? ' on' : ''), role: 'menuitem', text: LANG_NAME[c] });
    press(b, () => { closeLangs(); safe(() => SZF.setLang(c)); });
    panel.append(b);
  });
  const catcher = h('div', { class: 'szf-fl-lgc' });
  catcher.addEventListener('pointerdown', closeLangs);
  body.append(catcher, panel);
  TT.panel = panel; TT.catcher = catcher;
}

function showTitle(){
  const U = SZF.ui;
  if(TT.sc) return;
  const first = isFirstRun();
  const D_ = DATA();
  const sid = first ? 's016' : D_.SECTORS[Math.max(0, Math.min(7, SAVE().sec.open - 1))].scene;
  const sn = D_.scene(sid);
  const sc = TT.sc = U.screen({ cls: 'szf-fl-title', dismiss: false, sfx: false });
  const r = TT.r = {};
  const bg = h('div', { class: 'szf-fl-tbg' });
  bg.style.backgroundImage = 'url(' + D_.full(sid) + '),linear-gradient(180deg,' + sn.a + ',' + sn.b + ')';
  r.logoA = h('span', { class: 'a' });
  r.logoB = h('span', { class: 'b' });
  const logo = h('h2', { class: 'szf-fl-logo' }, r.logoA, r.logoB);
  // 낮은 화면(가로로 든 폰·200% 확대)에서는 그림을 줄여 단추가 화면 안에 들어오게 한다 — 줄여도 안 되면 열이 스크롤된다(41-flow.css)
  const heroPx = () => { const H_ = root.innerHeight || 800; return H_ >= 560 ? 232 : Math.round(Math.max(72, Math.min(232, H_ - 290))); };
  const pil = h('div', { class: 'szf-fl-tlk' }, h('div', { class: 'glow' }), U.hero(pilotId(), heroPx()));
  let heroAt = heroPx();
  const onSize = () => {
    const n = heroPx(); if(n === heroAt) return; heroAt = n;
    const old = pil.querySelector('.szf-hero,.szf-face'); if(old) old.replaceWith(U.hero(pilotId(), n));
  };
  root.addEventListener('resize', onSize);
  r.pil = pil; pil.style.setProperty('--bc', U.blocHex());
  const orbs = h('div', { class: 'szf-fl-orbs', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  r.live = h('div', { class: 'szf-fl-live', hidden: true });
  r.btn = h('button', { class: 'szf-btn pri big szf-fl-go' + (first ? ' szf-pulse' : ''), html: '<span class="lb"></span>' + icon('next', 22) });
  press(r.btn, titleGo);
  press(r.live, () => { if(r.live.dataset.k === 'siege' || r.live.dataset.k === 'unseen'){ TT.goWar = r.live.dataset.k === 'siege'; } titleGo(); });
  const col = h('div', { class: 'szf-fl-tcol' }, logo, h('div', { class: 'sp' }), pil, orbs, h('div', { class: 'sp' }), r.live, r.btn);
  r.snd = h('button', { class: 'szf-ib szf-fl-tool' });
  press(r.snd, () => {
    const muted = safe(() => SZF.audio.isMuted(), false);
    safe(() => SZF.audio.setMute(!muted));
    if(muted) sfx('open');
    fillTitle();
  });
  r.lang = h('button', { class: 'szf-ib szf-fl-tool lg', html: icon('globe', 20) + '<span class="cd"></span>' });
  press(r.lang, toggleLangs);
  const tools = h('div', { class: 'szf-fl-tools' }, r.snd, r.lang);
  sc.body.append(bg, h('div', { class: 'szf-fl-tshade' }), col, tools);
  fillTitle();
  onLang.add(fillTitle);
  sc.closed.then(() => { onLang.delete(fillTitle); root.removeEventListener('resize', onSize); closeLangs(); TT.sc = null; TT.r = null; });
  safe(() => flight.preload(first ? 'm01' : ECON().current()));
}

function titleGo(){
  if(!TT.sc) return;
  const first = isFirstRun();
  const sc = TT.sc;
  settleAfter(() => sc.close()).then(async () => {
    if(first){
      /* 증인 등록(조종사 → 후원 연합)을 마친 뒤 첫 비행 */
      if(SZF.witness && SZF.witness.first) await safe(() => SZF.witness.first(), null);
      playMission('m01', {});
    } else enterMap();
  });
}

function enterMap(){
  const U = SZF.ui;
  U.chrome(true);
  U.tabs.show('map');
  /* 성채전: 공유 링크(?siege=1)·제목의 '성채전 진행 중' 줄은 연합전 탭으로, 못 본 지난 주말은 한 장으로 */
  const goWar = TT.goWar; TT.goWar = false;
  safe(() => { if(SZF.siegeUI) SZF.siegeUI.afterEnter(); });
  if(goWar && !(SZF.siegeUI && SZF.siegeUI.deepLink())) safe(() => U.tabs.show('war'));
  refreshDaily();
  const cur = safe(() => ECON().current(), null);
  if(cur && SZF.stage && SZF.stage.focus) safe(() => SZF.stage.focus(cur, { smooth: false }));
}

/* ═══════════ 목적지 시트 ═══════════ */
const DS = { sh: null };

function destState(id){
  const D_ = DATA(), E = ECON(), d = D_.DEST[id], sc = D_.SECTORS[d.sec - 1];
  const s = SAVE(), m = s.mis[id] || { s: 0, b: 0, t: 0, f: 0 };
  let lock = null;
  if(!sc.live) lock = { why: 'soon' };
  else if(d.sec > s.sec.open) lock = { why: 'sec', n: d.sec };
  else if(!E.available(id)){
    const prev = D_.ORDER[D_.ORDER.indexOf(id) - 1];
    lock = { why: 'prev', id: prev };
  }
  return { d, sc, lock, mask: m.s & 7, best: m.b || 0 };
}

function condCell(c, owned, locked){
  const k = (COND[c.t] || COND.win)(c);
  const cell = h('div', { class: 'szf-fl-sc' + (owned ? ' own' : '') + (locked ? ' lk' : ''), role: 'img', 'aria-label': t('fl.c.' + k.k) + ' ' + k.n });
  cell.append(h('span', { class: 'szf-stars st', html: locked ? icon('lock', 22) : icon(owned ? 'starf' : 'star', 22, owned ? 'on' : '') }),
    h('span', { class: 'cc' }, h('span', { class: 'ci', html: icon(k.ic, 18) }), k.n ? h('b', { class: 'szf-num', text: k.n }) : null),
    h('span', { class: 'cl', text: t('fl.c.' + k.k) }));
  return cell;
}

function openDest(id, opts){
  opts = opts || {};
  const D_ = DATA(), U = SZF.ui;
  const d = D_.DEST && D_.DEST[id];
  if(!d) return Promise.resolve(null);
  if(FL.busy) return Promise.resolve(null);
  if(DS.sh){ try{ DS.sh.close(); }catch(_){} DS.sh = null; }
  const E = ECON();
  const dl0 = safe(() => E.daily(nowMs()), { id: '', done: true });
  const q = { mercy: !!safe(() => E.mercySuggested(id), false), daily: !!(opts.daily && dl0.id === id && !dl0.done) };
  const sh = U.sheet({ cls: 'szf-fl-d' + (d.kind === 'boss' ? ' boss' : ''), onClose: () => { if(DS.sh === sh) DS.sh = null; onLang.delete(draw); } });
  DS.sh = sh;
  safe(() => flight.preload(id));
  const st0 = destState(id);
  const art = sceneArt(d.scene, { dim: !!st0.lock });
  const nameEl = h('b', { class: 'szf-ttl nm' });
  const subEl = h('span', { class: 'sc' });
  const tags = h('div', { class: 'szf-fl-tags' });
  const xBtn = h('button', { class: 'szf-ib szf-fl-x', 'aria-label': t('close'), html: icon('close', 20) });
  press(xBtn, () => sh.close());
  const trEl = h('div', { class: 'szf-tr-line', hidden: true });     /* 흔적 한 줄(72-traces): 첫 개척 · 다녀간 증인 — 그림 위에 얹혀 시트 높이를 안 바꾼다 */
  art.append(tags, xBtn, h('div', { class: 'szf-fl-nmb' }, nameEl, subEl, trEl));
  const dc = h('div', { class: 'szf-fl-dc' });
  sh.body.append(art, dc);

  function draw(){
    const st = destState(id), sc = st.sc;
    const E2 = ECON();
    nameEl.textContent = L(d.name);
    subEl.textContent = t('sector', { n: d.sec }) + ' · ' + L(sc.name);
    /* 태그 */
    tags.innerHTML = '';
    if(q.daily) tags.append(h('span', { class: 'szf-fl-tag gold', html: icon('bolt', 14) + '<b class="szf-num">×1.5</b>' }));
    if(d.kind === 'boss') tags.append(h('span', { class: 'szf-fl-tag red', html: icon('bs', 14) + '<span></span>' }));
    if(d.kind === 'boss') tags.lastChild.querySelector('span').textContent = t('fl.boss');
    if(d.fictional){ const f = h('span', { class: 'szf-fl-tag', html: icon('eye', 14) + '<span></span>' }); f.querySelector('span').textContent = t('fl.fict'); tags.append(f); }
    dc.innerHTML = '';
    art.classList.toggle('dim', !!st.lock);
    art.querySelectorAll('.szf-fl-lockbig').forEach(e => e.remove());

    if(st.lock){
      art.append(h('div', { class: 'szf-fl-lockbig', html: icon('lock', 54) }));
      let line;
      if(st.lock.why === 'soon') line = t('fl.lock.soon');
      else if(st.lock.why === 'sec') line = t('fl.lock.sec', { n: st.lock.n });
      else line = t('fl.lock.prev', { name: L(D_.DEST[st.lock.id].name) });
      dc.append(h('div', { class: 'szf-fl-lockline szf-glass', html: icon('lock', 20) + '<span></span>' }));
      dc.lastChild.querySelector('span').textContent = line;
      const b = h('button', { class: 'szf-btn big szf-fl-go', disabled: true, html: icon('lock', 22) + '<span class="lb"></span>' });
      b.querySelector('.lb').textContent = t('locked');
      dc.append(h('div', { class: 'szf-fl-acts' }, b));
      return;
    }

    /* 목표 줄 */
    const g = d.mission.goal, lim = d.mission.limits, feat = d.mission.feat || {};
    const goals = h('div', { class: 'szf-fl-goals' });
    if(g.t === 'al' && g.of){ goals.append(goalTile(g.of[0], d, false), h('span', { class: 'plus', html: icon('plus', 16) }), goalTile(g.of[1], d, false)); }
    else goals.append(goalTile(g, d, true));
    const hearts = (lim.hearts || 3) + (SAVE().tech.hull ? 1 : 0) + (q.mercy ? 1 : 0);
    const meta = h('div', { class: 'szf-fl-meta' });
    meta.append(metaChip('heartf', '×' + hearts, 'hp', t('fl.hearts')), metaChip('clock', Math.round(d.mission.capMs / 1000) + 's', '', t('fl.time')));
    if(feat.fuel !== 0 && (lim.fuel < 1 || g.t === 'pr' || (g.t === 'al' && g.of.some(x => x.t === 'pr')))) meta.append(metaChip('prp', Math.round(lim.fuel * 100) + '%', 'prp', t('fl.fuel')));
    if(sc.mut) meta.append(metaChip(sc.mut, t('fl.mut.' + sc.mut), 'mut', t('fl.mut.' + sc.mut)));
    dc.append(h('div', { class: 'szf-fl-grow' }, goals, meta));

    /* 별 조건 3칸 */
    const sg = h('div', { class: 'szf-fl-sg' });
    (d.stars || []).slice(0, 3).forEach((c, i) => sg.append(condCell(c, !!(st.mask >> i & 1), i === 2 && q.mercy)));
    dc.append(sg);

    /* 말 한 줄 + 보라(지구 관제) */
    const br = h('div', { class: 'szf-fl-brief' }, U.face('bora', d.kind === 'boss' ? 'worry' : 'smile', 52, { head: true, ring: true }),
      h('p', { class: 'szf-fl-bubble', text: L(d.brief) }));
    dc.append(br);

    /* 칩 줄: 보상 · 최고 기록 · 회수 드론 */
    const first = !(st.mask & 1);
    const base = D_.REWARD.base(d.sec);
    const mult = (first ? 1 : D_.REWARD.replay) * (q.daily ? D_.REWARD.daily : 1);
    const rew = { aly: Math.floor(base.aly * mult), prp: Math.floor(base.prp * mult), dat: Math.floor(base.dat * mult) };
    const chips = h('div', { class: 'szf-fl-chips' });
    const tag = h('span', { class: 'szf-fl-rt' + (first ? ' first' : '') });
    tag.textContent = first ? t('fl.first') : t('fl.replay', { p: Math.round(D_.REWARD.replay * 100) });
    chips.append(tag);
    const rc = h('span', { class: 'szf-fl-rc', html: U.res(rew, { plus: true }) });
    chips.append(rc);
    if(st.best > 0) chips.append(h('span', { class: 'szf-chip szf-fl-best', 'aria-label': t('fl.best'), html: icon('clock', 14) + '<b class="szf-num"></b>' }));
    if(st.best > 0) chips.lastChild.querySelector('b').textContent = (SZF.fmtDur ? SZF.fmtDur(st.best) : Math.round(st.best / 1000) + 's');
    dc.append(chips);
    if(E2.mercySuggested(id)){
      const mb = h('button', { class: 'szf-fl-mercy' + (q.mercy ? ' on' : ''), 'aria-pressed': q.mercy ? 'true' : 'false', html: icon('pod', 20) + '<span class="mt"></span><i class="sw"></i>' });
      mb.querySelector('.mt').textContent = t('fl.mercy');
      press(mb, () => { q.mercy = !q.mercy; draw(); });
      dc.append(mb);
    }

    /* 버튼 */
    const acts = h('div', { class: 'szf-fl-acts' });
    const cf = safe(() => E2.canFound(id), { kinds: [], ok: false });
    if(st.mask > 0 && cf.kinds.length && (cf.ok || cf.why === 'aly') && SZF.meta && SZF.meta.foundSheet){
      const fb = h('button', { class: 'szf-btn szf-fl-found', html: icon('flag', 20) + '<span class="lb"></span>' });
      fb.querySelector('.lb').textContent = t('found');
      if(cf.cost > 0) fb.append(h('span', { class: 'szf-chip aly szf-fl-mc', html: icon('aly', 14) + '<b class="szf-num">' + fmt(cf.cost) + '</b>' }));
      press(fb, async () => { await settleAfter(() => sh.close('found')); safe(() => SZF.meta.foundSheet(id)); });
      acts.append(fb);
    }
    const go = h('button', { class: 'szf-btn pri big szf-fl-go' + (st.mask === 0 ? ' szf-pulse' : ''), html: icon('launch', 22) + '<span class="lb"></span>' });
    go.querySelector('.lb').textContent = t('launch');
    press(go, async () => {
      await settleAfter(() => sh.close('go'));
      playMission(id, { mercy: q.mercy, daily: q.daily });
    });
    acts.append(go);
    dc.append(acts);
    safe(() => SZF.traces && SZF.traces.destBeacons(id, dc, { cleared: st.mask > 0, redraw: draw }));
  }
  draw();
  onLang.add(draw);
  safe(() => SZF.traces && SZF.traces.destLine(id, trEl));
  return sh.closed;
}

/* ═══════════ 출격 · 비행 다리 ═══════════ */
/* 준비를 기다리는 시간(ms). load = 비행 페이지를 받는 동안 · after = 다 받은 뒤 · hint = '불러오는 중' 한 줄이 뜨기까지.
   검사 대본이 SZF.flight._t 로 줄여 쓴다(60초를 기다리지 않게) */
const FL = { busy: false, tracked: false, t: { load: 60000, after: 8000, hint: 5000 } };
const flight = SZF.flight = {
  launch(id, opts){
    if(FL.busy) return Promise.resolve(null);
    /* 성채 비행: 목적지 표에 없는 id(k2~k5)는 opts.spec(SZFS.flightSpec) + opts.dest({scene,name})로 띄운다. 결과는 성채전 컨트롤러가 받는다 */
    const o = opts || {};
    const d = o.spec ? (o.dest && o.dest.scene ? o.dest : null) : (DATA() && DATA().DEST[id]);
    if(!d) return Promise.resolve(null);
    FL.busy = true;
    return (async () => {
      try{
        for(;;){
          const r = await attempt(id, d, opts || {});
          if(r === 'retry') continue;
          return r;
        }
      } finally { FL.busy = false; }
    })();
  },
  _t: FL.t,
  classic(){ try{ location.href = '/games/dodge/?from=frontier'; }catch(_){} },
  /* 그 목적지 그림을 미리 받아 둔다(비행 배경·시트 그림이 바로 뜨게). 엔진 페이지는 no-store 라 미리 받아도 쓰이지 않는다 */
  preload(id){
    const d = DATA() && id && DATA().DEST[id];
    if(!d) return;
    try{ const c = navigator.connection; if(c && c.saveData) return; }catch(_){}
    const im = new Image();
    im.decoding = 'async';
    im.src = DATA().full(d.scene);
  }
};

function trackOnce(){
  if(FL.tracked) return;
  FL.tracked = true;
  try{ root.LpTrack && root.LpTrack('game_start', { gameId: 'frontier' }); }catch(_){}
}

function mkRing(){
  return h('div', { class: 'szf-fl-ring', 'aria-hidden': 'true',
    html: '<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="24" stroke="rgba(190,240,255,.2)" stroke-width="3"/>' +
      '<circle class="arc" cx="32" cy="32" r="24" stroke="#bff6ff" stroke-width="3" stroke-linecap="round" stroke-dasharray="46 106"/></svg>' });
}

function flightUrl(id){
  return '/games/dodge/?mission=' + encodeURIComponent(id) + '&mv=1&from=frontier&lang=' + encodeURIComponent(SZF.lang || 'ko');
}

/* 한 번의 출격. 결과 {result, summary} · 'retry' · null 을 돌려준다. */
function attempt(id, d, opts){
  const U = SZF.ui, H = U.hosts;
  return new Promise(resolve => {
    let done = false, ready = false, started = false, revealed = false, loads = 0, pauseSh = null, contractMercy = false;
    let tReady = 0, tGive = 0, tHint = 0, hintEl = null;
    const resBefore = Object.assign({}, SAVE().res);
    trackOnce();
    U.chrome(false);
    U.immersive(true);
    if(U.wide){ U.wide.classList.add('fly'); try{ U.wideScene(SZF.data.full(d.scene)); }catch(_){} }
    const st = SZF.stage;
    const warpP = (st && st.fx) ? st.fx('warp', { scene: d.scene, dur: 1.2, hold: FL.t.load + FL.t.after + 6000 }) : Promise.resolve();
    const ring = mkRing();
    (H.fx || H.over).append(ring);
    const ifr = h('iframe', { class: 'szf-fl-ifr', src: flightUrl(id), allow: 'autoplay; fullscreen', allowfullscreen: true, title: L(d.name) });
    H.flight.hidden = false;
    safe(() => SZF.social && SZF.social.mail && SZF.social.mail.pause(true));            /* 비행 중에는 우편함을 묻지 않는다(끝나면 다시 시작) */
    H.flight.style.opacity = '0';
    H.flight.style.pointerEvents = 'none';
    H.flight.append(ifr);
    const prevFocus = D.activeElement;
    U.flying = true; safe(() => U.syncInert && U.syncInert());

    const ent = U.route.push(() => {}, { can: false, onBack: () => { if(started) openPause(); else finish('cancel'); } });

    function post(msg){ try{ ifr.contentWindow && ifr.contentWindow.postMessage(msg, location.origin); return true; }catch(_){ return false; } }

    function onMsg(e){
      if(e.origin !== location.origin) return;
      if(!ifr.contentWindow || e.source !== ifr.contentWindow) return;
      const m = e.data;
      if(!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if(m.t === 'szf:ready'){
        if(ready) return;
        ready = true;
        clearTimeout(tReady);
        clearHint();
        let c;
        try{
          c = opts.spec ? ECON().contractFor(opts.spec, { cv: m.cv, dest: d, meta: opts.meta })
            : ECON().contract(id, { cv: m.cv, mercy: opts.mercy, daily: !!opts.daily, seed: opts.challenge ? opts.challenge.seed : undefined });
          if(opts.light && !opts.spec && !opts.challenge) safe(() => SZF.traces && SZF.traces.applyLight(c, opts.light));
        }catch(err){ console.error(err); finish('error'); return; }
        contractMercy = !!c.mercy;
        if(!post({ t: 'szf:start', c })){ finish('error'); return; }
        started = true;
        reveal();
      } else if(m.t === 'szf:result'){
        finish('result', m);
      } else if(m.t === 'szf:paused'){
        /* 비행이 스스로 멈췄다(⏸ 단추·탭 숨김·창 벗어남) — 정지 화면은 허브의 시트 하나뿐이다 */
        if(started && !done) openPause();
      }
    }
    root.addEventListener('message', onMsg);
    /* 준비 신호는 비행 페이지를 다 받은 뒤(그 창의 load)에야 온다. 그래서 받는 동안은 길게, 다 받은 뒤에는 짧게 기다린다.
       옛 방식(창을 만든 때부터 8초)은 회선이 느리면 받는 도중에 창을 닫았고, 다시 눌러도 처음부터 다시 받아 같은 일이 되풀이됐다 */
    const armReady = ms => { clearTimeout(tReady); tReady = setTimeout(() => finish('timeout'), ms); };
    const blankDoc = () => { try{ return ifr.contentWindow.location.href === 'about:blank'; }catch(_){ return false; } };
    armReady(FL.t.load);
    tHint = setTimeout(showHint, FL.t.hint);

    ifr.addEventListener('load', () => {
      loads++;
      if(started && loads > 1) afterLeave();
      else if(!ready && !done && !blankDoc()) armReady(FL.t.after);
    });
    /* 오래 걸릴 때만 뜬다: 무슨 일인지 한 줄 + 나갈 길. 준비 신호가 오면 바로 치운다(시작된 비행은 일시정지에서 포기한다) */
    function showHint(){
      if(done || ready || hintEl) return;
      const back = h('button', { class: 'szf-btn', type: 'button', text: t('back') });
      press(back, () => { if(!started) finish('cancel'); });
      /* 글자는 한 박자 뒤에 넣는다 — 읽어 주는 기기는 '이미 있는 상태 줄의 글자가 바뀔 때'만 읽는다(글자째 끼워 넣으면 조용하다) */
      const line = h('p', { role: 'status' });
      hintEl = h('div', { class: 'szf-fl-wait' }, line, back);
      (H.fx || H.over).append(hintEl);
      setTimeout(() => { line.textContent = t('fl.wait'); }, 40);
    }
    function clearHint(){ clearTimeout(tHint); if(hintEl){ hintEl.remove(); hintEl = null; } }
    const mo = (typeof MutationObserver !== 'undefined') ? new MutationObserver(() => { if(!done && !ifr.isConnected) afterLeave(); }) : null;
    if(mo) mo.observe(H.flight, { childList: true });
    function afterLeave(){
      if(done) return;
      const p = safe(() => ECON().claimPending(), null);
      if(p) finish('pending', p); else finish('left');
    }

    async function reveal(){
      await warpP;
      if(done) return;
      for(let i = 0; i < 24 && !done; i++){
        let ok = false;
        try{ ok = !!ifr.contentWindow.SZMIS.state(); }catch(_){ ok = true; }
        if(ok) break;
        await wait(50);
      }
      if(done) return;
      revealed = true;
      H.flight.style.transition = calm() ? 'none' : 'opacity .4s';
      H.flight.style.opacity = '1';
      H.flight.style.pointerEvents = '';
      safe(() => { ifr.focus(); });
      ring.remove();
      if(st && st.fx) st.fx('warpOff');
    }

    function openPause(){
      if(pauseSh || done || !started) return;
      post({ t: 'szf:pause' });
      const sh = pauseSh = U.sheet({ cls: 'dlg szf-fl-pause', host: H.flight, grab: false, onClose: r => {
        pauseSh = null;
        if(done || r === 'giveup') return;
        post({ t: 'szf:resume' });
      } });
      const resume = h('button', { class: 'szf-btn pri big', html: icon('next', 22) + '<span class="lb"></span>' });
      resume.querySelector('.lb').textContent = t('fl.resume');
      press(resume, () => sh.close('resume'));
      const give = h('button', { class: 'szf-btn', html: icon('flag', 20) + '<span class="lb"></span>' });
      give.querySelector('.lb').textContent = t('fl.giveup');
      press(give, () => { sh.close('giveup'); giveUp(); });
      sh.body.append(h('h3', { class: 'szf-ttl', text: t('fl.pause') }), h('div', { class: 'szf-fl-pa' }, resume, give));
    }
    function giveUp(){
      post({ t: 'szf:abort' });
      clearTimeout(tGive);
      tGive = setTimeout(() => finish('left'), 2000);
    }

    async function release(fade){
      if(fade && revealed && !calm()){
        H.flight.style.transition = 'opacity .3s';
        H.flight.style.opacity = '0';
        await wait(320);
      }
      try{ ifr.remove(); }catch(_){}
      H.flight.hidden = true;
      U.flying = false; safe(() => U.syncInert && U.syncInert());
      safe(() => {
        if(prevFocus && prevFocus !== D.body && prevFocus.isConnected && prevFocus.focus && !prevFocus.closest('[inert]')){ prevFocus.focus({ preventScroll: true }); return; }
        /* 출격 단추는 시트와 함께 사라졌다 — 초점이 BODY 로 떨어지지 않게 방금 날았던 목적지(지도의 그 메달)로 돌려준다 */
        const nd = id && D.querySelector('.szf-st-node[data-id="' + id + '"]');
        if(nd && nd.focus && !nd.closest('[inert]')) nd.focus({ preventScroll: true });
      });
      safe(() => SZF.social && SZF.social.mail && SZF.social.mail.pause(false));
      H.flight.style.cssText = '';
      U.immersive(false);
      if(U.wide) U.wide.classList.remove('fly');
      U.chrome(true);
    }

    async function finish(kind, data){
      if(done) return;
      done = true;
      clearTimeout(tReady); clearTimeout(tGive);
      clearHint();
      root.removeEventListener('message', onMsg);
      if(mo) mo.disconnect();
      if(pauseSh){ const ps = pauseSh; pauseSh = null; await settleAfter(() => ps.close('x')); }
      ring.remove();
      try{
        if(kind === 'result' || kind === 'pending'){
          let out;
          if(kind === 'result'){
            const prevMask = opts.spec ? 0 : maskOf(id);
            let sm;
            try{ sm = opts.spec ? SZF.siege.applyFlight(data) : ECON().applyResult(data); }catch(err){ console.error(err); sm = { ok: false, invalid: true, won: false }; }
            out = { result: data, summary: Object.assign({}, sm, { prevMask, mask: opts.spec ? 0 : maskOf(id), mercy: contractMercy, resBefore, daily: !!opts.daily }) };
          } else {
            let pm = opts.spec ? 0 : maskOf(id);
            for(let b = 2, n = data.newStars | 0; b >= 0 && n > 0; b--){ if(pm >> b & 1){ pm &= ~(1 << b); n--; } }
            out = { result: { id: data.id || id, won: !!data.won }, summary: Object.assign({}, data, { prevMask: pm, mask: opts.spec ? 0 : maskOf(id), mercy: contractMercy, resBefore, daily: !!opts.daily }) };
          }
          const sm = out.summary;
          if(sm.ok && !sm.noop && !sm.invalid && !sm.dup && typeof opts.beforeRelease === 'function'){
            try{ opts.beforeRelease(out); }catch(err){ console.error(err); }
          }
          await settleAfter(() => U.route.drop(ent));
          await release(true);
          if(st && st.fx) st.fx('warpOff');
          resolve(out);
          return;
        }
        await settleAfter(() => U.route.drop(ent));
        await release(false);
        if(st && st.fx) await st.fx('warpOff');
        if(kind === 'timeout' || kind === 'error'){
          const again = await U.confirm({ title: t('fl.err.title'), text: t('fl.err.text'), yes: t('retry'), no: t('back') });
          resolve(again ? 'retry' : null);
          return;
        }
        resolve(null);
      } catch(err){
        console.error(err);
        try{ U.route.drop(ent); }catch(_){}
        try{ if(st && st.fx) st.fx('warpOff'); }catch(_){}        /* 덮개는 받는 동안 오래 붙든다 — 여기서 안 걷으면 그만큼 화면을 막는다 */
        resolve(null);
      }
    }
  });
}

/* ═══════════ 출격 → 결과 → 다음 ═══════════ */
async function playMission(id, opts){
  opts = Object.assign({}, opts);
  const U = SZF.ui, D_ = DATA(), E = ECON();
  for(;;){
    await wait(calm() ? 0 : 80);
    let ctl = null;
    if(!opts.challenge) opts.light = safe(() => SZF.traces && SZF.traces.lightPick(id), null);     /* 링크한 사람의 중계기가 길을 밝힌다(캐시만 — 출격 때 통신 없음) */
    const out = await flight.launch(id, Object.assign({}, opts, { beforeRelease: o => { ctl = buildResult(o); } }));
    if(!out){ if(ctl) ctl.close(); backToMap(id); return; }
    const sm = out.summary;
    if(sm.dup || sm.noop){ backToMap(id); return; }
    if(sm.invalid || !sm.ok || !ctl){
      const again = await U.confirm({ title: t('fl.rec.title'), text: t('fl.rec.text'), yes: t('retry'), no: t('fl.map') });
      if(again){ opts = { mercy: opts.challenge ? false : undefined, daily: !!opts.daily, challenge: opts.challenge }; continue; }
      backToMap(id);
      return;
    }
    safe(() => SZF.traces && SZF.traces.afterFlight({ id, won: !!sm.won, out, ctl, challenge: opts.challenge || null }));
    const act = await ctl.play();
    const won = !!sm.won;
    const d = D_.DEST[id];
    await ctl.close();
    if(act === 'again'){
      const dl = safe(() => E.daily(nowMs()), { id: '', done: true });
      if(!won && !opts.challenge && safe(() => E.mercySuggested(id), false)){ backToMap(id); openDest(id, { daily: opts.daily && dl.id === id && !dl.done }); return; }
      opts = { mercy: opts.challenge ? false : undefined, daily: !!(opts.daily && !opts.challenge && dl.id === id && !dl.done), challenge: opts.challenge };
      continue;
    }
    /* 다음 · 지도 */
    U.chrome(true);
    U.tabs.show('map');
    if(won && sm.unlocked && sm.unlocked.indexOf('found:' + id) >= 0 && SZF.meta && SZF.meta.foundSheet){
      const c = safe(() => E.canFound(id), { kinds: [], ok: false });
      if(c.kinds.length && (c.ok || c.why === 'aly')){ await wait(calm() ? 0 : 140); await safe(() => SZF.meta.foundSheet(id), false); }
    }
    if(won && sm.first && d && d.last) await sectorDone(d.sec);
    focusNext(won ? null : id);
    refreshDaily();
    return;
  }
}

function focusNext(fallback){
  const st = SZF.stage;
  if(!st || !st.focus) return;
  const cur = safe(() => ECON().current(), null);
  const target = cur || fallback;
  if(target) safe(() => st.focus(target, { smooth: true }));
}
function backToMap(id){
  const U = SZF.ui;
  U.chrome(true);
  U.tabs.show('map');
  focusNext(id);
  refreshDaily();
}

/* 섹터 마지막 미션을 처음 깼을 때: 띠가 밝아지고 닫는 말 */
async function sectorDone(n){
  const D_ = DATA(), st = SZF.stage, sc = D_.SECTORS[n - 1];
  if(!sc) return;
  const ids = D_.inSector(n);
  if(st && st.focus && ids.length) await safe(() => st.focus(ids[ids.length - 1], { smooth: true }), null);
  await wait(calm() ? 0 : 250);
  if(st && st.fx) await st.fx('sector', { n });
  await lineCard({ who: 'bora', face: 'cheer', title: L(sc.name), text: L(sc.close), ms: 4200 });
  const nx = D_.inSector(n + 1)[0];
  if(nx && st && st.focus) safe(() => st.focus(nx, { smooth: true }));
}

/* 지도 위 말풍선 카드(탭하면 닫힘) */
let lineUp = 0;   // 떠 있는 말풍선 수 — 있는 동안 아래 떠다니는 칩은 숨긴다(비쳐 보이면 글자가 뒤엉켜 보인다)
function lineCard(o){
  const U = SZF.ui;
  return new Promise(res => {
    const card = h('div', { class: 'szf-fl-line szf-glass' }, U.face(o.who || 'bora', o.face || 'smile', 64, { head: true, ring: true }),
      h('div', { class: 'tx' }, o.title ? h('b', { class: 'szf-ttl', text: o.title }) : null, h('span', { text: o.text })));
    U.hosts.over.append(card);
    lineUp++; if(U.hosts.float) U.hosts.float.classList.add('hush');
    requestAnimationFrame(() => card.classList.add('in'));
    let gone = false;
    const bye = () => {
      if(gone) return;
      gone = true;
      if(--lineUp <= 0){ lineUp = 0; if(U.hosts.float) U.hosts.float.classList.remove('hush'); }
      card.classList.remove('in');
      setTimeout(() => { card.remove(); res(); }, calm() ? 10 : 280);
    };
    card.addEventListener('click', bye);
    setTimeout(bye, o.ms || 3600);
  });
}

/* ═══════════ 결과 화면 ═══════════ */
function topChips(){
  const T = SZF.ui.hosts.top;
  return T ? Array.from(T.querySelectorAll('.szf-chip[data-res]')) : [];
}
function topSet(vals){
  topChips().forEach(c => { const b = c.querySelector('b'); const r = c.dataset.res; if(b && vals && vals[r] != null) b.textContent = fmt(Math.floor(vals[r])); });
}

function buildResult(out){
  const U = SZF.ui, D_ = DATA(), E = ECON();
  const r = out.result, sm = out.summary, id = r.id;
  const d = D_.DEST[id];
  const won = !!sm.won;
  const sc = U.screen({ cls: 'szf-fl-result ' + (won ? 'win' : 'fail'), top: true, dismiss: false, sfx: false });
  U.el.classList.add('szf-fl-th');     /* 보상 순서가 올 때까지 윗줄을 감춘다 — 숫자가 먼저 올라가 버리지 않게 */
  const sn = D_.scene(d.scene);
  const bg = h('div', { class: 'szf-fl-rbg' });
  bg.style.backgroundImage = 'url(' + D_.full(d.scene) + '),linear-gradient(180deg,' + sn.a + ',' + sn.b + ')';
  const exprs = won ? (popc(sm.mask || 0) >= 3 ? ['hooray', 'cheer'] : ['grin', 'happy', 'cheer']) : ['oops', 'wince'];
  const pface = h('div', { class: 'szf-fl-rlk bt' }, U.face(pilotId(), exprs[hash(r.run || id) % exprs.length], 132, { ring: U.blocHex() }));
  const titleEl = h('h2', { class: 'szf-fl-rt1 szf-ttl bt' });
  const lineEl = h('p', { class: 'szf-fl-rline bt' });
  const failPool = ((D_.STORY.pilot.fail) || []).filter(o => L(o).indexOf(t('fl.res.fail')) !== 0);   /* 제목과 같은 말로 시작하는 줄은 건너뛴다 */
  const lineObj = won ? ((sm.first && d.win) ? d.win : pick(D_.STORY.pilot.win, r.run || id)) : pick(failPool.length ? failPool : D_.STORY.pilot.fail, r.run || id);
  const starsEl = h('div', { class: 'szf-fl-rstars bt' });
  const rewEl = h('div', { class: 'szf-fl-rrew bt' });
  const hintEl = h('div', { class: 'szf-fl-rhint bt', hidden: true });
  const acts = h('div', { class: 'szf-fl-racts bt' });
  const prim = h('button', { class: 'szf-btn pri big szf-pulse' });
  const sec = h('button', { class: 'szf-btn' });
  acts.append(prim, sec);
  const rxEl = h('div', { class: 'szf-fl-rx bt', hidden: true });      /* 전선 기여 칩 · 도전장 비교·단추(72-traces) */
  const col = h('div', { class: 'szf-fl-rcol' }, h('div', { class: 'sp' }), pface, titleEl, lineEl, starsEl, rewEl, hintEl, rxEl, h('div', { class: 'sp' }), acts);
  sc.body.append(bg, h('div', { class: 'szf-fl-rshade' }), col);

  /* 별 3칸: 이미 딴 별은 조용히 금색, 새로 딴 별만 튄다 */
  const starEls = [];
  if(won){
    for(let i = 0; i < 3; i++){
      const locked = i === 2 && sm.mercy;
      const s = h('span', { class: 'rs', html: icon(locked ? 'lock' : 'star', 46) });
      starsEl.append(s); starEls.push(s);
    }
  } else starsEl.hidden = true;

  /* 보상 칩 */
  const g = sm.gained || { prp: 0, aly: 0, dat: 0 };
  const rewChips = [];
  ['aly', 'prp', 'dat'].forEach(k => {
    const n = Math.floor(g[k] || 0);
    if(n <= 0) return;
    const c = h('span', { class: 'szf-chip ' + k + ' szf-fl-rc2', html: icon(k, 18) + '<b class="szf-num">+0</b>' });
    c.dataset.n = n;
    rewEl.append(c); rewChips.push(c);
  });
  if(!rewChips.length) rewEl.hidden = true;
  if(sm.daily) rewEl.prepend(h('span', { class: 'szf-fl-tag gold', html: icon('bolt', 14) + '<b class="szf-num">×1.5</b>' }));

  function labels(){
    titleEl.textContent = won ? t('win') : t('fl.res.fail');
    lineEl.textContent = L(lineObj);
    if(won){ prim.innerHTML = '<span class="lb"></span>' + icon('next', 22); prim.querySelector('.lb').textContent = t('fl.next'); sec.innerHTML = icon('retry', 20) + '<span class="lb"></span>'; sec.querySelector('.lb').textContent = t('retry'); }
    else { prim.innerHTML = icon('retry', 22) + '<span class="lb"></span>'; prim.querySelector('.lb').textContent = t('retry'); sec.innerHTML = icon('map', 20) + '<span class="lb"></span>'; sec.querySelector('.lb').textContent = t('fl.map'); }
    if(!won && safe(() => E.mercySuggested(id), false)){
      hintEl.hidden = false;
      hintEl.innerHTML = icon('pod', 18) + '<span></span>';
      hintEl.querySelector('span').textContent = t('fl.mercy.next');
    }
  }
  labels();
  onLang.add(labels);

  let skip = false, actRes = null;
  const waiters = [];
  const nap = ms => new Promise(res => { if(skip || calm()){ res(); return; } const tm = setTimeout(res, ms); waiters.push({ tm, res }); });
  const skipAll = () => { skip = true; waiters.splice(0).forEach(w => { clearTimeout(w.tm); w.res(); }); };
  sc.el.addEventListener('click', e => { if(e.target.closest && e.target.closest('button')) return; skipAll(); });

  press(prim, () => { if(actRes) actRes(won ? 'next' : 'again'); });
  press(sec, () => { if(actRes) actRes(won ? 'again' : 'map'); });

  const show = el => el.classList.add('on');
  const showActs = () => { show(rxEl); show(acts); };
  function starPos(i){ const b = starEls[i].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }

  async function runBeats(){
    sfx(won ? 'win' : 'lose');
    show(pface); await nap(240);
    show(titleEl); await nap(160);
    show(lineEl); await nap(380);
    /* 별 */
    if(won){
      show(starsEl);
      const mask = sm.mask || 0, prev = sm.prevMask || 0;
      starEls.forEach((s, i) => {
        if(i === 2 && sm.mercy) return;
        if(mask >> i & 1 && prev >> i & 1){ s.innerHTML = icon('starf', 46); s.classList.add('own', 'old'); }
      });
      let k = 0;
      for(let i = 0; i < 3; i++){
        if(!(mask >> i & 1) || (prev >> i & 1)) continue;
        k++;
        const s = starEls[i];
        s.innerHTML = icon('starf', 46);
        s.classList.add('own', 'new');
        if(!skip){
          sfx('star' + Math.min(3, k));
          const p = starPos(i);
          safe(() => SZF.stage && SZF.stage.fx && SZF.stage.fx('burst', { x: p.x, y: p.y, color: '#FFD86B', n: 18 }));
        }
        await nap(420);
      }
      if(!k) await nap(180);
    }
    /* 보상: 숫자가 올라가고 윗줄로 날아간다 */
    if(rewChips.length){
      show(rewEl);
      topSet(sm.resBefore);
      U.el.classList.remove('szf-fl-th');
      await Promise.all(rewChips.map(c => {
        const b = c.querySelector('b'), n = +c.dataset.n;
        return skip ? (b.textContent = '+' + fmt(n), Promise.resolve()) : U.tween(b, 0, n, 700, v => '+' + fmt(v));
      }));
      await nap(180);
      if(!skip){
        safe(() => U.fly(rewEl, g));
        await nap(700);
      }
      /* 윗줄 숫자가 새 값으로 올라간다 */
      const after = SAVE().res;
      topChips().forEach(c => {
        const b = c.querySelector('b'), k = c.dataset.res;
        const from = Math.floor((sm.resBefore || {})[k] || 0), to = Math.floor(after[k] || 0);
        if(b && to !== from){
          if(skip || calm()) b.textContent = fmt(to);
          else { U.tween(b, from, to, 500); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
        }
      });
      safe(() => SZF.ads && SZF.ads.slot && SZF.ads.slot('mission_result', { id, won, gained: g }));
      await nap(300);
    }
    U.el.classList.remove('szf-fl-th');
    if(!hintEl.hidden) show(hintEl);
    showActs();
  }

  let played = null;
  return {
    play(){
      return new Promise(res => {
        actRes = res;
        played = runBeats().catch(e => { console.error(e); showActs(); }).then(() => { skip = true; showActs(); });
      });
    },
    /* 결과 화면 아래 줄에 칩·단추를 더한다(없던 자리가 아니라 flex 여백이 줄어든다) */
    addRx(node, first){
      if(!node) return;
      if(first) rxEl.prepend(node); else rxEl.append(node);
      if(node.classList && node.classList.contains('szf-tr-cmpb')) col.classList.add('cmp');   /* 도전 비교 카드가 붙으면 낮은 화면에서 큰 얼굴을 접는다 */
      rxEl.hidden = false;
      if(acts.classList.contains('on')) show(rxEl);
    },
    async close(){
      skipAll();
      U.el.classList.remove('szf-fl-th');
      topSet(SAVE().res);
      onLang.delete(labels);
      await settleAfter(() => sc.close());
    }
  };
}

/* ═══════════ 섹터 도약 시트 ═══════════ */
let gateSh = null;
function openGate(n){
  const D_ = DATA(), U = SZF.ui, E = ECON();
  const sc = D_.SECTORS[n - 1];
  if(!sc || FL.busy) return Promise.resolve(null);
  if(gateSh){ try{ gateSh.close(); }catch(_){} gateSh = null; }
  const sh = gateSh = U.sheet({ cls: 'szf-fl-d szf-fl-g', onClose: () => { if(gateSh === sh) gateSh = null; onLang.delete(draw); } });
  safe(() => { const im = new Image(); im.src = D_.full(sc.scene); });
  const art = sceneArt(sc.scene, {});
  const nameEl = h('b', { class: 'szf-ttl nm' }), subEl = h('span', { class: 'sc' });
  const xBtn = h('button', { class: 'szf-ib szf-fl-x', 'aria-label': t('close'), html: icon('close', 20) });
  press(xBtn, () => sh.close());
  art.append(xBtn, h('div', { class: 'szf-fl-nmb' }, nameEl, subEl));
  const dc = h('div', { class: 'szf-fl-dc' });
  sh.body.append(art, dc);

  function cell(ic, have, need, ok, label){
    const c = h('div', { class: 'szf-fl-rq' + (ok ? ' ok' : ''), role: 'img', 'aria-label': label + ' ' + have + '/' + need });
    c.append(h('span', { class: 'ri', html: icon(ic, 26) }),
      need == null ? h('b', { class: 'szf-num', html: icon(ok ? 'check' : 'lock', 20) }) : h('b', { class: 'szf-num', text: fmt(have) + '/' + fmt(need) }),
      h('span', { class: 'cl', text: label }));
    return c;
  }
  function draw(){
    const info = E.sectorInfo(n);
    nameEl.textContent = L(sc.name);
    subEl.textContent = t('sector', { n });
    art.classList.toggle('dim', info.state !== 'ready');
    art.querySelectorAll('.szf-fl-lockbig').forEach(e => e.remove());
    dc.innerHTML = '';
    if(info.state === 'soon'){
      art.append(h('div', { class: 'szf-fl-lockbig', html: icon('lock', 54) }));
      dc.append(h('div', { class: 'szf-fl-lockline szf-glass', html: icon('lock', 20) + '<span></span>' }));
      dc.lastChild.querySelector('span').textContent = t('fl.lock.soon');
      return;
    }
    const rq = h('div', { class: 'szf-fl-rqs' });
    rq.append(cell('star', info.haveStars, info.needStars, info.haveStars >= info.needStars, t('fl.gate.stars')),
      cell('prp', info.havePrp, info.jumpPrp, info.havePrp >= info.jumpPrp, t('fl.gate.prp')),
      cell('flag', 0, null, info.finaleOk, t('fl.gate.fin')));
    dc.append(rq);
    const open = SAVE().sec.open;
    if(n > open + 1){
      dc.append(h('div', { class: 'szf-fl-lockline szf-glass', html: icon('lock', 20) + '<span></span>' }));
      dc.lastChild.querySelector('span').textContent = t('fl.gate.far');
    }
    const go = h('button', { class: 'szf-btn big szf-fl-go ' + (info.state === 'ready' ? 'pri szf-pulse' : ''), disabled: info.state !== 'ready',
      html: icon(info.state === 'ready' ? 'up' : 'lock', 22) + '<span class="lb"></span>' });
    go.querySelector('.lb').textContent = t('fl.jump');
    if(info.state === 'ready') go.append(h('span', { class: 'szf-chip prp szf-fl-mc', html: icon('prp', 14) + '<b class="szf-num">' + fmt(info.jumpPrp) + '</b>' }));
    press(go, () => jump(n, sh));
    dc.append(h('div', { class: 'szf-fl-acts' }, go));
  }
  draw();
  onLang.add(draw);
  return sh.closed;
}

async function jump(n, sh){
  const D_ = DATA(), E = ECON(), U = SZF.ui, st = SZF.stage;
  const sc = D_.SECTORS[n - 1];
  const r = safe(() => E.openSector(n), { ok: false });
  if(!r.ok){ sfx('deny'); U.toast({ icon: 'lock', text: t('fl.jump.fail') }); return; }
  await settleAfter(() => sh.close('jump'));
  if(st && st.fx) await st.fx('warp', { scene: sc.scene, dur: .9 });
  try{
    const first = D_.inSector(n)[0];
    if(first && st && st.focus) await safe(() => st.focus(first, { smooth: false }), null);
    await wait(calm() ? 0 : 160);
  } finally {
    if(st && st.fx) await st.fx('warpOff');
  }
  sfx('win');
  await lineCard({ who: pilotId(), face: 'cheer', title: L(sc.name), text: L(sc.open), ms: 4000 });
}

/* ═══════════ 오늘의 임무 칩 ═══════════ */
let dailyEl = null, dailyBusy = false;
function refreshDaily(){
  if(dailyBusy) return;
  dailyBusy = true;
  try{
    const U = SZF.ui, H = U.hosts && U.hosts.float;
    if(!H || !SZF.econ || !SZF.data) return;
    const dl = safe(() => ECON().daily(nowMs()), { id: '', done: true });
    const on = !!(dl && dl.id && !dl.done && SZF.data.DEST[dl.id]);
    if(!on){ if(dailyEl){ dailyEl.remove(); dailyEl = null; } return; }
    if(!dailyEl || !dailyEl.isConnected){
      dailyEl = h('button', { class: 'szf-fl-daily', html: icon('bolt', 20) + '<b class="szf-num">×1.5</b>' });
      press(dailyEl, () => { const d2 = safe(() => ECON().daily(nowMs()), { id: '' }); if(d2.id) openDest(d2.id, { daily: true }); });
      H.prepend(dailyEl);
    }
    dailyEl.setAttribute('aria-label', t('fl.daily'));
    dailyEl.title = t('fl.daily');
  } finally { dailyBusy = false; }
}

/* ═══════════ 배선 · 시작 ═══════════ */
let wired = false;
function wire(){
  if(wired || !SZF.ui || !SZF.ui.hosts || !SZF.ui.hosts.float) return;
  wired = true;
  const st = SZF.stage;
  if(st){
    if(st.onNode) st.onNode(id => { openDest(id); });
    if(st.onGate) st.onGate(n => { openGate(n); });
  }
  SZF.on('save', () => { if(TT.sc) fillTitle(); refreshDaily(); });
  SZF.on('wake', () => { if(TT.sc) fillTitle(); refreshDaily(); });
  SZF.on('lang', () => { onLang.forEach(fn => safe(fn)); refreshDaily(); });
  setInterval(() => { if(!D.hidden) refreshDaily(); }, 60000);
  refreshDaily();
}
SZF.on && SZF.on('tab', () => { wire(); });

const flow = SZF.flow = {
  /* boot 가 부른다: 제목 화면부터 */
  start(){
    const U = SZF.ui;
    wire();
    U.chrome(false);
    U.tabs.show('map', true);
    showTitle();
  },
  refreshLive(){ if(TT.sc) fillTitle(); },
  openDest, openGate, playMission,
  title: showTitle,
  isFirstRun
};
})();
