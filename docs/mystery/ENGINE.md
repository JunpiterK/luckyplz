# 그룹 미스터리 — 엔진 구조서 (아키텍트, 2026-12-18)

규칙·내용의 정본은 [DESIGN.md](DESIGN.md) · [CASE01.md](CASE01.md). 이 문서는 **여러 사람이 동시에 짜기 위한 경계**만 적는다: 파일, 전역 API, 이벤트, 데이터 모양, 시험 고리. 어기면 말하고(최종 보고에 적고) 이 문서를 고친다.

## 0. 한 장 요약

- 한 페이지 `public/games/mystery/index.html`. 코드는 `scripts/mystery/src/NN-이름.js|css`(원천), `python scripts/mystery/build.py` 가 페이지 **펜스 안**에 넣는다(펜스 안을 손으로 고치지 말 것). 사건 데이터(`scripts/mystery/case01/*.json`)도 같은 방식으로 인라인.
- 전역은 `window.MYS` 하나. 영역(area) 4개가 자기 이름 아래에만 쓴다: `MYS.rules`(순수) · `MYS.views` · `MYS.shell` · `MYS.room`(+`MYS.entry`). 공용 서비스는 core 가 가진다.
- **영역끼리는 서로의 내부를 부르지 않는다.** 부르는 것은 §6 의 공개 API 와 §5 의 이벤트뿐. 상태 변경은 core 의 `MYS.state.*` 변이 함수로만.
- 좌표 약속: 세계 m(x 동 0..4.4, y 북 0..5.8, z 위) · 각도 도 · 파노 = 가로 360° 요 전부 × 세로 피치 +45(위)..−65(아래), 3240×990, 9px/°, 열 0 = 요 −180, 가운데 열 = 요 0 = 북(+y), 요는 위에서 볼 때 시계 방향(+90 = 동) · 스테이지·평면은 이미지 왼쪽 위 기준 u,v ∈ 0..1.
- 에셋은 `/assets/mystery/c01/rNN.webp?v=<내용지문6>`. 지문은 `assets.json` 에서 온다(빌드 스탬프 금지).
- 언어는 ko·en. `luckyplz_lang` 이 `ko` 면 ko, 그 밖은 전부 en. `<html lang>` 은 ko 고정.

## 1. 파일 목록과 주인

`scripts/mystery/src/` — 이름순으로 한 장이 `<script>` 하나(문법 오류가 나머지를 죽이지 않게). CSS 는 이름순으로 한 `<style>` 로 이어 붙는다.

| 파일 | 영역 | 내용 |
|---|---|---|
| `00-tokens.css` | core | 팔레트(잉크와 등불)·간격·글자·**z 층**(§10) |
| `01-base.css` | core | `#mys` 레이아웃, 공용 버튼·시트·토스트·로더·모달 |
| `10-core.js` | core | `MYS` 네임스페이스, bus, clock, rng, store, i18n, ui, dev |
| `11-assets.js` | core | 에셋 로더(단계·재시도·자리표시) |
| `12-state.js` | core | 플레이어 state 컨테이너·변이 함수·저장(persist) |
| `13-round.js` | core | 라운드 상태기계·tick |
| `20-rules.js` | rules | 순수 규칙: 사건 뽑기·변형·시야 판정·사진·채점·순위·벌칙·힌트 |
| `21-lint.js` | rules | 데이터 린트(`MYS.rules.lint`) |
| `30-views.css` · `30-views.js` | views | 라우터(`MYS.views`) · 스테이지 · 평면도 |
| `31-pano.js` | views | 파노라마 뷰어(WebGL + 2D 폴백), 가림막 합성 |
| `32-zoom.js` | views | 토비의 확대 창, 사람 세우기 윤곽 |
| `33-closeup.js` | views | 클로즈업·탐정 1인칭 정지(`MYS.views.closeup`) |
| `34-camera.js` | views | 뷰파인더·눈 칩·셔터·사진 캡처 |
| `35-ambient.js` | views | 빗줄기·등대 스윕·시계 추·먼지·시점 전환 연출 |
| `40-shell.css` · `40-hud.js` | shell | 상단/하단 바(HUD), 토스트 위임 |
| `41-notebook.js` | shell | 수첩(사진·증거 / 사람 / 말) |
| `42-hints.js` | shell | 💡 램프·3단 힌트·자동 구제 |
| `43-accuse.js` | shell | 지목 화면(S6) |
| `44-reveal.js` | shell | 공개 재생(S7) |
| `45-result.js` | shell | 결과(S8) |
| `46-onboard.js` | shell | 첫 3분 안내·6초 시연(`onboard.demo`) |
| `47-sound.js` | shell | 합성 효과음 9개 |
| `50-room.css` · `50-room.js` | room | 방 어댑터·시작·제출 수집·마감·채점·벌칙·방장 승계·늦참·자리 비움 |
| `51-entry.js` | room | 혼자/친구와 진입 화면, 솔로 시작(`MYS.entry`) |
| `52-lobby.js` | room | 대기실 보조(룰 아이콘 3개·시연 호출·선적재·늦참 대기 화면) |
| `99-boot.js` | core | 데이터 파싱 → 모듈 init → 첫 화면 |

- **페이지 머리말(title·description·OG·JSON-LD)과 `lp-game-about` 구간은 room 영역이 맡는다**(`inject-game-about.py` 등으로). 펜스 밖이라 build.py 가 건드리지 않는다. 아키텍트는 골격과 순서만 만든다.
- 사건 데이터 파일: core 가 처음 판을 만들고, 이후 `case.json`·`strings_*.json` 의 **내용**은 rules, `geom.json`·`assets.plan.json` 은 장면 쪽(씬 엔지니어)이 고친다. 영역별 문자열은 **자기 파일**에 둔다: `strings.<area>.<lang>.json`(`views`·`shell`·`room`·`core`) — build.py 가 모두 병합하고 **같은 키가 두 파일에 있으면 실패**한다. 키 접두어: core `c.` · views `v.` · shell `s.` · room `r.` · 사건 내용(CASE01 §14)은 접두어 없음.

## 2. 빌드·페이지

- `python scripts/mystery/build.py` — 모든 원천을 펜스에 인라인(멱등). `--check` = 페이지가 원천과 같은지(다르면 종료 1). 펜스 3종 + 데이터 펜스:
  - `/*mys:css:start*/ … /*mys:css:end*/` (`<style>` 안) · `<!--mys:js:start--> … <!--mys:js:end-->`(원천 파일마다 `<script>` 하나)
  - `<!--mys:data:start--> … <!--mys:data:end-->` 안에 `<script type="application/json" id="mys-<이름>">`: `case` · `geom` · `plan` · `assets` · `strings-ko` · `strings-en`. `</script` 가 들어 있으면 빌드 실패.
- 페이지 골격 순서(R1): `<html lang="ko" data-game-text="native">` → `lp-ad-policy off` → viewport → build-check 펜스 → away-guard 펜스(`lots` 페이지 것을 그대로) → 캐시 메타 → title/description/canonical/OG(자리표시) → `<style>` → `<body>`: `#mys` + 데이터 펜스 + JS 펜스 → SW 해제 한 줄 → `/js/siteFooter.js?v=<lots 와 같은 스탬프>` → `lp-game-about` 펜스(비어 있음) → `</body>`.
- `#mys` 는 문서 흐름 높이 `100dvh` 의 가운데 열(최대 520px)이라 `lp-game-about` 가 자연히 한 화면 아래에서 시작한다. 수사 중에는 core 가 `html.mys-playing{overflow:hidden}` 을 걸고 진입·결과에서 푼다.
- `scripts/mystery/placeholder_assets.py` — `assets.plan.json` 의 모든 id 중 파일이 없는 것에 **글자가 쓰인 자리표시 webp** 를 만들고 `assets.json`(임시)을 쓴다. 진짜 파일을 `public/assets/mystery/c01/` 에 넣고 다시 돌리면 그 id 는 건드리지 않고 지문·크기만 갱신한다(`--force-ph` 는 자리표시만 다시 만듦). 그 뒤 `build.py`.

## 3. 사건 데이터 모양 (정본 예시)

모든 JSON 은 `scripts/mystery/case01/`. 문자열은 **코드에 한글을 박지 않는다.**

**`case.json`** (DESIGN §8 + 아래 차이) — 핵심 필드:

```jsonc
{ "schema":4, "id":"c01", "titleKey":"c01.title",
  "bins":{"S":{"eye":1.44},"T":{"eye":1.79}},                 // 눈 빈 2개(S=작은, T=큰)
  "cast":[{"id":"hale","h":1.86,"eye":1.76,"cls":"T","bin":"T","portrait":{"calm":"r31","caught":"r32"}} /*…4명*/ ],
  "witness":{"id":"toby","eye":1.30,"spot":"corridor_clock","pano":"r20","zoom":"r24",
             "patch":{"lit":"r21","T":"r22","S":"r23"},"zoomShadow":{"T":"r25","S":"r26"},"sil":{"hale":"r27", "…":"…"}},
  "slots":[{"id":"q1","spot":"side_table","place":"place.q1","target":"tgt.q1","panos":{"S":"r10","T":"r11"}} /*q1..q4*/ ],
  "streams":{"c":165,"l":90,"perm":51,"hide":119,"how":153},   // seed ^ 값 = 독립 난수 스트림
  "hides":[{"id":"scope","spot":"tele_eye","still":{"on":"r43","off":"r44"},"ev":{"on":"ev.scope.T","off":"ev.scope.N"},"whereKey":"where.scope","open":"r96"} /*chest*/ ],
  "evidence":[{"id":"ev.shards","from":"closeup","asset":"r41","spot":"case_south","mile":"M4"} /*…6*/ ],
  "how":{"options":["thief","wind","ice","chime"],"answer":"ice","qKey":"how.q"},
  "accept":{"who":"c","A":"…","B":"…","where":"hide","how":"ice"},
  "score":{"who":100,"A":40,"B":40,"where":20,"how":20,"speedMax":20,"speedFromSec":360,"speedSpanSec":240,"repeatMul":0.5,"hintCost":5,"hintMax":15},
  "forfeit":{"ratio":0.25,"min":1,"max":3,"noPenaltyIfAllRight":false,"includeAbstain":false,"minPlayers":2},
  "time":{"investigateMs":360000,"accuseExtraMs":60000,"revealMs":60000,"countdownMs":3000,"p2AtMs":180000,"reliefAtMs":270000,"lampIdleMs":90000},
  "practice":{"c":"maya","l":"oscar","perm":{"q1":"maya","q2":"hale","q3":"oscar","q4":"hannah"},"hide":"scope"},
  "reveal":[{"beat":"R1","t":0,"len":8000,"lines":["rv.r1"]} /*…R6*/ ], "hints":[{"mile":"M1","levels":["hint.m1.1","…"],"fx":["say","glow:corridor_clock","eye:toby"]} /*…M6*/ ] }
```

- **의도적 차이(DESIGN §8 대비)**: ① 숨김 id 는 `scope`/`chest`(DESIGN 의 `T`/`D` 는 체격 클래스 `T`(큰)·`S`(작은)와 글자가 겹쳐 사고 난다). ② 조사(`josa`)는 case.json 이 아니라 **문자열 키**(`name.<id>.topic/.subj`, `tgt.<q>.subj/.obj`)로 둔다(언어 데이터). ③ 가림막 패치 id 는 슬롯이 아니라 **파노별** `geom.pano[panoId].blockers[].layers`(같은 가림막도 파노마다 그림이 다르다).
- 변형 이름(`L`/`U`)은 데이터에 **의미 없는 이름으로 노출되지 않는다**(원칙 9): case.json 에는 `blocks:{"L":"S","U":"T"}` 만. `variantAt()` 가 코드로 계산.

**`strings_ko.json` / `strings_en.json`** — 평평한 `{키: 문자열}`. `{var}` 치환. 말 틀 `say.<id>` 의 `{place}`(=`place.<q>`)·`{tgt}`(=`tgt.<q>.subj`). 없는 키는 en → 키 그대로(개발 중 경고). 예: `"say.hale":"종이 칠 때 {place}에 있었네. 불빛에 {tgt} 번쩍했지."`.

**`assets.plan.json`** (CASE01 §13 의 기계판) — `items[]`: `{id, kind, px:[w,h], phase:"P0|P1|P1b|P2", kb, spot, eye, state, group?, order?, pano?, slot?, check?, note?}`. `kind` ∈ pano · patch · zoom · overlay · still · closeup · sprite · portrait · reveal. 예: `{"id":"r10","kind":"pano","px":[3240,990],"phase":"P1b","kb":360,"group":"q1","spot":"side_table","eye":1.44,"state":"none"}`, 패치 `{"id":"r50","kind":"patch","px":[431,705],"phase":"P1b","group":"q1","pano":"r10","slot":"q1","state":"L"}`. 머리의 `pano`, `phases`, `base` 는 로더가 읽는다. 전체 86장 ≈ 4.9MB.

**`assets.json`** — `{"set":"c01","base":"/assets/mystery/c01/","placeholder":true,"files":{"r10":{"f":"r10.webp","w":3240,"h":990,"kb":212,"v":"a1b2c3","ph":1}}}`. `v` = 파일 내용 md5 앞 6자리, `ph:1` = 자리표시.

