"""Aurora generator: folded emissive curtains ray-marched in a real geometry (km), then rendered through a Cam.

Each Curtain is a sheet of thickness `th` km whose centre-line in the (X east, Z north) plane is a folded curve
zc(X); rays run along the magnetic field (inclination `incl`, so they converge on the magnetic zenith);
emission is   bright lower border (sharp) -> exponential fade upward -> faint red at great height,
with a pink/violet fringe at the bottom.  Ray structure is log-normal multi-scale noise along X.
Everything is parameterised so s005 (green arcs), s015 (pink S-ribbon / corona) etc. share the code.
"""
import numpy as np
from skylib import *

GREEN = np.array([0.20, 1.00, 0.36], F32)
PINK = np.array([1.00, 0.16, 0.58], F32)
VIOLET = np.array([0.55, 0.22, 1.00], F32)
RED = np.array([0.95, 0.10, 0.10], F32)


class Curtain:
    def __init__(self, Z0, folds, Xc, L, bright, Yb0=100.0, ut=30.0, th=4.5, seed=0, incl=76.0,
                 green=1.0, pink=0.5, pink_h=9.0, violet=0.0, red=0.05, ray_contrast=1.0, ray_scale=1.0,
                 base_wob=1.0, X0=-900.0, base_ray=0.7, lean=0.0, soft=1.0, height_var=0.0, alt_max=260.0):
        self.alt_max = alt_max
        self.lean, self.soft, self.height_var = lean, soft, height_var
        self.base_ray = base_ray
        self.Z0, self.folds, self.Xc, self.L, self.bright = Z0, folds, Xc, L, bright
        self.Yb0, self.ut, self.th = Yb0, ut, th
        self.cot = 1.0 / np.tan(np.deg2rad(incl))
        self.green, self.pink, self.pink_h, self.violet, self.red = green, pink, pink_h, violet, red
        self.X0, self.dX = X0, 0.05
        n = int(-2 * X0 / self.dX)
        s = seed * 13
        rs = ray_scale
        # lookup tables along world X  (sample = 0.05 km)
        f1 = fnoise((n,), 1.5, s + 2, fmin=1 / (45 * rs), fmax=1 / (5 * rs))        # ~0.25..2 km  fine rays
        f2 = fnoise((n,), 1.7, s + 3, fmin=1 / (260 * rs), fmax=1 / (35 * rs))      # ~2..13 km   ray bundles
        f3 = fnoise((n,), 2.0, s + 6, fmin=1 / 2000, fmax=1 / 220)                  # 10..100 km  patches
        lr = ray_contrast * (0.50 * f1 + 0.70 * f2 + 0.85 * f3)
        r = np.exp(1.0 * lr)
        self.ray = (r / r.mean()).astype(F32)
        self.nf = fnoise((n,), 2.0, s + 1, fmin=1 / 8000, fmax=1 / 500)             # fold wobble
        self.nb = (fnoise((n,), 2.2, s + 4, fmin=1 / 2400, fmax=1 / 300) * 3.5 +
                   fnoise((n,), 1.6, s + 5, fmin=1 / 140, fmax=1 / 12) * 0.9 * base_wob).astype(F32)  # base altitude km
        self.env = fnoise((n,), 2.4, s + 7, fmin=1 / 10000, fmax=1 / 1200)
        self.lt = (fnoise((n,), 2.0, s + 8, fmin=1 / 900, fmax=1 / 60) * 0.5).astype(F32)   # ray lean (fans / bundles)
        h1 = fnoise((n,), 1.4, s + 9, fmin=1 / 400, fmax=1 / 4)
        self.hv = np.exp(0.6 * h1).astype(F32)                                              # per-ray height factor
        self.ph = [(A, lam, ph) for (A, lam, ph) in folds]

    def tab(self, arr, X):
        """linear lookup of a table sampled every dX km starting at X0 (float32 arithmetic)"""
        t = (X - self.X0) * F32(1.0 / self.dX)
        i = t.astype(np.int32)
        np.clip(i, 0, len(arr) - 2, out=i)
        fr = t - i
        return arr[i] * (1 - fr) + arr[i + 1] * fr

    def build_luts(self):
        Xs = (self.X0 + np.arange(len(self.ray)) * self.dX).astype(F32)
        z = self.Z0 + 0 * Xs
        for (A, lam, ph) in self.ph:
            z = z + A * np.sin(2 * np.pi * Xs / lam + ph)
        self.zc_t = (z + 14.0 * self.nf).astype(F32)
        self.env_t = (np.exp(-((Xs - self.Xc) / self.L) ** 2) * np.clip(0.55 + 0.45 * self.env, 0.05, 1.5)).astype(F32)
        rc = np.clip(self.ray, 0.03, 8.0)
        self.rc_t = rc.astype(F32)
        self.yb_t = (self.Yb0 + self.nb - self.base_ray * np.log(rc + 0.2)).astype(F32)


    def zextent(self):
        a = sum(abs(A) for A, _, _ in self.ph) + 14 * 3
        return self.Z0 - a - 40, self.Z0 + a + 40


