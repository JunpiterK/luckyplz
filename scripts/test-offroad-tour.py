"""Online tour on the local relay: equal trucks on every course, reversed grids, and a last course that counts double."""
import runpy
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

teams = runpy.run_path(str(Path(__file__).with_name('test-offroad-teams.py')))
layout, visit = teams['layout'], teams['visit']
screens = Path(sys.argv[1]) if len(sys.argv) > 1 else None
PTS = [15, 12, 10]


def finish(host, order):
    return host.evaluate("""order=>{
      const {G,K,test}=__offroad;
      order.forEach((name,i)=>test.mpHostRecordFinish(G.cars.find(c=>c.name===name).id,60000+i*500));
      return K.S().game.res.map(r=>[r.name,r.rank,r.gainPts,r.pts]);
    }""", order)


def run(origin, browser):
    errors = []
    pages = [visit(browser, origin, lang, errors) for lang in ('ko', 'en', 'ja')]
    host, names = pages[0], ['Host', 'Ann', 'Ben']
    host.click('#btnMpCreate'); host.select_option('#roomAccess', 'hidden'); host.click('#roomContinue')
    host.fill('.lpr-prof input', 'Host'); host.click('.lpr-create-sheet .go')
    host.wait_for_function('window.LpRoomsUI?.room()?.isHost')
    code = host.evaluate('LpRoomsUI.room().code')
    for page, name in zip(pages[1:], names[1:]):
        page.click('#btnMpJoin'); page.fill('.lpr-cells input', code)
        page.fill('.lpr-prof input', name); page.click('.lpr-join-sheet .pri')
        page.click('.lpr-ft>button[aria-pressed="false"]')
    label = host.evaluate("""()=>{const o=[...document.querySelectorAll('.lpr-settings [data-key="mode"] option')];
      return o.map(x=>x.textContent);}""")
    assert '점수 2배' in label[1] and '상점' not in ''.join(label), label
    host.select_option('.lpr-settings [data-key="mode"]', index=1)
    host.wait_for_function('__offroad.K.canStart()'); host.click('.lpr-ft>.go')

    def state(page):
        return page.evaluate("""()=>{const {G,K}=__offroad,g=K.S().game;
          return {round:G.gpRound,total:G.gpTotal,grid:g.gridOrder.map(s=>G.cars[s].name),
            trucks:G.cars.map(c=>[JSON.stringify(c.upg),c.nitro-(c.veh.bonusNitro||0),c.cash]),cash:!document.querySelector('#hudCash').hidden};}""")

    # The driver who loses the first two courses wins the tour on the last one.
    plan = [['Host', 'Ann', 'Ben'], ['Host', 'Ben', 'Ann'], ['Ben', 'Ann', 'Host']]
    points = dict.fromkeys(names, 0)
    for n, order in enumerate(plan, 1):
        for page in pages:
            page.wait_for_function("n=>__offroad.G.gpRound===n && ['count','race'].includes(__offroad.G.screen)", arg=n)
        views = [state(p) for p in pages]
        assert views[0]['total'] == 3 and all(v['grid'] == views[0]['grid'] for v in views), views
        for view in views:
            assert view['trucks'] == [['{"eng":2,"spd":2,"tir":2,"spr":2}', 10, 0]] * 3 and not view['cash'], view
        if n > 1:
            assert views[0]['grid'] == standings[::-1], (n, views[0]['grid'], standings)
        # A driver who spends the whole tank and picks up a fortune gains nothing for the next course.
        host.evaluate("()=>{const c=__offroad.G.cars[__offroad.G.mySlot];c.nitro=0;c.cash=90000;c.upg.eng=5;}")
        rows = finish(host, order)
        for i, name in enumerate(order):
            points[name] += PTS[i]*(2 if n == 3 else 1)
        assert [r[0] for r in rows] == order and {r[0]: r[3] for r in rows} == points, rows
        standings = [r['name'] for r in host.evaluate('__offroad.K.S().game.ov')]
        for page, name in zip(pages, names):
            page.wait_for_function("__offroad.G.screen==='result'")
            chips = page.locator('#resChase span').all_inner_texts()
            if n == 3:
                assert not chips and page.evaluate("__offroad.G.resTab") == 'overall', chips
                continue
            leader = standings[0]
            gap = points[leader]-points[name] if name != leader else points[leader]-points[standings[1]]
            assert str(gap) in chips[0] and str(standings[::-1].index(name)+1) in chips[1], (name, chips)
            assert len(chips) == (3 if n == 2 else 2), chips
        if screens:
            screens.mkdir(parents=True, exist_ok=True)
            for page, name in zip(pages, names):
                page.screenshot(path=str(screens/f'tour-{n}-{name}.png'))
        if n < 3:
            host.click('#btnResNext')
    assert standings[0] == 'Ben' and points == {'Host': 50, 'Ann': 46, 'Ben': 52}, points
    assert not errors, errors
    print('Three courses: equal trucks, reversed grids, double points last; the last driver after two courses can still win.', points)


if __name__ == '__main__':
    with TemporaryDirectory(dir=layout['lib']['PUBLIC'].parent, prefix='.offroad-test-') as temp:
        fixture = Path(temp)/'index.html'; fixture.write_text(teams['game'], encoding='utf8')
        with layout['local_relay'](fixture) as origin, sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chrome', args=['--disable-renderer-backgrounding', '--mute-audio'])
            try: run(origin, browser)
            finally: browser.close()
