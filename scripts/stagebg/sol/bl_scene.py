# -*- coding: utf-8 -*-
"""Generic config-driven Blender Cycles scene for the solar-system family.

run:  blender -b --factory-startup -P bl_scene.py -- cfg.json
cfg: {out: path.npy, w, h, samples, denoise, camera:{pos,fwd,up,right,vfov,ortho_w},
      sun:{to_sun:[x,y,z], strength, angle, color}, fill:{...}, objects:[...]}
Output: float32 (h,w,4) premultiplied linear RGBA saved with np.save.
Sun strength is in 'albedo * cos' units: strength = pi gives a white diffuse surface facing the sun a value of 1.
"""
import sys, json, math, os
import numpy as np
import bpy
from mathutils import Matrix, Vector

cfg = json.load(open(sys.argv[sys.argv.index('--') + 1]))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
cy = sc.cycles
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'CUDA'
prefs.get_devices()
for d in prefs.devices:
    d.use = (d.type == 'CUDA')
cy.device = 'GPU'
cy.samples = cfg.get('samples', 160)
cy.use_adaptive_sampling = cfg.get('adaptive', True)
cy.adaptive_threshold = 0.01
cy.use_denoising = cfg.get('denoise', True)
cy.denoiser = 'OPENIMAGEDENOISE'
cy.max_bounces = 4
cy.transparent_max_bounces = 24
cy.caustics_reflective = False
cy.caustics_refractive = False
sc.render.resolution_x, sc.render.resolution_y = cfg['w'], cfg['h']
sc.render.resolution_percentage = 100
sc.render.film_transparent = True
sc.render.filter_size = 1.0
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'
sc.display_settings.display_device = 'sRGB'
sc.render.image_settings.file_format = 'OPEN_EXR'
sc.render.image_settings.color_depth = '32'
sc.render.image_settings.color_mode = 'RGBA'
sc.render.use_persistent_data = False
w = bpy.data.worlds.new('w')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.0
sc.world = w

# ---------------------------------------------------------------- camera
C = cfg['camera']
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
bpy.context.collection.objects.link(cam)
f, u, r, p = (Vector(C[k]) for k in ('fwd', 'up', 'right', 'pos'))
m = Matrix(((r.x, u.x, -f.x, p.x), (r.y, u.y, -f.y, p.y), (r.z, u.z, -f.z, p.z), (0, 0, 0, 1)))
cam.matrix_world = m
cd = cam.data
if C.get('ortho_w'):
    cd.type = 'ORTHO'
    cd.sensor_fit = 'HORIZONTAL'
    cd.ortho_scale = C['ortho_w']
else:
    cd.type = 'PERSP'
    cd.sensor_fit = 'VERTICAL'
    cd.sensor_height = 24.0
    cd.lens = 12.0 / math.tan(math.radians(C['vfov']) / 2)
cd.clip_start = C.get('near', 0.001)
cd.clip_end = C.get('far', 1e6)
sc.camera = cam

# ---------------------------------------------------------------- sun
Sn = cfg['sun']
sd = bpy.data.lights.new('sun', 'SUN')
sd.energy = Sn['strength']
sd.angle = math.radians(Sn.get('angle', 0.5))
sd.color = Sn.get('color', (1, 1, 1))
so = bpy.data.objects.new('sun', sd)
bpy.context.collection.objects.link(so)
to_sun = Vector(Sn['to_sun']).normalized()
# light travels along -to_sun; a sun lamp points along its local -Z
so.rotation_mode = 'QUATERNION'
so.rotation_quaternion = (-to_sun).to_track_quat('-Z', 'Y')
if cfg.get('fill'):
    F = cfg['fill']
    fd = bpy.data.lights.new('fill', 'SUN')
    fd.energy = F['strength']
    fd.angle = math.radians(20)
    fd.color = F.get('color', (0.6, 0.75, 1.0))
    fo = bpy.data.objects.new('fill', fd)
    bpy.context.collection.objects.link(fo)
    fo.rotation_mode = 'QUATERNION'
    fo.rotation_quaternion = (-Vector(F['to_light']).normalized()).to_track_quat('-Z', 'Y')

