#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""숨긴 게임 조회 — 운영자가 '숨김 게임'을 물으면 이 명령을 돌려 나온 그대로 답한다.

    python scripts/hidden-games.py           # 표 + 이 폴더의 파일이 표와 맞는지 검사
    python scripts/hidden-games.py --live    # 표 + 실제 사이트(luckyplz.com)가 표와 맞는지 검사

숨김 = 사이트의 어느 목록에도 없지만, 주소를 직접 치거나 이미 받은 링크로는 열린다. 파일은 지우지 않는다.
표(TABLE)는 여기 한 곳뿐이고, 표와 실제 목록이 어긋나면 종료 코드가 1 이다.

숨길 때 고치는 곳 (되살릴 때는 거꾸로). 다 고친 뒤 이 명령이 통과해야 한다:
  1. public/index.html         LP_CATS 에서 id 만 뺀다(GAMES_* 배열·이름은 둔다) → python scripts/gen-lang-home.py
  2. public/games/index.html   카드 + 게임 수(제목·설명 6곳, 화면 숫자 2곳)
  3. public/arcade/index.html  타일 + ItemList (여기 있는 게임만)
  4. public/js/lpGames.js      방이 있는 게임은 later:true → scripts/mp/follow_policy.test.mjs 의 EXPECT 에서 NEVER 로
  5. scripts/gen-sitemap.py    목록 + public/sitemap.xml
  6. public/llms.txt           그 게임 줄
  7. 게임 페이지 <head>        <meta name="robots" content="noindex, nofollow">
  8. 등록 스크립트의 HIDDEN    scripts/mystery/register.py · scripts/frontier/register.py
  9. 이 파일의 TABLE
