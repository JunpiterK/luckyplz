#!/usr/bin/env python
"""그림이 아직 없는 자리에 넣는 졸라맨 '그림 자리'. 목록의 원천은 docs/mystery/season1/ART_TODO.md 의 missing 구간.

    python scripts/mystery/season1/placeholder.py --list                  # 아직 진짜 그림이 없는 id
    python scripts/mystery/season1/placeholder.py --make OUTDIR [id…]     # 자리 그림을 OUTDIR 에(저장소는 안 건드린다)
    python scripts/mystery/season1/placeholder.py --install [id…]         # public/ 에 넣고 art.json 에 ph 표시로 등록
id 를 안 주면 목록 전부. 목록에 없는 c_<누구>_<번호|표정> 도 만들 수 있다.
"""
import hashlib
import json
import math
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

import art_build as AB      # 진짜 그림과 같은 변환(down·clean·put)

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
TODO = ROOT / 'docs' / 'mystery' / 'season1' / 'ART_TODO.md'
ART = HERE / 'art.json'
META = json.loads((HERE / 'meta.json').read_text(encoding='utf-8'))
INK, PAPER, LAMP, NAVY, RED = (20, 22, 44), (243, 233, 210), (242, 180, 65), (30, 34, 66), (197, 55, 31)

# 표정 → (눈썹, 눈, 입, 팔, 덧그림)
FACE = {'smile': 'flat dot smile wave -', 'grin': 'up happy grin hold -', 'bright': 'up happy open salute -', 'joy': 'up happy open up spark',
        'wait': 'flat dot line point -', 'soft': 'sad happy smile chest -', 'gentle': 'flat happy smile chest -', 'panic': 'up wide o face sweat',
        'shock': 'up wide o up sweat', 'serious': 'down dot line hips -', 'rule': 'flat dot line point -', 'wrist': 'up wide o wrist -',
        'accused': 'sad dot line chest sweat', 'broken': 'sad dot frown down tear', 'play': 'flat closed smile play note', 'eyes': 'flat closed smile down -',
        'honest': 'sad dot smile chest -', 'sad': 'sad closed frown chest tear', 'polite': 'up dot smile wave -', 'boast': 'up closed open chest spark',
        'cold': 'down dot line point -', 'angry': 'down dot teeth fist vein', 'fury': 'down wide teeth fist vein', 'cry': 'sad closed wail face tear',
        'hug': 'sad closed smile hug -', 'hope': 'up dot smile point spark', 'fist': 'sad dot smile fist -', 'open': 'sad dot smile hold -',
        'laughcry': 'sad closed open face tear', 'oops': 'up wide grin hold sweat', 'sorry': 'sad wide frown pray sweat', 'whisper': 'up dot o face -',
        'sell': 'up happy grin wide spark', 'caught': 'up wide teeth wide sweat', 'cool': 'down closed smile hips -', 'shy': 'sad dot line head blush'}
# 팔: 어깨에서 본 (팔꿈치, 손) — 768×1024 좌표, 왼팔/오른팔
REST = ((-75, 120), (-90, 250)), ((75, 120), (90, 250))
ARMS = {'down': REST, 'wave': (((-120, 40), (-150, -100)), None), 'point': (((-110, 70), (-90, -90)), None), 'salute': (((-140, 10), (-55, -130)), None),
        'up': (((-130, -40), (-160, -170)), ((130, -40), (160, -170))), 'hips': (((-140, 100), (-55, 190)), ((140, 100), (55, 190))),
        'chest': (((-110, 130), (60, 70)), None), 'face': (((-130, 70), (10, -55)), None), 'wrist': (((-100, 130), (60, 110)), ((100, 130), (-30, 110))),
        'hold': (None, ((140, 100), (175, -10))), 'fist': (((-140, 60), (-175, -80)), ((110, 120), (150, 215))), 'play': (((-90, 140), (-200, 200)), ((90, 140), (200, 200))),
        'hug': (((-140, 130), (30, 120)), ((140, 130), (-30, 120))), 'pray': (((-110, 130), (-8, 50)), ((110, 130), (8, 50))),
        'wide': (((-160, 40), (-230, -40)), ((160, 40), (230, -40))), 'head': (None, ((160, -20), (70, -110)))}


