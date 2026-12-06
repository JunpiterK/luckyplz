"""Find a seamless 'play it twice' seam for a song.

Model: out = x[:sb] ++ x[sa:]  with sa = sb - L (jump back by L samples at sb).
The music right before sb must match the music right before sa (and after), so
continuing from sa sounds like the song simply goes on.

Steps
 1. beat grid: fine comb search of BPM + phase on spectral-flux onset envelope
 2. beat-synchronous features: chroma(12) + log band energy(24), z-scored, L2
 3. cosine matrix C; diagonal window score over [-W, +W) beats
 4. constraints: sa after intro, sb before ending, L >= frac * song, L multiple of 4 beats
 5. sample-exact refine of L by waveform cross-correlation around the seam
 6. seam point = strongest onset near sb (downbeat), short crossfade ending just before it
"""
import sys, json
import numpy as np
from scipy.io import wavfile
from scipy.signal import stft

HOP = 512
NFFT = 2048


def load(path):
    sr, x = wavfile.read(path)
    x = x.astype(np.float32) / 32768.0
    if x.ndim == 1:
        x = x[:, None]
    return sr, x


def features(mono, sr):
    f, t, Z = stft(mono, fs=sr, nperseg=NFFT, noverlap=NFFT - HOP, boundary=None, padded=False)
    M = np.abs(Z)
    L = np.log1p(100 * M)
    flux = np.concatenate([[0], np.maximum(0, np.diff(L, axis=1)).sum(axis=0)])
    # low-band flux (kick) for downbeat accent
    lowm = (f > 30) & (f < 180)
    lflux = np.concatenate([[0], np.maximum(0, np.diff(L[lowm], axis=1)).sum(axis=0)])
    # chroma
    m = (f > 55) & (f < 4000)
    pcs = np.round(12 * np.log2(f[m] / 440.0)).astype(int) % 12
    P = M[m] ** 2
    chroma = np.zeros((12, M.shape[1]))
    for k in range(12):
        chroma[k] = P[pcs == k].sum(axis=0)
    chroma = chroma / (chroma.sum(axis=0, keepdims=True) + 1e-12)
    # 24 log-spaced bands
    edges = np.geomspace(40, 16000, 25)
    bands = np.zeros((24, M.shape[1]))
    for k in range(24):
        mm = (f >= edges[k]) & (f < edges[k + 1])
        bands[k] = np.log1p(1000 * (M[mm] ** 2).mean(axis=0)) if mm.any() else 0
    return flux, lflux, chroma, bands, sr / HOP


def comb_score(flux, fps, bpm, ph):
    period = fps * 60.0 / bpm
    idx = np.arange(ph, len(flux) - 1, period)
    i0 = np.floor(idx).astype(int)
    fr = idx - i0
    v = flux[i0] * (1 - fr) + flux[i0 + 1] * fr
    return v.mean()


def beat_grid(flux, fps, bpm0):
    # smooth flux a little
    k = np.hanning(5); k /= k.sum()
    fl = np.convolve(flux, k, 'same')
    best = None
    for bpm in np.arange(bpm0 - 1.5, bpm0 + 1.5, 0.01):
        period = fps * 60 / bpm
        for ph in np.linspace(0, period, 48, endpoint=False):
            s = comb_score(fl, fps, bpm, ph)
            if best is None or s > best[0]:
                best = (s, bpm, ph)
    _, bpm, ph = best
    # phase fine
    period = fps * 60 / bpm
    for ph2 in np.linspace(ph - period / 48, ph + period / 48, 25):
        s = comb_score(fl, fps, bpm, ph2)
        if s > best[0]:
            best = (s, bpm, ph2)
    return best[1], best[2] / fps


def beat_sync(feat, fps, bpm, t0, nbeats):
    per = 60 / bpm
    out = []
    for k in range(nbeats):
        a = int((t0 + k * per) * fps)
        b = int((t0 + (k + 1) * per) * fps)
        out.append(feat[:, a:max(b, a + 1)].mean(axis=1))
    return np.array(out)


