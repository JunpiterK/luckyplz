/* 52-siege.js - 성채전 화면 (SZF.siegeUI). 원천 docs/spacez_frontier/SIEGE.md §8.
   규칙·점수·한도·판정은 전부 SZF.siege(34-siegeops.js)의 viewModel() 과 함수가 한다 — 여기는 그리고 부를 뿐이다(규칙을 다시 쓰지 말 것).
   서버 이음매(SEAM): vm() 한 곳이 '지금 화면이 읽는 세계'다. 서버 방식 주(v.mode === 'sv')에는 viewModel 이 서버 전황을 담아 주고(34-siegeops.js),
   화면은 그것을 그릴 뿐이다 — 남의 숫자를 기기에서 만들지 않고, 지연·가림은 서버가 정한 표지(fresh·pending·hidden)만 그린다. 서버 방식이 아니면 1차(이 기기의 세계)와 한 글자도 다르지 않다.

   공개: SZF.siegeUI = { mountCard(wrap) → bool, live() → {kind,ic,cls,text}|null, band(n, bandEl), sig(), tick(), afterEnter(), openKeep(sec), openStock(), openLast(),
                         startFleet(side,sec), startFlight(side,sec), calendar(), share(), deepLink(), consumeDeepLink(), timerState() }
   경계 타이머는 하나뿐이다(arm). 경로 변경·탭 복귀 때 위상을 다시 읽는다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF = root.SZF || {};
if(typeof document === 'undefined' || !SZF.ui || !SZF.siege || !root.SZFS){ SZF.siegeUI = null; return; }
const D = document, ui = SZF.ui, h = ui.h, press = ui.press, Zs = root.SZFS;
/* 시트를 닫으면 history.back() 이 비동기로 돈다. 끝나기 전에 다음 층이 pushState 하면 기록이 한 칸 어긋난다(41-flow.js 와 같은 처방).
   시트 → 다음 층 이음은 반드시 이 함수로: await settleAfter(() => sh.close()) 한 뒤에 연다. */
function settleAfter(fn){
  return new Promise(res => {
    let d = false;
    const f = () => { if(d) return; d = true; root.removeEventListener('popstate', f); setTimeout(res, 0); };
    root.addEventListener('popstate', f);
    setTimeout(f, 500);
    try{ fn(); }catch(e){ console.error(e); f(); }
  });
}
const handOff = (sh, next) => settleAfter(() => sh.close()).then(next);

