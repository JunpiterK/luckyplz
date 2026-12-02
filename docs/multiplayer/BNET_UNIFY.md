# 배틀넷식 멀티 일반화 (2026-12-03)

운영자 요청: "방구차 오프로드에 배틀넷 제도로 멀티를 가져왔고 검토를 많이 해서 구축했으니, 다른 게임들도 같은 시스템을 그대로 쓰게 개선.
그리고 브롤런·카레이싱은 복잡한 설정을 접기로 가리고, 인원 늘리고 줄이기·이름 정하기·게임 시작 같은 핵심은 거의 한 화면에. 처음 온 사람은 복잡한 걸 싫어한다."

## 출발점 — 오프로드 전용으로 공용 모듈에 박혀 있던 것

`gameId==='offroad'` 분기로 lpRoomsCore.js / lpRoomsUI.js 안에 들어가 있던 기능:

| # | 기능 | 위치(2026-12-03 기준) |
|---|---|---|
| 1 | 초대 링크 `/r/CODE?g=offroad` → /r/ 페이지가 탐색 없이 게임으로 직행 | Core `inviteUrl`, UI `route` |
| 2 | 대기실에서 방장이 메신저로 초대하러 나가도(화면 숨김) 5분간 '방장 끊김' 판정 안 함, 경기 중 60초 | Core `_connCheck` (OR_AWAY) |
| 3 | 방장 대기실 임대(lease): 혼자 12분·대기 중 5분·화면 밖 5분 → 활동 중인 게스트에게 방장 넘김 또는 `lobby_idle` 닫기 | Core `lobbyLease/_lobbyCheck/offroadLobbyStatus/offroadHostAction` |
| 4 | '제목+비밀번호(named)' 방은 초대 토큰을 받지 않고 항상 PIN 요구 | Core `_onJoin`, `_hostInit` |
| 5 | 공개 대기실 목록용 서명 카드(`offroad/list/1/` 도메인) | Core `offroadListing` |
| 6 | 초대 링크로 왔는데 방장이 잠깐 없으면 기다리기(`waitForOffroad`) | UI `joinHere`/`route` |
| 7 | 코드를 직접 치면 탐색 없이 바로 입장(`manualOffroad`) | UI `openJoin` |
| 8 | 방 만들기에 공개 범위·방 제목·PIN(`roomSetup`) | UI `openCreate` |
| 9 | 배틀넷식 대기실 판(`CFG.lobbyBoard`: 명단·설정·채팅·리액션 패널) | UI `mountLobby` |
| 10 | 공개 대기실 찾기·제목 검색 화면 | **offroad/index.html 인라인** |

## 결정

- 위 1~9 를 **모든 Rooms v2 게임**에 일반화한다. 오프로드는 동작·문자열·타이밍·서명 도메인·채널 이름이 **바이트 단위로 같아야** 한다(별칭 유지).
- 10(대기실 찾기)은 공용 모듈에 **일반판**을 새로 만든다. 오프로드는 자기 인라인 구현을 그대로 쓴다(검증이 끝난 최신 게임이라 이번에 건드리지 않음 — 나중에 공용판으로 옮기는 건 후속).
  - 채널: 공개 `lpr-dir-<gid>-v1`, 제목 검색 `lpr-dir-<gid>-v1-<sha256hex('lpr-title-v1/<gid>/'+정규화제목.toLowerCase())>`
  - 카드: `{topic, g, code, title, seats, max, at}` · 서명 도메인 `lpr/list/1/` + canon(card) · 받는 쪽은 오프로드와 같은 검증(roomF·codeOfF·listingKey·verify, 시각 ±65초, 크기 상한)
  - 오프로드 게임 페이지에서는 일반판 게시·목록을 끈다(중복 게시 방지)
