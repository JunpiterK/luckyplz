/* 연합전 (링크 워) — 연합전 탭 · 전쟁 방 · 혼자 하기 전선/자유 대전.   전역 SZF.war
   규칙은 SZFR(30-rules.js)이 전부 한다. 여기는 상태를 그리고 명령을 모을 뿐이다 — 규칙 계산을 다시 쓰지 말 것.

   구조(온라인 방이 같은 화면을 쓴다):
     SZF.war.View   = WarView(host, {seat, onSubmit(orders), onLeave, tutorial, onTutorial})  순수 화면 + 명령 입력.
                      저장·봇·규칙 진행을 모른다.  setState(state,{animate}) · lock(b) · setTimer(sec|null) · showEnd(info) · destroy()
     SoloDriver     = SZFR.newGame → 사람 명령 + SZFR.bot → SZFR.resolve → view.setState. 이 파일 안에만 있다.
     SZF.war.open(opts) → Promise<{won, rank, stars, mask}|null>      SZF.war.tab(el) = 연합전 탭 그리기 */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui || !root.SZFR){
  SZF.war = SZF.war || { View: null, open(){ return Promise.resolve(null); }, tab(){} };
  return;
}
const D = document;
const ui = SZF.ui, h = ui.h, press = ui.press;
const Z = root.SZFR, CFG = Z.CFG, RULE = Z.RULE;
const SVGNS = 'http://www.w3.org/2000/svg';
const noop = () => {};

/* ───────── 낱말 ───────── */
if(SZF.i18n && SZF.i18n.add) SZF.i18n.add({
  ko:{
    'wr.tab':'연합전', 'wr.title':'링크 워', 'wr.intro':'구슬을 이어 더 많은 허브를 차지해요',
    'wr.fronts':'전선', 'wr.skirm':'자유 대전', 'wr.online':'친구와 대전', 'wr.start':'시작',
    'wr.lv1':'표류자', 'wr.lv2':'개척자', 'wr.m1':'요람 1:1', 'wr.m2':'얼음 띠 4인', 'wr.rec':'전적',
    'wr.lock.tab':'‘{name}’ 클리어 후 열려요', 'wr.lock.dest':'먼저 ‘{name}’ 클리어', 'wr.lock.prev':'‘{name}’ 전선 먼저 클리어',
    'wr.confirm':'확정', 'wr.pass':'넘기기', 'wr.hint':'내 함대를 눌러요', 'wr.hint2':'빛나는 곳을 눌러요', 'wr.nofleet':'함대가 없는 곳이에요',
    'wr.wait':'기다리는 중', 'wr.R':'중계기', 'wr.Y':'조선소', 'wr.arm':'증강',
    'wr.r.prp':'추진제가 모자라요', 'wr.r.has':'이미 지은 곳이에요', 'wr.r.debris':'파편이 걷혀야 지을 수 있어요', 'wr.r.cut':'끊긴 곳엔 지을 수 없어요',
    'wr.r.full':'명령은 세 개까지예요', 'wr.r.noyard':'조선소에서만 증강해요', 'wr.r.fleet':'보낼 함대가 없어요', 'wr.r.gone':'지금은 안 돼요',
    'wr.leave.t':'나갈까요?', 'wr.leave.x':'이 판은 사라져요.', 'wr.leave.yes':'나가기', 'wr.leave.no':'계속',
    'wr.again':'다시', 'wr.exit':'나가기', 'wr.win':'승리', 'wr.lose':'패배', 'wr.rank':'{n}위', 'wr.you':'나',
    'wr.why.link':'허브를 이어 이겼어요', 'wr.why.score':'점수로 가렸어요', 'wr.soon':'곧 열려요',
    'wr.s.win':'승리', 'wr.s.top':'{n}위 안', 'wr.s.rounds':'{n}라운드 안', 'wr.s.hubs':'허브 {n}', 'wr.s.norelaylost':'중계기 무사',
    'wr.out':'탈락', 'wr.cleared':'클리어',
    'wr.edit':'수정', 'wr.watching':'구경 중', 'wr.go':'입장'
  },
  en:{
    'wr.tab':'War', 'wr.title':'Link War', 'wr.intro':'Link more hubs than the other blocs.',
    'wr.fronts':'Fronts', 'wr.skirm':'Skirmish', 'wr.online':'Play with friends', 'wr.start':'Start',
    'wr.lv1':'Drifter', 'wr.lv2':'Pioneer', 'wr.m1':'Cradle 1v1', 'wr.m2':'Ice Belt 4P', 'wr.rec':'Record',
    'wr.lock.tab':'Clear {name} to unlock', 'wr.lock.dest':'Clear {name} first', 'wr.lock.prev':'Clear front {name} first',
    'wr.confirm':'Confirm', 'wr.pass':'Pass', 'wr.hint':'Tap your fleet', 'wr.hint2':'Tap a glowing node', 'wr.nofleet':'No fleet here',
    'wr.wait':'Waiting', 'wr.R':'Relay', 'wr.Y':'Yard', 'wr.arm':'Arm',
    'wr.r.prp':'Not enough propellant', 'wr.r.has':'Already built here', 'wr.r.debris':'Debris blocks building', 'wr.r.cut':'Cut-off nodes cannot build',
    'wr.r.full':'Three orders per round', 'wr.r.noyard':'Arm at a yard only', 'wr.r.fleet':'No fleet to send', 'wr.r.gone':'Not possible now',
    'wr.leave.t':'Leave?', 'wr.leave.x':'This game will be lost.', 'wr.leave.yes':'Leave', 'wr.leave.no':'Stay',
    'wr.again':'Again', 'wr.exit':'Exit', 'wr.win':'Victory', 'wr.lose':'Defeat', 'wr.rank':'#{n}', 'wr.you':'You',
    'wr.why.link':'Won by linking hubs', 'wr.why.score':'Won on points', 'wr.soon':'Coming soon',
    'wr.s.win':'Win', 'wr.s.top':'Top {n}', 'wr.s.rounds':'In {n} rounds', 'wr.s.hubs':'{n} hubs', 'wr.s.norelaylost':'No relay lost',
    'wr.out':'Out', 'wr.cleared':'Cleared',
    'wr.edit':'Edit', 'wr.watching':'Watching', 'wr.go':'Go'
  },
  ja:{
    'wr.tab':'連合戦', 'wr.title':'リンクウォー', 'wr.intro':'ビーズをつないでハブを増やそう',
    'wr.fronts':'戦線', 'wr.skirm':'フリー対戦', 'wr.online':'フレンドと対戦', 'wr.start':'開始',
    'wr.lv1':'漂流者', 'wr.lv2':'開拓者', 'wr.m1':'ゆりかご 1:1', 'wr.m2':'氷の帯 4人', 'wr.rec':'戦績',
    'wr.lock.tab':'{name} をクリアで解放', 'wr.lock.dest':'先に {name}', 'wr.lock.prev':'先に {name} 戦線',
    'wr.confirm':'確定', 'wr.pass':'パス', 'wr.hint':'自分の艦隊をタップ', 'wr.hint2':'光る所をタップ', 'wr.nofleet':'艦隊がいません',
    'wr.wait':'待機中', 'wr.R':'中継器', 'wr.Y':'造船所', 'wr.arm':'増強',
    'wr.leave.t':'やめますか?', 'wr.leave.x':'この対戦は消えます。', 'wr.leave.yes':'やめる', 'wr.leave.no':'続ける',
    'wr.again':'もう一度', 'wr.exit':'出る', 'wr.win':'勝利', 'wr.lose':'敗北', 'wr.rank':'{n}位', 'wr.you':'自分', 'wr.soon':'近日公開',
    'wr.r.prp':'推進剤が足りません', 'wr.r.has':'すでに建っています', 'wr.r.debris':'破片があると建てられません', 'wr.r.cut':'切れた所には建てられません', 'wr.r.full':'命令は3つまでです', 'wr.r.noyard':'造船所でのみ増強できます', 'wr.r.fleet':'送れる艦隊がありません', 'wr.r.gone':'今はできません', 'wr.why.link':'ハブをつないで勝ちました', 'wr.why.score':'得点で勝ちました', 'wr.s.win':'勝利', 'wr.s.top':'上位{n}', 'wr.s.rounds':'{n}ラウンドで', 'wr.s.hubs':'ハブ{n}', 'wr.s.norelaylost':'中継器の損失なし', 'wr.out':'脱落', 'wr.cleared':'クリア',
    'wr.edit':'修正', 'wr.watching':'観戦中', 'wr.go':'入る'
  },
  zh:{
    'wr.tab':'联盟战', 'wr.title':'链路战', 'wr.intro':'连接更多枢纽来获胜',
    'wr.fronts':'战线', 'wr.skirm':'自由对战', 'wr.online':'与好友对战', 'wr.start':'开始',
    'wr.lv1':'漂流者', 'wr.lv2':'开拓者', 'wr.m1':'摇篮 1:1', 'wr.m2':'冰带 4人', 'wr.rec':'战绩',
    'wr.lock.tab':'通关 {name} 后解锁', 'wr.lock.dest':'先通关 {name}', 'wr.lock.prev':'先通关 {name} 战线',
    'wr.confirm':'确定', 'wr.pass':'跳过', 'wr.hint':'点击你的舰队', 'wr.hint2':'点击发光处', 'wr.nofleet':'这里没有舰队',
    'wr.wait':'等待中', 'wr.R':'中继器', 'wr.Y':'船坞', 'wr.arm':'增援',
    'wr.leave.t':'要离开吗?', 'wr.leave.x':'本局将丢失。', 'wr.leave.yes':'离开', 'wr.leave.no':'继续',
    'wr.again':'再来', 'wr.exit':'退出', 'wr.win':'胜利', 'wr.lose':'失败', 'wr.rank':'第{n}', 'wr.you':'你', 'wr.soon':'即将开放',
    'wr.r.prp':'推进剂不足', 'wr.r.has':'这里已建好', 'wr.r.debris':'碎片挡住了建造', 'wr.r.cut':'断开的节点无法建造', 'wr.r.full':'每回合最多三条指令', 'wr.r.noyard':'只能在船坞增援', 'wr.r.fleet':'没有可派出的舰队', 'wr.r.gone':'现在无法执行', 'wr.why.link':'连接枢纽获胜', 'wr.why.score':'凭得分获胜', 'wr.s.win':'胜利', 'wr.s.top':'前{n}名', 'wr.s.rounds':'{n}回合内', 'wr.s.hubs':'{n}个枢纽', 'wr.s.norelaylost':'未损失中继器', 'wr.out':'出局', 'wr.cleared':'已通关',
    'wr.edit':'修改', 'wr.watching':'观战中', 'wr.go':'进入'
  },
  es:{
    'wr.tab':'Guerra', 'wr.title':'Guerra de enlaces', 'wr.intro':'Une más centros que los otros bloques',
    'wr.fronts':'Frentes', 'wr.skirm':'Escaramuza', 'wr.online':'Con amigos', 'wr.start':'Iniciar',
    'wr.lv1':'Errante', 'wr.lv2':'Pionero', 'wr.m1':'Cuna 1v1', 'wr.m2':'Hielo 4J', 'wr.rec':'Récord',
    'wr.lock.tab':'Supera {name} para abrir', 'wr.lock.dest':'Supera antes {name}', 'wr.lock.prev':'Supera antes el frente {name}',
    'wr.confirm':'Confirmar', 'wr.pass':'Pasar', 'wr.hint':'Toca tu flota', 'wr.hint2':'Toca un nodo brillante', 'wr.nofleet':'Sin flota aquí',
    'wr.wait':'Esperando', 'wr.R':'Relé', 'wr.Y':'Astillero', 'wr.arm':'Armar',
    'wr.leave.t':'¿Salir?', 'wr.leave.x':'Se perderá la partida.', 'wr.leave.yes':'Salir', 'wr.leave.no':'Seguir',
    'wr.again':'Otra vez', 'wr.exit':'Salir', 'wr.win':'Victoria', 'wr.lose':'Derrota', 'wr.rank':'{n}º', 'wr.you':'Tú', 'wr.soon':'Pronto',
    'wr.r.prp':'Falta propelente', 'wr.r.has':'Ya hay algo construido', 'wr.r.debris':'Los restos impiden construir', 'wr.r.cut':'Un nodo cortado no puede construir', 'wr.r.full':'Tres órdenes por ronda', 'wr.r.noyard':'Armar solo en astillero', 'wr.r.fleet':'No hay flota que enviar', 'wr.r.gone':'Ahora no es posible', 'wr.why.link':'Ganó uniendo centros', 'wr.why.score':'Ganó por puntos', 'wr.s.win':'Victoria', 'wr.s.top':'Top {n}', 'wr.s.rounds':'En {n} rondas', 'wr.s.hubs':'{n} centros', 'wr.s.norelaylost':'Sin perder relés', 'wr.out':'Fuera', 'wr.cleared':'Superado',
    'wr.edit':'Editar', 'wr.watching':'Mirando', 'wr.go':'Entrar'
  },
  pt:{
    'wr.tab':'Guerra', 'wr.title':'Guerra de elos', 'wr.intro':'Conecte mais centros que os outros blocos',
    'wr.fronts':'Frentes', 'wr.skirm':'Escaramuça', 'wr.online':'Com amigos', 'wr.start':'Iniciar',
    'wr.lv1':'Errante', 'wr.lv2':'Pioneiro', 'wr.m1':'Berço 1v1', 'wr.m2':'Gelo 4J', 'wr.rec':'Recorde',
    'wr.lock.tab':'Vença {name} para abrir', 'wr.lock.dest':'Vença antes {name}', 'wr.lock.prev':'Vença antes a frente {name}',
    'wr.confirm':'Confirmar', 'wr.pass':'Passar', 'wr.hint':'Toque na sua frota', 'wr.hint2':'Toque num nó brilhante', 'wr.nofleet':'Sem frota aqui',
    'wr.wait':'Aguardando', 'wr.R':'Relé', 'wr.Y':'Estaleiro', 'wr.arm':'Armar',
    'wr.leave.t':'Sair?', 'wr.leave.x':'A partida será perdida.', 'wr.leave.yes':'Sair', 'wr.leave.no':'Ficar',
    'wr.again':'De novo', 'wr.exit':'Sair', 'wr.win':'Vitória', 'wr.lose':'Derrota', 'wr.rank':'{n}º', 'wr.you':'Você', 'wr.soon':'Em breve',
    'wr.r.prp':'Falta propelente', 'wr.r.has':'Já há algo construído', 'wr.r.debris':'Os destroços impedem construir', 'wr.r.cut':'Nó cortado não pode construir', 'wr.r.full':'Três ordens por rodada', 'wr.r.noyard':'Armar só no estaleiro', 'wr.r.fleet':'Não há frota para enviar', 'wr.r.gone':'Agora não é possível', 'wr.why.link':'Venceu ligando centros', 'wr.why.score':'Venceu nos pontos', 'wr.s.win':'Vitória', 'wr.s.top':'Top {n}', 'wr.s.rounds':'Em {n} rodadas', 'wr.s.hubs':'{n} centros', 'wr.s.norelaylost':'Sem perder relés', 'wr.out':'Fora', 'wr.cleared':'Concluído',
    'wr.edit':'Editar', 'wr.watching':'Assistindo', 'wr.go':'Entrar'
  }
});