SUNV = tuple(to_sun)


# ---------------------------------------------------------------- helpers
def img(path, color=True):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    return im


def mk(name):
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    nt = mt.node_tree
    nt.nodes.clear()
    return mt, nt


def N(nt, typ, **kw):
    n = nt.nodes.new(typ)
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def sk(x):
    return x.outputs[0] if isinstance(x, bpy.types.Node) else x


def L(nt, a, b):
    nt.links.new(sk(a), b)


def tex_node(nt, path, color=True, vec=None, ext='REPEAT', interp='Cubic'):
    t = N(nt, 'ShaderNodeTexImage')
    t.image = img(path, color)
    t.extension = ext
    t.interpolation = interp
    if vec is not None:
        L(nt, vec, t.inputs['Vector'])
    return t


def math_n(nt, op, a=None, b=None, c=None, clamp=False):
    n = N(nt, 'ShaderNodeMath')
    n.operation = op
    n.use_clamp = clamp
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            L(nt, v, n.inputs[i])
    return n


def vmath(nt, op, a=None, b=None):
    n = N(nt, 'ShaderNodeVectorMath')
    n.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (tuple, list)):
            n.inputs[i].default_value = v
        else:
            L(nt, v, n.inputs[i])
    return n


def mixc(nt, fac, a, b):
    n = N(nt, 'ShaderNodeMix')
    n.data_type = 'RGBA'
    n.blend_type = 'MIX'
    if isinstance(fac, (int, float)):
        n.inputs[0].default_value = fac
    else:
        L(nt, fac, n.inputs[0])
    for i, v in ((6, a), (7, b)):
        if isinstance(v, (tuple, list)):
            n.inputs[i].default_value = v
        else:
            L(nt, v, n.inputs[i])
    return n.outputs[2]


def mulc(nt, a, fac):
    n = N(nt, 'ShaderNodeMix')
    n.data_type = 'RGBA'
    n.blend_type = 'MULTIPLY'
    n.inputs[0].default_value = 1.0
    L(nt, a, n.inputs[6])
    if isinstance(fac, (tuple, list)):
        n.inputs[7].default_value = fac
    else:
        L(nt, fac, n.inputs[7])
    return n.outputs[2]


def set_spec(bsdf, v):
    for k in ('Specular IOR Level', 'Specular'):
        if k in bsdf.inputs:
            bsdf.inputs[k].default_value = v
            return


def new_sphere(name, center, radius, scale=(1, 1, 1), rot=(0, 0, 0), seg=256, rings=128):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=seg, ring_count=rings, location=center)
    o = bpy.context.object
    o.name = name
    o.scale = (radius * scale[0], radius * scale[1], radius * scale[2])
    o.rotation_euler = tuple(math.radians(a) for a in rot)
    for pl in o.data.polygons:
        pl.use_smooth = True
    return o