**`geom.json`** — 장면 엔지니어가 실측으로 교체하는 파일(`"provisional":true` 가 있으면 임시). 모양:

```jsonc
{ "world":{"spots":{"corridor_clock":{"x":0.6,"y":-0.6,"z":0,"eye":1.3}}, "blockers":{"q1":{"x":3.1,"y":1.81,"w":0.5,"Ltop":1.573,"Ubottom":1.572}}, "mark":{…},"window":{…}},
  "stage":{"px":[900,1300],"spots":{"q1":{"u":0.5,"v":0.5}},"markers":{"blocker.q1":{"u":0.6,"v":0.55,"r":0.04},"dais_mark":{…}},"hot":{"shards":{"u":…,"v":…,"r":…}}},
  "plan":{"px":[900,680],"spots":{…},"hot":{"puddle":{"u":…,"v":…,"r":…},"prints_end":{…}}},
  "pano":{"r10":{"spot":"side_table","slot":"q1","bin":"S","eye":1.44,"start":{"yaw":-62.2,"pitch":0},
          "targets":{"q1":{"yaw":-62.2,"pitch":-0.6,"r":4}},                      // 셔터 조건: 대상 방위 ±frame.yawTol 안
          "hot":[{"id":"tgt","yaw":-62.2,"pitch":-0.6,"r":5}],                     // 핫스팟(탭 영역 ≥44px)
          "blockers":[{"slot":"q1","yaw":-62.5,"pitch":13.2,"size":47.8,"layers":{"L":{"id":"r50","rect":[842,285,431,705]},"U":{"id":"r51","rect":[842,0,431,286]}}}]},
          "r20":{"…toby…":"…","targets":{"toby":{…}},"patches":{"lit":{"id":"r21","rect":[x,y,w,h]},"shadowT":{…},"shadowS":{…}}}},
  "zoom":{"px":[1280,640],"ppd":30,"crossbar":{"y":280,"x0":415,"x1":861,"thick":6},"mark":{"x":571},
          "shadow":{"T":{"id":"r25","rect":[…]},"S":{…}},"sil":{"hale":{"id":"r27","rect":[…],"headY":234,"cls":"T"}}},
  "frame":{"vfov":75,"hfov":75,"yawTol":12,"edgeDragPx":20} }
```
`rect` = 그 이미지(파노·확대 창)의 픽셀 `[x,y,w,h]`. 현재 값은 아키텍트가 CASE01 §2 좌표에서 계산한 **임시 수치**(`"provisional":true`).

## 4. 라운드 상태기계 · 플레이어 state

**단계**: `entry → lobby → countdown → investigate → accuse → reveal → result` (→ `entry|lobby`). 솔로는 `entry → investigate` 로 바로(시계 없음, `t0=now`, `dur=Infinity`). 바꾸는 곳은 `MYS.round.go()` 하나(합법 전이만 통과, 아니면 `false`).

| 전이 | 누가 | 조건 |
|---|---|---|
| entry → investigate (솔로) | `entry`(room) → `round.begin({mode:'solo'})` | 혼자 하기 탭 |
| entry → lobby | room(`LpRooms` 이벤트) | 방 생성·참가 |
| lobby → countdown | room: `S.game` 수신 → `round.begin({mode:'room',seed,t0,dur,ent,code})` | 방장 시작 |
| countdown → investigate | **core tick**(각 기기 자기 `clock.now() ≥ t0`) | |
| investigate → accuse | shell 지목 열기(`gate.open`) 또는 **core tick** `now ≥ t0+dur`(강제, `meta.forced`) | 방만 강제 |
| accuse → investigate | shell 돌아가기 | 제출 전 · 강제 아님 |
| accuse → reveal | 솔로: shell 제출 → `round.soloSubmit()` / 방: room 이 `S.game.rv`·`x('rv')` 를 받고 | |
| reveal → result | shell(재생 끝·건너뛰기) | 방은 `board` 가 아직이면 결과 화면이 '기다리는 중' |
| result → entry/lobby | shell '한 판 더'·나가기 → `round.reset({to})` | 방장만 '한 판 더' |

방의 서버 쪽 진행(마감 틱 250ms·전원 제출·마감·채점·`res`·`x('board')`·`room.end()`)은 room 의 `50-room.js` 한 곳(방장 기기). 시간 문턱은 DESIGN §2.1.

**`MYS.state`** — 기기마다 하나. 읽기는 자유, 쓰기는 변이 함수로만(§5 core).

```js
{ v:1, mode:'solo'|'room', practice:false, caseId:'c01', code:null, phase:'entry',
  seed:0, round:null,           // rules.pickCase 의 결과(이 기기에서 계산, 전송 안 함)
  t0:0, dur:360000, ent:null,   // 방: 참가 pid 배열
  me:{pid:null,name:''},
  at:{view:'stage', spot:'corridor_clock', eye:null, yaw:0, pitch:0, standing:[]},  // standing = 확대 창에 세운 사람
  photos:[ Photo ], cards:[ {id:'ev.shards', at:ms} ], notes:{hale:'o'},            // notes 값 'o'|'x'|'?'
  seenTalk:{hale:true}, hints:{used:0, byMile:{}, lastProgressAt:0, relief:false},
  draft:null,                   // {w,pa,pb,wh,hw,fin} — 지목 화면 선택(초안)
  submitted:false, result:null, flags:{ring:true} }
// Photo (한 장의 사진 증거; id 가 곧 유일 키 → 같은 id 로 찍으면 교체)
{ id:'toby'|'q2:T', kind:'toby'|'sight', slot:null|'q2', spot:'globe', eyeOf:'toby'|'hale', bin:'toby'|'S'|'T',
  blocked:null|true|false,       // sight 만. UI 에 결과 낱말로 쓰지 않는다(썸네일이 말한다)
  yaw:0, pitch:0, at:ms, thumb:'data:image/jpeg;base64,…'(≤160px), stamp:{key:'ev.toby'|'ev.sight', vars:{name,place,tgt_name}} }
```

- **저장**: 방 `sessionStorage lpmys:<code>:<seed>` · 솔로 `lpmys:solo:<seed>`(이벤트마다 디바운스 200ms). 새로고침하면 `boot` 가 키를 찾아 `state` 를 복원하고 같은 단계로 돌아간다. 방은 `LpRooms` 의 `resume` 이 새로고침=종료로 처리하면 room 이 오버라이드한다. 솔로 기록·'해 본 조합'은 localStorage `lp_mys_seen`(연습 제외).
- 사진 `thumb` 은 5장 × ≈6KB 라 저장해도 된다.

## 5. 이벤트 버스와 사진 증거 경로

`MYS.bus.on(name, fn)` → 해제 함수. `emit` 은 동기, 리스너 예외는 격리(콘솔 + `MYS.dev.errors`). `request`(명령형 `:go`, `shutter`)와 `notify`(과거형 `…changed`·`…added`)를 구분한다. 페이로드는 평범한 객체.

| 이벤트 | 보내는 곳 | 페이로드 | 받는 곳 |
|---|---|---|---|
| `boot` | core | `{}` | 전부 |
| `lang` | core | `{lang}` | 전부(다시 그림) |
| `phase` | core | `{phase, prev, meta}` | 전부 |
| `round:ready` | core | `{state}` (`begin` 직후, `round` 파생 완료) | views·shell·room |
| `tick` | core | `{now, left, elapsed, phase}` (countdown·investigate·accuse 동안 250ms, 솔로 `left=Infinity`) | hud·hints·room |
| `time:up` | core | `{}` (방, `now≥t0+dur`) | shell(지목 강제) |
| `assets:progress` | core | `{phase, done, total, failed}` | 로더 UI |
| `assets:ready` | core | `{phase}` | views·room |
| `assets:fail` | core | `{id}` | shell(토스트 한 번) |
| `view:go` | 누구나 | `{view, spot?, eye?, yaw?, pitch?, glide?, from?}` (**요청**) | views |
| `view:changed` | views | `{view, spot, eye, prev}` | shell·hints·dev |
| `spot:arrive` | views | `{spot}` (미끄럼 끝) | shell·core(P1b 선적재) |
| `eye:changed` | views | `{eye, bin, same}` (`same` = 같은 체격 칩) | shell(토스트) |
| `look` | views | `{yaw, pitch, target, inFrame}` (≤15Hz) | hud·dev |
| `shutter` | 누구나 | `{}` (**요청**) | views(camera) |
| `photo:added` | core | `{photo, replaced}` (**변이 함수가 보냄**) | shell·hints·views |
| `photo:rejected` | views | `{reason:'noframe'\|'dup'\|'cap'}` | shell(토스트) |
| `gate:changed` | core | `{A, B, open}` | hud·accuse |
| `evidence:found` | views | `{id:'ev.shards', via:'closeup'\|'plan'\|'still', hide?:'on'\|'off'}` | core(→ `card:added`) |
| `card:added` | core | `{card}` | shell(수첩·토스트) |
| `zoomwin` | views | `{open, standing:[person]}` | shell(힌트 진행) |
| `note:set` | core | `{person, mark}` | shell |
| `hint:shown` | shell | `{mile, level, key, fx}` | views(fx 실행: 맥동·이동) |
| `accuse:draft` | shell | `{draft}` | room(초안 전송) |
| `accuse:submit` | shell | `{answer}` | room(방) / core(솔로 `soloSubmit`) |
| `submit:ack` | room | `{pid}` | shell |
| `result` | core·room | `{result}` (§6 `Result`) | shell(결과) |
| `reveal:start` / `reveal:done` | shell | `{}` | core(`go('result')`) |
| `toast` | 누구나 | `{key\|text, vars?, ms?}` | shell(hud) |
| `sound` | 누구나 | `{name}` | shell(sound) |
| `room:roster` | room | `{list:[{pid,name,host,on}]}` | shell·entry |

**사진 증거 경로(서명 행동 한 번)**

1. views: 눈 칩 → `eye:changed`, 뷰파인더에서 드래그 → `look{target,inFrame}`. `inFrame`(=대상 방위 ±`frame.yawTol` 안, 피치도 시야 안)은 `MYS.rules.frame(round, view)` 가 정하고 views 가 셔터 버튼을 켠다/끈다.
2. `shutter` 요청 → views/camera 가 현재 뷰파인더를 JPEG ≤160px 로 캡처 → `shot = {spot, eyeOf, bin, yaw, pitch, t:clock.now(), thumb}` → `rec = rules.photoMake(MYS.state.round, shot)`; `rec == null` 이면 `photo:rejected{noframe}`.
3. **유효성은 rules 가 정한다**: `rec = {id, kind, slot, spot, eyeOf, bin, blocked, stamp}`(`blocked` = `rules.sight()`).
4. views 는 `MYS.state.addPhoto(rec)`(core)를 부른다. core 가 안에서 `rules.photoPut(state.photos, rec)` 로 한 장 규칙(자리·빈당 1, 말 사진 상한 4, 토비 1, 같은 id 는 교체)을 적용하고 `{added, replaced, reason}` 을 돌려준다. `added` 면 `photo:added` 를, 아니면(`reason:'dup'|'cap'`) views 가 `photo:rejected` 를 보낸다. 같은 호출이 `rules.gate(photos)` 로 `gate:changed{A,B,open}` 도 보낸다(변했을 때만).
5. shell: 수첩 사진 칸에 카드 추가, 📷 n/2 갱신, **토비 사진이면 토스트 `ui.afterA`**, 사운드 `shutter`. hints 는 진행으로 센다(`lastProgressAt`).
6. 지목 화면: `rules.photoOptions(photos, accusedId)` 가 칸 A·B 후보(내가 찍은 것만)를 준다. 제출 `answer.pa`·`pb` 는 **사진 설명자**(`pa:1`, `pb:'q2:T'`)이고 방장은 사진을 검증하지 않는다(파티 게임) — `rules.scoreOf` 가 `pb` 로 `blocked` 를 다시 계산한다.
7. 지목 문턱: `gate.open` = 토비 사진 ≥1 **그리고** `blocked:true` 인 sight 사진 ≥1. 닫혀 있으면 HUD 의 지목 버튼이 `ui.locked`.

## 6. 영역별 전역 API

시그니처는 약속이다. 반환 `null/false/[]` 는 "없음". 영역 하나가 자기 파일을 통째로 바꿔도 이 모양은 유지한다.

### core (`MYS.*`)

