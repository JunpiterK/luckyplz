/* =====================================================================
   lpGames.js — 게임 레지스트리 단일 원천 (LuckyPlz Rooms v2, P1)
   설계: docs/multiplayer/DESIGN.md §5 · §6.6 · §12
   새 게임 = 아래 LP_GAMES 에 한 줄. lpRoom.js 의 _validGames/_LP_PICKER_GAMES, lpMultiplayer.js GAMES,
   lpInvite*.js _humanGame 은 P6 에서 이 표를 읽게 바뀐다(지금은 아무 페이지도 이 파일을 로드하지 않는다).

   ── API 동결 (2026-09-30, "rooms-v2: API freeze") ─────────────────────
   declare global { interface Window { LP_GAMES: GameEntry[]; LpGames: LpGames } }

   type MpVer = 'v1' | 'v2' | 'off';
   interface MpSpec {
     kind: 'draw' | 'turn' | 'realtime' | 'db' | 'race' | 'lobby';
     v: MpVer;                 // 기능 플래그 — 전부 'v1'(기존 방식) 또는 'off'(멀티 없음·예정)로 시작. 게임이 옮겨 가면 'v2'
     v1: boolean;              // 기존(v1) 멀티 구현이 있는가 — 롤백 가능 여부
     adapter: string;          // 'draw' | 'draw-tick' | 'draw-session' | 'turn' | 'realtime' | 'szx' | 'qlive' | 'race' | 'lobby'
     seats: [number, number] | null;   // [최소, 최대] 좌석, null = 좌석 없음
     max: number;              // 방장과 관전자를 포함한 게임별 정원
     lateJoin: 'anytime' | 'nextRound' | 'takeBot' | 'spectate';
     migr: boolean;            // 플레이 중 방장 자동 승계 허용(숨은 정보 없음). 대기실·결과는 항상 허용
     hidden: boolean;          // 숨은 정보(손패·체인 비밀)
     trust: 'A' | 'B';         // 신뢰 단계(§3) — Phase B 는 채널 lprp-*
     choices?: { picks?: {key:string, options?:string[], unique?:boolean, botYield?:boolean}[],
                 options?: {key:string, values:any[], def:any}[] };   // 대기실 선택 스키마(어댑터가 덮어쓸 수 있음)
     later?: boolean;          // 멀티 예정(시드화 필요 등) — mp() 목록에서 제외
     follow: FollowSpec;       // [필수] 친구 '따라가기' 기준 — 아래 FOLLOW 표. 빠지면 LpGames.followIssues() 가 잡고 테스트가 실패한다
   }
   // 친구 따라가기(2026-12-05): "친구가 이 게임 방에 있을 때, 지금 따라 들어가는 게 의미가 있는가"를 게임마다 정한다.
   // 결과(모드) = 'play' 자리에 앉아 같이 한다 · 'bot' 봇 자리를 이어받는다 · 'watch' 관전한다 · 'next' 지금 판을 보며 다음 판에 낀다 · null 불가
   // 공통 전제(코어 Room._followMode): 공개 방 · 잠금/승인/PIN 없음 · 정원 여유 · 방장 연결 정상. 'starting'(카운트다운)은 항상 불가.
   interface FollowSpec {
     lobbyFull: 'watch'|'off'; // 대기실인데 앉을 자리가 없을 때
     live: 'bot'|'watch'|'next'|'off';   // 판이 진행 중일 때
     liveElse: 'watch'|'off';  // live:'bot' 인데 이어받을 봇 자리가 없을 때
     nextWithin: number;       // live:'next' — 판이 이 초 이내로 남았을 때만(0 = 언제든). remain() 필요
     result: 'play'|'off';     // 결과 화면 + 자리 있음
     resultFull: 'watch'|'off';// 결과 화면 + 자리 없음
     botYield: boolean;        // 대기실·결과에서 봇 자리를 사람에게 내주는가(턴 커널 _norm)
     busy?: (game) => boolean; // 방 phase 가 계속 'lobby' 인 게임(추첨류)에서 '진행 중'을 가르는 판정
     remain?: (game, clock) => number|null;   // 이번 판 남은 ms
     off?: string;             // 따라가기를 아예 지원하지 않는 이유(레거시 채널 등)
     why: string;              // 이 기준의 근거 한 줄 — 새 게임은 반드시 적는다
   }
   interface GameEntry {
     id: string; path: string; cat: 'random'|'draw'|'arcade'|'mission'|'board'|'hub';
     icon: string;             // /assets/tiles/toy-<id>.webp
     name: {[lang:string]: string};   // ko en ja es pt zh de fr ru ar hi th id vi tr (gb→en). 빠진 언어는 en 으로
     mp: MpSpec | null;        // null = 멀티 없음
   }
   interface LpGames {
     version: string;
     all(): GameEntry[];
     get(id:string): GameEntry | null;
     has(id:string): boolean;
     mp(ver?: MpVer): GameEntry[];            // 인자 없음 = 멀티 가능(유효 v ≠ 'off', later 아님), 있으면 그 버전만
     v(id:string): MpVer;                     // 유효 버전 — 우선순위: 링크 ?rooms=v1|v2 > 이 탭 고정(sessionStorage lpr_v2='1',
                                              //   ?rooms=v2 를 본 탭) > 개인 localStorage.lpRoomsV('1'|'2'|'v1'|'v2') > 표(mp.v)
                                              //   v1 강제는 mp.v1 없으면 'off', v2 강제는 later 게임이면 표 값. mp=null 은 항상 'off'
     override(): { v: 'v1' | 'v2', src: 'query' | 'tab' | 'storage' } | null;   // [+] 지금 걸린 오버라이드(없으면 null)
     name(id:string, lang?:string): string;   // lang 생략 = localStorage.luckyplz_lang
     path(id:string): string | null;
     url(id:string, code?:string): string | null;   // 방 이동 경로 '/games/<id>/?r=<code>' — 표에 없는 id 는 null(오픈 리다이렉트 방지)
     cats(): string[];
     isId(s:any): boolean;                    // 형식 검사 /^[a-z0-9-]{1,32}$/ + 등록 여부
   }
   ===================================================================== */
