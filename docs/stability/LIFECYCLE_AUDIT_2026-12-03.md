# 화면 전환·전화·멀티 처리 전수 감사 — 오프로드 기준 (2026-12-03)

운영자 질문: "게임 중 전화가 오거나 바탕화면·다른 앱으로 전환할 때 안정적으로 멈추는 것, 멀티플레이 처리 — 방구차 오프로드에 Codex 와 치열하게 넣은 그런 부분이 다른 게임들에도 적용됐나?"

방법: 오프로드(`public/games/offroad/index.html`)의 처리를 18개 기준(L1~L7 로컬 중단, M1~M7 멀티, S1~S4 안정성)으로 정리하고, 공용 모듈 + 나머지 31개 게임을 코드로 감사했다(에이전트 18명: 감사 10 + '심각' 반박 검증 8). 검증관이 '심각' 20건 중 2건만 확정, 1건은 의도된 설계 등을 이유로 낮췄다. 핵심 수치는 메인 세션이 직접 다시 확인했다.

## 결론

**오프로드 수준으로 맞춘 게임은 없다.** 갈리는 기준은 '공용 모듈로 올라갔느냐'다.

- **공용 코어로 올라간 것은 전 v2 게임에 적용됐다.** 복귀 시 시계 재동기화, 하트비트, 새로고침 후 자동 재입장(`lpr_active`/`lpr_recovery`), 대기실 방장 5분 유예·임대, 배틀넷 허브·초대 링크가 여기에 해당한다(`lpRoomsCore.js` wireLifecycle, 41f8f2c9c1a).
- **오프로드 파일 안에만 있는 '경기 중' 처리는 거의 옮겨지지 않았다.**
  1. 1인 경기 시계 정지(`soloClock`), blur 감지, 입력 리셋
  2. 오디오: 숨김 때 suspend, 복귀 때 `state !== 'running'` 검사
  3. 멀티 자리비움 유예(게스트 10초/방장 60초), 그동안 입력 중립, 방장 넘김, 복귀 시 활동 시각 보정

## 수정 현황 (2026-12-03, 운영자 'P0·P1 고쳐')

| 항목 | 수정 | 확인 |
|---|---|---|
| P0 브롤런 BGM | 공용 소리 가드(아래)로 숨김 동안 게이트 0 | 브라우저: 경주 중 숨김 → 게이트 0, 복귀 → 1, 콘솔 오류 0 |
| P0 프리즘 헥스 1인 타이머 | `LpAutoPauseQ` 등록 — 한 화면(혼자·봇) 판만, 멈춘 시간만큼 마감 연장, 봇 정지 | 브라우저: 4.3초 숨김 → 남은 시간 12.6→12.5초, 숨김 중 착수 0, 복귀 시 계속하기 창 |
| P1-1 턴제 30초 봇 대행 | `lpRoomsCore` 경기 중 숨김 좌석 60초 'away'(`TM.awayPlay`), 넘으면 'off'. 숨긴 채 hb 만 오는 경우도 60초 상한 | 새 하네스 `scripts/mp/away_grace.test.mjs` 8/8 — 보이던 좌석 20초 off(기존 유지), 숨김 25초 away·65초 off |
| P1-2 소리(iOS interrupted·숨김 중 소리) | 소리 가드 `scripts/lp_away_guard.js` → 31종 `<head>` 인라인(`inject-away-guard.py`, 오프로드 제외). `lpAudio` 도 `state !== 'running'` 이면 resume | 브라우저: 닷 러너 BGM(HTMLAudio)·효과음 게이트 동작 |
| P1-3 lpAutoPause | blur·freeze 감지(페이지 안 클릭 직후 300ms blur 는 무시), 창이 떠 있는 동안 `LpAway.hold('pause')` — lpBgm 이 창 위로 음악을 트는 문제 해소. 입력 리셋은 게임 대부분이 이미 blur 에서 처리 | 브라우저: 닷 러너 blur → 정지·BGM 보류 → 복귀 시 창 → 계속하기에서 BGM 재개 |

P2(레이스 숨김 유예, 경기 중 방장 유예 일반화)와 P3 는 그대로다.

## 우선순위

### P0 — 확정 결함 (게임 하나씩, 작게 고침)
| 게임 | 문제 | 근거 |
|---|---|---|
| 브롤런 | 전화를 받거나 앱을 전환해도 BGM 이 계속 울린다. 숨김·pagehide 처리가 0건이고, lpBgm SKIP 대상이며, lpAutoPause 에도 등록하지 않았다 | `glory-racing/index.html:798` setInterval BGM, `lpBgm.js:73` |
| 프리즘 헥스 | 1인 판의 기본 45초 턴 타이머가 통화 중에도 흘러 무작위 수가 대신 놓이고, 봇도 계속 둔다. 복귀 때는 타이머를 다시 걸기만 한다 | `prism-hex/index.html:1046,1081-1094,2254` |

### P1 — 공용 모듈 한 곳만 고치면 여러 게임에 적용됨 (영향이 가장 큼)
1. **턴제는 30초 통화면 AI 가 내 수를 둔다.** 숨은 게스트의 하트비트 간격이 30초(`lpRoomsCore.js:159` gHidden)라 경기 중 끊김 판정 20초(`:161` offPlay)보다 길다. 그래서 숨는 순간 'off' 가 되고, 8초 뒤 봇이 대신 둔다(`lpRoomsTurn.js:50,336-341`). 리버시·오목·장기·윷·루도·프리즘·대만마작·요트·풍선 모두 해당한다. 오프로드는 'away'(잠깐 비움)와 'off'(끊김)를 구분한다. → 숨김 hb 를 남긴 좌석은 offPlay 를 늘리거나, 숨김 hb 간격을 10초로 줄인다.
2. **iOS 에서 통화 뒤 효과음이 안 돌아올 수 있다.** `lpAudio.js:50,56` 과 대부분 게임의 자체 WebAudio 가 `'suspended'` 상태만 resume 한다. 숨김 중 효과음을 끄는 장치도 없다. 오프로드는 `state !== 'running'` 으로 검사하고, 숨김 때 gain 0 + suspend 한다.
3. **lpAutoPause 의 빈틈 3가지** — ① blur 를 듣지 않는다(데스크탑 창 전환, 화면이 가려지지 않는 통화 배너). ② 일시정지 창이 떠 있어도 lpBgm 이 복귀하자마자 음악을 튼다(`lpBgm.js:283`). ③ 입력 리셋을 게임마다 맡긴다.

### P2 — 운영자 판단 필요 (설계 선택)
1. **레이스형 멀티 6종**(테트로미노·벽돌·버거·착륙·행성·마작 솔리테어)은 화면이 숨겨지는 즉시 그 순간 기록으로 판이 끝난다(`lpRoomsRace.js:450`). 같은 벽시계로 겨루는 공정성 때문에 의도한 설계다(`:51`). 그래도 전화 한 통에 판이 끝난다. 시계는 계속 흐르게 두고, 3~10초 짧은 유예 + 입력 중립을 넣을지 정해야 한다.
2. **경기 중 방장 60초 유예와 방장 넘김은 오프로드 전용이다**(`lpRoomsCore.js:1065`). 승계할 수 없는 게임(카레이싱·브롤런·빙고·구미·풍선·대만마작)은 방장이 숨으면 게스트 전원이 안내 없이 멈추고, 5분이 넘으면 방이 닫힌다. 최소한 '방장 잠시 자리 비움' 안내를 띄울지, 승계 가능한 게임에 방장 넘김을 일반화할지 정해야 한다.

### P3 — 게임별 다듬기
- 테트로미노 스프린트 40줄 기록에 일시정지 시간이 들어간다. 오프로드 soloClock 패턴으로 고친다(`tetris/index.html:4436`).
- 퀴즈 혼자 풀기는 lpAutoPause 에 등록하지 않아, 통화 중에도 문제 타이머가 흘러 시간초과·연속 보너스 소실이 난다.
- 카레이싱·브롤런 1인: rAF 정지로 레이스는 멈추지만, 복귀할 때 '계속하기' 창 없이 바로 달리고, 카운트다운 setTimeout 은 숨은 동안에도 지나간다.
- 턴제 1인(봇 상대): 숨긴 동안에도 봇 차례가 진행된다(낮음).
- 안정성: 루프 dt 상한은 31종 모두 정상이다. 다만 루프 예외 보호가 없는 게임이 다수 있다(한 프레임 오류로 영구 정지). 그 밖에 init 의 localStorage try 누락, 구미 온라인 rAF 사슬 중복 가능성, lpWakeLock 획득 경합이 있고, lpPhaseTimer 는 호출하는 곳이 없다.

### 잘 돼 있는 것
- 추첨 9종은 방장 서명 시드로 결과가 확정되므로, 게스트가 숨었다 늦게 돌아와도 결과가 일치한다.
- 아케이드 12종은 lpAutoPause 에 등록돼 있어, 화면이 숨겨지면 멈추고 '계속하기 / 그만하기' 창을 띄운다.
- 2026-08 감사에서 넣은 dt 상한·캐치업 상한은 모두 유지되고 있다.


## 판정표

범례: ○ 있음 · △ 일부 · ✕ 없음 · S 공용 모듈이 처리 · · 해당 없음

L1 감지 범위 / L2 진행 정지 / L3 시간 점프 / L4 입력 리셋 / L5 오디오 / L6 복귀 레이아웃 / L7 화면 꺼짐 방지 / M1 남의 판 보호 / M2 자리비움 유예 / M3 복귀 보정 / M4 하트비트 / M5 새로고침 복구 / M6 공통 시계 / M7 대기실/허브 / S1 dt 상한 / S2 중복 생성 / S3 저장소 try / S4 루프 예외

| 게임 | L1 | L2 | L3 | L4 | L5 | L6 | L7 | M1 | M2 | M3 | M4 | M5 | M6 | M7 | S1 | S2 | S3 | S4 | 멀티 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| car-racing | △ | △ | ○ | · | △ | ✕ | △ | △ | ✕ | S | S | △ | ○ | S | ○ | ○ | △ | △ | draw v2 |
| glory-racing | ✕ | △ | ○ | · | ✕ | ✕ | ✕ | △ | ✕ | S | S | △ | ○ | S | ○ | ○ | △ | ✕ | draw v2 |
| gummy | △ | S | ○ | ○ | △ | △ | · | △ | △ | ○ | S | ○ | ○ | S | ○ | △ | ○ | ✕ | realtime v2 |
| quiz | △ | ✕ | · | · | △ | · | ✕ | ○ | ○ | ○ | △ | ○ | ○ | S | ○ | ○ | ○ | ○ | db v1 |
| dodge | △ | S | ○ | ○ | ○ | △ | · | △ | ✕ | △ | ○ | △ | △ | S | ○ | ○ | ○ | △ | realtime v1 |
| tetris | △ | △ | ○ | ○ | △ | ○ | · | S | ✕ | · | S | ✕ | S | S | ○ | ○ | ○ | △ | lpGames: race v2 |
| brick | △ | ○ | ○ | ○ | △ | ○ | · | S | ✕ | · | S | ✕ | S | S | ○ | ○ | ○ | △ | lpGames: race v2 |
| burger | △ | ○ | ○ | · | △ | ○ | · | S | ✕ | · | S | ✕ | S | S | ○ | ○ | ○ | △ | lpGames: race v2 |
| starship-lander | △ | △ | ○ | △ | △ | ○ | · | · | ✕ | ✕ | S | △ | S | S | ○ | ○ | ○ | ✕ | race v2 |
| lucky-merge | △ | △ | ○ | ○ | △ | ○ | · | · | ✕ | ✕ | S | △ | S | S | ○ | ○ | ○ | ✕ | race v2 |
| mahjong-solitaire | △ | ○ | ○ | ○ | △ | ○ | · | · | ✕ | ✕ | S | △ | S | S | ○ | ○ | ○ | △ | race v2 |
| snake | △ | ○ | ○ | · | △ | ○ | · | · | · | · | · | · | · | · | ○ | ○ | ○ | △ | race, off |
| pacman | △ | ○ | ○ | ○ | △ | ○ | · | · | · | · | · | · | · | · | ○ | ○ | ○ | △ | race, off |
| bubble | △ | ○ | ○ | ○ | △ | ○ | · | · | · | · | · | · | · | · | ○ | ○ | ○ | △ | race, off |
| orbit | △ | ○ | ○ | △ | △ | ○ | · | · | · | · | · | · | · | · | ○ | ○ | ○ | ○ | lpGames.js:126 g |
| yut | △ | ✕ | ○ | · | △ | · | ○ | △ | △ | S | S | S | S | S | ○ | ○ | ○ | ○ | turn v2 |
| ludo | △ | ✕ | ○ | · | ✕ | · | ○ | △ | △ | S | S | S | S | S | ○ | ○ | ○ | △ | turn v2 |
| reversi | ✕ | ✕ | ○ | · | ✕ | · | · | △ | ✕ | S | S | S | S | S | ○ | ○ | ○ | ○ | turn v2 |
| prism-hex | △ | ✕ | ○ | · | △ | · | ○ | △ | △ | S | S | S | S | S | ○ | ○ | ○ | ○ | turn v2 |
| mahjong-tw | △ | ○ | ○ | · | △ | · | · | △ | ✕ | S | S | S | S | S | ○ | ○ | ○ | △ | turn v2 |
| yacht | △ | · | ○ | △ | △ | ○ | S | ○ | △ | S | S | S | S | S | ○ | ○ | ○ | △ | turn v2 |
| omok | ✕ | · | ○ | · | △ | · | S | ○ | △ | S | S | S | S | S | ○ | ○ | ○ | △ | turn v2 |
| janggi | ✕ | · | ○ | · | △ | · | S | ○ | △ | S | S | S | S | S | ○ | ○ | ○ | △ | turn v2 |
| balloon | △ | · | ○ | · | ✕ | △ | ✕ | ○ | ✕ | S | S | S | · | S | ○ | △ | ○ | △ | turn v2 |
| roulette | ✕ | △ | ○ | △ | △ | △ | ○ | · | · | ○ | S | ○ | ○ | S | ○ | ○ | △ | ○ | draw v2 |
| team | ✕ | △ | ○ | · | △ | △ | △ | · | · | ○ | S | ○ | ○ | S | ○ | ○ | △ | ○ | draw v2 |
| ladder | ✕ | △ | ○ | · | △ | △ | ○ | · | · | ○ | S | ○ | ○ | S | ○ | ○ | △ | △ | draw v2 |
| dice | ✕ | △ | ○ | ○ | △ | ○ | · | · | · | ○ | S | ○ | ○ | S | ○ | ○ | △ | ○ | draw v2 |
| lots | ✕ | ○ | ○ | ○ | ✕ | · | · | ○ | S | S | S | △ | ○ | S | ○ | ○ | ○ | △ | draw v2 |
| bingo | △ | △ | ○ | · | △ | · | ○ | ○ | △ | ○ | S | △ | △ | S | ○ | △ | △ | △ | draw v2 |
| lotto | ✕ | △ | ○ | · | ✕ | · | ○ | ○ | S | ○ | S | S | ○ | S | ○ | △ | △ | △ | draw v2 |

## 상세 — 결함 목록 (심각도는 검증 반영)


### shared:lpRoomsCore

- 성격: 방 수명·하트비트·승계·복구 코어(모든 v2 멀티) · 멀티: draw/turn/race/realtime 공통
- 요약: 방 수명 코어는 숨김 복귀 재동기화(M3)·하트비트(M4)·새로고침 복구(M5)·방장 임대(M7)를 전 v2 게임에 공통 제공한다. 반면 경기 중 방장 이탈 처리는 오프로드 전용이며, 승계 불가 게임은 방장 앱 전환에 취약하다.

- [보통] (multiplayer) **승계 불가 게임은 방장이 앱 전환하면 판 전체가 멈추고 5분 뒤 방이 닫힘**
  - 상황: 마작(대만)·풍선·카레이싱·브롤런·빙고·구미·오프로드는 migr:false/hidden 이라 방장이 전화·카톡 답장으로 20초~수 분 화면을 떠나면(특히 iOS 는 소켓 정지) 전원이 '방장 응답 없음' 배너만 보며 멈춘다. 방장이 5분 안에 못 돌아오면 host_gone 으로 방이 종료돼 판이 사라진다. 오프로드는 passRaceHost 가 있어 다르다.
  - 근거: `public/js/lpGames.js:103,104,108,110,122,123,135; public/js/lpRoomsCore.js:571-577,1069-1075,160 (wdEnd 300000)`
  - 수정: 방장이 hidden 이면 판 진행을 정지하고 '방장 잠시 자리 비움' 안내(시계 정지)로 일관 처리하거나, 경기 중 방장 이탈 시 확인 후 방장 넘김(오프로드 passRaceHost 패턴)을 공용 코어로 올릴 것. 게스트가 hostlost 를 받으면 즉시 그만하기/기다리기 선택 UI.
  - 검증(downgraded→medium): 사실의 뼈대는 맞다. lpGames.js:103,104,108,110,122,123,135 가 migr:false 이고 lpRoomsCore.js:1075 가 dt>=wdEnd(300000, :160) 이고 !_migratable() 이면 _closedBy('host_gone') 한다. 그러나 과장된 부분이 있다. (1) 대기실·결과 단계는 모든 게임에 5분 유예가 있다: graceLobby(:1694)+_hostHidden 이면 OR_AWAY=300000(:1066,:1682)이라 20초~수 분 이탈에 방이 닫히지 않는다. (2) 방장이 hidden 이면 방장 hb 가 vis:'hidden' 을 실어 보내(:885) 게스트는 임계가 2배(wd1 24s, wd3 60s)로 늘어난다. (3) 방이 닫히는 건 방장이 5분 연속 침묵할 때뿐이라 짧은 전화·카톡 답장은 복귀 시 재동기화(:960)로 이어진다. (4) 정지 배너(hostlost)는 승계 불가 게임에서 의도된 표시다. 남는 실제 문제는 플레이 중 방장이 5분 넘게 떠나면 판이 사라진다는 점, 그리고 오프로드처럼 playing 중 60초 유예(:1065)나 passRaceHost 가 다른 migr:false 게임에는 없다는 점이다. 그래서 심각도는 high 가 아니라 medium 으로 본다. 참고로 balloon·mahjong-tw 는 hidden:true 라 공개 노출도 아니다.
- [보통] (multiplayer) **숨김 게스트 하트비트(30s)가 플레이 중 끊김 판정(20s)보다 길어 거짓 'off' 가 생김**
  - 상황: 좌석 게스트가 20초 이상 화면을 떠나면 방장은 하트비트가 안 와서 m.c='off' 로 바꾸고(30초에 다음 hb 가 와서 'away' 로 되돌림), 턴 커널은 off 8초 뒤(약 28초) 봇이 그 자리 수를 대신 둔다. 타이머 없는 리버시(turnSec 기본 0)도 28초 통화면 수가 대신 두어진다.
  - 근거: `public/js/lpRoomsCore.js:159(gHidden 30000),161(offPlay 20000),1009-1013,1776-1777; public/js/lpRoomsTurn.js:50(offBot 8000),336-341`
  - 수정: 플레이 중 hidden 게스트는 hb 간격을 offPlay 보다 짧게(예: 10s) 하거나 방장이 vis==='hidden' 마지막 hb 를 본 멤버에겐 offPlay 를 hidden 용(60s+)으로 늘릴 것. 오프로드 규칙(게스트 10초 유예 뒤 리타이어)과 의도를 맞춰 명시.
- [낮음] (multiplayer) **경기 중 방장 침묵 유예 60초는 오프로드 전용 분기**
  - 상황: 타 게임은 경기 중 방장이 숨어도 배너가 24초에 뜨고 migratable 게임은 60초에 승계가 시작된다. 오프로드는 60초까지 배너도 막는다. 실질 차이는 작지만 코드에 gameId==='offroad' 가 남아 있어 일반화 여부가 모호하다.
  - 근거: `public/js/lpRoomsCore.js:1065,1688,1694,1936`
  - 수정: 경기 중 유예를 레지스트리 속성(mp.grace)으로 올려 게임별로 선언.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/js/lpRoomsCore.js:2690-2729 — visibilitychange·pagehide·online/offline·bfcache pageshow 는 듣지만 blur 는 방장 대기실(lobbyFocus)만, document 'freeze' 는 없음`
  - M2 △ `public/js/lpRoomsCore.js:1061-1067 — 경기 중 방장 침묵 유예 60초는 gameId==='offroad' 만(1065). 타 게임은 대기실 5분(OR_AWAY)뿐이고 경기 중엔 hostHidden 일 때 감시 시한 2배(1056)만`

  </details>

### shared:lpRoomsRace

- 성격: 레이스 커널(같은 시드 대결) · 멀티: race v2: tetris·brick·burger·starship-lander·lucky-merge·mahjong-solitaire
- 요약: 레이스 커널은 숨김 즉시 그 순간 기록으로 종료하는 정책이라 전화·알림에 가장 취약하고, 오프로드의 10초/60초 유예·입력 중립화에 해당하는 것이 없다. 방장 집계도 메모리 전용이다.

- [보통] (multiplayer) **숨김 즉시 레이스 종료 — 전화·카톡 알림·앱 전환 한 번에 내 판이 끝남(오프로드 유예 없음)**
  - 상황: 테트로미노·벽돌깨기·버거·스타십·럭키머지·마작 솔리테어 온라인 대결 중 전화가 오거나 앱을 잠깐 전환하면 visibilitychange hidden 순간에 endRun('bg') 가 불려 그 시점 점수로 확정된다. 알림만 확인하고 돌아와도 되돌릴 수 없다. 오프로드는 게스트 10초·방장 60초 유예로 이를 해결했다.
  - 근거: `public/js/lpRoomsRace.js:450-451,540-541,414-418; public/js/lpRoomsRace.js:51`
  - 수정: 오프로드 패턴 이식: 숨김 시 즉시 종료 대신 hiddenAt 기록+spec.hold?.() 로 입력 리셋·게임 정지, 복귀 시 유예(게스트 10초/방장 60초) 이내면 spec.release() 로 재개하되 방 시계 기준 남은 시간만 반영, 초과 시에만 endRun('bg'). 마감 처리는 방장이 'away' 를 hb 로 보고 있다가 확정.
  - 검증(downgraded→medium): 사실이다. lpRoomsRace.js:450 의 onVis 는 hidden 이 되는 즉시 endRun('bg')를 부르고, :540 에서 캡처 단계로 등록되며 유예가 전혀 없다. endRun(:411-428)은 그 순간 점수를 확정하고 sendFinal 한다. 이를 쓰는 게임은 tetris·brick·burger·starship-lander·lucky-merge·mahjong-solitaire 6종뿐이다. 다만 심각도는 낮춘다. (1) 같은 시드로 동시에 겨루는 방식이라 일시정지를 허용하면 부정행위가 되므로, 숨김 시 그 순간 기록으로 종료하는 것은 :51 에 명시된 공정성 설계다. (2) 영향 범위는 해당 플레이어의 그 한 판(heat)이고, 방과 다른 참가자에게는 영향이 없다. 다음 판에는 정상 참가한다. (3) 오프로드의 10초·60초 유예는 협동적 실시간 레이스라서 필요한 것이고 그대로 이식하면 공정성과 충돌한다. (4) 숨김 탭은 rAF 가 멈추므로 몇 초만 숨겨도 시뮬이 진행되지 않아, 유예를 주려면 시간 보정 설계가 별도로 필요하다. 사용자 경험상 알림 한 번에 판이 끝나는 문제는 실재하므로 낮은 위험의 개선(예: 짧은 유예 후 복귀 시 이어가기, 단 시계는 계속 흐름)을 검토할 만하지만, high 는 아니고 medium 이다.
- [보통] (multiplayer) **방장의 레이스 집계(FIN·LIVE)가 메모리에만 있어 방장 승계·새로고침 때 방장 본인 기록이 0점 처리됨**
  - 상황: 방장이 레이스 중 숨어서 자기 판이 종료(bg)됐는데 60초 넘게 돌아오지 못하면 게스트가 승계하고, 새 방장의 LIVE/FIN 에는 옛 방장 값이 없다. hostFinalize 가 빈 LIVE 로 옛 방장 행을 v=0·'lost' 로 만든다. 게스트들의 final 은 resendOnHostChange 로 복구되지만 옛 방장 행은 복구 경로가 없다. 새로고침한 방장도 같다.
  - 근거: `public/js/lpRoomsRace.js:302-308,314,328-337,469-472,201-203`
  - 수정: takeover 시 새 방장이 마지막으로 받은 BOARD[1] 행으로 LIVE 를 시드하고, 방장도 자기 final 을 setState(S.game.fin)에 올려 두기.
- [보통] (multiplayer) **숨김 직전 보낸 final 이 iOS 소켓 정지로 유실될 수 있고 재전송은 판 확정 전·6회까지만**
  - 상황: 게스트가 숨는 순간 ROOM.x('final') 을 한 번 보내지만 iOS 는 곧 소켓을 멈춘다. 복귀 후 7초 재전송은 방장 board 에 '받음' 표시가 없고 g.st!=='res' 일 때만 도는데, 방장이 end+12초에 확정하면 그 사람은 'lost' 와 마지막 hb 값(최대 8~30초 낡은 값)으로 기록된다.
  - 근거: `public/js/lpRoomsRace.js:431-447,326,330-335`
  - 수정: 복귀(visible) 시 즉시 sendFinal 재시도, 확정 후 늦게 온 final 도 한 번 반영하는 정정 경로.
- [낮음] (multiplayer) **카운트다운 3초 중 숨으면 숨은 채 fire() 되어 판이 백그라운드에서 시작됨**
  - 상황: RUN.st==='wait' 에서는 onVis 가 아무 것도 안 해서, 숨은 상태로 setTimeout 이 fire()→SPEC.start 를 실행한다. 이후 visible 복귀 때는 hidden 이벤트가 없어 종료도 일시정지도 안 되고, 게임 루프(rAF)는 멈췄는데 방 시계만 흘러 복귀 후 남은 시간이 줄어든다.
  - 근거: `public/js/lpRoomsRace.js:369-391,450`
  - 수정: fire() 에서 document.hidden 이면 시작을 미루지 말고 'bg' 로 처리하거나 유예 로직과 통합.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/js/lpRoomsRace.js:540-541 — window capture 로 visibilitychange·pagehide 만. blur·freeze 없음(실시간 공통 시계라 의도적일 수 있음)`
  - L2 ✕ `public/js/lpRoomsRace.js:450 — 숨김 즉시 endRun('bg'), 정지·유예 개념 없음. 시계는 방장 clk() 기준 고정(403)이라 pause 불가`
  - L4 ✕ `public/js/lpRoomsRace.js:450-451 — 입력 리셋 훅 없음. endRun→spec.stop(reason) 에만 의존(414)`
  - M1 △ `public/js/lpRoomsRace.js:310-327 — 남의 판은 멈추지 않지만(각자 로컬 시뮬) 숨은 사람은 즉시 종료`
  - M2 ✕ `public/js/lpRoomsRace.js:450-451 — 유예 없음. 오프로드는 게스트 10초/방장 60초`
  - M3 △ `public/js/lpRoomsRace.js:469-472,506 — 방장 교체 시 final 재전송은 있으나 복귀 후 활동 시각 갱신 개념 없음`
  - M5 △ `public/js/lpRoomsRace.js:356-359 — 판 도중 새로고침하면 sessionStorage 'started' 로 마지막 기록 종료(복원 아님)`

  </details>

### shared:lpRoomsTurn

- 성격: 턴제 커널(봇 대행·턴 마감) · 멀티: turn v2: yut·ludo·reversi·prism-hex·mahjong-tw·yacht·omok·janggi(+gummy·offroad 마운트)
- 요약: 턴 커널은 방장 wall-clock 마감과 봇·timeout 대행으로 숨은 사람 때문에 판이 영원히 멈추진 않지만, 숨김을 일시정지·마감 연장으로 연결하지 않아 방장이 숨으면 만료분이 게스트 타임아웃으로 기록되고 숨은 게스트는 28초 만에 봇이 대신 둔다.

- [보통] (multiplayer) **방장이 숨었다 돌아오면 그 사이 만료된 현재 차례가 선량한 게스트의 타임아웃·afk 로 기록됨**
  - 상황: 방장(iOS)이 통화로 40초 숨어 턴 마감(30초)이 지나도 방장 타이머가 안 돌았다가, 복귀 순간 setTimeout 이 한꺼번에 발화해 그 시점 차례인 게스트 A 의 timeout 수가 자동 착수된다(tk.to 카운트 +1, 2회면 afk 🤖). A 는 아무 잘못이 없다. 안드로이드는 타이머가 돌아 방장 숨김에도 진행되지만 iOS 는 정지.
  - 근거: `public/js/lpRoomsTurn.js:342,352-364,410-416; public/js/lpRoomsCore.js:1740-1753(방장 wake 는 마감과 무관)`
  - 수정: 방장 복귀(_noteWake 또는 visibility visible)에서 숨은 시간만큼 S.turn.deadline 연장(일시정지 tk.pz 보정과 같은 방식), 방장 숨김 구간은 afk 카운트 제외.
- [보통] (multiplayer) **내 차례에 숨은 게스트: 마감은 계속 흐르고 안내 없이 봇이 대신 둠**
  - 상황: 내 차례에 전화가 오면 turnSec(30~60초) 동안 시계가 가고 28초경 off 판정으로 봇이 두거나 마감 후 timeout 수가 자동 착수된다. 리버시처럼 turnSec 0 인 판도 off 로 8초 뒤 봇 대행. 돌아오면 이미 수가 둬져 있다. 그리고 2번 겹치면 afk 가 되어 '내가 할게요' 를 눌러야 한다.
  - 근거: `public/js/lpRoomsTurn.js:50,336-342,410-416,822; public/js/lpGames.js:133`
  - 수정: hidden 게스트의 현재 차례는 마감을 hidden 시간만큼 연장(상한 예: 60초)하고 봇 대행 전에 '자리 비움' 표시를 상대에게 보여줄 것.
