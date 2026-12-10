# -*- coding: utf-8 -*-
"""lib_solB.py - helpers private to batch solB (s062 s068 s071 s078 s084 s087 s092 s098).

  N3                  3-D value noise with random per-octave rotations (seamless on a sphere)
  sphere_dirs()       unit vectors of an equirectangular grid (z = polar axis, like Blender's UV sphere)
  craters()           power-law crater population + painter on an equirect height map / on mesh vertices
  save_gray16/rgb8    texture writers (16-bit height maps keep bump shading smooth)
  run_bl()            runs sol/bl_scene.py patched with extra shader kinds (surf, gas2, rim, mesh) on the GPU
  ortho_cam()         orthographic camera that puts the origin at a chosen frame fraction
  finish_lin()        stars + bloom + tonemap through lib.finish
"""
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lib  # noqa: E402
from lib import S, W, H, Cam, norm, luma, smoothstep, blur  # noqa: E402

F32 = np.float32
WORKB = os.path.join(lib.OUTDIR, 'work', 'solB')
TEXB = os.path.join(WORKB, 'tex')
os.makedirs(TEXB, exist_ok=True)


def wp(*p):
    d = os.path.join(WORKB, *p[:-1]) if len(p) > 1 else WORKB
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, p[-1])


def tp(name):
    return os.path.join(TEXB, name)


# =================================================================== noise
class N3:
    def __init__(self, seed, n=64):
        rng = np.random.default_rng(seed)
        self.n = n
        self.t = rng.random((n, n, n)).astype(F32)
        self.rots, self.offs = [], []
        for _ in range(16):
            q, _r = np.linalg.qr(rng.normal(size=(3, 3)))
            self.rots.append(q.astype(F32))
            self.offs.append((rng.random(3) * 40).astype(F32))

    def value(self, p):
        n = self.n
        m = n - 1
        i = np.floor(p)
        f = (p - i).astype(F32)
        i = i.astype(np.int32)
        u = f * f * f * (f * (f * 6 - 15) + 10)
        x0, y0, z0 = i[:, 0] & m, i[:, 1] & m, i[:, 2] & m
        x1, y1, z1 = (x0 + 1) & m, (y0 + 1) & m, (z0 + 1) & m
        t = self.t
        ux, uy, uz = u[:, 0], u[:, 1], u[:, 2]
        c00 = t[x0, y0, z0] * (1 - ux) + t[x1, y0, z0] * ux
        c10 = t[x0, y1, z0] * (1 - ux) + t[x1, y1, z0] * ux
        c01 = t[x0, y0, z1] * (1 - ux) + t[x1, y0, z1] * ux
        c11 = t[x0, y1, z1] * (1 - ux) + t[x1, y1, z1] * ux
        c0 = c00 * (1 - uy) + c10 * uy
        c1 = c01 * (1 - uy) + c11 * uy
        return c0 * (1 - uz) + c1 * uz

    def fbm(self, p, octaves=6, f0=1.0, lac=2.0, gain=0.5, ridged=False, chunk=1500000):
        """p (...,3). returns (...) roughly in 0..1, centred on 0.5."""
        shp = p.shape[:-1]
        P = p.reshape(-1, 3).astype(F32)
        out = np.zeros(P.shape[0], F32)
        for a in range(0, P.shape[0], chunk):
            q0 = P[a:a + chunk]
            acc = np.zeros(q0.shape[0], F32)
            amp, tot, fr = 1.0, 0.0, f0
            for k in range(octaves):
                q = (q0 @ self.rots[k % 16].T) * fr + self.offs[k % 16]
                v = self.value(q)
                if ridged:
                    v = 1.0 - np.abs(2 * v - 1)
                acc += amp * v
                tot += amp
                amp *= gain
                fr *= lac
            out[a:a + chunk] = acc / tot
        return out.reshape(shp)


