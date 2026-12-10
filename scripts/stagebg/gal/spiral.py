# -*- coding: utf-8 -*-
"""spiral.py - parameterised galaxy generator (face-on grand design, loose flocculent, ringed M31 type,
edge-on Sombrero type through the same machinery).

build(S)   builds galaxy-plane fields + resolved-star point sets, projects them into the sky frame
compose(S) -> linear RGB (H,W,3) of the galaxy only (no foreground stars, no sky)

Spec S (dict) - see render.py for four complete examples.
"""
import numpy as np
from scipy import ndimage as ndi
from galib import *


class LP:
    """log-polar texture sampler: textures live in (phase, ln r) space and follow the arms."""

    def __init__(self, R, NL=2600, NP=2048, rin=0.03, rout=1.7):
        self.NL, self.NP = NL, NP
        self.l0, self.l1 = np.log(rin * R), np.log(rout * R)

    def get(self, tex, reff, phase):
        iL = np.clip((np.log(reff) - self.l0) / (self.l1 - self.l0), 0, 1) * (self.NL - 1)
        iP = np.mod(phase, 2 * np.pi) / (2 * np.pi) * self.NP
        return ndi.map_coordinates(tex, [iP, iL], order=1, mode="grid-wrap")

    def tex(self, seed, beta, fmin, fmax, aniso=(1, 1), rot=0.0):
        return fn((self.NP, self.NL), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso, rot=rot)


def _plane_to_sky_fn(S):
    ca, sa = np.cos(S["pa"]), np.sin(S["pa"])
    ci = np.cos(np.radians(S["inc"]))

    def f(xp, yp):
        return S["cx"] + xp * ca - yp * ci * sa, S["cy"] + xp * sa + yp * ci * ca
    return f, (ca, sa, ci)


def project_map(arr, S, shape=(H, W)):
    """resample a plane map (G,G) into the sky frame (surface brightness is conserved)."""
    G = arr.shape[0]
    ca, sa = np.cos(S["pa"]), np.sin(S["pa"])
    ci = np.cos(np.radians(S["inc"]))
    if ci < 0.9:
        arr = ndi.gaussian_filter1d(arr, 0.42 / ci, axis=0, mode="constant")
    # bounding box of the projected disc
    c = G / 2
    f, _ = _plane_to_sky_fn(S)
    cx_ = np.array([-c, c, c, -c])
    cy_ = np.array([-c, -c, c, c])
    sx, sy = f(cx_, cy_)
    x0, x1 = int(max(sx.min() - 2, 0)), int(min(sx.max() + 3, shape[1]))
    y0, y1 = int(max(sy.min() - 2, 0)), int(min(sy.max() + 3, shape[0]))
    out = np.zeros(shape, F32)
    Y, X = np.mgrid[y0:y1, x0:x1].astype(F32)
    u, v = X - S["cx"], Y - S["cy"]
    xp = u * ca + v * sa
    yp = (-u * sa + v * ca) / ci
    out[y0:y1, x0:x1] = ndi.map_coordinates(arr, [yp + c, xp + c], order=1, mode="constant", cval=0.0)
    return out


def _nz(a, lo=-2.0, hi=2.0):
    return np.clip(a, lo, hi)


