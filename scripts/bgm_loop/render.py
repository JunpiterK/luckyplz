"""Render 'twice through' versions with a sample-aligned seam, and check the seam.

usage: render.py <wav> <bpm0> <ta> <tb> <out.wav> [fade_out_sec] [trim_lead 0/1]
  ta, tb = beat-grid times (s) of the jump target (a) and jump point (b) from rank.py
"""
import sys, os, json
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt, correlate
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from loopfind import analyze, features, beat_grid, HOP
from seam import integral, nov


def hp_env(x, sr, fc=1500, ms=1.0):
    sos = butter(4, fc, 'hp', fs=sr, output='sos')
    y = sosfiltfilt(sos, x)
    hop = int(sr * ms / 1000)
    n = len(y) // hop
    e = np.sqrt((y[:n * hop].reshape(n, hop) ** 2).mean(axis=1) + 1e-12)
    le = np.log(e)
    d = np.maximum(0, np.diff(le, prepend=le[0]))
    return d, hop


def lp_sig(x, sr, fc=200):
    sos = butter(4, fc, 'lp', fs=sr, output='sos')
    return sosfiltfilt(sos, x)


def align(mono, sr, ta, tb, per):
    """return L (samples) so that mono[tb*sr] ~ mono[tb*sr - L]; and onset sample at b.
    Prior = the beat grid (constant tempo, ta/tb on the grid). An onset-envelope cross-correlation
    over +-4 beats may move it by at most 12 ms, and only when it clearly beats the grid lag."""
    d, hop = hp_env(mono, sr)
    fps = sr / hop
    Lg = (tb - ta)
    win = 4.0 * per
    ib0, ib1 = int((tb - win) * fps), int((tb + win) * fps)
    seg_b = d[ib0:ib1]

    def cc(k):
        ia0 = ib0 - int(round(Lg * fps)) + k
        seg_a = d[ia0:ia0 + len(seg_b)]
        return np.dot(seg_a - seg_a.mean(), seg_b - seg_b.mean()) / (np.std(seg_a) * np.std(seg_b) * len(seg_b) + 1e-12)
    c0 = cc(0)
    best = max((cc(k), k) for k in range(-int(0.012 * fps), int(0.012 * fps) + 1))
    cenv, k = best
    if cenv < c0 + 0.05 or cenv < 0.3:
        k = 0
        cenv = c0
    L = int(round((Lg * fps - k) * hop))
    lo = lp_sig(mono, sr)
    cb = int(tb * sr)
    w = int(per * sr)
    b = lo[cb - w:cb + w]
    a = lo[cb - L - w:cb - L + w]
    bestw = (float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12)), 0)
    # onset at b: strongest env rise within +-40 ms of tb
    i0 = int((tb - 0.04) * fps)
    i1 = int((tb + 0.04) * fps)
    ion = i0 + int(np.argmax(d[i0:i1]))
    onset = ion * hop
    return L, onset, cenv, bestw[0]


def render(x, sr, sa, sb, xf_ms, shape):
    xf = int(sr * xf_ms / 1000)
    t = np.linspace(0, 1, xf, endpoint=False)[:, None]
    if shape == 'lin':
        go, gi = 1 - t, t
    else:
        go, gi = np.cos(t * np.pi / 2), np.sin(t * np.pi / 2)
    mid = x[sb - xf:sb] * go + x[sa - xf:sa] * gi
    return np.concatenate([x[:sb - xf], mid, x[sa:]])


def seam_check(y, sr, bpm0, seam_s, label):
    mono = y.mean(axis=1)
    flux, lflux, chroma, bands, fps = features(mono, sr)
    bpm, t0 = beat_grid(flux, fps, bpm0)
    per = 60 / bpm
    nb = int((len(mono) / sr - t0) / per) - 1
    from loopfind import beat_sync
    F = np.vstack([beat_sync(chroma, fps, bpm, t0, nb).T * 3, beat_sync(bands, fps, bpm, t0, nb).T]).T
    F = (F - F.mean(axis=0)) / (F.std(axis=0) + 1e-9)
    F = F / (np.linalg.norm(F, axis=1, keepdims=True) + 1e-9)
    C = F @ F.T
    I = integral(C)
    js = int(round((seam_s - t0) / per))
    res = {}
    for w in (4, 8):
        allv = np.array([nov(I, j - w, j, j, j + w) for j in range(8, nb - 8)])
        sv = nov(I, js - w, js, js, js + w)
        res['pct%d' % w] = float((allv < sv).mean() * 100)
    # local beat-phase continuity: onset envelope comb phase before vs after seam (+-6 beats)
    def phase(t_from, t_to):
        a, b = int(t_from * fps), int(t_to * fps)
        fl = flux[a:b]
        P = per * fps
        best = None
        for ph in np.linspace(0, P, 200, endpoint=False):
            idx = np.arange(ph, len(fl) - 1, P).astype(int)
            v = fl[idx].mean()
            if best is None or v > best[0]:
                best = (v, ph)
        return ((a + best[1]) / fps - t0) % per
    p_pre = phase(seam_s - 6 * per, seam_s)
    p_post = phase(seam_s, seam_s + 6 * per)
    dph = (p_post - p_pre + per / 2) % per - per / 2
    res['beat_phase_jump_ms'] = float(dph * 1000)
    # short-term loudness around seam (50 ms)
    w = int(0.05 * sr)
    c = int(seam_s * sr)
    r = [20 * np.log10(np.sqrt(np.mean(mono[i:i + w] ** 2)) + 1e-9) for i in range(c - 6 * w, c + 6 * w, w)]
    res['rms50_around'] = [round(v, 1) for v in r]
    res['bpm'] = round(bpm, 3)
    print(label, json.dumps(res))
    return res


