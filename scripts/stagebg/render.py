"""테트로미노 스테이지 배경 — 어느 장면이든 이 한 줄로 다시 굽는다.

    python scripts/stagebg/render.py s001 s037 ...

장면 id → 계열은 bible.json 이 정한다. 계열 폴더에서
  ① sc_<id>.py 가 있으면 그 모듈의 render(sid) 를 부르고 (21번 이후 장면은 장면마다 파일 하나)
  ② 없으면 그 계열의 render.py 에 넘긴다 (처음 20장을 만든 진입점)
구운 뒤 post.py 의 POST 표에 있는 장면은 아래쪽 얼룩을 가라앉힌다(장면 스크립트를 직접 돌리면 이 손질이 빠진다).
결과는 scripts/stagebg/out/<id>.png (600x1200). 그 뒤 build.py check / encode / manifest.
"""
import importlib
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import post  # noqa: E402  마무리 손질 표


def family_of():
    stages = json.load(open(os.path.join(HERE, 'bible.json'), encoding='utf-8'))['stages']
    return {s['id']: s['family'] for s in stages}


def main(ids):
    fam = family_of()
    bad = 0
    for sid in ids:
        if sid not in fam:
            print('모르는 장면', sid)
            bad += 1
            continue
        d = os.path.join(HERE, fam[sid])
        if os.path.exists(os.path.join(d, 'sc_%s.py' % sid)):
            if d not in sys.path:
                sys.path.insert(0, d)
            for k in [k for k in sys.modules if k.startswith('sc_')]:
                del sys.modules[k]
            importlib.import_module('sc_%s' % sid).render(sid)
        else:
            bad += subprocess.call([sys.executable, os.path.join(d, 'render.py'), sid]) != 0
        if not os.path.exists(os.path.join(HERE, 'out', sid + '.png')):
            print('마스터가 안 생겼다', sid)
            bad += 1
        elif post.apply(sid):
            print('  아래쪽 얼룩 손질(post.py)', sid)
    return 1 if bad else 0


if __name__ == '__main__':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    sys.exit(main(sys.argv[1:]))
