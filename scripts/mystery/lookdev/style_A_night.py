# -*- coding: utf-8 -*-
"""
style_A_night.py - 화풍 A "밤의 실물": 지도실 룩 시안
실행: blender -b -P style_A_night.py -- --view fp|tp --out <abs.png> [--samples 384] [--scale 1.0] [--cpu] [--save x.blend]

room_base.build() 후 재질을 이름으로 교체하고(절차 텍스처), 조명을 앵커 위치에 놓고,
소품을 더해 Cycles 로 900x1600 한 장을 찍는다. room_base.py 는 수정하지 않는다.
"""
import sys, os, math, random
sys.path.insert(0, r"C:/code/python/luckyplz/scripts/mystery/lookdev")
import bpy
from mathutils import Vector, Matrix, Euler
import room_base as rb


def parse():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    a = dict(off='', view='fp', out=None, samples=384, scale=1.0, cpu=False, save=None, haze=1.0)
    i = 0
    while i < len(argv):
        k = argv[i]
        if k == '--view': a['view'] = argv[i + 1]; i += 2
        elif k == '--out': a['out'] = argv[i + 1]; i += 2
        elif k == '--samples': a['samples'] = int(argv[i + 1]); i += 2
        elif k == '--scale': a['scale'] = float(argv[i + 1]); i += 2
        elif k == '--haze': a['haze'] = float(argv[i + 1]); i += 2
        elif k == '--save': a['save'] = argv[i + 1]; i += 2
        elif k == '--off': a['off'] = argv[i + 1]; i += 2
        elif k == '--cpu': a['cpu'] = True; i += 1
        else: i += 1
    return a


# ====================================================================== 노드 헬퍼
class NT:
    def __init__(s, mat):
        s.m = mat
        mat.use_nodes = True
        s.t = mat.node_tree
        s.t.nodes.clear()

    def n(s, typ, props=None, **inp):
        nd = s.t.nodes.new(typ)
        for k, v in (props or {}).items():
            setattr(nd, k, v)
        for k, v in inp.items():
            s.put(nd.inputs[k.replace('_', ' ')], v)
        return nd

    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            s.t.links.new(v, sock)
        elif isinstance(v, bpy.types.Node):
            s.t.links.new(v.outputs[0], sock)
        else:
            sock.default_value = v

    def out(s, shader):
        o = s.t.nodes.new('ShaderNodeOutputMaterial')
        s.t.links.new(shader if isinstance(shader, bpy.types.NodeSocket) else shader.outputs[0], o.inputs[0])
        return o


def mat_new(name):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
    if 'placeholder' in m.keys():
        del m['placeholder']
    m.blend_method = 'OPAQUE'
    return NT(m)


def texco(nt):
    return nt.n('ShaderNodeTexCoord').outputs['Object']


def mapping(nt, vec, scale=(1, 1, 1), loc=(0, 0, 0)):
    m = nt.n('ShaderNodeMapping')
    nt.t.links.new(vec, m.inputs['Vector'])
    m.inputs['Scale'].default_value = scale
    m.inputs['Location'].default_value = loc
    return m.outputs[0]


def noise(nt, vec, scale, detail=4.0, rough=0.5, dist=0.0):
    n = nt.n('ShaderNodeTexNoise', {'noise_dimensions': '3D'}, Scale=scale, Detail=detail, Roughness=rough,
             Distortion=dist)
    nt.t.links.new(vec, n.inputs['Vector'])
    return n.outputs['Fac']


def ramp(nt, fac, stops, interp='LINEAR'):
    r = nt.n('ShaderNodeValToRGB')
    r.color_ramp.interpolation = interp
    els = r.color_ramp.elements
    els[0].position, els[0].color = stops[0][0], stops[0][1]
    els[1].position, els[1].color = stops[-1][0], stops[-1][1]
    for p, c in stops[1:-1]:
        e = els.new(p)
        e.color = c
    nt.put(r.inputs['Fac'], fac)
    return r.outputs['Color']


def C(r, g, b):
    return (r, g, b, 1.0)


def M_(nt, op, a, b=None, clamp=False):
    n = nt.n('ShaderNodeMath', {'operation': op, 'use_clamp': clamp})
    nt.put(n.inputs[0], a)
    if b is not None:
        nt.put(n.inputs[1], b)
    return n.outputs[0]


def mixc(nt, fac, c1, c2):
    n = nt.n('ShaderNodeMixRGB')
    nt.put(n.inputs['Fac'], fac)
    nt.put(n.inputs['Color1'], c1)
    nt.put(n.inputs['Color2'], c2)
    return n.outputs[0]


def bump(nt, height, strength=0.3, dist=0.002, normal=None):
    b = nt.n('ShaderNodeBump', Strength=strength, Distance=dist)
    nt.put(b.inputs['Height'], height)
    if normal is not None:
        nt.put(b.inputs['Normal'], normal)
    return b.outputs[0]


def objrand(nt):
    return nt.n('ShaderNodeObjectInfo').outputs['Random']


def xyz(nt, vec):
    s = nt.n('ShaderNodeSeparateXYZ')
    nt.t.links.new(vec, s.inputs[0])
    return s.outputs[0], s.outputs[1], s.outputs[2]


def principled(nt, color, rough=0.5, metal=0.0, normal=None, **kw):
    p = nt.n('ShaderNodeBsdfPrincipled', Base_Color=color, Roughness=rough, Metallic=metal)
    if normal is not None:
        nt.t.links.new(normal, p.inputs['Normal'])
    for k, v in kw.items():
        nt.put(p.inputs[k.replace('_', ' ')], v)
    return p


# ---------------------------------------------------------------------- 나무
def wood_tex(nt, vec, dark, light, ws=38.0, stretch=(1.0, 0.07, 1.0), var=0.30, off=None, rand=None):
    v = vec
    if off is not None:
        v = nt.n('ShaderNodeVectorMath', {'operation': 'ADD'})
        nt.t.links.new(vec, v.inputs[0])
        nt.t.links.new(off, v.inputs[1])
        v = v.outputs[0]
    mv = mapping(nt, v, scale=stretch)
    w = nt.n('ShaderNodeTexWave', {'wave_type': 'BANDS', 'bands_direction': 'X', 'wave_profile': 'SIN'},
             Scale=ws, Distortion=3.0, Detail=3.0, Detail_Scale=1.6, Detail_Roughness=0.6)
    nt.t.links.new(mv, w.inputs['Vector'])
    fine = noise(nt, mapping(nt, v, scale=(1.0, 0.035, 1.0)), 70.0, 5.0, 0.62)
    g = M_(nt, 'ADD', M_(nt, 'MULTIPLY', w.outputs['Fac'], 0.40), M_(nt, 'MULTIPLY', fine, 0.60))
    r = rand if rand is not None else objrand(nt)
    g = M_(nt, 'ADD', g, M_(nt, 'MULTIPLY', r, var))
    col = ramp(nt, g, [(0.20, dark), (0.90, light)])
    return col, g


