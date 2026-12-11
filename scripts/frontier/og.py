#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Space-Z: Galaxy Frontier - link preview image (1200x630) -> public/og/games/frontier.png

    python scripts/frontier/og.py

Composed only from this site's own art: three stage backdrops (code-generated, see scripts/stagebg),
the Lucky pilot sprite and the capsule. No photos, no third-party marks.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

ROOT = Path(__file__).resolve().parents[2]
STAGE = ROOT / 'public' / 'assets' / 'tetris' / 'stage'
FONTS = ROOT / 'scripts' / 'og-fonts'
OUT = ROOT / 'public' / 'og' / 'games' / 'frontier.png'
W, H = 1200, 630


def font(name, size, wght=None):
    f = ImageFont.truetype(str(FONTS / name), size)
    if wght:
        try:
            f.set_variation_by_axes([wght])
        except Exception:
            pass
    return f


def panel(sid, w, h, top=0.0):
    """Top-anchored cover crop of one stage backdrop."""
    im = Image.open(STAGE / f'{sid}.webp').convert('RGB')
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    x = (im.width - w) // 2
    y = int((im.height - h) * top)
    return im.crop((x, y, x + w, y + h))


def main():
    base = Image.new('RGB', (W, H), (3, 4, 12))
    # three slanted panels: Earthrise - ringed giant - nebula (the journey outward)
    ids = [('s016', 0.0), ('s034', 0.05), ('s001', 0.0)]
    pw = W // 3 + 80
    for i, (sid, top) in enumerate(ids):
        p = panel(sid, pw, H, top)
        mask = Image.new('L', (pw, H), 0)
        d = ImageDraw.Draw(mask)
        sl = 70
        d.polygon([(sl if i else 0, 0), (pw, 0), (pw - (sl if i < 2 else 0), H), (0, H)], fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(1.2))
        base.paste(p, (i * (W // 3) - (40 if i else 0), 0), mask)
    # bottom veil for the title, light top veil
    veil = Image.new('L', (W, H), 0)
    vd = ImageDraw.Draw(veil)
    for y in range(H):
        t = max(0.0, (y - H * 0.38) / (H * 0.62))
        vd.line([(0, y), (W, y)], fill=int(235 * min(1.0, t) ** 1.15))
    base = Image.composite(Image.new('RGB', (W, H), (3, 4, 12)), base, veil)

    # bead chain: a glowing dotted arc from lower left to upper right
    glow = Image.new('RGB', (W, H), 0)
    gd = ImageDraw.Draw(glow)
    pts = []
    for k in range(13):
        t = k / 12
        x = 90 + t * 1020
        y = 372 - 210 * (t ** 1.6) + 26 * (1 - abs(2 * t - 1))
        pts.append((x, y))
    for a, b in zip(pts, pts[1:]):
        gd.line([a, b], fill=(40, 130, 170), width=3)
    for k, (x, y) in enumerate(pts):
        r = 7 if k % 3 else 10
        col = (255, 214, 120) if k % 3 == 0 else (124, 231, 255)
        gd.ellipse([x - r, y - r, x + r, y + r], fill=col)
    soft = glow.filter(ImageFilter.GaussianBlur(9))
    base = ImageChops.screen(base, soft)
    base = ImageChops.screen(base, glow)

    # Lucky (hooray pose: row 2, col 2 of the 4x3 sheet)
    sheet = Image.open(ROOT / 'public' / 'assets' / 'dodge' / 'pilot.webp').convert('RGBA')
    cw, ch = sheet.width // 4, sheet.height // 3
    lucky = sheet.crop((1 * cw, 1 * ch, 2 * cw, 2 * ch)).resize((300, 300), Image.LANCZOS)
    sh = Image.new('RGBA', lucky.size, (0, 0, 0, 0))
    sh.putalpha(lucky.getchannel('A').filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * 0.6)))
    base.paste(sh, (876, 318), sh)
    base.paste(lucky, (868, 300), lucky)

    d = ImageDraw.Draw(base)
    f_small = font('Orbitron-var.ttf', 30, 700)
    f_en = font('Orbitron-var.ttf', 66, 900)
    f_ko = font('Pretendard-ExtraBold.otf', 60)
    f_tag = font('Pretendard-Bold.otf', 30)
    x0 = 70
    d.text((x0, 388), 'SPACE-Z', font=f_small, fill=(124, 231, 255))
    d.text((x0 + 2, 424 + 2), 'GALAXY FRONTIER', font=f_en, fill=(0, 0, 0))
    d.text((x0, 424), 'GALAXY FRONTIER', font=f_en, fill=(255, 255, 255))
    d.text((x0, 506), '은하 개척', font=f_ko, fill=(255, 214, 120))
    kw = d.textlength('은하 개척', font=f_ko)
    d.text((x0 + kw + 26, 530), '구슬을 이어 은하에 길을 놓자', font=f_tag, fill=(200, 212, 235))
    d.text((W - 250, 586), 'luckyplz.com', font=font('JetBrainsMono-Bold.ttf', 24), fill=(150, 165, 195))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    base.save(OUT, optimize=True)
    print('wrote', OUT.relative_to(ROOT), OUT.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
