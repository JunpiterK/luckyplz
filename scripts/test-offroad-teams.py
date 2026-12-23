"""Exercise Offroad team races with 4–12 independent network drivers on the local relay."""
import argparse
import runpy
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

layout = runpy.run_path(str(Path(__file__).with_name('test-offroad-room-layout.py')))
game = layout['lib']['GAME'].read_text(encoding='utf8')
hook = 'window.__offroad = {'
assert game.count(hook) == 1
game = game.replace(hook, hook + 'test:{canTarget,useGear,detonate,gearPoint,bakeToView,chooseItem,'
                    'mpHostRecordFinish,startingOrder,teamStandings,gearSave,raceTick,get traps(){return traps}},')


def visit(browser, origin, lang, errors):
    context = browser.new_context(viewport={'width':844,'height':390}, has_touch=True,
                                  is_mobile=True, reduced_motion='reduce', locale=lang)
    context.route('https://**/*', lambda r:r.abort())
    context.add_init_script("try{localStorage.setItem('offroad.itemControls.v1','1')}catch(_){}")  # the item picture has its own test
    page = context.new_page()
    page.on('pageerror', lambda e:errors.append(str(e)))
    page.goto(origin+'/games/offroad/?lang='+lang, wait_until='domcontentloaded')
    page.click('#chooseMulti');page.click('#guideDone')
    return page


def finish(host, winner, tie=False):
    return host.evaluate("""({winner,tie})=>{
      const {G,K,test}=__offroad,team=G.cars.filter(c=>c.team===winner),others=G.cars.filter(c=>c.team!==winner);
      const order=tie?[team[0],...others,team[1]]:[others[0],...team,...others.slice(1)];
      for(const [i,c] of order.entries()){
        c.hit={};test.mpHostRecordFinish(c.id,60000+i*100);
      }
      return K.S().game.res.map(r=>[r.team,r.rank]);
    }""",dict(winner=winner,tie=tie))


def items(host, guest):
    # One press fires. A teammate directly ahead is passed over for the nearest opponent, and canvas taps fire nothing.
    host.evaluate("""()=>{
      const {G,K,test}=__offroad,me=G.cars[G.mySlot],mate=G.cars.find(c=>c!==me&&c.team===me.team),
        rival=G.cars.find(c=>c.team!==me.team),tr=G.track;
      const move=(c,i,progress)=>{
        const {x,y}=tr.sp[i];
        Object.assign(c,{x,y,spIdx:i,vx:0,vy:0,z:0,progress,hit:{},shield:{},guardUntil:0,
          netBuf:[{t:performance.now(),x,y,vx:0,vy:0,z:0,vz:0,ang:c.ang,k:i}]});
      };
      G.cars.forEach((c,i)=>move(c,300+i,.10-i*.001));
      move(me,10,.30);move(mate,120,.31);move(rival,220,.32);
      for(const k of ['flip','spin','stun']){
        if(test.canTarget(me,k,mate))throw Error('An ally is targetable: '+k);
      }
      me.bag=['stun'];me.useAt=0;
      if(test.useGear(me,0,'stun',mate.slot))throw Error('Host accepted a friendly target');
      const cv=document.querySelector('#cv'),fired=()=>(K.S().game.gear?.shots||[]).filter(s=>s.src===me.slot).length;
      const before=fired();
      for(const c of [mate,rival]){
        const q=test.gearPoint(c,15),[x,y]=test.bakeToView(q[0],q[1]),r=cv.getBoundingClientRect();
        cv.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.left+x,clientY:r.top+y}));
        cv.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:r.left+x,clientY:r.top+y}));
      }
      if(me.bag.length!==1||fired()!==before)throw Error('A canvas tap used the EMP');
      if(document.querySelector('#itemRack .aim,#itemRack .quick-pending'))throw Error('The rack still shows an aim state');
      test.chooseItem(0);
      if(me.bag.length)throw Error('One press did not fire the EMP');
      const shot=K.S().game.gear.shots.at(-1);
      if(shot.dst!==rival.slot||!shot.safeOwner)throw Error('The EMP must pass over the teammate ahead and take the nearest opponent');
      // The EMP follows the opponent. Land it with the shooter and both teams on that spot.
      if(shot.tx!=null)throw Error('The EMP must follow its target at launch');
      for(const c of [me,mate,rival]){
        Object.assign(c,{x:rival.x,y:rival.y,z:0,spIdx:rival.spIdx,hit:{},shield:{},guardUntil:0});
        c.netBuf=[{t:performance.now(),x:c.x,y:c.y,vx:0,vy:0,z:0,vz:0,ang:c.ang,k:c.spIdx}];
      }
      test.detonate(shot,K.room.clock());test.gearSave();
      const struck=K.S().game.gear.bursts.at(-1).struck;
      if(![mate,rival].every(c=>struck.includes(c.slot))||struck.includes(me.slot)){
        throw Error('The blast must catch the teammate and the opponent but spare its source: '+struck);
      }
    }""")
    guest.wait_for_function('__offroad.K.S().game.gear.bursts.some(b=>b.k==="stun"&&b.struck.length>=2)')


