#!/usr/bin/env python3
"""Render the Gummy Chain share-card art from the game's own candy drawing code.

The game paints its gummies procedurally (candyPath / paintCandy in
public/games/gummy/index.html). This script copies those functions verbatim
into a throwaway page, draws a small pile of candies on a transparent canvas
with headless Edge, and crops the result to scripts/og-assets/gummy-candies.png.
gen-og-games.py then places that PNG on the share card, so the card always
matches what players see in the game. Re-run it whenever the candy art changes:

    python scripts/render-gummy-og-art.py
    python scripts/gen-og-games.py gummy
"""
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / "public" / "games" / "gummy" / "index.html"
OUT = ROOT / "scripts" / "og-assets" / "gummy-candies.png"
EDGE = Path(r"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
SIZE = 1000

# The game board stands behind the pile (same cream frame, dark teal well and grid as in play)
# with a falling pair near the top, so the card reads as "a gummy puzzle board", not just mascots.
# (center x, center y, cell, cols, rows, rotation)
BOARD = (600, 360, 62, 6, 9, 0.07)
FALLING = [(1, 2, 0, "n"), (2, 2, 1, "h")]   # (kind, column, row from top, expression)
# (kind, x, y, scale, rotation, expression) — kind 1 heart, 2 drop, 3 diamond, 4 star, 5 flower.
# Back row first so the front row overlaps it.
PILE = [
    (2, 560, 600, 2.45, 0.10, "h"),
    (1, 320, 585, 2.55, -0.12, "n"),
    (5, 770, 790, 2.25, 0.14, "n"),
    (4, 215, 800, 2.30, -0.16, "p"),
    (3, 470, 810, 2.45, 0.00, "n"),
]


def block(src, start):
    """Return the source from `start` up to the brace or bracket that closes it."""
    i = src.index(start)
    opener = src.index("{" if start.startswith("function") else "[", i)
    pairs = {"{": "}", "[": "]"}
    close, depth = pairs[src[opener]], 0
    for j in range(opener, len(src)):
        if src[j] == src[opener]:
            depth += 1
        elif src[j] == close:
            depth -= 1
            if depth == 0:
                return src[i:j + 1] + (";" if close == "]" else "")
    raise ValueError(start)


def main():
    src = GAME.read_text(encoding="utf-8")
    garb = re.search(r"\bGARB=(\d+)", src).group(1)
    code = "\n".join([
        f"const GARB={garb};",
        block(src, "const PAL=["),
        block(src, "function rrect("),
        block(src, "function candyPath("),
        block(src, "function paintCandy("),
    ])
    pile = ",".join(f"[{k},{x},{y},{s},{r},'{e}']" for k, x, y, s, r, e in PILE)
    falling = ",".join(f"[{k},{c},{r},'{e}']" for k, c, r, e in FALLING)
    bx, by, cell, cols, rows, brot = BOARD
    html = f"""<!doctype html><html><head><meta charset="utf-8">
<style>html,body{{margin:0;background:transparent;overflow:hidden}}canvas{{display:block}}</style></head>
<body><canvas id="c" width="{SIZE}" height="{SIZE}"></canvas><script>
{code}
const g=document.getElementById('c').getContext('2d');
/* board — colors copied from the game's cabinetSurface() frame */
(()=>{{
  const C={cell}, W=C*{cols}, H=C*{rows}, rim=C*.17, rad=C*.38;
  g.save();g.translate({bx},{by});g.rotate({brot});g.translate(-W/2,-H/2);
  g.save();g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=C*.8;g.shadowOffsetY=C*.2;
  rrect(g,-rim,-rim,W+2*rim,H+2*rim,rad+rim);g.fillStyle='#082e30';g.fill();g.restore();
  const en=g.createLinearGradient(0,0,0,H);en.addColorStop(0,'#fff3cd');en.addColorStop(.08,'#b0e4c8');en.addColorStop(.85,'#8ac9ac');en.addColorStop(1,'#e8ce9e');
  rrect(g,-rim,-rim,W+2*rim,H+2*rim,rad+rim);g.fillStyle=en;g.fill();
  const well=g.createLinearGradient(0,0,0,H);well.addColorStop(0,'#072e39');well.addColorStop(1,'#14434a');
  rrect(g,0,0,W,H,rad);g.fillStyle=well;g.fill();
  g.save();g.clip();g.strokeStyle='rgba(161,215,203,.18)';g.lineWidth=1.5;g.beginPath();
  for(let i=1;i<{cols};i++){{g.moveTo(i*C,0);g.lineTo(i*C,H);}}
  for(let i=1;i<{rows};i++){{g.moveTo(0,i*C);g.lineTo(W,i*C);}}
  g.stroke();
  for(const [k,c,r,e] of [{falling}]){{g.save();g.translate((c+.5)*C,(r+.6)*C);g.scale(C*.0095,C*.0095);paintCandy(g,k,e);g.restore();}}
  g.restore();g.restore();
}})();
for(const [k,x,y,s,r,e] of [{pile}]){{
  g.save();g.translate(x,y+s*46);g.scale(s*1.05,s*.32);
  const sh=g.createRadialGradient(0,0,4,0,0,46);sh.addColorStop(0,'rgba(0,0,0,.32)');sh.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=sh;g.beginPath();g.arc(0,0,46,0,Math.PI*2);g.fill();g.restore();
  g.save();g.translate(x,y);g.rotate(r);g.scale(s,s);paintCandy(g,k,e);g.restore();
}}
</script></body></html>"""
    work = Path(tempfile.mkdtemp(prefix="gm_ogart_"))
    try:
        page, shot = work / "art.html", work / "art.png"
        page.write_text(html, encoding="utf-8")
        subprocess.run([
            str(EDGE), "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
            f"--user-data-dir={work / 'profile'}", "--default-background-color=00000000",
            f"--window-size={SIZE},{SIZE}", f"--screenshot={shot}", page.as_uri(),
        ], check=True, capture_output=True, timeout=120)
        art = Image.open(shot).convert("RGBA")
        bbox = art.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
        if not bbox:
            raise SystemExit("render came back empty")
        if bbox[0] == 0 or bbox[1] == 0 or bbox[2] == SIZE or bbox[3] == SIZE:
            raise SystemExit(f"candy pile touches the canvas edge {bbox}; move it inward")
        OUT.parent.mkdir(parents=True, exist_ok=True)
        art.crop(bbox).save(OUT, optimize=True)
        print(f"wrote {OUT.relative_to(ROOT)} {art.crop(bbox).size}")
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