/* ───────── 낱말 (ko en ja zh es pt) ───────── */
const ST = {
  'sg.title': ['이번 주 성채전', 'This week\'s Keep Siege', '今週の砦戦', '本周堡垒战', 'Asedio de esta semana', 'Cerco desta semana'],
  'sg.ph.peace': ['평시', 'Calm', '平時', '平时', 'Calma', 'Calma'],
  'sg.ph.siege': ['성채전', 'Siege', '砦戦', '堡垒战', 'Asedio', 'Cerco'],
  'sg.ph.judged': ['판정', 'Tally', '判定', '判定', 'Recuento', 'Apuração'],
  'sg.ph.clock': ['시계 확인', 'Clock check', '時計の確認', '检查时钟', 'Revisar reloj', 'Conferir relógio'],
  'sg.in': ['성채전까지 {t}', 'Siege in {t}', '砦戦まで{t}', '距堡垒战{t}', 'Asedio en {t}', 'Cerco em {t}'],
  'sg.left': ['{t} 남음', '{t} left', '残り{t}', '剩余{t}', 'Quedan {t}', 'Faltam {t}'],
  'sg.tally.in': ['판정이 끝났어요', 'Tally closed', '判定済み', '判定已结束', 'Cerrado', 'Encerrada'],
  'sg.t.dh': ['{d}일 {h}시간', '{d}d {h}h', '{d}日{h}時間', '{d}天{h}小时', '{d}d {h}h', '{d}d {h}h'],
  'sg.t.h': ['{h}시간', '{h}h', '{h}時間', '{h}小时', '{h} h', '{h} h'],
  'sg.t.m': ['{m}분', '{m}m', '{m}分', '{m}分钟', '{m} min', '{m} min'],
  'sg.t.lt': ['1분 미만', 'under 1m', '1分未満', '不到1分钟', 'menos de 1 min', 'menos de 1 min'],
  'sg.target': ['목표', 'Target', '目標', '目标', 'Meta', 'Alvo'],
  'sg.mine': ['우리', 'Ours', '私たち', '我方', 'Nuestro', 'Nosso'],
  'sg.neutral': ['중립', 'Neutral', '中立', '中立', 'Neutral', 'Neutro'],
  'sg.weeks': ['{n}주째', 'Week {n}', '{n}週目', '第{n}周', 'Semana {n}', 'Semana {n}'],
  'sg.wk.s': ['{n}주째', 'Wk {n}', '{n}週目', '第{n}周', 'Sem. {n}', 'Sem. {n}'],       // 성채 줄의 짧은 꼴(이름·표지와 한 줄에 들어가야 한다)
  'sg.sc.def': ['방어 {our} · 공격 {atk}', 'Defence {our} · Attack {atk}', '守備 {our} · 攻撃 {atk}', '防守 {our} · 进攻 {atk}', 'Defensa {our} · Ataque {atk}', 'Defesa {our} · Ataque {atk}'],
  'sg.sc.hid': ['우리 {our} · 막대만 보여요', 'Ours {our} · bar only', '私たち {our} · バーのみ', '我方 {our} · 仅显示条形', 'Nosotros {our} · solo barra', 'Nós {our} · só barra'],
  'sg.ahead': ['앞서고 있어요', 'We are ahead', 'リードしています', '目前领先', 'Vamos por delante', 'Estamos à frente'],
  'sg.behind': ['뒤지고 있어요', 'We are behind', 'リードされています', '目前落后', 'Vamos por detrás', 'Estamos atrás'],
  'sg.garr': ['수비대 {n}', 'Garrison {n}', '守備隊 {n}', '守军 {n}', 'Guarnición {n}', 'Guarnição {n}'],
  'sg.chip.fleet': ['함대 {n}/{m}', 'Fleet {n}/{m}', '艦隊 {n}/{m}', '舰队 {n}/{m}', 'Flota {n}/{m}', 'Frota {n}/{m}'],
  'sg.chip.flight': ['비행 {n}/{m}', 'Flight {n}/{m}', '飛行 {n}/{m}', '飞行 {n}/{m}', 'Vuelo {n}/{m}', 'Voo {n}/{m}'],
  'sg.chip.stock': ['비축 {n}/{m}', 'Stock {n}/{m}', '備蓄 {n}/{m}', '储备 {n}/{m}', 'Reserva {n}/{m}', 'Reserva {n}/{m}'],
  'sg.convoy': ['비축선 {n}/5', 'Convoy {n}/5', '備蓄線 {n}/5', '储备线 {n}/5', 'Convoy {n}/5', 'Comboio {n}/5'],
  'sg.drill.chip': ['모의 공성', 'Drill', '模擬戦', '模拟战', 'Simulacro', 'Simulado'],
  'sg.drill.done': ['오늘 모의 공성 끝', 'Drill done today', '今日の模擬戦は完了', '今日模拟战已完成', 'Simulacro de hoy hecho', 'Simulado de hoje feito'],
  'sg.go.stock': ['비축하기', 'Stock up', '備蓄する', '去储备', 'Reservar', 'Reservar'],
  'sg.go.a': ['돌파 비행', 'Breach Run', '突破飛行', '突破飞行', 'Vuelo de brecha', 'Voo de brecha'],
  'sg.go.d': ['방어 순찰', 'Patrol Run', '防衛巡回', '防御巡逻', 'Patrulla', 'Patrulha'],
  'sg.go.fleet': ['외곽 함대전', 'Outer Fleet', '外郭艦隊戦', '外围舰队战', 'Flota exterior', 'Frota externa'],
  'sg.go.vote': ['목표 선포', 'Claim a target', '目標を宣言', '宣告目标', 'Declarar objetivo', 'Declarar alvo'],
  'sg.go.fort': ['보강', 'Fortify', '補強', '加固', 'Reforzar', 'Reforçar'],
  'sg.go.drill': ['모의 공성', 'Drill', '模擬戦', '模拟战', 'Simulacro', 'Simulado'],
  'sg.go.last': ['지난 주말 보기', 'See last weekend', '先週末を見る', '查看上周末', 'Ver el fin de semana', 'Ver o fim de semana'],
  'sg.go.done': ['오늘은 다 했어요', 'Done for today', '今日は完了', '今天已完成', 'Hecho por hoy', 'Feito por hoje'],
  'sg.go.closed': ['판정이 끝났어요', 'Tally closed', '判定は終わりました', '判定已结束', 'Recuento cerrado', 'Apuração encerrada'],
  'sg.lost': ['보내지 못한 비행 기록이 있어요. 점수에 넣지 못했어요', 'A flight record could not be sent, so its points were not counted', '送れなかった飛行記録があり、得点に入りませんでした', '有一次飞行记录未能送达，积分未计入', 'Un registro de vuelo no se pudo enviar y sus puntos no cuentan', 'Um registro de voo não pôde ser enviado e seus pontos não contaram'],
  'sg.go.wait': ['판정을 기다려요', 'Waiting for the tally', '判定を待っています', '等待判定', 'Esperando el recuento', 'Aguardando a apuração'],
  'sg.go.novote': ['성채전은 토요일에 열려요', 'Keep Siege opens Saturday', '砦戦は土曜に始まります', '堡垒战周六开启', 'El asedio abre el sábado', 'O cerco abre no sábado'],
  'sg.clock': ['시계를 확인해 주세요', 'Please check your clock', '時計を確認してください', '请检查你的时钟', 'Revisa tu reloj', 'Confira o seu relógio'],
  'sg.clock.ok': ['시계가 맞아요', 'The clock is right', '時計は合っています', '时钟正确', 'El reloj es correcto', 'O relógio está certo'],
  'sg.cal': ['캘린더에 넣기', 'Add to calendar', 'カレンダーに追加', '加入日历', 'Añadir al calendario', 'Adicionar ao calendário'],
  'sg.cal.title': ['은하 개척 · 성채전', 'Frontier · Keep Siege', '銀河開拓 · 砦戦', '银河开拓 · 堡垒战', 'Frontera · Asedio', 'Fronteira · Cerco'],
  'sg.share': ['연합에 알리기', 'Tell your bloc', '連合に知らせる', '告诉你的联盟', 'Avisar a tu bloque', 'Avisar o seu bloco'],
  'sg.share.text': ['성채전에 함께해요', 'Join the Keep Siege', '砦戦に参加しよう', '一起参加堡垒战', 'Únete al asedio', 'Participe do cerco'],
  'sg.share.copied': ['링크를 복사했어요', 'Link copied', 'リンクをコピーしました', '链接已复制', 'Enlace copiado', 'Link copiado'],
  'sg.world': ['이 기기의 세계예요', 'This device\'s world', 'この端末の世界です', '这是本设备的世界', 'El mundo de este dispositivo', 'O mundo deste dispositivo'],
  'sg.keeper': ['성채지기', 'Keeper', '砦守', '守堡人', 'Guardián', 'Guardião'],
  'sg.you': ['나', 'You', '自分', '你', 'Tú', 'Você'],
  'sg.holder': ['주인', 'Holder', '持ち主', '持有者', 'Dueño', 'Dono'],
  'sg.preset': ['방어진', 'Defence', '防御陣', '防御阵', 'Defensa', 'Defesa'],
  'sg.pre.0': ['가장자리가 어둡고 여유가 하나 적어요', 'Dark edges, one less spare heart', '縁が暗く、余裕が一つ少ない', '边缘变暗,少一点余量', 'Bordes oscuros y una vida menos', 'Bordas escuras e uma vida a menos'],
  'sg.pre.1': ['더 멀리서 출발해요', 'You start farther out', 'より遠くから出発します', '从更远处出发', 'Sales desde más lejos', 'Você parte de mais longe'],
  'sg.pre.2': ['초계 드론이 더 촘촘해요', 'Denser patrol drones', '哨戒ドローンが密になります', '巡逻无人机更密集', 'Drones de patrulla más densos', 'Drones de patrulha mais densos'],
  'sg.pat.line': ['스치며 돌아요. 실패는 없어요', 'Graze the lane. No failing here', '掠めて回るだけ。失敗はありません', '擦过即可,不会失败', 'Roza la ruta. Aquí no se falla', 'Roce a rota. Aqui não se falha'],
  'sg.goal.a': ['끝까지 버티며 구슬과 악수해요', 'Hold out and shake beads', '耐え抜いてビーズと握手', '坚持到底并与信标握手', 'Resiste y estrecha las balizas', 'Resista e aperte as balizas'],
  'sg.launch': ['출격', 'Launch', '出撃', '出击', 'Despegar', 'Decolar'],
  'sg.l.locked': ['비행은 판정 전에 닫혔어요 · {t}', 'Flights closed before the tally · {t}', '判定前で飛行は閉じました · {t}', '判定前飞行已关闭 · {t}', 'Vuelos cerrados antes del recuento · {t}', 'Voos fechados antes da apuração · {t}'],
  'sg.l.limit': ['오늘 비행은 다 했어요', 'Flights used up for today', '今日の飛行は使い切りました', '今天的飞行已用完', 'Vuelos de hoy agotados', 'Voos de hoje esgotados'],
  'sg.l.closed': ['판정이 끝났어요', 'The tally is closed', '判定が終わりました', '判定已结束', 'El recuento ha terminado', 'A apuração terminou'],
  'sg.l.lockin': ['비행은 {t} 뒤 닫혀요', 'Flights close in {t}', '飛行は{t}後に閉じます', '飞行将在{t}后关闭', 'Los vuelos cierran en {t}', 'Os voos fecham em {t}'],
  'sg.l.mock': ['모의 공성 · 점수는 없어요', 'Drill · no points', '模擬戦 · 得点なし', '模拟战 · 不计分', 'Simulacro · sin puntos', 'Simulado · sem pontos'],
  'sg.res.a': ['돌파 성공', 'Breach clear', '突破成功', '突破成功', 'Brecha lograda', 'Brecha concluída'],
  'sg.res.d': ['순찰 완료', 'Patrol done', '巡回完了', '巡逻完成', 'Patrulla hecha', 'Patrulha feita'],
  'sg.res.fail': ['캡슐 회수', 'Capsule recovered', 'カプセル回収', '舱体回收', 'Cápsula recuperada', 'Cápsula recuperada'],
  'sg.res.pts': ['성채전 점수 +{n}', 'Siege points +{n}', '砦戦ポイント +{n}', '堡垒战积分 +{n}', 'Puntos de asedio +{n}', 'Pontos de cerco +{n}'],
  'sg.res.cap': ['하루 한도에 닿았어요', 'Daily cap reached', '1日の上限に達しました', '已达每日上限', 'Tope diario alcanzado', 'Limite diário atingido'],
  'sg.res.zero': ['이번엔 점수가 없어요', 'No points this time', '今回は得点なし', '这次没有积分', 'Sin puntos esta vez', 'Sem pontos desta vez'],
  'sg.res.again': ['다시', 'Again', 'もう一度', '再来', 'Otra vez', 'De novo'],
  'sg.res.back': ['연합전', 'War', '連合戦', '联盟战', 'Guerra', 'Guerra'],
  'sg.res.bad': ['이 비행은 기록되지 않았어요', 'This flight was not recorded', 'この飛行は記録されませんでした', '这次飞行未被记录', 'Este vuelo no se registró', 'Este voo não foi registrado'],
  'sg.stock.t': ['비축', 'Stock', '備蓄', '储备', 'Reserva', 'Reserva'],
  'sg.stock.x': ['40 = 1점 · 오늘 {n}/{m}점', '40 = 1 pt · today {n}/{m}', '40 = 1点 · 今日 {n}/{m}点', '40 = 1分 · 今天 {n}/{m}分', '40 = 1 pto · hoy {n}/{m}', '40 = 1 pt · hoje {n}/{m}'],
  'sg.stock.full': ['오늘 한도에 닿았어요', 'Today\'s cap is reached', '今日の上限です', '今天已达上限', 'Tope de hoy alcanzado', 'Limite de hoje atingido'],
  'sg.stock.no': ['성채전이 열려 있을 때만 해요', 'Only while the siege is on', '砦戦の間だけです', '仅在堡垒战期间', 'Solo durante el asedio', 'Só durante o cerco'],
  'sg.vote.t': ['이번 주 목표', 'This week\'s target', '今週の目標', '本周目标', 'Objetivo de la semana', 'Alvo da semana'],
  'sg.vote.auto': ['자동 목표예요', 'Automatic target', '自動で決まった目標', '自动目标', 'Objetivo automático', 'Alvo automático'],
  'sg.vote.need': ['지난 성채전에 3점 이상 내면 한 표를 낼 수 있어요', 'Score 3+ in the last siege to cast a vote', '前回の砦戦で3点以上取ると一票入れられます', '上次堡垒战得3分以上即可投票', 'Con 3+ puntos el asedio pasado puedes votar', 'Com 3+ pontos no cerco passado você vota'],
  'sg.vote.pick': ['이곳으로 선포', 'Claim this one', 'ここを宣言', '宣告这里', 'Declarar este', 'Declarar este'],
  'sg.vote.mine': ['내 한 표', 'My vote', '私の一票', '我的一票', 'Mi voto', 'Meu voto'],
  'sg.vote.clear': ['표 거두기', 'Withdraw', '取り下げる', '撤回', 'Retirar', 'Retirar'],
  'sg.vote.done': ['한 표를 냈어요', 'Vote cast', '一票を入れました', '已投票', 'Voto emitido', 'Voto registrado'],
  'sg.fort.x': ['합금 60 = 수비대 +1 · 이번 주 {n}/{m}', 'Alloy 60 = garrison +1 · {n}/{m} this week', '合金60 = 守備隊+1 · 今週 {n}/{m}', '合金60 = 守军+1 · 本周 {n}/{m}', 'Aleación 60 = guarnición +1 · {n}/{m}', 'Liga 60 = guarnição +1 · {n}/{m}'],
  'sg.fort.do': ['보강하기', 'Fortify', '補強する', '加固', 'Reforzar', 'Reforçar'],
  'sg.fort.ok': ['수비대가 늘었어요', 'Garrison grown', '守備隊が増えました', '守军增加了', 'Guarnición aumentada', 'Guarnição aumentada'],
  'sg.last.t': ['지난 주말', 'Last weekend', '先週末', '上周末', 'Fin de semana pasado', 'Fim de semana passado'],
  'sg.last.pts': ['내 점수 {n}', 'My points {n}', '私の得点 {n}', '我的积分 {n}', 'Mis puntos {n}', 'Meus pontos {n}'],
  'sg.last.pod': ['포드 받기 ×{n}', 'Claim pods ×{n}', 'ポッドを受け取る ×{n}', '领取补给舱 ×{n}', 'Recoger cápsulas ×{n}', 'Receber cápsulas ×{n}'],
  'sg.last.ok': ['확인', 'OK', '確認', '确定', 'Vale', 'OK'],
  'sg.k.takes': ['이어받았다', 'Taken over', '引き継いだ', '接下了', 'Asumido', 'Assumido'],
  'sg.k.holds': ['지켰다', 'Held', '守った', '守住了', 'Mantenido', 'Mantido'],
  'sg.k.loses': ['넘겨줬다', 'Handed over', '譲った', '交出了', 'Cedido', 'Cedido'],
  'sg.k.other': ['그대로', 'Unchanged', 'そのまま', '不变', 'Sin cambios', 'Sem mudança'],
  'sg.k.flip': ['주인이 바뀌었다', 'Changed hands', '持ち主が変わった', '易主', 'Cambió de manos', 'Mudou de mãos'],
  'sg.skip': ['탭하면 건너뛰어요', 'Tap to skip', 'タップでスキップ', '点按跳过', 'Toca para saltar', 'Toque para pular'],
  'sg.live.unseen': ['지난 주말 결과가 와 있어요', 'Last weekend\'s result is in', '先週末の結果が届いています', '上周末的结果已到', 'Ya llegó el resultado del fin de semana', 'O resultado do fim de semana chegou'],
  'sg.live.siege': ['성채전 진행 중 · {name}', 'Keep Siege on · {name}', '砦戦の最中 · {name}', '堡垒战进行中 · {name}', 'Asedio en curso · {name}', 'Cerco em curso · {name}'],
  'sg.live.peace': ['성채전까지 {t}', 'Keep Siege in {t}', '砦戦まで{t}', '距堡垒战{t}', 'Asedio en {t}', 'Cerco em {t}'],
  'sg.obj.a': ['마지막 라운드에 성채를 쥐고 있으면 이겨요', 'Hold the Keep when the last round ends', '最終ラウンドに砦を握っていれば勝ち', '最后一轮仍握着堡垒就赢', 'Gana quien tenga el fortín al final', 'Vence quem tiver o forte ao final'],
  'sg.obj.d': ['마지막 라운드까지 성채를 지켜요', 'Hold the Keep through the last round', '最終ラウンドまで砦を守ろう', '守住堡垒直到最后一轮', 'Mantén el fortín hasta el final', 'Mantenha o forte até o fim'],
  'sg.leave': ['지금 나가면 점수는 0이에요.', 'Leaving now scores 0.', '今やめると得点は0です。', '现在退出积分为0。', 'Si sales ahora, 0 puntos.', 'Se sair agora, 0 pontos.'],
  'sg.end.pts': ['성채전 점수 +{n}', 'Siege points +{n}', '砦戦ポイント +{n}', '堡垒战积分 +{n}', 'Puntos de asedio +{n}', 'Pontos de cerco +{n}'],
  'sg.end.aw': ['성채 노드를 쥐고 끝냈어요', 'You ended holding the Keep node', '砦ノードを握って終えました', '最后握住了堡垒节点', 'Acabaste con el nodo del fortín', 'Você terminou com o nó do forte'],
  'sg.end.al': ['이번 판은 성채에 닿지 못했어요', 'This game missed the Keep', '今回は砦に届きませんでした', '这局没能触及堡垒', 'Esta partida no llegó al fortín', 'Esta partida não chegou ao forte'],
  'sg.end.dw': ['성채 노드를 지켜 냈어요', 'You held the Keep node', '砦ノードを守り抜きました', '守住了堡垒节点', 'Mantuviste el nodo del fortín', 'Você manteve o nó do forte'],
  'sg.end.dl': ['이번 판은 성채 노드를 내줬어요', 'This game gave up the Keep node', '今回は砦ノードを譲りました', '这局让出了堡垒节点', 'Esta partida cedió el nodo', 'Esta partida cedeu o nó do forte'],
  'sg.end.drill': ['모의 공성 · 점수는 없어요', 'Drill · no points', '模擬戦 · 得点なし', '模拟战 · 不计分', 'Simulacro · sin puntos', 'Simulado · sem pontos'],
  'sg.end.cap': ['오늘 한도에 닿았어요', 'Daily cap reached', '1日の上限に達しました', '已达每日上限', 'Tope diario alcanzado', 'Limite diário atingido'],
  'sg.end.none': ['기록하지 못했어요', 'Could not be recorded', '記録できませんでした', '未能记录', 'No se pudo registrar', 'Não foi possível registrar'],
  'sg.why.taken': ['성채를 이어받았어요', 'Took over the Keep', '砦を引き継ぎました', '接下了堡垒', 'Asumiste el fortín', 'Você assumiu o forte'],
  'sg.why.held': ['성채를 지켜 냈어요', 'Held the Keep', '砦を守り抜きました', '守住了堡垒', 'Mantuviste el fortín', 'Você manteve o forte'],
  'sg.why.repelled': ['함대를 모두 잃었어요', 'All ships lost', '艦隊をすべて失いました', '舰队全部损失', 'Toda la flota perdida', 'Toda a frota perdida'],
  'sg.r.limit': ['오늘 한도에 닿았어요', 'Today\'s limit is reached', '今日の上限です', '今天已达上限', 'Tope de hoy alcanzado', 'Limite de hoje atingido'],
  'sg.r.closed': ['판정이 끝났어요', 'The tally is closed', '判定が終わりました', '判定已结束', 'El recuento ha terminado', 'A apuração terminou'],
  'sg.r.locked': ['비행은 지금 닫혀 있어요', 'Flights are closed now', '今は飛行できません', '飞行暂时关闭', 'Los vuelos están cerrados', 'Os voos estão fechados'],
  'sg.r.clock': ['시계를 확인해 주세요', 'Please check your clock', '時計を確認してください', '请检查你的时钟', 'Revisa tu reloj', 'Confira o seu relógio'],
  'sg.r.short': ['자원이 모자라요', 'Not enough resources', '資源が足りません', '资源不足', 'Faltan recursos', 'Faltam recursos'],
  'sg.r.cap': ['더는 못 해요', 'No more room', 'これ以上はできません', '已无法继续', 'No cabe más', 'Não cabe mais'],
  'sg.r.x': ['지금은 안 돼요', 'Not possible now', '今はできません', '现在不行', 'Ahora no es posible', 'Agora não é possível'],
  'sg.nopl': ['소속을 먼저 골라요', 'Choose a bloc first', 'まず所属を選ぼう', '请先选择联盟', 'Elige primero un bloque', 'Escolha um bloco primeiro'],
  'sg.sheet.close': ['닫기', 'Close', '閉じる', '关闭', 'Cerrar', 'Fechar'],
  'sg.spec.take': ['{keep} — 주인이 바뀌었어요', '{keep} — changed hands', '{keep} — 持ち主が変わりました', '{keep} — 易主', '{keep} — cambió de manos', '{keep} — mudou de mãos'],
  'sg.sv': ['모두의 전황', 'Shared front', 'みんなの戦況', '共享战况', 'Frente compartido', 'Cenário compartilhado'],
  'sg.net.off': ['연결 대기', 'Waiting for link', '接続待ち', '等待连接', 'Esperando enlace', 'Aguardando link'],
  'sg.net.out': ['올리는 중 {n}', 'Sending {n}', '送信中 {n}', '上传中 {n}', 'Enviando {n}', 'Enviando {n}'],
  'sg.stale': ['어제 소식', 'Yesterday\'s news', '昨日の知らせ', '昨天的消息', 'Noticias de ayer', 'Notícias de ontem'],
  'sg.news.light': ['빛이 오는 중 · {n}분', 'Light on its way · {n} min', '光が届くまで · {n}分', '光正在赶来 · {n}分钟', 'La luz viene · {n} min', 'A luz vem · {n} min'],
  'sg.news.post': ['증인 우편으로 오는 중', 'Coming by witness post', '証人便で到着中', '正随证人邮件而来', 'Llega por correo de testigo', 'Chega pelo correio de testemunha'],
  'sg.news.changed': ['취소 전문 도착 — 어제의 소식이 바뀌었어요', 'A cancelling cable arrived — yesterday\'s news changed', '取消電文が届きました — 昨日の知らせが変わりました', '取消电文已到 — 昨天的消息有变', 'Llegó un cable de anulación: las noticias de ayer cambiaron', 'Chegou um cabo de cancelamento: as notícias de ontem mudaram'],
  'sg.last.got': ['받았어요', 'Received', '受け取り済み', '已领取', 'Recibido', 'Recebido'],
  'sg.last.pod0': ['포드 받기', 'Claim pods', 'ポッドを受け取る', '领取补给舱', 'Recoger cápsulas', 'Receber cápsulas'],
  'sg.preset.ok': ['방어진을 정했어요', 'Defence set', '防御陣を決めました', '已设定防御阵', 'Defensa fijada', 'Defesa definida'],
  'sg.keeper.of': ['성채지기 · {name}', 'Keeper · {name}', '砦守 · {name}', '守堡人 · {name}', 'Guardián · {name}', 'Guardião · {name}'],
  'sg.dshare': ['오늘의 몫 받기 ×{n}', 'Claim today\'s share ×{n}', '今日の分を受け取る ×{n}', '领取今日份额 ×{n}', 'Recoger la parte de hoy ×{n}', 'Receber a parte de hoje ×{n}'],
  'wr.why.taken': ['성채를 이어받았어요', 'Took over the Keep', '砦を引き継ぎました', '接下了堡垒', 'Asumiste el fortín', 'Você assumiu o forte'],
  'wr.why.held': ['성채를 지켜 냈어요', 'Held the Keep', '砦を守り抜きました', '守住了堡垒', 'Mantuviste el fortín', 'Você manteve o forte'],
  'wr.why.repelled': ['함대를 모두 잃었어요', 'All ships lost', '艦隊をすべて失いました', '舰队全部损失', 'Toda la flota perdida', 'Toda a frota perdida']
};
(function(){
  const LG = ['ko', 'en', 'ja', 'zh', 'es', 'pt'], out = {};
  LG.forEach(l => { out[l] = {}; });
  Object.keys(ST).forEach(k => ST[k].forEach((s, i) => { out[LG[i]][k] = s; }));
  SZF.i18n.add(out);
  SZF.siegeUI_keys = Object.keys(ST);
})();

