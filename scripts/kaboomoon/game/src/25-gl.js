/* Kaboomoon 네온 그리기 도구 — 그림 파일 없이 코드로 만든 도장(아틀라스)과 WebGL2.
   도장의 색 칸은 색이 아니라 뜻이다: R = 주인 색으로 빛나는 양, G = 하얗게 타는 양, B = 뒤를 가리는 양.
   한 번에 다 그린 장면을 번지게(블룸) 하고, 폭발 자리만 물결처럼 휘게 한다(화면 전체는 흔들지 않는다). */
(function () {
'use strict';
const TAU = Math.PI * 2, AW = 2048, AH = 2048, MSZ = 1024, MEXT = 420, SLOTS = 180;

/* ───────────── 도장 만들기 ───────────── */
const SPR = {}; let art = null, ag = null, sx = 4, sy = 4, row = 0;
function def(name, w, h, ax, ay, k, draw) {
  const pw = Math.ceil(w * k), ph = Math.ceil(h * k); if (sx + pw + 4 > AW) { sx = 4; sy += row + 4; row = 0; } const x = sx, y = sy; sx += pw + 4; row = Math.max(row, ph); if (y + ph > AH) throw new Error('도장 판이 모자라다: ' + name);
  ag.save(); ag.beginPath(); ag.rect(x, y, pw, ph); ag.clip(); ag.translate(x + ax * k, y + ay * k); ag.scale(k, k); ag.lineCap = ag.lineJoin = 'round'; draw(ag, k); ag.restore(); SPR[name] = { x, y, w: pw, h: ph, ax: ax * k, ay: ay * k, k };
}
/* 네온관 한 줄: 번진 빛 + 색 + 하얀 심 */
function tube(g, path, w, o) {
  o = o || {}; const k = g.getTransform().a; g.globalCompositeOperation = 'lighter'; g.beginPath(); path(g); g.lineWidth = w * 1.2; g.strokeStyle = 'rgb(' + (o.halo == null ? 120 : o.halo) + ',0,0)'; g.shadowColor = 'rgb(255,0,0)'; g.shadowBlur = (o.blur || w * 2.2) * k; g.stroke(); g.shadowBlur = 0; g.lineWidth = w; g.strokeStyle = 'rgb(255,0,0)'; g.stroke(); g.lineWidth = w * 0.42; g.strokeStyle = 'rgb(0,' + (o.hot == null ? 215 : o.hot) + ',0)'; g.stroke(); g.globalCompositeOperation = 'source-over';
}
const cover = (g, path, r) => { g.globalCompositeOperation = 'source-over'; g.beginPath(); path(g); g.fillStyle = 'rgb(' + (r || 0) + ',0,255)'; g.fill(); };
const rrect = (x, y, w, h, r) => g => { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const poly = a => g => { for (let i = 0; i < a.length; i += 2) g[i ? 'lineTo' : 'moveTo'](a[i], a[i + 1]); g.closePath(); };
const line = a => g => { for (let i = 0; i < a.length; i += 2) g[i ? 'lineTo' : 'moveTo'](a[i], a[i + 1]); };
const circ = (x, y, r) => g => { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); };
const starP = (x, y, a, b, n, ro) => g => { for (let i = 0; i < n * 2; i++) { const t = (ro || -Math.PI / 2) + i * Math.PI / n, r = i % 2 ? b : a; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(t) * r, y + Math.sin(t) * r); } g.closePath(); };
function radial(g, r, stops) { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const s of stops) q.addColorStop(s[0], s[1]); g.globalCompositeOperation = 'lighter'; g.fillStyle = q; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over'; }

/* 표정 화면: 15×9 칸 */
const FACES = {
  n: ['', '..##.......##..', '.####.....####.', '.####.....####.', '.####.....####.', '..##.......##..', '', '', ''],
  b: ['', '', '', '', '.####.....####.', '', '', '', ''],
  h: ['', '..##.......##..', '.####.....####.', '##..##...##..##', '#....#...#....#', '', '....#.....#....', '.....#####.....', ''],
  x: ['', '##...........##', '.###.......###.', '...##.....##...', '.###.......###.', '##...........##', '', '.....#####.....', ''],
  s: ['.......#.......', '...#...#...#...', '.#####...#####.', '..###.....###..', '.##.##...##.##.', '.#...#...#...#.', '', '....#######....', ''],
  o: ['.####.....####.', '##..##...##..##', '##..##...##..##', '##..##...##..##', '.####.....####.', '', '......###......', '......###......', ''],
  c: ['', '#..#.......#..#', '.##.........##.', '.##.........##.', '#..#.......#..#', '', '...##.##.##....', '..#..#..#..#...', ''],
  a: ['', '##...........##', '.###.......###.', '..####...####..', '..###.....###..', '...#.......#...', '', '.....#####.....', '....#.....#....'],
  w: ['.##.##...##.##.', '#######.#######', '#######.#######', '.#####...#####.', '..###.....###..', '...#.......#...', '', '.....#...#.....', '......###......'],
  p: ['', '..##.......##..', '..##.......##..', '..##.......##..', '', '...#########...', '...#########...', '....#######....', '.....#####.....']
};
function faceArt(g, rows, w, h) {
  const cw = w / 15, ch = h / 9; g.globalCompositeOperation = 'lighter'; for (const pass of [0, 1]) for (let y = 0; y < 9; y++) for (let x = 0; x < 15; x++) if ((rows[y] || '')[x] === '#') { g.fillStyle = pass ? 'rgb(120,200,0)' : 'rgb(150,0,0)'; g.shadowColor = 'rgb(255,0,0)'; g.shadowBlur = pass ? 0 : 7 * g.getTransform().a; g.fillRect(-w / 2 + x * cw + 0.12 * cw, -h / 2 + y * ch + 0.12 * ch, cw * 0.88, ch * 0.88); } g.shadowBlur = 0; g.globalCompositeOperation = 'source-over';
}

/* 몸통 넷: 바닥 가운데가 원점. 포신은 (0,-52) 에서 돈다 */
const HULL = [
  g => { g.moveTo(-43, -13); g.lineTo(-43, -36); g.bezierCurveTo(-43, -82, 43, -82, 43, -36); g.lineTo(43, -13); g.quadraticCurveTo(43, -7, 36, -7); g.lineTo(-36, -7); g.quadraticCurveTo(-43, -7, -43, -13); g.closePath(); },
  g => { g.moveTo(-46, -22); g.lineTo(-34, -62); g.lineTo(-15, -72); g.lineTo(15, -72); g.lineTo(34, -62); g.lineTo(46, -22); g.lineTo(38, -7); g.lineTo(-38, -7); g.closePath(); },
  g => { g.moveTo(-42, -14); g.lineTo(-42, -40); g.lineTo(-46, -80); g.lineTo(-23, -68); g.quadraticCurveTo(0, -75, 23, -68); g.lineTo(46, -80); g.lineTo(42, -40); g.lineTo(42, -14); g.quadraticCurveTo(42, -7, 35, -7); g.lineTo(-35, -7); g.quadraticCurveTo(-42, -7, -42, -14); g.closePath(); },
  g => { g.moveTo(-54, -24); g.quadraticCurveTo(-50, -44, -34, -47); g.bezierCurveTo(-30, -80, 30, -80, 34, -47); g.quadraticCurveTo(50, -44, 54, -24); g.quadraticCurveTo(40, -7, 0, -7); g.quadraticCurveTo(-40, -7, -54, -24); g.closePath(); }
];
const FACE_AT = [[0, -33, 62, 37], [0, -37, 60, 36], [0, -35, 62, 37], [0, -40, 54, 33]];
function hull(g, i) {
  for (const x of [-27, 0, 27]) { cover(g, circ(x, -8, 11), 20); tube(g, circ(x, -8, 9.5), 2.6, { blur: 4, hot: 90, halo: 60 }); }
  cover(g, HULL[i], 26); g.save(); g.beginPath(); HULL[i](g); g.clip(); const q = g.createLinearGradient(0, -80, 0, 0); q.addColorStop(0, 'rgb(105,0,0)'); q.addColorStop(0.45, 'rgb(20,0,0)'); q.addColorStop(1, 'rgb(52,0,0)'); g.globalCompositeOperation = 'lighter'; g.fillStyle = q; g.fillRect(-60, -90, 120, 95); g.restore(); tube(g, HULL[i], 4.4, { blur: 9 });
  const [fx, fy, fw, fh] = FACE_AT[i], sc = rrect(fx - fw / 2, fy - fh / 2, fw, fh, 9); cover(g, sc, 0); g.globalCompositeOperation = 'lighter'; g.beginPath(); sc(g); g.fillStyle = 'rgb(24,0,0)'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = 'rgb(120,0,0)'; g.stroke(); g.globalCompositeOperation = 'source-over';
}
/* 카드·탄 그림(48칸). 선 몇 개로 뜻이 보여야 한다 */
const ICON = {
  twin: [circ(-9, 6, 6), circ(9, 6, 6), line([-9, -6, -9, -17]), line([9, -6, 9, -17])],
  bnc: [g => { g.moveTo(-19, 10); g.quadraticCurveTo(-13, -14, -6, 10); g.quadraticCurveTo(1, -10, 7, 10); }, circ(13, -3, 5.5)],
  big: [starP(0, 0, 19, 10, 9), circ(0, 0, 4)],
  rap: [line([-16, -9, -5, 0, -16, 9]), line([-3, -9, 8, 0, -3, 9]), line([10, -9, 21, 0, 10, 9])],
  hom: [circ(9, -8, 7), g => { g.moveTo(-18, 14); g.bezierCurveTo(-14, -6, -6, -8, -2, -8); }, line([9, -8, 9.2, -8])],
  spl: [line([0, 18, 0, 2]), line([0, 2, -14, -14]), line([0, 2, 0, -17]), line([0, 2, 14, -14])],
  drl: [poly([18, 0, -8, -13, -8, 13]), line([-1, -10, 1, 10]), line([7, -6, 9, 5])],
  clu: [circ(0, 6, 5), circ(-13, -8, 4), circ(13, -8, 4), circ(0, -15, 4)],
  pul: [circ(0, 0, 6), g => { g.arc(0, 0, 13, 0.4, 2.6); g.moveTo(-13 * Math.cos(0.5), -13 * Math.sin(0.5)); g.arc(0, 0, 13, 3.6, 5.8); }, line([19, -14, 13, -9]), line([-19, 14, -13, 9])],
  ice: [line([0, -18, 0, 18]), line([-15.6, -9, 15.6, 9]), line([-15.6, 9, 15.6, -9]), line([-5, -15, 0, -10, 5, -15]), line([-5, 15, 0, 10, 5, 15])],
  shd: [g => { g.moveTo(0, -18); g.lineTo(15, -12); g.quadraticCurveTo(16, 8, 0, 18); g.quadraticCurveTo(-16, 8, -15, -12); g.closePath(); }],
  hop: [g => { g.moveTo(-18, 12); g.quadraticCurveTo(-2, -26, 13, 8); }, line([4, 5, 13, 9, 17, -1]), line([-20, 18, 20, 18])],
  sat: [circ(0, 3, 6), g => { g.save(); g.scale(1, 0.42); g.moveTo(20, 7); g.arc(0, 7, 20, 0, TAU); g.restore(); }, circ(15, -7, 3)],
  pnt: [g => { g.moveTo(0, -18); g.bezierCurveTo(14, 0, 13, 15, 0, 15); g.bezierCurveTo(-13, 15, -14, 0, 0, -18); g.closePath(); }, line([-18, 19, 18, 19])],
  king: [poly([-17, 12, -19, -9, -8, 0, 0, -15, 8, 0, 19, -9, 17, 12])],
  rain: [line([-14, -16, -8, -4]), line([0, -18, 6, -6]), line([13, -14, 18, -4]), circ(-5, 2, 3.5), circ(9, 1, 3.5), line([-18, 15, -8, 11, 0, 15, 8, 11, 18, 15])],
  mag: [circ(0, 0, 16), circ(0, 0, 9), circ(0, 0, 3)],
  tri: [line([-14, 14, -14, -8]), line([0, 14, 0, -15]), line([14, 14, 14, -8])],
  gold: [starP(0, 1, 19, 8, 5)],
  power: [poly([4, -19, -12, 3, -1, 3, -4, 19, 12, -4, 1, -4])]
};
function paintArt() {
  art = document.createElement('canvas'); art.width = AW; art.height = AH; ag = art.getContext('2d', { willReadFrequently: true }); ag.fillStyle = '#000'; ag.fillRect(0, 0, AW, AH); sx = sy = 4; row = 0;
  def('glow', 128, 128, 64, 64, 2, g => radial(g, 64, [[0, 'rgb(255,70,0)'], [0.12, 'rgb(190,18,0)'], [0.34, 'rgb(84,0,0)'], [0.66, 'rgb(20,0,0)'], [1, 'rgb(0,0,0)']]));
  def('hot', 128, 128, 64, 64, 1.5, g => radial(g, 64, [[0, 'rgb(255,255,0)'], [0.2, 'rgb(255,190,0)'], [0.45, 'rgb(150,40,0)'], [1, 'rgb(0,0,0)']]));
  def('shade', 128, 128, 64, 64, 1.5, g => radial(g, 64, [[0, 'rgb(0,0,235)'], [0.55, 'rgb(0,0,205)'], [0.8, 'rgb(0,0,90)'], [1, 'rgb(0,0,0)']]));
  def('dot', 32, 32, 16, 16, 3, g => radial(g, 16, [[0, 'rgb(255,255,0)'], [0.26, 'rgb(255,220,0)'], [0.42, 'rgb(210,30,0)'], [0.7, 'rgb(50,0,0)'], [1, 'rgb(0,0,0)']]));
  def('spark', 96, 20, 84, 10, 2, g => { g.globalCompositeOperation = 'lighter'; for (const [r, c] of [[9, 90], [5, 150]]) { const q = g.createLinearGradient(-82, 0, 6, 0); q.addColorStop(0, 'rgb(0,0,0)'); q.addColorStop(1, 'rgb(' + c + ',0,0)'); g.fillStyle = q; g.shadowColor = 'rgb(' + c + ',0,0)'; g.shadowBlur = 5; g.beginPath(); g.moveTo(-82, 0); g.lineTo(0, -r * 0.42); g.arc(0, 0, r * 0.42, -Math.PI / 2, Math.PI / 2); g.closePath(); g.fill(); } g.shadowBlur = 0; const q = g.createLinearGradient(-50, 0, 4, 0); q.addColorStop(0, 'rgb(0,0,0)'); q.addColorStop(1, 'rgb(0,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(-50, 0); g.lineTo(0, -1.8); g.arc(0, 0, 1.8, -Math.PI / 2, Math.PI / 2); g.closePath(); g.fill(); });
  def('beam', 8, 64, 4, 32, 1, g => { const q = g.createLinearGradient(0, -32, 0, 32), S = [[0, 0, 0], [0.18, 14, 0], [0.32, 60, 0], [0.41, 190, 10], [0.455, 255, 150], [0.5, 255, 255], [0.545, 255, 150], [0.59, 190, 10], [0.68, 60, 0], [0.82, 14, 0], [1, 0, 0]]; for (const s of S) q.addColorStop(s[0], 'rgb(' + s[1] + ',' + s[2] + ',0)'); g.fillStyle = q; g.fillRect(-4, -32, 8, 64); });
  def('ring', 150, 150, 75, 75, 2.4, g => tube(g, circ(0, 0, 60), 4, { blur: 11 }));
  def('thin', 150, 150, 75, 75, 2, g => tube(g, circ(0, 0, 66), 1.8, { blur: 6, hot: 120 }));
  for (let i = 0; i < 4; i++) def('hull' + i, 140, 112, 70, 98, 2.6, g => hull(g, i));
  for (const f in FACES) def('f_' + f, 78, 52, 39, 26, 2.6, g => faceArt(g, FACES[f], 52, 29));
  def('barrel', 96, 52, 22, 26, 2.6, g => { const p = rrect(-10, -10.5, 58, 21, 6), m = rrect(43, -14, 16, 28, 5); cover(g, p, 34); tube(g, p, 3.8, { blur: 7 }); cover(g, m, 60); tube(g, m, 3.6, { blur: 8 }); });
  def('base', 40, 40, 20, 20, 2.6, g => { cover(g, circ(0, 0, 14), 40); tube(g, circ(0, 0, 12), 3.4, { blur: 6 }); });
  const bead = (g, r0, r1, r2, c, w) => { cover(g, circ(0, 0, r2), 0); g.globalCompositeOperation = 'lighter'; g.beginPath(); g.arc(0, 0, r1, 0, TAU); g.fillStyle = 'rgb(' + c + ',0,0)'; g.fill(); g.beginPath(); g.arc(0, 0, r0, 0, TAU); g.fillStyle = 'rgb(0,' + w + ',0)'; g.fill(); g.globalCompositeOperation = 'source-over'; };      /* 번지지 않는 구슬: 하얀 심 · 색 몸 · 어두운 띠 */
  def('orb', 60, 60, 30, 30, 2.6, g => { radial(g, 30, [[0, 'rgb(120,0,0)'], [0.45, 'rgb(64,0,0)'], [0.75, 'rgb(14,0,0)'], [1, 'rgb(0,0,0)']]); bead(g, 5.4, 10.4, 12.8, 225, 255); });
  def('pip', 24, 24, 12, 12, 3, g => bead(g, 3.9, 7.4, 9.6, 255, 235));
  def('s_big', 84, 84, 42, 42, 2.2, g => { cover(g, circ(0, 0, 20), 70); tube(g, starP(0, 0, 27, 19, 10), 3.4, { blur: 9 }); radial(g, 19, [[0, 'rgb(180,255,0)'], [0.5, 'rgb(180,60,0)'], [1, 'rgb(0,0,0)']]); });
  def('s_drl', 84, 56, 40, 28, 2.4, g => { const p = poly([30, 0, -14, -15, -14, 15]); cover(g, p, 70); tube(g, p, 3.4, { blur: 8 }); tube(g, line([0, -9, 3, 8]), 2.4, { blur: 3 }); tube(g, line([11, -5, 14, 4]), 2.4, { blur: 3 }); });
  def('s_mag', 110, 110, 55, 55, 2, g => { radial(g, 52, [[0, 'rgb(0,0,0)'], [0.4, 'rgb(150,0,0)'], [0.55, 'rgb(70,0,0)'], [1, 'rgb(0,0,0)']]); cover(g, circ(0, 0, 17), 0); tube(g, circ(0, 0, 18), 3.4, { blur: 9 }); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * TAU / 3); tube(g, a => { a.arc(0, 0, 30, 0, 1.3); }, 2.4, { blur: 5, hot: 120 }); g.restore(); } });
  def('shield', 170, 170, 85, 85, 1.8, g => { radial(g, 72, [[0, 'rgb(0,0,0)'], [0.7, 'rgb(14,0,0)'], [0.97, 'rgb(90,0,0)'], [1, 'rgb(0,0,0)']]); const h = []; for (let i = 0; i < 6; i++) { const a = i * TAU / 6; h.push(Math.cos(a) * 71, Math.sin(a) * 71); } tube(g, poly(h), 3.2, { blur: 9 }); });
  def('gift', 96, 96, 48, 48, 2.4, g => { const h = []; for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + TAU / 12; h.push(Math.cos(a) * 29, Math.sin(a) * 29); } radial(g, 46, [[0, 'rgb(90,0,0)'], [1, 'rgb(0,0,0)']]); cover(g, poly(h), 40); tube(g, poly(h), 4, { blur: 10 }); g.save(); g.scale(0.82, 0.82); for (const p of ICON.power) tube(g, p, 3.6, { blur: 5 }); g.restore(); });
  def('crown', 76, 60, 38, 46, 2.6, g => { const p = poly([-22, 0, -26, -26, -11, -15, 0, -34, 11, -15, 26, -26, 22, 0]); cover(g, p, 70); tube(g, p, 3.6, { blur: 9 }); });
  def('star', 44, 44, 22, 22, 2.6, g => { const p = starP(0, 0, 13, 5.6, 5); cover(g, p, 160); tube(g, p, 2.4, { blur: 6 }); });
  def('heart', 44, 44, 22, 22, 2.6, g => { const p = a => { a.moveTo(0, 11); a.bezierCurveTo(-20, -4, -9, -16, 0, -6); a.bezierCurveTo(9, -16, 20, -4, 0, 11); a.closePath(); }; cover(g, p, 160); tube(g, p, 2.4, { blur: 6 }); });
  def('shard0', 40, 40, 20, 20, 2.2, g => { const p = poly([-11, 8, 2, -13, 12, 9]); cover(g, p, 40); tube(g, p, 2.2, { blur: 5 }); });
  def('shard1', 40, 40, 20, 20, 2.2, g => { const p = poly([-12, 2, -3, -10, 11, -4, 5, 11]); cover(g, p, 40); tube(g, p, 2.2, { blur: 5 }); });
  def('target', 150, 150, 75, 75, 2, g => { for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * TAU / 4); tube(g, a => a.arc(0, 0, 56, -0.42, 0.42), 5, { blur: 8 }); tube(g, line([56, 0, 40, 0]), 4, { blur: 6 }); g.restore(); } });
  def('satel', 60, 40, 30, 20, 2.6, g => { for (const s of [-1, 1]) { const p = rrect(s < 0 ? -24 : 11, -6, 13, 12, 2); cover(g, p, 50); tube(g, p, 2.2, { blur: 4 }); } cover(g, circ(0, 0, 8), 60); tube(g, circ(0, 0, 8), 3, { blur: 6 }); });
  def('arrow', 40, 40, 20, 20, 2.4, g => tube(g, line([-6, -10, 6, 0, -6, 10]), 5, { blur: 7 }));
  def('cross', 40, 40, 20, 20, 2.4, g => { tube(g, line([-8, -8, 8, 8]), 3.6, { blur: 6 }); tube(g, line([8, -8, -8, 8]), 3.6, { blur: 6 }); });
  def('arc', 150, 150, 75, 75, 2, g => tube(g, a => a.arc(0, 0, 62, -0.34, 0.34), 5, { blur: 7 }));
  for (const n in ICON) def('i_' + n, 60, 60, 30, 30, 2.6, g => { for (const p of ICON[n]) tube(g, p, 3.4, { blur: 7 }); });
}
/* 색을 입힌 그림(글자판·카드·결과 화면용 2D 캔버스). 어두운 자리까지 그대로 옮긴다 */
const baked = {};
function bake(name, rgb) {
  const key = name + rgb.join(); if (baked[key]) return baked[key]; const s = SPR[name], im = ag.getImageData(s.x, s.y, s.w, s.h), d = im.data, c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
  for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, w = d[i + 1] / 255, b = d[i + 2] / 255, R = Math.min(1, rgb[0] * (r * 1.25 + b * 0.05) + w), G = Math.min(1, rgb[1] * (r * 1.25 + b * 0.05) + w), B = Math.min(1, rgb[2] * (r * 1.25 + b * 0.05) + w), a = Math.max(b, R, G, B); d[i] = a ? R / a * 255 : 0; d[i + 1] = a ? G / a * 255 : 0; d[i + 2] = a ? B / a * 255 : 0; d[i + 3] = a * 255; }
  c.getContext('2d').putImageData(im, 0, 0); return (baked[key] = c);
}

