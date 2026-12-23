"""방구차 새 차 5종 — 비공개 폴더의 3D 모델(GLB)을 게임 메시로 바꾼다. 원본은 고치지 않는다.
  blender.exe -b -P scripts/blender/offroad_trucks.py -- <GLB 폴더> <나갈 폴더> [id …]
나오는 것: <id>.bin(게임용, 세모 약 1만 4천 개) · <id>.full.bin(그림 굽기용, 줄이지 않은 것) · <id>.json(차체 치수)
좌표: 앞=+X, 운전자 오른쪽=+Y, 위=+Z, 바닥 0. 크기는 게임 단위(차 길이 약 44)."""
import bpy, json, math, struct, sys
from pathlib import Path
import numpy as np

# id: 파일, 크기(미터→게임 단위), 두 번째 색이 갈 재질 번호
CARS = {
    'stomper':  ('20-neon-stomper',  8.0, 22),
    'marsh':    ('11-marsh-capsule', 9.4, 23),
    'octa':     ('09-octa-rover',    6.4, 16),
    'whiteout': ('04-whiteout',      8.0, 16),
    'rescue':   ('19-canary-rescue', 9.0, 21),
}
MATS = dict(coat=0, darkcoat=0, rubber=1, tread=2, sidewall=2, seal=3, frame=16, black=16, graphite=15, steel=10,
            alloy=4, chrome=4, mirror=4, glass=6, rearGlass=6, amber=7, light=8, red=9, paper=5, gold=23, acid=22)
PAINTED = {('marsh', 'Roof / graphite'), ('marsh', 'Roof / black')}  # 도색 면이 좁은 차는 지붕도 운전자 색으로
TARGET = 14000


def arrays(car, objects, scale, shift, lift, second):
    """모든 물체를 한 덩어리로: 꼭짓점(x y z nx ny nz 재질)과 세모."""
    out, tris, seen = [], [], {}
    for ob in objects:
        name = ob.name.split(' / ')[-1].split('.')[0]
        mat = 0 if (car, ob.name.split('.')[0]) in PAINTED else second if name == 'cap' else MATS[name]
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        me.calc_loop_triangles()
        mw, rot = ob.matrix_world, ob.matrix_world.to_3x3()
        normals = [rot @ n.vector for n in me.corner_normals]
        pos = [mw @ v.co for v in me.vertices]
        for t in me.loop_triangles:
            if t.area < 1e-9:
                continue
            for li in t.loops:
                p, n = pos[me.loops[li].vertex_index], normals[li].normalized()
                key = (round(p.x * scale + shift, 3), round(-p.y * scale, 3), round(p.z * scale + lift, 3),
                       round(n.x * 24), round(-n.y * 24), round(n.z * 24), mat)
                i = seen.get(key)
                if i is None:
                    i = seen[key] = len(out)
                    out.append((*key[:3], n.x, -n.y, n.z, mat))
                tris.append(i)
    v = np.array(out, np.float32)
    idx = np.array(tris, np.uint32).reshape(-1, 3)
    glass = v[idx[:, 0], 6] == 6
    return v, np.concatenate([idx[~glass], idx[glass]]).ravel(), int((~glass).sum() * 3)


def save(path, v, idx, solid, small):
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIII', b'LPT1', len(v), len(idx), solid))
        if small:
            assert len(v) < 65536, len(v)
            f.write((v[:, :3] * 1000).round().astype('<i2').tobytes())
            f.write((np.clip(v[:, 3:6], -1, 1) * 127).round().astype('i1').tobytes())
            f.write(v[:, 6].astype('u1').tobytes())
            if f.tell() % 2:
                f.write(b'\0')
            f.write(idx.astype('<u2').tobytes())
        else:
            f.write(v.astype('<f4').tobytes())
            f.write(idx.astype('<u4').tobytes())


def main(src, dst, only):
    for car, (file, scale, second) in CARS.items():
        if only and car not in only:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(Path(src) / (file + '.glb')))
        obs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.name.startswith('Interior')]
        for o in obs:
            o.data = o.data.copy()  # 바퀴는 메시 하나를 함께 쓴다
        bpy.context.view_layer.update()
        xs = [(o.matrix_world @ v.co).x for o in obs for v in o.data.vertices]
        shift = -(max(xs) + min(xs)) / 2 * scale
        lows = sorted((min((o.matrix_world @ v.co).z for v in o.data.vertices), o.name) for o in obs)
        lift = -lows[0][0] * scale  # 바퀴 돌기 끝이 바닥에 닿게
        print('LOW', car, [(round(z, 3), n) for z, n in lows[:6]], flush=True)
        full = arrays(car, obs, scale, shift, lift, second)
        save(Path(dst) / (car + '.full.bin'), *full, False)
        total = sum(len(o.data.polygons) for o in obs)
        for o in obs:
            n = len(o.data.polygons)
            keep = min(1, max(TARGET / total, 26 / n))
            bpy.context.view_layer.objects.active = o
            weld = o.modifiers.new('w', 'WELD'); weld.merge_threshold = .002
            if keep < 1:
                d = o.modifiers.new('d', 'DECIMATE'); d.ratio = keep; d.use_collapse_triangulate = True
            o.data.normals_split_custom_set_from_vertices([(0, 0, 0)] * len(o.data.vertices))
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
            box = np.array([v.co for v in o.data.vertices]); lo, hi = box.min(0), box.max(0)
            for m in [m.name for m in o.modifiers]:
                bpy.ops.object.modifier_apply(modifier=m)
            for v in o.data.vertices:  # 세모를 줄이다 삐져나온 가시는 원래 크기 안으로
                v.co = np.clip(v.co, lo, hi)
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
        v, idx, solid = arrays(car, obs, scale, shift, lift, second)
        save(Path(dst) / (car + '.bin'), v, idx, solid, True)
        size = dict(front=float(v[:, 0].max()), rear=float(v[:, 0].min()), half=float(np.abs(v[:, 1]).max()), top=float(v[:, 2].max()), low=float(v[:, 2].min()),
                    shift=shift, lift=lift, scale=scale, verts=len(v), tris=len(idx) // 3, full=len(full[1]) // 3)
        (Path(dst) / (car + '.json')).write_text(json.dumps(size))
        print('DONE', car, size, flush=True)


args = sys.argv[sys.argv.index('--') + 1:]
main(args[0], args[1], set(args[2:]))
