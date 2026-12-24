/* Kaboomoon 방 — 방장 한 기기가 판정하고, 사건을 순서 번호를 붙여 모두에게 보낸다.
   길은 둘: 방장과 곧장 잇는 통로(WebRTC)와 방 중계(room.x). 곧장 통로가 없는 사람이 있을 때만 중계를 쓴다.
   방장이 나가면 남은 사람 중 새 방장이 자기 화면의 달을 그대로 이어받는다. */
(function () {
'use strict';
const R = window.KBR, B = window.KBS, M = window.KBM, G = window.KBV, UI = window.KBU, T = window.KBT, t = T.t, HZ = R.HZ, GID = 'kaboomoon', MAX = 12, clamp = R.clamp;
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }], FREEZE = 1500;      /* 방장 소식이 이만큼(ms) 끊기면 내 달도 멈춰 기다린다(방장은 조용해도 0.4초마다 기척을 보낸다) */
const N = { r: 0, stream: '', start: 0, seq: 0, base: 0, next: 0, heard: 0, log: [], hold: [], soon: [], relay: [], rq: 0, relayAt: 0, needAt: 0, ends: 0, beat: 0, seats: '', saved: 0, stats: { p2p: 0, ws: 0, late: 0 } };
let K = null, loading = null, opening = false;
const inRoom = () => !!(K && K.room), host = () => inRoom() && K.isHost, S = () => (inRoom() ? K.S() : null), game = () => { const s = S(); return s && s.game; };

/* ───────────── 시계: 방 시계를 부드럽게 따라간다 ───────────── */
let off = null, offAt = 0;
function clk() { const p = performance.now(), want = K.room.clock() - p; if (off == null || Math.abs(want - off) > 700) off = want; else { const d = (p - offAt) * 0.05; off += clamp(want - off, -d, d); } offAt = p; return p + off; }
const now = () => { if (!inRoom()) return N.lastNow || 0; let c = clk(); if (!K.isHost && N.heard) c = Math.min(c, N.heard + FREEZE); return (N.lastNow = c - N.start); };