/* ───────────── WebGL2 ───────────── */
let gl = null, cv = null, P = {}, W = 1, H = 1, D = 1, PW = 1, PH = 1, T = {}, F = {}, hdr = false, low = false, lost = false, onLost = null;
const VS = 'layout(location=0) in vec2 a;out vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}';
const VQ = 'layout(location=0) in vec2 a;layout(location=1) in vec2 b;layout(location=2) in vec4 c;uniform mat3 m;out vec2 v;out vec4 q;void main(){v=b;q=c;vec3 p=m*vec3(a,1.);gl_Position=vec4(p.xy,0.,1.);}';
const SRC = {
  /* 도장 */
  spr: ['layout(location=0) in vec2 a;layout(location=1) in vec2 b;layout(location=2) in vec4 c;uniform mat3 m;out vec2 v;out vec4 q;void main(){v=b;q=c;vec3 p=m*vec3(a,1.);gl_Position=vec4(p.xy,0.,1.);}',
    'in vec2 v;in vec4 q;uniform sampler2D t;uniform float gain;out vec4 o;void main(){vec4 s=texture(t,v,-.6);vec3 c=q.rgb*(s.r*gain+s.b*.05)+vec3(s.g*gain*.86);o=vec4(c,s.b)*q.a;}'],
  /* 포탄과 꼬리는 도장이 아니라 그 자리에서 셈한 모양이다 — 멀리서도 가까이서도 테두리가 한 화소로 떨어진다.
     orb: 하얀 심 · 색 몸 · 밝은 테 · 어두운 띠(뒤를 가린다) · 좁은 번짐. 투명도 윗자리 = 내 포탄(심이 크고 테가 하얗다)
     ray: 가운데 하얀 줄 · 색 띠 · 옅은 자락 */
  orb: [VQ, `in vec2 v;in vec4 q;out vec4 o;
void main(){vec2 p=(v-.5)*8.;float A=q.a*255.,me=step(127.5,A),al=(A-me*128.)/127.,d=length(p),w=fwidth(d)*.75+.002;
float core=1.-smoothstep(.46+.1*me-w,.46+.1*me+w,d),body=1.-smoothstep(1.-w,1.+w,d),ln=body*smoothstep(.78-w,.78+w,d),edge=1.-smoothstep(1.3-w,1.3+w,d);
float g=max(d-1.3,0.),halo=(exp(-g*g*2.6)*.34+exp(-g*1.7)*.10+me*exp(-g*1.15)*.2)*step(1.3,d);
vec3 c=q.rgb*(body*.8+halo)+mix(q.rgb,vec3(1.),.25+.75*me)*ln*.55+vec3(core*1.08);o=vec4(c*al,edge*al);}`],
  ray: [VQ, `in vec2 v;in vec4 q;out vec4 o;
void main(){float d=abs(v.y*2.-1.),w=fwidth(d)*.85+.002;float core=1.-smoothstep(.14-w,.14+w,d),body=1.-smoothstep(.40-w,.40+w,d),sk=(1.-d)*(1.-d)*.26*(1.-body);
o=vec4((q.rgb*(body*.86+sk)+vec3(core*.78))*q.a,0.);}`],
  txt: ['layout(location=0) in vec2 a;layout(location=1) in vec2 b;layout(location=2) in vec4 c;uniform mat3 m;out vec2 v;out vec4 q;void main(){v=b;q=c;vec3 p=m*vec3(a,1.);gl_Position=vec4(p.xy,0.,1.);}', 'in vec2 v;in vec4 q;uniform sampler2D t;out vec4 o;void main(){o=texture(t,v)*q.a;}'],
  /* 멀리 있는 성운 — 달이 바뀔 때 한 번만 굽는다 */
  neb: [VS, `in vec2 v;uniform vec3 c1,c2;uniform float sd;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+sd)*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float f(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
void main(){vec2 p=(v-.5)*6.;vec2 w=vec2(f(p+3.1),f(p*1.1+8.7));float a=f(p+2.2*w),b=f(p*1.4-1.8*w+4.);float r=length(p);
vec3 c=vec3(.016,.010,.046)+c1*pow(smoothstep(.34,.92,a),1.5)*.78+c2*pow(smoothstep(.36,.94,b),1.5)*.66;c*=.6+.4*smoothstep(4.2,1.,r);float d=smoothstep(.5,.75,f(p*2.3+w*3.));c*=1.-.5*d;o=vec4(c,1.);}`],
  bg: [VS, `in vec2 v;uniform sampler2D neb;uniform vec2 res;uniform vec4 cam;uniform float t,grid;uniform vec4 wv[6];uniform vec3 wc[6];uniform vec3 c1,c2;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5453);}
void main(){vec2 s=vec2(v.x,1.-v.y)*res-res*.5;vec2 q=s/cam.z+cam.xy;float cs=cos(cam.w),sn=sin(cam.w);vec2 p=vec2(q.x*cs-q.y*sn,q.x*sn+q.y*cs);
vec3 c=texture(neb,p/3400.+.5).rgb;vec3 wl=vec3(0.);vec2 g=p;
for(int i=0;i<6;i++){if(wv[i].w<=0.)continue;vec2 d=p-wv[i].xy;float L=length(d)+1e-3,z=(L-wv[i].z)/58.,e=exp(-z*z)*wv[i].w;g-=d/L*e*46.;wl+=wc[i]*e;}
float L=length(g);g*=1.+.42*exp(-L*L/170000.);
vec2 u=abs(fract(g/78.-.5)-.5)*78.;vec2 fw=fwidth(g)*1.1+.35;vec2 ln=exp(-pow(u/fw,vec2(2.)))+.16*exp(-u/7.);float gr=max(ln.x,ln.y);
float fd=smoothstep(1250.,260.,length(p));c+=(mix(c1,c2,.5+.5*sin(L*.004+t*.25))*.27*fd+wl*.9)*gr*grid;
for(int k=0;k<2;k++){float z=k==0?64.:118.;vec2 pp=p/(k==0?1.5:1.)+float(k)*57.;vec2 ip=floor(pp/z);float r=h(ip);if(r>.62){vec2 o2=vec2(h(ip+7.),h(ip+13.))*.7+.15;float dd=length(fract(pp/z)-o2)*z;float tw=.65+.35*sin(t*(1.+r*3.)+r*40.);c+=mix(vec3(.8,.88,1.),c2+.4,h(ip+3.)*.6)*exp(-dd*dd/(k==0?.9:1.9))*tw*(k==0?.55:.95);}}
o=vec4(c,1.);}`],
  /* 달 모양 틀을 파낸다 */
  cut: ['layout(location=0) in vec2 a;uniform vec3 s;uniform float e;out vec2 v;void main(){v=a;vec2 p=(s.xy+a*s.z*1.12)/e;gl_Position=vec4(p,0.,1.);}', 'in vec2 v;uniform vec3 s;uniform float sd;out vec4 o;void main(){float a=atan(v.y,v.x),r=length(v)*1.12*s.z;float R=s.z*(1.+.018*sin(a*7.+sd)+.012*sin(a*13.+sd*2.3));o=vec4(0.,0.,0.,1.-smoothstep(R-1.2,R+1.2,r));}'],
  dab: ['layout(location=0) in vec2 a;uniform vec3 s;uniform float e;out vec2 v;void main(){v=a;vec2 p=(s.xy+a*s.z)/e;gl_Position=vec4(p,0.,1.);}', 'in vec2 v;uniform vec3 c;uniform float sd;out vec4 o;void main(){float a=atan(v.y,v.x),r=length(v);float w=.60+.13*sin(a*5.+sd)+.10*sin(a*9.-sd*1.7)+.07*sin(a*17.+sd*3.1);float k=1.-smoothstep(w-.3,w+.06,r);o=vec4(c*k,k)*.92;}'],
  moon: ['layout(location=0) in vec2 a;uniform mat3 m;uniform vec2 e;out vec2 p;void main(){p=a*e.x;vec3 q=m*vec3(p*e.y,1.);gl_Position=vec4(q.xy,0.,1.);}', `in vec2 p;uniform sampler2D mk,pt,ow;uniform vec3 c1,c2;uniform float t,ext,eat,born,share;out vec4 o;
float S(vec2 u,float l){float d=exp2(l)*.42/1024.;return .25*(textureLod(mk,u+vec2(d,d),l).r+textureLod(mk,u+vec2(-d,d),l).r+textureLod(mk,u+vec2(d,-d),l).r+textureLod(mk,u-vec2(d,d),l).r);}
float h(vec2 q){return fract(sin(dot(q,vec2(12.98,78.23)))*43758.55);}
float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float sq(float x){return x*x;}
void main(){vec2 u=p/ext*.5+.5;float L=length(p);if(L>ext-2.)discard;float f=S(u,6.1);if(f<.0015)discard;float a=textureLod(mk,u,.3).r,b=S(u,1.7),d=S(u,3.6),e=S(u,5.);
float th=atan(p.x,-p.y)/6.2831853;vec4 w=texture(ow,vec2(th,.5));vec4 q=texture(pt,u);vec3 rc=mix(c1,w.rgb,smoothstep(.1,.6,w.a));
float rim=max(0.,exp(-sq((b-.5)/.30))-.062*(1.-.45*a))*1.06,hot=exp(-sq((b-.5)/.12));
float ns=n(p*.022+3.)*.6+n(p*.06)*.4;float dc=smoothstep(330.,60.,L);vec3 c=vec3(.030,.014,.092)+c2*(.05+.10*ns*(1.-dc))+vec3(.16,.03,.20)*dc*.55;
float dp=clamp((f-.42)/.58,0.,1.),ct=abs(fract(dp*7.+ns*.35-t*.05)-.5);c+=mix(c1,c2,dp)*exp(-pow(ct/max(fwidth(dp*7.),.045),2.))*.20*(1.-dp*.6);
c+=q.rgb*(.16+.42*ns)*(1.-.55*dp);c+=rc*pow(max(0.,1.-d),1.3)*.85+rc*pow(max(0.,1.-e),2.)*.55;
float pu=1.+.08*sin(t*2.6),ht=exp(-pow(L/(62.*pu),2.));float cr=1.-abs(n(p*.034+1.7)*2.-1.);cr=pow(cr,9.)*exp(-L/(90.+170.*eat))*(.3+2.*eat);
c+=vec3(1.,.42,.12)*(ht*1.15+cr*1.5)+vec3(1.,.9,.7)*exp(-pow(L/27.,2.))*1.6+c2*exp(-sq((L-62.)/3.2))*.5;
float bw=1.+born*2.2;float fo=smoothstep(ext-6.,ext-70.,L);vec3 outc=rc*(pow(f,1.6)*.34+pow(e,2.2)*.42+pow(d,2.)*.5)*(1.-a)*fo;
vec3 r=c*a+outc*bw+rc*rim*1.75*bw+vec3(1.)*hot*.62*bw;o=vec4(r,a);}`],
  lens: [VQ, `in vec2 v;in vec4 q;uniform sampler2D t;out vec4 o;
void main(){vec2 p=v*2.-1.;float d=length(p),w=fwidth(d)*.9+.002;float i=1.-smoothstep(.94-w,.94+w,d),rim=smoothstep(.94-w,.94+w,d)*(1.-smoothstep(1.-w,1.+w,d)),z=(d-.94)/.045,gl=exp(-z*z)*.45*i;
vec3 c=texture(t,vec2(v.x,1.-v.y)).rgb*(1.-.22*d*d);o=vec4((c*i+q.rgb*(rim+gl))*q.a,(i+rim)*q.a);}`],
  down: [VS, 'in vec2 v;uniform sampler2D t;uniform vec2 px;uniform float th;out vec4 o;void main(){vec3 c=texture(t,v).rgb*4.+texture(t,v+px).rgb+texture(t,v-px).rgb+texture(t,v+vec2(px.x,-px.y)).rgb+texture(t,v+vec2(-px.x,px.y)).rgb;c*=.125;float l=max(c.r,max(c.g,c.b));o=vec4(c*(th>0.?smoothstep(th,th+.5,l):1.),1.);}'],
  up: [VS, 'in vec2 v;uniform sampler2D t;uniform vec2 px;uniform float k;out vec4 o;void main(){vec3 c=texture(t,v+vec2(px.x*2.,0.)).rgb+texture(t,v-vec2(px.x*2.,0.)).rgb+texture(t,v+vec2(0.,px.y*2.)).rgb+texture(t,v-vec2(0.,px.y*2.)).rgb+2.*(texture(t,v+px).rgb+texture(t,v-px).rgb+texture(t,v+vec2(px.x,-px.y)).rgb+texture(t,v+vec2(-px.x,px.y)).rgb);o=vec4(c/12.*k,1.);}'],
  fin: [VS, `in vec2 v;uniform sampler2D s,b;uniform vec2 res;uniform vec4 wv[4];uniform float bl,vg,hurt,wt;out vec4 o;
void main(){vec2 p=v*res,u=v;float ca=0.;vec2 cd=vec2(0.);for(int i=0;i<4;i++){if(wv[i].w<=0.)continue;vec2 d=p-wv[i].xy;float L=length(d)+1e-3,e=(L-wv[i].z)/(wv[i].z*.22+14.),g=exp(-e*e)*wv[i].w;u-=d/L*g/res;ca+=g;cd+=d/L*g;}
vec3 c=texture(s,u).rgb;if(ca>.3){vec2 k=cd*.45/res;c.r=texture(s,u-k).r;c.b=texture(s,u+k).b;}
c+=texture(b,u).rgb*bl;vec2 q=v-.5;c*=1.-vg*dot(q,q);float ed=smoothstep(.34,.72,length(q*vec2(1.,1.)));c+=vec3(1.,.08,.25)*ed*hurt*.55;
c=max(c,0.);float m=max(c.r,max(c.g,c.b));if(m>1.){vec3 x=c/m;c=mix(x,vec3(1.),1.-exp(-(m-1.)*wt));}o=vec4(c,1.);}`]
};
function prog(vs, fs) {
  const mk = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + s); gl.compileShader(h); return h; }, p = gl.createProgram(), a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { if (gl.isContextLost()) return null; throw new Error('셰이더: ' + (gl.getShaderInfoLog(a) || '') + (gl.getShaderInfoLog(b) || '') + (gl.getProgramInfoLog(p) || '')); }
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(p, i), k = q.name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, q.name); } return { p, u };
}
function tex(w, h, o) { o = o || {}; const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (o.src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.src); else gl.texImage2D(gl.TEXTURE_2D, 0, o.hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, o.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.rep ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (o.mip) gl.generateMipmap(gl.TEXTURE_2D); return t; }
function fbo(w, h, o) { const t = tex(w, h, o), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; }
const NV = 9000, buf = new ArrayBuffer(NV * 4 * 16), fv = new Float32Array(buf), uv = new Uint16Array(buf), cvw = new Uint32Array(buf); let nq = 0, mat = new Float32Array(9), curM = null, vaoS = null, vboS = null, vaoQ = null, mode = 'spr';
function init(canvas) {
  cv = canvas; if (!art) paintArt(); gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); if (!gl) return false; build();
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; }); cv.addEventListener('webglcontextrestored', () => { build(); lost = false; size(W, H, D); if (onLost) onLost(); }); return true;
}
function build() {
  P = {}; for (const k in SRC) P[k] = prog(SRC[k][0], SRC[k][1]); hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); if (hdr) { const f = fbo(4, 4, { hdr: true }); hdr = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.deleteFramebuffer(f.f); gl.deleteTexture(f.t); }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  vaoQ = gl.createVertexArray(); gl.bindVertexArray(vaoQ); const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  vaoS = gl.createVertexArray(); gl.bindVertexArray(vaoS); vboS = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vboS); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 16, 8); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12);
  const ix = new Uint16Array(NV * 6); for (let i = 0, v = 0; i < ix.length; i += 6, v += 4) { ix[i] = v; ix[i + 1] = v + 1; ix[i + 2] = v + 2; ix[i + 3] = v + 2; ix[i + 4] = v + 1; ix[i + 5] = v + 3; } const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
  T.art = tex(0, 0, { src: art, mip: true }); T.own = tex(SLOTS, 1, { rep: true }); T.txt = tex(TXW, TXH); F.mask = fbo(MSZ, MSZ, { mip: true }); F.paint = fbo(MSZ / 2, MSZ / 2); F.neb = fbo(768, 768); F.scene = null; F.lens = null; txReset(); labOn = false; if (labImg) labTex();
}
function size(w, h, d) {
  W = w; H = h; D = d; PW = Math.max(2, Math.round(w * d)); PH = Math.max(2, Math.round(h * d)); if (cv.width !== PW) cv.width = PW; if (cv.height !== PH) cv.height = PH; if (!gl) return;
  if (F.scene && F.scene.w === PW && F.scene.h === PH && F.scene.low === low) return; if (F.scene) for (const f of [F.scene, ...F.b]) { gl.deleteFramebuffer(f.f); gl.deleteTexture(f.t); }
  const o = { hdr: hdr && !low }; F.scene = fbo(PW, PH, o); F.scene.low = low; F.b = []; let a = Math.max(2, PW >> 1), b = Math.max(2, PH >> 1); for (let i = 0; i < 5; i++) { F.b.push(fbo(a, b, o)); a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); }
}
const bind = (u, t, n) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, n); };
const quad = () => { gl.bindVertexArray(vaoQ); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
const target = f => { gl.bindFramebuffer(gl.FRAMEBUFFER, f ? f.f : null); gl.viewport(0, 0, f ? f.w : PW, f ? f.h : PH); };

/* ── 달 ── */
let look = { c1: [0.2, 0.9, 1], c2: [1, 0.3, 0.9] }, mipDirty = false; const ownD = new Uint8Array(SLOTS * 4);
/* prof = 윤곽(각도마다 반지름), look = {c1, c2, sd} */
function moon(prof, core, l) {
  look = l; if (!gl) return; const c = document.createElement('canvas'); c.width = c.height = MSZ; const g = c.getContext('2d'), k = MSZ / 2 / MEXT, n = prof.length; g.fillStyle = '#000'; g.fillRect(0, 0, MSZ, MSZ); g.translate(MSZ / 2, MSZ / 2); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * TAU, r = prof[i % n] * k; g[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, -Math.cos(a) * r); } g.closePath(); g.fill(); g.beginPath(); g.arc(0, 0, core * k, 0, TAU); g.fill();
  gl.bindTexture(gl.TEXTURE_2D, F.mask.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c); mipDirty = true; target(F.paint); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); ownD.fill(0); owners();
  const p = P.neb; target(F.neb); gl.disable(gl.BLEND); gl.useProgram(p.p); gl.uniform3fv(p.u.c1, l.n1 || l.c1); gl.uniform3fv(p.u.c2, l.n2 || l.c2); gl.uniform1f(p.u.sd, l.sd || 0); quad();
}
function owners() { gl.bindTexture(gl.TEXTURE_2D, T.own); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SLOTS, 1, gl.RGBA, gl.UNSIGNED_BYTE, ownD); }
function own(i, rgb) { i = ((i % SLOTS) + SLOTS) % SLOTS * 4; ownD[i] = rgb[0] * 255; ownD[i + 1] = rgb[1] * 255; ownD[i + 2] = rgb[2] * 255; ownD[i + 3] = 255; own.d = true; }
let cutN = 0;
function bite(x, y, r, rgb, core) {
  if (!gl || lost) return; gl.enable(gl.BLEND); cutN += 1.7; if (rgb) { const p = P.dab; target(F.paint); gl.useProgram(p.p); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform3f(p.u.s, x, y, r * 2.25); gl.uniform1f(p.u.e, MEXT); gl.uniform3fv(p.u.c, rgb); gl.uniform1f(p.u.sd, cutN); quad(); }
  const p = P.cut; target(F.mask); gl.useProgram(p.p); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.uniform3f(p.u.s, x, y, r); gl.uniform1f(p.u.e, MEXT); gl.uniform1f(p.u.sd, cutN); quad();
  if (Math.hypot(x, y) - r < core) { gl.enable(gl.SCISSOR_TEST); /* 가운데 핵은 파이지 않는다 */ const k = MSZ / 2 / MEXT, c = core * 0.7 * k; gl.scissor(MSZ / 2 - c, MSZ / 2 - c, c * 2, c * 2); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST); }
  mipDirty = true;
}

