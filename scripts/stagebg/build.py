"""테트로미노 쌓기 스테이지 배경 — 마스터 PNG → 게임 자산.

마스터: scripts/stagebg/out/sNNN.png (600x1200 RGB, 각 계열 폴더의 render.py 가 만든다)
자산:   public/assets/tetris/stage/sNNN.webp
장면표: public/games/tetris/index.html 의 /*lp-stage-manifest:start*/ ~ end 울타리

    python scripts/stagebg/build.py check s001 s007      # 수치 + 게임 속 모습(out/mock/) — 자산은 건드리지 않는다
    python scripts/stagebg/build.py sheet s001 s002 ...  # out/sheet_<첫id>.png (한 줄 5장)
    python scripts/stagebg/build.py encode [ids]         # webp 로 굽는다 (생략하면 out/ 의 전부)
    python scripts/stagebg/build.py manifest             # bible.json + 실제 밝기로 장면표 다시 쓰기

수치 기준(벗어나면 WARN): 평균 밝기 0.08~0.26 · 아래 35% 평균 ≤ 0.17 · 거의 흰 화소(>0.92) ≤ 1.2% · webp ≤ 130KB
"""
import hashlib
import io
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, 'out')
ASSET = os.path.join(ROOT, 'public', 'assets', 'tetris', 'stage')
GAME = os.path.join(ROOT, 'public', 'games', 'tetris', 'index.html')
BIBLE = os.path.join(HERE, 'bible.json')
W, H = 600, 1200
FENCE_A, FENCE_B = '/*lp-stage-manifest:start*/', '/*lp-stage-manifest:end*/'


def luma(a):
    a = np.asarray(a, dtype=np.float32) / 255.0
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def load_master(sid):
    p = os.path.join(OUT, sid + '.png')
    if not os.path.exists(p):
        return None
    im = Image.open(p).convert('RGB')
    if im.size != (W, H):
        raise SystemExit('%s: %sx%s 이 아니다 (%sx%s)' % (sid, W, H, im.size[0], im.size[1]))
    return im


def webp_bytes(im, cap=130 * 1024):
    for q in (88, 84, 80, 76, 72, 66, 60):
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=q, method=6)
        if buf.tell() <= cap:
            return buf.getvalue(), q
    return buf.getvalue(), q


def stats(im):
    L = luma(im)
    data, q = webp_bytes(im)
    return {
        'mean': float(L.mean()),
        'low': float(L[int(H * 0.65):].mean()),
        'top': float(L[:int(H * 0.6)].mean()),
        'white': float((L > 0.92).mean()),
        'p99': float(np.percentile(L, 99)),
        'kb': len(data) / 1024.0,
        'q': q,
    }


def warnings(s):
    w = []
    if not 0.08 <= s['mean'] <= 0.26:
        w.append('평균 밝기 %.3f (0.08~0.26)' % s['mean'])
    if s['low'] > 0.17:
        w.append('아래 35%% 밝기 %.3f (≤0.17)' % s['low'])
    if s['white'] > 0.012:
        w.append('거의 흰 화소 %.2f%% (≤1.2%%)' % (s['white'] * 100))
    if s['kb'] > 130:
        w.append('webp %.0fKB (≤130)' % s['kb'])
    if s['p99'] < 0.35:
        w.append('밝은 곳이 없다 p99 %.2f (주인공이 죽어 있음)' % s['p99'])
    return w


BLOCKS = [(0, 240, 240), (240, 200, 40), (170, 70, 240), (60, 220, 90), (240, 60, 70), (60, 110, 250), (250, 140, 40)]