/* ───────────── 곧장 통로: 모두가 방장 한 사람하고만 잇는다 ───────────── */
const P = {};
const hostPid = () => { const s = S(), h = s && s.roster.find(m => m.r === 'host'); return h ? h.p : ''; };
const humans = () => { const s = S(); return s ? s.roster.filter(m => m.r !== 'bot' && m.p !== K.me.pid && m.c !== 'off') : []; };
function drop(pid) { const l = P[pid]; if (!l) return; delete P[pid]; clearTimeout(l.t); try { l.dc && l.dc.close(); } catch (_) {} try { l.pc.close(); } catch (_) {} }
function dropAll() { for (const p in P) drop(p); }
function gathered(pc) { return new Promise(ok => { if (pc.iceGatheringState === 'complete') return ok(); const go = () => { clearTimeout(tm); pc.removeEventListener('icegatheringstatechange', ch); ok(); }, ch = () => { if (pc.iceGatheringState === 'complete') go(); }, tm = setTimeout(go, 1100); pc.addEventListener('icegatheringstatechange', ch); }); }
function wire(pid, l, dc) {
  l.dc = dc;
  dc.onopen = () => { if (P[pid] !== l) return; l.open = true; clearTimeout(l.t); tries = 0; if (!K.isHost) ask({ k: 'hi', t: N.stream, q: N.next }); };
  dc.onclose = () => { if (P[pid] === l) { drop(pid); if (inRoom() && !K.isHost) redial = performance.now() + 1500; } };
  dc.onmessage = e => { if (P[pid] !== l) return; let m; try { m = JSON.parse(e.data); } catch (_) { return; } N.stats.p2p++; got(m, pid); };
}
let tries = 0, redial = 0;
function dial(pid) {
  if (!tries++ ) redial = 0; let pc; try { pc = new RTCPeerConnection({ iceServers: ICE }); } catch (_) { return; }
  const l = P[pid] = { pc, id: Math.random().toString(36).slice(2, 8), open: false }; wire(pid, l, pc.createDataChannel('kb', { ordered: true }));
  l.t = setTimeout(() => { if (P[pid] === l && !l.open) { drop(pid); redial = performance.now() + 5000 * tries; } }, 9000);
  pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => gathered(pc)).then(() => { if (P[pid] === l && inRoom()) K.room.x('rtc', { to: pid, id: l.id, s: 'offer', d: pc.localDescription.sdp }); }).catch(() => drop(pid));
}
async function signal(d, from) {
  from = from || hostPid(); if (!d || d.to !== K.me.pid || !from || typeof RTCPeerConnection === 'undefined') return;
  try {
    if (d.s === 'offer' && K.isHost) {
      drop(from); const pc = new RTCPeerConnection({ iceServers: ICE }), l = P[from] = { pc, id: d.id, open: false }; pc.ondatachannel = e => wire(from, l, e.channel); l.t = setTimeout(() => { if (P[from] === l && !l.open) drop(from); }, 12000);
      await pc.setRemoteDescription({ type: 'offer', sdp: d.d }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc); if (P[from] === l && inRoom()) K.room.x('rtc', { to: from, id: l.id, s: 'answer', d: pc.localDescription.sdp });
    } else if (d.s === 'answer') { const l = P[from]; if (l && l.id === d.id && l.pc.signalingState === 'have-local-offer') await l.pc.setRemoteDescription({ type: 'answer', sdp: d.d }); }
  } catch (_) { drop(from); }
}
function links() {
  if (!inRoom() || typeof RTCPeerConnection === 'undefined') return; const h = hostPid(), live = new Set(humans().map(m => m.p));
  for (const p in P) if (K.isHost ? !live.has(p) : p !== h) drop(p);
  if (!K.isHost && h && live.has(h) && !P[h] && tries < 5 && performance.now() > redial) dial(h);
}
/* 방장이 바뀌면 모두가 한꺼번에 걸지 않게 자리 차례대로 */
function stagger() { dropAll(); tries = 0; const s = S(), i = s ? s.roster.findIndex(m => m.p === K.me.pid) : 0; redial = performance.now() + 200 + Math.max(0, i) * 350; }

/* ───────────── 보내기 ───────────── */
function direct(pid, raw) { const l = P[pid]; if (l && l.open && l.dc.readyState === 'open' && l.dc.bufferedAmount < 400000) { try { l.dc.send(raw); return true; } catch (_) {} } return false; }
function to(pid, m) { if (!direct(pid, JSON.stringify(m)) && inRoom()) K.room.x('f', Object.assign({ to: pid }, m)); }
function ask(m) { const h = hostPid(); if (h && !direct(h, JSON.stringify(m)) && inRoom()) K.room.x('f', Object.assign({ to: h }, m)); }
function out(ev) {
  if (!host()) return; const q = N.seq; N.seq += ev.length; for (const e of ev) N.log.push(e); if (N.log.length > 1000) { N.log.splice(0, 300); N.base += 300; }
  N.sentAt = performance.now(); const raw = JSON.stringify({ k: 'e', t: N.stream, q, e: ev, s: N.start }); let ws = false; for (const m of humans()) if (!direct(m.p, raw)) ws = true;
  if (ws) { if (!N.relay.length) N.rq = q; for (const e of ev) N.relay.push(e); } else N.relay = [];
  for (const e of ev) if (e[0] === 'y') keep();
}
function flush() {
  if (!host() || !N.relay.length) return; const p = performance.now(); if (p - N.relayAt < 130 + 8 * humans().length) return; N.relayAt = p; const e = N.relay; N.relay = []; N.stats.ws++; K.room.x('f', { k: 'e', t: N.stream, q: N.rq, e, s: N.start });
}
/* 방장 소식이 끊겨 달이 멈춰 있으면 알린다 */
function waiting() { const e = document.getElementById('net'), on = !K.isHost && !!M.m && UI.mode === 'play' && !M.m.view.over && (N.next < 0 || (N.heard > 0 && clk() - N.heard > FREEZE + 300)); if (e.hidden === on) { e.hidden = !on; if (on) e.textContent = t('slow'); } }
function pulse() { const p = performance.now(), g = game(); if (!host() || !M.m || !M.m.auth || !g || g.st !== 'play' || p - (N.sentAt || 0) < 400) return; N.sentAt = p; const raw = JSON.stringify({ k: 'e', t: N.stream, q: N.seq, e: [], s: N.start }); for (const m of humans()) direct(m.p, raw); }
const snapMsg = () => { M.flush(); return { k: 'sn', t: N.stream, q: N.seq, s: M.m.auth.snap() }; };
/* 방장이 새로고침해도 이어 갈 수 있게 1초마다 이 탭에 적어 둔다 */
function keep() { try { sessionStorage.setItem('kbm_host', JSON.stringify({ c: K.room.code, r: N.r, s: M.m.auth.snap() })); } catch (_) {} }

