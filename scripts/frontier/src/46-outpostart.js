/* 개척지 그림 — 한 벌의 장난감 화풍 (OUTPOST.md §5.6). 전역 SZF.opArt.
   · 모듈 그림은 Blender 로 찍은 아틀라스(public/assets/frontier/outpost/atlas*.webp) 한 장 — scripts/frontier/outpost_atlas.py 가 만든다.
     아래 'op-atlas' 펜스(OP_V·OP_CELLS·OP_ANCHORS)는 그 스크립트가 다시 쓴다(좌표표·기준점·지문). 손으로 고치지 말 것.
   · 아틀라스가 없거나 못 받으면 '코드 폴백'(색 둥근 상자 + 아이콘)으로 즉시 서고, 받아지면 html.szf-op-atlas 가 켜져 그림이 덮는다(다시 그릴 필요 없음).
   · 주소의 ?v= 는 아틀라스 파일 내용 지문이다 — 빌드 스탬프를 붙이지 말 것(배포마다 다시 받는다).
   · 땅은 무채색 타일을 CSS 곱하기로 물들인다([data-op-pal] 변수). 바위는 '투명 스프라이트' — 요소 자체가 평소 땅 변형이고 바위는 ::before(그림자)·::after(바위색 곱하기 + 알파 마스크)로 그 위에 선다(네모 패치 없음). 모듈·연결관·안개는 곱하지 않는다.
   · 오프스크린 캔버스 캐시 없음(브라우저가 버려도 잃을 게 없다). 작물·연결관·아이콘은 전부 SVG. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
const HAS_DOM = typeof document !== 'undefined';

/*szf:op-atlas:start*/
const OP_V = '129cf2';              /* 아틀라스 지문(파일 내용 sha1 앞 6자) — 주소 ?v= 에만 쓴다. 빌드 스탬프 금지 */
const OP_GRID = {cols:8,rows:5,cell:64};
const OP_CELLS = {
  hub:{c:0,r:0,w:2,h:1},
  sol:{c:2,r:0,w:1,h:1},
  bat:{c:3,r:0,w:1,h:1},
  rtg:{c:4,r:0,w:1,h:1},
  hab:{c:5,r:0,w:1,h:1},
  drill:{c:6,r:0,w:1,h:1},
  tank:{c:7,r:0,w:1,h:1},
  elec:{c:0,r:1,w:1,h:1},
  smelt:{c:1,r:1,w:1,h:1},
  gh:{c:2,r:1,w:1,h:1},
  scaffold:{c:3,r:1,w:1,h:1},
  ground:{c:4,r:1,w:1,h:1},
  rock:{c:5,r:1,w:1,h:1},
  fog:{c:6,r:1,w:1,h:1},
  ground2:{c:7,r:1,w:1,h:1},
  ground3:{c:7,r:2,w:1,h:1},
  lab:{c:0,r:2,w:1,h:1},
  fab:{c:1,r:2,w:1,h:1},
  gar:{c:2,r:2,w:1,h:1},
  bcn:{c:3,r:2,w:1,h:1},
  pod:{c:4,r:2,w:1,h:1},
  rover:{c:5,r:2,w:1,h:1},
  rock2:{c:6,r:2,w:1,h:1},
  podS:{c:0,r:3,w:1,h:1},
  podBent:{c:1,r:3,w:1,h:1},
  podOpen:{c:2,r:3,w:1,h:1},
  padS:{c:3,r:3,w:2,h:1},
  crAly:{c:5,r:3,w:1,h:1},
  crPrp:{c:6,r:3,w:1,h:1},
  crWet:{c:7,r:3,w:1,h:1},
  gem:{c:0,r:4,w:1,h:1},
  rvr_s:{c:1,r:4,w:1,h:1},
  rvr_p:{c:2,r:4,w:1,h:1},
  smp_rock:{c:3,r:4,w:1,h:1},
  smp_ice:{c:4,r:4,w:1,h:1},
  smp_chip:{c:5,r:4,w:1,h:1},
  bea:{c:7,r:4,w:1,h:1},
  mir:{c:6,r:4,w:1,h:1}
};
const OP_ANCHORS = {            /* 스프라이트 안 기준점(가로·세로 비율 0~1) — 온실 트레이 중심 · 창문 · 허브 깃발 */
  bcn:{mid:[0.500,0.477]},
  drill:{bore:[0.500,0.545]},
  elec:{window:[0.338,0.672]},
  fab:{shelf:[0.472,0.538]},
  gh:{tray0:[0.332,0.430],tray1:[0.668,0.430]},
  hab:{win0:[0.731,0.583],win1:[0.500,0.672],win2:[0.269,0.583]},
  hub:{badge:[0.303,0.228],dome:[0.303,0.400]},
  lab:{win:[0.317,0.803]},
  mir:{face:[0.500,0.399]},
  padS:{beaconL:[0.112,0.204],beaconR:[0.888,0.204],top:[0.500,0.493]},
  podBent:{lid:[0.350,0.302],visor:[0.377,0.469]},
  podOpen:{crate:[0.442,0.314]},
  podS:{ant:[0.500,0.096],jet:[0.500,0.799],legL:[0.153,0.897],legR:[0.847,0.897],sideL:[0.251,0.507],sideR:[0.749,0.507],visor:[0.500,0.530]},
  rvr_s:{ant:[0.808,0.218]}
};
/*szf:op-atlas:end*/

const ATLAS_DIR = '/assets/frontier/outpost/';
const CELL = OP_GRID.cell;

/* 땅 팔레트 5종 — 이름·곱하기 방식·id 는 계약(고정). 값은 아틀라스 밝기에 맞춰 미세 조정할 수 있다 */
const PALETTES = {
  moon:  { g: '#d6d4da', r: '#bab8c0' },   /* 회색 레골리스 */
  mars:  { g: '#e3a27f', r: '#c27d5d' },   /* 녹슨 붉은색 */
  ice:   { g: '#cde6f6', r: '#a3c7de' },   /* 흰 푸른 얼음 */
  dark:  { g: '#7f869f', r: '#626a85' },   /* 어두운 얼음 */
  ember: { g: '#dc8a74', r: '#b86654' }    /* 붉은 저녁 세계 */
};

