"""Verify the ten truck models and regenerate their paintable race sprites.

Run with Python, Playwright Chromium (or Chrome), and Pillow. No external network.
--refresh-atlas replaces only the inline raceAtlas WebP in the game HTML.
"""
import argparse
import base64
import functools
import io
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image
from playwright.sync_api import Error, sync_playwright

PUBLIC = Path(__file__).resolve().parents[1] / 'public'
GAME = PUBLIC / 'games/offroad/index.html'
HOOK = 'window.__offroad = {'
ATLAS = re.compile(r"(raceAtlas\.src='data:image/webp;base64,)[^']+")
TOOLS = """window.truckLab={photographTruck,truckSprite,raceAtlas,truckPaints,rasterCtx,
  makeTruckModel,VEHICLES,PALETTE,RACE_ELEVATION,tintRaceFrame,renderResultRows,drawTruckPicture,BUILT_TRUCKS,truckArt,truckArtJobs,truckPhotos,truckModels};"""

class LocalFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def handle(self):
        try:
            super().handle()
        except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError):
            pass

def bake(page, src):
    raw = page.evaluate("""() => {
      const {truckPaints,photographTruck,rasterCtx,RACE_ELEVATION,BUILT_TRUCKS}=truckLab;
      const n=94,atlas=document.createElement('canvas');
      atlas.width=n*12; atlas.height=n*4*BUILT_TRUCKS;
      const g=atlas.getContext('2d'),keep=truckPaints[0][0];
      try {
        for(let m=0;m<BUILT_TRUCKS;m++) for(let f=0;f<48;f++){
          const angle=f*Math.PI/24;
          truckPaints[0][0]=[0,0,0];photographTruck(m,0,angle,RACE_ELEVATION,n);
          const base=rasterCtx.getImageData(0,0,n,n);
          truckPaints[0][0]=[112,112,112];photographTruck(m,0,angle,RACE_ELEVATION,n);
          const grey=rasterCtx.getImageData(0,0,n,n);
          for(let i=0;i<base.data.length;i+=4) if(base.data[i+3])
            base.data[i+3]=255-Math.min(254,Math.round(Math.max(0,grey.data[i]-base.data[i])*(255/112)*.70));
          g.putImageData(base,n*(f%12),n*(m*4+Math.floor(f/12)));
        }
      } finally {truckPaints[0][0]=keep;}
      return atlas.toDataURL('image/png').split(',')[1];
    }""")
    atlas = Image.open(io.BytesIO(base64.b64decode(raw)))
    buf = io.BytesIO()
    # Keep the alpha paint coefficient separate from RGB. Lossy WebP uses
    # chroma subsampling, which bleeds paint into rubber at this sprite size.
    rgb = [min(255,round(v/6)*6) for v in range(256)]
    gain = [min(255,round(v/2)*2) for v in range(256)]
    atlas = atlas.convert('RGBA').point(rgb*3 + gain)
    atlas.save(buf, 'WEBP', lossless=True, method=6, exact=True)
    encoded = base64.b64encode(buf.getvalue()).decode('ascii')
    out, count = ATLAS.subn(lambda m: m[1]+encoded, src)
    assert count == 1
    GAME.write_bytes(out.encode('utf8'))
    print(f'Updated 240 paintable directional sprites ({len(buf.getvalue()):,} bytes).')

