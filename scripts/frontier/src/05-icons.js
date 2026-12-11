/* 아이콘 한 벌 — 선 굵기 1.8 · 둥근 끝 · 24칸. 이모지는 기기마다 달라서 쓰지 않는다.
   SZF.icon(name, size?, cls?) → SVG 문자열(currentColor 를 따른다).  SZF.emblem(bloc, size?) → 연합 문양(색 + 도형).
   새 그림은 여기에만 추가한다 — 화면 모듈이 제각각 그리면 한 벌로 보이지 않는다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};

const HEART = 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z';
const STAR = 'M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1L3.2 9.6l6.1-.8z';
const DOT = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;

const I = {
  /* 탭 */
  map:    `<circle cx="12" cy="12" r="2.2"/><ellipse cx="12" cy="12" rx="9.2" ry="4" transform="rotate(-28 12 12)"/>${DOT(19.3, 7.4, 1.2)}`,
  colony: `<path d="M4 18a8 8 0 0 1 16 0"/><path d="M2.5 18h19M12 10v8M8 12.2V18M16 12.2V18M12 6.2V3.8"/>${DOT(12, 3.2, 1)}`,
  war:    `<circle cx="5" cy="6" r="2.1"/><circle cx="19" cy="6" r="2.1"/><circle cx="12" cy="18" r="2.5"/><path d="M6 7.9l4.7 8M18 7.9l-4.7 8M7.1 6h9.8"/>`,
  base:   `<path d="M4.6 9.6a8 8 0 0 0 9.8 9.8z"/><path d="M9.5 14.5l3.6-3.6"/><circle cx="14.4" cy="9.6" r="1.5"/><path d="M8 20.6h6.5M17.2 4.6a4 4 0 0 1 2.2 2.2M17.6 1.9A7 7 0 0 1 22.1 6.4"/>`,
  /* 자원 */
  prp:    `<path d="M12 3.2c3.2 3.9 5.6 6.9 5.6 10.1a5.6 5.6 0 0 1-11.2 0c0-3.2 2.4-6.2 5.6-10.1z"/><path d="M9.3 14a2.9 2.9 0 0 0 2.3 2.8"/>`,
  aly:    `<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 12l7.6-4.4M12 12v8.8M12 12L4.4 7.6"/>`,
  dat:    `<path d="M3 12.5h3l2-6.5 3.5 12 3-9 1.5 3.5H21"/>`,
  /* 공통 */
  star:   `<path d="${STAR}"/>`,
  starf:  `<path d="${STAR}" fill="currentColor"/>`,
  heart:  `<path d="${HEART}"/>`,
  heartf: `<path d="${HEART}" fill="currentColor"/>`,
  lock:   `<rect x="5" y="10.5" width="14" height="9.5" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>${DOT(12, 15.2, 1.1)}`,
  launch: `<path d="M12 2.8c3 2.3 4.4 5.6 4.4 9.2l-1.6 4H9.2l-1.6-4c0-3.6 1.4-6.9 4.4-9.2z"/><circle cx="12" cy="9.5" r="1.6"/><path d="M7.8 13.6L5 17.2l3.4-.7M16.2 13.6l2.8 3.6-3.4-.7M10.5 18.6c0 1.2.6 1.9 1.5 2.9.9-1 1.5-1.7 1.5-2.9"/>`,
  retry:  `<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.8 3.6v4.6h-4.6"/>`,
  back:   `<path d="M14.5 5.5L8 12l6.5 6.5"/>`,
  next:   `<path d="M9.5 5.5L16 12l-6.5 6.5"/>`,
  up:     `<path d="M5.5 14.5L12 8l6.5 6.5"/>`,
  down:   `<path d="M5.5 9.5L12 16l6.5-6.5"/>`,
  close:  `<path d="M6 6l12 12M18 6L6 18"/>`,
  check:  `<path d="M5 12.5l4.5 4.5L19 7.5"/>`,
  plus:   `<path d="M12 5v14M5 12h14"/>`,
  gear:   `<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.7M12 18.5v2.7M2.8 12h2.7M18.5 12h2.7M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M18.5 5.5l-1.9 1.9M7.4 16.6l-1.9 1.9"/>`,
  book:   `<path d="M5 4.5h10.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10.5M9 8.5h6"/>`,
  tech:   `<path d="M9.5 3.5h5M10.5 3.5v5.2L5.6 17.5a2 2 0 0 0 1.8 3h9.2a2 2 0 0 0 1.8-3L13.5 8.7V3.5"/><path d="M8.2 15h7.6"/>`,
  pod:    `<path d="M4 9a8 8 0 0 1 16 0z"/><path d="M4.4 9l5.2 7M19.6 9l-5.2 7M12 9v7"/><rect x="9.2" y="16" width="5.6" height="4.6" rx="1.5"/>`,
  clock:  `<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>`,
  share:  `<circle cx="6" cy="12" r="2.2"/><circle cx="17.5" cy="6" r="2.2"/><circle cx="17.5" cy="18" r="2.2"/><path d="M8 11l7.5-4M8 13l7.5 4"/>`,
  sound:  `<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>`,
  mute:   `<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>`,
  info:   `<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/>${DOT(12, 7.8, 1)}`,
  gift:   `<rect x="4" y="9.5" width="16" height="10.5" rx="1.6"/><path d="M3 9.5h18M12 9.5V20M12 9.5c-2.2-4.6-6.6-3.4-4.8 0M12 9.5c2.2-4.6 6.6-3.4 4.8 0"/>`,
  flag:   `<path d="M6 21V4M6 5h11.5l-2.6 3.5 2.6 3.5H6"/>`,
  cal:    `<rect x="3.5" y="5" width="17" height="15.5" rx="2.6"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`,
  mail:   `<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M4.2 7.6l7.8 6 7.8-6"/>`,
  save:   `<path d="M5 4.5h11l3 3v12H5z"/><path d="M8.5 4.5v5h6v-5M8.5 19.5v-6h7v6"/>`,
  globe:  `<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17"/>`,
  users:  `<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.3"/><path d="M16.2 14.2a4.6 4.6 0 0 1 4.6 4.8"/>`,
  trophy: `<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 5.5H4.5c0 3 1.5 4.5 3.7 4.8M16 5.5h3.5c0 3-1.5 4.5-3.7 4.8M12 13v4M8.5 20h7M10 17h4"/>`,
  bolt:   `<path d="M13 2.8L5.5 13.5H11l-1 7.7 7.5-10.7H12z"/>`,
  home:   `<circle cx="12" cy="12" r="8.5"/><path d="M3.9 10c3 .5 4-1.6 6.4-1s2 3.6 4.6 3.6 2.5-2.6 5.3-2.1M7 18.6c1-2 3-2.6 5-1.6s3.4.5 4.9-1"/>`,
  eye:    `<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>`,
  /* 미션 목표 */
  tr:     `<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 17.2c5.2-1 2-9.2 10-10.6" stroke-dasharray="2.4 2.8"/>`,
  lk:     `<circle cx="5" cy="12" r="2.4"/><circle cx="12" cy="12" r="2.4"/><circle cx="19" cy="12" r="2.4"/><path d="M7.4 12h2.2M14.4 12h2.2"/>`,
  gz:     `<circle cx="9.5" cy="14.5" r="5"/>${DOT(9.5, 14.5, 1.3)}<path d="M15 5a8.6 8.6 0 0 1 4 4M17.6 2.4a12.4 12.4 0 0 1 4 4"/>`,
  fv:     `${DOT(12, 12, 1.7)}<ellipse cx="12" cy="12" rx="9.2" ry="3.6"/><ellipse cx="12" cy="12" rx="9.2" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.2" ry="3.6" transform="rotate(120 12 12)"/>`,
  cb:     `<path d="M9.5 14.5l5-5"/><path d="M11 6.6l1.3-1.3a4 4 0 0 1 5.7 5.7L16.7 12.3M13 17.4l-1.3 1.3A4 4 0 0 1 6 13L7.3 11.7"/>`,
  bs:     `<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.6"/>${DOT(12, 17.1, 1)}`,
  pr:     `<path d="M4.5 16a7.5 7.5 0 0 1 15 0"/><path d="M12 16l3.6-5.2M3 19.6h18"/>${DOT(12, 16, 1.3)}`,
  ir:     `<path d="${HEART}"/><path d="M11 11.6l1.2-.8v4.8"/>`,
  al:     `<rect x="3.5" y="4.5" width="7.6" height="7.6" rx="2.2"/><rect x="12.9" y="11.9" width="7.6" height="7.6" rx="2.2"/><path d="M11.1 8.3h3.6a2 2 0 0 1 2 2v1.6"/>`,
  /* 섹터 변주 */
  dust:   `${DOT(6, 8, 1.2)}<circle cx="12" cy="6" r="1.9"/>${DOT(18, 10, 1.2)}<circle cx="8" cy="15" r="2.3"/><circle cx="16.2" cy="17" r="1.7"/>${DOT(12.6, 11.4, 1)}`,
  cold:   `<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.6 4.9L12 7l2.4-2.1M9.6 19.1L12 17l2.4 2.1"/>`,
  /* 건물 */
  ice:    `<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 8v8M8.5 10l7 4M15.5 10l-7 4"/>`,
  foundry:`<path d="M3.5 20V10.5l5 3.4v-3.4l5 3.4V5.5h3.6l1.4 14.5z"/><path d="M7 16.8h2M12 16.8h2"/>`,
  obs:    `<path d="M4 13.2l11-6.2 2 3.6-11 6.2z"/><path d="M15 7l3.4-1.9 2 3.6L17 10.6M10 15.6L8 21M10 15.6l3 5.4"/>`,
  relay:  `<path d="M12 9v12M8 21h8"/><circle cx="12" cy="7" r="1.7"/><path d="M7.4 3.4a6.4 6.4 0 0 0 0 7.2M16.6 3.4a6.4 6.4 0 0 1 0 7.2"/>`,
  /* 전쟁 */
  fleet:  `<path d="M12 4l3 6H9zM6 13l3 6H3zM18 13l3 6h-6z"/>`,
  yard:   `<path d="M14.6 6.4a4 4 0 0 0 5 5L11 20a2.1 2.1 0 0 1-3-3l8.6-8.6"/>`,
  shield: `<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V6z"/>`,
  move:   `<path d="M4 12h14M13 6.5l5.5 5.5-5.5 5.5"/>`,
  arm:    `<path d="M12 3.8l4.6 9.2H7.4z"/><path d="M12 16v5M9.5 18.5h5"/>`,
  jam:    `<path d="M3.5 12c2-4.2 4.2-4.2 6.2 0s4.2 4.2 6.2 0 3.2-3 4.6-1"/><path d="M5 19L19 5"/>`,
  cut:    `<path d="M4 12h5M15 12h5"/><path d="M10.5 8.5l3 7M13.5 8.5l-3 7"/>`,
  debris: `<circle cx="12" cy="12" r="8.5" stroke-dasharray="1.6 3.4"/>${DOT(9.5, 10.5, 1.2)}${DOT(14.5, 12.5, 1)}${DOT(11, 15, .9)}`,
  hub:    `<circle cx="12" cy="12" r="8.6"/><path d="M12 7.2l1.5 3.1 3.4.4-2.5 2.4.6 3.4-3-1.7-3 1.7.6-3.4-2.5-2.4 3.4-.4z" fill="currentColor" stroke="none"/>`,
  /* 정거장(71-station) — 탭 · 악수 · 오는 빛 · 숨김 · 몸짓 8가지(em0~em7) */
  station:`<circle cx="12" cy="12" r="3.1"/><circle cx="12" cy="12" r="8.4"/><path d="M12 3.6V1.9M12 22.1v-1.7M3.6 12H1.9M22.1 12h-1.7"/>`,
  shake:  `<path d="M2.6 10.2l4.4-2.6 4.2 1.6 2.6-1.5 3.6.9 4.2 3.2-3.5 3.9"/><path d="M2.6 10.2l4 4.6a1.6 1.6 0 0 0 2.3 0l.5-.6M9.4 15.3l2.3 2.3a1.5 1.5 0 0 0 2.2 0l.5-.7M14.1 16.9l1.5 1.5a1.4 1.4 0 0 0 2 0l1.8-2"/>`,
  beam:   `<circle cx="18.2" cy="12" r="2.4"/><path d="M2.8 12h9.4M4.8 8.6h6M4.8 15.4h6"/>`,
  eyeoff: `<path d="M2.5 12s3.5-6.5 9.5-6.5c1.5 0 2.9.4 4.1 1M21.5 12s-1.3 2.4-3.6 4.2M9.5 18.1c.8.3 1.6.4 2.5.4"/><path d="M4 4l16 16"/><path d="M9.6 9.8a2.8 2.8 0 0 0 3.9 3.9"/>`,
  em0:    `<path d="M8 11.5V6.7a1.3 1.3 0 0 1 2.6 0v4.3M10.6 10.6V5.3a1.3 1.3 0 0 1 2.6 0v5.2M13.2 10.6V6.5a1.3 1.3 0 0 1 2.6 0v6.8c0 4.1-2.2 6.7-5.5 6.7-2.6 0-4.2-1.7-5.2-3.7L3.9 12.8a1.3 1.3 0 0 1 2.3-1.1L8 14.4"/>`,
  em1:    `<circle cx="11.5" cy="14" r="5.6"/><path d="M4 7.4l9.6 1.8M13.6 9.2l3.6-3.6"/>${DOT(9.6, 13.4, 1)}${DOT(13.6, 13.4, 1)}`,
  em2:    `<path d="M7 11v8.6H4.4V11z"/><path d="M7 11l3.3-6.1a1.8 1.8 0 0 1 3.3 1.5L12.8 10H18a2 2 0 0 1 2 2.4l-1.2 5.6a2 2 0 0 1-2 1.6H7"/>`,
  em3:    `<path d="M6.8 14.6l3.7-3.7a1.4 1.4 0 0 1 2 2l-3.1 3.1M12.5 10.9l2.4-2.4a1.4 1.4 0 0 1 2 2L13.2 14.3M9.4 16a3.2 3.2 0 0 0 4.4.1l3.2-3.1"/><path d="M5 6.3l1.3 1.6M9.4 3.6l.5 2.1M3.4 10.4l2 .5"/>`,
  em4:    `<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="15.4" r="2"/>${DOT(9, 9.6, 1.1)}${DOT(15, 9.6, 1.1)}`,
  em5:    `<circle cx="12" cy="12" r="8.6"/><path d="M8.5 16.4c1-1.1 2.2-1.6 3.5-1.6s2.5.5 3.5 1.6M7.8 9l2.4.9M16.2 9l-2.4.9"/>`,
  em6:    `<path d="${HEART}"/><path d="M8.5 11.5l2.5 2.5 4.2-4.6"/>`,
  em7:    `<path d="M12 2.8c3 2.3 4.4 5.6 4.4 9.2l-1.6 4H9.2l-1.6-4c0-3.6 1.4-6.9 4.4-9.2z"/><circle cx="12" cy="9.5" r="1.6"/><path d="M10.5 18.6c0 1.2.6 1.9 1.5 2.9.9-1 1.5-1.7 1.5-2.9"/>`,
  /* 흔적·도전장(72-traces) */
  beacon: `<path d="M12 21V11.4M8.6 21h6.8"/><circle cx="12" cy="9.2" r="1.7"/><path d="M7.7 5.4a6 6 0 0 0 0 7.6M16.3 5.4a6 6 0 0 1 0 7.6M4.9 3.3a9.6 9.6 0 0 0 0 11.8M19.1 3.3a9.6 9.6 0 0 1 0 11.8"/>`,
  chal:   `<path d="M5 21V3.2M5 4.6h9.6l-2.1 3.1 2.1 3.1H5"/><path d="M18.4 13.6l-2.6 3.6h3L16.6 21"/>`
};