/* ───────── 작은 도구 ───────── */
const T = (k, v) => SZF.t ? SZF.t(k, v) : k;
const Lx = o => SZF.L ? SZF.L(o) : (o && (o.en || o.ko)) || '';
const icon = (n, s, c) => SZF.icon ? SZF.icon(n, s, c) : '';
const emblem = (b, s) => SZF.emblem ? SZF.emblem(b, s) : '';
const hexOf = b => SZF.blocHex ? SZF.blocHex(b) : '#8995b3';
const sfx = n => { try{ SZF.audio && SZF.audio.sfx && SZF.audio.sfx(n); }catch(_){} };
const clone = o => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rgbOf(hex){ const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ''); return m ? parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16) : '137,149,179'; }
function svgEl(tag, attrs){ const e = D.createElementNS(SVGNS, tag); if(attrs) for(const k in attrs) e.setAttribute(k, attrs[k]); return e; }
function fleetAt(N, i, s){ return (N[i].f[s] | 0); }
function thumbOf(v){ return (SZF.data && SZF.data.thumb) ? SZF.data.thumb(v) : ''; }
function sceneColors(v){ const s = SZF.data && SZF.data.scene ? SZF.data.scene(v) : null; return s ? [s.a, s.b] : ['#223', '#05060c']; }
/* 누르고 있으면 반복(−/＋) */
function hold(btn, fn){
  let t = 0, iv = 0;
  const stop = () => { clearTimeout(t); clearInterval(iv); t = iv = 0; };
  btn.addEventListener('pointerdown', e => { e.preventDefault(); try{ SZF.audio && SZF.audio.unlock && SZF.audio.unlock(); }catch(_){} fn(); stop(); t = setTimeout(() => { iv = setInterval(fn, 95); }, 380); });
  ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(ev => btn.addEventListener(ev, stop));
  btn.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); fn(); } });
}
/* 보이는 중립 수비대(규칙 엔진의 nodeGuard 와 같은 식 — 표시 전용. SZFR 가 guardOf 를 내보내면 그걸 쓴다) */
function guardOf(st, i, dn){
  if(typeof Z.guardOf === 'function') return Z.guardOf(st, i);
  const nn = dn || st.N[i]; if(nn.gl || nn.o >= 0) return 0;
  const m = Z.graph(st.map).m.nodes[i];
  return (m.home >= st.n) ? CFG.spareG : m.guard;
}
function hubTotal(mapId){ return Z.graph(mapId).hubs.length; }

/* 순위(승자 먼저, 나머지는 점수순) */
function rankSeats(st){
  const sc = Z.score(st), w = Z.winner(st), ws = w ? w.seat : -1;
  const cmp = (a, b) => (b.hubs - a.hubs) || (b.nodes - a.nodes) || (b.fleet - a.fleet);
  const ord = [];
  for(let s = 0; s < st.n; s++) ord.push(s);
  ord.sort((a, b) => (a === ws ? -1 : b === ws ? 1 : (cmp(sc[a], sc[b]) || a - b)));
  return { order: ord, sc, win: ws, why: w ? w.why : 'score' };
}

/* ═════════════════════════════════════════════════════════════
   WarView — 지도 · 명령 입력 · 해결 연출 · 끝 패널
   ═════════════════════════════════════════════════════════════ */
let ordSeq = 0;
class WarView{
  constructor(host, o){
    o = o || {};
    this.host = host; this.o = o; this.seat = o.seat | 0;
    this.onSubmit = o.onSubmit || noop; this.onLeave = o.onLeave || noop;
    this.st = null; this.dN = null; this.dS = null; this.net = null; this.sc = null; this.G = null; this.mapId = null;
    this.orders = []; this.sel = -1; this.edit = null; this.tgts = {};
    this.ext = false; this.sent = false; this.busy = false; this._dead = false;
    this.tut = !!o.tutorial;
    this._skip = false; this._waiters = []; this._anims = []; this._chain = Promise.resolve();
    this.nodeEl = []; this.laneEl = []; this.pos = []; this.nd = 44;
    this._ctxKey = ''; this._seatEl = [];
    this._build();
    this._vis = () => this.root.classList.toggle('paused', D.hidden);
    D.addEventListener('visibilitychange', this._vis);
    if(SZF.on) SZF.on('lang', () => { if(!this._dead && this.st) this.refresh(); });
    if(typeof ResizeObserver !== 'undefined'){ this._ro = new ResizeObserver(() => this._layout()); this._ro.observe(this.mapBox); }
    else { this._rz = () => this._layout(); root.addEventListener('resize', this._rz); }
  }

  /* ── 뼈대 ── */
  _build(){
    this.root = h('div', { class: 'szf-wr' });
    this.bg = h('div', { class: 'szf-wr-bg' });
    this.hRound = h('div', { class: 'szf-wr-rd' });
    this.hSeats = h('div', { class: 'szf-wr-seats' });
    this.hPrp = h('div', { class: 'szf-wr-pp' });
    const x = h('button', { class: 'szf-wr-x', 'aria-label': 'leave', html: icon('close', 18), press: () => this.onLeave() });
    x.dataset.quiet = '';
    this.head = h('div', { class: 'szf-wr-head' }, x, this.hRound, this.hSeats, this.hPrp);
    this.tm = h('div', { class: 'szf-wr-tm', hidden: true });
    this.obj = h('div', { class: 'szf-wr-obj', hidden: true });     /* 성채전(ms 지도) 한 줄 목표 */
    this.mapBox = h('div', { class: 'szf-wr-mapbox' });
    this.map = h('div', { class: 'szf-wr-map' });
    this.laneSvg = svgEl('svg', { class: 'szf-wr-lanes' });
    this.nodesBox = h('div', { class: 'szf-wr-nodes' });
    this.ordSvg = svgEl('svg', { class: 'szf-wr-ords' });
    this.ordBox = h('div', { class: 'szf-wr-ordbox' });
    this.fxl = h('div', { class: 'szf-wr-fxl' });
    this.nm = h('div', { class: 'szf-wr-nm', hidden: true });
    this.sum = h('div', { class: 'szf-wr-sum', hidden: true });
    this.map.append(this.laneSvg, this.nodesBox, this.ordSvg, this.ordBox, this.fxl, this.nm);
    this.mapBox.append(this.map, this.sum);
    this.map.addEventListener('click', e => { if(!e.target.closest('.szf-wr-n,.szf-wr-ob')) this._deselect(true); });
    this.ctx = h('div', { class: 'szf-wr-ctx' });
    this.pips = h('div', { class: 'szf-wr-pips' }, h('i'), h('i'), h('i'));
    this.ok = h('button', { class: 'szf-btn pri big szf-wr-ok', press: () => this._confirm() });
    this.ok.dataset.quiet = '';
    this.dock = h('div', { class: 'szf-wr-dock' }, this.ctx, h('div', { class: 'szf-wr-row' }, this.pips, this.ok));
    this.skipEl = h('div', { class: 'szf-wr-skip', hidden: true });
    this.skipEl.addEventListener('click', () => this._doSkip());
    this.who = h('div', { class: 'szf-wr-who', hidden: true });     /* 온라인: 좌석 이름 + 제출 표시 (setRoster) */
    this.root.append(this.bg, this.head, this.obj, this.who, this.tm, this.mapBox, this.dock, this.skipEl);
    this.host.append(this.root);
  }

