"""Listen to/test the actual Offroad Web Audio graph in Chrome. Requires Playwright and NumPy.
--samples FILE.wav writes five consecutive, unnormalized garage auditions, in picker order.
"""
import argparse
import base64
import functools
import json
import re
import runpy
import threading
import wave
from http.server import ThreadingHTTPServer
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright


RATE = 32000
base = runpy.run_path(str(Path(__file__).with_name('test-offroad-trucks.py')))
html = base['GAME'].read_text('utf8')
voices = re.findall(r"id:'(\w+)', icon:",html.split('const VEHICLES = [',1)[1].split('function vehName',1)[0])
synth = html[html.index('let engineMix='):html.index('/* ════════════ 3b. BGM')]
demo = html[html.index('const ENGINE_DEMO_SECONDS='):html.index('function triggerShowroomNitro()')]
parser=argparse.ArgumentParser()
parser.add_argument('--samples',type=Path)
parser.add_argument('--air-hover-preview',type=Path,metavar='FILE.wav',
                    help='Write the five-second jet discharge from the game audio graph')
parser.add_argument('--course-preview',type=Path)
args=parser.parse_args()
server = ThreadingHTTPServer(('127.0.0.1',0),functools.partial(base['LocalFiles'],directory=str(base['PUBLIC'])))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(server.server_port)
harness="""<script>const VEHICLES=IDS.map(id=>({id}));
const off=new OfflineAudioContext(1,32000*(location.search==='?hover' ? 6 : 4),32000);let clock=0;
window.AudioContext=function(){return new Proxy(off,{get(target,k){
 if(k==='currentTime')return clock;if(k==='state')return 'running';
 const v=Reflect.get(target,k,target);return typeof v==='function'?v.bind(target):v;}});};
let seed=4321;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
SYNTH
DEMO
async function renderVoice(i,mode,level){
 engineMix=level;SND.unlock();
 for(let n=0;n<240;n++){clock=n/60;
  if(clock>=3.4){SND.stopEngine();break;}
  const d=engineDemo(clock);let speed=d.rev,o={vehicle:i,throttle:d.throttle,preview:true};
  if(mode==='rpm'){speed=(3200-RPMS[i][0])/(RPMS[i][1]-RPMS[i][0]);o.throttle=true;}
  if(mode==='race'){speed=Math.min(1.12,clock*.7);o={vehicle:i,throttle:true,soil:'gravel',wheelspin:.25};}
  SND.updateEngine(speed,mode==='race'&&clock>1.95,true,o);
 }
 return renderSamples();
}
async function renderCue(kind){
 SND.unlock();SND.stopEngine();clock=.12;
 if(kind==='blast')SND.missileBlast(1);
 else if(kind==='launch')SND.missileLaunch(1);
 else if(kind==='boost')SND.nitro(.68);
 else if(kind==='draft')SND.slipstream();
 else if(kind==='crate'||kind==='magnetic'||kind==='farCrate')SND.cratePickup(kind==='farCrate'?.2:1,0,kind==='magnetic');
 else SND.itemHit(kind);
 return renderSamples();
}
async function renderHover(mode){
 SND.unlock();SND.stopEngine();clock=.12;
 SND.airJet(0,9000,mode==='late'?3.3:0,.86,0);
 if(mode==='repeat')for(let i=1;i<288;i++){
   clock=.12+i/60;SND.airJet(0,9000,i/60,.86,0);
 }
 if(mode==='cut'){clock=1.12;SND.airJet(0,null);}
 return renderSamples();
}
async function renderSamples(){
 const a=(await off.startRendering()).getChannelData(0);
 const bytes=new Uint8Array(a.buffer);let str='';
 for(let j=0;j<bytes.length;j+=0x4000)str+=String.fromCharCode(...bytes.subarray(j,j+0x4000));return btoa(str);
}</script>"""
rpms=re.findall(r"\b(?:raptor|arctic|dune|swamp|viper|stomper|marsh|octa|whiteout|rescue):\{idle:(\d+),limit:(\d+)",synth)
assert len(voices)==len(rpms)==10
harness=harness.replace('IDS',json.dumps(voices)).replace('SYNTH',synth).replace('DEMO',demo).replace('RPMS',json.dumps(rpms))

def band_power(x):
    window=np.hanning(len(x));p=np.abs(np.fft.rfft(x*window))**2
    f=np.fft.rfftfreq(len(x),1/RATE)
    bounds=[90,180,320,520,820,1300,2200,3800]
    vals=np.array([p[(f>=lo)&(f<hi)].sum() for lo,hi in zip(bounds,bounds[1:])])
    return 10*np.log10((vals+1e-9)/(vals.sum()+1e-9))

