#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""스페이스-Z: 은하 개척(id frontier) 을 사이트 공용 자리에 등록한다. 멱등 — 이미 들어 있으면 건너뛴다.

    python scripts/frontier/register.py            # 적용
    python scripts/frontier/register.py --check    # 빠진 자리만 알려 준다(종료 1)

건드리는 자리(새 게임 체크리스트):
  public/index.html        I18N 16개 언어 이름·설명 / GAMES 배열 / LP_CATS mission / LP_TINT_MORE
  public/js/lpGames.js     이름표 + g('frontier','mission',null)
  public/js/lpHelpText.js  도움말 키워드
  public/js/lpBgm.js       BGM 없는 게임 목록(404 방지)
  public/games/index.html  목록 카드 + 숫자
  public/ops/index.html    상황판 게임 이름
  scripts/gen-sitemap.py   GAMES_REST
  public/llms.txt          한 줄
그 뒤: python scripts/gen-lang-home.py · python scripts/gen-sitemap.py · (커밋 전) bash scripts/bump-cache.sh
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CHECK = '--check' in sys.argv
# 2026-12-25 운영자가 숨기라고 했다 — 목록에 다시 넣는 네 단계(홈 LP_CATS·/games/ 카드·sitemap·llms.txt)를 건너뛴다.
# 되살릴 때만 False 로 바꾼다. 나머지 할 일은 scripts/hidden-games.py 머리말에 있다.
HIDDEN = True
missing = []

NAMES = {
    'en': ('Galaxy Frontier', 'Missions, colonies, bloc war'),
    'ko': ('은하 개척', '미션·식민지·연합전'),
    'gb': ('Galaxy Frontier', 'Missions, colonies, bloc war'),
    'ja': ('銀河開拓', 'ミッション・開拓・連合戦'),
    'zh': ('银河开拓', '任务·殖民地·联盟战'),
    'es': ('Frontera Galáctica', 'Misiones, colonias y bloques'),
    'de': ('Galaxy Frontier', 'Missionen, Kolonien, Blockkrieg'),
    'fr': ('Galaxy Frontier', 'Missions, colonies, blocs'),
    'pt': ('Fronteira Galáctica', 'Missões, colônias e blocos'),
    'ru': ('Galaxy Frontier', 'Миссии, колонии, союзы'),
    'ar': ('Galaxy Frontier', 'مهمات ومستعمرات وتحالفات'),
    'hi': ('Galaxy Frontier', 'मिशन, कॉलोनी, गुट युद्ध'),
    'th': ('Galaxy Frontier', 'ภารกิจ อาณานิคม ศึกพันธมิตร'),
    'id': ('Galaxy Frontier', 'Misi, koloni, perang blok'),
    'vi': ('Galaxy Frontier', 'Nhiệm vụ, thuộc địa, liên minh'),
    'tr': ('Galaxy Frontier', 'Görevler, koloniler, blok savaşı'),
}

HELP = """  'frontier': {
    ko: {t:'스페이스-Z: 은하 개척', l:['지도에서 목적지를 눌러 출격 — 미션마다 별 3개','깬 곳에 거점을 세우면 자리를 비워도 자원이 쌓여요','추진제·별이 모이면 다음 섹터로 도약','연합전: 함대를 보내 허브를 내 중계망에 잇기']},
    en: {t:'Space-Z: Galaxy Frontier', l:['Tap a destination to launch — up to 3 stars per mission','Found an outpost on cleared worlds; it produces while you are away','Stars and propellant open the jump to the next sector','Link War: send fleets and link hubs into your relay network']},
    ja: {t:'スペース-Z：銀河開拓', l:['目的地をタップして出撃。ミッションごとに星3つ','クリアした星に拠点を建てると、留守の間も資源がたまる','星と推進剤がそろえば次のセクターへ','連合戦：艦隊を送り、ハブを自分の中継網につなぐ']},
    zh: {t:'Space-Z：银河开拓', l:['点目的地出击，每个任务最多3星','在通关的星球建据点，离开时也会产出资源','集齐星星和推进剂就能跃迁到下一星区','联盟战：派出舰队，把枢纽连进自己的中继网']},
    es: {t:'Space-Z: Frontera Galáctica', l:['Toca un destino para despegar: hasta 3 estrellas por misión','Funda un puesto en mundos superados; produce aunque no estés','Estrellas y propelente abren el salto al siguiente sector','Guerra de enlaces: envía flotas y une nodos a tu red']},
    pt: {t:'Space-Z: Fronteira Galáctica', l:['Toque num destino para decolar: até 3 estrelas por missão','Funde um posto em mundos vencidos; ele produz mesmo sem você','Estrelas e propelente abrem o salto ao próximo setor','Guerra de elos: envie frotas e ligue nós à sua rede']}
  },
"""

