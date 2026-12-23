# -*- coding: utf-8 -*-
"""팀 뽑기 — 가챠 기계 한 벌 (2026-12-23 그래픽 대개편).

운영자: "가챠뽑기 그래픽을 대폭 개선, 조금 더 리얼하게 가챠를 뽑는 느낌, 세련되면서도 친근하게".
캔버스 도형으로 그리던 기계·캡슐·두루마리를 전부 이 장면에서 구운 그림으로 바꾼다. 겹쳐 그리는 층마다 따로 굽는다.

  body    기계 몸통(돔 뒤쪽 테 · 입구 뒤쪽 테 포함, 손잡이·문·유리 빼고)
  front   돔 유리의 반사 + 앞쪽 크롬 테 + 입구 앞쪽 테 — 캡슐 '위'에 덮는 층
  lid     뚜껑 + 모터(열고 닫힌다 — 교반기와 한 덩어리로 들린다)
  knob    모터 위에서 도는 노란 바퀴 6장(홈 8개라 45도면 한 바퀴)
  stir    교반기 축 + 허브
  leg     교반기 다리 하나를 7.5도씩 돌린 48장 — 세 다리를 따로 그려 캡슐과 앞뒤로 겹친다
  dial    손잡이 24장(7.5도씩, 막대가 대칭이라 180도면 한 바퀴)
  flap    배출구 투명 문 5장(닫힘 → 활짝)
  caps    돔 안의 캡슐 6색 × 16각도(빛은 고정, 캡슐만 돈다)
  hero    무대로 튀어나온 큰 캡슐 — 윗뚜껑 6색 + 투명 아랫도리 + 돌돌 만 쪽지
  scroll  이름 두루마리(3조각으로 잘라 가운데를 늘인다)
  bg      가챠 가게 배경(초점 밖)

실행(한 번에 하나만 — GPU 잠금):
  bash scripts/mystery/case01/gpu_lock.sh C:/tools/blender-4.2.5-windows-x64/blender.exe -b -P scripts/blender/team_gacha.py -- body,front
  TG_SAMPLES=24 TG_PPU=120 … 로 시안 확인
출력: scripts/og-assets/team_gacha/*.png + meta.json → python scripts/build_team_gacha.py
      → public/assets/team/*.webp + 게임 HTML 의 /*tg:meta*/ 울타리
"""
import bpy
import bmesh
import json
import math
import os
import sys
import time
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

T0 = time.time()
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("TG_OUT") or os.path.join(HERE, "..", "og-assets", "team_gacha")
os.makedirs(OUT, exist_ok=True)
SAMPLES = int(os.environ.get("TG_SAMPLES", "128"))
PPU = int(os.environ.get("TG_PPU", "250"))      # 기계 1단위 = 몇 px
SCALE = PPU / 250.0
TILT = math.radians(5)                          # 아주 살짝 내려다본다

# ── 기계 치수(단위) ──
DOME_R, DOME_Z = 1.22, 3.08
RIM_Z = 2.16                                    # 캡슐이 얹히는 바닥 = 크롬 테 윗면
DIAL_Z, DIAL_R = 1.435, 0.435
OUT_Z, OUT_W, OUT_H = 0.545, 1.06, 0.56
FRONT = -0.93                                   # 몸통 앞면 y
LID_A = .56                                     # 입구가 열린 각도(꼭대기에서) — 교반기 다리가 드나들 만큼 넓다
MOUTH_R, MOUTH_Z = DOME_R * math.sin(LID_A), DOME_Z + DOME_R * math.cos(LID_A)
HUB_Z, TIP_Z, TIP_R = 3.36, 2.37, .545          # 교반기: 허브 높이 · 다리 끝 높이 · 다리 끝 반지름

CAP_COLS = [(.80, .055, .045), (.94, .27, .02), (.96, .58, .02), (.04, .50, .22), (.02, .32, .78), (.87, .15, .40)]
FONT = 'Pretendard-ExtraBold.otf'
_M = {}


# ════════════ 장면 ════════════
def env_image():
    """스튜디오 조명판 — 모든 층이 같은 빛을 받는다(따로 구워도 한 물건으로 보이게)."""
    W, H = 1024, 512
    u, v = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H)
    phi, th = -(u - .5) * 2 * np.pi, (v - .5) * np.pi
    d = np.stack([np.cos(th) * np.cos(phi), np.cos(th) * np.sin(phi), np.sin(th)], -1)
    up = np.clip(d[..., 2] * .5 + .5, 0, 1)[..., None]
    img = np.array([.40, .43, .44]) * (1 - up) + np.array([.60, .66, .70]) * up

    def box(c, a, b, col, soft=.04):
        c = np.array(c, float); c /= np.linalg.norm(c)
        r = np.cross(c, [0, 0, 1.0]); r /= np.linalg.norm(r)
        t = np.cross(r, c)
        k = d @ c
        x, y = (d @ r) / np.maximum(k, 1e-4), (d @ t) / np.maximum(k, 1e-4)
        m = np.clip((a - np.abs(x)) / soft, 0, 1) * np.clip((b - np.abs(y)) / soft, 0, 1) * (k > .05)
        m = m * m * (3 - 2 * m)
        return m[..., None] * np.array(col)
    img = img + box((-.62, -.72, .62), .40, .52, (10.5, 9.9, 9.0))         # 큰 창(왼쪽 위)
    img = img + box((.95, -.42, .16), .10, .75, (4.2, 4.7, 5.2))           # 오른쪽 세로 띠
    img = img + box((.35, .80, .62), .55, .35, (3.6, 3.8, 4.0))            # 뒤쪽 테두리 빛
    img = img + box((-.9, .35, .1), .12, .7, (2.4, 2.2, 2.0))
    px = np.ones((H, W, 4), np.float32); px[..., :3] = img
    im = bpy.data.images.new("env", W, H, float_buffer=True)
    im.pixels.foreach_set(px.ravel())
    im.update()
    return im


