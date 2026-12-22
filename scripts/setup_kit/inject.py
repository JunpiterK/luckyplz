# -*- coding: utf-8 -*-
"""공용 설정 화면 CSS 를 각 게임 <head> 에 넣는다(멱등).

  python scripts/setup_kit/inject.py            GAMES 전부
  python scripts/setup_kit/inject.py --check    페이지가 원천(setup.css)과 같은지만

CSS 를 밖에 두면 첫 화면이 옛 모양으로 번쩍이고 캐시가 어긋난다 → 울타리로 넣는다. 울타리 안을 손으로 고치지 말 것.
동작(이름 칩)은 public/js/lpSetup.js 한 파일이고 게임이 <script> 로 부른다."""
import os
import re
import sys
import time

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
GAMES = ["team", "roulette", "ladder", "car-racing", "glory-racing", "dice", "lots", "balloon", "bingo", "lotto", "omok", "reversi", "janggi"]
FENCE = re.compile(r"<!--lp-setup-css:start-->.*?<!--lp-setup-css:end-->\r?\n?", re.S)


def write(p, t):
    """옆에 다 쓴 뒤 바꿔 끼운다 — 로컬 서버가 읽는 중이면 윈도우가 잠깐 거절하므로 다시 시도한다."""
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf8", newline="") as f:
        f.write(t)
    for i in range(20):
        try:
            os.replace(tmp, p)
            return
        except OSError:
            time.sleep(.15)
    os.remove(tmp)
    raise SystemExit("쓰지 못했다(다른 프로그램이 잡고 있다): " + p)


def main():
    css = open(os.path.join(ROOT, "scripts", "setup_kit", "setup.css"), encoding="utf8").read().strip()
    css = re.sub(r"\n\s*", "\n", css)
    block = "<!--lp-setup-css:start--><style id=\"lpSetupCss\">" + css + "</style><!--lp-setup-css:end-->\n"
    bad = []
    for g in GAMES:
        p = os.path.join(ROOT, "public", "games", g, "index.html")
        s = open(p, encoding="utf8", newline="").read()
        nl = "\r\n" if "\r\n" in s[:2000] else "\n"
        b = block.replace("\n", nl)
        if FENCE.search(s):
            t = FENCE.sub(lambda m: b, s, count=1)
        else:   # 게임 자신의 <style> 보다 앞 — 게임이 덮어쓸 수 있게
            i = s.index("<style>") if "<style>" in s else s.index("</head>")
            t = s[:i] + b + s[i:]
        if t != s:
            if "--check" in sys.argv:
                bad.append(g)
            else:
                write(p, t)
                print("updated", g)
    if bad:
        sys.exit("설정 화면 CSS 가 원천과 다르다: " + ", ".join(bad))


if __name__ == "__main__":
    main()
