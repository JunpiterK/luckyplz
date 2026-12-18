# -*- coding: utf-8 -*-
"""
render.py - 사건 1 에셋 렌더러 (「잉크와 등불」, 2026-12-18)

    python scripts/mystery/case01/render.py --list
    python scripts/mystery/case01/render.py --quality draft [--only r10,r11,r50-r57] [--redo]
    python scripts/mystery/case01/render.py --finalize [--only ...]     # raw -> webp + assets.json 만

시스템 파이썬에서 부르면 Blender 를 한 번 띄워 (`blender -b -P render.py -- <같은 인자>`) 일을 시키고,
끝나면 같은 인자로 --finalize 를 돌려 webp 와 assets.json 을 만든다. Blender 는 한 번에 하나만 쓴다.

구성
  Blender 쪽(이 파일)  scene.py 가 짜는 장면 -> 상태·가림막·숨김 -> 큐브 면 렌더(패스 9종) -> style_ink.stitch ->
                       style_B_ink.compose(밴드·해칭·외곽선) -> raw/<id>.npy (RGBA uint8)
  마무리(시스템 파이썬) raw -> webp(PIL), 파노 용량 400KB 검사·대안, assets.json(id -> f,w,h,kb,v)
  자리표시(PIL)         초상·스프라이트·아이콘·공개 재연 컷은 style_ink 의 단순 그림(draft 표시) — 2차 패스가 교체

산출: public/assets/mystery/c01/rNN.webp, scripts/mystery/case01/assets.json.
중간물: SCR (임시 폴더) 의 raw/*.npy, ps/*.exr.
"""
import os
import sys
import json
import time
import math
import shutil
import subprocess
import hashlib
import tempfile

ROOT = 'C:/code/python/luckyplz'
CASE = ROOT + '/scripts/mystery/case01'
OUT = ROOT + '/public/assets/mystery/c01'
PLAN = CASE + '/assets.plan.json'
GEOM = CASE + '/geom.json'
INDEX = CASE + '/assets.json'
WORK = (os.environ.get('MYS_WORK') or os.path.join(tempfile.gettempdir(), 'mys-work')).replace('\\', '/')      # 중간 산출물(raw·미리보기) 폴더 — 환경변수 MYS_WORK 로 바꾼다
SCR = WORK + '/build1'
RAW = SCR + '/raw'
PS = SCR + '/ps'
BLENDER = 'C:/tools/blender-4.2.5-windows-x64/blender.exe'
SYS_PYTHON = shutil.which('python') or 'python'

QUALITY = {
    'draft': dict(spp=24, fspp=48, pano_ss=1, still_ss=2, small_ss=3),
    # 실측(GTX1660): 파노 면 렌더는 24spp 250s -> 96spp 439s(spp당 2.6s + 고정 ~190s). 합성이 광량을 평활화해 64spp 로 충분
    'final': dict(spp=64, fspp=64, pano_ss=1, still_ss=2, small_ss=4),
}

sys.path.insert(0, CASE)

try:
    import bpy  # noqa
except ImportError:
    bpy = None


# ------------------------------------------------------------------ 인자 · 목록
def parse_ids(spec, all_ids):
    """'r10,r11,r50-r57' -> id 목록(순서는 plan 순서)"""
    if not spec:
        return list(all_ids)
    want = set()
    for part in spec.split(','):
        part = part.strip()
        if not part:
            continue
        if '-' in part:
            a, b = part.split('-')
            na, nb = int(a[1:]), int(b[1:])
            for i in all_ids:
                if na <= int(i[1:]) <= nb:
                    want.add(i)
        else:
            want.add(part)
    return [i for i in all_ids if i in want]


def apply_paths(a):
    """출력 폴더·geom·인덱스·임시 폴더를 인자로 바꾼다(스테이징 작업이 실서비스 파일을 건드리지 않게).
    --out 이미지 폴더, --geom geom.json, --index assets.json, --scr 임시(raw/ps) 폴더, --keep 패스 캐시 폴더"""
    global OUT, GEOM, INDEX, SCR, RAW, PS, KEEP
    if a.get('out'):
        OUT = a['out'].rstrip('/')
    if a.get('geom'):
        GEOM = a['geom']
    if a.get('index'):
        INDEX = a['index']
    if a.get('scr'):
        SCR = a['scr'].rstrip('/')
        RAW = SCR + '/raw'
        PS = SCR + '/ps'
    KEEP = a.get('keep', '').rstrip('/') if a.get('keep') else ''


