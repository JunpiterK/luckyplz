/* lprankup.js — 승급과 배치 완료의 큰 연출 (프로토타입용 구현)
 * 새 등급에 올랐거나 배치 경기가 끝났을 때 화면 전체를 한 번 차지한다: 옛 휘장이 빛을 머금고 떨다가 깨지고, 새 휘장이 날개를 펴며 나온다.
 * 누르거나 아무 키나 치면 닫히고, 그냥 두면 7초 뒤에 저절로 닫힌다. 그림 파일 없이 lprank.js 의 휘장과 캔버스만 쓴다.
 *   LPUP.show(res, { calm, snd, onClose })   res 는 LPRANK.placement/duel 의 결과. 승급도 배치 완료도 아니면 false 를 돌려주고 아무것도 하지 않는다
 *     calm: 번쩍임·파편 없이 부드럽게 바뀐다. 화면 흔들림은 이 게임에서 뺐다   snd(name): 'rank.up' 을 깨지는 순간에 부른다
 */
(function (global) {
  'use strict';
  var _t = global._t || function (s) { var a = arguments; return String(s).replace(/\{(\d)\}/g, function (m, d) { return a[+d + 1]; }); };
  var doc = global.document, TAU = Math.PI * 2, FONT = 'Jua, "Noto Sans KR", system-ui, sans-serif';
  var el = null, cv = null, raf = 0, t0 = 0, last = 0, opt = null, res = null, bits = [], rings = [], broke = false, back = null, timer = 0;
  var BREAK = 0.95;                                        /* 깨지는 순간(초) */

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function outBack(u) { var c = 1.9; u -= 1; return 1 + (c + 1) * u * u * u + c * u * u; }
  function outCubic(u) { u = 1 - u; return 1 - u * u * u; }

  function burst(R) {
    var k, a, v, T = global.LPRANK.TIERS[res.tierAfter.index], n = 70 + res.tierAfter.index * 12;
    for (k = 0; k < n; k++) {
      a = Math.random() * TAU; v = R * (2 + Math.random() * 5.5);
      bits.push({ x: Math.cos(a) * R * 0.4, y: Math.sin(a) * R * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - R, r: R * (0.03 + Math.random() * 0.1), rot: a, vr: (Math.random() - 0.5) * 14, life: 0, max: 0.7 + Math.random() * 1.1, h: k % 3 ? T.trim[0] : T.gem[0], s: k % 3 ? T.trim[1] : T.gem[1], l: 55 + Math.random() * 35, dot: k % 2 });
    }
    for (k = 0; k < 3; k++) rings.push({ t: -k * 0.12, h: k === 1 ? T.gem[0] : T.trim[0], s: T.trim[1] });
  }
  function frame(ts) {
    var RK = global.LPRANK, dpr = Math.min(2, global.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight, c = cv.getContext('2d');
    var t, dt, k, b, R, cx, cy, u, a, T, sx = 0, sy = 0, idx, name, fs, bw, by, g, calm = opt.calm;
    raf = global.requestAnimationFrame(frame);
    if (!w || !h) return;
    if (!t0) { t0 = ts; last = ts; }
    t = (ts - t0) / 1000; dt = Math.min(0.05, (ts - last) / 1000); last = ts;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    R = Math.min(w * 0.21, h * 0.135, 120); cx = w / 2; cy = h * 0.42; T = RK.TIERS[res.tierAfter.index];
    if (!broke && t >= BREAK) { broke = true; if (!calm) burst(R); if (opt.snd) opt.snd(); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, w, h);
    a = clamp(t / 0.3, 0, 1);
    g = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.75);
    g.addColorStop(0, broke ? 'hsla(' + T.body[0] + ',70%,14%,' + 0.8 * a + ')' : 'rgba(12,16,34,' + 0.9 * a + ')'); g.addColorStop(1, 'rgba(5,4,16,' + 0.9 * a + ')');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.save(); c.translate(cx + sx, cy + sy);
    if (!broke) {
      if (!calm) {                                         /* 빛이 가운데로 모인다 */
        c.globalCompositeOperation = 'lighter';
        for (k = 0; k < 26; k++) {
          u = (t * 1.5 + k * 0.618) % 1; a = k * 2.4;
          b = R * (3.2 - 2.6 * u);
          c.globalAlpha = u * 0.8 * clamp(t / BREAK, 0, 1); c.strokeStyle = 'hsl(' + T.trim[0] + ',' + T.trim[1] + '%,75%)'; c.lineWidth = 2;
          c.beginPath(); c.moveTo(Math.cos(a) * b, Math.sin(a) * b); c.lineTo(Math.cos(a) * (b + R * 0.35 * u), Math.sin(a) * (b + R * 0.35 * u)); c.stroke();
        }
        c.globalCompositeOperation = 'source-over';
      }
      c.globalAlpha = clamp(t / 0.25, 0, 1) * (calm ? clamp((BREAK - t) / 0.3, 0, 1) : 1);
      u = clamp(t / BREAK, 0, 1);
      RK.drawEmblem(c, 0, 0, R * (calm ? 1 : 1 - 0.14 * u * u), res.justPlaced ? -1 : res.tierBefore.index, t);
    } else {
      u = clamp((t - BREAK) / 0.5, 0, 1);
      if (!calm) {
        c.globalCompositeOperation = 'lighter';
        for (k = 0; k < 18; k++) {                         /* 뒤에서 도는 넓은 빛살 */
          a = t * 0.22 + k * TAU / 18; b = R * (k % 2 ? 3.1 : 4.3) * outCubic(u);
          c.globalAlpha = 0.13 + 0.05 * Math.sin(t * 2 + k); c.fillStyle = 'hsl(' + (k % 2 ? T.trim[0] : T.gem[0]) + ',' + (k % 2 ? T.trim[1] : T.gem[1]) + '%,62%)';
          c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a - 0.09) * b, Math.sin(a - 0.09) * b); c.lineTo(Math.cos(a + 0.09) * b, Math.sin(a + 0.09) * b); c.closePath(); c.fill();
        }
        for (k = 0; k < rings.length; k++) {
          rings[k].t += dt; b = rings[k].t / 0.8;
          if (b <= 0 || b >= 1) continue;
          c.globalAlpha = (1 - b) * 0.8; c.strokeStyle = 'hsl(' + rings[k].h + ',' + rings[k].s + '%,72%)'; c.lineWidth = R * 0.12 * (1 - b) + 1;
          c.beginPath(); c.arc(0, 0, R * (0.8 + 4 * outCubic(b)), 0, TAU); c.stroke();
        }
        c.globalCompositeOperation = 'source-over';
      }
      c.globalAlpha = calm ? u : 1;
      RK.drawEmblem(c, 0, 0, R * (calm ? 1.15 : 0.35 + 0.95 * outBack(u)), res.tierAfter.index, t - BREAK + 0.9);
      c.globalCompositeOperation = 'lighter';
      for (k = bits.length - 1; k >= 0; k--) {
        b = bits[k]; b.life += dt;
        if (b.life > b.max) { bits.splice(k, 1); continue; }
        b.vx *= 1 - 1.8 * dt; b.vy = b.vy * (1 - 1.8 * dt) + R * 3.4 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt;
        c.globalAlpha = Math.min(1, (b.max - b.life) / 0.4); c.fillStyle = 'hsl(' + b.h + ',' + b.s + '%,' + b.l + '%)';
        c.save(); c.translate(b.x, b.y); c.rotate(b.rot); c.beginPath();
        if (b.dot) c.arc(0, 0, b.r * 0.45, 0, TAU); else { c.moveTo(-b.r, b.r * 0.6); c.lineTo(b.r * 1.2, 0); c.lineTo(-b.r * 0.6, -b.r * 0.7); c.closePath(); }
        c.fill(); c.restore();
      }
      if (!calm && t - BREAK < 0.22) { c.globalAlpha = 0.75 * (1 - (t - BREAK) / 0.22); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, R * 5, 0, TAU); c.fill(); }
    }
    c.restore();
    /* 글 */
    c.globalCompositeOperation = 'source-over'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (broke) {
      u = outCubic(clamp((t - BREAK - 0.15) / 0.4, 0, 1));
      c.globalAlpha = u; c.fillStyle = '#ffffff'; fs = Math.min(22, w * 0.056); c.font = '400 ' + fs + 'px ' + FONT;
      c.fillText(res.justPlaced ? _t('Placement Complete') : _t('Promoted!'), cx, cy - R * 2.35 - 8 * (1 - u));
      name = res.label; fs = Math.min(54, w * 0.13); c.font = '400 ' + fs + 'px ' + FONT;
      while (c.measureText(name).width > w * 0.9 && fs > 18) { fs -= 2; c.font = '400 ' + fs + 'px ' + FONT; }
      by = cy + R * 2.05;
      c.lineJoin = 'round'; c.shadowColor = RK.color(res.tierAfter.index, 58); c.strokeStyle = RK.color(res.tierAfter.index, 62); c.lineWidth = fs * 0.12; c.shadowBlur = fs * 0.55 * dpr; c.strokeText(name, cx, by + 10 * (1 - u)); c.shadowBlur = fs * 0.2 * dpr; c.strokeText(name, cx, by + 10 * (1 - u)); c.shadowBlur = 0; c.fillStyle = '#ffffff'; c.fillText(name, cx, by + 10 * (1 - u));      /* 네온 간판 글자 */
      /* 단계 안의 점수 막대 */
      bw = Math.min(260, w * 0.62); b = by + fs * 0.5 + 26; k = outCubic(clamp((t - BREAK - 0.5) / 0.7, 0, 1));
      c.globalAlpha = u * 0.9; c.fillStyle = 'rgba(255,255,255,0.14)'; bar(c, cx - bw / 2, b, bw, 8); c.fillStyle = RK.color(res.tierAfter.index, 62); bar(c, cx - bw / 2, b, Math.max(8, bw * res.tierAfter.progress * k), 8);
      c.globalAlpha = u; c.fillStyle = '#e8eefc'; c.font = '400 17px ' + FONT;
      c.fillText(_t('{0} RP', Math.round(res.tierAfter.rp * k)) + '', cx, b + 26);
      if (res.guard > 0) { c.fillStyle = '#9fb0d0'; c.font = '400 16px ' + FONT; c.fillText(_t('Demotion shield: {0} games', res.guard), cx, b + 48); }
      if (t > BREAK + 1.2) { c.globalAlpha = 0.45 + 0.3 * Math.sin(t * 3); c.fillStyle = '#ffffff'; c.font = '400 17px ' + FONT; k = h - Math.max(28, h * 0.06); if (k < b + (res.guard > 0 ? 74 : 52)) { c.textAlign = 'right'; c.fillText(_t('Tap to continue'), w - 22, h - 26); c.textAlign = 'center'; } else c.fillText(_t('Tap to continue'), cx, k); }      /* 누운 폰: 점수 글과 겹치면 오른쪽 아래로 */
    }
  }
  function bar(c, x, y, w, h) { var r = h / 2; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.fill(); }

  function onKey(e) { if (!el || e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return; e.stopPropagation(); e.preventDefault(); tap(); }     /* 새로 고침 같은 브라우저 단축키는 막지 않는다 */
  /* 너무 일찍 눌러 새 등급을 못 보고 닫는 일이 없게, 새 휘장이 나온 뒤부터 닫힌다 */
  function tap() { if (broke && (global.performance.now() - t0) / 1000 > BREAK + 0.6) close(); }
  function show(r, o) {
    if (!doc || !global.LPRANK || !r || !(r.promoted || r.justPlaced)) return false;
    close();
    res = r; opt = o || {}; t0 = 0; broke = false; bits = []; rings = []; back = doc.activeElement;
    el = doc.createElement('div'); el.id = 'lprankup'; el.tabIndex = -1;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', (r.justPlaced ? _t('Placement Complete') : _t('Promoted!')) + ' ' + r.label);
    el.style.cssText = 'position:fixed;inset:0;z-index:70;cursor:pointer;outline:none;touch-action:none';
    cv = doc.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; el.appendChild(cv);
    el.addEventListener('click', tap); doc.body.appendChild(el);
    doc.addEventListener('keydown', onKey, true);
    try { el.focus(); } catch (e) { /* 초점을 줄 수 없는 환경 */ }
    raf = global.requestAnimationFrame(frame);
    timer = global.setTimeout(close, 7000);
    return true;
  }
  function close() {
    var f;
    if (!el) return;
    global.cancelAnimationFrame(raf); global.clearTimeout(timer);
    doc.removeEventListener('keydown', onKey, true);
    if (el.parentNode) el.parentNode.removeChild(el);
    el = null; cv = null; f = opt && opt.onClose; opt = null;
    if (back && back.focus && doc.contains(back)) { try { back.focus(); } catch (e) { /* 초점 되돌리기 실패는 무시 */ } }
    if (f) f();
  }
  global.LPUP = { show: show, close: close, isOpen: function () { return !!el; } };
})(window);
