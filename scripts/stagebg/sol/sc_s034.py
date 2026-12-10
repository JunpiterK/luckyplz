# -*- coding: utf-8 -*-
"""s034 SATURN BACKLIT. Camera in Saturn's shadow, Sun hidden just behind the planet. Analytic render:
 * rings through exact ring-plane ray intersection; brightness = forward-scattered sunlight through a layer
   of optical depth tau,  (tau/mu) * exp(-tau/mu) -> dense B ring is dark, thin C ring / Cassini Division glow;
 * the planet's cylindrical shadow darkens the ring part in front of the disc;
 * G and E dust rings as diffuse glow, thin sunlit atmosphere rim on the planet, Earth as a pale dot.
Optical depths are read from the family's ringlet model (rings2 strip) so the structure is the proven one."""
import os, sys, math
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_solA as A
import lib
from lib_solA import W, H, S, PI, sstep

R_PX = 146.0 * S              # Saturn equatorial radius in supersampled pixels
CX, CY = 0.50 * W * S, 0.262 * H * S
E_DEG = 12.0                  # camera elevation above the ring plane
ROLL = -8.0                   # ring-plane tilt on screen (deg, ccw positive)
SUN_OFF = np.array([0.075, 0.055])   # sun offset behind the planet (radians, screen x/y)


def tau_profile():
    import tex, tex2
    ap = tex.path('rings2_a.png')
    if not os.path.exists(ap):
        tex2.rings2()
    a = np.asarray(Image.open(ap), np.float32)
    a = a[0] / 65535.0 if a.ndim == 2 else a[0, :, 0] / 255.0
    mu0 = 0.45
    tau = -mu0 * np.log(np.clip(1 - a, 1e-5, 1))
    r = 1.11 + (2.35 - 1.11) * (np.arange(tau.size) + 0.5) / tau.size
    return r, tau


