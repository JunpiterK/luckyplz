# -*- coding: utf-8 -*-
"""
export_geom.py - scene.py 의 장면에서 geom.json 을 계산해 쓴다(손으로 쓴 숫자 없음).

    python export_geom.py --out 경로 [--plan-px W H]      (--out 없이 쓰려면 --live: 게임이 쓰는 case01/geom.json)
    blender -b -P export_geom.py -- [같은 옵션]

모양은 docs/mystery/ENGINE.md §3 의 geom.json. 이미지 id 는 assets.plan.json 에서 읽는다.
  stage / plan   스테이지·평면 카메라를 통과한 u,v (이미지 왼쪽 위 0..1)
  pano           자리 x 빈마다 대상·핫스팟 방위, 가림막 방위·각크기·레이어 사각형(파노 픽셀)
  r20 + zoom     토비 파노·확대 창(가로대 선, 그림자 머리 위치)
파노 한 장에 가림막 4개가 다 보이지만 assets.plan.json 은 가까운 2개 레이어만 요구한다.
나머지는 'omitted' 에 방위·각크기만 적는다(레이어 id 가 없다 - 계획이 늘면 그때 채운다).
"""
import sys, os, math, json, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER = r"C:/tools/blender-4.2.5-windows-x64/blender.exe"

# 안전장치(2026-12-18 사고: `--help` 로 돌렸다가 게임이 쓰는 geom.json 을 덮어썼다).
# --out 을 주지 않으면 쓰지 않는다. 게임이 쓰는 case01/geom.json 을 고치려면 --live 를 붙인다.
_ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
if '-h' in _ARGV or '--help' in _ARGV:
    print(__doc__)
    sys.exit(0)
if '--out' not in _ARGV and '--live' not in _ARGV:
    print('export_geom.py: --out <경로> 가 필요하다. 게임이 쓰는 case01/geom.json 을 다시 쓰려면 --live 를 붙인다.')
    sys.exit(2)

try:
    import bpy
except ImportError:
    r = subprocess.run([BLENDER, '-b', '-P', os.path.abspath(__file__), '--'] + sys.argv[1:])
    sys.exit(r.returncode)

sys.path.insert(0, HERE)
from mathutils import Vector
import scene as S
import room_base as rb
from bpy_extras.object_utils import world_to_camera_view

PAD = 12                   # 레이어 사각형 여백(px)
PW, PH = S.PANO_PX
PPD = PW / 360.0


def r3(v):
    return round(float(v), 3)


def r1(v):
    return round(float(v), 1)


def uv(key, p, nd=3):
    r = S.cam_project(key, p)
    return None if r is None else (round(r[0], nd), round(r[1], nd))


def check_uv_against_blender(key, pts):
    """cam_project 가 Blender 투영(world_to_camera_view)과 같은지 (투시·정사영만)"""
    sc = bpy.context.scene
    S.use_camera(key)
    worst = 0.0
    for p in pts:
        a = S.cam_project(key, p)
        b = world_to_camera_view(sc, S.cam_object(key), Vector(p))
        worst = max(worst, abs(a[0] - b.x), abs((1 - a[1]) - b.y))
    return worst


def verts_of(objs):
    return [o.matrix_world @ v.co for o in objs for v in o.data.vertices]


