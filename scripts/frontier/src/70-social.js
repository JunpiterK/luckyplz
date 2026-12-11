/* 스페이스-Z: 은하 개척 — 빛길(사람끼리의 교류) 클라이언트 코어 → SZF.social
 * 화면 없음. 서버 계약 = docs/spacez_frontier/SOCIAL.md §2 (supabase/migrations/2026-12-10-frontier-social.sql).
 * 원칙
 *  - 서버가 없거나(SQL 미적용) 끊겨도 아무것도 던지지 않는다. 꺼져 있으면 빈 값·{ok:false,error:'off'}.
 *  - 첫 페인트를 막지 않는다: Supabase 는 첫 사용 때 늦게 싣는다. 로그인 흔적이 없는 손님의 '쓰기'는 아무것도 싣지 않는다.
 *  - 모든 호출은 transport 한 곳을 지난다(시험은 가짜). 시간은 clock 한 곳(SZF.now).
 *  - 보상은 서버가 준 값 그대로 SZF.econ.grant 로만 넣는다(10-core.js). 저장을 직접 건드리지 않는다.
 *  - 읽음 표시·접속 시각·온라인 여부는 다루지 않는다(서버도 안 준다).
 *  - 시계는 한 벌: 하루·주·시즌은 통제 시간(한국 시간 고정)으로 센다 — 상수는 서버 SQL 과 같다(시험이 두 파일을 견준다).
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  const LANGS = ['ko', 'en', 'ja', 'zh', 'es', 'pt'];
  const BLOCS = ['commons', 'league', 'assembly', 'choir'];
  const KINDS_CLEAR = ['clear', 'daily', 'war'];
  const N = { tpl: 12, word: 40, phrase: 24, emote: 8 };
  const DEST_RE = /^m(0[1-9]|[1-3][0-9]|4[0-7])$/;
  const PK_RE = /^[A-Za-z0-9_-]{86}[AEIMQUYcgkosw048]=?$/;     // 서버 szf_key_set 과 같은 표준 모양(브라우저 exportKey('raw') 를 base64url 로 바꾼 것은 항상 이 모양). 손으로 자르거나 붙이지 않는다
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const MIN = 60000;

  /* 통제 시간 — szf-clock: offset=32400 base=20458 week=7 season_weeks=4 (supabase/migrations/2026-12-10-frontier-social.sql 과 같은 상수)
   * 하루 = floor((epoch초 + 32400) / 86400), 주 = floor((하루 − 20458) / 7)(월요일 시작), 시즌 = floor(주 / 4)(28일) */
  const CTL = { off: 32400, base: 20458, week: 7, season: 4 };
  const ctl = {
    day: (ms) => Math.floor((Math.floor(Number(ms) / 1000) + CTL.off) / 86400),
    week: (day) => Math.floor((Number(day) - CTL.base) / CTL.week),
    season: (week) => Math.floor(Number(week) / CTL.season),
    dow: (day) => ((((Number(day) - CTL.base) % CTL.week) + CTL.week) % CTL.week),   // 0 = 월요일 … 5 = 토 · 6 = 일
    seasonStartDay: (season) => CTL.base + Number(season) * CTL.season * CTL.week,
    /** 그 날(통제 시간 00:00)이 시작되는 순간(ms) */
    dayStartMs: (day) => (Number(day) * 86400 - CTL.off) * 1000
  };

  /* 빛의 지연(초). 섹터 차이 0 1 2 3 4 5+ — 서버 szf_lag_seconds 와 같은 표(시험이 SQL 파일을 읽어 비교한다) */
  const LAG = [10, 120, 600, 1800, 7200, 21600];
  function lagSeconds(a, b) {
    const f = (v) => { v = Math.floor(Number(v)); return isFinite(v) ? Math.max(1, Math.min(8, v)) : 1; };
    return LAG[Math.min(5, Math.abs(f(a) - f(b)))];
  }

  /* ───────── 문구 표 (ko en ja zh es pt) ─────────
   * 표지 = 틀 12 × 낱말 40. 모든 틀은 '낱말 하나(관사 없는 명사구)'만 받도록 짰다 —
   * 에스파냐어·포르투갈어·영어는 쌍점 뒤에 놓아 관사·성·수 일치가 필요 없고, 한국어 조사는 {은/는} 같은 표식을 받침으로 가려 고른다.
   * 세계관: 구슬 = 중계 위성, 증인 = 조종사, 캡슐 회수(죽음 없음), 연방이 아니라 연합. */
  const WORDS = {
    ko: ['연료', '왼쪽', '오른쪽', '중계기', '한 번 더', '인내', '속도', '방패', '구슬', '캡슐', '표류', '침착', '용기', '빛', '어둠', '가장자리', '한가운데', '브레이크', '가속', '타이밍', '리듬', '빈틈', '벽', '별', '조종사', '증인', '친구', '구조', '길', '귀환', '휴식', '집중', '행운', '기다림', '빠른 손', '고도', '저공비행', '선두', '믿음', '따뜻한 식사'],
    en: ['fuel', 'left', 'right', 'relays', 'one more try', 'patience', 'speed', 'shields', 'beads', 'capsules', 'drifting', 'calm', 'courage', 'light', 'darkness', 'edges', 'center', 'braking', 'boosting', 'timing', 'rhythm', 'gaps', 'walls', 'stars', 'pilots', 'witnesses', 'friends', 'rescue', 'paths', 'homecoming', 'rest', 'focus', 'luck', 'waiting', 'quick hands', 'altitude', 'low flying', 'the lead', 'trust', 'a warm meal'],
    ja: ['燃料', '左', '右', '中継機', 'もう一度', '忍耐', '速度', 'シールド', 'ビーズ', 'カプセル', '漂流', '冷静さ', '勇気', '光', '暗闇', '端', '真ん中', 'ブレーキ', '加速', 'タイミング', 'リズム', '隙間', '壁', '星', '操縦士', '立会人', '仲間', '救助', '道', '帰還', '休憩', '集中', '幸運', '待つこと', '素早い手', '高度', '低空飛行', '先頭', '信頼', '温かい食事'],
    zh: ['燃料', '左边', '右边', '中继器', '再来一次', '耐心', '速度', '护盾', '光珠', '胶囊', '漂流', '冷静', '勇气', '光', '黑暗', '边缘', '正中间', '刹车', '加速', '时机', '节奏', '空隙', '墙壁', '星星', '飞行员', '见证人', '朋友', '救援', '道路', '返航', '休息', '专注', '好运', '等待', '快手', '高度', '低空飞行', '领先', '信任', '热饭'],
    es: ['combustible', 'izquierda', 'derecha', 'relés', 'otro intento', 'paciencia', 'velocidad', 'escudos', 'cuentas', 'cápsulas', 'deriva', 'calma', 'valentía', 'luz', 'oscuridad', 'bordes', 'centro', 'frenado', 'aceleración', 'sincronía', 'ritmo', 'huecos', 'muros', 'estrellas', 'pilotos', 'testigos', 'amigos', 'rescate', 'rutas', 'regreso', 'descanso', 'concentración', 'suerte', 'espera', 'manos rápidas', 'altitud', 'vuelo bajo', 'delantera', 'confianza', 'comida caliente'],
    pt: ['combustível', 'esquerda', 'direita', 'relés', 'outra tentativa', 'paciência', 'velocidade', 'escudos', 'contas', 'cápsulas', 'deriva', 'calma', 'coragem', 'luz', 'escuridão', 'bordas', 'centro', 'frenagem', 'aceleração', 'sincronia', 'ritmo', 'brechas', 'paredes', 'estrelas', 'pilotos', 'testemunhas', 'amigos', 'resgate', 'rotas', 'regresso', 'descanso', 'concentração', 'sorte', 'espera', 'mãos rápidas', 'altitude', 'voo baixo', 'liderança', 'confiança', 'refeição quente']
  };
  const TPLS = {
    ko: ['여기서는 {w}{을/를} 조심해요', '{w}{이/가} 답이에요', '{w}{을/를} 믿어요', '{w}에 감사해요', '{w}{을/를} 찾아보세요', '{w}{을/를} 잊지 마세요', '꿀팁: {w}', '{w}{으로/로} 가요', '{w}{이/가} 힘이 돼요', '{w}{과/와} 함께라면 괜찮아요', '여기엔 {w}{이/가} 어울려요', '{w}{은/는} 꼭 챙겨요'],
    en: ['Careful here: {w}', 'The answer: {w}', 'Trust: {w}', 'Thanks for: {w}', 'Look for: {w}', 'Don’t forget: {w}', 'Pro tip: {w}', 'Head for: {w}', 'What helped: {w}', 'Better with: {w}', 'Fits this place: {w}', 'Bring along: {w}'],
    ja: ['ここでは{w}に注意', '答えは{w}', '{w}を信じて', '{w}に感謝', '{w}を探してみて', '{w}を忘れずに', 'コツは{w}', '{w}を目指そう', '{w}が助けになった', '{w}と一緒なら大丈夫', 'ここには{w}が似合う', '{w}は持っていこう'],
    zh: ['这里要小心{w}', '答案是{w}', '相信{w}', '感谢{w}', '去找找{w}', '别忘了{w}', '小窍门：{w}', '朝着{w}前进', '{w}帮了大忙', '有{w}就不怕', '这里适合{w}', '记得带上{w}'],
    es: ['Ojo aquí: {w}', 'La respuesta: {w}', 'Confía en esto: {w}', 'Gracias por: {w}', 'Busca: {w}', 'No olvides: {w}', 'Consejo: {w}', 'Rumbo a: {w}', 'Lo que ayudó: {w}', 'Mejor con: {w}', 'Va con este lugar: {w}', 'Lleva contigo: {w}'],
    pt: ['Atenção aqui: {w}', 'A resposta: {w}', 'Confie em: {w}', 'Gratidão por: {w}', 'Procure: {w}', 'Não esqueça: {w}', 'Dica: {w}', 'Rumo a: {w}', 'O que ajudou: {w}', 'Melhor com: {w}', 'Combina com este lugar: {w}', 'Leve consigo: {w}']
  };
  /* 우편 문구 24 (응답용 짧은 한 줄) */
  const PHRASES = {
    ko: ['중계기 고마워요', '안전 비행하세요', '잘했어요', '계속 가요', '빛 너머로 응원해요', '정거장에서 만나요', '멋진 비행이었어요', '다시 만나서 반가워요', '행운을 빌어요', '제 섹터에서 인사해요', '여기서 보는 경치가 멋져요', '무사해서 다행이에요', '좀 쉬어 가요', '믿고 있어요', '덕분에 힘이 나요', '빛을 나눠 줘서 고마워요', '당신을 위해 반짝여요', '캡슐은 안전해요', '응원하고 있어요', '거의 다 왔어요', '신호가 잘 닿길 바라요', '언젠가 같이 날아요', '링크돼서 기뻐요', '무사히 돌아와요'],
    en: ['Thanks for the relay', 'Safe flying', 'Well done', 'Keep going', 'Cheering across the light', 'See you at the station', 'That was a lovely flight', 'Good to see you again', 'Good luck out there', 'Greetings from my sector', 'The view from here is wonderful', 'Glad you made it', 'Take a little rest', 'I believe in you', 'You give me strength', 'Thanks for sharing your light', 'Shining for you', 'The capsule is safe', 'Rooting for you', 'Almost there', 'Hope your signal is clear', 'Let’s fly together someday', 'Happy to be linked', 'Come home safe'],
    ja: ['中継機ありがとう', '安全な飛行を', 'よくやったね', 'その調子', '光の向こうから応援してる', '宿場で会おう', '素敵な飛行だった', 'また会えて嬉しい', '幸運を祈ってる', '私のセクターからこんにちは', 'ここからの景色が素敵だよ', '無事でよかった', '少し休んでね', '信じてるよ', 'あなたのおかげで頑張れる', '光を分けてくれてありがとう', 'あなたのために輝くよ', 'カプセルは無事だよ', '応援してるよ', 'もう少しだよ', '信号が届きますように', 'いつか一緒に飛ぼう', 'リンクできて嬉しい', '無事に帰ってきてね'],
    zh: ['谢谢你的中继器', '一路平安', '做得好', '继续前进', '隔着光向你加油', '我们在驿站见', '这次飞行很漂亮', '很高兴再见到你', '祝你好运', '来自我所在星区的问候', '这里的风景很美', '你平安太好了', '歇一会儿吧', '我相信你', '你给了我力量', '谢谢你分享光', '为你闪耀', '胶囊很安全', '为你加油', '快到了', '愿你的信号清晰', '改天一起飞吧', '很高兴与你相连', '平安归来'],
    es: ['Gracias por el relé', 'Buen vuelo', 'Bien hecho', 'Sigue adelante', 'Te animo a través de la luz', 'Nos vemos en la estación', 'Fue un vuelo precioso', 'Qué bueno verte otra vez', 'Mucha suerte por ahí', 'Saludos desde mi sector', 'La vista desde aquí es maravillosa', 'Me alegra que llegaras', 'Descansa un poco', 'Creo en ti', 'Me das fuerzas', 'Gracias por compartir tu luz', 'Brillo para ti', 'La cápsula está a salvo', 'Estoy contigo', 'Ya casi llegas', 'Ojalá tu señal llegue clara', 'Volemos juntos algún día', 'Me alegra estar enlazado', 'Vuelve sano y salvo'],
    pt: ['Obrigado pelo relé', 'Bom voo', 'Muito bem', 'Siga em frente', 'Torcendo por você através da luz', 'Nos vemos na estação', 'Foi um voo lindo', 'Que bom te ver de novo', 'Boa sorte por aí', 'Saudações do meu setor', 'A vista daqui é linda', 'Que bom que você chegou', 'Descanse um pouco', 'Eu acredito em você', 'Você me dá força', 'Obrigado por dividir sua luz', 'Brilhando por você', 'A cápsula está segura', 'Estou na torcida', 'Quase lá', 'Espero que seu sinal chegue claro', 'Vamos voar juntos um dia', 'Feliz por estarmos ligados', 'Volte em segurança']
  };
  const EMOTES = {
    ko: ['손 흔들기', '경례', '엄지', '박수', '놀람', '미안', '고마워', '가자'],
    en: ['Wave', 'Salute', 'Thumbs up', 'Clap', 'Wow', 'Sorry', 'Thanks', 'Let’s go'],
    ja: ['手を振る', '敬礼', 'グッド', '拍手', '驚き', 'ごめん', 'ありがとう', '行こう'],
    zh: ['挥手', '敬礼', '点赞', '鼓掌', '惊讶', '抱歉', '谢谢', '出发'],
    es: ['Saludo', 'Saludo militar', 'Pulgar', 'Aplauso', 'Sorpresa', 'Perdón', 'Gracias', 'Vamos'],
    pt: ['Aceno', 'Continência', 'Joinha', 'Palmas', 'Surpresa', 'Desculpa', 'Obrigado', 'Vamos']
  };

  /* 오류 문구 — 서버 코드(szf:<코드>) + 클라이언트가 만드는 hs_bad · net · off · unknown. 순서 ko en ja zh es pt */
  const ERR_ROWS = {
    login: ['로그인하면 쓸 수 있어요', 'Sign in to use this', 'ログインすると使えます', '登录后即可使用', 'Inicia sesión para usarlo', 'Entre para usar'],
    forbidden: ['지금은 이 기능을 쓸 수 없어요', 'This is unavailable right now', '今はこの機能を使えません', '目前无法使用此功能', 'Ahora no está disponible', 'Indisponível no momento'],
    rate: ['잠시 뒤에 다시 해 주세요', 'Please try again in a moment', 'しばらくしてからもう一度お試しください', '请稍后再试', 'Inténtalo de nuevo en un momento', 'Tente de novo daqui a pouco'],
    bad_arg: ['값이 올바르지 않아요', 'That value is not valid', '値が正しくありません', '数值无效', 'Ese valor no es válido', 'Esse valor não é válido'],
    no_profile: ['먼저 닉네임을 정해 주세요', 'Set a nickname first', '先にニックネームを決めてください', '请先设置昵称', 'Primero elige un apodo', 'Escolha um apelido primeiro'],
    suspended: ['지금은 악수를 할 수 없어요', 'Handshakes are unavailable right now', '今は握手できません', '目前无法握手', 'Ahora no puedes dar la mano', 'Apertos de mão indisponíveis agora'],
    link_full: ['링크가 가득 찼어요', 'Your chain is full', 'リンクがいっぱいです', '链接已满', 'Tu cadena está llena', 'Sua corrente está cheia'],
    hs_self: ['내 코드는 내가 받을 수 없어요', 'You can’t accept your own code', '自分のコードは使えません', '不能使用自己的代码', 'No puedes usar tu propio código', 'Você não pode usar o próprio código'],
    blocked: ['차단한 상대예요', 'You blocked this pilot', 'ブロックしている相手です', '你已屏蔽对方', 'Has bloqueado a este piloto', 'Você bloqueou este piloto'],
    not_linked: ['링크한 사이가 아니에요', 'You aren’t linked yet', 'まだリンクしていません', '你们还没有建立链接', 'Aún no estáis enlazados', 'Vocês ainda não estão ligados'],
    pod_limit: ['오늘 보낼 수 있는 포드를 다 썼어요', 'You’ve sent all of today’s pods', '今日送れるポッドを使い切りました', '今天可发送的补给舱已用完', 'Ya enviaste los suministros de hoy', 'Você já enviou os suprimentos de hoje'],
    mail_full: ['이 사람에게는 오늘 더 보낼 수 없어요', 'You’ve sent enough to this pilot for today', '今日はこの人にこれ以上送れません', '今天不能再给对方发送了', 'Hoy no puedes enviarle más', 'Hoje você não pode enviar mais a esta pessoa'],
    no_mail: ['이 우편은 이제 열 수 없어요', 'This mail can no longer be opened', 'この便はもう開けません', '这封信已无法打开', 'Este correo ya no se puede abrir', 'Esta carta não pode mais ser aberta'],
    opened: ['이미 연 우편이에요', 'Already opened', 'すでに開いた便です', '这封信已打开', 'Ya está abierto', 'Já foi aberta'],
    pod_open_limit: ['오늘 열 수 있는 포드를 다 열었어요', 'You’ve opened all of today’s pods', '今日開けるポッドを開け切りました', '今天可打开的补给舱已用完', 'Ya abriste los suministros de hoy', 'Você já abriu os suprimentos de hoje'],
    not_cleared: ['이곳을 먼저 개척해야 해요', 'Clear this place first', 'まずここを攻略しましょう', '请先完成这里的任务', 'Primero completa este lugar', 'Conclua este lugar primeiro'],
    no_beacon: ['그 표지는 이제 없어요', 'That beacon is gone', 'その標識はもうありません', '该标识已不存在', 'Esa baliza ya no está', 'Esse marcador não existe mais'],
    self: ['내 표지에는 응답할 수 없어요', 'You can’t answer your own beacon', '自分の標識には応答できません', '不能回应自己的标识', 'No puedes responder a tu propia baliza', 'Você não pode responder ao próprio marcador'],
    acked: ['이미 응답했어요', 'Already answered', 'すでに応答しました', '已回应过了', 'Ya respondiste', 'Já respondido'],
    bloc_locked: ['연합은 시즌에 한 번만 바꿀 수 있어요', 'You can switch blocs once per season', '連合の変更はシーズンに1回までです', '每个赛季只能更换一次联盟', 'Solo puedes cambiar de bloque una vez por temporada', 'Você só pode trocar de bloco uma vez por temporada'],
    not_closed: ['아직 끝나지 않은 시즌이에요', 'That season hasn’t ended yet', 'まだ終わっていないシーズンです', '该赛季尚未结束', 'Esa temporada aún no ha terminado', 'Essa temporada ainda não acabou'],
    claimed: ['이미 받았어요', 'Already claimed', 'すでに受け取りました', '已经领取过了', 'Ya lo recogiste', 'Já foi recebido'],
    no_part: ['이 시즌에는 참가 기록이 없어요', 'No participation this season', 'このシーズンの参加記録がありません', '本赛季没有参与记录', 'Sin participación en esa temporada', 'Sem participação nessa temporada'],
    key_bad: ['기기 키가 올바르지 않아요', 'The device key is not valid', '端末キーが正しくありません', '设备密钥无效', 'La clave del dispositivo no es válida', 'A chave do dispositivo não é válida'],
    key_limit: ['오늘은 키를 더 바꿀 수 없어요', 'No more key changes today', '今日はこれ以上キーを変更できません', '今天不能再更换密钥了', 'Hoy no puedes cambiar más la clave', 'Hoje você não pode trocar mais a chave'],
    key_taken: ['다른 계정이 쓰는 기기 키예요', 'Another account uses this device key', '別のアカウントがこの端末キーを使っています', '该设备密钥已被其他账号使用', 'Otra cuenta usa la clave de este dispositivo', 'Outra conta usa a chave deste dispositivo'],
    hs_bad: ['코드가 맞지 않거나 만료됐어요', 'That code isn’t valid or has expired', 'コードが違うか期限切れです', '代码无效或已过期', 'El código no es válido o caducó', 'O código é inválido ou expirou'],
    net: ['연결이 불안정해요. 잠시 뒤에 다시 해 주세요', 'Connection problem. Try again shortly', '接続が不安定です。しばらくしてからもう一度', '连接不稳定，请稍后再试', 'Problema de conexión. Inténtalo en breve', 'Problema de conexão. Tente em instantes'],
    off: ['지금은 쓸 수 없어요', 'Not available right now', '今は使えません', '目前无法使用', 'No disponible ahora', 'Indisponível agora'],
    unknown: ['알 수 없는 문제가 생겼어요', 'Something went wrong', '問題が発生しました', '出了点问题', 'Algo salió mal', 'Algo deu errado']
  };
  const ERR = {};
  LANGS.forEach((lg, i) => { ERR[lg] = {}; Object.keys(ERR_ROWS).forEach((c) => { ERR[lg][c] = ERR_ROWS[c][i]; }); });

  /* 시간 문구 */
  const UNIT = {
    ko: ['초', '분', '시간', ''], en: ['s', 'min', 'h', ' '], ja: ['秒', '分', '時間', ''], zh: ['秒', '分钟', '小时', ''], es: ['s', 'min', 'h', ' '], pt: ['s', 'min', 'h', ' ']
  };
  const ETA = {
    ko: ['{n} 뒤 도착', '도착했어요'], en: ['arrives in {n}', 'arrived'], ja: ['{n}後に到着', '到着しました'],
    zh: ['{n}后到达', '已到达'], es: ['llega en {n}', 'llegó'], pt: ['chega em {n}', 'chegou']
  };
  const GUEST = { ko: '개척자', en: 'Pioneer', ja: '開拓者', zh: '开拓者', es: 'Pionero', pt: 'Pioneiro' };

  const normLang = (l) => { l = String(l || '').toLowerCase().split(/[-_]/)[0]; return LANGS.indexOf(l) >= 0 ? l : 'en'; };

  /* 한국어 조사 — 낱말 끝 글자의 받침으로 가른다. 한글이 아닌 끝 글자(미리보기의 …)는 '을(를)' 로 둘 다 보인다 */
  const PARTICLES = /(.)\{(은\/는|이\/가|을\/를|과\/와|으로\/로)\}/g;
  function josa(s) {
    return s.replace(PARTICLES, (m, ch, pair) => {
      const parts = pair.split('/');
      const code = ch.charCodeAt(0);
      if (code < 0xac00 || code > 0xd7a3) return ch + parts[0] + '(' + parts[1] + ')';
      const jong = (code - 0xac00) % 28;
      if (pair === '으로/로') return ch + ((jong === 0 || jong === 8) ? '로' : '으로');
      return ch + (jong !== 0 ? parts[0] : parts[1]);
    });
  }
  function compose(tpl, word, lang) {
    tpl = Math.floor(Number(tpl)); word = Math.floor(Number(word));
    if (!(tpl >= 0 && tpl < N.tpl && word >= 0 && word < N.word)) return '';
    const lg = normLang(lang || (SZF.lang));
    const s = TPLS[lg][tpl].replace('{w}', WORDS[lg][word]);
    return lg === 'ko' ? josa(s) : s;
  }
  function preview(tpl, lang) {
    tpl = Math.floor(Number(tpl));
    if (!(tpl >= 0 && tpl < N.tpl)) return '';
    const lg = normLang(lang || SZF.lang);
    const s = TPLS[lg][tpl].replace('{w}', '…');
    return lg === 'ko' ? josa(s) : s;
  }
  const pick = (T, i, lang) => { i = Math.floor(Number(i)); return (i >= 0 && i < T.en.length) ? T[normLang(lang || SZF.lang)][i] : ''; };

  function spanText(sec, lang) {
    const lg = normLang(lang || SZF.lang); const u = UNIT[lg];
    sec = Math.max(0, Math.ceil(Number(sec) || 0));
    if (sec < 60) return Math.max(1, sec) + u[3] + u[0];
    if (sec < 3600) return Math.ceil(sec / 60) + u[3] + u[1];
    return Math.ceil(sec / 3600) + u[3] + u[2];
  }
  function lagText(sec, lang) {
    const lg = normLang(lang || SZF.lang);
    return ETA[lg][0].replace('{n}', spanText(sec, lg));
  }
  function guestName(key, lang) {
    let h = 0x811c9dc5; const s = String(key);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i) & 255; h = Math.imul(h, 0x01000193) >>> 0; }
    return GUEST[normLang(lang || SZF.lang)] + '-' + String((h >>> 0) % 10000).padStart(4, '0');
  }
  const errKey = (code) => 'sx.err.' + (ERR.en[code] ? code : 'unknown');
  const errText = (code, lang) => ERR[normLang(lang || SZF.lang)][ERR.en[code] ? code : 'unknown'];

  if (SZF.i18n && SZF.i18n.add) {
    const t = {};
    LANGS.forEach((lg) => { t[lg] = {}; Object.keys(ERR[lg]).forEach((c) => { t[lg]['sx.err.' + c] = ERR[lg][c]; }); });
    SZF.i18n.add(t);
  }

  /* ───────── 기본 환경 (브라우저) ───────── */
  function memStore(kind) {
    const m = new Map();
    return {
      get(k) {
        try { const w = root[kind]; if (w) { const v = w.getItem(k); if (v !== null && v !== undefined) return v; } } catch (e) { /* 메모리로 */ }
        return m.has(k) ? m.get(k) : null;
      },
      set(k, v) { try { const w = root[kind]; if (!w) throw new Error('x'); w.setItem(k, v); m.delete(k); } catch (e) { m.set(k, v); } },
      remove(k) { m.delete(k); try { const w = root[kind]; if (w) w.removeItem(k); } catch (e) { /* 무시 */ } }
    };
  }
  const NET_MS = 15000;                               // 응답이 없는 통신은 15초에 '연결 문제'(net)로 끊는다(반쯤 열린 모바일 회선·포털)
  function withTimeout(p, ms, what) {
    let to = 0;
    const t = new Promise((res, rej) => { to = setTimeout(() => rej(new Error('timeout ' + what)), ms); });
    return Promise.race([p, t]).finally(() => clearTimeout(to));
  }
  function loadScript(src) {
    return withTimeout(new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error('load ' + src));
      document.head.appendChild(s);
    }), NET_MS, src);
  }
  function defaultTransport() {
    let cp = null;
    const client = () => cp || (cp = (async () => {
      if (!root.supabase) await loadScript('/vendor/supabase.min.js');
      if (typeof root.getSupabase !== 'function') await loadScript('/js/supabase-config.js');
      const c = root.getSupabase();
      try { c.auth.onAuthStateChange(() => { if (SZF.social && SZF.social._authChanged) SZF.social._authChanged(); }); } catch (e) { /* 무시 */ }
      return c;
    })().catch((e) => { cp = null; throw e; }));
    const rpc = async (name, args) => {
      const c = await client();
      const r = await withTimeout(Promise.resolve(c.rpc(name, args)), NET_MS, name);
      if (r.error) { const e = new Error(r.error.message || 'rpc'); e.code = r.error.code; e.status = r.status; throw e; }
      return r.data;
    };
    rpc.sessionUid = async () => {
      const c = await client();
      const r = await withTimeout(Promise.resolve(c.auth.getSession()), NET_MS, 'session');
      return (r && r.data && r.data.session && r.data.session.user && r.data.session.user.id) || null;
    };
    return rpc;
  }
  function authHint() {
    // Supabase 는 세션을 localStorage 'sb-<ref>-auth-token' 에 둔다. 이 흔적이 있을 때만 손님이 아닐 수 있다
    try {
      const l = root.localStorage;
      if (!l) return false;
      for (let i = 0; i < l.length; i++) { const k = l.key(i); if (k && /^sb-.*-auth-token$/.test(k)) return true; }
    } catch (e) { /* 무시 */ }
    return false;
  }
  function defaultSnapshot() {
    const s = SZF.save.get();
    const P = (SZF.cast && SZF.cast.PILOTS) || [];
    const pid = (SZF.cast && SZF.cast.pilot && SZF.cast.pilot()) || '';
    return {
      pilot: Math.max(0, P.indexOf(pid)), sec: s.sec.open,
      stars: SZF.econ.totalStars(),
      relays: s.col.filter((c) => c.b === 'relay').map((c) => c.id)
    };
  }
  /* 기기에 저장된 연합(없으면 null): SZF.econ.bloc() → 저장 맨 위 칸 bloc.id → 옛 set.bloc */
  function localBloc() {
    const ok = (b) => (BLOCS.indexOf(b) >= 0 ? b : null);
    try { if (SZF.econ && typeof SZF.econ.bloc === 'function') return ok(SZF.econ.bloc()); } catch (e) { /* 다음으로 */ }
    try { const s = SZF.save.get(); if (s && s.bloc && typeof s.bloc === 'object') return ok(s.bloc.id); if (s && s.set) return ok(s.set.bloc); } catch (e) { /* 없음 */ }
    return null;
  }
  function defaultDeps() {
    const hasDoc = typeof document !== 'undefined';
    return {
      transport: null, // 첫 호출 때 만든다(싣기 전에는 아무 것도 하지 않는다)
      clock: () => (SZF.now ? SZF.now() : Date.now()),
      store: memStore('localStorage'),
      session: memStore('sessionStorage'),
      timer: { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
      visible: {
        get: () => !hasDoc || document.visibilityState !== 'hidden',
        on: (cb) => { if (hasDoc) document.addEventListener('visibilitychange', cb); }
      },
      hint: authHint,
      snapshot: defaultSnapshot,
      localBloc: localBloc,
      grant: (r) => SZF.econ.grant(r),
      adoptBloc: (b, n, e2) => { try { if (SZF.econ && typeof SZF.econ.adoptBloc === 'function') SZF.econ.adoptBloc(b, n, e2); } catch (e) { /* 무시 */ } },
      lang: () => SZF.lang,
      emit: (ev, a) => { if (SZF.emit) SZF.emit(ev, a); }
    };
  }

  /* ───────── 본체 ───────── */
  function create(over) {
    const D = Object.assign(defaultDeps(), over || {});
    if (!D.transport) { let tr = null; D.transport = (n, a) => (tr || (tr = defaultTransport()))(n, a); D.transport.sessionUid = () => (tr || (tr = defaultTransport())).sessionUid(); }
    const now = () => D.clock();
    const emit = (ev, a) => { try { D.emit(ev, a); } catch (e) { /* 무시 */ } };
    const jget = (st, k) => { try { const v = st.get(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
    const jset = (st, k, v) => { try { st.set(k, JSON.stringify(v)); } catch (e) { /* 무시 */ } };

    const KEY = { neg: 'szf_soc_off', sync: 'szf_soc_sync', seen: 'szf_soc_seen', queue: 'szf_soc_q' };
    const bornAt = now();

    let on = false; let offWhy = null; let probed = false; let probeP = null; let lastForce = 0; let probedAt = 0;
    const me = { uid: null, bloc: null, next: null, eff: null, bloc_changed_season: null, pts_today: 0, day: null, week: null, season: null, susp: false, nowMs: null, skew: 0 };

    const fail = (code, extra) => Object.assign({ ok: false, error: code, msg: errKey(code) }, extra || {});
    const sqlMissing = (e) => {
      const m = String((e && e.message) || ''); const c = String((e && e.code) || '');
      return c === 'PGRST202' || c === '42883' || (e && e.status === 404) || /could not find the function|schema cache|does not exist/i.test(m);
    };
    function codeOf(e) {
      const m = /szf:([a-z_]+)/.exec(String((e && e.message) || ''));
      if (m) return m[1];
      if (e && String(e.code) === '42501') return 'login';
      if (sqlMissing(e)) return 'off';
      return 'net';
    }

    /* ----- 접속 확인(세션당 한 번) ----- */
    function setNeg(why, ttl) { jset(D.session, KEY.neg, { t: now(), ttl, why }); }
    async function probe(force) {
      const neg = jget(D.session, KEY.neg);
      if (!force && neg && now() - neg.t < neg.ttl) { on = false; offWhy = neg.why; probed = true; probedAt = now(); return on; }
      const was = on; const wasUid = me.uid;
      try {
        const t0 = now();
        const r = await D.transport('szf_ping', {});
        if (!r || r.v !== 1) throw Object.assign(new Error('version'), { code: 'PGRST202' });
        on = true; offWhy = null; me.uid = r.uid || null; me.day = r.day; me.season = r.season;
        me.week = (typeof r.week === 'number') ? r.week : ctl.week(r.day);
        me.susp = r.susp === true;                                  // 멀티 정지 중이면 대전 신청 버튼을 흐리게
        // 시계 오차 어림: 서버 시각 − 보내고 받은 가운데 시각. 값이 없으면(옛 서버) 0
        const t1 = now();
        me.nowMs = (typeof r.now_ms === 'number' && isFinite(r.now_ms)) ? r.now_ms : null;
        me.skew = me.nowMs === null ? 0 : Math.round(me.nowMs - (t0 + t1) / 2);
        D.session.remove(KEY.neg);
      } catch (e) {
        on = false; me.uid = null;
        // 핑은 손님도 부를 수 있는 함수라 '권한 없음(42501)'은 운영자가 함수를 닫았다는 뜻 — 연결 문제가 아니라 서버 없음과 같게 본다(2분마다 다시 묻지 않는다)
        if (sqlMissing(e) || (e && String(e.code) === '42501')) { offWhy = 'sql'; setNeg('sql', 30 * MIN); } else { offWhy = 'net'; setNeg('net', 2 * MIN); }
      }
      probed = true; probedAt = now();
      if (was !== on || wasUid !== me.uid) { emit('social:on', { on, why: offWhy, uid: me.uid }); if (wasUid !== me.uid) { resetCaches(); } }
      return on;
    }
    // 처음 확인이 '연결 문제'로 실패했으면 음수 캐시(2분)가 지난 뒤 다음 호출이 다시 묻는다 — 오프라인으로 열었다 돌아온 사람이 세션 내내 꺼져 있지 않게
    let surfaced = false;                                              // 사회 화면(정거장·결과·우편)이 처음 확인을 부르기 전에는 아무것도 싣지 않는다
    const ready = () => {
      surfaced = true;
      if (probeP && probed && !on && offWhy === 'net' && now() - probedAt >= 2 * MIN) probeP = null;
      return probeP || (probeP = probe(false));
    };
    function refresh() {
      const t = now();
      if (t - lastForce < 10000 && probeP) return probeP;   // 강제 확인도 10초에 한 번
      lastForce = t;
      probeP = probe(true);
      return probeP;
    }

    async function call(name, args, opt) {
      opt = opt || {};
      // 손님(로그인 흔적 없음)이 쓰기를 눌러도 Supabase 를 싣지 않는다
      if (opt.auth && !probed && !D.hint()) return fail('login');
      await ready();
      if (!on) return fail('off', { why: offWhy });
      if (opt.auth && !me.uid) return fail('login');
      try { const d = await D.transport(name, args || {}); return { ok: true, data: (d === null || d === undefined) ? {} : d }; } catch (e) {
        const code = codeOf(e);
        if (code === 'login' && me.uid) { me.uid = null; emit('social:me', { me: snapMe() }); }
        // opt.soft: 이 이름 하나만 서버에 없는 것(예: 성채전 SQL 만 아직 안 올림)이라 빛길 전체를 끄지 않는다
        if (code === 'off' && !opt.soft) { on = false; offWhy = 'sql'; setNeg('sql', 30 * MIN); emit('social:on', { on, why: offWhy, uid: me.uid }); }
        return fail(code);
      }
    }
    const snapMe = () => Object.assign({}, me, { bloc: me.bloc || D.localBloc() });
    // 로그인한 사람은 서버가 기준 — 기기 값이 다르면 서버 값을 기기에 알린다('social:bloc' 와 D.adoptBloc)
    let adopted = null; let adoptedAt = 0;
    function adoptServerBloc() {
      if (!me.uid || !me.bloc) return;
      let lb = null; try { lb = D.localBloc(); } catch (e) { lb = null; }
      if (lb === me.bloc) { adopted = me.bloc + '|' + (me.next || ''); return; }          // 이미 같다
      // 기기 값이 서버와 다르면 언제든 서버 값으로 되돌린다(한 번 받아들였다고 이후의 어긋남을 눈감지 않는다). 같은 답으로 10초 안에 또 알리지는 않는다
      const key = me.bloc + '|' + (me.next || ''); const t = now();
      if (adopted === key && t - adoptedAt < 10000) return;
      adopted = key; adoptedAt = t;
      try { D.adoptBloc(me.bloc, { next: me.next, eff: me.eff }); } catch (e) { /* 무시 */ }
      emit('social:bloc', { bloc: me.bloc, next: me.next, eff: me.eff, local: lb });
    }

    /* ----- 캐시 ----- */
    const caches = [];
    function cacheOf() { const c = { m: new Map(), gen: 0 }; caches.push(c); return c; }
    const cDest = cacheOf(); const cWorld = cacheOf(); const cLinks = cacheOf(); const cBox = cacheOf();
    function resetCaches() { caches.forEach((c) => { c.m.clear(); c.gen++; }); nameCache.clear(); }
    function memo(c, key, ttl, fn, fresh) {
      const e = c.m.get(key); const t = now();
      if (!fresh && e && e.v !== undefined && t - e.t < ttl) return Promise.resolve(e.v);
      if (e && e.p) return e.p;
      const gen = c.gen; const rec = { p: null };
      const p = fn().then((r) => {
        if (c.m.get(key) === rec) { if (r.ok && gen === c.gen) c.m.set(key, { v: r, t: now() }); else c.m.delete(key); }
        return r;
      }, (err) => { if (c.m.get(key) === rec) c.m.delete(key); throw err; });
      rec.p = p; c.m.set(key, rec);
      return p;
    }

    /* ----- 내 정보 동기화 ----- */
    let syncAt = 0; let syncTimer = null; let syncSig = null;
    const sigOf = (s) => [s.pilot, s.sec, s.stars, (s.relays || []).slice().sort().join(',')].join('|');
    function takeRow(r) {
      if (!r || typeof r !== 'object') return;
      if ('bloc' in r) me.bloc = r.bloc || null;
      if ('bloc_changed_season' in r) me.bloc_changed_season = r.bloc_changed_season;
      if ('next' in r) { me.next = r.next || null; me.eff = r.next ? (r.eff_week | 0) : null; }
      emit('social:me', { me: snapMe() });
      adoptServerBloc();
    }
    async function sync(opt) {
      const force = !!(opt && opt.force);
      const t = now();
      const saved = jget(D.store, KEY.sync);
      const last = Math.max(syncAt, (saved && saved.at) || 0);
      if (!force && last && t - last < MIN) return { ok: true, skipped: 'wait', retryMs: MIN - (t - last) };
      const prevAt = syncAt; if (!force) syncAt = t;                                      // await 사이에 같은 호출이 겹쳐 들어오지 못하게 시도 시각을 먼저 잡는다
      await ready();
      if (!on || !me.uid) { syncAt = prevAt; return { ok: true, skipped: on ? 'login' : 'off' }; }
      let snap; try { snap = D.snapshot(); } catch (e) { syncAt = prevAt; return { ok: true, skipped: 'nosave' }; }
      const sig = sigOf(snap);
      if (!force && ((saved && saved.uid === me.uid && saved.sig === sig) || (syncSig === sig && prevAt))) { syncAt = prevAt; return { ok: true, skipped: 'same' }; }
      syncAt = t;
      jset(D.store, KEY.sync, { uid: me.uid, sig: saved && saved.uid === me.uid ? saved.sig : '', at: t });   // 시도 시각만 먼저(실패해도 60초 규칙)
      const r = await call('szf_me_sync', { pilot: snap.pilot, sec: snap.sec, stars: snap.stars, relays: snap.relays || [] }, { auth: true });
      if (!r.ok) return r;
      syncSig = sig;
      jset(D.store, KEY.sync, { uid: me.uid, sig, at: t });
      takeRow(r.data);
      const lb = D.localBloc();
      if (!me.bloc && lb) { const pr = await pledge(lb); if (pr.ok) return Object.assign({ ok: true }, r.data, { bloc: pr.bloc }); }
      return Object.assign({ ok: true }, r.data);
    }
    // 저장이 바뀔 때 부르는 느슨한 예약(로그인 흔적이 있을 때만 · 시작 20초는 쉼 · 60초 간격)
    function autoSync() {
      if (syncTimer !== null) return;
      if (!surfaced && !probed) return;                              // 아직 사회 화면을 연 적 없다 — 예약도 핑도 없다
      if (!me.uid && !D.hint()) return;
      const t = now();
      const saved = jget(D.store, KEY.sync);
      const last = Math.max(syncAt, (saved && saved.at) || 0);
      const delay = Math.max(10000, bornAt + 20000 - t, last ? last + MIN - t : 0);
      syncTimer = D.timer.set(() => { syncTimer = null; sync().catch(() => {}); }, delay);
    }

    /* ----- 연합 · 세계 ----- */
    /** 연합 서약. {ok, bloc(지금), next(예약), eff(예약이 켜지는 주), changed, locked} — 잠기면 {ok:false, error:'bloc_locked', locked:true, unlock(풀리는 주)} */
    async function pledge(bloc) {
      if (BLOCS.indexOf(bloc) < 0) return fail('bad_arg');
      const r = await call('szf_pledge', { bloc }, { auth: true });
      if (!r.ok) return r.error === 'bloc_locked' ? Object.assign(r, { locked: true }) : r;
      const d = r.data || {};
      if (d.ok === false) {                                          // 정상 반환으로 온 잠김
        if (d.error === 'bloc_locked') return fail('bloc_locked', { locked: true, unlock: d.unlock_week | 0 });
        return fail(d.error || 'unknown');
      }
      cWorld.m.clear(); cWorld.gen++;
      takeRow(d);
      return { ok: true, bloc: d.bloc || null, next: d.next || null, eff: d.next ? (d.eff_week | 0) : null, changed: d.changed === true, locked: false,
        bloc_changed_season: d.bloc_changed_season === undefined ? null : d.bloc_changed_season };
    }
    /** 정거장 방송 서명용 기기 공개키(base64url 표준 모양)를 서버에 올린다. 기기마다 키 하나(계정당 최대 4개) — 다른 기기의 키를 밀어내지 않는다. 같은 키를 다시 올리는 것은 한도를 쓰지 않는다.
     *  key_taken = 다른 계정이 이미 쓰는 키, key_limit = 오늘 새 키 한도를 다 썼다(새 키를 또 만들지 말 것) */
    async function keySet(pk) {
      if (typeof pk !== 'string' || !PK_RE.test(pk)) return fail('key_bad');
      const r = await call('szf_key_set', { p_pk: pk }, { auth: true });
      if (!r.ok) return r;
      nameCache.clear();
      return { ok: true, n: (r.data && typeof r.data.n === 'number') ? r.data.n : null };
    }
    async function world(opt) {
      await ready();
      const key = me.uid || '';
      const r = await memo(cWorld, key, MIN, () => call('szf_world', {}), opt && opt.fresh);
      if (!r.ok) return null;
      const w = r.data;
      if (me.uid && w && w.my) { me.bloc = w.my.bloc || me.bloc; me.pts_today = w.my.pts_today || 0; adoptServerBloc(); }
      return w;
    }
    // 시즌 보상: 이 기기에서 한 번만 넣는다(서버가 'claimed' 로 막는 것과 별개로, 응답을 잃고 다시 눌러도 이중 지급이 없게)
    async function seasonClaim(season) {
      season = Math.floor(Number(season));
      if (!(season >= 0)) return fail('bad_arg');
      const key = 's:' + season;
      if (seenHas(key)) return fail('claimed');
      const r = await call('szf_season_claim', { season }, { auth: true });
      if (!r.ok) { if (r.error === 'claimed') seenAdd(key); return r; }
      seenAdd(key);
      const got = grantSafe(r.data && r.data.reward);
      cWorld.m.clear(); cWorld.gen++;
      return { ok: true, pods: r.data.pods, won: !!r.data.won, winner: r.data.winner || null, reward: got };
    }

    /* ----- 이름 ----- */
    const nameCache = new Map(); const nameInflight = new Map();
    /* 서버는 pks(최근에 올린 순서의 키 배열, 최대 4)와 pk(= pks[0] 또는 null)를 준다. 순서에 의미를 두지 않는다 — 어느 키로든 서명이 맞으면 된다. 키 칸이 없으면(옛 판) pk 하나로 만든다 */
    const withPk = (x) => {
      if (!x || typeof x !== 'object') return x;
      const ks = [];
      const add = (k) => { if (typeof k === 'string' && k && ks.indexOf(k) < 0 && ks.length < 4) ks.push(k); };
      if (Array.isArray(x.pks)) x.pks.forEach(add);
      add(x.pk);
      return Object.assign({}, x, { pks: ks, pk: typeof x.pk === 'string' ? x.pk : (ks[0] || null) });
    };
    /** 계정 id → {uid, nickname, bloc, pilot, stars, pk, pks}. opt.fresh = 캐시를 건너뛰고 서버에 다시 묻는다(서명이 안 맞는 보낸 사람의 키가 바뀌었는지 볼 때) */
    async function names(uids, opt) {
      const fresh = !!(opt && opt.fresh);
      const out = {};
      const list = []; const seen0 = new Set();
      (Array.isArray(uids) ? uids : []).forEach((u) => { if (typeof u === 'string' && UUID_RE.test(u) && !seen0.has(u.toLowerCase())) { seen0.add(u.toLowerCase()); list.push(u.toLowerCase()); } });
      if (!list.length) return out;
      await ready();
      if (!on || !me.uid) return out;
      if (fresh) { const fl = list.map((u) => nameInflight.get(u)).filter(Boolean); if (fl.length) await Promise.all(fl); }   // 이미 나간 묻기는 옛 답일 수 있다 — 끝나기를 기다린 뒤 새로 묻는다
      const need = []; const waits = []; const t = now();
      list.forEach((u) => {
        const c = nameCache.get(u);
        if (!fresh && c && t - c.t < 10 * MIN) { if (c.v) out[u] = c.v; return; }
        if (!fresh && nameInflight.has(u)) { waits.push(nameInflight.get(u)); return; }
        need.push(u);
      });
      const jobs = [];
      for (let i = 0; i < need.length; i += 32) {
        const chunk = need.slice(i, i + 32);
        const p = call('szf_names', { uids: chunk }, { auth: true }).then((r) => {
          if (!r.ok) return;
          const got = {}; (Array.isArray(r.data) ? r.data : []).forEach((x) => { if (x && x.uid) got[String(x.uid).toLowerCase()] = withPk(x); });
          const tt = now();
          chunk.forEach((u) => { nameCache.set(u, { t: tt, v: got[u] || null }); });
        }).then(() => { chunk.forEach((u) => nameInflight.delete(u)); }, () => { chunk.forEach((u) => nameInflight.delete(u)); });
        chunk.forEach((u) => nameInflight.set(u, p));
        jobs.push(p);
      }
      await Promise.all(jobs.concat(waits));
      list.forEach((u) => { const c = nameCache.get(u); if (c && c.v) out[u] = c.v; });
      return out;
    }

    /* ----- 링크(악수) ----- */
    const hsNorm = (c) => String(c || '').replace(/[\s-]+/g, '').toUpperCase();
    const links = {
      /** 악수 코드 만들기. to(계정 id)를 주면 그 계정만 받을 수 있는 지정 악수, 없으면 초대 링크용 열린 코드 */
      async offer(to) {
        if (to !== undefined && to !== null && (typeof to !== 'string' || !UUID_RE.test(to))) return fail('bad_arg');
        const r = await call('szf_hs_offer', to ? { p_to: to.toLowerCase() } : {}, { auth: true });
        return r.ok ? { ok: true, code: r.data.code, expires_at: r.data.expires_at } : r;
      },
      async accept(code) {
        const c = hsNorm(code);
        if (!/^[A-Z0-9]{8}$/.test(c)) return fail('hs_bad');   // 모양이 틀린 코드는 서버에 묻지 않는다(틀린 시도 20번 한도를 아낀다)
        const r = await call('szf_hs_accept', { code: c }, { auth: true });
        if (!r.ok) return r;
        if (r.data && r.data.ok === false) return fail(r.data.error || 'hs_bad');
        cLinks.m.clear(); cLinks.gen++; cBox.m.clear(); cBox.gen++;
        emit('social:links', { added: r.data.uid });
        return { ok: true, uid: r.data.uid, nickname: r.data.nickname };
      },
      /** 초대 코드 미리 보기 — 누가 건넨 초대인지만 본다(코드를 쓰지도 링크를 만들지도 않는다). 틀린 코드는 악수 받기와 같은 '틀린 코드 20번' 에 센다 — 부르는 쪽이 한 번만 부를 것.
       *  모든 실패(틀림·만료·이미 씀·남에게 지정·정지·나를 차단)는 똑같은 hs_bad 하나로 돌려준다 — 이유를 가르지 않는다 */
      async peek(code) {
        const c = hsNorm(code);
        if (!/^[A-Z0-9]{8}$/.test(c)) return fail('hs_bad');   // 모양이 틀린 코드는 서버에 묻지 않는다
        const r = await call('szf_hs_peek', { code: c }, { auth: true, soft: true });
        if (!r.ok) return r;
        const d = r.data || {};
        if (d.ok !== true) return fail('hs_bad');
        return { ok: true, uid: String(d.uid || '').toLowerCase(), nickname: String(d.nickname || ''), bloc: BLOCS.indexOf(d.bloc) >= 0 ? d.bloc : null,
          pilot: Number.isInteger(d.pilot) ? d.pilot : 0, mine: d.mine === true, linked: d.linked === true };
      },
      async list(opt) {
        await ready();
        const r = await memo(cLinks, me.uid || '', 30000, () => call('szf_links', {}, { auth: true }), opt && opt.fresh);
        return (r.ok && Array.isArray(r.data)) ? r.data.map(withPk) : [];
      },
      async unlink(uid) {
        if (typeof uid !== 'string' || !UUID_RE.test(uid)) return fail('bad_arg');
        const r = await call('szf_unlink', { uid }, { auth: true });
        if (!r.ok) return r;
        cLinks.m.clear(); cLinks.gen++; cBox.m.clear(); cBox.gen++;
        emit('social:links', { removed: uid });
        return { ok: true };
      },
      /** 메신저로 보낼 초대 링크 */
      url(code, origin) {
        const o = origin || ((root.location && root.location.origin) || 'https://luckyplz.com');
        return o.replace(/\/+$/, '') + '/games/frontier/?hs=' + encodeURIComponent(hsNorm(code));
      },
      /** 주소(또는 '?hs=…' 검색 문자열)에서 악수 코드 꺼내기. 없거나 모양이 틀리면 null */
      parse(str) {
        const m = /[?&]hs=([^&#\s]*)/.exec(String(str || ''));
        if (!m) return null;
        let v = ''; try { v = decodeURIComponent(m[1]); } catch (e) { return null; }
        v = hsNorm(v);
        return /^[A-Z0-9]{8}$/.test(v) ? v : null;
      }
    };

    /* ----- 이 기기에서 이미 처리한 우편·시즌 ----- */
    let seenUid = undefined; let seenSet = new Set();
    function loadSeen() {
      const uid = me.uid || '';
      if (seenUid === uid) return;
      seenUid = uid; seenSet = new Set();
      const s = jget(D.store, KEY.seen);
      if (s && s.uid === uid && Array.isArray(s.ids)) s.ids.forEach((x) => seenSet.add(x));
    }
    const seenHas = (k) => { loadSeen(); return seenSet.has(k); };
    function seenAdd(k) {
      loadSeen(); seenSet.add(k);
      let ids = Array.from(seenSet);
      if (ids.length > 300) { ids = ids.slice(-300); seenSet = new Set(ids); }
      jset(D.store, KEY.seen, { uid: seenUid, ids });
    }
    function cleanReward(r) {
      const g = { prp: 0, aly: 0, dat: 0 };
      ['prp', 'aly', 'dat'].forEach((k) => { const v = Math.floor(Number(r && r[k])); g[k] = (isFinite(v) && v > 0) ? Math.min(v, 1000) : 0; });
      return g;
    }
    function grantSafe(r) {
      const g = cleanReward(r);
      if (!(g.prp || g.aly || g.dat)) return g;
      try { D.grant(g); } catch (e) { /* 저장이 막혔어도 화면은 이어진다 */ }
      return g;
    }

    /* ----- 빛 우편 ----- */
    let lastBox = { arrived: [], transit: [] }; let pollSig = null; let pollAt = 0;
    const boxOut = () => {                                                  // 감사 칸은 서버가 한 번이라도 줬을 때만 싣는다(꺼진 서버의 빈 답은 예전 모양 그대로)
      const o = { arrived: lastBox.arrived.slice(), transit: lastBox.transit.slice() };
      if (lastBox.thanks !== undefined) { o.thanks = lastBox.thanks; o.thanks_left = lastBox.thanks_left; }
      return o;
    };
    const openFlight = new Map();
    const mail = {
      async send(to, kind, phrase, emote) {
        phrase = phrase === undefined ? 0 : Math.floor(Number(phrase)); emote = emote === undefined ? 0 : Math.floor(Number(emote));
        if (typeof to !== 'string' || !UUID_RE.test(to) || (kind !== 'cheer' && kind !== 'pod')
          || !(phrase >= 0 && phrase < N.phrase) || !(emote >= 0 && emote < N.emote)) return fail('bad_arg');
        const r = await call('szf_mail_send', { to, kind, phrase, emote }, { auth: true });
        return r.ok ? { ok: true, id: r.data.id, deliver_at: r.data.deliver_at } : r;
      },
      async box(opt) {
        await ready();
        const r = await memo(cBox, me.uid || '', 5000, () => call('szf_mail_box', {}, { auth: true }), opt && opt.fresh);
        if (!r.ok || !r.data) return boxOut();
        const arrived = (Array.isArray(r.data.arrived) ? r.data.arrived : []).filter((m) => !seenHas('m:' + m.id));
        const transit = Array.isArray(r.data.transit) ? r.data.transit : [];
        lastBox = { arrived, transit };
        if (r.data.thanks !== undefined && r.data.thanks !== null) {            // 감사 칸이 없는 답(빈 답·옛 판)은 감사를 모르는 채로 둔다
          const th = Math.max(0, Math.min(9999, Math.floor(Number(r.data.thanks)) || 0));
          const tl = r.data.thanks_left === undefined || r.data.thanks_left === null ? th : Math.max(0, Math.min(9999, Math.floor(Number(r.data.thanks_left)) || 0));
          lastBox.thanks = th; lastBox.thanks_left = tl;
        }
        return boxOut();
      },
      /** 마지막으로 받은 우편함의 개수(통신 없음) — 배지용 */
      counts() { return { arrived: lastBox.arrived.length, transit: lastBox.transit.length }; },
      /** 대기 중인 감사(통신 없음). n = 칩에 쓸 수 = min(쌓인 수, 오늘 더 받을 수 있는 수). 오늘 받을 수 있는 게 0 이면 n 은 쌓인 수이고 left 가 0 이다(칩을 흐리게 보인다) */
      thanksInfo() {
        const w = lastBox.thanks | 0; const left = lastBox.thanks_left | 0;
        return { waiting: w, left, n: w > 0 ? (left > 0 ? Math.min(w, left) : w) : 0 };
      },
      open(id) {
        id = Number(id);
        if (!(isFinite(id) && id > 0 && Math.floor(id) === id)) return Promise.resolve(fail('bad_arg'));
        const key = 'm:' + id;
        if (openFlight.has(key)) return openFlight.get(key);
        const p = (async () => {
          await ready();
          if (seenHas(key)) return fail('opened');
          const r = await call('szf_mail_open', { id }, { auth: true });
          if (!r.ok) { if (r.error === 'opened') seenAdd(key); return r; }
          seenAdd(key);                       // 보상 전에 기억한다: 보상 중에 무슨 일이 나도 두 번 주지 않는다
          const kind = r.data && r.data.kind;
          const got = kind === 'pod' ? grantSafe(r.data.reward) : { prp: 0, aly: 0, dat: 0 };
          lastBox = { arrived: lastBox.arrived.filter((m) => m.id !== id), transit: lastBox.transit };
          cBox.m.clear(); cBox.gen++;
          emit('social:mail', { opened: id, kind, reward: got });
          return { ok: true, kind, reward: got };
        })().finally(() => { openFlight.delete(key); });
        openFlight.set(key, p);
        return p;
      },
      /** 가벼운 확인 한 번(60초 주기·보이는 동안·복귀 때). 개수가 바뀌면 'social:mail' */
      async tick(opt) {
        if (paused) return false;                                           // 비행 화면이 떠 있는 동안은 묻지 않는다
        const t = now();
        if (!(opt && opt.force) && pollAt && t - pollAt < 20000) return false;
        if (!probed && !D.hint()) return false;
        await ready();
        if (!on || !me.uid) return false;
        pollAt = t;
        const b = await mail.box({ fresh: true });
        const sig = b.arrived.map((m) => m.id).join(',') + '|' + b.transit.map((m) => m.deliver_at).join(',') + '|' + (b.thanks | 0) + '/' + (b.thanks_left | 0);
        const before = pollSig === null ? '|' : pollSig;
        pollSig = sig;
        if (sig !== before) emit('social:mail', { arrived: b.arrived.length, transit: b.transit.length });
        await flushQueue();
        return true;
      },
      /** 보이는 동안 60초마다 확인한다. watch(false) 로 끈다 */
      watch(flag) { return watch(flag === undefined ? true : !!flag); },
      /** 비행 화면이 떠 있는 동안 확인을 멈춘다(true) / 돌아오면 다시 시작한다(false) — 끝난 뒤 한 번 바로 확인한다 */
      pause(flag) {
        const f = !!flag;
        if (f === paused) return paused;
        paused = f;
        arm();
        if (!paused && watching) mail.tick().catch(() => {});
        return paused;
      }
    };
    let watching = false; let wTimer = null; let wBound = false; let paused = false;
    function arm() {
      if (wTimer !== null) { D.timer.clear(wTimer); wTimer = null; }
      if (!watching || paused || !D.visible.get()) return;
      wTimer = D.timer.set(() => { wTimer = null; mail.tick({ force: true }).catch(() => {}).then(arm); }, MIN);
    }
    function watch(flag) {
      watching = !!flag;
      if (watching && !wBound) {
        wBound = true;
        D.visible.on(() => {
          if (!watching) return;
          if (D.visible.get()) { mail.tick().catch(() => {}); }
          arm();
        });
      }
      if (watching) { mail.tick().catch(() => {}); }
      arm();
      return watching;
    }

    /* ----- 흔적 ----- */
    let queueBusy = null; let thanksFlight = null;
    function enqueue(dest, kind) {
      const t = now();
      const q = jget(D.store, KEY.queue) || { uid: me.uid || null, items: [] };
      if (!Array.isArray(q.items) || (me.uid && q.uid && q.uid !== me.uid)) q.items = [];
      q.uid = me.uid || q.uid || null;
      q.items = q.items.filter((x) => t - x.t < 3 * 86400000 && !(x.d === dest && x.k === kind));
      q.items.push({ d: dest, k: kind, t });
      if (q.items.length > 20) q.items = q.items.slice(-20);
      jset(D.store, KEY.queue, q);
      emit('social:queue', { n: q.items.length });
      return q.items.length;
    }
    const transient = (e) => e === 'net' || e === 'rate' || (e === 'off' && offWhy === 'net');
    function flushQueue() {
      if (queueBusy) return queueBusy;
      queueBusy = (async () => {
        const q0 = jget(D.store, KEY.queue);
        if (!q0 || !Array.isArray(q0.items) || !q0.items.length) return 0;
        await ready();
        if (!on || !me.uid) return 0;
        if (q0.uid && q0.uid !== me.uid) { D.store.remove(KEY.queue); return 0; }
        let done = 0; const t = now();
        const keep = [];
        let stop = false;
        for (const it of q0.items) {
          if (stop) { keep.push(it); continue; }
          if (t - it.t >= 3 * 86400000) continue;
          const r = await call('szf_clear', { dest: it.d, kind: it.k }, { auth: true });
          if (r.ok) { done++; cDest.m.delete(it.d); if (r.data && typeof r.data.pts_today === 'number') me.pts_today = r.data.pts_today; } else if (transient(r.error)) { keep.push(it); stop = true; }
          // 그 밖의 거절(not_cleared 등)은 다시 해도 같다 — 버린다
        }
        if (keep.length) jset(D.store, KEY.queue, { uid: me.uid, items: keep }); else D.store.remove(KEY.queue);
        if (done || keep.length !== q0.items.length) emit('social:queue', { n: keep.length, flushed: done });
        return done;
      })().finally(() => { queueBusy = null; });
      return queueBusy;
    }
    const traces = {
      async view(dest, opt) {
        const neutral = () => ({ clears: 0, first: null, beacons: [] });
        if (typeof dest !== 'string' || !DEST_RE.test(dest)) return neutral();
        await ready();
        const r = await memo(cDest, dest + '|' + (me.uid || ''), 2 * MIN, () => call('szf_dest_view', { dest }), opt && opt.fresh);
        if (!r.ok || !r.data) return neutral();
        return { clears: r.data.clears | 0, first: r.data.first || null, beacons: Array.isArray(r.data.beacons) ? r.data.beacons.slice() : [] };
      },
      /** 미션·하루 임무·전선을 이기고 나서 부른다. 끊겨 있으면 줄(최대 20)에 넣고 나중에 다시 보낸다 */
      async clear(dest, kind) {
        if (typeof dest !== 'string' || !DEST_RE.test(dest) || KINDS_CLEAR.indexOf(kind) < 0) return fail('bad_arg');
        const r = await call('szf_clear', { dest, kind }, { auth: true });
        if (r.ok) {
          cDest.m.clear(); cDest.gen++;
          if (typeof r.data.pts_today === 'number') me.pts_today = r.data.pts_today;
          emit('social:clear', { dest, kind, clears: r.data.clears, pts_added: r.data.pts_added, pts_today: r.data.pts_today });
          return { ok: true, clears: r.data.clears, pts_added: r.data.pts_added, pts_today: r.data.pts_today };
        }
        if (transient(r.error) && (me.uid || D.hint())) return Object.assign(r, { queued: true, queue: enqueue(dest, kind) });
        return r;
      },
      flush() { return flushQueue(); },
      async put(dest, tpl, word) {
        tpl = Math.floor(Number(tpl)); word = Math.floor(Number(word));
        if (typeof dest !== 'string' || !DEST_RE.test(dest) || !(tpl >= 0 && tpl < N.tpl) || !(word >= 0 && word < N.word)) return fail('bad_arg');
        const r = await call('szf_beacon_put', { dest, tpl, word }, { auth: true });
        if (!r.ok) return r;
        cDest.m.clear(); cDest.gen++;
        return { ok: true };
      },
      async ack(id) {
        id = Number(id);
        if (!(isFinite(id) && id > 0 && Math.floor(id) === id)) return fail('bad_arg');
        const r = await call('szf_beacon_ack', { id }, { auth: true });
        if (!r.ok) return r;
        cDest.m.clear(); cDest.gen++;
        return { ok: true };
      },
      /** 대기 중인 감사를 받는다. 동시에 여러 번 눌러도 서버 호출은 하나. 서버가 처리했는데 답을 잃으면(통신 끊김) 그 보상은 잃는다 — 두 번 주는 것보다 낫다. 칩은 다음 우편함 확인 때 사라진다 */
      thanks() {
        if (thanksFlight) return thanksFlight;
        thanksFlight = (async () => {
          const r = await call('szf_thanks_claim', {}, { auth: true });
          if (!r.ok) return r;
          const got = grantSafe(r.data && r.data.reward);
          const n = r.data.thanks | 0;
          if (lastBox.thanks !== undefined) lastBox = Object.assign({}, lastBox, { thanks: n > 0 ? Math.max(0, lastBox.thanks - n) : 0, thanks_left: Math.max(0, lastBox.thanks_left - n) });   // 받을 게 없다고 하면(0) 칩을 걷는다
          cBox.m.clear(); cBox.gen++;
          return { ok: true, thanks: n, reward: got };
        })().finally(() => { thanksFlight = null; });
        return thanksFlight;
      },
      /** 길 밝히기: 링크한 사람의 중계기가 길을 밝혔으면 {by:{uid,nickname}} */
      async light(dest) {
        if (typeof dest !== 'string' || !DEST_RE.test(dest)) return fail('bad_arg');
        const r = await call('szf_light', { dest }, { auth: true });
        return r.ok ? { ok: true, by: (r.data && r.data.by) || null } : r;
      }
    };

    /* ----- 로그인 상태가 바뀌었나(Supabase 의 세션 이벤트 뒤) ----- */
    async function authChanged() {
      if (!probed || typeof D.transport.sessionUid !== 'function') return;
      let uid = null; try { uid = await D.transport.sessionUid(); } catch (e) { return; }
      if ((uid || null) !== (me.uid || null)) refresh().catch(() => {});
    }

    const api = {
      get on() { return on; },
      get offWhy() { return offWhy; },
      get me() { return snapMe(); },
      ready, refresh, sync, pledge, keySet,
      /** 다른 모듈(73-siegenet)이 쓰는 통로: 같은 transport·같은 오류 규약. opt {auth, soft} */
      call: (name, args, opt) => call(name, args, opt),
      ctl: Object.assign({ CTL: Object.assign({}, CTL),
        /** 서버 시계 어림(ms) — 기기 시계 + 핑으로 잰 오차 */
        serverNow: () => now() + me.skew,
        /** 지금의 통제 시간 날짜·주·시즌(서버 시계 기준) */
        today() { const day = ctl.day(now() + me.skew); const week = ctl.week(day); return { day, week, season: ctl.season(week), dow: ctl.dow(day) }; } }, ctl),
      links, mail, traces,
      world: { get: world, pledge, claim: seasonClaim },
      names,
      lag: { seconds: lagSeconds, text: lagText, span: spanText, table: LAG.slice(),
        /** 도착 시각(ISO 문자열·ms)까지 남은 시간 문구. 이미 지났으면 '도착했어요' */
        eta(at, lang) {
          const ms = typeof at === 'number' ? at : Date.parse(at);
          if (!isFinite(ms)) return '';
          const left = (ms - now()) / 1000;
          return left <= 0 ? ETA[normLang(lang || D.lang())][1] : lagText(left, lang || D.lang());
        } },
      text: { compose: (t, w, l) => compose(t, w, l || D.lang()), preview: (t, l) => preview(t, l || D.lang()), guestName: (k, l) => guestName(k, l || D.lang()),
        phrase: (i, lang) => pick(PHRASES, i, lang || D.lang()), emote: (i, lang) => pick(EMOTES, i, lang || D.lang()),
        words: (lang) => WORDS[normLang(lang || D.lang())].slice(), phrases: (lang) => PHRASES[normLang(lang || D.lang())].slice(),
        emotes: (lang) => EMOTES[normLang(lang || D.lang())].slice(), templates: (lang) => TPLS[normLang(lang || D.lang())].map((_, i) => preview(i, lang || D.lang())),
        N },
      err: { key: errKey, text: (c, l) => errText(c, l || D.lang()) },
      _authChanged: authChanged,
      _needsRetry: () => probed && !on && offWhy === 'net',
      _autoSync: autoSync,
      _internal: { codeOf, flushQueue }
    };
    return api;
  }

  SZF._socialCreate = create;
  SZF.social = create();
  SZF.social.LANGS = LANGS; SZF.social.BLOCS = BLOCS;
  SZF.social.TABLES = { WORDS, TPLS, PHRASES, EMOTES, ERR, LAG };
  // 저장이 바뀔 때 내 정보를 느슨하게 올린다(로그인 흔적이 있을 때만 · 첫 20초는 쉼)
  if (SZF.on) SZF.on('save', () => { try { SZF.social._autoSync(); } catch (e) { /* 무시 */ } });
  // 접속 확인·우편함 확인은 사람이 사회 화면(정거장·결과 화면)을 연 뒤에야 시작한다 — 혼자 하는 플레이 중에는 아무것도 싣지 않는다(71-station·72-traces 가 mail.watch(true) 를 부른다).
  // 연결이 돌아오면(처음 확인이 '연결 문제'로 끝난 뒤에만) 한 번 다시 묻는다
  try {
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', () => { const s = SZF.social; if (s && s._needsRetry && s._needsRetry()) s.refresh().catch(() => {}); });
    }
  } catch (e) { /* 무시 */ }
})();