  /* ── 상태 들이기 ── */
  setState(next, o){
    o = o || {};
    this._chain = this._chain.then(() => this._set(next, o)).catch(e => { console.error(e); });
    return this._chain;
  }
  _set(next, o){
    if(this._dead) return Promise.resolve();
    const prev = this.st;
    const lastL = next.L && next.L[next.L.length - 1];
    if(prev && o.animate && prev.map === next.map && lastL && lastL[0] === prev.r && next.r === prev.r + 1) return this._play(prev, next, lastL[1]);
    const newRound = !prev || prev.r !== next.r || prev.map !== next.map;
    this.st = next;
    if(!prev || prev.map !== next.map) this._buildMap();
    this._syncDisplay();
    if(newRound){ this.orders = []; this.sel = -1; this.edit = null; this.sent = false; }
    this._paintAll();
    return Promise.resolve();
  }
  _syncDisplay(){
    this.dN = clone(this.st.N); this.dS = clone(this.st.S);
    this.net = Z.netInfo(this.st); this.sc = Z.score(this.st);
  }
  lock(b, text, spec){ this.ext = !!b; this.extText = b ? (text || '') : ''; this.spec = !!(b && spec); this._paintDock(); this._paintOk(); }   /* spec = 구경꾼(자리 없음): 단추 없이 글자만 */
  /* ── 온라인 확장(하위 호환): 좌석 이름·제출 표시 · 제출 뒤 수정 · 내 명령 복원 ── */
  /* list[seat] = {name, st: 0 기다림 | 1 제출 | 2 자동(봇·자리비움), me?, off?} */
  setRoster(list){
    if(!list){ this.who.hidden = true; this.who.innerHTML = ''; this.root.classList.remove('rm'); return; }
    this.root.classList.add('rm');
    this.who.hidden = false;
    if(this._whoSig !== list.length){ this.who.innerHTML = ''; this._whoEl = []; this._whoSig = list.length;
      list.forEach(() => { const c = h('span', { class: 'w' }, h('span', { class: 'e' }), h('span', { class: 'n' }), h('span', { class: 'k' })); this.who.append(c); this._whoEl.push(c); });
    }
    list.forEach((it, s) => {
      const c = this._whoEl[s]; if(!c) return;
      const S = this.dS && this.dS[s], b = S ? S.b : null, col = b ? hexOf(b) : '#8995b3';
      c.style.setProperty('--c', col); c.style.setProperty('--cr', rgbOf(col));
      c.className = 'w st' + (it.st | 0) + (it.me ? ' me' : '') + (it.off ? ' off' : '') + (S && !S.a ? ' dead' : '');
      const em = c.querySelector('.e'); if(em.dataset.b !== b){ em.innerHTML = b ? emblem(b, 14) : ''; em.dataset.b = b; }
      const nm = c.querySelector('.n'); if(nm.textContent !== (it.name || '')) nm.textContent = it.name || '';
      const k = c.querySelector('.k'), ic = (S && !S.a) ? 'close' : it.st === 1 ? 'check' : it.st === 2 ? 'bolt' : 'clock';
      if(k.dataset.i !== ic){ k.innerHTML = icon(ic, 12); k.dataset.i = ic; }
    });
  }
  isSent(){ return !!this.sent; }
  /* 제출한 명령을 다시 연다(마감 전까지 고쳐서 다시 확정할 수 있다) */
  reopen(){ if(this._dead || this.busy || this.ext || !this.sent) return; this.sent = false; this._paintAll(); }
  /* 저장해 둔 내 명령(와이어 형식)을 채운다 — 새로고침·방장 교체 뒤 복원용. sent=true 면 '제출됨' 상태로 */
  setOrders(wire, sent){
    if(!this.st || this._dead) return;
    const ok = Z.valid(this.st, this.seat, wire || []);
    this.orders = ok.map(o => o[0] === 'm' ? { id: ++ordSeq, k: 'm', a: o[1], b: o[2], n: o[3] } : o[0] === 'b' ? { id: ++ordSeq, k: 'b', a: o[1], t: o[2] } : { id: ++ordSeq, k: 'a', a: o[1], n: o[2] });
    this.sel = -1; this.edit = null; this.sent = !!sent; this._paintAll();
  }
  setTimer(sec){
    if(sec == null){ this.tm.hidden = true; return; }
    this.tm.hidden = false;
    this.tm.textContent = String(Math.max(0, Math.ceil(sec)));
    this.tm.classList.toggle('hot', sec <= 8);
  }
  getOrders(){ return this._wire(); }
  getState(){ return this.st; }
  clear(){ this.orders = []; this.edit = null; this._paintAll(); }
  select(i){ this._select(i); }
  /* 화면과 같은 경로로 입력한다(시험·온라인 드라이버 공용): 노드 탭 · 건설/증강 · 보낼 수 가감 · 확정 */
  tapNode(i){ this._tapNode(i); }
  build(kind){ if(this.sel >= 0 && !this._disabled()) this._addBuild(kind === 'arm' ? 'A' : kind); }
  adjust(d){ if(this.edit && !this._disabled()) this._setN(this.edit, this.edit.n + d); }
  confirm(){ this._confirm(); }
  cancelAll(){ if(this._disabled()) return; this.orders = []; this.edit = null; this._paintAll(); }
  refresh(){ if(this.st){ this._paintAll(); } }
  destroy(){
    this._dead = true;
    try{ D.removeEventListener('visibilitychange', this._vis); }catch(_){}
    if(this._ro) this._ro.disconnect();
    if(this._rz) root.removeEventListener('resize', this._rz);
    this._waiters.splice(0).forEach(f => f());
    this._anims.splice(0).forEach(a => { try{ a.cancel(); }catch(_){} });
    this.root.remove();
  }

  /* ── 지도 만들기 / 배치 ── */
  _buildMap(){
    const st = this.st;
    this.mapId = st.map; this.G = Z.graph(st.map);
    this.nodesBox.innerHTML = ''; this.laneSvg.innerHTML = '';
    this.nodeEl = []; this.laneEl = [];
    const g = this.G;
    /* 배경: 지도 대표 허브의 그림을 어둡게 깐다 */
    const hubIdx = g.hubs[Math.min(1, g.hubs.length - 1)];
    const vid = g.m.nodes[hubIdx] ? g.m.nodes[hubIdx].vista : 's062';
    const cs = sceneColors(vid);
    this.bg.style.backgroundColor = cs[1];
    this.bg.style.backgroundImage = 'linear-gradient(180deg,rgba(2,3,10,.55),rgba(2,3,10,.72)),url(' + ((SZF.data && SZF.data.full) ? SZF.data.full(vid) : '') + '),linear-gradient(160deg,' + cs[0] + ',' + cs[1] + ')';
    g.m.lanes.forEach(l => {
      const grp = svgEl('g', { class: 'szf-wr-lane' });
      const glow = svgEl('line', { class: 'glow' }), core = svgEl('line', { class: 'core' });
      grp.append(glow, core);
      let dot = null;
      if(l[2] >= 2){ dot = svgEl('circle', { class: 'hop', r: 3 }); grp.append(dot); }
      this.laneSvg.append(grp);
      this.laneEl.push({ a: l[0], b: l[1], len: l[2], grp, glow, core, dot });
    });
    g.m.nodes.forEach((m, i) => {
      const el = h('button', { class: 'szf-wr-n', 'data-i': i, 'aria-label': Lx(m.name) });
      el.dataset.quiet = '';
      const r = {
        ring: h('span', { class: 'ring' }, h('span', { class: 'im', style: { backgroundImage: 'url(' + thumbOf(m.vista) + ')' } })),
        tgr: h('span', { class: 'tgr' }),
        crown: m.hub ? h('span', { class: 'crown', html: icon('hub', 15) }) : null,
        em: h('span', { class: 'em', hidden: true }),
        stR: h('span', { class: 'st r', hidden: true, html: icon('relay', 12) }),
        stY: h('span', { class: 'st y', hidden: true, html: icon('yard', 12) }),
        gd: h('span', { class: 'gd', hidden: true }),
        db: h('span', { class: 'db', hidden: true, html: icon('debris', 12) }),
        f0: h('span', { class: 'fl', hidden: true }, h('b')),
        f1: h('span', { class: 'fl second', hidden: true }, h('b'))
      };
      el.append(...[r.ring, r.tgr, r.crown, r.em, r.stR, r.stY, r.db, r.gd, r.f0, r.f1].filter(Boolean));   /* append(null) 은 'null' 글자를 넣는다 */
      el._r = r;
      el.style.setProperty('--dl', (-(i * 0.37) % 2.4).toFixed(2) + 's');
      press(el, () => this._tapNode(i));
      this.nodesBox.append(el);
      this.nodeEl.push(el);
    });
    this._layout();
  }
  _layout(){
    if(!this.G || this._dead) return;
    const w = this.mapBox.clientWidth, hh = this.mapBox.clientHeight;
    if(!w || !hh) return;
    this.W = w; this.H = hh;
    const nodes = this.G.m.nodes, n = nodes.length;
    let nd = n <= 8 ? 58 : n <= 12 ? 52 : 46;
    if(w < 350) nd -= 4;
    let y0 = 100, y1 = 0; nodes.forEach(m => { y0 = Math.min(y0, m.y); y1 = Math.max(y1, m.y); });
    const place = () => {
      const padL = nd / 2 + 10, padR = nd / 2 + 22, padT = nd / 2 + 26, padB = nd / 2 + 26;
      return nodes.map(m => ({ x: padL + (m.x / 100) * (w - padL - padR), y: padT + ((m.y - y0) / Math.max(1, y1 - y0)) * (hh - padT - padB) }));
    };
    let pos = place();
    for(let k = 0; k < 6; k++){
      let mind = 1e9;
      this.G.m.lanes.forEach(l => { const a = pos[l[0]], b = pos[l[1]]; mind = Math.min(mind, Math.hypot(a.x - b.x, a.y - b.y)); });
      if(mind >= nd * 1.3 || nd <= 34) break;
      nd = Math.max(34, Math.floor(mind / 1.3)); pos = place();
    }
    this.pos = pos; this.nd = nd;
    this.map.style.setProperty('--nd', nd + 'px');
    this.map.style.setProperty('--u', (nd / 46).toFixed(3));
    [this.laneSvg, this.ordSvg].forEach(s => { s.setAttribute('width', w); s.setAttribute('height', hh); s.setAttribute('viewBox', '0 0 ' + w + ' ' + hh); });
    this.nodeEl.forEach((el, i) => { el.style.left = pos[i].x + 'px'; el.style.top = pos[i].y + 'px'; });
    this.laneEl.forEach(L => {
      const a = pos[L.a], b = pos[L.b];
      [L.glow, L.core].forEach(e => { e.setAttribute('x1', a.x); e.setAttribute('y1', a.y); e.setAttribute('x2', b.x); e.setAttribute('y2', b.y); });
      if(L.dot){ L.dot.setAttribute('cx', (a.x + b.x) / 2); L.dot.setAttribute('cy', (a.y + b.y) / 2); }
    });
    this._paintOrders();
  }
  _radius(i){ return this.nd * (this.G.m.nodes[i].home >= 0 ? 1.16 : 1) / 2; }

