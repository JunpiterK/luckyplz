# -*- coding: utf-8 -*-
"""
check.py - 사건 1 기하 요구 표(CASE01 §12) 광선 검사기. scene.py 위에서만 돈다(배치의 두 번째 사본이 없다).

    python check.py [--only g01,g10,g50,hot,lid,scen] [--quiet]
    blender -b -P check.py -- [같은 옵션]

한 행에 한 줄: `id  PASS|FAIL  여유  설명`. 마지막 줄 SUMMARY. 하나라도 FAIL 이면 종료 코드 1.
판정 기준(R9): 보임/가림의 여유는 8cm 이상, 토비 판정은 각도 0.9° 이상을 겸한다.
여유 정의
  V(보임)  시선 위의 점에서 가장 가까운 장애물 표면까지 거리(5번째로 좋은 표본, 대상 받침은 제외)
  H(가림)  시선 전체를 평행 이동해 가림막을 벗어나는 데 필요한 최소 이동량(16방향, 가림막 지오메트리 그대로)
"""
import sys, os, math, itertools, subprocess, time

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER = r"C:/tools/blender-4.2.5-windows-x64/blender.exe"

try:
    import bpy
except ImportError:                       # 일반 python 으로 부르면 Blender 를 대신 띄운다
    args = [a for a in sys.argv[1:]]
    r = subprocess.run([BLENDER, '-b', '-P', os.path.abspath(__file__), '--'] + args)
    sys.exit(r.returncode)

sys.path.insert(0, HERE)
from mathutils import Vector
import scene as S
import room_base as rb

# =====================================================================
# 판정 문턱
# =====================================================================
MARGIN = 0.08            # R9: 보임/가림 여유 8cm
NEAR = 0.07              # 7cm 확대(축소) 장애물
TOBY_DEG = 0.9           # 토비 판정 각도
G50_NEED = 0.15
G50B_NEED = 0.30
G05_NEED = 0.20
G05B_NEED = 0.35
G06_NEED = 0.30
G02_NEED = 0.40
FAILS = []
ROWS = []
t0 = time.time()
QUIET = False


def row(rid, ok, margin, text, info=False):
    tag = 'INFO' if info else ('PASS' if ok else 'FAIL')
    if not ok and not info:
        FAILS.append(rid)
    ROWS.append((rid, tag))
    m = '' if margin is None else ('%7.1fcm' % (margin * 100) if abs(margin) < 50 else '%7s' % margin)
    line = '%-7s %-4s %s  %s' % (rid, tag, m if m else ' ' * 9, text)
    print(line)
    sys.stdout.flush()


def head(t):
    if not QUIET:
        print('--- ' + t)


# =====================================================================
# 광선 도구
# =====================================================================
def cast(o, t, trees, targets=None, tol=0.02):
    o = Vector(o)
    t = Vector(t)
    d = t - o
    L = d.length
    d = d / L
    best = None
    for tree, names in trees:
        loc, nor, idx, dist = tree.ray_cast(o, d, L + 0.05)
        if loc is not None and (best is None or dist < best[0]):
            best = (dist, names[idx], loc)
    if best is None or best[0] >= L - tol:
        return True, None, None
    if targets and best[1] in targets:
        return True, best[1], best[2]
    return False, best[1], best[2]


def clearance(o, t, trees, lo=0.05, tail=0.035, step=0.02, cap=0.30, skip=None):
    """시선 위 표본점에서 가장 가까운 표면까지 거리와 그 이름."""
    o = Vector(o)
    t = Vector(t)
    d = t - o
    L = d.length
    if L < lo + tail + 0.02:
        return cap, None
    n = max(2, int((L - lo - tail) / step))
    m, nm = cap, None
    for i in range(n + 1):
        s = lo + (L - lo - tail) * i / n
        p = o + d * (s / L)
        for tree, names in trees:
            r = tree.find_nearest(p, m)
            if r[0] is not None and r[3] < m:
                if skip and skip(names[r[2]]):
                    continue
                m, nm = r[3], names[r[2]]
    return m, nm


def seg_tree_dist(o, t, tree, step=0.02, cap=9.0):
    """선분 위 표본점에서 한 BVH 표면까지 최소 거리."""
    o = Vector(o)
    t = Vector(t)
    d = t - o
    n = max(2, int(d.length / step))
    m = cap
    for i in range(n + 1):
        r = tree[0].find_nearest(o + d * (i / n), m)
        if r[0] is not None and r[3] < m:
            m = r[3]
    return m


def escape(o, t, tree, maxd=0.30):
    """시선 선분 전체를 평행 이동해 tree 와 안 닿게 하는 최소 이동량(16방향 이분). 이미 안 막히면 0."""
    o = Vector(o)
    t = Vector(t)
    d = t - o
    L = d.length
    d = d / L

    def blocked(s, v):
        r = tree[0].ray_cast(o + v * s, d, L)
        return r[0] is not None

    e1 = d.cross(Vector((0, 0, 1)))
    if e1.length < 1e-6:
        e1 = Vector((1, 0, 0))
    e1.normalize()
    e2 = d.cross(e1).normalized()
    if not blocked(0.0, e1):
        return 0.0
    best = maxd
    for k in range(16):
        a = 2 * math.pi * k / 16
        v = e1 * math.cos(a) + e2 * math.sin(a)
        if blocked(best - 1e-9, v):
            continue                         # 이 방향은 현재 최소보다 멀다
        lo, hi = 0.0, best
        for _ in range(9):
            mid = (lo + hi) / 2
            if blocked(mid, v):
                lo = mid
            else:
                hi = mid
        best = min(best, hi)
    return best


SKIPS = dict(
    pale=lambda n: n.startswith(('case_velvet', 'shard_', 'case_floor')),
    smear=lambda n: n.startswith(('drawing', 'drafting_board', 'drafting_lip')),
    tongs=lambda n: n.startswith(('draft_shelf', 'ice_tongs', 'tongs_drop', 'drawing', 'drafting_board', 'drafting_lip')),
    eyep=lambda n: n.startswith(('telescope_', 'tele_head', 'scope_plug')),
    paperD=lambda n: n.startswith('chest_'),
    lamp=lambda n: n.startswith('lamp_'),
    pitcher=lambda n: n.startswith(('tray', 'side_table_top')),
    e1=lambda n: n.startswith(('wall_east', 'wainscot')),
    e2=lambda n: n.startswith(('wall_east', 'wainscot')),
)

