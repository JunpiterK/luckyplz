"""카붐문 시험판 — 대포 두 대(균형포 0 · 중포 1)의 몸과 포신. 이 파일이 단일 원본이다.
blender -b -P cannon_scene.py -- [--kind 0|1|all] [--part body|barrel|all] [--pass A|N|all] [--spp 192] [--scale 2] [--out 폴더]
선형 · 미리 곱한 RGBA 를 npy 로 남기고(<part><kind>_<pass>.npy), cannon_bake.py 가 아틀라스를 만든다.
좌표: 장면 1 = 게임 10u. X 오른쪽, Z 위(= 게임 −y), 카메라는 −Y 에서 정측면 직교. 원점 = 바닥 가운데(포신은 회전축).
A = 네온을 끈 몸(정면광 + 카메라 축 둘레로 대칭인 환경). N = 흰 네온만 켠 것.
"""
import bpy, bmesh, sys, os, math, time
import numpy as np
from math import sin, cos, pi, radians as rad
from mathutils import Vector, Matrix

ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(k, d): return ARG[ARG.index('--' + k) + 1] if '--' + k in ARG else d
KIND, PART, PASS = opt('kind', 'all'), opt('part', 'all'), opt('pass', 'all')
SPP, SCALE = int(opt('spp', 192)), float(opt('scale', 2))
OUT = opt('out', os.path.join(os.environ['TEMP'], 'kbm_lab_art')); os.makedirs(OUT, exist_ok=True)
CELL = dict(body=(168, 136, 84, 116), barrel=(112, 72, 28, 36))   # 칸 가로·세로·기준점 (u) — cannon_bake.py 와 같다
K = 3

lin = lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
hx = lambda h: tuple(lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))
M = {}; S = None

# ───────────────────────── 재질 ─────────────────────────
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n = m.node_tree; n.nodes.clear()
    return m, n, n.nodes.new('ShaderNodeOutputMaterial')

def paint(name, c, rough=.35, metal=.4, coat=1.0, crough=.07, bump=0, ao=.9):
    """ao = 맞닿는 틈을 어둡게 하는 세기. 빛의 방향과 무관해 몸이 돌아도 어색하지 않다."""
    m, n, o = mat(name); p = n.nodes.new('ShaderNodeBsdfPrincipled')
    for k, v in (('Base Color', (*c, 1)), ('Roughness', rough), ('Metallic', metal), ('Coat Weight', coat), ('Coat Roughness', crough)):
        p.inputs[k].default_value = v
    if ao:
        a = n.nodes.new('ShaderNodeAmbientOcclusion'); a.inputs['Distance'].default_value = .9; a.samples = 8
        r = n.nodes.new('ShaderNodeMapRange'); n.links.new(a.outputs['AO'], r.inputs[0]); r.inputs[1].default_value = .15; r.inputs[2].default_value = .9; r.inputs[3].default_value = 1 - ao
        x = n.nodes.new('ShaderNodeVectorMath'); x.operation = 'SCALE'; x.inputs[0].default_value = c; n.links.new(r.outputs[0], x.inputs['Scale']); n.links.new(x.outputs[0], p.inputs['Base Color'])
        y = n.nodes.new('ShaderNodeMath'); y.operation = 'MULTIPLY'; y.inputs[1].default_value = coat; n.links.new(r.outputs[0], y.inputs[0]); n.links.new(y.outputs[0], p.inputs['Coat Weight'])
    if bump:
        t = n.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 30
        g = n.nodes.new('ShaderNodeTexCoord'); n.links.new(g.outputs['Object'], t.inputs['Vector'])
        b = n.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .02
        n.links.new(t.outputs['Fac'], b.inputs['Height']); n.links.new(b.outputs['Normal'], p.inputs['Normal'])
    n.links.new(p.outputs[0], o.inputs[0]); return m

