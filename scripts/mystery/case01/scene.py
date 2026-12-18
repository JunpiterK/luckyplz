# -*- coding: utf-8 -*-
"""
scene.py - 사건 1 「아홉 시 십오 분의 유리」의 장면 단일 원천 (2026-12-18).

방(lookdev/room_base.py)은 그대로 두고, 사건이 요구하는 배치 변경·가림막 4곳(슬롯마다 L 병풍 / U 걸개 해도 / 없음)·
숨김 상태(T 망원경 마개 / D 궤 종이 띠 / N 없음)·궤 뚜껑 소품·젖은 집게·발자국을 **진짜 오브젝트**로 만든다.
광선 검사(check.py)·좌표 내보내기(export_geom.py)·렌더가 전부 이 모듈 하나를 부른다.

    import scene
    scene.build({'q1':'L','q2':'L','q3':'U','q4':'U','hide':'T'})
    scene.layout()            # 서는 자리·눈·대상·핫스팟·가림막의 세계 좌표
    scene.World()             # 광선 검사용 BVH 묶음
    scene.use_camera('stage') # 렌더 해상도·카메라 선택

좌표: 미터, x 동 0..4.4, y 북 0..5.8(창), z 위. 파노 규약: 가로 360° 요(열 0 = 요 -180, 가운데 = 요 0 = 북, 시계 방향 +),
세로 피치 +45(맨 위)..-65(맨 아래), 3240x990. 스테이지·평면: 이미지 왼쪽 위 기준 u,v.

오브젝트 이름 규칙 (렌더러가 숨기거나 따로 찍는다)
  가림막      BLK_<q>_<L|U>_*        컬렉션 BLK_<q>_<L|U>, 사용자 속성 role='blocker' slot variant
  숨김 상태   scope_plug (T) · chest_paper_D (D)   속성 state_obj='scope'|'chest'
  궤          chest_body · chest_lid · chest_lid_roll_1..3 · chest_lid_instrument
  발자국      footprint_NN           role='decal'  (평면 오버레이 r03)
  웅덩이      puddle_main · puddle_b / 빗물 자국 wet_floor_*  (평면 오버레이 r04)
  젖은 집게   ice_tongs_a · ice_tongs_b · tongs_drop*
"""
import sys, os, math, itertools

try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = r"C:/code/python/luckyplz/scripts/mystery/case01"
LOOKDEV = os.path.normpath(os.path.join(HERE, '..', 'lookdev'))
if LOOKDEV not in sys.path:
    sys.path.insert(0, LOOKDEV)

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import room_base as rb

# =====================================================================
# 상수 (CASE01.md §1~§2)
# =====================================================================
DATE = '2026-12-18'
TOBY = (0.60, -0.60, 1.30)                 # 토비의 눈 (x, y, z)
MARK = (2.10, 5.40)                        # 창가 단 위 그림자 표식
MARK_Z = 0.36
EYE_SMALL = [1.42, 1.44, 1.46]             # 한나, 작은 빈, 마야
EYE_BIG = [1.76, 1.79, 1.82]               # 헤일, 큰 빈, 오스카
EYE_ALL = EYE_SMALL + EYE_BIG
BIN_EYE = dict(S=1.44, T=1.79)
DET_EYE = 1.65
PEOPLE = dict(hannah=dict(h=1.52, eye=1.42, cls='S'), maya=dict(h=1.57, eye=1.46, cls='S'),
              hale=dict(h=1.86, eye=1.76, cls='T'), oscar=dict(h=1.92, eye=1.82, cls='T'))
HEIGHTS = {k: v['h'] for k, v in PEOPLE.items()}
EYES_REAL = {k: v['eye'] for k, v in PEOPLE.items()}
KLASS = {k: v['cls'] for k, v in PEOPLE.items()}
CLASS_H = dict(T=1.89, S=1.545)            # 그림자 그림 키(체격 둘의 평균)
SLOTS = ('q1', 'q2', 'q3', 'q4')
SPOT_OF = dict(q1='side_table', q2='globe', q3='drafting_south', q4='west_shelf')
BINS = ('S', 'T')
HIDES = ('T', 'D', 'N')

# 말 자리 (q2 는 지구의 이동과 함께 build 에서 갱신)
Q0 = dict(q1=(3.60, 1.55), q2=(1.30, 1.45), q3=(2.62, 2.35), q4=(1.00, 4.40))
Q = dict(Q0)
# 대상(주장하는 물건)의 그룹 이름과 바닥 위치(가림막 방향 계산용)
Q_TGT = dict(q1=('lamp', (0.28, 3.30)), q2=('pitcher', (3.95, 1.35)),
             q3=('e1', (4.38, 2.40)), q4=('e2', (4.38, 3.40)))

# 가림막 4개. frac = 자리에서 대상까지 수평 거리의 비율, w = 폭, Ltop = L 윗단 z, Ubottom = U 아랫단 z
# (높이는 check.py 의 '가림막 최적 높이' 행으로 잰 값. 실제 병풍·걸개 지오메트리로 재측정)
BLOCKERS = dict(
    q1=dict(frac=0.15, w=0.50, Ltop=1.573, Ubottom=1.572),
    q2=dict(frac=0.18, w=0.50, Ltop=1.478, Ubottom=1.474),
    q3=dict(frac=0.18, w=0.50, Ltop=1.636, Ubottom=1.605),
    q4=dict(frac=0.14, w=0.50, Ltop=1.630, Ubottom=1.616),
)
L_LEAF_THICK = 0.020       # 병풍 잎 두께
L_FOLD_AMP = 0.030         # 병풍 지그재그 깊이(앞면은 사람 쪽 -0.02 에 맞추고 뒤로만 접힌다)
U_SHEET_THICK = 0.008      # 걸개 해도 한 장 두께
U_SHEET_W = 0.18           # 한 장 폭(셋을 0.5 에 덮는다 - 이웃과 0.02 겹침)
U_TOP = 2.96               # 걸개 윗단(막대에 감긴 곳)
U_ROD_Z = 2.93             # 천장 막대 높이

# 해도 궤 (단 위). 몸통을 1.79 로 줄이고 뚜껑은 1cm 내밀어 동쪽 끝이 1.80 (표식 (2.10,5.40) 과 0.30m)
CHEST = dict(x0=1.30, x1=1.79, y0=5.05, y1=5.78, h=0.50, lid=0.06, lid_over=0.01)
# 뚜껑 위 소품: 말아 둔 해도 3개(x 방향으로 눕힘)와 놋쇠 측량 기구 1개 -> 밟고 설 자리가 없다
LID_ROLLS = ((5.15, 0.040), (5.37, 0.045), (5.62, 0.035))          # (y 중심, 반지름)
LID_INSTR = (1.43, 1.63, 5.44, 5.56, 0.09)                          # x0, x1, y0, y1, 높이

OVERRIDES = dict(
    crossbar_z=2.13,                 # 창 가로대 중심 z (room_base 2.15)
    globe_shift=(0.25, 0.0),         # 지구의(와 q2 자리) 동쪽 이동
    tongs=dict(x=2.95, y=3.05),      # 젖은 집게: 제도판 도면 위(판 면에 얹는다)
    case_south=(1.70, 2.40),         # 유리 조각 보는 자리
    e1_y=2.40,                       # 작은 해도 액자 e1 의 y (원래 0.85)
    door_deg=70.0,                   # 문짝 안쪽 고정 각도
    extra_spots=dict(tele_eye=(3.00, 4.25, 0.0)),
    puddle_shift=(0.0, 0.40),        # 웅덩이를 북쪽으로: q3 가림막(x≈2.94, y 2.05~2.67)이 물에 서지 않게
)

# 서는 자리 속성. 좌표는 build 에서 STAND 에 채운다.
SPOT_DEFS = {
    'corridor_clock': dict(use='toby', eye=1.30),
    'side_table': dict(slot='q1'),
    'globe': dict(slot='q2'),
    'drafting_south': dict(slot='q3', also='wet'),
    'west_shelf': dict(slot='q4'),
    'case_south': dict(use='shards'),
    'tele_eye': dict(use='scope'),
    'dais_top': dict(use='chest'),
}
STAND = {}                  # id -> (x, y, 바닥 z)

# 발자국: 웅덩이(제도대 발치) -> 서쪽 통로(진열함·서랍장 사이) -> 단 위 표식. 삼각대·빗물 자국·궤 밖.
PRINT_WAYPOINTS = [(2.58, 2.92), (2.45, 2.45), (1.40, 2.50), (1.12, 3.00), (1.08, 3.80), (1.22, 4.45),
                   (1.70, 4.62), (1.98, 4.95), MARK]
PRINT_STRIDE = 0.62
PRINT_SIDE = 0.075          # 중심선에서 좌우 발까지

# 카메라 정의 (px = 렌더 해상도)
PANO_PX = (3240, 990)
PANO_PITCH = (-65.0, 45.0)
DOOR_CUT = (rb.DOOR_X0 - 0.07, rb.DOOR_X1 + 0.07)       # 스테이지 전용 낮은 벽이 문틀 앞에서 멈추는 x
STAGE = dict(px=(900, 1300), target=(2.1, 1.1, 2.3), dist=15.3, pitch=44.0, yaw=7.5, vfov=30.5)   # 2026-12-18: 방+복도가 화면을 채우게 당김
PLAN = dict(px=(680, 900), center=(1.95, 2.125), ppm=111.0)           # 북쪽이 위
ZOOM = dict(px=(640, 640), ppd=32.0)      # 창이 화면을 채우게 좁혔다(2026-12-18, 옛 1280x640 @30 은 양옆 3분의 1 이 빈 벽)
STILLS = dict(tele_eye=dict(px=(1200, 1200), vfov=15.0), dais_top=dict(px=(1200, 1200), vfov=24.0))
CLOSEUPS = dict(shards=dict(px=(328, 328), vfov=30.0), wet=dict(px=(328, 328), vfov=17.0))

K = {}            # build() 가 채우는 사건 쪽 사전
CAMS = {}         # 카메라 키 -> 정의 사전


def fz(x, y):
    return rb.floor_z(x, y)


def SPOT(name):
    return STAND[name]


def mv(o, dx=0.0, dy=0.0, dz=0.0):
    o.location = (o.location[0] + dx, o.location[1] + dy, o.location[2] + dz)


def _coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


class _Into:
    """rb 프리미티브가 만드는 오브젝트를 지정한 컬렉션에 넣는다."""
    def __init__(self, name):
        self.c = _coll(name)

    def __enter__(self):
        self.prev = rb.COLL
        rb.COLL = self.c
        return self.c

    def __exit__(self, *a):
        rb.COLL = self.prev


def _tag(o, **props):
    for k, v in props.items():
        o[k] = v
    return o


# =====================================================================
# 방 배치 변경
# =====================================================================
def set_door(deg):
    a = math.radians(deg)
    hx, hy = rb.DOOR_X0, 0.0
    wl = (rb.DOOR_X1 - rb.DOOR_X0) - 0.02
    leaf = rb.KEY['door_leaf']
    leaf.location = (hx + math.cos(a) * wl / 2, hy + math.sin(a) * wl / 2, (rb.DOOR_H - 0.05) / 2 + 0.02)
    leaf.rotation_euler = (0, 0, a)
    knob = bpy.data.objects['door_knob']
    kc = (hx + math.cos(a) * (wl - 0.08), hy + math.sin(a) * (wl - 0.08), 1.0)
    nx, ny = -math.sin(a), math.cos(a)
    knob.location = (kc[0] + nx * 0.045, kc[1] + ny * 0.045, 1.0)
    bpy.context.view_layer.update()


def _board_pt(s, y, off=0.0):
    """제도판 면 좌표(낮은 모서리에서 판 방향 s, 월드 y, 법선 방향 off) -> 월드 점."""
    th = math.radians(rb.DRAFT_DEG)
    return Vector((rb.DRAFT_LOW_X + s * math.cos(th) - off * math.sin(th), y,
                   rb.DRAFT_LOW_Z + s * math.sin(th) + off * math.cos(th)))


def _board_s(x):
    return (x - rb.DRAFT_LOW_X) / math.cos(math.radians(rb.DRAFT_DEG))


