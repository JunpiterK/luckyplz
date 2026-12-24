"""Companion to scripts/bump-cache.sh.

Two jobs that are clumsy in pure Bash on Windows:

1. Update public/build.json so its `v` field equals the new build stamp.
   The browser fetches that file (cache:no-store) on every pageload and
   compares it to the stamp baked into the HTML it received. If they
   differ, the HTML is stale and the inline build-check script does a
   hard reload. That JSON file is the single source of truth for "what
   is the current live build?".

2. Inject (or update) the inline build-check block in every public/**.html
   file. The block is fenced by `<!--lp-build-check:start-->` /
   `<!--lp-build-check:end-->` so subsequent runs can find and rewrite
   it without diffing the surrounding markup. The script lives inline
   (not in /js/) on purpose — if the build-check script itself were
   cached, a stale HTML could keep loading a stale check that never
   detects mismatch. Inline guarantees the version is in the same byte
   stream as the page itself.

Usage:
    python scripts/bump-cache-helper.py <NEW_VERSION>
"""
import json
import pathlib
import re
import sys


ROOT = pathlib.Path('public')
START = '<!--lp-build-check:start-->'
END = '<!--lp-build-check:end-->'


def first_lang() -> str:
    """처음 온 사람은 기기 언어로. 저장된 언어(luckyplz_lang)가 없을 때만, 게임 스크립트보다 먼저 적어 둔다.

    홈을 거치지 않고 게임 주소로 바로 들어온 한국 사람에게 게임 열 종이 통째로 영어로 열렸다(2026-12-24):
    게임마다, 공용 스크립트마다 '없으면 en' 이라고 따로 정해 두었기 때문이다. 한 게임씩 고치면 새 게임에서
    또 빠지므로 모든 게임 머리말에 들어가는 이 울타리에서 한 번에 푼다. 주소의 ?lang= 은 각 게임이 먼저 읽는다.
    검색 로봇은 기기 언어가 en-US 라 지금처럼 영어 화면을 본다.
    """
    return (
        '<script>try{if(!localStorage.getItem("luckyplz_lang"))(navigator.languages||[navigator.language||""]).some(function(v){'
        'var c=String(v).toLowerCase().split(/[-_]/)[0];'
        'return" en ko ja zh es pt de fr ru ar hi th id vi tr ".indexOf(" "+c+" ")>=0&&(localStorage.setItem("luckyplz_lang",c),true)'
        '})}catch(e){}</script>\n'
    )


def snippet(version: str, *, auth_page: bool = False, game_page: bool = False) -> str:
    """Inline build-check HTML block. Fences are stable comment markers
    so the bumper can rewrite the contents on every run.

    The script:
    1. Reads the build version baked into the HTML it ships with.
    2. Fetches /build.json with cache:no-store (must hit origin).
    3. If the fetched version differs, the HTML is stale -> hard reload
       with a fresh `_b` query so the browser actually re-fetches.
    4. Uses sessionStorage to ensure each baked-in version triggers at
       most one reload, avoiding loops if the network keeps returning
       the same stale HTML for any reason.
    """
    # KakaoTalk in-app WebView auto-escape. Runs in <head> before body
    # paints, so a link shared in a KakaoTalk chat opens straight in the
    # phone's default browser instead of KakaoTalk's broken in-app view
    # (forced landscape, blocked fullscreen, flaky storage). Fires ONLY when
    # the UA is KakaoTalk — every other browser returns immediately and is
    # untouched. Guarded by sessionStorage so tapping "back" into the
    # KakaoTalk view doesn't force-bounce again. The external browser loads
    # with a normal UA, so it never re-triggers (no loop). Plain string (no
    # f-string) to avoid brace-escaping; carries no {version} interpolation.
    # 2026-09-25: guards added — mobile token required (the link-preview
    # scraper "kakaotalk-scrap" must never match), never inside an iframe
    # (landing pages embed games), never on /auth/ or an OAuth callback
    # (?code=&state= — the state lives in THIS WebView's sessionStorage, so
    # bouncing would break Kakao login), and ?lp_iab=off disables it for
    # testing. Everything after the bounce (success/failure detection, the
    # instruction sheet, other messengers) is public/js/lpInApp.js, which
    # shares the same "lp_kko_out" flag.
    kakao = (
        '<script>(function(){try{'
        'if(!/(iPhone|iPad|iPod|Android).*KAKAOTALK/i.test(navigator.userAgent||""))return;'
        'if(window.top!==window.self)return;'
        'var l=location,q=l.search;'
        'if(/^\\/auth(\\/|$)/.test(l.pathname)||/[?&]lp_iab=off/.test(q)||(/[?&]code=/.test(q)&&/[?&]state=/.test(q)))return;'
        'var K="lp_kko_out";'
        'try{if(sessionStorage.getItem(K))return;sessionStorage.setItem(K,"1");}catch(e){}'
        'location.href="kakaotalk://web/openExternal?url="+encodeURIComponent(location.href);'
        '}catch(e){}})();</script>'
    )
    # A version change must not reload the page while an authorization code
    # is being exchanged. The following normal navigation checks the build.
    callback_guard = (
        'if (/[?#&](?:code|state|access_token|refresh_token|error|error_code|error_description)=/'
        '.test(location.search+location.hash))return;'
        if auth_page else ''
    )
    return (
        f'{START}\n'
        f'<meta name="lp-build" content="{version}">\n'
        f'{first_lang() if game_page else ""}'
        f'{kakao}\n'
        f'<script>(function(){{var B="{version}";try{{{callback_guard}fetch("/build.json?_="+Date.now(),{{cache:"no-store"}}).then(function(r){{return r.ok?r.json():null}}).then(function(d){{if(!d||!d.v||d.v===B)return;var k="lp_build_"+B;try{{if(sessionStorage.getItem(k))return;sessionStorage.setItem(k,"1");}}catch(e){{}}var u=new URL(location.href);u.searchParams.set("_b",d.v);location.replace(u.toString());}}).catch(function(){{}});}}catch(e){{}}}})();</script>\n'
        f'{END}'
    )


