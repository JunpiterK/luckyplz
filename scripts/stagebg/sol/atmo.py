# -*- coding: utf-8 -*-
"""Analytic single-scattering atmosphere (Rayleigh + layered Mie aerosol + ozone), evaluated per pixel ray.
Units: km. Planet centred at the origin. Reusable for any lit planet limb (Earth from orbit, Earthrise, ...)."""
import math
import numpy as np

BETA_R = np.array([5.8e-3, 13.5e-3, 33.1e-3])     # 1/km, sea level (red, green, blue)
BETA_M = 21e-3
OZONE = np.array([0.65, 1.88, 0.085]) * 7.0e-4      # per-km absorption, Chappuis band, rough


def _dens(h, P):
    """Rayleigh, Mie (+ thin aerosol layers), ozone densities at altitude h (km)."""
    dR = np.exp(-h / P['hR'])
    dM = np.exp(-h / P['hM'])
    for (hc, wd, amp) in P['layers']:
        dM = dM + amp * np.exp(-((h - hc) / wd) ** 2)
    dO = np.exp(-((h - 25.0) / 9.0) ** 2)
    return dR, dM, dO


def default_params(**kw):
    P = dict(R=6371.0, top=120.0, hR=8.0, hM=1.6, g=0.78, mie_gain=1.0, ozone=1.0,
             layers=[(14.0, 1.6, 0.30), (21.0, 1.0, 0.18), (30.0, 1.4, 0.08)], sun=math.pi)
    P.update(kw)
    return P


def _optical(beta_r_scale, odR, odM, odO, P):
    return (BETA_R[None, :] * odR[:, None] + 1.1 * BETA_M * odM[:, None]
            + P['ozone'] * OZONE[None, :] * odO[:, None] * 1.0)