- [낮음] (multiplayer) **방장 숨김 시 자동 일시정지 없음 — 정지는 방장 수동 버튼뿐**
  - 상황: 숨은 방장 때문에 진행이 멈추는 동안(iOS) 다른 사람들에게는 '일시정지' 가 아니라 방장 응답 없음 배너만 뜬다.
  - 근거: `public/js/lpRoomsTurn.js:199-215; public/js/lpRoomsUI.js:2012-2013,2131-2138`
  - 수정: 방장 hb vis==='hidden' 을 게스트가 보면 자동으로 '방장 자리 비움(시계 정지)' 오버레이를 표시.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/js/lpRoomsTurn.js:1-1163 — visibility/blur/pagehide 리스너 없음. 전부 lpRoomsCore.wireLifecycle 에 위임`
  - L2 ✕ `public/js/lpRoomsTurn.js:199-215,185 — 일시정지는 방장이 수동으로 phase paused 를 걸 때만(tk.pz 로 마감 보정). 숨김 자동 정지·마감 연장 없음`
  - M2 △ `public/js/lpRoomsTurn.js:50,336-341,410-416 — 끊김 8초 후 봇 대행·타임아웃 2회 afk 전환·60초 release. 오프로드식 유예와 다른 규칙이며 방장 숨김 시 보정 없음`
  - M3 ✕ `public/js/lpRoomsTurn.js:342,352-364 — 방장이 돌아와도 현재 턴 deadline 을 늘리지 않음. 코어 _wakeAt 은 턴 마감과 연결 안 됨`

  </details>

### shared:lpRoomsCore-draw

- 성격: 추첨(draw) 공통 경로(LpFair.draw + 어댑터) · 멀티: draw v2: roulette·dice·ladder·team·lots·bingo·lotto·car-racing·glory-racing
- 요약: 추첨은 결과가 방장 서명 시드로 확정돼 게스트 숨김·늦은 복귀에도 결과가 일치한다(공용 보장). 약점은 승계 불가 추첨 게임의 방장 숨김이다.

- [보통] (multiplayer) **추첨 방장이 승계 불가(car-racing·glory-racing·bingo)이면 방장 숨김 중 연출·호출이 멈추고 5분 뒤 방 종료**
  - 상황: 카레이싱·브롤런·빙고 방장이 숨으면 결과 시드가 이미 공개된 판은 게스트가 복귀 후 계산하지만, 빙고처럼 방장이 계속 호출하는 진행은 정지하고 5분 안에 못 돌아오면 host_gone 으로 방이 닫힌다.
  - 근거: `public/js/lpGames.js:103,104,110; public/js/lpRoomsCore.js:571-577,1075`
  - 수정: 방장 숨김을 안내하고 호출형 진행은 방 시계 기준 자동 진행 또는 승계 허용.
- [낮음] (multiplayer) **공정 추첨 수집창(1.5초+1.5초)에 숨은 게스트는 그 판 추첨에서 제외됨**
  - 상황: 추첨 순간 전화가 오면 commit/reveal 에 응하지 못해 missing→다음 시도에서 X 목록에 오른다. 결과의 공정성은 유지되지만 본인은 이번 판 시드 기여에서 빠지고 중단 안내는 없다.
  - 근거: `public/js/lpFair.js:304-319,421,342-347`
  - 수정: 제외된 게스트에게 '이번 추첨엔 참여 못함' 배지.

### shared:lpAutoPause

- 성격: 솔로 조작형 자동 일시정지 + 계속하기/그만하기 · 멀티: 솔로 전용(멀티는 게임이 isActive false 로 제외)
- 요약: 자동 일시정지는 hidden/pagehide 로 솔로 게임을 멈추고 계속/그만 창을 띄우지만, blur 는 듣지 않고 입력 해제·BGM 은 게임·lpBgm 에 맡겨 상호작용이 어긋난다.

- [보통] (solo-interrupt) **blur·freeze 미처리 — 페이지가 hidden 되지 않는 전환(데스크탑 창 전환, 일부 폰 통화 오버레이)은 멈추지 않음**
  - 상황: 데스크탑에서 다른 창을 클릭하거나 분할 화면으로 두면 visibilityState 가 visible 이라 게임이 계속 달린다. 폰 일부 기종의 통화 수신 오버레이도 페이지가 숨지 않는 경우가 있다. 오프로드는 blur 도 정지 사유로 쓴다.
  - 근거: `public/js/lpAutoPause.js:150-154`
  - 수정: window blur(+ focus 복귀 시 다이얼로그) 도 onHide/onShow 에 연결, 단 modal 선택 창·iframe 포커스 이동 오탐을 걸러 document.hasFocus() 로 확인.
- [보통] (solo-interrupt) **다이얼로그가 뜬 동안 lpBgm 이 복귀 즉시 음악을 다시 틂**
  - 상황: 자리 비움 후 복귀하면 '일시정지됨' 창이 떠 있는데 lpBgm 의 visible 핸들러가 무조건 play() 해서 정지 화면에 음악이 나온다. 게임이 자체 정지 중이어도 같다. 해당: burger·mahjong-solitaire·pacman·snake.
  - 근거: `public/js/lpBgm.js:283-293; public/js/lpAutoPause.js:121-131,180`
  - 수정: lpBgm 이 LpAutoPause.isShowing() 이면 재생을 보류하고 resume 시점에 재개(lp:autopause-resume 이벤트).
- [낮음] (solo-interrupt) **입력 리셋·정지 중 판정 재검증이 전부 게임 책임**
  - 상황: 등록 게임의 pause() 가 눌린 키·버튼을 풀지 않으면 복귀 후 가속/방향이 눌린 채 남는다(lucky-merge 는 clearAimKeys, starship-lander 는 setBtn false 로 처리). 모듈은 일괄 해제 수단이 없다.
  - 근거: `public/js/lpAutoPause.js:133-144; public/games/lucky-merge/index.html:3403; public/games/starship-lander/index.html:1980`
  - 수정: 모듈이 hide 시 window 에 keyup/pointerup 합성 이벤트나 'lp:input-reset' 커스텀 이벤트를 쏘아 게임이 구독.
- [낮음] (solo-interrupt) **레이스 온라인 모드를 isActive 에서 직접 제외하지 않고 커널 캡처 핸들러 순서에 의존**
  - 상황: tetris·brick·burger·lucky-merge·starship-lander·mahjong-solitaire 의 isActive 는 온라인 여부를 안 본다. 커널이 먼저(window capture) endRun('bg')→stop 으로 running 을 내려야 다이얼로그가 안 뜬다. 게임 stop 이 running 을 안 내리면 온라인 중에 솔로식 pause 창이 뜬다.
  - 근거: `public/js/lpRoomsRace.js:540; public/games/tetris/index.html:5176; public/games/brick/index.html:3652`
  - 수정: LpRoomsRace.active() 를 isActive 에서 제외 조건으로 공용화.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/js/lpAutoPause.js:150-154 — visibilitychange hidden·pagehide 만. blur·freeze 없음`
  - L4 ✕ `public/js/lpAutoPause.js:139 — pause() 만 호출. 눌린 키·터치 해제는 각 게임 pause 책임(lpAutoPause 가 리셋 안 함)`
  - L5 ✕ `public/js/lpAutoPause.js:1-181 — 오디오 처리 없음, lpBgm 과 연동 없음`

  </details>

### shared:lpBgm

- 성격: BGM 셔플 재생(HTMLAudio) · 멀티: 솔로/멀티 공통(SKIP_GAMES 제외)
- 요약: BGM 은 hidden 에 멈추고 visible 에 재생하지만 게임 정지·다이얼로그를 모르고 blur 를 듣지 않는다.

- [낮음] (audio) **시스템이 오디오를 멈춘 경우(visibility 변화 없는 통화 배너 등) 재개 경로 없음, 재개 실패는 삼켜지고 재시도 안 됨**
  - 상황: visible 의 play() 가 거부되면 catch 로 무시하고, started=true 라 첫 상호작용 재시도 리스너는 이미 제거돼 있어(264-269) 세션 내내 음악이 안 나올 수 있다. audio 'pause' 이벤트도 안 듣는다. 브라우저별로 달라 확정 재현은 아님.
  - 근거: `public/js/lpBgm.js:263-269,283-293`
  - 수정: audio 'pause' 이벤트로 시스템 중단 감지 → 다음 제스처에서 재시도하는 리스너를 started 와 무관하게 유지.
- [낮음] (audio) **pagehide 에서 정지하지 않음(beforeunload 만)**
  - 상황: iOS·bfcache 이동 경로에서 beforeunload 가 안 불려 오디오 핸들이 남을 수 있다.
  - 근거: `public/js/lpBgm.js:295`
  - 수정: pagehide(persisted 아님)에서도 stop().

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/js/lpBgm.js:283-295 — visibilitychange·beforeunload 만. blur·pagehide·freeze 없음`
  - L5 △ `public/js/lpBgm.js:283-293 — hidden 에 pause, visible 에 무조건 play(게임 정지·다이얼로그 무시). iOS 오디오 인터럽트 재개·pause 이벤트 처리 없음`

  </details>

### shared:lpAudio

- 성격: 공용 Web Audio 효과음(burger·dodge·pacman·snake 만 로드) · 멀티: 솔로
- 요약: 공용 효과음 엔진은 수명 이벤트를 전혀 처리하지 않는다. 오프로드 L5 에 해당하는 것이 없다. 사용 게임은 4종뿐이고 bingo·dice·roulette 등은 자체 WebAudio 다.

- [보통] (audio) **iOS 전화 수신 후 AudioContext 'interrupted' 상태를 resume 하지 않아 효과음이 영구 무음**
  - 상황: unlock() 은 state==='suspended' 일 때만 resume 하고(50,56) 이후 제스처에서도 같은 검사라, 통화 뒤 'interrupted' 가 된 컨텍스트는 되살아나지 않는다(burger·dodge·pacman·snake).
  - 근거: `public/js/lpAudio.js:48-57`
  - 수정: state!=='running' 이면 resume, statechange 리스너로 interrupted 복구, visible 복귀·제스처 모두에서 시도.
- [보통] (audio) **숨김/전화 중 효과음이 새도록 막는 장치가 없음**
  - 상황: hidden/blur 때 master gain 0·suspend 가 없어 게임 쪽 타이머로 소리가 계속 나거나 통화 중 소리가 새는 구간이 생길 수 있다(오프로드는 hidden/blur/pagehide/freeze 에서 gain 0+suspend).
  - 근거: `public/js/lpAudio.js:1-236; public/games/offroad/index.html:1340-1378`
  - 수정: offroad 의 suspend/resumeIfActive 패턴을 lpAudio 에 이식.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/js/lpAudio.js:1-236 — visibility/blur/pagehide 처리 전혀 없음`
  - L5 ✕ `public/js/lpAudio.js:48-57 — 숨김 때 suspend·게인 0 없음, 복귀는 'suspended' 만 resume ('interrupted' 미처리)`

  </details>

### shared:lpWakeLock

- 성격: 화면 꺼짐 방지 · 멀티: draw(추첨 연출)·turn·모든 v2 방 playing
- 요약: WakeLock 은 draw(roulette·ladder·team·bingo·lotto·car-racing)가 직접, 모든 v2 방은 UI phase 훅이 획득한다. 중복 획득 경합이 허점이다.

- [보통] (stability) **acquire 경합으로 센티널이 새고 release 가 못 풀어 화면이 계속 켜져 있음**
  - 상황: acquire 는 await request 뒤에 lock 을 대입하므로, 같은 틱의 두 호출(턴 커널 start 의 acquire 와 UI onPhase 'playing' 의 acquire, 또는 visibilitychange 재획득)이 모두 if(lock) 을 통과한다. 먼저 얻은 센티널은 덮어써져 release() 로 못 푼다. release 가 요청 진행 중에 불리면 이후 lock 이 wanted=false 인데 잡힌다. 결과: 게임이 끝나도 화면이 꺼지지 않아 배터리 소모.
  - 근거: `public/js/lpWakeLock.js:44-77; public/js/lpRoomsTurn.js:601; public/js/lpRoomsUI.js:2194`
  - 수정: 진행 중 Promise 를 pending 으로 공유하고, resolve 시 !wanted 이면 즉시 release 하며 이미 lock 이 있으면 새 센티널을 버린다.
- [낮음] (stability) **오프로드는 wake lock 을 직접 쓰지 않음(방 UI 경로로만 획득)**
  - 상황: 솔로 오프로드는 획득이 없고, 멀티는 lpRoomsUI.onPhase 경유로 playing 동안만 획득된다. 솔로는 조작이 있어 영향 작음.
  - 근거: `public/js/lpRoomsUI.js:2192-2197`
  - 수정: 의도라면 문서화.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/js/lpWakeLock.js:91-99 — visible 복귀 재획득, beforeunload release. pagehide 미사용`
  - S2 △ `public/js/lpWakeLock.js:48-60 — await 도중 중복 acquire 가드 없음`

  </details>

### shared:lpPhaseTimer

- 성격: wall-clock 위상 타이머(복귀 시 캐치업) · 멀티: 해당 없음
- 요약: 유효한 모듈이지만 소비자가 없다.

- [낮음] (stability) **모든 게임 페이지에 주입되지만 호출하는 곳이 0**
  - 상황: LpPhaseTimer 호출 grep 결과가 siteFooter 주석뿐이라 죽은 로드. 문서가 약속하는 '방장 타이머 복귀 캐치업'은 실제로 아무 게임에도 없고 턴 커널은 자체 setTimeout 이다.
  - 근거: `public/js/siteFooter.js:288-292; public/js/lpRoomsTurn.js:350`
  - 수정: 쓰거나 로드 제거. 턴 커널·draw 호스트 타이머에 적용하면 iOS 방장 복귀 시 즉시 캐치업.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L3 △ `public/js/lpPhaseTimer.js:95-102 — visible 복귀 시 만료 슬롯 강제 발화(기능은 올바름)`

  </details>

### shared:lpGames

- 성격: 게임 레지스트리(멀티 종류·버전) · 멀티: 전 종류
- 요약: 레지스트리는 종류·버전만 선언하며 수명 정책은 선언하지 않는다.

- [낮음] (multiplayer) **종류 분류가 수명 정책을 결정하지만 오프로드는 realtime 인데 Turn 커널을 마운트하고 속성이 migr:false 라 정책이 섞임**
  - 상황: 레지스트리 kind 만 보면 오프로드(realtime)·구미(realtime)·닷지(realtime v1)의 중단 정책이 불분명하다. 구미는 Turn 마운트+migr:false.
  - 근거: `public/js/lpGames.js:114,122,123; public/games/gummy/index.html:3657-3658; public/games/offroad/index.html:5267-5270`
  - 수정: 레지스트리에 grace/pausePolicy 필드를 두어 게임별 중단 정책을 선언.

### shared:lpChrome

- 성격: 버튼 독(⛶·🔊·?) · 멀티: 솔로
- 요약: 독은 lpAutoPause 활성 상태를 읽어 접기만 한다. 수명 처리와 무관.


  <details><summary>기준 항목 근거(△/✕)</summary>

  - L2 △ `public/js/lpChrome.js:183-186 — LpAutoPause.anyActive() 일 때만 독 접기. 정지 로직은 없음`

  </details>

### shared:load-matrix

- 성격: 모듈 로드 매트릭스(게임 HTML script + siteFooter 동적 주입) · 멀티: 전체
- 요약: 공통(siteFooter.js:225-292, 게임 페이지 전부): lpChrome·lpGameNav·lpAutoPause 모듈·lpBgm(SKIP_GAMES 는 즉시 return)·lpWakeLock·lpPhaseTimer 로드. lpAudio 는 footer 가 안 싣고 게임이 script 태그(burger·dodge·pacman·snake). lpRoomsTurn/Race 는 v2 방일 때만 게임 코드가 동적 로드. 범례: AP=LpAutoPauseQ 등록 / BGM=lpBgm 실제 활성(start 호출) / Audio=lpAudio 태그 / WL=게임 직접 acquire (모든 v2 방은 lpRoomsUI 가 playing 동안 추가 획득, Turn.start 도 획득) / Turn / Race. balloon: AP- BGM자체엔진 Audio- WL- Turn(자체 어댑터 kind turn, 커널 아님) Race-. bingo: AP- BGM○ Audio-(자체 WebAudio) WL○ Turn- Race-. brick: AP○ BGM자체엔진 Audio- WL- Turn- Race○. bubble: AP○ BGM없음 Audio- WL- 멀티off. burger: AP○ BGM○ Audio○ WL- Turn- Race○. car-racing: AP- BGM자체엔진 Audio- WL○ Turn- Race-. dice: AP- BGM없음(SKIP) Audio-(자체 WebAudio) WL- Turn- Race-. dodge: AP○ BGM자체엔진 Audio○ WL- Turn- Race-(v1). glory-racing: AP- BGM없음 Audio- WL- Turn- Race-. gummy: AP○(온라인 제외) BGM없음 Audio- WL- Turn○ Race-. janggi: AP- BGM없음 Audio- WL(Turn.start) Turn○ Race-. ladder: AP- BGM○ Audio- WL○ Turn- Race-. lots: AP- BGM없음 Audio- WL- Turn- Race-. lotto: AP- BGM○ Audio- WL○ Turn- Race-. lucky-merge: AP○ BGM없음 Audio- WL- Turn- Race○. ludo: AP- BGM없음 Audio- WL○+Turn.start Turn○ Race-. mahjong-solitaire: AP○ BGM○ Audio- WL- Turn- Race○. mahjong-tw: AP- BGM없음 Audio- WL(Turn.start) Turn○ Race-. offroad: AP- BGM없음 Audio-(자체 WebAudio 1340-1378) WL-(방 UI 경유만) Turn○(마운트) Race-. omok: AP- BGM없음 Audio- WL(Turn.start) Turn○ Race-. orbit: AP○ BGM없음 Audio- WL- 솔로. pacman: AP○ BGM○ Audio○ WL- 멀티off. prism-hex: AP- BGM○ Audio- WL○+Turn.start Turn○ Race-. quiz: AP- BGM없음 Audio- WL- (db v1). reversi: AP- BGM없음 Audio- WL(Turn.start) Turn○ Race-. roulette: AP- BGM○ Audio-(자체 WebAudio) WL○ Turn- Race-. snake: AP○ BGM○ Audio○ WL- 멀티off. starship-lander: AP○ BGM없음 Audio- WL- Turn- Race○. team: AP- BGM○ Audio- WL○ Turn- Race-. tetris: AP○ BGM자체엔진 Audio- WL- Turn- Race○. yacht: AP- BGM없음 Audio- WL(Turn.start) Turn○ Race-. yut: AP- BGM없음 Audio- WL○+Turn.start Turn○ Race-. 요약: AP 12종(brick·bubble·burger·dodge·gummy·lucky-merge·mahjong-solitaire·orbit·pacman·snake·starship-lander·tetris), 오프로드 방식의 blur·입력 리셋·오디오 suspend 를 갖춘 게임은 공용 모듈 어느 쪽에도 없음.


### car-racing

- 성격: 추첨 연출형 레이스. 사용자는 조작하지 않고 보기만 하며, 물리 시뮬은 방장 또는 1인 기기에서만 돈다. 눌러서 슬로모션을 거는 입력은 없다. · 멀티: draw v2 (draw-tick 어댑터, v1 호환 true, migr false) — public/js/lpGames.js:103
- 요약: 오프로드 대비 부분 적용 상태다. rAF 정지와 dt 상한(0.1)으로 숨기면 시뮬이 사실상 멈추고, BGM 은 hidden 때 멈추며, 방 수명·재입장·하트비트는 공용 lpRoomsCore 가 처리한다. 반면 blur·pagehide·freeze 감지, 게임 시계 기반 1인 정지와 복귀 창(LpAutoPauseQ), 즉시 오디오 중단(WebAudio suspend), 방장 부재 안내와 복원, 게스트 화면 꺼짐 방지는 없다. glory-racing 보다는 낫다.

- [보통] (audio) **BGM 정지가 setInterval 페이드에 의존해 통화·백그라운드에서 소리가 샐 수 있음**
  - 상황: 레이스 중 전화가 오거나 홈으로 나가면 hidden 핸들러가 pauseBGM 을 부른다. 이 함수는 0.4초 setInterval 페이드가 끝난 뒤에야 pause() 를 한다. 백그라운드에서 타이머가 얼거나 1초 단위로 지연되면 페이드가 끝나지 않아 음악이 통화 중에 계속 나오거나 아주 느리게 줄어든다. 데스크탑은 탭 타이머가 1초로 조절되어 최대 약 24초간 소리가 남는다. pagehide·blur 경로가 없어 화면이 가려지기만 하는 전화 배너 상황에서도 음악이 계속된다.
  - 근거: `public/games/car-racing/index.html:6944-6948 (hidden → pauseBGM), 2475-2500 (fadeVolume setInterval 1000/60), 2539-2542 (pause 는 페이드 콜백 안), 2310 (actx 는 suspend 하지 않음)`
  - 수정: 오프로드 L5 패턴 적용. hidden·blur·pagehide·freeze 에서 페이드 없이 즉시 audio.pause() 하고 master gain 0 + ctx.suspend() 를 건다. 복귀 시에는 '보이고 + 음소거 아님 + 경주 중'일 때만 재개하고, ac.state 가 'running' 이 아니면(iOS 'interrupted' 포함) resume 한다.
- [보통] (solo-interrupt) **1인 경주가 blur·전화 배너에서는 안 멈추고 복귀 시 계속하기 창도 없음**
  - 상황: 데스크탑에서 다른 창을 클릭하거나(blur, 화면은 보임) 폰에서 전화 배너·알림 센터가 내려와 페이지가 hidden 되지 않으면 레이스는 계속 달려 결과까지 끝난다. 사용자는 연출을 놓친다. 전체화면 전화로 hidden 된 경우는 rAF 가 멈춰 시뮬이 얼고 1~3분 뒤 복귀하면 아무 예고 없이 바로 이어 달려, 마음의 준비를 할 틈이 없다. 카운트다운은 setTimeout 연쇄라 숨겨 두면 GO 가 지나가고 BGM 도 숨은 상태에서 시작된다.
  - 근거: `public/games/car-racing/index.html:6944-6948 (BGM 만 처리), 5819 (정지는 수동 gamePaused 뿐), 7364-7376 (카운트다운 setTimeout), 7355-7358 (콜백에서 gameRunning=true·startBGM)`
  - 수정: 오프로드 L1·L2 패턴 적용. blur·pagehide·freeze 도 듣고, 1인일 때는 숨김·blur 순간 pause 하며, 카운트다운 시작 시각도 게임 시계로 계산한다. 가장 가벼운 방법은 LpAutoPauseQ 에 {isActive: 1인이고 gameRunning, pause: togglePause} 를 등록하는 것이다. 멀티 중에는 isActive 를 false 로 돌려 남의 판을 건드리지 않는다. blur 는 lpAutoPause 가 듣지 않으니 게임에서 직접 처리해야 한다.
- [보통] (multiplayer) **방장이 앱을 전환하면 모든 게스트 화면이 아무 안내 없이 얼어붙음**
  - 상황: 멀티에서 방장이 전화·앱 전환·알림 확인으로 30초 숨으면 방장의 rAF 가 멈춰 시뮬과 room.tick 이 끊긴다. 게스트는 마지막 위치에서 멈춘 화면만 보며 '방장 자리 비움' 표시도 없고 판을 대신 마무리할 방법도 없다. 방장이 돌아오면 이어지지만, 그 사이 게스트는 고장 난 것으로 오해해 나간다. 방장이 레이스 중 새로고침하면 판 자체가 포기되고 설정 화면으로 돌아간다.
  - 근거: `public/games/car-racing/index.html:5839-5841 (틱은 방장 rAF 에서만), 8833-8837 (tick), 8903-8907 (방장 새로고침 시 판 폐기), 8866-8880 (게스트 render 에 방장 부재 처리 없음)`
  - 수정: 오프로드 M2·M3·M4 패턴 일부 적용. 게스트 쪽에서 마지막 틱 후 2~3초가 지나면 '방장이 잠시 자리를 비웠어요' 배너를 띄운다. 방장은 복귀 때 게스트 시계를 갱신한다. 방장 새로고침 시에는 오프로드 M5 처럼 레이스 스냅샷(시드와 경과 시간)을 저장해 복원하거나 최소한 게스트에게 중단 사유를 알린다.
- [보통] (stability) **게스트는 화면 꺼짐 방지가 없어 100초 관전 중 화면이 꺼질 수 있음**
  - 상황: 게스트는 터치 없이 약 100초 경주를 본다. LpWakeLock.acquire 는 방장·1인의 startGame 경로(7360)에만 있고 게스트 시작 경로에는 없어, 폰 화면 꺼짐 시간(15~30초)이 지나면 화면이 꺼지고 hidden 으로 처리된다. 게스트는 결과를 놓치고, 복귀하면 상태에서 결과만 받는다.
  - 근거: `public/games/car-racing/index.html:7360 (acquire 는 startGame 경로 한 곳), 8284-8291 (게스트 렌더 시작에 acquire 없음), 7380 (release)`
  - 수정: 게스트의 applyStart·guestCountdown 에서 LpWakeLock.acquire('car-racing') 를 호출하고 결과 적용 때 release 한다(오프로드 L7 참고, 화면 꺼짐 방지).
- [낮음] (solo-interrupt) **다듬기 3건 — saveLists try 없음, 루프 예외 보호 범위, 새로고침 시 1인 경주 소실**
  - 상황: (1) 저장 용량 초과나 시크릿 모드에서 saveLists 가 던진다. (2) 방장 틱·endGame 에서 예외가 나면 rAF 가 다시 등록되지 않아 루프가 영구히 멈춘다. (3) 1인 경주 중 새로고침하면 진행 상황이 사라진다. 결과가 매번 무작위라 손해는 작다.
  - 근거: `public/games/car-racing/index.html:6927 부근(saveLists), 5832-5841(try 밖의 틱·endGame·rAF), 7292-7360(1인 상태 저장 없음)`
  - 수정: saveLists 를 try/catch 로 감싼다. 루프 끝의 rAF 재등록을 finally 로 옮기거나 틱 호출을 try 로 감싼다(오프로드 S4). 1인 새로고침 복구는 우선순위가 낮다.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/car-racing/index.html:6944-6948 — visibilitychange 하나만 듣는다. pagehide·freeze·beforeunload·blur 는 없다. 그 핸들러도 BGM 만 멈추고 게임은 멈추지 않는다.`
  - L2 △ `public/games/car-racing/index.html:5817-5841 — 숨기면 rAF 가 멈추고 dt 는 0.1 로 잘리므로 시뮬이 사실상 얼어붙는다. 하지만 soloPausedAt·soloClock 같은 게임 시계는 없고 복귀 시 '계속하기' 창도 없다. LpAutoPauseQ 는 등록하지 않았다(grep 결과 0건). blur 때는 아무 일도 없다. 카운트다운은 setTimeout 연쇄(7364-7376)라 숨겨 둔 동안에도 계속 진행되어 GO 가 지나간다.`
  - L5 △ `public/games/car-racing/index.html:6944-6948,2539-2542,2475-2500 — hidden 때 BGM(HTMLAudio)에 pauseBGM 을 호출한다. 하지만 이것이 0.4초 setInterval 페이드 뒤에 pause 하는 방식이라, 백그라운드에서 타이머가 얼면 pause 가 지연되거나 끝내 안 걸릴 수 있다. WebAudio actx(2310)는 suspend 하지 않고, 'suspended' 일 때만 resume 하며 iOS 의 'interrupted' 는 검사하지 않는다. blur·pagehide 처리도 없다. 복귀 시 resumeBGM 은 S.hidPaused 일 때만 재개해 일시정지 창과는 충돌하지 않는다.`
  - L6 ✕ `public/games/car-racing/index.html — visible 복귀 시 resize·방향 재시도를 하는 코드가 없다. visibilitychange 핸들러(6944)는 BGM 만 다룬다.`
  - L7 △ `public/games/car-racing/index.html:7360,7380,7435 — 방장·1인은 시작 시 LpWakeLock.acquire 를 하고 종료·홈 이동 때 release 한다. 게스트용 acquire 는 없다. 게스트 경로는 applyStart·_lpStartGuestRender(8284)로 가며 acquire 호출이 없다.`
  - M1 △ `public/games/car-racing/index.html:5817-5841,8833-8837 — 게스트 한 명이 숨어도 남의 판은 안 멈춘다(게스트는 방장 틱만 그린다). 반대로 방장이 숨으면 시뮬 틱이 끊겨 모든 게스트 화면이 얼고, 게스트에게 '방장 자리 비움' 안내가 없다.`
  - M2 ✕ `public/games/car-racing/index.html:8833-8837 — 이 게임에는 자리비움 유예와 리타이어 개념이 없다(관전형). 방장 이탈 시 방장 넘김 로직도 없다. lpRoomsCore 가 방 임대는 유지해 준다.`
  - M5 △ `public/games/car-racing/index.html:8900-8908 — 방장이 레이스 중 새로고침하면 '레이스 중단, 설정 화면 복구' 로 처리해 게스트가 얼지 않게 하고 토스트를 띄운다(판은 포기). 게스트 재접속은 시작 묶음 R.z 와 R.fo 로 복원(8874-8879). 1인 새로고침 때는 복구할 것이 없다.`
  - S3 △ `public/games/car-racing/index.html:6927 부근 getLists 는 try/catch 이지만 saveLists(localStorage.setItem)는 try 없이 쓴다. 용량 초과나 시크릿 모드에서 던질 수 있다.`
  - S4 △ `public/games/car-racing/index.html:5832-5835 — updatePlayers·render 는 try 로 감싸지만, _lpBroadcastTick·__crv2.tick(5839-5840)·endGame(5833)은 try 밖이라 예외가 나면 rAF 재등록(5841)에 도달하지 못한다.`

  </details>

### glory-racing

- 성격: 추첨 연출형 레이스(Brawl Run). 사용자는 조작하지 않고 보기만 하며, 방장 또는 1인 기기에서 아이템·싸움이 있는 실시간 시뮬을 돌린다. · 멀티: draw v2 (draw-tick 어댑터, migr false) — public/js/lpGames.js:104
- 요약: 오프로드 기준으로 보면 car-racing 보다 한 단계 부실하다. rAF 정지와 dt 상한, 공용 lpRoomsCore 의 방 수명·재입장·하트비트만 갖췄다. BGM 이 hidden·blur·pagehide 에서 멈추지 않아 통화·앱 전환 중 소리가 새고, 1인 정지·복귀 창이 없으며, 루프 예외 보호와 화면 꺼짐 방지가 없다. 방장 부재 안내도 없다. 가장 시급한 것은 car-racing 의 hidden→BGM 처리를 따라 만들고, 오프로드식 즉시 suspend 로 올리는 것이다.

