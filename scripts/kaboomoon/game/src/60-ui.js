/* Kaboomoon 화면 — 첫 화면 · 점수줄 · 안내 · 결과 · 계급. 판은 40-match, 방은 70-net 이 맡는다. */
(function () {
'use strict';
const R = window.KBR, B = window.KBS, G = window.KBV, M = window.KBM, V = G.V, Snd = B.snd, T = window.KBT, t = T.t, $ = s => document.querySelector(s), GID = 'kaboomoon', HZ = R.HZ;
const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } }, put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
const save = Object.assign({ sp: Math.random() * 4 | 0, col: Math.random() * 8 | 0, team: 0, n: 4, plays: 0 }, get('kbm_v2', {})), keep = () => put('kbm_v2', save);
const Rank = window.LPRANK, UI = { mode: 'boot', ready: false }; if (Rank && Rank.rollSeason) try { Rank.rollSeason(GID); } catch (_) {}
/* ───────────── 시험판 (주소 뒤 ?lab=1) ─────────────
   혼자 하기만. 진행방식 둘(vol 한꺼번에 쏘기 · rt 지금처럼 실시간)과 대포 둘(0 균형포 · 1 중포)을 바꿔 가며 해 본다. 달은 별 달 하나.
   계급·기록은 건드리지 않는다. 이 기기에서 방식마다 몇 판 했고 '한 판 더'를 몇 번 눌렀는지만 센다(kbm_lab).
   주소 뒤 &vb=4 처럼 박자 길이(3~8초)를 바꿔 볼 수 있다 */
const QS = (() => { try { return new URLSearchParams(location.search); } catch (_) { return null; } })();
const LAB = QS && QS.get('lab') === '1' ? Object.assign({ flow: 'vol', cl: 0, st: { vol: [0, 0], rt: [0, 0], sw: 0 } }, get('kbm_lab', {}), { vb: Math.min(8, Math.max(3, +(QS.get('vb') || 5) || 5)), shown: '' }) : null, labKeep = () => put('kbm_lab', { flow: LAB.flow, cl: LAB.cl, st: LAB.st, hop: LAB.hop ? 1 : 0 }), playsNow = () => save.plays + (LAB ? (+LAB.st.vol[0] || 0) + (+LAB.st.rt[0] || 0) : 0);      /* playsNow: 처음 온 사람 도움을 정하는 판수 — 시험판에서 끝낸 판은 여기서만 센다(본판 기록은 그대로) */
if (LAB) { if (LAB.flow !== 'rt') LAB.flow = 'vol'; LAB.cl = LAB.cl ? 1 : 0; if (!LAB.st || typeof LAB.st !== 'object') LAB.st = { sw: 0 }; for (const k of ['vol', 'rt']) if (!Array.isArray(LAB.st[k])) LAB.st[k] = [0, 0]; }
function labCfg(cfg) { cfg.lab = 1; cfg.one = 1; cfg.order = ['star']; if (LAB.flow === 'vol') cfg.vb = LAB.vb; cfg.seats.forEach(s => { s.cl = s.bot ? (s.bi + (cfg.seed & 1)) % 2 : LAB.cl; }); return cfg; }
UI.lab = LAB;
const SND = '<path d="M4 9.5v5h3.6L12.5 19V5L7.6 9.5z" fill="currentColor" stroke="none"/>', svg = p => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const myNick = () => { try { const p = JSON.parse(localStorage.getItem('lp_profile') || 'null'); return (p && p.nick) || localStorage.getItem('luckyplz_nick') || ''; } catch (_) { return ''; } };
const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const seed32 = () => (Math.random() * 4294967296) >>> 0;

const face = G.face, icon = G.icon, hexOf = i => G.COL[i % 12];

/* ───────────── 판 만들기 ───────────── */
const myRating = () => { try { return Math.max(300, Rank.get(GID).rating); } catch (_) { return 600; } };
/* 로봇 솜씨는 내 계급을 따라온다 */
function botLv(r, rnd) { const x = r + (rnd() - 0.5) * 340; return x < 520 ? 0 : x < 690 ? 1 : x < 840 ? 2 : 3; }
UI.buildCfg = function (people, o) {        /* people = [{key,name,sp,team,rate}] 앞에서부터 앉는다. 나머지는 로봇 */
  const rnd = R.rng(o.seed), n = Math.max(people.length, o.n), team = !!o.team, base = people.reduce((a, p) => a + (p.rate || 600), 0) / Math.max(1, people.length) - (o.easy ? 220 : 0), names = shuffle(T.names(), rnd), bots = [];
  const seen = [0, 0, 0, 0]; for (const p of people) seen[p.sp || 0]++;
  for (let i = people.length; i < n; i++) { let sp = 0, low = 1e9; for (let k = 0; k < 4; k++) { const v = seen[k] + rnd() * 0.9; if (v < low) { low = v; sp = k; } } seen[sp]++; bots.push({ key: '', name: '', nm: Math.floor(rnd() * 1e6), sp, bot: 1, lv: botLv(base, rnd) }); }      /* 로봇은 덜 나온 모양으로 */
  let list; if (team) { const A = [], C = []; for (const p of people) { const want = p.team === 1 ? C : p.team === 0 ? A : A.length <= C.length ? A : C; (want.length < Math.ceil(n / 2) ? want : want === A ? C : A).push(p); } for (const b of bots) (A.length <= C.length ? A : C).push(b); const a = shuffle(A, rnd), c = shuffle(C, rnd); list = []; for (let i = 0; i < Math.max(a.length, c.length); i++) { if (a[i]) list.push(Object.assign({}, a[i], { team: 0 })); if (c[i]) list.push(Object.assign({}, c[i], { team: 1 })); } } else list = shuffle(people.concat(bots), rnd).map(p => Object.assign({}, p, { team: -1 }));
  let bi = 0; const used = new Set(), cols = list.map(p => { if (!p.bot && p.col != null && !used.has(p.col)) { used.add(p.col); return p.col; } return -1; }), rest = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(c => !used.has(c)), rnd).sort((a, b) => (a > 7) - (b > 7)), all = shuffle(R.MK, rnd), last = ['iron', 'star', 'heart'][Math.floor(rnd() * 3)], mid = all.filter(m => m !== last && !(o.easy && m === 'full')), order = o.dur > 999 ? all : [o.easy ? 'full' : mid[0], mid[1], last];      /* 마지막은 포탄이 빨리 떨어지는 달 — 막판이 가장 붐빈다 */
  return { v: 3, tune: people.length === 1 ? list.findIndex(p => !p.bot) : -1, seed: o.seed, dur: o.dur || 100, wait: o.wait || 5, order, seats: list.map((p, i) => ({ col: cols[i] < 0 ? rest.shift() : cols[i], key: p.key || '', name: p.bot ? '' : p.name, bi: p.bot ? bi++ : -1, sp: p.sp || 0, team: p.team, bot: p.bot ? 1 : 0, lv: p.lv || 0, rate: p.rate || 0, rk: p.rk || undefined, nw: p.nw ? 1 : undefined })) };
};
const full = c => c;
UI.full = full; UI.namesOf = c => { const b = shuffle(T.names(), R.rng(c.seed)); return c.seats.map(s => s.name || b[Math.max(0, s.bi) % b.length]); };

