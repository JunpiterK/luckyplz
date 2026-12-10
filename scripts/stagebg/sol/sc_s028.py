# -*- coding: utf-8 -*-
"""s028 IO OVER JUPITER. Perspective view from ~45 Io radii: Io (volcanic mottled sulphur terrain, paterae,
Pele red ring, a dome plume on the limb) in front of the cloud bands of a huge Jupiter whose limb curves
across the upper 60 %. Both bodies lit by one sun from the lower right."""
import os, sys, math
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_solA as A
from lib_solA import W, H, S, PI, fbm, sstep, blob, ll_grid

VER = 'v3'
HR = 24.0
IO_R = 0.02548
JUP_D = 6.9               # camera -> Jupiter centre (Jupiter radii)
IO_D = 0.65               # camera -> Io
VFOV = 28.0
JUP_PIX = (0.50, 0.318)
IO_PIX = (0.70, 0.235)
SUN_CAM = (0.86, -0.22, 0.42)
EXPO = 1.0


def io_maps():
    pa, ph = A.tpath('io_%s_a.png' % VER), A.tpath('io_%s_h.png' % VER)
    if os.path.exists(pa) and os.path.exists(ph):
        return pa, ph
    shape = (2048, 4096)
    h_, w_ = shape
    lat, lon = ll_grid(shape)
    sf = lambda f0, o, sd, g=0.55, low=(1024, 2048): A.sfbm(shape, f0, o, g, sd, low)
    rs = np.random.default_rng(2801)
    n1, n2 = sf(2.4, 6, 1), sf(7.0, 6, 2)
    # sulphur / SO2 frost / orange sulphur allotropes mottled at several scales (big patches survive at ~1 px per 2 deg)
    frost = sstep(0.48, 0.66, 0.55 * n1 + 0.45 * n2)
    org = sstep(0.50, 0.68, sf(3.2, 6, 4))
    pale = sstep(0.45, 0.70, sf(6.0, 5, 5))
    brn = sstep(0.62, 0.76, sf(4.5, 6, 14))
    yel = np.array([0.90, 0.78, 0.34], np.float32)
    cream = np.array([0.95, 0.93, 0.80], np.float32)
    ocher = np.array([0.82, 0.48, 0.17], np.float32)
    green = np.array([0.70, 0.74, 0.36], np.float32)
    dbrn = np.array([0.30, 0.19, 0.10], np.float32)
    alb = yel[None, None, :] * np.ones(shape + (1,), np.float32)
    alb = alb * (1 - pale[..., None] * 0.6) + green[None, None, :] * pale[..., None] * 0.6
    alb = alb * (1 - org[..., None] * 0.75) + ocher[None, None, :] * org[..., None] * 0.75
    alb = alb * (1 - frost[..., None] * 0.88) + cream[None, None, :] * frost[..., None] * 0.88
    alb = alb * (1 - brn[..., None] * 0.7) + dbrn[None, None, :] * brn[..., None] * 0.7
    pol = sstep(55, 85, np.abs(lat))
    alb = alb * (1 - pol[..., None] * 0.55) + np.array([0.42, 0.28, 0.17], np.float32) * pol[..., None] * 0.55
    alb = alb * (0.78 + 0.44 * sf(30.0, 4, 6, 0.55))[..., None]
    hgt = np.zeros(shape, np.float32)
    rid = 1 - np.abs(sf(12.0, 6, 7, 0.55) - 0.5) * 2
    prov = sstep(0.55, 0.72, sf(3.0, 3, 8))
    mt = np.clip(rid - 0.55, 0, 1) * prov
    hgt += mt * 40.0

    def window(la, lo, rad):
        ext = rad
        y0 = max(0, int((90 - (la + ext)) / 180 * h_)); y1 = min(h_, int((90 - (la - ext)) / 180 * h_) + 1)
        xe = min(180.0, ext / max(math.cos(math.radians(min(abs(la) + ext, 80))), 0.2))
        xs = np.arange(int((lo - xe + 180) / 360 * w_), int((lo + xe + 180) / 360 * w_) + 1)
        ys = np.arange(y0, y1)
        return ys, np.mod(xs, w_), lat[ys][:, np.mod(xs, w_)], ((lon[0][np.mod(xs, w_)] - lo + 180) % 360 - 180)[None, :] + lo

    def volcano(la, lo, r, dark=1.0, halo=3.0, red=1.0, white=1.0, shape_amp=0.35, seed=0):
        ys, xs, latw, lonw = window(la, lo, r * halo * 2.6 + 1.0)
        d = A.gc_deg(latw, lonw, la, lo)
        ang = np.arctan2(latw - la, (lonw - lo) * math.cos(math.radians(la)))
        rr = np.random.default_rng(seed)
        wob = 1.0 + shape_amp * sum(rr.uniform(0.3, 1) * np.cos(k * ang + rr.uniform(0, 6.28)) / k for k in (2, 3, 4, 5, 7, 9))
        dn = d / (r * np.maximum(wob, 0.35))
        floor = 1 - sstep(0.85, 1.0, dn)
        out = (1 - sstep(halo, halo * 2.4, dn)) * (dn > 1)
        rg = (1 - sstep(halo * 0.5, halo, dn)) * (dn > 0.95)
        ix = np.ix_(ys, xs)
        a = alb[ix]
        a = a * (1 - 0.33 * white * out[..., None]) + np.array([0.95, 0.94, 0.86], np.float32) * 0.33 * white * out[..., None]
        a = a * (1 - 0.7 * red * rg[..., None]) + np.array([0.74, 0.25, 0.10], np.float32) * 0.7 * red * rg[..., None]
        a = a * (1 - floor[..., None] * dark) + np.array([0.15, 0.10, 0.07], np.float32) * floor[..., None] * dark * 0.85
        alb[ix] = a
        hgt[ix] += -6.0 * floor + 2.5 * np.exp(-((dn - 1.04) / 0.08) ** 2)

    # Pele: huge red oval, dark lava lake inside; Loki, Prometheus, Tvashtar, Amirani
    volcano(-19, -105, 5.0, dark=1.0, halo=5.0, red=1.0, white=0.4, seed=11)
    ys, xs, latw, lonw = window(-19, -105, 34)
    d = A.gc_deg(latw, lonw, -19, -105)
    ix = np.ix_(ys, xs)
    ring = np.exp(-((d - 21.0) / 4.5) ** 2)
    a = alb[ix]
    a = a * (1 - 0.62 * ring[..., None]) + np.array([0.80, 0.28, 0.10], np.float32) * 0.62 * ring[..., None]
    inner = (d < 20) * (1 - sstep(14, 20, d)) * 0.0
    alb[ix] = a
    volcano(13, 52, 6.0, dark=1.0, halo=1.5, red=0.5, white=0.6, shape_amp=0.5, seed=13)
    volcano(-1.5, -153, 3.0, dark=1.0, halo=5.0, red=0.7, white=1.0, seed=14)
    volcano(63, -122, 3.5, dark=1.0, halo=4.0, red=0.9, white=0.8, seed=15)
    volcano(24, -114, 3.0, dark=1.0, halo=3.0, red=0.8, white=0.7, seed=16)
    volcano(-38, 15, 4.0, dark=0.95, halo=3.5, red=0.8, white=0.8, shape_amp=0.5, seed=17)
    volcano(33, -170, 3.5, dark=0.95, halo=3.5, red=0.6, white=0.9, shape_amp=0.5, seed=18)
    for k in range(60):
        la = math.degrees(math.asin(rs.uniform(-0.95, 0.95))); lo = rs.uniform(-180, 180)
        volcano(la, lo, rs.uniform(1.0, 4.2) ** 1.0, dark=rs.uniform(0.7, 1.0), halo=rs.uniform(1.8, 5.0),
                red=rs.uniform(0.2, 1.0), white=rs.uniform(0.3, 1.0), shape_amp=rs.uniform(0.2, 0.55), seed=100 + k)
    # lava flows: thin dark meandering lines from a few vents
    flow = np.zeros(shape, np.float32)
    for k in range(14):
        la = math.degrees(math.asin(rs.uniform(-0.8, 0.8))); lo = rs.uniform(-180, 180)
        ang0 = rs.uniform(0, 6.28)
        for j in range(220):
            ang0 += rs.normal(0, 0.16)
            la += math.sin(ang0) * 0.14
            lo += math.cos(ang0) * 0.14 / max(0.3, math.cos(math.radians(la)))
            yy = int((90 - la) / 180 * h_) % h_; xx = int((lo + 180) / 360 * w_) % w_
            flow[max(yy - 1, 0):yy + 2, xx] = 1.0
    from scipy import ndimage as _ndi
    flow = np.clip(_ndi.gaussian_filter(flow, 1.6) * 6.0, 0, 1)
    alb = alb * (1 - 0.3 * flow[..., None]) + np.array([0.22, 0.14, 0.08], np.float32) * 0.3 * flow[..., None]
    hgt += A.fine_relief(shape, 21, 1.1) + (sf(50.0, 4, 22, 0.55, (1024, 2048)) - 0.5) * 6.0
    g = fbm(shape, 900, 3, 0.5, 23) - 0.5
    alb = alb * (1 + 0.07 * g[..., None] * np.cos(np.radians(lat))[..., None])
    A.save_rgb(np.clip(alb, 0, 1), 'io_%s_a.png' % VER)
    A.save_h16(hgt, 'io_%s_h.png' % VER, HR)
    return pa, ph


