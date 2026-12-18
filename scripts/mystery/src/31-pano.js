/* 그룹 미스터리 — views: 파노라마 뷰어(WebGL1 + 2D 폴백) · 가림막 합성 · 드래그·관성·핫스팟 (ENGINE.md §7).
   - 파노 = 360° 요 × 피치 +45..−65 의 등장방형 띠(plan.pano). 뷰파인더는 위·아래 바 사이를 채우는 직사각형: 가로 시야는 1x 에서 geom.frame.hfov(75°) 고정,
     세로 시야는 화면 비율을 따른다(띠를 벗어나지 않게 피치를 가둔다). 확대(1x ~ 원본 해상도 한계)는 단추·핀치·휠 — 확대는 보이는 시야만 줄이고 사진 판정(요 허용치)은 그대로다.
   - WebGL 은 쿼드 한 장: 픽셀마다 원근 광선 → (요, 피치) → 텍스처. 폴백은 같은 띠의 크롭(등장방형 선형).
   - 가림막 레이어는 자리에 도착할 때 오프스크린 캔버스에 한 번 합성하고, 그 한 장만 올린다. 판 상태는 compose 안에서만 쓰인다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var V = MYS.views = MYS.views || {};
  var U = V._ = V._ || {};
  var P = V.pano = V.pano || {};
  var el = MYS.ui.el;
  function T(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }
  function G() { return MYS.data.geom; }
  function S() { return MYS.state; }
  var rad = MYS.util.rad, deg = MYS.util.deg, clamp = MYS.util.clamp, wrapYaw = MYS.util.wrapYaw;

  var pn = P._ = {
    built: false, mode: null, glLost: false, open: false, spot: null, eye: null, bin: null, panoId: null,
    yaw: 0, pitch: 0, vy: 0, vp: 0, fs: 1, mix: 0, shA: 0, shB: 0, dirty: true, paused: false, hidden: false, raf: 0, last: 0,
    compA: null, compB: null, texA: null, texB: null, tr: null, anim: null, drag: null, samples: [], rings: [], lookTs: 0,
    ft: [], want: null, gen: 0, relTimer: 0, lookCache: { yaw: 1e9, pitch: 1e9, inFrame: null },
    zt: 1, zc: 1, zanim: null, srcW: 0, ptrs: {}, pinch: null, wantPano: null, failed: null, wantEye: null,
    recov: 0, glRestores: 0, lastInput: 0
  };
  var cache = {}, cacheKeys = [], pend = {};

  /* ───────── 기하 도우미 ───────── */
  function band() { var p = (MYS.data.plan && MYS.data.plan.pano) || {}; return { top: p.pitchTop == null ? 45 : p.pitchTop, bot: p.pitchBottom == null ? -65 : p.pitchBottom, ppd: p.ppd || 9, px: p.px || [3240, 990] }; }
  function frame() { var f = G().frame || {}; return { h: f.hfov || 75, v: f.vfov || 75, tol: f.yawTol || 12, edge: f.edgeDragPx || 20 }; }
  function panoFor(spot, eye) {
    var c = C(), r = S().round, w = c.witness;
    if (spot === w.spot) return { panoId: w.pano, bin: 'toby', eye: 'toby' };
    var slot = null; (c.slots || []).forEach(function (s) { if (s.spot === spot) slot = s; });
    if (!slot) return null;
    var cast = U.castOf(eye), bin = cast ? cast.bin : null;
    if (!bin || !slot.panos[bin]) return null;
    return { panoId: slot.panos[bin], bin: bin, eye: eye, slot: slot.id };
  }
  U.panoFor = panoFor;
  function targetKey(spot) { var w = C().witness; if (spot === w.spot) return 'toby'; var k = null; (C().slots || []).forEach(function (s) { if (s.spot === spot) k = s.id; }); return k; }
  function targetOf(panoId, key) { var gp = G().pano[panoId]; return gp && gp.targets && gp.targets[key] || null; }

  /* ───────── 투영(셰이더와 같은 식) ───────── */
  function vfSize() { return { w: pn.w || 360, h: pn.h || 360 }; }
  function is2d() { return pn.mode === '2d' || pn.glLost; }
  /* 보이는 가로 시야(2D 폴백용 선형 각도). 1x 에서 hfov, 확대하면 줄어든다 */
  function hDeg() { return frame().h * pn.fs / pn.zc; }
  function vDeg2d() { var sz = vfSize(); return hDeg() * sz.h / sz.w; }
  /* 원근 투영의 반폭 탄젠트. 세로는 화면 비율을 따른다(확대 = 탄젠트를 나눔) */
  function tans() {
    var f = frame(), sz = vfSize(), tx = Math.tan(rad(f.h * pn.fs) / 2) / pn.zc;
    return { x: tx, y: tx * sz.h / sz.w };
  }
  function basis() {
    var cy = rad(pn.yaw), cp = rad(pn.pitch);
    return {
      f: [Math.sin(cy) * Math.cos(cp), Math.cos(cy) * Math.cos(cp), Math.sin(cp)],
      r: [Math.cos(cy), -Math.sin(cy), 0],
      u: [-Math.sin(cy) * Math.sin(cp), -Math.cos(cy) * Math.sin(cp), Math.cos(cp)]
    };
  }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  /* (요, 피치) → 뷰파인더 CSS px. 화면 뒤쪽이면 null */
  function project(yaw, pitch) {
    var sz = vfSize();
    if (is2d()) {
      var dx = wrapYaw(yaw - pn.yaw), dy = pitch - pn.pitch, hf = hDeg(), vf = vDeg2d();
      return { x: (dx / hf + .5) * sz.w, y: (.5 - dy / vf) * sz.h, z: 1 };
    }
    var b = basis(), t = tans(), ay = rad(yaw), ap = rad(pitch);
    var d = [Math.sin(ay) * Math.cos(ap), Math.cos(ay) * Math.cos(ap), Math.sin(ap)];
    var z = dot(d, b.f); if (z <= 0.02) return null;
    return { x: (dot(d, b.r) / z / t.x * .5 + .5) * sz.w, y: (.5 - dot(d, b.u) / z / t.y * .5) * sz.h, z: z };
  }
  /* 뷰파인더 CSS px → (요, 피치) */
  function unproject(x, y) {
    var sz = vfSize();
    if (is2d()) return { yaw: wrapYaw(pn.yaw + (x / sz.w - .5) * hDeg()), pitch: pn.pitch - (y / sz.h - .5) * vDeg2d() };
    var b = basis(), t = tans(), sx = (x / sz.w - .5) * 2, sy = (.5 - y / sz.h) * 2, d = [0, 0, 0];
    for (var i = 0; i < 3; i++) d[i] = b.f[i] + sx * t.x * b.r[i] + sy * t.y * b.u[i];
    return { yaw: deg(Math.atan2(d[0], d[1])), pitch: deg(Math.atan2(d[2], Math.hypot(d[0], d[1]))) };
  }
  P.project = project; P.unproject = unproject;
  function degPerPx() {
    var sz = vfSize();
    return is2d() ? hDeg() / sz.w : deg(2 * tans().x / sz.w);
  }
  /* 세로로 보이는 반각(중앙 열 기준 — 원근에서는 중앙 열이 위·아래 한계에 가장 먼저 닿는다) */
  function vHalf() { return is2d() ? vDeg2d() / 2 : deg(Math.atan(tans().y)); }
  function pitchLimits() {
    var b = band(), half = vHalf(), lo = b.bot + half - 1.5, hi = b.top - half + 1.5;
    if (lo > hi) { lo = hi = (b.top + b.bot) / 2; }
    return { lo: lo, hi: hi };
  }
  function clampPitch(p) { var l = pitchLimits(); return clamp(p, l.lo, l.hi); }

  /* ───────── 확대 ───────── */
  /* 원본 해상도 한계: 화면 중앙 1x 의 CSS px/° 와 원본 px/°(= 파노 실제 폭 / 360)의 비. 그 이상 확대하면 원본이 늘어나 흐려진다. 1 아래로는 내리지 않는다 */
  function srcPpd() {
    var rec = pn.wantPano && MYS.assets.rec(pn.wantPano), w = (rec && rec.w) || pn.srcW || band().px[0];
    return w / 360;
  }
  function zoomMax() {
    var f = frame(), w = pn.w || 360, scr = w / (2 * Math.tan(rad(f.h) / 2)) * Math.PI / 180;
    return clamp(srcPpd() / scr, 1, 4);
  }
  /* 단추가 보내는 확대 배율(약 1.8x, 한계가 더 낮으면 한계) */
  var ZBTN = 1.8;
  function zoomBtnTarget() { return Math.max(1, Math.min(ZBTN, zoomMax())); }
  P.zoomMax = zoomMax; P.zoomTarget = zoomBtnTarget;
  P.zoom = function () { return pn.zc; };
  /* 초점(뷰 px)을 고정한 채 배율을 바꾼다(핀치·휠). 단추는 가운데 초점 */
  function zoomAbout(z, fx, fy) {
    z = clamp(z, 1, zoomMax());
    if (Math.abs(z - pn.zc) < 1e-4) return;
    var sz = vfSize(), x = fx == null ? sz.w / 2 : fx, y = fy == null ? sz.h / 2 : fy, before = unproject(x, y);
    pn.zc = pn.zt = z; pn.zanim = null;
    var after = unproject(x, y);
    pn.yaw = wrapYaw(pn.yaw + wrapYaw(before.yaw - after.yaw));
    pn.pitch = clampPitch(pn.pitch + (before.pitch - after.pitch));
    pn.dirty = true; syncZoomUI(); emitLook(true);
  }
  P.setZoom = function (z, anim) {
    if (!pn.open) return;
    z = clamp(z, 1, zoomMax());
    if (anim && !U.reduce()) { pn.zt = z; pn.zanim = { t0: performance.now(), dur: 220, a: pn.zc, b: z }; pn.vy = pn.vp = 0; start(); }
    else zoomAbout(z);
    syncZoomUI();
  };
  P.toggleZoom = function () { P.setZoom(pn.zt > 1.01 ? 1 : zoomBtnTarget(), true); };
  function resetZoom() { pn.zt = pn.zc = 1; pn.zanim = null; pn.pinch = null; syncZoomUI(); }
  /* 폭이 바뀌면 한계도 바뀐다 — 넘은 확대는 끌어내리고 피치를 다시 가둔다 */
  function zoomClamp() {
    var m = zoomMax();
    if (pn.zc > m + 1e-3 || pn.zt > m + 1e-3) { pn.zc = Math.min(pn.zc, m); pn.zt = Math.min(pn.zt, m); pn.zanim = null; }
    pn.pitch = clampPitch(pn.pitch);
    syncZoomUI();
  }
  function fmtZ(z) { return (Math.round(z * 10) / 10).toFixed(1).replace(/\.0$/, ''); }
  function syncZoomUI() {
    if (!pn.zbox) return;
    var m = zoomMax(), show = m >= 1.12;
    pn.zbox.hidden = !show;
    if (!show) return;
    var tg = zoomBtnTarget(), on = pn.zt > 1 + (tg - 1) / 2;
    pn.z1.classList.toggle('sel', !on); pn.z2.classList.toggle('sel', on);
    pn.z1.setAttribute('aria-pressed', on ? 'false' : 'true'); pn.z2.setAttribute('aria-pressed', on ? 'true' : 'false');
    pn.z2.firstChild.textContent = fmtZ(tg) + '×';
    pn.z2.setAttribute('aria-label', T('v.pzIn', { x: fmtZ(tg) }));
  }

  /* ───────── WebGL ───────── */
  var VS = 'attribute vec2 aPos;varying vec2 vP;void main(){vP=aPos;gl_Position=vec4(aPos,0.,1.);}';
  var FS = 'precision highp float;varying vec2 vP;uniform sampler2D uA;uniform sampler2D uB;uniform float uMix;uniform vec2 uCam;uniform vec2 uTan;uniform vec2 uShift;uniform vec2 uBand;' +
    'const float PI=3.14159265358979;const vec3 INK=vec3(.051,.059,.11);' +
    'vec3 samp(sampler2D t,vec3 d,float sh){float yaw=atan(d.x,d.y);float pit=atan(d.z,length(d.xy))+sh;' +
    'float u=yaw/(2.*PI)+.5;float v=(uBand.x-pit)/(uBand.x-uBand.y);' +
    'if(v<0.||v>1.)return INK;return texture2D(t,vec2(u,v)).rgb;}' +
    'void main(){float cy=uCam.x,cp=uCam.y;' +
    'vec3 f=vec3(sin(cy)*cos(cp),cos(cy)*cos(cp),sin(cp));vec3 r=vec3(cos(cy),-sin(cy),0.);vec3 u=vec3(-sin(cy)*sin(cp),-cos(cy)*sin(cp),cos(cp));' +
    'vec3 d=normalize(f+vP.x*uTan.x*r+vP.y*uTan.y*u);' +
    'vec3 a=samp(uA,d,uShift.x);vec3 c=a;if(uMix>0.001){vec3 b=samp(uB,d,uShift.y);c=mix(a,b,uMix);}' +
    'gl_FragColor=vec4(c,1.);}';

  function initGL() {
    if (/[?&]gl=0(&|$)/.test(location.search)) return false;
    var c = pn.glc, gl = null, opt = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    try { gl = c.getContext('webgl', opt) || c.getContext('experimental-webgl', opt); } catch (e) { gl = null; }
    if (!gl) return false;
    var wr = pn.wantPano && MYS.assets.rec(pn.wantPano), need = (wr && wr.w) || pn.srcW || band().px[0];
    if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < need) return false;
    var hp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!hp || hp.precision <= 0) return false;
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { MYS.dev.err('gl', gl.getShaderInfoLog(s)); return null; } return s; }
    var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS); if (!vs || !fs) return false;
    var pg = gl.createProgram(); gl.attachShader(pg, vs); gl.attachShader(pg, fs); gl.linkProgram(pg);
    if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) { MYS.dev.err('gl', gl.getProgramInfoLog(pg)); return false; }
    gl.useProgram(pg);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pg, 'aPos'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    pn.gl = gl; pn.prog = pg; pn.buf = buf; pn.loseExt = gl.getExtension('WEBGL_lose_context');
    pn.u = {}; ['uA', 'uB', 'uMix', 'uCam', 'uTan', 'uShift', 'uBand'].forEach(function (n) { pn.u[n] = gl.getUniformLocation(pg, n); });
    gl.uniform1i(pn.u.uA, 0); gl.uniform1i(pn.u.uB, 1);
    return true;
  }
  function mkTex(canvas) {
    var gl = pn.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    return t;
  }
  function delTex(t) { if (t && pn.gl && !pn.glLost) { try { pn.gl.deleteTexture(t); } catch (e) {} } }

  function useMode() {
    var gl = pn.mode === 'gl' && !pn.glLost;
    /* 컨텍스트를 잃었을 때 GL 캔버스를 display:none 으로 빼면 브라우저가 복원을 미룬다 — 보이는 채로 투명하게 두고 2D 캔버스를 위에 올린다 */
    pn.glc.hidden = pn.mode !== 'gl'; pn.glc.style.opacity = gl ? '' : '0'; pn.c2.hidden = gl;
  }

  /* ───────── 그리기 ───────── */
  function resize() {
    if (!pn.built) return;
    var r = pn.vf.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height), dpr = U.dpr();
    if (!w || !h) { if (!pn.w) { pn.w = pn.h = 360; } return; }
    if (w === pn.w && h === pn.h && dpr === pn.dpr) return;
    pn.w = w; pn.h = h; pn.dpr = dpr;
    pn.glc.width = Math.round(w * dpr); pn.glc.height = Math.round(h * dpr);
    pn.c2.width = Math.round(w * dpr); pn.c2.height = Math.round(h * dpr);
    pn.dirty = true;
    zoomClamp();
  }
  P.resize = resize;

  function render() {
    pn.dirty = false;
    if (!pn.compA) return;
    var f = frame(), b = band();
    if (pn.mode === 'gl' && !pn.glLost && pn.gl) {
      var gl = pn.gl; gl.viewport(0, 0, pn.glc.width, pn.glc.height);
      var t = tans();
      gl.uniform2f(pn.u.uCam, rad(pn.yaw), rad(pn.pitch));
      gl.uniform2f(pn.u.uTan, t.x, t.y);
      gl.uniform2f(pn.u.uShift, rad(pn.shA), rad(pn.shB));
      gl.uniform2f(pn.u.uBand, rad(b.top), rad(b.bot));
      gl.uniform1f(pn.u.uMix, pn.texB ? pn.mix : 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pn.texA);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pn.texB || pn.texA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      var g = pn.g2, W = pn.c2.width, H = pn.c2.height;
      g.globalAlpha = 1; g.fillStyle = '#0d0f1c'; g.fillRect(0, 0, W, H);
      draw2D(g, pn.compA, pn.texB ? 1 - pn.mix : 1, pn.shA, W, H);
      if (pn.compB && pn.texB !== null && pn.mix > 0) draw2D(g, pn.compB, pn.mix, pn.shB, W, H);
      g.globalAlpha = 1;
    }
  }
  function draw2D(g, comp, alpha, shift, W, H) {
    if (!comp || alpha <= 0) return;
    var b = band(), ppd = comp.width / 360, hf = hDeg(), vf = vDeg2d();
    var x0 = (pn.yaw - hf / 2 + 180) * ppd, sw = hf * ppd, pc = pn.pitch + shift;
    var sy = (b.top - (pc + vf / 2)) * ppd, sh = vf * ppd;
    var cutT = Math.max(0, -sy), cutB = Math.max(0, sy + sh - comp.height);
    var srcY = sy + cutT, srcH = sh - cutT - cutB; if (srcH <= 0) return;
    var dy = cutT / sh * H, dh = srcH / sh * H;
    g.globalAlpha = alpha;
    x0 = ((x0 % comp.width) + comp.width) % comp.width;
    if (x0 + sw <= comp.width) g.drawImage(comp, x0, srcY, sw, srcH, 0, dy, W, dh);
    else {
      var w1 = comp.width - x0, d1 = w1 / sw * W;
      g.drawImage(comp, x0, srcY, w1, srcH, 0, dy, d1, dh);
      g.drawImage(comp, 0, srcY, sw - w1, srcH, d1, dy, W - d1, dh);
    }
  }
  /* 현재 보이는 장면에 가림막 레이어를 덧그리지 않는 작은 영역 갱신(날씨 등): ambient 가 부른다 */
  P.patch = function (x, y, canvas) {
    var tgt = pn.texB || pn.texA, comp = pn.compB || pn.compA;
    if (!comp) return;
    if (pn.mode === 'gl' && !pn.glLost && pn.gl && tgt) {
      var gl = pn.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tgt);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    } else { comp.getContext('2d').drawImage(canvas, x, y); }
    pn.dirty = true;
  };

  /* ───────── 합성 ───────── */
  /* 합성본이 아직 살아 있는가: 파노는 전부 불투명이라 가운데 픽셀의 알파가 0 이면 브라우저가 캔버스를 버린 것이다(iOS 는 이벤트 없이 버린다) */
  function cvAlive(cv) {
    if (!cv) return false;
    if (cv.width <= 1 || cv.height <= 1) return false;
    try { return cv.getContext('2d').getImageData(cv.width >> 1, cv.height >> 1, 1, 1).data[3] > 0; } catch (e) { return false; }
  }
  /* 한 장 합성: 필요한 그림 전부(파노 + 두 변형의 레이어 + 패치)를 먼저 받고, 이 판의 변형 레이어만 그린다 */
  P.compose = function (panoId, round) {
    round = round || S().round;
    if (!round || !G().pano[panoId]) return Promise.resolve(null);
    var key = round.seed + ':' + (round.practice ? 1 : 0) + ':' + panoId;
    if (cache[key]) { if (cvAlive(cache[key])) { touch(key); return Promise.resolve(cache[key]); } dropKey(key); }
    if (pend[key]) return pend[key];
    var gp = G().pano[panoId], layers = [];
    (gp.blockers || []).forEach(function (b) {
      var v = MYS.rules.variantAt(round, b.slot), L = b.layers && b.layers[v];
      if (L) layers.push({ id: L.id, rect: L.rect });
    });
    var sh = gp.patches && gp.patches['shadow' + round.K];
    if (sh) layers.push({ id: sh.id, rect: sh.rect, shadow: true });
    var need = [panoId].concat(layers.map(function (l) { return l.id; }));
    return (pend[key] = MYS.assets.load(MYS.assets.panoSet(panoId), { prio: 6 }).then(function () {
      delete pend[key];
      var rs = need.map(function (id) { return MYS.assets.get(id); });
      var rec = MYS.assets.rec(panoId) || { w: band().px[0], h: band().px[1] }, cv = document.createElement('canvas');
      cv.width = rec.w; cv.height = rec.h;
      var g = cv.getContext('2d'); g.drawImage(rs[0].img, 0, 0, rec.w, rec.h);
      var win = V.ambient && V.ambient.windowRect ? V.ambient.windowRect(panoId) : null, dyn = null;
      if (win) {
        var wr = win.rect; dyn = { rect: wr, panoId: panoId, base: document.createElement('canvas'), layers: [] };
        dyn.base.width = wr[2]; dyn.base.height = wr[3];
        dyn.base.getContext('2d').drawImage(cv, wr[0], wr[1], wr[2], wr[3], 0, 0, wr[2], wr[3]);
        dyn.win = win;
      }
      layers.forEach(function (l, i) {
        var im = rs[i + 1].img, r = l.rect;
        g.drawImage(im, r[0], r[1], r[2], r[3]);
        if (dyn) {
          var wr2 = dyn.rect;
          if (r[0] < wr2[0] + wr2[2] && r[0] + r[2] > wr2[0] && r[1] < wr2[1] + wr2[3] && r[1] + r[3] > wr2[1]) dyn.layers.push({ img: im, x: r[0] - wr2[0], y: r[1] - wr2[1], w: r[2], h: r[3] });
        }
      });
      cv.mysDyn = dyn; cv.mysId = panoId;
      /* 못 받은 그림이 끼면 합성본을 기억하지 않는다 — 그 자리에 다시 오면 다시 받는다(자리표시가 영영 남지 않게) */
      if (rs.some(function (x) { return !x || !x.ok; })) { cv.mysFail = true; return cv; }
      cache[key] = cv; cacheKeys.push(key); trim(); startHealth();
      return cv;
    }));
  };
  function dropKey(key) {
    var cv = cache[key]; delete cache[key]; var i = cacheKeys.indexOf(key); if (i >= 0) cacheKeys.splice(i, 1);
    if (cv && cv !== pn.compA && cv !== pn.compB) { cv.width = 1; cv.height = 1; }
  }
  function touch(key) { var i = cacheKeys.indexOf(key); if (i >= 0) { cacheKeys.splice(i, 1); cacheKeys.push(key); } }
  function trim() {
    while (cacheKeys.length > 3) {
      var k = cacheKeys.shift(), cv = cache[k];
      if (cv && (cv === pn.compA || cv === pn.compB)) { cacheKeys.push(k); if (cacheKeys.length <= 3) break; continue; }
      delete cache[k]; if (cv) { cv.width = 1; cv.height = 1; }
    }
  }
  P.forgetRound = function () {
    pf.gen++; clearTimeout(pf.timer); pn.failed = null;
    cacheKeys.forEach(function (k) { var cv = cache[k]; delete cache[k]; if (cv) { cv.width = 1; cv.height = 1; } });
    cacheKeys = [];
    pn.compA = pn.compB = null; delTex(pn.texA); delTex(pn.texB); pn.texA = pn.texB = null;
  };

  /* ───────── 장면 만들기 ───────── */
  P.build = function (scene) {
    if (pn.built) return;
    pn.scene = scene;
    var vf = pn.vf = el('div', { class: 'mys-v-vf', role: 'img', 'aria-label': T('ui.eye') });
    pn.glc = el('canvas'); pn.c2 = el('canvas', { hidden: true });
    pn.g2 = pn.c2.getContext('2d');
    pn.rings = []; pn.ringsEl = el('div', { class: 'mys-v-rings' });
    pn.retEl = el('div', { class: 'mys-v-reticle' });
    pn.retEl.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M8 28V8h20M72 8h20v20M92 72v20H72M28 92H8V72" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>' +
      '<svg class="cross" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v4M8 10v4M2 8h4M10 8h4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>';
    pn.hintEl = el('div', { class: 'mys-v-vfhint', 'aria-live': 'polite' });
    pn.vtxt = el('div', { text: T('v.loadPano') }); pn.vbar = el('i');
    pn.vretry = el('button', { type: 'button', class: 'mys-v-retry', hidden: true }, [el('span', { text: T('v.retry') })]);
    pn.veil = el('div', { class: 'mys-v-veil', hidden: true, role: 'status' }, [el('div', null, [pn.vtxt, pn.vbar, pn.vretry])]);
    pn.flash = el('div', { class: 'mys-v-flash' });
    pn.amb = el('canvas', { class: 'mys-v-amb', 'aria-hidden': 'true' });
    pn.back = el('button', { type: 'button', class: 'mys-v-vbtn back', 'aria-label': T('v.back') }); pn.back.appendChild(U.icon('back', 22));
    pn.pl = el('button', { type: 'button', class: 'mys-v-vbtn pl', 'aria-label': T('v.panL') }); pn.pl.appendChild(U.icon('left', 22));
    pn.pr = el('button', { type: 'button', class: 'mys-v-vbtn pr', 'aria-label': T('v.panR') }); pn.pr.appendChild(U.icon('right', 22));
    /* 확대: 1x | 약 1.8x 두 칸짜리 알약. 숨은 제스처 없이 단추만으로 충분하다(핀치·휠은 덤) */
    pn.z1 = el('button', { type: 'button', class: 'mys-v-pz1', 'aria-label': T('v.pzOut'), 'aria-pressed': 'true' }, [el('span', { text: '1×' })]);
    pn.z2 = el('button', { type: 'button', class: 'mys-v-pz2', 'aria-pressed': 'false' }, [el('span', { text: '1.8×' })]);
    pn.zbox = el('div', { class: 'mys-v-pz', role: 'group', 'aria-label': T('v.pzGroup') }, [U.icon('plus', 18), pn.z1, pn.z2]);
    [pn.glc, pn.c2, pn.amb, pn.ringsEl, pn.retEl, pn.hintEl, pn.flash, pn.veil, pn.back, pn.pl, pn.pr, pn.zbox].forEach(function (n) { vf.appendChild(n); });
    scene.appendChild(vf);
    pn.z1.addEventListener('click', function () { P.setZoom(1, true); });
    pn.z2.addEventListener('click', function () { P.setZoom(zoomBtnTarget(), true); });
    pn.vretry.addEventListener('click', function () { P.retry(); });
    vf.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('pointerdown', function () { pn.lastInput = performance.now(); }, true);
    document.addEventListener('keydown', function () { pn.lastInput = performance.now(); }, true);
    pn.back.addEventListener('click', function () { V.show('stage'); });
    pn.pl.addEventListener('click', function () { P.nudge(-45); });
    pn.pr.addEventListener('click', function () { P.nudge(45); });
    vf.addEventListener('pointerdown', onDown); vf.addEventListener('pointermove', onMove);
    vf.addEventListener('pointerup', onUp); vf.addEventListener('pointercancel', onUp);
    pn.glc.addEventListener('webglcontextlost', function (e) { e.preventDefault(); pn.glLost = true; useMode(); pn.dirty = true; if (U.st.scene === 'pano') flashHint(T('v.glContext')); });
    pn.glc.addEventListener('webglcontextrestored', function () { restoreGL(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) healthCheck('visible'); });
    window.addEventListener('pageshow', function () { healthCheck('pageshow'); });
    MYS.bus.on('lang', function () { pn.vtxt.textContent = T(pn.failed ? 'v.loadFail' : 'v.loadPano'); pn.vretry.firstChild.textContent = T('v.retry'); pn.back.setAttribute('aria-label', T('v.back')); syncZoomUI(); });
    document.addEventListener('keydown', onKey);
    if (V.camera && V.camera.build) V.camera.build(scene, vf);
    pn.built = true; syncZoomUI();
    MYS.dev.reg('vf', function () { return pn.vf; });
    MYS.dev.reg('btn.back', function () { return U.st.scene === 'pano' && !pn.scene.hidden ? pn.back : null; });
    MYS.dev.reg('btn.panL', pn.pl); MYS.dev.reg('btn.panR', pn.pr);
    MYS.dev.reg('btn.pz1', function () { return U.st.scene === 'pano' && !pn.scene.hidden && !pn.zbox.hidden ? pn.z1 : null; });
    MYS.dev.reg('btn.pz2', function () { return U.st.scene === 'pano' && !pn.scene.hidden && !pn.zbox.hidden ? pn.z2 : null; });
    MYS.dev.reg('btn.retry', function () { return pn.scene && !pn.scene.hidden && !pn.vretry.hidden && !pn.veil.hidden ? pn.vretry : null; });
    MYS.dev.reg('hot.window', function () { return ringEl('window'); });
    MYS.dev.reg('hot.tgt', function () { return ringEl('tgt'); });
    resize();
  };
  function ringEl(id) { var r = null; pn.rings.forEach(function (x) { if (x.id === id) r = x; }); return r && r.visible ? r.el : null; }
  function ensureRenderer() {
    if (pn.mode) return;
    pn.mode = initGL() ? 'gl' : '2d';
    useMode(); resize();
    MYS.dev.log('pano renderer', pn.mode);
  }
  function restoreGL() {
    pn.glLost = false;
    var ok = false;
    try { pn.gl = null; ok = initGL(); } catch (e) { ok = false; }
    if (!ok) { pn.mode = '2d'; useMode(); return; }
    pn.mode = 'gl'; pn.glRestores++;
    if (pn.compA) pn.texA = mkTex(pn.compA);
    if (pn.compB && pn.texB) pn.texB = mkTex(pn.compB);
    useMode(); resize(); pn.dirty = true;
    healthCheck('glrestore');
  }
  P.renderer = function () { return pn.glLost ? '2d(lost)' : pn.mode; };

  /* ───────── 열고 닫기 ───────── */
  function flashHint(txt) { pn.hintEl.textContent = txt; pn.hintEl.classList.remove('ok'); }

  P.open = function (o) {
    if (!pn.built) return false;
    ensureRenderer();
    var spot = o.spot, eye = o.eye, info = panoFor(spot, eye);
    if (!info) { var i2 = U.spotInfo(spot); eye = U.defaultEye(spot); info = panoFor(spot, eye); if (!info) return false; }
    var wasOpen = pn.open, prevSpot = pn.spot; U.trace('pano.open ' + spot + ' eye=' + eye + ' was=' + wasOpen);
    clearTimeout(pn.relTimer);
    pn.open = true; pn.spot = spot; pn.eye = info.eye; pn.bin = info.bin; pn.slot = info.slot || null;
    var gp = G().pano[info.panoId], st0 = gp && gp.start || { yaw: 0, pitch: 0 };
    var tgt = targetOf(info.panoId, targetKey(spot));
    var y = o.yaw, p = o.pitch;
    if (y == null) { y = (o.from === 'talk' && tgt) ? tgt.yaw : (wasOpen && prevSpot === spot ? pn.yaw : st0.yaw); p = (o.from === 'talk' && tgt) ? tgt.pitch : (wasOpen && prevSpot === spot ? pn.pitch : st0.pitch); }
    if (o.keepYaw && o.yaw != null) { y = o.yaw; p = o.pitch == null ? st0.pitch : o.pitch; }
    var sameSpot = wasOpen && prevSpot === spot;
    pn.wantPano = info.panoId; pn.wantEye = info.eye;
    if (!sameSpot) resetZoom();            /* 자리를 바꾸면 확대는 1x 로 */
    pn.yaw = wrapYaw(y); pn.pitch = clampPitch(p == null ? 0 : p); pn.vy = pn.vp = 0; pn.anim = null; pn.drag = null; pn.ptrs = {}; pn.pinch = null;
    U.setEyeState(info.eye);
    var fromStage = o.fromView === 'stage';
    var sameSpotSwap = wasOpen && prevSpot === spot;
    if (V.camera && V.camera.mount) { V.camera.mount(spot, info.eye); U.trace('camera.mount'); }
    buildRings(info.panoId);
    S().setAt({ spot: spot, eye: info.eye, yaw: pn.yaw, pitch: pn.pitch });
    U.setView('pano');
    U.showScene('pano', { quick: !!o.quick });
    U.layout(); resize(); zoomClamp();
    if (V.camera && V.camera.sync) V.camera.sync();
    if (fromStage && !wasOpen) {
      pn.vf.classList.add('pre'); void pn.vf.offsetWidth; pn.vf.classList.remove('pre');
      if (!o.quick) { U.diveIn(spot); startFs(0.86, 1, 420); } else pn.fs = 1;
    } else if (!sameSpotSwap) { startFs(0.94, 1, 320); }
    start();
    loadAndSet(info.panoId, !!(wasOpen && pn.compA), true, info.eye);
    MYS.bus.emit('eye:changed', { eye: info.eye, bin: info.bin, same: false });
    emitLook(true);
    return true;
  };

  function startFs(a, b, ms) {
    if (U.reduce()) { pn.fs = b; return; }
    pn.fsAnim = { t0: performance.now(), dur: ms, a: a, b: b }; pn.fs = a; pn.dirty = true;
  }

  /* 그림을 받는 중(덮개가 떠 있음)이거나 못 받았다 — 이때 찍으면 빈 그림이 사진이 된다 */
  P.loading = function () { return !!(pn.veil && !pn.veil.hidden && !pn.veil.classList.contains('out')) || !!pn.failed || !!(pn.panoId && MYS.assets.failed().indexOf(pn.panoId) >= 0); };
  function showVeil(failed) {
    pn.failed = failed ? pn.wantPano : null;
    pn.veil.hidden = false; pn.veil.classList.remove('out');
    pn.vtxt.textContent = T(failed ? 'v.loadFail' : 'v.loadPano');
    pn.vbar.hidden = !!failed; pn.vretry.hidden = !failed;
    pn.veil.classList.toggle('bad', !!failed);
  }
  function loadAndSet(panoId, transition, first, eyeId, silent) {
    var gen = ++pn.gen, ready = MYS.assets.ready(panoId);
    pn.failed = null;
    if (!silent && (!pn.compA || !ready)) showVeil(false);
    return P.compose(panoId, S().round).then(function (cv) {
      if (gen !== pn.gen || !pn.open || !cv) return;
      if (cv.mysFail) {
        /* 못 받았다 — 빈 자리표시 그림을 사진으로 쓰지 않는다. 덮개에 '다시 시도'를 띄운다 */
        showVeil(true);
        if (V.camera && V.camera.sync) V.camera.sync();
        return;
      }
      setPano(cv, transition && !!pn.compA);
      pn.panoId = panoId; pn.failed = null;
      pn.veil.classList.add('out'); pn.vretry.hidden = true; setTimeout(function () { if (gen === pn.gen) pn.veil.hidden = true; }, 320);
      if (V.camera && V.camera.sync) V.camera.sync();
      prefetchAfter(panoId);
    });
  }
  /* 덮개의 '다시 시도' — 실패한 그림만 다시 받고 같은 파노를 다시 올린다 */
  P.retry = function () {
    if (!pn.open || !pn.wantPano) return Promise.resolve();
    var id = pn.wantPano, bad = MYS.assets.panoSet(id).filter(function (x) { return !MYS.assets.ready(x); });
    showVeil(false);
    return MYS.assets.retry(bad).then(function () { return loadAndSet(id, !!pn.compA, false, pn.wantEye, false); });
  };
  function setPano(cv, transition) {
    if (pn.tr) endTransition();
    if (pn.mode === 'gl' && !pn.glLost && pn.gl) {
      if (!pn.compA || !transition) { delTex(pn.texA); pn.texA = mkTex(cv); pn.compA = cv; pn.texB = null; pn.compB = null; pn.mix = 0; pn.shA = pn.shB = 0; }
      else { pn.texB = mkTex(cv); pn.compB = cv; startTransition(); }
    } else {
      if (!pn.compA || !transition) { pn.compA = cv; pn.compB = null; pn.texA = 1; pn.texB = null; pn.mix = 0; pn.shA = pn.shB = 0; }
      else { pn.compB = cv; pn.texB = 1; startTransition(); }
    }
    pn.dirty = true;
  }
  function startTransition() {
    if (U.reduce()) { endTransition(); return; }
    var dir = pn.dirEye || 1;
    pn.tr = { t0: performance.now(), dur: 360, dir: dir };
    pn.mix = 0;
  }
  function endTransition() {
    pn.tr = null;
    if (pn.texB) {
      if (pn.mode === 'gl' && !pn.glLost) delTex(pn.texA);
      pn.texA = pn.texB; pn.texB = null; pn.compA = pn.compB; pn.compB = null;
    }
    pn.mix = 0; pn.shA = pn.shB = 0; pn.dirty = true;
  }

  P.close = function (quiet) {
    if (!pn.built) return;
    var was = pn.open; U.trace('pano.close quiet=' + !!quiet);
    pn.open = false; pn.gen++; pn.anim = null; pn.drag = null; pn.vy = pn.vp = 0;
    if (was && !quiet) S().setAt({ yaw: pn.yaw, pitch: pn.pitch });
    stop();
    clearTimeout(pn.relTimer);
    pn.relTimer = setTimeout(release, quiet ? 0 : 520);
  };
  /* 자리를 떠날 때 GPU 텍스처를 돌려준다(합성 캔버스는 작은 LRU 로 남긴다) */
  function release() {
    if (pn.open) return;
    if (pn.tr) pn.tr = null;
    delTex(pn.texA); delTex(pn.texB); pn.texA = pn.texB = null; pn.compA = pn.compB = null; pn.mix = 0; pn.panoId = null; pn.failed = null;
    if (V.ambient && V.ambient.release) V.ambient.release();
  }
  /* ───────── 미리받기 ───────── */
  /* 지금 연 파노가 올라간 뒤: ① 같은 자리의 다른 눈높이 파노(다음에 가장 눌러 볼 것)를 낮은 우선순위로 ② 사람이 가만히 있고 연결이 여유로울 때만 나머지를 한 장씩.
     절약 모드(saveData)·2G 에서는 ②를 하지 않는다. 판이 바뀌면(forgetRound) 사슬은 끊긴다. 요청은 판 상태를 알리지 않는다(panoSet 은 두 변형 전부). */
  var pf = { timer: 0, gen: 0, round: null };
  function saveData() { var c = navigator.connection; return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))); }
  function panoReady(id) { return MYS.assets.panoSet(id).every(function (x) { return MYS.assets.ready(x); }); }
  function allSlotPanos() {
    var out = []; (C().slots || []).forEach(function (sl) { Object.keys(sl.panos || {}).sort().forEach(function (b) { if (out.indexOf(sl.panos[b]) < 0) out.push(sl.panos[b]); }); });
    return out;
  }
  function otherEyePano(panoId) {
    var r = null; (C().slots || []).forEach(function (sl) { Object.keys(sl.panos || {}).forEach(function (b) { if (sl.panos[b] === panoId) Object.keys(sl.panos).forEach(function (b2) { if (b2 !== b) r = sl.panos[b2]; }); }); });
    return r;
  }
  function prefetchAfter(panoId) {
    var o = otherEyePano(panoId);
    if (o && !panoReady(o)) MYS.assets.load(MYS.assets.panoSet(o), { prio: 2 });
    schedIdle(2500);
  }
  function schedIdle(ms) {
    clearTimeout(pf.timer);
    if (!S().round || saveData()) return;
    var gen = pf.gen; pf.round = S().round;
    pf.timer = setTimeout(function () { if (gen === pf.gen) idleStep(); }, ms);
  }
  function idleStep() {
    var gen = pf.gen;
    if (!S().round || S().round !== pf.round || S().phase !== 'investigate' || saveData()) return;
    if (document.hidden || MYS.assets.busy() || performance.now() - pn.lastInput < 4000) { schedIdle(2500); return; }
    var next = null; allSlotPanos().some(function (id) { if (!panoReady(id)) { next = id; return true; } return false; });
    if (!next) return;
    MYS.assets.load(MYS.assets.panoSet(next), { prio: 0 }).then(function () { if (gen === pf.gen) schedIdle(2500); });
  }

  /* ───────── 건강 검사: 캔버스 폐기 · WebGL 컨텍스트 손실 ─────────
     합성본은 오프스크린 캔버스(큼)·WebGL 텍스처에 산다. iOS 는 메모리가 모자라면 이벤트 없이 오프스크린 캔버스를 비우고, GPU 는 컨텍스트를 잃는다.
     2초마다·탭에 돌아올 때 작은 검사 캔버스(8×1)와 지금 쓰는 합성본의 한 점(파노는 전부 불투명)을 읽어, 비었으면 디코드된 그림에서 다시 합성한다(새로고침 없음). */
  var hp = { timer: 0, cv: null, g: null };
  function mkProbe() {
    hp.cv = document.createElement('canvas'); hp.cv.width = 8; hp.cv.height = 1;
    hp.g = hp.cv.getContext('2d', { willReadFrequently: true });
    if (hp.g) { hp.g.fillStyle = 'rgb(200,60,30)'; hp.g.fillRect(0, 0, 8, 1); }
  }
  function probeAlive() {
    if (!hp.g) return true;
    try { var d = hp.g.getImageData(0, 0, 1, 1).data; return d[3] === 255 && d[0] === 200; } catch (e) { return false; }
  }
  function startHealth() {
    if (hp.timer) return;
    if (!hp.cv) mkProbe();
    hp.timer = setInterval(function () { healthCheck('tick'); }, 2000);
  }
  function healthCheck(why) {
    if (!pn.built) return;
    if (!pn.compA && !cacheKeys.length) return;
    var bad = !probeAlive();
    /* 2초마다(tick)는 8×1 검사 캔버스만 읽는다 — 큰 합성본을 2D 로 읽으면 GPU 캔버스는 통째로 동기화된다. 브라우저는 오프스크린 캔버스를 한꺼번에 버리므로 작은 쪽이 먼저 비어 신호가 된다.
       큰 합성본의 한 점은 탭 복귀·페이지 복원·GL 복구처럼 드문 순간에만 읽는다. */
    /* 포그라운드에서 브라우저(iOS)가 큰 캔버스부터 버리는 경우: 파노가 열려 있고 보이는 동안 20초(틱 10번)에 한 번은 합성본의 한 점도 읽는다 */
    var deep = why === 'tick' && pn.open && !document.hidden && (hp.n = (hp.n || 0) + 1) % 10 === 0;
    if (!bad && (why !== 'tick' || deep)) {
      if (pn.compA && !cvAlive(pn.compA)) bad = true;
      if (!bad && pn.compB && !cvAlive(pn.compB)) bad = true;
    }
    if (bad) recover(why);
  }
  P.health = function (why) { healthCheck(why || 'api'); };
  /* 합성본 전부 버리고, 열려 있으면 지금 파노만 다시 합성해 조용히(덮개 없이) 바꿔 끼운다 */
  function recover(why) {
    pn.recov++;
    MYS.dev.log('pano recover', why);
    mkProbe();
    cacheKeys.slice().forEach(function (k) { var cv = cache[k]; delete cache[k]; if (cv && cv !== pn.compA && cv !== pn.compB) { cv.width = 1; cv.height = 1; } });
    cacheKeys = []; Object.keys(pend).forEach(function (k) { delete pend[k]; });
    if (V.ambient && V.ambient.release) V.ambient.release();
    if (V.zoomWindow && V.zoomWindow._rebuild) V.zoomWindow._rebuild();
    var id = pn.open ? (pn.wantPano || pn.panoId) : null;
    if (!id) { pn.compA = pn.compB = null; delTex(pn.texA); delTex(pn.texB); pn.texA = pn.texB = null; return; }
    if (pn.tr) pn.tr = null;
    loadAndSet(id, false, false, pn.wantEye, true);
  }
  /* 시험 도우미: 브라우저가 캔버스를 버린 것과 같은 효과(크기를 다시 쓰면 내용이 지워진다) */
  P.testDiscard = function () {
    cacheKeys.forEach(function (k) { var cv = cache[k]; if (cv) cv.width = cv.width; });
    [pn.compA, pn.compB].forEach(function (cv) { if (cv) cv.width = cv.width; });
    if (hp.cv) hp.cv.width = 8;
    return true;
  };
  P.isOpen = function () { return pn.open; };
  P.wake = function () { start(); };
  P.pause = function (on) { pn.paused = !!on; if (on) stop(); else if (pn.open) start(); };
  P.visibility = function (vis) { pn.hidden = !vis; if (!vis) stop(); else if (pn.open) start(); };
  P.cur = function () { return { spot: pn.spot, eye: pn.eye, bin: pn.bin, panoId: pn.panoId, yaw: pn.yaw, pitch: pn.pitch, slot: pn.slot }; };
  P.stats = function () { var a = pn.ft.slice(); pn.ft.length = 0; return a; };
  P.state = function () { return { mode: pn.mode, lost: pn.glLost, open: pn.open, fs: pn.fs, w: pn.w, h: pn.h, tex: !!pn.texA, comp: !!pn.compA, tr: !!pn.tr, raf: !!pn.raf, cache: cacheKeys.length,
    zoom: pn.zc, zoomTarget: pn.zt, zoomMax: zoomMax(), vHalf: vHalf(), pitch: pn.pitch, yaw: pn.yaw, failed: pn.failed, recov: pn.recov, glRestores: pn.glRestores, wantPano: pn.wantPano, panoId: pn.panoId }; };
  P.loseContext = function () { var e = pn.loseExt || (pn.gl && pn.gl.getExtension('WEBGL_lose_context')); if (e) e.loseContext(); return !!e; };
  P.restoreContext = function () { var e = pn.loseExt || (pn.gl && pn.gl.getExtension('WEBGL_lose_context')); if (e) e.restoreContext(); return !!e; };

  /* ───────── 눈 바꾸기 ───────── */
  P.setEye = function (eyeId) {
    if (!pn.open) return false;
    var cur = C().witness.spot === pn.spot;
    if (cur) return eyeId === 'toby';
    var cast = U.castOf(eyeId); if (!cast) return false;
    if (eyeId === pn.eye) return true;
    var info = panoFor(pn.spot, eyeId); if (!info) return false;
    var same = info.bin === pn.bin;
    pn.dirEye = info.bin === 'T' ? 1 : -1;
    pn.eye = eyeId; U.setEyeState(eyeId); S().setAt({ eye: eyeId });
    var changed = !same;
    pn.wantEye = eyeId;
    pn.bin = info.bin;
    if (changed) { pn.wantPano = info.panoId; pn.wantEye = eyeId; buildRings(info.panoId); loadAndSet(info.panoId, true, false, eyeId); }
    if (V.camera && V.camera.sync) V.camera.sync();
    MYS.bus.emit('eye:changed', { eye: eyeId, bin: info.bin, same: same });
    emitLook(true);
    return true;
  };

  /* ───────── 보는 방향 ───────── */
  P.look = function () {
    var f = lookNow();
    return { yaw: pn.yaw, pitch: pn.pitch, target: f.target, inFrame: f.inFrame };
  };
  function lookNow() {
    var zoomed = V.zoomWindow && V.zoomWindow.isOpen && V.zoomWindow.isOpen();
    if (!pn.open || !S().round) return { target: null, inFrame: false };
    return MYS.rules.frame(S().round, { spot: pn.spot, bin: pn.bin, yaw: pn.yaw, pitch: pn.pitch, zoom: !!zoomed }, G());
  }
  function emitLook(force) {
    var now = performance.now();
    if (!force && now - pn.lookTs < 66) return;
    var c = pn.lookCache;
    if (!force && Math.abs(c.yaw - pn.yaw) < 0.01 && Math.abs(c.pitch - pn.pitch) < 0.01) return;
    pn.lookTs = now;
    var f = lookNow(); c.yaw = pn.yaw; c.pitch = pn.pitch; c.inFrame = f.inFrame;
    if (V.camera && V.camera.frameState) V.camera.frameState(f);
    MYS.bus.emit('look', { yaw: Math.round(pn.yaw * 10) / 10, pitch: Math.round(pn.pitch * 10) / 10, target: f.target, inFrame: f.inFrame });
  }
  P.lookAt = function (yaw, pitch, ms) {
    if (!pn.open) return;
    var y0 = pn.yaw, dy = wrapYaw(yaw - y0);
    pn.anim = { t0: performance.now(), dur: U.reduce() ? 1 : (ms || 360), y0: y0, dy: dy, p0: pn.pitch, p1: clampPitch(pitch == null ? pn.pitch : pitch) };
    pn.vy = pn.vp = 0;
  };
  P.nudge = function (d) { P.lookAt(pn.yaw + d / pn.zc, pn.pitch, 320); };
  P.lookAtTarget = function (slotId, o) {
    if (!pn.open) return;
    var key = slotId || targetKey(pn.spot), t = pn.panoId && targetOf(pn.panoId, key === 'toby' ? 'toby' : key);
    if (!t && pn.panoId) { var ks = Object.keys(G().pano[pn.panoId].targets || {}); t = ks.length ? G().pano[pn.panoId].targets[ks[0]] : null; }
    if (o && o.yaw != null) P.lookAt(o.yaw, o.pitch);
    else if (t) P.lookAt(t.yaw, t.pitch);
  };
  P.target = function () { return pn.panoId ? targetOf(pn.panoId, targetKey(pn.spot)) : null; };
  P.targetScreen = function () { var t = P.target(); return t ? project(t.yaw, t.pitch) : null; };

  /* ───────── 핫스팟 링 ───────── */
  function buildRings(panoId) {
    pn.ringsEl.textContent = ''; pn.rings = [];
    var gp = G().pano[panoId]; if (!gp) return;
    (gp.hot || []).forEach(function (h) {
      var n = el('div', { class: 'mys-v-ring' + (h.id === 'window' ? ' win' : h.id === 'tgt' ? ' tgt' : ' quiet') }, [el('i')]);
      n.style.visibility = 'hidden'; pn.ringsEl.appendChild(n);
      pn.rings.push({ id: h.id, yaw: h.yaw, pitch: h.pitch, r: h.r, el: n, visible: false });
    });
    pn.dirty = true;
  }
  function updateRings() {
    var sz = vfSize(), px = degPerPx();
    pn.rings.forEach(function (r) {
      var p = project(r.yaw, r.pitch), vis = !!p && p.x > -30 && p.x < sz.w + 30 && p.y > -30 && p.y < sz.h + 30;
      r.visible = vis;
      r.el.style.visibility = vis ? 'visible' : 'hidden';
      if (vis) { var s = Math.max(1, (r.r * 2 / px) / (r.id === 'window' ? 58 : 44)); r.el.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px) scale(' + Math.min(2.2, s).toFixed(2) + ')'; }
    });
  }
  P.hotAt = function (x, y) {
    var best = null, bd = 1e9, px = degPerPx();
    pn.rings.forEach(function (r) {
      var p = project(r.yaw, r.pitch); if (!p) return;
      var rad0 = Math.max(26, r.r / px), d = Math.hypot(p.x - x, p.y - y);
      if (d <= rad0 && d < bd) { bd = d; best = r; }
    });
    return best;
  };

  /* ───────── 입력 ───────── */
  /* 손가락 하나 = 끌기(+탭), 둘 = 핀치 확대·이동. 휠 = 마우스 위치를 고정한 확대 */
  function localXY(e) { var r = pn.vf.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function pinchState() {
    var ids = Object.keys(pn.ptrs); if (ids.length < 2) return null;
    var a = pn.ptrs[ids[0]], b = pn.ptrs[ids[1]];
    return { d: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
  function onDown(e) {
    if (!pn.open || e.button > 0) return;
    if (e.target.closest && e.target.closest('button')) return;
    var f = frame();
    if (e.pointerType === 'touch' && (e.clientX < f.edge || e.clientX > window.innerWidth - f.edge)) return;
    var l = localXY(e);
    pn.ptrs[e.pointerId] = { x: l.x, y: l.y };
    try { pn.vf.setPointerCapture(e.pointerId); } catch (_) {}
    if (Object.keys(pn.ptrs).length >= 2) {
      /* 둘째 손가락: 끌기를 접고(탭으로 세지 않는다) 핀치로 */
      pn.drag = null; pn.anim = null; pn.vy = pn.vp = 0; pn.zanim = null;
      var ps = pinchState(); pn.pinch = { z0: pn.zc, d0: ps.d, mx: ps.mx, my: ps.my };
      return;
    }
    if (pn.drag) return;
    var r = pn.vf.getBoundingClientRect();
    pn.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), moved: false, ox: r.left, oy: r.top };
    pn.samples = [{ t: pn.drag.t0, y: pn.yaw, p: pn.pitch }];
    pn.anim = null; pn.vy = pn.vp = 0;
  }
  function onMove(e) {
    if (pn.ptrs[e.pointerId]) { var l = localXY(e); pn.ptrs[e.pointerId].x = l.x; pn.ptrs[e.pointerId].y = l.y; }
    if (pn.pinch) {
      var ps = pinchState(); if (!ps) return;
      var k = degPerPx();
      zoomAbout(pn.pinch.z0 * ps.d / pn.pinch.d0, ps.mx, ps.my);
      var dk = degPerPx(); k = dk;
      pn.yaw = wrapYaw(pn.yaw - (ps.mx - pn.pinch.mx) * k); pn.pitch = clampPitch(pn.pitch + (ps.my - pn.pinch.my) * k);
      pn.pinch.mx = ps.mx; pn.pinch.my = ps.my; pn.dirty = true; emitLook(false);
      return;
    }
    var d = pn.drag; if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 7) d.moved = true;
    if (!d.moved) return;
    var k2 = degPerPx(), dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    pn.yaw = wrapYaw(pn.yaw - dx * k2); pn.pitch = clampPitch(pn.pitch + dy * k2); pn.dirty = true;
    var now = performance.now(); pn.samples.push({ t: now, y: pn.yaw, p: pn.pitch });
    while (pn.samples.length > 2 && now - pn.samples[0].t > 110) pn.samples.shift();
  }
  function onUp(e) {
    var had = !!pn.ptrs[e.pointerId]; delete pn.ptrs[e.pointerId];
    try { pn.vf.releasePointerCapture(e.pointerId); } catch (_) {}
    if (pn.pinch) {
      if (Object.keys(pn.ptrs).length < 2) { pn.pinch = null; S().setAt({ yaw: pn.yaw, pitch: pn.pitch }); }
      return;
    }
    var d = pn.drag; if (!d || d.id !== e.pointerId) return;
    pn.drag = null;
    if (e.type === 'pointercancel') return;
    if (!d.moved) { if (performance.now() - d.t0 < 600) onTap(d.x0 - d.ox, d.y0 - d.oy); return; }
    var a = pn.samples[0], b = pn.samples[pn.samples.length - 1], dt = (b.t - a.t) / 1000;
    if (dt > 0.01 && performance.now() - b.t < 90) { pn.vy = wrapYaw(b.y - a.y) / dt; pn.vp = (b.p - a.p) / dt; var m = 260 / pn.zc; pn.vy = clamp(pn.vy, -m * 2, m * 2); pn.vp = clamp(pn.vp, -m, m); }
    S().setAt({ yaw: pn.yaw, pitch: pn.pitch });
  }
  function onWheel(e) {
    if (!pn.open || U.st.scene !== 'pano') return;
    e.preventDefault();
    var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY, l = localXY(e);
    zoomAbout(pn.zc * Math.exp(-dy * 0.0016), l.x, l.y);
    pn.zt = pn.zc;
  }
  function onTap(x, y) {
    var h = P.hotAt(x, y);
    if (!h) return;
    if (h.id === 'window') { if (V.zoomWindow) V.zoomWindow.open(); return; }
    P.lookAt(h.yaw, h.pitch, 300);
  }
  function onKey(e) {
    if (!pn.open || U.st.scene !== 'pano' || pn.scene.hidden) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    var k = e.key, z = pn.zc;
    if (k === 'ArrowLeft') { P.lookAt(pn.yaw - 15 / z, pn.pitch, 160); e.preventDefault(); }
    else if (k === 'ArrowRight') { P.lookAt(pn.yaw + 15 / z, pn.pitch, 160); e.preventDefault(); }
    else if (k === 'ArrowUp') { P.lookAt(pn.yaw, pn.pitch + 8 / z, 160); e.preventDefault(); }
    else if (k === 'ArrowDown') { P.lookAt(pn.yaw, pn.pitch - 8 / z, 160); e.preventDefault(); }
    else if (k === '+' || k === '=') { P.setZoom(zoomBtnTarget(), true); e.preventDefault(); }
    else if (k === '-' || k === '_') { P.setZoom(1, true); e.preventDefault(); }
  }

  /* ───────── 반복 ───────── */
  function shouldRun() { return pn.open && !pn.paused && !pn.hidden && !document.hidden && (U.st.scene === 'pano'); }
  function start() { if (pn.raf || !shouldRun()) return; pn.last = performance.now(); pn.raf = requestAnimationFrame(loop); }
  function stop() { if (pn.raf) { cancelAnimationFrame(pn.raf); pn.raf = 0; } }
  function loop(now) {
    pn.raf = 0;
    if (!shouldRun()) return;
    var dt = Math.min(0.05, Math.max(0, (now - pn.last) / 1000)); pn.last = now;
    if (pn.drag && pn.drag.moved) { pn.ft.push(Math.round(dt * 10000) / 10); if (pn.ft.length > 600) pn.ft.shift(); }
    var moved = false;
    if (pn.fsAnim) {
      var x = Math.min(1, (now - pn.fsAnim.t0) / pn.fsAnim.dur), e = 1 - Math.pow(1 - x, 3);
      pn.fs = pn.fsAnim.a + (pn.fsAnim.b - pn.fsAnim.a) * e; if (x >= 1) pn.fsAnim = null; pn.dirty = true;
    }
    if (pn.zanim) {
      var za = pn.zanim, zq = Math.min(1, (now - za.t0) / za.dur), ze = U.ease(zq);
      pn.zc = za.a + (za.b - za.a) * ze; pn.pitch = clampPitch(pn.pitch); pn.dirty = true; moved = true;
      if (zq >= 1) { pn.zc = za.b; pn.zanim = null; syncZoomUI(); }
    }
    if (pn.anim) {
      var a = pn.anim, q = Math.min(1, (now - a.t0) / a.dur), ee = U.ease(q);
      pn.yaw = wrapYaw(a.y0 + a.dy * ee); pn.pitch = clampPitch(a.p0 + (a.p1 - a.p0) * ee); pn.dirty = true; moved = true;
      if (q >= 1) { pn.anim = null; S().setAt({ yaw: pn.yaw, pitch: pn.pitch }); }
    } else if (!pn.drag && (Math.abs(pn.vy) > 2.5 || Math.abs(pn.vp) > 2.5)) {
      pn.yaw = wrapYaw(pn.yaw + pn.vy * dt); pn.pitch = clampPitch(pn.pitch + pn.vp * dt);
      var dec = Math.exp(-dt * 3.4); pn.vy *= dec; pn.vp *= dec;
      var l = pitchLimits(); if (pn.pitch <= l.lo + 0.01 || pn.pitch >= l.hi - 0.01) pn.vp = 0;
      if (Math.abs(pn.vy) <= 2.5 && Math.abs(pn.vp) <= 2.5) { pn.vy = pn.vp = 0; S().setAt({ yaw: pn.yaw, pitch: pn.pitch }); }
      pn.dirty = true; moved = true;
    }
    if (pn.drag && pn.drag.moved) moved = true;
    if (pn.tr) {
      var q2 = Math.min(1, (now - pn.tr.t0) / pn.tr.dur), e2 = U.ease(q2);
      pn.mix = e2; pn.shA = -pn.tr.dir * 5 * e2; pn.shB = pn.tr.dir * 5 * (1 - e2); pn.dirty = true;
      if (q2 >= 1) endTransition();
    }
    var Shx = MYS.shell, covered = !!(Shx && ((Shx.notebook && Shx.notebook.isOpen && Shx.notebook.isOpen()) || (Shx.accuse && Shx.accuse.isOpen && Shx.accuse.isOpen()))); /* 시트가 덮은 동안은 빗방울·불빛을 다시 그리지 않는다 */
    if (!covered && V.ambient && V.ambient.panoTick) { try { if (V.ambient.panoTick(now, pn)) pn.dirty = true; } catch (er) { MYS.dev.err('ambient', er); } }
    if (pn.dirty) { render(); updateRings(); }
    if (moved) emitLook(false);
    pn.raf = requestAnimationFrame(loop);
  }

  /* ───────── 사진 크롭 ───────── */
  /* 지금 화면에서 정사각으로 떼어 낸다. 대상이 화면 안에 있으면 그 둘레를 중심으로(가림막이 같이 찍히게) */
  P.capture = function (size) {
    if (!pn.open || !pn.compA) return null;
    render();
    var src = (pn.mode === 'gl' && !pn.glLost) ? pn.glc : pn.c2, sz = vfSize(), k = src.width / sz.w, side = Math.min(sz.w, sz.h) * 0.84;
    var cx = sz.w / 2, cy = sz.h / 2, tp = P.targetScreen();
    if (tp && tp.x > 0 && tp.x < sz.w && tp.y > 0 && tp.y < sz.h) { cx = tp.x; cy = tp.y; }
    var x0 = clamp(cx - side / 2, 0, sz.w - side), y0 = clamp(cy - side / 2, 0, sz.h - side);
    var out = document.createElement('canvas'); out.width = out.height = size || 160;
    var g = out.getContext('2d'); g.drawImage(src, x0 * k, y0 * k, side * k, side * k, 0, 0, out.width, out.height);
    return out;
  };
  P.flash = function () { pn.flash.classList.remove('go'); void pn.flash.offsetWidth; pn.flash.classList.add('go'); };
  P.vfRect = function () { return pn.vf.getBoundingClientRect(); };
  P.setHint = function (txt, ok) { pn.hintEl.textContent = txt || ''; pn.hintEl.classList.toggle('ok', !!ok); };
  /* 조준선 모서리 안에 대상이 들어오면 대상 링이 호박색으로 잠기고 박동한다 */
  P.setReticle = function (on) {
    pn.retEl.classList.toggle('in', !!on);
    (pn.rings || []).forEach(function (r) { if (r.id === 'tgt') r.el.classList.toggle('lock', !!on); });
  };
  P.markDirty = function () { pn.dirty = true; };
  /* 지금 보이는 시야각(도) — 앰비언트가 창이 화면 안인지 잴 때 쓴다 */
  P.viewDeg = function () { return { h: hDeg(), v: vDeg2d() }; };

  MYS.mods.add('views.pano');
})();
