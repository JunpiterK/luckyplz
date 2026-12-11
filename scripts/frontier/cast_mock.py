#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""은하 개척 — 화풍 시안을 실제 게임 화면에 얹어 본다(운영자가 시안을 고르기 위한 판).

    python scripts/frontier/cast_mock.py docs/spacez_frontier/cast_art/options

    <options>/opt-01/kai-smile.png · sena-smile.png · bora-smile.png · neri-smile.png · kai-hero.png   (규격은 CAST_ART.md §2·§3, 일부만 있어도 된다)
      → <options>/board-01.jpg   왼쪽부터: 제목 화면(조종사) · 브리핑 화면(관제) · 흉상 넉 장
      → <options>/overview.jpg   모든 시안을 세로로 이어 붙인 것

게임 화면 배경판과 얼굴 자리는 docs/spacez_frontier/cast_art/ref/ 의 screen-*.png · slots.json.
이 도구는 <options> 폴더 안에만 쓴다(게임·재료는 건드리지 않는다).
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cast_build as cb                                   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
REF = ROOT / 'docs' / 'spacez_frontier' / 'cast_art' / 'ref'
ORDER = ['kai', 'sena', 'bora', 'neri']
HEX = {'kai': '#4DA3FF', 'sena': '#38E8C8', 'bora': '#B48CFF', 'neri': '#4DA3FF'}
BG = (10, 14, 34, 255)


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def load(folder, cid):
    for ext in cb.EXTS:
        p = folder / ('%s-smile%s' % (cid, ext))
        if p.exists():
            info = {}
            a = cb.to_rgba(Image.open(p), info)
            if info.get('bg') == 'none' or not cb.squareish(a):
                print('  %s/%s: 쓰지 못한다(정사각·투명/단색 배경이 아니다)' % (folder.name, p.name))
                return None
            kp = cb.key_problem(info, cid)
            if kp:
                print('  %s/%s: %s' % (folder.name, p.name, kp))
            m = cb.measure(a)                             # 틀에서 크게 벗어나면 알려 준다(화면의 얼굴 자리가 어긋나 보인다)
            if m['top'] is not None and abs(m['top'] - cb.G_TOP) > 0.05:
                print('  %s/%s: 머리 꼭대기가 %d%% 에 있다(틀 11%%) - 화면에서 얼굴 자리가 어긋난다' % (folder.name, p.name, round(m['top'] * 100)))
            if not 0.18 <= m['cover'] <= 0.80:
                print('  %s/%s: 그림이 캔버스의 %d%% 다(보통 30~60%%) - 인물 크기를 틀에 맞춘다' % (folder.name, p.name, round(m['cover'] * 100)))
            return cb.to_pil(a)                           # 미리 곱한 알파
    return None


def load_hero(folder, cid):
    for ext in cb.EXTS:
        p = folder / ('%s-hero%s' % (cid, ext))
        if p.exists():
            info = {}
            a = cb.to_rgba(Image.open(p), info)
            h, w = a.shape[:2]
            if info.get('bg') == 'none' or not (0.68 <= w / float(h) <= 0.82):
                print('  %s/%s: 쓰지 못한다(세로 3:4 · 투명/단색 배경이 아니다)' % (folder.name, p.name))
                return None
            kp = cb.key_problem(info, cid)
            if kp:
                print('  %s/%s: %s' % (folder.name, p.name, kp))
            return cb.to_pil(a)
    return None


def stand(im, height):
    """큰 그림을 세우고, 허리에서 잘린 아래쪽을 어둠으로 녹인다."""
    w = round(im.width * height / im.height)
    a = np.asarray(im.resize((w, height), Image.LANCZOS)).astype(np.float32)
    ramp = np.clip((height - np.arange(height)) / (height * 0.14), 0, 1)[:, None, None]
    return Image.fromarray(np.clip(a * ramp + 0.5, 0, 255).astype(np.uint8))


def bust(im, side):
    return im.resize((side, side), Image.LANCZOS)


def glow(size, col, strength=0.55):
    g = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(g)
    r = size * 0.36
    d.ellipse([size / 2 - r, size / 2 - r, size / 2 + r, size / 2 + r], fill=col + (int(255 * strength),))
    return g.filter(ImageFilter.GaussianBlur(size * 0.12))


def over(dst, src, xy):
    """미리 곱한 알파 그림을 얹는다."""
    x, y = int(round(xy[0])), int(round(xy[1]))
    box = (max(0, x), max(0, y), min(dst.width, x + src.width), min(dst.height, y + src.height))
    if box[2] <= box[0] or box[3] <= box[1]:
        return
    s = np.asarray(src.crop((box[0] - x, box[1] - y, box[2] - x, box[3] - y))).astype(np.float32) / 255.0
    d = np.asarray(dst.crop(box).convert('RGBA')).astype(np.float32) / 255.0
    out = s[..., :3] + d[..., :3] * (1 - s[..., 3:4])
    dst.paste(Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8)), box[:2])


