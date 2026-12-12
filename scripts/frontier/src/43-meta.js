/* 거점·기지 — 식민지 탭 · 거점 세우기/올리기 시트 · 수확/보급 떠 있는 버튼 · 기지 탭(기술·기록 보관소·클래식 비행·설정).
   전역 SZF.meta. 규칙 계산은 SZF.econ 이 전부 한다 — 여기는 상태를 그리고 명령을 보낼 뿐.
   남의 모듈(SZF.stage · SZF.flight · SZF.ads)은 있을 때만 부른다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui){ return; }
const D = document;
const ui = SZF.ui;
const h = ui.h, press = ui.press;
const meta = SZF.meta = SZF.meta || {};

/* ───────── 낱말 ───────── */
if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{
    'mt.tab.colony':'식민지', 'mt.tab.base':'기지', 'mt.locked.colony':'첫 구슬을 깨면 열려요',
    'mt.harvest':'수확', 'mt.pod':'지구 보급', 'mt.sec.mine':'내 거점', 'mt.sec.can':'세울 수 있는 곳',
    'mt.more':'더 보기 {n}', 'mt.less':'접기',
    'mt.empty':'미션을 깨면 거점을 세울 수 있어요', 'mt.empty.go':'첫 거점은 무료예요! 하나 골라 봐요',
    'mt.fullIn':'가득까지 {t}', 'mt.isFull':'가득 찼어요!', 'mt.perH':'+{n}/h', 'mt.max':'최대',
    'mt.need':'{r} {n} 부족', 'mt.fit.hint':'금색 100% = 이 천체와 잘 맞아요', 'mt.relayOnly':'여기엔 중계 기지만 세울 수 있어요',
    'mt.t.tech':'기술', 'mt.t.archive':'기록 보관소', 'mt.t.classic':'클래식 비행', 'mt.t.settings':'설정',
    'mt.tech.perm':'영구', 'mt.arc.A':'측정된 사실', 'mt.arc.B':'건전한 공학', 'mt.arc.C':'그럴듯한 관례', 'mt.arc.D':'사변', 'mt.new':'NEW',
    'mt.classic.line':'순위 비행으로 건너가 데이터를 모아 와요', 'mt.classic.go':'건너가기', 'mt.classic.today':'오늘 받은 데이터',
    'mt.set.motion':'연출 줄이기', 'mt.set.motionos':'기기 설정을 따라요', 'mt.set.lang':'언어', 'mt.set.fs':'전체 화면', 'mt.set.code':'저장 코드',
    'mt.code.copy':'내보내기', 'mt.code.import':'가져오기', 'mt.code.apply':'적용', 'mt.code.ph':'코드를 여기에 붙여넣기',
    'mt.code.copied':'복사했어요', 'mt.code.warn':'사이트 데이터를 지우면 진행도 사라져요. 저장 코드를 받아 두세요', 'mt.code.manual':'코드를 눌러 직접 복사하세요',
    'mt.code.in':'가져왔어요', 'mt.code.cur':'지금 저장이 더 앞서 있어요. 기록만 합쳤어요', 'mt.code.err':'코드가 맞지 않아요 ({w})', 'mt.code.newer':'더 새 버전에서 만든 코드예요. 새로고침한 뒤 다시 해 주세요',
    'mt.reset':'처음부터', 'mt.reset.q1':'처음부터 시작할까요?', 'mt.reset.t1':'별·거점·자원이 모두 지워져요.',
    'mt.reset.q2':'정말 지울까요?', 'mt.reset.t2':'되돌릴 수 없어요.', 'mt.reset.yes':'지우기',
    'mt.reset.done':'처음부터 다시 시작해요', 'mt.owned':'이미 가지고 있어요', 'mt.stat.flights':'비행', 'mt.stat.stars':'별'
  },
  en:{
    'mt.tab.colony':'Colony', 'mt.tab.base':'Base', 'mt.locked.colony':'Clear the first bead to unlock',
    'mt.harvest':'Harvest', 'mt.pod':'Earth supply', 'mt.sec.mine':'My colonies', 'mt.sec.can':'Can found here',
    'mt.more':'Show {n} more', 'mt.less':'Show less',
    'mt.empty':'Clear a mission to found a colony', 'mt.empty.go':'Your first colony is free. Pick one!',
    'mt.fullIn':'Full in {t}', 'mt.isFull':'Storage full!', 'mt.perH':'+{n}/h', 'mt.max':'MAX',
    'mt.need':'Need {n} more {r}', 'mt.fit.hint':'Gold 100% = best fit for this world', 'mt.relayOnly':'Only a relay station fits here',
    'mt.t.tech':'Tech', 'mt.t.archive':'Archive', 'mt.t.classic':'Classic flight', 'mt.t.settings':'Settings',
    'mt.tech.perm':'Permanent', 'mt.arc.A':'Measured fact', 'mt.arc.B':'Sound engineering', 'mt.arc.C':'Plausible convention', 'mt.arc.D':'Speculation', 'mt.new':'NEW',
    'mt.classic.line':'Fly the classic run and bring data home', 'mt.classic.go':'Go', 'mt.classic.today':'Data today',
    'mt.set.motion':'Reduce motion', 'mt.set.motionos':'Following your device setting', 'mt.set.lang':'Language', 'mt.set.fs':'Fullscreen', 'mt.set.code':'Save code',
    'mt.code.copy':'Export', 'mt.code.import':'Import', 'mt.code.apply':'Apply', 'mt.code.ph':'Paste code here',
    'mt.code.copied':'Copied', 'mt.code.warn':'Clearing site data erases progress. Keep a save code', 'mt.code.manual':'Tap the code to copy it',
    'mt.code.in':'Imported', 'mt.code.cur':'Current save is further along. Merged records only', 'mt.code.err':'Invalid code ({w})', 'mt.code.newer':'This code is from a newer version. Reload and try again',
    'mt.reset':'Start over', 'mt.reset.q1':'Start over?', 'mt.reset.t1':'Stars, colonies and resources will be erased.',
    'mt.reset.q2':'Really erase?', 'mt.reset.t2':'This cannot be undone.', 'mt.reset.yes':'Erase',
    'mt.reset.done':'Starting fresh', 'mt.owned':'Already owned', 'mt.stat.flights':'Flights', 'mt.stat.stars':'Stars'
  },
  ja:{
    'mt.tab.colony':'植民地', 'mt.tab.base':'基地', 'mt.locked.colony':'最初のミッションで解放',
    'mt.harvest':'回収', 'mt.pod':'地球補給', 'mt.sec.mine':'拠点', 'mt.sec.can':'築ける場所',
    'mt.more':'もっと {n}', 'mt.less':'たたむ',
    'mt.empty':'ミッションをクリアすると拠点を築けます', 'mt.empty.go':'最初の拠点は無料!選ぼう',
    'mt.fullIn':'満タンまで {t}', 'mt.isFull':'満タン!', 'mt.perH':'+{n}/h', 'mt.max':'MAX',
    'mt.need':'{r} があと {n}', 'mt.fit.hint':'金の100%が最適', 'mt.relayOnly':'ここは中継基地のみ',
    'mt.t.tech':'技術', 'mt.t.archive':'記録保管所', 'mt.t.classic':'クラシック', 'mt.t.settings':'設定',
    'mt.tech.perm':'永久', 'mt.arc.A':'実測された事実', 'mt.arc.B':'確かな工学', 'mt.arc.C':'もっともらしい慣例', 'mt.arc.D':'思弁', 'mt.new':'NEW',
    'mt.classic.line':'ランク飛行でデータを集めよう', 'mt.classic.go':'行く', 'mt.classic.today':'今日のデータ',
    'mt.set.motion':'演出を減らす', 'mt.set.motionos':'端末の設定に従っています', 'mt.set.lang':'言語', 'mt.set.fs':'全画面', 'mt.set.code':'セーブコード',
    'mt.code.copy':'書き出し', 'mt.code.import':'読み込み', 'mt.code.apply':'適用', 'mt.code.ph':'ここに貼り付け',
    'mt.code.copied':'コピーしました', 'mt.code.warn':'サイトデータを消すと進行も消えます。セーブコードを控えてください', 'mt.code.manual':'コードをタップしてコピー',
    'mt.code.in':'読み込みました', 'mt.code.cur':'現在のデータの方が進んでいるので記録のみ統合', 'mt.code.err':'コードが違います ({w})', 'mt.code.newer':'新しいバージョンのコードです。再読み込みしてからお試しください',
    'mt.reset':'最初から', 'mt.reset.q1':'最初からやり直す?', 'mt.reset.t1':'星・拠点・資源がすべて消えます。',
    'mt.reset.q2':'本当に消す?', 'mt.reset.t2':'元に戻せません。', 'mt.reset.yes':'消す',
    'mt.reset.done':'最初から始めます', 'mt.owned':'所持済み', 'mt.stat.flights':'飛行', 'mt.stat.stars':'星'
  },
  zh:{
    'mt.tab.colony':'殖民地', 'mt.tab.base':'基地', 'mt.locked.colony':'通关首个任务后解锁',
    'mt.harvest':'收获', 'mt.pod':'地球补给', 'mt.sec.mine':'我的据点', 'mt.sec.can':'可建据点',
    'mt.more':'更多 {n}', 'mt.less':'收起',
    'mt.empty':'通关任务即可建立据点', 'mt.empty.go':'首个据点免费!选一个',
    'mt.fullIn':'{t} 后满', 'mt.isFull':'已满!', 'mt.perH':'+{n}/h', 'mt.max':'MAX',
    'mt.need':'还差 {n} {r}', 'mt.fit.hint':'金色100%最合适', 'mt.relayOnly':'这里只能建中继站',
    'mt.t.tech':'科技', 'mt.t.archive':'档案库', 'mt.t.classic':'经典飞行', 'mt.t.settings':'设置',
    'mt.tech.perm':'永久', 'mt.arc.A':'实测事实', 'mt.arc.B':'可靠工程', 'mt.arc.C':'合理惯例', 'mt.arc.D':'推测', 'mt.new':'NEW',
    'mt.classic.line':'去排名飞行,带回数据', 'mt.classic.go':'前往', 'mt.classic.today':'今日数据',
    'mt.set.motion':'减少动效', 'mt.set.motionos':'已跟随设备设置', 'mt.set.lang':'语言', 'mt.set.fs':'全屏', 'mt.set.code':'存档码',
    'mt.code.copy':'导出', 'mt.code.import':'导入', 'mt.code.apply':'应用', 'mt.code.ph':'在此粘贴代码',
    'mt.code.copied':'已复制', 'mt.code.warn':'清除网站数据会同时清除进度。请保存存档码', 'mt.code.manual':'点按代码进行复制',
    'mt.code.in':'已导入', 'mt.code.cur':'当前存档进度更靠前,仅合并记录', 'mt.code.err':'代码无效 ({w})', 'mt.code.newer':'这是更新版本的存档码,请刷新后重试',
    'mt.reset':'重新开始', 'mt.reset.q1':'要重新开始吗?', 'mt.reset.t1':'星星、据点和资源都会清空。',
    'mt.reset.q2':'真的清除吗?', 'mt.reset.t2':'无法恢复。', 'mt.reset.yes':'清除',
    'mt.reset.done':'重新开始', 'mt.owned':'已拥有', 'mt.stat.flights':'飞行', 'mt.stat.stars':'星'
  },
  es:{
    'mt.tab.colony':'Colonia', 'mt.tab.base':'Base', 'mt.locked.colony':'Supera la primera misión',
    'mt.harvest':'Recoger', 'mt.pod':'Suministro', 'mt.sec.mine':'Mis bases', 'mt.sec.can':'Se puede fundar',
    'mt.more':'Ver {n} más', 'mt.less':'Menos',
    'mt.empty':'Supera una misión para fundar una base', 'mt.empty.go':'¡La primera base es gratis!',
    'mt.fullIn':'Lleno en {t}', 'mt.isFull':'¡Lleno!', 'mt.perH':'+{n}/h', 'mt.max':'MAX',
    'mt.need':'Faltan {n} de {r}', 'mt.fit.hint':'100% dorado = mejor ajuste', 'mt.relayOnly':'Aquí solo cabe un relé',
    'mt.t.tech':'Tecnología', 'mt.t.archive':'Archivo', 'mt.t.classic':'Vuelo clásico', 'mt.t.settings':'Ajustes',
    'mt.tech.perm':'Permanente', 'mt.arc.A':'Hecho medido', 'mt.arc.B':'Ingeniería sólida', 'mt.arc.C':'Convención plausible', 'mt.arc.D':'Especulación', 'mt.new':'NEW',
    'mt.classic.line':'Vuela el clásico y trae datos', 'mt.classic.go':'Ir', 'mt.classic.today':'Datos de hoy',
    'mt.set.motion':'Menos movimiento', 'mt.set.motionos':'Sigue el ajuste del dispositivo', 'mt.set.lang':'Idioma', 'mt.set.fs':'Pantalla completa', 'mt.set.code':'Código de guardado',
    'mt.code.copy':'Exportar', 'mt.code.import':'Importar', 'mt.code.apply':'Aplicar', 'mt.code.ph':'Pega el código aquí',
    'mt.code.copied':'Copiado', 'mt.code.warn':'Borrar los datos del sitio borra el progreso. Guarda un código', 'mt.code.manual':'Toca el código para copiarlo',
    'mt.code.in':'Importado', 'mt.code.cur':'La partida actual va más avanzada; solo se unieron récords', 'mt.code.err':'Código no válido ({w})', 'mt.code.newer':'Código de una versión más nueva. Recarga e inténtalo de nuevo',
    'mt.reset':'Empezar de cero', 'mt.reset.q1':'¿Empezar de cero?', 'mt.reset.t1':'Se borrarán estrellas, bases y recursos.',
    'mt.reset.q2':'¿Borrar de verdad?', 'mt.reset.t2':'No se puede deshacer.', 'mt.reset.yes':'Borrar',
    'mt.reset.done':'Empezamos de nuevo', 'mt.owned':'Ya lo tienes', 'mt.stat.flights':'Vuelos', 'mt.stat.stars':'Estrellas'
  },
  pt:{
    'mt.tab.colony':'Colônia', 'mt.tab.base':'Base', 'mt.locked.colony':'Conclua a primeira missão',
    'mt.harvest':'Coletar', 'mt.pod':'Suprimento', 'mt.sec.mine':'Minhas bases', 'mt.sec.can':'Pode fundar',
    'mt.more':'Ver mais {n}', 'mt.less':'Menos',
    'mt.empty':'Conclua uma missão para fundar uma base', 'mt.empty.go':'A primeira base é grátis!',
    'mt.fullIn':'Cheio em {t}', 'mt.isFull':'Cheio!', 'mt.perH':'+{n}/h', 'mt.max':'MAX',
    'mt.need':'Faltam {n} de {r}', 'mt.fit.hint':'100% dourado = melhor encaixe', 'mt.relayOnly':'Aqui só cabe um relé',
    'mt.t.tech':'Tecnologia', 'mt.t.archive':'Arquivo', 'mt.t.classic':'Voo clássico', 'mt.t.settings':'Ajustes',
    'mt.tech.perm':'Permanente', 'mt.arc.A':'Fato medido', 'mt.arc.B':'Engenharia sólida', 'mt.arc.C':'Convenção plausível', 'mt.arc.D':'Especulação', 'mt.new':'NEW',
    'mt.classic.line':'Voe o clássico e traga dados', 'mt.classic.go':'Ir', 'mt.classic.today':'Dados de hoje',
    'mt.set.motion':'Menos movimento', 'mt.set.motionos':'Segue a configuração do aparelho', 'mt.set.lang':'Idioma', 'mt.set.fs':'Tela cheia', 'mt.set.code':'Código de save',
    'mt.code.copy':'Exportar', 'mt.code.import':'Importar', 'mt.code.apply':'Aplicar', 'mt.code.ph':'Cole o código aqui',
    'mt.code.copied':'Copiado', 'mt.code.warn':'Limpar os dados do site apaga o progresso. Guarde um código', 'mt.code.manual':'Toque no código para copiar',
    'mt.code.in':'Importado', 'mt.code.cur':'O save atual está mais avançado; só records unidos', 'mt.code.err':'Código inválido ({w})', 'mt.code.newer':'Código de uma versão mais nova. Recarregue e tente de novo',
    'mt.reset':'Recomeçar', 'mt.reset.q1':'Recomeçar do zero?', 'mt.reset.t1':'Estrelas, bases e recursos serão apagados.',
    'mt.reset.q2':'Apagar mesmo?', 'mt.reset.t2':'Não dá para desfazer.', 'mt.reset.yes':'Apagar',
    'mt.reset.done':'Começando do zero', 'mt.owned':'Você já tem', 'mt.stat.flights':'Voos', 'mt.stat.stars':'Estrelas'
  }
});