- [**심각**] (audio) **전화·앱 전환 때 BGM 이 멈추지 않음 — hidden·blur·pagehide 처리가 전혀 없음**
  - 상황: 레이스 중 전화가 오거나 홈으로 나가면 rAF 로 도는 화면은 얼어붙지만 setInterval 로 도는 합성 BGM(playBGMStep)은 계속 AudioContext 로 소리를 낸다. 통화 중이나 다른 앱을 보는 중에 게임 음악이 새어 나온다. 카운트다운을 숨긴 채 넘기면 beginRace 가 숨은 상태에서 startBGM 을 부르기까지 한다. 복귀 후에도 일시정지 창과 무관하게 음악이 이어진다. 같은 설계의 car-racing 은 6944 에서 이미 고쳤다.
  - 근거: `public/games/glory-racing/index.html:790-806 (startBGM/stopBGM interval), 536 (suspended 일 때만 resume, suspend 없음), 4883-4887 (카운트다운 콜백), public/js/lpBgm.js:61-75 (glory-racing 은 SKIP — 공용 처리 없음), 리스너 grep 0건`
  - 수정: 오프로드 L5 패턴 적용. hidden·blur·pagehide·freeze·beforeunload 때 stopBGM + master gain 0 + actx.suspend(). 복귀 시에는 '보이고 + 음소거 아님 + 경주 중'일 때만 resume 하고 ac.state !== 'running' 이면 resume 한다(iOS 'interrupted' 대응).
  - 검증(confirmed→high): 반박 시도가 모두 실패했다. (1) 게임 안에 visibilitychange·pagehide 리스너가 없다. document.hidden 은 index.html:4791 의 다른 용도(dt 가드)에만 나온다. stopBGM 은 togglePause(4939)·endGame(4892)·exitGame(4938)에서만 불린다. (2) 공용 모듈이 대신 처리하지 않는다. lpBgm.js:61-73 의 SKIP_GAMES 에 'glory-racing' 이 있어 공용 BGM 처리 대상이 아니다. lpAutoPause.js 는 LpAutoPauseQ 에 등록한 게임만 멈추는데 glory-racing 은 등록이 0건이다. lpWakeLock·lpInApp·lpAudio 에도 오디오를 멈추는 코드가 없다. lpRoomsRace 의 hidden 처리는 방(멀티)에만 해당한다. (3) 시나리오는 실제로 일어난다. BGM 은 setInterval(playBGMStep, BEAT*1000)이고(index.html:793-799) BGM_BPM=312 라 간격이 약 0.19초다. 숨김 탭에서는 setInterval 이 1초 이상으로 늦춰지지만 멈추지는 않으므로, 소리가 뭉쳐서 계속 새어 나온다. 소리 나는 탭은 스로틀에서 제외되기도 한다. 536행은 suspended 일 때 resume 만 하고 suspend 를 부르는 곳이 없다. startGame(4879)에서 공용 LpBgm 은 SKIP 이라 자체 합성 BGM 만 쓴다. 카운트다운 setTimeout 이 숨은 상태에서 callback 을 부르면 beginRace 가 BGM 을 시작할 수 있다는 부분은 4883 의 구조상 그럴듯하다. 다만 이 부분은 직접 재현하지 않았다. 운영자가 말한 '게임 중 전화가 오면 소리가 어떻게 되나' 라는 요구와 정확히 맞는 결함이라 high 를 유지한다.
- [보통] (solo-interrupt) **1인 경주가 blur·전화 배너에서 안 멈추고 복귀 시 계속하기 창도 없음**
  - 상황: 데스크탑에서 다른 창을 클릭하면(blur, 화면은 보임) 레이스·BGM·효과음이 그대로 진행되어 결과가 나온다. 폰에서 전화 배너나 알림창이 내려와 hidden 이 안 걸리면 같은 일이 일어난다. 전체화면 전화로 hidden 된 경우는 rAF 정지와 dt 상한으로 시뮬이 얼지만, 1~3분 뒤 복귀하면 예고 없이 바로 이어 달린다. 카운트다운은 setTimeout 연쇄라 숨겨 두는 동안 GO 가 지나가고 레이스가 시작 상태가 된다. 이 사이 일시정지 창이나 게임 시계 보정은 전혀 없다.
  - 근거: `public/games/glory-racing/index.html:4877 (정지는 수동 gamePaused 뿐), 4883-4887 (카운트다운 setTimeout), 4939 (togglePause 는 버튼 전용), LpAutoPauseQ 등록 0건`
  - 수정: 오프로드 L1·L2 패턴 적용. blur·pagehide·freeze 를 듣고 1인일 때는 숨김·blur 순간 pause 하고 카운트다운도 게임 시계로 센다. 간단히는 LpAutoPauseQ 에 {isActive: 1인이고 gameRunning, pause: togglePause} 를 등록하고, 멀티 중에는 isActive 를 false 로 돌린다. blur 는 직접 듣는다.
  - 검증(downgraded→medium): 사실 부분은 맞다. glory-racing 은 LpAutoPauseQ 등록이 0건이라(lpAutoPause.js 는 등록 게임만 멈춤) 숨김 때 자동 일시정지도, 복귀 시 계속하기/그만하기 창도 없다. 정지는 수동 gamePaused(togglePause, 4939 버튼 전용)뿐이고 blur 처리도 없다. 다만 영향은 시나리오보다 작다. (1) 전체화면 hidden 일 때는 rAF 가 멈추고 gameLoop 의 dt 가 0.1초로 상한(4877)이라 레이스 시간과 진행이 얼어붙는다. 결과가 숨은 사이에 나오거나 시간이 튀지는 않고, 복귀하면 그 자리에서 이어진다. 손해는 예고 없이 바로 이어 달리는 것뿐이다. (2) 카운트다운은 setTimeout 800ms 연쇄(4883)라 숨겨 두면 GO 가 지나가 beginRace 가 호출될 수는 있다. 하지만 뒤이어 도는 시뮬은 rAF 에 의존하므로 숨은 동안 진행되지 않는다. (3) blur 는 화면이 보이는 상태라, 게임이 계속 도는 것은 데스크탑 관례상 허용 범위다. 이 게임은 결과가 랜덤 추첨이라 사용자에게 불리한 상태 변화가 거의 없다. 계속하기 창이 없는 것은 car-racing 등과 비교한 일관성 결함이고, 소리 누수는 별도 항목(1)에서 다뤘다. 따라서 medium 으로 낮춘다.
- [보통] (stability) **gameLoop 에 예외 보호가 없어 한 프레임 오류로 레이스가 영구 정지**
  - 상황: 시뮬 중 한 프레임이라도 updatePlayers·updateEffects·render 에서 예외가 나면 그 줄의 끝에 있는 requestAnimationFrame 재등록에 도달하지 못해 루프가 영구히 멈춘다. 방장이면 모든 게스트 틱도 끊긴다. 아이템·싸움 상태가 많은 게임이라 이런 경로가 드물지 않다. 게스트 루프(5063-5067)는 raf 를 먼저 등록해 안전하다.
  - 근거: `public/games/glory-racing/index.html:4877 (try 없음), car-racing 은 public/games/car-racing/index.html:5832-5835 에서 try 로 감쌌다`
  - 수정: 오프로드 S4 패턴 적용. updatePlayers·updateEffects·updateCommentary·render 를 try/catch 로 감싸고, rAF 재등록을 finally 에 두거나 루프 맨 앞으로 옮긴다.
- [보통] (multiplayer) **방장 앱 전환 시 게스트가 안내 없이 얼어붙고, 게스트 화면 꺼짐 방지도 없음**
  - 상황: 멀티에서 방장이 30초 숨으면 방장 rAF 가 멈춰 room.tick 도 끊긴다. 게스트는 마지막 장면에서 멈춘 화면만 보고 안내가 없다. 게다가 이 게임은 화면 꺼짐 방지(LpWakeLock)를 어디서도 쓰지 않아, 약 90초 무터치 관전 중 폰 화면이 꺼져 hidden 처리되고 결과를 놓칠 수 있다. 방장이 레이스 중 새로고침하면 판이 폐기된다.
  - 근거: `public/games/glory-racing/index.html:5130-5135 (틱은 방장 루프에서만), 5236-5241 (방장 새로고침 시 판 폐기), 5040-5090 (게스트 루프에 방장 부재 처리 없음), LpWakeLock 호출 0건`
  - 수정: 오프로드 M2~M5·L7 패턴 일부 적용. 게스트 쪽에서 마지막 틱 후 2~3초가 지나면 '방장이 잠시 자리를 비웠어요' 배너를 띄우고, 방장·게스트 모두 레이스 시작 시 LpWakeLock.acquire 를 호출하며 종료 때 release 한다. 방장 새로고침은 시드·경과 시간 스냅샷으로 복원한다.
- [낮음] (stability) **init 의 localStorage 접근에 try 없음**
  - 상황: 저장소 접근이 막힌 환경(일부 인앱 브라우저·시크릿 모드)에서 init 의 luckyplz_lang 읽기가 던져 초기화가 중단될 수 있다.
  - 근거: `public/games/glory-racing/index.html:4954 (init), 비교: 1323-1324 는 try/catch`
  - 수정: try/catch 로 감싸고 기본 언어로 폴백한다.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/glory-racing/index.html — visibilitychange·pagehide·freeze·blur·beforeunload 리스너가 하나도 없다(grep 0건). 4791 의 document.hidden 은 성능 측정 판정에만 쓴다.`
  - L2 △ `public/games/glory-racing/index.html:4877 — hidden 이면 rAF 가 멈추고 dt 상한 0.1 이라 시뮬은 사실상 얼어붙는다. 하지만 게임 시계 보정도 없고 LpAutoPauseQ 도 등록하지 않았으며(grep 0건) 복귀 창도 없다. blur 때는 계속 달린다. 카운트다운은 setTimeout 연쇄(4883)다.`
  - L5 ✕ `public/games/glory-racing/index.html:790-806 — BGM 이 자체 WebAudio 합성(setInterval playBGMStep)인데 hidden·blur·pagehide 에서 멈추지 않는다. getCtx(536)는 'suspended' 일 때만 resume 하며 suspend 하는 코드는 없다. lpBgm 은 SKIP_GAMES 에 올라 있어(public/js/lpBgm.js:61-75) 공용 모듈도 대신 처리해 주지 않는다. car-racing 은 같은 문제를 6944 에서 고쳤는데 여기는 빠져 있다.`
  - L6 ✕ `public/games/glory-racing/index.html — 복귀 시 resize·방향 재시도 코드가 없다.`
  - L7 ✕ `public/games/glory-racing/index.html — LpWakeLock 호출이 없다(grep 0건). siteFooter 는 모듈을 싣지만 쓰지 않는다. 90초 안팎 무터치 관전 게임인데도 그렇다.`
  - M1 △ `public/games/glory-racing/index.html:5040-5090 — 게스트는 방장 틱만 보간해 그리므로 게스트가 숨어도 남의 판은 안 멈춘다. 방장이 숨으면 모든 게스트가 얼고 안내도 없다.`
  - M2 ✕ `public/games/glory-racing/index.html:5129-5165 — 자리비움 유예와 리타이어, 방장 넘김이 없다(관전형). lpRoomsCore 는 방 임대만 유지한다.`
  - M5 △ `public/games/glory-racing/index.html:5236-5241 — 방장이 레이스 중 새로고침하면 판을 폐기하고 설정 화면으로 복구하며 토스트를 띄운다(car-racing 과 같은 방식). 게스트 재접속은 공용 상태로 복원한다. 틱 버퍼는 5227 에서 12개로 제한한다.`
  - S3 △ `public/games/glory-racing/index.html:1324 saveLists 와 1323 getSavedLists 는 try/catch 다. 4954 init 의 localStorage.getItem('luckyplz_lang')은 try 없이 호출된다.`
  - S4 ✕ `public/games/glory-racing/index.html:4877 — gameLoop 의 updatePlayers·updateEffects·render 가 try 로 감싸여 있지 않다. 한 프레임 예외가 나면 animationId 재등록 전에 루프가 영구히 죽는다. car-racing 은 같은 위치를 try 로 감쌌다(5832).`

  </details>

### gummy

- 성격: 실시간 낙하 퍼즐(1인·CPU·온라인 1:1+관전, 각자 시뮬레이션) · 멀티: realtime v2 (seats 2~2, late nextRound, migr:false) — public/js/lpGames.js:122
- 요약: 온라인(v2)은 오프로드급으로 촘촘하다 — 숨김 즉시 알림·25초 유예·방장 시계 마감·스냅샷 복구·재전송까지 갖췄다. 반면 1인 쪽은 hidden 만 공용 LpAutoPause 에 맡기고 blur·오디오 interrupted 는 비어 있으며, 온라인은 '남의 판을 멈추지 않는다'(M1)가 아니라 '양쪽 일시정지' 설계라 알림 한 번에도 상대가 최소 1.2초 이상 멈춘다.

- [보통] (multiplayer) **온라인: 알림 내리기 같은 짧은 숨김에도 상대 판이 멈추고, 25초 넘으면 몰수패**
  - 상황: (다)(라)(마) 게스트가 알림창을 1~2초 내렸다 올려도 hidden → 방장 상태 pz.on 으로 양쪽이 멈추고 복귀 후에도 +1.2초 더 멈춘 뒤 재개된다. 통화 30초 뒤 돌아오면 방장이 dl(25초) 초과로 몰수패를 확정한다. 방장이 앱을 25초 넘게 벗어나도 똑같이 방장이 진다(오프로드는 방장 60초).
  - 근거: `public/games/gummy/index.html:3710-3713,3704-3708,3699,3749-3750`
  - 수정: 오프로드 M1/M2 패턴 적용 — 짧은 숨김(예: 3초 미만)은 로컬 localAway 만 기록하고 pz 를 발행하지 않으며 입력만 중립(낙하 일시정지/보호), 유예는 게스트 10초·방장 60초로 비대칭. 상대 판은 계속 진행.
- [보통] (solo-interrupt) **1인/CPU: 창이 보이는 채 포커스만 잃으면(데스크탑 창 전환·폰 통화 배너) 정지하지 않는다**
  - 상황: (가-배너)(나) 데스크탑에서 다른 창을 클릭하면 blur 만 발생해 입력만 해제되고 조각은 계속 떨어져 쌓이다 게임오버. 폰에서 통화 배너만 뜨는 경우도 hidden 이 없어 같은 결과.
  - 근거: `public/games/gummy/index.html:3356,3395-3398,3400-3405; public/js/lpAutoPause.js:150-154(blur 미청취)`
  - 수정: 오프로드 L1/L2 패턴 적용 — window blur 에서도 solo/cpu 판이면 setPaused(true)(자체 정지창), 또는 lpAutoPause.js 에 blur 옵션(opt-in)을 추가해 공용 해결. 복귀 시 계속하기 창.
- [보통] (audio) **iOS 전화 수신 뒤 AudioContext 'interrupted' 를 깨우지 않아 효과음이 영구 무음**
  - 상황: (가) iOS 에서 통화 후 복귀하면 ac.state 가 'interrupted' — A() 는 'suspended' 일 때만 resume 하므로 pointerdown unlock(875)이 돌아도 소리가 돌아오지 않는다. 또 숨김 때 suspend 도 안 해 통화 중 원격 K.O. 이벤트 등에서 소리가 샐 수 있다.
  - 근거: `public/games/gummy/index.html:870,874-875`
  - 수정: 오프로드 L5 패턴 적용 — hidden/blur/pagehide 에 master gain 0 + ac.suspend(), 복귀 시 state!=='running' && !=='closed' 이면 resume()(interrupted 포함); 보이고·음소거 아님·판 진행 중일 때만.
- [보통] (stability) **온라인 50ms 캐치업이 rAF 사슬을 중복 생성할 수 있다**
  - 상황: (라) 렌더가 120ms 이상 밀린(저사양·백그라운드 해제 직후) 상황마다 타이머가 loop() 를 직접 호출해 requestAnimationFrame 를 또 예약한다. 원래 rAF 가 살아 있으면 사슬이 2개 이상이 되어 렌더 부하가 배가 → 더 밀림 → 또 증가.
  - 근거: `public/games/gummy/index.html:3723,3056-3068`
  - 수정: loop 진입에 cancelAnimationFrame(raf) 후 재예약하거나, 캐치업 호출 직전 cancelAnimationFrame(raf) 를 넣어 사슬을 1개로 유지.
- [낮음] (stability) **한 프레임 예외가 1인 루프를 영구 정지시킨다**
  - 상황: tick/render 중 예외가 나면 raf=requestAnimationFrame 에 도달하지 못해 화면이 얼어붙는다(1인·CPU 는 kick 이 다시 불리는 이벤트 전까지 복구 불가).
  - 근거: `public/games/gummy/index.html:3056-3069`
  - 수정: loop 본문을 try/catch 로 감싸고 finally 에서 다음 rAF 를 예약, 연속 N회 실패 시에만 중단.
- [낮음] (multiplayer) **게스트 쪽에는 방장 일시정지 마감 감시자가 없다**
  - 상황: (마) 방장이 pz 를 걸고 앱이 죽으면(유예 25초) 마감 판정은 방장 타이머(v2Watch)에서만 돈다. migr:false 라 게스트는 lpRoomsCore 의 방장 소실 처리에 의존한다(공용 쪽 동작은 미확인).
  - 근거: `public/games/gummy/index.html:3545,3698-3703; public/js/lpGames.js:122`
  - 수정: 게스트도 room.clock() 기준으로 pz.dl 초과 시 로컬에 '상대 이탈' 안내·나가기 버튼을 노출(오프로드 M2 의 passRaceHost/리스 만료 안내 패턴).

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/gummy/index.html:3395 — visibilitychange 만 직접 처리, pagehide/freeze 는 공용 lpAutoPause.js:150-154 가 대신. blur(3356)는 입력만 비우고 정지하지 않는다`
  - L5 △ `public/games/gummy/index.html:862-875 — hidden 때 suspend 없음, 복귀 resume 은 state==='suspended' 만(870)이라 iOS 'interrupted' 는 못 깨운다. BGM 은 lpBgm.js:69 SKIP`
  - L6 △ `public/games/gummy/index.html:3781 — resize 리스너만, visible 복귀 때 별도 재배치/재시도 없음(회전은 resize 로 잡힘)`
  - M1 △ `public/games/gummy/index.html:3710-3713,3705,3749 — 온라인 숨김 = 내 판 정지 + 방장 상태 pz 로 양쪽 일시정지(상대 판도 멈춤). 오프로드처럼 자기 입력만 중립화하고 남의 판은 계속 가는 방식이 아니다`
  - M2 △ `public/games/gummy/index.html:3705,3699,3707 — 방장·게스트 동일 25초 유예(dl:clk+25000) 후 몰수패. 오프로드의 게스트 10초/방장 60초 비대칭 없음. 1:1 이라 '리타이어(관전)' 대신 승패 확정`
  - S2 △ `public/games/gummy/index.html:3723,3056-3068 — 50ms 캐치업이 raf=0 으로 지우고 loop() 재호출하지만 대기 중이던 rAF 는 취소하지 않아 루프 사슬이 중복될 수 있다`
  - S4 ✕ `public/games/gummy/index.html:3056-3069 — loop 본문 try/catch 없음(예외 시 다음 rAF 예약 전에 죽음). 온라인만 3723 이 되살린다`

  </details>

### quiz

- 성격: 실시간 진행형 퀴즈(방장 진행·DB 권위 서버 상태) + 1인 '혼자 풀기' 모드 · 멀티: db v1 (adapter qlive, late spectate) — public/js/lpGames.js:125
- 요약: 라이브 퀴즈는 서버가 단계 마감을 진행하므로 앱 전환·새로고침에 매우 강하다(재접속·답안 보관/재전송·방장 이탈 시 자동 진행). 그러나 1인 '혼자 풀기'는 벽시계 타이머에 일시정지가 전혀 없어 전화 한 통에 문제가 시간초과 오답이 되고 연속 보너스가 끊긴다. 오디오는 iOS interrupted 를 못 깨운다.

- [보통] (solo-interrupt) **혼자 풀기: 통화·앱 전환 중에도 문제 타이머가 흘러 시간초과 오답 + 연속 보너스 소멸**
  - 상황: (가)(다) 20초짜리 문제를 푸는 중 전화가 와 전체화면으로 hidden → rAF 가 멈춘 채 performance.now() 는 계속 흘러, 1~3분 뒤 복귀하면 첫 프레임에서 left=0 → soloReveal(null) 이 시간초과(⬜)로 확정되고 streak 이 0 으로 리셋된다. 알림 1~2초 내리기도 그만큼 시간이 깎인다. 공용 LpAutoPause 에도 등록돼 있지 않다.
  - 근거: `public/games/quiz/index.html:1286-1290,1294-1296,1230(SO 상태), 1245(soloStop)`
  - 수정: 오프로드 L2 패턴 적용 — 1인 모드에 soloClock(벽시계 − 자리 비운 시간) 도입. LpAutoPauseQ 에 {isActive:()=>SO.on&&SO.phase==='question', pause:()=>SO.pausedAt=performance.now(), resume:()=>{SO.t0+=performance.now()-SO.pausedAt; 타이머 재가동}} 등록. 인트로 setTimeout(1278)도 같은 시계로.
  - 검증(downgraded→medium): 결함은 사실이다. public/games/quiz/index.html:1286 에서 SO.t0=performance.now() 로 시작하고 1287 tick 이 벽시계 경과로 left 를 계산한다. 숨김 동안 rAF 가 멈춰도 시계는 흐르므로 복귀 첫 프레임에 left<=0 이 되어 1290 soloReveal(null) 이 실행된다. 그러면 1295 에서 streak 이 0 이 되고 ⬜ 시간초과로 기록된다. quiz/index.html 에는 LpAutoPause·LpAutoPauseQ 등록이 전혀 없다(Grep 0건). lpAutoPause.js 는 게임이 등록한 isActive 가 있을 때만 동작하므로 공용 모듈이 대신 처리하지도 않는다. 775·776행의 visibilitychange 는 BGM 버튼 동기화용이고 SO 타이머와 무관하다. 그래도 high 는 과하다. 영향은 한 문제의 점수·연속 보너스 손실뿐이다. 혼자 플레이라 순위·동기화·대전 결과가 깨지지 않고 저장 데이터도 망가지지 않는다. 다음 문제로 정상 진행된다. 알림 1~2초 내리기는 Android Chrome 에서 보통 visibilitychange 를 일으키지 않으므로 과장이다. 전체화면 통화·앱 전환일 때만 실제로 발생한다. 수정은 쉽다. LpAutoPause 에 SO.phase==='question' 일 때 isActive 를 등록하고 pause 때 경과를 저장해 resume 때 t0 를 보정하면 된다.
- [보통] (solo-interrupt) **혼자 풀기: blur 만 오는 상황(데스크탑 창 전환·통화 배너)에서도 시간이 흐른다**
  - 상황: (나) 다른 창을 클릭해도 화면이 보여 타이머가 계속 → 돌아오면 이미 오답. 폰에서 통화 배너만 뜨는 경우도 동일.
  - 근거: `public/games/quiz/index.html:1286-1290; public/js/lpAutoPause.js:150-154`
  - 수정: 오프로드 L1 패턴 적용 — blur/focus 도 정지·재개 트리거로(soloPausedAt). 위 finding 의 soloClock 에 blur 연결.
- [보통] (audio) **iOS 통화 뒤 방장 BGM·효과음이 무음으로 남는다(interrupted 미복구) + 숨김 중 효과음 가능**
  - 상황: (가) iOS 에서 방장이 통화 후 복귀하면 AudioContext 가 'interrupted' 인데 코드는 'suspended' 만 resume 한다. BGM 은 createMediaElementSource 로 같은 컨텍스트를 거치므로 track.play() 가 성공해도 소리가 안 난다. 또 SFX 에 hidden suspend 가 없어 100ms 인터벌(916)이 숨김 중에도 마지막 5초 tick 을 낼 수 있다.
  - 근거: `public/games/quiz/index.html:710,762,755,914-916,741`
  - 수정: 오프로드 L5 패턴 적용 — resume 조건을 state!=='running' && !=='closed' 로, hidden/blur 에 gain 0+suspend, tickTimer 의 SFX.tick 은 !document.hidden 일 때만.
- [낮음] (solo-interrupt) **혼자 풀기는 새로고침·강제 종료 시 진행이 사라진다**
  - 상황: (바) SO(점수·문제 목록·인덱스)가 메모리에만 있어 새로고침하면 처음부터. 문제 풀은 seen 에 이미 기록돼 같은 판 재현도 불가.
  - 근거: `public/games/quiz/index.html:1230,1243,1268`
  - 수정: 문제 인덱스·점수·streak 을 sessionStorage 스냅샷(10분 만료, try/catch)으로 저장하고 부팅 시 복원 — 오프로드 M5 mpSaveSnap 패턴.
