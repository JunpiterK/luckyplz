/* 10분 사건부 시즌 1 — moments: 말 없이 보여 주는 세 장면. 대본의 @bg night · @clack · @hook · @witness 가 부른다(65).
   ① trace   어둠 속에서는 '들리는 것'만 그려진다: 피아노 두 손의 음이 두 줄 오선에 찍혀 왼쪽으로 흘러간다(2화).
             위(오른손) 줄이 3초 비는 것이 이 시즌의 범행이다. 화면도 인물도 그걸 짚지 않는다
   ② link    로비 시계를 손으로 끌어 내 화면 시계에 물린다(1화) — 6화에서 되돌릴 것을 자기 손으로 가져온다
   ③ witness 조수(보는 사람)의 화면 시계를 로비 시계와 나란히 세워 초를 맞춰 본다(5화). 같을 수밖에 없다는 것이 단서다 */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.run) return;
  var el = S.el, St = S.stage, T = S.talk, C = S.clock, L = S.L;
  function sec() { return performance.now() / 1000; }

  /* ── ① ── */
  var STEP = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6], cur = null;
  function dia(m) { return STEP[((m % 12) + 12) % 12] + 7 * Math.floor(m / 12); }
  var TR = S.trace = {
    on: function () {
      TR.off(); if (S.fast || !St.d.over) return;
      var cv = el('canvas', { class: 's1-trace', 'aria-hidden': 'true' }), me = cur = { cv: cv, notes: [], marks: [], gapA: 0, gapB: 0, bar: 0, next: 0, g: S.gen, flash: 0 };
      St.d.over.insertBefore(cv, St.d.over.firstChild);
      function put(hand, m, at) { if (hand === 'R' && at > me.gapA && at < me.gapB) return; me.notes.push({ r: hand === 'R', m: m, at: at }); }
      if (S.sound && S.sound.onnote) S.sound.onnote(function (h, m, d) { if (cur !== me) return; if (!me.live) { me.live = true; var n = sec(); me.notes = me.notes.filter(function (q) { return q.at <= n; }); } put(h, m, sec() + d); });
      var W = 0, H = 0, k = 1, x = cv.getContext('2d'), font = 'serif';
      function size() { var r = cv.getBoundingClientRect(); if (!r.width || (Math.round(r.width) === W && Math.round(r.height) === H)) return; W = Math.round(r.width); H = Math.round(r.height); k = Math.min(2, window.devicePixelRatio || 1); cv.width = W * k; cv.height = H * k; font = (getComputedStyle(St.d.root).getPropertyValue('--fb') || 'serif').trim(); }
      (function f() {
        if (cur !== me || me.g !== S.gen || !cv.isConnected) { if (cur === me) TR.off(true); return; }
        requestAnimationFrame(f); size(); if (!W) return;
        var t = sec(), sp = Math.max(6.6, Math.min(10.5, W * 0.0205)), X1 = W * 0.8, v = Math.min(W, 620) * 0.14, yR = sp * 5.2, yL = sp * 15, i, n, ev;
        /* 소리가 꺼져 있거나 아직 잠겨 있으면 같은 악보를 화면 혼자 넘긴다 */
        if (!(S.sound && S.sound.live && S.sound.live())) {
          me.live = false; if (me.next < t - 1) me.next = t + 0.05;
          while (S.sound && S.sound.bar && me.next < t + 0.6) { ev = S.sound.bar('60', me.bar++, me.next, 1); for (i = 0; i < ev.length; i++) put(ev[i].hand, ev[i].m, ev[i].t); me.next += 4; }
        }
        x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W, H); x.lineWidth = 1;
        [yR, yL].forEach(function (y0) { for (i = 0; i < 5; i++) { x.fillStyle = 'rgba(255,227,166,.36)'; x.fillRect(0, y0 + i * sp - 0.5, X1, 1); x.fillStyle = 'rgba(255,227,166,.13)'; x.fillRect(X1, y0 + i * sp - 0.5, W - X1, 1); } });
        /* 바늘: 지금 */
        me.flash *= 0.93; var gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,214,130,0)'); gr.addColorStop(0.5, 'rgba(255,214,130,' + (0.5 + me.flash * 0.5) + ')'); gr.addColorStop(1, 'rgba(255,214,130,0)'); x.fillStyle = gr; x.fillRect(X1 - 0.8 - me.flash, 0, 1.6 + me.flash * 2, H);
        me.notes = me.notes.filter(function (q, j) { return X1 - (t - q.at) * v > -W * 0.7; });
        /* 울림: 음마다 다음 음까지 이어지는 빛의 띠. 오른손이 비면 띠가 끊긴다 */
        [true, false].forEach(function (rh) {
          var a = me.notes.filter(function (q) { return q.r === rh && q.at <= t; }).sort(function (p1, p2) { return p1.at - p2.at; }), y0 = rh ? yR : yL;
          a.forEach(function (q, j) {
            var e = j + 1 < a.length ? a[j + 1].at : t; if (e - q.at < 0.03) return; if (rh && me.gapB && q.at < me.gapA + 0.06 && e > me.gapA) e = me.gapA + 0.06;
            var xa = X1 - (t - q.at) * v, xb = X1 - (t - e) * v, py = y0 + 4 * sp - (dia(q.m) - (rh ? 37 : 25)) * sp / 2, c = rh ? '255,205,112' : '150,186,255'; if (xb < 0) return;
            var g = x.createLinearGradient(xa, 0, xb, 0); g.addColorStop(0, 'rgba(' + c + ',.55)'); g.addColorStop(1, 'rgba(' + c + ',.16)'); x.fillStyle = g; x.fillRect(xa, py - sp * 0.3, xb - xa, sp * 0.6);
          });
        });
        for (i = 0; i < me.notes.length; i++) {
          n = me.notes[i]; var age = t - n.at; if (age < 0) continue;
          var fr = Math.exp(-age * 3.4), px = X1 - age * v, y0 = n.r ? yR : yL, py = y0 + 4 * sp - (dia(n.m) - (n.r ? 37 : 25)) * sp / 2, up = n.r ? py > y0 + 2 * sp : true;
          x.globalAlpha = Math.min(1, 0.6 + fr) * Math.min(1, Math.max(0, px / (W * 0.16)));
          if (fr > 0.05) { var gl = x.createRadialGradient(px, py, 0, px, py, sp * 3.4); gl.addColorStop(0, 'rgba(255,214,130,' + 0.6 * fr + ')'); gl.addColorStop(1, 'rgba(255,214,130,0)'); x.fillStyle = gl; x.fillRect(px - sp * 3.4, py - sp * 3.4, sp * 6.8, sp * 6.8); }
          if (px < -20) continue; x.fillStyle = x.strokeStyle = fr > 0.4 ? '#fffaf0' : n.r ? '#ffd98a' : '#b9cfff'; x.lineWidth = Math.max(1.1, sp * 0.16);
          var led = n.r ? [y0 - sp, y0 + 5 * sp] : [y0 - sp, y0 + 5 * sp]; if (py < y0 - sp * 0.6) x.fillRect(px - sp, led[0] - 0.5, sp * 2, 1); if (py > y0 + sp * 4.6) x.fillRect(px - sp, led[1] - 0.5, sp * 2, 1);
          x.save(); x.translate(px, py); x.rotate(-0.36); x.scale(1 + fr * 0.4, 1 + fr * 0.4); x.beginPath(); x.ellipse(0, 0, sp * 0.64, sp * 0.45, 0, 0, 6.3); x.fill(); x.restore();
          x.beginPath(); x.moveTo(px + (up ? sp * 0.56 : -sp * 0.56), py); x.lineTo(px + (up ? sp * 0.56 : -sp * 0.56), py + (up ? -sp * 3.2 : sp * 3.2)); x.stroke();
        }
        for (i = 0; i < me.marks.length; i++) {
          var mk = me.marks[i], ag = t - mk.at, mx = X1 - ag * v, e2 = Math.exp(-ag * 5); if (mx < -60) continue;
          x.globalAlpha = Math.min(1, ag * 12) * Math.min(1, Math.max(0, mx / (W * 0.16)));
          x.strokeStyle = 'rgba(243,233,210,' + e2 + ')'; x.lineWidth = 1.6; x.beginPath(); x.arc(mx, yR + 2 * sp, sp * (1 + (1 - e2) * 4), 0, 6.3); x.stroke();
          x.save(); x.translate(mx, yR + 2 * sp); x.rotate(-0.07); x.scale(1 + e2 * 0.5, 1 + e2 * 0.5); x.font = '700 ' + Math.round(sp * 2.3) + 'px ' + font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#f3e9d2'; x.fillText('(' + mk.t + ')', 0, 0); x.restore();
        }
        x.globalAlpha = 1;
      })();
    },
    gap: function (ms) { if (!cur) return; var n = sec(); cur.gapA = n - 0.05; cur.gapB = n + ms / 1000; cur.notes = cur.notes.filter(function (q) { return !q.r || q.at <= n; }); },
    mark: function (t) { if (cur) { cur.marks.push({ t: t, at: sec() }); cur.flash = 1; } },
    off: function (now) { if (!cur) return; var c = cur.cv; cur = null; if (S.sound && S.sound.onnote) S.sound.onnote(null); if (now) c.remove(); else { c.classList.add('leave'); setTimeout(function () { c.remove(); }, 420); } }
  };

  /* ── ② ── */
  S.toy('link', function (api) {
    var host = api.el, chip = S.hud.clock, hr = host.getBoundingClientRect(), dr = St.d.dial.hidden ? null : St.d.dial.getBoundingClientRect(), G = api.geo();
    var x0 = dr ? dr.left + dr.width / 2 - hr.left : G.W * 0.45, y0 = dr ? dr.top + dr.height / 2 - hr.top : G.H * 0.36, s = Math.max(74, (dr ? dr.width : 60) * 1.25), x1, y1, px = x0, py = y0, grab = null, over = false, stop, line, puck;
    S.run.clockShow(true); chip.classList.add('empty'); var cr = chip.getBoundingClientRect(); x1 = cr.left + cr.width / 2 - hr.left; y1 = cr.top + cr.height / 2 - hr.top;
    host.appendChild(line = el('i', { class: 'chain' }));
    host.appendChild(puck = el('button', { type: 'button', class: 'puck', 'aria-label': L('로비 시계', 'Lobby clock'), html: '' })); puck.innerHTML = S.faceSvg(api.args[0]); puck.style.width = puck.style.height = s + 'px'; MYS.dev.reg('toy.link.puck', puck);
    function put(k) {
      puck.style.transform = 'translate(' + (px - s / 2) + 'px,' + (py - s / 2) + 'px) scale(' + (k || 1) + ')';
      var dx = px - x0, dy = py - y0, d = Math.hypot(dx, dy); line.style.cssText = 'left:' + x0 + 'px;top:' + y0 + 'px;width:' + d + 'px;transform:rotate(' + Math.atan2(dy, dx) + 'rad)';
      chip.classList.toggle('near', Math.hypot(px - x1, py - y1) < 120);
    }
    put(); api.hint('로비 시계를 내 시계로 끌어오세요', 'Drag the lobby clock onto yours');
    stop = S.finger(host, [[x0 / G.W, y0 / G.H], [x1 / G.W, (y1 + 14) / G.H]], { ms: 1500, loop: 8 });
    function fly() {
      if (over) return; over = true; stop(); api.unhint(); var ax = px, ay = py, t0 = performance.now(); puck.classList.add('go');
      api.raf(function (t) { if (over === 2) return; var u = Math.min(1, (t - t0) / 300), e = u * u * (3 - 2 * u); px = ax + (x1 - ax) * e; py = ay + (y1 - ay) * e; put(1 - 0.62 * e); if (u >= 1) { over = 2; puck.style.opacity = line.style.opacity = 0; chip.classList.remove('empty', 'near'); api.vib(20); api.done(); } });
      api.sfx('tick');
    }
    api.on(host, 'pointerdown', function (e) {
      if (over) return; var x = e.clientX - hr.left, y = e.clientY - hr.top; if (Math.hypot(x - px, y - py) > s * 0.9) return;
      grab = { x: x - px, y: y - py, far: 0 }; stop(); puck.classList.add('on'); api.sfx('tag'); try { host.setPointerCapture(e.pointerId); } catch (x2) {} e.preventDefault();
    });
    api.on(host, 'pointermove', function (e) { if (!grab || over) return; px = e.clientX - hr.left - grab.x; py = e.clientY - hr.top - grab.y; grab.far = Math.max(grab.far, Math.hypot(px - x0, py - y0)); put(1.06); if (Math.hypot(px - x1, py - y1) < 46) { grab = null; fly(); } });
    function up() { if (!grab || over) return; var far = grab.far; grab = null; puck.classList.remove('on'); if (far < 12 || py < y0 - (y0 - y1) * 0.4) return fly(); px = x0; py = y0; puck.classList.add('back'); put(); setTimeout(function () { puck.classList.remove('back'); }, 260); }
    api.on(host, 'pointerup', up); api.on(host, 'pointercancel', up);
    api.on(puck, 'click', function (e) { e.stopPropagation(); if (e.detail === 0) fly(); });      // 키보드 Enter
    api.onend(function () { chip.classList.remove('empty', 'near'); stop(); });
    var auto = setTimeout(function () { if (api.alive() && !grab) fly(); }, 9000); api.onend(function () { clearTimeout(auto); });
  });

  /* ── ③ ── */
  S.witness = function () {
    if (S.fast) return S.wait(60);
    var a, b, f, m, ov, root = St.d.root, off;
    ov = el('div', { class: 's1-wit', 'aria-hidden': 'true' }, [el('div', { class: 'in' }, [
      el('i', { class: 'eq', text: '=' }),
      el('div', { class: 'r lob' }, [f = el('i', { class: 'dial' }), a = el('b'), el('span', { text: L('로비 시계', 'Lobby clock') })]),
      el('div', { class: 'r me' }, [m = el('i', { class: 'ph' }), b = el('b'), el('span', { text: L('조수의 화면', 'Your screen') })])
    ])]);
    function put(v) { a.innerHTML = b.innerHTML = S.run.digits(v).replace(/(<i>\d<\/i><i>\d<\/i>)$/, '<s>$1</s>'); f.innerHTML = S.faceSvg(v); m.innerHTML = '<svg viewBox="0 0 100 100">' + S.hands(v, { ink: '#f3e9d2', red: '#f2b441' }) + '</svg>'; }
    put(Math.floor(C.now() + 1e-6)); St.d.over.appendChild(ov); root.classList.add('witting'); S.sfx('flip');
    var g = S.gen; off = MYS.bus.on('s1:sec', function (e) { if (g !== S.gen) { off(); return; } put(e.v); ov.classList.remove('tk'); void ov.offsetWidth; ov.classList.add('tk'); S.sfx('tick'); });
    return T.gate(1100, 3700).then(function () { off(); ov.classList.add('leave'); root.classList.remove('witting'); setTimeout(function () { ov.remove(); }, 240); return S.wait(160); });
  };
  MYS.mods.add('s1.moments');
})();