/* ───────── 작은 도구 ───────── */
const t = (k, v) => SZF.t(k, v);
const Lg = o => SZF.L(o);
const ic = (n, s, c) => SZF.icon(n, s, c);
const DATA = () => SZF.data;
const S = () => SZF.save.get();
const now = () => SZF.now();
const fmt = n => SZF.fmt(n);
const sfx = n => { try{ SZF.audio && SZF.audio.sfx && SZF.audio.sfx(n); }catch(_){} };
const wait = ms => new Promise(r => setTimeout(r, ms));
const race = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), wait(ms)]);
const RES = ['prp', 'aly', 'dat'];
const KICON = { ice: 'ice', foundry: 'foundry', obs: 'obs', relay: 'relay' };
const KRES = { ice: 'prp', foundry: 'aly', obs: 'dat' };
const TICON = { hull: 'heartf', damp: 'clock', tank: 'prp', shield: 'shield', spec: 'eye', relay: 'relay' };
const GRADE_KEY = { A: 'mt.arc.A', B: 'mt.arc.B', C: 'mt.arc.C', D: 'mt.arc.D' };
const LANG_NAMES = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文', es: 'Español', pt: 'Português' };
const BARK_BY = { ice: 'b08', foundry: 'b02', obs: 'b09', relay: 'b10' };
const CAP = 40;