CARD = """  <a class="card" href="/games/frontier/">
    <div class="badge">NEW</div>
    <div class="ic"><img src="/assets/tiles/s160/toy-frontier.webp?v=felt1" srcset="/assets/tiles/s160/toy-frontier.webp?v=felt1 160w, /assets/tiles/s256/toy-frontier.webp?v=felt1 256w" sizes="(max-width:600px) 67px, 86px" width="86" height="86" loading="lazy" decoding="async" alt=""></div>
    <div class="nm">스페이스-Z: 은하 개척</div>
    <div class="ds">지구에서 은하 끝까지 구슬을 잇는 미션 캠페인. 거점을 세우고, 연합끼리 겨루는 링크 워까지.</div>
  </a>
"""


def edit(rel, fn):
    p = ROOT / rel
    raw = p.read_bytes().decode('utf-8')
    nl = '\r\n' if '\r\n' in raw else '\n'
    s = raw.replace('\r\n', '\n')
    out = fn(s)
    if out == s:
        print('같음 ', rel)
        return
    if CHECK:
        missing.append(rel)
        print('빠짐 ', rel)
        return
    p.write_bytes(out.replace('\n', nl).encode('utf-8'))
    print('고침 ', rel)


def need(s, marker, what):
    if marker not in s:
        raise SystemExit(f'{what}: 기준 문자열을 찾지 못했다 — {marker[:60]!r}')


def home(s):
    lines = s.split('\n')
    for lang, (name, desc) in NAMES.items():
        head = f'    {lang}: {{'
        idx = [i for i, l in enumerate(lines) if l.startswith(head)]
        if not idx:
            raise SystemExit(f'index.html: I18N {lang} 줄이 없다')
        i = idx[0]
        if "frontier: '" in lines[i]:
            continue
        m = re.search(r"orbitDesc: '(?:[^'\\]|\\.)*'", lines[i])
        if not m:
            raise SystemExit(f'index.html: {lang} 줄에 orbitDesc 가 없다')
        assert "'" not in name and "'" not in desc
        lines[i] = lines[i][:m.end()] + f", frontier: '{name}', frontierDesc: '{desc}'" + lines[i][m.end():]
    s = '\n'.join(lines)
    if "id: 'frontier'" not in s:
        a = "    { id: 'orbit',      icon: '🚀',       nameKey: 'orbit',  descKey: 'orbitDesc',  url: '/games/orbit/',  live: true },\n"
        need(s, a, 'index.html GAMES')
        s = s.replace(a, a + "    { id: 'frontier',   icon: '🚀',       nameKey: 'frontier', descKey: 'frontierDesc', url: '/games/frontier/', live: true, isNew: true },\n", 1)
    if not HIDDEN and "'frontier'" not in s.split('const LP_CATS = [', 1)[1].split('\n];', 1)[0]:
        m = re.search(r"(\{ id: 'mission',[^\n]*?games: \[)([^\]\n]*)\]", s)
        if not m:
            raise SystemExit('index.html LP_CATS: 미션게임 분류가 없다(2026-12-25 에 없앴다) — 되찾는 법은 scripts/hidden-games.py 머리말. 다른 분류에 손으로 넣어도 된다')
        s = s[:m.end(1)] + "'frontier'," + s[m.end(1):]
    if "frontier:'" not in s.split('const LP_TINT_MORE', 1)[1].split('};', 1)[0]:
        a = "orbit:'56,232,200', "
        need(s, a, 'index.html LP_TINT_MORE')
        s = s.replace(a, a + "frontier:'255,190,92', ", 1)
    return s


