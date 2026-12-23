"""도전 길의 별 기준을 게임의 봇으로 잰다 (약 30초).

  python scripts/offroad_art/measure_road.py          재서 게임에 적힌 값과 견준다
  python scripts/offroad_art/measure_road.py --pin    게임 HTML 의 lp-road-marks 울타리에 적는다

코스마다 재는 것: t = 차별 [첫 바퀴, 그다음 한 바퀴] 1/100초 (봇 실력 9, 달리는 줄 셋 평균),
c = 45초 동안 코인을 쫓아다닌 봇이 주운 수, s = 50초 동안 실력 10 봇이 그냥 달리며 번 묘기 점수.
별 셋의 기준은 게임의 roadMarks() 가 이 값에서 계산한다.
차의 값·코스·코인 자리·묘기 점수를 고쳤으면 --pin 을 다시 돌린다. 같은 코드면 늘 같은 값이 나온다."""
import argparse
import json
import re
import subprocess
import sys

from page import GAME, game

RUN = """([a,b])=>{const t=lab,g=__offroad.G,out={t:{},c:{},s:{}},upg={eng:2,spd:2,tir:2,spr:2};
 g.online=false;g.rule='clean';g.raceStartAt=0;
 const seat=(v,line,seed)=>{Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);t.reseed(seed);
  const c=t.makeCar(0,{id:'me',vIdx:v,isBot:true,applyVehBonus:true,upg,nitro:10});g.cars=[c];g.mySlot=0;g.pickups=[];g.parts=[];g.floats=[];t.placeGrid(g.track,[c]);c.aiLine=line;return c;};
 const step=(c,ms)=>{g.raceElapsed=ms/1000;t.stepAI(c,g.track,1/60);t.stepCarPhysics(c,g.track,1/60,ms);if(g.parts.length>300)g.parts.length=0;if(g.floats.length>50)g.floats.length=0;};
 const mean=l=>l.reduce((n,x)=>n+x,0)/l.length;
 for(let i=a;i<b;i++){const tr=g.track=__offroad.buildCourse(i),good=t.goodTrucks(t.COURSES[i])[0];
  g.lapsTotal=3;g.botLevel=9;
  out.t[tr.id]=t.VEHICLES.map((_,v)=>{const first=[],rest=[];
   for(const line of [0,18,-18]){const c=seat(v,line,9176+line);let ms=0,lap1=0;while(!c.finished&&ms<3e5){ms+=1000/60;step(c,ms);if(!lap1&&c.lap>1)lap1=ms;}first.push(lap1);rest.push((ms-lap1)/2);}
   return [Math.round(mean(first)/10),Math.round(mean(rest)/10)];});
  g.lapsTotal=99;g.botLevel=10;const coins=[],points=[];
  for(const v of [0,good])for(const line of [0,18,-18]){
   let c=seat(v,line,311+line),R={ev:{kind:'coins',c:tr.id},coins:t.layCoins(tr,{c:tr.id}),score:0};g.road=R;
   for(let ms=0;ms<45000;ms+=1000/60){g.pickups=R.coins.filter(o=>o.back<=g.raceElapsed).map(o=>({alive:true,x:o.x,y:o.y,k:o.k,type:'coin'}));step(c,ms);g.pickups=[];t.takeCoins(R,c);}
   coins.push(R.score);
   c=seat(v,line,977+line);R={ev:{kind:'stunt',c:tr.id},score:0,chain:0,chainT:0,air:0,slide:0,wet:0};g.road=R;
   for(let ms=0;ms<50000;ms+=1000/60){step(c,ms);t.countStunts(R,c,1/60);}
   points.push(R.score);
  }
  g.road=null;out.c[tr.id]=Math.round(mean(coins));out.s[tr.id]=Math.round(mean(points)/10)*10;}
 return out;}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pin', action='store_true')
    ap.add_argument('--part', default='', help=argparse.SUPPRESS)
    a = ap.parse_args()
    if a.part:
        with game('VEHICLES,COURSES,goodTrucks,stepAI,stepCarPhysics,makeCar,placeGrid,layCoins,takeCoins,countStunts,reseed:s=>{rng=mulberry(s);}') as page:
            page.set_default_timeout(100000)
            return print(json.dumps(page.evaluate(RUN, list(map(int, a.part.split('-'))))))
    parts = [subprocess.Popen([sys.executable, __file__, '--part', p], stdout=subprocess.PIPE, text=True) for p in ('0-5', '5-10', '10-14')]
    marks = {'t': {}, 'c': {}, 's': {}}
    for part in parts:
        for kind, rows in json.loads(part.communicate()[0].strip().splitlines()[-1]).items():
            marks[kind].update(rows)
    for course, row in marks['t'].items():
        best = min(row)
        print('%-13s 한 바퀴 %5.1f / %5.1f초  코인 %3d  묘기 %5d' % (course, best[0] / 100, best[1] / 100, marks['c'][course], marks['s'][course]))
    src = GAME.read_bytes().decode('utf8')
    fence = r'/\*lp-road-marks:start\*/(.*?)/\*lp-road-marks:end\*/'
    if a.pin:
        text = '/*lp-road-marks:start*/' + json.dumps(marks, separators=(',', ':')) + '/*lp-road-marks:end*/'
        GAME.write_bytes(re.sub(fence, lambda _: text, src, count=1, flags=re.S).encode('utf8'))
        return print('pinned')
    kept = json.loads(re.search(fence, src, re.S).group(1))
    for course, row in marks['t'].items():
        for was, now in zip(kept['t'][course], row):
            assert abs(sum(was) / sum(now) - 1) < .03, (course, was, now, '--pin 을 다시 돌릴 것')
        for kind in 'cs':
            assert abs(kept[kind][course] - marks[kind][course]) <= max(3, marks[kind][course] * .1), (kind, course, '--pin 을 다시 돌릴 것')
    print('matches the game')


if __name__ == '__main__':
    main()