def march(cam, curtains, rows=None, n_steps=None, progress=True):
    """cam: Cam at final resolution.  returns (3,H,W) linear aurora emission."""
    a, fwd, up = cam.rays()
    H, W = cam.H, cam.W
    img = np.zeros((3, H, W), F32)
    jit = np.random.default_rng(1234)
    for ci, c in enumerate(curtains):
        c.build_luts()
        zmin, zmax = c.zextent()
        steps = n_steps or int(np.ceil((zmax - zmin) / (c.th * 0.5)))
        dz = (zmax - zmin) / steps
        norm = dz / (c.th * 1.7725)
        # only rows whose ray can reach altitude 60..600 km while inside [zmin,zmax]
        for Z in np.linspace(zmin, zmax, steps).astype(F32):
            tt = (Z / np.maximum(fwd, 1e-3))[:, None]
            alt_all = (up[:, None] * tt)[:, 0]
            rowsel = (alt_all > 55) & (alt_all < 700) & (fwd > 1e-3)
            if not rowsel.any():
                continue
            r0, r1 = np.where(rowsel)[0][[0, -1]]
            r1 += 1
            Zp = Z + dz * (jit.random((r1 - r0, W)).astype(F32) - 0.5)      # per-pixel jitter: no slice lattice
            ttr = Zp / np.maximum(fwd[r0:r1], 1e-3)[:, None]
            X = a[None, :] * ttr
            A = (up[r0:r1, None] * ttr) + 0 * X                          # altitude km
            q = Zp - c.tab(c.zc_t, X) - (A - 100.0) * c.cot
            fx = np.exp(-(q / c.th) ** 2).astype(F32)
            sel = fx > 0.03
            if not sel.any():
                continue
            Xs, As, fxs = X[sel], A[sel], fx[sel]
            envx = c.tab(c.env_t, Xs)
            Yb = c.tab(c.yb_t, Xs)
            u = As - Yb
            if c.lean:
                Xr = Xs + c.lean * c.tab(c.lt, Xs) * np.maximum(u, -20.0)
                rc = c.tab(c.rc_t, Xr)
                hv = c.tab(c.hv, Xr)
            else:
                rc = c.tab(c.rc_t, Xs)
                hv = 1.0
            sm = smoothstep(-1.6 * c.soft, 1.1 * c.soft, u) ** 1.3
            upu = np.maximum(u, 0)
            hh = c.ut * (0.55 + 0.45 * np.minimum(rc, 2.5)) * (1.0 + c.height_var * (hv - 1.0))
            wg = sm * np.exp(-upu / hh) * np.exp(-np.maximum(As - c.alt_max, 0) / 45.0)
            # fringe: pink/violet hugging the lower border (a little below it, thin above it)
            wp = (smoothstep(-5.0, 0.0, u) * np.exp(-upu / (c.pink_h * np.clip(rc, 0.3, 2.0)))) * 1.3 * np.clip(rc, 0.2, 2.5) ** 0.6
            wv = smoothstep(-2.0, 12.0, u) * np.exp(-np.maximum(u - 12.0, 0) / 30.0) * smoothstep(0, 60, u + 60)
            if c.alt_max > 300:
                wv = smoothstep(-2.0, 12.0, u) * np.exp(-np.maximum(u - 12.0, 0) / (c.ut * 1.6)) * np.exp(-np.maximum(As - c.alt_max, 0) / 60.0)
            wr = smoothstep(95.0, 170.0, u) * np.exp(-np.maximum(u - 170.0, 0) / 40.0) * np.exp(-np.maximum(As - 330.0, 0) / 40.0)
            e = fxs * envx * rc ** 0.85 * c.bright * norm
            for ch in range(3):
                col = (GREEN[ch] * c.green * wg + PINK[ch] * c.pink * wp + VIOLET[ch] * c.violet * wv * wg.clip(0.3, 1) +
                       RED[ch] * c.red * wr)
                sub = img[ch, r0:r1]
                sub[sel] += (e * col).astype(F32)
        if progress:
            print("   aurora curtain %d done" % ci, flush=True)
    return img


def ray_streaks(img_lin, seed, strength=0.18, scale=1.0):
    """hi-res vertical striation detail multiplied in where the aurora is bright (rays are finer than the march)"""
    C, H, W = img_lin.shape
    lum = luma(img_lin)
    fine = fnoise((H, W), 1.6, seed, fmin=1 / 90, fmax=1 / 4.0, aniso=(7.0 * scale, 1.0))
    gate = np.clip(lum * 4.0, 0, 1)
    return img_lin * (1 + strength * fine * gate)[None]