/* ───────────── 첫 화면 ───────────── */
let clock = null, cur = null;
function demo() {            /* 첫 화면 뒤에서는 로봇끼리 놀고 있다 */
  const cfg = Object.assign(full(UI.buildCfg([], { n: 6, seed: seed32(), dur: 9999, team: 0 })), { demo: 1 }); if (LAB) { labCfg(cfg); LAB.shown = LAB.flow; } const auth = new R.Auth(cfg, seed32()), t0 = performance.now(); Snd.S.demo = true; cur = null; cards(null);
  M.start({ cfg, seat: -1, names: cfg.seats.map(() => ''), lang: T.lang, auth, top: 0, now: () => performance.now() - t0, hooks: {} }); layout();
}
function home() {
  UI.mode = 'home'; clock = null; V.star = -1; show('home'); demo(); paintHome(); Snd.bgm('home'); document.documentElement.classList.remove('kb-play'); document.documentElement.classList.add('kb-home');
}
UI.home = home;
function show(m) { $('#home').hidden = m !== 'home'; $('#hud').hidden = m !== 'play'; $('#end').hidden = m !== 'end'; $('#pause').hidden = $('#best').hidden = $('#gap').hidden = true; if (m !== 'play') { $('#item').hidden = $('#tip').hidden = $('#two').hidden = $('#emo').hidden = $('#bView').hidden = true; cards(null); $('#mine').textContent = ''; } }
/* 대기실(방 화면이 덮는다)과 '판 사이에 들어온 사람' */
UI.lobby = function () { UI.mode = 'lobby'; clock = null; cur = null; V.star = -1; show(''); M.stop(); Snd.bgm(''); document.documentElement.classList.remove('kb-play', 'kb-home'); if (window.LPUP) LPUP.close(); };
UI.wait = function () { UI.mode = 'wait'; clock = null; show(''); demo(); document.documentElement.classList.remove('kb-play', 'kb-home'); UI.toast(t('waitHost'), 6000); };
const FACE = {}; UI.faceURL = function (i) { if (!FACE[i]) { const c = document.createElement('canvas'); c.width = c.height = 72; face(c, i, [6, 7, 2, 3][i], 'h'); try { FACE[i] = c.toDataURL('image/webp', 0.85); } catch (_) {} } return FACE[i] || ''; };
/* 판 도중에 자리 주인이 바뀌었다(나간 사람 → 로봇, 로봇 → 새로 온 사람) */
UI.reseat = function (i, s, me) {
  if (!cur || !M.m) return; cur.cfg.seats[i] = s; const nm = s.name || UI.namesOf(cur.cfg)[i]; cur.names[i] = nm; G.reseat(i, s, nm); const c = chips[i]; if (c) face(c.d.firstChild, s.sp, colOf(s, i));
  if (me && cur.seat !== i) { const sat = cur.seat >= 0; cur.seat = i; if (!sat) { try { if (window.LpStat && LpStat.ev) LpStat.ev('game_start', { game: GID }); } catch (_) {} } cur.noRank = M.m.view.k > M.m.view.end * 0.4; V.me = i; M.setSeat(i); chips.forEach((q, j) => q.d.classList.toggle('me', j === i)); $('#emo').hidden = false; hint = { f: 0, h: 0, t: 0 }; Snd.play('go', 0.8); UI.toast(t('inNow')); }
};
const colOf = (s, i) => (s.team >= 0 ? s.team : (s.col == null ? i : s.col) % 12);
/* 카드에 가리지 않는 자리에 달을 둔다 */
function layout() {
  const w = innerWidth, h = innerHeight; if (UI.mode === 'home' || UI.mode === 'end') { const c = $(UI.mode === 'home' ? '#card' : '#end .kb-c').getBoundingClientRect(); if (w > h) { const left = UI.mode === 'home' ? 0 : 0; V.top = UI.mode === 'home' ? $('#home h1').getBoundingClientRect().bottom - 6 : 0; V.bot = 0; V.padR = Math.max(0, w - c.left) - left; } else { V.top = UI.mode === 'home' ? $('#home h1').getBoundingClientRect().bottom - 10 : 34; V.bot = h - c.top - 6; V.padR = 0; } } else { V.bot = V.padR = 0; V.top = UI.mode === 'play' ? (w > h ? (h > 480 ? 56 : 34) : $('#hud').getBoundingClientRect().bottom + 4) : UI.mode === 'wait' ? 60 : 0; }
  G.resize();
}
UI.layout = layout;
/* 시험판 첫 화면: 대포 둘 · 색 · 방식 둘 · 사람 수 */
function paintLab() {
  const who = $('#who'); if (who.dataset.lab !== '1') { who.dataset.lab = '1'; who.classList.add('lab'); who.textContent = ''; for (let i = 0; i < 2; i++) { const b = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('span'); b.type = 'button'; c.width = c.height = 192; s.innerHTML = '<b></b><small class="p"></small><small class="m"></small>'; b.append(c, s); b.onclick = () => { LAB.cl = i; labKeep(); Snd.wake(); Snd.syn('item', 0.5); paintHome(); }; who.append(b); } }
  paintDots(); [...who.children].forEach((b, i) => { b.setAttribute('aria-pressed', LAB.cl === i); face(b.firstChild, save.sp, save.col, LAB.cl === i ? 'h' : 'n', i); const v = LAB.flow === 'vol', q = b.lastChild.children; q[0].textContent = t('cl' + i); q[1].textContent = t(i ? 'cl1p' : v ? 'cl0pv' : 'cl0p'); q[2].textContent = t(i ? (v ? 'cl1mv' : 'cl1m') : 'cl0m'); });      /* 좋은 점 한 줄 · 약한 점 한 줄 */
  let note = $('#labNote'); if (!note) { note = document.createElement('div'); note.id = 'labNote'; note.className = 'kb-labnote'; note.innerHTML = '<span class="p"></span><span class="m"></span>'; who.after(note); } { const q = who.children[LAB.cl].lastChild.children; note.children[0].textContent = q[1].textContent; note.children[1].textContent = q[2].textContent; }      /* 눕힌 폰: 단추에는 이름만, 고른 대포의 두 줄은 여기 */
  seg('#segT', [['vol', t('fVol')], ['rt', t('fRt')]], LAB.flow, v => { LAB.flow = v; labKeep(); }); seg('#segN', [4, 8, 12].map(n => [n, String(n), t('n', n)]), save.n, v => { save.n = v; });
  $('#badge').textContent = t('labBadge'); $('#badge').className = 'kb-top new'; $('#bGo span').textContent = UI.ready ? t('go') : t('load'); $('#bGo').disabled = !UI.ready; $('#bRoom').hidden = true; $('#logo').textContent = t('name'); $('#say').textContent = LAB.flow === 'vol' ? t('labSayV', LAB.vb) : t('labSayR');
  labFit(); labHelp(); if (UI.mode === 'home' && LAB.shown !== LAB.flow) demo();      /* 뒤에서 도는 구경판도 고른 방식으로 */
}
function labHelp() { const vol = LAB.flow === 'vol', A = k => T.all(k), tt = A('hpT'), a = A(vol ? 'hp1v' : 'hp1r'), b = A(vol ? 'hp2v' : 'hp2r'), c = A('hp3'), d = A('hp4'), e = A('hp5'), o = {}; for (const l in tt) if (tt[l]) o[l] = { t: tt[l], l: [String(a[l]).replace('{0}', LAB.vb), b[l], c[l], d[l], e[l]] }; window.LP_HELP_TEXT = Object.assign(window.LP_HELP_TEXT || {}, { [GID]: o }); }
function labFit() { for (const b of document.querySelectorAll('#who.lab b')) { b.style.fontSize = ''; let s = parseFloat(getComputedStyle(b).fontSize) || 17; while (b.scrollWidth > b.clientWidth + 0.5 && s > 11) { s -= 0.5; b.style.fontSize = s + 'px'; } } }      /* 시험판: 대포 이름이 칸보다 길면 글자를 줄인다 */
function paintDots() {
  const dots = $('#dots'); if (!dots.children.length) for (let i = 0; i < 8; i++) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', t('color') + ' ' + (i + 1)); b.style.setProperty('--c', hexOf(i)); b.onclick = () => { save.col = i; keep(); Snd.wake(); Snd.syn('chime', 0.8, [0, 3, 5, 7, 10, 12, 15, 17][i]); paintHome(); }; dots.append(b); } [...dots.children].forEach((b, i) => b.setAttribute('aria-pressed', save.col === i)); $('#card').style.setProperty('--c', hexOf(save.col));
}
function paintHome() {
  if (LAB) return paintLab();
  const who = $('#who'); if (!who.children.length) for (let i = 0; i < G.SHAPES; i++) { const b = document.createElement('button'), c = document.createElement('canvas'); b.type = 'button'; b.setAttribute('aria-label', t('hull') + ' ' + (i + 1)); c.width = c.height = 168; b.append(c); b.onclick = () => { save.sp = i; keep(); Snd.wake(); Snd.syn('item', 0.5); paintHome(); }; who.append(b); }
  paintDots();
  [...who.children].forEach((b, i) => { b.setAttribute('aria-pressed', save.sp === i); face(b.firstChild, i, save.col, save.sp === i ? 'h' : 'n'); });
  seg('#segT', [[0, t('solo')], [1, t('team')]], save.team, v => { save.team = v; }); seg('#segN', [4, 8, 12].map(n => [n, String(n), t('n', n)]), save.n, v => { save.n = v; });
  const rg = Rank && Rank.get(GID); if (rg && rg.placed) $('#badge').innerHTML = Rank.html(GID); else { $('#badge').textContent = window._t('One round for your first rank'); }  $('#badge').className = 'kb-top' + (rg && rg.placed ? '' : ' new'); $('#bGo span').textContent = UI.ready ? t('go') : t('load'); $('#bGo').disabled = !UI.ready; $('#bRoom span').textContent = t('room'); $('#logo').textContent = t('name'); $('#say').textContent = t('say');
}
function seg(sel, list, val, set) { const el = $(sel); el.textContent = ''; for (const [v, s, al] of list) { const b = document.createElement('button'); b.type = 'button'; b.textContent = s; if (al) b.setAttribute('aria-label', al); b.setAttribute('aria-pressed', v === val); b.onclick = () => { set(v); keep(); Snd.wake(); Snd.play('tick2', 0.8); paintHome(); }; el.append(b); } }