function tap(el, fn){
  press(el, fn);
  el.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); el.click(); } });
  return el;
}
function fmtRate(x){ return x <= 0 ? '0' : (x >= 10 ? String(Math.round(x)) : String(Math.round(x * 10) / 10)); }
function chip(res, text, cls){ return '<span class="szf-chip ' + res + (cls ? ' ' + cls : '') + '">' + ic(res, 14) + '<b class="szf-num">' + text + '</b></span>'; }
function setArt(el, sceneId, full){
  const sc = DATA().scene(sceneId);
  const url = full ? DATA().full(sceneId) : DATA().thumb(sceneId);
  el.style.backgroundImage = 'url("' + url + '"),linear-gradient(160deg,' + sc.a + ',' + sc.b + ')';
}
function destName(id){ const d = DATA().DEST[id]; return d ? Lg(d.name) : id; }
function secName(d){ const sc = DATA().SECTORS[d.sec - 1]; return sc ? Lg(sc.name) : ''; }
function rateAt(kind, lv, id){
  const B = DATA().BUILD[kind]; if(!B || !B.res) return 0;
  const d = DATA().DEST[id];
  const eff = (!d || !d.lean || d.lean === kind) ? 1 : DATA().LEAN_OFF;
  return B.rate * lv * eff * (1 + SZF.econ.relayBonus());
}
const rateOf = c => rateAt(c.b, c.lv, c.id);
function rectOf(el){
  let r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
  if(!r || (!r.width && !r.height)){
    const b = ui.col.getBoundingClientRect();
    r = { left: b.left + b.width / 2, top: b.top + b.height * .62, width: 0, height: 0 };
  }
  return r;
}
function pick(arr){ return arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : null; }
function wob(el){ if(!el) return; el.classList.remove('szf-mt-wob'); void el.offsetWidth; el.classList.add('szf-mt-wob'); setTimeout(() => el.classList.remove('szf-mt-wob'), 420); }
function lack(cost){
  const s = S();
  for(const k of ['aly', 'prp']){ const need = (cost[k] || 0) - s.res[k]; if(need > 0) return { r: k, n: need }; }
  return null;
}
function needToast(l){ ui.toast({ icon: l.r, text: t('mt.need', { n: fmt(l.n), r: t('res.' + l.r) }) }); }

/* ───────── 상태 ───────── */
const ST = { hl: null, hls: null, hlTech: null, prevRate: {}, showAll: false, sheets: [], lastPct: null, sum: null };
const fl = { collect: null, pods: null, sig: '' };

/* 열려 있는 시트: 저장·언어가 바뀌면 스스로 다시 그린다 */
function track(sh, redraw){
  const e = { sh, redraw };
  ST.sheets.push(e);
  sh.closed.then(() => { const i = ST.sheets.indexOf(e); if(i >= 0) ST.sheets.splice(i, 1); });
  return e;
}
function redrawSheets(){ ST.sheets.slice().forEach(e => { try{ e.redraw(); }catch(err){ console.error(err); } }); }
function head(sh, title, right){
  return h('div', { class: 'szf-mt-hd' },
    h('b', { class: 'szf-ttl', text: title }),
    h('span', { class: 'szf-grow' }),
    right || null,
    h('button', { class: 'szf-ib szf-mt-x', 'aria-label': t('close'), html: ic('close', 20), press: () => sh.close() }));
}

/* ───────── 떠 있는 버튼: 수확 · 지구 보급 ───────── */
function ensureFloat(){
  const H = ui.hosts && ui.hosts.float;
  if(!H) return false;
  if(fl.collect && fl.collect.isConnected) return true;
  fl.collect = h('button', { class: 'szf-mt-fchip collect', hidden: true });
  fl.pods = h('button', { class: 'szf-mt-fchip pods', hidden: true });
  press(fl.collect, () => meta.collect(fl.collect));
  press(fl.pods, () => claimPods(fl.pods));
  H.append(fl.collect, fl.pods);
  fl.sig = '';
  return true;
}
function updateFloat(){
  if(!ensureFloat()) return;
  let p = { prp: 0, aly: 0, dat: 0, full: false }, pd = { n: 0 }, has = false;
  try{ p = SZF.econ.pending(now()); pd = SZF.econ.pods(now()); has = S().col.length > 0; }catch(_){ return; }
  const any = has && (p.prp + p.aly + p.dat) > 0;
  const sig = [p.prp, p.aly, p.dat, p.full ? 1 : 0, any ? 1 : 0, pd.n, SZF.lang].join('|');
  if(sig !== fl.sig){
    fl.sig = sig;
    fl.collect.hidden = !any;
    fl.collect.classList.toggle('full', !!(any && p.full));
    if(any){
      fl.collect.setAttribute('aria-label', t('mt.harvest'));
      fl.collect.innerHTML = '<span class="ci">' + ic('down', 18) + '</span><span class="lb">' + t('mt.harvest') + '</span>' +
        RES.filter(r => p[r] > 0).map(r => chip(r, fmt(p[r]), 'szf-mt-bare')).join('');
    }
    fl.pods.hidden = !(pd.n > 0);
    if(pd.n > 0){
      fl.pods.setAttribute('aria-label', t('mt.pod'));
      fl.pods.innerHTML = '<span class="ci">' + ic('pod', 20) + '</span><span class="lb">' + t('mt.pod') + '</span><b class="szf-num n">×' + pd.n + '</b>';
    }
  }
  let opr = false;
  try{ opr = !!(SZF.outpost && SZF.outpost.anyReady()); }catch(_){}
  try{ ui.tabs.badge('colony', !!(has && (p.full || opr))); }catch(_){}
  try{ SZF.outpost && SZF.outpost.hint.sync(); }catch(_){}   // 기존 거점 사람용 펄스·안내 줄(OUTPOST.md 5.5c)
}

function claimPods(fromEl){
  const r = rectOf(fromEl);
  let got;
  try{ got = SZF.econ.claimPods(now()); }catch(e){ console.error(e); return null; }
  if(!(got.prp + got.aly + got.dat > 0)){ sfx('deny'); return got; }
  sfx('pod');
  ui.fly(r, got);
  const line = pick(DATA().STORY.bora.pod);
  if(line) ui.toast({ icon: 'pod', text: Lg(line), ms: 2800 });
  try{ SZF.ads && SZF.ads.slot && SZF.ads.slot('supply_collect', { kind: 'pods', got }); }catch(_){}
  updateFloat();
  return got;
}

/* 수확 — 전 거점 합산 한 번. 자원은 이미 저장된 뒤에 날아간다 */
meta.collect = function(fromEl){
  const r = rectOf(fromEl || (fl.collect && !fl.collect.hidden ? fl.collect : null));
  let got;
  try{ got = SZF.econ.collect(now()); }catch(e){ console.error(e); return { prp: 0, aly: 0, dat: 0 }; }
  if(!(got.prp + got.aly + got.dat > 0)){ sfx('deny'); return got; }
  ui.fly(r, got);
  if(ui.calm) sfx('coin');
  try{ SZF.ads && SZF.ads.slot && SZF.ads.slot('supply_collect', { kind: 'harvest', got }); }catch(_){}
  updateFloat();
  return got;
};