CAST, GLOSS = 11.0, .7
# 관 단면의 밝기 (가운데에서 떨어진 비율, 표시값 sRGB). 게임이 0.8 위만 하얗게 태우니 심은 굵기의 1/4 이 넘지 않게 한다
TUBE = [(0, .93), (.15, .92), (.28, .76), (.5, .69), (.8, .60), (1, .50)]
def neon(name, axis=False, cast=CAST):
    """켜면 흰 관. 카메라에는 TUBE 단면(밝은 심 → 부드럽게 어두운 가장자리)으로 보인다.
    둘레를 비추는 세기(cast)와 비쳐 보이는 세기(GLOSS)는 따로. axis = 포신 고리: 심이 고리를 따라 끝까지 간다."""
    m, n, o = mat(name); N = n.nodes; L = n.links
    ge = N.new('ShaderNodeNewGeometry')
    if axis: v = N.new('ShaderNodeSeparateXYZ'); L.new(ge.outputs['Normal'], v.inputs[0]); q = N.new('ShaderNodeMath'); q.operation = 'ABSOLUTE'; L.new(v.outputs[0], q.inputs[0])
    else:                                                            # 관 가운데에서 떨어진 비율 = sin(면이 카메라와 이루는 각)
        v = N.new('ShaderNodeVectorMath'); v.operation = 'CROSS_PRODUCT'; L.new(ge.outputs['Normal'], v.inputs[0]); L.new(ge.outputs['Incoming'], v.inputs[1])
        q = N.new('ShaderNodeVectorMath'); q.operation = 'LENGTH'; L.new(v.outputs[0], q.inputs[0])
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = 'LINEAR'; e = r.color_ramp.elements; L.new(q.outputs['Value'] if not axis else q.outputs[0], r.inputs[0])
    while len(e) < len(TUBE): e.new(.5)
    for k, (t, c) in zip(e, TUBE): k.position = t; k.color = (lin(c),) * 3 + (1,)
    lp = N.new('ShaderNodeLightPath'); g = N.new('ShaderNodeMix'); g.inputs[2].default_value = cast; g.inputs[3].default_value = GLOSS; L.new(lp.outputs['Is Glossy Ray'], g.inputs[0])
    mx = N.new('ShaderNodeMix'); L.new(g.outputs[0], mx.inputs[2]); L.new(lp.outputs['Is Camera Ray'], mx.inputs[0]); L.new(r.outputs[0], mx.inputs[3])
    e = N.new('ShaderNodeEmission'); L.new(mx.outputs[0], e.inputs[1]); L.new(e.outputs[0], o.inputs[0]); return m

def materials(on):
    M.clear()
    M.update(
        body=paint('body', hx('4a4478'), .24, .55, 1, .05, .02), plate=paint('plate', hx('38345c'), .26, .55, 1, .06, .02),
        armor=paint('armor', hx('413b68'), .42, .35, .35, .3, .02),
        dark=paint('dark', hx('1e1c30'), .42, .4, .5, .2), rubber=paint('rubber', hx('15141e'), .5, 0, .3, .32, .2),
        metal=paint('metal', hx('6a66a0'), .22, .85, .6, .08), bolt=paint('bolt', hx('807cae'), .28, .85, 0, ao=.5),
        screen=paint('screen', hx('08070f'), .3, 0, 1, .05, ao=0), line=paint('line', hx('0a0912'), .8, 0, 0, ao=0))
    if on: M.update(neon=neon('neon'), ringn=neon('ringn', True, 9))
    else:
        off = paint('off', hx('0c0b16'), 1, 0, 0, ao=0); off.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = .1; M.update(neon=off, ringn=off)

# ───────────────────────── 모양 도구 ─────────────────────────
def link(ob): S.collection.objects.link(ob); return ob
def finish(me, name, m, bevel=0, seg=4, sharp=38):
    ob = link(bpy.data.objects.new(name, me)); me.materials.append(M[m])
    for p in me.polygons: p.use_smooth = True
    if bevel:
        b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = rad(40); b.harden_normals = True
    else: me.set_sharp_from_angle(angle=rad(sharp))
    return ob
def mesh(bm, name):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return me

def rounded(pts, k=10):
    """(x, z, r) 꼭짓점들을 둥글린 폐곡선으로."""
    out = []; n = len(pts)
    for i, (x, z, r) in enumerate(pts):
        p = Vector((x, z)); a = Vector(pts[i - 1][:2]) - p; b = Vector(pts[(i + 1) % n][:2]) - p
        if r <= 0: out.append((x, z)); continue
        a.normalize(); b.normalize(); h = a.angle(b) / 2; d = r / math.tan(h)
        c = p + (a + b).normalized() * (r / sin(h)); s = p + a * d - c; e = p + b * d - c
        a0 = math.atan2(s.y, s.x); da = (math.atan2(e.y, e.x) - a0 + pi) % (2 * pi) - pi
        out += [(c.x + r * cos(a0 + da * j / k), c.y + r * sin(a0 + da * j / k)) for j in range(k + 1)]
    return out
def dens(p, st=.08, cyc=True):
    o = []
    for i in range(len(p) if cyc else len(p) - 1):
        a, b = p[i], p[(i + 1) % len(p)]; m = max(1, int(math.dist(a, b) / st))
        o += [(a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m) for j in range(m)]
    return o if cyc else o + [p[-1]]
def rr(cx, cz, w, h, r, k=10): return rounded([(cx - w, cz - h, r), (cx + w, cz - h, r), (cx + w, cz + h, r), (cx - w, cz + h, r)], k)
def sym(half): return half + [(-x, z, r) for x, z, r in half[::-1]]      # 오른쪽 반(아래→위)을 적으면 왼쪽을 만든다

