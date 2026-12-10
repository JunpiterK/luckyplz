# -*- coding: utf-8 -*-
"""s067 BLACK HOLE DISC - Schwarzschild null geodesics integrated numerically (orbit equation u'' + u = 3u^2),
a thin accretion disc ray-traced through up to three crossings (direct image, lensed far side over the top, photon-ring
image), relativistic Doppler beaming and colour shift, and the background star field bent by the deflection angle."""
import numpy as np
from lib_galB import *
import galib

BC = 3 * np.sqrt(3.0)           # critical impact parameter (M=1)
CX, CY = 600.0, 790.0           # black hole centre in the work frame
SHADOW_PX = 96.0                # radius of the shadow in work pixels
K = SHADOW_PX / BC              # px per M
INC = np.radians(80.0)
RIN, ROUT = 4.4, 21.0


def orbit_table(dphi=0.004, phimax=3.25 * np.pi):
    u_ = np.linspace(-1, 1, 4500)
    b1 = BC * (1 + 0.62 * np.sign(u_) * np.abs(u_) ** 3)
    b2 = BC * np.geomspace(1.66, 40.0, 1500)
    bg = np.unique(np.concatenate([b1, b2]))
    nb = len(bg)
    n = int(phimax / dphi)
    T = np.full((nb, n), np.nan, np.float32)
    phitot = np.full(nb, np.nan)
    u = np.zeros(nb)
    v = 1.0 / bg
    alive = np.ones(nb, bool)
    escaped = np.zeros(nb, bool)
    passed = np.zeros(nb, bool)
    f = lambda u_: -u_ + 3 * u_ * u_
    phi = 0.0
    for j in range(n):
        T[:, j] = np.where(alive, np.where(escaped, 0.0, u), np.nan)
        # RK4
        k1u, k1v = v, f(u)
        k2u, k2v = v + 0.5 * dphi * k1v, f(u + 0.5 * dphi * k1u)
        k3u, k3v = v + 0.5 * dphi * k2v, f(u + 0.5 * dphi * k2u)
        k4u, k4v = v + dphi * k3v, f(u + dphi * k3u)
        un = u + dphi / 6 * (k1u + 2 * k2u + 2 * k3u + k4u)
        vn = v + dphi / 6 * (k1v + 2 * k2v + 2 * k3v + k4v)
        phi += dphi
        # escape: u crosses zero going down
        esc = alive & ~escaped & (un < 0) & (u > 0) & (v < 0)
        frac = u[esc] / (u[esc] - un[esc] + 1e-30)
        phitot[esc] = phi - dphi + frac * dphi
        escaped |= esc
        cap = alive & ~escaped & (un > 0.5)
        alive &= ~cap
        u, v = np.where(alive, un, u), np.where(alive, vn, v)
    return bg, T, phitot, dphi


def bilin(T, bg, dphi, b, phi):
    ib = np.clip(np.searchsorted(bg, b) - 1, 0, len(bg) - 2)
    fb = np.clip((b - bg[ib]) / (bg[ib + 1] - bg[ib]), 0, 1).astype(np.float32)
    jp = np.clip(phi / dphi, 0, T.shape[1] - 1.001)
    j0 = jp.astype(np.int64)
    fp = (jp - j0).astype(np.float32)
    a = T[ib, j0] * (1 - fp) + T[ib, j0 + 1] * fp
    c = T[ib + 1, j0] * (1 - fp) + T[ib + 1, j0 + 1] * fp
    return a * (1 - fb) + c * fb