def verify(pg):
    pg.evaluate('truckLab.raceAtlas.decode()')
    assert pg.evaluate('[truckLab.raceAtlas.naturalWidth,truckLab.raceAtlas.naturalHeight]') == [1128,1880]
    pg.click('#btnGarage')
    assert pg.locator('#mpVehGrid [data-veh]').count() == 10
    for model in range(10):
        pg.locator(f'#mpVehGrid [data-veh="{model}"]').click()
        assert pg.evaluate('__offroad.G.myVeh') == model
        assert pg.locator(f'#mpVehGrid [data-veh="{model}"]').get_attribute('aria-pressed') == 'true'
        row = pg.evaluate("""async m=>{
          const {makeTruckModel,VEHICLES,PALETTE,photographTruck,rasterCtx,tintRaceFrame,RACE_ELEVATION,BUILT_TRUCKS}=truckLab;
          // The three files of a truck: its model (the newer five), the sheet for the race and the close-up sheet.
          for(const part of [...m<BUILT_TRUCKS?[]:['mesh'],'race','close'])
            if(!await truckLab.truckArt(m,part))throw Error('missing '+part+' for '+VEHICLES[m].id);
          const mesh=m<BUILT_TRUCKS?makeTruckModel(VEHICLES[m],m):truckLab.truckModels.get(m),verts=mesh.v.length/7;
          if(verts>=65536||!mesh.v.every(Number.isFinite)||mesh.indices.some(x=>x>=verts))
            throw Error('Invalid indexed mesh: '+VEHICLES[m].id);
          let photoMargin=99,photoPaint=1e9;
          for(const close of [false,true])for(let step=0;step<48;step+=close?5:1){
            const data=[2,3].map(paint=>{const c=truckLab.truckSprite(m,paint,step*Math.PI/24,close);
              return {w:c.width,d:c.getContext('2d').getImageData(0,0,c.width,c.height).data};});
            const w=data[0].w;let changed=0,seen=0;
            for(let i=0;i<data[0].d.length;i+=4)if(data[0].d[i+3]){
              const x=(i/4)%w,y=Math.floor(i/4/w);seen++;photoMargin=Math.min(photoMargin,x,w-1-x,y,w-1-y);
              if(Math.abs(data[0].d[i]-data[1].d[i])+Math.abs(data[0].d[i+2]-data[1].d[i+2])>60)changed++;}
            if(w!==(close?184:112)||seen<w*w*.1)throw Error('bad photo '+[m,close,step,w,seen]);
            photoPaint=Math.min(photoPaint,changed/seen);
          }
          if(photoMargin<1||photoPaint<.08)throw Error('photo touches its cell or shows no paint '+[m,photoMargin,photoPaint]);
          if(m>=BUILT_TRUCKS)return {id:VEHICLES[m].id,verts,photoMargin,photoPaint:+photoPaint.toFixed(2)};
          let maxErr=0,minOverlap=1,minMargin=94;
          for(let step=0;step<48;step++){
            const paint=step%12;
            const small=tintRaceFrame(m,paint,step).data;
            photographTruck(m,paint,step*Math.PI/24,RACE_ELEVATION,94);
            const live=rasterCtx.getImageData(0,0,94,94).data;
            let intersection=0,union=0,err=0;
            for(let i=0;i<live.length;i+=4){
              const a=live[i+3]!==0,b=small[i+3]!==0;
              if(a||b)union++;
              if(a){
                const x=(i/4)%94,y=Math.floor(i/376);
                minMargin=Math.min(minMargin,x,93-x,y,93-y);
              }
              if(a&&b){intersection++;for(let k=0;k<3;k++)err+=Math.abs(live[i+k]-small[i+k]);}
            }
            if(!intersection)throw Error('Empty frame');
            minOverlap=Math.min(minOverlap,intersection/union);
            maxErr=Math.max(maxErr,err/(intersection*3));
          }
          return {id:VEHICLES[m].id,verts,photoMargin,photoPaint:+photoPaint.toFixed(2),minOverlap,maxErr,minMargin};
        }""",model)
        print(row, flush=True)
        assert model>4 or row['minOverlap'] > .99 and row['maxErr'] < 4 and row['minMargin'] >= 1, row

    # Repaint the selected miniature as well as the garage. Check both race
    # result tabs with ten drivers who have chosen different body colours.
    selected='#mpVehGrid .on canvas'
    before=pg.locator(selected).evaluate('c=>c.toDataURL()')
    pg.locator('[aria-controls="mainPaint"]').click()
    pg.wait_for_function("showroomCv.height===Math.round(showroomCv.clientHeight*Math.min(2,devicePixelRatio))")
    pg.evaluate("window.beforePreview=showroomCv.toDataURL()")
    pg.locator('#colorRow [aria-label="blue"]').click()
    pg.wait_for_function("showroomCv.toDataURL()!==window.beforePreview")
    assert pg.locator(selected).evaluate('c=>c.toDataURL()') != before
    assert pg.evaluate('__offroad.G.myColor!==2')
    assert pg.locator('.sr-paint').evaluate("picker=>showroomCv.offsetHeight<=picker.offsetTop+1")
    pg.locator('#mainPaint .paint-apply').click()
    assert not pg.locator('#mainPaint').is_visible()
    pg.click('#btnMpCfgDone')
    pg.reload(wait_until='domcontentloaded');pg.click('#chooseSolo')
    pg.wait_for_function('__offroad.G.myVeh===9 && __offroad.G.myColor===2')
    assert pg.evaluate("""async()=>{
      for(let i=0;i<10;i++)await truckLab.truckArt(i,'race');
      const {G}=__offroad,rows=truckLab.VEHICLES.map((v,i)=>({rank:i+1,slot:i,name:v.id,
        colorIdx:(i+2)%12,vIdx:i,finishMs:60000+i,totalMs:90000+i,pts:18-i}));
      G.lastRaceRows=G.lastOverallRows=rows;
      for(const tab of ['race','overall']){
        G.resTab=tab;truckLab.renderResultRows();
        const photos=[...document.querySelectorAll('#resList .res-truck')];
        if(photos.length!==rows.length)return false;
        for(let i=0;i<photos.length;i++){
          const expected=document.createElement('canvas');expected.width=expected.height=80;
          expected.getContext('2d').drawImage(truckLab.truckSprite(i,(i+2)%12,2.56),0,0,80,80);
          if(expected.toDataURL()!==photos[i].toDataURL())return false;
        }
      }
      return true;
    }""")
    print('Selected paint persists and both result tabs show the chosen truck and paint for each driver.')