/* ───────── 작은 도구 ───────── */
const T = (k, v) => SZF.t(k, v);
const Lx = o => SZF.L(o);
const icon = (n, s, c) => SZF.icon(n, s, c);
const emblem = (b, s) => (b ? SZF.emblem(b, s) : SZF.emblem('none', s));
const hexOf = b => SZF.blocHex(b || 'none');
const sfx = n => { try{ SZF.audio && SZF.audio.sfx && SZF.audio.sfx(n); }catch(_){} };
const safe = (fn, d) => { try{ return fn(); }catch(e){ console.error(e); return d; } };
const calm = () => !!ui.calm;
const wait = ms => new Promise(r => setTimeout(r, ms));
function rgbOf(hex){ const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ''); return m ? parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16) : '137,149,179'; }
const KEEPS = () => (SZF.data && SZF.data.KEEPS) || {};
const keepName = sec => { const k = KEEPS()['k' + sec]; return k ? Lx(k.name) : ('k' + sec); };
const blocName = b => { const B = SZF.data && SZF.data.BLOCS && SZF.data.BLOCS[b]; return B ? Lx(B.name) : T('sg.neutral'); };
const fmtN = n => (SZF.fmt ? SZF.fmt(n) : String(n));
const S = () => SZF.save.get();
const NET = () => SZF.siegeNet || null;       // 호출 때마다 찾는다(시험·검수가 통신 모듈을 갈아 끼운다)
const isSv = v => v && v.mode === 'sv';
/* 서버·로컬 어느 쪽이 돌려준 실패든 한 줄로: 서버 코드(error)가 있으면 그 나라 말 문구, 없으면 기기 규칙의 사유(reason) */
function reasonText(r, allowed){
  const n = NET();
  if(r && r.error && n){ try{ const t = n.err.text(r.error, SZF.lang); if(t) return t; }catch(_){} }
  const rs = r && r.reason;
  return T('sg.r.' + ((allowed || ['limit', 'closed', 'locked', 'clock', 'short', 'cap']).indexOf(rs) >= 0 ? rs : 'x'));
}

/* ───────── 이음매: 지금 화면이 읽는 세계 ───────── */
// SEAM: 서버 뷰가 생기면 이 한 함수만 서버 값으로 바꾼다(주의 방식 sg.pt[주].m 이 'sv' 인 주).
let memo = { at: 0, v: null };
function vm(fresh){
  const now = Date.now();
  if(!fresh && memo.v && now - memo.at < 400) return memo.v;
  memo = { at: now, v: SZF.siege.viewModel() };
  return memo.v;
}
const flush = () => { memo.at = 0; };

function fmtT(ms){
  ms = Math.max(0, ms);
  const m = Math.floor(ms / 60000), hh = Math.floor(m / 60), d = Math.floor(hh / 24);
  if(d > 0) return T('sg.t.dh', { d, h: hh - d * 24 });
  if(hh > 0) return T('sg.t.h', { h: hh });
  if(m > 0) return T('sg.t.m', { m });
  return T('sg.t.lt');
}

/* ───────── 경계 타이머 (하나뿐) ───────── */
let timerId = 0, lastCal = '', lastWeek = -1, lastHide = false, lastLock = false, armedFor = 0;
const timerState = () => ({ armed: !!timerId, at: armedFor });
function boundaries(week){
  const K = Zs.K, ws = Zs.weekStartMs(week);
  return [ws + K.SIEGE_FROM_MS, ws + K.HIDE_FROM_MS, ws + K.JUDGE_MS - K.FLIGHT_LOCK_MS, ws + K.JUDGE_MS, ws + K.WEEK_MS];
}
function nextBoundary(now){
  const w = Zs.phaseAt(now).week;
  const all = boundaries(w).concat(boundaries(w + 1));
  for(let i = 0; i < all.length; i++) if(all[i] > now) return all[i];
  return now + 3600000;
}
function arm(){
  clearTimeout(timerId); timerId = 0;
  const now = SZF.now();
  const nb = nextBoundary(now);
  // 카운트다운 글자가 화면에 있을 때는 1분마다도 깨어난다(한 번에 타이머는 하나)
  const needMin = ui.tabs.current() === 'war' || !!tickText.size;
  const delay = Math.max(250, Math.min(nb - now + 40, needMin ? 60000 : 2147000000, 2147000000));
  armedFor = now + delay;
  timerId = setTimeout(onTimer, delay);
}
function onTimer(){
  timerId = 0;
  refresh('timer');
}
const tickText = new Set();   // 카운트다운 글자 칸(화면에서 사라지면 걸러낸다)
function refresh(why){
  flush();
  syncWatch();
  const before = lastCal + '|' + lastWeek + '|' + lastHide + '|' + lastLock;
  const r = safe(() => api.tick(), null);
  const v = vm(true);
  lastCal = v.cal; lastWeek = v.week; lastHide = !!v.hideNumbers; lastLock = !!v.flightOk;
  const changed = before !== lastCal + '|' + lastWeek + '|' + lastHide + '|' + lastLock;
  tickText.forEach(fn => { if(!fn()) tickText.delete(fn); });
  if(changed || why === 'visible'){
    if(!activeFleet && ui.tabs.current() === 'war') ui.tabs.rerender();
    if(ui.tabs.current() === 'map' && SZF.stage && SZF.stage.refresh) safe(() => SZF.stage.refresh());
    if(SZF.flow && SZF.flow.refreshLive) safe(() => SZF.flow.refreshLive());
  }
  arm();
  return r;
}