def sphere_dirs(h, w):
    lat = (0.5 - (np.arange(h) + 0.5) / h) * math.pi
    lon = ((np.arange(w) + 0.5) / w - 0.5) * 2 * math.pi
    cl = np.cos(lat)[:, None]
    return np.stack([cl * np.cos(lon)[None, :], cl * np.sin(lon)[None, :], np.broadcast_to(np.sin(lat)[:, None], (h, w))], -1).astype(F32)


def fnoise2(shape, seed, beta=2.4, lmin=2.0, lmax=None, aniso=(1.0, 1.0)):
    h, w = shape
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None] * aniso[0]
    fx = np.fft.rfftfreq(w)[None, :] * aniso[1]
    f = np.sqrt(fy * fy + fx * fx)
    amp = np.zeros_like(f)
    m = f > 0
    amp[m] = f[m] ** (-beta / 2.0)
    if lmax:
        amp[f < 1.0 / lmax] = 0
    amp[f > 1.0 / max(lmin, 2.0)] = 0
    x = np.fft.irfft2(amp * np.exp(1j * rng.uniform(0, 2 * np.pi, f.shape)), s=(h, w))
    return (x / (x.std() + 1e-12)).astype(F32)


# =================================================================== craters
def crater_population(seed, n, rho_min, rho_max, slope=2.0):
    """angular radii (rad) with a steep cumulative power law N(>rho) ~ rho^-slope, random centres on the sphere."""
    rng = np.random.default_rng(seed)
    u = rng.uniform(0, 1, n)
    rho = rho_min * (1 - u * (1 - (rho_min / rho_max) ** slope)) ** (-1.0 / slope)
    z = rng.uniform(-1, 1, n)
    lon = rng.uniform(-math.pi, math.pi, n)
    lat = np.arcsin(z)
    age = rng.uniform(0, 1, n)          # 0 oldest, 1 freshest
    return lat, lon, rho, age


def _prof(r, rho, fresh, complex_at=0.07):
    """height of a crater of angular radius rho at r = d/rho. Units: radians of arc (multiply by body radius)."""
    D = 2 * rho
    hr = 0.05 * D * (0.5 + 0.5 * fresh)
    if rho < complex_at:
        depth = 0.22 * D * (0.45 + 0.55 * fresh)
        ins = hr - (hr + depth) * (1 - np.clip(r, 0, 1) ** 2.2)
    else:
        depth = 0.09 * D ** 0.8 * (0.5 + 0.5 * fresh)
        wall = smoothstep(0.55, 1.0, r)
        ins = -depth + (hr + depth) * wall ** 1.5 + 0.35 * depth * np.exp(-(r / 0.12) ** 2)
    out = hr * np.maximum(r, 1.0) ** -3.0
    return np.where(r < 1.0, ins, out)