def mock(im, sid):
    """게임 속 모습 — index.html stageBakeBack 의 가림막을 흉내 낸 것 + 블록 더미·떨어지는 조각·착지 윤곽선."""
    l = float(luma(im).mean())
    a = np.asarray(im, dtype=np.float32)
    a *= 1.0 - (0.04 + 0.34 * l)                              # 전체 가림막
    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    a *= 1.0 - np.clip((yy - 0.45) / 0.55, 0, 1) * (0.30 + 0.12 * l)   # 아래로 갈수록 한 번 더
    xx = np.linspace(-1, 1, W, dtype=np.float32)[None, :, None]
    r = np.sqrt(xx ** 2 + ((yy - 0.5) * 2 / 1.15) ** 2)
    a *= 1.0 - 0.24 * np.clip(1.0 - r, 0, 1)                   # 가운데 눌러 잔잔하게
    m = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(m, 'RGBA')
    c = W // 10
    for i in range(1, 10):
        d.line([(i * c, 0), (i * c, H)], fill=(255, 255, 255, 13))
    for i in range(1, 20):
        d.line([(0, i * c), (W, i * c)], fill=(255, 255, 255, 13))
    rng = np.random.RandomState(int(sid[1:]) if sid[1:].isdigit() else 1)

    def cell(cx, cy, col):
        x0, y0 = cx * c, cy * c
        d.rectangle([x0 + 1, y0 + 1, x0 + c - 2, y0 + c - 2], fill=col + (255,))
        d.rectangle([x0 + 5, y0 + 5, x0 + c - 6, y0 + c // 2 - 4], fill=(255, 255, 255, 60))
        d.rectangle([x0 + 1, y0 + c - 9, x0 + c - 2, y0 + c - 2], fill=(0, 0, 0, 60))

    heights = [7, 8, 6, 9, 5, 7, 8, 4, 6, 7]
    for x in range(10):
        for k in range(heights[x]):
            if rng.rand() < 0.1 and k < heights[x] - 1:
                continue
            cell(x, 19 - k, BLOCKS[rng.randint(7)])
    for (px, py) in ((4, 2), (5, 2), (6, 2), (5, 3)):          # 떨어지는 T 조각
        cell(px, py, BLOCKS[2])
    for (px, py) in ((4, 12), (5, 12), (6, 12), (5, 13)):      # 착지 윤곽선(흰 3px)
        pass
    gx, gy = 4 * c, 12 * c
    pts = [(gx, gy), (gx + 3 * c, gy), (gx + 3 * c, gy + c), (gx + 2 * c, gy + c), (gx + 2 * c, gy + 2 * c),
           (gx + c, gy + 2 * c), (gx + c, gy + c), (gx, gy + c), (gx, gy)]
    d.line(pts, fill=(255, 255, 255, 235), width=3)
    os.makedirs(os.path.join(OUT, 'mock'), exist_ok=True)
    p = os.path.join(OUT, 'mock', sid + '.png')
    m.save(p)
    return p


def ids_from(args):
    if args:
        return args
    return sorted(f[:-4] for f in os.listdir(OUT) if f.endswith('.png') and f[0] == 's' and f[1:4].isdigit() and len(f) == 8)


def cmd_check(args):
    bad = 0
    for sid in ids_from(args):
        im = load_master(sid)
        if im is None:
            print('%s  (마스터 없음)' % sid)
            bad += 1
            continue
        s = stats(im)
        w = warnings(s)
        mp = mock(im, sid)
        print('%s  평균 %.3f · 위 %.3f · 아래 %.3f · 흰 %.2f%% · p99 %.2f · webp %.0fKB(q%d)  %s' % (
            sid, s['mean'], s['top'], s['low'], s['white'] * 100, s['p99'], s['kb'], s['q'], 'OK' if not w else 'WARN: ' + '; '.join(w)))
        print('      mock → ' + mp)
        bad += bool(w)
    return 1 if bad else 0


def cmd_sheet(args):
    ids = ids_from(args)
    if not ids:
        raise SystemExit('장면이 없다')
    tw, th, per = 300, 600, 5
    rows = (len(ids) + per - 1) // per
    sheet = Image.new('RGB', (per * (tw + 6) + 6, rows * (th + 6) + 6), (0, 0, 0))
    for i, sid in enumerate(ids):
        im = load_master(sid)
        if im is None:
            continue
        sheet.paste(im.resize((tw, th), Image.LANCZOS), (6 + (i % per) * (tw + 6), 6 + (i // per) * (th + 6)))
    p = os.path.join(OUT, 'sheet_%s.png' % ids[0])
    sheet.save(p)
    print(p)
    return 0


def cmd_encode(args):
    os.makedirs(ASSET, exist_ok=True)
    total = 0
    for sid in ids_from(args):
        im = load_master(sid)
        if im is None:
            print('%s  (마스터 없음 — 건너뜀)' % sid)
            continue
        data, q = webp_bytes(im)
        with open(os.path.join(ASSET, sid + '.webp'), 'wb') as f:
            f.write(data)
        total += len(data)
        print('%s  %.0fKB q%d' % (sid, len(data) / 1024.0, q))
    print('합계 %.1fMB' % (total / 1048576.0))
    return 0


def cmd_manifest(args):
    bible = json.load(open(BIBLE, encoding='utf-8'))['stages']
    assert len(bible) == 100
    lines = ['', 'const STAGE_SCENES = [']
    have = 0
    for s in bible:
        p = os.path.join(ASSET, s['id'] + '.webp')
        l, mark = 0.18, '0'
        if os.path.exists(p):
            l = float(luma(Image.open(p).convert('RGB')).mean())
            # i = 그림 파일의 지문 6자. 게임이 주소 뒤에 붙여, 그림이 바뀐 장면만 새로 받게 한다
            mark = json.dumps(hashlib.sha1(open(p, 'rb').read()).hexdigest()[:6])
            have += 1
        lines.append('{f:%s, n:%s, a:%s, b:%s, l:%.3f, r:%d, p:%s, i:%s},' % (
            json.dumps(s['id']), json.dumps(s['name'].upper(), ensure_ascii=False), json.dumps(s['accentA']), json.dumps(s['accentB']),
            l, 1 if s['rest'] else 0, json.dumps(s['overlay']), mark))
    lines += ['];', '']
    html = io.open(GAME, encoding='utf-8', newline='').read()
    i, j = html.index(FENCE_A), html.index(FENCE_B)
    nl = '\r\n' if '\r\n' in html[:2000] else '\n'
    html = html[:i + len(FENCE_A)] + nl.join(lines) + html[j:]
    io.open(GAME, 'w', encoding='utf-8', newline='').write(html)
    print('장면표 100줄 (그림 있는 장면 %d)' % have)
    return 0


if __name__ == '__main__':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    cmds = {'check': cmd_check, 'sheet': cmd_sheet, 'encode': cmd_encode, 'manifest': cmd_manifest}
    if len(sys.argv) < 2 or sys.argv[1] not in cmds:
        raise SystemExit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    sys.exit(cmds[sys.argv[1]](sys.argv[2:]))