def wood_mat(name, dark, light, rough=0.4, coat=0.3, ws=9.0, var=0.3, bstr=0.12, stretch=(1.0, 0.07, 1.0)):
    nt = mat_new(name)
    vec = texco(nt)
    col, g = wood_tex(nt, vec, dark, light, ws, stretch, var)
    rn = noise(nt, vec, 30.0, 3.0)
    rr = nt.n('ShaderNodeSeparateColor')
    nt.t.links.new(ramp(nt, rn, [(0.3, C(rough * 0.8, rough * 0.8, rough * 0.8)),
                                 (0.7, C(rough * 1.3, rough * 1.3, rough * 1.3))]), rr.inputs[0])
    bn = bump(nt, g, bstr, 0.003)
    p = principled(nt, col, rr.outputs[0], 0.0, bn, Coat_Weight=coat, Coat_Roughness=0.12)
    nt.out(p)


# ====================================================================== 재질
def build_materials():
    rb_ = rb
    # --- 벽(회반죽) / 천장
    for name, base, dark in (('M_wall', C(0.060, 0.115, 0.112), C(0.022, 0.050, 0.054)),
                             ('M_ceiling', C(0.050, 0.060, 0.058), C(0.018, 0.024, 0.026))):
        nt = mat_new(name)
        vec = texco(nt)
        big = noise(nt, vec, 0.9, 6.0, 0.6, 0.6)
        col = mixc(nt, ramp(nt, big, [(0.30, C(0, 0, 0)), (0.75, C(1, 1, 1))]), dark, base)
        # 습기 얼룩: 세로로 긴 무늬
        st = noise(nt, mapping(nt, vec, scale=(3.0, 3.0, 0.35)), 2.2, 4.0, 0.6, 0.4)
        col = mixc(nt, ramp(nt, st, [(0.5, C(0, 0, 0)), (0.72, C(0.55, 0.55, 0.55))]), col, C(0.018, 0.034, 0.034))
        fine = noise(nt, vec, 110.0, 8.0, 0.65)
        mid = noise(nt, vec, 9.0, 5.0, 0.55)
        h = M_(nt, 'ADD', M_(nt, 'MULTIPLY', fine, 0.6), M_(nt, 'MULTIPLY', mid, 0.4))
        p = principled(nt, col, 0.88, 0.0, bump(nt, h, 0.35, 0.003))
        nt.out(p)

    # --- 나무들
    wood_mat('M_wainscot', C(0.040, 0.017, 0.008), C(0.088, 0.038, 0.017), 0.30, 0.55, 38.0, 0.30, 0.06)
    wood_mat('M_wood_dark', C(0.018, 0.008, 0.004), C(0.048, 0.022, 0.010), 0.34, 0.40, 38.0, 0.30, 0.07)
    wood_mat('M_wood_light', C(0.120, 0.060, 0.025), C(0.215, 0.112, 0.048), 0.42, 0.30, 34.0, 0.30, 0.07)

    # --- 바닥 판자(한 메시: x 좌표로 판자 번호를 구해 판자마다 결·색을 달리한다)
    nt = mat_new('M_floor')
    vec = texco(nt)
    x, y, z = xyz(nt, vec)
    pw = rb.RW / 30.0
    idx = M_(nt, 'FLOOR', M_(nt, 'DIVIDE', x, pw))
    wn = nt.n('ShaderNodeTexWhiteNoise', {'noise_dimensions': '1D'})
    nt.put(wn.inputs['W'], idx)
    r = wn.outputs['Value']
    cmb = nt.n('ShaderNodeCombineXYZ')
    nt.put(cmb.inputs['Y'], M_(nt, 'MULTIPLY', r, 9.0))
    col, g = wood_tex(nt, vec, C(0.013, 0.006, 0.0033), C(0.040, 0.019, 0.009), 30.0, (1.0, 0.05, 1.0), 0.55,
                      off=cmb.outputs[0], rand=r)
    # 사람이 다닌 자리는 더 닳아 반들, 가장자리는 때가 낀다
    wear = noise(nt, mapping(nt, vec, scale=(0.5, 0.5, 0.5)), 1.4, 3.0)
    rough = ramp(nt, M_(nt, 'ADD', wear, M_(nt, 'MULTIPLY', noise(nt, mapping(nt, vec, scale=(1, 0.04, 1)), 55.0, 3.0), 0.5)),
                 [(0.25, C(0.10, 0.10, 0.10)), (0.9, C(0.30, 0.30, 0.30))])
    sep = nt.n('ShaderNodeSeparateColor')
    nt.t.links.new(rough, sep.inputs[0])
    bn = bump(nt, g, 0.10, 0.002)
    p = principled(nt, col, sep.outputs[0], 0.0, bn, Coat_Weight=0.35, Coat_Roughness=0.08)
    nt.out(p)

    # --- 러그(3겹: 바탕 / 테두리 / 안쪽 메달리온)
    def rug(name, base, accent, medallion):
        nt = mat_new(name)
        vec = texco(nt)
        fib = noise(nt, vec, 420.0, 2.0, 0.5)
        v2 = noise(nt, vec, 6.0, 4.0, 0.5, 0.4)
        col = mixc(nt, ramp(nt, v2, [(0.3, C(0, 0, 0)), (0.7, C(1, 1, 1))]), base, accent)
        if medallion:
            w = nt.n('ShaderNodeTexWave', {'wave_type': 'RINGS', 'rings_direction': 'SPHERICAL'}, Scale=1.1,
                     Distortion=1.2, Detail=2.0)
            nt.t.links.new(vec, w.inputs['Vector'])
            col = mixc(nt, M_(nt, 'MULTIPLY', ramp(nt, w.outputs['Fac'], [(0.45, C(0, 0, 0)), (0.62, C(1, 1, 1))], 'CONSTANT'), 0.22), col,
                       C(0.20, 0.13, 0.045))
        p = principled(nt, col, 1.0, 0.0, bump(nt, fib, 0.8, 0.004), Sheen_Weight=0.6, Sheen_Roughness=0.5)
        nt.out(p)
    rug('A_rug_base', C(0.016, 0.040, 0.040), C(0.030, 0.060, 0.055), False)
    rug('A_rug_border', C(0.150, 0.095, 0.030), C(0.100, 0.060, 0.020), False)
    rug('A_rug_in', C(0.040, 0.006, 0.007), C(0.062, 0.010, 0.009), True)

    # --- 황동(긁힘·그을음)
    nt = mat_new('M_brass')
    vec = texco(nt)
    patina = noise(nt, vec, 18.0, 6.0, 0.6)
    col = mixc(nt, ramp(nt, patina, [(0.35, C(0, 0, 0)), (0.75, C(1, 1, 1))]), C(0.80, 0.55, 0.20), C(0.34, 0.20, 0.07))
    rn = noise(nt, vec, 60.0, 4.0)
    sep = nt.n('ShaderNodeSeparateColor')
    nt.t.links.new(ramp(nt, M_(nt, 'ADD', rn, M_(nt, 'MULTIPLY', patina, 0.6)), [(0.3, C(0.16, 0.16, 0.16)), (1.0, C(0.45, 0.45, 0.45))]), sep.inputs[0])
    p = principled(nt, col, sep.outputs[0], 1.0, bump(nt, noise(nt, vec, 220.0, 2.0), 0.15, 0.0015))
    nt.out(p)

    nt = mat_new('M_metal_dark')
    vec = texco(nt)
    p = principled(nt, C(0.035, 0.036, 0.040), 0.38, 1.0, bump(nt, noise(nt, vec, 150.0, 3.0), 0.2, 0.001))
    nt.out(p)

    # --- 유리(작은 소품: 실제 굴절) / 투명판(진열함·창)
    nt = mat_new('M_glass')
    p = principled(nt, C(0.95, 0.98, 1.0), 0.02, 0.0, Transmission_Weight=1.0, IOR=1.5)
    nt.out(p)

    def thin_glass(name, tint, refl, extra=None):
        nt = mat_new(name)
        tr = nt.n('ShaderNodeBsdfTransparent', Color=tint)
        gl = nt.n('ShaderNodeBsdfGlossy', Roughness=0.03)
        lw = nt.n('ShaderNodeLayerWeight', Blend=0.5)
        fac = M_(nt, 'MULTIPLY', lw.outputs['Fresnel'], refl)
        fac = M_(nt, 'ADD', fac, 0.035)
        mix = nt.n('ShaderNodeMixShader')
        nt.put(mix.inputs[0], fac)
        nt.t.links.new(tr.outputs[0], mix.inputs[1])
        nt.t.links.new(gl.outputs[0], mix.inputs[2])
        nt.out(mix)
    thin_glass('A_caseglass', C(0.92, 0.97, 0.96), 1.6)

    # 빗물 맺힌 창유리
    nt = mat_new('A_rainglass')
    vec = texco(nt)
    flat = mapping(nt, vec, scale=(1.0, 0.0, 1.0))
    vor = nt.n('ShaderNodeTexVoronoi', {'feature': 'F1', 'voronoi_dimensions': '3D'}, Scale=75.0, Randomness=1.0)
    nt.t.links.new(flat, vor.inputs['Vector'])
    gate = nt.n('ShaderNodeSeparateColor')
    nt.t.links.new(vor.outputs['Color'], gate.inputs[0])
    gate_m = ramp(nt, gate.outputs[0], [(0.55, C(0, 0, 0)), (0.62, C(1, 1, 1))])
    gsep = nt.n('ShaderNodeSeparateColor')
    nt.t.links.new(gate_m, gsep.inputs[0])
    big = ramp(nt, vor.outputs['Distance'], [(0.07, C(1, 1, 1)), (0.17, C(0, 0, 0))])
    bsep = nt.n('ShaderNodeSeparateColor')
    nt.t.links.new(big, bsep.inputs[0])
    drops = M_(nt, 'MULTIPLY', bsep.outputs[0], gsep.outputs[0])
    # 세로로 흐르는 줄기
    s1 = noise(nt, mapping(nt, vec, scale=(1.0, 0.0, 0.11)), 42.0, 2.0, 0.5, 0.3)
    s2 = noise(nt, mapping(nt, vec, scale=(0.4, 0.0, 0.05)), 9.0, 2.0, 0.5)
    st = ramp(nt, s1, [(0.58, C(0, 0, 0)), (0.64, C(1, 1, 1))])
    st2 = ramp(nt, s2, [(0.42, C(0, 0, 0)), (0.62, C(1, 1, 1))])
    a_ = nt.n('ShaderNodeSeparateColor'); nt.t.links.new(st, a_.inputs[0])
    b_ = nt.n('ShaderNodeSeparateColor'); nt.t.links.new(st2, b_.inputs[0])
    streak = M_(nt, 'MULTIPLY', a_.outputs[0], b_.outputs[0])
    mask = M_(nt, 'MAXIMUM', drops, streak)
    bn = bump(nt, M_(nt, 'ADD', mask, M_(nt, 'MULTIPLY', noise(nt, flat, 200.0, 1.0), 0.1)), 0.9, 0.004)
    tr = nt.n('ShaderNodeBsdfTransparent')
    gl = nt.n('ShaderNodeBsdfGlossy', Roughness=0.03)
    nt.t.links.new(bn, gl.inputs['Normal'])
    lw = nt.n('ShaderNodeLayerWeight', Blend=0.5)
    base = nt.n('ShaderNodeMixShader')
    nt.put(base.inputs[0], M_(nt, 'ADD', M_(nt, 'MULTIPLY', lw.outputs['Fresnel'], 0.7), 0.03))
    nt.t.links.new(tr.outputs[0], base.inputs[1]); nt.t.links.new(gl.outputs[0], base.inputs[2])
    # 젖은 방울: 반투명(빛을 반쯤 막아 벽에 비 그림자를 만든다) + 하이라이트
    dif = nt.n('ShaderNodeBsdfDiffuse', Color=C(0.10, 0.16, 0.22))
    wet = nt.n('ShaderNodeMixShader')
    nt.put(wet.inputs[0], 0.62)
    nt.t.links.new(tr.outputs[0], wet.inputs[1]); nt.t.links.new(dif.outputs[0], wet.inputs[2])
    gl2 = nt.n('ShaderNodeBsdfGlossy', Roughness=0.05)
    nt.t.links.new(bn, gl2.inputs['Normal'])
    wet2 = nt.n('ShaderNodeMixShader')
    nt.put(wet2.inputs[0], 0.35)
    nt.t.links.new(wet.outputs[0], wet2.inputs[1]); nt.t.links.new(gl2.outputs[0], wet2.inputs[2])
    fin = nt.n('ShaderNodeMixShader')
    nt.put(fin.inputs[0], M_(nt, 'MULTIPLY', mask, 0.95, True))
    nt.t.links.new(base.outputs[0], fin.inputs[1]); nt.t.links.new(wet2.outputs[0], fin.inputs[2])
    nt.out(fin)

    # --- 발광(전구) / 등대
    nt = mat_new('M_emit_lamp')
    e = nt.n('ShaderNodeEmission', Color=C(1.0, 0.62, 0.26), Strength=90.0)
    nt.out(e)
    nt = mat_new('A_lantern')
    e = nt.n('ShaderNodeEmission', Color=C(1.0, 0.92, 0.70), Strength=400.0)
    nt.out(e)
    nt = mat_new('A_tower')
    nt.out(principled(nt, C(0.18, 0.19, 0.20), 0.9))

    # --- 벨벳 / 지도 자국
    for name, col, sw in (('M_velvet', C(0.004, 0.034, 0.022), 1.0), ('M_velvet_pale', C(0.11, 0.115, 0.095), 1.0)):
        nt = mat_new(name)
        vec = texco(nt)
        nap = noise(nt, vec, 350.0, 2.0)
        sw_ = noise(nt, vec, 14.0, 4.0)
        c = mixc(nt, ramp(nt, sw_, [(0.35, C(0, 0, 0)), (0.7, C(1, 1, 1))]), col, (col[0] * 1.6, col[1] * 1.6, col[2] * 1.6, 1))
        p = principled(nt, c, 0.95, 0.0, bump(nt, nap, 0.5, 0.002), Sheen_Weight=1.0, Sheen_Roughness=0.35,
                       Sheen_Tint=C(0.35, 0.75, 0.6))
        nt.out(p)

    # --- 종이: 해도(격자·등심선·얼룩·섬유)
    nt = mat_new('M_paper')
    vec = texco(nt)
    stain = noise(nt, vec, 4.0, 5.0, 0.6, 0.3)
    base = mixc(nt, ramp(nt, stain, [(0.35, C(0, 0, 0)), (0.75, C(1, 1, 1))]), C(0.60, 0.52, 0.36), C(0.82, 0.74, 0.55))
    x, y, z = xyz(nt, vec)
    # 격자(5cm)
    def grid(c, k, th):
        f = M_(nt, 'ABSOLUTE', M_(nt, 'SUBTRACT', M_(nt, 'FRACT', M_(nt, 'MULTIPLY', c, k)), 0.5))
        return ramp(nt, f, [(0.5 - th, C(0, 0, 0)), (0.5 - th * 0.35, C(1, 1, 1))])
    gx = grid(x, 20.0, 0.018)
    gy = grid(y, 20.0, 0.018)
    gz = grid(z, 20.0, 0.018)
    sx = nt.n('ShaderNodeSeparateColor'); nt.t.links.new(gx, sx.inputs[0])
    sy = nt.n('ShaderNodeSeparateColor'); nt.t.links.new(gy, sy.inputs[0])
    sz = nt.n('ShaderNodeSeparateColor'); nt.t.links.new(gz, sz.inputs[0])
    gridm = M_(nt, 'MAXIMUM', M_(nt, 'MAXIMUM', sx.outputs[0], sy.outputs[0]), sz.outputs[0])
    # 해안선 등심선
    cn = noise(nt, vec, 3.2, 4.0, 0.5, 0.2)
    iso = M_(nt, 'ABSOLUTE', M_(nt, 'SUBTRACT', M_(nt, 'FRACT', M_(nt, 'MULTIPLY', cn, 9.0)), 0.5))
    isom = ramp(nt, iso, [(0.46, C(0, 0, 0)), (0.49, C(1, 1, 1))])
    si = nt.n('ShaderNodeSeparateColor'); nt.t.links.new(isom, si.inputs[0])
    inkm = M_(nt, 'MAXIMUM', M_(nt, 'MULTIPLY', gridm, 0.45), M_(nt, 'MULTIPLY', si.outputs[0], 0.55))
    col = mixc(nt, inkm, base, C(0.035, 0.050, 0.075))
    fib = noise(nt, vec, 500.0, 2.0)
    p = principled(nt, col, 0.82, 0.0, bump(nt, M_(nt, 'ADD', fib, M_(nt, 'MULTIPLY', noise(nt, vec, 25.0, 3.0), 0.6)), 0.3, 0.0012))
    nt.out(p)

    # --- 잉크(젖은 검정)
    nt = mat_new('M_ink')
    nt.out(principled(nt, C(0.006, 0.006, 0.012), 0.10, 0.0))

    # --- 가죽 책등 3색
    for name, col in (('M_book_a', C(0.110, 0.012, 0.012)), ('M_book_b', C(0.018, 0.045, 0.062)),
                      ('M_book_c', C(0.050, 0.060, 0.016))):
        nt = mat_new(name)
        vec = texco(nt)
        cr = nt.n('ShaderNodeTexVoronoi', {'feature': 'DISTANCE_TO_EDGE'}, Scale=55.0, Randomness=1.0)
        nt.t.links.new(vec, cr.inputs['Vector'])
        ar = noise(nt, vec, 7.0, 4.0)
        c = mixc(nt, ramp(nt, ar, [(0.3, C(0, 0, 0)), (0.7, C(1, 1, 1))]), col, (col[0] * 2.2, col[1] * 2.2, col[2] * 2.2, 1))
        h = M_(nt, 'ADD', M_(nt, 'MULTIPLY', cr.outputs['Distance'], 2.0), M_(nt, 'MULTIPLY', noise(nt, vec, 200.0, 2.0), 0.3))
        nt.out(principled(nt, c, 0.5, 0.0, bump(nt, h, 0.4, 0.002), Coat_Weight=0.25, Coat_Roughness=0.3))

    # --- 천(모직 코트, 앞치마, 블라우스, 치마...)
    def cloth(name, col, rough=0.9, weave=380.0, sheen=0.5, tone=1.6):
        nt = mat_new(name)
        vec = texco(nt)
        wv = noise(nt, mapping(nt, vec, scale=(1, 1, 1)), weave, 1.0)
        m2 = noise(nt, vec, 11.0, 4.0)
        c = mixc(nt, ramp(nt, m2, [(0.3, C(0, 0, 0)), (0.7, C(1, 1, 1))]), col, (col[0] * tone, col[1] * tone, col[2] * tone, 1))
        nt.out(principled(nt, c, rough, 0.0, bump(nt, wv, 0.6, 0.002), Sheen_Weight=sheen, Sheen_Roughness=0.4,
                          Sheen_Tint=(min(1, col[0] * 3 + 0.02), min(1, col[1] * 3 + 0.02), min(1, col[2] * 3 + 0.02), 1)))
    cloth('M_fabric_coat', C(0.012, 0.017, 0.030), 0.9, 380.0, 0.5)
    cloth('M_fabric_apron', C(0.10, 0.08, 0.05), 0.95, 300.0, 0.3, 1.2)
    cloth('M_fabric_trousers', C(0.010, 0.010, 0.013))
    cloth('M_shirt', C(0.035, 0.042, 0.060), 0.9, 300.0, 0.4, 1.2)
    cloth('M_skirt', C(0.050, 0.030, 0.060))
    cloth('M_hat', C(0.008, 0.007, 0.007), 0.85, 600.0, 0.7, 1.8)
    cloth('A_shawl', C(0.075, 0.030, 0.022), 0.95, 220.0, 0.6, 1.5)
    cloth('M_scarf', C(0.150, 0.016, 0.012), 0.9, 200.0, 0.5, 1.5)
    nt = mat_new('M_shoe')
    nt.out(principled(nt, C(0.012, 0.009, 0.007), 0.35, 0.0, Coat_Weight=0.4))
    nt = mat_new('M_skin')
    nt.out(principled(nt, C(0.38, 0.22, 0.15), 0.55, 0.0, Subsurface_Weight=0.2, Subsurface_Radius=(1.0, 0.35, 0.2),
                      Subsurface_Scale=0.02))
    nt = mat_new('M_hair')
    nt.out(principled(nt, C(0.030, 0.016, 0.008), 0.45, 0.0, Anisotropic=0.4))
    nt = mat_new('M_face')
    nt.out(principled(nt, C(0.01, 0.01, 0.01), 0.5))
    nt = mat_new('M_silhouette')
    nt.out(principled(nt, C(0.01, 0.01, 0.012), 0.8))

    # --- 지구의(바다·대륙·니스)
    nt = mat_new('M_globe')
    vec = texco(nt)
    cont = noise(nt, vec, 4.2, 6.0, 0.55, 0.9)
    lm = ramp(nt, cont, [(0.50, C(0, 0, 0)), (0.54, C(1, 1, 1))])
    c = mixc(nt, lm, C(0.007, 0.028, 0.040), C(0.11, 0.070, 0.026))
    sl = nt.n('ShaderNodeSeparateColor'); nt.t.links.new(lm, sl.inputs[0])
    nt.out(principled(nt, c, 0.35, 0.0, bump(nt, sl.outputs[0], 0.5, 0.004), Coat_Weight=0.4, Coat_Roughness=0.2))

    # --- 물
    nt = mat_new('M_water')
    nt.out(principled(nt, C(0.020, 0.036, 0.048), 0.02, 0.0, Coat_Weight=0.0, Specular_IOR_Level=0.8))
    nt = mat_new('M_lemonade')
    nt.out(principled(nt, C(0.55, 0.38, 0.06), 0.1, 0.0, Transmission_Weight=0.6))

    # --- 디오라마 받침 / 바위 / 바다
    nt = mat_new('M_stage')
    vec = texco(nt)
    nt.out(principled(nt, C(0.020, 0.012, 0.008), 0.55, 0.0, bump(nt, noise(nt, vec, 60.0, 4.0), 0.3, 0.003)))
    nt = mat_new('M_rock')
    vec = texco(nt)
    nt.out(principled(nt, C(0.018, 0.020, 0.022), 0.9, 0.0, bump(nt, noise(nt, vec, 1.6, 8.0, 0.6), 1.0, 0.4)))
    nt = mat_new('M_sea')
    vec = texco(nt)
    wave = M_(nt, 'ADD', noise(nt, mapping(nt, vec, scale=(1, 1, 1)), 0.25, 4.0), noise(nt, vec, 1.2, 3.0))
    nt.out(principled(nt, C(0.004, 0.016, 0.026), 0.06, 0.0, bump(nt, wave, 1.0, 0.25), Specular_IOR_Level=0.7))

    # --- 소품용
    nt = mat_new('A_pencil')
    nt.out(principled(nt, C(0.020, 0.120, 0.060), 0.35, 0.0, Coat_Weight=0.5))
    nt = mat_new('A_lampshade')   # 탁상등 갓: 속에서 빛이 비치는 무명천
    vec = texco(nt)
    em = nt.n('ShaderNodeEmission', Color=C(1.0, 0.60, 0.25), Strength=2.6)
    df = nt.n('ShaderNodeBsdfDiffuse', Color=C(0.45, 0.34, 0.20))
    mx = nt.n('ShaderNodeMixShader'); nt.put(mx.inputs[0], 0.55)
    nt.t.links.new(df.outputs[0], mx.inputs[1]); nt.t.links.new(em.outputs[0], mx.inputs[2])
    nt.out(mx)
    nt = mat_new('A_hangshade')   # 매달린 등 갓: 겉은 황동, 속은 흰 에나멜
    vec = texco(nt)
    geo = nt.n('ShaderNodeNewGeometry')
    br = nt.n('ShaderNodeBsdfPrincipled', Base_Color=C(0.50, 0.32, 0.11), Metallic=1.0, Roughness=0.28)
    inn = nt.n('ShaderNodeBsdfPrincipled', Base_Color=C(0.62, 0.55, 0.42), Roughness=0.45)
    mx = nt.n('ShaderNodeMixShader')
    nt.t.links.new(geo.outputs['Backfacing'], mx.inputs[0])
    nt.t.links.new(br.outputs[0], mx.inputs[1]); nt.t.links.new(inn.outputs[0], mx.inputs[2])
    nt.out(mx)
    nt = mat_new('A_rope')
    nt.out(principled(nt, C(0.35, 0.27, 0.16), 0.9))
    nt = mat_new('A_redstring')
    nt.out(principled(nt, C(0.30, 0.02, 0.015), 0.8))
    nt = mat_new('A_tag')
    nt.out(principled(nt, C(0.55, 0.42, 0.22), 0.85))
    nt = mat_new('A_haze')
    gen = nt.n('ShaderNodeTexCoord').outputs['Generated']
    gx, gy, gz = xyz(nt, gen)
    def edge(c):
        return M_(nt, 'SUBTRACT', 1.0, M_(nt, 'ABSOLUTE', M_(nt, 'SUBTRACT', M_(nt, 'MULTIPLY', c, 2.0), 1.0)), True)
    fall = M_(nt, 'MULTIPLY', M_(nt, 'MULTIPLY', edge(gx), edge(gy)), edge(gz))
    fall = M_(nt, 'POWER', fall, 0.6)
    v = nt.n('ShaderNodeVolumePrincipled', Color=C(0.78, 0.86, 1.0))
    HZ = M_(nt, 'MULTIPLY', fall, 0.02)
    HZ.node.name = 'HZMUL'
    nt.put(v.inputs['Density'], HZ)
    v.inputs['Anisotropy'].default_value = 0.45
    o = nt.t.nodes.new('ShaderNodeOutputMaterial')
    nt.t.links.new(v.outputs[0], o.inputs['Volume'])