- [낮음] (solo-interrupt) **방장 진행 화면에 화면 꺼짐 방지가 없다**
  - 상황: 방장이 문제·순위 화면을 띄워 두고 진행하는 동안(손 조작이 드문 reveal/board 대기) 폰이 자동 잠금되면 그동안 BGM 정지·재연결이 반복된다.
  - 근거: `public/games/quiz/index.html:(LpWakeLock 참조 0건); public/js/siteFooter.js:283-287(모듈은 로드됨)`
  - 수정: 방장 역할(S.role==='host') 이고 방이 진행 중일 때 LpWakeLock.acquire, 로비 종료/퇴장 시 release.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/quiz/index.html:775-776,844 — visibilitychange/pagehide 는 BGM·재연결용뿐. 1인 모드 정지 처리 없음, blur·freeze·beforeunload 미청취`
  - L2 ✕ `public/games/quiz/index.html:1286-1290 — 1인 문제 타이머가 performance.now() 벽시계, LpAutoPauseQ 등록 없음(grep 0건). 복귀 시 left=0 → soloReveal(null) 로 시간초과 처리`
  - L5 △ `public/games/quiz/index.html:741-746,775-776 — 방장 BGM 은 hidden/pagehide 에 정지. 그러나 SFX 는 suspend 없음(709-714), resume 은 'suspended' 만(710,762)이라 iOS 'interrupted' 미복구`
  - L7 ✕ `public/games/quiz/index.html — LpWakeLock 미사용. 방장 진행 화면·관전/발표 화면이 자동 잠금될 수 있다`
  - M4 △ `public/games/quiz/index.html:828,836-837 — 폴링(p_pid 포함)이 생존 신호 역할(1.4~5.6초, 숨김 시 6.5~8.5초). pagehide 직전 마지막 pulse·명시 이탈 신호는 없음`

  </details>

### dodge

- 성격: 1인 조작(시드 결정론 비행) + 동시 대결 SZX(2~8명 각자 시뮬·시드 공유, 협동 포함) + 로그인 1:1 PvP · 멀티: realtime v1 (adapter szx, seats 1~8, late nextRound) — public/js/lpGames.js:114
- 요약: 1인 비행은 오프로드 수준에 가깝다 — 공용 LpAutoPause 등록·일시정지 시간 보정·입력 일괄 해제·BGM 시퀀서 hold·iOS interrupted 복구까지 갖췄다. 반면 동시 대결(race/coop)은 숨김 즉시 그 순간 기록으로 종료(유예 없음), 1:1 PvP 는 숨김 대비가 전무하고, blur 정지와 카운트다운 구간이 비어 있다.

- [보통] (multiplayer) **동시 대결(race/coop): 숨김 즉시 비행 종료 — 알림 내리기 1~2초에도 판이 끝난다**
  - 상황: (다)(라) 대결 중 알림창을 잠깐 내리거나 앱을 전환하면 visibilitychange hidden 순간 triggerGameOver 가 불려 그 시점 기록으로 확정된다. 통화·카톡 확인 같은 흔한 경우 유예가 전혀 없다. 협동(coop)에서는 팀 기록(늦은 쪽 시각)까지 영향받는다. 이유는 기록이 벽시계(elapsedMs)라 숨긴 시간이 기록에 붙는 구멍 때문이지만 그 해결이 '즉시 종료'뿐이다.
  - 근거: `public/games/dodge/index.html:20376,20391,19790,24929`
  - 수정: 오프로드 M2/L2 패턴 적용 — hidden 시각(awayAt)만 기록하고 유예(예: 3~5초) 안에 돌아오면 이어서 진행하되 기록은 '논리 시계'(dt 누적, 숨긴 시간 제외)로 계산해 부정 방지; 유예를 넘기면 그때 종료(리타이어). 알림 한 번에 판이 끝나지 않게.
  - 검증(downgraded→medium): 동작은 사실이지만 의도된 설계이고 결함이라기보다 트레이드오프다. public/games/dodge/index.html:20376 은 hidden && running && _szRacing() 이면 즉시 triggerGameOver() 를 부른다. 20374~20375 주석에 이유가 적혀 있다. 숨긴 동안 rAF 는 멈추는데 기록은 벽시계(elapsedMs)라 숨긴 시간이 기록에 붙는 구멍이 있어서다. 20387~20391 에서 동시 대결은 LpAutoPause 대상에서 명시적으로 제외했다. 남의 판·동기화를 멈출 수 없기 때문이다. 일시정지를 쓰면 상대 기록과의 공정성이 깨지므로 즉시 종료는 합리적인 선택이다. 다만 유예가 전혀 없는 점은 실제 약점이다. 짧은 숨김(예: 3~5초 이내)은 종료하지 않고 복귀 시 숨긴 시간을 기록에서 빼는 보정 방식도 가능하다. 영향 범위도 한정된다. 경쟁 모드(race/coop)에만 해당하고 싱글은 정상 일시정지된다. 알림 내리기는 Android Chrome 에서 대개 visibilitychange 를 발생시키지 않으므로 '1~2초' 시나리오는 과장이다. 전체 앱 전환·통화·잠금 화면일 때 발생한다. 협동에서 한 명의 이탈이 팀 기록에 영향을 주는 부분은 확인하지 못했고 추정이다. 따라서 medium 으로 낮춘다.
- [보통] (multiplayer) **1:1 PvP: 숨김 대비가 전혀 없다(정지·종료·유예 모두 제외)**
  - 상황: (라)(마) 로그인 1:1 PvP 에서 앱 전환 시 pause 는 '동기 깨짐 방지'로 차단돼 있고(9057) LpAutoPause 대상에서도 빠져(20391) 아무 처리가 없다. rAF 는 멈추는데 elapsedMs 는 벽시계로 흘러 복귀 즉시 스폰이 몰아치고 존이 건너뛰어 상대와 시뮬이 어긋날 수 있다. 상대는 한쪽 화면 정지를 알 방법이 없다(상대측 처리는 미확인).
  - 근거: `public/games/dodge/index.html:20377,20391,9057-9064,19790,20145-20157`
  - 수정: 오프로드 M1/M3 패턴 적용 — 자기 자리비움 타임스탬프 기록 + 입력 중립, 복귀 시 논리 시계로 스폰 기준을 밀어 몰아치기 방지, 상대에게 away pulse 방송 후 유예 만료 시 리타이어. 방송 구조는 szx 가 아니라 PvP 채널 기준으로.
- [보통] (solo-interrupt) **blur 만 발생하는 상황(데스크탑 창 전환·폰 통화 배너)에서 비행이 계속된다**
  - 상황: (가-배너)(나) 다른 창을 클릭하거나 통화 배너만 뜨면 hidden 이 없어 정지하지 않는다. 입력은 해제되므로(9111) 기체가 무조작으로 날다 운석에 맞는다. 공용 LpAutoPause 도 blur 를 듣지 않는다.
  - 근거: `public/games/dodge/index.html:9111,20373-20384; public/js/lpAutoPause.js:150-154`
  - 수정: 오프로드 L1 패턴 적용 — 싱글 비행에서 blur 시 pause(LpAutoPauseQ.pause 재사용) 후 복귀 시 계속하기 창. 대결 모드는 blur 로 종료하지 말고 입력 중립만.
- [보통] (solo-interrupt) **카운트다운(3·2·1) 중 숨기면 정지되지 않고 복귀하자마자 판이 시작된다**
  - 상황: (가)(다) 시작 직후 카운트다운 중(running=false)에 전화가 오면 isActive 가 false 라 onHide 가 아무것도 안 하고, setTimeout 기반 카운트다운이 계속 진행돼(앱이 얼었다 깨면 곧바로 만료) 복귀 즉시 발사 음성·BGM 과 함께 판이 시작된다. 오프로드는 시작 시각도 정지 시계(soloClock)를 쓴다.
  - 근거: `public/games/dodge/index.html:17941-17948,3026-3074,20391`
  - 수정: 오프로드 L2 패턴 적용 — isActive 에 _introRunning 포함(싱글/비대결만), pause 시 카운트다운 타이머를 멈추고 resume 에서 남은 시간으로 재개(또는 복귀 시 처음부터 다시 카운트).
- [낮음] (stability) **gameLoop 예외가 비행 루프를 영구 정지시킬 수 있다**
  - 상황: gameLoop 본문(약 400줄)에 try/catch 가 없어 중간 예외 시 마지막 szRAF(gameLoop) 에 도달하지 못해 화면이 얼어붙고, 대결 중이면 이후 기록 방송(1초 인터벌)만 남는다.
  - 근거: `public/games/dodge/index.html:19766-20164,3813`
  - 수정: gameLoop 를 try/finally 로 감싸 finally 에서 다음 프레임을 예약, 연속 실패 시에만 중단하고 triggerGameOver 로 정리.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/dodge/index.html:20373-20384,9111-9115 — visibilitychange + 공용 lpAutoPause.js 의 pagehide. blur 는 입력 해제(9111)만 하고 정지하지 않는다. freeze·beforeunload 미청취`
  - L6 △ `public/games/dodge/index.html:23244,19775 — 비행 중 해상도 변경은 fitPending 으로 미뤘다 정지 중 applyFit. visible 복귀 시점의 별도 재시도는 없음`
  - M1 △ `public/games/dodge/index.html:24671-24673,24928,20376 — 대결(race/coop)은 각자 같은 시드로 독립 시뮬이라 남의 판은 안 멈춘다(좋음). 그러나 자기 자리비움은 입력 중립이 아니라 즉시 종료. 1:1 PvP 는 동기화형이라 별개(아래)`
  - M2 ✕ `public/games/dodge/index.html:20376,20391 — 대결 중 hidden 이면 유예 없이 triggerGameOver. 로비는 12초 무소식 시 멤버 제거(24626), 결과 화면은 15초(24978)`
  - M3 △ `public/games/dodge/index.html:24663-24667,24613 — 복귀 시 소켓 재연결·track(true) 로 재등록. 단 이미 끝난 판은 복귀 불가`
  - M5 △ `public/games/dodge/index.html:24629,25156-25160 — szx_race 세션(3시간)으로 새로고침 시 방에 자동 재합류. 비행 중 스냅샷·복구는 없어 진행 판은 소실`
  - M6 △ `public/games/dodge/index.html:24929,24920-24936 — 시드·출발 신호 공유, 기록은 각자 elapsedMs(벽시계 19790). 공통 시계 기준 마감 개념은 없음(각자 종료 후 집계)`
  - S4 △ `public/games/dodge/index.html:19766-20164 — gameLoop 전체가 try/catch 없음(내부 SZ3 호출만 개별 try). szRAF 가 SZMP8.raf 로 위임될 수 있으나(3813) 예외 복구 여부는 미확인`

  </details>

### tetris

- 성격: 1인 실시간 조작형(마라톤·스프린트). 멀티는 같은 시드 레이스(각자 자기 판, 남의 판에 간섭 없음) · 멀티: lpGames: race v2 (seats 2-8, late nextRound, mode 옵션 sprint40/score120)
- 요약: 1인은 lpAutoPause 로 전화·앱 전환 때 멈추고 계속하기/그만하기 창까지 뜨며 dt·캐치업 상한·입력 해제도 갖췄다. 그러나 스프린트 시간이 일시정지를 빼지 않아 기록이 부풀고, blur 는 못 잡으며, iOS interrupted 오디오 복구가 없다. 멀티는 공용 lpRoomsRace 가 화면 이탈 즉시 판을 끝내 오프로드의 10초·60초 유예가 없다.

- [보통] (multiplayer) **멀티 레이스 중 알림 내리기·1~2초 화면 이탈에도 내 판이 즉시 종료**
  - 상황: 멀티 게스트(방장도 동일)로 점수 2분 레이스나 스프린트 중 알림 바를 내리거나 앱을 잠깐 전환하면, 그 순간 점수로 판이 확정 종료된다. 30초 뒤 돌아오면 결과 화면만 있고 이어 할 수 없다. 전화 수신도 마찬가지. 일시정지 창도 뜨지 않는다(isActive 가 false 가 됨).
  - 근거: `public/js/lpRoomsRace.js:450 onVis(캡처 단계), 540-541; public/games/tetris/index.html:5481-5484 RACE.stop → gameOver(); 5176 isActive 는 gameOverFlag 후 false`
  - 수정: 오프로드 M2 패턴 적용: lpRoomsRace 의 onVis 를 즉시 종료 대신 '자리비움 시각 기록 + 입력 중립' 으로 바꾸고, 게스트 10초·방장 60초 유예가 지나서야 endRun('bg'). 복귀 시 유예 안이면 계속. 레이스는 방 시계로 계속 흐르므로 정지가 아니라 유예가 맞다(공용 모듈 한 곳 수정으로 6게임 일괄 해결)
  - 검증(downgraded→medium): 사실이다. public/js/lpRoomsRace.js:450 onVis 가 hidden 이면 유예 없이 endRun('bg') 를 호출하고(캡처 단계 540행), tetris/index.html:5481-5486 stop() 이 gameOver() 를 부른다. 다만 의도된 설계다. lpRoomsRace.js:51 주석이 '백그라운드 = 그 순간 기록으로 종료'라 명시하고, 레이스 시계가 방장 벽시계(t0+dur, 403행)라 일시정지가 공정하지 않다. 영향 범위는 멀티 레이스뿐이고 솔로는 lpAutoPause 로 정상 정지한다(tetris 5175-5193). 알림 바를 내리는 것만으로는 안드로이드 Chrome 에서 보통 visibilitychange 가 발생하지 않아 실제 트리거는 전화 수신·앱 전환·화면 잠금이다. 짧은 유예 없이 1초 이탈도 즉시 확정되는 점은 약점이므로 심각은 과장이고 medium 이다.
- [보통] (solo-interrupt) **스프린트 40줄 기록에 자리 비운 시간·일시정지 시간이 그대로 들어감**
  - 상황: 스프린트 중 전화가 와서 3분 뒤 '계속하기' 를 누르면 판은 정상 재개되지만 startedAt 기준 경과가 3분 늘어 있다. 스프린트 클리어 시간·개인 최고·온라인 랭킹 제출 값이 모두 부풀려진다. 수동 일시정지도 같다.
  - 근거: `public/games/tetris/index.html:4436 startedAt=performance.now(); 4289 표시; 4517·4679 duration=endedAt-startedAt. 일시정지 시각 보정 없음(5179-5191 pause/resume 가 startedAt 을 건드리지 않음)`
  - 수정: 오프로드 L2 패턴 적용: pause 때 pausedAt 기록, resume 때 startedAt += (now-pausedAt) 또는 soloPausedMs 누적으로 게임 시계에서 뺀다. 수동 일시정지 버튼(4896)과 lpAutoPause pause/resume 두 곳 모두. 멀티 레이스에서는 방 시계 기준이라 건드리지 않는다
  - 검증(downgraded→medium): 사실이다. startedAt 은 4436행에서만 대입된다. pausedAt·pausedTotal 같은 보정 변수는 없고 startedAt+= 도 없다. lpAutoPause resume(5185-5192)과 수동 pause(5196~) 모두 startedAt 을 건드리지 않는다. 그 결과 4289행 표시, 4517·4679행 duration, localStorage tetris-sprint-pb(4685-4693)에 일시정지 시간이 포함된다. 다만 기록이 부풀어 나빠지는 방향이라 부정 이득(치팅)은 없고, 사용자 불이익과 PB 오염에 그친다. 솔로 스프린트 한정이라 high 는 아니고 medium 이다.
- [보통] (solo-interrupt) **데스크탑에서 다른 창을 클릭해도 게임이 계속 진행(blur 미처리)**
  - 상황: PC 에서 마라톤 중 브라우저 밖 창을 클릭하면 화면은 보이므로 hidden 이 아니라 lpAutoPause 가 안 뜬다. 중력이 계속 떨어져 돌아오면 판이 쌓여 있거나 끝나 있다. blur 핸들러는 입력 해제만 한다.
  - 근거: `public/games/tetris/index.html:4921-4927 blur 핸들러에 정지 없음; public/js/lpAutoPause.js:150-153 blur 미청취`
  - 수정: 오프로드 L1·L2 패턴 적용: 1인일 때 blur 도 onHide 와 동일하게 pause 호출(복귀 focus 때 계속하기 창). lpAutoPause.js 에 blur/focus 를 옵션(예: pauseOnBlur)으로 넣어 3게임 모두 해결. 멀티 중에는 isActive false 로 제외
- [보통] (audio) **iOS 전화 후 효과음 AudioContext 'interrupted' 상태에서 소리 복구 안 됨**
  - 상황: iPhone 에서 통화를 받고 돌아오면 AudioContext 가 interrupted 가 될 수 있는데 getCtx 는 'suspended' 만 resume 한다. 복귀 후 효과음이 안 나다가 새로고침해야 돌아온다. 또 hidden/blur 때 효과음 컨텍스트를 suspend 하지 않아 통화 중 잔여음 위험이 있다.
  - 근거: `public/games/tetris/index.html:1389 if(actx.state === 'suspended'); 숨김 때 suspend 없음(5159-5169)`
  - 수정: 오프로드 L5 패턴 적용: hidden/pagehide/freeze 때 master gain 0 + ctx.suspend(), 복귀 때 state !== 'running' 이면 resume(resumeIfActive). getCtx 의 'suspended' 검사를 !== 'running' 으로
- [보통] (multiplayer) **멀티 중 새로고침·강제 종료 후 진행 중이던 판을 이어 못 함**
  - 상황: 멀티 레이스 중 새로고침하면 방에는 재입장하지만 그 판은 마지막 점수로 닫히고 이어 하지 못한다. 앱을 강제 종료했다 돌아와도 같다.
  - 근거: `public/js/lpRoomsRace.js:356-359 endRun('leave', true)`
  - 수정: 오프로드 M5 패턴 적용: 시드·진행 시각(방 시계)은 sessionStorage 에 있으니, 보드 상태 스냅샷(보드·조각 큐·점수)을 pagehide 때 저장해 복원하는 hook 을 게임별 RACE 에 추가. 현실적으로는 M2 유예가 우선이고 이건 후순위
- [낮음] (stability) **메인 루프가 한 번 예외나면 영구 정지**
  - 상황: update·render 중 예외 발생 시 끝줄의 requestAnimationFrame 에 도달하지 못해 화면이 얼어붙고 복구 수단이 없다.
  - 근거: `public/games/tetris/index.html:4341`
  - 수정: 오프로드 S4 패턴: 루프 본문을 try/catch 로 감싸거나 requestAnimationFrame 을 함수 첫 줄에서 먼저 예약

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/tetris/index.html:5159,5176 — visibilitychange 와 pagehide 는 공용 lpAutoPause.js:150-153 가 듣는다. window blur 는 입력 해제만 하고(4921) 멈추지 않는다. freeze·beforeunload 는 아무도 안 듣는다`
  - L2 △ `public/games/tetris/index.html:5175-5192 — 숨김 때 paused=true 로 중력·DAS·잠금 지연이 선다(4291 !paused, lastDrop 복귀 재설정 5170). 그러나 스프린트 시계 startedAt(4436)은 일시정지 시간을 빼지 않아 4289·4517·4679 가 자리 비운 시간을 기록에 넣는다. blur 로는 정지하지 않는다`
  - L5 △ `public/games/tetris/index.html:5174-5191 일시정지 시 TetrisBGM.pause/resume 으로 BGM 은 멈춘다. 효과음 AudioContext 는 hidden 에 suspend 하지 않고(1389 에서 'suspended' 만 resume) iOS 'interrupted' 는 검사하지 않는다. blur 에서는 BGM 이 계속 나온다(blur 때 멈추는 코드 없음)`
  - M2 ✕ `public/js/lpRoomsRace.js:450 onVis — 경기 중 hidden 이 오면 유예 없이 endRun('bg') → tetris/index.html:5481 stop() → gameOver(). 오프로드의 게스트 10초·방장 60초 유예에 해당하는 것이 없다`
  - M5 ✕ `public/js/lpRoomsRace.js:356-359 — 새로고침 후에는 이어 하지 않고 endRun('leave',true) 로 마지막 점수로 닫는다. 방 재입장은 lpRoomsCore 가 하지만 진행 중이던 판 복원은 없다`
  - S4 △ `public/games/tetris/index.html:4341 — 메인 loop 의 requestAnimationFrame 이 함수 끝에 있어, 앞쪽 update·render 에서 예외가 나면 루프가 영구 정지`

  </details>

### brick

- 성격: 1인 실시간 조작형(패들·공 물리, 스테이지제). 멀티는 같은 시드 레이스(3분 점수) · 멀티: lpGames: race v2 (seats 2-8, late nextRound)
- 요약: 1인 전화·앱 전환 대응은 비교적 탄탄하다(lpAutoPause + dt 100ms·물리 4스텝 상한 + 정지 중 누적 리셋 + 키 해제 + 시간 점수 없음). 약점은 blur 미처리, iOS interrupted 오디오, 그리고 멀티에서 숨김 즉시 판 종료라는 공용 정책이다.

- [보통] (multiplayer) **멀티 레이스 중 알림·잠깐의 앱 전환에도 3분 판이 즉시 종료**
  - 상황: 멀티로 벽돌깨기 중 알림창을 내리거나 전화가 오면 그 순간 점수로 판이 닫힌다. 복귀하면 이미 gameOver 화면이고 일시정지 창도 없다.
  - 근거: `public/js/lpRoomsRace.js:450; public/games/brick/index.html:3896-3902 stop() → onGameOver(); 3652 isActive 는 S.running&&!S.paused 이나 stop 이 phase='over' 로 바꿔 창이 안 뜸`
  - 수정: 오프로드 M2 패턴 적용(공용 lpRoomsRace onVis 를 게스트 10초·방장 60초 유예 + 그동안 패들 정지로 교체). 한 번 고치면 레이스 6게임 공통 반영
  - 검증(downgraded→medium): 사실이다. 공용 onVis(lpRoomsRace.js:450)가 endRun('bg') 를 부르고, brick/index.html:3896-3902 stop() 이 S.phase='over' 로 onGameOver() 를 호출한다. 첫 항목과 같은 벽시계 레이스 설계에서 비롯된 의도된 동작이고(lpRoomsRace.js:51), 솔로는 별도 경로로 정지한다. 멀티 한정에 알림 바만으로는 보통 hidden 이 되지 않으므로 medium 이다.
- [보통] (solo-interrupt) **데스크탑 다른 창 클릭(blur) 시 공이 계속 움직여 목숨을 잃음**
  - 상황: PC 에서 플레이 중 다른 창을 클릭하면 화면이 보여 hidden 이 아니므로 자동 일시정지가 없다. 패들은 가만히 있고 공이 떨어져 목숨이 깎인다. blur 는 키 해제만 한다.
  - 근거: `public/games/brick/index.html:1862 window.addEventListener('blur', clearMoveKeys); lpAutoPause.js:150-153 blur 미청취`
  - 수정: 오프로드 L1·L2: 1인일 때 blur 에서도 pause(복귀 focus 때 계속하기). lpAutoPause 에 blur 옵션 추가가 3게임 공통 해법
- [보통] (audio) **iOS 전화 후 효과음 컨텍스트 interrupted 복구 안 됨**
  - 상황: iPhone 통화 후 복귀하면 효과음이 안 나올 수 있다. resumeAudio 는 'suspended' 일 때만 resume 한다.
  - 근거: `public/games/brick/index.html:877 a.actx.state === 'suspended'`
  - 수정: 오프로드 L5 패턴: state !== 'running' 이면 resume. hidden/pagehide 때 master gain 0 + suspend, 복귀 시 보이고 경기 중일 때만 resume
- [보통] (multiplayer) **멀티 중 새로고침·강제 종료 시 판 복원 불가**
  - 상황: 레이스 중 새로고침하면 방에는 돌아오지만 그 판은 마지막 점수로 확정되고 이어 못 한다.
  - 근거: `public/js/lpRoomsRace.js:356-359`
  - 수정: 오프로드 M5 패턴(스냅샷 저장·복원)을 RACE hook 에 추가. M2 유예가 선행 과제
- [낮음] (stability) **메인 루프 예외 시 영구 정지**
  - 상황: update/render 예외가 나면 끝줄의 requestAnimationFrame 에 도달 못 해 화면이 멈춘다.
  - 근거: `public/games/brick/index.html:3746`
  - 수정: 오프로드 S4: 루프 본문 try/catch 또는 rAF 를 첫 줄에서 예약

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/brick/index.html:3651 LpAutoPauseQ 등록 → lpAutoPause.js:150-153 이 visibilitychange·pagehide 처리. blur 는 키만 해제(1862). freeze·beforeunload 없음`
  - L5 △ `public/games/brick/index.html:3661 일시정지 시 Music.stop(), 복귀 resume 시 Music.start(). 효과음 AudioContext 는 'suspended' 만 resume(877) — iOS 'interrupted' 미처리, hidden 때 suspend 없음. blur 시 음악 유지`
  - M2 ✕ `public/js/lpRoomsRace.js:450 onVis → endRun('bg') → brick/index.html:3896-3902 stop() 으로 즉시 gameOver. 유예 없음`
  - M5 ✕ `public/js/lpRoomsRace.js:356-359 새로고침 시 endRun('leave',true) 로 닫음. 스테이지·공·벽돌 상태 복원 없음`
  - S4 △ `public/games/brick/index.html:3746 requestAnimationFrame(loop) 가 함수 끝 — update/render 예외 시 루프 영구 정지`

  </details>

### burger

- 성격: 1인 실시간 탭형(주문 재료 쌓기, 캔버스 탭). 멀티는 같은 시드 주문서 레이스(3분 점수) · 멀티: lpGames: race v2 (seats 2-8, late nextRound)
- 요약: 1인은 lpAutoPause + dt 기반 시계 + 정지 중 lastTick 갱신으로 전화·앱 전환에 안전하다(입력이 탭이라 눌림 잔존 문제도 없음). 부족한 점은 blur 미처리, lpAudio 의 iOS interrupted·BGM 이 정지 창 위로 재생되는 점, 멀티에서 숨김 즉시 종료라는 공용 정책이다.

- [보통] (multiplayer) **멀티 레이스 중 알림·잠깐의 앱 전환에도 판 즉시 종료**
  - 상황: 멀티로 버거 셰프 중 알림창을 내리면 그 순간 점수로 판이 끝난다. 3분 중 10초만 지났어도 최종 기록이 된다. 복귀하면 결과 화면이고 이어 할 수 없다.
  - 근거: `public/js/lpRoomsRace.js:450; public/games/burger/index.html:3792 stop(){ if(running){ paused=false; gameOver(); } }`
  - 수정: 오프로드 M2 패턴(공용 lpRoomsRace 에 게스트 10초·방장 60초 유예). 주문 시계는 dt 기반이라 유예 동안 이 판은 멈춰 있게 두고 방 시계 마감만 지키면 된다
  - 검증(downgraded→medium): 사실이다. burger/index.html:3790 stop(){ if(running){ paused=false; gameOver(); } } 이고 호출은 lpRoomsRace.js:450 onVis 의 endRun('bg')→SPEC.stop 이다(414행). 10초 시점의 기록이 최종이 되는 것도 맞다. 다만 레이스 공용 커널의 의도된 설계(벽시계 동시 출발·정지 불가, lpRoomsRace.js:51)이고 솔로는 lpAutoPause 가 처리한다. 영향은 멀티 레이스 중 전화·앱 전환에 한정되므로 medium 이다.
- [보통] (solo-interrupt) **PC 에서 다른 창 클릭(blur) 시 주문 타이머가 계속 흘러 손님이 떠남**
  - 상황: 창을 클릭해 밖으로 나가도 화면이 보이면 hidden 이 아니라 자동 일시정지가 안 걸린다. 주문 제한이 계속 줄어든다. blur 리스너가 아예 없다.
  - 근거: `public/games/burger/index.html — window blur 리스너 없음(visibilitychange 3615 만); lpAutoPause.js:150-153`
  - 수정: 오프로드 L1·L2: 1인일 때 blur → pause, focus → 계속하기 창. lpAutoPause 공용 blur 옵션으로 3게임 일괄
- [보통] (audio) **iOS 전화 후 효과음 interrupted 미복구, 복귀 시 BGM 이 일시정지 창 위로 재생**
  - 상황: iPhone 통화 후 lpAudio 는 'suspended' 만 resume 해 효과음이 안 나올 수 있다. 또 lpBgm 은 visible 때 무조건 play 하므로 일시정지 창('계속하기') 이 떠 있는 동안에도 음악이 나온다.
  - 근거: `public/js/lpAudio.js:50,56; public/js/lpBgm.js:283-293; burger/index.html:3621-3626 pause()가 BGM 을 건드리지 않음`
  - 수정: 오프로드 L5 패턴: lpAudio 에서 state !== 'running' 이면 resume. lpBgm 복귀 재생을 '게임 일시정지 아님' 일 때만(예: LpAutoPause.isShowing()·게임 paused 확인), 게임 pause()/resume() 에서 LpBgm 도 정지/재개
- [보통] (multiplayer) **멀티 중 새로고침·강제 종료 시 진행 중이던 판 복원 불가**
  - 상황: 레이스 중 새로고침하면 방에는 재입장하지만 판은 마지막 점수로 닫힌다.
  - 근거: `public/js/lpRoomsRace.js:356-359`
  - 수정: 오프로드 M5(스냅샷 저장·복원). M2 유예 이후 과제
- [낮음] (solo-interrupt) **결과의 플레이 시간이 일시정지 시간을 포함**
  - 상황: 일시정지·자리비움 후 끝나면 duration 에 정지 시간이 들어간다. 점수에는 영향 없고 표시·통계용이다.
  - 근거: `public/games/burger/index.html:1184 startedAt, 1193 duration=performance.now()-startedAt`
  - 수정: 오프로드 L2: 정지 시간을 누적해 startedAt 을 밀어 준다
- [낮음] (stability) **메인 루프 예외 시 영구 정지**
  - 상황: update 예외가 나면 끝줄의 requestAnimationFrame 에 도달 못 해 화면이 멈춘다.
  - 근거: `public/games/burger/index.html:3645`
  - 수정: 오프로드 S4: try/catch 또는 rAF 선예약

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/burger/index.html:3615-3626 LpAutoPauseQ 등록 → lpAutoPause.js 가 visibilitychange·pagehide 처리. window blur·freeze·beforeunload 리스너 없음`
  - L5 △ `public/games/burger/index.html:373 lpAudio.js 사용 — 'suspended' 만 resume(lpAudio.js:50,56), visibility 처리 없음, iOS interrupted 미처리. BGM 은 lpBgm.js:283-293 이 hidden 에 pause 하나 복귀 때 일시정지 창 여부와 무관하게 무조건 play`
  - M2 ✕ `lpRoomsRace.js:450 onVis → endRun('bg') → burger/index.html:3792 stop() → gameOver(). 유예 없음`
  - M5 ✕ `lpRoomsRace.js:356-359 새로고침 시 마지막 점수로 닫음. 주문·재료 상태 복원 없음`
  - S4 △ `public/games/burger/index.html:3645 requestAnimationFrame(loop) 가 함수 끝 — update 예외 시 루프 영구 정지`

  </details>

### starship-lander

- 성격: 1인 조작형 실시간(5단계 착륙) + 레이스형 멀티 오버레이 · 멀티: race v2 (lpGames.js:116, seats 2-8, late nextRound)
- 요약: 1인 플레이는 lpAutoPause(hidden/pagehide) + dt 상한 50ms + 스텝 상한 + 버튼 입력 해제로 전화·앱 전환에 대체로 안전하다. 그러나 blur 정지·캔버스 터치 리셋·iOS interrupted 복구·오디오 suspend 가 없고, 멀티는 공용 lpRoomsRace 가 hidden 즉시 판을 종료해 오프로드식 유예가 전혀 없다(가장 큰 손실).

- [보통] (multiplayer) **레이스 중 앱 전환·알림 한 번에 내 판이 즉시 종료(유예 없음)**
  - 상황: 멀티 게스트(또는 방장)가 2단계 비행 중 카톡 알림을 눌러 앱을 전환했다가 5초 뒤 복귀. visibilitychange hidden 캡처 핸들러가 곧바로 endRun('bg') 로 그 순간 총점을 확정하고 RACE.stop 이 판을 접어서, 돌아와도 이어 하지 못하고 낮은 점수로 순위가 굳는다. 알림창 내렸다 올리기(1~2초 hidden)도 동일.
  - 근거: `public/js/lpRoomsRace.js:450,540 / public/games/starship-lander/index.html:2538-2549`
  - 수정: 오프로드 M2 자리비움 유예 패턴 적용: hidden 시 localAway 시각만 기록하고 판(비행)은 lpAutoPause 식으로 정지·입력 중립, 게스트 10초/방장 60초 초과 시에만 endRun('bg'). 복귀 시 M3 처럼 활동 시각 갱신. (공용 lpRoomsRace 수정이라 6개 게임에 한 번에 적용됨)
  - 검증(downgraded→medium): 사실 확인: public/js/lpRoomsRace.js:450 의 onVis 가 hidden 즉시 endRun('bg') 를 호출하고(:540 캡처 단계 등록), :414 에서 SPEC.stop 이 호출되어 starship-lander/index.html:2541-2547 stop() 이 S.running=false 로 판을 접는다. 유예나 복귀 재개 경로는 없다. 다만 :51 설계 주석에 '백그라운드 = 그 순간 기록으로 종료'가 명시된 의도된 정책이다. 레이스는 방장이 정한 벽시계 t0+dur(:403)로 모두 같이 끝나고 같은 시드·같은 시간 공정성이 핵심이라, 숨김 중 시간이 흐르는 상황에서 일시정지 후 이어하기는 공정성을 깨는 선택이다. 솔로 플레이는 별도로 lpAutoPause 가 처리하므로 영향 범위는 멀티 레이스 판 한정이다. 점수는 그 순간 총점으로 확정돼 완전히 0이 되지는 않고(:416-421, metric=score), 한 판 더(toLobby)로 재도전할 수 있다. 1~2초 알림 전환에도 판이 끝나는 점은 실제 불편이라 심각(high)까지는 아니고 medium 이 적절하다.
- [보통] (solo-interrupt) **데스크탑 창 전환·배너형 전화(blur 만 발생)에는 정지가 안 걸려 추락**
  - 상황: PC 에서 다른 창을 클릭하면 blur 만 오고 화면은 보여서 hidden 이 안 옴. 입력만 해제되고(977) 루프는 계속 돌아 추력 없는 우주선이 그대로 추락·연료 낭비. 폰에서도 상단 배너 전화는 hidden 없이 blur 뿐인 기기가 있음.
  - 근거: `public/games/starship-lander/index.html:977,1978-1983 / public/js/lpAutoPause.js:150-152(blur 미청취)`
  - 수정: 오프로드 L1/L2 패턴 적용: LpAutoPause 에 window blur 를 (조작형 게임 한정 옵션으로) 추가하거나 starship 이 blur 때 isActive 면 togglePause(true). 복귀는 기존 '계속하기' 창 재사용
- [보통] (solo-interrupt) **자리 비움 후 캔버스/버튼 터치 추력이 눌린 채 남을 수 있음**
  - 상황: 추력 버튼·화면 누른 채 전화가 와서 손가락을 뗀 뒤 복귀. pause/blur 가 S.thrust 만 false 로 두고 canvasThrust·bindBtn 의 ids Set 은 그대로라, pointercancel 이 안 온 환경에서는 계속하기 직후 엔진이 저절로 켜지거나(canvas) 다음 터치에서 버튼이 안 떼어진 상태(stale id)가 된다.
  - 근거: `public/games/starship-lander/index.html:930-937,945-950,977,1981`
  - 수정: 오프로드 L4 resetControls 패턴 적용: hidden/blur/pause 에서 ids.clear()+S.canvasThrust=false+버튼 pressed 클래스까지 한 함수로 리셋
- [보통] (audio) **전화 수신 후 iOS 오디오 컨텍스트 'interrupted' 에서 복구 안 됨**
  - 상황: iOS 에서 통화·시리 후 AudioContext 가 'interrupted' 로 바뀌면 unlock() 이 'suspended' 일 때만 resume 하므로 이후 엔진음·효과음이 새로고침 전까지 안 나온다. 반대로 통화 중 ctx 는 suspend 하지 않아 BGM 외 합성음 차단은 일시정지 덕에만 유지.
  - 근거: `public/games/starship-lander/index.html:1038 / public/js/lpAudio.js:50,56`
  - 수정: 오프로드 L5 패턴 적용: resume 조건을 state!=='running' 으로, hidden/blur/pagehide 에 master gain 0 + ac.suspend(), 복귀 시 보이고·비음소거·비행 중일 때만 resume
- [낮음] (stability) **프레임 예외 한 번에 게임 루프 영구 정지**
  - 상황: render/step 중 예외가 한 번 나면 맨 끝 requestAnimationFrame(loop) 에 도달하지 못해 화면이 얼어붙고 새로고침 외 복구 불가.
  - 근거: `public/games/starship-lander/index.html:2490-2517`
  - 수정: requestAnimationFrame(loop) 을 try/finally 로 먼저 예약하거나 본문을 try/catch 로 감싸 한 프레임 건너뛰기
- [낮음] (audio) **일시정지 창이 떠 있는데 복귀하면 BGM 이 무조건 다시 재생**
  - 상황: 전화 후 복귀하면 '계속하기/그만하기' 창이 떴는데도 lpBgm 이 visible 에서 바로 play 해 창 뒤에서 음악이 흐른다.
  - 근거: `public/js/lpBgm.js:283 / public/js/lpAutoPause.js:131-136`
  - 수정: 오프로드 BGM 재개 조건 패턴: lpBgm 재생 재개를 LpAutoPause.isShowing()/게임 pause 상태와 연동
- [낮음] (solo-interrupt) **1인 진행 중 새로고침·강제종료 시 단계 진행 소실**
  - 상황: 3단계까지 간 판에서 앱을 강제 종료하면 총점·단계가 사라지고 인트로부터 다시(최고점만 저장).
  - 근거: `public/games/starship-lander/index.html:599,1830 (저장은 best 뿐)`
  - 수정: 오프로드 M5 스냅샷 패턴을 축소 적용: 단계 클리어 시점에 stage·totalScore 를 localStorage 에 저장하고 인트로에 '이어하기' 제공(선택)

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/starship-lander/index.html:1976 — 자체는 visibilitychange 만; pagehide 는 lpAutoPause.js:152 가 공용 처리. blur 는 입력 해제만(977), 일시정지 안 함. freeze/beforeunload 없음`
  - L2 △ `index.html:1978-1983 LpAutoPauseQ 등록(isActive=running&&fly&&!paused), togglePause 1966-1973 + 루프 early skip 2495. 단 hidden/pagehide 때만 — blur(데스크탑 창 전환·배너형 전화)에는 정지 없음. 게임 시계는 rAF dt 기반이라 자리 비운 시간이 진행되지 않음(2493 lastFrame=0 리셋)`
  - L4 △ `index.html:977 blur 와 1981 pause 가 setBtn 3종만 해제. 캔버스 터치 추력(S.canvasThrust, ids Set 945-950)과 bindBtn 의 ids Set(930-937)은 안 비움 — pointercancel 이 안 오는 경로에서 복귀 후 추력이 눌린 채/stale id 로 남을 수 있음(race stop 2543 만 canvasThrust 해제)`
  - L5 △ `index.html:1968 일시정지 때 SND.engine(0,false) 로 엔진음은 끔. 그러나 ac.suspend()/master gain 0 없음, unlock(1038)은 'suspended' 만 resume → iOS 전화 후 'interrupted' 이면 효과음 영구 무음. BGM 은 공용 lpBgm.js:283(hidden pause / visible 무조건 play, blur 미처리)`
  - M2 ✕ `public/js/lpRoomsRace.js:450 onVis — 경기 중 hidden 즉시 endRun('bg'). 오프로드의 게스트 10초/방장 60초 유예 없음. starship 은 lpRace.stop(index.html:2538-2549)이 S.running=false 로 판을 접음`
  - M3 ✕ `lpRoomsRace.js:450-451 — 복귀 시 되살릴 판 자체가 없음(이미 종료). 복귀 처리 없음`
  - M5 △ `lpRoomsRace.js:353-359 판 도중 새로고침 → sessionStorage 'started' 로 마지막 점수로 silent 종료 후 방 재입장은 core 가 처리. 판 상태 자체(비행 중 위치) 스냅샷 복원은 없음`
  - S4 ✕ `index.html:2490-2517 loop 본문에 try/catch 없고 requestAnimationFrame(loop)가 맨 끝(2517) — step/render 예외 1회로 루프 영구 정지`

  </details>

