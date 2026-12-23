"""땅 그림 굽기 — 코스마다 '선명한 한낮' 땅 한 장(webp)을 코스 좌표로 굽는다. 게임은 이 그림을 지금 화면에 맞게 펴기만 한다.
  python scripts/offroad_art/bake_ground.py [--only switchback,sahara] [--out 폴더] [--quality 80]
  python scripts/offroad_art/bake_ground.py --props   길가 소품 한 장과 코스마다 놓을 자리
  python scripts/offroad_art/bake_ground.py --pin     파일 지문을 게임 HTML 의 lp-ground-art 울타리에 적는다 (굽고 나면 꼭)
코스 모양·난간 높이·물/진흙 자리(COURSES)를 바꿨으면 그 코스를 다시 굽는다 — 안 그러면 그림과 실제 바닥이 어긋난다."""
import argparse
import base64
import hashlib
import io
import json
import re
from pathlib import Path

from PIL import Image

from page import GAME, PUBLIC, game

HERE = Path(__file__).parent
OUT = PUBLIC / 'assets/offroad/ground'
HOOK = "  /* 4. Extract crisp uniform 3D Guardrail Walls"


def patch(src):
    assert src.count(HOOK) == 1
    return src.replace(HOOK, "  if(window.GROUND_BAKE){const f=window.GROUND_BAKE;window.GROUND_BAKE=null;f({def,sp,hw,N,totalLen,sampleH,distGrid,closest,GW,GH,occlusion,waterPools,muds,sandZones,gravelZones,iceZones,washboards});}\n" + HOOK)


def fence(name, value):
    src = GAME.read_bytes().decode('utf8')
    mark = '/*lp-%s:%s*/'
    new, n = re.subn(re.escape(mark % (name, 'start')) + '.*?' + re.escape(mark % (name, 'end')), lambda _: mark % (name, 'start') + json.dumps(value, separators=(',', ':')) + mark % (name, 'end'), src, flags=re.S)
    assert n == 1, (name, n)
    GAME.write_bytes(new.encode('utf8'))


def props():
    """길가 소품 한 장(props.webp)을 찍고, 코스마다 놓을 자리를 게임의 lp-ground-props 울타리에 적는다."""
    code = (HERE / 'ground.js').read_text('utf8') + (HERE / 'props.js').read_text('utf8')
    with game('COURSES,buildCourse,TRACK_CACHE,propSheet:()=>propSheet(),plantCourse:(...a)=>plantCourse(...a),cancel:()=>{window.requestAnimationFrame=()=>0;}', patch, code) as page:
        sheet = page.evaluate('()=>{lab.cancel();window.GFXV=VARIANTS.noon(lab.GFX);return lab.propSheet();}')
        im = Image.open(io.BytesIO(base64.b64decode(sheet['url']))).crop((0, 0, 512, sheet['height']))
        OUT.mkdir(parents=True, exist_ok=True)
        im.save(OUT / 'props.webp', 'WEBP', quality=86, method=6, alpha_quality=80)
        at = page.evaluate("()=>{const out={};lab.COURSES.forEach((c,i)=>{lab.TRACK_CACHE.clear();window.GROUND_BAKE=o=>{window.kept=o;};const tr=lab.buildCourse(i);out[c.id]=lab.plantCourse(window.kept,tr.tower,tr.flags);});return out;}")
        assert not page.errors, page.errors
    fence('ground-props', {'cells': sheet['cells'], 'at': at})
    print('props', im.size, (OUT / 'props.webp').stat().st_size // 1024, 'KB;', {k: len(v) // 4 for k, v in at.items()})


def pin():
    ids = re.findall(r'^    id:"([\w-]+)",$', GAME.read_text('utf8'), re.M)
    art = {i: hashlib.sha1((OUT / (i + '.webp')).read_bytes()).hexdigest()[:8] for i in ids}
    art['props'] = hashlib.sha1((OUT / 'props.webp').read_bytes()).hexdigest()[:8]
    fence('ground-art', art)
    print('pinned', len(ids), 'courses,', sum((OUT / (i + '.webp')).stat().st_size for i in ids) // 1024, 'KB in all')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--out', default=str(OUT))
    ap.add_argument('--quality', type=int, default=80)
    ap.add_argument('--props', action='store_true')
    ap.add_argument('--pin', action='store_true')
    a = ap.parse_args()
    if a.props:
        return props()
    if a.pin:
        return pin()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    with game('COURSES,buildCourse,TRACK_CACHE,bakeGround:o=>bakeGround(o),cancel:()=>{window.requestAnimationFrame=()=>0;}', patch, (HERE / 'ground.js').read_text('utf8')) as page:
        ids = page.evaluate('()=>{lab.cancel();return lab.COURSES.map(c=>c.id);}')
        for i, name in enumerate(ids):
            if a.only and name not in a.only.split(','):
                continue
            url = page.evaluate("i=>{lab.TRACK_CACHE.clear();window.GROUND_BAKE=o=>{window.groundShot=lab.bakeGround(o);};lab.buildCourse(i);return groundShot.toDataURL('image/png').split(',')[1];}", i)
            im = Image.open(io.BytesIO(base64.b64decode(url))).convert('RGB')
            im.save(out / (name + '.webp'), 'WEBP', quality=a.quality, method=6)
            print(name, im.size, (out / (name + '.webp')).stat().st_size // 1024, 'KB', flush=True)
        assert not page.errors, page.errors


if __name__ == '__main__':
    main()