def assign(o, matname):
    if o.type != 'MESH':
        return
    me = o.data
    if len(me.materials) == 0:
        me.materials.append(rb.M(matname))
    else:
        for i in range(len(me.materials)):
            me.materials[i] = rb.M(matname)


def reassign_by_roles():
    for o in bpy.data.objects:
        r = o.get('role')
        n = o.name
        if r == 'window_glass':
            assign(o, 'A_rainglass')
        elif r == 'case_glass':
            assign(o, 'A_caseglass')
        elif r == 'rug':
            assign(o, {'rug': 'A_rug_base', 'rug_border': 'A_rug_border', 'rug_inner': 'A_rug_in'}.get(n, 'A_rug_base'))
        elif n == 'lamp_shade':
            assign(o, 'A_lampshade')
        elif n == 'hanglamp_shade':
            assign(o, 'A_hangshade')
        elif r == 'lighthouse_lamp':
            assign(o, 'A_lantern')
        elif n == 'lighthouse_tower':
            assign(o, 'A_tower')
        elif r == 'hanging_lamp' and n == 'hanglamp_cord':
            assign(o, 'A_rope')


# ====================================================================== 소품
def flat_rot(th, yaw=0.0):
    return (Matrix.Rotation(-th, 4, 'Y') @ Matrix.Rotation(yaw, 4, 'Z')).to_euler()