def build(S):
    seed = S["seed"]
    G, R = S["G"], S["R"]
    ci_ = np.cos(np.radians(S["inc"]))
    ea = (1.0 / ci_) if ci_ < 0.85 else 1.0

    def fnp(shape, beta, sd, fmin=0.0, fmax=0.5, aniso=(1.0, 1.0), rot=0.0):
        # stretch features along the plane's minor axis so they come out isotropic after inclination
        return fn(shape, beta, sd, fmin=fmin, fmax=fmax, aniso=(aniso[0] * ea, aniso[1]), rot=rot)
    c = G / 2
    Y, X = np.mgrid[0:G, 0:G].astype(F32)
    X -= c
    Y -= c
    r = np.hypot(X, Y) + 1e-3
    th = np.arctan2(Y, X).astype(F32)
    lop = S.get("lop", 0.0)
    reff = r * (1 + lop * np.cos(th - S.get("lop_th", 0.0)))
    lp = LP(R)
    mode = S.get("mode", "arms")
    m = S.get("m", 2)
    # ---- arm geometry
    w1 = fnp((G, G), 3.0, seed + 1, fmin=1 / 900, fmax=1 / 120)
    w2 = fnp((G, G), 2.6, seed + 2, fmin=1 / 220, fmax=1 / 50)
    wob = (S["wob"][0] * w1 + S["wob"][1] * w2) * (0.2 + np.clip(r / R, 0, 1.3))
    if mode == "arms":
        tanp = np.tan(np.radians(S["pitch"]))
        lnr = np.log(reff / (S["r0"] * R))
        psi = th - lnr / tanp + wob
        base = 0.5 + 0.5 * np.cos(m * psi + S.get("ph", 0.0))
        a = base ** S["sharp"] * (1 + S.get("q", 0.3) * np.cos(psi + S.get("ph2", 0.0))) / (1 + S.get("q", 0.3))
        phase = psi
        sp = S.get("spur")
        if sp:
            tp2 = np.tan(np.radians(sp["pitch"]))
            psi2 = th - np.log(reff / (S["r0"] * R)) / tp2 + wob * 0.8 + sp.get("ph", 0.0)
            gate = smoothstep(sp.get("g0", 0.2), sp.get("g1", 1.0), fnp((G, G), 3.0, seed + 33, fmin=1 / 500, fmax=1 / 120))
            a2 = (0.5 + 0.5 * np.cos(sp["k"] * psi2)) ** sp.get("sharp", 5.0) * gate * smoothstep(0.25 * R, 0.5 * R, r)
            a = a + sp["strength"] * a2
        # lane / HII phase references
        def prof(shift, sharp):
            return (0.5 + 0.5 * np.cos(m * (psi - shift) + S.get("ph", 0.0))) ** sharp
    else:  # rings (M31, Sombrero)
        phase = th
        rr = reff + wob * R * S.get("ring_wob", 0.03)
        a = np.zeros_like(r)
        for (rk, wk, sk) in S["rings"]:
            a = np.maximum(a, sk * np.exp(-0.5 * ((rr - rk * R) / (wk * R)) ** 2))

        def prof(shift, sharp):
            out = np.zeros_like(r)
            for (rk, wk, sk) in S["rings"]:
                out = np.maximum(out, sk * np.exp(-0.5 * ((rr - (rk + shift) * R) / (wk * S.get('lane_w', 0.6) * R)) ** 2))
            return out
        psi = th
    # ---- textures in (phase, ln r)
    ang = S.get("tex_along", "lnr")
    if ang == "lnr":
        an_bead, an_thr, rot_f = (1.0, S.get('bead_an', 2.4)), (1.0, S.get('thr_aniso', 7.0)), 0.55
    else:  # rings: elongate along azimuth (axis 0)
        an_bead, an_thr, rot_f = (S.get("bead_aniso", 1.6), 1.0), (S.get("thr_aniso", 7.0), 1.0), 0.55
    tex_bead = lp.tex(seed + 3, 2.3, 1 / 300, 1 / 14, an_bead)
    tex_thr = lp.tex(seed + 4, 2.4, 1 / 110, 1 / 10, an_thr)
    tex_fea = lp.tex(seed + 5, 2.4, 1 / 140, 1 / 9, (1.0, S.get("fea_aniso", 5.0)), rot=S.get("feather_rot", rot_f))
    lnr_abs = reff
    Bn = lp.get(tex_bead, lnr_abs, phase)
    B = np.exp(np.clip(S.get("bead", 0.9) * Bn, -3, 3)).astype(F32)
    clump = np.exp(S.get("clump", 0.8) * fnp((G, G), 2.0, seed + 6, fmin=1 / 70, fmax=S.get('clump_fmax', 1 / 5))).astype(F32)
    # ---- edge fade (irregular)
    ne = fnp((G, G), 3.0, seed + 7, fmin=1 / 800, fmax=1 / 160)
    Re = R * (S.get("edge", 0.86) + 0.16 * _nz(ne, -2, 2) / 2)
    fall = (1.0 / (1.0 + np.exp(np.clip(6.0 * (r / Re - 1.0), -30, 30)))).astype(F32)
    patch = 0.55 + 0.45 * smoothstep(-1.2, 0.8, fnp((G, G), 2.8, seed + 8, fmin=1 / 500, fmax=1 / 90))
    fall_p = fall * (1.0 - (1.0 - patch) * smoothstep(0.35 * R, 0.9 * R, r))
    # ---- young blue population (smooth part + sampling density)
    hy = S["hy"] * R
    rin = S.get("rin", 0.06) * R
    taper = smoothstep(rin * 0.6, rin * 1.8, r)
    young = (a * B * clump * np.exp(-r / hy) * taper + S.get("disc_blue", 0.04) * np.exp(-r / hy) * (0.6 + 0.4 * clump) * taper) * fall_p
    old = np.exp(-r / (S["hd"] * R)) * (1.0 + S.get("oarm", 0.6) * a) * (1.0 - S.get('old_clump', 0.04) + S.get('old_clump', 0.04) * clump) * fall * smoothstep(0.0, 0.03 * R, r)
    if S.get('old_arm_tex'):
        old = old * np.exp(S['old_arm_tex'] * lp.get(lp.tex(seed + 50, 3.0, 1 / 200, 1 / 45, (1.0, 1.6)), lnr_abs, phase)).astype(F32)
    dtx = S.get('disc_tex', 0.0)
    if dtx:
        old = old * np.exp(dtx * fnp((G, G), 2.2, seed + 40, fmin=1 / 60, fmax=1 / 5)).astype(F32)
        young = young * np.exp(0.5 * dtx * fnp((G, G), 2.2, seed + 41, fmin=1 / 50, fmax=1 / 5)).astype(F32)
    # ---- dust
    dl = S.get("dust_shift", 0.6)
    if mode == "arms":
        lane = prof(dl, S.get("lane_sharp", 14.0))
        gate = prof(dl + 0.55, 2.2)
    else:
        lane = prof(-S.get("dust_off", 0.05), 1.0)
        lane /= max(lane.max(), 1e-6)
        tex_arc = lp.tex(seed + 12, 2.6, 1 / 520, 1 / 70, (3.0, 1.0))
        arcm = smoothstep(S.get("arc0", 0.1), S.get("arc0", 0.1) + 0.9, lp.get(tex_arc, lnr_abs, phase))
        lane = lane * arcm
        gate = np.clip(prof(-S.get("dust_off", 0.05) - 0.03, 1.0) * 0.5, 0, 1) * arcm
    T1 = thread(lp.get(tex_thr, lnr_abs, phase), S.get("thr_w", 0.28))
    T2 = thread(lp.get(tex_fea, lnr_abs, phase), S.get("fea_w", 0.24))
    Cn = thread(fnp((G, G), 2.0, seed + 9, fmin=1 / 40, fmax=1 / 3.5), 0.36)
    gate1 = smoothstep(-0.2, 0.9, fnp((G, G), 2.6, seed + 20, fmin=1 / 90, fmax=1 / 12))
    gate2 = smoothstep(0.0, 1.0, fnp((G, G), 2.6, seed + 21, fmin=1 / 80, fmax=1 / 12))
    dwin = smoothstep(S.get("dust_in", 0.05) * R, S.get("dust_in", 0.05) * R * 2.6, r) * np.exp(-r / (S.get("dust_h", 0.7) * R))
    af = S.get('along_floor', 0.25)
    along = af + (1 - af) * smoothstep(-0.7, 0.9, Bn)
    tau = lane * along * (S.get('lane_base', 0.30) + S.get('t1w', 1.0) * T1 * (0.3 + 0.7 * gate1) + 0.30 * Cn * gate1)         + S.get("feather", 0.8) * gate * T2 * gate2 * (0.4 + 0.6 * Cn)
    mist = smoothstep(0.2, 1.4, fnp((G, G), 2.7, seed + 10, fmin=1 / 260, fmax=S.get('mist_fmax', 1 / 25)))
    tau = (tau + S.get('mist', 0.16) * mist * (0.3 + a)) * dwin * S.get("tau", 1.0)
    tau *= (fall + 0.10)
    if 'near_boost' in S:
        tau *= (1 - S['near_boost']) + S['near_boost'] * smoothstep(-0.25 * R, 0.35 * R, Y)
    tau = tau.astype(F32)
    # ---- HII density (inner side of arm ridge, strung along the dust lane)
    if mode == "arms":
        ah = prof(S.get("hii_shift", 0.28), S["sharp"] * 1.8)
    else:
        ah = prof(S.get("hii_shift_r", 0.0), 1.0)
        ah = ah / max(ah.max(), 1e-6)
    knots = smoothstep(S.get("knot0", 0.2), 1.6, fnp((G, G), 1.9, seed + 11, fmin=1 / 55, fmax=1 / 4))
    hii_d = ah * np.sqrt(B) * knots * smoothstep(0.08, 0.45, a) * (0.15 + a) * smoothstep(rin * 1.5, rin * 4.0, r) * fall_p
    hii_d *= np.exp(-r / (S.get("hii_h", 0.9) * R))
    ew = smoothstep(c * 0.98, c * 0.80, r)
    young, old, tau, hii_d, fall_p = young * ew, old * ew, tau * ew, hii_d * ew, fall_p * ew
    return dict(r=r, th=th, a=a, young=young.astype(F32), old=old.astype(F32), tau=tau, hii_d=hii_d.astype(F32),
                fall=fall_p.astype(F32), Y=Y, X=X)


