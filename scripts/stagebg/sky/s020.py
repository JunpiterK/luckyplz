"""s020 MOONRISE OVER CLOUDS - warm procedural moon + moonlit cumulus sea (real 3D heightfield with SSS in Blender)."""
import os
import numpy as np
from skylib import *
from terrain import Layer, persp_axes, build_mesh
from moon import moon_disk
from common import *
import blrun

SID = "s020"
F0, PITCH = 1500.0, 9.1
CAM_H = 2300.0
MOON_AZ, MOON_EL, MOON_RAD = 9.0, 21.0, 4.6      # degrees
CLOUD_BASE = 120.0


def cam_for(scale):
    return Cam(1200, 2400, F0, PITCH).scaled(scale)


def moon_dir():
    az, el = np.deg2rad(MOON_AZ), np.deg2rad(MOON_EL)
    return np.array([np.sin(az) * np.cos(el), np.cos(az) * np.cos(el), np.sin(el)])


def moon_px(cam):
    """pixel centre + radius of the moon in camera pixels (pinhole, pitched)"""
    d = moon_dir()
    p = cam.pitch
    # camera basis: forward = (0, cos p, sin p), up = (0, -sin p, cos p), right = x
    fwd = np.array([0, np.cos(p), np.sin(p)])
    up = np.array([0, -np.sin(p), np.cos(p)])
    z = d @ fwd
    x = d[0] / z * cam.f
    y = (d @ up) / z * cam.f
    return cam.W / 2 + x, cam.H / 2 - y, np.tan(np.deg2rad(MOON_RAD)) * cam.f


def sky_rows(cam):
    """elevation (rad) of every row (centre column)"""
    y = np.arange(cam.H, dtype=F32)
    return np.deg2rad(PITCH) + np.arctan((cam.H / 2 - y) / cam.f)


def make_plate(cam):
    W, H = cam.W, cam.H
    el = sky_rows(cam)
    e = np.clip(el / np.deg2rad(70), 0, 1)
    # deep blue zenith -> steel blue -> peach at the horizon
    zen = np.array([0.0016, 0.0036, 0.011], F32)
    mid = np.array([0.011, 0.019, 0.045], F32)
    hor = np.array([0.100, 0.105, 0.155], F32)
    t1 = np.clip(1 - e / 0.55, 0, 1) ** 1.2
    t2 = np.clip(1 - e / 0.10, 0, 1) ** 2.2
    row = zen[None] * (1 - t1[:, None]) + mid[None] * t1[:, None]
    row = row * (1 - t2[:, None]) + hor[None] * t2[:, None]
    base = np.repeat(row.T[:, :, None], W, 2).astype(F32)
    # moon halo (additive; the disc itself is pasted after tone-matching)
    mx, my, mr = moon_px(cam)
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    r = np.hypot(xx - mx, yy - my) / mr
    halo = 0.030 * np.exp(-np.maximum(r - 1, 0) / 1.2) + 0.012 * np.exp(-np.maximum(r - 1, 0) / 6.0) + 0.0035 * np.exp(-r / 22.0)
    halo = halo * (r > 0.9)
    base = base + halo[None] * np.array([1.0, 0.82, 0.58], F32)[:, None, None]
    fade = lambda y: np.clip((cam.horizon_row - y) / (0.30 * H), 0, 1) ** 1.5
    st = sky_stars(cam, 31, n_faint=int(60000 * W * H / (1200 * 2400)), slope=2.3, fmin=0.008, fmax=1.0, horizon_fade=fade,
                   bright=[(0.14, 0.09, 0.45), (0.82, 0.16, 0.35), (0.90, 0.40, 0.25)], spike_n=2)
    st = st * np.exp(-r / 5.0)[None].clip(0, 1) * 0 + st * (1 - np.exp(-(r / 2.2) ** 2))[None]
    return dict(base=base.astype(F32), stars=st.astype(F32))


def cloud_noise(shape, res, seed, waves, gains, power=0.85):
    """sum of billow octaves (1-|n|)^power, one band per wavelength in metres"""
    acc = np.zeros(shape, F32)
    for i, (wl, g) in enumerate(zip(waves, gains)):
        n = fnoise(shape, 0.0, seed + 11 * i, fmin=res / (wl * 1.35), fmax=res / (wl * 0.75))
        n = n / max(float(n.std()), 1e-6)
        b = (np.abs(np.clip(n, -2.4, 2.4)) / 2.4) ** power
        acc += g * b
    return acc