/* 코드 폴백 색(모듈마다 한 쌍) + 아이콘 — 폴백도 '의도된 모습'이 되게 모듈의 주색을 그대로 쓴다 */
const FB = {
  hub:      ['#3fd3c8', '#177f86'], sol:   ['#4f78ff', '#1b2f9c'], bat:  ['#7fdc4a', '#2f8a2b'],
  rtg:      ['#ffa14a', '#a1470d'], hab:   ['#ff9a4d', '#b8541d'], drill:['#ffc94a', '#b9780b'],
  tank:     ['#3f86ff', '#1a3f9c'], elec:  ['#a98bff', '#5a3bbd'], smelt:['#e4673f', '#8d2a14'],
  gh:       ['#b6e65a', '#4f9a2a'], scaffold: ['#ffb02e', '#6b4a10'],
  lab:      ['#4fd8cf', '#1d6f78'], fab:   ['#5b7fb0', '#243a5c'], mir:  ['#c9d3e6', '#6d7a96'],
  bea:      ['#4fe0c8', '#2a6f78'], gar:   ['#f0f0ea', '#e8873a']
};
const MOD_IDS = ['hub', 'sol', 'bat', 'rtg', 'hab', 'drill', 'tank', 'elec', 'smelt', 'gh', 'scaffold', 'lab', 'fab', 'mir'];

