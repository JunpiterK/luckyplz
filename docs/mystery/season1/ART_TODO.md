# 「10분 사건부」 그림 목록 (2026-12-24)

'그림 자리'(졸라맨)를 먼저 넣고, 이 목록의 그림이 오면 같은 id 로 갈아 끼운다. `python scripts/mystery/season1/placeholder.py --list` 가 아직 없는 것을 보여 준다.

## 1. 넣는 순서 (5줄)

1. 원본을 저장소 밖 `C:\code\python\luckyplz_art\mystery_s1\raw\` 에 둔다. 이름은 `s1_<id에서 bg_/p_ 를 뺀 것>.png` (예: `s1_ring_table.png`). 소품은 단색 초록/자홍 바탕.
2. `scripts/mystery/season1/art_build.py` 표에 한 줄: 배경 = `BG['ring']=('s1_ring.png', None)`, 「한 획 도둑」 가구·물건 = `TIGHT['ring_table']=('s1_ring_table.png', False, 0, 384)`, 새 표정 = `CH` 의 장수 +1 과 meta.json `ex`.
3. `python scripts/mystery/season1/art_build.py` → webp 와 art.json 지문이 생긴다(빌드 스탬프를 붙이지 않는다).
4. 화면에 넣기: `python scripts/mystery/build.py`. 새 배경을 대본 `@bg` 로 쓰면 meta.json `bg` 에도 올린다.
5. 확인: `placeholder.py --list` 에서 빠졌는지, webp 를 열어 가장자리 색 번짐이 없는지, 폰 폭 화면에서 작게 읽히는지.

**주의**: `art_build.py` 는 art.json 을 자기 표로만 다시 쓴다. `placeholder.py --install` 로 넣은 자리 그림 항목은 2번을 하지 않은 채 art_build 를 돌리면 art.json 에서 빠진다(파일은 남는다).

## 2. 아직 없는 그림 (23장)

파일 이름: `bg_x` → `b-x.webp`, `p_x` → `p-x.webp`. 「한 획 도둑」의 가구·물건·첫 화면은 지금 코드가 벡터로 그린다. **그림이 오면 저절로 바뀐다** — art.json 에 `p_it_*`(물건) · `p_ring_*`(가구) · `bg_ring`(첫 화면)이 있으면 `82-ring-board.js` 의 `pic()` 과 `83-ring-play.js` 가 그 그림을 쓴다(코드 수정 필요 없음, 넣고 build.py 만). 아직 쓰는 곳이 없는 것은 `p_ring_thief`(재연 그림자)와 시즌 1 의 선택 배경 3장뿐이다.

<!--missing:start-->
### `bg_ring` · 936×1664 · 「한 획 도둑」 첫 화면
- 보여야 하는 것: 어두운 호텔 로비의 흑백 체커 바닥을 위에서 내려다본 것. 빛나는 발자국 한 줄이 빈 의자에서 물건을 돌아 다시 의자로(닫힌 고리). 위 1/4은 제목 자리로 어둡게.
- 붙일 참고 그림: `b-lobby.webp` / 지금 대신: 코드로 그린 바닥(모드 화면)
```
Vertical 9:16 title art: a dark hotel lobby floor of black-and-white checkered marble seen from directly above at midnight. A single glowing lamp-yellow trail of soft footprints leaves one empty armchair, curls around a small round table holding a pocket watch, and returns to the same chair, forming one closed loop that never crosses itself. Three other armchairs with seated guests seen from above, only rim light on them, faces not visible. The top quarter is calm dark navy for a title. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame.
```

### `p_ring_thief` · 384×384 · 「한 획 도둑」 재연(어둠 속 걷기)
- 보여야 하는 것: 발끝으로 살금살금 걷는 도둑의 그림자 실루엣(위에서). 누구인지 알 수 없어야 한다.
- 붙일 참고 그림: `b-hands.webp` / 지금 대신: 그림 없음(재연은 선으로만)
```
Game sprite seen directly from above (top-down, orthographic): a tiptoeing anonymous thief as a dark navy silhouette with a thin lamp-yellow rim light, no face, no mask, no cape, not identifiable as any character. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_ring_table` · 384×384 · 「한 획 도둑」 가구(못 지나는 칸)
- 보여야 하는 것: 촛불 놓인 둥근 탁자
- 붙일 참고 그림: `p-candle.webp` / 지금 대신: `82-ring-board.js` 의 SVG `FURN[0]`
```
Game sprite seen directly from above (top-down, orthographic): a small round wooden side table with one lit candle in a brass holder. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_ring_chair` · 384×384 · 「한 획 도둑」 가구(못 지나는 칸)
- 보여야 하는 것: 팔걸이의자
- 붙일 참고 그림: `b-lobby.webp` / 지금 대신: `82-ring-board.js` 의 SVG `FURN[1]`
```
Game sprite seen directly from above (top-down, orthographic): an empty wine-red velvet armchair with dark wooden arms. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_ring_palm` · 384×384 · 「한 획 도둑」 가구(못 지나는 칸)
- 보여야 하는 것: 화분 야자
- 붙일 참고 그림: `b-lobby.webp` / 지금 대신: `82-ring-board.js` 의 SVG `FURN[2]`
```
Game sprite seen directly from above (top-down, orthographic): a potted indoor palm in a brass pot, leaves spread like a star. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure magenta (#FF00FF) background, no cast shadow on the background. Square 1:1.
```

### `p_ring_trunk` · 384×384 · 「한 획 도둑」 가구(못 지나는 칸)
- 보여야 하는 것: 여행 가방 궤짝
- 붙일 참고 그림: `b-lobby.webp` / 지금 대신: `82-ring-board.js` 의 SVG `FURN[3]`
```
Game sprite seen directly from above (top-down, orthographic): a closed old leather steamer trunk with brass corners and a blank luggage tag. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_ring_pillar` · 384×384 · 「한 획 도둑」 가구(못 지나는 칸)
- 보여야 하는 것: 돌기둥
- 붙일 참고 그림: `b-lobby.webp` / 지금 대신: `82-ring-board.js` 의 SVG `FURN[5]`
```
Game sprite seen directly from above (top-down, orthographic): a round stone pillar capital seen from the top, octagonal base. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_ring_piano` · 384×384 · 「한 획 도둑」 가구(못 지나는 칸)
- 보여야 하는 것: 그랜드 피아노
- 붙일 참고 그림: `b-lobby.webp` / 지금 대신: `82-ring-board.js` 의 SVG `FURN[4]`
```
Game sprite seen directly from above (top-down, orthographic): a black grand piano with its bench, the curved outline clearly visible. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_watch` · 384×384 · 「한 획 도둑」 훔친 물건 0번
- 보여야 하는 것: 회장님의 회중시계
- 붙일 참고 그림: `p-watch0.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[0]`
```
Game item sprite, slight three-quarter view from above: an ornate gold pocket watch with a blank white dial and no numbers. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_key` · 384×384 · 「한 획 도둑」 훔친 물건 1번
- 보여야 하는 것: 연의 만능열쇠
- 붙일 참고 그림: `p-lever.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[1]`
```
Game item sprite, slight three-quarter view from above: a large old brass master key with a red cord. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_ring` · 384×384 · 「한 획 도둑」 훔친 물건 2번
- 보여야 하는 것: 차 실장의 반지함
- 붙일 참고 그림: `p-tray.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[2]`
```
Game item sprite, slight three-quarter view from above: an open small navy velvet ring box with one plain gold ring. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_letter` · 384×384 · 「한 획 도둑」 훔친 물건 3번
- 보여야 하는 것: 못 부친 연애편지
- 붙일 참고 그림: `p-env.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[3]` (기존 `p_env` 재사용 가능)
```
Game item sprite, slight three-quarter view from above: a cream love-letter envelope sealed with red wax, slightly worn corners. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_wine` · 384×384 · 「한 획 도둑」 훔친 물건 4번
- 보여야 하는 것: 아껴 둔 와인 한 병
- 붙일 참고 그림: `p-candle.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[4]`
```
Game item sprite, slight three-quarter view from above: a dark green wine bottle with a blank cream label, leaning slightly. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_cake` · 384×384 · 「한 획 도둑」 훔친 물건 5번
- 보여야 하는 것: 남은 케이크 한 조각
- 붙일 참고 그림: `p-perfect.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[5]`
```
Game item sprite, slight three-quarter view from above: one slice of cream cake with a red berry on a small white plate. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_chicken` · 384×384 · 「한 획 도둑」 훔친 물건 6번
- 보여야 하는 것: 셰프의 닭 타이머
- 붙일 참고 그림: `p-chickenpic.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[6]` (기존 `p_chickenpic` 재사용 가능)
```
Game item sprite, slight three-quarter view from above: a white hen-shaped kitchen timer with a red comb. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_page` · 384×384 · 「한 획 도둑」 훔친 물건 7번
- 보여야 하는 것: 앙코르곡 마지막 장
- 붙일 참고 그림: `p-boast.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[7]` (기존 `p_boast` 재사용 가능)
```
Game item sprite, slight three-quarter view from above: a single aged sheet of music with staves and a torn left edge, no readable writing. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_lens` · 384×384 · 「한 획 도둑」 훔친 물건 8번
- 보여야 하는 것: 은하의 망원 렌즈
- 붙일 참고 그림: `p-badge.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[8]`
```
Game item sprite, slight three-quarter view from above: a round telescope lens in a brass ring with a blue-violet glint. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_bell` · 384×384 · 「한 획 도둑」 훔친 물건 9번
- 보여야 하는 것: 프런트의 호출 벨
- 붙일 참고 그림: `p-badge.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[9]`
```
Game item sprite, slight three-quarter view from above: a brass hotel reception bell with a push button. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_coin` · 384×384 · 「한 획 도둑」 훔친 물건 10번
- 보여야 하는 것: 분수에서 건진 금화
- 붙일 참고 그림: `p-badge.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[10]`
```
Game item sprite, slight three-quarter view from above: one thick gold coin with a plain crescent moon emblem, no numbers. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `p_it_photo` · 384×384 · 「한 획 도둑」 훔친 물건 11번
- 보여야 하는 것: 회장님 잘 나온 사진
- 붙일 참고 그림: `c-ch-2.webp` / 지금 대신: `82-ring-board.js` 의 SVG `ITEM[11]` (기존 `p_photo` 재사용 가능)
```
Game item sprite, slight three-quarter view from above: a small framed portrait photograph of a proud older man with swept-back silver hair, black bow tie and a red carnation, smiling his best. Single object, bold readable silhouette that still reads at 48 px. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame. Centered, fully inside the frame with margin, on a flat solid pure chroma green (#00FF00) background, no cast shadow on the background. Square 1:1.
```

### `bg_cabinet` · 936×1664 · 시즌 1 · 1화 `cabinet` 뒤 배경(선택)
- 보여야 하는 것: 밤의 보관장 안. 빈 벨벳 선반과 빈 꼬리표 고리들. 시계·글자 없음(놀이가 위에 그린다).
- 붙일 참고 그림: `b-case.webp + b-lobby.webp` / 지금 대신: `cabinet` 놀이가 CSS 로 그림
```
Vertical 9:16: close view into an open wooden hotel cloakroom cabinet with brass hooks and navy velvet shelves, all empty, lit by one warm lamp from the left. No watches, no tags with writing, calm low-detail middle area for game pieces. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame.
```

### `bg_oven` · 936×1664 · 시즌 1 · 3화 다시 굽기(선택)
- 보여야 하는 것: 부엌 오븐 문 가까이. 유리창 안 주황 불빛, 안은 비어 있음.
- 붙일 참고 그림: `b-kitchen.webp` / 지금 대신: `b-kitchen` 을 그대로 씀
```
Vertical 9:16: close view of an old black iron oven door in a stone hotel kitchen at night, round glass window glowing warm orange and empty inside, copper pans at the edge. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame.
```

### `bg_finale` · 936×1664 · 시즌 1 · 6화 끝 「10분만」 연주(선택)
- 보여야 하는 것: 로비. 피아니스트가 뒷모습으로 치고 은하가 옆에 앉아 듣는다. 창밖 안개 위 불꽃.
- 붙일 참고 그림: `b-lobby.webp + c-pi-3.webp + c-eh-1.webp` / 지금 대신: `b-city` / `b-lobby` 를 씀
```
Vertical 9:16: the hotel lobby of the reference after midnight. A young pianist with tousled dark hair, white shirt with rolled sleeves and black vest plays the grand piano, seen from behind at three-quarters; an elderly woman with a silver bun and a navy knitted shawl sits beside him listening with closed eyes. Fireworks above a sea of fog through the tall window. Quiet and warm. Ink-and-wash illustration, confident black ink linework with soft watercolor shading, warm lamp-yellow light against a deep navy night, same style as the attached reference. No text, no letters, no watermark, no frame.
```

<!--missing:end-->

## 3. 「한 획 도둑」의 '잡혔다' 표정 — 새로 그릴 것 없음

일곱 사람 모두 지금 있는 표정이 맞는다(그림을 눈으로 확인).

| 사람 | 잡혔을 때 | 파일 | '아닌데요' 로 쓸 표정 |
|---|---|---|---|
| 정각 | `broken` | `c-jg-4.webp` | `rule` |
| 은하 | `sad` | `c-eh-6.webp` | `open` |
| 연 | `sorry` | `c-yeon-3.webp` | `whisper` |
| 주 씨 | `shy` | `c-ju-2.webp` | `cool` |
| 강 셰프 | `cry` | `c-chef-1.webp` | `fury` |
| 차 실장 | `caught` | `c-cha-2.webp` | `sell` |
| 천 회장 | `shock` | `c-ch-4.webp` | `angry` |

## 4. 지금 있는 그림 82장 (art.json 에서 뽑음)

파일은 `public/assets/mystery/s1/` 의 `b-`/`c-`/`p-`/`u-` + 이름 `.webp`. '쓰는 곳' 은 대본과 src 를 글자로 훑은 것이라 빠진 곳이 있을 수 있다.

| id | 쓰는 곳 | 크기 | 상태 |
|---|---|---|---|
| `bg_lobby` | 1화, 2화, 6화 | 936×1664 | 완성 |
| `bg_curtain` | 2화, 5화, 6화 | 936×1664 | 완성 |
| `bg_kitchen` | 3화 | 936×1664 | 완성 |
| `bg_victim` | 3화 | 936×1664 | 완성 |
| `bg_roof` | 4화 | 936×1664 | 완성 |
| `bg_sky` | 4화, 4화 star, 6화 | 936×1664 | 완성 |
| `bg_hands` | 2화 | 936×1664 | 완성 |
| `bg_court` | 5화 | 936×1664 | 완성 |
| `bg_terrace` | 5화 | 936×1664 | 완성 |
| `bg_city` | 6화 | 936×1664 | 완성 |
| `bg_slump` | 5화, 5화 glimpse | 936×1664 | 완성 |
| `bg_cover` | 1화 | 936×1664 | 완성 |
| `bg_lever` | 6화 | 936×1664 | 완성 |
| `bg_vault` | 6화 | 936×1664 | 완성 |
| `bg_stars` | 6화 stars, 6화 | 936×1664 | 완성 |
| `bg_key` | src/66-s1-menu | 936×1664 | 완성 |
| `bg_case` | 6화 pendulum | 936×1664 | 완성 |
| `bg_book` | 1화, 6화 | 936×1664 | 완성 |
| `c_bom_1` 봄 wait | 1화, 2화, 3화, 4화, 6화 | 768×1024 | 완성 |
| `c_bom_2` 봄 smile | 1화, 2화 circle, 4화, 6화 | 768×1024 | 완성 |
| `c_bom_3` 봄 grin | 1화, 2화, 3화, 4화, 6화 | 768×1024 | 완성 |
| `c_bom_4` 봄 soft | 4화, 5화, 6화 | 768×1024 | 완성 |
| `c_bom_5` 봄 panic | 4화 | 768×1024 | 완성 |
| `c_bom_6` 봄 serious | 4화, 5화, 5화 rebut, 6화, 6화 rebut | 768×1024 | 완성 |
| `c_jg_1` 정각 rule | 1화, 2화 circle, 2화, 3화, 5화 … | 768×1024 | 완성 |
| `c_jg_2` 정각 wrist | 1화, 6화 | 768×1024 | 완성 |
| `c_jg_3` 정각 accused | 5화 | 768×1024 | 완성 |
| `c_jg_4` 정각 broken | 5화 | 768×1024 | 완성 |
| `c_jg_5` 정각 smile | 1화, 6화 | 768×1024 | 완성 |
| `c_pi_1` 피아니스트 smile | 1화, 2화, 6화 | 768×1024 | 완성 |
| `c_pi_2` 피아니스트 play | 1화, 2화, 6화 | 768×1024 | 완성 |
| `c_pi_3` 피아니스트 eyes | 쓰는 곳 못 찾음(예비 표정) | 768×1024 | 완성 |
| `c_pi_4` 피아니스트 honest | 6화 | 768×1024 | 완성 |
| `c_pi_5` 피아니스트 sad | 6화 | 768×1024 | 완성 |
| `c_ch_1` 천 회장 polite | 1화, 2화 circle, 2화 | 768×1024 | 완성 |
| `c_ch_2` 천 회장 boast | 1화, 2화, 5화 rebut, 5화, 6화 rebut | 768×1024 | 완성 |
| `c_ch_3` 천 회장 cold | 1화, 2화, 4화, 5화, 5화 rebut … | 768×1024 | 완성 |
| `c_ch_4` 천 회장 shock | 4화, 5화 rebut, 6화 rebut, 6화 | 768×1024 | 완성 |
| `c_ch_5` 천 회장 angry | 2화, 5화 rebut, 6화 rebut | 768×1024 | 완성 |
| `c_eh_1` 은하 gentle | 2화 circle, 2화, 3화, 6화 | 768×1024 | 완성 |
| `c_eh_2` 은하 hope | 3화, 4화 | 768×1024 | 완성 |
| `c_eh_3` 은하 fist | 4화 | 768×1024 | 완성 |
| `c_eh_4` 은하 open | 4화 | 768×1024 | 완성 |
| `c_eh_5` 은하 laughcry | 6화 | 768×1024 | 완성 |
| `c_eh_6` 은하 sad | 4화, 6화 | 768×1024 | 완성 |
| `c_yeon_1` 연 bright | 1화, 2화 circle, 3화, 4화, 5화 | 768×1024 | 완성 |
| `c_yeon_2` 연 oops | 1화, 3화, 5화 rebut, 6화 rebut | 768×1024 | 완성 |
| `c_yeon_3` 연 sorry | 쓰는 곳 못 찾음(예비 표정) | 768×1024 | 완성 |
| `c_yeon_4` 연 whisper | 1화, 4화 | 768×1024 | 완성 |
| `c_cha_1` 차 실장 sell | 1화, 2화 circle, 3화, 5화 | 768×1024 | 완성 |
| `c_cha_2` 차 실장 caught | 2화, 5화 rebut, 6화 rebut, 6화 | 768×1024 | 완성 |
| `c_chef_1` 강 셰프 cry | 3화 | 768×1024 | 완성 |
| `c_chef_2` 강 셰프 fury | 3화, 5화 rebut, 6화 rebut | 768×1024 | 완성 |
| `c_chef_3` 강 셰프 joy | 3화 | 768×1024 | 완성 |
| `c_chef_4` 강 셰프 hug | 3화 | 768×1024 | 완성 |
| `c_ju_1` 주 씨 cool | 2화 circle, 3화 | 768×1024 | 완성 |
| `c_ju_2` 주 씨 shy | 3화 | 768×1024 | 완성 |
| `p_tray` | 1화 | 660×880 | 완성 |
| `p_score` | 1화, 6화 | 660×880 | 완성 |
| `p_note` | 2화 | 660×880 | 완성 |
| `p_boast` | 2화, 4화 | 660×880 | 완성 |
| `p_page` | 4화 | 660×880 | 완성 |
| `p_chickenpic` | 3화 | 660×880 | 완성 |
| `p_fallen` | 3화 | 660×880 | 완성 |
| `p_perfect` | 3화 | 660×880 | 완성 |
| `p_card` | 5화, 6화 returns | 660×880 | 완성 |
| `p_loaf` | 3화 knock | 660×880 | 완성 |
| `p_lever` | 1화, 6화 lever | 660×880 | 완성 |
| `p_handle` | 1화, 6화 lever | 660×880 | 완성 |
| `p_pendulum` | 6화 lever | 660×880 | 완성 |
| `p_badge` | 쓰는 곳 못 찾음 | 660×880 | 완성 |
| `p_hatch` | 3화 knock | 588×640 | 완성 |
| `p_hand` | 2화 circle | 258×440 | 완성 |
| `p_hand2` | 2화 circle | 301×420 | 완성 |
| `p_pencil` | 4화 rub | 81×440 | 완성 |
| `p_env` | 5화 envelope | 600×433 | 완성 |
| `p_lantern` | 쓰는 곳 못 찾음 | 196×300 | 완성 |
| `p_candle` | 2화 circle | 225×340 | 완성 |
| `p_photo` | 6화 | 660×880 | 완성 |
| `p_watches` | 1화 cabinet, 5화 glimpse, 손목시계 그림(61b·70a) | 900×1200 | 완성 |
| `p_watch0` | 1화 cabinet, 손목시계 그림(61b·70a) | 300×510 | 완성 |
| `u_eps` | src/66-s1-menu, 화 고르기 작은 그림(66) | 300×1080 | 완성 |
