/* 등장인물 — 사람(2026-12-10 운영자 결정). 그림은 인물마다 표정표 한 장(4×3):
     smile happy wow cheer / shock hooray grin oops / worry cry salute wince
   ART 표는 scripts/frontier/cast_build.py 가 다시 쓴다(손으로 고치지 말 것). {v: 표정표 지문, art: 1 얼굴 그림 | 0 헬멧 우주비행사(임시·기본 아바타), h: [큰 그림 지문, 폭, 높이]}.
   표정표의 칸은 정사각이고 얼굴 자리가 고정이다(머리 꼭대기 11% · 눈 37% · 턱 55% · 가로 가운데) — 작은 창은 그 자리를 확대해 쓴다.
   주문서: docs/spacez_frontier/CAST_ART.md */
(function(){
  'use strict';
  const SZF = window.SZF = window.SZF || {};

  const ART = /*szf:cast:start*/{"a-assembly":{"art":0,"h":["ee5bb4",768,768],"v":"ee907f"},"a-choir":{"art":0,"h":["0674f9",768,768],"v":"f8d84b"},"a-commons":{"art":0,"h":["d3cd57",768,768],"v":"1d061b"},"a-guest":{"art":0,"h":["dbdd64",768,768],"v":"736fbf"},"a-league":{"art":0,"h":["b727df",768,768],"v":"ad9324"},"bora":{"art":0,"h":["e8b575",768,768],"v":"e4c4f3"},"haru":{"art":0,"h":["ee5bb4",768,768],"v":"ee907f"},"kai":{"art":0,"h":["2179e4",768,768],"v":"cf89ed"},"kesi":{"art":0,"h":["b727df",768,768],"v":"ad9324"},"neri":{"art":0,"h":["d3cd57",768,768],"v":"1d061b"},"ode":{"art":0,"h":["0674f9",768,768],"v":"f8d84b"},"sena":{"art":0,"h":["05d407",768,768],"v":"75b3c6"},"theo":{"art":0,"h":["a6c84d",768,768],"v":"4f557a"}}/*szf:cast:end*/;

  const N = (ko, en, ja, zh, es, pt) => ({ ko, en, ja: ja || en, zh: zh || en, es: es || en, pt: pt || es || en });
  const CAST = {
    kai:  { role: 'pilot',   hex: '#4DA3FF', name: N('카이', 'Kai', 'カイ', '凯'),
            title: N('조종사', 'Pilot', 'パイロット', '飞行员', 'Piloto', 'Piloto') },
    sena: { role: 'pilot',   hex: '#38E8C8', name: N('세나', 'Sena', 'セナ', '塞娜'),
            title: N('조종사', 'Pilot', 'パイロット', '飞行员', 'Piloto', 'Piloto') },
    bora: { role: 'control', hex: '#B48CFF', name: N('보라', 'Bora', 'ボラ', '宝拉'),
            title: N('지구 관제', 'Earth Control', '地球管制', '地球管制', 'Control Tierra', 'Controle Terra') },
    theo: { role: 'colony',  hex: '#FFC24D', name: N('테오', 'Theo', 'テオ', '特奥', 'Teo', 'Teo'),
            title: N('거점 기술장', 'Chief Engineer', '拠点技師長', '基地总工', 'Ingeniero jefe', 'Engenheiro-chefe') },
    neri: { role: 'voice', bloc: 'commons',  hex: '#4DA3FF', name: N('네리 사야드', 'Neri Sayad', 'ネリ・サヤド', '内莉·萨亚德') },
    kesi: { role: 'voice', bloc: 'league',   hex: '#FF9A3C', name: N('케시 드레이', 'Kesi Dray', 'ケシ・ドレイ', '凯西·德雷') },
    haru: { role: 'voice', bloc: 'assembly', hex: '#7BE08A', name: N('하루 벤', 'Haru Venn', 'ハル・ヴェン', '哈鲁·文') },
    ode:  { role: 'voice', bloc: 'choir',    hex: '#E070C0', name: N('오데 마루', 'Ode Maru', 'オデ・マル', '奥德·马鲁') },
    /* 다른 플레이어의 기본 아바타(얼굴 없는 헬멧) — 연합 색으로 고른다 */
    'a-commons':  { role: 'avatar', bloc: 'commons',  hex: '#4DA3FF' },
    'a-league':   { role: 'avatar', bloc: 'league',   hex: '#FF9A3C' },
    'a-assembly': { role: 'avatar', bloc: 'assembly', hex: '#7BE08A' },
    'a-choir':    { role: 'avatar', bloc: 'choir',    hex: '#E070C0' },
    'a-guest':    { role: 'avatar', hex: '#9AA6B8' }
  };
  Object.keys(CAST).forEach(id => { CAST[id].id = id; });

  /* 표정 → 칸(열, 행) */
  const EXPR = ['smile', 'happy', 'wow', 'cheer', 'shock', 'hooray', 'grin', 'oops', 'worry', 'cry', 'salute', 'wince'];
  const cell = e => { const i = Math.max(0, EXPR.indexOf(e)); return [i % 4, (i / 4) | 0]; };

  const PILOTS = Object.keys(CAST).filter(id => CAST[id].role === 'pilot');
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const art = id => (own(ART, id) ? ART[id] : null);

  function pilot(){
    let id = '';
    try { id = (SZF.save && SZF.save.get && SZF.save.get().set && SZF.save.get().set.pilot) || ''; } catch (e) { id = ''; }
    if (PILOTS.indexOf(id) >= 0) return id;
    /* 고른 적이 없으면: 얼굴 그림이 있는 조종사 먼저 */
    for (let i = 0; i < PILOTS.length; i++) { const a = art(PILOTS[i]); if (a && a.art) return PILOTS[i]; }
    return PILOTS[0];
  }

  SZF.cast = {
    CAST: CAST, EXPR: EXPR, PILOTS: PILOTS,
    get: id => (own(CAST, id) ? CAST[id] : null),
    cell: cell,
    /** 표정표 주소. 그림이 아직 없으면 null(화면은 색 고리 + 머리글자로 대신한다). */
    url: id => { const a = art(id); return a ? '/assets/frontier/cast/' + id + '.webp?v=' + a.v : null; },
    /** 크게 쓰는 그림(제목·조종사 고르기·소속 고르기): {url, w, h} 또는 null. 따로 그린 상반신(3:4)이 있으면 그것, 없으면 기본 표정을 크게 뽑은 것(1:1). */
    hero: id => { const a = art(id); return (a && a.h) ? { url: '/assets/frontier/cast/' + id + '-hero.webp?v=' + a.h[0], w: a.h[1], h: a.h[2] } : null; },
    /** 얼굴 그림이 들어온 인물인가(false = 헬멧 우주비행사 또는 없음) */
    hasFace: id => { const a = art(id); return !!(a && a.art); },
    pilot: pilot,
    /** 연합의 대변인 id */
    voiceOf: bloc => { for (const id in CAST) if (CAST[id].role === 'voice' && CAST[id].bloc === bloc) return id; return null; },
    /** 다른 플레이어의 기본 아바타 id */
    avatarOf: bloc => (own(CAST, 'a-' + bloc) ? 'a-' + bloc : 'a-guest')
  };
})();
