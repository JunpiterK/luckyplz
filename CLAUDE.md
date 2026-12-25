# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Site Identity & Mission (READ FIRST)

> **luckyplz.com 은 랜덤 뽑기·내기 게임 전용 사이트다.**
> 2026-08-18 자로 블로그·도구·AI Labs 를 **별도 저장소 `C:\code\python\luckyplz_blog` 로 완전히 분리**했다.
> 이 저장소에는 **게임과 게임을 굴리는 인프라만** 남는다.

### 왜 이렇게 좁혔나

운영자 판단: *"랜덤게임을 주력으로 하는 사이트로 오랫동안 인식시키는 게 조금이라도 수익을 낼 수 있는 유일한 방법"*.

근거는 2026-08-18 수익화 감사([docs/MONETIZATION_AUDIT_2026-08.md](docs/MONETIZATION_AUDIT_2026-08.md)):
- 구글 2026 심사·랭킹 기준은 **주제 깊이(topical authority)** 이고, 분산된 사이트는 감점된다
- 게임 사이트에 증시·AI·우주 글이 섞여 있으면 도메인 주제가 무엇인지 신호가 흐려진다
- AdSense "low value content" 3회 이상 거절 이력이 있어, 주제 일관성 회복이 승인 확률의 핵심 레버

### 하지 말 것 (되돌리기 금지)

- **홈·푸터·게임 페이지에 블로그/도구/랩 링크를 다시 추가하지 말 것.** 의도적으로 전부 제거했다.
- `/blog/`·`/tools/`·`/labs/`·`/all/` 경로를 되살리지 말 것. Pages Function(`functions/_gone.js`)이 **410 Gone** 을 돌려줘 색인에서 내리는 중이다.
- 콘텐츠가 필요하면 **게임에 대한 콘텐츠**를 만든다. 게임과 무관한 주제는 `luckyplz_blog` 쪽 일이다.

### 사이트 구조 (2026-08-19 확정 — 되돌리기 금지)

```
/                     메인 = 랜덤 뽑기 6종 + RETRO 스트립 1개.  영어 canonical
/es/ /pt/ /ja/ /ko/   같은 홈의 실제 번역 페이지 (scripts/gen-lang-home.py)
/arcade/              레거시 아케이드 11종 허브. 홈과 같은 타일 규칙, 본문은 접기
/games/               전체 17종 목록 (한국어)
/games/<id>/          게임 본체 17종. 한국어 본문 500~650단어 보유
```

**언어 클러스터 — 한 도구 = 5개 언어 페이지 한 세트 (총 30 페이지).**

| 도구 | en | es | pt | ja | ko(게임 본체) |
|---|---|---|---|---|---|
| 룰렛 | `/wheel-spinner/` | `/es/ruleta/` | `/pt/roleta/` | `/ja/roulette/` | `/games/roulette/` |
| 팀 | `/team-generator/` | `/es/sorteo-equipos/` | `/pt/sorteio-times/` | `/ja/team-generator/` | `/games/team/` |
| 주사위 | `/dice-roller/` | `/es/tirar-dados/` | `/pt/rolar-dados/` | `/ja/saikoro/` | `/games/dice/` |
| 빙고 | `/bingo-caller/` | `/es/bingo/` | `/pt/bingo/` | `/ja/bingo/` | `/games/bingo/` |
| 레이스 | `/race-picker/` | `/es/carrera-aleatoria/` | `/pt/corrida-aleatoria/` | `/ja/random-race/` | `/games/car-racing/` |
| 사다리 | `/ladder-draw/` | `/es/escalera/` | `/pt/escada/` | `/ja/amidakuji/` | `/games/ladder/` |

- **정의는 [scripts/lp_clusters.py](scripts/lp_clusters.py) 한 곳에만 둔다.** 다른 파일에서 재정의하면 두 곳이 어긋나고, hreflang 은 **한 변만 깨져도 클러스터 전체가 무시**되므로 반쪽 클러스터는 없는 것과 같다
- ko 멤버는 별도 랜딩이 아니라 **게임 본체**다. 이미 한국어 본문이 있어 새로 만들 이유가 없다
- 슬러그는 그 언어의 실제 검색어를 담는다 — `/ja/amidakuji/` 처럼 현지 표기가 곧 검색어인 경우가 가장 강하다
- **변경 후에는 반드시 `python scripts/verify-clusters.py`** — canonical 자기참조 · hreflang 상호성 · `<html lang>` · FAQ 1:1 · JSON-LD 를 30 페이지 전수 검사한다. 홈 5장(`/` · `/es/` · `/pt/` · `/ja/` · `/ko/`)도 같은 항목으로 본다(2026-12-18)

**메인 = 4분류 버튼 + 분류별 타일 (2026-12-07 운영자 개편 · 2026-12-25 미션게임 분류 폐지 — 아래 8타일 규칙을 대체).** `public/index.html` 의 `LP_CATS`:
**HOT**(맨 왼쪽 · 운영자가 고르는 대표·인기 게임 — 지금 방구차 레이스·팀 뽑기·윷놀이·브롤런·로또 추첨·라이브 퀴즈·룰렛. 2026-12-09 운영자가 '인기게임'에서 개명, 전 언어 공통 표기 `HOT`, 내부 id 는 `popular` 그대로) / 랜덤뽑기(룰렛·카레이싱·브롤런·주사위·사다리·팀·풍선·제비뽑기·**빙고·로또**) / 아케이드 / 보드게임.
- **미션게임 분류는 없앴다 (2026-12-25 운영자).** 델타-브이·은하 개척·10분 사건부를 숨기고 나니 라이브 퀴즈 하나만 남아 화면이 비어 보였다. 라이브 퀴즈는 홈에서는 HOT 에만, 방 만들기 창에서는 아케이드에 있다. 옛 주소 `#mission` 과 저장된 `mission` 은 HOT 으로 간다. 되찾는 법은 `scripts/hidden-games.py` 머리말
- 분류를 넣거나 뺄 때는 `LP_CATS` · `LP_CAT_LABEL`(순서가 같다, 16개 언어) · CSS `.lp-cats` 칸 수를 함께 고치고 `gen-lang-home.py` 를 돌린다
- **'전체' 분류와 분류 버튼 옆 돋보기(이름 검색)는 폐지** — 홈은 `lpGameSearch.js` 를 싣지 않는다(이름 검색은 `/games/` 목록에만). 추첨게임 분류는 랜덤뽑기로 합쳤다
- 옛 주소 `#draw`·`#gamesGrid`·`?q=` 와 저장된 `lp_home_cat` = `all`/`draw` 는 `lpCatCurrent` 가 받는다(`#draw` → 랜덤뽑기, 나머지 → 저장된 분류 또는 기본). **기본 분류 = HOT**(id `popular`, 해시 없음, 2026-12-07 운영자). 랜덤뽑기는 `#random`
- HOT 분류 아이콘 `toy-cat-popular.webp` 는 `tiles_toybox.py` 의 `cat_popular`(펠트 흉내 재질, Freestyle 끔)로 찍었다. 나머지 분류 아이콘은 2026-11-26 외부 펠트 아트라 스크립트로 재현되지 않는다
분류 아이콘은 `toy-cat-<id>.webp`(PC 만 보임, 폰 ≤760px 은 숨김). 마지막 선택은 localStorage `lp_home_cat`, `#arcade` 같은 해시로 직접 연결. 랜덤뽑기·빙고만 런치 다이얼로그, 나머지는 바로 이동. 레트로 입구 타일은 폐지(아케이드 분류가 대체), `/arcade/` 페이지는 검색 유입용으로 유지.
타일은 아이콘+이름만(설명은 PC 툴팁) — `lpFitTiles` 참조. 새 게임은 `LP_CATS` 에 id 를 넣고 `GAMES_*` 배열·I18N 이름·`LP_TINT_MORE` 를 채운다.

**(이전 규칙) 메인 = 3×3 그리드, 8타일 (2026-08-20).** 배치는 운영자 지정 — 1행: 룰렛·카레이싱·브롤런(간판 3종) / 2행: 주사위·사다리·빙고 / 3행: 팀 뽑기·**레트로 타일**·(여유 1칸). 레트로는 별도 스트립이 아니라 그리드 안 8번째 타일이다(슬레이트 색 = 입구 신호, data-game-id 없음 → 런치 다이얼로그 없이 /arcade/ 직행). 여유 칸은 **채우기 위해 채우지 말 것**.
- 브롤런 승격 근거: 운영자 감 — 재미 면에서 카레이싱보다 끌린다. 검색 유입은 랜딩 클러스터(race-picker 등)가 홈 노출과 무관하게 담당하므로 카레이싱도 홈에 남는다. **홈 타일과 SEO 클러스터는 독립**이다
- 브롤런 타일에는 `isAdv` → ⚠️ 미니 배지 (교실·가족 사용자 대상 정직한 고지)
근거: 경쟁 사이트 9종(wheelofnames·pickerwheel·pickerspin 외) **전원이 휠+팀+주사위+빙고
스위트를 이미 갖고 있다**. 즉 스위트는 차별점이 아니라 진입 요건이다. 차별점은
**카레이싱(순위를 레이스로 보여주는 도구 — 경쟁사 전무)** 과 사다리(한·일 고유 수요)이고,
그 둘을 6칸에 넣기 위해 로또·Brawl Run 을 `/arcade/` 로 내렸다. 6칸을 늘리면
주제 집중이 흐려지고 이 사이트의 유일한 SEO 레버가 사라진다.

**타일 규칙 (2026-08-19 2차 개편 — 되돌리기 금지).**
- **전 화면 3열 고정 (2026-08-20).** 세로 폰도 3열 — 운영자 결정. 타일이 108px 로 작아지는 대신 clamp 최소값을 낮춰 비율 유지. 폴더블 접힘(≤339px)에서는 설명 줄을 숨긴다(두 줄이 물리적으로 안 들어감)
- **정사각 타일 하나로 통일.** 화면폭별 비율 분기를 두지 않는다. 320px(146px 카드)부터 4K(408px)까지 아이콘·이름·설명이 다 들어가는 것을 실측 확인했다
- **크기는 카드 폭 기준(`cqw`)** — 아이콘 36cqw, 이름 13cqw, 설명 8.5cqw. 화면폭(`vw`)으로 잡으면 열 수가 바뀌는 지점에서 비율이 깨진다(768px 3열에서 아이콘이 카드의 43%를 먹던 문제). `@supports` 로 감싸고 vw 폴백을 앞에 둔다
- **세로가 짧으면 카드를 눌러 찌그러뜨리지 말고 그리드 폭을 줄인다.** 정사각 비율이 유지된 채 한 화면에 들어온다. 940/800/700/640px 4단계
- **2026-09-25 B안: 카드에는 아이콘 + 이름만.** "언제 쓰는가" 한 줄(`.game-desc`)은 DOM 에 남기되 시각적으로 숨기고, PC(hover 가능)에서는 마우스오버·포커스 시 게임색 테두리 툴팁(`.lp-tile-tip`)으로 보여 준다. 폰은 설명 없음. 이전 규칙: 카드 내용은 **아이콘 + 이름 + "언제 쓰는가" 한 줄**뿐이다. PLAY 배지는 카드 전체가 버튼이라 중복이고 글자만 늘린다
- **2026-09-25 균일 최대 맞춤(`lpFitTiles`, public/index.html)** — 고정 비율 대신 JS 가 '지금 언어·폭'에서 9장 공통으로 ① 이름이 안 잘리는 최대(하한 12.5px) ② 설명 한 줄 우선·안 되면 두 줄(하한 9.9px) ③ 남는 세로 전부 아이콘(카드 62% 상한, 50% 미만이면 글자 상한을 낮춰 재계산). 하한은 이전 고정값이라 어떤 언어도 예전보다 작아지지 않는다. 폰은 좌우 8px·간격 6px·패딩 5px. 아래 cqw 비율은 스크립트 실패 시 폴백
- **비율은 아이콘 33% : 이름 10.5cqw : 설명 7cqw.** 이름을 13cqw 로 뒀더니 271px 카드에서 27px 가 되어 아이콘 대비 과했다
- **아이콘 = "레트로 장난감 진열장" 9종 한 벌 (2026-09-24).** `scripts/blender/tiles_toybox.py` 한 스튜디오에서 찍은 코팅 플라스틱 장난감 + 잉크 외곽선 → `scripts/build_tiles.py` → `public/assets/tiles/toy-<id>.webp`. **한 종만 이모지·SVG 로 되돌리거나 다른 화풍을 섞지 말 것** — 통일감이 이 개편의 목적이다. 새 타일은 같은 스크립트에 장난감 함수를 추가한다
- **타일 이미지는 srcset 축소판으로 받는다 (2026-10-02 CWV).** `build_tiles.py` 가 560px 원본과 함께 `tiles/s160·s256·s384/` 를 만든다. 홈(`TOY`·분류 버튼)·`/arcade/` 가 `srcset`+`sizes` 로 화면에 맞는 것만 받는다 — 모바일 홈 첫 화면 타일·분류 이미지가 ~490KB → ~150KB. **타일 webp 를 다른 방법으로 바꿨다면 `python scripts/build_tiles.py --sizes`** 를 꼭 다시 돌릴 것(축소판이 옛 그림으로 남는다). `sizes` 상한(폰 96px·그 외 184px)은 lpFitTiles 아이콘 상한(176px×호버 1.04)에서 나온 값이라, 아이콘 상한을 키우면 같이 키운다
- **게임마다 고유 색**(`GAME_TINT` → 인라인 `--tile-rgb`). 카드 상단 광량·아이콘 글로우·액센트 라인·호버 테두리가 전부 이 값을 쓴다. 회색 타일 6개가 나란한 것보다 살아 보이고, 색 자체가 게임의 표시가 되어 재방문 시 글자를 안 읽고 찾는다. `color-mix` 대신 RGB 3값 + `rgba()` 를 쓰는 이유는 구형 웹뷰 호환
- **`.header` 에 `width:100%` 를 빼지 말 것.** flex 아이템이라 콘텐츠 폭으로 줄어들고, 그러면 도움말 `?` 버튼의 `right:0` 이 화면이 아니라 **로고 글자 끝** 기준이 되어 글자 위에 겹친다(2026-08-19 실제 버그)

**홈 본문은 접는다 (사용자 원칙).** 운영자가 반복해서 밝힌 선호: *"글자가 과도하게 많은 걸 안 좋아해. 너무 장황한 건 사람들이 절대 안 좋아한다."* 2026-08-19 1차 개편에서 넣은 영어 850단어가 정확히 그 문제였다. 지금은:
- 펼쳐진 글 = 리드 한 문장뿐. 나머지는 `<details class="lp-fold">` 3개와 접히는 FAQ 6개
- 닫힌 상태에서 화면에 보이는 글자 ≈ 190자
- 상세는 헤더의 `?` 버튼 → 도움말 시트. **문장이 아니라 키워드 3개**로 적는다 (`HELP_TAGS`)
- 구글은 아코디언 안 콘텐츠를 정상 색인하므로 FAQPage 1:1 대응은 유지된다

### 숨긴 게임 — 운영자가 물으면 바로 답한다 (2026-12-25)

운영자가 '숨김 게임'을 물으면 **`python scripts/hidden-games.py`** 를 돌려 나온 그대로 답한다(실제 사이트까지 볼 때는 `--live`). 표는 그 파일의 `TABLE` 한 곳뿐이다. 지금은 셋 — 10분 사건부 · 델타-브이 · 스페이스-Z: 은하 개척(딸린 방 「링크 워」 포함).
- 숨김 = 홈 `LP_CATS`·`/games/`·`/arcade/`·초대와 따라가기(`lpGames.js` 의 `later:true`)·sitemap·llms.txt 에서 빼고 페이지는 noindex. 파일은 지우지 않고, 주소를 직접 치거나 이미 받은 링크로는 열린다
- **운영자가 말하기 전에는 어느 목록에도 다시 넣지 말 것.** 숨기거나 되살릴 때 고치는 곳 아홉 군데는 그 파일 머리말에 있고, 표와 목록이 어긋나면 명령이 실패한다(종료 1)
- 그래서 홈의 미션게임 분류에 라이브 퀴즈 하나만 남았고, 같은 날 운영자가 그 단추를 빼라고 했다(위 '메인 = 4분류 버튼')

### 언어 정책 (2026-08-19)

| 등급 | 언어 | 실체 |
|---|---|---|
| **SEO 투자** | en(기본) · es · pt · ja · ko | 실제 경로 페이지 + 상호 hreflang + 번역 본문 |
| UI 만 | zh de fr ru ar hi th id vi tr gb | I18N 번역은 유지, hreflang·색인 대상 아님 |

- **영어가 canonical.** 홈의 가시 본문·FAQ 는 영어 고정이며 UI 언어 전환에 따라 바뀌지 않는다 — FAQPage 스키마와 1:1 대응이 깨지면 안 되기 때문
- **중국어·힌디어를 뺀 이유**: 사용자 수는 크지만(8.9억/1.9억) 중국 본토는 구글이 차단돼 구글 SEO 로 도달 불가, 인도권은 유틸리티 도구를 영어로 검색한다. 국가별 AdSense RPM 격차가 10배 이상이라 도달 가능성 × RPM 으로 우선순위를 잡았다
- **`?lang=` hreflang 을 다시 만들지 말 것.** 2026-08-19 에 108개를 제거했다. canonical 이 쿼리 없는 URL 을 가리키는 상태에서 `?lang=xx` 를 alternate 로 선언하면 구글이 전부 버린다 — 16개 언어 전부 SEO 가치 0 이었다. 언어 페이지가 필요하면 **실제 경로**를 만든다
- 홈을 고치면 `python scripts/gen-lang-home.py` 를 다시 돌려야 언어판이 따라온다. 이 스크립트가 언어판의 FAQ 스키마까지 화면에서 다시 만든다 — 2026-12-18 이전에는 `sync-faq-schema.py` 를 따로 이어 돌려야 했고, 한 번 빠뜨려서 네 언어 홈이 **화면은 현지어인데 FAQ 스키마는 영어**인 채로 배포돼 있었다(검사가 도구 30장만 봐서 아무도 몰랐다)

### 게임 — 친구들과 함께 쓰는 작은 도구

- **목적**: 친구·동료와 내기·벌칙·역할 정하기, 또는 잠깐의 시간 떼우기
- **두 카테고리**
  - **행운/뽑기 (핵심 정체성)** — 룰렛, 팀뽑기, 주사위, 빙고, 카레이싱, 사다리. 결정·내기·벌칙 도구
  - **레트로 액션 (부가)** — `/arcade/` 뒤. 스네이크, 닷 러너, 테트로미노 쌓기 등. 기록 갱신·심심풀이
- **원칙**
  - 모든 게임은 **로그인 없이 즉시 플레이 가능**해야 한다. 로그인은 소셜/멀티플레이 기능에만
  - 모바일 우선(세로 폰), 데스크탑·태블릿은 확장
  - 한 게임 = 한 HTML 파일 (inline CSS/JS, 자가완결). 게임 간 의존성 만들지 말 것

### 상표 주의 (2026-08-18 중립화 · 2026-09-25 테트로미노 개명)

레트로 아케이드 2종은 상표를 피해 중립 명칭을 쓴다. **되돌리지 말 것.**

