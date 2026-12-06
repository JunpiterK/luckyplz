"""Measure yutnori wavs: loudness, tempo, beat grid, intro/ending, per-second energy."""
import sys, json, subprocess, re
import numpy as np
from scipy.io import wavfile
from scipy.signal import stft

def load(path):
    sr, x = wavfile.read(path)
    x = x.astype(np.float32) / 32768.0
    if x.ndim == 1:
        x = x[:, None]
    return sr, x

def ebur128(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True)
    t = r.stderr
    I = re.findall(r'I:\s+(-?[\d.]+) LUFS', t)
    LRA = re.findall(r'LRA:\s+(-?[\d.]+) LU', t)
    pk = re.findall(r'Peak:\s+(-?[\d.]+) dBFS', t)
    return float(I[-1]), float(LRA[-1]), float(pk[-1])

def onset_env(mono, sr, hop=512, n=2048):
    f, t, Z = stft(mono, fs=sr, nperseg=n, noverlap=n - hop, boundary=None, padded=False)
    S = np.log1p(100 * np.abs(Z))
    flux = np.maximum(0, np.diff(S, axis=1)).sum(axis=0)
    flux = np.concatenate([[0], flux])
    return flux, sr / hop, S, f

def tempo(flux, fps, lo=60, hi=200):
    x = flux - flux.mean()
    ac = np.correlate(x, x, 'full')[len(x) - 1:]
    best = None
    lags = np.arange(int(fps * 60 / hi), int(fps * 60 / lo) + 1)
    # weight toward 120 bpm (log-gaussian) to choose metrical level
    for L in lags:
        bpm = 60 * fps / L
        w = np.exp(-0.5 * (np.log2(bpm / 120) / 0.9) ** 2)
        v = ac[L] * w
        if best is None or v > best[0]:
            best = (v, L)
    L = best[1]
    # parabolic refine
    a, b, c = ac[L - 1], ac[L], ac[L + 1]
    d = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0
    return 60 * fps / (L + d)

def beat_phase(flux, fps, bpm):
    period = fps * 60 / bpm
    n = len(flux)
    best = None
    for ph in np.linspace(0, period, 64, endpoint=False):
        idx = np.arange(ph, n, period).astype(int)
        v = flux[idx].mean()
        if best is None or v > best[0]:
            best = (v, ph)
    return best[1] / fps  # seconds of first beat

def main(path):
    sr, x = load(path)
    mono = x.mean(axis=1)
    dur = len(mono) / sr
    I, LRA, pk = ebur128(path)
    flux, fps, S, f = onset_env(mono, sr)
    bpm = tempo(flux, fps)
    b0 = beat_phase(flux, fps, bpm)
    # per-0.5s RMS dB
    win = int(sr * 0.5)
    rms = [20 * np.log10(np.sqrt(np.mean(mono[i:i + win] ** 2)) + 1e-9) for i in range(0, len(mono), win)]
    # leading/trailing silence (< -50 dBFS sample-level abs smoothed)
    a = np.abs(mono)
    thr = 10 ** (-50 / 20)
    nz = np.where(a > thr)[0]
    lead = nz[0] / sr if len(nz) else 0
    trail = dur - nz[-1] / sr if len(nz) else 0
    # brightness / bass ratio
    spec = np.abs(np.fft.rfft(mono[: sr * 30] * np.hanning(min(len(mono), sr * 30))))
    fr = np.fft.rfftfreq(min(len(mono), sr * 30), 1 / sr)
    cent = float((spec * fr).sum() / spec.sum())
    bass = float(spec[fr < 150].sum() / spec.sum())
    # key (major/minor) via chroma correlation
    pc = np.zeros(12)
    mag = np.abs(np.fft.rfft(mono[: sr * 60]))
    fr2 = np.fft.rfftfreq(min(len(mono), sr * 60), 1 / sr)
    m = (fr2 > 60) & (fr2 < 2000)
    notes = np.round(12 * np.log2(fr2[m] / 440)).astype(int) % 12
    np.add.at(pc, notes, mag[m] ** 2)
    pc = np.roll(pc, -3)  # A-index 0 -> C-index 0
    maj = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
    mnr = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
    names = 'C C# D D# E F F# G G# A A# B'.split()
    best = max([(np.corrcoef(pc, np.roll(maj, k))[0, 1], names[k] + ' major') for k in range(12)] +
               [(np.corrcoef(pc, np.roll(mnr, k))[0, 1], names[k] + ' minor') for k in range(12)])
    out = dict(file=path.split('\\')[-1].split('/')[-1], dur=round(dur, 3), sr=sr, lufs=I, lra=LRA, peak=pk,
               bpm=round(bpm, 2), beat0=round(b0, 3), lead=round(lead, 3), trail=round(trail, 3),
               centroid=round(cent), bass=round(bass, 3), key=best[1], keycorr=round(best[0], 2),
               rms_half_s=[round(v, 1) for v in rms])
    print(json.dumps(out, default=float))

if __name__ == '__main__':
    for p in sys.argv[1:]:
        main(p)
