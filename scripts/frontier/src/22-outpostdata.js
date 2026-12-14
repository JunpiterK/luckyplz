/* 22-outpostdata.js - 개척지(Outpost) 데이터: 모듈 표 · 17곳 SITES · 팔레트 · 작물표 · 상한표 · 지층 틀 · 튜토리얼 칸 · 번역.
 * 순수 데이터. DOM·시계·난수 없음. 규칙(36-outpostrules.js = SZFO)이 숫자를 전부 여기서 읽는다.
 * 원천: docs/spacez_frontier/OUTPOST.md (2절 규칙, 3절 손놀이, 5.8 번역). 어긋나면 OUTPOST.md 가 이긴다.
 * 균형 시뮬(scripts/frontier/outpost-sim.mjs)로 조정한 숫자는 docs/spacez_frontier/outpost_balance.md 에 기록한다.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  const V = 3;                           // 저장 판. 새 모듈을 가진 저장만 bs.v 가 올라간다: 분석실·공방·거울 = 2, 신호등·탐사차고 = 3(게으른 올림 — 36 sanitize)
  const V2_CODES = ['lb', 'fb', 'mi'];     // 판 2 에서 생긴 모듈 코드. 옛 페이지(V=1)는 이 코드를 모른다
  const V3_CODES = ['be', 'ga'];           // 판 3 에서 생긴 모듈 코드(착륙 신호등·탐사차고). 옛 페이지(V=2)는 이 코드를 모른다
  const GRID = { w: 6, h: 7 };
  const HUB = { x: 2, y: 6, w: 2, h: 1, cells: [[2, 6], [3, 6]] };
  const RING = [3, 4, 5, 6, 7];          // 코어 레벨 1..5 -> 열린 고리 d <=
  const ROCKS_BY_LV = [1, 2, 3, 4, 4];
  const ROCK_RINGS = [[2, 3], [4, 4], [5, 5], [6, 6]];   // k번째 바위가 서는 고리 범위(d)
  const VOID_CELLS = [[0, 0], [5, 0]];
  const MAX_MODS = 34;                   // bs.m 모듈 수 상한 = 레벨 5 쓸 수 있는 칸

  // id -> 저장 코드
  const CODE = { tube: 'tu', sol: 'so', bat: 'ba', rtg: 'rt', hab: 'ha', drill: 'dr', tank: 'tk', elec: 'el', smelt: 'sm', gh: 'gh', lab: 'lb', fab: 'fb', mir: 'mi', bea: 'be', gar: 'ga' };

  // 모듈 표. aly/dat = 섹터 1 기준 비용, secs = 공사 시간(초), kit = 키트를 쓰는가,
  // draw = 쓰는 전력(+는 쓴다), gen = 발전(전지), crew = 일꾼 필요, max = 최대 개수, tall = 키 큼
  const MODS = {
    tube: { aly: 2, dat: 0, kit: 0, secs: 0, max: 99, crew: 0, tall: 0, draw: 0 },
    sol: { aly: 10, dat: 0, kit: 0, secs: 20, max: 12, crew: 0, tall: 0, draw: 0 },
    bat: { aly: 10, dat: 0, kit: 0, secs: 30, max: 4, crew: 0, tall: 0, draw: 0 },
    rtg: { aly: 50, dat: 8, kit: 0, secs: 360, max: 3, crew: 0, tall: 0, draw: 0, gen: 8 },
    hab: { aly: 24, dat: 0, kit: 0, secs: 60, max: 6, crew: 0, tall: 1, draw: 2 },
    drill: { aly: 20, dat: 0, kit: 0, secs: 45, max: 1, crew: 1, tall: 0, draw: 3 },
    tank: { aly: 8, dat: 0, kit: 0, secs: 20, max: 4, crew: 0, tall: 1, draw: 0 },
    elec: { aly: 30, dat: 0, kit: 1, secs: 120, max: 6, crew: 1, tall: 0, draw: 4 },
    // smelt 비용 28 -> 42 (같은 이유)
    smelt: { aly: 42, dat: 0, kit: 0, secs: 90, max: 4, crew: 1, tall: 0, draw: 5 },
    gh: { aly: 30, dat: 0, kit: 1, secs: 180, max: 3, crew: 1, tall: 0, draw: 2 },
    // 세 번째 조각(OUTPOST_LAB.md 2.1): 분석실 = 자료 + 연구 · 공방 = 키트 선반 · 거울 = 옆 패널 +50%
    lab: { aly: 60, dat: 0, kit: 0, secs: 180, max: 3, crew: 1, tall: 0, draw: 4 },
    fab: { aly: 80, dat: 0, kit: 0, secs: 300, max: 1, crew: 1, tall: 0, draw: 5 },
    mir: { aly: 16, dat: 0, kit: 0, secs: 30, max: 4, crew: 0, tall: 0, draw: 0 },
    // 네 번째 조각(OUTPOST_YARD.md 2.1): 착륙 신호등 = 포드 감속선·과녁 · 탐사차고 = 탐사차 전지 +2. 일꾼·전력 0 이라 지어지고 이어지면 곧 'work'
    bea: { aly: 24, dat: 0, kit: 0, secs: 60, max: 1, crew: 0, tall: 0, draw: 0 },
    gar: { aly: 40, dat: 0, kit: 0, secs: 120, max: 1, crew: 0, tall: 0, draw: 0 }
  };

  // 개척지 시간당 산출 (모듈 하나, 보너스 전)
  const OUT = {
    elecPrp: 4,        // 추진제/h
    smeltAly: 2.2,     // 합금/h  (OUTPOST.md 는 3 — outpost_balance.md 에서 2.2 로 조정: 회수 시간 40h 목표)
    solPower: 6,       // 패널 전력 (x phi x 낮계수 ...)
    rtgPower: 8,
    drillWater: [1.5, 3, 5, 8],   // 맥 등급 g0~3 의 물/h
    drillMax: [1, 1, 2, 2],       // 맥 등급별 시추기 수
    elecWater: 3,
    crewFood: 0.5,
    ration: 0.2,
    bal: 0.1,
    iceElec: 1.25,
    foundrySmelt: 1.25,
    labDat: 1.6,       // 분석실 한 채의 자료/h (보너스 전)
    obsLab: 1.25,      // 관측 코어 땅의 분석실 배율
    fabHours: 8,       // 공방이 키트 1개를 만드는 시간(h) — 수령 창 안에서만 흐른다
    fabShelf: 2        // 공방 선반 칸 수(키트)
  };

  // 수지 상수
  const ECON = {
    kDayBase: 0.5, kDayBat: 0.1, batMax: 4,
    shadeEach: 0.25, shadeMin: 0.5,
    waterBase: 40, waterTank: 60, tankMax: 4,
    foodBase: 60, foodHab: 30,
    habCrew: 2, hubCrew: 1,
    tuneHand: 1.25, tuneAuto: 1.10,
    heartGrow: 0.25, heartMax: 2,
    balMinWork: 3, balEta: 0.95,
    rtgPhiBelow: 0.5, solarPhiMin: 0.1,
    mirBoost: 0.5, mirNeedSol: 1, mirPhiMin: 0.4
  };

  // 풍작(OUTPOST_YARD.md 5.4): 황금 수확 결과. 등급 0 없음 · 1 자동 · 2 손. grow/rate 는 등급 번호로 읽는다
  const BUMP = { minScore: 0.5, hours: [[0.9, 12], [0.7, 8], [0.5, 4]], autoHours: 4, grow: [1, 1.10, 1.25], rate: [0, 0.04, 0.10], dat: [1, 2, 3], minHv: 3 };

  // 연구 5종(OUTPOST_LAB.md 3.1). 단계 묶음 bs.ot = id 마다 2비트(ORDER 순서). cost[i] = (i)단계에서 (i+1)단계로 가는 자료 값
  const RESEARCH = {
    ORDER: ['cell', 'auto', 'thump', 'jet', 'mold'],
    T: {
      cell: { max: 3, cost: [30, 70, 150], per: 0.05 },
      auto: { max: 2, cost: [60, 160], per: 1 },
      thump: { max: 1, cost: [40], per: 1 },
      jet: { max: 2, cost: [35, 90], per: 0.10 },
      mold: { max: 2, cost: [45, 110], per: 0.20 }
    }
  };

  // 시간당 상한 = 0.8 x 같은 종류 코어 기본 산출 x lv (OUTPOST.md 2.11)
  const CAP_PER_LV = { prp: 6.4, aly: 4.8, dat: 2.4 };

  // 공사 규칙
  const BUILD = {
    secMulPer: 0.15,         // 섹터 승수 = 1 + 0.15 x (섹터-1), 올림
    ownAlyMul: 2.5, ownSecsMul: 1.5,
    quickN: 5, quickSecs: 4, firstGhElecSecs: 8, firstCropMin: 1.5,
    slots: 2, slots3: 3, slots3Habs: 2,
    assistMs: 1500, assistMax: 20,
    hurryMinLeftMs: 8000, hurryDatMs: 30000,
    undoMs: 4000, moveMs: 3000,
    refundPct: 0.6,
    kitMax: 6, giftAly: 120, giftKit: 2,
    firstElecGiftHours: 1
  };

  // 작물: id 1..4. min = 자람 필요(분), food = 수확 식량, water = 물/h, hv = 풀리는 수확 횟수
  const CROPS = {
    1: { min: 20, food: 2, water: 1, hv: 0 },
    2: { min: 180, food: 7, water: 1, hv: 1 },
    3: { min: 360, food: 14, water: 1.5, hv: 4 },
    4: { min: 600, food: 24, water: 2, hv: 10 }
  };

  // 지층 두드리기 (OUTPOST.md 3.1)
  const SURVEY = {
    w: 6, h: 8,
    region: { x0: 1, x1: 4, y0: 1, y1: 6 },   // 맥이 설 수 있는 칸 범위(가장자리·지표 제외)
    frames: [
      [[0, 0], [1, 0], [2, 0], [3, 0], [1, 1], [2, 1]],     // T0 가로 막대
      [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],     // T1 3x2 덩어리
      [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]],     // T2 계단
      [[0, 0], [0, 1], [0, 2], [0, 3], [1, 1], [1, 2]],     // T3 세로 막대
      [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [3, 2]],     // T4 ㄴ자
      [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [1, 3]]      // T5 십자
    ],
    extraOrder: [[1, 0], [0, 1], [-1, 0], [0, -1]],         // ice 코어의 7번째 칸: 오른쪽 -> 아래 -> 왼쪽 -> 위
    miss: 5, taps: 10,            // 평소 한도
    missFirst: 7, tapsFirst: 14,  // 계정의 첫 판
    missObs: 1, missTech: 1, missRetry: 1, tapsRetry: 1,
    gradeAt: [0, 1, 3, 5],        // 맞힌 칸 수 h -> g (h>=1:1, >=3:2, >=5:3)
    freeTries: 3,                 // 시작 시 n = 0,1,2 는 무료
    retryAly: 8
  };

  // 햇빛 맞추기 (OUTPOST.md 3.2)
  const SOLAR = {
    ampNorm: 28, perNorm: 9, ampFirst: 18, perFirst: 12, amp2: 6, per2: 3.1,
    c0: 20, tol: 25, firstMin: 0.7,
    cleanMin: 0.6, cleanWeight: 0.4,
    hours: [[0.9, 12], [0.7, 8], [0, 4]], obsHours: [[0.9, 15], [0.7, 10]],
    autoHours: 4, maxHours: 15
  };

  // 튜토리얼 대본 칸 (OUTPOST.md 1)
  const TUT_CELLS = {
    sol1: [2, 5], sol2: [4, 4], tube: [[4, 5], [3, 5]], hab: [1, 6], gh: [1, 5],
    drill: [4, 6], elec: [5, 6], sol3: [3, 4]
  };
  const TUT_BITS = { open: 1, first: 2, tube: 4, hab: 8, plant: 16, survey: 32, drill: 64, elec: 128, harvest: 256, tune: 512, bal: 1024 };

  // 17곳: id -> {sec, pal, phi, remote, name:{ko,en}, body:{ko,en}}   (remote = 궤도 목적지)
  const SITE_ROWS = [
    ['m01', 1, 'moon', 1.00, 1, '앞면 평원', 'Near-Side Flat', '달 앞면', 'Moon, near side'],
    ['m06', 1, 'moon', 1.00, 0, '남극 가장자리', 'Pole Rim', '달 남극', 'Moon, south pole'],
    ['m07', 2, 'moon', 0.43, 1, '포보스 먼지터', 'Phobos Dustbed', '포보스', 'Phobos'],
    ['m08', 2, 'mars', 0.43, 0, '폭풍 평원', 'Storm Plain', '화성', 'Mars'],
    ['m09', 2, 'moon', 0.13, 0, '소금 분지', 'Salt Basin', '세레스', 'Ceres'],
    ['m12', 3, 'ice', 0.037, 1, '얼음 능선', 'Ice Ridge', '가니메데', 'Ganymede'],
    ['m13', 3, 'ice', 0.037, 1, '갈라진 얼음밭', 'Cracked Ice Field', '에우로파 표면', 'Europa surface'],
    ['m14', 3, 'ice', 0.037, 0, '얼음 밑 동굴 바닥', 'Under-Ice Cave Floor', '에우로파 얼음 밑', "Under Europa's ice"],
    ['m16', 3, 'mars', 0.037, 1, '안개 호숫가', 'Haze Lakeshore', '타이탄', 'Titan'],
    ['m17', 3, 'ice', 0.037, 0, '분출구 가장자리', 'Vent Rim', '엔셀라두스', 'Enceladus'],
    ['m18', 4, 'ice', 0.0011, 1, '절벽 아래', 'Cliff Foot', '미란다', 'Miranda'],
    ['m19', 4, 'dark', 0.0011, 1, '분홍 얼음 평원', 'Pink Ice Plain', '트리톤', 'Triton'],
    ['m20', 4, 'dark', 0.0011, 1, '질소 얼음 평원', 'Nitrogen Plain', '명왕성 표면', 'Pluto surface'],
    ['m21', 4, 'dark', 0.0011, 0, '어두운 설원', 'Dark Snowfield', '카이퍼 설원', 'Kuiper snowfield'],
    ['m23', 5, 'dark', 0.0001, 1, '혜성 핵 껍질', 'Comet Crust', '이름 없는 혜성 핵', 'Unnamed comet nucleus'],
    ['m24', 5, 'ember', 0.63, 1, '노을 띠', 'Twilight Strip', '프록시마 b 표면', 'Proxima b surface'],
    ['m25', 5, 'ember', 0.63, 0, '붉은 저녁 들판', 'Red Dusk Field', '붉은 저녁 세계', 'Red Dusk world']
  ];
  const SITES = {};
  SITE_ROWS.forEach(function (r) {
    SITES[r[0]] = { id: r[0], sec: r[1], pal: r[2], phi: r[3], remote: !!r[4], name: { ko: r[5], en: r[6] }, body: { ko: r[7], en: r[8] } };
  });

  const PALETTES = {
    moon: { g: '#d6d4da', r: '#bab8c0' },
    mars: { g: '#e3a27f', r: '#c27d5d' },
    ice: { g: '#cde6f6', r: '#a3c7de' },
    dark: { g: '#7f869f', r: '#626a85' },
    ember: { g: '#dc8a74', r: '#b86654' }
  };

  /* ---------- 번역 (ko/en) ---------- */
  const T = { ko: {}, en: {} };
  function add(key, ko, en) { T.ko[key] = ko; T.en[key] = en; }
  [['hub', '허브', 'Hub'], ['tube', '연결관', 'Link Tube'], ['sol', '태양 패널', 'Solar Panel'], ['bat', '축전기', 'Battery'],
    ['rtg', '동위원소 전지', 'Isotope Cell'], ['hab', '거주 모듈', 'Habitat'], ['drill', '시추기', 'Borehole Rig'],
    ['tank', '물탱크', 'Water Tank'], ['elec', '전기분해기', 'Electrolyzer'], ['smelt', '제련로', 'Smelter'], ['gh', '온실', 'Greenhouse'],
    ['lab', '분석실', 'Analysis Lab'], ['fab', '키트 공방', 'Kit Workshop'], ['mir', '집광 거울', 'Sun Mirror'],
    ['bea', '착륙 신호등', 'Landing Beacon'], ['gar', '탐사차고', 'Rover Garage']
  ].forEach(function (r) { add('op.mod.' + r[0], r[1], r[2]); });
  [['싹채소', 'Cress'], ['잎채소', 'Leaf'], ['열매', 'Fruit'], ['뿌리', 'Root']].forEach(function (r, i) { add('op.crop.' + (i + 1), r[0], r[1]); });
  [['range', '땅 밖이에요', 'Out of range'], ['hub', '허브는 못 건드려요', 'The hub stays put'], ['void', '여긴 닫힌 땅이에요', 'That ground is closed'],
    ['fog', '아직 안개 속이에요', 'Still in the fog'], ['rock', '바위가 막고 있어요', 'A rock is in the way'], ['occupied', '이미 뭔가 있어요', 'Already taken'],
    ['slots', '공사 자리가 가득이에요', 'All build slots are busy'], ['aly', '합금이 모자라요', 'Not enough alloy'], ['dat', '자료가 모자라요', 'Not enough data'],
    ['locked', '아직 잠겨 있어요', 'Still locked'], ['max', '더는 못 지어요', "Can't build more"], ['noPath', '거기로는 길을 못 깔아요', "Can't lay a tube there"],
    ['done', '이미 다 지었어요', 'Already built'], ['time', '거의 다 됐어요', 'Almost done'], ['crop', '아직 못 심는 씨앗이에요', 'That seed is locked'],
    ['tray', '트레이가 차 있어요', 'Tray is busy'], ['cap', '식량 창고가 가득이에요', 'Food store is full'], ['none', '할 게 없어요', 'Nothing to do'],
    ['needPod', '포드를 한 번 내려 보면 열려요', 'Land a pod once to unlock'], ['needRover', '탐사차를 한 번 보내 보면 열려요', 'Send the rover once to unlock']
  ].forEach(function (r) { add('op.why.' + r[0], r[1], r[2]); });
  [['work', '일하는 중', 'Working'], ['power', '전력이 모자라요', 'Low power'], ['crew', '일손이 모자라요', 'No crew'], ['water', '물이 모자라요', 'No water'],
    ['link', '이어지지 않았어요', 'Not linked'], ['build', '짓는 중', 'Building'], ['off', '쉬는 중', 'Idle']
  ].forEach(function (r) { add('op.st.' + r[0], r[1], r[2]); });
  Object.keys(SITES).forEach(function (id) {
    add('op.site.' + id, SITES[id].name.ko, SITES[id].name.en);
    add('op.body.' + id, SITES[id].body.ko, SITES[id].body.en);
  });
  if (SZF.i18n && typeof SZF.i18n.add === 'function') SZF.i18n.add(T);

  SZF.outpostData = {
    V: V, V2_CODES: V2_CODES, V3_CODES: V3_CODES, GRID: GRID, HUB: HUB, RING: RING, ROCKS_BY_LV: ROCKS_BY_LV, ROCK_RINGS: ROCK_RINGS, VOID_CELLS: VOID_CELLS, MAX_MODS: MAX_MODS,
    CODE: CODE, MODS: MODS, OUT: OUT, ECON: ECON, RESEARCH: RESEARCH, BUMP: BUMP, CAP_PER_LV: CAP_PER_LV, BUILD: BUILD, CROPS: CROPS,
    SURVEY: SURVEY, SOLAR: SOLAR, TUT_CELLS: TUT_CELLS, TUT_BITS: TUT_BITS, SITES: SITES, PALETTES: PALETTES, TEXT: T
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = SZF.outpostData;
})();
