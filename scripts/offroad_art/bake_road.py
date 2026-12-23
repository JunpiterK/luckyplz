"""도전 길 지도 굽기 — 막마다 한 장. 경기 땅과 같은 그림 도구로 가는 길 하나를 그리고 길가 소품을 심는다.
  python scripts/offroad_art/bake_road.py [--only dirt,sand,snow,rock] [--out 폴더]   (한 장 약 25초, 막마다 나눠 동시에 돌린다)
  python scripts/offroad_art/bake_road.py --pin     파일 지문과 다섯 자리의 위치를 게임 HTML 의 lp-road-art 울타리에 적는다 (굽고 나면 꼭)
그림은 public/assets/offroad/road/<막>.webp. 다섯 자리(STOPS)를 옮기면 그 막을 다시 굽고 --pin 을 돌린다."""
import argparse
import base64
import hashlib
import io
import json
import random
import re
import runpy
from pathlib import Path

from PIL import Image

from page import GAME, PUBLIC, game

HERE = Path(__file__).parent
OUT = PUBLIC / 'assets/offroad/road'
ground = runpy.run_path(str(HERE / 'bake_ground.py'), run_name='ground')
X0, Y0, W, H = 190, 90, 1280, 660
# 자리 = 그림 안의 비율(가로, 세로). 소품 번호는 props.webp 의 칸 순서.
ROADS = {
    'dirt': dict(biome='canyon', stops=[(.10, .66), (.30, .37), (.50, .64), (.70, .35), (.90, .60)], fords=[34], props=[9, 9, 9, 3, 7, 4, 8, 5, 6]),
    'sand': dict(biome='desert', stops=[(.10, .38), (.30, .66), (.50, .38), (.70, .66), (.90, .38)], fords=[52], props=[10, 10, 11, 11, 12, 13]),
    'snow': dict(biome='snow', stops=[(.10, .62), (.30, .36), (.50, .60), (.70, .64), (.90, .36)], fords=[], props=[14, 14, 14, 14, 15, 16]),
    'rock': dict(biome='redrock', stops=[(.10, .37), (.30, .60), (.50, .36), (.70, .38), (.90, .64)], fords=[40], props=[17, 18, 19, 18, 11]),
}


def segment(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    return ((p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2) ** .5


def plant(im, scale, road, stops, kinds, seed):
    cells = json.loads(re.search(r'/\*lp-ground-props:start\*/(.*?)/\*lp-ground-props:end\*/', GAME.read_text('utf8'), re.S).group(1))['cells']
    sheet, rng, put = Image.open(PUBLIC / 'assets/offroad/ground/props.webp').convert('RGBA'), random.Random(seed), []
    for _ in range(9000):
        x, y, kind = rng.uniform(0, W), rng.uniform(24, H + 20), rng.choice(kinds)
        big = 1.45 * rng.uniform(.8, 1.15)
        room = cells[kind][4] * big * .5
        if min(segment((x, y), a, b) for a, b in zip(road, road[1:])) < 46 + room or any(abs(x - s[0]) < 86 + room and -92 < y - s[1] < 122 for s in stops):
            continue
        if any((x - q[1]) ** 2 + ((y - q[2]) * 1.5) ** 2 < (room + q[4] + 5) ** 2 for q in put):
            continue
        put.append((kind, x, y, big, room))
        if len(put) > 85:
            break
    for kind, x, y, big, _ in sorted(put, key=lambda q: q[2]):
        cx, cy, w, h, units, ax, ay = cells[kind]
        k = units * big * scale / w
        cell = sheet.crop((cx, cy, cx + w, cy + h)).resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
        im.alpha_composite(cell, (max(0, round(x * scale - ax * k)), max(0, round(y * scale - ay * k))))


def bake(name, out):
    d = ROADS[name]
    stops = [(X0 + x * W, Y0 + y * H) for x, y in d['stops']]
    pts = [[96, 1190], [96, stops[0][1]], *map(list, stops), [1560, stops[-1][1]], [1560, 1190]]
    course = dict(biome=d['biome'], pts=pts, fords=[[f, 62, 34, 0] for f in d['fords']], mud=[], sand=[], shale=[], banks=[], hills=[], ribs=[], ice=[], hw=30, radius=88, camber=.05, id='roadmap')
    with game('COURSES,buildCourse,TRACK_CACHE,bakeGround:o=>bakeGround(o),cancel:()=>{window.requestAnimationFrame=()=>0;}', ground['patch'], (HERE / 'ground.js').read_text('utf8')) as page:
        url = page.evaluate("""d=>{lab.cancel();lab.COURSES[0]=Object.assign({},lab.COURSES[0],d);lab.TRACK_CACHE.clear();window.GROUND_BAKE=o=>{window.groundShot=lab.bakeGround(o);};
          lab.buildCourse(0);return groundShot.toDataURL('image/png').split(',')[1];}""", course)
        assert not page.errors, page.errors
    im = Image.open(io.BytesIO(base64.b64decode(url))).convert('RGBA')
    # ground.js 의 GROUND_MAP: 코스 좌표 (0,0) 은 그림에서 (224,160) 만큼 안쪽, 한 칸이 1.25 픽셀
    s = 1.25
    im = im.crop(tuple(round(v * s) for v in (224 + X0, 160 + Y0, 224 + X0 + W, 160 + Y0 + H)))
    local = [(x - X0, y - Y0) for x, y in stops]
    road = [(-94, local[0][1]), *local, (1370, local[-1][1])]
    plant(im, s, road, local, d['props'], name)
    im = im.convert('RGB').resize((1240, round(1240 * H / W)), Image.LANCZOS)
    im.save(out / (name + '.webp'), 'WEBP', quality=74, method=6)
    print(name, im.size, (out / (name + '.webp')).stat().st_size // 1024, 'KB')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--out', default=str(OUT))
    ap.add_argument('--pin', action='store_true')
    a = ap.parse_args()
    if a.pin:
        art = {k: {'v': hashlib.sha1((OUT / (k + '.webp')).read_bytes()).hexdigest()[:8], 'at': d['stops']} for k, d in ROADS.items()}
        ground['fence']('road-art', art)
        return print('pinned', list(art))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    for name in [x for x in a.only.split(',') if x] or ROADS:
        bake(name, out)


if __name__ == '__main__':
    main()
