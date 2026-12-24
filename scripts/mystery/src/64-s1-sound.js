/* 10분 사건부 시즌 1 — sound: 피아노 「10분만」 · 괘종시계 똑딱 · 효과음. 전부 코드로 합성한다(파일 없음).
   S.sound = { wake(), music(mode, mods), sfx(name, arg), gap(ms), hold(bool), mute(bool), muted(), room(bool) }
     music mode: '60' '70' 'true' 'song' 'stop' 'off' 'end' · mods: 'far' 'low'
   구조: Syn(순수 함수 — 음색·효과음·악보, node 에서 그대로 부를 수 있다) → engine(ctx)(어느 AudioContext 에서나) → 페이지 배선.
   좌수는 한 박에 한 번(60 = 화면 시계의 초와 같은 자리, 70 = 2화 (딸깍) 뒤의 7/6 배), 우수만 루바토.
   gap(3000) = 좌수는 그대로, 우수만 정확히 3초 비운다(시즌의 범행 증거). ctx.suspend() 는 쓰지 않는다. */
(function (root) {
  'use strict';

  /* ═════════ 1. 순수 합성 ═════════ */
  var Syn = (function () {
    var PI = Math.PI, TAU = PI * 2, SR = 32000;
    function rand(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; }; }
    function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

    /* ── 피아노: 배음마다 따로 더한다. 비조화성, 배음별 두 단계 감쇠, 1~3줄의 어긋남, 해머 잡음 ── */
    var ZONES = [38, 42, 46, 50, 54, 58, 62, 66, 70, 74, 78, 82, 86];
    function zoneFor(m) { var best = ZONES[0], i; for (i = 1; i < ZONES.length; i++) if (Math.abs(ZONES[i] - m) < Math.abs(best - m)) best = ZONES[i]; return best; }
    function pianoJobs(midi) {
      var f0 = hz(midi), k = (midi - 38) / 48, dur = 4.2 - 2.0 * k, n = Math.floor(dur * SR), out = new Float32Array(n), jobs = [];
      var B = 0.00007 * Math.pow(2, (midi - 48) / 19), tau0 = 2.5 - 1.8 * k, N = Math.max(5, Math.min(16, Math.floor(7600 / f0))), r = rand(midi * 977);
      function partial(p, fr, amp, tf, ts, mix, ph) {
        jobs.push(function () {
          var w = TAU * fr / SR, c = 2 * Math.cos(w), s1 = Math.sin(ph - w), s2 = Math.sin(ph - 2 * w), s, i;
          var e1 = amp * mix, e2 = amp * (1 - mix), k1 = Math.exp(-1 / (tf * SR)), k2 = Math.exp(-1 / (ts * SR));
          for (i = 0; i < n; i++) { s = c * s1 - s2; s2 = s1; s1 = s; out[i] += s * (e1 + e2); e1 *= k1; e2 *= k2; if ((i & 1023) === 0 && e1 + e2 < 0.00006) break; }
        });
      }
      for (var p = 1; p <= N; p++) {
        var fr = p * f0 * Math.sqrt(1 + B * p * p); if (fr > SR * 0.44) break;
        /* 해머가 줄의 1/8 자리를 때린다 + 낮은 음은 기본음이 상대적으로 약하다(울림판) */
        var amp = (0.25 + 0.75 * Math.abs(Math.sin(PI * p / 8.3))) / Math.pow(p, 1.25 + 0.5 * k);
        if (p === 1) amp *= Math.min(1, 0.45 + fr / 300);
        var ts = tau0 / (1 + 0.32 * (p - 1)), tf = ts * 0.22, strings = p <= 4 ? 3 : p <= 8 ? 2 : 1;
        for (var u = 0; u < strings; u++) {
          var det = strings === 1 ? 0 : (u === 0 ? 0 : u === 1 ? 0.55 : -0.43) * (1 + 0.15 * r());
          partial(p, fr * Math.pow(2, det / 1200 * (p === 1 ? 1.6 : 1)), amp / strings, tf, ts * (1 + 0.12 * u), 0.62, 0);
        }
      }
      jobs.push(function () {          // 해머(펠트+나무) 잡음 · 붙임 · 끝 다듬기 · 크기 맞춤
        var i, nh = Math.floor(0.03 * SR), lp = 0, lp2 = 0, a = 1 - Math.exp(-TAU * Math.min(5200, 900 + f0 * 4) / SR), x;
        for (i = 0; i < nh; i++) { x = r(); lp += (x - lp) * a; lp2 += (lp - lp2) * a; out[i] += lp2 * 0.32 * Math.exp(-i / (0.006 * SR)); }
        var na = Math.floor((0.006 - 0.0035 * k) * SR); for (i = 0; i < na; i++) out[i] *= 0.5 - 0.5 * Math.cos(PI * i / na);
        var nr = Math.floor(0.25 * SR); for (i = 0; i < nr; i++) out[n - 1 - i] *= i / nr;
        var e = 0, m = Math.floor(0.4 * SR); for (i = 0; i < m; i++) e += out[i] * out[i];
        var g = (0.125 - 0.025 * k) / Math.sqrt(e / m), pk = 0; for (i = 0; i < n; i++) { out[i] *= g; if (Math.abs(out[i]) > pk) pk = Math.abs(out[i]); }
        if (pk > 0.85) for (i = 0; i < n; i++) out[i] *= 0.85 / pk;
      });
      return { out: out, sr: SR, jobs: jobs };
    }
    function piano(midi) { var j = pianoJobs(midi); j.jobs.forEach(function (f) { f(); }); return j.out; }

    /* ── 홀 울림(스테레오 임펄스): 초기 반사 몇 개 + 갈수록 어두워지는 꼬리 ── */
    function irJobs(sr) {
      var n = Math.floor(2.1 * sr), L = new Float32Array(n), R = new Float32Array(n), jobs = [];
      [L, R].forEach(function (d, ch) {
        var r = rand(4241 + ch * 977), lp = 0, step = Math.ceil(n / 8);
        function seg(a) {
          return function () {
            var i, end = Math.min(n, a + step), t, fc;
            for (i = a; i < end; i++) {
              t = i / sr; fc = 1200 + 5200 * Math.exp(-t * 2.6);
              lp += (r() - lp) * Math.min(0.9, TAU * fc / sr);
              d[i] = t < 0.018 ? 0 : lp * Math.exp(-t * 3.5) * Math.min(1, (t - 0.018) * 60);
            }
          };
        }
        for (var a = 0; a < n; a += step) jobs.push(seg(a));
        jobs.push(function () {
          [[0.011, 0.5], [0.019, 0.34], [0.027, 0.3], [0.038, 0.22], [0.053, 0.17]].forEach(function (p, i) { d[Math.floor(p[0] * sr * (ch ? 1.13 : 1))] += (i & 1 ? -1 : 1) * p[1]; });
          var e = 0, i; for (i = 0; i < n; i++) e += d[i] * d[i]; var g = 1 / Math.sqrt(e); for (i = 0; i < n; i++) d[i] *= g;
        });
      });
      return { L: L, R: R, sr: sr, jobs: jobs };
    }

    /* ── 효과음 재료 ── */
    function Buf(sec, seed) { this.d = new Float32Array(Math.ceil(sec * SR)); this.r = rand(seed || 7); this.jobs = []; }   // 울림·잡음 하나가 한 조각(8ms 안)
    /* 울리는 것 하나: f Hz, tau 초, amp. o: bend(끝 주파수 비), att */
    Buf.prototype.mode = function (t0, f, tau, amp, o) {
      o = o || {}; var d = this.d;
      this.jobs.push(function () {
        var i0 = Math.floor(t0 * SR), life = Math.log(Math.max(1.5, Math.abs(amp) * 3000)), n = Math.min(d.length - i0, Math.ceil(tau * life * SR)), na = Math.max(1, Math.floor((o.att || 0.0012) * SR)), i, e = amp, k = Math.exp(-1 / (tau * SR)), w = TAU * f / SR;
        if (o.bend) { var ph = 0, fr = f, bk = Math.pow(o.bend, 1 / (tau * 3 * SR)); for (i = 0; i < n; i++) { ph += TAU * fr / SR; fr *= bk; d[i0 + i] += Math.sin(ph) * e * (i < na ? i / na : 1); e *= k; } return; }
        var c = 2 * Math.cos(w), s1 = Math.sin(-w), s2 = Math.sin(-2 * w), v;
        for (i = 0; i < n; i++) { v = c * s1 - s2; s2 = s1; s1 = v; d[i0 + i] += v * e * (i < na ? i / na : 1); e *= k; }
      });
      return this;
    };
    /* 잡음 한 덩이를 필터에 통과: type 'lp'|'hp'|'bp', f(→f1), q, 길이 dur, att, tau */
    Buf.prototype.noise = function (t0, dur, amp, type, f, q, o) {
      var self = this; o = o || {}; this.jobs.push(function () { self.noiseNow(t0, dur, amp, type, f, q, o); }); return this;
    };
    Buf.prototype.noiseNow = function (t0, dur, amp, type, f, q, o) {
      var d = this.d, i0 = Math.floor(t0 * SR), n = Math.min(d.length - i0, Math.ceil(dur * SR)), att = o.att || 0.001, tau = o.tau || dur / 3, f1 = o.f1 || f;
      var x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2, i, t, x, y, env;
      function coef(fc) { var w = TAU * Math.min(fc, SR * 0.45) / SR, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al; if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -1 - c; b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; } b0 /= a0; b1 /= a0; b2 /= a0; a1 = -2 * c / a0; a2 = (1 - al) / a0; }
      coef(f);
      for (i = 0; i < n; i++) {
        t = i / SR; if (f1 !== f && (i & 63) === 0) coef(f * Math.pow(f1 / f, i / n));
        x = this.r(); y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y;
        env = o.hump ? Math.pow(Math.sin(PI * i / n), o.hump) : (t < att ? t / att : Math.exp(-(t - att) / tau)) * Math.min(1, (n - i) / 80);
        d[i0 + i] += y * env * amp * (o.grain ? 0.35 + 0.65 * Math.abs(Math.sin(t * o.grain + 3 * Math.sin(t * o.grain * 0.37))) : 1);
      }
      return this;
    };
    Buf.prototype.bell = function (t0, f, tau, amp) {
      var b = this; [[0.5, 1.4, 0.35], [1, 1, 1], [1.19, 0.8, 0.5], [1.5, 0.6, 0.3], [2, 0.55, 0.55], [2.74, 0.35, 0.3], [3.76, 0.2, 0.18]].forEach(function (p) { b.mode(t0, f * p[0], tau * p[1], amp * p[2], { att: 0.002 }); b.mode(t0, f * p[0] * 1.0028, tau * p[1], amp * p[2] * 0.4, { att: 0.002 }); });
      return this.noise(t0, 0.012, amp * 0.8, 'bp', f * 4, 1.2);
    };
    Buf.prototype.wood = function (t0, f, amp, tau) { tau = tau || 0.035; return this.mode(t0, f, tau, amp, { bend: 0.93 }).mode(t0, f * 2.32, tau * 0.6, amp * 0.5).mode(t0, f * 4.1, tau * 0.35, amp * 0.25).noise(t0, 0.012, amp * 0.9, 'lp', f * 8, 0.7); };
    Buf.prototype.brass = function (t0, f, amp, tau) { return this.mode(t0, f, tau, amp).mode(t0, f * 1.593, tau * 0.8, amp * 0.6).mode(t0, f * 2.14, tau * 0.55, amp * 0.45).mode(t0, f * 2.92, tau * 0.35, amp * 0.3).noise(t0, 0.006, amp * 1.4, 'hp', 2500, 0.7); };

    /* 이름 → [길이(초), 봉우리, 만드는 법]. 봉우리 = 스피커 앞 크기(음악 봉우리가 0.2~0.3) */
    var SFX = {
      wood: [0.14, 0.14, function (b) { b.wood(0, 520, 1); }],
      type: [0.035, 0.045, function (b) { b.noise(0, 0.02, 1, 'bp', 2600, 2.5).wood(0, 900, 0.25, 0.008); }],
      paper: [0.36, 0.2, function (b) { b.noise(0, 0.2, 1, 'bp', 3800, 0.8, { hump: 1.2, grain: 260, f1: 2400 }).noise(0.14, 0.2, 0.7, 'bp', 2200, 0.8, { att: 0.02, tau: 0.05, grain: 180 }).wood(0.17, 230, 0.25, 0.02); }],
      pen: [0.34, 0.17, function (b) { b.noise(0, 0.3, 1, 'bp', 3200, 2.2, { hump: 0.6, grain: 140, f1: 5200 }).noise(0, 0.01, 0.8, 'hp', 3000, 0.7); }],
      write: [0.36, 0.16, function (b) { [[0, 0.09, 3600], [0.11, 0.07, 4400], [0.2, 0.13, 3000]].forEach(function (s) { b.noise(s[0], s[1], 1, 'bp', s[2], 2, { hump: 0.7, grain: 210 }); }); }],
      pencil: [0.12, 0.11, function (b) { b.noise(0, 0.1, 1, 'bp', 4200, 1.4, { hump: 0.8, grain: 420 }).noise(0, 0.1, 0.35, 'bp', 900, 2, { hump: 0.8 }); }],
      stamp: [0.6, 0.62, function (b) { b.noise(0, 0.02, 0.9, 'lp', 3500, 0.7).mode(0.004, 92, 0.09, 1, { bend: 0.7 }).wood(0.004, 185, 0.8, 0.055).wood(0.006, 410, 0.4, 0.03).noise(0.01, 0.09, 0.4, 'lp', 900, 0.7).wood(0.075, 300, 0.12, 0.02).noise(0.2, 0.18, 0.08, 'bp', 2600, 0.8, { hump: 1 }); }],
      tag: [0.2, 0.22, function (b) { b.wood(0, 640, 0.8, 0.02).noise(0, 0.06, 0.5, 'bp', 3000, 1).wood(0.055, 480, 0.3, 0.018); }],
      tagon: [0.55, 0.26, function (b) { b.noise(0, 0.14, 0.45, 'bp', 2600, 1.5, { hump: 1, f1: 4200, grain: 300 }).wood(0.13, 560, 0.8, 0.025).mode(0.14, 196, 0.07, 0.45).mode(0.15, 1568, 0.11, 0.18).mode(0.21, 2093, 0.13, 0.14); }],
      nope: [0.42, 0.34, function (b) { b.wood(0, 196, 1, 0.05).wood(0.13, 156, 0.9, 0.065); }],
      flip: [0.46, 0.19, function (b) { for (var i = 0, t = 0; i < 9; i++) { b.noise(t, 0.02, 0.6 + 0.4 * (i === 8), 'bp', 2300 + i * 90, 1.8).wood(t, 700 + (i % 2) * 90, 0.35, 0.008); t += 0.028 + i * 0.0035; } b.wood(t, 420, 0.7, 0.02); }],
      hook: [0.45, 0.34, function (b) { b.brass(0, 1480, 0.5, 0.025).brass(0.065, 1180, 1, 0.07).wood(0.065, 260, 0.5, 0.03); }],
      count: [0.7, 0.45, function (b) { b.mode(0, 110, 0.16, 1, { bend: 0.75 }).mode(0, 172, 0.09, 0.5).mode(0, 262, 0.05, 0.3).noise(0, 0.05, 0.45, 'lp', 1400, 0.7); }],
      sting: [1.8, 0.48, function (b) {
        /* 활이 긁히는 짧은 현(반음으로 부딪치는 톱니) + 낮은 피아노 */
        var d = b.d; b.jobs.push(function () { var n = Math.floor(0.55 * SR), fs = [622.3, 659.3, 932.3], ph = [0, 0.3, 0.6], lp = 0, i, j, t, s, env;
        for (i = 0; i < n; i++) { t = i / SR; s = 0; for (j = 0; j < 3; j++) { ph[j] = (ph[j] + fs[j] * (1 + 0.012 * Math.sin(t * 46 + j * 2)) * (1 - 0.06 * t) / SR) % 1; s += ph[j] * 2 - 1; } lp += (s - lp) * 0.55; env = Math.min(1, t / 0.03) * Math.exp(-t * 6); d[i] += lp * env * 0.28; } });
        b.noise(0, 0.3, 0.35, 'bp', 3200, 1.2, { att: 0.02, tau: 0.08, grain: 500 });
        var p = pianoJobs(38); p.jobs.forEach(function (j) { b.jobs.push(j); });
        b.jobs.push(function () { var m = Math.min(p.out.length, d.length - 800), i; for (i = 0; i < m; i++) d[i + 800] += p.out[i] * 1.7 * Math.min(1, (m - i) / 6000); });
      }],
      bell: [2.6, 0.34, function (b) { b.bell(0, 587, 0.8, 1); }],
      bellfar: [3.0, 0.15, function (b) { b.bell(0, 392, 0.95, 1); b.jobs.push(function () { var d = b.d, lp = 0, lp2 = 0, i; for (i = 0; i < d.length; i++) { lp += (d[i] - lp) * 0.2; lp2 += (lp - lp2) * 0.2; d[i] = lp2; } }); }],
      /* 시즌의 범행 소리: 놋쇠 손잡이 '딸―깍'. 앞의 얕은 물림 72ms 뒤에 걸림 + 긴 놋쇠 여운 */
      clack: [0.9, 0.55, function (b) { b.brass(0, 2250, 0.34, 0.012).wood(0, 520, 0.2, 0.012).brass(0.072, 1320, 0.85, 0.045).wood(0.072, 236, 1, 0.045).mode(0.074, 1975, 0.2, 0.16).mode(0.074, 2637, 0.14, 0.08).noise(0.072, 0.02, 0.9, 'lp', 5000, 0.7); }],
      latch: [1.5, 0.6, function (b) { b.brass(0, 900, 0.5, 0.03).brass(0.09, 620, 1, 0.09).wood(0.09, 130, 1, 0.12).mode(0.09, 78, 0.25, 0.8).mode(0.1, 233, 0.45, 0.22).mode(0.1, 311, 0.4, 0.12).noise(0.09, 0.08, 0.5, 'lp', 1800, 0.7); }],
      chicken: [1.7, 0.36, function (b) { var t = 0, i = 0; for (i = 0; i < 30; i++) { b.brass(t, i & 1 ? 2160 : 2090, 0.5 + 0.5 * (i < 26), 0.035).mode(t, 3380, 0.05, 0.3); t += 0.043 + Math.max(0, i - 20) * 0.003; } b.mode(t, 2120, 0.2, 0.5); for (i = 0; i < 6; i++) b.wood(i * 0.11, 340, 0.12, 0.012); }],
      star: [1.3, 0.07, function (b) { b.mode(0, 3136, 0.3, 1, { att: 0.01 }).mode(0, 3141, 0.22, 0.5, { att: 0.01 }).mode(0, 4699, 0.12, 0.2, { att: 0.01 }); }],
      badge: [0.8, 0.4, function (b) { b.wood(0, 190, 1, 0.05).brass(0.002, 1760, 0.55, 0.07).brass(0.11, 1900, 0.2, 0.04).wood(0.11, 260, 0.25, 0.02).brass(0.17, 1850, 0.08, 0.05); }],
      midnight: [4.6, 0.36, function (b) { var fs = [523, 587, 440, 698, 392, 659], off = [0, 0.07, 0.13, 0.19, 0.27, 0.31], i, s; for (s = 0; s < 3; s++) for (i = 0; i < 6; i++) { var t = s * (1.08 + i * 0.012) + off[i]; b.mode(t, fs[i], 0.55, 0.4).mode(t, fs[i] * 2.01, 0.3, 0.2).mode(t, fs[i] * 2.98, 0.16, 0.1).noise(t, 0.008, 0.25, 'bp', fs[i] * 5, 1.5); } }],
      cloth: [0.55, 0.16, function (b) { b.noise(0, 0.5, 1, 'bp', 1300, 0.6, { hump: 1.4, f1: 520 }).noise(0.02, 0.4, 0.35, 'bp', 3800, 0.7, { hump: 2, grain: 90 }); }],
      lightsout: [1.3, 0.38, function (b) { b.brass(0, 1650, 0.55, 0.012).wood(0, 320, 1, 0.025).mode(0.03, 240, 0.3, 0.4, { bend: 0.25, att: 0.03 }).mode(0.03, 360, 0.24, 0.25, { bend: 0.25, att: 0.03 }).mode(0.03, 120, 0.35, 0.3, { bend: 0.35, att: 0.03 }); }],
      lightson: [0.9, 0.28, function (b) { b.brass(0, 1400, 0.6, 0.012).wood(0, 360, 1, 0.022).mode(0.03, 90, 0.35, 0.25, { bend: 2.6, att: 0.2 }).mode(0.03, 180, 0.3, 0.2, { bend: 2.0, att: 0.2 }); }],
      crash: [1.7, 0.5, function (b) { [[0, 1], [0.09, 0.8], [0.17, 0.55], [0.31, 0.65], [0.5, 0.35], [0.62, 0.22], [0.71, 0.12]].forEach(function (h, i) { var f = [410, 637, 523, 780, 468, 701, 588][i]; b.mode(h[0], f, 0.22, 0.45 * h[1], { bend: 0.99 }).mode(h[0], f * 1.71, 0.18, 0.35 * h[1]).mode(h[0], f * 2.63, 0.12, 0.25 * h[1]).mode(h[0], f * 4.2, 0.07, 0.18 * h[1]).noise(h[0], 0.07, 0.8 * h[1], 'bp', 2600 + i * 300, 0.8); }); b.mode(0, 150, 0.12, 0.6, { bend: 0.6 }); }],
      vault: [2.8, 0.55, function (b) { [0, 0.24, 0.48].forEach(function (t, i) { b.brass(t, 520 - i * 60, 0.55, 0.05).wood(t, 130 - i * 8, 0.9, 0.08).noise(t, 0.05, 0.4, 'lp', 1600, 0.7); }); b.noise(0.75, 1.7, 0.55, 'lp', 260, 1.4, { hump: 0.8, grain: 34, f1: 420 }).mode(0.8, 98, 0.6, 0.35, { att: 0.3, bend: 1.12 }).mode(0.82, 147.5, 0.55, 0.2, { att: 0.35, bend: 1.1 }).mode(0.9, 311, 0.3, 0.05, { att: 0.4, bend: 1.25 }).wood(2.28, 92, 1, 0.14).noise(2.28, 0.1, 0.35, 'lp', 700, 0.7); }],
      smallworks: [2.6, 0.3, function (b) { [[0, 1], [0.6, 0.7], [1.25, 0.85]].forEach(function (s, j) { b.noise(s[0], 0.25, 0.3 * s[1], 'bp', 1800, 3, { hump: 1, f1: 3600 }).noise(s[0] + 0.24, 0.12, s[1], 'lp', 2400, 0.7).mode(s[0] + 0.24, 160, 0.06, 0.7 * s[1], { bend: 0.6 }); for (var i = 0; i < 26; i++) { var t = s[0] + 0.3 + Math.abs(b.r()) * 0.75; b.noise(t, 0.012, 0.55 * s[1] * Math.abs(b.r()), 'bp', 3000 + 2500 * Math.abs(b.r()), 1.5); } }); }],
      bigworks: [3.4, 0.085, function (b) { b.noise(0, 1.6, 1, 'bp', 500, 0.9, { hump: 1.6, f1: 1500 }).noise(0.9, 1.7, 0.8, 'bp', 700, 0.9, { hump: 1.6, f1: 1800 }).noise(1.9, 1.5, 0.6, 'bp', 600, 0.8, { hump: 2, f1: 1300 }); }],
      boomfar: [2.8, 0.34, function (b) { [[0, 1], [0.55, 0.6], [1.05, 0.4]].forEach(function (h) { b.mode(h[0], 74, 0.35, h[1], { att: 0.025, bend: 0.75 }).mode(h[0], 128, 0.22, 0.6 * h[1], { att: 0.02, bend: 0.8 }).mode(h[0], 196, 0.14, 0.3 * h[1], { att: 0.02 }).noise(h[0], 0.9, 0.9 * h[1], 'lp', 380, 0.7, { att: 0.04, tau: 0.22 }); }); }],
      /* ── 손놀이가 쓰는 것 ── */
      rustle: [0.16, 0.13, function (b) { b.noise(0, 0.1, 0.8, 'bp', 3400, 1.2, { hump: 0.8, grain: 340 }).mode(0.015, 784, 0.035, 0.45).wood(0.015, 392, 0.25, 0.015); }],
      glint: [0.5, 0.09, function (b) { b.mode(0, 2794, 0.11, 1).mode(0.012, 4186, 0.08, 0.5).mode(0.028, 5588, 0.05, 0.25); }],
      tick: [0.06, 0.07, function (b) { b.wood(0, 1500, 1, 0.006).noise(0, 0.006, 0.6, 'hp', 3500, 0.7); }],
      tickA: [0.11, 0.12, function (b) { b.wood(0, 760, 1, 0.018); }],
      tickB: [0.08, 0.1, function (b) { b.mode(0, 3300, 0.009, 1).mode(0, 5100, 0.006, 0.6).noise(0, 0.004, 0.7, 'hp', 4000, 0.7); }],
      tocktick: [0.12, 1, function (b) { b.wood(0, 1180, 1, 0.012).mode(0, 430, 0.022, 0.35); }],
      candle: [0.4, 0.13, function (b) { b.noise(0, 0.32, 1, 'bp', 420, 0.9, { att: 0.035, tau: 0.08, f1: 1100 }).mode(0.02, 587, 0.08, 0.16, { att: 0.03 }); }],
      clasp: [0.14, 0.24, function (b) { b.noise(0, 0.05, 1, 'lp', 1500, 0.7).mode(0, 230, 0.02, 0.6, { bend: 0.7 }).noise(0.012, 0.03, 0.4, 'bp', 2400, 1); }],
      merge: [1.0, 0.24, function (b) { b.mode(0, 147, 0.2, 0.5, { att: 0.55, bend: 1.5 }).mode(0, 220, 0.2, 0.45, { att: 0.58, bend: 1.0 }).mode(0, 294, 0.22, 0.35, { att: 0.6 }).mode(0, 441.5, 0.2, 0.18, { att: 0.6 }).noise(0, 0.75, 0.25, 'bp', 500, 1, { hump: 2, f1: 2200 }); }],
      swish: [0.45, 0.2, function (b) { b.noise(0, 0.42, 1, 'bp', 600, 1.6, { hump: 1.8, f1: 2600 }); }],
      thud: [0.24, 0.42, function (b) { b.wood(0, 190, 1, 0.028).noise(0, 0.03, 0.5, 'lp', 900, 0.7).wood(0.095, 180, 0.75, 0.028).noise(0.095, 0.03, 0.35, 'lp', 900, 0.7); }],
      ting: [1.1, 0.32, function (b) { b.wood(0, 200, 0.7, 0.025).wood(0.095, 190, 0.5, 0.025).mode(0.1, 1661, 0.3, 0.8).mode(0.1, 1668, 0.26, 0.35).mode(0.1, 2740, 0.16, 0.35).mode(0.1, 4320, 0.08, 0.15); }],
      tear: [0.38, 0.32, function (b) { b.noise(0, 0.3, 0.55, 'bp', 2400, 0.8, { att: 0.01, tau: 0.1, grain: 230 }); for (var i = 0; i < 28; i++) { var t = Math.pow(Math.abs(b.r()), 1.3) * 0.28; b.noise(t, 0.008, 0.4 + Math.abs(b.r()), 'bp', 1800 + 3000 * Math.abs(b.r()), 1.2); } }],
      steam: [1.0, 0.11, function (b) { b.noise(0, 0.95, 1, 'hp', 3200, 0.7, { hump: 1.3, f1: 5200 }); }],
      reveal: [1.6, 0.2, function (b) { b.mode(0, 293.7, 0.5, 0.7, { att: 0.08 }).mode(0, 587.3, 0.45, 1, { att: 0.05 }).mode(0, 589, 0.4, 0.4, { att: 0.05 }).mode(0, 1174.7, 0.25, 0.25, { att: 0.05 }).mode(0, 1760, 0.14, 0.1, { att: 0.05 }); }],
      ripple: [0.3, 0.16, function (b) { b.mode(0, 520, 0.045, 1, { bend: 2.1, att: 0.006 }).mode(0.09, 700, 0.035, 0.4, { bend: 1.9, att: 0.006 }); }],
      claim: [0.5, 0.45, function (b) { b.noise(0, 0.1, 0.7, 'bp', 2400, 0.7, { att: 0.05, tau: 0.02, f1: 900 }).wood(0.075, 150, 1, 0.06).noise(0.075, 0.07, 0.8, 'lp', 2600, 0.7).noise(0.09, 0.2, 0.2, 'bp', 3000, 0.9, { hump: 1, grain: 200 }); }],
      fuse: [0.3, 0.12, function (b) { b.noise(0, 0.26, 0.5, 'hp', 4200, 0.7, { att: 0.01, tau: 0.09, grain: 600 }); for (var i = 0; i < 9; i++) b.noise(Math.abs(b.r()) * 0.22, 0.005, 0.5 + Math.abs(b.r()), 'bp', 3000, 1); }],
      whoosh: [0.3, 0.24, function (b) { b.noise(0, 0.27, 1, 'bp', 450, 1.3, { hump: 1.4, f1: 1900 }); }],
      slash: [0.4, 0.34, function (b) { b.noise(0, 0.24, 1, 'bp', 1400, 0.9, { att: 0.012, tau: 0.09, f1: 6500, grain: 700 }).noise(0.2, 0.08, 0.3, 'hp', 3000, 0.7); }],
      notch: [0.26, 0.42, function (b) { b.brass(0, 640, 0.6, 0.025).wood(0, 160, 1, 0.045).noise(0, 0.03, 0.4, 'lp', 1800, 0.7); }],
      notchS: [0.08, 0.14, function (b) { b.wood(0, 1050, 1, 0.01).brass(0, 2400, 0.25, 0.008); }],
      seal: [0.7, 0.45, function (b) { b.mode(0, 105, 0.09, 1, { bend: 0.75, att: 0.012 }).wood(0.008, 210, 0.6, 0.04).noise(0, 0.14, 0.45, 'lp', 700, 0.7, { att: 0.03, tau: 0.04 }).noise(0.12, 0.3, 0.12, 'bp', 1600, 1, { hump: 1.5, grain: 70 }); }],
      sealoff: [0.3, 0.3, function (b) { b.noise(0, 0.02, 0.8, 'bp', 2200, 1).wood(0, 480, 1, 0.018).noise(0.03, 0.2, 0.3, 'bp', 3200, 0.9, { hump: 1, grain: 160 }); }],
      gear: [0.08, 0.13, function (b) { b.wood(0, 880, 0.8, 0.008).brass(0, 2900, 0.35, 0.006); }],
      lock: [0.45, 0.34, function (b) { b.brass(0, 1650, 0.5, 0.012).brass(0.04, 1240, 1, 0.05).wood(0.04, 300, 0.6, 0.025).mode(0.04, 1661, 0.1, 0.18); }],
      ratio: [2.4, 0.55, function (b) { b.mode(0, 73.4, 0.4, 1, { bend: 0.85 }).mode(0, 146.8, 0.3, 0.7, { bend: 0.93 }).noise(0, 0.08, 0.6, 'lp', 1200, 0.7).wood(0, 180, 0.6, 0.06); [293.7, 440, 587.3, 740, 880, 1174.7].forEach(function (f, i) { b.mode(0.02 + i * 0.018, f, 0.6, 0.3, { att: 0.01 }).mode(0.02 + i * 0.018, f * 1.003, 0.55, 0.16, { att: 0.01 }).mode(0.02 + i * 0.018, f * 2.76, 0.12, 0.07); }); }],
      snap: [1.6, 0.42, function (b) { b.brass(0, 2100, 0.6, 0.02).wood(0, 420, 0.6, 0.02).bell(0.05, 880, 0.4, 0.45); }],
      drop: [0.9, 0.6, function (b) { b.mode(0, 130, 0.16, 1, { bend: 0.5 }).wood(0, 165, 0.8, 0.07).noise(0, 0.1, 0.6, 'lp', 1000, 0.7).brass(0.005, 700, 0.15, 0.08).wood(0.14, 150, 0.2, 0.04); }],
      match: [1.5, 0.3, function (b) { b.noise(0, 0.025, 0.8, 'bp', 2400, 1).wood(0, 520, 0.6, 0.015); [587.3, 880, 1174.7, 1480].forEach(function (f, i) { b.mode(0.07 + i * 0.045, f, 0.4, 0.5 - i * 0.07, { att: 0.006 }).mode(0.07 + i * 0.045, f * 1.0025, 0.35, 0.2); }); }],
      tock: [0.3, 0.2, function (b) { b.wood(0, 330, 1, 0.045).mode(0, 165, 0.05, 0.5); }],
      tockfar: [0.3, 0.08, function (b) { b.mode(0, 300, 0.04, 1, { att: 0.006 }).mode(0, 165, 0.05, 0.6, { att: 0.006 }); }],
      hold: [0.3, 0.34, function (b) { b.wood(0, 210, 1, 0.035).mode(0, 620, 0.03, 0.3).mode(0, 990, 0.02, 0.15).noise(0, 0.04, 0.4, 'lp', 900, 0.7); }],
      lampout: [0.45, 0.15, function (b) { b.noise(0, 0.36, 1, 'lp', 1800, 0.8, { att: 0.025, tau: 0.08, f1: 260 }); }],
      lampon: [0.5, 0.14, function (b) { b.noise(0, 0.42, 1, 'bp', 350, 0.8, { att: 0.1, tau: 0.1, f1: 1700 }).noise(0.05, 0.3, 0.25, 'hp', 3000, 0.7, { hump: 2, grain: 400 }); }],
      hush: [1.7, 0.1, function (b) { b.noise(0, 1.6, 1, 'lp', 1400, 0.7, { att: 0.35, tau: 0.4, f1: 180 }); }],
      starpop: [0.8, 0.06, function (b) { b.mode(0, 2349, 0.2, 1, { att: 0.006 }).mode(0.008, 3520, 0.11, 0.35, { att: 0.006 }); }],
      milky: [2.8, 0.17, function (b) { [146.8, 293.7, 440, 554.4, 740, 880, 1108.7].forEach(function (f, i) { b.mode(i * 0.07, f, 0.9, i ? 0.4 : 0.6, { att: 0.45 }).mode(i * 0.07, f * 1.0035, 0.85, 0.22, { att: 0.5 }); }); }],
      peel: [0.24, 0.26, function (b) { b.noise(0, 0.1, 0.8, 'bp', 2000, 1.2, { att: 0.05, tau: 0.02, f1: 5000, grain: 500 }).noise(0.095, 0.02, 1, 'hp', 2000, 0.7).wood(0.095, 420, 0.5, 0.015); }],
      tally: [0.05, 0.09, function (b) { b.wood(0, 1300, 1, 0.006); }],
      rewindt: [1.0, 0.18, function (b) { for (var i = 0, t = 0; t < 0.92; i++) { b.wood(t, 1500 - t * 900, 0.6, 0.006).noise(t, 0.008, 0.4, 'hp', 2500, 0.7); t += 0.022 + 0.03 * Math.pow(t, 2); } b.noise(0, 0.9, 0.12, 'bp', 2400, 1.4, { hump: 0.6, f1: 800 }); }]
    };
    function sfxJobs(name) {
      var s = SFX[name] || SFX.wood, b = new Buf(s[0], 31 + name.length * 131 + name.charCodeAt(0)), d = b.d;
      s[2](b);
      b.jobs.push(function () {                    // 봉우리 맞추기 + 끝 다듬기
        var i, pk = 0; for (i = 0; i < d.length; i++) if (Math.abs(d[i]) > pk) pk = Math.abs(d[i]);
        var g = pk ? s[1] / pk : 0, nf = Math.min(d.length, 160);
        for (i = 0; i < d.length; i++) d[i] *= g;
        for (i = 0; i < nf; i++) d[d.length - 1 - i] *= i / nf;
      });
      return { out: d, sr: SR, jobs: b.jobs };
    }
    function sfx(name) { var j = sfxJobs(name); j.jobs.forEach(function (f) { f(); }); return j.out; }

    /* ═════════ 2. 악보 「10분만」 — D단조, 4박, 8마디씩 A A' B A'' ═════════
       우수: [음(MIDI), 길이(박)] · 0 = 쉼. 좌수: 한 박에 하나씩 네 음. */
    var R = {
      a: [[[69, 1], [77, 1.5], [76, .5], [74, 1]], [[69, 3], [0, 1]], [[70, 1], [76, 1.5], [74, .5], [70, 1]], [[69, 3], [0, .5], [69, .5]],
          [[72, 1], [81, 1.5], [79, .5], [77, 1]], [[79, 2], [76, 1], [72, 1]]],
      h: [[[74, 1], [70, .5], [72, .5], [74, 1], [67, 1]], [[69, 2], [73, 1], [76, 1]]],                          // 반종지
      c: [[[70, 1], [67, .5], [69, .5], [73, 1.5], [64, .5]], [[74, 3], [0, 1]]],                                  // 마침
      b: [[[77, 1], [79, .5], [81, .5], [81, 2]], [[79, 1], [76, 1], [72, 2]], [[74, 1], [76, .5], [77, .5], [77, 1.5], [74, .5]], [[76, 3], [0, 1]],
          [[77, 1], [76, .5], [74, .5], [81, 2]], [[83, 1.5], [81, .5], [79, 1], [74, 1]], [[79, 1.5], [77, .5], [74, 1], [70, 1]], [[69, 2], [73, .5], [76, .5], [79, 1]]]
    };
    /* 좌수 화음(한 박에 한 음) */
    var L = {
      a: [[38, 57, 53, 57], [46, 57, 53, 57], [43, 58, 52, 58], [45, 57, 53, 57], [41, 57, 53, 60], [40, 55, 52, 60]],
      h: [[43, 58, 55, 50], [45, 57, 55, 61]],
      c: [[40, 55, 45, 55], [38, 57, 50, 45]],
      b: [[41, 57, 53, 60], [45, 57, 52, 60], [46, 58, 53, 62], [48, 55, 52, 60], [38, 57, 53, 62], [43, 59, 55, 62], [40, 58, 55, 62], [45, 57, 55, 61]]
    };
    /* 장조(별 장면): 근음 · 5도 · 8도 · 10도 · 12도 — 넓게 열리는 8분음표 */
    var W = {
      a: [[38, 45, 50, 54, 57], [35, 42, 47, 50, 57], [43, 50, 55, 59, 64], [45, 50, 57, 62, 66], [42, 49, 54, 57, 61], [40, 45, 52, 57, 61]],
      h: [[43, 50, 55, 59, 62], [45, 52, 55, 61, 64]],
      c: [[45, 52, 55, 61, 64], [38, 45, 50, 54, 57]],
      b: [[42, 49, 54, 57, 61], [45, 52, 57, 61, 64], [47, 54, 59, 62, 66], [49, 52, 57, 61, 64], [38, 45, 50, 54, 57], [43, 50, 55, 59, 62], [40, 47, 52, 55, 59], [45, 52, 55, 61, 64]]
    };
    function form(t) { return t.a.concat(t.h, t.a, t.c, t.b, t.a, t.c); }
    var SONG_R = form(R), SONG_L = form(L), SONG_W = form(W), BARS = SONG_R.length;
    /* 끝 카드의 두 마디: Gm6 → D장조(밝게 닫힌다) */
    var END_R = [[[76, 2], [74, 2]], [[78, 4]]], END_L = [[43, 58, 52, 55], [38, 57, 54, 50]];
    function major(m) { var p = m % 12; return p === 5 || p === 0 || p === 10 ? m + 1 : m; }

    /* 한 마디의 음들. t0 = 첫 박 시각, beat = 한 박 초. 우수만 박을 훔쳤다 돌려준다(±70ms, 마디 첫 박과 끝은 제자리) */
    function barEvents(mode, idx, t0, beat) {
      var ev = [], end = mode === 'end', song = mode === 'song', i = end ? Math.min(idx, 1) : idx % BARS, rh = (end ? END_R : SONG_R)[i];
      var sec = i < 8 ? 0 : i < 16 ? 1 : i < 24 ? 2 : 3;
      if (song) {
        var c = SONG_W[i], pat = [0, 1, 2, 3, 4, 3, 2, 1], vel = [0.26, 0.36, 0.5, 0.58][sec];
        pat.forEach(function (k, j) { ev.push({ hand: 'L', t: t0 + j * beat / 2, m: c[k], v: j === 0 ? vel + 0.16 : vel, len: j === 0 ? beat * 4 : beat * 1.6, b: j / 2 }); });
      } else (end ? END_L : SONG_L)[i].forEach(function (m, j) { ev.push({ hand: 'L', t: t0 + j * beat, m: m, v: j === 0 ? 0.55 : 0.4, len: beat * (j === 0 ? 2.2 : 1.25), b: j }); });
      var p = 0, dir = (i % 4 === 1 || i % 4 === 2) ? -1 : 1;
      rh.forEach(function (n) {
        if (n[0]) {
          var rub = end ? 0 : dir * 0.07 * Math.sin(PI * p / 4) * (i % 2 ? 0.8 : 1);
          var top = p === 0 || n[1] >= 1.5, v = (top ? 0.72 : 0.6) + (n[0] - 74) * 0.006 + (i % 8 >= 4 ? 0.05 : 0);
          var m = song ? major(n[0]) : n[0];
          if (song) v = v * [0.74, 0.92, 1.06, 1.18][sec];
          ev.push({ hand: 'R', t: t0 + p * beat + rub, m: m, v: v, len: n[1] * beat + (song ? 0.5 : 0.28), b: p, dur: n[1], oct: song && sec >= 1 });
        }
        p += n[1];
      });
      ev.sort(function (a, b) { return a.t - b.t; });
      return ev;
    }

    return { SR: SR, hz: hz, ZONES: ZONES, zoneFor: zoneFor, pianoJobs: pianoJobs, piano: piano, irJobs: irJobs, SFX: SFX, sfx: sfx, sfxJobs: sfxJobs, barEvents: barEvents, BARS: BARS, major: major };
  })();

  /* ═════════ 3. engine(ctx): 그래프 + 음악 진행. AudioContext·OfflineAudioContext 어느 쪽이든 ═════════ */
  /* o: { clock:()=>({v,rate})|null, now:()=>초 } */
  function engine(ctx, o) {
    o = o || {};
    var E = { piano: {}, fx: {}, ready: false }, queue = [], qt = 0;
    function now() { return o.now ? o.now() : ctx.currentTime; }
    function gain(v, to) { var g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
    function lowpass(f, to) { var b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = 0.5; if (to) b.connect(to); return b; }
    function ramp(p, v, t, tau) { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, tau); }

    /* 마지막 리미터: 0.65 까지는 그대로, 그 위는 둥글게 눌러 -1.1dBFS 를 넘지 않는다(자동 증폭 없음) */
    var shaper = ctx.createWaveShaper(), curve = new Float32Array(2049), i, x, a;
    for (i = 0; i < 2049; i++) { x = (i / 1024 - 1) * 2; a = Math.abs(x); curve[i] = a <= 0.65 ? x : (x < 0 ? -1 : 1) * (0.65 + 0.23 * Math.tanh((a - 0.65) / 0.23)); }
    shaper.curve = curve; shaper.connect(ctx.destination);
    var pre = gain(0.5, shaper), master = gain(1, pre);
    var verb = ctx.createConvolver(); verb.normalize = false; var wet = gain(0.5, master); verb.connect(wet);
    var mDry = gain(1, master), mSend = gain(0.42, verb), far = lowpass(16000); far.connect(mDry); far.connect(mSend);
    var level = gain(1, far), song = gain(1, level);                // song = 지금 곡(끊을 때 통째로 내린다)
    var fxBus = gain(1.3, master), fxSend = gain(0.22, verb); fxBus.connect(fxSend);

    /* ── 버퍼 만들기: 잘게 쪼개서 ── */
    function toBuffer(chs, sr) { var b = ctx.createBuffer(chs.length, chs[0].length, sr); for (var c = 0; c < chs.length; c++) { if (b.copyToChannel) b.copyToChannel(chs[c], c); else b.getChannelData(c).set(chs[c]); } return b; }
    var pending = {};
    function pianoStart(z) { if (!pending[z]) pending[z] = Syn.pianoJobs(z); return pending[z]; }
    function pianoStep(z) {                      // 한 조각. 다 되면 true
      if (E.piano[z]) return true;
      var p = pianoStart(z); if (p.jobs.length) p.jobs.shift()();
      if (p.jobs.length) return false;
      E.piano[z] = toBuffer([p.out], p.sr); delete pending[z]; return true;
    }
    function pianoBuf(z) { while (!pianoStep(z)) {} return E.piano[z]; }
    var fxp = {};
    function fxStep(n) {
      if (E.fx[n]) return true;
      var p = fxp[n] || (fxp[n] = Syn.sfxJobs(n)); if (p.jobs.length) p.jobs.shift()();
      if (p.jobs.length) return false;
      E.fx[n] = toBuffer([p.out], p.sr); delete fxp[n]; return true;
    }
    function fxBuf(n) { while (!fxStep(n)) {} return E.fx[n]; }
    var ir = null;
    function irStep() { if (verb.buffer) return true; if (!ir) ir = Syn.irJobs(ctx.sampleRate); if (ir.jobs.length) { ir.jobs.shift()(); return false; } verb.buffer = toBuffer([ir.L, ir.R], ir.sr); ir = null; return true; }
    (function () {
      var first = ['tag', 'type', 'paper', 'stamp', 'tocktick', 'wood'];
      first.forEach(function (n) { queue.push(function () { return fxStep(n); }); });
      queue.push(irStep);
      [38, 58, 54, 70, 74, 78, 46, 42, 82, 50, 62, 66, 86].forEach(function (z) { queue.push(function () { return pianoStep(z); }); });
      Object.keys(Syn.SFX).forEach(function (n) { if (first.indexOf(n) < 0) queue.push(function () { return fxStep(n); }); });
    })();
    E.prepare = function (budget) {              // budget ms 만큼만. 남은 게 있으면 false
      var t = perf();
      while (queue.length) { if (queue[0]()) queue.shift(); if (perf() - t >= budget) break; }
      return !queue.length;
    };
    E.prepareAll = function () { while (!E.prepare(1e9)) {} };
    E.background = function () {
      if (qt || !queue.length) return;
      (function step() { qt = setTimeout(function () { var done = E.prepare(3); qt = 0; if (!done) step(); }, 12); })();
    };
    function perf() { return typeof performance !== 'undefined' ? performance.now() : 0; }

    /* ── 음 하나 ── */
    function note(dest, m, t, v, len, rel) {
      var z = Syn.zoneFor(m), buf = E.piano[z];
      if (!buf) { var best = null; for (var k in E.piano) if (Math.abs(k - m) <= 7 && (best === null || Math.abs(k - m) < Math.abs(best - m))) best = +k; if (best !== null) { z = best; buf = E.piano[z]; } else buf = pianoBuf(z); }
      var s = ctx.createBufferSource(), f = lowpass(Math.max(Syn.hz(m) * 3.5, 500 + v * v * 6800)), g = gain(0, dest);
      s.buffer = buf; s.playbackRate.value = Math.pow(2, (m - z) / 12); s.connect(f); f.connect(g);
      g.gain.setValueAtTime(v * 0.95, t); g.gain.setTargetAtTime(0.0001, t + len, rel || 0.22);
      s.start(t); s.stop(t + len + (rel || 0.22) * 6);
      var h = { s: s, g: g, t: t, end: t + len + 1.5 };
      s.onended = function () { g.disconnect(); };
      return h;
    }

    /* ── 음악 진행 ── */
    var M = { mode: null, low: false, far: false, bar: 0, next: 0, ev: [], beat: 1, live: [], gap: null, lastR: 0 };
    E.M = M;
    function beatOf(mode) { return mode === '70' ? 6 / 7 : 1; }
    function mix(t, tau) {
      var far_ = M.far, warm = M.mode === 'true', big = M.mode === 'song';
      ramp(far.frequency, far_ ? 900 : warm ? 9000 : 16000, t, tau);
      ramp(mDry.gain, far_ ? 0.45 : 1, t, tau); ramp(mSend.gain, far_ ? 0.85 : warm || big ? 0.6 : 0.42, t, tau);
      ramp(level.gain, (M.low ? 0.76 : 1) * (far_ ? 0.82 : big ? 1.12 : warm ? 1.05 : M.mode === 'end' ? 0.85 : 1) * 1.22, t, tau);
    }
    /* 지금 곡을 tau 로 사라지게 하고 새 통로를 만든다 */
    function cut(t, tau) {
      var old = song; old.gain.setValueAtTime(1, t); old.gain.setTargetAtTime(0.0001, t, tau);
      M.live.forEach(function (h) { if (h.t > t + 0.01) { try { h.s.stop(t); } catch (e) {} h.g.disconnect(); } });
      M.live = []; M.ev = []; M.gap = null;
      song = gain(1, level);
      setTimeout(function () { old.disconnect(); }, (tau * 7 + 1) * 1000);
    }
    /* 화면 시계의 초와 맞춘다: 시각 t 를 시계가 정초를 넘는 때로 */
    function align(t, beat, soft) {
      var c = o.clock && o.clock(); if (!c || Math.abs(c.rate * beat - 1) > 0.02) return t;
      var v = c.v + (t - now()) * c.rate, err = (v - Math.round(v)) / c.rate;
      if (soft && Math.abs(err) <= 0.12) return t - Math.max(-0.035, Math.min(0.035, err));    // 조금 어긋남: 티 안 나게
      return t + (Math.ceil(v - 0.02) - v) / c.rate;                                           // 시계가 옮겨졌다: 다음 정초에
    }
    function begin(mode, t, bar) {
      M.mode = mode; M.bar = bar || 0; M.ev = []; M.beat = beatOf(mode); M.next = t; M.fresh = true;
    }
    E.music = function (mode, mods) {
      mods = [].concat(mods || []);
      var t = now();
      if (mode === 'off') { if (M.mode) cut(t, 0.15); M.mode = null; return; }
      if (mode === 'stop') {
        /* 구절 가운데서 멎는다: 뒤의 음은 없고, 마지막 음의 울림만 1.5초 */
        if (M.mode) {
          var ring = M.live.filter(function (h) { if (h.t <= t + 0.02) return true; try { h.s.stop(t); } catch (e) {} h.g.disconnect(); return false; });
          ring.forEach(function (h) { ramp(h.g.gain, 0.0001, t + 0.05, 0.36); try { h.s.stop(t + 1.7); } catch (e) {} });
          M.live = []; M.ev = []; M.gap = null; M.mode = null;
        }
        return;
      }
      var was = M.mode;
      M.far = mods.indexOf('far') >= 0; M.low = mods.indexOf('low') >= 0;
      if (mode === was) { mix(t, 0.35); return; }
      var tempo = was && was !== 'song' && was !== 'end' && mode !== 'song' && mode !== 'end';
      if (tempo) M.mode = mode;                  // 같은 곡: 다음 마디 첫 박에서 빠르기가 바뀐다
      else { if (was) cut(t, mode === 'end' ? 0.25 : 0.5); M.mode = mode; begin(mode, t + (was ? 0.5 : 0.12)); }
      mix(t, was ? 0.4 : 0.02);
    };
    /* 우수만 ms 동안 비운다(좌수는 그대로) */
    E.gap = function (ms) {
      if (!M.mode) return;
      var t = now() + 0.03, b = t + ms / 1000;
      M.live = M.live.filter(function (h) {
        if (h.hand !== 'R') return true;
        if (h.t >= t - 0.02) { try { h.s.stop(t); } catch (e) {} h.g.disconnect(); return false; }
        ramp(h.g.gain, 0.0001, t, 0.16); return true;
      });
      M.gap = { a: t - 0.02, b: b, m: M.lastR || 74 };
    };
    function play(e) {
      var low = M.low, m = e.m, v = e.v;
      if (e.hand === 'R') {
        if (low) { if (e.dur < 1 && e.b % 1 !== 0) return; m -= 12; }
        M.lastR = m;
      }
      if (low) v *= 0.82;
      var h = note(song, m, e.t, v, e.len, e.hand === 'R' ? 0.2 : 0.26); h.hand = e.hand; M.live.push(h);
      if (E.onnote) E.onnote(e.hand, m, e.t - now());          // 화면의 오선(65b trace)이 실제로 나는 음을 그대로 찍는다
      if (e.oct && !low) { var h2 = note(song, m - 12, e.t + 0.008, v * 0.7, e.len, 0.2); h2.hand = e.hand; M.live.push(h2); }
    }
    /* t0 부터 horizon 초 앞까지 예약 */
    function timed() { return M.mode === '60' || M.mode === '70' || M.mode === 'true'; }
    E.pump = function (horizon) {
      if (!M.mode) return;
      var t = now(), lim = t + horizon, guard = 0, e;
      if (M.live.length > 24) M.live = M.live.filter(function (h) { return h.end > t; });
      /* 첫 예약 때 시계에 맞춘다(잠겨 있는 동안 ctx 시간은 멈춰 있어 미리 맞춰 두면 어긋난다) · 오래 멈췄다 돌아왔을 때도 */
      if (!M.ev.length && (M.fresh || M.next < t - 0.5)) { M.next = Math.max(M.next, t + 0.08); if (timed()) M.next = align(M.next, beatOf(M.mode)); }
      while (guard++ < 2000) {
        if (M.ev.length) {
          e = M.ev[0]; if (e.t >= lim) break; M.ev.shift();
          if (M.gap && e.hand === 'R' && e.t >= M.gap.a && e.t < M.gap.b + 0.13) { M.gap.m = M.low ? e.m - 12 : e.m; continue; }
          if (e.t >= t - 0.06) play(e);
          continue;
        }
        if (M.next >= lim) break;
        if (M.mode === 'end' && M.bar >= 2) { M.mode = null; break; }
        M.beat = beatOf(M.mode);
        if (timed() && !M.fresh) M.next = align(M.next, M.beat, true);
        M.fresh = false;
        M.ev = Syn.barEvents(M.mode, M.bar, M.next, M.beat);
        M.next += 4 * M.beat; M.bar++;
      }
      /* 빈틈이 끝나는 바로 그 순간 우수가 돌아온다 */
      if (M.gap && lim >= M.gap.b + 0.13) { var h = note(song, M.gap.m, M.gap.b, 0.72, M.beat * 1.2, 0.2); h.hand = 'R'; M.live.push(h); if (E.onnote) E.onnote('R', M.gap.m, M.gap.b - now()); M.gap = null; }
    };
    /* 자리 비움·멈춤: 지금 마디를 기억했다가 그 첫 박부터 */
    E.pause = function () { if (!M.mode) return null; var s = { mode: M.mode, bar: Math.max(0, M.bar - 1) }; cut(now(), 0.06); M.mode = null; return s; };
    E.resume = function (s) { if (!s) return; begin(s.mode, now() + 0.15, s.bar); mix(now(), 0.05); };

    /* ── 효과음 ── */
    var last = {};
    E.sfx = function (name, o2) {
      o2 = o2 || {}; var t = now() + 0.004 + (o2.delay || 0);
      if (name === 'noteR' || name === 'noteL') {
        var n = ((o2.n | 0) % 8 + 8) % 8, R_ = name === 'noteR';
        note(fxBus, (R_ ? 69 : 45) + [0, 2, 3, 5, 7, 8, 10, 12][n], t, R_ ? 0.66 : 0.6, R_ ? 0.3 : 0.4, 0.12); return;
      }
      if (!Syn.SFX[name]) name = 'wood';
      if (last[name] != null && Math.abs(t - last[name]) < 0.03) return; last[name] = t;
      var s = ctx.createBufferSource(), g = gain(o2.gain == null ? 1 : o2.gain, fxBus);
      s.buffer = fxBuf(name); s.playbackRate.value = o2.rate || 1; s.connect(g); s.onended = function () { g.disconnect(); }; s.start(t);
    };
    E.mute = function (b) { ramp(master.gain, b ? 0 : 1, now(), 0.02); };
    E.duck = function (v, sec) {                 // 음악(직접음·울림 보내기)을 sec 초 동안 v 배로
      var t = now(); [[mDry.gain, M.far ? 0.45 : 1], [mSend.gain, M.far ? 0.85 : 0.42]].forEach(function (p) { ramp(p[0], p[1] * v, t, 0.04); p[0].setTargetAtTime(p[1], t + sec, 0.5); });
    };
    return E;
  }

  if (typeof module === 'object' && module.exports) { module.exports = { Syn: Syn, engine: engine }; return; }

  /* ═════════ 4. 페이지 배선 ═════════ */
  var MYS = root.MYS, S = MYS && MYS.s1; if (!S) return;
  var AC = root.AudioContext || root.webkitAudioContext;
  var PREF = 'lp_mys_mute';                     // 옛 게임(47-sound.js)과 같은 저장 키
  var ctx = null, E = null, timer = 0, want = null, held = false, paused = null, inRoom = false, gestureAt = -1e9;

  function muted() { var p = MYS.store.get(PREF, null); if (p === 0 || p === 1) return p === 1; return inRoom; }
  function run() { return ctx && ctx.state === 'running'; }
  function resume() { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') { try { var p = ctx.resume(); if (p && p.then) p.then(kick, function () {}); } catch (e) {} } }
  function ensure() {
    if (E) return E;
    if (!AC || muted()) return null;
    try {
      ctx = new AC();
      E = engine(ctx, { clock: function () { var C = S.clock; return !C || C.paused() ? null : { v: C.now(), rate: C.rate() }; } });
    } catch (e) { MYS.dev.err('s1:sound', e); ctx = null; E = null; return null; }
    if (sound._f) E.onnote = sound._f;
    resume(); E.background();
    if (want && !held) E.music(want[0], want[1]);
    kick();
    return E;
  }
  function pump() {
    if (!E || !run() || held || muted() || document.hidden) return;
    try { E.pump(0.24); } catch (e) { MYS.dev.err('s1:pump', e); }
    if (!E.M.mode) { clearInterval(timer); timer = 0; }
  }
  function kick() { if (!E) return; if (E.M.mode && !timer) timer = setInterval(pump, 60); pump(); }

  /* 멈출 때 마디를 기억했다가 같은 곡이면 거기서 잇는다 */
  function keep() { var s = E && E.pause(); if (s) paused = s; }
  function back() {
    if (held || E.M.mode || !want) return;
    if (paused && paused.mode === want[0]) { E.music(want[0], want[1]); E.pause(); E.resume(paused); }
    else E.music(want[0], want[1]);
    paused = null;
  }
  var sound = S.sound = {
    wake: function () { if (!ensure()) return; resume(); E.background(); kick(); },
    music: function (mode, mods) {
      mods = [].concat(mods || []);
      var live = mode !== 'off' && mode !== 'stop';
      want = live && mode !== 'end' ? [mode, mods] : null;
      try {
        if (held) { if (!live || mode === 'end' || (paused && paused.mode !== mode)) paused = null; return; }
        paused = null;
        if (!ensure()) return;
        E.music(mode, mods); resume(); kick();
      } catch (e) { MYS.dev.err('s1:music', e); }
    },
    /* 음이 예약될 때마다 f(손, 음높이, 몇 초 뒤). null 이면 그만 */
    onnote: function (f) { sound._f = f; if (E) E.onnote = f; },
    live: function () { return !!(E && run() && !held && !muted() && E.M.mode); },
    bar: function (mode, n, t, beat) { return Syn.barEvents(mode, n, t, beat); },
    gap: function (ms) { try { if (E && !held && !muted()) { E.gap(ms || 3000); pump(); } } catch (e) { MYS.dev.err('s1:gap', e); } },
    sfx: function (name, arg) {
      try {
        if (!name || muted() || !ensure()) return;
        /* 아직 잠겨 있으면 방금 누른 것만 낸다(쌓였다가 한꺼번에 터지지 않게) */
        if (!run()) { if (performance.now() - gestureAt > 700) return; resume(); }
        var o = {}, toy = S.run && S.run.on && S.run.toy ? S.run.toy.name : '';
        if (name === 'notch' && toy !== 'lever') name = 'notchS';          // 시곗바늘 한 칸 / 손잡이의 덜컥
        else if (name === 'seal' && toy === 'returns') name = 'sealoff';  // 봉랍을 누른다 / 뜯는다
        if (name === 'rustle') o.rate = Math.pow(2, (Math.max(0, Math.min(11, arg | 0)) - 4) / 12);
        else if (name === 'candle') o.rate = Math.pow(2, ((arg | 0) - 3) / 24);
        else if (name === 'lock') o.rate = Math.pow(2, (arg | 0) * 2 / 12);
        else if (name === 'noteR' || name === 'noteL') o.n = arg | 0;
        else if (name === 'type') { o.rate = 0.92 + 0.16 * ((typeN = (typeN + 3) % 7) / 6); }
        else if (name === 'thud' || name === 'starpop' || name === 'gear') o.rate = 1 + 0.05 * (((typeN = (typeN + 3) % 7) - 3) / 3);
        if (name === 'star') { E.duck(0, 1.2); hushT = performance.now() + 1200; }   // 별이 꺼지면 소리도 잠깐 빈다
        E.sfx(name, o);
      } catch (e) { MYS.dev.err('s1:sfx:' + name, e); }
    },
    hold: function (b) {
      b = !!b; if (b === held) return; held = b;
      try {
        if (b) { keep(); return; }
        if (!E || muted()) return;
        back(); resume(); kick();
      } catch (e) { MYS.dev.err('s1:hold', e); }
    },
    mute: function (b) {
      MYS.store.set(PREF, b ? 1 : 0);
      if (b) { if (E) { keep(); E.mute(true); } return; }
      if (!ensure()) return;
      E.mute(false); resume(); back(); kick();
    },
    muted: muted,
    room: function (b) {
      inRoom = !!b; if (!E) return;
      E.mute(muted()); if (muted()) keep(); else { back(); kick(); }
    },
    _engine: engine, _syn: Syn, _state: function () { return { ctx: ctx && ctx.state, mode: E && E.M.mode, bar: E && E.M.bar, want: want && want[0], held: held, muted: muted() }; }
  };
  var typeN = 0, hushT = 0;
  S.sfx = function (n, a) { sound.sfx(n, a); };

  /* 화면 시계의 초 → 아주 작은 괘종시계 똑/딱 */
  MYS.bus.on('s1:sec', function (p) {
    if (!E || !run() || held || muted() || !S.run || !S.run.on || !S.clock.on() || S.clock.paused()) return;
    if (performance.now() < hushT) return;
    var odd = (p && p.v | 0) & 1;
    try { E.sfx('tocktick', { rate: odd ? 0.8 : 1, gain: odd ? 0.03 : 0.037 }); } catch (e) { MYS.dev.err('s1:tick', e); }
  });

  /* iOS: 첫 손길 안에서 깨운다 */
  function onGesture() {
    gestureAt = performance.now();
    if (!ctx) return;
    if (ctx.state !== 'running') { resume(); try { var s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); } catch (e) {} }
  }
  if (root.document) ['pointerdown', 'touchend', 'keydown'].forEach(function (n) { document.addEventListener(n, onGesture, true); });
  MYS.mods.add('s1.sound');
})(typeof window !== 'undefined' ? window : this);
