/* 스페이스-Z: 은하 개척 — 콘텐츠 데이터 (섹터·목적지·연합·전선·이야기·기록 보관소)
 * 순수 데이터 + 작은 접근자. DOM·네트워크·시계 없음. 10-core.js 보다 먼저든 나중이든 로드 가능.
 * 원천: docs/spacez_frontier/DESIGN.md (§1 세계관, §4 미션, §5 경제, §6 전쟁). 어긋나면 DESIGN.md 가 이긴다.
 * 세계관 요지: 허구는 '도약' 하나(증인 캡슐 한 대) · 사람이 사는 곳은 약 25광년 안 · 아무도 죽지 않는다.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  /* ---------- 섹터 ---------- */
  // needStars / jumpPrp 는 DESIGN §4 확정값. 1~5 만 1차 공개(live).
  const NEED = [0, 10, 20, 32, 42, 56, 66, 78];
  const JUMP = [0, 40, 90, 160, 250, 360, 490, 640];
  const SEC_ROWS = [
    ['cradle', '요람', 'Cradle', 's040', null,
      '첫 구슬, 내가 켠다! 다녀올게, 지구야!', 'First bead, I will light it! Back soon, Earth!',
      '구슬 1호 점등 확인. 수고했어, 증인.', 'Bead one is lit. Good work, Witness.'],
    ['red', '붉은 개척지', 'Red Frontier', 's071', 'dust',
      '붉은 창문이 켜졌어! 화성이다!', 'Red windows are on! Hello, Mars!',
      '내 지시가 늦었어. 네 판단이 맞았어.', 'My order came late. Your call was right.'],
    ['giants', '거인의 영역', "Giants' Reach", 's034', null,
      '얼음이 연료래! 진짜 신기해!', 'Ice is fuel! That is so cool!',
      '그들의 계산도 틀리진 않았어.', 'Their math is not wrong either.'],
    ['rim', '얼음 변경', 'Ice Rim', 's048', 'cold',
      '답장이 오고 있어. 4년 걸려서!', 'A reply is coming. It took four years!',
      '답이 늦어도, 우리가 먼저 보내자.', 'Replies run late. We can still send first.'],
    ['neighbor', '이웃 별', 'Neighbor Stars', 's084', null,
      '잠깐, 이 구조 신호... 취소됐잖아?', 'Wait, this distress call... was cancelled?',
      '다들 옳았어. 그럼 시계부터 맞추자.', 'Everyone was right. So let us set one clock.'],
    ['dust', '요람과 무덤', 'Cradles & Graves', 's018', null,
      '별이 곧 터진대! 모두에게 알려야 해!', 'A star is about to blow! Tell everyone!',
      '처음으로 네 색이 같은 하늘을 봤어.', 'For once, four colours watched the same sky.'],
    ['beyond', '은하 너머', 'Beyond the Galaxy', 's022', null,
      '문이 네 개야. 열쇠도 네 개!', 'Four doors, four keys!',
      '관제소, 들려? 2만 6천 년 뒤에 닿겠네.', 'Control, hear me? It lands in 26,000 years.'],
    ['end', '시간의 끝', 'End of Time', 's073', null,
      '여긴 끝이 아니라 가장자리야.', 'This is not an end. It is an edge.',
      '알고 보니, 집이 제일 좋은 곳이었어.', 'Turns out home was the best place.']
  ];
  const SECTORS = SEC_ROWS.map(function (r, i) {
    return {
      n: i + 1, key: r[0], name: { ko: r[1], en: r[2] }, scene: r[3], live: i < 5,
      needStars: NEED[i], jumpPrp: JUMP[i], mut: r[4],
      open: { ko: r[5], en: r[6] }, close: { ko: r[7], en: r[8] }
    };
  });

  /* ---------- 목적지 47곳 ---------- */
  // 섹터별 난이도 완화 한도(엔진은 쉬워지는 쪽으로만 적용). 근거: design/campaign.md §2
  const MODS = [null,
    { floorMs: 1250, speedCap: 140 }, { floorMs: 950, speedCap: 190 }, { floorMs: 820, speedCap: 220 },
    { floorMs: 740, speedCap: 250 }, { floorMs: 680, speedCap: 270 }, { floorMs: 620, speedCap: 300 },
    { floorMs: 580, speedCap: 320 }, { floorMs: 540, speedCap: 340 }];
  const ALL_ON = { fuel: 1, beam: 1, items: 1, sat: 1 };

  const W = function () { return { t: 'win' }; };
  const GR = function (n) { return { t: 'graze', n: n }; };
  const HE = function (n) { return { t: 'hearts', n: n }; };
  const HI = function (n) { return { t: 'hits', n: n }; };
  const CO = function (n) { return { t: 'combo', n: n }; };
  const FE = function (n) { return { t: 'fever', n: n }; };
  const FU = function (n) { return { t: 'fuel', n: n }; };

  // 목표 종류별 별 조건 (campaign §6 을 stats 조건으로 옮김). c1 은 언제나 win.
  function starsFor(goal, fx) {
    if (fx) return [W(), fx[0], fx[1]];
    switch (goal.t) {
      case 'gz': return [W(), GR(Math.ceil(goal.n * 1.5)), GR(goal.n * 2)];
      case 'fv': return [W(), FE(goal.n + 1), FE(goal.n + 2)];
      case 'cb': return [W(), CO(Math.ceil(goal.n * 1.4)), CO(goal.n * 2)];
      case 'ir': return [W(), GR(8), CO(10)];
      case 'bs': return [W(), HE(2), HI(1)];
      case 'pr': return [W(), FU(0.25), FU(0.5)];
      default: return [W(), HE(2), HI(0)];   // tr · lk · al
    }
  }

  // 한 섹터 안에서 구불구불 올라가는 길. 아래 = 먼저, 위 = 나중. x 14~86, y 8~92.
  function pathXY(sec, i, k) {
    const y = k > 1 ? 8 + 84 * i / (k - 1) : 50;
    let x = 50 + 28 * Math.sin(sec * 0.9 + i * 1.25);
    x = Math.max(14, Math.min(86, x));
    return [Math.round(x), Math.round(y)];
  }

  // [id, sec, scene, kind, lean, z0, capS, goal, nameKo, nameEn, briefKo, briefEn, winKo, winEn, opts]
  // opts: feat(없으면 ALL_ON) · stars(c2,c3) · last · dim · fictional · noFail
  const T = function (n) { return { t: 'tr' }; };
  const ROWS = [
    ['m01', 1, 's008', 'orbit', 'obs', 0, 66, { t: 'lk', n: 1 }, '첫 구슬', 'First Bead',
      '구슬이 뜨면 위성 버튼을 두 번 눌러!', 'When the bead lights up, press the satellite button twice!',
      '첫 구슬 점등! 지구와 이어졌어.', 'First bead lit! Earth is linked.',
      { feat: { fuel: 0, beam: 0, items: 0, sat: 1 }, noFail: true, stars: [GR(8), GR(16)] }],
    ['m02', 1, 's020', 'home', null, 0, 60, { t: 'gz', n: 4 }, '구름 위 발사장', 'Cloud-Top Launch Pad',
      '바위 옆을 스치면 점수!', 'Brush past rocks to score!',
      '스치기 성공! 감 잡았어.', 'Nice grazing! You have the feel.',
      { feat: { fuel: 0, beam: 0, items: 0, sat: 0 }, stars: [GR(12), GR(24)] }],
    ['m03', 1, 's098', 'home', null, 0, 66, { t: 'gz', n: 8 }, '지구 관제소', 'Mission Control',
      '관제소 위로, 더 아슬아슬하게!', 'Over Mission Control, closer!',
      '잘했어. 관제소가 다 봤어.', 'Well done. Control saw it all.',
      { feat: { fuel: 0, beam: 0, items: 0, sat: 0 }, stars: [GR(20), GR(36)] }],
    ['m04', 1, 's050', 'home', null, 0, 66, { t: 'pr', f0: 0.55 }, '황도광 관측대', 'Zodiacal Watch',
      '연료가 적어. 탱커를 찾아!', 'Low on propellant: find a tanker!',
      '연료 보급 완료. 침착했어.', 'Tanked up. You stayed calm.',
      { feat: { fuel: 1, beam: 1, items: 0, sat: 0 }, stars: [FU(0.45), FU(0.7)] }],
    ['m05', 1, 's016', 'home', null, 0, 62, { t: 'cb', n: 5 }, '지구돋이', 'Earthrise',
      '지구가 떠올라. 콤보를 이어!', 'Earth rises. Keep the combo!',
      '저기가 우리 집이야.', 'That little dot is home.',
      { feat: { fuel: 1, beam: 1, items: 1, sat: 0 }, stars: [CO(8), CO(16)] }],
    ['m06', 1, 's085', 'colony', 'ice', 0, 66, { t: 'al', of: [{ t: 'lk', n: 2 }, { t: 'gz', n: 4 }] }, '달 기지', 'Lunar Base',
      '구슬 둘을 잇고 바위도 스쳐 봐.', 'Link two beads and graze four rocks.',
      '달 그늘의 얼음에 불이 켜졌어.', 'Lights on at the shadowed ice.',
      { last: true }],

    ['m07', 2, 's024', 'orbit', 'obs', 4, 70, { t: 'al', of: [{ t: 'gz', n: 8 }, { t: 'cb', n: 6 }] }, '화성 궤도', 'Mars Orbit',
      '화성 가는 길, 먼지 속을 스치자.', 'To Mars: graze through the dust.',
      '화성 도착! 지시는 몇 분 늦게 닿아.', 'At Mars! Orders land minutes late.', {}],
    ['m08', 2, 's075', 'colony', 'foundry', 4, 60, { t: 'ir' }, '화성 폭풍 기지', 'Mars Storm Base',
      '캡슐이 평소보다 적어. 조심조심!', 'Fewer pods than usual. Careful!',
      '폭풍을 뚫었어! 돔이 따뜻해.', 'Through the storm! The dome is warm.', { stars: [GR(14), CO(20)] }],
    ['m09', 2, 's060', 'colony', 'ice', 4, 95, { t: 'fv', n: 2 }, '세레스 돔', 'Ceres Dome',
      '별가루로 열병을 일으켜!', 'Spark the antiproton fever!',
      '열병 성공! 세레스에 불빛이!', 'Fever lit! Lights on at Ceres!', {}],
    ['m10', 2, 's039', 'wp', null, 4, 75, { t: 'gz', n: 12 }, '태양 관측', 'Solar Watch',
      '눈부신 빛 속을 아슬아슬하게.', 'Skim through the glare.',
      '관측 자료가 쏟아졌어!', 'The data is pouring in!', { dim: 0.45, stars: [GR(24), GR(44)] }],
    ['m11', 2, 's087', 'boss', null, 1, 88, { t: 'bs', id: 'canyon' }, '소행성 협곡', 'Canyon Run',
      '소행성 협곡을 돌파하라!', 'Break through the asteroid canyon!',
      '협곡 돌파! 벨트 너머가 보여.', 'Through the canyon! The belt is behind.', { last: true }],

    ['m12', 3, 's014', 'orbit', 'obs', 5, 74, { t: 'lk', n: 3 }, '목성계', 'Jovian System',
      '목성 둘레로 구슬 셋을 잇자.', 'Link three beads round Jupiter.',
      '목성이 한눈에 보여!', 'Jupiter fills the whole window!', {}],
    ['m13', 3, 's062', 'orbit', 'ice', 5, 72, { t: 'pr', f0: 0.45 }, '에우로파', 'Europa',
      '연료가 빠듯해. 아껴서 가자.', 'Tight on fuel: go easy.',
      '얼음 위성에 닿았어. 와!', 'Reached the ice moon. Wow!',
      { stars: [FU(0.2), FU(0.4)] }],
    ['m14', 3, 's035', 'colony', 'ice', 5, 70, { t: 'ir' }, '에우로파 얼음 아래 기지', 'Europa Under-Ice Base',
      '캡슐이 적어. 얼음 밑으로!', 'Few pods. Down under the ice!',
      '얼음이 방사선을 막아 줘.', 'The ice shields us from radiation.', { stars: [GR(14), CO(20)] }],
    ['m15', 3, 's028', 'wp', null, 5, 72, { t: 'gz', n: 16 }, '이오 통과', 'Io Pass',
      '화산 위를 아슬아슬하게!', 'Skim over the volcanoes!',
      '이오의 불꽃을 스쳤어!', 'You brushed past Io\'s fire!', { stars: [GR(20), GR(40)] }],
    ['m16', 3, 's002', 'orbit', 'ice', 5, 72, { t: 'cb', n: 10 }, '토성 고리', 'Ring Run',
      '고리 조각 사이로 콤보를 이어!', 'Chain combos through the rings!',
      '고리는 거의 물 얼음이야.', 'The rings are mostly water ice.', { stars: [CO(14), CO(24)] }],
    ['m17', 3, 's092', 'colony', 'ice', 4, 95, { t: 'al', of: [{ t: 'fv', n: 2 }, { t: 'gz', n: 6 }] }, '엔셀라두스', 'Enceladus',
      '얼음 분수를 스치며 열병을!', 'Graze the plumes and spark the fever!',
      '분수에서 물과 소금이 나와!', 'The plumes carry water and salt!', { last: true }],

    ['m18', 4, 's052', 'orbit', 'obs', 10, 75, { t: 'al', of: [{ t: 'gz', n: 16 }, { t: 'cb', n: 10 }] }, '천왕성', 'Uranus',
      '누운 행성 곁, 스치고 이어가!', 'By the tilted planet: graze, chain!',
      '옆으로 누워 굴러가는 행성!', 'A planet rolling on its side!', {}],
    ['m19', 4, 's036', 'orbit', 'ice', 10, 90, { t: 'pr', f0: 0.3 }, '해왕성', 'Neptune',
      '연료가 얼어붙는 곳이야.', 'Fuel runs cold out here.',
      '트리톤이 반짝여. 도착!', 'Triton glitters. Arrived!',
      { stars: [FU(0.45), FU(0.7)] }],
    ['m20', 4, 's058', 'orbit', 'foundry', 10, 80, { t: 'gz', n: 20 }, '명왕성과 카론', 'Pluto & Charon',
      '쌍둥이 천체 사이를 스치자.', 'Graze between the twin worlds.',
      '서로 마주 보며 도는 둘.', 'Two worlds facing each other.', { stars: [GR(40), GR(70)] }],
    ['m21', 4, 's045', 'colony', 'ice', 10, 90, { t: 'fv', n: 2 }, '카이퍼 설원 기지', 'Kuiper Tundra Base',
      '얼음 평원에서 열병을 둘!', 'Two fevers on the ice plain!',
      '설원에 첫 불빛이 켜졌어.', 'First light on the tundra.', {}],
    ['m22', 4, 's043', 'boss', null, 6, 85, { t: 'bs', id: 'shock' }, '종단 충격파', 'Termination Shock',
      '태양풍이 느려지는 경계야!', 'Where the solar wind slows!',
      '충격파 통과! 바깥이 가까워.', 'Shock crossed! Outside is near.', { last: true }],

    ['m23', 5, 's033', 'orbit', 'ice', 10, 100, { t: 'al', of: [{ t: 'fv', n: 2 }, { t: 'gz', n: 8 }] }, '오르트 관문', 'Oort Gate',
      '먼 길이야. 스치며 열병까지!', 'Long road: graze and spark a fever!',
      '혜성의 고향에 닿았어.', 'Reached the home of the comets.', {}],
    ['m24', 5, 's068', 'orbit', 'obs', 11, 106, { t: 'lk', n: 3 }, '프록시마 b', 'Proxima b',
      '붉은 별 곁에 구슬 셋을 잇자.', 'Link three beads by the red star.',
      '프록시마는 4.2광년 옆이야.', 'Proxima is 4.2 light-years away.', {}],
    ['m25', 5, 's078', 'colony', 'foundry', 11, 60, { t: 'ir' }, '붉은 저녁 정착지', 'Red Dusk Settlement',
      '캡슐이 적어. 저녁이 안 끝나.', 'Few pods. The evening never ends.',
      '해가 안 움직여. 계속 저녁!', 'The sun never moves. Evening forever!',
      { fictional: true }],
    ['m26', 5, 's097', 'wp', null, 12, 70, { t: 'cb', n: 15 }, '시리우스 쌍성', 'Sirius Binary',
      '두 별 사이, 콤보를 이어가!', 'Between two suns: keep chaining!',
      '한 별은 작은 백색왜성이야.', 'One of the pair is a white dwarf.', {}],
    ['m27', 5, 's059', 'wp', null, 12, 74, { t: 'al', of: [{ t: 'lk', n: 2 }, { t: 'gz', n: 10 }] }, '직녀와 견우', 'Vega & Altair',
      '구슬 둘을 잇고 스쳐 가자.', 'Link two beads and graze on.',
      '직녀 곁, 견우 곁, 점등!', 'Vega and Altair, both lit!', {}],
    ['m28', 5, 's021', 'wp', null, 11, 110, { t: 'fv', n: 3 }, '플레이아데스', 'Pleiades',
      '푸른 별떼에서 열병을 셋!', 'Three fevers in the blue star cluster!',
      '젊은 별들이 반짝여.', 'The young stars are sparkling.', { stars: [FE(4), CO(80)] }],
    ['m29', 5, 's047', 'boss', null, 13, 96, { t: 'bs', id: 'nova' }, '초신성 잔해', 'Nova Ring',
      '별이 남긴 고리를 돌파해!', 'Break through the ring a star left!',
      '중성미자가 빛보다 먼저 왔어.', 'The neutrinos came before the light.', { last: true }],

    ['m30', 6, 's007', 'wp', null, 16, 100, T(), '오리온 성운', 'Orion Nebula',
      '별이 태어나는 구름을 지나자.', 'Cross the cloud where stars are born.',
      '아기 별들이 눈을 떴어.', 'Baby stars just opened their eyes.', {}],
    ['m31', 6, 's001', 'wp', null, 16, 90, { t: 'ir' }, '말머리 성운', 'Horsehead Nebula',
      '몇 안 되는 캡슐로 말머리 곁을.', 'Past the horse\'s head on few pods.',
      '먼지 기둥이 말 모양이래.', 'A dust pillar shaped like a horse.', {}],
    ['m32', 6, 's012', 'wp', null, 16, 100, { t: 'pr', f0: 0.35 }, '창조의 기둥', 'Pillars of Creation',
      '연료가 적어. 기둥 사이로!', 'Low fuel: thread the pillars!',
      '기둥 끝에서 별이 자라고 있어.', 'Stars are growing at the pillar tips.',
      { stars: [FU(0.15), FU(0.3)] }],
    ['m33', 6, 's009', 'wp', null, 16, 95, { t: 'cb', n: 20 }, '게 성운', 'Crab Nebula',
      '펄서 곁에서 콤보를 이어!', 'Chain combos by the pulsar!',
      '펄서가 1초에 30번 깜박여.', 'The pulsar blinks 30 times a second.', {}],
    ['m34', 6, 's100', 'boss', null, 18, 70, { t: 'bs', id: 's2' }, '은하 중심', 'Galactic Center',
      'S2 별이 도는 사이를 빠져나가!', 'Slip between the S2 orbits!',
      'S2는 16년에 한 바퀴 돌아.', 'S2 takes about 16 years per lap.', { last: true }],

    ['m35', 7, 's049', 'wp', null, 20, 120, { t: 'al', of: [{ t: 'fv', n: 2 }, { t: 'gz', n: 10 }] }, '대마젤란은하', 'Large Magellanic Cloud',
      '은하 가장자리에서 두 가지를!', 'Two goals at the galaxy\'s edge!',
      '이웃 은하에 닿았어.', 'Reached a neighbouring galaxy.', {}],
    ['m36', 7, 's003', 'wp', null, 22, 90, { t: 'gz', n: 30 }, '안드로메다', 'Andromeda',
      '나선 팔 곁을 아슬아슬하게.', 'Graze along the spiral arms.',
      '250만 광년을 건너왔어!', 'Across 2.5 million light-years!', {}],
    ['m37', 7, 's074', 'wp', null, 20, 120, { t: 'fv', n: 4 }, '우주 그물', 'Cosmic Web',
      '그물 실 위에서 열병을 넷!', 'Four fevers on the web\'s threads!',
      '은하들이 실처럼 이어져 있어.', 'Galaxies strung like beads on threads.', {}],
    ['m38', 7, 's057', 'wp', null, 21, 90, { t: 'ir' }, '초공허', 'Deep Field Void',
      '거의 빈 곳. 캡슐도 몇 없어.', 'Almost empty here. Few pods, too.',
      '저 점 하나하나가 은하야.', 'Every dot out there is a galaxy.', {}],
    ['m39', 7, 's042', 'wp', null, 20, 120, { t: 'pr', f0: 0.3 }, '센타우루스 A', 'Centaurus A',
      '연료가 바닥이야. 아껴 가자.', 'Almost out. Go gently.',
      '먼지 띠 너머로 제트가 보여.', 'A jet shows beyond the dust lane.',
      { stars: [FU(0.1), FU(0.25)] }],
    ['m40', 7, 's063', 'boss', null, 23, 150, { t: 'bs', id: 'jet' }, '퀘이사 제트', 'Quasar Jet',
      '빛기둥을 따라 끝까지 돌파!', 'Ride the beam to its end!',
      '제트 돌파! 거의 다 왔어.', 'Through the jet! Almost there.', { last: true }],

    ['m41', 8, 's067', 'wp', null, 25, 90, T(), 'TON 618', 'TON 618',
      '가장 무거운 구멍 곁을 지나자.', 'Pass by the heaviest hole.',
      '태양 수백억 개의 무게래.', 'Billions of Suns in one place.', {}],
    ['m42', 8, 's054', 'wp', null, 26, 90, { t: 'gz', n: 35 }, '휘어진 빛', 'Bent Light',
      '휘어진 빛 곁을 스쳐 가자.', 'Graze past the bent light.',
      '빛도 중력에 휘어 가.', 'Even light bends around mass.', {}],
    ['m43', 8, 's083', 'wp', null, 27, 90, { t: 'cb', n: 25 }, '우주의 끝자락', 'Observable Edge',
      '우주의 가장자리, 콤보를 길게!', 'At the observable edge, chain a long combo!',
      '더 먼 곳은 아직 안 보여.', 'Anything farther is not visible yet.', {}],
    ['m44', 8, 's094', 'wp', null, 28, 90, { t: 'fv', n: 5 }, '마지막 별', 'Last Star',
      '마지막 별빛으로 열병을 다섯!', 'Five fevers by the last starlight!',
      '별은 천천히 꺼져 가. 괜찮아.', 'Stars fade slowly. It is okay.', {}],
    ['m45', 8, 's076', 'wp', null, 29, 70, { t: 'ir' }, '블랙홀 시대', 'Black Hole Era',
      '별 없는 하늘, 캡슐도 몇 없어.', 'A starless sky, and few pods.',
      '고요해. 그래도 우린 여기 있어.', 'So quiet. Still, we are here.', {}],
    ['m46', 8, 's093', 'finale', null, 29, 76, T(), '마지막 빛', 'Last Light',
      '끝까지 마지막 빛을 놓지 말자.', 'Hold on to the very last light.',
      '구슬의 빛이 푸른 점을 향해.', 'Bead light, all toward the blue dot.', {}],
    ['m47', 8, 's090', 'home', null, 0, 60, T(), '귀환', 'Homecoming',
      '집으로 가자, 증인.', 'Let us go home, Witness.',
      '알고 보니, 집이 제일 좋은 곳이었어.', 'Turns out home was the best place.',
      { last: true }]
  ];

  const countBy = {};
  ROWS.forEach(function (r) { countBy[r[1]] = (countBy[r[1]] || 0) + 1; });
  const seenBy = {};
  const DEST = {};
  const ORDER = [];
  ROWS.forEach(function (r, idx) {
    const id = r[0], sec = r[1], goal = r[7], o = r[14] || {};
    const i = seenBy[sec] = (seenBy[sec] === undefined ? 0 : seenBy[sec] + 1);
    const mods = { floorMs: MODS[sec].floorMs, speedCap: MODS[sec].speedCap };
    if (o.noFail) mods.noFail = true;
    const d = {
      id: id, n: idx + 1, sec: sec,
      name: { ko: r[8], en: r[9] },
      scene: r[2], kind: r[3], lean: r[4],
      xy: pathXY(sec, i, countBy[sec]),
      mission: {
        z0: r[5], capMs: r[6] * 1000, goal: goal,
        feat: o.feat || ALL_ON,
        limits: { hearts: goal.t === 'ir' ? 1 : 3, fuel: goal.t === 'pr' ? goal.f0 : 1.0 },
        mods: mods
      },
      stars: starsFor(goal, o.stars),
      brief: { ko: r[10], en: r[11] },
      win: { ko: r[12], en: r[13] }
    };
    if (o.last) d.last = true;
    if (o.dim) d.dim = o.dim;               // 밝은 장면은 비행 배경을 어둡게 (bg.dim 에 그대로)
    if (o.fictional) d.fictional = true;    // 그림이 가상 행성임을 화면에 표시
    DEST[id] = d;
    ORDER.push(id);
  });

  /* ---------- 건물 · 기술 · 경제 상수 ---------- */
  const BUILD = {
    ice: { res: 'prp', rate: 8, name: { ko: '얼음 채굴기', en: 'Ice Extractor' },
      desc: { ko: '얼음을 물로, 추진제로', en: 'Ice to water to propellant' } },
    foundry: { res: 'aly', rate: 6, name: { ko: '제련소', en: 'Regolith Smelter' },
      desc: { ko: '흙을 녹여 합금으로', en: 'Regolith melted into alloy' } },
    obs: { res: 'dat', rate: 3, name: { ko: '관측소', en: 'Observatory' },
      desc: { ko: '하늘을 관측해 자료로', en: 'Sky watching into data' } },
    relay: { res: null, rate: 0, capH: 1, bonus: 0.02, name: { ko: '중계 기지', en: 'Relay Station' },
      desc: { ko: '보관 시간과 산출을 늘려요', en: 'Longer storage, more output' } }
  };
  const LEAN_OFF = 0.6;
  const FOUND = { base: 30, mult: 1.25 };
  const UP = { 2: { aly: 40 }, 3: { aly: 90 }, 4: { aly: 180, prp: 60 }, 5: { aly: 320, prp: 120 } };

  const TECH = [
    { id: 'hull', cost: 10, sec: 1, name: { ko: '장갑 보강', en: 'Hull Plating' }, eff: { hearts: 1 },
      desc: { ko: '캡슐 생명 +1', en: 'One more heart' } },
    { id: 'damp', cost: 25, sec: 1, name: { ko: '충격 흡수대', en: 'Shock Damper' }, eff: { iframeMs: 500 },
      desc: { ko: '피격 뒤 무적 +0.5초', en: '+0.5 s grace after a hit' } },
    { id: 'tank', cost: 25, sec: 2, name: { ko: '증설 탱크', en: 'Extra Tank' }, eff: { fuel: 0.25 },
      desc: { ko: '시작 연료 +25%', en: '+25% starting propellant' } },
    { id: 'shield', cost: 45, sec: 3, name: { ko: '방패 장전', en: 'Shield Charge' }, eff: { startItems: ['shield'] },
      desc: { ko: '방패를 들고 출발', en: 'Launch with a shield' } },
    { id: 'spec', cost: 40, sec: 2, name: { ko: '분광기', en: 'Spectrograph' }, eff: { datMul: 0.2 },
      desc: { ko: '미션 관측 자료 +20%', en: '+20% mission data' } },
    { id: 'relay', cost: 30, sec: 1, name: { ko: '중계 캐시', en: 'Relay Cache' }, eff: { capH: 4 },
      desc: { ko: '자리 비운 보관 +4시간', en: '+4 h of away storage' } }
  ];

  const REWARD = {
    base: function (sec) { return { aly: 22 + 8 * sec, prp: 10 + 4 * sec, dat: 2 + sec }; },
    replay: 0.35,
    starDat: function (sec) { return 2 + sec; },
    failMin: 0.05, failSpan: 0.25, daily: 1.5
  };
  const EARTH = { pod: { aly: 30, prp: 12, dat: 2 }, perSector: 0.25, maxPods: 3, streakStep: 0.05, streakMax: 0.35 };

  /* ---------- 연합 (4) + 무소속 선단 (2) ---------- */
  // 색 + 도형을 항상 같이 쓴다(색각 배려). 이름·색·문양 고정 (DESIGN §1-4).
  const BLOCS = {
    commons: { id: 'commons', welcome: { ko: '어서 와요. 천천히 맞춰 가요.', en: 'Welcome. We set the clock together.', ja: 'ようこそ。ゆっくり合わせよう。', zh: '欢迎。我们慢慢对表。', es: 'Te damos la bienvenida. Ajustamos el reloj juntos.', pt: 'Boas-vindas. Acertamos o relógio juntos.' }, name: { ko: '헬리오 커먼즈', en: 'Helio Commons', ja: 'ヘリオ・コモンズ', zh: '日光公社', es: 'Comunes de Helio', pt: 'Comuns de Hélio' }, hex: '#4DA3FF', shape: 'circle',
      motto: { ko: '모든 구슬이 모두의 길을 싣는다.', en: 'Every bead carries everyone.', ja: 'すべてのビーズが、みんなの道を運ぶ。', zh: '每颗信标都承载着所有人的路。', es: 'Cada baliza lleva a todos.', pt: 'Cada baliza leva a todos.' }, voice: 'Neri Sayad',
      desc: { ko: '느려도 아무도 두고 가지 않는다.', en: 'Slow, so nobody is left behind.' },
      say: { win: { ko: '모두의 구슬이 모두의 길이 됐다.', en: 'Every bead is now everyone\'s road.' },
        lose: { ko: '서두르지 말자. 아무도 두고 가지 않아.', en: 'No rush. Nobody gets left behind.' } } },
    league: { id: 'league', welcome: { ko: '환영해. 같이 한 짐 나르자.', en: 'Welcome. Grab a load with us.', ja: 'ようこそ。一緒に荷を運ぼう。', zh: '欢迎。一起扛一趟货。', es: 'Te damos la bienvenida. Carguemos juntos.', pt: 'Boas-vindas. Vamos levar uma carga juntos.' }, name: { ko: '아펠리온 연맹', en: 'Aphelion League', ja: 'アフェリオン連盟', zh: '远日联盟', es: 'Liga Afelio', pt: 'Liga Afélio' }, hex: '#FF9A3C', shape: 'triangle',
      motto: { ko: '나른 사람이 길의 주인이다.', en: 'Whoever hauled it owns the lane.', ja: '運んだ者が道の主だ。', zh: '运货的人才是航道的主人。', es: 'Quien lo transportó es dueño del camino.', pt: 'Quem transportou é dono do caminho.' }, voice: 'Kesi Dray',
      desc: { ko: '얼음은 발견이 아니라 운반이야.', en: 'Ice is hauled, not found.' },
      say: { win: { ko: '나른 자가 길을 연다.', en: 'Those who haul, open the lane.' },
        lose: { ko: '얼음은 다시 나르면 돼. 선체도 다시 찍고.', en: 'Ice can be hauled again. Hulls reprinted.' } } },
    assembly: { id: 'assembly', welcome: { ko: '환영해. 네 시계도 소중해.', en: 'Welcome. Your clock counts here.', ja: 'ようこそ。君の時計も大事だ。', zh: '欢迎。你的时钟也算数。', es: 'Te damos la bienvenida. Tu reloj cuenta aquí.', pt: 'Boas-vindas. Seu relógio conta aqui.' }, name: { ko: '프록시마 의회', en: 'Proxima Assembly', ja: 'プロキシマ議会', zh: '比邻议会', es: 'Asamblea Próxima', pt: 'Assembleia Próxima' }, hex: '#7BE08A', shape: 'square',
      motto: { ko: '구슬마다 제 해와 제 시계가 있다.', en: 'Each bead keeps its own sun and clock.', ja: 'ビーズにはそれぞれの太陽と時計がある。', zh: '每颗信标都有自己的太阳和时钟。', es: 'Cada baliza tiene su propio sol y su reloj.', pt: 'Cada baliza tem seu próprio sol e relógio.' }, voice: 'Haru Venn',
      desc: { ko: '허락을 4년 기다릴 순 없어.', en: 'Four years is long to wait for permission.' },
      say: { win: { ko: '각자의 해, 각자의 시계. 우리 길이야.', en: 'Each sun, its own clock. Our road.' },
        lose: { ko: '시계는 우리 거야. 다음에 다시 해 보자.', en: 'The clock is ours. We will try again.' } } },
    choir: { id: 'choir', welcome: { ko: '잘 왔어. 먼저 들어 볼게.', en: 'Welcome. Tell us what you hear.', ja: 'よく来たね。まず聞かせて。', zh: '你来了。先让我们听听。', es: 'Qué bueno verte. Cuéntanos qué oyes.', pt: 'Que bom ver você. Diga o que ouve.' }, name: { ko: '경청 합창단', en: 'Listening Choir', ja: '傾聴の合唱団', zh: '倾听合唱团', es: 'Coro de la Escucha', pt: 'Coro da Escuta' }, hex: '#E070C0', shape: 'hex',
      motto: { ko: '먼저 듣고, 나중에 답한다.', en: 'Hear first, answer later.', ja: 'まず聞き、あとで答える。', zh: '先倾听,后回答。', es: 'Primero escuchar, luego responder.', pt: 'Primeiro ouvir, depois responder.' }, voice: 'Ode Maru',
      desc: { ko: '들은 다음에 대답해.', en: 'Answer after you have heard.' },
      say: { win: { ko: '들었어. 이제 대답해도 좋아.', en: 'We heard. Now we may answer.' },
        lose: { ko: '조용히. 먼저 들어 보자.', en: 'Quiet. Let us listen first.' } } },
    free: { id: 'free', name: { ko: '자유 선단', en: 'Free Hulls', ja: '自由船団', zh: '自由船队', es: 'Cascos Libres', pt: 'Cascos Livres' }, hex: '#A8B4C8', shape: 'diamond',
      motto: { ko: '어느 교리에도 서명하지 않는다.', en: 'We sign no bloc\'s doctrine.', ja: 'どの教義にも署名しない。', zh: '不签署任何联盟的信条。', es: 'No firmamos la doctrina de ningún bloque.', pt: 'Não assinamos a doutrina de nenhum bloco.' }, voice: null,
      desc: { ko: '어느 연합에도 속하지 않은 선단.', en: 'An unaligned fleet.' },
      say: { win: { ko: '깃발은 없어도 길은 열었다.', en: 'No flag, but the lane is open.' },
        lose: { ko: '선체는 가볍다. 또 가자.', en: 'Hulls are light. On we go.' } } },
    lantern: { id: 'lantern', name: { ko: '등불 선단', en: 'Lantern Fleet', ja: '灯火の船団', zh: '灯火船队', es: 'Flota Farol', pt: 'Frota Lanterna' }, hex: '#3FD9C4', shape: 'penta',
      motto: { ko: '등불 하나면 길이 보인다.', en: 'One lantern shows the way.', ja: '灯り一つあれば道は見える。', zh: '一盏灯就能看见路。', es: 'Un farol basta para ver el camino.', pt: 'Uma lanterna basta para ver o caminho.' }, voice: null,
      desc: { ko: '어느 연합에도 속하지 않은 선단.', en: 'An unaligned fleet.' },
      say: { win: { ko: '등불을 높이 들었다.', en: 'Lanterns held high.' },
        lose: { ko: '불씨는 남았어. 다시 켜자.', en: 'The ember remains. Light it again.' } } }
  };

  /* ---------- 혼자 하는 전선 4개 ---------- */
  // rules: SZFR.RULE 이름 목록(NET BUILD KESSLER LAG DICE UPKEEP). 빈 목록 = 이동·점령만.
  // unlock: {dest:id} = 그 목적지를 깬 뒤. reward.dat = 별 하나씩(c1,c2,c3) 처음 딸 때 받는 관측 자료.
  const FRONTS = [
    { id: 'F1', name: { ko: '앞마당', en: 'Front Yard' }, map: 'm0', rounds: 6,
      seats: [{ bloc: 'commons', human: true }, { bloc: 'league', bot: 1 }], rules: [],
      brief: { ko: '이웃 구슬 일곱 곳 중 과반을 차지해요.', en: 'Hold most of the seven nearby beads.' },
      toast: { ko: '더 큰 쪽이 자리를 차지해요!', en: 'The bigger fleet takes the spot!' },
      stars: [{ t: 'win' }, { t: 'rounds', n: 5 }, { t: 'hubs', n: 3 }],   /* hubs n 은 그 지도의 허브 수를 넘으면 안 된다(m0=3, m1=4, m2=4) */
      reward: { dat: [4, 3, 3] }, unlock: { dest: 'm03' } },
    { id: 'F2', name: { ko: '얼음 띠', en: 'Ice Belt' }, map: 'm1', rounds: 6,
      seats: [{ bloc: 'commons', human: true }, { bloc: 'league', bot: 1 }], rules: ['NET'],
      brief: { ko: '중계기로 이어진 구슬이 힘을 내요.', en: 'Linked beads are the ones that count.' },
      toast: { ko: '중계기에 이어진 곳만 힘을 내요!', en: 'Only linked beads produce!' },
      stars: [{ t: 'win' }, { t: 'rounds', n: 5 }, { t: 'hubs', n: 4 }],
      reward: { dat: [5, 4, 4] }, unlock: { dest: 'm06' } },
    { id: 'F3', name: { ko: '문턱', en: 'Threshold' }, map: 'm1', rounds: 8,
      seats: [{ bloc: 'commons', human: true }, { bloc: 'assembly', bot: 2 }], rules: ['NET', 'BUILD'],
      brief: { ko: '중계기를 지켜 내며 이기자.', en: 'Win without losing a relay.' },
      toast: { ko: '중계기와 조선소를 지을 수 있어요!', en: 'Build relays and yards now!' },
      stars: [{ t: 'win' }, { t: 'norelaylost' }, { t: 'rounds', n: 7 }],
      reward: { dat: [6, 5, 5] }, unlock: { dest: 'm11' } },
    { id: 'F4', name: { ko: '요람들', en: 'Cradles' }, map: 'm2', rounds: 8,
      seats: [{ bloc: 'commons', human: true }, { bloc: 'league', bot: 2 }, { bloc: 'assembly', bot: 2 }, { bloc: 'choir', bot: 1 }],
      rules: ['NET', 'BUILD', 'KESSLER', 'DICE'],
      brief: { ko: '네 연합 가운데 2위 안에 들어요.', en: 'Finish in the top two of four blocs.' },
      toast: { ko: '궤도 안은 밀어내기만, 주사위도 굴러요!', en: 'Push-out only in orbit. Dice roll!' },
      /* 4인전은 기준 승률이 25% — 통과 기준은 2위 안, 1위는 둘째 별 (war_balance.md: 대본 플레이어 1위 40%) */
      stars: [{ t: 'top', n: 2 }, { t: 'win' }, { t: 'hubs', n: 3 }],
      reward: { dat: [8, 6, 6] }, unlock: { dest: 'm17' } }
  ];

  /* ---------- 이야기 줄 ---------- */
  const STORY = {
    tag: { ko: '구슬을 이어 은하에 길을 놓자', en: 'Light the beads. Lay a road across the galaxy.' },
    // 식민지가 불쑥 던지는 한마디 (<= 24자)
    barks: [
      { id: 'b01', who: 'colony', ko: '보급 상자 도착! 고맙다고 전해!', en: 'Supply crate in! Say thanks!' },
      { id: 'b02', who: 'colony', ko: '돔에 불이 켜졌어. 따뜻해 보여.', en: 'Dome lights on. Looks warm.' },
      { id: 'b03', who: 'colony', ko: '탱크 가득! 멀리 갈 수 있어.', en: 'Tanks full! We can go far.' },
      { id: 'b04', who: 'colony', ko: '해가 안 움직여. 하루 종일 저녁!', en: 'The sun never moves. All day is evening!' },
      { id: 'b05', who: 'colony', ko: '답장은 4년 뒤야. 그래도 쓸게.', en: 'The reply takes four years. I will write anyway.' },
      { id: 'b06', who: 'colony', ko: '새 돔 착공! 구슬이 하나 더!', en: 'New dome breaking ground! One more bead!' },
      { id: 'b07', who: 'colony', ko: '집 소식 있어? 지구는 잘 있대?', en: 'Any news from home? Is Earth okay?' },
      { id: 'b08', who: 'colony', ko: '얼음 캐서 물이 넉넉해졌어!', en: 'Ice mined, water to spare!' },
      { id: 'b09', who: 'colony', ko: '관측소 접시가 하늘을 쓸었어.', en: 'The dish just swept the sky.' },
      { id: 'b10', who: 'colony', ko: '구슬 사슬이 반짝여. 이어졌어!', en: 'The bead chain sparkles. Linked!' }
    ],
    // 증인(플레이어)의 비행 결과 무전 한 줄. 짧은 보고체 — 다정하되 어른스럽게. 실패는 언제나 '캡슐 회수'.
    pilot: {
      win: [
        { ko: '링크 확인. 구슬 점등.', en: 'Link confirmed. Bead lit.' },
        { ko: '악수 완료. 다음 좌표로.', en: 'Handshake done. Next mark.' },
        { ko: '항로 확보. 다음 구슬 대기.', en: 'Lane secured. Awaiting next bead.' },
        { ko: '바위 구간 통과. 인사는 생략.', en: 'Rocks passed. Skipped the greetings.' },
        { ko: '캡슐 정상. 증인 정상. 귀환.', en: 'Capsule fine. Witness fine. Homebound.' },
        { ko: '보고 끝. 전부 예정대로.', en: 'Report ends. All as planned.' }
      ],
      fail: [
        { ko: '캡슐 회수됨. 항로는 외웠다.', en: 'Capsule recovered. I know the lane now.' },
        { ko: '기체는 잃고 데이터는 건졌다.', en: 'Lost the hull, kept the data.' },
        { ko: '회수 드론 도착. 조금 늦게.', en: 'Tow drone arrived. Slightly late.' },
        { ko: '이번 판은 정찰로 치자.', en: 'Call this one a survey run.' },
        { ko: '한 번 더. 이번엔 다른 각도.', en: 'Once more. Different angle.' },
        { ko: '무전 이상 없음. 다시 간다.', en: 'Radio fine. Going again.' }
      ]
    },
    // 관제 목소리 보라: 사실을 말하고, 다정함을 덧붙인다. 실패를 예언하지 않고, 자리 비운 걸 탓하지 않는다.
    bora: {
      pod: [
        { ko: '보급 포드가 도착했어. 필요한 만큼만 써.', en: 'A supply pod landed. Use what you need.' },
        { ko: '포드는 하루에 하나씩 와. 서두르지 않아도 돼.', en: 'One pod a day. No need to hurry.' },
        { ko: '창고가 가득 차 있어. 차분히 챙겨 가.', en: 'The crate is full. Take your time.' }
      ],
      away: [
        { ko: '어서 와. 거점은 잘 자라고 있었어.', en: 'Welcome back. The outposts kept growing.' },
        { ko: '기다리는 동안 자원이 차곡차곡 쌓였어.', en: 'Resources piled up while you were away.' },
        { ko: '오늘은 천천히 해도 돼. 구슬은 기다려 줘.', en: 'Take it slow today. The beads will wait.' },
        { ko: '반가워. 하늘은 그대로야.', en: 'Good to see you. The sky is the same.' }
      ],
      ready: [
        { ko: '관제소 준비 끝. 언제든 출발해.', en: 'Control is ready. Launch when you like.' }
      ]
    },
    finale: { ko: '알고 보니, 집이 제일 좋은 곳이었어.', en: 'Turns out home was the best place.' },
    note: { ko: '그림은 모두 코드로 그린 상상도예요.', en: 'Every picture is a rendered illustration.' }
  };

  /* ---------- 기록 보관소 (등급: A 측정된 사실 · B 건전한 공학 · C 그럴듯한 관례 · D 사변) ---------- */
  // unlock: {dest:id} = 그 목적지를 깬 뒤 · {sec:n} = 섹터 n 이 열린 뒤.
  const ARCH_ROWS = [
    ['a00', '도약은 설명하지 않아요', 'The Jump Is Not Explained', 'D',
      '증인의 캡슐은 어떻게 이렇게 빨리 갈까? 설명하지 않는다. 도약은 사변(D)이고, 이야기는 한 번도 그걸로 풀리지 않는다. 전파와 함대는 빛보다 빠르지 않다.',
      'How does the Witness capsule go so fast? Not explained. The jump is speculative (D) and no plot point is solved by it. Radio and fleets are never faster than light.',
      { dest: 'm01' }],
    ['a01', '광속 지연표', 'Light-Lag Table', 'A',
      '달 1.3초, 화성 3~22분, 목성 33~53분, 토성 약 70~85분, 해왕성 약 4시간, 프록시마 4.2년. 빛이 느린 게 아니라 우주가 큰 것이다.',
      'Moon 1.3 s, Mars 3-22 min, Jupiter 33-53 min, Saturn about 70-85 min, Neptune about 4 h, Proxima 4.2 years. Light is not slow. Space is big.',
      { dest: 'm03' }],
    ['a02', '구슬이란', 'What a Bead Is', 'A',
      '구슬은 중계 위성이다. 신호를 받아 다시 보낸다. 사슬로 이으면 행성 뒤편까지 닿는다. 실제 지구 둘레에서도 이미 쓰는 방식이다.',
      'A bead is a relay satellite: it receives a signal and sends it on. Chained, they reach behind a planet. Real satellites already work this way.',
      { dest: 'm01' }],
    ['a03', '케슬러 연쇄', 'Kessler Cascade', 'A',
      '궤도에서 부서진 파편 하나가 다른 위성을 때려 파편을 더 만든다. 이 연쇄가 쌓이면 한 궤도가 쓰레기 길이 된다. 그래서 조약이 필요했다.',
      'One fragment hits another satellite and makes more fragments. Left alone, an orbit becomes a junk lane. That is why the treaty exists.',
      { dest: 'm05' }],
    ['a04', '케슬러 조약', 'Kessler Treaty', 'C',
      '속박된 궤도 안, 그리고 구슬·조선소 반경 1만 km 안에서는 어떤 충돌 행동도 금지한다. 이야기 속 약속이지 물리 법칙이 아니다.',
      'No kinetic action inside any bound orbit or within 10,000 km of a bead or yard. A story agreement, not a law of physics.',
      { dest: 'm06' }],
    ['a05', '증인 규칙', 'Witness Rule', 'C',
      '구슬의 권리는 증인이 캡슐로 직접 와서 악수를 끝내야 인정된다. 조약상 관례일 뿐 물리 법칙이 아니다. 서명된 시각표로도 위조를 막을 수는 있다.',
      'A bead claim counts only if a witness arrives by capsule and finishes the handshake. A treaty convention, not physics. Signed timestamps could also stop forgery.',
      { dest: 'm03' }],
    ['a06', '중계기는 앞쪽 책상', 'A Relay Is a Forward Desk', 'B',
      '중계기는 현지 지휘소다. 명령을 미리 들고 있어 왕복 지연이 없다. 빛보다 빠른 게 아니라, 멀리서 기다릴 필요를 줄인 것뿐이다.',
      'A relay is a forward desk: it holds standing orders, so no round trip. It is not faster than light. It just saves waiting from far away.',
      { dest: 'm07' }],
    ['a07', '얼음에서 연료로', 'Ice to Fuel', 'B',
      '물 얼음을 전기분해하면 수소와 산소가 나온다. 둘 다 추진제다. 메탄은 이산화탄소가 있는 화성에서만 사바티에 반응으로 만든다.',
      'Electrolysing water ice gives hydrogen and oxygen, both propellants. Methane needs carbon dioxide, so only at Mars, via the Sabatier reaction.',
      { dest: 'm09' }],
    ['a08', '델타-브이와 탱커', 'Delta-v and Tankers', 'A',
      '로켓 방정식: 속도 변화는 배기 속도에 연료비의 로그를 곱한 값이다. 연료가 연료를 실어 나르니, 도중에 채우는 탱커가 큰 도움이 된다.',
      'Rocket equation: velocity change is exhaust speed times the log of the mass ratio. Fuel carries fuel, so refuelling on the way helps a lot.',
      { dest: 'm04' }],
    ['a09', '달 그늘의 얼음', 'Shadowed Moon Ice', 'A',
      '달 극지 분화구 바닥은 해가 닿지 않아 영하 200도 아래까지 식는다. 물 얼음이 남을 수 있고, 탐사선이 실제로 그 신호를 찾았다.',
      'Polar crater floors never see the Sun and can drop below minus 200 C. Water ice can survive there, and probes have found signs of it.',
      { dest: 'm06' }],
    ['a10', '화성의 모래 폭풍', 'Mars Dust Storms', 'A',
      '화성 먼지 폭풍은 행성 전체를 덮기도 한다. 대기가 희박해 바람이 세도 몸이 날리지는 않지만, 먼지가 태양광 패널을 가려 전력이 줄어든다.',
      'Mars dust storms can cover the whole planet. The thin air cannot push hard, but dust shades solar panels and power drops.',
      { dest: 'm08' }],
    ['a11', '얼음 밑 기지의 선량', 'Under-Ice Base Dose', 'B',
      '에우로파 표면은 하루 수 시버트급 방사선이 쏟아져 사람에게 위험하다. 얼음 몇 미터만 덮어도 크게 줄어, 기지는 얼음 밑에 둔다.',
      'Europa\'s surface gets several sieverts a day, unsafe for people. A few metres of ice cut it sharply, so the base sits under the ice.',
      { dest: 'm14' }],
    ['a12', '엔셀라두스 분출', 'Enceladus Plumes', 'A',
      '토성의 위성 엔셀라두스는 남극 틈에서 물과 소금과 유기물이 섞인 증기를 뿜는다. 탐사선이 그 분출물 속을 지나며 직접 맛봤다.',
      'Saturn\'s moon Enceladus vents vapour with water, salts and organics from its south pole. A probe flew through the plumes and sampled them.',
      { dest: 'm17' }],
    ['a13', '반양성자는 나노그램', 'Antiprotons Are Nanograms', 'B',
      '지구 방사선대에 갇힌 반양성자는 전부 합쳐도 나노그램 수준이다. 펜닝 덫은 수 시간~수 개월 가두고, 가속기는 연 나노그램쯤 만든다. 연료가 아니라 연구 표본이다.',
      'All antiprotons in Earth\'s radiation belt total about nanograms. Penning traps hold them hours to months; accelerators make nanograms a year. A research sample, not fuel.',
      { dest: 'm09' }],
    ['a14', '한 방향 엽서', 'One-Way Postcards', 'B',
      '1광년 밖은 편지, 40광년 밖은 왕복이 한평생이다. 그래서 먼 구슬은 답을 기다리지 않는 엽서를 보낸다.',
      'Past 1 light-year it is mail; past about 40 the round trip outlasts a lifetime. Far beads send postcards and do not wait for answers.',
      { dest: 'm22' }],
    ['a15', '사람이 사는 곳의 한계', 'How Far People Can Live', 'C',
      '이 이야기에서 사람이 사는 곳은 약 25광년 안이다. 그 밖에는 구슬과 현지 자원으로 스스로 자라는 무인 씨앗 기지뿐이다.',
      'In this story people live within about 25 light-years. Farther out there are only beads and uncrewed seed bases that grow on local resources.',
      { dest: 'm23' }],
    ['a16', '붉은 별의 저녁', 'Evening at a Red Dwarf', 'C',
      '붉은 왜성에 바짝 도는 행성은 한쪽 면만 별을 보게 될 가능성이 크다. 그 경계의 저녁 띠가 후보지다. 그림은 가상의 행성이다.',
      'A planet hugging a red dwarf may keep one face to its star. The twilight band between day and night is the candidate. The picture is a fictional world.',
      { dest: 'm25' }],
    ['a17', '중성미자는 빛보다 먼저', 'Neutrinos Before Light', 'A',
      '별 중심이 무너질 때 중성미자는 바깥 층을 곧장 뚫고, 빛은 충격파가 표면에 닿길 기다린다. 이웃 은하의 초신성은 약 3시간 앞서 경보를 줬다.',
      'When a core collapses, neutrinos pass straight out while light waits for the shock to reach the surface. One nearby-galaxy blast warned about 3 h early.',
      { dest: 'm29' }],
    ['a18', 'S2 별', 'The S2 Star', 'A',
      '은하 중심 블랙홀 둘레를 도는 별 S2는 약 16년에 한 바퀴를 돈다. 가장 가까울 땐 광속의 2.5% 정도로 내달린다.',
      'S2 orbits the black hole at the galactic centre in about 16 years. At closest approach it moves at roughly 2.5% of the speed of light.',
      { dest: 'm34' }],
    ['a19', '위대한 침묵', 'The Great Silence', 'D',
      '별이 이렇게 많은데 왜 아무 신호도 못 들었을까? 답은 아직 열려 있다. 이야기는 한 가지 답을 고르지 않는다.',
      'With so many stars, why has no signal arrived? The answer is open. The story does not pick one.',
      { dest: 'm40' }],
    ['a20', '창백한 푸른 점', 'Pale Blue Dot', 'A',
      '약 60억 km 밖에서 탐사선이 찍은 지구는 한 픽셀도 안 되는 점이었다. 우리가 아는 모든 이야기가 그 점 안에 있다.',
      'From about 6 billion km a probe photographed Earth as less than one pixel. Every story we know is inside that dot.',
      { dest: 'm46' }],
    ['a21', '포드 조항', 'The Pod Clause', 'C',
      '캡슐은 어디서도 건드릴 수 없다는 조항이다. 함대는 사람 없는 드론이라 잃는 건 선체뿐이고, 선체는 다시 찍을 수 있다. 그래서 아무도 다치지 않는다.',
      'Capsules are untouchable anywhere. Fleets are uncrewed drones, so only hulls are lost, and hulls can be reprinted. That is why nobody gets hurt.',
      { dest: 'm11' }],
    // 8번째 칸(선택) = 나머지 네 언어 {ja,zh,es,pt: [제목, 본문]} — 없으면 화면이 영어로 보인다
    ['a22', '성채', 'The Keep', 'C',
      '구슬은 저마다 시각을 방송한다. 섹터마다 나머지 구슬이 시계를 맞추는 기준 구슬이 하나 있고, 그것이 성채다. 성채를 쥔 연합의 시각이 그 섹터의 시각이 된다. 성채는 부서지지 않는다(케슬러 조약). 그래서 연합들은 주말마다 정해진 시간에 증인을 보내 누구의 시계로 맞출지 겨룬다. 잃는 건 선체뿐, 다친 사람은 없다.',
      'Every bead broadcasts the time. Each sector has one that the others set their clocks by: the Keep. The bloc that holds it sets the sector clock. A Keep cannot be destroyed (Kessler Treaty), so each weekend the blocs send witnesses at an agreed hour to contest whose clock it will be. Only hulls are lost; nobody is hurt.',
      { dest: 'm11' },
      {
        ja: ['砦', 'ビーズはそれぞれ時刻を放送する。セクターごとに、ほかのビーズが時計を合わせる基準のビーズが一つあり、それが砦だ。砦を持つ連合の時刻が、そのセクターの時刻になる。砦は壊せない(ケスラー条約)。だから連合は週末ごとに決めた時間に証人を送り、どの時計に合わせるかを競う。失うのは機体だけで、傷つく人はいない。'],
        zh: ['堡垒', '每颗信标都会广播时间。每个星区都有一颗让其余信标对表的基准信标,那就是堡垒。持有堡垒的联盟,时间就成为该星区的时间。堡垒无法被摧毁(凯斯勒条约),所以联盟在每个周末约定的时刻派出见证者,较量以谁的时钟为准。失去的只有舰体,没有人受伤。'],
        es: ['El Fortín', 'Cada baliza emite la hora. Cada sector tiene una por la que las demás ajustan sus relojes: el Fortín. El bloque que lo tiene fija la hora del sector. Un Fortín no se puede destruir (Tratado Kessler), así que cada fin de semana los bloques envían testigos a una hora pactada para decidir qué reloj manda. Solo se pierden cascos; nadie sale herido.'],
        pt: ['O Forte', 'Cada baliza transmite a hora. Cada setor tem uma pela qual as outras acertam o relógio: o Forte. O bloco que o mantém define a hora do setor. Um Forte não pode ser destruído (Tratado de Kessler), então todo fim de semana os blocos enviam testemunhas em hora marcada para decidir qual relógio manda. Só se perdem cascos; ninguém se fere.']
      }]
  ];
  const ARCHIVE = ARCH_ROWS.map(function (r) {
    const title = { ko: r[1], en: r[2] }, body = { ko: r[4], en: r[5] };
    if (r[7]) Object.keys(r[7]).forEach(function (lg) { title[lg] = r[7][lg][0]; body[lg] = r[7][lg][1]; });
    return { id: r[0], title: title, grade: r[3], body: body, unlock: r[6] };
  });

  /* ---------- 성채 4곳 (DEST 밖 — 진행·별·보상 계산이 47곳 표를 전제로 한다) ----------
   * 원천 SIEGE.md §2·§12. 풍경은 그 섹터의 기존 장면(새로 받는 그림 없음): 섹터 2 용암 세계 · 3 역광의 고리 · 4 주황 안개의 달 · 5 바다 세계의 달들.
   * id 는 'k' + 섹터 번호. 비행 계약은 SZFS.flightSpec 이 만들고 이 표는 이름·그림만 준다. */
  const KEEP_ROWS = [
    [2, '잿불', 'Cinder Keep', '熾火の砦', '余烬堡', 'Fortín Ceniza', 'Forte Cinza', 's071'],
    [3, '고리빛', 'Ringglow Keep', '環光の砦', '环光堡', 'Fortín Anillo', 'Forte Anel', 's034'],
    [4, '연무', 'Haze Keep', '霞の砦', '雾霭堡', 'Fortín Bruma', 'Forte Bruma', 's048'],
    [5, '물결달', 'Tidemoon Keep', '潮月の砦', '潮月堡', 'Fortín Mareluna', 'Forte Maré-Lua', 's084']
  ];
  const KEEPS = {};
  KEEP_ROWS.forEach(function (r) {
    KEEPS['k' + r[0]] = { id: 'k' + r[0], sec: r[0], scene: r[7], name: { ko: r[1], en: r[2], ja: r[3], zh: r[4], es: r[5], pt: r[6] } };
  });
  Object.keys(KEEPS).forEach(function (k) { Object.freeze(KEEPS[k].name); Object.freeze(KEEPS[k]); });
  Object.freeze(KEEPS);

  // 방어진 셋(SIEGE §2 · 번호는 SZFS.flightSpec 의 preset 과 같다). 기본(안 골랐을 때) = 1
  const PRESETS = [
    { id: 0, name: { ko: '잡음 장막', en: 'Static Veil', ja: 'ノイズの幕', zh: '噪声帷幕', es: 'Velo de ruido', pt: 'Véu de ruído' } },
    { id: 1, name: { ko: '먼 접근', en: 'Long Approach', ja: '長い進入', zh: '远程进场', es: 'Aproximación larga', pt: 'Aproximação longa' } },
    { id: 2, name: { ko: '혼잡 항로', en: 'Crowded Lane', ja: '混雑航路', zh: '拥挤航道', es: 'Carril saturado', pt: 'Faixa lotada' } }
  ];

  // 대표 네 명의 성채 한 줄(SIEGE §12) — 이어받았다(takes) · 넘겨줬다(loses) · 지켰다(holds). 서로 자기가 옳다고 믿는 경쟁자들이라 조롱·위협·'저쪽' 없음.
  // 환영(welcome)은 BLOCS 에 이미 있다. 나머지에게는 보라의 집계만 보여 준다(남의 승리 대사를 진 쪽에게 보여 주지 않는다).
  const KEEP_LINES = {
    commons: {
      takes: { ko: '우리가 이어받았어요. 함께 지켜요.', en: 'Ours now. We keep it for everyone.', ja: '私たちが引き継ぎました。みんなで守ろう。', zh: '我们接下了。一起守护。', es: 'Es nuestro ahora. Lo cuidamos entre todos.', pt: 'Agora é nosso. Cuidamos dele juntos.' },
      loses: { ko: '넘겨 드려요. 서두르지 말아요.', en: 'Yours now. No rush, nobody left.', ja: 'お渡しします。急がなくていいよ。', zh: '交给你们了。不必着急。', es: 'Es vuestro. Sin prisa.', pt: 'É de vocês. Sem pressa.' },
      holds: { ko: '이번 주도 모두의 시계예요.', en: 'Another week of one shared clock.', ja: '今週もみんなの時計です。', zh: '这周依旧是大家的时钟。', es: 'Otra semana con un solo reloj.', pt: 'Mais uma semana com um só relógio.' }
    },
    league: {
      takes: { ko: '나른 만큼 길이 열렸어.', en: 'The hauling paid off. Lane is open.', ja: '運んだ分だけ道が開いた。', zh: '运多少,路就开多少。', es: 'Cada carga abrió camino.', pt: 'Cada carga abriu caminho.' },
      loses: { ko: '좋은 승부였어. 또 나르자.', en: 'Fair run. We haul again next week.', ja: 'いい勝負だった。また運ぼう。', zh: '好一场较量。再来运一趟。', es: 'Buena carrera. Volvemos a cargar.', pt: 'Boa disputa. Voltamos a carregar.' },
      holds: { ko: '길은 우리가 계속 열어 둬.', en: 'The lane stays open. We keep it.', ja: '道は私たちが開けておく。', zh: '这条路我们继续开着。', es: 'El camino sigue abierto.', pt: 'O caminho segue aberto.' }
    },
    assembly: {
      takes: { ko: '이제 여기선 우리 시계가 돌아.', en: 'Our clock runs here now. Thanks.', ja: 'ここでは私たちの時計が動く。', zh: '现在这里走我们的时钟。', es: 'Aquí corre nuestro reloj.', pt: 'Aqui roda o nosso relógio.' },
      loses: { ko: '시계는 우리 거야. 다시 하자.', en: 'Our clock is ours. Again next week.', ja: '時計は私たちのもの。また挑もう。', zh: '时钟是我们的。下次再来。', es: 'El reloj es nuestro. Otra vez.', pt: 'O relógio é nosso. De novo.' },
      holds: { ko: '이번 주도 우리 시계가 맞아.', en: 'Our clock holds one more week.', ja: '今週も私たちの時計で合う。', zh: '这周依旧对我们的表。', es: 'Nuestro reloj aguanta otra semana.', pt: 'Nosso relógio segura mais uma semana.' }
    },
    choir: {
      takes: { ko: '들었어. 이제 대답할 차례야.', en: 'We heard. Now we may answer.', ja: '聞いた。次は答える番だ。', zh: '听到了。轮到我们回答。', es: 'Escuchamos. Ahora respondemos.', pt: 'Ouvimos. Agora respondemos.' },
      loses: { ko: '조용히. 네 시계를 들어 볼게.', en: 'Quiet now. We listen to yours.', ja: '静かに。君の時計を聞こう。', zh: '安静。听听你们的时钟。', es: 'En silencio. Escuchamos tu reloj.', pt: 'Em silêncio. Ouvimos o seu relógio.' },
      holds: { ko: '아직 조용해. 잘 들려.', en: 'Still quiet. We hear well.', ja: 'まだ静か。よく聞こえる。', zh: '依旧安静。听得很清楚。', es: 'Sigue en calma. Se oye bien.', pt: 'Ainda calmo. Dá para ouvir bem.' }
    }
  };

  // 보라(지구 관제)는 편을 들지 않는다 — 단계와 숫자만 알린다. 느낌표 없음. {t}=남은 시간 {our} {def} {n}=점수
  const SIEGE_BORA = {
    peace: { ko: '평시예요. 성채전까지 {t}.', en: 'Quiet days. Keep Siege in {t}.', ja: '平時です。砦戦まで{t}。', zh: '平时。距堡垒战还有{t}。', es: 'Días tranquilos. Asedio en {t}.', pt: 'Dias calmos. Cerco em {t}.' },
    siege: { ko: '성채전 중이에요. {t} 남았어요.', en: 'Keep Siege is on. {t} left.', ja: '砦戦の最中です。残り{t}。', zh: '堡垒战进行中。剩余{t}。', es: 'El asedio está en curso. Quedan {t}.', pt: 'O cerco está em curso. Faltam {t}.' },
    hide: { ko: '마지막 날에는 막대만 보여요.', en: 'On the last day, bars only.', ja: '最終日はバーだけです。', zh: '最后一天只显示条形。', es: 'El último día, solo barras.', pt: 'No último dia, só barras.' },
    judged: { ko: '판정이 끝났어요.', en: 'The tally is closed.', ja: '判定が終わりました。', zh: '判定已结束。', es: 'El recuento ha terminado.', pt: 'A apuração terminou.' },
    score: { ko: '우리 {our} · 방어 {def}', en: 'Ours {our} · Garrison {def}', ja: '私たち {our} · 守備 {def}', zh: '我方 {our} · 守军 {def}', es: 'Nosotros {our} · Guarnición {def}', pt: 'Nós {our} · Guarnição {def}' },
    gap: { ko: '{n}점 모자라요.', en: '{n} short.', ja: 'あと{n}点足りません。', zh: '还差{n}分。', es: '{n} pt de diferencia', pt: '{n} pt de diferença' },
    clock: { ko: '시계를 확인해 주세요.', en: 'Please check your clock.', ja: '時計を確認してください。', zh: '请检查你的时钟。', es: 'Revisa tu reloj.', pt: 'Confira o seu relógio.' }
  };
  Object.keys(BLOCS).forEach(function (b) { if (KEEP_LINES[b]) BLOCS[b].keep = KEEP_LINES[b]; });

  /* ---------- 장면 접근자 ---------- */
  // SZF_SCN 은 페이지 전역 const(vista_manifest.py 가 씀). 시험·초기 로드에선 없을 수 있다.
  const NEUTRAL = { n: '', f: 'sky', a: '#334466', b: '#05060c', l: 0.2, i: '000000' };
  function scene(id) {
    let tbl = null;
    try { tbl = (typeof SZF_SCN !== 'undefined') ? SZF_SCN : (root.SZF_SCN || null); } catch (e) { tbl = root.SZF_SCN || null; }
    const s = tbl && tbl[id];
    if (!s) return { n: NEUTRAL.n, f: NEUTRAL.f, a: NEUTRAL.a, b: NEUTRAL.b, l: NEUTRAL.l, i: NEUTRAL.i };
    return { n: s.n, f: s.f, a: s.a, b: s.b, l: s.l, i: s.i };
  }
  function thumb(id) { return '/assets/frontier/th/' + id + '.webp?v=' + scene(id).i; }
  function full(id) { return '/assets/tetris/stage/' + id + '.webp?v=' + scene(id).i; }

  // 거점 가능 여부 (core 가 다시 써도 되고 이걸 써도 된다)
  function canColony(id) { const d = DEST[id]; return !!d && (d.kind === 'orbit' || d.kind === 'colony'); }
  function canRelay(id) { const d = DEST[id]; return !!d && d.kind === 'wp'; }
  function inSector(n) { return ORDER.filter(function (id) { return DEST[id].sec === n; }); }

  SZF.data = {
    SECTORS: SECTORS, ORDER: ORDER, DEST: DEST, BUILD: BUILD, LEAN_OFF: LEAN_OFF, FOUND: FOUND, UP: UP,
    TECH: TECH, BLOCS: BLOCS, FRONTS: FRONTS, REWARD: REWARD, EARTH: EARTH, STORY: STORY, ARCHIVE: ARCHIVE,
    KEEPS: KEEPS, PRESETS: PRESETS, SIEGE_BORA: SIEGE_BORA,
    scene: scene, thumb: thumb, full: full, canColony: canColony, canRelay: canRelay, inSector: inSector
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = SZF.data;
})();
