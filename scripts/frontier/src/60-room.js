/* 링크 워 온라인 방 — 같은 연합전 화면(SZF.war.View)을 사이트 공용 방(Rooms v2 턴 커널, drive:'game') 위에서 돌린다.
   이 파일은 '드라이버'다: 규칙(SZFR)·그리기(View)를 다시 쓰지 않는다. SoloDriver 의 자매 — 명령을 네트워크로 모으고 해결 결과를 모두에게 같게 보낸다.

   ── 동시 턴 ───────────────────────────────────────────────────────────
   · 방장 기기만 이번 라운드의 '대기 명령'(HS.pend)을 갖는다. 공유 상태(S.game)에는 공개 상태 + 좌석별 제출 깃발(sub) + 마감(dl, 방장 시계)만 실린다.
     → 다른 좌석의 명령은 해결 전까지 누구에게도 가지 않는다(방장 기기 메모리는 볼 수 있다 — 친구끼리 하는 가벼운 게임이라 받아들인 한계).
   · 게스트는 의도 'fw' {r:라운드, s:봉인} 를 보낸다(방장 자신은 {r, o} 를 로컬로 직접). 신원은 커널이 서명으로 확인한 좌석뿐 — 페이로드의 좌석 필드는 없다.
     봉인 s = 방장 DH 공개키로만 연 ECIES({r, p:보낸 사람 pid, o:명령들}). 방 공용 열쇠로만 봉한 의도는 다른 게스트 기기에도 닿아 풀린다(2026-12-10 실측 —
     4석 방에서 게스트 2 가 게스트 1 의 명령을 읽음). p 는 남의 봉인을 내 이름으로 다시 보내는 복사를 막는다.
     방장은 SZFR.valid 로 걸러 담고 깃발을 올린다. 다시 보내면 덮어쓴다(해결 전까지 수정 가능).
   · 모든 사람 좌석이 냈거나 마감이 지나면 방장이 봇 좌석(레벨 2)과 자리비움 좌석(8초 끊김·연속 2회 미제출)을 채워 SZFR.resolve 를 한 번 부르고
     새 공개 상태를 K.commit 한다. 모든 화면이 View.setState(st,{animate:true}) 로 같은 해결을 본다(이벤트 로그 st.L 이 상태 안에 있다).
   · 난수: 방장 기기만 아는 시드로 SZFR.rng 를 만든다(주사위 층은 시드에서 나오므로 공개하지 않는다 — 공개 상태의 seed 는 0).
   · 방장 교체: 새 방장은 공개 상태만 갖는다. 깃발을 모두 내리고(대기 명령 없음) 마감을 조금 늘린다. 이미 낸 사람의 기기는 내 명령을 기억하고 있다가
     깃발이 안 올라 있으면 스스로 다시 보낸다(MINE).  좌석 이름 · 온라인 여부 · 봇 여부는 방 명단(K.seatInfo)이 원천이다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF, Z = root.SZFR;
if(typeof document === 'undefined' || !SZF || !SZF.ui || !Z || !SZF.war || !SZF.war.View) return;
const D = document, ui = SZF.ui, h = ui.h, press = ui.press, War = SZF.war;
const T = (k, v) => SZF.t(k, v), Lx = o => SZF.L(o);
const RULE = Z.RULE;
const GID = 'frontier-war';
const BLOCS = ['commons', 'league', 'assembly', 'choir'];

/* ───────── 낱말 ───────── */
SZF.i18n.add({
  ko:{ 'fw.title':'링크 워', 'fw.sub':'친구와 구슬을 이어 허브를 차지해요', 'fw.create':'방 만들기', 'fw.code':'코드', 'fw.join':'참가', 'fw.back':'은하 개척으로',
    'fw.o.tm':'시간', 'fw.o.rules':'규칙', 'fw.sec':'{n}초', 'fw.off':'없음', 'fw.r.full':'전체', 'fw.r.basic':'기본',
    'fw.note':'2명은 요람 1:1 · 3~4명은 얼음 띠', 'fw.bot':'봇', 'fw.err':'연결에 실패했어요', 'fw.nf':'방을 찾지 못했어요',
    'fw.hostAgain':'방장이 다시 시작해요', 'fw.wins':'{n} 승리', 'fw.left':'방에서 나왔어요', 'fw.lx':'방을 나가면 내 자리는 봇이 이어받아요.', 'fw.lxh':'방을 닫으면 모두 나가요.', 'fw.auto':'자동' },
  en:{ 'fw.title':'Link War', 'fw.sub':'Link beads with friends and take the hubs', 'fw.create':'Create room', 'fw.code':'Code', 'fw.join':'Join', 'fw.back':'Back to Galaxy Frontier',
    'fw.o.tm':'Timer', 'fw.o.rules':'Rules', 'fw.sec':'{n}s', 'fw.off':'Off', 'fw.r.full':'Full', 'fw.r.basic':'Basic',
    'fw.note':'2 players: Cradle 1v1 · 3-4: Ice Belt', 'fw.bot':'Bot', 'fw.err':'Connection failed', 'fw.nf':'Room not found',
    'fw.hostAgain':'The host starts the next game', 'fw.wins':'{n} wins', 'fw.left':'You left the room', 'fw.lx':'If you leave, a bot takes your seat.', 'fw.lxh':'Closing the room removes everyone.', 'fw.auto':'auto' },
  ja:{ 'fw.title':'リンクウォー', 'fw.sub':'フレンドとビーズをつないでハブを取ろう', 'fw.create':'部屋を作る', 'fw.code':'コード', 'fw.join':'参加', 'fw.back':'銀河開拓へ',
    'fw.o.tm':'時間', 'fw.o.rules':'ルール', 'fw.sec':'{n}秒', 'fw.off':'なし', 'fw.r.full':'フル', 'fw.r.basic':'基本',
    'fw.note':'2人はゆりかご1:1 · 3〜4人は氷の帯', 'fw.bot':'ボット', 'fw.err':'接続に失敗しました', 'fw.nf':'部屋が見つかりません',
    'fw.hostAgain':'ホストが次を始めます', 'fw.wins':'{n} の勝利', 'fw.left':'部屋を出ました', 'fw.lx':'退出すると席はボットが引き継ぎます。', 'fw.lxh':'部屋を閉じると全員退出します。', 'fw.auto':'自動' },
  zh:{ 'fw.title':'链路战', 'fw.sub':'和好友一起连珠，抢占枢纽', 'fw.create':'创建房间', 'fw.code':'房间码', 'fw.join':'加入', 'fw.back':'回到银河开拓',
    'fw.o.tm':'计时', 'fw.o.rules':'规则', 'fw.sec':'{n}秒', 'fw.off':'关', 'fw.r.full':'完整', 'fw.r.basic':'基础',
    'fw.note':'2人：摇篮 1:1 · 3~4人：冰带', 'fw.bot':'机器人', 'fw.err':'连接失败', 'fw.nf':'找不到房间',
    'fw.hostAgain':'由房主开始下一局', 'fw.wins':'{n} 获胜', 'fw.left':'你已离开房间', 'fw.lx':'离开后座位由机器人接手。', 'fw.lxh':'关闭房间会让所有人退出。', 'fw.auto':'自动' },
  es:{ 'fw.title':'Guerra de Enlaces', 'fw.sub':'Une cuentas con amigos y toma los nodos', 'fw.create':'Crear sala', 'fw.code':'Código', 'fw.join':'Unirse', 'fw.back':'Volver a Frontera Galáctica',
    'fw.o.tm':'Tiempo', 'fw.o.rules':'Reglas', 'fw.sec':'{n}s', 'fw.off':'No', 'fw.r.full':'Completas', 'fw.r.basic':'Básicas',
    'fw.note':'2 jugadores: Cuna 1v1 · 3-4: Cinturón de hielo', 'fw.bot':'Bot', 'fw.err':'Error de conexión', 'fw.nf':'Sala no encontrada',
    'fw.hostAgain':'El anfitrión inicia la siguiente', 'fw.wins':'Gana {n}', 'fw.left':'Saliste de la sala', 'fw.lx':'Si sales, un bot ocupa tu asiento.', 'fw.lxh':'Cerrar la sala saca a todos.', 'fw.auto':'auto' },
  pt:{ 'fw.title':'Guerra de Elos', 'fw.sub':'Una contas com amigos e tome os nós', 'fw.create':'Criar sala', 'fw.code':'Código', 'fw.join':'Entrar', 'fw.back':'Voltar a Fronteira Galáctica',
    'fw.o.tm':'Tempo', 'fw.o.rules':'Regras', 'fw.sec':'{n}s', 'fw.off':'Não', 'fw.r.full':'Completas', 'fw.r.basic':'Básicas',
    'fw.note':'2 jogadores: Berço 1v1 · 3-4: Cinturão de gelo', 'fw.bot':'Bot', 'fw.err':'Falha na conexão', 'fw.nf':'Sala não encontrada',
    'fw.hostAgain':'O anfitrião inicia a próxima', 'fw.wins':'{n} venceu', 'fw.left':'Você saiu da sala', 'fw.lx':'Se sair, um bot assume seu lugar.', 'fw.lxh':'Fechar a sala tira todos.', 'fw.auto':'auto' }
});