class Pillow:
    """윤곽을 부풀린 껍질. 정측면에서도 면이 평평하게 죽지 않도록 가운데가 불룩하다."""
    def __init__(s, pts, c, y0, depth, n=2.6):
        s.o = dens(rounded(pts)); s.c = c; s.y0 = y0; s.d = depth; s.n = n
        a = np.array([math.atan2(z - c[1], x - c[0]) for x, z in s.o]); r = np.array([math.dist(p, c) for p in s.o])
        i = np.argsort(a); s.a, s.r = a[i], r[i]
    def y(s, x, z, off=0):
        t = math.dist((x, z), s.c) / float(np.interp(math.atan2(z - s.c[1], x - s.c[0]), s.a, s.r, period=2 * pi))
        return s.y0 - s.d * max(0, 1 - min(t, 1) ** s.n) ** (1 / s.n) - off
    def p(s, x, z, off=0): return Vector((x, s.y(x, z, off), z))
    def build(s, name, m, back=1.2):
        bm = bmesh.new(); ce = bm.verts.new((s.c[0], s.y0 - s.d, s.c[1])); prev = None; n = len(s.o); Q = 44
        for k in range(1, Q + 2):
            t = sin(pi / 2 * min(k, Q) / Q); yy = s.y0 - s.d * max(0, 1 - t ** s.n) ** (1 / s.n) + (back if k > Q else 0)
            cur = [bm.verts.new((s.c[0] + (x - s.c[0]) * t, yy, s.c[1] + (z - s.c[1]) * t)) for x, z in s.o]
            for i in range(n):
                j = (i + 1) % n; bm.faces.new((ce, cur[i], cur[j]) if prev is None else (prev[i], cur[i], cur[j], prev[j]))
            prev = cur
        return finish(mesh(bm, name), name, m, sharp=70)

def decal(H, name, pts, off, m, bulge=0, edge=.12, deep=.3):
    """껍질 H 곡면을 따라 붙는 판. 가장자리는 edge 만큼 둥글게 말려 들어간다."""
    o = dens(pts); cx = sum(p[0] for p in o) / len(o); cz = sum(p[1] for p in o) / len(o); R = min(math.dist(p, (cx, cz)) for p in o)
    bm = bmesh.new(); ce = bm.verts.new(H.p(cx, cz, off + bulge)); prev = None; e = min(edge / R, .9)
    ts = [(1 - e) * k / 12 for k in range(1, 13)] + [1 - e + e * sin(pi / 2 * k / 6) for k in range(1, 7)] + [1.0]
    for k, t in enumerate(ts):
        dr = 0 if t <= 1 - e else edge * (1 - math.sqrt(max(0, 1 - ((t - 1 + e) / e) ** 2)))
        if k == len(ts) - 1: dr = edge + deep
        cur = [bm.verts.new(H.p(cx + (x - cx) * t, cz + (z - cz) * t, off + bulge * (1 - t * t) - dr)) for x, z in o]
        for i in range(len(o)):
            j = (i + 1) % len(o); bm.faces.new((ce, cur[i], cur[j]) if prev is None else (prev[i], cur[i], cur[j], prev[j]))
        prev = cur
    return finish(mesh(bm, name), name, m, sharp=70)

def prism(name, pts, y0, y1, m, bevel=.08, xf=None, k=8):
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, y0, z)) for x, z in rounded(pts, k)])
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, y1 - y0, 0), verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)])
    if xf: bm.transform(xf)
    return finish(mesh(bm, name), name, m, bevel)
def box(name, x0, x1, z0, z1, y0, y1, m, r=.08, bevel=.03, xf=None):
    return prism(name, [(x0, z0, r), (x1, z0, r), (x1, z1, r), (x0, z1, r)], y0, y1, m, bevel, xf, 5)

def lathe(name, prof, org, d, m, n=96, sharp=38):
    q = Vector((0, 0, 1)).rotation_difference(Vector(d).normalized()).to_matrix().to_4x4(); q.translation = Vector(org)
    bm = bmesh.new(); rings = [[bm.verts.new((0, 0, t))] if r < 1e-5 else [bm.verts.new((r * cos(2 * pi * i / n), r * sin(2 * pi * i / n), t)) for i in range(n)] for t, r in prof]
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1 and len(b) == 1: continue
            bm.faces.new([a[0], b[j], b[i]] if len(a) == 1 else [a[i], a[j], b[0]] if len(b) == 1 else [a[i], a[j], b[j], b[i]])
    bm.transform(q); return finish(mesh(bm, name), name, m, 0, 0, sharp)