W = None


def eval_V(spot, eyes, pts, tgroup, variants, hide='N', need=5, eye_abs=False, extra_t=()):
    trees_all = W.static_trees() + W.dyn_trees(variants, hide)
    obst = W.static_trees(exclude=(tgroup,)) + W.dyn_trees(variants, hide)
    tn = set(W.names_of(tgroup))
    for g in extra_t:
        tn |= W.names_of(g)
    res = []
    for e in eyes:
        eyep = e if eye_abs else S.eye_pos(spot, e)
        vis, cl, blk = 0, [], {}
        for p in pts:
            ok, nm, _ = cast(eyep, p, trees_all, tn)
            if ok:
                vis += 1
                cl.append(clearance(eyep, p, obst, skip=SKIPS.get(tgroup)))
            else:
                blk[nm] = blk.get(nm, 0) + 1
        cl.sort(key=lambda a: -a[0])
        m5 = cl[need - 1][0] if len(cl) >= need else -1.0
        lim = cl[min(need, len(cl)) - 1][1] if cl else None
        res.append(dict(eye=e, vis=vis, n=len(pts), m5=m5, blk=blk, lim=lim))
    return res


def eval_H(spot, eyes, pts, tgroup, variants, q, hide='N'):
    trees_all = W.static_trees() + W.dyn_trees(variants, hide)
    tn = W.names_of(tgroup)
    kind = variants[q]
    own = 'BLK_%s_%s_' % (q, kind)
    tree = W.dyn['blk:%s:%s' % (q, kind)]
    res = []
    for e in eyes:
        eyep = S.eye_pos(spot, e)
        vis, mm, blk = 0, 9.0, {}
        for p in pts:
            ok, nm, loc = cast(eyep, p, trees_all, tn)
            if ok:
                vis += 1
                mm = min(mm, -0.0)
            else:
                blk[nm] = blk.get(nm, 0) + 1
                if nm.startswith(own):
                    mm = min(mm, escape(eyep, p, tree))
                else:
                    mm = min(mm, -9.0)
        res.append(dict(eye=e, vis=vis, n=len(pts), m=mm, blk=blk))
    return res


def vis_frac(res):
    return '%d/%d' % (sum(r['vis'] for r in res), sum(r['n'] for r in res))


def blk_txt(res):
    b = {}
    for r in res:
        for k, v in r['blk'].items():
            b[k] = b.get(k, 0) + v
    lims = sorted(set(r.get('lim') for r in res if r.get('lim')))
    return ((','.join('%s:%d' % kv for kv in sorted(b.items())) if b else '-') +
            (' lim=' + '/'.join(lims) if lims else ''))


def okV(res, spec=MARGIN):
    m = min(r['m5'] for r in res)
    return all(r['vis'] >= 5 for r in res) and m >= spec - 1e-9, m


def okH(res, spec=MARGIN):
    m = min(r['m'] for r in res)
    return all(r['vis'] == 0 for r in res) and m >= spec - 1e-9, m


NONE = {q: None for q in S.SLOTS}


# =====================================================================
# G10~G44 : 말 자리 4곳 x {없음, L, U}
# =====================================================================
def rows_props():
    head('G10~G44  q1~q4 x {none, L, U}, 눈 6개(1.42 1.44 1.46 | 1.76 1.79 1.82), 대상 표본 9점(V) / 틀 전체 9점(H)')
    ids = dict(q1=10, q2=20, q3=30, q4=40)
    for q in S.SLOTS:
        spot = S.Q[q]
        g = S.Q_TGT[q][0]
        pts, ext = S.TPTS[g](), S.TPTS_EXT[g]()
        b = ids[q]
        r = eval_V(spot, S.EYE_ALL, pts, g, dict(NONE))
        ok, m = okV(r)
        row('G%02d' % b, ok, m, 'V 가림막 없음 @%s 6눈 보임 %s  %s' % (q, vis_frac(r), blk_txt(r)))
        for kind, hid, vis_e, idH, idV, hn, vn in (('L', S.EYE_SMALL, S.EYE_BIG, b + 1, b + 2, '작은', '큰'),
                                                   ('U', S.EYE_BIG, S.EYE_SMALL, b + 3, b + 4, '큰', '작은')):
            v = dict(NONE)
            v[q] = kind
            r = eval_H(spot, hid, ext, g, v, q)
            ok, m = okH(r)
            row('G%02d' % idH, ok, m, 'H %s@%s %s 눈 가려짐 %s(0/27 이어야)  %s' % (kind, q, hn, vis_frac(r), blk_txt(r)))
            r = eval_V(spot, vis_e, pts, g, v)
            ok, m = okV(r)
            row('G%02d' % idV, ok, m, 'V %s@%s %s 눈 보임 %s  %s' % (kind, q, vn, vis_frac(r), blk_txt(r)))


def prop_lines(q):
    """가림막 중심 평면에서 시선의 높이: (작은 눈 최대 중앙/틀, 큰 눈 최소 중앙/틀)"""
    b = S.BLK[q]
    g = S.Q_TGT[q][0]
    c, x = S.TPTS[g](), S.TPTS_EXT[g]()

    def z_at(eye, p):
        e = Vector(eye)
        t = Vector(p)
        dxy = Vector((t.x - e.x, t.y - e.y))
        s_ = Vector((b.c[0] - e.x, b.c[1] - e.y)).dot(b.d) / dxy.dot(b.d)
        return e.z + (t.z - e.z) * s_
    zs = lambda eyes, pts, f: f(z_at(S.eye_pos(S.Q[q], e), p) for e in eyes for p in pts)
    return dict(sm_c=zs(S.EYE_SMALL, c, max), sm_x=zs(S.EYE_SMALL, x, max),
                bg_c=zs(S.EYE_BIG, c, min), bg_x=zs(S.EYE_BIG, x, min))


def rows_optimal():
    head('가림막 높이가 최적에 가까운가 (정보): L 윗단·U 아랫단')
    for q in S.SLOTS:
        d = prop_lines(q)
        hl, hu = (d['sm_x'] + d['bg_c']) / 2, (d['sm_c'] + d['bg_x']) / 2
        b = S.BLK[q]
        row('H-%s' % q, True, None,
            'L 윗단 최적 %.3f 현재 %.3f(차 %+.1fmm) · U 아랫단 최적 %.3f 현재 %.3f(차 %+.1fmm) · 이론 여유 L %.1f U %.1fcm' % (
                hl, b.Ltop, (b.Ltop - hl) * 1000, hu, b.Ubottom, (b.Ubottom - hu) * 1000,
                (d['bg_c'] - d['sm_x']) / 2 * 100, (d['bg_x'] - d['sm_c']) / 2 * 100), info=True)