| 디렉토리(식별자) | 표시명 |
|---|---|
| `games/pacman/` | 닷 러너 / Dot Runner |
| `games/tetris/` | 테트로미노 쌓기 / Tetromino Stack (2026-09-25 블록 스택에서 개명) |
| `games/brick/` | 벽돌깨기 / Brick Breaker (장르 일반명 — 개명 없음) |
| `games/glory-racing/` | Brawl Run / 브롤 런 |
| `games/starship-lander/` | 로켓 착륙 / Rocket Lander (2026-12-24 개명 — 옛 표시명은 실제 회사의 로켓 이름이었다. 폴더·`gameKey`·`lp_lander_*` 는 그대로) |

**원작 연상 + 비침해 이름 (2026-09-25, 운영자 요청).** 원작이 떠오르되 상표는 피한다.
- 테트리스 계열: **`tetromino`(정사각형 4칸 조각)는 1953년 솔로몬 골롬의 수학 용어**라 일반명이다. TTC 의 등록상표는 `TETRIS`·`Tetrimino`(i 철자)이고, Google Play 에 'Tetromino' 제목 앱이 다수 있다. 그래서 이름에 테트로미노를 쓰되 **`TETRIS`·`TETRIMINO`·`-tris` 어미·중국어 `俄罗斯方块`(Tetris 공식 중국어명)은 절대 금지**. TTC 는 이름이 아니라 **외관(trade dress)** 으로도 이긴다(Tetris v. Xio, 2012) — 이름과 별개로 공식 색·로고·음악을 베끼지 말 것
- 벽돌깨기 계열: `Breakout`(아타리)·`Arkanoid`(타이토) 금지, `Brick Out` 도 Breakout 과 혼동 위험이라 금지. `Brick Breaker`·벽돌깨기·ブロック崩し·打砖块·Casse-briques 는 장르 일반명이다
- 16개 언어 표시명은 각 게임 i18n 표(`TETRIS_I18N.gameTitle`, `BRICK_I18N.title`)가 원천

**`UFC RUN` 은 절대 쓰지 말 것** (2026-08-19 검토). Zuffa(UFC)는 유비소프트를 상대로
게임 이름도 아닌 **패키지 뒷면의 "Ultimate Fighting" 문구 한 줄**을 두고 소송했고
유비소프트가 합의·패키지 변경했다. 세 글자를 게임명에 직접 쓰는 건 그보다 명백하다.
반면 **폭력성 표기 자체는 문제없다** — AdSense 는 2023-08 정책 개정으로 게임플레이
영상에 폭력성 예외를 뒀고, 현재 제한 대상은 고문·성폭력·미성년자/실존인물 대상·차별
기반 폭력뿐이다. 그래서 Brawl Run 은 이름만 중립화하고 `⚠️ 만화적 몸싸움 연출 포함`
고지를 title 아래(`.lp-advisory`)와 meta description 에 남겼다 — 호기심 유발 + 정직한 고지.

- 표시명(title·og·h1·i18n `gameTitle`/`subtitle`·설명문)은 16개 언어 전부 중립화됨 — `scripts/neutralize-trademarks.py` (멱등)
- **내부 식별자는 절대 바꾸지 말 것**: `gameKey:'tetris'`, `tetris_leaderboard` RPC, CSS 클래스, URL 슬러그 → 바꾸면 Supabase 리더보드와 기존 공유 링크가 깨진다

---

## Commands

- 로컬 개발 서버: `python server.py` (또는 `start.bat`). `public/` 을 `http://localhost:8080` 에 서빙. `HOST`/`PORT` 환경변수 override
- 의존성: `pip install -r requirements.txt` (Flask만)
- **HTML 또는 공용 JS/CSS 를 건드린 커밋 전 반드시**: `bash scripts/bump-cache.sh` (아래 Cache policy 참조)
- 빌드·번들러·린트·테스트 없음. 프로덕션은 Cloudflare Pages 가 정적 파일로 서빙하고, `server.py` 는 로컬 미리보기 전용이며 Pages 라우팅(디렉토리 → `index.html`)을 그대로 흉내 내야 한다

### SEO·다국어 도구

- `python scripts/verify-clusters.py` — **변경 후 필수 게이트.** 30 페이지 + 홈 5장 전수 검사
- `python scripts/gen-lang-home.py` — 언어 홈 4종 생성 + 그 FAQ 스키마 (홈을 고치면 반드시 다시 돌릴 것)
- `python scripts/gen-landing.py` / `gen-landing-i18n.py` — 도구 랜딩 en / es·pt·ja
- `python scripts/fix-page-lang.py` — 게임 본체의 `<html lang>`·`og:locale`·hreflang 정합화 (멱등)
- `python scripts/sync-faq-schema.py` — FAQPage 스키마를 화면에서 재생성 (멱등)
- `python scripts/gen-sitemap.py` — sitemap 생성 + 등록 URL 파일 존재 검증

### 게임 콘텐츠 도구

- `python scripts/inject-game-about.py` — 게임 하단 가시 SEO 콘텐츠(`lp-game-about` 섹션) + FAQPage 스키마 주입 (멱등, 펜스 `<!--lp-game-about:start/end-->`). 새 게임에 콘텐츠를 붙일 때 `CONTENT` 딕셔너리에 항목 추가
- `python scripts/neutralize-trademarks.py [--dry-run]` — 상표성 표시명 중립화 (멱등)
- `python scripts/gen-og-games.py` / `gen-og-main.py` — 게임별·사이트 대표 OG 이미지 생성

---

## Architecture

**Static multi-page site, no framework.** 모든 게임은 `public/games/<name>/index.html` 에 자가완결 HTML(inline CSS+JS, 자체 `<head>` SEO 블록)로 존재한다. 게임끼리 독립을 유지할 것 — 공용 번들러나 게임 간 import 를 도입하지 말고, 복붙이 의도된 패턴이다(한 게임을 고쳐도 다른 게임이 깨지지 않게).

현재 게임 17종: `bingo` `brick` `burger` `car-racing` `dice` `dodge` `glory-racing`(Brawl Run) `ladder` `lotto` `lucky-merge` `pacman`(닷 러너) `quiz` `roulette` `snake` `starship-lander` `team` `tetris`(테트로미노 쌓기). 이 중 **메인 6종**(roulette·team·dice·bingo·car-racing·ladder)만 홈에 노출되고 나머지 11종은 `/arcade/` 뒤에 있다.

**도구 랜딩.** 게임 본체(`/games/<id>/`)의 가시 콘텐츠는 한국어라 영어·스페인어·포르투갈어·일본어 검색에는 잡히지 않는다. 랜딩은 게임을 iframe 으로 임베드하고 그 언어의 콘텐츠 + FAQ 스키마를 얹는다. **게임 본체는 수정하지 않는다.**
- 영어 6종 — `scripts/gen-landing.py`. 기존 3종(wheel-spinner·team-generator·dice-roller)은 손으로 쓴 콘텐츠라 재생성하지 않으며, 스크립트의 `ALL` 목록만 상호 링크에 쓰인다
- es·pt·ja 18종 — `scripts/gen-landing-i18n.py` + 언어별 콘텐츠 모듈 `landing_content_{es,pt,ja}.py`
- 분량: en 848~942단어 / es 575~732단어 / pt 542~716단어 / ja 1,229~1,765자
- **집필 원칙은 게임 콘텐츠와 동일 — 정보 이득.** 조작 설명("이름 넣고 버튼 누르기")은 경쟁 사이트에 전부 있다. 빙고 75볼/90볼 밴딩 차이와 콜 수 분포, 레이스의 n! 순열, 사다리의 전단사(bijection) 성질처럼 **이 페이지에서만 얻는 내용**을 넣는다
- **기계 번역이 아니다.** 각 언어권에서만 의미 있는 맥락을 넣는다 — 일본어판 사다리의 아미다(阿弥陀) 유래와 忘年会 빙고, 포르투갈어판의 festa junina, 스페인어판의 90볼 관행

**내부 링크.** 랜딩끼리만 링크하면 홈에서 들어가는 경로가 0이 되어 사실상 고아 페이지가 된다(2026-08-19에 실제로 그 상태였다). 각 언어 홈 본문에 `ul.lp-seo-links` 로 그 언어의 도구 6개를 텍스트 링크한다. **게임 카드는 게임 본체를 그대로 가리킨다** — 도구 사이트에서 플레이까지 클릭을 늘리면 안 된다.

**홈 가시 콘텐츠 (`lp-home-seo`).** 2026-08-19 이전 홈은 본문 텍스트가 사실상 0 인데 **FAQPage 스키마만 달려 있었다** — 화면에 없는 Q&A 를 스키마에 넣는 건 구글 구조화데이터 정책 위반이다. 지금은 스키마와 1:1 대응하는 `<dl class="lp-seo-faq">` 를 실제로 렌더하고, 영어 850단어 본문(도구별 용도·왜 보이는 추첨이어야 하는가·공정성 수학·사용 상황)이 붙어 있다. **스키마만 늘리고 화면을 안 늘리는 변경을 하지 말 것.**

**`lp-game-about` 는 반드시 한 화면 아래에서 시작해야 한다 (2026-08-19 사고).** 게임 UI 가 거의 전부 `position:fixed/absolute` 라 **문서 흐름 높이가 0** 인 페이지가 많다. 그대로 두면 이 섹션이 `top:0` 에서 시작해 **게임 화면 위에 겹쳐** 보인다 — 17종 전부 그 상태였다(실측 aboutTop 0~734px). 조치 3종을 함께 유지할 것:
- 인라인 스크립트가 `margin-top` 을 런타임에 계산한다. CSS 의 `100dvh` 는 폴백이며, 게임이 이미 흐름 높이를 가지면 0 이 되어 빈 화면이 생기지 않는다
- **마진 상쇄 2패스 보정 필수.** 인접 형제와 margin 이 상쇄되면 계산한 만큼 안 내려간다(car-racing 에서 8px 모자랐다). 위치를 다시 재서 모자란 만큼 더한다
- `z-index:9100` + 불투명 배경 + 전체 폭. 게임 고정 UI 최대치가 9040(전체화면 버튼)이라 그 위여야 스크롤해서 읽을 때 글자 위에 UI 가 안 뜬다. 폭 제한은 `.lp-about-inner` 로 옮겼다 — 배경이 가운데만 덮으면 좌우로 게임이 비친다

**`/arcade/` 도 `luckyplz_lang` 을 따른다.** 영어 고정이라 메인에서 고른 언어가 여기서 끊겼다(2026-08-19). 지금은 `data-i18n` / `data-i18n-html` 마커 + 인라인 번역표(5개 언어)로 전환한다.
- **HTML 원문은 영어로 둔다.** canonical 이 영어 한 장뿐이라 크롤러가 보는 것은 영어여야 한다. 전환은 사용자 화면에서만 일어난다
- `/games/`(한국어 전용 목록)로 가는 nav 링크는 **한국어일 때만** 유지하고 나머지 언어는 홈으로 보낸다 — 영어 사용자가 눌러서 한국어 페이지에 떨어지면 안 된다
- 게임 본체의 `<html lang>` 은 UI 언어를 따라가지 **않는다**. 색인되는 본문(`lp-game-about`)이 한국어이고 클러스터의 ko 멤버로 선언돼 있어, UI 선호로 바꾸면 hreflang 과 신호가 충돌한다

**게임 UI 언어는 `luckyplz_lang` 을 따른다.** 메인에서 고른 언어가 게임에서 깨지면 안 된다. 2026-08-19 전수 검사에서 17종 전부 어딘가 한국어가 남아 있었다.
- 공통 `← 홈` 은 17개 파일에 각각 하드코딩돼 있었다 → `siteFooter.js` 의 `lpLocalizeHome()` 이 일괄 처리한다. **게임 파일마다 고치지 말 것** — 새 게임에서 또 빠진다
- 게임별 i18n 테이블에 키가 없거나 함수 안에 한국어가 박힌 자리는 `public/js/lpGameText.js` 가 표시 문자열만 바꾼다(게임 페이지에서만 로드). 텍스트 노드 맵 + HTML 블록 맵 2종이며, **HTML 맵이 먼저** 돌아야 한다(텍스트 맵이 먼저 돌면 키의 낱말이 이미 번역돼 매칭이 깨진다)
- **게임 HTML 을 직접 고칠 때는 반드시 대상 테이블 구간을 좁혀라.** car-racing 에는 `I18N` 과 `SHARE_I18N` 이 같은 모양으로 있어, 문서 전체를 대상으로 치환했다가 공유 다이얼로그 제목을 덮어썼다
- 검사 방법: 각 언어로 게임을 열어 `.lp-game-about` 밖의 **보이는** 텍스트 노드에 한글이 있는지 본다. 한국어일 때는 원문이 남아 있어야 정상이다
- **처음 온 사람은 기기 언어로 열린다 (2026-12-25).** 저장된 언어가 없으면 `lpI18n.js` 를 쓰는 아케이드 게임 열 개가 통째로 영어로 열려서(루도·프리즘 헥스·윷놀이는 홈·도움말 단추만), 홈을 거치지 않고 링크·검색으로 바로 들어온 한국 사람이 영어 화면을 봤다. 지금은 `scripts/bump-cache-helper.py` 의 `first_lang()` 이 모든 게임·`/arcade/` 페이지 머리(빌드 스탬프 바로 뒤)에 한 줄을 넣어, 기기 언어 가운데 우리가 가진 첫 말을 `luckyplz_lang` 에 적는다. 게임 스크립트보다 먼저 돌아야 해서 인라인이고, **새 게임은 따로 할 일이 없다**(bump 가 넣는다). 이미 고른 말과 `?lang=` 이 먼저다. 이날부터 `/ops/` 의 '사이트 언어'에는 고른 말과 기기 언어가 섞여 있다
- **`LpI18n.T(key, 게임 표)` 는 `표[말] → 표.en → 공용 표` 순서다.** 공용 표에 있는 낱말(`score` `best` `level` `lines` `time` `pause` `resume` `restart` `home` `gameOver` `myBest`)을 게임의 `en` 에 넣으면 다른 언어가 모두 영어로 떨어진다
- 점수판·단추 이름은 그 언어로 쓴다. 영어로 남기는 것은 놀이 중의 짧은 외침(`READY!` `COMBO`)·키 이름·고유 이름뿐이다. `<html lang>` 이 늘 `ko` 라 `:lang(ko)` 로는 한국어 화면을 가릴 수 없다 — 한국어일 때만 붙는 `ui-ko` 표시로 낱말 가운데 줄바꿈(`word-break:keep-all`)을 막는다. 글꼴을 `'JetBrains Mono',monospace` 로만 적으면 한글이 윈도에서 거친 글꼴로 떨어진다 → 뒤에 `'Noto Sans KR'` 을 잇는다
- 처음 온 사람 눈으로 보기: `node scripts/firstplay/first_visit.mjs <칸> ko-KR,ko <게임,…> 360x640 <사진 폴더>` — 저장된 말·남은 영어(다른 말이면 남은 한글)·사진

**게임 페이지 가시 콘텐츠 (`lp-game-about`).** 게임 페이지는 풀스크린 캔버스라 텍스트가 거의 없었고(61~115단어), 이는 검색 랭킹·AdSense 심사 양쪽에서 치명적이었다. 그래서 게임 하단에 사용법·원리·팁·활용사례·FAQ 를 담은 섹션을 붙인다.
- **숨김 텍스트가 아니다**: `html,body{overflow:hidden}` 은 `@media(min-width:900px)` 안에만 있어, 모바일에서는 정상 스크롤로 도달한다. 구글은 모바일 우선 색인이므로 이 콘텐츠를 정상적으로 읽는다. 과거의 `left:-9999px` 방식(가이드라인 위반)은 이미 제거됐고 되살리면 안 된다
- **17종 전부 적용 완료 (2026-08-18)**. 실측 가시 텍스트 610~773단어로 2026 thin 기준(600)을 전 게임이 통과
- 콘텐츠는 파일 비대화를 막으려 분리 보관: 1차 4종은 `inject-game-about.py` 내부, 아케이드 6종은 `game_about_content_2.py`, 레이싱·우주·퀴즈·주사위 6종은 `_3.py`, 600단어 보강 블록은 `_4.py`(`EXTRA_BLOCKS`). 메인 스크립트가 전부 병합
- **집필 원칙 — 정보 이득(Information Gain)**: 조작법 나열은 다른 사이트에도 다 있어 2026 기준으로는 저품질 판정을 받는다. 각 게임의 역사·수학·전략 원리처럼 **이 페이지에서만 얻는 내용**을 반드시 넣는다 (예: 스네이크의 해밀턴 순환, 테트로미노 쌓기의 7-백 시스템, 주사위 두 개의 합 분포, 착륙의 수어사이드 번)
- 새 게임 추가 시: `game_about_content_4.py` 뒤에 이어 붙이거나 `_5.py` 를 만들어 같은 방식으로 등록

**Hosting & deploy.** 저장소 `JunpiterK/luckyplz`, Cloudflare Pages 프로젝트 `luckyplz` 가 `main` 을 자동 배포(빌드 출력 디렉토리 `public`). `public/_headers` 가 캐시 규칙을 통제 — HTML·`/games/*`·`/js/*` 는 `no-cache` 로 즉시 반영, `/assets/*` 와 `*.mp3` 는 1주 캐시.

**Cache policy — 3중 에어백 (커밋 전 필독).** 모바일 브라우저(Chrome Android, 삼성인터넷, 구형 iOS Safari)는 HTML 과 동적 주입 `<script>` 에 대해 `no-cache` 헤더를 반복적으로 무시한다. **HTML 또는 `public/js/` 하위를 건드린 커밋 전에는 반드시 `bash scripts/bump-cache.sh`** 를 돌린다. 세 층이 한꺼번에 갱신된다:

1. **`?v=<stamp>` 쿼리 재작성** — 모든 공용 JS 참조(`/js/*.js`)와 `siteFooter.js` 내부의 동적 주입까지. URL 자체를 바꿔 헤더를 무시하는 캐시 층도 새 리소스로 인식하게 한다
2. **`/build.json` 등대** — `{"v":"<stamp>"}` 한 줄. `Cache-Control: no-store` 로 서빙되며 모든 페이지로드가 fetch 한다. "지금 라이브 빌드가 뭔지"의 단일 진실원천
3. **인라인 build-check `<script>`** — 모든 HTML `<head>` 에 `<!--lp-build-check:start/end-->` 펜스로 박힌다. HTML 에 baked 된 버전과 `/build.json` 을 비교해 불일치면 `_b=<live>` 쿼리를 붙여 하드 리로드. `sessionStorage` 로 stale 버전당 1회만 리로드하므로 루프가 없다

`public/_headers` 는 별도로 `/*.html`·`/`·`/games/*`·`/js/*`·`/build.json` 을 `no-store, no-cache, must-revalidate, max-age=0` 으로 서빙한다. 방문자 간 유지돼야 하는 유일한 상태는 localStorage(저장 그룹·프리셋·닉네임·게임 기록)뿐이다.

**Cache policy — 운영 규칙 (대규모 작업 시 필독).** 위 3중 장치는 단순화 금지. 2026-05-26 사고 이후 바뀐 것은 **실행 빈도**다. 스크립트는 매 호출마다 2,000개 이상 HTML 의 빌드 스탬프를 재작성하므로, 하루에 4번 돌렸다가 ~225개 파일 수정 커밋이 연속 4개 생기며 GitHub 자동 어뷰징 탐지에 계정이 일시 정지됐다.