```
MYS.mods.add(name) / has(name) / list()         // 'views.pano' 같은 이름으로 자기 등록
MYS.bus.on(name, fn)→off · once · off · emit(name, payload)
MYS.clock.now()→ms      // 라운드 공용 시간축(솔로 Date.now, 방 room.clock()). .useRoom(fn|null) .skew(ms)(dev만)
MYS.rng.mulberry32(seed)→()=>[0,1) · hash(str)→u32 · stream(seed,xor) · pick(r,arr) · shuffle(r,arr)→새 배열 · int(r,n)
MYS.store.get(k,def)/set/del (localStorage JSON, 예외 삼킴) · sget/sset/sdel (sessionStorage)
MYS.i18n.lang()→'ko'|'en' · setLang · t(key,vars?) · has(key) · fmt(str,vars) · apply(root)  // data-i18n / data-i18n-aria
MYS.data = {case, geom, plan, assets, strings:{ko,en}}   // 읽기 전용
MYS.assets.url(id) · rec(id)→{id,f,w,h,kb,v,ph} · load(id|[id],{prio})→Promise<{id,img,ok,ph,w,h}>(절대 reject 안 함)
           get(id)→캐시된 {img,w,h}|null · phase(name)→Promise<{ok,fail}> · group(name) · retryFailed() · failed()→[id]
MYS.state             // §4. 변이: set(path,val) addPhoto(rec)→{added,replaced} addCard(card) setNote(person,mark)
                      //          useHint(mile,level) setAt(partial) setDraft(draft) markFlag(k)
MYS.round.begin(opts)→state · go(phase,meta)→bool · left()→ms · elapsed()→ms · reset({to}) · soloSubmit(answer)→Result
MYS.persist.save() · load(key)→bool · key() · clear()
MYS.ui.el(tag,attrs,children)→Element · $(sel,root)· $$ · layer(name)→z 층 div · isOverlay(el)→bool · vib(ms) · reduceMotion()→bool · dpr()→≤2
MYS.dev.reg(name, elOrFn) · where(name)→{x,y,w,h}|null · names()→[] · log · errors[]
```
- `round.begin(opts)`: `{mode, seed, t0, dur, ent, code, practice}` → 새 state 를 만들고 `rules.pickCase` 로 `round` 파생 → `round:ready` → `go('countdown')`(방) / `go('investigate')`(솔로). 솔로 `seed` 가 없으면 `rules.pickSolo(seen)`.
- core 는 `MYS.round.go('investigate')` 에서 `html.mys-playing` 을 켜고, 수사 3:00(`time.p2AtMs`)에 `assets.phase('P2')`, P1 은 `round:ready` 때 시작한다.

### rules (`MYS.rules`, 순수 — DOM·`Date`·`Math.random` 금지)

```
pickCase(caseData, seed, {practice})→round    // {seed,c,l,uK,uL,K,perm:{q1:'maya',…},slotOf:{maya:'q1',…},variants:{q1:'L'|'U',…},hide:'scope'|'chest',howOrder:['ice',…]}
variantAt(round, slotId)→'L'|'U'              // 그 자리 사람이 c·uL 이면 K 체격을 막는 변형, l·uK 면 K 반대를 막는 변형
sight(round, slotId, bin)→{blocked}           // L 은 S 를, U 는 T 를 막는다 (case.blocks)
truthOf(round, personId)→bool                 // 그 사람의 말이 자기 눈으로 성립(=true)하는가
statement(round, personId)→{slot,placeKey,tgtKey,key:'say.hale'}
frame(round, view)→{target,inFrame}           // view={spot,bin,yaw,pitch}; geom.pano[…].targets·frame.yawTol
photoMake(round, shot)→rec|null · photoPut(photos, rec)→{photos,replaced,added,reason} · gate(photos)→{A,B,open}
photoOptions(photos, accusedId)→{A:[rec],B:[rec]}
stuck(state)→'M1'..'M6'|null · nextHint(state)→{mile,level,key,fx}|null     // 힌트 선택(순수)
scoreOf(caseData, seed, answer, ctx)→Score    // ctx={s:초(t0 기준), practice}; answer={w,pa,pb,wh,hw,hn,rp,fin}
                                              // Score={correct,total,parts:{who,A,B,where,how,speed,hint},stars:0..3}
rank(entries)→정렬된 entries[]                // (정답↓, 총점↓, 제출시각↑) · 1초 미만 동점은 ctx.fair 로
forfeit(entries, opts, fair)→{ids,reason}     // reason: 'normal'|'allRight'|'allWrong'|'solo'|'none'  (DESIGN §3.3)
pickSolo(seenList, rngSeed)→{seed,practice}   // 첫 판 practice, 이후 안 해 본 조합 우선
lint(caseData, stringsByLang, geom, plan)→{errors:[],warnings:[]}   // 21-lint.js
```
`Result` = `{score, rows?:[{pid,name,total,correct,stars,forfeit}], forfeit?:{ids,reason}, culprit, round}`. 사진 B 판정은 **자리 슬롯 = 지목한 사람이 선 자리, 눈 빈 = 지목한 사람의 빈, `blocked`** (이름이 아니라 빈으로 — 같은 빈 두 사람의 파노는 같다). 시험은 rules 쪽 `node --test`(384 조합 × 전 답안).

### views (`MYS.views`)

```
init(rootEl)                                   // #mys 안에 자기 층을 만든다
show(name, opts)                               // name='stage'|'plan'|'pano'|'zoom'|'closeup'|'still' · 'view:go' 의 구현
current()→{view,spot,eye}
stand(spotId, {eye?, yaw?, look?:bool, glide?:true})   // 탐정을 옮기고(스테이지 미끄럼 350ms), look 이면 1인칭으로
setEye(eyeId)→bool                             // 'toby'|사람 id|'detective' (자리에 맞는 칩만)
lookAt(yaw, pitch) · lookAtTarget(slotId|'toby')
pano.compose(panoId, round)→Promise<Canvas>    // §7, 자리 도착 때 한 번
zoomWindow.open() / close() / stand(personId, on) / standing()→[]
closeup.open(id) / close()                     // 'ev.shards'… 단서 · 탐정 1인칭 정지(still)
camera.shoot()→rec|null                        // 'shutter' 요청의 구현(사진 경로 §5)
ambient.setQuality('hi'|'lo'|'off')
hit(name)→{x,y,w,h}|null                       // dev 테스트용(내부적으로 MYS.dev.reg)
```
- 파노는 **WebGL 한 장 쿼드**(등장방형 → 원근, 가로 75°·세로 75° 뷰파인더). `MAX_TEXTURE_SIZE < 3240` 이거나 컨텍스트 실패면 2D 폴백(등장방형 크롭). 폴백으로 바뀌어도 사진·판정은 같은 규칙.
- **스테이지·평면은 `round.variants` 를 받지 않는다**(원칙 10). 가림막 표식은 변형 구분 없는 하나. 코드 리뷰와 `MYS.views.stage`/`plan` 의 함수 시그니처로 막는다(`variants` 인자 금지).
- pano 드래그는 `pointer events` + 캔버스에만 `touch-action:none`. **`touchstart preventDefault` 를 문서·루트에 걸지 않는다**. 시트·모달은 `MYS.ui.isOverlay(el)` 로 판별(모달 클릭 함정).

### shell (`MYS.shell`)

```
init(rootEl)
hud.set({phase, left, photos:[A,B], lamp, accuseState}) · hud.showTimer(bool)
toast(keyOrText, {vars, ms}) 
notebook.open(tab) / close() / tab()→'photo'|'people'|'talk' / cards()→[…] / goTalk(personId)   // goTalk = 그 자리로(+첫 판만 눈 미리 선택) → 'view:go'
hints.ping() / lamp()→bool / ask()→{mile,level}|null       // ask 는 rules.nextHint → 'hint:shown' → state.useHint
accuse.open() / close() / draft()→draft / submit()          // 길게 눌러 0.6초 → 'accuse:submit'
reveal.play({result, round, from?:ms}) / skip()
result.show(result) / hide()
onboard.start(kind:'solo-first'|'room') / skip() / demo.start(el) / demo.stop()   // 6초 시연은 lobby(52-lobby.js)가 호출
sound.play(name) / mute(bool) / muted()→bool               // name: rain clock bell shutter whoosh glass paper ice stamp
```
기본 소리: 방 모드 음소거, 솔로는 켬. `lpAutoPause` 는 솔로만 등록(방은 `isActive=false`).

### room (`MYS.room`, `MYS.entry`)

```
MYS.room.init()                      // LpRoomsQ 에 어댑터·UI.config 등록(없어도 솔로는 돈다)
active()→bool · isHost()→bool · pid()→string|null · code()→string|null · roster()→[{pid,name,host,on}]
hostStart({seed?})                   // ?seed 있으면 그 값, 없으면 LpFair.draw → S.game 먼저 쓰고 room.start({countdownMs:3000})
submit(answer, final:bool)           // intent 'accuse' (ack 까지 재전송 1.5·3·6초). 초안은 초당 1통으로 합친다
closeNow()                           // 방장 '지금 마감'
board()→Result|null · settings()→{bet,noPenaltyIfAllRight,includeAbstain} / setSettings(o)
copyNames() / openRoulette()
MYS.entry.show() / hide()            // 혼자 하기 · 친구와 하기 · (첫 방문 안내)  — 보이면 true
MYS.entry.startSolo({practice?, seed?})   // → MYS.round.begin
```
- 방 메시지는 DESIGN §2.3 의 네 종류뿐(`S.game` · intent `accuse` · `x('board')` · `x('rv')`). `S.game = {rd, st, seed, round, t0, dur, ent[], n, sub{pid:1}, rv, res[]}` — **정답은 싣지 않는다**. 방장은 `rules.scoreOf` 로 채점하고 `rules.rank`·`rules.forfeit(…,fair)` 를 부른다.
- 방은 `max:12`, `lateJoin:'nextRound'`, `seats:null`, `delta:true`, `canStart:()=>true`, `migratable:true`. 방장 기기 Wake Lock. 승계 즉시 게스트가 초안·최종 재전송. 등록(`lpGames.js` 등)은 이 영역의 몫이 아니다(운영자 공개 결정 뒤 `register.py`).

## 7. 가림막 변형은 이렇게 보인다

- 모든 파노는 **가림막 없이** 렌더한다. 가림막은 파노별·변형별 **RGBA 레이어**(파노 픽셀 좌표 그대로)다 — `geom.pano[panoId].blockers[].layers.{L,U} = {id, rect}`.
- 자리 도착 시 `views.pano.compose(panoId, round)` 가 오프스크린 캔버스(3240×990)에 파노를 그리고, 그 파노에 보이는 **모든** 가림막 `b` 에 대해 `variantAt(round, b.slot)` 의 레이어를 `rect` 위치에 얹는다. 이 결과 한 장을 텍스처/폴백 캔버스로 쓴다. 판마다 한 번만 합성하고 캐시한다(같은 `round.seed` 동안).
- 서 보지 않고도 멀리 보이는 가림막으로 추론할 수 있는 지름길은 의도된 것(CASE01 §6). 하지만 **사진 B 는 지목한 사람의 눈·자리**여야 한다.
- 에셋 요청이 판을 알리면 안 된다: 자리 도착 시 그 자리의 **두 빈 파노 + 모든 레이어(L·U)를 항상 함께** 받는다(`assets.group(slotId)`).
- 토비 파노는 불빛 켠 창(`lit`) 레이어를 `ambient` 가 스윕 때 깜빡이고, 그림자는 `witness.patch[K]`(K = `round.K`)를 **항상** 보이게 얹는다(스윕과 무관). 확대 창은 `zoom.shadow[K]` + 세운 사람 `zoom.sil[person]`(반투명).

## 8. 에셋 단계·실패 (DESIGN §9)

| 단계 | 시점 | 담는 것 | 로더 호출 |
|---|---|---|---|
| P0 | 페이지 로드 | 스테이지·평면·스프라이트·평온 초상 | `boot` 가 `assets.phase('P0')`(진입 화면은 기다리지 않고 뜬다, 시작 버튼만 대기) |
| P1 | 방이 열리거나 솔로 시작(`round:ready`) | `group:toby`(토비 파노·패치·확대 창) + `group:inspect`(클로즈업·1인칭 정지) | `assets.phase('P1')` — 솔로는 끝날 때까지 로더 덮개 |
| P1b | 자리에 가는 순간(`view:go`/`spot:arrive`) | `group:<slot>` 두 빈 + 모든 레이어 | `assets.group(slot)` |
| P2 | 수사 3:00 이후 | 공개 재연·들킨 초상 | `assets.phase('P2')`(plan 의 `order` 순서, 상태와 무관) |

- 로더: 동시 4개, 실패 시 0.8·1.6·3.2초 뒤 재시도(총 3회) → 그래도 실패하면 **글자가 쓰인 자리표시 캔버스**를 돌려주고 `assets:fail` 을 한 번 보낸다. **방을 막지 않는다.** 소비자는 `img.width` 가 아니라 `rec.w/rec.h`(인덱스 크기)로 배치하고 `drawImage(img,0,0,w,h)` 로 그린다.
- `Image.decode()` 는 숨은 탭·웹뷰에서 끝내 응답하지 않을 수 있다 → `onload` 로 쓰고 decode 는 0.4초 기다린 뒤 그냥 쓴다.
- 파일명은 중립(`rNN.webp`), 지문 `?v=`. 느린 회선용 저해상도 세트는 v1.1.

## 9. 시험 고리