/* ── 한 장면 ── */
const wvW = new Float32Array(24), wcW = new Float32Array(18), wvS = new Float32Array(16);
/* c = {x,y,s,r}, o = {t, waves:[{x,y,r,a,rgb,sx,sy,sr,sa}], eat, born, scale, grid} */
function begin(c, o) {
  if (lost || !gl) return false; if (own.d) { own.d = false; owners(); } if (mipDirty) { mipDirty = false; gl.bindTexture(gl.TEXTURE_2D, F.mask.t); gl.generateMipmap(gl.TEXTURE_2D); }
  wvW.fill(0); wcW.fill(0); wvS.fill(0); for (let i = 0; i < Math.min(6, o.waves.length); i++) { const w = o.waves[i]; wvW.set([w.x, w.y, w.r, w.a], i * 4); wcW.set(w.rgb, i * 3); if (i < 4 && !low) wvS.set([w.sx * D, PH - w.sy * D, w.sr * D, w.sa * D], i * 4); }
  target(F.scene); gl.disable(gl.BLEND); let p = P.bg; gl.useProgram(p.p); bind(p.u.neb, F.neb.t, 0); gl.uniform2f(p.u.res, W, H); gl.uniform4f(p.u.cam, c.x, c.y, c.s, c.r); gl.uniform1f(p.u.t, o.t); gl.uniform1f(p.u.grid, o.grid == null ? 1 : o.grid); gl.uniform4fv(p.u.wv, wvW); gl.uniform3fv(p.u.wc, wcW); gl.uniform3fv(p.u.c1, look.n1 || look.c1); gl.uniform3fv(p.u.c2, look.n2 || look.c2); quad();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); worldM(c); p = P.moon; gl.useProgram(p.p); bind(p.u.mk, F.mask.t, 0); bind(p.u.pt, F.paint.t, 1); bind(p.u.ow, T.own, 2); gl.uniformMatrix3fv(p.u.m, false, mat); gl.uniform2f(p.u.e, MEXT, o.scale); gl.uniform1f(p.u.ext, MEXT); gl.uniform1f(p.u.t, o.t); gl.uniform1f(p.u.eat, o.eat); gl.uniform1f(p.u.born, o.born); gl.uniform3fv(p.u.c1, look.c1); gl.uniform3fv(p.u.c2, look.c2); quad(); mode = 'spr'; return true;
}
function worldM(c, w, h) { flush(); const a = Math.cos(c.r), b = Math.sin(c.r), x = 2 * c.s / (w || W), y = -2 * c.s / (h || H); mat[0] = a * x; mat[1] = -b * y; mat[2] = 0; mat[3] = b * x; mat[4] = a * y; mat[5] = 0; mat[6] = -c.x * x; mat[7] = -c.y * y; mat[8] = 1; }
function screenM() { flush(); mat[0] = 2 / W; mat[1] = 0; mat[2] = 0; mat[3] = 0; mat[4] = -2 / H; mat[5] = 0; mat[6] = -1; mat[7] = 1; mat[8] = 1; }
function flush() {
  if (!nq) return; const n = nq; nq = 0; const p = P[mode]; gl.useProgram(p.p); if (p.u.t) bind(p.u.t, mode === 'txt' ? T.txt : mode === 'lens' ? F.lens.t : mode === 'lab' ? T.labA : T.art, 0); if (mode === 'lab') { bind(p.u.n, T.labN, 1); gl.uniform1f(p.u.lb, LBODY); } gl.uniformMatrix3fv(p.u.m, false, mat); if (p.u.gain) gl.uniform1f(p.u.gain, onScreen ? 1.05 : 1.55); gl.bindVertexArray(vaoS); gl.bindBuffer(gl.ARRAY_BUFFER, vboS); gl.bufferSubData(gl.ARRAY_BUFFER, 0, fv.subarray(0, n * 16)); gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
}
let onScreen = false; const pack = (c, a) => ((Math.min(1, Math.max(0, a)) * 255 | 0) << 24 | (c[2] * 255 | 0) << 16 | (c[1] * 255 | 0) << 8 | (c[0] * 255 | 0)) >>> 0;
function vert(o, x, y, u, v, c) { fv[o] = x; fv[o + 1] = y; uv[o * 2 + 4] = u; uv[o * 2 + 5] = v; cvw[o + 3] = c; }
function rect(x, y, ro, x0, y0, x1, y1, u0, v0, u1, v1, c) {
  if (nq >= NV - 2) flush(); const cs = Math.cos(ro), sn = Math.sin(ro), o = nq * 16; vert(o, x + x0 * cs - y0 * sn, y + x0 * sn + y0 * cs, u0, v0, c); vert(o + 4, x + x1 * cs - y0 * sn, y + x1 * sn + y0 * cs, u1, v0, c); vert(o + 8, x + x0 * cs - y1 * sn, y + x0 * sn + y1 * cs, u0, v1, c); vert(o + 12, x + x1 * cs - y1 * sn, y + x1 * sn + y1 * cs, u1, v1, c); nq++;
}
const U16 = 65535;
function spr(name, x, y, ro, kx, ky, rgb, a) {
  if (a <= 0.004) return; const s = SPR[name]; if (!s) return; if (mode !== 'spr') { flush(); mode = 'spr'; } const qx = kx / s.k, qy = ky / s.k; rect(x, y, ro, -s.ax * qx, -s.ay * qy, (s.w - s.ax) * qx, (s.h - s.ay) * qy, s.x / AW * U16, s.y / AH * U16, (s.x + s.w) / AW * U16, (s.y + s.h) / AH * U16, pack(rgb, a));
}
/* ── 시험판: 구운 대포 그림 ──
   두 장을 같은 배치로 받는다. A = 네온을 끈 몸(색·알파), N = 흰 네온만 켠 것(네온관과 그 빛이 몸에 드리운 것).
   화면 색 = 몸 + 자리 색 × N × 1.5 + 하얀 심. 그래서 그림 한 벌로 열두 색이 다 나온다. 굽는 법은 scripts/kaboomoon/lab/README.md.
   셰이더는 그림을 받은 뒤에야 만든다 — 여기서 무엇이 틀어져도 본판은 코드로 그린 대포로 그대로 돈다 */