1. **커밋당이 아니라 세션당 1회.** 여러 파일을 고칠 때는 전부 쓴 뒤 마지막에 한 번만 돌리고 한 번만 커밋한다
2. **대규모 작업은 1~2 커밋으로.** 잘게 쪼개 여러 번 푸시하지 말 것
3. **불가피하게 여러 대형 커밋이 필요하면 푸시 사이에 30분 이상** 둔다
4. `remote: Your account is suspended` 가 보이면 루프 재시도 금지. ~30분 대기 후 작은 fetch 로 확인

**Removed URLs (410 Gone).** 2026-08-18 분리로 사라진 `/blog/*`·`/tools/*`·`/labs/*`·`/all*`·`/unsubscribe/*` 는 **410 Gone** 을 반환한다. 404 로 오래 방치하면 크롤 예산과 품질 평가에 불리하므로, 의도적 제거임을 알려 색인에서 빠르게 내리기 위함이다. 콘텐츠가 다른 도메인에 다시 올라가면 그때 301 로 교체한다. 410 은 `public/404.html` 을 본문으로 쓴다.
- **410 은 Pages Function 이 낸다** — `functions/_gone.js` + 그 옆 다섯 폴더(`blog` `tools` `labs` `all` `unsubscribe`)의 `[[path]].js`. 410 한 번이 Functions 호출 1건(무료 한도, `/api/p` 와 같은 주머니)이다. `_middleware` 로 합치지 말 것 — 모든 요청이 한도를 쓴다
- **`public/_redirects` 의 두 함정 (2026-12-07 확인).** ① 받는 상태 코드는 200·301·302·303·307·308 뿐이고 **다른 코드 줄은 경고 없이 버려진다** — 410 줄이 2026-08 부터 넉 달 동안 무시돼 옛 경로가 그냥 404 였다. ② `/x/* /x/index.html 200` 처럼 목적지가 `/index(.html)` 로 끝나는 와일드카드 줄은 '무한 루프'로 버려진다 — 프로필 주소 `/u/<닉네임>` 이 같은 이유로 404 였다(목적지를 `/u/` 로 고침)
- `_redirects` 나 위 함수를 고치면 `node --test scripts/removed-routes.test.mjs`, 배포 뒤에는 `LP_DEPLOY_URL=https://luckyplz.com` 을 붙여 실제 응답까지 본다. **"규칙을 적었다"와 "운영에서 그렇게 응답한다"는 다르다** — 로컬 `server.py` 는 따로 흉내 낸 것이라 운영 문제를 못 잡는다

**자리 비움 처리 — 전화·앱 전환·다른 창 (2026-12-03, [docs/stability/LIFECYCLE_AUDIT_2026-12-03.md](docs/stability/LIFECYCLE_AUDIT_2026-12-03.md)).** 기준은 오프로드(1인 시계 정지·blur 감지·입력 리셋·소리 정지·멀티 자리비움 유예). 공용 장치 3개:
- **소리 가드** — 게임 31종 `<head>` 의 `<!--lp-away-guard:start/end-->` 펜스(원천 `scripts/lp_away_guard.js`, `python scripts/inject-away-guard.py` 로 인라인, 멱등·`--check`). 숨김·일시정지 창 동안 WebAudio 는 스피커 앞 게이트 게인 0, HTMLAudio 는 멈췄다 되살림, iOS 통화 뒤 'interrupted' 문맥은 다음 터치에 resume. `ctx.suspend()` 로 바꾸지 말 것 — 숨은 동안 타이머가 예약한 소리가 재개 순간 한꺼번에 터진다. 게임 스크립트보다 먼저 실행돼야 해서 인라인이다. **새 게임은 주입 스크립트를 다시 돌린다.** 오프로드는 자체 처리라 제외
- **`lpAutoPause`** — 1인 조작 게임은 `LpAutoPauseQ` 에 등록. 숨김·freeze·창 blur(페이지 안 클릭 직후 300ms 의 blur 는 confirm·공유 시트라 무시)에 멈추고, 창이 떠 있는 동안 `LpAway.hold('pause')` 로 소리를 막는다. 창이 막 뜬 0.5초 안에 닿은 손길은 '게임 홈·전체 홈·모든 게임·그만하기'로 치지 않는다(판을 치던 손이 걸려 나가던 것, '계속하기'는 받는다). 등록할 때 `anywhere: true` 를 주면 창 글자를 눌러도 이어진다 — 제 일시정지 화면도 아무 데나 눌러 이어 가는 게임만
- **`lpRoomsCore` 경기 중 숨김 좌석** — 마지막 hb 가 '숨김'이면 60초(`TM.awayPlay`)까지 'away', 넘으면 'off'(그 뒤 턴 커널이 8초 뒤 봇 대행). 보이던 좌석은 기존대로 20초. 숨김 hb 로는 되살리지 않고 보이는 hb 가 와야 'on'. 하네스 `node scripts/mp/away_grace.test.mjs`
- 남은 운영자 판단: 레이스 커널(`lpRoomsRace`) 숨김 즉시 종료에 짧은 유예를 줄지, 경기 중 방장 60초 유예·방장 넘김(지금 오프로드 전용)을 일반화할지

**친구 따라가기 — 게임별 기준 (2026-12-05, 새 멀티 게임 필수).** 메신저의 `따라가기` 버튼은 "친구가 있는 방에 지금 들어가는 게 의미가 있는가"를 게임마다 다르게 판정한다. **기준의 원천은 `public/js/lpGames.js` 의 `mp.follow`(FOLLOW 표) 한 곳**이고, 판정은 순수 함수 `LpGames.followMode()` — 방 코어(`Room._followMode`)·방장 hello(`fo`)·입장 직전 재검사(`_handleJoin`)가 전부 이 함수를 쓴다.
- 결과 4가지: `play` 자리에 앉는다 · `bot` 봇 자리를 이어받는다 · `watch` 관전 · `next` 지금 판을 보며 다음 판에 낀다. 그 밖은 버튼이 안 켜진다
- 공통 전제(완화 금지): **공개 방** · 잠금/승인/PIN 없음 · 정원 여유 · 방장 연결 정상 · 카운트다운 중 아님. 친구의 친구가 초대 전용 방에 들어오는 길을 열지 말 것
- 묶음: 추첨(언제든 같이 보기) · 빙고(진행 중 관전) · 풍선(다음 판) · 점수 레이스(남은 2분 이내만 다음 판 대기) · 봇 보드(봇 자리 이어받기, 없으면 관전) · 2인 대국·구미(관전) · 오프로드(대기실만) · 레거시(dodge·quiz·허브 — 지원 안 함)
- **새 멀티 게임은 설계 단계에서 이 기준을 정한다.** 판단 질문 3개: ① 늦게 온 사람이 앉을 수 있나 ② 못 앉으면 볼 게 있나(관전 화면·숨은 정보) ③ 다음 판까지 얼마나 기다리나. `mp.follow` 없이 등록하면 `LpGames.followIssues()` 가 잡고 `node scripts/mp/follow_policy.test.mjs` 가 실패한다 — 이 테스트의 `EXPECT` 표에도 한 줄을 넣어야 통과한다(표가 곧 명세)
- 기준을 바꾸면 같은 테스트의 판정표를 같이 고친다. 실제 입장 검증은 `node scripts/mp/follow_modes.test.mjs`
- 친구 목록에는 모드가 안 보인다(DB 에 방 코드만 있음). 모드는 누르는 순간 방장의 서명된 응답으로 확인해 안내한다 — 목록에 모드를 보이려면 SQL 마이그레이션이 필요하다

**유저 관리 1단계 (2026-12-05, SQL 은 운영자 수동 적용 — [docs/OPERATOR_SQL_2026-12-05.md](docs/OPERATOR_SQL_2026-12-05.md), 적용 순서 1→2→3 고정).**
- **닉네임** — 계정당 1개·전역 유일. 키는 `profiles.nickname_key` = `lower(NFKC(nickname))`(생성 컬럼+유니크 인덱스). 한 문자권(라틴·키릴·아랍·데바나가리·태국·한글·한자+가나는 한 가족)+숫자·`_`·`-`, 2~20자, 공백·이모지·보이지 않는 문자 불가. **한 문자권 규칙의 원천은 `nickname_script_state()`(SQL)와 `LP_NICK_FAMILIES`(`supabase-config.js`) 두 곳 — 같이 고칠 것.** 쿨다운: 첫 변경 무료, 이후 30일 1회, 바꾼 이름은 30일 보류(이전 주인만 되찾기), 강제 변경은 보류·쿨다운 없음. 중복은 먼저 만든 계정이 유지, 나머지는 `Player<번호>` + `nickname_needs_change` → 접속 시 설정 화면으로 보낸다. 에러 코드 `nickname_invalid|mixed_script|reserved|taken|held|cooldown:<초>`. **`2026-12-04-player-battle-tags.sql`·`redeploy-auth-security.sql` 은 이후 재실행 금지**(옛 함수가 되살아남)
- **방 접근 `friends` ('친구에게 열기')** — 방 만들기 4번째 선택지(제목·PIN 없음). 목록에는 안 나오고 방장의 수락된 친구만 따라가기로 들어온다. 손님은 자기 친구에게 방을 노출하지 않는다(`friendJoinable()` 은 방장만). 추첨게임 기본값은 여전히 `hidden`
- **상태 3종 (`profiles.manual_status`)** — `online` / `dnd`(방해 금지) / `offline`(오프라인으로 표시 = 암행). **dnd = 친구에게는 상태만 보이고 게임·방·따라가기가 모두 사라진다**(서버: `publish_friend_activity` 가 game·room 을 지우고, 트리거가 기존 핸들을 회수, `current_friend_sessions` 는 `online` 만 방을 돌려준다). offline = 접속·활동 전부 숨김 + `last_seen_at` 갱신 중지. 게임 초대의 dnd 차단은 아직 클라이언트뿐. **오프라인 표시는 직접 조회로도 드러나면 안 된다(2026-12-06, `supabase/migrations/2026-12-06-profile-column-privacy.sql`).** `profiles` 는 `anon`·`authenticated` 에게 공개 컬럼(`id nickname battle_tag avatar_url bio profile_complete created_at nickname_key`)만 SELECT 허용 — `email`·`manual_status`·`last_seen_at`·`updated_at`·`role`·`banned_*`·동의 시각은 비공개. **규칙: `profiles` 에 `select('*')`·`.select()`(쓰기 뒤 RETURNING) 금지(42501). 내 행은 `get_my_profile()` RPC(클라이언트는 `_fetchProfile()`)로만 읽고, 다른 사람은 공개 컬럼만 이름으로. 쓰기는 upsert 말고 UPDATE→없으면 INSERT(`supabase-config.js` 의 `_writeProfileRow`) — upsert 는 `EXCLUDED.email` 을 읽어 막힌다.** 내 상태를 못 읽으면 '숨김'으로 취급(`LpPresence.isHidden()`) — 접속 추적·활동 게시·입력 중 표시·읽음 표시·초대 토스트를 모두 멈춘다. 숨은 친구에게 간 초대는 서버가 평소처럼 저장한다(발신자가 자기 `game_invites` 행을 볼 수 있어서 에러·행 없음 둘 다 흔적이 된다). 본질적 한계(방 안 명단, 리더보드 시각, 보낸 메시지)는 상태 메뉴의 한 줄 안내와 `docs/OPERATOR_SQL_2026-12-05.md` §5 에 있다
- **제재 사다리** — 신고 → 경고(`warning`) → 채팅 정지(`chat_mute`, 에러 `chat_muted`/P0010) → 멀티 정지(`mp_suspend`, `mp_suspended`/P0011: 초대·따라가기 차단) → 계정 정지(`ban` = `banned_at`) / 닉네임 변경 요구(`rename`). **큐는 `/ops/` 의 '신고' 구간**(RPC `ops_report_queue`·`ops_apply_sanction`·`ops_dismiss_reports`·`ops_lift_sanction`, 전부 `is_admin()`), 감사 기록 `moderation_audit`. 증거(마지막 대화 20줄)는 서버가 복사하고 처리 90일 뒤 비운다(개인정보 방침에 명시). 클라이언트는 `public/js/lpModeration.js` 를 첫 사용 때 늦게 로드: 메신저 대화 머리 `⋯` 메뉴와 방 멤버 카드(계정 id 가 있을 때만)의 '신고', 메신저를 열면 `notice()` 1회, 채팅 정지 에러는 사유·종료 시각으로 표시. **게임·방 안 채팅·손님 참가는 서버가 못 막는다**(방은 기기 단위 P2P). 이후 `current_friend_sessions` 를 다시 선언하면 `and not public.is_mp_suspended(auth.uid())` 를 `public.is_active()` 옆에 유지할 것

**라이브 퀴즈 '내 문제' — 계정 문제 세트 (2026-12-17, 운영자 요청 · SQL 은 운영자 수동 적용 — [docs/OPERATOR_SQL_2026-12-17.md](docs/OPERATOR_SQL_2026-12-17.md)).** 로그인한 진행자가 자기 계정에 세트(질문·보기 2~4·정답·해설·O/X)를 만들고 방을 열 때 `안 씀 / 섞기 / 내 문제만` 으로 쓴다. 세트는 만든 사람만(owner-only). 손님은 '로그인' 단추만 보고, 옛 이 기기 문제(`lp_qlive_myq`)는 로그인 뒤 '계정으로 옮기기'(백업 `lp_qlive_myq_bak`).
- 서버: 표 `qlive_sets`·`qlive_set_rate` + RPC `qset_list/get/save/delete/used`(authenticated 만, 오류는 예외가 아니라 `{ok:false, err}`). **방·진행 엔진(`qlive_*`)은 안 바뀐다** — 진행자 브라우저가 세트를 읽어 기존 `qlive_create` 에 넘긴다. 저장은 클라이언트 uuid + `rev` 낙관적 잠금(`stale`·`gone`, 같은 내용은 ok)
- 클라이언트(`public/games/quiz/index.html` 한 파일): 검증·붙여넣기 해석·고루 섞기는 `/*qset-parse:start/end*/` 울타리 안 순수 함수(`qsCheck`·`qsParse`·`qsSpread`)이고 **`qsCheck` 는 서버 `_qset_norm` 과 같은 판정이어야 한다** — 한쪽 규칙을 고치면 다른 쪽도. 편집기는 1.2초 뒤 자동 저장, 못 보낸 내용은 `lp_qset_draft`(세트 id → `{uid,…}`)에 두었다가 다음 로드 때 보낸다. **임시본은 쓴 계정(uid) 것만 보내고 읽는다** — 같은 기기의 다른 계정 임시본은 그대로 둔다(안 그러면 남의 문제가 내 계정에 올라간다). 다른 기기에서 지운 세트(`gone`)의 임시본은 버리지 말고 새 세트로 살린다
- 규칙: **세트 id 를 방 `settings` 에 넣지 말 것**(`qlive_state` 가 참가자 모두에게 돌려준다) — 다시 하기용 id 는 이 기기 `lp_qlive_lastcfg` 에만(같은 방 코드일 때만 쓴다). 섞기 = 내 문제 전부(만든 순서) + 기본 문제 N 개(합계 60 상한), 내 문제만 = 만든 순서 그대로. 방 문제의 `cat` 은 `'mine'`(꼬리표 '✏️ 진행자 출제'). 목록을 못 받는 동안(준비 중·실패)은 '내 문제'를 고른 진행자도 막히면 안 된다 — 한 번 알리고 다음 누름에 기본 문제로 연다(고른 값은 그대로). O/X 는 쓴 사람의 화면 언어 낱말로 저장되므로 `buildQuestions` 가 방 언어 낱말(`QS_OXL`)로 바꾼다
- 대화 상자가 떠 있는 동안 `html.qs-open` 이 사이트 공통 떠 있는 단추를 숨긴다 — 메신저 단추는 `<html>` 바로 아래에 붙으므로 `body` 에 달면 안 숨는다
- 시험: `node --test scripts/quiz-sets-sql.test.mjs`(PGlite) · `scripts/quiz-sets-sql-pg.test.mjs`(docker PG16 동시성) · `scripts/quiz-sets-parse.test.mjs`(울타리 + 서버와 같은 판정) · `scripts/quiz-event-mix.test.mjs`(덱 구성) · 진짜 입력 `ONLY=<1..7> node scripts/frontier/shot.mjs scripts/quiz-sets.steps.mjs --timeout 400`(한 번에 하나 — 손님·첫 세트부터 방까지·끊김/충돌·옮기기/섞기/지우기·320px 6개 언어·PC 키보드 · 리뷰에서 고친 것. Supabase 요청을 가로채 PGlite 의 실제 SQL 로 답한다)

**라이브 퀴즈 트렌드·IT 문항 — 언어권별 + 세계 공통 (2026-12-17, 운영자 요청).** 행사 퀴즈는 여섯 언어(ko·en·ja·es·pt·zh) 모두 트렌드가 30%(한국어는 넌센스 20% 도)이고, 주제별 문제·혼자 풀기에는 `trend`('요즘 트렌드')·`tech`('IT·AI') 분류가 있다. 트렌드 = 그 언어권 유행(신조어·밈·음식·생활·음악·영상·스포츠) + 세계 공통 유행 + IT·AI.
- **원천은 `scripts/quizbank/` 뿐이다**: `trend-<lang>.json`(그 언어권) · `global.trend.json`·`global.tech.json`(세계 공통, 영어) · `global-<lang>.json`(번역, 키로 묶임). **은행 JSON 의 `trend`·`tech` 문항을 직접 고치지 말 것** — `python scripts/quiz-bank-build.py` 가 쓴다(`--check` 은행이 원본과 같은지 · `--lint F` 원본 한 파일 형식). `validate-quiz-banks.py` 가 `--check` 를 함께 돌린다
- 문항 규칙: 보기 4개·정답은 `o[0]` · 문항마다 내용이 실제로 적힌 출처 주소 + `reviewed` 날짜 · 연도를 박아 변하지 않는 사실만("지금 1위" 금지) · 직장·교실에서 낼 수 있는 것만(정치·사건·사고·사망·추문·욕설에서 온 신조어 금지, 그런 일로 알려진 인물·작품도 뺀다) · 세계 공통에 있는 사실이나 같은 정답을 언어권 파일에 또 넣지 않는다 · 한 문항의 질문·해설이 다른 문항의 정답을 말하면 안 된다(한 판에 같이 나온다 — 'OpenAI의 Sora' 가 '챗GPT를 만든 회사' 의 답을 알려 줬다) · 정답 보기만 길거나 괄호가 붙어 튀면 안 된다 · 기록 문항은 범위를 적는다('일본 안 1위'와 '일본 영화 세계 1위'는 다른 사실이다)
- `global.tech.json` 의 `"event": false` = 유행이 아닌 IT 상식(첫 아이폰 연도 등) — 주제 은행 `tech` 분류에만 들어가고 행사 퀴즈의 트렌드 자리는 차지하지 않는다
- 자리 배분은 `eventSlots(count, gameSize, bank)` — **언어 이름이 아니라 은행에 있는 종류**로 정한다(트렌드가 있으면 30%, 넌센스가 있으면 20%). 새 분류는 `CATN`·`CATSET` 에 넣으면 진행자의 저장된 분류 선택에도 켜진 채로 끼어든다(`lp_qlive_setup.known`)
- 새 문항을 만들 때: 내 지식은 2026-06 까지라 그 뒤 유행은 반드시 검색으로 확인한다. **웹 검색은 한 턴에 200회를 작업자 전부가 나눠 쓴다**(시간당 100회쯤 다시 참) — 작성 작업자가 다 써 버리면 검증이 굶는다. 검증은 "출처 주소를 먼저 WebFetch" 로 시킨다. 작업자들이 공용 임시 폴더에 같은 이름(`fix.py`)의 도우미를 써서 한 언어의 수정이 통째로 안 들어간 적이 있다 → 지시문에 '도우미 이름에 자기 언어 코드' + 끝난 뒤 파일 수정 시각·내용을 직접 확인
- 시험: `python scripts/validate-quiz-banks.py` · `node --test scripts/quiz-event-mix.test.mjs`(모든 언어의 덱 구성)