def dress():
    rnd = random.Random(21)
    th = math.radians(rb.DRAFT_DEG)
    t = Vector((math.cos(th), 0, math.sin(th)))
    n = Vector((-math.sin(th), 0, math.cos(th)))
    p0 = Vector((rb.DRAFT_LOW_X, rb.CASE_C[1], rb.DRAFT_LOW_Z))

    def bp(u, v, h=0.0):
        return p0 + t * u + Vector((0, v, 0)) + n * h

    # 평행자(나무+황동 가장자리)
    rb.box('A_ruler', (0.045, 0.62, 0.006), bp(0.36, 0.06, 0.012), 'M_wood_light', 'prop', rot=flat_rot(th, 0.05))
    rb.box('A_ruler_edge', (0.004, 0.62, 0.007), bp(0.337, 0.06, 0.0125), 'M_brass', 'prop', rot=flat_rot(th, 0.05),
           bevel=False)
    # 연필
    for i, (u, v, a) in enumerate(((0.80, -0.22, 0.6), (0.84, -0.17, 0.3), (0.30, -0.28, 1.4))):
        d = Vector((math.cos(a), math.sin(a), 0))
        d3 = t * d.x + Vector((0, d.y, 0))
        c = bp(u, v, 0.007)
        rb.beam('A_pencil%d' % i, c - d3 * 0.08, c + d3 * 0.08, 0.0035, 'A_pencil', 'prop', seg=6)
        rb.beam('A_pencil_tip%d' % i, c + d3 * 0.08, c + d3 * 0.095, 0.0035, 'M_wood_light', 'prop', r2=0.0007, seg=6)
    # 놋쇠 돋보기(종이 위에 눕혀 놓음)
    c = bp(0.62, -0.20, 0.009)
    rb.torus('A_lens_ring', 0.05, 0.0035, c, 'M_brass', 'prop', rot=flat_rot(th), ns=40, nm=8)
    rb.cyl('A_lens_glass', 0.048, 0.002, c, 'M_glass', 'prop', rot=flat_rot(th), seg=32)
    hd = bp(0.62 + 0.05, -0.20 - 0.07, 0.009)
    rb.beam('A_lens_handle', c + (hd - c) * 1.0, c + (hd - c) * 3.3, 0.009, 'M_wood_dark', 'prop', seg=8)
    # 낱장 종이 두 장(살짝 틀어진)
    rb.box('A_sheet1', (0.30, 0.21, 0.002), bp(0.30, 0.50, 0.005), 'M_paper', 'prop', rot=flat_rot(th, 0.22), bevel=False)
    rb.box('A_sheet2', (0.26, 0.19, 0.002), bp(0.40, 0.49, 0.008), 'M_paper', 'prop', rot=flat_rot(th, -0.17), bevel=False)
    # 회중시계(멈춘 시각) - 낮은 모서리 쪽 턱에
    c = bp(0.07, 0.33, 0.012)
    rb.cyl('A_watch', 0.03, 0.012, c, 'M_brass', 'prop', rot=flat_rot(th), seg=32)
    rb.cyl('A_watch_face', 0.026, 0.0015, c + n * 0.0065, 'M_paper', 'prop', rot=flat_rot(th), seg=32)
    rb.torus('A_watch_bow', 0.010, 0.0022, c + t * 0.04, 'M_brass', 'prop', rot=flat_rot(th) , ns=16, nm=6)
    # 진열함 위: 증거 꼬리표(끈 달린 종이표) 둘
    cx, cy = rb.CASE_C
    for k, (dx, dy, yaw) in enumerate(((0.22, -0.52, 0.35), (-0.20, 0.50, -0.4))):
        z = rb.CASE_TOP + 0.003
        rb.box('A_tag%d' % k, (0.045, 0.075, 0.0015), (cx + dx, cy + dy, z + 0.001), 'A_tag', 'prop', rot=(0, 0, yaw))
        rb.cyl('A_tag_eye%d' % k, 0.004, 0.003, (cx + dx, cy + dy + 0.03, z + 0.002), 'M_brass', 'prop', seg=10)
        rb.beam('A_tag_str%d' % k, (cx + dx, cy + dy + 0.03, z + 0.002), (cx + dx + 0.06, cy + dy + 0.10, z + 0.002),
                0.0012, 'A_redstring', 'prop', seg=4)
    # 창가 단 위 책더미와 찻잔
    z0 = rb.STEP2_H
    for i, (w, l, h, yaw, mat) in enumerate(((0.26, 0.19, 0.045, 0.1, 'M_book_a'), (0.24, 0.18, 0.035, -0.15, 'M_book_b'),
                                             (0.22, 0.16, 0.04, 0.2, 'M_book_c'))):
        zz = z0 + sum((0.045, 0.035, 0.04)[:i]) + h / 2
        rb.box('A_stackbook%d' % i, (w, l, h), (1.55, 5.45, zz), mat, 'prop', rot=(0, 0, yaw))
    rb.cyl('A_cup', 0.04, 0.06, (1.55, 5.45, z0 + 0.12 + 0.03 + 0.001), 'M_wainscot', 'prop', seg=20, r2=0.033)
    rb.cyl('A_cup_tea', 0.034, 0.002, (1.55, 5.45, z0 + 0.12 + 0.055), 'M_lemonade', 'prop', seg=20)
    rb.cyl('A_shade_cap', 0.07, 0.008, (2.05, 3.20, 2.268), 'M_brass', 'prop', seg=24, r2=0.05)
    # 문 옆 바닥: 마른 우산에서 떨어진 물(웅덩이 한 점 더)
    rb.cyl('A_puddle_c', 0.09, 0.003, (1.55, 0.55, 0.0075), 'M_water', 'puddle', scale=(1.0, 0.7, 1.0), seg=24)