const LSPR = {}, LABFS = 'in vec2 v;in vec4 q;uniform sampler2D t,n;uniform float lb;out vec4 o;void main(){vec4 a=texture(t,v,-.5);vec3 e=texture(n,v,-.5).rgb;float m=max(e.r,max(e.g,e.b)),c=smoothstep(.8,1.,m);o=vec4(a.rgb*lb+q.rgb*e*1.5+vec3(c*.9),a.a)*q.a;}';
let labImg = null, labOn = false, LW = 1, LH = 1, labFace = [], LBODY = 0.86; const lbaked = {};
function labSet(a, nn, meta) { try { labImg = { a, n: nn }; LW = meta.w; LH = meta.h; for (const k in meta.spr) LSPR[k] = Object.assign({ k: meta.k }, meta.spr[k]); labFace = meta.face || []; if (gl && !lost) labTex(); } catch (_) { labOn = false; } return labOn; }
function labTex() {
  try { if (!P.lab) P.lab = prog(VQ, LABFS); if (!P.lab) return; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); T.labA = tex(0, 0, { src: labImg.a, mip: true }); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); T.labN = tex(0, 0, { src: labImg.n, mip: true }); labOn = true; }
  catch (_) { labOn = false; try { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); } catch (e) {} }
}
const LWH = [0, 0, 0], labTint = c => c[0] > 0.8 && c[1] > 0.8 && c[2] > 0.8 ? (LWH[0] = c[0] * 0.66, LWH[1] = c[1] * 0.7, LWH[2] = c[2] * 0.78, LWH) : c;      /* 흰 자리: 네온관이 통째로 하얗게 뭉치지 않게 관 색만 낮춘다(하얀 심은 남는다) */
function lab(name, x, y, ro, kx, ky, rgb, a) {
  if (a <= 0.004 || !labOn) return; const s = LSPR[name]; if (!s) return; rgb = labTint(rgb); if (mode !== 'lab') { flush(); mode = 'lab'; } const qx = kx / s.k, qy = ky / s.k; rect(x, y, ro, -s.ax * qx, -s.ay * qy, (s.w - s.ax) * qx, (s.h - s.ay) * qy, s.x / LW * U16, s.y / LH * U16, (s.x + s.w) / LW * U16, (s.y + s.h) / LH * U16, pack(rgb, a));
}
/* 글자판·결과 화면용(2D 캔버스): 같은 셈을 작게(1u = 1px) 구워 둔다 */
function labBake(name, rgb) {
  const key = name + rgb.join(); if (lbaked[key]) return lbaked[key]; const s = LSPR[name]; if (!s || !labImg) return null; rgb = labTint(rgb).slice(); const w = Math.round(s.w / s.k), h = Math.round(s.h / s.k), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  g.drawImage(labImg.a, s.x, s.y, s.w, s.h, 0, 0, w, h); const A = g.getImageData(0, 0, w, h), d = A.data; g.clearRect(0, 0, w, h); g.drawImage(labImg.n, s.x, s.y, s.w, s.h, 0, 0, w, h); const e = g.getImageData(0, 0, w, h).data;
  for (let i = 0; i < d.length; i += 4) { const al = d[i + 3] / 255, m = Math.max(e[i], e[i + 1], e[i + 2]) / 255, t = m <= 0.8 ? 0 : m >= 1 ? 1 : (m - 0.8) / 0.2, core = t * t * (3 - 2 * t) * 0.9, R = Math.min(1, d[i] / 255 * al * LBODY + rgb[0] * e[i] / 255 * 1.5 + core), Gn = Math.min(1, d[i + 1] / 255 * al * LBODY + rgb[1] * e[i + 1] / 255 * 1.5 + core), Bl = Math.min(1, d[i + 2] / 255 * al * LBODY + rgb[2] * e[i + 2] / 255 * 1.5 + core), a = Math.max(al, R, Gn, Bl); d[i] = a ? R / a * 255 : 0; d[i + 1] = a ? Gn / a * 255 : 0; d[i + 2] = a ? Bl / a * 255 : 0; d[i + 3] = a * 255; }
  g.putImageData(A, 0, 0); return (lbaked[key] = c);
}
/* 포탄 하나. r = 색 몸의 반지름, tail = 뒤쪽으로 늘어난 배수(빠를수록 길다), me = 내 것 */
function orb(x, y, ro, r, tail, rgb, a, me) {
  if (a <= 0.004) return; if (mode !== 'orb') { flush(); mode = 'orb'; } const E = r * 4, h = U16 >> 1, c = (((Math.min(1, Math.max(0, a)) * 127 | 0) + (me ? 128 : 0)) << 24 | (rgb[2] * 255 | 0) << 16 | (rgb[1] * 255 | 0) << 8 | (rgb[0] * 255 | 0)) >>> 0;
  rect(x, y, ro, 0, -E, E, E, h, 0, U16, U16, c); rect(x, y, ro, -E * tail, -E, 0, E, 0, 0, h, U16, c);
}
/* 빛줄기: 점 줄을 따라 굵기·세기가 변하는 띠. at(i) → [x,y], wa(f) → [굵기, 세기] (f: 0 꼬리 … 1 머리) */
function beam(pts, n, wid, rgb, al, taper, pro) {
  if (n < 2) return; const s = SPR.beam, u = (s.x + s.w / 2) / AW * U16, v0 = pro ? 0 : (s.y + 1) / AH * U16, v1 = pro ? U16 : (s.y + s.h - 1) / AH * U16, md = pro ? 'ray' : 'spr'; if (mode !== md) { flush(); mode = md; } let px = pts[0], py = pts[1], ox = 0, oy = 0, pw = 0, pc = 0;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2], y = pts[i * 2 + 1], j = i < n - 1 ? i + 1 : i, h = i ? i - 1 : 0, dx = pts[j * 2] - pts[h * 2], dy = pts[j * 2 + 1] - pts[h * 2 + 1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, f = i / (n - 1), w = wid * (taper ? 0.2 + 0.8 * f : 1), c = pack(rgb, al * (taper ? f * f * 0.85 + 0.15 * f : 1));
    if (i) { if (nq >= NV - 2) flush(); const o = nq * 16; vert(o, px + ox * pw, py + oy * pw, u, v0, pc); vert(o + 4, x + nx * w, y + ny * w, u, v0, c); vert(o + 8, px - ox * pw, py - oy * pw, u, v1, pc); vert(o + 12, x - nx * w, y - ny * w, u, v1, c); nq++; } px = x; py = y; ox = nx; oy = ny; pw = w; pc = c;
  }
}
/* 장면을 화면에 올린다(번짐 + 물결) */
/* 번짐: th 이보다 밝은 것만 번진다 · k 넓은 단이 남는 몫 · bl 얹는 세기 · wt 1 을 넘은 빛이 하양으로 가는 빠르기 */
const FX = { th: 0.46, k: 0.66, bl: 0.36, wt: 0.22 };      /* 2026-12-25 이전: .22 · .86 · .5 · .55 — 번짐이 선을 덮어 흐려 보였다 */
function finish(o) {
  flush(); gl.disable(gl.BLEND); let p = P.down; gl.useProgram(p.p); const n = low ? 4 : 5; for (let i = 0; i < n; i++) { const s = i ? F.b[i - 1] : F.scene; target(F.b[i]); bind(p.u.t, s.t, 0); gl.uniform2f(p.u.px, 0.75 / s.w, 0.75 / s.h); gl.uniform1f(p.u.th, i ? 0 : FX.th); quad(); }
  p = P.up; gl.useProgram(p.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = n - 1; i > 0; i--) { const s = F.b[i]; target(F.b[i - 1]); bind(p.u.t, s.t, 0); gl.uniform2f(p.u.px, 0.5 / s.w, 0.5 / s.h); gl.uniform1f(p.u.k, FX.k); quad(); }
  gl.disable(gl.BLEND); target(null); p = P.fin; gl.useProgram(p.p); bind(p.u.s, F.scene.t, 0); bind(p.u.b, F.b[0].t, 1); gl.uniform2f(p.u.res, PW, PH); gl.uniform4fv(p.u.wv, wvS); gl.uniform1f(p.u.bl, FX.bl); gl.uniform1f(p.u.wt, FX.wt); gl.uniform1f(p.u.vg, 0.75); gl.uniform1f(p.u.hurt, o.hurt || 0); quad();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); screenM(); onScreen = true;
}
function end() { flush(); onScreen = false; }
/* 표적 확대 창: 작은 판에 같은 달을 다른 자리·배율로 한 번 더 그린다(번짐 없음). lensBegin → 세계 그리기 → lensEnd → lens(화면 자리).
   장면을 화면에 올리기(finish) 전에 부른다 — 화면에 그리던 도중에 다른 판으로 갔다 오면 폰 GPU 가 화면 전체를 저장했다 다시 읽는다 */