def render(sid):
    r_tab, tau_tab = tau_profile()
    e = math.radians(E_DEG)
    mu = math.sin(e)
    rho_ = math.radians(ROLL)
    h_, w_ = H * S, W * S
    yy, xx = np.mgrid[0:h_, 0:w_].astype(np.float64)
    X0 = (xx + 0.5 - CX) / R_PX
    Y0 = -(yy + 0.5 - CY) / R_PX
    # rotate screen coords into the ring-plane frame (ring plane tilted by ROLL)
    c, s = math.cos(-rho_), math.sin(-rho_)
    Xr = X0 * c - Y0 * s                 # along the ring major axis
    Yr = X0 * s + Y0 * c                 # along the ring minor axis (up)
    # ---- planet disc (oblate); coordinates in the rotated frame
    b_ax = math.sqrt(math.sin(e) ** 2 + (0.902 * math.cos(e)) ** 2)
    rho_e = np.sqrt(Xr ** 2 + (Yr / b_ax) ** 2)
    zs = np.sqrt(np.clip(1 - rho_e ** 2, 0, 1)) * 0.96
    # ---- rings: ray / ring-plane intersection
    t = -Yr * math.cos(e) / math.sin(e)                 # depth (toward the camera) of the ring point
    rr = np.sqrt(Xr ** 2 + (Yr / math.sin(e)) ** 2)     # ring radius in Saturn radii
    # supersample the radial structure vertically so gaps do not alias
    nsub = 8
    Lring = np.zeros((h_, w_), np.float64)
    kc = np.array([0.88, 1.0, 1.20])
    col_ring = np.zeros((h_, w_, 3), np.float64)
    pix = 1.0 / R_PX
    for k in range(nsub):
        off = ((k + 0.5) / nsub - 0.5) * pix
        Ys = Yr + off
        rs_ = np.sqrt(Xr ** 2 + (Ys / math.sin(e)) ** 2)
        tau = np.interp(rs_, r_tab, tau_tab, left=0.0, right=0.0)
        base = (tau / mu)
        for ci in range(3):
            col_ring[..., ci] += base * np.exp(-tau * kc[ci] / mu)
    col_ring /= nsub
    # dust-ring glows added in the same plane (tau tiny, forward scattering strong)
    rg = np.sqrt(Xr ** 2 + (Yr / math.sin(e)) ** 2)
    G = 0.10 * np.exp(-((rg - 2.80) / 0.045) ** 2) + 0.045 * np.exp(-((rg - 2.78) / 0.20) ** 2)
    Er = 0.026 * np.exp(-((rg - 3.95) / 1.05) ** 2) * (rg > 2.9) + 0.008 * np.exp(-((rg - 5.2) / 1.6) ** 2) * (rg > 2.9)
    Er = Er * (1 - sstep(7.0, 9.0, rg))
    # in the F-ring region add the thin bright strand
    # visibility: ring point is occluded by the planet if it lies behind the planet's front surface
    in_disc = rho_e < 1.0
    hidden = in_disc & (t < zs)
    # shadow: cylinder behind the planet, tilted by the sun offset (shadow falls on the camera side)
    sx = Xr - t * SUN_OFF[0] * 1.0
    sy = Yr - t * SUN_OFF[1] * 1.0
    shadow = (np.sqrt(sx ** 2 + (sy / b_ax) ** 2) < 1.0) & (t > 0)
    shadow_f = ndi.gaussian_filter(shadow.astype(np.float32), 0.9 * S)
    vis = (~hidden).astype(np.float32)
    vis = ndi.gaussian_filter(vis, 0.5 * S)
    ring_gain = 0.95
    ring_rgb = col_ring * np.array([1.0, 0.80, 0.55]) * ring_gain
    # the E/G glows are cool-white (micron dust, blue-ish forward scatter)
    glow = (G + Er)[..., None] * np.array([0.78, 0.86, 1.0])
    lit = (1 - 0.97 * shadow_f)[..., None]
    rings = (ring_rgb + glow) * lit * vis[..., None]
    # a faint dim ringshine / planetshine on the shadowed rings so they do not vanish completely
    rings += (col_ring * np.array([0.5, 0.45, 0.4]) * 0.035 * shadow_f[..., None]) * vis[..., None]
    # ---- the planet: dark night side with a hint of ringshine banding
    sinlat = np.clip(-Yr * 0 + (Yr * math.cos(e) + zs * math.sin(e)) / 1.0, -1, 1)
    lat = np.degrees(np.arcsin(np.clip(sinlat, -1, 1)))
    try:
        import tex
        sat = np.asarray(Image.open(tex.path('sat3.png')).convert('RGB'), np.float32) / 255.0
        prof = (sat.mean(axis=1) @ A.LUMA)
        prof = ndi.gaussian_filter1d(prof, 3)
        row = np.clip(((90 - lat) / 180 * (prof.size - 1)), 0, prof.size - 1)
        band = np.interp(row, np.arange(prof.size), prof)
    except Exception:
        band = np.full((h_, w_), 0.75)
    planet = np.zeros((h_, w_, 3))
    inside = (rho_e < 1.0).astype(np.float64)
    ringshine = (0.55 + 0.45 * (1 - np.abs(sinlat))) * np.clip(zs, 0, 1) ** 0.6
    pl = (0.014 * ringshine * (band / 0.8) ** 2)[..., None] * np.array([1.0, 0.86, 0.66])
    planet = pl * inside[..., None]
    # ---- atmosphere rim: thin bright arc on the Sun side, diffuse corona around the whole disc
    th = np.arctan2(Yr, Xr)
    sun_ang = math.atan2(SUN_OFF[1], SUN_OFF[0]) + rho_       # direction of the sun in the rotated frame
    # sun direction in the rotated frame
    sdx, sdy = SUN_OFF[0] * c - SUN_OFF[1] * s, SUN_OFF[0] * s + SUN_OFF[1] * c
    sa = math.atan2(sdy, sdx)
    cosd = np.cos(th - sa)
    side = 0.12 + 0.88 * sstep(-0.35, 0.95, cosd)
    d_out = rho_e - 1.0
    thick = 0.0085 + 0.0085 * sstep(0.0, 1.0, cosd)
    rim_in = np.exp(-np.maximum(-d_out, 0) / (thick * 1.0)) * (d_out <= 0)
    rim_out = np.exp(-np.maximum(d_out, 0) / (thick * 0.9)) * (d_out > 0)
    arc = (rim_in * 0.9 + rim_out) * side
    cor = np.exp(-np.maximum(d_out, 0) / 0.055) * (d_out > 0) * (0.25 + 0.75 * sstep(-0.5, 1.0, cosd)) * 0.16
    cor += np.exp(-np.maximum(d_out, 0) / 0.30) * (d_out > 0) * 0.025 * (0.3 + 0.7 * sstep(-0.5, 1.0, cosd))
    # inside the limb the rim reddens as it dims
    rim_rgb = (arc[..., None] * np.array([1.0, 0.80, 0.50]) * 1.15 + cor[..., None] * np.array([1.0, 0.82, 0.58]))
    # rim must not paint over rings that pass in front of it
    rim_rgb = rim_rgb * 1.0
    lin = planet + rim_rgb * 0.62
    # rings in front of the planet cover the dark disc; rings behind are hidden already
    ring_front = (t > zs) | (~in_disc)
    lin = lin + rings * (1.0)
    # ---- Earth as a pale blue dot with a hint of Moon-less glow, and a few very faint stars
    ex, ey = 0.795 * w_, 0.835 * h_
    img = np.zeros((h_, w_, 3), np.float32)
    lib.psf_add(img, ex, ey, 0.55, np.array([0.72, 0.82, 1.0], np.float32), halo=0.5, halo_r=3.0, spike_len=30, spikes=False, core=1.0)
    lin = lin + img
    st = A.stars(2034, n=4200, fmin=0.002, fmax=0.07, slope=1.15)
    lum = lib.luma(lin)
    guard = 1 - lib.smoothstep(0.004, 0.06, lib.blur(lum, 6 * S))
    lin = lin + st * guard[..., None] * 1.6
    lin = lib.bloom(lin, thresh=0.25, sigmas=(2, 8, 28), amount=(0.10, 0.07, 0.05))
        # faint diffuse sky structure so the dark lower part is never a flat fill
    sky = A.fbm((h_ // 2, w_ // 2), 3, 7, 0.6, 77, stretch=4.0)
    sky2 = A.fbm((h_ // 2, w_ // 2), 9, 6, 0.6, 78, stretch=4.0)
    sky = np.asarray(Image.fromarray(sky.astype(np.float32), 'F').resize((w_, h_), Image.BICUBIC)); sky2 = np.asarray(Image.fromarray(sky2.astype(np.float32), 'F').resize((w_, h_), Image.BICUBIC))
    lin = lin + (np.clip(sky - 0.42, 0, 1) * 0.020 + np.clip(sky2 - 0.46, 0, 1) * 0.012)[..., None] * np.array([0.55, 0.62, 0.85])
    A.finish(lin, sid, exposure=2.2, vig=0.14, sat=1.08)