# ---------------------------------------------------------------- materials
def mat_gas(o, d):
    """Textured gas giant: albedo * limb darkening, true Diffuse (receives ring/moon shadows) plus a small
    wrap-light emission that softens the terminator the way a deep hazy atmosphere does."""
    mt, nt = mk(o.name)
    tc = N(nt, 'ShaderNodeTexCoord')
    col = tex_node(nt, d['tex'], True, tc.outputs['UV'], ext='EXTEND')
    geo = N(nt, 'ShaderNodeNewGeometry')
    mu = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], geo.outputs['Incoming'])
    mu_c = math_n(nt, 'MAXIMUM', mu.outputs['Value'], 0.0)
    mup = math_n(nt, 'POWER', mu_c, d.get('limb_p', 0.55))
    ld = math_n(nt, 'MULTIPLY_ADD', mup, 1 - d.get('limb_a', 0.62), d.get('limb_a', 0.62))
    albedo = mulc(nt, col.outputs['Color'], N_from(nt, ld))
    if d.get('detail'):
        pass
    diff = N(nt, 'ShaderNodeBsdfDiffuse')
    L(nt, albedo, diff.inputs['Color'])
    # soft terminator: a gaussian glow of width `wrap_w` centred on the terminator (hazy-atmosphere look)
    dl = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], SUNV)
    dd = math_n(nt, 'MULTIPLY', dl.outputs['Value'], dl.outputs['Value'])
    ex = math_n(nt, 'MULTIPLY', dd, -1.0 / (d.get('wrap_w', 0.20) ** 2))
    ex = math_n(nt, 'EXPONENT', ex)
    em_s = math_n(nt, 'MULTIPLY', ex, d.get('wrap_gain', 0.14))
    em_s = math_n(nt, 'ADD', em_s, d.get('ambient', 0.0))
    em = N(nt, 'ShaderNodeEmission')
    L(nt, albedo, em.inputs['Color'])
    L(nt, em_s.outputs['Value'], em.inputs['Strength'])
    add = N(nt, 'ShaderNodeAddShader')
    L(nt, diff.outputs[0], add.inputs[0])
    L(nt, em.outputs[0], add.inputs[1])
    shader = add.outputs[0]
    if d.get('haze_gain'):
        # thin bluish limb haze, only on the sunlit side
        om = math_n(nt, 'SUBTRACT', 1.0, mu_c)
        hz = math_n(nt, 'POWER', om, d.get('haze_p', 4.0))
        lit = math_n(nt, 'MAXIMUM', math_n(nt, 'MULTIPLY_ADD', dl.outputs['Value'], 1.0, 0.15), 0.0)
        lit = math_n(nt, 'MINIMUM', lit, 1.0)
        hs = math_n(nt, 'MULTIPLY', math_n(nt, 'MULTIPLY', hz, lit), d['haze_gain'])
        he = N(nt, 'ShaderNodeEmission')
        he.inputs['Color'].default_value = tuple(d.get('haze_color', (0.62, 0.70, 0.85, 1.0)))
        L(nt, hs.outputs['Value'], he.inputs['Strength'])
        ad2 = N(nt, 'ShaderNodeAddShader')
        L(nt, shader, ad2.inputs[0]); L(nt, he.outputs[0], ad2.inputs[1])
        shader = ad2.outputs[0]
    out = N(nt, 'ShaderNodeOutputMaterial')
    L(nt, shader, out.inputs['Surface'])
    o.data.materials.append(mt)


def N_from(nt, mathnode):
    # float -> colour (grey) for multiplication
    c = N(nt, 'ShaderNodeCombineColor')
    for k in ('Red', 'Green', 'Blue'):
        L(nt, mathnode.outputs['Value'], c.inputs[k])
    return c.outputs['Color']