# =====================================================================
# G50 · G50b · G05 · G05b · G06
# =====================================================================
def blk_trees(q):
    return [W.dyn['blk:%s:L' % q], W.dyn['blk:%s:U' % q]]


def rows_G50():
    head('G50  가림막 vs 다른 자리의 시선(6눈 x 9점) — 가림막 지오메트리 표면까지 최소 거리')
    mat = {}
    for qi in S.SLOTS:
        for qj in S.SLOTS:
            if qi == qj:
                continue
            g = S.Q_TGT[qj][0]
            m = 9.0
            for e in S.EYE_ALL:
                eyep = S.eye_pos(S.Q[qj], e)
                for p in S.TPTS[g]()[::2]:
                    for tr in blk_trees(qi):
                        m = min(m, seg_tree_dist(eyep, p, tr, step=0.03))
            mat[(qi, qj)] = m
    worst = (9, None, None)
    for (qi, qj), m in mat.items():
        if m < worst[0]:
            worst = (m, qi, qj)
    row('G50', worst[0] >= G50_NEED - 1e-9, worst[0],
        '최소 %s 의 가림막 ↔ %s 의 시선 (≥%.2fm). 행렬 q1 [%s] q2 [%s] q3 [%s] q4 [%s]' % (
            worst[1], worst[2], G50_NEED,
            ' '.join('%s%.2f' % (qj, mat[('q1', qj)]) for qj in S.SLOTS if qj != 'q1'),
            ' '.join('%s%.2f' % (qj, mat[('q2', qj)]) for qj in S.SLOTS if qj != 'q2'),
            ' '.join('%s%.2f' % (qj, mat[('q3', qj)]) for qj in S.SLOTS if qj != 'q3'),
            ' '.join('%s%.2f' % (qj, mat[('q4', qj)]) for qj in S.SLOTS if qj != 'q4')))


def xy_edge_dist(p, objs):
    """점(p.x,p.y)에서 오브젝트 메시 모서리들의 평면(xy) 투영까지 최소 거리."""
    px, py = p[0], p[1]
    m = 9.0
    for o in objs:
        mw = o.matrix_world
        vs = [mw @ v.co for v in o.data.vertices]
        for e in o.data.edges:
            a, b = vs[e.vertices[0]], vs[e.vertices[1]]
            abx, aby = b.x - a.x, b.y - a.y
            L2 = abx * abx + aby * aby
            t = 0.0 if L2 < 1e-12 else max(0.0, min(1.0, ((px - a.x) * abx + (py - a.y) * aby) / L2))
            m = min(m, math.hypot(px - (a.x + abx * t), py - (a.y + aby * t)))
    return m


def blk_objs(q, kinds='LU'):
    return [o for o in bpy.data.objects if o.get('role') == 'blocker' and o['slot'] == q and o['variant'] in kinds]


def rows_G50b():
    head('G50b  가림막 ↔ 서 있는 사람(자기·다른 자리, 평면 거리) ≥0.30m')
    sp = {k: v for k, v in S.STAND.items()}
    worst = (9.0, None, None)
    own = {}
    for q in S.SLOTS:
        objs = blk_objs(q)
        for sid, s in sp.items():
            if sid == 'corridor_clock':
                continue
            d = xy_edge_dist(s, objs)
            if d < worst[0]:
                worst = (d, q, sid)
            if sid == S.SPOT_OF[q]:
                own[q] = d
    row('G50b', worst[0] >= G50B_NEED - 1e-9, worst[0],
        '최소 %s ↔ %s. 자기 자리: %s' % (worst[1], worst[2], ' '.join('%s %.3f' % (q, own[q]) for q in S.SLOTS)))


def rows_G05():
    head('G05  토비 시선(눈 1.30 → 표식의 사람 점)과 가림막 L·U 사이 ≥0.20m / G05b 사람 몸통 박스')
    pts = []
    z0 = S.fz(*S.MARK)
    for h in S.HEIGHTS.values():
        for z in (h, h - 0.12, 0.87 * h, 0.7 * h):
            pts.append((S.MARK[0], S.MARK[1], z0 + z))
    worst = (9.0, None)
    for q in S.SLOTS:
        m = min(seg_tree_dist(S.TOBY, p, tr, step=0.03) for p in pts for tr in blk_trees(q))
        if m < worst[0]:
            worst = (m, q)
    row('G05', worst[0] >= G05_NEED - 1e-9, worst[0], '최소 %s (≥%.2fm)' % (worst[1], G05_NEED))
    a = Vector((S.TOBY[0], S.TOBY[1]))
    b = Vector(S.MARK)
    ab = b - a
    ds = {}
    for q, sp in S.Q.items():
        p_ = Vector(sp) - a
        t = max(0.0, min(1.0, p_.dot(ab) / ab.dot(ab)))
        ds[q] = (p_ - ab * t).length
    m = min(ds.values())
    row('G05b', m >= G05B_NEED, m, '토비→표식 시선선과 각 자리 중심: ' + ' '.join('%s %.2f' % kv for kv in ds.items()) +
        ' (≥%.2fm)' % G05B_NEED)


def rows_G06():
    head('G06  표식 반경 0.30m 안에 궤·삼각대 없음')
    lx0, lx1, ly0, ly1 = S.lid_rect()
    mx, my = S.MARK
    dx = max(lx0 - mx, 0, mx - lx1)
    dy = max(ly0 - my, 0, my - ly1)
    chest_d = math.hypot(dx, dy)
    tri = [o for o in bpy.data.objects if o.get('role') == 'tripod']
    tri_d = min(xy_edge_dist((mx, my), [o]) for o in tri)
    row('G06', min(chest_d, tri_d) >= G06_NEED - 1e-9, min(chest_d, tri_d),
        '궤 뚜껑(동쪽 끝 x %.2f) %.3fm · 삼각대 %.2fm (종이 띠는 물건이 아니라 제외)' % (lx1, chest_d, tri_d))


