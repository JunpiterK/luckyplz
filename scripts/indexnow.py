#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""indexnow.py — 바뀐 페이지를 Bing·Naver·Yandex 등에 바로 알린다 (IndexNow).

왜 (2026-12-03 유입 진단, docs/growth/TRAFFIC_AUDIT_2026-12-03.md):
  사람 방문의 28%가 ChatGPT 추천이었고, ChatGPT 검색은 Bing 색인을 크게 쓴다.
  Naver 검색도 IndexNow 참여사다. 구글은 IndexNow 를 쓰지 않는다(구글은 Search Console·sitemap).
  sitemap 을 기다리지 않고 '이 주소가 바뀌었다'를 바로 알리는 공식 통로가 IndexNow 하나다.

키: public/<KEY>.txt (내용 = 키). 배포된 뒤에만 보내야 한다 — 받는 쪽이 그 파일로 소유를 확인한다.

사용:
  python scripts/indexnow.py                     # 보낼 목록만 출력(아무것도 안 보냄)
  python scripts/indexnow.py --send              # sitemap 의 모든 주소를 보냄
  python scripts/indexnow.py --send /games/yut/ /ja/amidakuji/   # 고친 주소만 보냄

주의: 바뀌지 않은 주소를 자주 반복해서 보내지 말 것(받는 쪽이 신호를 무시하게 된다).
      대규모 배포 뒤 한 번, 그 뒤에는 고친 주소만.
"""
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = "luckyplz.com"
KEY = "32bfef3b86be2f44acee0f8129409817"
KEY_URL = "https://%s/%s.txt" % (HOST, KEY)
ENDPOINT = "https://api.indexnow.org/indexnow"   # 참여 검색엔진 전체에 공유된다
# Cloudflare 가 기본 이름 'Python-urllib' 을 403 으로 막는다(2026-12-03 실측) — 일반 이름을 붙인다
UA = {"User-Agent": "luckyplz-indexnow/1.0"}

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


def sitemap_urls():
    xml = (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8")
    return re.findall(r"<loc>(https://luckyplz\.com/[^<]*)</loc>", xml)


def main():
    args = [a for a in sys.argv[1:] if a != "--send"]
    send = "--send" in sys.argv[1:]
    if not (ROOT / "public" / (KEY + ".txt")).exists():
        sys.exit("키 파일이 없어요: public/%s.txt" % KEY)
    all_urls = sitemap_urls()
    if args:
        urls = ["https://%s%s" % (HOST, a if a.startswith("/") else "/" + a) for a in args]
        unknown = [u for u in urls if u not in all_urls]
        if unknown:
            print("[주의] sitemap 에 없는 주소:", ", ".join(unknown))
    else:
        urls = all_urls
    print("보낼 주소 %d개" % len(urls))
    for u in urls[:12]:
        print("  " + u)
    if len(urls) > 12:
        print("  … 외 %d개" % (len(urls) - 12))
    if not send:
        print("\n(시험 출력만 했어요. 실제로 보내려면 --send)")
        return

    # 배포된 키 파일 확인 — 없으면 받는 쪽이 403 을 준다
    try:
        with urllib.request.urlopen(urllib.request.Request(KEY_URL, headers=UA), timeout=15) as r:
            live = r.read().decode("utf-8").strip()
    except Exception as e:
        sys.exit("배포된 키 파일을 못 읽었어요(%s): %s — 먼저 배포하세요" % (KEY_URL, e))
    if live != KEY:
        sys.exit("배포된 키 파일 내용이 달라요: %r" % live[:40])

    body = json.dumps({"host": HOST, "key": KEY, "keyLocation": KEY_URL, "urlList": urls}).encode("utf-8")
    req = urllib.request.Request(ENDPOINT, data=body, method="POST",
                                 headers=dict(UA, **{"Content-Type": "application/json; charset=utf-8"}))
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            print("\n응답 %d — 접수됨(200 = 바로 처리, 202 = 소유 확인 대기)" % r.status)
    except urllib.error.HTTPError as e:
        hint = {400: "형식 오류", 403: "키 확인 실패", 422: "주소가 host 와 안 맞음", 429: "너무 자주 보냄"}.get(e.code, "")
        sys.exit("\n응답 %d %s — %s" % (e.code, hint, e.read()[:200]))


if __name__ == "__main__":
    main()