def _wet_tongs(x, y):
    """젖은 얼음 집게를 제도판 도면 위에 판 기울기대로 얹는다(공중에 뜨지 않는다)."""
    for r in ('ice_tongs', 'ice_tongs_drip'):
        for o in list(rb.KEY['by_role'].get(r, [])):
            bpy.data.objects.remove(o, do_unlink=True)
    s0 = _board_s(x)
    off = 0.0065 + 0.005            # 종이 윗면 + 집게 반지름
    a1 = _board_pt(s0 - 0.12, y - 0.05, off)
    b1 = _board_pt(s0 + 0.13, y + 0.02, off)
    a2 = _board_pt(s0 - 0.12, y - 0.02, off)
    b2 = _board_pt(s0 + 0.13, y - 0.01, off + 0.012)
    rb.beam('ice_tongs_a', a1, b1, 0.005, 'M_metal_dark', 'ice_tongs', seg=6)
    rb.beam('ice_tongs_b', a2, b2, 0.005, 'M_metal_dark', 'ice_tongs', seg=6)
    th = math.radians(rb.DRAFT_DEG)
    drops = [(-0.10, -0.03), (-0.04, 0.045), (0.02, -0.055), (0.09, 0.03), (0.15, -0.02)]
    for k, (ds, dy) in enumerate(drops):
        p = _board_pt(s0 + ds, y + dy, 0.0075)
        rb.cyl('tongs_drop%d' % k, 0.012, 0.002, tuple(p), 'M_water', 'ice_tongs_drip', rot=(0, -th, 0), seg=10)
    K['tongs_ends'] = (a1.copy(), b1.copy())


def _refresh_roles():
    rb.KEY['by_role'] = {}
    for o in bpy.data.objects:
        r = o.get('role')
        if r:
            rb.KEY['by_role'].setdefault(r, []).append(o)


def _apply_overrides():
    ov = OVERRIDES
    br = rb.KEY['by_role']
    rb.KEY['crossbar'].location.z += ov['crossbar_z'] - rb.CROSS_Z
    gx, gy = ov['globe_shift']
    Q['q2'] = (Q0['q2'][0] + gx, Q0['q2'][1] + gy)
    if gx or gy:
        for r in ('globe', 'globe_root'):
            for o in br.get(r, []):
                mv(o, gx, gy)
    px, py = ov['puddle_shift']
    if px or py:
        for o in br.get('puddle', []):
            mv(o, px, py)
    dy = ov['e1_y'] - 0.85                       # 작은 해도 액자 e1 (q3 의 대상)
    for o in bpy.data.objects:
        if o.name.startswith('chart_e1_'):
            mv(o, 0, dy)
    Q_TGT['q3'] = ('e1', (4.38, ov['e1_y']))
    if ov.get('tongs'):
        _wet_tongs(ov['tongs']['x'], ov['tongs']['y'])
    set_door(ov['door_deg'])
    sp = rb.stand_spots()
    STAND.clear()
    STAND['corridor_clock'] = (TOBY[0], TOBY[1], 0.0)
    for q in SLOTS:
        STAND[SPOT_OF[q]] = (Q[q][0], Q[q][1], fz(*Q[q]))
    cs = ov['case_south']
    STAND['case_south'] = (cs[0], cs[1], 0.0)
    for k, v in ov['extra_spots'].items():
        STAND[k] = v
    STAND['dais_top'] = (MARK[0], MARK[1], MARK_Z)
    rb.KEY['stand_spots'].update(STAND)


# =====================================================================
# 해도 궤 · 뚜껑 소품 · 상태 오브젝트(T 마개 / D 종이 띠)
# =====================================================================
def lid_rect():
    c = CHEST
    lo = c['lid_over']
    return (c['x0'] - lo, c['x1'] + lo, c['y0'] - lo, c['y1'] + lo)


def lid_top_z():
    return rb.STEP2_H + CHEST['h']


def lid_items():
    """뚜껑 위 소품의 바닥 사각형 [(이름, x0, x1, y0, y1, 높이)]"""
    c = CHEST
    out = []
    for k, (yc, r) in enumerate(LID_ROLLS, start=1):
        out.append(('chest_lid_roll_%d' % k, c['x0'] + 0.02, c['x1'] - 0.01, yc - r, yc + r, 2 * r))
    x0, x1, y0, y1, h = LID_INSTR
    out.append(('chest_lid_instrument', x0, x1, y0, y1, h))
    return out


def _make_chest():
    c = CHEST
    z0 = rb.STEP2_H
    top = lid_top_z()
    lo = c['lid_over']
    with _Into('CHEST'):
        rb.box_ext('chest_body', c['x0'], c['x1'], c['y0'], c['y1'], z0, top - c['lid'], 'M_wood_dark', 'chest')
        rb.box_ext('chest_lid', c['x0'] - lo, c['x1'] + lo, c['y0'] - lo, c['y1'] + lo, top - c['lid'], top,
                   'M_wood_light', 'chest')
        for name, x0, x1, y0, y1, h in lid_items():
            if name.startswith('chest_lid_roll'):
                r = h / 2
                rb.cyl(name, r, x1 - x0, ((x0 + x1) / 2, (y0 + y1) / 2, top + r), 'M_paper', 'chest_lid_item',
                       rot=(0, math.pi / 2, 0), seg=14)
                rb.cyl(name + '_band', r + 0.002, 0.02, (x0 + 0.08, (y0 + y1) / 2, top + r), 'M_scarf',
                       'chest_lid_item', rot=(0, math.pi / 2, 0), seg=14)
            else:
                rb.box_ext(name, x0, x1, y0, y1, top, top + h, 'M_brass', 'chest_lid_item')
                rb.cyl(name + '_dial', 0.03, 0.012, ((x0 + x1) / 2, (y0 + y1) / 2, top + h + 0.006), 'M_paper',
                       'chest_lid_item', seg=18)
        # D: 뚜껑 틈에서 동쪽(서는 자리 쪽) 면으로 삐져나온 종이 가장자리
        ym = 0.5 * (c['y0'] + c['y1'])
        # 2차: 띠를 크게(폭 0.34m·높이 4.5cm·돌출 5cm) - 클로즈업 한 장에서 '있다/없다'가 한눈에 갈리게
        band = rb.box_ext('chest_paper_D', c['x1'] - 0.005, c['x1'] + 0.050, ym - 0.17, ym + 0.17,
                          top - 0.100, top - 0.055, 'M_paper', 'chest_paper', bevel=False)
        _tag(band, state_obj='chest', hide_tp=1, hide_plan=1)
        band.pass_index = IDX['band']
        # 동쪽 면 장식(철 띠 두 줄 + 놋쇠 자물쇠판): 종이 띠 아래, 1cm 미만 돌출. 이름이 chest_ 로 시작하면 시선 검사의 여유 제외 대상
        zb = z0 + 0.02
        zt = top - c['lid'] - 0.07
        for k, off in enumerate((-0.27, 0.27)):
            rb.box_ext('chest_deco_strap%d' % k, c['x1'], c['x1'] + 0.006, ym + off - 0.022, ym + off + 0.022, zb, zt,
                       'M_metal_dark', 'chest_deco', bevel=False)
        rb.box_ext('chest_deco_lock', c['x1'], c['x1'] + 0.008, ym - 0.040, ym + 0.040, zt - 0.20, zt - 0.10, 'M_brass',
                   'chest_deco', bevel=False)
        rb.box_ext('chest_deco_keyhole', c['x1'] + 0.008, c['x1'] + 0.010, ym - 0.008, ym + 0.008, zt - 0.17, zt - 0.12,
                   'M_ink', 'chest_deco', bevel=False)


def scope_axis():
    """망원경 접안구 축 d (눈에서 대물로, 12° 아래)와 접안구 앞면 중심 front."""
    tx, ty = rb.TELE_C
    pitch = math.radians(12)
    d = Vector((0, math.cos(pitch), -math.sin(pitch)))
    ctr = Vector((tx, ty, rb.STEP2_H + 1.22 + 0.08))
    p_eye = ctr - d * 0.42
    front = p_eye - d * 0.10
    return d, front


def _make_plug():
    d, front = scope_axis()
    ctr = front - d * 0.015                      # 접안구 앞면에서 눈 쪽으로 3cm 튀어나온 검은 마개
    with _Into('STATE'):
        plug = rb.cyl('scope_plug', 0.018, 0.030, ctr, 'M_ink', 'scope_plug', seg=14)
        plug.rotation_mode = 'QUATERNION'
        plug.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)
        _tag(plug, state_obj='scope', hide_tp=1, hide_plan=1)


# =====================================================================
# 가림막 (슬롯 4 x 변형 2) - 모든 변형을 만들어 두고 상태가 보이게/숨기게 한다
# =====================================================================
class Blocker:
    def __init__(self, q):
        self.q = q
        p = BLOCKERS[q]
        self.spot = Q[q]
        self.gname, self.tgt = Q_TGT[q]
        self.frac, self.w = p['frac'], p['w']
        self.Ltop, self.Ubottom = p['Ltop'], p['Ubottom']
        d = Vector((self.tgt[0] - self.spot[0], self.tgt[1] - self.spot[1]))
        self.dist = d.length
        d.normalize()
        self.d = d                                 # 자리 -> 대상 수평 방향
        self.perp = Vector((-d.y, d.x))            # 가림막 폭 방향
        self.dspot = self.dist * self.frac         # 자리에서 가림막 중심까지
        self.c = (self.spot[0] + d.x * self.dspot, self.spot[1] + d.y * self.dspot)

    def pt(self, u, depth):
        """폭 방향 u, 깊이 depth(+ = 대상 쪽)의 평면 점 -> (x, y)"""
        return (self.c[0] + self.perp.x * u + self.d.x * depth, self.c[1] + self.perp.y * u + self.d.y * depth)


BLK = {}


def _make_blocker(q, kind):
    b = BLK[q]
    objs = []
    with _Into('BLK_%s_%s' % (q, kind)):
        if kind == 'L':
            # 접이식 병풍: 잎 3개가 지그재그. 앞면(사람 쪽)이 중심에서 -0.02, 뒤로만 접힌다. 윗단 = Ltop
            n, th = 3, L_LEAF_THICK
            us = [-b.w / 2 + b.w * k / n for k in range(n + 1)]
            ds = [(-th / 2 + (L_FOLD_AMP if k % 2 else 0.0)) for k in range(n + 1)]
            for k in range(n):
                p0 = b.pt(us[k], ds[k])
                p1 = b.pt(us[k + 1], ds[k + 1])
                ang = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
                ln = math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.004
                objs.append(rb.box('BLK_%s_L_leaf%d' % (q, k + 1), (ln, th, b.Ltop),
                                   ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, b.Ltop / 2), 'M_screen', 'blocker',
                                   rot=(0, 0, ang), bevel=False))
                objs.extend(_screen_leaf_decor(q, k, ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2), ang, ln, th, b))
        else:
            ctrs = (-0.16, 0.0, 0.16)
            deps = (-U_SHEET_THICK, U_SHEET_THICK, -U_SHEET_THICK)      # 이웃과 앞뒤로 어긋나 틈이 없다
            ang = math.atan2(b.perp.y, b.perp.x)
            hs = U_TOP - b.Ubottom
            for k in range(3):
                x, y = b.pt(ctrs[k], deps[k])
                objs.append(rb.box('BLK_%s_U_sheet%d' % (q, k + 1), (U_SHEET_W, U_SHEET_THICK, hs),
                                   (x, y, b.Ubottom + hs / 2), 'M_paper', 'blocker', rot=(0, 0, ang), bevel=False))
                objs.extend(_chart_sheet_decor(q, k, ctrs[k], deps[k], b))
            ra, rbp = b.pt(-0.31, 0.0), b.pt(0.31, 0.0)
            objs.append(rb.beam('BLK_%s_U_rod' % q, (ra[0], ra[1], U_ROD_Z), (rbp[0], rbp[1], U_ROD_Z), 0.015,
                                'M_wood_dark', 'blocker', seg=10))
            for i, sgn in enumerate((-1, 1), start=1):
                x, y = b.pt(0.29 * sgn, 0.0)
                objs.append(rb.cyl('BLK_%s_U_cord%d' % (q, i), 0.004, 0.065, (x, y, U_ROD_Z + 0.0325),
                                   'M_metal_dark', 'blocker', seg=6))
    for o in objs:
        _tag(o, role='blocker', slot=q, variant=kind, hide_tp=1, hide_plan=1)
        o.pass_index = IDX['blk']
    LL_BLK.setdefault(q, _ll_coll('LL_blk_%s' % q))
    for o in objs:
        LL_BLK[q].objects.link(o)
    return objs


def _make_blockers():
    BLK.clear()
    for q in SLOTS:
        BLK[q] = Blocker(q)
        for kind in ('L', 'U'):
            _make_blocker(q, kind)