def analyze(path, bpm0, frac=0.45, W=8, intro_min=4.0, tail_min=4.0):
    sr, x = load(path)
    mono = x.mean(axis=1)
    dur = len(mono) / sr
    flux, lflux, chroma, bands, fps = features(mono, sr)
    bpm, t0 = beat_grid(flux, fps, bpm0)
    per = 60 / bpm
    nb = int((dur - t0) / per) - 1
    # downbeat phase: which beat mod 4 has the most low-band onset energy
    acc = np.zeros(4)
    for k in range(nb):
        i = int((t0 + k * per) * fps)
        acc[k % 4] += lflux[max(0, i - 1):i + 2].max() + 0.5 * flux[max(0, i - 1):i + 2].max()
    dphase = int(np.argmax(acc))
    F = np.vstack([beat_sync(chroma, fps, bpm, t0, nb).T * 3, beat_sync(bands, fps, bpm, t0, nb).T]).T
    F = (F - F.mean(axis=0)) / (F.std(axis=0) + 1e-9)
    F = F / (np.linalg.norm(F, axis=1, keepdims=True) + 1e-9)
    C = F @ F.T
    # beat-level loudness
    bl = np.array([20 * np.log10(np.sqrt(np.mean(mono[int((t0 + k * per) * sr):int((t0 + (k + 1) * per) * sr)] ** 2)) + 1e-9) for k in range(nb)])
    cands = []
    for L in range(4 * ((int(frac * nb) + 3) // 4), nb, 4):
        d = np.diagonal(C, offset=L)  # d[i] = C[i, i+L]
        for i in range(W, len(d) - W):
            j = i + L
            if (t0 + i * per) < intro_min or (dur - (t0 + j * per)) < tail_min:
                continue
            s_pre = d[i - W:i].mean()
            s_post = d[i:i + W].mean()
            s = 0.5 * s_pre + 0.5 * s_post
            down = ((j - dphase) % 4 == 0)
            cands.append((s + (0.03 if down else 0), s_pre, s_post, i, j, L))
    cands.sort(reverse=True)
    return dict(sr=sr, x=x, mono=mono, dur=dur, bpm=bpm, t0=t0, per=per, nb=nb, dphase=dphase, acc=acc,
                cands=cands, C=C, bl=bl, flux=flux, fps=fps)


def refine(A, i, j):
    """sample-exact lag between beat i and beat j; returns (sa, sb, L, rho)"""
    sr, mono, per, t0 = A['sr'], A['mono'], A['per'], A['t0']
    ta = t0 + i * per
    tb = t0 + j * per
    Lg = int(round((tb - ta) * sr))
    w = int(1.2 * sr)
    cb = int(tb * sr)
    seg_b = mono[cb - w:cb + w // 2]
    best = None
    rng = int(0.03 * sr)
    # coarse-to-fine via FFT correlation
    ca = cb - Lg
    seg_a = mono[ca - w - rng:ca + w // 2 + rng]
    from scipy.signal import correlate
    corr = correlate(seg_a, seg_b, mode='valid')
    k = int(np.argmax(corr))
    L = Lg + (rng - k)
    sa = cb - L
    a = mono[sa - w:sa + w // 2]
    b = mono[cb - w:cb + w // 2]
    rho = float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12))
    return sa, cb, L, rho


def onset_near(A, sb, search=0.25):
    """strongest onset within +-search seconds of sample sb (b side)."""
    fps, flux, sr = A['fps'], A['flux'], A['sr']
    c = int(sb / sr * fps)
    r = int(search * fps)
    seg = flux[c - r:c + r + 1]
    k = int(np.argmax(seg))
    return int((c - r + k) * HOP + NFFT // 2)  # approx sample of onset frame center


if __name__ == '__main__':
    path, bpm0 = sys.argv[1], float(sys.argv[2])
    frac = float(sys.argv[3]) if len(sys.argv) > 3 else 0.45
    A = analyze(path, bpm0, frac)
    print('file', path.split('/')[-1].split('\\')[-1], 'dur %.2f bpm %.3f t0 %.3f per %.4f nb %d dphase %d acc %s' %
          (A['dur'], A['bpm'], A['t0'], A['per'], A['nb'], A['dphase'], np.round(A['acc'], 1)))
    seen = []
    for c in A['cands']:
        s, sp, so, i, j, L = c
        if any(abs(i - a) < 8 and abs(j - b) < 8 for a, b in seen):
            continue
        seen.append((i, j))
        sa, sb, Ls, rho = refine(A, i, j)
        print('score %.3f pre %.3f post %.3f  a=beat%d(%.2fs) b=beat%d(%.2fs) L=%d beats (%.2fs) rho=%.3f  down=%s  out=%.1fs' %
              (s, sp, so, i, A['t0'] + i * A['per'], j, A['t0'] + j * A['per'], L, Ls / A['sr'], rho,
               (j - A['dphase']) % 4 == 0, A['dur'] + Ls / A['sr']))
        if len(seen) >= 8:
            break