/* ───────────── 아이콘 (24칸 · 선 1.8 · 둥근 끝 — SZF.icon 과 같은 규격) ───────────── */
const D = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const ICON = {
  hub:     `<path d="M5 17a7 7 0 0 1 14 0"/><path d="M3 17h18M3.5 20.4h17"/><path d="M12 10V6M12 6l2.4-1.4"/>`,
  tube:    `<rect x="2.5" y="9" width="19" height="6" rx="3"/><path d="M8 9v6M16 9v6"/>`,
  sol:     `<path d="M4 15.5l3-8.5h13l-3 8.5z"/><path d="M9.5 7l-1.7 8.5M14.5 7l-1.7 8.5M5.5 11.2h13.8"/><path d="M12 15.5v4M8.5 20.5h7"/>`,
  bat:     `<rect x="3" y="7" width="15.5" height="10" rx="2.2"/><path d="M21 10.5v3"/><path d="M6.5 10.2v3.6M9.8 10.2v3.6M13.1 10.2v3.6"/>`,
  rtg:     `<rect x="8.2" y="3.5" width="7.6" height="17" rx="2"/><path d="M4.4 7.5h15.2M4.4 12h15.2M4.4 16.5h15.2"/>`,
  hab:     `<path d="M4 20.5V12a8 8 0 0 1 16 0v8.5z"/><circle cx="12" cy="12.2" r="2.1"/><path d="M10 20.5v-3.4h4v3.4"/>`,
  drill:   `<path d="M12 3L6 20.5M12 3l6 17.5"/><path d="M8.5 12.5h7M7.2 16.5h9.6M12 3v18"/>`,
  tank:    `<path d="M6 6.5c0-1.4 2.7-2.5 6-2.5s6 1.1 6 2.5v11c0 1.4-2.7 2.5-6 2.5s-6-1.1-6-2.5z"/><path d="M6 6.5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5M6 13c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5"/>`,
  elec:    `<rect x="4.2" y="8.4" width="5.6" height="11.8" rx="2.2"/><rect x="14.2" y="8.4" width="5.6" height="11.8" rx="2.2"/><path d="M6 8.4V4.8h2.2v3.6M15.8 8.4V4.8H18v3.6M9.8 14.5h4.4"/>`,
  smelt:   `<path d="M3.8 20.5V9.5h16.4v11z"/><path d="M8.4 20.5v-4.6a3.6 3.6 0 0 1 7.2 0v4.6"/><path d="M13 9.5V5.2h5v4.3"/>`,
  gh:      `<path d="M3.5 20.5h17M5 20.5v-5a7 7 0 0 1 14 0v5"/><path d="M12 20.5v-6M12 14.5c0-2.5 1.6-4 3.8-4 0 2.5-1.6 4-3.8 4zM12 17c0-1.9-1.2-3.1-3-3.1 0 1.9 1.2 3.1 3 3.1z"/>`,
  outpost: `<path d="M3 20.5c2-3.2 5-4.6 9-4.6s7 1.4 9 4.6z"/><path d="M12 15.9V4M12 4.8h6l-1.6 2.4L18 9.6h-6"/>`,
  kit:     `<rect x="3.5" y="6.5" width="17" height="13.5" rx="2.2"/><path d="M3.5 11h17M10 11v3.4h4V11"/>`,
  link:    `<path d="M10 14a3.6 3.6 0 0 1 0-5l2-2a3.6 3.6 0 0 1 5 5l-1 1"/><path d="M14 10a3.6 3.6 0 0 1 0 5l-2 2a3.6 3.6 0 0 1-5-5l1-1"/>`,
  crew:    `<circle cx="12" cy="8" r="3.5"/><path d="M5 20.5a7 7 0 0 1 14 0"/>`,
  water:   `<path d="M12 3.4c3.4 4 5.6 6.8 5.6 10a5.6 5.6 0 0 1-11.2 0c0-3.2 2.2-6 5.6-10z"/><path d="M8.8 14.2c1-.9 2-.9 3.2 0s2.2.9 3.2 0"/>`,
  food:    `<path d="M12 8.2c-2-2-6-1.5-6 3 0 4.5 2.7 9.3 6 9.3s6-4.8 6-9.3c0-4.5-4-5-6-3z"/><path d="M12 8.2c0-2 .8-3.6 2.4-4.6"/>`,
  power:   `<path d="M13 2.8L5.5 13.5H11l-1 7.7 7.5-10.7H12z"/>`,
  tap:     `<circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="12" r="6.2"/><path d="M12 2.4v2.2M12 19.4v2.2M2.4 12h2.2M19.4 12h2.2"/>`,
  sun:     `<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8"/>`,
  dust:    `${D(6, 8, 1.2)}<circle cx="12" cy="6" r="1.9"/>${D(18, 10, 1.2)}<circle cx="8" cy="15" r="2.3"/><circle cx="16.2" cy="17" r="1.7"/>${D(12.6, 11.4, .9)}`,
  vein:    `<path d="M12 3l5 6-5 12L7 9z"/><path d="M7 9h10M12 3l-2 6 2 12 2-12"/>`,
  ripe:    `<circle cx="10.5" cy="14.5" r="5.6"/><path d="M10.5 8.9c0-1.9 1-3.2 3-3.8"/><path d="M19 3.5v4M17 5.5h4"/>`,
  bal:     `<path d="M12 4v16.5M6.5 20.5h11M3.5 8h17"/><path d="M5 8l-2.5 6a2.8 2.8 0 0 0 5 0zM19 8l-2.5 6a2.8 2.8 0 0 0 5 0z"/>`,
  undo:    `<path d="M9 6.5L4.5 11 9 15.5"/><path d="M4.5 11H15a4.6 4.6 0 0 1 0 9.2h-3"/>`,
  hurry:   `<path d="M4 6l8 6-8 6zM12 6l8 6-8 6z"/>`,
  assist:  `<path d="M10 3.5l1.8 5.2L17 10.5l-5.2 1.8L10 17.5l-1.8-5.2L3 10.5l5.2-1.8z"/><path d="M18 14.5l.8 2.2L21 17.5l-2.2.8L18 20.5l-.8-2.2L15 17.5l2.2-.8z"/>`,
  lock:    `<rect x="5" y="10.5" width="14" height="9.5" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>${D(12, 15.2, 1.1)}`,
  auto:    `<path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3"/><path d="M18.5 3v4h-4M5.5 21v-4h4"/>`,
  heart:   `<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>`,
  move:    `<path d="M12 3.5v17M3.5 12h17M9 6.5l3-3 3 3M9 17.5l3 3 3-3M6.5 9l-3 3 3 3M17.5 9l3 3-3 3"/>`,
  trash:   `<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>`,
  /* 셋째 조각 — 분석실(접시 안테나) · 키트 공방(문형 틀+상자) · 집광 거울(기운 원판+빛줄기) */
  lab:     `<path d="M4.6 5.2c-.9 5.4 3.9 10 9.6 9.6"/><path d="M4.6 5.2l9.6 9.6"/><path d="M9.4 9.9l4.4-4.4"/>${D(14.6, 5.1, 1.3)}<path d="M9.6 14.2v6.3M3.5 20.5h17"/>`,
  fab:     `<path d="M4.2 20.5V5M19.8 20.5V5M3 5.5h18"/><path d="M12 5.5v5.6M9.6 11.4h4.8"/><rect x="8.2" y="13.4" width="7.6" height="7.1" rx="1.2"/><path d="M8.2 16.8h7.6"/>`,
  mir:     `<ellipse cx="9.6" cy="12.4" rx="6.8" ry="3.7" transform="rotate(-42 9.6 12.4)"/><path d="M9.6 17.2v3.3M6.4 20.5h6.4"/><path d="M15.6 3.6l-.9 2.3M19.8 6.4l-2.3.8M19.6 2.8l-2.3 2.3"/>`,
  /* 연구 줄 — 셀(패널+불꽃) · 로봇 팔 · 탐침(땅울림) · 노즐(짧은 분사) · 금형 */
  r_cell:  `<path d="M3.5 16.5l3-8h10.5l-3 8z"/><path d="M10.2 8.5l-1.5 8M5 12.5h10.8"/><path d="M10 16.5v3.4M7 20.5h6"/><path d="M19 3.2l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z"/>`,
  r_auto:  `<path d="M3.5 20.5h8M7.5 20.5v-6"/><circle cx="7.5" cy="14" r="1.4"/><path d="M8.5 13l3.6-3.6"/><circle cx="12.8" cy="9" r="1.4"/><path d="M14.2 9.2l4.2 1.2M18.4 10.4l1.8 2.4M18.4 10.4l1.2-2.6"/>`,
  r_thump: `<path d="M12 3.5v10.5M9.4 14h5.2L12 17.6z"/><path d="M7.4 19.2a6 2.4 0 0 0 9.2 0M4 21a9.4 3.2 0 0 0 16 0"/>`,
  r_jet:   `<path d="M9.4 3.8h5.2v3.4l2.6 5.2H6.8l2.6-5.2z"/><path d="M12 15.2v2.6M9.2 15.4l-1 2.2M14.8 15.4l1 2.2"/><path d="M3.5 20.5h17"/>`,
  r_mold:  `<path d="M3.5 4.5h17v6H15a3 3 0 0 1-6 0H3.5z"/><path d="M3.5 19.5h17v-6H15a3 3 0 0 0-6 0H3.5z"/>`,
  flask:   `<path d="M9.4 3.5h5.2M10.4 3.5v6L5.2 18.2a1.8 1.8 0 0 0 1.6 2.8h10.4a1.8 1.8 0 0 0 1.6-2.8L13.6 9.5v-6"/><path d="M7.6 15h8.8"/>`,
  /* 가리키는 손 — 잠금 줄의 '먼저 안내부터' 표시 */
  guide:   `<path d="M9 13V5.5a1.7 1.7 0 0 1 3.4 0v6"/><path d="M12.4 11.5a1.6 1.6 0 0 1 3.2.2v.8a1.6 1.6 0 0 1 3.2.3v2.2c0 3.6-2 5.5-5 5.5h-1.8c-2 0-3-.8-4-2.2L5 15.2a1.6 1.6 0 0 1 2.4-2.1L9 14.8"/>`,
  /* 보급 포드 — 다리 달린 캡슐(꼭대기에 덮개·줄 없음: 공기 없는 세계), 탐사차 — 몸통 + 바퀴 */
  pod:     `<path d="M12 3.2c3 1.6 4.4 4.2 4.4 7.3V14H7.6v-3.5c0-3.1 1.4-5.7 4.4-7.3z"/><circle cx="12" cy="9.4" r="1.6"/><path d="M10.4 14v1.8h3.2V14"/><path d="M7.6 14.4L4.8 20.2M16.4 14.4l2.8 5.8M3.4 20.5h4.2M16.4 20.5h4.2"/>`,
  rover:   `<rect x="3.5" y="9.5" width="14" height="5.2" rx="1.8"/><path d="M8 9.5V6.4h4.2v3.1"/><path d="M17.5 11l2.6-3.4M19 7.6h2.2"/><circle cx="7" cy="17.8" r="2.3"/><circle cx="14.2" cy="17.8" r="2.3"/>`,
  /* 넷째 조각 — 착륙 신호등(돛대+빛줄기) · 탐사차고(아치+바퀴) · 금빛 열매(색은 쓰는 쪽이 입힌다) · 과녁 고리 */
  bea:     `<path d="M12 21V9.5M9.6 21h4.8"/><path d="M10.4 14.5h3.2M10.8 18h2.4"/><circle cx="12" cy="7.6" r="1.9"/><path d="M6.4 4.6L7.8 5.8M17.6 4.6l-1.4 1.2M4.4 8.6l2 .5M19.6 8.6l-2 .5"/>`,
  gar:     `<path d="M3.5 20.5V12a8.5 8.5 0 0 1 17 0v8.5"/><path d="M2.5 20.5h19"/><circle cx="9.4" cy="17.4" r="2.2"/><circle cx="15.2" cy="17.4" r="2.2"/><path d="M7.2 15.2V13h9.6v2.2"/>`,
  gold:    `<path d="M12 8.6c-2.2-2.1-6.6-1.6-6.6 3.2 0 4.7 3 9.1 6.6 9.1s6.6-4.4 6.6-9.1c0-4.8-4.4-5.3-6.6-3.2z"/><path d="M12 8.6c0-1.9.8-3.5 2.2-4.4"/><path d="M14.2 4.2c1.6-.9 3.4-.6 4.6.6-1.5 1.1-3.4 1.2-4.6-.6z"/>`,
  ctr:     `<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="4.4"/>${D(12, 12, 1.3)}`
};
function icon(name, px){
  const body = ICON[name];
  if(!body){
    return (SZF.icon ? SZF.icon(name, px) : '');   /* 우리 이름이 아니면 공용 아이콘 */
  }
  const s = px || 20;
  return `<svg class="szf-i szf-opi" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* ───────────── 작물 SVG (4종 × 3단계) — 전부 코드. viewBox 32 ───────────── */
const INK = '#1d1b2e';
const ST = `stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"`;
const f1 = n => (Math.round(n * 100) / 100);
const ell = (cx, cy, rx, ry, rot, fill, extra) =>
  `<ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${rx}" ry="${ry}" transform="rotate(${f1(rot)} ${f1(cx)} ${f1(cy)})" fill="${fill}" ${ST}${extra || ''}/>`;
const MOUND = `<path d="M6 28.4c2-3.4 5.6-4.8 10-4.8s8 1.4 10 4.8z" fill="#5a3a24" ${ST}/><path d="M10 26.4c1.6-1 3.6-1.5 6-1.5" stroke="#8a5c3a" stroke-width="1" fill="none" stroke-linecap="round"/>`;
const STAR = `<path d="M25.4 1.6l2 4.4 4.4 2-4.4 2-2 4.4-2-4.4-4.4-2 4.4-2z" fill="#ffe36b" stroke="#a86a00" stroke-width=".9" stroke-linejoin="round"/>`;
/* 익은 단계 뒤의 은은한 금빛 후광 — 작은 칸(19px)에서도 '다 됐다'가 먼저 보이게. 겹친 투명 원이라 안쪽일수록 밝다 */
const GLOW = `<circle cx="16" cy="17" r="15.5" fill="#ffe27a" opacity=".24"/><circle cx="16" cy="17" r="11.5" fill="#ffe27a" opacity=".28"/><circle cx="16" cy="17" r="7.5" fill="#fff3b0" opacity=".3"/>`;
const stem = (x0, y0, x1, y1, w, col) => `<path d="M${x0} ${y0}Q${f1((x0 + x1) / 2 + (x1 > x0 ? -1 : 1))} ${f1((y0 + y1) / 2)} ${x1} ${y1}" fill="none" stroke="${INK}" stroke-width="${w + 1.5}" stroke-linecap="round"/><path d="M${x0} ${y0}Q${f1((x0 + x1) / 2 + (x1 > x0 ? -1 : 1))} ${f1((y0 + y1) / 2)} ${x1} ${y1}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;

function cropMarkup(crop, stage){
  let g = (stage === 2 ? GLOW : '') + MOUND;
  if(crop === 1){            /* 싹채소 — 가는 줄기 끝에 동글 잎 */
    const C = ['#8cf06f', '#4fc24a', '#c6ff9a'];
    const n = stage === 0 ? 2 : (stage === 1 ? 5 : 7);
    const hh = stage === 0 ? 7 : (stage === 1 ? 11 : 14);
    const rr = stage === 0 ? 3.3 : (stage === 1 ? 3.4 : 3.8);
    for(let i = 0; i < n; i++){
      const t = n === 1 ? 0.5 : i / (n - 1);
      const x = 16 + (t - 0.5) * (stage === 0 ? 5 : (stage === 1 ? 13 : 12));
      const ty = 23.5 - hh + Math.abs(t - 0.5) * (stage === 2 ? 5 : 3.5) + (i % 2) * 1.4;
      g += stem(16 + (t - 0.5) * 2, 25, x, ty + 2, 1.5, C[1]);
      g += `<circle cx="${f1(x)}" cy="${f1(ty)}" r="${rr}" fill="${C[i % 2 ? 0 : 1]}" ${ST}/>`;
      if(stage === 2) g += `<circle cx="${f1(x - 0.9)}" cy="${f1(ty - 0.9)}" r="0.9" fill="${C[2]}"/>` + (i % 2 ? '' : `<circle cx="${f1(x + 0.4)}" cy="${f1(ty + 0.3)}" r="1.5" fill="#ffe04a" stroke="#a86a00" stroke-width=".6"/>`);   /* 익으면 노란 꽃눈 */
    }
  }else if(crop === 2){      /* 잎채소 — 겹겹이 물결 잎(상추) */
    const dark = '#2fa04a', mid = '#58cf5e', lite = '#a6f27a';
    if(stage === 0){
      g += ell(11.5, 20.5, 5.8, 3.5, -32, mid) + ell(20.5, 20.5, 5.8, 3.5, 32, lite);
    }else if(stage === 1){
      g += ell(9, 21, 5.4, 3, -20, dark) + ell(23, 21, 5.4, 3, 20, dark);
      g += ell(11.5, 17.4, 5.4, 3.2, -52, mid) + ell(20.5, 17.4, 5.4, 3.2, 52, mid) + ell(16, 15, 5.2, 3.4, -90, lite);
    }else{
      g += ell(7.5, 22, 6.2, 3.3, -14, dark) + ell(24.5, 22, 6.2, 3.3, 14, dark);
      g += ell(9, 17, 6.2, 3.5, -50, mid) + ell(23, 17, 6.2, 3.5, 50, mid) + ell(16, 12.6, 6, 4, -90, mid);
      g += ell(12.5, 17.5, 4.6, 3, -64, lite) + ell(19.5, 17.5, 4.6, 3, 64, lite) + ell(16, 16, 3.8, 4.8, 0, '#f2ffa8');
      g += `<path d="M16 20v-7M13.5 18.5l2.5-3M18.5 18.5l-2.5-3" stroke="#3a9a46" stroke-width=".9" fill="none" stroke-linecap="round"/>`;
    }
  }else if(crop === 3){      /* 열매 — 줄기에 잎, 익으면 빨간 열매 */
    const gr = '#4fc24a', lf = '#7fe05c';
    if(stage === 0){
      g += stem(16, 25, 16, 18, 1.8, gr) + ell(12, 18, 4.2, 2.5, -30, lf) + ell(20, 18, 4.2, 2.5, 30, lf);
    }else if(stage === 1){
      g += stem(16, 25, 16, 12.5, 1.8, gr);
      g += ell(11.5, 19.5, 4.4, 2.5, -30, lf) + ell(20.5, 17, 4.4, 2.5, 30, lf) + ell(12.2, 14, 4, 2.3, -35, lf) + ell(16, 10.8, 3.2, 2.4, -90, lf);
      g += `<circle cx="20.8" cy="21" r="2.6" fill="#9be463" ${ST}/><circle cx="11.5" cy="22.5" r="2.2" fill="#9be463" ${ST}/>`;
    }else{
      g += stem(16, 25, 16, 11, 1.8, gr);
      g += ell(9, 14, 4.2, 2.3, -35, lf) + ell(23, 13, 4.2, 2.3, 35, lf) + ell(16, 8.6, 3.4, 2.4, -90, lf);
      const fr = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ff4d5a" ${ST}/><path d="M${x - r * 0.45} ${y - r * 0.5}a${r * 0.7} ${r * 0.7} 0 0 1 ${r * 0.6} ${-r * 0.1}" stroke="#ffd2d6" stroke-width="1.1" fill="none" stroke-linecap="round"/><path d="M${x - 1.6} ${y - r + 0.3}l1.6 -1.6 1.6 1.6z" fill="#3f9a3a" ${ST}/>`;
      g += fr(21.4, 20.4, 4.1) + fr(10.8, 21.4, 3.7) + fr(15.8, 16.2, 3.6);
    }
  }else{                     /* 뿌리 — 깃털 잎 + 흙 위로 주황 뿌리 어깨 */
    const lf = '#5ccf5a', dk = '#2f9a46';
    const frond = (x, ang, len) => {
      const r = ang * Math.PI / 180, x1 = x + Math.sin(r) * len, y1 = 24 - Math.cos(r) * len;
      return stem(x, 24.4, x1, y1, 1.3, dk) + ell(x1, y1 - 0.4, 2.2, 3.4, ang, lf);
    };
    if(stage === 0){
      g += frond(13.5, -24, 7.5) + frond(18.5, 24, 7.5) + frond(16, 0, 8.5);
    }else if(stage === 1){
      g += frond(12.5, -34, 9) + frond(19.5, 34, 9) + frond(16, 0, 11) + frond(14.5, -14, 8) + frond(17.5, 14, 8);
    }else{
      g += frond(11.5, -40, 11) + frond(20.5, 40, 11) + frond(16, 0, 13.5) + frond(13.5, -18, 12) + frond(18.5, 18, 12);
      g += `<path d="M9.6 25c0-4.4 2.8-6.6 6.4-6.6s6.4 2.2 6.4 6.6z" fill="#ff8a2a" ${ST}/><path d="M11.8 22.2c1.1-1.1 2.6-1.6 4.2-1.6" stroke="#ffd0a0" stroke-width="1" fill="none" stroke-linecap="round"/>`;
    }
    if(stage < 2) g += `<path d="M13 24.8c0-1.6 1.4-2.6 3-2.6s3 1 3 2.6z" fill="#ff9a3a" ${ST}/>`;
  }
  if(stage === 2) g += STAR;
  return g;
}
function cropSymbols(){
  let s = '';
  for(let c = 1; c <= 4; c++) for(let st = 0; st < 3; st++){
    s += `<symbol id="szf-op-crop-${c}-${st}" viewBox="0 0 32 32">${cropMarkup(c, st)}</symbol>`;
  }
  return s;
}

