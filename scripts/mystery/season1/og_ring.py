# -*- coding: utf-8 -*-
"""「한 획 도둑」 링크 쪽 여섯 장: public/games/mystery/<c|a|d>/[en/]index.html + og/games/mystery-<kind>-<lang>.jpg

  c = 훔친 사건 · a = 답장 · d = 오늘의 어둠 도전장. 메신저가 미리보기를 읽는 곳이고, 사람이 열면 곧장 게임(/games/mystery/?…)으로 넘긴다.
  주소를 나눈 까닭: 미리보기 그림·글은 주소마다 하나라, 한 주소로는 '훔쳤다'와 '잡았다'를 다르게 보일 수 없다.
  순서: og_ring.steps.mjs(진짜 게임 화면으로 png) → 이 파일. 글은 og_ring.json 한 곳에만 있다.
  · canonical·og:url 을 넣지 말 것 — 미리보기 로봇이 그 주소로 옮겨 가 사건 코드(?c=)를 잃는다. 검색에는 noindex 로 안 나온다.
"""
import hashlib, html, io, json, os
from PIL import Image

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
SRC = os.environ.get('OG_SRC', 'C:/code/python/luckyplz_art/mystery_s1/og')
TEXT = json.load(io.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'og_ring.json'), encoding='utf-8'))

PAGE = '''<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="UTF-8">
<script>location.replace('/games/mystery/'+location.search+(location.search?'&':'?')+'utm_source=thief&utm_campaign={kind}'+location.hash)</script>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | {brand}</title>
<meta name="robots" content="noindex">
<meta name="description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Lucky Please">
<meta property="og:locale" content="{loc}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="{img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{img}">
<style>body{{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0c1c;color:#f3e9d2;font:18px/1.5 sans-serif}}a{{color:#f2b441}}</style>
</head>
<body><p><a href="/games/mystery/">{go}</a></p></body>
</html>
'''


def main():
    for kind, by in TEXT.items():
        for lang, t in by.items():
            im = Image.open(os.path.join(SRC, '%s-%s.png' % (kind, lang))).convert('RGB')
            assert im.size == (1200, 630), im.size
            rel = 'og/games/mystery-%s-%s.jpg' % (kind, lang)
            out = os.path.join(ROOT, 'public', rel)
            im.save(out, quality=84, optimize=True, progressive=True)
            v = hashlib.sha1(open(out, 'rb').read()).hexdigest()[:6]
            d = os.path.join(ROOT, 'public', 'games', 'mystery', kind, *([] if lang == 'ko' else [lang]))
            os.makedirs(d, exist_ok=True)
            e = lambda s: html.escape(s, quote=True)
            page = PAGE.format(lang=lang, kind=kind, title=e(t['title']), desc=e(t['desc']), brand='한 획 도둑' if lang == 'ko' else 'One-Line Thief',
                               loc='ko_KR' if lang == 'ko' else 'en_US', img='https://luckyplz.com/%s?v=%s' % (rel, v), go='사건 열기' if lang == 'ko' else 'Open the case')
            p = os.path.join(d, 'index.html')
            old = io.open(p, encoding='utf-8').read() if os.path.exists(p) else ''
            io.open(p, 'w', encoding='utf-8', newline='\n').write(page)
            print(os.path.relpath(p, ROOT), os.path.getsize(out) // 1024, 'KB', '(바뀜)' if old != page else '')


if __name__ == '__main__':
    main()