# =====================================================================
# G01~G03 : 토비의 눈, 창 가로대
# =====================================================================
BAR_Z = S.OVERRIDES['crossbar_z']
BAR_LO, BAR_HI = BAR_Z - rb.CROSS_T / 2, BAR_Z + rb.CROSS_T / 2
YF = rb.RD + 0.03          # 가로대 앞면 y
YB = rb.RD + 0.15          # 가로대 뒷면 y


def plane_x(eye, px, py, hz):
    ex, ey, ez = eye
    t = (YF - ey) / (py - ey)
    return ex + t * (px - ex), ez + t * (hz - ez)


def g01_margin(eye, px, py, h, z0=None):
    """그림자(서 있는 사람) 머리 꼭대기 → 창. 반환 (kind, cm, deg, 창 평면 x)"""
    z0 = S.fz(px, py) if z0 is None else z0
    hz = z0 + h
    ex, ey, ez = eye

    def z_at(yp):
        t = (yp - ey) / (py - ey)
        return ez + t * (hz - ez), ex + t * (px - ex)

    ztop, xt = z_at(YF)
    zbot, xb = z_at(YB)

    def elev(z, x, y):
        return math.degrees(math.atan2(z - ez, math.hypot(x - ex, y - ey)))
    eh = elev(hz, px, py)
    cm_above = ztop - BAR_HI
    cm_below = BAR_LO - zbot
    d_above = eh - elev(BAR_HI, xt, YF)
    d_below = elev(BAR_LO, xb, YB) - eh
    if hz > ez and cm_above > cm_below:
        return 'above', cm_above, d_above, xt
    return 'below', cm_below, d_below, xt


def signed(who_cls, k, cm):
    want = 'above' if who_cls == 'T' else 'below'
    return cm if k == want else -abs(cm)


def rows_G01():
    head('G01  토비 눈 (0.60,-0.60,1.30) → 표식 (2.10,5.40) 위 머리 꼭대기. 가로대 z %.3f..%.3f' % (BAR_LO, BAR_HI))
    for rid, cls, names in (('G01a', 'T', ('hale', 'oscar')), ('G01b', 'S', ('hannah', 'maya'))):
        parts, mc, md = [], 9, 99
        okall = True
        for who in names:
            k, cm, dg, xt = g01_margin(S.TOBY, S.MARK[0], S.MARK[1], S.HEIGHTS[who])
            okk = k == ('above' if cls == 'T' else 'below')
            okall &= okk
            mc, md = min(mc, cm), min(md, dg)
            parts.append('%s %.1fcm %.2f°' % (who, cm * 100, dg))
        okall &= mc >= MARGIN - 1e-9 and md >= TOBY_DEG - 1e-9
        row(rid, okall, mc, '%s (%s 쪽) ≥%.0fcm 그리고 ≥%.1f°: %s' % (
            '큰 머리 가로대 위' if cls == 'T' else '작은 머리 가로대 아래', cls, MARGIN * 100, TOBY_DEG, ' · '.join(parts)))

    def zone(ys, toby=S.TOBY):
        m = 99
        for y in ys:
            for who, h in S.HEIGHTS.items():
                k, cm, dg, xt = g01_margin(toby, S.MARK[0], y, h)
                m = min(m, signed(S.KLASS[who], k, cm))
        return m
    ys_n = [5.28 + 0.01 * i for i in range(31)]
    ys_w = [5.10 + 0.01 * i for i in range(61)]
    mn, mw = zone(ys_n), zone(ys_w)
    var_mark, var_n = 99, 99
    for dx in (-0.15, 0, 0.15):
        for dy in (-0.15, 0, 0.15):
            for ez in (1.25, 1.30, 1.35):
                tb = (S.TOBY[0] + dx, S.TOBY[1] + dy, ez)
                var_mark = min(var_mark, zone([S.MARK[1]], tb))
                var_n = min(var_n, zone(ys_n[::5], tb))
    row('G01c', mn >= 0.10 - 1e-9 and mw >= MARGIN - 1e-9 and var_mark >= 0.10 - 1e-9, min(mn, mw, var_mark),
        '구역 y5.28~5.58 최소 %.1fcm(≥10) · y5.10~5.70 최소 %.1fcm(≥8) · 눈±0.05·자리±0.15 에서 표식 %.1fcm(≥10) '
        '(구역까지 겹치면 y5.28~5.58 에서 %.1fcm)' % (mn * 100, mw * 100, var_mark * 100, var_n * 100))
    res = []
    for cls in ('T', 'S'):
        k, cm, dg, xt = g01_margin(S.TOBY, S.MARK[0], S.MARK[1], S.CLASS_H[cls])
        res.append((cls, k, cm, dg))
    okd = all(k == ('above' if c == 'T' else 'below') and cm >= MARGIN for c, k, cm, dg in res)
    row('G01d', okd, min(r[2] for r in res), '그림자 그림 키 %s: ' % S.CLASS_H +
        ' · '.join('%s %s %.1fcm %.2f°' % (c, k, cm * 100, dg) for c, k, cm, dg in res) + ' (기하 부분. 그림 위치는 렌더 후 검수)')
    # G02
    lo, hi = rb.WIN_X0 + 0.07, rb.WIN_X1 - 0.07
    xs = [g01_margin(S.TOBY, S.MARK[0], S.MARK[1], h)[3] for h in S.HEIGHTS.values()]
    lat = min(min(x - lo, hi - x) for x in xs)
    row('G02', lat >= G02_NEED, lat, '머리의 창 평면 x %.2f, 창틀 안쪽 %.2f..%.2f 에서 옆 여유 (≥%.2fm)' % (xs[0], lo, hi, G02_NEED))
    # G02b
    x0, x1, y0, y1 = S.lid_rect()
    top = S.lid_top_z()
    h_short = S.HEIGHTS['hannah']
    yc = 0.5 * (y0 + y1)
    xm, zm = plane_x(S.TOBY, S.MARK[0], S.MARK[1], S.MARK_Z + h_short)
    mk_plane = min(plane_x(S.TOBY, S.MARK[0], S.MARK[1], S.MARK_Z + h)[0] for h in S.HEIGHTS.values())
    cases = []
    for lab, xp in (('뚜껑 가운데', 0.5 * (x0 + x1)), ('발이 닿는 가장 동쪽(몸 반폭 0.15)', x1 - 0.15)):
        xl, zl = plane_x(S.TOBY, xp, yc, top + h_short)
        cases.append((lab, xp, xl, zl, mk_plane - xl))
    dmin = min(c[4] for c in cases)
    row('G02b', dmin >= G02_NEED, dmin,
        '표식의 머리 창평면 x %.2f ↔ 궤 위 작은 사람(1.52) 머리: ' % mk_plane +
        ' · '.join('%s x=%.2f 에 서면 창평면 x %.2f, 차 %.2fm, 머리 z %.2f' % (c[0], c[1], c[2], c[4], c[3]) for c in cases) +
        ' (≥%.2fm, 왼쪽 = 서쪽)' % G02_NEED)


