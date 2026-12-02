# 방구차 오프로드 BGM (운영자 제작 10곡, 2026-12-02)

원본 wav(48kHz/16bit) → mp3 128kbps 44.1kHz. 곡마다 통합 음량을 −16 LUFS 로 맞춰(단순 게인, 압축 없음) 인코딩했다.
재생 로직은 `public/games/offroad/index.html` 의 `BGM` 모듈(`SONGS`·`COURSE_SONG`). lpBgm 은 이 폴더의 track1 을 보고
왼쪽 독 🔊(BGM 끄기) 버튼만 띄운다 — 재생은 게임이 직접 한다.

| 파일 | 곡 | 측정(템포·조성·성격) | 쓰는 곳 |
|---|---|---|---|
| track1 | Turbo Track Blazer | ≈152 BPM F장조, 저음 묵직 | 01 SIDEWINDER · 08 HUEVOS GRANDE · 13 TIMBER EIGHT |
| track2 | Canyon Jump | ≈161, 점점 쌓임 | 02 LEAPIN' LIZARDS · 14 CANYON VIADUCT |
| track3 | Dune Throttle | ≈144 D장조, 크게 오르내림 | 03 SAHARA DUNES (모래언덕) |
| track4 | Arctic Rally | ≈161 C장조, 밝고 차가움 | 04 FROSTBITE PASS · 06 GLACIER LOOP (눈·빙판) |
| track5 | Pit-Stop Groove | ≈126 C장조, 66초 그루브 | 05 RIO TRIO (강 건너기) + 투어 중간 결과·상점(피트) |
| track6 | Blazing Sunset Motorsport | ≈152 d단조, 어둡고 뜨거움 | 07 RED ROCK CANYON (붉은 노을 협곡) |
| track7 | Nitro Breaker | ≈172 d단조, 쉬지 않고 몰아침 | 09 BLIZZARD RIDGE · 12 DUST JUNCTION |
| track8 | Final Lap Boost | ≈184 d단조, 가장 빠르고 밝음 | 10 BAJA APEX (챔피언십 파이널) |
| track9 | Bayou Beast Mode | ≈136 d단조, 가장 어둡고 저음 무거움 | 11 MUD BOG BAYOU (늪) |
| track10 | Victory Lap | ≈92/136 C장조, 축하 | 경기가 끝난 결과 화면(단판·투어 마지막) 1회 |

- 레이스는 인트로를 건너뛴 지점(`at`)에서 시작해 카운트다운 동안 올라온다. 곡이 끝나면 본론(`loop`)으로 겹쳐 되돌린다.
- 곡을 바꿀 때: 같은 번호로 덮어쓰면 된다. 새 곡의 인트로 길이가 다르면 `SONGS` 의 `at`·`loop`·`tail` 을 다시 잰다.
- 측정 스크립트: 템포=스펙트럼 변화량 자기상관, 조성=크롬마 상관, 음량=ffmpeg ebur128.