**테트로미노 쌓기 — 스테이지 100 + 배경 그림 (2026-12-10, 운영자 요청).** 5줄마다 1스테이지(코드 변수는 그대로 `level`), 100까지 설계·이후 끝없이. 낙하 800ms → 스테이지 100 약 7ms, **5의 배수 5~95 는 쉬어가기**(낙하 ×1.18 · 락 딜레이 +40ms, 운영자: "살짝" 쉬워지게). 점수 배율은 20 에서 멈춘다(옛 리더보드와 비교 가능 + 서버 RPC 한도 `p_level ≤ 100`).
- 곡선은 `/*lp-stage-curve:start/end*/` 울타리 안 순수 함수뿐이고 `node --test scripts/tetris-stage-curve.test.mjs` 가 꺼내 검사한다. 곡선·쉬어가기 규칙을 고치면 이 시험과 하단 소개 글(`game_about_content_2.py` 와 HTML 펜스를 같은 문장으로)을 함께 고친다
- 배경 = 스테이지마다 한 장 `public/assets/tetris/stage/sNNN.webp`(600×1200). **그림은 전부 코드로 생성한다**(`scripts/stagebg/<계열>/render.py` → `out/sNNN.png` 마스터, 내려받은 사진 없음). 기획표는 `scripts/stagebg/bible.json`(100장면: 이름·계열·색·입자)
- 마스터를 바꾸면 `python scripts/stagebg/build.py check|encode|manifest` — `manifest` 가 게임 HTML 의 `/*lp-stage-manifest:start/end*/` 울타리를 다시 쓴다(**손으로 고치지 말 것**). 장면표의 `i` 는 그림 파일의 지문 6자이고 게임이 주소 뒤(`?v=`)에 붙인다 — **빌드 스탬프를 붙이지 말 것**(배포할 때마다 100장을 전부 다시 받게 된다). `i:0` 은 아직 그림이 없는 장면 — 요청하지 않고 두 색으로 물들인 폴백으로 간다. 어느 장면이든 다시 굽기는 `python scripts/stagebg/render.py sNNN`
- 장면 하나를 다시 그릴 때는 그 계열 폴더에 `sc_<id>.py`(함수 `render(sid)`)를 둔다 — `scripts/stagebg/render.py` 가 이 파일을 먼저 찾고, 없으면 계열의 `render.py` 로 간다. 지상 풍경·구름·달 표면은 `sky/photoscape.py`(높이 지도를 원근으로 그리는 도구)를 쓴다. 오로라는 손으로 막대를 그리지 말고 `photoscape.curtain()`(커튼 모형)으로 — 카메라만 올려 밑에서 보면 코로나 오로라가 된다(`sky/sc_s055.py`). 구름층·땅·얼음 무늬는 그 평면에서 만든 뒤 같은 카메라로 본다(`sky/sc_s045.py` 의 `ground_noise`, `sky/sc_s070.py`). 발광 성운은 `neb/dirlib.py`(빛은 밝기만 흔들고, 구조는 그 앞의 먼지 광학 깊이로 만든다 — 붓질·나뭇결 무늬가 안 생긴다)를 쓴다
- 아래 절반에 얼룩무늬가 깔린 장면은 `scripts/stagebg/post.py` 의 `POST` 표에 올린다 — `render.py` 가 구운 직후 별은 두고 큰 얼룩만 흐려 어둡게 한다(장면 스크립트를 직접 돌리면 이 손질이 빠지니 **항상 `render.py` 로 굽는다**)
- 그림 규칙: 주인공은 위 60%, 아래 35% 는 어둡고 잔잔하게(블록이 쌓이는 자리), 45~65% 띠는 눈부시지 않게(착지 윤곽선). 그림 위 가림막은 **색 없는 검정** — 장면 색으로 덮으면 검은 하늘이 뿌옇게 떠 사진 느낌이 죽는다
- `Image.decode()` 는 숨은 탭·일부 웹뷰에서 끝내 응답하지 않는다 → 로더는 0.4초 뒤 그냥 쓴다. 이 폴백을 빼지 말 것(그림이 영영 안 뜬다)
- 연습 시작 `?stage=N`(1~100): 그 스테이지의 속도·배경으로 시작, 기록은 남기지 않는다(`isPractice`). 폰에서 배경을 골라 볼 때 쓴다

**스페이스-Z: 은하 개척 (`/games/frontier/`, id `frontier`, 2026-12-10 운영자 요청).** 스페이스-Z 를 이어 가는 허브 게임 — 은하 지도(8섹터·목적지 47곳) 미션 캠페인 + 거점(자리를 비워도 쌓이는 생산) + 혼자 하는 연합전 '링크 워'. 미션 비행은 **기존 스페이스-Z 엔진**이 한다: 허브가 `/games/dodge/?mission=<id>&mv=1&from=frontier` 를 같은 출처 전체 화면 iframe 으로 띄우고 `szf:ready → szf:start{c} → szf:result` 메시지로 주고받는다. 기존 끝없는 비행은 '클래식 비행'으로 그대로 남는다(기록·대결 불변).
- **은하 개척은 2026-12-25 부터 숨겼다** (운영자: "매우 부족하니까 일단 숨겨줘") — 위 '숨긴 게임' 절. `register.py` 의 `HIDDEN` 이 목록에 다시 넣는 것을 막는다. 스페이스-Z(`dodge`)는 그대로 보인다
- **원천은 [docs/spacez_frontier/DESIGN.md](docs/spacez_frontier/DESIGN.md)(규칙·세계관·계약·경제)와 [UI.md](docs/spacez_frontier/UI.md)(화면·모듈 경계).** `design/*.md` 는 배경 자료다
- 허브 코드는 `scripts/frontier/src/NN-*.js|css` 가 원천이고 `python scripts/frontier/build.py` 가 페이지 울타리(`/*szf:css*/`, `<!--szf:js-->`)에 넣는다(파일마다 `<script>` 하나 — 한 파일의 문법 오류가 나머지를 죽이지 않게). **`public/games/frontier/index.html` 의 울타리 안을 손으로 고치지 말 것.** 장면 표는 `vista_manifest.py`, 사이트 등록은 `register.py`(멱등)
- 스페이스-Z 쪽 변경은 `public/games/dodge/index.html` 의 두 울타리뿐: `/*<sz:mod:vista>*/`(천체 배경 층, `?vista=0` 으로 끔)와 `/*<sz:mod:mis>*/`(미션 판). 울타리 밖은 `/* sz:mis */` 꼬리표가 붙은 한 줄 가드뿐이고 미션 판이 아니면 아무 일도 하지 않는다. **미션 판은 클래식 기록(최고 기록·일일·리더보드 RPC)을 한 줄도 쓰지 않는다.** 고친 뒤에는 `node scripts/gate_locked.mjs det hitpath` — 수열이 한 글자라도 달라지면 버그다
- 결과 서명은 양쪽이 같아야 한다: `fnv1a32([v,id,seed,won,relMs,JSON.stringify(stats)].join('|'))` 8자리 16진수(허브 `10-core.js` 의 `sigOf` ↔ 엔진 `SZMIS.sigOf`). 별·보상 계산은 허브(`SZF.econ.applyResult`)만 한다 — 엔진은 사실(stats)만 보낸다
- 연합전 규칙은 `30-rules.js`(`SZFR`, DOM 없는 순수 함수 · 같은 입력 = 같은 결과). 균형 수치는 `node scripts/frontier/war-sim.mjs` 로 재고 [war_balance.md](docs/spacez_frontier/war_balance.md) 에 적는다. 화면(`50-war.js` 의 View)은 규칙을 다시 구현하지 않는다
- 세계관 금칙: 플레이어 글에 '연방' 대신 **연합(bloc)** · 악당 없음(전쟁의 원인은 빛의 지연이 낳은 오해) · 함대는 무인이라 `회수/소실`만 · 실존 인물·회사·연도 금지 · 빛보다 빠른 통신 없음
- 시험: `node --test scripts/frontier/core.test.mjs scripts/frontier/data.test.mjs scripts/frontier/rules.test.mjs` · 비행 연동 `node scripts/frontier/mission-check.mjs` · 화면 캡처 `node scripts/frontier/shot.mjs <steps.mjs>`(한 번에 하나만, `?dev=map|colony|war|base` 로 탭 직행)
- **미션 판의 조종판 (2026-12-12 사고 — 첫 미션에 위성 버튼이 없었다).** 미션 판은 판이 iframe 을 다 채워 옛 조종판 자리가 없다 → 기기와 무관하게 떠 있는 조종판(`SZCTL`, `eligible()` 의 `sz:mis` 가드)을 쓴다. 원호 배치에서 위성은 빔과 한 자리라, 빔을 끈 미션(`sz-mis-nobeam`)은 가운데를 위성 전용으로(첫 비행 `szm1-s1` 과 같은 길), 빔+위성 미션은 중계 창이 열리면 위성 얼굴을 먼저 띄운다(`misSat()`). 미션은 클래식의 조작 팁·육각 신호판을 숨기므로 '두 번 누르기'는 미션 쪽 안내 한 줄(`#szMisTip`)이 맡는다. **`feat` 로 기능을 끄거나 미션 CSS 로 무언가를 숨길 때는 그 기능에 얹혀 있던 다른 입력이 같이 사라지지 않는지 볼 것.** `mission-check.mjs` 는 엔진 함수를 직접 불러 이런 문제를 못 잡는다 → 조종·미션 CSS 를 고치면 **`node scripts/frontier/shot.mjs scripts/frontier/input.steps.mjs`**(진짜 터치·마우스·키로 m01·m06 를 깬다 — 폰·PC·가로 폰·'클래식 조종' 저장. 한 번에 4분을 넘기지 않게 `ONLY=1,2` 와 `ONLY=3,4,5` 로 나눠 돌린다). 허브의 비행 창은 폭 최대 520px 라 PC 도 원호 배치를 타고, 옆 여백 배치는 낮은 창(가로 폰)에서만 나온다 — 그때는 이쪽 여백 아이템+BEAM, 반대쪽 보상+SAT(`misCol`)
- **시작하자마자 누를 것이 보여야 한다 (2026-12-12 두 번째 신고 — "여전히 조작부가 안 보여").** 위성 버튼은 중계 창이 열려야 나왔고, 첫 비행(`noFail`)은 첫 창(존 0)을 쉬어 27.5초 동안 누를 것이 하나도 없었다. 지금은 ① 구슬을 이어야 하는 `noFail` 판은 존 0 을 쉬지 않는다(m01 첫 창 6.5초 · 구슬 목표가 없는 성채 방어 비행은 그대로 쉰다) ② 위성이 켜진 미션은 창이 닫혀 있어도 버튼이 흐린 점선 '대기' 모습으로 보이고 칩에 남은 초(`⏳ 6초`, 미션 울타리의 `waitTick`)가 뜬다 ③ 안내 한 줄이 창 12초 앞부터 "불이 들어오면 두 번 눌러요"를 말한다. 검사는 **창이 열린 뒤가 아니라 시작 1.5초의 화면부터** 본다 — `input.steps.mjs` 의 `firstSight`·6번(실제 폰 크기 다섯, `ONLY=6`)
- **미션 글·시간을 고칠 때 (2026-12-12).** ① 글에 목숨 수를 적지 않는다 — 'ir' 미션의 캡슐은 기본 1개지만 선체 기술·배려로 2~3개가 된다('캡슐 하나'가 거짓말이 됐었다 → '적은 캡슐'). ② 구슬을 잇는 미션은 기회(주 중계 창 + 부표 창)가 필요한 수보다 하나 많아야 한다 — `mission-check.mjs` 의 '구슬 미션' 줄이 막는다(m27 은 기회 2번에 2번을 요구해 64초 → 74초). ③ 위성 안내 한 줄(`#szMisTip`)은 SAT 바로 위 자리를 쓴다. 옆 여백 배치(`misCol`)는 그 자리 92px 를 비워 두고, 그래도 다른 단추(보상·든 아이템·BEAM·일시정지)가 보이면 안내가 그 위로 비킨다(`tipShow`, 떠 있는 동안 0.5초마다 다시 잰다). 가로 폰 검사는 `input.steps.mjs` 4번
- **출격 준비 한도 (2026-12-15 — 느린 회선에서 첫 미션이 안 열렸다).** 엔진의 `szf:ready` 는 비행 페이지(2MB · no-store)를 **다 받은 뒤**(그 창의 `load`)에야 온다. 허브는 창을 만든 때부터 8초를 세어 받는 도중에 닫고 '다시?' 를 물었고, 다시 눌러도 처음부터 다시 받아 같은 일이 되풀이됐다. 지금은 받는 동안 60초 · 다 받은 뒤 8초(`41-flow.js` 의 `FL.t` = `SZF.flight._t`)이고, 5초가 넘으면 고리 아래에 '불러오는 중' 한 줄과 뒤로 단추(`.szf-fl-wait`)가 뜬다 — 빠른 회선에서는 한 번도 안 보인다. 받는 동안에는 장면 덮개도 붙든다(`stage.fx('warp',{hold})` — 덮개의 20초 안전장치가 먼저 걷으면 잠긴 지도 위에 고리만 남는다). `attempt()`·덮개·준비 신호를 고치면 `ONLY=16.<n> node scripts/frontier/shot.mjs scripts/frontier/flight-wait.steps.mjs`(16.1~16.15 · 한 번에 하나 · 16.1 = 진짜 속도 제한)를 `input.steps.mjs` 와 함께 돌린다. **허브에 무엇이든 띄울 때 층은 `00-tokens.css` 의 `--z-*` 만 쓴다** — 없는 이름에 기본값을 달면(`var(--z-float,40)`) 시트 위로 올라간다(개척지 안내 줄이 320px 에서 '다시?' 창의 단추를 덮었다)
- 배경 그림은 테트로미노의 `public/assets/tetris/stage/sNNN.webp` 를 함께 쓴다(새로 받지 않는다). 그 그림을 다시 구우면 `python scripts/frontier/vista_manifest.py` 와 `thumbs.py` 도 다시 돌린다
- 사이트 메신저 버튼은 허브에서 윗줄 오른쪽에 앉히고 몰입 화면(전체 화면 층·비행)에서는 감춘다(`40-ui.css`). 구석 도크(`.lp-dock`)는 숨기고 `?` 는 윗줄, 전체 화면은 기지 > 설정에 있다
- **개척지 = 거점마다 딸린 기지 건설 (2026-12-12, 운영자: "우주선 조종과 위성만으로는 너무 단순하다").** 거점(코어)은 그대로 두고, 그 천체 표면의 6×7 땅에 태양 패널·연결관·거주 모듈·온실·시추기·전기분해기·제련기를 놓아 전력·물·식량·일꾼 네 수지를 맞춘다. 손놀이 셋(지층 두드리기 → 물 맥, 햇빛 맞추기, 수확 쓸기)은 전부 자동 모드가 있다. 원천은 [docs/spacez_frontier/OUTPOST.md](docs/spacez_frontier/OUTPOST.md)(§10 = 설계와 실제가 다른 곳)와 [outpost_balance.md](docs/spacez_frontier/outpost_balance.md)
  - 코드: `22-outpostdata.js`(표) · `23-outpostlang.js`(ja·zh·es·pt 낱말 — ko·en 낱말을 더하면 여기도 채운다, `outpost.test.mjs` 가 빠진 키를 막는다) · `36-outpostrules.js`(`SZFO`, DOM 없는 순수 규칙) · `37-outpostops.js`(저장 거래) · `45-outpost.*`(기지 화면) · `46-outpostart.js`(그림) · `47-outpostfx.js` · `48-opsurvey` · `49-opsolar` · `51-opfarm`. **화면은 규칙을 다시 구현하지 않는다** — 수치·잠금·순서는 22·36 만 고친다. 전쟁 방(`frontier-war`)은 22·36·37 을 싣지 않고 10-core 의 훅은 `SZFO` 가 없으면 아무 일도 하지 않는다
  - 저장은 `szf_save` **v2**(맨 위 `bs`, 서버 SQL 없음). 옛 v1 은 처음 읽을 때 `szf_save_v1bak` 로 남긴다. 개척지 산출은 같은 종류 코어 산출의 +80% 상한 안에서 코어 수령에 얹힌다. **개척지 쪽 오류가 코어 수령·거점 세우기를 막으면 안 된다**(`opShare` 는 실패하면 빈 몫을 돌려준다). 화면 입구만 끄는 깃발: `?outpost=0` · localStorage `szf_op_off=1`(정산은 계속 돈다 — 산출 버그를 멈추는 장치가 아니다)
  - 그림은 `public/assets/frontier/outpost/atlas(.webp|@2x.webp)` 한 장. `python scripts/frontier/outpost_atlas.py`(Blender 장면 `scripts/blender/frontier_outpost.py`)가 굽고 `46` 의 `/*szf:op-atlas*/` 울타리(좌표·지문 `OP_V`)를 다시 쓴다 — **손으로 고치지 말 것, 주소에 빌드 스탬프를 붙이지 말 것**(지문만). 땅 색 다섯(달·화성·얼음·어둠·잉걸)은 그림이 아니라 CSS 곱하기 색이다
  - **햇빛이 곧 규칙이다.** 태양 계수 φ(달 1.00 … 트리톤 0.0011)가 패널 전력을 정한다. φ<0.1 인 10곳은 패널이 장식이라 트레이 맨 앞이 동위원소 전지이고 거주 모듈도 전지가 연다. 손가락 안내는 φ≥0.5 인 곳에서만 나온다(대본이 패널 3장 기준). 새 모듈·새 목적지를 넣을 때 **달에서만 해 보고 끝내지 말 것** — `outpost.steps.mjs` 8번이 먼 곳을 본다
  - 시험: `node --test scripts/frontier/outpost.test.mjs scripts/frontier/outpost-advance.test.mjs scripts/frontier/outpost-survey.test.mjs scripts/frontier/outpost-migrate.test.mjs` · 균형 `node scripts/frontier/outpost-sim.mjs` · 진짜 입력 `ONLY=<1..8> node scripts/frontier/shot.mjs scripts/frontier/outpost.steps.mjs`(한 번에 한 묶음 — 첫 3분·손놀이·화면 크기·가로 폰·PC·영어·옛 저장·먼 곳). 첫 거점을 세우면 개척지가 저절로 열리므로 `10-core`·`43-meta`·`41-flow` 를 고치면 `input.steps.mjs` 도 다시 돌린다
  - 바위 자리는 거점을 세운 시각으로 정해진다 — 시험·대본에 칸 좌표를 고정하지 말고 빈 칸을 보고 고른다. 다음 조각(분석실·키트 공방·기술 3종)은 OUTPOST.md §8