def make_clouds():
    seed = 900
    # coarse global layer
    res_c, nx, ny = 40.0, 1800, 1800
    x0c, y0c = -36000.0, 0.0
    shape = (ny, nx)
    big = fnoise(shape, 2.3, seed, fmin=res_c / 30000.0, fmax=res_c / 6000.0)
    big = big / float(big.std())
    mask = smoothstep(-1.5, 0.7, big)
    det = cloud_noise(shape, res_c, seed + 5, [4800, 2400, 1200, 560, 270, 130], [1.0, 0.85, 0.65, 0.42, 0.25, 0.12])
    det = det / det.max()
    det = ndi.gaussian_filter(1 - np.exp(-2.6 * det), 1.0)
    det = det / det.max()
    hc = CLOUD_BASE + 1250.0 * (0.30 + 0.70 * mask) * det ** 1.25
    # fine near layer built from the same coarse field + detail
    res_f = 3.2
    fx0, fx1, fy0, fy1 = -2400.0, 2400.0, 40.0, 7000.0
    nxf, nyf = int((fx1 - fx0) / res_f), int((fy1 - fy0) / res_f)
    shp = (nyf, nxf)
    Xg = (fx0 + np.arange(nxf, dtype=F32) * res_f)
    Yg = (fy0 + np.arange(nyf, dtype=F32) * res_f)
    ci = (Xg - x0c) / res_c
    cj = (Yg - y0c) / res_c
    coords = np.stack(np.meshgrid(cj, ci, indexing="ij"))
    # domain-warped coarse sample so billows look curled
    wx = fnoise(shp, 2.2, seed + 40, fmin=res_f / 900.0, fmax=res_f / 120.0)
    wy = fnoise(shp, 2.2, seed + 41, fmin=res_f / 900.0, fmax=res_f / 120.0)
    coords = coords + np.stack([wy, wx]) * (60.0 / res_c) * np.array([1, 1], F32)[:, None, None]
    base_f = ndi.map_coordinates(hc, coords, order=1, mode="nearest")
    fine = cloud_noise(shp, res_f, seed + 60, [300, 150, 75, 38], [1.0, 0.7, 0.4, 0.2])
    fine = fine / fine.max()
    amp = 80.0 * smoothstep(0.0, 1.0, (base_f - CLOUD_BASE) / 400.0 + 0.25)
    tap = smoothstep(0, 220, Yg[:, None] - fy0 + 0) * 0 + 1.0
    edge = np.minimum(np.minimum(np.arange(nxf)[None, :], nxf - 1 - np.arange(nxf)[None, :]) * res_f,
                      (nyf - 1 - np.arange(nyf)[:, None]) * res_f)
    w = smoothstep(0, 400.0, edge)
    hf = base_f + (amp * (fine - 0.45)) * w + 0.0 * tap
    hf = ndi.gaussian_filter(hf, 2.2)
    col_c = np.full(hc.shape + (3,), 0.80, F32)
    col_f = np.full(hf.shape + (3,), 0.80, F32)
    aux_c = np.zeros(hc.shape + (3,), F32)
    aux_f = np.zeros(hf.shape + (3,), F32)
    Lc = Layer(hc.astype(F32), x0c, y0c, res_c, col_c, aux_c, name="cc")
    Lf = Layer(hf.astype(F32), fx0, fy0, res_f, col_f, aux_f, name="cf")
    ys_, s_ = persp_axes(35.0, 68000.0, 1100, 0.55, 0.0032)
    P, col, aux = build_mesh([Lc, Lf], ys_, s_, floor=CLOUD_BASE - 40.0)
    return dict(P=P, col=col, aux=aux)


def cloud_cfg(cam, samples):
    d = moon_dir()
    return dict(size=[cam.W, cam.H], f=cam.f, pitch=PITCH, cam_h=CAM_H, samples=samples, billow=1,
                box=[-45000, 45000, 150, 110000, 120, 1900], z0=120.0, z1=1900.0,
                cov_scale=1 / 4200.0, body_scale=1 / 420.0, fine_scale=1 / 60.0, v1_scale=1 / 1500.0, v2_scale=1 / 440.0, v3_scale=1 / 150.0, squash=1.5,
                sigma=0.07, aniso=0.35, thr0=0.375, thr_h=0.38, erode=0.30, dens_gain=18.0, cov_gain=0.9,
                vol_bounces=2, step_rate=1.0, floor=0,
                sky_zenith=[0.0016, 0.0036, 0.011], sky_mid=[0.006, 0.0105, 0.026], sky_horizon=[0.05, 0.05, 0.08], sky_gain=0.5,
                sun=dict(dir=[float(d[0]), float(d[1]), float(d[2])], color=[1.0, 0.90, 0.74], strength=16.0, angle=1.2))