def finish_figures():
    # 마야는 창(망원경)을 향해 돌려 세운다 - 정면 얼굴이 보이지 않게
    maya = bpy.data.objects['FIG_maya']
    sx, sy = maya.location.x, maya.location.y
    dx, dy = 3.9 - sx, 6.2 - sy
    maya.rotation_euler = (0, 0, math.atan2(-dx, dy))
    det = bpy.data.objects['FIG_detective']
    sx, sy = det.location.x, det.location.y
    dx, dy = 2.55 - sx, 3.4 - sy
    det.rotation_euler = (0, 0, math.atan2(-dx, dy))
    h = 1.65 / 5.6
    sh = rb.sph('A_shawl', 0.5, (0, 0.0, 1.65 - 1.25 * h), 'A_shawl', 'figure_maya', scale=(0.52 * h / 0.5 * 0.5 * 2, 0.30 * h / 0.5 * 0.5 * 2, 0.30 * h / 0.5 * 0.5 * 2), seg=24,
                parent=maya)
    sh['figure'] = 'maya'
    rnd_parts = {'coat_chest', 'blouse', 'scarf_tail', 'shoe_l', 'shoe_r', 'apron_bib'}
    for o in bpy.data.objects:
        if o.get('figure') and o.get('part') in rnd_parts:
            for p in o.data.polygons:
                p.use_smooth = True
            m = o.modifiers.new('Sub', 'SUBSURF')
            m.levels = 2
            m.render_levels = 2


