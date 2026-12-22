/* =====================================================================
   lpRoomsUI.js — LuckyPlz Rooms v2 공통 로비 UI (P2)
   설계: docs/multiplayer/DESIGN.md §4 (+ §2.3 링크·QR·인앱, §2.4 닉·아바타, §6.1.5 배지)
   의존: lpGames.js · lpRoomsCore.js (· lpFair.js 있으면 배지) — siteFooter.js 의 v2 로더가 순서대로 싣는다.

   ── API (2026-09-30, "rooms-v2 UI API") ────────────────────────────
   이 블록은 게임 어댑터(P3·P4·P5)가 보고 짜는 계약이다. 이후에는 하위 호환 추가만 한다.

   declare global { interface Window { LpRoomsUI: LpRoomsUI } }    // + 별칭 LpRooms.UI (코어가 먼저 있으면)

   interface UIConfig {                       // 게임이 LpRooms.adapter(...) 직후 1회. 전부 선택
     gameId?: string;                         // 기본 = 경로 /games/<id>/ · /lobby/ = 'lobby'
     lobby?: 'full' | 'strip' | 'none';       // 기본: 레지스트리 kind 가 draw → 'strip', 그 외 → 'full'
     stripEl?: HTMLElement | (() => HTMLElement | null);   // 띠를 넣을 곳(게임 설정 화면 맨 위). 없으면 화면 위 고정 띠
     choices?: { picks?: {key, options?, unique?, botYield?}[], options?: {key, values, def}[] };
                                              // 대기실 선택 칸. 기본 = LpRooms.getAdapter() → 레지스트리 mp.choices
     labels?: { [k: string]: string | {[lang: string]: string} };
                                              // 선택 칸 이름·값 표시: {'char':{ko:'캐릭터'}, 'char.a':'🐯', 'turnSec.30':'30s'}
                                              // 값 표시가 없으면 값 자체(이모지·숫자면 그대로 보기 좋다)
     minPlayers?: number;                     // 시작 게이트 안내용(기본 = 좌석 [min,max] 의 min, 없으면 1)
     onStart?(room): void | false;            // 방장 [시작 ▶] 직전. false 면 room.start() 를 부르지 않는다(게임이 직접 시작)
     bots?: { add(room): void; remove(room, pid: string): void };   // 있으면 [+ 봇]·봇 [✕] 표시(방장)
     addMe?: (room) => void;                  // 띠형: [✋ 내 이름 넣기] (게스트) — 게임이 이름 목록 반영
     replay?: (cert) => void;                 // [+] 검증 시트의 [↻ 다시 보기] — 게임이 인증서로 연출을 다시 튼다
     hud?: boolean;                           // 기본 true — 플레이 중 알약 1개
     auto?: boolean;                          // 기본 true — ?r= 링크·새로고침 복귀 자동 참가
     confirmJoinCode?: boolean;               // 수동 코드 입력 시 닉네임 저장 여부와 관계없이 입장 버튼/Enter로 확인
     lobbyBoard?: undefined | false | { reactions(): string, roster(): string, settings(): string, accessory(): HTMLElement | null };
                                              // [+] 풀 대기실 판. undefined(기본) = 일반 배틀넷 판(루트 .lpr-board · 명단 '참가자 n/max' · 설정 select · 채팅 · 리액션,
                                              //     세로 폰 = 쌓기, 가로·폭 720px 이상 = 2단) · 객체 = 게임 판(오프로드: 그 게임 CSS, 일반 클래스 없음) · false = 예전 모양
     lang?: () => string;                     // 현재 게임에서 선택한 언어
     // ── [+] 통합 2차(턴제 커널 lpRoomsTurn 이 쓴다 — 전부 선택, 없으면 예전 그대로) ──
     //   choices.picks/options 항목의 label?(val, where:'chip'|'row') → HTML(게임 코드가 만든 것: 캐릭터 스프라이트 등) · title?() → 칸 이름
     //   값 표시 기본: true/false → ON/OFF, turnSec 숫자 → '30초'(0 = 끔)
     setOpt?(room, key, val): void;           // 방장 옵션 칩 — 있으면 room.setState 대신(게임이 기억값 저장까지)
     kick?(room, pid, o:{ban}): void;         // 명단 시트 내보내기/차단 — 있으면 room.kick 대신(턴제: 판 좌석 → 봇)
     play?(room): any | false;                // 관전 → [🙋 참가] — false 면 기본 room.intent('role','play')
     leave?(room): any | false;               // [🚪 나가기]·끊김 띠 나가기 — false 면 기본 room.leave()
     watchInPlay?: boolean;                   // false = 플레이 중엔 '관전으로'·참가/관전 전환 버튼 숨김(턴제 좌석 보호)
     roomExtra?(room, close): HTMLElement | null;   // 방 시트 명단 아래 게임 전용 줄(봇 자리 이어받기 · 내가 할게요 · 자리 넘기기 …)
     lobbyNote?(room): string;                // 대기실 발 아래 고지 한 줄
     botName?(member): string;                // 이름 없는 봇 표시(기본 '봇')
     createOpts?(): {opts?: object, max?: number};   // 이 페이지 게임으로 방 만들 때(openCreate·👥) 실을 게임 옵션
     hudInto?: HTMLElement | (() => HTMLElement | null);   // HUD 알약을 게임 머리줄 안에 앉힌다(position 고정 해제)
     hudPos?: {top?, right?, left?, bottom?};  // HUD 고정 위치(CSS 값) — 게임 버튼을 가리지 않게
     bots?: {..., can?(room): boolean};       // [+ 봇] 표시 조건(자리 남음)
   }
   interface Handle { el: HTMLElement; refresh(): void; remove(): void; }
   interface LpRoomsUI {
     version: string;
     config(o: UIConfig): void;
     ready(): Promise<Room | null>;           // 부팅(링크 처리·resume·자동 참가) 끝 — 방이 있으면 그 방
     room(): Room | null;
     on(ev: 'room' | 'left' | 'lobby' | 'play', cb: (x?: any) => void): () => void;
          // room(Room) 방이 붙음 · left({reason}) 방을 떠남 · lobby() 대기실 표시 · play(phase) 대기실이 닫히고 게임 화면으로
     openHub(o?: { gameId?: string }): Sheet | null;
          // [+] 2026-12-03 '👥 같이 하기' 시트: [🔍 대기실 찾기] [🔑 코드로 참가] [＋ 방 만들기]. 이미 방이면 방 시트. 게임 도크 👥 가 연다(오프로드 페이지 제외)
     openBrowse(o?: { gameId?: string }): Sheet | null;
          // [+] 공개 대기실 목록(제목 · n/max) + '제목으로 찾기'(제목+비밀번호 방) + [방 만들기] [코드로 참가]. 행 → openJoin({gameId, code, sheet:true, inv:{fp}}).
          //     채널 lpr-dir-<gid>-v1 · 서명 카드 'lpr/list/1/' (room.listing) — 오프로드 페이지는 자체 구현이라 쓰지 않는다
     openCreate(o?: { gameId?: string, pick?: boolean, roomSetup?: object, pin?: string }): Promise<Room | null>;
          // [+] roomSetup 을 직접 주면(오프로드) 예전 그대로. 안 주면 닉·아바타 아래에 공개 범위(초대 전용 / 공개 대기실 / 제목+비밀번호) · 방 제목 · PIN(제목+비밀번호일 때 필수).
          //     마지막 선택은 localStorage lpr_access, 처음 기본값 = 레지스트리 kind 'draw' 면 초대 전용, 아니면 공개 대기실. 초대 전용은 roomSetup 없이(예전 그대로) 만든다
          // 닉·아바타 확인 후 방 생성. pick=true → 게임 그리드부터(허브). 이미 방이면 그 방
     openJoin(o?: { code?: string, gameId?: string, inv?: {fp, tok?}, sheet?: boolean }): Promise<void>;
          // 코드/링크 입력 → LpRooms.resolve → 같은 게임이면 여기서 참가, 아니면 그 게임 페이지로 이동
          // [+] 올바른 code + 저장된 닉네임이면 시트 없이 바로 참가(링크로 온 게임의 자동 참가 — sheet:true 면 항상 시트).
          //     inv 가 있으면 sessionStorage lpr_inv 로 옮겨 fp 고정 참가. gameId 는 참고용(페이지 게임과 다르면 resolve 가 이동)
     openInvite(room?): void;                 // 초대 시트: 💬 메신저로 초대(1순위) · 링크+복사 · QR · 코드 · 🔄 링크 새로(방장)
     openRoom(room?): void;                   // 방 시트(= HUD 탭): 명단 · 초대 · 방장 도구 · 나가기
     openSwitch(room?): void;                 // 방장: 게임 바꾸기 그리드 → room.switchGame(id)
     mountLobby(room, o?: { into?: HTMLElement }): Handle;   // 풀 대기실(기본 화면 전체). 보통 자동 — 수동은 lobby:'none' 일 때
     mountHud(room): Handle;                  // HUD 알약 `K7M-2QX · 👥5 · ●` — 보통 자동
     strip(room, el?: HTMLElement): Handle;   // 띠형 대기실: 명단 1줄 + [초대] (+ 준비/시작은 게임 버튼이 맡는다)
     drawStrip(o: { room: Room | null, gameId?: string, allow?: boolean,
                    onEntry?(): void, onAllow?(): void, onFill?(): void }): Handle | null;
          // [+] 추첨 게임(draw) 계약 — strip() 위에 추첨 버튼을 얹는다. 게임은 명단·상태가 바뀔 때마다 불러도 된다(멱등, 다시 그리기만).
          //     방장: [✋ allow 토글 → onAllow] [👥 → onFill(멤버 이름으로 채우기)]  게스트: allow 일 때 [✋ → onEntry(내 이름 넣기)]
          //     room=null → 띠 정리(UI 가 붙든 방이 없을 때). UI 가 아직 그 방을 안 붙였으면 붙인다(bind).
     badge(el: HTMLElement, info: {kind:'verified'|'seed'|'solo'|'mismatch', n?, round?, cert?}): void;
          // LpFair.badge + 스타일 + 현지화("✓ 공정 · 5명 확인") + 탭 → 검증 시트. LpFair.badge 를 직접 불러도 같은 모양(후크)
     confirm(msg: string, o?: { ok?: string, cancel?: string, danger?: boolean }): Promise<boolean>;   // window.confirm 대체(인앱 안전)
     sheet(o: { title?: string, body: HTMLElement | string, onClose?(): void }): { el: HTMLElement, close(): void };   // 공용 바텀시트
     toast(msg: string, ms?: number): void;
     say(msg: string): void;                  // aria-live=polite 알림
     t(key: string, vars?: object): string;   // 문구 표(16개 언어, 빠진 언어 → en)
     lang(): string;                          // luckyplz_lang (gb → en)
     avatars: string[];                       // 16종 — LpRooms.profile.av 인덱스
     hub(el: HTMLElement): { el };            // [+] /lobby/ 허브(코드 6칸 · 방 만들기 그리드 · 최근 방 점) — lobby/index.html 이 쓴다
     route(input: string, el?: HTMLElement): Promise<Room | null>;   // [+] 코드/링크 → resolve → 여기서 참가 또는 이동(/r/ 는 replace)
   }
   게임 등록 대기열 [+]: 게임 인라인 스크립트는 로더보다 먼저 돈다 →
     window.LpRoomsQ = window.LpRoomsQ || [];
     LpRoomsQ.push(function (LpRooms, UI) { LpRooms.adapter({...}); UI.config({...}); });
   UI 가 부팅하면서(자동 참가·resume 전에) 차례로 부르고, 이후 push 는 즉시 실행된다(LpAutoPauseQ 와 같은 패턴).
   [+] 콜백이 Promise 를 돌려주면(턴제: 커널 스크립트 싣는 중) 자동 참가·resume 전에 최대 8초 기다린다.
   URL: ?r=CODE(참가) · ?lpr=new(이 게임으로 방 만들기 시트) · #k=<fp>.<tok>(초대 — sessionStorage lpr_inv 로 옮긴 뒤 주소창에서 지움)
   [+] window.__lprBoot — 자동 참가·resume 을 한 곳만 하도록 하는 깃발. UI 가 부팅하며 그 일을 맡으면 'ui' 로 세우고,
       이미 다른 값(게임 어댑터가 먼저 맡음, 예 'p3a')이면 UI 는 자동 참가·resume 을 건너뛴다. 게임도 같은 규칙으로 확인한다.

   자동 동작(v2 로더가 이 파일을 실으면): URL(?r= · /r/CODE · #k=) → sessionStorage lpr_inv 로 옮기고 주소창에서 지움 →
   LpRooms.resume() → (없으면) ?r= 코드로 참가(저장된 닉 있으면 묻지 않음) → 방이 붙으면 HUD 1개 +
   phase='lobby' 동안 풀 대기실 또는 띠. phase≠'lobby' 면 대기실이 닫히고 'play'. 게임 도크(LpChrome)에 👥 버튼.
   ===================================================================== */