/* ───────── 상태 ───────── */
let K = null, v2P = null;
let V = null, VG = null, VS = -9, layer = null;      /* 화면(View) · 어느 판(gid) · 내 좌석 */
let QST = null;                                       /* View 에 마지막으로 넘긴 공개 상태 */
let endFor = null, endLayer = null;
let MINE = null;                                      /* 내가 낸 명령 {gid,r,o,at} — 새로고침·방장 교체 뒤에도 다시 보낸다 */
let HS = null;                                        /* 방장 전용: {gid,seed,rngf,pend,miss,pids,nextAt,resolving,finishAt} */
let restore = false;
const MKEY = 'fw_mine_v1';

const clone = o => JSON.parse(JSON.stringify(o));
const nowMs = () => Date.now();
function rand31(){ try{ const u = new Uint32Array(1); root.crypto.getRandomValues(u); return (u[0] % 2147483646) + 1; }catch(_){ return (Math.random() * 2147483645 | 0) + 1; } }
function rid(){ return Math.random().toString(36).slice(2, 10) + nowMs().toString(36); }
function fnv(s){ let x = 0x811c9dc5; for(let i = 0; i < s.length; i++){ x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return ('0000000' + x.toString(16)).slice(-8); }
function toast(t){ try{ ui.toast({ icon: 'info', text: t, ms: 2200 }); }catch(_){} }
function pubOf(st){ const p = clone(st); p.seed = 0; return p; }

/* ───────── 방 부팅 (다른 v2 게임과 같은 방식) ───────── */
function stamp(){ const m = D.querySelector('meta[name="lp-build"]'); return m ? m.content : ''; }
function lpV2Load(cb){
  const v = stamp(), L = [['LpGames', '/js/lpGames.js'], ['LpRooms', '/js/lpRoomsCore.js'], ['LpFair', '/js/lpFair.js'], ['LpRoomsTurn', '/js/lpRoomsTurn.js']];
  let i = 0;
  (function nx(){
    while(i < L.length && root[L[i][0]] && !String(root[L[i][0]].version || '').includes('stub')) i++;
    if(i >= L.length) return cb();
    const s = D.createElement('script'); s.src = L[i][1] + (v && L[i][1].indexOf('?') < 0 ? '?v=' + v : '');
    s.onload = () => { i++; nx(); }; s.onerror = () => { i = L.length; cb(); };
    D.head.appendChild(s);
  })();
}
function v2Ready(){
  return v2P || (v2P = new Promise((res, rej) => lpV2Load(() => {
    if(!root.LpRooms || !root.LpRoomsTurn){ v2P = null; rej(new Error('load')); return; }
    if(!K) K = root.LpRoomsTurn.mount(spec());
    res(K);
  })));
}
(root.LpRoomsQ = root.LpRoomsQ || []).push(() => v2Ready().catch(() => {}));

function spec(){
  return {
    gameId: GID, name: () => T('fw.title'), seats: [2, 4], max: 8, lateJoin: 'takeBot', needGuest: true, bots: true,
    drive: 'game', hiddenInfo: false, migratable: true,
    options: [
      { key: 'tm', values: [30, 45, 60, 0], def: 45, title: () => T('fw.o.tm'), label: v => v ? T('fw.sec', { n: v }) : T('fw.off') },
      { key: 'rules', values: ['full', 'basic'], def: 'full', title: () => T('fw.o.rules'), label: v => T('fw.r.' + v) }
    ],
    botName: i => T('fw.bot') + ' ' + 'ABCD'.charAt(i % 4),
    lobbyNote: () => T('fw.note'),
    onStart: () => fwStart(),
    hudPos: { top: 'calc(env(safe-area-inset-top, 0px) + 56px)', right: '8px', left: 'auto' },
    host: { intent: fwIntent },
    client: { render, onLeave }
  };
}

/* ═════════ 방장: 시작 · 의도 · 해결 ═════════ */
async function fwStart(){
  if(!K || !K.isHost) return;
  const S0 = K.S();
  if(!S0 || !(S0.phase === 'lobby' || S0.phase === 'result') || !K.canStart()) return;
  const seats = K.seatList(), n = Math.max(2, Math.min(4, seats.length));
  const o = K.opts(), map = n <= 2 ? 'm1' : 'm2';
  const rules = RULE.NET | RULE.BUILD | (o.rules === 'basic' ? 0 : (RULE.KESSLER | RULE.DICE));
  const seed = rand31();
  const st = Z.newGame({ map, rules, seats: BLOCS.slice(0, n).map(b => ({ bloc: b })), seed, rounds: Z.MAPS[map].rounds, free: true });
  const tm = +o.tm || 0, gid = rid();
  HS = { gid, seed, rngf: Z.rng(seed), pend: {}, miss: {}, pids: [], nextAt: nowMs() + 1400, resolving: false, finishAt: 0 };
  const game = { gid, st: pubOf(st), sub: [], dl: tm ? nowMs() + tm * 1000 + 3000 : 0, tm, rules: o.rules === 'basic' ? 'basic' : 'full', n: 0, over: false };
  for(let i = 0; i < st.n; i++) game.sub.push(0);
  await K.startGame(game);
}

function seatFlags(S, st){
  const f = [];
  for(let i = 0; i < st.n; i++){
    const si = K.seatInfo(i, S) || {};
    if(!st.S[i].a){ f.push(1); continue; }
    if(HS.pids[i] !== si.p){ HS.pids[i] = si.p; delete HS.pend[i]; HS.miss[i] = 0; }
    f.push(si.bot ? 2 : HS.pend[i] ? 1 : (si.botDrive || (HS.miss[i] | 0) >= 2) ? 2 : 0);
  }
  return f;
}
function pushFlags(S){
  const g = S.game; if(!g || !HS) return;
  const f = seatFlags(S, g.st);
  if(JSON.stringify(f) !== JSON.stringify(g.sub)) K.commit(gm => { gm.sub = f; });
}
async function fwIntent(from, a, x, seat){
  if(a !== 'fw') return { reject: 'unknown' };
  let S = K.S();
  if(!S || S.phase !== 'playing' || !S.game || !S.game.st) return { reject: 'phase' };
  let g = S.game;
  if(!HS || HS.gid !== g.gid) initHS(g, S);
  if(Z.over(g.st)) return { reject: 'over' };
  if(seat == null || seat < 0) return { reject: 'seat' };      /* 신원 = 커널이 서명으로 확인한 좌석 */
  if(!x || x.r !== g.st.r) return { reject: 'stale' };
  if(!g.st.S[seat] || !g.st.S[seat].a) return { reject: 'dead' };
  let o = x.o;
  if(x.s){                                                       /* 게스트가 봉인해 보낸 명령 — 풀고, 보낸 사람·라운드가 맞는지 본다 */
    try{
      const d = await openFrom(x.s);
      if(!d || d.p !== from.p || d.r !== x.r) return { reject: 'seal' };
      o = d.o;
    }catch(_){ return { reject: 'seal' }; }
    S = K.S(); g = S && S.game;                                  /* 푸는 동안 판이 넘어갔을 수 있다 */
    if(!g || !g.st || S.phase !== 'playing' || !HS || HS.gid !== g.gid || g.st.r !== x.r || Z.over(g.st)) return { reject: 'stale' };
  }
  HS.pend[seat] = Z.valid(g.st, seat, Array.isArray(o) ? o : []);
  HS.miss[seat] = 0;
  pushFlags(S);
}
function initHS(g, S){
  const seed = rand31(), t = nowMs();
  HS = { gid: g.gid, seed, rngf: Z.rng(seed), pend: {}, miss: {}, pids: [], nextAt: t + 700, resolving: false, finishAt: 0 };
  /* 방장이 바뀌었다 — 대기 명령은 사라졌으니 깃발을 내리고(이미 낸 기기가 다시 보낸다) 마감을 조금 늘린다 */
  if(g.dl > 0 && g.dl - t < 7000) K.commit(gm => { gm.dl = t + 7000; });
  pushFlags(S);
}
function botOrders(st, i){ try{ return Z.bot(2)(st, i, HS.rngf) || []; }catch(e){ console.error(e); return []; } }
function animMs(st){
  const last = st.L && st.L[st.L.length - 1], ev = last ? last[1] : [];
  let nx = 0; ev.forEach(e => { if(e[0] === 'x') nx++; });
  return Math.min(7000, 1900 + 800 * nx);
}
function hostResolve(S){
  const g = S.game, st = g.st;
  if(HS.resolving) return; HS.resolving = true;
  try{
    const by = [];
    for(let i = 0; i < st.n; i++){
      if(!st.S[i].a){ by.push([]); continue; }
      const si = K.seatInfo(i, S) || {};
      let o;
      if(si.bot) o = botOrders(st, i);
      else if(HS.pend[i]){ o = HS.pend[i]; HS.miss[i] = 0; }
      else if(si.botDrive || (HS.miss[i] | 0) >= 2) o = botOrders(st, i);
      else { o = []; HS.miss[i] = (HS.miss[i] | 0) + 1; }
      by.push(o);
    }
    const st2 = pubOf(Z.resolve(st, by, HS.rngf));
    HS.pend = {};
    const over = Z.over(st2), anim = animMs(st2);
    HS.nextAt = nowMs() + 900;
    HS.animEnd = anim + 1200;
    const f = seatFlags(S, st2);
    K.commit(gm => {
      gm.st = st2; gm.sub = f; gm.n = (gm.n | 0) + 1; gm.over = over;
      gm.dl = (over || !gm.tm) ? 0 : nowMs() + anim + gm.tm * 1000;
    });
    if(over) HS.finishAt = nowMs() + HS.animEnd;
  } finally { HS.resolving = false; }
}
function hostTick(S){
  const g = S.game;
  if(S.phase !== 'playing' || !g || !g.st) return;
  if(!HS || HS.gid !== g.gid) initHS(g, S);
  const t = nowMs();
  if(Z.over(g.st)){
    if(!HS.finishAt) HS.finishAt = t + (HS.animEnd || 1500);
    if(t >= HS.finishAt){
      HS.finishAt = Infinity;
      const w = Z.winner(g.st);
      K.finish({ win: w ? w.seat : -1, why: w ? w.why : '' });
    }
    return;
  }
  pushFlags(S);
  if(HS.resolving || t < HS.nextAt) return;
  const flags = seatFlags(S, g.st);
  const waiting = flags.some((f, i) => f === 0 && g.st.S[i].a);
  if(!waiting || (g.dl > 0 && K.room.clock() >= g.dl)) hostResolve(S);
}

/* ═════════ 내 명령 보내기 ═════════ */
function dropMine(){ MINE = null; restore = false; try{ root.sessionStorage.removeItem(MKEY); }catch(_){} }   /* 다시 하기·방 나감 — 옛 판의 명령을 들고 가지 않는다 */
function saveMine(){ try{ root.sessionStorage.setItem(MKEY, JSON.stringify(MINE)); }catch(_){} }
function loadMine(){ try{ return JSON.parse(root.sessionStorage.getItem(MKEY) || 'null'); }catch(_){ return null; } }
/* 명령 봉인(ECIES, 코어와 같은 방식: 임시 ECDH → HKDF(salt=방 코드) → AES-GCM). 코어 내부(방 코드·방장 DH 공개키·방장 개인키)를 읽는다 */
const SUB = root.crypto && root.crypto.subtle, ECD = { name: 'ECDH', namedCurve: 'P-256' }, ENC = new TextEncoder(), DEC = new TextDecoder();
function b64(u8){ let s = ''; for(let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function ub64(s){ s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while(s.length % 4) s += '='; const b = atob(s), o = new Uint8Array(b.length); for(let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; }
async function seKey(bits, code){
  const ikm = await SUB.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return SUB.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: ENC.encode(String(code)), info: ENC.encode('lpr2-ecies|fw-orders') }, ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function sealTo(dhPub, code, obj){
  const eph = await SUB.generateKey(ECD, true, ['deriveBits']);
  const pub = await SUB.importKey('raw', ub64(dhPub), ECD, false, []);
  const key = await seKey(await SUB.deriveBits({ name: 'ECDH', public: pub }, eph.privateKey, 256), code);
  const iv = root.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await SUB.encrypt({ name: 'AES-GCM', iv }, key, ENC.encode(JSON.stringify(obj))));
  return { epk: b64(new Uint8Array(await SUB.exportKey('raw', eph.publicKey))), iv: b64(iv), ct: b64(ct) };
}
async function openFrom(blob){
  const room = K.room, dk = room && room._H && room._H.dk;
  if(!dk || !blob || typeof blob.epk !== 'string' || typeof blob.ct !== 'string') throw new Error('seal');
  const pub = await SUB.importKey('raw', ub64(blob.epk), ECD, false, []);
  const key = await seKey(await SUB.deriveBits({ name: 'ECDH', public: pub }, dk, 256), room.code);
  return JSON.parse(DEC.decode(await SUB.decrypt({ name: 'AES-GCM', iv: ub64(blob.iv) }, key, ub64(blob.ct))));
}
async function pack(m){
  const room = K.room;
  if(room.isHost || !room._hostDh || !SUB) return { r: m.r, o: m.o };          /* 방장 자신은 네트워크를 타지 않는다 · 봉인 수단이 없으면 옛 방식 */
  return { r: m.r, s: await sealTo(room._hostDh, room.code, { r: m.r, p: room.me.pid, o: m.o }) };
}
function send(){
  if(!K || !K.room || !MINE) return;
  MINE.at = nowMs();
  const m = MINE;
  pack(m).then(x => K.room.intent('fw', x)).then(r => { if(r && r.ok && MINE === m) m.ack = true; }).catch(() => {});
}
function onSubmit(wire){
  const S = K && K.S(); if(!S || !S.game) return;
  MINE = { gid: S.game.gid, r: S.game.st.r, o: wire, at: 0, ack: false };
  saveMine(); send();
}

/* ═════════ 화면 ═════════ */
function seatName(S, i){ const si = K.seatInfo(i, S); return si ? (si.bot ? T('fw.bot') + ' ' + 'ABCD'.charAt(i % 4) : si.n) : ''; }
function teardown(){
  if(endLayer){ try{ endLayer.close(); }catch(_){} endLayer = null; }
  if(V){ try{ V.destroy(); }catch(_){} V = null; }
  if(layer){ try{ layer.close(); }catch(_){} layer = null; ui.immersive(false); }
  VG = null; VS = -9; QST = null; endFor = null; lastLock = null;
}
let lastLock = null;
function ensureView(g, my){
  if(V && (VG !== g.gid || VS !== my)){ if(VG !== g.gid || (MINE && MINE.gid !== g.gid)) dropMine(); teardown(); }
  if(V) return;
  layer = ui.screen({ cls: 'szf-wr-room', dismiss: false, onBack: () => askLeave() });
  ui.chrome(false); ui.immersive(true);
  V = new War.View(layer.body, { seat: my == null ? -1 : my, tutorial: false, revise: my != null, onSubmit, onLeave: () => askLeave() });
  VG = g.gid; VS = my; QST = null; lastLock = null;
  const mm = loadMine();
  if(mm && mm.gid === g.gid){ MINE = mm; restore = true; }
}
let leaveAsking = false;   // '나갈까요?' 가 떠 있는 동안의 뒤로가기는 질문을 또 쌓지 않는다
async function askLeave(){
  if(!K || !K.room || leaveAsking) return;
  leaveAsking = true;
  try{ await K.leave(); }catch(e){ console.error(e); }
  finally{ leaveAsking = false; }
}
function onLeave(){
  teardown(); dropMine(); HS = null;
  showHome(true);
  toast(T('fw.left'));
}
function render(S){
  showHome(false);
  const g = S.game;
  if(S.phase === 'lobby' || !g || !g.st){ const had = !!V; teardown(); if(had) dropMine(); return; }   /* 판이 있다가 대기실로 — 새로고침 직후의 빈 상태에서는 지우지 않는다(복원용) */
  const my = K.seat();
  ensureView(g, my == null ? null : my);
  apply(g, S, my == null ? null : my);
}
function apply(g, S, my){
  const st = g.st, q = QST;
  let p = null;
  if(!q || q.map !== st.map || q.n !== st.n){ QST = st; p = V.setState(st); }
  else if(st.r === q.r + 1){ QST = st; p = V.setState(st, { animate: true }); }
  else if(st.r !== q.r){ QST = st; p = V.setState(st); }
  if(p) p.then(() => afterState());
  paintMarks(g, S, my);
}
function paintMarks(g, S, my){
  const st = g.st, list = [];
  for(let i = 0; i < st.n; i++){
    const si = K.seatInfo(i, S) || {};
    let s = g.sub[i] | 0;
    if(i === my && V.isSent() && s === 0) s = 1;
    list.push({ name: seatName(S, i), st: s, me: i === my, off: !!si.off && !si.bot });
  }
  V.setRoster(list);
  let key;
  if(my == null) key = 'w';
  else if(!st.S[my] || !st.S[my].a) key = 'd';
  else if(Z.over(st)) key = 'o';
  else key = '';
  if(key !== lastLock){
    lastLock = key;
    if(key === 'w') V.lock(true, T('wr.watching'), true); else if(key === 'd') V.lock(true, T('wr.out')); else if(key === 'o') V.lock(true, ''); else V.lock(false);
  }
}
function afterState(){
  const S = K && K.S(); if(!S || !S.game || !V) return;
  const g = S.game, my = K.seat();
  paintMarks(g, S, my);          /* 연출이 끝나 View 의 '제출됨'이 풀렸다 — 칩(내 자리)을 다시 그린다. 안 그리면 새 라운드 내내 내 칩에 ✓ 가 남는다 */
  if(restore){
    restore = false;
    if(MINE && MINE.gid === g.gid && MINE.r === g.st.r && my != null){ V.setOrders(MINE.o, true); if(g.sub[my] !== 1) send(); }
  }
  if(Z.over(g.st)) showEnd(g, S, my);
}
function showEnd(g, S, my){
  if(endFor === g.gid) return;
  endFor = g.gid;
  const st = g.st, rk = War.rankSeats(st), B = SZF.data.BLOCS, wb = st.S[rk.win].b, player = my != null;
  const ranking = rk.order.map(s => ({ seat: s, bloc: st.S[s].b, name: seatName(S, s), hubs: rk.sc[s].hubs, me: s === my, out: !st.S[s].a }));
  endLayer = ui.screen({ cls: 'szf-wr-endlayer', dismiss: false, onBack: () => askLeave() });
  const closeEnd = () => { if(endLayer){ try{ endLayer.close(); }catch(_){} endLayer = null; } };
  const sp = War && SZF._spokesOf ? SZF._spokesOf(st, rk, my, !player, i => { const si = K.seatInfo(i, S); return !!(si && !si.bot); }) : { line: Lx(B[wb] && B[wb].say && B[wb].say.win), face: null };
  V.showEnd({
    face: sp.face,
    host: endLayer.body, won: player ? rk.win === my : true, rank: player ? rk.order.indexOf(my) + 1 : 0,
    title: player ? null : T('fw.wins', { n: Lx(B[wb] && B[wb].name) }),
    ranking, winnerBloc: wb, why: rk.why, line: sp.line, stars: null, reward: 0,
    noAgain: !K.isHost, note: K.isHost ? '' : T('fw.hostAgain'),
    onAgain: () => { closeEnd(); K.rematch(); },
    onExit: () => { K.leave(!K.isHost); }
  });
}

/* 0.3초 박자: 타이머 표시 · 안 올라간 깃발이면 다시 보내기 · (방장) 진행 */
function tick(){
  if(!K || !K.room) return;
  const S = K.S(); if(!S) return;
  if(!K.isHost) HS = null;
  else if(S.game) { try{ hostTick(S); }catch(e){ console.error(e); } }
  const g = S.game; if(!V || !g || !g.st) return;
  if(g.dl > 0 && !Z.over(g.st) && !V.busy) V.setTimer(Math.min(Math.max((g.dl - K.room.clock()) / 1000, 0), g.tm || 99));
  else V.setTimer(null);
  const my = K.seat();
  if(my != null && MINE && MINE.gid === g.gid && MINE.r === g.st.r && g.sub[my] !== 1 && nowMs() - MINE.at > 2500 && !Z.over(g.st)) send();
}
setInterval(tick, 300);

/* ═════════ 첫 화면 ═════════ */
let home = null;
function showHome(on){ if(home) home.hidden = !on; }
function buildHome(){
  const orb = h('div', { class: 'fw-orb' });
  BLOCS.forEach(b => orb.append(h('span', { html: SZF.emblem(b, 30) })));
  const code = h('input', { class: 'fw-in', maxlength: 8, placeholder: T('fw.code'), autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', inputmode: 'text', 'aria-label': T('fw.code') });
  const go = h('button', { class: 'szf-btn', text: T('fw.join') });
  const mk = h('button', { class: 'szf-btn pri big fw-mk', text: T('fw.create') });
  press(mk, () => createRoom(mk));
  const joinNow = () => {
    const c = (code.value || '').trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
    if(c.length < 4){ code.focus(); return; }
    v2Ready().then(() => root.LpRooms.resolve(c)).then(r => { if(r && r.url && r.kind !== 'none'){ location.href = r.url; return; } toast(T('fw.nf')); }).catch(() => toast(T('fw.err')));
  };
  press(go, joinNow);
  code.addEventListener('keydown', e => { if(e.key === 'Enter') joinNow(); });
  home = h('div', { class: 'fw-home' },
    h('div', { class: 'fw-card szf-glass' },
      orb,
      h('h1', { class: 'szf-ttl fw-t', text: T('fw.title') }),
      h('p', { class: 'szf-dim fw-s', text: T('fw.sub') }),
      mk,
      h('div', { class: 'fw-join' }, code, go),
      h('a', { class: 'fw-back', href: '/games/frontier/', text: '← ' + T('fw.back') })));
  return home;
}
async function createRoom(btn){
  if(btn.dataset.busy) return; btn.dataset.busy = '1';
  try{ await v2Ready(); await K.create({}); }catch(e){ console.error(e); toast(T('fw.err')); }
  finally{ delete btn.dataset.busy; }
}

function boot(){
  ui.mount(); ui.chrome(false);
  const view = ui.hosts.view; view.hidden = false;
  view.style.padding = '0';
  view.append(buildHome());
  ui.bootDone();
  root.__lprBoot = root.__lprBoot || 'turn';
  v2Ready().then(k => k.boot()).then(() => {
    /* 정거장의 '대전 신청' 이 보낸다(?make=1): 이미 들어간 방이 없으면 방을 바로 만든다 — 주소는 깨끗이 */
    if(/[?&]make=1\b/.test(location.search)){
      try{ history.replaceState(history.state, '', location.pathname); }catch(_){}
      /* 정거장의 '방 만들러 가기'를 누른 직후(30초 안, 같은 탭 sessionStorage)에만 자동으로 만든다 — 남이 준 ?make=1 링크는 방을 만들지 못한다 */
      let okMake = false;
      try{ const t = +sessionStorage.getItem('szf_make_ok') || 0; sessionStorage.removeItem('szf_make_ok'); okMake = t > 0 && Date.now() - t < 30000; }catch(_){}
      if(okMake && !(K && K.room)) createRoom(D.createElement('button'));
    }
  }).catch(() => {});
  SZF.on && SZF.on('lang', () => { if(home){ home.remove(); view.append(buildHome()); home.hidden = !!(K && K.room); } });
}
if(D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();

/* 시험·검수용 손잡이 */
root.__fw = {
  get K(){ return K; }, get V(){ return V; }, get HS(){ return HS; }, get MINE(){ return MINE; },
  v2Ready, create(){ return v2Ready().then(() => K.create({})); }, start: fwStart,
  submit(wire){ if(!V) return false; V.setOrders(wire || [], false); V.confirm(); return true; },
  state(){
    const S = K && K.S(), g = S && S.game, st = g && g.st;
    const vs = V && V.getState();
    return {
      phase: S && S.phase, host: !!(K && K.isHost), my: K ? K.seat() : null, gid: g && g.gid,
      r: st && st.r, n: st && st.n, R: st && st.R, map: st && st.map, over: !!(g && g.over), sub: g && g.sub, dl: g && g.dl, tm: g && g.tm,
      pub: st ? fnv(JSON.stringify(st)) : null, view: vs ? fnv(JSON.stringify(vs)) : null, vr: vs ? vs.r : null,
      busy: !!(V && V.busy), sent: !!(V && V.isSent()), end: !!endLayer, hasView: !!V,
      bots: st ? st.S.map((_, i) => { const si = K.seatInfo(i); return si ? !!si.bot : false; }) : null,
      rank: st ? War.rankSeats(st).order.join(',') : null,
      timer: V ? (V.tm && !V.tm.hidden ? V.tm.textContent : null) : null
    };
  }
};
})();