# ====================================================================== 조명
def add_light(name, kind, loc, color, energy, target=None, size=0.1, size_y=None, cam_vis=False, shadow=True,
              spot=None, rad=None):
    ld = bpy.data.lights.new(name, kind)
    ld.color = color
    ld.energy = energy
    if kind == 'AREA':
        ld.shape = 'RECTANGLE' if size_y else 'SQUARE'
        ld.size = size
        if size_y:
            ld.size_y = size_y
    if kind in ('POINT', 'SPOT') and rad is not None:
        ld.shadow_soft_size = rad
    if kind == 'SPOT' and spot:
        ld.spot_size = math.radians(spot[0])
        ld.spot_blend = spot[1]
    ld.use_shadow = shadow
    o = bpy.data.objects.new(name, ld)
    rb.COLL.objects.link(o)
    o.location = loc
    if target is not None:
        rb.aim(o, target)
    o.visible_camera = cam_vis
    return o


def lights(view):
    A = rb.KEY['anchors']
    # 1) 천장 매달린 등 - 이 방의 주인공. 진열함과 제도대 위에 따뜻한 웅덩이
    add_light('Lhang', 'POINT', (2.05, 3.20, 2.125), (1.0, 0.66, 0.34), 720, rad=0.03, cam_vis=True)
    # 2) 탁상등 - 서랍장 위 작은 웅덩이
    add_light('Ldesk', 'POINT', (0.30, 3.30, 1.36), (1.0, 0.62, 0.30), 26, rad=0.025, cam_vis=True)
    # 3) 창: 멀리 있는 작은 면광 = 선명한 창틀·빗줄기 그림자가 방바닥에 눕는다
    add_light('Lwin', 'SPOT', (-3.5, 8.6, 2.9), (0.50, 0.68, 1.0), 30000, target=(2.4, 5.9, 1.8), spot=(30, 0.15), rad=0.09)
    # 창 보조: 넓고 부드러운 하늘빛(선명한 그림자 없이 바닥을 푸르게 채움)
    add_light('Lwin_soft', 'SPOT', (2.4, 8.0, 4.9), (0.45, 0.62, 1.0), 1800, target=(2.4, 5.9, 1.9), spot=(44, 0.3), rad=0.9)
    # 4) 복도 새는 빛(따뜻하게)
    add_light('Ldoor', 'AREA', (0.9, -0.9, 1.9), (1.0, 0.72, 0.42), 90, target=(1.2, 2.0, 0.8), size=0.8, size_y=1.5)
    add_light('Lcorr', 'POINT', (0.9, -0.55, 2.3), (1.0, 0.68, 0.38), 12, rad=0.05)
    # 5) 아주 약한 푸른 채움(최암부가 #12 밑으로 가라앉지 않게)
    add_light('Lfill', 'AREA', (2.2, 2.9, 2.93), (0.40, 0.55, 0.85), 22 if view == 'fp' else 60, target=(2.2, 2.9, 0.0),
              size=3.6, size_y=4.8)
    add_light('Lbounce', 'AREA', (2.2, 3.0, 2.1), (0.9, 0.75, 0.65), 38, target=(2.2, 3.0, 3.0), size=3.6, size_y=4.6)
    if view == 'fp':
        add_light('Lfill2', 'AREA', (0.75, 0.0, 1.9), (0.8, 0.85, 1.0), 14, target=(2.5, 4.0, 1.0), size=1.5, size_y=2.0)
    else:
        add_light('Lfront', 'AREA', (2.0, -9.0, 3.2), (1.0, 0.82, 0.62), 230, target=(2.2, 2.0, 0.9), size=4.0, size_y=3.0)



