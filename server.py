import os
import json
import re
import socket
from html import escape
from pathlib import Path
from flask import Flask, Response, redirect, request, send_from_directory, send_file

app = Flask(__name__)

PUBLIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'public')
with (Path(__file__).parent / 'scripts/og-assets/home-share-locales.json').open(encoding='utf8') as f:
    SHARE_LOCALES = json.load(f)
COUNTRY_LANGUAGES = {country: code for code, data in SHARE_LOCALES.items() for country in data['countries']}


def share_language_code(value):
    tag = (value or '').strip().lower().replace('_', '-')
    if not re.fullmatch(r'[a-z]{2,3}(?:-[a-z0-9]{1,8})*', tag):
        return None
    if re.match(r'^en-(gb|uk)(-|$)', tag):
        return 'gb'
    primary = tag.split('-')[0]
    return primary if primary in SHARE_LOCALES else None


def home_share_language():
    """Local equivalent of the root Pages Function. CF-IPCountry simulates request.cf.country."""
    explicit = share_language_code(request.args.get('lang'))
    if explicit:
        return explicit
    excluded = set()
    for tag, quality in request.accept_languages:
        code = share_language_code(tag)
        if code and quality > 0:
            return code
        if code and quality == 0:
            excluded.add(code)
    agent = request.headers.get('User-Agent', '')
    if re.search(r'kakaotalk|kakaostory|kakaoscrap|kakaobot', agent, re.I):
        return 'en' if 'ko' in excluded else 'ko'
    if re.search(r'bot\b|crawler|spider|facebookexternalhit|meta-external|whatsapp|\bline(?:[-/ ]|$)|preview|unfurl', agent, re.I):
        return 'en'
    country_language = COUNTRY_LANGUAGES.get(request.headers.get('CF-IPCountry', ''))
    return country_language if country_language and country_language not in excluded else 'en'

@app.after_request
def no_cache(resp):
    # Local dev: never cache anything — avoids stale HTML/JS/SW issues
    resp.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
    resp.headers['Pragma'] = 'no-cache'
    resp.headers['Expires'] = '0'
    return resp

@app.route('/')
def index():
    code = home_share_language()
    data = SHARE_LOCALES[code]
    html = (Path(PUBLIC) / 'index.html').read_text(encoding='utf8')
    head, separator, body = html.partition('</head>')
    head = head.replace('<html ', '<html data-share-locale="' + code + '" ', 1)
    values = {
        'og:title': data['title'], 'twitter:title': data['title'],
        'og:image:alt': data['alt'], 'twitter:image:alt': data['alt'],
        'og:locale': data['locale'],
        'og:url': 'https://luckyplz.com' + data.get('path', '/?lang=' + code),
    }
    def replace_meta(match):
        opening, name, value = match.groups()
        return opening + (escape(values[name], quote=True) if name in values else value) + '"'
    head = re.sub(r'(<meta (?:property|name)="([^"]+)" content=")([^"]*)"', replace_meta, head)
    response = Response(head + separator + body, mimetype='text/html')
    response.vary.update(('Accept-Language', 'User-Agent', 'CF-IPCountry'))
    return response

@app.route('/u/<path:nickname>')
def user_profile(nickname):
    """Public profile vanity URL: /u/<nickname> → /u/index.html.
    Cloudflare Pages handles this via public/_redirects; the local
    Flask server needs an explicit route to mirror that behaviour."""
    return send_file(os.path.join(PUBLIC, 'u', 'index.html'))


@app.route('/offroad')
@app.route('/offroad/')
def offroad_short_link():
    """Short address shown in promo videos. public/_redirects sends it to the game with utm_source,
    which is what lets /ops/ count these visits apart from direct ones; mirror it here."""
    return redirect('/games/offroad/?utm_source=yt-shorts', code=302)


def gone_page(rest=''):
    """410 Gone for the sections removed on 2026-08-18, with the 404 page as the body.
    On Pages functions/_gone.js does this (public/_redirects cannot return 410)."""
    response = send_file(os.path.join(PUBLIC, '404.html'), conditional=False)
    response.status_code = 410
    return response

for _section in ('blog', 'tools', 'labs', 'all', 'unsubscribe'):
    for _rule in ('/' + _section, '/' + _section + '/', '/' + _section + '/<path:rest>'):
        app.add_url_rule(_rule, 'gone_page', gone_page)

with (Path(__file__).parent / 'scripts/og-assets/invite-share-text.json').open(encoding='utf8') as f:
    INVITE_TEXT = json.load(f)


