/* 스페이스-Z: 은하 개척 — 흔적 · 오는 빛 · 세계 전선 띠 · 도전장 (SZF.traces · SZF.tracesCore)
 * 규칙·서버 계약 = docs/spacez_frontier/SOCIAL.md §1.4 §1.5 §4. 서버 호출은 전부 SZF.social(70-social.js)을 지난다 — 여기서 표를 읽거나 쓰지 않는다.
 * 앞부분(tracesCore)은 DOM 없이 돈다: 도전장 부호화·검증·비교 · 오는 빛의 위치 계산 · 길 밝히기 규칙 · 세계 전선 보기 모델. 시험은 node(traces.test.mjs).
 * 뒷부분은 화면: 목적지 시트의 흔적 줄·표지 · 표지 고르기 · 결과 화면 칩 · 지도 위 오는 빛 · 정거장의 세계 전선 띠(71 이 내주는 칸) · 도전장 카드.
 *
 * 약속
 *  - 서버가 없거나(SQL 미적용) 로그인하지 않았으면 서버에서 오는 줄은 아예 그리지 않는다(빈 자리 없음). 도전장은 서버·로그인 없이 돈다.
 *  - 혼자 하는 플레이를 늦추지 않는다: 시트는 서버 없이 먼저 서고, 흔적은 늦게 들어와도 아래 칸이라 위의 것이 밀리지 않는다. 모든 호출은 조용히 실패해도 된다.
 *  - 읽음 표시·접속 시각 없음. 숨김/방해 금지 사용자는 이 기능으로 드러나지 않는다(서버는 구별되는 값을 주지 않고, 여기서도 상태를 읽거나 보내지 않는다).
 *  - 사람 사이의 자유 글 없음 — 표지 틀×낱말, 우편 문구 표뿐. 도전장은 숫자 부호뿐이다.
 *  - 도전장 서명은 '정직한 사용자의 실수·장난'을 막는 수준이다(공개된 소금 + fnv1a32). 위조를 못 막는다 — 도전장에는 보상이 걸려 있지 않아 그래도 된다. */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  /* ═════════ 순수 부분 ═════════ */
  const BLOCS = ['commons', 'league', 'assembly', 'choir'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const popc = (m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
  function fnv(str) {
    let h = 0x811c9dc5; const s = String(str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i) & 255; h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');

  /* ----- 도전장 -----
   * 모양: 1.<목적지번호>.<씨앗36>.<별마스크>.<남은하트>.<시간36>.<조종사>.<연합>.<서명8>  — 영소문자·숫자·점뿐, 길이 ≤ 60.
   * 시간은 10ms 단위(0~65535 = 최대 655초). 연합 4 = 없음. 비교 기준 = 별 개수 → 남은 하트 → 시간(0.1초 넘게 빠른 쪽). */
  const CH = {
    VERSION: 1, MAX_URL: 400, SALT: 'szf-ch1|',
    RE: /^1\.\d{1,2}\.[0-9a-z]{1,7}\.[0-7]\.\d\.[0-9a-z]{1,4}\.\d{1,2}\.[0-4]\.[0-9a-f]{8}$/,
    sig(body) { return hex8(fnv(CH.SALT + body)); },
    /** p = {id:'m07', seed, mask, hearts, relMs, pilot, bloc} → 문자열. 값이 범위를 벗어나면 null */
    encode(p) {
      if (!p || typeof p !== 'object') return null;
      const m = /^m(\d{2})$/.exec(String(p.id)); const n = m ? +m[1] : 0;
      const seed = Math.floor(Number(p.seed)); const mask = Math.floor(Number(p.mask)); const hearts = Math.floor(Number(p.hearts));
      const t = clamp(Math.round(Number(p.relMs) / 10), 0, 65535); const pilot = Math.floor(Number(p.pilot) || 0);
      const bi = BLOCS.indexOf(p.bloc) >= 0 ? BLOCS.indexOf(p.bloc) : 4;
      if (!(n >= 1 && n <= 47) || !(seed >= 1 && seed <= 0x7ffffffe) || !(mask >= 0 && mask <= 7) || !(hearts >= 0 && hearts <= 9) || !isFinite(t) || !(pilot >= 0 && pilot <= 63)) return null;
      const body = [CH.VERSION, n, seed.toString(36), mask, hearts, t.toString(36), pilot, bi].join('.');
      return body + '.' + CH.sig(body);
    },
    /** 문자열 → {id, seed, mask, hearts, relMs, pilot, bloc, raw} | null. opts.valid(id) 가 있으면 그 표에 있는 목적지만 */
    decode(str, opts) {
      if (typeof str !== 'string' || str.length > 80 || !CH.RE.test(str)) return null;
      const a = str.split('.');
      const body = a.slice(0, 8).join('.');
      if (CH.sig(body) !== a[8]) return null;
      const n = +a[1]; const seed = parseInt(a[2], 36); const t = parseInt(a[5], 36); const pilot = +a[6]; const bi = +a[7];
      if (!(n >= 1 && n <= 47) || !(seed >= 1 && seed <= 0x7ffffffe) || !(t >= 0 && t <= 65535) || !(pilot >= 0 && pilot <= 63)) return null;
      const id = 'm' + String(n).padStart(2, '0');
      if (opts && typeof opts.valid === 'function' && !opts.valid(id)) return null;
      return { id, seed, mask: +a[3], hearts: +a[4], relMs: t * 10, pilot, bloc: bi < 4 ? BLOCS[bi] : '', raw: str };
    },
    url(code, origin) { return String(origin || 'https://luckyplz.com').replace(/\/+$/, '') + '/games/frontier/?ch=' + code; },
    /** 주소(또는 '?ch=…' 검색 문자열)에서 부호 꺼내기. 길이·글자가 틀리면 null */
    parse(search) {
      search = String(search || '');
      if (search.length > CH.MAX_URL) return null;
      const m = /[?&]ch=([0-9a-z.]{10,80})(?:&|#|$)/.exec(search);
      return m ? m[1] : null;
    },
    /** 1 = 내가 이김 · 0 = 비김 · -1 = 짐.  facts = {mask, hearts, relMs} (남은 하트·시간은 별이 같을 때만 본다) */
    compare(mine, theirs) {
      const a = popc(mine.mask | 0); const b = popc(theirs.mask | 0);
      if (a !== b) return a > b ? 1 : -1;
      if ((mine.hearts | 0) !== (theirs.hearts | 0)) return (mine.hearts | 0) > (theirs.hearts | 0) ? 1 : -1;
      const d = (theirs.relMs | 0) - (mine.relMs | 0);
      return Math.abs(d) < 100 ? 0 : (d > 0 ? 1 : -1);
    },
    /** 받는 쪽이 이 도전장으로 날 수 있나 — Z = SZF(경제·데이터). 별 1개 이상 깬 목적지만(첫 클리어로 장부에 오르지 않게) */
    accept(p, Z) {
      const d = Z.data && Z.data.DEST && Z.data.DEST[p.id];
      if (!d) return { ok: false, why: 'bad' };
      const sc = Z.data.SECTORS[d.sec - 1];
      if (!sc || !sc.live || d.sec > Z.save.get().sec.open) return { ok: false, why: 'sec', sec: d.sec };
      if (!Z.econ.available(p.id)) return { ok: false, why: 'prev' };
      if (Z.econ.stars(p.id) < 1) return { ok: false, why: 'clear' };
      return { ok: true };
    },
    /** 저장 목록(최신이 앞, 같은 부호는 하나, 최대 5개) */
    keep(list, code, max) {
      const out = [code].concat((Array.isArray(list) ? list : []).filter((x) => typeof x === 'string' && x !== code));
      return out.slice(0, max || 5);
    }
  };

  /* ----- 오는 빛 ----- */
  const transit = {
    /** 떠난 순간(0) ~ 도착(1)의 위치 */
    u(sentMs, deliverMs, nowMs) {
      const span = deliverMs - sentMs;
      if (!(span > 0)) return nowMs >= deliverMs ? 1 : 0;
      return clamp((nowMs - sentMs) / span, 0, 1);
    },
    /** 서버는 보낸 사람의 섹터만 준다 — 그 섹터의 목적지 하나를 우편 고유값에서 뽑아 출발점으로 삼는다(같은 우편은 늘 같은 점). 내 표식과 같은 점은 비킨다 */
    startId(ids, key, avoid) {
      if (!Array.isArray(ids) || !ids.length) return null;
      let i = fnv(String(key)) % ids.length;
      if (ids[i] === avoid) i = (i + 1) % ids.length;
      return ids[i] === avoid ? null : ids[i];
    },
    parse(x) {
      const sent = Date.parse(x && x.sent_at); const deliver = Date.parse(x && x.deliver_at);
      if (!isFinite(sent) || !isFinite(deliver)) return null;
      const sec = clamp(Math.floor(Number(x.sec)) || 1, 1, 8);
      return { key: String(x.sent_at) + '|' + String(x.deliver_at), sent, deliver, sec };
    }
  };

  /* ----- 길 밝히기: 링크한 사람의 중계기가 그 목적지에 있고, 오늘 아직 안 쓴 사람이면 한 명 ----- */
  const relay = {
    pick(links, dest, used, day) {
      const seen = used && used.day === day && Array.isArray(used.uids) ? used.uids : [];
      const c = (Array.isArray(links) ? links : []).filter((l) => l && typeof l.uid === 'string' && Array.isArray(l.relays) && l.relays.indexOf(dest) >= 0 && seen.indexOf(String(l.uid).toLowerCase()) < 0);
      c.sort((a, b) => (String(a.uid) < String(b.uid) ? -1 : 1));
      return c.length ? c[0] : null;
    },
    mark(used, uid, day) {
      const base = used && used.day === day && Array.isArray(used.uids) ? used.uids.slice() : [];
      const u = String(uid).toLowerCase();
      if (base.indexOf(u) < 0) base.push(u);
      return { day, uids: base.slice(-32) };
    }
  };

  /* ----- 세계 전선 보기 모델 (szf_world 답 → 화면이 그대로 그리는 값) ----- */
  function worldModel(w, o) {
    o = o || {};
    const lag = typeof o.lag === 'function' ? o.lag : () => 0;
    const mySec = clamp(Math.floor(Number(o.mySec)) || 1, 1, 8);
    const secs = (w && Array.isArray(w.secs)) ? w.secs : [];
    const cells = secs.map((x) => {
      const scores = {}; let max = 0; let top = 0; let ties = 0; let lead = null;
      BLOCS.forEach((b) => {
        const r = (x.blocs && x.blocs[b]) || {};
        const score = Math.max(0, Number(r.score) || 0); const people = Math.max(0, Math.floor(Number(r.people)) || 0);
        scores[b] = { score, people };
        if (score > max) max = score;
        if (score > top) { top = score; ties = 1; lead = b; } else if (score === top && score > 0) ties++;
      });
      const owner = BLOCS.indexOf(x.owner) >= 0 ? x.owner : null;
      return {
        sec: x.sec | 0, fresh: !!x.fresh, day: x.day,
        lead: x.owner === undefined ? (ties === 1 ? lead : null) : owner,        // 서버가 정한 우세. 값이 없을 때만 점수로 가린다(동점 = 없음)
        tie: !owner && ties > 1, empty: max <= 0, scores, max, lagSec: lag(mySec, x.sec | 0),
        order: BLOCS.slice().sort((a, b) => (scores[b].score - scores[a].score) || (BLOCS.indexOf(a) - BLOCS.indexOf(b)))
      };
    });
    const prev = w && w.prev && typeof w.prev === 'object' ? { season: w.prev.season | 0, winner: BLOCS.indexOf(w.prev.winner) >= 0 ? w.prev.winner : null, canClaim: w.prev.can_claim === true } : null;
    return {
      cells, mySec, day: w ? w.day : null, season: w ? w.season : null, daysLeft: Math.max(0, (w && w.days_left) | 0),
      myBloc: (w && w.my && BLOCS.indexOf(w.my.bloc) >= 0) ? w.my.bloc : null, myPts: Math.max(0, (w && w.my && w.my.pts_today) | 0), prev,
      anyFar: cells.some((c) => !c.fresh)
    };
  }

  SZF.tracesCore = { BLOCS, fnv, CH, transit, relay, worldModel, popc };
  if (typeof document === 'undefined') { if (typeof module !== 'undefined' && module.exports) module.exports = SZF.tracesCore; return; }

  /* ═════════ 화면 ═════════ */
  const ui = SZF.ui;
  if (!ui || !SZF.i18n) return;
  const D_ = document;
  const press = ui.press;
  /* ui.h 의 style 객체는 사용자 속성(--bc)을 못 넣는다 → bc 키를 따로 받는다 */
  const h = (tag, a, ...kids) => { const bc = a && a.bc; if (bc) { a = Object.assign({}, a); delete a.bc; } const e = ui.h(tag, a, ...kids); if (bc) e.style.setProperty('--bc', bc); return e; };
  const T = (k, v) => SZF.t(k, v);
  const L10 = (o) => SZF.L(o);
  const soc = () => SZF.social;
  const safe = (fn, d) => { try { return fn(); } catch (e) { if (root.console) console.error(e); return d; } };
  const icon = (n, s, c) => SZF.icon(n, s, c);
  const calm = () => !!ui.calm;

  const N = (ko, en, ja, zh, es, pt) => ({ ko, en, ja, zh, es, pt });
  const STR = {
    'tr.first': N('첫 개척 {n}', 'First: {n}', '初開拓 {n}', '首位开拓 {n}', 'Primero: {n}', 'Primeiro: {n}'),
    'tr.wit': N('다녀간 증인 {n}', '{n} witnesses', '訪れた証人 {n}', '到访见证人 {n}', '{n} testigos', '{n} testemunhas'),
    'tr.ack': N('응답', 'Reply', '応答', '回应', 'Responder', 'Responder'),
    'tr.put': N('표지 남기기', 'Leave a beacon', '標識を残す', '留下标识', 'Dejar baliza', 'Deixar marcador'),
    'tr.put.edit': N('표지 바꾸기', 'Change beacon', '標識を変える', '更换标识', 'Cambiar baliza', 'Trocar marcador'),
    'tr.put.save': N('남기기', 'Place', '残す', '留下', 'Dejar', 'Deixar'),
    'tr.put.done': N('표지를 남겼어요', 'Beacon placed', '標識を残しました', '已留下标识', 'Baliza colocada', 'Marcador deixado'),
    'tr.chip.front': N('+{n} 전선 기여', '+{n} to the front', '前線貢献 +{n}', '前线贡献 +{n}', '+{n} al frente', '+{n} para a frente'),
    'tr.lit': N('{n}의 중계기가 길을 밝혔어요', '{n}’s relay lit the way', '{n}の中継機が道を照らしました', '{n}的中继器照亮了前路', 'El relé de {n} iluminó el camino', 'O relé de {n} iluminou o caminho'),
    'tr.thanks': N('감사 +{n}', 'Thanks +{n}', '感謝 +{n}', '感谢 +{n}', 'Gracias +{n}', 'Gratidão +{n}'),
    'tr.w.days': N('시즌 {n}일 남음', 'Season: {n} days left', 'シーズン残り{n}日', '赛季还剩{n}天', 'Quedan {n} días', 'Faltam {n} dias'),
    'tr.w.pts': N('오늘 내 기여', 'My share today', '今日の私の貢献', '今日我的贡献', 'Mi aporte de hoy', 'Minha parte hoje'),
    'tr.w.pick': N('어느 시계를 따르나요?', 'Which clock will you follow?', 'どの時計に従いますか？', '你要追随哪块时钟？', '¿Qué reloj seguirás?', 'Que relógio você vai seguir?'),
    'tr.w.fresh': N('오늘 집계', 'Today’s count', '今日の集計', '今日统计', 'Recuento de hoy', 'Contagem de hoje'),
    'tr.w.yday': N('어제 집계', 'Yesterday’s count', '昨日の集計', '昨日统计', 'Recuento de ayer', 'Contagem de ontem'),
    'tr.w.lag': N('이곳 소식은 빛으로 {n} 걸려요', 'News from here takes {n} by light', 'ここの知らせは光で{n}かかります', '这里的消息靠光要{n}', 'Las noticias tardan {n} en llegar', 'As notícias levam {n} para chegar'),
    'tr.w.lagfar': N('먼 곳이라 어제 소식이에요 · 빛으로 {n}', 'Far away, so it is yesterday’s news · {n} by light', '遠いので昨日の知らせです · 光で{n}', '距离远，所以是昨天的消息 · 光要{n}', 'Lejos: noticias de ayer · {n} de luz', 'Longe: notícias de ontem · {n} de luz'),
    'tr.w.tie': N('동점', 'Tied', '同点', '平局', 'Empate', 'Empate'),
    'tr.w.none': N('기여 없음', 'No activity', '貢献なし', '暂无贡献', 'Sin actividad', 'Sem atividade'),
    'tr.w.claim': N('시즌 보상 받기', 'Claim season reward', 'シーズン報酬を受け取る', '领取赛季奖励', 'Recoger recompensa', 'Receber recompensa'),
    'tr.w.claimed': N('포드 {n}개를 받았어요', 'Got {n} pods', 'ポッド{n}個を受け取りました', '领到{n}个补给舱', 'Recibiste {n} cápsulas', 'Recebeu {n} cápsulas'),
    'tr.w.ppl': N('{n}명', '{n}', '{n}人', '{n}人', '{n}', '{n}'),
    'tr.ch.btn': N('도전장', 'Challenge', '挑戦状', '挑战书', 'Desafío', 'Desafio'),
    'tr.ch.back': N('되받아치기', 'Counter-challenge', '挑戦状を返す', '回敬挑战', 'Devolver el reto', 'Devolver o desafio'),
    'tr.ch.text': N('내 기록을 넘어 보세요', 'Beat my run', '私の記録を超えてみて', '来超越我的纪录', 'Supera mi marca', 'Supere minha marca'),
    'tr.ch.copied': N('도전장 링크를 복사했어요', 'Challenge link copied', '挑戦状のリンクをコピーしました', '已复制挑战书链接', 'Enlace del reto copiado', 'Link do desafio copiado'),
    'tr.ch.in': N('도전장 도착', 'Challenge received', '挑戦状が届きました', '收到挑战书', 'Desafío recibido', 'Desafio recebido'),
    'tr.ch.go': N('받기', 'Accept', '受ける', '接受挑战', 'Aceptar', 'Aceitar'),
    'tr.ch.later': N('나중에', 'Later', 'あとで', '以后再说', 'Luego', 'Depois'),
    'tr.ch.need': N('섹터 {n}에 먼저 닿아야 해요', 'Reach sector {n} first', 'まずセクター{n}に到達しましょう', '请先到达星区{n}', 'Llega primero al sector {n}', 'Chegue antes ao setor {n}'),
    'tr.ch.clear': N('이곳을 먼저 한 번 깨 주세요', 'Clear this place once first', 'まずここを一度攻略しましょう', '请先完成这里一次', 'Completa este lugar una vez', 'Conclua este lugar uma vez'),
    'tr.ch.open': N('목적지 열기', 'Open destination', '目的地を開く', '打开目的地', 'Abrir destino', 'Abrir destino'),
    'tr.ch.win': N('이겼어요', 'You win', '勝ちました', '你赢了', 'Ganaste', 'Você venceu'),
    'tr.ch.lose': N('졌어요', 'You lost', '負けました', '你输了', 'Perdiste', 'Você perdeu'),
    'tr.ch.draw': N('비겼어요', 'A draw', '引き分け', '平局', 'Empate', 'Empate'),
    'tr.ch.them': N('친구', 'Friend', '友だち', '朋友', 'Amigo', 'Amigo'),
    'tr.ch.you': N('나', 'Me', '私', '我', 'Yo', 'Eu'),
    'tr.ch.chlr': N('도전자', 'Challenger', '挑戦者', '挑战者', 'Retador', 'Desafiante'),
    'tr.ch.bad': N('도전장이 올바르지 않아요', 'That challenge is not valid', '挑戦状が正しくありません', '挑战书无效', 'El desafío no es válido', 'O desafio não é válido'),
    'tr.ch.sent': N('도전장을 보냈어요', 'Challenge sent', '挑戦状を送りました', '已发送挑战书', 'Desafío enviado', 'Desafio enviado'),
    'tr.ch.chip': N('도전장 {n}', 'Challenges {n}', '挑戦状 {n}', '挑战书 {n}', 'Retos {n}', 'Desafios {n}'),
    'tr.ch.pend': N('친구의 도전장이 도착했어요', 'A friend sent a challenge', '友だちから挑戦状が届きました', '朋友发来了挑战书', 'Un amigo envió un reto', 'Um amigo enviou um desafio'),
    'tr.ch.see': N('보기', 'View', '見る', '查看', 'Ver', 'Ver')
  };
  (function reg() { const t = {}; ['ko', 'en', 'ja', 'zh', 'es', 'pt'].forEach((lg) => { t[lg] = {}; Object.keys(STR).forEach((k) => { t[lg][k] = STR[k][lg]; }); }); SZF.i18n.add(t); })();

  /* ----- 작은 도구 ----- */
  function memLS() {
    const m = new Map();
    return {
      get(k) { try { const v = root.localStorage.getItem(k); if (v !== null && v !== undefined) return v; } catch (e) { /* 메모리로 */ } return m.has(k) ? m.get(k) : null; },
      set(k, v) { try { root.localStorage.setItem(k, v); m.delete(k); } catch (e) { m.set(k, v); } }
    };
  }
  const LS = memLS();
  const jget = (k, d) => { try { const v = LS.get(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const jset = (k, v) => { try { LS.set(k, JSON.stringify(v)); } catch (e) { /* 무시 */ } };
  const errText = (c) => (soc() ? soc().err.text(c) : T('sn.off'));
  const toast = (text, ic) => ui.toast({ icon: ic || 'info', text, ms: 2200 });
  const loggedIn = () => { const s = soc(); return !!(s && s.me && s.me.uid); };
  const pilotIdOf = (idx) => { const P = (SZF.cast && SZF.cast.PILOTS) || ['kai']; return P[((idx | 0) % P.length + P.length) % P.length]; };
  const pilotIdx = () => { const P = (SZF.cast && SZF.cast.PILOTS) || []; return Math.max(0, P.indexOf(ui.pilotId())); };
  const blocHex = (b) => safe(() => SZF.blocHex(b), '#9AA6B8') || '#9AA6B8';
  const blocName = (b) => { const B = safe(() => SZF.data.BLOCS[b]); return B ? L10(B.name) : ''; };
  const myBloc = () => safe(() => SZF.econ.bloc(), null) || null;
  const nfmt = (n) => { try { return Number(n).toLocaleString(SZF.lang || 'en'); } catch (e) { return String(n); } };
  function guestFace(size) { return ui.face((SZF.cast && SZF.cast.avatarOf) ? SZF.cast.avatarOf('') : 'a-guest', 'smile', size, { head: true }); }
  function faceOf(pilotIndex, bloc, size) { return ui.face(pilotIdOf(pilotIndex), 'smile', size, { head: true, ring: blocHex(bloc) }); }
  /* 층을 닫으면 history.back() 이 비동기로 돈다 — 끝나기 전에 다음 층(pushState)을 열면 기록이 어긋난다(41-flow.js settleAfter 와 같은 약속) */
  function settle(fn) {
    return new Promise((res) => {
      let d = false;
      const f = () => { if (d) return; d = true; root.removeEventListener('popstate', f); setTimeout(res, 0); };
      root.addEventListener('popstate', f);
      setTimeout(f, 500);
      try { fn(); } catch (e) { if (root.console) console.error(e); f(); }
    });
  }
  function loginHint() {
    ui.confirm({ title: errText('login'), yes: T('sn.signin'), no: T('ui.no') }).then((ok) => {
      if (ok) { try { location.href = '/auth/?return=' + encodeURIComponent('/games/frontier/'); } catch (e) { /* 무시 */ } }
    });
  }
  async function shareUrl(text, url) {
    try {
      if (root.LpShare && root.LpShare.kakao) { root.LpShare.kakao(text, url); return true; }
      if (root.navigator && navigator.share) { await navigator.share({ text, url }); return true; }
    } catch (e) { if (e && e.name === 'AbortError') return false; }
    try { await navigator.clipboard.writeText(url); toast(T('tr.ch.copied'), 'check'); return true; } catch (e) { toast(url); return false; }
  }
  const validDest = (id) => !!(SZF.data && SZF.data.DEST && SZF.data.DEST[id]);

  const traces = SZF.traces = { core: SZF.tracesCore, blocHook: null };

  /* ═════════ 목적지 시트: 흔적 한 줄 · 표지 ═════════ */
  const viewCache = new Map();
  const VIEW_TTL = 120000;
  function authHint() {
    try { const l = root.localStorage; for (let i = 0; i < l.length; i++) { const k = l.key(i); if (k && /^sb-.*-auth-token$/.test(k)) return true; } } catch (e) { /* 무시 */ }
    return false;
  }
  /* 서버를 이미 알고 있거나(on) 로그인 흔적이 있을 때만 묻는다 — 손님이 목적지 시트를 연 것만으로 Supabase 를 내려받지 않는다(사회 화면을 열거나 임무를 끝낸 뒤에야 서버가 켜진다) */
  const mayAsk = () => { const s = soc(); return !!(s && (s.on === true || authHint())); };
  function loadView(id, fresh) {
    const s = soc(); if (!s || !mayAsk()) return Promise.resolve(null);
    const k = id + '|' + (s.me && s.me.uid || '');
    const e = viewCache.get(k);
    if (!fresh && e && Date.now() - e.t < VIEW_TTL) return e.p;
    const p = s.traces.view(id, { fresh: !!fresh }).catch(() => null);
    viewCache.set(k, { p, t: Date.now() });
    p.then((v) => { if (v === null || !s.on) viewCache.delete(k); });      // 실패한(서버가 꺼진) 답은 남기지 않는다
    return p;
  }
  /** 그림 위 제목 아래 한 줄. 서버가 켜져 있다고 이미 알면 높이를 미리 잡아 늦게 와도 아무것도 밀리지 않는다 */
  traces.destLine = function (id, el) {
    const s = soc(); if (!s) return;
    if (s.on === true) { el.hidden = false; el.classList.add('rs'); }
    setTimeout(async () => {
      if (!el.isConnected) return;
      const v = await loadView(id);
      if (!el.isConnected) return;
      if (!s.on || !v || (!v.clears && !v.first)) { el.hidden = true; el.classList.remove('rs'); return; }
      const paint = () => {
        el.textContent = '';
        if (v.first && v.first.nickname) el.append(h('span', { class: 'f', html: icon('flag', 13) + '<b></b>' }));
        if (el.firstChild) el.firstChild.querySelector('b').textContent = T('tr.first', { n: v.first.nickname });
        el.append(h('span', { class: 'w', html: icon('users', 13) + '<b></b>' }));
        el.lastChild.querySelector('b').textContent = T('tr.wit', { n: nfmt(v.clears) });
      };
      paint(); el.hidden = false; el.classList.add('rs');
      if (SZF.on && !el._lg) { el._lg = true; const off = SZF.on('lang', () => { if (!el.isConnected) { off(); return; } paint(); }); }      // 시트가 닫히면 다음 언어 바뀜 때 스스로 떼어 낸다
    }, 240);
  };
  /** 시트 맨 아래(버튼 뒤) 표지 칸. 늦게 와도 위의 것을 밀지 않는다 */
  traces.destBeacons = function (id, dc, o) {
    const s = soc(); if (!s) return;
    const box = h('div', { class: 'szf-tr-bx', hidden: true });
    dc.append(box);
    const paint = async (fresh) => {
      const v = await loadView(id, fresh);
      if (!box.isConnected || !s.on || !v) return;
      box.textContent = '';
      const mine = v.beacons.find((b) => b.mine) || null;
      v.beacons.filter((b) => !b.mine).slice(0, 3).forEach((b) => box.append(beaconRow(id, b, false)));
      if (mine) box.append(beaconRow(id, mine, true));
      if (o && o.cleared) {
        const pb = h('button', { class: 'szf-btn szf-tr-put', html: icon('beacon', 20) + '<span></span>' });
        pb.querySelector('span').textContent = T(mine ? 'tr.put.edit' : 'tr.put');
        press(pb, () => { if (!loggedIn()) { loginHint(); return; } openPicker(id, mine, () => paint(true)); });
        box.append(pb);
      }
      box.hidden = !box.firstChild;
    };
    setTimeout(() => { if (box.isConnected) paint(false); }, 280);
  };
  function beaconRow(id, b, mine) {
    const s = soc();
    const row = h('div', { class: 'szf-tr-bc' + (mine ? ' mine' : '') });
    const ack = h('button', { class: 'ak' + (b.acked ? ' on' : ''), 'aria-label': T('tr.ack'), html: icon(b.acked ? 'check' : 'heart', 16) + '<b class="szf-num"></b>' });
    ack.querySelector('b').textContent = String(b.acks | 0);
    if (mine) { ack.disabled = true; ack.classList.add('me'); }
    press(ack, async () => {
      if (mine || ack.classList.contains('on')) return;
      if (!loggedIn()) { loginHint(); return; }
      ack.disabled = true;
      const r = await s.traces.ack(b.id);
      if (!r.ok && r.error !== 'acked') { ack.disabled = false; toast(errText(r.error)); return; }
      ack.classList.add('on'); ack.disabled = false;
      ack.querySelector('svg').outerHTML = icon('check', 16);
      if (r.ok) ack.querySelector('b').textContent = String((b.acks | 0) + 1);
    });
    row.append(guestFace(34), h('span', { class: 'tx' }, h('span', { class: 'm', text: s.text.compose(b.tpl, b.word) }), h('span', { class: 'n', text: b.nickname || '' })), ack);
    return row;
  }

  /* ----- 표지 고르기: 틀 × 낱말 두 개의 휠 + 지금 언어로 미리보기 ----- */
  function wheel(items, start, onPick) {
    const el = h('div', { class: 'wh', role: 'listbox' });
    const pad = h('div', { class: 'pd' });
    el.append(pad.cloneNode(), ...items.map((t, i) => h('button', { class: 'it', role: 'option', 'data-i': i, text: t, press: () => { go(i, true); } })), pad.cloneNode());
    const IH = 44; let cur = start; let raf = 0;
    function mark() { el.querySelectorAll('.it').forEach((x, j) => { x.classList.toggle('on', j === cur); x.setAttribute('aria-selected', j === cur ? 'true' : 'false'); }); }
    function go(i, smooth) { cur = clamp(i, 0, items.length - 1); el.scrollTo({ top: cur * IH, behavior: smooth && !calm() ? 'smooth' : 'auto' }); mark(); onPick(cur); }
    el.addEventListener('scroll', () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; const i = clamp(Math.round(el.scrollTop / IH), 0, items.length - 1); if (i !== cur) { cur = i; mark(); onPick(cur); } });
    }, { passive: true });
    requestAnimationFrame(() => { el.scrollTop = cur * IH; mark(); });
    return { el, get index() { return cur; }, set(i) { go(i, false); } };
  }
  function openPicker(id, mine, done) {
    const s = soc();
    const sh = ui.sheet({ cls: 'szf-tr-pk' });
    const b = sh.body;
    let tpl = mine ? mine.tpl | 0 : 0; let word = mine ? mine.word | 0 : 0;
    const prev = h('div', { class: 'pv', 'aria-live': 'polite' });
    const upd = () => { prev.textContent = s.text.compose(tpl, word); };
    const wt = wheel(s.text.templates(), tpl, (i) => { tpl = i; upd(); });
    const ww = wheel(s.text.words(), word, (i) => { word = i; upd(); });
    const go = h('button', { class: 'szf-btn pri', html: icon('beacon', 20) + '<span></span>' });
    go.querySelector('span').textContent = T('tr.put.save');
    upd();
    press(go, async () => {
      go.disabled = true;
      const r = await s.traces.put(id, tpl, word);
      if (!r.ok) { go.disabled = false; toast(errText(r.error)); return; }
      sh.close(); toast(T('tr.put.done'), 'beacon');
      if (done) done();
    });
    b.append(h('h3', { class: 'szf-ttl', text: T(mine ? 'tr.put.edit' : 'tr.put') }), prev, h('div', { class: 'whs' }, wt.el, ww.el, h('i', { class: 'band' })), go);
    traces._picker = { wt, ww };
  }

  /* ═════════ 임무 뒤: 전선 기여 · 도전장 비교 · 도전장 보내기 ═════════ */
  function payloadFromRun(id, r, sm) {
    const E = SZF.econ;
    const bits = safe(() => E.starsOf(id, r, { mercy: !!(sm && sm.mercy) }), [0, 0, 0]);
    return CH.encode({ id, seed: r.seed, mask: bits[0] | (bits[1] << 1) | (bits[2] << 2), hearts: Math.min(9, Math.max(0, r.hearts | 0)), relMs: r.relMs, pilot: pilotIdx(), bloc: myBloc() });
  }
  function shareChip(code, labelKey) {
    const b = h('button', { class: 'szf-tr-chip chal', html: icon('chal', 16) + '<span></span>' });
    b.querySelector('span').textContent = T(labelKey || 'tr.ch.btn');
    press(b, () => { shareUrl(T('tr.ch.text'), CH.url(code, root.location && root.location.origin)); });
    return b;
  }
  function factsOf(id, r, sm) {
    const bits = r && r.won ? safe(() => SZF.econ.starsOf(id, r, { mercy: false }), [0, 0, 0]) : [0, 0, 0];
    return { mask: bits[0] | (bits[1] << 1) | (bits[2] << 2), hearts: r && r.won ? Math.max(0, r.hearts | 0) : 0, relMs: r ? r.relMs | 0 : 0 };
  }
  function factsRow(f, who, win, p, label) {
    const c = h('div', { class: 'fc' + (win ? ' win' : '') },
      who,
      label ? h('span', { class: 'lb', text: label }) : null,
      h('span', { class: 'st', html: ui.stars(f.mask, 14, { mask: true }) }),
      h('span', { class: 'ht', html: icon('heartf', 12) + '<b class="szf-num">' + (f.hearts | 0) + '</b>' }),
      h('span', { class: 'tm szf-num', text: SZF.fmtDur ? SZF.fmtDur(f.relMs) : Math.round(f.relMs / 1000) + 's' }));
    if (win) c.append(h('i', { class: 'cr', html: icon('trophy', 16) }));
    void p;
    return c;
  }
  traces.afterFlight = function (a) {
    const sm = a.out && a.out.summary; const r = a.out && a.out.result; const ctl = a.ctl;
    if (!sm || !r || !ctl) return;
    if (a.challenge) { challengeResult(a, sm, r, ctl); return; }
    if (!a.won) return;
    const code = payloadFromRun(a.id, r, sm);
    if (code) { jset('szf_tr_last', code); ctl.addRx(shareChip(code)); }
    const s = soc(); if (!s) return;
    if (authHint()) safe(() => s.mail.watch(true));                              // 임무를 끝낸 뒤부터 우편함 확인을 켠다
    (async () => {
      if (!(s.me && s.me.uid) && !(await Promise.resolve(s.ready()).then(() => s.on && s.me.uid))) return;
      await s.sync().catch(() => {});
      let add = 0;
      const kinds = sm.daily ? ['clear', 'daily'] : ['clear'];
      for (let i = 0; i < kinds.length; i++) { const x = await s.traces.clear(a.id, kinds[i]); if (x && x.ok) add += (x.pts_added | 0); }
      if (add > 0 && ctl) {
        const chip = h('span', { class: 'szf-tr-chip front', html: SZF.emblem(myBloc() || 'none', 16) + '<span></span>' });
        chip.querySelector('span').textContent = T('tr.chip.front', { n: add });
        ctl.addRx(chip, true);
      }
      s.sync().catch(() => {});
      warmLinks();
    })().catch(() => {});
  };
  function challengeResult(a, sm, r, ctl) {
    const theirs = a.challenge.theirs;
    const mine = factsOf(a.id, r, sm);
    const cmp = CH.compare(mine, theirs);
    const row = h('div', { class: 'szf-tr-cmp' });
    const youFace = ui.face(ui.pilotId(), 'smile', 34, { head: true, ring: ui.blocHex() });
    const verdict = h('div', { class: 'vd ' + (cmp > 0 ? 'w' : (cmp < 0 ? 'l' : 'd')), text: T(cmp > 0 ? 'tr.ch.win' : (cmp < 0 ? 'tr.ch.lose' : 'tr.ch.draw')) });
    // 내 카드가 항상 왼쪽, 이름표는 '나'. 판정은 내 카드 바로 아래. 도전자 카드는 오른쪽에 그 사람의 조종사 이름(없으면 '도전자')
    const theirName = safe(() => { const c = SZF.cast && SZF.cast.get(pilotIdOf(theirs.pilot)); return c && c.name ? L10(c.name) : ''; }, '') || T('tr.ch.chlr');
    row.append(h('div', { class: 'col me' }, factsRow(mine, youFace, cmp > 0, null, T('tr.ch.you')), verdict),
      h('b', { class: 'vs', text: 'VS' }),
      h('div', { class: 'col th' }, factsRow(theirs, faceOf(theirs.pilot, theirs.bloc, 34), cmp < 0, null, theirName)));
    const box = h('div', { class: 'szf-tr-cmpb' }, row);
    ctl.addRx(box);
    if (sm.won) {
      const code = payloadFromRun(a.id, r, sm);
      if (code) { jset('szf_tr_last', code); ctl.addRx(shareChip(code, 'tr.ch.back')); }
    }
  }

  /* ═════════ 길 밝히기 ═════════ */
  const LK = { list: [], uid: null, at: 0, busy: false };
  function readLinks() {
    const s = soc(); if (!s || !s.on || !s.me.uid) return [];
    if (LK.uid === s.me.uid && LK.list.length) return LK.list;
    const st = jget('szf_tr_lk', null);
    if (st && st.uid === s.me.uid && Array.isArray(st.list)) { LK.list = st.list; LK.uid = st.uid; return LK.list; }
    return [];
  }
  function warmLinks() {
    const s = soc(); if (!s || !s.on || !s.me.uid || LK.busy || Date.now() - LK.at < 5 * 60000) return;
    LK.busy = true; LK.at = Date.now();
    s.links.list().then((l) => {
      LK.list = (l || []).map((x) => ({ uid: String(x.uid).toLowerCase(), nickname: String(x.nickname || ''), relays: Array.isArray(x.relays) ? x.relays.filter((r) => typeof r === 'string').slice(0, 64) : [] }));
      LK.uid = s.me.uid; jset('szf_tr_lk', { uid: LK.uid, list: LK.list });
    }).catch(() => {}).then(() => { LK.busy = false; });
  }
  const todayDay = () => safe(() => soc().ctl.today().day, Math.floor(Date.now() / 86400000));
  /** 출격 때(통신 없음): 오늘 아직 안 쓴 링크한 사람의 중계기가 이 목적지에 있으면 그 사람 */
  traces.lightPick = function (id) {
    const list = readLinks();
    if (!list.length) { warmLinks(); return null; }
    const l = relay.pick(list, id, jget('szf_tr_lit', null), todayDay());
    return l ? { uid: l.uid, nickname: l.nickname } : null;
  };
  /** 계약에 방패 하나 — 엔진이 이미 아는 칸(tech.startItems)을 쓴다. 엔진은 시작 아이템을 하나만 받아서, 이미 방패 기술이 있거나 아이템이 꺼진 미션이면 아무것도 하지 않고(쓴 것으로 치지도 않는다) false */
  traces.applyLight = function (c, lt) {
    if (!c || !c.tech || !lt || !lt.uid) return false;
    if (c.feat && (c.feat.items === 0 || c.feat.items === false)) return false;
    if (Array.isArray(c.tech.startItems) && c.tech.startItems.length) return false;
    c.tech.startItems = ['shield'];
    jset('szf_tr_lit', relay.mark(jget('szf_tr_lit', null), lt.uid, todayDay()));
    setTimeout(() => toast(T('tr.lit', { n: lt.nickname }), 'shield'), 1700);
    return true;
  };

  /* ═════════ 지도 위 오는 빛 ═════════ */
  const LT = { items: [], timer: 0, nodes: new Map(), routes: new Map(), arrived: new Set(), asked: 0 };
  const NS = 'http://www.w3.org/2000/svg';
  function mapVisible() { return !D_.hidden && ui.tabs.current() === 'map'; }
  function ltStop() { if (LT.timer) { clearInterval(LT.timer); LT.timer = 0; } }
  function ltSync() {
    if (LT.items.length && mapVisible()) { if (!LT.timer) { LT.timer = setInterval(ltStep, 1000); ltStep(); } } else ltStop();
  }
  function ltStep() {
    const s = soc(); const st = SZF.stage;
    if (!s || !st || !st.lightLayer || !LT.items.length || !mapVisible()) { ltSync(); return; }
    const g = st.lightLayer(); if (!g) return;
    const base = st.markerId && st.markerId(); if (!base) return;
    const now = s.ctl.serverNow();
    LT.items = LT.items.filter((it) => {
      const u = transit.u(it.sent, it.deliver, now);
      if (u >= 1) {
        const n = LT.nodes.get(it.key); if (n) { n.remove(); LT.nodes.delete(it.key); }
        if (!LT.arrived.has(it.key)) {
          LT.arrived.add(it.key);
          safe(() => st.pulse(base)); safe(() => ui.tabs.badge('station', true));
          safe(() => s.mail.tick({ force: true }));
        }
        return false;
      }
      let fn = LT.routes.get(it.key + '|' + base);
      if (fn === undefined) {
        const ids = (SZF.data.inSector(it.sec) || []);
        const from = transit.startId(ids, it.key, base);
        fn = from ? st.route(from, base) : null;
        LT.routes.set(it.key + '|' + base, fn);
      }
      if (!fn) return true;
      const p = fn(u);
      let n = LT.nodes.get(it.key);
      if (!n) {
        n = D_.createElementNS(NS, 'g'); n.setAttribute('class', 'szf-st-lt');
        const hh = D_.createElementNS(NS, 'circle'); hh.setAttribute('class', 'h'); hh.setAttribute('r', '3.6');
        const cc = D_.createElementNS(NS, 'circle'); cc.setAttribute('class', 'c'); cc.setAttribute('r', '1.5');
        n.append(hh, cc); g.append(n); LT.nodes.set(it.key, n);
        n.style.transition = 'none';
        n.style.transform = 'translate(' + p[0].toFixed(2) + 'px,' + p[1].toFixed(2) + 'px)';
        void n.getBoundingClientRect(); n.style.transition = '';
        return true;
      }
      n.style.transform = 'translate(' + p[0].toFixed(2) + 'px,' + p[1].toFixed(2) + 'px)';
      return true;
    });
    if (!LT.items.length) ltStop();
  }
  async function ltRefresh(fresh) {
    const s = soc(); if (!s || s.on !== true || !s.me.uid) return;
    const b = await s.mail.box({ fresh: !!fresh }).catch(() => null);
    if (!b) return;
    const keep = new Set();
    LT.items = (b.transit || []).map(transit.parse).filter(Boolean);
    LT.items.forEach((it) => keep.add(it.key));
    LT.nodes.forEach((n, k) => { if (!keep.has(k)) { n.remove(); LT.nodes.delete(k); } });
    ltSync();
  }
  traces._lights = LT;

  /* ═════════ 정거장 탭: 세계 전선 띠 ═════════ */
  const lagOf = (a, b) => (soc() ? soc().lag.seconds(a, b) : 0);
  function secName(n) { return safe(() => L10(SZF.data.SECTORS[n - 1].name), '') || T('sn.sectorlbl', { n }); }
  function paintBand(host, o) {
    const s = soc();
    const M = worldModel(o.world, { mySec: o.mySec, lag: lagOf });
    const mine = M.myBloc || myBloc();
    host.append(h('div', { class: 'szf-sec' }, h('span', { text: T('sn.world') }),
      h('span', { class: 'szf-chip tr-days', html: icon('cal', 13) + '<b></b>' })));
    host.lastChild.querySelector('b').textContent = T('tr.w.days', { n: M.daysLeft });
    const wrap = h('div', { class: 'szf-tr-wd' });
    if (mine) {
      const me = h('div', { class: 'szf-tr-me', bc: blocHex(mine), html: SZF.emblem(mine, 22) + '<b></b><span class="szf-chip" aria-label=""></span>' });
      me.querySelector('b').textContent = blocName(mine);
      const pc = me.querySelector('.szf-chip'); pc.setAttribute('aria-label', T('tr.w.pts')); pc.title = T('tr.w.pts');
      pc.innerHTML = icon('star', 13) + '<b class="szf-num">' + M.myPts + '</b>';
      wrap.append(me);
    } else {
      const pk = h('div', { class: 'szf-tr-nb' }, h('p', { text: T('tr.w.pick') }), h('button', { class: 'szf-btn', html: icon('hub', 20) + '<span></span>' }));
      pk.querySelector('span').textContent = T('wt.sp');
      press(pk.querySelector('button'), () => { safe(() => SZF.witness && SZF.witness.open({ pilot: false, bloc: true }).then(() => { try { ui.tabs.rerender(); } catch (e) { /* 무시 */ } })); });
      wrap.append(pk);
    }
    const band = h('div', { class: 'szf-sn-band tr' });
    M.cells.forEach((c) => {
      const cell = h('button', { class: 'c' + (c.fresh ? '' : ' far') + (c.sec === M.mySec ? ' mine' : ''), bc: c.lead ? blocHex(c.lead) : '#5d6886', 'aria-label': T('sn.sectorlbl', { n: c.sec }) + ' ' + (c.lead ? blocName(c.lead) : '') },
        h('b', { class: 'szf-num', text: String(c.sec) }),
        c.lead ? h('i', { html: SZF.emblem(c.lead, 14) }) : h('i', { class: 'none', text: c.tie ? '=' : '·' }),
        c.fresh ? null : h('em', { text: T('sn.yday') }));
      press(cell, () => openSector(c, M));
      band.append(cell);
    });
    wrap.append(band);
    if (M.prev && M.prev.canClaim && s && s.me.uid) {
      const cb = h('button', { class: 'szf-btn gold szf-tr-claim', html: icon('gift', 20) + '<span></span>' });
      cb.querySelector('span').textContent = T('tr.w.claim');
      press(cb, async () => {
        cb.disabled = true;
        const r = await s.world.claim(M.prev.season);
        if (!r.ok) { cb.disabled = false; toast(errText(r.error)); if (r.error === 'claimed' || r.error === 'no_part') cb.remove(); return; }
        safe(() => ui.fly(cb, r.reward)); toast(T('tr.w.claimed', { n: r.pods | 0 }), 'gift'); cb.remove();
      });
      wrap.append(cb);
    }
    host.append(wrap);
  }
  function openSector(c, M) {
    const sh = ui.sheet({ cls: 'szf-tr-sc' });
    const b = sh.body;
    b.append(h('div', { class: 'hd' }, h('h3', { class: 'szf-ttl', text: T('sn.sectorlbl', { n: c.sec }) + ' · ' + secName(c.sec) }),
      h('span', { class: 'szf-chip fr' + (c.fresh ? '' : ' far'), html: icon('clock', 13) + '<b></b>' })));
    b.querySelector('.fr b').textContent = T(c.fresh ? 'tr.w.fresh' : 'tr.w.yday');
    const rows = h('div', { class: 'rows' });
    c.order.forEach((bl) => {
      const r = c.scores[bl];
      const pct = c.max > 0 ? Math.max(r.score > 0 ? 4 : 0, Math.round(r.score / c.max * 100)) : 0;
      const row = h('div', { class: 'r' + (c.lead === bl ? ' lead' : ''), bc: blocHex(bl) },
        h('span', { class: 'ic', html: SZF.emblem(bl, 20) }),
        h('span', { class: 'bn', text: blocName(bl) }),
        h('span', { class: 'bar' }, h('i', { style: { width: pct + '%' } })),
        h('span', { class: 'pp', html: icon('users', 12) + '<b class="szf-num"></b>' }),
        h('b', { class: 'sc szf-num', text: (Math.round(r.score * 10) / 10).toString() }));
      row.querySelector('.pp b').textContent = String(r.people);
      rows.append(row);
    });
    b.append(rows);
    const note = c.empty ? T('tr.w.none') : (c.tie ? T('tr.w.tie') : '');
    if (note) b.append(h('p', { class: 'szf-dim nt', text: note }));
    const span = soc() ? soc().lag.span(c.lagSec) : '';
    b.append(h('p', { class: 'lg', html: icon('beam', 16) + '<span></span>' }));
    b.querySelector('.lg span').textContent = T(c.fresh ? 'tr.w.lag' : 'tr.w.lagfar', { n: span });
    void M;
  }
  if (SZF.station) SZF.station.slots = Object.assign(SZF.station.slots || {}, { world: paintBand });

  /* ═════════ 연합: 로그인하면 서버가 기준 ═════════ */
  let lockWeek = 0;
  const waitReady = (ms) => Promise.race([Promise.resolve(soc().ready()).catch(() => false), new Promise((r) => setTimeout(() => r('timeout'), ms))]);
  traces.blocHook = {
    /** 서버를 거쳐야 하나: 서버가 켜져 있고 로그인했거나, 로그인 흔적이 있어 아직 서버 답을 모르는 때(첫 확인 전). 이때는 기기 안에서만 바꾸지 않는다 */
    active() { const s = soc(); return !!(s && ((s.on && s.me && s.me.uid) || (!s.on && authHint()))); },
    lock() { return lockWeek; },
    /** 소속 변경을 서버에 올린다. 서버 답을 기기에 덮고(adoptBloc), 기기 쪽 변경 횟수 장부도 같이 맞춘다.
     *  기기 안에서만 바꾸는 경우는 '손님이거나 서버가 꺼져 있을 때'뿐이다 — 연결 문제·한도 같은 일시적 실패에는 바꾸지 않고 이유를 보인다(서버와 기기가 영영 어긋나지 않게) */
    async change(b) {
      const s = soc();
      const rd = await waitReady(10000);
      if (rd === 'timeout' || (!s.on && s.offWhy === 'net')) { toast(errText('net'), 'info'); return { ok: false, error: 'net' }; }
      if (!s.on || !s.me.uid) return SZF.econ.setBloc(b);                       // 서버가 없거나(SQL 꺼짐) 손님: 기기 안에서만
      const r = await s.pledge(b);
      if (r.ok) {
        lockWeek = 0;
        safe(() => SZF.econ.setBloc(b));
        safe(() => SZF.econ.adoptBloc(r.bloc || b, r.next || '', r.eff || 0));
        return { ok: true, eff: r.next ? (r.eff | 0) : 0 };
      }
      if (r.locked) { lockWeek = r.unlock | 0; return { ok: false, error: 'locked', until: lockWeek }; }
      if (r.error === 'off' && !s.on && s.offWhy === 'sql') return SZF.econ.setBloc(b);   // 통신 도중 서버가 사라진 것으로 확인됨
      toast(errText(r.error), 'info');
      return { ok: false, error: r.error || 'net' };
    }
  };
  let sessionSynced = false;
  function sessionSync() {
    const s = soc(); if (sessionSynced || !s || !s.on || !s.me.uid) return;
    sessionSynced = true;
    s.sync().catch(() => {});
  }

  /* ═════════ 도전장 ═════════ */
  const CKEY = 'szf_tr_ch';
  const stored = () => (jget(CKEY, []) || []).filter((c) => CH.decode(c, { valid: validDest }));
  function addStored(code) { jset(CKEY, CH.keep(stored(), code, 5)); refreshChip(); }
  function dropStored(code) { jset(CKEY, stored().filter((c) => c !== code)); refreshChip(); }

  let cardOpen = false;
  function openChallengeCard(code) {
    const p = CH.decode(code, { valid: validDest });
    if (!p || cardOpen) { if (!p) toast(T('tr.ch.bad'), 'info'); return Promise.resolve(null); }
    cardOpen = true;
    const d = SZF.data.DEST[p.id];
    const acc = CH.accept(p, SZF);
    const sh = ui.sheet({ cls: 'szf-tr-card', onClose: () => { cardOpen = false; } });
    const b = sh.body;
    const sn = SZF.data.scene(d.scene);
    const art = h('div', { class: 'art' });
    art.style.backgroundImage = 'url(' + SZF.data.full(d.scene) + '),linear-gradient(180deg,' + sn.a + ',' + sn.b + ')';
    art.append(h('b', { class: 'szf-ttl nm', text: L10(d.name) }), h('span', { class: 'sc', text: T('sector', { n: d.sec }) + ' · ' + L10(SZF.data.SECTORS[d.sec - 1].name) }));
    b.append(h('div', { class: 'hd', html: icon('chal', 22) + '<b class="szf-ttl"></b>' }), art,
      h('div', { class: 'who' }, faceOf(p.pilot, p.bloc, 64), factsRow(p, h('span', { class: 'who2', text: T('tr.ch.them') }), false, p)));
    b.querySelector('.hd b').textContent = T('tr.ch.in');
    const acts = h('div', { class: 'acts' });
    if (acc.ok) {
      const go = h('button', { class: 'szf-btn pri big', html: icon('launch', 22) + '<span></span>' });
      go.querySelector('span').textContent = T('tr.ch.go');
      press(go, async () => {
        await settle(() => sh.close('go'));
        dropStored(code);
        safe(() => SZF.flow.playMission(p.id, { mercy: false, daily: false, challenge: { seed: p.seed, theirs: p } }));
      });
      acts.append(go);
    } else {
      b.append(h('p', { class: 'need', html: icon('lock', 18) + '<span></span>' }));
      b.querySelector('.need span').textContent = acc.why === 'sec' ? T('tr.ch.need', { n: acc.sec }) : T('tr.ch.clear');
      if (acc.why === 'prev' || acc.why === 'clear') {
        const op = h('button', { class: 'szf-btn pri', html: icon('map', 20) + '<span></span>' });
        op.querySelector('span').textContent = T('tr.ch.open');
        press(op, async () => { await settle(() => sh.close('open')); safe(() => SZF.flow.openDest(p.id)); });
        acts.append(op);
      }
      addStored(code);                                   // 못 받는 도전장은 기기에 남긴다(최대 5)
    }
    const later = h('button', { class: 'szf-btn', text: T('tr.ch.later') });
    press(later, () => sh.close());
    acts.append(later);
    b.append(acts);
    return sh.closed;
  }
  traces.openChallenge = openChallengeCard;

  let chipEl = null;
  function refreshChip() {
    const H = ui.hosts && ui.hosts.float; if (!H) return;
    const n = stored().length;
    if (!n) { if (chipEl) { chipEl.remove(); chipEl = null; } return; }
    if (!chipEl || !chipEl.isConnected) {
      chipEl = h('button', { class: 'szf-tr-chf', html: icon('chal', 20) + '<b class="szf-num"></b>' });
      press(chipEl, () => { const c = stored()[0]; if (c) openChallengeCard(c); });
      H.append(chipEl);
    }
    chipEl.querySelector('b').textContent = String(n);
    chipEl.setAttribute('aria-label', T('tr.ch.chip', { n }));
  }
  /* 어느 층도 안 떠 있고(제목·결과·시트·증인 등록 없음) 비행 중이 아니고, 첫 등록(소속)이 끝난 뒤에 카드를 보인다.
     제목을 닫는 순간 층 깊이가 잠깐 0 이 되므로 두 번 연달아 한가해야 연다(새 사람의 첫 화면에 카드가 겹쳐 쌓이지 않게) */
  function showWhenIdle(code) {
    let tries = 0; let calm2 = 0;
    const iv = setInterval(() => {
      if (++tries > 600) { clearInterval(iv); return; }
      const fl = ui.hosts && ui.hosts.flight;
      const registering = !!D_.querySelector('.szf-wt, .szf-wt-screen') || safe(() => !SZF.econ.bloc() && SZF.econ.stars('m01') <= 0, false);
      const idle = ui.route.depth() === 0 && !(fl && !fl.hidden) && ui.tabs.current() === 'map' && !D_.hidden && !registering;
      calm2 = idle ? calm2 + 1 : 0;
      if (calm2 >= 2) { clearInterval(iv); openChallengeCard(code); }
    }, 600);
  }
  /* 사람 카드에 도전장 단추 — 마지막으로 이긴 판의 부호를 서명된 방송으로 그 사람에게만 */
  function personExtra(ctx) {
    const code = jget('szf_tr_last', null);
    const p = ctx && ctx.peer;
    if (!code || !CH.decode(code, { valid: validDest }) || !p || !p.verified || !p.uid) return null;
    const ctl = SZF.station && SZF.station.ctl;
    if (!ctl || !ctl.signed) return null;
    const b = h('button', { class: 'szf-btn', html: icon('chal', 20) + '<span></span>' });
    b.querySelector('span').textContent = T('tr.ch.btn');
    press(b, async () => {
      const ok = await ctl.post('ch', { ch: code, to: p.uid });
      if (ok) { toast(T('tr.ch.sent'), 'chal'); ctx.close(); } else toast(T('sn.off'));
    });
    return b;
  }
  /* 방에서 온 도전장: 받는 사람에게만 보이는 작은 카드 → 보기. 한 장만 뜨고(71 의 notice·claim: 같은 사람 30초에 한 번, 이번 접속 무시 목록 존중) 악수 카드를 덮지 않는다 */
  function onChReceived(e) {
    const p = CH.decode(e && e.ch, { valid: validDest });
    if (!p || !SZF.station || !SZF.station.notice) return;
    SZF.station.notice({ kind: 'ch', face: faceOf(p.pilot, p.bloc, 44), text: T('tr.ch.pend'), ms: 20000,
      btns: [{ text: T('tr.ch.see'), pri: true, fn: () => { addStored(e.ch); openChallengeCard(e.ch); } }] });
  }

  /* ═════════ 시동 · 사건 ═════════ */
  traces.boot = function () {
    const code = CH.parse(root.location.search);
    if (/[?&]ch=/.test(root.location.search)) {
      safe(() => { const u = new URL(root.location.href); u.searchParams.delete('ch'); root.history.replaceState(root.history.state, '', u.pathname + (u.search || '') + u.hash); });
    }
    if (code) {
      if (CH.decode(code, { valid: validDest })) { addStored(code); showWhenIdle(code); }
      else setTimeout(() => toast(T('tr.ch.bad'), 'info'), 1500);
    }
    refreshChip();
  };
  /* 감사는 더 이상 정거장을 열 때 자동으로 받지 않는다 — 71-station 의 '감사 n' 칩을 눌러야 한 번 받는다(서버 szf_mail_box 가 쌓인 수·오늘 받을 수 있는 수를 준다) */
  traces.onStation = function () {
    const s = soc(); if (!s) return;
    Promise.resolve(s.ready()).then(() => {
      if (!s.on || !s.me.uid) return;
      sessionSync(); warmLinks();
    }).catch(() => {});
  };
  if (SZF.station) { SZF.station.extras.push(personExtra); SZF.station.onCh = onChReceived; }
  if (SZF.on) {
    SZF.on('social:on', (a) => { if (a && !a.uid) { LK.list = []; LK.uid = null; safe(() => root.localStorage.removeItem('szf_tr_lk')); } sessionSync(); ltRefresh(); });   // 로그아웃하면 링크한 사람 목록(닉네임)을 기기에 남기지 않는다
    SZF.on('social:mail', () => { ltRefresh(true); });
    SZF.on('social:bloc', () => { toast(T('wt.changed'), 'hub'); safe(() => ui.tabs.rerender()); });
    SZF.on('tab', (id) => { refreshChip(); if (id === 'map') { ltRefresh(); } ltSync(); });
  }
  D_.addEventListener('visibilitychange', () => ltSync());
})();