def join_seat(origin,browser,code,i):
    p=browser.new_context().new_page()
    p.goto(origin+'/build.json')
    p.set_content('<!doctype html><title>Network seat</title>')
    for src in ('vendor/supabase.min.js','js/supabase-config.js','js/lpGames.js','js/lpRoomsCore.js'):
        p.add_script_tag(url=origin+'/'+src)
    p.evaluate("""async ([code,i])=>{await LpRooms.ready();LpRooms.profile.set({nick:'Driver '+i});
      window.seat=await LpRooms.join({code,gameId:'offroad'});}""",[code,i])
    return p


def run(origin,browser,screens,full):
    errors=[]
    h,g=[visit(browser,origin,lang,errors) for lang in ('ko','en')]
    def shot(page,name):
        if screens:
            screens.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(screens/(name+'.png')))
    h.click('#btnMpCreate');h.select_option('#roomAccess','hidden')
    h.select_option('#roomRule','items');h.select_option('#roomTeamSize','2');h.click('#roomContinue')
    h.fill('.lpr-prof input','Host');h.click('.lpr-create-sheet .go')
    h.wait_for_function('window.LpRoomsUI?.room()?.isHost')
    g.click('#btnMpJoin');g.fill('.lpr-cells input',h.evaluate('LpRoomsUI.room().code'))
    g.fill('.lpr-prof input','Guest');g.click('.lpr-join-sheet .pri')
    for p in (h,g):p.wait_for_function("document.querySelectorAll('.lpr-body .team-column .lpr-m').length===2")
    shot(h,'team-lobby')
    seats=[]
    code=h.evaluate('LpRoomsUI.room().code')
    h.evaluate("__offroad.K.setOpt('bots',12)")
    for size in range(2,7):
        h.select_option('.lpr-settings [data-key="teamSize"]',label=f'{size}대{size}')
        g.wait_for_function('n=>__offroad.K.opts().teamSize===n',arg=size)
        if size==6:
            h.click('#btnMpTour')
            h.click('#mpCourseGrid [data-course="1"]');h.click('#btnMpCfgDone')
        g.wait_for_selector('.lpr-ft>button[aria-pressed="false"]')
        g.click('.lpr-ft>button[aria-pressed="false"]')
        if len(seats)<2*size-2:
            assert not h.evaluate('__offroad.K.canStart()')
            assert h.locator('.lpr-ft>.go').is_disabled() and h.locator('.lpr-body .team-column>small').count()>0
        while len(seats)<(10 if full else 2*size-2):
            seats.append(join_seat(origin,browser,code,len(seats)+1))
        if full and size>2:
            for page in seats[:2*size-2]:
                page.evaluate("seat.intent('role','play')")
        h.wait_for_function('n=>__offroad.K.seatList().length===n',arg=size*2)
        active=h.evaluate('__offroad.K.seatList().map(m=>m.p)')
        for page in seats:
            if page.evaluate('seat.me.pid') in active:
                page.wait_for_function("seat.state().roster.find(m=>m.p===seat.me.pid).r==='player'")
                page.evaluate("seat.intent('ready',true)")
        before=h.locator('.lpr-body .team-column').all_inner_texts()
        try:
            h.wait_for_function('__offroad.K.canStart()',timeout=7000)
            h.click('.lpr-ft>.go',timeout=5000)
        except Exception:
            for page in (h,g):
                print(page.evaluate("()=>[__offroad.K.canStart(),__offroad.K.S().phase,__offroad.K.S().roster.map(m=>[m.n,m.c,m.r,m.seat,m.rd]),document.querySelector('.lpr-ft')?.innerText]"),errors,flush=True)
            raise
        for page in (h,g):page.wait_for_function("__offroad.G.screen==='count'")
        def grid(page):
            return page.evaluate("""()=>{
              const {G,K}=__offroad,g=K.S().game;
              return g.gridOrder.map((s,i)=>{const c=G.cars[s],p=G.grid[i];
                if(Math.hypot(p.x-c.x,p.y-c.y)>1)throw Error('Wrong starting cell');
                return [c.id,c.team,c.col.id];});
            }""")
        entries=grid(h)
        assert entries==grid(g) and len(entries)==len({r[0] for r in entries})==2*size
        assert len({r[2] for r in entries})==2*size, 'Drivers must have distinct paints in team races'
        assert h.evaluate('__offroad.G.cars.every(c=>!c.isBot)')
        order=h.evaluate('__offroad.K.S().game.gridOrder')
        paints=h.evaluate('__offroad.K.S().game.racers.map(r=>[r.pid,r.team,r.colorIdx])')
        for seat in seats:
            seat.wait_for_function('n=>seat.state().game?.racers?.length===n',arg=size*2)
            assert seat.evaluate('seat.state().game.gridOrder')==order
            assert seat.evaluate('seat.state().game.racers.map(r=>[r.pid,r.team,r.colorIdx])')==paints
        for team,roster in zip(('blue','red'),before):
            side=[r for r in entries if r[1]==team]
            assert len(side)==size
            assert h.evaluate("t=>__offroad.G.cars.find(c=>c.team===t&&!c.isBot).name",team) in roster
        for page,labels in ((h,{'blue':'블루팀','red':'레드팀'}),(g,{'blue':'Blue team','red':'Red team'})):
            page.wait_for_function("""labels=>{
              const {G}=__offroad,me=G.cars[G.mySlot],badge=document.querySelector('#hudPos'),bar=document.querySelector('#teamBar');
              const sums=['blue','red'].map(t=>G.cars.filter(c=>c.team===t).reduce((n,c)=>n+c.rank,0));
              const lead=sums[0]===sums[1]?G.cars.find(c=>c.rank===1).team:sums[0]<sums[1]?'blue':'red';
              const side=t=>bar.querySelector('.tb-side.'+t),gap=Math.abs(sums[0]-sums[1]);
              return !!badge.style.backgroundColor&&!bar.hidden&&bar.getAttribute('aria-label').startsWith(labels[lead]+' ')
                &&['blue','red'].every((t,i)=>side(t).querySelector('b').textContent===String(sums[i])&&side(t).classList.contains('lead')===(t===lead))
                &&bar.querySelector('.tb-gap').textContent.replace(/[^0-9]/g,'')===(gap?String(gap):'')
                &&bar.querySelectorAll('.tb-run i').length===G.cars.length&&bar.querySelectorAll('.tb-run .me').length===1;
            }""",arg=labels)
        if size==2:
            h.wait_for_function("__offroad.G.screen==='race'")
            items(h,g)
        if size==6:shot(h,'team-grid')
        winner='blue' if size==2 else 'red'
        ranks=finish(h,winner,tie=size==2)
        for page in (h,g):page.wait_for_selector('#resList.team-board')
        assert h.locator('#resTitle').inner_text()==('블루팀' if winner=='blue' else '레드팀')+' 우승'
        assert g.locator('#resTitle').inner_text()==winner.capitalize()+' team wins'
        assert all(h.locator('#resList .'+t+' .res-row').count()==size for t in ('blue','red'))
        if size==2:
            assert sum(r for t,r in ranks if t=='red')==sum(r for t,r in ranks if t=='blue')==5
            shot(h,'team-result')
        if size==6:
            first=dict(h.evaluate('Object.entries(__offroad.K.S().game.teamTotals)'))
            overall=[r['pid'] for r in h.evaluate('__offroad.K.S().game.ov')]
            assert '2배' in h.locator('#resChase .hot').inner_text() and 'double' in g.locator('#resChase .hot').inner_text()
            shot(h,'team-tour-break')
            h.click('#btnResNext')
            for p in (h,g):p.wait_for_function("__offroad.G.gpRound===2 && __offroad.G.screen==='count'")
            second=grid(h)
            assert sorted(second)==sorted(entries) and second==grid(g)
            assert [r[0] for r in second]==overall[::-1], 'The overall leader starts the next course at the back'
            next_ranks=finish(h,'red')
            for p in (h,g):p.wait_for_function("__offroad.G.resTab==='overall' && __offroad.G.screen==='result'")
            assert h.evaluate('__offroad.K.S().game.teamTotals')=={
                t:first[t]+2*sum(r for side,r in next_ranks if side==t) for t in first}, 'The last course counts double'
            assert h.locator('#resTitle').inner_text()=='레드팀 우승'
        print(f'{size}v{size}: shared grid, two rosters and {winner} win',flush=True)
        if size==6:
            # A team that loses a driver between races must recruit a replacement.
            leaving=seats[-1].evaluate('seat.me.pid')
            seats[-1].evaluate('seat.leave()')
            h.wait_for_function("id=>!__offroad.K.S().roster.some(m=>m.p===id&&m.c!=='off')",arg=leaving)
            h.click('#btnResNext')
            h.wait_for_selector('.lpr-ft>.go:disabled')
            h.wait_for_function("document.querySelectorAll('.lpr-body .team-column>small').length===1")
        else:
            h.click('#btnResMenu');h.wait_for_selector('.lpr-ft>.go')
    orders=h.evaluate("""()=>Array.from({length:64},()=>__offroad.test.startingOrder(12))""")
    assert all(sorted(o)==list(range(12)) for o in orders) and len({o[0] for o in orders})>1
    h.evaluate("LpRoomsUI.room().close()")
    for seat in seats:seat.context.close()
    assert not errors,errors


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--screens',type=Path)
    parser.add_argument('--full-grid',action='store_true',help='Queue excess drivers as spectators before expanding the teams')
    args=parser.parse_args()
    with TemporaryDirectory(dir=layout['lib']['PUBLIC'].parent,prefix='.offroad-test-') as temp:
        fixture=Path(temp)/'index.html';fixture.write_text(game,encoding='utf8')
        with layout['local_relay'](fixture) as origin,sync_playwright() as pw:
            browser=pw.chromium.launch(channel='chrome',args=['--disable-renderer-backgrounding','--mute-audio'])
            try: run(origin,browser,args.screens,args.full_grid)
            finally: browser.close()
