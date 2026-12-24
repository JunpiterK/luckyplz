/* 10분 사건부 시즌 1 — bits: 여러 놀이가 함께 쓰는 작은 부품(손목시계·얼굴 동그라미·소품 조각).
   그림(p_watches 등)이 있으면 그림을, 없으면 코드로 그린 것을 쓴다. */
(function () {
  'use strict';
  var MYS = window.MYS, S = MYS && MYS.s1; if (!S || !S.D) return;
  var el = S.el;

  /* ── 손목시계 ── kind 0 정각의 2만 원짜리(흰 판·검은 끈) 1 놋쇠·갈색 2 네모·남색 3 금시계 4 작은 은시계·붉은 끈 5 잠수시계·초록 끈
     var w = S.watch(0); host.appendChild(w.e); w.set(초);  폭은 CSS(.s1-watch{width})로 정한다. 세로는 폭의 1.5배 */
  var K = [
    { strap: '#1d1f2b', rim: '#aab2bd', face: '#f7f3e8', ink: '#1a1c2e', r: 27 },
    { strap: '#6b3f22', rim: '#b98a3a', face: '#f0e3c2', ink: '#3a2612', r: 26 },
    { strap: '#26365e', rim: '#8e98a8', face: '#eef0ee', ink: '#1a1c2e', r: 25, sq: 1 },
    { strap: '#c9983a', rim: '#e2b64f', face: '#fbf4dc', ink: '#3a2a10', r: 28, gold: 1 },
    { strap: '#7d2333', rim: '#c7ccd3', face: '#f6f1ea', ink: '#33222a', r: 20 },
    { strap: '#2f5a44', rim: '#3a4048', face: '#e8ead8', ink: '#15171f', ai: '#f3e9d2', r: 27, thick: 1 }
  ];
  function svg(k) {
    var c = K[k] || K[0], r = c.r, x = 50, y = 75, s = '<svg viewBox="0 0 100 150" aria-hidden="true">', w = r * 1.02, sw = r * 0.78;
    s += '<path d="M' + (x - sw / 1.35) + ' 6 q' + sw / 1.35 + ' -7 ' + sw * 2 / 1.35 + ' 0 L' + (x + w * 0.86) + ' ' + (y - r * 0.6) + ' H' + (x - w * 0.86) + ' Z M' + (x - w * 0.86) + ' ' + (y + r * 0.6) + ' H' + (x + w * 0.86) + ' L' + (x + sw / 1.35) + ' 145 q' + -sw / 1.35 + ' 6 ' + -sw * 2 / 1.35 + ' 0 Z" fill="' + c.strap + '" stroke="#12142a" stroke-width="1.6" stroke-linejoin="round"/>';
    if (c.gold) for (var i = 0; i < 5; i++) s += '<path d="M' + (x - 17) + ' ' + (16 + i * 7) + ' h34 M' + (x - 17) + ' ' + (108 + i * 7) + ' h34" stroke="#8a611b" stroke-width="1.3"/>';
    s += '<path d="M' + (x + r + 2) + ' ' + (y - 3) + ' h5 v6 h-5 z" fill="' + c.rim + '" stroke="#12142a" stroke-width="1.2"/>';
    s += c.sq ? '<rect x="' + (x - r - 4) + '" y="' + (y - r - 4) + '" width="' + (r + 4) * 2 + '" height="' + (r + 4) * 2 + '" rx="7" fill="' + c.rim + '" stroke="#12142a" stroke-width="1.8"/><rect x="' + (x - r) + '" y="' + (y - r) + '" width="' + r * 2 + '" height="' + r * 2 + '" rx="4" fill="' + c.face + '"/>'
      : '<circle cx="' + x + '" cy="' + y + '" r="' + (r + (c.thick ? 7 : 4.5)) + '" fill="' + c.rim + '" stroke="#12142a" stroke-width="1.8"/><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c.face + '" stroke="rgba(18,20,42,.35)" stroke-width="1"/>';
    return s + '<g transform="translate(' + (x - r) + ' ' + (y - r) + ') scale(' + r / 50 + ')">' + S.ticks({ ink: c.ink }) + '<g class="h"></g></g></svg>';
  }
  /* p_watches: 3열 2행. meta.prop.watches.cells[k] = [왼쪽, 위, 폭, 높이, 판 가운데 x, 판 가운데 y, 판 반지름(칸 폭 기준)] (모두 0~1) */
  S.watch = function (kind, v) {
    var m = (S.meta.prop || {}).watches, c = m && m.cells && m.cells[kind], a = S.art('p_watches'), e = el('i', { class: 's1-watch k' + kind + (c && a ? ' art' : '') }), last = null, g, k = K[kind] || K[0];
    if (c && a) {
      e.style.aspectRatio = (c[2] * a.w) + '/' + (c[3] * a.h);
      e.innerHTML = '<i class="p" style="background-image:url(&quot;' + S.url('p_watches') + '&quot;);background-size:' + 100 / c[2] + '% ' + 100 / c[3] + '%;background-position:' + c[0] / (1 - c[2]) * 100 + '% ' + c[1] / (1 - c[3]) * 100 + '%"></i><svg class="d" viewBox="0 0 100 100" style="left:' + (c[4] - c[6]) * 100 + '%;width:' + c[6] * 200 + '%;top:' + c[5] * 100 + '%">' + S.ticks({ ink: k.ai || k.ink }) + '<g class="h"></g></svg>';
    } else e.innerHTML = svg(kind);
    g = e.querySelector('.h');
    var me = { e: e, kind: kind, set: function (x, o) { x = Math.floor(x + 1e-6); if (x === last) return me; last = x; o = o || {}; o.ink = o.ink || (c && a && k.ai) || k.ink; g.innerHTML = S.hands(x, o); return me; } };
    return v == null ? me : me.set(v);
  };

  /* ── 얼굴 동그라미 ── S.bust('ch','cold') → <i class="s1-bust">. 크기는 CSS(width)로. 그림이 아직 없으면 이름 첫 글자 */
  S.bust = function (who, ex, zoom) {
    var w = S.meta.who[who], id = S.whoArt(who, ex) || S.whoArt(who, Object.keys(w.ex)[0]), a = S.art(id), e = el('i', { class: 's1-bust', 'data-who': who, style: { '--nc': w.c } });
    if (!a) { e.textContent = S.tx(w).slice(0, 1); return e; }
    var cw = zoom || 0.4, ch = cw * a.w / a.h, f = w.face || [0.5, 0.24], x = Math.max(0, Math.min(1, (f[0] - cw / 2) / (1 - cw))), y = Math.max(0, Math.min(1, (f[1] - ch * 0.52) / (1 - ch)));
    e.style.backgroundImage = 'url("' + S.url(id) + '")'; e.style.backgroundSize = 100 / cw + '% auto'; e.style.backgroundPosition = x * 100 + '% ' + y * 100 + '%'; return e;
  };
  /* 소품 그림 한 장을 <img> 로(없으면 null) */
  S.pic = function (id, cls) { var u = S.url(id); return u ? el('img', { class: cls || '', alt: '', src: u, draggable: 'false' }) : null; };

  /* ── 손가락 표시: 처음 한 번 어떻게 움직이는지 보여 준다 ── S.finger(host, [[x,y],[x,y]…](0~1), {ms, loop}) → stop() */
  S.finger = function (host, pts, o) {
    o = o || {}; var e = el('i', { class: 's1-finger', 'aria-hidden': 'true' }), on = true, ms = o.ms || 1100; host.appendChild(e);
    if (!e.animate || S.fast) { e.remove(); return function () {}; }
    var fr = pts.map(function (p, i) { return { left: p[0] * 100 + '%', top: p[1] * 100 + '%', opacity: i === 0 || i === pts.length - 1 ? 0.15 : 1 }; });
    if (pts.length < 3) fr = [fr[0], { left: fr[0].left, top: fr[0].top, opacity: 1, offset: 0.2 }, { left: fr[fr.length - 1].left, top: fr[fr.length - 1].top, opacity: 1, offset: 0.8 }, fr[fr.length - 1]];
    var a = e.animate(fr, { duration: ms, iterations: o.loop || 3, easing: 'ease-in-out' }); a.onfinish = stop;
    function stop() { if (!on) return; on = false; try { a.cancel(); } catch (x) {} e.remove(); }
    return stop;
  };
  MYS.mods.add('s1.bits');
})();