- **작전판 = 개척지의 하루 놀이 셋 (2026-12-12, 운영자: "다양한 형태의 미션과 게임이 있어야지").** 개척지 작업 바의 '작전판' 단추(첫 씨앗을 심은 뒤부터 보인다) → 카드 세 장: **오늘의 지층**(줄 숫자와 '결정은 서로 닿지 않는다'로 푸는 논리 퍼즐 · 하루 한 판 · 전 세계 같은 판 · UTC 자정 = 한국 09:00 에 바뀜) · **보급 포드 착륙**(누르면 분사·밀면 방향, 천체마다 중력이 다름 · 하루 3대 · 첫 비행은 유령 시연이 붙고 쿵해도 한 대로 세지 않는다 — 제대로 내리면 그대로 첫 한 대) · **탐사차 길 긋기**(7×10 지형에 길을 그어 표본 3개를 줍고 전지 안에 귀환 · 하루 3판). 원천은 [docs/spacez_frontier/OUTPOST_PLAY.md](docs/spacez_frontier/OUTPOST_PLAY.md) — **§10 이 설계와 실제가 다른 곳이고 코드가 진짜다**
  - 코드: 규칙·표·저장 거래 `38-opdaily-logic.js` · `38-oppod-logic.js` · `38-oprover-logic.js`(DOM·`Date`·`Math.random` 없음, `SZFO.daily|pod|rover` + `SZF.outpostOps.daily|pod|rover`) · 화면 `53-opdaily` · `54-oppod` · `55-oprover` · 작전판 `56-opboard` · 공용 `SZFO.play`(36: 하루 키 `dayOf` = UTC 일수, `clampDay`, 키트 문 `kitFree/kitTake`)와 `SZF.outpostOps._play`(37: `tx/put/done`). **보상·난이도 수치는 38 의 표(`DAILY`·`POD`·`RV`)만 고친다 — 화면은 보상 숫자를 모른다.** 단 하루 횟수 3(포드 3대·탐사차 슬롯 3)은 `55-oprover`·`56-opboard` 에 글자로 박혀 있어 바꾸려면 같이 고친다. 전쟁 방은 38·53~56 을 싣지 않는다
  - 저장은 `bs` 직속의 평평한 숫자 키 20개(`pk_d` · `dy*` 7 · `pod_*` 7 · `rv_*` 5)이고 **`bs.v` 는 1 그대로** — 값이 숫자라 옛 페이지·전쟁 방을 지나도 그대로 남는다(객체를 넣으면 옛 `safeExtra` 가 지운다). 새 키를 더할 때도 숫자 하나로
  - 보상 상한: **키트는 세 놀이 합쳐 하루 1개**(`pk_d`), 키트 문이 닫혔을 때의 '대신 합금'은 놀이마다 한 번(지층 = 받은 판 누적 `dyn` 이 7의 배수일 때 +20 · 포드 3일에 한 번 +15 · 탐사차 하루 한 번 +12). 지층은 진행을 저장하지 않는다(새로고침 = 추측 0, 받아들인 한계). 지층 날짜 기억은 32일 마스크(`dyd`·`dym`)이고 시계가 31일 넘게 앞섰다 돌아온 기기는 `norm()` 이 당긴다 — 오늘은 잠기지 않고 어제(유예)는 닫힌다. 이 규칙을 고치면 `outpost-daily.test.mjs` 12·16·27번이 지킨다
  - 낱말은 화면 파일에 ko·en, 나머지 네 언어는 `23-outpostlang.js`(작전판까지 232키, 세 번째 조각 뒤 268키, 네 번째 조각 뒤 287키). 새 선 아이콘은 `46` 의 `ICON` 에 — **낙하산·날개·프로펠러 금지**(옛 `pod` 아이콘이 낙하산이어서 바꿨다)
  - 시험: `node --test scripts/frontier/outpost-play.test.mjs` · `outpost-daily.test.mjs` · `outpost-pod.test.mjs` · `outpost-rover.test.mjs`(한 파일씩) · 포드 균형 `node scripts/frontier/outpost-pod-sim.mjs` · 진짜 입력 `ONLY=<번호> node scripts/frontier/shot.mjs scripts/frontier/outpost-<board|daily|pod|rover>.steps.mjs`(작전판 12.1~12.15 — 12.10~12.15 는 언어별(ja·zh·es·pt·en·ko) 320px 글자 넘침 · 지층 9.1~9.15 · 포드 10.1~10.8 · 탐사차 11.1~11.15 — 한 번에 한 번호, 없는 번호는 실패한다). 낱말을 고치면 12.10~12.15 를 다시 돌린다. 작업 바(`45-outpost`)를 고치면 12.2·12.9(320~390px 단추 겹침)와 `outpost.steps.mjs` 1번(첫 씨앗에서 단추가 조용히 나타남)을 다시 돌린다
- **분석실·키트 공방·집광 거울 + 연구 5종 (2026-12-14, 개척지 세 번째 조각 — 운영자: "이어서 만들기").** 분석실(`lab`)이 자료를 만들고(1.6/h), 그 자료로 **연구 시트**(분석실 말풍선의 플라스크 단추)에서 다섯 가지를 산다 — 고효율 셀(패널 +5% ×3) · 작업 로봇(먹지 않는 일꾼 +1 ×2) · 진동 탐침(지층 두드리기 여유 +1) · 정밀 노즐(보급 포드 연료 +10% ×2) · 정밀 금형(공방 속도 +20% ×2). **연구는 계정 전체(모든 개척지)에 적용된다.** 키트 공방(`fab`)은 수령 창 8시간에 키트 1개를 선반(최대 2)에 쌓고 칸을 누르면 꺼낸다. 집광 거울(`mir`)은 맞닿은 패널 +50%(햇빛 φ ≥ 0.4 인 곳에서만 카드가 보인다). 원천은 [docs/spacez_frontier/OUTPOST_LAB.md](docs/spacez_frontier/OUTPOST_LAB.md) — **§10 이 설계와 실제가 다른 곳이고 코드가 진짜다**
  - 코드: 표 `22`(`MODS`·`RESEARCH`·`OUT.labDat/fabHours/fabShelf`·`ECON.mir*`) · 규칙 `36`(`SZFO.research`·`SZFO.fab`·`tutPending`·`advanceAll`) · 저장 거래 `37`(`ops.research.view/buy`·`ops.fab.take`·`ops.seen`) · 기지 화면 `45`·`47` · 연구 시트 `57-oplab.js|css`(`SZF.opLab`) · 포드 연료 `38-oppod-logic`(`SZFO.pod.fuelMul`). **연구의 값·단계·효과는 22 의 `RESEARCH` 표만 고친다.** 전쟁 방은 57 을 싣지 않는다
  - 저장: `bs.ot`(연구 단계 묶음) · `bs.nw`(본 것 비트 — 1·2·4 카드, 8 시트) · 땅마다 `kq`(공방 선반). 전부 숫자이고 **없으면 0, 처음 쓸 때 생긴다**(`emptyBs`·`newBase` 에 넣지 말 것 — 옛 저장이 바이트 그대로 남는 장치다). `SZFO.V` 는 2 지만 `bs.v` 는 **새 모듈(`lb`·`fb`·`mi`)이 어느 땅에든 있을 때만 2**(게으른 올림 — 다 철거하면 다시 1). 새 모듈을 안 지은 저장은 옛 캐시 페이지에서도 그대로 쓸 수 있다
  - **연구를 사는 commit 은 사기 전에 모든 땅을 옛 배율로 굴린다(`advanceAll`).** 이 순서를 바꾸면 이미 지나간 시간이 새 배율로 계산된다(`outpost-labops.test.mjs` 가 지킨다)
  - 새 카드 알림(토스트 한 줄 + 트레이 밀기)은 **계정에서 카드마다 한 번**이고 그 순간 `nw` 를 쓴다 → 개척지를 열기만 해도 저장에 `nw` 가 생길 수 있다. 트레이 카드를 누르는 다른 대본은 저장에 `nw: 7` 을 심어 알림을 끈다(작전판 대본이 그렇게 한다). 손가락 안내가 도는 동안에는 세 카드가 잠겨 있고 아무것도 알리지 않는다 — 첫 5분은 그대로여야 한다
  - 그림: 아틀라스 칸 `lab`(0,2) · `fab`(1,2) · `mir`(6,4). 굽는 법은 개척지와 같다(`outpost_atlas.py`)
  - 시험: `node --test scripts/frontier/outpost-lab.test.mjs`(규칙 + 옛 판 고정값 — 깨지면 값이 정말 바뀌어야 하는지부터 본다) · `outpost-labops.test.mjs`(저장 거래) · 진짜 입력 `ONLY=13.<n> node scripts/frontier/shot.mjs scripts/frontier/outpost-lab.steps.mjs`(13.1~13.15 · 13.6 은 13.6.1~3 화면 크기 · 13.7~13.12 는 언어별 320px 글자 넘침 — 낱말을 고치면 다시 돌린다)
- **착륙 신호등·탐사차고·황금 수확 (2026-12-14, 개척지 네 번째 조각 — 운영자: "이어서 만들기").** 두 건물은 산출이 없고 **놀이를 돕는다**: 착륙 신호등(`bea`)은 보급 포드 화면에 감속선·유도등·과녁을 켜고 과녁(가운데 6px)에 **손으로** 부드럽게 내리면 합금 2 + Lv 를 더 준다(자동 착륙·도움 3단은 없음), 탐사차고(`gar`)는 탐사차 전지 +2 와 별 셋 여유 +1. **황금 수확**은 온실 카드의 금빛 줄에서 열린다 — 빛 한 점이 덩굴을 타고 열매 7개를 지날 때 톡(자동 있음). 결과는 그 땅의 **풍작**(4·8·12시간 동안 성장 ×1.10/×1.25, 생산 +4/+10% — 상한 안에서)과 그날 자료 1~3. 원천은 [docs/spacez_frontier/OUTPOST_YARD.md](docs/spacez_frontier/OUTPOST_YARD.md) — **§10 이 설계와 실제가 다른 곳이고 코드가 진짜다**
  - 코드: 표 `22`(`MODS.bea/gar`·`BUMP`·`V3_CODES`) · 규칙 `36`(`SZFO.yard`·`SZFO.bump`·`St.bump`) · 저장 거래 `37`(`seen(bit, key)`) · 포드 `38-oppod-logic`(`POD.bea`·`ctrOf`)·`54` · 탐사차 `38-oprover-logic`(`RV.garB/garS`)·`55` · 황금 수확 `38-opgold-logic.js`(`SZFO.gold` 순수 규칙 + `ops.gold`)·`58-opgold.js|css`(`SZF.opGold`) · 입구 `51-opfarm`(`.fm-bump` 줄)·`45`. **박자·보상 수치는 38-opgold-logic 의 `TABLE` 과 22 의 `BUMP` 만 고친다.** 전쟁 방은 58 을 싣지 않는다
  - 잠금: 신호등은 포드를 한 번 내려 본 뒤(`pod_tu`), 차고는 탐사차를 한 번 몰아 본 뒤(`rv_f`). **손가락 안내 중에는 두 카드가 트레이에 아예 없고**(잠긴 채 보이는 세 번째 조각 카드와 다르다) 온실 카드의 금빛 줄도 없다 — 첫 5분은 그대로여야 한다(14.3 이 지킨다)
  - 저장(전부 숫자 · 없으면 0 · 처음 쓸 때 생긴다): 계정 `bs.nw2`(새 카드 본 것) · `bs.gd_d`(**UTC 일수 × 4 + 그날 받은 자료 0..3** — 날짜만 든 값이 아니다) · 땅마다 `bmt`(풍작 끝)·`bmq`(등급)·`bmn`(연 횟수 = 씨앗). `SZFO.V` 는 3, `bs.v` 는 게으르게 3/2/1(`be`·`ga` 가 있으면 3). 풍작 키는 판 문 없이 옛 페이지를 지나도 남는다
  - 풍작 규칙: 낮은 등급이 살아 있는 높은 등급을 덮거나 늘리지 못한다(자동으로 손 풍작 연장 불가). `advance` 는 `bmt` 에서 구간을 나눈다 — 정산 식을 고치면 `outpost-advance.test.mjs` 의 쪼개 굴리기 시험과 `outpost-sim.mjs --only fuzz` 를 돌린다. **생산 칩은 표의 +10% 가 아니라 실제로 는 비율(`eff.pct`)** 을 보인다(상한에 눌린 땅은 1~3% 이거나 칩이 없다)
  - 과녁 고리는 진짜 과녁 크기 그대로 그린다(작은 화면에서 눈에 띄는 일은 고리 위 V 표시가 맡는다). 고리를 키우면 '고리 안에 내렸는데 보너스 없음'이 된다
  - 그림: 아틀라스 칸 `bea`(7,4) · `gar`(2,2). 황금 수확의 열매·빛·덩굴은 CSS/캔버스라 아틀라스에 없다
  - 시험: `node --test scripts/frontier/outpost-yard.test.mjs`(건물·잠금·판·풍작 규칙) · `outpost-gold.test.mjs`(판·박자 모형·저장 거래) · 포드·탐사차 시험의 신호등/차고 묶음 · 진짜 입력 `ONLY=14.<n> … outpost-yard.steps.mjs`(14.1~14.14 · 14.6.1~4 화면 크기 · 14.7~14.12 언어별 320px) · `ONLY=15.<n> … outpost-gold.steps.mjs`(15.1~15.19 · 15.7~15.12 언어 · 15.17 저사양/차분 모드 · 15.18 거친 입력 · 15.19 일부만 상한인 땅) · 포드 10.9~10.11 · 탐사차 11.16~11.17. 14.x·15.x 대본은 `?dev=map` + 심은 저장이라 **실제 사이트(`--base https://luckyplz.com`)에서도 돈다**(포드·탐사차 대본은 `?dev=outpost` 라 로컬 전용)

**10분 사건부 (`/games/mystery/`, id `mystery`, 2026-12-24 시즌 1 로 전면 교체).** 여섯 화로 이어지는 이야기 추리 「자정 10분 전」 — 한 화 3~5분, 손놀이 19가지, 혼자 또는 링크·QR 로 12명까지(헛다리가 적은 순). 12-18 에 낸 옛 사건 c01(눈높이로 증명하는 6분 수사)은 운영자가 인물 그림을 거부해("30~40년 전 저질 3D") 소스만 남았고 페이지에는 안 실린다(`build.py --legacy`).
- **2026-12-24 저녁부터 사이트에서 숨겼다** (운영자: "매우 재미없어 … 이것만 숨겨줘, 나중에 살릴 수 있을지 별도로 고민해봐야겠어"). 홈 `LP_CATS`·`/games/` 카드·초대와 따라가기(`lpGames.js` 의 `later:true`)·sitemap·llms.txt 에서 뺐고 페이지는 noindex 다. 파일은 그대로이고 주소를 직접 치거나 이미 보낸 링크로는 열린다. **운영자가 말하기 전에는 어느 목록에도 다시 넣지 말 것.** 되살릴 때는 이 줄을 넣은 커밋에서 위 파일들만 되돌리고 `scripts/mystery/register.py` 의 `HIDDEN` 을 끈 뒤 `gen-lang-home.py` 를 돌린다
- **원천**: 대본 `scripts/mystery/season1/ep1.txt … ep6.txt`(한 줄 = 한 명령, `한국어 | English`) · 설계 [docs/mystery/season1/BIBLE.md](docs/mystery/season1/BIBLE.md) · 손놀이 [TOYS.md](docs/mystery/season1/TOYS.md) · 만들고 시험하는 법 [scripts/mystery/README.md](scripts/mystery/README.md). `python scripts/mystery/build.py` 가 페이지 울타리(`mys:css|data|js`)에 넣는다(`--check`). **울타리 안을 손으로 고치지 말 것.** 울타리 밖은 머리말 SEO·시작 표시(`#mys-boot-t`)·하단 소개 글
- **글자를 바꾸면 `python scripts/mystery/season1/ui_art.py font` → build.** 웹 글꼴이 게임에 나오는 글자만 담고 있어, 빼먹으면 새 글자만 다른 글꼴로 나온다. 말풍선 길이는 한국어 46자·영어 104자까지(`compile.py` 가 막는다) — 운영자: *"교조적이거나, 늘어지는 구성은 절대 용납 못해"*
- **시계가 트릭의 뼈대다.** 2화의 (딸깍)부터 호텔 벽시계와 **플레이어 화면 맨 위 시계**가 진짜의 7/6 배로 간다(`S.clock`, 진짜 = 22:50 + 6/7·(화면 − 22:50)). 피아노 배경음악도 그때부터 60→70박이다. 윗줄 시계·배경 속 괘종시계 바늘·대사 속 시각·순찰 카드가 전부 이 식을 따르니, 시각 하나를 고치면 BIBLE 의 환산으로 전부 다시 맞춘다. 화면 시계의 시각을 되돌리는 놀이는 6화 `pull`, 빠르기를 되돌리는 놀이는 `lever` 다
- **공정함**: 답을 고르기 전에 필요한 단서가 모두 나와 있어야 하고, 오답에는 왜 아닌지 한마디가 있어야 하며, 핵심 한마디는 플레이어가 누른다. 실존 인물·회사·연도, 유혈, 화면 전체 흔들림 금지. 물리는 맞아야 한다(별은 달의 어두운 가장자리에서 '뚝' 꺼진다 · 73.0cm 진자 = 70박 · 소리 6초 = 2km)
- **'건물 시계가 전부 빠르다'는 원리는 『시계관의 살인』이 유명하다.** 줄거리·인물·배치는 다르다. 홍보에 시계 저택·시계 떼 그림을 쓰지 말고 우리만의 것(불 꺼진 40초의 한 손, 내 화면 시계)을 앞세운다
- 그림은 구글 AI 스튜디오에서 뽑아(원본은 저장소 밖 `C:\code\python\luckyplz_art\mystery_s1\raw`) `season1/art_build.py` 로 다듬은 82장 → `public/assets/mystery/s1/`, 주소 뒤는 `art.json` 의 내용 지문 — **빌드 스탬프를 붙이지 말 것.** 달의 모양(`MOON`)은 네 그림이 같이 쓴다. 소리는 전부 그 자리에서 합성한다(`64-s1-sound.js`)
- 방: 판 이름표는 `번호:화:방장 세대`이고 앞뒤는 (세대, 번호·단계)로만 정한다(기기 시계로 정하지 말 것). 같은 원칙의 옛 기록은 README 의 c01 절. 서버 SQL 없음 · 답은 각자 기기가 안다
- 시험(동시에 둘까지, `SLOT=a|b`): `EP=1..6 V=p|s|l|d L=ko|en node scripts/frontier/shot.mjs scripts/mystery/tests/s1_play.steps.mjs`(진짜 누르기로 끝까지 · `WRONG=1` 틀리며 · `QUICK=1` 빨리 넘기기) · 놀이 하나만 `s1_toy1.steps.mjs`(`T=이름`) · `s1_cards` · `s1_boot` · 방 `node --test scripts/mystery/tests/s1_group.test.mjs` · `ONLY=make|drop node scripts/mystery/tests/s1_room.mjs`. 등록은 `python scripts/mystery/register.py --check`
- **「한 획 도둑」 — 이야기 옆에 사는 두 번째 놀이 (2026-12-24, 운영자: "답만 알고 끝나면 확장성·유입·락인이 없다").** 불이 꺼진 몇 초 동안 도둑이 걸은 길을 한 획으로 긋는다. **훔치는 것(문제 만들기)과 잡는 것이 같은 손놀림**이라 사람이 올 때마다 문제가 는다: 오늘의 어둠(모두 같은 세 판) · 야간 순찰 · 내가 훔치기 → 링크 → 답장 · 방 「모두가 도둑」 2~12명 · 도둑 게시판(서버). 왜 이 안인지·무엇을 잴지는 [SOCIAL_LOOP.md](docs/mystery/season1/SOCIAL_LOOP.md), 코드·규칙·시험은 [README](scripts/mystery/README.md) 의 같은 이름 절
  - 코드 `src/80`~`85-ring-*`. 규칙은 `80`(`G`)·`81`(`K`) 두 파일의 순수 함수뿐이고 화면은 다시 구현하지 않는다. **`G.VER`·단계 표·날짜 소금을 고치면 이미 보낸 링크와 오늘의 판이 바뀐다.** 두 파일은 일꾼(Worker)에서도 돌아야 하니 DOM 을 부르지 말 것
  - 만든 판은 모든 길을 걸어 보고 범인이 한 명일 때만 내놓는다. 받은 링크도 같은 검사를 다시 한다. 사건에는 **글자가 들어가지 않는다**(판·한 획·고른 거짓말뿐 — 신고를 볼 사람이 없다). 결과·도전장 글에 범인을 적지 않는다
  - **갚아 주기** — 친구의 사건을 잡은 끝 카드의 큰 단추. 새 사건과 답장이 링크 하나(`c=` + `b=`)에 실린다. 이어 던지기가 되는 자리라 이 단추를 아래로 내리지 말 것. 보내는 주소는 미리보기 그림이 다른 작은 페이지(`/games/mystery/c|a|d/[en/]`)이고 `season1/og_ring.py` 가 쓴다
  - 이야기와 한 획 도둑은 **계급이 하나**다(`Q.story` — 화마다 10분, 다 풀면 '야간 당직'). 계급·훔친 시간은 이 기기에만 남고 유리함을 주지 않는다. 보내는 링크에는 보여 주기로만 실린다(`k=`). 모르는 사람과 즉석 대전·이름 걸린 전 세계 순위표는 만들지 않기로 했다
  - **게시판은 2026-12-24 에 운영 DB 에 열렸다**(`supabase/migrations/2026-12-24-ring-wall.sql`, [docs/OPERATOR_SQL_2026-12-24.md](docs/OPERATOR_SQL_2026-12-24.md)). 함수가 없다는 답(404)을 받은 기기는 10분 동안 카드를 감춘다 — 이 시간을 다시 늘리지 말 것. 시험은 실제 SQL 을 올린 로컬 서버로만(`ring_wall.steps.mjs`) — 운영 DB 에 붙이지 말 것