/* ───────────── 혼자 하기 ───────────── */
function solo() {
  if (!UI.ready) return; Snd.wake(); const cfg = UI.buildCfg([{ key: 'me', name: myNick() || t('me'), sp: save.sp, col: save.col, rate: myRating(), nw: playsNow() < 1 ? 2 : playsNow() < 2 ? 1 : 0 }], { wait: 9, n: save.n, seed: seed32(), team: LAB ? 0 : save.team, easy: playsNow() < 2 }); if (LAB) labCfg(cfg);
  clock = { t0: performance.now() + 3400, off: 0 }; const auth = new R.Auth(full(cfg), cfg.seed ^ 0x5bd1e995);
  play({ cfg, seat: cfg.seats.findIndex(s => s.key === 'me'), auth, now: () => (clock ? (clock.off || performance.now()) - clock.t0 : 0), delay: 3, solo: true, noRank: !!LAB, lab: LAB ? { flow: LAB.flow, cl: LAB.cl } : null });
}
UI.solo = solo;

/* ───────────── 경기 ───────────── */
let chips = [], hot = -1, hint = null, itemK = '', endT = 0;
function play(o) {
  UI.mode = 'play'; cur = o; Snd.S.demo = false; V.star = -1; show('play'); document.documentElement.classList.add('kb-play'); document.documentElement.classList.remove('kb-home'); clearTimeout(endT); if (window.LPUP) LPUP.close();
  const cfg = full(o.cfg), names = UI.namesOf(o.cfg); if (o.seat >= 0 && !o.lab) save.plays++; keep(); o.names = names; buildChips(o); layout(); hot = -1; itemK = ''; $('#item').hidden = true; $('#time').className = 'mid' + (cfg.vb ? ' vol' : ''); $('#hud').style.visibility = ''; hint = null; $('#tip').hidden = true; Snd.layer(0);
  M.start(Object.assign({}, o, { cfg, names, lang: T.lang, top: V.top, hooks: { tick: hudTick, count, over: w => over(w, o), fired: () => { if (hint) hint.f = 1; }, hopped: () => { if (hint) hint.h = 1; }, gain() {}, item() {}, offer: (n, gold) => offered(n, gold, o), card: () => { cards(null); }, moon: () => { cards(null); $('#time').classList.toggle('x2', M.m.view.oi >= R.BREAK.length); }, view: viewSay, volley: n => { if (o.seat < 0 || UI.mode !== 'play') return; if (n <= 2) G.pop(t('labFire'), 0, 0, 0.9, 0.6, { fix: 1, css: '#ffd23f' }); if (V.aim.kb) { const u = M.m.view.units[o.seat], b = M.m.view.body(u); G.pop(t('labKb'), b[0], b[1], 0.5, 1.7, { css: '#ffd23f', up: 34, u: o.seat }); } },      /* ↑↓ 만 누르고 박자를 넘긴 사람에게: 왜 안 나갔는지 */ auth: () => { if (!o.solo && window.KBN) KBN.awake(); } } })); $('#emo').hidden = o.solo || o.seat < 0; $('#emo').classList.remove('open'); $('#bView').hidden = false; viewPaint(true);
  if (o.seat >= 0 && !o.late) { two(true); if (o.lab ? playsNow() < 3 || !LAB.hop : save.plays <= 3 || !save.hop) hint = { f: 0, h: 0, t: 0 }; }
  if (o.lab) track('lab_' + o.lab.flow + '_start', { size: o.cfg.seats.length, cannon: o.lab.cl }); else track('play_start', { mode: o.solo ? 'solo' : 'room', players: o.cfg.seats.filter(s => !s.bot).length, size: o.cfg.seats.length });
}
UI.play = play;
/* ───────────── 카드 고르기: 달이 깨져 모두 떠 있는 동안. 안 고르면 첫 장 ───────────── */
let deal = null;
function offered(n, gold, o) { Snd.layer(n * 2 + 2); if (o.seat < 0 || UI.mode !== 'play') return; const u = M.m.view.units[o.seat]; if (!u || u.gone || u.cn > n) return; const g = gold.includes(o.seat) && u.cn === n; cards({ n: u.cn, list: R.offer(M.m.view.cfg, u, u.cn, g), gold: g, sec: Math.max(1, (M.m.view.calmK + M.m.view.pickK - M.m.view.k) / HZ) }); }
function cards(d) {
  const e = $('#cards'); if (!d) { if (deal) { deal = null; e.classList.remove('in'); e.hidden = true; document.documentElement.classList.remove('kb-deal'); } return; }
  deal = d; e.style.setProperty('--sec', d.sec + 's'); const box = e.querySelector('div'); box.textContent = ''; e.classList.toggle('gold', d.gold); e.querySelector('b').textContent = t(d.gold ? 'goldCard' : 'pickOne');
  d.list.forEach((id, i) => { const b = document.createElement('button'), c = document.createElement('canvas'), n = document.createElement('strong'), s = document.createElement('small'); b.type = 'button'; c.width = c.height = 120; icon(c, id, d.gold ? G.GOLD : G.RGB[[6, 7, 3][i]]); b.style.setProperty('--c', d.gold ? '#ffd23f' : hexOf([6, 7, 3][i])); n.textContent = t('c_' + id); s.textContent = t('d_' + id); b.append(c, n, s); b.dataset.k = i + 1; b.onclick = () => { if (deal !== d || d.sent) return; d.sent = true; [...box.children].forEach(q => q.classList.toggle(q === b ? 'yes' : 'no', true)); M.pick(d.n, i); if (navigator.vibrate) try { navigator.vibrate(15); } catch (_) {} setTimeout(() => { if (deal === d) cards(null); }, 1500); }; box.append(b); });
  e.hidden = false; e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); document.documentElement.classList.add('kb-deal'); Snd.syn('offer', 0.8);
}
addEventListener('keydown', e => { if (deal && /^[1-3]$/.test(e.key) && !(e.target.closest && e.target.closest('input,textarea'))) { const b = $('#cards div').children[+e.key - 1]; if (b) b.click(); } });
let mineK = -1; function build(u) { const k = R.pack(u.md); if (k === mineK && $('#mine').childNodes.length) return; mineK = k; const e = $('#mine'); e.textContent = ''; for (const id of R.CK) if (u.md[id]) { const i = document.createElement('i'), c = document.createElement('canvas'); c.width = c.height = 64; icon(c, id, G.GOLD); i.append(c); if (u.md[id] > 1) { const b = document.createElement('b'); b.textContent = '2'; i.append(b); } e.append(i); } }
const HANDS = ['<svg viewBox="0 0 48 48"><circle cx="30" cy="15" r="7" fill="none" stroke="#4fe6ff" stroke-width="3.5" stroke-dasharray="4 4"/><path d="M26 20L14 33" stroke="#4fe6ff" stroke-width="4" stroke-linecap="round"/><circle cx="12" cy="35" r="8" fill="#fff"/></svg>', '<svg viewBox="0 0 48 48"><circle cx="13" cy="36" r="7" fill="#fff"/><path d="M13 24c2-14 18-18 26-3" fill="none" stroke="#4fe6ff" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 8"/><path d="M33 20l7 3 2-8" fill="none" stroke="#4fe6ff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>'];
function two(on) { const e = $('#two'), vol = !!(cur && cur.cfg.vb); e.hidden = !on; if (on) e.innerHTML = '<div>' + HANDS[0] + '<span></span></div><div>' + HANDS[1] + '<span></span></div>', e.querySelectorAll('span')[0].textContent = (vol ? t('h1v', cur.cfg.vb) : t('h1')) + (matchMedia('(hover:hover) and (pointer:fine)').matches ? (cur && cur.lab ? '  ' + t('labKeys') : '  ↑ ↓ Space') : ''), e.querySelectorAll('span')[1].textContent = t(vol ? 'h2v' : 'h2') + (matchMedia('(hover:hover) and (pointer:fine)').matches ? '  ← →' : ''); }
function count(n) { const e = $('#count'); e.style.top = G.scr(0, 0)[1] + 'px'; e.className = ''; void e.offsetWidth; e.textContent = n || ''; if (n) e.className = 'in'; else two(false); }
function buildChips(o) {
  const box = $('#chips'); box.textContent = ''; chips = o.cfg.seats.map((s, i) => { const d = document.createElement('div'), c = document.createElement('canvas'), b = document.createElement('b'), col = colOf(s, i); c.width = c.height = 72; face(c, s.sp, col); if (o.cfg.lab) face(c, s.sp, col, 'n', s.cl | 0); d.className = 'chip' + (i === o.seat ? ' me' : ''); d.style.setProperty('--c', G.COL[col]); b.textContent = '0'; d.append(c, b); box.append(d); return { d, b, v: 0, at: -1, off: false }; });
  const team = o.cfg.seats[0].team >= 0; $('#tmA').hidden = $('#tmB').hidden = !team; order(o.cfg.seats.map(() => 0));
}
function order(sc) {
  const n = chips.length, wide = innerWidth > innerHeight, W = innerWidth - 16, w = wide ? 42 : Math.min(42, W / n), cols = wide ? Math.ceil(n / Math.max(4, Math.floor((innerHeight - 130) / 50))) : n, box = $('#chips'); box.style.width = cols * w + 'px'; V.padL = wide ? Math.max(0, box.getBoundingClientRect().left) + cols * w + 6 : 0;      /* 누운 화면의 왼쪽 점수 줄 — 표적 확대 창이 그 위에 얹히지 않게 */      /* 누운 화면은 왼쪽에 세로로 — 위 가운데는 내 대포 자리 */ const o = sc.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  o.forEach(([v, i], p) => { const c = chips[i], x = p % cols * w + (w - 32 * Math.min(1, w / 34)) / 2, y = Math.floor(p / cols) * 50; if (c.at !== x + y * 1e4) { c.at = x + y * 1e4; c.d.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + Math.min(1, w / 34).toFixed(3) + ')'; c.d.style.transformOrigin = '0 0'; } });
}
let hudK = 0;
/* 카드 창은 세계의 상태를 따른다: 멈췄다 돌아와도, 새로고침해도, 방장이 바뀌어도 고를 것이 남았으면 다시 뜬다 */
function dealCheck(w) { const u = cur && cur.seat >= 0 ? w.units[cur.seat] : null; if (!w.calm || w.over) { if (deal) cards(null); } else if (u && !u.gone && u.cn < w.oi && !deal) offered(w.oi - 1, w.gold || [], cur); $('#time').classList.toggle('x2', w.finalOn && !w.over); }
function hudTick(w, k) {
  if (w.vb && !(hudK & 1)) { const nb = w.nextBeat(w.k); $('#time').style.setProperty('--bq', (nb <= w.vlast && w.k > 0 && !w.over ? 1 - (nb - w.k) / w.vb : 0).toFixed(3)); }      /* 시험판: 다음 박자까지 */
  const left = Math.max(0, Math.ceil((w.end - (w.calm ? w.calmK : w.k)) / HZ));      /* 달이 깨져 있는 동안은 시계도 쉰다 */
  if (left !== hot) { const e = $('#time'); hot = left; e.textContent = w.k < 0 ? Math.round(w.end / HZ) : left; const h = left <= 10 && w.k > 0; e.classList.toggle('hot', h); if (h) { e.classList.remove('beat'); void e.offsetWidth; e.classList.add('beat'); if (left > 0 && left <= 5) Snd.play('beep', 0.7, 1.1); } }
  if (++hudK % 6 && !w.over) return; viewPaint(); dealCheck(w); let ch = false; const me0 = cur && cur.seat >= 0 && w.units[0].team < 0 && w.finalOn && !w.over && w.end - w.k < 15 * HZ ? w.units[cur.seat] : null, gp = $('#gap'); if (me0) { const up = w.units.filter(u => u !== me0 && !u.gone).map(u => u.score).sort((a, b) => b - a), n = up.filter(s => s > me0.score).length, d = up[0] - me0.score, one = d <= 15; const aim = one ? up[0] : up[n - 1]; gp.textContent = n ? t('gap', aim - me0.score, 1 + up.filter(s => s > aim).length) : d ? t('lead', -d) : t('tieNow'); gp.classList.toggle('up', !n);      /* 1등이 너무 멀면 바로 위 자리까지 */ } gp.hidden = !me0;
  w.units.forEach((u, i) => { const c = chips[i]; if (!c) return; if (c.v !== u.score) { if (u.score > c.v) { c.d.classList.remove('pop'); void c.d.offsetWidth; c.d.classList.add('pop'); } c.v = u.score; c.b.textContent = u.score; ch = true; } if (c.off !== u.gone) { c.off = u.gone; c.d.classList.toggle('off', u.gone); } });
  w.units.forEach((u, i) => { const c = chips[i], q = w.kingSeat === i && !u.gone; if (c && c.king !== q) { c.king = q; c.d.classList.toggle('king', q); } });
  if (ch) { order(w.units.map(u => u.score)); if (w.units[0].team >= 0) { const s = [0, 0]; w.units.forEach(u => { s[u.team] += u.score; }); $('#tmA').textContent = s[0]; $('#tmB').textContent = s[1]; $('#tmA').classList.toggle('up', s[0] > s[1]); $('#tmB').classList.toggle('up', s[1] > s[0]); } } else if (w.units[0].team >= 0 && !$('#tmA').textContent) $('#tmA').textContent = $('#tmB').textContent = '0';
  const me = cur && cur.seat >= 0 ? w.units[cur.seat] : null; if (me) { const it = me.it || (me.sh ? 'shd' : ''); if (it !== itemK) { itemK = it; const e = $('#item'); e.hidden = !it; if (it) { icon(e.querySelector('canvas'), it, G.GOLD); e.querySelector('b').textContent = it === 'shd' ? t(it) : t('nextShot', t(it)); e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); } } build(me); tips(me, w); }
}
function tips(me, w) {
  if (!hint) return; const e = $('#tip'), kb = V.aim.kb, want = w.k < 0.3 * HZ || w.over || (V.aim.live && !kb) ? '' : !hint.f ? (kb ? 'kb' : 'pull') : hint.f && !hint.h && w.k > 7 * HZ && me.st === 'idle' && hint.t < 26 ? 'tap' : ''; if (want === 'tap') hint.t++;      /* 네댓 번이면 충분하다 */ if (hint.f && hint.h) { hint = null; e.hidden = true; if (cur && cur.lab) { LAB.hop = 1; labKeep(); } else { save.hop = 1; keep(); } return; } if (w.k > 40 * HZ && hint.f) { hint = null; e.hidden = true; return; }
  if (want !== hint.on) { hint.on = want; e.hidden = !want; if (want) { e.className = want; e.querySelector('span').textContent = t(want === 'kb' ? 'labKb' : want === 'pull' && cur && cur.cfg.vb ? 'pullV' : want); } }
}