- `?dev=1` → `window.__mys = {MYS, state(), round(), where(name), names(), events(n), pano(), skip(ms)}`. `where(name)` 은 `MYS.dev.reg(name, elOrFn)` 로 등록된 **화면 요소의 CSS px 사각형** `{x,y,w,h}`(숨어 있으면 `null`). 시험은 이 좌표를 `p.tap/click` 로 **진짜 입력**으로 누른다 — 상태를 직접 바꾸는 고리는 없다(`skip(ms)` 는 시계만 앞당긴다). `__mys.pano()` = `{yaw,pitch,target,inFrame,eye,spot}`. `__mys.round()` = 이 판의 정답 구성(시험이 정답을 알려고).
- 등록 이름 규약 `<영역>.<대상>`: `entry.solo` · `entry.group` · `onboard.next` · `ring.corridor_clock` · `spot.<spotId>` · `btn.stand` `btn.plan` `btn.notebook` `btn.hint` `btn.accuse` · `chip.eye.<id>` · `shutter` · `hot.window` · `btn.place` `chip.stand.<person>` · `tab.photo|people|talk` · `card.<id>` · `talk.<person>.go` · `acc.who.<id>` `acc.photoA` `acc.photoB` `acc.where.<id>` `acc.how.<id>` `acc.submit` · `reveal.skip` · `res.again`.
- `?seed=<n>` = 추첨 고정(솔로·방장). `?lang=ko|en`. 진짜 입력 시험은 `node scripts/frontier/shot.mjs <steps.mjs> --timeout 300`(한 번에 하나, 4분 이내).
- 순수 시험: `node --test scripts/mystery/rules.test.mjs`(rules 가 만든다 — 384조합 × 전 답안, 사진·문턱·벌칙). 페이지가 원천과 같은지: `python scripts/mystery/build.py --check`.

## 10. 규약

- **CSS**: 클래스 접두어 `mys-c-`(core) `mys-v-`(views) `mys-s-`(shell) `mys-r-`(room). 변수 `--mys-*`. **z 층은 `00-tokens.css` 의 `--mys-z-*` 만 쓴다**(없는 이름에 기본값을 달지 말 것): `stage 1 · pano 2 · ambient 3 · hud 10 · sheet 20 · modal 30 · toast 40 · fx 50 · boot 60`.
- 팔레트 「잉크와 등불」: 납작한 남색 면 · 잉크 외곽선 · 빗금, **따뜻한 색은 등불(`--mys-lamp`)뿐**. 터치 타깃 ≥44px, 글자 ≥14px, 화면 전체 흔들림·머리 흔들림 없음.
- **모달 클릭 함정**: 새 시트·모달 클래스는 `mys-sheet`/`mys-modal` 을 달아 `MYS.ui.isOverlay` 가 잡게 한다.
- 접근성: 모든 버튼에 `aria-label`(i18n), `prefers-reduced-motion` 이면 전환·빗줄기·스윕을 줄인다(`MYS.ui.reduceMotion()`).
- 한글을 코드에 박지 않는다. 사건 내용 문자열은 case 의 키, UI 문자열은 영역 파일.
- 새 전역은 자기 영역 이름 아래에만. 다른 영역 객체에 필드를 붙이지 않는다.

## 11. 차이(DESIGN·CASE01 과 다른 점) 모음

1. 숨김 id `scope`/`chest`(체격 `T`/`S` 와 안 겹치게). 2. 조사는 문자열 키. 3. 패치 id 는 파노별 `geom.pano.blockers.layers`. 4. 인텐트 `{w,pa,pb,wh,hw,hn,rp,fin}`(`mo` → `hw`; `hn` 힌트 단계, `rp` 이미 해 본 조합). 5. CASE01 §14.1 maya 틀 `…{장소}였어요` → `…{place}에 있었어요`(조사 오류 수정). 6. 방 어댑터 kind 는 DESIGN §10 의 `draw`(W2 지도는 `race` 도 검토) — room 영역이 실제 `LpRooms` 로 확인해 결정하고 이 줄을 고친다. 7. ENGINE 이 정하지 않은 것(결과 화면의 레이아웃, 사운드 합성 파라미터, 수첩 탭 모양)은 각 영역이 정한다.

## 12. 실제와 다른 곳 (통합 담당, 2026-12-18 — 코드가 진짜다)

1. **로더 덮개는 P0 만 막는다.** §8 은 "솔로는 P1 이 끝날 때까지 덮개"라 했지만, `13-round.js` 는 이제 스테이지 그림(`r00`, P0)이 없을 때만 덮는다. P1(토비 묶음·클로즈업·정지 ≈ 0.8MB)은 뒤에서 받고, 먼저 닿는 파노는 파노 덮개("그림을 받는 중")가 맡는다(`compose` 가 prio 6 으로 새치기). 200KB/s 에서도 스테이지는 1.7초에 열렸고 토비 파노는 7초에 도착했다. 방은 시계가 흐르므로 덮개 뒤에서 시간을 잃지 않는다.
2. **P2(공개 그림)는 지목 화면에서도 시작한다.** 3:00 이전에 지목하는 빠른 판이 공개 장면에서 그림을 처음 받지 않도록 `go('accuse'|'reveal')` 에서 한 번 시작.
3. **실패한 그림은 판에 박히지 않는다.** `compose` 가 못 받은 레이어가 끼면 합성본을 캐시하지 않아, 자리를 옮겼다 돌아오면 다시 받는다. 로더는 재시도가 성공하면 `failed()` 에서 뺀다. 그림이 없거나 받는 중이면 셔터는 꺼진다(`views.pano.loading()`) — 안 그러면 빈 그림이 사진이 된다. 재시도 단추는 없다(문구가 "자리를 옮겼다 돌아오면 다시 받아요").
4. **`html.mys-run`**: 수사·지목·공개·결과 동안 사이트 공통 떠 있는 단추(전체화면·도움말·메신저·dock 손잡이)를 숨긴다. 지목·결과 화면 글자를 가렸다.
5. **`MYS.dev.el(name)`** 추가 — `reg` 한 요소 자체(스크롤 맞추기용). `where` 는 그대로.
6. 대질 창(`.mys-s-askc`·`.mys-s-cmpc`)은 `.mys-s-dim`(absolute)에 가려 **버튼이 눌리지 않았다**(탭하면 딤을 눌러 창만 닫힘, 표시 안 남음) — `position:relative;z-index:1` 로 고쳤다.
7. 방 어댑터 kind 는 `draw`(§11-6 결정), `lobby:'full'`. 사진 도장 변수는 글이 아니라 키(`stamp.vars.name='name.hale'`, 언어를 바꿔도 맞는다). 가림 여부는 규칙이 정한다 — 보는 쪽이 넘기는 `occluded` 는 쓰지 않는다.
8. 토비 자리의 1인칭 파노에서는 셔터가 막혀 있고 사진 A 는 확대 창에서만 찍힌다. 연습 판 표식(`'practice'`)은 결과 화면(shell)이 `lp_mys_seen` 에 쓴다(core 가 아님).
9. 연습 사건은 시드가 매번 다른 값으로 찍히지만(`seed` 는 `pickSolo` 의 난수) 구성(c·l·perm·hide)은 `case.practice` 로 고정이다. 보기 순서(`howOrder`)만 시드를 따라 바뀐다.
10. 스텁 흔적 제거: `R.stub`·`V.stub`·`Sh.stub`·`Rm.stub`·`c.stub` 문구, 부팅의 '준비 중' 분기.

### 12-b. 셸 2차 수리 (셸 담당, 2026-12-18 — 코드가 진짜다)
- **가로 회전 안내 `.mys-rotate`**: 가로 + 낮은 터치 화면(`01-base.css`)에서만 보이는 덮개(z 9990). `99-boot.js` 가 만들고 낱말은 `s.rotate.t`·`s.rotate.s`(ko·en). 그 밖 화면에서는 `hidden`.
- **`MYS.bus.count(name)`**: 이름별 누적 발행 수. 200칸 고리(`bus.log`)는 틱에 밀려 시험에서 0 으로 셌다 — 제출 횟수 같은 것은 이것으로 센다. 시험 6.1·6.9.
- **진입 화면 `html.mys-entry`**: `99-boot.js` 가 진입 단계에서만 켠다. `40-shell.css` 끝의 규칙이 폭 ≤700px 에서 사이트 떠 있는 단추(`.lp-dock` 가로 한 줄 · `#lpMessengerLauncher`)를 위쪽 줄로 올리고 본문에 위 여백을 준다 — '같이 하기' 단추를 메신저 단추가 덮던 문제(S3). 공유 스크립트는 건드리지 않았다. 판이 시작되면 기존 `html.mys-run` 이 숨긴다.
- **새로고침 복원**: 솔로 공개·결과 단계에서 새로고침하면 결과 화면으로 돌아온다(`S.submitted && S.result` 일 때 `S.phase='result'` + `round.resume()`). 예전에는 진입 화면에 서 있었다. 시험 6.5·6.9.
- **지목 제출은 정확히 한 번(S6)**: `43-accuse.js submit()` 은 `sent`·`S.submitted`·`S.phase==='accuse'` 를 모두 요구하고 잠금을 건 뒤에만 `accuse:submit` 을 낸다. 길게 누름은 진행 중이면 재시작하지 않는다.
- **증거 B (S2)**: 용의자당 한 장(그 사람 눈 높이로 찍은 것 우선, 없으면 가장 최근) 2×2 격자. 어느 것이 가려진 말인지는 드러나지 않는다. 시험용 이름 `acc.photoB` · `acc.photoB.<id>` · `acc.photoB.of.<용의자>`.
- **결과의 '왜 그럴까요?'(S1)**: `45-result.js whyBlock` — 사진 둘(내 토비 사진·범인 자리 사진, 없으면 `Sh.u.pic` 이 그려 줌) + 두 줄(`s.res.why.k.T|S`, `s.res.why.blk`) + `[공개 다시 보기](s.res.replay)`. 맞든 틀리든 같다. 다시 보기 = `Sh.reveal.replay()`: 단계는 result 그대로, `reveal:done` 을 내지 않는다.
- **그림 도우미 `Sh.u.pic.shadow|sight|zoomCrop`** (`40-hud.js`): 확대 창·파노라마 시야를 `geom.json`·`plan.pano`·`MYS.assets.size` 에서 읽어 그린다. 고정 픽셀 없음 — 최종 그림이 크기가 달라져도 데이터만 바꾸면 된다. 공개 화면의 토비 창·말 자리 시야도 이것을 쓴다.
- **'붙잡힌' 초상(S5c)**: `Sh.u.face(id,size,true)` 는 늦게 오는 P2 그림이 안 왔으면 평온 초상을 먼저 보이고 도착하면 바꾼다. 지목 화면이 열릴 때와 공개 시작 때 네 장 모두 미리 불러 둔다(`Sh.u.warmCaught`).
- **공개 일시정지(S5a)**: 솔로(와 다시 보기)는 탭이 숨은 동안 멈추고 돌아오면 이어진다. 방은 방장 시계가 정하므로 멈추지 않는다. `Sh.reveal.state()` → `{beat, ms, paused, replay}`.
- **키보드(S7)**: `Sh.esc()` 가 가장 위의 하나만 닫는다(확인 창 > 수첩/대질 > 메뉴 > 힌트 카드 > 지목 화면). 수첩·메뉴의 따로 듣던 Esc 는 없앴다. 아무 초점이 없을 때 첫 Tab 은 `Sh.focusStart()` 가 게임 안(열린 시트 > 표식 > 주 단추)에서 시작시킨다. 초점 표시 3px.
- **소리 팔레트(S4)**: 셔터 · 종이 · 시계 종 · 공개 종 넷뿐(빗소리·휙·유리·얼음·도장 제거, 이름은 조용히 무시/종이로 대체). 마스터 0.45. 첫 손가락 전에는 문맥을 만들지 않는다. `shell_sound.steps.mjs` 로 확인(문맥 수·시작 노드·`LpAway` 게이트·음소거 저장).
- 안내 캡션(`46-onboard.js placeCap`)은 같은 자리에 다른 단추가 생기면 실제 위치를 재서 그 아래로 내려 앉는다(1인칭 창의 확대 단추와 겹치던 문제).
- (사람 그림 2차, 2026-12-18) `render_people.py` 는 이제 Blender·GPU 를 쓰지 않는다(`figures.py` 벡터 키트 + PIL, 한 장 5~15초). 명령줄은 그대로. 초상 r31~r40 은 320x320(16KB 이하), 칩·스프라이트 r01 은 같은 칸 배치로 새 머리에서 다시 만든다. 윤곽 r27~r30 은 안쪽 윤곽선(머리 꼭대기 행 = geom 의 headY - rect.y). r98 은 새로 굽지 않고 1차 그림에서 붉은 점만 지우고 중절모 뒷모습을 얹었다(원본은 scratch 의 r98_orig.webp).