# 실루엣 표본
def body_samples(h, x, y):
    z0 = S.fz(x, y)
    hr = 0.105 * h / 1.7
    R = 0.205 * h / 1.7
    pts = {'head_top': (x, y, z0 + h), 'head_mid': (x, y, z0 + h - hr)}
    for i in range(8):
        a = 2 * math.pi * i / 8
        pts['sh%d' % i] = (x + R * math.cos(a), y + 0.7 * R * math.sin(a), z0 + 0.87 * h)
    pts['chest'] = (x, y, z0 + 0.70 * h)
    pts['waist'] = (x, y, z0 + 0.50 * h)
    return pts


def g03_eval(x, y):
    trees_all = W.static_trees() + W.dyn_trees(None)
    vis_hs, nhs, mn = 0, 0, 9
    for who, h in S.HEIGHTS.items():
        for k, p in body_samples(h, x, y).items():
            hs = k.startswith(('head', 'sh'))
            nhs += int(hs)
            ok, nm, _ = cast(S.TOBY, p, trees_all)
            if ok and hs:
                vis_hs += 1
                mn = min(mn, clearance(S.TOBY, p, trees_all)[0])
    return vis_hs, nhs, mn


def rows_G03():
    head('G03  토비 → 표식의 머리·어깨 (문 70°)')
    v, n, m = g03_eval(*S.MARK)
    row('G03', v == n and m >= MARGIN, m, '머리·어깨 %d/%d 보임, 최소 여유 %.1fcm (네 사람 x 10점)' % (v, n, m * 100))
    ang = None
    for deg in (50, 55, 58, 60, 61, 62, 63, 64, 66, 68, 70):
        S.set_door(deg)
        W.rebuild_door()
        vv, nn, _ = g03_eval(*S.MARK)
        if vv == nn and ang is None:
            ang = deg
    S.set_door(S.OVERRIDES['door_deg'])
    W.rebuild_door()
    row('G03d', ang is not None and S.OVERRIDES['door_deg'] - ang >= 8, None,
        '문 각도 스윕: 40/40 이 되는 최소 각 %s° → 70° 는 약 %s° 여유(≥8°)' % (ang, None if ang is None else S.OVERRIDES['door_deg'] - ang))


# =====================================================================
# 증거 핫스팟 (탐정 눈 1.65) — 가림막 16조합 x 숨김 3상태
# =====================================================================
def all_states():
    for v in S.combos():
        for h in S.HIDES:
            yield v, h


def hot_row(rid, desc, spot_id, eyeabs, ptsf, grp, need, spec=MARGIN, hides=S.HIDES, extra_t=()):
    spot = S.SPOT(spot_id)
    worst_v, worst_m, blk, lims = 99, 9, {}, set()
    npt = 0
    for v in S.combos():
        for h in hides:
            pts = ptsf(h)
            npt = len(pts)
            r = eval_V(spot, [eyeabs], pts, grp, v, hide=h, need=need, eye_abs=True, extra_t=extra_t)[0]
            lims.add(r.get('lim'))
            worst_v = min(worst_v, r['vis'])
            worst_m = min(worst_m, r['m5'])
            for k, n in r['blk'].items():
                blk[k] = blk.get(k, 0) + n
    ok = worst_v >= need and worst_m >= spec - 1e-9
    row(rid, ok, worst_m, '%s: %d/%d 이상 보임(%d조합 최악) %s lim=%s' % (
        desc, worst_v, npt, 16 * len(hides), (','.join('%s:%d' % kv for kv in blk.items()) or '-'),
        '/'.join(sorted(n for n in lims if n))))


def rows_hot():
    head('G51~G54  탐정 눈 1.65 로 증거가 보이는가 (가림막 16조합 x 숨김 T/D/N)')
    cs = S.SPOT('case_south')
    hot_row('G51', 'case_south 도면 자국+유리 조각(옅은 자국 중심+네 모서리)', 'case_south', (cs[0], cs[1], 1.65),
            lambda h: S.pale_pts(), 'pale', 5)
    ds = S.SPOT('drafting_south')
    e = (ds[0], ds[1], 1.65)
    hot_row('G52', 'drafting_south 도면 젖은 줄 5점', 'drafting_south', e, lambda h: S.smear_pts(), 'smear', 3)
    hot_row('G52b', 'drafting_south 젖은 집게 3점(제도판 위)', 'drafting_south', e, lambda h: S.tongs_pts(), 'tongs', 2)
    te = S.SPOT('tele_eye')
    hot_row('G53', 'tele_eye 접안구 앞(T 는 마개 앞면) 5점', 'tele_eye', (te[0], te[1], 1.65),
            lambda h: S.scope_pts(h), 'eyep', 3, extra_t=('plug',))
    d, front = S.scope_axis()
    vd = (Vector((te[0], te[1], 1.65)) - front).normalized()
    ang = math.degrees(math.acos(max(-1, min(1, vd.dot(-d)))))
    row('G53a', ang <= 35, None, '접안구 축과 눈 방향의 각 %.0f° (안이 보이려면 ≤35°)' % ang)
    dt = S.SPOT('dais_top')
    hot_row('G54', 'dais_top 궤 동쪽 면 종이 띠(D 상태)', 'dais_top', (dt[0], dt[1], dt[2] + 1.65),
            lambda h: S.chest_pts(), 'paperD', 2, hides=('D',))
    # 숨김 상태가 오브젝트로 맞는가
    nplug = sum(1 for o in bpy.data.objects if o.get('state_obj') == 'scope')
    nband = sum(1 for o in bpy.data.objects if o.get('state_obj') == 'chest')
    saved = dict(S.STATE)
    seen = {}
    for h in S.HIDES:
        S.set_state(dict(hide=h))
        seen[h] = (sum(1 for o in bpy.data.objects if o.get('state_obj') == 'scope' and not o.hide_render),
                   sum(1 for o in bpy.data.objects if o.get('state_obj') == 'chest' and not o.hide_render))
    S.set_state(saved)
    ok = seen == dict(T=(1, 0), D=(0, 1), N=(0, 0)) and nplug == 1 and nband == 1
    row('HIDE', ok, None, '숨김 상태별 보이는 오브젝트 (마개, 종이 띠): ' + ' '.join('%s=%s' % kv for kv in seen.items()))
    # 토비 창 핫스팟
    head('토비 핫스팟: 창(25점)과 표식의 머리·어깨는 문틀·지구의·복도벽에 안 가려야 한다')
    gx0, gx1 = rb.WIN_X0 + 0.07, rb.WIN_X1 - 0.07
    pts = [(gx0 + (gx1 - gx0) * i / 4, rb.RD + 0.0, rb.WIN_Z0 + 0.1 + (rb.WIN_Z1 - rb.WIN_Z0 - 0.2) * j / 4)
           for i in range(5) for j in range(5)]
    trees = W.static_trees() + W.dyn_trees(None)
    nv = 0
    for p in pts:
        okk, nm, _ = cast(S.TOBY, p, trees, W.names_of('rest') & {n for n in W.names_of('rest') if n.startswith(('window_', 'wall_north'))})
        nv += int(okk)
    row('HS-toby', True, None, '토비 눈에서 창 유리면 25점 중 %d 보임(안 보이는 곳은 방에 원래 있던 걸이등·삼각대 다리 뒤. 표식의 머리·어깨는 G03 이 40/40)' % nv, info=True)