def cloud_haze(cam, rgba, plate, length_m=45000.0, strength=1.0, col=(0.095, 0.100, 0.150)):
    """distance haze for the deck: per-row range to the cloud plane, blend toward the horizon glow"""
    H, W = cam.H, cam.W
    el = sky_rows(cam)                                   # radians, per row
    ang = np.maximum(-el, 0.004)
    d = (CAM_H - 600.0) / np.tan(ang)
    T = np.exp(-d / length_m).astype(F32)[None, :, None]
    a = np.clip(rgba[..., 3], 0, 1)[None]
    rgb = rgba[..., :3].transpose(2, 0, 1)
    hz = np.array(col, F32)[:, None, None]
    # haze replaces the cloud colour with horizon glow and eventually turns the layer into the glow itself
    cl = rgb * T + hz * (1 - T) * a * strength
    # gaps in the deck show a lower, shadowed, blue-grey cloud floor (never the star sky)
    below = (el < 0).astype(F32)[None, :, None]
    mott = 0.80 + 0.25 * fnoise((H, W), 2.4, 77, fmin=1 / (0.5 * W), fmax=1 / 40.0, aniso=(2.0, 1.0))
    floorc = np.array([0.0105, 0.0150, 0.030], F32)[:, None, None] * mott[None] * (0.55 + 0.45 * T)
    hzf = hz * (1 - T) * 0.8
    backg = plate * (1 - below) + (floorc + hzf) * below
    return cl + (1 - a) * backg


def run(scale=0.5, redo=(), samples=64):
    cam = cam_for(scale)
    pl = cached(SID, "plate_%g" % scale, redo, lambda: make_plate(cam))
    plate = pl["base"] + pl["stars"]
    cfg = cloud_cfg(cam, samples)
    bl = cached(SID, "bl_%g" % scale, redo, lambda: dict(rgba=blrun.render_clouds(SID, cfg, "cl")))
    rgba = bl["rgba"]
    lin = cloud_haze(cam, rgba, plate)
    H = cam.H
    yy = np.arange(H, dtype=F32) / H
    lin = lin * (1 - 0.70 * smoothstep(0.66, 1.0, yy) ** 0.9)[None, :, None]
    lin = bloom(lin, 0.05, sigmas=(4 * scale * 2, 14 * scale * 2, 44 * scale * 2))
    return lin, cam


def paste_moon(lin, cam, exposure, peak=1.5):
    mx, my, mr = moon_px(cam)
    R = int(round(mr))
    rgb, al = moon_disk(R, seed=7, ss=3)
    l = luma(rgb)
    lm = float(l[al > 0.5].mean())
    rgb = rgb * (np.maximum(l / lm, 1e-3) ** 0.9)[None] * np.array([1.0, 0.945, 0.85], F32)[:, None, None]
    scale = peak / max(float(rgb.max()), 1e-6) / exposure
    n = 2 * R
    x0, y0 = int(round(mx)) - R, int(round(my)) - R
    ys0, xs0 = max(y0, 0), max(x0, 0)
    ys1, xs1 = min(y0 + n, cam.H), min(x0 + n, cam.W)
    sub = (slice(ys0 - y0, ys1 - y0), slice(xs0 - x0, xs1 - x0))
    a = al[sub]
    out = lin.copy()
    reg = out[:, ys0:ys1, xs0:xs1]
    out[:, ys0:ys1, xs0:xs1] = reg * (1 - a)[None] + rgb[:, sub[0], sub[1]] * scale * a[None]
    return out


if __name__ == "__main__":
    import sys
    scale = float(sys.argv[1]) if len(sys.argv) > 1 else 0.5
    redo = set(sys.argv[2].split(",")) if len(sys.argv) > 2 and sys.argv[2] else set()
    lin, cam = run(scale, redo)
    ex = auto_expose_hue(lin, 0.12, white_mix=0.25)
    lin = paste_moon(lin, cam, ex, peak=float(os.environ.get("MOON_PEAK", "1.15")))
    enc, ex = finish(lin, SID, target=0.12, exposure=ex, white_mix=0.25)
    print("exposure", ex, "->", save_master(enc, SID))
