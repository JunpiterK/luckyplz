# -*- coding: utf-8 -*-
import os, math, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib, tex, atmo
from lib import S, W, H, Cam, work, run_blender, norm

PI = math.pi


def _go(cfg, tag, reuse):
    out = work('render_%s.npy' % tag)
    cfg['out'] = out
    if not (reuse and os.path.exists(out)):
        if os.path.exists(out):
            os.remove(out)
        print(run_blender('bl_scene.py', cfg, tag)[-200:])
    return lib.load_render(out)


def _composite_stars(rgba, stars, extra_mask=None):
    a = rgba[..., 3:4]
    m = 1 - a
    if extra_mask is not None:
        m = m * extra_mask[..., None]
    return rgba[..., :3] + stars * m


# ============================================================================ s002 SATURN
SAT_EXP = 1.5


def saturn(sid, quick=False, reuse=False):
    import tex2
    tex2.giant_saturn()
    cpath, apath = tex2.rings2()
    e = math.radians(SAT_E)
    az = math.radians(-35.0)
    d = np.array([math.cos(e) * math.cos(az), math.cos(e) * math.sin(az), math.sin(e)])
    cam = ortho_cam(d, SAT_ROLL, SAT_OW, SAT_CY, SAT_CX)
    left = np.array([math.sin(az), -math.cos(az), 0.0])
    ph, el = math.radians(SAT_PH), math.radians(SAT_EL)
    to_sun = norm(math.cos(el) * (math.cos(ph) * np.array([math.cos(az), math.sin(az), 0]) + math.sin(ph) * left) + np.array([0, 0, math.sin(el)]))
    print('sun elevation over ring plane: %.1f deg' % math.degrees(math.asin(to_sun[2])))
    cfg = dict(w=W * S, h=H * S, samples=96 if quick else 360, denoise=False, adaptive=False,
               camera=cam.blender_dict(), sun=dict(to_sun=to_sun.tolist(), strength=PI * 1.0, angle=0.30),
               objects=[
                   dict(kind='gas', center=[0, 0, 0], radius=1.0, scale=[1, 1, 0.902], rot=[0, 0, SAT_ROT], tex=tex.path('sat3.png'),
                        limb_a=0.62, limb_p=0.5, wrap_w=0.22, wrap_gain=0.15, ambient=0.012, haze_gain=0.30, haze_p=3.5,
                        haze_color=(0.75, 0.72, 0.62, 1), seg=384, rings=192),
                   dict(kind='rings', rin=1.11, rout=2.35, color=cpath, alpha=apath, translucent=0.10),
               ])
    r = _go(cfg, sid, reuse)
    lin = r[..., :3]
    lin = lib.bloom(lin, thresh=0.55, amount=(0.05, 0.04, 0.03))
    st = lib.starfield(2002, n=2600, fmin=0.0015, fmax=0.05, slope=1.1, n_bright=0)
    lum = lib.luma(r[..., :3]) + r[..., 3]
    guard = 1 - lib.smoothstep(0.02, 0.25, lib.blur(lum, 10 * S))
    lin = lin + st * (1 - r[..., 3:4]) * guard[..., None] * 0.5
    lib.finish(lin, sid, exposure=SAT_EXP, vig=0.15, sat=1.0)


SAT_E, SAT_ROLL, SAT_OW, SAT_CY, SAT_CX, SAT_PH, SAT_EL, SAT_ROT = 23.0, -16.0, 3.5, 0.27, 0.5, 58.0, 26.0, 0.0