/* ───────────── CSS — 팔레트 변수 · 스프라이트 위치(칸 표에서 생성) · 코드 폴백 · 연결관 ───────────── */
function buildCss(){
  const bg = `calc(var(--op-c)*${OP_GRID.cols}) calc(var(--op-c)*${OP_GRID.rows})`;
  const pos = n => { const k = OP_CELLS[n]; return k ? `calc(var(--op-c)*${-k.c}) calc(var(--op-c)*${-k.r})` : '0 0'; };
  let css = '';
  css += `:root{--op-c:56px;--op-atlas:none}`;
  Object.keys(PALETTES).forEach(p => {
    css += `.szf-op[data-op-pal="${p}"]{--op-g:${PALETTES[p].g};--op-r:${PALETTES[p].r}}`;
  });
  css += `.szf-op{--op-g:${PALETTES.moon.g};--op-r:${PALETTES.moon.r}}`;
  /* 땅 · 바위 · 안개 */
  css += `.szf-op-g,.szf-op-r,.szf-op-f{display:block;width:100%;height:100%;background-repeat:no-repeat;background-size:${bg};pointer-events:none}`;
  css += `.szf-op-g,.szf-op-r{background-color:var(--op-g);background-blend-mode:multiply;background-image:var(--op-atlas);background-position:${pos('ground')}}`;
  css += `.szf-op-f{background-color:#121a2e;background-image:var(--op-atlas);background-position:${pos('fog')}}`;
  css += `.szf-op-flip{transform:scaleX(-1)}`;
  /* 바위 — 투명 스프라이트가 '평소 땅 칸' 위에 선다(요소 자체가 땅 변형이고, 바위는 ::before/::after 두 겹).
     ::before = 칠하지 않은 칸(접지 그림자 + 가장자리 먹선), ::after = 바위 팔레트색(--op-r)을 곱한 바위를 스프라이트 알파로 오려 낸 것.
     그래서 바위 칸의 땅은 이웃 땅 칸과 픽셀까지 같고(네모 패치가 없다), 바위만 어두운 팔레트색을 띤다. 변형은 격자 자식 번호로 고른다(아래). */
  css += `.szf-op-r{position:relative}`;
  css += `.szf-op-r::before,.szf-op-r::after{content:"";position:absolute;inset:0;display:none;background-repeat:no-repeat;background-size:${bg};background-position:${pos('rock')}}`;
  css += `html.szf-op-atlas .szf-op-r::before,html.szf-op-atlas .szf-op-r::after{display:block}`;
  css += `.szf-op-r::before{background-image:var(--op-atlas)}`;
  css += `.szf-op-r::after{background-image:var(--op-atlas);background-color:var(--op-r);background-blend-mode:multiply;`
       + `-webkit-mask-image:var(--op-atlas-m,none);mask-image:var(--op-atlas-m,none);-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;`
       + `-webkit-mask-size:${bg};mask-size:${bg};-webkit-mask-position:${pos('rock')};mask-position:${pos('rock')}}`;
  css += `.szf-op-r.szf-op-flip::before,.szf-op-r.szf-op-flip::after{transform:scaleX(-1)}`;   /* 땅만 뒤집히고 바위는 그대로(이중 반전) */
  /* 땅 변형 3종 · 바위 모양 2종 — 화면 코드를 안 바꿔도 되게 격자 자식 번호로 섞는다(땅: 5n+2 → ground2, 7n+4 → ground3, 뒤가 이김 / 바위: 4n+3 → rock2).
     칸이 땅·바위 요소의 부모(직계)일 때만 적용되고, 아니면 기본 땅·바위 1이 그대로 보인다. ground(kind, variant) 의 data-v 는 땅 규칙을 덮어쓴다 */
  css += `:nth-child(5n+2)>.szf-op-g,:nth-child(5n+2)>.szf-op-r{background-position:${pos('ground2')}}:nth-child(7n+4)>.szf-op-g,:nth-child(7n+4)>.szf-op-r{background-position:${pos('ground3')}}`;
  css += `.szf-op-g[data-v="1"],.szf-op-r[data-v="1"]{background-position:${pos('ground')}}.szf-op-g[data-v="2"],.szf-op-r[data-v="2"]{background-position:${pos('ground2')}}.szf-op-g[data-v="3"],.szf-op-r[data-v="3"]{background-position:${pos('ground3')}}`;
  css += `:nth-child(4n+3)>.szf-op-r::before,:nth-child(4n+3)>.szf-op-r::after{background-position:${pos('rock2')}}:nth-child(4n+3)>.szf-op-r::after{-webkit-mask-position:${pos('rock2')};mask-position:${pos('rock2')}}`;
  css += `.szf-op-r[data-rv="1"]::before,.szf-op-r[data-rv="1"]::after{background-position:${pos('rock')}}.szf-op-r[data-rv="1"]::after{-webkit-mask-position:${pos('rock')};mask-position:${pos('rock')}}`;
  css += `.szf-op-r[data-rv="2"]::before,.szf-op-r[data-rv="2"]::after{background-position:${pos('rock2')}}.szf-op-r[data-rv="2"]::after{-webkit-mask-position:${pos('rock2')};mask-position:${pos('rock2')}}`;
  css += `html:not(.szf-op-atlas) .szf-op-g,html:not(.szf-op-atlas) .szf-op-r{background-image:radial-gradient(circle at 24% 30%,rgba(0,0,0,.13) 0 4.5%,transparent 5.5%),radial-gradient(circle at 71% 66%,rgba(255,255,255,.55) 0 3%,transparent 4%),radial-gradient(circle at 48% 82%,rgba(0,0,0,.10) 0 3%,transparent 4%);background-size:100% 100%}`;
  css += `html:not(.szf-op-atlas) .szf-op-r::after{display:block;background:radial-gradient(ellipse 34% 28% at 42% 52%,rgba(255,255,255,.4) 0 55%,rgba(0,0,0,.34) 100%) var(--op-r);background-size:100% 100%;-webkit-mask-image:radial-gradient(ellipse 34% 28% at 42% 52%,#000 0 98%,transparent 100%);mask-image:radial-gradient(ellipse 34% 28% at 42% 52%,#000 0 98%,transparent 100%);-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-position:0 0;mask-position:0 0;background-blend-mode:normal}`;
  css += `html:not(.szf-op-atlas) .szf-op-f{background-image:radial-gradient(ellipse at 30% 30%,rgba(120,150,220,.22),transparent 60%),radial-gradient(ellipse at 74% 70%,rgba(90,120,200,.16),transparent 62%);background-size:100% 100%}`;
  /* 스프라이트 */
  css += `.szf-op-sp{position:relative;display:block;flex:none;width:calc(var(--op-c)*var(--op-w,1));height:var(--op-c);pointer-events:none}`;
  css += `.szf-op-sp[data-sp="hub"]{--op-w:2}`;
  css += `.szf-op-base,.szf-op-scf{position:absolute;inset:0}`;
  css += `.szf-op-img{position:absolute;inset:0;display:none;background-image:var(--op-atlas);background-repeat:no-repeat;background-size:${bg}}`;
  css += `html.szf-op-atlas .szf-op-img{display:block}html.szf-op-atlas .szf-op-fb{display:none}`;
  Object.keys(OP_CELLS).forEach(n => { css += `.szf-op-img[data-i="${n}"]{background-position:${pos(n)}}`; });
  /* 코드 폴백 — 받침 + 색 둥근 상자 + 아이콘 */
  css += `.szf-op-fb{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}`;
  css += `.szf-op-fb::before{content:"";position:absolute;left:11%;right:11%;bottom:9%;height:19%;border-radius:22%;background:linear-gradient(#efe6d0,#c9bfa6);box-shadow:0 1px 0 rgba(0,0,0,.35)}`;
  css += `.szf-op-fb i{position:relative;display:flex;align-items:center;justify-content:center;width:62%;height:62%;margin-top:-6%;border-radius:26%;`
       + `background:linear-gradient(150deg,var(--fb1),var(--fb2));border:max(1.5px,calc(var(--op-c)*.035)) solid #1a1626;`
       + `box-shadow:inset 0 calc(var(--op-c)*.04) 0 rgba(255,255,255,.45),inset 0 calc(var(--op-c)*-.05) 0 rgba(0,0,0,.22),0 calc(var(--op-c)*.03) calc(var(--op-c)*.06) rgba(0,0,0,.4);color:#fff}`;
  css += `.szf-op-sp[data-sp="hub"] .szf-op-fb i{width:34%;border-radius:34%}`;
  css += `.szf-op-fb svg{width:64%;height:64%;stroke-width:2;filter:drop-shadow(0 1px 0 rgba(0,0,0,.35))}`;
  css += `.szf-op-scf .szf-op-fb i{background:repeating-linear-gradient(135deg,#ffc22e 0 22%,#2a2230 22% 44%);color:transparent}`;
  /* 상태 */
  css += `.szf-op-scf{display:none}.szf-op-sp.is-build .szf-op-scf,.szf-op-sp.is-moving .szf-op-scf{display:block}`;
  css += `.szf-op-sp.is-build .szf-op-base{opacity:.35}.szf-op-sp.is-moving{opacity:.8}`;
  css += `.szf-op-sp.is-idle{filter:saturate(.6) brightness(.86)}`;
  css += `.szf-op-sp.is-off{filter:grayscale(1) brightness(.62)}`;
  css += `.szf-op-sp.is-link{filter:grayscale(1) brightness(.8) contrast(.92)}`;
  css += `.szf-op-sp.is-ghost{opacity:.55}`;
  css += `.szf-op-bk{position:absolute;right:6%;top:6%;width:30%;height:30%;display:none;align-items:center;justify-content:center;border-radius:50%;background:#1a1626;color:#ffb86b;border:1.5px solid #ffb86b}`;
  css += `.szf-op-sp.is-link .szf-op-bk{display:flex}.szf-op-bk svg{width:68%;height:68%}`;
  css += `.szf-op-bk::after{content:"";position:absolute;left:14%;right:14%;top:48%;height:2px;background:#ff5a6e;transform:rotate(-40deg)}`;
  /* 연결관 */
  css += `.szf-op-tb{position:absolute;inset:0;width:100%;height:100%;overflow:visible}`;
  css += `.szf-op-tb .tb-o{stroke:#0d1226;fill:none;stroke-linecap:butt}.szf-op-tb .tb-b{stroke:#4b5b86;fill:none;stroke-linecap:butt}.szf-op-tb .tb-h{stroke:#8fa2d4;fill:none;stroke-linecap:butt;opacity:.55}`;
  css += `.szf-op-tb .tb-c{fill:#0d1226}.szf-op-tb .tb-d{fill:#4b5b86}.szf-op-tb .tb-e{fill:#8fa2d4;opacity:.5}`;
  css += `.szf-op-tb .tb-f{fill:none;stroke:#ffd86b;stroke-width:5;stroke-linecap:round;stroke-dasharray:.1 13;animation:szf-op-flow 1.1s linear infinite}`;
  css += `.szf-op-tb.is-water .tb-f{stroke:#7ce7ff}`;
  css += `.szf-op-tb.is-dry .tb-f{animation:none;opacity:0}.szf-op-tb.is-dry .tb-b{stroke:#39435f}`;
  css += `@keyframes szf-op-flow{to{stroke-dashoffset:-13.1}}`;
  css += `@media (prefers-reduced-motion:reduce){.szf-op-tb .tb-f{animation:none;stroke-dasharray:.1 13}}`;
  /* 작물 */
  css += `.szf-op-crop{display:block;width:100%;height:100%;overflow:visible}`;
  return css;
}

