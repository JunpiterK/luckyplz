/* 똑같이 당기기만 하는 사람: 각도×세기마다 몇 판. node spam.cjs 각도 tune 판수 */
const K=require('../src/10-rules.js');if(process.env.HZ)K.HAZE.v=+process.env.HZ;const [,,ang,tn,G]=process.argv,H=120,T0=Date.now();const out=[];
for(const p of (process.env.PS||".3,.45,.6,.75,.9").split(",").map(Number)){let win=0,m30=0,o30=0,me=0,op=0,g=0;for(;g<+G&&Date.now()-T0<55000;g++){const cfg={v:3,tune:+tn?0:-1,seats:Array.from({length:+process.env.N||4},(_,i)=>({bot:i?1:0,lv:0,team:-1,nw:1})),order:['full',K.MK[(g*3+1)%K.MK.length],['iron','star','heart'][g%3]],dur:100,seed:g+3,wait:3};const A=new K.Auth(cfg,g*131+7),R=K.rng(g+5);let c=A.k,at=1.2*H,side=1,cnt=0,s30=0;const u=A.units[0];
 while(!A.over&&c<130*H){c+=2;A.think(3);A.advance(c);A.take();if(!s30&&A.k>28*H){s30=1;m30+=u.score;o30+=Math.max(...A.units.slice(1).map(x=>x.score));}if(A.calm){if(u.cn<A.oi&&A.k-A.calmK>1.5*H)A.pick(0,u.cn,Math.floor(R()*3));continue;}
  if(A.k>=at&&u.st==='idle'&&!u.hop&&A.k>=u.rl&&A.k<A.end){side=-side;A.fire(0,{a:side>0?+ang:180-ang,d:side,p,k:A.k,n:cnt++});at=A.k+(1.2+R()*.6)*H;}}
 const o=Math.max(...A.units.slice(1).map(x=>x.score));if(u.score>o)win++;me+=u.score;op+=o;}out.push(`p${p} ${win}/${g} 28초 ${(m30/g).toFixed(0)}:${(o30/g).toFixed(0)} 끝 ${(me/g).toFixed(0)}:${(op/g).toFixed(0)}`);}
console.log('각도',ang,'맞춤',tn,'|',out.join(' | '));
