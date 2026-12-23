"""차 10대를 게임의 봇으로 14개 코스에서 혼자 3바퀴씩 달려 보고 기록을 견준다 (약 40초).

  python scripts/offroad_art/measure_trucks.py                표만 본다 (빠른 차 대비 몇 % 느린가, * = 1등)
  python scripts/offroad_art/measure_trucks.py --pin          코스마다 빠른 차 셋(3% 안)을 게임 HTML 의 lp-course-picks 울타리에 적는다
  python scripts/offroad_art/measure_trucks.py --patch t.js   값을 바꿔 보고 잰다. t.js 는 VEHICLES·TYRES 를 고치는 JS
  python scripts/offroad_art/measure_trucks.py --only octa    몇 대만 다시 잰다

봇 실력 둘(5·8) × 달리는 줄 셋을 평균 낸다. 같은 코드면 늘 같은 값이 나온다.
차의 값(VEHICLES)·타이어(TYRES)·코스를 고쳤으면 --pin 을 다시 돌린다. 모든 차가 한 번은 뽑혀야 통과한다."""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

from page import GAME, game

RUN = """([a,b,patch,only])=>{const t=lab,g=__offroad.G,out={};if(patch)new Function('VEHICLES','TYRES',patch)(t.VEHICLES,t.TYRES);
 for(let i=a;i<b;i++){const tr=g.track=__offroad.buildCourse(i),row=[];g.lapsTotal=3;g.online=false;g.rule='clean';g.parts=[];
  for(let v=0;v<t.VEHICLES.length;v++){if(only.length&&!only.includes(t.VEHICLES[v].id)){row.push(null);continue;}
   let sum=0,n=0;
   for(let q=0;q<6;q++){const k=q%3;g.botLevel=q<3?5:8;let seed=9176+k*7919;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const c=t.makeCar(1,{vIdx:v,isBot:true,applyVehBonus:true,upg:{eng:1,spd:1,tir:1,spr:1}});
    g.cars=[c];t.placeGrid(tr,[c]);c.aiSkill=1;c.aiLine=[0,18,-18][k];g.raceStartAt=0;
    let ms=0;while(!c.finished&&ms<240000){ms+=1000/60;g.raceElapsed=ms/1000;t.stepAI(c,tr,1/60);t.stepCarPhysics(c,tr,1/60,ms);if(g.parts.length>400)g.parts.length=0;}
    if(c.finished){sum+=ms;n++;}}
   row.push(n===6?+(sum/n/1000).toFixed(2):null);}
  out[tr.id]=row;}
 return [t.VEHICLES.map(v=>v.id),out];}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pin', action='store_true')
    ap.add_argument('--patch', default='')
    ap.add_argument('--only', default='')
    ap.add_argument('--part', default='', help=argparse.SUPPRESS)
    a = ap.parse_args()
    if a.part:
        first, last = map(int, a.part.split('-'))
        with game('VEHICLES,TYRES,stepAI,stepCarPhysics,makeCar,placeGrid') as page:
            page.set_default_timeout(100000)
            patch = Path(a.patch).read_text('utf8') if a.patch else ''
            return print(json.dumps(page.evaluate(RUN, [first, last, patch, [x for x in a.only.split(',') if x]])))
    extra = (['--patch', a.patch] if a.patch else []) + (['--only', a.only] if a.only else [])
    parts = [subprocess.Popen([sys.executable, __file__, '--part', p, *extra], stdout=subprocess.PIPE, text=True) for p in ('0-5', '5-10', '10-14')]
    times = {}
    for part in parts:
        ids, rows = json.loads(part.communicate()[0].strip().splitlines()[-1])
        times.update(rows)
    print('%-11s' % '', *['%9s' % i for i in ids])
    picks = {}
    for course, row in times.items():
        best = min(x for x in row if x)
        gap = [None if x is None else (x / best - 1) * 100 for x in row]
        print('%-11s' % course, *['        -' if q is None else '%8.1f%s' % (q, '*' if q == 0 else ' ') for q in gap], ' %.1fs' % best)
        order = sorted((q, i) for q, i in zip(gap, ids) if q is not None and q <= 3)[:3]
        picks[course] = [i for _, i in order]
    seen = {i: sum(i in v for v in picks.values()) for i in ids}
    print('picked     ', *['%8d ' % seen[i] for i in ids])
    if a.only or a.patch:
        return
    assert all(seen.values()), ('잘 달리는 코스가 없는 차', [i for i in ids if not seen[i]])
    text = '/*lp-course-picks:start*/' + json.dumps(picks, separators=(',', ':')) + '/*lp-course-picks:end*/'
    src = GAME.read_bytes().decode('utf8')
    if a.pin:
        new = re.sub(r'/\*lp-course-picks:start\*/.*?/\*lp-course-picks:end\*/', lambda _: text, src, count=1, flags=re.S)
        GAME.write_bytes(new.encode('utf8'))
        print('pinned')
    else:
        # 재는 값은 돌릴 때마다 0.5% 쯤 흔들린다. 게임에 적힌 추천 차가 아직 빠른 차인지만 본다
        kept = json.loads(re.search(r'/\*lp-course-picks:start\*/(.*?)/\*lp-course-picks:end\*/', src, re.S).group(1))
        for course, row in times.items():
            best = min(x for x in row if x)
            gap = {i: (x / best - 1) * 100 for i, x in zip(ids, row) if x}
            assert all(gap[i] <= 4 for i in kept[course]) and min(gap[i] for i in kept[course]) <= 1, (course, kept[course], '--pin 을 다시 돌릴 것')
        print('matches the game')


if __name__ == '__main__':
    main()