**방구차 레이스 (`/games/offroad/`, id `offroad`, 2026-12-23 개편).** 운영자 규칙: **다른 게임의 이름·코스 이름을 글·공지·코드·주석 어디에도 적지 않는다.** 코스 이름(`COURSES` 의 `name`)도 코스 생김새에서 딴 우리 이름만 쓰고, `id` 는 결과 겨루기 주소(`?ch=`)·최고 기록·땅 그림 파일 이름이라 배포 뒤에는 바꾸지 말 것.
- **성능은 돈으로 갈리지 않는다.** 상금 → 차 강화는 혼자 하는 연속 레이스에만 있다. 멀티 연속 레이스는 모두 같은 성능(`upg` 2/2/2/2)이고, 뒤 순위부터 앞에서 출발(`tourGrid`)하고 마지막 코스는 점수 2배(`tourWeight`)
- **충돌은 체급만으로 뒤집지 않는다.** 속도 차·부딪힌 자리·각도로 튕김과 구르기를 정한다(`resolveCollisions` · `TIP_SPEED`). 무게는 `VEHICLES` 의 `mass`. 고치면 `python scripts/offroad_art/measure_contact.py`
- **차고의 추천 별표(`lp-course-picks` 울타리)는 잰 값이다.** 차·코스를 고치면 `python scripts/offroad_art/measure_trucks.py --pin`(약 2분) 뒤 소개 글(`scripts/game_about_content_offroad.py`)의 숫자도 맞춘다
- **땅·차 그림은 미리 굽는다 — 경기 중에 새로 그리지 않는다**(폰에서 100~200ms 끊긴다). 땅 `scripts/offroad_art/bake_ground.py`(코스당 약 25초, `ground.js`·`props.js`) → `public/assets/offroad/ground/`, 차 `bake_trucks.py` → `trucks/`. **코스의 모양·난간·물 자리(`COURSES`)를 바꾸면 그 코스의 땅을 다시 굽는다.** 구운 뒤 `--props`(소품 자리) · `--pin`(주소 뒤 지문)을 돌리고, 코스 고르는 작은 그림은 `python scripts/test-offroad-courses.py --refresh-previews`. `lp-ground-*`·`lp-truck-*`·`lp-course-picks`·`course-photos` 울타리를 손으로 고치지 말고, 주소에 빌드 스탬프를 붙이지 말 것
- 땅 그림을 못 받으면 옛 색칠로 그대로 달리고, 달리는 중에 늦게 오면 다음 경기부터 쓴다(보는 중에 땅이 바뀌지 않게). 코스 캔버스 픽셀 수(`tr.off.width`)는 좌표 크기가 아니다 — 좌표는 `__offroad.bake`
- **난간 높이(`RAIL_H`)를 올리지 말 것** — 11.5 로 했더니 난간 뒤의 차가 23% 만 보였다(시험이 잡는다)
- PC 아이템 키는 공격 QWER · 수비 ASDF(숫자 1~8 도 표시 없이 계속 듣는다)
- **도전 길 (2026-12-23, 운영자: "돈보다 다양한 재미와 락인이 먼저")** — 혼자 하는 20칸(4막×5칸, 별 60개)과 오늘의 도전. 코드는 `13. THE ROAD`(`ROAD`·`STAR_GIFTS`·`career`)와 `2C. LOOKS`(무늬·불꽃)
  - **보상은 겉모습뿐이다.** 별·숙련도·출석으로 성능을 주지 말 것. 저장은 이 기기 localStorage(`lp_offroad_career_v1` · 유령 `lp_offroad_ghost_v1`)뿐이고 로그인을 요구하지 않는다
  - **칸 `id`(`a1`…)와 `LOOK_SKINS`·`LOOK_FLAMES` 의 순서를 바꾸지 말 것** — 별 저장과 방 메시지(`offroadLook`)가 번호로 가리킨다. 새 무늬는 맨 뒤에 붙인다
  - 별 기준 시간·점수(`lp-road-marks` 울타리)는 컴퓨터 운전자로 잰 값이다. 차·코스·코인 자리를 고치면 `python scripts/offroad_art/measure_road.py --pin`(약 25초). 길 그림은 `bake_road.py`, 무늬를 입힐 차 좌표 그림은 `bake_trucks.py --maps`(`lp-road-art` 울타리) — 울타리를 손으로 고치지 말 것
  - 사이트 공통 CSS 가 누른 단추를 `transform` 으로 살짝 옮긴다(`siteFooter.js`). **`transform` 으로 자리를 잡은 단추는 `:active` 에서 그 값을 지켜야 한다** — 안 그러면 누르는 순간 옆으로 튀어 클릭이 사라진다(도전 길 칸이 폰에서 안 눌렸다. 엔진 함수로 부르는 시험은 못 잡는다)
  - **오늘의 도전 도전장 (2026-12-23)** — 링크 `?day=<날짜 36진수>-<코스 id>-<기록 36진수>-<이름>` 하나에 기록이 다 들어 있고 서버는 쓰지 않는다. 받은 기록은 이 기기 `lp_offroad_day_friends_v1`(그날 것만). 지난 날짜 링크(30일까지)도 그날 경기를 열지만 별·도장·기록을 주지 않는다(`e.over`). 기록은 `dayRecord(e)`·`recordOf(e)` 로만 읽을 것 — `career.day` 를 직접 읽으면 지난 날짜 경기가 오늘 기록에 섞인다. **`dailyEvent` 가 고르는 순서를 바꾸면 이미 보낸 링크가 다른 경기를 가리킨다**(코스가 다르면 그냥 오늘의 도전으로 열린다)
  - 시험: `python scripts/test-offroad-road.py --only rules|play|kinds|screens|save|duel|room`(로컬 중계 · `duel` 은 `--day 0~6` 으로 나눠 동시에)
- **끊김·새로고침·느린 폰 (2026-12-23)**
  - 긴 프레임은 `driveStep` 을 0.035초 이하 조각으로 여러 번 돌려 계산한다(최대 0.25초). 한 프레임에 한 번만 움직이게 되돌리면 초당 20장 아래인 폰의 차가 느려진다. 차를 움직이는 새 코드는 `loop` 가 아니라 `driveStep` 안에 넣는다
  - 완주는 본인이 방에 적힐 때까지 되풀이해 알리고(`mpRepeatFinish`, 방장이 된 뒤에도), 모든 기기가 들은 기록을 간직한다(`toldMs`) — 다음 방장이 적는다. 기록 시각의 하한은 '그 차가 아직 달리던 마지막 소식'(`racingAt`)이다. 새 방장의 지금 시각으로 바꾸지 말 것(14초가 66초로 적혔다)
  - 공용 코어의 승계는 유예(오프로드 경기 중 60초)가 끝나는 때가 기기마다 조금 다르다 → 남의 승계를 받아들일지는 `_takeoverDue()` 로만 정한다(`core.test.mjs` TK1)
  - 도전 길 저장은 바꾸기 직전에 `syncCareer()` 로 저장된 값을 다시 읽는다(탭 두 개가 서로 지우지 않게)
  - 시험: `python scripts/test-offroad-recovery.py --only pace|tabs|reload|crash`
- 시험(한 번에 하나): `test-offroad-courses.py --courses=0-3|3-9|9-14` · `-teams` · `-tour` · `-rules`(기본·`--hosting`·`--capacity`·`--rooms`) · `-controls` · `-audio` · `-trucks` · `-results` · `-guide --only keys|start|touch` · `-room-layout` · `-ground`

**카붐문 (`/games/kaboomoon/`, id `kaboomoon`, 2026-12-25 공개).** 작은 달 하나에 최대 12명이 올라서서 동시에 쏘는 네온 포격전(한 판 2분쯤). 원천은 `scripts/kaboomoon/game/` 이고 `python scripts/kaboomoon/build.py` 가 페이지 울타리(`kbm:css|body|js`)와 소리를 넣는다(`--check`). **울타리 안을 손으로 고치지 말 것.** 규칙·방·수치·시험은 [game/README.md](scripts/kaboomoon/game/README.md)
- **주인공은 네온 색과 이펙트다(운영자, 2026-12-25). 동물·캐릭터 그림을 다시 입히지 말 것.** 그림 파일은 없고 전부 코드로 그린다. 홈 타일만 펠트 한 벌에 맞췄다
- 계급은 표시일 뿐 성능을 주지 않는다. 시즌은 진짜 보름달 주기(약 29.5일)이고 저장은 이 기기에만(`lp_kaboomoon_*`)
- 점수·배수(`CURL`)·로봇(`BOT`·`TUNE`)·먼지(`HAZE`)를 고치면 `game/tests/spam.cjs` 로 '똑같이만 당기는 사람'이 다 이기지 않는지 다시 재고, 소개 글(`game_about_content_kaboomoon.py`)·`lpHelpText.js` 의 숫자를 맞춘다
- 방 시험은 로컬 중계로만, 한 번에 하나: `CASE=basic|relay|late|leave|drop|reload|hide|twelve node scripts/kaboomoon/game/tests/room.mjs`
- **보기 (2026-12-25 오후, 운영자: "포탄이 흐리다" · "폰에서 전체 보기만으로는 정밀하게 못 한다").** 포탄은 그림 조각이 아니라 셰이더(`G.orb`)로 또렷하게 그린다 — `25-gl.js` 의 `FX`(빛 번짐)를 올리면 다시 흐려진다. 시점은 전체 ↔ 가까이(오른쪽 아래 작은 달 단추·두 손가락·휠·V) · 달 돌려 보기(단추를 누른 채 밀기·두 손가락·Q/E·오른쪽 끌기, 손을 떼면 내 대포로) · 겨누는 동안의 표적 확대 창. **시점은 기기마다 따로이고 방으로 보내지 않는다**(규칙 `10-rules.js` 는 시점을 모른다). 조작은 늘 '내가 위'인 화면에서 한다 — 겨누거나 뛰면 돌려 보던 달이 바로 돌아온다. 시점·손짓·키를 고치면 `STEP=aim|hands|hop|first node scripts/frontier/shot.mjs scripts/kaboomoon/game/tests/view.steps.mjs`(폰, 한 번에 하나)와 `ONLY=pc SZ=1280x720 DPR=1` 을 돌린다. 이 PC 가 바쁘면 판(100초)이 검사보다 먼저 끝나 `다시:` 로 멈춘다 — 게임 탓이 아니니 `DPR=1 SHOTS=0` 으로 다시
- **시험판 `?lab=1` (2026-12-25 오후, 운영자: "시험판 만들어줘 b로도진행").** 같은 페이지에서 주소 뒤에 `?lab=1` 을 붙였을 때만 켜지는 혼자 하기 전용 판이다: 대포 둘(균형포·중포) · 진행방식 둘(실시간 / 겨눠 두면 5초마다 모두 한꺼번에 발사) · 별 달 하나(많이 파이면 다시 차오른다) · 광택 장난감 화풍으로 구운 대포(포탄·폭발·달은 네온 그대로). 홈·목록 어디에도 링크하지 않고 계급·기록을 건드리지 않는다. 규칙·수치·시험은 `game/README.md` 의 '시험판' 절
  - **본판(주소에 `?lab` 이 없을 때)의 규칙은 시험판 손잡이로 바뀌지 않는다** — `lab.test.mjs same` 이 옛 규칙과 사건 단위로 견준다. 손잡이(`cfg.one`·`cfg.vb`·좌석 `cl`·`LAB`)를 고치면 이 시험과 `ONLY=old` 로 `lab.steps.mjs` 를 돌린다
  - **운영자가 정하기 전에는 시험판의 것을 본판에 옮기지 말고, 대포 종류·새 달·새 화풍도 더 넣지 말 것.** 구운 화풍을 시험판 대포에만 입힌 것은 내 해석이고(운영자 말은 "b로도진행"뿐), '동물·캐릭터 그림 금지'는 그대로다. 판단 기준은 아는 사람 두세 명이 시키지 않아도 '한 판 더'를 누르는지다. 계획·시안은 이 PC 에만 있는 `docs/kaboomoon/`(공개 저장소라 올리지 않는다)

**No service worker.** `public/sw.js` 는 레거시 설치본을 자폭시키는 루틴(캐시 전부 삭제 + 자기 등록해제)일 뿐이다. 모든 HTML 은 `siteFooter.js` 직전에 `navigator.serviceWorker.getRegistrations().forEach(unregister)` 인라인도 함께 넣는다. **캐싱 서비스워커를 다시 도입하지 말 것.** 2026년 4월 로또 재디자인 때 stale-SW 디버깅으로 몇 시간을 날렸다.

**Auth / backend.** Supabase 가 유일한 백엔드. 공용 클라이언트는 [public/js/supabase-config.js](public/js/supabase-config.js) 에 있고 `getSupabase()`, `signUp/signIn/signOut`, `getUser`, `onAuthChange`, `getDisplayName` 를 노출한다. anon/publishable 키는 공개 설계라 의도적으로 커밋돼 있다. **핵심 게임은 로그인 없이 플레이 가능해야 한다** — 인증은 소셜/멀티플레이 전용(`public/auth/`). 기존 게임에 로그인 게이트를 추가하지 말 것.

**모바일 WebView 주의.** RLS 로 보호된 테이블을 카카오톡 인앱 브라우저에서 직접 SELECT 하면 **무음 실패**한다. 채팅·소셜 읽기는 반드시 SECURITY DEFINER RPC 로만 할 것.

**canvas 모달 클릭 함정.** 부모의 `touchstart preventDefault` 가 click 합성을 취소해서, 새 모달 클래스를 `closest('.overlay')` 목록에 추가하지 않으면 **모바일에서만** 버튼이 무반응이 된다. 진단이 매우 어려우니 새 모달 추가 시 반드시 확인.

**Bot protection (Cloudflare Turnstile).** `supabase-config.js` 에 `TURNSTILE_SITE_KEY` 상수가 있다(기본 빈 값 = 비활성). 값을 넣으면 인증 폼이 Turnstile 위젯을 렌더하고 토큰을 Supabase 로 넘긴다. 활성화하려면 (1) Cloudflare → Turnstile → 사이트 추가(`luckyplz.com`, Managed), (2) SITE KEY 를 상수에, (3) SECRET KEY 를 Supabase → Authentication → Captcha protection 에 넣는다. 둘이 맞아야 하며, 클라이언트 키만 배포하면 Supabase 가 모든 인증을 거부한다.

**i18n & SEO.** 게임은 `?lang=` 쿼리로 16개 언어를 지원하며 `hreflang` alternate 와 JSON-LD `ItemList` 가 [public/index.html](public/index.html) 에 있다. 정규 도메인은 `https://luckyplz.com/`. 페이지를 추가하면 canonical/OG 블록을 복제하고 **`python scripts/gen-sitemap.py` 의 목록에 추가한 뒤 다시 돌린다**. sitemap 은 더 이상 손으로 관리하지 않는다 — 손 관리 시절 메인 6종 중 `/games/dice/` 가 통째로 누락돼 있었다. 생성기는 등록한 URL 이 실제 파일로 존재하는지도 검증한다. `.lang-bar` 는 `public/js/langBar.js` 가 주요 5개(en/ko/ja/zh/es) + "🌐 More" 드롭다운으로 정리한다.

**구조화 데이터.** 전 게임이 JSON-LD 를 갖는다(BreadcrumbList). 콘텐츠가 붙은 페이지는 FAQPage 도 함께.

**FAQPage 는 화면이 진실원천이다.** 스키마를 손으로 쓰지 말고 `python scripts/sync-faq-schema.py` 로 화면 Q&A 에서 생성한다. 손으로 관리하던 시절 영어 랜딩 3종은 스키마와 화면 문구가 같은 뜻의 다른 문장으로 갈라져 있었고(= 화면에 없는 Q&A 를 선언한 상태), `/games/ladder/` 는 화면에 Q&A 6개가 있는데 스키마가 없어 17종 중 유일하게 리치결과 자격이 없었다. 스크립트는 `<details>`(랜딩)·`<dl class="lp-faq">`(게임)·`<dl class="lp-seo-faq">`(홈) 세 마크업을 모두 읽고 `Q. ` 접두어를 뗀다. **구글은 2026-05-07 부터 FAQ 리치 결과를 어느 사이트에도 보여 주지 않는다**(검색 센터 변경 기록 2026-05-08, 안내 문서는 6월에 삭제). 그래서 FAQPage 를 화면에 맞추는 일은 '구조화 데이터는 화면 내용을 그대로 나타낼 것' 규정을 지키는 일일 뿐 검색 결과 모양은 바뀌지 않는다 — 리치 결과를 노리고 FAQ 를 늘리지 말 것.