def font(px):
    for f in (ROOT / 'scripts' / 'og-fonts' / 'Pretendard-Bold.otf', Path('C:/Windows/Fonts/malgunbd.ttf')):
        if f.exists():
            return ImageFont.truetype(str(f), px)
    return ImageFont.load_default()


def todo():
    """ART_TODO.md → {id: (폭, 높이, 쓰는 곳, 보여야 하는 것)}"""
    t = TODO.read_text(encoding='utf-8').split('<!--missing:start-->')[1].split('<!--missing:end-->')[0]
    return {m[0]: (int(m[1]), int(m[2]), m[3], m[4]) for m in re.findall(r'^### `(\w+)` · (\d+)×(\d+) · (.+)\n- 보여야 하는 것: (.+)$', t, re.M)}


def fname(aid):
    return {'bg': 'b', 'c': 'c', 'p': 'p'}[aid.split('_')[0]] + '-' + aid.split('_', 1)[1].replace('_', '-') + '.webp'


def stroke(d, pts, col, w):
    """먹 테두리를 두른 굵은 선(끝은 둥글게)."""
    for c, q in ((INK, w + 12), (col, w)):
        d.line(pts, fill=c, width=q, joint='curve')
        for x, y in (pts[0], pts[-1]):
            d.ellipse([x - q / 2, y - q / 2, x + q / 2, y + q / 2], fill=c)


def dashed(d, w, h):
    """'그림 자리' 모서리 표."""
    s, f = min(w, h) // 8, font(max(14, min(w, h) // 22))
    for x, y, sx, sy in ((8, 8, 1, 1), (w - 8, 8, -1, 1), (8, h - 8, 1, -1), (w - 8, h - 8, -1, -1)):
        for i in range(0, s, 22):
            d.line([(x + sx * i, y), (x + sx * min(s, i + 12), y)], fill=LAMP, width=5)
            d.line([(x, y + sy * i), (x, y + sy * min(s, i + 12))], fill=LAMP, width=5)
    d.text((20, 18), '그림 자리', font=f, fill=LAMP, stroke_width=3, stroke_fill=INK)