/* ───────── 공유 세계: 전황 부르기(20초에 한 번, 화면이 보이는 동안만) ───────── */
// 연합전 탭·은하 지도가 보이고 탭이 보일 때만 켠다. 제목 화면·다른 탭에서는 통신이 없다(저장해 둔 마지막 전황만 읽는다).
// 함대전·비행 화면이 위에 떠 있는 동안에도 켜 둔다 — 껐다 켜면 내 판을 끝내자마자 전황을 다시 부르게 된다(내 행동 뒤에는 부르지 않는다).
let watchOn = false, watchNet = null, watchMode = '';
/* 이 저장에서 성채전이 뜻을 가지는가: 소속이 있고 연합전 탭이 열려 있다(50-war 의 warLocked 와 같은 조건 — 미션 m03 별). 새 저장·소속만 고른 저장은 서버를 부르지 않는다 */
const warOpen = () => safe(() => SZF.econ.stars('m03') > 0, false);
/* 지도에서 감시를 시작할 때 '조용한가': 제목·시트·전체 화면·함대전·비행이 위에 있으면 조용하지 않다 */
const mapBusy = () => activeFleet || FLYING || !!D.querySelector('.szf-layer.screen, .szf-layer.sheet, .szf-fl-ifr');
/* 반환: false | 'war' | 'map' (켜야 하면 어느 탭인가) */
function wantWatch(){
  const t = ui.tabs.current();
  if((t !== 'war' && t !== 'map') || D.hidden || !NET()) return false;
  if(!warOpen()) return false;
  const w = vm();
  if(!w.ok || !w.joinable) return false;
  const rec = S().sg.pt[w.week];
  return (rec && rec.m === 'lo') ? false : t;      // 기기 방식으로 잠긴 주는 서버를 보지 않는다
}
function syncWatch(){
  const n = NET();
  if(!n || typeof n.watch !== 'function') return;
  if(watchNet && watchNet !== n){ try{ watchNet.watch(false); }catch(_){} watchOn = false; watchMode = ''; }     // 통신 모듈이 갈아 끼워졌다(검수·시험) — 새 것에 다시 건다
  watchNet = n;
  const want = wantWatch(), on = !!want, mode = want || '';
  if(on === watchOn && mode === watchMode) return;
  watchOn = on; watchMode = mode;
  /* 연합전 탭은 카드를 보고 있으니 바로, 지도는 조용해진 지 3초 뒤에 첫 전황(처음 한 번만 — 시작한 뒤에는 바로) */
  try{ n.watch(on, mode === 'map' ? { after: 3000, busy: mapBusy } : {}); }catch(e){ console.error(e); }
}
/* 먼 성채의 소식이 지난번에 본 것과 달라졌으면 한 줄(점수·벌칙 없음) */
const seenKeep = {};
function noteNews(v){
  let changed = false;
  v.keeps.forEach(k => {
    const p = seenKeep[k.sec];
    if(p && p.w === v.week && (p.late) && !(k.pending || k.fresh === false) && p.owner !== k.owner) changed = true;
    seenKeep[k.sec] = { w: v.week, owner: k.owner, late: !!(k.pending || k.fresh === false) };
  });
  if(changed) ui.toast({ icon: 'clock', text: T('sg.news.changed') });
}
const specSeen = new Set();
let netSig = '';
let lostAt = 0;
function onNet(e){
  if(!e) return;
  if(e.kind === 'err' && (e.code === 'closed' || e.code === 'ambiguous') && Date.now() - lostAt > 30000){
    lostAt = Date.now();
    ui.toast({ icon: 'info', text: T('sg.lost'), ms: 6500 });
  }
  flush();
  const v = vm(true);
  if(!v.ok) return;
  if(e.kind === 'view' && isSv(v)){
    noteNews(v);
    // 서버가 막 판정한 주말: 기기 판정이 없으니 전황이 오면 연출을 건다(10분 안, 한 번만)
    const at = v.last.judgedAt, n = NET();
    if(v.last.unseen && at && n && n.serverNow() - at < 600000 && !D.hidden && !specSeen.has(v.last.week)){ specSeen.add(v.last.week); scheduleSpectacle(); }
  }
  repaintCards();
  const sg = sig();
  if(sg !== netSig){
    netSig = sg;
    if(ui.tabs.current() === 'map' && SZF.stage && SZF.stage.refresh) safe(() => SZF.stage.refresh());
    if(SZF.flow && SZF.flow.refreshLive) safe(() => SZF.flow.refreshLive());
  }
}

/* ───────── tick(부팅·1분 간격이 부른다) — 판정이 새로 났으면 연출 ───────── */
let specPending = 0;
function tick(){
  const r = SZF.siege.tick();
  if(r && r.judged && r.judged.length){
    flush();
    const v = vm(true);
    const age = SZF.now() - Zs.judgeMs(v.last.week);
    if(v.last.unseen && age >= 0 && age < 600000 && !D.hidden) scheduleSpectacle();
  }
  return r;
}
function scheduleSpectacle(){
  if(specPending) return;
  specPending = 1;
  setTimeout(async () => {
    specPending = 0;
    if(D.hidden || activeFleet || FLYING) return;
    await spectacle();
    openLast();
  }, 400);
}

/* ───────── 화면: 성채전 카드 ───────── */
let activeFleet = false, FLYING = false;
const NXT = {
  stock: { ic: 'prp', k: 'sg.go.stock' }, flight: { ic: 'launch', k: null }, fleet: { ic: 'war', k: 'sg.go.fleet' },
  vote: { ic: 'flag', k: 'sg.go.vote' }, fort: { ic: 'shield', k: 'sg.go.fort' }, drill: { ic: 'war', k: 'sg.go.drill' }
};
function focusKeep(v){
  return v.keeps.find(k => k.target) || v.keeps.find(k => k.mine) || null;
}
function scoreBlock(v){
  const k = focusKeep(v);
  const box = h('div', { class: 'sg-sc' });
  if(!k || v.cal !== 'siege') return null;
  if(k.ours === null) return null;
  const sv = isSv(v);
  // 서버 방식: 가림은 서버가 정한다(남의 숫자가 null) — 일요일 낮 가림 시각을 기기가 따로 세지 않는다
  const hid = sv ? !!(k.hidden || k.theirs === null) : v.hideNumbers;
  const stale = sv && !hid && k.fresh === false;
  const atk = k.target;
  const tot = (k.ours | 0) + (k.theirs | 0);
  let pct = hid ? (k.ahead === null && sv ? 50 : (k.ahead ? 72 : 28)) : (tot > 0 ? Math.max(6, Math.min(94, Math.round(100 * k.ours / tot))) : 50);
  const txt = hid ? T('sg.sc.hid', { our: k.ours }) : (atk ? Lx(SZF.data.SIEGE_BORA.score).replace('{our}', k.ours).replace('{def}', k.theirs) : T('sg.sc.def', { our: k.ours, atk: k.theirs }));
  const gp = h('span', { class: 'gp' });
  if(stale){ gp.className = 'gp stale'; gp.innerHTML = icon('clock', 12) + '<span></span>'; gp.lastChild.textContent = T('sg.stale'); }   // 먼 성채의 남의 숫자는 어제까지의 것 — 모자란 점수를 말하지 않는다
  else gp.textContent = (hid && sv && k.ahead === null) ? '' : (k.ahead ? T('sg.ahead') : (hid ? T('sg.behind') : Lx(SZF.data.SIEGE_BORA.gap).replace('{n}', k.gap)));
  box.append(h('div', { class: 'sg-bar' + (k.ahead === null && sv ? '' : (k.ahead ? ' up' : ' dn')) }, h('i', { style: { width: pct + '%' } })),
    h('div', { class: 'sg-st' }, h('b', { class: 'szf-num', text: txt }), gp));
  return box;
}
/* 성채 줄의 글 맞추기 — 규칙: 성채 이름은 자르지 않는다. 표지는 통째로 보이거나 그림만 보인다(생략 부호 없음).
   폭은 그린 뒤에야 알 수 있어 그린 다음에 맞춘다: ① 표지를 그림만 ② 오른쪽 글을 두 줄로 ③ 화살표를 뺀다 ④ 이름 글자를 조금 줄인다 — 이름이 다 보일 때까지 한 단계씩 */
function fitRow(row){
  const nm = row.querySelector('.sg-nm'), tag = row.querySelector('.sg-tag');
  if(!nm || !nm.offsetWidth) return false;
  row.classList.remove('wrap', 'nogo', 'sm'); if(tag) tag.classList.remove('ic');
  const over = () => nm.scrollWidth > nm.clientWidth + 0.5;
  if(over() && tag) tag.classList.add('ic');
  if(over()) row.classList.add('wrap');
  if(over()) row.classList.add('nogo');
  if(over()) row.classList.add('sm');
  return true;
}
function fitSoon(el, n){
  n = n || 0;
  requestAnimationFrame(() => {
    let ok = true;
    el.querySelectorAll('.sg-row').forEach(r => { if(!fitRow(r)) ok = false; });
    if(!ok && n < 30 && el.isConnected !== false) fitSoon(el, n + 1);
  });
}
const fitAll = () => D.querySelectorAll('.sg-rows').forEach(el => fitSoon(el));
function keepRow(k, v){
  const col = hexOf(k.owner), nm = k.name ? Lx(k.name) : ('k' + k.sec);
  const tgt = k.target && !(v.cal === 'judged' && k.mine);   // 판정이 끝나고 이미 이어받은 성채는 '목표' 딱지를 떼고 우리 것으로 보인다
  const hot = v.cal === 'siege' && (k.target || k.mine);
  const row = h('button', { class: 'sg-row' + (tgt ? ' tg' : '') + (k.mine ? ' mi' : '') + (hot ? ' hot' : ''), 'aria-label': nm + ' · ' + blocName(k.owner), style: { '--c': col, '--cr': rgbOf(col) } });
  const tag = tgt ? '<i class="sg-tag" title="' + T('sg.target') + '" aria-label="' + T('sg.target') + '">' + icon('flag', 12) + '<span>' + T('sg.target') + '</span></i>' : (k.mine ? '<i class="sg-tag mi" title="' + T('sg.mine') + '" aria-label="' + T('sg.mine') + '">' + icon('shield', 12) + '<span>' + T('sg.mine') + '</span></i>' : '');
  let right = k.owner ? (k.weeks > 0 ? T('sg.wk.s', { n: k.weeks }) : '') : T('sg.neutral');
  const late = isSv(v) && !!k.pending;
  if(late) right = newsText(k, v);          // 서버가 '아직 빛이 안 왔다'고 표시한 성채
  row.innerHTML = '<span class="sg-em">' + emblem(k.owner, 26) + '</span><span class="sg-nm"><b>' + nm.replace(/</g, '&lt;') + '</b>' + tag + '</span><span class="sg-wk szf-num">' + right + '</span><span class="sg-go">' + icon('next', 16) + '</span>';
  if(late) row.classList.add('late');
  press(row, () => openKeep(k.sec));
  return row;
}
/* 빛이 오는 중: 서버가 pending 으로 표시한 성채만. 남은 분은 판정(서버 시각)에서 최대 10분을 뺀 상한 — 섹터 5 는 빛이 아니라 증인 우편이다 */
function newsText(k, v){
  if(k.sec === 5) return T('sg.news.post');
  const n = NET(), at = v.last && v.last.judgedAt, so = n ? n.serverNow() : SZF.now();
  const left = at ? 600000 - (so - at) : 600000;
  return T('sg.news.light', { n: Math.max(1, Math.min(10, Math.ceil(left / 60000))) });
}
function chip(ic, text, cls){ return h('span', { class: 'szf-chip sg-chip' + (cls ? ' ' + cls : ''), html: icon(ic, 14) + '<span></span>' }); }
function mkChip(ic, text, full){ const c = chip(ic); c.querySelector('span').textContent = text; if(full) c.classList.add('full'); return c; }