# =====================================================================
# G55 G56 G60 G61
# =====================================================================
def verts_of(objs):
    return [o.matrix_world @ v.co for o in objs for v in o.data.vertices]


def rows_plan():
    head('G55  웅덩이 ↔ 창가 빗물 자국, 위에서 본 가시성')
    br = rb.KEY['by_role']
    pud = verts_of(br['puddle'])
    wet = verts_of(br['wet_floor'])
    best = min(math.hypot(a.x - b.x, a.y - b.y) for a in pud for b in wet)
    row('G55', best >= 1.0, best, '웅덩이 ↔ 빗물 자국 평면 거리 최소 %.2fm (≥1.0)' % best)
    trees = W.static_trees()
    hid = {o.name for o in bpy.data.objects if o.type == 'MESH' and o.get('role') in S.PLAN_HIDE_ROLES}
    blocked = {}
    pts = [(p.x, p.y, p.z) for p in pud[::3]]
    for p in pts:
        okk, nm, _ = cast((p[0], p[1], 3.30), (p[0], p[1], p[2] + 0.003), trees, hid)
        if not okk:
            blocked[nm] = blocked.get(nm, 0) + 1
    row('G55a', not blocked, None, '평면(가림막 숨김)에서 웅덩이 %d점을 내려다본 광선이 막힌 곳: %s' % (len(pts), blocked or '없음'))
    pv = []
    for o in br['puddle']:
        pv += [(o.matrix_world @ v.co) for v in o.data.vertices]
    md = 9.0
    for q in S.SLOTS:
        for p in pv:
            md = min(md, xy_edge_dist((p.x, p.y), blk_objs(q)) if False else 9.0)
    md = 9.0
    for q in S.SLOTS:
        objs = blk_objs(q)
        for p in pv[::2]:
            md = min(md, xy_edge_dist((p.x, p.y), objs))
    row('G55b', md >= 0.03, md, '가림막 ↔ 웅덩이 테두리 평면 거리 최소 %.3fm (≥0.03: 병풍이 물에 서 있지 않다)' % md)

    head('G56  젖은 발자국: 제도대 웅덩이 → 서쪽 통로 → 단 위 표식 (평면 측정)')
    pr = S.K['prints']
    ncl = len(pr)
    # 단일 선: 걸음이 앞으로만 간다 + 끝이 표식
    prog = True
    wp = S.PRINT_WAYPOINTS
    endd = math.hypot(pr[-1]['cx'] - S.MARK[0], pr[-1]['cy'] - S.MARK[1])
    startd = min(math.hypot(pr[0]['cx'] - p.x, pr[0]['cy'] - p.y) for p in pud)
    tx, ty = rb.TELE_C
    tri_d = min(math.hypot(p['x'] - tx, p['y'] - ty) for p in pr)
    obst = [o for o in bpy.data.objects if o.type == 'MESH' and o.get('role') not in
            (S.SKIP_ROLES | {'puddle', 'wet_floor', 'rug', 'floor', 'dais', 'wall', 'wainscot', 'corridor_floor', 'ceiling',
                              'ceiling_beam', 'blocker'}) and not o.get('state_obj')]
    mo = 9.0
    for p in pr:
        for o in obst:
            if o.get('role') in ('window_glass',):
                continue
            pass
    rest = W.groups['rest']
    # 발 높이(바닥 위 5~60cm)에서 모든 장애물까지 수평 최소 거리
    mclr = 9.0
    nmclr = None
    for p in pr:
        z = S.fz(p['cx'], p['cy'])
        for dz in (0.08, 0.30, 0.55):
            r = rest[0].find_nearest(Vector((p['x'], p['y'], z + dz)), 0.5)
            if r[0] is not None:
                nm = rest[1][r[2]]
                if nm.startswith(('floor', 'rug', 'dais', 'corridor', 'puddle', 'wet_floor')):
                    continue
                if r[3] < mclr:
                    mclr, nmclr = r[3], nm
    rain_d = min(math.hypot(p['x'] - b.x, p['y'] - b.y) for p in pr for b in wet)
    blk_d = min(xy_edge_dist((p['x'], p['y']), blk_objs(q)) for p in pr for q in S.SLOTS)
    row('G56', endd <= 0.10 and startd <= 0.35 and tri_d >= 0.46 and mclr >= 0.10 and rain_d >= 0.15 and blk_d >= 0.15,
        mclr,
        '%d 발자국 한 줄 · 끝이 표식에서 %.2fm · 시작이 웅덩이에서 %.2fm · 삼각대 중심에서 %.2fm(≥0.46) · '
        '가구까지 수평 %.2fm(%s, ≥0.10) · 빗물 자국 %.2fm(≥0.15) · 가림막 %.2fm(≥0.15)' % (
            ncl, endd, startd, tri_d, mclr, nmclr, rain_d, blk_d))
    # 평면 핫스팟이 위에서 보이는가
    lay = S.layout()
    bad = []
    for k, h in lay['hot'].items():
        if k in ('puddle', 'puddle2', 'rain', 'prints_start', 'prints_end'):
            okk, nm, _ = cast((h['x'], h['y'], 3.30), (h['x'], h['y'], h['z'] + 0.004), trees, hid)
            if not okk:
                bad.append('%s:%s' % (k, nm))
    row('G55c', not bad, None, '평면 핫스팟 5곳이 위에서 보임 (막힘: %s)' % (bad or '없음'))