def ortho_cam(d, roll, ow, cy_frac, cx_frac=0.5):
    """Orthographic camera looking at the origin from direction d (unit); the origin lands at the given
    fraction of the frame (cx from left, cy from top)."""
    c0 = Cam(np.asarray(d) * 60, (0, 0, 0), up=(0, 0, 1), roll=roll, ortho_w=ow, vfov=1.0)
    oh = ow * H / W
    shift = -c0.up * (1 - 2 * cy_frac) * (oh / 2) + c0.right * (1 - 2 * cx_frac) * (ow / 2)
    cam = Cam(np.asarray(d) * 60 + shift, np.asarray(d) * 60 + shift + c0.fwd * 60, up=c0.up, ortho_w=ow, vfov=1.0)
    cam.right, cam.up = c0.right, c0.up
    return cam


def cam_dir(cam, x, y, z):
    """Vector in camera frame (x right, y up, z toward the viewer) -> world."""
    return x * cam.right + y * cam.up - z * cam.fwd


# ============================================================================ s014 JUPITER
def jupiter(sid, quick=False, reuse=False):
    import tex2
    tex2.giant_jupiter(); tex2.io_map(); tex2.europa_map(); tex2.ganymede_map()
    e = math.radians(JUP_E)
    d = np.array([math.cos(e), 0.0, math.sin(e)])      # camera on +X side, spin axis = +Z
    cam = ortho_cam(d, JUP_ROLL, JUP_OW, JUP_CY, JUP_CX)
    s = norm(cam_dir(cam, *JUP_SUN))
    io_p = cam_dir(cam, *JUP_IO)
    eu_p = cam_dir(cam, *JUP_EU)
    ga_p = cam_dir(cam, *JUP_GA)
    cfg = dict(w=W * S, h=H * S, samples=96 if quick else 360, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=s.tolist(), strength=PI, angle=0.45),
               objects=[
                   dict(kind='gas', center=[0, 0, 0], radius=1.0, scale=[1, 1, 0.935], rot=[0, 0, JUP_ROT], tex=tex.path('jup3.png'),
                        limb_a=0.26, limb_p=0.5, wrap_w=0.2, wrap_gain=0.10, ambient=0.09, haze_gain=0.55, haze_p=3.0,
                        haze_color=(0.62, 0.68, 0.80, 1), seg=384, rings=192),
                   dict(kind='rock', name='io', center=io_p.tolist(), radius=0.052, tex=tex.path('io2.png'), rot=[90, 0, 0], seg=96, rings=48),
                   dict(kind='rock', name='europa', center=eu_p.tolist(), radius=0.046, tex=tex.path('europa2.png'), rot=[90, 0, 0], seg=96, rings=48),
                   dict(kind='rock', name='gany', center=ga_p.tolist(), radius=0.040, tex=tex.path('gany2.png'), rot=[90, 0, 0], seg=96, rings=48),
               ])
    r = _go(cfg, sid, reuse)
    lin = lib.bloom(r[..., :3], thresh=0.6, amount=(0.05, 0.04, 0.03))
    st = lib.starfield(2014, n=3000, fmin=0.0015, fmax=0.06, slope=1.1, n_bright=0)
    lum = lib.luma(r[..., :3]) + r[..., 3]
    guard = 1 - lib.smoothstep(0.02, 0.25, lib.blur(lum, 8 * S))
    lin = lin + st * (1 - r[..., 3:4]) * guard[..., None] * 0.6
    lib.finish(lin, sid, exposure=JUP_EXP, vig=0.15)


JUP_E, JUP_ROLL, JUP_OW, JUP_CY, JUP_CX, JUP_EXP = -6.0, -9.0, 2.1, 0.19, 0.5, 0.85
JUP_SUN = (-0.55, 0.30, 0.78)
JUP_IO, JUP_EU, JUP_GA = (-0.80, 0.40, 2.0), (0.62, -1.75, 1.0), (1.3, 0.2, -0.8)
JUP_ROT = -12.0


# ============================================================================ Earth limb helpers
def earth_textures():
    import tex2
    tex.ensure_earth()
    tex2.earth_clouds2()
    return dict(tex=tex.path('tex_sz_earth.png'), ocean=tex.path('tex_sz_earth_ocean.png'),
                height=tex.path('tex_sz_earth_h.png'), lights=tex.path('tex_sz_earth_lights.png'),
                clouds=tex.path('ec2.png'))