(function (G) {
    'use strict';
    if (G.LpGames && G.LpGames.version) return;

    var T = function (id) { return '/assets/tiles/toy-' + id + '.webp?v=' + (id === 'offroad' ? 'dirtjump1' : 'felt1'); };   /* 다시 그린 타일은 버전을 따로(홈 TOY_VER_ID 와 같게) */
    /* 이름 표 — 홈(public/index.html) I18N 에서 추출(2026-09-30). 빠진 언어는 en 폴백 */
    var N = {
        'roulette': {ko:'룰렛',en:'Roulette',ja:'ルーレット',es:'Ruleta',pt:'Roleta',zh:'轮盘',de:'Roulette',fr:'Roulette',ru:'Рулетка',ar:'روليت',hi:'रूलेट',th:'รูเล็ต',id:'Roulette',vi:'Vòng quay',tr:'Rulet'},
        'car-racing': {ko:'카레이싱',en:'Car Racing',ja:'カーレース',es:'Carrera',pt:'Corrida',zh:'赛车',de:'Rennen',fr:'Course',ru:'Гонки',ar:'سباق',hi:'कार रेस',th:'แข่งรถ',id:'Balap',vi:'Đua Xe',tr:'Yarış'},
        'glory-racing': {ko:'브롤 런',en:'Brawl Run',ja:'ブロールラン',es:'Brawl Run',pt:'Brawl Run',zh:'混战跑酷',de:'Brawl Run',fr:'Brawl Run',ru:'Brawl Run',ar:'براول ران',hi:'ब्रॉल रन',th:'บรอลล์ รัน',id:'Brawl Run',vi:'Brawl Run',tr:'Brawl Run'},
        'dice': {ko:'주사위',en:'Dice Battle',ja:'サイコロ',es:'Dados',pt:'Dados',zh:'骰子',de:'Würfel',fr:'Dés',ru:'Кубики',ar:'نرد',hi:'पासा',th:'เต๋า',id:'Dadu',vi:'Xúc xắc',tr:'Zar'},
        'ladder': {ko:'사다리',en:'Ladder',ja:'あみだくじ',es:'Escalera',pt:'Escada',zh:'梯子',de:'Leiter',fr:'Échelle',ru:'Лестница',ar:'سلم',hi:'सीढ़ी',th:'บันได',id:'Tangga',vi:'Thang',tr:'Merdiven'},
        'bingo': {ko:'빙고',en:'Bingo',ja:'ビンゴ',es:'Bingo',pt:'Bingo',zh:'宾果',de:'Bingo',fr:'Bingo',ru:'Бинго',ar:'بينغو',hi:'बिंगो',th:'บิงโก',id:'Bingo',vi:'Bingo',tr:'Bingo'},
        'team': {ko:'팀 뽑기',en:'Team Picker',ja:'チーム分け',es:'Equipos',pt:'Times',zh:'分队抽签',de:'Team-Los',fr:'Équipes',ru:'Жеребьёвка',ar:'قرعة الفرق',hi:'टीम चुनाव',th:'จับทีม',id:'Undi Tim',vi:'Bốc Thăm Đội',tr:'Takım Çekilişi'},
        'balloon': {ko:'풍선 룰렛',en:'Balloon Pop',ja:'風船ルーレット',es:'Revienta Globos',pt:'Estoura Balão',zh:'气球轮盘',de:'Ballon-Knall',fr:'Ballon Boum',ru:'Шар-рулетка',ar:'بالون بوم',hi:'गुब्बारा धमाका',th:'ลูกโป่งแตก',id:'Balon Dor',vi:'Bóng Nổ',tr:'Balon Patlat'},
        'lots': {ko:'긁는 제비뽑기',en:'Scratch Lots',ja:'スクラッチくじ',es:'Sorteo para rascar',pt:'Sorteio de raspar',zh:'刮刮签',de:'Rubbel-Lose',fr:'Tirage à gratter',ru:'Жребий-скретч',ar:'قرعة الكشط',hi:'खुरच पर्ची',th:'จับฉลากขูด',id:'Undian Gosok',vi:'Bốc thăm cào',tr:'Kazı Kura'},
        'lotto': {ko:'로또 추첨',en:'Lotto Draw',ja:'ロト抽選',es:'Lotería',pt:'Loteria',zh:'乐透抽奖',de:'Lottoziehung',fr:'Tirage Loto',ru:'Лотерея',ar:'سحب',hi:'लॉटो',th:'ลอตโต',id:'Undian',vi:'Xổ số',tr:'Çekiliş'},
        'lucky-merge': {ko:'행성 키우기',en:'Planet Merge'},
        'dodge': {ko:'스페이스-Z',en:'Space-Z',ja:'スペースZ',es:'Space-Z',pt:'Space-Z',zh:'太空-Z',de:'Space-Z',fr:'Space-Z',ru:'Спейс-Z',ar:'سبيس-Z',hi:'स्पेस-Z',th:'สเปซ-Z',id:'Space-Z',vi:'Space-Z',tr:'Space-Z'},
        'tetris': {ko:'테트로미노 쌓기',en:'Tetromino Stack'},
        'starship-lander': {ko:'로켓 착륙',en:'Rocket Lander'},
        'brick': {ko:'벽돌깨기',en:'Brick Breaker',ja:'ブロック崩し',zh:'打砖块',fr:'Casse-briques'},
        'snake': {ko:'냠냠 애벌레',en:'Munchy Caterpillar',ja:'もぐもぐあおむし',zh:'萌萌毛毛虫',es:'Oruguita Glotona',pt:'Lagartinha Gulosa'},
        'pacman': {ko:'닷 러너',en:'Dot Runner'},
        'burger': {ko:'버거 셰프',en:'Burger Chef'},
        'quiz': {ko:'라이브 퀴즈',en:'Live Quiz'},
        'orbit': {ko:'델타-브이',en:'Delta-V',ja:'デルタV'},
        'frontier': {ko:'은하 개척',en:'Galaxy Frontier',ja:'銀河開拓',zh:'银河开拓',es:'Frontera Galáctica',pt:'Fronteira Galáctica'},
        'frontier-war': {ko:'링크 워',en:'Link War',ja:'リンクウォー',zh:'链路战',es:'Guerra de Enlaces',pt:'Guerra de Elos'},
        'bubble': {ko:'버블 버스트',en:'Bubble Burst',ja:'バブルバースト',es:'Revienta Burbujas',pt:'Estoura Bolhas',zh:'泡泡爆破',de:'Bubble Burst',fr:'Éclate-Bulles',ru:'Лопай пузыри',ar:'انفجار الفقاعات',hi:'बबल बर्स्ट',th:'บับเบิลเบิสต์',id:'Bubble Burst',vi:'Bắn Bong Bóng',tr:'Balon Patlat'},
        'gummy': {ko:'구미 체인',en:'Gummy Chain',ja:'グミチェイン',es:'Gummy Chain',pt:'Gummy Chain',zh:'软糖连锁',de:'Gummy Chain',fr:'Gummy Chain',ru:'Мармеладная цепь',ar:'سلسلة الجيلي',hi:'गमी चेन',th:'กัมมี่เชน',id:'Gummy Chain',vi:'Gummy Chain',tr:'Gummy Chain'},
        'kaboomoon': {ko:'카붐문',en:'Kaboomoon',ja:'カブームーン',es:'Kaboomoon',pt:'Kaboomoon',zh:'Kaboomoon',de:'Kaboomoon',fr:'Kaboomoon',ru:'Kaboomoon',ar:'Kaboomoon',hi:'Kaboomoon',th:'Kaboomoon',id:'Kaboomoon',vi:'Kaboomoon',tr:'Kaboomoon'},
        'offroad': {ko:'방구차 레이스',en:'Nitro Off Road',ja:'ニトロオフロード',es:'Nitro Off Road',pt:'Nitro Off Road',zh:'氮气越野车',de:'Nitro Off Road',fr:'Nitro Off Road',ru:'Нитро Офф-Роуд',ar:'نيترو أوف رود',hi:'नाइट्रो ऑफ रोड',th:'ไนโตร ออฟโรด',id:'Nitro Off Road',vi:'Đua Xe Địa Hình',tr:'Nitro Off Road'},
        'yut': {ko:'윷놀이',en:'Yut Nori',ja:'ユンノリ',es:'Yut Nori',pt:'Yut Nori',zh:'尤茨游戏',de:'Yut Nori',fr:'Yut Nori',ru:'Yut Nori',ar:'Yut Nori',hi:'Yut Nori',th:'Yut Nori',id:'Yut Nori',vi:'Yut Nori',tr:'Yut Nori'},
        'ludo': {ko:'루도',en:'Ludo',ja:'ルドー',es:'Ludo',pt:'Ludo',zh:'鲁多棋',de:'Ludo',fr:'Ludo',ru:'Лудо',ar:'لودو',hi:'लूडो',th:'ลูโด',id:'Ludo',vi:'Ludo',tr:'Ludo'},
        'reversi': {ko:'리버시',en:'Reversi',ja:'リバーシ',es:'Reversi',pt:'Reversi',zh:'黑白棋',de:'Reversi',fr:'Reversi',ru:'Реверси',ar:'ريفيرسي',hi:'रिवर्सी',th:'รีเวอร์ซี',id:'Reversi',vi:'Cờ lật',tr:'Reversi'},
        'prism-hex': {ko:'프리즘 헥스',en:'Prism Hex',ja:'プリズムヘックス',es:'Prism Hex',pt:'Prism Hex',zh:'棱镜六角棋',de:'Prism Hex',fr:'Prism Hex',ru:'Призм Хекс',ar:'بريزم هكس',hi:'प्रिज़्म हेक्स',th:'พริซึม เฮ็กซ์',id:'Prism Hex',vi:'Prism Hex',tr:'Prism Hex'},
        'mahjong-tw': {ko:'대만 마작',en:'Taiwanese Mahjong',ja:'台湾麻雀',es:'Mahjong Taiwanés',pt:'Mahjong Taiwanês',zh:'台灣麻將',de:'Taiwan-Mahjong',fr:'Mahjong taïwanais',ru:'Тайваньский маджонг',ar:'ماجونغ تايواني',hi:'ताइवानी माहजोंग',th:'ไพ่นกกระจอกไต้หวัน',id:'Mahjong Taiwan',vi:'Mạt chược Đài Loan',tr:'Tayvan Mahjong'},
        'mahjong-solitaire': {ko:'마작 솔리테어',en:'Mahjong Solitaire',ja:'麻雀ソリティア',es:'Mahjong Solitario',pt:'Paciência Mahjong',zh:'麻将接龙',de:'Mahjong Solitär',fr:'Mahjong Solitaire',ru:'Маджонг пасьянс',ar:'ماجونغ سوليتير',hi:'माहजोंग सॉलिटेयर',th:'มาจองโซลิแทร์',id:'Mahjong Solitaire',vi:'Mạt chược xếp cặp',tr:'Mahjong Solitaire'},
        'yacht': {ko:'요트 다이스',en:'Yacht Dice',ja:'ヨットダイス',es:'Yacht Dice',pt:'Yacht Dice',zh:'快艇骰子',de:'Yacht Dice',fr:'Yacht Dice',ru:'Яхт Дайс',ar:'يخت دايس',hi:'यॉट डाइस',th:'ยอทช์ไดซ์',id:'Yacht Dice',vi:'Yacht Dice',tr:'Yacht Dice'},
        'omok': {ko:'오목',en:'Gomoku',ja:'五目並べ',es:'Gomoku',pt:'Gomoku',zh:'五子棋',de:'Gomoku',fr:'Gomoku',ru:'Гомоку',ar:'غوموكو',hi:'गोमोकू',th:'โกะโมะกุ',id:'Gomoku',vi:'Cờ caro',tr:'Gomoku'},
        'janggi': {ko:'장기',en:'Janggi & Xiangqi',ja:'チャンギ・シャンチー',es:'Janggi y Xiangqi',pt:'Janggi e Xiangqi',zh:'象棋',de:'Janggi & Xiangqi',fr:'Janggi & Xiangqi',ru:'Чанги и сянци',ar:'جانغي وشيانغتشي',hi:'जांगी और शियांगची',th:'จังกีและเซียงฉี',id:'Janggi & Xiangqi',vi:'Janggi & Cờ tướng',tr:'Janggi ve Xiangqi'},
        'mystery': {ko:'10분 사건부',en:'Ten-Minute Casebook',ja:'10分事件簿',es:'Expediente de diez minutos',pt:'Caderno de dez minutos',zh:'十分钟案卷',de:'Zehn-Minuten-Fall',fr:'Dossier en dix minutes',ru:'Дело на десять минут',ar:'ملف الدقائق العشر',hi:'दस मिनट का केस',th:'แฟ้มคดีสิบนาที',id:'Berkas sepuluh menit',vi:'Hồ sơ mười phút',tr:'On dakikalık dosya'},
        'lobby': {ko:'먼저 모이기',en:'Gather first',ja:'先に集合',es:'Reunirse primero',pt:'Reunir primeiro',zh:'先集合',de:'Erst sammeln',fr:'Se réunir d\'abord',ru:'Сначала собраться',ar:'التجمع أولاً',hi:'पहले इकट्ठा हों',th:'รวมตัวก่อน',id:'Kumpul dulu',vi:'Tập hợp trước',tr:'Önce toplan'}
    };
    /* mp 약식 생성기 — 기본값: 좌석 없음·정원 12·늦참 언제든·승계 가능·숨은 정보 없음·신뢰 A */
    function mp(kind, v, o) {
        o = o || {};
        return { kind: kind, v: v, v1: !!o.v1, adapter: o.adapter || kind, seats: o.seats || null, max: o.max || 12,
            lateJoin: o.late || 'anytime', migr: o.migr !== false, hidden: !!o.hidden, trust: 'A',
            choices: o.choices || undefined, later: !!o.later, follow: o.follow || null };
    }
    /* ── 친구 따라가기 기준 (2026-12-05) ─────────────────────────────────────────
       새 멀티 게임은 아래 묶음 중 하나를 고르거나 fl({...}) 로 직접 적는다. 기준 없이 등록하면 followIssues() 에 걸린다.
       판단 질문: ① 늦게 온 사람이 앉을 수 있나 ② 못 앉으면 볼 게 있나(관전 화면·숨은 정보) ③ 다음 판까지 얼마나 기다리나 */
    function fl(o) {
        return { lobbyFull: o.lobbyFull || 'off', live: o.live || 'off', liveElse: o.liveElse || 'off', nextWithin: o.nextWithin || 0,
            result: o.result || 'play', resultFull: o.resultFull || 'off', botYield: !!o.botYield,
            busy: o.busy || null, remain: o.remain || null, off: o.off || null, why: o.why || '' };
    }
    function raceRemain(g, clock) { return g && g.st === 'run' && g.t0 && g.dur ? g.t0 + g.dur - clock : null; }
    var FOLLOW = {
        /* 추첨: 좌석이 없고 방은 늘 대기실 단계. 늦게 와도 인증된 결과를 같은 시각으로 이어 본다 → 언제든 같이 보기 */
        draw: fl({ why: '좌석 없음 · 진행 중에 와도 같은 추첨을 이어 본다 — 언제든 같이 보기' }),
        /* 빙고: 카드는 시작할 때 있던 사람만 받는다 → 진행 중에는 관전(카드는 다음 판) */
        bingo: fl({ live: 'watch', busy: function (g) { return !!(g && g.run && !g.run.end); },
            why: '카드는 시작 때 확정 — 진행 중에는 호출만 같이 보고 다음 판에 카드를 받는다' }),
        /* 풍선: 한 판이 1~3분. 진행 중에는 보다가 다음 판에 낀다(기다리는 사람이 있으면 대기실로 돌아간다) */
        round: fl({ live: 'next', why: '한 판이 짧다 — 지금 판을 보다가 다음 판에 낀다' }),
        /* 점수 레이스: 중간 합류는 다음 판 대기. 볼 것이 선두 점수 한 줄뿐이라 남은 시간이 2분 이내일 때만 */
        race: fl({ live: 'next', nextWithin: 120, remain: raceRemain,
            why: '같은 시드 동시 대결 — 진행 중 합류는 다음 판 대기. 관전 화면이 없어 남은 시간 2분 이내일 때만' }),
        /* 봇이 빈자리를 채우는 보드: 진행 중에도 봇 자리를 이어받는다. 봇이 없으면 관전하며 다음 판을 기다린다 */
        takeBot: fl({ live: 'bot', liveElse: 'watch', lobbyFull: 'watch', botYield: true,
            why: '봇 자리를 바로 이어받는다 · 봇이 없으면 관전 — 결과 화면에서 자리가 없으면 들어갈 이유가 없다' }),
        /* 2인 대국: 자리가 차면 관전이 곧 목적. 숨은 정보가 없어 언제든 볼 수 있다 */
        duel: fl({ live: 'watch', lobbyFull: 'watch', resultFull: 'watch', botYield: true,
            why: '2인 대국 · 숨은 정보 없음 — 자리가 차면 언제든 관전. 나간 사람 자리를 봇이 지키고 있으면 대기실·결과에서 그 자리에 앉는다' }),
        /* 구미: 2인 실시간 대전, 관전 화면 있음. 첫 판 뒤로 방이 계속 진행 단계라 진행 중 = 관전 */
        gummy: fl({ live: 'watch', lobbyFull: 'watch', why: '2인 실시간 대전 · 관전 화면 있음' }),
        /* 오프로드: 관전 카메라가 없고 그랑프리가 길다 → 대기실에서만 */
        lobbyOnly: fl({ why: '관전 화면이 없고 한 번 시작하면 길다 — 대기실에서만' }),
        legacy: fl({ off: 'legacy', why: '옛 방식 채널(서명된 방 정보 없음) — 방 v2 로 옮기면 기준을 정한다' })
    };
    var TURN_SEC = { key: 'turnSec', values: [15, 30, 60], def: 30 };
    function g(id, cat, m) { return { id: id, path: id === 'lobby' ? '/lobby/' : '/games/' + id + '/', cat: cat, icon: id === 'lobby' ? T('cat-random') : T(id), name: N[id] || { en: id }, mp: m }; }

    var LP_GAMES = [
        /* 추첨(draw) — §6.1.8 */
        g('roulette', 'random', mp('draw', 'v2', { v1: true, follow: FOLLOW.draw })),
        g('car-racing', 'random', mp('draw', 'v2', { v1: true, adapter: 'draw-tick', migr: false, follow: FOLLOW.draw })),
        g('glory-racing', 'random', mp('draw', 'v2', { adapter: 'draw-tick', migr: false, follow: FOLLOW.draw })),
        g('dice', 'random', mp('draw', 'v2', { follow: FOLLOW.draw })),
        g('ladder', 'random', mp('draw', 'v2', { v1: true, follow: FOLLOW.draw })),
        g('team', 'random', mp('draw', 'v2', { v1: true, follow: FOLLOW.draw })),
        g('balloon', 'random', mp('turn', 'v2', { seats: [2, 8], late: 'nextRound', migr: false, hidden: true, follow: FOLLOW.round })),
        g('lots', 'random', mp('draw', 'v2', { follow: FOLLOW.draw })),
        g('bingo', 'draw', mp('draw', 'v2', { v1: true, max: 100, adapter: 'draw-session', migr: false, follow: FOLLOW.bingo })),
        g('lotto', 'draw', mp('draw', 'v2', { v1: true, follow: FOLLOW.draw })),
        /* 아케이드 — race(같은 시드 대결) · realtime */
        g('lucky-merge', 'arcade', mp('race', 'v2', { seats: [2, 8], late: 'nextRound', follow: FOLLOW.race })),
        g('dodge', 'arcade', mp('realtime', 'v1', { v1: true, adapter: 'szx', seats: [1, 8], late: 'nextRound', follow: FOLLOW.legacy })),
        g('tetris', 'arcade', mp('race', 'v2', { seats: [2, 8], late: 'nextRound', follow: FOLLOW.race, choices: { options: [{ key: 'mode', values: ['sprint40', 'score120'], def: 'score120' }] } })),
        g('starship-lander', 'arcade', mp('race', 'v2', { seats: [2, 8], late: 'nextRound', follow: FOLLOW.race })),
        g('brick', 'arcade', mp('race', 'v2', { seats: [2, 8], late: 'nextRound', follow: FOLLOW.race })),
        g('snake', 'arcade', mp('race', 'off', { seats: [2, 8], late: 'nextRound', later: true, follow: FOLLOW.race })),
        g('pacman', 'arcade', mp('race', 'off', { seats: [2, 8], late: 'nextRound', later: true, follow: FOLLOW.race })),
        g('burger', 'arcade', mp('race', 'v2', { seats: [2, 8], late: 'nextRound', follow: FOLLOW.race })),
        g('bubble', 'arcade', mp('race', 'off', { seats: [2, 8], late: 'nextRound', later: true, follow: FOLLOW.race })),
        g('gummy', 'arcade', mp('realtime', 'v2', { v1: true, seats: [2, 2], late: 'nextRound', migr: false, follow: FOLLOW.gummy })),
        /* 카붐문(2026-12-25) — 방장 판정 실시간. 따라온 사람은 게임이 로봇 자리에 바로 앉히고, 자리가 없으면 다음 판에 낀다 */
        g('kaboomoon', 'arcade', mp('realtime', 'v2', { seats: [1, 12], max: 12, late: 'nextRound', follow: FOLLOW.round })),
        g('offroad', 'arcade', mp('realtime', 'v2', { seats: [2, 12], max: 12, late: 'nextRound', migr: false, follow: FOLLOW.lobbyOnly })),
        g('quiz', 'arcade', mp('db', 'v1', { v1: true, adapter: 'qlive', late: 'spectate', follow: FOLLOW.legacy })),
        /* 미션 */   /* 지금은 모두 숨김(표는 scripts/hidden-games.py). 홈의 미션게임 분류도 2026-12-25 에 없앴다 — 라이브 퀴즈는 /arcade/ 처럼 아케이드로 */
        g('orbit', 'mission', null),
        g('frontier', 'mission', null),
        /* 열 분 사건부(그룹 추리, 2026-12-18) — 좌석 없는 추첨형(draw): 시드·시각만 공유하고 각자 폰에서 수사. 대기실 전체 화면(UI.config lobby:'full'). 진행 중 합류는 다음 판 */
        g('mystery', 'mission', mp('draw', 'v2', { late: 'nextRound', later: true, follow: FOLLOW.lobbyOnly })),   /* later = 숨김(2026-12-24 운영자): 초대·따라가기 목록에 안 나온다. 받은 방 링크는 그대로 열린다 */
        /* 보드 — turn (§6.2.6) */
        g('yut', 'board', mp('turn', 'v2', { v1: true, seats: [2, 4], max: 8, late: 'takeBot', follow: FOLLOW.takeBot,
            choices: { picks: [{ key: 'char', unique: true, botYield: true }], options: [TURN_SEC] } })),
        g('ludo', 'board', mp('turn', 'v2', { v1: true, seats: [2, 4], max: 8, late: 'takeBot', follow: FOLLOW.takeBot,
            choices: { picks: [{ key: 'color', options: ['r', 'g', 'b', 'y'], unique: true, botYield: true }], options: [TURN_SEC] } })),
        g('reversi', 'board', mp('turn', 'v2', { v1: true, seats: [2, 2], late: 'spectate', follow: FOLLOW.duel,
            choices: { picks: [{ key: 'side', options: ['b', 'w'], unique: true }], options: [{ key: 'turnSec', values: [0, 30, 60], def: 0 }] } })),
        g('prism-hex', 'board', mp('turn', 'v2', { v1: true, seats: [2, 6], late: 'takeBot', follow: FOLLOW.takeBot, choices: { options: [TURN_SEC] } })),
        g('mahjong-tw', 'board', mp('turn', 'v2', { v1: true, seats: [4, 4], max: 8, late: 'takeBot', migr: false, hidden: true, follow: FOLLOW.takeBot })),
        g('mahjong-solitaire', 'board', mp('race', 'v2', { seats: [2, 8], late: 'nextRound', follow: FOLLOW.race })),
        /* 요트 다이스 (2026-09-30) — v2 전용(처음부터 lpRoomsTurn). 굴림 = LpFair.chain */
        g('yacht', 'board', mp('turn', 'v2', { seats: [2, 4], max: 8, late: 'takeBot', follow: FOLLOW.takeBot,
            choices: { picks: [{ key: 'color', options: ['r', 'y', 'g', 'b'], unique: true, botYield: true }],
                options: [{ key: 'turnSec', values: [30, 45, 60], def: 45 }, { key: 'botLv', values: ['easy', 'normal', 'hard'], def: 'normal' }, { key: 'hint', values: [false, true], def: false }] } })),
        g('omok', 'board', mp('turn', 'v2', { seats: [2, 2], late: 'spectate', follow: FOLLOW.duel, choices: { options: [{ key: 'side', values: ['b', 'w', 'r'], def: 'b' }, { key: 'rule', values: ['free', 'std', 'renju'], def: 'free' }, { key: 'size', values: [15, 19], def: 15 }, { key: 'turnSec', values: [0, 30, 60], def: 30 }] } })),
        /* 링크 워 (스페이스-Z: 은하 개척의 온라인 방, 2026-12-10) — 동시 턴(drive:'game'). 허브의 '친구와 대전' 버튼과 초대 링크로만 들어온다(홈·사이트맵 제외).
           later = 숨김(2026-12-25 운영자가 은하 개척을 숨김): 초대·따라가기 목록에 안 나온다. 허브와 받은 방 링크로는 그대로 열린다 */
        g('frontier-war', 'board', mp('turn', 'v2', { seats: [2, 4], max: 8, late: 'takeBot', later: true, follow: FOLLOW.takeBot,
            choices: { options: [{ key: 'tm', values: [30, 45, 60, 0], def: 45 }, { key: 'rules', values: ['full', 'basic'], def: 'full' }] } })),
        g('janggi', 'board', mp('turn', 'v2', { seats: [2, 2], late: 'spectate', follow: FOLLOW.duel, choices: { options: [{ key: 'rule', values: ['j', 'x'], def: 'j' }, { key: 'side', values: ['a', 'b', 'r'], def: 'a' }, { key: 'turnSec', values: [0, 30, 60, 120], def: 60 }, { key: 'fCho', values: [0, 1, 2, 3], def: 2 }, { key: 'fHan', values: [0, 1, 2, 3], def: 2 }] } })),
        /* 허브 — "먼저 모이기" 방 (방장이 나중에 게임을 고름) */
        g('lobby', 'hub', mp('lobby', 'v1', { v1: true, follow: FOLLOW.legacy }))
    ];

    var byId = {};
    LP_GAMES.forEach(function (e) { byId[e.id] = e; });
    var ID_RE = /^[a-z0-9-]{1,32}$/;

    function lsGet(k) { try { return G.localStorage ? G.localStorage.getItem(k) : null; } catch (_) { return null; } }
    function qsGet(k) { try { return new URLSearchParams(G.location.search).get(k); } catch (_) { return null; } }
    function ssGet(k) { try { return G.sessionStorage ? G.sessionStorage.getItem(k) : null; } catch (_) { return null; } }
    function ssSet(k, v) { try { if (!G.sessionStorage) return; if (v == null) G.sessionStorage.removeItem(k); else G.sessionStorage.setItem(k, v); } catch (_) {} }
    function get(id) { return (typeof id === 'string' && ID_RE.test(id) && Object.prototype.hasOwnProperty.call(byId, id)) ? byId[id] : null; }
    function verOf(s) { s = String(s == null ? '' : s).toLowerCase(); return s === 'v1' || s === '1' ? 'v1' : s === 'v2' || s === '2' ? 'v2' : null; }
    /* 오버라이드 판정 한 곳 — siteFooter 로더·게임 어댑터·UI 가 같은 답을 얻는다(각자 다시 구현하지 말 것).
       링크 ?rooms= > 이 탭 고정 lpr_v2(로더·이 파일이 ?rooms=v2 를 보면 켜고 ?rooms=v1 이면 끔) > 개인 localStorage.lpRoomsV */
    function override() {
        var q = verOf(qsGet('rooms'));
        if (q) return { v: q, src: 'query' };
        if (ssGet('lpr_v2') === '1') return { v: 'v2', src: 'tab' };
        var o = verOf(lsGet('lpRoomsV'));
        if (o) return { v: o, src: 'storage' };
        return null;
    }
    function eff(id) {
        var e = get(id);
        if (!e || !e.mp) return 'off';
        var o = override();
        /* 보안(RT-11): 실서비스에서는 서명 없는 옛 v1 로 되돌리는 링크(?rooms=v1)·저장값을 v2 가 기본인 게임에선 무시 — 가짜 링크로 서명 보호를 우회하지 못하게 */
        if (o && o.v === 'v1' && e.mp.v === 'v2' && /(^|\.)luckyplz\.com$/.test((G.location && G.location.hostname) || '')) o = null;
        if (o && o.v === 'v1') return e.mp.v1 ? 'v1' : 'off';
        if (o && o.v === 'v2' && !e.mp.later) return 'v2';
        return e.mp.v;
    }
    /* 이 탭 고정 플래그 동기화(siteFooter 로더와 같은 규칙 — 로더 없이 게임이 직접 실어도 같게) */
    (function () { var q = verOf(qsGet('rooms')); if (q === 'v2') ssSet('lpr_v2', '1'); else if (q === 'v1') ssSet('lpr_v2', null); })();
    function lang(l) {
        l = l || lsGet('luckyplz_lang') || 'en';
        l = String(l).toLowerCase().slice(0, 2);
        return l === 'gb' ? 'en' : l;
    }

    /* 친구 따라가기 판정 — 순수 함수(코어·테스트가 같이 쓴다). c = { phase, seat, bot, game, clock }
       seat: 앉을 자리가 있는가(좌석 없는 게임은 true) · bot: 사람에게 내줄 수 있는 봇 좌석이 있는가(진행 중에는 '원래 주인이 돌아올 자리'를 뺀다) · game: 방 상태의 game · clock: 방 시계(ms) */
    var FOLLOW_OUT = { play: 1, bot: 1, watch: 1, next: 1 };
    function followMode(id, c) {
        var e = get(id), m = e && e.mp, f = m && m.follow; c = c || {};
        if (!f || f.off || m.v !== 'v2' || m.later) return null;
        function out(x) { return FOLLOW_OUT[x] ? x : null; }
        function safe(fn, a, b) { try { return fn(a, b); } catch (_) { return null; } }
        var ph = c.phase, seat = !!c.seat || (!!c.bot && f.botYield);
        var live = ph === 'playing' || ph === 'paused' || (ph === 'lobby' && !!f.busy && !!safe(f.busy, c.game));
        if (live) {
            if (f.live === 'bot') return c.bot && ph === 'playing' ? 'bot' : out(f.liveElse);   /* 일시정지 중에는 자리를 못 넘겨받는다 */
            if (f.live === 'next' && f.nextWithin) {
                var left = f.remain ? safe(f.remain, c.game, +c.clock) : null;
                return typeof left === 'number' && left === left && left <= f.nextWithin * 1000 ? 'next' : null;
            }
            return out(f.live);
        }
        if (ph === 'lobby') return seat ? 'play' : out(f.lobbyFull);
        if (ph === 'result') return seat ? out(f.result) : out(f.resultFull);
        return null;   /* starting(카운트다운) · 모르는 단계 */
    }
    /* 등록 검사 — 멀티 게임인데 기준이 없거나 값이 틀리면 여기 걸린다(scripts/mp/follow_policy.test.mjs 가 0건을 요구) */
    function followIssues() {
        var bad = [], V = { lobbyFull: ['watch', 'off'], live: ['bot', 'watch', 'next', 'off'], liveElse: ['watch', 'off'], result: ['play', 'off'], resultFull: ['watch', 'off'] };
        LP_GAMES.forEach(function (e) {
            if (!e.mp) return;
            var f = e.mp.follow;
            if (!f) { bad.push(e.id + ': follow 기준 없음'); return; }
            if (!f.why) bad.push(e.id + ': why(근거) 없음');
            Object.keys(V).forEach(function (k) { if (V[k].indexOf(f[k]) < 0) bad.push(e.id + ': ' + k + '=' + f[k]); });
            if (f.live === 'bot' && e.mp.lateJoin !== 'takeBot') bad.push(e.id + ": live 'bot' 은 lateJoin 'takeBot' 게임만");
            if (f.botYield && e.mp.kind !== 'turn') bad.push(e.id + ": botYield 는 턴 커널(kind 'turn') 게임만 — 봇을 사람과 바꿔 주는 것은 턴 커널 _norm 이다");
            if (f.live === 'next' && e.mp.lateJoin !== 'nextRound') bad.push(e.id + ": live 'next' 는 lateJoin 'nextRound' 게임만");
            if (f.nextWithin && typeof f.remain !== 'function') bad.push(e.id + ': nextWithin 에는 remain() 이 필요');
            if (f.live === 'watch' && e.mp.hidden && e.mp.kind !== 'turn') bad.push(e.id + ': 숨은 정보가 있는 게임의 관전은 커널이 가려 주는지 확인 필요');
            if (!f.off && e.mp.v !== 'v2' && !e.mp.later) bad.push(e.id + ': 방 v2 가 아닌 게임은 off 로 적는다');
        });
        return bad;
    }
    (function () { var bad = followIssues(); if (bad.length && G.console) G.console.error('[lpGames] 따라가기 기준 오류', bad); })();

    G.LP_GAMES = LP_GAMES;
    G.LpGames = {
        version: '2.0.0',
        all: function () { return LP_GAMES.slice(); },
        get: get,
        has: function (id) { return !!get(id); },
        isId: function (s) { return !!get(s); },
        mp: function (ver) {
            return LP_GAMES.filter(function (e) {
                if (!e.mp || e.mp.later) return false;
                var v = eff(e.id);
                return ver ? v === ver : v !== 'off';
            });
        },
        v: eff,
        override: override,
        name: function (id, l) { var e = get(id); if (!e) return String(id || ''); var L = lang(l); return e.name[L] || e.name.en || id; },
        path: function (id) { var e = get(id); return e ? e.path : null; },
        url: function (id, code) {
            var e = get(id); if (!e) return null;
            var c = String(code || '').replace(/[^0-9A-Z]/g, '');
            return e.path + (c ? '?r=' + c : '');
        },
        cats: function () { return ['random', 'draw', 'arcade', 'mission', 'board']; },
        followMode: followMode,
        followIssues: followIssues
    };
})(typeof window !== 'undefined' ? window : globalThis);
/* CHANGE LOG
   2026-12-05  친구 따라가기 기준 — mp.follow(필수) · followMode() · followIssues(). 새 멀티 게임은 기준 없이 등록할 수 없다.
   2026-09-30  API freeze — 전 게임 mp.v 는 기존 방식('v1') 또는 'off'. 어떤 페이지도 아직 로드하지 않음.
   2026-09-30  v() 오버라이드 통일 — ?rooms=v2 를 인식(전에는 v1 만), 이 탭 고정 sessionStorage lpr_v2, localStorage 값 'v1'/'v2' 도 인정.
               우선순위 링크 > 탭 > 개인 저장 > 표. [+] override(). 로드 시 ?rooms= 를 보고 lpr_v2 를 로더와 같게 맞춘다.
*/