/* ───────────── DOM 기반 (HAS_DOM 일 때만) ───────────── */
let cssDone = false, defsDone = false;
function ensureCss(){
  if(!HAS_DOM || cssDone) return;
  cssDone = true;
  const st = document.createElement('style');
  st.id = 'szf-op-art-css';
  st.textContent = buildCss();
  (document.head || document.documentElement).appendChild(st);
}
function ensureDefs(){
  if(!HAS_DOM || defsDone) return;
  if(!document.body){ return; }
  defsDone = true;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('id', 'szf-op-defs');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  svg.innerHTML = cropSymbols();
  document.body.appendChild(svg);
}

/* 아틀라스 로더 — 받으면 --op-atlas 와 html.szf-op-atlas 를 켠다. 실패하면 'code'. decode() 는 쓰지 않는다(숨은 탭·일부 웹뷰에서 끝내 응답하지 않는다) */
let state = 'loading', started = false, readyP = null;
const atlasUrl = x => ATLAS_DIR + 'atlas' + (x === 2 ? '@2x' : '') + '.webp?v=' + OP_V;
function imageSetValue(){
  const u1 = atlasUrl(1), u2 = atlasUrl(2);
  const sup = (typeof CSS !== 'undefined' && CSS.supports) ? CSS.supports.bind(CSS) : () => false;
  if(sup('background-image', 'image-set(url(a.png) 1x, url(b.png) 2x)')) return `image-set(url("${u1}") 1x, url("${u2}") 2x)`;
  if(sup('background-image', '-webkit-image-set(url(a.png) 1x, url(b.png) 2x)')) return `-webkit-image-set(url("${u1}") 1x, url("${u2}") 2x)`;
  return `url("${((root.devicePixelRatio || 1) >= 1.5) ? u2 : u1}")`;
}
function applyAtlas(){
  if(!HAS_DOM) return;
  const el = document.documentElement;
  el.style.setProperty('--op-atlas', imageSetValue());
  el.style.setProperty('--op-atlas-m', 'url("' + atlasUrl(((root.devicePixelRatio || 1) >= 1.5) ? 2 : 1) + '")');   /* 바위 마스크용 — image-set 은 마스크에서 못 믿으니 로드한 그 파일 한 장 */
  el.classList.add('szf-op-atlas');
}
function start(){
  if(started) return readyP;
  started = true;
  ensureCss();
  readyP = new Promise(res => {
    if(!HAS_DOM || typeof Image === 'undefined'){ state = 'code'; res('code'); return; }
    let done = false, tm = 0;
    const img = new Image();
    img.onload = () => { state = 'atlas'; applyAtlas(); if(!done){ done = true; clearTimeout(tm); res('atlas'); } };
    img.onerror = () => { if(!done){ done = true; clearTimeout(tm); state = 'code'; res('code'); } };
    tm = setTimeout(() => { if(!done){ done = true; state = 'code'; res('code'); } }, 8000);   /* 늦게라도 오면 onload 가 다시 켠다 */
    img.src = atlasUrl(((root.devicePixelRatio || 1) >= 1.5) ? 2 : 1);
  });
  return readyP;
}