### lucky-merge

- 성격: 1인 조작형 물리 퍼즐(실시간) + 레이스형 멀티 오버레이 · 멀티: race v2 (lpGames.js:113, seats 2-8, late nextRound)
- 요약: 행성 키우기는 lpAutoPause + dt 50ms 상한 + 물리 스텝 3회 상한 + 키 해제(hidden·blur)로 1인 전화/앱 전환은 안정적이다. 부족한 것은 blur 정지, iOS interrupted 복구, 판 스냅샷(이어하기), 그리고 멀티에서 hidden 즉시 게임오버(오프로드식 유예 부재)다.

- [보통] (multiplayer) **레이스 중 앱 전환·알림 한 번에 판이 바로 게임오버 처리**
  - 상황: 행성 키우기 레이스(180초) 중 전화·알림으로 hidden 이 되면 endRun('bg') → RACE.stop() → onGameOver(). 복귀해도 판은 끝나 있고 그 순간 점수로 순위가 확정. 1~2초짜리 알림 전환도 동일.
  - 근거: `public/js/lpRoomsRace.js:450,540 / public/games/lucky-merge/index.html:3995`
  - 수정: 오프로드 M2 유예 패턴(게스트 10초/방장 60초, 그동안 localAway 로 기록하고 판은 정지) 을 lpRoomsRace 공용에 적용
  - 검증(downgraded→medium): 사실 확인: lpRoomsRace.js:450 onVis → endRun('bg') → SPEC.stop(:414) → lucky-merge/index.html:3995 stop(){ if(!S.gameOver){ S.paused=false; onGameOver(); } } 로 즉시 게임오버 처리된다. 복귀해도 이어 할 수 없다. 그러나 이는 공용 레이스 모듈의 문서화된 설계(:51)다. 180초 벽시계 레이스에서 숨김 동안 시간이 흐르므로 정지·재개를 허용하면 생각하는 시간을 벌 수 있어 공정성이 깨진다. 점수는 그 순간 값으로 확정되고(metric=score), 솔로 모드는 별도 처리라 멀티 레이스에만 해당한다. 유예(예: 3~5초) 없이 즉시 종료하는 점은 개선 여지가 있는 UX 결함이지만 데이터 손상이나 크래시는 아니므로 medium 이다.
- [보통] (solo-interrupt) **blur 만 오는 상황(데스크탑 창 전환·배너 전화)에는 판이 안 멈춤**
  - 상황: PC 에서 다른 창을 클릭하면 물리와 위험 타이머(dangerTime)가 계속 진행. 이미 천장 근처인 판이면 자리 비운 사이 게임오버. 키 해제만 일어남.
  - 근거: `public/games/lucky-merge/index.html:3571,3401-3406 / public/js/lpAutoPause.js:150-152`
  - 수정: 오프로드 L1 패턴: blur 에서도 isActive 면 pause 호출(LpAutoPause 에 blur 옵션 추가 또는 게임 쪽 window blur 핸들러), 복귀 시 계속하기 창
- [보통] (audio) **iOS 전화 후 AudioContext 'interrupted' 로 소리 영구 무음**
  - 상황: 통화·시리 수신 후 ctx.state 가 'interrupted' 가 되면 resumeAudio 는 'suspended' 만 처리하고 playTone 은 'running' 이 아니면 return 하므로 이후 합체음·심장 박동음이 새로고침 전까지 사라진다.
  - 근거: `public/games/lucky-merge/index.html:862,867,905,943`
  - 수정: 오프로드 L5 패턴: state!=='running' 이면 resume, hidden/blur/pagehide 에 gain 0 + suspend, 복귀 시 보이고·비음소거·진행 중일 때만 resume
- [보통] (solo-interrupt) **1인 판 진행 상태 저장 없음 — 새로고침·강제종료·메모리 회수 시 판 전체 소실**
  - 상황: 긴 판(수백 점 합체)을 하다 전화·다른 앱으로 오래 나가 있으면 모바일이 탭을 회수/재로드 → 최고 기록 외 판 상태가 전부 사라지고 시작 화면.
  - 근거: `public/games/lucky-merge/index.html:830-847 (저장은 best/bestTier/muted/plays 뿐)`
  - 수정: 오프로드 M5 스냅샷 패턴 축소 적용: hidden/pagehide 때 보드 몸체·점수를 localStorage 스냅샷(10분 만료)으로 저장하고 시작 화면에 이어하기. 레이스 판은 저장 제외(mahjong 의 lpRace 가드 방식)
- [낮음] (multiplayer) **레이스 종료가 솔로 통계(plays·best·bestTier)를 오염**
  - 상황: RACE.stop 이 onGameOver() 를 그대로 호출해 레이스 한 판이 솔로 최고점·플레이 수·최고 천체에 반영된다. 1~2초 알림 전환으로 끝난 판도 plays 에 +1.
  - 근거: `public/games/lucky-merge/index.html:3995,3636-3645`
  - 수정: mahjong 의 lpRace 가드(save/clearSave 무력화) 패턴처럼 레이스 판에서는 solo 기록 갱신을 건너뛰기
- [낮음] (stability) **프레임 예외 한 번에 루프 영구 정지**
  - 상황: render/updateUI 예외 시 맨 끝 requestAnimationFrame 에 도달 못 해 화면 정지.
  - 근거: `public/games/lucky-merge/index.html:3708-3759`
  - 수정: rAF 먼저 예약 또는 try/catch 로 프레임 단위 격리
- [낮음] (audio) **일시정지 창 뒤에서 복귀 즉시 BGM 재생**
  - 상황: hidden→visible 에서 lpBgm 이 무조건 play 하여 '계속하기' 창이 떠 있는데 음악이 나온다.
  - 근거: `public/js/lpBgm.js:283 / public/js/lpAutoPause.js:131-136`
  - 수정: BGM 재개를 게임 pause·LpAutoPause.isShowing() 과 연동

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/lucky-merge/index.html:3388 visibilitychange, 3571 blur(키 해제만). pagehide 는 lpAutoPause.js:152 공용. freeze/beforeunload 없음`
  - L2 △ `index.html:3401-3406 LpAutoPauseQ(isActive=running&&!gameOver&&!paused), 루프 3723 정지 분기, 복귀 시 _lastFrame/_physAccum 리셋(3405). hidden/pagehide 만 — blur 정지 없음. 폴백 3391 은 LpAutoPause 없을 때만`
  - L5 △ `index.html:862 resumeAudio 는 'suspended' 만 resume(iOS 'interrupted' 미처리), 867·905 playTone 은 state!=='running' 이면 무음 → 전화 후 영구 무음 가능. 일시정지 중 새 효과음은 안 남. 수신 중 ctx suspend/gain0 없음. BGM 은 lpBgm.js:283 공용(visible 에 무조건 play)`
  - M2 ✕ `lpRoomsRace.js:450 hidden 즉시 endRun('bg'); index.html:3995 RACE.stop 이 onGameOver() 호출 — 유예 없음`
  - M3 ✕ `lpRoomsRace.js:450 — 복귀 처리 없음(판 종료됨)`
  - M5 △ `lpRoomsRace.js:353-359 새로고침 시 마지막 점수로 silent 종료·방 재입장은 core. 판 스냅샷 없음(index.html:844 저장은 best 등 뿐)`
  - S4 ✕ `index.html:3708-3759 loop 에 try/catch 없고 rAF 가 맨 끝(3759) — 예외 1회로 영구 정지`

  </details>

### mahjong-solitaire

- 성격: 1인 퍼즐(비실시간, 시간 기록) + 레이스형 멀티(완성 시간 순위) · 멀티: race v2 (lpGames.js:136, seats 2-8, late nextRound, metric time)
- 요약: 솔리테어는 세 게임 중 가장 견고하다: hidden 시 pointer 해제·진행 저장·이어하기, 타이머가 숨김/일시정지/오버레이 중 정지, 레이스 판은 솔로 저장을 건드리지 않는다. 남은 구멍은 blur 중 타이머 증가, iOS interrupted 오디오, 그리고 시간 레이스에서 hidden 즉시 꼴찌 처리되는 공용 lpRoomsRace 의 유예 부재다.

- [보통] (multiplayer) **완성 시간 레이스에서 앱 전환 한 번이면 미완주(꼴찌) 처리**
  - 상황: 10분짜리 마작 솔리테어 레이스에서 생각하다가 전화·알림으로 잠깐 앱을 나갔다 오면 hidden 순간 endRun('bg') 로 판이 'race' 상태로 접히고 d=0 → v=0 으로 순위 최하위. 퍼즐이라 자리 비움이 자연스러운 게임인데 유예가 전혀 없다.
  - 근거: `public/js/lpRoomsRace.js:450,330 / public/games/mahjong-solitaire/index.html:2666,2650`
  - 수정: 오프로드 M2 유예 패턴 + 퍼즐은 시간 지표라 자리 비운 시간만큼 room.clock 으로 불리하지 않게 처리(비교 공정성은 방 합의 필요): 최소한 게스트 10초/방장 60초 유예 후에만 리타이어, 그 안에는 판 유지
  - 검증(downgraded→medium): 사실 확인: mahjong-solitaire/index.html:2666 stop() 이 state 를 'race' 로 바꿔 판을 접고, lpRoomsRace.js:421 에서 metric 이 time 이고 dn(완성 여부)이 거짓이면 v=0, s='bg' 로 기록된다(미완주). 유예·재개 경로는 없다. 그러나 (1) 의도된 정책(lpRoomsRace.js:51)이고, (2) 완성 시간 레이스는 같은 벽시계 t0 기준이라 숨김 동안의 정지·재개는 공정하지 않으며, (3) 진행도 g=matches 는 :415-417 에서 보존돼 완주자 아래에서 진행도로 순위를 매길 여지가 있어 'v=0 = 무조건 꼴찌'가 아니라 미완주 그룹 안에서의 순위다. 600초 길이의 퍼즐 레이스에서 자리 비움이 잦다는 지적은 타당하고 세 게임 중 영향이 가장 크지만, 데이터·크래시 문제는 아니고 멀티 레이스 한정이라 medium 이다.
- [보통] (solo-interrupt) **창 blur(데스크탑 다른 창 클릭) 중에도 플레이 시간이 계속 증가**
  - 상황: PC 에서 다른 창을 클릭해 작업하는 동안 화면은 보여 hidden 이 아니므로 playT 가 흐르고, 클리어 시간·최고 기록·시간 보너스(par-playT)가 불리해진다.
  - 근거: `public/games/mahjong-solitaire/index.html:2361-2364,2605-2609 / public/js/lpAutoPause.js:150-152`
  - 수정: 오프로드 L1/L2 패턴: 타이머 조건에 document.hasFocus() 추가 또는 window blur 에서 soloPausedAt 식으로 정지
- [보통] (audio) **iOS 전화 후 AudioContext 'interrupted' 에서 소리 복구 안 됨**
  - 상황: 통화 후 ctx.state 가 'interrupted' 면 A() 는 'suspended' 만 resume, 입력 시 unlock 도 !== 'running' 일 때 호출되지만 A() 내부 resume 조건이 suspended 뿐이라 복구가 안 될 수 있음(오프로드는 !== 'running' 으로 검사).
  - 근거: `public/games/mahjong-solitaire/index.html:1169,1173`
  - 수정: 오프로드 L5 패턴: resume 조건을 ac.state!=='running' 으로 변경, hidden/blur 때 suspend
- [낮음] (solo-interrupt) **복귀 시 일시정지 창이 매번 떠서 1~2초 알림 전환도 탭 1회 필요**
  - 상황: 알림창 내렸다 올려도 hidden 이 한 번이라도 오면 '계속하기' 를 눌러야 한다(저장은 되어 있어 손실은 없음).
  - 근거: `public/js/lpAutoPause.js:131-136,146-149 / public/games/mahjong-solitaire/index.html:2611-2616`
  - 수정: 오프로드식 짧은 hidden 허용: hidden 시간이 3초 미만이면 자동 재개(창 생략)하도록 LpAutoPause.onShow 에 임계값 추가(공용)
- [낮음] (audio) **일시정지 창 뒤에서 BGM 이 복귀 즉시 재생**
  - 상황: visible 복귀 시 lpBgm 이 무조건 play — 계속하기 창이 떠 있어도 음악이 나온다.
  - 근거: `public/js/lpBgm.js:283 / public/js/lpAutoPause.js:131-136`
  - 수정: BGM 재개를 LpAutoPause.isShowing() 과 연동

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/mahjong-solitaire/index.html:2605-2609 visibilitychange + pagehide(save). blur 는 캔버스 포커스(1653)만, 창 blur 미처리. freeze/beforeunload 없음. 공용 lpAutoPause.js:152 가 hidden/pagehide 에서 pause`
  - L5 △ `index.html:1169 A() 가 'suspended' 만 resume(iOS 'interrupted' 미처리). 소리는 타일 클릭·연출 때만 나서 정지 중엔 안 남. 축하 불꽃 오디오는 rAF 와 함께 멈춤. BGM 은 공용 lpBgm.js:283(visible 무조건 play, blur 미처리). ctx suspend/gain0 없음`
  - M2 ✕ `lpRoomsRace.js:450 hidden 즉시 endRun('bg'); index.html:2666 RACE.stop 이 state='race' 로 판 포기. metric 'time'(2650) 이라 미완주(d=0)는 v=0(lpRoomsRace.js:330) → 꼴찌`
  - M3 ✕ `lpRoomsRace.js:450 — 복귀 후 판 재개 없음`
  - M5 △ `레이스 판은 저장 제외(index.html:2647-2648 lpRace 가드), 새로고침 시 lpRoomsRace.js:353-359 마지막 진행(matches)으로 silent 종료. 솔로는 save()(2339)/btnCont(2581)로 이어하기 지원`
  - S4 △ `index.html:1570-1578 loop 예외 시 raf=0 으로 이미 해제돼 있어 다음 dirty()/kick() 이 루프를 되살림 — 영구 정지는 아님(try/catch 는 없음)`

  </details>

### snake

- 성격: 1인 조작형 실시간(틱 기반 격자, 3-2-1 카운트다운 포함) · 멀티: race, off (seats 2-8, later:true)
- 요약: 전화·앱 전환(hidden)은 lpAutoPause 와 카운트다운 처리까지 잘 막아 두었고 복귀 시 틱 위상도 보존한다. 오프로드에 있는 blur 감지, 오디오 suspend/'interrupted' 복구, 복귀 시 BGM 조건부 재개, 루프 예외 방어는 빠져 있다.

- [보통] (solo-interrupt) **blur 미감지 — 알림 배너·데스크탑 창 전환 중 뱀이 계속 달림**
  - 상황: (가) 배너/헤즈업 전화 알림이 화면만 가리고 페이지가 hidden 되지 않는 폰, (나) 데스크탑에서 다른 창을 클릭했지만 게임 창이 보이는 경우 → visibilitychange 가 안 와서 뱀이 계속 움직이다 벽에 부딪혀 죽는다(점수·기록 손해).
  - 근거: `public/games/snake/index.html:977-989 (blur 리스너 없음), public/js/lpAutoPause.js:150-153 (visibilitychange/pagehide 만)`
  - 수정: 오프로드 L1 패턴 적용 — window 'blur'(+ 'freeze')에도 LpAutoPause 와 동일한 pause 경로를 연결(예: blur 에서 isActive() 면 setPaused(true), 복귀 focus 때 계속하기 창). lpAutoPause.js 에 blur 지원을 공용으로 넣으면 17종이 한 번에 해결.
- [보통] (audio) **iOS 통화 후 AudioContext 'interrupted' 상태에서 효과음 영구 무음**
  - 상황: iPhone 에서 전화 수신 후 복귀 → ctx.state 가 'interrupted' 인데 코드는 'suspended' 만 resume 하므로 이후 효과음이 새 판에서도 안 난다(새로고침 전까지).
  - 근거: `public/games/snake/index.html:841 (state==='suspended' 만 검사), 849 ok() 는 closed 만 거름; public/js/lpAudio.js 도 동일`
  - 수정: 오프로드 L5 패턴 적용 — 복귀/제스처 때 ac.state !== 'running' 이면 resume() (suspended·interrupted 모두), hidden/blur/pagehide 땐 master gain 0 + ctx.suspend().
- [낮음] (audio) **자동 일시정지 창이 떠 있는 동안 BGM 이 다시 재생됨**
  - 상황: 앱 전환 후 복귀하면 lpBgm 이 visible 에서 무조건 play() → '계속하기/그만하기' 창이 떠 있는데 음악이 흐른다. blur 때는 음악이 멈추지도 않는다.
  - 근거: `public/js/lpBgm.js:283-293 (visible 시 무조건 play), public/games/snake/index.html:1046 (BGM 사용)`
  - 수정: 오프로드 BGM 데크 패턴(복귀 시 '보이고+음소거 아님+진행 중'일 때만 재개) — LpAutoPause.isShowing()/게임 isActive 를 lpBgm 재개 조건에 넣고 blur 에도 pause.
- [낮음] (stability) **프레임 예외 한 번에 루프 영구 정지 / 새로고침 시 진행 중 판 복구 없음**
  - 상황: step() 나 render() 에서 예외가 한 번 나면 rAF 재예약이 안 돼 화면이 얼어붙는다. 판 중 새로고침·앱 강제 종료 시 현재 판은 사라진다(최고점은 저장됨).
  - 근거: `public/games/snake/index.html:2146-2166 (try/catch 없음, rAF 가 함수 끝), 1090 (최고점만 저장)`
  - 수정: loop 첫 줄에서 rAF 를 먼저 예약하거나 step/render 를 try/catch 로 감싼다(오프로드 S4). 1인 판 스냅샷 복구는 오프로드 M5 의 localStorage 스냅샷(10분 만료) 패턴을 가볍게 적용할 수 있으나 우선순위 낮음.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/snake/index.html:977-989 — visibilitychange 와 (lpAutoPause 경유) pagehide 만 감지. blur·freeze 는 없음`
  - L5 △ `public/games/snake/index.html:827-841 효과음은 단발이라 정지 중엔 안 새지만 hidden/blur 때 suspend 없음, 841 은 'suspended' 만 resume('interrupted' 누락); BGM 은 공용 lpBgm 이 hidden 만 처리(public/js/lpBgm.js:283-293)`
  - S4 △ `public/games/snake/index.html:2146-2166 loop() 끝에서 rAF 를 예약하므로 step()/render() 예외 한 번에 루프가 영구 종료`

  </details>

### pacman

- 성격: 1인 조작형 실시간(120Hz 고정 스텝 엔진) · 멀티: race, off (seats 2-8, later:true)
- 요약: 전화·앱 전환(hidden)은 lpAutoPause 로 정확히 멈추고 복귀 시 시계를 재보정하며 사이렌도 끈다. blur 감지, iOS 'interrupted' 복구, BGM 조건부 재개, 루프 예외 방어는 오프로드 수준에 못 미친다.

- [보통] (solo-interrupt) **blur 미감지 — 배너 알림·창 전환 중 팩맨이 계속 진행**
  - 상황: 전화 배너·알림 패널 등으로 페이지가 hidden 되지 않거나, 데스크탑에서 다른 창을 클릭해 게임 창이 보이는 상태에서 유령에게 잡혀 목숨을 잃는다. 파워 사이렌도 계속 울린다.
  - 근거: `public/games/pacman/index.html:2381-2393, 2335 (사이렌 조건이 document.hidden 뿐)`
  - 수정: 오프로드 L1/L2 패턴 적용 — window blur/freeze 에서도 pause()+sirenOff, 복귀 때 계속하기 창(공용 lpAutoPause 에 blur 추가 권장).
- [보통] (audio) **iOS 통화 후 'interrupted' 오디오 컨텍스트 미복구**
  - 상황: iPhone 에서 통화 후 복귀하면 ctx 가 'interrupted' 로 남아 resume 이 불리지 않아 효과음·사이렌이 안 난다.
  - 근거: `public/games/pacman/index.html:1220 ('suspended' 만), 1223 unlock 리스너도 같은 조건`
  - 수정: 오프로드 resumeIfActive 패턴 — state !== 'running' 이면 resume(); hidden/pagehide 때 master gain 0 + suspend.
- [낮음] (audio) **복귀 시 lpBgm 이 일시정지 창 위에서 다시 재생**
  - 상황: 앱 전환 복귀 직후 계속하기/그만하기 창이 떠 있는데 BGM 이 재생된다. blur 에선 BGM 정지 안 됨.
  - 근거: `public/js/lpBgm.js:283-293, public/games/pacman/index.html:2351 (BGM 사용)`
  - 수정: 오프로드 BGM 재개 조건(보이고+음소거 아님+진행 중) 적용, blur 에 pause.
- [낮음] (stability) **프레임 예외 시 루프 영구 정지 / 판 중 새로고침 복구 없음**
  - 상황: DR.update/render 예외 한 번이면 rAF 재예약이 안 돼 게임이 멈춘다. 새로고침·강제종료 시 진행 중 판은 소실.
  - 근거: `public/games/pacman/index.html:2307-2340`
  - 수정: rAF 를 프레임 첫 줄에서 예약하거나 try/catch(오프로드 S4).

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/pacman/index.html:2381-2386 visibilitychange + lpAutoPause(pagehide) 만. blur·freeze 없음`
  - L5 △ `public/games/pacman/index.html:2383,2389 hidden/pause 때 sirenOff 로 파워 사이렌 정지, 2335 사이렌은 !document.hidden 조건. 그러나 blur 에선 사이렌 지속, 1220 'suspended' 만 resume, ctx.suspend 없음; BGM 은 lpBgm(283-293) hidden 만`
  - S4 △ `public/games/pacman/index.html:2307-2340 frame() 끝에서 rAF 예약, 예외 시 루프 영구 종료`

  </details>

### bubble

- 성격: 1인 조작형(조준·발사 퍼즐 슈터, 시간 진행은 발사체·밀어내기 연출 위주) · 멀티: race, off (seats 2-8, later:true)
- 요약: 전화·앱 전환은 lpAutoPause + 입력 해제(blur·hidden 둘 다)로 가장 깔끔하게 처리된 편이다. 남은 것은 iOS 'interrupted' 오디오 복구, blur 정지, 루프 예외 방어 정도다.

- [보통] (audio) **iOS 통화 후 효과음이 새 판에서도 영구 무음**
  - 상황: AudioContext 가 'interrupted' 가 되면 resume 을 호출하지 않고(suspended 만 처리) 500ms 이후엔 A() 가 null 을 돌려 노드를 아예 만들지 않아, 새로고침 전까지 소리가 없다.
  - 근거: `public/games/bubble/index.html:386-388`
  - 수정: 오프로드 L5 패턴 — state !== 'running' 이면 resume(), hidden/pagehide 때 ctx.suspend(), 복귀 제스처에서 재개.
- [낮음] (solo-interrupt) **blur 때 입력만 해제하고 정지는 안 함**
  - 상황: 창 전환(보이는 상태)·배너 알림 중 발사체·밀어내기 연출이 계속 진행되고, 연출 도중 판이 끝날 수 있다. 조준 판이라 손해는 작다.
  - 근거: `public/games/bubble/index.html:2055`
  - 수정: 오프로드 L1/L2 — blur 에서도 setPaused(true)(공용 lpAutoPause 에 blur 추가).
