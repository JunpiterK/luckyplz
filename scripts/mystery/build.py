#!/usr/bin/env python
"""그룹 미스터리 — 원천(scripts/mystery/src)과 사건 데이터(scripts/mystery/case01)를 페이지 펜스에 넣는다.

    python scripts/mystery/build.py            # 페이지 다시 만들기
    python scripts/mystery/build.py --check    # 페이지가 원천과 같은지만 본다(다르면 종료 1)

펜스 (페이지 안, 손으로 고치지 말 것):
    /*mys:css:start*/  …  /*mys:css:end*/          <style> 안. src/*.css 를 이름순으로
    <!--mys:data:start-->  …  <!--mys:data:end-->   사건 데이터를 <script type="application/json" id="mys-…"> 로
    <!--mys:js:start-->  …  <!--mys:js:end-->       src/*.js 를 이름순으로, 파일마다 <script> 하나
펜스 밖(머리말·SEO·소개 글·빌드 스탬프)은 건드리지 않는다. 멱등.
문자열은 strings_<lang>.json + strings.<영역>.<lang>.json 을 병합하고, 같은 키가 둘 이상이면 실패한다.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'scripts' / 'mystery' / 'src'
CASE = ROOT / 'scripts' / 'mystery' / 'case01'
PAGE = ROOT / 'public' / 'games' / 'mystery' / 'index.html'
LANGS = ('ko', 'en')


def read(path):
    return path.read_bytes().decode('utf-8').replace('\r\n', '\n')


def sources(ext):
    out = []
    for f in sorted(SRC.glob('*' + ext)):
        text = read(f).strip('\n')
        if ext == '.js' and re.search(r'</script', text, re.I):
            raise SystemExit(f'{f.name}: "</script" 문자열이 들어 있다 — 페이지 스크립트가 거기서 끊긴다')
        if ext == '.css' and re.search(r'</style', text, re.I):
            raise SystemExit(f'{f.name}: "</style" 문자열이 들어 있다')
        out.append((f.name, text))
    return out


def css_bundle():
    return '\n\n'.join(f'/* ── {n} ── */\n{t}' for n, t in sources('.css'))


def js_bundle():
    # 원천 한 장 = <script> 한 개. 한 장에 문법 오류가 나도 나머지 모듈은 돈다.
    return '\n'.join(f'<script>/* ── {n} ── */\n{t}\n</script>' for n, t in sources('.js'))


def load_json(path):
    try:
        return json.loads(read(path))
    except json.JSONDecodeError as e:
        raise SystemExit(f'{path.name}: JSON 오류 — {e}')


def merged_strings(lang):
    """strings_<lang>.json 이 바탕, strings.<영역>.<lang>.json 이 영역별. 키 충돌은 실패."""
    out, owner = {}, {}
    files = [CASE / f'strings_{lang}.json'] + sorted(CASE.glob(f'strings.*.{lang}.json'))
    for f in files:
        if not f.exists():
            raise SystemExit(f'없음: {f.relative_to(ROOT)}')
        for k, v in load_json(f).items():
            if k in out:
                raise SystemExit(f'문자열 키 충돌 [{lang}] "{k}": {owner[k]} 와 {f.name}')
            out[k], owner[k] = v, f.name
    return out


def data_files():
    d = {
        'case': load_json(CASE / 'case.json'),
        'geom': load_json(CASE / 'geom.json'),
        'plan': load_json(CASE / 'assets.plan.json'),
        'assets': load_json(CASE / 'assets.json'),
    }
    for lang in LANGS:
        d['strings-' + lang] = merged_strings(lang)
    return d


def data_bundle():
    parts = []
    for name, obj in data_files().items():
        body = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
        if re.search(r'</script|<!--', body, re.I):
            raise SystemExit(f'{name}: JSON 안에 "</script" 또는 "<!--" 가 있다')
        parts.append(f'<script type="application/json" id="mys-{name}">{body}</script>')
    return '\n'.join(parts)


def put(html, a, b, body):
    i, j = html.find(a), html.find(b)
    if i < 0 or j < 0 or j < i:
        raise SystemExit(f'펜스 {a} … {b} 를 찾지 못했다')
    return html[:i + len(a)] + '\n' + body + '\n' + html[j:]


def main():
    check = '--check' in sys.argv
    if not PAGE.exists():
        raise SystemExit(f'페이지가 없다: {PAGE.relative_to(ROOT)}')
    raw = PAGE.read_bytes().decode('utf-8')
    nl = '\r\n' if '\r\n' in raw else '\n'
    html = raw.replace('\r\n', '\n')
    new = put(html, '/*mys:css:start*/', '/*mys:css:end*/', css_bundle())
    new = put(new, '<!--mys:data:start-->', '<!--mys:data:end-->', data_bundle())
    new = put(new, '<!--mys:js:start-->', '<!--mys:js:end-->', js_bundle())
    rel = PAGE.relative_to(ROOT)
    if new == html:
        print(f'같음: {rel}')
        return 0
    if check:
        print(f'다름: {rel} — python scripts/mystery/build.py')
        return 1
    PAGE.write_bytes(new.replace('\n', nl).encode('utf-8'))
    n_js, n_css = len(sources('.js')), len(sources('.css'))
    print(f'썼다: {rel} (js {n_js}장 · css {n_css}장 · 데이터 {len(data_files())}개, {len(new) // 1024}KB)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