/* ───────────── 받기 ───────────── */
function got(m, from) {
  if (!m || (m.to && m.to !== K.me.pid)) return;
  if (K.isHost) return serve(m, from);
  if (from && from !== hostPid()) return;
  if (m.k === 'e') feed(m); else if (m.k === 'sn') { if (m.t !== N.stream) return later(m); if (!M.m) return; M.restore(m.s); N.next = m.q; N.heard = clk(); M.hold(false); drain(); } else if (m.k === 'nh') { const u = M.m && M.m.view.units[M.m.seat]; if (u && u.hn === m.n) u.hn = 0; }
}
const order = s => { const a = String(s).split('.'); return (+a[0] || 0) * 1000 + (+a[1] || 0); };
function later(m) { if (order(m.t) > order(N.stream)) { N.soon.push(m); if (N.soon.length > 150) N.soon.shift(); } }
function feed(m) {
  if (m.t !== N.stream) return later(m); if (!M.m) return; if (m.s > N.start) N.start = m.s; N.heard = clk();
  if (N.next < 0) { hold(m); return need(); } if (m.q > N.next) { hold(m); return need(); }
  const e = m.e.slice(N.next - m.q); if (!e.length) return; N.next = m.q + m.e.length; lateness(e); M.push(e); drain();
}
function hold(m) { N.hold.push(m); if (N.hold.length > 120) N.hold.shift(); }
function drain() { let go = true; while (go) { go = false; for (let i = 0; i < N.hold.length; i++) if (N.hold[i].q <= N.next) { const m = N.hold.splice(i, 1)[0], e = m.e.slice(N.next - m.q); if (e.length) { N.next = m.q + m.e.length; M.push(e); } go = true; break; } } }
function need() { const p = performance.now(); if (p - N.needAt < 450) return; N.needAt = p; ask(N.next < 0 ? { k: 'snap' } : { k: 'need', t: N.stream, q: N.next }); }
/* 소식이 늦게 오는 만큼만 화면을 늦춰 본다(끊겨 보이지 않게) — 지난 4초에서 두 번째로 늦은 소식에 맞춘다 */
let lates = [];
function lateness(ev) {
  const k = M.kc(), p = performance.now(); let w = -1; for (const e of ev) if (e[0] !== 's' && e[0] !== 'h' && e[0] !== 'r' && typeof e[1] === 'number') w = Math.max(w, k - e[1]); if (w < 0) return; N.stats.late = w;
  lates.push([p, w]); while (lates.length && p - lates[0][0] > 4000) lates.shift(); const a = lates.map(x => x[1]).sort((x, y) => y - x); M.m.want = clamp((a.length > 4 ? a[1] : a[0]) + 6, 8, 78);
}