# =====================================================================
# 발자국 (평면 오버레이용 얇은 바닥 데칼)
# =====================================================================
def footprint_path():
    wp = PRINT_WAYPOINTS
    seg = [math.hypot(wp[i + 1][0] - wp[i][0], wp[i + 1][1] - wp[i][1]) for i in range(len(wp) - 1)]
    total = sum(seg)
    n = max(1, int(round(total / PRINT_STRIDE)))
    out = []
    for i in range(n + 1):
        s = total * i / n
        acc = 0.0
        for k, L in enumerate(seg):
            if s <= acc + L + 1e-9 or k == len(seg) - 1:
                t = min(1.0, max(0.0, (s - acc) / L))
                cx = wp[k][0] + (wp[k + 1][0] - wp[k][0]) * t
                cy = wp[k][1] + (wp[k + 1][1] - wp[k][1]) * t
                hx, hy = (wp[k + 1][0] - wp[k][0]) / L, (wp[k + 1][1] - wp[k][1]) / L
                break
            acc += L
        side = 1 if i % 2 == 0 else -1
        out.append(dict(cx=cx, cy=cy, hx=hx, hy=hy, x=cx - hy * PRINT_SIDE * side, y=cy + hx * PRINT_SIDE * side))
    return out


# 신발 밑창 윤곽(로컬: x 가로, y 걸음 방향 앞). 앞볼-아치 한 덩이 + 뒤꿈치 한 덩이(둘 사이 틈). 발자국 한 쌍이 신발로 읽히게(2차)
_SOLE_FORE = [(-0.030, -0.040), (-0.034, 0.000), (-0.036, 0.040), (-0.050, 0.082), (-0.046, 0.118), (-0.022, 0.138), (0.012, 0.140),
              (0.042, 0.124), (0.052, 0.086), (0.046, 0.040), (0.036, 0.004), (0.034, -0.040)]
_SOLE_HEEL = [(-0.032, -0.128), (-0.036, -0.092), (-0.032, -0.060), (0.032, -0.060), (0.036, -0.092), (0.032, -0.128), (0.012, -0.142), (-0.012, -0.142)]


def _make_footprints():
    pts = footprint_path()
    with _Into('DECALS'):
        for i, p in enumerate(pts):
            z = fz(p['cx'], p['cy']) + 0.0035
            hx, hy = p['hx'], p['hy']
            sgn = 1 if i % 2 == 0 else -1                 # 왼발·오른발: 아치가 안쪽으로 가게 좌우 반전
            U = (hy, -hx, 0.0)                            # 걸음 방향의 오른쪽
            V = (hx, hy, 0.0)
            for nm, poly in (('fore', _SOLE_FORE), ('heel', _SOLE_HEEL)):
                q = [(x * sgn, y) for x, y in poly]
                if sgn < 0:
                    q = q[::-1]
                o = _plane_poly('footprint_%02d%s' % (i, nm[0]), (p['x'], p['y'], z), U, V, (0, 0, 1), q, 0.002, 'M_water')
                o['role'] = 'decal'
                _tag(o, hide_tp=1, print_i=i)
    K['prints'] = pts


# =====================================================================
# 카메라
# =====================================================================
def _mkcam(name, kind='PERSP'):
    cd = bpy.data.cameras.new(name)
    cd.type = kind
    cd.sensor_fit = 'VERTICAL'
    cd.sensor_height = 36.0
    cd.clip_start = 0.02
    cd.clip_end = 2000
    o = bpy.data.objects.new(name, cd)
    _coll('CAMERAS').objects.link(o)
    return o


def _set_vfov(cd, vfov):
    cd.lens = 18.0 / math.tan(math.radians(vfov / 2))


def _persp(key, name, loc, target, vfov, px, hide):
    o = _mkcam(name)
    o.location = loc
    _set_vfov(o.data, vfov)
    rb.aim(o, target)
    CAMS[key] = dict(obj=name, kind='persp', px=tuple(px), vfov=vfov, hide=hide)
    return o


def _pano_cam(key, name, spot, eye, absolute=False):
    o = _mkcam(name, 'PANO')
    cd = o.data
    z = eye if absolute else spot[2] + eye
    o.location = (spot[0], spot[1], z)
    o.rotation_euler = (math.radians(90), 0, 0)            # 북쪽(+y)을 보고, 위쪽 = +z
    lat0, lat1 = math.radians(PANO_PITCH[0]), math.radians(PANO_PITCH[1])
    for holder in (cd, getattr(cd, 'cycles', None)):
        if holder is None:
            continue
        for nm, v in (('panorama_type', 'EQUIRECTANGULAR'), ('latitude_min', lat0), ('latitude_max', lat1),
                      ('longitude_min', -math.pi), ('longitude_max', math.pi)):
            if hasattr(holder, nm):
                setattr(holder, nm, v)
    CAMS[key] = dict(obj=name, kind='pano', px=PANO_PX, eye_pos=(spot[0], spot[1], z), hide='fp')


def _make_cameras():
    CAMS.clear()
    # 스테이지: rb 의 tp 구도를 900x1300 으로
    t = Vector(STAGE['target'])
    pitch, yaw = math.radians(STAGE['pitch']), math.radians(STAGE['yaw'])
    hx, hy = -math.sin(yaw), math.cos(yaw)
    d = STAGE['dist']
    loc = (t.x - d * math.cos(pitch) * hx, t.y - d * math.cos(pitch) * hy, t.z + d * math.sin(pitch))
    _persp('stage', 'CAM_stage', loc, t, STAGE['vfov'], STAGE['px'], 'tp')
    # 평면: 정사영, 북쪽이 위
    o = _mkcam('CAM_plan', 'ORTHO')
    cx, cy = PLAN['center']
    o.location = (cx, cy, 12.0)
    o.rotation_euler = (0, 0, 0)
    o.data.ortho_scale = PLAN['px'][1] / PLAN['ppm']      # sensor_fit VERTICAL: 세로 길이(m)
    CAMS['plan'] = dict(obj='CAM_plan', kind='ortho', px=PLAN['px'], scale=o.data.ortho_scale, hide='plan')
    # 파노: 등장방형, 위도 -65..+45
    for q in SLOTS:
        for b in BINS:
            _pano_cam('pano_%s_%s' % (SPOT_OF[q], b), 'CAM_pano_%s_%s' % (SPOT_OF[q], b), STAND[SPOT_OF[q]], BIN_EYE[b])
    _pano_cam('pano_toby', 'CAM_pano_toby', STAND['corridor_clock'], TOBY[2], absolute=True)
    # 토비 확대 창: 투시, 중심 ppd 30
    zw, zh = ZOOM['px']
    f_px = ZOOM['ppd'] * 180.0 / math.pi
    vfov = math.degrees(2 * math.atan((zh / 2) / f_px))
    _persp('zoom', 'CAM_zoom', TOBY, (2.40, rb.RD, 1.875), vfov, ZOOM['px'], 'fp')
    # 탐정 1인칭 정지
    d_, front = scope_axis()
    te = STAND['tele_eye']
    _persp('still_tele_eye', 'CAM_still_tele_eye', (te[0], te[1], te[2] + DET_EYE), tuple(front),
           STILLS['tele_eye']['vfov'], STILLS['tele_eye']['px'], 'fp')
    dt = STAND['dais_top']
    ym = 0.5 * (CHEST['y0'] + CHEST['y1'])
    _persp('still_dais_top', 'CAM_still_dais_top', (dt[0], dt[1], dt[2] + DET_EYE),
           (CHEST['x1'] + 0.01, ym, rb.STEP2_H + CHEST['h'] - 0.12), STILLS['dais_top']['vfov'],
           STILLS['dais_top']['px'], 'fp')
    # 클로즈업
    cs = STAND['case_south']
    _persp('close_shards', 'CAM_close_shards', (cs[0], cs[1], DET_EYE), (rb.CASE_C[0], rb.CASE_C[1] - 0.10, 0.80),
           CLOSEUPS['shards']['vfov'], CLOSEUPS['shards']['px'], 'fp')
    ds = STAND['drafting_south']
    _persp('close_wet', 'CAM_close_wet', (ds[0], ds[1], DET_EYE), tuple(_board_pt(0.80, rb.CASE_C[1] + 0.02, 0.0)),
           CLOSEUPS['wet']['vfov'], CLOSEUPS['wet']['px'], 'fp')


def cam_object(key):
    return bpy.data.objects[CAMS[key]['obj']]


def use_camera(key):
    """렌더 해상도·활성 카메라를 맞춘다. 반환: 정의 사전."""
    c = CAMS[key]
    sc = bpy.context.scene
    sc.camera = cam_object(key)
    sc.render.resolution_x, sc.render.resolution_y = c['px']
    sc.render.resolution_percentage = 100
    bpy.context.view_layer.update()
    return c


# =====================================================================
# 상태 (가림막 변형 · 숨김)
# =====================================================================
DEFAULT_STATE = dict(q1='L', q2='L', q3='U', q4='U', hide='T')     # 솔로 첫 판(CASE01 §3.2)
STATE = {}


def _vis(o, show):
    o.hide_render = not show
    o.hide_viewport = not show


def set_state(state=None):
    """가림막 변형과 숨김 상태를 장면에 반영한다. state = {q1:'L'|'U'|None, ..., hide:'T'|'D'|'N'}"""
    st = dict(DEFAULT_STATE)
    st.update(state or {})
    STATE.clear()
    STATE.update(st)
    for o in bpy.data.objects:
        if o.get('role') == 'blocker':
            _vis(o, st.get(o['slot']) == o['variant'])
        elif o.get('state_obj') == 'scope':
            _vis(o, st['hide'] == 'T')
        elif o.get('state_obj') == 'chest':
            _vis(o, st['hide'] == 'D')
    bpy.context.view_layer.update()


def hide_all_state():
    """스테이지·평면·상태 없는 파노용: 가림막·마개·종이 띠를 전부 숨긴다."""
    for o in bpy.data.objects:
        if o.get('role') == 'blocker' or o.get('state_obj'):
            _vis(o, False)
    bpy.context.view_layer.update()


PLAN_HIDE_ROLES = {'ceiling', 'ceiling_beam', 'hanging_lamp', 'decal', 'cliff', 'sea', 'lighthouse', 'lighthouse_lamp',
                   'stage_base', 'figure_detective', 'figure_maya', 'stage_only'}
FP_HIDE_ROLES = {'figure_detective', 'figure_maya', 'decal', 'stage_base', 'stage_only'}
# 'stage_only' = 스테이지 그림(r00) 전용 세트(잘라낸 낮은 벽·기초·시계 뒷면 문자판·서쪽 벽등). 만들 때부터 숨겨 두고(BASE_HIDE) show_for('stage') 만 켠다.


def show_for(kind):
    """렌더 장면 구성. kind: 'stage'|'plan'|'pano'(1인칭 계열 전부).
    가림막·상태는 호출 전에 set_state / hide_all_state 로 정한다. 평면의 발자국은 오버레이로 따로 찍는다."""
    for o in bpy.data.objects:
        if o.type in ('CAMERA', 'LIGHT'):
            continue
        r = o.get('role')
        hide = False
        if r == 'stage_only':
            _vis(o, kind == 'stage')
            continue
        if kind == 'stage' and r == 'stage_base':
            hide = True              # 옛 받침 판은 기초(stage_only)로 대체
        elif kind == 'stage' and o.get('hide_tp') and r != 'decal':
            hide = True
        elif kind == 'plan' and (r in PLAN_HIDE_ROLES or o.get('hide_plan')):
            hide = True
        elif kind != 'stage' and kind != 'plan' and r in FP_HIDE_ROLES:
            hide = True
        if hide:
            _vis(o, False)
    bpy.context.view_layer.update()


def isolate(roles=None, names=None):
    """오버레이용: 지정한 role 또는 이름 접두어의 오브젝트만 보이게."""
    for o in bpy.data.objects:
        if o.type in ('CAMERA', 'LIGHT'):
            continue
        keep = (roles and o.get('role') in roles) or (names and o.name.startswith(tuple(names)))
        _vis(o, bool(keep))
    bpy.context.view_layer.update()


# =====================================================================
# 룩 보강 (2026-12-18 최종 그림) - 모양만 바꾼다. 기하(자리·눈·대상 위치·가림막 윗단/아랫단·폭)는 그대로.
#   * 가림막: 병풍(문살·틀·무늬) / 말려 걸린 해도(해안선·격자·집게·막대) - 전부 role='blocker' + 같은 slot/variant
#   * 대상 4개: 오브젝트 번호(pass_index)로 합성 단계에서 오커 포인트를 칠한다(IDX). 액자는 앞에 종이를 내밀어 보이게
#   * 복도: 징두리·러너·벽등·액자 (토비가 보는 것)
# =====================================================================
IDX = dict(lamp=20, jug=30, e1=40, e2=50, blk=60, eyep=80, plug=90, band=100, smear=110, pend=120, found=130)
LL_BLK = {}