def scene(w, h, ortho=None, tilt=TILT, target=(0, 0, 0), samples=None, sun=1.15):
    global _M
    _M = {}
    _TPL.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        sc.cycles.device = 'GPU'
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type = 'CUDA'
        pr.get_devices()
        for dv in pr.devices:
            dv.use = dv.type != 'CPU'
    except Exception:
        pass
    sc.cycles.samples = samples or SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.transparent_max_bounces = 24
    sc.render.film_transparent = True
    sc.cycles.film_transparent_glass = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.resolution_x, sc.render.resolution_y = int(w), int(h)
    wd = bpy.data.worlds.new("W")
    wd.use_nodes = True
    nt = wd.node_tree
    tx = nt.nodes.new('ShaderNodeTexEnvironment')
    tx.image = env_image()
    nt.links.new(tx.outputs[0], nt.nodes['Background'].inputs[0])
    nt.nodes['Background'].inputs[1].default_value = .50
    sc.world = wd
    if sun:
        bpy.ops.object.light_add(type='SUN')
        s = bpy.context.object
        s.data.energy = sun
        s.data.angle = math.radians(14)
        s.data.color = (1.0, .95, .88)
        s.rotation_mode = 'QUATERNION'
        s.rotation_quaternion = Vector((.45, .72, -.80)).to_track_quat('-Z', 'Y')
    if ortho:
        t = Vector(target)
        bpy.ops.object.camera_add(location=t + Vector((0, -40 * math.cos(tilt), 40 * math.sin(tilt))))
        cam = bpy.context.object
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = ortho
        cam.data.clip_end = 200
        cam.rotation_mode = 'QUATERNION'
        cam.rotation_quaternion = (t - cam.location).to_track_quat('-Z', 'Y')
        sc.camera = cam
    return sc


def shoot(sc, name):
    sc.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED", name, "%.1fs" % (time.time() - T0), flush=True)