### 12-views. 화면 담당 2차 수정 (2026-12-18, 코드가 진짜다)
11. **1인칭 뷰는 정사각이 아니다.** `--mys-vw`×`--mys-vh`(30-views.js `layoutFP`): 폭 = 장면 폭(PC 상한 500), 높이 = 남은 높이 − 눈 칩 줄(상한 폭×1.4, 가운데 정렬). 가로 시야는 1x 에서 `geom.frame.hfov` 고정, 세로는 화면 비율을 따르고 피치는 띠(+45..−65)를 벗어나지 않게 가둔다. `geom.frame.vfov` 는 사진 판정(`rules.frame` 의 피치 허용치)에만 쓰인다. `--mys-vf` 는 폭과 같은 값으로 남아 확대 창이 쓴다.
12. **확대**: `MYS.views.pano.setZoom/toggleZoom/zoom/zoomMax`. 단추(1× | 약 1.8× 알약, dev 이름 `btn.pz1`·`btn.pz2`)·핀치·휠·`+`/`-`. 한계 = 파노 실제 폭/360 px/° ÷ 화면 중앙 1x 의 CSS px/°(1~4). 자리를 바꾸면 1x, 같은 자리 눈 바꾸기는 유지. 끌기·관성·키·걸음은 배율에 비례해 줄어든다.
13. **사람 세우기(확대 창)**: 그림자는 물들임 위, 얇은 사람 색 테두리는 그 위. 머리 눈금 + 이름표(DOM 단추 `zoom.tag.<id>`)를 누르면 그 사람만 또렷. 칩 줄 끝 `지우기`(`btn.zclear`). 윤곽은 그림 알파로 그때그때 만든다(숫자 박기 없음).
14. **로딩**: `assets.panoSet(id)`(파노 + 두 변형 레이어 + 패치)로 자리에 서는 순간 그 눈높이 파노 한 장만, 이어 같은 자리 다른 눈, 사람이 4초 가만히 있고 절약 모드가 아닐 때만 나머지를 한 장씩. `assets.retry/busy` 추가, 대기 중 요청 우선순위 상향. 파노·클로즈업 덮개에 `다시 시도`(`btn.retry`·`btn.cretry`).
15. **복구**: 2초마다·탭 복귀 때 8×1 검사 캔버스 + 쓰는 합성본 한 점을 읽어 비면 새로고침 없이 재합성(`pano.state().recov`). GL 손실 중에는 GL 캔버스를 display:none 으로 빼지 않는다(복원이 미뤄진다) · `WEBGL_lose_context` 확장은 손실 뒤 getExtension 이 null 이라 init 때 쥐어 둔다.
16. 확대 창·클로즈업 장면은 `pointer-events:auto`(빈 자리로 아래 파노 단추가 눌리던 문제).

### 12.x 그룹 실측 시험 뒤 달라진 곳 (방 담당, 2026-12-18)
1. `10-core.js`(방 담당 파일 아님, 작은 추가): 개발 전용 `?dev=1&mt=<investigateMs>,<accuseExtraMs>` 가 `case.time` 을 얼리기 전에 덮는다. 시험이 짧은 판을 돌리려는 용도.
2. 대기실 상자(`52-lobby.js`): 규칙 줄이 맨 위, 시연·'처음이면' 는 `<details>`(창 높이 880 이상이면 펼침). 내기는 입력칸 한 줄(placeholder), 두 토글은 알약 체크. 폰(<=719px)에서는 `.lpr-lb` 가 스크롤되고 [시작] 줄은 아래 고정 — 상자가 명단·시작 단추를 밀어내던 문제.
3. 방 안에서는 `<html class="mys-inroom">`(`bind`/`unbind`). 공개 화면의 [건너뛰기] 를 왼쪽으로 옮겨 사이트 `lpr-hud` 알약에 안 가리게 한다.
4. '한 판 더' 는 결과 화면에서 곧바로 새 판을 시작한다(대기실을 거치지 않음). 따라서 2판째부터 방장이 내기·토글을 바꿀 UI 는 없다(`room.setSettings` 는 결과 단계에서 가능, 화면 없음) — 제품 공백, 운영자 판단.
5. 규칙 확인: 나머지가 모두 기권이고 정답자가 한 명뿐이면 그 한 명이 '정답자 중 최저' 로 벌칙을 받는다(`forfeit` 의 allRight 분기). 의도인지 운영자 확인 필요.
6. 비용(G11): 공용 방 코어의 하트비트(게스트 20초·방장 5초, 방송 1건 = 1+수신자 수 과금)가 대부분이라 12명은 약 6.4 과금/초 → 6분+1분 판 약 2,700~3,400. 판 전용 메시지(제출·표시·공개)는 합쳐 수십 건이라 미스터리 쪽에서 줄일 곳이 없고, 줄이려면 코어 `TM.gPlay/gLobby` 나 `S.hbx`(좌석 없는 방의 off 한계 45초 안에서 x2 까지)를 건드려야 한다.

### 12-c. UI 리뷰 마감 (fixui)
- 숨김 정지 그림 기록 카드 id 는 판이 정한 `ev.scope.T/N`·`ev.chest.D/N` 하나뿐(`33-closeup.js` spec('still').found). `K.open` 은 `ev.scope.*`/`ev.chest.*` 도 받아 정지 그림을 연다.
- `html.mys-playing` 은 `overscroll-behavior:none`, 페이지 viewport 메타에서 `maximum-scale`·`user-scalable=no` 를 뺐다(핀치는 파노 `touch-action:none` 이 막는다).
- 못 받은 그림 자리표시는 글자(id)를 쓰지 않는다. 시트(수첩·지목)가 덮은 동안 파노 앰비언트는 다시 그리지 않는다. 사라지는 장면(`.pre`)은 탭을 통과시킨다.
- 크기: `drawSight` ppd = 실제 파노 폭/360, `initGL` 필요 폭 = 실제 파노 폭, 확대 창 보이는 폭 = min(360, geom.zoom.px[0]).

### 12-d. 논리·방 리뷰 마감 (fixlogic, 2026-12-18)
- 방 `x` 리스너는 `(k, d, from)` — `from != null`(게스트가 보낸 것)이거나 내가 방장이면 board·rv 를 무시한다.
- `R.forfeit`: 나머지 전원 기권 + 정답자 1명이면 `reason:'none'`(정답자를 걸지 않는다).
- `Rm.soloAway(true)`(늦참 대기의 솔로 단추가 호출): 솔로 중(또는 누른 뒤 3초)에는 `room:wait` 를 다시 쏘지 않는다.
- 승계(`becomeHost` → `shiftClock`): 옛 오프셋만큼 `game.t0`·`rv` 를 옮기고(`game._sh` = 옮긴 ep) 모두의 `state.t0` 가 `game.t0` 를 따른다.
- `cleanBet` 금칙어: 라틴 = 단어 시작 경계, 한·일 = 공백 제거 부분 문자열. 걸리면 `r.toast.badBet`.
- `Core.accept`: `clockNow < t0 - 500` 인 제출은 `closed`. `hostStart`: 직전 판과 같은 (범인, 거짓말쟁이) 면 시드를 파생해 최대 8번 다시 뽑는다(`Rm._prevCL`, 방장 메모리).

### 12-e. 규칙·방 3차 (rules, 2026-12-18 — 코드가 진짜다)
- **기권 = 오답이 기본(감독 결정).** `case.json forfeit.includeAbstain` 은 `true`. 방 설정 `set.ab` 는 `Core.abOn(set)` 으로 읽는다 — **없으면(옛 방·옛 상태) 켜짐, 명시된 `0` 은 꺼짐.** `cleanSet` 의 기본 `ab:1`, `finalize`·`Rm.settings()` 도 `abOn`. 켜진 방에서 기권자는 총점 0 의 오답과 같은 취급(전원 오답·기권이면 '범인이 달아났어요'). 끈 방에서만 '정답자 혼자 + 나머지 전원 기권 → 벌칙 없음'과 '기권을 뺀 전원 정답 → 최저 한 명'이 남는다. 후자(전원 정답인데 기권자가 있음)는 결과에 `r.res.allRightAb`("낸 사람은 모두 정답…")를 쓴다 — `s.res.allRight`("전원 정답!")가 아니다. 대기실 라벨 `r.lobby.ab` = "안 고르면 오답 처리" / "No pick counts as wrong"(기본 체크).
  - 주의: 방을 떠난 사람(예: 승계 시험의 옛 방장)도 `ent` 에 있으면 기권 = 오답으로 걸릴 수 있다(G9b). 규칙대로지만 어색하면 운영자 판단.
- **내기 바꾸기(R2).** 방장 결과 화면 벌칙 칸에 조용한 글자 단추 `res.betedit`(`r.set.open`) → 작은 시트(`.mys-s-betsheet`, `fx` 층 z 1100): 대기실과 같은 입력 셋을 `Rm.lobby.form(into)` 로 그린다(내기 20자 · 두 토글). 값은 `Rm.setSettings` 로 방에 방송되고 **다음 판에 적용**된다(`hostStart` 가 `S.game.set` 을 읽음). 손님은 `room:set`(방 `state` 마다 설정이 바뀌었을 때만 발행) 을 받아 `45-result.js updateBet()` 이 내기 줄만 그 자리에서 바꾼다. 개발 이름 `res.betedit`·`res.bet.input|np|ab`·`res.betdone`.
- **메시지 절약.** `Rm.setSettings` 는 같은 값이면 방송하지 않는다(입력의 blur·change 가 연달아 와 같은 델타가 두 통 나가던 것). 로비 입력도 마지막으로 보낸 값과 같으면 안 보낸다. 판 중 어댑터 메시지(제출 intent·ack·sub 델타·board/rv x)는 1초 합치기·초안 변경 때만·ack 전 재전송만이라 더 줄일 곳이 없다 — 3인 1판 R1 실측은 전후 같음(`g:intent`·`h:ack` 10, `h:delta` 3, `h:x` 5, `h:state` 1, `h:phase` 4). 대부분은 공용 코어 hb(`h:hb` 43 + `g:hb` 39 중 과금 ≈ 320/538).
- **늦참 대기에서 연 연습 판을 나오면 방을 떠나던 버그(R4).** 메뉴 나가기·결과 [나가기] 가 `reset({to:'entry'})` 를 내고, 방 어댑터는 이를 '방 떠나기'로 읽었다. 이제 `Rm.soloAway(true)`(= `soloPlay`) 이후 `cur` 없이 오는 entry 리셋은 방을 유지하고 진입 화면을 걷은 뒤 `sync()` 로 대기 화면을 되살린다. `startRound`·`unbind` 가 `soloPlay` 를 지운다. 단위 시험 R4, 그룹 R4a/R4b(진짜 터치).
- 시험: `room.test.mjs` R1(기본·옛 상태)·R1(방 흐름 켬/끔)·R2·R3(새 시드 규칙: 모든 첫 시드에서 연속 두 판이 다른 쌍·같은 난수면 같은 결과·모든 기기 같은 판)·R4. `Rm._t.freshSeed` 를 시험용으로 내놓았다. 그룹: G1e·R2a·R2b·R4a·R4b 추가, G4a·G9b 기대값을 기권 = 오답으로 바꿨다.

### 12-e2. 보기(views) 마감 (2026-12-18 — 12-e 가 이미 '규칙·방'이라 이름을 달리했다. 코드가 진짜다)
- **크기 상수 없음.** 배치 계산은 `30-views.js` 의 `/*mys-layout:start/end*/` 순수 블록(`U.lay`)이 한 곳에서 한다 — 판 맞춤 `fit`, 상자 비율 `aspectBox`, 확대 창 `zoomScale/zoomPlace`, 이름표 `labelPlaceAll`, 가장자리 그라데이션 `edgeGradient`. 입력은 `geom.json`·`assets.json`(w,h)뿐이고 `tests/views-geom.test.mjs` 가 두 벌(case01 · `_staging/c01` 읽기 전용) × 폭 320/360/390/430/500 으로 지킨다. 최후 폴백(`LAST_RESORT`)은 assets·geom 둘 다 없을 때만.
- **근접 사진·정지 그림**: 상자는 자산 비율(`--mys-cw/--mys-ch`, `object-fit:contain`) — 정사각 강제 cover 가 아니다.
- **확대 창**: 보이는 폭 = `min(px[0], 12°·ppd)`(VIS_DEG 12), 한 배율로 그림·가로막대·머리 줄·그림자·실루엣을 같이 옮긴다. 640x640@32 와 1280x640@30 모두 맞다.
- **스테이지 판**: 좌우 꽉 채움(pad 0)에 위·아래는 그림 가장자리 평균색(16x1 캔버스, 캐시, 캔버스 잃음 뒤에도 다시 읽음) 그라데이션이 장면 배경이 되고 그림 위·아래 4% 는 마스크로 녹인다. `MYS.dev.edge` 에서 읽은 색 확인. 비 앰비언트(`.mys-v-srain`)는 그림이 아니라 장면 전체를 덮는다(보일 때·숨김 아닐 때·시트 안 열렸을 때만 돈다, 저사양 = 절반 해상도·22줄·10fps).
- **이름표**: 판 안·토스트 구역(장면 위 76px) 밖에서 토큰·다른 이름표·다른 점을 가리지 않게 4변×3정렬×거리 4단 + 둘레 고리 후보를 24가지 순서로 시도해 합계 점수가 가장 낮은 것을 쓴다(닿기만 해도 벌점). 움직이는 동안은 숨는다. 시험용 `MYS.views._.labelsAll(true)`(개발 전용), 하네스 hostile 6.12.
- **이 때 찾은 오래된 버그**: `.mys button{margin:0}`(0,1,1)이 `.mys-v-spot`(0,1,0)의 음수 마진을 이겨 표식 점이 실제 자리에서 우하로 22px 밀려 있었다(토큰·고리·이름표 모델은 제자리). `.mys .mys-v-spot|blk|hot|hit|hotz` 로 특이도를 올려 고쳤다. 새 44px 단추를 만들면 같은 함정에 주의.
- **파노**: 건강 검사 2초 틱은 8x1 프로브만 읽는다(큰 합성 캔버스는 보일 때·pageshow·glrestore 에서만). 앰비언트 비는 창이 시야 밖이면(`viewDeg()` 기준) 안 그리고, `U.lowEnd`(코어 ≤4 또는 메모리 ≤2GB)는 100ms 간격.
- **하네스**: `_round.mjs` 는 env `MYS_CPU=<배수>` 로 CPU 제한, `dumpWhy()` 가 실패 때 추적 꼬리·장면 상태를 찍는다. 개발 모드의 `MYS.dev.trace`(장면·보기·자리·단계·클릭 기록 200줄). hostile 6.11(1.8× 알약) · 6.12(이름표 전부) · 6.13(스테이지 섞임·비).
- **V3(first-run 3 간헐 실패) 원인**: Tab 이 브라우저 밖까지 나갔다 오면 돌아온 초점이 '자리 비움' 창을 띄우는데, 부하(CPU 4배)에서는 이 창이 표식 누름 직전/직후에 떠 클릭을 삼켰다(`spot` 이 null 인 채 `btn.stand` 가 '표식을 눌러…' 만 띄움). 게임 코드가 아니라 하네스 경합이었다 → `H.settleAway()`(창 상태가 0.8초 가라앉을 때까지 보고 창을 치움)·`H.T` 가 누르기 전에 창을 치우고 맨 위 요소가 게임 안인지 확인. 시간 고정 sleep 아님.

