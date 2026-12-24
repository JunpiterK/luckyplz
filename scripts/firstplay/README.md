# 처음 온 사람처럼 놀아 보기 (`scripts/firstplay/`)

게임을 모르는 사람(또는 하위 작업자)이 **화면 사진만 보고 진짜 터치·마우스·키로** 노는 도구다.
엔진 함수로 푸는 시험은 "단추가 화면에 없다" 같은 문제를 못 잡는다(2026-12-12 은하 개척 · 2026-12-24 로켓 착륙).

- 생각하는 동안 **게임 시계가 멈춘다**(`clock.js`). 손길 하나가 걸리는 시간만큼만 흐르고, 느린 PC 에서도 초당 60장으로 계산된다
- 운영 서버(Supabase)·통계에는 아무것도 보내지 않는다. 그래서 순위표·온라인 방은 안 된다
- 기록은 저장소 밖 `C:/code/python/luckyplz_art/firstplay/<이름>/` 에 남는다(`FP_ROOT` 로 바꿀 수 있다)

## 1. 브라우저 띄우기 — 메인 세션이 한 번

```bash
node scripts/firstplay/host.mjs fpa        # 뒤에서 띄워 둔다. 둘째는 fpb. 브라우저는 동시에 둘까지
touch C:/code/python/luckyplz_art/firstplay/_host/fpa.stop     # 끝내기(40분 동안 손길이 없으면 스스로 닫는다)
```

- **하위 작업자가 띄우게 하지 말 것** — 그 작업자를 멈추면 그가 띄운 프로그램도 같이 죽는다
- 한 브라우저에 탭을 셋까지 연다. 탭마다 저장소(localStorage)가 따로라 서로 섞이지 않는다
- `play.steps.mjs` 를 고치면 띄워 둔 브라우저를 껐다 켜야 새 코드로 돈다

## 2. 탭 열기 — 한 사람 = 탭 하나

```bash
bash scripts/firstplay/start.sh <이름> <칸> <폭x높이> <주소> [언어] [저장 JSON]
bash scripts/firstplay/start.sh ludo1 fpa 360x640 /games/ludo/ ko                              # 실제 사이트, 폰
BASE=http://127.0.0.1:8080 bash scripts/firstplay/start.sh l2 fpb 1280x800 /games/ludo/ ko     # 로컬, PC(폭 1000 이상 = 마우스)
```

첫 사진 경로가 찍히면 준비된 것이다. 다 놀았으면 `quit`.

앞에 붙이는 환경변수: `FREEZE=0`(시계를 멈추지 않고 실제 시간으로) · `LIFE=5400`(탭 수명 초, 기본 2400) · `IDLE=1200`(손길이 없을 때 닫는 초, 기본 600). 긴 판은 `LIFE` 를 늘린다.

## 3. 손길

```bash
D="node C:/code/python/luckyplz/scripts/firstplay/do.mjs <이름>"
$D tap 195 502                 # 한 번 누르기. 여러 곳을 차례로: tap 100,200 130,240 160,280
$D dtap 195 502                # 빠르게 두 번
$D hold 60,580 800             # 0.8초 누르고 있기. 두 손가락 동시: hold 60,580 300,580 800
$D drag 100,300 200,300 [ms]   # 떼지 않고 끌기(점 여러 개 가능). 쓸어 넘기기도 이것으로
$D fingers "0 down A 60,580; 200 down B 300,580; 700 up B; 900 up A"    # 손가락마다 시각(ms)을 정해서
$D key ArrowLeft 300           # PC: 0.3초 누르기      $D keys "0 down ArrowLeft; 200 down Space; 260 up Space; 600 up ArrowLeft"
$D move 400 300                # PC: 마우스 올려 보기   $D scroll 300      $D type 글자
$D wait 1500                   # 그냥 두기(최대 20초)   $D look           # 시간 안 흐르고 다시 보기
$D note "여기서 뭘 눌러야 할지 몰랐다"                  $D reload · back · ok · no · quit
```

부를 때마다 사진 경로가 나온다. 사진의 **왼쪽(PC 는 위)이 지금 화면**이고 좌표는 그 화면의 픽셀 그대로다. 회색 바탕의 작은 사진들은 방금 지나간 순간이다(`-0.43s` = 0.43초 전).

`<이름>/` 안: `N.png` 사진 · `log.jsonl` 손길과 놀이 시간 · `notes.txt` 메모 · `errors.txt` 페이지 오류.
한눈에 보기: `python scripts/firstplay/sheet.py <이름> out.jpg [부터] [까지] [열] [폭]`

## 4. 사람에게 맡길 때

- 안내문은 [BRIEF.md](BRIEF.md) 한 장이면 된다. 소스를 못 보게 하고(본 순간 처음 온 사람이 아니다), 화면 크기 셋(360×640 · 390×844 · 1280×800)을 차례로, **끝까지 → '다시'** 를 시킨다
- `Bash`(손길)와 `Read`(그 사진)를 한 답에 나란히 보내게 하면 두 배 빠르다. 사진 번호는 손길마다 1씩 는다
- **보고를 그대로 믿지 말 것.** 도구 탓인지(손가락이 안 떼진 적이 있다), 잘못 누른 것인지 `log.jsonl` 의 좌표로 확인한 뒤 고친다
- 시계가 멈추니 **반응이 늦는 문제는 안 보인다.** 0.3초 안에 눌러야 하는 놀이는 이 도구로 '된다'가 나와도 실제 사람은 못 할 수 있다 → 늦게 누르는 모형 사람을 게임 계산에 붙여 따로 잰다
- 화면 크기마다 **처음 뜬 순간**을 본다. 실제 사이트에서만 보이는 문제가 있다 — 받는 순서가 달라 단추가 화면 밖으로 밀린 것(로켓 착륙)은 로컬에서 한 번도 안 보였다