지운 카드와 줄은 숨긴 커밋에서 되찾는다: git log --oneline --grep "<TABLE 의 commit>" → git show <커밋> -- public/games/index.html
홈의 '미션게임' 분류는 2026-12-25 에 없앴다(라이브 퀴즈 하나만 남아서). 숨긴 게임을 되살리며 그 분류도 살리려면
git log --oneline --grep "Home: drop the Missions category" → git show <커밋> -- public/index.html 의 LP_CATS 줄·LP_CAT_LABEL·.lp-cats 칸 수.
"""
import re
import subprocess
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://luckyplz.com'

# 목록에 따로 나오지 않는 방 페이지 → 그 방을 여는 게임. 게임을 숨기면 방도 같이 숨긴 것으로 본다
ROOMS = {'frontier-war': 'frontier'}

# id = 게임 폴더 · en = 영어 이름(llms.txt 는 이름만 적는 줄이 있다) · commit = 숨긴 커밋 제목
TABLE = [
    {'id': 'mystery', 'name': '10분 사건부', 'en': 'Casebook', 'since': '2026-12-24',
     'why': '운영자: "매우 재미없어 … 나중에 이걸 살릴 수 있을지 별도로 고민해봐야겠어"',
     'now': '여섯 화 이야기와 「한 획 도둑」이 들어 있는 판. 단톡방으로 다시 만들던 새 판은 멈춰 두었고 사이트에 없다',
     'commit': 'Hide Ten-Minute Casebook from every list'},
    {'id': 'orbit', 'name': '델타-브이', 'en': 'Delta-V', 'since': '2026-12-25',
     'why': '운영자: "매우 부족하니까 일단 숨겨줘"',
     'now': '로켓 임무 여섯 개를 직접 조종하는 판. 첫 판 손질(12-24)까지 들어 있다',
     'commit': 'Hide Delta-V and Galaxy Frontier from every list'},
    {'id': 'frontier', 'name': '스페이스-Z: 은하 개척', 'en': 'Galaxy Frontier', 'since': '2026-12-25',
     'why': '운영자: "매우 부족하니까 일단 숨겨줘"',
     'now': '미션 캠페인·개척지·연합전이 들어 있는 판. 여기서만 들어가는 온라인 방 「링크 워」도 함께 숨겼다. 스페이스-Z(/games/dodge/)는 그대로 보인다',
     'commit': 'Hide Delta-V and Galaxy Frontier from every list'},
]

HOMES = ['/', '/es/', '/pt/', '/ja/', '/ko/']
LISTS = HOMES + ['/games/', '/arcade/', '/sitemap.xml', '/llms.txt', '/js/lpGames.js']
LATER = re.compile(r'''\blater["']?\s*:\s*true''')


def rooms_of(gid):
    return [r for r, host in ROOMS.items() if host == gid]


def hidden_ids():
    return {i: g['name'] for g in TABLE for i in [g['id']] + rooms_of(g['id'])}


def read_local(path):
    p = ROOT / 'public' / path.strip('/')
    p = p / 'index.html' if path.endswith('/') else p
    return p.read_text(encoding='utf-8') if p.is_file() else None


def read_live(path):
    req = urllib.request.Request(SITE + path, headers={'User-Agent': 'Mozilla/5.0 (compatible; site-self-check)', 'Cache-Control': 'no-cache'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read().decode('utf-8')
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def slugs_in(path, s):
    """그 목록이 보여 주는 게임 폴더 이름들. 못 읽으면 빈 집합(부르는 쪽이 문제로 센다)."""
    if path in HOMES:
        url = dict(re.findall(r"\{ id: '([^']+)',[^\n]*?url: '/games/([^/']+)/'", s))
        m = re.search(r'const LP_CATS = \[(.*?)\n\];', s, re.S)
        ids = re.findall(r'''["']([^"']+)["']''', ' '.join(re.findall(r'games\s*:\s*\[([^\]]*)\]', no_comments(m.group(1))))) if m else []
        return {url.get(i, i) for i in ids}
    if path == '/games/':
        return linked(s, 'card')
    if path == '/arcade/':
        return linked(s, 'tile') | item_list(s)
    if path == '/js/lpGames.js':
        return {gid for gid, e in registry(s).items() if 'mp(' in e and not LATER.search(e)}
    return set(re.findall(r'https://luckyplz\.com/games/([^/<)]+)/', s))


def shown_html(s):
    return re.sub(r'<!--.*?-->', '', s, flags=re.S)


def linked(s, cls):
    """화면에 나오는 <a class="cls" href="/games/…/"> 의 게임들"""
    return set(re.findall(r'<a\b(?=[^>]*\bclass="%s\b)[^>]*\bhref="/games/([^/"]+)/' % cls, shown_html(s)))


def item_list(s):
    return set(re.findall(r'"url"\s*:\s*"https://luckyplz\.com/games/([^/"]+)/"', s))


def no_comments(js):
    return re.sub(r'/\*.*?\*/|(?<!:)//[^\n]*', '', js, flags=re.S)


def registry(s):
    """lpGames.js 의 게임 한 줄 한 줄: {id: 그 줄(주석 뺌)}"""
    body = s.split('var LP_GAMES = [', 1)[-1].split('\n    ];', 1)[0]
    rows = [no_comments(e) for e in re.split(r'\n\s*(?=g\()', body)[1:]]
    return {re.match(r"g\('([^']+)'", e).group(1): e for e in rows}


def noindex(page):
    tags = re.findall(r'<meta\b[^>]*>', shown_html(page.split('</head>', 1)[0]))
    return any(re.search(r'\brobots\b', t, re.I) and re.search(r'\b(noindex|none)\b', t, re.I) for t in tags)


def check(read, live):
    """표와 목록이 맞는지. 문제 문장들의 목록을 돌려준다."""
    hid, bad = hidden_ids(), []
    pages = LISTS + ['/games/%s/' % i for i in hid]
    with ThreadPoolExecutor(8) as ex:
        text = dict(zip(pages, ex.map(read, pages)))
    shown = {}
    for path in LISTS:
        got = slugs_in(path, text[path].replace('\r\n', '\n')) if text[path] else set()
        if len(got) < 5:
            bad.append('%s 에서 게임 목록을 읽지 못했다 — 페이지 모양이 바뀌었으면 slugs_in() 을 고친다' % path)
        shown[path] = got
        bad += ['%s: %s 에 아직 있다' % (hid[i], path) for i in sorted(got & set(hid))]
    bad += ['%s: /llms.txt 에 이름이 남아 있다' % g['name'] for g in TABLE if g['en'].lower() in (text['/llms.txt'] or '').lower()]
    for i in hid:
        page = text['/games/%s/' % i]
        if page is None:
            bad.append('%s: /games/%s/ 가 열리지 않는다' % (hid[i], i))
        elif not noindex(page):
            bad.append('%s: /games/%s/ 에 noindex 가 없다' % (hid[i], i))
    if any(len(shown[p]) < 5 for p in LISTS):
        return bad
    # 보이는 게임 쪽도 서로 맞는지 — 덜 숨겼거나 덜 되살린 것을 여기서 잡는다
    seen, arcade = shown['/games/'], text['/arcade/']
    for h in HOMES:
        bad += ['%s: %s 와 /games/ 중 한쪽에만 있다' % (i, h) for i in sorted(shown[h] ^ seen)]
    bad += ['%s: 보이는 게임인데 sitemap.xml 에 없다' % i for i in sorted(seen - shown['/sitemap.xml'])]
    bad += ['%s: 보이는 게임인데 lpGames.js 에 later:true 가 남아 있다' % i for i, e in sorted(registry(text['/js/lpGames.js'].replace('\r\n', '\n')).items())
            if (i in seen or ROOMS.get(i) in seen) and "'off'" not in e and LATER.search(e)]
    bad += ['%s: /arcade/ 의 타일과 ItemList 중 한쪽에만 있다' % i for i in sorted(linked(arcade, 'tile') ^ item_list(arcade))]
    for where, want, nums in (('/games/', len(seen), re.findall(r'(?:모음|게임) (?:<span data-lp-count="all">)?(\d+)(?:</span>)?가지', text['/games/'])),
                              ('/arcade/', len(linked(arcade, 'tile')), re.findall(r'Retro Arcade — (\d+) ', arcade))):
        if set(nums) != {str(want)}:
            bad.append('%s 제목·설명의 게임 수 %s 가 실제 %d 와 다르다' % (where, '·'.join(sorted(set(nums))) or '없음', want))
    if sum(map(int, re.findall(r'data-lp-count="\d">(\d+)<', text['/games/']))) != len(seen):
        bad.append('/games/ 구역별 게임 수를 더하면 실제 %d 와 다르다' % len(seen))
    if live:
        return bad
    bad += ['%s: 보이는 게임인데 페이지에 noindex 가 남아 있다' % i for i in sorted(seen) if noindex(read('/games/%s/' % i) or '')]
    for i in hid:
        for p in sorted((ROOT / 'public' / 'games' / i).rglob('*.html')):
            if not noindex(p.read_text(encoding='utf-8', errors='replace')):
                bad.append('%s: /%s 에 noindex 가 없다' % (hid[i], p.relative_to(ROOT / 'public').as_posix().replace('index.html', '')))
    link = re.compile(r'/games/(%s)(?![\w-])' % ('|'.join(sorted(map(re.escape, hid), key=len, reverse=True)) or '(?!)'))
    for f in sorted(p for ext in ('html', 'js', 'json') for p in (ROOT / 'public').rglob('*.' + ext)):
        rel = f.relative_to(ROOT / 'public').as_posix()
        if rel.startswith('assets/') or rel.startswith(tuple('games/%s/' % i for i in hid)):
            continue
        s = f.read_text(encoding='utf-8', errors='replace')
        if rel == 'games/dodge/index.html':
            s = ' '.join(re.findall(r'<a\b[^>]*>', shown_html(s)))   # 스크립트 속 주소는 은하 개척에서 들어온 판이 돌아가는 길이라 봐준다
        if '/' + rel.replace('index.html', '') in HOMES:
            s = re.sub(r"\{ id: '[^']+',[^\n]*?url: '[^\n]*", '', s)   # GAMES_* 재료는 남겨 둔다 — 보이는 것은 LP_CATS 가 정한다
        bad += ['%s: /%s 에 주소가 남아 있다' % (hid[i], rel.replace('index.html', '')) for i in sorted(set(link.findall(s)))]
    bad += ['%s: 어느 목록에도 없는데 숨김 표에도 없다' % i for i in sorted(tracked() - seen - set(hid)) if ROOMS.get(i) not in seen]
    return bad


def tracked():
    r = subprocess.run(['git', 'ls-files', 'public/games/*/index.html'], cwd=ROOT, capture_output=True, text=True, encoding='utf-8')
    return {m.group(1) for m in re.finditer(r'^public/games/([^/]+)/index\.html$', r.stdout, re.M)}


def unpublished():
    """이 PC 에만 있고 저장소에 올린 적이 없는 게임 — 사이트에는 없다."""
    done, out = tracked(), []
    for p in sorted((ROOT / 'public' / 'games').glob('*/index.html')):
        if done and p.parent.name not in done:
            m = re.search(r'<title>([^<]*)', p.read_text(encoding='utf-8', errors='replace'))
            out.append((re.split(r' [—·|] ', m.group(1))[0] if m else p.parent.name, p.parent.name))
    return out


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    live = '--live' in sys.argv
    print('숨긴 게임 %d개 — 사이트 목록에는 없고, 주소로는 열린다' % len(TABLE))
    for n, g in enumerate(TABLE, 1):
        print('\n%d. %s — %s부터' % (n, g['name'], g['since']))
        print('   주소: %s/games/%s/' % (SITE, g['id']) + ''.join(' · %s/games/%s/' % (SITE, r) for r in rooms_of(g['id'])))
        print('   까닭: %s' % g['why'])
        print('   지금: %s' % g['now'])
    new = unpublished()
    if new:
        print('\n아직 올리지 않은 게임 %d개 — 이 PC 에만 있고 사이트에는 없다' % len(new))
        for name, folder in new:
            print('- %s (public/games/%s/)' % (name, folder))
    where = '실제 사이트' if live else '이 폴더의 파일'
    try:
        bad = check(read_live if live else read_local, live)
    except OSError as e:
        bad = ['읽지 못했다 — %s' % e]
    print('\n검사(%s): %s' % (where, '이상 없음 — 어느 목록에도 숨긴 게임이 없다' if not bad else '어긋난 곳 %d개' % len(bad)))
    for b in bad:
        print('- ' + b)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