def soft(r, t0, t1, e, k=6):
    p = [(t0, 0)] + [(t0 + e - e * cos(pi / 2 * i / k), r - e + e * sin(pi / 2 * i / k)) for i in range(k + 1)]
    return p + [(t1 - e + e * sin(pi / 2 * i / k), r - e + e * cos(pi / 2 * i / k)) for i in range(k + 1)] + [(t1, 0)]
def ball(name, p, r, m): return lathe(name, [(-r * cos(pi * i / 20), r * sin(pi * i / 20)) for i in range(21)], p, (0, 0, 1), m, 48)

def tube(name, pts, r, m, cyc=False):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 8
    s = cu.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = cyc
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    s.use_smooth = True; link(bpy.data.objects.new(name, cu)); cu.materials.append(M[m])
    if not cyc and r > .05:
        for p in (pts[0], pts[-1]): ball('cap', p, r, m)
def ring(name, c, d, R, r, m, n=96):
    q = Vector((0, 0, 1)).rotation_difference(Vector(d).normalized())
    tube(name, [Vector(c) + q @ Vector((R * cos(2 * pi * i / n), R * sin(2 * pi * i / n), 0)) for i in range(n)], r, m, True)
FR = (0, -1, 0)
def bolt(p, r=.10): lathe('bolt', soft(r, -.05, .07, .035), p, FR, 'bolt', 6 if r > .11 else 24, 30)
def on(H, pts, off, st=.08): return [H.p(x, z, off) for x, z in dens(pts, st, False)]
def groove(H, pts, r=.035): tube('groove', on(H, pts, -.005), r, 'line')

def wheel(x, z, R, y, w=1.0, lug=18, rim=.60, hub=.24, ringhub=0, spokes=5):
    """도톰한 타이어(옆면이 불룩하다) + 오목한 휠. ringhub 를 주면 허브가 점이 아니라 굵은 네온 고리다."""
    q = R * rim; mid = (R + q) / 2; hw = (R - q) / 2
    side = [(mid + hw * cos(a), .42 * sin(a)) for a in [rad(180 - 180 * i / 22) for i in range(23)]]
    lathe('tire', [(-w, q)] + [(t, r) for r, t in side] + [(-w, R)], (x, y, z), FR, 'rubber', 96, 80)
    ring('bead', (x, y - .30, z), FR, mid + hw * .30, .035, 'line')
    for i in range(lug):
        xf = Matrix.Translation((x, 0, z)) @ Matrix.Rotation(-2 * pi * i / lug, 4, 'Y')
        box('lug', -.11, .11, R - .20, R + .04, y - .16, y + w * .8, 'rubber', .04, .04, xf)
    lathe('rim', [(-.45, 0), (-.40, q * .55), (-.34, q * .74), (-.05, q * .88), (.10, q * .93), (.12, q), (.04, q + .06), (-.1, q + .07)], (x, y, z), FR, 'metal', 96, 50)
    for i in range(spokes):
        xf = Matrix.Translation((x, 0, z)) @ Matrix.Rotation(-(2 * pi * i / spokes), 4, 'Y')
        box('spoke', -.12, .12, hub, q * .90, y - .08, y + .3, 'plate', .05, .05, xf)
    if ringhub:
        lathe('hubc', soft(ringhub + .02, -.2, .16, .10), (x, y, z), FR, 'dark', 64); ring('hubr', (x, y - .16, z), FR, ringhub, .14, 'neon')
        lathe('cap', soft(ringhub * .5, 0, .16, .07), (x, y - .16, z), FR, 'metal', 6, 30)
    else:
        lathe('hubc', soft(hub + .13, -.2, .18, .08), (x, y, z), FR, 'dark', 48); ball('hubn', (x, y - .16, z), hub, 'neon')

def face(H, cz, w, h, sh, rim, bez):
    """유리 화면: 어두운 판 → 네온 테 → 볼록한 유리. sh(q) = 화면 윤곽을 q 만큼 넓힌 꼭짓점."""
    decal(H, 'bezel', sh(bez), .14, 'dark', 0, .14)
    y0 = H.y(0, cz)
    class G:
        def p(s, x, z, off=0): return Vector((x, y0 - off + .16 * (x / w) ** 2 + .10 * ((z - cz) / h) ** 2, z))
    decal(G(), 'screen', sh(0), .34, 'screen', 0, .22, 1.4)
    q = rim * .95; tube('rim', [H.p(x, z, .20) for x, z in dens(sh(q))], rim, 'neon', True)
def pad(name, pts, y0, d, m, n=3.2, back=1.4):
    """작은 판도 가운데가 불룩한 껍질로 — 정면에서 단색 도형으로 죽지 않는다."""
    P = Pillow(pts, (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)), y0, d, n); P.build(name, m, back); return P