KEEP = ''


def load_plan():
    p = json.load(open(PLAN, encoding='utf8'))
    items = {it['id']: it for it in p['items']}
    return p, items, [it['id'] for it in p['items']]


def args_of(argv):
    a = dict(quality='draft', only='', redo=False, list=False, finalize=False, _blender=False,
             out='', geom='', index='', scr='', keep='')
    i = 0
    while i < len(argv):
        k = argv[i]
        if k in ('--quality', '--only', '--out', '--geom', '--index', '--scr', '--keep'):
            a[k[2:]] = argv[i + 1]
            i += 2
        elif k in ('--redo', '--list', '--finalize'):
            a[k[2:]] = True
            i += 1
        else:
            i += 1
    return a


# 어떤 일꾼이 만드는가 ---------------------------------------------------------
def kind_of(it):
    k, st = it['kind'], str(it.get('state'))
    iid = it['id']
    if iid == 'r98':
        return 'real'           # 범인의 실제 위치: Blender 로 단 위를 찍는다(사람은 아직 실루엣)
    if iid in ('r01', 'r05') or k in ('portrait', 'reveal') or k == 'sprite':
        return 'pil'
    if st == 'stage':
        return 'stage'
    if st == 'plan':
        return 'plan'
    if st in ('prints', 'puddle'):
        return 'planov'
    if k == 'pano':
        return 'pano'
    if k == 'patch' and it.get('pano'):
        return 'layer'
    if k == 'patch':
        return 'tobypatch'      # r21 r22 r23
    if k == 'zoom':
        return 'zoom'
    if k == 'overlay':
        return 'zoomov'
    if k == 'closeup':
        return 'closeup'
    if k == 'still':
        return 'still'
    raise ValueError(iid)


def layer_table(geom):
    """패치 id -> (파노 id, 슬롯, 변형, rect)"""
    tab = {}
    for pid, pv in geom['pano'].items():
        for b in pv.get('blockers') or []:
            for var, lv in b['layers'].items():
                tab[lv['id']] = (pid, b['slot'], var, lv['rect'])
    return tab


# ------------------------------------------------------------------ 마무리(시스템 파이썬)
def md5_6(b):
    return hashlib.md5(b).hexdigest()[:6]