def sun_ramp_table(P):
    mus = [0.0, 0.006, 0.012, 0.02, 0.03, 0.045, 0.065, 0.09, 0.12, 0.16, 0.22, 0.3, 0.45, 0.7, 1.0]
    T = atmo.sun_transmittance(mus, P)
    T = T / np.maximum(T[-1][None, :], 1e-6) * np.array([1.0, 0.985, 0.95])[None, :]
    # night side: neutral white so a separate moon lamp lights it with its own colour
    return [(-1.0, 1.0, 1.0, 1.0), (-0.0005, 1.0, 1.0, 1.0)] + [(m, float(t[0]), float(t[1]), float(t[2])) for m, t in zip(mus, T)]


def earth_objects(tx, P, rot, cloud_kw=None, **kw):
    proc = kw.get('proc', False)
    ramp = sun_ramp_table(P)
    ck = dict(lo=0.36, hi=0.66, base_gain=1.0, a1=0.55, a2=0.16, a3=0.0, bump=0.10, s0=2.4, s1=40.0, s2=300.0, vb_amp=0.5, vb_off=0.6, color=(0.80, 0.86, 1.0, 1)) if proc else dict(lo=0.50, hi=0.80, base_gain=1.0, a1=0.28, a2=0.14, a3=0.05, s1=60.0, s2=380.0, s3=2400.0, vb_amp=0.6, vb_off=0.55, bump=0.7)
    ck.update(cloud_kw or {})
    ck.setdefault('bump', 0.9)
    return [
        dict(kind='earth', name='earth', center=[0, 0, 0], radius=1.0, rot=rot, tex=tx['tex'], ocean=tx['ocean'],
             height=tx['height'], lights=tx['lights'], lights_gain=kw.get('lights_gain', 0.2), sun_ramp=ramp, proc=proc,
             tw_gain=kw.get('tw_gain', 0.012), moon=kw.get('moon'), seg=512, rings=256, bump_strength=0.4,
             ocean_tex_gain=kw.get('ocean_tex_gain', 0.0), ocean_rough=kw.get('ocean_rough', 0.16), ocean_spec=kw.get('ocean_spec', 0.5), tw_w=kw.get('tw_w', 0.07)),
        dict(kind='cloud', name='clouds', center=[0, 0, 0], radius=1.0016, rot=rot, tex=tx['clouds'], sun_ramp=ramp,
             tw_gain=kw.get('tw_gain', 0.012), moon=kw.get('moon'), seg=512, rings=256, proc=proc, **ck),
    ]


def sun_disc_layer(cam, to_sun, P, ro_km, size_deg=0.53, half=130, L0=300.0):
    """Linear radiance image (full size) of the sun disc seen through / over the limb: per-pixel visibility
    and reddening from the atmosphere. Only a window around the sun is computed."""
    out = np.zeros((cam.h, cam.w, 3), np.float32)
    x, y = cam.project(cam.pos + to_sun * 1000)
    if not (-half < x < cam.w + half and -half < y < cam.h + half):
        return out, (x, y)
    x0, x1 = int(max(x - half, 0)), int(min(x + half, cam.w))
    y0, y1 = int(max(y - half, 0)), int(min(y + half, cam.h))
    rays = cam.rays(y0, y1)[:, x0:x1].reshape(-1, 3)
    ang = np.degrees(np.arccos(np.clip(rays @ to_sun, -1, 1)))
    rad = size_deg / 2
    prof = (1 - lib.smoothstep(rad * 0.93, rad * 1.04, ang)) * (0.55 + 0.45 * np.sqrt(np.clip(1 - (ang / rad) ** 2, 0, 1)))
    m = prof > 1e-3
    Ls, Ts, hit, hc = atmo.scatter(ro_km, rays[m], to_sun, P, n_view=64, n_light=8)
    val = np.zeros((rays.shape[0], 3))
    val[m] = (prof[m] * (~hit))[:, None] * Ts * L0
    out[y0:y1, x0:x1] = val.reshape(y1 - y0, x1 - x0, 3)
    return out, (x, y)


