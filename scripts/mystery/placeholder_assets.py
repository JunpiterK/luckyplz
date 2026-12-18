#!/usr/bin/env python
"""그룹 미스터리 — 자리표시 에셋 + assets.json.

    python scripts/mystery/placeholder_assets.py             # 파일이 없는 id 에 자리표시를 만들고 assets.json 갱신
    python scripts/mystery/placeholder_assets.py --regen     # 자리표시였던 id 의 그림을 다시 만든다(진짜 파일은 건드리지 않음)
    python scripts/mystery/placeholder_assets.py --check     # 만들지 않고 현황만(누락·자리표시 수)

입력: scripts/mystery/case01/assets.plan.json (id·kind·px·state·spot·eye). 출력: public/assets/mystery/c01/<id>.webp,
scripts/mystery/case01/assets.json — {set, base, placeholder, files:{id:{f,w,h,kb,v,ph?}}}. v = 파일 내용 md5 앞 6자(캐시 무효화 지문).
진짜 그림을 같은 파일명으로 넣고 다시 돌리면 그 id 는 건드리지 않고 크기·지문만 갱신하며 ph 가 빠진다
(이전 assets.json 에서 ph 였고 파일 내용이 그때와 같으면 아직 자리표시, 달라졌으면 진짜로 본다).
파노 자리표시에는 요 눈금(15°마다)과 피치 눈금이 그려져 있어 뷰어 방향 시험에 쓸 수 있다(가운데 열 = 북 = 요 0).
"""
import hashlib
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
CASE = ROOT / 'scripts' / 'mystery' / 'case01'
PLAN = CASE / 'assets.plan.json'
IDX = CASE / 'assets.json'
OUT = ROOT / 'public' / 'assets' / 'mystery' / 'c01'

FONTS = ['C:/Windows/Fonts/malgun.ttf', 'C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']
INK, INDIGO, STEEL, PAPER, LAMP, RED = (20, 22, 39), (37, 48, 90), (94, 124, 138), (241, 231, 208), (242, 180, 65), (226, 69, 43)


def font(size):
    for f in FONTS:
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            continue
    return ImageFont.load_default()


def md5(b):
    return hashlib.md5(b).hexdigest()[:6]


def webp(img, q=62):
    buf = io.BytesIO()
    img.save(buf, 'WEBP', quality=q, method=4)
    return buf.getvalue()


def label_lines(it):
    parts = [it['id'] + '  ' + it['kind']]
    if it.get('state'):
        parts.append('state ' + str(it['state']))
    if it.get('spot'):
        parts.append(str(it['spot']) + ('  eye ' + str(it['eye']) if it.get('eye') else ''))
    if it.get('note'):
        parts.append(str(it['note']))
    return parts