/* ───────────── 결과 ───────────── */
/* 시점 단추: 톡 = 전체 ↔ 가까이, 누른 채 옆으로 밀면 달이 돌아간다(떼면 내 대포로 돌아온다) */
let vw = null;
function viewPaint(force) { const b = $('#bView'); if (b.hidden) return; if (!G.look.active) { b.hidden = true; return; } const m = G.look.mode; if (force || b.dataset.m !== m) { b.dataset.m = m; b.querySelector('i').textContent = m === 'close' ? '−' : '+'; b.classList.toggle('on', m === 'close'); b.setAttribute('aria-label', t(m === 'close' ? 'vWide' : 'vClose')); } G.look.radar(b.firstChild); }
function viewSay(m) { viewPaint(true); UI.toast(t(m === 'close' ? 'vClose' : 'vWide'), 1100); Snd.syn('item', 0.3); }
function viewBind() {
  const b = $('#bView'), end = e => { if (!vw || e.pointerId !== vw.id) return; const q = vw; vw = null; b.blur(); if (q.slid) { G.look.grab(false); G.look.back(true); } else if (e.type === 'pointerup') viewSay(G.look.toggle()); };
  b.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); e.stopPropagation(); Snd.wake(); vw = { id: e.pointerId, x: e.clientX, x0: e.clientX, slid: false }; try { b.setPointerCapture(e.pointerId); } catch (_) {} });
  b.addEventListener('pointermove', e => { if (!vw || e.pointerId !== vw.id) return; if (!vw.slid && Math.abs(e.clientX - vw.x0) > 12) { vw.slid = true; vw.x = e.clientX; G.look.grab(true); } if (vw.slid) { G.look.spin(-(e.clientX - vw.x) * Math.PI / 150); vw.x = e.clientX; } });
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('contextmenu', e => e.preventDefault()); b.addEventListener('click', e => { if (e.detail === 0) viewSay(G.look.toggle()); });      /* 키보드로 누른 것 */
}
function over(w, o) {
  if (UI.mode !== 'play' || cur !== o) return; Snd.play('bell', 1); Snd.bgm(''); G.banner('end'); cards(null); two(false); $('#tip').hidden = $('#item').hidden = $('#gap').hidden = true; const U = w.units, team = U[0].team >= 0, top = U.filter(u => !u.gone).sort((a, b) => b.score - a.score)[0] || U[0];
  const res = o.res = UI.result(w, o); if (o.done) o.done(w, res); if (o.lab) { LAB.st[o.lab.flow][0]++; labKeep(); track('lab_' + o.lab.flow + '_end', { place: res.place, score: U[o.seat].score }); } else track('play_end', { mode: o.solo ? 'solo' : 'room', place: res.place, score: o.seat >= 0 ? U[o.seat].score : 0 });
  const rest = () => { if (cur !== o || UI.mode !== 'play') return; $('#best').hidden = true; $('#hud').style.visibility = ''; Snd.play(res.place === 1 || o.seat < 0 ? 'win' : 'lose', 1); V.star = top.i; U.forEach((u, i) => { if (u.gone) return; const good = team ? u.team === res.teamWin : i === top.i; G.say(i, good ? 'h' : u.score * 3 < top.score ? 'x' : 's', 99); if (good) V.el[i].dance = 99; });
    setTimeout(() => { if (cur !== o || UI.mode !== 'play') return; UI.mode = 'end'; Snd.bgm('home'); show('end'); paintEnd(w, o, res); layout(); }, 1300); };
  /* 끝 종 다음, 점수표 전에: 오늘의 한 방 */
  endT = setTimeout(() => { if (cur !== o || UI.mode !== 'play') return; if (!M.replay(b => { const e = $('#best'); e.hidden = false; e.style.setProperty('--c', hexOf(colOf(o.cfg.seats[b.seat], b.seat))); e.querySelector('b').textContent = t(o.solo ? 'myShot' : 'bestShot'); e.querySelector('span').textContent = (b.name || o.names[b.seat]) + ' +' + b.gain; $('#hud').style.visibility = 'hidden'; Snd.syn('offer', 0.7); }, rest)) rest(); }, 1000);
}
UI.result = function (w, o) {
  const U = w.units, team = U[0].team >= 0, sum = [0, 0]; U.forEach(u => { if (team) sum[u.team] += u.score; }); const place = u => 1 + U.filter(v => !v.gone && v.score > u.score).length, tp = team ? { 0: sum[0] >= sum[1] ? 1 : 2, 1: sum[1] >= sum[0] ? 1 : 2 } : null, tw = team ? (sum[0] === sum[1] ? -1 : sum[0] > sum[1] ? 0 : 1) : -1;
  const ent = u => { const s = o.cfg.seats[u.i], bot = s.bot; return { key: s.key || 'bot' + u.i, name: o.names[u.i], rating: bot ? Rank.botRating(s.lv) : s.rate || 600, place: place(u), team: team ? u.team : null }; };
  let rk = null; if (Rank && o.seat >= 0 && !o.noRank) { const me = U[o.seat], field = U.filter(u => u !== me && (!u.gone || !o.cfg.seats[u.i].bot)).map(ent), human = o.cfg.seats.some((s, i) => i !== o.seat && !s.bot && !U[i].gone && U[i].s.fired >= 5); try { rk = Rank.placement(GID, ent(me), field, { human, teamPlace: tp, h2h: human }); } catch (_) {} }
  /* 재미 상: 한 사람에게 하나씩 */
  const aw = {}, give = (k, f, min, tail) => { let b = null; for (const u of U) if (!u.gone && aw[u.i] == null) { const v = f(u.s); if (v >= min && (!b || v > b.v)) b = { u, v }; } if (b) aw[b.u.i] = k === 'best' ? t(k, b.v) : t(k) + (tail ? ' ' + tail(b.v) : ''); }, x = v => '×' + v; give('king', s => s.king, 2, x); give('rev', s => s.rev, 2, x); give('best', s => s.best, 6); give('far', s => s.far, 100); give('hit', s => (s.hit > 5 ? s.hit / s.fired : 0), 0.3, v => Math.round(v * 100) + '%'); give('dodge', s => s.dj, 3, x); give('took', s => s.took, 6, x);
  return { place: o.seat < 0 ? 0 : team ? (tw < 0 ? 0 : tw === U[o.seat].team ? 1 : 2) : place(U[o.seat]), teamWin: tw, team, sum, rk, aw, order: U.filter(u => !u.gone).sort((a, b) => b.score - a.score || a.i - b.i).map(u => ({ i: u.i, p: place(u), s: u.score })) };
};
function paintEnd(w, o, res) {
  $('#end h2').textContent = res.team ? (res.teamWin < 0 ? t('tie') : t('teamWin', t(res.teamWin ? 'blue' : 'red'))) : o.seat < 0 ? '' : res.place === 1 ? t('win') : t('place', res.place); $('#end h2').hidden = !$('#end h2').textContent; $('#end').className = res.place === 1 ? 'win' : '';
  const box = $('#rows'); box.textContent = ''; let mine = null; for (const r of res.order) { const s = o.cfg.seats[r.i], col = colOf(s, r.i), d = document.createElement('div'); d.className = 'row' + (r.i === o.seat ? ' me' : '') + (r.p === 1 ? ' top' : ''); d.innerHTML = '<span class="n"></span><canvas width="80" height="80"></canvas><span class="w"><b></b><small></small></span><span class="s"></span>'; d.querySelector('.n').textContent = r.p; d.querySelector('b').textContent = o.names[r.i]; if (!s.bot && s.rk && Rank) d.querySelector('b').insertAdjacentHTML('beforeend', ' ' + Rank.tag(s.rk, res.team ? 'team' : 'solo')); const wn = !o.solo && s.key && window.KBN ? KBN.wins()[s.key] : 0; if (wn) { const q = document.createElement('i'), k = document.createElement('canvas'); q.className = 'wn'; k.width = k.height = 48; icon(k, 'king', G.GOLD); q.append(k, String(wn)); d.querySelector('b').append(q); } d.querySelector('small').textContent = res.aw[r.i] || ''; d.querySelector('small').hidden = !res.aw[r.i]; d.querySelector('.s').textContent = r.s; const c = d.querySelector('canvas'); d.style.setProperty('--c', G.COL[col]); face(c, s.sp, col, r.p === 1 ? 'h' : 'n', o.cfg.lab ? s.cl | 0 : undefined); box.append(d); if (r.i === o.seat) mine = d; }
  if (mine) requestAnimationFrame(() => { box.scrollTop = Math.max(0, mine.offsetTop - box.offsetTop - box.clientHeight / 2); });
  rankRow(res.rk);
  endButtons(o); if (res.rk && window.LPUP) setTimeout(() => { if (cur === o && UI.mode === 'end' && LPUP.show(res.rk, { snd: () => Snd.play('rankup', 1), onClose: () => document.documentElement.classList.remove('kb-up') })) document.documentElement.classList.add('kb-up'); }, 900);
}
/* 계급 한 줄 + 다음 한마디 하나. 지는 것은 작고 흐리게, 지켜 낸 것은 지켰다고 말한다 */
function rankRow(r) {
  const e = $('#rk'); e.hidden = !r; if (!r) return; const L = window._t, T0 = Rank.TIERS; e.innerHTML = Rank.html(GID); const bar = e.querySelector('.lprank > span:last-child > span'); if (bar && r.before < r.after) { const to = bar.style.width; bar.style.width = r.tierBefore.step === r.tierAfter.step && !r.justPlaced ? r.tierBefore.progress * 100 + '%' : '0%'; bar.style.transition = 'width .7s .25s cubic-bezier(.2,.8,.3,1)'; requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = to; })); }
  const d = document.createElement('span'); d.className = 'd ' + (r.delta > 0 ? 'p' : 'm'); d.textContent = r.justPlaced ? '' : r.delta > 0 ? '+' + r.delta : r.delta < 0 ? '−' + -r.delta : ''; if (r.delta) e.append(d); if (r.divUp || r.promoted) e.classList.add('up'); else e.classList.remove('up');
  const a = r.tierAfter, s = document.createElement('small'), low = i => L(T0[i].name); s.textContent = r.capped ? L('Diamond needs real people') : r.held ? L('Still {0}!', low(a.index)) : a.index > 2 && r.after === a.min && r.delta < 0 ? L('Lose again and drop to {0}', low(a.index - 1)) : r.back ? L('Double until your old spot: {0} RP', r.back - r.after) : a.next !== null ? L('{0} RP to {1}', a.next - r.after, Rank.label(a.next)) : ''; e.append(s);
}
function endButtons(o) {
  if (o.lab) { const b = $('#bCall'); b.hidden = false; b.classList.add('lab'); b.textContent = t(o.lab.flow === 'vol' ? 'labToRt' : 'labToVol'); $('#bAgain').textContent = t('again'); $('#bAgain').classList.remove('sent'); $('#bLeave').textContent = t('out'); $('#wait').textContent = t('labTally', LAB.st.vol[0], LAB.st.rt[0]); $('#wait').hidden = false; return; }      /* 시험판: 같은 방식으로 한 판 더 / 다른 방식으로 */
  const net = !o.solo && window.KBN, v = net && KBN.votes(), b = $('#bAgain'); $('#bCall').hidden = !o.solo || !window.KBN; $('#bCall').textContent = t('room'); b.textContent = !v || v.all < 2 ? t('again') : t(v.me ? 'waitN' : 'againN', v.yes, v.all); b.classList.toggle('sent', !!(v && v.me && v.all > 1)); $('#bLeave').textContent = net && KBN.isHost() ? t('lobby') : t('out'); $('#wait').textContent = !v || v.all < 2 ? '' : v.left != null ? t('inSec', v.left) : t('moreYou'); $('#wait').hidden = !v || v.all < 2;
}
UI.endButtons = () => { if (UI.mode === 'end' && cur) endButtons(cur); };

