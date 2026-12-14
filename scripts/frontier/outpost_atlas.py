#!/usr/bin/env python
"""은하 개척 — 개척지 모듈 아틀라스 빌드 (OUTPOST.md §5.6). 멱등.

    python scripts/frontier/outpost_atlas.py                 # 블렌더로 렌더 + 합성 + 펜스 갱신 + 컨택트 시트
    python scripts/frontier/outpost_atlas.py --no-render     # 있는 렌더를 재사용(합성만)
    python scripts/frontier/outpost_atlas.py --only sol,hub  # 일부만 다시 렌더
    python scripts/frontier/outpost_atlas.py --samples 96    # 최종 품질

렌더 원본(256px/칸)은 저장소 밖 작업 폴더에 둔다(OP_ART_DIR 환경변수로 바꿈).
산출물:
  public/assets/frontier/outpost/atlas.webp      512x320 (칸 64, 8열x5행)
  public/assets/frontier/outpost/atlas@2x.webp  1024x640 (칸 128)
  scripts/frontier/src/46-outpostart.js 의 /*szf:op-atlas:start*/ ... end 펜스(좌표표 · 기준점 · 지문 6자)
  <작업 폴더>/contact.png  — 모든 칸을 56px · 112px 로, 땅 팔레트 5종 위에 + 6x7 모형판

바위(rock·rock2)는 '투명 스프라이트'(무채색 면 + 먹선 + 접지 그림자) — 평소 땅 칸 위에 서고 바위색은 CSS 가 알파 마스크로 곱한다.
땅(ground)은 무채색 불투명 타일이다. 팔레트 색은 CSS 가 곱하기로 입힌다 — 그래서 여기서
평균 밝기를 0.86 으로 맞춰 둔다(곱한 결과가 팔레트 색 그대로 보이게). 안개(fog)는 곱하지 않는 어두운 푸른 회색.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
BLENDER = os.environ.get('BLENDER', 'C:/tools/blender-4.2.5-windows-x64/blender.exe')
SCENE = ROOT / 'scripts' / 'blender' / 'frontier_outpost.py'
OUTDIR = ROOT / 'public' / 'assets' / 'frontier' / 'outpost'
JS = ROOT / 'scripts' / 'frontier' / 'src' / '46-outpostart.js'
_DEFAULT_ART = 'C:/Users/coolk/AppData/Local/Temp/claude/s/202266113123/scratchpad/base/art'
ART = Path(os.environ.get('OP_ART_DIR') or (_DEFAULT_ART if os.path.isdir(_DEFAULT_ART) else os.path.join(tempfile.gettempdir(), 'szf_op_art')))
RENDERS = ART / 'r'

# 아틀라스 칸 표 (OUTPOST.md §5.6) — 이름: (열, 행, 가로칸, 세로칸)
CELLS = {
    'hub': (0, 0, 2, 1), 'sol': (2, 0, 1, 1), 'bat': (3, 0, 1, 1), 'rtg': (4, 0, 1, 1), 'hab': (5, 0, 1, 1),
    'drill': (6, 0, 1, 1), 'tank': (7, 0, 1, 1),
    'elec': (0, 1, 1, 1), 'smelt': (1, 1, 1, 1), 'gh': (2, 1, 1, 1), 'scaffold': (3, 1, 1, 1),
    'ground': (4, 1, 1, 1), 'rock': (5, 1, 1, 1), 'fog': (6, 1, 1, 1),
    'ground2': (7, 1, 1, 1), 'ground3': (7, 2, 1, 1),   # 땅 변형 — 46-outpostart.js 가 칸 번호로 섞어 쓴다
    # 다음 조각 예약(투명)
    'lab': (0, 2, 1, 1), 'fab': (1, 2, 1, 1), 'gar': (2, 2, 1, 1), 'bcn': (3, 2, 1, 1),
    'pod': (4, 2, 1, 1), 'rover': (5, 2, 1, 1),
    'rock2': (6, 2, 1, 1),   # 둘째 바위 모양(예약칸 crate 자리를 차지했다 — crate 는 쓰인 적 없어 이름을 없앴다). 46-outpostart.js 가 칸 번호로 섞어 쓴다
    # 놀이 3종 새 칸 (OUTPOST_PLAY.md §4.4) — 포드·데크·상자는 옆면 정사영, 나머지는 3/4 위(탐사차는 3/4 옆)
    'podS': (0, 3, 1, 1), 'podBent': (1, 3, 1, 1), 'podOpen': (2, 3, 1, 1), 'padS': (3, 3, 2, 1),
    'crAly': (5, 3, 1, 1), 'crPrp': (6, 3, 1, 1), 'crWet': (7, 3, 1, 1),
    'gem': (0, 4, 1, 1), 'rvr_s': (1, 4, 1, 1), 'rvr_p': (2, 4, 1, 1),
    'smp_rock': (3, 4, 1, 1), 'smp_ice': (4, 4, 1, 1), 'smp_chip': (5, 4, 1, 1),
    'bea': (7, 4, 1, 1),    # 넷째 조각(OUTPOST_YARD.md §6.5) — 착륙 신호등. 차고 gar 는 위 예약칸 (2,2)
    'mir': (6, 4, 1, 1),    # 셋째 조각(OUTPOST_LAB.md §5) — lab·fab 은 위 예약칸을 쓴다
}
NEW_CELLS = ['podS', 'podBent', 'podOpen', 'padS', 'crAly', 'crPrp', 'crWet', 'gem', 'rvr_s', 'rvr_p', 'smp_rock', 'smp_ice', 'smp_chip']
COLS, ROWS = 8, 5
RENDERED = ['hub', 'sol', 'bat', 'rtg', 'hab', 'drill', 'tank', 'elec', 'smelt', 'gh', 'scaffold', 'ground', 'ground2', 'ground3', 'rock', 'rock2',
            'rover', 'bcn', 'lab', 'fab', 'mir', 'bea', 'gar'] + NEW_CELLS     # rover(정면)·bcn(충전 패드)은 첫 조각이 예약만 하고 비워 둔 칸 — 탐사차 놀이가 쓴다
PALS = {  # 46-outpostart.js 의 PALETTES 와 같은 값(OUTPOST.md §2.2)
    'moon': ('#d6d4da', '#bab8c0'), 'mars': ('#e3a27f', '#c27d5d'), 'ice': ('#cde6f6', '#a3c7de'),
    'dark': ('#7f869f', '#626a85'), 'ember': ('#dc8a74', '#b86654'),
}
GROUND_MEAN = 0.86
GLASS_LAYERS = ('gh',)
ROCK_P90 = 1.0     # 바위 스프라이트: 불투명 픽셀 밝기 90 백분위를 이 값으로(윗면 1.0 → 팔레트 곱하기 뒤 바위색 그대로)


def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


# ── 알파 안전 축소(곱한 알파로 줄여 가장자리가 검게 번지지 않게)
def resize_rgba(im, size):
    a = np.asarray(im.convert('RGBA'), np.float32) / 255.0
    pm = a.copy()
    pm[..., :3] *= pm[..., 3:4]
    chans = []
    for c in range(4):
        ch = Image.fromarray(pm[..., c]).resize(size, Image.LANCZOS)
        chans.append(np.asarray(ch, np.float32))
    out = np.stack(chans, -1)
    al = out[..., 3:4]
    out[..., :3] = np.where(al > 1e-4, out[..., :3] / np.maximum(al, 1e-4), 0)
    out = np.clip(out, 0, 1)
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8))


def tile_noise(n, seed):
    rng = np.random.default_rng(seed)
    fx = np.fft.fftfreq(n)[:, None]
    fy = np.fft.fftfreq(n)[None, :]
    f2 = fx * fx + fy * fy
    f2[0, 0] = 1.0

    def band(beta):
        spec = (rng.normal(size=(n, n)) + 1j * rng.normal(size=(n, n))) / (f2 ** (beta / 2.0))
        spec[0, 0] = 0
        a = np.fft.ifft2(spec).real
        return (a - a.mean()) / (a.std() + 1e-9)
    a = 0.95 * band(2.8) + 0.45 * band(2.0) + 0.12 * band(1.2)
    return (a - a.min()) / (a.max() - a.min())


def make_fog(n=256):
    """안개 타일 — 불투명 어두운 푸른 회색, 곱하기 없음. 부드러운 솜뭉치 + 왼쪽 위 옅은 푸른 테두리빛(장난감 화풍과 한 가족).
    주기 노이즈라 이어 붙여도 이음매가 없고, 별가루·날카로운 잡음은 없다."""
    a = tile_noise(n, 41)
    b = tile_noise(n, 77)
    t = smoothstep(0.30, 0.78, a)
    t2 = smoothstep(0.45, 0.85, b)
    c0 = np.array([0.050, 0.066, 0.125])
    c1 = np.array([0.062, 0.082, 0.150])
    c2 = np.array([0.070, 0.092, 0.165])
    img = c0 + (c1 - c0) * t[..., None] + (c2 - c1) * (0.5 * t2 * t)[..., None]
    # 솜뭉치 가장자리에 왼쪽 위에서 비추는 옅은 빛(주기 차분)
    dx = np.roll(t, -2, 1) - np.roll(t, 2, 1)
    dy = np.roll(t, -2, 0) - np.roll(t, 2, 0)
    lit = np.clip(-(dx + dy) * 0.9, -0.5, 0.5)
    img = img + lit[..., None] * np.array([0.012, 0.018, 0.034])
    out = np.empty((n, n, 4), np.uint8)
    out[..., :3] = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
    out[..., 3] = 255
    return Image.fromarray(out)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def luminance_mean(im):
    a = np.asarray(im.convert('RGB'), np.float32) / 255.0
    lin = a  # 곱하기는 sRGB 값끼리 일어나므로 인코딩 값의 평균을 맞춘다
    return float((0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]).mean())


def fade_shadow_edges(im, band=18, lo=0.55, hi=0.85):
    """접지 그림자(알파 낮은 부분)가 칸 가장자리에서 뚝 잘려 이웃 칸에 줄이 생기지 않게 가장자리 band px 안에서 서서히 지운다.
    모듈 본체(알파 높은 부분)는 건드리지 않는다."""
    a = np.asarray(im.convert('RGBA'), np.float32) / 255.0
    h, w = a.shape[:2]
    ys = np.minimum(np.arange(h), h - 1 - np.arange(h))[:, None]
    xs = np.minimum(np.arange(w), w - 1 - np.arange(w))[None, :]
    d = np.minimum(ys, xs).astype(np.float32) / band
    f = np.clip(d, 0, 1)
    f = f * f * (3 - 2 * f)
    al = a[..., 3]
    body = np.clip((al - lo) / (hi - lo), 0, 1)             # 본체일수록 1
    a[..., 3] = al * (body + (1 - body) * f)
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def normalize_rock(im):
    a = np.asarray(im.convert('RGBA'), np.float32) / 255.0
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    solid = a[..., 3] > 0.9
    p90 = float(np.percentile(lum[solid], 90))
    k = ROCK_P90 / max(p90, 1e-3)
    g = np.clip(lum * k, 0, 1)
    shadow = a[..., 3] <= 0.9          # 그림자 쪽은 검정 그대로(알파로만 표현)
    g = np.where(shadow, lum * 0.0 + np.minimum(lum, 0.12), g)
    out = np.empty_like(a)
    out[..., 0] = out[..., 1] = out[..., 2] = g
    out[..., 3] = a[..., 3]
    return Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8))


def gain(im, k):
    a = np.asarray(im.convert('RGBA'), np.float32) / 255.0
    a[..., :3] = np.clip(a[..., :3] * k, 0, 1)
    return Image.fromarray((a * 255 + 0.5).astype(np.uint8))


def flat_field(im):
    """칸 전체 밝기의 2차 곡면 근사 → 나눌 지도(0.6~1.6). 돌멩이·무늬는 작아서 곡면에 거의 영향이 없다."""
    a = np.asarray(im.convert('RGB').resize((64, 64), Image.BOX), np.float32) / 255.0
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    ys, xs = np.mgrid[0:64, 0:64].astype(np.float32)
    x = xs / 63.0 - 0.5
    y = ys / 63.0 - 0.5
    A = np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], -1).reshape(-1, 6)
    coef, *_ = np.linalg.lstsq(A, lum.reshape(-1), rcond=None)
    full_y, full_x = np.mgrid[0:im.height, 0:im.width].astype(np.float32)
    X = full_x / (im.width - 1) - 0.5
    Y = full_y / (im.height - 1) - 0.5
    fit = coef[0] + coef[1] * X + coef[2] * Y + coef[3] * X * X + coef[4] * X * Y + coef[5] * Y * Y
    fit = fit / max(float(fit.mean()), 1e-3)
    # (2) 마주 보는 가장자리 밝기 차를 선형 경사로 없앤다 — 돌멩이는 복제해 둬서 가장자리에서 어긋나지 않는다
    arr = np.asarray(im.convert('RGB'), np.float32) / 255.0
    lum = (0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]) / fit
    h, w = lum.shape

    def smooth(v, n=33):
        k = np.ones(n, np.float32) / n
        return np.convolve(np.pad(v, n // 2, mode='edge'), k, mode='valid')
    L = smooth(lum[:, :6].mean(1)); R = smooth(lum[:, -6:].mean(1))
    T = smooth(lum[:6, :].mean(0)); B = smooth(lum[-6:, :].mean(0))
    xs = (np.arange(w, dtype=np.float32) / (w - 1) - 0.5)[None, :]
    ys = (np.arange(h, dtype=np.float32) / (h - 1) - 0.5)[:, None]
    ramp = (L - R)[:, None] * xs + (T - B)[None, :] * ys
    m = float(lum.mean())
    fit = fit * (1.0 + ramp / max(m, 1e-3))
    return np.clip(fit, 0.6, 1.6)


def apply_map(im, fit):
    a = np.asarray(im.convert('RGBA'), np.float32) / 255.0
    a[..., :3] = np.clip(a[..., :3] / fit[..., None], 0, 1)
    return Image.fromarray((a * 255 + 0.5).astype(np.uint8))


def run_blender(only, samples, size):
    RENDERS.mkdir(parents=True, exist_ok=True)
    cmd = [BLENDER, '-b', '-P', str(SCENE), '--', '--out', str(RENDERS), '--samples', str(samples), '--size', str(size)]
    if only:
        cmd += ['--only', ','.join(only)]
    print('blender:', ' '.join(cmd[:4]), '...')
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8', errors='replace')
    for ln in r.stdout.splitlines():
        if ln.startswith('RENDERED') or ln.startswith('FIT') or 'Error' in ln or 'Traceback' in ln:
            print('  ', ln)
    if r.returncode != 0:
        print(r.stdout[-3000:])
        sys.exit('blender failed')


def load_sources():
    src = {}
    for n in RENDERED:
        p = RENDERS / (n + '.png')
        if not p.exists():
            sys.exit('missing render: %s (python scripts/frontier/outpost_atlas.py 로 렌더하세요)' % p)
        src[n] = Image.open(p).convert('RGBA')
        gp = RENDERS / (n + '_glass.png')
        if n not in ('ground', 'ground2', 'ground3'):
            # 새 칸은 접지 그림자가 진해(알파 .55 넘음) 오른쪽 가장자리에서 잘려 보였다 — 본체 기준을 높이고 띠를 넓힌다
            src[n] = fade_shadow_edges(src[n], 30, 0.92, 0.99) if n in NEW_CELLS + ['rover', 'bcn'] else fade_shadow_edges(src[n])
        if gp.exists() and n in GLASS_LAYERS:       # 유리 층은 외곽선·가림 밖에서 따로 찍어 위에 겹친다
            src[n].alpha_composite(Image.open(gp).convert('RGBA'))
    # 땅 밝기 보정 — (1) 조명 때문에 생긴 칸 안의 밝기 기울기를 2차 곡면으로 맞춰 나눈다(안 그러면 이어 붙인 칸 사이에 줄이 보인다)
    # (2) 평균 밝기를 0.86 으로. 땅과 바위 타일은 같은 보정(바위 안의 땅이 이웃 땅과 같게)
    # 변형 3종은 각각 자기 곡면으로 평탄화 — 평균 밝기는 모두 0.86
    gms = {}
    for n in ('ground', 'ground2', 'ground3'):
        gms[n] = flat_field(src[n])
        g = apply_map(src[n], gms[n])
        src[n] = gain(g, GROUND_MEAN / max(luminance_mean(g), 1e-3))
    gm = gms['ground']
    k = GROUND_MEAN / max(luminance_mean(apply_map(Image.open(RENDERS / 'ground.png').convert('RGBA'), gm)), 1e-3)
    # 바위는 투명 스프라이트(땅은 평소 땅 칸이 깔린다) — 무채색으로 만들고 밝기를 맞춘다.
    # 그림자(알파 낮은 검정)는 그대로 두고 불투명 픽셀만 곱한다. CSS 가 바위 팔레트색을 곱하기로 입힌다.
    for n in ('rock', 'rock2'):
        src[n] = normalize_rock(src[n])
    src['fog'] = make_fog(256)
    print('ground flat-field ranges', {n: '%.2f..%.2f' % (v.min(), v.max()) for n, v in gms.items()})
    return src


def compose(src):
    sheets = {}
    for scale, cell in ((1, 64), (2, 128)):
        sheet = Image.new('RGBA', (COLS * cell, ROWS * cell), (0, 0, 0, 0))
        for n, im in src.items():
            c, r, w, h = CELLS[n]
            sz = (w * cell, h * cell)
            if im.size == sz:
                sp = im
            elif scale == 1:
                # 1x 는 2x 에서 줄여 두 해상도의 모양이 같게
                sp = resize_rgba(resize_rgba(im, (w * 128, h * 128)), sz)
            else:
                sp = resize_rgba(im, sz)
            sheet.alpha_composite(sp, (c * cell, r * cell))
        sheets[scale] = sheet
    return sheets


def save_webp(im, path, quality):
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, 'WEBP', quality=quality, alpha_quality=100, method=6)
    return path.stat().st_size


def fingerprint(paths):
    h = hashlib.sha1()
    for p in paths:
        h.update(p.read_bytes())
    return h.hexdigest()[:6]


def write_fence(v):
    anchors = {}
    ap = RENDERS / 'anchors.json'
    if ap.exists():
        anchors = json.load(open(ap, encoding='utf-8'))
    cells = ',\n  '.join("%s:{c:%d,r:%d,w:%d,h:%d}" % (n, c, r, w, h) for n, (c, r, w, h) in CELLS.items())
    anch = ',\n  '.join("%s:{%s}" % (n, ','.join("%s:[%.3f,%.3f]" % (k, p[0], p[1]) for k, p in sorted(d.items())))
                        for n, d in sorted(anchors.items()))
    body = ("/*szf:op-atlas:start*/\n"
            "const OP_V = '%s';              /* 아틀라스 지문(파일 내용 sha1 앞 6자) — 주소 ?v= 에만 쓴다. 빌드 스탬프 금지 */\n"
            "const OP_GRID = {cols:%d,rows:%d,cell:64};\n"
            "const OP_CELLS = {\n  %s\n};\n"
            "const OP_ANCHORS = {            /* 스프라이트 안 기준점(가로·세로 비율 0~1) — 온실 트레이 중심 · 창문 · 허브 깃발 */\n  %s\n};\n"
            "/*szf:op-atlas:end*/") % (v, COLS, ROWS, cells, anch)
    s = JS.read_text(encoding='utf-8')
    pat = re.compile(r'^/\*szf:op-atlas:start\*/.*?^/\*szf:op-atlas:end\*/', re.S | re.M)
    if not pat.search(s):
        sys.exit('펜스 /*szf:op-atlas:start*/ 가 %s 에 없다' % JS)
    s2 = pat.sub(lambda m: body, s, count=1)
    if s2 != s:
        with open(JS, 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(s2)
        print('fence updated v=%s' % v)
    else:
        print('fence unchanged v=%s' % v)


# ── 컨택트 시트 · 모형판
def tint(im, hexcol, k=1.0):
    r, g, b = hexrgb(hexcol)
    a = np.asarray(im.convert('RGBA'), np.float32) / 255.0
    a[..., 0] *= r * k
    a[..., 1] *= g * k
    a[..., 2] *= b * k
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def cell_img(sheet, name, cell):
    c, r, w, h = CELLS[name]
    return sheet.crop((c * cell, r * cell, (c + w) * cell, (r + h) * cell))


def get_font(sz=13):
    try:
        return ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', sz)
    except Exception:
        return ImageFont.load_default()


def ground_variant(idx):
    """46-outpostart.js 의 CSS 규칙과 같은 선택: 격자 자식 번호(1부터)가 5n+2 → ground2, 7n+4 → ground3(뒤가 이김)."""
    if idx % 7 == 4:
        return 'ground3'
    if idx % 5 == 2:
        return 'ground2'
    return 'ground'


def rock_variant(idx):
    """46-outpostart.js 의 CSS 규칙과 같은 선택: 격자 자식 번호(1부터)가 4n+3 → rock2, 아니면 rock."""
    return 'rock2' if idx % 4 == 3 else 'rock'


def rock_over(ground_tile, spr, rcol, k=1.0):
    """CSS 와 같은 합성: 땅(이미 팔레트 곱) 위에 ① 칠하지 않은 스프라이트(그림자 포함) ② 팔레트색 곱한 바위를 스프라이트 알파로 마스크."""
    base = ground_tile.convert('RGBA')
    base.alpha_composite(spr)
    r, g, b = hexrgb(rcol)
    a = np.asarray(spr.convert('RGBA'), np.float32) / 255.0
    col = np.array([r, g, b], np.float32) * k
    al = a[..., 3:4]
    blended = col * (1 - al) + (a[..., :3] * col) * al      # background-blend-mode: multiply (불투명 색 층 위)
    top = np.concatenate([blended, al], -1)
    topim = Image.fromarray((np.clip(top, 0, 1) * 255 + 0.5).astype(np.uint8))
    base.alpha_composite(topim)
    return base


def tube_img(px, mask):
    """연결관 — 46-outpostart.js 의 tubeSvg 와 같은 모양(먹선 · 몸통 · 하이라이트 · 중심 원)."""
    S = 4
    n = px * S
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    k = n / 64.0
    arms = [(1, (32, 32, 32, 0)), (2, (32, 32, 64, 32)), (4, (32, 32, 32, 64)), (8, (32, 32, 0, 32))]
    on = [a for m, a in arms if mask & m]

    def line(a, w, col, dy=0):
        x0, y0, x1, y1 = [v * k for v in a]
        y0 += dy * k
        y1 += dy * k
        d.line((x0, y0, x1, y1), fill=col, width=int(w * k))
    for a in on:
        line(a, 21, (13, 18, 38, 255))
    d.ellipse((32 * k - 10.5 * k, 32 * k - 10.5 * k, 32 * k + 10.5 * k, 32 * k + 10.5 * k), fill=(13, 18, 38, 255))
    for a in on:
        line(a, 15, (75, 91, 134, 255))
    d.ellipse((32 * k - 7.5 * k, 32 * k - 7.5 * k, 32 * k + 7.5 * k, 32 * k + 7.5 * k), fill=(75, 91, 134, 255))
    for a in on:
        line(a, 4, (143, 162, 212, 140), -2.4)
    d.ellipse((32 * k - 3 * k, 30 * k - 3 * k, 32 * k + 3 * k, 30 * k + 3 * k), fill=(143, 162, 212, 128))
    for a in on:
        x0, y0, x1, y1 = [v * k for v in a]
        for t in np.arange(0.18, 1.0, 0.36):
            cx, cy = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            d.ellipse((cx - 2.4 * k, cy - 2.4 * k, cx + 2.4 * k, cy + 2.4 * k), fill=(255, 216, 107, 255))
    return im.resize((px, px), Image.LANCZOS)


# 6x7 모형판 배치 — 튜토리얼 5분 뒤쯤: 허브(아래 가운데 두 칸) 둘레에 모듈 15개 · 바위 2 · 연결관(빈 칸) · 안개 고리
BOARD_MODS = {
    (0, 6): 'bat', (1, 6): 'hab', (4, 6): 'drill', (5, 6): 'elec',
    (0, 5): 'scaffold', (1, 5): 'gh', (3, 5): 'sol', (5, 5): 'smelt',
    (0, 4): 'rtg', (1, 4): 'tank', (3, 4): 'sol', (5, 4): 'sol',
    (2, 3): 'gh', (3, 3): 'bat', (3, 2): 'sol',
}
BOARD_ROCKS = {(2, 4), (4, 3), (1, 3), (4, 4)}
BOARD_TUBES = {(2, 5): 10, (4, 5): 10}
FOG_RING = 4


def mock_board(sheet, cell, px, pal, night=False):
    """실제 화면과 같은 규칙으로 쌓은 6x7 모형판(땅 변형 · 좌우 뒤집기 · 팔레트 곱하기 · 안개 고리)."""
    gc, rc = PALS[pal]
    pad = 8
    bd = Image.new('RGB', (6 * px + 2 * pad, 7 * px + 2 * pad), (8, 10, 22))
    k = 0.55 if night else 1.0

    def paste_tile(x, y, im, w=1):
        bd.paste(im.convert('RGB'), (pad + x * px, pad + y * px))
    idx = 0
    mods = []
    for y in range(7):
        for x in range(6):
            if y == 6 and x == 3:
                continue                      # 허브의 둘째 칸(DOM 에는 버튼이 하나)
            idx += 1
            dx = (2 - x) if x <= 2 else (x - 3)
            dd = dx + (6 - y)
            flip = (x + y) % 2 == 1
            if dd > FOG_RING:
                t = cell_img(sheet, 'fog', cell).resize((px, px), Image.LANCZOS)
                paste_tile(x, y, t)
                continue
            t = tint(cell_img(sheet, ground_variant(idx), cell), gc, k)
            if flip:
                t = t.transpose(Image.FLIP_LEFT_RIGHT)
            if (x, y) in BOARD_ROCKS:
                t = rock_over(t, cell_img(sheet, rock_variant(idx), cell), rc, k)
            t = t.resize((px, px), Image.LANCZOS)
            paste_tile(x, y, t)
            if (x, y) in BOARD_TUBES:
                tb = tube_img(px, BOARD_TUBES[(x, y)])
                bd.paste(tb, (pad + x * px, pad + y * px), tb)
    # 허브 (땅 두 칸은 위에서 이미 깔림 — 두 번째 칸 땅은 따로)
    for xx in (2, 3):
        t = tint(cell_img(sheet, ground_variant(0), cell), gc, k).resize((px, px), Image.LANCZOS)
        paste_tile(xx, 6, t)
    sp = cell_img(sheet, 'hub', cell).resize((2 * px, px), Image.LANCZOS)
    bd.paste(sp, (pad + 2 * px, pad + 6 * px), sp)
    for (x, y), n in BOARD_MODS.items():
        sp = cell_img(sheet, n, cell).resize((px, px), Image.LANCZOS)
        bd.paste(sp, (pad + x * px, pad + y * px), sp)
    return bd


def labeled(im, text):
    f = get_font(13)
    out = Image.new('RGB', (im.width, im.height + 20), (14, 18, 36))
    out.paste(im, (0, 20))
    ImageDraw.Draw(out).text((4, 2), text, fill=(255, 216, 107), font=f)
    return out


def hstack(ims, gap=10):
    W = sum(i.width for i in ims) + gap * (len(ims) - 1)
    H = max(i.height for i in ims)
    out = Image.new('RGB', (W, H), (14, 18, 36))
    x = 0
    for i in ims:
        out.paste(i, (x, 0))
        x += i.width + gap
    return out


def write_boards(sheets):
    f1, f2 = sheets[1], sheets[2]
    pals = list(PALS)
    b56 = hstack([labeled(mock_board(f1, 64, 56, p), p + ' 56px') for p in pals])
    b56.save(ART / 'boards_56.png')
    hstack([labeled(mock_board(f2, 128, 112, p), p + ' 112px (2x)') for p in ('moon', 'mars')]).save(ART / 'boards_112.png')
    hstack([labeled(mock_board(f1, 64, 56, p, night=True), p + ' night 56px') for p in ('moon', 'mars', 'ice', 'ember')]).save(ART / 'boards_night_56.png')
    labeled(mock_board(f2, 128, 112, 'moon', night=True), 'moon night 112px').save(ART / 'boards_night_112.png')
    print('boards:', [str(ART / n) for n in ('boards_56.png', 'boards_112.png', 'boards_night_56.png', 'boards_night_112.png')])


def contact(sheets):
    f1, f2 = sheets[1], sheets[2]
    mods = ['hub', 'sol', 'bat', 'rtg', 'hab', 'drill', 'tank', 'elec', 'smelt', 'gh', 'scaffold']
    terr = ['ground', 'ground2', 'ground3', 'rock', 'rock2', 'fog']
    font = get_font(13)
    BG = (14, 18, 36)

    def block(px, sheet_src, cell):
        pad = 4
        cols = [(m, 2 if m == 'hub' else 1) for m in mods]
        width = sum(w * (px + pad) for _, w in cols) + 8 + len(terr) * (px + pad)
        im = Image.new('RGB', (width + 90, len(PALS) * (px + pad) + 6), BG)
        d = ImageDraw.Draw(im)
        for ri, (pn, (gc, rc)) in enumerate(PALS.items()):
            y = 3 + ri * (px + pad)
            d.text((2, y + px // 2 - 7), pn, fill=(170, 190, 230), font=font)
            x = 90
            for mi, (m, w) in enumerate(cols):
                gcell = cell_img(sheet_src, ground_variant(mi + ri * 3 + 1), cell)
                base = tint(gcell, gc).resize((px, px), Image.LANCZOS)
                tile = Image.new('RGBA', (w * px, px))
                for k in range(w):
                    tile.paste(base, (k * px, 0))
                sp = cell_img(sheet_src, m, cell).resize((w * px, px), Image.LANCZOS)
                tile.alpha_composite(sp)
                im.paste(tile.convert('RGB'), (x, y))
                x += w * (px + pad)
            x += 8
            for t in terr:
                ti = cell_img(sheet_src, t, cell)
                if t.startswith('ground'):
                    ti = tint(ti, gc)
                elif t in ('rock', 'rock2'):
                    gt = tint(cell_img(sheet_src, 'ground', cell), gc)
                    ti = rock_over(gt, ti, rc)
                im.paste(ti.resize((px, px), Image.LANCZOS).convert('RGB'), (x, y))
                x += px + pad
        return im

    b56 = block(56, f1, 64)
    b112 = block(112, f2, 128)
    # 이음매 시험: 땅 변형 섞어 4x3(128px) — 실제 규칙(자식 번호)대로
    seam = Image.new('RGB', (4 * 128, 3 * 128))
    n = 0
    for yy in range(3):
        for xx in range(4):
            n += 1
            t = tint(cell_img(f2, ground_variant(n), 128), PALS['moon'][0])
            if (xx + yy) % 2:
                t = t.transpose(Image.FLIP_LEFT_RIGHT)
            seam.paste(t.convert('RGB'), (xx * 128, yy * 128))
    H = 24 + max(b56.height, seam.height) + b112.height + 40
    W = max(b56.width + seam.width + 20, b112.width)
    sheet = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(sheet)
    d.text((4, 2), '56px (1x 아틀라스) · 땅 팔레트 5종 + 땅 변형 3 · 바위 · 안개   |   오른쪽: 땅 변형 이음매 시험(4x3, 128px)', fill=(255, 216, 107), font=font)
    sheet.paste(b56, (0, 22))
    sheet.paste(seam, (b56.width + 20, 22))
    y2 = 22 + max(b56.height, seam.height) + 6
    d.text((4, y2), '112px (2x 아틀라스)', fill=(255, 216, 107), font=font)
    sheet.paste(b112, (0, y2 + 20))
    sheet = sheet.crop((0, 0, W, y2 + 20 + b112.height + 4))
    out = ART / 'contact.png'
    sheet.save(out)
    print('contact:', out, sheet.size)


def write_new_preview(sheets):
    """새 칸(놀이 3종 + rover·bcn)을 어두운 바탕에 128px · 48px · 64px 로 — 폰 크기에서 읽히는지 눈으로 본다."""
    names = NEW_CELLS + ['rover', 'bcn']
    bg = (46, 50, 74)
    f2, f1 = sheets[2], sheets[1]
    big = Image.new('RGB', (len(names) * 134 + 134, 150), bg)
    x = 4
    for n in names:
        sp = cell_img(f2, n, 128)
        big.paste(sp, (x, 8), sp)
        x += sp.width + 6
    small = Image.new('RGB', (len(names) * 70 + 70, 130), bg)
    x = 4
    for n in names:
        sp1 = cell_img(f1, n, 64)
        small.paste(sp1, (x, 6), sp1)
        s48 = resize_rgba(sp1, (sp1.width * 48 // 64, 48))
        small.paste(s48, (x, 76), s48)
        x += sp1.width + 6
    sheet = Image.new('RGB', (max(big.width, small.width), big.height + small.height), bg)
    sheet.paste(big, (0, 0))
    sheet.paste(small, (0, big.height))
    out = ART / 'new_cells.png'
    sheet.save(out)
    full = Image.new('RGB', sheets[2].size, bg)
    full.paste(sheets[2], (0, 0), sheets[2])
    full.save(ART / 'atlas2x_preview.png')
    print('preview:', out, ART / 'atlas2x_preview.png')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-render', action='store_true')
    ap.add_argument('--only', default='')
    ap.add_argument('--samples', type=int, default=64)
    ap.add_argument('--size', type=int, default=256)
    a = ap.parse_args()
    ART.mkdir(parents=True, exist_ok=True)
    if not a.no_render:
        run_blender([s for s in a.only.split(',') if s], a.samples, a.size)
    src = load_sources()
    sheets = compose(src)
    s1 = save_webp(sheets[1], OUTDIR / 'atlas.webp', 90)
    s2 = save_webp(sheets[2], OUTDIR / 'atlas@2x.webp', 88)
    print('atlas.webp %d KB (<=90)  atlas@2x.webp %d KB (<=200)' % (s1 / 1024, s2 / 1024))
    if s1 > 90 * 1024 or s2 > 200 * 1024:
        print('WARNING: size budget exceeded')
    v = fingerprint([OUTDIR / 'atlas.webp', OUTDIR / 'atlas@2x.webp'])
    write_fence(v)
    contact(sheets)
    write_boards(sheets)
    write_new_preview(sheets)


if __name__ == '__main__':
    main()