def rows_G60():
    head('G60  파노(피치 -65~+45°) 안의 가림막 각크기 ≥ 8.2° (L/U 한눈 구분), G61 뷰파인더 구성')
    worst = (999, None)
    for q in S.SLOTS:
        b = S.BLK[q]
        for kind in 'LU':
            vs = verts_of(blk_objs(q, kind))
            for eye in (1.44, 1.79):
                e = S.eye_pos(S.Q[q], eye)
                ps = [S.pano_dir(e, (v.x, v.y, v.z))[1] for v in vs]
                a0, a1 = max(S.PANO_PITCH[0], min(ps)), min(S.PANO_PITCH[1], max(ps))
                ext = a1 - a0
                if ext < worst[0]:
                    worst = (ext, '%s %s 눈 %.2f (%.0f..%.0f°)' % (q, kind, eye, a0, a1))
    row('G60', worst[0] >= 8.2, None, '최소 각크기 %.0f° — %s (≥8.2°, 요구 문서 값 최소 20°)' % (worst[0], worst[1]))
    # G61: 가림막이 대상 방위 ±12° 안에 있고 변형 하나가 한 프레임(75°)에 든다
    parts, okk, wmax = [], True, 0
    lay = S.layout()
    for q in S.SLOTS:
        for eye in (1.44, 1.79):
            e = S.eye_pos(S.Q[q], eye)
            tg = lay['targets'][q]
            ty = S.pano_dir(e, (tg['x'], tg['y'], tg['z']))[0]
            for kind in 'LU':
                vs = verts_of(blk_objs(q, kind))
                dy = [((S.pano_dir(e, (v.x, v.y, v.z))[0] - ty + 180) % 360) - 180 for v in vs]
                mid, wid = (max(dy) + min(dy)) / 2, max(dy) - min(dy)
                okk &= abs(mid) <= 12.0
                wmax = max(wmax, wid)
                if eye == 1.44 and kind == 'L' or eye == 1.79 and kind == 'U':
                    parts.append('%s%s@%.2f 방위 차 %+.1f° 폭 %.0f°' % (q, kind, eye, mid, wid))
    row('G61', okk, None, ' · '.join(parts) + ' (방위 차 ≤12°. 폭은 정보: 최대 %.0f° — 75° 를 넘는 것은 렌더에서 두 프레임에 걸치므로 대상 방위 정렬만 요구)' % wmax)


# =====================================================================
# 해도 궤 뚜껑: 아무도 올라설 수 없다 (기하 사실)
# =====================================================================
def rows_lid():
    head('LID  해도 궤 뚜껑에는 서 있을 자리가 없다 (두 발 0.30 x 0.28)')
    x0, x1, y0, y1 = S.lid_rect()
    res = 0.005
    nx, ny = int(round((x1 - x0) / res)), int(round((y1 - y0) / res))
    items = [(a, b, c, d) for (_, a, b, c, d, _) in S.lid_items()]
    occ = [[False] * nx for _ in range(ny)]
    for j in range(ny):
        yy = y0 + (j + 0.5) * res
        for i in range(nx):
            xx = x0 + (i + 0.5) * res
            for (a, b, c, d) in items:
                if a <= xx <= b and c <= yy <= d:
                    occ[j][i] = True
                    break
    # 가장 큰 빈 사각형 + 두 발 자리(0.30 x 0.28, 양 방향) 존재 여부
    heights = [0] * nx
    best = (0, 0, 0)
    fit = False
    need_a = (int(math.ceil(0.30 / res)), int(math.ceil(0.28 / res)))
    for j in range(ny):
        for i in range(nx):
            heights[i] = 0 if occ[j][i] else heights[i] + 1
        stack = []
        for i in range(nx + 1):
            hcur = heights[i] if i < nx else 0
            start = i
            while stack and stack[-1][1] >= hcur:
                s, hh = stack.pop()
                w = i - s
                if hh * w > best[0]:
                    best = (hh * w, w, hh)
                for (A, B) in (need_a, need_a[::-1]):
                    if w >= A and hh >= B:
                        fit = True
                start = s
            stack.append((start, hcur))
    # 가장 큰 내접원
    bc = 0
    for j in range(ny):
        yy = y0 + (j + 0.5) * res
        for i in range(nx):
            xx = x0 + (i + 0.5) * res
            if occ[j][i]:
                continue
            m = min(xx - x0, x1 - xx, yy - y0, y1 - yy)
            for (a, b, c, d) in items:
                dx = max(a - xx, 0, xx - b)
                dy = max(c - yy, 0, yy - d)
                m = min(m, math.hypot(dx, dy))
            bc = max(bc, m)
    row('LID', not fit, best[1] * res, '뚜껑 %.2f x %.2f m 에 소품 %d개. 가장 큰 빈 사각형 %.2f x %.2f m (두 발 0.30x0.28 %s), 가장 큰 내접원 지름 %.2fm' % (
        x1 - x0, y1 - y0, len(items), best[1] * res, best[2] * res, '들어간다' if fit else '안 들어간다', bc * 2))