### 12-e3. 셸 3차 (shell, 2026-12-18 — 코드가 진짜다)
- **진입 화면 그림(S1)**: `51-entry.js buildHero` 가 상태 `'stage'` 자산(무대 판과 같은 파일 = 추가 내려받기 없음, 시험이 네트워크 1회를 잰다)을 `.mys-r-hero`(진입 화면의 형제, 같은 층 바로 앞)에 깐다. 크기 상수 없음: `object-fit:cover` + 위쪽 기준점 `50% 10%` + 남색 막(`.mys-r-hero-scrim`, 높이 640 이하는 더 일찍·짙게). 디코드가 끝나면 서서히 나타나고 그 전·실패 시엔 같은 남색 바탕. 글·단추는 아래에서부터 쌓는다(`margin-top:auto`, 넘치면 위에서부터 스크롤). 글 세 줄은 그대로. 시험 `shell_entry.steps.mjs`(5 크기 ko/en: 글자 상자 밑 가장 밝은 95퍼센타일 대비 — 제목 ≥3, 나머지 ≥4.5, 사이트 단추 겹침 없음).
- **수첩(S2)**: 판이 시작되면(`round:ready`·entry) 열 탭을 사진·증거로 되돌린다. 한 판 안에서는 마지막 탭을 기억. 목록 칸은 원래 flex 라 쟁반 바로 위에서 끝났다 — 모자란 건 높이였다(320x568 에서 목록 224px < 카드 229px). `max-height:700px` 에서 시트 93%·윗줄·쟁반 압축 + `scroll-snap`(카드 윗선). 시험 `shell_notebook.steps.mjs`.
- **램프(S3)**: `press()`: 귀띔이 없으면(`nextHint()` null) 지목이 열렸을 때 `s.hint.accuse`("핀: 사진 두 칸이 찼어요…"), 아니면 `s.hint.none`. 귀띔은 있는데 램프가 꺼짐: 지목이 열렸으면 accuse, 아니면 `s.hint.wait`("한동안 새 단서가 없으면 켜져요" — 새 카드·사진이 나오면 시계가 다시 시작한다는 사실을 말한다). 켜졌으면 귀띔 카드. accuse 는 점수를 깎지 않고 `useHint` 도 부르지 않는다. 시험 `shell_hints.steps.mjs`(`LANG_T=en`).
- **초점(S4)**: `01-base.css` 한 규칙이 `.mys :is(button,a[href],input,select,textarea,summary,[tabindex],[role=button]…):focus-visible` 전부에 3px 등불 고리 + 안쪽 2px·바깥 8px 어두운 후광. 윗줄·아랫줄·메뉴 팝오버는 상자 가장자리에 붙어 있어 안쪽 고리(`outline-offset:-3px`, 안쪽 그림자). 윗줄은 DOM 에서 무대보다 앞으로 옮겼다(자기 층 `hudtop`, z 는 hud 와 같음) → Tab 순서가 윗줄 → 장면(표식·말·단서) → 아랫줄. 초점 없는 첫 Tab 은 여전히 장면(`focusStart`)에서 시작하고 윗줄은 Shift+Tab. 시험 `shell_focus.steps.mjs`(22 정거장 고리·후광·잘림 없음·순서, 수첩 안 정거장).
- **초상·그림(S5)**: 바꾼 것 없음(점검 결과). 모든 초상 상자는 `face(id, cssPx)` 인자, 이미지는 100%×100% `object-fit:cover`, 공개 컷은 `MYS.assets.size(id)` 비율. 원본은 한 파일뿐이라 DPR3 폰도 같은 파일(320px 원본을 104 css px 상자에 = 3배 이상). 남은 160px 가정은 **셸 밖**: `34-camera.js` 의 사진 썸네일 `capture(160)`(JPEG) 이 수첩 대질 창 `.mys-s-thumb.big`(132 css px, 정사각 cover)에 쓰여 DPR2+ 에서 흐리다 — 화면 담당 몫.
- **첫 판 무게(S6)**: 283KB 글꼴 스타일시트는 페이지 머리의 `<link href="fonts.googleapis.com/css2?family=Noto+Sans+KR…">`(게임 자기 머리, 공용 스크립트 아님)였다. 제거했고 `--mys-font` 는 시스템 글꼴(`system-ui … 'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR'(있으면) …`). 다른 게임 둘(ladder·tetris)은 같은 구글 글꼴을 그대로 받는다 — '다른 게임이 쓰는 시스템 글꼴 목록'은 없었다. 유휴 미리받기 가드는 이미 있다: `31-pano.js saveData()`(`saveData` 또는 `effectiveType` 2g/slow-2g)가 `schedIdle`·`idleStep` 양쪽에서 걸린다(시험 `shell-static.test.mjs` 가 navigator.connection 을 바꿔 가며 같은 함수를 실행).

### 12-f. 규칙·방 4차 (fixrules, 2026-12-18 — 코드가 진짜다)
- **나간 사람 꼬리표(E1).** `finalizeNow` 가 마감 때 `R.roster()` 에 없거나 `c:'off'` 인 참가자를 `left` 로 `Core.finalize` 에 넘기고(공용 코어는 나가기 bye 를 명단에서 지우지 않고 off 로 남긴다 — 실측: 처음엔 명단 부재만 봐서 G13 이 실패했다), 그중 **답이 없는 사람**(기권·사라진 답)만 압축 행에 `lf:1`. 낸 뒤에 끊긴 사람은 정상 채점이라 꼬리표 없음. `unpack` 은 행마다 `left`·`lost`. 결과 순위표·벌칙 칩은 `45-result.js who(x)` = 이름(없으면 `?`) + ` (나감)/(left)`(`r.res.left`). **규칙은 그대로 — 나가도 기권(오답)이라 걸린다.** 이름 복사·룰렛 열기는 꼬리표 없는 이름. 벌칙 칩은 결과 행에서 그리므로 걸린 사람이 이미 방에 없어도 그대로 그려진다(별도 벌칙 연출은 코드에 없다).
- **사라진 답(F1).** 방 상태 `game.sb`(한 번이라도 '냈다'고 적힌 pid 의 합집합)를 `publishSubs` 가 키운다 — 승계한 방장이 `sub` 를 자기 메모리로 다시 써도 `sb` 는 남는다. `Core.finalize` 는 `H.subs` 에 없는데 `sub`/`sb` 에 있는 pid 를 `lost` 로 보고 `R.evaluate` 입력에서 뺀다(정답 풀·오답 풀 어디에도 없음), 표 맨 아래에 `lo:1` 행으로 붙인다. 화면: 별 칸 `?`, 내 카드 `r.res.lost`. 마지막 flush(1초) 전에 낸 답은 방에 기록이 없어 못 가려낸다(받아들인 한계). 나가고 안 낸 사람은 여전히 기권.
- **안 고르면 오답 안내(F2).** 손님 대기실 `.mys-r-abis`("안 고르면 오답", `r.lobby.abIs`, `includeAbstain` 일 때). 마감 10초 전(`time.autoSubmitWarnMs`) 고른 것도 초안도 없으면 `r.toast.noPick` 한 번(`G.warned`). 지목 화면 쪽(`43-accuse`)의 "닫힘 {t}" 줄은 화면 담당 몫으로 두었다.
- **직전 쌍은 방 상태에(F3).** `game.pcl`("범인|거짓말쟁이"). `hostStart` 가 읽어 `freshSeed(seed, prev)` 에 넘기고 새 판에 쓴다. `sync()` 의 대기실 초기화가 `pcl` 을 남긴다. `Rm._prevCL`(모듈 변수)은 `freshSeed` 를 인자 하나로 부르는 순수 시험 경로에만 남았다.
- **힌트 값은 늘 지금(F4).** `complete()` 가 `hn` 을 `MYS.shell.hints.cost()`(없으면 `used − free`)로 덮어쓴다. `hint:shown` 때 초안이 있으면 새 hn 으로 초안을 다시 보낸다 — 잠긴 폰의 초안을 방장이 확정해도 값이 맞다.
- **내기 위생(F5).** `Core.cleanBet`: NFKC → 보이지 않는 글자(제어·Cf·034F·180B–F·FE00–F·한글 채움 115F/1160/3164/FFA0·E0000 태그) 제거 → 20자 → 비면 `''`. 검사는 결합 부호·문장 부호를 지운 사본, 키릴·그리스 닮은꼴→라틴, 한 글자씩 띄운 낱말을 이은 사본에서. 표시 쪽(`Rm.settings()`·`unpack`·`waitInfo`)도 한 번 더 `cleanBet` 을 건다.
- **결과의 내기는 박제(F7).** `finalize` 가 `res.bt` 에 그 판 내기를 담고 `unpack().bet` 이 그것을 쓴다. 벌칙 줄은 `result.bet`. `45-result.js updateBet()`·`room:set` 구독은 없앴다 — 방장이 결과 화면에서 바꾼 값은 다음 판부터(대기실 입력은 `paintSet` 이 그대로 따라 바뀐다).
- **이유 줄(F6).** 걸린 사람이 모두 기권·사라진 답이면 `r.res.abPay`("안 고르면 오답이에요.") — '오답자 중' 이 아니다.
- **대기실 설정 칸 재그림 없음(F8).** `paintSet` 은 값 서명(`_sig`)이 같으면 건너뛰고, 방장 칸에서 값만 바뀌면 입력·체크박스를 그 자리에서 고친다(초점 유지). 언어가 바뀌면 `lang` 에서 한 번 다시 그린다. 키보드 초점은 브라우저에서 보지 못했다.
- 시험: `room.test.mjs` E1·F1·F1b·F2·F3·F4·F5(확장)·F7, 그룹 `G13`(진짜 페이지 — 한 명이 방을 나가 남은 두 화면에 꼬리표) · R2a 기대값을 '이미 나온 결과의 내기는 그대로'로 바꿈.


### 12-f2. UI 마감 (fixui, 2026-12-18 — 코드가 진짜다)
- **스테이지 표식 누르기(D1·R2).** 판정은 순수 함수 `U.lay.tapPick(list)`(울타리 안, `views-geom.test.mjs` 가 지킨다): 손가락에서 점 중심까지 거리 d 만 본다. 24px 안에 자리·단서가 둘 이상이고 가장 가까운 것이 둘째보다 10px 이상 가깝지 않으면 `choose`(최대 3) — 그 밖에는 가장 가까운 하나(`one`). **막이(점선 상자)는 24px 안에 자리·단서가 있으면 항상 진다**(고르기 창에도 끼지 않는다). 점은 데이터 자리 그대로, 44px 터치 상자도 그대로이고 DOM 의 `click` 캡처 리스너(`buildBoard`)가 `U.tapResolve` 로 다시 보낸다. 키보드(`detail` 0)는 그대로.
  - **막이는 판 폭 < 480px 이면 그리지 않는다**(`.mys-v-narrow .mys-v-blk{display:none}`, `fitBoard` 가 토글; 그림에 병풍·걸이 지도가 보이고 평면이 표시한다). 만들기는 하므로 dev 이름 `blk.*` 은 보일 때만 돌려준다. 판은 PC 에서도 폭 474~520 이라 1280x800 은 '좁은 판'이고 **막이가 보이는 건 판이 480 이상인 큰 화면(1280x1000 등)뿐**이다. `dais_mark` 는 원래 단추로 만들지 않는다(`/^blocker\./` 만) — 평면·이름표 회피 계산에서만 쓰인다.
  - **고르기 창** `.mys-v-pick`(판 안, 누른 자리 옆, 알약 44px 2~3개): 바깥 `pointerdown`·Esc(창 `keydown` 캡처에서 먼저 잡아 셸의 Esc 로 안 새게)로 닫힘, 열리면 첫 알약에 초점·Tab/화살표로 이동. 알약 글은 표식의 `aria-label`. 개발 이름 `pick.0|1|2`·`pick.box`, `U.pickClose/pickOpen`. 레이아웃·걸음 시작 때 닫는다.
  - 자리 표식에 파노가 있으면 기본 눈 모양 글리프(예전엔 방문 뒤에야 생겼다).