def _ll_coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)           # 씬에 연결하지 않는다(빛 연결 전용)
    return c


LOOK_MATS = {
    'M_screen': (0.96, 0.91, 0.78),      # 병풍 양피지
    'M_lacquer': (0.30, 0.36, 0.52),     # 병풍·걸개 틀
    'M_motif': (0.26, 0.38, 0.50),       # 무늬 먹청
    'M_chartland': (0.30, 0.42, 0.52),   # 해도 육지
    'M_chartsea': (0.82, 0.92, 0.96),    # 해도 바다
    'M_runner': (0.46, 0.56, 0.74),      # 복도 러너
    'M_sconce': (0.80, 0.88, 0.90),
}


def _look_mats():
    import style_B_ink as sb
    for name, rgb in LOOK_MATS.items():
        if name not in bpy.data.materials:
            m = bpy.data.materials.new(name)
            m.use_nodes = True
            m.diffuse_color = (*rgb, 1)
        sb.ALBEDO[name] = rgb


def _plane_poly(name, O, U, V, N, pts, t, mat, **props):
    """면 위 다각형(U,V 좌표)을 N 방향으로 t 만큼 올린 얇은 판."""
    O, U, V, N = Vector(O), Vector(U), Vector(V), Vector(N)
    bm = bmesh.new()
    lo = [bm.verts.new(O + U * u + V * v) for u, v in pts]
    hi = [bm.verts.new(O + U * u + V * v + N * t) for u, v in pts]
    n = len(pts)
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='EAR_CLIP')
    return rb._new(name, bm, mat, 'look', (0, 0, 0), (0, 0, 0), 0, None, **props)


def _circle_pts(r, n=20, cx=0.0, cy=0.0, sy=1.0):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + sy * r * math.sin(2 * math.pi * i / n)) for i in range(n)]


class _Plane:
    """판 위 좌표계(U 가로, V 위, N 보는 쪽 법선)에서 장식을 쌓는 도우미."""
    def __init__(self, base, O, U, V, N, prefix):
        self.base, self.O, self.U, self.V, self.N, self.prefix = base, Vector(O), Vector(U), Vector(V), Vector(N), prefix
        self.objs = []
        self.k = 0

    def _nm(self, tag):
        self.k += 1
        return '%s_%s%d' % (self.prefix, tag, self.k)

    def rect(self, u0, u1, v0, v1, mat, t=0.003, tag='r'):
        uc, vc = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
        c = self.O + self.U * uc + self.V * vc + self.N * (t / 2)
        ang = math.atan2(self.U.y, self.U.x)
        o = rb.box(self._nm(tag), (u1 - u0, t, v1 - v0), tuple(c), mat, 'look', rot=(0, 0, ang), bevel=False)
        self.objs.append(o)
        return o

    def poly(self, pts, mat, t=0.003, tag='p'):
        o = _plane_poly(self._nm(tag), self.O, self.U, self.V, self.N, pts, t, mat)
        self.objs.append(o)
        return o


def _screen_leaf_decor(q, k, ctr, ang, ln, th, b):
    """병풍 잎 하나의 앞뒤 두 면 장식. 윗단 Ltop 을 넘지 않는다. 위쪽 = 그림 칸, 아래쪽 = 문살."""
    X = Vector((math.cos(ang), math.sin(ang), 0))
    Y = Vector((-math.sin(ang), math.cos(ang), 0))              # 로컬 +y = 사람 쪽
    objs = []
    for side in (1, -1):
        O = Vector((ctr[0], ctr[1], 0.0)) + Y * (side * th / 2)
        # 뒷면은 가로 방향을 뒤집어(U=-X) 좌우가 맞게 한다
        P = _Plane(b, O, X * side, Vector((0, 0, 1)), Y * side, 'BLK_%s_L_dec%d%s' % (q, k + 1, 'f' if side > 0 else 'r'))
        H = b.Ltop
        hw = ln / 2
        P.rect(-hw, hw, H - 0.040, H, 'M_lacquer', 0.005, 'top')
        P.rect(-hw, hw, 0.0, 0.060, 'M_lacquer', 0.005, 'bot')
        for sgn in (-1, 1):
            P.rect(sgn * (hw - 0.009) - 0.009, sgn * (hw - 0.009) + 0.009, 0.0, H, 'M_lacquer', 0.005, 'stile')
        zmid = 0.50 * H
        P.rect(-hw, hw, zmid - 0.015, zmid + 0.015, 'M_lacquer', 0.005, 'mid')
        # 아래쪽 문살(격자)
        iu0, iu1 = -hw + 0.018, hw - 0.018
        z0, z1 = 0.060, zmid - 0.015
        for j in range(1, 4):
            u = iu0 + (iu1 - iu0) * j / 4
            P.rect(u - 0.0035, u + 0.0035, z0, z1, 'M_lacquer', 0.0035, 'bar')
        for j in range(1, 5):
            v = z0 + (z1 - z0) * j / 5
            P.rect(iu0, iu1, v - 0.0035, v + 0.0035, 'M_lacquer', 0.0035, 'rail')
        # 위쪽 그림 칸(2차): 세 잎에 이어지는 먹 산수 - 겹친 산등성이 · 안개 · 소나무 · 해(먹 원반). 마름모·원은 사물함 문처럼 읽혀 뺐다
        lz0, lz1 = zmid + 0.015, H - 0.040
        lh_ = lz1 - lz0
        inner = hw - 0.022
        def ridge(base, amp, ph, f):
            pts = [(-inner, lz0 + 0.02)]
            for i in range(0, 13):
                u = -inner + 2 * inner * i / 12
                uu = u + (k - 1) * 0.15                     # 잎마다 이어지는 좌표
                v = base + amp * (0.5 + 0.5 * math.sin(ph + uu * f)) + 0.35 * amp * math.sin(ph * 2.3 + uu * f * 2.7)
                pts.append((u, min(lz1 - 0.025, v)))
            pts.append((inner, lz0 + 0.02))
            return pts
        def mist(vc, wd):               # 양끝이 뾰족한 안개띠(렌즈 모양)
            P.poly([(-wd, vc), (-wd * 0.5, vc + 0.011), (wd * 0.5, vc + 0.011), (wd, vc), (wd * 0.5, vc - 0.011), (-wd * 0.5, vc - 0.011)],
                   'M_screen', 0.0044, 'mist')
        if k == 1:                      # 가운데 잎: 큰 먹 해
            P.poly(_circle_pts(0.030, 26, -0.020, lz0 + lh_ * 0.86), 'M_lacquer', 0.0034, 'sun')
        P.poly(ridge(lz0 + lh_ * 0.38, lh_ * 0.30, 0.9 + k * 0.4, 14.0), 'M_chartland', 0.0036, 'far')
        mist(lz0 + lh_ * 0.40, inner * 0.9)
        P.poly(ridge(lz0 + lh_ * 0.14, lh_ * 0.30, 2.4 + k * 0.7, 21.0), 'M_motif', 0.0046, 'near')
        mist(lz0 + lh_ * 0.20, inner * 0.7)
        # 소나무: 첫 잎은 왼쪽, 셋째 잎은 오른쪽 아래에 한 그루(줄기 + 층층이 가지)
        if k in (0, 2):
            tx = (-0.040 if k == 0 else 0.040)
            P.rect(tx - 0.004, tx + 0.004, lz0 + 0.03, lz0 + 0.20, 'M_lacquer', 0.0042, 'trunk')
            for j in range(4):
                wv = 0.040 - 0.007 * j
                vb = lz0 + 0.10 + 0.038 * j
                P.poly([(tx - wv, vb), (tx, vb + 0.050), (tx + wv, vb)], 'M_lacquer', 0.0038 + 0.0001 * j, 'pine')
        # 물결 줄(그림 칸 맨 아래): 아래 문살과 갈라 주는 파도 두 줄
        for j in range(2):
            v = lz0 + 0.014 + j * 0.018
            P.rect(-inner, inner, v - 0.004, v + 0.004, 'M_screen', 0.0046, 'wave')
        objs.extend(P.objs)
    return objs


def _coast_pts(u0, u1, zb, zc, amp, ph, n=10):
    top = []
    for i in range(n + 1):
        u = u0 + (u1 - u0) * i / n
        top.append((u, zc + amp * math.sin(ph + u * 31.0) + 0.5 * amp * math.sin(ph * 1.7 + u * 77.0)))
    return [(u0, zb)] + top + [(u1, zb)]


def _chart_sheet_decor(q, k, uc, dep, b):
    """걸개 해도 한 장의 앞면 장식. 눈높이에서는 아랫단 위 0.4~0.5m 만 파노에 들어오므로 그곳에 해안선·바다를 몰았다.
    윗단에는 막대에 말린 목재 띠와 집게(다른 자리에서 올려다볼 때 보인다). 아랫단(Ubottom)·윗단(U_TOP) 안쪽."""
    d = b.d
    perp = Vector((b.perp.x, b.perp.y, 0))
    N = Vector((-d.x, -d.y, 0))
    x, y = b.pt(uc, dep - U_SHEET_THICK / 2)
    O = Vector((x, y, 0.0))
    P = _Plane(b, O, perp, Vector((0, 0, 1)), N, 'BLK_%s_U_dec%d' % (q, k + 1))
    hw = 0.070 if k == 1 else 0.080
    zb = b.Ubottom
    # 아랫단: 추를 끼운 어두운 띠
    P.rect(-hw - 0.004, hw + 0.004, zb, zb + 0.040, 'M_lacquer', 0.006, 'weight')
    # 육지(2차): 닫힌 덩어리(반지름이 프랙털로 들쭉날쭉) 여럿을 절대 좌표로 놓고 장마다 그 조각을 자른다 -> 세 장이 이어진 한 장의 지도.
    # '아래를 채운 파도'가 아니라 종이(바다) 위에 놓인 섬과 대륙으로 읽히게. 해안 따라 먹선 + 바깥 등심선 한 겹.
    def blob(cu, cv_, rx, ry, ph, n=64):
        out = []
        for i in range(n):
            t_ = 2 * math.pi * i / n
            r_ = (1.0 + 0.24 * math.sin(3 * t_ + ph) + 0.16 * math.sin(5 * t_ + 2 * ph) + 0.10 * math.sin(8 * t_ + 3 * ph)
                  + 0.06 * math.sin(13 * t_ + 4 * ph) + 0.035 * math.sin(21 * t_ + 5 * ph))
            out.append((cu + rx * r_ * math.cos(t_), cv_ + ry * r_ * math.sin(t_)))
        return out
    def clip_u(poly, ua, ub):
        def cl(pl, keep, edge):
            res = []
            for i in range(len(pl)):
                a_, b_ = pl[i], pl[(i + 1) % len(pl)]
                ina, inb = keep(a_), keep(b_)
                if ina:
                    res.append(a_)
                if ina != inb:
                    t_ = (edge - a_[0]) / (b_[0] - a_[0])
                    res.append((edge, a_[1] + (b_[1] - a_[1]) * t_))
            return res
        pl = cl(poly, lambda p_: p_[0] >= ua, ua)
        if len(pl) >= 3:
            pl = cl(pl, lambda p_: p_[0] <= ub, ub)
        return pl if len(pl) >= 3 else []
    _clip_u0 = clip_u

    def clip_u(poly, ua, ub):                      # 가로(장 폭) + 세로(추 띠 위 ~ 윗단 아래) 모두 자른다: 걸개 아랫단 가장자리는 얼려 둔 기하라 그림이 넘으면 안 된다
        pl = _clip_u0(poly, ua, ub)
        if len(pl) < 3:
            return []
        sw = _clip_u0([(y, x) for x, y in pl], zb + 0.050, zb + 1.19)
        return [(x, y) for y, x in sw] if len(sw) >= 3 else []
    BLOBS = ((-0.020, zb + 0.150, 0.190, 0.105, 0.7), (-0.140, zb + 0.400, 0.062, 0.046, 1.9), (0.125, zb + 0.350, 0.040, 0.030, 3.1),
             (0.035, zb + 0.640, 0.210, 0.085, 2.3), (-0.110, zb + 0.930, 0.080, 0.055, 0.4), (0.105, zb + 1.050, 0.065, 0.050, 1.3))
    ua, ub = uc - hw, uc + hw
    for j, (cu, cv_, rx, ry, ph) in enumerate(BLOBS):
        land = blob(cu, cv_, rx, ry, ph)
        ring_o = blob(cu, cv_, rx * 1.16, ry * 1.20, ph)
        ring_i = blob(cu, cv_, rx * 1.10, ry * 1.13, ph)
        for nm_, pl, mat, t_ in (('land', land, 'M_chartland', 0.0034), ('isleiso', None, 'M_motif', 0.0030)):
            if pl is not None:
                c_ = clip_u([(x - uc, y) for x, y in pl], -hw, hw)
                if c_:
                    P.poly(c_, mat, t_, nm_)
        # 해안선(굵은 먹선): 육지 윤곽을 한 겹 불린 링
        edge_o = blob(cu, cv_, rx * 1.035, ry * 1.045, ph)
        co, ci = clip_u([(x - uc, y) for x, y in edge_o], -hw, hw), clip_u([(x - uc, y) for x, y in land], -hw, hw)
        if co and ci:
            P.poly(co, 'M_lacquer', 0.0030, 'coast')
            P.poly(ci, 'M_chartland', 0.0036, 'land2')
        # 등심선(바깥 한 겹): 바다 깊이를 나타내는 얇은 링
        ro, ri = clip_u([(x - uc, y) for x, y in ring_o], -hw, hw), clip_u([(x - uc, y) for x, y in ring_i], -hw, hw)
        if ro and ri:
            P.poly(ro, 'M_motif', 0.0028, 'iso')
            P.poly(ri, 'M_paper', 0.0030, 'iso2')
    # 나침반 장미(가운데 장): 작은 원과 십자 바늘
    if k == 1:
        cz = zb + 0.36
        P.poly(_circle_pts(0.028, 20, 0.0, cz), 'M_lacquer', 0.0040, 'rose')
        P.poly(_circle_pts(0.022, 20, 0.0, cz), 'M_screen', 0.0044, 'rose2')
        P.poly([(0.0, cz + 0.030), (0.007, cz), (0.0, cz - 0.030), (-0.007, cz)], 'M_lacquer', 0.0048, 'needle')
        P.poly([(-0.030, cz), (0.0, cz + 0.006), (0.030, cz), (0.0, cz - 0.006)], 'M_lacquer', 0.0048, 'needle')
    # 측심 점(바다 쪽에 흩뿌린 작은 점) + 위쪽 틀(현판 직사각형 선)
    for j, (du, dv) in enumerate(((-0.060, 0.330), (0.062, 0.520), (-0.045, 0.540), (0.050, 0.760), (-0.020, 0.800), (0.060, 0.870), (-0.058, 1.12), (0.0, 1.18))):
        if abs(du) < hw - 0.012:
            P.poly(_circle_pts(0.0068, 8, du, zb + dv), 'M_lacquer', 0.0030, 'snd')
    for dv in (1.20, 1.21):
        P.rect(-hw + 0.012, hw - 0.012, zb + dv - 0.0016, zb + dv + 0.0016, 'M_motif', 0.0028, 'grid')
    # 윗단: 막대에 말린 곳의 목재 띠와 집게
    P.rect(-hw - 0.004, hw + 0.004, U_TOP - 0.085, U_TOP - 0.040, 'M_lacquer', 0.006, 'batten')
    for sgn in (-1, 1):
        P.rect(sgn * hw * 0.62 - 0.014, sgn * hw * 0.62 + 0.014, U_TOP - 0.115, U_TOP - 0.020, 'M_metal_dark', 0.010, 'clip')
    return P.objs