def mat_rock(o, d):
    mt, nt = mk(o.name)
    tc = N(nt, 'ShaderNodeTexCoord')
    bs = N(nt, 'ShaderNodeBsdfPrincipled')
    col = tex_node(nt, d['tex'], True, tc.outputs['UV'], ext='EXTEND')
    L(nt, mulc(nt, col.outputs['Color'], tuple(d.get('tint', (1, 1, 1, 1)))), bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = d.get('rough', 0.95)
    set_spec(bs, d.get('spec', 0.05))
    if d.get('bump'):
        h = tex_node(nt, d['bump'], False, tc.outputs['UV'], ext='EXTEND')
        b = N(nt, 'ShaderNodeBump')
        b.inputs['Strength'].default_value = d.get('bump_strength', 0.6)
        b.inputs['Distance'].default_value = d.get('bump_dist', 0.02)
        L(nt, h.outputs['Color'], b.inputs['Height'])
        L(nt, b.outputs['Normal'], bs.inputs['Normal'])
    out = N(nt, 'ShaderNodeOutputMaterial')
    L(nt, bs.outputs[0], out.inputs['Surface'])
    o.data.materials.append(mt)



def sun_filter(nt, ramp_stops, geo=None):
    """Colour of direct sunlight reaching the ground as a function of mu = N.sun (atmospheric reddening)."""
    geo = geo or N(nt, 'ShaderNodeNewGeometry')
    mu = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], SUNV)
    fac = math_n(nt, 'MULTIPLY_ADD', mu.outputs['Value'], 0.5, 0.5, clamp=True)
    rp = N(nt, 'ShaderNodeValToRGB')
    rp.color_ramp.interpolation = 'LINEAR'
    els = rp.color_ramp.elements
    while len(els) < len(ramp_stops):
        els.new(0.5)
    n_ = len(ramp_stops)
    for i in range(n_):                       # park all elements at distinct tiny positions, in order
        els[i].position = i * 1e-5
    for i in reversed(range(n_)):             # then move to the real positions, last first (rank stays stable)
        m_, r_, g_, b_ = ramp_stops[i]
        els[i].position = float(m_ * 0.5 + 0.5)
        els[i].color = (r_, g_, b_, 1.0)
    L(nt, fac, rp.inputs['Fac'])
    return rp.outputs['Color'], mu.outputs['Value']


def twilight(nt, albedo_sock, mu_sock, d):
    """Unshadowed fill on the dark side: bluish sky-light glow near the terminator plus optional 'moonlight'
    (a directional term N.moon) so night-side cloud tops and ocean read as faint structure."""
    w_ = d.get('tw_w', 0.07)
    mneg = math_n(nt, 'MINIMUM', mu_sock, 0.0)
    ex = math_n(nt, 'EXPONENT', math_n(nt, 'DIVIDE', mneg, w_))
    st = math_n(nt, 'MULTIPLY', ex, d.get('tw_gain', 0.02))
    mn = d.get('moon')
    if mn:
        geo = N(nt, 'ShaderNodeNewGeometry')
        md = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], tuple(mn['dir']))
        mx_ = math_n(nt, 'MAXIMUM', md.outputs['Value'], 0.0)
        mt_ = math_n(nt, 'MULTIPLY', mx_, mn['gain'])
        st = math_n(nt, 'ADD', st, mt_)
    em = N(nt, 'ShaderNodeEmission')
    tint = mulc(nt, albedo_sock, tuple(d.get('tw_color', (0.55, 0.65, 1.0, 1.0))))
    L(nt, tint, em.inputs['Color'])
    L(nt, st, em.inputs['Strength'])
    return em.outputs[0]


