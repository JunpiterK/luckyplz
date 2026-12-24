# -*- coding: utf-8 -*-
# python scripts/firstplay/sheet.py <이름> out.jpg [부터] [까지] [가로칸] [칸폭] — 사진들을 한 장으로 모은다(지금 화면만)
import os, re, sys, json
from PIL import Image, ImageDraw
R = os.environ.get('FP_ROOT', 'C:/code/python/luckyplz_art/firstplay'); who, out = sys.argv[1], sys.argv[2]
a = int(sys.argv[3]) if len(sys.argv) > 3 else 0; z = int(sys.argv[4]) if len(sys.argv) > 4 else 10**9
D = os.path.join(R, who); ns = sorted(int(f[:-4]) for f in os.listdir(D) if re.match(r'^\d+\.png$', f)); ns = [n for n in ns if a <= n <= z]
log = {}
if os.path.exists(D + '/log.jsonl'):
    for l in open(D + '/log.jsonl', encoding='utf-8'): j = json.loads(l); log[j['n']] = j
im0 = Image.open(f'{D}/{ns[0]}.png'); w0, h0 = im0.size
cols = int(sys.argv[5]) if len(sys.argv) > 5 else (8 if w0 < h0 else 4); w = int(sys.argv[6]) if len(sys.argv) > 6 else (190 if w0 < h0 else 390); h = round(h0 * w / w0)
rows = -(-len(ns) // cols); O = Image.new('RGB', (cols * (w + 4), rows * (h + 18)), (60, 60, 66)); d = ImageDraw.Draw(O)
for k, n in enumerate(ns):
    im = Image.open(f'{D}/{n}.png').convert('RGB').crop((0, 0, w0, h0)).resize((w, h), Image.LANCZOS); x, y = k % cols * (w + 4), k // cols * (h + 18); O.paste(im, (x, y))
    j = log.get(n); d.text((x + 2, y + h + 3), f"{n} {j['game'] / 1000:.1f}s {j['op']} {str(j.get('pts') or j.get('key') or j.get('line') or j.get('ms') or '')[:26]}" if j else str(n), fill=(255, 255, 170))
O.save(out, quality=82); print(who, len(ns), O.size)