# ───────────────────────── 균형포 ─────────────────────────
FACE = [(0, -39.8, 46, 26.4), (0, -39.2, 49, 19.6)]                      # 가운데 x · y · 가로 · 세로 (u) — cannon_bake.py 와 같다
def body0():
    # 돔: 포신 축(0, 5.2) 둘레로 거의 둥글어 어느 각도에서도 포신이 같은 만큼 나온다
    top = [(2.92 * cos(a), 5.1 + 3.05 * sin(a), 0) for a in [rad(2 + 88 * i / 20) for i in range(20)]]
    H = Pillow(sym([(2.55, 1.9, .5), (2.98, 3.0, 1.2)] + top + [(.001, 8.15, 0)]), (0, 4.9), .5, 3.1, 2.25); H.build('dome', 'body')
    A = lambda R, a0, a1, n=60: [(.98 * R * cos(rad(a0 + (a1 - a0) * i / n)), 5.1 + R * sin(rad(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
    tube('arcb', on(H, A(2.36, 24, 156), -.16), .27, 'line'); tube('arc', on(H, A(2.36, 24, 156), .07), .18, 'neon')
    decal(H, 'brow', rounded([(-1.05, 5.98, .2), (1.05, 5.98, .2), (.66, 6.80, .22), (-.66, 6.80, .22)]), .10, 'plate', .03, .12)
    for i in range(3): decal(H, 'vent', rr(0, 6.19 + i * .20, .44 - i * .06, .05, .045), .14, 'line', 0, .02)
    for s in (-1, 1):
        bolt(H.p(s * .78, 6.18, .10), .07)
        groove(H, [(s * 1.16, 7.18), (s * .98, 7.86)]); groove(H, [(s * 2.72, 5.62), (s * 2.92, 5.62)])
        for i in range(3): decal(H, 'ear', rr(s * 2.76, 4.55 + i * .26, .11, .06, .05), .01, 'line', 0, .02)
        bolt(H.p(s * 2.74, 5.95, 0), .07)
    decal(H, 'hatch', rr(0, 7.82, .62, .13, .10), .03, 'plate', .03, .08)
    face(H, 3.98, 2.30, 1.32, lambda q: rr(0, 3.98, 2.30 + q, 1.32 + q, .92 + q), .19, .42)
    # 날씬한 차대 + 치마선
    C = Pillow(sym([(4.50, 1.20, .30), (4.95, 1.60, .28), (4.86, 2.24, .30), (4.1, 2.66, .34)]), (0, 1.95), -2.5, 1.25, 3.8); C.build('hull', 'body', 3.0)
    tube('bed', [v + Vector((0, .08, 0)) for v in on(C, [(-3.95, 2.12), (3.95, 2.12)], .0)], .27, 'line'); tube('skirt', on(C, [(-3.92, 2.12), (3.92, 2.12)], .04), .195, 'neon')
    for s in (-1, 1): bolt(C.p(s * 4.42, 2.04, .0), .11); groove(C, [(s * 1.69, 1.24), (s * 1.69, 1.82)]); bolt(C.p(s * 1.42, 1.56, 0), .07); bolt(C.p(s * 1.96, 1.56, 0), .07); decal(C, 'vent', rr(s * 3.38, 1.60, .52, .07, .06), .01, 'line', 0, .03)
    # 바퀴 사이 흙받기: 바퀴를 따라 둥글게 파인 판. 허리는 채우고 아래 틈(z < .62)은 비워 바퀴 셋이 갈라져 보인다
    Ra = 1.34; h = math.asin((.95 - .62) / Ra); w0 = 1.69 - Ra * cos(h)
    for s in (-1, 1):
        arc = [(1.69 - Ra * cos(t), .95 + Ra * sin(t), 0) for t in [-h + (h + rad(52)) * i / 14 for i in range(15)]]
        P = Pillow([(s * 1.69 - x, z, r) for x, z, r in arc[::-1]] + [(s * 1.69 + x, z, r) for x, z, r in arc], (s * 1.69, 1.25), -2.95, .42, 3.0); P.build('fender', 'armor', 1.2)
        bolt(P.p(s * 1.69, 1.06, 0), .10)
    box('axle', -3.4, 3.4, .72, 1.5, -1.9, -1.2, 'dark', .1, .05)
    for x in (-3.38, 0, 3.38): wheel(x, .95, 1.21, -2.75, 1.2)
    # 짧은 안테나: 차대 끝에서 바깥으로 눕힌다. 포신이 수평 아래(194도)로 내려와도 포구 앞을 가리지 않는다
    a, b = Vector((-4.40, -2.4, 2.40)), Vector((-4.73, -2.4, 2.86))
    lathe('ab', soft(.24, 0, .30, .08), a, b - a, 'dark', 40); tube('ant', [a, b], .085, 'metal'); ball('bulb', b, .25, 'neon')

def barrel0():
    X = (1, 0, 0); O = (0, 0, 0)
    lathe('root', [(-1.05 * cos(pi / 2 * i / 12), 1.08 * sin(pi / 2 * i / 12)) for i in range(13)] + [(2.55, 1.08), (2.66, .98), (2.66, .8)], O, X, 'plate')
    lathe('tubeb', [(2.6, 0), (2.6, .84), (5.0, .84), (5.0, 0)], O, X, 'body')
    for t in (3.40, 4.16):
        ring('coil', (t, 0, 0), X, .92, .185, 'ringn')
        for d in (-.27, .27): lathe('collar', [(t + d - .06, .8), (t + d - .06, .92), (t + d - .03, .95), (t + d + .03, .95), (t + d + .06, .92), (t + d + .06, .8)], O, X, 'dark')
    lathe('muz', [(4.52, .8), (4.56, .98), (4.70, 1.12), (5.02, 1.32), (5.12, 1.36), (5.46, 1.36), (5.54, 1.28), (5.54, .9), (5.3, 0)], O, X, 'body', sharp=30)
    ring('mring', (5.68, 0, 0), X, 1.20, .19, 'ringn'); lathe('lip', [(5.5, 1.1), (5.84, 1.06), (5.88, .9), (5.7, .7), (5.5, 0)], O, X, 'metal')
    for s in (-1, 0, 1): box('mv', 5.14, 5.42, s * .50 - .08, s * .50 + .08, -1.5, -1.0, 'line', .07, .0)

# ───────────────────────── 중포 ─────────────────────────
def body1():
    # 머리는 낮고 좁게(포신이 옆으로 나갈 길), 넓은 인상은 아래 차체가 맡는다
    H = Pillow(sym([(2.95, 1.9, .4), (3.06, 3.1, .5), (2.80, 5.75, .5), (2.05, 6.86, .45)]), (0, 4.5), .5, 2.7, 2.9); H.build('casemate', 'body')
    for s in (-1, 1):
        k = [(s * 1.44, 6.34), (s * 1.86, 6.34), (s * 2.42, 5.56)]
        tube('roofb', on(H, k, -.18), .33, 'line'); tube('roof', on(H, k, .10), .235, 'neon')
        for z in (2.95, 3.95, 4.9): bolt(H.p(s * (2.92 - .06 * (z - 2.95)), z, 0), .07)
    decal(H, 'brow', rounded([(-.72, 5.88, .12), (.72, 5.88, .12), (.6, 6.6, .18), (-.6, 6.6, .18)]), .10, 'plate', .03, .12)
    for i in range(3): decal(H, 'vent', rr(0, 6.05 + i * .19, .36, .05, .045), .14, 'line', 0, .02)
    # 납작한 틈 화면: 위 모서리를 깎은 장갑차 창
    def slit(q): w, h, c = 2.45 + q, .98 + q, .55 + q * .42; return rounded([(-w, 3.92 - h, .22 + q), (w, 3.92 - h, .22 + q), (w, 3.92 + h - c, .16 + q), (w - c, 3.92 + h, .16 + q), (-w + c, 3.92 + h, .16 + q), (-w, 3.92 + h - c, .16 + q)])
    face(H, 3.92, 2.45, .98, slit, .20, .36)
    # 궤도: 바닥에 길게 깔린 띠 + 큰 구동 바퀴 둘
    zc, rt, xt = .93, 1.17, 3.0
    trk = [(-xt, zc - rt, 0), (xt, zc - rt, 0)] + [(xt + rt * cos(a), zc + rt * sin(a), 0) for a in [rad(-80 + 160 * i / 16) for i in range(17)]] + [(xt, zc + rt, 0), (-xt, zc + rt, 0)] + [(-xt - rt * cos(a), zc + rt * sin(a), 0) for a in [rad(80 - 160 * i / 16) for i in range(17)]]
    prism('track', trk, -2.7, .5, 'rubber', .14)
    o = [(x, z) for x, z in dens([(x, z) for x, z, _ in trk], .02)]; L = [0]
    for p, q in zip(o, o[1:]): L.append(L[-1] + math.dist(p, q))
    n = 32
    for i in range(n):
        j = int(np.searchsorted(L, L[-1] * i / n)); p, q = Vector(o[j]), Vector(o[(j + 3) % len(o)]); d = (q - p).normalized(); an = math.atan2(d.y, d.x)
        xf = Matrix.Translation((p.x, 0, p.y)) @ Matrix.Rotation(-an, 4, 'Y'); box('shoe', -.20, .20, -.05, .13, -2.95, .3, 'rubber', .04, .05, xf)
    for x in (-xt, xt): wheel(x, zc, 1.06, -2.95, .6, 0, .76, .3, .43, 6)
    P = Pillow(sym([(1.30, .16, .25), (1.72, .62, .25), (1.72, 1.8, .1)]), (0, .95), -3.0, .9, 2.8); P.build('apron', 'armor', 1.5)
    for s in (-1, 1): bolt(P.p(s * 1.34, .66, 0), .08); bolt(P.p(s * 1.40, 1.10, 0), .08)
    for i in range(3): decal(P, 'av', rr(-.60 + i * .60, .78, .15, .36, .12), .01, 'line', 0, .03)
    # 두꺼운 장갑 차체: 몸 폭 전체. 어깨는 비스듬히 깎아 내린 포구를 가리지 않는다
    C = Pillow(sym([(4.70, 1.30, .28), (5.0, 1.62, .25), (4.92, 2.06, .30), (3.3, 2.74, .5)]), (0, 1.96), -2.7, 1.5, 3.0); C.build('hull', 'body', 3.6)
    tube('bed', [v + Vector((0, .1, 0)) for v in on(C, [(-3.95, 1.93), (3.95, 1.93)], 0)], .40, 'line'); tube('skirt', on(C, [(-3.90, 1.93), (3.90, 1.93)], .06), .30, 'neon')
    for s in (-1, 1):
        for x in (.9, 2.3, 3.5): bolt(C.p(s * x, 1.44, 0), .07)
        # 버팀 다리: 유압 기둥 + 넓은 발
        K_ = pad('knee', [(s * 4.12, 1.10, .15), (s * 4.86, 1.10, .15), (s * 4.98, 2.10, .25), (s * 4.22, 2.10, .25)], -4.2, .5, 'armor', 3.6)
        bolt(K_.p(s * 4.55, 1.66, .0), .19)
        tube('piston', [(s * 4.52, -3.9, .1), (s * 4.52, -3.9, 1.3)], .27, 'metal'); lathe('cuff', soft(.40, 0, .44, .10), (s * 4.52, -3.9, .72), (0, 0, 1), 'dark', 48)
        F = pad('foot', [(s * 3.92, -.28, .08), (s * 5.0, -.28, .08), (s * 4.94, .46, .22), (s * 4.06, .46, .22)], -4.3, .6, 'armor', 3.4)
        groove(F, [(s * 4.10, -.02), (s * 4.86, -.02)], .04)

def barrel1():
    X = (1, 0, 0); O = (0, 0, 0)
    lathe('root', [(-1.2 * cos(pi / 2 * i / 12), 1.54 * sin(pi / 2 * i / 12)) for i in range(13)] + [(3.05, 1.54), (3.2, 1.42), (3.2, 1.2)], O, X, 'plate')
    lathe('clamp', [(2.55, 1.5), (2.55, 1.60), (2.60, 1.65), (2.80, 1.65), (2.85, 1.60), (2.85, 1.5)], O, X, 'metal')
    lathe('tubeb', [(2.9, 0), (2.9, 1.34), (5.0, 1.34), (5.0, 0)], O, X, 'body')
    ring('coil', (4.06, 0, 0), X, 1.42, .29, 'ringn')
    for t in (3.69, 4.43): lathe('collar', [(t - .08, 1.2), (t - .08, 1.42), (t - .03, 1.47), (t + .03, 1.47), (t + .08, 1.42), (t + .08, 1.2)], O, X, 'dark')
    # 두 단 포구 제동기
    lathe('muzc', [(4.55, 0), (4.55, 1.56), (5.5, 1.56), (5.5, 0)], O, X, 'line')
    for a, b in ((4.56, 4.95), (5.12, 5.50)): lathe('muz', [(a, 1.2), (a, 1.78), (a + .10, 1.89), (b - .10, 1.89), (b, 1.78), (b, 1.2)], O, X, 'body', sharp=30)
    for i in range(12): xf = Matrix.Rotation(2 * pi * i / 12, 4, 'X'); box('rib', 4.9, 5.18, 1.4, 1.80, -.14, .14, 'metal', .03, .03, xf)
    ring('mring', (5.65, 0, 0), X, 1.64, .245, 'ringn'); lathe('lip', [(5.5, 1.5), (5.84, 1.46), (5.89, 1.3), (5.7, 1.0), (5.5, 0)], O, X, 'metal')

# ───────────────────────── 빛 · 카메라 · 굽기 ─────────────────────────
def world(on):
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; T = w.node_tree; N, L = T.nodes, T.links
    bg = N['Background']
    if not on: bg.inputs[1].default_value = 0; return
    def ma(op, a, b=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    tc = N.new('ShaderNodeTexCoord'); sx = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], sx.inputs[0])
    x, y, z = sx.outputs
    # 카메라 축과 이루는 각만으로 밝기를 정한다 → 몸이 어느 쪽으로 돌아도 같은 빛
    r = N.new('ShaderNodeValToRGB'); L.new(ma('ADD', ma('MULTIPLY', y, -.5), .5), r.inputs[0]); e = r.color_ramp.elements
    st = [(0, (.32, .30, .52)), (.10, (.40, .38, .66)), (.20, (.09, .08, .16)), (.36, (.05, .05, .09)), (.60, (.05, .05, .09)), (.74, (.06, .06, .10)),
          (.765, (1.7, 1.66, 1.95)), (.845, (1.7, 1.66, 1.95)), (.875, (.07, .07, .11)), (1, (.05, .05, .08))]
    while len(e) < len(st): e.new(.5)
    for q, (p, c) in zip(e, st): q.position = p; q.color = (*c, 1)
    # 고리빛을 넷으로 끊는다(90° 대칭): 끊긴 하이라이트가 광택으로 읽힌다
    x2, z2 = ma('MULTIPLY', x, x), ma('MULTIPLY', z, z); rr2 = ma('MAXIMUM', ma('ADD', x2, z2), 1e-5)
    c4 = ma('SUBTRACT', 1, ma('DIVIDE', ma('MULTIPLY', ma('MULTIPLY', x2, z2), 8), ma('MULTIPLY', rr2, rr2)))
    ringm = N.new('ShaderNodeMapRange'); ringm.interpolation_type = 'SMOOTHSTEP'; L.new(c4, ringm.inputs[0])
    for i, v in ((1, -.35), (2, .25), (3, .35), (4, 6.0)): ringm.inputs[i].default_value = v
    isr = N.new('ShaderNodeMapRange'); L.new(ma('MULTIPLY', y, -1), isr.inputs[0]); isr.inputs[1].default_value = .42; isr.inputs[2].default_value = .50
    far = N.new('ShaderNodeMapRange'); L.new(ma('MULTIPLY', y, -1), far.inputs[0])            # 고리 안쪽(카메라 바로 둘레)은 끊지 않는다
    for i, v in ((1, .76), (2, .83), (3, 1), (4, 0)): far.inputs[i].default_value = v
    g = N.new('ShaderNodeMix'); g.inputs[2].default_value = 1; L.new(ma('MULTIPLY', isr.outputs[0], far.outputs[0]), g.inputs[0]); L.new(ringm.outputs[0], g.inputs[3])
    L.new(r.outputs[0], bg.inputs[0]); L.new(g.outputs[0], bg.inputs[1])

def render(kind, part, ps):
    global S
    bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; materials(ps == 'N')
    globals()[f'{part}{kind}'](); world(ps == 'A')
    cw, ch, ax, ay = CELL[part]
    cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); S.camera = cam; cam.data.type = 'ORTHO'
    cam.data.sensor_fit = 'HORIZONTAL'; cam.data.ortho_scale = cw / 10; cam.data.clip_end = 100
    cam.location = ((cw / 2 - ax) / 10, -40, (ay - ch / 2) / 10); cam.rotation_euler = (pi / 2, 0, 0)
    if ps == 'A':                                                     # 정면 주광: 덩어리만 밝히고 유리에는 비치지 않는다
        l = bpy.data.lights.new('key', 'AREA'); l.shape = 'DISK'; l.size = 16; l.energy = 2150 if part == 'body' else 1500; l.color = (.95, .96, 1)
        o = link(bpy.data.objects.new('key', l)); o.location = (0, -30, cam.location.z); o.rotation_euler = (pi / 2, 0, 0); o.visible_glossy = False
    S.render.engine = 'CYCLES'; c = S.cycles; c.samples = SPP; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
    c.max_bounces = 5; c.sample_clamp_indirect = 4; c.sample_clamp_direct = 0
    try:
        p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'CUDA'; p.get_devices()
        for d in p.devices: d.use = d.type == 'CUDA'
        c.device = 'GPU'
    except Exception as ex: print('GPU 없음', ex)
    r = S.render; r.resolution_x = int(cw * K * SCALE); r.resolution_y = int(ch * K * SCALE); r.film_transparent = True
    S.view_settings.view_transform = 'Standard'; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '32'
    f = os.path.join(OUT, f'{part}{kind}_{ps}.exr'); r.filepath = f; t = time.time(); bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(f); a = np.empty(len(im.pixels), 'f4'); im.pixels.foreach_get(a)
    np.save(f[:-4] + '.npy', a.reshape(im.size[1], im.size[0], 4)[::-1]); os.remove(f); print('DONE', part, kind, ps, round(time.time() - t, 1), 's', flush=True)

if __name__ == '__main__':
    for k in ('0', '1') if KIND == 'all' else (KIND,):
        for p in ('body', 'barrel') if PART == 'all' else (PART,):
            for q in ('A', 'N') if PASS == 'all' else (PASS,): render(k, p, q)