  /* ── 그리기 ── */
  _paintAll(){
    if(!this.st) return;
    this._computeTargets();
    this.root.classList.toggle('pick', this.sel >= 0 && !this.busy);
    this._paintHead(false);
    this._paintLanes();
    for(let i = 0; i < this.nodeEl.length; i++) this._paintNode(i);
    this._paintOrders();
    this._paintDock();
    this._paintOk();
    this._paintName();
  }
  _col(seat){ const S = this.dS && this.dS[seat]; return S ? hexOf(S.b) : '#8995b3'; }
  _paintHead(tween){
    const st = this.st, S = this.dS, sc = this.sc;
    this.root.dataset.n = st.n;
    const rnd = Math.min(st.r + (Z.over(st) ? 0 : 1), st.R);
    this.hRound.innerHTML = icon('clock', 14) + '<b class="szf-num">' + rnd + '/' + st.R + '</b>';
    let lead = -1;
    for(let s = 0; s < st.n; s++) if(S[s].a && (lead < 0 || (sc[s].hubs - sc[lead].hubs || sc[s].nodes - sc[lead].nodes) > 0)) lead = s;
    if(lead >= 0){ let tie = false; for(let s = 0; s < st.n; s++) if(s !== lead && S[s].a && sc[s].hubs === sc[lead].hubs) tie = true; if(tie) lead = -1; }
    if(this._seatEl.length !== st.n || this._seatEl._sig !== this.mapId + st.n){
      this.hSeats.innerHTML = ''; this._seatEl = [];
      this._seatEl._sig = this.mapId + st.n;
      for(let s = 0; s < st.n; s++){
        const c = h('div', { class: 'szf-wr-sc' }, h('span', { class: 'e' }), h('b', { class: 'szf-num' }), h('span', { class: 'hs' }, h('i'), h('i')));
        this.hSeats.append(c); this._seatEl.push(c);
      }
    }
    const sg = (st.sc && st.sc.t === 'siege') ? st.sc : null;       /* 성채 지도: 허브 수 대신 '성채를 쥔 쪽'에 깃발 */
    this.root.classList.toggle('siege', !!sg);
    this.obj.hidden = !sg;
    if(sg){
      const att = this.seat === sg.att;
      this.obj.innerHTML = icon('flag', 14) + '<span></span>';
      this.obj.querySelector('span').textContent = T(att ? 'sg.obj.a' : 'sg.obj.d');
    }
    for(let s = 0; s < st.n; s++){
      const c = this._seatEl[s], col = hexOf(S[s].b), num = c.querySelector('b'), to = sc[s].hubs;
      c.style.setProperty('--c', col); c.style.setProperty('--cr', rgbOf(col));
      c.classList.toggle('me', s === this.seat); c.classList.toggle('lead', s === lead); c.classList.toggle('dead', !S[s].a);
      const em = c.querySelector('.e'); if(em.dataset.b !== S[s].b){ em.innerHTML = emblem(S[s].b, 22); em.dataset.b = S[s].b; }
      if(sg){ num.innerHTML = to > 0 ? icon('flag', 15) : ''; num.dataset.v = to; c.classList.toggle('lead', to > 0); }
      else {
      const from = +num.dataset.v;
      if(tween && !isNaN(from) && from !== to) ui.tween(num, from, to, 420, String); else num.textContent = to;
      num.dataset.v = to;
      }
      const dots = c.querySelectorAll('.hs i');
      dots.forEach((d, k) => d.classList.toggle('on', (S[s].hs | 0) > k));
    }
    const hasP = !!(st.rules & RULE.BUILD);
    this.hPrp.hidden = !hasP || this.seat < 0;
    if(hasP && this.seat >= 0){ this.hPrp.innerHTML = icon('prp', 15) + '<b class="szf-num">' + (this._pLeft(true)) + '</b>'; this.hPrp.classList.toggle('low', this._pLeft(true) < CFG.costR); }
    this.root.classList.toggle('nobuild', !hasP);
  }
  /* 지금 명령까지 쓰고 남은 추진제 */
  _pLeft(planned){
    if(this.seat < 0 || !this.st) return 0;
    const S = (this.dS && this.dS[this.seat]) || this.st.S[this.seat];
    let p = S.p | 0;
    if(!planned) return p;
    this.orders.forEach(o => { if(o.k === 'b') p -= (o.t === 'R' ? CFG.costR : CFG.costY); else if(o.k === 'a') p -= o.n; });
    return p;
  }
  _paintLanes(){
    const edge = {}, st = this.st;
    this.net.forEach((ni, s) => { ni.edges.forEach(e => { edge[Math.min(e[0], e[1]) + ',' + Math.max(e[0], e[1])] = s; }); });
    this.laneEl.forEach(L => {
      const k = Math.min(L.a, L.b) + ',' + Math.max(L.a, L.b), s = edge[k];
      const oa = this.dN[L.a].o, ob = this.dN[L.b].o;
      L.grp.classList.remove('net', 'mine', 'cut');
      L.glow.removeAttribute('style'); L.core.removeAttribute('style');
      if(s !== undefined){
        const c = this._col(s);
        L.grp.classList.add('net'); if(s === this.seat) L.grp.classList.add('mine');
        L.glow.style.stroke = c; L.core.style.stroke = c;
      } else if(oa >= 0 && oa === ob && (st.rules & RULE.NET)){
        L.grp.classList.add('cut');
      }
    });
  }
  _isLinked(s, i){ const ni = this.net[s]; return !!ni && ni.linked.indexOf(i) >= 0; }
  _paintNode(i){
    const e = this.nodeEl[i], r = e._r, n = this.dN[i], m = this.G.m.nodes[i], st = this.st;
    const o = n.o, c = o >= 0 ? this._col(o) : '#8995b3';
    e.style.setProperty('--c', c); e.style.setProperty('--cr', rgbOf(c));
    const cut = o >= 0 && (st.rules & RULE.NET) && !this._isLinked(o, i);
    e.classList.toggle('own', o >= 0); e.classList.toggle('mine', o === this.seat); e.classList.toggle('neu', o < 0);
    e.classList.toggle('cut', !!cut); e.classList.toggle('home', m.home >= 0);
    e.classList.toggle('sel', i === this.sel);
    e.classList.toggle('keep', !!(st.sc && st.sc.t === 'siege' && st.sc.c === i));
    const tg = this.tgts[i];
    e.classList.toggle('tg', !!tg);
    ['win', 'even', 'lose', 'own', 'ord'].forEach(k => e.classList.toggle('pv-' + k, tg === k));
    e.classList.toggle('tut', i === this._tutIdx);
    if(o >= 0){ r.em.hidden = false; if(r.em.dataset.b !== this.dS[o].b){ r.em.innerHTML = emblem(this.dS[o].b, 15); r.em.dataset.b = this.dS[o].b; } } else r.em.hidden = true;
    r.stR.hidden = !(n.s & 1); r.stY.hidden = !(n.s & 2);
    r.db.hidden = !(n.d > 0);
    const g = guardOf(st, i, n);
    r.gd.hidden = !(g > 0);
    if(g > 0) r.gd.innerHTML = icon('shield', 10) + '<b>' + g + '</b>';
    const fs = [];
    for(const k in n.f) if(n.f[k] > 0) fs.push([+k, n.f[k]]);
    fs.sort((a, b) => ((b[0] === o) - (a[0] === o)) || (b[1] - a[1]));
    e.classList.toggle('two', fs.length > 1);
    [r.f0, r.f1].forEach((p, k) => {
      const it = fs[k];
      p.hidden = !it;
      if(it){
        const cc = this._col(it[0]);
        p.style.setProperty('--c', cc); p.style.background = cc;
        p.classList.toggle('mine', it[0] === this.seat);
        p.firstChild.textContent = it[1];
      }
    });
  }
  _paintName(){
    let i = -1;
    if(this._nameTmp != null && this._nameTmp >= 0) i = this._nameTmp;
    else if(this.edit && this.edit.k === 'm') i = this.edit.b;
    else if(this.sel >= 0) i = this.sel;
    if(i < 0) this.nm.hidden = true; else this._placeName(i);
  }
  _placeName(i){
    const m = this.G.m.nodes[i], p = this.pos[i];
    if(!m || !p){ this.nm.hidden = true; return; }
    this.nm.hidden = false; this.nm.textContent = Lx(m.name);
    const below = p.y < 54;
    this.nm.classList.toggle('below', below);
    this.nm.style.left = clamp(p.x, 54, this.W - 54) + 'px';
    this.nm.style.top = (below ? p.y + this._radius(i) + 14 : p.y - this._radius(i) - 22) + 'px';
  }
  _showName(i){
    this._nameTmp = i; this._placeName(i);
    clearTimeout(this._nameT);
    this._nameT = setTimeout(() => { this._nameTmp = null; this._paintName(); }, 1400);
  }

  /* ── 명령 ── */
  _wire(list){
    return (list || this.orders).map(o => o.k === 'm' ? ['m', o.a, o.b, o.n] : o.k === 'b' ? ['b', o.a, o.t] : ['a', o.a, o.n]);
  }
  _validWith(list){
    const w = this._wire(list);
    return Z.valid(this.st, this.seat, w).length === w.length;
  }
  _used(from, except){ let t = 0; this.orders.forEach(o => { if(o.k === 'm' && o.a === from && o !== except) t += o.n; }); return t; }
  _avail(from, except){ return fleetAt(this.dN, from, this.seat) - this._used(from, except); }
  _defN(from){
    const av = this._avail(from), n = this.dN[from];
    const holds = n.o === this.seat && !n.s, first = this._used(from) === 0;
    return Math.max(1, (holds && first) ? av - 1 : av);
  }
  _computeTargets(){
    const t = {}; this.tgts = t; this._tutIdx = -1;
    if(!this.st) return;
    if(this.sel < 0 || this.busy){ if(this.tut && !this.busy) this._tutIdx = this.st.S[this.seat].h; return; }
    const from = this.sel, av = this._avail(from);
    this.G.adj[from].forEach(a => {
      const v = a[0], ex = this.orders.find(o => o.k === 'm' && o.a === from && o.b === v);
      if(av <= 0 && !ex) return;
      if(this.dN[v].o === this.seat){ t[v] = ex ? 'ord' : 'own'; return; }
      const n = ex ? ex.n : this._defN(from);
      const pv = Z.preview(this.st, this.seat, ['m', from, v, Math.max(1, Math.min(n, fleetAt(this.dN, from, this.seat)))]);
      t[v] = pv || 'win';
    });
    this._tutIdx = -1;
    if(this.tut && !this.busy){
      if(this.sel < 0) this._tutIdx = this.st.S[this.seat].h;
      else {
        let best = -1;
        Object.keys(t).forEach(k => { const v = +k; if(t[v] === 'lose' || t[v] === 'own' || t[v] === 'ord') return; if(best < 0 || (this.G.m.nodes[v].hub && !this.G.m.nodes[best].hub)) best = v; });
        this._tutIdx = best;
      }
    }
  }
  _disabled(){ return this.busy || this.ext || this.sent || this._dead || !this.st || Z.over(this.st); }
  _tapNode(i){
    if(this._disabled()){ return; }
    try{ SZF.audio && SZF.audio.unlock && SZF.audio.unlock(); }catch(_){}
    const sel = this.sel;
    if(sel >= 0 && i !== sel && this.tgts[i]){ this._pick(i); return; }
    if(i === sel){ sfx('tap'); this._deselect(); return; }
    const n = this.dN[i];
    if(n.o === this.seat || fleetAt(this.dN, i, this.seat) > 0){ sfx('tap'); this._select(i); }
    else { sfx('tap'); this._showName(i); if(sel >= 0) this._deselect(); }
  }
  _select(i){
    this.sel = i; this.edit = null;
    this._computeTargets(); this._paintAll();
  }
  _deselect(quiet){
    if(this.sel < 0 && !this.edit) return;
    this.sel = -1; this.edit = null; this._paintAll();
  }
  _pick(v){
    const from = this.sel;
    const ex = this.orders.find(o => o.k === 'm' && o.a === from && o.b === v);
    if(ex){ this.edit = ex; sfx('tap'); this._paintAll(); return; }
    if(this.orders.length >= CFG.orders){ this._deny(T('wr.r.full')); return; }
    const av = this._avail(from);
    if(av < 1){ this._deny(T('wr.r.fleet')); return; }
    const ord = { id: ++ordSeq, k: 'm', a: from, b: v, n: this._defN(from) };
    if(!this._validWith(this.orders.concat([ord]))){ this._deny(T('wr.r.gone')); return; }
    this.orders.push(ord); this.edit = ord;
    sfx('warMove'); this._issued(); this._paintAll();
  }
  _issued(){
    if(this.tut){ this.tut = false; this._tutIdx = -1; try{ if(this.o.onTutorial) this.o.onTutorial(); }catch(_){} }
  }
  _deny(text){
    sfx('deny');
    if(text) ui.toast({ icon: 'lock', text, ms: 1500 });
    this.ctx.classList.remove('shake'); void this.ctx.offsetWidth; this.ctx.classList.add('shake');
  }
  _cancel(ord){
    const i = this.orders.indexOf(ord); if(i < 0) return;
    this.orders.splice(i, 1);
    if(this.edit === ord) this.edit = null;
    sfx('tap'); this._paintAll();
  }
  _setN(ord, n){
    if(ord.k === 'm') n = clamp(n, 1, fleetAt(this.dN, ord.a, this.seat));
    if(n < 1 || n === ord.n) return false;
    const old = ord.n; ord.n = n;
    if(!this._validWith(this.orders)){ ord.n = old; return false; }
    sfx('tap'); this._paintAll();
    return true;
  }
  /* 건설·증강 */
  _buildCheck(kind, node){
    if(this.orders.length >= CFG.orders) return T('wr.r.full');
    const n = this.dN[node], st = this.st;
    if(kind === 'A'){
      if(!(n.s & 2)) return T('wr.r.noyard');
      if(this._pLeft(true) < 1) return T('wr.r.prp');
    } else {
      if(n.s !== 0 || this.orders.some(o => o.k === 'b' && o.a === node)) return T('wr.r.has');
      if(n.d > 0) return T('wr.r.debris');
      if((st.rules & RULE.NET) && !this._isLinked(this.seat, node)) return T('wr.r.cut');
      if(this._pLeft(true) < (kind === 'R' ? CFG.costR : CFG.costY)) return T('wr.r.prp');
    }
    const cand = this.orders.concat([kind === 'A' ? { k: 'a', a: node, n: 1 } : { k: 'b', a: node, t: kind }]);
    if(!this._validWith(cand)) return T('wr.r.gone');
    return '';
  }
  _addBuild(kind){
    const node = this.sel; if(node < 0) return;
    const why = this._buildCheck(kind, node);
    if(why){ this._deny(why); return; }
    let ord;
    if(kind === 'A'){
      const ex = this.orders.find(o => o.k === 'a' && o.a === node);
      if(ex){ this.edit = ex; this._paintAll(); return; }
      ord = { id: ++ordSeq, k: 'a', a: node, n: Math.max(1, Math.min(CFG.armMax, this._pLeft(true))) };
      sfx('coin');
    } else { ord = { id: ++ordSeq, k: 'b', a: node, t: kind }; sfx('tech'); }
    this.orders.push(ord); this.edit = ord.k === 'a' ? ord : null;
    this._issued(); this._paintAll();
  }

