#!/usr/bin/env python
"""Kaboomoon — 원천(scripts/kaboomoon/game)을 페이지와 소리 폴더에 넣는다. 본판은 그림 파일이 없다(전부 코드로 그린다).
시험판(?lab=1)만 구운 대포 그림 두 장(game/assets/lab)을 쓴다.

    python scripts/kaboomoon/build.py            # 페이지 + public/assets/kaboomoon/ 다시 만들기
    python scripts/kaboomoon/build.py --check    # 페이지가 원천과 같은지만 본다(다르면 종료 1)

펜스 (public/games/kaboomoon/index.html 안, 손으로 고치지 말 것):
    /*kbm:css:start*/ … /*kbm:css:end*/     src/ui.css
    <!--kbm:body:start--> … <!--kbm:body:end-->     src/body.html + 첫 화면 이동 단추
    <!--kbm:js:start--> … <!--kbm:js:end-->     소리 표(window.KBA) + src/NN-*.js + 계급(lprank·lprankup), 파일마다 <script> 하나
펜스 밖(머리말·SEO·빌드 스탬프)은 건드리지 않는다. 멱등.
소리·그림 주소 뒤의 ?v= 는 파일 내용의 지문이다. 빌드 스탬프를 붙이지 말 것(배포마다 전부 다시 받게 된다).
"""
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / 'scripts' / 'kaboomoon'
G, SC = HERE / 'game', HERE / 'scene' / 'assets'
PAGE = ROOT / 'public' / 'games' / 'kaboomoon' / 'index.html'
OUT = ROOT / 'public' / 'assets' / 'kaboomoon'
ENTRY = ('<nav class="lp-game-entry-nav lp-entry-fixed" aria-label="게임 이동"><a href="/" data-lp-site-home>← 전체 홈</a>'
         '<a href="/#gamesGrid" data-lp-game-list aria-label="모든 게임" title="모든 게임"><span aria-hidden="true">▦</span>'
         '<span data-lp-list-label>모든 게임</span></a></nav>')
CHECK = '--check' in sys.argv


def read(p):
    return p.read_bytes().decode('utf-8').replace('\r\n', '\n')


def js(p):
    return json.loads(read(p))


def assets():
    files, tab = {}, {}
    snd = js(SC / 'snd' / 'snd.json')
    snd.update(js(G / 'assets' / 'snd' / 'snd.json'))
    for k in ('swing', 'fly', 'count', 'bgm', 'bgm2', 'squeak1', 'squeak2', 'squeak3', 'whistle', 'crumbs', 'fanfare', 'boing', 'spring', 'shield', 'crown', 'item'):
        snd.pop(k, None)
    tab['snd'] = snd
    for k in snd:
        f = G / 'assets' / 'snd' / (k + '.mp3')
        files['snd/' + k + '.mp3'] = (f if f.exists() else SC / 'snd' / (k + '.mp3')).read_bytes()
    lab = G / 'assets' / 'lab'      # 시험판(?lab=1)의 구운 대포 그림 두 장과 그 자리 표. 굽는 법은 scripts/kaboomoon/lab/README.md
    if (lab / 'cannon.json').exists():
        tab['lab'] = js(lab / 'cannon.json')
        for k in ('cannonA.webp', 'cannonN.webp'):
            files['lab/' + k] = (lab / k).read_bytes()
    ver = {n: hashlib.sha1(b).hexdigest()[:7] for n, b in files.items()}
    return files, 'window.KBA=' + json.dumps({'base': '/assets/kaboomoon/', 'v': ver, 'json': tab}, separators=(',', ':'), ensure_ascii=False) + ';'


def put(html, a, b, body):
    i, j = html.find(a), html.find(b)
    if i < 0 or j < i:
        raise SystemExit(f'펜스 {a} … {b} 를 찾지 못했다')
    return html[:i + len(a)] + '\n' + body + '\n' + html[j:]


def main():
    raw = PAGE.read_bytes().decode('utf-8')
    nl = '\r\n' if '\r\n' in raw else '\n'
    files, table = assets()
    src = [('KBA', table), ('00-text', read(G / 'src' / '00-text.js')), ('lprank', read(G / 'src' / 'lprank.js')), ('lprankup', read(G / 'src' / 'lprankup.js'))]
    src += [(p.stem, read(p)) for p in sorted((G / 'src').glob('[1-9]*.js'))]
    stamp = re.search(r'/js/siteFooter\.js\?v=(\d+)', raw)          # 방 코드 주소의 ?v= 는 페이지에 박힌 빌드 스탬프를 따른다
    src = [(n, s.replace('/js/lpRoomsTurn.js?v=1', '/js/lpRoomsTurn.js?v=' + (stamp.group(1) if stamp else '1'))) for n, s in src]
    for n, s in src:
        if re.search(r'</script|<!--', s, re.I):
            raise SystemExit(f'{n}: "</script" 또는 "<!--" 가 들어 있다')
    new = re.sub(r'<body[^>]*>', '<body>', raw.replace('\r\n', '\n'), count=1)
    new = put(new, '/*kbm:css:start*/', '/*kbm:css:end*/', read(G / 'src' / 'ui.css').strip())
    new = put(new, '<!--kbm:body:start-->', '<!--kbm:body:end-->', ENTRY + '\n' + read(G / 'src' / 'body.html').strip())
    new = put(new, '<!--kbm:js:start-->', '<!--kbm:js:end-->', '\n'.join(f'<script>/* ── {n} ── */\n{s.strip()}\n</script>' for n, s in src))
    new = new.replace('\n', nl)
    stale = [n for n, b in files.items() if not (OUT / n).exists() or (OUT / n).read_bytes() != b]
    if CHECK:
        print('같음' if new == raw and not stale else f'다름: 페이지 {"같음" if new == raw else "다름"} · 소리·그림 {len(stale)}개')
        return 0 if new == raw and not stale else 1
    for n in stale:
        (OUT / n).parent.mkdir(parents=True, exist_ok=True)
        (OUT / n).write_bytes(files[n])
    if new != raw:
        tmp = PAGE.with_name(f'.build-{os.getpid()}.tmp')
        tmp.write_bytes(new.encode('utf-8'))
        for _ in range(40):
            try:
                os.replace(tmp, PAGE)
                break
            except PermissionError:
                time.sleep(0.1)
        else:
            tmp.unlink()
            raise SystemExit('페이지가 다른 프로그램에 잡혀 있다')
    extra = [p.relative_to(OUT).as_posix() for p in OUT.rglob('*') if p.is_file() and p.relative_to(OUT).as_posix() not in files]
    print(f'페이지 {len(new) // 1024}KB · 소리·그림 {len(files)}개 {sum(map(len, files.values())) // 1024}KB (바뀐 것 {len(stale)})' + (f' · 안 쓰는 파일 {extra}' if extra else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
