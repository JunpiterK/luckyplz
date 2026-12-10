"""테트로미노 스테이지 배경 — 마스터 마무리 손질. render.py 가 장면을 구운 직후 부른다.

블록이 쌓이는 아래쪽은 '어둡고 잔잔하게'가 규칙인데, 몇몇 장면은 아래 절반에 얼룩무늬(위장 무늬처럼 보이는
먼지 구름)가 깔려 있다. 장면 스크립트를 하나하나 고치는 대신 여기서 같은 방법으로 가라앉힌다:
별(작은 점)은 그대로 두고, 그 뒤의 큰 얼룩만 넓게 흐려 어둡게 한다.

    POST 표에 있는 장면만 손댄다. 표에 없는 장면은 그대로다.
    python scripts/stagebg/post.py s091 [...]      # 이미 구운 마스터에 다시 적용(주의: 두 번 적용하면 더 어두워진다)
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')

# y0~y1: 손질이 시작돼 다 걸리는 높이(0=맨 위), dim: 다 걸린 곳의 배경 밝기 배율, blur: 얼룩을 푸는 반경(px)
POST = {
    's077': dict(y0=0.50, y1=0.66, dim=0.50, blur=46),
    's082': dict(y0=0.46, y1=0.62, dim=0.55, blur=46),
    's091': dict(y0=0.40, y1=0.58, dim=0.60, blur=46),
    's096': dict(y0=0.46, y1=0.62, dim=0.60, blur=46),
    's099': dict(y0=0.44, y1=0.60, dim=0.55, blur=46),
}


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def calm_lower(im, y0, y1, dim, blur, star_keep=0.85):
    """im: (H, W, 3) float 0..1 (encoded). returns the same shape."""
    h = im.shape[0]
    t = smoothstep(y0, y1, (np.arange(h, dtype=np.float32) + 0.5) / h)[:, None, None]
    bg = ndi.gaussian_filter(ndi.grey_opening(im, size=(5, 5, 1)), (2, 2, 0))          # the picture without its stars
    flat = ndi.gaussian_filter(bg, (blur, blur, 0))
    new_bg = bg * (1 - t) + flat * dim * t
    return np.clip(new_bg + (im - bg) * (1 - (1 - star_keep) * t), 0, 1)


def apply(sid, src=None, dst=None):
    """손질 대상이면 out/<sid>.png 를 고쳐 쓰고 True."""
    if sid not in POST:
        return False
    src = src or os.path.join(OUT, sid + '.png')
    im = np.asarray(Image.open(src).convert('RGB'), np.float32) / 255.0
    out = calm_lower(im, **POST[sid])
    rng = np.random.default_rng(int(sid[1:]))
    arr = (out * 255 + rng.random(out.shape[:2] + (1,)).astype(np.float32)).clip(0, 255).astype(np.uint8)   # dither
    Image.fromarray(arr).save(dst or src, optimize=True)
    return True


if __name__ == '__main__':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    for s in sys.argv[1:]:
        print(s, '손질함' if apply(s) else '표에 없음')