def render(sid="s067"):
    rng = np.random.default_rng(6701)
    bg, T, phitot, dphi = orbit_table()
    print("orbit table", T.shape, flush=True)

    # ------------------------------------------------------------ star field (unlensed source sky)
    Xg, Yg = grids()
    dband = ((Xg - 600) * np.sin(0.5) - (Yg - 800) * np.cos(0.5))
    dens = 0.30 + 0.70 * np.exp(-0.5 * (dband / 420.0) ** 2) * (0.6 + 0.4 * smoothstep(-1, 1.5, fn((H, W), 2.5, 68, fmin=1 / 300, fmax=1 / 20)))
    stars = field_stars(6702, n=60000, fmin=0.006, alpha=1.33, fmax=5.0, spike_ang=0.3, n_spike=3, zone=(0.05, 0.95, 0.03, 0.55), density=dens.astype(F32), flux_gain=1.15)
    stars += field_stars(6703, n=500, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0, density=dens.astype(F32))
    stars = stars + bg_galaxies(67, n=22, ymax=0.7)
    band = np.exp(-0.5 * (dband / 380.0) ** 2) * np.exp(0.7 * fn((H, W), 2.6, 69, fmin=1 / 500, fmax=1 / 12))
    stars += (band * 0.0065 * (0.35 + 0.65 * thread(fn((H, W), 2.4, 70, fmin=1 / 200, fmax=1 / 6), 0.9)))[..., None] * np.array([0.55, 0.62, 0.9], F32)
    del Xg, Yg, dens, band

    # ------------------------------------------------------------ deflection of the sky (1D function of b), whole frame
    X, Y = grids()
    dxp, dyp = X - CX, CY - Y                  # y up
    bpx = np.hypot(dxp, dyp) + 1e-3
    bM = bpx / K
    ok = np.isfinite(phitot)
    pt = np.interp(bM, bg[ok], phitot[ok], left=np.nan, right=np.nan)
    pt = np.where(np.isfinite(pt), pt, 3.2 * np.pi)
    deflect = np.minimum(pt - np.pi, 1.8 * np.pi)
    DPIX = 150.0
    sx = X - DPIX * deflect * dxp / bpx
    sy = Y + DPIX * deflect * dyp / bpx          # image y down
    lensed = np.stack([ndi.map_coordinates(stars[..., c], [sy, sx], order=1, mode="nearest") for c in range(3)], -1)
    inside = (bM < BC * 0.985)
    lensed = lensed * smoothstep(BC * 0.975, BC * 1.0, bM)[..., None]
    del sx, sy, pt, deflect

    # ------------------------------------------------------------ accretion disc: ray trace on a 2x supersampled window
    SS = 2
    x0, x1, y0, y1 = 0, W, 330, 1250
    hh, ww = (y1 - y0) * SS, (x1 - x0) * SS
    Yw, Xw = np.mgrid[0:hh, 0:ww].astype(np.float32)
    px = (Xw + 0.5) / SS + x0
    py = (Yw + 0.5) / SS + y0
    xi = (px - CX) / K                           # image x in M (right)
    yi = (CY - py) / K                           # image y in M (up)
    del Xw, Yw, px, py
    b = np.hypot(xi, yi) + 1e-6
    alpha = np.arctan2(yi, xi)
    sina, cosa = np.sin(alpha), np.cos(alpha)
    A = np.cos(INC)
    B = sina * np.sin(INC)
    phi0 = np.arctan2(A, -B)
    # disc texture in (theta, r) plane
    NT, NR = 3072, 1400
    tex_a = fn((NT, NR), 2.6, 11, fmin=1 / 700, fmax=1 / 6, aniso=(1.0, 3.4))      # long streaks along the orbit
    tex_b = fn((NT, NR), 2.2, 12, fmin=1 / 200, fmax=1 / 3, aniso=(1.0, 2.2))
    tex = 0.62 * tex_a + 0.38 * tex_b
    acc = np.zeros((hh, ww, 3), np.float32)
    trans = np.ones((hh, ww), np.float32)
    ci, si = np.cos(INC), np.sin(INC)
    for n in range(3):
        phi = phi0 + n * np.pi
        u = bilin(T, bg, dphi, b, phi)
        if n == 0:   # below the first table impact parameter the ray is nearly straight: plane-intersection radius
            rpl = b * np.sqrt(A * A + B * B) / A
            u = np.where(b < bg[0] * 1.02, np.where(B < 0, 1.0 / np.maximum(rpl, 1e-3), np.nan), u)
        else:
            u = np.where(b < bg[0] * 1.02, np.nan, u)
        valid = np.isfinite(u) & (u > 1e-4)
        r = np.where(valid, 1.0 / np.maximum(u, 1e-4), 1e9)
        inband = valid & (r > RIN * 0.8) & (r < ROUT * 1.5)
        # disc-plane azimuth of the hit point
        # p = cos(phi) o + sin(phi) e ; o=(si,0,ci), e=cosa*ex + sina*ey, ex=(0,1,0), ey=(-ci,0,si)
        px_ = np.cos(phi) * si + np.sin(phi) * sina * (-ci)
        py_ = np.sin(phi) * cosa
        th = np.arctan2(py_, px_)
        # Doppler / gravitational shift
        omega = r ** -1.5
        opz = (1 + omega * (b * cosa) * si) / np.sqrt(np.maximum(1 - 3.0 / np.maximum(r, 3.01), 1e-3))
        g = 1.0 / np.maximum(opz, 0.2)
        # sheared texture coordinate: phase advances with the orbit (inner faster)
        shear = th + 2.2 * (r / RIN) ** -1.5 * 0.0
        it = np.mod(shear, 2 * np.pi) / (2 * np.pi) * NT
        ir = np.clip((r - RIN * 0.7) / (ROUT * 1.5 - RIN * 0.7) * (NR - 1), 0, NR - 1)
        tx = ndi.map_coordinates(tex, [it, ir], order=1, mode="grid-wrap")
        # emissivity
        rr = np.maximum(r, RIN)
        eps = (rr / RIN) ** -2.4 * (1 - np.sqrt(RIN / rr)) ** 0.6 * 6.5
        rb = 0.5 * ndi.map_coordinates(tex_b, [np.full_like(r, 5.0), ir * 1.0], order=1, mode='grid-wrap') if False else 0.0
        eps = eps * np.exp(0.85 * tx) * (1 + 0.28 * np.sin(rr * 2.7 + 1.7 * tx) * smoothstep(5, 9, rr))
        inner = smoothstep(RIN * 0.80, RIN * 1.22, r)
        outer = 1 - smoothstep(ROUT * 0.55, ROUT * 1.25, r)
        a_ = inner * outer * inband
        I = a_ * eps * g ** 3.0
        Tem = 4900.0 * (rr / RIN) ** -0.45 * (0.75 + 0.35 * np.clip(tx, -1.5, 1.5) * 0.3)
        col = kelvin(np.clip(Tem * g, 2600, 16000))
        col = 0.55 * col + 0.45 * np.array([1.0, 0.62, 0.30], np.float32)
        acc += (trans * I)[..., None] * col
        trans = trans * (1 - np.clip(a_ * 1.6, 0, 1))
        del u, valid, r, inband, th, px_, py_, omega, opz, g, tx, rr, eps, I, a_, col
    # photon ring (limit of the higher order images): thin, bright, brighter on the approaching side
    rel = (b - BC * 1.005) * K
    ring = np.exp(-0.5 * (rel / 1.15) ** 2) * (0.34 - 0.30 * cosa)
    ring_col = np.array([1.0, 0.82, 0.55], np.float32)
    acc += (ring * 5.5)[..., None] * ring_col * (trans[..., None] * 0.35 + 0.65)
    # faint broad shadow-edge glow
    acc += (np.exp(-np.maximum(rel, 0) / 14.0) * (rel > 0) * 0.05 * (0.6 - 0.35 * cosa))[..., None] * np.array([1.0, 0.55, 0.22], np.float32)
    # shadow: the sky behind is removed inside; disc light stays
    acc = acc.reshape(hh // SS, SS, ww // SS, SS, 3).mean((1, 3))
    lin = lensed.copy()
    lin[y0:y1] += acc
    del acc, trans, b, alpha, sina, cosa, phi0, xi, yi, rel, ring

    # a faint diffuse halo of scattered disc light
    L = np.zeros((H, W), F32)
    L[y0:y1] = luma(lin[y0:y1]) * 0.0
    halo = np.exp(-np.hypot(X - CX, (Y - CY) * 1.8) / 140.0) * 0.004
    lin += halo[..., None] * np.array([1.0, 0.6, 0.3], F32)

    lin += sky_base(67, haze=0.006)
    return grade_save(lin, sid, exposure=1.75, bloom_amt=0.14, bloom_thr=0.8, sat=1.05)


if __name__ == "__main__":
    render()
