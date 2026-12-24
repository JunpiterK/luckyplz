# 카붐문(Kaboomoon) — 원천과 빌드

작은 네온 달 위에서 2~12명이 한꺼번에 쏘는 난장(한 판 2분쯤). 규칙·방·화면은 [game/README.md](game/README.md). 2026-12-25 공개.

| 자리 | 내용 |
|---|---|
| `game/` | **게임 원천.** 고친 뒤 `python scripts/kaboomoon/build.py`(`--check`) → `public/games/kaboomoon/index.html` 울타리와 `public/assets/kaboomoon/snd/`. 울타리 안을 손으로 고치지 말 것 |
| `scene/` | 소리의 원본(`snd/make.py` 가 만든다). 게임의 나머지 소리는 `game/snd/make_more.py` |
| `preview.py` | 지금 페이지를 파일 하나로 묶는다(혼자 하기만, 소리 포함) — 올리기 전에 폰으로 해 보는 용도 |

**그림 파일은 없다.** 전부 코드로 그린다(WebGL2. 안 되는 브라우저에는 다른 브라우저로 열어 달라는 한 줄만 보인다). 홈 타일만 펠트 그림이다: `scripts/blender/tiles_toybox.py` 의 `kaboomoon_toy()` → `python scripts/build_tiles.py kaboomoon`.
초대 링크 미리보기(`public/og/games/kaboomoon.png`)는 실제 게임 화면이다: `scripts/og-assets/kaboomoon-key.jpg` → `python scripts/gen-og-games.py kaboomoon`.
소개 글은 `scripts/game_about_content_kaboomoon.py` → `python scripts/inject-game-about.py kaboomoon`. 점수·배수·중력을 고치면 그 글과 `lpHelpText.js` 의 숫자도 맞춘다.