def window(im, side, col):
    """작은 둥근 창: 머리 자리만 확대해 원으로 자르고 인물 색 고리를 두른다."""
    w = im.width
    c = im.crop((int(w * 0.15), int(w * 0.02), int(w * 0.85), int(w * 0.72))).resize((side, side), Image.LANCZOS)
    m = Image.new('L', (side * 4, side * 4), 0)
    ImageDraw.Draw(m).ellipse([8, 8, side * 4 - 8, side * 4 - 8], fill=255)
    m = m.resize((side, side), Image.LANCZOS)
    a = np.asarray(c).astype(np.float32) * (np.asarray(m).astype(np.float32)[..., None] / 255.0)
    disc = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    d = ImageDraw.Draw(disc)
    d.ellipse([1, 1, side - 2, side - 2], fill=(14, 20, 44, 255))
    over(disc, Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8)), (0, 0))
    disc.putalpha(m)                                      # over() 는 불투명하게 붙인다 — 원 밖을 다시 비운다
    ImageDraw.Draw(disc).ellipse([1, 1, side - 2, side - 2], outline=col + (255,), width=max(2, side // 28))
    return disc


def screen(name, slots):
    p = REF / ('screen-%s.png' % name)
    if not p.exists() or name not in slots or not slots[name]:
        return None, None
    im = Image.open(p).convert('RGB')
    k = im.width / 390.0
    l, t, w, h = [v * k for v in slots[name]]
    return im, (l, t, w, h)


def board(folder, slots):
    arts = {cid: load(folder, cid) for cid in ORDER}
    if not any(arts.values()):
        return None
    H = 844
    parts = []
    pilot = arts.get('kai') or arts.get('sena')
    pid = 'kai' if arts.get('kai') else 'sena'
    if arts.get('kai') is None and pilot is not None:
        print('  %s: kai-smile 이 없어(또는 쓰지 못해) 제목 화면을 sena 로 그렸다' % folder.name)
    if arts.get('bora') is None and pilot is not None:
        print('  %s: bora-smile 이 없어(또는 쓰지 못해) 브리핑 화면을 조종사로 그렸다' % folder.name)
    scr, box = screen('title', slots)
    if scr is not None and pilot is not None:
        l, t, w, h = box
        side = int(max(w, h) * 1.18)
        cx, bottom = l + w / 2, t + h
        g = glow(int(side * 1.5), rgb(HEX[pid]), 0.35)
        scr = scr.convert('RGBA')
        scr.alpha_composite(g, (int(cx - g.width / 2), int(bottom - side / 2 - g.height / 2)))
        scr = scr.convert('RGB')
        hero = load_hero(folder, pid)
        if hero is not None:
            hh = int(h * 2.7)
            st = stand(hero, hh)
            over(scr, st, (cx - st.width / 2, bottom + h * 0.12 - hh))
        else:
            over(scr, bust(pilot, side), (cx - side / 2, bottom - side))
        parts.append(scr.resize((round(scr.width * H / scr.height), H), Image.LANCZOS))
    scr, box = screen('brief', slots)
    speaker = arts.get('bora') or pilot
    sid = 'bora' if arts.get('bora') else pid
    if scr is not None and speaker is not None:
        l, t, w, h = box
        side = int(max(w, h))
        win = window(speaker, side, rgb(HEX[sid]))
        scr = scr.convert('RGBA')
        scr.alpha_composite(win, (int(l + w / 2 - side / 2), int(t + h / 2 - side / 2)))
        parts.append(scr.convert('RGB').resize((round(scr.width * H / scr.height), H), Image.LANCZOS))
    grid = Image.new('RGB', (H, H), BG[:3])
    S = H // 2
    for i, cid in enumerate(ORDER):
        if arts.get(cid) is None:
            continue
        over(grid, bust(arts[cid], S), ((i % 2) * S, (i // 2) * S))
        ImageDraw.Draw(grid).text(((i % 2) * S + 8, (i // 2) * S + 6), cid, fill=(200, 230, 255))
    parts.append(grid)
    out = Image.new('RGB', (sum(p.width for p in parts) + 8 * (len(parts) - 1), H + 26), BG[:3])
    x = 0
    for p in parts:
        out.paste(p, (x, 26))
        x += p.width + 8
    ImageDraw.Draw(out).text((8, 7), folder.name, fill=(255, 255, 255))
    return out


def main():
    cb.console()
    if len(sys.argv) != 2 or sys.argv[1].startswith('--'):
        print(__doc__)
        return 2
    root = Path(sys.argv[1]).resolve()
    if not root.is_dir():
        print('폴더가 없다: %s (저장소 루트에서 실행했는지 볼 것)' % root)
        return 2
    if not any(q.is_dir() and q.name.startswith('opt-') for q in root.iterdir()):
        print('이 폴더 안에 opt-NN 폴더가 없다: %s\n시안 폴더 하나(opt-01)가 아니라 그것들이 들어 있는 options 폴더를 준다.' % root)
        return 2
    slots = {}
    if (REF / 'slots.json').exists():
        slots = json.loads((REF / 'slots.json').read_text(encoding='utf-8')).get('slots', {})
    boards = []
    for folder in sorted(p for p in root.iterdir() if p.is_dir() and p.name.startswith('opt-')):
        b = board(folder, slots)
        if b is None:
            print('%s: 그림 없음' % folder.name)
            continue
        name = root / ('board-%s.jpg' % folder.name[4:])
        b.save(name, quality=90)
        boards.append(b)
        print('board', name)
    if boards:
        W = max(b.width for b in boards)
        ov = Image.new('RGB', (W, sum(b.height for b in boards) + 10 * (len(boards) - 1)), BG[:3])
        y = 0
        for b in boards:
            ov.paste(b, (0, y))
            y += b.height + 10
        if ov.height > 16000:                             # 너무 길면 줄인다
            k = 16000 / ov.height
            ov = ov.resize((round(ov.width * k), 16000), Image.LANCZOS)
        ov.save(root / 'overview.jpg', quality=88)
        print('overview', root / 'overview.jpg')
    return 0


if __name__ == '__main__':
    sys.exit(main())