/* ───────── 건물이 일하는 작은 그림(CSS 로 움직인다) ───────── */
function vignette(kind, lv){
  const g = '<ellipse cx="100" cy="101" rx="92" ry="6" fill="rgba(0,0,0,.4)"/><path d="M10 98h180" stroke="#2c3b66" stroke-width="5" stroke-linecap="round"/>';
  let body = '';
  if(kind === 'ice') body =
    '<g class="vg-shard"><polygon points="20,98 31,60 42,98" fill="#d4f8ff" opacity=".9"/><polygon points="36,98 50,72 62,98" fill="#8fdcf5"/>' +
    '<polygon points="152,98 164,64 176,98" fill="#d4f8ff" opacity=".85"/><polygon points="168,98 180,82 192,98" fill="#8fdcf5"/></g>' +
    '<path d="M84 98l11-54h10l11 54" fill="none" stroke="#9db0e0" stroke-width="2.4" stroke-linejoin="round"/><path d="M89 80h22M92 63h16" stroke="#9db0e0" stroke-width="2"/>' +
    '<rect x="86" y="36" width="28" height="13" rx="3" fill="#2a3a6e" stroke="#9db0e0" stroke-width="2"/>' +
    '<g class="vg-piston"><rect x="98.4" y="48" width="3.2" height="38" fill="#cfe0ff"/><polygon points="94.5,86 105.5,86 100,98" fill="#7CE7FF"/></g>' +
    '<circle class="vg-blink" cx="100" cy="31" r="3" fill="#7CE7FF"/>' +
    '<circle class="vg-puff" cx="116" cy="86" r="3.4" fill="#d4f8ff"/><circle class="vg-puff d2" cx="121" cy="90" r="2.6" fill="#d4f8ff"/><circle class="vg-puff d3" cx="112" cy="90" r="2.2" fill="#d4f8ff"/>';
  else if(kind === 'foundry') body =
    '<rect x="50" y="58" width="86" height="40" rx="4" fill="#2b3558" stroke="#8ea0cf" stroke-width="2"/>' +
    '<path d="M46 58l9-13h72l9 13z" fill="#3a4672" stroke="#8ea0cf" stroke-width="2" stroke-linejoin="round"/>' +
    '<rect x="112" y="22" width="15" height="26" fill="#34406a" stroke="#8ea0cf" stroke-width="2"/>' +
    '<rect class="vg-glow" x="62" y="70" width="24" height="17" rx="3" fill="#FFB86B"/><rect class="vg-glow d2" x="96" y="70" width="24" height="17" rx="3" fill="#FFB86B"/>' +
    '<circle class="vg-smoke" cx="119" cy="20" r="5" fill="#9aa6c4"/><circle class="vg-smoke d2" cx="119" cy="20" r="5" fill="#9aa6c4"/><circle class="vg-smoke d3" cx="119" cy="20" r="5" fill="#9aa6c4"/>' +
    '<path d="M150 98l5-9h15l5 9z" fill="#FFB86B"/><path d="M162 89l4-8h13l4 8z" fill="#ffd9a8"/>';
  else if(kind === 'obs') body =
    '<path d="M62 98a38 38 0 0 1 76 0z" fill="#2b3558" stroke="#8ea0cf" stroke-width="2"/>' +
    '<path d="M95 98V70a5 5 0 0 1 10 0v28" fill="#0b1230" opacity=".75"/>' +
    '<g class="vg-dish"><path d="M76 50Q100 78 124 50" fill="none" stroke="#B9A4FF" stroke-width="4.5" stroke-linecap="round"/><path d="M80 52L100 30M120 52L100 30" stroke="#8d7fd6" stroke-width="1.8"/><circle cx="100" cy="29" r="3" fill="#e6dcff"/></g>' +
    '<circle class="vg-ring" cx="100" cy="29" r="7" fill="none" stroke="#B9A4FF" stroke-width="1.6"/>' +
    '<circle class="vg-tw" cx="40" cy="30" r="1.8" fill="#e6dcff"/><circle class="vg-tw d2" cx="162" cy="22" r="1.6" fill="#e6dcff"/><circle class="vg-tw d3" cx="150" cy="52" r="1.4" fill="#e6dcff"/>';
  else body =
    '<path d="M84 98l7-12h18l7 12z" fill="#2b3558" stroke="#8ea0cf" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M100 86V40" stroke="#9db0e0" stroke-width="3" stroke-linecap="round"/><path d="M92 74h16M94 60h12" stroke="#9db0e0" stroke-width="2"/>' +
    '<circle cx="100" cy="36" r="5.5" fill="#6EF0A6"/>' +
    '<circle class="vg-wave" cx="100" cy="36" r="9" fill="none" stroke="#6EF0A6" stroke-width="1.8"/><circle class="vg-wave d2" cx="100" cy="36" r="9" fill="none" stroke="#6EF0A6" stroke-width="1.8"/><circle class="vg-wave d3" cx="100" cy="36" r="9" fill="none" stroke="#6EF0A6" stroke-width="1.8"/>';
  const el = h('div', { class: 'szf-mt-vg szf-mt-k-' + kind, style: { '--lv': String(lv || 1) }, 'aria-hidden': 'true' });
  el.innerHTML = '<svg viewBox="0 0 200 110" width="100%" height="100%">' + g + body + '</svg>';
  return el;
}

/* ───────── 식민지 탭 ───────── */
function colonyLocked(){
  try{ return SZF.econ.stars('m01') > 0 ? false : t('mt.locked.colony'); }catch(_){ return false; }
}
function secTitle(text, n){
  return h('div', { class: 'szf-sec' }, h('span', { text }), n != null ? h('span', { class: 'szf-num', text: String(n) }) : null);
}
function dots(lv){
  let s = '<span class="szf-mt-dots" aria-label="Lv ' + lv + '">';
  for(let i = 1; i <= 5; i++) s += '<i class="' + (i <= lv ? 'on' : '') + '"></i>';
  return s + '</span>';
}
function foundIds(){
  const out = [];
  DATA().ORDER.forEach(id => {
    const c = SZF.econ.canFound(id);
    if(c.kinds.length && (c.ok || c.why === 'aly')) out.push(id);
  });
  return out.reverse();
}
function thumbEl(id, round){
  const d = DATA().DEST[id];
  const el = h('div', { class: 'szf-thumb szf-mt-th' + (round ? ' round' : '') });
  if(d) setArt(el, d.scene, false);
  return el;
}

function buildSummary(){
  const rates = SZF.econ.rates();
  const row = h('div', { class: 'szf-mt-rates' });
  RES.forEach(r => {
    row.append(h('div', { class: 'szf-mt-rate ' + r + (rates[r] > 0 ? '' : ' z'),
      html: ic(r, 20) + '<b class="szf-num">+' + fmtRate(rates[r]) + '</b><i>/h</i>' }));
  });
  const fill = h('i');
  const track = h('div', { class: 'szf-mt-gauge' }, fill);
  const lbl = h('span', { class: 'szf-mt-gl' });
  const pct = h('b', { class: 'szf-num' });
  const btn = h('button', { class: 'szf-btn pri big szf-mt-harv' });
  press(btn, () => meta.collect(btn));
  const card = h('div', { class: 'szf-mt-sum szf-glass' }, row,
    h('div', { class: 'szf-mt-gl-row' }, h('span', { html: ic('clock', 15) }), lbl, pct), track, btn);
  ST.sum = { card, fill, track, lbl, pct, btn, drawn: false };
  refreshSum();
  return card;
}
function refreshSum(){
  const sm = ST.sum;
  if(!sm) return; /* 붙기 전 카드도 채운다 — 수확·업그레이드·깨어남 뒤 다시 그릴 때 빈 버튼이 되지 않게 */
  const s = S(), p = SZF.econ.pending(now());
  const cap = SZF.econ.capH() * 3600000;
  const el = s.claim ? Math.max(0, now() - s.claim) : 0;
  const frac = Math.min(1, el / cap);
  if(!sm.drawn){
    sm.drawn = true;
    if(ST.lastPct != null){
      sm.fill.style.width = (ST.lastPct * 100) + '%';
      requestAnimationFrame(() => requestAnimationFrame(() => { sm.fill.style.width = (frac * 100) + '%'; }));
    } else sm.fill.style.width = (frac * 100) + '%';
  } else sm.fill.style.width = (frac * 100) + '%';
  ST.lastPct = frac;
  sm.track.classList.toggle('full', !!p.full);
  sm.lbl.textContent = p.full ? t('mt.isFull') : t('mt.fullIn', { t: SZF.fmtDur(cap - el) });
  sm.card.classList.toggle('isfull', !!p.full);
  sm.pct.textContent = Math.floor(frac * 100) + '%';
  const any = p.prp + p.aly + p.dat > 0;
  sm.btn.className = 'szf-btn big szf-mt-harv ' + (p.full ? 'gold szf-mt-gpulse' : 'pri');
  sm.btn.disabled = !any;
  sm.btn.innerHTML = '<span class="ci">' + ic('down', 20) + '</span><span class="lb">' + t('mt.harvest') + '</span>' +
    RES.filter(r => p[r] > 0).map(r => chip(r, fmt(p[r]), 'szf-mt-bare')).join('');
}

function colonyCard(c){
  const d = DATA().DEST[c.id], B = DATA().BUILD[c.b];
  if(!d || !B) return null;
  const card = h('div', { class: 'szf-card szf-mt-card szf-mt-k-' + c.b, role: 'button', tabindex: '0', 'data-id': c.id });
  const th = thumbEl(c.id, true);
  th.append(h('span', { class: 'szf-mt-bd szf-mt-k-' + c.b, html: ic(KICON[c.b], 14) }));
  const sub = h('span', { class: 'szf-sub szf-mt-sub' });
  const right = h('div', { class: 'szf-mt-right' });
  if(c.b === 'relay'){
    sub.innerHTML = '<span class="szf-mt-bn">' + ic('relay', 16) + '</span>' +
      '<span class="szf-chip szf-mt-bare szf-mt-k-relay"><b class="szf-num">+' + Math.round((B.bonus || 0) * 100) + '%</b></span>' +
      '<span class="szf-chip szf-mt-bare szf-mt-k-relay">' + ic('clock', 12) + '<b class="szf-num">+' + (B.capH || 1) + 'h</b></span>';
  } else {
    const r = rateOf(c);
    sub.innerHTML = dots(c.lv) + '<span class="szf-chip ' + KRES[c.b] + ' szf-mt-bare">' + ic(KRES[c.b], 13) + '<b class="szf-num szf-mt-rn">' +
      t('mt.perH', { n: fmtRate(r) }) + '</b></span>';
    const cost = SZF.econ.upCost(c.id);
    if(cost){
      const s = S();
      const can = s.res.aly >= cost.aly && s.res.prp >= cost.prp;
      const up = h('button', { class: 'szf-mt-up' + (can ? '' : ' no'), 'aria-label': t('upgrade'),
        html: '<span class="ar">' + ic('up', 18) + '</span><span class="cs">' +
          '<span class="aly">' + ic('aly', 13) + '<b class="szf-num">' + fmt(cost.aly) + '</b></span>' +
          (cost.prp ? '<span class="prp">' + ic('prp', 13) + '<b class="szf-num">' + fmt(cost.prp) + '</b></span>' : '') + '</span>' });
      press(up, ev => { ev.stopPropagation(); doUpgrade(c.id, up); });
      right.append(up);
    } else {
      right.append(h('span', { class: 'szf-mt-maxb', text: t('mt.max') }));
    }
  }
  if(c.b !== 'relay'){ let ob = null; try{ ob = SZF.outpost && SZF.outpost.button(c.id, { size: 'card' }); }catch(_){ ob = null; } if(ob) right.insertBefore(ob, right.firstChild); }   // 개척지 단추(OUTPOST.md 5.5a)
  card.append(th, h('div', { class: 'szf-grow' }, h('span', { class: 'szf-name', text: destName(c.id) }), sub), right);
  tap(card, () => openColony(c.id));
  return card;
}