- [낮음] (stability) **루프 예외 방어 없음 / 판 중 새로고침 복구 없음**
  - 상황: update/render 예외 한 번이면 rAF 재예약 불가로 화면 정지. 새로고침 시 진행 중 스테이지 소실.
  - 근거: `public/games/bubble/index.html:1957-1966`
  - 수정: try/catch 로 한 프레임 격리(오프로드 S4).

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/bubble/index.html:2078-2082 visibilitychange, 2055 blur 는 입력 해제만(정지 안 함); lpAutoPause 가 pagehide 처리`
  - L5 △ `public/games/bubble/index.html:386-388 효과음은 단발이라 정지 중 안 새지만 hidden/blur suspend 없음, 'suspended' 만 resume 하고 running 이 아니면 노드 생성 중단(→ 'interrupted' 면 무음 지속); BGM 없음`
  - S4 △ `public/games/bubble/index.html:1957-1966 loop() 말미에서 rAF 재예약, update/render 예외 시 루프 종료`

  </details>

### orbit

- 성격: 1인 조작형 실시간 물리 시뮬(델타-브이 미션, 키보드+터치 버튼) · 멀티: lpGames.js:126 g('orbit','mission',null) — 멀티 없음
- 요약: hidden 경로(전화 전체화면·앱 전환)는 lpAutoPause 와 clearIn/engOff 로 충실하고 루프도 예외에 강하다. 그러나 blur 가 완전히 비어 있어 데스크탑 창 전환 때 눌린 키가 남은 채 미션이 진행되는 것이 이 묶음에서 가장 큰 결함이며, iOS 'interrupted' 오디오 복구도 없다.

- [보통] (solo-interrupt) **배너 알림·헤즈업 전화 중 미션 시뮬이 계속 진행**
  - 상황: (가) 페이지가 hidden 되지 않는 알림/전화 배너 상태에서 점화·분리 타이밍이 지나가 미션 실패, 엔진음도 계속 난다(engOff 는 hidden 에서만).
  - 근거: `public/games/orbit/index.html:1768-1773`
  - 수정: 오프로드 L1 — blur/freeze 에서도 pause 경로 실행.
- [보통] (audio) **iOS 통화 후 'interrupted' AudioContext 미복구**
  - 상황: 통화 후 복귀하면 ctx.state 가 'interrupted' 라 resume 이 안 불려 엔진음·효과음이 안 돌아온다.
  - 근거: `public/games/orbit/index.html:799 (state==='suspended' 만)`
  - 수정: 오프로드 L5 — state !== 'running' 이면 resume, hidden/pagehide 에서 master gain 0 + suspend.
- [낮음] (solo-interrupt) **데스크탑 창 전환(blur) 시 눌린 키가 남고 미션은 계속 진행 — 추력이 켜진 채 연료 소진**
  - 상황: (나) 추력(Shift/↑)이나 방향키를 누른 채 Alt-Tab/다른 창 클릭 → 게임 창이 보이면 hidden 이 아니라서 clearIn()·일시정지가 안 불리고, keyup 이 다른 창으로 가 IN.thrust 가 1 로 남아 로켓이 계속 분사한다. 돌아오면 연료·고도가 이미 망가진 상태로 미션 실패.
  - 근거: `public/games/orbit/index.html:788-789 (keyup 해제만), 1768 (clearIn 은 visibilitychange hidden 에만), 1773 이후 blur 리스너 없음`
  - 수정: 오프로드 L1+L4 패턴 적용 — window 'blur'(및 'freeze')에서 clearIn()+Snd.engOff()+setPause(true)(미션 중이면 일시정지 시트). 공용 lpAutoPause 에 blur 를 추가하면 함께 해결.
  - 검증(downgraded→low): 사실 부분: public/games/orbit/index.html:783 keyup 은 창이 포커스를 가진 동안에만 받고, 1768 clearIn() 은 visibilitychange 의 hidden 에만 걸려 있다. 파일 전체와 공용 JS 를 grep 해도 orbit 에 blur 리스너는 없다(public/js 의 blur 는 lpInApp.js:284, lpRoomsCore.js:2690, lpRoomsUI.js:792 뿐이고 키 해제와 무관). lpAutoPause.js:150-154 도 visibilitychange·pagehide·pageshow 만 듣는다. 그래서 창이 계속 보이는 채로 포커스만 잃으면 IN.thrust 가 1 로 남고 rAF 도 돌아 추력이 이어진다. 반박 부분: (1) Windows 크롬/엣지는 다른 창이 완전히 덮거나 최소화하면 occlusion 으로 visibilitychange hidden 이 와서 clearIn 과 lpAutoPause 일시정지가 정상 동작한다. 문제는 창이 일부만 보이는 분할·멀티모니터 Alt-Tab 같은 좁은 경우뿐이다. (2) 키를 누른 채 전환해야 발생하며, 돌아와 그 키를 한 번 누르면 keyup 으로 바로 풀린다. (3) 영향은 한 미션 재시도 수준이고 저장 데이터나 서버 상태는 손상되지 않는다. (4) 모바일 터치 버튼은 pointercancel·lostpointercapture 로 해제된다(788행). 결함은 실재하지만 심각도 high 는 과하다. window blur 에서 clearIn() 을 호출하면 되는 한 줄 수정이다.
- [낮음] (stability) **미션 도중 새로고침 시 해당 미션 진행 소실**
  - 상황: (바) 미션 진행 중 새로고침·강제종료하면 그 미션을 처음부터 다시 해야 한다(미션 클리어 기록 SV 는 유지).
  - 근거: `public/games/orbit/index.html:1009-1010 (SV 는 완료 기록만 저장)`
  - 수정: 1인 게임이라 필수는 아님. 오프로드 M5 스냅샷 패턴을 쓰려면 미션 상태(st) 직렬화가 필요해 비용 대비 효과 낮음.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/orbit/index.html:1768-1773 visibilitychange + lpAutoPause(pagehide) 만. blur·freeze 없음`
  - L4 △ `public/games/orbit/index.html:1768,1118 hidden/pause 때만 clearIn(); 788-789 keyup 로 해제하므로 blur(Alt-Tab) 중 뗀 키의 keyup 은 유실 → 키가 눌린 채 남음`
  - L5 △ `public/games/orbit/index.html:836,1768,1119 hidden/pause 때 engOff(엔진음 정지)는 OK. 799 'suspended' 만 resume('interrupted' 누락), ctx.suspend/blur 처리 없음; BGM 없음`

  </details>

### yut

- 성격: 턴제 보드(윷). 1인=봇 상대 local, 온라인=lpRoomsTurn v2 · 멀티: turn v2 (v1 폴백 있음, seats 2-4, late:takeBot, turnSec 15/30/60 기본 30)
- 요약: 윷은 오디오는 hidden 에 suspend/resume 하고 화면 꺼짐 방지·큐 압축·연출 시간 상한도 있어 기본기는 좋지만, 1인 자동정지와 blur 처리가 없고 온라인 이탈 유예는 커널의 20초 끊김+8초 봇 대행(오프로드식 away 유예 없음)에 그대로 의존한다.

- [보통] (multiplayer) **온라인 게스트가 30초쯤 앱을 벗어나면 봇이 남은 판을 계속 대신 둠**
  - 상황: (라) 게스트가 윷 도중 메신저로 갔다 30초 뒤 복귀. 숨김 중엔 hb 가 끊겨 20초 침묵이면 '끊김'으로 판정 → 방장이 8초 뒤 봇으로 그 좌석을 대행하고, 복귀 전까지 던지기·말 이동이 연속으로 자동 진행. 돌아오면 이미 몇 수가 놓였거나 판이 기울어 있음. 오프로드는 이탈 유예(게스트 10초/방장 60초)를 두고 판 전체를 죽이지 않는데 여기엔 away 구분이 없다.
  - 근거: `public/js/lpRoomsCore.js:161,1776-1777 (offPlay 20000 → m.c='off'); public/js/lpRoomsTurn.js:50,178,336-341 (offBot 8000, botDrive, due 즉시)`
  - 수정: 오프로드 M2 자리비움 유예 패턴 적용: 커널에서 c==='away' 좌석은 마감까지만 기다리고 봇 대행을 N초(예 60초) 미룬 뒤 한 수만 대행, afk 로 세지 않음. 복귀(visible)하면 즉시 해제. 커널 한 곳 수정으로 5게임 일괄 적용.
- [낮음] (solo-interrupt) **1인 판에 자동 일시정지가 없어 숨김 중 봇 차례가 소리 없이 진행됨**
  - 상황: (가) 봇 상대 윷 중 전화 수신 후 복귀. 내 차례는 기다려 주지만 앞선 봇들의 던지기·이동이 화면 안 보는 사이 모두 처리돼 연출이 생략되고(큐 4개 초과 시 압축) 무슨 일이 있었는지 못 봄. 데스크탑 창 전환(blur)에선 아무 처리 없음.
  - 근거: `public/games/yut/index.html:1601-1604 봇 setTimeout, :1544-1546 큐 압축, :2640 수동 정지만 존재`
  - 수정: 공용 lpAutoPause 사용: (window.LpAutoPauseQ=window.LpAutoPauseQ||[]).push({isActive:()=>ROLE==='local'&&S&&S.phase==='play'&&!V2on(), pause:()=>{clearTimeout(botT);paused=true}, resume:()=>{paused=false;afterIdle()}}) — 멀티는 isActive false 로 제외. blur 까지 원하면 오프로드 L1 패턴(blur 리스너) 추가.
- [낮음] (audio) **blur(전화 배너·창 전환)에선 윷 BGM·효과음이 멈추지 않음**
  - 상황: (나) 데스크탑에서 다른 창 클릭, 또는 폰 통화 알림이 배너로만 떠 페이지가 hidden 되지 않으면 BGM 이 계속 나옴. pagehide·freeze 에서도 suspend 안 함.
  - 근거: `public/games/yut/index.html:881-885 (visibilitychange 만)`
  - 수정: 오프로드 L5 패턴: blur/pagehide/freeze 에서도 master gain 0 + ctx.suspend(), 복귀 땐 보이고 음소거 아님일 때만 resume.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/yut/index.html:881 visibilitychange 는 오디오만, :2885 는 v1 방장 알림 띠만 — blur·pagehide·freeze 로 판을 멈추는 곳 없음. LpAutoPauseQ 미등록(grep 0건)`
  - L2 ✕ `public/games/yut/index.html:1601-1604 봇 차례는 setTimeout 으로 계속 진행(숨김 중에도). 수동 일시정지만 :2640. 1인 판 자동정지 없음`
  - L5 △ `public/games/yut/index.html:881-885 hidden 에 AC.suspend, visible 에 AC.resume(상태 무관 호출이라 iOS interrupted 도 복구). blur·pagehide·freeze 미처리 — 전화 배너(화면은 보임)나 데스크탑 창 전환 땐 BGM·효과음 지속`
  - M1 △ `public/js/lpRoomsTurn.js:343-345 남의 판을 멈추진 않지만 내 차례 마감은 자리 비움 중에도 그대로 흐름(자리비움 입력 중립화 개념 없음). public/games/yut/index.html:2895-2896 v2 시계=K.remain`
  - M2 △ `public/js/lpRoomsTurn.js:50 afkN 2·offBot 8000, :178 off 좌석 botDrive. public/js/lpRoomsCore.js:161 offPlay 20000. 오프로드식 '게스트 10초/방장 60초 후 리타이어' 같은 away 유예 구분 없음 — 숨김 20초 침묵이면 끊김→8초 뒤 봇이 남은 판 대행`

  </details>

### ludo

- 성격: 턴제 보드(루도, 주사위). 1인=봇/한 화면 local, 온라인=lpRoomsTurn v2 · 멀티: turn v2 (v1 폴백, seats 2-4, late:takeBot, turnSec 15/30/60 기본 30)
- 요약: 루도는 1인 판을 localStorage 에 매 수 저장해 새로고침·강제 종료에 강하고 rAF 폴백·화면 꺼짐 방지도 있으나, 1인 자동정지·blur·오디오 suspend 가 없고 온라인 이탈 처리는 커널 기본값(20초 끊김+8초 봇 대행)에 의존한다.

- [보통] (multiplayer) **온라인 게스트 이탈 30초 후 봇이 말을 계속 대신 움직임**
  - 상황: (라) 루도 게스트가 전화·앱 전환으로 30초 이탈. 숨김 중 hb 가 끊겨 20초 뒤 '끊김' → 방장 8초 뒤부터 봇이 굴리고 말을 옮김. 복귀 전까지 반복돼 말이 이미 잡히거나 앞서 있음. 오프로드의 10초/60초 이탈 유예 같은 구분 없음.
  - 근거: `public/js/lpRoomsCore.js:161,1776-1777; public/js/lpRoomsTurn.js:50,178,336-341`
  - 수정: 오프로드 M2 유예 패턴을 커널(lpRoomsTurn.seatInfo/_arm)에 적용 — away 좌석 봇 대행 지연·한 수 대행·afk 미집계. 루도는 주사위가 공정 난수(fx)라 대행 수는 결정적임.
- [낮음] (solo-interrupt) **1인(봇) 판에서 숨기면 봇이 계속 진행하고 연출은 즉시 끝남**
  - 상황: (가)(다) 봇 3명과 루도 중 전화. 내 차례는 대기하지만 봇 차례들이 화면 안 보는 사이 진행되고, 1977 가 hidden 마다 flushAnim 해 짧은 숨김(알림 내렸다 올리기)에서도 진행 중 연출이 날아감. 데스크탑 blur 는 무처리.
  - 근거: `public/games/ludo/index.html:775-790,1977,827`
  - 수정: LpAutoPauseQ 등록(isActive: 1인·play·!V2on) + pause 에서 pumpT 정지, resume 에서 pump(). blur 는 오프로드 L1 처럼 별도 듣기.
- [낮음] (audio) **효과음 AudioContext 를 숨김·blur 때 멈추지 않음**
  - 상황: (가) 숨김 중 봇이 말을 마무리하거나 선공 결정하면 SND.win/start 가 호출될 수 있어 통화 중 소리가 샌다. 현재는 연출 생략 경로라 빈도 낮음.
  - 근거: `public/games/ludo/index.html:578-583,1462,1468`
  - 수정: 오프로드 L5 패턴: hidden/blur/pagehide/freeze 에 master.gain=0 + ac.suspend(), 복귀 시 resume(상태가 interrupted 여도).

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/ludo/index.html:1977 visibilitychange 하나뿐(flushAnim/refreshUI+pump). blur·pagehide·freeze 없음, LpAutoPauseQ 미등록`
  - L2 ✕ `public/games/ludo/index.html:775-790 pump 의 봇 setTimeout 이 숨김 중에도 계속, 1977 에서 hidden 이면 오히려 flushAnim 으로 연출을 끝내 진행을 앞당김. 일시정지 개념 없음`
  - L5 ✕ `public/games/ludo/index.html:578-583 SND ctx 는 'suspended' 만 resume, hidden/blur/pagehide 에서 suspend·mute 없음(lpAudio.muted 키만 존중). 숨김 중 봇 완주·시작 이벤트 효과음이 샐 수 있음(:1462,1468)`
  - M1 △ `public/js/lpRoomsTurn.js:343-345 내 차례 마감은 자리 비움 중에도 흐름. 입력 중립화 개념 없음(턴제라 대체로 무방)`
  - M2 △ `public/js/lpRoomsTurn.js:50,178,336-341 afk 2회·끊김 8초 봇 대행; public/js/lpRoomsCore.js:161 offPlay 20초 — away 유예 구분 없음`
  - S4 △ `public/games/ludo/index.html:1297 tick 폴백은 있으나 pump/enqueue 경로에 try/catch 없음 — 한 번 예외 시 anim 이 null 로 안 돌아가 큐가 멈출 가능성(코드상 추정 아님: nextAnim 은 anim 가드로 재진입 차단 :822)`

  </details>

### reversi

- 성격: 턴제 보드(리버시 2인). 1인=AI(Web Worker)/2인 한 화면, 온라인=lpRoomsTurn v2 · 멀티: turn v2 (v1 폴백, seats 2-2, late:spectate, bots:false, turnSec 0/30/60 기본 0=무제한)
- 요약: 리버시는 1인 상태 저장(이어하기)과 AI Worker 폴백은 탄탄하지만, 숨김·blur·pagehide 처리와 오디오 정지가 전혀 없고 시간제한 0 방에서도 커널의 '끊김→봇 대행'이 켜져 2인 온라인 대국이 쉽게 변질된다.

- [보통] (multiplayer) **2인 온라인에서 한쪽이 30초 안팎 앱을 벗어나면 AI 가 그 사람 돌을 판이 끝날 때까지 대신 둠**
  - 상황: (라)(마) 시간제한 0(기본) 방. 상대가 전화·앱 전환으로 숨기면 hb 끊김 20초 → '끊김' 판정 → 8초 뒤 호스트가 normal AI 로 그 좌석을 두고, 끊김이 유지되는 동안 매 차례 즉시 착수. 복귀 전에 판이 한쪽으로 기울거나 끝날 수 있다. 2인 대국이라 상대가 멈추면 그 판이 사실상 AI 대 사람으로 변질. 방장이 숨기면 반대로 게스트가 못 두는 정지 상태.
  - 근거: `public/js/lpRoomsCore.js:161,1776-1777; public/js/lpRoomsTurn.js:50,178,336-341; public/games/reversi/index.html:2447-2454 (bots:false 지만 botDrive 는 off 로 켜짐)`
  - 수정: 오프로드 M2/M3 패턴: 시간제한 0 방에서는 '끊김=봇 대행' 대신 '대기·표시(자리 비움)' 로 두고 N분 뒤에만 포기 처리, 복귀 시 즉시 재개. 최소한 away(hidden hb)는 대행 유예 60초.
  - 검증(downgraded→medium): 메커니즘은 사실이다. lpRoomsCore.js:1776-1777 에서 대국 중 좌석은 hidden 여부와 무관하게 TM.offPlay=20초(:161) 침묵이면 c='off' 가 된다. 숨은 게스트의 hb 간격은 gHidden=30초(:1012)라 20초 컷을 못 맞춘다. lpRoomsTurn.js:50 에서 offBot=8초, :336-341 에서 off 좌석은 8초 뒤 봇이 대신 두고 reversi 의 bot 은 normal AI(index.html:2453)다. 즉 약 28초 이탈이면 대리 착수가 시작된다. 다만 심각(high)은 아니다. (1) lpRoomsTurn.js:178 의 botDrive 는 c==='off' 인 동안만 켜진다. 복귀하면 hb 로 c 가 on/away 로 돌아와(lpRoomsCore.js:1310,1325) 즉시 조종권이 돌아온다. (2) 대국은 교대제라 상대 사람이 두는 속도만큼만 대신 두므로 '판이 끝날 때까지'는 과장이다. 통화 1~3분이어도 보통 몇 수에 그친다. (3) 끊긴 자리를 봇이 이어받는 것은 의도된 킨델 정책이며 오프로드도 같은 킨델이다. (4) 방장 이탈 쪽은 reversi 가 migratable:true(index.html:2447)라 약 30~60초 뒤 승계 경로가 있어 '영구 정지'가 아니다. 남는 문제는 2인 대국에서 사람 1명의 28초 이탈이 AI 착수로 이어지는 UX 점이다. 시간제한 0 방은 기다려 줄 수 있는 기본값이라는 점에서 영향은 중간이다.
- [보통] (solo-interrupt) **1인(AI) 대국에 자동 일시정지·blur 처리·오디오 정지가 전혀 없음**
  - 상황: (가) AI 대국 중 전화: 내 차례면 AI 는 기다려 손실은 없지만 AI 응답 직후 숨기면 착수 연출·효과음이 숨김 중에 처리돼 복귀 시 못 봄. (나) blur 무처리, (다) 알림 내릴 때 소리 정지 없음. 통화 중 효과음 가능.
  - 근거: `public/games/reversi/index.html:1693-1728, 924-935 (hidden/blur/pagehide 리스너 없음)`
  - 수정: 공용 LpAutoPauseQ 등록(isActive:G.mode!=='online'&&!G.over, pause: G.aiTok++ 후 대기, resume: 재요청) + 오프로드 L5 오디오 suspend 패턴.
- [낮음] (stability) **UI 가 hidden 을 거의 모름 — 복귀 시 레이아웃·보드 재그리기 보정 없음**
  - 상황: (다) 짧은 hidden 후 복귀, 또는 폴더블 접힘/회전 중 숨김. 리사이즈는 ResizeObserver 에 의존.
  - 근거: `public/games/reversi/index.html:2655 (hidden 확인만 하고 복귀 훅 없음)`
  - 수정: 오프로드 L6 패턴: visible 복귀에 resize + view.kick() 한 번.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/reversi/index.html — document visibilitychange/pagehide/blur 리스너 없음(:2579 blur 는 캔버스 키보드 커서 해제용뿐). 사용처 grep 결과 :1833,:2655 는 hidden 확인만`
  - L2 ✕ `public/games/reversi/index.html:1693-1728 AI 는 Worker 로 숨김 중에도 응답·착수. 자동정지·일시정지 없음, LpAutoPauseQ 미등록. 단 시간 제한이 없어 진행 손실은 적음`
  - L5 ✕ `public/games/reversi/index.html:924-935 SND ctx 'suspended' 만 resume, hidden/blur/pagehide 처리 없음`
  - M1 △ `public/js/lpRoomsTurn.js:343-345 턴 마감만(기본 0=없음). 입력 중립화 없음`
  - M2 ✕ `public/games/reversi/index.html:2453 timeout=easy AI, public/js/lpRoomsTurn.js:178,336-341 끊김 8초 뒤 봇 대행(bots:false 라도 off 좌석은 botDrive). public/js/lpRoomsCore.js:161 offPlay 20초 — away 유예 없음`

  </details>

### prism-hex

- 성격: 턴제 보드(프리즘 헥스 2-6인). 1인=봇/한 화면 local(턴 타이머 기본 45초), 온라인=lpRoomsTurn v2 · 멀티: turn v2 (v1 폴백, seats 2-6, late:takeBot, turnSec 30/45/60/90/0 기본 45, 봇 레벨 옵션)
- 요약: 프리즘 헥스는 수동 일시정지·deadline 보정 코드가 이미 있으나 숨김/blur 에 연결돼 있지 않고 1인 판 기본 타이머 45초가 이탈 중 무작위 수를 대신 놓게 해 5게임 중 1인 중단 처리가 가장 위험하다.

- [**심각**] (solo-interrupt) **1인 판 기본 45초 타이머가 전화 중에도 흘러 무작위 수가 대신 놓이고 봇은 계속 진행**
  - 상황: (가) 봇 상대 판에서 내 차례에 전화가 와 1~3분 통화. Android 는 숨김 타이머가 느리게라도 만료돼 randomMove 가 내 말을 놓고, 그 뒤 봇 차례도 진행, 내 차례가 다시 오면 45초 후 또 무작위 착수. iOS 는 JS 가 얼어 있다 복귀 직후 visibilitychange→armTimer 가 ms=0 으로 즉시 onTimeUp 을 실행해 돌아오자마자 무작위 수가 놓임. 기본 설정(45초)이 곧 손해 시나리오. 데스크탑 blur 도 무처리.
  - 근거: `public/games/prism-hex/index.html:1046(timer:45),1056-1058,1081-1093,1301-1302,2254`
  - 수정: 오프로드 L2 패턴 적용: 숨김/blur 순간 soloPausedAt 기록, 복귀 시 deadline+=경과·armTimer, 정지 중 onTimeUp·봇 setTimeout early return(paused 플래그는 이미 있음 — :2045 수동 정지 코드 재사용). 공용 LpAutoPauseQ 로 등록해도 됨(isActive: ROLE==='local'&&S.phase==='play'&&!paused).
  - 검증(confirmed→high): 반박에 실패했다. (1) 공용 모듈이 막아 주는지 확인했다. siteFooter.js:256 이 lpAutoPause.js 를 로드하지만 이 모듈은 게임이 LpAutoPauseQ 에 등록해야 동작한다. prism-hex/index.html 에는 LpAutoPause 등록이 전혀 없다(grep 0건). (2) 게임 자체 처리도 없다. 유일한 visibilitychange 핸들러는 index.html:2254 인데 복귀 시 renderHUD 와 armTimer 만 부른다. 숨길 때 paused 를 세우거나 deadline 을 미루는 코드가 없다. paused 는 수동 btnPause(:2042-2048)에서만 켜진다. (3) armTimer(:1081-1086)는 deadline-Date.now() 기반이다. 숨김 중 Android 에서는 setTimeout 이 늦게라도 만료돼 onTimeUp(:1087-1094)이 randomMove 를 두고, iOS 에서 JS 가 얼었다 복귀하면 ms<0 이라 약 40ms 뒤 즉시 무작위 수가 놓인다. 봇 setTimeout(:1301-1302)도 숨김 중 계속 진행된다. (4) 기본값이 setup.timer=45(:1046)라 기본 설정에서 그대로 발생한다. 같은 사이트의 다른 솔로 게임은 pause 를 갖는데 이 게임만 빠져 있다. 사이트 원칙인 자리 비움 자동 일시정지와 직접 충돌하는 확정 결함이다.
- [보통] (multiplayer) **온라인 게스트 이탈 시 20초 뒤 끊김 → 봇/무작위 대행, 타이머 만료는 무작위 수**
  - 상황: (라) 게스트가 30초 앱 전환: 내 차례 마감(45초 기본)이 오면 randomMove, 숨김이 길면 끊김 판정 후 봇(botLv 설정 수준)이 연속 대행. 프리즘 헥스는 한 수의 질이 크지만 무작위 수가 놓임. 방장이 숨기면 게스트 차례가 방장 타이머에 막혀 정지.
  - 근거: `public/games/prism-hex/index.html:2186; public/js/lpRoomsCore.js:161,1776-1777; public/js/lpRoomsTurn.js:50,178,336-345`
  - 수정: 커널에서 away 좌석 대행 유예(오프로드 M2) + 타이머 만료 시 timeout 은 무작위 대신 봇 레벨 easy 수. 방장 숨김 hb 는 이미 있으니 방장 시계 일시 연장(오프로드 M3 처럼 복귀 시 seen/act 갱신) 고려.
- [보통] (audio) **BGM 이 blur(전화 배너·창 전환)에서 안 멈추고, 일시정지 창이 떠 있어도 복귀 시 다시 재생**
  - 상황: (나)(가) 통화 배너만 뜨거나 데스크탑에서 다른 창 클릭 시 lpBgm 계속 재생. 수동 일시정지 창을 띄운 채 앱 전환 후 복귀하면 lpBgm 이 visible 에 무조건 play 해 정지 화면인데 음악이 나옴.
  - 근거: `public/js/lpBgm.js:283-293 (blur 없음, visible 무조건 play); public/games/prism-hex/index.html:2043-2048 (수동 정지 시 BGM 미정지)`
  - 수정: 오프로드 L5 패턴: lpBgm 에 blur/pagehide/freeze pause 추가 + 재개 조건에 '게임이 허용' 콜백(LpBgm.setGate) 도입, 효과음 AC 는 hidden/blur 에 suspend 하고 resume 은 ac.state!=='running' 이면 호출(iOS interrupted).

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/prism-hex/index.html:2254 visibilitychange 는 복귀 시 renderHUD+armTimer 만(숨김 순간 처리 없음), blur/pagehide/freeze 없음, LpAutoPauseQ 미등록`
  - L2 ✕ `public/games/prism-hex/index.html:1081-1093 armTimer/onTimeUp 은 숨김 중에도 만료되면 randomMove 를 대신 둠, :1301-1302 봇 setTimeout 도 계속. 일시정지는 수동 버튼뿐 :2043-2048(deadline 보정 포함 — 수동 때만)`
  - L5 △ `BGM 은 공용 lpBgm: public/js/lpBgm.js:283-293 hidden 에 pause / visible 에 play, blur·pagehide 없음(:295 beforeunload 만 stop). 효과음 AC 는 public/games/prism-hex/index.html:862-864 'suspended' 만 resume, 숨김 시 suspend 없음`
  - M1 △ `public/js/lpRoomsTurn.js:343-345 마감은 자리 비움 중에도 진행; 입력 중립화 개념 없음(턴제)`
  - M2 △ `public/games/prism-hex/index.html:2186 timeout=randomMove(무작위 수 — 오프로드의 '브레이크 후 유예' 대비 손해 큼), public/js/lpRoomsTurn.js:50,178 afk 2·끊김 8초 봇 대행, lpRoomsCore.js:161 20초`

  </details>

### mahjong-tw

- 성격: 턴제 보드(대만 마작 4인, 숨은 정보). 1인=봇 3명 local, 온라인=lpRoomsTurn v2 drive:'game' · 멀티: turn v2 (v1 폴백, seats 4-4, late:takeBot, migr:false, hidden:true — 방장 이전 불가)
- 요약: 대만 마작은 5게임 중 유일하게 1인 판의 숨김 정지·청구 마감 경과 보정을 직접 구현했지만, 방장 이탈이 곧 정지·5분 후 방 닫힘이고(방장 이전 불가) 온라인 청구·타패 마감에 away 유예가 없어 온라인 이탈 내성이 가장 약하다.

- [보통] (multiplayer) **방장이 전화·앱 전환으로 이탈하면 3명이 멈추고, 5분 넘으면 방이 닫힘(방장 이전 불가)**
  - 상황: (마) 4인 온라인에서 방장이 통화 1~3분. 판 진행·봇·마감 타이머를 방장 기기가 전부 돌리므로(drive:'game') iOS 등 JS 가 얼면 나머지 3명 화면이 정지(hostlost 표시만). 숨은 정보라 방장 승계도 막아 두어(migr:false, migratable:false) 5분(wdEnd) 넘으면 host_gone 으로 방이 닫혀 판 전체가 사라짐. 오프로드는 같은 상황에서 방장 60초 유예+마지막 pulse+자리 비운 시간만큼 게스트 seen 보정을 해 판을 죽이지 않는다.
  - 근거: `public/games/mahjong-tw/index.html:2446 (migratable:false,hiddenInfo:true,drive:'game'); public/js/lpGames.js:135; public/js/lpRoomsCore.js:1056,1075,160 (wd 시계 hidden×2·wdEnd 300000); public/js/lpRoomsTurn.js 의 migratable 분기`
  - 수정: 오프로드 M2/M3 패턴: 방장 숨김 구간에는 마감 시계를 멈추거나(복귀 시 CT.* 에 경과 가산 — 1인용 2233-2235 코드 재사용) 게스트 마감도 연장, wdEnd 를 오프로드처럼 60초 이상 유예로 늘리고 닫지 말고 '방장 대기' 화면 유지. 장기: 봉인 패 상태를 방장 로컬 저장(snapshot)해 재입장 복구.
  - 검증(downgraded→medium): 사실 관계는 맞다. mjSpec(index.html:2446)이 migratable:false, hiddenInfo:true, drive:'game' 이고 lpRoomsCore.js:1075 에서 dt>=wdEnd(300000, :160) 이고 !_migratable() 이면 host_gone 으로 닫는다. 같은 파일 :1065-1066 에서 방장 유예 60초는 gameId==='offroad' 만 받는다. 마작 온라인 방장은 visibilitychange 처리가 없다. index.html:2230-2235 는 ROLE!=='local' 이면 바로 return 한다. 그래도 심각(high)에서 내린다. (1) 방이 닫히는 조건은 방장 화면이 5분 연속 이탈하는 경우뿐이다. 통화 1~3분은 해당하지 않는다. 복귀하면 _noteWake(:1034-1038)와 lastHostAt 갱신으로 wd 가 리셋되고 hostlost 가 풀린다(lpRoomsCore.js:1055 base 계산). (2) 5분 이내에는 방이 죽지 않고 정지 후 재개이며, 방장 숨김 시 임계가 mult=2(:1056)로 늘어 오탐 승계도 없다. (3) 숨은 정보 게임이라 승계 불가는 보안상 의도된 설계이고(:577 의 migr/hidden 조건) 5분 컷은 방 누수 방지 장치다. (4) 남는 약점은 오프로드식 방장 60초 유예·게스트 seen 보정이 마작 등에 없다는 점, 그리고 온라인 방장이 숨는 동안 마감 시계가 흘러 복귀 직후 자동 처리가 날 수 있다는 점(미확인)이다. 이는 정지 시간이 매우 긴 경우의 영향이라 medium 으로 본다.