function bigBtn(v){
  const b = h('button', { class: 'szf-btn pri big sg-big' });
  const set = (icn, label, dis, sub) => { b.innerHTML = icon(icn, 20) + '<span class="lb"></span>'; b.querySelector('.lb').textContent = label; if(dis) b.disabled = true; if(sub){ b.append(h('em', { class: 'sub', text: sub })); } };
  const nx = v.next || { kind: 'none' };
  if(v.last.unseen && v.cal !== 'siege'){ set('flag', T('sg.go.last')); press(b, () => openLast()); return b; }
  if(nx.kind === 'none'){
    /* 판정 뒤: 머리글이 이미 '판정이 끝났어요' 라고 말한다 — 같은 말을 죽은 단추로 되풀이하지 않고 결과를 다시 볼 길을 준다 */
    if(v.cal === 'judged' && v.last && v.last.week >= 0){ set('flag', T('sg.go.last')); b.classList.remove('pri'); press(b, () => openLast()); return b; }
    const lab =v.cal === 'siege' ? (v.flightOk || (v.points.today < v.points.caps.day) ? T('sg.go.done') : T('sg.go.wait')) : (v.cal === 'judged' ? T('sg.go.closed') : T('sg.go.novote'));
    set('check', lab, true); b.classList.remove('pri'); return b;
  }
  if(nx.kind === 'flight'){ set('launch', T('sg.go.' + nx.side)); press(b, () => openLaunch(nx.side, nx.sec)); return b; }
  const def = NXT[nx.kind];
  set(def.ic, T(def.k) + (nx.kind === 'stock' ? ' +' + Math.floor(nx.units / Zs.K.PTS.stockUnits) : ''));
  press(b, () => {
    if(nx.kind === 'stock') openStock();
    else if(nx.kind === 'fleet') startFleet(nx.side, nx.sec);
    else if(nx.kind === 'vote') openVote();
    else if(nx.kind === 'fort') openFort(nx.sec);
    else if(nx.kind === 'drill') startFleet(nx.side, nx.sec);
  });
  return b;
}

/* 카드(들)를 새 전황으로 다시 그린다. 탭 전체를 다시 그리지 않는다 — 스크롤·누르던 손이 그대로다 */
const cards = new Set();
function repaintCards(){ cards.forEach(fn => { try{ fn(); }catch(e){ console.error(e); } }); }

/* 머리의 작은 칩 하나(그림만): 켜짐 = 지구본, 연결이 없으면 흐린 지구본, 못 올린 판이 있으면 올림표와 개수. 서버 방식 주에만. 말은 aria-label 로 */
function netMark(w){
  const m = h('span', { class: 'sg-sv', role: 'img' });
  if(!isSv(w)){ m.hidden = true; return m; }
  const off = w.net.state === 'off' || w.net.stale, out = w.net.outbox | 0;
  m.className = 'sg-sv' + (off ? ' off' : '') + (out > 0 ? ' out' : '');
  m.innerHTML = icon(out > 0 && !off ? 'up' : 'globe', 14) + (out > 0 ? '<b class="szf-num"></b>' : '');
  if(out > 0) m.querySelector('b').textContent = String(out);
  m.setAttribute('aria-label', [T('sg.sv'), off ? T('sg.net.off') : '', out > 0 ? T('sg.net.out', { n: out }) : ''].filter(Boolean).join(' · '));
  return m;
}
// 처음으로 서버 방식이 된 기기에 한 번: 시트가 떠 있으면 가리지 않게 다음 그림 때로 미룬다
function showOpened(v){
  const n = NET();
  if(!n || !isSv(v) || !v.net.opened) return;
  const hs = ui.hosts && ui.hosts.sheets;
  if(hs && hs.children && hs.children.length) return;
  ui.toast({ icon: 'globe', cls: 'sg-opened', text: n.text('opened', SZF.lang) }); n.ackOpened();
}
// 시트가 열리면 이 한 줄은 바로 거둔다(시트의 마지막 선택지를 가리지 않게)
function sgSheet(o){ try{ document.querySelectorAll('.szf-toast.sg-opened').forEach(e => e.remove()); }catch(_){} return ui.sheet(o); }

function mountCard(wrap){
  const v = vm(true);
  if(!v.ok || !v.joinable) return false;
  wrap.classList.add('sg-on');
  const card = h('div', { class: 'szf-glass sg-card', 'data-ph': v.phase });
  // 머리: 위상 + 남은 시간 + 도구
  const head = h('div', { class: 'sg-hd' });
  const ph = h('span', { class: 'sg-ph ' + v.phase });
  const cd = h('span', { class: 'sg-cd szf-num' });
  let mark = netMark(v);
  const tools = h('span', { class: 'sg-tools' });
  const body = h('div', { class: 'sg-body' });
  const paint = () => {
    const w = vm();
    ph.innerHTML = icon(w.cal === 'siege' ? 'war' : (w.cal === 'judged' ? 'flag' : 'clock'), 14) + '<span></span>';
    ph.querySelector('span').textContent = w.phase === 'clock' ? T('sg.ph.clock') : T('sg.ph.' + w.cal);
    ph.className = 'sg-ph ' + w.phase;
    if(w.phase === 'clock') cd.textContent = '';
    else if(w.cal === 'judged') cd.textContent = T('sg.tally.in');
    else cd.textContent = T(w.cal === 'peace' ? 'sg.in' : 'sg.left', { t: fmtT(Math.max(0, w.nextAt - SZF.now())) });
    return card.isConnected;
  };
  head.append(ph, cd, mark, tools);
  card.append(head, body);
  const build = () => {
    const v = vm();
    paint();
    const nm = netMark(v); mark.replaceWith(nm); mark = nm;
    tools.innerHTML = '';
    if(v.points.weekPts > 0 && v.cal === 'siege'){
      const sb = h('button', { class: 'szf-ib sg-ib', 'aria-label': T('sg.share'), html: icon('share', 18) }); press(sb, share); tools.append(sb);
    }
    const cb = h('button', { class: 'szf-ib sg-ib', 'aria-label': T('sg.cal'), html: icon('cal', 18) }); press(cb, calendar); tools.append(cb);
    body.innerHTML = '';
    if(v.phase === 'clock'){
      body.append(h('p', { class: 'sg-note', text: T('sg.clock') }));
      if(v.canAcceptClock){ const ob = h('button', { class: 'szf-btn', text: T('sg.clock.ok') }); press(ob, () => { SZF.siege.acceptClock(); refresh('route'); }); body.append(ob); }
      return true;
    }
    const sb = scoreBlock(v);
    if(sb) body.append(sb);
    else if(v.cal !== 'siege' && v.cal !== 'judged' && v.target){
      body.append(h('p', { class: 'sg-note', html: icon('flag', 14) + '<span></span>' }));
      body.lastChild.querySelector('span').textContent = T('sg.target') + ' · ' + keepName(v.target);
    }
    const rows = h('div', { class: 'sg-rows' });
    v.keeps.forEach(k => rows.append(keepRow(k, v)));
    body.append(rows);
    // 칩 줄
    const chips = h('div', { class: 'sg-chips' });
    const P = v.points;
    if(v.cal === 'siege'){
      chips.append(mkChip('war', T('sg.chip.fleet', { n: P.fleet.n, m: P.fleet.max }), P.fleet.n >= P.fleet.max),
        mkChip('launch', T('sg.chip.flight', { n: P.flight.n, m: P.flight.max }), P.flight.n >= P.flight.max),
        mkChip('prp', T('sg.chip.stock', { n: P.stock.today, m: Zs.K.PTS.stockDay }), P.stock.room <= 0));
    } else {
      chips.append(mkChip('cb', T('sg.convoy', { n: P.convoy.pips })), mkChip('war', v.drill.done ? T('sg.drill.done') : T('sg.drill.chip'), v.drill.done));
      if(P.convoy.days){ const dots = h('span', { class: 'sg-pips', 'aria-hidden': 'true' }); P.convoy.days.forEach(b => dots.append(h('i', { class: b ? 'on' : '' }))); chips.append(dots); }
    }
    if(isSv(v) && v.net.guest.full) body.append(h('p', { class: 'sg-pot', text: v.net.guest.line }));      // 손님 몫이 찼으면 칩 줄 자리에 이 한 줄(줄을 더하지 않는다)
    else body.append(chips);
    body.append(bigBtn(v));
    // 줄 하나의 자리: 기기 안 세계는 그렇다고 말하고(1차), 서버 방식은 머리의 지구본이 그 말을 대신한다. 손님 몫이 찼을 때만 한 줄이 선다
    if(v.world === 'device') body.append(h('p', { class: 'sg-world', text: T('sg.world') }));
    showOpened(v);
    fitSoon(body);
    return true;
  };
  build();                    // 처음 그림은 아직 문서에 안 붙었어도 그린다
  // 탭이 바뀌는 동안 카드는 잠깐 문서 밖에 있을 수 있다 — 그때는 그리지 않고 남겨 둔다(가장 오래된 것부터 4장만 기억한다)
  const fill = () => { if(card.isConnected) build(); return true; };
  wrap.append(card);
  tickText.add(paint);
  cards.add(fill);
  while(cards.size > 4) cards.delete(cards.values().next().value);
  syncWatch();
  arm();
  return true;
}

