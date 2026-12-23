# -*- coding: utf-8 -*-
"""팀 뽑기 가챠 그림 묶기 — scripts/og-assets/team_gacha/*.png(Blender 원본) → public/assets/team/*.webp

  python scripts/build_team_gacha.py            그림 변환 + 게임 HTML 의 /*tg:meta*/ 울타리(좌표·지문) 갱신
  python scripts/build_team_gacha.py --check    울타리의 지문이 지금 그림과 같은지만 본다

원본은 scripts/blender/team_gacha.py 가 굽는다(PNG 는 저장소에 넣지 않는다 — 언제든 다시 구울 수 있다).
주소 뒤 ?v= 는 그림 내용의 지문이다. 빌드 스탬프를 붙이지 말 것(배포마다 그림을 전부 다시 받게 된다).
"""
import hashlib
import json
import os
import re
import time
import sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "scripts", "og-assets", "team_gacha")
DST = os.path.join(ROOT, "public", "assets", "team")
HTML = os.path.join(ROOT, "public", "games", "team", "index.html")
CROP = ('lid', 'stir')      # 기계 전체 크기로 구운 층 중 그림이 있는 곳만 잘라 쓴다 → 울타리의 lidBox·stirBox
Q = dict(body=88, front=84, lid=90, knob=90, stir=88, leg=84, dial=84, flap=80, caps=82, hero=88, scroll=86, bg=78)
FENCE = re.compile(r"/\*tg:meta:start\*/.*?/\*tg:meta:end\*/", re.S)


def digest(p):
    return hashlib.sha1(open(p, "rb").read()).hexdigest()[:8]


def write(p, t):
    """옆에 다 쓴 뒤 바꿔 끼운다 — 로컬 서버가 읽는 중이면 윈도우가 잠깐 거절한다."""
    with open(p + ".tmp", "w", encoding="utf8", newline="\n") as f:
        f.write(t)
    for i in range(20):
        try:
            return os.replace(p + ".tmp", p)
        except OSError:
            time.sleep(.15)
    raise SystemExit("쓰지 못했다: " + p)


def main():
    os.makedirs(DST, exist_ok=True)
    check = "--check" in sys.argv
    box = {}
    if not check:
        for n, q in Q.items():
            im = Image.open(os.path.join(SRC, n + ".png"))
            im = im.convert("RGB" if n == "bg" else "RGBA")
            if n in CROP:
                b = im.getchannel("A").getbbox()
                b = (max(0, b[0] - 2), max(0, b[1] - 2), min(im.width, b[2] + 2), min(im.height, b[3] + 2))
                box[n + "Box"] = [b[0], b[1], b[2] - b[0], b[3] - b[1]]
                im = im.crop(b)
            out = os.path.join(DST, n + ".webp")
            im.save(out, "WEBP", quality=q, alpha_quality=90, method=6)
            print("%-7s %4dx%-4d %6.1f KB" % (n, im.width, im.height, os.path.getsize(out) / 1024))
    v = {n: digest(os.path.join(DST, n + ".webp")) for n in Q}
    html = open(HTML, encoding="utf8").read()
    cur = FENCE.search(html)
    if not cur:
        sys.exit("게임 HTML 에 /*tg:meta*/ 울타리가 없다")
    if check:
        have = json.loads(cur.group(0).split("const TG=", 1)[1].rsplit(";", 1)[0])
        bad = [n for n in v if have["v"].get(n) != v[n]]
        sys.exit("그림과 울타리의 지문이 다르다: " + ", ".join(bad) if bad else 0)
    m = json.load(open(os.path.join(SRC, "meta.json"), encoding="utf8"))
    m.update(box)
    m["v"] = v
    new = "/*tg:meta:start*/const TG=" + json.dumps(m, separators=(",", ":")) + ";/*tg:meta:end*/"
    if new != cur.group(0):
        write(HTML, html.replace(cur.group(0), new))
    # 배경 주소는 CSS 에도 있다
    html = open(HTML, encoding="utf8").read()
    h2 = re.sub(r"/assets/team/(\w+)\.webp\?v=\w+", lambda k: "/assets/team/%s.webp?v=%s" % (k.group(1), v[k.group(1)]), html)
    if h2 != html:
        write(HTML, h2)
    print("total %.1f KB" % (sum(os.path.getsize(os.path.join(DST, n + ".webp")) for n in Q) / 1024))


if __name__ == "__main__":
    main()
