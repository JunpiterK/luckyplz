#!/usr/bin/env python
"""시즌 1 화면 부품: 종이 말 상자·짐표(9조각)·글꼴 줄이기. 그림은 전부 코드로 만든다.

    python scripts/mystery/season1/ui_art.py paper     # public/assets/mystery/s1/ui-paper.webp, ui-tag.webp, ui-tagd.webp, ui-form.webp
    python scripts/mystery/season1/ui_art.py font      # 쓰인 글자만 남긴 글꼴 s1-batang.woff2 (고운바탕, OFL)
"""
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'public' / 'assets' / 'mystery' / 's1'
HERE = Path(__file__).resolve().parent
FONTS = Path.home() / 'AppData/Local/Microsoft/Windows/Fonts'


def noise(w, h, n, seed):
    r = np.random.RandomState(seed)
    a = Image.fromarray((r.rand(max(2, h * n // w + 2), n + 2) * 255).astype('uint8'))
    return np.asarray(a.resize((w, h), Image.BICUBIC)).astype('float32') / 255


def fbm(w, h, seed, base=4, octs=5):
    out, amp, tot = np.zeros((h, w), 'float32'), 1.0, 0.0
    for o in range(octs):
        out += amp * noise(w, h, base * 2 ** o, seed + o)
        tot += amp
        amp *= 0.5
    return out / tot


def sdf_round(w, h, m, r):
    y, x = np.mgrid[0:h, 0:w].astype('float32') + 0.5
    dx = np.maximum(np.abs(x - w / 2) - (w / 2 - m - r), 0)
    dy = np.maximum(np.abs(y - h / 2) - (h / 2 - m - r), 0)
    ins = np.minimum(np.maximum(np.abs(x - w / 2) - (w / 2 - m - r), np.abs(y - h / 2) - (h / 2 - m - r)), 0)
    return np.hypot(dx, dy) + ins - r


def sheet(w, h, m, r, seed, base, edge, deckle=2.6, k=3):
    """손으로 뜬 종이: 가장자리가 고르지 않고, 끝으로 갈수록 물든다."""
    W, H = w * k, h * k
    d = sdf_round(W, H, m * k, r * k) + (fbm(W, H, seed, 26, 4) - 0.5) * 2 * deckle * k + (fbm(W, H, seed + 40, 7, 2) - 0.5) * deckle * k * 1.2
    a = np.clip(0.5 - d / 1.6, 0, 1)
    mott = fbm(W, H, seed + 9, 5, 5) - 0.5
    fib = noise(W, H, W // 5, seed + 21) - 0.5
    e = np.exp(np.minimum(d, 0) / (7.0 * k))
    col = np.array(base, 'float32')[None, None] * (1 + 0.075 * mott + 0.03 * fib)[..., None]
    col = col * (1 - 0.55 * e[..., None]) + np.array(edge, 'float32')[None, None] * (0.55 * e[..., None])
    im = np.dstack([np.clip(col, 0, 255), a * 255]).astype('uint8')
    return Image.fromarray(im).resize((w, h), Image.LANCZOS)


def tag(w, h, seed, base, edge, k=3):
    """짐표: 왼쪽 두 귀를 자른다(구멍은 화면에서 그린다 — 줄 수가 늘어도 찌그러지지 않게)."""
    W, H = w * k, h * k
    im = sheet(w, h, 5, 5, seed, base, edge, 1.0, k)
    big = np.asarray(im.resize((W, H), Image.BICUBIC)).astype('float32').copy()
    y, x = np.mgrid[0:H, 0:W].astype('float32')
    c = 24 * k
    cut = np.minimum(x + y - (5 * k * 2) - c * 0.9, x + (H - y) - (5 * k * 2) - c * 0.9)
    big[..., 3] *= np.clip(cut / 1.5, 0, 1)
    dark = np.exp(-np.maximum(cut, 0) / (5.0 * k))[..., None] * 0.45
    big[..., :3] = big[..., :3] * (1 - dark) + np.array(edge, 'float32') * dark
    return Image.fromarray(np.clip(big, 0, 255).astype('uint8')).resize((w, h), Image.LANCZOS)


def paper():
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = {
        'ui-paper': sheet(560, 300, 7, 9, 3, (245, 235, 212), (196, 170, 122)),
        'ui-form': sheet(560, 640, 7, 6, 11, (247, 239, 220), (190, 164, 118), 2.0),
        'ui-tag': tag(420, 104, 5, (243, 229, 196), (178, 142, 88)),
        'ui-tagd': tag(420, 104, 8, (58, 62, 104), (20, 22, 44)),
    }
    # 도장 잉크가 묻다 만 결(마스크)
    g = fbm(256, 256, 77, 30, 3) * 0.75 + fbm(256, 256, 78, 6, 2) * 0.25
    al = np.clip((g - 0.30) / 0.16, 0.0, 1.0)
    jobs['ui-grain'] = Image.fromarray(np.dstack([np.zeros((256, 256, 3)), al * 255]).astype('uint8'))
    for n, im in jobs.items():
        im.save(OUT / f'{n}.webp', quality=82, alpha_quality=90, method=6)
        print(n, im.size, (OUT / f'{n}.webp').stat().st_size // 1024, 'KB')


def chars():
    s = set(''.join(chr(c) for c in range(32, 127)) + '’‘“”…—·×÷「」『』♪↑↓←→✓✕％℃')
    files = list(HERE.glob('ep*.txt')) + [HERE / 'meta.json'] + list((ROOT / 'scripts/mystery/src').glob('*s1*.js')) + list((ROOT / 'scripts/mystery/src').glob('8*-ring*.js'))
    for f in files:
        s |= {c for c in f.read_text(encoding='utf-8') if ord(c) > 126 and not c.isspace()}
    return ''.join(sorted(s))


def brotli_shim():
    """woff2 를 쓰려면 brotli 가 필요하다. 없으면 node 의 zlib 로 대신한다(설치하지 않는다)."""
    try:
        import brotli  # noqa: F401
    except ImportError:
        import types
        m = types.ModuleType('brotli')
        m.MODE_GENERIC, m.MODE_TEXT, m.MODE_FONT = 0, 1, 2

        def comp(data, mode=0, quality=11, **kw):
            js = ('const z=require("zlib"),c=z.constants,a=[];process.stdin.on("data",d=>a.push(d)).on("end",()=>process.stdout.write('
                  'z.brotliCompressSync(Buffer.concat(a),{params:{[c.BROTLI_PARAM_MODE]:%d,[c.BROTLI_PARAM_QUALITY]:11}})))' % mode)
            return subprocess.run(['node', '-e', js], input=bytes(data), stdout=subprocess.PIPE, check=True).stdout
        m.compress = comp
        sys.modules['brotli'] = m


def font():
    OUT.mkdir(parents=True, exist_ok=True)
    brotli_shim()
    from fontTools import subset
    from fontTools.ttLib import TTFont
    txt = chars()
    for src, out in (('GowunBatang-Bold.ttf', 's1-batang'), ('GowunBatang-Regular.ttf', 's1-batangr')):
        o = subset.Options()
        o.layout_features = ['kern', 'liga', 'ccmp', 'locl', 'mark', 'mkmk']
        o.name_IDs = [0, 1, 2, 13, 14]
        o.notdef_outline = True
        o.hinting = False
        f = TTFont(FONTS / src)
        s = subset.Subsetter(o)
        s.populate(text=txt)
        s.subset(f)
        with tempfile.TemporaryDirectory() as td:
            t = Path(td) / 'f.ttf'
            f.flavor = None
            f.save(t)
            try:
                g = TTFont(t)
                g.flavor = 'woff2'
                g.save(OUT / f'{out}.woff2')
            except ImportError:
                g = TTFont(t)
                g.flavor = 'woff'
                g.save(OUT / f'{out}.woff')
        for e in ('woff2', 'woff'):
            p = OUT / f'{out}.{e}'
            if p.exists():
                print(p.name, p.stat().st_size // 1024, 'KB', len(txt), '글자')


if __name__ == '__main__':
    {'paper': paper, 'font': font}[sys.argv[1] if len(sys.argv) > 1 else 'paper']()