def invite_share_language():
    """Local equivalent of pickLang() in scripts/og-assets/invite-share.mjs."""
    def supported(code):
        code = 'en' if code == 'gb' else code
        return code if code in INVITE_TEXT else None
    explicit = share_language_code(request.args.get('lang'))
    if explicit and supported(explicit):
        return supported(explicit)
    agent = request.headers.get('User-Agent', '')
    if re.search(r'kakaotalk|kakaostory|kakaoscrap|kakaobot', agent, re.I):
        return 'ko'
    for tag, quality in request.accept_languages:
        code = supported(share_language_code(tag) or '')
        if code and quality > 0:
            return code
    if re.search(r'bot\b|crawler|spider|facebookexternalhit|meta-external|whatsapp|\bline(?:[-/ ]|$)|preview|unfurl|slack|discord|telegram', agent, re.I):
        return 'en'
    return supported(COUNTRY_LANGUAGES.get(request.headers.get('CF-IPCountry', ''), '')) or 'en'


@app.route('/r/<path:code>')
def room_invite(code):
    """Serve the lobby at the original invitation URL, as functions/r/[code].js does on Pages —
    including the per-game link preview (scripts/og-assets/invite-share.mjs)."""
    html = (Path(PUBLIC) / 'lobby' / 'index.html').read_text(encoding='utf8')
    lang, g, name, image = invite_share_language(), request.args.get('g', ''), '', None
    if re.fullmatch(r'[a-z0-9-]{1,32}', g) and g != 'lobby':
        names = re.search(r"'" + re.escape(g) + r"'\s*:\s*\{([^}]*)\}", (Path(PUBLIC) / 'js' / 'lpGames.js').read_text(encoding='utf8'))
        if names:
            table = {k: re.sub(r'\\(.)', r'\1', v) for k, v in re.findall(r"([a-z]{2})\s*:\s*'((?:[^'\\]|\\.)*)'", names.group(1))}
            name = table.get(lang) or table.get('en') or ''
        page = Path(PUBLIC) / 'games' / g / 'index.html'
        if name and page.exists():
            m = re.search(r'<meta\s+property="og:image"\s+content="(https://luckyplz\.com/[^"<>\s]+)"', page.read_text(encoding='utf8')[:49152], re.I)
            image = m.group(1) if m else None
    text = INVITE_TEXT[lang]
    title = (text['game'].replace('{g}', name) if name else text['room']) + ' | Lucky Please'
    img = image or 'https://luckyplz.com/assets/lucky-please-game-night-v2.jpg'
    slug = re.sub(r'[^0-9A-Za-z]', '', code)[:16]
    values = {'og:title': title, 'og:description': text['desc'], 'description': text['desc'], 'og:image': img,
              'twitter:image': img, 'og:url': 'https://luckyplz.com/r/' + slug + ('?g=' + g if name else '')}
    head, separator, body = html.partition('</head>')
    head = re.sub(r'<title>[^<]*</title>', '<title>' + escape(title) + '</title>', head, count=1)
    head = re.sub(r'(<meta (?:property|name)="([^"]+)" content=")([^"]*)"',
                  lambda m: m.group(1) + (escape(values[m.group(2)], quote=True) if m.group(2) in values else m.group(3)) + '"', head)
    response = Response(head + separator + body, mimetype='text/html')
    response.vary.update(('Accept-Language', 'User-Agent'))
    return response

@app.route('/api/p', methods=['POST', 'GET'])
def stat_beacon():
    """방문 통계 비컨 — 운영에서는 functions/api/p.js (Pages Function) 가 받는다.
    로컬은 받은 내용만 찍고 204 (DB 로 보내지 않는다). ?lp_stat=1 로 켠다."""
    from flask import request
    print('[lp_stat]', request.get_data(as_text=True)[:600], flush=True)
    return '', 204

@app.route('/<path:path>')
def static_files(path):
    full = os.path.join(PUBLIC, path)
    # 보안: public/ 밖으로 나가는 경로(../, %2e%2e, 역슬래시)는 디렉터리 index.html 도 내주지 않는다
    root = os.path.realpath(PUBLIC)
    real = os.path.realpath(full)
    if real != root and not real.startswith(root + os.sep):
        return 'Not Found', 404
    # Directory -> serve index.html inside it
    if os.path.isdir(full):
        idx = os.path.join(full, 'index.html')
        if os.path.isfile(idx):
            return send_file(idx)
    # Regular file
    if os.path.isfile(full):
        return send_from_directory(PUBLIC, path)
    return 'Not Found', 404

def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return '127.0.0.1'

if __name__ == '__main__':
    host = os.environ.get('HOST', '0.0.0.0')
    port = int(os.environ.get('PORT', 8080))
    local_ip = get_local_ip()

    print('=' * 56)
    print('  LuckyPlz - 행운은 나의 것!!')
    print('=' * 56)
    print(f'  Local:    http://localhost:{port}')
    print(f'  Network:  http://{local_ip}:{port}')
    print('-' * 56)
    print('  Same Wi-Fi/LAN users can access via the Network URL')
    print('  For external access, use port forwarding or ngrok')
    print('=' * 56)

    app.run(host=host, port=port, debug=False)