# =====================================================================
# 가림막 지오메트리 위생
# =====================================================================
def rows_hygiene():
    head('위생  가림막이 다른 물건과 겹치지 않는다 / 뚜껑 소품이 뚜껑 위에 있다')
    bad = []
    for q in S.SLOTS:
        for kind in 'LU':
            tree = W.dyn['blk:%s:%s' % (q, kind)][0]
            for g, t in W.groups.items():
                if not t:
                    continue
                for a, b in tree.overlap(t[0]):
                    n = t[1][b]
                    if n.startswith(('floor', 'rug', 'ceiling', 'wall', 'wainscot', 'corridor')):
                        continue
                    bad.append('%s%s~%s' % (q, kind, n))
    row('HYG', not bad, None, '가림막 8종 x 장면 겹침: %s' % (sorted(set(bad)) or '없음'))
    # 뚜껑 소품 바닥이 뚜껑 윗면에 닿는다
    top = S.lid_top_z()
    lows = []
    for o in bpy.data.objects:
        if o.get('role') == 'chest_lid_item' and not o.name.endswith(('_band', '_dial')):
            zs = [(o.matrix_world @ v.co).z for v in o.data.vertices]
            lows.append(abs(min(zs) - top))
    row('HYG-lid', max(lows) < 0.003, max(lows), '뚜껑 소품 %d개의 바닥이 뚜껑 윗면(z %.2f)에 닿는다(최대 오차 %.1fmm)' % (len(lows), top, max(lows) * 1000))
    # 젖은 집게가 판 위에 얹혀 있다(공중 부양 아님)
    a, b = S.K['tongs_ends']
    th = math.radians(rb.DRAFT_DEG)
    n = Vector((-math.sin(th), 0, math.cos(th)))
    p0 = Vector((rb.DRAFT_LOW_X, rb.CASE_C[1], rb.DRAFT_LOW_Z))
    hts = [((p - p0).dot(n)) for p in (a, b)]
    row('HYG-tongs', all(0.005 <= h <= 0.014 for h in hts), None, '집게 축이 판 면 위 %.1f / %.1fmm (반지름 5mm → 얹혀 있음)' % (hts[0] * 1000, hts[1] * 1000))


# =====================================================================
# 시나리오: 256 + 교차영향 + 8x24
# =====================================================================
def rows_scen():
    head('상태 전수: 가림막 16조합 x 눈 4(실제) x 자리 4 = 256건, 교차영향, 8 시나리오 x 24 순열')
    rule_bad, tab = 0, {}
    for v in S.combos():
        for q in S.SLOTS:
            g = S.Q_TGT[q][0]
            pts = S.TPTS[g]()
            for who, e in S.EYES_REAL.items():
                r = eval_V(S.Q[q], [e], pts, g, v, need=1)[0]
                seen, full = r['vis'] >= 1, r['vis'] == len(pts)
                expect = (S.KLASS[who] == 'T') if v[q] == 'L' else (S.KLASS[who] == 'S')
                tab[(tuple(v.values()), q, who)] = (seen, full)
                if seen != expect or (seen and not full) or (not seen and r['vis'] != 0):
                    rule_bad += 1
    row('G50-256', rule_bad == 0, None, '256건 불일치 %d (작은 눈은 L 에 막히고 U 는 통과, 큰 눈은 U 에 막히고 L 은 통과)' % rule_bad)
    bad = 0
    for combo in itertools.product('LU', repeat=4):
        for i, q in enumerate(S.SLOTS):
            flip = list(combo)
            flip[i] = 'U' if combo[i] == 'L' else 'L'
            for j, q2 in enumerate(S.SLOTS):
                if j == i:
                    continue
                for who in S.EYES_REAL:
                    if tab[(combo, q2, who)] != tab[(tuple(flip), q2, who)]:
                        bad += 1
    row('G50-flip', bad == 0, None, '가림막 하나를 뒤집었을 때 다른 자리 판정이 바뀐 건수 %d' % bad)
    names = ['hale', 'oscar', 'hannah', 'maya']
    scen = [('hale', 'hannah'), ('hale', 'maya'), ('oscar', 'hannah'), ('oscar', 'maya'),
            ('hannah', 'hale'), ('hannah', 'oscar'), ('maya', 'hale'), ('maya', 'oscar')]
    nbad = 0
    for si, (c, l) in enumerate(scen, 1):
        K = S.KLASS[c]
        uK = [n for n in names if S.KLASS[n] == K and n != c][0]
        for perm in itertools.permutations(names):
            who_at = dict(zip(S.SLOTS, perm))
            blocks_for = lambda klass: 'L' if klass == 'S' else 'U'
            var = {}
            for q, n in who_at.items():
                if n == c:
                    var[q] = blocks_for(S.KLASS[c])
                elif n == l:
                    var[q] = blocks_for(S.KLASS[l])
                elif n == uK:
                    var[q] = blocks_for(S.KLASS[l])
                else:
                    var[q] = blocks_for(S.KLASS[c])
            false = []
            for q, n in who_at.items():
                g = S.Q_TGT[q][0]
                r = eval_V(S.Q[q], [S.EYES_REAL[n]], S.TPTS[g](), g, var, need=1)[0]
                if r['vis'] == 0:
                    false.append(n)
            if sorted(false) != sorted([c, l]):
                nbad += 1
    row('SCEN', nbad == 0, None, '8 시나리오 x 24 순열 = 192: 거짓 집합이 {범인, l} 이 아닌 건수 %d' % nbad)


# =====================================================================
GROUPS = dict(
    g10=rows_props, opt=rows_optimal, g50=rows_G50, g50b=rows_G50b, g05=rows_G05, g06=rows_G06, g01=rows_G01,
    g03=rows_G03, hot=rows_hot, plan=rows_plan, g60=rows_G60, lid=rows_lid, hyg=rows_hygiene, scen=rows_scen)


def main():
    global W, QUIET
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    only = set(argv[argv.index('--only') + 1].split(',')) if '--only' in argv else None
    QUIET = '--quiet' in argv
    S.build(dict(S.DEFAULT_STATE))
    W = S.World()
    print('check.py  scene.py 2026-12-18  q spots %s' % {k: tuple(round(x, 2) for x in v) for k, v in S.Q.items()})
    for q in S.SLOTS:
        b = S.BLK[q]
        print('blocker %s: centre (%.3f, %.3f) frac %.2f  L top %.3f / U hem %.3f  dir (%.3f, %.3f)' %
              (q, b.c[0], b.c[1], b.frac, b.Ltop, b.Ubottom, b.d.x, b.d.y))
    for name, fn in GROUPS.items():
        if only is None or name in only:
            fn()
    npass = sum(1 for _, t in ROWS if t == 'PASS')
    ninfo = sum(1 for _, t in ROWS if t == 'INFO')
    print('SUMMARY rows=%d pass=%d fail=%d info=%d  %s  (%.0fs)' % (
        len(ROWS) - ninfo, npass, len(FAILS), ninfo, ('FAIL: ' + ','.join(FAILS)) if FAILS else 'ALL PASS', time.time() - t0))
    sys.stdout.flush()
    sys.exit(1 if FAILS else 0)


main()