**델타-브이(`orbit`)·로켓 착륙(`starship-lander`) — 첫 판 손질 (2026-12-24).** 델타-브이는 2026-12-25 부터 숨겼다(위 '숨긴 게임' 절) — 로켓 착륙은 그대로 보인다. 처음 온 사람이 화면이 시키는 대로 해도 첫 1~2분에 터져서 그만두던 것을 고쳤다. 되돌리지 말 것:
- **화면이 알려 주는 대로 하면 살아야 한다.** 로켓 착륙의 STOP 선은 0.32초 앞서 그린다(`LINE_LEAD`) — 선이 땅에 닿을 때 누르면 0.2초 늦어도 다섯 단계 모두 산다. 선·'지금 분사!'(`CUE_*`)·착지 한계 가운데 하나를 고치면 셋을 같이 본다. **글자 신호는 보고 나서 누르니 0.3~0.5초 늦는다** — '지금 분사!' 뒤 0.8초 안에 누르면 모자란 만큼 엔진이 더 민다(`HELP_*`, 최대 1.8배, 착지 한계의 8할 빠르기까지라 등급은 거의 '겨우'). 이게 없을 때 보통 손(0.35초)은 2·3단계에서 절반 넘게 터졌다. 델타-브이 2번의 초록 선도 '지금 꺾어도 안 부서지는 만큼'만 눕고, 4·5·6번의 주황 '점화' 표시(`ignAt`)는 공기 저항까지 센 정지 거리 + 0.7초다(0.6초 이르거나 0.5초 늦어도 산다. 전에는 표시에 닿는 순간 눌러도 터졌다). 4·5번은 늦은 만큼 엔진이 더 민다(`up`) — **6번에는 넣지 말 것**, 잡는 상자 앞에서 튀어 올라 0.5초 늦은 손의 성공이 40/40 → 14/40 이 됐다
- **델타-브이 2~5번은 '말풍선이 시키는 대로만 하는 사람'이 깨야 한다** — 말풍선·표시·착륙 도움·판의 값을 고치면 `node scripts/firstplay/obey_orbit.mjs fpa 2`(그리고 `3`·`4`·`5`)를 돌린다. 처음 재 봤을 때 2번 0% · 4번 18% · 5번 0% 였다
  - 화살표는 **누를 단추 하나**를 짚는다. 방향판 전체를 짚었더니 맨 위 ▲ 를 누르라는 말로 읽혔다(도킹 `dockSay` — 그 단추가 같이 빛난다). 가만둬도 되는 때에는 단추를 짚지 말고 '잘 가고 있어요'(4번 처음 4.5초 — 단추를 짚으면 계속 누르다 지나친다). 말풍선은 별 셋을 딸 때까지 남긴다(한 번 깼다고 없앴더니 다시 할 때 헤맸다)
  - 기울기는 단추를 떼도 몇 초 더 간다 → 기둥 쪽 안내는 지금 기울기가 앞으로 만들 옆 속도(`20·a`)까지 센다. 안 세면 말이 사라질 때까지 누른 사람이 100 m 지나친다
  - 2번 '공기가 세요'(`st.cq`)는 압력이 다시 오르면 몇 번이고 되풀이한다. 'MAX-Q 를 지났다'는 **최대 추력인데 압력이 1초 넘게 내려갈 때만** — 추력을 줄여서 내려간 것을 지난 것으로 알면 다시 켜자마자 부서진다
  - 4·5번 점화 뒤 옆은 유도 컴퓨터가 맡고(`padV` · 누른 쪽으로 가고, 떼면 가운데 8 m 앞에서 선다), 땅에서 60 m 아래는 엔진이 최소로 계속 타면서 눌러도 살살 민다(`soft` · 뗀 불꽃은 `idl` 로 확 작게, 같은 크기면 눌린 채 고장 난 줄 안다). 말은 높이에 맞는 빠르기로 하나만 고르고, 누르기 시작했으면 충분히 느려질 때까지 '꾹' 하나로 간다(`landSay` — 중간에 떼라고 하면 0.5초 뒤 다시 누르라고 하게 된다). 80 m 아래는 읽을 틈이 없으니 '꾹 · 떼요 · 톡톡' 셋만. **거기서 꾹 누르고 있으면 8 m 에서 4.6 m/s 까지 줄여 그대로 내려앉고(`SINK`·`SINKH`, 별 둘), 짧게 톡톡 누르면 거의 세운다(별 셋 = 3.5 이하).** 어느 쪽도 떠 있거나 다시 올라가면 안 된다 — 뗐다가 다시 꾹 누르면 끝없이 올라가 연료가 바닥나던 고장이 있었다(느리거나 오르는 중이면 무게보다 약하게 민다). 말이 '꾹'에서 '톡톡'으로 바뀌는 것도 톡톡으로 될 만큼 느려진 뒤다(`uT`). 이 식·`SHIP.lead`(5번 점화 표시를 0.2초 더 일찍)를 고치면 `hands_orbit.mjs` 로 끝까지 꾹·뗐다가 또 꾹·박자 톡톡까지 잰다. 5번 활공은 손을 떼면 미끄러질 거리로 ◀·▶ 를 고른다. 뒤집은 뒤 추력을 켜기 전에는 ◀·▶ 를 말하지 않는다(날개가 없어 눌러도 옆으로 안 간다)
- **실패 글은 실제로 어긴 것을 말한다** — 내려온 속도·옆 속도·기울기·자리를 따로(`landWhy`, 로켓의 `tower`·`tip_rise`·한쪽 다리만 걸친 `why_leg`·연료가 떨어진 `why_dry`). 여러 개를 어겼으면 **가장 크게 어긴 것**부터(`rushed` — 212 m/s 로 떨어졌는데 '수평을 맞추라'고 했다). 별과 성공은 카드에 **보이는 숫자로** 판정한다(`r1` — '중심 14.0 m'인데 '14 m 이내'에서 떨어졌다). 별은 속도를 0 으로 되돌리기 **전에** 잰다(4·5번이 그 반대라 5.5 m/s 로 닿아도 별 셋이었다). 별 셋을 놓치게 한 칸은 카드에서 주황으로 짚고(`LK`) 그 아래 '어떻게' 한 줄을 단다(`HOWTO` · `hw_*`) — 모형에게 그 말대로 시켜 실제로 별이 오른 말만 넣는다
- 델타-브이: 첫 점화는 단추를 처음 누를 때까지(최대 5초) 기다려 준다 · 단 분리 단추는 엔진이 식는 0.3초(화면 시간 — 1단은 3배속이다) 동안 흐리고, 되면 켜지며 '지금!'(그 전에 누르면 부딪힌다) · 2단에서 실패하면 '2단부터'(별 둘까지, 도전장 기록 없음) · 빨리감기는 기다리기만 하는 동안에만(2단 ×12→18, 도킹 ×3→5 — 높이가 맞기 6초 전에 풀린다, 5번 활공 ×3) · 4·5·6번은 내릴(잡힐) 자리에 초록 빛기둥(`landBeam`) · 고도계는 기체의 **가장 낮은 점**에서 잰다(5번이 4.5 m 낮게 나와 '0 m'에서 추력을 뗀 사람이 부서졌다) · 6번 최소 추력 0.30(0.42 는 무게와 거의 같아 한 번 뜨면 못 내려왔다) · 6번 탑 근처의 옆 움직임은 유도 컴퓨터(`SUPER.hold…`)가 맡는다 — 누르면 4 m/s 까지, 떼면 선다(상자에 가까울수록 느리게) · '포획!' 창이 닫혀도 0.5초는 잡힌다(`can(st)`)
- 로켓 착륙: 첫 착륙에는 도우미(`coach`, 저장 `lp_lander_ok`)가 붙는다. 캔버스 크기는 `ResizeObserver` 로 잡는다 — **실제 사이트에서만** 단추가 화면 밖으로 밀렸다(받는 순서 차이라 로컬에서는 한 번도 안 보였다). 결과 카드의 '어떻게' 한 줄(`T.how`)은 잰 말이다 — '지금 분사!' 를 보고 누르면 늘 HARD, STOP 선이 땅에 닿을 때 누르고 멈추면 떼면 GOOD, 이어서 톡톡이면 PERFECT. 단계 이름은 **떨어지는 길의 반대쪽**에 쓴다 — 겹침을 피하려고 STOP 선을 숨겼더니 '선이 안 보인다'고 했다. 신호 글자는 '지금 분사!' → 누르는 동안 '그대로 꾹!' → 한계의 6할보다 느려진 뒤에만 '톡톡!'(`TAP_V`·`HOLD_V` — 한계 4.8 에 4.4 로 떨어질 때 '톡톡!' 이라고 했더니 그대로 따른 사람이 터졌다). GOOD 에는 200점이 더 붙는다(12-24 이전 도전장 점수와 조금 어긋난다). 착지 한계나 `HELP_*` 를 고치면 이 말도 다시 잰다
- 로켓 착륙 — **옆으로 옮기는 안내('⟲ 🔥 함께!')를 따라 해도 살아야 한다.** 위에서 떨어지는 것만 재다가 놓쳤다: 말대로 누르면 로켓이 다시 떠올라 ✕ 가 착륙장을 지나치고, 왔다 갔다 하다 연료가 바닥났다(화성은 셋 중 둘이 터졌다). 지금은 화살표+분사 중에는 떠오르지 않고(`STEER_VY`), 바람은 땅에 가까울수록 약하고(`windK` — 힘·✕ 예측·바람 표시가 같은 값), 땅 바로 위에서는 덜 눕는다. 착륙장 판정은 ✕ 가 초록인 폭보다 조금 넓다(`onPadX`). 이 가운데 하나라도 고치면 `hands_lander.mjs` 를 **처음 자리에서부터**, 그리고 `DROP=1`(바로 위에서)로 둘 다 돌린다
- 델타-브이 소개 카드가 화면보다 길면(320 px 의 es·pt, 눕힌 폰) `fitBrief()` 가 단추 줄을 화면 아래에 붙인다 — '시작'은 늘 보여야 한다. 도킹 막판은 할 일이 없으면(안내가 없으면) 1.2 m 앞까지 ×3
- 친구에게 보내는 도전장: `/games/orbit/?ch=<임무>.<기록>` · `/games/starship-lander/?ch=<단계>.<점수>.<바람 씨앗>`. 임무·단계 번호나 점수 식을 바꾸면 이미 보낸 링크가 어긋난다

**버거 셰프(`burger`) — 주문서와 결과 카드 (2026-12-25).** 처음 온 사람 셋이 모두 주문서를 잘못 읽어 고쳤다. 되돌리지 말 것:
- **주문서의 견본 버거는 접시·조립 버거와 다른 그림이다.** 정측면 전용 모델(`scripts/blender/mascot_burger.py` 의 `f_*_side` → `-- foodside` 로 굽고 `python scripts/build_arcade_mascots.py burger_side`, 나오는 숫자는 `SIDE_META` 에, **그림 주소 뒤 `?v=` 지문도 새로** — `/assets` 는 하루 캐시라 어제 해 본 사람에게 옛 그림과 새 숫자가 섞인다). 실제 비율로 얇게 만들면 폰에서 치즈가 2.9px 이라 빵 위에 있는지 안 보인다 → 한 층은 `SIDE_MIN`(폰에서 약 8px)보다 얇아지지 않고, 재료마다 윤곽과 색이 다르다. 운영자 규칙: 가운데가 뾰족한 치즈 금지 · 아래층을 뚫고 내려오는 양상추 금지
- **새 주문서 위에는 아무것도 덮지 않는다.** 완성 도장과 끝난 주문서는 시계가 다시 가기 전(0.46초)에 치우고, 레벨 알림판은 주문서 옆에 띄운다 — 도장이 0.3초 남아 있던 것 때문에 처음 온 사람 둘이 재료를 잘못 읽었다
- 시작 글·안내 줄은 `BURGER_I18N`(`howTo`·`hintLine`)에만 둔다. `lpGameText.js` 에 다시 넣으면 두 곳이 어긋난다. 점수판 이름은 공용 사전에서 오니 `score`·`level`·`best` 를 이 표에 넣지 말 것
- 윗줄 제목은 `fitTitle()` 이 한 줄 → 두 줄 → 감춤으로 맞추고, 결과 카드의 긴 순위 글은 그 상자 안에서만 스크롤한다(아래 단추가 밀리지 않게). 글·크기를 고치면 `node scripts/firstplay/fit_burger.mjs <칸>`
- **판을 치던 손이 새로 뜬 단추에 걸리지 않게 한다 (2026-12-25).** ① 멈춘 판은 어디를 눌러도 이어진다 — 위쪽 단추·Space·게임판이 모두 `togglePause()` 한 곳으로 가고, 멈춘 직후·이어진 직후 0.3초의 게임판 누름은 버린다(`boardFrom`), 접시를 덮는 이동 단추 줄은 0.5초 늦게 뜬다 ② 결과 카드는 뜬 뒤 0.7초(손이 계속 치면 멎고 0.35초 뒤까지, 길어도 1.8초) 단추를 흐리게 잠근다(`showEnd`) — 전에는 결과를 보기도 전에 '다시하기'나 '게임 홈'이 눌렸다. 고치면 `pause_burger.mjs`(눕힌 폰 844×390 포함)와 `end_burger.mjs` 를 하나씩 돌린다(바쁜 PC 에서는 누름이 늦게 닿아 거짓 실패가 난다)

**루도(`ludo`) — 첫 판 손질 (2026-12-25).** 처음 온 사람이 열 번 넘게 굴려도 말을 못 꺼내고 구경만 하던 것을 고쳤다. 되돌리지 말 것:
- **규칙은 `/*ludo-rules:start…end*/` 울타리 안 순수 함수 한 벌**이고 혼자·봇 판(`hostRoll`…)과 방(`v2Apply`)이 같이 부른다 — 한쪽에만 규칙을 넣지 말 것. 기본은 말 2개(약 5분) + **쉬운 출발**: 말 둘이 나와서 시작하고, 기지의 말이 못 나왔거나 아무것도 못 움직인 굴림이 두 번 잇달으면 세 번째는 어떤 눈이든 나가고 들어간다(삼세번). **판 위에 말이 하나도 없으면 차례를 넘기지 않고 그 자리에서 이어서 굴린다**(`bareRule` — 늦어도 세 번째에 나가니 구경만 하는 차례가 없다). 삼세번의 약속은 쓸 때까지 남는다(잡기를 골라도 다음 굴림에 그대로). 봇도 똑같고 주사위 눈은 건드리지 않는다. 끄면 6 이 나와야만 나오는 옛 규칙. 6 은 쓸 말이 없어도 한 번 더 준다. 전부터 하던 사람의 저장된 설정은 말 4개로 남긴다
- 잰 값(`node scripts/ludo-sim.mjs 1200 2e|4e|4o`, 사람 흉내 1 + 봇 3): 한 판 20분 → 4.1분 · 첫 말까지 평균 6번(최악 44번) → 처음부터 나와 있음 · 처음으로 말을 고르기까지 보통 10초(옛 규칙은 1분 남짓, 운 나쁘면 10분) · 내 차례 사이 10초 → 3.7초 · 승률은 그대로 약 25%. 규칙·봇·박자(`PACE`)를 고치면 다시 재고 `LEN_MIN` 과 소개 글(`game_about_content_ludo.py`)의 숫자를 맞춘다
- 잡힌 흔적(`hit`)은 자리 카드 위 꼬리표로 남고 **그 자리가 다시 굴릴 때** 지운다. 톱니바퀴 = 설정(그만둬도 '이어하기'로 돌아온다). '시작'과 '한 판 더'는 화면 아래에 붙어 있어 어느 폰에서도 보여야 한다. 결과 창은 마지막 골인을 1.5초 보여 준 뒤에 뜨고 0.9초 동안 누름을 받지 않는다(주사위를 굴리던 손이 '전체 홈'을 눌러 나가 버렸다)
- **고르는 순간** — 말이 칸보다 커서(키가 한 칸 반) 처음 온 사람 아홉 가운데 여섯이 여기서 헤맸다. 고를 말이 둘 이상이면 발밑·길·도착 고리·꼬리표 테가 말마다 한 색이다(`PATHC`) · 도착 고리는 바닥에 그리고(얼굴 위에 그리면 '그 말을 잡는다'로 읽힌다) 바로 윗칸이면 머리 위 ▲(`upAt`) · 도착 칸이나 고를 말을 가린 말은 고르는 동안 **자기 칸 안으로 작아진다**(`aside`·`MV.duck` — 흐리게 비치게 했더니 둘이 '잡을 수 있나?'·'도착 예상 그림자?'라고 했다) · 위아래로 붙은 내 말은 좌우로 비켜선다 · 꼬리표는 도착 칸 위에 달되 거기 말이 서 있으면 아래로 내린다(`m.ty` — '안전!'이 내 앞말의 발밑을 덮었다). 단추처럼 보이니 꼬리표를 눌러도 그 말이 간다 · 그다음은 말 그림이 먼저다(`pawnAt`) · 키보드는 꼬리표가 붙은 말부터 빛난다(`keyFirst`)
- 주사위는 멈추면 **나온 눈이 정면**이고 위에 숫자가 뜬다. 다음 자리로 옮기는 순간 숫자를 지운다(앞사람 숫자가 남아 둘이 '고양이가 그 눈을 굴렸나' 했다) · 집 앞의 말이 눈이 커서 못 가면 'N칸 남음' · 떠 있는 글자는 서로, 그리고 가운데 알림판을 비킨다(`floatText`) · 가운데 알림이 남의 일이면 이름을 앞에 붙인다(`whose`) · '다음엔 꼭 출발!/골인!'은 내 자리에만(봇은 그 차례에 다른 말을 고르기도 한다) · 캔버스는 판보다 크다(`PADX`·`PADY`, 끝줄에 선 말의 머리)
- 봇이 한 차례에 두 번째·세 번째 굴릴 때(`PACE.nq`·`nz`), 그리고 내가 고를 것이 없는 동안(말이 하나 남았거나 모두 기지, `idleMe`)은 봇이 빨라진다 — '굴리기만 하는 마지막 1분'이 가장 심심했다. 봇이 6 을 잇달아 내면 '봇 주사위가 더 좋다'고 의심하니 결과 창 한 줄이 '똑같이 무작위'라고 답한다
- 처음 세 번 고를 때만 윗줄이 '말을 누르면 같은 색 길로 가요'다(`pickFirst` · `lp_ludo_picks`) · 골인이 하나 남은 자리는 '말 하나 남았어요'로 알린다(`oneLeft` — 셋이 '갑자기 끝났다'고 했다) · 색종이는 이 기기에서 하는 한 사람이 이겼을 때만(`ourJoy`, 돌려 하기·구경은 늘) · 결과 창에서도 Enter·Space 로 '한 판 더' · 창이 떠 있는 동안 판 위로 솟은 말 머리는 자른다(`--cut`) · 봇 성격 이름은 320px 폰의 주사위 옆에서도 안 잘리게 세 글자
- 혼자 하는 판은 설정·도움말을 읽거나 화면을 떠난 동안 멈춘다(`reading()`). 판 캔버스는 누름을 받지 않아(`pointer-events:none`) 판이 열렸는지는 body 의 `ingame` 으로 알린다 — 떼면 대화 단추가 판을 덮는다
- 시험: `node --test scripts/ludo-rules.test.mjs`(규칙 · 혼자 판과 방이 같은 결과인지) · 방 `node scripts/mp/ludo_first.mjs`(로컬 중계, 약 3분)와 `node scripts/mp/run_turn.mjs ludo` · 진짜 터치·키로 첫 판 끝까지 `SZ=360x640 node scripts/frontier/shot.mjs scripts/firstplay/ludo_round.steps.mjs --base <주소> --timeout 415`(2~5분, 실제 사이트에서도)

