"""땅 그림(/assets/offroad/ground) 받기 검사: 제때 옴 · 못 받음 · 달리는 중에 늦게 옴 · 화면 크기 바뀜 · 그림과 실제 바닥이 맞는지.
  python scripts/test-offroad-ground.py [캡처폴더]"""
import functools
import json
import re
import runpy
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

b = runpy.run_path(str(Path(__file__).with_name('test-offroad-trucks.py')))
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
START = """n=>{const {G}=__offroad;G.playlist=[n];document.querySelector('#soloRule').value='items';G.soloCount=4;__offroad.startSoloMatch();}"""
# 땅 한가운데 색: 그림이 깔렸으면 옛 색칠과 다르다. props = 소품까지 심은 그림인지
LOOK = """()=>{const t=__offroad.G.track,g=t.off.getContext('2d'),q=t.off.width/__offroad.bake.w,p=k=>{const s=t.sp[k],a=__offroad.proj(s.x,s.y,t.sampleH(s.x,s.y));return [...g.getImageData(a[0]*q|0,a[1]*q|0,1,1).data];};
  let empty=0;const d=g.getImageData(0,0,t.off.width,t.off.height).data;for(let i=3;i<d.length;i+=4)if(d[i]!==255)empty++;
  return {painted:!!t.painted,scale:q,empty,road:[40,150,300].map(p)};}"""


def main():
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(b['LocalFiles'], directory=str(b['PUBLIC'])))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = 'http://127.0.0.1:%d' % server.server_port
    html = b['GAME'].read_text('utf8')
    art = json.loads(re.search(r'/\*lp-ground-art:start\*/(.*?)/\*lp-ground-art:end\*/', html).group(1))
    spots = json.loads(re.search(r'/\*lp-ground-props:start\*/(.*?)/\*lp-ground-props:end\*/', html).group(1))
    ids = re.findall(r'^    id:"([\w-]+)",$', html, re.M)
    assert len(ids) == 14 and set(ids) | {'props'} == set(art) and set(spots['at']) == set(ids), 'every course needs its own ground'
    import hashlib
    for name, mark in art.items():
        assert hashlib.sha1((b['PUBLIC'] / 'assets/offroad/ground' / (name + '.webp')).read_bytes()).hexdigest()[:8] == mark, name + ': 굽고 나서 --pin 을 안 돌렸다'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--mute-audio'])

        def page(mode, size=(844, 390)):
            held = []
            context = browser.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=2, locale='ko-KR')
            context.add_init_script("for(const v of [3,4,5])localStorage.setItem('offroad.driveGuide.v'+v,'1')")
            p = context.new_page()
            p.errors = []
            p.on('pageerror', lambda e: p.errors.append(str(e)))

            def route(r):
                url = r.request.url
                if not url.startswith(origin) or (mode == 'none' and '/offroad/ground/' in url):
                    r.abort()
                elif mode == 'late' and '/offroad/ground/' in url:
                    held.append(r)
                else:
                    r.continue_()
            p.route('**/*', route)
            p.goto(origin + '/games/offroad/', wait_until='load')
            p.held = held
            return p

        def racing(p, course, after=.4):
            p.evaluate(START, course)
            p.wait_for_function("t=>__offroad.G.screen==='race'&&__offroad.G.raceElapsed>t", arg=after, timeout=30000)

        p = page('ready')
        good = {}
        for n in range(14):
            p.evaluate('n=>{__offroad.G.screen="menu";__offroad.loadGround(n);__offroad.G.track=__offroad.buildCourse(n);}', n)
            p.wait_for_function('()=>__offroad.G.track.painted', timeout=20000)
            good[n] = p.evaluate(LOOK)
            assert good[n]['empty'] == 0 and abs(good[n]['scale'] - 1.6) < .01, (n, good[n])
            # 그림과 실제 바닥이 어긋나지 않는지: 물 한가운데는 길보다 파랗고, 마른 길은 물색이 아니다
            wet = p.evaluate("""()=>{const o=__offroad,t=o.G.track,g=t.off.getContext('2d'),q=t.off.width/o.bake.w,rgb=(x,y)=>{const a=o.proj(x,y,t.sampleH(x,y)),d=g.getImageData(a[0]*q-2|0,a[1]*q-2|0,5,5).data;let r=0,b=0;for(let i=0;i<d.length;i+=4){r+=d[i];b+=d[i+2];}return (b-r)/25;};
              const seen=w=>{const a=o.proj(w.x,w.y,t.sampleH(w.x,w.y));return [-4,0,4].every(e=>t.sceneryDepth[(a[1]+e|0)*o.bake.w+(a[0]|0)]<=w.y+6);}; // 난간·언덕에 가리지 않은 물만
              const at=t.waterPools.filter(w=>seen(w)&&o.sampleWaterDepth(t.waterPools,w.x,w.y)>.5).map(w=>rgb(w.x,w.y)),dry=t.sp.filter((s,k)=>k%9===4&&!o.sampleWaterDepth(t.waterPools,s.x,s.y)).map(s=>rgb(s.x,s.y)).sort((a,b)=>a-b);
              return {at,dry:dry[dry.length>>1]};}""")
            assert wet['at'] and all(v > wet['dry'] + 18 for v in wet['at']), (ids[n], wet)
        assert not p.errors, p.errors
        racing(p, 1)
        assert p.evaluate(LOOK)['painted']
        if SHOTS:
            SHOTS.mkdir(parents=True, exist_ok=True)
            p.screenshot(path=str(SHOTS / 'ground-ready.png'))
        # 화면 크기가 바뀌어도 새 크기로 다시 깔린다
        p.set_viewport_size({'width': 900, 'height': 640})
        p.wait_for_function('()=>__offroad.CAM.h>500')
        p.wait_for_timeout(300)
        again = p.evaluate(LOOK)
        assert again['painted'] and again['empty'] == 0, again
        # 그림 메모리를 잃어도 같은 땅이 돌아온다
        p.evaluate("()=>{const t=__offroad.G.track;t.off.dispatchEvent(new Event('contextlost'));}")
        p.wait_for_function('()=>!__offroad.G.track.graphicsLost&&__offroad.G.track.painted')
        assert not p.errors, p.errors
        p.context.close()

        p = page('none')
        racing(p, 0)
        plain = p.evaluate(LOOK)
        assert not plain['painted'] and plain['empty'] == 0, plain
        if SHOTS:
            p.screenshot(path=str(SHOTS / 'ground-none.png'))
        assert not p.errors, p.errors
        p.context.close()

        p = page('late')
        racing(p, 0)
        before = p.evaluate('()=>{window.keptTrack=__offroad.G.track;return __offroad.G.track.painted||false;}')
        assert not before and p.held, 'the ground request never went out'
        for r in p.held:
            r.continue_()
        p.held.clear()
        p.wait_for_timeout(900)
        assert p.evaluate('()=>__offroad.G.track===keptTrack'), 'the ground changed under a driver'
        racing(p, 0)
        assert p.evaluate(LOOK)['painted'], 'the next race should use the ground that arrived'
        assert not p.errors, p.errors
        p.context.close()
        browser.close()
    server.shutdown()
    print('PASS ground art: 14 courses, resize, lost graphics, missing files, late files')


main()