(function (G) {
    'use strict';
    if (G.LpRoomsUI && G.LpRoomsUI.version && G.LpRoomsUI.version.indexOf('stub') < 0) return;
    var D = G.document;
    if (!D) return;
    var VER = '2.0.0';

    /* ── 아바타 16종 (lp_profile.av 인덱스, 코어와 공유) ─────────────── */
    var AV = ['🐼', '🦊', '🐯', '🐰', '🐶', '🐱', '🐨', '🐸', '🐧', '🦄', '🐙', '🐢', '🦉', '🐝', '🦖', '🐳'];
    var REACT = ['👍', '😂', '😱', '🔥', '👏', '🍀'];

    /* ── 문구 표 (§4.7) — 2~4단어·아이콘 우선. 빠진 키/언어 → en ───────── */
    var I = {
        ko: {
            create: '방 만들기', join: '입장', joinCode: '코드로 참가', code: '방 코드', nick: '닉네임', codePh: '코드 6자리 또는 링크',
            invite: '초대', inviteMsg: '메신저로 초대', copy: '복사', copied: '복사했어요', newLink: '링크 새로', linkNew: '새 링크를 만들었어요',
            ready: '준비', readyOn: '준비 완료', start: '시작', startAny: '준비한 사람만 시작', needN: '{n}명 더 필요', needReady: '준비 {a}/{b}',
            waitHost: '방장이 시작해요', pickGame: '게임 고르기', pickingGame: '방장이 게임 고르는 중', host: '방장', me: '나',
            watch: '관전', watchN: '관전 {n}', play: '참가', bot: '봇', addBot: '봇', away: '다른 앱', off: '끊김', on: '연결됨',
            kick: '내보내기', ban: '내보내고 차단', makeHost: '방장 넘기기', toWatch: '관전으로', rmBot: '봇 빼기',
            kickQ: '{n} 님을 내보낼까요?', banQ: '{n} 님을 차단할까요?', closeQ: '방을 닫을까요?', leaveQ: '방에서 나갈까요?',
            ok: '확인', cancel: '취소', yes: '네', lock: '잠금', appr: '승인 입장', pin: 'PIN', pause: '일시정지', resume: '계속',
            toLobby: '대기실로', switchG: '게임 바꾸기', closeRoom: '방 닫기', leave: '나가기', home: '홈',
            hostCheck: '방장 확인 중…', hostLost: '방장 연결 끊김', hostWait: '방장 기다리는 중', waitBtn: '기다리기',
            takeover: '{n} 님이 방장', meHost: '내가 방장이 됐어요', joinedN: '{n} 입장', leftN: '{n} 나감',
            kicked: '방에서 내보내졌어요', banned: '들어갈 수 없는 방', closed: '방이 닫혔어요', hostGone: '방장이 떠났어요', replaced: '다른 곳에서 이어서 진행 중',
            notFound: '방을 찾지 못했어요', conflict: '방장 확인 실패 · 링크로 들어오세요', badFp: '링크가 맞지 않아요', full: '방이 꽉 찼어요',
            locked: '잠긴 방이에요', rate: '잠시 뒤 다시', denied: '입장이 거절됐어요', pending: '방장 승인 기다리는 중…', pinNeed: 'PIN 4자리',
            pinBad: 'PIN 이 달라요', network: '연결이 안 돼요', version: '새로고침이 필요해요', unsupported: '이 브라우저는 안 돼요',
            inapp: '브라우저로 여는 중…', otherTab: '다른 탭에서 열려 있어요', here: '여기서 계속', retry: '다시', finding: '방 찾는 중…',
            joining: '들어가는 중…', creating: '방 만드는 중…', recent: '최근 방', gather: '먼저 모이기', moving: '게임으로 이동…',
            fairN: '✓ 공정 · {n}명 확인', fairSeed: '✓ 공정 시드', solo: '🎲 혼자 뽑기', mismatch: '⚠ {n}명 화면 다름', certCopy: '결과 링크 복사',
            fairT: '공정 추첨', replay: '다시 보기', sealHint: '모두 같은 그림이면 같은 방', paused: '일시정지', myTurn: '내 차례', pinFlood: 'PIN 시도 많음',
            askIn: '{n} 입장 요청', players: '{n}명', addMe: '내 이름 넣기', choose: '고르기', taken: '이미 골랐어요', rooms: '같이 하기',
            shareTxt: '🎲 {g} 같이 해요 · {c}', pinOnly: 'PIN {p}', inviteOnlyHint: '코드 입력자만',
            char: '캐릭터', color: '색', side: '자리', turnSec: '턴 시간', mode: '모드', seat: '자리',
            chat: '채팅', chatPh: '메시지 입력…', send: '보내기', chatEmpty: '참가자들과 채팅해 보세요',
            readyWait: '대기', allReady: '전원 준비 완료!', manage: '관리', banList: '차단 목록 ({n})', unban: '해제',
            netLost: '네트워크 재연결 중…', netBack: '다시 연결됐어요', rejoin: '방으로 복귀', rejoinBanner: '진행 중인 방'
        },
        en: {
            create: 'Create room', join: 'Join', joinCode: 'Join by code', code: 'Room code', nick: 'Nickname', codePh: '6-letter code or link',
            invite: 'Invite', inviteMsg: 'Invite via chat', copy: 'Copy', copied: 'Copied', newLink: 'New link', linkNew: 'New link made',
            ready: 'Ready', readyOn: 'Ready!', start: 'Start', startAny: 'Start with ready', needN: '{n} more needed', needReady: 'Ready {a}/{b}',
            waitHost: 'Host starts', pickGame: 'Pick a game', pickingGame: 'Host is picking', host: 'Host', me: 'me',
            watch: 'Watch', watchN: '{n} watching', play: 'Play', bot: 'Bot', addBot: 'Bot', away: 'away', off: 'offline', on: 'online',
            kick: 'Remove', ban: 'Remove & block', makeHost: 'Make host', toWatch: 'To watchers', rmBot: 'Remove bot',
            kickQ: 'Remove {n}?', banQ: 'Block {n}?', closeQ: 'Close the room?', leaveQ: 'Leave the room?',
            ok: 'OK', cancel: 'Cancel', yes: 'Yes', lock: 'Lock', appr: 'Approve joins', pin: 'PIN', pause: 'Pause', resume: 'Resume',
            toLobby: 'To lobby', switchG: 'Change game', closeRoom: 'Close room', leave: 'Leave', home: 'Home',
            hostCheck: 'Checking host…', hostLost: 'Host disconnected', hostWait: 'Waiting for host', waitBtn: 'Wait',
            takeover: '{n} is host now', meHost: 'You are host now', joinedN: '{n} joined', leftN: '{n} left',
            kicked: 'You were removed', banned: 'Can’t join this room', closed: 'Room closed', hostGone: 'Host left', replaced: 'Continued elsewhere',
            notFound: 'Room not found', conflict: 'Host check failed · use the link', badFp: 'Link doesn’t match', full: 'Room is full',
            locked: 'Room is locked', rate: 'Try again soon', denied: 'Join declined', pending: 'Waiting for host OK…', pinNeed: '4-digit PIN',
            pinBad: 'Wrong PIN', network: 'No connection', version: 'Please refresh', unsupported: 'Browser not supported',
            inapp: 'Opening in browser…', otherTab: 'Open in another tab', here: 'Continue here', retry: 'Retry', finding: 'Finding room…',
            joining: 'Joining…', creating: 'Creating…', recent: 'Recent', gather: 'Gather first', moving: 'Going to game…',
            fairN: '✓ Fair · {n} verified', fairSeed: '✓ Fair seed', solo: '🎲 Solo draw', mismatch: '⚠ {n} saw different', certCopy: 'Copy result link',
            fairT: 'Fair draw', replay: 'Replay', sealHint: 'Same pictures = same room', paused: 'Paused', myTurn: 'Your turn', pinFlood: 'Many PIN tries',
            askIn: '{n} wants in', players: '{n}', addMe: 'Add me', choose: 'Pick', taken: 'Already taken', rooms: 'Play together',
            shareTxt: '🎲 Play {g} with me · {c}', pinOnly: 'PIN {p}', inviteOnlyHint: 'code only',
            char: 'Character', color: 'Color', side: 'Side', turnSec: 'Turn time', mode: 'Mode', seat: 'Seat',
            chat: 'Chat', chatPh: 'Type a message…', send: 'Send', chatEmpty: 'Say hi to the room',
            readyWait: 'Wait', allReady: 'All ready!', manage: 'Manage', banList: 'Blocked ({n})', unban: 'Unblock',
            netLost: 'Reconnecting…', netBack: 'Back online', rejoin: 'Rejoin room', rejoinBanner: 'Active room'
        },
        ja: {
            create: 'ルーム作成', join: '参加', joinCode: 'コードで参加', code: 'ルームコード', nick: 'ニックネーム', codePh: '6文字コードかリンク',
            invite: '招待', inviteMsg: 'メッセで招待', copy: 'コピー', copied: 'コピーしました', newLink: '新しいリンク', linkNew: 'リンクを更新',
            ready: '準備', readyOn: '準備OK', start: 'スタート', startAny: '準備済みで開始', needN: 'あと{n}人', needReady: '準備 {a}/{b}',
            waitHost: 'ホストが開始', pickGame: 'ゲームを選ぶ', pickingGame: 'ホストが選択中', host: 'ホスト', me: '自分',
            watch: '観戦', watchN: '観戦 {n}', play: '参加', bot: 'ボット', addBot: 'ボット', away: '離席', off: '切断', on: '接続中',
            kick: '退出させる', ban: '退出+ブロック', makeHost: 'ホストを譲る', toWatch: '観戦へ', rmBot: 'ボットを外す',
            kickQ: '{n} を退出させますか？', banQ: '{n} をブロックしますか？', closeQ: 'ルームを閉じますか？', leaveQ: 'ルームを出ますか？',
            ok: 'OK', cancel: 'キャンセル', yes: 'はい', lock: 'ロック', appr: '承認制', pin: 'PIN', pause: '一時停止', resume: '再開',
            toLobby: 'ロビーへ', switchG: 'ゲーム変更', closeRoom: 'ルームを閉じる', leave: '退出', home: 'ホーム',
            hostCheck: 'ホスト確認中…', hostLost: 'ホスト切断', hostWait: 'ホスト待ち', waitBtn: '待つ',
            takeover: '{n} がホストに', meHost: 'あなたがホストに', joinedN: '{n} 参加', leftN: '{n} 退出',
            kicked: '退出させられました', banned: '参加できません', closed: 'ルーム終了', hostGone: 'ホストが退出', replaced: '別の場所で続行中',
            notFound: 'ルームが見つかりません', conflict: 'ホスト確認失敗・リンクで参加', badFp: 'リンクが一致しません', full: '満員です',
            locked: 'ロック中', rate: '少し待って再試行', denied: '参加を断られました', pending: 'ホストの承認待ち…', pinNeed: 'PIN 4桁',
            pinBad: 'PIN が違います', network: '接続できません', version: '再読み込みしてください', unsupported: '非対応ブラウザ',
            inapp: 'ブラウザで開いています…', otherTab: '別のタブで開いています', here: 'ここで続ける', retry: '再試行', finding: 'ルーム検索中…',
            joining: '参加中…', creating: '作成中…', recent: '最近のルーム', gather: '先に集合', moving: 'ゲームへ移動…',
            fairN: '✓ 公正 · {n}人確認', fairSeed: '✓ 公正シード', solo: '🎲 ひとり抽選', mismatch: '⚠ {n}人の画面が違う', certCopy: '結果リンクをコピー',
            fairT: '公正抽選', replay: 'もう一度見る', sealHint: '同じ絵なら同じルーム', paused: '一時停止中', myTurn: 'あなたの番', pinFlood: 'PIN 試行多数',
            askIn: '{n} が参加希望', players: '{n}人', addMe: '自分を追加', choose: '選ぶ', taken: '選択済み', rooms: 'みんなで遊ぶ',
            shareTxt: '🎲 {g} 一緒にやろう · {c}', pinOnly: 'PIN {p}', inviteOnlyHint: 'コード入力のみ',
            char: 'キャラ', color: '色', side: '手番', turnSec: '持ち時間', mode: 'モード', seat: '席',
            chat: 'チャット', chatPh: 'メッセージを入力…', send: '送信', chatEmpty: 'チャットしてみよう',
            readyWait: '待機', allReady: '全員準備OK!', manage: '管理', banList: 'ブロック中 ({n})', unban: '解除',
            netLost: '再接続中…', netBack: '再接続しました', rejoin: 'ルームに戻る', rejoinBanner: '参加中のルーム'
        },
        zh: {
            create: '创建房间', join: '加入', joinCode: '输入房间码', code: '房间码', nick: '昵称', codePh: '6位房间码或链接',
            invite: '邀请', inviteMsg: '发给好友', copy: '复制', copied: '已复制', newLink: '新链接', linkNew: '已生成新链接',
            ready: '准备', readyOn: '已准备', start: '开始', startAny: '已准备的先开始', needN: '还差{n}人', needReady: '准备 {a}/{b}',
            waitHost: '等房主开始', pickGame: '选游戏', pickingGame: '房主选游戏中', host: '房主', me: '我',
            watch: '观战', watchN: '观战 {n}', play: '参加', bot: '机器人', addBot: '机器人', away: '离开', off: '断线', on: '在线',
            kick: '移出', ban: '移出并拉黑', makeHost: '转让房主', toWatch: '改为观战', rmBot: '移除机器人',
            kickQ: '移出 {n}？', banQ: '拉黑 {n}？', closeQ: '关闭房间？', leaveQ: '离开房间？',
            ok: '确定', cancel: '取消', yes: '是', lock: '锁定', appr: '审核加入', pin: 'PIN', pause: '暂停', resume: '继续',
            toLobby: '回大厅', switchG: '换游戏', closeRoom: '关闭房间', leave: '离开', home: '首页',
            hostCheck: '确认房主中…', hostLost: '房主已断线', hostWait: '等待房主', waitBtn: '等待',
            takeover: '{n} 成为房主', meHost: '你成为房主了', joinedN: '{n} 加入', leftN: '{n} 离开',
            kicked: '你被移出了房间', banned: '无法加入', closed: '房间已关闭', hostGone: '房主离开了', replaced: '已在别处继续',
            notFound: '找不到房间', conflict: '房主验证失败 · 请用链接', badFp: '链接不匹配', full: '房间已满',
            locked: '房间已锁定', rate: '请稍后再试', denied: '加入被拒绝', pending: '等待房主同意…', pinNeed: '4位PIN',
            pinBad: 'PIN 错误', network: '无法连接', version: '请刷新页面', unsupported: '浏览器不支持',
            inapp: '正在用浏览器打开…', otherTab: '已在其他标签页打开', here: '在这里继续', retry: '重试', finding: '寻找房间…',
            joining: '加入中…', creating: '创建中…', recent: '最近房间', gather: '先集合', moving: '前往游戏…',
            fairN: '✓ 公平 · {n}人确认', fairSeed: '✓ 公平种子', solo: '🎲 单人抽签', mismatch: '⚠ {n}人画面不同', certCopy: '复制结果链接',
            fairT: '公平抽签', replay: '重播', sealHint: '图案相同=同一房间', paused: '已暂停', myTurn: '轮到你了', pinFlood: 'PIN 尝试过多',
            askIn: '{n} 请求加入', players: '{n}人', addMe: '加上我', choose: '选择', taken: '已被选', rooms: '一起玩',
            shareTxt: '🎲 一起玩{g} · {c}', pinOnly: 'PIN {p}', inviteOnlyHint: '仅输入码时',
            char: '角色', color: '颜色', side: '执子', turnSec: '回合时间', mode: '模式', seat: '座位',
            chat: '聊天', chatPh: '输入消息…', send: '发送', chatEmpty: '和大家打个招呼吧',
            readyWait: '等待', allReady: '全员已准备!', manage: '管理', banList: '黑名单 ({n})', unban: '解封',
            netLost: '重新连接中…', netBack: '已重新连接', rejoin: '回到房间', rejoinBanner: '进行中的房间'
        },
        es: {
            create: 'Crear sala', join: 'Entrar', joinCode: 'Entrar con código', code: 'Código', nick: 'Apodo', codePh: 'Código de 6 o enlace',
            invite: 'Invitar', inviteMsg: 'Invitar por chat', copy: 'Copiar', copied: 'Copiado', newLink: 'Nuevo enlace', linkNew: 'Enlace nuevo',
            ready: 'Listo', readyOn: '¡Listo!', start: 'Empezar', startAny: 'Empezar con listos', needN: 'Faltan {n}', needReady: 'Listos {a}/{b}',
            waitHost: 'El anfitrión empieza', pickGame: 'Elegir juego', pickingGame: 'El anfitrión elige', host: 'Anfitrión', me: 'yo',
            watch: 'Ver', watchN: '{n} mirando', play: 'Jugar', bot: 'Bot', addBot: 'Bot', away: 'fuera', off: 'desconectado', on: 'conectado',
            kick: 'Sacar', ban: 'Sacar y bloquear', makeHost: 'Hacer anfitrión', toWatch: 'A espectadores', rmBot: 'Quitar bot',
            kickQ: '¿Sacar a {n}?', banQ: '¿Bloquear a {n}?', closeQ: '¿Cerrar la sala?', leaveQ: '¿Salir de la sala?',
            ok: 'OK', cancel: 'Cancelar', yes: 'Sí', lock: 'Cerrar', appr: 'Aprobar entradas', pin: 'PIN', pause: 'Pausa', resume: 'Seguir',
            toLobby: 'A la sala', switchG: 'Cambiar juego', closeRoom: 'Cerrar sala', leave: 'Salir', home: 'Inicio',
            hostCheck: 'Comprobando anfitrión…', hostLost: 'Anfitrión desconectado', hostWait: 'Esperando anfitrión', waitBtn: 'Esperar',
            takeover: '{n} es anfitrión', meHost: 'Ahora eres anfitrión', joinedN: '{n} entró', leftN: '{n} salió',
            kicked: 'Te sacaron de la sala', banned: 'No puedes entrar', closed: 'Sala cerrada', hostGone: 'El anfitrión se fue', replaced: 'Sigue en otro lugar',
            notFound: 'Sala no encontrada', conflict: 'Anfitrión no verificado · usa el enlace', badFp: 'El enlace no coincide', full: 'Sala llena',
            locked: 'Sala cerrada', rate: 'Prueba en un rato', denied: 'Entrada rechazada', pending: 'Esperando al anfitrión…', pinNeed: 'PIN de 4',
            pinBad: 'PIN incorrecto', network: 'Sin conexión', version: 'Recarga la página', unsupported: 'Navegador no compatible',
            inapp: 'Abriendo en el navegador…', otherTab: 'Abierta en otra pestaña', here: 'Seguir aquí', retry: 'Reintentar', finding: 'Buscando sala…',
            joining: 'Entrando…', creating: 'Creando…', recent: 'Recientes', gather: 'Reunirse primero', moving: 'Yendo al juego…',
            fairN: '✓ Justo · {n} verificados', fairSeed: '✓ Semilla justa', solo: '🎲 Sorteo solo', mismatch: '⚠ {n} vieron otro', certCopy: 'Copiar enlace',
            fairT: 'Sorteo justo', replay: 'Ver de nuevo', sealHint: 'Mismos dibujos = misma sala', paused: 'En pausa', myTurn: 'Tu turno', pinFlood: 'Muchos intentos de PIN',
            askIn: '{n} quiere entrar', players: '{n}', addMe: 'Añadirme', choose: 'Elegir', taken: 'Ya elegido', rooms: 'Jugar juntos',
            shareTxt: '🎲 Juguemos {g} · {c}', pinOnly: 'PIN {p}', inviteOnlyHint: 'solo con código',
            char: 'Personaje', color: 'Color', side: 'Lado', turnSec: 'Tiempo', mode: 'Modo', seat: 'Asiento',
            chat: 'Chat', chatPh: 'Escribe un mensaje…', send: 'Enviar', chatEmpty: 'Saluda en el chat',
            readyWait: 'Espera', allReady: '¡Todos listos!', manage: 'Gestionar', banList: 'Bloqueados ({n})', unban: 'Quitar',
            netLost: 'Reconectando…', netBack: 'Conectado', rejoin: 'Volver a la sala', rejoinBanner: 'Sala activa'
        },
        pt: {
            create: 'Criar sala', join: 'Entrar', joinCode: 'Entrar com código', code: 'Código', nick: 'Apelido', codePh: 'Código de 6 ou link',
            invite: 'Convidar', inviteMsg: 'Convidar no chat', copy: 'Copiar', copied: 'Copiado', newLink: 'Novo link', linkNew: 'Link novo',
            ready: 'Pronto', readyOn: 'Pronto!', start: 'Começar', startAny: 'Começar com prontos', needN: 'Faltam {n}', needReady: 'Prontos {a}/{b}',
            waitHost: 'O anfitrião começa', pickGame: 'Escolher jogo', pickingGame: 'Anfitrião escolhendo', host: 'Anfitrião', me: 'eu',
            watch: 'Assistir', watchN: '{n} assistindo', play: 'Jogar', bot: 'Bot', addBot: 'Bot', away: 'fora', off: 'desconectado', on: 'conectado',
            kick: 'Remover', ban: 'Remover e bloquear', makeHost: 'Passar anfitrião', toWatch: 'Para plateia', rmBot: 'Tirar bot',
            kickQ: 'Remover {n}?', banQ: 'Bloquear {n}?', closeQ: 'Fechar a sala?', leaveQ: 'Sair da sala?',
            ok: 'OK', cancel: 'Cancelar', yes: 'Sim', lock: 'Trancar', appr: 'Aprovar entradas', pin: 'PIN', pause: 'Pausar', resume: 'Continuar',
            toLobby: 'Para a sala', switchG: 'Trocar jogo', closeRoom: 'Fechar sala', leave: 'Sair', home: 'Início',
            hostCheck: 'Checando anfitrião…', hostLost: 'Anfitrião caiu', hostWait: 'Esperando anfitrião', waitBtn: 'Esperar',
            takeover: '{n} é o anfitrião', meHost: 'Você é o anfitrião', joinedN: '{n} entrou', leftN: '{n} saiu',
            kicked: 'Você foi removido', banned: 'Não pode entrar', closed: 'Sala fechada', hostGone: 'O anfitrião saiu', replaced: 'Continua em outro lugar',
            notFound: 'Sala não encontrada', conflict: 'Anfitrião não verificado · use o link', badFp: 'Link não confere', full: 'Sala cheia',
            locked: 'Sala trancada', rate: 'Tente daqui a pouco', denied: 'Entrada recusada', pending: 'Esperando o anfitrião…', pinNeed: 'PIN de 4',
            pinBad: 'PIN errado', network: 'Sem conexão', version: 'Recarregue a página', unsupported: 'Navegador sem suporte',
            inapp: 'Abrindo no navegador…', otherTab: 'Aberta em outra aba', here: 'Continuar aqui', retry: 'Tentar de novo', finding: 'Procurando sala…',
            joining: 'Entrando…', creating: 'Criando…', recent: 'Recentes', gather: 'Reunir primeiro', moving: 'Indo ao jogo…',
            fairN: '✓ Justo · {n} conferiram', fairSeed: '✓ Semente justa', solo: '🎲 Sorteio solo', mismatch: '⚠ {n} viram diferente', certCopy: 'Copiar link',
            fairT: 'Sorteio justo', replay: 'Ver de novo', sealHint: 'Mesmos desenhos = mesma sala', paused: 'Pausado', myTurn: 'Sua vez', pinFlood: 'Muitas tentativas de PIN',
            askIn: '{n} quer entrar', players: '{n}', addMe: 'Me incluir', choose: 'Escolher', taken: 'Já escolhido', rooms: 'Jogar juntos',
            shareTxt: '🎲 Bora jogar {g} · {c}', pinOnly: 'PIN {p}', inviteOnlyHint: 'só com código',
            char: 'Personagem', color: 'Cor', side: 'Lado', turnSec: 'Tempo', mode: 'Modo', seat: 'Lugar',
            chat: 'Chat', chatPh: 'Digite uma mensagem…', send: 'Enviar', chatEmpty: 'Mande um oi no chat',
            readyWait: 'Espera', allReady: 'Todos prontos!', manage: 'Gerenciar', banList: 'Bloqueados ({n})', unban: 'Desbloquear',
            netLost: 'Reconectando…', netBack: 'Reconectado', rejoin: 'Voltar à sala', rejoinBanner: 'Sala ativa'
        },
        /* 그 밖의 언어 — 눈에 가장 많이 띄는 키만. 나머지는 en */
        de: { create: 'Raum erstellen', join: 'Beitreten', joinCode: 'Mit Code beitreten', code: 'Raumcode', nick: 'Spitzname', invite: 'Einladen', inviteMsg: 'Per Chat einladen', copy: 'Kopieren', copied: 'Kopiert', ready: 'Bereit', readyOn: 'Bereit!', start: 'Start', host: 'Host', watch: 'Zuschauen', play: 'Spielen', leave: 'Verlassen', closeRoom: 'Raum schließen', switchG: 'Spiel wechseln', lock: 'Sperren', ok: 'OK', cancel: 'Abbrechen', notFound: 'Raum nicht gefunden', hostLost: 'Host getrennt', finding: 'Suche Raum…', joining: 'Trete bei…', pickGame: 'Spiel wählen', home: 'Start', retry: 'Nochmal' },
        fr: { create: 'Créer un salon', join: 'Rejoindre', joinCode: 'Rejoindre par code', code: 'Code du salon', nick: 'Pseudo', invite: 'Inviter', inviteMsg: 'Inviter par chat', copy: 'Copier', copied: 'Copié', ready: 'Prêt', readyOn: 'Prêt !', start: 'Lancer', host: 'Hôte', watch: 'Regarder', play: 'Jouer', leave: 'Quitter', closeRoom: 'Fermer le salon', switchG: 'Changer de jeu', lock: 'Verrouiller', ok: 'OK', cancel: 'Annuler', notFound: 'Salon introuvable', hostLost: 'Hôte déconnecté', finding: 'Recherche…', joining: 'Connexion…', pickGame: 'Choisir un jeu', home: 'Accueil', retry: 'Réessayer' },
        ru: { create: 'Создать комнату', join: 'Войти', joinCode: 'Войти по коду', code: 'Код комнаты', nick: 'Ник', invite: 'Пригласить', inviteMsg: 'Пригласить в чате', copy: 'Копировать', copied: 'Скопировано', ready: 'Готов', readyOn: 'Готов!', start: 'Старт', host: 'Хост', watch: 'Смотреть', play: 'Играть', leave: 'Выйти', closeRoom: 'Закрыть комнату', switchG: 'Сменить игру', lock: 'Закрыть вход', ok: 'OK', cancel: 'Отмена', notFound: 'Комната не найдена', hostLost: 'Хост отключился', finding: 'Ищем комнату…', joining: 'Входим…', pickGame: 'Выбрать игру', home: 'Домой', retry: 'Ещё раз' },
        tr: { create: 'Oda kur', join: 'Katıl', joinCode: 'Kodla katıl', code: 'Oda kodu', nick: 'Takma ad', invite: 'Davet et', copy: 'Kopyala', copied: 'Kopyalandı', ready: 'Hazır', start: 'Başla', host: 'Ev sahibi', watch: 'İzle', play: 'Oyna', leave: 'Çık', ok: 'Tamam', cancel: 'İptal', home: 'Ana sayfa' },
        id: { create: 'Buat ruang', join: 'Gabung', joinCode: 'Gabung pakai kode', code: 'Kode ruang', nick: 'Nama', invite: 'Undang', copy: 'Salin', copied: 'Disalin', ready: 'Siap', start: 'Mulai', host: 'Host', watch: 'Tonton', play: 'Main', leave: 'Keluar', ok: 'OK', cancel: 'Batal', home: 'Beranda' },
        vi: { create: 'Tạo phòng', join: 'Vào', joinCode: 'Vào bằng mã', code: 'Mã phòng', nick: 'Biệt danh', invite: 'Mời', copy: 'Sao chép', copied: 'Đã chép', ready: 'Sẵn sàng', start: 'Bắt đầu', host: 'Chủ phòng', watch: 'Xem', play: 'Chơi', leave: 'Rời', ok: 'OK', cancel: 'Hủy', home: 'Trang chủ' },
        th: { create: 'สร้างห้อง', join: 'เข้าร่วม', joinCode: 'เข้าด้วยรหัส', code: 'รหัสห้อง', nick: 'ชื่อเล่น', invite: 'ชวน', copy: 'คัดลอก', copied: 'คัดลอกแล้ว', ready: 'พร้อม', start: 'เริ่ม', host: 'เจ้าของห้อง', watch: 'ดู', play: 'เล่น', leave: 'ออก', ok: 'ตกลง', cancel: 'ยกเลิก', home: 'หน้าแรก' },
        hi: { create: 'रूम बनाएँ', join: 'जुड़ें', joinCode: 'कोड से जुड़ें', code: 'रूम कोड', nick: 'उपनाम', invite: 'बुलाएँ', copy: 'कॉपी', copied: 'कॉपी हुआ', ready: 'तैयार', start: 'शुरू', host: 'होस्ट', watch: 'देखें', play: 'खेलें', leave: 'छोड़ें', ok: 'ठीक', cancel: 'रद्द', home: 'होम' },
        ar: { create: 'أنشئ غرفة', join: 'انضم', joinCode: 'انضم بالرمز', code: 'رمز الغرفة', nick: 'اللقب', invite: 'ادعُ', copy: 'نسخ', copied: 'تم النسخ', ready: 'جاهز', start: 'ابدأ', host: 'المضيف', watch: 'شاهد', play: 'العب', leave: 'غادر', ok: 'حسناً', cancel: 'إلغاء', home: 'الرئيسية' }
    };
    /* 닉네임 생성기 — 형용사+동물 (es/pt 는 동물+형용사) */
    var NICK = {
        ko: [['신나는', '용감한', '졸린', '배고픈', '빠른', '느긋한', '반짝', '수줍은', '행운의', '씩씩한', '엉뚱한', '다정한'], ['판다', '여우', '호랑이', '토끼', '강아지', '고양이', '코알라', '펭귄', '수달', '햄스터', '부엉이', '거북이']],
        en: [['Happy', 'Brave', 'Sleepy', 'Hungry', 'Zippy', 'Chill', 'Shiny', 'Shy', 'Lucky', 'Bold', 'Silly', 'Kind'], ['Panda', 'Fox', 'Tiger', 'Bunny', 'Pup', 'Kitty', 'Koala', 'Otter', 'Owl', 'Duck', 'Frog', 'Bee']],
        ja: [['げんきな', 'ねむい', 'はらぺこ', 'はやい', 'のんびり', 'きらきら', 'てれや', 'ラッキー', 'つよい', 'へんてこ', 'やさしい', 'ゆうかん'], ['パンダ', 'キツネ', 'トラ', 'ウサギ', 'イヌ', 'ネコ', 'コアラ', 'ペンギン', 'カワウソ', 'ハムスター', 'フクロウ', 'カメ']],
        zh: [['开心的', '勇敢的', '困困的', '饿饿的', '飞快的', '悠闲的', '闪亮的', '害羞的', '幸运的', '帅气的', '调皮的', '温柔的'], ['熊猫', '狐狸', '老虎', '兔子', '小狗', '小猫', '考拉', '企鹅', '水獭', '仓鼠', '猫头鹰', '乌龟']],
        es: [['Feliz', 'Veloz', 'Valiente', 'Amable', 'Audaz', 'Genial', 'Alegre', 'Fuerte', 'Ágil', 'Libre', 'Dulce', 'Leal'], ['Panda', 'Zorro', 'Tigre', 'Conejo', 'Perrito', 'Gatito', 'Koala', 'Búho', 'Nutria', 'Pato', 'Rana', 'Oso']],
        pt: [['Feliz', 'Veloz', 'Valente', 'Gentil', 'Audaz', 'Legal', 'Alegre', 'Forte', 'Ágil', 'Livre', 'Doce', 'Leal'], ['Panda', 'Raposa', 'Tigre', 'Coelho', 'Cachorro', 'Gatinho', 'Coala', 'Coruja', 'Lontra', 'Pato', 'Sapo', 'Urso']]
    };

    /* [+] 추첨 띠(drawStrip) 문구 — 빠진 언어는 en */
    var I2 = {
        allowIn: { ko: '참가자 이름 넣기 허용', en: 'Let guests add names', ja: '参加者の名前追加を許可', zh: '允许加入名单', es: 'Permitir añadir nombres', pt: 'Permitir incluir nomes',
            de: 'Namen hinzufügen erlauben', fr: 'Autoriser l’ajout de noms', ru: 'Разрешить добавлять имена', tr: 'İsim eklemeye izin ver', id: 'Izinkan tambah nama',
            vi: 'Cho phép thêm tên', th: 'ให้เพิ่มชื่อได้', hi: 'नाम जोड़ने दें', ar: 'السماح بإضافة الأسماء' },
        fillIn: { ko: '멤버로 채우기', en: 'Fill with members', ja: 'メンバーで埋める', zh: '用成员填充', es: 'Llenar con miembros', pt: 'Preencher com membros',
            de: 'Mit Mitgliedern füllen', fr: 'Remplir avec les membres', ru: 'Заполнить участниками', tr: 'Üyelerle doldur', id: 'Isi dengan anggota',
            vi: 'Điền bằng thành viên', th: 'เติมด้วยสมาชิก', hi: 'सदस्यों से भरें', ar: 'املأ بالأعضاء' },
        /* [+] 턴제(통합 2차): 턴 시간 칩 기본 표시 · 끔 */
        secN: { ko: '{n}초', en: '{n}s', ja: '{n}秒', zh: '{n}秒', es: '{n} s', pt: '{n} s', de: '{n} s', fr: '{n} s', ru: '{n} с', tr: '{n} sn', id: '{n} dtk',
            vi: '{n}s', th: '{n} วิ', hi: '{n} से', ar: '{n} ث' },
        offV: { ko: '끔', en: 'Off', ja: 'なし', zh: '关', es: 'No', pt: 'Não', de: 'Aus', fr: 'Non', ru: 'Выкл', tr: 'Kapalı', id: 'Mati', vi: 'Tắt', th: 'ปิด', hi: 'बंद', ar: 'إيقاف' }
    };
    Object.keys(I2).forEach(function (k) { Object.keys(I2[k]).forEach(function (l) { if (I[l] && I[l][k] == null) I[l][k] = I2[k][l]; }); });

    /* [+] 2026-12-03 배틀넷 일반화 문구 — 키(언어). ko/en/ja/zh/es/pt, 나머지 언어는 en */
    var I3 = {
        bingoCapacity: {ko:'방 정원 (방장 포함)',en:'Room capacity (including host)',ja:'ルーム定員（ホスト含む）',zh:'房间人数（含房主）',es:'Capacidad (incluye al anfitrión)',pt:'Lotação (inclui o anfitrião)'},
        bingoEventSize: {ko:'50명 · 행사 권장',en:'50 · recommended for events',ja:'50人 · イベント推奨',zh:'50人 · 活动推荐',es:'50 · recomendado para eventos',pt:'50 · recomendado para eventos'},
        bingoJoinHint: { ko: '초대 링크를 열거나 QR을 스캔하세요. 방 코드 6자리로도 참가할 수 있어요.', en: 'Open your invite link, scan the QR code, or enter your six-character room code.', ja: '招待リンク、QRコード、または6文字のルームコードで参加できます。', zh: '打开邀请链接、扫码或输入六位房间码即可加入。', es: 'Abre la invitación, escanea el QR o introduce el código de seis caracteres.', pt: 'Abra o convite, escaneie o QR ou digite o código de seis caracteres.' },
        friends: { ko: '친구 목록', en: 'Friends', ja: 'フレンド一覧', zh: '好友列表', es: 'Amigos', pt: 'Amigos' },
        addFriend: { ko: '친구 추가', en: 'Add friend', ja: 'フレンド申請', zh: '添加好友', es: 'Añadir amigo', pt: 'Adicionar amigo' },
        acceptFriend: { ko: '친구 요청 수락', en: 'Accept friend request', ja: 'フレンド申請を承認', zh: '接受好友请求', es: 'Aceptar solicitud', pt: 'Aceitar pedido' },
        friendAdded: { ko: '친구', en: 'Friends', ja: 'フレンド', zh: '已是好友', es: 'Amigos', pt: 'Amigos' },
        friendSent: { ko: '친구 요청 보냄', en: 'Request sent', ja: '申請済み', zh: '请求已发送', es: 'Solicitud enviada', pt: 'Pedido enviado' },
        report: { ko: '신고', en: 'Report', ja: '通報', zh: '举报', es: 'Denunciar', pt: 'Denunciar' },
        friendUnavailable: { ko: '이 계정에 친구 요청을 보낼 수 없어요.', en: 'This account cannot receive this request.', ja: 'このアカウントには申請できません。', zh: '无法向该账号发送请求。' },
        waitHostMsg: { ko: '방장 응답 대기 중 · 메신저에서 돌아오면 자동으로 연결합니다.', en: 'Waiting for the host to return from sharing. Reconnecting automatically.',
            ja: '招待中のホストの復帰を待っています。自動で再接続します。', zh: '正在等待房主返回，随后自动连接。',
            es: 'Esperando al anfitrión. Se reconecta solo.', pt: 'Aguardando o anfitrião. Reconecta sozinho.' },
        waitHostBtn: { ko: '방장 복귀 기다리기', en: 'Wait for the host', ja: 'ホストの復帰を待つ', zh: '等待房主返回', es: 'Esperar al anfitrión', pt: 'Esperar o anfitrião' },
        findRooms: { ko: '대기실 찾기', en: 'Find rooms', ja: 'ルームを探す', zh: '找房间', es: 'Buscar salas', pt: 'Buscar salas' },
        access: { ko: '공개 범위', en: 'Visibility', ja: '公開範囲', zh: '公开范围', es: 'Visibilidad', pt: 'Visibilidade' },
        accInvite: { ko: '초대 전용', en: 'Invite only', ja: '招待のみ', zh: '仅邀请', es: 'Solo invitación', pt: 'Só convite' },
        accFriends: { ko: '친구에게 열기', en: 'Open to friends', ja: 'フレンドに公開', zh: '向好友开放', es: 'Abierta a amigos', pt: 'Aberta a amigos' },
        accPublic: { ko: '공개 대기실', en: 'Public lobby', ja: '公開ロビー', zh: '公开大厅', es: 'Sala pública', pt: 'Sala pública' },
        accNamed: { ko: '제목+비밀번호', en: 'Title + PIN', ja: 'タイトル+PIN', zh: '标题+PIN', es: 'Título + PIN', pt: 'Título + PIN' },
        accInviteD: { ko: '링크나 코드를 받은 사람만 들어와요', en: 'Only people with the link or code', ja: 'リンクかコードを知る人だけ', zh: '只有收到链接或代码的人能进', es: 'Solo quien tenga el enlace o código', pt: 'Só quem tem o link ou código' },
        accFriendsD: { ko: '내 친구가 메신저에서 따라 들어와요', en: 'Your friends can follow you in', ja: 'フレンドがついて来られます', zh: '好友可以跟随进入', es: 'Tus amigos pueden seguirte', pt: 'Seus amigos podem te seguir' },
        accPublicD: { ko: '대기실 목록에 보여요', en: 'Shown in the room list', ja: 'ルーム一覧に表示されます', zh: '会显示在房间列表里', es: 'Aparece en la lista de salas', pt: 'Aparece na lista de salas' },
        roomTitle: { ko: '방 제목', en: 'Room title', ja: 'ルーム名', zh: '房间名', es: 'Título de sala', pt: 'Título da sala' },
        roomTitlePh: { ko: '{n}의 {g}', en: '{n}\u2019s {g}', ja: '{n}の{g}', zh: '{n}的{g}', es: '{g} de {n}', pt: '{g} de {n}' },
        needTitlePin: { ko: '제목과 PIN 4자리', en: 'Title and 4-digit PIN', ja: 'タイトルとPIN4桁', zh: '标题和4位PIN', es: 'Título y PIN de 4', pt: 'Título e PIN de 4' },
        searching: { ko: '확인 중…', en: 'Checking…', ja: '確認中…', zh: '确认中…', es: 'Comprobando…', pt: 'Verificando…' },
        noRooms: { ko: '참가 가능한 방이 없어요', en: 'No open rooms', ja: '参加できるルームがありません', zh: '没有可加入的房间', es: 'No hay salas abiertas', pt: 'Nenhuma sala aberta' },
        dirFail: { ko: '연결 실패 · 다시 시도 중', en: 'Connection failed · retrying', ja: '接続失敗・再試行中', zh: '连接失败 · 重试中', es: 'Sin conexión · reintentando', pt: 'Falha · tentando de novo' },
        findByTitle: { ko: '제목으로 찾기', en: 'Find by title', ja: 'タイトルで探す', zh: '按标题查找', es: 'Buscar por título', pt: 'Buscar por título' },
        findGo: { ko: '찾기', en: 'Find', ja: '探す', zh: '查找', es: 'Buscar', pt: 'Buscar' },
        leaseAway: { ko: '초대하러 다녀와도 5분 유지', en: 'Share an invite \u00b7 room kept 5 min', ja: '招待中は5分間ルームを維持', zh: '离开分享邀请后房间保留5分钟', es: 'Invita con calma \u00b7 5 min', pt: 'Convide com calma \u00b7 5 min' },
        leaseWait: { ko: '방장 응답 대기 · {n}초', en: 'Waiting for host \u00b7 {n}s', ja: 'ホストの応答待ち \u00b7 {n}秒', zh: '等待房主响应 \u00b7 {n}秒', es: 'Esperando anfitrión \u00b7 {n}s', pt: 'Aguardando anfitrião \u00b7 {n}s' },
        leaseKeep: { ko: '계속 대기', en: 'Keep waiting', ja: '待機を続ける', zh: '继续等待', es: 'Seguir esperando', pt: 'Continuar esperando' },
        boardRoster: { ko: '참가자', en: 'Players', ja: '参加者', zh: '玩家', es: 'Jugadores', pt: 'Jogadores' },
        boardSettings: { ko: '설정', en: 'Settings', ja: '設定', zh: '设置', es: 'Ajustes', pt: 'Ajustes' },
        boardReact: { ko: '리액션', en: 'Reactions', ja: 'リアクション', zh: '表情', es: 'Reacciones', pt: 'Reações' }
    };
    Object.keys(I3).forEach(function (k) { Object.keys(I3[k]).forEach(function (l) { if (I[l] && I[l][k] == null) I[l][k] = I3[k][l]; }); });

    function lsGet(k) { try { return G.localStorage.getItem(k); } catch (_) { return null; } }
    function lsSet(k, v) { try { if (v == null) G.localStorage.removeItem(k); else G.localStorage.setItem(k, v); } catch (_) {} }
    function ssGet(k) { try { return G.sessionStorage.getItem(k); } catch (_) { return null; } }
    function ssSet(k, v) { try { if (v == null) G.sessionStorage.removeItem(k); else G.sessionStorage.setItem(k, v); } catch (_) {} }
    function jparse(s, d) { try { var v = JSON.parse(s); return v == null ? d : v; } catch (_) { return d; } }
    function lang() { var l = String((CFG && CFG.lang && CFG.lang()) || lsGet('luckyplz_lang') || 'en').toLowerCase().slice(0, 2); return l === 'gb' ? 'en' : l; }
    function t(k, v) {
        var L = I[lang()] || I.en, s = L[k] != null ? L[k] : (I.en[k] != null ? I.en[k] : k);
        if (v) s = s.replace(/\{(\w+)\}/g, function (_, x) { return v[x] != null ? String(v[x]) : ''; });
        return s;
    }
    function tl(o) { if (o == null) return ''; if (typeof o === 'string') return o; var l = lang(); return o[l] || o.en || o.ko || ''; }

    /* ── DOM 도구 ───────────────────────────────────────────── */
    function E(tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
    function B(cls, txt, fn, aria) {
        var b = E('button', 'lpr-btn' + (cls ? ' ' + cls : ''), txt); b.type = 'button';
        if (aria) b.setAttribute('aria-label', aria);
        if (fn) b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); if (!b.disabled) fn(e); });
        return b;
    }
    /* 캔버스 게임의 touchstart preventDefault 가 click 합성을 막는 함정(메모리 mobile_canvas_click_trap) —
       우리 층 안의 터치는 게임까지 내려가지 않게 버블 단계에서 멈춘다 */
    function shield(el) {
        ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keydown', 'keyup', 'wheel'].forEach(function (ev) {
            el.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
        });
        return el;
    }
    function fmtCode(c) { c = String(c || ''); return c.length === 6 ? c.slice(0, 3) + '-' + c.slice(3) : c; }
    function avOf(i) { return AV[Math.max(0, Math.min(15, i | 0))]; }
    function gname(id) { try { return G.LpGames ? G.LpGames.name(id, lang()) : id; } catch (_) { return id; } }
    function gicon(id) { try { var e = G.LpGames && G.LpGames.get(id); return e ? e.icon : null; } catch (_) { return null; } }
    function reg(id) { try { return G.LpGames && G.LpGames.get(id); } catch (_) { return null; } }
    function iconEl(id, cls) {
        var src = gicon(id), w = E('span', 'lpr-gi' + (cls ? ' ' + cls : ''));
        if (src) { var im = E('img'); im.src = src; im.alt = ''; im.decoding = 'async'; im.onerror = function () { w.textContent = '🎲'; }; w.appendChild(im); }
        else w.textContent = '🎲';
        return w;
    }
    function copyText(s) {
        return new Promise(function (res) {
            try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(s).then(function () { res(true); }, fallback); return; } } catch (_) {}
            fallback();
            function fallback() {
                try { var ta = E('textarea'); ta.value = s; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-99px;opacity:0'; D.body.appendChild(ta); ta.select(); var ok = D.execCommand('copy'); ta.remove(); res(!!ok); } catch (_) { res(false); }
            }
        });
    }
    function pageGid() {
        var m = /^\/games\/([a-z0-9-]+)\//.exec(location.pathname);
        if (m) return m[1];
        if (/^\/(lobby|r)(\/|$)/.test(location.pathname)) return 'lobby';
        return null;
    }

    /* 게임 페이지(허브 /lobby/ 제외) — 방장 복귀 기다리기·수동 코드 입장·초대 복원이 일반화되는 범위 */
    function hostPage() { var g = pageGid(); return g && g !== 'lobby' ? g : null; }

    /* ── CSS ─────────────────────────────────────────────────── */
    var CSS =
        '.lpr-root,.lpr-root *{box-sizing:border-box}' +
        '.lpr-root{font-family:"Noto Sans KR",system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;-webkit-tap-highlight-color:transparent;line-height:1.25;letter-spacing:0;text-align:left}' +
        '.lpr-btn{min-height:44px;min-width:44px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#fff;' +
        'font:700 15px/1.1 "Noto Sans KR",system-ui,sans-serif;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;touch-action:manipulation;' +
        'white-space:nowrap;text-transform:none;letter-spacing:0;box-shadow:none;transition:background .15s,opacity .15s,border-color .15s}' +
        '.lpr-btn:hover{background:rgba(255,255,255,.12)}.lpr-btn:active{transform:translateY(1px)}' +
        '.lpr-btn:focus-visible{outline:2px solid #FFE66D;outline-offset:2px}' +
        '.lpr-btn.pri{background:linear-gradient(135deg,#00D9FF,#4FC3F7);color:#03131b;border-color:transparent}' +
        '.lpr-btn.go{background:linear-gradient(135deg,#FF6B35,#FFB347);color:#1d0c00;border-color:transparent;font-size:17px}' +
        '.lpr-btn.on{background:rgba(0,217,255,.18);border-color:#00D9FF;color:#bff4ff}' +
        '.lpr-btn.ok{background:rgba(76,217,100,.2);border-color:#4CD964;color:#d9ffe0}' +
        '.lpr-btn.danger{color:#ff9d94;border-color:rgba(255,120,110,.45);background:rgba(255,80,70,.08)}' +
        '.lpr-btn.ghost{background:transparent;border-color:transparent}' +
        '.lpr-btn[disabled]{opacity:.36;cursor:default}' +
        '.lpr-btn.wide{width:100%}' +
        '.lpr-ico{font-size:20px;line-height:1}' +
        '.lpr-gi{display:inline-flex;width:28px;height:28px;align-items:center;justify-content:center;font-size:20px;flex:0 0 auto}' +
        '.lpr-gi img{width:100%;height:100%;object-fit:contain}' +
        /* 바텀시트 */
        '.lpr-bd{position:fixed;inset:0;z-index:9700;background:rgba(3,3,12,.6);display:flex;align-items:flex-end;justify-content:center;animation:lprFade .14s ease}' +
        '.lpr-sheet{width:100%;max-width:520px;max-height:92vh;max-height:92dvh;overflow:auto;background:#141430;border:1px solid rgba(255,255,255,.1);border-bottom:0;' +
        'border-radius:20px 20px 0 0;padding:14px 16px calc(16px + env(safe-area-inset-bottom,0px));box-shadow:0 -12px 40px rgba(0,0,0,.5);animation:lprUp .18s cubic-bezier(.2,.8,.3,1)}' +
        '@media(min-width:720px){.lpr-bd{align-items:center}.lpr-sheet{border-radius:20px;border-bottom:1px solid rgba(255,255,255,.1)}}' +
        '.lpr-sh-h{display:flex;align-items:center;gap:8px;min-height:44px;margin-bottom:8px}' +
        '.lpr-sh-t{flex:1;font-weight:900;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.lpr-x{font-size:20px;color:rgba(255,255,255,.7)}' +
        '.lpr-row{display:flex;gap:8px;align-items:center;margin:8px 0}.lpr-row>.lpr-btn{flex:1}' +
        '.lpr-col{display:flex;flex-direction:column;gap:8px}' +
        '.lpr-mut{color:rgba(255,255,255,.55);font-size:13px}' +
        '.lpr-msg{min-height:20px;font-size:14px;color:#FFE66D;text-align:center;margin:6px 0}.lpr-msg.err{color:#ff9d94}.lpr-msg:empty{min-height:0;margin:0}' +
        '@keyframes lprUp{from{transform:translateY(24px);opacity:.3}to{transform:none;opacity:1}}@keyframes lprFade{from{opacity:0}to{opacity:1}}' +
        /* 입력 */
        '.lpr-in{width:100%;min-height:48px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.35);color:#fff;padding:0 12px;font:700 17px "Noto Sans KR",system-ui,sans-serif;outline:none}' +
        '.lpr-in:focus{border-color:#00D9FF}' +
        '.lpr-cells{position:relative;display:flex;gap:6px;justify-content:center;margin:4px 0}' +
        '.lpr-cell{width:44px;height:54px;border-radius:10px;border:1.5px solid rgba(255,255,255,.22);background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;' +
        'font:900 24px "Orbitron",ui-monospace,monospace;color:#00D9FF}' +
        '.lpr-cell.cur{border-color:#00D9FF;box-shadow:0 0 0 2px rgba(0,217,255,.25)}.lpr-cell.dash{width:10px;border:0;background:none;color:rgba(255,255,255,.3)}' +
        '.lpr-cells.bad .lpr-cell{border-color:#ff7b72}' +
        '.lpr-cells input{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px;border:0;background:transparent;color:transparent;caret-color:transparent}' +
        '.lpr-prof{display:flex;gap:8px;align-items:center}' +
        '.lpr-prof .lpr-in{flex:1;min-width:0}' +
        '.lpr-avs{display:flex;gap:4px;overflow-x:auto;padding:4px 0;scrollbar-width:none}.lpr-avs::-webkit-scrollbar{display:none}' +
        '.lpr-av{flex:0 0 44px;height:44px;border-radius:50%;border:2px solid transparent;background:rgba(255,255,255,.06);font-size:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}' +
        '.lpr-av.sel{border-color:#FFE66D;background:rgba(255,230,109,.14)}' +
        /* 명단 */
        '.lpr-list{display:flex;flex-direction:column;gap:2px}' +
        '.lpr-m{display:flex;align-items:center;gap:8px;min-height:44px;padding:2px 8px;border-radius:12px;background:rgba(255,255,255,.035)}' +
        '.lpr-m.tap{cursor:pointer}.lpr-m.tap:hover{background:rgba(255,255,255,.08)}' +
        '.lpr-m.me{background:rgba(0,217,255,.08)}' +
        '.lpr-st{width:22px;text-align:center;font-size:15px;flex:0 0 22px}' +
        '.lpr-mav{font-size:24px;width:30px;text-align:center;flex:0 0 30px;position:relative}' +
        '.lpr-mn{flex:1;min-width:0;font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.lpr-mn small{font-weight:400;color:rgba(255,255,255,.5);font-size:12px;margin-left:4px}' +
        '.lpr-dot{width:12px;height:12px;flex:0 0 12px;border-radius:50%;background:#4CD964;box-shadow:0 0 6px rgba(76,217,100,.7)}' +
        '.lpr-dot.away{background:linear-gradient(90deg,#FFD23F 50%,transparent 50%);border:2px solid #FFD23F;box-shadow:none}' +
        '.lpr-dot.off{background:transparent;border:2px solid #8a8aa0;box-shadow:none}' +
        '.lpr-dot.bot{background:none;box-shadow:none;width:auto;font-size:13px}' +
        '.lpr-pk{font-size:20px;min-width:24px;text-align:center}' +
        '.lpr-ask{display:flex;align-items:center;gap:6px;min-height:44px;padding:2px 8px;border-radius:12px;background:rgba(255,230,109,.1);border:1px solid rgba(255,230,109,.35)}' +
        '.lpr-ask .lpr-mn{font-size:14px}.lpr-ask .lpr-btn{min-width:44px;padding:0 10px}' +
        /* 배틀넷 스타일 준비 배지 · 방장 관리 버튼 · 채팅 · 차단 목록 · 비상 복귀 바 */
        '.lpr-rtag{font-size:11px;font-weight:800;padding:3px 7px;border-radius:999px;white-space:nowrap;flex:0 0 auto;letter-spacing:.01em}' +
        '.lpr-rtag.ok{background:rgba(76,217,100,.18);border:1px solid rgba(76,217,100,.45);color:#6ef084}' +
        '.lpr-rtag.wait{background:rgba(255,210,63,.12);border:1px solid rgba(255,210,63,.3);color:#FFD23F}' +
        '.lpr-rtag.host{background:rgba(0,217,255,.14);border:1px solid rgba(0,217,255,.35);color:#7ae9ff}' +
        '.lpr-rtag.off{background:rgba(255,90,79,.14);border:1px solid rgba(255,90,79,.35);color:#ff9b94}' +
        '.lpr-act{min-width:30px;height:30px;padding:0 6px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:rgba(255,255,255,.8);font:700 14px system-ui,sans-serif;cursor:pointer;flex:0 0 auto}' +
        '.lpr-act:hover{background:rgba(255,255,255,.14)}' +
        '.lpr-chat{display:flex;flex-direction:column;gap:6px;border:1px solid rgba(0,217,255,.18);border-radius:14px;background:rgba(8,10,24,.72);padding:8px;margin-top:6px}' +
        '.lpr-chat-log{height:96px;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:4px;font-size:13px;line-height:1.35;padding-right:2px}' +
        '.lpr-chat-empty{color:rgba(255,255,255,.4);text-align:center;margin:auto 0;font-size:12px}' +
        '.lpr-chat-msg{display:flex;align-items:baseline;gap:5px;word-break:break-word;padding:3px 6px;border-radius:8px;background:rgba(255,255,255,.04)}' +
        '.lpr-chat-msg.me{background:rgba(0,217,255,.10)}' +
        '.lpr-chat-msg .cn{font-weight:800;color:#9eeeff;white-space:nowrap;flex:0 0 auto;font-size:12px}' +
        '.lpr-chat-msg.me .cn{color:#FFE66D}' +
        '.lpr-chat-msg .ct{color:#fff;flex:1;min-width:0}' +
        '.lpr-chat-form{display:flex;gap:6px;align-items:center}' +
        '.lpr-chat-in{flex:1;min-width:0;min-height:38px;padding:0 10px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;font:500 14px "Noto Sans KR",system-ui,sans-serif;outline:none}' +
        '.lpr-chat-in:focus{border-color:#00D9FF}' +
        '.lpr-chat-form .lpr-btn{min-height:38px;padding:0 12px;font-size:13px}' +
        '.lpr-banbox{display:flex;flex-direction:column;gap:4px;border:1px solid rgba(255,90,79,.28);border-radius:12px;background:rgba(80,14,14,.25);padding:8px}' +
        '.lpr-bant{font-size:12px;font-weight:800;color:#ff9b94;margin-bottom:2px}' +
        '.lpr-banrow{display:flex;align-items:center;gap:8px;font-size:13px}' +
        '.lpr-banrow span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.lpr-banrow .lpr-btn{min-height:32px;padding:0 10px;font-size:12px}' +
        '.lpr-hud .u{min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#ff3366;color:#fff;font-size:11px;font-weight:900;display:none;align-items:center;justify-content:center}' +
        '.lpr-hud .u.on{display:inline-flex}' +
        '.lpr-recbar{position:fixed;z-index:9060;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom,0px));max-width:calc(100% - 20px);width:max-content;' +
        'display:flex;align-items:center;gap:8px;padding:7px 8px 7px 14px;border-radius:16px;background:rgba(16,20,46,.96);border:1.5px solid rgba(0,217,255,.55);' +
        'box-shadow:0 12px 32px rgba(0,0,0,.55);color:#fff;font:700 13px "Noto Sans KR",system-ui,sans-serif}' +
        '.lpr-recbar .rc{font-family:"Orbitron",ui-monospace,monospace;color:#00D9FF;letter-spacing:.05em}' +
        '.lpr-recbar .lpr-btn{min-height:36px;padding:0 11px;font-size:13px}' +
        /* 풀 대기실 */
        '.lpr-lobby{position:fixed;inset:0;z-index:9200;background:radial-gradient(ellipse at 50% 0%,rgba(0,217,255,.1),transparent 60%),#0A0A1A;display:flex;justify-content:center}' +
        '@media(max-height:520px){.lpr-lb{overflow-y:auto}.lpr-body{flex:0 0 auto;min-height:76px}.lpr-chat-log{height:52px}.lpr-ft{position:sticky;bottom:0;background:rgba(10,10,26,.96);padding:6px 0 2px;z-index:3}}' +
        '.lpr-lb{width:100%;max-width:520px;height:100%;display:flex;flex-direction:column;padding:calc(8px + env(safe-area-inset-top,0px)) 12px calc(10px + env(safe-area-inset-bottom,0px))}' +
        '@media(min-width:720px) and (min-height:600px){.lpr-lobby{align-items:center}.lpr-lb{height:min(calc(100% - 48px),780px);border:1px solid rgba(0,217,255,.22);border-radius:22px;' +
        'background:linear-gradient(160deg,rgba(24,24,52,.96),rgba(12,12,30,.98));box-shadow:0 24px 60px rgba(0,0,0,.55);padding:12px 16px 14px}}' +
        '.lpr-hd{display:flex;align-items:center;gap:8px;min-height:44px}' +
        '.lpr-hd .lpr-gi{width:34px;height:34px}' +
        '.lpr-gn{flex:1;min-width:0;font-weight:900;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.lpr-code{font:900 17px "Orbitron",ui-monospace,monospace;letter-spacing:.06em;color:#00D9FF;background:none;border:0;min-height:44px;padding:0 4px;cursor:pointer}' +
        '.lpr-seal{font-size:16px;letter-spacing:1px;background:none;border:0;min-height:44px;min-width:44px;padding:0 2px;cursor:pointer}' +
        '.lpr-tools{display:flex;gap:8px;align-items:center;margin:4px 0 8px}.lpr-tools .sp{flex:1}' +
        '.lpr-flags{display:flex;gap:4px;font-size:14px;color:rgba(255,255,255,.7)}' +
        '.lpr-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:8px}' +
        '.lpr-spec{display:flex;align-items:center;gap:6px;min-height:44px;padding:0 8px;color:rgba(255,255,255,.65);font-size:14px;background:none;border:0;cursor:pointer;width:100%;text-align:left}' +
        '.lpr-ch{border-top:1px solid rgba(255,255,255,.08);padding-top:6px;display:flex;flex-direction:column;gap:4px}' +
        '.lpr-chr{display:flex;align-items:center;gap:6px;min-height:44px}' +
        '.lpr-chl{width:72px;flex:0 0 72px;font-size:13px;color:rgba(255,255,255,.6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        /* [+] 선택 칸 이름은 두 줄까지(긴 옵션 이름 '6이 세 번 나오면…' 이 한 글자만 보이던 문제) */
        '.lpr-chl{white-space:normal;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:keep-all;overflow-wrap:anywhere}' +
        '.lpr-chv{display:flex;gap:4px;flex-wrap:wrap;flex:1}' +
        '.lpr-chip{min-height:44px;min-width:44px;padding:0 10px;border-radius:999px;border:1.5px solid rgba(255,255,255,.18);background:rgba(255,255,255,.05);color:#fff;font:700 15px system-ui,sans-serif;cursor:pointer}' +
        '.lpr-chip.sel{border-color:#FFE66D;background:rgba(255,230,109,.16)}.lpr-chip.tk{opacity:.3}.lpr-chip[disabled]{cursor:default}' +
        '.lpr-ft{display:flex;flex-direction:column;gap:6px;padding-top:6px}' +
        '.lpr-reacts{display:flex;justify-content:space-between;gap:2px}.lpr-reacts .lpr-btn{flex:1;min-width:0;padding:0;font-size:22px;background:transparent;border-color:transparent}' +
        '.lpr-hint{font-size:13px;color:rgba(255,255,255,.55);text-align:center;min-height:16px}' +
        '.lpr-float{position:fixed;z-index:9950;pointer-events:none;font-size:30px;animation:lprFloat 1.4s ease-out forwards}' +
        '@keyframes lprFloat{0%{transform:translateY(0) scale(.6);opacity:0}15%{opacity:1;transform:translateY(-8px) scale(1.1)}100%{transform:translateY(-70px) scale(1);opacity:0}}' +
        /* HUD 알약 */
        '.lpr-hud{position:fixed;z-index:9050;top:calc(10px + env(safe-area-inset-top,0px));right:calc(10px + env(safe-area-inset-right,0px));height:32px;padding:0 10px;border-radius:16px;' +
        'display:flex;align-items:center;gap:6px;background:rgba(10,10,26,.72);border:1px solid rgba(0,217,255,.35);color:#fff;font:700 13px "Noto Sans KR",system-ui,sans-serif;cursor:pointer;' +
        'backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);touch-action:manipulation;transition:padding .15s,opacity .15s}' +
        '.lpr-hud::before{content:"";position:absolute;inset:-6px}' +
        '.lpr-hud.inl{position:relative;top:auto;right:auto;left:auto;bottom:auto;flex:0 0 auto}' +
        '.lpr-chip.h,.lpr-pk.h{display:inline-flex;align-items:center;justify-content:center;gap:4px}.lpr-chip.h{padding:2px 8px}' +
        '.lpr-hud .c{font-family:"Orbitron",ui-monospace,monospace;letter-spacing:.04em;color:#00D9FF}' +
        '.lpr-hud.mini{padding:0;width:32px;justify-content:center;opacity:.8}.lpr-hud.mini .c,.lpr-hud.mini .n{display:none}' +
        '.lpr-hud .lpr-dot{width:10px;height:10px;flex:0 0 10px}.lpr-hud .lpr-dot.warn{background:#FFD23F;box-shadow:0 0 6px #FFD23F}.lpr-hud .lpr-dot.bad{background:#ff5a4f;box-shadow:0 0 6px #ff5a4f}' +
        /* 방장 끊김 띠 · 토스트 · 떠남 카드 */
        '.lpr-band{position:fixed;z-index:9960;left:0;right:0;margin:0 auto;width:max-content;top:calc(48px + env(safe-area-inset-top,0px));max-width:calc(100% - 20px);display:flex;align-items:center;gap:8px;white-space:nowrap;' +
        'padding:6px 8px 6px 14px;border-radius:14px;font-weight:700;font-size:14px;background:rgba(60,48,0,.94);border:1px solid #FFD23F;color:#FFE66D}' +
        '.lpr-band.bad{background:rgba(70,10,10,.95);border-color:#ff6b61;color:#ffd4d0}.lpr-band .lpr-btn{min-height:44px;font-size:14px;padding:0 10px}' +
        '.lpr-toast{position:fixed;z-index:9990;left:0;right:0;margin:0 auto;width:max-content;bottom:calc(84px + env(safe-area-inset-bottom,0px));padding:10px 16px;border-radius:999px;background:rgba(10,10,26,.94);' +
        'border:1px solid rgba(255,230,109,.35);color:#fff;font-weight:700;font-size:14px;max-width:90vw;text-align:center;pointer-events:none;animation:lprFade .15s ease}' +
        '.lpr-card{position:fixed;inset:0;z-index:9800;display:flex;align-items:center;justify-content:center;background:rgba(3,3,12,.72);padding:16px}' +
        '.lpr-card>div{width:100%;max-width:360px;background:#141430;border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:20px 16px 14px;text-align:center}' +
        '.lpr-card .big{font-size:44px;line-height:1.1}.lpr-card .tt{font-weight:900;font-size:18px;margin:8px 0 12px}' +
        '.lpr-spin{display:inline-block;width:18px;height:18px;border:2px solid rgba(255,255,255,.25);border-top-color:#00D9FF;border-radius:50%;animation:lprSpin .8s linear infinite;vertical-align:-3px}' +
        '@keyframes lprSpin{to{transform:rotate(360deg)}}' +
        /* 띠형 대기실 */
        '.lpr-strip{display:flex;align-items:center;gap:6px;min-height:44px;padding:4px 6px 4px 10px;border-radius:14px;background:rgba(10,10,26,.78);border:1px solid rgba(0,217,255,.3);margin:0 0 8px;max-width:100%}' +
        '.lpr-strip.fixed{position:fixed;z-index:9045;top:calc(8px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);width:calc(100% - 120px);max-width:480px;margin:0;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}' +
        '.lpr-strip .c{font:900 14px "Orbitron",ui-monospace,monospace;color:#00D9FF;background:none;border:0;padding:0 2px;min-height:44px;cursor:pointer}' +
        '.lpr-strip .who{flex:1;min-width:0;display:flex;align-items:center;overflow:hidden;cursor:pointer;min-height:44px}' +
        '.lpr-strip .who span{font-size:20px;margin-right:-4px;position:relative}.lpr-strip .who span.off{opacity:.35}' +
        '.lpr-strip .who b{margin-left:10px;font-size:13px;color:rgba(255,255,255,.7);white-space:nowrap}' +
        '.lpr-strip .lpr-btn{min-height:44px;padding:0 10px;font-size:14px}' +
        /* 게임 그리드 */
        '.lpr-cats{display:flex;gap:6px;overflow-x:auto;padding:2px 0 6px;scrollbar-width:none}.lpr-cats::-webkit-scrollbar{display:none}' +
        '.lpr-cat{flex:0 0 auto;min-height:44px;padding:0 10px;border-radius:12px;border:1.5px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#fff;display:flex;align-items:center;gap:6px;font:700 13px system-ui,sans-serif;cursor:pointer}' +
        '.lpr-cat img{width:26px;height:26px;object-fit:contain}.lpr-cat.sel{border-color:#00D9FF;background:rgba(0,217,255,.14)}' +
        '.lpr-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}' +
        '.lpr-tile{min-height:92px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:6px 4px;cursor:pointer;font:700 13px "Noto Sans KR",system-ui,sans-serif}' +
        '.lpr-tile .lpr-gi{width:48px;height:48px;font-size:34px}.lpr-tile span.nm{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.lpr-tile.cur{border-color:#FFE66D}' +
        /* 공정 배지 */
        '.lpf-badge{display:inline-flex;align-items:center;gap:4px;min-height:32px;padding:0 12px;border-radius:999px;font:800 13px "Noto Sans KR",system-ui,sans-serif;cursor:pointer;' +
        'border:1px solid rgba(76,217,100,.55);background:rgba(76,217,100,.14);color:#c9ffd2;user-select:none;position:relative}' +
        '.lpf-badge::before{content:"";position:absolute;inset:-6px -2px}' +
        '.lpf-badge.lpf-seed{border-color:rgba(0,217,255,.5);background:rgba(0,217,255,.12);color:#c4f5ff}' +
        '.lpf-badge.lpf-solo{border-color:rgba(255,255,255,.22);background:rgba(255,255,255,.06);color:rgba(255,255,255,.8)}' +
        '.lpf-badge.lpf-mismatch{border-color:rgba(255,190,60,.6);background:rgba(255,190,60,.14);color:#ffe2a8}' +
        '.lpr-qr{display:flex;justify-content:center;margin:6px 0}.lpr-qr svg,.lpr-qr img{width:132px;height:132px;background:#fff;border-radius:10px;padding:6px}' +
        '.lpr-bingo-invite .lpr-qr svg{width:min(58vw,26vh,250px);height:auto;border-radius:4px}.lpr-bingo-invite .lpr-code-label{text-align:center;margin-bottom:-6px}' +
        '.lpr-bigcode{font:900 30px "Orbitron",ui-monospace,monospace;letter-spacing:.08em;color:#00D9FF;text-align:center;margin:2px 0}' +
        '.lpr-link{display:flex;gap:6px}.lpr-link .lpr-in{font-size:13px;font-weight:400;min-height:44px}' +
        '.lpr-pause{position:fixed;inset:0;z-index:9150;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(3,3,12,.66);font-weight:900;font-size:22px}' +
        '.lpr-m .lpr-code{min-height:0;line-height:1;align-self:center;padding:0 4px}' +
        '.lpr-hubt{font:900 22px "Noto Sans KR",system-ui,sans-serif;text-align:center;margin:6px 0 10px}' +
        '.lpr-rect{margin:14px 0 4px}' +
        '.lpr-sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
        '.lp-rooms-btn{width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.35);background:rgba(10,10,26,.55);color:#fff;font-size:18px;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;position:fixed;left:10px;top:200px;z-index:9040}' +
        '.lp-rooms-btn.in{border-color:#00D9FF;box-shadow:0 0 0 2px rgba(0,217,255,.3)}' +
        '.lp-rooms-btn::before{content:"";position:absolute;inset:-4px;border-radius:50%}' +
        /* [+] 일반 배틀넷 판(.lpr-board) — 세로 폰 = 위에서 아래로 쌓기, 가로·폭 720px 이상 = 2단. 특이도는 낮게(오프로드는 이 클래스를 쓰지 않는다) */
        '.lpr-board .lpr-lobby-head{display:flex;flex-wrap:wrap;align-items:center;gap:0 8px}.lpr-board .lpr-lobby-head .lpr-hd{flex:1 1 auto;min-width:0}.lpr-board .lpr-tools{margin:0}' +
        '.lpr-board .lpr-lobby-status{flex:0 0 100%;min-height:0;font-size:12px;color:rgba(255,255,255,.6)}.lpr-board .lpr-lobby-status:empty{display:none}' +
        '.lpr-board .lpr-lease{display:flex;align-items:center;gap:8px;font:600 12px/1.3 system-ui,sans-serif;color:#9eeeff;margin:0 0 4px}.lpr-board .lpr-lease.warn{color:#FFE66D}' +
        '.lpr-board .lpr-lease .lpr-btn{min-height:36px;padding:0 10px;font-size:12px}' +
        '.lpr-board .lpr-body,.lpr-board .lpr-settings,.lpr-board .lpr-chat{min-width:0;border:1px solid rgba(255,255,255,.09);border-radius:12px;background:rgba(255,255,255,.03);padding:6px 8px}' +
        '.lpr-board .lpr-body{flex:1 1 96px;display:block}.lpr-board .lpr-settings{flex:0 0 auto;max-height:36%;overflow-y:auto;overscroll-behavior:contain}' +
        '.lpr-board .lpr-settings[hidden]{display:none}@media(min-width:720px),(orientation:landscape) and (max-height:560px){.lpr-board.lpr-noset .lpr-lb{grid-template-areas:"head head" "roster chat" "roster chat" "foot foot"}.lpr-board.lpr-noset .lpr-chat{display:flex;flex-direction:column}.lpr-board.lpr-noset .lpr-chat-log{flex:1;height:auto!important}}.lpr-board .lpr-chat{margin-top:0;flex:0 0 auto}' +
        '.lpr-board .lpr-panel-title{margin:0 0 5px;font:750 12px/1.2 system-ui,sans-serif;color:rgba(255,255,255,.65)}' +
        '.lpr-board .lpr-ch{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px;border-top:0;padding-top:0}.lpr-board .lpr-ch>.lpr-chr{grid-column:1/-1}' +
        '.lpr-board .lpr-field{display:flex;flex-direction:column;gap:2px;min-width:0}.lpr-board .lpr-field span{font:650 12px/1.2 system-ui,sans-serif;color:rgba(255,255,255,.65)}' +
        '.lpr-board .lpr-field select{width:100%;min-width:0;height:44px;padding:0 6px;font:700 14px system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.22);border-radius:10px;color-scheme:dark}' +
        '.lpr-board .lpr-field select:disabled{opacity:1;-webkit-text-fill-color:#e4e8f0}' +
        '.lpr-board .lpr-ft{flex:none;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.7fr);grid-auto-flow:row dense;align-items:center;gap:4px 6px;padding-top:4px}' +
        '.lpr-board .lpr-ft>.lpr-btn{grid-column:2;grid-row:1}.lpr-board .lpr-ft>.lpr-emotes{grid-column:1;grid-row:1;position:relative;min-width:0}' +
        '.lpr-board .lpr-ft>.lpr-row{grid-column:1/-1;grid-row:2;margin:0}.lpr-board .lpr-ft>.lpr-hint{grid-column:1/-1;min-height:0}.lpr-board .lpr-ft>.lpr-hint:empty{display:none}' +
        '.lpr-board .lpr-emotes>summary{display:flex;justify-content:center;align-items:center;gap:5px;min-height:44px;font:700 14px system-ui,sans-serif;color:#fff;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);border-radius:12px;cursor:pointer;list-style:none}' +
        '.lpr-board .lpr-emotes>summary::-webkit-details-marker{display:none}.lpr-board .lpr-emotes>summary::after{content:"\\25B4";font-size:10px}.lpr-board .lpr-emotes[open]>summary::after{content:"\\25BE"}' +
        '.lpr-board .lpr-emotes[open] .lpr-reacts{position:absolute;bottom:calc(100% + 4px);left:0;z-index:4;display:grid;grid-template-columns:repeat(3,48px);gap:3px;padding:6px;border-radius:12px;background:#1c1c40;border:1px solid rgba(255,255,255,.18);box-shadow:0 8px 24px rgba(0,0,0,.5)}' +
        '@media(max-height:700px){.lpr-board .lpr-chat-log{height:56px!important}}' +
        '@media(min-width:720px),(orientation:landscape) and (max-height:560px){.lpr-board .lpr-lb{display:grid;width:100%;max-width:1100px;overflow:hidden;grid-template-columns:minmax(0,1fr) minmax(0,1fr);' +
        'grid-template-rows:auto minmax(0,1fr) auto auto;grid-template-areas:"head head" "roster settings" "chat settings" "foot foot";gap:6px 12px}' +
        '.lpr-board .lpr-lobby-head{grid-area:head}.lpr-board .lpr-body{grid-area:roster;min-height:0;overflow-y:auto}.lpr-board .lpr-settings{grid-area:settings;max-height:none;min-height:0}' +
        '.lpr-board .lpr-chat{grid-area:chat;min-height:0}.lpr-board .lpr-chat-log{height:clamp(40px,14dvh,110px)!important}.lpr-board .lpr-ft{grid-area:foot;position:static;background:none;padding:2px 0 0}}' +
        /* 같이 하기 시트 · 방 만들기(공개 범위) · 대기실 찾기 */
        '.lpr-seg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.lpr-seg .lpr-btn{white-space:normal;line-height:1.15;min-height:52px;padding:0 6px;font-size:13px;flex-direction:column;gap:2px}' +
        '.lpr-accslot{height:118px;display:flex;flex-direction:column;justify-content:center;gap:8px}.lpr-accslot .lpr-mut{text-align:center;font-size:14px}.lpr-create-sheet .lpr-msg{min-height:20px;margin:0}' +
        '.lpr-big{min-height:58px;font-size:16px}.lpr-dirq{display:flex;gap:6px}.lpr-dirq .lpr-in{flex:1;min-width:0}.lpr-dirq>.lpr-btn{flex:0 0 auto}' +
        '.lpr-dirlist{max-height:40vh;max-height:40dvh;overflow-y:auto;overscroll-behavior:contain}.lpr-dirlist .lpr-mn{font-size:15px}' +
        '@media(prefers-reduced-motion:reduce){.lpr-bd,.lpr-sheet,.lpr-float,.lpr-toast{animation:none!important}}' +
        '@media(max-width:340px){.lpr-cell{width:38px;height:48px;font-size:20px}.lpr-chl{width:56px;flex-basis:56px}.lpr-gn{font-size:15px}}';
    /* 새 설정 화면(scripts/setup_kit)을 쓰는 게임 — html.st-kit(lpSetup.js 가 붙인다)일 때만. 흰 카드 + 게임 펠트 색(--st-*). 다른 게임은 위 기본 모양 그대로다 */
    var KIT =
        /* 바탕 */
        'K .lpr-bd{background:rgba(var(--st-shade),.6)}' +
        'K .lpr-sheet{background:var(--st-card);color:var(--st-ink);border:0;border-radius:26px 26px 0 0;padding:14px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px rgba(var(--st-shade),.6);scrollbar-width:thin;scrollbar-color:var(--st-line) transparent}' +
        'K .lpr-card{background:rgba(var(--st-shade),.7)}' +
        'K .lpr-card>div{background:var(--st-card);color:var(--st-ink);border:0;border-radius:26px;box-shadow:0 8px 0 rgba(var(--st-shade),.3),0 24px 50px rgba(var(--st-shade),.5)}' +
        'K :is(.lpr-sh-t,.lpr-card .tt,.lpr-gn,.lpr-hubt){font-family:var(--st-f);font-weight:var(--st-fw,400);font-size:21px;letter-spacing:0}' +
        'K .lpr-x{color:var(--st-mut);border-color:transparent;background:none}' +
        /* 단추 */
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-btn{background:#fff;border:2px solid var(--st-line);border-radius:15px;color:var(--st-ink)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-btn:hover{background:var(--st-soft)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-btn:is(.ghost,.lpr-x){background:none;border-color:transparent;color:var(--st-mut)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-btn.pri{background:var(--st-tint);border-color:transparent;color:#fff;box-shadow:0 3px 0 rgba(var(--st-shade),.5)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-btn.on{background:color-mix(in srgb,var(--st-tint) 11%,#fff);border-color:var(--st-tint);color:var(--st-ink);box-shadow:inset 0 0 0 1.5px var(--st-tint)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-btn.ok{background:#e4f6e4;border-color:#55ad5b;color:#1c6325}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-btn.danger{background:#fff;border-color:#f0b4ab;color:#c0301f}' +
        'K :is(.lpr-sheet,.lpr-card,.lpr-lobby) .lpr-btn.go{background:linear-gradient(#ffe07a,#ffc928);border:0;border-radius:18px;color:#3a2600;font-family:var(--st-f);font-weight:var(--st-fw,400);font-size:20px;min-height:52px;box-shadow:0 5px 0 var(--st-pri-d)}' +
        'K :is(.lpr-sheet,.lpr-card,.lpr-lobby) .lpr-btn.go:active{transform:translateY(3px);box-shadow:0 2px 0 var(--st-pri-d)}' +
        'K :is(.lpr-sheet,.lpr-card,.lpr-lobby) .lpr-btn.go[disabled]{opacity:1;background:rgba(255,255,255,.28);color:rgba(255,255,255,.85);box-shadow:none}' +
        'K .lpr-sheet .lpr-btn.go[disabled]{background:var(--st-soft);color:var(--st-mut)}' +
        'K .lpr-btn:focus-visible{outline:3px solid #ffb300;outline-offset:2px}' +
        /* 글·입력 */
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) :is(.lpr-mut,.lpr-mn small,.lpr-chl,.lpr-spec,.lpr-chat-empty,.lpr-hint,.lpr-panel-title,.lpr-field span){color:var(--st-mut)}' +
        'K .lpr-sheet .lpr-msg{color:var(--st-tint);font-weight:700}' +
        'K .lpr-sheet .lpr-msg.err{color:#c0301f}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) :is(.lpr-in,.lpr-chat-in){background:#fff;border:2.5px solid var(--st-line);color:var(--st-ink);border-radius:15px;color-scheme:light}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) :is(.lpr-in,.lpr-chat-in):focus{border-color:var(--st-tint);box-shadow:0 0 0 4px color-mix(in srgb,var(--st-tint) 16%,transparent)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) :is(.lpr-in,.lpr-chat-in)::placeholder{color:#8b9a9b}' +
        'K .lpr-sheet .lpr-cell{background:#fff;border:2.5px solid var(--st-line);color:var(--st-ink);font-family:"Noto Sans KR","Noto Sans JP","Hiragino Sans","PingFang SC",system-ui,sans-serif}' +
        'K .lpr-sheet .lpr-cell.cur{border-color:var(--st-tint);box-shadow:0 0 0 4px color-mix(in srgb,var(--st-tint) 16%,transparent)}' +
        'K .lpr-sheet .lpr-cell.dash{background:none;border:0;color:var(--st-mut)}' +
        'K .lpr-sheet .lpr-cells.bad .lpr-cell{border-color:#e0523f}' +
        'K .lpr-sheet .lpr-av{background:var(--st-soft)}' +
        'K .lpr-sheet .lpr-av.sel{border-color:var(--st-tint);background:#fff}' +
        'K :is(.lpr-code,.lpr-bigcode,.lpr-hud .c,.lpr-strip .c,.lpr-recbar .rc){font-family:"Noto Sans KR","Noto Sans JP","Hiragino Sans","PingFang SC",system-ui,sans-serif;font-weight:900;letter-spacing:.05em}' +
        'K .lpr-sheet :is(.lpr-code,.lpr-bigcode){color:var(--st-tint)}' +
        'K .lpr-qr :is(svg,img){border:2px solid var(--st-line);border-radius:16px}' +
        'K .lpr-spin{border-color:var(--st-line);border-top-color:var(--st-tint)}' +
        /* 명단 */
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-m{background:var(--st-soft);border-radius:14px}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-m.tap:hover{background:#efe5d0}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-m.me{background:color-mix(in srgb,var(--st-tint) 12%,#fff)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-act{background:#fff;border-color:var(--st-line);color:var(--st-ink)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-rtag.ok{background:#e4f6e4;border-color:#8ccb8f;color:#1c6325}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-rtag.wait{background:#fff3cf;border-color:#e8c766;color:#7a5600}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-rtag.host{background:var(--st-tint);border-color:transparent;color:#fff}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-rtag.off{background:#fde6e2;border-color:#f0b4ab;color:#b02a1b}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-ask{background:#fff3cf;border-color:#e8c766}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-banbox{background:#fdeeeb;border-color:#f0b4ab}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-bant{color:#b02a1b}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-dot{box-shadow:none}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-ch{border-color:var(--st-line)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) :is(.lpr-chip,.lpr-cat,.lpr-tile){background:#fff;border-color:var(--st-line);color:var(--st-ink)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) :is(.lpr-chip.sel,.lpr-cat.sel,.lpr-tile.cur){background:color-mix(in srgb,var(--st-tint) 11%,#fff);border-color:var(--st-tint)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-field select{background:#fff;border:2px solid var(--st-line);border-radius:13px;color:var(--st-ink);color-scheme:light}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-field select:disabled{-webkit-text-fill-color:var(--st-ink);background:var(--st-soft)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-chat-msg{background:var(--st-soft)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-chat-msg.me{background:color-mix(in srgb,var(--st-tint) 12%,#fff)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) .lpr-chat-msg .ct{color:var(--st-ink)}' +
        'K :is(.lpr-sheet,.lpr-card>div,.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat) :is(.lpr-chat-msg .cn,.lpr-chat-msg.me .cn){color:var(--st-tint)}' +
        'K .lpr-sheet .lpr-chat{background:none;border:2px solid var(--st-line)}' +
        /* 대기실 */
        'K .lpr-lobby{background:radial-gradient(120% 62% at 50% 4%,rgba(255,246,214,.34),rgba(255,246,214,0) 62%),linear-gradient(rgba(var(--st-shade),.12) 30%,rgba(var(--st-shade),.58)),url("/assets/setup/felt.webp?v=1") 0 0/240px,var(--st-bg,#1f8f84)}' +
        'K .lpr-lb{background:none;border:0;box-shadow:none;gap:8px}' +
        'K :is(.lpr-lobby .lpr-body,.lpr-lobby .lpr-settings,.lpr-lobby .lpr-chat){background:var(--st-card);color:var(--st-ink);border:0;border-radius:20px;padding:10px;box-shadow:0 4px 0 rgba(var(--st-shade),.22)}' +
        'K .lpr-lobby .lpr-settings[hidden]{display:none}' +
        'K .lpr-lobby .lpr-gn{color:#fff;text-shadow:0 2px 0 rgba(var(--st-shade),.5)}' +
        'K .lpr-lobby .lpr-code{color:#ffe9a6;font-size:19px}' +
        'K .lpr-lobby .lpr-panel-title{font:700 13.5px/1.2 "Noto Sans KR",system-ui,sans-serif;margin:0 0 7px}' +
        'K .lpr-lobby .lpr-chat-form .lpr-btn{background:var(--st-tint);border-color:transparent;color:#fff}' +
        'K .lpr-lobby-head .lpr-btn{background:rgba(var(--st-shade),.5);border:2px solid rgba(255,255,255,.55);border-radius:15px;color:#fff}' +
        'K .lpr-lobby-head .lpr-btn.pri{background:#fff;border-color:#fff;color:var(--st-ink);box-shadow:0 3px 0 rgba(var(--st-shade),.45)}' +
        'K :is(.lpr-lobby-status,.lpr-lease){color:#fff;opacity:.92}' +
        'K .lpr-lobby .lpr-lobby-status:not(:empty){margin:5px 0 0}' +
        'K .lpr-lobby .lpr-lease{margin:0}' +
        'K .lpr-lobby .lpr-lease.warn{color:#ffe08a}' +
        'K .lpr-ft{background:none}' +
        'K .lpr-ft>.lpr-btn.ok{background:#e4f6e4;border:2px solid #55ad5b;border-radius:18px;color:#1c6325;font-size:17px;min-height:52px}' +
        'K .lpr-ft .lpr-hint{color:#fff!important;font-weight:600;text-shadow:0 1px 4px rgba(var(--st-shade),.8)}' +
        'K .lpr-ft>.lpr-btn:not(.go):not(.ok){background:#fff;border-color:#fff;color:var(--st-ink)}' +
        'K .lpr-emotes>summary{background:rgba(var(--st-shade),.5);border:2px solid rgba(255,255,255,.55);border-radius:16px;min-height:52px;white-space:nowrap;overflow:hidden;padding:0 6px}' +
        'K .lpr-emotes[open] .lpr-reacts{background:var(--st-card);border:0;border-radius:18px;box-shadow:0 10px 30px rgba(var(--st-shade),.6)}' +
        /* 게임 위에 뜨는 것 */
        'K .lpr-hud{background:rgba(var(--st-shade),.72);border-color:rgba(255,255,255,.4)}' +
        'K :is(.lpr-hud .c,.lpr-recbar .rc){color:#ffe08a}' +
        'K .lpr-recbar{background:rgba(var(--st-shade),.95);border-color:rgba(255,255,255,.4)}' +
        'K .lpr-recbar .lpr-btn.go{background:linear-gradient(#ffe07a,#ffc928);color:#3a2600}' +
        'K .lpr-strip .lpr-btn.on{background:rgba(255,224,138,.28);border-color:#ffe08a;color:#fff}' +
        'K .lp-rooms-btn.in{border-color:#ffe08a;box-shadow:0 0 0 2px rgba(255,224,138,.35)}' +
        '@media(min-width:720px){K .lpr-sheet{border-radius:26px}}' +
        '@media(max-width:899px){K:has(.lpr-lobby) #lpMessengerLauncher{display:block!important;top:calc(51px + env(safe-area-inset-top,0px))!important;right:12px!important;bottom:auto!important}}' +
        '@media(max-width:899px) and (orientation:landscape),(min-width:720px) and (max-width:899px){K .lpr-lobby .lpr-lobby-head{padding-right:56px}K:has(.lpr-lobby) #lpMessengerLauncher{top:calc(8px + env(safe-area-inset-top,0px))!important}}' +
        '@media(max-height:780px) and (max-width:719px){K .lpr-lobby .lpr-chat-log{height:44px!important}K .lpr-lobby .lpr-body{min-height:138px}K .lpr-lobby .lpr-field select{height:40px}}' +
        '@media(max-height:640px) and (max-width:719px){K .lpr-lobby .lpr-chat-log{height:30px!important}K .lpr-lobby .lpr-body{min-height:104px}K .lpr-lobby .lpr-chat{padding:8px}K .lpr-lb{gap:6px}}@media(max-width:359px){K .lpr-emotes>summary{font-size:12px;gap:3px}}' +
        'K:has(.lpr-bd) #lpMessengerLauncher{display:none!important}' +
        'K .lpr-create-sheet .lpr-gorow{margin:0}K .lpr-create-sheet .lpr-gorow+.lpr-msg+.lpr-row{margin:-8px 0 -6px}@media(max-height:640px){K .lpr-create-sheet{padding-bottom:0}K .lpr-create-sheet .lpr-gorow{position:sticky;bottom:0;z-index:2;background:var(--st-card);padding:4px 0 12px;margin:0}}' +
        '@media(max-height:520px) and (min-width:560px){K .lpr-create-sheet .lpr-seg{grid-template-columns:repeat(4,minmax(0,1fr))}K .lpr-create-sheet{max-width:640px}}' +
        '@media(max-width:480px){K.st-play .lpr-hud.inl .c{display:none}}' +
        '';
    function KITON() { return D.documentElement.classList.contains('st-kit'); }
    function injectCss() {
        if (D.getElementById('lpr-css')) return;
        var s = E('style'); s.id = 'lpr-css'; s.textContent = CSS + KIT.replace(/K(?=[ .:])/g, 'html.st-kit'); (D.head || D.documentElement).appendChild(s);
    }

    /* ── 이벤트 버스 ─────────────────────────────────────────── */
    var LS = {};
    function on(ev, cb) { (LS[ev] || (LS[ev] = [])).push(cb); return function () { var a = LS[ev] || [], i = a.indexOf(cb); if (i >= 0) a.splice(i, 1); }; }
    function emit(ev, x) { (LS[ev] || []).slice().forEach(function (cb) { try { cb(x); } catch (e) { if (G.console) console.error(e); } }); }

    /* ── 상태 ────────────────────────────────────────────────── */
    var CFG = {};
    var cur = null;               /* 붙은 방 */
    var offs = [];                /* 방 리스너 해제 */
    var H = { lobby: null, hud: null, strip: null, band: null, netBand: null, recBar: null, pause: null, card: null };
    var unreadChat = 0, chatOpen = false, wasNetOff = false;
    var bindAt = 0, lastNames = {}, lastTurnN = -1, blockSince = 0;

    /* ── 공용 층: 시트·확인창·토스트·aria-live ─────────────────────── */
    var live = null;
    function say(msg) {
        if (!live) { live = E('div', 'lpr-sr'); live.setAttribute('aria-live', 'polite'); live.setAttribute('role', 'status'); D.body.appendChild(live); }
        live.textContent = ''; setTimeout(function () { live.textContent = String(msg || ''); }, 30);
    }
    var toastT = 0, toastEl = null;
    function toast(msg, ms) {
        if (toastEl) toastEl.remove();
        toastEl = E('div', 'lpr-root lpr-toast', msg); toastEl.setAttribute('role', 'status');
        D.body.appendChild(toastEl); clearTimeout(toastT);
        var el = toastEl; toastT = setTimeout(function () { el.remove(); if (toastEl === el) toastEl = null; }, ms || 1800);
    }
    var sheets = [];
    function sheet(o) {
        o = o || {};
        var bd = shield(E('div', 'lpr-root lpr-bd')), sh = E('div', 'lpr-sheet');
        sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true');
        if (o.cls) sh.className += ' ' + o.cls;
        var hd = E('div', 'lpr-sh-h');
        if (o.icon) hd.appendChild(o.icon);
        var tt = E('div', 'lpr-sh-t', o.title || ''); hd.appendChild(tt);
        if (o.title) sh.setAttribute('aria-label', o.title);
        var x = B('ghost lpr-x', '✕', function () { close(); }, t('cancel'));
        hd.appendChild(x); sh.appendChild(hd);
        if (typeof o.body === 'string') sh.appendChild(E('div', null, o.body)); else if (o.body) sh.appendChild(o.body);
        bd.appendChild(sh);
        bd.addEventListener('click', function (e) { if (e.target === bd && o.dismiss !== false) close(); });
        var closed = false, rec = { el: sh, bd: bd, close: close, title: tt };
        function close() { if (closed) return; closed = true; bd.remove(); var i = sheets.indexOf(rec); if (i >= 0) sheets.splice(i, 1); D.removeEventListener('keydown', esc, true); try { o.onClose && o.onClose(); } catch (_) {} }
        function esc(e) {
            if (e.key !== 'Escape' || sheets[sheets.length - 1] !== rec) return;
            /* A report dialog opened from this sheet owns the key: its own cancel closes only itself. */
            if (D.querySelector('dialog.lpmod-dlg[open]')) return;
            e.stopPropagation(); close();
        }
        D.addEventListener('keydown', esc, true);
        D.body.appendChild(bd); sheets.push(rec);
        setTimeout(function () { var f = sh.querySelector('[data-focus]') || x; try { f.focus({ preventScroll: true }); } catch (_) {} }, 30);
        return rec;
    }
    function closeSheets() { sheets.slice().forEach(function (s) { s.close(); }); }
    function confirmBox(msg, o) {
        o = o || {};
        return new Promise(function (res) {
            var done = false, body = E('div', 'lpr-col');
            var row = E('div', 'lpr-row');
            var no = B('', o.cancel || t('cancel'), function () { fin(false); });
            var yes = B(o.danger ? 'danger' : 'pri', o.ok || t('ok'), function () { fin(true); });
            yes.setAttribute('data-focus', '');
            row.appendChild(no); row.appendChild(yes); body.appendChild(row);
            var s = sheet({ title: msg, body: body, onClose: function () { fin(false); } });
            function fin(v) { if (done) return; done = true; s.close(); res(v); }
        });
    }
    function card(icon, title, btns) {
        if (H.card) H.card.remove();
        var c = shield(E('div', 'lpr-root lpr-card')), in_ = E('div');
        c.setAttribute('role', 'alertdialog'); c.setAttribute('aria-label', title);
        in_.appendChild(E('div', 'big', icon)); in_.appendChild(E('div', 'tt', title));
        var row = E('div', 'lpr-row'); (btns || []).forEach(function (b) { row.appendChild(b); }); in_.appendChild(row);
        c.appendChild(in_); D.body.appendChild(c); H.card = c;
        return { el: c, close: function () { c.remove(); if (H.card === c) H.card = null; } };
    }
    function goHome() { location.href = '/'; }

    /* ── 프로필 편집(닉 1칸 + 🎲 + 아바타 줄) ─────────────────────── */
    function genNick() {
        var L = NICK[lang()] || NICK.en, n = '';
        for (var i = 0; i < 12; i++) {
            var a = L[0][Math.floor(Math.random() * L[0].length)], b = L[1][Math.floor(Math.random() * L[1].length)];
            n = (lang() === 'es' || lang() === 'pt') ? b + ' ' + a : (/^(ko|zh|ja)$/.test(lang()) ? a + (lang() === 'ko' ? ' ' : '') + b : a + b);
            if (Array.from(n).length <= 12) break;
        }
        return n;
    }
    function profEditor() {
        var P = G.LpRooms ? G.LpRooms.profile.get() : { nick: '', av: 0 };
        if (!P.nick && !P.av) P.av = Math.floor(Math.random() * AV.length);   /* 처음 온 사람 — 다 같은 얼굴이 되지 않게 */
        var w = E('div', 'lpr-col'), row = E('div', 'lpr-prof');
        var avb = B('', avOf(P.av), null, 'avatar'); avb.style.fontSize = '24px'; avb.style.padding = '0'; avb.style.width = '48px';
        var inp = E('input', 'lpr-in'); inp.type = 'text'; inp.maxLength = 24; inp.value = P.nick || ''; inp.placeholder = t('nick');
        inp.setAttribute('aria-label', t('nick')); inp.autocomplete = 'nickname'; inp.enterKeyHint = 'go';
        if (!P.nick && typeof G.ensureProfile === 'function' && typeof G.getSession === 'function') {
            var edited = false;
            inp.addEventListener('input', function () { edited = true; });
            (async function () {
                var state = await G.ensureProfile({ force: true });
                if (!state.signedIn || state.needsSetup || !state.profile || !state.profile.nickname) return;
                var session = await G.getSession();
                if (!session || session.user.id !== state.profile.id || edited || inp.value || !inp.isConnected || G.LpRooms.profile.get().nick) return;
                inp.value = G.LpRooms.util.cleanNick(state.profile.nickname);
                inp.dispatchEvent(new Event('input'));
            })().catch(function () { /* Guest names work while the account service is offline. */ });
        }
        var dice = B('', '🎲', function () { inp.value = genNick(); inp.dispatchEvent(new Event('input')); }, 'random nickname');
        row.appendChild(avb); row.appendChild(inp); row.appendChild(dice); w.appendChild(row);
        var avs = E('div', 'lpr-avs'); avs.setAttribute('role', 'radiogroup'); avs.setAttribute('aria-label', 'avatar');
        var cur_ = P.av | 0;
        AV.forEach(function (a, i) {
            var c = E('button', 'lpr-av' + (i === cur_ ? ' sel' : ''), a); c.type = 'button'; c.setAttribute('role', 'radio'); c.setAttribute('aria-checked', i === cur_ ? 'true' : 'false');
            c.addEventListener('click', function (e) { e.preventDefault(); cur_ = i; avb.textContent = a; [].forEach.call(avs.children, function (x, j) { x.classList.toggle('sel', j === i); x.setAttribute('aria-checked', j === i ? 'true' : 'false'); }); });
            avs.appendChild(c);
        });
        avs.style.display = 'none';
        avb.addEventListener('click', function (e) { e.preventDefault(); avs.style.display = avs.style.display === 'none' ? 'flex' : 'none'; });
        w.appendChild(avs);
        if (!P.nick) avs.style.display = 'flex';
        return {
            el: w, input: inp,
            value: function () { return { nick: (G.LpRooms ? G.LpRooms.util.cleanNick(inp.value) : inp.value.trim()), av: cur_ }; },
            save: function () { var v = this.value(); if (!v.nick) v.nick = genNick(); if (G.LpRooms) G.LpRooms.profile.set(v); inp.value = v.nick; return v; }
        };
    }

    /* ── 코드 입력(6칸) — 한 입력칸 + 칸 모양. 링크 붙여넣기 허용 ──────── */
    function codeInput(o) {
        o = o || {};
        var n = o.len || 6, wrap = E('div', 'lpr-cells'), cells = [];
        for (var i = 0; i < n; i++) {
            if (n === 6 && i === 3) wrap.appendChild(E('div', 'lpr-cell dash', '-'));
            var c = E('div', 'lpr-cell'); c.setAttribute('aria-hidden', 'true'); cells.push(c); wrap.appendChild(c);
        }
        var inp = E('input'); inp.type = 'text'; inp.setAttribute('aria-label', o.label || t('code'));
        inp.autocomplete = 'off'; inp.autocapitalize = 'characters'; inp.setAttribute('autocorrect', 'off'); inp.spellcheck = false; inp.enterKeyHint = 'go';
        if (o.numeric) { inp.inputMode = 'numeric'; inp.pattern = '[0-9]*'; }
        inp.setAttribute('data-focus', '');
        wrap.appendChild(inp);
        var val = '', inv = null, rawIn = '', composing = false, notified = '';
        function clean(s) { return s.normalize('NFKC').replace(o.numeric ? /[^0-9]/g : /[^0-9a-z]/gi, '').slice(0, n); }
        function paint() {
            var pos = Math.min(clean(inp.value.slice(0, inp.selectionStart)).length, n - 1);
            cells.forEach(function (c, i) { c.textContent = val[i] || ''; c.classList.toggle('cur', i === pos && D.activeElement === inp); });
        }
        function update(draft) {
            var raw = inp.value, parsed = null, next = clean(raw);
            wrap.classList.remove('bad');
            if (!draft && !o.numeric && /[\/#?]/.test(raw)) {
                try { parsed = G.LpRooms.parseInvite(raw); } catch (_) {}
                next = parsed ? clean(parsed.code) : '';
            }
            if (parsed) { inv = parsed; rawIn = raw; }
            else if (raw !== val || draft) { inv = null; rawIn = ''; }
            // Reassigning .value during an IME edit detaches its replacement range.
            // Keep normal keystrokes native, including their case and caret.
            if (!draft && raw !== next) {
                var caret = parsed ? next.length : clean(raw.slice(0, inp.selectionStart)).length;
                inp.value = next; inp.setSelectionRange(caret, caret);
            }
            val = next.toUpperCase();
            paint();
            var full = !draft && (!!inv || val.length === n);
            if (o.onChange) o.onChange(full);
            var key = full ? (rawIn || val) : '', changed = key !== notified;
            notified = key;
            if (key && changed && o.onFull) o.onFull(val, inv, rawIn || val);
        }
        inp.addEventListener('compositionstart', function () { composing = true; update(true); });
        inp.addEventListener('compositionend', function () { composing = false; update(false); });
        inp.addEventListener('input', function (e) { update(composing || e.isComposing); });
        inp.addEventListener('paste', function (e) {
            if (composing || inp.readOnly || !e.clipboardData) return;
            var text = e.clipboardData.getData('text').trim(), compact = text.normalize('NFKC').replace(/[\s-]/g, '');
            var wholeCode = compact.length === n && (o.numeric ? /^\d+$/ : /^[a-z0-9]+$/i).test(compact);
            if (wholeCode || (!o.numeric && /[\/#?]/.test(text))) {
                e.preventDefault(); inp.value = text; update(false);
            }
        });
        inp.addEventListener('click', function (e) {
            if (composing || inp.readOnly || !e.detail) return;
            // The transparent input spans the row. Map a tap to the painted character.
            var nearest = Infinity, i = -1;
            cells.forEach(function (c, n) {
                var r = c.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
                var distance = dx * dx + dy * dy;
                if (distance < nearest) { nearest = distance; i = n; }
            });
            var pos = i < 0 ? val.length : Math.min(i, val.length);
            inp.setSelectionRange(pos, Math.min(pos + 1, val.length)); paint();
        });
        inp.addEventListener('select', paint); inp.addEventListener('keyup', paint);
        inp.addEventListener('focus', paint); inp.addEventListener('blur', paint);
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !composing && !e.isComposing && e.keyCode !== 229 && o.onEnter) { e.preventDefault(); o.onEnter(val); } });
        paint();
        return { el: wrap, input: inp, raw: function () { return inv ? rawIn : val; }, set: function (s) { inp.value = clean(s); val = inp.value.toUpperCase(); paint(); if (o.onChange) o.onChange(val.length === n); }, bad: function () { wrap.classList.add('bad'); } };
    }

    /* ── 참가 / 생성 흐름 ─────────────────────────────────────────── */
    var REASON = { not_found: 'notFound', host_conflict: 'conflict', bad_fp: 'badFp', full: 'full', locked: 'locked', banned: 'banned', rate: 'rate',
        denied: 'denied', closed: 'closed', version: 'version', unsupported: 'unsupported', network: 'network', inapp: 'inapp', bad_proof: 'pinBad', error: 'network', collision: 'network', bad_game: 'notFound' };
    function invFor(code) { var v = jparse(ssGet('lpr_inv'), null); return v && v.code === code && v.fp ? { fp: v.fp, tok: v.tok } : null; }
    function saveInv(p) { if (p && p.code && p.inv && p.inv.fp) ssSet('lpr_inv', JSON.stringify({ code: p.code, fp: p.inv.fp, tok: p.inv.tok || null })); }
    function stripHash(u) { return String(u || '').replace(/#.*$/, ''); }

    /* 여기(이 페이지)에서 참가. ui = {msg(txt,err), busy(bool), pin()} 시트 연결점(없으면 카드) */
    function offText(ko,en,ja,zh){return ({ko:ko,ja:ja,zh:zh})[lang()]||en;}
    // A suspended phone has no running JS to answer a new admission. Keep the
    // signed invite intact and retry only while this join screen is visible.
    function waitForHost(code,o,ui,inv){
        var start=o.waitStart||Date.now(),step=o.waitStep||0;
        if(Date.now()-start>=300000)return false;
        var gate=ui.waitGate=(ui.waitGate||0)+1;
        var msg=t('waitHostMsg');
        ui.busy(true);ui.msg(msg);
        if(ui.action)ui.action(t('cancel'),function(){ui.waitGate++;if(cur)return;
            var u=new URL(location.href);u.searchParams.delete('r');u.searchParams.delete('room');u.hash='';location.replace(u.href);});
        return new Promise(function(resolve){
        function retry(){
            if(gate!==ui.waitGate||cur||(ui.isOpen&&!ui.isOpen())){resolve(null);return;}
            if(Date.now()-start>=300000){
                ui.busy(false);ui.msg(t('notFound'),true);
                if(ui.action)ui.action(t('retry'),function(){joinHere(code,Object.assign({},o,{inv:inv,waitStart:0,waitStep:0,retried:false}),ui);});
                resolve(null);return;
            }
            if(D.hidden||navigator.onLine===false){setTimeout(retry,12000);return;}
            resolve(joinHere(code,Object.assign({},o,{inv:inv,retried:true,waitStart:start,waitStep:step+1}),ui));
        }
        var spread=hostPage()==='bingo'?Math.floor(Math.random()*2500):0;
        setTimeout(retry,[5000,10000,18000,25000][Math.min(step,3)]+spread);
        });
    }
    var waitForOffroad = waitForHost;     /* 별칭(하위 호환) */
    function joinHere(code, o, ui) {
        o = o || {};
        var blockedWhy = mpBlocked();
        if (blockedWhy) { toast(blockedWhy, 4200); return Promise.resolve(null); }
        ui = ui || statusCard();ui.waitGate=(ui.waitGate||0)+1;
        ui.busy(true); ui.msg(t('joining'));
        var inv = o.inv || invFor(code);
        return G.LpRooms.join({ code: code, inv: inv, pin: o.pin, want: o.want, steal: o.steal,
            onStatus: function (s) { if (s.st === 'pending') ui.msg('✋ ' + t('pending')); else if (s.st === 'probing') ui.msg(t('finding')); else if (s.st === 'joining') ui.msg(t('joining')); }
        }).then(function (room) {
            var pg = pageGid();
            if (pg && room.gameId !== pg && pg !== 'lobby' && G.LpGames && G.LpGames.url(room.gameId, room.code)) {
                ui.done && ui.done();
                toast(t('moving')); setTimeout(function () { location.assign(G.LpGames.url(room.gameId, room.code)); }, 250);
                return room;
            }
            if (pg === 'lobby' && room.gameId !== 'lobby' && G.LpGames && G.LpGames.url(room.gameId, room.code)) {
                ui.done && ui.done();
                location.assign(G.LpGames.url(room.gameId, room.code)); return room;
            }
            bind(room);
            ui.done && ui.done();
            return room;
        }, function (e) {
            var r = e && e.reason || 'error';
            /* Joining immediately after switching browsers can miss the host's
               first reply. Retry once with this same invite and player identity. */
            if ((inv || o.manualCode) && !o.retried && (r === 'network' || r === 'not_found')) {
                return new Promise(function (resolve) { setTimeout(resolve, 650); }).then(function () {
                    if (ui.isOpen && !ui.isOpen()) return null;
                    return joinHere(code, Object.assign({}, o, { inv: inv, retried: true }), ui);
                });
            }
            if(hostPage()&&((inv&&inv.fp)||o.waitStart)&&(r==='network'||r==='not_found')){var waiting=waitForHost(code,o,ui,inv);if(waiting)return waiting;}
            ui.busy(false);
            if (r === 'wrong_game' && e.url) { ui.msg(t('moving')); location.replace(stripHash(e.url)+(inv&&inv.fp?'#k='+inv.fp+(inv.tok?'.'+inv.tok:''):'')); return null; }
            if(o.manualCode&&!o.waitStart&&(r==='not_found'||r==='network')){
                ui.msg(t(REASON[r]||'network'),true);
                if(ui.action)ui.action(t('waitHostBtn'),function(){waitForHost(code,o,ui,inv);});
                return null;
            }
            if (r === 'pin_required' || r === 'bad_proof') {
                return ui.pin ? ui.pin(r === 'bad_proof').then(function (pin) { return pin ? joinHere(code, Object.assign({}, o, { pin: pin }), ui) : null; }) : (ui.msg(t('pinNeed'), true), null);
            }
            if (r === 'other_tab') {
                ui.msg(t('otherTab'), true);
                ui.action && ui.action(t('here'), function () { joinHere(code, Object.assign({}, o, { steal: true }), ui); });
                return null;
            }
            if (r === 'inapp') {
                ui.msg(t('inapp'));
                ui.action && ui.action(t('here'), function () { try { if (G.LpInApp && G.LpInApp.dismiss) G.LpInApp.dismiss(); } catch (_) {} joinHere(code, o, ui); });
                var retry = function () { if (D.visibilityState === 'visible') { D.removeEventListener('visibilitychange', retry); setTimeout(function () { joinHere(code, o, ui); }, 400); } };
                D.addEventListener('visibilitychange', retry);
                setTimeout(function () { D.removeEventListener('visibilitychange', retry); if (!cur) joinHere(code, o, ui); }, 9000);
                return null;
            }
            ui.msg(t(REASON[r] || 'network'), true);
            ui.action && ui.action(t('retry'), function () { joinHere(code, o, ui); });
            return null;
        });
    }
    /* 시트 없이 참가할 때(저장된 닉 + 링크) — 작은 가운데 카드 */
    function statusCard() {
        var c = null, msgEl = null, act = null, actionBtn = null;
        function ensure() {
            if (c) return;
            c = card('👥', '', [B('', t('home'), goHome)]);
            msgEl = c.el.querySelector('.tt');
            act = c.el.querySelector('.lpr-row');
        }
        return {
            msg: function (s, err) { ensure(); msgEl.textContent = s; msgEl.style.color = err ? '#ff9d94' : ''; },
            busy: function () {},
            isOpen: function () { return !!(c && c.el.isConnected); },
            done: function () { if (c) c.close(); },
            action: function (label, fn) { ensure(); if(actionBtn)actionBtn.remove(); actionBtn=B('pri', label, fn); act.appendChild(actionBtn); },
            pin: function (bad) { if (c) c.close(); c = null; return askPin(bad); }
        };
    }
    function askPin(bad) {
        return new Promise(function (res) {
            var body = E('div', 'lpr-col'), done = false;
            var msg = E('div', 'lpr-msg' + (bad ? ' err' : ''), bad ? t('pinBad') : t('pinNeed'));
            var ci = codeInput({ len: 4, numeric: true, label: 'PIN', onFull: function (v) { fin(v); } });
            if (bad) ci.bad();
            body.appendChild(ci.el); body.appendChild(msg);
            var s = sheet({ title: '🔑 ' + t('pin'), body: body, onClose: function () { fin(null); } });
            function fin(v) { if (done) return; done = true; s.close(); res(v); }
        });
    }
    /* 시트 안의 상태 줄 · 버튼 연결 */
    function sheetUI(msgEl, mainBtn, extraRow) {
        return {
            isOpen: function () { return msgEl.isConnected; },
            msg: function (s, err) { msgEl.textContent = s || ''; msgEl.className = 'lpr-msg' + (err ? ' err' : ''); },
            busy: function (b) { if (mainBtn) mainBtn.disabled = !!b; },
            action: function (label, fn) { if (!extraRow) return; extraRow.innerHTML = ''; extraRow.appendChild(B('pri', label, function () { extraRow.innerHTML = ''; fn(); })); },
            pin: function (bad) { return askPin(bad); }
        };
    }

    /* 코드·링크 → resolve → 여기서 참가 / 다른 페이지로 이동 */
    function route(input, o, ui) {
        o = o || {};
        var blockedWhy = mpBlocked();
        if (blockedWhy) { ui.busy(false); ui.msg(blockedWhy, true); return Promise.resolve(null); }
        ui.busy(true); ui.msg(t('finding'));
        var p = G.LpRooms.parseInvite(input);
        // The first-timer profile form submits a plain code after the landing
        // page has deliberately removed the private invite fragment.
        if(p&&!p.inv&&hostPage()&&invFor(p.code)){
            p.inv=invFor(p.code);p.hint='v2';
            input='/r/'+p.code+'#k='+p.inv.fp+(p.inv.tok?'.'+p.inv.tok:'');
        }
        if (p) saveInv(p);
        /* A signed invite identifies one Rooms v2 host. A legacy room with the
           same short code must never win the lookup. */
        var signed = p && p.hint === 'v2' && p.inv && p.inv.fp;
        if (hostPage()==='bingo' && p && (!p.hint || p.hint==='v2') && G.LpRooms.util.normCode(p.code) && /[A-Z]/.test(p.code)) {
            return joinHere(p.code, {inv:p.inv,manualCode:!signed}, ui);
        }
        if(signed && pageGid()==='lobby' && /^\/r\//.test(location.pathname)){
            // ?g=<gameId> is only a routing hint (registered games only). join() still checks the fingerprint, proof and PIN.
            var gq=new URL(location.href).searchParams.get('g');
            if(gq&&gq!=='lobby'&&G.LpGames&&G.LpGames.isId(gq)){var gu=G.LpGames.url(gq,p.code);if(gu){if(gq==='bingo')gu+='#k='+p.inv.fp+(p.inv.tok?'.'+p.inv.tok:'');location.replace(gu);return Promise.resolve(null);}}
        }
        var lookup = signed ? { v2Only: true, ms: 4000 } : undefined;
        return G.LpRooms.resolve(input, lookup).then(function (r) {
            if (signed && r && r.kind === 'none' && !r.reason) {
                return new Promise(function (resolve) { setTimeout(resolve, 650); }).then(function () {
                    return (!ui.isOpen || ui.isOpen()) ? G.LpRooms.resolve(input, lookup) : r;
                });
            }
            return r;
        }).then(function (r) {
            if (ui.isOpen && !ui.isOpen()) return null;
            ui.busy(false);
            if (!r || r.kind === 'none') {
                if(p&&hostPage()&&!(r&&r.reason==='host_conflict')){
                    if(signed){var waiting=waitForHost(p.code,o,ui,p.inv);if(waiting)return waiting;}
                    if(ui.action)ui.action(t('waitHostBtn'),function(){waitForHost(p.code,o,ui,null);});
                }
                ui.msg(t(r && r.reason === 'host_conflict' ? 'conflict' : 'notFound'), true); return null;
            }
            if (r.kind === 'choice' && r.options) {
                ui.msg('');
                ui.choice && ui.choice(r.options.map(function (op) { return { label: op.kind === 'qlive' ? '❓ ' + gname('quiz') : '🚀 ' + gname('dodge'), url: op.url }; }));
                return null;
            }
            var pg = pageGid();
            if (r.kind === 'rooms' && o.here !== false && pg && (r.gameId === pg || (pg === 'lobby' && r.gameId === 'lobby'))) {
                return joinHere(r.code, { inv: p && p.inv }, ui);
            }
            ui.msg(t('moving'));
            if (/^\/r\//.test(location.pathname)) location.replace(stripHash(r.url)); else location.assign(stripHash(r.url));
            return null;
        }, function () { ui.busy(false); ui.msg(t('network'), true); return null; });
    }

    function openJoin(o) {
        o = o || {};
        if (!G.LpRooms) return Promise.resolve();
        if (mpGate()) return Promise.resolve();
        /* [+] 링크로 온 게임의 자동 참가(추첨 게임 계약) — 코드가 온전하고 닉이 저장돼 있으면 시트 없이 바로 */
        var oc = o.code && G.LpRooms.util && G.LpRooms.util.normCode ? G.LpRooms.util.normCode(o.code) : null;
        if (oc && o.inv && o.inv.fp) saveInv({ code: oc, inv: o.inv });
        if (oc && !o.sheet && G.LpRooms.profile.get().nick) {
            if (cur && cur.code === oc && !cur._left) return Promise.resolve();
            var pg0 = pageGid();
            if (pg0 && pg0 !== 'lobby') return joinHere(oc, { inv: (o.inv && o.inv.fp ? o.inv : null) || invFor(oc) }).then(function () {});
            return route(oc, {}, statusCard()).then(function () {});
        }
        var body = E('div', 'lpr-col'), msg = E('div', 'lpr-msg'), extra = E('div', 'lpr-row');
        var needProf = !G.LpRooms.profile.get().nick && pageGid();
        var prof = needProf ? profEditor() : null;
        var go = B('pri wide', t('join'), function () { submit(); });
        var ui = sheetUI(msg, go, extra), busy = false, complete = false;
        go.disabled = true; msg.setAttribute('role', 'status');
        ui.busy = function (b) { busy = b; ci.input.readOnly = b; go.disabled = b || !complete; };
        ui.choice = function (opts) { extra.innerHTML = ''; opts.forEach(function (op) { extra.appendChild(B('', op.label, function () { location.assign(op.url); })); }); };
        var ci = codeInput({
            onChange: function (full) { complete = full; go.disabled = busy || !full; if (!busy) { ui.msg(''); extra.replaceChildren(); } },
            onFull: function () { if (!prof && !CFG.confirmJoinCode) submit(); },
            onEnter: submit
        });
        if (o.code) ci.set(o.code);
        if (pageGid()==='bingo') body.appendChild(E('div','lpr-mut',t('codePh')));
        body.appendChild(ci.el);
        if (prof) {
            body.appendChild(prof.el);
            prof.input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); submit(); }
            });
        }
        body.appendChild(msg); body.appendChild(go); body.appendChild(extra);
        /* 최근 방 목록 — 홈·게임 어디서든 1탭 재입장(튕김 복귀용) */
        var rec = jparse(lsGet('lpr_recent'), []);
        if (Array.isArray(rec) && rec.length) {
            body.appendChild(E('div', 'lpr-mut lpr-rect', t('recent')));
            var rlist = E('div', 'lpr-list');
            rec.slice(0, 4).forEach(function (x) {
                if (!x || !x.code) return;
                var row = E('div', 'lpr-m tap'); row.tabIndex = 0; row.setAttribute('role', 'button');
                var dot = E('span', 'lpr-dot off'); dot.setAttribute('aria-label', t('off'));
                row.appendChild(iconEl(x.g));
                row.appendChild(E('span', 'lpr-mn', gname(x.g) + (x.h ? ' · ' + x.h : '')));
                var cc = E('span', 'lpr-code', fmtCode(x.code)); cc.style.fontSize = '13px'; row.appendChild(cc);
                if (pageGid()!=='bingo') row.appendChild(dot);
                var rejoin = function () {
                    if (busy) return;
                    if (prof) prof.save();
                    if (x.inv && x.inv.fp) saveInv({ code: x.code, inv: x.inv });
                    route(x.code, { inv: x.inv }, ui);
                };
                row.addEventListener('click', rejoin);
                row.addEventListener('keydown', function (e) { if (e.key === 'Enter') rejoin(); });
                row._x = x; row._dot = dot;
                rlist.appendChild(row);
            });
            body.appendChild(rlist);
            var rRows = [].slice.call(rlist.children), rQi = 0;
            function probeNext() {
                var rr = rRows[rQi++]; if (!rr || !rr.isConnected) return;
                G.LpRooms.resolve(rr._x.code).then(function (v) {
                    if (!rr.isConnected) return;
                    var alive = v && (v.kind === 'rooms' || v.kind === 'rooms-v1');
                    rr._dot.className = 'lpr-dot' + (alive ? '' : ' off');
                    rr._dot.setAttribute('aria-label', t(alive ? 'on' : 'off'));
                }).catch(function () {}).then(probeNext);
            }
            // Each lookup opens discovery channels. Only probe a bingo room once the attendee selects it.
            if (pageGid()!=='bingo') setTimeout(function () { probeNext(); probeNext(); }, 180);
        }
        var s = sheet({ cls: 'lpr-join-sheet', title: '🔑 ' + t('joinCode'), body: body });
        ui.isOpen = function () { return s.el.isConnected; };
        ui.done = function () { s.close(); };
        function submit() {
            if (busy) return;
            if (!complete) { ci.bad(); ui.msg(t('codePh'), true); return; }
            extra.replaceChildren();
            if (prof) prof.save();
            if (oc && ci.raw()===oc && o.inv && o.inv.fp && o.gameId===pageGid()) joinHere(oc,{inv:o.inv},ui);
            // A driver already chose Offroad. The join handshake verifies the game,
            // room identity and any PIN without a separate, short discovery probe.
            else if(hostPage() && (hostPage()==='offroad' || (v2ok(hostPage()) && !v1Has(hostPage()))) && /^[2-9A-HJKMNP-TV-Z]{6}$/.test(ci.raw()) && /[A-Z]/.test(ci.raw())) joinHere(ci.raw(),{manualCode:true},ui);
            else route(ci.raw(), {}, ui);
        }
        return Promise.resolve();
    }

    function doCreate(gid, o) {
        o = o || {};
        var ui = o.ui;
        if (ui) { ui.busy(true); ui.msg(t('creating')); }
        /* [+] CFG.createOpts() → {opts?, max?} — 이 페이지 게임으로 만들 때 게임 옵션(턴 시간 등 기억값)을 방에 싣는다 */
        var co = {};
        if (typeof CFG.createOpts === 'function' && gid === (CFG.gameId || pageGid())) { try { co = CFG.createOpts() || {}; } catch (_) { co = {}; } }
        return G.LpRooms.create({ gameId: gid, pinReq: !!o.pinReq, pin:o.pin, opts: Object.assign({},co.opts||{},o.roomSetup||{}), max: o.max || co.max }).then(function (room) {
            bind(room);
            if (ui && ui.done) ui.done();
            return room;
        }, function (e) {
            var r = e && e.reason || 'error';
            if (ui) { ui.busy(false); ui.msg(t(REASON[r] || 'network'), true); }
            else toast(t(REASON[r] || 'network'));
            return null;
        });
    }
    function kindOf(gid) {
        if (gid === 'lobby') return 'lobby';
        var ad = G.LpRooms && G.LpRooms.getAdapter && G.LpRooms.getAdapter();
        return ad && ad.gameId === gid ? ad.kind : (reg(gid) && reg(gid).mp ? reg(gid).mp.kind : 'turn');
    }
    /* 방 만들기 시트. 오프로드처럼 o.roomSetup 을 직접 주면 일반 선택 UI(공개 범위·제목·PIN)는 숨긴다.
       일반판: 초대 전용(= roomSetup 없음, 예전과 같다) · 공개 대기실({access:'public',title}) · 친구에게 열기({access:'friends'}, 목록 없음·방장의 친구만 따라 들어옴) · 제목+비밀번호({access:'named',title}+PIN 필수) */
    function openCreate(o) {
        o = o || {};
        if (!G.LpRooms) return Promise.resolve(null);
        if (cur) { openRoom(cur); return Promise.resolve(cur); }
        if (mpGate()) return Promise.resolve(null);
        var gid = o.gameId || CFG.gameId || pageGid();
        if (o.pick || !gid) return new Promise(function (res) { gameGrid({ title: '＋ ' + t('create'), withGather: true, onPick: function (id) { res(null); goCreate(id); } }); });
        return new Promise(function (res) {
            var body = E('div', 'lpr-col'), prof = profEditor(), msg = E('div', 'lpr-msg');
            var custom = o.roomSetup || null, pinOn = custom ? custom.access === 'named' : false;
            var gen = !custom && gid !== 'lobby' && gid !== 'offroad';
            var capacitySelect = null;
            var acc = 'hidden', titleIn = null, pinCi = null, titleRow = null, pinRow = null, slot = null, accNote = null, segs = {};
            var accKey = kindOf(gid) === 'draw' ? 'lpr_access_draw' : 'lpr_access';
            if (gen) { var sv = lsGet(accKey); acc = (sv === 'hidden' || sv === 'public' || sv === 'named' || sv === 'friends') ? sv : (kindOf(gid) === 'draw' ? 'hidden' : 'public'); }
            var pinB = B('', '🔑 ' + t('pin'), function () { pinOn = !pinOn; pinB.classList.toggle('on', pinOn); pinB.setAttribute('aria-pressed', pinOn ? 'true' : 'false'); });
            pinB.setAttribute('aria-pressed', 'false'); pinB.style.flex = '0 0 auto';
            function typedTitle() { return titleIn ? dirTidy(titleIn.value) : ''; }
            var go = B('go', '＋ ' + t('create'), function () {
                var v = prof.save(), setup = custom || undefined, pin, pinReq = pinOn;
                if (custom) { pin = o.pin; }
                else if (gen) {
                    if (acc === 'public') { setup = { access: 'public', title: typedTitle() || dirTidy(t('roomTitlePh', { n: v.nick, g: gname(gid) })) }; pinReq = false; }
                    else if (acc === 'friends') { setup = { access: 'friends' }; pinReq = false; }
                    else if (acc === 'named') {
                        var ttl = typedTitle(), pn = pinCi.raw();
                        if (!ttl || !/^\d{4}$/.test(pn)) { ui.msg(t('needTitlePin'), true); if (!ttl) titleIn.focus(); else pinCi.bad(); return; }
                        setup = { access: 'named', title: ttl }; pin = pn; pinReq = true;
                    }
                    lsSet(accKey, acc);
                }
                doCreate(gid, { pinReq: pinReq, pin: pin, roomSetup: setup, max: capacitySelect ? Number(capacitySelect.value) : undefined, ui: ui }).then(function (r) { if (r) res(r); });
            });
            go.setAttribute('data-focus', '');
            var ui = sheetUI(msg, go, null);
            body.appendChild(prof.el);
            if (gen && gid === 'bingo') {
                var capacityLabel = E('label', 'lpr-col', t('bingoCapacity'));
                capacitySelect = E('select', 'lpr-in');
                [30, 50, 100].forEach(function (n) {
                    var choice = E('option', null, n === 50 ? t('bingoEventSize') : String(n));
                    choice.value = String(n); choice.selected = n === 50;
                    capacitySelect.appendChild(choice);
                });
                capacityLabel.appendChild(capacitySelect);
                body.appendChild(capacityLabel);
            }
            if (gen) {
                var seg = E('div', 'lpr-seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', t('access'));
                [['hidden', '🔒', 'accInvite'], ['friends', '👥', 'accFriends'], ['public', '🌐', 'accPublic'], ['named', '🔑', 'accNamed']].forEach(function (x) {
                    var b = B('', '', function () { acc = x[0]; sync(); });
                    b.appendChild(E('span', 'lpr-ico', x[1])); b.appendChild(E('span', null, t(x[2])));
                    b.setAttribute('role', 'radio'); segs[x[0]] = b; seg.appendChild(b);
                });
                body.appendChild(seg);
                slot = E('div', 'lpr-accslot'); accNote = E('div', 'lpr-mut'); slot.appendChild(accNote); body.appendChild(slot);
                titleRow = E('div', 'lpr-col');
                titleIn = E('input', 'lpr-in'); titleIn.type = 'text'; titleIn.maxLength = 32; titleIn.setAttribute('aria-label', t('roomTitle')); titleIn.enterKeyHint = 'go';
                titleIn.placeholder = t('roomTitlePh', { n: prof.value().nick || t('nick'), g: gname(gid) });
                prof.input.addEventListener('input', function () { titleIn.placeholder = t('roomTitlePh', { n: prof.value().nick || t('nick'), g: gname(gid) }); });
                titleIn.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); go.click(); } });
                titleRow.appendChild(titleIn); slot.insertBefore(titleRow, accNote);
                pinRow = E('div', 'lpr-col');
                pinCi = codeInput({ len: 4, numeric: true, label: 'PIN', onEnter: function () { go.click(); } }); pinCi.input.removeAttribute('data-focus');
                pinRow.appendChild(pinCi.el); slot.appendChild(pinRow);
            }
            function sync() {
                if (!gen) return;
                Object.keys(segs).forEach(function (k) { segs[k].classList.toggle('on', k === acc); segs[k].setAttribute('aria-checked', k === acc ? 'true' : 'false'); });
                titleRow.style.display = acc === 'hidden' || acc === 'friends' ? 'none' : '';
                pinRow.style.display = acc === 'named' ? '' : 'none';
                accNote.style.display = acc === 'named' ? 'none' : ''; accNote.textContent = acc === 'named' ? '' : t({ hidden: 'accInviteD', friends: 'accFriendsD', public: 'accPublicD' }[acc]);
                pinB.style.visibility = acc === 'hidden' ? '' : 'hidden';   /* friends: PIN 이 있으면 친구도 못 들어와서 숨긴다 */
                ui.msg('');
            }
            var row = E('div', 'lpr-row lpr-gorow'); if (!custom) row.appendChild(pinB); row.appendChild(go); body.appendChild(row); body.appendChild(msg);
            var jr = E('div', 'lpr-row'); jr.appendChild(B('ghost', '🔑 ' + t('joinCode'), function () { s.close(); openJoin(); })); body.appendChild(jr);
            var s = sheet({ cls: 'lpr-create-sheet', title: gname(gid), icon: iconEl(gid), body: body, onClose: function () { res(cur); } });
            ui.done = function () { s.close(); if (KITON() && !H.lobby) setTimeout(function () { if (cur && !cur._left && !H.lobby && !D.querySelector('.lpr-bd')) openInvite(cur); }, 380); };
            sync();
        });
    }
    /* 허브·그리드에서 고른 게임으로 방 만들기 */
    function goCreate(id) {
        if (id === pageGid()) { openCreate({ gameId: id }); return; }
        /* 홈 등 허브 밖에서 [먼저 모이기] → 대기실 페이지에서 만든다(그래야 새로고침·재입장 때 방을 이어받는다) */
        if (id === 'lobby') { location.assign('/lobby/?lpr=new'); return; }
        var path = G.LpGames && G.LpGames.path(id);
        if (!path) return;
        location.assign(path + (v2ok(id) ? '?lpr=new' : ''));
    }

    /* ── 게임 그리드(허브 만들기 · 방장 게임 바꾸기) ─────────────────── */
    var CAT_ICON = { random: 'toy-cat-random', draw: 'toy-cat-draw', arcade: 'toy-cat-arcade', mission: 'toy-cat-mission', board: 'toy-cat-board' };
    var CAT_NAME = {
        random: { ko: '랜덤뽑기', en: 'Random', ja: 'ランダム', zh: '随机', es: 'Azar', pt: 'Sorteio' },
        draw: { ko: '추첨', en: 'Draws', ja: '抽選', zh: '抽奖', es: 'Sorteos', pt: 'Sorteios' },
        arcade: { ko: '아케이드', en: 'Arcade', ja: 'アーケード', zh: '街机', es: 'Arcade', pt: 'Arcade' },
        mission: { ko: '미션', en: 'Mission', ja: 'ミッション', zh: '任务', es: 'Misión', pt: 'Missão' },
        board: { ko: '보드', en: 'Board', ja: 'ボード', zh: '棋盘', es: 'Tablero', pt: 'Tabuleiro' }
    };
    /* v2 로 방을 열 수 있는 게임: 레지스트리 유효 버전 v2, 또는 이 탭이 ?rooms=v2 로 강제된 경우(멀티 가능 게임 전부) */
    function v1Has(id) { try { var e = G.LpGames.get ? G.LpGames.get(id) : null; return !!(e && e.v1); } catch (_) { return true; } }
    function v2ok(id) { try { var v = G.LpGames.v(id); return v === 'v2' || (v !== 'off' && ssGet('lpr_v2') === '1'); } catch (_) { return false; } }
    function gameList(onlyV2) {
        if (!G.LpGames) return [];
        var l = onlyV2 ? G.LpGames.mp().filter(function (e) { return v2ok(e.id); }) : G.LpGames.mp();
        return l.filter(function (e) { return e.id !== 'lobby'; });
    }
    function gridEl(o) {
        var w = E('div', 'lpr-col'), list = gameList(o.onlyV2);
        var cats = G.LpGames ? G.LpGames.cats().filter(function (c) { return list.some(function (e) { return e.cat === c; }); }) : [];
        var sel = o.cat && cats.indexOf(o.cat) >= 0 ? o.cat : (cats.indexOf(reg(o.current || '') && reg(o.current).cat) >= 0 ? reg(o.current).cat : cats[0]);
        var cr = E('div', 'lpr-cats'), grid = E('div', 'lpr-grid');
        cats.forEach(function (c) {
            var b = E('button', 'lpr-cat' + (c === sel ? ' sel' : '')); b.type = 'button';
            var im = E('img'); im.src = '/assets/tiles/' + CAT_ICON[c] + '.webp?v=felt1'; im.alt = ''; b.appendChild(im); b.appendChild(E('span', null, tl(CAT_NAME[c])));
            b.addEventListener('click', function (e) { e.preventDefault(); sel = c; [].forEach.call(cr.children, function (x) { x.classList.toggle('sel', x === b); }); paint(); });
            cr.appendChild(b);
        });
        function tile(id, name) {
            var b = E('button', 'lpr-tile' + (id === o.current ? ' cur' : '')); b.type = 'button';
            b.appendChild(iconEl(id)); b.appendChild(E('span', 'nm', name || gname(id)));
            b.addEventListener('click', function (e) { e.preventDefault(); o.onPick(id); });
            return b;
        }
        function paint() {
            grid.innerHTML = '';
            if (o.withGather && gameList(true).length) grid.appendChild(tile('lobby', '👥 ' + gname('lobby')));
            list.filter(function (e) { return e.cat === sel; }).forEach(function (e) { grid.appendChild(tile(e.id)); });
        }
        paint();
        if (cats.length > 1) w.appendChild(cr);
        w.appendChild(grid);
        if (!list.length && !o.withGather) w.appendChild(E('div', 'lpr-mut', '—'));
        return w;
    }
    function gameGrid(o) {
        var s = sheet({ title: o.title, body: gridEl({ withGather: o.withGather, onlyV2: o.onlyV2, current: o.current, onPick: function (id) { s.close(); o.onPick(id); } }) });
        return s;
    }
    function openSwitch(room) {
        room = room || cur; if (!room || !room.isHost) return;
        gameGrid({ title: '🎮 ' + t('switchG'), onlyV2: true, current: room.gameId, onPick: function (id) {
            if (id === room.gameId) return;
            if (room.switchGame(id) !== false) toast(t('moving'));
        } });
    }

    /* ── 명단 ─────────────────────────────────────────────────── */
    function humans(room) { return room.roster().filter(function (m) { return m.r !== 'bot'; }); }
    function players(room) { return room.roster().filter(function (m) { return m.r !== 'spec'; }); }
    function specs(room) { return room.roster().filter(function (m) { return m.r === 'spec'; }); }
    function connEl(m) {
        var d = E('span', 'lpr-dot');
        if (m.r === 'bot') { d.className = 'lpr-dot bot'; d.textContent = '🤖'; d.setAttribute('aria-label', t('bot')); return d; }
        var c = m.c === 'away' ? 'away' : m.c === 'off' ? 'off' : 'on';
        if (c !== 'on') d.classList.add(c);
        d.setAttribute('role', 'img'); d.setAttribute('aria-label', t(c)); d.title = t(c);
        return d;
    }
    function pickDisp(key, val) {
        var L = CFG.labels || {}, k = key + '.' + val;
        if (L[k] != null) return tl(L[k]);
        /* [+] 표시값 기본: 참/거짓 = ON/OFF · 턴 시간 숫자 = '30초'(0 = 끔) */
        if (val === true || val === 'true') return 'ON';
        if (val === false || val === 'false') return 'OFF';
        if (key === 'turnSec' && !isNaN(+val)) return +val ? t('secN', { n: +val }) : t('offV');
        return String(val);
    }
    /* [+] 선택 칸 스펙 찾기 — picks/options 의 label(val, where)·title() 함수(게임이 준 것)를 쓴다.
       label 은 게임 코드가 만든 HTML(캐릭터 스프라이트 등) — 사용자 입력이 아니다. where = 'chip' | 'row' */
    function chSpec(room, key) {
        var ch = room ? choices(room) : null, f = null;
        if (ch) (ch.picks || []).concat(ch.options || []).forEach(function (x) { if (!f && x && x.key === key) f = x; });
        return f;
    }
    function valFill(el, room, key, val, where) {
        var sp = chSpec(room, key);
        if (sp && typeof sp.label === 'function') {
            try { var h = sp.label(val, where); if (h != null && h !== '') { el.innerHTML = String(h); el.classList.add('h'); return el; } } catch (_) {}
        }
        el.textContent = pickDisp(key, val);
        return el;
    }
    function chTitle(sp) {
        if (sp && typeof sp.title === 'function') { try { var s0 = sp.title(); if (s0) return String(s0); } catch (_) {} }
        return tl((CFG.labels || {})[sp.key]) || t(sp.key);
    }
    function botLabel(m) {
        if (m.n) return m.n;
        if (typeof CFG.botName === 'function') { try { var n = CFG.botName(m); if (n) return String(n); } catch (_) {} }
        return t('bot');
    }
    function inPlay(room) { var S = room && room.state(); return !!(S && S.phase !== 'lobby' && S.phase !== 'result'); }
    var roomAccounts = null;
    var cardFormat = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

    function watchMemberCards(room) {
        if (!room.fp || typeof G.getSupabase !== 'function') return null;
        var db = G.getSupabase();
        if (!db || !db.auth || !db.auth.onAuthStateChange || !db.rpc) return null;
        var viewer = null, ownCard = '', issuedAt = 0, seen = new Map();
        var epoch = 0, queryId = 0, lastQuery = '', lastRead = 0, stopped = false;
        var issueInFlight = null, activeQuery = null, rosterReadTimer = 0;

        function member(m) {
            var row = seen.get(m.p);
            return row && row.card_id === m.card ? row : null;
        }
        function rosterCards(force) {
            if (!viewer || stopped) return Promise.resolve();
            var roster = room.roster().filter(function (m) { return m.r !== 'bot' && cardFormat.test(m.card); });
            var key = roster.map(function (m) { return m.p + '/' + m.card; }).sort().join(',');
            if (!force && key === lastQuery && Date.now() - lastRead < 60000) return activeQuery || Promise.resolve();
            // Batch incoming account cards while a crowd enters. Anonymous participants never make this request.
            var wait = 5000 - (Date.now() - lastRead);
            if (room.gameId==='bingo' && !force && wait>0) {
                if (!rosterReadTimer) rosterReadTimer=setTimeout(function(){rosterReadTimer=0;rosterCards();},wait);
                return activeQuery || Promise.resolve();
            }
            lastRead = Date.now(); lastQuery = key;
            var id = ++queryId, byPid = new Map(roster.map(function (m) { return [m.p, m.card]; }));
            var cards = Array.from(new Set(byPid.values()));
            if (!cards.length) { seen.clear(); return Promise.resolve(); }
            activeQuery = (async function () {
                var next = new Map();
                try {
                    for (var i = 0; i < cards.length; i += 32) {
                        var result = await db.rpc('resolve_room_member_cards', { p_room: room.fp, p_cards: cards.slice(i, i + 32) });
                        if (!result.error) (result.data || []).forEach(function (row) {
                            if (byPid.get(row.player_id) === row.card_id && row.user_id && G.normalizeBattleTag(row.battle_tag)) next.set(row.player_id, row);
                        });
                    }
                } catch (_) {}
                if (stopped || id !== queryId) return;
                seen = next; activeQuery = null; refreshAll();
            })();
            return activeQuery;
        }
        function publish(card) {
            if (!stopped) room.intent('memberCard', card).catch(function () {});
        }
        async function sessionChanged(session) {
            if (stopped) return;
            var uid = session && session.user && session.user.id || '';
            if (uid !== viewer) {
                epoch++; queryId++; lastQuery = ''; seen.clear(); activeQuery = null;
                var previousCard = ownCard;
                viewer = uid; ownCard = ''; issuedAt = 0; issueInFlight = null;
                if (previousCard || room.roster().some(function (m) { return m.p === room.me.pid && m.card; })) publish(null);
                refreshAll();
            }
            if (!uid || issueInFlight || (ownCard && Date.now() - issuedAt < 45 * 60000)) return;
            var generation = epoch;
            try {
                issueInFlight = db.rpc('issue_room_member_card', { p_room: room.fp, p_player: room.me.pid })
                    .setHeader('Authorization', 'Bearer ' + session.access_token);
                var result = await issueInFlight;
                if (stopped || generation !== epoch) return;
                if (!result.error && cardFormat.test(result.data)) {
                    ownCard = result.data; issuedAt = Date.now(); publish(ownCard);
                }
                rosterCards();
            } catch (_) { /* Social service downtime must not interrupt a room. */ }
            finally { if (generation === epoch) issueInFlight = null; }
        }
        // Supabase auth callbacks run inside its session lock. Queue RPC work after release.
        var sub = db.auth.onAuthStateChange(function (_, session) {
            setTimeout(function () { sessionChanged(session); }, 0);
        });
        var timer = setInterval(function () {
            if (D.hidden || stopped) return;
            db.auth.getSession().then(function (r) { sessionChanged(r.data.session); rosterCards(); }).catch(function () {});
        }, 60000);
        return {
            member: member, refresh: rosterCards, viewer: function () { return viewer; },
            stop: function () { stopped = true; clearInterval(timer); clearTimeout(rosterReadTimer); if (sub && sub.data && sub.data.subscription) sub.data.subscription.unsubscribe(); }
        };
    }

    var modLoading = null;
    function loadModeration() {
        if (G.LpModeration) return Promise.resolve(G.LpModeration);
        if (modLoading) return modLoading;
        modLoading = new Promise(function (resolve, reject) {
            var n = D.createElement('script'), meta = D.querySelector('meta[name="lp-build"]'), v = meta && meta.content;
            n.src = '/js/lpModeration.js' + (v ? '?v=' + encodeURIComponent(v) : '');
            n.onload = function () { G.LpModeration ? resolve(G.LpModeration) : reject(new Error('moderation')); };
            n.onerror = function () { n.remove(); reject(new Error('moderation')); };
            D.head.appendChild(n);
        }).catch(function (e) { modLoading = null; throw e; });
        return modLoading;
    }
    /* Soft multiplayer-suspension gate. Reads only LpModeration's cached my_sanctions (never awaits the network),
       does nothing for guests / before the migration / while the module is still loading — the server stays the
       real enforcement. Gates create, join (code/link) and the public finder; never single-player. */
    function hasAccountHint() {
        try { return Object.keys(localStorage).some(function (k) { return /^sb-.+-auth-token$/.test(k); }); } catch (_) { return false; }
    }
    function warmModeration() {
        if (!hasAccountHint()) return;
        loadModeration().then(function (M) { return M.sanctions(); }).catch(function () {});
    }
    function mpBlocked() {
        if (!hasAccountHint()) return '';
        var M = G.LpModeration;
        if (!M) { warmModeration(); return ''; }
        var why = '';
        try { why = M.mpBlockedReason() || ''; } catch (_) {}
        try { M.sanctions(); } catch (_) {}          /* refresh in the background when the cached value is stale */
        return why;
    }
    function mpGate() {
        var why = mpBlocked();
        if (why) toast(why, 4200);
        return !!why;
    }
    function memberFriendActions(room, m, body) {
        var cards = roomAccounts, target = cards && cards.member(m), viewer = cards && cards.viewer();
        if (!target || target.user_id === viewer) return;
        var tag = E('span', 'lpr-mut', target.battle_tag); tag.dir = 'ltr'; tag.setAttribute('data-room-battle-tag', ''); body.appendChild(tag);
        var add = B('pri wide', t('addFriend'), async function () {
            add.disabled = true;
            await cards.refresh(true);
            var current = room.roster().find(function (peer) { return peer.p === m.p; });
            var confirmed = current && cards.member(current);
            if (cards !== roomAccounts || cards.viewer() !== viewer || !confirmed || confirmed.user_id !== target.user_id || !G.LpSocial) {
                add.textContent = t('friendUnavailable'); return;
            }
            try {
                var result = await G.LpSocial.sendFriendRequest(confirmed.battle_tag, { expectedUserId: viewer });
                if (result.ok) add.textContent = t(result.auto_accepted ? 'friendAdded' : 'friendSent');
                else if (result.error === 'already_friends') add.textContent = t('friendAdded');
                else if (result.error === 'already_requested') add.textContent = t('friendSent');
                else { add.disabled = false; toast(t('friendUnavailable')); }
            } catch (_) { add.disabled = false; toast(t('friendUnavailable')); }
        });
        add.setAttribute('data-room-friend-action', '');
        body.appendChild(add);
        // Quiet text button: reporting is deliberate, not a primary action. Only accounts with a known user id get one.
        var rep = B('', t('report'), function () {
            rep.disabled = true;
            loadModeration().then(function (M) {
                var current = room.roster().find(function (peer) { return peer.p === m.p; });
                var confirmed = current && cards === roomAccounts && cards.member(current);
                if (!confirmed || confirmed.user_id !== target.user_id || cards.viewer() !== viewer) { toast(t('friendUnavailable')); return; }
                return M.report({ userId: confirmed.user_id, name: confirmed.nickname || m.n || '', context: { game: room.gameId, room: room.fp, source: 'room' } });
            }).catch(function () {}).then(function () { rep.disabled = false; });
        });
        rep.setAttribute('data-room-report-action', '');
        rep.style.cssText = 'background:none;border:0;box-shadow:none;color:rgba(255,255,255,.55);font-size:13px;min-height:36px;text-decoration:underline;align-self:center';
        body.appendChild(rep);
        var socialReady = G.LpSocial || !G.lpGameSocialReady ? Promise.resolve() : G.lpGameSocialReady();
        add.disabled = true;
        socialReady.then(function () {
            if (!G.LpSocial) throw new Error('social unavailable');
            return G.LpSocial.getFriends();
        }).then(function (result) {
            add.disabled = false;
            if (!add.isConnected || !result.ok) return;
            var link = result.rows.find(function (f) { return f.friend_id === target.user_id; });
            if (!link) return;
            if (link.direction === 'incoming-pending') { add.textContent = t('acceptFriend'); return; }
            add.disabled = true;
            if (link.direction === 'accepted') add.textContent = t('friendAdded');
            else if (link.direction === 'outgoing-pending') add.textContent = t('friendSent');
            else add.hidden = true;
        }).catch(function () { add.disabled = false; });
    }
    function memberRow(room, m, o) {
        o = o || {};
        var me = m.p === room.me.pid, r = E('div', 'lpr-m' + (me ? ' me' : ''));
        r.setAttribute('data-pid', m.p);
        var st = E('span', 'lpr-st', m.r === 'host' ? '👑' : m.rd && m.r === 'player' ? '✓' : '');
        if (m.r === 'host') st.setAttribute('aria-label', t('host'));
        else if (m.rd && m.r === 'player') { st.setAttribute('aria-label', t('readyOn')); st.style.color = '#4CD964'; }
        r.appendChild(st);
        r.appendChild(E('span', 'lpr-mav', m.r === 'bot' ? '🤖' : avOf(m.av)));
        var acct = roomAccounts && roomAccounts.member(m);
        var alias = m.alias || m.n || '?';
        var sameName = acct && room.roster().some(function (peer) { return peer.p !== m.p && (peer.alias || peer.n || '').toLowerCase() === alias.toLowerCase(); });
        var nm = E('span', 'lpr-mn', m.r === 'bot' ? botLabel(m) : (sameName ? alias : m.n || '?'));
        if (sameName) nm.appendChild(E('small', null, acct.battle_tag.slice(acct.battle_tag.indexOf('#'))));
        if (me) nm.appendChild(E('small', null, '(' + t('me') + ')'));
        r.appendChild(nm);
        var pk = m.pick || {};
        Object.keys(pk).slice(0, 2).forEach(function (k) { r.appendChild(valFill(E('span', 'lpr-pk'), room, k, pk[k], 'row')); });
        /* 배틀넷 스타일 준비 상태 배지(대기실) */
        var ph0 = room.state() && room.state().phase;
        if (ph0 === 'lobby' && m.r !== 'spec' && m.r !== 'bot') {
            if (m.r === 'host') r.appendChild(E('span', 'lpr-rtag host', t('host')));
            else if (m.c === 'off') r.appendChild(E('span', 'lpr-rtag off', t('off')));
            else if (m.rd) r.appendChild(E('span', 'lpr-rtag ok', '✓ ' + t('readyOn')));
            else r.appendChild(E('span', 'lpr-rtag wait', t('readyWait')));
        }
        r.appendChild(connEl(m));
        if (o.tap && !me && (room.isHost || acct)) {
            var mg = E('button', 'lpr-act', '⋯'); mg.type = 'button'; mg.setAttribute('aria-label', t('manage') + ' ' + (m.n || ''));
            mg.addEventListener('click', function (e) { e.stopPropagation(); memberSheet(room, m); });
            r.appendChild(mg);
            r.classList.add('tap'); r.tabIndex = 0; r.setAttribute('role', 'button');
            r.addEventListener('click', function () { memberSheet(room, m); });
            r.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); memberSheet(room, m); } });
        }
        return r;
    }
    function pendingRows(room) {
        var w = E('div', 'lpr-col');
        if (!room.isHost || !room.pending) return w;
        room.pending().forEach(function (q) {
            var r = E('div', 'lpr-ask');
            r.appendChild(E('span', 'lpr-mav', avOf(q.av)));
            r.appendChild(E('span', 'lpr-mn', (q.flag ? '⚠ ' : '✋ ') + q.n));
            r.appendChild(B('ok', '✓', function () { room.approve(q.p, true); refreshAll(); }, t('ok')));
            r.appendChild(B('danger', '✕', function () { room.approve(q.p, false); refreshAll(); }, t('cancel')));
            w.appendChild(r);
        });
        return w;
    }
    function rosterEl(room, o) {
        o = o || {};
        var w = E('div', 'lpr-list');
        w.appendChild(pendingRows(room));
        var ps = players(room).sort(function (a, b) { return (a.r === 'host' ? -1 : 0) - (b.r === 'host' ? -1 : 0) || ((a.seat == null ? 99 : a.seat) - (b.seat == null ? 99 : b.seat)) || a.j - b.j; });
        function playerRow(m) { return memberRow(room, m, { tap: true }); }
        var grouped = o.groupRoster && o.groupRoster(room, ps, playerRow);
        if (grouped) w.appendChild(grouped);
        else ps.forEach(function (m) { w.appendChild(playerRow(m)); });
        if (CFG.bots && room.isHost && room.state().phase === 'lobby' && !(typeof CFG.bots.can === 'function' && !CFG.bots.can(room))) {   /* [+] bots.can(room) — 자리 남았나 */
            var ab = B('', '＋ 🤖 ' + t('addBot'), function () { try { CFG.bots.add(room); } catch (_) {} });
            ab.style.alignSelf = 'flex-start'; w.appendChild(ab);
        }
        var sp = specs(room);
        if (sp.length) {
            var open = !!o.specOpen;
            var sb = E('button', 'lpr-spec'); sb.type = 'button'; sb.setAttribute('aria-expanded', open ? 'true' : 'false');
            sb.textContent = '👀 ' + t('watchN', { n: sp.length }) + ' ' + (open ? '▴' : '▾');
            var sl = E('div', 'lpr-list'); sl.style.display = open ? '' : 'none';
            sp.forEach(function (m) { sl.appendChild(memberRow(room, m, { tap: true })); });
            sb.addEventListener('click', function () { var v = sl.style.display === 'none'; sl.style.display = v ? '' : 'none'; sb.setAttribute('aria-expanded', v ? 'true' : 'false'); sb.textContent = '👀 ' + t('watchN', { n: sp.length }) + ' ' + (v ? '▴' : '▾'); if (o.onSpec) o.onSpec(v); });
            w.appendChild(sb); w.appendChild(sl);
        }
        return w;
    }
    function memberSheet(room, m) {
        var body = E('div', 'lpr-col');
        var S = room.state();
        var accountSlot = E('div', 'lpr-col'), accountKey = '';
        function refreshAccount() {
            var current = cur === room && room.roster().find(function (peer) { return peer.p === m.p; });
            var account = current && roomAccounts && roomAccounts.member(current);
            var key = account ? roomAccounts.viewer() + '/' + account.user_id + '/' + account.card_id : '';
            if (key === accountKey) return;
            accountKey = key;
            accountSlot.remove();
            accountSlot.replaceChildren();
            if (account && account.user_id !== roomAccounts.viewer()) {
                body.prepend(accountSlot);
                memberFriendActions(room, current, accountSlot);
            }
        }
        if (m.r === 'bot') {
            if (CFG.bots) body.appendChild(B('danger wide', '✕ ' + t('rmBot'), function () { s.close(); try { CFG.bots.remove(room, m.p); } catch (_) {} }));
        } else if (room.isHost) {
            if ((S.phase === 'lobby' || S.phase === 'result') && m.c !== 'off') body.appendChild(B('wide', '👑 ' + t('makeHost'), function () { s.close(); confirmBox(t('makeHost') + ' · ' + m.n + '?').then(function (ok) { if (ok) room.transferHost(m.p); }); }));
            if (m.r === 'player' && !(CFG.watchInPlay === false && inPlay(room))) body.appendChild(B('wide', '👀 ' + t('toWatch'), function () { s.close(); toWatch(room, [m.p]); }));
            /* [+] CFG.kick(room, pid, {ban}) — 턴제는 판 좌석을 봇으로 돌린 뒤 내보낸다 */
            var kick = function (ban) { if (typeof CFG.kick === 'function') { try { CFG.kick(room, m.p, { ban: ban }); return; } catch (_) {} } room.kick(m.p, ban ? { ban: true } : undefined); };
            body.appendChild(B('wide', '🚪 ' + t('kick'), function () { s.close(); confirmBox(t('kickQ', { n: m.n })).then(function (ok) { if (ok) kick(false); }); }));
            body.appendChild(B('danger wide', '⛔ ' + t('ban'), function () { s.close(); confirmBox(t('banQ', { n: m.n }), { danger: true, ok: t('ban') }).then(function (ok) { if (ok) kick(true); }); }));
        }
        var s = sheet({ title: (m.r === 'bot' ? '🤖 ' + botLabel(m) : avOf(m.av) + ' ' + m.n), body: body });
        s.refresh = refreshAccount;
        refreshAccount();
    }
    function toWatch(room, pids) {
        room.setState(function (S) { S.roster.forEach(function (x) { if (pids.indexOf(x.p) >= 0 && x.r === 'player') { x.r = 'spec'; x.seat = null; x.rd = false; } }); });
    }

    /* ── 선택 칸(캐릭터·색·자리 + 방장 옵션) ────────────────────────── */
    function choices(room) {
        if (CFG.choices) return CFG.choices;
        var ad = G.LpRooms.getAdapter && G.LpRooms.getAdapter();
        var gid = room.state().gameId;
        if (ad && ad.gameId === gid && (ad.picks || ad.options)) return { picks: ad.picks || [], options: ad.options || [] };
        var e = reg(gid); var c = e && e.mp && e.mp.choices;
        return c ? { picks: c.picks || [], options: c.options || [] } : { picks: [], options: [] };
    }
    function choicesEl(room) {
        var ch = choices(room), S = room.state(), me = room.roster().filter(function (m) { return m.p === room.me.pid; })[0];
        var w = E('div', 'lpr-ch'), any = false;
        (ch.picks || []).forEach(function (pk) {
            if (pk.customPicker || !pk.options || !pk.options.length || !me || me.r === 'spec') return;
            any = true;
            var r = E('div', 'lpr-chr'); r.appendChild(E('span', 'lpr-chl', chTitle(pk)));
            var v = E('div', 'lpr-chv'); v.setAttribute('role', 'radiogroup'); v.setAttribute('aria-label', chTitle(pk));
            pk.options.forEach(function (op) {
                var holder = room.roster().filter(function (m) { return m.p !== me.p && m.pick && m.pick[pk.key] === op; })[0];
                var taken = pk.unique && holder && !(holder.r === 'bot' && pk.botYield !== false);
                var sel = me.pick && me.pick[pk.key] === op;
                var b = valFill(E('button', 'lpr-chip' + (sel ? ' sel' : '') + (taken ? ' tk' : '')), room, pk.key, op, 'chip'); b.type = 'button';
                if (holder) b.title = holder.r === 'bot' ? botLabel(holder) : holder.n;
                b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', sel ? 'true' : 'false');
                if (taken) b.setAttribute('aria-disabled', 'true');
                b.addEventListener('click', function (e) {
                    e.preventDefault();
                    if (taken) { toast(t('taken')); return; }
                    room.intent('pick', { key: pk.key, val: op }).then(function (r) { if (r && !r.ok && r.reason === 'taken') toast(t('taken')); });
                });
                v.appendChild(b);
            });
            r.appendChild(v); w.appendChild(r);
        });
        (ch.options || []).forEach(function (op) {
            any = true;
            var curV = S.opts && S.opts[op.key] !== undefined ? S.opts[op.key] : op.def;
            var r = E('div', 'lpr-chr'); r.appendChild(E('span', 'lpr-chl', chTitle(op)));
            var v = E('div', 'lpr-chv');
            function setValue(val) {
                if (!room.isHost) return;
                if (typeof CFG.setOpt === 'function') { try { CFG.setOpt(room, op.key, val); return; } catch (_) {} }
                room.setState(function (S2) { S2.opts = S2.opts || {}; S2.opts[op.key] = val; });
            }
            if (boardCfg()) {
                var field = E('label', 'lpr-field'), select = E('select'); field.appendChild(E('span', null, chTitle(op)));
                select.dataset.key = op.key;
                op.values.forEach(function (val, idx) {
                    var name = valFill(E('span'), room, op.key, val, 'chip').textContent;
                    if (!String(name).trim()) name = pickDisp(op.key, val);   /* 아이콘만 있는 라벨 → 값 표시 */
                    select.appendChild(new Option(name, String(idx), false, String(val) === String(curV)));
                });
                select.disabled = !room.isHost;
                select.addEventListener('change', function () { setValue(op.values[select.selectedIndex]); });
                field.appendChild(select); w.appendChild(field); return;
            }
            op.values.forEach(function (val) {
                var sel = String(val) === String(curV);
                var b = valFill(E('button', 'lpr-chip' + (sel ? ' sel' : '')), room, op.key, val, 'chip'); b.type = 'button';
                b.setAttribute('aria-pressed', sel ? 'true' : 'false');
                if (!room.isHost) b.disabled = true;
                else b.addEventListener('click', function (e) {
                    e.preventDefault();
                    setValue(val);
                });
                v.appendChild(b);
            });
            r.appendChild(v); w.appendChild(r);
        });
        return any ? w : null;
    }

    /* ── 실시간 로비·방 채팅 (배틀넷 스타일) ─────────────────────────── */
    function renderChatMsg(room, msg) {
        var isMe = !!(room && room.me && msg.p === room.me.pid);
        var row = E('div', 'lpr-chat-msg' + (isMe ? ' me' : ''));
        row.appendChild(E('span', 'cn', avOf(msg.av) + ' ' + (msg.n || '?')));
        row.appendChild(E('span', 'ct', msg.txt || ''));
        return row;
    }
    function createChatBox(room, o) {
        o = o || {};
        var wrap = E(o.toggleLabel ? 'details' : 'div', 'lpr-chat');
        var summary, unread = 0;
        if (o.toggleLabel) {
            summary = E('summary', 'lpr-chat-toggle', o.toggleLabel(false));
            wrap.appendChild(summary);
            wrap.addEventListener('toggle', function () {
                if (wrap.open) { unread = 0; log.scrollTop = log.scrollHeight; }
                summary.textContent = o.toggleLabel(wrap.open) + (unread ? ' (' + unread + ')' : '');
            });
        }
        var log = E('div', 'lpr-chat-log');
        if (o.height) log.style.height = o.height + 'px';
        log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite');
        var form = E('form', 'lpr-chat-form');
        var inp = E('input', 'lpr-chat-in'); inp.type = 'text'; inp.maxLength = 160; inp.placeholder = t('chatPh'); inp.autocomplete = 'off';
        var sendBtn = B('pri', t('send'), function () { submit(); });
        sendBtn.type = 'submit';
        form.appendChild(inp); form.appendChild(sendBtn);
        form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
        function submit() {
            var v = inp.value.trim(); if (!v) return;
            if (room.chat && room.chat(v)) { inp.value = ''; }
            inp.focus();
        }
        function fill() {
            log.innerHTML = '';
            var list = room.chats ? room.chats() : [];
            if (!list.length) { log.appendChild(E('div', 'lpr-chat-empty', t('chatEmpty'))); return; }
            list.forEach(function (m) { log.appendChild(renderChatMsg(room, m)); });
            log.scrollTop = log.scrollHeight;
        }
        function append(m) {
            var emp = log.querySelector('.lpr-chat-empty'); if (emp) emp.remove();
            log.appendChild(renderChatMsg(room, m));
            while (log.children.length > 30) log.firstChild.remove();
            log.scrollTop = log.scrollHeight;
            if (summary && !wrap.open && m.p !== room.me.pid) summary.textContent = o.toggleLabel(false) + ' (' + (++unread) + ')';
        }
        fill();
        wrap.appendChild(log); wrap.appendChild(form);
        return { el: wrap, fill: fill, append: append, input: inp };
    }

    /* ── 리액션 ───────────────────────────────────────────────── */
    function reactRow(room) {
        var w = E('div', 'lpr-reacts');
        REACT.forEach(function (em, i) { w.appendChild(B('', em, function () { room.react(i); }, em)); });
        return w;
    }
    function floatReact(i, from) {
        var em = REACT[Math.max(0, Math.min(5, i | 0))];
        var anchor = D.querySelector('.lpr-lobby [data-pid="' + from + '"] .lpr-mav') || D.querySelector('.lpr-strip .who') || D.querySelector('.lpr-hud');
        var x = G.innerWidth / 2, y = G.innerHeight / 2;
        if (anchor) { var r = anchor.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top; }
        var f = E('div', 'lpr-float', em); f.style.left = (x - 15) + 'px'; f.style.top = (y - 20) + 'px'; f.setAttribute('aria-hidden', 'true');
        D.body.appendChild(f); setTimeout(function () { f.remove(); }, 1500);
    }

    /* ── 시작 게이트 ───────────────────────────────────────────── */
    function minPlayers(room) {
        if (CFG.minPlayers) return CFG.minPlayers;
        var ad = G.LpRooms.getAdapter && G.LpRooms.getAdapter(), gid = room.state().gameId;
        var seats = ad && ad.gameId === gid && ad.seats !== undefined ? ad.seats : (reg(gid) && reg(gid).mp ? reg(gid).mp.seats : null);
        return seats ? seats[0] : 1;
    }
    function gateInfo(room) {
        var ps = players(room), min = minPlayers(room);
        var guests = ps.filter(function (m) { return m.r === 'player'; });
        var rdy = guests.filter(function (m) { return m.rd && m.c === 'on'; });
        return { ok: room.canStart(), need: Math.max(0, min - ps.length), ready: rdy.length, total: guests.length, notReady: guests.filter(function (m) { return !(m.rd && m.c === 'on'); }).map(function (m) { return m.p; }) };
    }
    /* [+] 관전 → 참가. CFG.play(room) 가 있으면 게임이 정한다(턴제: 빈자리 없으면 봇 자리 이어받기) */
    function playReq(room) {
        if (typeof CFG.play === 'function') { try { var r = CFG.play(room); if (r !== false) return r; } catch (_) {} }
        return room.intent('role', 'play');
    }
    /* [+] CFG.leave(room) — 게임이 나가기를 맡을 때(턴제: 자리를 봇에 넘기는 'leave' 의도 뒤 떠남) */
    function leaveReq(room) {
        if (typeof CFG.leave === 'function') { try { if (CFG.leave(room) !== false) return; } catch (_) {} }
        room.leave();
    }
    function hostStart(room) {
        try { if (CFG.onStart && CFG.onStart(room) === false) return; } catch (_) {}
        room.start({ countdownMs: 1500 });
    }

    /* ── 풀 대기실 ─────────────────────────────────────────────── */
    /* 판 기본값: CFG.lobbyBoard undefined = 일반 판(.lpr-board) · 객체 = 게임 판(그 게임 CSS) · false = 예전 모양 */
    var DEF_BOARD = { reactions: function () { return t('boardReact'); }, roster: function () { return t('boardRoster'); }, settings: function () { return t('boardSettings'); }, accessory: function () { return null; } };
    function boardCfg() { var b = CFG.lobbyBoard; return b === false ? null : (b || DEF_BOARD); }
    function boardGeneric() { return CFG.lobbyBoard === undefined || CFG.lobbyBoard === null; }
    function mountLobby(room, o) {
        o = o || {};
        room = room || cur;
        if (H.lobby) H.lobby.remove();
        injectCss();
        var root = shield(E('div', 'lpr-root lpr-lobby')), lb = E('div', 'lpr-lb');
        root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', gname(room.gameId));
        root.appendChild(lb);
        var specOpen = false;
        /* 로비 채팅 위젯은 DOM 을 유지해 명단 갱신 시에도 입력 중인 텍스트·모바일 키보드 포커스가 끊기지 않게 한다 */
        var board = boardCfg();
        var chat = createChatBox(room, { height: 88, toggleLabel: board && board.chatLabel });
        var topSlot = E('div', 'lpr-lobby-head'), bodySlot = E('div', 'lpr-body'), chSlot = E('div', 'lpr-settings'), ftSlot = E('div', 'lpr-ft');
        lb.appendChild(topSlot); lb.appendChild(bodySlot); lb.appendChild(chSlot); lb.appendChild(chat.el); lb.appendChild(ftSlot);
        var dock = board && board.accessory(), anchor, lastOptions, emotes;
        if (board && boardGeneric()) root.classList.add('lpr-board');   /* 게임이 판 객체를 주면(오프로드) 일반 클래스를 붙이지 않는다 */
        var notice = board && E('div', 'lpr-lobby-status');
        if (board) {
            emotes = E('details','lpr-emotes'); var summary = E('summary', '', '☺  ' + board.reactions());
            emotes.appendChild(summary); emotes.appendChild(reactRow(room));
            root.addEventListener('pointerdown', function(e) { if (!emotes.contains(e.target)) emotes.open = false; });
            emotes.addEventListener('click', function(e) { if(e.target.closest('button')) { emotes.open = false; summary.focus(); } });
            emotes.addEventListener('keydown', function(e) { if(e.key === 'Escape') { emotes.open = false; summary.focus(); } });
        }
        if (dock && dock.parentNode) { anchor = D.createComment('room accessory'); dock.before(anchor); lb.appendChild(dock); }
        unreadChat = 0; if (H.hud) H.hud.refresh();
        function render() {
            var S = room.state(); if (!S) return;
            var keep = bodySlot.scrollTop;
            topSlot.innerHTML = ''; bodySlot.innerHTML = ''; ftSlot.innerHTML = '';
            /* 머리: 게임 · 코드 · 봉인 이모지 */
            var hd = E('div', 'lpr-hd');
            hd.appendChild(iconEl(S.gameId));
            hd.appendChild(E('div', 'lpr-gn', gname(S.gameId)));
            var cb = E('button', 'lpr-code', fmtCode(room.code)); cb.type = 'button'; cb.setAttribute('aria-label', t('code') + ' ' + room.code);
            cb.addEventListener('click', function () { copyText(room.inviteUrl()).then(function (ok) { toast(ok ? t('copied') : room.code); }); });
            hd.appendChild(cb);
            var sb = E('button', 'lpr-seal', room.seal || ''); sb.type = 'button'; sb.setAttribute('aria-label', t('sealHint'));
            sb.addEventListener('click', function () { toast(room.seal + ' · ' + t('sealHint'), 2400); });
            hd.appendChild(sb);
            topSlot.appendChild(hd);
            /* 도구: 초대 · QR · 상태 깃발 · ⋯ */
            var tools = E('div', 'lpr-tools');
            tools.appendChild(B('pri', '💬 ' + t('invite'), function () { openInvite(room); }));
            tools.appendChild(B('', '▦ QR', function () { openInvite(room, { qr: true }); }, 'QR'));
            var flags = E('span', 'lpr-flags');
            if (S.lock) flags.appendChild(E('span', null, '🔒'));
            if (S.appr) flags.appendChild(E('span', null, '✋'));
            if (S.pinReq) flags.appendChild(E('span', null, '🔑'));
            if (room._pinFlood && Date.now() < room._pinFlood) flags.appendChild(E('span', null, '⚠'));
            tools.appendChild(flags);
            tools.appendChild(E('span', 'sp'));
            tools.appendChild(B('', '⋯', function () { openRoom(room); }, room.isHost ? t('host') : t('leave')));
            topSlot.appendChild(tools);
            if (notice && room.isHost) topSlot.appendChild(notice);
            /* 몸통: 명단 + 선택 칸 */
            if (board) bodySlot.appendChild(E('h3', 'lpr-panel-title', board.roster() + '  ' + players(room).length + ' / ' + (board.seatLimit ? board.seatLimit(S) : S.max || 12)));
            bodySlot.appendChild(rosterEl(room, { groupRoster: board && board.groupRoster, specOpen: specOpen, onSpec: function (v) { specOpen = v; } }));
            if (keep) bodySlot.scrollTop = keep;
            // Presence updates should leave an open native selector alone.
            var signature = board && JSON.stringify([S.gameId, room.isHost, S.opts, room.roster().map(function (m) { return [m.p, m.r, m.pick || null]; })]);
            if (!board || signature !== lastOptions) {
                lastOptions = signature;
                var ch = S.gameId !== 'lobby' ? choicesEl(room) : null;
                var focusKey = chSlot.contains(D.activeElement) && D.activeElement.dataset.key;
                var expanded = !!chSlot.querySelector('details[open]');
                chSlot.replaceChildren();
                if (board) chSlot.appendChild(E('h3', 'lpr-panel-title', board.settings()));
                if (ch && board && board.arrangeOptions) board.arrangeOptions(ch, expanded);
                if (ch) chSlot.appendChild(ch);
                chSlot.hidden = !!board && boardGeneric() && !ch; root.classList.toggle('lpr-noset', chSlot.hidden);
                if (focusKey) Array.from(chSlot.querySelectorAll("select")).some(function(el){ if(el.dataset.key !== focusKey) return false; el.focus({preventScroll:true}); return true; });
            }
            /* 발: 리액션 · 준비/시작 */
            ftSlot.appendChild(emotes || reactRow(room));
            var me = room.roster().filter(function (m) { return m.p === room.me.pid; })[0] || {};
            var hint = E('div', 'lpr-hint');
            if (S.gameId === 'lobby') {
                if (room.isHost) ftSlot.appendChild(B('go wide', '🎮 ' + t('pickGame'), function () { openSwitch(room); }));
                else hint.textContent = '⏳ ' + t('pickingGame');
            } else if (room.isHost) {
                var g = gateInfo(room);
                var sbtn = B('go wide', '▶ ' + t('start'), function () { hostStart(room); });
                sbtn.disabled = !g.ok;
                if (g.need > 0) hint.textContent = '👥 ' + t('needN', { n: g.need });
                else if (!g.ok && !g.total) hint.textContent = '👥 ' + t('needN', { n: 1 });
                else if (!g.ok) hint.textContent = '⏳ ' + t('needReady', { a: g.ready, b: g.total });
                else if (g.total > 0) { hint.textContent = '✓ ' + t('allReady'); hint.style.color = '#6ef084'; }
                if (!g.ok && g.need === 0 && g.notReady.length && g.ready > 0 && blockSince && Date.now() - blockSince > 20000) {
                    var row = E('div', 'lpr-row');
                    row.appendChild(B('', '👀▶ ' + t('startAny'), function () { toWatch(room, g.notReady); setTimeout(function () { if (room.canStart()) hostStart(room); }, 250); }));
                    ftSlot.appendChild(row);
                }
                ftSlot.appendChild(sbtn);
            } else if (me.r === 'spec') {
                ftSlot.appendChild(B('wide', '🙋 ' + t('play'), function () { playReq(room); }));
            } else {
                var rd = !!me.rd;
                var rb = B((rd ? 'ok' : 'go') + ' wide', rd ? '✓ ' + t('readyOn') : t('ready'), function () { room.intent('ready', !rd); });
                rb.setAttribute('aria-pressed', rd ? 'true' : 'false');
                ftSlot.appendChild(rb);
                hint.textContent = '▶ ' + t('waitHost');
            }
            ftSlot.appendChild(hint);
            /* [+] CFG.lobbyNote(room) — 게임 고지 한 줄(예: 마작 '방장 기기가 패를 나눠요') */
            if (typeof CFG.lobbyNote === 'function') { try { var nt = CFG.lobbyNote(room); if (nt) ftSlot.appendChild(E('div', 'lpr-hint', String(nt))); } catch (_) {} }
        }
        render();
        (o.into || D.body).appendChild(root);
        var hdl = { el: root, refresh: render, onChat: function (m) { chat.append(m); }, remove: function () { if (anchor && anchor.parentNode) anchor.replaceWith(dock); root.remove(); if (H.lobby === hdl) H.lobby = null; } };
        H.lobby = hdl;
        emit('lobby');
        return hdl;
    }

    /* ── HUD 알약 ─────────────────────────────────────────────── */
    function mountHud(room) {
        room = room || cur;
        if (H.hud) H.hud.remove();
        injectCss();
        var b = shield(E('button', 'lpr-root lpr-hud')); b.type = 'button';
        /* [+] CFG.hudInto(자리 요소) — 게임 머리줄 안에 알약을 앉힌다 · CFG.hudPos {top,right,left,bottom} — 고정 위치 조정 */
        var into = null; try { into = typeof CFG.hudInto === 'function' ? CFG.hudInto() : CFG.hudInto; } catch (_) {}
        if (into && into.nodeType === 1) b.classList.add('inl');
        else if (CFG.hudPos) ['top', 'right', 'left', 'bottom'].forEach(function (k) { if (CFG.hudPos[k] != null) b.style[k] = CFG.hudPos[k]; });
        var c = E('span', 'c'), n = E('span', 'n'), u = E('span', 'u'), d = E('span', 'lpr-dot');
        b.appendChild(c); b.appendChild(n); b.appendChild(u); b.appendChild(d);
        b.addEventListener('click', function (e) { e.preventDefault(); openRoom(room); });
        var lvl = 0;
        function render() {
            if (!room.state()) return;
            c.textContent = fmtCode(room.code);
            n.textContent = '👥' + humans(room).length;
            u.textContent = unreadChat > 9 ? '9+' : String(unreadChat || '');
            u.classList.toggle('on', unreadChat > 0);
            d.className = 'lpr-dot' + (lvl === 1 ? ' warn' : lvl >= 2 ? ' bad' : '');
            b.setAttribute('aria-label', t('code') + ' ' + room.code + ', ' + humans(room).length);
            var playing = G.LpChrome && G.LpChrome.isPlaying && G.LpChrome.isPlaying();
            b.classList.toggle('mini', !!playing);
            b.style.display = (H.lobby || stripShown()) ? 'none' : '';
        }
        render();
        (into && into.nodeType === 1 ? into : D.body).appendChild(b);
        var hdl = { el: b, refresh: render, remove: function () { b.remove(); if (H.hud === hdl) H.hud = null; }, level: function (l) { lvl = l; render(); } };
        H.hud = hdl;
        return hdl;
    }

    /* ── 띠형 대기실 ───────────────────────────────────────────── */
    /* 띠가 화면에 보이는 동안엔 HUD 알약을 숨긴다(같은 정보 두 번 X). 게임이 설정 화면을 숨기거나 스크롤로 벗어나면 HUD 가 돌아온다 */
    function stripShown() {
        var w = H.strip && H.strip.el; if (!w || !w.isConnected) return false;
        var r = w.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom <= 0 || r.top >= G.innerHeight) return false;
        for (var n = w; n && n.nodeType === 1; n = n.parentElement) { var cs = getComputedStyle(n); if (cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; }
        return true;
    }
    function stripEl_() { var s = CFG.stripEl; try { return typeof s === 'function' ? s() : s; } catch (_) { return null; } }
    function strip(room, el) {
        room = room || cur;
        if (H.strip) H.strip.remove();
        injectCss();
        var host = el || stripEl_();
        var w = shield(E('div', 'lpr-root lpr-strip' + (host ? '' : ' fixed')));
        w.setAttribute('role', 'group'); w.setAttribute('aria-label', t('rooms'));
        function render() {
            if (!room.state()) return;
            w.innerHTML = '';
            var cb = E('button', 'c', fmtCode(room.code)); cb.type = 'button';
            cb.addEventListener('click', function () { openInvite(room); });
            w.appendChild(cb);
            var who = E('div', 'who'); who.setAttribute('role', 'button'); who.tabIndex = 0;
            var hs = humans(room);
            hs.slice(0, 8).forEach(function (m) { var s = E('span', m.c === 'off' ? 'off' : '', avOf(m.av)); s.title = m.n; who.appendChild(s); });
            who.appendChild(E('b', null, '👥' + hs.length + (hs.length > 8 ? '+' : '')));
            who.addEventListener('click', function () { openRoom(room); });
            w.appendChild(who);
            var ds = DS && DS.room === room ? DS : null;       /* 추첨 게임 계약(drawStrip) */
            if (room.isHost && ds) {
                if (ds.onAllow) {
                    var al = B(ds.allow ? 'on' : '', '✋', function () { try { ds.onAllow(); } catch (_) {} }, t('allowIn'));
                    al.setAttribute('aria-pressed', ds.allow ? 'true' : 'false'); al.setAttribute('data-k', 'allow'); w.appendChild(al);
                }
                if (ds.onFill) { var fb = B('', '👥', function () { try { ds.onFill(); } catch (_) {} }, t('fillIn')); fb.setAttribute('data-k', 'fill'); w.appendChild(fb); }
            } else if (!room.isHost) {
                var entry = ds && ds.onEntry ? (ds.allow ? function () { try { ds.onEntry(); } catch (_) {} } : null)
                    : (CFG.addMe ? function () { try { CFG.addMe(room); } catch (_) {} } : null);
                if (entry) { var eb = B('', '✋', entry, t('addMe')); eb.setAttribute('data-k', 'entry'); w.appendChild(eb); }
            }
            var inviteLabel = room.gameId==='bingo' ? t('invite')+' · QR' : t('invite');
            w.appendChild(B('pri', room.gameId==='bingo' ? inviteLabel : '💬', function () { openInvite(room); }, inviteLabel));
        }
        render();
        if (host) host.insertBefore(w, host.firstChild); else D.body.appendChild(w);
        var hdl = { el: w, room: room, refresh: render, remove: function () { w.remove(); if (H.strip === hdl) H.strip = null; } };
        H.strip = hdl;
        return hdl;
    }

    /* ── 추첨 게임 띠 (P3a 계약 — strip() 위에 추첨 버튼) ─────────────── */
    var DS = null;
    function drawStrip(o) {
        o = o || {};
        var room = o.room && !o.room._left ? o.room : null;
        if (!room) {
            DS = null;
            if (H.strip && (!cur || cur._left)) H.strip.remove(); else if (H.strip) H.strip.refresh();
            return null;
        }
        DS = { room: room, gameId: o.gameId || room.gameId, allow: o.allow !== false,
            onEntry: typeof o.onEntry === 'function' ? o.onEntry : null, onAllow: typeof o.onAllow === 'function' ? o.onAllow : null,
            onFill: typeof o.onFill === 'function' ? o.onFill : null };
        if (!cur || cur._left) bind(room);                  /* 게임이 직접 붙인 방도 공통 UI 가 맡는다 */
        if (cur !== room) return null;
        if (!H.strip || H.strip.room !== room || !H.strip.el.isConnected) strip(room);
        else H.strip.refresh();
        return H.strip;
    }

    /* ── 초대 시트 ─────────────────────────────────────────────── */
    function loadQr() {
        if (G.qrcode) return Promise.resolve(G.qrcode);
        return new Promise(function (res) {
            var s = D.createElement('script'); s.src = '/vendor/qrcode.js'; s.onload = function () { res(G.qrcode || null); }; s.onerror = function () { res(null); };
            D.head.appendChild(s);
        });
    }
    function openInvite(room, o) {
        room = room || cur; if (!room) return;
        o = o || {};
        var url = room.inviteUrl(), body = E('div', 'lpr-col'), isBingo = room.gameId==='bingo';
        if (isBingo) body.appendChild(E('div','lpr-mut lpr-code-label',t('code')));
        var big = E('div', 'lpr-bigcode', fmtCode(room.code)); body.appendChild(big);
        var seal = E('div', 'lpr-mut', room.seal || ''); seal.style.textAlign = 'center'; seal.style.fontSize = '18px'; body.appendChild(seal);
        // Keep the QR unobstructed, including immediately after sharing or copying.
        var statusTimer, initialSeal = seal.textContent;
        seal.setAttribute('role','status'); seal.setAttribute('aria-live','polite');
        function inviteNotice(msg) {
            clearTimeout(statusTimer);seal.textContent = msg;
            statusTimer = setTimeout(function () { seal.textContent = initialSeal; }, 2000);
        }
        function copied(ok) { if(ok)inviteNotice(t('copied')); else { li.focus();li.select(); } }
        var share = B('pri', '💬 ' + t('inviteMsg'), function () {
            var txt = t('shareTxt', { g: gname(room.gameId), c: fmtCode(room.code) });
            if (navigator.share) { navigator.share({ title: 'Lucky Please', text: txt, url: url }).catch(function (e) { if (!e || e.name !== 'AbortError') copyText(txt + '\n' + url).then(copied); }); }
            else copyText(txt + '\n' + url).then(copied);
        });
        share.setAttribute('data-focus', '');
        var shareActions = E('div', 'lpr-row');
        shareActions.appendChild(B('', t('friends'), function () {
            if (typeof G.lpOpenFriends === 'function') { s.close(); G.lpOpenFriends(); }
            else if (G.LpInviteButton && G.LpInviteButton.open) { s.close(); G.LpInviteButton.open(); }
            else toast(t('retry'));
        }));
        shareActions.appendChild(share);
        body.appendChild(shareActions);
        var lr = E('div', 'lpr-link'), li = E('input', 'lpr-in'); li.readOnly = true; li.value = url; li.setAttribute('aria-label', 'link');
        li.addEventListener('focus', function () { li.select(); });
        lr.appendChild(li); lr.appendChild(B('', t('copy'), function () { copyText(li.value).then(copied); }));
        body.appendChild(lr);
        var qr = E('div', 'lpr-qr');
        if (isBingo) body.insertBefore(qr,seal); else body.appendChild(qr);
        function paintQr(u) {
            qr.innerHTML = '';
            loadQr().then(function (q) {
                if (u!==url) return;
                if (q) {
                    try { var c = q(0, 'M'); c.addData(u); c.make(); qr.innerHTML = c.createSvgTag({ cellSize: 3, margin: 12, scalable: true }); var sv = qr.querySelector('svg'); if (sv) {sv.setAttribute('aria-label', 'QR'); return;} } catch (_) {}
                }
                qr.appendChild(B('', 'QR · '+t('retry'), function () { paintQr(url); }));
            });
        }
        paintQr(url);
        if (room.isHost && room.pin && room.state().pinReq) {
            var pr = E('div', 'lpr-mut', '🔑 ' + t('pinOnly', { p: room.pin }) + ' · ' + t('inviteOnlyHint')); pr.style.textAlign = 'center'; body.appendChild(pr);
        }
        if (room.isHost) {
            var rr = E('div', 'lpr-row');
            rr.appendChild(B('ghost', '🔄 ' + t('newLink'), function () { url = room.rotateLink() || room.inviteUrl(); li.value = url; paintQr(url); inviteNotice(t('linkNew')); }));
            body.appendChild(rr);
        }
        var s = sheet({ cls: 'lpr-invite-sheet'+(isBingo?' lpr-bingo-invite':''), title: '💬 ' + t('invite'), body: body });
        if (o.qr) setTimeout(function () { try { qr.scrollIntoView({ block: 'center' }); } catch (_) {} }, 60);
        return s;
    }

    /* ── 임대 안내(일반판) + 방장 활동 신호 ───────────────────────────── */
    function leaseUpdate() {
        var room = cur, root = H.lobby && H.lobby.el, slot = root && root.querySelector('.lpr-lobby-status'), el = slot && slot.querySelector('.lpr-lease'), st = null;
        if (room && slot && root.classList.contains('lpr-board') && hostPage() && hostPage() !== 'offroad' && room.isHost && kindOf(room.gameId) !== 'draw' && typeof room.lobbyStatus === 'function') {
            try { st = room.lobbyStatus(); } catch (_) { st = null; }
        }
        if (!st) { if (el) el.remove(); return; }
        if (!el) {
            el = E('div', 'lpr-lease'); el.appendChild(E('span'));
            var keep = B('', t('leaseKeep'), function () { try { room.hostAction(); } catch (_) {} }); el.appendChild(keep); slot.appendChild(el);
        }
        var warn = st.left <= 60000;
        el.firstChild.textContent = warn ? t('leaseWait', { n: Math.ceil(st.left / 1000) }) : t('leaseAway');
        el.lastChild.textContent = t('leaseKeep'); el.lastChild.style.display = warn ? '' : 'none';
        el.classList.toggle('warn', warn);
    }
    /* 신뢰된 조작만 방장 임대를 갱신한다(자동 하트비트·남의 입장·리액션은 세지 않는다). 오프로드 페이지는 자체 리스너가 있다 */
    function hostActivity(e) {
        try {
            if (!e.isTrusted || e.repeat) return;
            var r = cur; if (!r || pageGid() === 'offroad' || typeof r.hostAction !== 'function') return;
            r.hostAction();
        } catch (_) {}
    }
    D.addEventListener('pointerdown', hostActivity, true); D.addEventListener('keydown', hostActivity, true);

    /* ── 공개 대기실 목록(일반판) — 오프로드 인라인 구현(directoryUpdate·browse)의 일반화 ──────────────────
       채널: 공개 'lpr-dir-<gid>-v1' · 제목 검색 'lpr-dir-<gid>-v1-'+sha256hex('lpr-title-v1/<gid>/'+정규화제목.toLowerCase())
       카드 {topic,g,code,title,seats,max,at} · 서명 'lpr/list/1/'+canon(card) (room.listing) · 오프로드 페이지에서는 끈다 */
    function dirTidy(s) { return String(s || '').normalize('NFKC').trim().replace(/\s+/g, ' ').slice(0, 32); }
    function dirPublic(gid) { return 'lpr-dir-' + gid + '-v1'; }
    function dirTitleTopic(gid, title) {
        var data = new TextEncoder().encode('lpr-title-v1/' + gid + '/' + dirTidy(title).toLowerCase());
        return G.crypto.subtle.digest('SHA-256', data).then(function (h) {
            return dirPublic(gid) + '-' + Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        });
    }
    /* supabase 클라이언트 — 코어 공용(LpRooms.util.client) → window.getSupabase → 없으면 null(새로 만들지 않는다) */
    function dirClient() {
        try { var u = G.LpRooms && G.LpRooms.util; if (u && typeof u.client === 'function') { var c = u.client(); if (c) return c; } } catch (_) {}
        try { if (typeof G.getSupabase === 'function') return G.getSupabase() || null; } catch (_) {}
        return null;
    }
    function dirRelease(c, ch) { try { if (c && ch && c.removeChannel) { var p = c.removeChannel(ch); if (p && p.catch) p.catch(function () {}); } } catch (_) {} }
    var DP = { room: null, chan: null, topic: '', key: '', at: 0, ready: false, busy: false, epoch: 0, client: null };
    function dirUnhost() { DP.epoch++; var old = DP.chan, c = DP.client; DP.chan = null; DP.room = null; DP.key = DP.topic = ''; DP.ready = false; DP.busy = false; DP.client = null; dirRelease(c, old); }
    async function dirUpdate() {
        var r = cur, S = r && !r._left && r.state && r.state(), o = S && S.opts, gid = r && r.gameId;
        if (!S || !r.isHost || pageGid() === 'offroad' || gid === 'offroad' || gid === 'lobby' || !o || (o.access !== 'public' && o.access !== 'named') ||
            S.phase !== 'lobby' || S.lock || typeof r.listing !== 'function') { if (DP.room) dirUnhost(); return; }
        var max = S.roomMax || S.max || 12;
        var seats = (S.roster || []).filter(function (m) { return m.r !== 'bot' && (gid==='bingo' || m.r !== 'spec'); }).length;
        var title = dirTidy(o.title) || (o.access === 'public' ? dirTidy(gname(gid)) : '');
        if (seats >= max || seats < 1 || !title) { if (DP.room) dirUnhost(); return; }
        if (DP.busy) return;
        DP.busy = true; var epoch = DP.epoch;
        try {
            var topic = o.access === 'public' ? dirPublic(gid) : await dirTitleTopic(gid, o.title);
            if (epoch !== DP.epoch) return;
            if (DP.room !== r || DP.topic !== topic) {
                var c = dirClient(); if (!c) return;
                dirUnhost(); epoch = DP.epoch; DP.busy = true; DP.room = r; DP.topic = topic; DP.client = c;
                var ch = c.channel(topic, { config: { presence: { key: r.code } } }); DP.chan = ch;
                ch.subscribe(function (st) { if (ch !== DP.chan) return; DP.ready = st === 'SUBSCRIBED'; if (DP.ready) { DP.key = ''; setTimeout(dirUpdate, 0); } });
                return;
            }
            if (!DP.ready) return;
            if (gid==='bingo' && DP.key && Date.now()-DP.at<5000) return;
            var card = { topic: topic, g: gid, code: r.code, title: title, seats: seats, max: max };
            var key = JSON.stringify(card);
            if (key === DP.key && Date.now() - DP.at < 24000) return;
            card.at = Date.now();
            var packet = await r.listing(card);
            if (!packet || epoch !== DP.epoch) return;
            if (await DP.chan.track(packet) === 'ok') { DP.key = key; DP.at = Date.now(); }
        } catch (_) {} finally { if (epoch === DP.epoch) DP.busy = false; }
    }

    /* 🔍 대기실 찾기 시트 */
    function openBrowse(o) {
        o = o || {};
        if (!G.LpRooms) return null;
        if (mpGate()) return null;
        injectCss();
        var gid = o.gameId || CFG.gameId || pageGid();
        if (!gid || gid === 'lobby') return null;
        var body = E('div', 'lpr-col'), st = E('div', 'lpr-msg'), list = E('div', 'lpr-list lpr-dirlist'), s;
        st.setAttribute('role', 'status');
        var qrow = E('div', 'lpr-dirq'), qin = E('input', 'lpr-in');
        qin.type = 'text'; qin.maxLength = 32; qin.placeholder = t('findByTitle'); qin.setAttribute('aria-label', t('findByTitle')); qin.enterKeyHint = 'search';
        var br = { epoch: 0, chan: null, timer: 0, retryT: 0, ready: false, closed: false, client: null };
        function stop() { br.epoch++; clearInterval(br.timer); clearTimeout(br.retryT); br.retryT = 0; var ch = br.chan, c = br.client; br.chan = null; br.client = null; br.ready = false; dirRelease(c, ch); }
        function setSt(txt, err) { st.textContent = txt || ''; st.className = 'lpr-msg' + (err ? ' err' : ''); }
        function start(topic, attempt) {
            stop(); var epoch = br.epoch; attempt = attempt || 0;
            list.replaceChildren(); setSt(t('searching'));
            var retry = function () {
                if (br.retryT || epoch !== br.epoch || br.closed) return;
                br.retryT = setTimeout(function () { br.retryT = 0; if (epoch === br.epoch && !br.closed) start(topic, Math.min(attempt + 1, 4)); }, Math.min(20000, 1200 * Math.pow(2, attempt)));
            };
            var fail = function () { list.replaceChildren(); setSt(t('dirFail'), true); retry(); };
            Promise.resolve().then(function () { return G.LpRooms.ready ? G.LpRooms.ready().catch(function () {}) : null; }).then(function () {
                if (epoch !== br.epoch) return;
                var c = dirClient();
                if (!c) { setSt(t('network'), true); return; }
                var ch = c.channel(topic); br.chan = ch; br.client = c;
                ch.on('presence', { event: 'sync' }, function () { draw(); }).subscribe(function (stt) {
                    if (epoch !== br.epoch) return;
                    br.ready = stt === 'SUBSCRIBED';
                    if (br.ready) { clearTimeout(br.retryT); br.retryT = 0; draw(); }
                    else if (stt === 'CHANNEL_ERROR' || stt === 'TIMED_OUT' || stt === 'CLOSED') fail();
                });
                br.timer = setInterval(draw, 5500);
                async function draw() {
                    if (!br.ready || epoch !== br.epoch) return;
                    var u = G.LpRooms.util, seen = {}, rows = [], now = Date.now(), entries = [];
                    try { var ps = ch.presenceState(); Object.keys(ps).forEach(function (k) { entries = entries.concat(ps[k] || []); }); } catch (_) {}
                    /* 보안(RT-13): 앞 120개를 서명 확인 전에 자르면 먼저 들어온 쓰레기 항목이 진짜 방을 가린다 → 모양 검사를 통과한 후보 중에서 서명 확인 120번까지, 유효 방 50개까지 */
                    entries = entries.slice(0, 600);
                    var tried = 0;
                    for (var i = 0; i < entries.length && tried < 120 && rows.length < 50; i++) {
                        var e = entries[i], a = e && e.card;
                        if (!u || !a || typeof a !== 'object' || Object.keys(a).length > 8 || a.topic !== topic || a.g !== gid || typeof a.title !== 'string' || a.title.length > 32 ||
                            typeof a.code !== 'string' || a.code.length !== 6 || !Number.isFinite(a.at) || Math.abs(a.at - now) > 65000 || seen[a.code] ||
                            !Number.isInteger(a.seats) || !Number.isInteger(a.max) || a.max < 2 || a.max > (gid==='bingo'?100:64) || a.seats < 1 || a.seats >= a.max ||
                            !e.pk || typeof e.pk.sig !== 'string' || e.pk.sig.length > 95 || typeof e.pk.dh !== 'string' || e.pk.dh.length > 95) continue;
                        tried++;
                        try {
                            var f = await u.roomF(e.pk);
                            if (!Array.isArray(e.chain) || e.chain.length > 8 || JSON.stringify(e.chain).length > 16000 || u.codeOfF(f) !== a.code) continue;
                            var lk = await u.listingKey(a.code, e.pk, e.chain);
                            if (!lk || !(await u.verify(lk, 'lpr/list/1/' + u.canon(a), e.sig, true))) continue;
                            seen[a.code] = 1; rows.push({ a: a, fp: u.fpOfF(f) });
                        } catch (_) { continue; }
                    }
                    if (epoch !== br.epoch || br.closed) return;
                    rows.sort(function (x, y) { return y.a.seats - x.a.seats || (x.a.title < y.a.title ? -1 : x.a.title > y.a.title ? 1 : 0); });
                    list.replaceChildren.apply(list, rows.map(function (x) {
                        var a = x.a, row = E('div', 'lpr-m tap'); row.tabIndex = 0; row.setAttribute('role', 'button');
                        row.appendChild(iconEl(gid)); row.appendChild(E('span', 'lpr-mn', a.title));     /* 제목은 textContent 로만 */
                        row.appendChild(E('span', 'lpr-rtag host', a.seats + '/' + a.max));
                        var pick = function () { stop(); br.closed = true; if (s) s.close(); openJoin({ gameId: gid, code: a.code, sheet: true, inv: { fp: x.fp } }); };
                        row.addEventListener('click', pick); row.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') pick(); });
                        return row;
                    }));
                    setSt(rows.length ? '' : t('noRooms'));
                }
            }).catch(function () { if (epoch === br.epoch) fail(); });
        }
        var qgo = B('', '🔍 ' + t('findGo'), function () {
            var title = dirTidy(qin.value);
            if (!title) { start(dirPublic(gid)); return; }
            dirTitleTopic(gid, title).then(function (tp) { if (!br.closed) start(tp); });
        });
        qin.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); qgo.click(); } });
        qrow.appendChild(qin); qrow.appendChild(qgo);
        body.appendChild(st); body.appendChild(list); body.appendChild(qrow);
        var act = E('div', 'lpr-row');
        act.appendChild(B('go', '＋ ' + t('create'), function () { s.close(); openCreate({ gameId: gid }); }));
        act.appendChild(B('', '🔑 ' + t('joinCode'), function () { s.close(); openJoin({ gameId: gid }); }));
        body.appendChild(act);
        s = sheet({ cls: 'lpr-browse-sheet', title: '🔍 ' + t('findRooms'), icon: iconEl(gid), body: body, onClose: function () { br.closed = true; stop(); } });
        start(dirPublic(gid));
        return s;
    }

    /* 👥 같이 하기 시트 — 대기실 찾기 · 코드로 참가 · 방 만들기 (이미 방이면 방 시트) */
    function openHub(o) {
        o = o || {};
        if (!G.LpRooms) return null;
        if (cur) { openRoom(cur); return null; }
        injectCss();
        var gid = o.gameId || CFG.gameId || pageGid();
        if (!gid || gid === 'lobby') { openCreate({ pick: true }); return null; }
        var body = E('div', 'lpr-col'), s;
        body.appendChild(B('pri wide lpr-big', '🔍 ' + t('findRooms'), function () { s.close(); openBrowse({ gameId: gid }); }));
        body.appendChild(B('wide lpr-big', '🔑 ' + t('joinCode'), function () { s.close(); openJoin({ gameId: gid }); }));
        var mk = B('go wide lpr-big', '＋ ' + t('create'), function () { s.close(); openCreate({ gameId: gid }); });
        mk.setAttribute('data-focus', ''); body.appendChild(mk);
        s = sheet({ cls: 'lpr-hub-sheet', title: '👥 ' + t('rooms'), icon: iconEl(gid), body: body });
        return s;
    }

    /* ── 방 시트(HUD 탭) ───────────────────────────────────────── */
    /* 방장 도구 — 코어 공개 API(room.setPin · room.setApproval, 2026-09-30 추가)만 쓴다 */
    function setPin(room, on) { if (typeof room.setPin === 'function') room.setPin(on); }
    function setAppr(room, on) { if (typeof room.setApproval === 'function') room.setApproval(on); else room.approval(on); }
    function openRoom(room) {
        room = room || cur; if (!room) return;
        var wrap = E('div', 'lpr-col'), topBox = E('div', 'lpr-col'), botBox = E('div', 'lpr-col'), s;
        var chat = createChatBox(room, { height: 92 });
        wrap.appendChild(topBox); wrap.appendChild(chat.el); wrap.appendChild(botBox);
        chatOpen = true; unreadChat = 0; if (H.hud) H.hud.refresh();
        function render() {
            var S = room.state(); if (!S) return;
            topBox.innerHTML = ''; botBox.innerHTML = '';
            s && (s.title.textContent = fmtCode(room.code) + '  ' + (room.seal || ''));
            topBox.appendChild(rosterEl(room));
            /* [+] CFG.roomExtra(room, close) — 게임 전용 줄(턴제: 봇 자리 이어받기 · 내가 할게요 · 자리 넘기기 · 차단 풀기) */
            if (typeof CFG.roomExtra === 'function') { try { var ex = CFG.roomExtra(room, function () { if (s) s.close(); }); if (ex && ex.nodeType === 1) topBox.appendChild(ex); } catch (e) { if (G.console) console.error(e); } }
            var r1 = E('div', 'lpr-row');
            r1.appendChild(B('pri', '💬 ' + t('invite'), function () { openInvite(room); }));
            botBox.appendChild(r1);
            if (room.isHost) {
                var g = E('div', 'lpr-row'); g.style.flexWrap = 'wrap';
                function tg(icon, key, onv, fn) { var b = B(onv ? 'on' : '', icon + ' ' + t(key), function () { fn(!onv); setTimeout(render, 30); }); b.setAttribute('aria-pressed', onv ? 'true' : 'false'); b.style.flex = '1 1 30%'; return b; }
                g.appendChild(tg('🔒', 'lock', !!S.lock, function (v) { room.lock(v); }));
                g.appendChild(tg('✋', 'appr', !!S.appr, function (v) { setAppr(room, v); }));
                if(!(S.opts && S.opts.access))g.appendChild(tg('🔑', 'pin', !!S.pinReq, function (v) { setPin(room, v); if (v && room.pin) toast(t('pinOnly', { p: room.pin }), 2600); }));
                botBox.appendChild(g);
                /* 차단 목록 & 원클릭 차단 해제 */
                var bans = Array.isArray(S.bans) ? S.bans : [];
                if (bans.length) {
                    var bb = E('div', 'lpr-banbox');
                    bb.appendChild(E('div', 'lpr-bant', '⛔ ' + t('banList', { n: bans.length })));
                    bans.forEach(function (pid) {
                        var nm = (S.banInfo && S.banInfo[pid]) || pid.slice(0, 7);
                        var br = E('div', 'lpr-banrow');
                        br.appendChild(E('span', null, nm));
                        br.appendChild(B('', t('unban'), function () { room.unban(pid); setTimeout(render, 40); }));
                        bb.appendChild(br);
                    });
                    botBox.appendChild(bb);
                }
                var g2 = E('div', 'lpr-row'); g2.style.flexWrap = 'wrap';
                if (S.phase === 'playing') g2.appendChild(B('', '⏸ ' + t('pause'), function () { room.pause(); s.close(); }));
                if (S.phase === 'paused') g2.appendChild(B('', '▶ ' + t('resume'), function () { room.resume(); s.close(); }));
                if (S.phase !== 'lobby') g2.appendChild(B('', '⏹ ' + t('toLobby'), function () { room.toLobby(); s.close(); }));
                if (gameList(true).length) g2.appendChild(B('', '🎮 ' + t('switchG'), function () { s.close(); openSwitch(room); }));
                [].forEach.call(g2.children, function (b) { b.style.flex = '1 1 40%'; });
                if (g2.children.length) botBox.appendChild(g2);
                botBox.appendChild(B('danger wide', '✕ ' + t('closeRoom'), function () { confirmBox(t('closeQ'), { danger: true, ok: t('closeRoom') }).then(function (ok) { if (ok) { s.close(); room.close(); } }); }));
            } else {
                var me = room.roster().filter(function (m) { return m.p === room.me.pid; })[0] || {};
                var r2 = E('div', 'lpr-row');
                var noSw = CFG.watchInPlay === false && inPlay(room);   /* [+] 턴제: 판 중 역할 전환은 봇 자리 이어받기(roomExtra)로만 */
                if (me.r === 'spec') { if (!noSw) r2.appendChild(B('', '🙋 ' + t('play'), function () { playReq(room); s.close(); })); }
                else if (!noSw) r2.appendChild(B('', '👀 ' + t('watch'), function () { room.intent('role', 'watch'); s.close(); }));
                r2.appendChild(B('danger', '🚪 ' + t('leave'), function () { confirmBox(t('leaveQ'), { danger: true, ok: t('leave') }).then(function (ok) { if (ok) { s.close(); leaveReq(room); } }); }));
                botBox.appendChild(r2);
            }
        }
        s = sheet({ cls: 'lpr-manage-sheet', title: fmtCode(room.code), body: wrap, onClose: function () { chatOpen = false; off1(); off2(); off3(); off4(); } });
        var off1 = room.on('roster', function () { render(); }), off2 = room.on('pending', function () { render(); });
        var off3 = room.on('state', function () { render(); });
        var off4 = room.on('chat', function (m) { chat.append(m); });
        render();
        return s;
    }

    /* ── 배지(공정 추첨) + 검증 시트 ───────────────────────────────── */
    function decorateBadge(el, info) {
        if (!el) return;
        info = info || {};
        var k = info.kind || 'solo';
        el.textContent = k === 'verified' ? t('fairN', { n: info.n || 0 }) : k === 'seed' ? t('fairSeed') : k === 'mismatch' ? t('mismatch', { n: info.n || 0 }) : t('solo');
        if (!el.classList.contains('lpf-badge')) el.classList.add('lpf-badge', 'lpf-' + k);
        el.tabIndex = 0;
        if (!el._lprTap) {
            el._lprTap = true;
            var fn = function (e) { if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); e.stopPropagation(); verifySheet(el._lpfCert, el.getAttribute('data-kind')); };
            el.addEventListener('click', fn); el.addEventListener('keydown', fn);
            shield(el);
        }
    }
    function badge(el, info) {
        injectCss();
        if (G.LpFair && G.LpFair.badge && G.LpFair.badge._lprOrig) G.LpFair.badge._lprOrig(el, info);
        else if (G.LpFair && G.LpFair.badge) G.LpFair.badge(el, info);
        decorateBadge(el, info);
    }
    function hookFair() {
        var F = G.LpFair;
        if (!F || !F.badge || F.badge._lprOrig) return;
        var orig = F.badge;
        var wrapped = function (el, info) { orig(el, info); try { injectCss(); decorateBadge(el, info); } catch (_) {} };
        wrapped._lprOrig = orig;
        F.badge = wrapped;
    }
    function verifySheet(cert, kind) {
        var body = E('div', 'lpr-col');
        if (cert) {
            var names = {};
            if (cur) cur.roster().forEach(function (m) { names[m.p] = avOf(m.av) + ' ' + m.n; });
            var l = E('div', 'lpr-list');
            (cert.L || []).forEach(function (p) { var r = E('div', 'lpr-m'); r.appendChild(E('span', 'lpr-st', '✓')); r.firstChild.style.color = '#4CD964'; r.appendChild(E('span', 'lpr-mn', names[p] || p.slice(0, 7))); l.appendChild(r); });
            body.appendChild(l);
            var info = E('div', 'lpr-mut', '#' + cert.round + ' · seed ' + String(cert.hs || cert.C || '').slice(0, 8) + (cert.stats ? ' · ' + cert.stats.draws + '/' + (cert.stats.aborts || 0) : ''));
            info.style.textAlign = 'center'; info.style.fontFamily = 'ui-monospace,monospace'; body.appendChild(info);
            if (typeof CFG.replay === 'function') body.appendChild(B('wide', '↻ ' + t('replay'), function () { closeSheets(); try { CFG.replay(cert); } catch (_) {} }));
            if (G.LpFair && G.LpFair.cert) body.appendChild(B('pri wide', '🔗 ' + t('certCopy'), function () {
                G.LpFair.cert.encode(cert).then(function (s) { var u = location.origin + (G.LpGames && G.LpGames.path(cert.g) || location.pathname) + '#cert=' + s; return copyText(u); }).then(function (ok) { toast(ok ? t('copied') : '✗'); });
            }));
        } else body.appendChild(E('div', 'lpr-mut', kind === 'solo' ? t('solo') : t('fairT')));
        sheet({ title: '✓ ' + t('fairT'), body: body });
    }

    /* ── 방장 끊김 띠 · 일시정지 · 떠남 ───────────────────────────── */
    function band(level) {
        if (H.band) { H.band.remove(); H.band = null; }
        if (H.hud) H.hud.level(level || 0);
        if (!level) return;
        injectCss();
        var b = shield(E('div', 'lpr-root lpr-band' + (level >= 2 ? ' bad' : ''))); b.setAttribute('role', 'alert');
        b.appendChild(E('span', null, level === 1 ? '⏳ ' + t('hostCheck') : level === 2 ? '📡 ' + t('hostLost') : '⏳ ' + t('hostWait')));
        if (level >= 2) {
            b.appendChild(B('', t('waitBtn'), function () { b.remove(); H.band = null; }));
            b.appendChild(B('danger', t('leave'), function () { if (cur) leaveReq(cur); }));
        }
        D.body.appendChild(b); H.band = b;
    }
    function netBand(offline) {
        if (H.netBand) { H.netBand.remove(); H.netBand = null; }
        if (H.hud) H.hud.level(offline ? 2 : 0);
        if (!offline) return;
        injectCss();
        var b = shield(E('div', 'lpr-root lpr-band bad')); b.setAttribute('role', 'alert');
        b.appendChild(E('span', null, '📡 ' + t('netLost')));
        b.appendChild(B('', t('retry'), function () { if (cur && cur._nudge) cur._nudge(); }));
        D.body.appendChild(b); H.netBand = b;
    }
    var stopRecoveryRetry = null;
    function hideRecBar() {
        if (stopRecoveryRetry) { stopRecoveryRetry(); stopRecoveryRetry=null; }
        if (H.recBar) { H.recBar.remove(); H.recBar = null; }
    }
    function showRecBar(rec, auto) {
        hideRecBar();
        if (!rec || !rec.code || cur) return;
        injectCss();
        var b = shield(E('div', 'lpr-root lpr-recbar')); b.setAttribute('role', 'region'); b.setAttribute('aria-label', t('rejoinBanner'));
        b.appendChild(E('span', null, auto ? t('netLost') : '⚡ ' + (rec.gameId ? gname(rec.gameId) : t('rejoinBanner'))));
        b.appendChild(E('span', 'rc', fmtCode(rec.code)));
        var retryButton = B('pri', t('rejoin'), function () {
            if (auto) { recover(true); return; }
            hideRecBar();
            if (rec.inv && rec.inv.fp) saveInv({ code: rec.code, inv: rec.inv });
            var pg0 = pageGid();
            if (pg0 && rec.gameId && pg0 === rec.gameId) {
                G.LpRooms.resume({ steal: true }).then(function (r) { if (r) bind(r); else joinHere(rec.code, { inv: rec.inv, steal: true }); });
            } else if (rec.host && rec.gameId && G.LpGames && G.LpGames.url) {
                location.assign(G.LpGames.url(rec.gameId) + '?r=' + encodeURIComponent(rec.code));
            } else {
                route(rec.code, { inv: rec.inv }, statusCard());
            }
        });
        b.appendChild(retryButton);
        b.appendChild(B('ghost', '✕', function () { hideRecBar(); if (!auto && G.LpRooms && G.LpRooms.clearRecovery) G.LpRooms.clearRecovery(); }, t('cancel')));
        D.body.appendChild(b); H.recBar = b;
        if (!auto) return;
        var timer, attempt=0, running=false;
        function schedule(delay) {
            clearTimeout(timer);
            if (b.isConnected && !D.hidden && navigator.onLine!==false) timer=setTimeout(function(){recover(false);},delay+Math.random()*1500);
        }
        function wake() { if (!running) schedule(200); }
        async function recover(manual) {
            if (!b.isConnected || cur || running) return;
            clearTimeout(timer);
            if (!manual && (D.hidden || navigator.onLine===false || sheets.length)) { schedule(5000); return; }
            var saved=jparse(ssGet('lpr_active'),null) || G.LpRooms.recovery();
            if (!saved || saved.code!==rec.code) { hideRecBar(); return; }
            running=true; retryButton.disabled=true;
            try { var r=await G.LpRooms.resume({steal:manual}); if (r) { bind(r); return; } }
            catch (_) {}
            finally { running=false; retryButton.disabled=false; }
            schedule(Math.min(45000,3000*Math.pow(2,Math.min(attempt++,4))));
        }
        G.addEventListener('online',wake); D.addEventListener('visibilitychange',wake);
        stopRecoveryRetry=function(){clearTimeout(timer);G.removeEventListener('online',wake);D.removeEventListener('visibilitychange',wake);};
        schedule(2500);
    }
    function pauseOverlay(on) {
        if (H.pause) { H.pause.remove(); H.pause = null; }
        if (!on || !cur) return;
        var p = shield(E('div', 'lpr-root lpr-pause')); p.setAttribute('role', 'status');
        p.appendChild(E('div', null, '⏸ ' + t('paused')));
        if (cur.isHost) { var r = cur; p.appendChild(B('go', '▶ ' + t('resume'), function () { r.resume(); })); }
        D.body.appendChild(p); H.pause = p;
    }
    function teardownUI() {
        ['lobby', 'hud', 'strip'].forEach(function (k) { if (H[k]) H[k].remove(); });
        band(0); netBand(false); pauseOverlay(false);
        unreadChat = 0; chatOpen = false; wasNetOff = false;
        try { if (G.LpWakeLock && G.LpWakeLock.release) G.LpWakeLock.release(); } catch (_) {}
        closeSheets();
        roomBtnState();
    }
    function unbind() { if (roomAccounts) roomAccounts.stop(); roomAccounts = null; offs.forEach(function (f) { try { f(); } catch (_) {} }); offs = []; cur = null; dirUnhost(); }
    function leftCard(reason, ban) {
        if(reason==='lobby_idle'){
            var txt=offText('방장 응답이 없어 대기실이 종료됐습니다.','The waiting room closed because the host was inactive.','ホストから応答がないためルームを終了しました。','房主长时间没有响应，房间已关闭。');
            card('👋',txt,[B('pri',t('ok'),function(){if(H.card)H.card.remove();H.card=null;})]);say(txt);return;
        }
        var map = { kicked: ban ? 'banned' : 'kicked', host: 'closed', host_gone: 'hostGone', replaced: 'replaced' };
        var k = map[reason]; if (!k) return;
        card(reason === 'kicked' ? '🚪' : '👋', t(k), [B('', t('ok'), function () { if (H.card) H.card.remove(); H.card = null; }), B('pri', '🏠 ' + t('home'), goHome)]);
        say(t(k));
    }

    /* ── 방 붙이기 ─────────────────────────────────────────────── */
    function bindsHere(r) {
        var pg = pageGid(); if (!pg || !r) return false;
        return pg === 'lobby' ? r.gameId === 'lobby' : r.gameId === pg;
    }
    function layout(room) {
        if (CFG.lobby) return CFG.lobby;
        var gid = room.state() ? room.state().gameId : room.gameId;
        if (gid === 'lobby') return 'full';
        var ad = G.LpRooms.getAdapter && G.LpRooms.getAdapter();
        var kind = ad && ad.gameId === gid ? ad.kind : (reg(gid) && reg(gid).mp ? reg(gid).mp.kind : 'turn');
        return kind === 'draw' ? 'strip' : 'full';
    }
    var rafQ = 0;
    function refreshAll() {
        if (rafQ) return;
        rafQ = 1;
        var run = function () {
            if (!rafQ) return; rafQ = 0;
            ['lobby', 'hud', 'strip'].forEach(function (k) { if (H[k]) try { H[k].refresh(); } catch (e) { if (G.console) console.error(e); } });
            sheets.forEach(function (s) { if (s.refresh) s.refresh(); });
        };
        if (G.requestAnimationFrame) G.requestAnimationFrame(run);
        setTimeout(run, 80);
    }
    function onPhase(ph) {
        var room = cur; if (!room) return;
        var lay = layout(room);
        if (ph === 'lobby') {
            if (lay === 'full' && !H.lobby) mountLobby(room);
            if (lay === 'strip' && !H.strip) strip(room);
            blockSince = 0;
        } else {
            if (H.lobby) H.lobby.remove();
            if (H.strip && H.strip.el.classList.contains('fixed')) H.strip.remove();
            emit('play', ph);
        }
        try {
            if (G.LpWakeLock) {
                if (ph === 'playing' && G.LpWakeLock.acquire) G.LpWakeLock.acquire();
                else if (ph !== 'playing' && G.LpWakeLock.release) G.LpWakeLock.release();
            }
        } catch (_) {}
        pauseOverlay(ph === 'paused');
        if (CFG.hud !== false && !H.hud) mountHud(room);
        refreshAll();
    }
    function bind(room) {
        if (!room || cur === room) return;
        if (cur) { teardownUI(); unbind(); }
        hideRecBar();
        cur = room; bindAt = Date.now(); lastNames = {}; lastTurnN = -1; unreadChat = 0; wasNetOff = false;
        injectCss();
        roomAccounts = watchMemberCards(room);
        if (!roomAccounts && typeof G.lpGameSocialReady === 'function') G.lpGameSocialReady().then(function () {
            if (cur === room && !roomAccounts) roomAccounts = watchMemberCards(room);
        }).catch(function () {});
        room.roster().forEach(function (m) { lastNames[m.p] = m.n; });
        offs.push(room.on('roster', function (ros, d) {
            if (roomAccounts) roomAccounts.refresh();
            if (d && Date.now() - bindAt > 600) {
                (d.join || []).forEach(function (p) { var m = ros.filter(function (x) { return x.p === p; })[0]; if (m && p !== room.me.pid) say(t('joinedN', { n: m.n })); });
                (d.left || []).forEach(function (p) { if (lastNames[p]) say(t('leftN', { n: lastNames[p] })); });
            }
            ros.forEach(function (m) { lastNames[m.p] = m.n; });
            if (room.isHost && room.state().phase === 'lobby') { if (!room.canStart()) { if (!blockSince) blockSince = Date.now(); } else blockSince = 0; }
            refreshAll();
        }));
        offs.push(room.on('state', function (S) {
            if (S && S.turn && room.me.seat != null && S.turn.seat === room.me.seat && S.turn.n !== lastTurnN) { lastTurnN = S.turn.n; say(t('myTurn')); }
            if (H.lobby && S && S.phase === 'lobby' && layout(room) !== 'full') { H.lobby.remove(); strip(room); }
            refreshAll();
        }));
        offs.push(room.on('phase', function (ph) { onPhase(ph); }));
        offs.push(room.on('pending', function (list) { if (list && list.length) { say(t('askIn', { n: list[list.length - 1].n })); } refreshAll(); }));
        offs.push(room.on('pinflood', function (x) { room._pinFlood = x && x.until; toast('⚠ ' + t('pinFlood')); refreshAll(); }));
        offs.push(room.on('react', function (i, from) { floatReact(i, from); }));
        offs.push(room.on('chat', function (msg) {
            if (!msg) return;
            if (H.lobby && H.lobby.onChat) H.lobby.onChat(msg);
            if (!H.lobby && !chatOpen && msg.p !== room.me.pid) {
                unreadChat++;
                if (H.hud) H.hud.refresh();
                toast('💬 ' + (msg.n || '?') + ': ' + String(msg.txt || '').slice(0, 48), 2600);
            }
        }));
        offs.push(room.on('net', function (x) {
            var ok = !!(x && x.ok);
            if (!ok) { wasNetOff = true; netBand(true); }
            else { netBand(false); if (wasNetOff) { wasNetOff = false; toast('✓ ' + t('netBack'), 2000); } }
        }));
        offs.push(room.on('hostlost', function (x) { var l = x && x.level || 1; band(l); if (l >= 2) say(t('hostLost')); }));
        offs.push(room.on('hostback', function () { band(0); }));
        offs.push(room.on('takeover', function (x) {
            band(0);
            if (x && x.pid === room.me.pid) toast('👑 ' + t('meHost'), 2600);
            else { var m = room.roster().filter(function (y) { return y.p === (x && x.pid); })[0]; toast('👑 ' + t('takeover', { n: m ? m.n : '?' }), 2600); }
            refreshAll();
        }));
        offs.push(room.on('switch', function () { toast('🎮 ' + t('moving'), 1500); }));
        offs.push(room.on('kicked', function (x) { var r = room; teardownUI(); unbind(); leftCard('kicked', x && x.ban); emit('left', { reason: 'kicked', room: r }); }));
        offs.push(room.on('closed', function (x) { var r = room, why = x && x.reason; teardownUI(); unbind(); if (why !== 'left') leftCard(why); emit('left', { reason: why, room: r }); }));
        offs.push(room.on('detached', function () {
            if (cur !== room) return;
            var code = room.code;
            teardownUI(); unbind();
            card('🗂️', t('otherTab'), [B('', '🏠 ' + t('home'), goHome), B('pri', t('here'), function () { if (H.card) H.card.remove(); H.card = null; joinHere(code, { steal: true }); })]);
        }));
        roomBtnState();
        onPhase(room.state() ? room.state().phase : 'lobby');
        var anyShown = false;
        var iv = setInterval(function () {
            if (cur !== room) { clearInterval(iv); return; }
            if (D.visibilityState === 'hidden') return;
            if (H.hud) H.hud.refresh();
            /* 20초 넘게 시작이 막히면 [준비한 사람만 시작] 을 띄우려고 한 번 다시 그린다 */
            var late = !!(room.isHost && blockSince && Date.now() - blockSince > 20000);
            if (late !== anyShown) { anyShown = late; if (H.lobby) H.lobby.refresh(); }
        }, 700);
        offs.push(function () { clearInterval(iv); });
        /* [+] 일반판: 임대 안내 1초 갱신 · 공개 대기실 게시 5.5초 */
        var lv = setInterval(leaseUpdate, 1000), dv = setInterval(dirUpdate, 5500);
        offs.push(function () { clearInterval(lv); clearInterval(dv); });
        offs.push(room.on('state', function () { dirUpdate(); }));
        setTimeout(dirUpdate, 400);
        emit('room', room);
    }

    /* ── 게임 도크의 👥 버튼 (LpChrome 가 .lp-rooms-btn 을 도크로 옮긴다) ── */
    var roomBtn = null;
    function roomBtnState() { if (roomBtn) { roomBtn.classList.toggle('in', !!cur); roomBtn.setAttribute('aria-label', cur ? fmtCode(cur.code) : t('rooms')); } }
    function ensureRoomBtn() {
        if (roomBtn || !/^\/games\//.test(location.pathname)) return;
        var e0 = reg(pageGid()); if (!e0 || !e0.mp) return;          /* 멀티 없는 게임엔 👥 없음 */
        roomBtn = E('button', 'lp-rooms-btn', '👥'); roomBtn.type = 'button'; roomBtn.title = t('rooms');
        roomBtn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); if (cur) openRoom(cur); else entrySheet(); });
        roomBtnState();
        D.body.appendChild(roomBtn);
    }
    function entrySheet() {
        var gid = CFG.gameId || pageGid();
        if (gid === 'offroad') return openCreate({ gameId: gid });
        return openHub({ gameId: gid });
    }

    /* ── /lobby/ 허브 ─────────────────────────────────────────── */
    function hub(el) {
        injectCss();
        el.classList.add('lpr-root');
        el.innerHTML = '';
        var msg = E('div', 'lpr-msg'), extra = E('div', 'lpr-row');
        var ui = sheetUI(msg, null, extra);
        ui.choice = function (opts) { extra.innerHTML = ''; opts.forEach(function (op) { extra.appendChild(B('', op.label, function () { location.assign(op.url); })); }); };
        var h1 = E('h1', 'lpr-hubt', '👥 ' + t('rooms')); el.appendChild(h1);
        var ci = codeInput({ onFull: function (v, p, raw) { route(p ? raw : v, {}, ui); }, onEnter: function (v) { if (v.length >= 6) route(v, {}, ui); } });
        ci.input.removeAttribute('data-focus');
        el.appendChild(ci.el); el.appendChild(msg); el.appendChild(extra);
        var mk = B('go wide', '＋ ' + t('create'), function () { mk.style.display = 'none'; gw.style.display = ''; });
        el.appendChild(mk);
        var gw = E('div'); gw.style.display = 'none';
        gw.appendChild(gridEl({ withGather: true, onPick: function (id) { goCreate(id); } }));
        el.appendChild(gw);
        var rec = jparse(lsGet('lpr_recent'), []);
        if (Array.isArray(rec) && rec.length) {
            el.appendChild(E('div', 'lpr-mut lpr-rect', t('recent')));
            var list = E('div', 'lpr-list');
            rec.slice(0, 5).forEach(function (x) {
                if (!x || !x.code) return;
                var r = E('div', 'lpr-m tap'); r.tabIndex = 0; r.setAttribute('role', 'button');
                var dot = E('span', 'lpr-dot off'); dot.setAttribute('aria-label', t('off'));
                r.appendChild(iconEl(x.g)); r.appendChild(E('span', 'lpr-mn', gname(x.g) + (x.h ? ' · ' + x.h : '')));
                var c = E('span', 'lpr-code', fmtCode(x.code)); c.style.fontSize = '14px'; r.appendChild(c); r.appendChild(dot);
                var go = function () { route(x.code, {}, ui); };
                r.addEventListener('click', go); r.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
                list.appendChild(r);
                r._x = x; r._dot = dot;
            });
            el.appendChild(list);
            /* 살아있는지 점 — 보일 때 한 번, 2개씩 */
            var rows = [].slice.call(list.children), qi = 0;
            function next() {
                var r = rows[qi++]; if (!r) return;
                G.LpRooms.resolve(r._x.code).then(function (v) {
                    var alive = v && (v.kind === 'rooms' || v.kind === 'rooms-v1');
                    r._dot.className = 'lpr-dot' + (alive ? '' : ' off'); r._dot.setAttribute('aria-label', t(alive ? 'on' : 'off'));
                    r.setAttribute('data-alive', alive ? '1' : '0');
                }).catch(function () {}).then(next);
            }
            setTimeout(function () { next(); next(); }, 300);
        }
        return { el: el };
    }

    /* ── 부팅: URL 처리 → resume → 자동 참가 ─────────────────────────── */
    var bootP = null;
    function boot() {
        if (bootP) return bootP;
        bootP = (async function () {
            injectCss();
            hookFair();
            warmModeration();                       /* background only; never awaited, never blocks anonymous play */
            if (G.LpRooms && !G.LpRooms.UI) try { G.LpRooms.UI = G.LpRoomsUI; } catch (_) {}
            G.LpRooms.on('room', function (r) { if (bindsHere(r) && !r._left) bind(r); });
            G.LpRooms.on('left', function (x) { if (cur && x && x.code === cur.code && cur._left) { var r = cur; teardownUI(); unbind(); emit('left', { reason: x.reason, room: r }); } });
            var pg = pageGid(), href0 = G.__lprHref || location.href;
            /* 초대 fragment → sessionStorage, 주소창에서 지움 (§2.3) */
            var p = null;
            try { if (/[#&]k=/.test(href0) || /\/r\//.test(href0) || /[?&]r=/.test(href0)) p = G.LpRooms.parseInvite(href0); } catch (_) {}
            if (p && p.inv) saveInv(p);
            if (!G.__lprInviteHandoff && /#.*\bk=/.test(location.href) && G.history && history.replaceState) { try { history.replaceState(history.state, '', location.pathname + location.search); } catch (_) {} }
            if (!pg) {
                /* 홈 등에서도 튕겼던 진행 중인 방이 있으면 1탭 복귀 바를 띄운다 */
                var homeRec = G.LpRooms.recovery && G.LpRooms.recovery();
                if (homeRec && homeRec.code) setTimeout(function () { if (!cur) showRecBar(homeRec); }, 450);
                return null;
            }
            /* 게임 어댑터 대기열 — 게임 인라인 스크립트는 이 모듈보다 먼저 돈다:
               window.LpRoomsQ=(window.LpRoomsQ||[]); LpRoomsQ.push(function(LpRooms,UI){ LpRooms.adapter({...}); UI.config({...}); }) */
            /* [+] 콜백이 Promise 를 돌려주면(게임 어댑터가 커널 스크립트를 싣는 중) 자동 참가·resume 전에 기다린다(최대 8초) —
                   어댑터가 서기 전에 방에 붙으면 숨은 정보(view)·시작 게이트가 빠진 채 첫 방송이 나간다 */
            var qWait = [];
            var q0 = G.LpRoomsQ; G.LpRoomsQ = { push: function (fn) { try { var rv = fn(G.LpRooms, G.LpRoomsUI); if (rv && typeof rv.then === 'function') qWait.push(rv); } catch (e) { if (G.console) console.error(e); } } };
            if (q0 && q0.length) q0.forEach(function (fn) { G.LpRoomsQ.push(fn); });
            if (qWait.length) { var qw = qWait.map(function (x) { return x.then(null, function () {}); }); await Promise.race([Promise.all(qw), new Promise(function (r) { setTimeout(r, 8000); })]); }
            if (pg !== 'lobby') ensureRoomBtn();
            /* 허브 페이지 = '먼저 모이기' 방의 대기실. 다른 게임 방 코드면 방장이 wrong_game 으로 알려 주고 그 게임으로 간다 */
            if (pg === 'lobby' && !(G.LpRooms.getAdapter && G.LpRooms.getAdapter())) G.LpRooms.adapter({ gameId: 'lobby', kind: 'lobby', seats: null });
            if (CFG.auto === false) return null;
            if (/^\/r\//.test(location.pathname)) return null;      /* /r/CODE — 허브 페이지가 route() */
            /* 자동 참가·resume 은 한 곳만 — 게임 어댑터가 먼저 맡았으면(__lprBoot) 건너뛰고, 아니면 UI 가 맡았다고 표시 */
            if (G.__lprBoot && G.__lprBoot !== 'ui') return null;
            G.__lprBoot = 'ui';
            var room = null, act = jparse(ssGet('lpr_active'), null) || (G.LpRooms.recovery && G.LpRooms.recovery());
            /* 홈·허브에서는 '먼저 모이기' 방만 이어받는다 — 다른 게임 방은 1탭 복귀 바·최근 방으로 돌아간다 */
            var skipResume = (!pg || pg === 'lobby') && act && act.gameId && act.gameId !== 'lobby' && !/[?&]r=/.test(location.search);
            /* 게임 페이지에서는 '그 게임의 방'만 이어받는다(2026-11-26 버그: 루도 방을 열어 둔 탭에서 윷놀이로 가면 윷놀이 화면에
               루도 대기실이 떠서, 설정하고 시작을 누르면 루도로 넘어갔다). 방장이 게임을 바꾼 이동은 lpr_active.gameId 가 먼저 새 게임으로
               바뀌고 주소에 ?r=코드 가 붙어 오므로 여기 걸리지 않는다. 턴제 커널(lpRoomsTurn.boot)과 같은 규칙 — 방 기록은 지우지 않아
               원래 게임으로 돌아가면 그대로 이어진다 */
            if (!skipResume && pg && pg !== 'lobby' && act && act.gameId && act.gameId !== pg && act.gameId !== 'lobby') {
                var rq = null; try { rq = G.LpRooms.util.normCode(new URLSearchParams(location.search).get('r') || ''); } catch (_) {}
                if (!rq || rq !== act.code) skipResume = true;
            }
            var q = new URLSearchParams(location.search), code = G.LpRooms.util.normCode(q.get('r') || '');
            var explicitBingoAction = pg==='bingo' && !code && ['join','new'].indexOf(q.get('lpr'))>=0;
            if (!skipResume && !explicitBingoAction && !(pg==='bingo' && navigator.onLine===false)) { try { room = await G.LpRooms.resume(); } catch (_) {} }
            if (room) { bind(room); return room; }
            /* 자동 복귀하지 못한 진행 중 방(다른 게임 방이거나 일시 오프라인)이 남아 있으면 1탭 복귀 바 표시 */
            var remRec = jparse(ssGet('lpr_active'),null) || (G.LpRooms.recovery && G.LpRooms.recovery());
            if (pg==='bingo' && !explicitBingoAction && remRec && remRec.gameId==='bingo' && (!code || code===remRec.code)) {
                showRecBar(remRec,true); return null;
            }
            if (!explicitBingoAction && remRec && remRec.code && !/[?&]r=/.test(location.search)) setTimeout(function () { if (!cur) showRecBar(remRec); }, 400);
            if (pg==='bingo' && !code && q && q.get('lpr')==='join') {
                q.delete('lpr');
                try { history.replaceState(history.state,'',location.pathname+(q.toString()?'?'+q:'')); } catch (_) {}
                openJoin({gameId:pg,sheet:true}); return null;
            }
            if (q && q.get('lpr') === 'new') {
                try { q.delete('lpr'); history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '')); } catch (_) {}
                if (!code) { setTimeout(function () { openCreate({ gameId: CFG.gameId || pg }); }, 0); return null; }
            }
            if (code) {
                var joinOptions = {inv:p && p.code===code ? p.inv : undefined};
                if (G.LpRooms.profile.get().nick) return joinHere(code, joinOptions);
                return new Promise(function (res) {
                    var body = E('div', 'lpr-col'), prof = profEditor(), msg = E('div', 'lpr-msg'), extra = E('div', 'lpr-row');
                    var big = E('div', 'lpr-bigcode', fmtCode(code)); body.appendChild(big);
                    body.appendChild(prof.el);
                    var go = B('go wide', t('join'), function () { prof.save(); joinHere(code, joinOptions, ui).then(function (r) { if (r) { s.close(); res(r); } }); });
                    prof.input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing && e.keyCode!==229) { e.preventDefault(); go.click(); } });
                    body.appendChild(go); body.appendChild(msg); body.appendChild(extra);
                    var ui = sheetUI(msg, go, extra);
                    var s = sheet({ title: gname(pg === 'lobby' ? 'lobby' : pg), icon: iconEl(pg), body: body, dismiss: false, onClose: function () { res(cur); } });
                    prof.input.setAttribute('data-focus', '');
                });
            }
            return null;
        })().catch(function (e) { if (G.console) console.warn('[LpRoomsUI] boot', e); return null; });
        return bootP;
    }

    /* 언어 전환 → 다시 그리기 */
    D.addEventListener('lp:langchanged', function () { refreshAll(); roomBtnState(); });
    G.addEventListener('lp-chrome-change', function () { if (H.hud) H.hud.refresh(); });

    G.LpRoomsUI = {
        version: VER,
        config: function (o) {
            o = o || {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) CFG[k] = o[k];
            if (!cur) return;
            var ph = cur.state() && cur.state().phase;
            if (H.strip && (layout(cur) !== 'strip' || (o.stripEl && H.strip.el.classList.contains('fixed')))) H.strip.remove();
            if (ph === 'lobby') { if (H.lobby && layout(cur) !== 'full') H.lobby.remove(); onPhase(ph); }
            else refreshAll();
            /* [+] 알약 자리 설정이 바뀌면 다시 붙인다 */
            if (H.hud && ('hudInto' in o || 'hudPos' in o || o.hud === false)) { H.hud.remove(); if (CFG.hud !== false) mountHud(cur); }
        },
        ready: function () { return boot(); },
        room: function () { return cur; },
        on: on,
        openCreate: openCreate, openJoin: openJoin, openInvite: openInvite, openRoom: openRoom, openSwitch: openSwitch,
        openHub: openHub, openBrowse: openBrowse,
        mountLobby: mountLobby, mountHud: mountHud, strip: strip, drawStrip: drawStrip, badge: badge,
        confirm: confirmBox, sheet: sheet, toast: toast, say: say, t: t, lang: lang, avatars: AV.slice(),
        hub: hub,
        route: function (input, el) {
            injectCss();
            var m = E('div', 'lpr-msg'), ex = E('div', 'lpr-row');
            if (el) { el.appendChild(m); el.appendChild(ex); }
            var ui = sheetUI(m, null, ex);
            ui.choice = function (opts) { ex.innerHTML = ''; opts.forEach(function (op) { ex.appendChild(B('', op.label, function () { location.assign(op.url); })); }); };
            return route(input, { here: !/^\/r\//.test(location.pathname) }, ui);
        },
        _bind: bind
    };
    if (G.LpRooms) try { G.LpRooms.UI = G.LpRoomsUI; } catch (_) {}

    function start() { if (G.LpRooms) boot(); }
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
/* CHANGE LOG
   2026-09-30  P2 — 참가·대기실·HUD·초대·전환·허브·배지.
   2026-09-30  통합 수정(P3a 추첨 게임 계약, 하위 호환 추가만):
               [+] drawStrip({room, gameId, allow, onEntry, onAllow, onFill}) — strip() 위 추첨 버튼(방장 ✋허용·👥채우기, 게스트 ✋내 이름).
               [+] openJoin({code, gameId, inv, sheet}) — 온전한 코드 + 저장된 닉이면 시트 없이 바로 참가, inv 는 lpr_inv 로.
               [+] window.__lprBoot — UI 가 자동 참가·resume 을 맡으면 'ui', 게임이 먼저 맡았으면 UI 는 건너뜀(이중 참가 방지).
               방장 도구 PIN·승인은 코어 공개 API(room.setPin · room.setApproval)만 쓴다(room._H 직접 접근 제거).
   2026-09-30  통합 2차(턴제 커널 ↔ 공통 UI, 하위 호환 추가만): choices 의 label/title 함수(스프라이트 칩) · 값 표시 기본(ON/OFF·초) ·
               CFG setOpt/kick/play/leave/watchInPlay/roomExtra/lobbyNote/botName/createOpts/hudInto/hudPos/bots.can ·
               LpRoomsQ 콜백 Promise 대기 · 선택 칸 이름 두 줄 · 게스트 없는 시작 막힘 안내('1명 더 필요') · 떠난 방 재생 무시.
2026-12-03  배틀넷 일반화(오프로드 검증 시스템을 전 게임으로, 하위 호환 추가만): route ?g=<gid> 직행 · 초대 복원 · 방장 복귀 기다리기(waitForHost, 별칭 waitForOffroad) ·
               수동 코드 즉시 입장 — 전 게임 페이지 · openCreate 공개 범위/제목/PIN(lpr_access) · openHub · openBrowse(공개 대기실 목록·제목 검색) ·
               방장 게시(room.listing, lpr-dir-<gid>-v1) · lobbyBoard 기본값 = 일반 배틀넷 판(.lpr-board) · 임대 안내(room.lobbyStatus) · 방장 활동 신호(room.hostAction).
*/