def mat_earth(o, d):
    mt, nt = mk(o.name)
    tc = N(nt, 'ShaderNodeTexCoord')
    bs = N(nt, 'ShaderNodeBsdfPrincipled')
    col = tex_node(nt, d['tex'], True, tc.outputs['UV'])
    oc = tex_node(nt, d['ocean'], False, tc.outputs['UV'])
    land = mulc(nt, col.outputs['Color'], tuple(d.get('land_gain', (0.8, 0.8, 0.8, 1))))
    if d.get('ocean_tex_gain'):
        ocol = mulc(nt, col.outputs['Color'], (d['ocean_tex_gain'],) * 3 + (1,))
    else:
        ocol = tuple(d.get('ocean_color', (0.007, 0.022, 0.058, 1)))
    base = mixc(nt, oc.outputs['Color'], land, ocol)
    geo = N(nt, 'ShaderNodeNewGeometry')
    if d.get('sun_ramp'):
        sf, mu = sun_filter(nt, d['sun_ramp'], geo)
        base_lit = mulc(nt, base, sf)
    else:
        base_lit = base
        mu = None
    L(nt, base_lit, bs.inputs['Base Color'])
    rough = N(nt, 'ShaderNodeMapRange')
    rough.inputs[3].default_value = 0.85
    rough.inputs[4].default_value = d.get('ocean_rough', 0.16)
    L(nt, oc.outputs['Color'], rough.inputs[0])
    L(nt, rough.outputs[0], bs.inputs['Roughness'])
    set_spec(bs, d.get('ocean_spec', 0.5))
    if d.get('height'):
        h = tex_node(nt, d['height'], False, tc.outputs['UV'])
        b = N(nt, 'ShaderNodeBump')
        b.inputs['Strength'].default_value = d.get('bump_strength', 0.5)
        b.inputs['Distance'].default_value = 0.01
        L(nt, h.outputs['Color'], b.inputs['Height'])
        L(nt, b.outputs['Normal'], bs.inputs['Normal'])
    out = N(nt, 'ShaderNodeOutputMaterial')
    shader = bs.outputs[0]
    if mu is not None and (d.get('tw_gain', 0) > 0 or d.get('moon')):
        ad = N(nt, 'ShaderNodeAddShader')
        L(nt, shader, ad.inputs[0])
        L(nt, twilight(nt, base, mu, d), ad.inputs[1])
        shader = ad.outputs[0]
    if d.get('lights'):
        lt = tex_node(nt, d['lights'], False, tc.outputs['UV'])
        spn = N(nt, 'ShaderNodeTexNoise')
        spn.noise_dimensions = '3D'
        spn.inputs['Scale'].default_value = d.get('spark_scale', 2600.0)
        spn.inputs['Detail'].default_value = 2.0
        L(nt, tc.outputs['Object'], spn.inputs['Vector'])
        spr = N(nt, 'ShaderNodeMapRange')
        spr.inputs[1].default_value = 0.48
        spr.inputs[2].default_value = 0.62
        L(nt, spn.outputs['Fac'], spr.inputs[0])
        ltm = N(nt, 'ShaderNodeMapRange')
        ltm.inputs[1].default_value = d.get('lights_lo', 0.35)
        ltm.inputs[2].default_value = d.get('lights_hi', 0.85)
        L(nt, lt.outputs['Color'], ltm.inputs[0])
        lts = math_n(nt, 'MULTIPLY', ltm.outputs[0], spr.outputs[0])
        em = N(nt, 'ShaderNodeEmission')
        em.inputs['Color'].default_value = (1.0, 0.62, 0.28, 1)
        ms = math_n(nt, 'MULTIPLY', lts, d.get('lights_gain', 0.25))
        L(nt, ms.outputs['Value'], em.inputs['Strength'])
        ad = N(nt, 'ShaderNodeAddShader')
        L(nt, shader, ad.inputs[0])
        L(nt, em.outputs[0], ad.inputs[1])
        shader = ad.outputs[0]
    L(nt, shader, out.inputs['Surface'])
    o.data.materials.append(mt)