def draw_labels(d, it, w, h, size=None, color=PAPER, x0=None, y0=None):
    size = size or max(12, min(h // 8, w // 14, 40))
    f = font(size)
    x, y = (x0 if x0 is not None else size // 2), (y0 if y0 is not None else size // 2)
    for ln in label_lines(it):
        d.text((x, y), ln, font=f, fill=color)
        y += int(size * 1.25)


def pano(it, plan):
    w, h = it['px']
    pp = plan['pano']
    ppd, top = pp['ppd'], pp['pitchTop']
    img = Image.new('RGB', (w, h), INDIGO)
    d = ImageDraw.Draw(img)
    # 하늘/바닥 띠(피치 0 = 수평선)
    y0 = int((top - 0) * ppd)
    d.rectangle([0, y0, w, h], fill=(30, 38, 72))
    d.line([0, y0, w, y0], fill=LAMP, width=3)
    f, fs = font(22), font(30)
    for yaw in range(-180, 180, 15):
        x = int((yaw + 180) * ppd)
        major = yaw % 45 == 0
        d.line([x, 0, x, h], fill=(70, 86, 140) if not major else (130, 150, 200), width=2 if major else 1)
        if major:
            tag = {0: 'N 0', 90: 'E 90', -90: 'W -90', -180: 'S -180'}.get(yaw, str(yaw))
            d.text((x + 6, h - 40), tag, font=fs, fill=PAPER)
            d.text((x + 6, 6), tag, font=fs, fill=PAPER)
    for pitch in range(-60, 45, 15):
        y = int((top - pitch) * ppd)
        d.line([0, y, w, y], fill=(70, 86, 140), width=1)
        d.text((6, y + 2), f'{pitch:+d}', font=f, fill=PAPER)
    # 중앙 열(요 0) 강조
    d.line([w // 2, 0, w // 2, h], fill=LAMP, width=3)
    draw_labels(d, it, w, h, size=34, x0=w // 2 + 20, y0=y0 + 20)
    # 서는 눈높이 라벨은 draw_labels 가 spot/eye 로 쓴다
    return img


def overlay_like(it, plan):
    """패치·오버레이: 반투명 색 사각형 + 테두리 + 라벨."""
    w, h = it['px']
    st = str(it.get('state') or '')
    if it['kind'] == 'patch' and st == 'L':
        col, a = (242, 180, 65), 120       # 접이식 병풍(L)
    elif it['kind'] == 'patch' and st == 'U':
        col, a = (94, 124, 138), 130       # 걸개 해도(U)
    elif st.startswith('shadow'):
        col, a = (10, 10, 20), 170
    elif st == 'lit':
        col, a = (255, 236, 170), 110
    elif st.startswith('sil'):
        col, a = (226, 69, 43), 120
    else:
        col, a = (241, 231, 208), 80
    img = Image.new('RGBA', (w, h), col + (a,))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w - 1, h - 1], outline=INK + (255,), width=max(2, min(w, h) // 60))
    size = max(10, min(h // 6, w // 6, 26))
    f = font(size)
    d.text((4, 4), it['id'], font=f, fill=INK + (255,))
    if h > size * 3:
        d.text((4, 4 + int(size * 1.2)), st, font=f, fill=INK + (255,))
    return img


def flat_like(it, plan):
    w, h = it['px']
    base = {'portrait': (46, 58, 108), 'reveal': (52, 44, 84), 'closeup': (40, 52, 96), 'still': (32, 42, 86),
            'zoom': (24, 30, 64), 'sprite': (37, 48, 90)}.get(it['kind'], (37, 48, 90))
    img = Image.new('RGB', (w, h), base)
    d = ImageDraw.Draw(img)
    for i in range(-h, w, max(16, min(w, h) // 20)):          # 빗금(해칭) — 잉크와 등불 느낌
        d.line([i, h, i + h, 0], fill=tuple(min(255, c + 10) for c in base), width=1)
    d.rectangle([0, 0, w - 1, h - 1], outline=LAMP, width=max(2, min(w, h) // 120))
    draw_labels(d, it, w, h)
    if it['kind'] == 'zoom':   # 가로대 위치 안내선(geom.zoom.crossbar 와 같지 않을 수 있음 — 자리표시)
        d.line([0, h * 0.44, w, h * 0.44], fill=LAMP, width=4)
    return img


def make(it, plan):
    k = it['kind']
    if k == 'pano':
        return pano(it, plan), 'RGB'
    if k in ('patch', 'overlay'):
        return overlay_like(it, plan), 'RGBA'
    return flat_like(it, plan), 'RGB'


def main():
    check = '--check' in sys.argv
    regen = '--regen' in sys.argv
    plan = json.loads(PLAN.read_text(encoding='utf8'))
    prev = {}
    if IDX.exists():
        prev = json.loads(IDX.read_text(encoding='utf8')).get('files', {})
    OUT.mkdir(parents=True, exist_ok=True)
    files, made, real, missing = {}, 0, 0, 0
    for it in plan['items']:
        i = it['id']
        path = OUT / f'{i}.webp'
        p = prev.get(i)
        was_ph = bool(p and p.get('ph'))
        if path.exists():
            data = path.read_bytes()
            v = md5(data)
            still_ph = was_ph and p.get('v') == v
            if regen and still_ph and not check:
                img, _ = make(it, plan)
                data = webp(img)
                path.write_bytes(data)
                v = md5(data)
                made += 1
                still_ph = True
        else:
            if check:
                missing += 1
                continue
            img, _ = make(it, plan)
            data = webp(img)
            path.write_bytes(data)
            v = md5(data)
            still_ph = True
            made += 1
        with Image.open(io.BytesIO(data)) as im:
            w, h = im.size
        rec = {'f': f'{i}.webp', 'w': w, 'h': h, 'kb': round(len(data) / 1024), 'v': v}
        if still_ph:
            rec['ph'] = 1
        else:
            real += 1
        files[i] = rec
    if check:
        print(f'계획 {len(plan["items"])}장 · 파일 없음 {missing} · 자리표시 {sum(1 for r in files.values() if r.get("ph"))} · 진짜 {real}')
        return 1 if missing else 0
    idx = {'set': plan.get('set', 'c01'), 'base': plan.get('base', '/assets/mystery/c01/'),
           'placeholder': any(r.get('ph') for r in files.values()), 'files': files}
    IDX.write_text(json.dumps(idx, ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    tot = sum(r['kb'] for r in files.values())
    print(f'자리표시 {made}장 새로 씀 · 진짜 {real}장 · 합계 {len(files)}장 {tot}KB · {IDX.relative_to(ROOT)}')
    # 크기 검증: 계획 px 와 같은가
    bad = [(it['id'], it['px'], [files[it['id']]['w'], files[it['id']]['h']]) for it in plan['items'] if [files[it['id']]['w'], files[it['id']]['h']] != it['px']]
    if bad:
        print('경고: 계획 크기와 다른 파일', bad[:6])
    return 0


if __name__ == '__main__':
    sys.exit(main())