/* ───────────── 방장이 손님 말을 듣는다 ───────────── */
function serve(m, from) {
  const a = M.m && M.m.auth, g = game(); if (!from || !g || !a) return; const seat = g.cfg.seats.findIndex(s => s.key === from);
  if (m.k === 'f' && m.d && seat >= 0) { a.fire(seat, m.d); M.flush(); }
  else if (m.k === 'h' && m.d && seat >= 0) { if (!a.hopTo(seat, m.d.d < 0 ? -1 : 1, m.d.n | 0)) to(from, { k: 'nh', n: m.d.n | 0 }); M.flush(); }
  else if (m.k === 'c' && m.d && seat >= 0) { a.pick(seat, m.d.n | 0, m.d.c | 0); M.flush(); }
  else if (m.k === 'em' && seat >= 0) emote(seat, m.i | 0);
  else if (m.k === 'snap') to(from, snapMsg());
  else if (m.k === 'need' || m.k === 'hi') { const q = m.q | 0; if (m.t !== N.stream || q < N.base || q > N.seq) to(from, snapMsg()); else if (q < N.seq) to(from, { k: 'e', t: N.stream, q, e: N.log.slice(q - N.base) }); }
}
const emAt = {};
function emote(seat, i) { const a = M.m && M.m.auth, p = performance.now(); if (!a || i < 0 || i >= 4 || p - (emAt[seat] || 0) < 1200) return; emAt[seat] = p; a.emit(['e', a.k, seat, i]); M.flush(); }
function mine(kind, d) { if (kind === 'f') ask({ k: 'f', d }); else if (kind === 'h' || kind === 'c') ask({ k: kind, d }); else if (kind === 'moon') ask({ k: 'snap' }); }

/* ───────────── 한 판 열기(방장) ───────────── */
function people(s) {
  return s.roster.filter(m => m.c !== 'off' && (m.r === 'host' || m.r === 'player' || (m.r === 'spec' && m.wq))).slice(0, MAX).map(m => person(m, s));
}
function person(m) { const p = m.pick || {}, r = m.kb && m.kb.rate; return { nw: m.kb && m.kb.nw, col: m.kb && m.kb.col, key: m.p, name: m.n || '?', sp: clamp(+p.sp || 0, 0, 3), team: p.tm === 'r' ? 0 : p.tm === 'b' ? 1 : -1, rate: (r && +r[0]) || 600, rk: (m.kb && m.kb.rk) || null }; }
async function round() {
  if (!host() || opening) return; opening = true;
  try {
    if (K._norm) K._norm(); const s = S(), o = K.opts(), ppl = people(s), team = +o.mode ? 1 : 0; let n = Math.max(ppl.length, +o.fill || 0, 2); if (team) n = Math.min(MAX, n + n % 2);
    const old = s.game, g = { r: Math.max(N.r, (old && old.r) || 0) + 1, tk: 0, st: 'play', cfg: UI.buildCfg(ppl, { n, seed: UI.seed32(), team, dur: +o.dur || 100 }), startAt: Math.round(K.room.clock() + 3900), wins: (old && old.wins) || {}, res: null };
    await K.startGame(g);
  } finally { opening = false; }
}
function done(w, res) {
  if (!host()) return; const g = game(); if (!g || g.st !== 'play' || g.r !== N.r) return; const wins = Object.assign({}, g.wins);
  g.cfg.seats.forEach((s, i) => { if (s.key && !s.bot && (res.team ? s.team === res.teamWin : res.order.some(r => r.i === i && r.p === 1 && r.s > 0))) wins[s.key] = (wins[s.key] || 0) + 1; });
  const sc = w.units.map(u => u.score); try { sessionStorage.removeItem('kbm_host'); } catch (_) {} K.commit(x => { x.st = 'result'; x.at = Math.round(K.room.clock()); x.nx = 0; x.res = sc; x.wins = wins; return x; }); K.finish(sc); setTimeout(() => { if (host() && K._norm) K._norm(); }, 400);
}