def paint_craters_equirect(hmap, lat, lon, rho, age, ext=2.4, erode=True):
    """paints craters (oldest first) on an equirect float32 height map; handles the lon wrap and poles."""
    h, w = hmap.shape
    order = np.argsort(age)
    deg_per_row = math.pi / h
    for k, i in enumerate(order):
        la, lo, rr, ag = lat[i], lon[i], rho[i], age[i]
        e = rr * (ext if rr > 0.006 else 1.7)
        r0 = int((0.5 - (la + e) / math.pi) * h)
        r1 = int((0.5 - (la - e) / math.pi) * h) + 2
        r0, r1 = max(r0, 0), min(r1, h)
        if r0 >= r1:
            continue
        cl = max(math.cos(la), 1e-3)
        dlon = e / cl
        if dlon >= math.pi or abs(la) + e > math.pi / 2 - 1e-3:
            cols = np.arange(w)
        else:
            c0 = int((lo - dlon) / (2 * math.pi) * w + w / 2)
            c1 = int((lo + dlon) / (2 * math.pi) * w + w / 2) + 2
            cols = np.arange(c0, c1) % w
        lat_r = (0.5 - (np.arange(r0, r1) + 0.5) / h) * math.pi
        lon_c = ((cols + 0.5) / w - 0.5) * 2 * math.pi
        cla = np.cos(lat_r)[:, None]
        cd = np.sin(lat_r)[:, None] * math.sin(la) + cla * math.cos(la) * np.cos(lon_c[None, :] - lo)
        d = np.arccos(np.clip(cd, -1, 1))
        th = np.arctan2(np.sin(lon_c[None, :] - lo) * cla, np.cos(la) * np.sin(lat_r)[:, None] - math.sin(la) * cla * np.cos(lon_c[None, :] - lo))
        wob = 1 + 0.05 * np.sin(3 * th + i) + 0.03 * np.sin(5 * th + 2.1 * i)
        r = d / (rr * wob)
        z = _prof(r, rr, ag).astype(F32)
        patch = hmap[r0:r1][:, cols]
        base = float(patch[patch.shape[0] // 2, patch.shape[1] // 2])
        wgt = (1 - smoothstep(0.85, 1.05, r)).astype(F32)
        new = patch * (1 - wgt) + (base + z) * wgt + z * (1 - wgt)
        hmap[r0:r1, cols[:, None].T if False else cols] = new
        if erode and k % 400 == 399:
            pass
    return hmap


def mesh_craters(dirs, lat, lon, rho, age, ext=2.2):
    """radial displacement (radians of arc) of unit vectors `dirs` (n,3) from a crater list."""
    disp = np.zeros(len(dirs), np.float64)
    order = np.argsort(age)
    for i in order:
        c = np.array([math.cos(lat[i]) * math.cos(lon[i]), math.cos(lat[i]) * math.sin(lon[i]), math.sin(lat[i])])
        dot = dirs @ c
        e = rho[i] * ext
        m = dot > math.cos(min(e, math.pi))
        if not m.any():
            continue
        d = np.arccos(np.clip(dot[m], -1, 1))
        # out-of-round outline from the direction around the centre
        up = np.array([0, 0, 1.0]) if abs(c[2]) < 0.9 else np.array([1.0, 0, 0])
        t1 = np.cross(c, up); t1 /= np.linalg.norm(t1)
        t2 = np.cross(c, t1)
        v = dirs[m]
        th = np.arctan2(v @ t2, v @ t1)
        wob = 1 + 0.06 * np.sin(3 * th + i) + 0.04 * np.sin(5 * th + 2.3 * i)
        r = d / (rho[i] * wob)
        z = _prof(r, rho[i], age[i])
        base = disp[m]
        wgt = 1 - smoothstep(0.85, 1.05, r)
        disp[m] = base * (1 - wgt) + (np.median(base) + z) * wgt + z * (1 - wgt)
    return disp


def icosphere(subdiv):
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
         (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    v = np.array(v, np.float64)
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    f = np.array(f, np.int64)
    for _ in range(subdiv):
        edges = {}
        verts = [v]
        nv = len(v)
        newf = []
        cache = {}
        va = v[f[:, 0]]; vb = v[f[:, 1]]; vc = v[f[:, 2]]

        def mid(a, b):
            key = (min(a, b), max(a, b))
            return key
        keys = np.sort(np.stack([np.concatenate([f[:, 0], f[:, 1], f[:, 2]]), np.concatenate([f[:, 1], f[:, 2], f[:, 0]])], 1), axis=1)
        uk, inv = np.unique(keys, axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        mv = v[uk[:, 0]] + v[uk[:, 1]]
        mv /= np.linalg.norm(mv, axis=1, keepdims=True)
        nf = len(f)
        m01 = inv[:nf] + nv
        m12 = inv[nf:2 * nf] + nv
        m20 = inv[2 * nf:] + nv
        v = np.concatenate([v, mv])
        f = np.concatenate([
            np.stack([f[:, 0], m01, m20], 1), np.stack([f[:, 1], m12, m01], 1),
            np.stack([f[:, 2], m20, m12], 1), np.stack([m01, m12, m20], 1)])
    return v, f


# =================================================================== textures
def save_gray16(path, a01):
    a = np.clip(a01, 0, 1)
    Image.fromarray((a * 65535 + 0.5).astype(np.uint16)).save(path)


def save_rgb8(path, rgb01):
    Image.fromarray((np.clip(rgb01, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(path)


def smooth_noise_img(shape, seed, **kw):
    return fnoise2(shape, seed, **kw)


# =================================================================== cameras
def ortho_cam(d, roll, ow, cy_frac, cx_frac=0.5, up=(0, 0, 1)):
    c0 = Cam(np.asarray(d, np.float64) * 60, (0, 0, 0), up=up, roll=roll, ortho_w=ow, vfov=1.0)
    oh = ow * H / W
    shift = -c0.up * (1 - 2 * cy_frac) * (oh / 2) + c0.right * (1 - 2 * cx_frac) * (ow / 2)
    cam = Cam(np.asarray(d, np.float64) * 60 + shift, np.asarray(d, np.float64) * 60 + shift + c0.fwd * 60, up=c0.up, ortho_w=ow, vfov=1.0)
    cam.right, cam.up = c0.right, c0.up
    return cam


def cam_dir(cam, x, y, z):
    """camera-frame vector (x right, y up, z toward the viewer) -> world"""
    return x * cam.right + y * cam.up - z * cam.fwd


# =================================================================== Blender
EXTRA = r'''
# ---------------------------------------------------------------- solB extras
def _noise(nt, vec, scale, detail=6.0, rough=0.55, dist=0.0):
    n = N(nt, 'ShaderNodeTexNoise')
    n.noise_dimensions = '3D'
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    n.inputs['Distortion'].default_value = dist
    L(nt, vec, n.inputs['Vector'])
    return n.outputs['Fac']


def _mapped(nt, vec, sx, sy, sz):
    mp = N(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (sx, sy, sz)
    L(nt, vec, mp.inputs['Vector'])
    return mp.outputs['Vector']


def _pits(nt, vec, scale, density, depth, seed_off=0.0):
    """micro craters: voronoi cells, a random fraction of them carry a bowl with a raised rim"""
    mp = N(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale, scale, scale)
    mp.inputs['Location'].default_value = (seed_off, seed_off * 0.7, seed_off * 1.3)
    L(nt, vec, mp.inputs['Vector'])
    v = N(nt, 'ShaderNodeTexVoronoi')
    v.voronoi_dimensions = '3D'
    v.feature = 'F1'
    v.inputs['Scale'].default_value = 1.0
    v.inputs['Randomness'].default_value = 1.0
    L(nt, mp.outputs['Vector'], v.inputs['Vector'])
    sc_ = N(nt, 'ShaderNodeSeparateColor')
    L(nt, v.outputs['Color'], sc_.inputs['Color'])
    mask = math_n(nt, 'GREATER_THAN', sc_.outputs['Red'], 1.0 - density)
    rad = math_n(nt, 'MULTIPLY_ADD', sc_.outputs['Green'], 0.28, 0.20)
    t = math_n(nt, 'DIVIDE', v.outputs['Distance'], rad)
    t = math_n(nt, 'MINIMUM', t, 1.6)
    bowl = math_n(nt, 'SUBTRACT', math_n(nt, 'MULTIPLY', t, t), 1.0)            # -1 at centre .. 0 at rim
    bowl = math_n(nt, 'MINIMUM', bowl, 0.0)
    rim = math_n(nt, 'MULTIPLY', math_n(nt, 'EXPONENT', math_n(nt, 'MULTIPLY', math_n(nt, 'MULTIPLY', math_n(nt, 'SUBTRACT', t, 1.05), math_n(nt, 'SUBTRACT', t, 1.05)), -18.0)), 0.30)
    h = math_n(nt, 'ADD', bowl, rim)
    h = math_n(nt, 'MULTIPLY', h, depth)
    return math_n(nt, 'MULTIPLY', h, mask)


def mat_surf(o, d):
    mt, nt = mk(o.name)
    tc = N(nt, 'ShaderNodeTexCoord')
    obj = tc.outputs['Object']
    bs = N(nt, 'ShaderNodeBsdfPrincipled')
    if d.get('tex'):
        col = tex_node(nt, d['tex'], True, tc.outputs['UV'], ext='EXTEND').outputs['Color']
    else:
        rgb = N(nt, 'ShaderNodeRGB')
        rgb.outputs[0].default_value = tuple(d.get('color', (0.3, 0.3, 0.3, 1)))
        col = rgb.outputs[0]
    for sc_, amp, *rest in d.get('grain', []):
        n = _noise(nt, obj, sc_, 8.0, 0.6)
        f = math_n(nt, 'MULTIPLY_ADD', n, 2 * amp, 1 - amp)
        col = mulc(nt, col, N_from(nt, f))
    if d.get('tint'):
        col = mulc(nt, col, tuple(d['tint']))
    L(nt, col, bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = d.get('rough', 0.9)
    set_spec(bs, d.get('spec', 0.05))
    hs = None

    def add_h(a, b):
        return b if a is None else math_n(nt, 'ADD', a, b)
    if d.get('bump'):
        ht = tex_node(nt, d['bump'], False, tc.outputs['UV'], ext='EXTEND')
        hs = add_h(hs, math_n(nt, 'MULTIPLY', ht.outputs['Color'], d.get('bump_gain', 1.0)))
    for sc_, amp, *rest in d.get('noise_bump', []):
        v = _mapped(nt, obj, *(rest[0] if rest else (1, 1, 1)))
        n = _noise(nt, v, sc_, 10.0, 0.62)
        hs = add_h(hs, math_n(nt, 'MULTIPLY', math_n(nt, 'SUBTRACT', n, 0.5), amp))
    for i, (sc_, dens, depth) in enumerate(d.get('pits', [])):
        hs = add_h(hs, _pits(nt, obj, sc_, dens, depth, 3.7 * (i + 1)))
    if hs is not None:
        b = N(nt, 'ShaderNodeBump')
        b.inputs['Strength'].default_value = d.get('bump_strength', 1.0)
        b.inputs['Distance'].default_value = d.get('bump_dist', 0.02)
        L(nt, hs, b.inputs['Height'])
        L(nt, b.outputs['Normal'], bs.inputs['Normal'])
    shader = bs.outputs[0]
    if d.get('emit'):
        et = tex_node(nt, d['emit'], True, tc.outputs['UV'], ext='EXTEND')
        geo = N(nt, 'ShaderNodeNewGeometry')
        dl = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], SUNV)
        day = math_n(nt, 'MULTIPLY_ADD', dl.outputs['Value'], d.get('day_k', 3.0), 0.5, clamp=True)
        nm = d.get('emit_night', 0.2)
        fac = math_n(nt, 'MULTIPLY_ADD', day, 1.0 - nm, nm)
        st = math_n(nt, 'MULTIPLY', fac, d.get('emit_strength', 4.0))
        em = N(nt, 'ShaderNodeEmission')
        L(nt, et.outputs['Color'], em.inputs['Color'])
        L(nt, st, em.inputs['Strength'])
        ad = N(nt, 'ShaderNodeAddShader')
        L(nt, shader, ad.inputs[0]); L(nt, em.outputs[0], ad.inputs[1])
        shader = ad.outputs[0]
    out = N(nt, 'ShaderNodeOutputMaterial')
    L(nt, shader, out.inputs['Surface'])
    o.data.materials.append(mt)


def mat_gas2(o, d):
    """mat_gas plus anisotropic noise detail multiplying the albedo (fine filaments the texture lacks)."""
    mt, nt = mk(o.name)
    tc = N(nt, 'ShaderNodeTexCoord')
    col = tex_node(nt, d['tex'], True, tc.outputs['UV'], ext='EXTEND').outputs['Color']
    obj = tc.outputs['Object']
    for sxy, sz, amp, dd in d.get('detail', []):
        v = _mapped(nt, obj, sxy, sxy, sz)
        n = _noise(nt, v, 1.0, 5.0, 0.6, dd)
        f = math_n(nt, 'MULTIPLY_ADD', n, 2 * amp, 1 - amp)
        col = mulc(nt, col, N_from(nt, f))
    geo = N(nt, 'ShaderNodeNewGeometry')
    mu = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], geo.outputs['Incoming'])
    mu_c = math_n(nt, 'MAXIMUM', mu.outputs['Value'], 0.0)
    mup = math_n(nt, 'POWER', mu_c, d.get('limb_p', 0.55))
    ld = math_n(nt, 'MULTIPLY_ADD', mup, 1 - d.get('limb_a', 0.62), d.get('limb_a', 0.62))
    albedo = mulc(nt, col, N_from(nt, ld))
    diff = N(nt, 'ShaderNodeBsdfDiffuse')
    L(nt, albedo, diff.inputs['Color'])
    dl = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], SUNV)
    dd2 = math_n(nt, 'MULTIPLY', dl.outputs['Value'], dl.outputs['Value'])
    ex = math_n(nt, 'EXPONENT', math_n(nt, 'MULTIPLY', dd2, -1.0 / (d.get('wrap_w', 0.20) ** 2)))
    em_s = math_n(nt, 'ADD', math_n(nt, 'MULTIPLY', ex, d.get('wrap_gain', 0.14)), d.get('ambient', 0.0))
    em = N(nt, 'ShaderNodeEmission')
    L(nt, albedo, em.inputs['Color'])
    L(nt, em_s, em.inputs['Strength'])
    add = N(nt, 'ShaderNodeAddShader')
    L(nt, diff.outputs[0], add.inputs[0]); L(nt, em.outputs[0], add.inputs[1])
    shader = add.outputs[0]
    if d.get('haze_gain'):
        om = math_n(nt, 'SUBTRACT', 1.0, mu_c)
        hz = math_n(nt, 'POWER', om, d.get('haze_p', 4.0))
        lit = math_n(nt, 'MINIMUM', math_n(nt, 'MAXIMUM', math_n(nt, 'MULTIPLY_ADD', dl.outputs['Value'], 1.0, d.get('haze_lit_b', 0.15)), 0.0), 1.0)
        hs = math_n(nt, 'MULTIPLY', math_n(nt, 'MULTIPLY', hz, lit), d['haze_gain'])
        he = N(nt, 'ShaderNodeEmission')
        he.inputs['Color'].default_value = tuple(d.get('haze_color', (0.62, 0.70, 0.85, 1.0)))
        L(nt, hs, he.inputs['Strength'])
        ad2 = N(nt, 'ShaderNodeAddShader')
        L(nt, shader, ad2.inputs[0]); L(nt, he.outputs[0], ad2.inputs[1])
        shader = ad2.outputs[0]
    out = N(nt, 'ShaderNodeOutputMaterial')
    L(nt, shader, out.inputs['Surface'])
    o.data.materials.append(mt)


def mat_rim(o, d):
    """Atmosphere shell. glow(b) with b = impact parameter of the ray in planet radii:
    outside the disc exp(-(b-1)/hs), inside the disc c*b^q (haze brightening toward the limb); lit by the sun."""
    mt, nt = mk(o.name)
    geo = N(nt, 'ShaderNodeNewGeometry')
    mu = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], geo.outputs['Incoming'])
    mu_a = math_n(nt, 'ABSOLUTE', mu.outputs['Value'])
    s2 = math_n(nt, 'SUBTRACT', 1.0, math_n(nt, 'MULTIPLY', mu_a, mu_a))
    b = math_n(nt, 'MULTIPLY', math_n(nt, 'SQRT', math_n(nt, 'MAXIMUM', s2, 0.0)), d['shell'])
    hs = d.get('hs', 0.02)
    outside = math_n(nt, 'EXPONENT', math_n(nt, 'MULTIPLY', math_n(nt, 'SUBTRACT', b, 1.0), -1.0 / hs))
    inside = math_n(nt, 'MULTIPLY', math_n(nt, 'POWER', math_n(nt, 'MINIMUM', b, 1.0), d.get('q', 8.0)), d.get('inside', 0.25))
    sel = math_n(nt, 'GREATER_THAN', b, 1.0)
    glow = math_n(nt, 'ADD', math_n(nt, 'MULTIPLY', sel, outside), math_n(nt, 'MULTIPLY', math_n(nt, 'SUBTRACT', 1.0, sel), inside))
    # the shell point's own normal tells where the ray is relative to the sun: use the surface point on the sun side
    dl = vmath(nt, 'DOT_PRODUCT', geo.outputs['Normal'], SUNV)
    lit = math_n(nt, 'MULTIPLY_ADD', dl.outputs['Value'], d.get('lit_k', 1.2), d.get('lit_b', 0.35), clamp=True)
    fac = math_n(nt, 'MULTIPLY', math_n(nt, 'MULTIPLY', glow, lit), d.get('gain', 1.0), clamp=True)
    fac = math_n(nt, 'MULTIPLY', fac, math_n(nt, 'SUBTRACT', 1.0, geo.outputs['Backfacing']))
    em = N(nt, 'ShaderNodeEmission')
    em.inputs['Color'].default_value = tuple(d.get('color', (0.4, 0.6, 1.0, 1)))
    em.inputs['Strength'].default_value = d.get('boost', 1.0)
    tr = N(nt, 'ShaderNodeBsdfTransparent')
    mx = N(nt, 'ShaderNodeMixShader')
    L(nt, fac, mx.inputs[0]); L(nt, tr.outputs[0], mx.inputs[1]); L(nt, em.outputs[0], mx.inputs[2])
    out = N(nt, 'ShaderNodeOutputMaterial')
    L(nt, mx.outputs[0], out.inputs['Surface'])
    o.data.materials.append(mt)
    o.visible_glossy = False
    o.visible_shadow = False


def build_mesh(d):
    z = np.load(d['npz'])
    V = z['v'].astype(np.float32)
    F = z['f'].astype(np.int32)
    me = bpy.data.meshes.new(d.get('name', 'rock'))
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', V.reshape(-1))
    nf = len(F)
    me.loops.add(nf * 3)
    me.polygons.add(nf)
    me.loops.foreach_set('vertex_index', F.reshape(-1))
    me.polygons.foreach_set('loop_start', (np.arange(nf) * 3).astype(np.int32))
    me.polygons.foreach_set('loop_total', np.full(nf, 3, np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(nf, np.bool_))
    me.update(calc_edges=True)
    o = bpy.data.objects.new(d.get('name', 'rock'), me)
    bpy.context.collection.objects.link(o)
    o.location = d['center']
    o.rotation_mode = 'XYZ'
    o.rotation_euler = tuple(math.radians(a) for a in d.get('rot', (0, 0, 0)))
    s = d.get('radius', 1.0)
    sc3 = d.get('scale', (1, 1, 1))
    o.scale = (s * sc3[0], s * sc3[1], s * sc3[2])
    mat_surf(o, d)
    return o


def _kind_gas2(d):
    o = new_sphere(d.get('name', 'gas2'), d['center'], d['radius'], d.get('scale', (1, 1, 1)), d.get('rot', (0, 0, 0)), d.get('seg', 256), d.get('rings', 128))
    mat_gas2(o, d)


def _kind_surf(d):
    o = new_sphere(d.get('name', 'surf'), d['center'], d['radius'], d.get('scale', (1, 1, 1)), d.get('rot', (0, 0, 0)), d.get('seg', 256), d.get('rings', 128))
    mat_surf(o, d)


def _kind_rim(d):
    o = new_sphere(d.get('name', 'rim'), d['center'], d['radius'] * d['shell'], (1, 1, 1), (0, 0, 0), 192, 96)
    mat_rim(o, d)


EXTRA_KINDS = {'gas2': _kind_gas2, 'surf': _kind_surf, 'rim': _kind_rim, 'mesh': build_mesh}
'''


def _patched_script():
    src = open(os.path.join(HERE, 'bl_scene.py'), encoding='utf-8').read()
    marker = "for d in cfg['objects']:\n    k = d['kind']\n    if k == 'rings':"
    assert marker in src
    new = EXTRA + "\nfor d in cfg['objects']:\n    k = d['kind']\n    if k in EXTRA_KINDS:\n        EXTRA_KINDS[k](d)\n    elif k == 'rings':"
    return src.replace(marker, new)


def run_bl(cfg, tag, timeout=2400):
    import json
    script = wp('bl_solB.py')
    code = _patched_script()
    if not os.path.exists(script) or open(script, encoding='utf-8').read() != code:
        open(script, 'w', encoding='utf-8').write(code)
    out = wp('render_%s.npy' % tag)
    cfg = dict(cfg)
    cfg['out'] = out
    cp = wp('cfg_%s.json' % tag)
    json.dump(cfg, open(cp, 'w'))
    cmd = [lib.BLENDER, '-b', '--factory-startup', '-P', script, '--', cp]
    for attempt in range(2):
        if os.path.exists(out):
            os.remove(out)
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        if os.path.exists(out) and r.returncode == 0:
            print((r.stdout or '')[-160:].strip(), flush=True)
            return np.load(out).astype(F32)
        sys.stderr.write((r.stdout or '')[-2500:] + (r.stderr or '')[-1800:])
    raise RuntimeError('blender failed for ' + tag)


QUICK = os.environ.get('SOLB_QUICK') == '1'


def cached_bl(cfg, tag):
    """SOLB_REUSE=1 reuses the last Blender render of this tag (composite-only iterations)."""
    out = wp('render_%s.npy' % tag)
    if os.environ.get('SOLB_REUSE') == '1' and os.path.exists(out):
        return np.load(out).astype(F32)
    return run_bl(cfg, tag)


# =================================================================== finishing
def starlayer(seed, n=2600, fmin=0.0015, fmax=0.05, slope=1.1, n_bright=0):
    return lib.starfield(seed, n=n, fmin=fmin, fmax=fmax, slope=slope, n_bright=n_bright)


FILL = {  # sid -> (tint rgb, haze amplitude, star gain, seed)
    's062': ((0.45, 0.36, 0.30), 0.030, 1.8, 6201),
    's068': ((0.25, 0.45, 0.60), 0.075, 1.5, 6801),
    's084': ((0.20, 0.35, 0.60), 0.028, 1.8, 8401),
}


def lower_fill(lin, sid):
    cfg = FILL.get(sid)
    if cfg is None:
        return lin
    tint, amp, sg, seed = cfg
    h2, w2 = lin.shape[:2]
    lum = lib.luma(lin)
    empty = 1 - lib.smoothstep(0.004, 0.05, lib.blur(lum, 6 * S))
    rows = np.linspace(0, 1, h2, dtype=F32)[:, None]
    wl = 0.30 + 0.70 * lib.smoothstep(0.35, 0.85, rows)
    xx = np.linspace(0, 1, w2, dtype=F32)[None, :]
    p = np.stack([np.broadcast_to(xx * 2.2, (h2, w2)), np.broadcast_to(rows * 4.4, (h2, w2)), np.full((h2, w2), 0.5, F32)], -1)
    n1 = N3(seed).fbm(p, 6, 1.0, gain=0.55)
    n2 = N3(seed + 1).fbm(p * 2.7 + 3.0, 5, 1.0, gain=0.55)
    hz = np.clip((0.7 * n1 + 0.3 * n2) - 0.40, 0, None) * 2.2
    band = np.exp(-(((xx - 0.5) * 1.1 + (rows - 0.78) * 0.7) / 0.22) ** 2)
    haze = (hz * (0.35 + 0.9 * band)) ** 1.3 * amp
    st = starlayer(seed + 2, n=3200, fmin=0.0012, fmax=0.10, slope=1.15)
    out = lin + haze[..., None] * np.array(tint, F32)[None, None, :] * (wl * empty)[..., None]
    out = out + st * (empty * (0.6 + 0.4 * wl))[..., None] * sg
    return out.astype(F32)


def finish_lin(lin, sid, **kw):
    lin = lower_fill(lin, sid)
    return lib.finish(lin, sid, **kw)


def mean_luma_rows(sid):
    a = np.asarray(Image.open(os.path.join(lib.OUTDIR, sid + '.png')).convert('RGB')).astype(np.float32) / 255
    return luma(a)