  /* ── 명령 화살표 · 배지 ── */
  _paintOrders(){
    this.ordSvg.innerHTML = ''; this.ordBox.innerHTML = '';
    if(!this.pos.length) return;
    const mine = this._col(this.seat);
    this.orders.forEach(o => {
      if(o.k === 'm'){
        const a = this.pos[o.a], b = this.pos[o.b]; if(!a || !b) return;
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
        const r0 = this._radius(o.a) + 2, r1 = this._radius(o.b) + 6;
        const x0 = a.x + ux * r0, y0 = a.y + uy * r0, x1 = b.x - ux * r1, y1 = b.y - uy * r1;
        const g = svgEl('g', { class: 'ar' + (o === this.edit ? ' ed' : '') });
        const l1 = svgEl('line', { class: 'g', x1: x0, y1: y0, x2: x1, y2: y1 }), l2 = svgEl('line', { class: 'c', x1: x0, y1: y0, x2: x1, y2: y1 });
        l1.style.stroke = mine; l2.style.stroke = mine;
        const px = -uy, py = ux, hl = 11, hw = 7;
        const pts = [[x1 + ux * 4, y1 + uy * 4], [x1 - ux * hl + px * hw, y1 - uy * hl + py * hw], [x1 - ux * hl - px * hw, y1 - uy * hl - py * hw]];
        const hd = svgEl('polygon', { points: pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') });
        hd.style.fill = mine;
        g.append(l1, l2, hd); this.ordSvg.append(g);
        const bx = x0 + (x1 - x0) * 0.5, by = y0 + (y1 - y0) * 0.5;
        const b1 = h('button', { class: 'szf-wr-ob mv' + (o === this.edit ? ' ed' : ''), 'aria-label': 'cancel', style: { left: bx + 'px', top: by + 'px', '--c': mine }, text: String(o.n) });
        b1.dataset.quiet = '';
        press(b1, () => { if(!this._disabled()) this._cancel(o); });
        this.ordBox.append(b1);
      } else {
        const p = this.pos[o.a]; if(!p) return;
        const isA = o.k === 'a', rr = this._radius(o.a);
        const b1 = h('button', { class: 'szf-wr-ob ' + (isA ? 'ar2' : 'bd') + (o === this.edit ? ' ed' : ''), 'aria-label': 'cancel',
          style: { left: (p.x + (isA ? -rr * 0.95 : rr * 0.95)) + 'px', top: (p.y - rr * 0.8) + 'px', '--c': mine },
          html: icon(isA ? 'arm' : (o.t === 'R' ? 'relay' : 'yard'), 15) + (isA ? '<b>+' + o.n + '</b>' : '') });
        b1.dataset.quiet = '';
        press(b1, () => { if(!this._disabled()) this._cancel(o); });
        this.ordBox.append(b1);
      }
    });
  }

  /* ── 아래 막대 ── */
  _paintOk(){
    const dis = this._disabled();
    this.ok.disabled = dis;
    this.ok.hidden = !!this.spec;
    this.ok.textContent = T(this.orders.length ? 'wr.confirm' : 'wr.pass');
    this.pips.querySelectorAll('i').forEach((p, k) => p.classList.toggle('on', k < this.orders.length));
  }
  _paintDock(){
    const ctx = this.ctx, st = this.st;
    if(!st) return;
    let key, mode;
    if(this.ext || this.sent || this.busy){ mode = 'wait'; key = 'wait'; }
    else if(this.edit){ mode = 'step'; key = 'step:' + this.edit.id; }
    else if(this.sel >= 0){ mode = 'act'; key = 'act:' + this.sel + ':' + this.orders.length + ':' + this._pLeft(true) + ':' + this.orders.map(o => o.id).join(); }
    else { mode = 'hint'; key = 'hint'; }
    if(this._ctxKey === key && mode === 'step'){ this._updateStep(); return; }
    this._ctxKey = key;
    ctx.innerHTML = ''; ctx.className = 'szf-wr-ctx ' + mode;
    if(mode === 'wait'){
      ctx.append(h('span', { class: 'dots', html: '<i></i><i></i><i></i>' }), h('span', { class: 'tx', text: this.busy ? '' : (this.ext && this.extText ? this.extText : T('wr.wait')) }));
      if(this.o.revise && this.sent && !this.ext && !this.busy){
        const rv = h('button', { class: 'szf-btn szf-wr-rv', text: T('wr.edit'), press: () => this.reopen() }); rv.dataset.quiet = '';
        ctx.append(rv);
      }
    } else if(mode === 'hint'){
      ctx.append(h('span', { class: 'tx', html: icon('fleet', 16) + '<span>' + T('wr.hint') + '</span>' }));
    } else if(mode === 'act'){
      const hasB = !!(st.rules & RULE.BUILD);
      const av = this._avail(this.sel);
      if(!hasB){ ctx.append(h('span', { class: 'tx', html: icon('move', 16) + '<span>' + T(av > 0 ? 'wr.hint2' : 'wr.nofleet') + '</span>' })); }
      else {
        [['R', 'relay', 'wr.R', CFG.costR], ['Y', 'yard', 'wr.Y', CFG.costY], ['A', 'arm', 'wr.arm', 1]].forEach(a => {
          const why = this._buildCheck(a[0], this.sel);
          const b = h('button', { class: 'szf-wr-ab' + (why ? ' off' : ''), 'data-k': a[0], 'aria-label': T(a[2]),
            html: icon(a[1], 22) + '<span class="t"><i>' + T(a[2]) + '</i><b class="szf-num">' + icon('prp', 11) + a[3] + '</b></span>' });
          b.dataset.quiet = '';
          press(b, () => { if(!this._disabled()) this._addBuild(a[0]); });
          ctx.append(b);
        });
      }
    } else {
      const o = this.edit;
      const mn = h('button', { class: 'szf-wr-sb mn', 'aria-label': '-', html: '<span>−</span>' }), pl = h('button', { class: 'szf-wr-sb pl', 'aria-label': '+', html: '<span>+</span>' });
      const num = h('div', { class: 'num' }, h('span', { class: 'ic', html: icon(o.k === 'm' ? 'fleet' : 'arm', 18) }), h('b', { class: 'szf-num' }));
      const rm = h('button', { class: 'szf-wr-sb rm', 'aria-label': 'cancel', html: icon('close', 18) });
      hold(mn, () => { if(this.edit === o) this._setN(o, o.n - 1); });
      hold(pl, () => { if(this.edit === o) this._setN(o, o.n + 1); });
      press(rm, () => this._cancel(o)); rm.dataset.quiet = '';
      ctx.append(mn, num, pl, rm);
      this._st = { mn, pl, num, o };
      this._updateStep();
    }
  }
  _updateStep(){
    const S = this._st; if(!S) return;
    const o = this.edit || S.o;
    S.num.querySelector('b').textContent = o.n;
    S.mn.classList.toggle('off', o.n <= 1);
    let canUp = false;
    if(o.k === 'a' ? o.n < CFG.armMax : o.n < fleetAt(this.dN, o.a, this.seat)){ o.n += 1; canUp = this._validWith(this.orders); o.n -= 1; }
    S.pl.classList.toggle('off', !canUp);
    let pv = '';
    if(o.k === 'm' && this.dN[o.b].o !== this.seat) pv = Z.preview(this.st, this.seat, ['m', o.a, o.b, o.n]) || '';
    S.num.className = 'num' + (pv ? ' pv-' + pv : '');
  }
  _confirm(){
    if(this._disabled()) return;
    const wire = Z.valid(this.st, this.seat, this._wire());
    sfx('tap');
    this.sel = -1; this.edit = null; this.sent = true;
    this._paintAll();
    try{ this.onSubmit(wire); }catch(e){ console.error(e); }
  }

  /* ═════════ 해결 연출 ═════════ */
  _wait(ms){
    if(this._skip || ui.calm || this._dead) return Promise.resolve();
    return new Promise(res => {
      const done = () => { clearTimeout(t); const i = this._waiters.indexOf(done); if(i >= 0) this._waiters.splice(i, 1); res(); };
      const t = setTimeout(done, ms);
      this._waiters.push(done);
    });
  }
  _animate(el, frames, opt){
    if(this._skip || ui.calm || this._dead || !el.animate) return Promise.resolve();
    const a = el.animate(frames, Object.assign({ fill: 'forwards' }, opt));
    this._anims.push(a);
    return a.finished.catch(noop).then(() => { const i = this._anims.indexOf(a); if(i >= 0) this._anims.splice(i, 1); });
  }
  _doSkip(){
    if(!this.busy) return;
    this._skip = true;
    this._waiters.splice(0).forEach(f => f());
    this._anims.slice().forEach(a => { try{ a.finish(); }catch(_){} });
  }
  _fx(el){ this.fxl.append(el); return el; }
  _token(seat, n, cls){
    const c = this._col(seat);
    const t = h('div', { class: 'szf-wr-tk ' + (cls || ''), style: { background: c }, text: String(n) });
    t.style.setProperty('--c', c);
    return t;
  }
  _fly(el, a, b, ms, o){
    o = o || {};
    this._fx(el);
    const f = (p, s, op) => ({ transform: 'translate(' + p.x + 'px,' + p.y + 'px) translate(-50%,-50%) scale(' + s + ')', opacity: op });
    return this._animate(el, [f(a, .7, 0), Object.assign(f(a, 1, 1), { offset: .14 }), Object.assign(f(b, 1, 1), { offset: .86 }), f(b, o.end || .85, o.fade ? 0 : .9)], { duration: ms, easing: 'cubic-bezier(.45,.05,.3,1)' });
  }
  _float(p, html, cls, dy){
    const el = h('div', { class: 'szf-wr-fl ' + (cls || ''), html });
    this._fx(el);
    el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
    return this._animate(el, [{ transform: 'translate(-50%,-50%) translateY(6px) scale(.7)', opacity: 0 }, { transform: 'translate(-50%,-50%) translateY(-6px) scale(1.08)', opacity: 1, offset: .22 }, { transform: 'translate(-50%,-50%) translateY(' + (dy || -26) + 'px) scale(1)', opacity: 0 }], { duration: 760, easing: 'ease-out' }).then(() => el.remove());
  }
  _burst(p, colors, n){
    if(this._skip || ui.calm) return;
    n = ui.lo ? Math.ceil(n / 2) : n;
    for(let k = 0; k < n; k++){
      const el = h('i', { class: 'szf-wr-pt' });
      el.style.background = colors[k % colors.length]; el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
      this._fx(el);
      const ang = (k / n) * 6.283 + Math.random() * .5, d = 18 + Math.random() * 26;
      this._animate(el, [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + Math.cos(ang) * d + 'px),calc(-50% + ' + Math.sin(ang) * d + 'px)) scale(.2)', opacity: 0 }], { duration: 480 + Math.random() * 160, easing: 'cubic-bezier(.2,.8,.3,1)' }).then(() => el.remove());
    }
  }
  _bleed(i, color){
    const p = this.pos[i], d = this.nd * 1.15;
    const el = h('div', { class: 'szf-wr-bleed', style: { left: p.x + 'px', top: p.y + 'px', width: d + 'px', height: d + 'px', background: color } });
    this._fx(el);
    return this._animate(el, [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: .5 }, { transform: 'translate(-50%,-50%) scale(1.9)', opacity: 0 }], { duration: 560, easing: 'ease-out' }).then(() => el.remove());
  }
  _popNode(i, sel){
    const e = this.nodeEl[i].querySelector(sel); if(!e) return;
    e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop');
    setTimeout(() => e.classList.remove('pop'), 700);
  }
  _hit(i){
    const e = this.nodeEl[i]; e.classList.add('hit'); setTimeout(() => e.classList.remove('hit'), 380);
  }
  _chipPos(seat){
    const c = this._seatEl[seat]; if(!c) return { x: this.W / 2, y: 20 };
    const r = c.getBoundingClientRect(), m = this.map.getBoundingClientRect();
    return { x: r.left + r.width / 2 - m.left, y: Math.max(14, r.top + r.height / 2 - m.top) };
  }