def figure(who, ex):
    w = META['who'][who]
    col = tuple(int(w['c'][i:i + 2], 16) for i in (1, 3, 5))
    brow, eye, mouth, arm, extra = FACE.get(ex, FACE['wait']).split()
    im = Image.new('RGBA', (768, 1024))
    d = ImageDraw.Draw(im)
    cx, hy, r = 384, 270, 130
    for s in (-1, 1):                                       # 다리
        stroke(d, [(cx, 660), (cx + s * 80, 790), (cx + s * 105, 900)], col, 30)
    stroke(d, [(cx, hy + r), (cx, 660)], col, 38)
    d.ellipse([cx - r, hy - r, cx + r, hy + r], fill=PAPER, outline=INK, width=14)
    d.arc([cx - r + 8, hy - r + 8, cx + r - 8, hy + r - 8], 200, 340, fill=col, width=22)
    for s in (-1, 1):
        x, y = cx + s * 48, hy - 10
        tilt = {'flat': 0, 'up': 0, 'down': -16, 'sad': 16}[brow]
        by = y - (58 if brow == 'up' else 40)
        d.line([(x - 28, by - s * tilt), (x + 28, by + s * tilt)], fill=INK, width=11)
        if eye in ('dot', 'wide'):
            q = 12 if eye == 'dot' else 24
            d.ellipse([x - q, y - q, x + q, y + q], fill=INK if eye == 'dot' else 'white', outline=INK, width=7)
            if eye == 'wide':
                d.ellipse([x - 7, y - 7, x + 7, y + 7], fill=INK)
        else:
            d.arc([x - 22, y - 14, x + 22, y + 22], *((200, 340) if eye == 'happy' else (20, 160)), fill=INK, width=9)
    m = [cx - 48, hy + 34, cx + 48, hy + 90]
    if mouth in ('smile', 'frown'):
        d.arc([m[0], m[1] - (26 if mouth == 'smile' else -14), m[2], m[3] - (16 if mouth == 'smile' else -20)], *((25, 155) if mouth == 'smile' else (205, 335)), fill=INK, width=11)
    elif mouth == 'line':
        d.line([(cx - 34, hy + 62), (cx + 34, hy + 62)], fill=INK, width=11)
    elif mouth in ('grin', 'open', 'wail'):
        d.chord([m[0], hy + 10, m[2], m[3]], 0, 180, fill=PAPER if mouth == 'grin' else RED, outline=INK, width=9) if mouth != 'wail' else d.ellipse([cx - 40, hy + 40, cx + 40, hy + 108], fill=RED, outline=INK, width=9)
    elif mouth == 'o':
        d.ellipse([cx - 20, hy + 44, cx + 20, hy + 90], fill=RED, outline=INK, width=8)
    else:                                                   # 이 악문 입
        d.rectangle([cx - 46, hy + 46, cx + 46, hy + 84], fill='white', outline=INK, width=8)
        for i in (-23, 0, 23):
            d.line([(cx + i, hy + 46), (cx + i, hy + 84)], fill=INK, width=5)
    for s, a, rest in zip((-1, 1), ARMS[arm], REST):
        e, h = a or rest
        sh = (cx, 450)
        pts = [sh, (cx + e[0], sh[1] + e[1]), (cx + h[0], sh[1] + h[1])]
        stroke(d, pts, col, 28)
        x, y = pts[-1]
        d.ellipse([x - 28, y - 28, x + 28, y + 28], fill=PAPER, outline=INK, width=9)
    if extra == 'sweat' or extra == 'tear':
        for x, y in ([(cx + 150, 170)] if extra == 'sweat' else [(cx - 66, hy + 24), (cx + 66, hy + 24)]):
            d.polygon([(x, y), (x - 17, y + 36), (x + 17, y + 36)], fill=(110, 180, 235), outline=INK)
            d.ellipse([x - 18, y + 22, x + 18, y + 58], fill=(110, 180, 235), outline=INK, width=4)
    elif extra == 'vein':
        for a in ((-20, 0), (20, 0), (0, -20), (0, 20)):
            d.line([(cx + 130 + a[0] * .4, 140 + a[1] * .4), (cx + 130 + a[0] * 1.8, 140 + a[1] * 1.8)], fill=RED, width=12)
    elif extra == 'blush':
        for s in (-1, 1):
            for i in (-12, 6, 24):
                d.line([(cx + s * 80 + i, hy + 28), (cx + s * 80 + i - 12, hy + 52)], fill=RED, width=6)
    elif extra == 'note':
        d.text((cx + 140, 90), '♪', font=font(100), fill=LAMP, stroke_width=4, stroke_fill=INK)
    elif extra == 'spark':                                  # 글꼴에 없는 글자라 별을 직접 그린다
        d.polygon([(cx + 180 + (52 if i % 2 == 0 else 15) * math.sin(i * math.pi / 4), 140 - (52 if i % 2 == 0 else 15) * math.cos(i * math.pi / 4)) for i in range(8)], fill=LAMP, outline=INK)
    d.rounded_rectangle([cx - 180, 925, cx + 180, 1005], 14, fill=PAPER, outline=col, width=10)
    d.text((cx, 964), f"{w['ko']} · {ex}", font=font(44), fill=INK, anchor='mm')
    return im


