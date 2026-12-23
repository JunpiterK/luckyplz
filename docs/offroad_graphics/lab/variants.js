/* 시안 정의 — 색·빛·난간·장식만 고른다. 굽는 방법은 gfx.js 하나를 함께 쓴다. */
window.VARIANTS=(()=>{
const R=[0,0,0,0,0,0];
/* ── 바깥 땅 ── */
const soil=(H,a,b,grassA,grassB,amount=.5,stones=.10)=>{a=H(a);b=H(b);const ga=H(grassA),gb=H(grassB);
  return (wx,wy,h,d,big,mid,gn,tl,k,k3,slope)=>{
    const t=big+.5,m=1+mid*.5+gn*.30;let g=Math.max(0,Math.min(1,(big*2.6+mid*1.1+amount-.25-slope*.5)*Math.min(1,(d-2)/14)*3));
    const bl=tl.gr[k3],w=.62+bl*.75;
    for(let i=0;i<3;i++){const e=(a[i]+(b[i]-a[i])*t)*m,q=(ga[i]+(gb[i]-ga[i])*(mid+.5))*w;R[i]=e+(q-e)*g;}
    R[3]=(bl-.5)*g*.9;R[4]=(tl.gr[(k3+513)&262143]-.5)*g*.9-g*.08;R[5]=stones*(1-g);return R;};};
const flat=(H,a,b,noise=.1)=>{a=H(a);b=H(b);return (wx,wy,h,d,big,mid,gn)=>{const t=big+.5,m=1+mid*noise+gn*noise*.5;for(let i=0;i<3;i++)R[i]=(a[i]+(b[i]-a[i])*t)*m;R[3]=R[4]=R[5]=0;return R;};};
/* ── 난간 ── */
const quad=(g,a,b,c,d,f)=>{g.fillStyle=f;g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineTo(c[0],c[1]);g.lineTo(d[0],d[1]);g.closePath();g.fill();};
const at=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],line=(g,a,b,c,w)=>{g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke();};
const sh=(c,k)=>'rgb('+c.map(x=>Math.min(255,x*k)|0).join()+')',rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const lit=(b1,b2)=>{const dx=b2[0]-b1[0],dy=b2[1]-b1[1],l=Math.hypot(dx,dy)||1;return .80+.20*(dx-dy*.6)/l;};
const joint=(b1,b2)=>{const l=Math.hypot(b2[0]-b1[0],b2[1]-b1[1])||1,e=.35/l;return [at(b1,b2,-e),at(b1,b2,1+e)];};
/* 두께가 보이는 도색 판자 */
const boards=(A,B,cap,o={})=>{A=rgb(A);B=rgb(B);return (g,w,b1,b2,t1,t2)=>{
  const k=lit(b1,b2)*(o.k||1),c=w.isRed?A:B;[b1,b2]=joint(b1,b2);[t1,t2]=joint(t1,t2);
  line(g,[b1[0],b1[1]+2],[b2[0],b2[1]+2],o.foot||'rgba(16,8,3,.42)',4.5);
  const gr=g.createLinearGradient(0,Math.min(t1[1],t2[1]),0,Math.max(b1[1],b2[1]));gr.addColorStop(0,sh(c,k*1.06));gr.addColorStop(.55,sh(c,k*.95));gr.addColorStop(1,sh(c.map((x,i)=>x*.45+(o.dirt||[112,72,42])[i]*.55),k*.72));
  quad(g,b1,b2,t2,t1,gr);
  if(!o.plain){line(g,at(b1,t1,.36),at(b2,t2,.36),'rgba(0,0,0,.16)',.8);line(g,at(b1,t1,.42),at(b2,t2,.42),'rgba(255,255,255,.13)',.7);if(w.k%8===0)line(g,b1,t1,'rgba(0,0,0,.32)',.9);}
  line(g,[t1[0],t1[1]-1.1],[t2[0],t2[1]-1.1],cap?cap:sh(c,1.5),3);line(g,[t1[0],t1[1]-2.2],[t2[0],t2[1]-2.2],o.hi||'rgba(255,250,235,.75)',.9);line(g,[t1[0],t1[1]+.6],[t2[0],t2[1]+.6],'rgba(0,0,0,.30)',.8);};};
/* 은색 가드레일 + 기둥 */
const armco=(A,B)=>{A=rgb(A);B=rgb(B);return (g,w,b1,b2,t1,t2)=>{const k=lit(b1,b2);[b1,b2]=joint(b1,b2);[t1,t2]=joint(t1,t2);
  line(g,[b1[0],b1[1]+1.5],[b2[0],b2[1]+1.5],'rgba(10,8,6,.42)',4);quad(g,b1,b2,at(b2,t2,.4),at(b1,t1,.4),'rgba(24,20,18,.62)');
  if(w.k%6===0){const m=at(b1,b2,.5),n=at(t1,t2,.5);line(g,m,n,'#4b4e52',3.4);}
  const c=w.isRed?A:B;quad(g,at(b1,t1,.32),at(b2,t2,.32),t2,t1,sh(c,k*.93));
  for(const [f,col,wd] of [[.40,'rgba(0,0,0,.36)',1.2],[.56,'rgba(255,255,255,.38)',1.7],[.68,'rgba(0,0,0,.34)',1.7],[.86,'rgba(255,255,255,.55)',1.9]])line(g,at(b1,t1,f),at(b2,t2,f),col,wd);
  line(g,t1,t2,'rgba(255,255,255,.85)',1.3);};};
/* 쌓은 폐타이어 */
const tyres=(A,B)=>(g,w,b1,b2,t1,t2)=>{const l=Math.hypot(b2[0]-b1[0],b2[1]-b1[1]),n=Math.max(1,Math.round(l/8.5)),H=b1[1]-t1[1];
  line(g,[b1[0],b1[1]+2],[b2[0],b2[1]+2],'rgba(12,8,5,.45)',6);
  for(let i=0;i<n;i++){const p=at(b1,b2,(i+.5)/n);for(let j=0;j<3;j++){const y=p[1]-j*H*.30-1.5,top=j===2;
    g.fillStyle='#17181a';g.beginPath();g.ellipse(p[0],y,5.6,3.1,0,0,7);g.fill();g.fillRect(p[0]-5.6,y-H*.22,11.2,H*.22);
    g.fillStyle=top?(w.isRed?A:B):'#2b2d30';g.beginPath();g.ellipse(p[0],y-H*.24,5.6,3.1,0,0,7);g.fill();
    if(top){g.fillStyle='#101113';g.beginPath();g.ellipse(p[0],y-H*.24,1.9,.9,0,0,7);g.fill();g.strokeStyle='rgba(255,255,255,.45)';g.lineWidth=.8;g.beginPath();g.ellipse(p[0],y-H*.24,5,2.6,0,3.4,5.6);g.stroke();}}}};
/* 빛나는 관 */
const neon=(A,B)=>(g,w,b1,b2,t1,t2)=>{const c=w.side>0?A:B;[b1,b2]=joint(b1,b2);[t1,t2]=joint(t1,t2);quad(g,b1,b2,t2,t1,w.k%8<2?'#1c2036':'#13162a');line(g,at(b1,t1,.3),at(b2,t2,.3),c+'55',2);
  g.save();g.lineCap='round';g.globalAlpha=.30;line(g,t1,t2,c,7);g.globalAlpha=.55;line(g,t1,t2,c,4);g.globalAlpha=1;line(g,t1,t2,'#ffffff',1.5);g.restore();};
/* 끼우는 플라스틱 블록 */
const blocks=(A,B)=>{A=rgb(A);B=rgb(B);return (g,w,b1,b2,t1,t2)=>{const c=w.isRed?A:B,k=lit(b1,b2);[b1,b2]=joint(b1,b2);[t1,t2]=joint(t1,t2);
  line(g,[b1[0],b1[1]+2],[b2[0],b2[1]+2],'rgba(40,20,30,.30)',5);const gr=g.createLinearGradient(0,Math.min(t1[1],t2[1]),0,Math.max(b1[1],b2[1]));gr.addColorStop(0,sh(c,k*1.12));gr.addColorStop(1,sh(c,k*.70));quad(g,b1,b2,t2,t1,gr);
  line(g,[t1[0],t1[1]-2],[t2[0],t2[1]-2],sh(c,1.22),5);line(g,at(b1,t1,.70),at(b2,t2,.70),'rgba(255,255,255,.42)',1.6);line(g,[t1[0],t1[1]-3.6],[t2[0],t2[1]-3.6],'rgba(255,255,255,.80)',1.1);if(w.k%8===0)line(g,b1,[t1[0],t1[1]-4],'rgba(60,20,30,.34)',1.1);};};
/* 만화 잉크 */
const inked=(A,B)=>(g,w,b1,b2,t1,t2)=>{[b1,b2]=joint(b1,b2);[t1,t2]=joint(t1,t2);const c=w.isRed?A:B;quad(g,b1,b2,t2,t1,c);quad(g,b1,b2,at(b2,t2,.38),at(b1,t1,.38),'rgba(40,16,40,.30)');
  line(g,b1,b2,'#1d1420',2.6);line(g,t1,t2,'#1d1420',2.6);line(g,at(b1,t1,.80),at(b2,t2,.80),'rgba(255,255,255,.75)',1.3);if(w.k%8===0)line(g,b1,t1,'#1d1420',2);};
/* ── 장식 모형 ── */
const RN=s=>()=>{s=(s*16807)%2147483647;return s/2147483647;};
const kit=G=>{const S=(b,c,u,z=0,o)=>G.sprite(b,c,u,z||Math.round(u*2.6),o);return {
  bush:(a,b)=>S(m=>{const r=RN(7);for(let i=0;i<9;i++){const q=i/9*6.28,d=5+r()*4;m.ball(Math.cos(q)*d,Math.sin(q)*d,4+r()*4,4.4+r()*2,i&1,.85);}m.ball(0,0,9,6.5,1,.9);},[a,b],34),
  tuft:(a,b)=>S(m=>{const r=RN(5);for(let i=0;i<16;i++){const q=r()*6.28,d=r()*5,x=Math.cos(q)*d,y=Math.sin(q)*d,h=7+r()*8,e=Math.cos(q)*4;m.face([[x-1.1,y,0],[x+1.1,y,0],[x+e,y+Math.sin(q)*3,h]],i&1,[0,.6,.8]);}},[a,b],24),
  tree:(a,b)=>S(m=>{const r=RN(11);m.lathe(0,0,[[0,2.6],[14,1.8]],2);for(let i=0;i<13;i++){const q=i/13*6.28*2.6,d=3+r()*7,z=17+r()*13;m.ball(Math.cos(q)*d,Math.sin(q)*d,z,5.5+r()*3,i&1,.9);}m.ball(0,0,31,7,1);},[a,b,'#6a4630'],58),
  pine:(a,b)=>S(m=>{m.lathe(0,0,[[0,2.2],[7,2]],2);for(const [z,r,h] of [[6,12,13],[14,9.5,12],[22,7,12],[30,4.4,11]]){m.lathe(0,0,[[z,r],[z+h,.2]],z&2?0:1,9);}},[a,b,'#5c3d2a'],56),
  cactus:(a,b)=>S(m=>{m.lathe(0,0,[[0,3.2],[24,3.2],[27,1.6],[27.5,.1]],0,8);for(const s of [-1,1]){m.box(s*5.5,0,9+s*3,6,3.4,3.4,1);m.lathe(s*8,0,[[9+s*3,2.2],[19+s*3,2.1],[21+s*3,.1]],0,7);}},[a,b],46),
  rock:(a,b,seed=3)=>S(m=>{const r=RN(seed);for(let i=0;i<5;i++){const x=(r()-.5)*20,y=(r()-.5)*12,s=4+r()*6;m.lathe(x,y,[[0,s],[s*.55,s*.95],[s*1.05,s*.55],[s*1.2,.1]],i&1,6);}},[a,b],44),
  mesa:(a,b,c)=>S(m=>{let z=0;for(const [h,r,k] of [[7,22,0],[4,20.5,1],[8,18.5,0],[3,17.5,2],[7,15,0],[3,14.2,1],[5,11,0]]){m.lathe(0,0,[[z,r],[z+h,r*.95],[z+h,.1]],k,9);z+=h;}},[a,b,c],76),
  stack:(a,b)=>S(m=>{for(let i=0;i<4;i++)m.lathe((i&1)*.8,0,[[i*3.6,5.6],[i*3.6+.8,6.5],[i*3.6+2.8,6.5],[i*3.6+3.5,5.5]],i===3?1:0,12);m.lathe(.8,0,[[14.3,5.5],[14.4,3]],1,12);m.lathe(.8,0,[[14.35,3],[14.4,.1]],2,12);},[a,b,'#0b0b0c'],30),
  bale:(a,b)=>S(m=>{m.box(-6,0,0,12,9,8,0,1);m.box(7,1,0,12,9,8,0,1);m.box(0,0,8,12,9,8,0,1);},[a,b],40),
  cone:(a,b)=>S(m=>{m.box(0,0,0,8,8,1.2,0);m.lathe(0,0,[[1,3.2],[5,2.3]],0,9);m.lathe(0,0,[[5,2.3],[8,1.6]],1,9);m.lathe(0,0,[[8,1.6],[12,.5],[12.1,.1]],0,9);},[a,b],22),
  tent:(a,b)=>S(m=>{for(const x of [-13,13])for(const y of [-9,9])m.box(x,y,0,1.4,1.4,17,2);for(let i=0;i<4;i++){const c=[[-15,-11],[15,-11],[15,11],[-15,11]],p=c[i],q=c[(i+1)%4],mx=(p[0]+q[0])/2,my=(p[1]+q[1])/2;m.face([[p[0],p[1],17],[mx,my,17],[0,0,27]],0,[mx/14,my/14,.9]);m.face([[mx,my,17],[q[0],q[1],17],[0,0,27]],1,[mx/14,my/14,.9]);m.face([[p[0],p[1],14],[q[0],q[1],14],[q[0],q[1],17],[p[0],p[1],17]],i&1,[mx/15,my/15,.2]);}m.box(0,3,0,18,5,7,3);},[a,b,'#8b9095','#c9b28c'],52),
  mast:(lamp)=>S(m=>{m.lathe(0,0,[[0,2],[52,1.1]],0,7);m.box(0,0,50,20,3,9,0);for(let i=0;i<4;i++)for(let j=0;j<2;j++)m.box(-7.2+i*4.8,1.9,51.2+j*4,3.6,1,3.1,1);},['#6d747c',lamp],76,0,{skyC:[1,1,1],sunC:[.4,.4,.4]}),
  stand:(seed,roof,cols)=>S(m=>{const r=RN(seed);for(let j=0;j<5;j++){m.box(0,18-j*8,0,92,8,5+j*6,0,1);for(let i=0;i<19;i++){if(r()<.10)continue;const x=-43+i*4.8+r(),y=19-j*8,z=5+j*6,c=4+(r()*cols.length|0);m.box(x,y,z,3,2.4,4.4,c);m.ball(x,y,z+6,1.6,3);}}
    for(const x of [-45,0,45])m.box(x,-20,0,1.6,1.6,52,2);m.face([[-48,-24,50],[48,-24,50],[48,12,56],[-48,12,56]],2,[0,.15,1]);m.box(0,12,53,96,1,4,2);},['#7f868d','#aab0b4',roof,'#e3b08c',...cols],110,270),
  banner:(a,b)=>S(m=>{for(const x of [-16,16])m.box(x,0,0,1.4,1.4,16,2);for(let i=0;i<8;i++)m.box(-14+i*4,.4,5+0,4,.8,10,i&1);},[a,b,'#d8d4c8'],44),
  flag:(a)=>S(m=>{m.box(0,0,0,1.2,1.2,34,1);m.face([[.6,0,33],[15,0,31],[13,0,21],[.6,0,20]],0,[0,.9,.3]);},[a,'#f2efe6'],48),
  brick:(a,b,c)=>S(m=>{m.box(0,0,0,18,12,9,0);m.box(1,0,9,12,12,8,1);m.lathe(1,0,[[17,5],[25,.1]],2,14);},[a,b,c],40,0,{shine:.5}),
  tower:(h,a,win)=>S(m=>{const r=RN(h*7+3);m.box(0,0,0,20,14,h,0);for(let z=3;z<h-4;z+=5)for(let x=-7.5;x<9;x+=5)if(r()<.62)m.box(x,7.05,z,2.8,.4,3,r()<.5?1:2);m.box(0,0,h,22,16,1.6,1);},[a,...win],84,0,{skyC:[1.5,1.5,1.5],sunC:[.2,.2,.2]}),
  palm:(a,b)=>S(m=>{for(let i=0;i<7;i++)m.lathe(i*.7,0,[[i*5,2-i*.12],[i*5+5,1.8-i*.12]],1,7);for(let i=0;i<9;i++){const q=i/9*6.28,X=Math.cos(q),Y=Math.sin(q);m.face([[4.5-Y*1.6,X*1.6,36],[4.5+Y*1.6,-X*1.6,36],[4.5+X*9,Y*9,39],],0,[X*.3,Y*.3,.9]);m.face([[4.5+X*8-Y*2,Y*8+X*2,38.6],[4.5+X*8+Y*2,Y*8-X*2,38.6],[4.5+X*17,Y*17,30]],0,[X*.6,Y*.6,.6]);}},[a,b],64),
  toytree:(a,b)=>S(m=>{m.lathe(0,0,[[0,2.4],[9,2.4]],1,10);m.ball(0,0,17,9.5,0);},[a,b],42,0,{shine:.45}),
};};
const PAL=(H,p)=>Object.fromEntries(Object.entries({worn:'#b9854f',road:'#a26a3a',loose:'#8a5a34',stone:'#a89a86',gravel:'#8f8679',sand:'#dcb673',mud:'#3f2716',ice:'#cfe6f2',water:'#1d4a55',...p}).map(([k,c])=>[k,H(c)]));
const deco=(seed,list)=>(g,tr)=>list.G.place(g,tr,list.items,seed);
/* 전조등: 차마다 그림 한 장(빛 더하기) */
const beams=(c,len)=>{let cone;return (g,tr)=>{if(!cone){cone=document.createElement('canvas');cone.width=160;cone.height=112;const q=cone.getContext('2d');q.filter='blur(3px)';for(const y of [44,68]){const r=q.createRadialGradient(8,y,2,8,y,146);r.addColorStop(0,`rgba(${c},.75)`);r.addColorStop(.25,`rgba(${c},.34)`);r.addColorStop(.65,`rgba(${c},.10)`);r.addColorStop(1,`rgba(${c},0)`);q.fillStyle=r;q.beginPath();q.moveTo(6,y-4);q.lineTo(156,y-40);q.lineTo(156,y+40);q.lineTo(6,y+4);q.fill();}}
  for(const o of lab.G.cars){if(o.retired)continue;const h=tr.surfaceH(o.x,o.y,o.spIdx),p=lab.proj(o.x,o.y,h),a=lab.angle(o.ang,o),s=p[2]*1.12;g.save();g.globalCompositeOperation='lighter';g.translate(p[0],p[1]);g.scale(s,s*.55);g.rotate(a);g.drawImage(cone,16,-len*.42,len*1.2,len*.84);g.restore();}};};
const V={};
/* 1. 선명한 한낮 — 지금 모습 그대로, 해상도·그림자·흙 결만 새로 */
V.noon=G=>{const H=G.hex,K=kit(G);return {q:1.6,sun:[-.62,-.50,.80],sunC:[.98,.90,.74],skyC:[.30,.34,.42],back:[74,47,27],
  pal:PAL(H,{road:'#b4713a',worn:'#cb8a4e',loose:'#96592d'}),off:soil(H,'#6d4526','#7d5330','#5f6a2c','#87883f',.12),
  rail:boards('#d23c28','#f3ead6'),livery:'twin',metal:'#59626a',gloss:.9,mud:.25,reflect:[.42,.52,.66],
  after:(g,tr)=>G.place(g,tr,[{s:K.stack('#1f2022','#d8d2c2'),n:9},{s:K.tent('#d23c28','#f3ead6'),n:3},{s:K.bush('#59682a','#7c8a3c'),n:22,k:.75,v:.6},{s:K.tuft('#7d8038','#a09a4c'),n:70,k:.8,v:.7},{s:K.rock('#96806a','#7d6a58'),n:16,k:.55,v:.7}],41)};};
/* 4. 야간 스타디움 */
V.night=G=>{const H=G.hex,K=kit(G);return {q:1.6,sun:[-.45,-.55,.85],sunC:[.10,.13,.22],skyC:[.075,.095,.17],back:[10,12,22],carSunC:[.95,.92,.82],carSkyC:[.22,.27,.42],rim:[.8,.9,1.1,.5],
  pal:PAL(H,{road:'#b27443',worn:'#c98d58',loose:'#91603a',water:'#0e2a3c'}),off:soil(H,'#4a3a30','#5a4636','#3a5230','#58703c',.35),
  lights:o=>{const a=[];for(let k=8;k<o.N;k+=27){const s=o.sp[k],e=k/27&1?1:-1;a.push([s.x+s.nx*e*o.hw*.5,s.y+s.ny*e*o.hw*.5,235,[1.0,.88,.66],1.05]);}return a;},
  rail:boards('#e0412c','#fbf3df',0,{k:.92}),livery:'slash',gloss:1.3,emit:1,reflect:[.30,.36,.52],shadowA:.5,
  live0:beams('255,240,200',96),
  after:(g,tr)=>G.place(g,tr,[{s:K.stand(5,'#27324a',['#e8523a','#f0c040','#4d8fe0','#f2f2f2','#55b46a']),n:4,k:.8,v:0,noflip:1},{s:K.mast('#fffbe6'),n:12,v:.1},{s:K.banner('#e0412c','#f3ead6'),n:8,v:.1},{s:K.stack('#1c1d20','#d8d2c2'),n:10},{s:K.tuft('#4a5c34','#6c7c44'),n:40,k:.8}],19)};};
/* 2. 골든아워 — 낮은 해, 긴 그림자, 마른 풀 */
V.gold=G=>{const H=G.hex,K=kit(G);return {q:1.6,sun:[-.86,-.26,.46],sunC:[1.22,.76,.36],skyC:[.24,.25,.38],back:[58,32,26],carSun:[-.7,-.4,.62],carSunC:[1.25,.90,.56],carSkyC:[.32,.33,.44],rim:[1.3,.8,.35,.5],
  pal:PAL(H,{road:'#b57444',worn:'#cd9058',loose:'#94603a',water:'#234a5c'}),off:soil(H,'#6e4a32','#815a3a','#8f7a35','#c0a04a',.62,.07),
  rail:armco('#e7e4dc','#c8472e'),railShadow:1.3,livery:'two',mud:.5,gloss:1.2,reflect:[.95,.62,.38],shadowA:.66,
  after:(g,tr)=>G.place(g,tr,[{s:K.tree('#7c7a2e','#a08a34'),n:10,k:.72,v:.4},{s:K.bale('#d7ab4a','#c4953a'),n:16,k:.62,v:.2},{s:K.tuft('#b09a45','#d8bd62'),n:130,k:.9,v:.7},{s:K.bush('#77702e','#988838'),n:12,k:.7,v:.5}],23)};};
/* 3. 비 갠 뒤 — 젖은 흙이 하늘을 비춘다 */
V.wet=G=>{const H=G.hex,K=kit(G);return {q:1.6,sun:[-.35,-.62,1.0],sunC:[.50,.52,.52],skyC:[.50,.54,.60],back:[38,44,46],carSunC:[.8,.8,.78],carSkyC:[.5,.54,.6],
  pal:PAL(H,{road:'#80533a',worn:'#94634a',loose:'#6a4531',mud:'#38241a',water:'#33505a'}),off:soil(H,'#4c3a2c','#5c4736','#40602c','#64883c',.72,.06),
  wet:.92,rail:tyres('#d8dcdc','#c93a2c'),livery:'twin',mud:1.0,mudC:[.12,.07,.04],gloss:1.7,reflect:[.66,.74,.82],shadowA:.46,
  after:(g,tr)=>G.place(g,tr,[{s:K.pine('#2f5a35','#3f6f3e'),n:20,k:.72,v:.4},{s:K.bush('#3f6a2e','#5c8a3c'),n:26,k:.7,v:.5},{s:K.tuft('#4f7a34','#78a048'),n:110,k:.85,v:.7},{s:K.rock('#7c8284','#666c70'),n:12,k:.5,v:.6}],29)};};
/* 5. 초록 언덕 */
V.green=G=>{const H=G.hex,K=kit(G);return {q:1.6,sun:[-.60,-.52,.86],sunC:[.98,.93,.80],skyC:[.32,.37,.44],back:[52,92,42],
  pal:PAL(H,{road:'#bd8650',worn:'#d3a069',loose:'#a4713f',water:'#1f6a80'}),off:soil(H,'#6d8a35','#7c9440','#4c8a2c','#86bd45',1.0,.02),
  rail:boards('#2b6cc4','#f7f5ec'),livery:'twin',gloss:1,reflect:[.50,.62,.78],
  after:(g,tr)=>G.place(g,tr,[{s:K.tree('#3f7d2e','#64a53e'),n:16,k:.74,v:.4},{s:K.tent('#2b6cc4','#f7f5ec'),n:3},{s:K.bush('#3f7f30','#6aaa42'),n:34,k:.66,v:.5},{s:K.tuft('#f2d24a','#f6f0e0'),n:60,k:.42,v:.4},{s:K.tuft('#5f9a36','#92c850'),n:90,k:.75,v:.6},{s:K.flag('#ffd23f'),n:8,k:.8,v:.1}],31)};};
/* 6. 붉은 협곡 — 층진 바위 */
V.canyon=G=>{const H=G.hex,K=kit(G),A=H('#a64a29'),B=H('#bb5b33'),C=H('#cd7446');return {q:1.6,sun:[-.72,-.42,.66],sunC:[1.08,.92,.72],skyC:[.30,.30,.42],back:[86,34,20],
  pal:PAL(H,{road:'#cf8350',worn:'#e39f68',loose:'#b56a3e',stone:'#c98a66',gravel:'#a8765c',sand:'#eec07c',mud:'#5a2a1a',water:'#1c6a6a'}),
  off:(wx,wy,h,d,big,mid,gn,tl,k,k3,sl)=>{const e=h*.42+big*2.6+wy*.012+mid*.35,q=((e%3)+3)%3,f=q-Math.floor(q),t=Math.floor(q),c=t===0?A:t===1?B:C,n=t===0?B:t===1?C:A,u=Math.max(0,(f-.72)/.28),m=.94+gn*.24+mid*.42;for(let i=0;i<3;i++)R[i]=(c[i]+(n[i]-c[i])*u)*m*(1-.30*Math.exp(-Math.abs(f-.70)*30));R[3]=0;R[4]=u*(1-u)*1.1;R[5]=.06;return R;},
  rail:boards('#1f7f83','#f4e6cb',0,{dirt:[150,72,40]}),livery:'slash',mud:.5,mudC:[.36,.15,.07],gloss:1,reflect:[.70,.55,.48],
  after:(g,tr)=>G.place(g,tr,[{s:K.mesa('#b4542f','#8a3a20','#dc8f58'),n:9,k:.80,v:.5},{s:K.cactus('#5c8a4c','#6f9e58'),n:26,k:.70,v:.4},{s:K.rock('#c06a40','#96482a'),n:34,k:.62,v:.7},{s:K.tuft('#b89a50','#d8bc70'),n:50,k:.6,v:.6}],37)};};
/* 7. 장난감 진열장 — 매끈한 코팅 플라스틱 */
V.toy=G=>{const H=G.hex,K=kit(G),A=H('#6fc27a'),B=H('#7fce88');return {q:1.6,sun:[-.50,-.55,1.05],sunC:[.80,.76,.70],skyC:[.42,.43,.48],back:[70,128,84],edge:0,bump:.10,mottle:.05,grain:.02,tracks:.10,stones:0,
  pal:PAL(H,{road:'#f0a95e',worn:'#f6b973',loose:'#e59a4e',stone:'#e59a4e',gravel:'#b9bcc4',sand:'#ffe08a',mud:'#8a5638',water:'#2f9fd6',ice:'#dff4ff'}),
  roadFx:(t,ku,arc,big,mid,gn,d)=>{const q=Math.abs(ku);if(d>-8.5&&d<-4.5){t[0]=t[1]=t[2]=.92;}else if(q<.025&&((arc%34)+34)%34<17){t[0]=t[1]=t[2]=.92;}},
  off:(wx,wy,h,d)=>{const c=((Math.floor(wx/54)+Math.floor(wy/54))&1)?A:B,x=((wx%54)+54)%54,y=((wy%54)+54)%54,e=Math.min(x,y,54-x,54-y)<1.1?.80:1;for(let i=0;i<3;i++)R[i]=c[i]*e;R[3]=R[4]=R[5]=0;return R;},
  rail:blocks('#e8433a','#fff8ea'),livery:'none',gloss:3.2,ink:.10,metal:'#6f7b88',carSat:1.5,carBright:1.28,reflect:[.92,.95,1.0],shadowC:'rgba(40,30,50,1)',shadowA:.42,
  after:(g,tr)=>G.place(g,tr,[{s:K.brick('#4f8fe6','#ffd23f','#e8433a'),n:7,k:.85,v:.3},{s:K.brick('#ffd23f','#fff3dc','#4f8fe6'),n:6,k:.8,v:.3},{s:K.toytree('#3fae5c','#b0713f'),n:22,k:.70,v:.35},{s:K.toytree('#ff9f43','#b0713f'),n:9,k:.6,v:.3},{s:K.cone('#ff7a2f','#fff8ea'),n:26,k:.8,v:.2}],43)};};
/* 8. 만화책 — 굵은 먹선과 망점 */
V.comic=G=>{const H=G.hex,K=kit(G);return {q:1.6,cel:1,ink:1,inkW:4,carSat:1.45,sun:[-.60,-.52,.86],sunC:[.74,.70,.60],skyC:[.42,.42,.50],back:[120,62,44],bump:.35,mottle:.10,grain:.05,tracks:.22,stones:.05,
  pal:PAL(H,{road:'#f4b45c',worn:'#ffc973',loose:'#e09a45',stone:'#fbe3b0',gravel:'#b7a9a0',sand:'#ffe08c',mud:'#7a4530',water:'#2ba6c9'}),
  off:(wx,wy,h,d,big,mid)=>{const t=big+mid*.4>.05,c=t?V._c1||(V._c1=H('#c8683c')):V._c2||(V._c2=H('#b3542f'));R[0]=c[0];R[1]=c[1];R[2]=c[2];R[3]=R[4]=0;R[5]=.03;return R;},
  grade:(t,wx,wy,d)=>{const l=t[0]*.3+t[1]*.6+t[2]*.1,x=(wx+wy)*.7071,y=(wx-wy)*.7071,u=((x%6)+6)%6-3,w=((y%6)+6)%6-3,q=u*u+w*w;if(d>8){if(q<2.6){t[0]*=.80;t[1]*=.76;t[2]*=.80;}}else if(l<.20&&q<3.4){t[0]*=.62;t[1]*=.58;t[2]*=.66;}},
  rail:inked('#ee4136','#fff6df'),livery:'slash',gloss:1.4,carBright:1.5,reflect:[.9,.95,1],shadowC:'rgba(38,14,40,1)',shadowA:.55,
  after:(g,tr)=>G.place(g,tr,[{s:K.bush('#5fae4a','#84cf5a'),n:26,k:.72,v:.5},{s:K.tree('#4f9e46','#7cc856'),n:9,k:.7,v:.3},{s:K.rock('#e0a070','#c07848'),n:18,k:.6,v:.6},{s:K.stack('#2b2530','#fff6df'),n:12},{s:K.flag('#ee4136'),n:8,k:.8,v:.1}],47)};};
/* 9. 네온 밤거리 */
V.neon=G=>{const H=G.hex,K=kit(G);return {q:1.6,sun:[-.45,-.55,.95],sunC:[.20,.17,.34],skyC:[.16,.15,.30],back:[12,8,28],carBright:1.15,carSunC:[.95,.90,1.0],carSkyC:[.34,.30,.50],rim:[.2,1.0,1.2,.8],bump:.35,mottle:.35,grain:.14,tracks:.20,stones:0,
  pal:PAL(H,{road:'#4a4470',worn:'#595287',loose:'#393460',stone:'#6a6390',gravel:'#7a7a9a',sand:'#a88f7a',mud:'#1c1430',water:'#0a7fc0'}),wet:.35,off:flat(H,'#2a2150','#352a62',.3),
  grade:(t,wx,wy,d)=>{const c=Math.min(1,Math.max(0,wx/1620)),g=Math.exp(-Math.abs(d-4)*.075)*.30;t[0]+=g*(.10+c*.95);t[1]+=g*(.75-c*.55);t[2]+=g;if(d>9){const x=((wx%46)+46)%46,y=((wy%46)+46)%46,q=Math.min(x,46-x,y,46-y),e=Math.exp(-q*q*.9)*.30+Math.exp(-q*.35)*.05;t[0]+=e*(.25+c*.6);t[1]+=e*(.45-c*.3);t[2]+=e;}},
  rail:neon('#28e6ff','#ff3fb4'),livery:'glow',glow:1,gloss:2,emit:1,reflect:[.55,.45,1.0],shadowA:.5,shadowC:'rgba(6,2,20,1)',live0:beams('190,225,255',88),
  after:(g,tr)=>G.place(g,tr,[{s:K.tower(46,'#1b1836',['#ff5fc0','#37e8ff']),n:9,k:.82,v:.4},{s:K.tower(30,'#201b40',['#ffd166','#37e8ff']),n:12,k:.75,v:.4},{s:K.palm('#19d3b0','#6b4a8a'),n:24,k:.70,v:.3}],53)};};
/* 10. 축제 경기장 */
V.festa=G=>{const H=G.hex,K=kit(G),cols=['#e8433a','#ffd23f','#3f86e0','#ffffff','#3fae5c','#ff8f3f','#c65fd0'];return {q:1.6,sun:[-.56,-.56,.90],sunC:[1.0,.94,.82],skyC:[.34,.37,.45],back:[60,84,58],
  pal:PAL(H,{road:'#b9763f',worn:'#cf9054',loose:'#9b6334',water:'#1f6f8a'}),off:soil(H,'#7a6248','#8a7052','#5d8a38','#83ad4a',.52,.02),
  rail:(()=>{const a=boards('#1e57b5','#ffcf33'),b=boards('#d93a30','#f8f2e4');return (g,w,...q)=>(Math.floor(w.k/54)&1?b:a)(g,w,...q);})(),livery:'two',gloss:1.2,reflect:[.52,.62,.76],
  after:(g,tr)=>{const n=G.place(g,tr,[{s:K.stand(5,'#d93a30',cols),n:5,k:.80,v:0,noflip:1},{s:K.stand(9,'#1e57b5',cols),n:5,k:.72,v:0,noflip:1},{s:K.tent('#ffcf33','#d93a30'),n:7,k:.9},{s:K.tent('#1e57b5','#f8f2e4'),n:6,k:.8},{s:K.flag('#ffcf33'),n:16,k:.8,v:.1},{s:K.flag('#3fae5c'),n:12,k:.8,v:.1},{s:K.banner('#1e57b5','#ffffff'),n:12,v:.1},{s:K.bush('#4f8a34','#78b048'),n:16,k:.6,v:.4}],59);return n;}};};
Object.defineProperty(V,'kit',{value:kit}); // 장식 모형만 빌려 쓰는 곳(scripts/offroad_art)
return V;
})();
