# -*- coding: utf-8 -*-
"""
room_base.py - 지도실(Chart Room) 공용 Blender 장면 (룩 비교용 기반 모듈)

스타일 스크립트에서:
    import sys; sys.path.insert(0, r"C:/code/python/luckyplz/scripts/mystery/lookdev")
    import room_base as rb
    objs = rb.build(bevel=0.004, faces=True)
    rb.hide_for_view('tp'); rb.set_camera('tp'); rb.setup_cycles(128, 900, 1600)
    # ... 재질을 이름으로 교체 (rb.M('M_wall') 의 node_tree 를 비우고 다시 구성)
    rb.render_to('C:/.../out.png')

단독 실행(회색 점토 미리보기):
    blender -b -P room_base.py -- --view fp|tp --out out.png [--samples 48] [--check] [--cpu]

좌표계: 미터, Z 위. 방 안쪽 x 0..4.4 (폭), y 0..5.4 (깊이, 복도문 y=0 -> 창 y=5.4), z 0..3.0.
복도는 y<0. 인물은 +Y(북쪽)를 보고 만든 뒤 face_toward 로 돌린다.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, Euler, Quaternion

# ------------------------------------------------------------------ 배치 상수
RW, RD, RH = 4.4, 5.8, 3.0          # 방 안쪽 x폭, y깊이, 높이
WT = 0.20                           # 벽 두께(바깥쪽으로)
DOOR_X0, DOOR_X1, DOOR_H = 0.45, 1.35, 2.10    # 복도문 개구부 (남쪽 벽 y=0)
DOOR_OPEN_DEG = 70.0                # 문짝이 방 안으로 열린 각도(경첩 서쪽)
WIN_X0, WIN_X1 = 1.50, 3.30         # 창 개구부 (북쪽 벽 y=5.4)
WIN_Z0, WIN_Z1 = 0.95, 2.80
CROSS_Z, CROSS_T = 2.15, 0.05       # 가로대 중심 높이 / 두께
DAIS_X0, DAIS_X1 = 1.20, 3.60       # 창가 단(2단)
STEP1_H, STEP2_H = 0.18, 0.36
STEP1_Y0, STEP2_Y0 = RD - 1.15, RD - 0.75
CASE_C = (1.95, 3.30)               # 진열함 중심
CASE_W, CASE_L, CASE_TOP = 0.75, 1.25, 0.80
GLOBE_C = (1.30, 0.90)              # 지구의 중심
GLOBE_R, GLOBE_Z = 0.34, 0.98       # 구 반지름, 구 중심 높이 (구 꼭대기 1.32)
CLOCK_SPOT = (0.90, -0.60)          # 복도 괘종시계 앞 서는 자리
DAIS_SPOT = (2.10, RD - 0.40)            # 창가 단 위 사람이 서는 자리
TELE_C = (3.00, RD - 0.50)               # 망원경 삼각대 중심
DRAFT_LOW_X, DRAFT_LOW_Z, DRAFT_L, DRAFT_DEG = 2.15, 0.95, 1.20, 16.0
FP_EYE = 1.55
FP_VFOV = 68.0

# 카메라 (tp 는 미리보기 후 조정한 값)
TP = dict(target=(2.0, 2.45, 0.8), dist=15.0, pitch=25.0, yaw=3.0, lens=60.0)

BEV = 0.004
COLL = None
KEY = {}

# ------------------------------------------------------------------ 재질 (이름이 곧 계약)
PAL = {
 # name: (rgb, rough, metal, extra)
 'M_wall': ((0.55, 0.52, 0.45), 0.9, 0.0),
 'M_ceiling': ((0.50, 0.48, 0.42), 0.95, 0.0),
 'M_wainscot': ((0.26, 0.17, 0.11), 0.6, 0.0),
 'M_floor': ((0.30, 0.18, 0.09), 0.5, 0.0),
 'M_rug': ((0.36, 0.07, 0.07), 1.0, 0.0),
 'M_wood_dark': ((0.16, 0.09, 0.05), 0.55, 0.0),
 'M_wood_light': ((0.50, 0.33, 0.18), 0.6, 0.0),
 'M_brass': ((0.80, 0.55, 0.20), 0.3, 1.0),
 'M_glass': ((0.90, 0.95, 1.00), 0.05, 0.0),
 'M_velvet': ((0.04, 0.18, 0.13), 1.0, 0.0),
 'M_velvet_pale': ((0.30, 0.40, 0.32), 1.0, 0.0),
 'M_paper': ((0.85, 0.80, 0.65), 0.9, 0.0),
 'M_ink': ((0.02, 0.02, 0.04), 0.4, 0.0),
 'M_fabric_coat': ((0.12, 0.14, 0.20), 0.9, 0.0),
 'M_fabric_apron': ((0.75, 0.70, 0.60), 0.9, 0.0),
 'M_fabric_trousers': ((0.10, 0.10, 0.12), 0.9, 0.0),
 'M_shirt': ((0.55, 0.60, 0.65), 0.9, 0.0),
 'M_skirt': ((0.22, 0.20, 0.30), 0.9, 0.0),
 'M_hat': ((0.10, 0.08, 0.07), 0.9, 0.0),
 'M_shoe': ((0.05, 0.04, 0.03), 0.6, 0.0),
 'M_skin': ((0.80, 0.58, 0.45), 0.7, 0.0),
 'M_hair': ((0.12, 0.07, 0.04), 0.8, 0.0),
 'M_scarf': ((0.70, 0.12, 0.10), 0.9, 0.0),
 'M_face': ((0.02, 0.02, 0.02), 0.5, 0.0),
 'M_metal_dark': ((0.08, 0.08, 0.09), 0.4, 0.8),
 'M_water': ((0.10, 0.20, 0.30), 0.03, 0.0),
 'M_lemonade': ((0.90, 0.80, 0.30), 0.2, 0.0),
 'M_emit_lamp': ((1.00, 0.75, 0.40), 0.5, 0.0),
 'M_book_a': ((0.40, 0.10, 0.10), 0.7, 0.0),
 'M_book_b': ((0.10, 0.20, 0.35), 0.7, 0.0),
 'M_book_c': ((0.25, 0.30, 0.12), 0.7, 0.0),
 'M_globe': ((0.15, 0.30, 0.45), 0.4, 0.0),
 'M_silhouette': ((0.05, 0.05, 0.06), 0.8, 0.0),
 'M_stage': ((0.12, 0.10, 0.09), 0.9, 0.0),
 'M_sea': ((0.02, 0.05, 0.09), 0.1, 0.0),
 'M_rock': ((0.10, 0.10, 0.11), 0.95, 0.0),
}
GLASSY = ('M_glass',)
EMISSIVE = ('M_emit_lamp',)


def lin(c):
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c)


def make_materials():
    """플레이스홀더 재질 일괄 생성. 스타일 스크립트는 이름으로 찾아 node_tree 를 교체한다."""
    for name, (rgb, rough, metal) in PAL.items():
        if name in bpy.data.materials:
            continue
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*rgb, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        m['placeholder'] = 1
        if name in GLASSY:
            b.inputs['Alpha'].default_value = 0.15
            m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else m.blend_method
        if name in EMISSIVE:
            b.inputs['Emission Color'].default_value = (*rgb, 1)
            b.inputs['Emission Strength'].default_value = 6.0
        m.diffuse_color = (*rgb, 1)


def M(name):
    return bpy.data.materials[name]


# ------------------------------------------------------------------ 프리미티브
def _new(name, bm, mat, role, loc=(0, 0, 0), rot=(0, 0, 0), bevel=None, parent=None,
         smooth=False, **props):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    COLL.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    if mat:
        me.materials.append(M(mat))
    o['role'] = role
    for k, v in props.items():
        o[k] = v
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    if bevel and bevel > 0:
        mod = o.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
    if parent is not None:
        o.parent = parent
    return o


def box(name, size, loc, mat, role, rot=(0, 0, 0), bevel=True, parent=None, **props):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    b = min(BEV, min(size) * 0.3) if bevel else 0
    return _new(name, bm, mat, role, loc, rot, b, parent, **props)


def box_ext(name, x0, x1, y0, y1, z0, z1, mat, role, **props):
    """좌표 범위로 상자."""
    return box(name, (x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
               mat, role, **props)


def cyl(name, r, h, loc, mat, role, rot=(0, 0, 0), r2=None, seg=24, parent=None,
        caps=True, bevel=0, scale=None, smooth=True, **props):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r,
                          radius2=(r if r2 is None else r2), depth=h)
    if scale:
        bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return _new(name, bm, mat, role, loc, rot, bevel, parent, smooth=smooth, **props)


def sph(name, r, loc, mat, role, scale=(1, 1, 1), seg=24, parent=None, **props):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return _new(name, bm, mat, role, loc, (0, 0, 0), 0, parent, smooth=True, **props)


def _torus_into(bm, R, r, ns=36, nm=12):
    ring = []
    for i in range(ns):
        a = 2 * math.pi * i / ns
        row = []
        for j in range(nm):
            b = 2 * math.pi * j / nm
            row.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a),
                                     (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
        ring.append(row)
    for i in range(ns):
        for j in range(nm):
            bm.faces.new((ring[i][j], ring[(i + 1) % ns][j], ring[(i + 1) % ns][(j + 1) % nm],
                          ring[i][(j + 1) % nm]))


def torus(name, R, r, loc, mat, role, rot=(0, 0, 0), parent=None, ns=36, nm=12, **props):
    bm = bmesh.new()
    _torus_into(bm, R, r, ns, nm)
    return _new(name, bm, mat, role, loc, rot, 0, parent, smooth=True, **props)


def beam(name, p1, p2, r, mat, role, r2=None, seg=10, parent=None, **props):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    o = cyl(name, r, d.length, (p1 + p2) / 2, mat, role, r2=r2, seg=seg, parent=parent, **props)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)
    return o


def tri_prism(name, pts, thick, loc, rot, mat, role, **props):
    bm = bmesh.new()
    lo = [bm.verts.new((x, y, 0)) for x, y in pts]
    hi = [bm.verts.new((x, y, thick)) for x, y in pts]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    n = len(pts)
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _new(name, bm, mat, role, loc, rot, 0, **props)


def empty(name, loc, role, rot=(0, 0, 0), kind='PLAIN_AXES', size=0.15, **props):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = kind
    e.empty_display_size = size
    e.location = loc
    e.rotation_euler = rot
    e['role'] = role
    for k, v in props.items():
        e[k] = v
    COLL.objects.link(e)
    return e


def aim(o, target):
    """빈/카메라의 -Z 가 target 을 향하게."""
    d = Vector(target) - o.location
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = d.to_track_quat('-Z', 'Y')


# ------------------------------------------------------------------ 방 껍데기
def floor_z(x, y):
    """(x,y) 지점의 바닥 높이 (창가 단 위면 단 높이)."""
    if DAIS_X0 <= x <= DAIS_X1 and STEP2_Y0 <= y <= RD:
        return STEP2_H
    if DAIS_X0 <= x <= DAIS_X1 and STEP1_Y0 <= y < STEP2_Y0:
        return STEP1_H
    return 0.0


def build_shell():
    H = RH
    # --- 바닥: 판자 한 덩이 + 밑판
    box_ext('floor_base', -0.2, RW + 0.2, -0.15, RD + 0.2, -0.05, 0.0, 'M_wood_dark', 'floor', hide_tp=0)
    bm = bmesh.new()
    n = 30
    pw = RW / n
    rnd = random.Random(3)
    for i in range(n):
        x0 = i * pw + 0.0015
        z = rnd.uniform(0.0, 0.0016)
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((x0 + pw / 2 - 0.0015, RD / 2, 0.006 + z)) @
                              Matrix.Diagonal((pw - 0.003, RD, 0.012, 1.0)))
    KEY['floor'] = _new('floor_planks', bm, 'M_floor', 'floor')
    # 복도 바닥
    KEY['corridor_floor'] = box_ext('corridor_floor', -0.5, 2.9, -1.4, -0.15, -0.05, 0.012, 'M_wood_dark',
                                    'corridor_floor')
    # --- 천장
    KEY['ceiling'] = box_ext('ceiling', -0.2, RW + 0.2, -0.15, RD + 0.2, H, H + 0.15, 'M_ceiling', 'ceiling',
                             hide_tp=1)
    for i, y in enumerate((0.9, 2.9, 4.9)):
        box_ext('ceiling_beam_%d' % i, -0.0, RW, y - 0.09, y + 0.09, H - 0.14, H, 'M_wood_dark', 'ceiling_beam',
                hide_tp=1)
    # --- 벽
    def wall(name, x0, x1, y0, y1, z0, z1, hide=0):
        return box_ext(name, x0, x1, y0, y1, z0, z1, 'M_wall', 'wall', bevel=False, hide_tp=hide)
    # 남쪽(복도문 쪽): tp 에서는 통째로 숨김
    wall('wall_south_a', -0.2, DOOR_X0, -0.15, 0, 0, H, 1)
    wall('wall_south_b', DOOR_X1, RW + 0.2, -0.15, 0, 0, H, 1)
    wall('wall_south_header', DOOR_X0, DOOR_X1, -0.15, 0, DOOR_H, H, 1)
    wall('wall_west', -0.2, 0, 0, RD, 0, H)
    wall('wall_east', RW, RW + 0.2, 0, RD, 0, H)
    # 북쪽(창): 개구부 둘레
    wall('wall_north_below', -0.2, RW + 0.2, RD, RD + WT, 0, WIN_Z0)
    wall('wall_north_above', -0.2, RW + 0.2, RD, RD + WT, WIN_Z1, H)
    wall('wall_north_left', -0.2, WIN_X0, RD, RD + WT, WIN_Z0, WIN_Z1)
    wall('wall_north_right', WIN_X1, RW + 0.2, RD, RD + WT, WIN_Z0, WIN_Z1)
    # --- 징두리(wainscot) + 걸레받이 + 손잡이 레일
    ws = 0.95
    def wains(tag, x0, x1, y0, y1, hide=0):
        box_ext('wainscot_' + tag, x0, x1, y0, y1, 0.0, ws, 'M_wainscot', 'wainscot', hide_tp=hide)
        # 윗 레일
        if abs(x1 - x0) > abs(y1 - y0):
            box_ext('wainscot_rail_' + tag, x0 - 0.01, x1 + 0.01, y0 - 0.012, y1 + 0.012, ws, ws + 0.05,
                    'M_wood_dark', 'wainscot', hide_tp=hide)
        else:
            box_ext('wainscot_rail_' + tag, x0 - 0.012, x1 + 0.012, y0 - 0.01, y1 + 0.01, ws, ws + 0.05,
                    'M_wood_dark', 'wainscot', hide_tp=hide)
    wains('west', 0.0, 0.03, 0, RD)
    wains('east', RW - 0.03, RW, 0, RD)
    wains('north', 0, RW, RD - 0.03, RD)
    wains('south_a', 0, DOOR_X0, 0.0, 0.03, 1)
    wains('south_b', DOOR_X1, RW, 0.0, 0.03, 1)
    # 징두리 세로 장식판
    for i in range(8):
        y = 0.45 + i * 0.75
        box('wains_panel_w%d' % i, (0.012, 0.5, 0.62), (0.036, y, 0.45), 'M_wood_dark', 'wainscot')
        box('wains_panel_e%d' % i, (0.012, 0.5, 0.62), (RW - 0.036, y, 0.45), 'M_wood_dark', 'wainscot')
    # --- 복도
    wall('corridor_wall_south', -0.5, 2.9, -1.55, -1.4, 0, 2.7, 1)
    wall('corridor_wall_west', -0.5, -0.3, -1.55, 0.0, 0, 2.7)
    wall('corridor_wall_east', 2.7, 2.9, -1.55, 0.0, 0, 2.7, 1)
    box_ext('corridor_ceiling', -0.5, 2.9, -1.55, 0.0, 2.55, 2.7, 'M_ceiling', 'ceiling', hide_tp=1)
    # 문틀 + 문짝 + 문턱
    for tag, x0, x1 in (('l', DOOR_X0 - 0.07, DOOR_X0), ('r', DOOR_X1, DOOR_X1 + 0.07)):
        box_ext('door_casing_' + tag, x0, x1, -0.17, 0.02, 0, DOOR_H, 'M_wood_dark', 'door_frame')
    box_ext('door_casing_top', DOOR_X0 - 0.08, DOOR_X1 + 0.08, -0.18, 0.03, DOOR_H, DOOR_H + 0.08, 'M_wood_dark',
            'door_frame')
    box_ext('door_threshold', DOOR_X0, DOOR_X1, -0.15, 0, 0, 0.02, 'M_wood_dark', 'door_frame')
    ang = math.radians(DOOR_OPEN_DEG)
    hx, hy = DOOR_X0, 0.0
    wl = (DOOR_X1 - DOOR_X0) - 0.02
    c = (hx + math.cos(ang) * wl / 2, hy + math.sin(ang) * wl / 2, (DOOR_H - 0.05) / 2 + 0.02)
    leaf = box('door_leaf', (wl, 0.04, DOOR_H - 0.05), c, 'M_wood_light', 'door_leaf', rot=(0, 0, ang))
    KEY['door_leaf'] = leaf
    kc = (hx + math.cos(ang) * (wl - 0.08) + 0.0, hy + math.sin(ang) * (wl - 0.08), 1.0)
    # 손잡이 (문짝 앞면 쪽 +n)
    nx, ny = -math.sin(ang), math.cos(ang)
    sph('door_knob', 0.03, (kc[0] + nx * 0.045, kc[1] + ny * 0.045, 1.0), 'M_brass', 'door_leaf')
    # --- 창: 틀 + 가로대 + 유리 두 장
    fy0, fy1 = RD + 0.03, RD + 0.15
    box_ext('window_jamb_l', WIN_X0, WIN_X0 + 0.07, fy0, fy1, WIN_Z0 + 0.03, WIN_Z1 - 0.07, 'M_wood_light', 'window_frame')
    box_ext('window_jamb_r', WIN_X1 - 0.07, WIN_X1, fy0, fy1, WIN_Z0 + 0.03, WIN_Z1 - 0.07, 'M_wood_light', 'window_frame')
    box_ext('window_head', WIN_X0, WIN_X1, fy0 - 0.01, fy1 + 0.01, WIN_Z1 - 0.07, WIN_Z1, 'M_wood_light', 'window_frame')
    box_ext('window_sill', WIN_X0 - 0.05, WIN_X1 + 0.05, RD - 0.07, fy1, WIN_Z0 - 0.03, WIN_Z0 + 0.03,
            'M_wood_light', 'window_frame')
    KEY['crossbar'] = box_ext('window_crossbar', WIN_X0 + 0.07, WIN_X1 - 0.07, fy0, fy1, CROSS_Z - CROSS_T / 2,
                              CROSS_Z + CROSS_T / 2, 'M_wood_light', 'window_frame', part='crossbar')
    gy0, gy1 = RD + 0.08, RD + 0.095
    KEY['window_glass_lower'] = box_ext('window_glass_lower', WIN_X0 + 0.07, WIN_X1 - 0.07, gy0, gy1,
                                        WIN_Z0 + 0.03, CROSS_Z - CROSS_T / 2, 'M_glass', 'window_glass',
                                        bevel=False, part='lower')
    KEY['window_glass_upper'] = box_ext('window_glass_upper', WIN_X0 + 0.07, WIN_X1 - 0.07, gy0, gy1,
                                        CROSS_Z + CROSS_T / 2, WIN_Z1 - 0.07, 'M_glass', 'window_glass',
                                        bevel=False, part='upper')
    # 창가 단(2단)
    KEY['dais'] = box_ext('dais_step1', DAIS_X0, DAIS_X1, STEP1_Y0, RD, 0, STEP1_H, 'M_wood_light', 'dais')
    box_ext('dais_step2', DAIS_X0 + 0.1, DAIS_X1 - 0.1, STEP2_Y0, RD, 0, STEP2_H, 'M_wood_light', 'dais')
    # --- 스테이지 받침(tp 전용 디오라마 바닥) : 방+복도 아래
    box_ext('stage_base', -1.1, RW + 0.9, -2.3, RD + 0.3, -0.45, -0.05, 'M_stage', 'stage_base', hide_fp=1,
            bevel=False)


# ------------------------------------------------------------------ 진열함
def build_case():
    cx, cy = CASE_C
    w, l = CASE_W, CASE_L
    x0, x1, y0, y1 = cx - w / 2, cx + w / 2, cy - l / 2, cy + l / 2
    top = CASE_TOP
    for i, (lx, ly) in enumerate(((x0 + .05, y0 + .05), (x1 - .05, y0 + .05), (x0 + .05, y1 - .05),
                                  (x1 - .05, y1 - .05))):
        box('case_leg%d' % i, (0.06, 0.06, 0.62), (lx, ly, 0.31), 'M_wood_dark', 'case_leg')
    th = 0.04
    KEY['case'] = box_ext('case_wall_s', x0, x1, y0, y0 + th, 0.60, top, 'M_wood_dark', 'case')
    box_ext('case_wall_n', x0, x1, y1 - th, y1, 0.60, top, 'M_wood_dark', 'case')
    box_ext('case_wall_w', x0, x0 + th, y0 + th, y1 - th, 0.60, top, 'M_wood_dark', 'case')
    box_ext('case_wall_e', x1 - th, x1, y0 + th, y1 - th, 0.60, top, 'M_wood_dark', 'case')
    box_ext('case_floor', x0 + th, x1 - th, y0 + th, y1 - th, 0.58, 0.64, 'M_wood_dark', 'case')
    KEY['case_velvet'] = box_ext('case_velvet', x0 + th, x1 - th, y0 + th, y1 - th, 0.64, 0.70, 'M_velvet',
                                 'case_velvet', bevel=False)
    # 지도가 있던 자리(더 옅은 직사각형)
    pc = (cx - 0.02, cy + 0.04)
    pw_, pl_ = 0.46, 0.62
    KEY['case_pale'] = box('case_pale_rect', (pw_, pl_, 0.004), (pc[0], pc[1], 0.702), 'M_velvet_pale',
                           'case_pale_rect', bevel=False)
    # 깨진 유리 윗판: 테두리에 남은 가장자리 + 이빨 조각
    gz0, gz1 = top - 0.008, top
    strip = 0.035
    ix0, ix1, iy0, iy1 = x0 + th, x1 - th, y0 + th, y1 - th
    box_ext('case_glass_rim_s', ix0, ix1, iy0, iy0 + strip, gz0, gz1, 'M_glass', 'case_glass', bevel=False)
    box_ext('case_glass_rim_n', ix0, ix1, iy1 - strip, iy1, gz0, gz1, 'M_glass', 'case_glass', bevel=False)
    box_ext('case_glass_rim_w', ix0, ix0 + strip, iy0 + strip, iy1 - strip, gz0, gz1, 'M_glass', 'case_glass',
            bevel=False)
    box_ext('case_glass_rim_e', ix1 - strip, ix1, iy0 + strip, iy1 - strip, gz0, gz1, 'M_glass', 'case_glass',
            bevel=False)
    rnd = random.Random(7)
    teeth = 0
    for side in ('s', 'n', 'w', 'e'):
        for k in range(3):
            t = rnd.uniform(0.15, 0.85)
            ln, wd = rnd.uniform(0.06, 0.12), rnd.uniform(0.03, 0.06)
            if side in ('s', 'n'):
                bx = ix0 + t * (ix1 - ix0)
                by = iy0 + strip if side == 's' else iy1 - strip
                sgn = 1 if side == 's' else -1
                pts = [(-wd, 0), (wd, 0), (rnd.uniform(-0.01, 0.01), sgn * ln)]
            else:
                bx = ix0 + strip if side == 'w' else ix1 - strip
                by = iy0 + t * (iy1 - iy0)
                sgn = 1 if side == 'w' else -1
                pts = [(0, -wd), (0, wd), (sgn * ln, rnd.uniform(-0.01, 0.01))]
            tri_prism('case_glass_tooth_%d' % teeth, pts, 0.008, (bx, by, gz0), (0, 0, 0), 'M_glass',
                      'case_glass')
            teeth += 1
    # 바닥의 파편(일부는 옅은 직사각형 위에도 있다)
    zc = 0.704
    shards = 0
    def shard(px, py, on_pale):
        nonlocal shards
        a = rnd.uniform(0, 2 * math.pi)
        s = rnd.uniform(0.02, 0.07)
        pts = [(0, 0), (s * rnd.uniform(0.8, 1.6), 0), (s * rnd.uniform(-0.3, 0.7), s * rnd.uniform(0.6, 1.4))]
        o = tri_prism('shard_%02d' % shards, pts, 0.004, (px, py, zc if on_pale else 0.702), (0, 0, a),
                      'M_glass', 'shard', on_pale=int(on_pale))
        shards += 1
        return o
    for _ in range(11):  # 옅은 직사각형 위
        shard(pc[0] + rnd.uniform(-pw_ / 2 + 0.03, pw_ / 2 - 0.03), pc[1] + rnd.uniform(-pl_ / 2 + 0.03, pl_ / 2 - 0.03), True)
    for _ in range(9):   # 그 둘레 벨벳 위
        px = rnd.uniform(ix0 + 0.04, ix1 - 0.04)
        py = rnd.uniform(iy0 + 0.04, iy1 - 0.04)
        if abs(px - pc[0]) < pw_ / 2 + 0.02 and abs(py - pc[1]) < pl_ / 2 + 0.02:
            continue
        shard(px, py, False)
    # 놋쇠 문진 (벨벳 위, 옅은 자리 옆)
    pp = (cx + 0.19, cy - 0.40, 0.70)
    cyl('paperweight_base', 0.045, 0.035, (pp[0], pp[1], pp[2] + 0.0175), 'M_brass', 'paperweight')
    sph('paperweight_dome', 0.04, (pp[0], pp[1], pp[2] + 0.035), 'M_brass', 'paperweight', scale=(1, 1, 0.8))
    cyl('paperweight_knob', 0.011, 0.03, (pp[0], pp[1], pp[2] + 0.07), 'M_brass', 'paperweight')
    KEY['paperweight'] = bpy.data.objects['paperweight_dome']
    # 남쪽 옆면의 작은 자물쇠 (열려 있다)
    lk = (cx, y0 - 0.012, 0.69)
    box('case_lock_plate', (0.05, 0.016, 0.07), lk, 'M_brass', 'case_lock')
    cyl('case_lock_keyhole', 0.006, 0.02, (lk[0], lk[1] - 0.008, lk[2] - 0.01), 'M_ink', 'case_lock',
        rot=(math.pi / 2, 0, 0), seg=8)
    torus('case_lock_shackle', 0.018, 0.004, (lk[0] + 0.03, lk[1] - 0.012, lk[2] - 0.03), 'M_brass', 'case_lock',
          rot=(math.pi / 2, 0.5, 0), nm=6, ns=16)
    KEY['case_lock'] = bpy.data.objects['case_lock_plate']


# ------------------------------------------------------------------ 지구의
def build_globe():
    gx, gy = GLOBE_C
    z = GLOBE_Z
    root = empty('globe_root', (gx, gy, 0), 'globe_root')
    KEY['globe'] = sph('globe_sphere', GLOBE_R, (gx, gy, z), 'M_globe', 'globe', seg=48, part='sphere')
    # 위도선(놋쇠 얇은 링) 두 개
    torus('globe_meridian', GLOBE_R + 0.016, 0.006, (gx, gy, z), 'M_brass', 'globe',
          rot=(math.pi / 2, 0, math.radians(23.5)), part='meridian', ns=48, nm=8)
    # 지평 링(나무)
    hr = GLOBE_R - 0.04
    torus('globe_horizon', GLOBE_R + 0.01, 0.022, (gx, gy, z - 0.19), 'M_wood_dark', 'globe', part='horizon', ns=48,
          nm=10)
    # 다리 3개 + 기둥 + 받침
    for i in range(3):
        a = math.radians(90 + i * 120)
        beam('globe_leg%d' % i, (gx + 0.27 * math.cos(a), gy + 0.27 * math.sin(a), 0.0),
             (gx + (GLOBE_R + 0.01) * math.cos(a), gy + (GLOBE_R + 0.01) * math.sin(a), z - 0.19), 0.03,
             'M_wood_dark', 'globe', r2=0.022, part='leg')
        beam('globe_brace%d' % i, (gx + 0.27 * math.cos(a), gy + 0.27 * math.sin(a), 0.04),
             (gx, gy, 0.42), 0.012, 'M_wood_dark', 'globe', part='brace')
    cyl('globe_hub', 0.05, 0.12, (gx, gy, 0.42), 'M_wood_dark', 'globe', part='hub')
    cyl('globe_pin_top', 0.012, 0.03, (gx, gy, z + GLOBE_R + 0.0), 'M_brass', 'globe', part='pin', seg=10)
    cyl('globe_pin_bottom', 0.012, 0.03, (gx, gy, z - GLOBE_R - 0.0), 'M_brass', 'globe', part='pin', seg=10)


# ------------------------------------------------------------------ 제도대
def build_drafting():
    cx, cy = CASE_C
    ty = cy                       # 제도대 y 중심은 진열함과 같다
    th = math.radians(DRAFT_DEG)
    t = Vector((math.cos(th), 0, math.sin(th)))
    n = Vector((-math.sin(th), 0, math.cos(th)))
    p0 = Vector((DRAFT_LOW_X, ty, DRAFT_LOW_Z))        # 낮은 모서리(윗면)
    W_ = 1.30
    thick = 0.045
    bc = p0 + t * (DRAFT_L / 2) - n * (thick / 2)
    KEY['drafting_table'] = box('drafting_board', (DRAFT_L, W_, thick), bc, 'M_wood_light', 'drafting_table',
                                rot=(0, -th, 0))
    # 낮은 가장자리 쪽 연필 턱(얇은 막대)
    lip = p0 + t * 0.02 + n * 0.012
    box('drafting_lip', (0.03, W_, 0.025), lip, 'M_wood_dark', 'drafting_table', rot=(0, -th, 0))
    # 종이(도면) + 곧은 번짐 한 줄(위에서 아래로)
    pc = p0 + t * 0.62 + n * (0.003)
    KEY['drawing'] = box('drawing_paper', (0.98, 0.78, 0.003), pc + n * 0.0015, 'M_paper', 'drawing',
                         rot=(0, -th, 0), bevel=False)
    rnd = random.Random(11)
    for i in range(7):                               # 도면의 윤곽선(획)
        ox = rnd.uniform(-0.35, 0.35)
        oy = rnd.uniform(-0.28, 0.28)
        ln = rnd.uniform(0.12, 0.30)
        ang = rnd.uniform(0, math.pi)
        c = pc + t * ox + Vector((0, 1, 0)) * oy + n * 0.0035
        box('drawing_line%d' % i, (ln, 0.006, 0.0012), c, 'M_ink', 'drawing_line', rot=(0, -th, 0), bevel=False)
    sm = pc + t * 0.0 + Vector((0, 1, 0)) * 0.10 + n * 0.0042
    KEY['ink_smear'] = box('ink_smear', (0.98, 0.012, 0.0014), sm, 'M_ink', 'ink_smear', rot=(0, -th, 0),
                           bevel=False)
    # 받침: 두 쪽의 다리와 팔
    for sgn in (-1, 1):
        yy = ty + sgn * 0.62
        box('draft_leg_%d' % sgn, (0.07, 0.06, 1.18), (3.12, yy, 0.59), 'M_wood_dark', 'drafting_table')
        beam('draft_arm_%d' % sgn, (3.12, yy, 0.72), (2.32, yy, 0.915), 0.022, 'M_wood_dark', 'drafting_table')
        box('draft_foot_%d' % sgn, (0.5, 0.08, 0.05), (3.0, yy, 0.025), 'M_wood_dark', 'drafting_table')
    box('draft_shelf', (0.42, 1.18, 0.03), (3.0, ty, 0.52), 'M_wood_dark', 'drafting_shelf')
    box('draft_crossbar', (0.04, 1.18, 0.04), (3.12, ty, 0.8), 'M_wood_dark', 'drafting_table')
    # 선반 위 얼음 집게 (젖어 있다)
    tp_ = (2.95, ty - 0.1, 0.535)
    a1 = (tp_[0] - 0.12, tp_[1] - 0.05, tp_[2] + 0.005)
    b1 = (tp_[0] + 0.13, tp_[1] + 0.02, tp_[2] + 0.005)
    KEY['ice_tongs'] = beam('ice_tongs_a', a1, b1, 0.005, 'M_metal_dark', 'ice_tongs', seg=6)
    beam('ice_tongs_b', (a1[0], a1[1] + 0.03, a1[2]), (b1[0], b1[1] - 0.01, b1[2] + 0.012), 0.005, 'M_metal_dark',
         'ice_tongs', seg=6)
    for k in range(5):                                # 선반 위 물방울
        cyl('tongs_drop%d' % k, 0.012, 0.002, (tp_[0] + rnd.uniform(-0.12, 0.14), tp_[1] + rnd.uniform(-0.06, 0.08), 0.5345),
            'M_water', 'ice_tongs_drip', seg=10)
    # 바닥 외딴 웅덩이: 제도대 발치
    KEY['puddle'] = cyl('puddle_main', 0.15, 0.003, (2.88, ty - 0.80, 0.0075), 'M_water', 'puddle', scale=(1, 0.75, 1),
                        seg=28)
    cyl('puddle_b', 0.07, 0.003, (2.70, ty - 0.74, 0.0075), 'M_water', 'puddle', scale=(1, 0.8, 1), seg=20)


# ------------------------------------------------------------------ 망원경
def build_telescope():
    tx, ty = TELE_C
    base = STEP2_H
    head = Vector((tx, ty, base + 1.22))
    for i in range(3):
        a = math.radians(210 + i * 120)
        beam('tele_leg%d' % i, head, (tx + 0.36 * math.cos(a), ty + 0.36 * math.sin(a), base), 0.016, 'M_wood_dark',
             'tripod', r2=0.011, seg=8)
    cyl('tele_head', 0.045, 0.05, head + Vector((0, 0, 0.0)), 'M_brass', 'tripod', seg=16)
    pitch = math.radians(12)
    d = Vector((0, math.cos(pitch), -math.sin(pitch)))
    ctr = head + Vector((0, 0, 0.08))
    p_eye = ctr - d * 0.42
    p_obj = ctr + d * 0.40
    KEY['telescope'] = beam('telescope_tube', p_eye, p_obj, 0.045, 'M_brass', 'telescope', r2=0.052, seg=20, part='tube')
    beam('telescope_shade', p_obj - d * 0.12, p_obj + d * 0.03, 0.062, 'M_metal_dark', 'telescope', seg=20,
         part='dew_shield')
    beam('telescope_cap', p_obj + d * 0.03, p_obj + d * 0.045, 0.064, 'M_metal_dark', 'telescope', seg=20, part='cap')
    beam('telescope_eyepiece', p_eye - d * 0.1, p_eye + d * 0.02, 0.022, 'M_metal_dark', 'telescope', seg=12,
         part='eyepiece')
    beam('telescope_finder', ctr + d * 0.05 + Vector((0, 0, 0.09)), ctr - d * 0.2 + Vector((0, 0, 0.09)), 0.018,
         'M_brass', 'telescope', seg=12, part='finder')
    # 수리 꼬리표(종이)
    box('telescope_tag', (0.07, 0.003, 0.1), ctr + Vector((0.055, 0.0, -0.09)), 'M_paper', 'repair_tag',
        rot=(0, 0, 0.2))


# ------------------------------------------------------------------ 가구·소품
def build_furniture():
    rnd = random.Random(5)
    # 러그
    KEY['rug'] = box_ext('rug', 0.5, 3.5, 0.2, 4.1, 0.0, 0.012, 'M_rug', 'rug')
    box_ext('rug_border', 0.58, 3.42, 0.28, 4.02, 0.012, 0.014, 'M_wood_dark', 'rug')
    box_ext('rug_inner', 0.66, 3.34, 0.36, 3.94, 0.0135, 0.0155, 'M_rug', 'rug')
    # 서랍장(평도면장): 서쪽 벽
    fx0, fx1, fy0, fy1 = 0.0, 0.55, 1.80, 3.40
    box_ext('flatfile_body', fx0, fx1, fy0, fy1, 0.0, 0.95, 'M_wood_dark', 'flat_file')
    KEY['flat_file'] = bpy.data.objects['flatfile_body']
    box_ext('flatfile_top', fx0, fx1 + 0.02, fy0 - 0.02, fy1 + 0.02, 0.95, 0.985, 'M_wood_light', 'flat_file')
    for i in range(6):
        for j in range(2):
            z = 0.08 + i * 0.145
            yc = fy0 + 0.4 + j * 0.8
            box('flatfile_drawer_%d_%d' % (i, j), (0.02, 0.74, 0.125), (fx1 + 0.005, yc, z + 0.06), 'M_wood_light',
                'flat_file_drawer')
            box('flatfile_pull_%d_%d' % (i, j), (0.015, 0.1, 0.012), (fx1 + 0.022, yc, z + 0.06), 'M_brass',
                'flat_file_pull')
    # 서랍장 위: 잉크병, 디바이더, 컴퍼스, 두루마리, 놋쇠 천구의, 탁상등
    ztop = 0.985
    KEY['ink_bottle'] = cyl('ink_bottle', 0.04, 0.09, (0.28, 2.10, ztop + 0.045), 'M_glass', 'ink_bottle', seg=20)
    cyl('ink_bottle_ink', 0.034, 0.05, (0.28, 2.10, ztop + 0.03), 'M_ink', 'ink_bottle', seg=20)
    cyl('ink_bottle_neck', 0.016, 0.03, (0.28, 2.10, ztop + 0.105), 'M_glass', 'ink_bottle', seg=14)
    cyl('ink_bottle_cork', 0.015, 0.02, (0.28, 2.10, ztop + 0.13), 'M_wood_light', 'ink_bottle', seg=12)
    # 디바이더(양각규)
    h0 = Vector((0.20, 2.40, ztop + 0.002))
    beam('dividers_a', h0 + Vector((0.0, -0.01, 0.0)), h0 + Vector((0.16, 0.05, 0.0)), 0.004, 'M_brass', 'dividers',
         seg=6)
    beam('dividers_b', h0 + Vector((0.0, 0.01, 0.0)), h0 + Vector((0.16, 0.0, 0.0)), 0.004, 'M_brass', 'dividers',
         seg=6)
    sph('dividers_hinge', 0.009, h0, 'M_brass', 'dividers', seg=10)
    KEY['dividers'] = bpy.data.objects['dividers_a']
    # 나침반
    cyl('compass_body', 0.045, 0.02, (0.34, 2.65, ztop + 0.01), 'M_brass', 'compass', seg=24)
    cyl('compass_face', 0.037, 0.004, (0.34, 2.65, ztop + 0.021), 'M_paper', 'compass', seg=24)
    box('compass_needle', (0.06, 0.004, 0.002), (0.34, 2.65, ztop + 0.024), 'M_ink', 'compass', bevel=False)
    KEY['compass'] = bpy.data.objects['compass_body']
    # 놋쇠 천구의(작은 혼천의)
    sph('armillary_ball', 0.035, (0.22, 3.10, ztop + 0.12), 'M_globe', 'brass_instrument', seg=16)
    torus('armillary_ring1', 0.055, 0.004, (0.22, 3.10, ztop + 0.12), 'M_brass', 'brass_instrument',
          rot=(math.pi / 2, 0, 0.3), ns=32, nm=6)
    torus('armillary_ring2', 0.055, 0.004, (0.22, 3.10, ztop + 0.12), 'M_brass', 'brass_instrument',
          rot=(0.4, 0, 0), ns=32, nm=6)
    cyl('armillary_stem', 0.01, 0.07, (0.22, 3.10, ztop + 0.035), 'M_brass', 'brass_instrument', seg=10)
    cyl('armillary_base', 0.05, 0.012, (0.22, 3.10, ztop + 0.006), 'M_brass', 'brass_instrument', seg=20)
    # 두루마리 하나가 서랍장 위에
    cyl('flat_roll', 0.03, 0.55, (0.33, 2.75, ztop + 0.03), 'M_paper', 'rolled_chart', rot=(math.pi / 2, 0, 0.2),
        seg=16)
    # 탁상 스탠드(놋쇠 + 초록 갓) : 서랍장 위 북쪽
    lx, ly = 0.28, 3.30
    cyl('lamp_base', 0.07, 0.025, (lx, ly, ztop + 0.0125), 'M_brass', 'desk_lamp', seg=20)
    beam('lamp_arm', (lx, ly, ztop + 0.02), (lx, ly, ztop + 0.34), 0.012, 'M_brass', 'desk_lamp', seg=10)
    cyl('lamp_shade', 0.10, 0.12, (lx + 0.01, ly, ztop + 0.38), 'M_fabric_apron', 'desk_lamp', r2=0.05, seg=24,
        caps=False, smooth=True)
    sph('lamp_bulb', 0.035, (lx + 0.01, ly, ztop + 0.35), 'M_emit_lamp', 'lamp_bulb', seg=14)
    KEY['desk_lamp'] = bpy.data.objects['lamp_shade']
    # 두루마리 거치대 (세로 두루마리 12개)
    rx, ry = 0.0, 3.60
    box_ext('chart_rack_base', rx, rx + 0.42, ry, ry + 0.72, 0.0, 0.30, 'M_wood_dark', 'chart_rack')
    KEY['chart_rack'] = bpy.data.objects['chart_rack_base']
    n = 0
    for i in range(3):
        for j in range(4):
            h = rnd.uniform(0.95, 1.35)
            cyl('rolled_chart_%d' % n, 0.034, h, (rx + 0.08 + i * 0.13, ry + 0.09 + j * 0.18, 0.30 + h / 2), 'M_paper',
                'rolled_chart', seg=14)
            if rnd.random() < 0.5:
                cyl('rolled_chart_band%d' % n, 0.036, 0.02, (rx + 0.08 + i * 0.13, ry + 0.09 + j * 0.18, 0.30 + h * 0.6),
                    'M_scarf', 'rolled_chart', seg=14)
            n += 1
    # 책장 (서쪽 벽, 북쪽 끝)
    bx0, bx1, by0, by1, bh = 0.0, 0.34, 4.45, 5.75, 2.35
    box_ext('bookshelf_side_s', bx0 + 0.02, bx1, by0, by0 + 0.03, 0, bh - 0.0, 'M_wood_dark', 'bookshelf')
    box_ext('bookshelf_side_n', bx0 + 0.02, bx1, by1 - 0.03, by1, 0, bh - 0.0, 'M_wood_dark', 'bookshelf')
    box_ext('bookshelf_back', bx0, bx0 + 0.02, by0, by1, 0, bh, 'M_wood_dark', 'bookshelf')
    KEY['bookshelf'] = bpy.data.objects['bookshelf_back']
    levels = [0.05, 0.50, 0.95, 1.40, 1.85, bh - 0.03]
    for k, z in enumerate(levels):
        box_ext('bookshelf_board_%d' % k, bx0 + 0.02, bx1 - 0.01, by0 + 0.03, by1 - 0.03, z, z + 0.03, 'M_wood_dark', 'bookshelf')
    bms = {'M_book_a': bmesh.new(), 'M_book_b': bmesh.new(), 'M_book_c': bmesh.new()}
    mats = list(bms.keys())
    for k in range(len(levels) - 1):
        z0 = levels[k] + 0.03
        free = levels[k + 1] - z0
        y = by0 + 0.05
        while y < by1 - 0.06:
            wd = rnd.uniform(0.025, 0.055)
            hh = rnd.uniform(0.6, 0.92) * (free - 0.03)
            lean = rnd.random() < 0.06
            if y + wd > by1 - 0.05:
                break
            bm = bms[rnd.choice(mats)]
            bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((bx0 + 0.04 + 0.12, y + wd / 2, z0 + hh / 2)) @
                                  Matrix.Diagonal((0.23 - rnd.uniform(0, 0.03), wd, hh, 1.0)))
            y += wd + 0.002
            if rnd.random() < 0.08:
                y += rnd.uniform(0.05, 0.12)
    for m, bm in bms.items():
        _new('books_' + m[-1], bm, m, 'book')
    # 벽에 거는 액자 해도들
    def frame(name, loc, size, yaw=0.0):
        o = box(name + '_frame', (size[0], 0.025, size[1]), loc, 'M_wood_dark', 'framed_chart', rot=(0, 0, yaw))
        inn = (size[0] - 0.07, 0.006, size[1] - 0.07)
        # 안쪽 종이는 같은 방향으로 약간 앞으로
        nx, ny = -math.sin(yaw), math.cos(yaw)   # 로컬 +Y 쪽
        c = (loc[0] + nx * 0.014, loc[1] + ny * 0.014, loc[2])
        box(name + '_paper', inn, c, 'M_paper', 'framed_chart', rot=(0, 0, yaw), bevel=False)
        for i in range(4):
            q = rnd.uniform(-0.3, 0.3)
            cc = (c[0] + nx * 0.004 + math.cos(yaw) * q * size[0] * 0.6, c[1] + ny * 0.004 + math.sin(yaw) * q * size[0] * 0.6,
                  loc[2] + rnd.uniform(-0.4, 0.4) * size[1] * 0.6)
            box(name + '_ink%d' % i, (rnd.uniform(0.08, 0.2) * size[0] / 0.6, 0.002, 0.004), cc, 'M_ink', 'framed_chart',
                rot=(0, 0, yaw), bevel=False)
    # 북쪽 벽: 창 좌우
    frame('chart_n1', (0.75, RD - 0.013, 1.75), (0.7, 0.5))
    frame('chart_n2', (3.85, RD - 0.013, 1.65), (0.6, 0.8))
    # 동쪽 벽
    frame('chart_e1', (RW - 0.013, 0.85, 1.65), (0.9, 0.62), yaw=-math.pi / 2)
    frame('chart_e2', (RW - 0.013, 3.4, 1.7), (0.7, 0.5), yaw=-math.pi / 2)
    # 서쪽 벽: 서랍장 위, 두루마리 위
    frame('chart_w1', (0.013, 2.60, 1.75), (0.9, 0.62), yaw=math.pi / 2)
    frame('chart_w2', (0.013, 4.0, 1.9), (0.5, 0.7), yaw=math.pi / 2)
    # 동쪽 벽 뒷계단 문
    dy0, dy1 = 4.55, 5.45
    box_ext('backdoor_leaf', RW - 0.05, RW - 0.01, dy0, dy1, 0.0, 2.05, 'M_wood_light', 'back_door')
    KEY['back_door'] = bpy.data.objects['backdoor_leaf']
    box_ext('backdoor_casing_a', RW - 0.06, RW - 0.0, dy0 - 0.06, dy0, 0.0, 2.12, 'M_wood_dark', 'back_door')
    box_ext('backdoor_casing_b', RW - 0.06, RW - 0.0, dy1, dy1 + 0.06, 0.0, 2.12, 'M_wood_dark', 'back_door')
    box_ext('backdoor_casing_top', RW - 0.06, RW - 0.0, dy0 - 0.06, dy1 + 0.06, 2.05, 2.12, 'M_wood_dark', 'back_door')
    sph('backdoor_knob', 0.028, (RW - 0.08, dy0 + 0.1, 1.0), 'M_brass', 'back_door')
    # 곁탁자: 레모네이드 쟁반 + 얼음통 (동쪽 벽)
    sx, sy = 4.05, 1.55
    box('side_table_top', (0.5, 0.9, 0.035), (sx, sy, 0.735), 'M_wood_light', 'side_table')
    KEY['side_table'] = bpy.data.objects['side_table_top']
    for ix in (-1, 1):
        for iy in (-1, 1):
            box('side_table_leg_%d_%d' % (ix, iy), (0.045, 0.045, 0.72), (sx + ix * 0.2, sy + iy * 0.38, 0.36),
                'M_wood_dark', 'side_table')
    box('tray', (0.42, 0.30, 0.015), (sx - 0.02, sy - 0.2, 0.7575), 'M_wood_dark', 'tray')
    box('tray_lip_a', (0.42, 0.012, 0.025), (sx - 0.02, sy - 0.2 - 0.144, 0.77), 'M_wood_dark', 'tray')
    box('tray_lip_b', (0.42, 0.012, 0.025), (sx - 0.02, sy - 0.2 + 0.144, 0.77), 'M_wood_dark', 'tray')
    KEY['tray'] = bpy.data.objects['tray']
    cyl('pitcher', 0.055, 0.2, (sx - 0.1, sy - 0.2, 0.865), 'M_glass', 'lemonade_pitcher', r2=0.05, seg=20)
    cyl('pitcher_lemonade', 0.05, 0.14, (sx - 0.1, sy - 0.2, 0.835), 'M_lemonade', 'lemonade_pitcher', seg=20)
    for i in range(3):
        cyl('lemonade_glass%d' % i, 0.03, 0.09, (sx + 0.06 + i * 0.0, sy - 0.2 - 0.08 + i * 0.08, 0.805), 'M_glass',
            'lemonade_glass', r2=0.026, seg=14)
        cyl('lemonade_glass_fill%d' % i, 0.027, 0.05, (sx + 0.06 + i * 0.0, sy - 0.2 - 0.08 + i * 0.08, 0.79),
            'M_lemonade', 'lemonade_glass', seg=14)
    KEY['ice_bucket'] = cyl('ice_bucket', 0.095, 0.18, (sx - 0.02, sy + 0.25, 0.835), 'M_metal_dark', 'ice_bucket',
                            r2=0.11, seg=24)
    cyl('ice_bucket_water', 0.095, 0.01, (sx - 0.02, sy + 0.25, 0.915), 'M_water', 'ice_bucket', seg=24)
    for i in range(5):
        box('ice_cube%d' % i, (0.035, 0.035, 0.035), (sx - 0.02 + rnd.uniform(-0.05, 0.05), sy + 0.25 + rnd.uniform(-0.05, 0.05),
                                                       0.93 + rnd.uniform(0, 0.02)), 'M_glass', 'ice_bucket',
            rot=(rnd.random(), rnd.random(), rnd.random()))
    # 기증 명판 이젤 (남쪽을 향함)
    ex, ey, eyaw = 3.90, 3.95, math.radians(-25)
    er = empty('easel_root', (ex, ey, 0), 'easel_root', rot=(0, 0, eyaw))
    for sgn in (-1, 1):
        beam('easel_leg_front_%d' % sgn, (sgn * 0.26, -0.08, 0.0), (sgn * 0.20, 0.0, 1.45), 0.014, 'M_wood_light',
             'easel', seg=8, parent=er)
    beam('easel_leg_back', (0.0, 0.42, 0.0), (0.0, 0.06, 1.35), 0.014, 'M_wood_light', 'easel', seg=8, parent=er)
    box('easel_shelf', (0.6, 0.12, 0.025), (0, -0.03, 0.78), 'M_wood_light', 'easel', parent=er)
    KEY['plaque'] = box('donation_plaque', (0.46, 0.012, 0.32), (0, -0.05, 1.02), 'M_brass', 'donation_plaque',
                        parent=er)
    for k in range(4):
        box('plaque_line%d' % k, (0.32 - 0.04 * (k % 2), 0.004, 0.012), (0, -0.058, 1.1 - k * 0.055), 'M_ink',
            'donation_plaque', parent=er, bevel=False)
    KEY['easel'] = er
    # 휴지통 (동쪽, 제도대 곁)
    bx, by_ = 4.12, 3.20
    wb = cyl('wastebasket', 0.14, 0.34, (bx, by_, 0.17), 'M_wood_dark', 'wastebasket', r2=0.17, seg=20, caps=False)
    sm = wb.modifiers.new('Solid', 'SOLIDIFY')
    sm.thickness = 0.012
    cyl('wastebasket_bottom', 0.14, 0.012, (bx, by_, 0.006), 'M_wood_dark', 'wastebasket', seg=20)
    KEY['wastebasket'] = wb
    for i in range(4):
        sph('crumpled_paper%d' % i, 0.06, (bx + rnd.uniform(-0.05, 0.05), by_ + rnd.uniform(-0.05, 0.05),
                                           0.3 + rnd.uniform(0, 0.04)), 'M_paper', 'crumpled_paper',
            scale=(1, rnd.uniform(0.8, 1.1), rnd.uniform(0.7, 1.0)), seg=8)
    # 창가 젖은 바닥(열린 창 비)
    KEY['wet_floor'] = cyl('wet_floor_main', 0.55, 0.003, (3.3, 4.35, 0.0075), 'M_water', 'wet_floor', scale=(1.2, 0.5, 1),
                           seg=28)
    cyl('wet_floor_b', 0.3, 0.003, (3.7, 4.40, 0.0075), 'M_water', 'wet_floor', scale=(1, 0.7, 1), seg=20)
    cyl('wet_floor_dais', 0.35, 0.003, (3.2, RD - 0.35, STEP2_H + 0.0015), 'M_water', 'wet_floor', scale=(1.3, 0.6, 1),
        seg=24)
    # 천장 매달린 등 (진열함 위)
    hx, hy = 2.05, 3.2
    beam('hanglamp_cord', (hx, hy, RH), (hx, hy, 2.27), 0.006, 'M_metal_dark', 'hanging_lamp', seg=6)
    KEY['hanging_lamp'] = cyl('hanglamp_shade', 0.22, 0.17, (hx, hy, 2.18), 'M_brass', 'hanging_lamp', r2=0.06, seg=28,
                              caps=False)
    sph('hanglamp_bulb', 0.045, (hx, hy, 2.1), 'M_emit_lamp', 'lamp_bulb', seg=16)
    cyl('ceiling_rose', 0.07, 0.03, (hx, hy, RH - 0.015), 'M_wood_dark', 'hanging_lamp', seg=16, hide_tp=1)
    # 벽 장식 소품: 두 번째 두루마리 + 수평선 눈금자
    box('ruler', (0.5, 0.04, 0.008), (0.30, 1.97, 0.995), 'M_wood_light', 'instrument')
    # 복도 : 괘종시계
    cx_, cy_ = 0.90, -1.375 + 0.0
    ck_y0 = -1.40
    box_ext('clock_base', cx_ - 0.24, cx_ + 0.24, ck_y0, ck_y0 + 0.36, 0, 0.55, 'M_wood_dark', 'grandfather_clock', part='base')
    box_ext('clock_waist', cx_ - 0.19, cx_ + 0.19, ck_y0 + 0.04, ck_y0 + 0.32, 0.55, 1.45, 'M_wood_dark',
            'grandfather_clock', part='waist')
    box_ext('clock_hood', cx_ - 0.23, cx_ + 0.23, ck_y0 + 0.02, ck_y0 + 0.34, 1.45, 2.05, 'M_wood_dark',
            'grandfather_clock', part='hood')
    box_ext('clock_crown', cx_ - 0.25, cx_ + 0.25, ck_y0, ck_y0 + 0.36, 2.05, 2.14, 'M_wood_dark', 'grandfather_clock',
            part='crown')
    KEY['clock'] = bpy.data.objects['clock_hood']
    face_y = ck_y0 + 0.34
    cyl('clock_face', 0.15, 0.012, (cx_, face_y + 0.006, 1.75), 'M_paper', 'grandfather_clock', rot=(math.pi / 2, 0, 0),
        seg=32, part='face')
    cyl('clock_rim', 0.16, 0.016, (cx_, face_y + 0.004, 1.75), 'M_brass', 'grandfather_clock', rot=(math.pi / 2, 0, 0),
        seg=32, part='rim')
    box('clock_hand_h', (0.008, 0.004, 0.1), (cx_ + 0.03, face_y + 0.015, 1.78), 'M_ink', 'grandfather_clock',
        rot=(0, 0.9, 0), bevel=False)
    box('clock_hand_m', (0.006, 0.004, 0.13), (cx_, face_y + 0.018, 1.79), 'M_ink', 'grandfather_clock', bevel=False)
    box('clock_door_glass', (0.18, 0.006, 0.6), (cx_, ck_y0 + 0.327, 1.0), 'M_glass', 'grandfather_clock',
        bevel=False, part='glass')
    cyl('clock_pendulum', 0.055, 0.006, (cx_, ck_y0 + 0.30, 0.78), 'M_brass', 'grandfather_clock',
        rot=(math.pi / 2, 0, 0), seg=20, part='pendulum')
    # 발판 (복도)
    st = (1.65, -0.80)
    for i in (-1, 1):
        for j in (-1, 1):
            box('stool_leg_%d_%d' % (i, j), (0.03, 0.03, 0.2), (st[0] + i * 0.17, st[1] + j * 0.12, 0.1), 'M_wood_light',
                'step_stool')
    KEY['step_stool'] = box('stool_top', (0.42, 0.32, 0.03), (st[0], st[1], 0.215), 'M_wood_light', 'step_stool')
    box('stool_step', (0.42, 0.14, 0.025), (st[0], st[1] - 0.04, 0.11), 'M_wood_light', 'step_stool')
    # 벽 전화 (복도 서쪽 끝 벽)
    px, py, pz = -0.3, -0.70, 1.42
    box('phone_body', (0.1, 0.16, 0.28), (px + 0.05, py, pz), 'M_metal_dark', 'wall_phone')
    KEY['wall_phone'] = bpy.data.objects['phone_body']
    box('phone_board', (0.02, 0.2, 0.34), (px + 0.01, py, pz), 'M_wood_dark', 'wall_phone')
    cyl('phone_bell_a', 0.035, 0.03, (px + 0.1, py - 0.045, pz + 0.12), 'M_brass', 'wall_phone', rot=(0, math.pi / 2, 0), seg=14)
    cyl('phone_bell_b', 0.035, 0.03, (px + 0.1, py + 0.045, pz + 0.12), 'M_brass', 'wall_phone', rot=(0, math.pi / 2, 0), seg=14)
    beam('phone_handset', (px + 0.13, py + 0.11, pz + 0.03), (px + 0.13, py + 0.11, pz - 0.12), 0.015, 'M_metal_dark',
         'wall_phone', seg=8)
    box('phone_pad', (0.004, 0.09, 0.07), (px + 0.105, py, pz - 0.16), 'M_paper', 'phone_note')
    KEY['phone_note'] = bpy.data.objects['phone_pad']
    # 책상 위 소품 일부: 놋쇠 기구 또 하나(곁탁자 쪽 선반)
    cyl('brass_scope', 0.025, 0.2, (0.28, 1.93, 1.07), 'M_brass', 'brass_instrument', rot=(math.pi / 2, 0, 0.5), seg=14)


# ------------------------------------------------------------------ 바깥(밤바다)
def build_outside():
    ys = RD + WT
    # 벼랑
    KEY['cliff'] = box_ext('cliff', -6, 12, ys, ys + 3.5, -14, -0.6, 'M_rock', 'cliff', bevel=False, hide_tp=0)
    box_ext('cliff_shelf', -6, 12, ys + 3.5, ys + 8.5, -14, -3.5, 'M_rock', 'cliff', bevel=False)
    # 바다
    KEY['sea'] = box_ext('sea', -400, 400, ys + 3, ys + 600, -14.2, -14.0, 'M_sea', 'sea', bevel=False)
    # 등대
    lx, ly = -70, 330
    cyl('lighthouse_rock', 14, 8, (lx, ly, -10), 'M_rock', 'lighthouse', r2=8, seg=14)
    cyl('lighthouse_tower', 3.2, 26, (lx, ly, 7), 'M_paper', 'lighthouse', r2=2.1, seg=16)
    cyl('lighthouse_lantern', 2.0, 4, (lx, ly, 22), 'M_emit_lamp', 'lighthouse_lamp', seg=14)
    KEY['lighthouse_lamp'] = bpy.data.objects['lighthouse_lantern']


# ------------------------------------------------------------------ 광원 앵커
def build_anchors():
    cx = (WIN_X0 + WIN_X1) / 2
    a = {}
    a['L_lamp_desk'] = empty('L_lamp_desk', (0.29, 3.30, 1.335), 'light_anchor', kind='SPHERE', size=0.06,
                             kind_hint='point', color=(1.0, 0.72, 0.4), power_hint_w=40)
    a['L_lamp_hang'] = empty('L_lamp_hang', (2.05, 3.2, 2.10), 'light_anchor', kind='SPHERE', size=0.06,
                             kind_hint='point', color=(1.0, 0.75, 0.45), power_hint_w=60)
    a['L_window'] = empty('L_window', (cx, RD + 1.2, 1.9), 'light_anchor', kind='SINGLE_ARROW', size=0.5,
                          kind_hint='area 1.8x1.8', color=(0.5, 0.65, 0.9), power_hint_w=120)
    aim(a['L_window'], (cx - 0.2, 3.2, 0.9))
    a['L_door'] = empty('L_door', (0.9, -0.75, 1.75), 'light_anchor', kind='SINGLE_ARROW', size=0.4,
                        kind_hint='area 0.9x1.6 (corridor spill)', color=(0.9, 0.8, 0.6), power_hint_w=40)
    aim(a['L_door'], (1.7, 3.0, 0.5))
    a['L_lighthouse'] = empty('L_lighthouse', (-70, 330, 24), 'light_anchor', kind='SPHERE', size=3.0,
                              kind_hint='spot, sweeps; aim at window', color=(1.0, 0.95, 0.8), power_hint_w=20000)
    aim(a['L_lighthouse'], (cx, RD, 1.8))
    KEY['anchors'] = a


# ------------------------------------------------------------------ 인물
def _fig_part(parent, name, kind, part, **kw):
    pass


def make_figure(kind, name, H, spot, face_toward, faces=True):
    """kind: 'detective' | 'maya'. spot=(x,y[,z]). 각 몸 부위 = 오브젝트 하나, role=figure_<kind>, part=부위."""
    role = 'figure_' + kind
    x, y = spot[0], spot[1]
    z0 = spot[2] if len(spot) > 2 else floor_z(x, y)
    dx, dy = face_toward[0] - x, face_toward[1] - y
    yaw = math.atan2(-dx, dy)
    root = empty('FIG_' + name, (x, y, z0), role + '_root', rot=(0, 0, yaw), kind='ARROWS', size=0.25,
                 height_m=H)
    P = dict(parent=root, part=None)

    def add(o, part):
        o['part'] = part
        o['role'] = role
        o['figure'] = name
        return o

    if kind == 'detective':
        h = H / 5.75
        zc = H - 0.22 * h - 0.44 * h
        add(sph(name + '_head', 0.42 * h, (0, 0, zc), 'M_skin', role, scale=(0.95, 1.0, 1.08), parent=root), 'head')
        add(cyl(name + '_hat_crown', 0.45 * h, 0.5 * h, (0, 0, H - 0.25 * h), 'M_hat', role, seg=20, parent=root), 'hat')
        add(cyl(name + '_hat_brim', 0.80 * h, 0.04 * h, (0, 0.04 * h, H - 0.48 * h), 'M_hat', role, seg=28, parent=root), 'hat_brim')
        add(cyl(name + '_hat_band', 0.465 * h, 0.1 * h, (0, 0, H - 0.4 * h), 'M_scarf', role, seg=20, parent=root), 'hat_band')
        add(cyl(name + '_neck', 0.14 * h, 0.3 * h, (0, 0, H - 1.13 * h), 'M_skin', role, seg=12, parent=root), 'neck')
        add(torus(name + '_scarf', 0.22 * h, 0.1 * h, (0, 0, H - 1.16 * h), 'M_scarf', role, parent=root, ns=24, nm=8), 'scarf')
        add(box(name + '_scarf_tail', (0.17 * h, 0.06 * h, 0.95 * h), (0.14 * h, 0.30 * h, H - 1.75 * h), 'M_scarf', role,
                parent=root), 'scarf_tail')
        add(box(name + '_coat_chest', (1.08 * h, 0.58 * h, 1.45 * h), (0, 0, H - 1.9 * h), 'M_fabric_coat', role,
                parent=root), 'coat_chest')
        add(cyl(name + '_coat_skirt', 0.68 * h, 1.7 * h, (0, 0, 2.65 * h), 'M_fabric_coat', role, r2=0.50 * h, seg=24,
                scale=(1.0, 0.82, 1.0), parent=root), 'coat_skirt')
        for sgn, nm in ((-1, 'l'), (1, 'r')):
            add(beam(name + '_upperarm_' + nm, (sgn * 0.62 * h, 0, H - 1.35 * h), (sgn * 0.68 * h, 0.03 * h, H - 2.55 * h),
                     0.15 * h, 'M_fabric_coat', role, r2=0.13 * h, seg=12, parent=root), 'upper_arm_' + nm)
            add(beam(name + '_forearm_' + nm, (sgn * 0.68 * h, 0.03 * h, H - 2.55 * h), (sgn * 0.70 * h, 0.08 * h, H - 3.55 * h),
                     0.13 * h, 'M_fabric_coat', role, r2=0.11 * h, seg=12, parent=root), 'forearm_' + nm)
            add(sph(name + '_hand_' + nm, 0.13 * h, (sgn * 0.70 * h, 0.08 * h, H - 3.68 * h), 'M_skin', role, seg=12,
                    parent=root), 'hand_' + nm)
            add(beam(name + '_leg_' + nm, (sgn * 0.22 * h, 0, 2.7 * h), (sgn * 0.22 * h, 0, 0.3 * h), 0.18 * h, 'M_fabric_trousers',
                     role, r2=0.12 * h, seg=12, parent=root), 'leg_' + nm)
            add(box(name + '_shoe_' + nm, (0.3 * h, 0.66 * h, 0.28 * h), (sgn * 0.22 * h, 0.12 * h, 0.14 * h), 'M_shoe', role,
                    parent=root), 'shoe_' + nm)
        eye_z = zc - 0.03 * h
        fy = 0.40 * h
    else:
        h = H / 5.6
        zc = H - 0.05 * h - 0.5 * h
        add(sph(name + '_head', 0.40 * h, (0, 0, zc), 'M_skin', role, scale=(0.95, 1.0, 1.2), parent=root), 'head')
        add(sph(name + '_hair', 0.44 * h, (0, -0.05 * h, zc + 0.08 * h), 'M_hair', role, scale=(1.0, 1.0, 1.0), parent=root),
            'hair')
        add(sph(name + '_hair_bun', 0.19 * h, (0, -0.38 * h, zc + 0.36 * h), 'M_hair', role, seg=16, parent=root), 'hair_bun')
        add(cyl(name + '_neck', 0.13 * h, 0.28 * h, (0, 0, H - 1.12 * h), 'M_skin', role, seg=12, parent=root), 'neck')
        add(box(name + '_blouse', (0.95 * h, 0.5 * h, 1.3 * h), (0, 0, H - 1.85 * h), 'M_shirt', role, parent=root),
            'blouse')
        add(box(name + '_apron_bib', (0.62 * h, 0.04 * h, 0.95 * h), (0, 0.27 * h, H - 1.9 * h), 'M_fabric_apron', role,
                parent=root), 'apron_bib')
        add(cyl(name + '_skirt', 0.60 * h, 1.7 * h, (0, 0, 2.55 * h), 'M_skirt', role, r2=0.44 * h, seg=24,
                scale=(1.0, 0.85, 1.0), parent=root), 'skirt')
        add(box(name + '_apron', (0.80 * h, 0.04 * h, 1.45 * h), (0, 0.46 * h, 2.5 * h), 'M_fabric_apron', role,
                parent=root), 'apron')
        for sgn, nm in ((-1, 'l'), (1, 'r')):
            add(beam(name + '_upperarm_' + nm, (sgn * 0.55 * h, 0, H - 1.35 * h), (sgn * 0.60 * h, 0.04 * h, H - 2.4 * h),
                     0.12 * h, 'M_shirt', role, r2=0.11 * h, seg=12, parent=root), 'upper_arm_' + nm)
            add(beam(name + '_forearm_' + nm, (sgn * 0.60 * h, 0.04 * h, H - 2.4 * h), (sgn * 0.64 * h, 0.12 * h, H - 3.3 * h),
                     0.10 * h, 'M_skin', role, r2=0.085 * h, seg=12, parent=root), 'forearm_' + nm)
            add(sph(name + '_hand_' + nm, 0.1 * h, (sgn * 0.64 * h, 0.12 * h, H - 3.42 * h), 'M_skin', role, seg=12,
                    parent=root), 'hand_' + nm)
            add(beam(name + '_leg_' + nm, (sgn * 0.17 * h, 0, 1.9 * h), (sgn * 0.17 * h, 0, 0.3 * h), 0.12 * h,
                     'M_fabric_trousers', role, r2=0.09 * h, seg=12, parent=root), 'leg_' + nm)
            add(box(name + '_shoe_' + nm, (0.27 * h, 0.58 * h, 0.26 * h), (sgn * 0.17 * h, 0.1 * h, 0.13 * h), 'M_shoe', role,
                    parent=root), 'shoe_' + nm)
        eye_z = zc - 0.02 * h
        fy = 0.39 * h
    # 단순한 얼굴: 점 눈 둘 + 눈썹 선 둘
    face_objs = []
    for sgn, nm in ((-1, 'l'), (1, 'r')):
        e = add(sph(name + '_eye_' + nm, 0.045 * h, (sgn * 0.16 * h, fy - 0.01 * h, eye_z), 'M_face', role, seg=10,
                    parent=root), 'face_eye_' + nm)
        b = add(box(name + '_brow_' + nm, (0.15 * h, 0.02 * h, 0.028 * h), (sgn * 0.16 * h, fy - 0.005 * h, eye_z + 0.11 * h),
                    'M_face', role, rot=(0, -sgn * 0.25, 0), parent=root, bevel=False), 'face_brow_' + nm)
        for o in (e, b):
            o['face'] = 1
            face_objs.append(o)
    if not faces:
        for o in face_objs:
            o.hide_render = True
            o.hide_viewport = True
    return root


def set_faces(visible=True):
    for o in bpy.data.objects:
        if o.get('face'):
            o.hide_render = not visible
            o.hide_viewport = not visible


def silhouette(height_m, spot, name=None):
    """평범한 서 있는 실루엣 하나(메시 1개). spot=(x,y[,z]) z 생략 시 그 자리의 바닥(창가 단이면 단 높이)."""
    x, y = spot[0], spot[1]
    z0 = spot[2] if len(spot) > 2 else floor_z(x, y)
    h = height_m
    bm = bmesh.new()
    hr = 0.105 * h / 1.7
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=hr,
                              matrix=Matrix.Translation((0, 0, h - hr)) @ Matrix.Diagonal((0.9, 0.9, 1.0, 1)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=20, radius1=0.17 * h / 1.7, radius2=0.205 * h / 1.7,
                          depth=0.74 * h, matrix=Matrix.Translation((0, 0, 0.5 * h - 0.0)) @ Matrix.Diagonal((1.0, 0.7, 1.0, 1)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=0.05 * h / 1.7, radius2=0.06 * h / 1.7,
                          depth=0.09 * h, matrix=Matrix.Translation((0, 0, h - 2 * hr - 0.02)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=14, radius1=0.12 * h / 1.7, radius2=0.12 * h / 1.7,
                          depth=0.5 * h, matrix=Matrix.Translation((0, 0, 0.25 * h)) @ Matrix.Diagonal((1.0, 0.7, 1.0, 1)))
    o = _new(name or 'SIL_%d_%.2f' % (int(h * 100), h), bm, 'M_silhouette', 'silhouette', (x, y, z0), (0, 0, 0), 0,
             smooth=True, height_m=h)
    return o


# ------------------------------------------------------------------ 서는 자리
def stand_spots():
    """이름 있는 바닥 점 (x,y,z=바닥 높이). 눈 높이는 호출 쪽에서 더한다."""
    def p(x, y):
        return (x, y, floor_z(x, y))
    return {
        'door': p(0.75, 0.05),                 # 1인칭 카메라가 서는 곳(복도문 바로 안쪽, 경첩 쪽)
        'corridor_clock': p(*CLOCK_SPOT),      # 복도 괘종시계 앞(한나가 서는 곳). 문 가운데 정면
        'corridor_stool': p(1.65, -0.80),
        'globe': p(GLOBE_C[0] + 0.0, GLOBE_C[1] + 0.55),   # 지구의 북쪽(진열함 쪽) 옆
        'case_south': p(CASE_C[0], CASE_C[1] - CASE_L / 2 - 0.45),
        'case_west': p(CASE_C[0] - CASE_W / 2 - 0.5, CASE_C[1]),
        'drafting_south': p(2.7, CASE_C[1] - 0.95),
        'drafting_east': p(3.55, CASE_C[1] + 0.1),
        'dais_front': p(2.1, RD - 1.4),
        'dais_top': p(*DAIS_SPOT),
        'dais_tele': p(TELE_C[0] - 0.55, TELE_C[1] - 0.15),
        'side_table': p(3.6, 1.55),
        'easel': p(3.5, 3.6),
        'backdoor': p(3.85, 5.0),
        'detective_tp': p(1.90, 0.30),         # tp 에서 탐정이 서는 곳(문 동쪽 벽 곁, 시계에 안 가리는 자리)
        'maya_tp': p(2.75, 4.35),              # 제도대 북쪽 가장자리 곁(탁자를 향해)
    }


# ------------------------------------------------------------------ 빌드
def build(bevel=0.004, faces=True):
    """장면을 처음부터 만든다. 반환: 핵심 오브젝트 dict."""
    global COLL, BEV, KEY
    bpy.ops.wm.read_factory_settings(use_empty=True)
    KEY = {}
    BEV = bevel
    sc = bpy.context.scene
    COLL = bpy.data.collections.new('ROOM')
    sc.collection.children.link(COLL)
    make_materials()
    build_shell()
    build_case()
    build_globe()
    build_drafting()
    build_telescope()
    build_furniture()
    build_outside()
    build_anchors()
    S = stand_spots()
    KEY['detective'] = make_figure('detective', 'detective', 1.76, S['detective_tp'], (1.9, 3.2), faces)
    KEY['maya'] = make_figure('maya', 'maya', 1.65, S['maya_tp'], (2.75, 3.2), faces)
    # 월드: 어두운 남색(스타일이 덮어쓴다)
    w = bpy.data.worlds.new('World')
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.012, 0.018, 0.035, 1)
    bg.inputs['Strength'].default_value = 1.0
    sc.world = w
    # 벽/천장 오브젝트 레이어 정보
    KEY['stand_spots'] = S
    # 같은 이름 role 별 인덱스
    KEY['by_role'] = {}
    for o in bpy.data.objects:
        r = o.get('role')
        if r:
            KEY['by_role'].setdefault(r, []).append(o)
    return KEY


# ------------------------------------------------------------------ 카메라 / 가시성
def hide_for_view(view):
    """view: 'fp' | 'tp' | None. tp 는 가까운 벽(남쪽)·복도 벽/천장·천장을 숨기고, fp 는 탐정(=카메라 주인)과 스테이지 받침을 숨긴다."""
    for o in bpy.data.objects:
        if o.type == 'CAMERA' or o.type == 'LIGHT':
            continue
        hide = False
        if view == 'tp' and o.get('hide_tp'):
            hide = True
        if view == 'fp':
            if o.get('hide_fp') or o.get('role') == 'figure_detective':
                hide = True
        if o.get('face') and not KEY.get('faces_on', True):
            hide = True
        o.hide_render = hide
        o.hide_viewport = hide
    bpy.context.view_layer.update()


def set_camera(view):
    """view 'fp' 또는 'tp'. 카메라 오브젝트 'CAM' 을 만들거나 재사용한다(세로 9:16, sensor_fit VERTICAL)."""
    sc = bpy.context.scene
    cam = bpy.data.objects.get('CAM')
    if cam is None:
        cd = bpy.data.cameras.new('CAM')
        cam = bpy.data.objects.new('CAM', cd)
        COLL.objects.link(cam)
    cd = cam.data
    cd.sensor_fit = 'VERTICAL'
    cd.sensor_height = 36.0
    cd.clip_start = 0.05
    cd.clip_end = 2000
    if view == 'fp':
        s = stand_spots()['door']
        cam.location = (s[0], s[1], s[2] + FP_EYE)
        cd.lens = 18.0 / math.tan(math.radians(FP_VFOV / 2))
        aim(cam, (2.86, 4.58, 1.65))
    elif view == 'tp':
        t = Vector(TP['target'])
        pitch, yaw = math.radians(TP['pitch']), math.radians(TP['yaw'])
        hx, hy = -math.sin(yaw), math.cos(yaw)        # 카메라가 바라보는 수평 방향
        d = TP['dist']
        cam.location = (t.x - d * math.cos(pitch) * hx, t.y - d * math.cos(pitch) * hy, t.z + d * math.sin(pitch))
        cd.lens = TP['lens']
        aim(cam, t)
    else:
        raise ValueError(view)
    sc.camera = cam
    cam['view'] = view
    return cam


# ------------------------------------------------------------------ 렌더
def setup_cycles(samples=64, w=900, h=1600, device='CUDA', denoise=True):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    cyc = sc.cycles
    if device == 'CUDA':
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type = 'CUDA'
        pr.get_devices()
        ok = False
        for d in pr.devices:
            d.use = (d.type == 'CUDA')
            ok = ok or d.use
        cyc.device = 'GPU' if ok else 'CPU'
    else:
        cyc.device = 'CPU'
    cyc.samples = samples
    cyc.use_denoising = denoise
    if denoise:
        try:
            cyc.denoiser = 'OPENIMAGEDENOISE'
        except Exception:
            pass
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.film_transparent = False
    cyc.max_bounces = 6
    return sc


def render_to(path):
    sc = bpy.context.scene
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


# ------------------------------------------------------------------ 시선 검사
def _ray_vis(eye, target, tol=0.03):
    sc = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    e, t = Vector(eye), Vector(target)
    d = t - e
    L = d.length
    d.normalize()
    hit, loc, nrm, idx, obj, mt = sc.ray_cast(dg, e, d, distance=L + 0.05)
    if not hit:
        return True, None
    if (loc - e).length >= L - tol:
        return True, None
    return False, obj


def _ray_next(origin, direction):
    sc = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    hit, loc, nrm, idx, obj, mt = sc.ray_cast(dg, Vector(origin), Vector(direction).normalized(), distance=60)
    return (obj, loc) if hit else (None, None)


def _dist_line(o, t, c):
    o, t, c = Vector(o), Vector(t), Vector(c)
    d = (t - o).normalized()
    oc = c - o
    return (oc - d * oc.dot(d)).length


def check_sightlines(verbose=True):
    """(a)(b)(c) 시선 검사. 반환: dict. 출력은 한국어."""
    saved = [(o, o.hide_render, o.hide_viewport) for o in bpy.data.objects]
    # 모든 것 보이게, 인물은 가린다(측정은 건축·가구만으로)
    for o in bpy.data.objects:
        hide = o.get('role') in ('figure_detective', 'figure_maya', 'silhouette')
        o.hide_render = hide
        o.hide_viewport = hide
    bpy.context.view_layer.update()
    res = {}
    sx, sy, sz = stand_spots()['corridor_clock']
    cx, cy = CASE_C
    pts = []
    for i in range(7):
        for j in range(5):
            pts.append((cx - CASE_W / 2 + CASE_W * i / 6, cy - CASE_L / 2 + CASE_L * j / 4, CASE_TOP + 0.02))
    hands = [(cx + dx, cy + dy, 0.92) for dx in (-0.2, 0, 0.2) for dy in (-0.3, 0, 0.3)]
    out = []

    def vis_count(eyez, ps):
        eye = (sx, sy, eyez)
        v = 0
        blockers = {}
        for p in ps:
            ok, ob = _ray_vis(eye, p)
            if ok:
                v += 1
            elif ob is not None:
                blockers[ob.name] = blockers.get(ob.name, 0) + 1
        return v, blockers

    v_top42, b42 = vis_count(1.42, pts)
    v_hand42, bh42 = vis_count(1.42, hands)
    v_top65, b65 = vis_count(1.65, pts)
    v_hand65, bh65 = vis_count(1.65, hands)
    # 구 단독 여유(해석식)
    gc = (GLOBE_C[0], GLOBE_C[1], GLOBE_Z)
    block_margin = min(GLOBE_R - _dist_line((sx, sy, 1.42), p, gc) for p in pts + hands)
    clear_margin = max(_dist_line((sx, sy, 1.65), p, gc) - GLOBE_R for p in pts)
    # 창가 단 사람: 한나 눈에서 가슴·머리가 보이는가
    dz = floor_z(*DAIS_SPOT)
    sil = silhouette(1.65, DAIS_SPOT, 'SIL_check')
    sil.hide_render = True
    sil.hide_viewport = True
    chest = (DAIS_SPOT[0], DAIS_SPOT[1], dz + 1.20)
    head = (DAIS_SPOT[0], DAIS_SPOT[1], dz + 1.65 - 0.05)
    c_ok, _ = _ray_vis((sx, sy, 1.42), chest)
    h_ok, _ = _ray_vis((sx, sy, 1.42), head)
    res['a'] = dict(top_visible_1_42=v_top42, hand_visible_1_42=v_hand42, n_top=len(pts), n_hand=len(hands),
                    dais_chest_visible=c_ok, dais_head_visible=h_ok, globe_block_margin_cm=round(block_margin * 100, 1),
                    blockers_top=b42)
    res['b'] = dict(top_visible_1_65=v_top65, hand_visible_1_65=v_hand65, n_top=len(pts), clear_margin_cm=round(clear_margin * 100, 1),
                    blockers_top=b65)
    # (c) 가로대
    ey = Vector((sx, sy, 1.42))
    plane_y = RD + 0.03          # 가로대 앞면 (y)
    crow = {}
    for hgt in (1.65, 1.84, 1.88):
        top = Vector((DAIS_SPOT[0], DAIS_SPOT[1], dz + hgt))
        d = top - ey
        k = (plane_y - ey.y) / d.y
        zl = ey.z + d.z * k
        xl = ey.x + d.x * k
        lo = CROSS_Z - CROSS_T / 2
        hi = CROSS_Z + CROSS_T / 2
        # 머리 위쪽 선 뒤에 무엇이 있는가
        ob, loc = _ray_next(top + d.normalized() * 0.02, d)
        what = (ob.get('role') + ('/' + str(ob.get('part')) if ob.get('part') else '')) if ob else 'none'
        if zl < lo:
            rel = 'BELOW  (to crossbar bottom %.1f cm)' % ((lo - zl) * 100)
        elif zl > hi:
            rel = 'ABOVE  (over crossbar top %.1f cm)' % ((zl - hi) * 100)
        else:
            rel = 'ON crossbar'
        crow[hgt] = dict(head_top_z=round(dz + hgt, 3), line_z_at_window=round(zl, 3), x_at_window=round(xl, 3), rel=rel, behind=what)
    res['c'] = crow
    res['c_margin_cm'] = dict(
        below_1_65=round((CROSS_Z - CROSS_T / 2 - crow[1.65]['line_z_at_window']) * 100, 1),
        above_1_84=round((crow[1.84]['line_z_at_window'] - (CROSS_Z + CROSS_T / 2)) * 100, 1),
        above_1_88=round((crow[1.88]['line_z_at_window'] - (CROSS_Z + CROSS_T / 2)) * 100, 1))
    bpy.data.objects.remove(sil, do_unlink=True)
    for o, hr, hv in saved:
        try:
            o.hide_render, o.hide_viewport = hr, hv
        except ReferenceError:
            pass
    bpy.context.view_layer.update()
    # 성공 판정
    ok_a = (v_top42 == 0 and v_hand42 == 0 and c_ok and h_ok)
    ok_b = v_top65 >= 1
    ok_c = (crow[1.65]['rel'].startswith('BELOW') and crow[1.84]['rel'].startswith('ABOVE') and crow[1.88]['rel'].startswith('ABOVE'))
    res['ok'] = dict(a=ok_a, b=ok_b, c=ok_c)
    if verbose:
        print('==== check_sightlines ====')
        print('stand spot (corridor_clock) = (%.2f, %.2f)' % (sx, sy))
        print('globe: center (%.2f, %.2f), sphere R %.2f, center z %.2f, top %.2f m' % (GLOBE_C[0], GLOBE_C[1], GLOBE_R, GLOBE_Z, GLOBE_Z + GLOBE_R))
        gl = [o for o in bpy.data.objects if o.get('role') == 'globe']
        zmax = max((o.matrix_world @ Vector(c)).z for o in gl for c in o.bound_box)
        print('globe assembly highest point (bbox) = %.3f m' % zmax)
        print('case top z %.2f, case %.2fx%.2f at (%.2f,%.2f); dais step2 h %.2f; crossbar z %.3f..%.3f' %
              (CASE_TOP, CASE_W, CASE_L, cx, cy, STEP2_H, CROSS_Z - CROSS_T / 2, CROSS_Z + CROSS_T / 2))
        print('(a) Hannah eye 1.42: case-top visible %d/%d, hand-above visible %d/%d  -> %s' %
              (v_top42, len(pts), v_hand42, len(hands), 'OK hidden' if v_top42 == 0 and v_hand42 == 0 else 'FAIL'))
        print('    dais person from 1.42: chest visible=%s head visible=%s  | globe-only blocking margin %.1f cm  blockers=%s' %
              (c_ok, h_ok, block_margin * 100, b42))
        print('(b) Detective eye 1.65: case-top visible %d/%d, hand-above %d/%d -> %s (best clearance over globe %.1f cm)' %
              (v_top65, len(pts), v_hand65, len(hands), 'OK' if ok_b else 'FAIL', clear_margin * 100))
        for hgt, r in crow.items():
            print('(c) eye 1.42 -> head top of %.2f m person on dais (z=%.2f): crosses window plane at z=%.3f x=%.2f : %s ; ray continues to %s' %
                  (hgt, r['head_top_z'], r['line_z_at_window'], r['x_at_window'], r['rel'], r['behind']))
        print('RESULT a=%s b=%s c=%s' % (ok_a, ok_b, ok_c))
    return res


# ------------------------------------------------------------------ 점토 미리보기(단독 실행)
def clay_materials():
    for m in bpy.data.materials:
        if not m.get('placeholder'):
            continue
        b = m.node_tree.nodes.get('Principled BSDF')
        if b is None:
            continue
        rgb = PAL.get(m.name, ((0.5, 0.5, 0.5), 0.8, 0.0))[0]
        lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
        g = 0.30 + 0.55 * min(1.0, lum * 1.6) ** 0.7
        b.inputs['Base Color'].default_value = (g, g, g * 1.0, 1)
        b.inputs['Roughness'].default_value = 0.85
        b.inputs['Metallic'].default_value = 0.0
        b.inputs['Alpha'].default_value = 1.0
        if m.name in GLASSY:
            b.inputs['Base Color'].default_value = (0.8, 0.85, 0.9, 1)
            b.inputs['Alpha'].default_value = 0.22
        if m.name in EMISSIVE:
            b.inputs['Base Color'].default_value = (1, 0.95, 0.8, 1)
            b.inputs['Emission Color'].default_value = (1, 0.9, 0.7, 1)
            b.inputs['Emission Strength'].default_value = 4.0
        if m.name == 'M_water':
            b.inputs['Base Color'].default_value = (0.2, 0.22, 0.25, 1)
            b.inputs['Roughness'].default_value = 0.1
        if m.name in ('M_sea', 'M_rock', 'M_stage'):
            b.inputs['Base Color'].default_value = (0.12, 0.13, 0.15, 1)


def neutral_lights(view):
    sc = bpy.context.scene
    w = sc.world
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.58, 0.62, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35
    def area(name, loc, size, energy, target=None):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.size = size
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        sc.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (0, 0, 0)
        if target:
            aim(lo, target)
        return lo
    if view == 'fp':
        area('pv_ceiling', (2.2, 2.9, 2.9), 3.5, 70, (2.2, 2.9, 0))
        area('pv_door', (0.9, -0.7, 2.0), 1.2, 12, (1.5, 3.4, 0.8))
    else:
        area('pv_top', (2.0, 2.3, 6.5), 7.0, 420, (2.0, 2.3, 0))
        area('pv_front', (3.0, -6.0, 5.0), 5.0, 120, (2.0, 2.5, 0.8))
    for o in bpy.data.objects:   # 인물이 점토라 색이 같아지니 약간의 대비를 위해 인물만 살짝 어둡게
        pass


# ------------------------------------------------------------------ 단독 실행
def _args():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    a = dict(view='fp', out=None, samples=48, w=900, h=1600, check=False, cpu=False, faces=True, save=None)
    i = 0
    while i < len(argv):
        k = argv[i]
        if k == '--view':
            a['view'] = argv[i + 1]; i += 2
        elif k == '--out':
            a['out'] = argv[i + 1]; i += 2
        elif k == '--samples':
            a['samples'] = int(argv[i + 1]); i += 2
        elif k == '--w':
            a['w'] = int(argv[i + 1]); i += 2
        elif k == '--h':
            a['h'] = int(argv[i + 1]); i += 2
        elif k == '--save':
            a['save'] = argv[i + 1]; i += 2
        elif k == '--check':
            a['check'] = True; i += 1
        elif k == '--cpu':
            a['cpu'] = True; i += 1
        elif k == '--no-faces':
            a['faces'] = False; i += 1
        else:
            i += 1
    return a


def main():
    a = _args()
    build(faces=a['faces'])
    if a['check']:
        check_sightlines()
    if a['out']:
        views = a['view'].split(',')
        outs = a['out'].split(',')
        clay_materials()
        setup_cycles(a['samples'], a['w'], a['h'], 'CPU' if a['cpu'] else 'CUDA')
        for v, outp in zip(views, outs):
            for o in [o for o in bpy.data.objects if o.name.startswith('pv_')]:
                bpy.data.objects.remove(o, do_unlink=True)
            hide_for_view(v)
            set_camera(v)
            neutral_lights(v)
            render_to(os.path.abspath(outp))
    if a['save']:
        bpy.ops.wm.save_as_mainfile(filepath=a['save'])


if __name__ == '__main__' or (bpy.app.background and __name__ == '__main__'):
    main()