def blk_objs(q, kind):
    return [o for o in bpy.data.objects if o.get('role') == 'blocker' and o['slot'] == q and o['variant'] == kind]


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    out = os.path.join(HERE, 'geom.json')
    if '--out' in argv:
        out = argv[argv.index('--out') + 1]
    if '--plan-px' in argv:
        i = argv.index('--plan-px')
        S.PLAN['px'] = (int(argv[i + 1]), int(argv[i + 2]))
    S.build(dict(S.DEFAULT_STATE))
    bpy.context.view_layer.update()
    lay = S.layout()
    plan = json.load(open(os.path.join(HERE, 'assets.plan.json'), encoding='utf8'))
    items = plan['items']
    warns = []

    G = dict(schema=1, measured='2026-12-18',
             note='scene.py 에서 export_geom.py 가 계산한 측정값(손으로 고치지 말 것). u,v = 이미지 왼쪽 위 0..1, '
                  'yaw/pitch/r = 도, 파노·확대 창 사각형 = 그 이미지 픽셀 [x,y,w,h].')

    # ---- world
    G['world'] = dict(
        room=lay['room'],
        spots={k: {kk: (r3(vv) if isinstance(vv, float) else vv) for kk, vv in v.items()} for k, v in lay['spots'].items()},
        blockers={q: dict(x=b['x'], y=b['y'], w=b['w'], Ltop=b['Ltop'], Ubottom=b['Ubottom'], dir=b['dir'],
                          dist=b['dist'], spot=b['spot']) for q, b in lay['blockers'].items()},
        mark=dict(x=S.MARK[0], y=S.MARK[1], z=S.MARK_Z),
        window=dict(x0=rb.WIN_X0, x1=rb.WIN_X1, z0=rb.WIN_Z0, z1=rb.WIN_Z1, bar=S.OVERRIDES['crossbar_z']))

    # ---- stage / plan
    def uv_set(key, spots_only=False):
        d = {}
        d['spots'] = {}
        for sid, sp in S.STAND.items():
            r = uv(key, (sp[0], sp[1], sp[2]))
            d['spots'][sid] = dict(u=r[0], v=r[1])
        return d
    st = uv_set('stage')
    st['px'] = list(S.CAMS['stage']['px'])
    st['markers'] = {}
    for q in S.SLOTS:
        b = lay['blockers'][q]
        r = uv('stage', (b['x'], b['y'], S.fz(b['x'], b['y'])))
        st['markers']['blocker.' + q] = dict(u=r[0], v=r[1], r=0.04)
    r = uv('stage', (S.MARK[0], S.MARK[1], S.MARK_Z))
    st['markers']['dais_mark'] = dict(u=r[0], v=r[1], r=0.04)
    st['hot'] = {}
    for k in ('shards', 'wet', 'scope', 'chest'):
        h = lay['hot'][k]
        r = uv('stage', (h['x'], h['y'], h['z']))
        st['hot'][k] = dict(u=r[0], v=r[1], r=0.05)
    G['stage'] = {k: st[k] for k in ('px', 'spots', 'markers', 'hot')}

    pl = uv_set('plan')
    pl['px'] = list(S.CAMS['plan']['px'])
    pl['hot'] = {}
    for k in ('puddle', 'puddle2', 'rain', 'prints_start', 'prints_end'):
        h = lay['hot'][k]
        r = uv('plan', (h['x'], h['y'], h['z']))
        pl['hot'][k] = dict(u=r[0], v=r[1], r=0.05)
    G['plan'] = {k: pl[k] for k in ('px', 'spots', 'hot')}

    # 가림막·장면 점이 이미지 안(3% 여유)에 드는가
    def inside(d, name):
        bad = []
        for grp in ('spots', 'markers', 'hot'):
            for k, v in d.get(grp, {}).items():
                if not (0.03 <= v['u'] <= 0.97 and 0.03 <= v['v'] <= 0.97):
                    bad.append('%s.%s(%.2f,%.2f)' % (grp, k, v['u'], v['v']))
        if bad:
            warns.append('%s 가장자리 3%% 밖: %s' % (name, bad))
    inside(G['stage'], 'stage')
    inside(G['plan'], 'plan')
    room_pts = [(x, y, z) for x in (0, rb.RW) for y in (0, rb.RD) for z in (0, 2.2)] + \
               [(0.6, -0.6, 0.0)]
    for key in ('stage', 'plan'):
        for p in room_pts:
            u, v = S.cam_project(key, p)
            if not (0.0 <= u <= 1.0 and 0.0 <= v <= 1.0):
                warns.append('%s 방 모서리 %s 가 화면 밖 (%.2f,%.2f)' % (key, p, u, v))
    dev = {k: check_uv_against_blender(k, [(s[0], s[1], s[2]) for s in S.STAND.values()]) for k in ('stage', 'plan')}

    # ---- 파노
    pano_ids = {}
    for it in items:
        if it['kind'] == 'pano' and it.get('spot') and it['group'].startswith('q'):
            pano_ids[it['id']] = it
    patches = {}
    for it in items:
        if it['kind'] == 'patch' and it.get('pano'):
            patches.setdefault((it['pano'], it['slot']), {})[it['state']] = it['id']

    def px_rect(pts_px):
        xs = [p[0] for p in pts_px]
        ys = [p[1] for p in pts_px]
        return xs, ys

    def rect_of(eye, verts):
        pp = [S.pano_px(eye, (v.x, v.y, v.z)) for v in verts]
        xs, ys = px_rect(pp)
        wrap = (max(xs) - min(xs)) > PW / 2
        if wrap:
            xs = [x + PW if x < PW / 2 else x for x in xs]
            warns.append('파노 가림막 레이어가 요 ±180° 이음매를 넘는다')
        x0 = max(0, int(math.floor(min(xs) - PAD)))
        x1 = min(PW, int(math.ceil(max(xs) + PAD)))
        y0 = max(0, int(math.floor(min(ys) - PAD)))
        y1 = min(PH, int(math.ceil(max(ys) + PAD)))
        return [x0, y0, x1 - x0, y1 - y0]

    G['pano'] = {}
    for pid, it in sorted(pano_ids.items()):
        q = it['group']
        binn = 'S' if abs(it['eye'] - 1.44) < 1e-6 else 'T'
        eye = S.eye_pos(S.Q[q], it['eye'])
        tg = lay['targets'][q]
        pts = S.target_points(q)
        dirs = [S.pano_dir(eye, p) for p in pts]
        yc = sum(d[0] for d in dirs) / len(dirs)
        pc = sum(d[1] for d in dirs) / len(dirs)
        spread = max(max(abs(d[0] - yc) for d in dirs), max(abs(d[1] - pc) for d in dirs))
        ty, tp, _ = S.pano_dir(eye, (tg['x'], tg['y'], tg['z']))
        ent = dict(spot=it['spot'], slot=q, bin=binn, eye=it['eye'],
                   start=dict(yaw=r1(ty), pitch=0),
                   targets={q: dict(yaw=r1(ty), pitch=r1(tp), r=round(max(4.0, spread + 1.0), 1))},
                   hot=[dict(id='tgt', yaw=r1(ty), pitch=r1(tp), r=round(max(5.0, spread + 1.5), 1))],
                   blockers=[], omitted=[])
        for bq in S.SLOTS:
            b = S.BLK[bq]
            bz = 0.5 * (b.Ltop + b.Ubottom)
            hd = math.hypot(b.c[0] - eye[0], b.c[1] - eye[1])
            by, bp, _ = S.pano_dir(eye, (b.c[0], b.c[1], bz))
            size = 2 * math.degrees(math.atan(0.25 / hd))
            lay_ids = patches.get((pid, bq))
            if lay_ids:
                layers = {}
                for kind in ('L', 'U'):
                    layers[kind] = dict(id=lay_ids[kind], rect=rect_of(eye, verts_of(blk_objs(bq, kind))))
                ent['blockers'].append(dict(slot=bq, yaw=r1(by), pitch=r1(bp), size=r1(size), layers=layers))
            else:
                ent['omitted'].append(dict(slot=bq, yaw=r1(by), pitch=r1(bp), size=r1(size)))
        G['pano'][pid] = ent

    # ---- 토비 파노(r20) · 확대 창
    toby = S.TOBY
    wit = [it for it in items if it['id'] == 'r20'][0]
    YF, BZ = rb.RD + 0.03, S.OVERRIDES['crossbar_z']

    def plane_pt(h):
        ex, ey, ez = toby
        t = (YF - ey) / (S.MARK[1] - ey)
        return (ex + t * (S.MARK[0] - ex), YF, ez + t * (S.MARK_Z + h - ez))

    avgh = {'T': S.CLASS_H['T'], 'S': S.CLASS_H['S']}
    mp = plane_pt(1.7)
    ty_, tp_, _ = S.pano_dir(toby, (mp[0], YF, BZ))
    wx0, wx1, wz0, wz1 = rb.WIN_X0, rb.WIN_X1, rb.WIN_Z0, rb.WIN_Z1
    wc = ((wx0 + wx1) / 2, rb.RD, (wz0 + wz1) / 2)
    wy, wp, _ = S.pano_dir(toby, wc)
    wr = max(max(abs(S.pano_dir(toby, (x, rb.RD, z))[0] - wy) for x in (wx0, wx1) for z in (wz0, wz1)),
             max(abs(S.pano_dir(toby, (x, rb.RD, z))[1] - wp) for x in (wx0, wx1) for z in (wz0, wz1)))

    def pr(rect):
        return [int(round(v)) for v in rect]
    c0 = S.pano_px(toby, (wx0, rb.RD, wz1))
    c1 = S.pano_px(toby, (wx1, rb.RD, wz0))
    lit = [c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]]
    sh = {}
    for cls in ('T', 'S'):
        h = avgh[cls]
        R = 0.205 * h / 1.7
        xs = [S.pano_px(toby, (S.MARK[0] + sx * R, S.MARK[1], S.MARK_Z + 0.87 * h))[0] for sx in (-1, 1)]
        top = S.pano_px(toby, (S.MARK[0], S.MARK[1], S.MARK_Z + h))[1]
        x0, x1 = max(xs[0], lit[0]), min(xs[1], lit[0] + lit[2])
        y0, y1 = max(top, lit[1]), lit[1] + lit[3]
        sh[cls] = [x0, y0, x1 - x0, y1 - y0]
    idmap = {it['state']: it['id'] for it in items if it['kind'] == 'patch' and it.get('group') == 'toby'}
    G['pano']['r20'] = dict(
        spot='corridor_clock', slot=None, bin='toby', eye=toby[2], start=dict(yaw=r1(ty_), pitch=0),
        targets=dict(toby=dict(yaw=r1(ty_), pitch=r1(tp_), r=5.0)),
        hot=[dict(id='window', yaw=r1(wy), pitch=r1(wp), r=round(wr + 0.5, 1))], blockers=[],
        patches=dict(lit=dict(id=idmap['lit'], rect=pr(lit)), shadowT=dict(id=idmap['shadowT'], rect=pr(sh['T'])),
                     shadowS=dict(id=idmap['shadowS'], rect=pr(sh['S']))))

    zc = S.CAMS['zoom']
    zw, zh = zc['px']

    def zpx(p):
        r = S.cam_project('zoom', p)
        return r[0] * zw, r[1] * zh
    bar_c = [zpx((x, YF, BZ)) for x in (wx0, wx1)]
    bar_t = zpx((wx0, YF, BZ + rb.CROSS_T / 2))[1], zpx((wx0, YF, BZ - rb.CROSS_T / 2))[1]
    markx = zpx((S.MARK[0], S.MARK[1], S.MARK_Z + 0.5 * (S.CLASS_H['T'] + S.CLASS_H['S'])))[0]
    zy, zp, _ = S.pano_dir(toby, (2.40, rb.RD, 1.875))
    zid = {it['state']: it['id'] for it in items if it['kind'] == 'overlay' and it.get('group') == 'toby'}
    sil = {}
    for who, d in S.PEOPLE.items():
        hy = zpx((S.MARK[0], S.MARK[1], S.MARK_Z + d['h']))[1]
        sil[who] = dict(id=zid['sil:' + who], rect=[int(round(markx - 80)), int(round(hy)), 160, 400],
                        headY=int(round(hy)), cls=d['cls'])
    shz = {}
    for cls, key in (('T', 'shadowT'), ('S', 'shadowS')):
        hy = zpx((S.MARK[0], S.MARK[1], S.MARK_Z + S.CLASS_H[cls]))[1]
        shz[cls] = dict(id=zid[key], rect=[int(round(markx - 80)), int(round(hy)), 160, 400])
    cm = {}
    for cls in ('T', 'S'):
        vals = []
        for who, d in S.PEOPLE.items():
            if d['cls'] != cls:
                continue
            ex, ey, ez = toby
            t = (YF - ey) / (S.MARK[1] - ey)
            ztop = ez + t * (S.MARK_Z + d['h'] - ez)
            tb = (rb.RD + 0.15 - ey) / (S.MARK[1] - ey)             # 가로대 뒷면(작은 머리는 뒷면 아래 선이 더 빡빡하다)
            zback = ez + tb * (S.MARK_Z + d['h'] - ez)
            vals.append(round((ztop - (BZ + rb.CROSS_T / 2)) * 100, 1) if cls == 'T'
                        else round(((BZ - rb.CROSS_T / 2) - zback) * 100, 1))
        cm[cls] = {'headAbove_cm' if cls == 'T' else 'headBelow_cm': [min(vals), max(vals)]}
    G['zoom'] = dict(px=[zw, zh], ppd=S.ZOOM['ppd'], center=dict(yaw=r1(zy), pitch=r1(zp)),
                     crossbar=dict(y=int(round(0.5 * (bar_c[0][1] + bar_c[1][1]))), x0=int(round(bar_c[0][0])),
                                   x1=int(round(bar_c[1][0])), thick=max(1, int(round(abs(bar_t[1] - bar_t[0]))))),
                     mark=dict(x=int(round(markx))), shadow=shz, sil=sil,
                     classes={'T': cm['T'], 'S': cm['S']})
    G['patchPx'] = {}
    for e in G['pano'].values():
        for b in e['blockers']:
            for kind, L in b['layers'].items():
                G['patchPx'][L['id']] = [L['rect'][2], L['rect'][3]]
    for k in ('lit', 'shadowT', 'shadowS'):
        G['patchPx'][G['pano']['r20']['patches'][k]['id']] = G['pano']['r20']['patches'][k]['rect'][2:]
    G['frame'] = dict(vfov=75, hfov=75, yawTol=12, edgeDragPx=20)
    G['cameras'] = {k: dict((kk, vv) for kk, vv in v.items() if kk in ('obj', 'kind', 'px', 'vfov', 'scale'))
                    for k, v in S.CAMS.items()}

    with open(out, 'w', encoding='utf8') as f:
        json.dump(G, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('export_geom: wrote', out)
    print('cam_project vs Blender 투영 최대 차(0..1): ' + ', '.join('%s %.5f' % kv for kv in dev.items()))
    print('plan px', G['plan']['px'], ' stage px', G['stage']['px'])
    for w in warns:
        print('WARN', w)
    for pid, e in G['pano'].items():
        if pid == 'r20':
            continue
        print(pid, e['spot'], e['bin'], 'target', e['targets'][e['slot']], 'blk',
              [(b['slot'], b['yaw'], b['size'], b['layers']['L']['rect'], b['layers']['U']['rect']) for b in e['blockers']],
              'omitted', [(o['slot'], o['yaw'], o['size']) for o in e['omitted']])
    print('r20', G['pano']['r20'])
    print('zoom', json.dumps(G['zoom'], ensure_ascii=False))


main()
