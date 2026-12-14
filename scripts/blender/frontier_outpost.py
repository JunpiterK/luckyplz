# -*- coding: utf-8 -*-
"""은하 개척 — 개척지 모듈 장난감 (OUTPOST.md §5.6).

홈 타일(tiles_toybox.py)과 같은 화풍: 코팅 플라스틱 장난감 + 잉크 외곽선, 뷰 변환 Standard(AgX 금지).
한 스튜디오 · 한 조명 · 같은 기울기(수직에서 30도)로 전부 찍는다 — 보드게임 말을 비스듬히 위에서 본 느낌.

- 카메라: 정사영(원근 없음). 땅 타일은 한 칸 = 가로 2.0 단위 = 256px(허브는 2칸 = 512×256).
- 땅·바위는 같은 카메라로 보는 '평면' 이라 세로 주기가 2.0/cos(30) 이다 → 화면에서 정사각 칸이 된다.
  땅 무늬는 이어 붙여도 이음매가 안 보이게(주기 높이 지도 · 가장자리 넘치는 구덩이는 감아서) 만든다.
- 모듈은 받침판 없이 땅 위에 바로 선다(작고 낮은 발판 + 접지 그림자). 칸 안에서 가장 큰 방향이 ~90% 가
  되도록 카메라를 모듈마다 자동 맞춤한다(fit_camera) — 칸 가장자리와 이웃 모듈 사이 3px(64px 기준) 여백.
- 실제 진공 장비: 프로펠러·날개·연기 굴뚝 없음.

실행:
  C:/tools/blender-4.2.5-windows-x64/blender.exe -b -P scripts/blender/frontier_outpost.py -- \
      --out <폴더> [--only sol,hub] [--size 256] [--samples 64]
출력: <폴더>/<이름>.png (RGBA) + anchors.json (스프라이트 안의 기준점, 칸 비율)
"""
import bpy
import bmesh
import math
import os
import sys
import json
import random
from mathutils import Vector, Euler

import numpy as np
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None, cast=str):
    if name in argv:
        i = argv.index(name)
        if i + 1 < len(argv):
            return cast(argv[i + 1])
    return default


HERE = os.path.dirname(os.path.abspath(__file__))
OUT = arg("--out", os.path.join(HERE, "_outpost_out"))
ONLY = arg("--only", "")
CELL = arg("--size", 256, int)
SAMPLES = arg("--samples", 64, int)
os.makedirs(OUT, exist_ok=True)

TILT = math.radians(30.0)            # 수직에서 기운 각
PERIOD_X = 2.0                       # 한 칸 = 2.0 단위
PERIOD_Y = 2.0 / math.cos(TILT)      # 땅 평면의 세로 주기 (화면에서 2.0)
H0 = 0.07                            # 발판 윗면 높이
INK_PX = 6.0                         # 256 렌더에서 외곽선 굵기 → 64px 에서 1.5px
FIT = 0.90                           # 칸 안에서 가장 큰 방향이 차지하는 비율(64px 기준 3px 여백)


def rad(d):
    return math.radians(d)


# ════════════ 스튜디오 ════════════
_MATS = {}
_ANCH = {}