/* ───────── 성채 시트 (행을 누르면) ───────── */
function openKeep(sec){
  const v0 = vm(true);
  const k0 = v0.keeps.find(x => x.sec === sec); if(!k0) return;
  const data = SZF.data, kd = KEEPS()['k' + sec];
  const sh = sgSheet({ cls: 'sg-sheet' });
  const art = h('div', { class: 'sg-art' });
  if(kd){ art.style.backgroundImage = 'url(' + data.full(kd.scene) + '),linear-gradient(180deg,' + data.scene(kd.scene).a + ',' + data.scene(kd.scene).b + ')'; }
  const xb = h('button', { class: 'szf-ib sg-x', 'aria-label': T('sg.sheet.close'), html: icon('close', 20) }); press(xb, () => sh.close());
  art.append(xb);
  const body = h('div', { class: 'sg-sb' });
  sh.body.append(art, body);
  const draw = () => {
    const v = vm(true), k = v.keeps.find(x => x.sec === sec) || k0;
    const col = hexOf(k.owner);
    art.innerHTML = ''; art.append(xb);
    art.append(h('div', { class: 'sg-an', style: { '--c': col } }, h('b', { class: 'szf-ttl', text: keepName(sec) }), h('span', { html: emblem(k.owner, 18) + '<i></i>' })));
    art.querySelector('.sg-an span i').textContent = k.owner ? blocName(k.owner) : T('sg.neutral');
    body.innerHTML = '';
    const info = h('div', { class: 'sg-info' });
    info.append(h('span', { class: 'szf-chip', html: icon('shield', 14) + '<b class="szf-num">' + T('sg.garr', { n: k.garrison + (k.fort || 0) }).replace(/</g, '') + '</b>' }));
    if(k.owner && k.weeks > 0) info.append(h('span', { class: 'szf-chip', html: icon('clock', 14) + '<b class="szf-num">' + T('sg.weeks', { n: k.weeks }) + '</b>' }));
    if(isSv(v)){
      // 닉네임은 남이 정한 글이라 textContent 로만 넣는다
      if(k.keeperMe || k.keeperName){
        const kc = h('span', { class: 'szf-chip', html: icon('users', 14) + '<b class="szf-num"></b>' });
        kc.querySelector('b').textContent = T('sg.keeper') + ' · ' + (k.keeperMe ? T('sg.you') : k.keeperName);
        info.append(kc);
      }
      if(k.pending) info.append(h('span', { class: 'szf-chip sg-news', html: icon('clock', 14) + '<b class="szf-num"></b>' })), info.lastChild.querySelector('b').textContent = newsText(k, v);
    } else if(k.mine) info.append(h('span', { class: 'szf-chip', html: icon('users', 14) + '<b class="szf-num">' + T('sg.keeper') + ' · ' + T('sg.you') + '</b>' }));
    body.append(info);
    if(k.ours !== null){ const sb = scoreBlock(Object.assign({}, v, { keeps: [k] })); if(sb) body.append(sb); }
    if(isSv(v) && k.canPreset){
      // 성채지기에게만: 다음 공격이 맞을 방어진을 서버에 고른다(셋 중 하나, 이름과 한 줄)
      const pk = h('div', { class: 'sg-pk', role: 'radiogroup', 'aria-label': T('sg.preset') });
      (SZF.data.PRESETS || []).forEach(pr => {
        const on = k.preset === pr.id;
        const b = h('button', { class: 'sg-po' + (on ? ' on' : ''), role: 'radio', 'aria-checked': on ? 'true' : 'false', html: icon('shield', 18) + '<span class="tx"><b></b><em></em></span>' + (on ? icon('check', 18) : '') });
        b.querySelector('b').textContent = Lx(pr.name); b.querySelector('em').textContent = T('sg.pre.' + pr.id);
        press(b, async () => {
          if(on || pk.dataset.busy) return;
          pk.dataset.busy = '1';
          const r = await SZF.siege.setPreset(sec, pr.id);
          flush();
          if(r && r.ok){ sfx('open'); ui.toast({ icon: 'shield', text: T('sg.preset.ok') }); } else ui.toast({ icon: 'info', text: reasonText(r, ['closed']) });
          draw();
        });
        pk.append(b);
      });
      body.append(pk);
    } else if(k.target || v.cal !== 'siege'){
      const pr = SZF.data.PRESETS && SZF.data.PRESETS[k.preset];
      if(pr) body.append(h('p', { class: 'sg-pre', html: icon('shield', 14) + '<span></span>' }));
      if(pr) body.lastChild.querySelector('span').textContent = T('sg.preset') + ' · ' + Lx(pr.name) + ' — ' + T('sg.pre.' + pr.id);
    }
    const acts = h('div', { class: 'sg-acts' });
    const add = (cls, ic, label, fn, dis) => { const b = h('button', { class: 'szf-btn ' + cls, html: icon(ic, 18) + '<span></span>' }); b.querySelector('span').textContent = label; if(dis) b.disabled = true; press(b, fn); acts.append(b); return b; };
    if(v.cal === 'siege'){
      if(k.target){
        add('pri', 'launch', T('sg.go.a'), () => handOff(sh, () => openLaunch('a', sec)));
        add('', 'war', T('sg.go.fleet'), () => handOff(sh, () => startFleet('a', sec)));
      } else if(k.mine){
        add('pri', 'launch', T('sg.go.d'), () => handOff(sh, () => openLaunch('d', sec)));
        add('', 'war', T('sg.go.fleet'), () => handOff(sh, () => startFleet('d', sec)));
      }
    } else if(v.cal === 'peace'){
      if(!k.mine && v.vote.can) add(v.vote.sec === sec ? 'gold' : '', 'flag', v.vote.sec === sec ? T('sg.vote.mine') : T('sg.vote.pick'), async () => { const r = await SZF.siege.vote(sec); if(r.ok){ ui.toast({ icon: 'flag', text: T('sg.vote.done') }); flush(); draw(); } else ui.toast({ icon: 'info', text: reasonText(r) }); });
      if(k.mine && v.fort.canFort) add('', 'shield', T('sg.go.fort'), () => handOff(sh, () => openFort(sec)));
      add('', 'war', T('sg.go.drill'), () => handOff(sh, () => startFleet(k.mine ? 'd' : 'a', sec)), v.drill.done);
    }
    // 서버 방식: 가진 연합의 오늘의 성채 몫(하루 포드 하나)은 서버(szf_keep_share)가 준다
    if(isSv(v) && k.mine && v.claims.share){
      const sb2 = add('gold', 'pod', T('sg.dshare', { n: v.claims.share.pods }), async () => {
        sb2.disabled = true;
        const r = await SZF.siege.claimShare();
        flush();
        if(r && r.ok){ sfx('open'); ui.toast({ icon: 'pod', text: T('sg.last.got') }); } else ui.toast({ icon: 'info', text: reasonText(r) });
        draw();
      });
    }
    if(acts.childNodes.length) body.append(acts);
    if(v.world === 'device') body.append(h('p', { class: 'sg-world', text: T('sg.world') }));
  };
  draw();
  return sh.closed;
}

/* ───────── 출격 안내 시트 (비행) ───────── */
function openLaunch(side, sec){
  const v = vm(true), data = SZF.data, kd = KEEPS()['k' + sec];
  const sh = sgSheet({ cls: 'sg-sheet' });
  const art = h('div', { class: 'sg-art' });
  if(kd) art.style.backgroundImage = 'url(' + data.full(kd.scene) + '),linear-gradient(180deg,' + data.scene(kd.scene).a + ',' + data.scene(kd.scene).b + ')';
  const xb = h('button', { class: 'szf-ib sg-x', 'aria-label': T('sg.sheet.close'), html: icon('close', 20) }); press(xb, () => sh.close());
  art.append(xb, h('div', { class: 'sg-an' }, h('b', { class: 'szf-ttl', text: keepName(sec) }), h('span', { html: icon(side === 'a' ? 'launch' : 'shield', 16) + '<i></i>' })));
  art.querySelector('.sg-an span i').textContent = T('sg.go.' + side);
  const body = h('div', { class: 'sg-sb' });
  const k = v.keeps.find(x => x.sec === sec);
  const info = h('div', { class: 'sg-info' });
  if(side === 'a'){
    const pr = data.PRESETS[k ? k.preset : 1];
    const c = h('span', { class: 'szf-chip sg-pc', html: icon('shield', 14) + '<b></b>' }); c.querySelector('b').textContent = Lx(pr.name); info.append(c);
    body.append(info, h('p', { class: 'sg-pre', text: T('sg.pre.' + pr.id) }), h('p', { class: 'sg-pre dim', text: T('sg.goal.a') }));
  } else body.append(h('p', { class: 'sg-pre', text: T('sg.pat.line') }));
  const go = h('button', { class: 'szf-btn pri big', html: icon('launch', 22) + '<span class="lb"></span>' });
  go.querySelector('.lb').textContent = T('sg.launch');
  const reason = h('p', { class: 'sg-why', hidden: true });
  const upd = () => {
    const w = vm(true), P = w.points;
    let why = '';
    if(w.cal === 'judged') why = T('sg.l.closed');
    else if(w.cal === 'siege' && !w.flightOk) why = T('sg.l.locked', { t: fmtT(Math.max(0, w.nextAt - SZF.now())) });
    else if(w.cal === 'siege' && P.flight.n >= P.flight.max) why = T('sg.l.limit');
    else if(w.phase === 'clock') why = T('sg.clock');
    go.disabled = !!why; reason.hidden = !why; reason.textContent = why;
    if(!why && w.cal === 'peace') { reason.hidden = false; reason.textContent = T('sg.l.mock'); }
    else if(!why && w.cal === 'siege' && w.lockInMs > 0 && w.lockInMs < 3600000) { reason.hidden = false; reason.textContent = T('sg.l.lockin', { t: fmtT(w.lockInMs) }); }
    return sh.el.isConnected;
  };
  upd(); tickText.add(upd);
  press(go, () => handOff(sh, () => startFlight(side, sec)));
  body.append(reason, go);
  sh.body.append(art, body);
  return sh.closed;
}

