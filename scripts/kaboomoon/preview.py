#!/usr/bin/env python
"""Kaboomoon 시험판 — 지금 페이지를 파일 하나로 묶는다(혼자 하기만, 소리 포함). 사이트에 올리기 전에 폰으로 해 보는 용도.

    python scripts/kaboomoon/build.py && python scripts/kaboomoon/preview.py <나갈 파일.html>

방(친구와 같이)은 사이트의 공용 방 코드와 서버가 있어야 해서 단추를 감춘다. 사이트 공용 스크립트·통계는 넣지 않는다.
"""
import base64
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / 'public' / 'games' / 'kaboomoon' / 'index.html'
SND = ROOT / 'public' / 'assets' / 'kaboomoon' / 'snd'


def cut(s, a, b):
    i = s.index(a) + len(a)
    return s[i:s.index(b, i)]


def main():
    s = PAGE.read_bytes().decode('utf-8').replace('\r\n', '\n')
    css, js = cut(s, '/*kbm:css:start*/', '/*kbm:css:end*/'), cut(s, '<!--kbm:js:start-->', '<!--kbm:js:end-->')
    body = re.sub(r'<nav class="lp-game-entry-nav".*?</nav>', '', cut(s, '<!--kbm:body:start-->', '<!--kbm:body:end-->'), flags=re.S)
    want = json.loads(re.search(r'window\.KBA=(\{.*?\});', js, re.S).group(1))['json']['snd']
    data = {k: base64.b64encode((SND / (k + '.mp3')).read_bytes()).decode() for k in want}
    fonts = re.search(r'<link href="https://fonts\.googleapis\.com[^>]+>', s).group(0)
    head = f'''<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<title>카붐문 네온 한 판</title>
<meta name="claude:search" content="혼자 로봇과 겨루는 네온 포격 게임. 작은 달 위에서 화면을 당겼다 놓아 포탄을 쏘고, 톡 쳐서 피한다. 100초 동안 달이 두 번 깨지고 그때마다 카드를 고른다. 세로 폰에 맞춘 어두운 네온 화면.">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#05060a">
{fonts}
<style>{css}
#bRoom,#bCall{{display:none!important}}</style></head><body>
{body}
<script>
/* 소리를 이 파일 안에서 꺼내 준다 */
(()=>{{const D={json.dumps(data)},f=window.fetch;window.fetch=(u,o)=>{{const m=/snd\\/(\\w+)\\.mp3/.exec(String(u));if(!m||!D[m[1]])return f(u,o);const b=atob(D[m[1]]),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return Promise.resolve(new Response(a.buffer))}};
document.addEventListener('visibilitychange',()=>{{if(document.hidden&&window.KBU)KBU.pause(true)}})}})();
</script>
{js}
</body></html>
'''
    out = Path(sys.argv[1])
    out.write_bytes(head.encode('utf-8'))
    print(f'{out} {len(head.encode()) // 1024}KB · 소리 {len(data)}개')


main()