def jup_map():
    import tex2
    tex2.path = A.tpath                    # keep caches in our own folder
    return tex2.giant_jupiter(shape=(2048, 4096), seed=741, steps=44, name='jupA.png', grs_lon=150.0)


def plume(shape_hw, cx, cy, rpx, theta, height, seed=5, n=420000, color=(0.55, 0.72, 1.0)):
    """Dome plume rising from the limb point at screen angle theta (radians, ccw from +x, y up).
    Returns a linear RGB image (additive)."""
    h, w = shape_hw
    rs = np.random.default_rng(seed)
    u = np.array([math.cos(theta), -math.sin(theta)])               # screen (x right, y down): outward direction
    v = np.array([math.sin(theta), math.cos(theta)])
    p0 = np.array([cx, cy]) + u * rpx
    spd = rs.uniform(0.55, 1.0, n) ** 0.5
    alpha = np.radians(rs.uniform(25, 88, n))
    vz, vh = spd * np.sin(alpha), spd * np.cos(alpha)
    T = 2 * vz / 1.0
    t = rs.random(n) ** 0.8 * T
    z = vz * t - 0.5 * t * t
    rho = vh * t
    phi = rs.uniform(0, 2 * PI, n)
    lat_ = rho * np.cos(phi)
    sc = height / 0.5                                               # max apex of z with g=1,v=1 is 0.5
    pos = p0[None, :] + u[None, :] * (z * sc)[:, None] + v[None, :] * (lat_ * sc)[:, None]
    wgt = (1.0 / (1.0 + 2.5 * z / 0.5)) * (0.6 + 0.4 * np.abs(np.cos(phi)))
    img = np.zeros((h, w), np.float32)
    xi = np.clip(pos[:, 0].astype(int), 0, w - 1); yi = np.clip(pos[:, 1].astype(int), 0, h - 1)
    np.add.at(img, (yi, xi), wgt.astype(np.float32))
    from scipy import ndimage as ndi
    sharp = ndi.gaussian_filter(img, 1.6 * S)
    soft = ndi.gaussian_filter(img, 6.0 * S)
    out = (sharp * 1.0 + soft * 3.0)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    inside = ((xx - cx) ** 2 + (yy - cy) ** 2) < rpx * rpx * 1.0
    out = out * (~inside)
    return out[..., None] * np.array(color, np.float32)[None, None, :]