def finalize(ids, items, quality):
    import numpy as np
    from PIL import Image
    import io
    import style_ink as si
    os.makedirs(OUT, exist_ok=True)
    idx = json.load(open(INDEX, encoding='utf8')) if os.path.exists(INDEX) else {}
    idx.setdefault('files', {})
    idx['set'] = 'c01'
    idx['base'] = '/assets/mystery/c01/'
    idx['placeholder'] = False
    notes = {}
    for iid in ids:
        it = items[iid]
        kind = kind_of(it)
        if kind == 'pil':
            arr = si.pil_art(iid, it)           # RGBA uint8
            draft = 1
        else:
            fp = '%s/%s.npy' % (RAW, iid)
            if not os.path.exists(fp):
                print('  skip (raw 없음)', iid)
                continue
            arr = np.load(fp)
            draft = 0
        if iid in si.DRAFT_IDS:
            draft = 1
        img = Image.fromarray(arr, 'RGBA')
        opaque = int(arr[..., 3].min()) >= 250
        if opaque:
            img = img.convert('RGB')
        q = 70 if it['kind'] == 'pano' else (82 if it['kind'] in ('still', 'closeup', 'zoom', 'reveal') else 80)
        data, note = encode(img, q, it['kind'] == 'pano')
        if note:
            notes[iid] = note
        w, h = img.size
        open('%s/%s.webp' % (OUT, iid), 'wb').write(data)
        rec = dict(f=iid + '.webp', w=w, h=h, kb=max(1, int(round(len(data) / 1024.0))), v=md5_6(data))
        if draft:
            rec['draft'] = 1
        idx['files'][iid] = rec
        print('  %s %dx%d %dKB%s%s' % (iid, w, h, rec['kb'], ' draft' if draft else '', ' ' + note if note else ''))
    # 파일 순서를 id 순으로
    idx['files'] = dict(sorted(idx['files'].items(), key=lambda kv: int(kv[0][1:])))
    idx['sprites'] = si.SPRITE_LAYOUT
    idx['quality'] = quality
    idx['notes'] = dict(idx.get('notes', {}), **notes)
    pk = [v['kb'] for k, v in idx['files'].items() if k in items and items[k]['kind'] == 'pano']
    if pk:
        idx['notes']['pano'] = '3240x990 webp q70 (q62 대안은 400KB 초과 때만): %d장 %d~%dKB, 평균 %dKB' % (
            len(pk), min(pk), max(pk), sum(pk) // len(pk))
    json.dump(idx, open(INDEX, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    tot = sum(v['kb'] for v in idx['files'].values())
    print('assets.json: %d files, %d KB' % (len(idx['files']), tot))


def encode(img, q, is_pano):
    import io
    note = ''

    def enc(im, qq):
        b = io.BytesIO()
        im.save(b, 'WEBP', quality=qq, method=4)
        return b.getvalue()
    data = enc(img, q)
    if is_pano and len(data) > 400 * 1024:
        data = enc(img, 62)
        note = 'q70 -> q62 (%dKB)' % (len(data) // 1024)
    return data, note


# ------------------------------------------------------------------ Blender 쪽
def blender_main(a):
    import numpy as np
    import style_ink as si
    import scene
    import room_base as rb
    import style_B_ink as sb
    from mathutils import Matrix

    qual = QUALITY[a['quality']]
    plan, items, all_ids = load_plan()
    geom = json.load(open(GEOM, encoding='utf8'))
    ltab = layer_table(geom)
    ids = parse_ids(a['only'], all_ids)
    if not a['redo']:
        ids = [i for i in ids if not os.path.exists('%s/%s.npy' % (RAW, i)) or kind_of(items[i]) == 'pil']
    ids = [i for i in ids if kind_of(items[i]) != 'pil']
    os.makedirs(RAW, exist_ok=True)
    os.makedirs(PS, exist_ok=True)
    print('jobs:', len(ids), ids)
    if not ids:
        return

    t_setup = time.time()
    scene.build(dict(q1=None, q2=None, q3=None, q4=None, hide='N'))
    sb.build_materials()
    sb.dress_scene('fp')
    scene.look_dress()
    ORIG_MAT = {}
    # 창 불빛 켠 재질(등대 불빛이 창을 스칠 때)
    m = bpy.data.materials.new('M_litwin')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*sb.srgb_in('#C9DAD2'), 1)
    em.inputs['Strength'].default_value = 1.0
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    m.pass_index = 2          # 바다 마스크로 취급 -> 해칭 없음 + 유리 위 빗줄기
    m2 = bpy.data.materials.new('M_litbar')
    m2.use_nodes = True
    nt = m2.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*sb.srgb_in('#E6D582'), 1)
    em.inputs['Strength'].default_value = 1.0
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])

    LIGHT_VIEW = [None]

    def set_lights(view):
        if LIGHT_VIEW[0] == view:
            return
        for o in list(bpy.data.objects):
            if o.type == 'LIGHT':
                bpy.data.objects.remove(o, do_unlink=True)
        sb.build_lights(view)
        scene.art_lights(view)
        LIGHT_VIEW[0] = view

    set_lights('fp')
    sb.setup_render('fp', qual['spp'], 1)
    sc = bpy.context.scene
    vl = bpy.context.view_layer
    fo = sb.setup_compositor(PS)
    BASE_HIDE = {o.name: o.hide_render for o in bpy.data.objects if o.type not in ('CAMERA', 'LIGHT')}
    linestyles = [ls.linestyle for ls in vl.freestyle_settings.linesets]
    thick0 = [ls.thickness for ls in linestyles]
    print('setup %.1fs' % (time.time() - t_setup))

    def vis_reset():
        for o in list(bpy.data.objects):
            if o.type in ('CAMERA', 'LIGHT'):
                continue
            if o.name in BASE_HIDE:
                o.hide_render = BASE_HIDE[o.name]
                o.hide_viewport = BASE_HIDE[o.name]
        bpy.context.view_layer.update()

    TP_HIDE_ROLES = {'sea', 'cliff', 'lighthouse', 'lighthouse_lamp'}
    PLAN_EXTRA = {'puddle', 'wet_floor'}

    def prep(kind, state=None, lit=False, hide_roles=()):
        """kind: 'pano'|'stage'|'plan'. 상태를 장면에 반영(가림막·마개·종이 띠)하고 보일 것만 남긴다."""
        vis_reset()
        st = dict(q1=None, q2=None, q3=None, q4=None, hide='N')
        st.update(state or {})
        scene.set_state(st)
        scene.show_for(kind)
        hr = set(hide_roles)
        if kind in ('stage', 'plan'):
            hr |= TP_HIDE_ROLES
        if kind == 'plan':
            hr |= PLAN_EXTRA
        for o in bpy.data.objects:
            if o.get('role') in hr:
                o.hide_render = True
                o.hide_viewport = True
        if kind == 'stage':
            for o in bpy.data.objects:
                if o.get('role') in ('figure_detective', 'figure_maya'):
                    o.hide_render = True
                    o.hide_viewport = True
        set_lit(lit)
        set_lights('stage' if kind == 'stage' else 'tp' if kind == 'plan' else 'fp')     # 'stage' = tp + r00 전용 조명
        bpy.context.view_layer.update()

    LIT_SAVED = []

    def set_lit(on):
        # 켜기: 창 유리 두 장을 보이게 하고 방출 재질로, 가로대는 앰버 방출. 끄기: 되돌린다.
        if on:
            for o in bpy.data.objects:
                if o.get('role') == 'window_glass':
                    LIT_SAVED.append((o, o.data.materials[0]))
                    o.data.materials[0] = bpy.data.materials['M_litwin']
                    o.hide_render = False
                    o.hide_viewport = False
                elif o.get('part') == 'crossbar':
                    LIT_SAVED.append((o, o.data.materials[0]))
                    o.data.materials[0] = bpy.data.materials['M_litbar']
        else:
            while LIT_SAVED:
                o, mat = LIT_SAVED.pop()
                o.data.materials[0] = mat

    # --- 카메라
    face_cam = bpy.data.objects.new('CAM_face', bpy.data.cameras.new('CAM_face'))
    bpy.context.scene.collection.objects.link(face_cam)
    cdf = face_cam.data
    cdf.sensor_fit = 'VERTICAL'
    cdf.sensor_height = 36.0
    cdf.clip_start = 0.02
    cdf.clip_end = 2000
    cdf.lens = 18.0 / math.tan(math.radians(si.FACE_FOV / 2))

    def point_face(i, eye):
        f, r, u = si._basis(i)
        M = Matrix([[r[0], u[0], -f[0]], [r[1], u[1], -f[1]], [r[2], u[2], -f[2]]])
        face_cam.location = eye
        face_cam.rotation_euler = M.to_euler()
        bpy.context.view_layer.update()

    def read_passes(fast=False):
        P = {}
        def g(slot):
            p = '%s/%s0001.exr' % (PS, slot)
            if not os.path.exists(p):
                return None
            arr = sb.load_pass(p)
            os.remove(p)
            return arr
        for key, ch in (('illD', 3), ('illI', 3), ('col', 3), ('emit', 3), ('nrm', 3)):
            arr = g(key)
            P[key] = arr[..., :3].astype(np.float32) if arr is not None else None
        for key in ('alpha', 'idma', 'idob'):
            arr = g(key)
            P[key] = arr[..., 0].astype(np.float32) if arr is not None else None
        arr = g('fs')
        P['fs'] = arr[..., 3].astype(np.float32) if arr is not None else None
        ref = P['alpha']
        for k, v in list(P.items()):
            if v is None:
                shp = ref.shape + ((3,) if k in ('illD', 'illI', 'col', 'emit', 'nrm') else ())
                P[k] = np.zeros(shp, np.float32)
        return P

    def render(cam, w, h, spp, freestyle=True, denoise=True, ss=1, border=None):
        sc.camera = cam
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = int(w), int(h), 100
        sc.cycles.samples = spp
        sc.cycles.use_denoising = denoise
        sc.render.use_freestyle = freestyle
        vl.use_freestyle = freestyle
        for ls, t0 in zip(linestyles, thick0):
            ls.thickness = t0 / 1.0 * ss if t0 else ls.thickness
        sc.render.use_border = border is not None
        sc.render.use_crop_to_border = False
        if border is not None:
            bx0, by0, bx1, by1 = border
            sc.render.border_min_x, sc.render.border_max_x = bx0 / float(w), bx1 / float(w)
            sc.render.border_min_y, sc.render.border_max_y = 1 - by1 / float(h), 1 - by0 / float(h)
        fo.base_path = PS
        bpy.ops.render.render(write_still=False)
        return read_passes()

    def render_mask(cam, w, h, ss=1):
        P = render(cam, w, h, 4, freestyle=False, denoise=False, ss=ss)
        return P['alpha']

    def stitched(eye, region, spp, ss=1, mask_names=None, only=None):
        """파노 영역을 큐브 면으로 찍어 이은 패스 사전. mask_names 면 그 이름 접두어 오브젝트만 보이고 알파만 쓴다."""
        x0, y0, w, h = region
        boxes = si.face_boxes(x0, y0, w, h, ss)
        full = (w * h) >= si.PANO_W * si.PANO_H * 0.5
        F = si.face_size(ss)
        FA = {}
        t_r = time.time()
        for n, bx in boxes.items():
            point_face(si.FACE_IDX[n], eye)
            bd = None if full else bx
            if mask_names:
                P = render(face_cam, F, F, 4, freestyle=False, denoise=False, ss=ss, border=bd)
            else:
                P = render(face_cam, F, F, spp, ss=ss, border=bd)
            FA[n] = si.pack(P)
        t_s = time.time()
        S = si.stitch(FA, x0, y0, w, h, ss)
        del FA
        out = si.derive(si.unpack(S))
        print('   [stitched faces %.1fs  stitch %.1fs]' % (t_s - t_r, time.time() - t_s), flush=True)
        return out

    def lamp_halo(eye, region, P, ss):
        lamp = (2.05, 3.2, 2.1)
        yaw, pitch, _ = scene.pano_dir(eye, lamp)
        px = (yaw + 180.0) / 360.0 * si.PANO_W
        py = (si.PITCH_TOP - pitch) / (si.PITCH_TOP - si.PITCH_BOT) * si.PANO_H
        x0, y0, w, h = region
        cx, cy = (px - x0) * ss, (py - y0) * ss
        if not (0 <= cx < w * ss and 0 <= cy < h * ss):
            return None
        xi, yi = int(cx), int(cy)
        win = P['emit'][max(0, yi - 4):yi + 5, max(0, xi - 4):xi + 5]
        if win.size == 0 or win.max() < 0.2:
            return None
        return (cx, cy, 3.0 * si.PPD * ss)

    def tele_paint(img, open_state):
        """접안구 앞면의 원을 카메라로 투영해 열린 쪽엔 밤바다·등대를, 마개 쪽엔 끝면 반짝임을 칠한다."""
        from mathutils import Vector
        d, front = scene.scope_axis()
        d = Vector(d)
        front = Vector(front)
        e1 = Vector((1, 0, 0))
        e2 = d.cross(e1).normalized()
        h_, w_ = img.shape[:2]

        def proj(p):
            u, v = scene.cam_project('still_tele_eye', p)
            return np.array([u * w_, v * h_], np.float32)

        def mapping(c, R):
            pc = proj(c)
            return np.stack([proj(c + e1 * R) - pc, proj(c + e2 * R) - pc], axis=1), pc
        M, pc = mapping(front, 0.0155)
        Mp, pcp = mapping(front - d * 0.030, 0.018)
        return si.paint_eyepiece(img, M, pc, open_state, Mp, pcp)

    def save(iid, arr):
        np.save('%s/%s.npy' % (RAW, iid), arr)

    def keep(iid, P, x0=0, y0=0, extra=None):
        """--keep: 합성 전 패스를 float16 으로 보관해 두면 compose 만 다시 돌려(재렌더 없이) 문턱·색을 맞출 수 있다."""
        if not KEEP:
            return
        os.makedirs(KEEP, exist_ok=True)
        d = {k: np.asarray(v, np.float16) for k, v in P.items() if isinstance(v, np.ndarray)}
        d['_xy'] = np.array([x0, y0], np.int32)
        if extra is not None:
            d['_mask'] = np.asarray(extra, np.float16)
        np.savez('%s/%s.npz' % (KEEP, iid), **d)

    TIM = {}

    def timed(kind):
        class _T:
            def __enter__(s):
                s.t = time.time()
            def __exit__(s, *e):
                TIM.setdefault(kind, []).append(round(time.time() - s.t, 1))
        return _T()

    def eye_of(it):
        key = 'pano_toby' if it.get('group') == 'toby' else 'pano_%s_%s' % (it['spot'], 'S' if it['eye'] < 1.6 else 'T')
        return scene.CAMS[key]['eye_pos']

    PANO_FULL = (0, 0, si.PANO_W, si.PANO_H)

    def sil_obj(h):
        o = rb.silhouette(h, (scene.MARK[0], scene.MARK[1]))
        bpy.context.view_layer.update()
        return o

    def drop(o):
        bpy.data.objects.remove(o, do_unlink=True)

    # ============================================================== 작업별
    for iid in ids:
        it = items[iid]
        kind = kind_of(it)
        print('>>', iid, kind, flush=True)
        with timed(kind):
            if kind == 'stage':
                prep('stage')
                c = scene.CAMS['stage']
                ss = qual['still_ss']
                P = si.derive(render(scene.cam_object('stage'), c['px'][0] * ss, c['px'][1] * ss, qual['fspp'], ss=ss))
                img = si.box_down(si.compose_tp(P, ss), 1) if False else si.compose_tp(P, ss)
                save(iid, si.rgba_u8(img))
            elif kind == 'plan':
                prep('plan')
                c = scene.CAMS['plan']
                ss = qual['still_ss']
                P = si.derive(render(scene.cam_object('plan'), c['px'][0] * ss, c['px'][1] * ss, qual['fspp'], ss=ss))
                img = si.compose_tp(P, ss, plan=True)
                save(iid, si.rgba_u8(img))
            elif kind == 'planov':
                prep('plan')
                c = scene.CAMS['plan']
                ss = qual['still_ss']
                def mask_of(roles):
                    for o in bpy.data.objects:
                        if o.type in ('CAMERA', 'LIGHT'):
                            continue
                        on = o.get('role') in roles
                        o.hide_render = not on
                        o.hide_viewport = not on
                    bpy.context.view_layer.update()
                    return si.box_down(render_mask(scene.cam_object('plan'), c['px'][0] * ss, c['px'][1] * ss, ss), ss)
                if it['state'] == 'prints':
                    mk = mask_of({'decal'})
                    save(iid, si.fill_overlay(mk, '#BFD3CC', edge_px=2, alpha=0.95))
                else:
                    save(iid, si.puddle_overlay(mask_of({'puddle'}), mask_of({'wet_floor'})))
            elif kind == 'pano':
                prep('pano')
                eye = eye_of(it)
                ss = qual['pano_ss']
                P = stitched(eye, PANO_FULL, qual['spp'], ss)
                keep(iid, P)
                img = si.compose_pano(P, 0, 0, ss)
                save(iid, si.rgba_u8(img))
            elif kind == 'layer':
                pid, slot, var, rect = ltab[iid]
                pit = items[pid]
                eye = eye_of(pit)
                ss = qual['pano_ss']
                x, y, w, h = rect
                mg = 24
                rx0, ry0 = max(0, x - mg), max(0, y - mg)
                rx1, ry1 = min(si.PANO_W, x + w + mg), min(si.PANO_H, y + h + mg)
                region = (rx0, ry0, rx1 - rx0, ry1 - ry0)
                prep('pano', {slot: var})
                P = stitched(eye, region, qual['spp'], ss)
                img = si.compose_pano(P, rx0, ry0, ss)
                # 가림막만 보이게 해 알파(물체 마스크)를 따로 찍는다
                prefix = 'BLK_%s_%s' % (slot, var)
                for o in bpy.data.objects:
                    if o.type in ('CAMERA', 'LIGHT'):
                        continue
                    on = o.name.startswith(prefix)
                    o.hide_render = not on
                    o.hide_viewport = not on
                bpy.context.view_layer.update()
                M = stitched(eye, region, 4, ss, mask_names=prefix)['alpha']
                keep(iid, P, rx0, ry0, extra=M)
                lines = P['fs']
                m = np.clip(M, 0, 1)
                ring = si.dilate((m > 0.2).astype(np.float32), 2) * (lines > 0.25)
                a_ = np.maximum(m, ring)
                cx0, cy0 = (x - rx0) * ss, (y - ry0) * ss
                sl = (slice(cy0, cy0 + h * ss), slice(cx0, cx0 + w * ss))
                rgb = si.box_down(img[sl], ss) if ss > 1 else img[sl]
                al = si.box_down(a_[sl], ss) if ss > 1 else a_[sl]
                save(iid, si.rgba_u8(rgb, al))
            elif kind == 'tobypatch':
                eye = scene.CAMS['pano_toby']['eye_pos']
                ss = qual['pano_ss']
                rect = geom['pano']['r20']['patches']
                st = it['state']
                rc = {'lit': rect['lit']['rect'], 'shadowT': rect['shadowT']['rect'], 'shadowS': rect['shadowS']['rect']}[st]
                x, y, w, h = rc
                mg = 24
                rx0, ry0 = max(0, x - mg), max(0, y - mg)
                region = (rx0, ry0, min(si.PANO_W, x + w + mg) - rx0, min(si.PANO_H, y + h + mg) - ry0)
                if st == 'lit':
                    prep('pano', lit=True)
                    P = stitched(eye, region, qual['spp'], ss)
                    img = si.compose_pano(P, rx0, ry0, ss)
                    sl = (slice((y - ry0) * ss, (y - ry0 + h) * ss), slice((x - rx0) * ss, (x - rx0 + w) * ss))
                    save(iid, si.rgba_u8(si.box_down(img[sl], ss)))
                else:
                    prep('pano')
                    hgt = scene.CLASS_H['T' if st == 'shadowT' else 'S']
                    so = sil_obj(hgt)
                    for o in bpy.data.objects:
                        if o.type in ('CAMERA', 'LIGHT'):
                            continue
                        on = o is so
                        o.hide_render = not on
                        o.hide_viewport = not on
                    bpy.context.view_layer.update()
                    M = stitched(eye, region, 4, ss, mask_names='SIL')['alpha']
                    sl = (slice((y - ry0) * ss, (y - ry0 + h) * ss), slice((x - rx0) * ss, (x - rx0 + w) * ss))
                    save(iid, si.ink_shadow(si.box_down(np.clip(M[sl], 0, 1), ss)))
                    drop(so)
            elif kind == 'zoom':
                prep('pano', lit=True)
                z = scene.CAMS['zoom']
                ss = qual['still_ss']
                lamp_h = scene.plain_lamp_on()          # 매단 등: 바닥을 막은 조용한 갓(눈알 고리 제거)
                P = si.derive(render(scene.cam_object('zoom'), z['px'][0] * ss, z['px'][1] * ss, qual['fspp'], ss=ss))
                scene.plain_lamp_off(lamp_h)
                img = si.compose_fp(P, ss)
                # 창 유리: 등대 불빛이 스치는 순간이라 밝게 두되, 밤 파노의 남색 쪽으로 물들인다(실루엣 채움보다는 밝게 유지)
                sm = si.box_down(np.clip(P['sea'], 0, 1), ss) if ss > 1 else np.clip(P['sea'], 0, 1)
                yy = (np.arange(img.shape[0], dtype=np.float32) / img.shape[0])[:, None, None]
                gain = np.array([0.70, 0.76, 0.90], np.float32)[None, None, :] * (1.0 - 0.10 * yy)
                img = img * (1 - sm[..., None]) + np.clip(img * gain, 0, 1) * sm[..., None]
                save(iid, si.rgba_u8(img))
            elif kind == 'zoomov':
                z = scene.CAMS['zoom']
                ss = qual['still_ss']
                st = it['state']
                zg = geom['zoom']
                if st.startswith('shadow'):
                    key = st[-1]
                    rc = zg['shadow'][key]['rect']
                    hgt = scene.CLASS_H[key]
                else:
                    who = st.split(':')[1]
                    rc = zg['sil'][who]['rect']
                    hgt = scene.HEIGHTS[who]
                prep('pano')
                so = sil_obj(hgt)
                for o in bpy.data.objects:
                    if o.type in ('CAMERA', 'LIGHT'):
                        continue
                    on = o is so
                    o.hide_render = not on
                    o.hide_viewport = not on
                bpy.context.view_layer.update()
                M = render_mask(scene.cam_object('zoom'), z['px'][0] * ss, z['px'][1] * ss, ss)
                mk = si.box_down(np.clip(M, 0, 1), ss)
                x, y, w, h = rc
                crop = np.zeros((h, w), np.float32)
                ya, yb = max(0, y), min(mk.shape[0], y + h)
                xa, xb = max(0, x), min(mk.shape[1], x + w)
                crop[ya - y:yb - y, xa - x:xb - x] = mk[ya:yb, xa:xb]
                if st.startswith('shadow'):
                    save(iid, si.ink_shadow(crop))
                else:
                    save(iid, si.fill_overlay(crop, '#9DB4B8', alpha=0.42, edge_px=2, edge_alpha=0.9))
                drop(so)
            elif kind == 'real':
                # 단 위 표식에 선 범인(중간 체격)을 방 안 가운데에서 본 한 장 - 480x360
                # 2차: 방은 실루엣 없이 찍고(깨끗한 창가), 3D 실루엣의 화면 마스크를 따로 저장한다.
                # 사람 그림은 render_people.make_r98 이 그 마스크의 크기·발 위치에 맞춰 벡터로 얹는다(상자 인형 대신 사람 윤곽).
                prep('pano')
                so = sil_obj(1.70)
                cam = bpy.data.objects.new('CAM_real', bpy.data.cameras.new('CAM_real'))
                bpy.context.scene.collection.objects.link(cam)
                cam.data.sensor_fit = 'VERTICAL'
                cam.data.sensor_height = 36.0
                cam.data.lens = 18.0 / math.tan(math.radians(54.0 / 2))
                cam.location = (2.75, 2.7, 1.6)
                rb.aim(cam, (2.0, 5.4, 1.3))
                ss = qual['small_ss']
                so.hide_render = True
                so.hide_viewport = True
                bpy.context.view_layer.update()
                P = si.derive(render(cam, 480 * ss, 360 * ss, qual['fspp'], ss=ss))
                img = si.compose_fp(P, ss)
                save(iid, si.rgba_u8(img))
                # 마스크: 실루엣만 보이게
                for o in bpy.data.objects:
                    if o.type in ('CAMERA', 'LIGHT'):
                        continue
                    on = o is so
                    o.hide_render = not on
                    o.hide_viewport = not on
                bpy.context.view_layer.update()
                Mk = render_mask(cam, 480 * ss, 360 * ss, ss)
                np.save('%s/%s_mask.npy' % (RAW, iid), si.box_down(np.clip(Mk, 0, 1), ss).astype(np.float32))
                drop(so)
                bpy.data.objects.remove(cam, do_unlink=True)
            elif kind == 'closeup':
                prep('pano')
                key = {'r41': 'close_shards', 'r42': 'close_wet'}[iid]
                c = scene.CAMS[key]
                ss = qual['small_ss']
                P = si.derive(render(scene.cam_object(key), c['px'][0] * ss, c['px'][1] * ss, qual['fspp'], ss=ss))
                save(iid, si.rgba_u8(si.compose_fp(P, ss, extras=('smear',) if iid == 'r42' else ())))
            elif kind == 'still':
                key = {'r43': ('still_tele_eye', 'T'), 'r44': ('still_tele_eye', 'N'), 'r45': ('still_dais_top', 'D'),
                       'r46': ('still_dais_top', 'N')}[iid]
                prep('pano', dict(hide=key[1]))
                c = scene.CAMS[key[0]]
                ss = qual['still_ss']
                P = si.derive(render(scene.cam_object(key[0]), c['px'][0] * ss, c['px'][1] * ss, qual['fspp'], ss=ss))
                img = si.compose_fp(P, ss, extras=('band',))
                if key[0] == 'still_tele_eye':
                    img = tele_paint(img, key[1] == 'N')
                save(iid, si.rgba_u8(img))
        print('   %.1fs' % TIM[kind][-1], flush=True)
    json.dump(TIM, open(SCR + '/timings_%s.json' % int(time.time()), 'w'))
    print('TIMINGS', json.dumps(TIM))


# ------------------------------------------------------------------ 진입점
def main():
    if bpy is not None:
        argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
        a = args_of(argv)
        apply_paths(a)
        if a['finalize']:
            raise SystemExit('finalize 는 시스템 파이썬에서')
        blender_main(a)
        return
    a = args_of(sys.argv[1:])
    apply_paths(a)
    plan, items, all_ids = load_plan()
    ids = parse_ids(a['only'], all_ids)
    if a['list']:
        for i in ids:
            it = items[i]
            print(i, kind_of(it), it['kind'], it['px'], it.get('state'), it.get('spot') or '', it.get('eye') or '')
        return
    if not a['finalize']:
        cmd = [BLENDER, '-b', '-P', os.path.abspath(__file__), '--'] + sys.argv[1:]
        r = subprocess.run(cmd)
        if r.returncode:
            raise SystemExit(r.returncode)
    finalize(ids, items, a['quality'])


if __name__ == '__main__':
    main()