- [보통] (multiplayer) **게스트가 8~25초 자리를 비우면 청구를 놓치고 자동 타패, 20초 침묵 시 봇이 대행**
  - 상황: (라) 통화·알림창 확인 중에 상대 타패가 나와 8초(화료는 12초) 안에 청구 못 하면 자동 패스 → 화료 기회 상실. 내 차례는 25초 뒤 자동 타패(방금 뽑은 패 버림), 20초 넘게 침묵하면 '끊김'으로 봇 대행. 1인용엔 있는 숨김 정지가 온라인엔 없음.
  - 근거: `public/games/mahjong-tw/index.html:2099 (CLAIM_MS=8000,HU_MS=12000,ACT_MS=25000), 2158,2163-2166, 2104-2108; public/js/lpRoomsCore.js:161`
  - 수정: 오프로드 M2 유예 패턴: 방장이 해당 좌석의 hb 가 away(hidden)일 때는 청구 마감·타패 마감을 최대 N초(예 30초) 연장하고 한 번만 대행, 복귀 시 즉시 해제. 청구 마감 연장은 상대 진행을 늦추므로 hu 옵션이 있을 때만.
- [낮음] (solo-interrupt) **1인 정지는 visibilitychange 만 — 데스크탑 창 전환·통화 배너(blur)에선 청구 시간이 흘러 자동 패스**
  - 상황: (나)(가) 화면이 보이는 상태의 blur 에서는 paused 가 안 걸려 8초 청구 창이 지나 자동 패스. 봇은 계속 진행. 숨김(hidden) 경로는 정상 정지.
  - 근거: `public/games/mahjong-tw/index.html:2230-2236 (blur 리스너 없음)`
  - 수정: 오프로드 L1 패턴: window blur/focus 와 pagehide 에도 같은 pause/resume 로직 연결(1인 한정 유지).
- [낮음] (stability) **plan 타이머 콜백에 예외 격리가 없음**
  - 상황: 봇 타패·청구 응답 중 예외가 나면 그 plan 체인이 끊겨 1인 판이 멈춤(새로고침 후 이어하기 필요).
  - 근거: `public/games/mahjong-tw/index.html:2154-2166`
  - 수정: 오프로드 S4 패턴: 콜백을 try/catch 로 감싸고 실패 시 plan() 재호출 또는 publish({k:'resume'}).

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/mahjong-tw/index.html:2230-2236 visibilitychange 만(ROLE==='local' 한정). blur·pagehide·freeze 없음, LpAutoPauseQ 미등록 — 자체 구현이라 공용 불필요하지만 blur 는 누락`
  - L5 △ `public/games/mahjong-tw/index.html:1359 ac() 는 'suspended' 만 resume, hidden/blur/pagehide 에서 suspend 안 함. 숨김 중 plan 이 멈춰 신규 효과음은 거의 없음(1인). 온라인 방장은 숨김 중에도 봇 plan 이 돌아 효과음 가능`
  - M1 △ `public/games/mahjong-tw/index.html:2099,2158 내 차례 25초(ACT_MS) 후 방장 시계가 자동 타패(autoAct :2180) — 자리 비움 구분 없음. 청구(패 가져오기) 8초(CLAIM_MS)/화료 12초 후 자동 패스(:2163-2166)`
  - M2 ✕ `public/games/mahjong-tw/index.html:2104-2108 isAuto=K.seatInfo.botDrive(커널 off 20초+8초 → 봇), public/js/lpRoomsCore.js:161. 오프로드식 away 유예(게스트 10초/방장 60초 후 리타이어) 없음. lpGames.js:135 migr:false 라 방장이 5분(wdEnd) 넘게 숨으면 방이 닫힘 public/js/lpRoomsCore.js:1075`
  - S4 △ `public/games/mahjong-tw/index.html:2154-2166 plan 타이머 콜백 안 doAct/publish 에 try/catch 없음 — 한 번 예외가 그 순간 plan 체인을 끊어 판이 멈출 수 있음`

  </details>

### yacht

- 성격: 턴제 보드/주사위 (1인 vs 봇 · 한 화면 · 온라인). 실시간 연출은 있으나 시간 압박은 온라인 턴 타이머뿐 · 멀티: turn v2 (seats 2~4, late takeBot) — lpGames.js:138, 커널 lpRoomsTurn.js 직접 마운트(yacht:1563)
- 요약: 턴제라 전화·앱 전환으로 판이 깨지지는 않는다. 온라인은 공용 lpRoomsTurn 이 끊김·재접속·방장 유예·wake lock 을 모두 처리하고, 숨김 시 연출 스킵·튜닝 워치독도 갖췄다. 빈 곳은 iOS 'interrupted' 오디오 복구, 1인 저장 시점(연출 후), 온라인 마감이 away 를 모르는 점이다.

- [보통] (audio) **전화 수신 뒤 iOS 에서 소리가 돌아오지 않을 수 있음(AudioContext 'interrupted')**
  - 상황: iPhone 에서 플레이 중 전화를 받고 돌아오면 AudioContext 가 'interrupted' 상태인데 ctx() 는 'suspended' 만 resume 하므로 이후 굴림·확정 효과음이 새로고침 전까지 무음.
  - 근거: `public/games/yacht/index.html:832 if(ac.state==='suspended')ac.resume()`
  - 수정: 오프로드 L5 패턴 적용: state!=='running' 이면 resume, hidden/blur/pagehide 에 master gain 0+ctx.suspend(), 복귀 시 '보이고+음소거 아님'일 때만 resume (offroad:1340-1378)
- [낮음] (stability) **1인 판 저장이 '연출이 끝난 뒤'라 앱 강제 종료 시 굴림이 사라져 재굴림 가능**
  - 상황: 혼자/한 화면 판에서 굴림을 확정(commit)한 직후 1.6~1.9초 연출 중 앱을 강제 종료하거나 새로고침하면, 저장은 연출 종료(afterIdle) 뒤에야 일어나므로 이어하기는 굴리기 전 상태로 돌아온다. 나쁜 눈이 나왔으면 다시 굴릴 수 있다(되돌리기 어뷰징).
  - 근거: `public/games/yacht/index.html:1356 commit() 은 G 만 바꾸고, 1436-1439 afterIdle 에서만 save() 호출, 1351-1353 save/readSave`
  - 수정: 오프로드 M5 패턴 적용: commit 시점과 visibilitychange hidden/pagehide 때 즉시 localStorage 스냅샷(save()) — 연출 완료를 기다리지 말 것
- [낮음] (multiplayer) **온라인 턴 마감이 '화면 숨김'을 모르고 흐름 — 알림 확인·전화로 45초 넘기면 대신 굴려짐**
  - 상황: 온라인 게스트가 내 차례에 앱 전환으로 45초(기본) 비우면 방장이 hard 봇 최선수로 굴림+기록을 대행하고(g.tmo 로 그 턴 나머지도 자동), 2회 반복되면 afk 로 봇이 계속 둔다. 손해는 작지만(최선수) 의도치 않은 기록이 남는다.
  - 근거: `public/js/lpRoomsTurn.js:342 due=T.deadline+grace, 410-416 afk 판정 / public/games/yacht/index.html:1584-1585,1589`
  - 수정: 오프로드 M2 패턴 적용: c==='away'(화면 숨김) 좌석은 마감을 1회 연장(게스트 10초 유예), 복귀 시 즉시 afk 로 세지 않음 — 커널(lpRoomsTurn) 한 곳에서 처리
- [낮음] (solo-interrupt) **1인 vs 봇 판이 숨김 중에도 봇 턴을 끝까지 진행**
  - 상황: 봇 차례에 홈으로 나가면 botT setTimeout(스로틀)이 계속 돌아 봇 턴들이 지나가고, 복귀하면 사람 차례 직전 상태만 보인다(봇이 뭘 냈는지 못 봄). 오프로드 L2 의 '자리 비운 시간만큼 정지'가 없다.
  - 근거: `public/games/yacht/index.html:1439 botT=setTimeout(botStep..), 1706 hidden 핸들러가 botT 를 건드리지 않음`
  - 수정: 오프로드 L2 패턴 적용: hidden 에 clearTimeout(botT), visible 복귀 때 afterIdle() 로 봇 차례 재예약(또는 lpAutoPauseQ 등록)

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/yacht/index.html:1706 — visibilitychange 만 듣는다. pagehide·freeze·blur 없음(턴제라 판은 안전하나 소리·흔들기 정리가 hidden 한 경로뿐)`
  - L4 △ `public/games/yacht/index.html:1706 hidden 에 abortShake()·rattleStop 로 흔들던 컵 정리(1461). blur 에는 없음 — 포인터 캡처(1646)로 release 가 보장돼 실해는 작음`
  - L5 △ `public/games/yacht/index.html:826-833 ctx() 가 state==='suspended' 만 resume — iOS 'interrupted' 미처리. hidden 때 ctx.suspend()/master gain 0 없음(효과음이 짧고 rattleStop 은 1706 에서 처리). lpBgm 는 yacht 트랙 없음으로 self-skip`
  - M2 △ `public/js/lpRoomsTurn.js:336-342,50 (끊김 8초→봇, 마감+0.5초→timeout, 2회→afk) / public/games/yacht/index.html:1568,1589 turnSec 30/45/60, timeout=hard 봇 최선수. 'away(화면 숨김)'는 유예 없이 마감이 그대로 흐름`
  - S4 △ `public/games/yacht/index.html:1372 pump 연출은 try/catch 후 snapTo 로 복구. frame(1062) 자체의 예외 보호는 확인 못함`

  </details>

### omok

- 성격: 턴제 보드 (1인 vs AI · 둘이서 · 온라인 2인+관전). 시계 없음, 온라인만 턴 타이머 · 멀티: turn v2 (seats 2~2, late spectate, turnSec 0/30/60 기본 30, bots:false) — lpGames.js:141, omSpec public/games/omok/index.html:2193
- 요약: 턴제 보드라 앱 전환 자체로 판이 깨지지 않고, 온라인 재접속·승계·wake lock 은 공용 커널이 처리한다. 수 단위 자동 저장도 있다. 부족한 점은 온라인 30초 마감이 away 를 구분하지 않아 AI 가 대신 두는 것, iOS 오디오 복구, 1인 자동 이어하기다.

- [보통] (multiplayer) **온라인 30초 기본 턴 마감 — 전화·알림으로 자리를 비우면 AI 가 내 돌을 대신 둔다**
  - 상황: 온라인 대국 중 내 차례에 앱을 30초 이상 떠나면 방장이 AI(보통) 수를 내 돌로 두고, 2회 연속이면 afk 로 AI 가 계속 둔다(돌아와 '내가 할게요'를 눌러야 함). 오목은 한 수가 승패라 의도치 않은 수가 치명적이다. 화면이 숨겨진 'away' 와 무조작을 구분하지 않는다.
  - 근거: `public/games/omok/index.html:2197 turnSec def:30, 2203 timeout:(g,seat)=>v2Bot / public/js/lpRoomsTurn.js:342,410-416`
  - 수정: 오프로드 M2 패턴 적용: away 좌석은 마감을 한 번 연장(게스트 10초·방장 60초 유예) 후 timeout, 복귀 직후 즉시 afk 판정 금지. 마감 시 AI 수 대신 '시간 초과 패스/경고'를 옵션으로
- [보통] (audio) **전화 뒤 iOS 에서 소리 복구 안 됨(AudioContext 'interrupted')**
  - 상황: iPhone 에서 통화 후 복귀하면 ctx 가 'interrupted' 인데 'suspended' 만 resume 하므로 돌 소리·승리음이 새로고침 전까지 무음.
  - 근거: `public/games/omok/index.html:1229 if(SND.ctx.state==='suspended')`
  - 수정: 오프로드 L5 패턴 적용: state!=='running' 이면 resume, hidden/blur/pagehide 에 suspend, 복귀 시 resume(음소거 아님일 때만)
- [낮음] (solo-interrupt) **1인 판 새로고침/강제 종료 후 자동 복귀 없이 설정 화면 + 이어하기 버튼**
  - 상황: AI 대결 중 앱이 죽었다 다시 열면 설정 화면이 뜨고 '이어하기' 버튼을 눌러야 한다(저장은 수마다 되어 유실은 없음, 3일 만료). 오프로드처럼 자동 재개가 아니라 한 단계 더 필요.
  - 근거: `public/games/omok/index.html:1888-1892 saveSolo, 1901-1909 resumeSolo, 2337 resumeBtn 클릭 때만`
  - 수정: 오프로드 M5 패턴 적용: 부팅 시 미종료 1인 판이 있으면 자동 resumeSolo 또는 첫 화면에 눈에 띄는 '이어하기' 카드로 노출
- [낮음] (solo-interrupt) **AI 응답이 숨김 중에 도착해 돌 놓는 소리가 백그라운드에서 날 수 있음**
  - 상황: 내가 둔 직후 앱 전환하면 Worker 응답→setTimeout→doMove 가 숨김 중 실행돼 효과음이 난다(데스크탑 다른 창/Android 백그라운드). 한 수뿐이라 짧다.
  - 근거: `public/games/omok/index.html:1731-1737 done→doMove, hidden 가드 없음`
  - 수정: 오프로드 L2 패턴 적용: hidden/blur 동안 AI 착수를 보류하고 복귀 때 실행(또는 lpAutoPauseQ 등록)

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/omok/index.html — visibilitychange/pagehide/blur/freeze 리스너 없음(grep 결과 hidden 체크는 장식 타이머 1829·2499 뿐). 턴제라 판에는 영향 없음`
  - L5 △ `public/games/omok/index.html:1221-1231 actx() 가 'suspended' 만 resume, hidden/blur 처리 없음. 효과음이 단발이라 통화 중 새는 소리는 없으나 AI 가 숨김 중 둔 수의 효과음은 날 수 있음. lpBgm 는 omok 트랙 없음으로 self-skip`
  - M2 △ `public/js/lpRoomsTurn.js:336-342 끊김 8초→봇, 마감→timeout / public/games/omok/index.html:2197,2203 turnSec 30 기본, timeout=v2Bot(AI 보통 단계 수). away 유예 없음`
  - S4 △ `public/games/omok/index.html:1541 rAF 루프 예외 보호는 확인 못함(안전 폴백은 AI 쪽만 확인)`

  </details>

### janggi

- 성격: 턴제 보드 (1인 vs AI · 둘이서 · 온라인 2인+관전). 시계 없음, 온라인만 턴 타이머 · 멀티: turn v2 (seats 2~2, late spectate, turnSec 0/30/60/120 기본 60, bots:false) — lpGames.js:142, jgSpec public/games/janggi/index.html:2074
- 요약: omok 과 거의 같은 구조: 공용 커널이 재접속·승계·wake lock 을 처리하고 1인 판은 수마다 저장된다. 장기는 장고가 일반적인데 기본 60초 마감에 AI 가 대신 두는 점, iOS 오디오 복구 부재가 가장 큰 구멍이다.

- [보통] (multiplayer) **온라인 60초 기본 턴 마감 — 장고 중 자리를 비우면 AI 가 내 말을 대신 둔다**
  - 상황: 장기는 장고가 정상인 게임인데 기본 60초에 방장이 AI(보통)를 내 진영으로 대신 두고, 2회면 afk 로 AI 가 계속 둔다. 통화·알림·앱 전환 1분이면 판세가 바뀐다. 화면 숨김(away)과 무조작을 구분하지 않는다.
  - 근거: `public/games/janggi/index.html:2077 turnSec def:60, 2085 timeout:(g,seat)=>v2Bot / public/js/lpRoomsTurn.js:342,410-416`
  - 수정: 오프로드 M2 패턴 적용: away 좌석은 마감 1회 연장(10초 유예)·복귀 직후 즉시 afk 금지, 기본값을 0(무제한) 또는 120 으로 상향 검토
- [보통] (audio) **전화 뒤 iOS 에서 소리 복구 안 됨(AudioContext 'interrupted')**
  - 상황: 통화 후 복귀하면 ctx 가 'interrupted' 인데 'suspended' 만 resume 하므로 말 놓는 소리·장군 도장음이 새로고침 전까지 무음.
  - 근거: `public/games/janggi/index.html:1248 if(SND.ctx.state==='suspended')`
  - 수정: 오프로드 L5 패턴 적용: state!=='running' 이면 resume + hidden/blur 시 suspend
- [낮음] (solo-interrupt) **1인 판 재진입 시 자동 이어하기 아님(설정 화면의 이어하기 버튼)**
  - 상황: AI 대국 중 앱이 종료되면 수마다 저장돼 유실은 없으나, 재진입 시 설정 화면이 먼저 뜨고 버튼을 눌러야 한다.
  - 근거: `public/games/janggi/index.html:1665 saveSolo, 1891 resumeSolo, 2212 resumeBtn 클릭`
  - 수정: 오프로드 M5 패턴 적용: 부팅 시 자동 resume 또는 눈에 띄는 이어하기 카드
- [낮음] (solo-interrupt) **AI 착수가 숨김 중에도 진행되어 소리·상태가 백그라운드에서 변함**
  - 상황: 내가 둔 직후 앱 전환하면 AI 가 숨김 중 착수해 효과음이 날 수 있고, 복귀 때 판이 이미 바뀌어 있다(정보 부족).
  - 근거: `public/games/janggi/index.html:1675 afterMove→aiThink, hidden 가드 없음`
  - 수정: 오프로드 L2 패턴 적용: hidden 동안 AI 착수를 보류하고 복귀 때 실행

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/janggi/index.html — visibilitychange/pagehide/blur(캔버스 키보드 blur 2260 은 무관)/freeze 없음. 턴제라 판 영향 없음`
  - L5 △ `public/games/janggi/index.html:1245-1250 actx() 'suspended' 만 resume, hidden/blur 처리 없음. lpBgm 트랙 없음 self-skip`
  - M2 △ `public/js/lpRoomsTurn.js:336-342 / public/games/janggi/index.html:2077,2085 turnSec 기본 60, timeout=v2Bot(AI 수). away 유예 없음`
  - S4 △ `public/games/janggi/index.html:1532 rAF 루프 예외 보호는 확인 못함`

  </details>

### balloon

- 성격: 추첨/내기형 턴 파티 (1인 폰 돌려가며 + 온라인 2~8석, 숨은 파열점). 시간제한 없음 · 멀티: turn v2 (seats 2~8, late nextRound, hidden:true, migr:false) — lpGames.js:108. lpRoomsTurn 이 아니라 자체 V2 어댑터(LR.adapter kind:'turn', balloon:1449)
- 요약: balloon 만 공용 Turn 커널이 아닌 자체 어댑터라 가장 구멍이 크다. 최대 문제는 BGM·징글이 hidden/전화에 멈추지 않는 점(high)이고, 온라인은 턴 마감·away 유예 없이 대행 펌프가 나서 터질 수 있으며 방장 승계가 불가해 5분이면 방이 닫힌다.

- [보통] (audio) **BGM·파열 징글이 앱 전환/전화/잠금에도 계속 재생됨**
  - 상황: 풍선 룰렛에서 BGM(HTMLAudio 루프)이 도는 중 전화가 오거나 홈으로 나가면 visibilitychange 핸들러가 캔버스만 멈추고 음악은 그대로라, Android Chrome 은 백그라운드로 음악이 계속 흐르고 통화·다른 앱 소리와 겹친다. 터진 직후 11초 징글(jingle)도 숨김 중에 setTimeout(450ms) 뒤 울린다. 복귀 시 재개 로직도 없다(iOS 는 통화 중단 뒤 paused 로 남음).
  - 근거: `public/games/balloon/index.html:1012 (hidden 에 stop()만), 637-659 bgm/jingle Audio, 654 bgmPlay, 1145 setTimeout(jinglePlay,450), 1143 bgmStop 은 터짐 때만. lpBgm.js 는 balloon 트랙이 없어 self-skip`
  - 수정: 오프로드 L5 패턴 적용: hidden/blur/pagehide/freeze 에 bgm.pause()+jingle.pause()+ac.suspend(), 복귀 시 '보이고+음소거 아님+게임 화면 on'일 때만 bgmPlay 재개, ac.state!=='running' 이면 resume (offroad:1340-1378, 1685-1701)
  - 검증(downgraded→medium): 결함 자체는 사실이다. balloon/index.html:1012 의 visibilitychange 는 stop() 으로 rAF 만 멈추고 bgm/jingle(637-640, HTMLAudio)은 건드리지 않는다. 파일 전체에서 pause 는 bgmStop/jingleStop(655,659)뿐이고, 이 둘은 터짐·종료·음소거 때만 불린다(1143,1163,1169,668). balloon 은 LpAutoPause 에 등록하지 않았다(AutoPause 검색 0건). lpBgm.js:67 은 balloon 을 자체 엔진으로 보고 skip 하므로 lpBgm.js:283-286 의 숨김 시 pause 도 적용되지 않는다. siteFooter.js:254-258 은 lpAutoPause.js 를 싣지만 등록된 cfg 가 없어 onHide(lpAutoPause.js:133-143)가 아무것도 하지 않는다. 숨김 후 1145 의 setTimeout(jinglePlay,450)도 막는 코드가 없다. 복귀 시 재개 로직도 없다. 반박 근거는 영향 범위다. (1) 풍선 룰렛은 턴제 단발 라운드라 시간 압박이나 멀티 동기 타이머로 상태가 망가지지 않는다. rAF 정지로 화면은 멈추고 문제는 소리에 한정된다. (2) 징글은 약 11초 단발이라 영향이 짧다. (3) 지속되는 문제는 BGM 루프다. Android Chrome 에서 홈으로 나가도 음악이 계속 흘러 다른 앱 소리와 겹칠 수 있다. 통화 중에는 OS 가 오디오 포커스를 빼앗아 대개 자동 일시정지된다. 따라서 데이터·게임 상태 손상 없이 소리만 새는 UX 결함이라 high 는 과하고 medium 으로 낮춘다. 수정은 balloon 을 LpAutoPause 에 등록(pause 에서 bgm/jingle 정지)하거나 visibilitychange 에서 pause 하면 된다.
- [보통] (multiplayer) **내 차례에 자리를 비우면 ~28초 뒤 방장이 나 대신 한 번 펌프해 터질 수 있음**
  - 상황: 온라인에서 내 차례에 전화를 받으면 처음 20초는 'away'라 전원이 대기, 그 뒤 소켓 침묵이 20초 넘으면 'off', 다시 8초 뒤 방장 hBot 이 나 대신 1회 펌프하고 넘긴다. 후반 펌프는 위험률이 높아 내가 모르는 사이 터져 지게 될 수 있다. 턴 시간제한도 away 유예도 없다.
  - 근거: `public/games/balloon/index.html:1302-1311 hBot(g.tp<1 이면 hDeclare 펌프, 아니면 hPass) , 1449 turnSec 옵션 없음 / public/js/lpRoomsCore.js:161 offPlay 20000`
  - 수정: 오프로드 M2 패턴 적용: 대행은 '펌프'가 아니라 '패스'만 하도록(펌프 없이 넘기기 허용) + away 좌석에 10초 유예와 대기 중 표시, 복귀 즉시 무조작 판정 금지
- [보통] (multiplayer) **방장이 전화/앱 전환으로 5분 넘게 숨으면 방 전체가 종료됨(숨은 정보라 승계 불가)**
  - 상황: balloon 은 migratable:false 라 방장이 판 중 사라지면 승계 대신 hostlost 배너(24초 이후)가 뜨고, 5분 침묵이면 방이 'host_gone' 으로 닫힌다. 방장이 통화 5분이면 전원의 판이 끝난다. 오프로드는 판 중 방장 유예 60초가 있지만(다른 게임은 판 중 유예 0) 본 게임엔 별도 보호가 없다.
  - 근거: `public/games/balloon/index.html:1449 migratable:false / public/js/lpRoomsCore.js:1065-1066 (판 중 유예는 offroad 전용), 1073-1075 wdEnd 300000 이면 _closedBy('host_gone'), 160 wdEnd`
  - 수정: 오프로드 M2 패턴 적용: 방장 판 중 유예를 gameId 목록 방식으로 balloon 에도 확장하고 복귀 안내 배너 노출(공용 lpRoomsCore 한 곳). 방장이 hidden 일 때 상태/체인 스냅샷을 즉시 저장(오프로드 M5)
- [보통] (audio) **전화 뒤 iOS 에서 효과음(펌프·파열) 복구 안 됨**
  - 상황: 통화 후 복귀하면 AudioContext 가 'interrupted' 인데 'suspended' 만 resume 하므로 펌프음·파열음이 무음이 된다.
  - 근거: `public/games/balloon/index.html:481 if(AC&&AC.state==='suspended')AC.resume()`
  - 수정: 오프로드 L5 패턴 적용: state!=='running' 이면 resume
- [낮음] (solo-interrupt) **1인(핫시트) 판 중 새로고침·강제 종료하면 라운드가 통째로 사라지고 풍선도 새로 정해짐**
  - 상황: 폰을 돌리며 하던 판에서 앱이 죽으면 저장이 명단(lp_balloon_players)뿐이라 라운드·펌프 수·숨은 파열점이 모두 초기화된다. 터지기 직전에 새로고침하면 새 풍선으로 책임 회피가 가능.
  - 근거: `public/games/balloon/index.html:1066 명단만 localStorage 저장, 1075-1080 newRound 에 상태 저장 없음`
  - 수정: 오프로드 M5 패턴 적용: 파열점·펌프 수·턴을 hidden/pagehide 때 localStorage(10분 만료)에 저장하고 부팅 시 복원, 또는 복귀를 막지 않는 '이어하기' 카드
- [낮음] (stability) **온라인 화면 꺼짐 방지(wake lock) 없음**
  - 상황: 자체 어댑터 경로라 lpRoomsTurn 의 wake lock 획득이 적용되지 않아, 남의 차례를 기다리는 동안 화면이 꺼지고(복귀 시 away→재동기) 방장이면 판 진행이 멈춘다.
  - 근거: `public/games/balloon/index.html — LpWakeLock 호출 없음 / public/js/lpRoomsTurn.js:601 은 Turn 커널 전용`
  - 수정: 오프로드 L7 대안 적용: bind(r) 에서 LpWakeLock.acquire, 대기실·결과 단계 진입 시 release

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/balloon/index.html:1012 visibilitychange 로 캔버스 rAF 만 stop/start. BGM·징글 정리 없음, pagehide/blur/freeze 없음`
  - L5 ✕ `public/games/balloon/index.html:637-669 BGM·징글이 HTMLAudio 인데 hidden/blur/pagehide 에 pause 가 한 줄도 없음(1012 는 캔버스만). 480-481 ac() 도 'suspended' 만 resume. lpBgm 은 balloon 트랙 없음으로 self-skip 이라 공용 보호도 없다`
  - L6 △ `public/games/balloon/index.html:1010-1012 복귀 시 start()→fit() 로 캔버스는 재맞춤, 별도 resize 재시도는 없음`
  - L7 ✕ `public/games/balloon/index.html — LpWakeLock 호출 없음, 자체 어댑터라 lpRoomsTurn.js:601 의 획득도 거치지 않음, lpRoomsCore.js 에도 LpWakeLock 없음`
  - M2 ✕ `public/games/balloon/index.html:1302-1311 hBot — away 구분 없이 m.c==='off' 만 보고 8초 뒤 대행. 턴 마감 자체가 없음(turnSec 옵션 없음, 1449)`
  - S2 △ `public/games/balloon/index.html:1407 botT setInterval 은 unbind(1415)에서 해제, 480 AudioContext 1회. 다만 BGM Audio 는 initBgm 가드(634)로 1회`
  - S4 △ `public/games/balloon/index.html:1003-1009 frame 예외 보호 미확인`

  </details>

### roulette

- 성격: 추첨 연출 (1인 드래그·플릭 회전 + 멀티 방 추첨) · 멀티: draw v2 (v1 폴백 가능) — public/js/lpGames.js:102
- 요약: 게임 파일에는 visibilitychange·pagehide·blur 처리가 한 줄도 없지만, 1인은 rAF 가 멈추면 물리도 멈추고 dt 상한(0.25)이 있어 사실상 정지 후 이어진다. 멀티는 시드 결정적 재생과 방 시계 기준 경과 시간이라 숨김·복귀해도 결과가 일치한다. 구멍은 오디오(iOS 통화 후 'interrupted' 미복구), 드래그 중 입력 리셋, 숨김·blur 시 효과음·BGM 정지 부재다.

- [보통] (audio) **iOS 통화·앱 전환 뒤 효과음이 영구 무음 ('interrupted' 상태 미복구)**
  - 상황: 아이폰에서 룰렛을 쓰다 전화를 받고 돌아오면 AudioContext 가 'interrupted' 상태. g() 는 'suspended' 일 때만 resume 하고 clack 등은 state!=='running' 이면 return 하므로, 새로고침하기 전까지 딸깍·팡파르가 안 난다(화면은 정상이라 고장 원인을 알기 어렵다).
  - 근거: `public/games/roulette/index.html:484, :514, :573`
  - 수정: 오프로드 L5/resumeIfActive 패턴 적용: visible 복귀 시 state!=='running' 이면 resume(), 'suspended'뿐 아니라 'interrupted' 포함. 공용(lpAudio.js:50,56)에서 한 번에 고치면 4게임·다른 게임 전부 해결
- [낮음] (solo-interrupt) **드래그 중 전화·앱 전환 시 입력 상태가 남음**
  - 상황: 바퀴를 잡고 끄는 중 전화가 오면 pointerup 이 유실된다. dragStart/dragTarget 이 남아 복귀 후 바퀴가 옛 각도에 붙은 채로 있고, 다음 터치 전까지 반응이 이상하다. pointercancel/touchcancel 핸들러 없음.
  - 근거: `public/games/roulette/index.html:1748-1768, 1771-1800(onPointerUp)`
  - 수정: 오프로드 L4 resetControls 패턴 적용: hidden/blur/pagehide/pointercancel 에서 dragStart=null; dragTarget=null; hubPress=null; dragSamples=[]
- [낮음] (audio) **숨김·blur 때 효과음/BGM 을 끊지 않음**
  - 상황: 통화 배너만 뜨거나(숨김 없음) 데스크탑에서 다른 창을 클릭해도 BGM·효과음이 이어진다. lpBgm 은 blur 미처리, visible 복귀 시 무조건 play. 오프로드는 blur/pagehide/freeze 에서 gain0+suspend.
  - 근거: `public/games/roulette/index.html (리스너 부재), public/js/lpBgm.js:283-292`
  - 수정: 오프로드 L1/L5 패턴: visibilitychange+pagehide+freeze+blur 에서 master gain 0 + ctx.suspend(), 복귀 시 보이고 음소거 아님일 때만 resume. lpBgm 에 blur 추가는 공용 수정으로 해결
- [낮음] (stability) **init 에서 localStorage 접근이 try/catch 없음**
  - 상황: 사이트 데이터 차단·일부 사생활 보호 모드에서 localStorage 접근이 SecurityError 를 던지면 init() 가 첫 줄에서 죽어 게임 UI 가 초기화되지 않는다.
  - 근거: `public/games/roulette/index.html:1960, 1861`
  - 수정: try{saved=localStorage.getItem(...)}catch(_){} 로 감싸기(S3)

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/roulette/index.html — visibilitychange/pagehide/freeze/blur 리스너 없음(grep 0건). 공용 lpBgm.js:283(visibilitychange)·lpWakeLock.js:92·lpRoomsCore.js:2690 만 듣는다`
  - L2 △ `public/games/roulette/index.html:1637,1087 — 정지 로직은 없지만 rAF 정지 + dt 누적 상한으로 물리 시계가 멈춘다(복귀 후 이어짐). 정지 창·복귀 안내 없음, LpAutoPauseQ 미등록(grep 0건)`
  - L4 △ `public/games/roulette/index.html:1748-1768 dragStart/dragTarget — pointercancel·touchcancel·blur 리셋 없음(grep 0건). 드래그 중 전화가 오면 dragTarget 이 남아 바퀴가 그 각도에 고정`
  - L5 △ `public/games/roulette/index.html:484 'suspended' 만 resume, :514 state!=='running' 이면 무음 — hidden/blur 때 suspend·gain0 없음, iOS 'interrupted' 미복구. BGM 은 shared(lpBgm.js:283, blur 미처리·visible 무조건 play)`
  - L6 △ `public/games/roulette/index.html:2038 window resize 만 처리, visible 복귀 시 재측정 없음 (결과 화면엔 영향 적음)`
  - S3 △ `public/games/roulette/index.html:1960 init() localStorage.getItem 무방비(저장소 차단 시 init 중단), :1861 showResult 내 getItem 무방비, :2106`

  </details>