def mat_cloud(o, d):
    """Cloud shell: low-frequency map from numpy + two 3D noise octaves for km-scale detail."""
    mt, nt = mk(o.name)
    tc = N(nt, 'ShaderNodeTexCoord')
    if d.get('proc'):
        nb = N(nt, 'ShaderNodeTexNoise')
        nb.noise_dimensions = '3D'
        nb.inputs['Scale'].default_value = d.get('s0', 3.2)
        nb.inputs['Detail'].default_value = 7.0
        nb.inputs['Roughness'].default_value = 0.55
        nb.inputs['Distortion'].default_value = 1.1
        L(nt, tc.outputs['Object'], nb.inputs['Vector'])
        base = nb
        base_out = nb.outputs['Fac']
    else:
        base = tex_node(nt, d['tex'], False, tc.outputs['UV'])
        base_out = base.outputs['Color']
    n1 = N(nt, 'ShaderNodeTexNoise')
    n1.noise_dimensions = '3D'
    n1.inputs['Scale'].default_value = d.get('s1', 120.0)
    n1.inputs['Detail'].default_value = 12.0
    n1.inputs['Roughness'].default_value = 0.6
    n1.inputs['Distortion'].default_value = 0.6
    L(nt, tc.outputs['Object'], n1.inputs['Vector'])
    n2 = N(nt, 'ShaderNodeTexNoise')
    n2.noise_dimensions = '3D'
    n2.inputs['Scale'].default_value = d.get('s2', 900.0)
    n2.inputs['Detail'].default_value = 10.0
    n2.inputs['Roughness'].default_value = 0.65
    L(nt, tc.outputs['Object'], n2.inputs['Vector'])
    a1 = math_n(nt, 'SUBTRACT', n1.outputs['Fac'], 0.5)
    a1 = math_n(nt, 'MULTIPLY', a1, d.get('a1', 0.55))
    a2 = math_n(nt, 'SUBTRACT', n2.outputs['Fac'], 0.5)
    a2 = math_n(nt, 'MULTIPLY', a2, d.get('a2', 0.45))
    n3 = N(nt, 'ShaderNodeTexNoise')
    n3.noise_dimensions = '3D'
    n3.inputs['Scale'].default_value = d.get('s3', 5000.0)
    n3.inputs['Detail'].default_value = 8.0
    n3.inputs['Roughness'].default_value = 0.7
    L(nt, tc.outputs['Object'], n3.inputs['Vector'])
    a3 = math_n(nt, 'MULTIPLY', math_n(nt, 'SUBTRACT', n3.outputs['Fac'], 0.5), d.get('a3', 0.3))
    bsum = math_n(nt, 'MULTIPLY', base_out, d.get('base_gain', 1.15))
    x = math_n(nt, 'ADD', bsum, a1)
    x = math_n(nt, 'ADD', x, a2)
    x = math_n(nt, 'ADD', x, a3)
    ramp = N(nt, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = d.get('lo', 0.36)
    ramp.color_ramp.elements[1].position = d.get('hi', 0.66)
    L(nt, x.outputs['Value'], ramp.inputs['Fac'])
    bs = N(nt, 'ShaderNodeBsdfPrincipled')
    ccol = N(nt, 'ShaderNodeRGB')
    ccol.outputs[0].default_value = d.get('color', (0.92, 0.93, 0.95, 1))
    # cloud-top brightness varies (thin/thick, shadowed hollows)
    vb = math_n(nt, 'MULTIPLY_ADD', n2.outputs['Fac'], d.get('vb_amp', 0.9), d.get('vb_off', 0.38))
    ccol_v = mulc(nt, ccol.outputs[0], N_from(nt, vb))
    mu = None
    if d.get('sun_ramp'):
        sf, mu = sun_filter(nt, d['sun_ramp'])
        L(nt, mulc(nt, ccol_v, sf), bs.inputs['Base Color'])
    else:
        L(nt, ccol_v, bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.95
    set_spec(bs, 0.0)
    L(nt, ramp.outputs['Color'], bs.inputs['Alpha'])
    b = N(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = d.get('bump', 0.9)
    b.inputs['Distance'].default_value = 0.004
    L(nt, x.outputs['Value'], b.inputs['Height'])
    L(nt, b.outputs['Normal'], bs.inputs['Normal'])
    out = N(nt, 'ShaderNodeOutputMaterial')
    shader = bs.outputs[0]
    if mu is not None and (d.get('tw_gain', 0) > 0 or d.get('moon')):
        ad = N(nt, 'ShaderNodeAddShader')
        L(nt, shader, ad.inputs[0])
        L(nt, twilight(nt, ccol_v, mu, d), ad.inputs[1])
        # the twilight glow only where the shell is opaque
        tp = N(nt, 'ShaderNodeBsdfTransparent')
        mx = N(nt, 'ShaderNodeMixShader')
        L(nt, ramp.outputs['Color'], mx.inputs[0])
        L(nt, tp.outputs[0], mx.inputs[1])
        L(nt, ad.outputs[0], mx.inputs[2])
        shader = mx.outputs[0]
        # alpha is applied through the mix; neutralise the principled alpha
        bs.inputs['Alpha'].default_value = 1.0
        for lk in list(nt.links):
            if lk.to_socket == bs.inputs['Alpha']:
                nt.links.remove(lk)
    L(nt, shader, out.inputs['Surface'])
    o.data.materials.append(mt)


def mat_ground(o, d):
    """Lunar regolith: Lambert-ish diffuse, albedo mottling + multi-scale bump from 3D noise."""
    mt, nt = mk('ground')
    tc = N(nt, 'ShaderNodeTexCoord')
    sc_ = d.get('scale', 1.0)
    mp = N(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (sc_, sc_, sc_)
    L(nt, tc.outputs['Object'], mp.inputs['Vector'])
    nA = N(nt, 'ShaderNodeTexNoise'); nA.inputs['Scale'].default_value = 4.0; nA.inputs['Detail'].default_value = 8.0
    nB = N(nt, 'ShaderNodeTexNoise'); nB.inputs['Scale'].default_value = 90.0; nB.inputs['Detail'].default_value = 12.0; nB.inputs['Roughness'].default_value = 0.7
    nC = N(nt, 'ShaderNodeTexNoise'); nC.inputs['Scale'].default_value = 900.0; nC.inputs['Detail'].default_value = 6.0; nC.inputs['Roughness'].default_value = 0.75
    for n in (nA, nB, nC):
        n.noise_dimensions = '3D'
        L(nt, mp.outputs['Vector'], n.inputs['Vector'])
    # bump height: broad undulation + mid + fine regolith
    h1 = math_n(nt, 'MULTIPLY', nB.outputs['Fac'], 0.65)
    h2 = math_n(nt, 'MULTIPLY', nC.outputs['Fac'], 0.35)
    hh = math_n(nt, 'ADD', h1, h2)
    b = N(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = d.get('bump', 0.9)
    b.inputs['Distance'].default_value = d.get('bump_dist', 0.01)
    L(nt, hh.outputs['Value'], b.inputs['Height'])
    # albedo mottling
    ramp = N(nt, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = d.get('dark', (0.085, 0.082, 0.080, 1))
    ramp.color_ramp.elements[1].color = d.get('light', (0.21, 0.205, 0.195, 1))
    ramp.color_ramp.elements[0].position = 0.30
    ramp.color_ramp.elements[1].position = 0.72
    mix = math_n(nt, 'ADD', math_n(nt, 'MULTIPLY', nA.outputs['Fac'], 0.6).outputs['Value'],
                 math_n(nt, 'MULTIPLY', nC.outputs['Fac'], 0.4).outputs['Value'])
    L(nt, mix.outputs['Value'], ramp.inputs['Fac'])
    bs = N(nt, 'ShaderNodeBsdfPrincipled')
    L(nt, ramp.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 1.0
    set_spec(bs, 0.0)
    L(nt, b.outputs['Normal'], bs.inputs['Normal'])
    out = N(nt, 'ShaderNodeOutputMaterial')
    L(nt, bs.outputs[0], out.inputs['Surface'])
    o.data.materials.append(mt)


def build_rings(d):
    rin, rout = d['rin'], d['rout']
    nang, nrad = 1440, 6
    a = np.linspace(0, 2 * np.pi, nang, endpoint=False)
    rr = np.linspace(rin, rout, nrad)
    X = (rr[:, None] * np.cos(a)[None, :])
    Y = (rr[:, None] * np.sin(a)[None, :])
    verts = np.stack([X, Y, np.zeros_like(X)], -1).reshape(-1, 3)
    faces = []
    for i in range(nrad - 1):
        for j in range(nang):
            j2 = (j + 1) % nang
            faces.append((i * nang + j, i * nang + j2, (i + 1) * nang + j2, (i + 1) * nang + j))
    me = bpy.data.meshes.new('rings')
    me.from_pydata(verts.tolist(), [], faces)
    me.update()
    uv = me.uv_layers.new(name='UVMap')
    ru = ((np.sqrt((verts[:, :2] ** 2).sum(1)) - rin) / (rout - rin))
    for lp in me.loops:
        uv.data[lp.index].uv = (float(ru[lp.vertex_index]), 0.5)
    o = bpy.data.objects.new('rings', me)
    bpy.context.collection.objects.link(o)
    o.location = d.get('center', (0, 0, 0))
    o.rotation_euler = tuple(math.radians(v) for v in d.get('rot', (0, 0, 0)))
    o.scale = (d.get('radius', 1.0),) * 3
    mt, nt = mk('rings')
    tc = N(nt, 'ShaderNodeTexCoord')
    col = tex_node(nt, d['color'], True, tc.outputs['UV'], ext='EXTEND', interp='Linear')
    al = tex_node(nt, d['alpha'], False, tc.outputs['UV'], ext='EXTEND', interp='Linear')
    diff = N(nt, 'ShaderNodeBsdfDiffuse')
    L(nt, col.outputs['Color'], diff.inputs['Color'])
    tr = N(nt, 'ShaderNodeBsdfTranslucent')
    L(nt, col.outputs['Color'], tr.inputs['Color'])
    inner = N(nt, 'ShaderNodeMixShader')
    inner.inputs[0].default_value = d.get('translucent', 0.12)
    L(nt, diff.outputs[0], inner.inputs[1])
    L(nt, tr.outputs[0], inner.inputs[2])
    tp = N(nt, 'ShaderNodeBsdfTransparent')
    outer = N(nt, 'ShaderNodeMixShader')
    L(nt, al.outputs['Color'], outer.inputs[0])
    L(nt, tp.outputs[0], outer.inputs[1])
    L(nt, inner.outputs[0], outer.inputs[2])
    out = N(nt, 'ShaderNodeOutputMaterial')
    L(nt, outer.outputs[0], out.inputs['Surface'])
    o.data.materials.append(mt)
    o.visible_glossy = False


def build_ground(d):
    V = np.load(d['verts']).astype(np.float32)          # (nu, nv, 3)
    nu, nv = V.shape[:2]
    me = bpy.data.meshes.new('ground')
    me.vertices.add(nu * nv)
    me.vertices.foreach_set('co', V.reshape(-1))
    idx = np.arange(nu * nv).reshape(nu, nv)
    quads = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    nq = quads.shape[0]
    me.loops.add(nq * 4)
    me.polygons.add(nq)
    me.loops.foreach_set('vertex_index', quads.reshape(-1).astype(np.int32))
    me.polygons.foreach_set('loop_start', (np.arange(nq) * 4).astype(np.int32))
    me.polygons.foreach_set('loop_total', np.full(nq, 4, np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(nq, np.bool_))
    me.update(calc_edges=True)
    o = bpy.data.objects.new('ground', me)
    bpy.context.collection.objects.link(o)
    mat_ground(o, d)
    return o


for d in cfg['objects']:
    k = d['kind']
    if k == 'rings':
        build_rings(d)
    elif k == 'ground':
        build_ground(d)
    else:
        o = new_sphere(d.get('name', k), d['center'], d['radius'], d.get('scale', (1, 1, 1)), d.get('rot', (0, 0, 0)),
                       d.get('seg', 256), d.get('rings', 128))
        {'gas': mat_gas, 'rock': mat_rock, 'earth': mat_earth, 'cloud': mat_cloud}[k](o, d)
        if k == 'cloud':
            o.visible_glossy = False

sc.render.filepath = cfg['out'] + '.exr'
bpy.ops.render.render(write_still=True)
im = bpy.data.images.load(cfg['out'] + '.exr')
im.colorspace_settings.name = 'Non-Color'
hh, ww = im.size[1], im.size[0]
buf = np.empty(hh * ww * 4, np.float32)
im.pixels.foreach_get(buf)
arr = np.flipud(buf.reshape(hh, ww, 4))
np.save(cfg['out'], np.ascontiguousarray(arr))
print('SAVED', cfg['out'], arr.shape, float(arr[..., :3].mean()))