**첫 방문자 시험 도구 `scripts/firstplay/` (2026-12-24).** 소스를 모르는 하위 작업자가 화면 사진만 보고 진짜 터치·마우스·키로 논다(생각하는 동안 게임 시계가 멈춘다). 새 게임과 첫 화면을 고친 게임은 이것으로 폰 360×640·390×844·PC 를 '끝까지 → 다시' 해 보게 한다. 쓰는 법·함정은 그 폴더의 README.

**공용 설정 화면 — 랜덤뽑기 10종 + 오목·리버시·장기 (2026-12-23, 운영자 요청).** 이름 넣기·옵션·방 만들기 화면이 한 벌이다: 게임 색 펠트 무대 + 흰 카드 + 노란 시작 단추. **운영자 규칙: "설정할 때마다 중요 버튼이나 위치가 변경되지 않게"** — 시작·같이 보기·이름 칸·카드가 사람 수·선택·언어·방 입장에 따라 1px 도 움직이면 안 된다.
- 원천은 `scripts/setup_kit/setup.css` 한 장이고 `python scripts/setup_kit/inject.py` 가 13개 페이지 울타리(`lp-setup-css`)에 넣는다(`--check`). **울타리 안을 손으로 고치지 말 것.** 동작은 `public/js/lpSetup.js`(이름 칩·붙여넣기 나누기·−/+·언어 단추·방 칸·글자 맞춤), 펠트 결은 `felt.py` → `public/assets/setup/felt.webp`. 게임마다 다른 것은 색 셋(`--st-bg` 벽 · `--st-tint` 단추 · `--st-shade` 그늘 r,g,b)과 위 그림뿐이다. 보드게임 셋은 `.bd-*` CSS 를 각 페이지가 똑같이 들고 있다 — 하나를 고치면 셋을 같이 고친다
- **자리 고정은 이렇게 지킨다**: 화면 = 위 그림 / 가운데 카드(여기만 스크롤) / 아래 시작 줄. 숨길 칸은 `display:none` 이 아니라 `visibility:hidden`, 갈아 끼우는 칸은 같은 격자 칸에 겹치기(`.bd-swap`), 안내 글은 줄 수만큼 높이를 미리 잡기, 긴 글자는 칸을 늘리지 말고 `LpSetup.fit` 이 글자를 줄이기
- 방: 시작 줄의 `data-st-room` 단추가 **방 만들기 창을 바로** 연다(👥 허브를 거치지 않는다) → 만들면 초대 창이 이어서 열린다. 이 단추에 `lp-room-online-btn` 클래스를 붙이지 말 것(siteFooter 의 `!important` 가 덮는다). 방 만들기·초대·대기실은 `lpRoomsUI.js` 의 `KIT` 테마가 같은 카드 모양으로 그린다 — `html.st-kit`(lpSetup.js 가 붙인다)일 때만이고 다른 게임은 어두운 기본 모양 그대로다. 공개 범위를 바꿔도 창 높이가 같도록 `.lpr-accslot` 이 자리를 잡아 둔다
- 보드게임은 '온라인' 모드 타일이 없어지고 아래 '같이 하기' 단추 하나로 들어간다(`K.create({sheet:true})`). `?play=friends` 는 방 만들기 창을 연다. 하네스에서 방을 만들 때는 `turn_h.mjs` 의 `openRoom()` 을 쓴다(창을 거친다)
- 이름 묶음(`groups.js`)은 **로그인 없이 이 기기에 저장**되고 게임끼리 함께 쓴다. 로그인하면 계정 묶음도 같이 보인다
- 폰에서 떠 있는 단추(메신저·방·도움말)가 판의 칸을 덮으면 그 칸에 둘 수 없다 — 보드게임은 메신저를 윗줄 소리 단추 옆으로 옮겼다. 게임 화면에 무엇을 더하면 판의 모든 칸이 눌리는지 `elementFromPoint` 로 잰다
- 시험(전부 `node scripts/frontier/shot.mjs <대본>`, `SLOT=a|b|c` 로 2~3개 나란히): `stable.steps.mjs`(자리 고정 — 단추를 하나씩 다 누르고 언어도 바꾼다) · `overflow.steps.mjs`(언어 전부 × 320px·PC) · `groups.steps.mjs`(이름 묶음) · `first_run.steps.mjs`(진짜 입력으로 첫 판부터 '다시'까지, `G=<게임> V=p|s|l|d`). 방은 `G=<게임> node scripts/setup_kit/room_online.mjs`(진짜 페이지 3장, 로컬 중계 — 게임별 환경변수는 파일 머리말). **설정 화면을 고치면 stable·overflow 는 필수, 방 단추·창을 고치면 room_online 까지**
- 팀뽑기 가챠 기계는 미리 구운 그림이다: `scripts/blender/team_gacha.py` → `scripts/build_team_gacha.py` → `public/assets/team/` (뚜껑·모터·교반 막대는 따로 구운 층, 자리 값은 페이지의 `TG` 울타리 — 손으로 고치지 말 것)
- **팀뽑기 가챠 방식 3가지 (2026-12-23, 운영자 요청)** — `drawMode` = `auto` 올자동 / `hand` 직접 돌리기 / `tap` 눌러서 뽑기(기본). 어느 방식이든 삼발이 막대가 계속 젓고(`GachaMachine` 의 `sa·sw·on`), 시작할 때 뚜껑이 열려 명단 순서대로 이름표 붙은 캡슐이 들어간다(`TD` 의 `fill` 장면 — 뽑는 순서를 미리 보여 주지 않으려고 명단 순서다). 직접·눌러서는 **사람이 할 때까지 기다린다**(저절로 안 넘어간다), 뽑는 중 '자동' 단추로 바꾼다. 캡슐 색 = 명단의 이름 칩 색이라 뽑히는 캡슐도 그 색을 골라 내보낸다(`M.pick`)
  - 같이 보기: 방장이 뽑은 순간(경과 초)을 방 상태 `game.draw.tp[]` 에 적고 손님은 그 시각에 같은 캡슐을 뽑는다. 방장이 나가면 새 방장이 이어서 뽑고, 방장이 건너뛰면 남은 신호를 한꺼번에 보낸다. 다시 보기·옛 방(v1)은 올자동. LPV2 공용 블록은 고치지 않았다
  - 시험: `ONLY=<1..8> node scripts/frontier/shot.mjs scripts/setup_kit/team.steps.mjs` · 방 `G=team WAIT=40 node scripts/setup_kit/room_online.mjs` 에 `LATE=1`(새로고침한 손님) · `DROP=1`(방장 끊김) · `SKIP=1`(방장 건너뛰기) · `PRE="drawMode='hand';syncOptUI()"`

**떠 있는 대화(메신저) 단추 자리 (2026-12-25).** 기본 자리(오른쪽 가운데 46px)가 폰에서 거의 모든 게임의 판이나 누를 것 위였다. 게임마다 옮기지 않고 `public/js/lpChrome.js` 의 '대화 단추 자리'(`placeMsg`)가 화면마다 빈 자리를 고른다. **새 게임에서 `#lpMessengerLauncher` 를 자기 CSS 로 옮기지 말 것** — 자기 CSS 로 정한 게임(공용 설정 화면 13종·은하 개척·방구차 레이스·윷놀이 등)과 사용자가 끌어다 놓은 자리는 공용 규칙이 건드리지 않는다.
- 폰의 놀이 중: '← 전체 홈' 옆 ▦ 칸(놀이 중에는 ▦ 가 쉰다) → 윗줄 빈 틈 → 기본 자리 → 판 옆 여백 → 정 없으면 ⋮ 손잡이 안(새 메시지 수는 손잡이에 붙는다). 말이 긴 언어(영어·독일어 등)에서 ▦ 칸이 모자라면 놀이 중에만 '← 전체 홈' 이 `←` 로 줄어든다. 눕힌 폰·PC 는 기본 자리가 비어 있으면 그대로 둔다. 첫 화면은 누를 것 위일 때만 오른쪽 가장자리의 가까운 빈 높이로 비킨다. **손가락·휠·키로 화면을 굴리는 동안에는 옮기지 않는다**(`msgRolls`) — 굴리면 빠질 것까지 피하느라 게임 목록에서 멈출 때마다 단추가 뛰었다
- 한 번 고른 자리는 막히거나 첫 화면으로 돌아갈 때까지 지킨다 — 놀이 중에 단추가 돌아다니지 않게. 판이 열렸는지는 `LpAutoPauseQ` 등록 · 화면을 채우는 캔버스 · body 클래스 `BOARD_CLASSES` 로 안다. **캔버스 없이 판을 그리는 새 게임은 판을 열 때 `body` 에 `ingame` 을 단다**. 단추를 오래 눌러도 10px 넘게 끌지 않았으면 자리를 저장하지 않는다 — 저장하면 그 게임의 윗줄 자리가 홈과 다른 게임에도 박힌다
- 공용 규칙 밖의 자리 셋: ① 도구 소개 페이지(게임을 창으로 품은 쪽)는 바깥 단추 하나뿐이고 좁은 화면에서는 떠 있는 윗줄에 앉는다 — 창 속 게임은 `lpMessengerBar.js` 의 `framed` 가 단추를 만들지 않는다 ② 카레이싱·브롤런은 달리는 동안 순위 칸 머리의 빈 오른쪽 ③ 마작 솔리테어의 ⋮ 손잡이는 홈 단추 바로 아래이고 `clearCorner()` 가 구석의 패를 비켜 앉힌다 — 손잡이 자리(CSS)를 옮기면 그 함수의 37·74 도 같이. 시험 `ONLY=land|tiles|race|bar … scripts/setup_kit/messenger_pages.steps.mjs`
- 시험: `G=<게임,…> S=360x640,844x390 node scripts/frontier/shot.mjs scripts/setup_kit/messenger.steps.mjs --timeout 110`(`TOUCH=1` 은 열기·닫기·새 메시지 수·끌어 옮기기까지, `ROLL=1` 은 굴려도 단추가 가만있는지 — `G=list` 는 `/games/` 목록). 윗줄을 고치면 `L=ko,en,de` 로 좁은 폰(360px)을 꼭 본다. 새 게임은 그 대본의 `START` 에 한 줄을 넣는다

**OG 이미지.** 링크로 공유되는 모든 페이지는 내용에 맞는 OG 이미지를 갖춰야 한다. 생성기는 `scripts/gen-og-games.py`(게임별), `scripts/gen-og-main.py`(사이트 대표). 폰트는 `scripts/og-fonts/`.

**운영 상황판 `/ops/` (2026-11-12).** GA4 는 운영자가 보기 어려워 1st-party 방문 통계를 따로 쌓는다. 흐름: `public/js/lpTrack.js` 의 `LpStat`(모든 페이지) → `POST /api/p` = **Cloudflare Pages Function `functions/api/p.js`**(국가·도시·통신사·기기·유입·검색어를 붙이고 봇 UA 는 버림) → Supabase RPC `lp_stat_ingest` → `lp_hits`/`lp_events`. 화면은 관리자(`is_admin()`)만 RPC `lp_ops_board`·`lp_ops_sessions`·`lp_ops_live`·`lp_ops_days` 로 읽는다. SQL 원본 `supabase/migrations/2026-11-12-ops-stats.sql`.
- IP·쿠키 저장 없음. 방문자·세션 id 는 localStorage 무작위 uuid. 운영자 기기는 `/ops/` 를 연 순간 `lp_stat_me=1` 로 표시돼 기본 집계에서 빠진다
- 머문 시간 = 화면에 보이는 동안 + 마지막 조작 후 30분 이내만. 한 페이지뷰는 시작 1번 + 15초·1분·이후 4분마다 + 숨김 때 갱신(같은 내용 upsert 라 유실돼도 됨) — **Workers 무료 한도(하루 10만 요청)** 를 쓰니 주기를 줄이지 말 것
- 랜딩 iframe 속 게임은 페이지뷰를 만들지 않고 이벤트만 부모 페이지뷰에 붙인다. 로컬은 `?lp_stat=1` 로 켜고 `server.py` 가 `/api/p` 내용을 찍기만 한다
- 원본 400일 + 200만 행 상한, 일별 요약 `lp_stat_days` 는 영구. 청소는 수집 호출 0.4% 확률(pg_cron 불필요)
- **상관 서브쿼리 금지** — 페이지별 플레이 수를 상관 서브쿼리로 썼다가 30일 조회가 23초 걸렸다(조인으로 0.13초)
- **게임 성적표·행동 지표 (2026-12-06, [docs/ops/OPS_FACTORS.md](docs/ops/OPS_FACTORS.md))** — "실제 사람이 어떤 게임을 더 하고 더 오래 하는가"는 이 카드로 본다. 순위 기준은 그 게임을 **해 본 독립 단위 수**(단골 묶음·단체 접속은 1로 접고 나머지는 방문자 1명씩)이고, 해 본 비율(90% 구간)·유효 시간 중앙값·다시 옴·편중 칩을 같이 본다. **조회 수나 머문 시간 합계로 게임 순위를 말하지 말 것** — 28일치에서 윷놀이 시간의 99%가 두 집단이었고, 반으로 나눠 다시 세면 시간 합계 1위는 39%만 같았다. 계산은 `opsEval.js` 의 `games()` 한 곳, 터미널은 `node scripts/ops-eval.mjs --games`
  - 분류에 **운영자 주변(추정)**(운영자 PC 와 같은 유선 회선·같은 날의 다른 기기)과 **아는 사람**(운영자가 '누구인지 확인'에서 붙인 표시, `lp_ops_tags`)이 있다. 연 단위 15 미만은 '표본 부족'으로 순위에서 뺀다. **조작 신호는 일일 평가의 사람 분류에 쓰지 않는다** — 신호 도입일에 사람 수가 계단처럼 뛰어 추세 판정이 거짓이 된다
  - **행동 신호** — `lpTrack.js` 가 페이지뷰마다 `wat`(유효 시간: 조작 뒤 3분 이내)·`act`(손 댄 시간)·`inp`(조작 횟수)·`fi`(첫 조작까지)·`rd`(조작 묶음)·`rm`(초대 방 코드의 해시)을 **기존 비컨에 실어** 보낸다. 비컨을 늘리거나 입력 내용·좌표를 수집하지 말 것. DB 는 `supabase/migrations/2026-12-07-ops-behavior.sql`(운영자 적용, [docs/OPERATOR_SQL_2026-12-07.md](docs/OPERATOR_SQL_2026-12-07.md))
  - **`lp_stat_ingest` 본문은 세 파일(11-12 ops-stats · 12-06 security-hardening · 12-07 ops-behavior)이 같아야 한다** — 어느 것을 다시 돌려도 약한 함수로 되돌아가지 않게. 한 곳만 고치면 `node scripts/ops-behavior-sql.test.mjs` 가 잡는다
  - 시험: `node scripts/ops-eval.test.mjs`(계산) · `node scripts/lptrack-signals.test.mjs`(수집기) · `node scripts/ops-behavior-sql.test.mjs`(SQL, PGlite)
  - **운영 DB 에는 `2026-12-06-security-hardening.sql` 이 적용돼 있지 않다(2026-12-06 확인).** 수집 SQL 을 고칠 때 '앞 파일이 적용됐다'고 가정하지 말 것 — 첫 판 12-07 이 `lp_stat_secret` 표를 가정했다가 수집 함수가 호출마다 실패해 방문 수집이 멈췄다. plpgsql 은 만들 때 표 참조를 검사하지 않아 '확인 select' 가 전부 true 로 나온다. 그래서 ① 필요한 표는 그 파일이 직접 만들고 ② 커밋 직전 자가 시험(실제 수집 호출, 실패 시 전체 롤백)을 두며 ③ SQL 시험은 운영 판(`d11a08f232e` 의 11-12) 위에서 돌린다. **SQL 을 건넨 뒤에는 실제 방문 1건이 저장되는지까지 확인한다**
- **일일 평가 (2026-12-02)** — `/ops/` 맨 위 카드. 매일 06:00(KST) 기준 지난 28일 방문을 봇·단골 묶음(같은 회선 여러 명이 같은 시각 반복 — 회사망 등)·단체 접속(QR·단톡방 1시간 8명+)·사람·판별 불가로 나누고 최근 7일 vs 앞 7일을 날 단위 순열검정으로 판정한다. 계산은 `public/js/opsEval.js` 한 곳뿐이고 화면과 `node scripts/ops-eval.mjs`(읽기 키 CLI)가 같은 결과를 낸다. 상황판 기본 숫자는 첫 진단 때 34%가 봇이었다 — **추이 판단은 기본 KPI 가 아니라 이 카드의 '사람 방문'으로 할 것**

**Analytics.** GA4 measurement ID 는 `G-NZDPE3H3DQ` (property: LuckyPlz). 이전 `notmeplz.com` ID `G-W91WWVNLD6` 는 어디에도 남아 있으면 안 된다 — 커밋 전 grep 할 것.

**Monetization.** AdSense Publisher ID `ca-pub-5370817769801923`. **현재 미승인**("low value content" 3회+ 거절). 광고 슬롯 ID 3개는 `public/js/adSlots.js` 에 실값으로 있으나, 게임 17종 전부 `<meta name="lp-ad-policy" content="off">` 라서 `adSlots.js` 가 로드조차 되지 않는다 — 즉 **광고 배선 준비도는 0%** 이며 승인이 나도 2~3주 배선 작업이 남는다. 상세는 [docs/MONETIZATION_AUDIT_2026-08.md](docs/MONETIZATION_AUDIT_2026-08.md).

광고 배치 원칙(유지): 게임 플레이 중·설정 화면·홈 상단 **금지**. 결과 화면·홈 하단만 허용. Auto Ads 금지.

**Migration context.** 이 저장소는 2026-04-17 에 브랜딩 이유로 `notmeplz.com` 에서 분리됐다. 브랜드 텍스트는 "Lucky Please" 로 통일됐으니 `notmeplz`/`NotMePlz`/"Not Me Please" 문자열이 보이면 버그다.

**Content split (2026-08-18).** 블로그(2,015 디렉토리)·도구(27)·AI Labs(8)와 관련 스크립트·워크플로·문서는 `C:\code\python\luckyplz_blog` 로 이동했다. 그쪽 콘텐츠가 필요하면 그 저장소에서 작업하고, 이 저장소로 되가져오지 말 것.