/* ───────────── 멈춤 · 알림 ───────────── */
function pause(on) { if (!cur || !cur.solo || UI.mode !== 'play' || (on && M.m && M.m.view.over)) return; document.documentElement.classList.toggle('kb-hold', on); if (on && !clock.off) { clock.off = performance.now(); M.hold(true); $('#pause').hidden = false; $('#pause h2').textContent = t('pause'); $('#bKeep').textContent = t('keep'); $('#bQuit').textContent = t('out'); if (window.LpAway) LpAway.hold('pause'); } else if (!on && clock.off) { clock.t0 += performance.now() - clock.off; clock.off = 0; M.hold(false); $('#pause').hidden = true; if (window.LpAway) LpAway.release('pause'); } }
UI.pause = pause;
let toastT = 0; UI.toast = function (s, ms) { const e = $('#toast'); e.textContent = s; e.hidden = !s; clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; }, ms || 2600); };
/* 상황판(/ops/)은 game_start · game_end 로 '해 본 판'을 센다. 시험판은 lab_* 이름으로만 남긴다(본판 집계에 섞이지 않게) */
function track(name, p) { try { if (window.gtag) gtag('event', name, Object.assign({ game_id: GID }, p)); const n = name === 'play_start' ? 'game_start' : name === 'play_end' ? 'game_end' : name; if (window.LpStat && LpStat.ev && !(cur && cur.seat < 0 && /^game_/.test(n))) LpStat.ev(n, { game: GID }); } catch (_) {} }
function snd() { $('#bSnd').innerHTML = svg(SND + (Snd.on ? '<path d="M16 8.6a5 5 0 010 6.8M18.7 6a9 9 0 010 12"/>' : '<path d="M16 9.5l5 5m0-5l-5 5"/>')); $('#bSnd').setAttribute('aria-label', t('sound')); $('#bOut').setAttribute('aria-label', t('back')); }