let lensWas = false;
function lensBegin(c, px, o) {
  if (lost || !gl) return false; flush(); lensWas = onScreen; onScreen = true;      /* 창 안은 번짐을 거치지 않으니 화면에 바로 그릴 때의 밝기로 */ const n = Math.max(32, Math.round(px * D)); if (!F.lens || F.lens.w !== n) { if (F.lens) { gl.deleteFramebuffer(F.lens.f); gl.deleteTexture(F.lens.t); } F.lens = fbo(n, n); }
  target(F.lens); gl.disable(gl.BLEND); gl.clearColor(0.02, 0.012, 0.06, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); worldM(c, px, px);
  const p = P.moon; gl.useProgram(p.p); bind(p.u.mk, F.mask.t, 0); bind(p.u.pt, F.paint.t, 1); bind(p.u.ow, T.own, 2); gl.uniformMatrix3fv(p.u.m, false, mat); gl.uniform2f(p.u.e, MEXT, 1); gl.uniform1f(p.u.ext, MEXT); gl.uniform1f(p.u.t, o.t); gl.uniform1f(p.u.eat, o.eat); gl.uniform1f(p.u.born, 0); gl.uniform3fv(p.u.c1, look.c1); gl.uniform3fv(p.u.c2, look.c2); quad(); mode = 'spr'; return true;
}
function lensEnd() { flush(); onScreen = lensWas; if (lensWas) { target(null); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); screenM(); } }
function lens(x, y, r, rgb, a) { if (!F.lens || a <= 0.004) return; if (mode !== 'lens') { flush(); mode = 'lens'; } rect(x, y, 0, -r, -r, r, r, 0, 0, U16, U16, pack(rgb, a)); }