def verify_resume(pg):
    pg.reload(wait_until='domcontentloaded');pg.click('#chooseSolo')
    pg.wait_for_function('!!window.__offroad')
    pg.evaluate('truckLab.raceAtlas.decode()')
    pg.evaluate("""()=>{
      const g=__offroad.G;g.playlist=[13];g.soloCount=12;g.viewMode='whole';
      __offroad.startSoloMatch();window.driversBefore=g.cars;
      window.dispatchEvent(new Event('blur'));
      window.frameChecksums=()=>{
        const sums=[];
        for(const close of [false,true])for(let i=0;i<10;i++){
          const c=truckLab.truckSprite(i,i,.4*i,close),pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
          let sum=0;for(let j=0;j<pixels.length;j+=4)if(pixels[j+3])sum+=pixels[j]+pixels[j+1]+pixels[j+2];
          sums.push(sum);
        }
        return sums;
      };
    }""")
    pg.evaluate('Promise.all([...truckLab.truckArtJobs.values()].map(j=>j.work))')
    baseline=pg.evaluate('frameChecksums()')
    assert min(baseline)>0,baseline
    assert pg.evaluate("""()=>{
      // The screen may restore before the offscreen upload surface.
      const proto=CanvasRenderingContext2D.prototype,original=proto.isContextLost;
      const c=document.createElement('canvas');c.width=c.height=94;
      const g=c.getContext('2d',{willReadFrequently:true});
      try{
        proto.isContextLost=function(){return !this.canvas.isConnected || original.call(this);};
        truckLab.drawTruckPicture(g,2,3,.6,false,0,0,94,94);
        return g.getImageData(0,0,94,94).data.filter((v,i)=>i%4===3&&v>0).length>1000;
      }finally{proto.isContextLost=original;}
    }""")
    session=pg.context.new_cdp_session(pg)
    for index,(hide,show) in enumerate([('pagehide','pageshow'),('freeze','resume'),('pagehide','pageshow')]):
        # A restored 2D context can have the same size with a transparent bitmap.
        # Wipe already-used frames, the visible canvas and the course, keeping the JS race intact.
        pg.evaluate("""hide=>{
          (hide==='freeze'?document:window).dispatchEvent(new Event(hide));
          for(const close of [false,true])for(let i=0;i<10;i++){
            const c=truckLab.truckSprite(i,i,.4*i,close);c.width=c.width;
          }
          const g=__offroad.G;g.track.off.width=g.track.off.width;cv.width=0;
        }""",hide)
        session.send('Page.setWebLifecycleState',{'state':'frozen'})
        session.send('Page.setWebLifecycleState',{'state':'active'})
        pg.evaluate("show=>(show==='resume'?document:window).dispatchEvent(new Event(show))",show)
        resume=pg.locator('#soloResume')
        resume.wait_for(state='visible')
        center=resume.evaluate("""button=>{const r=button.getBoundingClientRect();
          return [Math.abs(r.x+r.width/2-innerWidth/2),Math.abs(r.y+r.height/2-innerHeight/2)];}""")
        assert max(center)<32,center
        pg.wait_for_function("""()=>{const t=__offroad.G.track;return t.off.getContext('2d').getImageData(0,0,1,1).data[3]===255}""")
        assert pg.evaluate('frameChecksums()')==baseline
        assert pg.evaluate('driversBefore===__offroad.G.cars && driversBefore.length===12 && !driversBefore.some(c=>c.retired)')
        if index==0:
            # Spend longer away than the full starting countdown, then resume the same grid.
            pg.wait_for_timeout(2700)
            assert pg.evaluate("__offroad.G.screen==='count' && __offroad.G.raceElapsed===0")
            resume.tap()
            assert pg.evaluate("__offroad.G.screen==='count'")
        else:
            resume.tap()
        assert not resume.is_visible()
        pg.wait_for_function("__offroad.G.screen==='race' && __offroad.G.raceElapsed>.1")
    print('Countdown and race resumed only after RESUME. All truck sprites, terrain and 12 original drivers survived three background returns.')

def run(refresh=False, callback=None, src_path=None):
    with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(LocalFiles,directory=str(PUBLIC))) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                try:
                    browser=pw.chromium.launch(channel='chrome',args=['--mute-audio'])
                except Error:
                    browser=pw.chromium.launch(args=['--mute-audio'])
                try:
                    pg=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,
                                        has_touch=True,reduced_motion='reduce',locale='ko-KR')
                    origin=f'http://127.0.0.1:{server.server_port}'
                    src=(src_path or GAME).read_text(encoding='utf8')
                    assert src.count(HOOK)==1
                    pg.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
                    pg.route('**/games/offroad/',lambda r:r.fulfill(
                        body=src.replace(HOOK,TOOLS+HOOK),content_type='text/html; charset=utf-8'))
                    pg.goto(origin+'/games/offroad/',wait_until='domcontentloaded')
                    pg.wait_for_function('!!window.__offroad')
                    pg.click('#chooseSolo');pg.click('#guideDone')
                    if callback:
                        callback(pg)
                    elif refresh:
                        bake(pg,src)
                    else:
                        verify(pg)
                        verify_resume(pg)
                finally:
                    browser.close()
        finally:
            server.shutdown()

if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh-atlas',action='store_true')
    run(parser.parse_args().refresh_atlas)