/* ───────── 비행: 출격 → 결과 ───────── */
async function startFlight(side, sec){
  if(FLYING) return;
  const f = SZF.siege.flightStart(side, sec);
  if(!f.ok){ ui.toast({ icon: 'info', text: T('sg.r.' + (['limit','closed','locked','clock'].indexOf(f.reason) >= 0 ? f.reason : 'x')) }); return; }
  FLYING = true;
  try{
    for(let again = true; again;){
      again = false;
      let ctl = null;
      const spec = f;
      const out = await SZF.flight.launch(spec.id, Object.assign({}, spec, { beforeRelease: o => { ctl = flightResult(o, side, sec); } }));
      flush();
      if(!out){ if(ctl) ctl.close(); break; }
      const sm = out.summary || {};
      if(sm.dup || sm.noop){ if(ctl) ctl.close(); break; }
      if(!ctl){ break; }
      const act = await ctl.act;
      await ctl.close();
      if(act === 'again'){
        const nf = SZF.siege.flightStart(side, sec);
        if(nf.ok){ Object.assign(f, nf); again = true; }
        else ui.toast({ icon: 'info', text: T('sg.r.' + (['limit','closed','locked','clock'].indexOf(nf.reason) >= 0 ? nf.reason : 'x')) });
      }
    }
  } finally {
    FLYING = false;
    ui.chrome(true);
    ui.tabs.show('war', true);
    refresh('route');
  }
}
function flightResult(out, side, sec){
  const r = out.result || {}, sm = out.summary || {};
  const won = !!sm.won, bad = !!(sm.invalid || !sm.ok);
  const sc = ui.screen({ cls: 'sg-res ' + (won ? 'win' : 'fail'), top: true, dismiss: false, sfx: false });
  const kd = KEEPS()['k' + sec], data = SZF.data;
  const bg = h('div', { class: 'sg-rbg' });
  if(kd) bg.style.backgroundImage = 'url(' + data.full(kd.scene) + '),linear-gradient(180deg,' + data.scene(kd.scene).a + ',' + data.scene(kd.scene).b + ')';
  const bloc = SZF.econ.bloc(), col = hexOf(bloc);
  const col_ = h('div', { class: 'sg-rc', style: { '--c': col, '--cr': rgbOf(col) } });
  const pil = ui.face(ui.pilotId(), won ? 'grin' : 'oops', 112, { ring: col });
  const title = h('h2', { class: 'szf-ttl sg-rt', text: bad ? T('sg.res.bad') : (won ? T('sg.res.' + side) : T('sg.res.fail')) });
  const kn = h('p', { class: 'sg-rk', text: keepName(sec) });
  col_.append(h('div', { class: 'sp' }), pil, title, kn);
  if(!bad && won){
    const stars = h('div', { class: 'sg-rs' });
    for(let i = 0; i < 3; i++) stars.append(h('span', { class: i < (sm.stars | 0) ? 'on' : '', html: icon(i < (sm.stars | 0) ? 'starf' : 'star', 36) }));
    col_.append(stars);
  }
  if(!bad){
    const pts = h('div', { class: 'sg-rp' });
    if(sm.drill){ pts.append(h('span', { class: 'szf-chip', text: T('sg.end.drill') })); const g = sm.gained || {}; ['aly','prp','dat'].forEach(kk => { if((g[kk] | 0) > 0) pts.append(h('span', { class: 'szf-chip ' + kk, html: icon(kk, 14) + '<b class="szf-num">+' + (g[kk] | 0) + '</b>' })); }); }
    else if((sm.added | 0) > 0) pts.append(h('span', { class: 'szf-chip gold', html: icon('flag', 16) + '<b class="szf-num">' + T('sg.res.pts', { n: sm.added }) + '</b>' }));
    else pts.append(h('span', { class: 'szf-chip', text: sm.reason === 'cap' || sm.reason === 'limit' ? T('sg.res.cap') : T('sg.res.zero') }));
    col_.append(pts);
  }
  col_.append(h('div', { class: 'sp' }));
  const acts = h('div', { class: 'sg-ra' });
  let res; const act = new Promise(rr => { res = rr; });
  const again = h('button', { class: 'szf-btn' + (won ? '' : ' pri'), html: icon('retry', 20) + '<span></span>' }); again.querySelector('span').textContent = T('sg.res.again'); press(again, () => res('again'));
  const back = h('button', { class: 'szf-btn' + (won ? ' pri' : ''), html: icon('war', 20) + '<span></span>' }); back.querySelector('span').textContent = T('sg.res.back'); press(back, () => res('back'));
  if(!sm.drill && (sm.added | 0) > 0){ const sb = h('button', { class: 'szf-ib', 'aria-label': T('sg.share'), html: icon('share', 20) }); press(sb, share); acts.append(sb); }
  acts.append(again, back);
  col_.append(acts);
  sc.body.append(bg, h('div', { class: 'sg-rsh' }), col_);
  sfx(won ? 'win' : 'lose');
  return { act, close(){ return new Promise(r => { sc.close(); setTimeout(r, calm() ? 0 : 200); }); } };
}

/* ───────── 함대전 ───────── */
async function startFleet(side, sec){
  if(activeFleet || !SZF.war || !SZF.war.open) return;
  const f = SZF.siege.fleetStart(side, sec);
  if(!f.ok){ ui.toast({ icon: 'info', text: T('sg.r.' + (['limit','closed','clock'].indexOf(f.reason) >= 0 ? f.reason : (f.reason === 'not_pledged' ? 'x' : 'x'))) }); return; }
  activeFleet = true;
  try{ await SZF.war.open({ siege: f }); }
  finally { activeFleet = false; flush(); ui.tabs.show('war', true); refresh('route'); }
}

/* ───────── 비축 시트 ───────── */
function openStock(){
  const sh = sgSheet({ cls: 'sg-sheet sg-stk' });
  const body = h('div', { class: 'sg-sb' });
  sh.body.append(h('h3', { class: 'szf-ttl sg-h', text: T('sg.stock.t') }), body);
  const draw = () => {
    const v = vm(true), P = v.points.stock;
    body.innerHTML = '';
    body.append(h('p', { class: 'sg-pre', text: v.cal !== 'siege' ? T('sg.stock.no') : (P.room <= 0 ? T('sg.stock.full') : T('sg.stock.x', { n: P.today, m: Zs.K.PTS.stockDay })) }));
    const res = S().res, U = Zs.K.PTS.stockUnits;
    ['prp', 'aly', 'dat'].forEach(r => {
      const row = h('div', { class: 'sg-sr ' + r });
      row.append(h('span', { class: 'szf-chip ' + r, html: icon(r, 16) + '<b class="szf-num">' + fmtN(res[r]) + '</b>' }));
      const b = h('button', { class: 'szf-btn', html: icon('plus', 16) + '<b class="szf-num">' + U + '</b><em>= 1</em>' });
      b.disabled = v.cal !== 'siege' || P.room <= 0 || res[r] < U;
      press(b, () => {
        const x = SZF.siege.stock(r, U);
        if(x.ok && x.added > 0){ sfx('open'); flush(); draw(); const g = h('b', { class: 'sg-gain szf-num', text: T('sg.res.pts', { n: x.added }) }); body.firstChild.append(' ', g); }   /* 토스트는 시트 줄을 가려서, 점수 줄 끝에 잠깐 붙인다 */
        else ui.toast({ icon: 'info', text: T('sg.r.' + (['limit','closed','short','cap'].indexOf(x.reason) >= 0 ? x.reason : 'x')) });
      });
      row.append(b); body.append(row);
    });
  };
  draw();
  return sh.closed;
}

/* ───────── 선포 시트 ───────── */
function openVote(){
  const v0 = vm(true);
  if(!v0.vote.can){ ui.toast({ icon: 'info', text: T('sg.vote.need') }); return; }
  const sh = sgSheet({ cls: 'sg-sheet' });
  const body = h('div', { class: 'sg-sb' });
  sh.body.append(h('h3', { class: 'szf-ttl sg-h', text: T('sg.vote.t') }), body);
  const draw = () => {
    const v = vm(true);
    body.innerHTML = '';
    if(v.vote.auto && !v.vote.sec) body.append(h('p', { class: 'sg-pre', text: T('sg.vote.auto') + ' · ' + keepName(v.vote.auto) }));
    v.keeps.filter(k => !k.mine).forEach(k => {
      const b = h('button', { class: 'szf-btn sg-vb' + (v.vote.sec === k.sec ? ' gold' : ''), html: emblem(k.owner, 20) + '<span></span>' });
      b.querySelector('span').textContent = keepName(k.sec) + (v.vote.sec === k.sec ? ' · ' + T('sg.vote.mine') : '');
      press(b, async () => { const r = await SZF.siege.vote(k.sec); if(r.ok){ ui.toast({ icon: 'flag', text: T('sg.vote.done') }); flush(); sh.close(); if(!activeFleet && ui.tabs.current() === 'war') ui.tabs.rerender(); } else ui.toast({ icon: 'info', text: reasonText(r) }); });
      body.append(b);
    });
    if(v.vote.sec && !isSv(v)){ const c = h('button', { class: 'szf-btn', text: T('sg.vote.clear') }); press(c, () => { SZF.siege.vote(0); flush(); sh.close(); if(ui.tabs.current() === 'war') ui.tabs.rerender(); }); body.append(c); }
  };
  draw();
  return sh.closed;
}

/* ───────── 보강 시트 ───────── */
function openFort(sec){
  const sh = sgSheet({ cls: 'sg-sheet' });
  const body = h('div', { class: 'sg-sb' });
  sh.body.append(h('h3', { class: 'szf-ttl sg-h', text: T('sg.go.fort') + ' · ' + keepName(sec) }), body);
  const draw = () => {
    const v = vm(true);
    body.innerHTML = '';
    body.append(h('p', { class: 'sg-pre', text: T('sg.fort.x', { n: v.fort.used, m: v.fort.cap }) }));
    const b = h('button', { class: 'szf-btn pri big', html: icon('aly', 20) + '<span></span><b class="szf-num">' + v.fort.cost + '</b>' });
    b.querySelector('span').textContent = T('sg.fort.do');
    b.disabled = v.fort.room <= 0 || S().res.aly < v.fort.cost;
    press(b, async () => {
      b.disabled = true;
      const r = await SZF.siege.fort(sec, 1);
      if(r.ok){ ui.toast({ icon: 'shield', text: T('sg.fort.ok') }); flush(); draw(); } else { ui.toast({ icon: 'info', text: reasonText(r, ['short', 'cap', 'closed']) }); flush(); draw(); }
    });
    body.append(b);
  };
  draw();
  return sh.closed;
}

/* ───────── 지난 주말 한 장 ───────── */
function lineFor(v, r){
  const b = v.bloc, B = SZF.data.BLOCS[b];
  if(r.line !== 'other' && B && B.keep && B.keep[r.line]) return { who: SZF.cast.voiceOf(b), text: Lx(B.keep[r.line]), bloc: b, expr: r.line === 'loses' ? 'worry' : 'cheer' };
  return { who: 'bora', text: Lx(SZF.data.SIEGE_BORA.judged), bloc: null, expr: 'smile' };
}
function pickMain(v){
  const R = v.last.results;
  return R.find(r => r.line === 'takes') || R.find(r => r.line === 'loses') || R.find(r => r.line === 'holds') || R.find(r => r.flipped) || R[0] || null;
}
function openLast(){
  const v = vm(true);
  if(!v.ok || v.last.week < 0) return Promise.resolve();
  // 네 성채를 모두 보인다(주인이 안 바뀐 곳은 '그대로')
  const R = [2, 3, 4, 5].map(sec => v.last.results.find(r => r.sec === sec) || (() => { const k = v.keeps.find(x => x.sec === sec) || {}; return { sec, owner: k.owner || '', prev: k.owner || '', flipped: false, line: 'other' }; })());
  const sh = sgSheet({ cls: 'sg-sheet sg-last', dismiss: true, onClose: () => { SZF.siege.ack(v.last.week); flush(); if(ui.tabs.current() === 'war' && !activeFleet) ui.tabs.rerender(); } });
  const body = h('div', { class: 'sg-sb' });
  const main = pickMain(Object.assign({}, v, { last: Object.assign({}, v.last, { results: R }) }));
  const ln = main ? lineFor(v, main) : null;
  sh.body.append(h('h3', { class: 'szf-ttl sg-h', text: T('sg.last.t') }), body);
  R.forEach(r => {
    const col = hexOf(r.owner);
    const row = h('div', { class: 'sg-lr' + (r.flipped ? ' flip' : ''), style: { '--c': col, '--cr': rgbOf(col) } });
    const tag = r.line === 'other' ? (r.flipped ? T('sg.k.flip') : T('sg.k.other')) : T('sg.k.' + r.line);
    row.innerHTML = '<span class="a">' + (r.flipped ? emblem(r.prev, 20) + icon('next', 12) : '') + emblem(r.owner, 24) + '</span><span class="n"></span><em></em>';
    row.querySelector('.n').textContent = keepName(r.sec);
    row.querySelector('em').textContent = tag;
    body.append(row);
  });
  if(ln){
    const lb = h('div', { class: 'sg-ln' });
    lb.append(ui.face(ln.who, ln.expr, 54, { head: true, ring: ln.bloc ? hexOf(ln.bloc) : true }), h('p', { text: ln.text }));
    body.append(lb);
  }
  const foot = h('div', { class: 'sg-lf' });
  if(v.last.mine.pts > 0) foot.append(h('span', { class: 'szf-chip', html: icon('flag', 14) + '<b class="szf-num"></b>' }));
  if(v.last.mine.pts > 0) foot.querySelector('b').textContent = T('sg.last.pts', { n: v.last.mine.pts });
  body.append(foot);
  const acts = h('div', { class: 'sg-acts' });
  if(v.claims.muster){
    const pb = h('button', { class: 'szf-btn gold', html: icon('pod', 18) + '<span></span>' });
    pb.querySelector('span').textContent = T('sg.last.pod', { n: v.claims.muster.pods });
    if(isSv(v) && v.claims.muster.estimate) pb.querySelector('span').textContent = T('sg.last.pod0');   // 로그인한 사람의 개수는 서버가 정한다 — 기기 어림을 숫자로 약속하지 않는다
    press(pb, async () => {
      pb.disabled = true;
      const r = await SZF.siege.claimMuster();
      flush();
      if(isSv(v)){
        if(r && r.ok){ sfx('open'); pb.className = 'szf-btn'; pb.innerHTML = icon('check', 18) + '<span></span>'; pb.querySelector('span').textContent = T('sg.last.got'); }
        else { ui.toast({ icon: 'info', text: reasonText(r, ['closed', 'clock']) }); if(r && (r.reason === 'claimed' || r.reason === 'no_part')) pb.hidden = true; else pb.disabled = false; }
        return;
      }
      sfx('open'); pb.disabled = true;
    });
    acts.append(pb);
  } else if(isSv(v) && v.last.mine.pts > 0 && (S().sg.claim || []).indexOf(v.last.week) >= 0){
    // 이미 받은 주말: 다시 열어도 '받았어요'가 남는다(저장된 수령 기록에서 읽는다)
    const got = h('button', { class: 'szf-btn', disabled: true, html: icon('check', 18) + '<span></span>' });
    got.querySelector('span').textContent = T('sg.last.got');
    acts.append(got);
  }
  const ok = h('button', { class: 'szf-btn pri', text: T('sg.last.ok') }); press(ok, () => sh.close());
  acts.append(ok);
  body.append(acts);
  return sh.closed;
}