def _wall_chart(P, iw, ih, kind):
    P.rect(-iw / 2, iw / 2, -ih / 2, ih / 2, 'M_paper', 0.006, 'paper')
    if kind == 'stars':          # 별자리표: 어두운 하늘 + 점 + 큰 고리
        P.rect(-iw / 2, iw / 2, -ih / 2, ih / 2, 'M_motif', 0.0075, 'sky')
        P.poly(_circle_pts(min(iw, ih) * 0.42, 28), 'M_lacquer', 0.0090, 'ring')
        P.poly(_circle_pts(min(iw, ih) * 0.40, 28), 'M_motif', 0.0098, 'ring2')
        rnd = [(-0.22, 0.12), (-0.10, -0.05), (0.02, 0.15), (0.14, 0.02), (0.25, 0.14), (0.20, -0.12), (-0.18, -0.14), (0.0, -0.02)]
        for i, (u, v) in enumerate(rnd):
            P.poly(_circle_pts(0.011, 8, u * iw / 0.6, v * ih / 0.4), 'M_screen', 0.0115, 'star')
        for i in range(len(rnd) - 1):
            pass
    elif kind == 'tide':         # 조석표: 가로 막대 여러 줄
        for j in range(7):
            v = -ih / 2 + 0.05 + j * (ih - 0.10) / 6
            wv = iw * (0.35 + 0.5 * abs(math.sin(j * 1.7)))
            P.rect(-iw / 2 + 0.03, -iw / 2 + 0.03 + wv, v - 0.012, v + 0.012, 'M_motif', 0.0085, 'tide')
        P.rect(-iw / 2 + 0.03, iw / 2 - 0.03, -ih / 2 + 0.012, -ih / 2 + 0.020, 'M_lacquer', 0.0085, 'base')
    elif kind == 'plan':         # 도면: 겹친 사각형 선
        for (u0, u1, v0, v1) in ((-0.17, 0.17, -0.28, 0.28), (-0.11, 0.11, -0.20, 0.10), (-0.05, 0.05, -0.12, -0.02)):
            P.rect(u0, u1, v0, v0 + 0.008, 'M_lacquer', 0.0085, 'pl')
            P.rect(u0, u1, v1 - 0.008, v1, 'M_lacquer', 0.0085, 'pl')
            P.rect(u0, u0 + 0.008, v0, v1, 'M_lacquer', 0.0085, 'pl')
            P.rect(u1 - 0.008, u1, v0, v1, 'M_lacquer', 0.0085, 'pl')
    else:                        # 해도
        P.rect(-iw / 2, iw / 2, -ih / 2, ih / 2, 'M_chartsea', 0.0075, 'sea')
        P.poly([(-0.40, -0.24), (-0.40, 0.16), (-0.30, 0.20), (-0.22, 0.10), (-0.12, 0.14), (-0.06, 0.02), (-0.14, -0.08),
                (-0.10, -0.24)], 'M_chartland', 0.0090, 'land')
        P.poly([(0.20, 0.05), (0.30, 0.10), (0.34, 0.02), (0.26, -0.04)], 'M_chartland', 0.0090, 'isle')
        for j in range(1, 4):
            v = -ih / 2 + ih * j / 4
            P.rect(-iw / 2, iw / 2, v - 0.0022, v + 0.0022, 'M_motif', 0.0095, 'grid')


def _make_look():
    """대상·복도·배치 장식. build() 마지막에서 한 번."""
    # --- 대상 오브젝트 번호
    for o in bpy.data.objects:
        n = o.name
        if n in ('lamp_shade', 'lamp_bulb'):
            o.pass_index = IDX['lamp']
        elif n in ('pitcher', 'pitcher_lemonade'):
            o.pass_index = IDX['jug']
        elif n.startswith('pitcher_handle') or n.startswith('pitcher_spout'):
            o.pass_index = IDX['jug']
        elif n == 'chart_e1_frame':
            o.pass_index = IDX['e1']
        elif n == 'chart_e2_frame':
            o.pass_index = IDX['e2']
        elif n == 'ink_smear':
            o.pass_index = IDX['smear']
        elif n in ('hanglamp_shade', 'hanglamp_bulb'):
            o.pass_index = IDX['pend']
    # --- 주전자: 손잡이(+y 쪽 고리)와 주둥이(-y 쪽). 접힌 판이 아니라 '주전자'로 읽히게(2차). 유리 재질 = 시선을 막지 않는다
    with _Into('LOOK'):
        px_, py_ = 3.95, 1.35
        hp = [(px_, py_ + 0.050, 0.945), (px_, py_ + 0.098, 0.930), (px_, py_ + 0.104, 0.865), (px_, py_ + 0.098, 0.808), (px_, py_ + 0.050, 0.790)]
        for i in range(len(hp) - 1):
            o = rb.beam('pitcher_handle%d' % i, hp[i], hp[i + 1], 0.0125, 'M_glass', 'look', seg=8)
            o.pass_index = IDX['jug']
        o = rb.beam('pitcher_spout', (px_, py_ - 0.040, 0.950), (px_, py_ - 0.090, 0.985), 0.020, 'M_glass', 'look', r2=0.012, seg=10)
        o.pass_index = IDX['jug']
    # --- 동쪽 벽 두 액자: 종이를 틀 앞으로 내밀고 내용을 그린다 (이름이 chart_e{1,2}_ 로 시작 = 대상 그룹)
    with _Into('LOOK'):
        for tag, cy, cz, sw, sh in (('e1', OVERRIDES['e1_y'], 1.65, 0.90, 0.62), ('e2', 3.40, 1.70, 0.70, 0.50)):
            xf = rb.RW - 0.013 - 0.0125                 # 틀 앞면
            P = _Plane(None, (xf, cy, cz), (0, -1, 0), (0, 0, 1), (-1, 0, 0), 'chart_%s_art' % tag)
            iw, ih = sw - 0.07, sh - 0.07
            P.rect(-iw / 2, iw / 2, -ih / 2, ih / 2, 'M_paper', 0.006, 'paper')
            if tag == 'e1':
                # 해도: 해안선 육지 + 섬 + 격자 + 나침반
                P.rect(-iw / 2, iw / 2, -ih / 2, ih / 2, 'M_chartsea', 0.0075, 'sea')
                land = [(-0.40, -0.24), (-0.40, 0.10), (-0.33, 0.16), (-0.26, 0.12), (-0.22, 0.19), (-0.14, 0.17),
                        (-0.10, 0.08), (-0.14, 0.00), (-0.08, -0.07), (-0.12, -0.14), (-0.06, -0.24)]
                P.poly([(u * 1.0, v) for u, v in land], 'M_chartland', 0.0090, 'land')
                P.poly([(0.20, 0.10), (0.27, 0.13), (0.31, 0.07), (0.26, 0.02), (0.19, 0.04)], 'M_chartland', 0.0090, 'isle')
                P.poly([(0.10, -0.15), (0.17, -0.13), (0.16, -0.19), (0.09, -0.20)], 'M_chartland', 0.0090, 'isle')
                for j in range(1, 4):
                    v = -ih / 2 + ih * j / 4
                    P.rect(-iw / 2, iw / 2, v - 0.0025, v + 0.0025, 'M_motif', 0.0095, 'grid')
                for j in range(1, 6):
                    u = -iw / 2 + iw * j / 6
                    P.rect(u - 0.0025, u + 0.0025, -ih / 2, ih / 2, 'M_motif', 0.0095, 'grid')
                P.poly(_circle_pts(0.060, 22, 0.30, -0.15), 'M_screen', 0.0100, 'rose')
                P.poly([(0.30, -0.075), (0.318, -0.15), (0.30, -0.225), (0.282, -0.15)], 'M_motif', 0.0108, 'needle')
                P.poly([(0.225, -0.15), (0.30, -0.132), (0.375, -0.15), (0.30, -0.168)], 'M_motif', 0.0108, 'needle')
            else:
                # 등대 그림: 밤하늘·바다·절벽·등대·불빛 줄기·달
                P.rect(-iw / 2, iw / 2, -ih / 2, ih / 2, 'M_motif', 0.0075, 'sky')
                P.rect(-iw / 2, iw / 2, -ih / 2, -ih / 2 + 0.15, 'M_chartland', 0.0090, 'sea')
                for j in range(3):
                    P.rect(-iw / 2 + 0.05 + 0.18 * j, -iw / 2 + 0.17 + 0.18 * j, -0.19 + 0.035 * (j % 2) + 0.02,
                           -0.19 + 0.035 * (j % 2) + 0.035, 'M_chartsea', 0.0098, 'foam')
                P.poly([(0.12, -ih / 2), (0.12, -0.12), (0.17, -0.07), (0.24, -0.09), (0.30, -0.12), (0.30, -ih / 2)],
                       'M_lacquer', 0.0100, 'cliff')
                P.poly([(0.185, -0.07), (0.205, 0.04), (0.255, 0.04), (0.275, -0.07)], 'M_screen', 0.0112, 'tower')
                P.poly([(0.192, -0.025), (0.198, 0.003), (0.262, 0.003), (0.268, -0.025)], 'M_lacquer', 0.0116, 'band')
                P.rect(0.200, 0.260, 0.04, 0.075, 'M_screen', 0.0120, 'lantern')
                P.poly([(0.195, 0.075), (0.230, 0.115), (0.265, 0.075)], 'M_lacquer', 0.0120, 'roof')
                P.poly([(0.20, 0.058), (-0.28, 0.17), (-0.28, 0.02)], 'M_chartsea', 0.0090, 'beam')
                P.poly(_circle_pts(0.045, 20, -0.20, 0.13), 'M_screen', 0.0100, 'moon')
            for o in P.objs:
                o['role'] = 'look'
                if tag == 'e2' and '_lantern' in o.name:
                    o['lantern'] = 1
    # --- 대상이 아닌 벽 액자 넷도 종이를 내민다(납작한 어두운 판으로 남으면 방이 죽어 보인다)
    with _Into('LOOK'):
        for tag, O, U, N, sw, sh, kind in (
                ('n1', (0.75, rb.RD - 0.013 - 0.0125, 1.75), (1, 0, 0), (0, -1, 0), 0.70, 0.50, 'stars'),
                ('n2', (3.85, rb.RD - 0.013 - 0.0125, 1.65), (1, 0, 0), (0, -1, 0), 0.60, 0.80, 'tide'),
                ('w1', (0.013 + 0.0125, 2.60, 1.75), (0, 1, 0), (1, 0, 0), 0.90, 0.62, 'coast'),
                ('w2', (0.013 + 0.0125, 4.00, 1.90), (0, 1, 0), (1, 0, 0), 0.50, 0.70, 'plan')):
            P = _Plane(None, O, U, (0, 0, 1), N, 'chart_%s_art' % tag)
            _wall_chart(P, sw - 0.07, sh - 0.07, kind)
            for o in P.objs:
                o['role'] = 'look'
    # --- 복도
    _make_corridor()
    _make_stage_set()
    _refresh_roles()