/* ── 글자: 한 번 그린 말은 판에 남겨 두고 다시 쓴다 ── */
const TXW = 1024, TXH = 1024; let tc = null, tg = null, txt = {}, tx = 2, ty = 2, trow = 0;
function txReset() { if (!tc) { tc = document.createElement('canvas'); tc.width = TXW; tc.height = 220; tg = tc.getContext('2d', { willReadFrequently: true }); } txt = {}; tx = ty = 2; trow = 0; }
/* px = 화면 높이. style: 'num'(두툼한 숫자) 'name'(이름표) 'big'(큰 말) */
function text(str, x, y, px, css, a, o) {
  if (!str || a <= 0.01) return 0; o = o || {}; const q = Math.min(104, Math.max(12, Math.ceil(px * D / 8) * 8)), key = str + '|' + q + css + (o.st || ''); let s = txt[key];
  if (!s) {
    const f = o.st === 'name' ? '800 ' + q + 'px "Noto Sans KR",Pretendard,"Apple SD Gothic Neo","Malgun Gothic","Hiragino Sans","PingFang SC",system-ui,sans-serif' : o.st === 'emo' ? q + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif' : '400 ' + q + 'px Jua,"Noto Sans KR","Hiragino Maru Gothic ProN","PingFang SC","Microsoft YaHei",system-ui,sans-serif'; tg.font = f; const pad = o.st === 'emo' ? 2 : Math.ceil(q * (o.st === 'name' ? 0.3 : 0.62)), w = Math.min(TXW - 4, Math.ceil(tg.measureText(str).width) + pad * 2), h = Math.min(218, Math.ceil(q * 1.25) + pad * 2);
    if (tx + w + 2 > TXW) { tx = 2; ty += trow + 2; trow = 0; } if (ty + h > TXH) { flush(); txReset(); return text(str, x, y, px, css, a, o); }
    tg.setTransform(1, 0, 0, 1, 0, 0); tg.clearRect(0, 0, TXW, 220); tg.font = f; tg.textAlign = 'center'; tg.textBaseline = 'middle'; tg.lineJoin = 'round'; const cx = w / 2, cy = h / 2 + q * 0.04;
    if (o.st === 'emo') { tg.fillStyle = '#000'; tg.fillText(str, cx, cy); } else if (o.st === 'name') { tg.strokeStyle = 'rgba(5,3,16,.86)'; tg.lineWidth = q * 0.34; tg.strokeText(str, cx, cy); tg.fillStyle = css; tg.fillText(str, cx, cy); }
    else { tg.shadowColor = css; tg.shadowBlur = Math.min(24, q * 0.3); tg.strokeStyle = 'rgba(6,3,20,.8)'; tg.lineWidth = q * 0.2; tg.strokeText(str, cx, cy); tg.shadowBlur = 0; tg.strokeStyle = css; tg.lineWidth = q * 0.11; tg.strokeText(str, cx, cy); tg.fillStyle = '#fff'; tg.fillText(str, cx, cy); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.txt); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, tx, ty, gl.RGBA, gl.UNSIGNED_BYTE, tg.getImageData(0, 0, w, h)); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); s = txt[key] = { x: tx + 1, y: ty + 1, w: w - 2, h: h - 2, k: 1 / q, tw: w - pad * 2 };     /* 한 칸 안쪽만 읽는다 — 옆 글자가 실선으로 새어 나온다 */ tx += w + 2; trow = Math.max(trow, h);
  }
  if (mode !== 'txt') { flush(); mode = 'txt'; } const k = px * s.k, al = o.al == null ? 0.5 : o.al; rect(x, y, o.ro || 0, -s.w * k * al, -s.h * k / 2, s.w * k * (1 - al), s.h * k / 2, s.x / TXW * U16, s.y / TXH * U16, (s.x + s.w) / TXW * U16, (s.y + s.h) / TXH * U16, pack([1, 1, 1], a)); return s.tw * k;
}
function clearText() { if (gl && !lost) { flush(); txReset(); } }
function setLow(v) { if (low === v) return; low = v; if (gl) size(W, H, D); }
window.KBG = { fx: FX, world: worldM, screen: screenM, init, size, moon, bite, own, begin, spr, orb, beam, finish, end, lensBegin, lensEnd, lens, text, clearText, bake, setLow, paintArt, SPR, ICON, FACE_AT, SLOTS, MEXT, lab, labSet, labBake, LSPR, get labOn() { return labOn; }, set labBody(v) { LBODY = +v || 0.86; for (const k in lbaked) delete lbaked[k]; }, get labFace() { return labFace; }, get ok() { return !!gl && !lost; }, get hdr() { return hdr; }, set onRestore(f) { onLost = f; }, get art() { return art; }, get gl() { return gl; } };
})();