def render(sid):
    import lib
    pa, ph = io_maps()
    jt = jup_map()
    cam = lib.Cam((0, 0, 0), (1, 0, 0), up=(0, 0, 1), vfov=VFOV, roll=0.0)
    rJ = cam.ray_at(*JUP_PIX)
    rI = cam.ray_at(*IO_PIX)
    cJ = rJ * JUP_D
    cI = rI * IO_D
    to_sun = A.norm(SUN_CAM[0] * cam.right + SUN_CAM[1] * cam.up - SUN_CAM[2] * cam.fwd)
    rotJ = A.orient(cam, 20.0, 6.0, -13.0, toward=-rJ)
    rotI = A.orient(cam, -95.0, 8.0, 20.0, toward=-rI)
    bsI = A.bump_strength(4096, HR, IO_R, 1.0)
    cfg = dict(w=W * S, h=H * S, samples=200, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI * 1.0, angle=0.28),
               objects=[
                   dict(kind='gas', center=cJ.tolist(), radius=1.0, scale=[1, 1, 0.935], rot=rotJ, tex=jt,
                        limb_a=0.30, limb_p=0.5, wrap_w=0.18, wrap_gain=0.07, ambient=0.0, haze_gain=0.50, haze_p=3.0,
                        haze_color=(0.60, 0.66, 0.78, 1), seg=512, rings=256),
                   dict(kind='rock', name='io', center=cI.tolist(), radius=IO_R, tex=pa, bump=ph, bump_strength=bsI,
                        bump_dist=1.0, rot=rotI, seg=384, rings=192, rough=0.9, spec=0.06),
               ])
    cfg['camera']['near'] = 0.05
    cfg['camera']['far'] = 100.0
    r = A.run_bl(cfg, sid)
    lin = r[..., :3].copy()
    # Io's limb plume (blue-white SO2 dome) on the upper right limb, where the sun still grazes it
    ix, iy = cam.project(cI)
    ipx = IO_R / IO_D / math.tan(math.radians(VFOV) / 2) * (H * S) / 2 * 1.0
    pl = plume((H * S, W * S), ix, iy, ipx, math.radians(62), ipx * 0.75, n=260000)
    lin = lin + pl * 0.011
    lin = lib.bloom(lin, thresh=0.7, amount=(0.05, 0.04, 0.03))
    st = A.stars(2028, n=3200, fmin=0.003, fmax=0.12, slope=1.15, n_bright=2)
    guard = A.star_guard(r[..., 3], lin, r=8)
    lin = lin + st * (1 - np.clip(r[..., 3:4], 0, 1)) * guard[..., None] * 2.6
    A.finish(lin, sid, exposure=EXPO, vig=0.15, sat=0.92)
