/* '선명한 한낮' 땅 굽기 — 게임 클로저 안에서 돈다(bake_ground.py 가 끼운다).
   화면이 아니라 코스 좌표로 굽는다: 게임은 이 그림을 지금 화면 크기에 맞게 펴기만 한다.
   코스 밖(카메라가 비추는 가장자리)은 SQUEEZE 배 눌러 담는다. 이 다섯 숫자는 게임의 GROUND 와 같아야 한다. */
var GROUND_MAP={S:1.25,L:560,R:220,T:400,B:80,Q:2.5};
var NOON=(()=>{
const H=GFX.hex,{ss,sat,mix}=GFX,R=[0,0,0,0,0,0],J=262143;
const pal=p=>Object.fromEntries(Object.entries({stone:'#a89a86',gravel:'#8f8679',sand:'#dcb673',mud:'#3f2716',ice:'#bfe0f2',water:'#1d4a55',...p}).map(([k,c])=>[k,H(c)]));
// 바깥 땅: 두 흙색 위에 풀이 얼룩으로 번진다. ripple = 바람결, stones = 돌
const soil=(a,b,ga,gb,amount,stones=.10,ripple=0)=>{a=H(a);b=H(b);ga=H(ga);gb=H(gb);
  return (wx,wy,d,big,mid,gn,tl,k3,slope)=>{
    const t=big+.5,m=1+mid*.5+gn*.30,bl=tl.gr[k3],w=.62+bl*.75;
    const g=sat((big*2.6+mid*1.1+amount-.25-slope*.5)*sat((d-2)/14)*3);
    for(let i=0;i<3;i++){const e=(a[i]+(b[i]-a[i])*t)*m,q=(ga[i]+(gb[i]-ga[i])*(mid+.5))*w;R[i]=e+(q-e)*g;}
    const rp=ripple?Math.sin(wx*.12+wy*.058+mid*6+big*9)*ripple*(1-g)*sat(.4+big*2+.3):0;
    R[3]=(bl-.5)*g*.9+rp;R[4]=(tl.gr[(k3+513)&J]-.5)*g*.9-g*.08+rp*.55;R[5]=stones*(1-g);return R;};};
const sun=[-.62,-.50,.80],day={sun,sunC:[.98,.90,.74],skyC:[.30,.34,.42],reflect:[.42,.52,.66]};
return {
  dirt:{...day,pal:pal({road:'#b4713a',worn:'#cb8a4e',loose:'#96592d'}),off:soil('#6d4526','#7d5330','#5f6a2c','#87883f',.12)},
  canyon:{...day,pal:pal({road:'#b88450',worn:'#d09d68',loose:'#99693f',water:'#1c5866'}),off:soil('#7a5c3e','#8f6d49','#56692f','#87903f',.34,.16)},
  desert:{...day,sunC:[1.0,.91,.72],pal:pal({road:'#d3a35b',worn:'#e6bc76',loose:'#bd8a47',stone:'#c0a27a',sand:'#efcd8a',water:'#1f5a62'}),tracks:.24,off:soil('#c18f4c','#d2a25d','#86803c','#a99a4e',-.34,.05,.34)},
  snow:{...day,sunC:[.62,.60,.56],skyC:[.34,.42,.54],reflect:[.60,.74,.92],pal:pal({road:'#d3e0ea',worn:'#c2d3e0',loose:'#e6eff6',stone:'#8d98a3',gravel:'#8b949d',ice:'#8fcdef',mud:'#4c4038',water:'#1f5470'}),tracks:.20,stones:.03,pebble:.62,grain:.10,mottle:.22,
    off:soil('#d6e3ee','#e9f1f7','#8d9a8c','#a9b2a0',-.62,.012,.13)},
  redrock:{...day,pal:pal({road:'#c07547',worn:'#d68d5b',loose:'#a05a35',stone:'#b98a6c',gravel:'#94786a'}),off:soil('#8f4a2c','#a65a37','#71733a','#968d49',-.04,.15)},
  mud:{...day,sunC:[.90,.86,.76],skyC:[.32,.36,.40],pal:pal({road:'#79573a',worn:'#8d684a',loose:'#5d4129',stone:'#8b8172',mud:'#2f1d10',water:'#28473f'}),wet:.16,off:soil('#4b4128','#5a4e33','#41592a','#6d8039',.62,.07)}
};})();
function bakeGround(o){
  const v=NOON[o.def.biome||'dirt'],{sp,hw,N,totalLen,sampleH,distGrid,closest,GW,GH}=o,tl=GFX.tiles(),{ss,sat,mix}=GFX,T=512,M=511,J=T*T-1;
  const C=2.5,FW=Math.ceil(WORLD_W/C)+2,FH=Math.ceil(WORLD_H/C)+2,n=FW*FH,F=()=>new Float32Array(n),h=F(),hr=F(),dist=F(),sh=F(),wat=F(),mud=F(),snd=F(),grv=F(),ice=F(),rib=F(),gx=F(),gy=F();
  const grid=(A,wx,wy)=>{const fx=Math.max(0,Math.min(GW-1.001,wx/WORLD_W*GW-.5)),fy=Math.max(0,Math.min(GH-1.001,wy/WORLD_H*GH-.5)),x=fx|0,y=fy|0,tx=fx-x,ty=fy-y,i=y*GW+x;return mix(mix(A[i],A[i+1],tx),mix(A[i+GW],A[i+GW+1],tx),ty);};
  for(let y=0,i=0;y<FH;y++)for(let x=0;x<FW;x++,i++){
    const wx=x*C,wy=y*C,d=dist[i]=grid(distGrid,wx,wy);
    h[i]=(sampleH(wx-2,wy)+sampleH(wx+2,wy)+sampleH(wx,wy-2)+sampleH(wx,wy+2)+2*sampleH(wx,wy))/6;
    hr[i]=h[i]+(Math.abs(d-hw-4)<2.4?WALL_H*1.15:0);
    if(d<hw+34){
      wat[i]=sampleWaterDepth(o.waterPools,wx,wy);for(const m of o.muds)mud[i]=Math.max(mud[i],mudAmount(m,wx,wy));
      snd[i]=sampleZone(o.sandZones,wx,wy);grv[i]=sampleZone(o.gravelZones,wx,wy);ice[i]=sampleZone(o.iceZones,wx,wy);
      for(const wb of o.washboards){const dx=wx-wb.x,dy=wy-wb.y,al=dx*wb.tx+dy*wb.ty,ac=dx*wb.nx+dy*wb.ny;if(Math.abs(al)<wb.len&&Math.abs(ac)<wb.hw)rib[i]=Math.cos(al/wb.len*Math.PI*wb.ridges)*Math.min(1,(wb.hw-Math.abs(ac))/8);}
    }
  }
  const len=Math.hypot(...v.sun),L=v.sun.map(x=>x/len),fl=Math.hypot(L[0],L[1]),tan=L[2]/fl,lx=L[0]/fl,ly=L[1]/fl,far=Math.min(170,95/tan);
  for(let y=0,i=0;y<FH;y++)for(let x=0;x<FW;x++,i++){
    const x0=Math.max(0,x-1),x1=Math.min(FW-1,x+1),y0=Math.max(0,y-1),y1=Math.min(FH-1,y+1);
    gx[i]=(h[y*FW+x1]-h[y*FW+x0])/((x1-x0)*C);gy[i]=(h[y1*FW+x]-h[y0*FW+x])/((y1-y0)*C);
    let s=0;for(let d=5;d<far;d+=d<30?4:9){const X=Math.round(x+lx*d/C),Y=Math.round(y+ly*d/C);if(X<0||Y<0||X>=FW||Y>=FH)break;const k=(hr[Y*FW+X]-h[i]-d*tan*.86)*.42;if(k>s){s=k;if(s>=1)break;}}
    sh[i]=1-Math.min(1,s);
  }
  const m=GROUND_MAP,TW=Math.round((m.L/m.Q+WORLD_W+m.R/m.Q)*m.S),TH=Math.round((m.T/m.Q+WORLD_H+m.B/m.Q)*m.S),SS=2,acc=new Float32Array(TW*TH*3);
  const un=(t,lo,size)=>{const u=t-lo/m.Q;return u<0?u*m.Q:u>size?size+(u-size)*m.Q:u;};
  const P=v.pal,sun=v.sunC,sky=v.skyC,wet=v.wet||0,occ=o.occlusion,rf=v.reflect;
  for(let py=0;py<TH*SS;py++)for(let pxl=0;pxl<TW*SS;pxl++){
    const wx=un((pxl+.5)/SS/m.S,m.L,WORLD_W),wy=un((py+.5)/SS/m.S,m.T,WORLD_H),out=Math.hypot(Math.max(0,-wx,wx-WORLD_W),Math.max(0,-wy,wy-WORLD_H));
    const fx=Math.max(0,Math.min(WORLD_W,wx))/C,fy=Math.max(0,Math.min(WORLD_H,wy))/C,X=fx|0,Y=fy|0,tx=fx-X,ty=fy-Y,i=Y*FW+X,j=i+FW,a=(1-tx)*(1-ty),b=tx*(1-ty),c=(1-tx)*ty,d=tx*ty;
    const at=A=>A[i]*a+A[i+1]*b+A[j]*c+A[j+1]*d;
    const D=at(dist)+out,near=D<hw+34,Gx=out?0:at(gx),Gy=out?0:at(gy);
    const u=Math.floor(wx*1.35)&M,w=Math.floor(wy*1.35)&M,k=w*T+u,k2=((Math.floor(wy*.31)&M)*T)+(Math.floor(wx*.31)&M),k3=((Math.floor(wy*2.3)&M)*T)+(Math.floor(wx*2.3)&M);
    const big=tl.fb[k2]-.5,mid=tl.fb[k]-.5,gn=tl.gr[k3]-.5,wd=near?at(wat)*(1-ss(hw+2,hw+6,D)):0,md=near?at(mud):0,sd=near?at(snd):0,gv=near?at(grv):0,ic=near?at(ice):0,rb=near?at(rib):0;
    const edge=ss(hw-1,hw+9,D+mid*12);
    let r=0,G=0,B=0,nx=-Gx*1.5-tl.nx[k]*.11,ny=-Gy*1.5-tl.ny[k]*.11,spec=wet*(.35+.65*sat(.5+big*3));
    if(edge<1){
      const cell=Math.min(GH-1,wy/WORLD_H*GH|0)*GW+Math.max(0,Math.min(GW-1,wx/WORLD_W*GW|0)),kk=closest[cell],s=sp[kk],lat=(wx-s.x)*s.nx+(wy-s.y)*s.ny,alo=(wx-s.x)*s.tx+(wy-s.y)*s.ty,ku=lat/hw;
      const worn=sat(1-Math.abs(ku)*1.15+big*.7),loose=ss(.62,1,Math.abs(ku)+big*.35),mm=1+big*(v.mottle??.75)+mid*.35+gn*(v.grain??.34)+rb*.13;
      r=mix(mix(P.road[0],P.worn[0],worn),P.loose[0],loose)*mm;G=mix(mix(P.road[1],P.worn[1],worn),P.loose[1],loose)*mm;B=mix(mix(P.road[2],P.worn[2],worn),P.loose[2],loose)*mm;
      if(wd<.02){const arc=kk*totalLen/N+alo;for(let q=0;q<4;q++){
        const cn=(q-1.5)*hw*.36+Math.sin(arc*.011*(1+q*.17)+q*2)*hw*.16,e=Math.abs(Math.abs(lat-cn)-7.6);
        if(e<3.1){const tread=((arc*.42+(lat-cn)*.5*(q&1?1:-1))%2+2)%2<1?1:.45,f=(1-ss(2.1,3.1,e))*tread*sat(.35+tl.fb[((q*97+(arc*.5|0))&M)*T+(q*31&M)]*1.1)*(v.tracks??.34);r*=1-f;G*=1-f;B*=1-f;ny+=f*.25;}}}
      const pe=tl.ph[k];if(pe>0){const f=sat((loose*.55+(v.stones??.14)+gv*1.4)*1.1-tl.pt[k]*.9);if(f>.02){const st=P.stone,tn=.62+tl.pt[k]*.7;r=mix(r,st[0]*tn,f);G=mix(G,st[1]*tn,f);B=mix(B,st[2]*tn,f);nx-=tl.px[k]*.7*f;ny-=tl.py[k]*.7*f;}}
      if(gv>.02){const f=sat(gv*2.2),tn=.7+gn*.7+mid*.6;r=mix(r,P.gravel[0]*tn,f*.7);G=mix(G,P.gravel[1]*tn,f*.7);B=mix(B,P.gravel[2]*tn,f*.7);nx+=gn*f*.7;ny+=(tl.gr[(k3+7)&J]-.5)*f*.7;}
      if(sd>.02){const f=sat(sd*1.6),rp=Math.sin(wx*.19+wy*.09+mid*7);r=mix(r,P.sand[0],f*.8);G=mix(G,P.sand[1],f*.8);B=mix(B,P.sand[2],f*.8);nx+=rp*.20*f;ny+=rp*.10*f;}
      if(md>.02){const f=sat(md*1.8);r=mix(r,P.mud[0],f*.92);G=mix(G,P.mud[1],f*.92);B=mix(B,P.mud[2],f*.92);spec=Math.max(spec,f*.22*sat(.3+big*3));nx+=mid*f*.8;ny+=big*f*.5;}
      if(ic>.02){const f=sat(ic*2.4),cr=Math.abs(Math.sin(wx*.075+wy*.05+mid*9+big*6))>.987?.35:0;r=mix(r,P.ice[0]*(1+cr),f*.9);G=mix(G,P.ice[1]*(1+cr),f*.9);B=mix(B,P.ice[2]*(1+cr*.4),f*.9);spec=Math.max(spec,f*.9);nx*=1-f*.7;ny*=1-f*.7;}
    }
    if(edge>0){
      const slope=Math.hypot(Gx,Gy),R=v.off(wx,wy,D-hw,big,mid,gn,tl,k3,slope);
      r=mix(r,R[0],edge);G=mix(G,R[1],edge);B=mix(B,R[2],edge);nx+=R[3]*edge;ny+=R[4]*edge;spec*=1-edge*(1-wet*.6);
      if(R[5]&&tl.ph[k]>1.1&&tl.pt[k]<R[5]*edge*sat(1.4-slope*3)){const tn=(v.pebble??.52)+tl.pt[k]*1.6;r=P.stone[0]*tn;G=P.stone[1]*tn;B=P.stone[2]*tn;nx-=tl.px[k]*.8;ny-=tl.py[k]*.8;}
    }
    const il=1/Math.sqrt(nx*nx+ny*ny+1);nx*=il;ny*=il;const nz=il,df=Math.max(0,nx*L[0]+ny*L[1]+nz*L[2])/Math.max(.32,L[2]),sd2=out?1:at(sh);
    const ao=(.55+.45*nz)*(out?1:occ[Math.min(GH-1,wy/WORLD_H*GH|0)*GW+Math.max(0,Math.min(GW-1,wx/WORLD_W*GW|0))])*(1-.30*Math.exp(-Math.abs(D-hw-4)*.20));
    const l0=sky[0]*ao+sun[0]*df*sd2,l1=sky[1]*ao+sun[1]*df*sd2,l2=sky[2]*ao+sun[2]*df*sd2;
    if(wd>.004){
      const f=sat(wd*7),deep=sat(wd*1.5),rr=tl.fb[((Math.floor(wy*2.1+big*30)&M)*T)+(Math.floor(wx*.62+mid*22)&M)]-.5,rp=sat(.5+rr*3.2)*2-1,W0=P.water,fres=sat(.34+.22*(1-deep)+rp*.26);
      r=mix(r*.55,mix(W0[0]*1.7,W0[0],deep),f)*l0+rf[0]*fres*f*.55;G=mix(G*.55,mix(W0[1]*1.7,W0[1],deep),f)*l1+rf[1]*fres*f*.55;B=mix(B*.55,mix(W0[2]*1.7,W0[2],deep),f)*l2+rf[2]*fres*f*.55;
      const gl=rp>.62?(rp-.62)*1.1*sd2:0,foam=wd<.05?(1-wd/.05)*.22*sat(.4+mid*3):0;r+=gl*sun[0]*.6+foam*l0;G+=gl*sun[1]*.6+foam*l1;B+=gl*sun[2]*.6+foam*l2;
    }else{
      if(wet&&edge<1){const w0=1-wet*.42*(1-edge*.5);r*=w0;G*=w0;B*=w0;}
      r*=l0;G*=l1;B*=l2;
      if(spec>.02){const q=spec*(.10+.42*sat(.55+big*3.2)*sat(1-Math.abs(nx)*2.2)),hl=Math.pow(sat(nx*L[0]*.62+(ny*.55+nz*.80)*.9),26)*spec*.55*sd2;r+=rf[0]*q+sun[0]*hl;G+=rf[1]*q+sun[1]*hl;B+=rf[2]*q+sun[2]*hl;}
    }
    const q=((py>>1)*TW+(pxl>>1))*3;acc[q]+=r;acc[q+1]+=G;acc[q+2]+=B;
  }
  const c=document.createElement('canvas');c.width=TW;c.height=TH;const g=c.getContext('2d'),im=g.createImageData(TW,TH);
  for(let i=0,q=0;i<acc.length;i+=3,q+=4){im.data[q]=GFX.enc(acc[i]/4);im.data[q+1]=GFX.enc(acc[i+1]/4);im.data[q+2]=GFX.enc(acc[i+2]/4);im.data[q+3]=255;}
  g.putImageData(im,0,0);return c;
}