def _make_corridor():
    """토비(작은 아이)가 복도에서 보는 것: 징두리·러너·벽등·액자. 문틈 시선(토비->창)과 문 개구부는 건드리지 않는다."""
    with _Into('LOOK'):
        objs = []
        # 징두리(양쪽·남쪽 벽) + 윗 레일
        def wains(tag, x0, x1, y0, y1):
            objs.append(rb.box_ext('corr_wains_' + tag, x0, x1, y0, y1, 0.0, 0.92, 'M_wainscot', 'look'))
            if abs(x1 - x0) > abs(y1 - y0):
                objs.append(rb.box_ext('corr_rail_' + tag, x0 - 0.01, x1 + 0.01, y0 - (0.012 if y0 > -1.4 else 0), y1 + 0.012, 0.92, 0.97, 'M_wood_dark', 'look'))
            else:
                objs.append(rb.box_ext('corr_rail_' + tag, x0 - 0.012, x1 + 0.012, y0 - 0.01, y1 + 0.01, 0.92, 0.97, 'M_wood_dark', 'look'))
        wains('sw', -0.5, 0.64, -1.40, -1.372)
        wains('se', 1.16, 2.7, -1.40, -1.372)
        wains('w', -0.3, -0.272, -1.4, -0.16)
        wains('e', 2.672, 2.7, -1.4, -0.16)
        # 징두리 세로 판
        for i in range(5):
            x = -0.22 + i * 0.22
            if x < 0.58:
                objs.append(rb.box('corr_panel_s%d' % i, (0.16, 0.010, 0.62), (x, -1.366, 0.46), 'M_wood_dark', 'look'))
        for i in range(6):
            x = 1.30 + i * 0.22
            if x < 2.60:
                objs.append(rb.box('corr_panel_t%d' % i, (0.16, 0.010, 0.62), (x, -1.366, 0.46), 'M_wood_dark', 'look'))
        for i in range(5):
            y = -1.2 + i * 0.22
            objs.append(rb.box('corr_panel_w%d' % i, (0.010, 0.16, 0.62), (-0.266, y, 0.46), 'M_wood_dark', 'look'))
            objs.append(rb.box('corr_panel_e%d' % i, (0.010, 0.16, 0.62), (2.666, y, 0.46), 'M_wood_dark', 'look'))
        # 러너(길게 깐 융단): 문 앞을 가로지르지 않는 폭. 윗면 z 0.022
        objs.append(rb.box_ext('corr_runner', -0.30, 2.70, -0.92, -0.52, 0.012, 0.022, 'M_runner', 'look', bevel=False))
        objs.append(rb.box_ext('corr_runner_b1', -0.30, 2.70, -0.92, -0.89, 0.022, 0.026, 'M_motif', 'look', bevel=False))
        objs.append(rb.box_ext('corr_runner_b2', -0.30, 2.70, -0.55, -0.52, 0.022, 0.026, 'M_motif', 'look', bevel=False))
        for i in range(13):
            x = -0.20 + i * 0.22
            objs.append(rb.box_ext('corr_runner_d%d' % i, x, x + 0.06, -0.80, -0.64, 0.022, 0.025, 'M_screen', 'look', bevel=False))
        # 벽등: 남쪽 벽 시계 오른쪽, 차가운 유리 갓
        sx, sy, sz = 1.95, -1.372, 1.72
        objs.append(rb.box('corr_sconce_plate', (0.08, 0.016, 0.20), (sx, sy + 0.008, sz), 'M_wood_dark', 'look'))
        objs.append(rb.box('corr_sconce_arm', (0.016, 0.05, 0.016), (sx, sy + 0.04, sz - 0.04), 'M_metal_dark', 'look'))
        g = rb.sph('corr_sconce_glass', 0.055, (sx, sy + 0.085, sz), 'M_sconce', 'look', scale=(1, 1, 1.25), seg=18)
        objs.append(g)
        g['sconce'] = 1
        # 액자 두 점(시계 왼쪽·오른쪽 벽)
        for nm, cx, cz, w, h in (('a', 0.25, 1.55, 0.34, 0.46), ('b', 2.35, 1.50, 0.42, 0.30)):
            objs.append(rb.box('corr_frame_' + nm, (w, 0.022, h), (cx, -1.411 + 0.011 + 0.002, cz), 'M_wood_dark', 'look'))
            objs.append(rb.box('corr_art_' + nm, (w - 0.06, 0.006, h - 0.06), (cx, -1.411 + 0.022 + 0.004, cz), 'M_screen', 'look', bevel=False))
            objs.append(rb.box('corr_art2_' + nm, (w - 0.14, 0.006, h - 0.20), (cx, -1.411 + 0.022 + 0.008, cz - 0.02), 'M_motif', 'look', bevel=False))
        coll = _ll_coll('LL_corridor')
        for o in objs:
            o['corr'] = 1
        for o in bpy.data.objects:
            n = o.name
            if o.get('corr') or n.startswith(('corridor_', 'clock_', 'phone_', 'stool_', 'door_casing', 'door_threshold', 'wall_south', 'door_leaf', 'door_frame')):
                if o.name not in coll.objects:
                    coll.objects.link(o)
        LL_BLK['corridor'] = coll


STAGE_CORR_HIDE = ('corr_wains_sw', 'corr_rail_sw', 'corr_wains_se', 'corr_rail_se', 'corr_wains_e', 'corr_rail_e',
                   'corr_panel_s', 'corr_panel_t', 'corr_panel_e', 'corr_sconce_', 'corr_frame_', 'corr_art')


def _make_stage_set():
    """스테이지 그림(r00) 전용 세트. 파노라마에는 한 점도 나오지 않는다(role 'stage_only' 는 FP/PLAN 에서 숨김 + BVH 제외).
      * 복도 남쪽·동쪽 벽 장식(징두리·액자·벽등)은 스테이지에서만 숨긴다(hide_tp) - 낮은 앞벽이 복도 바닥을 가렸다.
      * 방-복도 사이 벽과 복도 동쪽 벽은 낮게 잘라 단면 띠로 보여 준다(문틀은 그대로 서 있다).
      * 옛 받침 판 대신 집 기초: 바깥벽이 어둠 속으로 떨어지고 벽널 줄눈과 홈통이 있다.
      * 복도 서쪽 벽에 차가운 벽등 + 시계의 문자판을 스테이지 쪽(남쪽) 면에도 낸다(진짜 문자판은 북쪽 면이라 카메라가 못 본다)."""
    for o in bpy.data.objects:
        if o.name.startswith(STAGE_CORR_HIDE):
            o['hide_tp'] = 1
    objs = []
    found = []
    corr = []
    with _Into('STAGE'):
        def B(name, x0, x1, y0, y1, z0, z1, mat, bevel=False, grp=None, idx=None):
            o = rb.box_ext(name, x0, x1, y0, y1, z0, z1, mat, 'stage_only', bevel=bevel)
            objs.append(o)
            if grp is not None:
                grp.append(o)
            if idx:
                o.pass_index = idx
            return o
        # 잘라낸 낮은 벽(방-복도 사이 두 토막, 복도 동쪽)
        B('stg_cut_a', -0.30, DOOR_CUT[0], -0.15, 0.0, 0.0, 0.40, 'M_wall')
        B('stg_cut_b', DOOR_CUT[1], rb.RW + 0.2, -0.15, 0.0, 0.0, 0.40, 'M_wall')
        B('stg_cut_e', 2.70, 2.90, -1.55, -0.15, 0.0, 0.92, 'M_wall', grp=corr)
        # 복도 남쪽 끝: 바닥판이 벽 자리까지 이어진다
        B('stg_lip', -0.50, 2.90, -1.55, -1.40, -0.05, 0.012, 'M_wood_dark', grp=corr)
        # 집 기초: 복도 블록 + 방 블록. 윗면은 바닥 밑에 숨는다
        F = -7.0
        B('stg_found_c', -0.50, 2.90, -1.55, -0.15, F, -0.05, 'M_stage', grp=found, idx=IDX['found'])
        B('stg_found_r', -0.20, rb.RW + 0.2, -0.15, rb.RD + 0.2, F, -0.05, 'M_stage', grp=found, idx=IDX['found'])
        # 바닥 슬래브 가장자리 띠(돌출)와 벽널 줄눈(가로 판), 빗물받이 홈통
        for tag, x0, x1, y in (('c', -0.50, 2.90, -1.55), ('r', 2.90, rb.RW + 0.2, -0.15)):
            B('stg_cornice_' + tag, x0 - 0.02, x1 + 0.02, y - 0.07, y, -0.26, -0.05, 'M_stage', grp=found, idx=IDX['found'])
            z = -0.52
            k = 0
            while z > -6.4:
                B('stg_rib_%s%d' % (tag, k), x0, x1, y - 0.022, y, z - 0.045, z + 0.045, 'M_stage', grp=found,
                  idx=IDX['found'])
                z -= 0.30 + 0.015 * k
                k += 1
        pipe = rb.cyl('stg_pipe', 0.045, 7.0, (2.62, -1.60, -3.5), 'M_metal_dark', 'stage_only', seg=12)
        objs.append(pipe)
        found.append(pipe)
        pipe.pass_index = IDX['found']
        for k, zz in enumerate((-0.6, -2.2, -3.8, -5.4)):
            b_ = B('stg_pipeband_%d' % k, 2.57, 2.67, -1.665, -1.555, zz - 0.03, zz + 0.03, 'M_stage', grp=found, idx=IDX['found'])
        # 서쪽 벽의 브래킷 등(차가운 흰빛 — 호박색은 램프와 대상 몫): 벽에서 팔을 내밀어 복도 위에 매단다
        sx = -0.30
        B('stg_sc_plate', sx, sx + 0.016, -1.00, -0.84, 1.78, 2.10, 'M_wood_dark', grp=corr)
        B('stg_sc_arm', sx + 0.016, sx + 0.40, -0.935, -0.905, 2.04, 2.07, 'M_metal_dark', grp=corr)
        B('stg_sc_cap', sx + 0.31, sx + 0.43, -0.98, -0.86, 1.995, 2.04, 'M_metal_dark', grp=corr)
        B('stg_sc_foot', sx + 0.31, sx + 0.43, -0.98, -0.86, 1.775, 1.805, 'M_metal_dark', grp=corr)
        g = rb.sph('stg_sc_glass', 0.075, (sx + 0.37, -0.92, 1.90), 'M_sconce', 'stage_only', scale=(1, 1, 1.45), seg=16)
        objs.append(g)
        corr.append(g)
        g['sconce'] = 1
        # 시계 문자판(남쪽 면): 창백한 판 + 어두운 테 + 바늘 두 개
        cx, fy = 0.90, -1.38
        r1 = rb.cyl('stg_clock_rim', 0.185, 0.020, (cx, fy - 0.006, 1.75), 'M_metal_dark', 'stage_only',
                    rot=(math.pi / 2, 0, 0), seg=32)
        r2 = rb.cyl('stg_clock_face', 0.158, 0.020, (cx, fy - 0.012, 1.75), 'M_paper', 'stage_only',
                    rot=(math.pi / 2, 0, 0), seg=32)
        h1 = B('stg_clock_h1', cx - 0.008, cx + 0.008, fy - 0.030, fy - 0.022, 1.75, 1.88, 'M_ink')
        h2 = B('stg_clock_h2', cx, cx + 0.095, fy - 0.030, fy - 0.022, 1.742, 1.758, 'M_ink')
        objs += [r1, r2]
        corr += [r1, r2, h1, h2]
    for o in objs:
        _vis(o, False)
    cf = _ll_coll('LL_found')
    for o in found:
        if o.name not in cf.objects:
            cf.objects.link(o)
    cs = _ll_coll('LL_stagecorr')
    cc = LL_BLK.get('corridor')
    for o in (list(cc.objects) if cc else []) + corr:
        if o.name not in cs.objects:
            cs.objects.link(o)
    LL_BLK['stage_found'] = cf
    LL_BLK['stage_corr'] = cs



