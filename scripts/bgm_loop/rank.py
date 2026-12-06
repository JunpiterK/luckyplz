import sys
import numpy as np
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from loopfind import analyze
from seam import search, integral, nov
path, bpm0, frac = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
intro_min = float(sys.argv[4]) if len(sys.argv) > 4 else 2.0
tail_min = float(sys.argv[5]) if len(sys.argv) > 5 else 3.0
A = analyze(path, bpm0, frac)
C, nb, dp = A['C'], A['nb'], A['dphase']
I = integral(C)
ref = {}
for w in (4, 8):
    ref[w] = np.array([nov(I, j - w, j, j, j + w) for j in range(8, nb - 8) if (j - dp) % 4 == 0])
rows = search(A, frac, intro_min, tail_min)
for r in rows:
    r['p4'] = (ref[4] < r['n4']).mean() * 100
    r['p8'] = (ref[8] < r['n8']).mean() * 100
    r['score'] = max(r['p4'], r['p8']) - 40 * (r['dpre'] + r['dpost'])
rows.sort(key=lambda r: r['score'])
print('file %s dur %.2f bpm %.3f t0 %.3f dphase %d | downbeat novelty median w4 %.2f w8 %.2f' % (os.path.basename(path), A['dur'], A['bpm'], A['t0'], dp, np.median(ref[4]), np.median(ref[8])))
shown = []
for r in rows:
    if any(abs(r['i'] - a) <= 4 and abs(r['j'] - b) <= 4 for a, b in shown):
        continue
    shown.append((r['i'], r['j']))
    print('pct4 %3.0f pct8 %3.0f dpre %.2f dpost %.2f | a %6.2fs (beat %3d) b %6.2fs (beat %3d) L %6.2fs -> out %6.1fs' % (r['p4'], r['p8'], r['dpre'], r['dpost'], r['ta'], r['i'], r['tb'], r['j'], r['Ls'], r['out']))
    if len(shown) >= 8:
        break