  _versus(i, parties, w, mode){
    const p = this.pos[i], rr = this._radius(i);
    const dice = !!(this.st.rules & RULE.DICE);
    const el = h('div', { class: 'szf-wr-vs' });
    const chips = [];
    parties.forEach((q, k) => {
      const seat = q[0], c = seat >= 0 ? this._col(seat) : '#9aa6c4';
      const ch = h('div', { class: 'vc' + (seat === w ? ' win' : ''), html: (seat >= 0 ? emblem(this.dS[seat].b, 16) : icon('shield', 14)) + '<b class="szf-num">' + q[1] + '</b>' + (dice && q[2] > 0 ? '<i>+' + q[2] + '</i>' : '') });
      ch.style.setProperty('--c', c); ch.style.setProperty('--cr', rgbOf(c));
      if(k) el.append(h('span', { class: 'x', text: '·' }));
      el.append(ch); chips.push([seat, ch]);
    });
    if(mode === 'p' || mode === 'o') el.append(h('span', { class: 'md', html: icon(mode === 'p' ? 'shield' : 'debris', 13) }));
    this._fx(el);
    const below = p.y < 66;
    el.style.left = clamp(p.x, 70, this.W - 70) + 'px';
    el.style.top = (below ? p.y + rr + 26 : p.y - rr - 24) + 'px';
    return { el, chips };
  }