def _stage_lights():
    """r00 전용 조명(평면 'tp' 에는 없다). 복도·기초에만 닿도록 빛 연결."""
    import style_B_ink as sb
    cf, cs = LL_BLK['stage_found'], LL_BLK['stage_corr']
    # 기존 조명이 기초를 밝게 칠하지 않게(복도 호박빛 웅덩이가 기초에 둥근 얼룩을 만들었다)
    for o in list(bpy.data.objects):
        if o.type == 'LIGHT':
            o.light_linking.blocker_collection = cf
    # 복도: 위에서 내리는 차가운 면광(복도 안 물체에만) + 서쪽 벽등의 차가운 웅덩이
    lo = sb.add_light('AREA', 'stg_corr_fill', (1.0, -0.8, 2.5), STG['corr_fill'], (0.55, 0.68, 1.0), (1.0, -0.8, 0.0),
                      size=2.6, shadow=False)
    lo.light_linking.receiver_collection = cs
    lo = sb.add_light('SPOT', 'stg_sconce', (0.07, -0.92, 1.88), STG['sconce'], (0.62, 0.78, 1.0), (0.5, -0.8, 0.0),
                      size=0.10, spot=105, blend=0.7)
    lo.light_linking.receiver_collection = cs
    # 기초: 위·앞에서 비스듬히 스치는 약한 면광. 아래로 갈수록 어두워진다(거리 감쇠)
    lo = sb.add_light('AREA', 'stg_found', (1.6, -3.2, 1.2), STG['found'], (0.52, 0.64, 0.95), (1.6, -1.55, -0.6),
                      size=4.0, shadow=False)
    lo.light_linking.receiver_collection = cf


STG = dict(corr_fill=110.0, sconce=230.0, found=520.0)


def art_lights(view):
    """최종 그림용 보조 조명. 빛 연결로 대상이 정해져 있어 방 전체의 밝기·밴드를 건드리지 않는다. set_lights 가 호출."""
    if view == 'stage':
        _stage_lights()
        return
    if view != 'fp':
        return
    import style_B_ink as sb
    # 가림막 앞 보조광(사람 쪽에서 + 대상 쪽에서 약하게): 병풍·해도가 방 안 어디서 봐도 형태가 읽히게
    for q in SLOTS:
        b = BLK.get(q)
        if b is None:
            continue
        spot = Vector((b.spot[0], b.spot[1], 0))
        c = Vector((b.c[0], b.c[1], 0))
        dd = Vector((b.d.x, b.d.y, 0))
        back = spot - dd * 0.45
        lo = sb.add_light('AREA', 'blkfill_%s_a' % q, (back.x, back.y, 2.35), 70, (0.80, 0.88, 1.0),
                          (c.x, c.y, 0.90), size=0.9, shadow=False)
        lo.light_linking.receiver_collection = LL_BLK[q]
        far = c + dd * 1.1
        lo2 = sb.add_light('AREA', 'blkfill_%s_b' % q, (far.x, far.y, 2.2), 26, (0.72, 0.82, 1.0),
                           (c.x, c.y, 1.0), size=0.9, shadow=False)
        lo2.light_linking.receiver_collection = LL_BLK[q]
    # 클로즈업 전용: 망원경(접안구·마개)과 궤(동쪽 면)에 형태가 읽히는 차가운 빛. 빛 연결이라 방 전체엔 영향이 없다
    tl = _ll_coll('LL_tele')
    cl = _ll_coll('LL_chest')
    for o in bpy.data.objects:
        n = o.name
        if n.startswith(('telescope_', 'scope_plug', 'tele_')) and n not in tl.objects:
            tl.objects.link(o)
        if n.startswith('chest_') and n not in cl.objects:
            cl.objects.link(o)
    d_, front = scope_axis()
    te = STAND['tele_eye']
    key = Vector((te[0] + 0.35, te[1] - 0.15, te[2] + 1.95))
    lo = sb.add_light('AREA', 'tele_key', tuple(key), 14, (0.80, 0.90, 1.0), tuple(front), size=0.5, shadow=False)
    lo.light_linking.receiver_collection = tl
    ym = 0.5 * (CHEST['y0'] + CHEST['y1'])
    lo = sb.add_light('AREA', 'chest_key', (2.55, ym - 0.2, 1.7), 30, (0.80, 0.90, 1.0), (CHEST['x1'], ym, 0.7), size=0.6,
                      shadow=False)
    lo.light_linking.receiver_collection = cl
    # 문틈으로 들어오는 차가운 복도 빛: 방 남쪽 절반의 벽·바닥에 큰 면의 층을 만든다(어두워 형태가 안 읽히던 곳)
    sb.add_light('SPOT', 'door_fill', (0.90, 0.20, 2.25), 50, (0.52, 0.66, 1.0), (2.3, 3.2, 0.6), size=0.35, spot=105,
                 blend=0.6)
    # 복도: 차가운 벽등 + 아주 약한 천장 면광(복도 물체에만 닿는다)
    cc = LL_BLK.get('corridor')
    if cc is not None:
        lo = sb.add_light('SPOT', 'corr_sconce', (1.95, -1.25, 1.75), 11, (0.62, 0.78, 1.0), (1.95, -0.6, 0.6),
                          size=0.15, spot=120, blend=0.8)
        lo.light_linking.receiver_collection = cc
        lo = sb.add_light('AREA', 'corr_fill', (0.9, -0.8, 2.45), 20, (0.55, 0.68, 1.0), (0.9, -0.8, 0.0), size=2.4,
                          shadow=False)
        lo.light_linking.receiver_collection = cc


def plain_lamp_on():
    """확대 창(r24) 전용: 매단 등의 갓 바닥을 막고 전구를 숨겨 눈알처럼 보이던 안쪽 고리를 없앤다.
    진짜 갓·전구는 숨기기만 하고(파노라마와 같은 모델 보존) 닫힌 복사본을 세운다. plain_lamp_off(h) 로 되돌린다."""
    sh = bpy.data.objects.get('hanglamp_shade')
    bulb = bpy.data.objects.get('hanglamp_bulb')
    if sh is None:
        return None
    me = sh.data.copy()
    bm = bmesh.new()
    bm.from_mesh(me)
    bnd = [e for e in bm.edges if e.is_boundary]
    if bnd:
        bmesh.ops.holes_fill(bm, edges=bnd, sides=64)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    cp = bpy.data.objects.new('hanglamp_shade_plain', me)
    for c in sh.users_collection:
        c.objects.link(cp)
    cp.matrix_world = sh.matrix_world.copy()
    cp.pass_index = sh.pass_index
    cp['role'] = 'look'
    cp.visible_shadow = False            # 원래 등과 같게(갓은 그림자를 드리우지 않는다)
    for k in ('hide_tp', 'hide_plan'):
        if k in sh:
            cp[k] = sh[k]
    h = (cp, sh, bulb, sh.hide_render, sh.hide_viewport, bulb.hide_render if bulb else False,
         bulb.hide_viewport if bulb else False)
    sh.hide_render = sh.hide_viewport = True
    if bulb:
        bulb.hide_render = bulb.hide_viewport = True
    bpy.context.view_layer.update()
    return h


def plain_lamp_off(h):
    if not h:
        return
    cp, sh, bulb, a, b, c, d = h
    me = cp.data
    bpy.data.objects.remove(cp, do_unlink=True)
    bpy.data.meshes.remove(me)
    sh.hide_render, sh.hide_viewport = a, b
    if bulb:
        bulb.hide_render, bulb.hide_viewport = c, d
    bpy.context.view_layer.update()


def look_dress():
    """sb.dress_scene 뒤: 매단 등을 어둡고 차갑게(대상 램프와 겨루지 않게), 벽등 유리는 은은한 방출."""
    import style_B_ink as sb
    m = bpy.data.materials.new('M_pend')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfDiffuse')
    b.inputs['Color'].default_value = (*sb.srgb_in((0.50, 0.58, 0.64)), 1)
    nt.links.new(b.outputs['BSDF'], out.inputs['Surface'])
    ob = bpy.data.objects.get('hanglamp_shade')
    if ob:
        ob.data.materials.clear()
        ob.data.materials.append(m)
    # 전구: 켜진 듯 보이지 않게 갓과 같은 차갑고 둔한 회청(방출 없음). 눈알처럼 보이던 밝은 원판을 없앤다(2차)
    ob = bpy.data.objects.get('hanglamp_bulb')
    if ob:
        ob.data.materials.clear()
        ob.data.materials.append(m)
    m3 = bpy.data.materials.new('M_sconceglow')
    m3.use_nodes = True
    nt = m3.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*sb.srgb_in((0.74, 0.86, 0.90)), 1)
    e.inputs['Strength'].default_value = 0.9
    nt.links.new(e.outputs['Emission'], out.inputs['Surface'])
    m4 = bpy.data.materials.new('M_lantern')
    m4.use_nodes = True
    nt = m4.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*sb.srgb_in((1.0, 0.70, 0.22)), 1)
    e.inputs['Strength'].default_value = 1.6
    nt.links.new(e.outputs['Emission'], out.inputs['Surface'])
    for o in bpy.data.objects:
        if o.get('lantern'):
            o.data.materials.clear()
            o.data.materials.append(m4)
    for o in bpy.data.objects:
        if o.get('sconce'):
            o.data.materials.clear()
            o.data.materials.append(m3)


# =====================================================================
# 빌드
# =====================================================================
def build(state=None):
    """장면을 처음부터 만든다. 반환: K (사건 쪽 사전)."""
    K.clear()
    LL_BLK.clear()
    Q.clear()
    Q.update(Q0)
    rb.build(bevel=0.004, faces=False)
    _look_mats()
    _apply_overrides()
    _make_chest()
    _make_plug()
    _make_blockers()
    _make_footprints()
    _refresh_roles()
    _make_look()
    _make_cameras()
    bpy.context.view_layer.update()      # 숨기기 전에 월드 행렬을 확정(숨긴 오브젝트는 이후 갱신되지 않는다)
    set_state(state)
    bpy.context.view_layer.update()
    return K


# =====================================================================
# 표본 점 (광선 검사·좌표 내보내기 공용)
# =====================================================================
def _lamp_pts(ext):
    out = []
    zs = (1.315, 1.365, 1.415) if ext else (1.325, 1.365, 1.405)
    dys = (-0.07, 0.0, 0.07) if ext else (-0.04, 0.0, 0.04)
    for z in zs:
        r = 0.10 - 0.05 * (z - 1.305) / 0.12
        for dy in dys:
            out.append((0.29 + 0.5 * r, 3.30 + dy, z))
    return out


def lamp_pts():
    return _lamp_pts(False)


def lamp_ext():
    return _lamp_pts(True)


def pitcher_pts():
    return [(3.95, 1.35 + dy, z) for z in (0.80, 0.865, 0.93) for dy in (-0.03, 0.0, 0.03)]


def pitcher_ext():
    return [(3.95, 1.35 + dy, z) for z in (0.775, 0.865, 0.955) for dy in (-0.045, 0.0, 0.045)]


def e1_pts():
    y = OVERRIDES['e1_y']
    return [(4.378, y + dy, 1.65 + dz) for dz in (-0.15, 0, 0.15) for dy in (-0.25, 0, 0.25)]


def e1_ext():
    y = OVERRIDES['e1_y']
    return [(4.378, y + dy, 1.65 + dz) for dz in (-0.28, 0, 0.28) for dy in (-0.40, 0, 0.40)]


def e2_pts():
    return [(4.378, 3.40 + dy, 1.70 + dz) for dz in (-0.12, 0, 0.12) for dy in (-0.20, 0, 0.20)]