- **클로즈업 줄(D2·R1·R8).** `.mys-v-crow`·`.mys-v-ccap` 는 `width:100%; max-width:var(--mys-cs)`, 기록 단추는 줄어들 수 있고(`min-width:0`) 줄 좌우 12px. 장면은 세로 가운데 정렬(키 큰 화면에서 맨 위에 몰리지 않음). 시험 hostile 6.17(ko·en, 320·360: 단추가 좌우 12px 안, 글자가 알약 안).
- **사진 썸네일(D3·R9).** `U.thumbPx()` = `LAY.thumbPx(devicePixelRatio)` = min(320, 160×DPR 올림), 최소 160 — **`MYS.ui.dpr()`(2 상한)이 아니라 실제 `devicePixelRatio`** 로 잰다. 한 장 16~25KB, 사진은 토비 1 + 말 자리 4 상한이라 합계 ≤ 130KB. 결과 '왜 그럴까요?' 블록·수첩·대질 창은 같은 `thumb` 을 배경으로 쓰므로 바뀐 곳 없음. 공유는 글만(그림 없음). 시험 hostile 6.18(DPR 1/2/3, 결과 블록 포함).
- **조준(R3).** 가운데 `+` 는 위 `svg` 규칙의 `translate(-50%,-50%)` 를 물려받아 8px 위·왼쪽으로 밀려 있었다(`transform:none`). 대상 링(`tgt`)은 또렷한 고리, 조준선 모서리 안에 들어오면(`setReticle(true)`) 호박색으로 잠기고 박동(`.lock`). 셔터가 꺼진 까닭은 셔터 오른쪽 한 줄(`.mys-v-shnote`: 토비 자리 = '창을 눌러 확대해요', 그 밖 = '링을 모서리 안에'). **확대 창의 셔터는 항상 켜진 모양**(예전엔 `.on` 이 없어 늘 흐렸다 — 실제로는 언제나 찍힌다). 눈 칩 높이는 `1.30m` 처럼 단위를 붙인다(R10).
- **알림과 확대 알약(R7).** `Sh.toast` 가 떠 있는 동안 `.mys-toasting` 을 달아 파노의 확대 알약을 52px 내린다.
- **지목 제출(R5).** 뿌리 원인: `.mys button{background:none;border:0;padding:0}`(0,1,1)이 `.mys-s-sub`(0,1,0)의 테두리·배경을 이겨 단추가 글자만 있는 줄이었다 → `.mys .mys-s-sub` 로 특이도를 올렸다. **같은 함정이 `.mys-s-chipb`(지목 화면 선택지)·`.mys-v-zbtn`(클로즈업 돌아가기) 등 (0,1,0) 단추 클래스 전반에 남아 있다**(배경·테두리·패딩이 안 먹는다 — 지금 모습 그대로 검수돼 왔다). 전역 리셋을 `:where(.mys) button` 으로 낮추면 한꺼번에 설계 모양이 되지만 화면 전체가 바뀌므로 감독 결정 대기. 준비 전에는 점선 테두리·고리 글리프, 준비되면 호박색 테두리·옅은 채움·후광 + 기존 길게 누름 채움. 손가락을 일찍 떼면 한 줄 알림(`s.acc.holdTip`). 시험 hostile 6.20.
- **그 밖.** 진입 그림 막(짧은 화면)을 위쪽에서 덜 덮어 방이 보이게(D5, 대비 검사 통과). 부팅 덮개에 CSS 회전 표시(R11, 첫 HTML 에 이미 제목+글이 있다 — 느린 회선에서 12초 뒤에야 보이던 것은 하네스가 load 를 기다린 탓). `.mys-rotate` z 9990→9400(자리 비움 창 9500 아래 — F10). 자리 비움 복귀는 `lastProgressAt` 도 같은 만큼 민다(F9, hostile 6.19, 개발용 `MYS.dev.away`). 2초 건강 검사는 열린 파노가 보이는 동안 20초에 한 번 합성본 한 점도 읽는다(F11, iOS 가 큰 캔버스부터 버릴 때 대비 — 실기 미확인).
- **시험 위생(D4).** `_drive.mjs`·`group_lib.mjs` 의 캡처 기본 폴더는 `os.tmpdir()/mys-test/`(`MYS_OUT` 이 덮어쓴다). first-run 은 무인이 기본(`WHO=right`, `WHO=ask` 로 사람 답).
- **손대지 않은 것(담당 밖·보류).** R4(방 HUD 칩 × 메신저 단추)·R6(로비 채팅 입력이 하단 바에 가림)·R13(방 제목 말줄임)은 대기실·방 파일(`52-lobby.js`·`50-room.css`)과 공용 `lpRoomsUI.js` 몫이다 — 이 판은 `html.mys-run`(수사·지목·공개·결과)에서 메신저 단추를 숨긴다. R12(넓은 화면에서 판 키우기)는 그림 비율(900x1300)과 칸 폭 상한(520)이 정한 것이라 두었다.

### 12-g. UI 3c (ui, 2026-12-18 — 코드가 진짜다)
- **전역 단추 리셋은 `:where(.mys) button`(특이도 0).** 예전 `.mys button`(0,1,1)이 단일 클래스 단추 규칙의 배경·테두리·패딩을 전부 이겨, 지목 선택지·결과 [공유/나가기]·클로즈업 돌아가기·아랫줄 단추·수첩 탭·확대 창 단추가 글자만 있는 줄이었다(12-f2 가 남긴 그 일). 이제 설계 모양이 나온다. 같이 고친 것: 진입 화면 막을 더 일찍 짙게(단추가 커져 글 묶음이 올라가 `shell_entry` 대비가 깨졌다), 폭 <360 확대 창 사람 칩 글자 13px·테두리 2px('Hannah' 잘림).
- **방 알약(`.lpr-hud`)과 윗줄(A).** 공용 파일은 안 건드린다. 방 안 판 중(`html.mys-inroom.mys-run`) 게임 CSS 가 코드 글자를 감추고(인원·상태점 유지), 안 읽은 배지는 모서리에 겹쳐 폭을 안 먹으며, 터치 면은 사방 8px 넓혀 44px 이상. `40-hud.js pillWatch()` 가 알약 실제 폭을 재서 `.mys` 에 `--mys-pill-w` 를 쓰고 `.mys-s-top` 오른쪽 패딩·지목 머리 줄이 그만큼 비운다. 폭 ≤340 방에서는 사진 계수 점 둘을 접는다. 시험 `group_hud.mjs` TOP1~7.
- **대기실(B).** 세로 폰(≤719)에서 DOM 은 두고 CSS `order` 로 방 머리 → 채팅 → 명단 → 설정 → 룰 칸, 붙박이 줄이 채팅 입력을 안 가린다. 머리 줄 오른쪽 52px 는 사이트 메신저 단추 자리, 제목이 모자라면 코드·인장이 다음 줄(말줄임 없음). 시험 LB1~LB6.
- **지목 화면(D).** 방 + `MYS.room.settings().includeAbstain` 일 때만 마감 시각 아래 한 줄 `s.acc.abwrong`(ko·en). 솔로·끈 방은 줄 없음(끈 방은 코드 경로만, 브라우저 확인 안 함).
- **공개 3위(E).** 결과 표와 같은 `(나감)/(left)` 꼬리표, 이름이 비면 `?`, 이름만 말줄임. 시험은 `left` 상태를 심어 확인(실제 나감 흐름은 아님).
- **결과 틈(F).** `.mys-s-resb` 위 패딩 52→6px.
- **자리 비움(G) — 코드 변경 없음.** 일시정지 등록 `isActive` 는 처음부터 `S.mode === 'solo'` 이고 방 판에서 숨김·blur 뒤에도 창이 안 뜬다(AWAY1~3, 모의 이벤트 — 실제 폰 백그라운드는 미확인).
- **그 밖(H).** 폭 ≤339 아랫줄 [지목] 12px(안 여백 확보), 확대 알약·알림은 방 알약과 안 겹침(SCR1~4).
- 하네스: `group_hud.mjs`(PORT 8761 — 8751 은 다른 프로세스가 점유), `ui_sheet.steps.mjs`. 정적 가드 `shell-static.test.mjs` 5건 추가.

### 12-g2. 방 신뢰성 — 한 판 더 뒤 한 화면이 옛 판에 남는 일 (room 담당, 2026-12-18 — 코드가 진짜다)
- **증거와 결론.** 보고된 실패(G10 뒤 [한 판 더]에서 늦참자 L 만 새 판에 못 들어옴)는 **재현하지 못했다**: 빠른 길 `group_sync.mjs` 6/6 통과 + 연결 끊기 변형 1회 + 전체 `group_online.mjs`(고치기 전) 3/3 에서 G10·G13 통과(전체 3번은 G12 의 UI 칩 잘림 1건만 실패 — 방 문제 아님). 실패 당시 로그에는 페이지 오류 0건이고, 그 실행은 UI 쪽 빌드가 겹쳐 돌았을 수 있다(빌드 시각 비교를 안 했다). 그래서 원인을 단정하지 않는다. 코드 읽기로 남는 후보: (c) 방장이 [한 판 더] 순간 L 을 끊김(`c:'off'`, 마지막 소식 45초 초과 — 좌석 없는 방은 판 중에도 로비 기준 45초)으로 보고 `ent` 에서 뺐다 → L 은 대기 화면(시험 기대가 틀린 쪽), (b) 판 시작 방송 누락(코어는 hs 갭·delta 기준 불일치로 스냅샷을 청하지만 어댑터 쪽 보험은 없었다). (a) 지난 판의 늦은 타이머는 코드상 모두 `cur.rd`·단계 가드가 있다(`S3` 시험). 다음에 재현되면 `diag_*.json` 이 답한다.
- **진단 덤프(시험).** `group_lib.mjs` 가 모든 화면에 기록기를 심고(제품 코드 무수정: bus·코어 `_gApply/_gsend/_hsend/_snapReq`·200 ms 이상 타이머), **어느 `P.wait` 가 시간 초과되든** 모든 화면의 단계·시드·`cur/G/H`·코어 역할·`_lastS/seq`·명단(방장이 보는 c 포함)·최근 90 이벤트·남은 타이머를 `MYS_OUT/diag_*.json` 으로 쓴다. 빠른 길: `node scripts/mystery/tests/group_sync.mjs`(G1 → 늦참 → 방장 탭 닫기 → 망 장애 → 한 판 더 ×2, 약 4분. `TAKEOVER=0` `FAULT_S` `AGAIN` `PART_S/HEAL_S`(L 연결 끊기) `DIAG_TEST=1`). `ONLY=G14` 는 내기 입력 초점 시험만.
- **판 도장(`50-room.js`).** `stampOf(game) = rd*4 + (run 1 | res 2 | setup 0)`. 방장은 `hostTick` 마다 `R.hb('mg', 도장)` 으로 기존 하트비트에 얹는다(추가 메시지 없음). 게스트는 `hb` 이벤트로 받아, 방 코어가 가진 상태 도장보다 앞선 채 `CFG.behind`(1.2초) 지속되면 `R._snapReq(true)`(2초에 한 번, 코어가 없으면 건너뜀). 방 상태는 최신인데 화면 `cur` 이 못 따라오면 `sync()` 를 다시 돈다(`converge`, 0.5초 타이머). `sync()` 는 `hiStamp` 보다 낮은 상태를 무시한다 — 늦게 온 옛 상태가 화면을 옛 판·옛 단계로 되돌리지 못한다. `Rm._t.stats()` = `{stale, heals, snaps}`. 시험 `room.test.mjs` S1·S1b·S2·S3·S4(고치기 전 코드에서 S1·S2·S3 이 실패함을 확인 — S1b·S4 는 현재 동작을 못 박는 시험).
- **끊김으로 빠진 멤버(c)는 그대로.** [한 판 더] 순간 `off` 인 멤버는 그 판 참가자가 아니고 대기 화면("다음 판을 기다려요")을 보며 다음 판에 낀다(S4). 방장이 최근에 끊긴 사람을 다시 넣는 일은 하지 않았다(안 낸 사람이 오답·벌칙이 되므로) — 운영자 판단 거리.
- **G14(내기 입력 초점).** `group_focus.mjs`: 방장이 진짜 키 이벤트로 14글자를 한 글자씩 치는 동안 손님 합류·설정 토글(`el.click()` — 진짜 터치는 blur 시킨다) 방송이 오고, 매 글자 뒤 activeElement·값·커서를 본다. 통과(수정 없이). **IME 조합은 흉내 낼 수 없어 미검증**, 음성 대조(초점이 깨지는 코드에서 실패하는지)는 돌리지 않았다.