def lpgames(s):
    if "'frontier': {" not in s:
        a = "        'orbit': {ko:'델타-브이',en:'Delta-V',ja:'デルタV'},\n"
        need(s, a, 'lpGames 이름표')
        s = s.replace(a, a + "        'frontier': {ko:'은하 개척',en:'Galaxy Frontier',ja:'銀河開拓',zh:'银河开拓',es:'Frontera Galáctica',pt:'Fronteira Galáctica'},\n", 1)
    if "g('frontier'" not in s:
        a = "        g('orbit', 'mission', null),\n"
        need(s, a, 'lpGames 등록')
        s = s.replace(a, a + "        g('frontier', 'mission', null),\n", 1)
    return s


def helptext(s):
    if "'frontier': {" in s:
        return s
    a = "  'dodge': {\n"
    need(s, a, 'lpHelpText')
    return s.replace(a, HELP + a, 1)


def bgm(s):
    if "'frontier':true" not in s:
        a = "'orbit':true,'starship-lander':true"
        need(s, a, 'lpBgm SKIP')
        s = s.replace(a, a + ",'frontier':true", 1)
    # 연합전 방(/games/frontier-war/)도 BGM 이 없다 — 빠뜨리면 들어올 때마다 track1.mp3 를 찾다 404 가 난다(2026-12-12 검수)
    if "'frontier-war':true" not in s:
        a = "'frontier':true"
        need(s, a, 'lpBgm SKIP(war)')
        s = s.replace(a, a + ",'frontier-war':true", 1)
    return s


def gamelist(s):
    if HIDDEN or '/games/frontier/' in s:
        return s
    a = '  <a class="card" href="/games/dodge/">\n'
    need(s, a, 'games/index.html 카드')
    s = s.replace(a, CARD + a, 1)

    def bump(m):
        return m.group(1) + str(int(m.group(2)) + 1) + m.group(3)
    s, n1 = re.subn(r'(<span data-lp-count="all">)(\d+)(</span>)', bump, s, count=1)
    s, n2 = re.subn(r'(<span data-lp-count="2">)(\d+)(</span>)', bump, s, count=1)
    if n1 != 1 or n2 != 1:
        raise SystemExit('games/index.html: 숫자 자리를 찾지 못했다')
    return s


def ops(s):
    if "frontier:'" not in s:
        a = "orbit:'델타-브이'"
        need(s, a, 'ops GN')
        s = s.replace(a, a + ",frontier:'은하 개척'", 1)
    if "'frontier-war':'" not in s:
        a = "frontier:'은하 개척'"
        need(s, a, 'ops GN(war)')
        s = s.replace(a, a + ",'frontier-war':'링크 워'", 1)
    return s


def sitemap(s):
    if HIDDEN or '"frontier"' in s:
        return s
    a = '"dodge", "tetris",'
    need(s, a, 'gen-sitemap GAMES_REST')
    return s.replace(a, '"frontier", "dodge", "tetris",', 1)


def llms(s):
    if HIDDEN or '/games/frontier/' in s:
        return s
    m = re.search(r'^- \[Arcade hub\]\(https://luckyplz\.com/arcade/\).*$', s, re.M)
    if not m:
        raise SystemExit('llms.txt: Arcade hub 줄이 없다')
    line = ('- [Space-Z: Galaxy Frontier](https://luckyplz.com/games/frontier/): a mission campaign across 47 destinations '
            'from Earth orbit outward — earn stars, found outposts that produce while you are away, and play Link War, '
            'a simultaneous-turn bloc strategy mode. Free, no login.')
    return s[:m.end()] + '\n' + line + s[m.end():]


if HIDDEN:
    print('[숨김] 홈 분류·/games/·sitemap·llms.txt 에는 넣지 않는다(HIDDEN)')
edit('public/index.html', home)
edit('public/js/lpGames.js', lpgames)
edit('public/js/lpHelpText.js', helptext)
edit('public/js/lpBgm.js', bgm)
edit('public/games/index.html', gamelist)
edit('public/ops/index.html', ops)
edit('scripts/gen-sitemap.py', sitemap)
edit('public/llms.txt', llms)
if CHECK and missing:
    sys.exit(1)