### team

- 성격: 추첨 연출 (플링코 드래프트 TD 연출 + 레거시 가챠 폴백, 멀티 방 추첨) · 멀티: draw v2 (v1 폴백 가능) — public/js/lpGames.js:107
- 요약: 1인은 TD 가 dt 상한 0.05 로 진행해 숨김 중 연출 시계가 멈추고, 멀티는 방 시계 기준 1/60 고정스텝 빨리감기(최대 1500스텝)에 catchingUp 동안 효과음·파티클을 끄는 가장 잘 다듬어진 구조다. 구멍은 iOS 오디오 'interrupted' 복구, 1인 WakeLock 부재, 폴백 경로의 setTimeout 연출 정도.

- [보통] (audio) **iOS 통화 뒤 효과음이 영구 무음 ('interrupted' 미복구)**
  - 상황: 아이폰에서 팀 뽑기 중/후 전화를 받고 돌아오면 AudioContext 가 'interrupted'. g() 는 'suspended' 만 resume 하므로 다음 뽑기에서 플링코 효과음이 전혀 안 난다(새로고침 전까지).
  - 근거: `public/games/team/index.html:611-612`
  - 수정: 오프로드 L5 패턴 적용: visible 복귀 시 state!=='running' 이면 resume. 공용 lpAudio.js 에서 일괄 수정 권장
- [낮음] (solo-interrupt) **1인 경로에 화면 꺼짐 방지가 없다**
  - 상황: 참가자가 많은 1인 뽑기(30~60초 연출)에서 폰 자동 잠금이 오면 숨김이 되어 연출이 멈춘다. 손해는 없지만 보는 도중 화면이 꺼진다. 방 경로(:4449)에는 있음.
  - 근거: `public/games/team/index.html:2931-2937 (TD.start 호출부에 LpWakeLock.acquire 없음) vs :4449`
  - 수정: startDropMachine 시작에 LpWakeLock.acquire('team'), TD onEnd/skip/stop 에서 release (L7)
- [낮음] (solo-interrupt) **TD 실패 시 레거시 폴백이 setTimeout 연출이라 숨김 중에도 진행**
  - 상황: TD 로드 실패 시 옛 가챠 경로는 drawNextTeam 을 setTimeout 으로 이어 가고 효과음·팡파르가 숨김 상태에서도 울린다. 드문 경로.
  - 근거: `public/games/team/index.html:2926, 2943(setTimeout fanfare→showResult)`
  - 수정: 폴백도 오프로드 L2 소프트 시계(숨김 시각 기록 후 복귀 때 보정) 또는 숨김 중 효과음 생략
- [낮음] (stability) **init 에서 localStorage 접근이 try/catch 없음**
  - 상황: 저장소 접근이 막힌 환경에서 init() 첫 줄 예외로 게임이 초기화되지 않는다.
  - 근거: `public/games/team/index.html:3431`
  - 수정: try/catch 로 감싸기(S3)

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/team/index.html — visibilitychange/pagehide/blur 리스너 없음(grep 0건). LpAutoPauseQ 미등록`
  - L2 △ `public/games/team/index.html:2619 dt=min(0.05,..) → 1인 TD 는 rAF 정지와 함께 연출 시계(clock)가 멈춘다. 멀티는 :2620-2623 방 시계 추격. 정지 창·복귀 안내 없음`
  - L5 △ `public/games/team/index.html:612 'suspended' 만 resume, hidden/blur suspend 없음. 따라잡는 동안 소리 억제는 ok(:2267 catchingUp). BGM(track1 1곡)은 shared lpBgm.js:283`
  - L6 △ `public/games/team/index.html:3806 window resize 만 처리, TD 는 :2657 onResize`
  - L7 △ `public/games/team/index.html:4449 v2 재생 때만 acquire, :4431 release. 1인(방 없음) 경로는 TD 시작 :2936 에 acquire 없음`
  - S3 △ `public/games/team/index.html:3431 init() localStorage.getItem 무방비, :3567`

  </details>

### ladder

- 성격: 추첨 연출 (사다리 타기 — 1인은 탭으로 구슬 출발, 멀티는 방 추첨) · 멀티: draw v2 (v1 폴백 가능) — public/js/lpGames.js:106
- 요약: 1인은 gameLoop dt 상한 0.05 와 rAF 정지로 사실상 정지 후 이어지고, 멀티는 절대 경과 시간 기준이라 복귀 결과가 일치한다. 취약점은 iOS 오디오 복구(userActivation 요구까지 겹침), 멀티에서 숨김 중 setTimeout 이 결과 화면과 팡파르를 먼저 띄우는 것, 1인 gameLoop 에 예외 보호가 없는 것이다.

- [보통] (audio) **iOS 통화 뒤 효과음 영구 무음 (interrupted 미복구 + 사용자 제스처 조건)**
  - 상황: 아이폰에서 사다리 중 전화를 받고 돌아오면 컨텍스트가 'interrupted'. getCtx 는 'suspended' 이면서 userActivation 이 살아 있을 때만 resume 하고 note() 는 state!=='running' 이면 return → 구슬 이동음·도착음·팡파르가 모두 사라진다.
  - 근거: `public/games/ladder/index.html:788, 793`
  - 수정: 오프로드 L5 패턴: visible 복귀 시 state!=='running' 이면 resume, 'interrupted' 포함. 공용 lpAudio.js 일괄 수정
- [낮음] (multiplayer) **멀티에서 숨김 중에도 타이머가 결과 화면과 팡파르를 띄움**
  - 상황: 방에서 앱을 전환했거나 다른 탭을 보고 있어도 setTimeout(fire) 이 시각대로 showResultScreen→Sfx.fanfare 를 실행해, 데스크탑 다른 탭에서는 팡파르가 울리고 돌아오면 구슬 이동은 못 본 채 결과만 보인다(결과 자체는 일치). 진동만 hidden 검사(:1718).
  - 근거: `public/games/ladder/index.html:2800-2806, :1715-1718`
  - 수정: 오프로드 L5 패턴: fire/showResultScreen 의 효과음을 document.hidden 이면 생략하고 복귀 시 상태만 갱신
- [낮음] (stability) **1인 gameLoop 에 예외 보호가 없음**
  - 상황: 그리기 중 예외가 한 번 나면 마지막 줄의 rAF 재예약에 도달하지 못해 구슬이 그 자리에서 굳고 결과 화면도 안 뜬다(1인). 멀티는 timer fire 가 보완.
  - 근거: `public/games/ladder/index.html:1543-1561`
  - 수정: 룰렛 loop(:1633-1658)처럼 본문 try/catch + finally 에서 rAF 재예약
- [낮음] (stability) **init 에서 localStorage 접근이 try/catch 없음**
  - 상황: 저장소 접근 차단 환경에서 init() 가 첫 줄 예외로 중단된다.
  - 근거: `public/games/ladder/index.html:1809`
  - 수정: try/catch 로 감싸기(S3)

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/ladder/index.html — visibilitychange/pagehide/blur 리스너 없음(grep 0건). LpAutoPauseQ 미등록`
  - L2 △ `public/games/ladder/index.html:1544 dt<=0.05 → rAF 정지 시 1인 연출이 멈춰 이어짐. 정지 창·복귀 안내 없음`
  - L5 △ `public/games/ladder/index.html:788 'suspended' + userActivation.isActive 일 때만 resume, :793 state!=='running' 이면 무음, hidden/blur suspend 없음. BGM 4곡은 shared lpBgm.js:283`
  - L6 △ `public/games/ladder/index.html:2132 window resize 처리, visible 복귀 재측정 없음`
  - S3 △ `public/games/ladder/index.html:1809 init() localStorage.getItem 무방비, :1912, :1941`
  - S4 △ `public/games/ladder/index.html:1543-1561 gameLoop 에 try/finally 없음 — drawLadder 예외 1회면 1인 루프 영구 중단(멀티는 :2800 setTimeout fire 로 결과는 확정)`

  </details>

### dice

- 성격: 추첨 연출 (3D 주사위 물리 쇼, 벌칙 빠른 굴리기) + 턴제 피그 핫시트(1기기 다인) · 멀티: draw v2 (v1 없음) — public/js/lpGames.js:105
- 요약: 쇼가 시드 결정적 시간표라 멀티 복귀는 안전하다. 1인 굴리기와 피그는 performance.now 절대 시계라 자리 비운 사이 연출이 소비되고, 피그 점수는 어디에도 저장되지 않아 새로고침·iOS 탭 폐기 때 전부 사라진다. BGM 파일은 없고 WakeLock 은 불필요하다.

- [보통] (solo-interrupt) **피그 게임 점수가 저장되지 않아 새로고침·탭 폐기 시 전부 소실**
  - 상황: 한 기기로 여럿이 돌려 가며 하는 피그 게임(수 분~십수 분)에서 전화를 받는 동안 iOS 가 탭을 폐기하거나 사용자가 새로고침하면 players[].score/turnScore/pigCurrent 가 날아가 처음부터 다시 한다. 룸 복구(lpr_recovery)는 draw 방 전용이라 핫시트에는 적용되지 않는다.
  - 근거: `public/games/dice/index.html:1463 startPigGame(메모리만), :1496-1530 pigRoll/pigHold — 저장소 쓰기 없음`
  - 수정: 오프로드 M5 패턴 적용: hidden/pagehide 때 {players,score,turnScore,pigCurrent,target} 을 localStorage 스냅샷(10분 만료, try/catch)으로 저장하고 부팅 시 복원 제안
- [보통] (audio) **iOS 통화 뒤 효과음 영구 무음 ('interrupted' 미복구)**
  - 상황: 아이폰에서 주사위 중 전화를 받고 돌아오면 컨텍스트가 'interrupted'. g() 가 'suspended' 만 resume 하므로 구르는 소리·결과음이 새로고침 전까지 안 난다.
  - 근거: `public/games/dice/index.html:523`
  - 수정: 오프로드 L5 패턴: visible 복귀 시 state!=='running' 이면 resume. 공용 lpAudio.js 일괄 수정
- [낮음] (solo-interrupt) **1인 굴리기·피그 연출이 자리 비운 사이 소비됨**
  - 상황: 굴린 직후 알림창을 열거나 앱을 전환하면 시계(performance.now)는 계속 흘러, 돌아오면 쇼가 끝난 결말 장면만 보이거나(굴리기) 피그 턴이 이미 버스트·다음 사람으로 넘어가 있다. 결과는 유효하지만 긴장감과 누가 걸렸는지 보는 순간을 놓친다. 데스크탑 다른 탭에서는 시각대로 효과음도 울린다.
  - 근거: `public/games/dice/index.html:1457, 1506, 1432-1440(시각 타이머), 1496-1530(dxWait)`
  - 수정: 오프로드 L2 soloPausedAt/soloPausedMs 패턴: 숨김·blur 시각을 기록해 복귀 시 t0 에 더해 쇼 시계가 멈추게 하고, 피그의 dxWait 체인은 숨김 중 대기
- [낮음] (stability) **init 에서 localStorage 접근이 try/catch 없음**
  - 상황: 저장소 접근 차단 환경에서 init() 가 첫 줄 예외로 중단된다.
  - 근거: `public/games/dice/index.html:1629, 1556`
  - 수정: try/catch 로 감싸기(S3)

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/dice/index.html — visibilitychange/pagehide/blur 리스너 없음. :1251 blink 만 visibilityState 검사. LpAutoPauseQ 미등록`
  - L2 △ `public/games/dice/index.html:1457,1506 elapsed=performance.now()-t0 절대 시계 → 숨김 동안에도 연출 시간이 흐르고 복귀하면 결말 장면. :1496-1510 피그는 dxWait(setTimeout) 체인이 그대로 진행`
  - L5 △ `public/games/dice/index.html:523 'suspended' 만 resume, hidden/blur suspend 없음. 늦은 이벤트는 late 로 소리 생략 :1426. BGM 파일 없음(public/assets/bgm/dice/README.md 만) → lpBgm 자체 스킵`
  - S3 △ `public/games/dice/index.html:1629 init() localStorage.getItem 무방비, :1556`

  </details>

### lots

- 성격: 추첨 연출형(긁어서 공개) — 1인·멀티 모두. 결과는 판 시작 때 확정 · 멀티: draw v2 (lpGames.js:109, kind=draw, migratable:true)
- 요약: 결과가 시작 시점에 확정되고 공개 시계가 방 시계 기준이라 전화·앱 전환으로 판이 깨지지 않는 구조다. 방 생명주기는 공용 lpRoomsCore 가 처리한다. 빠진 것은 hidden/blur 리스너와 효과음 suspend 같은 마감 처리, 게스트 공개 의도 재전송이다.

- [보통] (multiplayer) **게스트 '긁어서 공개' 의도가 오프라인 순간 조용히 유실, 재전송 없음**
  - 상황: 멀티 게스트가 제비를 다 긁은 순간 앱 전환·약한 망으로 소켓이 끊겨 있으면 intent('rev') 가 실패해도 catch(()=>{}) 로 삼켜진다. 내 화면에는 공개됐지만 방장·다른 참가자 화면에는 영영 안 열린다. 복귀 후 onState→applyLots 는 방장 쪽 rev 만 반영하므로 내 쪽만 앞서 있고 방장이 다시 열어줄 방법이 없다.
  - 근거: `public/games/lots/index.html:1314 (r.intent('rev',...).catch(()=>{})), 1352-1362 applyLots`
  - 수정: 오프로드 M3·M5 복귀 처리 패턴 적용 — intent 실패 시 pending 집합에 보관했다가 lpRoomsCore 복귀(_resync) 시점·재접속 시 재전송, 또는 복귀 때 B.rev 중 L.rev 에 없는 칸을 다시 intent.
- [낮음] (audio) **효과음 AudioContext 를 hidden/blur 때 멈추지 않고 iOS 'interrupted' 미처리**
  - 상황: 긁는 중 전화가 오면 대부분 pointercancel 로 소리가 꺼지지만, 전화 종료 후 iOS 가 ctx 를 'interrupted' 로 두면 unlock() 이 'suspended' 만 검사해 다음 제비부터 소리가 안 난다.
  - 근거: `public/games/lots/index.html:807 (c.state==='suspended' 만 resume), 806 ok() 는 state==='running' 요구`
  - 수정: 오프로드 L5 패턴 적용 — hidden/blur/pagehide 때 master gain 0 + ctx.suspend(), 복귀 시 state!=='running' 이면 resume (resumeIfActive 1364-1378).
- [낮음] (stability) **1인 이어하기에서 긁은 자국이 사라짐**
  - 상황: 일부 제비를 긁다 앱을 강제 종료·새로고침하면 공개 완료된 칸만 복원되고 반쯤 긁은 칸은 처음 상태로 돌아간다(결과는 동일).
  - 근거: `public/games/lots/index.html:1294 sessSave 는 B.rev 만 저장, strokes 미저장`
  - 수정: 오프로드 M5 처럼 hidden/pagehide 때 스냅샷 저장 훅을 추가하되 우선순위는 낮음.

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/lots/index.html — visibilitychange/pagehide/freeze/blur 리스너 전무(grep 0건). 판이 이미 확정돼 있어 큰 손해는 없음`
  - L5 ✕ `public/games/lots/index.html:803-808 — AU 에 hidden/blur/pagehide 때 master gain 0·suspend 없음, unlock 은 'suspended' 만 resume. BGM(LpBgm) 은 이 게임이 호출하지 않음. 긁는 소리는 포인터가 끊기면 같이 꺼지므로 실영향은 작음`
  - M5 △ `public/games/lots/index.html:1294-1297,747 — 1인은 sessSave(6시간)+이어하기 버튼으로 새로고침 복구, 단 자동 복귀 아님·긁은 자국(strokes)은 복원 안 됨. 멀티 재입장은 공용 lpr_active/lpr_recovery(1536-1537)`
  - S4 △ `public/games/lots/index.html:1098,1210 — rAF 재등록이 함수 끝에 있어 한 프레임 예외가 나면 루프 종료. 보호막 없음`

  </details>

### bingo

- 성격: 추첨 + 개인 카드 마킹(방장이 공 추첨, 자동 호출 타이머). 1인(v1 로컬)·멀티(v2 draw-session) · 멀티: draw v2 (+v1 폴백) — lpGames.js:110, adapter draw-session, migratable:false (bingo/index.html:2714)
- 요약: 멀티는 공용 lpRoomsCore 와 호출 상태 공유 덕에 게스트의 전환·복귀는 잘 버틴다. 약한 곳은 방장이다. 호출이 방장 한 명에게 묶여 있는데 승계 불가라서 방장이 오래 숨으면 모두의 판이 멈추고 5분 뒤 닫힌다. 효과음 복구도 iOS interrupted 를 놓치고, hidden 처리 자체가 없다.

- [보통] (multiplayer) **방장이 전화·앱 전환으로 숨으면 모든 참가자의 호출이 멈추고 5분 후 방이 닫힘**
  - 상황: 방장 폰이 호출 진행 중 전화를 받아 30초 넘게 백그라운드로 가면 호출 체인(방장만 공표)이 멈추고 게스트는 hostlost 상태로 기다린다. 승계 불가(migratable:false)라 300초가 넘으면 host_gone 으로 모두 방에서 쫓겨난다. 오프로드는 방장 60초 유예와 방장 넘김이 있다.
  - 근거: `public/games/bingo/index.html:2714 (migratable:false); public/js/lpRoomsCore.js:1062-1075 (wdEnd 300000 → _closedBy('host_gone'))`
  - 수정: 오프로드 M2 패턴 적용 — 방장 hidden 이면 하트비트에 away 를 실어 게스트에 '방장 자리 비움' 안내를 띄우고 유예(최소 60초)를 준다. 가능하면 체인 비밀값을 상태로 넘겨 승계 허용하거나, passRaceHost 처럼 방장 넘김 확인을 둔다.
- [보통] (audio) **전화 후 효과음이 돌아오지 않음(iOS interrupted)·백그라운드에서 소리 계속**
  - 상황: iOS 에서 통화 종료 후 AudioContext 가 'interrupted' 가 되는데 SFX.resume 이 'suspended' 만 검사해 이후 호출음이 무음이다. 반대로 데스크탑·안드로이드에서 다른 탭으로 가면 방장 자동 호출 효과음이 백그라운드에서 계속 난다.
  - 근거: `public/games/bingo/index.html:875-879 (ctx.state==='suspended' 만 resume), 2826 hidden 일 때 아무 처리 없음`
  - 수정: 오프로드 L5 패턴 적용 — hidden/blur/pagehide/freeze 때 master gain 0 + ctx.suspend(), 복귀 시 보이고 게임 중이고 음소거 아님일 때 state!=='running' 이면 resume (offroad:1340-1378).
- [낮음] (solo-interrupt) **hidden·blur 를 듣지 않아 1인 자동 호출이 자리 비운 사이 흐름이 끊김**
  - 상황: 1인 자동 모드에서 전화로 화면이 숨겨지면 공 1개가 반쯤 올라간 채 정지했다가 복귀 400ms 뒤 보호장치가 강제로 완료 처리한다. 배너만 뜨고 hidden 이 안 되는 경우(blur)는 그대로 계속 호출된다.
  - 근거: `public/games/bingo/index.html:2780-2818 (stuck 복구), 2826 (hidden 리스너 없음, blur 없음)`
  - 수정: LpAutoPause 등록 또는 오프로드 L1·L2 패턴 — visibilitychange hidden+pagehide+blur 때 autoTimer 정지, 복귀 시 재개 확인(1인 한정, isActive 는 방 없음 && drawMode==='auto').
- [낮음] (stability) **최상위 localStorage 읽기가 try 밖**
  - 상황: 사생활 보호 모드·저장소 차단 브라우저에서 597행이 예외를 던져 이후 스크립트가 로드되지 않는다.
  - 근거: `public/games/bingo/index.html:597`
  - 수정: lsGet 헬퍼처럼 try/catch 로 감싼다(S3).

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 △ `public/games/bingo/index.html:2826-2829 — visibilitychange(복귀 시만 동작, hidden 이면 return 2753)+pageshow 만. pagehide·freeze·blur·beforeunload 없음. hidden 에서 할 일이 전혀 없음`
  - L2 △ `public/games/bingo/index.html:1991-1997 scheduleAuto 의 setTimeout 이 hidden 중에도 돈다. v2 에서는 performDraw→__bv2.hostCall 로 곧바로 상태 공표(1334)라 방장이 데스크탑 다른 탭이어도 호출이 계속 나감. 모바일에선 타이머가 얼어 멈추고 복귀 시 2765 에서 재시작. 1인 v1 은 물리(RAF) 의존이라 공 1개에서 자연 정지 후 복귀 시 2780-2818 보호장치가 풀어줌`
  - L5 △ `public/games/bingo/index.html:875-879 SFX.resume 은 ctx.state==='suspended' 만 검사(iOS 'interrupted' 미처리), hidden/blur 때 mute·suspend 없음. 효과음 g()/prepare 는 ctx 1개 재사용(825). BGM 은 공용 lpBgm 이 hidden 에 pause`
  - M2 △ `public/games/bingo/index.html:2714 migratable:false → public/js/lpRoomsCore.js:1062-1075 — 방장 앱 전환 시 30초 후 hostlost lv3, 300초(wdEnd) 지나면 _closedBy('host_gone') 로 방 종료. 방장 숨김 유예 60초·승계(오프로드 awayLimit·passRaceHost) 없음. 게스트 쪽은 공용 처리`
  - M5 △ `public/games/bingo/index.html:1737-1760,1924 — 내 카드·마킹을 localStorage 4시간 저장, v2 는 공동 키에서 카드 재계산(1913). 재입장은 공용 lpr_recovery. 1인 새로고침 시 호출 이력은 복원되지 않음`
  - M6 △ `v2 는 체인 상태(R.cs) 기준이라 시계 의존이 적음. 호출 간격 타이머는 방장 로컬 setTimeout(1994) — 방 시계 기준 아님`
  - S2 △ `public/games/bingo/index.html:1960-1963 startGame 이 rafId 취소 후 재시작, heartbeat/워치독은 중복 가드(2387,2413). 다만 visibilitychange 리스너는 파일 로드 때 1회라 중복 없음`
  - S3 △ `public/games/bingo/index.html:597 — localStorage.getItem 이 try 밖(최상위). 저장소 차단 환경에서 스크립트 전체가 죽을 수 있음. 나머지 카드 저장(1738-1760)은 try/catch`
  - S4 △ `public/games/bingo/index.html:1317 drawDrum 이 예외 시 rAF 재등록 못 함`

  </details>

### lotto

- 성격: 추첨 연출형(물리 추첨기) — 1인은 로컬 물리, 멀티는 인증된 시간표 재생 · 멀티: draw v2 (lpGames.js:111, v1 폴백, migratable:true — lotto/index.html:3164)
- 요약: 멀티는 방 시계 기준 일정표 재생과 late 따라잡기 덕에 앱 전환·방장 이탈·새로고침 모두 잘 버티는 가장 모범적인 구조다. 약점은 1인 물리 추첨의 시계 정지 부재와 오디오다. 바람 소리가 백그라운드에서 계속되고 iOS interrupted 도 처리하지 않는다.

- [보통] (audio) **추첨 중 바람 소리 루프가 백그라운드에서 멈추지 않고, iOS 에서 전화 뒤 소리가 안 돌아옴**
  - 상황: 추첨 도중 다른 앱·탭으로 가면 startWind 의 루프 노이즈가 안드로이드·데스크탑에서 계속 들린다(통화 중 소리가 새는 것과 같은 문제). iOS 에서는 전화 종료 후 AudioContext 가 'interrupted' 로 남아 g() 의 'suspended' 검사에 안 걸려 이후 효과음이 전부 무음이다.
  - 근거: `public/games/lotto/index.html:964-980 (startWind 루프), 892-896 (state==='suspended' 만 resume), 1888,2000,2047 startWind 호출 / hidden 처리 없음`
  - 수정: 오프로드 L5 패턴 적용 — hidden/blur/pagehide/freeze 때 bus 게인 0 + ctx.suspend() + stopWind, 복귀 시 보이고 추첨 중이고 음소거 아님일 때만 resume(state!=='running' 이면 resume, offroad:1340-1378). windWanted 플래그가 이미 있어 복귀 시 startWind 재호출만 붙이면 됨.
- [보통] (solo-interrupt) **1인 추첨이 자리 비운 사이 반쯤 진행된 상태로 어색하게 멈춤**
  - 상황: 1인으로 추첨 중 전화가 오면 setTimeout 연쇄(뜸 들이기·포획 후 다음 공)는 계속 돌고 물리는 멈춰 공 하나가 튜브 입구에서 대기한다. 복귀하면 이어서 뽑히지만 드럼롤·바람 등 효과음 타이밍이 어긋나고 blur 만 일어난 경우(알림 배너)는 그대로 계속된다. 결과는 유실되지 않는다.
  - 근거: `public/games/lotto/index.html:2080-2095 (setTimeout 로 밸브 개방), 1388 (포획 후 setTimeout 연쇄), 1703 루프는 rAF`
  - 수정: 오프로드 L2 패턴 적용 — 1인일 때 hidden/blur 순간 soloPausedAt 을 찍고 정지 중 타이머를 보류, 복귀 때 자리 비운 시간만큼 시계를 뒤로 미룬다. 또는 lpAutoPause 에 isActive=()=>drawing&&!room 으로 등록.
- [낮음] (stability) **일부 localStorage 읽기가 try 밖**
  - 상황: 저장소가 차단된 환경에서 언어·닉네임 읽기가 예외를 던져 해당 핸들러가 중단된다.
  - 근거: `public/games/lotto/index.html:2325,2371,2577`
  - 수정: try/catch 로 감싼 헬퍼 사용(S3).

  <details><summary>기준 항목 근거(△/✕)</summary>

  - L1 ✕ `public/games/lotto/index.html — visibilitychange/pagehide/blur/freeze 리스너 없음(grep 0건). 복귀 처리는 LpWakeLock 공용뿐`
  - L2 △ `멀티: public/games/lotto/index.html:2957-2970 tick 이 R.clock() 기준 일정표를 재생하고 늦은 사건(late)은 무음 처리 — 정지 불필요. 1인: 2080-2095 뜸 들이기 setTimeout 과 1388 포획 setTimeout 이 hidden 중에도 돌고, 포획 자체는 물리(rAF) 의존이라 밸브가 열린 채 정지했다가 복귀 시 이어짐(데이터 손실 없음)`
  - L5 ✕ `public/games/lotto/index.html:964-980 startWind 가 루프 노이즈를 hidden/blur 와 무관하게 계속 재생, g()(892-896)는 'suspended' 만 resume 해 iOS 'interrupted' 미처리, hidden/pagehide 때 suspend·게인 0 없음`
  - S2 △ `public/games/lotto/index.html:2944-2946,2365-2367 — 시작마다 animId 취소 후 재등록, tick 은 R.iv clearTimeout 으로 중복 방지. 단 SFX wind 는 windNode 가드(967)로 중복 없음`
  - S3 △ `public/games/lotto/index.html:2325,2371,2577 — localStorage.getItem 이 try 밖인 위치가 있음(일부 호출 시 예외 가능), 다른 곳은 try/catch`
  - S4 △ `public/games/lotto/index.html:1727 loop() 가 함수 끝에서 rAF 재등록 — 프레임 예외 시 루프 종료. tick 은 사건마다 try/catch(2964)`

  </details>