### 12-v1. Verifier 3c, round 1 (verify, 2026-12-18)
- Nothing in src/case01/tests changed. Measured with throwaway probes (deleted): `build.py --check` equal, 203 unit tests pass, follow_policy passes.
- Room Task 1 not reproduced in 9 extra "again" scenarios (others still on reveal, guest hidden 8 s, guest frozen 10 s, right after a 15 s fault, fault during the start, 3 quick cycles, double tap): everyone converged (0-11 s). Three full `group_online.mjs` (HIDE_S=6): each "33 checks - 1 fail", the failure always G12 (A-waiting chip "Closes m:ss": text right edge 149 > box right 121, also flagged as ellipsis). The cause of the original stuck page is still unknown; the heal mechanism was never seen healing a real page.
- `lp-game-about` is hidden site-wide by `public/js/lpHelp.js` (`display:none!important`, content shown in the help sheet), so it is never visible on any screen; "scroll down to it on the entry screen" cannot hold. It keeps 6 FAQ dt.
- Landscape in a room round shows the portrait-rotate overlay over the lamp (by design); the room pill still pokes out above it.

### 12-h. 2차 검증 뒤 고침 (fix2, 2026-12-18 — 코드가 진짜다)
- **F1 G12 칩 잘림 = 진짜 결함이었다(측정 착오 아님).** 잘린 것은 지목 화면 머리 칩(`.mys-s-acchd .mys-s-chip`)이 아니라 **윗줄 타이머**(`div.mys-s-chip`, `40-hud.js syncTimer`)였다. 지목 단계에 '마감 m:ss'/'Closes m:ss' 를 쓰는데 320px 방에서는 방 알약(`--mys-pill-w` 73px)을 비운 뒤 칸이 65px 뿐이라 글자(70px+)가 말줄임으로 잘렸다. 지목 화면이 덮고 있어 평소엔 안 보이지만 [돌아가기]로 닫으면 그대로 드러난다. 고침: 윗줄 타이머는 지목 단계에 시간(`m:ss`)만, 낱말은 지목 머리 칩과 aria-label(`s.acc.deadline`)에 둔다. 13px·자간 0 으로 줄이는 안은 70px 라 65px 칸에 안 맞아 버렸다. 시험 `group_hud` ACC3(윗줄 타이머 scrollWidth ≤ clientWidth, 글자 = 시간만, aria-label 에 낱말).
- **F3** 지목 [돌아가기] 글자색을 다시 종이색으로(리셋이 `:where` 가 되며 `.mys-s-back` 의 `dim` 이 먹어 6.17:1 이 됐었다 → 14.5:1), 목록 맨 위 8px 는 서서히 사라지게(`mask-image`) + 목록 위 패딩 8px, 제목 아래 패딩 8px — 스크롤로 잘린 칸이 제목에 붙어 보이지 않는다. ACC3 이 색과 제목·목록 비겹침을 잰다.
- **시험 도구 결함(중요).** `group_hud.mjs` 의 `RESULT PASS` 는 `ok()` 의 FAIL 을 세지 않았다(`_drive.fails` 만 봄) — 앞선 보고의 'RESULT PASS group_hud' 는 FAIL 줄이 있어도 나올 수 있는 값이었다. 이제 `L.R.rows` 의 실패를 함께 센다(`RESULT FAIL group_hud (n) …`, 통과는 검사 수 표시). 이 고침 뒤 전 구간을 다시 돌려 통과를 확인했다.
- **E(나간 사람 꼬리표).** 실제 나감 흐름(G13)의 사진을 직접 봤다: 결과 순위 3위 'Bono (left)'·벌칙 칩 'Bono (left)' 가 보인다. group_hud REV1·REV2 는 여전히 상태를 심은 시험이라 실제 나감은 G13 이 맡는다(공개 3위 화면이 실제 나감 뒤에서 어떻게 보이는지는 브라우저로 안 봤다).
- **F2·Task1(원인 불명 유지).** 후보 (c) '[한 판 더] 순간 방장이 L 을 끊김(off)으로 봄'을 진짜 화면으로 몰아 봤다: `OFF_AT_AGAIN=1 TAKEOVER=0 FAULT_S=5 PORT=8761 node scripts/mystery/tests/group_sync.mjs`(L 연결을 50초 끊어 방장이 `Lena:player:off` 로 보게 한 채 새 판을 열고 나서 잇는다). 결과 4검사 0실패: 방장+1명은 새 판에 들어가고, L 은 잇자 '다음 판을 기다려요' 대기 화면(옛 결과 화면에 갇히지 않음 — 방 상태의 단계는 `result:<옛 시드>` 로 남지만 대기 덮개가 가린다)에 있다가 그 다음 [한 판 더]에서 낀다(S5c). 즉 (c)는 갇힘이 아니라 설계된 '다음 판에 낀다' 이고, 실제로 한 화면이 옛 판에 남던 원인은 여전히 모른다 — 판 도장 회복이 실제 갇힌 화면을 고치는 모습은 못 봤다(단위 시험·설계 논거뿐).
- **F4 하단 소개 글(lp-game-about).** 공용 `public/js/lpHelp.js` 가 화면에서 `display:none!important` 로 숨기고 도움말 시트(`.lp-help-body .lp-game-about`)에서만 보여 준다. 그래서 '진입 화면에서 아래로 스크롤하면 닿는다'는 말은 이 사이트에서 성립하지 않는다(문서 높이 = 화면 높이). 페이지에는 FAQ `dt` 6개가 그대로 있다. 공용 파일이라 손대지 않았다. 도움말 시트가 실제로 그 글을 보여 주는지는 브라우저로 안 봤다(코드 규칙만 정적 시험 `shell-static` 이 못 박음).
- **F5 가로 폰.** 방 판 중 가로에서는 회전 안내 덮개(`.mys-rotate`, z 9400)가 램프까지 덮는다 — 설계대로다(세로로 돌리면 램프 정상). 바꾸지 않았다. 방 알약만 덮개 위로 나와 있다.
- 변경 파일: `src/40-hud.js`, `src/40-shell.css`, `tests/group_hud.mjs`(ACC3·RESULT 집계), `tests/group_sync.mjs`(`OFF_AT_AGAIN`), `tests/group_online.mjs`(`CHIPDBG` 진단 줄), `tests/shell-static.test.mjs`(+2).
- 고친 뒤 실행 결과(2026-12-18): `node --test scripts/mystery/tests/*.test.mjs` 205 pass 0 fail · first-run 2.2·3, hostile 6.14·6.17, shell_focus 모두 `RESULT PASS` · `group_hud` 두 번에 나눠(lobby,top,away = 40검사 / screens,accuse = 24검사) `RESULT PASS` · 전체 `HIDE_S=6 group_online.mjs` 2번 모두 `33 checks · 0 fail`(G12 포함). 이전 판의 'G12 항상 실패'는 위 F1 결함이 원인이었다.

### 12-i. 3c 독립 검증 2차 (verifier, 2026-12-18)
- 그룹 전체(HIDE_S=6) 3회 모두 `33 checks · 0 fail`. 방 수렴 추가 시나리오(다음 판 직전 한 명 숨김·공개 연출 중·장애 해제 직후·연속 3회·장애 중 시작) 전부 4.3초 안팎에 수렴.
- 지금 코드와 설계가 다른 곳: 하단 `lp-game-about` 는 `public/js/lpHelp.js` 가 전 화면 `display:none` 으로 숨긴다 — 폰에서 스크롤로 닿지 않는다(6 dt 는 DOM 에 있음).
- first-run 4(영어 320 솔로) 는 지목 화면 열린 직후 후보 카드 하단이 640 홈 표시줄 선을 3px 넘는다는 감사에 걸린다(버튼 리셋 뒤 카드가 커짐).

### 12-j. 감독 검수 뒤 고침 (2026-12-18 — 코드가 진짜다)
- **판 번호가 겹치는 경우(12-i 의 의심 경로)를 막았다.** 한 판 뒤처진 기기가 방장을 이어받으면 `hostStart` 가 자기 상태의 `rd+1` 로 판을 열어 번호가 겹쳤고, 남은 기기는 `cur.rd === g.rd` 라 옛 판 화면에 그대로 남았다(3c 의 판 도장을 넣은 뒤에는 옛 상태로 보고 버려 영영 못 따라왔다). 지금은 ① `hostStart` 의 번호 = max(내 상태 rd, 내가 따라간 도장, 옛 방장 하트비트 도장) + 1 ② `sync` 가 판을 `rd`+시드로 구분 ③ 도장이 낮아도 `t0` 가 더 늦으면 새 판으로(→ 12-k 에서 `t0` 대신 방장 세대로 바꿨다) 받는다(`hiT0`) ④ 손님 답 저장 키(`subKey`)에 시드를 넣어 번호가 같아도 지난 판의 답이 새 판에 실리지 않는다. `room.test.mjs` S5·S6(수정 없이는 실패 — S6 은 영영 멈춤을 재현한다).
- 처음 보고된 '한 명이 다음 판으로 못 넘어옴'(그룹 시험 G10 뒤)의 원인이 이것이었는지는 **증명하지 못했다** — 그 실행의 진단 기록이 없다. 다만 그 시험은 직전에 방장 승계(G9)와 1분 장애(G10)를 거치므로 이 경로에 들어갈 조건은 갖춰져 있었다.
- first-run 4 의 '홈 표시줄' 감사는 화면 문제가 아니라 재는 법의 문제였다: 지목 화면의 스크롤 목록 아래로 잘린 카드(밀어 올리면 다 보임)를 화면 밖 단추로 셌다. `_drive.mjs` 감사는 이제 스크롤 목록의 아래 끝을 넘은 단추는 세지 않는다(화면 자체에 잘린 단추만 잡는다).

### 12-k. 독립 검토 뒤 고침 — 판의 순서와 이름표 (2026-12-18 — 코드가 진짜다)
12-j 의 고침을 독립 검토 두 건(방 로직 · 커밋 위생)이 다시 깼다. 재현된 것 둘, 읽어서 찾은 것 여럿 — 아래로 정리했다.
- **판의 순서 = (그 판을 연 방장 세대, 번호·단계).** `hostStart` 가 판에 `ep`(공용 코어의 방장 세대 `room.ep` — 방장이 바뀔 때마다 커진다)를 적고, `sync` 의 옛 상태 거르기·`converge` 의 앞뒤 판정이 `ordCmp` 로 세대를 먼저 본다. 12-j 의 '`t0` 가 더 늦으면 새 판'은 없앴다 — `t0` 는 방장마다 다른 벽시계 값이라, 승계로 시각이 옮겨진 **같은 판의 옛 진행 상태**가 결과 뒤에 통과했고(재현됨), 새 방장 시계가 많이 느리면 번호가 겹친 새 판이 거꾸로 버려졌다.
- **판의 이름표 `Core.rk(g)` = 번호:시드:세대.** 판이 같은지는 전부 이것으로 본다(`sameRd`): 화면의 판(`cur`), 손님 저장분(`subKey`), **방장 저장분(`hostKey`)**, 방장 메모리(`H`), 제출 표시·마감 가드, `board`·`rv` 재방송, 손님의 답안(`rk` 를 실어 보낸다). 방장 저장분이 번호만으로 묶여 있어, 번호가 겹친 새 판에서 옛 방장이 돌아와 방장이 되면 **옛 판의 답이 새 판 답으로 읽혔다**(재현됨).
- **다른 판의 답은 `closed` 가 아니라 `stale` 로 거절한다.** `closed` 는 보낸 쪽을 멈춘다(`G.stop`). 승계 직후 새 방장이 아직 이 판을 모를 때(곧 코어가 더 새 상태를 받아들인다) 멈춰 버리면 그 사람의 답이 영영 안 간다 — `stale` 은 간격을 두고 다시 보낸다.
- **번호는 여전히 '본 가장 높은 번호 + 1'**(`seenRd` — 방 상태, 버린 옛 상태, 옛 방장 하트비트). 하트비트는 `mg`(도장)와 `mge`(판을 연 세대) 둘을 싣는다.
- **승계가 취소돼 세대가 뒤로 가면**(코어의 `_revertHost`) 순서 기억을 비우고 돌아온 방장의 상태를 그대로 따른다(`epMoved`).
- 시험: `room.test.mjs` S7(같은 판의 옛 상태·더 옛 판) · S8(방송을 다 놓쳐도 하트비트만으로) · S9(방장 저장분) · S10(`seenRd`) · S11(`stale`) · S12(따라잡기의 앞뒤 판정). 고침을 하나씩 되돌린 사본 여섯에서 각각 실패하는 것을 확인했다. `group_sync.mjs` 의 S5a·S5b·S5c 는 이 단위 시험 S5 와 다른 것이다(그룹 시험의 검사 이름).
- 남은 것(읽어서 찾았고 고치지 않음): 새 방장이 승계 직후 1.5초 안에 [시작]을 누르면 코어의 상태 복구(state_offer)보다 먼저 판이 열린다 — 위 이름표·순서 덕에 번호가 겹쳐도 모두 새 판으로 모이지만, 그 직전 판의 결과는 사라진다. 승계 뒤 코어가 더 새 상태를 받아들인 경우 방장 쪽 `H.hold`·시계 옮김은 다시 하지 않는다(시계 오차만큼 마감이 어긋날 수 있다).
- 커밋 위생: 그림 굽기 스크립트 세 개에 박혀 있던 이 PC 의 임시 폴더 경로를 환경변수 `MYS_WORK`(없으면 시스템 임시 폴더)로 바꿨다. `/games/` 목록의 정적 숫자(제목·설명·공유 글)는 실제 카드 수 34 로 맞췄다(화면 숫자는 원래 스크립트가 맞춘다).