/* ───────────── 방 상태를 화면에 맞춘다(몇 번 불러도 같다) ───────────── */
function sync() {
  if (!inRoom() || !UI.ready) return; const s = S(); if (!s) return; const g = s.game, lobby = s.phase === 'lobby' || !g || !g.cfg;
  links(); K.lobbyOv(lobby); document.documentElement.classList.add('kb-room'); if (lobby) { if (UI.mode !== 'lobby') { reset(); UI.lobby(); } return prefs(); }
  N.start0 = g.startAt; const str = g.r + '.' + (g.tk || 0);
  if (g.r !== N.r) begin(g, str); else if (str !== N.stream) restream(g, str); if (!M.m) return;
  if (!K.isHost) { if (M.m.auth) { M.dropAuth(); N.next = -1; } if (g.startAt > N.start) N.start = g.startAt; } else if (!M.m.auth && g.st === 'play' && UI.mode === 'play') takeOver();
  if (K.isHost && !M.m.auth && g.st === 'play' && M.m.view.over && UI.cur && UI.cur.res) done(M.m.view, UI.cur.res);      /* 종이 친 뒤 방장이 사라졌다: 새 방장이 결과를 적는다 */
  seats(g); if (K.isHost) staff(s, g);
  if (g.st === 'result' && UI.mode === 'play' && !K.isHost && !M.m.view.over) { const r = N.r; clearTimeout(N.ends); N.ends = setTimeout(() => { if (N.r === r && M.m && !M.m.view.over && UI.mode === 'play') { M.hold(false); M.push([['z', M.m.view.k, game() && game().res || M.m.view.units.map(u => u.score)]]); } }, 2600); }
  UI.endButtons();
}
function fresh(str) { N.stream = str; N.seq = N.base = 0; N.log = []; N.hold = []; N.relay = []; N.needAt = 0; }
function begin(g, str) {
  N.r = g.r; N.start = g.startAt; N.seats = JSON.stringify(g.cfg.seats); clearTimeout(N.ends); off = null; N.heard = 0; lates = []; fresh(str);
  if (g.st !== 'play') { UI.wait(); return; }
  const seat = g.cfg.seats.findIndex(s => s.key === K.me.pid && !s.bot), late = K.room.clock() - g.startAt > 1200; let auth = null, snap = null;
  if (K.isHost) { if (late) { let o = null; try { o = JSON.parse(sessionStorage.getItem('kbm_host') || 'null'); } catch (_) {} if (!o || o.c !== K.room.code || o.r !== g.r) { N.r = g.r; round(); return; } snap = o.s; } else auth = new R.Auth(UI.full(g.cfg), g.cfg.seed ^ 0x5bd1e995); }
  N.next = late && !K.isHost ? -1 : 0; N.heard = K.isHost ? 0 : clk();
  UI.play({ cfg: g.cfg, seat, auth, now, delay: K.isHost ? 7 : 18, send: out, ask: K.isHost ? null : mine, solo: false, late, noRank: late && !snap, done, snap, wins: g.wins });
  if (N.next < 0) { M.hold(true); need(); } if (seat < 0 && !late) UI.toast(t('watch'), 3200);
  const soon = N.soon; N.soon = []; for (const m of soon) got(m, hostPid());
}
/* 같은 판인데 방장이 바뀌었다 → 새 방장의 달을 통째로 받아 잇는다 */
function restream(g, str) { fresh(str); lates = []; N.start = g.startAt; off = null; if (K.isHost) return; stagger(); N.next = -1; N.heard = clk(); if (M.m && M.m.auth) M.dropAuth(); if (M.m) { M.m.ask = mine; M.m.want = 20; } UI.toast(t('host')); const soon = N.soon; N.soon = []; for (const m of soon) got(m, hostPid()); if (N.next < 0) need(); }
function takeOver() {
  const v = M.m.view; if (v.over) return; if (N.next < 0) { round(); return; }
  const snap = v.snap(), start = Math.round(K.room.clock() - snap.k * 1000 / HZ), tk = (game().tk || 0) + 1; off = null; fresh(N.r + '.' + tk); N.start = start; dropAll(); K.commit(x => { x.tk = tk; x.startAt = start; return x; });
  M.restore(snap); M.takeAuth(R.Auth.resume(UI.full(game().cfg), snap, UI.seed32()), out); M.hold(false); K.room.x('f', snapMsg()); staff(S(), game()); UI.endButtons();
}
/* 방장이 자리를 뜨면(앱 전환·전화·나가기) 화면을 보고 있는 사람에게 판정을 넘긴다 — 판이 멈추지 않게 */
let gave = 0;
function give() {
  if (!host()) return false; const g = game(), p = performance.now(); if (!g || g.st !== 'play' || p - gave < 3000) return false; const c = S().roster.filter(m => m.p !== K.me.pid && m.r !== 'bot' && m.c === 'on' && g.cfg.seats.some(x => x.key === m.p)).sort((a, b) => (P[b.p] && P[b.p].open ? 1 : 0) - (P[a.p] && P[a.p].open ? 1 : 0)); if (!c.length) return false;
  M.flush(); flush(); keep(); gave = p; try { return K.room.transferHost(c[0].p); } catch (_) { return false; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) give(); });
