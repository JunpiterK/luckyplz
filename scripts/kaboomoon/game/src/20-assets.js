/* Kaboomoon 소리와 글꼴. 주소는 build.py 가 넣은 window.KBA 표(파일 이름 → 지문)로 만든다. */
(function () {
'use strict';
const A = window.KBA, J = A.json;
const url = n => A.base + n + '?v=' + A.v[n];
/* 그림은 없다(전부 코드로 그린다). 글꼴만 기다린다 — 안 오면 있는 글꼴로 시작한다 */
let first = null, prog = 0;
function load(onProg) {
  if (!first) first = new Promise(ok => { let n = 0; const go = () => { if (!n++) { prog = 1; if (load.cb) load.cb(1); ok(); } }; setTimeout(go, 2500); try { const T = window.KBT, F = document.fonts; Promise.all([F.load('400 40px Jua', T.chars(1) + '+×−0123456789'), F.load('800 16px "Noto Sans KR"', T.chars(1))]).then(go, go).then(() => F.load('400 40px Jua', T.chars())).then(() => window.KBG && KBG.clearText(), () => {});      /* 글자를 다 받아 둔다 — 안 그러면 처음 나온 말에 두 글꼴이 섞인다 */ } catch (_) { go(); } });
  load.cb = onProg; return first;
}

/* ───────────── 소리 ───────────── */
const MUS = 0.5, S = { ctx: null, buf: {}, on: true, bgm: null, want: '' };
try { S.on = localStorage.getItem('kbm_snd') !== '0'; } catch (_) {}
function wake() { open(); if (S.ctx && S.ctx.state !== 'running') S.ctx.resume().catch(() => {}); }
function open() {
  if (S.ctx) return; const C = window.AudioContext || window.webkitAudioContext; if (!C) return; let c; try { c = S.ctx = new C(); } catch (_) { return; }
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.16;
  S.out = c.createGain(); S.out.gain.value = S.on ? 0.9 : 0; S.out.connect(comp); comp.connect(c.destination); S.mus = c.createGain(); S.mus.gain.value = MUS; S.mus.connect(S.out);
  const need = Object.keys(J.snd); let i = 0;                                   /* 셋씩 나눠 받는다 */
  const next = () => { const k = need[i++]; if (!k) return; fetch(url('snd/' + k + '.mp3')).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => new Promise((a, z) => c.decodeAudioData(b, a, z))).then(b => { S.buf[k] = b; }).catch(() => {}).then(next); };
  next(); next(); next();
}
/* MP3 앞의 빈 25ms 는 브라우저마다 잘라 주기도, 남기기도 한다 → 길이를 재서 남았을 때만 건너뛴다 */
const lead = k => { const m = J.snd[k], b = S.buf[k]; return m && b && b.duration * 1000 > m.ms + 18 ? m.leadMs / 1000 : 0; };
function looped(k, to) { const s = S.ctx.createBufferSource(); s.buffer = S.buf[k]; s.loop = true; const L = J.snd[k].loop, a = s.buffer.duration > L.sec + 0.018 ? L.untrimmedStartSec : 0; s.loopStart = a; s.loopEnd = Math.min(s.buffer.duration, a + L.sec); s.connect(to); s.start(0, a); return s; }
/* ── 배경음악: 그 자리에서 만드는 신스. 라단조가 아니라 가단조(Am F C G) — 터지는 소리도 같은 음계라 폭발이 곡에 섞인다 ──
   want: '' 끔 · 'home' 잔잔하게 · 'bgm' 판(카드를 고를 때마다 층이 는다) · 'bgm2' 마지막 25초 */
const CH = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]], hz = m => 440 * Math.pow(2, (m - 69) / 12), Q = { at: 0, n: 0, lv: 0, tm: 0 };
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(type, f, t, a, peak, d, to, o) {
  const c = S.ctx, s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(f, t); if (o && o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.ft || d)); if (o && o.det) s.detune.value = o.det; env(g, t, a, peak, d); s.connect(g);
  let q = g; if (o && o.lp) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(o.lp, t); if (o.lp1) l.frequency.exponentialRampToValueAtTime(o.lp1, t + d); l.Q.value = o.q || 1; g.connect(l); q = l; } if (o && o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, o.pan)); q.connect(p); q = p; } q.connect(to); s.start(t); s.stop(t + a + d + 0.03);
}
let nb = null; function noise(t, a, peak, d, to, type, f, f1) { const c = S.ctx; if (!nb) { nb = c.createBuffer(1, c.sampleRate, c.sampleRate); const v = nb.getChannelData(0); for (let i = 0; i < v.length; i++) v[i] = Math.random() * 2 - 1; } const s = c.createBufferSource(), g = c.createGain(), l = c.createBiquadFilter(); s.buffer = nb; s.loop = true; l.type = type; l.frequency.setValueAtTime(f, t); if (f1) l.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, t, a, peak, d); s.connect(l); l.connect(g); g.connect(to); s.start(t, Math.random()); s.stop(t + a + d + 0.03); }
function beat() {
  const c = S.ctx; if (!c || !S.want || c.state !== 'running' || document.hidden) { Q.at = 0; return; } const fin = S.want === 'bgm2', home = S.want === 'home', st = 60 / (fin ? 132 : 116) / 4, L = home ? 0 : fin ? 5 : 1 + Q.lv; if (!Q.at || Q.at < c.currentTime - 0.3) { Q.at = c.currentTime + 0.06; }
  while (Q.at < c.currentTime + 0.22) {
    const t = Q.at, i = Q.n % 16, bar = Math.floor(Q.n / 16) % 4, ch = CH[bar], M = S.mus;
    if (i === 0) for (const m of [ch[1], ch[2], ch[3]]) { tone('sawtooth', hz(m), t, 0.12, home ? 0.028 : 0.034, st * 15, M, { lp: home ? 700 : 950, lp1: 420, det: -7 }); tone('sawtooth', hz(m), t, 0.12, home ? 0.028 : 0.034, st * 15, M, { lp: home ? 700 : 950, lp1: 420, det: 8 }); }
    const ar = [0, 1, 2, 3, 2, 1, 3, 2][(Q.n >> 1) % 8]; if (i % 2 === 0 && (home ? i % 4 === 0 : true)) tone('square', hz(ch[ar] + 12), t, 0.004, home ? 0.028 : 0.032 + 0.006 * L, st * (home ? 3 : 1.7), M, { lp: 1500 + 500 * L, lp1: 500, pan: i % 4 ? 0.45 : -0.45 });
    if (!home) {
      if (i % 4 === 0) { tone('sine', 150, t, 0.002, 0.5, 0.2, M, { f1: 44, ft: 0.1 }); }
      if (i % 4 === 2 || (L > 1 && i % 2 === 0 && i % 4 !== 0) || (L > 3 && i % 4 === 3)) tone('sawtooth', hz(ch[0] - 24 + (i === 14 ? 12 : 0)), t, 0.004, 0.2, st * 1.7, M, { lp: 420 + 130 * L, lp1: 130, q: 5 });
      if (L > 1 && i % 4 === 2) noise(t, 0.001, 0.06, 0.05, M, 'highpass', 8000); if (L > 2 && (i === 4 || i === 12)) noise(t, 0.001, 0.16, 0.14, M, 'bandpass', 1900, 1300); if (L > 3 && i % 2) noise(t, 0.001, 0.026, 0.03, M, 'highpass', 9500);
      if (L > 3 && i % 8 === 0) tone('triangle', hz([76, 81, 79, 84, 76, 74, 72, 79][(Q.n >> 3) % 8]), t, 0.01, 0.07, st * 7, M);
    }
    Q.n++; Q.at += st;
  }
}
function bgm(k) { if (k === S.want) return; S.want = k; if (k === 'bgm') { Q.n = 0; Q.lv = 0; } if (k && !Q.tm) Q.tm = setInterval(beat, 60); }
/* 층: 0~4 */
function layer(n) { Q.lv = Math.max(0, Math.min(4, n)); }
/* 짧은 신스 소리. a = 음(반음) 또는 세기 */
const PENTA = [0, 3, 5, 7, 10], SYN = {
  pew: (t, v, a, pan, o) => { const f = hz(69 + (a || 0) % 12); tone('square', f * 3, t, 0.002, v * 0.16, 0.13, o, { f1: f * 0.7, lp: 4200, pan }); tone('sine', 190, t, 0.002, v * 0.45, 0.13, o, { f1: 60, pan }); },
  pewbig: (t, v, a, pan, o) => { tone('sawtooth', 700, t, 0.002, v * 0.22, 0.34, o, { f1: 70, lp: 3000, lp1: 200, pan }); tone('sine', 130, t, 0.002, v * 0.6, 0.3, o, { f1: 38, pan }); },
  chime: (t, v, a, pan, o) => { const m = 69 + (a || 0); tone('sine', hz(m), t, 0.003, v * 0.26, 0.6, o, { pan }); tone('triangle', hz(m + 12), t, 0.003, v * 0.1, 0.35, o, { pan }); },
  hit: (t, v, a, pan, o) => { const n = Math.min(6, a || 1); for (let i = 0; i < 2 + n; i++) { const m = 69 + 12 * Math.floor(i / 5) + PENTA[i % 5]; tone('square', hz(m + 12), t + i * 0.055, 0.003, v * 0.1, 0.16, o, { lp: 5200 }); tone('triangle', hz(m), t + i * 0.055, 0.003, v * 0.16, 0.2, o); } },
  lap: (t, v, a, pan, o) => { for (let i = 0; i < 2; i++) tone('triangle', hz(69 + [0, 7, 12, 19, 24][Math.min(4, a || 1)] + i * 12), t + i * 0.05, 0.003, v * 0.26, 0.28, o); },
  card: (t, v, a, pan, o) => { [57, 64, 69, 72, 76, 81].forEach((m, i) => { tone('sawtooth', hz(m), t + i * 0.045, 0.004, v * 0.12, 0.5, o, { lp: 3800, lp1: 700 }); }); noise(t, 0.18, v * 0.1, 0.25, o, 'highpass', 3000, 9000); },
  item: (t, v, a, pan, o) => { [69, 76, 81].forEach((m, i) => tone('triangle', hz(m), t + i * 0.06, 0.003, v * 0.24, 0.24, o)); },
  offer: (t, v, a, pan, o) => { [64, 69].forEach((m, i) => tone('square', hz(m), t + i * 0.1, 0.003, v * 0.1, 0.18, o, { lp: 3000 })); },
  coin: (t, v, a, pan, o) => { tone('square', hz(88), t, 0.002, v * 0.1, 0.05, o); tone('square', hz(93), t + 0.045, 0.002, v * 0.1, 0.12, o); },
  split: (t, v, a, pan, o) => { [81, 84, 88].forEach((m, i) => tone('square', hz(m), t + i * 0.025, 0.002, v * 0.14, 0.08, o)); },
  tally: (t, v, a, pan, o) => { for (let i = 0; i < 10; i++) tone('triangle', hz(57 + 12 * Math.floor(i / 5) + PENTA[i % 5]), t + i * 0.05, 0.003, v * 0.18, 0.16, o); },
  ouch: (t, v, a, pan, o) => { tone('sawtooth', 620, t, 0.003, v * 0.2, 0.28, o, { f1: 120, lp: 2400, pan }); },
  guard: (t, v, a, pan, o) => { tone('sine', 520, t, 0.02, v * 0.2, 0.4, o, { f1: 1040 }); }
};
const recent = {};
function play(k, vol, rate, pan) {
  const c = S.ctx, b = S.buf[k]; if (!c || !b || !S.on || S.demo || document.hidden) return null; vol = vol == null ? 1 : vol; if (vol < 0.03) return null;
  const n = c.currentTime, q = recent[k] = (recent[k] || []).filter(t => n - t < 0.13); if (q.length >= 3) return null; vol /= 1 + q.length * 0.7; q.push(n);  /* 열두 명이 한꺼번에 쏴도 뭉개지지 않게 */
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate || 1; g.gain.value = vol; s.connect(g);
  if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-0.7, Math.min(0.7, pan)); g.connect(p); p.connect(S.out); } else g.connect(S.out);
  s.start(0, lead(k)); s.g = g; return s;
}
function syn(k, vol, a, pan) {
  const c = S.ctx, f = SYN[k]; if (!c || !f || !S.on || S.demo || document.hidden || c.state !== 'running') return; vol = vol == null ? 1 : vol; if (vol < 0.04) return; const n = c.currentTime, q = recent['~' + k] = (recent['~' + k] || []).filter(t => n - t < 0.12); if (q.length >= 3) return; q.push(n); f(n, vol / (1 + (q.length - 1) * 0.6), a, pan || 0, S.out);
}
function loop(k, vol) { if (!S.ctx || !S.buf[k] || !S.on || S.demo || document.hidden) return null; const g = S.ctx.createGain(); g.gain.value = vol; g.connect(S.out); const s = looped(k, g); s.g = g; return s; }
function duck(to, t) { if (!S.mus) return; const g = S.mus.gain, n = S.ctx.currentTime; g.cancelScheduledValues(n); g.setValueAtTime(to * MUS, n); g.linearRampToValueAtTime(MUS, n + t); }
function hush(s, t) { if (s) try { const n = S.ctx.currentTime; t = t || 0.05; s.g.gain.cancelScheduledValues(n); s.g.gain.setValueAtTime(s.g.gain.value, n); s.g.gain.linearRampToValueAtTime(0, n + t); s.stop(n + t + 0.02); } catch (_) {} }
function setOn(v) { S.on = v; try { localStorage.setItem('kbm_snd', v ? '1' : '0'); } catch (_) {} wake(); if (S.out) S.out.gain.value = v ? 0.9 : 0; }
/* 시험판의 구운 대포 그림 두 장(몸·네온). 표에 없거나 못 받으면 null — 코드로 그린 대포로 간다 */
function loadLab() {
  const m = J.lab; if (!m || !A.v['lab/cannonA.webp'] || !A.v['lab/cannonN.webp']) return Promise.resolve(null); const one = n => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = url(n); });
  return Promise.race([Promise.all([one('lab/cannonA.webp'), one('lab/cannonN.webp')]).then(a => ({ a: a[0], n: a[1], meta: m }), () => null), new Promise(ok => setTimeout(() => ok(null), 12000))]);
}
window.KBS = { load, loadLab, J, url, get prog() { return prog; }, snd: { play, syn, layer, loop, bgm, duck, hush, wake, open, setOn, get on() { return S.on; }, S } };
})();