def update_or_inject(html: str, version: str, *, auth_page: bool = False, game_page: bool = False) -> str:
    block_re = re.compile(re.escape(START) + r'.*?' + re.escape(END), re.DOTALL)
    new_block = snippet(version, auth_page=auth_page, game_page=game_page)
    if block_re.search(html):
        return block_re.sub(new_block, html, count=1)

    # First-time inject: drop the block right after <meta name="viewport"...>.
    # Every page in this repo ships with that meta on a single line just
    # below the charset declaration, so anchoring there keeps the block
    # near the top of <head> (where it must run before page-specific
    # scripts) without colliding with framework-specific structures.
    vp_re = re.compile(
        r'(<meta\s+name\s*=\s*["\']viewport["\'][^>]*>\s*)',
        re.IGNORECASE,
    )
    if vp_re.search(html):
        return vp_re.sub(r'\1' + new_block + '\n', html, count=1)

    head_re = re.compile(r'(<head[^>]*>\s*)', re.IGNORECASE)
    if head_re.search(html):
        return head_re.sub(r'\1' + new_block + '\n', html, count=1)

    return html  # no <head>? skip silently — nothing to inject into.


def latest_blog_date() -> str:
    """Scan public/blog/posts.js for `date: 'YYYY-MM-DD'` literals and
    return the most recent one. siteFooter.js reads this from build.json
    to decide whether to render the "NEW" badge next to the Blog link
    in the global footer (today === latest → render badge).

    Returns '' if posts.js is missing or unreadable, in which case
    siteFooter just skips the badge — never crashes."""
    posts = ROOT / 'blog' / 'posts.js'
    if not posts.exists():
        return ''
    try:
        text = posts.read_text(encoding='utf-8')
    except Exception:
        return ''
    dates = re.findall(r"date:\s*['\"](\d{4}-\d{2}-\d{2})['\"]", text)
    return max(dates) if dates else ''


def main(version: str) -> None:
    sys.stdout.reconfigure(encoding='utf-8')

    # 1. build.json (carries the live build version + the latest blog date
    #    so the global footer can highlight a same-day post)
    bj = ROOT / 'build.json'
    if bj.exists():
        try:
            data = json.loads(bj.read_text(encoding='utf-8'))
        except Exception:
            data = {}
    else:
        data = {}
    data['v'] = version
    blog_d = latest_blog_date()
    if blog_d:
        data['latest_blog_date'] = blog_d
    bj.write_text(
        json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8',
    )

    # 2. inline build-check across every HTML file
    count = 0
    for p in ROOT.rglob('*.html'):
        s = p.read_text(encoding='utf-8')
        s2 = update_or_inject(s, version, auth_page=(p == ROOT / 'auth' / 'index.html'),
                              game_page=p.parts[1] in ('games', 'arcade'))
        if s != s2:
            # Preserve LF line endings — git is configured for LF on this
            # repo and CRLF would re-trigger the warning loop on every
            # commit. `Path.write_text(newline=...)` is 3.10+ only, so
            # write bytes directly to stay compatible with older Python
            # installs.
            p.write_bytes(s2.encode('utf-8'))
            count += 1

    print(f'✓ build.json -> v={version}')
    print(f'✓ inline build-check refreshed in {count} HTML file(s).')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        print('usage: python scripts/bump-cache-helper.py <VERSION>', file=sys.stderr)
        sys.exit(2)
    main(sys.argv[1])
