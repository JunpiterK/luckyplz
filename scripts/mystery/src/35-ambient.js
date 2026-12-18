/* 그룹 미스터리 — views: 살아 있는 장면(가장 싼 것부터).
   1) 창밖 빗줄기 + 10초마다 등대 불빛이 창 안쪽만 쓸고 지나감(파노 픽셀 공간에서 그려 가림막과 정확히 겹친다)
   2) 괘종시계 추(world.clock 이 있을 때만)
   페이지가 숨겨지면 멈추고, prefers-reduced-motion 이면 정지 상태로 둔다. 화면 전체 흔들림은 쓰지 않는다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var V = MYS.views = MYS.views || {};
  var U = V._ = V._ || {};
  function G() { return MYS.data.geom; }
  var A = V.ambient = V.ambient || {};
  var as = { cv: null, g: null, drops: null, key: null, last: 0, frame: 0 };

  /* 창의 파노 픽셀 사각형: 세계 좌표(창 x0..x1, z0..z1, y=방 북쪽 벽)를 그 자리·눈높이에서 본 (요,피치)로 바꾼다 */
  A.windowRect = function (panoId) {
    var gp = G().pano[panoId]; if (!gp) return null;
    var w = G().world, win = w.window, sp = w.spots[gp.spot]; if (!win || !sp) return null;
    var wy = w.room[1], b = (MYS.data.plan && MYS.data.plan.pano) || { ppd: 9, pitchTop: 45 }, top = b.pitchTop == null ? 45 : b.pitchTop;
    var rec = MYS.assets && MYS.assets.rec && MYS.assets.rec(panoId), ppd = rec && rec.w ? rec.w / 360 : (b.ppd || 9);   /* 실제 그림 폭에서(최종 그림은 크기가 다르다) */
    var xs = [], ys = [];
    [[win.x0, win.z0], [win.x1, win.z0], [win.x0, win.z1], [win.x1, win.z1]].forEach(function (c) {
      var dx = c[0] - sp.x, dy = wy - sp.y, dz = c[1] - ((sp.z || 0) + gp.eye), hd = Math.hypot(dx, dy);
      var yaw = Math.atan2(dx, dy) * 180 / Math.PI, pit = Math.atan2(dz, hd) * 180 / Math.PI;
      xs.push((yaw + 180) * ppd); ys.push((top - pit) * ppd);
    });
    var x0 = Math.floor(Math.min.apply(null, xs)), x1 = Math.ceil(Math.max.apply(null, xs)), y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
    if (x1 <= x0 || y1 <= y0) return null;
    return { rect: [x0, y0, x1 - x0, y1 - y0] };
  };

  function reduce() { return U.reduce && U.reduce(); }
  function rnd(i) { var s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

  function lit() {
    var w = MYS.data.case.witness, p = w.patch && w.patch.lit; return p ? { id: p.id, rect: p.rect } : null;
  }

  /* 파노 반복에서 부른다. 창이 보일 때만 ~30fps 로 창 영역을 다시 그려 올린다. 그렸으면 true */
  A.panoTick = function (now, pn) {
    if (reduce() || !pn.compA || !pn.compA.mysDyn) return false;
    var dyn = pn.compA.mysDyn; if (!dyn.win || pn.tr) return false;
    if (now - as.last < (U.lowEnd ? 100 : 33)) return false;   /* 저사양은 10fps */
    /* 창이 화면 안에 있을 때만 */
    var wr = dyn.rect, ppd = pn.compA.width / 360, bp = (MYS.data.plan && MYS.data.plan.pano) || {}, top = bp.pitchTop == null ? 45 : bp.pitchTop;
    var cy = top - (wr[1] + wr[3] / 2) / ppd, yawC = (wr[0] + wr[2] / 2) / ppd - 180;
    var dy = Math.abs(MYS.util.wrapYaw(yawC - pn.yaw)), dp = Math.abs(cy - pn.pitch);
    /* 창의 어느 한 귀퉁이도 시야에 안 걸리면 그리지 않는다(시야 절반 + 창 절반 각도) */
    var vd = V.pano.viewDeg ? V.pano.viewDeg() : { h: 150, v: 150 };
    if (dy > vd.h / 2 + wr[2] / ppd / 2 + 2 || dp > vd.v / 2 + wr[3] / ppd / 2 + 2) return false;
    as.last = now;
    if (!as.cv || as.cv.width !== wr[2] || as.cv.height !== wr[3]) { as.cv = document.createElement('canvas'); as.cv.width = wr[2]; as.cv.height = wr[3]; as.g = as.cv.getContext('2d'); }
    var g = as.g, W = wr[2], H = wr[3], t = now / 1000;
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.drawImage(dyn.base, 0, 0);
    /* 비: 짧은 사선 줄기, 위에서 아래로 흐른다 */
    g.strokeStyle = 'rgba(170,200,235,.38)'; g.lineWidth = 1; g.beginPath();
    for (var i = 0; i < 26; i++) {
      var sp = 0.9 + rnd(i) * 0.9, ph = (t * sp * 0.9 + rnd(i + 40)) % 1, x = (rnd(i + 9) * (W + 20) - 10 + ph * 8) % (W + 10), y = ph * (H + 20) - 10, l = 6 + rnd(i + 3) * 8;
      g.moveTo(x, y); g.lineTo(x - 1.5, y + l);
    }
    g.stroke();
    /* 등대: 10초 주기, 불빛이 왼쪽에서 오른쪽으로 쓸고 지나간다(1.6초) */
    var ph2 = (t % 10) / 1.6;
    if (ph2 < 1) {
      var cxp = -W * .3 + ph2 * W * 1.6, gr = g.createLinearGradient(cxp - W * .35, 0, cxp + W * .35, 0);
      gr.addColorStop(0, 'rgba(255,225,160,0)'); gr.addColorStop(.5, 'rgba(255,225,160,.5)'); gr.addColorStop(1, 'rgba(255,225,160,0)');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      var lp = lit(), im = lp && MYS.assets.get(lp.id);
      if (im && im.img && lp.rect) { g.globalAlpha = Math.sin(ph2 * Math.PI) * .9; g.drawImage(im.img, lp.rect[0] - wr[0], lp.rect[1] - wr[1], lp.rect[2], lp.rect[3]); g.globalAlpha = 1; }
    }
    dyn.layers.forEach(function (l) { g.drawImage(l.img, l.x, l.y, l.w, l.h); });
    V.pano.patch(wr[0], wr[1], as.cv);
    return true;
  };
  A.release = function () { as.cv = null; as.g = null; };

  /* ───────── 스테이지 비: 장면 전체(그림 위·아래 빈 띠까지)를 덮는 얇은 빗줄기 ─────────
     장면이 보이고(1인칭·시트가 아닐 때) 탭이 보일 때만 돈다. 해상도는 절반, 저사양은 10fps·줄기 절반. 움직임 줄이기 설정이면 그리지 않는다. */
  var sr = { cv: null, g: null, raf: 0, last: 0, w: 0, h: 0, n: 0, scene: null, watch: 0 };
  function stageActive() {
    var sc = sr.scene; if (!sc || sc.hidden || sc.classList.contains('pre') || document.hidden || reduce()) return false;
    if (U.st.scene !== 'stage') return false;
    var Sh = MYS.shell, covered = !!(Sh && ((Sh.notebook && Sh.notebook.isOpen && Sh.notebook.isOpen()) || (Sh.accuse && Sh.accuse.isOpen && Sh.accuse.isOpen())));
    return !covered;
  }
  function stageSize() {
    var r = sr.scene.getBoundingClientRect(); if (!r.width) return false;
    var k = U.lowEnd ? 0.33 : 0.5, w = Math.max(60, Math.round(r.width * k)), h = Math.max(60, Math.round(r.height * k));
    if (w !== sr.w || h !== sr.h) { sr.cv.width = w; sr.cv.height = h; sr.w = w; sr.h = h; }
    return true;
  }
  function stageDraw(now) {
    var g = sr.g; if (!g || !stageSize()) return;
    var W = sr.w, H = sr.h, t = now / 1000, n = sr.n;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(170,200,235,.34)'; g.lineWidth = 1; g.beginPath();
    for (var i = 0; i < n; i++) {
      var sp = 0.7 + rnd(i) * 0.8, ph = (t * sp * 0.8 + rnd(i + 40)) % 1, x = (rnd(i + 9) * (W + 30) - 15 + ph * 14) % (W + 15), y = ph * (H + 30) - 15, l = 4 + rnd(i + 3) * 7;
      g.moveTo(x, y); g.lineTo(x - 1.2, y + l);
    }
    g.stroke();
  }
  function stageTick(now) {
    sr.raf = 0;
    if (!stageActive()) return;
    if (now - sr.last >= (U.lowEnd ? 100 : 50)) { sr.last = now; stageDraw(now); }
    sr.raf = requestAnimationFrame(stageTick);
  }
  function stageSync() { if (stageActive()) { if (!sr.raf) sr.raf = requestAnimationFrame(stageTick); } else if (sr.raf) { cancelAnimationFrame(sr.raf); sr.raf = 0; } }
  A.stageInit = function (scene) {
    if (sr.cv) return;
    sr.scene = scene; sr.n = U.lowEnd ? 22 : 44;
    sr.cv = document.createElement('canvas'); sr.cv.className = 'mys-v-srain'; sr.cv.setAttribute('aria-hidden', 'true');
    sr.g = sr.cv.getContext('2d'); scene.appendChild(sr.cv);
    if (MYS.dev && MYS.dev.reg) MYS.dev.reg('stage.rain', function () { return sr.raf ? sr.cv : null; });
    sr.watch = setInterval(stageSync, 400);
    document.addEventListener('visibilitychange', stageSync);
    MYS.bus.on('view:changed', stageSync);
  };
  A.stageState = function () { return { running: !!sr.raf, w: sr.w, h: sr.h, n: sr.n }; };
  MYS.mods.add('views.ambient');
})();