SZF.icon = function(name, size, cls){
  const body = I[name] || I.info;
  const s = size || 20;
  return `<svg class="szf-i${cls ? ' ' + cls : ''}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
};
SZF.icon.names = Object.keys(I);

/* 연합 문양 — 색만으로 구분하지 않게 도형을 같이 쓴다(색각 배려). 색은 SZF.data.BLOCS 가 원천이고 여기는 못 읽을 때의 기본값. */
const HEX = { commons:'#4DA3FF', league:'#FF9A3C', assembly:'#7BE08A', choir:'#E070C0', free:'#A8B4C8', lantern:'#3FD9C4', none:'#6B7690' };
const E = {
  commons: c => `<circle cx="12" cy="12" r="10" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.6"/>` +
    [0, 60, 120, 180, 240, 300].map(a => { const r = a * Math.PI / 180; return `<circle cx="${(12 + 5.6 * Math.cos(r)).toFixed(2)}" cy="${(12 + 5.6 * Math.sin(r)).toFixed(2)}" r="1.35" fill="${c}"/>`; }).join('') +
    `<circle cx="12" cy="12" r="1.9" fill="${c}"/>`,
  league: c => `<path d="M12 2.6l10 17.6H2z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.6 17.4v-5.2M15.4 17.4v-5.2M7.4 12.2h9.2" stroke="${c}" stroke-width="1.7" stroke-linecap="round" fill="none"/>`,
  assembly: c => `<rect x="2.8" y="2.8" width="18.4" height="18.4" rx="3.4" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.6"/><circle cx="12" cy="12" r="5.4" fill="none" stroke="${c}" stroke-width="1.5"/><circle cx="14.2" cy="10" r="1.7" fill="${c}"/>`,
  choir: c => `<path d="M12 1.8l8.8 5.1v10.2L12 22.2l-8.8-5.1V6.9z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 9.4a3.6 3.6 0 0 1 0 5.2M11.6 7.6a6.2 6.2 0 0 1 0 8.8M14.2 5.9a8.8 8.8 0 0 1 0 12.2" stroke="${c}" stroke-width="1.5" stroke-linecap="round" fill="none"/>`,
  free: c => `<path d="M12 1.8L22.2 12 12 22.2 1.8 12z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 12h8" stroke="${c}" stroke-width="1.7" stroke-linecap="round"/>`,
  lantern: c => `<path d="M12 1.9l10 7.3-3.8 11.8H5.8L2 9.2z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12.4" r="2.2" fill="${c}"/>`,
  none: c => `<circle cx="12" cy="12" r="9.4" fill="none" stroke="${c}" stroke-width="1.5" stroke-dasharray="2.2 3"/>`,
};
SZF.blocHex = function(id){
  const B = SZF.data && SZF.data.BLOCS && SZF.data.BLOCS[id];
  return (B && B.hex) || HEX[id] || HEX.none;
};
SZF.emblem = function(id, size){
  const s = size || 22, f = E[id] || E.none;
  return `<svg class="szf-emb" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${f(SZF.blocHex(id))}</svg>`;
};
})();