def scatter(ro, rd, sun, P, n_view=96, n_light=12, chunk=120000):
    """ro: (3,) camera position, rd: (n,3) unit rays, sun: unit vector to the sun.
    Returns L (n,3) in-scattered radiance (units: sun irradiance P['sun'] / pi => white diffuse = 1),
    T (n,3) view transmittance, hit (n,) ray reaches the ground, hc (n,) closest-approach altitude (km)."""
    R = P['R']
    Ra = R + P['top']
    rd = rd.reshape(-1, 3).astype(np.float64)
    ro = np.asarray(ro, np.float64)
    sun = np.asarray(sun, np.float64)
    sun = sun / np.linalg.norm(sun)
    n = rd.shape[0]
    L = np.zeros((n, 3))
    T = np.ones((n, 3))
    hit = np.zeros(n, bool)
    b = rd @ ro
    c0 = ro @ ro
    hc = np.sqrt(np.maximum(c0 - b * b, 0)) - R
    disc = b * b - (c0 - Ra * Ra)
    sel = np.nonzero(disc > 0)[0]
    discp = b * b - (c0 - R * R)
    hitp = (discp > 0) & (-b - np.sqrt(np.maximum(discp, 0)) > 0)
    hit[:] = hitp
    mu_all = rd @ sun
    gg = P['g'] ** 2
    for s0 in range(0, len(sel), chunk):
        idx = sel[s0:s0 + chunk]
        d = rd[idx]
        bb = b[idx]
        sq = np.sqrt(disc[idx])
        t0 = np.maximum(-bb - sq, 0.0)
        t1 = -bb + sq
        tp = np.where(hitp[idx], -bb - np.sqrt(np.maximum(discp[idx], 0)), np.inf)
        t1 = np.minimum(t1, tp)
        tc = np.clip(-bb, t0, t1)                    # closest approach (or the end point)
        m = d.shape[0]
        # piecewise quadratic spacing clustered at tc: [t0,tc] then [tc,t1]
        nh = n_view // 2
        sgrid = (np.arange(nh) + 0.5) / nh
        ds_h = 1.0 / nh
        odR = np.zeros(m); odM = np.zeros(m); odO = np.zeros(m)
        sR = np.zeros((m, 3)); sM = np.zeros((m, 3))
        mu = mu_all[idx]
        phR = 3 / (16 * math.pi) * (1 + mu * mu)
        phM = 3 / (8 * math.pi) * ((1 - gg) * (1 + mu * mu)) / ((2 + gg) * np.power(np.maximum(1 + gg - 2 * P['g'] * mu, 1e-4), 1.5))
        # first half: t from t0 to tc, density of samples highest at tc  (t = tc - (tc-t0)*(1-s)^2.. reversed)
        segs = []
        for half in (0, 1):
            for s in sgrid:
                if half == 0:
                    u = 1 - (1 - s) ** 2            # 0..1 over [t0,tc], dense near 1
                    t = t0 + (tc - t0) * u
                    dt = (tc - t0) * 2 * (1 - s) * ds_h
                else:
                    u = (s) ** 2                    # dense near 0 over [tc,t1]
                    t = tc + (t1 - tc) * u
                    dt = (t1 - tc) * 2 * s * ds_h
                segs.append((t, dt))
        # accumulate in ray order so odR is the optical depth from the camera to the sample
        for t, dt in segs:
            p = ro[None, :] + d * t[:, None]
            r = np.linalg.norm(p, axis=1)
            h = r - R
            dR, dM, dO = _dens(h, P)
            odR_s = odR + 0.5 * dR * dt
            odM_s = odM + 0.5 * dM * dt
            odO_s = odO + 0.5 * dO * dt
            odR += dR * dt; odM += dM * dt; odO += dO * dt
            pb = p @ sun
            disc_l = pb * pb - (r * r - Ra * Ra)
            ls = -pb + np.sqrt(np.maximum(disc_l, 0))
            dpl = pb * pb - (r * r - R * R)
            blocked = (pb < 0) & (dpl > 0) & ((-pb - np.sqrt(np.maximum(dpl, 0))) > 0)
            lR = np.zeros(m); lM = np.zeros(m); lO = np.zeros(m)
            for j in range(n_light):
                a0, a1 = (j / n_light) ** 2, ((j + 1) / n_light) ** 2
                tm = (a0 + a1) / 2 * ls
                ld = (a1 - a0) * ls
                q = p + sun[None, :] * tm[:, None]
                hq = np.linalg.norm(q, axis=1) - R
                qR, qM, qO = _dens(hq, P)
                lR += qR * ld; lM += qM * ld; lO += qO * ld
            tau = _optical(None, odR_s + lR, odM_s + lM, odO_s + lO, P)
            att = np.exp(-tau) * (~blocked)[:, None]
            sR += (dR * dt)[:, None] * att
            sM += (dM * dt)[:, None] * att
        Lc = (sR * BETA_R[None, :] * phR[:, None] + P['mie_gain'] * sM * BETA_M * phM[:, None]) * (P['sun'] / math.pi) * math.pi
        L[idx] = Lc
        T[idx] = np.exp(-_optical(None, odR, odM, odO, P))
    return L, T, hit, hc


def sun_transmittance(mu, P, n=400):
    """Transmittance (rgb) of direct sunlight to a ground point whose sun cosine is mu (>0)."""
    R, Ra = P['R'], P['R'] + P['top']
    out = []
    for m in np.atleast_1d(mu):
        m = max(float(m), 1e-4)
        p = np.array([0.0, 0.0, R])
        s = np.array([math.sqrt(1 - m * m), 0.0, m])
        pb = p @ s
        ls = -pb + math.sqrt(max(pb * pb - (R * R - Ra * Ra), 0))
        tt = (np.arange(n) + 0.5) / n
        tt = tt ** 2 * ls
        dts = np.diff(np.concatenate([[0], tt]))
        q = p[None, :] + s[None, :] * tt[:, None]
        h = np.linalg.norm(q, axis=1) - R
        dR, dM, dO = _dens(h, P)
        tau = _optical(None, np.array([(dR * dts).sum()]), np.array([(dM * dts).sum()]), np.array([(dO * dts).sum()]), P)[0]
        out.append(np.exp(-tau))
    return np.array(out)