/* ───────── 판정 연출 (약 4초, 탭하면 0.2초) ───────── */
function spectacle(){
  return new Promise(resolve => {
    const v = vm(true), main = pickMain(v);
    if(!main){ resolve(); return; }
    const ln = lineFor(v, main), col = hexOf(main.owner), colp = main.prev ? hexOf(main.prev) : '#8995b3';
    const sc = ui.screen({ cls: 'sg-spec', dismiss: false, sfx: false });
    const kd = KEEPS()['k' + main.sec], data = SZF.data;
    const bg = h('div', { class: 'sg-spbg' });
    if(kd) bg.style.backgroundImage = 'url(' + data.full(kd.scene) + '),linear-gradient(180deg,' + data.scene(kd.scene).a + ',' + data.scene(kd.scene).b + ')';
    const band = h('div', { class: 'sg-band', style: { '--c': col, '--cr': rgbOf(col) } });
    const chain = h('div', { class: 'sg-chain', style: { '--c': col, '--cr': rgbOf(col), '--p': colp } });
    const keep = h('div', { class: 'sg-kmed', style: { '--p': colp, '--c': col } }, h('span', { class: 'e', html: emblem(main.flipped ? main.prev : main.owner, 34) }));
    chain.append(keep, h('i', { class: 'ln' }), h('i', { class: 'dot' }));
    [0, 1, 2].forEach(i => chain.append(h('span', { class: 'nd n' + i })));
    const flag = h('div', { class: 'sg-flag', html: emblem(main.owner, 40) });
    const name = h('b', { class: 'szf-ttl sg-sn', text: keepName(main.sec) });
    const tag = h('span', { class: 'sg-stag', text: main.flipped ? T('sg.k.flip') : T('sg.k.' + (main.line === 'other' ? 'other' : main.line)) });
    const line = h('div', { class: 'sg-sl' });
    line.append(ui.face(ln.who, ln.expr, 56, { head: true, ring: ln.bloc ? hexOf(ln.bloc) : true }), h('p', { text: ln.text }));
    const skip = h('span', { class: 'sg-skip', text: T('sg.skip') });
    sc.body.append(bg, h('div', { class: 'sg-spsh' }), band, h('div', { class: 'sg-spc' }, name, tag, chain, flag, line), skip);
    sfx(main.flipped ? 'warWin' : 'open');
    let done = false;
    const fin = fast => {
      if(done) return; done = true;
      sc.el.classList.add('out');
      setTimeout(() => { sc.close(); resolve(); }, fast ? 200 : 400);
    };
    sc.el.addEventListener('click', () => fin(true));
    const run = async () => {
      if(calm()){ sc.el.classList.add('s1', 's2', 's3'); await wait(1200); fin(false); return; }
      await wait(150); sc.el.classList.add('s1');       // 빛이 사슬을 따라 달린다
      await wait(1300); sc.el.classList.add('s2');      // 띠가 물들고 문양이 바뀐다
      await wait(900); sc.el.classList.add('s3');       // 깃발이 오르고 대표의 한 줄
      await wait(1500); fin(false);
    };
    run();
  });
}

/* ───────── 제목 화면의 살아 있는 줄 ───────── */
function live(){
  const v = vm();
  if(!v.ok || !v.joinable || v.phase === 'clock') return null;
  if(v.last.unseen) return { kind: 'unseen', ic: 'flag', cls: 'gold', text: T('sg.live.unseen'), top: true };
  if(v.cal === 'siege' && v.points.today < v.points.caps.day && v.next && v.next.kind !== 'none'){
    const k = focusKeep(v);
    return { kind: 'siege', ic: 'war', cls: 'gold', text: T('sg.live.siege', { name: keepName(k ? k.sec : v.target || 2) }), top: true };
  }
  if(v.cal === 'peace') return { kind: 'peace', ic: 'clock', cls: '', text: T('sg.live.peace', { t: fmtT(Math.max(0, v.nextAt - SZF.now())) }), top: false };
  return null;
}

/* ───────── 지도 메달 ───────── */
function band(n, bandEl){
  if(n < 2 || n > 5 || !bandEl) return;
  const v = vm();
  const hd = bandEl.querySelector('.szf-st-hd'); if(!hd) return;
  let m = hd.querySelector('.sg-medal');
  if(!v.ok || !v.joinable){ if(m) m.remove(); return; }
  const k = v.keeps.find(x => x.sec === n); if(!k) return;
  if(!m){
    m = h('button', { class: 'sg-medal' });
    press(m, () => openKeep(n));
    hd.append(m);
  }
  const col = hexOf(k.owner);
  m.style.setProperty('--c', col); m.style.setProperty('--cr', rgbOf(col));
  m.classList.toggle('hot', v.cal === 'siege' && (k.target || k.mine));
  m.classList.toggle('pend', isSv(v) && !!k.pending);
  const sig = (k.owner || '-') + (k.name ? 'n' : '');
  if(m.dataset.s !== sig){ m.innerHTML = '<span class="e">' + emblem(k.owner, 22) + '</span>'; m.dataset.s = sig; }
  m.setAttribute('aria-label', keepName(n) + ' · ' + (k.owner ? blocName(k.owner) : T('sg.neutral')));
}
let sigMemo = '';
function sig(){
  const v = vm();
  if(!v.ok) return 'off';
  return [v.cal, v.week, v.joinable ? v.bloc : '', v.keeps.map(k => k.owner + (k.target ? 't' : '') + (k.mine ? 'm' : '') + (isSv(v) && k.pending ? 'p' : '')).join(','), v.hideNumbers ? 1 : 0].join('|');
}

/* ───────── 캘린더 · 공유 ───────── */
function icsText(){
  const K = Zs.K, v = vm(), now = SZF.now();
  // 이번 주(지났으면 다음 주) 성채전 창: 토 00:00(관제) ~ 일 22:00(관제). 캘린더 앱이 각자 시간대로 바꾸도록 UTC 로 적는다
  let w = v.week;
  if(now >= Zs.judgeMs(w)) w++;
  const a = Zs.weekStartMs(w) + K.SIEGE_FROM_MS, b = Zs.weekStartMs(w) + K.JUDGE_MS;
  const z = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LuckyPlz//Frontier Keep Siege//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    'UID:frontier-keep-siege@luckyplz.com', 'DTSTAMP:' + z(now), 'DTSTART:' + z(a), 'DTEND:' + z(b), 'RRULE:FREQ=WEEKLY',
    'SUMMARY:' + T('sg.cal.title').replace(/[,;\\]/g, ' '), 'DESCRIPTION:' + location.origin + '/games/frontier/', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function calendar(){
  const txt = icsText();
  try{
    const blob = new Blob([txt], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: 'frontier-keep-siege.ics' });
    D.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }catch(e){ console.error(e); }
  return txt;
}
function shareUrl(){ const b = SZF.econ.bloc(); return location.origin + '/games/frontier/?bloc=' + encodeURIComponent(b || '') + '&siege=1'; }
async function share(){
  const url = shareUrl(), text = T('sg.share.text');
  try{
    if(navigator.share){ await navigator.share({ title: T('sg.cal.title'), text, url }); return 'share'; }
  }catch(e){ if(e && e.name === 'AbortError') return 'abort'; }
  try{ await navigator.clipboard.writeText(url); ui.toast({ icon: 'share', text: T('sg.share.copied') }); return 'copy'; }
  catch(_){
    const ta = h('textarea', { style: { position: 'fixed', left: '-999px' } }); ta.value = url; D.body.append(ta); ta.select();
    try{ D.execCommand('copy'); ui.toast({ icon: 'share', text: T('sg.share.copied') }); }catch(__){} ta.remove(); return 'copy';
  }
}

/* ───────── 딥링크 · 입장 후 ───────── */
let deep = /[?&]siege=1\b/.test(location.search) && !(/[?&]dev=/.test(location.search) && SZF.util.isDevHost(location.hostname, location.protocol));
let shownLastThisSession = false;
function afterEnter(){
  const v = vm(true);
  if(!v.ok || !v.joinable) return;
  if(deep){ deep = false; ui.tabs.show('war', true); if(v.last.unseen) setTimeout(openLast, 500); shownLastThisSession = true; return; }
  if(v.last.unseen && !shownLastThisSession){ shownLastThisSession = true; setTimeout(openLast, 600); }
}

const api = {
  mountCard, live, band, sig, tick, afterEnter, openKeep, openStock, openLast, openVote, openFort, openLaunch,
  startFleet, startFlight, calendar, share, icsText, shareUrl, spectacle,
  deepLink: () => deep, consumeDeepLink: () => { const d = deep; deep = false; return d; },
  timerState, fmtT, refresh, syncWatch, repaintCards, wantWatch
};
SZF.siegeUI = api;

/* 첫 위상 기록 + 타이머 */
(function(){
  const v = vm(true);
  lastCal = v.cal; lastWeek = v.week; lastHide = !!v.hideNumbers; lastLock = !!v.flightOk;
  arm();
  D.addEventListener('visibilitychange', () => { if(!D.hidden) refresh('visible'); });
  window.addEventListener('resize', fitAll);
  if(D.fonts && D.fonts.ready) D.fonts.ready.then(fitAll).catch(() => {});
  if(SZF.on) SZF.on('tab', () => { refresh('route'); });
  if(SZF.on) SZF.on('lang', () => { flush(); repaintCards(); });
  if(SZF.on) SZF.on('siege:net', onNet);
})();
})();
