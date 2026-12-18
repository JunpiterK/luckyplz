# -*- coding: utf-8 -*-
"""
style_C_model.py - 지도실 룩 시안 C. 사건 모형 (손으로 만든 사건 현장 미니어처)

    blender -b -P style_C_model.py -- --view fp|tp --out <abs.png> [--samples 256] [--scale 1.0] [--cpu] [--save x.blend]

room_base.py 를 수정하지 않고 build() 뒤에 재질 교체 + 조명 + 세트 장식 + 합성을 얹는다.
재질은 전부 절차식(오브젝트 좌표) - UV 불필요. 인물·장면 구조는 room_base 그대로.
"""
import sys, os, math, random
sys.path.insert(0, r"C:/code/python/luckyplz/scripts/mystery/lookdev")
import bpy, bmesh
from mathutils import Vector, Matrix, Euler
import room_base as rb

# ------------------------------------------------------------------ 팔레트 (sRGB hex)
P = dict(bg='15191C', green='23403A', brown='6B4428', brass='C59A45', lamp='FFC56B',
         moon='6F93C4', cream='E4D3AE', red='C8452F')


def hx(h, k=1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    c = [(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) * k for x in c]
    return (c[0], c[1], c[2], 1.0)


# ------------------------------------------------------------------ 노드 도우미
class NB:
    def __init__(self, mat):
        mat.use_nodes = True
        self.nt = mat.node_tree
        self.nt.nodes.clear()
        self.n = self.nt.nodes
        self.l = self.nt.links
        self.out = self.n.new('ShaderNodeOutputMaterial')

    def node(self, t, **kw):
        nd = self.n.new(t)
        for k, v in kw.items():
            setattr(nd, k, v)
        return nd

    def link(self, a, b):
        self.l.new(a, b)

    def val(self, sock, v):
        sock.default_value = v

    def coord(self, scale=(1, 1, 1), space='Object', rand=True, loc=(0, 0, 0)):
        tc = self.node('ShaderNodeTexCoord')
        mp = self.node('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = scale
        mp.inputs['Location'].default_value = loc
        self.link(tc.outputs[space], mp.inputs['Vector'])
        if rand:
            oi = self.node('ShaderNodeObjectInfo')
            cm = self.node('ShaderNodeCombineXYZ')
            for i, m in enumerate((37.0, 53.0, 29.0)):
                mm = self.node('ShaderNodeMath', operation='MULTIPLY')
                mm.inputs[1].default_value = m
                self.link(oi.outputs['Random'], mm.inputs[0])
                self.link(mm.outputs[0], cm.inputs[i])
            self.link(cm.outputs[0], mp.inputs['Location'])
        return mp.outputs[0]

    def noise(self, vec, scale, detail=3.0, rough=0.5, distortion=0.0):
        nz = self.node('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = detail
        nz.inputs['Roughness'].default_value = rough
        nz.inputs['Distortion'].default_value = distortion
        self.link(vec, nz.inputs['Vector'])
        return nz.outputs['Fac']

    def ramp(self, fac, stops, interp='LINEAR'):
        r = self.node('ShaderNodeValToRGB')
        r.color_ramp.interpolation = interp
        el = r.color_ramp.elements
        while len(el) < len(stops):
            el.new(0.5)
        for e, (p, c) in zip(el, stops):
            e.position = p
            e.color = c
        self.link(fac, r.inputs['Fac'])
        return r.outputs['Color']

    def math(self, op, a, b=None, clamp=False):
        m = self.node('ShaderNodeMath', operation=op)
        m.use_clamp = clamp
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                m.inputs[i].default_value = x
            else:
                self.link(x, m.inputs[i])
        return m.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        m = self.node('ShaderNodeMixRGB', blend_type=blend)
        if isinstance(fac, (int, float)):
            m.inputs['Fac'].default_value = fac
        else:
            self.link(fac, m.inputs['Fac'])
        for nm, x in (('Color1', a), ('Color2', b)):
            if isinstance(x, tuple):
                m.inputs[nm].default_value = x
            else:
                self.link(x, m.inputs[nm])
        return m.outputs[0]

    def bump(self, height, strength=0.3, dist=0.01, normal=None):
        b = self.node('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        b.inputs['Distance'].default_value = dist
        self.link(height, b.inputs['Height'])
        if normal is not None:
            self.link(normal, b.inputs['Normal'])
        return b.outputs['Normal']

    def bevel(self, radius=0.004):
        bv = self.node('ShaderNodeBevel')
        bv.samples = 4
        bv.inputs['Radius'].default_value = radius
        return bv.outputs['Normal']

    def principled(self, color, rough=0.5, metal=0.0, coat=0.0, coat_rough=0.1, normal=None, sheen=0.0,
                   emit=None, emit_k=0.0, bevel=0.004, spec=0.5):
        p = self.node('ShaderNodeBsdfPrincipled')
        if isinstance(color, tuple):
            p.inputs['Base Color'].default_value = color
        else:
            self.link(color, p.inputs['Base Color'])
        p.inputs['Roughness'].default_value = rough
        p.inputs['Metallic'].default_value = metal
        p.inputs['Coat Weight'].default_value = coat
        p.inputs['Coat Roughness'].default_value = coat_rough
        p.inputs['Sheen Weight'].default_value = sheen
        p.inputs['Specular IOR Level'].default_value = spec
        if emit is not None:
            p.inputs['Emission Color'].default_value = emit
            p.inputs['Emission Strength'].default_value = emit_k
        nrm = normal
        if bevel and nrm is None:
            nrm = self.bevel(bevel)
        elif bevel and nrm is not None:
            pass
        if nrm is not None:
            self.link(nrm, p.inputs['Normal'])
            if coat > 0:
                self.link(nrm, p.inputs['Coat Normal'])
        self.link(p.outputs['BSDF'], self.out.inputs['Surface'])
        return p


def clear_mat(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if 'placeholder' in m.keys():
        del m['placeholder']
    return m


# ------------------------------------------------------------------ 재질 정의
def brush_color(nb, base, amt=0.10, scale=22.0, blotch=0.06, vec=None):
    """칠한 면: 붓결(길쭉한 노이즈) + 얼룩. base 는 hex 문자열 또는 linear tuple."""
    base = hx(base) if isinstance(base, str) else base
    vec = vec or nb.coord((1, 1, 1))
    # 붓결: 한 축으로 눌린 노이즈
    st = nb.node('ShaderNodeMapping')
    st.inputs['Scale'].default_value = (scale * 0.25, scale, scale)
    nb.link(vec, st.inputs['Vector'])
    f1 = nb.noise(st.outputs[0], 1.0, 4.0, 0.6)
    f2 = nb.noise(vec, 3.0, 2.0, 0.5)
    k1 = nb.math('MULTIPLY', nb.math('SUBTRACT', f1, 0.5), amt * 2.0)
    k2 = nb.math('MULTIPLY', nb.math('SUBTRACT', f2, 0.5), blotch * 2.0)
    k = nb.math('ADD', nb.math('ADD', k1, k2), 1.0)
    return nb.mix(1.0, base, (1, 1, 1, 1), 'MULTIPLY') if False else nb.mix(
        1.0, base, nb.ramp(k, [(0.0, (0, 0, 0, 1)), (1.0, (1, 1, 1, 1))]), 'MULTIPLY'), f1


def mat_paint(name, hexc, rough=0.62, coat=0.0, amt=0.10, scale=22.0, blotch=0.07, bump=0.25, sheen=0.0):
    m = clear_mat(name)
    nb = NB(m)
    col, f1 = brush_color(nb, hexc, amt, scale, blotch)
    nrm = nb.bump(f1, bump, 0.004, nb.bevel(0.004))
    p = nb.principled(col, rough, 0.0, coat, 0.15, normal=nrm, sheen=sheen)
    return m


def mat_felt(name, hexc, rough=1.0, fibre=0.9, amt=0.12, sheen=0.6):
    m = clear_mat(name)
    nb = NB(m)
    vec = nb.coord((1, 1, 1))
    fib = nb.noise(vec, 380.0, 2.0, 0.7)
    mid = nb.noise(vec, 14.0, 3.0, 0.5)
    k = nb.math('ADD', nb.math('MULTIPLY', nb.math('SUBTRACT', fib, 0.5), amt),
                nb.math('MULTIPLY', nb.math('SUBTRACT', mid, 0.5), amt * 0.8))
    k = nb.math('ADD', k, 1.0)
    col = nb.mix(1.0, hx(hexc), nb.ramp(k, [(0.0, (0, 0, 0, 1)), (1.0, (1, 1, 1, 1))]), 'MULTIPLY')
    nrm = nb.bump(fib, fibre, 0.004, nb.bevel(0.004))
    nb.principled(col, rough, 0.0, 0.0, normal=nrm, sheen=sheen)
    return m


WOOD_PAL = {
    'dark': [(0.0, hx('2A180C')), (0.35, hx('4E2F19')), (0.7, hx('6B4428')), (1.0, hx('3A2212'))],
    'light': [(0.0, hx('7A5330')), (0.4, hx('A47647')), (0.75, hx('C49A62')), (1.0, hx('6E4A2A'))],
}


def mat_wood(name, kind, long_ax, wide_ax, rough=0.5, coat=0.75, freq=11.0, grain_amt=1.0):
    """칠한 나무. 결을 3배쯤 과장(굵은 줄 + 큰 일그러짐). long_ax/wide_ax: 'X','Y','Z'."""
    m = clear_mat(name)
    nb = NB(m)
    idx = {'X': 0, 'Y': 1, 'Z': 2}
    sc = [freq * 1.0, freq * 1.0, freq * 1.0]
    sc[idx[long_ax]] = 0.5
    vec = nb.coord(tuple(sc))
    wv = nb.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction=wide_ax if wide_ax in 'XYZ' else 'X',
                 wave_profile='SAW')
    wv.inputs['Scale'].default_value = 1.0
    wv.inputs['Distortion'].default_value = 9.0
    wv.inputs['Detail'].default_value = 3.0
    wv.inputs['Detail Scale'].default_value = 1.8
    wv.inputs['Detail Roughness'].default_value = 0.6
    nb.link(vec, wv.inputs['Vector'])
    fine = nb.noise(nb.coord(tuple(s * 6 for s in sc)), 1.0, 2.0, 0.5)
    g = nb.math('ADD', nb.math('MULTIPLY', wv.outputs['Fac'], 0.85), nb.math('MULTIPLY', fine, 0.15))
    g = nb.math('POWER', g, 1.0 + 0.0 * grain_amt)
    col = nb.ramp(g, WOOD_PAL[kind])
    # 칠 얼룩
    paint = nb.noise(nb.coord((2, 2, 2)), 5.0, 2.0, 0.5)
    col = nb.mix(1.0, col, nb.ramp(nb.math('ADD', nb.math('MULTIPLY', paint, 0.3), 0.85),
                                   [(0, (0, 0, 0, 1)), (1, (1, 1, 1, 1))]), 'MULTIPLY')
    nrm = nb.bump(g, 0.18, 0.003, nb.bevel(0.005))
    nb.principled(col, rough, 0.0, coat, 0.08, normal=nrm)
    return m


def mat_floor(name='M_floor'):
    m = clear_mat(name)
    nb = NB(m)
    tc = nb.node('ShaderNodeTexCoord')
    sep = nb.node('ShaderNodeSeparateXYZ')
    nb.link(tc.outputs['Object'], sep.inputs[0])
    pw = rb.RW / 30
    idx = nb.math('FLOOR', nb.math('DIVIDE', sep.outputs[0], pw))
    wn = nb.node('ShaderNodeTexWhiteNoise', noise_dimensions='1D')
    nb.link(idx, wn.inputs['W'])
    rnd = wn.outputs['Value']
    # 판자마다 색 높낮이
    base = nb.ramp(rnd, [(0.0, hx('3E2413')), (0.5, hx('6B4428')), (1.0, hx('8A5C34'))])
    # 결: 판자 길이(y)로 길게
    vec = nb.coord((16, 0.35, 16), rand=False, loc=(0, 0, 0))
    wv = nb.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X', wave_profile='SAW')
    wv.inputs['Scale'].default_value = 1.0
    wv.inputs['Distortion'].default_value = 8.0
    wv.inputs['Detail'].default_value = 3.0
    wv.inputs['Detail Scale'].default_value = 2.0
    wv.inputs['Detail Roughness'].default_value = 0.6
    nb.link(vec, wv.inputs['Vector'])
    gm = nb.math('ADD', nb.math('MULTIPLY', wv.outputs['Fac'], 0.6), 0.55)
    col = nb.mix(1.0, base, nb.ramp(gm, [(0, (0.55, 0.55, 0.55, 1)), (1, (1.0, 1.0, 1.0, 1))]), 'MULTIPLY')
    # 판자 이음 어둡게(판자 경계 근처)
    fr = nb.math('FRACT', nb.math('DIVIDE', sep.outputs[0], pw))
    edge = nb.math('LESS_THAN', nb.math('ABSOLUTE', nb.math('SUBTRACT', fr, 0.5)), 0.46)
    col = nb.mix(nb.math('SUBTRACT', 1.0, edge), col, (0.01, 0.006, 0.003, 1), 'MIX')
    nrm = nb.bump(gm, 0.2, 0.003, nb.bevel(0.003))
    nb.principled(col, 0.42, 0.0, 0.55, 0.12, normal=nrm)
    return m


def mat_glass(name, rain):
    """유리. 그림자 광선엔 투명(창빛이 방에 들어온다). rain=True 면 빗줄기·물방울."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if 'placeholder' in m.keys():
        del m['placeholder']
    nb = NB(m)
    vec = nb.coord((1, 1, 1), rand=False)
    # 빗줄기: 세로로 늘인 노이즈
    st = nb.node('ShaderNodeMapping')
    st.inputs['Scale'].default_value = (70.0, 70.0, 5.0)
    nb.link(vec, st.inputs['Vector'])
    streak = nb.noise(st.outputs[0], 1.0, 2.0, 0.5)
    sk = nb.ramp(streak, [(0.45, (0, 0, 0, 1)), (0.6, (1, 1, 1, 1))])
    vr = nb.node('ShaderNodeTexVoronoi', feature='F1')
    vr.inputs['Scale'].default_value = 90.0
    nb.link(vec, vr.inputs['Vector'])
    drops = nb.ramp(vr.outputs['Distance'], [(0.0, (1, 1, 1, 1)), (0.22, (0, 0, 0, 1))])
    h = nb.math('MAXIMUM', sk, drops)
    nrm = nb.bump(h, 0.3 if rain else 0.0, 0.004)
    gl = nb.node('ShaderNodeBsdfGlass')
    gl.inputs['Color'].default_value = hx('DDE8F2')
    gl.inputs['Roughness'].default_value = 0.03
    gl.inputs['IOR'].default_value = 1.45
    nb.link(nrm, gl.inputs['Normal'])
    tr = nb.node('ShaderNodeBsdfTransparent')
    lp = nb.node('ShaderNodeLightPath')
    mx = nb.node('ShaderNodeMixShader')
    nb.link(lp.outputs['Is Shadow Ray'], mx.inputs['Fac'])
    nb.link(gl.outputs['BSDF'], mx.inputs[1])
    nb.link(tr.outputs['BSDF'], mx.inputs[2])
    nb.link(mx.outputs['Shader'], nb.out.inputs['Surface'])
    return m


def mat_emit(name, hexc, k):
    m = clear_mat(name)
    nb = NB(m)
    e = nb.node('ShaderNodeEmission')
    e.inputs['Color'].default_value = hx(hexc)
    e.inputs['Strength'].default_value = k
    nb.link(e.outputs['Emission'], nb.out.inputs['Surface'])
    return m


def mat_brass(name='M_brass'):
    m = clear_mat(name)
    nb = NB(m)
    vec = nb.coord((1, 1, 1))
    f = nb.noise(vec, 60.0, 3.0, 0.6)
    col = nb.mix(1.0, hx(P['brass']), nb.ramp(nb.math('ADD', nb.math('MULTIPLY', f, 0.35), 0.7),
                                              [(0, (0, 0, 0, 1)), (1, (1, 1, 1, 1))]), 'MULTIPLY')
    nrm = nb.bump(f, 0.2, 0.002, nb.bevel(0.003))
    nb.principled(col, 0.32, 1.0, 0.0, normal=nrm)
    return m


def mat_metal_dark(name='M_metal_dark'):
    m = clear_mat(name)
    nb = NB(m)
    nb.principled(hx('26292C'), 0.38, 0.9, 0.0)
    return m


def mat_paper(name='M_paper', hexc=None, rough=0.9):
    m = clear_mat(name)
    nb = NB(m)
    vec = nb.coord((1, 1, 1))
    f = nb.noise(vec, 140.0, 4.0, 0.6)
    b = nb.noise(vec, 3.0, 2.0, 0.5)
    k = nb.math('ADD', nb.math('ADD', nb.math('MULTIPLY', f, 0.12), nb.math('MULTIPLY', b, 0.16)), 0.86)
    col = nb.mix(1.0, hx(hexc or P['cream']), nb.ramp(k, [(0, (0, 0, 0, 1)), (1, (1, 1, 1, 1))]), 'MULTIPLY')
    nrm = nb.bump(f, 0.3, 0.002, nb.bevel(0.002))
    nb.principled(col, rough, 0.0, 0.0, normal=nrm)
    return m


def mat_ink(name='M_ink'):
    m = clear_mat(name)
    nb = NB(m)
    nb.principled(hx('0C0E10'), 0.3, 0.0, 0.0, bevel=0)
    return m


def mat_water(name='M_water'):
    m = clear_mat(name)
    nb = NB(m)
    p = nb.principled(hx('0A0F14'), 0.02, 0.0, 0.0, bevel=0)
    p.inputs['Specular IOR Level'].default_value = 1.0
    p.inputs['Transmission Weight'].default_value = 0.35
    p.inputs['IOR'].default_value = 1.33
    return m


def mat_lemonade(name='M_lemonade'):
    m = clear_mat(name)
    nb = NB(m)
    nb.principled(hx('B8903A'), 0.12, 0.0, 0.0, bevel=0)
    return m


def mat_globe():
    """칠한 지구의: 파랑 바다 + 크림색 대륙(노이즈 문턱) + 붓결."""
    m = clear_mat('M_globe')
    nb = NB(m)
    vec = nb.coord((1, 1, 1), rand=False)
    cont = nb.noise(vec, 3.2, 5.0, 0.55, 0.4)
    mask = nb.ramp(cont, [(0.5, (0, 0, 0, 1)), (0.52, (1, 1, 1, 1))])
    sea, f1 = brush_color(nb, '1B3144', 0.12, 40.0, 0.08, vec)
    land, _ = brush_color(nb, '5A5240', 0.1, 40.0, 0.08, vec)
    col = nb.mix(mask, sea, land)
    nrm = nb.bump(f1, 0.25, 0.003, nb.bevel(0.003))
    nb.principled(col, 0.35, 0.0, 0.5, 0.12, normal=nrm)
    return m


def mat_stage_mat():
    """모형 작업대 커팅 매트: 어두운 초록 + 얇은 격자(0.1m)와 굵은 격자(0.5m)."""
    m = clear_mat('M_stage')
    nb = NB(m)
    tc = nb.node('ShaderNodeTexCoord')
    sep = nb.node('ShaderNodeSeparateXYZ')
    nb.link(tc.outputs['Object'], sep.inputs[0])

    def lines(period, w):
        a = nb.math('LESS_THAN', nb.math('ABSOLUTE', nb.math('MODULO', sep.outputs[0], period)), w)
        b = nb.math('LESS_THAN', nb.math('ABSOLUTE', nb.math('MODULO', sep.outputs[1], period)), w)
        return nb.math('MAXIMUM', a, b)
    thin = lines(0.1, 0.0035)
    thick = lines(0.5, 0.008)
    vec = nb.coord((1, 1, 1), rand=False)
    base, f1 = brush_color(nb, '1F3A33', 0.05, 90.0, 0.05, vec)
    col = nb.mix(nb.math('MULTIPLY', thin, 0.35), base, hx('7FA89A'))
    col = nb.mix(nb.math('MULTIPLY', thick, 0.6), col, hx('A8C8B8'))
    nrm = nb.bump(f1, 0.12, 0.002, nb.bevel(0.003))
    nb.principled(col, 0.5, 0.0, 0.2, 0.3, normal=nrm)
    return m


def mat_board():
    """모형 보드(발포 보드) 잘린 단면: 겉 종이 + 연한 심."""
    m = clear_mat('M_board')
    nb = NB(m)
    vec = nb.coord((1, 1, 1))
    f = nb.noise(vec, 160.0, 4.0, 0.6)
    b = nb.noise(vec, 6.0, 2.0, 0.5)
    k = nb.math('ADD', nb.math('ADD', nb.math('MULTIPLY', f, 0.12), nb.math('MULTIPLY', b, 0.10)), 0.88)
    col = nb.mix(1.0, hx('6E6450'), nb.ramp(k, [(0, (0, 0, 0, 1)), (1, (1, 1, 1, 1))]), 'MULTIPLY')
    nrm = nb.bump(f, 0.5, 0.003, nb.bevel(0.002))
    nb.principled(col, 0.88, 0.0, 0.0, normal=nrm)
    return m


def mat_sea():
    m = clear_mat('M_sea')
    nb = NB(m)
    vec = nb.coord((0.02, 0.02, 0.02), rand=False, space='Object')
    f = nb.noise(vec, 1.2, 3.0, 0.5)
    nrm = nb.bump(f, 0.04, 0.5)
    nb.principled(hx('0A1822'), 0.7, 0.0, 0.0, normal=nrm, bevel=0)
    return m


def mat_rock():
    m = clear_mat('M_rock')
    nb = NB(m)
    nb.principled(hx('0F1519'), 0.95, 0.0, 0.0, bevel=0)
    return m


def apply_materials():
    # 건물
    mat_paint('M_wall', '56604F', 0.7, 0.0, 0.22, 14.0, 0.14, 0.5)
    mat_paint('M_ceiling', '3A3A33', 0.9, 0.0, 0.1, 18.0, 0.08, 0.25)
    mat_felt('M_rug', '58291F', 1.0, 0.7, 0.18, 0.0)
    mat_felt('M_velvet', '1B4A3B', 1.0, 0.8, 0.12, 0.7)
    mat_felt('M_velvet_pale', '5F7C66', 1.0, 0.8, 0.12, 0.6)
    mat_floor()
    mat_stage_mat()
    mat_board()
    # 나무 (오브젝트 별 결 방향 변형은 split_wood 에서)
    mat_wood('M_wood_dark', 'dark', 'X', 'Y')
    mat_wood('M_wood_light', 'light', 'X', 'Y')
    mat_wood('M_wainscot', 'dark', 'Y', 'Z', coat=0.6)
    mat_brass()
    mat_metal_dark()
    mat_glass('M_glass', False)
    mat_glass('M_glass_window', True)
    mat_paper()
    mat_ink()
    mat_water()
    mat_lemonade()
    mat_globe()
    mat_emit('M_emit_lamp', 'FFC56B', 60.0)
    mat_sea()
    mat_rock()
    # 책 (칠한 천 표지)
    mat_paint('M_book_a', '7A2A22', 0.55, 0.3, 0.08, 40.0, 0.1, 0.1)
    mat_paint('M_book_b', '2C4260', 0.55, 0.3, 0.08, 40.0, 0.1, 0.1)
    mat_paint('M_book_c', '4B5528', 0.55, 0.3, 0.08, 40.0, 0.1, 0.1)
    # 인물 (칠한 레진 + 펠트)
    mat_felt('M_fabric_coat', 'CDBB92', 1.0, 0.6, 0.14, 0.5)
    mat_felt('M_fabric_apron', 'B38C55', 1.0, 0.6, 0.12, 0.4)
    mat_felt('M_fabric_trousers', '2B3036', 1.0, 0.6, 0.12, 0.3)
    mat_felt('M_shirt', '6F8FB8', 1.0, 0.5, 0.10, 0.4)
    mat_felt('M_skirt', '2A4A42', 1.0, 0.6, 0.12, 0.3)
    mat_felt('M_hat', '2A1E17', 1.0, 0.6, 0.10, 0.3)
    mat_felt('M_scarf', 'C8452F', 1.0, 0.7, 0.14, 0.6)
    mat_paint('M_shoe', '17120E', 0.35, 0.5, 0.05, 40.0, 0.05, 0.05)
    mat_paint('M_skin', 'C79872', 0.42, 0.35, 0.07, 55.0, 0.07, 0.12)
    mat_paint('M_hair', '2B1B12', 0.35, 0.4, 0.14, 70.0, 0.1, 0.2)
    mat_paint('M_face', '0A0A0B', 0.12, 0.6, 0.0, 40.0, 0.0, 0.0)
    mat_paint('M_silhouette', '111315', 0.8, 0.0, 0.0, 10.0, 0.0, 0.0)


# ------------------------------------------------------------------ 나무 결 방향 변형
def split_wood():
    cache = {}
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or not o.material_slots:
            continue
        mname = o.material_slots[0].material.name if o.material_slots[0].material else ''
        if mname not in ('M_wood_dark', 'M_wood_light'):
            continue
        d = o.dimensions
        dims = sorted([(d.x, 'X'), (d.y, 'Y'), (d.z, 'Z')], reverse=True)
        lng, wide = dims[0][1], dims[1][1]
        key = (mname, lng, wide)
        if key not in cache:
            kind = 'dark' if mname == 'M_wood_dark' else 'light'
            nm = '%s_%s%s' % (mname, lng, wide)
            if nm not in bpy.data.materials:
                bpy.data.materials.new(nm)
            mm = bpy.data.materials[nm]
            mat_wood_into(mm, kind, lng, wide)
            cache[key] = mm
        o.material_slots[0].material = cache[key]


def mat_wood_into(mat, kind, lng, wide):
    # mat_wood 는 이름으로 찾으니 임시로 같은 이름 재질 노드 트리 복사
    tmp_name = mat.name
    bpy.data.materials[tmp_name]['placeholder'] = 1
    mat_wood(tmp_name, kind, lng, wide)


# ------------------------------------------------------------------ 모형 보드 단면(잘린 벽 끝·윗면)
def board_edges():
    bm_mat = rb.M('M_board')
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        role = o.get('role')
        if role not in ('wall', 'stage_base') and o.name != 'floor_base':
            continue
        me = o.data
        if bm_mat.name not in [m.name for m in me.materials if m]:
            me.materials.append(bm_mat)
        bi = [m.name if m else '' for m in me.materials].index('M_board')
        for p in me.polygons:
            n = p.normal
            if role == 'wall':
                if n.z > 0.9 or n.y < -0.9:
                    p.material_index = bi
            elif role == 'stage_base':
                if n.z < 0.5:
                    p.material_index = bi
            elif o.name == 'floor_base':
                if n.y < -0.9:
                    p.material_index = bi
    for p in rb.M('M_wall').keys():
        pass


# ------------------------------------------------------------------ 세트 장식
MK = 0.13


def add_text_marker(num, loc, yaw=0.0, tilt=(0, 0, 0), size=None, name=None):
    size = size or MK
    """번호 표식(스톱모션 세트의 노란 증거 텐트). 앞면이 -Y 를 향하고 yaw 로 돌린다."""
    root = bpy.data.objects.new('EVM_%s' % (name or num), None)
    rb.COLL.objects.link(root)
    root.location = loc
    root.rotation_euler = Euler((tilt[0], tilt[1], yaw), 'XYZ')
    h, w, d = size, size * 0.72, size * 0.62
    a = math.atan2(d / 2, h)           # 앞뒤 카드 기울기
    cardlen = math.hypot(h, d / 2)
    for sgn, nm in ((-1, 'f'), (1, 'b')):
        c = rb.box('EVM_%s_%s' % (name or num, nm), (w, 0.006, cardlen),
                   (0, sgn * d / 4, h / 2), 'M_evid', 'evidence_marker', rot=(sgn * -a * -1 * 1.0, 0, 0), bevel=False)
        c.parent = root
        c.rotation_euler = (-sgn * a * -1, 0, 0) if False else (sgn * a, 0, 0)
        c['hide_fp'] = 0
    # 글자: 앞 카드 면 위
    cu = bpy.data.curves.new('EVT_%s' % (name or num), 'FONT')
    cu.body = str(num)
    cu.size = size * 0.62
    cu.extrude = 0.0015
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    t = bpy.data.objects.new('EVT_%s' % (name or num), cu)
    rb.COLL.objects.link(t)
    t.parent = root
    t.data.materials.append(rb.M('M_ink'))
    nrm_off = 0.0055
    # 앞 카드: 법선 = (0,-cos a, +sin a)... 카드가 뒤로 a 만큼 누운 면
    t.location = (0, -d / 4 - nrm_off * math.cos(a) + 0.0, h / 2 + nrm_off * math.sin(a))
    t.rotation_euler = (math.pi / 2 - a, 0, 0)
    t['role'] = 'evidence_marker'
    return root


def mat_evidence():
    m = bpy.data.materials.new('M_evid')
    nb = NB(m)
    vec = nb.coord((1, 1, 1))
    f = nb.noise(vec, 60.0, 3.0, 0.6)
    col, f1 = brush_color(nb, 'D7A22E', 0.08, 60.0, 0.06, vec)
    nrm = nb.bump(f, 0.2, 0.002, nb.bevel(0.002))
    nb.principled(col, 0.35, 0.0, 0.4, 0.2, normal=nrm)
    return m


def string_between(name, p1, p2, r=0.0016, mat='M_paper'):
    return rb.beam(name, p1, p2, r, mat, 'string', seg=6)


def paper_tag(name, loc, yaw=0.0, rot_x=0.0, size=(0.06, 0.09)):
    t = rb.box(name, (size[0], 0.003, size[1]), loc, 'M_paper_tag', 'paper_tag', rot=(rot_x, 0, yaw), bevel=False)
    hole = rb.cyl(name + '_eye', 0.0045, 0.0045, (loc[0], loc[1], loc[2]), 'M_brass', 'paper_tag', seg=10,
                  rot=(math.pi / 2, 0, yaw))
    return t


def set_dressing(view):
    global MK
    MK = 0.13 if view == 'fp' else 0.20
    K = rb.KEY
    mat_evidence()
    mat_steel()
    mp = bpy.data.materials.new('M_paper_tag')
    nb = NB(mp)
    f = nb.noise(nb.coord((1, 1, 1)), 120.0, 3.0, 0.6)
    col, _ = brush_color(nb, 'D9C79E', 0.07, 50.0, 0.1)
    nb.principled(col, 0.9, 0.0, 0.0, normal=nb.bump(f, 0.2, 0.002, nb.bevel(0.002)), bevel=0)
    # ---- 번호 표식 4개 (앞면이 카메라 쪽 -Y)
    th = math.radians(rb.DRAFT_DEG)
    p0 = Vector((rb.DRAFT_LOW_X, rb.CASE_C[1], rb.DRAFT_LOW_Z))
    t = Vector((math.cos(th), 0, math.sin(th)))
    n = Vector((-math.sin(th), 0, math.cos(th)))
    # 1: 진열함 안, 지도 자국 곁 (벨벳 위)
    add_text_marker(1, (1.70, 2.84, 0.705), yaw=0.35, size=MK * 1.2, name='1')
    # 2: 도면 위 번짐 선 곁
    m2 = p0 + t * 0.50 + Vector((0, -0.07, 0)) + n * 0.006
    add_text_marker(2, tuple(m2), yaw=0.15, tilt=(0, -th, 0), name='2')
    # 3: 바닥 물 웅덩이 곁
    add_text_marker(3, (2.55, 2.36, 0.015), yaw=-0.2, name='3')
    # 4: 창가 단 위 망원경 곁
    add_text_marker(4, (2.52, 5.02, rb.STEP2_H + 0.002), yaw=0.2, name='4')
    # ---- 종이 꼬리표 + 끈: 진열함 자물쇠
    cx, cy = rb.CASE_C
    lk = Vector((cx + 0.03, cy - rb.CASE_L / 2 - 0.012, 0.66))
    tg = paper_tag('tag_lock', (lk.x + 0.015, lk.y - 0.03, 0.585), yaw=0.2, rot_x=-0.12, size=(0.055, 0.085))
    string_between('tag_lock_string', (lk.x + 0.02, lk.y - 0.012, 0.66), (lk.x + 0.015, lk.y - 0.03, 0.618), 0.0014)
    # ---- 모형 지지 와이어: 매단 등이 천장(tp 에서 숨김) 대신 벽 위에 얹힌 놋쇠 막대에 매달린다
    rod = rb.beam('model_rod', (2.05, 3.2, 3.012), (2.05, rb.RD + 0.1, 3.012), 0.0065, 'M_brass', 'model_support', seg=8)
    rod['hide_fp'] = 1
    rod2 = rb.beam('model_rod_cord', (2.05, 3.2, 3.012), (2.05, 3.2, 2.27), 0.004, 'M_metal_dark', 'model_support', seg=6)
    rod2['hide_fp'] = 1
    # 갓 안으로 전구를 올려 갓 안에서 빛난다
    b = bpy.data.objects.get('hanglamp_bulb')
    if b:
        b.location.z = 2.165
    # ---- 모형 작업대 소품은 tp 전용
    if view == 'tp':
        desk_props()


def desk_props():
    """작업대 위(받침 밖) : 아주 큰 스케일로 흐리게 보이는 도구들 - 미니어처 단서."""
    # 책상 판 (받침 밑으로 깔린 큰 나무 작업대)
    desk = rb.box_ext('desk_top', -40, 40, -60, rb.RD + 0.21, -0.62, -0.45, 'M_wood_dark', 'desk', bevel=False)
    # 작업대 위 큰 소품: 연필과 크래프트 칼 (방 스케일의 몇 배 - 매크로 느낌)
    top = -0.05
    mp_ = bpy.data.materials.new('M_pencil')
    nb = NB(mp_)
    col, f1 = brush_color(nb, 'A9492E', 0.06, 50.0, 0.06)
    nb.principled(col, 0.3, 0.0, 0.7, 0.1, normal=nb.bump(f1, 0.1, 0.002, nb.bevel(0.01)))
    def along(name, p1, p2, r, mat, seg=6, r2=None):
        o = rb.beam(name, p1, p2, r, mat, 'desk_prop', r2=r2, seg=seg)
        return o
    a = Vector((5.35, -0.75, top + 0.1))
    b = Vector((3.45, -1.85, top + 0.1))
    along('pencil_body', a, b, 0.1, 'M_pencil', 6)
    d = (b - a).normalized()
    along('pencil_wood', b, b + d * 0.2, 0.1, 'M_wood_light', 6, r2=0.025)
    along('pencil_tip', b + d * 0.2, b + d * 0.27, 0.027, 'M_metal_dark', 6, r2=0.003)
    along('pencil_ferrule', a, a + d * 0.22, 0.104, 'M_brass', 6)
    # 크래프트 칼
    h1 = Vector((3.55, -0.95, top + 0.12))
    h2 = Vector((4.75, -0.55, top + 0.12))
    ho = along('knife_handle', h1, h2, 0.11, 'M_brass', 8)
    dd = (h2 - h1).normalized()
    bl = rb.box('knife_blade', ((h2 - h1).length * 0.34, 0.012, 0.15), tuple(h2 + dd * 0.3 + Vector((0, 0, -0.03))),
                'M_metal_dark', 'desk_prop', rot=(0, 0, math.atan2(dd.y, dd.x)), bevel=False)
    # 책상 위 오래된 칼날 반사를 위해 밝은 금속
    bl.data.materials.clear()
    bl.data.materials.append(bpy.data.materials['M_steel'])


def mat_steel():
    m = bpy.data.materials.new('M_steel')
    nb = NB(m)
    nb.principled(hx('B5BABD'), 0.22, 1.0, 0.0, bevel=0.003)


# ------------------------------------------------------------------ 인물 손질
def dress_figures():
    # 관절 핀(놋쇠) : 어깨·팔꿈치·엉덩이·무릎 - 손으로 만든 인형 느낌
    objs = [o for o in bpy.data.objects if o.get('role') in ('figure_detective', 'figure_maya') and o.get('part')]
    bpy.context.view_layer.update()
    for o in objs:
        part = o['part']
        if not (part.startswith('upper_arm') or part.startswith('forearm') or part.startswith('leg')):
            continue
        r = max(o.dimensions.x, o.dimensions.y) / 2 * 1.12
        h = o.dimensions.z
        for sgn in (1, -1):
            if part.startswith('forearm') and sgn == 1:
                continue            # 손목 쪽 핀은 안 단다
            if part.startswith('leg') and sgn == -1:
                continue            # 발목 핀 없음
            p = o.matrix_world @ Vector((0, 0, sgn * h / 2))
            s = rb.sph('pin_%s_%s_%d' % (o['figure'], part, sgn), r * 0.78, tuple(p), 'M_brass', o['role'], seg=14)
            s['part'] = 'joint'
            s['figure'] = o['figure']
    # 눈은 한 치수 키워 (수지 눈알)
    for o in bpy.data.objects:
        if o.get('face') and str(o.get('part', '')).startswith('face_eye'):
            o.scale = (1.5, 1.5, 1.5)
        elif o.get('face'):
            o.scale = (1.25, 1.0, 1.4)


# ------------------------------------------------------------------ 조명
def add_light(name, kind, loc, energy, color, size=0.3, target=None, spot=None, blend=0.5, size_y=None, rot=None,
              soft=None):
    sc = bpy.context.scene
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color[:3]
    if kind == 'AREA':
        ld.shape = 'RECTANGLE' if size_y else 'SQUARE'
        ld.size = size
        if size_y:
            ld.size_y = size_y
    elif kind in ('POINT', 'SPOT'):
        ld.shadow_soft_size = size
    if kind == 'SPOT':
        ld.spot_size = math.radians(spot or 60)
        ld.spot_blend = blend
    lo = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(lo)
    lo.visible_camera = False
    lo.visible_glossy = False
    lo.visible_transmission = False
    lo.visible_volume_scatter = False
    lo.location = loc
    if target is not None:
        rb.aim(lo, target)
    if rot is not None:
        lo.rotation_euler = rot
    return lo


def anchor_light(name, anchor, kind, energy, color, size, size_y=None):
    a = rb.KEY['anchors'][anchor]
    bpy.context.view_layer.update()
    lo = add_light(name, kind, a.location, energy, color, size, size_y=size_y)
    lo.matrix_world = a.matrix_world.copy()
    return lo


def build_lights(view):
    moon = hx('A2B2C4')
    warm = hx(P['lamp'])
    if view == 'fp':
        # 매단 등: 진열함·제도대 쪽으로 쏟아지는 따뜻한 원뿔(단서 구역 +1.5스톱)
        add_light('L_hang_spot', 'SPOT', (2.05, 3.2, 2.14), 380, warm, 0.06, target=(2.2, 3.3, 0.7), spot=76, blend=0.55)
        add_light('L_hang_pt', 'POINT', (2.05, 3.2, 2.12), 7, warm, 0.05)
        add_light('L_up', 'SPOT', (2.05, 3.2, 2.3), 130, hx('FFC070'), 0.08, target=(2.05, 3.2, 3.0), spot=85, blend=0.8)
        add_light('L_case', 'SPOT', (1.2, 2.2, 2.4), 200, hx('FFD9A0'), 0.1, target=(1.95, 3.2, 0.7), spot=40, blend=0.7)
        # 탁상 스탠드(서랍장)
        add_light('L_desk', 'POINT', (0.30, 3.30, 1.36), 55, warm, 0.05)
        # 창: 달빛 + 비
        anchor_light('L_moon', 'L_window', 'AREA', 1100, moon, 1.8)
        # 복도 새는 빛 (카메라 뒤)
        anchor_light('L_door', 'L_door', 'AREA', 70, hx('E8CFA0'), 0.9, 1.6)
        # 천장 바운스(아주 약하게)
        add_light('L_fill', 'AREA', (2.2, 2.6, 2.95), 420, hx('D8CBB8'), 3.5, target=(2.2, 2.6, 0))
        add_light('L_fill2', 'POINT', (1.0, 2.0, 2.3), 60, hx('C9D3DA'), 0.2)
    else:
        # 모형 사진 조명: 앞 위 왼쪽 소프트박스(따뜻) + 오른쪽 위 작은 보조(차갑게)
        add_light('L_key', 'AREA', (-3.5, -9.0, 8.5), 1150, hx('FFD9A8'), 5.0, target=(1.9, 1.2, 0.8))
        add_light('L_rim', 'AREA', (8.0, 6.0, 7.5), 500, moon, 3.0, target=(2.2, 2.0, 0.6))
        add_light('L_hang_spot', 'SPOT', (2.05, 3.2, 2.14), 360, warm, 0.06, target=(2.2, 3.3, 0.5), spot=100, blend=0.7)
        add_light('L_hang_pt', 'POINT', (2.05, 3.2, 2.12), 10, warm, 0.05)
        add_light('L_desk', 'POINT', (0.30, 3.30, 1.36), 55, warm, 0.05)
        anchor_light('L_moon', 'L_window', 'AREA', 2200, moon, 1.8)
        anchor_light('L_door', 'L_door', 'AREA', 110, hx('FFD79A'), 0.9, 1.6)
        add_light('L_det', 'SPOT', (0.6, -3.5, 3.2), 120, hx('FFD9A0'), 0.5, target=(1.9, 0.3, 1.0), spot=36, blend=0.8)


def build_world(view):
    sc = bpy.context.scene
    w = sc.world
    nt = w.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    # 생성 좌표는 0..1 이라 방향이 아님 -> Window/Object 대신 카메라 광선 방향 사용
    nt.nodes.remove(tc)
    nt.nodes.remove(sep)
    lp = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(lp.outputs['Incoming'], sep.inputs[0])
    # Incoming 은 카메라 쪽을 향하므로 -z 가 위쪽
    zz = nt.nodes.new('ShaderNodeMath')
    zz.operation = 'MULTIPLY'
    zz.inputs[1].default_value = -1.0
    nt.links.new(sep.outputs[2], zz.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = hx('34495C')
    ramp.color_ramp.elements[1].position = 0.6
    ramp.color_ramp.elements[1].color = hx('0C1117') if view == 'fp' else hx('1D2A36')
    nt.links.new(zz.outputs[0], ramp.inputs['Fac'])
    if view == 'tp':
        ramp.color_ramp.elements[0].color = hx('2E4050')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = 1.3 if view == 'fp' else 1.0
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])


def faraway_lights(view):
    """수평선 위 작은 불빛 하나(배, 등대) - 창 밖 깊이."""
    sc = bpy.context.scene
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.9, location=(95, 330, 1.5))
    o = bpy.context.active_object
    o.name = 'far_boat_light'
    o.data.materials.append(mat_emit('M_far', 'FFD9A0', 16.0))
    o['role'] = 'far_light'
    if view == 'tp':
        o.hide_render = True
        for q in bpy.data.objects:
            if q.get('role') in ('lighthouse', 'lighthouse_lamp', 'cliff', 'sea'):
                q.hide_render = True
        # 작업대 뒤 멀리, 초점 밖에서 번지는 작은 불빛들(작업실의 다른 등)
        rnd = random.Random(4)
        mb = mat_emit('M_bokeh', 'E9CC90', 0.9)
        cam = rb.set_camera('tp')
        bpy.context.view_layer.update()
        qr = cam.matrix_world.to_quaternion()
        hh = math.tan(math.atan(18.0 / 60.0))
        for i, (nx, ny, d, r) in enumerate(((-0.80, 0.84, 26, 0.12), (0.66, 0.90, 34, 0.2), (-0.30, 0.95, 40, 0.16))):
            pw = cam.location + qr @ Vector((nx * hh * 9 / 16 * d, ny * hh * d, -d))
            bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=tuple(pw))
            q = bpy.context.active_object
            q.name = 'bokeh_%d' % i
            q.data.materials.append(mb)
            q.visible_shadow = False


# ------------------------------------------------------------------ 합성 (글로우·비네팅·색)
def setup_compositor(view):
    sc = bpy.context.scene
    sc.use_nodes = True
    nt = sc.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new('CompositorNodeRLayers')
    gl = nt.nodes.new('CompositorNodeGlare')
    gl.glare_type = 'FOG_GLOW'
    gl.quality = 'HIGH'
    gl.threshold = 1.6
    gl.size = 7
    gl.mix = -0.72
    cb = nt.nodes.new('CompositorNodeColorBalance')
    cb.correction_method = 'LIFT_GAMMA_GAIN'
    cb.lift = (0.98, 1.0, 1.03)
    cb.gamma = (1.02, 1.0, 0.98)
    cb.gain = (1.04, 1.0, 0.95)
    el = nt.nodes.new('CompositorNodeEllipseMask')
    el.width = 1.05
    el.height = 1.0
    el.x = 0.5
    el.y = 0.5
    bl = nt.nodes.new('CompositorNodeBlur')
    bl.filter_type = 'GAUSS'
    bl.size_x = 220
    bl.size_y = 280
    mv = nt.nodes.new('CompositorNodeMixRGB')
    mv.blend_type = 'MULTIPLY'
    mv.inputs[0].default_value = 1.0
    mx = nt.nodes.new('CompositorNodeMath')
    mx.operation = 'MULTIPLY'
    mx.inputs[1].default_value = 0.42
    ad = nt.nodes.new('CompositorNodeMath')
    ad.operation = 'ADD'
    ad.inputs[1].default_value = 0.58
    co = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(rl.outputs['Image'], gl.inputs['Image'])
    nt.links.new(gl.outputs['Image'], cb.inputs['Image'])
    nt.links.new(el.outputs['Mask'], bl.inputs['Image'])
    nt.links.new(bl.outputs['Image'], mx.inputs[0])
    nt.links.new(mx.outputs[0], ad.inputs[0])
    nt.links.new(cb.outputs['Image'], mv.inputs[1])
    nt.links.new(ad.outputs[0], mv.inputs[2])
    nt.links.new(mv.outputs['Image'], co.inputs['Image'])


# ------------------------------------------------------------------ 카메라 DOF
def setup_dof(view):
    cam = rb.set_camera(view)
    cd = cam.data
    cd.dof.use_dof = True
    if view == 'fp':
        f = Vector((2.25, 3.3, 1.0))
        cd.dof.aperture_fstop = FSTOP_FP
    else:
        f = Vector((1.9, 0.3, 1.25))
        cd.dof.aperture_fstop = FSTOP_TP
    cd.dof.focus_distance = (f - cam.location).length
    cd.dof.aperture_blades = 0
    return cam


FSTOP_FP = 0.8
FSTOP_TP = 0.32


# ------------------------------------------------------------------ 진행
def parse():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    a = dict(view='fp', out=None, samples=64, scale=1.0, cpu=False, save=None)
    i = 0
    while i < len(argv):
        k = argv[i]
        if k in ('--view', '--out', '--save'):
            a[k[2:]] = argv[i + 1]; i += 2
        elif k == '--samples':
            a['samples'] = int(argv[i + 1]); i += 2
        elif k == '--scale':
            a['scale'] = float(argv[i + 1]); i += 2
        elif k == '--cpu':
            a['cpu'] = True; i += 1
        elif k == '--fstop':
            global FSTOP_FP, FSTOP_TP
            FSTOP_FP = FSTOP_TP = float(argv[i + 1]); i += 2
        else:
            i += 1
    return a


def main():
    a = parse()
    view = a['view']
    rb.build(bevel=0.009, faces=True)
    apply_materials()
    split_wood()
    board_edges()
    for o in bpy.data.objects:
        if o.get('role') == 'window_glass':
            o.material_slots[0].material = rb.M('M_glass_window')
    dress_figures()
    set_dressing(view)
    rb.hide_for_view(view)
    faraway_lights(view)
    build_world(view)
    build_lights(view)
    setup_dof(view)
    rb.setup_cycles(a['samples'], int(900 * a['scale']), int(1600 * a['scale']), 'CPU' if a['cpu'] else 'CUDA')
    sc = bpy.context.scene
    try:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
    except Exception:
        sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = EXPOSURE.get(view, 0.0)
    sc.cycles.max_bounces = 8
    sc.cycles.transmission_bounces = 8
    sc.cycles.glossy_bounces = 6
    sc.cycles.sample_clamp_indirect = 8.0
    sc.cycles.sample_clamp_direct = 0.0
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    setup_compositor(view)
    if a['save']:
        bpy.ops.wm.save_as_mainfile(filepath=a['save'])
    if a['out']:
        rb.render_to(os.path.abspath(a['out']))


EXPOSURE = {'fp': 0.2, 'tp': 0.22}

if __name__ == '__main__':
    main()