async function quit() {
  if (!K) return; const g = game(); if (!host() || !g || g.st !== 'play' || !humans().some(m => m.c === 'on')) return K.leave();
  if (!(await K.ask(t('out') + '?', t('out'), true))) return; gave = 0; if (host() && give()) for (let i = 0; i < 40 && host(); i++) await new Promise(ok => setTimeout(ok, 100)); return K.leave(true);
}
/* 방장 기기가 잠깐 얼었다면(전화·앱 전환) 그만큼 판도 쉬었던 것으로 한다 */
function awake() {
  if (!host() || !M.m || !M.m.auth) return; const p = performance.now(), gap = p - N.beat; N.beat = p; if (gap < 2600 || gap > 6e5 || !game() || game().st !== 'play' || !N.was) { N.was = 1; return; }
  const start = Math.round(N.start + gap - 200); N.start = start; K.commit(x => { x.startAt = start; return x; });
}

/* ───────────── 자리: 나간 사람은 로봇이, 새로 온 사람은 로봇 자리를 바로 ───────────── */
function staff(s, g) {
  const a = M.m && M.m.auth; if (!a || g.st !== 'play' || a.over) return; let ch = false; const st = g.cfg.seats.map(x => Object.assign({}, x));
  st.forEach((x, i) => { if (!x.key || x.bot) return; const m = s.roster.find(r => r.p === x.key), gone = !m || m.c !== 'on', u = a.units[i];      /* 화면을 떠난 사람도 바로 로봇이 대신 뛴다 — 돌아오면 그 점수로 이어서 */
     if (gone !== u.bot) { u.lv = 1; a.emit(['a', a.k, i, gone ? 1 : 0, 0]); } if (!m) { st[i] = { key: '', name: '', bi: 20 + i, sp: x.sp, team: x.team, bot: 1, lv: 1, rate: 0, left: x.name }; ch = true; } });
  if (a.end - a.k > 12 * HZ) for (const m of s.roster) {
    if (m.c !== 'on' || m.r === 'bot' || (m.r === 'spec' && !m.wq) || st.some(x => x.key === m.p)) continue; const free = st.map((x, i) => i).filter(i => st[i].bot && !a.units[i].gone).sort((x, y) => (a.kingSeat === x) - (a.kingSeat === y) || a.units[y].score - a.units[x].score); if (!free.length) break;
    const i = free[0], p = person(m, s); st[i] = { key: p.key, name: p.name, bi: -1, sp: p.sp, team: st[i].team, bot: 0, lv: 0, rate: p.rate, rk: p.rk, in: a.k }; a.emit(['a', a.k, i, 0, 0]); ch = true;
  }
  M.flush(); if (ch) { K.commit(x => { x.cfg.seats = st; return x; }); seats(game()); }
}
function seats(g) {
  const j = JSON.stringify(g.cfg.seats); if (j === N.seats || !UI.cur || UI.cur.solo) return; const old = JSON.parse(N.seats); N.seats = j;
  g.cfg.seats.forEach((s, i) => { const o = old[i] || {}; if (o.key === s.key && o.sp === s.sp && o.name === s.name) return; UI.reseat(i, s, s.key === K.me.pid); if (o.key && !s.key) UI.toast(t('left', o.name)); else if (s.key && s.key !== K.me.pid) UI.toast(t('joined', s.name)); });
}