- 입구 통일: 👥 도크 버튼과 게임 화면의 '같이 하기' 버튼 → **같이 하기 시트**(`LpRoomsUI.openHub`): 🔍 대기실 찾기 · 🔑 코드로 참가 · ＋ 방 만들기
- 방 만들기 시트: 닉네임·아바타 + 공개 범위(초대 전용 / 공개 대기실 / 제목+비밀번호) + 방 제목 + PIN. 마지막 선택을 기억(`lpr_access`, 추첨 게임은 별도 키 `lpr_access_draw`). 처음 기본값: 추첨(draw) 게임 = 초대 전용, 그 외 = 공개 대기실
- 풀 대기실은 기본으로 배틀넷 판 레이아웃(세로 폰 = 쌓기, 가로·넓은 화면 = 2단). 게임이 `lobbyBoard` 를 직접 주면(오프로드) 그 게임 CSS 를 그대로 쓰고 일반 클래스는 안 붙인다. `lobbyBoard:false` = 예전 모양
- 임대(3)는 풀 대기실 게임(레지스트리 kind ≠ draw)에만. 추첨 게임은 방장이 진행자라 자동 닫기 없음. 유예(2)는 대기실 단계에서 전 게임 —
  단 오프로드 외 게임은 **방장의 마지막 하트비트가 '화면 숨김'일 때만**(메신저로 초대하러 나간 경우). 보이던 방장이 조용해지면 진짜 끊김으로 보고 기존 약 30초 승계를 유지한다(하네스 C8a~c). 무조건 5분으로 바꾸려면 Core `_connCheck` 의 `_hostHidden` 조건 한 줄
- 알려진 절충: 방장이 탭을 닫거나 앱이 백그라운드에서 죽으면 '숨김'과 구별되지 않아 게스트가 최대 5분 기다린다(오프로드와 같은 절충)

## 후속(이번에 안 한 것)

- 오프로드 인라인 대기실 찾기(`offroad-paddock-v1`)를 공용 `openBrowse` 로 옮기기
- 카레이싱 띠에 방장 '👥 멤버 이름으로 채우기'(drawStrip onFill) — 원래도 없던 기능. 룰렛·사다리처럼 넣으려면 실제 두 기기 확인 필요
- 실기기(카카오 인앱 포함)·운영 Supabase presence 로 대기실 찾기 확인 — 자동 테스트는 로컬 릴레이 시뮬
- 브롤런·카레이싱: 한 화면 = 제목 · 인원 [−] N [+] · 이름 2열 · [시작] · [👥 같이 하기]. 나머지(코스·시간·속도·이벤트·보상/점심 내기·저장/불러오기/목록·초기화·언어 깃발)는 `<details>` 접기

## API 추가 (하위 호환, 전부 선택)

Core `Room`:
- `lobbyStatus()` / `hostAction()` — 일반판(오프로드 이름은 별칭)
- `listing(card)` → `{card, pk, chain, sig}` | null — 방장·대기실·`access ∈ {public, named}`·`card.g === gameId`·`card.code === code` 일 때만
- `inviteUrl()` — `lobby` 가 아닌 모든 게임에 `?g=<gameId>`

UI `LpRoomsUI`:
- `openHub({gameId})` — 같이 하기 시트(이미 방이면 방 시트)
- `openBrowse({gameId})` — 대기실 찾기 시트
- `openCreate({gameId})` — 공개 범위·제목·PIN 포함(오프로드의 `roomSetup` 경로는 그대로)
- `CFG.lobbyBoard` — `undefined` = 일반 판, 객체 = 게임 판, `false` = 끔

## 검증 게이트

- `node scripts/mp/run.mjs all`, `node scripts/mp/run_turn.mjs`, `node scripts/mp/race.mjs`, `scripts/mp/invite-route.test.mjs`, `scripts/mp/kakao-handoff.test.mjs` — 기준선(변경 전 HEAD 543b7084515)과 같은 결과
- `python scripts/test-offroad-room-layout.py`, `python scripts/test-offroad-rules.py` — 기준선과 같은 결과
- 브라우저 실측: 윷·테트로미노·풍선(풀 대기실) / 룰렛·카레이싱·브롤런(띠) / 오프로드(변화 없음)
