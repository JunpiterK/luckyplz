"""충돌이 자연스러운지, 무거운 차가 팀전에서 제 몫을 하는지 게임의 봇으로 잰다 (약 1분).

  python scripts/offroad_art/measure_contact.py                 표 넷: 부딪힘 · 길막기 · 출발 자리 · 팀 조합
  python scripts/offroad_art/measure_contact.py --only hits     하나만 (hits | block | grid | teams)
  python scripts/offroad_art/measure_contact.py --patch t.js    VEHICLES 값을 바꿔 보고 잰다
  python scripts/offroad_art/measure_contact.py --tip 90        구르기 한계(TIP_SPEED)를 바꿔 보고 잰다

부딪힘: 스치기·뒤에서 받기·뒤 모서리·옆으로 밀기·옆구리 들이받기·정면·가로로 선 차에 박기를 한 번씩 만들어 첫 충돌만 본다.
길막기: 앞선 편의 한 대가 길에 가로로 5초 서 있을 때 뒤따르던 상대 넷이 늦어지는 시간 (안 막았을 때와 견준다).
팀 조합: 4대4 를 14개 코스에서 여섯 판씩 달려 순위 합을 견준다(코스마다 혼자 달려 가장 빠른 가벼운 차·무거운 차로 짠다).
봇은 일부러 막거나 들이받지 않으므로 무거운 차의 몫은 실제보다 작게 나온다."""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

from page import game

NAMES = 'VEHICLES,TYRES,stepAI,stepCarPhysics,makeCar,placeGrid,resolveCollisions,tumbling,raceClockSet:v=>{fakeClock=v},reseed:n=>{rng=mulberry(n)}'
SETUP = """window.L=lab;window.Gm=__offroad.G;
window.seedRandom=n=>{L.reseed(n);let s=n;Math.random=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);};
window.V=id=>L.VEHICLES.findIndex(v=>v.id===id);
window.field=(tr,ids,teams)=>{const cars=ids.map((id,i)=>L.makeCar(i,{vIdx:V(id),isBot:true,applyVehBonus:true,team:teams?teams[i]:null,upg:{eng:1,spd:1,tir:1,spr:1}}));
 Gm.cars=cars;Gm.mySlot=-1;Gm.pickups=[];Gm.parts=[];Gm.floats=[];L.placeGrid(tr,cars);cars.forEach((c,i)=>{c.aiSkill=1;c.aiLine=[0,18,-18,9,-9][i%5];});return cars;};
window.tick=(tr,ms)=>{const dt=1/60;L.raceClockSet(ms);Gm.raceElapsed=ms/1000;for(const c of Gm.cars){if(c.parked)c.inGas=false;else L.stepAI(c,tr,dt);
  if(c.parked){c.vx*=.85;c.vy*=.85;c.inL=c.inR=false;c.inBrk=true;}L.stepCarPhysics(c,tr,dt,ms);}
 L.resolveCollisions(ms);if(Gm.parts.length>200)Gm.parts.length=0;Gm.floats.length=0;};
window.course=i=>{const tr=Gm.track=__offroad.buildCourse(i);Gm.lapsTotal=3;Gm.online=false;Gm.rule='clean';Gm.raceStartAt=0;Gm.screen='race';Gm.botLevel=8;return tr;};"""
HITS = """()=>{const out=[],tr=course(0);
 let best=0,at=0;for(let k=0;k<tr.N;k++){let n=0;while(n<tr.N&&Math.cos(tr.sp[(k+n)%tr.N].ang-tr.sp[k].ang)>.995)n++;if(n>best){best=n;at=k;}}
 const k0=(at+Math.round(best*.3))%tr.N,s=tr.sp[k0];
 // each row: the struck truck drives along the road at 190; the other one starts at (along,side) with its own heading and speed
 const ways={scrape:[4,-34,.06,200],rear:[-62,0,0,290],corner:[-58,-15,.05,290],nudge:[4,-42,.25,200],ram:[-14,-48,.55,235],tbone:[0,-62,Math.PI/2,200],headon:[78,0,Math.PI,190]};
 const wall={wall:[70,0,Math.PI/2,0],wall45:[70,0,Math.PI/4,0]};
 for(const [hit,by] of [['viper','octa'],['viper','swamp'],['viper','raptor'],['viper','viper'],['raptor','octa'],['raptor','raptor'],['octa','viper'],['octa','octa']])
  for(const [name,[along,side,turn,speed]] of Object.entries({...ways,...wall})){
   seedRandom(77);const [a,b]=field(tr,[hit,by]);
   const put=(c,u,w,ang,v)=>{c.x=s.x+s.tx*u+s.nx*w;c.y=s.y+s.ty*u+s.ny*w;c.spIdx=k0;c.ang=s.ang+ang;c.vx=Math.cos(c.ang)*v;c.vy=Math.sin(c.ang)*v;c.tumble=null;};
   put(a,0,0,0,190);put(b,along,side,turn,speed);let ms=100000,first=null;
   for(let n=0;n<50&&!first;n++){const v=[a.vx,a.vy],w=a.collisionYaw;ms+=1000/60;L.raceClockSet(ms);for(const c of [a,b]){c.x+=c.vx/60;c.y+=c.vy/60;}
    L.resolveCollisions(ms);const du=(a.vx-v[0])*s.tx+(a.vy-v[1])*s.ty,dw=(a.vx-v[0])*s.nx+(a.vy-v[1])*s.ny;
    if(Math.hypot(du,dw)>3)first=[Math.round(du),Math.round(dw),+(a.collisionYaw-w).toFixed(1),a.tumble?+a.tumble.turns.toFixed(2):0,b.tumble?+b.tumble.turns.toFixed(2):0];}
   out.push([hit,by,name,...(first||[0,0,0,0,0])]);}
 return out;}"""