/* ───────────── 대기실에 내 캐릭터와 계급을 알린다 ───────────── */
let told = '', toldSp = false;
function prefs() {
  const s = S(), m = s && s.roster.find(r => r.p === K.me.pid); if (!m) return; const p = m.pick || {};
  if (m.r !== 'spec') { if (p.sp == null || p.sp === '') { if (!toldSp) { toldSp = true; K.pick('sp', String(UI.save.sp)); setTimeout(() => { toldSp = false; }, 1500); } } else if (+p.sp !== UI.save.sp) { UI.save.sp = +p.sp; UI.keep(); } }
  const L = window.LPRANK; if (!L) return; const kb = { rk: L.share(GID), rate: [UI.myRating(), UI.myRating()], col: UI.save.col, nw: UI.save.plays < 1 ? 2 : UI.save.plays < 2 ? 1 : 0 }, j = JSON.stringify(kb) + K.room.code; if (j !== told) { told = j; const r = K.room.intent('kb', kb); if (r && r.then) r.then(x => { if (x && x.ok === false) told = ''; }, () => { told = ''; }); }
}
/* 한 판 더: 누구나 누른다. 모두 누르면 바로, 두 명이 넘으면 잠시 뒤 저절로 — 방장을 기다리지 않는다 */
function votes() {
  const s = S(), g = game(); if (!s || !g || g.st !== 'result') return null; const L = s.roster.filter(m => m.r !== 'bot' && m.c === 'on'), yes = L.filter(m => m.ag === g.r).length, left = g.nx ? Math.max(0, Math.ceil((g.nx - K.room.clock()) / 1000)) : null;
  return { all: L.length, yes, me: L.some(m => m.p === K.me.pid && m.ag === g.r), left };
}
function vote() {
  if (!host() || opening) return; const v = votes(), g = game(); if (!v || !v.yes) return; if (v.yes >= v.all) return round();
  if (g.nx) { if (K.room.clock() >= g.nx) round(); } else K.commit(x => { x.nx = Math.round(Math.max(K.room.clock() + 5000, (x.at || 0) + 14000)); return x; });
}
function more() { const g = game(), v = votes(); if (!g) return; if (v && v.me) return; if (host() && v && v.all < 2) return round(); const r = K.room.intent('ag', { r: g.r }); if (r && r.catch) r.catch(() => {}); }
function intent(from, a, x) {
  const m = S().roster.find(r => r.p === from.p); if (a === 'ag') { const g = game(); if (!m || !g || g.st !== 'result') return { reject: 'bad' }; K.room.setState(() => { m.ag = g.r; }); setTimeout(vote, 0); return; }
  if (a !== 'kb') return { reject: 'unknown' }; const num = v => (typeof v === 'number' && isFinite(v) ? clamp(Math.round(v), 1, 4000) : null); if (!m || !x || !Array.isArray(x.rk) || !Array.isArray(x.rate)) return { reject: 'bad' };
  K.room.setState(() => { m.kb = { rk: [num(x.rk[0]), num(x.rk[1])], rate: [num(x.rate[0]) || 600, num(x.rate[1]) || 600], col: Number.isInteger(x.col) && x.col >= 0 && x.col < 8 ? x.col : null, nw: x.nw === 2 ? 2 : x.nw ? 1 : 0 }; });
}
const face = v => { const u = UI.faceURL && UI.faceURL(+v || 0); return u ? '<img src="' + u + '" alt="" width="30" height="30" style="display:block;border-radius:50%">' : String(+v + 1); };
function spec() {
  return { gameId: GID, kind: 'realtime', drive: 'game', name: () => t('name'), hudInto: () => document.getElementById('roomHud'), seats: [1, MAX], max: MAX, lateJoin: 'nextRound', needGuest: false, migratable: true, bots: false,
    canStart: r => r.filter(m => m.r === 'player').every(m => m.rd && m.c === 'on'),
    picks: [{ key: 'sp', options: ['0', '1', '2', '3'], title: () => t('who'), label: face }, { key: 'tm', options: ['a', 'r', 'b'], title: () => t('side'), label: v => t(v === 'r' ? 'red' : v === 'b' ? 'blue' : 'auto') }],
    options: [{ key: 'mode', values: [0, 1], def: 0, title: () => t('mode'), label: v => t(+v ? 'team' : 'solo') }, { key: 'fill', values: [0, 4, 6, 8, 12], def: 6, title: () => t('bots'), label: v => (+v ? t('upto', v) : t('botsOff')) }, { key: 'dur', values: [60, 100, 150], def: 100, title: () => t('dur'), label: v => t('sec', v) }],
    onStart: () => { B.snd.wake(); round(); }, host: { intent }, client: { render: sync, x: (k, d, from) => { if (!inRoom()) return; if (k === 'rtc') signal(d, from); else if (k === 'f' && d) got(d, from || hostPid()); }, onLeave: left, onRoom: () => { off = null; tries = 0; redial = 0; told = ''; sync(); } } };
}
function reset() { clearTimeout(N.ends); N.r = 0; N.seats = ''; N.heard = 0; N.was = 0; fresh(''); N.next = 0; }
function left(why, o) {
  document.getElementById('net').hidden = true;   dropAll(); reset(); off = null; document.documentElement.classList.remove('kb-room'); try { const u = new URL(location.href); if (u.searchParams.has('r')) { u.searchParams.delete('r'); u.hash = ''; history.replaceState(null, '', u.pathname + u.search); } } catch (_) {} UI.home();
}