/* ───────────── 공개 API ───────────── */
const mk = (tag, cls) => { const e = document.createElement(tag); if(cls) e.className = cls; return e; };

function rect(name, scale){
  const k = OP_CELLS[name];
  if(!k) return null;
  const s = (scale || 1) * CELL;
  return { x: k.c * s, y: k.r * s, w: k.w * s, h: k.h * s };
}

function fbBox(name){
  const fb = mk('div', 'szf-op-fb');
  const c = FB[name] || ['#8fa2d4', '#3b4a70'];
  const i = mk('i');
  i.style.setProperty('--fb1', c[0]);
  i.style.setProperty('--fb2', c[1]);
  i.innerHTML = icon(name === 'scaffold' ? 'hurry' : name, 24);
  fb.appendChild(i);
  return fb;
}
function layer(name, cls){
  const L = mk('div', cls);
  const im = mk('div', 'szf-op-img');
  im.dataset.i = name;
  L.appendChild(im);
  L.appendChild(fbBox(name));
  return L;
}

function tubeSvg(mask, kind){
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('class', 'szf-op-tb' + (kind === 'water' ? ' is-water' : ''));
  svg.setAttribute('aria-hidden', 'true');
  const arms = [[1, '32 32 32 0'], [2, '32 32 64 32'], [4, '32 32 32 64'], [8, '32 32 0 32']];
  const on = arms.filter(a => (mask & a[0]));
  const path = a => { const p = a[1].split(' '); return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}`; };
  let h = '';
  /* 바깥 먹선 → 몸통 → 하이라이트 → 중심 원 → 흐르는 빛 */
  on.forEach(a => { h += `<path class="tb-o" stroke-width="21" d="${path(a)}"/>`; });
  h += `<circle class="tb-c" cx="32" cy="32" r="10.5"/>`;
  on.forEach(a => { h += `<path class="tb-b" stroke-width="15" d="${path(a)}"/>`; });
  h += `<circle class="tb-d" cx="32" cy="32" r="7.5"/>`;
  on.forEach(a => { h += `<path class="tb-h" stroke-width="4" d="${path(a)}" transform="translate(0 -2.4)"/>`; });
  h += `<circle class="tb-e" cx="32" cy="30" r="3"/>`;
  on.forEach(a => { h += `<path class="tb-f" d="${path(a)}"/>`; });
  svg.innerHTML = h;
  return svg;
}

function sprite(name, opts){
  if(!HAS_DOM) return null;
  start();
  const o = opts || {};
  const el = mk('div', 'szf-op-sp');
  el.dataset.sp = name;
  if(name === 'tube'){
    el.appendChild(tubeSvg(o.mask | 0, o.kind));
  }else{
    el.appendChild(layer(name, 'szf-op-base'));
    if(name !== 'scaffold') el.appendChild(layer('scaffold', 'szf-op-scf'));
    const bk = mk('div', 'szf-op-bk');
    bk.innerHTML = icon('link', 14);
    el.appendChild(bk);
  }
  if(o.state) el.classList.add('is-' + o.state);
  return el;
}

const api = SZF.opArt = {
  VERSION: OP_V,
  GRID: OP_GRID,
  CELLS: OP_CELLS,
  ANCHORS: OP_ANCHORS,
  PALETTES: PALETTES,
  ready(){ return start(); },
  mode(){ return state; },
  rect: rect,
  sprite: sprite,
  module(id, opts){ return sprite(id, opts); },
  ground(kind, variant){            /* variant(선택) 땅 1~3 / 바위 1~2 — 모양 고정. 안 주면 격자 자식 번호로 CSS 가 섞는다 */
    if(!HAS_DOM) return null;
    start();
    const k = kind === 'rock' ? 'r' : (kind === 'fog' ? 'f' : 'g');
    const el = mk('div', 'szf-op-' + k);
    if(k === 'g' && variant >= 1 && variant <= 3) el.dataset.v = String(variant | 0);
    if(k === 'r' && (variant === 1 || variant === 2)) el.dataset.rv = String(variant);   /* 바위: variant 로 모양 고정(땅은 칸 번호 규칙 그대로) */
    return el;
  },
  crop(crop, stage){
    if(!HAS_DOM) return null;
    ensureCss(); ensureDefs();
    const c = Math.min(4, Math.max(1, crop | 0)), s = Math.min(2, Math.max(0, stage | 0));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'szf-op-crop');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#szf-op-crop-' + c + '-' + s);
    svg.appendChild(u);
    return svg;
  },
  cropMarkup: cropMarkup,          /* 시험·미리보기용 — 화면은 crop() 을 쓴다 */
  icon: icon,
  iconNames: Object.keys(ICON),
  palette(pal){ const p = PALETTES[pal] || PALETTES.moon; return { g: p.g, r: p.r }; },
  applyPal(el, pal){ if(el) el.dataset.opPal = PALETTES[pal] ? pal : 'moon'; },
  refresh(){ if(state === 'atlas') applyAtlas(); },
  css: buildCss
};

if(HAS_DOM){
  ensureCss();
  if(document.body) ensureDefs();
  else document.addEventListener('DOMContentLoaded', ensureDefs, { once: true });
}
})();
