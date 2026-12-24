#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""10분 사건부(mystery)를 사이트에 등록한다 — 멱등. 새 게임 체크리스트(home_categories_2026_09)의 기계적인 부분.

  python scripts/mystery/register.py --check      등록 상태만 본다(고칠 것이 있으면 종료코드 1)
  python scripts/mystery/register.py --dry-run    무엇을 바꿀지 보여 주기만 한다(파일 안 씀)
  python scripts/mystery/register.py              적용
  python scripts/mystery/register.py --undo       적용한 줄을 되돌린다(--dry-run 과 함께 쓸 수 있다)

자동으로 하는 것: 사이트 이름표·레지스트리(lpGames, 이미 적용) · BGM 건너뛰기 · 도움말 · 운영 화면 이름표 · sitemap 목록 · llms.txt ·
OG 항목 · 하단 콘텐츠 연결(inject-game-about) · 맞는 문장이 이미 있으면 건너뛴다.
손으로 하는 것(MANUAL — 그림이 있어야 하는 일): 홈 타일(public/index.html 의 I18N 16개 언어·GAMES 배열·LP_CATS·LP_TINT_MORE·LP_MP_GAMES) ·
타일 그림(tiles_toybox.py → build_tiles.py --sizes) · /games/ 목록 카드 · 언어 홈(gen-lang-home.py).
적용 뒤 돌릴 명령은 마지막에 출력한다. 이 스크립트는 bump-cache.sh 를 돌리지 않는다. """
import re
import sys
for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding='utf-8')
    except Exception:
        pass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SEP = '\n'
# 2026-12-24 저녁 운영자가 사이트에서 숨겼다. 숨긴 동안 검색용 두 목록에는 다시 넣지 않는다. 되살릴 때 False 로 바꾸고, 홈 LP_CATS·/games/ 카드·lpGames 의 later·페이지 robots 는 손으로 되돌린다
HIDDEN = True
HIDDEN_STEPS = ('sitemap 목록', 'llms.txt')


class Step:
    """file 안에서 anchor(한 번만 나오는 원문)를 new(anchor 를 포함한 새 문장)로 바꾼다. marker 가 이미 있으면 적용된 것."""
    def __init__(self, name, file, marker, anchor, new):
        self.name, self.file, self.marker, self.anchor, self.new = name, ROOT / file, marker, anchor, new

    def text(self):
        # 줄 끝(CRLF/LF)을 그대로 두고 읽는다 — 파일 전체가 LF 로 바뀌면 남의 줄까지 diff 에 잡힌다
        return self.file.read_bytes().decode('utf-8')

    def _eol(self, s):
        return s.replace('\n', '\r\n') if '\r\n' in self.text() else s

    def state(self):
        if not self.file.exists():
            return 'nofile'
        t = self.text()
        if self.marker in t:
            return 'done'
        n = t.count(self._eol(self.anchor))
        return 'todo' if n == 1 else ('noanchor' if n == 0 else 'ambiguous')

    def apply(self, write):
        t = self.text()
        out = t.replace(self._eol(self.anchor), self._eol(self.new), 1)
        if write:
            self.file.write_bytes(out.encode('utf-8'))
        return True

    def undo(self, write):
        t = self.text()
        if self._eol(self.new) not in t:
            return False
        if write:
            self.file.write_bytes(t.replace(self._eol(self.new), self._eol(self.anchor), 1).encode('utf-8'))
        return True


HELP_ENTRY = (
    "  'mystery': {\n"
    "    ko: {t:'10분 사건부', l:['화면을 누르면 이야기가 넘어가요 · 빛나는 곳은 직접 눌러 살펴보기','막히면 오른쪽 위 꼬리표 수첩에서 단서를 다시 보세요 · 틀려도 끝나지 않아요','손놀이에서 오래 막히면 도와주는 단추가 나와요','같이 하기: 링크·QR 로 최대 12명이 같은 화를 동시에 · 헛다리가 많은 사람이 꼴찌']},\n"
    "    en: {t:'Ten-Minute Casebook', l:['Tap to move the story on; tap whatever glows to look closer','Stuck? The tag book at the top right keeps every clue. A wrong answer never ends the game','If a hands-on puzzle stalls, a help button appears','Together: up to 12 play the same episode at once by link or QR; most wrong turns comes last']}\n"
    "  },\n"
)

STEPS = [
    Step('lpGames 이름표', 'public/js/lpGames.js', "'mystery': {ko:'10분 사건부'", "  'lobby':", "  'lobby':"),   # 적용됨(검사만)
    Step('lpBgm 건너뛰기', 'public/js/lpBgm.js', "'mystery':true", "'frontier-war':true\n  };", "'frontier-war':true,'mystery':true\n  };"),
    Step('도움말', 'public/js/lpHelpText.js', "  'mystery': {", "  'dodge': {", HELP_ENTRY + "  'dodge': {"),
    Step('운영 화면 이름표', 'public/ops/index.html', "mystery:'10분 사건부'", "gummy:'구미 체인'}", "gummy:'구미 체인',mystery:'10분 사건부'}"),
    Step('sitemap 목록', 'scripts/gen-sitemap.py', '"mystery"', '"lots", "janggi"]', '"lots", "janggi", "mystery"]'),
    Step('llms.txt', 'public/llms.txt', '/games/mystery/',
         "\n\n## About\n", "\n- [Ten-Minute Casebook](https://luckyplz.com/games/mystery/): a story mystery in six short episodes (3-5 minutes each) set in one fog-bound hotel on New Year's Eve — someone files a lost-property slip for \"ten minutes\". Hands-on puzzles, fair clues, no gore; solo, or up to 12 people racing through the same episode by link. English and Korean; no login.\n\n## About\n"),
    Step('OG 항목', 'scripts/gen-og-games.py', '"mystery":', '"wrestling":       dict(',
         '"mystery":         dict(title="TEN-MINUTE CASEBOOK", sub="10분 사건부 — 누가 10분을 훔쳐 갔다", cat="MISSION", top=(20, 22, 44), bot=(10, 11, 24), accent=(242, 180, 65)),\n    "wrestling":       dict('),
    Step('하단 콘텐츠 연결', 'scripts/inject-game-about.py', 'game_about_content_mystery',
         'CONTENT.update(_load("game_about_content_wrestling", "CONTENT_WRESTLING"))',
         'CONTENT.update(_load("game_about_content_wrestling", "CONTENT_WRESTLING"))\nCONTENT.update(_load("game_about_content_mystery", "CONTENT_MYSTERY"))  # 2026-12-18 10분 사건부'),
]

MANUAL = [
    'public/index.html: I18N 16개 언어 mystery/mysteryDesc · GAMES_* 배열 · LP_CATS(미션게임 분류는 2026-12-25 에 없앴다 — scripts/hidden-games.py 머리말) · LP_TINT_MORE · LP_MP_GAMES(M 배지) — 타일 그림 뒤',
    '타일 그림: scripts/blender/tiles_toybox.py 에 toy-mystery 추가 → python scripts/build_tiles.py --sizes',
    'public/games/index.html: 목록 카드(타일 그림 뒤)',
    'docs/multiplayer/DESIGN.md: 멀티 게임 표에 mystery 한 줄(kind draw · lobby full · follow lobbyOnly)',
]
AFTER = [
    'python scripts/mystery/build.py',
    'python scripts/inject-game-about.py mystery',
    'python scripts/sync-faq-schema.py        (언어 홈까지 건드리는지 git diff 로 확인)',
    'python scripts/fix-page-lang.py',
    'python scripts/inject-away-guard.py      (mystery 페이지에 이미 있으면 변화 없음)',
    'python scripts/add-game-schema.py',
    'python scripts/gen-og-games.py mystery   (또는 전체)',
    'python scripts/gen-sitemap.py',
    'node scripts/mp/follow_policy.test.mjs',
    'bash scripts/bump-cache.sh               (세션 끝에 한 번만)',
]


def main():
    a = set(sys.argv[1:])
    check, dry, undo = '--check' in a, '--dry-run' in a, '--undo' in a
    write = not (check or dry)
    bad = 0
    for s in STEPS:
        st = s.state()
        if HIDDEN and s.name in HIDDEN_STEPS:
            print('  [숨김    ] %s — 숨긴 게임이라 넣지 않는다%s' % (s.name, ' (지금 들어 있다!)' if st == 'done' else '')); bad += st == 'done'; continue
        if s.name == 'lpGames 이름표':
            print('  [%-8s] %s (이미 적용된 공용 줄 — 이 스크립트는 만지지 않는다)' % (st, s.name)); bad += st != 'done'; continue
        if check:
            print('  [%-8s] %s' % (st, s.name)); bad += st != 'done'; continue
        if undo:
            ok = st == 'done' and s.undo(write)
            print('  [%s] %s' % ('되돌림' if ok and write else ('되돌릴 것' if ok else '없음'), s.name)); continue
        if st == 'done':
            print('  [건너뜀] %s — 이미 있음' % s.name)
        elif st == 'todo':
            s.apply(write); print('  [%s] %s -> %s' % ('적용' if write else '적용 예정', s.name, s.file.relative_to(ROOT)))
        else:
            print('  [중단] %s — %s (%s)' % (s.name, st, s.file.relative_to(ROOT))); bad += 1
    print(SEP + '손으로 하는 일(MANUAL):'); [print('  - ' + m) for m in MANUAL]
    if not undo:
        print(SEP + '적용 뒤 돌릴 명령:'); [print('  $ ' + c) for c in AFTER]
    if check and bad:
        sys.exit(1)
    if bad and not check:
        sys.exit(2)


if __name__ == '__main__':
    main()