/* ───────────── 처음 ───────────── */
function boot() {
  document.documentElement.lang = T.lang; document.documentElement.classList.add('kb-home'); V.T = t; if (!G.attach($('#cv'))) { $('#logo').textContent = t('name'); $('#say').textContent = t('noGl'); $('#card').hidden = true; return; } M.bind($('#cv')); snd(); $('#logo').textContent = t('name'); $('#say').textContent = t('say'); $('#bGo span').textContent = t('load'); $('#bRoom span').textContent = t('room'); $('#bGo').disabled = true;
  $('#bGo').onclick = solo; $('#bRoom').onclick = $('#bCall').onclick = () => { Snd.wake(); if (LAB && (!cur || cur.solo)) { if (cur && cur.lab && UI.mode === 'end') { LAB.flow = cur.lab.flow === 'vol' ? 'rt' : 'vol'; LAB.st.sw = (LAB.st.sw || 0) + 1; labKeep(); track('lab_switch_' + LAB.flow); solo(); } return; } if (window.KBN) KBN.open(); }; $('#bSnd').onclick = () => { Snd.setOn(!Snd.on); snd(); }; $('#bKeep').onclick = () => pause(false); $('#bQuit').onclick = () => { if (window.LpAway) LpAway.release('pause'); home(); };
  $('#bOut').onclick = () => { if (cur && cur.solo) pause(true); else if (window.KBN) KBN.ask(); }; $('#bAgain').onclick = () => { Snd.wake(); if (cur && !cur.solo) KBN.again(); else { if (LAB && cur && cur.lab) { LAB.st[cur.lab.flow][1]++; labKeep(); track('lab_' + cur.lab.flow + '_again'); } solo(); } }; $('#bLeave').onclick = () => { if (cur && !cur.solo) KBN.back(); else home(); };
  G.EMO.forEach((e, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = e; b.onclick = ev => { ev.stopPropagation(); $('#emo').classList.remove('open'); if (window.KBN) KBN.emote(i); }; $('#emo div').append(b); }); $('#bEmo').onclick = () => $('#emo').classList.toggle('open'); viewBind(); addEventListener('keydown', e => { if (!$('#emo').hidden && /^[1-4]$/.test(e.key) && !(e.target.closest && e.target.closest('input,textarea'))) KBN.emote(+e.key - 1); });
  addEventListener('resize', () => { if (LAB && UI.mode === 'home') labFit(); if (UI.ready) { layout(); if (chips.length && UI.mode === 'play' && M.m) { chips.forEach(c => { c.at = -1; }); order(M.m.view.units.map(u => u.score)); } } });
  document.addEventListener('lp:langchanged', e => { T.set((e.detail && e.detail.lang) || localStorage.getItem('luckyplz_lang')); document.documentElement.lang = T.lang; V.lang = T.lang; if (UI.mode === 'home') paintHome(); snd(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && UI.mode === 'play' && cur && cur.solo) pause(!clock.off); });
  (window.LpAutoPauseQ = window.LpAutoPauseQ || []).push({ isActive: () => UI.mode === 'play' && !!cur && cur.solo && clock && !clock.off, pause: () => { clock.off = performance.now(); M.hold(true); }, resume: () => { clock.t0 += performance.now() - clock.off; clock.off = 0; M.hold(false); }, quit: () => home() });
  if (LAB && B.loadLab) B.loadLab().then(r => { if (r && window.KBG.labSet(r.a, r.n, r.meta)) { if (UI.mode === 'home') paintHome(); if (UI.mode === 'play' && cur) buildChips(cur); } }, () => {});      /* 시험판의 구운 대포 그림: 늦게 와도, 안 와도 된다 */
  B.load(p => { $('#bGo i').style.width = Math.round(p * 100) + '%'; }).then(() => { UI.ready = true; $('#bGo i').style.width = 0; if (UI.mode === 'boot') home(); try { if (V.w) G.warm(); } catch (_) {} if (UI.whenReady) UI.whenReady(); }, () => { $('#bGo span').textContent = t('again'); $('#bGo').disabled = false; $('#bGo').onclick = () => location.reload(); });
}
UI.boot = boot; UI.save = save; UI.keep = keep; UI.myRating = myRating; UI.paintHome = paintHome; UI.seed32 = seed32; Object.defineProperty(UI, 'cur', { get: () => cur }); window.KBU = UI;
})();