function doUpgrade(id, btn){
  const cost = SZF.econ.upCost(id);
  if(!cost) return { ok: false };
  const l = lack(cost);
  if(l){ sfx('deny'); wob(btn); needToast(l); return { ok: false }; }
  const c = S().col.find(x => x.id === id);
  ST.hl = id; ST.hls = id; ST.prevRate[id] = c ? rateOf(c) : 0;
  const r = SZF.econ.upgrade(id);
  ST.hl = null; ST.hls = null;
  if(!r.ok){ sfx('deny'); return r; }
  sfx('star2');
  return r;
}

function foundCard(id){
  const d = DATA().DEST[id], c = SZF.econ.canFound(id);
  const kinds = h('span', { class: 'szf-mt-kinds' });
  c.kinds.forEach(k => kinds.append(h('span', { class: 'szf-mt-k szf-mt-k-' + k + (d.lean === k ? ' lean' : ''), html: ic(KICON[k], 15) })));
  const costEl = c.cost === 0
    ? h('span', { class: 'szf-chip szf-mt-free', text: t('free') })
    : h('span', { class: 'szf-chip aly' + (c.ok ? '' : ' szf-mt-lack'), html: ic('aly', 14) + '<b class="szf-num">' + fmt(c.cost) + '</b>' });
  const card = h('div', { class: 'szf-card szf-mt-fcard', role: 'button', tabindex: '0', 'data-id': id },
    thumbEl(id, true),
    h('div', { class: 'szf-grow' }, h('span', { class: 'szf-name', text: destName(id) }), h('span', { class: 'szf-sub szf-mt-sub' }, kinds)),
    h('div', { class: 'szf-mt-right' }, costEl, h('span', { class: 'szf-mt-plus', html: ic('plus', 16) })));
  tap(card, () => meta.foundSheet(id));
  return card;
}

function renderColony(V){
  ST.sum = null;
  const wrap = h('div', { class: 'szf-mt-wrap' });
  V.append(wrap);
  const cols = S().col;
  const cand = foundIds();
  if(!cols.length){
    wrap.append(h('div', { class: 'szf-mt-empty' },
      h('div', { class: 'szf-mt-lk' }, ui.face('theo', 'smile', 150)),
      h('p', { text: t(cand.length ? 'mt.empty.go' : 'mt.empty') })));
  } else {
    wrap.append(buildSummary());
    wrap.append(secTitle(t('mt.sec.mine'), cols.length));
    cols.forEach(c => { const el = colonyCard(c); if(el) wrap.append(el); });
  }
  if(cand.length){
    wrap.append(secTitle(t('mt.sec.can'), cand.length));
    const lim = ST.showAll ? cand.length : 4;
    cand.slice(0, lim).forEach(id => wrap.append(foundCard(id)));
    if(cand.length > 4){
      const more = h('button', { class: 'szf-mt-more', text: ST.showAll ? t('mt.less') : t('mt.more', { n: cand.length - 4 }) });
      press(more, () => { ST.showAll = !ST.showAll; ui.tabs.rerender(); });
      wrap.append(more);
    }
  }
  /* 방금 올린 카드: 테두리가 반짝이고 시간당 숫자가 올라간다 */
  if(ST.hl){
    const id = ST.hl, card = wrap.querySelector('.szf-mt-card[data-id="' + id + '"]');
    ST.hl = null;
    if(card){
      card.classList.add('szf-mt-hl');
      const n = card.querySelector('.szf-mt-rn'), c = S().col.find(x => x.id === id), from = ST.prevRate[id];
      if(n && c && from != null) ui.tween(n, from * 10, rateOf(c) * 10, 550, v => t('mt.perH', { n: fmtRate(v / 10) }));
    }
  }
}

/* ───────── 거점 시트(올리기) ───────── */
function openColony(id){
  const d = DATA().DEST[id];
  if(!d || !S().col.some(c => c.id === id)) return null;
  const sh = ui.sheet({ cls: 'szf-mt-sh' });
  const box = h('div', { class: 'szf-mt-box' });
  sh.body.append(box);
  let shown = null;
  function redraw(){
    const c = S().col.find(x => x.id === id);
    if(!c){ sh.close(); return; }
    const B = DATA().BUILD[c.b];
    box.innerHTML = '';
    const art = h('div', { class: 'szf-mt-art' });
    setArt(art, d.scene, true);
    art.append(h('div', { class: 'szf-mt-shade' }), vignette(c.b, c.lv),
      h('div', { class: 'szf-mt-cap' }, h('b', { class: 'szf-ttl', text: destName(id) }), h('span', { text: secName(d) })),
      h('button', { class: 'szf-ib szf-mt-x glassb', 'aria-label': t('close'), html: ic('close', 20), press: () => sh.close() }));
    box.append(art);
    const barkId = d.fictional ? 'b04' : BARK_BY[c.b];
    const bark = DATA().STORY.barks.find(x => x.id === barkId);
    box.append(h('div', { class: 'szf-mt-say' }, ui.face('theo', 'grin', 64, { head: true, ring: true }), h('p', { text: bark ? Lg(bark) : '' })));
    const stat = h('div', { class: 'szf-mt-stat' });
    stat.append(h('span', { class: 'szf-mt-bn szf-mt-k-' + c.b, html: ic(KICON[c.b], 18) + '<b>' + Lg(B.name) + '</b>' }));
    if(c.b !== 'relay') stat.append(h('span', { html: dots(c.lv) }));
    box.append(stat);
    const chips = h('div', { class: 'szf-mt-chips' });
    if(c.b === 'relay'){
      chips.innerHTML = '<span class="szf-chip szf-mt-k-relay"><b class="szf-num">+' + Math.round((B.bonus || 0) * 100) + '%</b></span>' +
        '<span class="szf-chip szf-mt-k-relay">' + ic('clock', 13) + '<b class="szf-num">+' + (B.capH || 1) + 'h</b></span>';
    } else {
      const now_ = rateOf(c), nx = c.lv < 5 ? rateAt(c.b, c.lv + 1, id) : null;
      const rn = h('b', { class: 'szf-num', text: t('mt.perH', { n: fmtRate(now_) }) });
      const rc = h('span', { class: 'szf-chip ' + KRES[c.b] }); rc.innerHTML = ic(KRES[c.b], 15); rc.append(rn);
      chips.append(rc);
      if(shown != null && shown !== now_) ui.tween(rn, shown * 10, now_ * 10, 550, v => t('mt.perH', { n: fmtRate(v / 10) }));
      shown = now_;
      if(nx != null) chips.append(h('span', { class: 'szf-mt-nx', html: ic('next', 14) + '<b class="szf-num">' + t('mt.perH', { n: fmtRate(nx) }) + '</b>' }));
      if(d.lean){
        const m = d.lean === c.b;
        chips.append(h('span', { class: 'szf-chip szf-mt-bare szf-mt-fit' + (m ? ' on' : ''), html: (m ? ic('starf', 12) : '') + '<b class="szf-num">' + (m ? '100%' : Math.round(DATA().LEAN_OFF * 100) + '%') + '</b>' }));
      }
    }
    box.append(chips);
    if(c.b !== 'relay'){
      let ob = null; try{ ob = SZF.outpost && SZF.outpost.button(id, { size: 'big' }); }catch(_){ ob = null; } if(ob) box.append(ob);   // 개척지 큰 단추 — 올리기 바로 위(OUTPOST.md 5.5a)
      const cost = SZF.econ.upCost(id);
      let btn;
      if(cost){
        const can = !lack(cost);
        btn = h('button', { class: 'szf-btn big szf-mt-upbig ' + (can ? 'gold' : 'no'),
          html: '<span class="ar">' + ic('up', 20) + '</span><span class="lb">' + t('upgrade') + '</span>' +
            '<span class="szf-mt-cst">' + chip('aly', fmt(cost.aly), 'szf-mt-bare') + (cost.prp ? chip('prp', fmt(cost.prp), 'szf-mt-bare') : '') + '</span>' });
        press(btn, () => doUpgrade(id, btn));
      } else {
        btn = h('div', { class: 'szf-mt-maxbar', html: ic('check', 18) + '<b>' + t('mt.max') + '</b>' });
      }
      box.append(btn);
    }
    if(ST.hls === id){ art.classList.add('szf-mt-hl'); }
  }
  redraw();
  track(sh, redraw);
  return sh;
}