/* ───────────── 불러오기 ───────────── */
async function load() {
  if (!window.lpRoomsLoad && document.readyState !== 'complete') await new Promise(ok => addEventListener('load', () => setTimeout(ok, 0), { once: true }));
  await window.lpRoomsLoad(); if (!window.LpRoomsTurn) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/js/lpRoomsTurn.js?v=1'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  K = LpRoomsTurn.mount(spec()); LpRoomsUI.config({ lang: () => T.lang }); return K;
}
const ready = () => loading || (loading = load().catch(e => { loading = null; throw e; }));
(window.LpRoomsQ = window.LpRoomsQ || []).push(() => ready().catch(() => {}));
async function open() { try { await ready(); return await K.create({ sheet: true }); } catch (e) { UI.toast(t('slow')); return null; } }

UI.whenReady = sync; setInterval(() => { if (!inRoom()) return; if (host() && document.hidden) M.authStep(8); flush(); pulse(); waiting(); }, 60); setInterval(() => { if (inRoom()) { links(); if (host() && document.hidden) give(); vote(); UI.endButtons(); if (host() && M.m && M.m.auth && game()) staff(S(), game()); if (!K.isHost && N.next < 0 && M.m) need(); } }, 1000);
window.KBN = { isHost: host, open, ready, awake, flush, emote: i => { if (!M.m || M.m.seat < 0) return; if (K && K.isHost) emote(M.m.seat, i); else if (inRoom()) ask({ k: 'em', i }); }, ask: quit, again: more, votes, back: () => { if (!K) return UI.home(); if (K.isHost) K.room.toLobby(); else K.leave(); }, wins: () => { const g = game(); return (g && g.wins) || {}; }, get K() { return K; }, N, P, round, sync };
window.__kbm = { get K() { return K; }, v2Create: open };
})();