BLOCK = """()=>{const out=[];
 for(const i of [0,2,5,8,12])for(const wall of ['viper','raptor','stomper','swamp','octa']){
  const tr=course(i),step=tr.totalLen/tr.N;
  const run=block=>{let sum=0,rolls=0,stuck=0;for(let q=0;q<3;q++){seedRandom(500+q*31);const cars=field(tr,[wall,'viper','dune','raptor','arctic'],['blue','red','red','red','red']);
    const w=cars[0],k0=Math.round(tr.N*(.12+.11*q));
    const s=tr.sp[k0];w.x=s.x;w.y=s.y;w.spIdx=k0;w.ang=s.ang+(block?Math.PI/2:0);w.parked=block;if(!block){w.x=w.y=-9999;w.retired=true;}
    cars.slice(1).forEach((c,j)=>{const k=(k0-Math.round((190+j*62)/step)+tr.N)%tr.N,p=tr.sp[k],o=[-24,20,-4,30][j];c.x=p.x+p.nx*o;c.y=p.y+p.ny*o;c.spIdx=k;c.ang=p.ang;c.vx=Math.cos(p.ang)*180;c.vy=Math.sin(p.ang)*180;c.cp=Math.max(0,Math.floor(k/tr.N*8));});
    let ms=100000;const t0=ms,done={};
    while(ms-t0<40000&&Object.keys(done).length<4){ms+=1000/60;tick(tr,ms);for(const c of cars)if(c.tumble?.turns>=1)c.rolled=1;if(block&&ms-t0>5000&&w.parked){w.parked=false;w.x=w.y=-9999;w.retired=true;}
     cars.slice(1).forEach(c=>{const d=((c.spIdx-k0+tr.N)%tr.N)*step;if(!done[c.slot]&&d>600&&d<1200)done[c.slot]=ms-t0;});}
    cars.slice(1).forEach(c=>{if(c.rolled)rolls++;if(!done[c.slot])stuck++;sum+=(done[c.slot]||40000)/1000;});}
   return [sum/12,rolls,stuck];};
  const clear=run(false),wallRun=run(true);out.push([tr.id,wall,+(wallRun[0]-clear[0]).toFixed(2),wallRun[1],wallRun[2]]);}
 return out;}"""
TEAMS = """([a,b])=>{const out=[],names=['mix','heavy'];
 for(let i=a;i<b;i++){
  // the quickest light and heavy trucks on this course, driving alone
  const tr0=course(i),solo={};for(const v of L.VEHICLES){seedRandom(41);const [c]=field(tr0,[v.id]);let ms=0;while(!c.finished&&ms<240000){ms+=1000/60;tick(tr0,ms);}solo[v.id]=ms;}
  const by=heavy=>L.VEHICLES.filter(v=>(v.mass>=1.2)===heavy).map(v=>v.id).sort((x,y)=>solo[x]-solo[y]);
  const [h1,h2]=by(true),[f1,f2]=by(false),fast=[f1,f2,f1,f2];
  for(const name of names)for(let q=0;q<6;q++){
   const swap=q%2,mine=name==='mix'?[h1,f1,h1,f2]:[h1,h2,h1,h2],tr=course(i);seedRandom(900+i*13+q*7);
   const ids=[],teams=[];for(let j=0;j<4;j++){ids.push(...(swap?[fast[j],mine[j]]:[mine[j],fast[j]]));teams.push(...(swap?['red','blue']:['blue','red']));}
   const cars=field(tr,ids,teams);let ms=0,rolls=0,turns=0;const seen=new Map();
   while(ms<260000&&cars.some(c=>!c.finished)){ms+=1000/60;tick(tr,ms);for(const c of cars)if(c.tumble?.turns>=1&&seen.get(c)!==c.tumble.at){seen.set(c,c.tumble.at);rolls++;turns+=c.tumble.turns;}}
   const order=cars.slice().sort((x,y)=>y.progress-x.progress);let sum=0;order.forEach((c,r)=>{if(c.team==='blue')sum+=r+1;});
   out.push([name,tr.id,sum,rolls,cars.filter(c=>!c.finished).length,order[0].team==='blue',h1,f1,(solo[h1]/solo[f1]-1)*100,turns]);}}
 return out;}"""
