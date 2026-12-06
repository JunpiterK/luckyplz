"""Seam search by novelty: a jump b->a is natural when the change heard at the seam is no
bigger than the change the original song already makes at a or at b.

Rendered stream around the seam = F[j-W:j] ++ F[i:i+W]  (beat features).
Checkerboard novelty  N(pre, post) = mean(C[pre,pre]) + mean(C[post,post]) - 2*mean(C[pre,post]).
  N_seam = N(F[j-W:j], F[i:i+W])
  N_a    = N(F[i-W:i], F[i:i+W])      original change at a
  N_b    = N(F[j-W:j], F[j:j+W])      original change at b
excess = N_seam - max(N_a, N_b)   (<= 0: the seam is not more abrupt than the song itself)
Two scales (W=4 beats = 1 bar, W=8 = 2 bars); report both.
"""
import sys, json, os
import numpy as np
LMOD = int(os.environ.get('LMOD', '4'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from loopfind import analyze


def integral(C):
    I = np.zeros((C.shape[0] + 1, C.shape[1] + 1))
    I[1:, 1:] = C.cumsum(0).cumsum(1)
    return I


def bmean(I, r0, r1, c0, c1):
    return (I[r1, c1] - I[r0, c1] - I[r1, c0] + I[r0, c0]) / ((r1 - r0) * (c1 - c0))


def nov(I, p0, p1, q0, q1):
    return bmean(I, p0, p1, p0, p1) + bmean(I, q0, q1, q0, q1) - 2 * bmean(I, p0, p1, q0, q1)


def search(A, frac, intro_min, tail_min, Ws=(4, 8)):
    C, nb, t0, per, dur, dp = A['C'], A['nb'], A['t0'], A['per'], A['dur'], A['dphase']
    I = integral(C)
    W = max(Ws)
    rows = []
    for j in range(W, nb - W):
        if (j - dp) % 4:
            continue
        if dur - (t0 + j * per) < tail_min:
            continue
        for i in range(W, j):
            if (i - dp) % 4:
                continue
            L = j - i
            if L % LMOD:
                continue
            if t0 + i * per < intro_min or L * per < frac * dur:
                continue
            ex = []
            for w in Ws:
                ns = nov(I, j - w, j, i, i + w)
                # seam novelty uses the cross block between the two different places
                na = nov(I, i - w, i, i, i + w)
                nbv = nov(I, j - w, j, j, j + w)
                ex.append((ns, na, nbv, ns - max(na, nbv)))
            sim_pre = bmean(I, i - 8, i, j - 8, j)  # what came before a vs before b (diag-ish block)
            dpre = np.mean([C[i - k, j - k] for k in range(1, 9)])
            dpost = np.mean([C[i + k, j + k] for k in range(0, 8)])
            rows.append(dict(i=i, j=j, L=L, ta=t0 + i * per, tb=t0 + j * per, Ls=L * per,
                             ex4=ex[0][3], ex8=ex[1][3], n4=ex[0][0], n8=ex[1][0],
                             dpre=dpre, dpost=dpost, out=dur + L * per))
    return rows


if __name__ == '__main__':
    path, bpm0 = sys.argv[1], float(sys.argv[2])
    frac = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
    intro_min = float(sys.argv[4]) if len(sys.argv) > 4 else 2.0
    tail_min = float(sys.argv[5]) if len(sys.argv) > 5 else 3.0
    A = analyze(path, bpm0, frac)
    rows = search(A, frac, intro_min, tail_min)
    # combined badness: both scales must be fine; reward diagonal continuity
    for r in rows:
        r['bad'] = max(r['ex4'], 0) + max(r['ex8'], 0) + 0.25 * (max(r['ex4'], r['ex8'])) - 0.4 * (r['dpre'] + r['dpost'])
    rows.sort(key=lambda r: r['bad'])
    print('file %s dur %.2f bpm %.3f t0 %.3f dphase %d nb %d' % (path.replace('\\', '/').split('/')[-1], A['dur'], A['bpm'], A['t0'], A['dphase'], A['nb']))
    shown = []
    for r in rows:
        if any(abs(r['i'] - a) <= 4 and abs(r['j'] - b) <= 4 for a, b in shown):
            continue
        shown.append((r['i'], r['j']))
        print('bad %+.3f ex4 %+.3f ex8 %+.3f dpre %.2f dpost %.2f | a %6.2fs b %6.2fs L %3d beats %6.2fs -> out %6.1fs' %
              (r['bad'], r['ex4'], r['ex8'], r['dpre'], r['dpost'], r['ta'], r['tb'], r['L'], r['Ls'], r['out']))
        if len(shown) >= 10:
            break