  _play(A, B, ev){
    const seat = this.seat;
    this.busy = true; this._skip = false; this.skipEl.hidden = false;
    this.sel = -1; this.edit = null; this.orders = []; this.st = A;
    this._syncDisplay(); this._paintAll();
    const calm = ui.calm;
    const nClash = ev.filter(e => e[0] === 'x').length;
    const k = nClash ? Math.min(1, 1900 / (nClash * 800)) : 1;
    let i = 0;
    const take = pred => { const out = []; while(i < ev.length && pred(ev[i])) out.push(ev[i++]); return out; };
    const self = this;
    const dispSet = (n, s, v) => { if(v > 0) self.dN[n].f[s] = v; else delete self.dN[n].f[s]; };
    const run = async () => {
      if(!calm){
        while(i < ev.length && !this._dead){
          const t = ev[i][0];
          if(t === 'l' || t === 'b' || t === 'a' || t === 'g'){
            const g = take(e => 'lbag'.indexOf(e[0]) >= 0);
            g.forEach(e => {
              if(e[0] === 'l'){ this._float(this.pos[e[2]], icon('clock', 14) + '<b>' + e[4] + '</b>', 'lag'); return; }
              if(e[0] === 'b'){ this.dN[e[2]].s |= (e[3] === 'R' ? 1 : 2); this._paintNode(e[2]); this._popNode(e[2], e[3] === 'R' ? '.st.r' : '.st.y'); sfx('tech'); return; }
              const s = e[1], n = e[2], q = e[3];
              dispSet(n, s, fleetAt(this.dN, n, s) + q); this._paintNode(n);
              this._float(this.pos[n], '+' + q, 'plus'); sfx('coin');
            });
            await this._wait(340);
          } else if(t === 'm'){
            const g = take(e => e[0] === 'm');
            sfx('warMove');
            const tasks = g.map((e, gi) => {
              const s = e[1], from = e[2], to = e[3], n = e[4];
              dispSet(from, s, fleetAt(this.dN, from, s) - n); this._paintNode(from);
              const a = this.pos[from], b = this.pos[to], d = Math.hypot(b.x - a.x, b.y - a.y) || 1, off = (from < to ? 1 : -1) * 5;
              const nx = -(b.y - a.y) / d * off, ny = (b.x - a.x) / d * off;
              const tk = this._token(s, n);
              return this._fly(tk, { x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, 620 + gi * 20).then(() => {
                tk.remove(); dispSet(to, s, fleetAt(this.dN, to, s) + n); this._paintNode(to);
              });
            });
            await Promise.all(tasks);
            await this._wait(80);
          } else if(t === 'x'){
            const x = ev[i++];
            const dmgN = x[2].filter(q => q.length > 3).length;
            const os = []; for(let c = 0; c < dmgN && i < ev.length && ev[i][0] === 'o'; c++) os.push(ev[i++]);
            let f = null; if(i < ev.length && ev[i][0] === 'f' && ev[i][1] === x[1]) f = ev[i++];
            await this._pClash(x, os, f, B, k);
          } else if(t === 'f'){
            const e = ev[i++]; await this._pFlip(e); this.dN[e[1]].gl = 1; this._paintNode(e[1]);
          } else if(t === 'u' || t === 'r' || t === 'o'){
            const g = take(e => 'uro'.indexOf(e[0]) >= 0);
            const tasks = [];
            g.forEach(e => {
              if(e[0] === 'o'){ this._float(this._chipPos(e[1]), icon('fleet', 13) + '<b>−' + e[2] + '</b>', 'lost'); return; }
              const s = e[1], n = e[2], at = e[3], to = e[4];
              const tk = this._token(s, n, e[0] === 'r' ? 'recall' : '');
              tasks.push(this._fly(tk, this.pos[at], this.pos[to], e[0] === 'r' ? 760 : 560, { fade: e[0] === 'r' }).then(() => {
                tk.remove(); this.dN[to].f = clone(B.N[to].f); this._paintNode(to);
              }));
            });
            if(tasks.length) sfx('warMove');
            await Promise.all(tasks);
            await this._wait(90);
          } else if(t === 'c'){
            const g = take(e => e[0] === 'c');
            g.forEach(e => e[2].forEach(n => { this._float(this.pos[n], icon('cut', 16), 'cut'); this._hit(n); }));
            if(g.some(e => e[1] === seat)) sfx('deny');
            await this._wait(380);
            this.net = Z.netInfo(B); this.sc = Z.score(B); this._paintLanes();
            for(let n = 0; n < this.nodeEl.length; n++) this._paintNode(n);
            await this._wait(260);
          } else if(t === 'y'){
            const e = ev[i++]; dispSet(e[3], e[1], fleetAt(this.dN, e[3], e[1]) - e[2]); this._paintNode(e[3]);
            this._float(this.pos[e[3]], icon('fleet', 13) + '<b>−' + e[2] + '</b>', 'lost');
          } else if(t === 'd'){
            const g = take(e => e[0] === 'd');
            g.forEach(e => { this.dN[e[1]].d = CFG.debris; this._paintNode(e[1]); this._popNode(e[1], '.db'); });
            await this._wait(200);
          } else if(t === 't'){
            const e = ev[i++], p = this.pos[e[2]];
            this.dN[e[2]].o = e[1]; this.dN[e[2]].gl = 1; dispSet(e[2], e[1], e[3]); this._paintNode(e[2]);
            this._bleed(e[2], this._col(e[1])); sfx('pod');
            await this._wait(380);
          } else if(t === 'e'){
            const e = ev[i++]; this.dS[e[1]].a = 0; this._paintHead(false); this._float(this._chipPos(e[1]), icon('close', 14), 'lost');
            await this._wait(260);
          } else i++;
        }
      }
    };
    return run().catch(e => console.error(e)).then(() => {
      if(this._dead) return;
      this.st = B; this._syncDisplay();
      this.busy = false; this.skipEl.hidden = true; this._skip = false;
      this.orders = []; this.sel = -1; this.edit = null; this.sent = false;
      this._paintLanes();
      for(let n = 0; n < this.nodeEl.length; n++) this._paintNode(n);
      this._paintHead(!calm);
      this._paintOrders(); this._paintDock(); this._paintOk(); this._paintName();
      this._summary(ev);
    });
  }
  async _pClash(x, os, f, B, k){
    const node = x[1], parties = x[2], w = x[3], mode = x[4], p = this.pos[node];
    const vs = this._versus(node, parties, w, mode);
    sfx('warClash');
    this._animate(vs.el, [{ transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.08)', opacity: 1, offset: .6 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: 200 * Math.max(.6, k) });
    await this._wait(300 * k);
    await this._wait(60);   /* 짧은 정지 */
    const cols = [];
    vs.chips.forEach(c => {
      if(c[0] === w){ this._animate(c[1], [{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: .4 }, { transform: 'scale(1.06)' }], { duration: 260 }); }
      else { cols.push(c[0] >= 0 ? this._col(c[0]) : '#9aa6c4'); this._animate(c[1], [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(-4px)', opacity: 1, offset: .2 }, { transform: 'translateX(4px)', opacity: 1, offset: .4 }, { transform: 'translateX(-3px) scale(.9)', opacity: .8, offset: .6 }, { transform: 'translateX(0) scale(.5)', opacity: 0 }], { duration: 340 }); }
    });
    this._hit(node);
    this._burst(p, cols.length ? cols : ['#fff'], 12);
    os.forEach(e => this._float({ x: p.x + 10, y: p.y - 6 }, icon('fleet', 13) + '<b>−' + e[2] + '</b>', 'lost'));
    if(f){
      await this._wait(150 * k);
      this._bleed(node, this._col(f[2]));
      this.dN[node].o = f[2]; this.dN[node].gl = 1;
      sfx(f[2] === this.seat || f[3] === this.seat ? 'warFlip' : 'warClash');
    }
    this.dN[node].f = clone(B.N[node].f);
    if(!f) this.dN[node].gl = this.dN[node].gl || (B.N[node].gl | 0);
    this._paintNode(node);
    await this._wait(300 * k);
    vs.el.remove();
  }
  async _pFlip(e){
    const node = e[1];
    this._bleed(node, this._col(e[2]));
    this.dN[node].o = e[2];
    this._paintNode(node);
    sfx(e[2] === this.seat ? 'warFlip' : 'tap');
    await this._wait(220);
  }
  _summary(ev){
    const seat = this.seat;
    let gain = 0, cut = 0, lost = 0;
    ev.forEach(e => {
      if(e[0] === 'f'){ if(e[2] === seat && e[3] !== seat) gain++; }
      else if(e[0] === 'c' && e[1] === seat) cut += e[2].length;
      else if(e[0] === 'o' && e[1] === seat) lost += e[2];
      else if(e[0] === 'y' && e[1] === seat) lost += e[2];
    });
    this.sum.innerHTML = '';
    [['flag', '+' + gain, gain, 'g'], ['cut', String(cut), cut, 'c'], ['fleet', '−' + lost, lost, 'l']].forEach(a => {
      this.sum.append(h('div', { class: 'c ' + a[3] + (a[2] ? '' : ' z'), html: icon(a[0], 18) + '<b class="szf-num">' + a[1] + '</b>' }));
    });
    this.sum.hidden = false; this.sum.classList.remove('in'); void this.sum.offsetWidth; this.sum.classList.add('in');
    clearTimeout(this._sumT);
    this._sumT = setTimeout(() => { this.sum.hidden = true; }, ui.calm ? 1100 : 1250);
  }

  /* ═════════ 끝 패널 ═════════ */
  showEnd(info){
    const host = info.host || this.host;
    const won = !!info.won;
    const wc = hexOf(info.winnerBloc);
    const root_ = h('div', { class: 'szf-wr-end' + (won ? ' won' : ' lost') });
    root_.style.setProperty('--c', wc); root_.style.setProperty('--cr', rgbOf(wc));
    const line = info.line || '';
    const head = h('div', { class: 'eh' },
      h('div', { class: 'emb', html: emblem(info.winnerBloc, 56) }),
      h('div', { class: 'tt' }, h('b', { class: 'szf-ttl', text: info.title || T(won ? 'wr.win' : 'wr.lose') }), info.rank ? h('span', { class: 'rk szf-num', text: T('wr.rank', { n: info.rank }) }) : null),
      h('p', { class: 'ln', text: line }),
      info.why ? h('p', { class: 'wy', text: T('wr.why.' + info.why) }) : null,
      info.note ? h('p', { class: 'wy', text: info.note }) : null);
    const list = h('div', { class: 'el' });
    info.ranking.forEach((r, k) => {
      const c = hexOf(r.bloc);
      const row = h('div', { class: 'r' + (r.me ? ' me' : '') + (r.out ? ' out' : ''), style: { '--c': c, '--cr': rgbOf(c), '--k': k },
        html: '<span class="n szf-num">' + (k + 1) + '</span>' + emblem(r.bloc, 22) + '<span class="nm">' + (r.name || '') + '</span>' + (r.me ? '<em>' + T('wr.you') + '</em>' : '') +
          '<span class="hb">' + icon('hub', 14) + '<b class="szf-num">' + r.hubs + '</b></span>' });
      list.append(row);
    });
    const starsEl = [];
    let stars = null, rew = null;
    if(info.stars && info.stars.length){
      stars = h('div', { class: 'es' });
      info.stars.forEach((s, k) => {
        const cell = h('div', { class: 'sc' + (s.prev ? ' on had' : ''), html: '<span class="si">' + icon('starf', 38) + '</span><span class="sd">' + icon(s.icon, 13) + '<b class="szf-num">' + (s.num || '') + '</b></span>' });
        cell.title = s.text || '';
        stars.append(cell); starsEl.push(cell);
      });
    }
    let rewNum = null;
    if(info.reward > 0){
      rewNum = h('b', { class: 'szf-num', text: '+0' });
      rew = h('div', { class: 'er' }, h('span', { class: 'szf-chip dat', html: icon('dat', 16) }, rewNum));
    }
    let granted = false;
    const grant = () => { if(granted) return; granted = true; try{ if(info.onGrant) info.onGrant(); }catch(e){ console.error(e); } };
    const again = h('button', { class: 'szf-btn big' + (won ? '' : ' pri'), text: T('wr.again'), press: () => { grant(); if(info.onAgain) info.onAgain(); } });
    const exit = h('button', { class: 'szf-btn big' + ((won || info.noAgain) ? ' pri' : ''), text: T('wr.exit'), press: () => { grant(); if(info.onExit) info.onExit(); } });
    again.dataset.quiet = ''; exit.dataset.quiet = '';
    const btns = h('div', { class: 'eb' }, info.noAgain ? null : again, exit);
    root_.append(...[head, list, stars, rew, btns].filter(Boolean));
    /* 말하는 사람: 내가 졌으면 이긴 쪽 대표, 내가 이겼으면 2등 쪽 대표(2자리 전선은 하나뿐인 상대). 사람 상대는 연합 아바타. */
    if(info.face && info.face.who){
      const fc = ui.face(info.face.who, info.face.expr || 'smile', 72, { head: true, ring: hexOf(info.face.bloc) });
      fc.classList.add('szf-wr-lk'); root_.classList.add('hf'); root_.append(fc);
    }
    host.append(root_);
    /* 언어가 바뀌면 이 카드가 스스로 그리는 낱말(제목·순위·이유·단추·'나')만 다시 쓴다. 호출한 쪽이 만든 문장(line·note)은 그대로 */
    if(SZF.on) SZF.on('lang', () => {
      if(!root_.isConnected) return;
      const tt = head.querySelector('.szf-ttl'); if(tt && !info.title) tt.textContent = T(won ? 'wr.win' : 'wr.lose');
      const rk = head.querySelector('.rk'); if(rk && info.rank) rk.textContent = T('wr.rank', { n: info.rank });
      const wy = head.querySelector('.wy'); if(wy && info.why) wy.textContent = T('wr.why.' + info.why);
      again.textContent = T('wr.again'); exit.textContent = T('wr.exit');
      list.querySelectorAll('.r.me em').forEach(e => { e.textContent = T('wr.you'); });
    });
    sfx(won ? 'warWin' : 'lose');
    /* 순서 연출 */
    const calm = ui.calm;
    const seq = async () => {
      const wt = ms => calm ? Promise.resolve() : new Promise(r => setTimeout(r, ms));
      root_.classList.add('in');
      await wt(700);
      for(let k = 0; k < starsEl.length && !this._dead; k++){
        const s = info.stars[k];
        if(s.got && !s.prev){ starsEl[k].classList.add('on', 'new'); sfx('star' + Math.min(3, k + 1)); await wt(520); }
      }
      if(rewNum){
        if(!starsEl.length) await wt(300);
        rew.classList.add('on');
        const n = info.reward;
        try{ await ui.tween(rewNum, 0, n, 600, v => '+' + v); }catch(_){ rewNum.textContent = '+' + n; }
        grant();
        try{ ui.fly(rew, { dat: n }); }catch(_){}
      } else grant();
    };
    seq();
    return { el: root_, close(){ root_.remove(); } };
  }
}

/* ═════════════════════════════════════════════════════════════
   혼자 하기 진행
   ═════════════════════════════════════════════════════════════ */
const SEEN_TUT = 16;
const FRONTS = () => (SZF.data && SZF.data.FRONTS) || [];
function frontById(id){ return FRONTS().find(f => f.id === id) || null; }
function warSave(){ return SZF.save.get().war; }
function frontState(id){ const f = warSave().fr[id]; return f ? { st: f.st | 0, w: f.w | 0 } : { st: 0, w: 0 }; }
function frontCleared(id){ return !!(frontState(id).st & 1); }
const popc = m => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
function ruleMask(names){ return (names || []).reduce((m, n) => m | (RULE[n] || 0), 0); }
function starIcon(c){ return c.t === 'win' ? 'check' : c.t === 'top' ? 'trophy' : c.t === 'rounds' ? 'clock' : c.t === 'hubs' ? 'hub' : 'relay'; }
function starNum(c){ return c.t === 'win' ? '' : c.t === 'norelaylost' ? '' : c.n; }

/* 끝 화면의 말하는 사람. mine = 내 자리(구경꾼이면 null). humans(seat)=true 면 대표 대신 연합 아바타 */
function spokesOf(st, rk, mine, specOnly, isHuman){
  const B = SZF.data.BLOCS, C = SZF.cast;
  const wseat = rk.win;
  let seat = wseat, kind = 'win';
  if(mine != null && !specOnly && wseat === mine){
    const r2 = rk.order.filter(x => x !== mine)[0];
    if(r2 != null){ seat = r2; kind = 'lose'; }
  }
  const b = st.S[seat].b, bl = B[b];
  const human = !!(isHuman && isHuman(seat));
  const who = human ? C.avatarOf(b) : (C.voiceOf(b) || C.avatarOf(b));
  return { line: Lx(bl && bl.say && bl.say[kind]), face: { who, bloc: b, expr: kind === 'win' ? 'smile' : 'salute' } };
}
SZF._spokesOf = spokesOf;

let activeDriver = null;
class SoloDriver{
  constructor(o){
    this.o = o || {};
    this.front = this.o.mode === 'front' ? frontById(this.o.front) : null;
    this.lastResult = null; this.dead = false;
  }
  _config(){
    const o = this.o, F = this.front;
    if(F){
      return { map: F.map, rounds: F.rounds, rules: ruleMask(F.rules), seats: F.seats.map(s => s.human ? { bloc: s.bloc } : { bloc: s.bloc, bot: s.bot || 1 }) };
    }
    const map = o.map === 'm2' ? 'm2' : 'm1';
    const n = o.seats ? (Array.isArray(o.seats) ? o.seats.length : o.seats | 0) : (map === 'm2' ? 4 : 2);
    const lv = clamp(o.bot | 0 || 2, 1, 2), blocs = ['commons', 'league', 'assembly', 'choir'];
    const seats = [];
    /* 자유 대전에서 내 자리 = 후원 연합(없으면 커먼즈). 전선은 가르칠 판이라 자리를 그대로 둔다. 봇은 나머지 연합을 차례로 */
    const me = (SZF.econ && SZF.econ.bloc && SZF.econ.bloc()) || blocs[0];
    const others = blocs.filter(b => b !== me);
    for(let s = 0; s < clamp(n, 2, 4); s++) seats.push(s === 0 ? { bloc: me } : { bloc: others[(s - 1) % others.length], bot: lv });
    return { map, rounds: o.rounds || 8, rules: o.rules == null ? RULE.ALL : o.rules, seats };
  }
  run(){
    return new Promise(resolve => {
      this._resolve = resolve;
      this.layer = ui.screen({ cls: 'szf-wr-room', dismiss: false, onBack: () => this._askLeave() });
      ui.chrome(false); ui.immersive(true);
      this._loop();
    });
  }
  async _loop(){
    try{
      for(;;){
        const r = await this._game();
        if(this.dead) return;
        if(r === 'again') continue;
        break;
      }
    }catch(e){ console.error(e); }
    this._close();
  }
  async _game(){
    const SG = this.o.siege || null;       /* 성채전 함대전: SZF.siege.fleetStart 가 준 판 옵션을 그대로 쓴다(규칙·시드·봇 급은 컨트롤러가 정한다) */
    const cfg = SG ? null : this._config();
    const seed = SG ? SG.game.seed : (this.o.seed != null ? this.o.seed : (SZF.now() % 2147483647));
    let st = SG ? Z.newGame(SG.game) : Z.newGame({ map: cfg.map, rules: cfg.rules, seats: cfg.seats, seed, rounds: cfg.rounds });
    const rngf = Z.rng(seed);
    if(this.view) this.view.destroy();
    const sv = warSave();
    const firstEver = !SG && !(sv.seen & SEEN_TUT);
    this.view = new WarView(this.layer.body, { seat: 0, tutorial: firstEver, onSubmit: ord => { if(this._orders) { const r = this._orders; this._orders = null; r(ord); } }, onLeave: () => this._askLeave(),
      onTutorial: () => { SZF.save.commit(s => { s.war.seen |= SEEN_TUT; }); } });
    const view = this.view;
    await view.setState(st);
    /* 새 규칙 안내 토스트는 전선마다 한 번 */
    if(this.front && !SG){
      const idx = FRONTS().indexOf(this.front), bit = 1 << idx;
      if(!(sv.seen & bit)){
        SZF.save.commit(s => { s.war.seen |= bit; });
        setTimeout(() => { if(!this.dead) ui.toast({ icon: 'info', text: Lx(this.front.toast), ms: 3600 }); }, 650);
      }
    }
    let relayLost = false;
    while(!Z.over(st) && !this.dead){
      let ord = [];
      if(st.S[0].a){
        ord = await new Promise(res => { this._orders = res; this._wake = () => res(null); });
        if(this.dead || ord === null) return null;
      } else await new Promise(r => setTimeout(r, 450));
      const by = [];
      for(let s = 0; s < st.n; s++){
        if(s === 0) by.push(ord);
        else by.push(st.S[s].a ? Z.bot(st.S[s].bot || 1)(st, s, rngf) : []);
      }
      const relays = []; st.N.forEach((n, i) => { if(n.o === 0 && (n.s & 1)) relays.push(i); });
      st = Z.resolve(st, by, rngf);
      if(relays.some(i => st.N[i].o !== 0)) relayLost = true;
      await view.setState(st, { animate: true });
      if(this.dead) return null;
    }
    if(this.dead) return null;
    await new Promise(r => setTimeout(r, ui.calm ? 200 : 700));
    return await this._end(st, relayLost);
  }
  _evalStars(st, rk, relayLost){
    const F = this.front; if(!F) return null;
    const hubs = Z.score(st)[0].hubs, total = hubTotal(st.map), won = rk.win === 0;
    return F.stars.map(c => {
      let ok = false;
      if(c.t === 'win') ok = won;
      else if(c.t === 'top') ok = rk.order.indexOf(0) + 1 <= c.n;
      else if(c.t === 'rounds') ok = won && st.r <= c.n;
      else if(c.t === 'hubs') ok = hubs >= Math.min(c.n, total);   /* 지도의 허브 수가 n 보다 적으면 전부 이어야 한다 */
      else if(c.t === 'norelaylost') ok = won && !relayLost;
      return ok ? 1 : 0;
    });
  }
  async _end(st, relayLost){
    if(this.o.siege) return this._endSiege(st);
    const rk = rankSeats(st), myRank = rk.order.indexOf(0) + 1, won = rk.win === 0;
    const F = this.front;
    const flags = this._evalStars(st, rk, relayLost);
    let mask = 0; if(flags) flags.forEach((f, k) => { if(f) mask |= 1 << k; });
    const prev = F ? frontState(F.id).st : 0;
    const fresh = mask & ~prev;
    let reward = 0;
    if(F) F.stars.forEach((c, k) => { if(fresh >> k & 1) reward += (F.reward && F.reward.dat && F.reward.dat[k]) | 0; });
    const B = SZF.data.BLOCS;
    const wb = st.S[rk.win].b;
    const ranking = rk.order.map(s => ({ seat: s, bloc: st.S[s].b, name: Lx(B[st.S[s].b] && B[st.S[s].b].name), hubs: rk.sc[s].hubs, me: s === 0, out: !st.S[s].a }));
    const res = { won, rank: myRank, stars: popc(mask), mask, fresh, reward };
    this.lastResult = res;
    let committed = false;
    const grant = () => {
      if(committed) return; committed = true;
      SZF.save.commit(s => {
        if(F){
          const f = s.war.fr[F.id] || (s.war.fr[F.id] = { st: 0, w: 0 });
          f.st = (f.st | 0) | mask; if(won) f.w = (f.w | 0) + 1;
          if(reward > 0) s.res.dat += reward;
        } else if(won) s.war.sk.w++; else s.war.sk.l++;
      });
    };
    const layer = ui.screen({ cls: 'szf-wr-endlayer', top: true, dismiss: false, onBack: () => finish('exit') });
    let finish = noop;
    const choice = new Promise(r => { finish = r; });
    const sp = spokesOf(st, rk, 0, false);
    const info = {
      host: layer.body, won, rank: myRank, ranking, winnerBloc: wb, why: rk.why,
      line: sp.line, face: sp.face,
      stars: F ? F.stars.map((c, k) => ({ got: flags[k], prev: prev >> k & 1, icon: starIcon(c), num: starNum(c), text: T('wr.s.' + c.t, { n: c.n }) })) : null,
      reward, onGrant: grant, onAgain: () => finish('again'), onExit: () => finish('exit')
    };
    this._endView = this.view.showEnd(info);
    this._finishEnd = r => { grant(); finish(r); };
    const c = await choice;
    this._finishEnd = null;
    grant();
    layer.close();
    if(c === 'again'){ return 'again'; }
    return 'exit';
  }
  /* 성채전 함대전의 끝: 전선·자유 대전 기록은 건드리지 않고 점수만 컨트롤러에 적는다(한 판에 한 번) */
  async _endSiege(st){
    const SG = this.o.siege, rk = rankSeats(st), won = rk.win === 0;
    const att = st.sc && st.sc.att === 0;
    const res = SZF.siege.fleetResult(SG.side, SG.sec, won);
    this.lastResult = { won, rank: rk.order.indexOf(0) + 1, stars: 0, mask: 0, fresh: 0, reward: 0 };
    const bloc = st.S[0].b, B = SZF.data.BLOCS;
    /* 대표의 이어받았다·넘겨줬다·지켰다 한 줄은 일요일 판정 화면에서만 — 한 판은 그 판에서 일어난 일만 말한다(SIEGE §8) */
    const kl = T(att ? (won ? 'sg.end.aw' : 'sg.end.al') : (won ? 'sg.end.dw' : 'sg.end.dl'));
    const ranking = rk.order.map(s => ({ seat: s, bloc: st.S[s].b, name: Lx(B[st.S[s].b] && B[st.S[s].b].name), hubs: (st.sc && st.sc.t === 'siege') ? ((Z.score(st)[s].hubs > 0) ? 1 : 0) : rk.sc[s].hubs, me: s === 0, out: !st.S[s].a }));
    const added = (res && res.added) | 0;
    const note = res && res.drill ? T('sg.end.drill') : (added > 0 ? T('sg.end.pts', { n: added }) : (res && (res.reason === 'cap' || res.reason === 'limit') ? T('sg.end.cap') : (res && res.ok === false ? T('sg.end.none') : T('sg.end.cap'))));
    const layer = ui.screen({ cls: 'szf-wr-endlayer', top: true, dismiss: false, onBack: () => finish('exit') });
    let finish = noop;
    const choice = new Promise(r => { finish = r; });
    const info = {
      host: layer.body, won, rank: 0, ranking, winnerBloc: st.S[rk.win].b, why: '', note,   /* 이유 줄(taken·held)도 '성채를 이어받았다'로 읽히니 쓰지 않는다 */
      title: T(won ? 'wr.win' : 'wr.lose'),
      line: kl, face: { who: SZF.cast ? SZF.cast.voiceOf(bloc) : null, expr: won ? 'cheer' : 'worry', bloc },
      stars: null, reward: 0, noAgain: true, onGrant: noop, onAgain: noop, onExit: () => finish('exit')
    };
    this._endView = this.view.showEnd(info);
    this._finishEnd = r => finish(r);
    await choice;
    this._finishEnd = null;
    layer.close();
    return 'exit';
  }
  async _askLeave(){
    if(this._asking || this.dead) return;
    if(this._finishEnd){ this._finishEnd('exit'); return; }
    this._asking = true;
    let ok = false;
    try{ ok = await ui.confirm({ title: T('wr.leave.t'), text: T('wr.leave.x') + (this.o.siege && !this.o.siege.drill ? ' ' + T('sg.leave') : ''), yes: T('wr.leave.yes'), no: T('wr.leave.no') }); }catch(_){}
    this._asking = false;
    if(ok) this._quit();
  }
  _quit(){
    this.dead = true;
    if(this._wake) this._wake();
    this._close();
  }
  _close(){
    if(this._closed) return; this._closed = true;
    try{ if(this.view) this.view.destroy(); }catch(_){}
    try{ this.layer.close(); }catch(_){}
    ui.chrome(true); ui.immersive(false);
    if(activeDriver === this) activeDriver = null;
    const r = this.lastResult;
    this._resolve(r);
  }
}

/* ═════════════════════════════════════════════════════════════
   연합전 탭
   ═════════════════════════════════════════════════════════════ */
const sk = { map: 'm1', bot: 2 };
function frontLock(i){
  const Fs = FRONTS(), F = Fs[i];
  if(!F) return T('ui.locked');
  const dest = F.unlock && F.unlock.dest;
  if(dest && SZF.econ.stars(dest) <= 0){ const d = SZF.data.DEST[dest]; return T('wr.lock.dest', { name: d ? Lx(d.name) : dest }); }
  if(i > 0 && !frontCleared(Fs[i - 1].id)) return T('wr.lock.prev', { name: Lx(Fs[i - 1].name) });
  return false;
}
function warLocked(){
  try{
    if(SZF.econ.stars('m03') > 0) return false;
    const d = SZF.data.DEST.m03;
    return T('wr.lock.tab', { name: d ? Lx(d.name) : 'm03' });
  }catch(e){ return false; }
}
function repVista(i, mapId){
  const g = Z.graph(mapId), hubs = g.hubs;
  return g.m.nodes[hubs[Math.min(i, hubs.length - 1)]].vista;
}
function openWar(o){
  if(activeDriver) return Promise.resolve(null);
  const d = new SoloDriver(o); activeDriver = d;
  return d.run();
}
function renderTab(el){
  const wrap = h('div', { class: 'szf-wr-tab' });
  const Bs = SZF.data.BLOCS, ids = ['commons', 'league', 'assembly', 'choir'];
  const orb = h('div', { class: 'orb' });
  ids.forEach((b, k) => orb.append(h('span', { class: 'o o' + k, html: emblem(b, 28) })));
  /* 내 후원 연합이 있으면 그 연합의 대표가 말을 건다(웃는 얼굴). 없으면 네 연합의 궤도 장식 */
  const myBloc = SZF.econ && SZF.econ.bloc ? SZF.econ.bloc() : null, voice = myBloc && SZF.cast ? SZF.cast.voiceOf(myBloc) : null;
  const lead = voice ? h('div', { class: 'orbw vc' }, ui.face(voice, 'smile', 64, { head: true, ring: true })) : h('div', { class: 'orbw' }, orb, h('span', { class: 'core', html: icon('hub', 26) }));
  wrap.append(h('div', { class: 'szf-glass szf-wr-intro' }, lead,
    h('div', { class: 'tx' }, h('h2', { class: 'szf-ttl', text: T('wr.title') }), h('p', { class: 'szf-dim', text: T('wr.intro') }))));
  /* 성채전 카드(52-siege.js): 소속이 있으면 맨 위에 두고 소개 카드는 접는다 */
  if(SZF.siegeUI){ try{ SZF.siegeUI.mountCard(wrap); }catch(e){ console.error(e); } }
  /* 성채전 카드가 떠 있으면 전선·자유 대전·친구 대전은 한 줄로 접는다(글자 수: 한 화면 ≈70자) */
  const rest = h('div', { class: 'szf-wr-rest' });
  rest.append(h('div', { class: 'szf-sec' }, h('span', { text: T('wr.fronts') })));
  FRONTS().forEach((F, i) => {
    const lock = frontLock(i), fs = frontState(F.id), th = repVista(i, F.map);
    const bl = F.seats.map(s => emblem(s.bloc, 16)).join('');
    const card = h('button', { class: 'szf-card szf-wr-fc' + (lock ? ' lk' : '') + ((fs.st & 1) ? ' clr' : ''), 'aria-label': Lx(F.name),
      html: '<span class="th" style="background-image:url(' + thumbOf(th) + ')">' + (lock ? '<span class="lkI">' + icon('lock', 20) + '</span>' : '') + '</span>' +
        '<span class="szf-grow"><span class="szf-name"><i class="id">' + F.id + '</i>' + Lx(F.name) + '</span>' +
        '<span class="szf-sub">' + (lock ? lock : Lx(F.brief)) + '</span>' +
        '<span class="mt">' + (lock ? '' : ui.stars(fs.st, 17, { mask: true })) + '<span class="bl">' + bl + '</span></span></span>' + '<span class="go">' + icon(lock ? 'lock' : 'next', 18) + '</span>' });
    press(card, () => {
      if(lock){ sfx('deny'); ui.toast({ icon: 'lock', text: lock }); return; }
      openWar({ mode: 'front', front: F.id });
    });
    rest.append(card);
  });
  /* 자유 대전 */
  rest.append(h('div', { class: 'szf-sec' }, h('span', { text: T('wr.skirm') }), h('span', { class: 'rec', html: icon('trophy', 13) + '<b class="szf-num">' + warSave().sk.w + '</b><i>/</i><b class="szf-num">' + warSave().sk.l + '</b>' })));
  const seg = (items, cur, set) => {
    const row = h('div', { class: 'seg' });
    items.forEach(it => { const b = h('button', { class: 'szf-chip' + (it[0] === cur ? ' on' : ''), html: (it[2] || '') + '<span>' + it[1] + '</span>' }); press(b, () => { set(it[0]); ui.tabs.rerender(); }); row.append(b); });
    return row;
  };
  const sc = h('div', { class: 'szf-glass szf-wr-sk' },
    seg([['m1', T('wr.m1'), icon('users', 14)], ['m2', T('wr.m2'), icon('users', 14)]], sk.map, v => { sk.map = v; }),
    seg([[1, T('wr.lv1'), ''], [2, T('wr.lv2'), '']], sk.bot, v => { sk.bot = v; }),
    h('button', { class: 'szf-btn pri szf-wr-go', html: icon('launch', 18) + '<span>' + T('wr.start') + '</span>', press: () => openWar({ mode: 'skirmish', map: sk.map, bot: sk.bot }) }));
  rest.append(sc);
  /* 친구와 대전 */
  const onl = h('button', { class: 'szf-card szf-wr-soon szf-wr-onl', 'aria-label': T('wr.online'), html: '<span class="ic">' + icon('share', 22) + '</span><span class="szf-grow"><span class="szf-name">' + T('wr.online') + '</span></span><span class="go">' + icon('next', 18) + '</span>' });
  press(onl, () => { location.href = '/games/frontier-war/'; });
  rest.append(onl);
  if(wrap.classList.contains('sg-on')){
    const fold = h('details', { class: 'szf-wr-fold' });
    const sm = h('summary', { class: 'szf-glass', html: icon('war', 16) + '<span></span><i>' + icon('next', 14) + '</i>' });
    sm.querySelector('span').textContent = T('wr.fronts') + ' · ' + T('wr.skirm');
    fold.append(sm, rest);
    wrap.append(fold);
  } else wrap.append(rest);
  el.append(wrap);
  /* 소속 없는 저장이 연합전 탭을 처음 열면 연합 고르기를 한 번 보인다(캠페인은 소속 없이도 계속된다) */
  if(SZF.witness && SZF.witness.offerOnWar) setTimeout(() => { try{ SZF.witness.offerOnWar(); }catch(e){ console.error(e); } }, 350);
}

/* ───────── 등록 ───────── */
let lockedNow = null;
ui.tabs.register({ id: 'war', icon: 'war', label: 'wr.tab', order: 3, render: renderTab, locked: warLocked });
if(SZF.on){
  SZF.on('save', () => {
    try{
      const l = !!warLocked();
      if(lockedNow !== null && l !== lockedNow && ui.tabs.refresh) ui.tabs.refresh();
      lockedNow = l;
      if(ui.tabs.current() === 'war' && !activeDriver) ui.tabs.rerender();
    }catch(e){ console.error(e); }
  });
}
SZF.war = { View: WarView, open: openWar, tab: renderTab, SoloDriver, rankSeats, current(){ return activeDriver ? activeDriver.view : null; } };
})();