def _points(dens, n, rng, S, power=1.0):
    d = np.maximum(dens, 0) ** power
    x, y = sample_cdf(d, n, rng)
    G = dens.shape[0]
    xp, yp = x - G / 2, y - G / 2
    f, _ = _plane_to_sky_fn(S)
    sx, sy = f(xp, yp)
    return sx.astype(np.float64), sy.astype(np.float64)


def hii_layer(sx, sy, S, rng, att, shape=(H, W)):
    """pink HII clumps: parent points spawn tight irregular children; 3 size classes + diffuse + hot blue cores."""
    n = len(sx)
    ch = S.get("hii_children", 5)
    k = 1 + rng.poisson(ch, n)
    px = np.repeat(sx, k)
    py = np.repeat(sy, k)
    spread = np.repeat(rng.uniform(2.0, 7.0, n), k)
    cx_ = px + rng.normal(0, 1, len(px)) * spread
    cy_ = py + rng.normal(0, 1, len(px)) * spread
    amp = np.exp(rng.normal(0, 0.9, len(px))) * np.repeat(np.exp(rng.normal(0, 0.7, n)), k)
    # attenuation of emission by local dust
    a_ = bsample(att, cx_.astype(F32).clip(0, shape[1] - 1), cy_.astype(F32).clip(0, shape[0] - 1))
    amp = amp * (0.5 + 0.5 * a_)
    size = np.exp(rng.normal(np.log(S.get('hii_size', 2.0)), 0.45, len(px)))
    img = np.zeros(shape + (3,), F32)
    hacol = np.array([1.0, 0.20, 0.34], F32)
    for lo, hi, sg in ((0, 1.6, 1.0), (1.6, 2.6, 1.9), (2.6, 99, 3.6)):
        sel = (size >= lo) & (size < hi)
        t = np.zeros(shape + (3,), F32)
        splat(t, cx_[sel], cy_[sel], np.ones((sel.sum(), 3), F32) * amp[sel, None] * (sg ** 2 * 1.0))
        img += blur(t, sg) * hacol * (1.0 / (sg ** 0.4))
        # hot blue-white cluster at the heart
        t2 = np.zeros(shape + (3,), F32)
        sel2 = sel & (amp > np.median(amp))
        splat(t2, cx_[sel2], cy_[sel2], np.ones((sel2.sum(), 3), F32) * amp[sel2, None] * 0.7)
        img += blur(t2, 0.9) * np.array([0.55, 0.72, 1.0], F32) * 0.5
    # diffuse H-alpha haze around parents
    t3 = np.zeros(shape + (3,), F32)
    splat(t3, sx, sy, np.ones((n, 3), F32))
    img += blur(t3, 9.0) * hacol * 55.0 * S.get("hii_haze", 0.35)
    return img * S.get("hii_gain", 1.0)