def rms(x):return float(np.sqrt(np.mean(x*x)))

try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',args=['--mute-audio'])
  ctx=b.new_context(viewport={'width':844,'height':390},is_mobile=True,has_touch=True,locale='ko-KR',device_scale_factor=1)
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
  g=ctx.new_page()
  g.route('**/engine-lab*',lambda r:r.fulfill(body=harness,content_type='text/html; charset=utf-8'))
  def voice(i,mode,level=1):
   g.goto(origin+'/engine-lab')
   return np.frombuffer(base64.b64decode(g.evaluate('([i,m,v])=>renderVoice(i,m,v)',[i,mode,level])),dtype='<f4')
  samples=[];spectra=[];race_levels=[]
  for i,name in enumerate(voices):
   d=voice(i,'garage');constant=voice(i,'rpm');race=voice(i,'race')
   assert all(np.isfinite(x).all() and .001<rms(x)<.10 and np.max(np.abs(x))<.32 for x in [d,constant,race])
   assert np.max(np.abs(d[-3200:]))<.0001
   spectra.append(band_power(constant[RATE:RATE*3]));samples.append(d)
   race_levels.append(rms(race[RATE:RATE*3]));print(name,'race RMS dBFS',round(20*np.log10(race_levels[-1]),1))
  assert np.max(np.abs(voice(4,'race',0)))<.00001,'Slider zero must also silence gear changes and turbo'
  phone_distance=[round(float(np.sqrt(np.mean((a-c)**2))),2) for i,a in enumerate(spectra) for c in spectra[:i]]
  print('Equal-RPM band differences (dB):',phone_distance)
  assert min(phone_distance)>1.4
  cues={}
  for name in ['launch','blast','boost','draft','block','medkit','rally','oil','spike','stun','spin','crate','magnetic','farCrate']:
   g.goto(origin+'/engine-lab')
   signal=np.frombuffer(base64.b64decode(g.evaluate('name=>renderCue(name)',name)),dtype='<f4')
   assert np.isfinite(signal).all() and .001<rms(signal[:RATE]) and np.max(np.abs(signal))<.98,name
   assert np.max(np.abs(signal[RATE*2:]))<.0001,name
   cues[name]=signal
  # The blast has a low body, the launch a rising pitch, and boost carries through the charge.
  impact=cues['blast'][int(.14*RATE):int(.36*RATE)]
  launch=cues['launch'][int(.14*RATE):int(.36*RATE)]
  assert band_power(impact)[0]-band_power(launch)[0]>5
  assert rms(cues['boost'][int(.56*RATE):int(.76*RATE)])>.003
  def segment(sound,start,end):return sound[round((.12+start)*RATE):round((.12+end)*RATE)]
  crate=cues['crate']
  assert min(rms(segment(crate,lo,hi)) for lo,hi in [(0,.04),(.04,.075),(.092,.115),(.15,.20)])>.003
  assert rms(segment(cues['farCrate'],0,.20))<rms(segment(crate,0,.20))*.45
  assert rms(segment(cues['magnetic'],.27,.32))>rms(segment(crate,.27,.32))*2
  assert np.max(np.abs(segment(cues['magnetic'],.50,.90)))<.0001
  print('Action cues rendered, including the supply case latch, body, lid and magnetic catch.',flush=True)
  def hover(mode):
   g.goto(origin+'/engine-lab?hover')
   return np.frombuffer(base64.b64decode(g.evaluate('mode=>renderHover(mode)',mode)),dtype='<f4')
  full=hover('full')
  assert np.isfinite(full).all() and np.max(np.abs(full))<.99
  first,second,steady,late_steady,vent=[rms(segment(full,start,end)) for start,end in
                                       [(.015,.060),(.162,.207),(1.35,1.45),(3.6,4.1),(4.81,4.85)]]
  assert min(first,second)>steady*1.35 and min(steady,late_steady)>.018
  assert vent>rms(segment(full,4.76,4.78))*1.3
  assert np.max(np.abs(segment(full,5.05,5.65)))<.0001
  assert np.array_equal(full,hover('repeat')),'Repeated snapshots restarted the air discharge'
  late=hover('late')
  assert np.corrcoef(segment(full,3.6,4.1),segment(late,.3,.8))[0,1]>.99,'Mid-hover resume repeated the opening puff'
  assert np.max(np.abs(segment(hover('cut'),1.12,4.9)))<.0001,'Interrupted jet kept playing'
  if args.air_hover_preview:
   args.air_hover_preview.parent.mkdir(parents=True,exist_ok=True)
   with wave.open(str(args.air_hover_preview),'wb') as w:
    w.setparams((1,2,RATE,0,'NONE','not compressed'))
    w.writeframes((full[:int(5.30*RATE)]*32767).astype('<i2').tobytes())
  print('Five-second pneumatic jet, opening puffs, sustained airflow, final vent, interruption and late resume passed.',flush=True)
  # Compare each soundtrack at its race entry plus six seconds, at the production race gain.
  gain=float(re.search(r'const VOL = \{ race:([\d.]+)',html)[1])
  songs=[(int(n),float(at)) for n,at in re.findall(r'\{ n:(\d+),\s*at:(\d+)',html.split('const SONGS = {')[1].split('};',1)[0]) if n not in ['5','10']]
  assert len(songs)>=7
  bg=g.evaluate("""async ([songs,gain])=>{const levels=[];for(const [n,s] of songs){
   const res=await fetch('/assets/bgm/offroad/track'+n+'.mp3');if(!res.ok)throw Error(n);
   const buf=await off.decodeAudioData(await res.arrayBuffer());let sum=0,count=0;
   for(let ch=0;ch<buf.numberOfChannels;ch++){const a=buf.getChannelData(ch);for(let j=(s+6)*buf.sampleRate;j<(s+9)*buf.sampleRate;j+=4){sum+=a[j]*a[j];count++;}}
   levels.push(Math.sqrt(sum/count)*gain);}return levels;}""",[songs,gain])
  gap=20*np.log10(min(bg)/max(race_levels));print('Quietest sampled race music vs loudest truck (dB RMS)',round(float(gap),1));assert gap>5
  if args.samples:
   args.samples.parent.mkdir(parents=True,exist_ok=True)
   with wave.open(str(args.samples),'wb') as w:
    w.setparams((1,2,RATE,0,'NONE','not compressed'));w.writeframes((np.concatenate(samples)*32767).astype('<i2').tobytes())
  # Test the real page, including input gestures, garage/race profile dispatch and both preset toolbars.
  page=ctx.new_page()
  instrumented=html.replace('get active(){ return engActive; },','get active(){ return engActive; }, get testVoice(){return lastMotor;},')
  page.route('**/games/offroad/?*',lambda r:r.fulfill(body=instrumented,content_type='text/html; charset=utf-8'))
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(origin+'/games/offroad/?lang=ko',wait_until='domcontentloaded')
  page.wait_for_function('!!window.__offroad')
  page.click('#chooseSolo');page.click('#guideDone')
  for i,name in enumerate(voices):
   page.click('#btnGarage');page.locator('#mpVehGrid [data-veh]').nth(i).click();page.click('#btnMpCfgDone');page.click('#openSettings');page.click('#btnEngineListen')
   page.wait_for_function('id=>__offroad.SND.active && __offroad.SND.testVoice===id',arg=name)
   page.click('.settings-done')
  page.wait_for_function('!__offroad.SND.active',timeout=6500)
  for w,h in [(390,844),(844,390)]:
   page.set_viewport_size({'width':w,'height':h});page.locator('#btnCourseToggle').click()
   for bar in ['#coursePresets','#mpPresets']:
    assert page.locator(bar+' .cp-btn').evaluate_all("""els=>els.length===4&&els.every(e=>{const s=getComputedStyle(e);return s.color==='rgb(0, 0, 0)'&&s.borderTopColor===s.color&&parseFloat(s.borderTopWidth)>=2;})""")
   page.locator('#coursePresets [data-preset=rand3]').click();assert page.locator('#coursePresets [aria-pressed=true]').get_attribute('data-preset')=='rand3'
   if args.course_preview and w>h: args.course_preview.parent.mkdir(parents=True,exist_ok=True);page.screenshot(path=str(args.course_preview))
   page.locator('#courseGrid .c-item.on').first.click();assert not page.locator('#coursePresets [aria-pressed=true]').count()
   page.locator('#coursePresets [data-preset=fullTour]').click();assert page.locator('#courseGrid .c-item.on').count()==14
   page.locator('#courseDone').click()
  page.locator('#btnSoloStart').click();page.wait_for_function("__offroad.G.screen==='race'&&__offroad.SND.testVoice==='rescue'&&__offroad.SND.active")
  assert not errors,errors
  b.close()
finally:server.shutdown()