def thing(aid, W, H, note):
    """가구·물건: 단순한 먹선 모양 하나와 이름."""
    im = Image.new('RGBA', (W, H))
    d = ImageDraw.Draw(im)
    k = aid.rsplit('_', 1)[1]
    o = dict(outline=INK, width=9)
    box = [W * .18, H * .14, W * .82, H * .72]
    if k in ('table', 'pillar', 'coin', 'lens', 'watch'):
        d.ellipse(box, fill=LAMP if k in ('coin', 'watch') else (150, 110, 80), **o)
        d.ellipse([W * .34, H * .29, W * .66, H * .57], fill=(150, 190, 230) if k == 'lens' else PAPER, **o)
    elif k == 'thief':
        d.ellipse([W * .24, H * .32, W * .76, H * .68], fill=NAVY, outline=LAMP, width=8)
        d.ellipse([W * .37, H * .18, W * .63, H * .44], fill=NAVY, outline=LAMP, width=8)
    elif k == 'palm':
        for a in range(0, 360, 60):
            stroke(d, [(W * .5, H * .43), (W * .5 + W * .3 * math.cos(math.radians(a)), H * .43 + H * .28 * math.sin(math.radians(a)))], (61, 139, 79), 18)
    elif k == 'piano':
        d.polygon([(W * .2, H * .72), (W * .2, H * .14), (W * .55, H * .12), (W * .8, H * .4), (W * .8, H * .72)], fill=NAVY, outline=LAMP)
        d.rectangle([W * .22, H * .62, W * .78, H * .71], fill=PAPER, **o)
    elif k == 'bell':
        d.chord([W * .2, H * .22, W * .8, H * .88], 180, 360, fill=LAMP, **o)
        d.ellipse([W * .44, H * .12, W * .56, H * .23], fill=LAMP, **o)
    elif k == 'key':
        stroke(d, [(W * .42, H * .43), (W * .82, H * .43), (W * .82, H * .56)], LAMP, 20)
        d.ellipse([W * .14, H * .28, W * .44, H * .58], outline=LAMP, width=24)
    elif k == 'wine':
        d.rounded_rectangle([W * .35, H * .3, W * .65, H * .74], 26, fill=(60, 110, 80), **o)
        d.rectangle([W * .44, H * .1, W * .56, H * .32], fill=(60, 110, 80), **o)
    elif k in ('letter', 'page', 'photo'):
        d.rectangle(box if k == 'letter' else [W * .28, H * .1, W * .72, H * .74], fill=PAPER, **o)
        if k == 'letter':
            d.line([box[:2], (W * .5, H * .46), (box[2], box[1])], fill=INK, width=9)
            d.ellipse([W * .43, H * .39, W * .57, H * .53], fill=RED, **o)
        elif k == 'photo':
            d.rectangle([W * .33, H * .16, W * .67, H * .6], fill=(150, 120, 90), **o)
        else:
            for i in range(5):
                d.line([(W * .33, H * (.2 + .1 * i)), (W * .67, H * (.2 + .1 * i))], fill=INK, width=4)
    elif k == 'chair':
        for b in ([.22, .1, .78, .46], [.14, .34, .32, .72], [.68, .34, .86, .72], [.3, .44, .7, .7]):
            d.rounded_rectangle([W * b[0], H * b[1], W * b[2], H * b[3]], 26, fill=(125, 35, 51), **o)
    elif k == 'cake':
        d.ellipse([W * .14, H * .5, W * .86, H * .74], fill=PAPER, **o)
        d.polygon([(W * .26, H * .34), (W * .74, H * .46), (W * .74, H * .62), (W * .26, H * .6)], fill=(250, 215, 170), outline=INK)
        d.ellipse([W * .4, H * .24, W * .54, H * .38], fill=RED, **o)
    elif k == 'chicken':
        d.ellipse([W * .24, H * .32, W * .76, H * .74], fill=PAPER, **o)
        d.ellipse([W * .48, H * .14, W * .72, H * .42], fill=PAPER, **o)
        d.ellipse([W * .55, H * .08, W * .66, H * .18], fill=RED, **o)
        d.polygon([(W * .71, H * .26), (W * .84, H * .3), (W * .71, H * .34)], fill=LAMP, outline=INK)
    elif k == 'ring':
        d.rounded_rectangle([W * .2, H * .42, W * .8, H * .74], 24, fill=(60, 70, 130), **o)
        d.ellipse([W * .34, H * .16, W * .66, H * .5], outline=LAMP, width=22)
    else:                                                   # 궤짝과 그 밖
        d.rounded_rectangle(box, 30, fill=(150, 100, 60), **o)
        for x in (.34, .66):
            d.line([(W * x, H * .14), (W * x, H * .72)], fill=INK, width=14)
    d.text((W / 2, H * .84), note[:14], font=font(W // 11), fill=PAPER, anchor='mm', stroke_width=5, stroke_fill=INK)
    return im


def room(aid, W, H, note):
    """배경: 벽·창·체커 바닥만 있는 방. 「한 획 도둑」 첫 화면은 위에서 본 바닥과 불 켜진 고리."""
    im = Image.new('RGB', (W, H), NAVY)
    d = ImageDraw.Draw(im)
    top = aid == 'bg_ring'
    y0 = H * (.25 if top else .58)
    c = W / 6
    for j in range(int((H - y0) / c) + 1):
        for i in range(6):
            d.rectangle([i * c, y0 + j * c, (i + 1) * c, y0 + (j + 1) * c], fill=(44, 48, 82) if (i + j) % 2 else (22, 25, 50))
    if top:
        d.line([(c * a, y0 + c * b) for a, b in ((1.5, 1.5), (4.5, 1.5), (4.5, 4.5), (2.5, 4.5), (2.5, 3.5), (1.5, 3.5), (1.5, 1.5))], fill=LAMP, width=20, joint='curve')
        d.ellipse([c * 4.25, y0 + c * 1.25, c * 4.75, y0 + c * 1.75], fill=PAPER, outline=INK, width=8)
    else:
        d.line([(0, y0), (W, y0)], fill=PAPER, width=7)
    if aid == 'bg_cabinet':
        d.rectangle([W * .12, H * .16, W * .88, H * .56], fill=INK, outline=LAMP, width=12)
        for y in (.26, .36, .46):
            d.line([(W * .12, H * y), (W * .88, H * y)], fill=LAMP, width=9)
    elif aid == 'bg_oven':
        d.rounded_rectangle([W * .14, H * .2, W * .86, H * .56], 40, fill=INK, outline=PAPER, width=12)
        d.ellipse([W * .28, H * .26, W * .72, H * .5], fill=(230, 130, 40), outline=PAPER, width=16)
    elif not top:
        d.rounded_rectangle([W * .3, H * .16, W * .7, H * .48], 160, fill=INK, outline=LAMP, width=12)
        d.line([(W * .5, H * .16), (W * .5, H * .48)], fill=LAMP, width=7)
        for x in (W * .14, W * .86):
            d.ellipse([x - 40, H * .27, x + 40, H * .27 + 100], fill=LAMP, outline=INK, width=8)
    d.text((W / 2, H * .09), note[:22], font=font(W // 22), fill=PAPER, anchor='mm')
    return im


def draw(aid, items):
    """id → (그림, 안내 정보). 모르는 id 는 KeyError."""
    m = re.fullmatch(r'c_([a-z]+)_(\w+)', aid)
    if m:
        ex = m[2] if m[2] in FACE else next((e for e, v in META['who'][m[1]]['ex'].items() if v == f'{m[1]}_{m[2]}'), 'wait')
        im = figure(m[1], ex)
    else:
        W, H, _, ko = items[aid]
        im = (room if aid.startswith('bg_') else thing)(aid, W, H, ko.split('.')[0])
    dashed(ImageDraw.Draw(im), *im.size)
    return im


def main(argv):
    cmd = argv[0] if argv else ''
    if cmd not in ('--list', '--make', '--install') or (cmd == '--make' and len(argv) < 2):
        sys.exit(__doc__)
    items = todo()
    art = json.loads(ART.read_text(encoding='utf-8'))
    have = lambda i: (i in art and not art[i].get('ph')) or (i not in art and (AB.OUT / fname(i)).exists())
    if cmd == '--list':
        left = [i for i in items if not have(i)]
        for i in left:
            W, H, where, _ = items[i]
            print(f"{i:16} {W}x{H}  {where}{'  [자리 그림 설치됨]' if i in art else ''}")
        print(f'없는 그림 {len(left)} / 목록 {len(items)}')
        return
    ids = argv[2 if cmd == '--make' else 1:] or list(items)
    for i in ids:
        if cmd == '--make':
            out = Path(argv[1])
            out.mkdir(parents=True, exist_ok=True)
            im = draw(i, items)
            im.save(out / fname(i), quality=85)
            print(f'{i} -> {out / fname(i)} {im.size[0]}x{im.size[1]}')
        elif have(i):
            print(f'{i}: 진짜 그림이 있어 건너뜀')
        else:
            im = draw(i, items)
            if i.startswith('bg_'):
                p = AB.put(im, fname(i), 76)
            else:
                p = AB.put(AB.clean(AB.down(im, im.size)), fname(i), 80)
            art[i] = {'f': p.name, 'v': hashlib.sha1(p.read_bytes()).hexdigest()[:8], 'w': im.width, 'h': im.height, 's': '', 'ph': True}
            ART.write_bytes((json.dumps(art, ensure_ascii=False, indent=1) + '\n').encode('utf-8'))
            print(f'{i}: 설치 {p.name}')


if __name__ == '__main__':
    main(sys.argv[1:])