if __name__ == '__main__':
    path, bpm0, bi, bj, out = sys.argv[1], float(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
    fade_out = float(sys.argv[6]) if len(sys.argv) > 6 else 0.03
    trim_lead = int(sys.argv[7]) if len(sys.argv) > 7 else 0
    sr, x = wavfile.read(path)
    x = x.astype(np.float64) / 32768.0
    mono = x.mean(axis=1)
    A = analyze(path, bpm0, 0.3)
    per = A['per']
    ta = A['t0'] + bi * per
    tb = A['t0'] + bj * per
    L, onset, cenv, cw = align(mono, sr, ta, tb, per)
    # local tempo drift: beat phase of the original right after a and right before b (12 beats each)
    fl, fps = A['flux'], A['fps']
    k5 = np.hanning(5); k5 /= k5.sum()
    fls = np.convolve(fl, k5, 'same')

    def local_phase(t_from, t_to, t_ref):
        best = None
        for dph in np.linspace(-0.03, 0.03, 121):
            idx = (t_ref + dph + per * np.arange(-40, 41)) * fps
            idx = idx[(idx >= t_from * fps) & (idx < t_to * fps - 1)]
            i0 = np.floor(idx).astype(int); fr = idx - i0
            v = (fls[i0] * (1 - fr) + fls[i0 + 1] * fr).mean()
            if best is None or v > best[0]:
                best = (v, dph)
        return best[1]
    pa = local_phase(ta, ta + 12 * per, ta)
    pb = local_phase(tb - 12 * per, tb, tb)
    drift = pb - pa
    corr_ms = 0.0
    if 0.002 < abs(drift) < 0.02:
        corr_ms = drift * 1000
        L = L + int(round(drift * sr))
    sb = onset - int(0.003 * sr)
    sa = sb - L
    # waveform similarity of aligned windows
    w = int(0.5 * sr)
    a_, b_ = mono[sa - w:sa + w], mono[sb - w:sb + w]
    rho = float(np.dot(a_, b_) / (np.linalg.norm(a_) * np.linalg.norm(b_) + 1e-12))
    xf_ms, shape = (180, 'lin') if rho > 0.75 else (45, 'eqp')
    y = render(x, sr, sa, sb, xf_ms, shape)
    seam_out = (sb) / sr  # seam position in output (end of crossfade)
    lead = 0
    if trim_lead:
        m = y.mean(axis=1)
        w10 = int(0.01 * sr)
        k = 0
        while k + w10 < len(m) and 20 * np.log10(np.sqrt(np.mean(m[k:k + w10] ** 2)) + 1e-12) < -45:
            k += w10
        lead = max(0, k - int(0.02 * sr))
        y = y[lead:]
        nfi = int(0.01 * sr)
        y[:nfi] *= np.linspace(0, 1, nfi)[:, None]
        seam_out -= lead / sr
    nfo = int(fade_out * sr)
    y[-nfo:] *= (np.cos(np.linspace(0, np.pi / 2, nfo)) ** 2)[:, None]
    info = dict(src=os.path.basename(path), bpm=round(A['bpm'], 3), t0=round(A['t0'], 4), bi=bi, bj=bj, ta=round(ta, 4), tb=round(tb, 4),
                sa=round(sa / sr, 4), sb=round(sb / sr, 4), L_s=round(L / sr, 4), env_corr=round(float(cenv), 3),
                low_corr=round(float(cw), 3), rho=round(rho, 3), xfade_ms=xf_ms, shape=shape,
                phase_a_ms=round(pa * 1000, 1), phase_b_ms=round(pb * 1000, 1), drift_fix_ms=round(corr_ms, 1),
                lead_trim_s=round(lead / sr, 3), seam_out_s=round(seam_out, 3), dur_out=round(len(y) / sr, 3), fade_out=fade_out)
    print(json.dumps(info))
    seam_check(y, sr, bpm0, seam_out, 'seam')
    wavfile.write(out, sr, np.clip(y * 32767, -32768, 32767).astype(np.int16))
    with open(out + '.json', 'w') as f:
        json.dump(info, f)