# ============================================================================ s008 ORBITAL SUNRISE
def sunrise(sid, quick=False, reuse=False):
    R, hkm = 6371.0, 440.0
    P = atmo.default_params()
    tx = earth_textures()
    cam_u = np.array([0.0, 0.0, 1 + hkm / R])
    dip = math.degrees(math.acos(R / (R + hkm)))
    VF = SUN_VF

    def build(alpha_d, pitch_d):
        ph = math.radians(pitch_d)
        look = cam_u + np.array([0.0, math.cos(ph), math.sin(ph)])
        cm = Cam(cam_u, look, up=(0, 0, 1), vfov=VF, roll=SUN_ROLL)
        eps = math.radians(-dip + SUN_ABOVE)
        al = math.radians(alpha_d)
        s = norm([math.sin(al) * math.cos(eps), math.cos(al) * math.cos(eps), math.sin(eps)])
        return cm, s, look

    from scipy.optimize import fsolve

    def resid(v):
        cm, s, _ = build(*v)
        x, y = cm.project(cm.pos + s * 100)
        return [x / (W * S) - SUN_PIX[0], y / (H * S) - SUN_PIX[1]]
    sol_ = fsolve(resid, [20.0, -dip - 5.0])
    cam, to_sun, look = build(*sol_)
    print('sun solve: az %.1f pitch %.1f (dip %.1f)' % (sol_[0], sol_[1], dip))
    cfg = dict(w=W * S, h=H * S, samples=70 if quick else 200, denoise=True, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI, angle=0.5, color=(1.0, 1.0, 1.0)),
               fill=dict(strength=MOON_FILL, to_light=norm(norm([to_sun[0], to_sun[1], 0.0]) * 0.86 + np.array([0, 0, 0.5])).tolist(), color=(0.80, 0.84, 0.98)))
    cfg['camera']['near'] = 0.02
    cfg['camera']['far'] = 20.0
    cfg['objects'] = earth_objects(tx, P, rot=[SUN_TILT, 0, SUN_LON], cloud_kw=dict(s1=90.0, s2=900.0, s3=5000.0, a1=0.34, a2=0.14, a3=0.025, lo=0.50, hi=0.72, bump=0.45),
                                   moon=None, proc=False, lights_gain=SUN_LIGHTS, ocean_tex_gain=0.25, ocean_rough=0.6, ocean_spec=0.02, tw_w=0.1)
    r = _go(cfg, sid, reuse)
    # ---- atmosphere (half horizontal resolution, then widened)
    camh = Cam(cam_u, look, up=(0, 0, 1), vfov=VF, roll=SUN_ROLL, w=W, h=H * S)
    ro_km = cam_u * R
    key = work('atmo_%s.npz' % sid)
    if (reuse or os.environ.get('LP_ATMO')) and os.path.exists(key):
        z = np.load(key); L, T, hit, hc = z['L'], z['T'], z['hit'], z['hc']
    else:
        rays = camh.rays()
        L, T, hit, hc = atmo.scatter(ro_km, rays.reshape(-1, 3), to_sun, P, n_view=96 if not quick else 48, n_light=12 if not quick else 8)
        np.savez(key, L=L, T=T, hit=hit, hc=hc)
    def up(a, c):
        a = a.reshape(H * S, W, c) if c > 1 else a.reshape(H * S, W)
        im = np.stack([np.asarray(Image.fromarray(a[..., k].astype(np.float32), 'F').resize((W * S, H * S), Image.BICUBIC)) for k in range(c)], -1) if c > 1 else             np.asarray(Image.fromarray(a.astype(np.float32), 'F').resize((W * S, H * S), Image.BILINEAR))
        return im
    L = up(L, 3); T = up(T, 3); hc = up(hc, 1)
    hitm = up(hit.astype(np.float32), 1)
    # airglow: thin green layer ~95 km and a dim red/orange one ~250 km seen edge-on above the limb
    ag = (0.010 * np.exp(-((hc - 96.0) / 3.0) ** 2))[..., None] * np.array([0.25, 1.0, 0.45])
    ag = ag * (1 - hitm[..., None])
    surf = r[..., :3] * T * AG_SURF_GAIN
    # stars (only where the ray goes to space), dimmed by the atmosphere
    st = lib.starfield(2008, n=9000, fmin=0.003, fmax=0.6, slope=1.2, n_bright=4)
    sundisc, (sx, sy) = sun_disc_layer(cam, to_sun, P, ro_km)
    lin = surf + L + ag
    cf = np.clip(lib.luma(r[..., :3]) / 0.015, 0, 1.6)[..., None]
    lin = lin + lib.blur(L, 45 * S) * cf * hitm[..., None] * SUN_GLOW
    glare = lib.luma(L) + lib.luma(sundisc) * 0.02
    stars_mask = (1 - hitm[..., None]) * T * np.exp(-lib.blur(glare, 4 * S) * 3.0)[..., None]
    lin = lin + st * stars_mask * 3.0
    lin = lin + sundisc
    # starburst on the sun
    if 0 < sx < W * S and 0 < sy < H * S:
        psf_img = np.zeros_like(lin)
        lib.psf_add(psf_img, sx, sy, SUN_FLUX, np.array([1.0, 0.78, 0.55], np.float32), halo=1.2, halo_r=14.0, spike_len=130.0, angle=0.35, core=1.6)
        lin = lin + psf_img
    lin = lib.bloom(lin, thresh=1.5, sigmas=(2, 8, 30), amount=(0.04, 0.03, 0.02))
    lib.finish(lin, sid, exposure=SUN_EXP, vig=0.18, sat=1.05)