def e2_ext():
    return [(4.378, 3.40 + dy, 1.70 + dz) for dz in (-0.22, 0, 0.22) for dy in (-0.30, 0, 0.30)]


TPTS = dict(lamp=lamp_pts, pitcher=pitcher_pts, e1=e1_pts, e2=e2_pts)
TPTS_EXT = dict(lamp=lamp_ext, pitcher=pitcher_ext, e1=e1_ext, e2=e2_ext)


def target_points(q, ext=False):
    """슬롯 q 의 주장 대상 표본 점(보이는 쪽 3x3 / 가려야 하는 쪽 전체 틀)"""
    return (TPTS_EXT if ext else TPTS)[Q_TGT[q][0]]()


def pale_pts():
    cx, cy = rb.CASE_C
    pc = (cx - 0.02, cy + 0.04)
    pw, pl = 0.46, 0.62
    z = 0.708
    return [(pc[0], pc[1], z)] + [(pc[0] + sx * (pw / 2 - 0.03), pc[1] + sy * (pl / 2 - 0.03), z)
                                  for sx in (-1, 1) for sy in (-1, 1)]


def smear_pts():
    th = math.radians(rb.DRAFT_DEG)
    t = Vector((math.cos(th), 0, math.sin(th)))
    n = Vector((-math.sin(th), 0, math.cos(th)))
    p0 = Vector((rb.DRAFT_LOW_X, rb.CASE_C[1], rb.DRAFT_LOW_Z))
    pc = p0 + t * 0.62 + n * 0.0042
    base = pc + Vector((0, 1, 0)) * 0.10
    return [tuple(base + t * s + n * 0.003) for s in (-0.40, -0.20, 0.0, 0.20, 0.40)]


def tongs_pts():
    """젖은 집게 표본 3점: 막대 중심선의 15% · 50% · 85% 에서 판 법선 쪽으로 6mm 위."""
    a, b = K['tongs_ends']
    th = math.radians(rb.DRAFT_DEG)
    n = Vector((-math.sin(th), 0, math.cos(th)))
    return [tuple(a + (b - a) * f + n * 0.006) for f in (0.15, 0.5, 0.85)]


def scope_pts(hide=None):
    """접안구 앞(눈 쪽) 표본 5점. T 이면 튀어나온 마개 앞면, 아니면 접안구 앞면."""
    d, front = scope_axis()
    hide = hide or STATE.get('hide', 'N')
    off = 0.030 if hide == 'T' else 0.0
    base = front - d * (off + 0.004)
    up, side = Vector((0, 0, 1)), Vector((1, 0, 0))
    return [tuple(base)] + [tuple(base + (side * sx + up * sz) * 0.014) for sx in (-1, 1) for sz in (-1, 1)]


def chest_pts():
    c = CHEST
    ym = 0.5 * (c['y0'] + c['y1'])
    z = lid_top_z() - 0.065
    return [(c['x1'] + 0.035, ym + dy, z) for dy in (-0.08, 0.0, 0.08)] + [(c['x1'] + 0.035, ym, z)]


def eye_pos(spot, eye):
    return (spot[0], spot[1], fz(spot[0], spot[1]) + eye)


def bbox_of(objs):
    """오브젝트들의 월드 경계 상자 -> (중심 xyz, 반길이 xyz)"""
    bpy.context.view_layer.update()
    mn = [1e9] * 3
    mx = [-1e9] * 3
    for o in objs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            for i in range(3):
                mn[i] = min(mn[i], w[i])
                mx[i] = max(mx[i], w[i])
    return [(mn[i] + mx[i]) / 2 for i in range(3)], [(mx[i] - mn[i]) / 2 for i in range(3)]


def layout():
    """서는 자리·눈 높이·대상·핫스팟·가림막의 세계 좌표 (현재 장면에서 계산)."""
    out = dict(room=[rb.RW, rb.RD, rb.RH], spots={}, blockers={}, targets={}, hot={},
               mark=dict(x=MARK[0], y=MARK[1], z=MARK_Z),
               window=dict(x0=rb.WIN_X0, x1=rb.WIN_X1, z0=rb.WIN_Z0, z1=rb.WIN_Z1, bar=OVERRIDES['crossbar_z'],
                           bar_t=rb.CROSS_T, plane_y=round(rb.RD + 0.03, 3)))
    for sid, sp in STAND.items():
        e = dict(x=sp[0], y=sp[1], z=round(sp[2], 3))
        e.update(SPOT_DEFS.get(sid, {}))
        e.setdefault('eye', DET_EYE)
        out['spots'][sid] = e
    for q in SLOTS:
        b = BLK[q]
        out['blockers'][q] = dict(x=round(b.c[0], 3), y=round(b.c[1], 3), w=b.w, Ltop=b.Ltop, Ubottom=b.Ubottom,
                                  dir=[round(b.d.x, 4), round(b.d.y, 4)], frac=b.frac, dist=round(b.dspot, 3),
                                  spot=SPOT_OF[q])
        pts = target_points(q)
        c = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
        out['targets'][q] = dict(group=Q_TGT[q][0], x=round(c[0], 3), y=round(c[1], 3), z=round(c[2], 3))
    br = rb.KEY['by_role']
    c, r = bbox_of([o for o in br['shard']])
    out['hot']['shards'] = dict(x=c[0], y=c[1], z=0.80, r=max(r[0], r[1]))
    sm = smear_pts()
    out['hot']['wet'] = dict(x=sum(p[0] for p in sm) / 5, y=sm[2][1], z=sm[2][2], r=0.35)
    tg = tongs_pts()
    out['hot']['tongs'] = dict(x=tg[1][0], y=tg[1][1], z=tg[1][2], r=0.15)
    sc = scope_pts('N')
    out['hot']['scope'] = dict(x=sc[0][0], y=sc[0][1], z=sc[0][2], r=0.06)
    cc = CHEST
    out['hot']['chest'] = dict(x=0.5 * (cc['x0'] + cc['x1']), y=0.5 * (cc['y0'] + cc['y1']), z=lid_top_z(), r=0.30)
    c, r = bbox_of(br['puddle'])
    out['hot']['puddle'] = dict(x=c[0], y=c[1], z=0.01, r=max(r[0], r[1]))
    for o in br['puddle']:
        if o.name == 'puddle_b':
            c, r = bbox_of([o])
            out['hot']['puddle2'] = dict(x=c[0], y=c[1], z=0.01, r=max(r[0], r[1]))
        else:
            c, r = bbox_of([o])
            out['hot']['puddle'] = dict(x=c[0], y=c[1], z=0.01, r=max(r[0], r[1]))
    c, r = bbox_of(br['wet_floor'])
    out['hot']['rain'] = dict(x=c[0], y=c[1], z=0.01, r=max(r[0], r[1]))
    pr = K['prints']
    out['hot']['prints_start'] = dict(x=pr[0]['x'], y=pr[0]['y'], z=fz(pr[0]['cx'], pr[0]['cy']), r=0.12)
    out['hot']['prints_end'] = dict(x=pr[-1]['x'], y=pr[-1]['y'], z=fz(pr[-1]['cx'], pr[-1]['cy']), r=0.12)
    return out


# =====================================================================
# 투영 (카메라 정의로 직접 계산)
# =====================================================================
def cam_project(key, p):
    """월드 점 -> (u, v) 이미지 왼쪽 위 기준 0..1. 뒤에 있으면 None."""
    c = CAMS[key]
    o = cam_object(key)
    q = o.matrix_world.inverted() @ Vector(p)
    w, h = c['px']
    asp = w / h
    if c['kind'] == 'persp':
        if -q.z <= 1e-6:
            return None
        t = math.tan(math.radians(c['vfov']) / 2)
        xn = (q.x / -q.z) / (t * asp)
        yn = (q.y / -q.z) / t
    else:
        xn = q.x / (c['scale'] * asp / 2)
        yn = q.y / (c['scale'] / 2)
    return (0.5 + xn / 2, 0.5 - yn / 2)


def pano_dir(eye, p):
    """눈에서 점으로의 (yaw, pitch, dist). 도. yaw 0 = 북, +90 = 동(시계 방향)."""
    dx, dy, dz = p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]
    hd = math.hypot(dx, dy)
    return math.degrees(math.atan2(dx, dy)), math.degrees(math.atan2(dz, hd)), math.sqrt(hd * hd + dz * dz)


def pano_px(eye, p):
    yaw, pitch, _ = pano_dir(eye, p)
    return ((yaw + 180.0) * (PANO_PX[0] / 360.0),
            (PANO_PITCH[1] - pitch) * (PANO_PX[1] / (PANO_PITCH[1] - PANO_PITCH[0])))


# =====================================================================
# 광선 검사용 BVH 묶음
# =====================================================================
SKIP_ROLES = {'cliff', 'sea', 'lighthouse', 'lighthouse_lamp', 'stage_base', 'stage_only', 'figure_detective', 'figure_maya',
              'silhouette', 'light_anchor', 'door_leaf', 'globe_root', 'easel_root', 'decal'}


def classify(o):
    n = o.name
    r = o.get('role')
    if o.type != 'MESH' or r in SKIP_ROLES:
        return None
    if r == 'blocker':
        return 'blk:%s:%s' % (o['slot'], o['variant'])
    if n == 'scope_plug':
        return 'plug'
    if n == 'chest_paper_D':
        return 'paperD'
    if n == 'lamp_shade':
        return 'lamp'
    if n in ('pitcher', 'pitcher_lemonade') or n.startswith(('pitcher_handle', 'pitcher_spout')):
        return 'pitcher'
    if n.startswith('chart_e1_'):
        return 'e1'
    if n.startswith('chart_e2_'):
        return 'e2'
    if r == 'shard':
        return 'shard'
    if r == 'case_pale_rect':
        return 'pale'
    if r == 'ink_smear':
        return 'smear'
    if r == 'ice_tongs':
        return 'tongs'
    if n == 'telescope_eyepiece':
        return 'eyep'
    mats = o.data.materials
    if mats and mats[0] and mats[0].name == 'M_glass':
        return None            # 투명(창유리·유리잔 등)은 시선을 막지 않는다
    return 'rest'


def _mesh_world(o, dg, raw):
    if raw:
        mw = o.matrix_world
        return [mw @ v.co for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons]
    eo = o.evaluated_get(dg)
    me = eo.to_mesh()
    mw = eo.matrix_world
    verts = [mw @ v.co for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    eo.to_mesh_clear()
    return verts, polys


def make_bvh(objs, dg):
    V, Pp, names = [], [], []
    for o in objs:
        raw = bool(o.get('role') == 'blocker' or o.get('state_obj') or o.hide_viewport)
        v, p = _mesh_world(o, dg, raw)
        off = len(V)
        V += v
        for q in p:
            Pp.append(tuple(i + off for i in q))
            names.append(o.name)
    if not Pp:
        return None
    return (BVHTree.FromPolygons(V, Pp), names)


class World:
    """현재 장면의 모든 메시를 그룹별 BVH 로 묶는다. 가림막·마개·종이 띠는 동적(상태에 따라 켠다)."""

    def __init__(self):
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        by = {}
        for o in bpy.data.objects:
            g = classify(o)
            if g:
                by.setdefault(g, []).append(o)
        self.groups, self.dyn = {}, {}
        for g, objs in by.items():
            t = make_bvh(objs, dg)
            if g.startswith('blk:') or g in ('plug', 'paperD'):
                self.dyn[g] = t
            else:
                self.groups[g] = t
        self.door = make_bvh([rb.KEY['door_leaf'], bpy.data.objects['door_knob']], dg)
        self.names = {g: set(t[1]) for g, t in list(self.groups.items()) + list(self.dyn.items()) if t}

    def names_of(self, g):
        return self.names.get(g, set())

    def dyn_trees(self, variants=None, hide='N', door=True, extra=()):
        out = []
        for q, k in (variants or {}).items():
            if k:
                out.append(self.dyn['blk:%s:%s' % (q, k)])
        if hide == 'T' and self.dyn.get('plug'):
            out.append(self.dyn['plug'])
        if hide == 'D' and self.dyn.get('paperD'):
            out.append(self.dyn['paperD'])
        if door and self.door:
            out.append(self.door)
        out += list(extra)
        return out

    def static_trees(self, exclude=()):
        return [v for k, v in self.groups.items() if k not in exclude and v]

    def rebuild_door(self):
        dg = bpy.context.evaluated_depsgraph_get()
        self.door = make_bvh([rb.KEY['door_leaf'], bpy.data.objects['door_knob']], dg)


def combos():
    """가림막 16조합 (슬롯 4 x L/U)"""
    for ks in itertools.product('LU', repeat=4):
        yield dict(zip(SLOTS, ks))