def world(view):
    sc = bpy.context.scene
    w = sc.world
    nt = w.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nrm = nt.nodes.new('ShaderNodeVectorMath'); nrm.operation = 'NORMALIZE'
    nt.links.new(tc.outputs['Window'], nrm.inputs[0]) if False else None
    cam_dir = nt.nodes.new('ShaderNodeNewGeometry')
    s2 = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(cam_dir.outputs['Incoming'], s2.inputs[0])   # 카메라 -> 점 방향의 반대
    neg = nt.nodes.new('ShaderNodeMath'); neg.operation = 'MULTIPLY'; neg.inputs[1].default_value = -1.0
    nt.links.new(s2.outputs[2], neg.inputs[0])
    rmp = nt.nodes.new('ShaderNodeValToRGB')
    rmp.color_ramp.elements[0].position = 0.0
    rmp.color_ramp.elements[0].color = (0.11, 0.19, 0.21, 1)    # 수평선 근처: 청록 안개
    rmp.color_ramp.elements[1].position = 0.55
    rmp.color_ramp.elements[1].color = (0.006, 0.011, 0.020, 1)
    mid = rmp.color_ramp.elements.new(0.16)
    mid.color = (0.040, 0.070, 0.090, 1)
    if view == 'tp':
        # 무대 시점 배경: 화면 위쪽이 청록 안개, 아래로 갈수록 검정에 가까운 남색
        sepw = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Window'], sepw.inputs[0])
        inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
        nt.links.new(sepw.outputs[1], inv.inputs[1])
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 0.8
        nt.links.new(inv.outputs[0], mul.inputs[0])
        rmp.color_ramp.elements[0].color = (0.050, 0.092, 0.105, 1)
        mid.color = (0.020, 0.036, 0.048, 1)
        rmp.color_ramp.elements[1].color = (0.004, 0.007, 0.012, 1)
        nt.links.new(mul.outputs[0], rmp.inputs['Fac'])
    else:
        nt.links.new(neg.outputs[0], rmp.inputs['Fac'])
    # 구름 얼룩
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 2.4; nz.inputs['Detail'].default_value = 6
    nt.links.new(cam_dir.outputs['Incoming'], nz.inputs['Vector'])
    mulc = nt.nodes.new('ShaderNodeMath'); mulc.operation = 'MULTIPLY'
    mulc.inputs[1].default_value = 1.0
    ncl = nt.nodes.new('ShaderNodeValToRGB')
    ncl.color_ramp.elements[0].position = 0.35; ncl.color_ramp.elements[0].color = (0.5, 0.5, 0.5, 1)
    ncl.color_ramp.elements[1].position = 0.7; ncl.color_ramp.elements[1].color = (1.6, 1.6, 1.6, 1)
    nt.links.new(nz.outputs['Fac'], ncl.inputs['Fac'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
    mx.inputs[0].default_value = 1.0
    nt.links.new(rmp.outputs['Color'], mx.inputs[6]); nt.links.new(ncl.outputs['Color'], mx.inputs[7])
    bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = 1.0
    nt.links.new(mx.outputs[2], bg.inputs['Color'])
    o = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(bg.outputs[0], o.inputs[0])


def haze(amount):
    if amount <= 0:
        return
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(3.0, 4.9, 1.4))
    o = bpy.context.active_object
    o.name = 'A_haze'
    o.scale = (2.8, 2.0, 2.8)
    o.data.materials.append(rb.M('A_haze'))
    rb.M('A_haze').node_tree.nodes['HZMUL'].inputs[1].default_value = 0.06 * amount
    o.visible_shadow = False
    rb.COLL.objects.link(o)
    bpy.context.scene.collection.objects.unlink(o)
    o['role'] = 'haze'


# ====================================================================== 합성(블룸·비네트·암부 들어올림)
def compositor(view):
    sc = bpy.context.scene
    sc.use_nodes = True
    nt = sc.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new('CompositorNodeRLayers')
    gl = nt.nodes.new('CompositorNodeGlare')
    gl.glare_type = 'FOG_GLOW'
    gl.quality = 'HIGH'
    gl.threshold = 1.2
    gl.size = 8
    gl.mix = -0.72
    # 암부 들어올림(lift) + 약간 푸른 그림자
    cb = nt.nodes.new('CompositorNodeColorBalance')
    cb.correction_method = 'LIFT_GAMMA_GAIN'
    cb.lift = (0.985, 0.995, 1.03)
    cb.gamma = (1.0, 1.0, 1.0)
    cb.gain = (1.0, 1.0, 1.0)
    # 비네트
    el = nt.nodes.new('CompositorNodeEllipseMask')
    el.width, el.height, el.x, el.y = 1.05, 0.95, 0.5, 0.5
    bl = nt.nodes.new('CompositorNodeBlur')
    bl.size_x = bl.size_y = 220
    bl.use_relative = False
    mv = nt.nodes.new('CompositorNodeMixRGB')
    mv.blend_type = 'MULTIPLY'
    mv.inputs[0].default_value = 0.45
    mv.use_clamp = False
    mv2 = nt.nodes.new('CompositorNodeMixRGB')
    mv2.blend_type = 'MIX'
    mv2.inputs[2].default_value = (0.0, 0.0, 0.0, 1.0)
    co = nt.nodes.new('CompositorNodeComposite')
    lk = nt.links.new
    lk(rl.outputs['Image'], gl.inputs['Image'])
    lk(gl.outputs['Image'], cb.inputs['Image'])
    lk(el.outputs['Mask'], bl.inputs['Image'])
    # vignette: image * (mask blurred) mixed
    mm = nt.nodes.new('CompositorNodeMixRGB'); mm.blend_type = 'MULTIPLY'; mm.inputs[0].default_value = 1.0
    gm = nt.nodes.new('CompositorNodeMath'); gm.operation = 'MULTIPLY_ADD'
    gm.inputs[1].default_value = 0.20; gm.inputs[2].default_value = 0.80
    lk(bl.outputs['Image'], gm.inputs[0])
    gc = nt.nodes.new('CompositorNodeCombineColor')
    lk(gm.outputs[0], gc.inputs['Red']); lk(gm.outputs[0], gc.inputs['Green']); lk(gm.outputs[0], gc.inputs['Blue'])
    gc.inputs['Alpha'].default_value = 1.0
    lk(cb.outputs['Image'], mm.inputs[1])
    lk(gc.outputs['Image'], mm.inputs[2])
    bias = nt.nodes.new('CompositorNodeMixRGB'); bias.blend_type = 'ADD'; bias.inputs[0].default_value = 1.0
    bias.inputs[2].default_value = (0.0062, 0.0078, 0.0112, 1.0) if view == 'fp' else (0.0075, 0.0092, 0.0125, 1.0)
    lk(mm.outputs['Image'], bias.inputs[1])
    lk(bias.outputs['Image'], co.inputs['Image'])


# ====================================================================== 메인
def main():
    a = parse()
    view = a['view']
    rb.build(bevel=0.004, faces=False)
    build_materials()
    reassign_by_roles()
    finish_figures()
    dress()
    sc = bpy.context.scene
    world(view)
    lights(view)
    haze(a['haze'])
    for nm in [x for x in a['off'].split(',') if x]:
        if nm.startswith('role:'):
            for o in bpy.data.objects:
                if o.get('role') == nm[5:]:
                    o.hide_render = True
            continue
        o = bpy.data.objects.get(nm)
        if o: o.hide_render = True
    rb.setup_cycles(a['samples'], int(900 * a['scale']), int(1600 * a['scale']), 'CPU' if a['cpu'] else 'CUDA')
    sc.view_settings.view_transform = 'Filmic'
    for look in ('Medium High Contrast', 'Filmic - Medium High Contrast'):
        try:
            sc.view_settings.look = look
            break
        except TypeError:
            pass
    sc.view_settings.exposure = 0.0 if view == 'fp' else 0.0
    cyc = sc.cycles
    cyc.max_bounces = 8
    cyc.glossy_bounces = 6
    cyc.transmission_bounces = 8
    cyc.transparent_max_bounces = 16
    cyc.volume_bounces = 1
    cyc.caustics_reflective = False
    cyc.caustics_refractive = False
    cyc.sample_clamp_indirect = 4.0
    cyc.volume_step_rate = 2.0
    cyc.volume_max_steps = 128
    cyc.use_adaptive_sampling = True
    cyc.adaptive_threshold = 0.008
    rb.hide_for_view(view)
    if view == 'tp':
        for o in bpy.data.objects:
            if o.get('role') in ('sea', 'cliff', 'lighthouse', 'lighthouse_lamp'):
                o.hide_render = True
            if o.get('role') in ('ceiling', 'ceiling_beam'):      # 천장은 안 보이지만 그림자는 드리운다
                o.hide_render = False
                o.visible_camera = False
                o.visible_glossy = False
    if view == 'tp':
        rb.TP['target'] = (2.0, 2.45, 1.05)
    cam = rb.set_camera(view)
    if view == 'fp':
        rb.aim(cam, (2.86, 4.58, 1.45))
    d = cam.data
    d.dof.use_dof = True
    d.dof.aperture_fstop = 2.8
    if view == 'fp':
        d.dof.focus_distance = (Vector((2.75, 3.3, 1.15)) - cam.location).length
    else:
        d.dof.focus_distance = (Vector((2.2, 1.6, 0.9)) - cam.location).length
    compositor(view)
    if a['save']:
        bpy.ops.wm.save_as_mainfile(filepath=a['save'])
    if a['out']:
        rb.render_to(os.path.abspath(a['out']))


main()