def studio(wide=False, tilt=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        sc.cycles.device = 'GPU'
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type = 'CUDA'
        pr.get_devices()
        for d in pr.devices:
            d.use = True
    except Exception:
        pass
    sc.cycles.use_denoising = True
    sc.cycles.samples = SAMPLES
    sc.render.resolution_x = CELL * (2 if wide else 1)
    sc.render.resolution_y = CELL
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'   # AgX 금지 — 장난감 원색이 파스텔로 죽는다
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'

    w = bpy.data.worlds.new("W")
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes["Background"].inputs[0].default_value = (0.26, 0.28, 0.38, 1)
    nt.nodes["Background"].inputs[1].default_value = 0.5
    lp = nt.nodes.new('ShaderNodeLightPath')
    mix = nt.nodes.new('ShaderNodeMixShader')
    tr = nt.nodes.new('ShaderNodeBackground')
    tr.inputs[1].default_value = 0.0
    nt.links.new(lp.outputs['Is Glossy Ray'], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(nt.nodes['Background'].outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes['World Output'].inputs[0])
    sc.world = w

    # 잉크 외곽선 — 한 굵기: 256 렌더에서 INK_PX → 1x(64) 에서 1.5px, 2x 에서 3px
    sc.render.use_freestyle = True
    sc.render.line_thickness_mode = 'ABSOLUTE'
    sc.render.line_thickness = 1.0
    toy = bpy.data.collections.new("TOY")
    sc.collection.children.link(toy)
    gnd = bpy.data.collections.new("GND")
    sc.collection.children.link(gnd)
    gls = bpy.data.collections.new("GLS")          # 유리 — 외곽선·가림 계산 밖에서 따로 찍어 위에 겹친다
    sc.collection.children.link(gls)
    vl = bpy.context.view_layer
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    ls = fs.linesets[0] if len(fs.linesets) else fs.linesets.new("L")
    ls.select_by_collection = True
    ls.collection = toy
    ls.select_silhouette = True
    ls.select_border = True
    ls.select_crease = False
    ls.select_external_contour = True
    if ls.linestyle is None:
        ls.linestyle = bpy.data.linestyles.new("ink")
    ls.linestyle.color = (0.06, 0.05, 0.10)
    ls.linestyle.thickness = INK_PX * CELL / 256.0

    # 접지 그림자 캐처(바닥) — 컬렉션 밖(외곽선 없음)
    bpy.ops.mesh.primitive_plane_add(size=14, location=(0, 0, 0))
    bpy.context.object.is_shadow_catcher = True
    bpy.context.object.name = "SHADOW"

    def area(loc, power, size, color):
        bpy.ops.object.light_add(type='AREA', location=loc)
        L = bpy.context.object
        L.data.energy = power
        L.data.size = size
        L.data.color = color
        d = Vector((0, 0, 0.6)) - Vector(loc)
        L.rotation_mode = 'QUATERNION'
        L.rotation_quaternion = d.to_track_quat('-Z', 'Y')
        return L
    area((-3.6, -4.2, 6.4), 480, 5.5, (1.0, 0.93, 0.84))   # 웜 키(왼쪽 앞 위) — 부드러운 그림자
    area((-2.6, -3.0, 5.2), 210, 0.9, (1.0, 0.98, 0.94))   # 작은 광원 — 코팅 면에 또렷한 하이라이트
    area((-4.8, 3.6, 3.6), 460, 3.5, (0.78, 0.88, 1.0))    # 림(왼쪽 뒤 위) — 왼쪽 위 가장자리에 푸른 테두리빛
    area((4.8, -2.4, 3.2), 140, 5, (1.0, 0.88, 0.80))      # 오른쪽 앞 채움(따뜻하게)
    area((0.0, -7.5, 2.4), 120, 7, (1.0, 1.0, 1.0))        # 앞 채움
    area((0.0, 0.0, 9.0), 100, 8, (1.0, 1.0, 1.0))         # 위

    # 카메라 — 정사영, 수직에서 30도 기울임. 모든 스프라이트 동일
    tz = 0.30
    R = 14.0
    TT = TILT if tilt is None else math.radians(tilt)   # 옆면 그림은 더 낮은 시점(수직에서 80도)
    loc = Vector((0, -R * math.sin(TT), tz + R * math.cos(TT)))
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.object
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 4.0 if wide else 2.0
    d = Vector((0, 0, tz)) - loc
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = d.to_track_quat('-Z', 'Y')
    sc.camera = cam

    vl.active_layer_collection = vl.layer_collection.children["TOY"]
    _MATS.clear()
    _ANCH.clear()
    return sc


def to_coll(name):
    vl = bpy.context.view_layer
    vl.active_layer_collection = vl.layer_collection.children[name]


def fit_camera(sc, wide, zmin, zmax, fit=None):
    """장난감 전체의 화면 경계를 재서 칸에 ~FIT 로 꽉 차게 카메라를 줌·이동한다(정사영이라 이동만으로 가운데 맞춤)."""
    bpy.context.view_layer.update()
    cam = sc.camera
    dg = bpy.context.evaluated_depsgraph_get()
    Minv = np.array(cam.matrix_world.inverted())
    pts = []
    for o in list(bpy.data.collections['TOY'].all_objects) + list(bpy.data.collections['GLS'].all_objects):
        if o.type != 'MESH':
            continue
        ob = o.evaluated_get(dg)
        me = ob.to_mesh()
        n = len(me.vertices)
        if n:
            co = np.empty(n * 3, np.float32)
            me.vertices.foreach_get('co', co)
            co = co.reshape(n, 3).astype(np.float64)
            Wm = np.array(ob.matrix_world)
            p = co @ Wm[:3, :3].T + Wm[:3, 3]
            c = p @ Minv[:3, :3].T + Minv[:3, 3]
            pts.append(c[:, :2])
        ob.to_mesh_clear()
    P = np.concatenate(pts)
    x0, x1 = float(P[:, 0].min()), float(P[:, 0].max())
    y0, y1 = float(P[:, 1].min()), float(P[:, 1].max())
    y0 -= 0.03                                     # 접지 그림자 몫
    wdt, hgt = x1 - x0, y1 - y0
    ft = FIT if fit is None else fit
    fw = (0.95 if fit is None else fit + 0.05) if wide else ft
    S = max(wdt / fw, hgt / ft * (2.0 if wide else 1.0))
    S = min(max(S, zmin), zmax)
    mw = cam.matrix_world.to_3x3()
    right = mw @ Vector((1, 0, 0))
    up = mw @ Vector((0, 1, 0))
    cam.location = cam.location + right * ((x0 + x1) / 2.0) + up * ((y0 + y1) / 2.0)
    cam.data.ortho_scale = S
    return S, (wdt / S, hgt / (S / 2.0 if wide else S))


# ════════════ 재질 ════════════
def mat(name, color, rough=0.28, metal=0.0, coat=0.7, emit=None, estr=0.0, trans=0.0, alpha=1.0):
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    try:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.06
    except Exception:
        pass
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = estr
    if trans > 0:
        b.inputs["Transmission Weight"].default_value = trans
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
    _MATS[name] = m
    return m


PAL = {
    'cream': (0.95, 0.86, 0.68), 'tomato': (0.92, 0.10, 0.06), 'orange': (1.0, 0.34, 0.03),
    'mustard': (1.0, 0.68, 0.04), 'teal': (0.02, 0.62, 0.58), 'cobalt': (0.06, 0.20, 0.86),
    'green': (0.08, 0.74, 0.30), 'pink': (0.97, 0.26, 0.58), 'violet': (0.52, 0.26, 0.98),
    'navy': (0.04, 0.05, 0.14), 'white': (0.96, 0.96, 0.94), 'ivory': (0.97, 0.94, 0.84),
    'black': (0.03, 0.03, 0.04), 'wood': (0.72, 0.43, 0.20), 'slate': (0.26, 0.31, 0.42),
    'rose': (1.0, 0.20, 0.36), 'sky': (0.06, 0.58, 1.0), 'lime': (0.50, 0.90, 0.10),
    'mint': (0.20, 0.92, 0.62), 'brick': (0.62, 0.10, 0.06), 'soil': (0.30, 0.16, 0.07),
    'graphite': (0.075, 0.075, 0.10), 'bronze': (0.72, 0.38, 0.12), 'iron': (0.16, 0.16, 0.20),
    'ybat': (1.0, 0.58, 0.0), 'magenta': (0.95, 0.10, 0.52), 'ice': (0.62, 0.90, 1.0),
    'fin': (0.19, 0.20, 0.27),
}


def P(name, **kw):
    return mat(name, PAL[name], **kw)


CHROME = lambda: mat('chrome', (0.88, 0.89, 0.93), rough=0.10, metal=1.0, coat=0.0)
GOLD = lambda: mat('gold', (1.0, 0.70, 0.16), rough=0.2, metal=1.0, coat=0.0)
RUBBER = lambda: mat('rubber', (0.04, 0.04, 0.05), rough=0.65, coat=0.0)
DARK = lambda: mat('dark', (0.03, 0.035, 0.07), rough=0.45, coat=0.0)
GLASS = lambda c=(0.85, 0.98, 0.95): mat('glass', c, rough=0.03, coat=0.5, alpha=0.11)


def glow(name, color, strength):
    return mat(name, color, rough=0.5, coat=0.0, emit=color, estr=strength)


def hazard_mat(scale=7.5, name='hazard'):
    """노랑·검정 사선 줄무늬(위험 표지) — 개체 좌표 (x+z) 로 만든 절차 재질. scale 이 작을수록 줄무늬가 굵다."""
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sp = nt.nodes.new('ShaderNodeSeparateXYZ')
    ad = nt.nodes.new('ShaderNodeMath')
    ad.operation = 'ADD'
    mu = nt.nodes.new('ShaderNodeMath')
    mu.operation = 'MULTIPLY'
    mu.inputs[1].default_value = scale
    fr = nt.nodes.new('ShaderNodeMath')
    fr.operation = 'FRACT'
    gt = nt.nodes.new('ShaderNodeMath')
    gt.operation = 'GREATER_THAN'
    gt.inputs[1].default_value = 0.5
    mx = nt.nodes.new('ShaderNodeMixRGB')
    mx.inputs[1].default_value = (1.0, 0.58, 0.0, 1)
    mx.inputs[2].default_value = (0.03, 0.03, 0.04, 1)
    nt.links.new(tc.outputs['Object'], sp.inputs[0])
    nt.links.new(sp.outputs[0], ad.inputs[0])
    nt.links.new(sp.outputs[2], ad.inputs[1])
    nt.links.new(ad.outputs[0], mu.inputs[0])
    nt.links.new(mu.outputs[0], fr.inputs[0])
    nt.links.new(fr.outputs[0], gt.inputs[0])
    nt.links.new(gt.outputs[0], mx.inputs[0])
    nt.links.new(mx.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.3
    b.inputs['Coat Weight'].default_value = 0.7
    b.inputs['Coat Roughness'].default_value = 0.06
    _MATS[name] = m
    return m


# ════════════ 도형 ════════════
def _fin(o, m, bevel=0.0, seg=3, smooth=True, parent=None):
    if m:
        o.data.materials.append(m)
    if bevel > 0:
        md = o.modifiers.new("bev", 'BEVEL')
        md.width = bevel
        md.segments = seg
        md.limit_method = 'ANGLE'
    if smooth and hasattr(o.data, "polygons"):
        for p in o.data.polygons:
            p.use_smooth = True
        if bevel > 0:
            try:
                bpy.ops.object.select_all(action='DESELECT')
                o.select_set(True)
                bpy.context.view_layer.objects.active = o
                bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
            except Exception:
                pass
    if parent:
        o.parent = parent
    return o


def box(size, loc, m, rot=(0, 0, 0), bevel=0.05, seg=3, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    return _fin(o, m, bevel, seg, parent=parent)


def cyl(r, depth, loc, m, rot=(0, 0, 0), bevel=0.025, verts=48, parent=None):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    return _fin(bpy.context.object, m, bevel, 3, parent=parent)


def sph(r, loc, m, scale=(1, 1, 1), parent=None, seg=40):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=seg, ring_count=seg // 2)
    o = bpy.context.object
    o.scale = scale
    return _fin(o, m, parent=parent)


def cone(r1, r2, depth, loc, m, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=40)
    return _fin(bpy.context.object, m, parent=parent)


def torus(Rr, r, loc, m, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=Rr, minor_radius=r, location=loc, rotation=rot,
                                     major_segments=64, minor_segments=16)
    return _fin(bpy.context.object, m, parent=parent)


def capsule(a, b, r, m, parent=None):
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=L, location=(a + b) / 2, vertices=24)
    o = bpy.context.object
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = d.to_track_quat('Z', 'Y')
    _fin(o, m, parent=parent)
    sph(r, a, m, parent=parent, seg=16)
    sph(r, b, m, parent=parent, seg=16)
    return o


def prism(points2d, depth, loc, m, rot=(math.radians(90), 0, 0), parent=None):
    me = bpy.data.meshes.new("prism")
    bm = bmesh.new()
    top = [bm.verts.new((x, y, depth / 2)) for x, y in points2d]
    bot = [bm.verts.new((x, y, -depth / 2)) for x, y in points2d]
    bm.faces.new(top)
    bm.faces.new(list(reversed(bot)))
    n = len(points2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("prism", me)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    return _fin(o, m, bevel=min(0.02, depth * 0.3), seg=2, parent=parent)


def group(name, rot=(0, 0, 0), loc=(0, 0, 0)):
    bpy.ops.object.empty_add(location=loc)
    e = bpy.context.object
    e.name = name
    e.rotation_euler = rot
    return e


def anchor(sprite, name, p):
    _ANCH.setdefault(sprite, {})[name] = p


def point_light(loc, power, color, radius=0.15):
    bpy.ops.object.light_add(type='POINT', location=loc)
    L = bpy.context.object
    L.data.energy = power
    L.data.color = color
    L.data.shadow_soft_size = radius
    return L


def arc_tube(pts, r, m, parent=None):
    """점들을 잇는 굵은 관(곡선 + 둥근 단면) — 반원 리브처럼 땅 밑으로 안 내려가는 호에 쓴다."""
    cu = bpy.data.curves.new("arc", 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 5
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, (x, y, z) in enumerate(pts):
        sp.points[i].co = (x, y, z, 1.0)
    o = bpy.data.objects.new("arc", cu)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.object
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    if parent:
        o.parent = parent
    return o


def half_barrel(R, L, z0, m, segs=40):
    """반원통(축이 y, 바닥 높이 z0) — 양 끝 반원 마개 포함. 유리용."""
    bm = bmesh.new()
    prof = [(R * math.cos(math.pi * i / segs), R * math.sin(math.pi * i / segs)) for i in range(segs + 1)]
    f = [bm.verts.new((x, -L / 2, z0 + z)) for x, z in prof]
    bk = [bm.verts.new((x, L / 2, z0 + z)) for x, z in prof]
    for i in range(segs):
        bm.faces.new((f[i], f[i + 1], bk[i + 1], bk[i]))
    bm.faces.new(f)
    bm.faces.new(list(reversed(bk)))
    bm.normal_update()
    me = bpy.data.meshes.new("barrel")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("barrel", me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


# 작고 낮은 발판 — 모듈 모양을 따라 칸 안쪽에 머문다(받침판 아님)
def foot_box(w, d, col='graphite'):
    box((w, d, 0.07), (0, 0, 0.035), P(col, coat=0.5), bevel=0.03)


def foot_round(r, col='graphite'):
    return cyl(r, 0.07, (0, 0, 0.035), P(col, coat=0.5), bevel=0.03)


# ════════════ 모듈 ════════════
def solar_mat(bw=0.30, name='solar'):
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new('ShaderNodeTexCoord')
    br = nt.nodes.new('ShaderNodeTexBrick')
    br.offset = 0.0
    br.squash = 1.0
    br.inputs['Color1'].default_value = (0.010, 0.050, 0.42, 1)
    br.inputs['Color2'].default_value = (0.02, 0.085, 0.56, 1)
    br.inputs['Mortar'].default_value = (0.98, 0.78, 0.25, 1)
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Mortar Size'].default_value = 0.04 * bw / 0.30
    br.inputs['Mortar Smooth'].default_value = 0.1
    br.inputs['Brick Width'].default_value = bw
    br.inputs['Row Height'].default_value = bw
    nt.links.new(tc.outputs['Object'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.14
    b.inputs['Metallic'].default_value = 0.35
    b.inputs['Coat Weight'].default_value = 1.0
    b.inputs['Coat Roughness'].default_value = 0.04
    _MATS[name] = m
    return m


def sol():
    """태양 패널 — 짙은 파랑 셀 + 금 테두리, 해를 향해 기울임."""
    foot_box(0.9, 0.7)
    box((0.62, 0.3, 0.14), (0, 0.18, H0 + 0.07), P('cobalt'), bevel=0.05)
    cyl(0.08, 0.5, (0, 0.2, H0 + 0.36), CHROME(), bevel=0.01)
    pv = group("pv", rot=(rad(46), 0, 0), loc=(0, 0.2, H0 + 0.66))
    box((1.40, 1.02, 0.09), (0, 0, 0), GOLD(), bevel=0.04, parent=pv)
    box((1.26, 0.88, 0.05), (0, 0, 0.034), solar_mat(), bevel=0.01, parent=pv)
    cyl(0.10, 0.3, (0, 0.0, -0.07), GOLD(), rot=(0, rad(90), 0), bevel=0.01, parent=pv)
    gl = mat('glint', (1, 1, 1), rough=0.3, coat=0.0, emit=(0.85, 0.93, 1.0), estr=1.2, alpha=0.2)
    box((0.1, 1.15, 0.012), (-0.25, 0.0, 0.064), gl, rot=(0, 0, rad(-28)), bevel=0.0, parent=pv)
    box((0.05, 1.15, 0.012), (-0.08, 0.0, 0.064), gl, rot=(0, 0, rad(-28)), bevel=0.0, parent=pv)
    for sx in (-1, 1):
        sph(0.055, (sx * 0.67, -0.48, 0.05), CHROME(), parent=pv, seg=16)
        capsule((sx * 0.52, 0.42, -0.04), (sx * 0.52, 0.52, -0.5), 0.035, CHROME())
    for sx in (-1, 1):                              # 앞 받침 두 개(패널 아랫단을 받친다)
        capsule((sx * 0.52, -0.3, H0 + 0.12), (sx * 0.52, -0.38, H0 + 0.46), 0.04, CHROME())


def bat():
    """축전기 — 짙은 노랑 팩, 앞면에 검정 창(번쩍이는 충전 눈금)과 위험 줄무늬 띠, 위에 단자 둘. 초록 아님."""
    foot_box(1.4, 0.95)
    yb = P('ybat', coat=0.85, rough=0.22)
    box((1.34, 0.88, 0.76), (0, 0, H0 + 0.38), yb, bevel=0.1)
    # 앞 아래 위험 줄무늬 띠
    box((1.36, 0.05, 0.17), (0, -0.44, H0 + 0.11), hazard_mat(), bevel=0.012)
    # 윗판 + 단자
    box((1.12, 0.7, 0.06), (0, 0, H0 + 0.79), P('black', coat=0.5), bevel=0.025)
    for sx, cap in ((-1, 'tomato'), (1, 'black')):
        cyl(0.13, 0.15, (sx * 0.38, 0.02, H0 + 0.90), CHROME(), bevel=0.012, verts=32)
        cyl(0.145, 0.07, (sx * 0.38, 0.02, H0 + 1.01), P(cap, coat=0.8), bevel=0.015, verts=32)
    # 앞면 충전 창(검정) + 눈금 4개(아래서 위로 길어짐)
    box((0.86, 0.045, 0.38), (0.2, -0.445, H0 + 0.45), DARK(), bevel=0.03)
    for i in range(4):
        h = 0.12 + i * 0.055
        box((0.11, 0.05, h), (-0.08 + i * 0.19, -0.47, H0 + 0.45 - 0.15 + h / 2),
            glow('bar%d' % i, (0.62, 1.0, 0.10), 4.5), bevel=0.012)
    # 왼쪽 앞 번개(검정)
    prism([(0.0, 0.2), (-0.12, -0.02), (-0.015, -0.02), (-0.07, -0.2), (0.12, 0.03), (0.015, 0.03), (0.06, 0.2)],
          0.03, (-0.46, -0.455, H0 + 0.45), P('black', coat=0.5), rot=(rad(90), 0, 0))


def rtg():
    """동위원소 전지 — 땅딸막한 흑연 드럼, 굵은 방사형 방열핀 두 단, 사이로 새는 뜨거운 주황 핵 고리."""
    foot_round(0.8)
    gr = P('graphite', coat=0.7, rough=0.22)
    finm = P('fin', coat=0.6, rough=0.28)
    cyl(0.42, 0.74, (0, 0, H0 + 0.37), gr, bevel=0.04)
    n = 10
    for z0, hh in ((H0 + 0.07, 0.25), (H0 + 0.50, 0.26)):
        for k in range(n):
            a = k * (360.0 / n)
            L = 0.34
            rc = 0.42 + L / 2 - 0.02
            box((L, 0.115, hh), (rc * math.cos(rad(a)), rc * math.sin(rad(a)), z0 + hh / 2), finm,
                rot=(0, 0, rad(a)), bevel=0.025)
    torus(0.435, 0.065, (0, 0, H0 + 0.385), glow('core', (1.0, 0.40, 0.03), 11.0))
    cyl(0.37, 0.09, (0, 0, H0 + 0.78), gr, bevel=0.03)
    cyl(0.2, 0.03, (0, 0, H0 + 0.835), glow('core2', (1.0, 0.45, 0.05), 8.0), bevel=0.0, verts=36)
    cyl(0.07, 0.12, (0, 0, H0 + 0.88), CHROME(), bevel=0.01, verts=24)


def hab():
    """거주 모듈 — 흰 원통 + 낮은 주황 돔 지붕, 벽에 크게 켜진 둥근 창 셋(따뜻한 불), 에어록.
    벽을 높이고 돔을 눕혀서 카메라(수직에서 30도)에서 창 있는 벽면이 충분히 보이게 한다."""
    foot_round(0.68)
    cyl(0.6, 0.1, (0, 0, H0 + 0.05), P('slate'), bevel=0.02)
    cyl(0.57, 1.0, (0, 0, H0 + 0.58), P('white', coat=0.9), bevel=0.05)
    torus(0.58, 0.045, (0, 0, H0 + 1.04), P('tomato'))
    sph(0.57, (0, 0, H0 + 1.1), P('orange', coat=1.0), scale=(1, 1, 0.42))
    cyl(0.025, 0.24, (0.12, 0.1, H0 + 1.3), CHROME(), bevel=0.0, verts=12)
    sph(0.055, (0.12, 0.1, H0 + 1.44), P('sky'), seg=16)
    # 켜진 창띠 — 벽을 두르는 따뜻한 주황 띠 + 짙은 틀 + 가는 창살(위에서 비스듬히 봐도 한눈에 '불 켜진 창'). 기준점 win0~2 는 띠 위 세 칸 가운데
    zc = H0 + 0.60
    cyl(0.575, 0.62, (0, 0, zc), mat('winbg', (0.02, 0.02, 0.06), rough=0.5, coat=0.0), bevel=0.0, verts=64)
    cyl(0.588, 0.50, (0, 0, zc), glow('win', (1.0, 0.45, 0.02), 3.0), bevel=0.0, verts=64)
    for zz in (-0.27, 0.27):
        torus(0.586, 0.035, (0, 0, zc + zz), P('iron', coat=0.5))
    for a in (-18, -66, -114, -162):
        x, y = 0.59 * math.cos(rad(a)), 0.59 * math.sin(rad(a))
        capsule((x, y, zc - 0.26), (x, y, zc + 0.26), 0.032, P('iron', coat=0.5))
    for wi, a in enumerate((-42, -90, -138)):
        x, y = 0.59 * math.cos(rad(a)), 0.59 * math.sin(rad(a))
        sph(0.05, (x - 0.045, y - 0.03, zc + 0.12), glow('winhi', (1.0, 0.85, 0.4), 5.0), scale=(1, 0.4, 1), seg=12)
        anchor('hab', 'win%d' % wi, project_later((x, y, zc)))
    box((0.26, 0.06, 0.3), (0.0, -0.59, H0 + 0.2), P('slate', coat=0.5), bevel=0.04)


def drill():
    """시추기 — 굵은 안전 주황 관 다리 A자 철탑, 꼭대기 모터 머리, 땅으로 내려가는 시추 관, 옆에 얼음 코어 통."""
    foot_box(1.3, 1.1)
    leg = mat('safeor', (1.0, 0.27, 0.01), coat=0.85, rough=0.22)    # 안전 주황 — 전기분해기 보라와 멀리
    bx, by = 0.5, 0.42
    top = H0 + 1.16
    corners = [(-bx, -by), (bx, -by), (bx, by), (-bx, by)]
    for cx, cy in corners:
        capsule((cx, cy, H0 + 0.06), (cx * 0.24, cy * 0.24, top - 0.05), 0.085, leg)
        cyl(0.125, 0.05, (cx, cy, H0 + 0.05), P('graphite', coat=0.5), bevel=0.01, verts=24)
    brace = P('graphite', coat=0.7)
    for t in (0.3, 0.62):
        pts = []
        for cx, cy in corners:
            s = 1.0 - t * 0.76
            pts.append((cx * s, cy * s, H0 + 0.06 + t * (top - H0 - 0.11)))
        for i in range(4):
            capsule(pts[i], pts[(i + 1) % 4], 0.05, brace)
    # 모터 머리
    box((0.5, 0.5, 0.15), (0, 0, top), P('graphite', coat=0.7), bevel=0.04)
    cyl(0.215, 0.3, (0, 0, top + 0.22), P('white', coat=0.9), bevel=0.03, verts=40)
    cyl(0.225, 0.06, (0, 0, top + 0.17), P('black', coat=0.5), bevel=0.01, verts=40)
    cyl(0.1, 0.08, (0, 0, top + 0.41), CHROME(), bevel=0.01, verts=24)
    # 시추 관(굵은 강철) + 마디
    cyl(0.09, top - H0 - 0.02, (0, 0, (top + H0) / 2), CHROME(), bevel=0.0, verts=24)
    for zz in (0.3, 0.55, 0.8):
        torus(0.098, 0.034, (0, 0, H0 + zz), P('black', coat=0.4))
    cyl(0.22, 0.025, (0, 0, H0 + 0.045), RUBBER(), bevel=0.0, verts=32)
    # 얼음 코어 통 — 크고 또렷한 하늘색 통(흰 뚜껑·받침), 오른쪽 앞
    cyl(0.25, 0.06, (0.72, -0.5, H0 + 0.03), P('graphite', coat=0.5), bevel=0.01, verts=28)
    cyl(0.215, 0.62, (0.72, -0.5, H0 + 0.37), mat('icecan', (0.05, 0.60, 1.0), rough=0.06, coat=1.0, emit=(0.05, 0.50, 1.0), estr=0.9), bevel=0.02, verts=32)
    cyl(0.23, 0.08, (0.72, -0.5, H0 + 0.72), P('navy', coat=0.8), bevel=0.012, verts=32)
    cyl(0.23, 0.08, (0.72, -0.5, H0 + 0.1), P('navy', coat=0.8), bevel=0.012, verts=32)
    # 제어 상자(왼쪽 뒤)
    box((0.4, 0.3, 0.34), (-0.62, 0.62, H0 + 0.17), P('cream', coat=0.8), bevel=0.05)
    box((0.2, 0.04, 0.12), (-0.62, 0.465, H0 + 0.22), glow('ctl', (0.4, 1.0, 0.5), 3.0), bevel=0.01)
    anchor('drill', 'bore', project_later((0, 0, H0 + 0.05)))


def tank():
    """물탱크 — 밝은 하늘색 몸통에 흰 띠, 둥근 뚜껑, 사다리, 물방울 문양."""
    foot_round(0.68)
    aq = mat('aqua', (0.05, 0.60, 1.0), rough=0.16, coat=1.0)
    cyl(0.56, 1.02, (0, 0.02, H0 + 0.51), aq, bevel=0.06)
    for z in (0.28, 0.76):
        torus(0.565, 0.05, (0, 0.02, H0 + z), P('white', coat=0.9))
    sph(0.56, (0, 0.02, H0 + 1.02), aq, scale=(1, 1, 0.34))
    cyl(0.13, 0.09, (0.08, 0.0, H0 + 1.2), P('white', coat=0.8), bevel=0.01, verts=24)
    for dy in (-0.07, 0.07):                         # 사다리(오른쪽)
        capsule((0.6, dy, H0 + 0.06), (0.6, dy, H0 + 0.96), 0.022, CHROME())
    for i in range(6):
        capsule((0.6, -0.07, H0 + 0.16 + i * 0.15), (0.6, 0.07, H0 + 0.16 + i * 0.15), 0.016, CHROME())
    cyl(0.075, 0.34, (0, -0.6, H0 + 0.18), CHROME(), rot=(rad(90), 0, 0), bevel=0.0, verts=20)   # 앞 배관 + 빨간 밸브
    torus(0.09, 0.025, (0, -0.78, H0 + 0.18), P('tomato'), rot=(rad(90), 0, 0))
    cyl(0.04, 0.05, (0, -0.77, H0 + 0.18), P('tomato'), rot=(rad(90), 0, 0), bevel=0.0, verts=12)
    dm = glow('drop', (0.92, 0.99, 1.0), 2.4)         # 물방울
    sph(0.125, (0, -0.545, H0 + 0.62), dm, scale=(1, 0.28, 1), seg=24)
    cone(0.092, 0.0, 0.22, (0, -0.545, H0 + 0.79), dm, rot=(0, 0, 0))
    _stretch_last_y(0.28)


def _stretch_last_y(f):
    o = bpy.context.object
    o.scale.y = f


def elec():
    """전기분해기 — 보라 기계 + 쌍둥이 가스병(민트·분홍) + 기포창 + 번개."""
    foot_box(1.4, 0.95)
    box((1.26, 0.8, 0.46), (0, 0.1, H0 + 0.23), P('violet', coat=0.9), bevel=0.08)
    box((1.28, 0.82, 0.07), (0, 0.1, H0 + 0.1), P('black', coat=0.4), bevel=0.03)
    for sx, cn, name in ((-1, 'mint', 'bottleA'), (1, 'rose', 'bottleB')):
        x = sx * 0.34
        cyl(0.22, 0.74, (x, 0.12, H0 + 0.46 + 0.37), P(cn, coat=1.0, rough=0.14), bevel=0.05, verts=40)
        sph(0.22, (x, 0.12, H0 + 0.46 + 0.74), P(cn, coat=1.0, rough=0.14), scale=(1, 1, 0.55), seg=32)
        cyl(0.07, 0.14, (x, 0.12, H0 + 0.46 + 0.98), CHROME(), bevel=0.01, verts=20)
        torus(0.22, 0.03, (x, 0.12, H0 + 0.46 + 0.5), P('white'))
    capsule((-0.34, 0.12, H0 + 0.46 + 1.02), (0.34, 0.12, H0 + 0.46 + 1.02), 0.04, CHROME())
    box((0.6, 0.04, 0.3), (-0.26, -0.31, H0 + 0.25), DARK(), bevel=0.02)    # 앞면: 기포창(큼) + 번개(큼)
    box((0.52, 0.045, 0.22), (-0.26, -0.325, H0 + 0.25), glow('winC', (0.30, 0.82, 0.98), 1.6), bevel=0.015)
    prism([(0.0, 0.2), (-0.12, -0.02), (-0.015, -0.02), (-0.07, -0.2), (0.12, 0.03), (0.015, 0.03), (0.06, 0.2)],
          0.03, (0.37, -0.32, H0 + 0.26), glow('boltE', (1.0, 0.85, 0.15), 2.0), rot=(rad(90), 0, 0))
    anchor('elec', 'window', project_later((-0.26, -0.33, H0 + 0.25)))


def smelt():
    """제련로 — 짙은 벽돌 붉은 몸통 + 검은 쇠띠, 크고 녹은 주황 아치 입, 위에 쇠 도가니, 앞에 금괴."""
    foot_box(1.36, 1.1)
    brick = mat('brickM', (0.46, 0.07, 0.05), coat=0.8, rough=0.38)
    box((1.24, 1.0, 0.78), (0, 0.04, H0 + 0.39), brick, bevel=0.1)
    iron = mat('ironM', PAL['iron'], rough=0.35, metal=0.55, coat=0.5)
    for z in (0.14, 0.62):                                    # 검은 쇠띠
        box((1.29, 1.05, 0.075), (0, 0.04, H0 + z), iron, bevel=0.025)
    for sx in (-1, 1):                                        # 앞 모서리 쇠기둥
        box((0.11, 0.1, 0.78), (sx * 0.61, -0.48, H0 + 0.39), iron, bevel=0.03)
    box((1.06, 0.76, 0.075), (0, 0.08, H0 + 0.82), iron, bevel=0.03)   # 지붕판
    # 아치 입: 쇠 틀 + 녹은 불꽃(아주 크게)
    box((1.06, 0.07, 0.40), (0, -0.51, H0 + 0.29), iron, bevel=0.03)
    cyl(0.53, 0.07, (0, -0.51, H0 + 0.47), iron, rot=(rad(90), 0, 0), bevel=0.02, verts=44)
    box((0.92, 0.06, 0.36), (0, -0.545, H0 + 0.29), glow('mouthO', (1.0, 0.20, 0.01), 1.8), bevel=0.01)
    cyl(0.46, 0.06, (0, -0.545, H0 + 0.45), glow('mouthO', (1.0, 0.20, 0.01), 1.8), rot=(rad(90), 0, 0), bevel=0.0, verts=40)
    box((0.66, 0.06, 0.24), (0, -0.575, H0 + 0.24), glow('mouthY', (1.0, 0.60, 0.04), 3.0), bevel=0.01)
    cyl(0.33, 0.06, (0, -0.575, H0 + 0.36), glow('mouthY', (1.0, 0.60, 0.04), 3.0), rot=(rad(90), 0, 0), bevel=0.0, verts=36)
    box((0.30, 0.05, 0.12), (0, -0.60, H0 + 0.30), glow('mouthW', (1.0, 0.92, 0.45), 4.0), bevel=0.01)
    point_light((0, -0.95, H0 + 0.35), 70, (1.0, 0.45, 0.12), 0.25)     # 입에서 번지는 불빛
    # 위: 광석 깔때기(도가니 대신) — 쇠 깔때기 + 삐져나온 검은 광석 덩이, 옆에 짧은 굴뚝 없음
    cone(0.36, 0.20, 0.30, (0.2, 0.18, H0 + 0.97), mat('hopM', (0.30, 0.30, 0.36), rough=0.35, metal=0.5, coat=0.4), rot=(rad(180), 0, 0))
    torus(0.36, 0.045, (0.2, 0.18, H0 + 1.12), iron)
    cyl(0.285, 0.03, (0.2, 0.18, H0 + 1.1), glow('melt', (1.0, 0.45, 0.03), 2.6), bevel=0.0, verts=36)    # 깔때기 속 녹은 금속
    for dx, dy, rr in ((-0.1, 0.1, 0.07), (0.1, 0.28, 0.06), (0.02, 0.26, 0.045)):
        sph(rr, (0.2 + dx, dy, H0 + 1.15), glow('meltB', (1.0, 0.8, 0.25), 3.5), seg=12)
    to_coll("TOY")
    # 금괴 — 앞 오른쪽, 큼직하게 쌓아 3개(둘 아래 · 하나 위)
    for (x, y, z, r) in ((0.28, -0.84, 0.0, 4), (0.70, -0.82, 0.0, -6), (0.49, -0.83, 0.15, 2)):
        box((0.40, 0.22, 0.15), (x - 0.12, y, H0 + 0.075 + z), GOLD(), rot=(0, 0, rad(r)), bevel=0.04)


def gh():
    """온실 — 연두 바닥틀 위의 맑은 유리 반원통(축이 앞뒤), 속에 큰 갈색 흙 트레이 2개, 따뜻한 불빛.
    유리와 반사띠는 'GLS' 컬렉션 — 외곽선·가림 계산에서 빼고 따로 찍어(gh_glass.png) 위에 겹친다(유리 뒤 트레이 선이 안 끊긴다)."""
    foot_box(1.44, 1.24)
    box((1.4, 1.2, 0.3), (0, 0, H0 + 0.15), P('green', coat=0.95), bevel=0.06)
    soil = mat('soilm', (0.22, 0.10, 0.04), rough=0.8, coat=0.1)
    for i, sx in enumerate((-1, 1)):
        x = sx * 0.3
        box((0.56, 1.04, 0.14), (x, 0.0, H0 + 0.37), P('cream', coat=0.9), bevel=0.04)
        box((0.46, 0.94, 0.08), (x, 0.0, H0 + 0.445), soil, bevel=0.03)
        box((0.40, 0.86, 0.02), (x, 0.0, H0 + 0.485), mat('soilT', (0.27, 0.12, 0.045), rough=0.9, coat=0.0), bevel=0.01)
        anchor('gh', 'tray%d' % i, project_later((x, 0.0, H0 + 0.48)))
    point_light((0, -0.15, H0 + 0.8), 9, (1.0, 0.78, 0.48), 0.2)       # 속의 따뜻한 빛
    z0 = H0 + 0.3
    R = 0.64
    rib = P('white', coat=0.95)
    for y in (-0.57, -0.19, 0.19, 0.57):
        arc_tube([(R * math.cos(math.pi * i / 24), y, z0 + R * math.sin(math.pi * i / 24)) for i in range(25)],
                 0.04 if abs(y) < 0.5 else 0.052, rib if abs(y) < 0.5 else P('lime', coat=0.95))
    capsule((0, -0.57, z0 + R), (0, 0.57, z0 + R), 0.05, P('lime', coat=0.95))
    to_coll("GLS")
    half_barrel(R - 0.01, 1.14, z0, GLASS((0.5, 0.94, 0.96)))
    gl = glow('ghglint', (1, 1, 1), 6.0)               # 유리 위 또렷한 반사띠 — 왼쪽 위
    for ang, y0, y1 in ((118, -0.36, -0.1), (118, 0.02, 0.1), (146, -0.3, -0.12)):
        gx, gz = 0.65 * math.cos(rad(ang)), 0.65 * math.sin(rad(ang))
        capsule((gx, y0, z0 + gz), (gx, y1, z0 + gz), 0.02, gl)
    to_coll("TOY")


def scaffold():
    """공사 비계 — 굵은 주황 기둥 넷, 노랑·검정 위험 줄무늬 가로대, 흰 X 가새, 뒤쪽 기둥 위로 솟은 작은 크레인(팔·줄·갈고리 상자).
    받침판·바닥판 없음 — 이 겉틀은 반투명 모듈 위에 얹히므로 속이 비어 있어야 모듈이 비쳐 보인다."""
    haz = hazard_mat(4.2, 'hazard2')
    post = P('orange', coat=0.85)
    px, py = 0.62, 0.54
    top = H0 + 1.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            capsule((sx * px, sy * py, H0 + 0.03), (sx * px, sy * py, top), 0.1, post)
            cyl(0.15, 0.05, (sx * px, sy * py, H0 + 0.025), P('graphite', coat=0.5), bevel=0.01, verts=24)
    for z in (H0 + 0.42, top):
        for sx in (-1, 1):
            box((0.11, 2 * py + 0.1, 0.13), (sx * px, 0, z), haz, bevel=0.02)
        for sy in (-1, 1):
            box((2 * px + 0.1, 0.11, 0.13), (0, sy * py, z), haz, bevel=0.02)
    # 앞면 X 가새 두 개(굵은 흰 관)
    wh = P('white', coat=0.7)
    capsule((-px, -py, H0 + 0.42), (px, -py, top), 0.045, wh)
    capsule((px, -py, H0 + 0.42), (-px, -py, top), 0.045, wh)
    # 발판 판자(앞쪽 얕게 — 모듈을 가리지 않게 얇고 짧게)
    box((1.0, 0.2, 0.05), (0, -py + 0.02, H0 + 0.42), P('wood', coat=0.3, rough=0.6), bevel=0.015)
    # 크레인: 뒤 오른쪽 기둥 위로 마스트, 팔(지브)이 앞으로 뻗어 갈고리 상자를 매단다
    mx, my = px, py
    capsule((mx, my, top), (mx, my, top + 0.42), 0.075, P('mustard', coat=0.85))
    cyl(0.12, 0.08, (mx, my, top + 0.44), P('graphite', coat=0.6), bevel=0.02, verts=28)
    jib = group("jib", rot=(0, 0, rad(200)), loc=(mx, my, top + 0.5))
    box((1.3, 0.09, 0.1), (0.55, 0, 0), haz, bevel=0.02, parent=jib)               # 팔 — 위험 줄무늬
    box((0.28, 0.14, 0.14), (-0.22, 0, 0), P('graphite', coat=0.6), bevel=0.03, parent=jib)   # 균형추
    capsule((0.0, 0.0, 0.05), (1.0, 0.0, 0.0), 0.03, P('mustard', coat=0.6), parent=jib)     # 지지 줄(팔 위 가새)
    jr = rad(200)
    hx, hy = mx + 1.05 * math.cos(jr), my + 1.05 * math.sin(jr)
    capsule((hx, hy, top + 0.46), (hx, hy, top - 0.06), 0.018, P('black', coat=0.2))     # 줄
    box((0.19, 0.19, 0.17), (hx, hy, top - 0.15), P('tomato', coat=0.9), bevel=0.035)    # 매달린 빨간 상자
    torus(0.05, 0.016, (hx, hy, top - 0.02), CHROME())
    # 바닥 소품 — 고깔
    cone(0.12, 0.02, 0.3, (-0.42, 0.18, H0 + 0.15), P('orange'))
    cyl(0.14, 0.03, (-0.42, 0.18, H0 + 0.025), P('orange'), bevel=0.0)


def hub():
    """허브 — 흰 드럼 + 청록 유리 돔(본부), 착륙 표시판, 안테나 접시. 2칸 가로."""
    cx = -0.80
    foot_round(0.76).location.x = cx
    cyl(0.68, 0.5, (cx, 0.02, H0 + 0.25), P('white', coat=0.95), bevel=0.05)
    torus(0.69, 0.05, (cx, 0.02, H0 + 0.4), P('orange'))
    torus(0.69, 0.045, (cx, 0.02, H0 + 0.1), P('teal'))
    sph(0.66, (cx, 0.02, H0 + 0.5), mat('domeG', (0.08, 0.66, 0.70), rough=0.04, coat=1.0, alpha=0.6,
                                         emit=(0.05, 0.5, 0.55), estr=0.45), scale=(1, 1, 0.85))
    sph(0.3, (cx, 0.02, H0 + 0.55), glow('core', (1.0, 0.82, 0.35), 2.2), scale=(1, 1, 0.9), seg=32)
    for k in range(6):
        a = k * 60
        capsule((cx + 0.64 * math.cos(rad(a)), 0.02 + 0.64 * math.sin(rad(a)), H0 + 0.5),
                (cx, 0.02, H0 + 1.0), 0.026, CHROME())
    anchor('hub', 'dome', project_later((cx, 0.02, H0 + 0.6)))
    # 안테나 + 접시(뒤 가운데)
    capsule((0.18, 0.4, H0 + 0.02), (0.18, 0.4, H0 + 0.95), 0.045, CHROME())
    dish = group("dish", rot=(rad(-48), 0, rad(20)), loc=(0.18, 0.4, H0 + 1.0))
    cone(0.0, 0.32, 0.15, (0, 0, 0), P('white', coat=0.95), rot=(rad(180), 0, 0), parent=dish)
    cyl(0.028, 0.2, (0, 0, 0.14), CHROME(), bevel=0.0, verts=12, parent=dish)
    sph(0.045, (0, 0, 0.24), P('tomato'), parent=dish, seg=16)
    # 착륙 표시판(오른쪽)
    lx = 0.98
    cyl(0.56, 0.06, (lx, -0.02, H0 + 0.03), P('graphite', coat=0.6), bevel=0.012, verts=48)
    torus(0.47, 0.04, (lx, -0.02, H0 + 0.07), P('mustard'))
    for dy in (-0.2, 0.0, 0.2):
        prism([(-0.16, -0.06), (0.0, 0.07), (0.16, -0.06), (0.16, -0.015), (0.0, 0.115), (-0.16, -0.015)], 0.03,
              (lx, -0.02 + dy, H0 + 0.075), P('mustard'), rot=(0, 0, 0))
    for k in range(8):
        a = k * 45 + 22
        sph(0.036, (lx + 0.56 * math.cos(rad(a)), -0.02 + 0.56 * math.sin(rad(a)), H0 + 0.08),
            glow('lamp', (1.0, 0.45, 0.2), 5.0), seg=12)
    # 작은 발전 큐브 + 깃발 막대
    box((0.32, 0.32, 0.32), (1.4, 0.5, H0 + 0.16), P('sky', coat=0.9), bevel=0.05)
    capsule((cx, 0.02, H0 + 0.98), (cx, 0.02, H0 + 1.25), 0.022, CHROME())
    prism([(0, 0), (0.28, -0.08), (0, -0.17)], 0.025, (cx + 0.0, 0.02, H0 + 1.22), P('tomato'), rot=(rad(90), 0, 0))
    anchor('hub', 'badge', project_later((cx, 0.02, H0 + 1.3)))


# ════════════ 땅 ════════════
def tile_noise(n, seed, betas=(2.6, 1.7, 0.9), wts=(0.8, 0.55, 0.35)):
    """이어 붙여도 이음매가 없는(주기적) 노이즈 — FFT 필터. 0~1."""
    rng = np.random.default_rng(seed)
    fx = np.fft.fftfreq(n)[:, None]
    fy = np.fft.fftfreq(n)[None, :]
    f2 = fx * fx + fy * fy
    f2[0, 0] = 1.0

    def band(beta):
        spec = (rng.normal(size=(n, n)) + 1j * rng.normal(size=(n, n))) / (f2 ** (beta / 2.0))
        spec[0, 0] = 0
        a = np.fft.ifft2(spec).real
        return (a - a.mean()) / (a.std() + 1e-9)
    a = sum(w * band(b) for b, w in zip(betas, wts))
    a = (a - a.min()) / (a.max() - a.min())
    return a


# 구덩이 배치(타일 좌표 0~1, 반지름) — 변형마다 다른 크기 조합. 가장자리 넘치는 건 감아서 이음매가 없다
CRATERS = {
    1: [(0.22, 0.70, 0.17), (0.74, 0.30, 0.095), (0.84, 0.82, 0.055), (0.46, 0.08, 0.045), (0.10, 0.18, 0.034)],
    2: [(0.70, 0.64, 0.145), (0.20, 0.22, 0.08), (0.46, 0.92, 0.05), (0.92, 0.12, 0.04), (0.40, 0.45, 0.03)],
    3: [(0.30, 0.34, 0.115), (0.84, 0.10, 0.19), (0.58, 0.66, 0.06), (0.12, 0.84, 0.042), (0.90, 0.60, 0.032)],
}


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ground_maps(variant, n=512):
    """주기 높이 지도(범프용) + 알베도 지도(0.74~0.95 사이의 잔잔한 무채색). 구덩이·돌멩이·옅은 얼룩."""
    rng = np.random.default_rng(300 + variant)
    u = (np.arange(n) + 0.5) / n
    X, Y = np.meshgrid(u, u)

    def wd(a, c):
        d = np.abs(a - c)
        return np.minimum(d, 1 - d)
    h = np.zeros((n, n), np.float64)
    cav = np.zeros((n, n), np.float64)
    for cx, cy, r in CRATERS[variant]:
        d = np.hypot(wd(X, cx), wd(Y, cy))
        t = d / r
        bowl = np.where(t < 1.0, (1.0 - t ** 2) ** 1.3, 0.0)
        rim = np.exp(-((t - 1.06) / 0.2) ** 2)
        h += r * (-1.15 * bowl + 0.62 * rim)
        cav += -0.10 * bowl + 0.05 * rim
    pebs = []
    for _ in range(40):
        if len(pebs) >= 13:
            break
        px, py, pr = rng.random(), rng.random(), rng.uniform(0.012, 0.026)
        if any(min(abs(px - a), 1 - abs(px - a)) ** 2 + min(abs(py - b), 1 - abs(py - b)) ** 2 < 0.012 for a, b, _r in pebs):
            continue
        if any(np.hypot(min(abs(px - c), 1 - abs(px - c)), min(abs(py - d), 1 - abs(py - d))) < r * 1.2 for c, d, r in CRATERS[variant]):
            continue
        pebs.append((px, py, pr))
    for px, py, pr in pebs:
        d = np.hypot(wd(X, px), wd(Y, py))
        g = np.exp(-(d / pr) ** 2)
        h += pr * 1.4 * g
        cav += 0.05 * g - 0.04 * np.exp(-(d / (pr * 1.9)) ** 2) * (1 - g)
    nz = tile_noise(n, 500 + variant, betas=(2.8, 2.0, 1.2), wts=(1.0, 0.45, 0.2))
    h += 0.012 * (nz - 0.5)
    hn = 0.5 + h / (2 * max(np.abs(h).max(), 1e-6))
    tone = tile_noise(n, 700 + variant, betas=(3.0, 2.2), wts=(1.0, 0.5))
    alb = 0.855 + 0.075 * (tone - 0.5) * 2 + cav
    alb = np.clip(alb, 0.70, 0.97)
    return hn.astype(np.float32), alb.astype(np.float32)


def _img(name, arr, color):
    n = arr.shape[0]
    rgba = np.empty((n, n, 4), np.float32)
    if color:
        rgba[..., 0] = rgba[..., 1] = rgba[..., 2] = arr
    else:
        rgba[..., 0] = rgba[..., 1] = rgba[..., 2] = arr
    rgba[..., 3] = 1.0
    img = bpy.data.images.new(name, n, n, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.update()
    return img


def ground_plane(variant=1):
    """무채색 땅 평면. 화면 칸 = (2.0 × 2.0) 이 되도록 세로 주기를 1/cos(30) 로 늘려 매핑한다."""
    to_coll("GND")
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    pl = bpy.context.object
    pl.name = "GROUND"
    m = bpy.data.materials.new("gnd")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1.0 / PERIOD_X, 1.0 / PERIOD_Y, 1.0)
    hmap, amap = ground_maps(variant)
    ih = nt.nodes.new('ShaderNodeTexImage')
    ih.image = _img("gh%d" % variant, hmap, False)
    ih.extension = 'REPEAT'
    ih.interpolation = 'Cubic'
    ia = nt.nodes.new('ShaderNodeTexImage')
    ia.image = _img("ga%d" % variant, amap, True)
    ia.extension = 'REPEAT'
    ia.interpolation = 'Cubic'
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], ih.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], ia.inputs['Vector'])
    nt.links.new(ia.outputs['Color'], b.inputs['Base Color'])
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 1.0
    bp.inputs['Distance'].default_value = 0.14
    nt.links.new(ih.outputs['Color'], bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = 0.92
    b.inputs['Metallic'].default_value = 0.0
    pl.data.materials.append(m)
    to_coll("GND")
    return pl


def boulder(r, loc, seed, m, squash=0.78):
    """각진 장난감 바위 — 면이 보이는 낮은 다면체(면별 평평한 음영) + 작은 모따기."""
    to_coll("TOY")
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
    for v in bm.verts:
        k = 0.68 + 0.56 * rnd.random()
        v.co *= k
        v.co.z *= squash
        v.co.x *= 1.0 + 0.14 * rnd.random()
        if v.co.z > r * 0.46:
            v.co.z = r * 0.46 + (v.co.z - r * 0.46) * 0.15      # 위가 평평한 면
        if v.co.z < -r * 0.12:
            v.co.z = -r * 0.12
    bm.normal_update()
    me = bpy.data.meshes.new("boulder")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("boulder", me)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (0, 0, rnd.uniform(0, 6.28))
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = False
    md = o.modifiers.new("bev", 'BEVEL')
    md.width = r * 0.06
    md.segments = 2
    md.limit_method = 'ANGLE'
    return o


TERRAIN_EXPOSURE = -1.6   # 땅 평면은 조명이 세서 그대로 찍으면 흰색이 날아간다 — 아틀라스 빌드가 평균을 다시 맞춘다


def tile_ground(variant=1):
    bpy.context.scene.view_settings.exposure = TERRAIN_EXPOSURE
    bpy.context.scene.render.use_freestyle = False
    bpy.data.objects.remove(bpy.data.objects['SHADOW'])
    ground_plane(variant)
    return None


def shaded_mat(name, grey, rough=0.5):
    """바위용 재질 — 중립 회색 × (월드 법선과 왼쪽 위 앞 광원 방향의 내적). 면마다 밝기가 또렷이 갈려 '깎인 돌' 로 읽힌다."""
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    ng = nt.nodes.new('ShaderNodeNewGeometry')
    dt = nt.nodes.new('ShaderNodeVectorMath')
    dt.operation = 'DOT_PRODUCT'
    dt.inputs[1].default_value = (-0.40, -0.45, 0.80)
    cl = nt.nodes.new('ShaderNodeMath')
    cl.operation = 'MULTIPLY_ADD'
    cl.inputs[1].default_value = 0.78
    cl.inputs[2].default_value = 0.40
    cl.use_clamp = True
    mx = nt.nodes.new('ShaderNodeMixRGB')
    mx.blend_type = 'MULTIPLY'
    mx.inputs['Fac'].default_value = 1.0
    mx.inputs['Color1'].default_value = (grey, grey, grey, 1)
    nt.links.new(ng.outputs['Normal'], dt.inputs[0])
    nt.links.new(dt.outputs['Value'], cl.inputs[0])
    nt.links.new(cl.outputs[0], mx.inputs['Color2'])
    nt.links.new(mx.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = 0.2
    b.inputs['Coat Roughness'].default_value = 0.15
    _MATS[name] = m
    return m


def rock_sprite(variant=1):
    """투명 바위 스프라이트 — 땅 평면 없음. 중립 회색 면(팔레트 곱하기로 물들임) + 잉크 외곽선 + 접지 그림자(그림자 캐처는 스튜디오 것).
    아틀라스 빌드가 평균 밝기를 맞춘다. 장난감 모듈과 같은 스튜디오·조명·외곽선 굵기."""
    to_coll("TOY")
    a = shaded_mat('rockA', 0.30)
    b = shaded_mat('rockB', 0.21)
    c = shaded_mat('rockC', 0.40)
    if variant == 1:     # 둥글넓은 큰 덩이 + 보조 둘 + 조약돌
        boulder(0.58, (-0.06, 0.10, 0.07), 5, a, squash=0.80)
        boulder(0.34, (0.52, -0.34, 0.04), 8, b, squash=0.78)
        boulder(0.24, (-0.56, -0.36, 0.03), 14, c, squash=0.78)
        boulder(0.15, (0.56, 0.44, 0.02), 21, b, squash=0.8)
    else:                # 키 큰 바위 하나 + 기댄 작은 바위 + 쪼개진 조각
        boulder(0.52, (0.10, 0.02, 0.07), 41, a, squash=1.08)
        boulder(0.36, (-0.52, 0.30, 0.04), 47, c, squash=0.86)
        boulder(0.22, (0.58, -0.50, 0.03), 53, b, squash=0.8)
        boulder(0.17, (-0.22, -0.58, 0.02), 59, a, squash=0.8)


def tile_rock():
    rock_sprite(1)


def tile_rock2():
    rock_sprite(2)


# ════════════ 놀이 3종 새 칸 (OUTPOST_PLAY.md §4.4) ════════════
# 옆면 정사영 그림(포드·데크·상자)은 카메라를 수직에서 SIDE_TILT 도 눕혀 찍는다(윗면이 14도쯤 보임).
SIDE_TILT = 80.0                     # 포드·상자: 윗면이 10도쯤
PAD_TILT = 85.0                      # 데크: 거의 수평(윗면 5도) — 낮은 원반 옆모습
NEWCELLS = ('podS', 'podBent', 'podOpen', 'crAly', 'crPrp', 'crWet', 'gem', 'rvr_s', 'rvr_p', 'smp_rock', 'smp_ice', 'smp_chip', 'rover', 'bcn')
NEWFIT = 0.86                        # 새 칸은 가장자리 여백을 넉넉히(접지 그림자·외곽선이 칸 밖으로 잘리지 않게)
TILTS = {'padS': 85.0, 'rvr_s': 58.0, 'rvr_p': 58.0, 'rover': 44.0}     # 이름별 카메라 기울기(없으면 기본)
SIDE = ('podS', 'podBent', 'podOpen', 'padS', 'crAly', 'crPrp', 'crWet')


def _setp(o, par):
    if par is not None:
        o.parent = par
    return o


def _plate_mat():
    return mat('platedark', (0.012, 0.016, 0.04), rough=0.35, coat=0.35)


def _pod(mode):
    """보급 포드 — 둥근 주황 캡슐 · 다리 셋 · 위 안테나 · 빈 검은 얼굴판 · 아래 노즐. 무인 화물 캡슐(로켓 아님).
    mode: closed(서 있음) · bent(쿵 뒤 찌그러짐: 기울고 오른 다리 꺾임, 뚜껑 떨어짐, 안테나 휨) · open(뚜껑 열려 짐칸이 보임)."""
    name = {'closed': 'podS', 'bent': 'podBent', 'open': 'podOpen'}[mode]
    ang = -11.0 if mode == 'bent' else 0.0
    z0 = 0.5
    g = group('podg', rot=(0, rad(ang), 0), loc=(0, 0, z0))

    def Z(z):
        return z - z0

    def R(p):                        # 몸통 좌표 → 세계 좌표(기울임 반영)
        v = Vector((p[0], p[1], p[2] - z0))
        v.rotate(Euler((0, rad(ang), 0)))
        return (v.x, v.y, v.z + z0)
    orange = P('orange', coat=1.0, rough=0.2)
    white = P('white', coat=0.9)
    gr = P('graphite', coat=0.6)
    sky = P('sky', coat=1.0, rough=0.15)
    # 아래 몸통(모이는 부분) · 몸통 · 흰 띠 둘
    cone(0.30, 0.52, 0.2, (0, 0, Z(0.60)), orange, parent=g)
    cyl(0.52, 0.72, (0, 0, Z(1.06)), orange, bevel=0.04, parent=g)
    torus(0.525, 0.04, (0, 0, Z(0.76)), white, parent=g)
    torus(0.525, 0.04, (0, 0, Z(1.30)), white, parent=g)
    # 얼굴판 — 흰 테두리 + 비어 있는 검은 판(눈 램프는 캔버스가 얹는다)
    box((0.80, 0.10, 0.46), (0, -0.465, Z(1.03)), white, bevel=0.12, parent=g)
    box((0.64, 0.08, 0.32), (0, -0.505, Z(1.03)), _plate_mat(), bevel=0.11, parent=g)
    # 옆 작은 분사기(하늘색)
    for sx in (-1, 1):
        cyl(0.10, 0.16, (sx * 0.58, 0, Z(1.0)), sky, rot=(0, rad(90), 0), bevel=0.02, verts=28, parent=g)
        cyl(0.055, 0.05, (sx * 0.66, 0, Z(1.0)), CHROME(), rot=(0, rad(90), 0), bevel=0.01, verts=20, parent=g)
    # 노즐
    cone(0.30, 0.16, 0.24, (0, 0, Z(0.37)), gr, parent=g)
    cyl(0.215, 0.03, (0, 0, Z(0.255)), DARK(), bevel=0.0, verts=36, parent=g)
    torus(0.27, 0.035, (0, 0, Z(0.275)), P('tomato', coat=0.8), parent=g)
    # 윗부분
    if mode == 'closed':
        sph(0.52, (0, 0, Z(1.42)), orange, scale=(1, 1, 0.55), parent=g)
        cyl(0.07, 0.07, (0, 0, Z(1.69)), P('graphite', coat=0.6), bevel=0.01, verts=20, parent=g)
        capsule((0, 0, Z(1.70)), (0, 0, Z(2.02)), 0.026, CHROME(), parent=g)
        sph(0.065, (0, 0, Z(2.04)), P('tomato', coat=1.0), parent=g, seg=20)
        antp = (0, 0, 2.04)
    else:
        torus(0.50, 0.05, (0, 0, Z(1.42)), white, parent=g)
        cyl(0.47, 0.03, (0, 0, Z(1.405)), DARK(), bevel=0.0, verts=48, parent=g)
        if mode == 'open':
            # 짐칸: 노란 상자 · 하늘색 상자 · 잉곳이 테두리 위로 솟음
            box((0.34, 0.30, 0.34), (-0.16, 0.02, Z(1.58)), P('mustard', coat=0.9), rot=(0, 0, rad(12)), bevel=0.05, parent=g)
            box((0.28, 0.26, 0.26), (0.20, -0.06, Z(1.54)), P('sky', coat=0.9), rot=(0, 0, rad(-14)), bevel=0.05, parent=g)
            box((0.30, 0.13, 0.09), (0.02, 0.2, Z(1.50)), GOLD(), rot=(0, 0, rad(8)), bevel=0.02, parent=g)
            # 뚜껑 — 오른쪽 경첩에서 젖혀 세운 주황 돔
            lid = group('lid', rot=(0, rad(140), 0), loc=(0.5, 0, Z(1.42)))
            lid.parent = g
            sph(0.52, (-0.5, 0, 0), orange, scale=(1, 1, 0.55), parent=lid)
            cyl(0.07, 0.07, (-0.5, 0, 0.27), P('graphite', coat=0.6), bevel=0.01, verts=20, parent=lid)
            capsule((-0.5, 0, 0.28), (-0.5, 0, 0.52), 0.026, CHROME(), parent=lid)
            sph(0.06, (-0.5, 0, 0.54), P('tomato', coat=1.0), parent=lid, seg=20)
            cyl(0.06, 0.1, (0.0, 0, 0.0), CHROME(), rot=(rad(90), 0, 0), bevel=0.01, verts=20, parent=lid)   # 경첩
            antp = (0.5 + (-0.5 * math.cos(rad(140)) + 0.54 * math.sin(rad(140))), 0, 1.42 + (0.5 * math.sin(rad(140)) + 0.54 * math.cos(rad(140))))
        else:
            # 안테나는 테두리에서 휘고, 뚜껑은 떨어져 땅에 뒹군다
            capsule((-0.26, 0.06, Z(1.44)), (-0.34, 0.06, Z(1.72)), 0.026, CHROME(), parent=g)
            capsule((-0.34, 0.06, Z(1.72)), (-0.1, 0.06, Z(1.86)), 0.026, CHROME(), parent=g)
            sph(0.06, (-0.1, 0.06, Z(1.88)), P('tomato', coat=1.0), parent=g, seg=20)
            antp = None
            lidw = sph(0.40, (1.14, -0.34, H0 + 0.11), orange, scale=(1, 1, 0.5))
            lidw.rotation_euler = (rad(8), rad(-18), rad(20))
            torus(0.35, 0.04, (1.14, -0.34, H0 + 0.0), white, rot=(rad(8), rad(-18), rad(20)))
    # 다리 셋(앞 왼쪽·앞 오른쪽이 보이고 뒤쪽 하나는 몸통에 가림)
    feet = {}
    for key, a in (('L', 210.0), ('R', 330.0), ('B', 90.0)):
        ax, ay = 0.47 * math.cos(rad(a)), 0.47 * math.sin(rad(a))
        fx, fy = 1.0 * math.cos(rad(a)), 1.0 * math.sin(rad(a))
        A = R((ax, ay, 0.64))
        F = (fx, fy, H0 + 0.07)
        if mode == 'bent' and key == 'R':
            K = (0.82, fy * 0.8, 0.52)                    # 무릎이 꺾여 발이 공중에 대롱
            capsule(A, K, 0.055, gr)
            capsule(K, (1.12, fy * 0.9, 0.30), 0.05, gr)
            cyl(0.13, 0.05, (1.15, fy * 0.9, 0.27), CHROME(), rot=(0, rad(35), 0), bevel=0.01, verts=24)
            feet[key] = (1.15, fy * 0.9, 0.27)
            continue
        capsule(A, F, 0.055, gr)
        cyl(0.14, 0.05, (fx, fy, H0 + 0.025), CHROME(), bevel=0.01, verts=24)
        feet[key] = (fx, fy, H0 + 0.03)
    # 기준점
    if name == 'podS':
        anchor(name, 'visor', project_later(R((0, -0.5, 1.03))))
        anchor(name, 'jet', project_later(R((0, 0, 0.26))))
        anchor(name, 'sideL', project_later(R((-0.62, 0, 1.0))))
        anchor(name, 'sideR', project_later(R((0.62, 0, 1.0))))
        anchor(name, 'legL', project_later(feet['L']))
        anchor(name, 'legR', project_later(feet['R']))
        anchor(name, 'ant', project_later(antp))
    elif name == 'podBent':
        anchor(name, 'visor', project_later(R((0, -0.5, 1.03))))
        anchor(name, 'lid', project_later(R((0, 0, 1.45))))
    else:
        anchor(name, 'crate', project_later(R((0, 0, 1.55))))


def podS():
    _pod('closed')


def podBent():
    _pod('bent')


def podOpen():
    _pod('open')


def padS():
    """착륙 데크 옆모습 — 낮은 원반(위험 줄무늬 옆면 · 흰 테두리 · 비어 있는 어두운 윗면) + 양 끝 비콘 기둥 + 아래 허브 지지대."""
    gr = P('graphite', coat=0.6)
    # 허브 지지대: 넓은 받침 + 원뿔 기둥 + 비스듬 버팀대
    cyl(0.78, 0.08, (0, 0, 0.04), gr, bevel=0.02, verts=48)
    cone(0.62, 0.34, 0.46, (0, 0, 0.30), P('slate', coat=0.7), parent=None)
    torus(0.46, 0.05, (0, 0, 0.34), CHROME())
    for sx in (-1, 1):
        capsule((sx * 0.78, 0, 0.1), (sx * 1.18, 0, 0.5), 0.06, CHROME())
    # 데크 원반
    cyl(1.62, 0.12, (0, 0, 0.56), hazard_mat(scale=5.0), bevel=0.0, verts=96)
    torus(1.62, 0.045, (0, 0, 0.62), P('white', coat=0.9))
    cyl(1.62, 0.04, (0, 0, 0.5), gr, bevel=0.0, verts=96)
    cyl(1.52, 0.03, (0, 0, 0.625), mat('deck', (0.10, 0.12, 0.22), rough=0.6, coat=0.1), bevel=0.0, verts=96)
    # 비콘 기둥 둘
    for sx in (-1, 1):
        x = sx * 1.42
        cyl(0.11, 0.07, (x, 0, 0.66), gr, bevel=0.01, verts=24)
        capsule((x, 0, 0.68), (x, 0, 1.08), 0.05, CHROME())
        sph(0.13, (x, 0, 1.16), glow('beacon', (1.0, 0.72, 0.10), 5.0), seg=24)
        cyl(0.07, 0.05, (x, 0, 1.30), P('tomato', coat=0.9), bevel=0.01, verts=16)
    anchor('padS', 'top', project_later((0, 0, 0.63)))
    anchor('padS', 'beaconL', project_later((-1.42, 0, 1.16)))
    anchor('padS', 'beaconR', project_later((1.42, 0, 1.16)))


def crAly():
    """합금 상자 — 강철빛 화물 상자(앞 아래 위험 줄무늬 · 금속 모서리), 위로 잉곳 셋(은 둘 · 금 하나)."""
    body = mat('steelcrate', (0.26, 0.38, 0.64), rough=0.22, coat=0.9)
    box((1.0, 0.72, 0.56), (0, 0, H0 + 0.28), body, bevel=0.06)
    box((1.02, 0.05, 0.14), (0, -0.36, H0 + 0.12), hazard_mat(scale=7.0), bevel=0.01)
    for sx in (-1, 1):
        box((0.08, 0.78, 0.6), (sx * 0.46, 0, H0 + 0.29), CHROME(), bevel=0.02)
    box((0.9, 0.6, 0.03), (0, 0, H0 + 0.575), DARK(), bevel=0.0)
    box((0.52, 0.24, 0.17), (-0.2, 0.06, H0 + 0.69), CHROME(), rot=(0, 0, rad(6)), bevel=0.04)
    box((0.52, 0.24, 0.17), (0.22, -0.08, H0 + 0.69), CHROME(), rot=(0, 0, rad(-8)), bevel=0.04)
    box((0.5, 0.24, 0.17), (0.0, 0.0, H0 + 0.86), GOLD(), rot=(0, 0, rad(3)), bevel=0.04)
    # 앞면 작은 라벨(흰 판 + 사선 두 줄)
    box((0.26, 0.04, 0.16), (-0.22, -0.375, H0 + 0.36), P('white', coat=0.7), bevel=0.03)


def crPrp():
    """추진제 통 — 보라 원통 탱크(흰 띠 둘 · 둥근 뚜껑 · 밸브 · 앞 불꽃 표지)."""
    vio = mat('propvio', (0.52, 0.20, 0.98), rough=0.12, coat=1.0)
    cyl(0.40, 0.84, (0, 0, H0 + 0.42), vio, bevel=0.07)
    for z in (0.2, 0.64):
        torus(0.405, 0.05, (0, 0, H0 + z), P('white', coat=0.9))
    sph(0.40, (0, 0, H0 + 0.84), vio, scale=(1, 1, 0.4))
    cyl(0.07, 0.14, (0.0, 0.02, H0 + 1.04), CHROME(), bevel=0.01, verts=20)
    torus(0.13, 0.026, (0.0, 0.02, H0 + 1.12), P('tomato', coat=0.8))
    cyl(0.03, 0.12, (0.17, 0.0, H0 + 0.99), CHROME(), rot=(0, rad(90), 0), bevel=0.0, verts=12)
    # 앞 불꽃 표지 — 흰 둥근 판 위에 주황 물방울꼴 불꽃
    cyl(0.14, 0.03, (0, -0.395, H0 + 0.42), P('white', coat=0.8), rot=(rad(90), 0, 0), bevel=0.01, verts=32)
    f = sph(0.075, (0, -0.415, H0 + 0.40), glow('flame', (1.0, 0.45, 0.04), 3.0), scale=(1, 0.3, 1.2), seg=20)
    cone(0.06, 0.0, 0.17, (0, -0.415, H0 + 0.52), glow('flame', (1.0, 0.45, 0.04), 3.0))
    # 아래 작은 발
    for sx in (-1, 1):
        box((0.16, 0.5, 0.05), (sx * 0.28, 0, H0 + 0.0), P('graphite', coat=0.5), bevel=0.015)


def crWet():
    """물·식량 상자 — 하늘색 상자 · 흰 모서리 기둥, 앞면에 흰 물방울과 초록 잎, 위로 싹 둘."""
    aq = mat('aqua', (0.05, 0.60, 1.0), rough=0.16, coat=1.0)
    box((1.0, 0.74, 0.62), (0, 0, H0 + 0.31), aq, bevel=0.07)
    for sx in (-1, 1):
        box((0.09, 0.8, 0.66), (sx * 0.47, 0, H0 + 0.32), P('white', coat=0.9), bevel=0.03)
    box((0.92, 0.66, 0.05), (0, 0, H0 + 0.64), P('white', coat=0.8), bevel=0.02)
    dm = glow('drop', (0.94, 0.99, 1.0), 2.6)
    sph(0.13, (-0.16, -0.385, H0 + 0.27), dm, scale=(1, 0.28, 1), seg=24)
    cone(0.097, 0.0, 0.24, (-0.16, -0.385, H0 + 0.455), dm)
    leaf = P('green', coat=0.9)
    lf = sph(0.12, (0.2, -0.385, H0 + 0.37), leaf, scale=(0.5, 0.3, 1.1), seg=24)
    lf.rotation_euler = (0, rad(28), 0)
    lf2 = sph(0.10, (0.28, -0.385, H0 + 0.25), leaf, scale=(0.5, 0.3, 1.0), seg=24)
    lf2.rotation_euler = (0, rad(-40), 0)
    capsule((0.2, -0.39, H0 + 0.16), (0.2, -0.39, H0 + 0.33), 0.015, P('lime', coat=0.8))
    # 위로 솟은 싹 둘
    for x, hh in ((-0.2, 0.2), (0.15, 0.28)):
        capsule((x, 0.02, H0 + 0.64), (x, 0.02, H0 + 0.64 + hh), 0.025, P('lime', coat=0.8))
        for sx in (-1, 1):
            e = sph(0.085, (x + sx * 0.07, 0.02, H0 + 0.64 + hh + 0.03), P('green', coat=0.9), scale=(1, 0.3, 0.5), seg=20)
            e.rotation_euler = (0, rad(sx * -32), 0)


# ── 놀이 A·C : 3/4 위에서 본 장난감
def _crystal(par, r, h, loc, mt, tip=None):
    """육각 기둥 + 뾰족한 끝. loc 은 바닥 중심(부모 좌표)."""
    x, y, z = loc
    a = cyl(r, h, (x, y, z + h / 2), mt, verts=6, bevel=0.0, parent=par)
    b = cone(r, 0.0, tip if tip else r * 1.25, (x, y, z + h + (tip if tip else r * 1.25) / 2), mt, parent=par)
    for o in (a, b):                 # 면이 또렷이 갈리게 납작 음영
        for pl in o.data.polygons:
            pl.use_smooth = False


def gem():
    """결정 군집 — 가운데 큰 육각 기둥(보랏빛) + 양옆 작은 둘(청록), 코팅 유리 같은 면, 바닥 작은 돌판."""
    amy = mat('amethyst', (0.30, 0.05, 0.72), rough=0.12, coat=0.5, emit=(0.25, 0.04, 0.60), estr=0.18)
    tea = mat('tealgem', (0.02, 0.55, 0.55), rough=0.12, coat=0.5, emit=(0.02, 0.45, 0.45), estr=0.18)
    mnt = mat('mintgem', (0.10, 0.70, 0.46), rough=0.12, coat=0.5, emit=(0.06, 0.60, 0.35), estr=0.18)
    boulder(0.5, (0.0, 0.04, H0 - 0.06), 29, P('slate', coat=0.5), squash=0.5)
    boulder(0.2, (-0.5, -0.2, H0 - 0.03), 31, P('slate', coat=0.5), squash=0.6)
    g0 = group('g0', rot=(rad(4), rad(-3), 0), loc=(0.0, 0.05, H0))
    _crystal(g0, 0.30, 1.0, (0, 0, 0), amy, tip=0.75)
    g1 = group('g1', rot=(rad(8), rad(28), rad(10)), loc=(-0.46, -0.16, H0 + 0.02))
    _crystal(g1, 0.15, 0.40, (0, 0, 0), tea, tip=0.26)
    g2 = group('g2', rot=(rad(-6), rad(-26), 0), loc=(0.48, -0.18, H0 + 0.02))
    _crystal(g2, 0.13, 0.32, (0, 0, 0), mnt, tip=0.22)
    g3 = group('g3', rot=(rad(-18), rad(10), 0), loc=(0.16, 0.40, H0 + 0.02))
    _crystal(g3, 0.1, 0.26, (0, 0, 0), tea, tip=0.2)


def _rover(arm=False, front=False):
    """무인 탐사차 — 흰 몸통 · 바퀴 여섯(노란 허브) · 작은 태양 패널 · 안테나 · 전조등 · 카메라 머리. 왼쪽을 본다(-x). front 면 카메라 쪽(-y)을 본다."""
    root = group('rvr', rot=(0, 0, rad(90) if front else 0), loc=(0, 0, 0))
    cream = P('cream', coat=0.9)
    white = P('white', coat=0.9)
    gr = P('graphite', coat=0.6)
    rub = RUBBER()
    hub = P('mustard', coat=0.9)
    # 바퀴 여섯 + 흔들이 팔
    for sy in (-1, 1):
        y = sy * 0.43
        capsule((-0.56, y, 0.30), (0.0, y, 0.34), 0.04, gr, parent=root)
        capsule((0.0, y, 0.34), (0.56, y, 0.30), 0.04, gr, parent=root)
        for x in (-0.56, 0.0, 0.56):
            cyl(0.22, 0.14, (x, y, H0 + 0.22), rub, rot=(rad(90), 0, 0), bevel=0.03, verts=32, parent=root)
            cyl(0.11, 0.16, (x, y + sy * 0.005, H0 + 0.22), hub, rot=(rad(90), 0, 0), bevel=0.015, verts=24, parent=root)
    # 몸통
    box((1.18, 0.66, 0.34), (0.0, 0, 0.50), cream, bevel=0.09, parent=root)
    box((1.06, 0.56, 0.06), (0.0, 0, 0.70), gr, bevel=0.025, parent=root)
    box((0.04, 0.50, 0.14), (-0.60, 0, 0.52), DARK(), bevel=0.012, parent=root)           # 앞 어두운 판
    # 전조등(앞 가운데) 한 개
    sph(0.075, (-0.63, 0, 0.52), glow('lamp', (1.0, 0.92, 0.45), 8.0), scale=(0.7, 1, 1), seg=20, parent=root)
    torus(0.085, 0.02, (-0.625, 0, 0.52), P('graphite', coat=0.5), rot=(0, rad(90), 0), parent=root)
    # 태양 패널(뒤 위에 기울여)
    pv = group('rpv', rot=(0, rad(-14), 0), loc=(0.20, 0, 0.78))
    pv.parent = root
    box((0.58, 0.46, 0.04), (0, 0, 0), GOLD(), bevel=0.015, parent=pv)
    box((0.52, 0.40, 0.03), (0, 0, 0.012), solar_mat(0.11, 'solar_s'), bevel=0.006, parent=pv)
    capsule((0.2, 0.0, 0.70), (0.2, 0.0, 0.80), 0.03, CHROME(), parent=root)
    # 안테나(뒤 오른쪽) — 가는 막대 + 접시 + 붉은 끝
    capsule((0.50, 0.22, 0.72), (0.50, 0.22, 1.06), 0.022, CHROME(), parent=root)
    sph(0.065, (0.50, 0.22, 1.08), P('tomato', coat=1.0), seg=20, parent=root)
    cone(0.0, 0.14, 0.07, (0.47, 0.22, 0.93), P('white', coat=0.9), rot=(0, rad(-28), 0), parent=root)
    # 카메라 머리(앞 위)
    capsule((-0.38, 0, 0.72), (-0.38, 0, 0.88), 0.03, CHROME(), parent=root)
    box((0.2, 0.28, 0.14), (-0.40, 0, 0.96), white, bevel=0.045, parent=root)
    for sy in (-1, 1):
        sph(0.05, (-0.51, sy * 0.07, 0.96), glow('lens', (0.15, 0.55, 1.0), 2.0), scale=(0.6, 1, 1), seg=16, parent=root)
    # 접이 팔(줍기 자세)
    if arm:
        arm_m = P('mustard', coat=0.9)
        capsule((-0.52, 0.0, 0.62), (-0.86, 0.0, 0.94), 0.075, arm_m, parent=root)
        sph(0.105, (-0.86, 0.0, 0.94), gr, seg=16, parent=root)
        capsule((-0.86, 0.0, 0.94), (-1.06, 0.0, 0.50), 0.062, arm_m, parent=root)
        sph(0.085, (-1.06, 0.0, 0.50), gr, seg=16, parent=root)
        for sy in (-1, 1):
            capsule((-1.06, sy * 0.07, 0.50), (-1.10, sy * 0.13, 0.28), 0.04, CHROME(), parent=root)
        rk = boulder(0.15, (-1.10, 0.0, 0.25), 3, _flat_rock_mat(), squash=0.9)
        rk.parent = root
    else:
        # 같은 칸 위치를 쓰는 짝(rvr_p)과 화면 경계를 맞추는 보이지 않는 자리표(렌더 안 됨) — 몸통이 두 칸에서 같은 크기·자리에 선다
        if not front:
            ph = box((0.1, 0.1, 0.1), (-1.14, 0.0, 0.25), None, bevel=0.0, parent=root)
            ph.hide_render = True
    return root


def rvr_s():
    _rover(False)
    anchor('rvr_s', 'ant', project_later((0.50, 0.22, 1.14)))


def rvr_p():
    _rover(True)


def rover():
    _rover(False, front=True)


def bcn():
    """충전 패드 — 낮은 원형 판(흰 테두리 · 위험 줄무늬 옆면) + 모서리 불빛 둘. 쉐브론·맥박 링은 캔버스가 얹는다."""
    gr = P('graphite', coat=0.6)
    cyl(0.84, 0.12, (0, 0, H0 + 0.0), hazard_mat(scale=5.0), bevel=0.0, verts=64)
    cyl(0.80, 0.05, (0, 0, H0 + 0.08), mat('bcndeck', (0.05, 0.06, 0.14), rough=0.85, coat=0.0), bevel=0.0, verts=64)
    torus(0.82, 0.04, (0, 0, H0 + 0.09), P('white', coat=0.9))
    for a in (200, 340):
        x, y = 0.70 * math.cos(rad(a)), 0.70 * math.sin(rad(a)) * 0.9
        cyl(0.09, 0.16, (x, y, H0 + 0.12), gr, bevel=0.012, verts=20)
        sph(0.10, (x, y, H0 + 0.27), glow('bcnl', (0.25, 0.95, 0.40), 2.2), seg=20)
    anchor('bcn', 'mid', project_later((0, 0, H0 + 0.1)))


def _flat_rock_mat(name='rockblue'):
    return mat(name, (0.20, 0.27, 0.44), rough=0.3, coat=0.35)


def smp_rock():
    """청회색 결정 암석 — 각진 덩이 둘 + 연보라 육각 결정이 비죽."""
    m = _flat_rock_mat()
    m2 = mat('rockblue2', (0.14, 0.19, 0.33), rough=0.3, coat=0.35)
    boulder(0.58, (0.0, 0.04, H0), 61, m, squash=0.95)
    boulder(0.32, (0.50, -0.30, H0 - 0.02), 67, m2, squash=0.9)
    boulder(0.2, (-0.52, -0.28, H0 - 0.02), 71, m2, squash=0.85)
    cr = mat('rockcrys', (0.42, 0.46, 0.95), rough=0.08, coat=1.0, emit=(0.30, 0.34, 0.85), estr=0.25)
    for (x, y, rx, ry, r, h) in ((-0.10, 0.06, 6, 14, 0.15, 0.42), (0.16, 0.12, -8, -20, 0.115, 0.30)):
        g = group('rc', rot=(rad(rx), rad(ry), 0), loc=(x, y, H0 + 0.34))
        _crystal(g, r, h, (0, 0, 0), cr, tip=r * 1.5)


def smp_ice():
    """청록 얼음 덩어리 — 반짝이는 면의 낮은 다면체 + 흰 하이라이트 + 곁에 작은 얼음 알갱이."""
    m = mat('iceblock', (0.02, 0.52, 0.62), rough=0.03, coat=1.0, emit=(0.02, 0.45, 0.55), estr=0.3)
    m2 = mat('iceblock2', (0.22, 0.80, 0.88), rough=0.03, coat=1.0, emit=(0.12, 0.65, 0.75), estr=0.3)
    boulder(0.60, (0.0, 0.02, H0), 83, m, squash=1.0)
    boulder(0.30, (0.52, -0.32, H0 - 0.02), 87, m2, squash=0.95)
    boulder(0.2, (-0.5, -0.3, H0 - 0.02), 89, m2, squash=0.9)
    for (x, y, rx, ry, r, h) in ((0.12, 0.10, 8, 12, 0.14, 0.34), (-0.16, 0.14, -10, -16, 0.10, 0.24)):   # 위로 솟은 서리 결정
        g = group('ic', rot=(rad(rx), rad(ry), 0), loc=(x, y, H0 + 0.42))
        _crystal(g, r, h, (0, 0, 0), m2, tip=r * 1.4)


def smp_chip():
    """반쯤 묻힌 금색 옛 기록판 — 앞으로 살짝 기운 금빛 판(점 셋 · 홈 두 줄 · 작은 표시등), 거무스름한 흙 둔덕이 뒤와 옆을 덮는다."""
    gm = mat('plate', (1.0, 0.70, 0.16), rough=0.22, metal=0.45, coat=0.7)
    soil = mat('dust', (0.20, 0.17, 0.19), rough=0.8, coat=0.1)
    pg = group('plateg', rot=(rad(-16), rad(5), rad(-8)), loc=(0.0, -0.04, H0 + 0.17))
    box((0.96, 0.68, 0.10), (0, 0, 0), gm, bevel=0.035, parent=pg)
    dk = mat('platedk', (0.10, 0.07, 0.05), rough=0.4, coat=0.3)
    for i in range(3):
        sph(0.05, (-0.30 + i * 0.12, 0.18, 0.055), dk, scale=(1, 1, 0.4), seg=16, parent=pg)
    box((0.56, 0.05, 0.03), (0.08, -0.02, 0.052), dk, bevel=0.01, parent=pg)
    box((0.30, 0.05, 0.03), (-0.1, -0.15, 0.052), dk, bevel=0.01, parent=pg)
    box((0.1, 0.1, 0.03), (0.34, 0.18, 0.055), glow('chipled', (0.3, 1.0, 0.6), 5.0), bevel=0.01, parent=pg)
    boulder(0.70, (-0.05, 0.40, H0 - 0.12), 91, soil, squash=0.5)
    boulder(0.44, (0.62, 0.04, H0 - 0.12), 93, soil, squash=0.5)
    boulder(0.36, (-0.66, 0.0, H0 - 0.10), 95, soil, squash=0.5)
    boulder(0.2, (0.42, -0.42, H0 - 0.06), 97, soil, squash=0.6)
    boulder(0.12, (-0.5, -0.4, H0 - 0.02), 99, mat('dust2', (0.34, 0.30, 0.32), rough=0.7, coat=0.1), squash=0.7)


# ════════════ 셋째 조각 모듈 (OUTPOST_LAB.md §5) — 옛 모듈과 같은 틀 ════════════
def lab():
    """분석실 — 넓고 낮은 흰 평지붕 슬래브(청록 띠) + 지붕 위 기울어진 접시 안테나(접시가 실루엣), 켜진 창 하나."""
    foot_box(1.5, 1.1)
    box((1.40, 0.96, 0.15), (0, 0, H0 + 0.075), P('teal', coat=0.85), bevel=0.05)
    box((1.36, 0.92, 0.42), (0, 0, H0 + 0.36), P('white', coat=0.95), bevel=0.07)
    box((1.46, 1.0, 0.07), (0, 0, H0 + 0.585), P('slate', coat=0.6), bevel=0.03)
    # 켜진 창 하나 + 문
    box((0.56, 0.05, 0.30), (-0.30, -0.47, H0 + 0.37), DARK(), bevel=0.03)
    box((0.46, 0.06, 0.20), (-0.30, -0.49, H0 + 0.37), glow('labwin', (1.0, 0.62, 0.12), 3.4), bevel=0.02)
    anchor('lab', 'win', project_later((-0.30, -0.5, H0 + 0.37)))
    box((0.2, 0.05, 0.30), (0.36, -0.47, H0 + 0.31), P('teal', coat=0.7), bevel=0.03)
    # 접시: 받침대 + 기운 접시(앞·위를 향한다) + 안쪽 청록 + 급전 뿔
    cyl(0.17, 0.12, (0.26, 0.10, H0 + 0.65), P('graphite', coat=0.6), bevel=0.02, verts=28)
    capsule((0.26, 0.10, H0 + 0.7), (0.26, 0.10, H0 + 0.96), 0.06, CHROME())
    d = group("dish", rot=(rad(50), 0, rad(-22)), loc=(0.26, 0.10, H0 + 1.04))
    cone(0.07, 0.62, 0.24, (0, 0, 0), P('white', coat=0.95), parent=d)
    cyl(0.56, 0.02, (0, 0, 0.115), P('teal', coat=0.9), bevel=0.0, verts=48, parent=d)
    torus(0.62, 0.035, (0, 0, 0.12), P('white', coat=0.95), parent=d)
    capsule((0, 0, 0.1), (0, 0, 0.5), 0.028, CHROME(), parent=d)
    sph(0.065, (0, 0, 0.52), P('mustard', coat=0.9), parent=d, seg=16)


def fab():
    """키트 공방 — 열린 문형 틀(갠트리): 회청색 기둥 넷 · 굵은 노란 앞 들보 · 매달린 팔과 집게 · 아래 상자 더미."""
    foot_box(1.5, 1.1)
    steel = mat('fabsteel', (0.20, 0.30, 0.46), rough=0.34, metal=0.35, coat=0.6)
    hi = 1.24
    for sx in (-1, 1):
        for sy in (-1, 1):
            box((0.13, 0.13, hi), (sx * 0.62, sy * 0.44, H0 + hi / 2), steel, bevel=0.03)
    for sx in (-1, 1):                                            # 옆 들보(앞뒤)
        box((0.12, 0.96, 0.13), (sx * 0.62, 0, H0 + hi), steel, bevel=0.03)
    box((1.37, 0.15, 0.19), (0, -0.44, H0 + hi), P('mustard', coat=0.9), bevel=0.04)       # 굵은 노란 앞 들보 — 띠는 이것 하나
    box((1.37, 0.12, 0.13), (0, 0.44, H0 + hi), steel, bevel=0.03)
    box((1.3, 0.11, 0.11), (0, 0.0, H0 + hi - 0.02), steel, bevel=0.025)                    # 가운데 레일
    # 수레 + 팔 + 집게
    box((0.3, 0.24, 0.13), (-0.05, 0, H0 + hi - 0.14), P('graphite', coat=0.6), bevel=0.03)
    capsule((-0.05, 0, H0 + hi - 0.18), (-0.05, 0, H0 + 0.93), 0.05, CHROME())
    for sx in (-1, 1):
        capsule((-0.05 + sx * 0.05, 0, H0 + 0.93), (-0.05 + sx * 0.2, 0, H0 + 0.78), 0.032, CHROME())
    # 상자 더미: 아래 둘 + 집게에 물린 하나
    cr = P('wood', coat=0.35, rough=0.55)
    band = P('iron', coat=0.4)
    for x in (-0.30, 0.22):
        box((0.46, 0.5, 0.44), (x, -0.02, H0 + 0.22), cr, bevel=0.04)
        box((0.48, 0.1, 0.46), (x, -0.02, H0 + 0.22), band, bevel=0.02)
    box((0.44, 0.46, 0.40), (-0.05, -0.02, H0 + 0.64), cr, bevel=0.04, rot=(0, 0, rad(4)))
    box((0.46, 0.1, 0.42), (-0.05, -0.02, H0 + 0.64), band, bevel=0.02, rot=(0, 0, rad(4)))
    anchor('fab', 'shelf', project_later((-0.05, -0.25, H0 + 0.84)))


def mir():
    """집광 거울 — 짧은 받침 위에 크게 기운 은빛 원판 + 금빛 테. 격자 없음(파란 격자의 태양 패널과 다르게)."""
    foot_round(0.64)
    cyl(0.22, 0.14, (0, 0.04, H0 + 0.07), P('slate', coat=0.6), bevel=0.03, verts=32)
    capsule((0, 0.04, H0 + 0.1), (0, 0.04, H0 + 0.62), 0.085, CHROME())
    d = group("mird", rot=(rad(54), 0, rad(-14)), loc=(0, 0.06, H0 + 0.98))
    silver = mat('mirsil', (0.50, 0.58, 0.72), rough=0.22, metal=0.85, coat=0.9)
    cyl(0.70, 0.05, (0, 0, 0), silver, bevel=0.012, verts=72, parent=d)
    torus(0.71, 0.075, (0, 0, 0), GOLD(), parent=d)
    cyl(0.40, 0.012, (0, 0, 0.03), mat('mirsil2', (0.72, 0.80, 0.92), rough=0.12, metal=0.7, coat=0.9), bevel=0.0, verts=56, parent=d)     # 안쪽 밝은 면 — 은빛 층이 보이게(격자 아님)
    sph(0.10, (0, 0, 0.04), GOLD(), scale=(1, 1, 0.55), parent=d, seg=20)
    cyl(0.5, 0.05, (0, 0, -0.05), P('slate', coat=0.5), bevel=0.01, verts=48, parent=d)
    cyl(0.1, 0.12, (0, 0, -0.1), CHROME(), bevel=0.01, verts=24, parent=d)
    # 받침 위 뒤쪽 버팀대
    capsule((0, 0.04, H0 + 0.6), (0, 0.18, H0 + 0.86), 0.04, CHROME())
    anchor('mir', 'face', project_later((0, 0.06, H0 + 0.98)))


def bea():
    """착륙 신호등 — 낮은 육각 받침 · 붉고 흰 줄무늬 돛대 · 앞 호에 초록 안내등 셋 · 꼭대기 작은 접시와 청록 빛."""
    foot_round(0.80)
    cyl(0.68, 0.12, (0, 0, H0 + 0.06), P('slate', coat=0.6), bevel=0.03, verts=6)
    cyl(0.58, 0.04, (0, 0, H0 + 0.14), P('ivory', coat=0.9), bevel=0.01, verts=6)
    cyl(0.17, 0.10, (0, 0, H0 + 0.18), P('graphite', coat=0.6), bevel=0.02, verts=24)
    n = 4
    seg = 0.27
    for i in range(n):
        z0 = H0 + 0.22 + i * seg
        cyl(0.125, seg, (0, 0, z0 + seg / 2), P('tomato' if i % 2 == 0 else 'white', coat=0.9), bevel=0.012, verts=28)
    ztop = H0 + 0.22 + n * seg
    cyl(0.16, 0.08, (0, 0, ztop + 0.04), P('graphite', coat=0.6), bevel=0.015, verts=24)
    capsule((0, 0, ztop + 0.06), (0, 0, ztop + 0.30), 0.035, CHROME())
    # 접시: 앞(-y)·위를 향해 기운 작은 접시 + 청록 안쪽 + 급전 뿔 끝의 청록 빛
    d = group("beadish", rot=(rad(38), 0, 0), loc=(0, 0.02, ztop + 0.36))
    cone(0.05, 0.34, 0.13, (0, 0, 0), P('white', coat=0.95), parent=d)
    cyl(0.30, 0.025, (0, 0, 0.06), mat('beatl', (0.02, 0.80, 0.74), rough=0.3, coat=0.8, emit=(0.02, 0.8, 0.74), estr=0.9), bevel=0.0, verts=40, parent=d)
    torus(0.34, 0.03, (0, 0, 0.065), P('white', coat=0.95), parent=d)
    capsule((0, 0, 0.06), (0, 0, 0.28), 0.022, CHROME(), parent=d)
    sph(0.09, (0, 0, 0.30), glow('beaglow', (0.10, 0.95, 0.88), 4.0), parent=d, seg=20)
    # 초록 안내등 셋(앞 호) — 세기를 낮춰 흰색으로 날아가지 않게
    for a, r in ((205, 0.52), (270, 0.50), (335, 0.52)):
        x, y = r * math.cos(rad(a)), r * math.sin(rad(a))
        cyl(0.06, 0.12, (x, y, H0 + 0.20), P('graphite', coat=0.6), bevel=0.01, verts=16)
        sph(0.13, (x, y, H0 + 0.35), glow('bealamp', (0.10, 0.85, 0.22), 1.1), seg=20)


def _arch(R, L, sz, m, y):
    """반원통을 위로 늘린 아치(sz 배) — 낮은 격납고가 정면에서 아치 문으로 읽히게."""
    o = half_barrel(R, L, 0.0, m)
    o.scale = (1, 1, sz)
    o.location = (0, y, H0)
    return o


def gar():
    """탐사차고 — 낮은 반원통 격납고(흰 몸통 · 주황 띠), 어두운 출입구와 그 앞으로 코를 내민 작은 탐사차(바퀴 둘 보임)."""
    foot_box(1.5, 1.46)
    L = 0.64
    sz = 1.5
    _arch(0.70, L, sz, P('white', coat=0.95), 0.0)
    _arch(0.725, 0.16, sz, P('orange', coat=0.9), 0.10)      # 지붕 띠
    f = -L / 2
    _arch(0.55, 0.03, sz, P('orange', coat=0.9), f - 0.005)   # 문 테두리
    _arch(0.45, 0.03, sz, DARK(), f - 0.03)                   # 어두운 문
    # 탐사차 코: 문 앞으로 내민 몸통 + 바퀴 둘 + 전조등 둘
    cream = P('cream', coat=0.9)
    yc = f - 0.17
    box((0.50, 0.42, 0.22), (0, yc, H0 + 0.26), cream, bevel=0.06)
    box((0.40, 0.28, 0.07), (0, yc + 0.02, H0 + 0.40), P('graphite', coat=0.6), bevel=0.02)
    box((0.34, 0.04, 0.12), (0, yc - 0.21, H0 + 0.29), DARK(), bevel=0.012)
    for sx in (-1, 1):
        cyl(0.16, 0.13, (sx * 0.30, yc, H0 + 0.16), RUBBER(), rot=(0, rad(90), 0), bevel=0.02, verts=28)
        cyl(0.08, 0.145, (sx * 0.30, yc, H0 + 0.16), P('mustard', coat=0.9), rot=(0, rad(90), 0), bevel=0.01, verts=20)
        sph(0.055, (sx * 0.12, yc - 0.215, H0 + 0.30), glow('garlamp', (1.0, 0.92, 0.45), 4.0), scale=(1, 0.6, 1), seg=16)


# ════════════ 렌더 ════════════
_PROJ = []


def project_later(p):
    """장면이 다 서고 나서 칸 비율 좌표로 바꾼다 — 자리표만 돌려주고 나중에 치환."""
    _PROJ.append(p)
    return len(_PROJ) - 1


TOYS = {
    'hub': (hub, True), 'sol': (sol, False), 'bat': (bat, False), 'rtg': (rtg, False), 'hab': (hab, False),
    'drill': (drill, False), 'tank': (tank, False), 'elec': (elec, False), 'smelt': (smelt, False),
    'gh': (gh, False), 'scaffold': (scaffold, False),
    'ground': (lambda: tile_ground(1), False), 'ground2': (lambda: tile_ground(2), False),
    'ground3': (lambda: tile_ground(3), False), 'rock': (tile_rock, False), 'rock2': (tile_rock2, False),
    # 놀이 3종 새 칸(OUTPOST_PLAY.md §4.4) + 첫 조각이 비워 둔 예약칸 중 놀이가 쓰는 둘(rover 정면 · bcn 충전 패드)
    'podS': (podS, False), 'podBent': (podBent, False), 'podOpen': (podOpen, False), 'padS': (padS, True),
    'crAly': (crAly, False), 'crPrp': (crPrp, False), 'crWet': (crWet, False),
    'gem': (gem, False), 'rvr_s': (rvr_s, False), 'rvr_p': (rvr_p, False),
    'smp_rock': (smp_rock, False), 'smp_ice': (smp_ice, False), 'smp_chip': (smp_chip, False),
    'rover': (rover, False), 'bcn': (bcn, False),
    'bea': (bea, False), 'gar': (gar, False),   # 넷째 조각(OUTPOST_YARD.md §6.5)
    'lab': (lab, False), 'fab': (fab, False), 'mir': (mir, False),   # 셋째 조각(OUTPOST_LAB.md) — 옛 모듈 틀(NEWCELLS 아님)
}
ORDER = ['hub', 'sol', 'bat', 'rtg', 'hab', 'drill', 'tank', 'elec', 'smelt', 'gh', 'scaffold',
         'ground', 'ground2', 'ground3', 'rock', 'rock2',
         'podS', 'podBent', 'podOpen', 'padS', 'crAly', 'crPrp', 'crWet',
         'gem', 'rvr_s', 'rvr_p', 'smp_rock', 'smp_ice', 'smp_chip', 'rover', 'bcn', 'lab', 'fab', 'mir', 'bea', 'gar']
TERRAIN = ('ground', 'ground2', 'ground3', 'rock', 'rock2')


def main():
    names = [s for s in ONLY.split(',') if s] or ORDER
    out_anch = {}
    anch_path = os.path.join(OUT, "anchors.json")
    if os.path.exists(anch_path):
        try:
            out_anch = json.load(open(anch_path))
        except Exception:
            out_anch = {}
    for nm in names:
        fn, wide = TOYS[nm]
        sc = studio(wide, TILTS.get(nm, SIDE_TILT if nm in SIDE else None))
        del _PROJ[:]
        fn()
        cam = sc.camera
        if nm not in TERRAIN:
            isnew = nm in NEWCELLS or nm == 'padS'
            S, fr = fit_camera(sc, wide, 3.2 if wide else (1.0 if isnew else 1.6), 4.2 if wide else (3.2 if isnew else 2.1),
                               fit=NEWFIT if isnew else None)
            bpy.context.view_layer.update()          # 카메라를 옮겼으니 행렬을 새로 — 기준점 투영이 어긋나지 않게
            print("FIT", nm, "ortho %.3f" % S, "fill w/h %.2f/%.2f" % fr, flush=True)
        if nm in _ANCH:
            res = {}
            for k, idx in _ANCH[nm].items():
                co = world_to_camera_view(sc, cam, Vector(_PROJ[idx]))
                res[k] = [round(co.x, 4), round(1.0 - co.y, 4)]
            out_anch[nm] = res
        sc.render.filepath = os.path.join(OUT, nm + ".png")
        gls = bpy.data.collections['GLS']
        vl = bpy.context.view_layer
        if len(gls.all_objects):
            vl.layer_collection.children['GLS'].exclude = True
            bpy.ops.render.render(write_still=True)
            vl.layer_collection.children['GLS'].exclude = False
            vl.layer_collection.children['TOY'].exclude = True
            sc.render.use_freestyle = False
            bpy.data.objects['SHADOW'].hide_render = True
            sc.render.filepath = os.path.join(OUT, nm + "_glass.png")
            bpy.ops.render.render(write_still=True)
        else:
            bpy.ops.render.render(write_still=True)
        print("RENDERED", nm, flush=True)
    json.dump(out_anch, open(anch_path, "w"), indent=1)


main()