/* ───────── 거점 세우기 시트 ───────── */
meta.foundSheet = function(id){
  return new Promise(resolve => {
    let c;
    try{ c = SZF.econ.canFound(id); }catch(e){ resolve(false); return; }
    const d = DATA().DEST[id];
    if(!d || !c.kinds.length || !(c.ok || c.why === 'aly')){ sfx('deny'); resolve(false); return; }
    const prev = S().col.length ? S().col[S().col.length - 1].id : null;
    let sel = c.kinds.indexOf(d.lean) >= 0 ? d.lean : c.kinds[0];
    let finished = false;
    const sh = ui.sheet({ cls: 'szf-mt-sh', onClose: () => { if(!finished) resolve(false); } });
    const box = h('div', { class: 'szf-mt-box' });
    sh.body.append(box);
    function redraw(){
      if(finished) return;
      const cf = SZF.econ.canFound(id);
      if(!cf.kinds.length || !(cf.ok || cf.why === 'aly')){ sh.close(); return; }
      box.innerHTML = '';
      const art = h('div', { class: 'szf-mt-art' });
      setArt(art, d.scene, true);
      art.append(h('div', { class: 'szf-mt-shade' }),
        h('div', { class: 'szf-mt-cap' }, h('b', { class: 'szf-ttl', text: destName(id) }), h('span', { text: secName(d) })),
        h('button', { class: 'szf-ib szf-mt-x glassb', 'aria-label': t('close'), html: ic('close', 20), press: () => sh.close() }));
      box.append(art);
      const grid = h('div', { class: 'szf-mt-opts n' + cf.kinds.length });
      cf.kinds.forEach(k => {
        const B = DATA().BUILD[k];
        const on = k === sel;
        const o = h('button', { class: 'szf-mt-opt szf-mt-k-' + k + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false' });
        let info;
        if(k === 'relay'){
          info = '<span class="szf-chip szf-mt-bare szf-mt-k-relay"><b class="szf-num">+' + Math.round((B.bonus || 0) * 100) + '%</b></span>' +
            '<span class="szf-chip szf-mt-bare szf-mt-k-relay">' + ic('clock', 12) + '<b class="szf-num">+' + (B.capH || 1) + 'h</b></span>';
        } else {
          const m = !d.lean || d.lean === k;
          info = chip(KRES[k], t('mt.perH', { n: fmtRate(rateAt(k, 1, id)) }), 'szf-mt-bare') +
            '<span class="szf-mt-fit' + (m ? ' on' : '') + '">' + (m ? ic('starf', 12) : '') + '<b class="szf-num">' + (m ? '100%' : Math.round(DATA().LEAN_OFF * 100) + '%') + '</b></span>';
        }
        o.innerHTML = '<span class="oi">' + ic(KICON[k], 30) + '</span><b class="nm">' + Lg(B.name) + '</b><span class="oc">' + info + '</span>';
        press(o, () => { sel = k; redraw(); });
        grid.append(o);
      });
      box.append(grid);
      if(cf.kinds.length > 1 && d.lean) box.append(h('p', { class: 'szf-mt-hint', text: t('mt.fit.hint') }));
      else if(cf.kinds.length === 1 && cf.kinds[0] === 'relay') box.append(h('p', { class: 'szf-mt-hint', text: t('mt.relayOnly') }));
      const costHtml = cf.cost === 0 ? '<span class="szf-chip szf-mt-free">' + t('free') + '</span>' : chip('aly', fmt(cf.cost), 'szf-mt-bare');
      const btn = h('button', { class: 'szf-btn big szf-mt-go ' + (cf.ok ? 'gold' : 'no'),
        html: '<span class="ar">' + ic('flag', 20) + '</span><span class="lb">' + t('found') + '</span><span class="szf-mt-cst">' + costHtml + '</span>' });
      press(btn, () => {
        const q = SZF.econ.canFound(id);
        if(!q.ok){ sfx('deny'); wob(btn); if(q.why === 'aly') needToast({ r: 'aly', n: q.cost - S().res.aly }); return; }
        if(finished) return;
        finished = true;                      /* 저장 이벤트가 이 시트를 다시 그리다 닫지 않게 먼저 표시 */
        const r = SZF.econ.found(id, sel);
        if(!r.ok){ finished = false; sfx('deny'); return; }
        sfx('found');
        sh.close(true);
        afterFound(id, prev).then(() => resolve(true));
      });
      box.append(btn);
    }
    redraw();
    track(sh, redraw);
  });
};
/* 시트가 닫힌 뒤: 지도로 가서 불빛이 켜지고, 이어진 거점이 있으면 빔이 달린다 */
function afterFound(id, prev){
  return (async () => {
    try{ ui.tabs.show('map'); }catch(_){}
    const st = SZF.stage;
    try{ st && st.focus && st.focus(id, { smooth: true }); }catch(_){}
    await wait(ui.calm ? 30 : 260);
    if(st && st.fx){
      await race(st.fx('found', { id }), 3500);
      if(prev && prev !== id) await race(st.fx('beam', { from: prev, to: id }), 3500);
    }
    const b = DATA().STORY.barks.find(x => x.id === 'b06');
    if(b) ui.toast({ icon: 'colony', text: Lg(b) });
    updateFloat();
    try{ SZF.outpost && SZF.outpost.afterFound(id); }catch(e){ console.error(e); }   // 첫 개척지가 되는 거점이면 개척지가 한 번 저절로 열린다(OUTPOST.md 5.5b)
  })().catch(e => { console.error(e); });
}

/* ───────── 기지 탭 ───────── */
function codexHas(i){ const c = S().codex; return !!((c[(i / 30) | 0] || 0) & (1 << (i % 30))); }
function markRead(i){
  if(codexHas(i)) return;
  SZF.save.commit(s => { const w = (i / 30) | 0; while(s.codex.length <= w) s.codex.push(0); s.codex[w] |= (1 << (i % 30)); });
}
function archUnlocked(a){
  const u = a.unlock || {};
  if(u.dest) return SZF.econ.stars(u.dest) > 0;
  if(u.sec) return S().sec.open >= u.sec;
  return true;
}
function todayDat(){
  const cl = S().cl;
  return cl.day === SZF.util.dayNum(now()) ? cl.dat : 0;
}
function techInfo(){
  const st = SZF.econ.techState(), s = S();
  return { st, own: st.filter(x => x.own).length, buy: st.some(x => !x.own && !x.locked && s.res.dat >= x.cost) };
}
function archInfo(){
  const A = DATA().ARCHIVE;
  let un = 0, nw = 0;
  A.forEach((a, i) => { if(archUnlocked(a)){ un++; if(!codexHas(i)) nw++; } });
  return { un, nw, total: A.length };
}

function renderBase(V){
  const wrap = h('div', { class: 'szf-mt-wrap' });
  V.append(wrap);
  const s = S(), D_ = DATA();
  /* 맨 위: 기지 그림 + 보라 + 보라의 한마디 */
  const hero = h('div', { class: 'szf-mt-hero' });
  setArt(hero, 's016', true);
  const line = (D_.STORY.bora.ready || [])[0];
  hero.append(h('div', { class: 'szf-mt-shade' }),
    h('div', { class: 'szf-mt-htl' }, h('b', { class: 'szf-ttl', text: t('mt.tab.base') }), h('span', { text: 'SPACE-Z' })),
    h('div', { class: 'szf-mt-lkr' }, ui.face('bora', 'smile', 128)),
    line ? h('div', { class: 'szf-mt-bora' }, h('i', { text: 'BORA' }), h('p', { text: Lg(line) })) : null);
  wrap.append(hero);

  const ti = techInfo(), ai = archInfo();
  const grid = h('div', { class: 'szf-mt-grid' });
  function tile(id, icon, scene, label, status, dot, fn){
    const el = h('button', { class: 'szf-mt-tile', 'data-t': id });
    setArt(el, scene, false);
    el.append(h('span', { class: 'szf-mt-tshade' }),
      h('span', { class: 'ti', html: ic(icon, 30) }),
      h('b', { class: 'tl', text: label }),
      h('span', { class: 'ts szf-num', text: status }));
    if(dot) el.append(h('span', { class: 'szf-mt-dot' }));
    press(el, fn);
    grid.append(el);
  }
  tile('tech', 'tech', 's050', t('mt.t.tech'), ti.own + '/' + ti.st.length, ti.buy, openTech);
  tile('archive', 'book', 's001', t('mt.t.archive'), ai.un + '/' + ai.total, ai.nw > 0, openArchive);
  tile('classic', 'launch', 's049', t('mt.t.classic'), todayDat() + '/40', false, openClassic);
  tile('settings', 'gear', 's098', t('mt.t.settings'), String(SZF.lang).toUpperCase(), false, openSettings);
  wrap.append(grid);
  wrap.append(h('div', { class: 'szf-mt-stats',
    html: '<span aria-label="' + t('mt.stat.flights') + '">' + ic('launch', 16) + '<b class="szf-num">' + fmt(s.stats.flights) + '</b></span>' +
      '<span aria-label="' + t('mt.stat.stars') + '">' + ic('starf', 16) + '<b class="szf-num">' + fmt(SZF.econ.totalStars()) + '</b></span>' +
      '<span>' + ic('trophy', 16) + '<b class="szf-num">' + fmt(s.stats.wins) + '</b></span>' }));
}

/* ── 기술 ── */
function openTech(){
  const sh = ui.sheet({ cls: 'szf-mt-sh' });
  const box = h('div', { class: 'szf-mt-box' });
  sh.body.append(box);
  let shown = S().res.dat;
  const datB = h('b', { class: 'szf-num', text: fmt(shown) });
  const datChip = h('span', { class: 'szf-chip dat szf-mt-bal', html: ic('dat', 15) });
  datChip.append(datB);
  box.append(head(sh, t('mt.t.tech'), datChip));
  const list = h('div', { class: 'szf-mt-list' });
  box.append(list);
  function redraw(){
    list.innerHTML = '';
    const s = S();
    const to = s.res.dat;
    if(to !== shown){ ui.tween(datB, shown, to, 500); datChip.classList.remove('bump'); void datChip.offsetWidth; datChip.classList.add('bump'); shown = to; }
    SZF.econ.techState().forEach(ts => {
      const T = DATA().TECH.find(x => x.id === ts.id);
      if(!T) return;
      const can = !ts.own && !ts.locked && s.res.dat >= ts.cost;
      const state = ts.own ? 'own' : (ts.locked ? 'lock' : (can ? 'can' : 'no'));
      let right;
      if(ts.own) right = h('span', { class: 'szf-mt-own', html: ic('check', 16) + '<b>' + t('owned') + '</b>' });
      else if(ts.locked) right = h('span', { class: 'szf-mt-lockb', html: ic('lock', 15) + '<b>' + t('sector', { n: T.sec || 1 }) + '</b>' });
      else right = h('span', { class: 'szf-mt-price', html: '<span class="p">' + ic('dat', 15) + '<b class="szf-num">' + fmt(ts.cost) + '</b></span><i>' + t('mt.tech.perm') + '</i>' });
      const card = h('div', { class: 'szf-card szf-mt-tech ' + state, role: 'button', tabindex: '0', 'data-id': ts.id },
        h('span', { class: 'szf-mt-ti', html: ic(TICON[ts.id] || 'tech', 24) }),
        h('div', { class: 'szf-grow' }, h('span', { class: 'szf-name', text: Lg(T.name) }), h('span', { class: 'szf-sub', text: Lg(T.desc) })), right);
      tap(card, () => buyTech(ts.id, card));
      list.append(card);
    });
    if(ST.hlTech){
      const c = list.querySelector('[data-id="' + ST.hlTech + '"]');
      ST.hlTech = null;
      if(c) c.classList.add('szf-mt-hl');
    }
  }
  redraw();
  track(sh, redraw);
  return sh;
}
function buyTech(id, card){
  const ts = SZF.econ.techState().find(x => x.id === id);
  if(!ts) return;
  if(ts.own){ sfx('deny'); ui.toast({ icon: 'check', text: t('mt.owned') }); return; }
  const T = DATA().TECH.find(x => x.id === id);
  if(ts.locked){ sfx('deny'); wob(card); ui.toast({ icon: 'lock', text: t('sector', { n: T ? T.sec : 1 }) }); return; }
  const s = S();
  if(s.res.dat < ts.cost){ sfx('deny'); wob(card); needToast({ r: 'dat', n: ts.cost - s.res.dat }); return; }
  ST.hlTech = id;
  const r = SZF.econ.buyTech(id);
  ST.hlTech = null;
  if(!r.ok){ sfx('deny'); return; }
  sfx('tech');
}

/* ── 기록 보관소 ── */
function gradeEl(g, big){
  return h('span', { class: 'szf-mt-grade g' + g + (big ? ' big' : ''), text: g });
}
function openArchive(){
  const sh = ui.sheet({ cls: 'szf-mt-sh' });
  const box = h('div', { class: 'szf-mt-box' });
  sh.body.append(box);
  const ai0 = archInfo();
  const cnt = h('span', { class: 'szf-chip szf-mt-bal' });
  box.append(head(sh, t('mt.t.archive'), cnt));
  const list = h('div', { class: 'szf-mt-list' });
  box.append(list);
  function redraw(){
    list.innerHTML = '';
    const ai = archInfo();
    cnt.innerHTML = ic('book', 15) + '<b class="szf-num">' + ai.un + '/' + ai.total + '</b>';
    DATA().ARCHIVE.forEach((a, i) => {
      const un = archUnlocked(a), seen = codexHas(i);
      const row = h('div', { class: 'szf-card szf-mt-arc' + (un ? '' : ' lock'), role: 'button', tabindex: '0', 'data-i': String(i) },
        un ? gradeEl(a.grade) : h('span', { class: 'szf-mt-grade gx', html: ic('lock', 15) }),
        h('div', { class: 'szf-grow szf-mt-atl' }, h('span', { class: 'szf-name', text: un ? Lg(a.title) : '???' }),
          un && !seen ? h('span', { class: 'szf-mt-newb', text: t('mt.new') }) : null),
        h('span', { class: 'szf-mt-chev', html: un ? ic('next', 16) : '' }));
      tap(row, () => { if(un) readArchive(i); else { sfx('deny'); wob(row); } });
      list.append(row);
    });
  }
  redraw();
  track(sh, redraw);
  void ai0;
  return sh;
}
function readArchive(i){
  const a = DATA().ARCHIVE[i];
  if(!a || !archUnlocked(a)) return null;
  markRead(i);
  const sh = ui.sheet({ cls: 'szf-mt-sh szf-mt-rd' });
  const box = h('div', { class: 'szf-mt-box' });
  sh.body.append(box);
  box.append(h('div', { class: 'szf-mt-rdh' }, gradeEl(a.grade, true),
    h('div', { class: 'szf-grow' }, h('b', { class: 'szf-mt-rdt', text: Lg(a.title) }), h('span', { class: 'szf-mt-rdg', text: t(GRADE_KEY[a.grade] || 'mt.arc.D') })),
    h('button', { class: 'szf-ib szf-mt-x', 'aria-label': t('close'), html: ic('close', 20), press: () => sh.close() })));
  box.append(h('p', { class: 'szf-mt-body', text: Lg(a.body) }));
  return sh;
}

/* ── 클래식 비행 ── */
function openClassic(){
  const sh = ui.sheet({ cls: 'szf-mt-sh' });
  const box = h('div', { class: 'szf-mt-box' });
  sh.body.append(box);
  function redraw(){
    box.innerHTML = '';
    const art = h('div', { class: 'szf-mt-art tall' });
    setArt(art, 's049', true);
    art.append(h('div', { class: 'szf-mt-shade' }),
      h('div', { class: 'szf-mt-lkr in' }, ui.face(ui.pilotId(), 'cheer', 150, { ring: ui.blocHex() })),
      h('div', { class: 'szf-mt-cap' }, h('b', { class: 'szf-ttl', text: 'SPACE-Z' }), h('span', { text: t('mt.t.classic') })),
      h('button', { class: 'szf-ib szf-mt-x glassb', 'aria-label': t('close'), html: ic('close', 20), press: () => sh.close() }));
    box.append(art);
    box.append(h('p', { class: 'szf-mt-line', text: t('mt.classic.line') }));
    const n = todayDat();
    box.append(h('div', { class: 'szf-mt-today' },
      h('span', { html: ic('dat', 16) }), h('span', { class: 'szf-grow', text: t('mt.classic.today') }), h('b', { class: 'szf-num', text: n + '/40' }),
      h('div', { class: 'szf-mt-gauge slim' }, h('i', { style: { width: Math.min(100, n / 40 * 100) + '%' } }))));
    const go = h('button', { class: 'szf-btn pri big szf-mt-go', html: '<span class="ar">' + ic('launch', 20) + '</span><span class="lb">' + t('mt.classic.go') + '</span>' });
    press(go, () => {
      try{
        if(SZF.flight && typeof SZF.flight.classic === 'function') SZF.flight.classic();
        else root.location.href = '/games/dodge/?from=frontier';
      }catch(e){ console.error(e); }
    });
    box.append(go);
  }
  redraw();
  track(sh, redraw);
  return sh;
}

/* ── 설정 ── */
/* 기기 설정(움직임 줄이기)이 켜져 있으면 허브도 차분하다 — 설정 스위치도 켜진 것으로 보여 준다 */
function osCalm(){
  try{ return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(_){ return false; }
}
function applyCalm(){
  const mq = osCalm();
  const want = mq || S().set.motion === 0;
  ui.calm = want;
  if(ui.el) ui.el.classList.toggle('calm', want);
}
async function copyText(txt){
  try{ if(root.navigator && navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(txt); return true; } }catch(_){}
  try{
    const ta = h('textarea', { style: { position: 'fixed', left: '-999px', top: '0', opacity: '0' } });
    ta.value = txt; D.body.append(ta); ta.select();
    const ok = D.execCommand && D.execCommand('copy');
    ta.remove();
    return !!ok;
  }catch(_){ return false; }
}
function openSettings(){
  const sh = ui.sheet({ cls: 'szf-mt-sh' });
  const box = h('div', { class: 'szf-mt-box' });
  sh.body.append(box);
  let mode = '', txt = '';
  function row(icon, label, on, fn){
    const r = h('div', { class: 'szf-mt-row', role: 'switch', 'aria-checked': on ? 'true' : 'false', tabindex: '0' },
      h('span', { class: 'ri', html: ic(icon, 20) }), h('span', { class: 'szf-grow rl', text: label }),
      h('span', { class: 'szf-mt-sw' + (on ? ' on' : '') }, h('i')));
    tap(r, fn);
    return r;
  }
  function motionRow(on){
    if(!osCalm()) return row('bolt', t('mt.set.motion'), on, () => { SZF.save.commit(x => { x.set.motion = x.set.motion === 0 ? 1 : 0; }); });
    /* 기기가 '움직임 줄이기'를 켰으면 기기 설정이 이긴다 — 스위치는 켜진 채 잠기고 저장 값은 건드리지 않는다 */
    const r = h('div', { class: 'szf-mt-row', role: 'switch', 'aria-checked': 'true', 'aria-disabled': 'true', tabindex: '0', style: { opacity: '.6' } },
      h('span', { class: 'ri', html: ic('bolt', 20) }),
      h('span', { class: 'szf-grow rl' }, h('span', { text: t('mt.set.motion') }), h('small', { text: t('mt.set.motionos'), style: { display: 'block', fontSize: '11px', opacity: '.8' } })),
      h('span', { class: 'szf-mt-sw on' }, h('i')));
    return r;
  }
  function redraw(){
    box.innerHTML = '';
    const s = S();
    box.append(head(sh, t('mt.t.settings')));
    const rows = h('div', { class: 'szf-mt-rows' });
    const muted = !!s.set.mute;
    rows.append(row(muted ? 'mute' : 'sound', t('sound'), !muted, () => { SZF.audio.setMute(!muted); if(muted) sfx('tap'); }));
    rows.append(motionRow(s.set.motion === 0));
    if(root.LpFullscreen && typeof root.LpFullscreen.toggle === 'function'){
      const fs = h('div', { class: 'szf-mt-row', role: 'button', tabindex: '0' },
        h('span', { class: 'ri', html: ic('eye', 20) }), h('span', { class: 'szf-grow rl', text: t('mt.set.fs') }), h('span', { class: 'szf-mt-chev', html: ic('next', 16) }));
      tap(fs, () => { try{ root.LpFullscreen.toggle(); }catch(_){} });
      rows.append(fs);
    }
    box.append(rows);
    /* 증인(조종사·후원 연합) */
    if(SZF.witness && SZF.witness.settingsBlock) box.append(SZF.witness.settingsBlock(redraw));
    /* 언어 */
    box.append(h('div', { class: 'szf-mt-lab', html: ic('globe', 16) + '<b>' + t('mt.set.lang') + '</b>' }));
    const lg = h('div', { class: 'szf-mt-langs' });
    Object.keys(LANG_NAMES).forEach(code => {
      const b = h('button', { class: 'szf-mt-lang' + (SZF.lang === code ? ' on' : ''), text: LANG_NAMES[code], 'aria-pressed': SZF.lang === code ? 'true' : 'false' });
      press(b, () => { if(SZF.lang !== code) SZF.setLang(code); });
      lg.append(b);
    });
    box.append(lg);
    /* 저장 코드 */
    box.append(h('div', { class: 'szf-mt-lab', html: ic('save', 16) + '<b>' + t('mt.set.code') + '</b>' }));
    const two = h('div', { class: 'szf-mt-two' });
    const bx = h('button', { class: 'szf-btn' + (mode === 'export' ? ' pri' : ''), text: t('mt.code.copy') });
    const bi = h('button', { class: 'szf-btn' + (mode === 'import' ? ' pri' : ''), text: t('mt.code.import') });
    press(bx, async () => {
      txt = SZF.save.exportCode(); mode = 'export'; redraw();
      const ok = await copyText(txt);
      ui.toast({ icon: ok ? 'check' : 'info', text: t(ok ? 'mt.code.copied' : 'mt.code.manual') });
      const ta = box.querySelector('.szf-mt-ta'); if(ta){ try{ ta.focus(); ta.select(); }catch(_){} }
    });
    press(bi, () => { mode = mode === 'import' ? '' : 'import'; txt = ''; redraw(); });
    two.append(bx, bi);
    box.append(two);
    box.append(h('p', { class: 'szf-mt-note', text: t('mt.code.warn') }));
    if(mode){
      const ta = h('textarea', { class: 'szf-mt-ta', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
        placeholder: t('mt.code.ph'), readonly: mode === 'export' ? true : null, 'aria-label': t('mt.set.code') });
      ta.value = txt;
      ta.addEventListener('input', () => { txt = ta.value; });
      ta.addEventListener('focus', () => { if(mode === 'export'){ try{ ta.select(); }catch(_){} } });
      box.append(ta);
      if(mode === 'import'){
        const ap = h('button', { class: 'szf-btn pri szf-mt-apply', text: t('mt.code.apply') });
        press(ap, () => applyImport());
        box.append(ap);
      }
    }
    /* 처음부터 */
    const rs = h('button', { class: 'szf-mt-reset', html: ic('retry', 18) + '<b>' + t('mt.reset') + '</b>' });
    press(rs, doReset);
    box.append(rs);
  }
  async function applyImport(){
    let code = (txt || '').trim();
    if(!code && root.navigator && navigator.clipboard && navigator.clipboard.readText){ try{ code = (await navigator.clipboard.readText()).trim(); }catch(_){} }
    if(!code){ sfx('deny'); return; }
    const l0 = SZF.lang;
    const r = SZF.save.importCode(code);
    if(r.ok){
      sfx('found');
      mode = ''; txt = '';
      ui.toast({ icon: 'check', text: t(r.took === 'incoming' ? 'mt.code.in' : 'mt.code.cur'), ms: 2800 });
      if(SZF.lang !== l0) SZF.emit('lang', SZF.lang);
      redraw();
    } else {
      sfx('deny');
      ui.toast({ icon: 'info', text: r.why === 'newer' ? t('mt.code.newer') : t('mt.code.err', { w: r.why || '?' }), ms: 3200 });
    }
  }
  async function doReset(){
    if(!(await ui.confirm({ title: t('mt.reset.q1'), text: t('mt.reset.t1'), yes: t('mt.reset.yes'), no: t('cancel') }))) return;
    if(!(await ui.confirm({ title: t('mt.reset.q2'), text: t('mt.reset.t2'), yes: t('mt.reset.yes'), no: t('cancel') }))) return;
    SZF.save.reset();
    ui.toast({ icon: 'retry', text: t('mt.reset.done') });
    ST.sheets.slice().forEach(e => { try{ e.sh.close(); }catch(_){} });
    try{ ui.tabs.show('map', true); }catch(_){}
    setTimeout(() => { try{ root.location.reload(); }catch(_){} }, 700);
  }
  redraw();
  track(sh, redraw);
  return sh;
}

/* 검수·다른 모듈용: 시트 직접 열기 */
meta.open = function(kind, arg){
  switch(kind){
    case 'tech': return openTech();
    case 'archive': return openArchive();
    case 'reader': return readArchive(arg | 0);
    case 'classic': return openClassic();
    case 'settings': return openSettings();
    case 'colony': return openColony(arg);
    default: return null;
  }
};
meta.refresh = function(){ updateFloat(); };

/* ───────── 탭 등록 · 이벤트 ───────── */
ui.tabs.register({ id: 'colony', icon: 'colony', label: 'mt.tab.colony', order: 2, render: renderColony, locked: colonyLocked,
  onShow(){ try{ refreshSum(); }catch(_){} } });
ui.tabs.register({ id: 'base', icon: 'base', label: 'mt.tab.base', order: 4, render: renderBase });

function onSave(){
  try{ applyCalm(); }catch(_){}
  try{ updateFloat(); }catch(e){ console.error(e); }
  const cur = ui.tabs.current();
  if(cur === 'colony' || cur === 'base'){ try{ ui.tabs.rerender(); }catch(e){ console.error(e); } }
  redrawSheets();
}
if(SZF.on){
  SZF.on('save', onSave);
  SZF.on('wake', () => { try{ updateFloat(); if(ui.tabs.current() === 'colony') ui.tabs.rerender(); }catch(e){ console.error(e); } });
  SZF.on('lang', () => { try{ fl.sig = ''; updateFloat(); }catch(_){} redrawSheets(); });
  SZF.on('tab', () => { try{ updateFloat(); }catch(_){} });
}
setInterval(() => {
  if(D.hidden) return;
  try{
    const cur = ui.tabs.current();
    if(cur === 'map') updateFloat();
    else if(cur === 'colony'){ updateFloat(); refreshSum(); }
  }catch(_){}
}, 30000);
/* 뼈대가 서면(boot) 떠 있는 버튼을 붙인다 — 이 파일은 boot 보다 먼저 읽혀서 잠깐 기다린다 */
let tries = 0;
(function init(){
  if(ui.hosts && ui.hosts.float){ try{ applyCalm(); updateFloat(); }catch(e){ console.error(e); } return; }
  if(++tries < 100) setTimeout(init, 100);
})();
})();