# ════════════ 재질 ════════════
def mat(name, color, rough=.25, metal=0., coat=.6, trans=0., sss=0.):
    if name in _M:
        return _M[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = .05
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (.12, .08, .06)
    if trans:
        b.inputs["Transmission Weight"].default_value = trans
    _M[name] = m
    return m


def clear(name, tint=(1, 1, 1), body=.12, edge=.55, rough=.04, ior=1.46):
    """얇은 투명 플라스틱 — 유리 굴절 대신 '비침 + 가장자리로 갈수록 진한 반사'. 뒤 그림이 비쳐야 해서 알파가 필요하다."""
    if name in _M:
        return _M[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    df = nt.nodes.new('ShaderNodeBsdfDiffuse'); df.inputs[0].default_value = (*tint, 1)
    gl = nt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = rough
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .5
    pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 2.6
    mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY_ADD'; mu.inputs[1].default_value = edge; mu.inputs[2].default_value = body
    a = nt.nodes.new('ShaderNodeMixShader')
    fr = nt.nodes.new('ShaderNodeFresnel'); fr.inputs[0].default_value = ior
    b = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lw.outputs['Facing'], pw.inputs[0]); nt.links.new(pw.outputs[0], mu.inputs[0])
    nt.links.new(mu.outputs[0], a.inputs[0]); nt.links.new(tr.outputs[0], a.inputs[1]); nt.links.new(df.outputs[0], a.inputs[2])
    nt.links.new(fr.outputs[0], b.inputs[0]); nt.links.new(a.outputs[0], b.inputs[1]); nt.links.new(gl.outputs[0], b.inputs[2])
    nt.links.new(b.outputs[0], o.inputs[0])
    _M[name] = m
    return m


RED = lambda: mat('red', (.74, .035, .030), rough=.22, coat=.9)
RED2 = lambda: mat('red2', (.56, .02, .022), rough=.3, coat=.6)
CREAM = lambda: mat('cream', (.90, .80, .62), rough=.32, coat=.4)
YEL = lambda: mat('yel', (.96, .50, .02), rough=.24, coat=.8)
CHROME = lambda: mat('chrome', (.86, .88, .90), rough=.10, metal=1., coat=0)
STEEL = lambda: mat('steel', (.62, .65, .68), rough=.28, metal=1., coat=0)
DARK = lambda: mat('dark', (.045, .012, .014), rough=.55, coat=0)
RUB = lambda: mat('rub', (.03, .035, .04), rough=.6, coat=0)


# ════════════ 도형 ════════════
def fin(o, m, bevel=0., seg=4, smooth=True):
    if m:
        o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new("b", 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(40)
        b.harden_normals = False
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
        try:
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
            o.select_set(False)
        except Exception:
            pass
    return o


def new_mesh(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return o


def rr_pts(w, h, r, n=10):
    r = min(r, w / 2 - 1e-3, h / 2 - 1e-3)
    out = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return out


def plate(w, h, r, depth, loc, m, bevel=.02, seg=4):
    """둥근 네모 판(앞면이 -y). loc = 앞면 한가운데."""
    pts = rr_pts(w, h, r); n = len(pts); x, y, z = loc
    vs = [(x + a, y, z + b) for a, b in pts] + [(x + a, y + depth, z + b) for a, b in pts]
    fs = [list(range(n))[::-1], list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    o = new_mesh('plate', vs, fs)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    return fin(o, m, bevel, seg)


def sph(r, loc, m, scale=(1, 1, 1), seg=64):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=seg, ring_count=seg // 2)
    o = bpy.context.object; o.scale = scale
    return fin(o, m)


def cyl(r, d, loc, m, rot=(0, 0, 0), bevel=.02, verts=96, seg=4):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, location=loc, rotation=rot, vertices=verts)
    return fin(bpy.context.object, m, bevel, seg)


def tor(R, r, loc, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=loc, rotation=rot, major_segments=128, minor_segments=28)
    return fin(bpy.context.object, m)


def lathe(prof, m, z0=0., steps=128, half=None):
    """(반지름, 높이) 목록을 z축으로 돌린다. half='front' 면 y<0 쪽만, 'back' 이면 y>0 쪽만."""
    vs, fs = [], []
    a0, a1 = (math.pi, 2 * math.pi) if half == 'front' else (0, math.pi) if half == 'back' else (0, 2 * math.pi)
    full = half is None
    n = steps if full else steps // 2 + 1
    for i in range(n):
        a = a0 + (a1 - a0) * i / (steps if full else steps // 2)
        for r, z in prof:
            vs.append((r * math.cos(a), r * math.sin(a), z0 + z))
    k = len(prof)
    for i in range(n if full else n - 1):
        j = (i + 1) % n
        for q in range(k - 1):
            fs.append([i * k + q, j * k + q, j * k + q + 1, i * k + q + 1])
    o = new_mesh('lathe', vs, fs)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    return fin(o, m)


def cut(o, cutter):
    b = o.modifiers.new("cut", 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = cutter; b.solver = 'EXACT'
    cutter.hide_render = True


def star(r1, r2, depth, loc, m, n=5, rot=0., bevel=.012):
    pts = [((r1 if i % 2 == 0 else r2) * math.sin(math.pi * i / n + rot), (r1 if i % 2 == 0 else r2) * math.cos(math.pi * i / n + rot)) for i in range(2 * n)]
    x, y, z = loc; k = len(pts)
    vs = [(x + a, y, z + b) for a, b in pts] + [(x + a, y + depth, z + b) for a, b in pts]
    fs = [list(range(k)), list(range(k, 2 * k))[::-1]] + [[i, n2, k + n2, k + i] for i in range(k) for n2 in [(i + 1) % k]]
    o = new_mesh('star', vs, fs)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    return fin(o, m, bevel, 3)


_TPL = {}


def stamp(key, build, M):
    """같은 물건은 한 번만 만들고 복제한다(칸마다 새로 만들면 장면 갱신이 제곱으로 늘어 몇 분씩 걸린다)."""
    if key not in _TPL:
        objs = build()
        _TPL[key] = [(o, o.matrix_basis.copy()) for o in objs]
        for o in objs:
            o.hide_render = True
    for o, B in _TPL[key]:
        c = o.copy()
        c.hide_render = False
        bpy.context.collection.objects.link(c)
        c.matrix_basis = M @ B


# ════════════ 기계 ════════════
RIM_R = math.sqrt(DOME_R ** 2 - (DOME_Z - RIM_Z) ** 2)
COLLAR = [(RIM_R - .10, -.02), (RIM_R - .06, .035), (RIM_R + .02, .06), (RIM_R + .10, .045), (RIM_R + .155, -.02), (RIM_R + .16, -.075), (RIM_R + .10, -.10)]
FLANGE = [(RIM_R + .10, -.09), (RIM_R + .23, -.10), (RIM_R + .285, -.15), (RIM_R + .29, -.24)]


MOUTH = [(MOUTH_R + .034 * math.cos(math.tau * i / 20), .034 * math.sin(math.tau * i / 20)) for i in range(21)]


def body():
    # 몸통: 아래로 살짝 퍼지는 둥근 상자
    zb, zt, wb, wt, dp = .20, 2.07, 1.20, 1.06, .93
    vs = [(s * w, y, z) for z, w in ((zb, wb), (zt, wt)) for s, y in ((-1, -dp), (1, -dp), (1, dp), (-1, dp))]
    fs = [[0, 3, 2, 1], [4, 5, 6, 7]] + [[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] for i in range(4)]
    shell = fin(new_mesh('shell', vs, fs), RED(), .20, 10)
    # 받침
    plate(2.62, .26, .10, 2.04, (0, -1.02, .14), CREAM(), .05, 5)
    f = bpy.data.fonts.load(os.path.join(HERE, "..", "og-fonts", FONT))
    bpy.ops.object.text_add(location=(0, -1.025, .135), rotation=(math.pi / 2, 0, 0))
    t = bpy.context.object
    t.data.body, t.data.font, t.data.size = "LUCKY PLEASE", f, .155
    t.data.align_x, t.data.align_y = 'CENTER', 'CENTER'
    t.data.space_character, t.data.extrude, t.data.bevel_depth = 1.12, .008, .004
    t.data.materials.append(RED())
    for x in (-.95, .95):
        cyl(.17, .10, (x, -.7, .02), RUB(), bevel=.03)
    # 앞판
    face = plate(1.78, 1.68, .20, .10, (0, FRONT - .035, 1.12), CREAM(), .03, 5)
    # 앞판 가장자리 홈(빨간 줄)
    trim = plate(1.88, 1.78, .24, .06, (0, FRONT - .012, 1.12), RED2(), .02, 4)
    # 배출구 — 진짜로 파낸다
    cu = plate(OUT_W, OUT_H, .13, 1.5, (0, FRONT - .4, OUT_Z), None, 0)
    for o in (shell, face, trim):
        cut(o, cu)
    # 안쪽 벽(어두운 통) — 앞이 열린 상자
    w, h, y0, y1 = OUT_W / 2 + .01, OUT_H / 2 + .01, FRONT - .03, FRONT + .62
    z = OUT_Z
    vs = [(-w, y0, z - h), (w, y0, z - h), (w, y0, z + h), (-w, y0, z + h), (-w, y1, z - h + .16), (w, y1, z - h + .16), (w, y1, z + h), (-w, y1, z + h)]
    fin(new_mesh('bin', vs, [[4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]), mat('bin', (.20, .022, .022), rough=.4, coat=.3), smooth=False)
    # 배출구 크롬 틀
    fr = plate(OUT_W + .13, OUT_H + .13, .19, .09, (0, FRONT - .085, OUT_Z), CHROME(), .032, 5)
    cu2 = plate(OUT_W - .01, OUT_H - .01, .125, 1.2, (0, FRONT - .5, OUT_Z), None, 0)
    cut(fr, cu2)
    # 받침턱(캡슐이 굴러 나와 앉는 자리)
    plate(OUT_W + .05, .075, .035, .22, (0, FRONT - .21, OUT_Z - OUT_H / 2 - .005), CHROME(), .025, 4)
    # 손잡이 자리: 크롬 테 + 움푹한 판
    y = FRONT - .035
    cyl(DIAL_R + .075, .07, (0, y - .025, DIAL_Z), CHROME(), rot=(math.pi / 2, 0, 0), bevel=.03)
    cyl(DIAL_R + .02, .05, (0, y - .05, DIAL_Z), RED2(), rot=(math.pi / 2, 0, 0), bevel=.01)
    # 동전 투입구
    plate(.20, .40, .06, .06, (.695, y - .035, 1.42), CHROME(), .02, 4)
    plate(.042, .25, .015, .03, (.695, y - .042, 1.42), RUB(), .004, 2)
    # 별 배지
    cyl(.135, .04, (-.695, y - .015, 1.42), RED(), rot=(math.pi / 2, 0, 0), bevel=.014)
    star(.095, .043, .03, (-.695, y - .055, 1.42), YEL())
    # 나사 네 개
    for sx in (-1, 1):
        for z in (1.82, .42):
            cyl(.038, .03, (sx * .775, y - .012, z), STEEL(), rot=(math.pi / 2, 0, 0), bevel=.012, verts=32)
    # 목
    lathe(FLANGE, RED(), RIM_Z)
    lathe(COLLAR, CHROME(), RIM_Z)
    # 돔 바닥(캡슐이 얹히는 회전판)
    lathe([(0, -.045), (RIM_R - .02, .0)], mat('disc', (.72, .70, .66), rough=.3, metal=.4), RIM_Z)
    lathe(MOUTH, CHROME(), MOUTH_Z, half='back')


def front():
    # 돔 앞 유리(앞 반구만 — 반사가 두 겹으로 겹치지 않게)
    a0 = math.asin((RIM_Z - DOME_Z) / DOME_R)
    prof = [(DOME_R * math.cos(a0 + (math.pi / 2 - LID_A - a0) * i / 60), DOME_R * math.sin(a0 + (math.pi / 2 - LID_A - a0) * i / 60)) for i in range(61)]
    lathe(prof, clear('glass', (.86, .97, 1.0), body=.012, edge=.60, rough=.015, ior=1.75), DOME_Z, half='front')
    # 앞쪽 크롬 테
    lathe(COLLAR, CHROME(), RIM_Z, half='front')
    lathe(FLANGE, RED(), RIM_Z, half='front')
    # 입구 앞쪽 테
    lathe(MOUTH, CHROME(), MOUTH_Z, half='front')


# ════════════ 뚜껑·모터·교반기 ════════════
LID_H = .20                                     # 뚜껑 두께
MOT_Z = MOUTH_Z + LID_H + .02                   # 모터 바닥
MOT_H = .235
KNOB_Z = MOT_Z + .04 + MOT_H + .055


def lid():
    r, z = MOUTH_R, MOUTH_Z
    lathe([(0, LID_H + .02), (r * .42, LID_H + .015), (r * .72, LID_H - .025), (r * .92, LID_H - .085), (r * 1.04, .075), (r * 1.075, .025), (r * 1.075, -.02), (r * 1.0, -.03)], RED(), z)
    tor(r * 1.065, .036, (0, 0, z + .005), CHROME())
    # 모터 — 받침 · 냉각 핀 · 윗판
    cyl(.285, .045, (0, 0, MOT_Z + .01), CHROME(), bevel=.014)
    cyl(.205, MOT_H, (0, 0, MOT_Z + .035 + MOT_H / 2), mat('mot', (.10, .30, .34), rough=.35, coat=.5), bevel=.01)
    for i in range(22):
        a = math.tau * i / 22
        o = plate(.020, MOT_H - .03, .008, .055, (0, 0, 0), mat('fin', (.16, .42, .46), rough=.35, coat=.5), .006, 2)
        o.matrix_world = Matrix.Translation((0, 0, MOT_Z + .035 + MOT_H / 2)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((0, -.250, 0))
    cyl(.262, .045, (0, 0, MOT_Z + .035 + MOT_H + .012), CREAM(), bevel=.016)
    # 앞 명판(노란 별) · 옆 단자함(불빛 자리)
    cyl(.088, .05, (0, -.245, MOT_Z + .035 + MOT_H * .5), CREAM(), rot=(math.pi / 2, 0, 0), bevel=.012, verts=48)
    star(.058, .026, .02, (0, -.276, MOT_Z + .035 + MOT_H * .5), YEL(), bevel=.006)
    plate(.13, .17, .03, .14, (.285, -.16, MOT_Z + .12), CREAM(), .016, 4)
    cyl(.026, .02, (.285, -.165, MOT_Z + .155), CHROME(), rot=(math.pi / 2, 0, 0), bevel=.004, verts=32)


def knob_build():
    objs = [cyl(.135, .085, (0, 0, 0), YEL(), bevel=.022), cyl(.045, .03, (0, 0, .05), RED(), bevel=.008, verts=32)]
    for i in range(8):
        a = math.tau * i / 8
        objs.append(cyl(.022, .074, (.128 * math.cos(a), .128 * math.sin(a), 0), mat('yel4', (.62, .28, .01), rough=.4), bevel=.006, verts=20))
    return objs


def stir():
    top = MOUTH_Z + .10
    cyl(.044, top - HUB_Z, (0, 0, (top + HUB_Z) / 2), CHROME(), bevel=.004, verts=48)
    cyl(.095, .15, (0, 0, HUB_Z), STEEL(), bevel=.03, verts=64)
    tor(.092, .018, (0, 0, HUB_Z + .02), YEL())
    sph(.070, (0, 0, HUB_Z - .085), CHROME(), seg=40)


LEG_CZ = 2.80                                   # 다리 칸의 가운데 높이


def leg_build():
    a, b = Vector((.055, 0, HUB_Z - .02 - LEG_CZ)), Vector((TIP_R, 0, TIP_Z - LEG_CZ))
    d = b - a
    q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    objs = []

    def along(o, u):
        o.matrix_world = Matrix.Translation(a + d * u) @ q @ o.matrix_world
        return o
    objs.append(along(cyl(.043, d.length * .80, (0, 0, 0), CHROME(), bevel=.010, verts=40), .40))
    objs.append(along(cyl(.060, .075, (0, 0, 0), YEL(), bevel=.014, verts=40), .69))
    # 고무 주걱 — 비스듬히 틀어 캡슐을 떠올린다
    pd = plate(.245, .40, .09, .066, (0, 0, 0), mat('padd', (.93, .92, .88), rough=.42, coat=.25), .026, 6)
    pd.matrix_world = Matrix.Rotation(math.radians(62), 4, "Z") @ Matrix.Translation((0, -.033, 0))
    objs.append(along(pd, .90))
    return objs


def leg_part(ang, off):
    stamp('leg', leg_build, Matrix.Translation(Vector(off)) @ Matrix.Rotation(ang, 4, 'Z'))


def dial_build():
    """돌아가는 손잡이 — 노란 원판 + 도톰한 막대."""
    objs = []
    d = cyl(DIAL_R - .015, .09, (0, 0, 0), YEL(), rot=(math.pi / 2, 0, 0), bevel=.03)
    objs.append(d)
    objs.append(cyl(DIAL_R * .80, .03, (0, -.05, 0), mat('yel2', (.97, .56, .05), rough=.3, coat=.5), rot=(math.pi / 2, 0, 0), bevel=.012))
    # 톱니 홈(돌아가는 게 눈에 보이게)
    for i in range(16):
        a = 2 * math.pi * i / 16
        objs.append(cyl(.022, .10, ((DIAL_R - .012) * math.cos(a), -.004, (DIAL_R - .012) * math.sin(a)), mat('yel3', (.86, .44, .02), rough=.35), rot=(math.pi / 2, 0, 0), bevel=.006, verts=20))
    objs.append(plate(DIAL_R * 1.62, .185, .092, .20, (0, -.245, 0), CREAM(), .05, 6))
    objs.append(plate(DIAL_R * 1.20, .05, .025, .02, (0, -.256, 0), RED(), .008, 3))
    return objs


def dial_parts(rot, off):
    stamp('dial', dial_build, Matrix.Translation(Vector(off)) @ Matrix.Rotation(rot, 4, 'Y'))


def flap_build():
    w, h = OUT_W - .05, OUT_H - .05
    return [plate(w, h, .10, .022, (0, 0, -h / 2), clear('flap', (.90, .96, 1.0), body=.20, edge=.10, rough=.08, ior=1.3), .008, 3),
            plate(w * .40, .035, .017, .02, (0, -.012, -h * .80), mat('w', (.95, .95, .93), rough=.4), .008, 3)]


def flap_part(ang, off):
    """투명 문 — 위쪽 경첩으로 바깥으로 열린다."""
    stamp('flap', flap_build, Matrix.Translation(Vector(off)) @ Matrix.Rotation(-ang, 4, 'X'))


# ════════════ 캡슐 ════════════
def hemi(r, top, m, thick=.035, lip=True):
    k, n = (1 if top else -1), 40
    pr = [(r * math.sin(math.pi / 2 * i / n), k * r * math.cos(math.pi / 2 * i / n)) for i in range(n + 1)]
    if top:
        pr = pr + [(r + .018, .0), (r + .018, -.055), (r - thick, -.055)]
        pr = pr + [((r - thick) * math.sin(math.pi / 2 * i / n), (r - thick) * math.cos(math.pi / 2 * i / n)) for i in range(n, -1, -1)]
    return lathe(pr, m, 0, steps=96)


def paper_roll(length=1.02, r=.27):
    """돌돌 만 쪽지 + 빨간 리본. x축 방향."""
    o1 = cyl(r, length, (0, 0, 0), mat('paper', (.97, .92, .80), rough=.75, coat=0), rot=(0, math.pi / 2, 0), bevel=.012)
    o2 = cyl(r + .012, length * .17, (0, 0, 0), mat('rib', (.86, .07, .07), rough=.4, coat=.2), rot=(0, math.pi / 2, 0), bevel=.008)
    o3 = [tor(r * k, .010, (sx * length / 2, 0, 0), mat('spir', (.74, .66, .50), rough=.8, coat=0), rot=(0, math.pi / 2, 0)) for k in (.30, .55, .78) for sx in (-1, 1)]
    return [o1, o2] + o3


def capsule(col_i, M, r=1., parts='tbp'):
    if 't' in parts:
        stamp('t%d' % col_i, lambda: [hemi(r, True, mat('cap%d' % col_i, CAP_COLS[col_i], rough=.2, coat=.9))], M)
    if 'b' in parts:
        stamp('b', lambda: [hemi(r * .985, False, clear('capb', (.93, .98, 1.0), body=.16, edge=.62, rough=.05))], M)
    if 'p' in parts:
        stamp('p', paper_roll, M @ Matrix.Translation((0, 0, -.30)) @ Matrix.Rotation(.12, 4, 'Y') @ Matrix.Rotation(.25, 4, 'Z'))


# ════════════ 굽기 ════════════
META_F = os.path.join(OUT, "meta.json")


def save_meta(**kw):
    m = {}
    if os.path.exists(META_F):
        m = json.load(open(META_F, encoding='utf8'))
    m.update(kw)
    json.dump(m, open(META_F, 'w', encoding='utf8'), indent=1)


MW, MH, MC = 3.2, 5.0, 2.32      # 기계 장면의 폭·높이(단위)와 화면 가운데 높이


def machine_scene():
    # ortho_scale 은 긴 변 기준
    return scene(MW * PPU, MH * PPU, ortho=max(MW, MH), target=(0, 0, MC))


def r_body():
    sc = machine_scene()
    body()
    cam = sc.camera
    bpy.context.view_layer.update()

    def px(p):
        c = world_to_camera_view(sc, cam, Vector(p))
        return [round(c.x * MW * PPU, 2), round((1 - c.y) * MH * PPU, 2)]
    y = FRONT - .035
    save_meta(ppu=PPU, size=[int(MW * PPU), int(MH * PPU)], dome=px((0, 0, DOME_Z)) + [round(DOME_R * PPU, 2)],
              rim=px((0, 0, RIM_Z)) + [round(RIM_R * PPU, 2)], rimFront=px((0, -RIM_R - .02, RIM_Z + .05))[1],
              dial=px((0, y - .06, DIAL_Z)) + [round(DIAL_R * PPU, 2)],
              out=px((0, FRONT - .03, OUT_Z)) + [round(OUT_W * PPU, 2), round(OUT_H * PPU, 2)],
              hinge=px((0, FRONT - .10, OUT_Z + OUT_H / 2 - .02)), lip=px((0, FRONT - .16, OUT_Z - OUT_H / 2 + .04))[1],
              coin=px((.695, y - .04, 1.42)), foot=px((0, -.9, 0))[1], top=px((0, 0, KNOB_Z + .06))[1],
              mouth=px((0, 0, MOUTH_Z)) + [round(MOUTH_R * PPU, 2)], led=px((.285, -.175, MOT_Z + .155)), knob=px((0, 0, KNOB_Z)),
              hub=px((0, 0, HUB_Z)), tip=[round(TIP_R * PPU, 2), px((0, 0, TIP_Z))[1]], legC=px((0, 0, LEG_CZ)))
    shoot(sc, 'body')


def r_front():
    sc = machine_scene()
    front()
    shoot(sc, 'front')


def r_lid():
    sc = machine_scene()
    lid()
    shoot(sc, 'lid')


def r_stir():
    sc = machine_scene()
    stir()
    shoot(sc, 'stir')


def grid(cols, rows, cell_u, ppu, tilt, fn, name, samples=None):
    """칸마다 하나씩 놓고 한 장으로 굽는다. cell_u = 칸 크기(단위)."""
    w, h = cols * cell_u, rows * cell_u
    sc = scene(w * ppu, h * ppu, ortho=max(w, h), tilt=tilt, samples=samples)
    # 화면에서의 칸 간격이 정확히 cell_u 가 되도록 기울기를 보정(직교 카메라)
    for r in range(rows):
        for c in range(cols):
            x = (c + .5) * cell_u - w / 2
            v = h / 2 - (r + .5) * cell_u
            fn(r * cols + c, (x, v * math.sin(tilt) * -1, v * math.cos(tilt)))
    shoot(sc, name)


DIAL_N, DIAL_COLS, DIAL_U = 24, 6, 1.06
FLAP_A = [0, 16, 34, 52, 68]
FLAP_U = 1.30


def r_dial():
    grid(DIAL_COLS, DIAL_N // DIAL_COLS, DIAL_U, PPU, TILT, lambda i, off: dial_parts(math.pi * i / DIAL_N, off), 'dial')
    save_meta(dialN=DIAL_N, dialCols=DIAL_COLS, dialCell=round(DIAL_U * PPU, 2))


def r_flap():
    grid(len(FLAP_A), 1, FLAP_U, PPU, TILT, lambda i, off: flap_part(math.radians(FLAP_A[i]), (off[0], off[1], off[2] + .45)), 'flap')
    save_meta(flapN=len(FLAP_A), flapCell=round(FLAP_U * PPU, 2), flapHinge=round((FLAP_U / 2 - .45) * PPU, 2))


KNOB_N, KNOB_U = 6, .40
LEG_N, LEG_COLS, LEG_U, LEG_PPU = 48, 8, 1.36, 180 / 250


def r_knob():
    grid(KNOB_N, 1, KNOB_U, PPU, TILT, lambda i, off: stamp('knob', knob_build, Matrix.Translation(Vector(off)) @ Matrix.Rotation(math.tau / 8 * i / KNOB_N, 4, 'Z')), 'knob')
    save_meta(knobN=KNOB_N, knobCell=round(KNOB_U * PPU, 2))


def r_leg():
    grid(LEG_COLS, LEG_N // LEG_COLS, LEG_U, PPU * LEG_PPU, TILT, lambda i, off: leg_part(math.tau * i / LEG_N, off), 'leg', samples=max(48, SAMPLES // 2))
    save_meta(legN=LEG_N, legCols=LEG_COLS, legCell=round(LEG_U * PPU * LEG_PPU, 2), legU=round(LEG_U * PPU, 2))


CAPS_A, CAPS_U = 16, 2.16


def r_caps():
    cell = 148 * SCALE

    def one(i, off):
        c, a = divmod(i, CAPS_A)
        M = Matrix.Translation(Vector(off)) @ Matrix.Rotation(2 * math.pi * a / CAPS_A, 4, 'Y') @ Matrix.Rotation(math.radians(24), 4, 'X') @ Matrix.Rotation(.6 * c, 4, 'Z')
        capsule(c, M)
    grid(CAPS_A, len(CAP_COLS), CAPS_U, cell / CAPS_U, 0., one, 'caps', samples=max(48, SAMPLES // 2))
    save_meta(capsA=CAPS_A, capsC=len(CAP_COLS), capsCell=round(cell), capsR=round(cell / CAPS_U, 2))


HERO_U = 2.24


def r_hero():
    cell = 360 * SCALE

    def one(i, off):
        M = Matrix.Translation(Vector(off)) @ Matrix.Rotation(math.radians(14), 4, 'X')
        if i < 6:
            capsule(i, M, parts='t')
        elif i == 6:
            capsule(0, M, parts='b')
        else:
            capsule(0, M, parts='p')
    grid(4, 2, HERO_U, cell / HERO_U, 0., one, 'hero')
    save_meta(heroCell=round(cell), heroR=round(cell / HERO_U, 2))


SCROLL_W, SCROLL_H = 4.6, 1.55


def r_scroll():
    ppu = 210 * SCALE
    sc = scene(SCROLL_W * ppu, SCROLL_H * ppu, ortho=max(SCROLL_W, SCROLL_H), tilt=math.radians(11), sun=1.2)
    pm = mat('paper', (.98, .935, .82), rough=.7, coat=0)
    h, r = 1.12, .155
    half = SCROLL_W / 2 - .30
    # 종이 + 양 끝이 앞으로 말린 소용돌이 — 한 장으로 이어진 띠
    prof = []
    for sgn in (-1, 1):
        turns, n = 2.6, 120
        sp = []
        for i in range(n + 1):
            a = 2 * math.pi * turns * i / n
            rr = r * (1 - .62 * i / n)
            # 종이 끝(half, 0)에서 앞(-y)으로 감아 들어간다
            sp.append((sgn * (half + rr * math.sin(a)), -r + rr * math.cos(a)))
        prof.append(sp)
    line = prof[0][::-1] + [(-half + 2 * half * i / 40, 0.0) for i in range(1, 40)] + prof[1]
    vs = [(x, y, z) for x, y in line for z in (-h / 2, h / 2)]
    fs = [[2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1] for i in range(len(line) - 1)]
    o = new_mesh('scroll', vs, fs)
    so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness = .014
    fin(o, pm)
    shoot(sc, 'scroll')
    save_meta(scroll=[round(SCROLL_W * ppu), round(SCROLL_H * ppu)], scrollPaper=round(h * math.cos(math.radians(11)) * ppu, 2), scrollCut=round((SCROLL_W / 2 - half + r + .10) * ppu, 2),
              scrollRoll=round((SCROLL_W / 2 - half) * ppu, 2))


# ════════════ 배경 — 가챠 가게 ════════════
def mini(x, y, z, col, seed):
    rng = np.random.RandomState(seed)
    m = mat('bm%d' % (col % 6), [(.85, .09, .07), (1., .62, .06), (.94, .90, .82), (.10, .45, .80), (.95, .42, .58), (.12, .60, .45)][col % 6], rough=.3)
    plate(1.5, 1.25, .16, 1.2, (x, y - .6, z + .66), m, .05)
    plate(1.15, .95, .12, .05, (x, y - .64, z + .64), CREAM() if col % 6 != 2 else RED(), .02)
    cyl(.27, .08, (x, y - .70, z + .82), YEL() if col % 6 != 1 else RED(), rot=(math.pi / 2, 0, 0))
    plate(.55, .26, .06, .04, (x, y - .67, z + .34), DARK(), .01)
    plate(1.44, 1.35, .14, 1.1, (x, y - .55, z + 1.98), clear('bglass', (.9, .97, 1.), body=.10, edge=.4), .03)
    for i in range(26):
        c = rng.randint(6)
        at = (x + rng.uniform(-.52, .52), y + rng.uniform(-.38, .3), z + 1.45 + abs(rng.normal(0, .30)))
        stamp('bs%d' % c, lambda: [sph(.17, (0, 0, 0), mat('bc%d' % c, CAP_COLS[c], rough=.3), seg=20)], Matrix.Translation(at))
    plate(1.5, .12, .05, 1.2, (x, y - .6, z + 2.70), m, .03)


def r_bg():
    W, H = int(1600 * SCALE), int(1000 * SCALE)
    sc = scene(W, H, samples=max(40, SAMPLES // 2), sun=.55)
    sc.render.film_transparent = False
    teal = mat('wall', (.030, .315, .300), rough=.7, coat=0)
    # 벽·바닥
    o = new_mesh('wall', [(-30, 7, -1), (30, 7, -1), (30, 7, 20), (-30, 7, 20)], [[0, 1, 2, 3]]); fin(o, teal, smooth=False)
    o = new_mesh('floor', [(-30, -14, 0), (30, -14, 0), (30, 7, 0), (-30, 7, 0)], [[0, 1, 2, 3]])
    fm = mat('floor', (.66, .50, .32), rough=.34, coat=.35); fin(o, fm, smooth=False)
    # 가챠 기계 두 단 — 가운데는 비워 주인공 뒤가 시끄럽지 않게
    k = 0
    for tier in range(2):
        for i in range(-6, 7):
            if abs(i) <= 1 and tier == 0:
                pass
            mini(i * 1.72 + (.0 if tier == 0 else .0), 5.6, .18 + tier * 2.86, (i * 5 + tier * 2 + 60) % 6, 100 + k); k += 1
    plate(26, .16, .05, 1.5, (0, 4.85, 3.0), CREAM(), .03)
    plate(26, .18, .05, 1.6, (0, 4.80, .10), CREAM(), .03)
    # 줄전구
    for i in range(-14, 15):
        x = i * .82
        z = 6.55 - .22 * math.cos(x * 1.9)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.075, location=(x, 4.4, z - .35))
        b = bpy.context.object
        if 'bulb' not in _M:
            m = bpy.data.materials.new('bulb'); m.use_nodes = True
            p = m.node_tree.nodes["Principled BSDF"]
            p.inputs["Emission Color"].default_value = (1, .72, .34, 1); p.inputs["Emission Strength"].default_value = 7
            _M['bulb'] = m
        b.data.materials.append(_M['bulb'])
    # 따뜻한 천장등
    for x in (-5, 5):
        bpy.ops.object.light_add(type='AREA', location=(x, 1.0, 8.0))
        L = bpy.context.object; L.data.energy = 150; L.data.size = 4; L.data.color = (1, .86, .68)
    bpy.ops.object.light_add(type='AREA', location=(0, -3, 7)); L = bpy.context.object; L.data.energy = 120; L.data.size = 5; L.data.color = (1, .95, .86)
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = .20
    bpy.ops.object.camera_add(location=(0, -9.5, 2.9))
    cam = bpy.context.object
    cam.data.lens = 40
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = (Vector((0, 5, 2.55)) - cam.location).to_track_quat('-Z', 'Y')
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = 5.2
    cam.data.dof.aperture_fstop = .42
    sc.camera = cam
    bpy.context.view_layer.update()
    c = world_to_camera_view(sc, cam, Vector((0, 4.8, 0)))
    save_meta(bg=[W, H], bgFloor=round(1 - c.y, 4))
    shoot(sc, 'bg')


ALL = dict(body=r_body, front=r_front, lid=r_lid, knob=r_knob, stir=r_stir, leg=r_leg, dial=r_dial, flap=r_flap, caps=r_caps, hero=r_hero, scroll=r_scroll, bg=r_bg)
if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for nm in (argv[0].split(',') if argv else list(ALL)):
        ALL[nm]()