SUN_ROLL, SUN_AZ, SUN_TILT, SUN_LON = -22.0, 8.0, 90.0, float(os.environ.get("SUN_LON", 20.0))
SUN_VF = 100.0
SUN_GLOW = 0.7
SUN_ABOVE, SUN_PIX = 0.12, (0.70, 0.40)
SUN_LIGHTS = 1.5
AG_SURF_GAIN, SUN_FLUX, SUN_EXP, MOON_FILL = 1.0, 200.0, 1.75, 1.3

SCENES = {'s002': saturn, 's014': jupiter, 's008': sunrise}


# ============================================================================ s016 EARTHRISE
def earthrise(sid, quick=False, reuse=False):
    R = 6371.0
    P = atmo.default_params()
    tx = earth_textures()
    V = tex.lunar_ground(curv_r=RC)
    vpath = work('ground_verts.npy')
    if not os.path.exists(vpath):
        np.save(vpath, V)
    VF = 42.0
    dip = math.degrees(math.acos(RC / (RC + 1.0)))
    pitch = -math.radians(dip - ER_HORIZON_BELOW)
    cam_pos = np.array([0.0, 0.0, 1.0])
    look = cam_pos + np.array([0.0, math.cos(pitch), math.sin(pitch)])
    cam = Cam(cam_pos, look, up=(0, 0, 1), vfov=VF, roll=ER_ROLL)
    dE = cam.ray_at(*ER_EPIX)
    ang_r = math.radians(ER_EANG)
    DE = 200.0
    rE = DE * math.sin(ang_r)
    sel = math.radians(ER_SEL)
    best = None
    for sd in np.arange(-179, 0, 1.0):
        saz = math.radians(sd)
        ts = norm([math.sin(saz) * math.cos(sel), math.cos(saz) * math.cos(sel), math.sin(sel)])
        lit = 50 * (1 + float(np.dot(ts, -dE)))
        if best is None or abs(lit - ER_LIT) < best[0]:
            best = (abs(lit - ER_LIT), ts, sd)
    to_sun = best[1]
    print('sun azimuth %.0f' % best[2])
    phase = float(np.dot(to_sun, -dE))
    print('earth lit fraction %.0f%%' % (50 * (1 + phase)))
    ecen = (cam_pos + dE * DE)
    objs = earth_objects(tx, P, rot=[ER_TILT, 0, ER_LON], lights_gain=0.0, tw_gain=0.03, ocean_tex_gain=0.30, ocean_rough=0.45, ocean_spec=0.28, tw_w=0.14)
    for o in objs:
        o['center'] = ecen.tolist()
        o['radius'] = rE * (1.0016 if o['kind'] == 'cloud' else 1.0)
    objs.append(dict(kind='ground', verts=vpath, scale=14.0, dark=(0.085, 0.083, 0.081, 1), light=(0.22, 0.215, 0.205, 1)))
    cfg = dict(w=W * S, h=H * S, samples=60 if quick else 180, denoise=True, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI, angle=0.5), objects=objs,
               fill=dict(strength=PI * ER_FILL, to_light=dE.tolist(), color=(0.62, 0.74, 1.0)))
    cfg['camera']['near'] = 0.05
    cfg['camera']['far'] = 2000.0
    r = _go(cfg, sid, reuse)
    lin = r[..., :3].copy()
    # thin atmosphere rim + haze on the Earth disc (analytic, window around the disc)
    D_km = R / math.sin(ang_r)
    ro_km = -dE * D_km
    ex, ey = cam.project(cam.pos + dE * 100)
    rpx = ang_r / math.radians(VF) * cam.h * 1.0
    half = int(rpx * 1.45)
    x0, x1 = int(max(ex - half, 0)), int(min(ex + half, cam.w))
    y0, y1 = int(max(ey - half, 0)), int(min(ey + half, cam.h))
    rays = cam.rays(y0, y1)[:, x0:x1]
    sh = rays.shape[:2]
    key = work('atmo_%s.npz' % sid)
    if (reuse or os.environ.get('LP_ATMO')) and os.path.exists(key):
        z = np.load(key); L, T, hit = z['L'], z['T'], z['hit']
    else:
        L, T, hit, hc = atmo.scatter(ro_km, rays.reshape(-1, 3), to_sun, P, n_view=64 if not quick else 40, n_light=10)
        np.savez(key, L=L, T=T, hit=hit)
    L = L.reshape(sh + (3,)); T = T.reshape(sh + (3,))
    sub = lin[y0:y1, x0:x1]
    alpha = r[y0:y1, x0:x1, 3:4]
    lin[y0:y1, x0:x1] = sub * T + L * ER_ATM_GAIN
    # keep the ground and sky free of the Earth haze: haze only counts where the ray is near the Earth
    st = lib.starfield(2016, n=1800, fmin=0.0012, fmax=0.05, slope=1.1, n_bright=0)
    lin = lin + st * (1 - r[..., 3:4]) * 0.8
    lin = lib.bloom(lin, thresh=0.5, sigmas=(2, 8, 26), amount=(0.07, 0.06, 0.04))
    lib.finish(lin, sid, exposure=ER_EXP, vig=0.16, sat=1.05)


RC = 8.0
ER_FILL = 0.035
ER_HORIZON_BELOW, ER_ROLL, ER_EPIX, ER_EANG = 8.4, -12.0, (0.60, 0.27), 7.0
ER_LIT, ER_SEL, ER_TILT, ER_LON, ER_ATM_GAIN, ER_EXP = 62.0, 12.0, 20.0, float(os.environ.get('ER_LON', -10.0)), 1.15, 1.9
SCENES['s016'] = earthrise