# Twelve equal trucks with equal skill: how many places does a starting place give?
GRID = """()=>{const out=[];
 for(let i=0;i<14;i++)for(let q=0;q<4;q++){
  const tr=course(i);seedRandom(700+i*17+q);
  const cars=field(tr,Array(12).fill('raptor'));for(const c of cars)c.aiSkill=.96;
  let ms=0;while(ms<260000&&cars.some(c=>!c.finished)){ms+=1000/60;tick(tr,ms);}
  const order=cars.slice().sort((x,y)=>y.progress-x.progress);out.push(cars.map(c=>[order.indexOf(c)+1,c.finishMs]));}
 return out;}"""
MIXES = [['mix', '무거운 차 2 + 빠른 차 2'], ['heavy', '무거운 차 4']]


def clock(src, tip=''):
    line = 'const raceClock=()=>'
    assert src.count(line) == 1
    if tip:
        src, n = re.subn(r'const TIP_SPEED=\d+', 'const TIP_SPEED=' + tip, src)
        assert n == 1
    return src.replace(line, 'let fakeClock=null;' + line + 'fakeClock!==null?fakeClock:')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--patch', default='')
    ap.add_argument('--tip', default='')
    ap.add_argument('--part', default='', help=argparse.SUPPRESS)
    a = ap.parse_args()
    if a.part:
        with game(NAMES, patch=lambda src: clock(src, a.tip)) as page:
            page.evaluate(SETUP)
            if a.patch:
                page.evaluate("p=>{new Function('VEHICLES',p)(L.VEHICLES);}", Path(a.patch).read_text('utf8'))
            if a.part == 'hits':
                got = page.evaluate(HITS)
            elif a.part == 'block':
                got = page.evaluate(BLOCK)
            elif a.part == 'grid':
                got = page.evaluate(GRID)
            else:
                lo, hi = map(int, a.part.split('-'))
                got = page.evaluate(TEAMS, [lo, hi])
            assert not page.errors, page.errors
            return print(json.dumps(got))
    want = [a.only] if a.only else ['hits', 'block', 'grid', 'teams']
    jobs = [j for w in want for j in (['0-5', '5-10', '10-14'] if w == 'teams' else [w])]
    extra = (['--patch', a.patch] if a.patch else []) + (['--tip', a.tip] if a.tip else [])
    runs = {j: subprocess.Popen([sys.executable, __file__, '--part', j, *extra], stdout=subprocess.PIPE, text=True) for j in jobs}
    got = {j: json.loads(p.communicate()[0].strip().splitlines()[-1]) for j, p in runs.items()}
    if 'hits' in got:
        print('부딪힘: 맞은 차, 상대, 방식 → 앞뒤 속도 변화 · 옆 속도 변화 · 도는 빠르기 · 맞은 차가 구른 바퀴 · 상대가 구른 바퀴 (1 미만은 기우뚱)')
        for r in got['hits']:
            print('  %-7s %-7s %-7s %5d %5d %5.1f  %s  %s' % (*r[:6], *('·' if q == 0 else '%+.2f' % q if q < 1 else '%d바퀴' % q for q in r[6:])))
    if 'grid' in got:
        rows, n = got['grid'], len(got['grid'])
        place = [sum(r[i][0] for r in rows)/n for i in range(12)]
        lead = sum(r[11][1]-r[0][1] for r in rows)/n/1000
        print('같은 차 12대, 출발 자리별 평균 도착 순위:', ' '.join('%.1f' % p for p in place), '· 맨 앞과 맨 뒤의 기록 차이 %.1f초' % lead)
    if 'block' in got:
        print('길막기 5초 (코스, 막은 차, 상대 한 대가 평균 늦어진 초, 12번 중 구른 수, 갇힌 수)')
        for r in got['block']:
            print('  %-11s %-8s %6.2f %3d %3d' % tuple(r))
    rows = [r for j in jobs if '-' in j for r in got[j]]
    for name, label in MIXES if rows else []:
        mine = [r for r in rows if r[0] == name]
        wins = sum(1 if r[2] < 18 else r[5] if r[2] == 18 else 0 for r in mine)
        print('%s 대 그 코스에서 가장 빠른 가벼운 차 4: 이긴 판 %d/%d · 순위합 평균 %.1f (비기면 18) · 전복 %.1f번/판(평균 %.1f바퀴) · 못 들어온 차 %d' % (
            label, wins, len(mine), sum(r[2] for r in mine) / len(mine), sum(r[3] for r in mine) / len(mine), sum(r[9] for r in mine) / max(1, sum(r[3] for r in mine)), sum(r[4] for r in mine)))
        for course in dict.fromkeys(r[1] for r in mine):
            some = [r for r in mine if r[1] == course]
            print('    %-11s %-8s 대 %-8s 혼자 달린 차이 %+5.1f%%  이긴 판 %d/%d  전복 %.1f' % (course, some[0][6], some[0][7], some[0][8],
                  sum(1 if r[2] < 18 else r[5] if r[2] == 18 else 0 for r in some), len(some), sum(r[3] for r in some) / len(some)))


if __name__ == '__main__':
    main()