def bulge_layer(S, shape=(H, W)):
    b = S["bulge"]
    pa = S["pa"] + b.get("dpa", 0.0)
    I = sersic(shape, S["cx"], S["cy"], pa, b["q"], b["re"], b["n"], b["amp"], soft=b.get("soft", 6.0))
    if "halo" in b:
        h = b["halo"]
        I = I + sersic(shape, S["cx"], S["cy"], pa, h["q"], h["re"], h["n"], h["amp"], soft=h.get("soft", 2.0))
    # radial colour: golden core -> paler outside
    rn = np.clip(np.log1p(I / b["amp"]) / 3.0, 0, 1)[..., None]
    c_core = np.array(b.get("c_core", (1.0, 0.80, 0.52)), F32)
    c_out = np.array(b.get("c_out", (0.95, 0.85, 0.72)), F32)
    return I[..., None] * (c_out * (1 - rn) + c_core * rn)


def compose(S, verbose=True):
    """linear light of the galaxy: smooth populations + resolved-star grain + HII + bulge, dust-attenuated."""
    import time
    t0 = time.time()
    rng = np.random.default_rng(S["seed"] + 500)
    P = build(S)
    if verbose:
        print("  plane built %.1fs" % (time.time() - t0), flush=True)
    ci = np.cos(np.radians(S["inc"]))
    young_s = project_map(P["young"], S)
    if S.get('young_blur'):
        young_s = ndi.gaussian_filter(young_s, S['young_blur'])
    old_s = project_map(P["old"], S)
    tau_s = project_map(P["tau"], S)
    near = (P["Y"] > 0).astype(F32) if S.get("near_bulge", True) else np.ones_like(P["Y"])
    tau_near = project_map(P["tau"] * near, S)
    if S.get('tau_blur'):
        tau_s = ndi.gaussian_filter(tau_s, S['tau_blur']); tau_near = ndi.gaussian_filter(tau_near, S['tau_blur'])
    if S.get('thick'):
        old_s = ndi.gaussian_filter(old_s, (S['thick'], 0.0))
        young_s = ndi.gaussian_filter(young_s, (S['thick'], 0.0))
        tau_s = ndi.gaussian_filter(tau_s, (S.get('thick_tau', 1.0), 0.0))
        tau_near = ndi.gaussian_filter(tau_near, (S.get('thick_tau', 1.0), 0.0))
    kr = np.array(S.get('kr', (0.78, 1.0, 1.3)), F32)         # dust reddening: blue extinguished more
    att = np.exp(-tau_s[..., None] * kr * S.get("tau_gain", 1.0))
    att_g = np.exp(-tau_s * 0.9 * S.get("tau_gain", 1.0))
    # colour of the disc: gold in the inner part -> blue outward (map via plane radius)
    rpl = project_map((P["r"] / S["R"]).astype(F32), S)
    gold = np.array(S.get("c_old", (1.0, 0.80, 0.55)), F32)
    blue = np.array(S.get("c_young", (0.50, 0.68, 1.0)), F32)
    old_col = gold[None, None, :] * (1 - smoothstep(0.1, 0.9, rpl))[..., None] + np.array(S.get("c_old_out", (0.9, 0.85, 0.80)), F32) * smoothstep(0.1, 0.9, rpl)[..., None]
    # smooth light
    sm = S.get("smooth", 0.55)
    lin = old_s[..., None] * old_col * S.get("k_old", 0.30) + young_s[..., None] * blue * S.get("k_young", 0.85) * sm
    # ---- resolved stars (grain)
    Gp = P["young"].shape[0]
    n_y, n_o = S.get("n_young", 160000), S.get("n_old", 120000)
    ysx, ysy = _points(P["young"], n_y, rng, S, power=S.get("grain_pow", 1.2))
    osx, osy = _points(P["old"] * (0.3 + P["a"]), n_o, rng, S, power=1.0)
    tot_y = float(young_s.sum()) * S.get("k_young", 0.85) * (1 - sm) * S.get("grain_gain", 1.0)
    tot_o = float(old_s.sum()) * S.get("k_old", 0.30) * S.get("old_grain", 0.55)
    g_y = star_layer(ysx, ysy, tot_y, None, "young", rng, alpha=S.get("alpha", 1.12), dyn=S.get("dyn", 500.0), tint=0.78)
    g_o = star_layer(osx, osy, tot_o, gold * 0.9, "old", rng, alpha=S.get('old_alpha', 1.3), dyn=S.get('old_dyn', 120.0), tint=0.45)
    lin = (lin + g_y + g_o) * att
    if verbose:
        print("  grain %.1fs" % (time.time() - t0), flush=True)
    # ---- HII
    if S.get('n_hii', 900) > 0:
        hx, hy_ = _points(P["hii_d"], S.get("n_hii", 900), rng, S, power=1.0)
        lin = lin + hii_layer(hx, hy_, S, rng, att_g, ) * np.exp(-0.5 * tau_s)[..., None]
    # ---- bulge (dust in front only on the near half)
    bl = bulge_layer(S)
    bl = bl * np.exp(-tau_near[..., None] * kr * S.get("tau_gain", 1.0) * 0.9)
    lin = lin + bl
    # nucleus
    nu = S.get("nucleus")
    if nu:
        Yg, Xg = np.mgrid[0:H, 0:W].astype(F32)
        d2 = (Xg - S["cx"]) ** 2 + (Yg - S["cy"]) ** 2
        lin = lin + (nu["amp"] * np.exp(-d2 / (2 * nu["sig"] ** 2)))[..., None] * np.array(nu.get("col", (1.0, 0.88, 0.62)), F32)
    if verbose:
        print("  composed %.1fs" % (time.time() - t0), flush=True)
    return (lin * S.get('gain', 1.0)).astype(F32), dict(tau=tau_s, P=P)
