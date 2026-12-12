/* 시동 — 뼈대를 세우고, 지도를 붙이고, 흐름을 시작한다. 모듈은 각자 로드될 때 탭을 등록해 둔다.
   모듈 하나가 죽어도(문법 오류로 스크립트가 통째로 안 돌았어도) 나머지 화면은 서야 한다 — 그래서 전부 있는지 확인하고 부른다. */
(function(){
'use strict';
const root = (typeof window !== 'undefined') ? window : globalThis;
const SZF = root.SZF;
if(typeof document === 'undefined' || !SZF || !SZF.ui) return;

function safe(fn){ try{ return fn(); }catch(e){ console.error(e); } }

function boot(){
  const ui = SZF.ui.mount();
  safe(() => SZF.stage && SZF.stage.mount && SZF.stage.mount(ui.hosts.stage));
  ui.tabs.refresh();

  /* 악수 초대 링크(?hs=코드): 주소에서 코드를 걷어(주소는 바로 깨끗하게) 정거장이 받는다 — 로그인했으면 맺고, 아니면 로그인 안내 */
  safe(() => SZF.station && SZF.station.boot && SZF.station.boot());
  /* 도전장 링크(?ch=…): 주소에서 걷어(서버·로그인 없이) 검증하고, 제목을 지난 뒤 카드로 보인다 */
  safe(() => SZF.traces && SZF.traces.boot && SZF.traces.boot());

  /* 비행 중에 페이지가 죽었으면 남은 결과를 한 번 거둔다. 클래식 비행에서 돌아왔으면 그 보상도. */
  safe(() => {
    const r = SZF.econ && SZF.econ.claimPending && SZF.econ.claimPending();
    const g = r && r.gained;
    if(g && (g.prp || g.aly || g.dat)) setTimeout(() => safe(() => ui.toast({ icon: 'dat', text: (r.won ? '★ ' : '') + '+' + (g.prp | 0) + ' +' + (g.aly | 0) + ' +' + (g.dat | 0), ms: 4500 })), 900);
  });
  const classic = () => safe(() => {
    const d = SZF.econ && SZF.econ.drainClassic ? SZF.econ.drainClassic(SZF.now()) : 0;
    if(d > 0) setTimeout(() => ui.toast({ icon: 'dat', text: '+' + d }), 900);
  });
  classic();

  /* 저장이 안 되고 있으면 한 번 알린다(사생활 보호 모드·공간 가득·더 새 판의 저장) */
  const saveWarn = (why) => setTimeout(() => safe(() => ui.toast({ icon: 'info', text: SZF.t(why === 'newer' ? 'sv.newer' : why === 'bad' ? 'sv.bad' : 'sv.fail'), ms: 6500 })), 700);
  safe(() => SZF.on('savefail', saveWarn));
  safe(() => { const st = SZF.save && SZF.save.state; if(st && (st.newer || st.failed || st.bad)) saveWarn(st.newer ? 'newer' : st.failed ? 'store' : 'bad'); });

  /* 소리는 첫 터치 뒤에만 */
  const unlock = () => { safe(() => SZF.audio && SZF.audio.unlock && SZF.audio.unlock()); document.removeEventListener('pointerdown', unlock, true); };
  document.addEventListener('pointerdown', unlock, true);

  /* 다시 보일 때: 쌓인 생산·보급이 달라졌을 수 있다 */
  document.addEventListener('visibilitychange', () => {
    if(document.hidden) return;
    safe(() => SZF.save && SZF.save.sync && SZF.save.sync());   /* 다른 탭에서 진행했으면 그쪽 저장을 받는다 */
    classic();
    safe(() => SZF.emit && SZF.emit('wake'));
    safe(() => SZF.stage && SZF.stage.refresh && SZF.stage.refresh());
  });

  /* 성채전: 부팅·다시 보일 때·1분마다 밀린 주를 판정한다(일요일 22:00 에 페이지가 열려 있어도 그 자리에서 판정된다) */
  const siegeTick = () => safe(() => (SZF.siegeUI ? SZF.siegeUI.tick() : (SZF.siege && SZF.siege.tick())));
  siegeTick();
  setInterval(siegeTick, 60000);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) siegeTick(); });

  /* 검수용: ?dev=map | colony | war | base → 제목을 건너뛰고 그 탭부터.
     ?dev=siege 는 일회용 프로필 전용: 시계를 이번 주 토요일 정오로 못 박고 소속을 정한 뒤 지도로 간다. 콘솔에서 SZF.siege.dev.fly('a', 2) 로 k2 돌파 비행을 띄운다 */
  let dev = (/[?&]dev=([a-z]+)/.exec(location.search) || [])[1];
  /* 저장·시계를 건드리는 입구(?dev=siege)는 로컬 개발 주소에서만 — 운영 주소에서는 없는 인자와 같다. 탭 건너뛰기(?dev=map 등)는 저장을 쓰지 않아 그대로 둔다 */
  if(dev === 'siege' && !SZF.util.isDevHost(location.hostname, location.protocol)) dev = undefined;
  /* ?dev=outpost 도 일회용 프로필(첫 미션을 깬 저장)을 만들어 저장을 건드리니 로컬 개발 주소에서만 */
  if(dev === 'outpost' && !SZF.util.isDevHost(location.hostname, location.protocol)) dev = undefined;
  if(dev === 'siege') safe(() => SZF.siege && SZF.siege.dev.boot());
  if(dev === 'outpost') safe(() => SZF.outpost && SZF.outpost.dev.boot({ colony: true }));
  if(dev){
    ui.chrome(true);
    ui.tabs.show('map', true);
    if(dev !== 'map' && dev !== 'siege' && dev !== 'outpost') ui.tabs.show(dev);
  } else if(SZF.flow && SZF.flow.start){
    safe(() => SZF.flow.start());
  } else {
    ui.chrome(true);
    ui.tabs.show('map', true);
  }
  ui.bootDone();
}
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
})();
