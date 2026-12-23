/* 방구차 그래픽 시안 엔진 — 게임 클로저 안에 끼워 넣어 실제 게임으로 그린다(lab/shoot.py).
   바꾸는 것: 코스 바닥·난간·장식 굽기(경기 전 1회), 차량 사진(각도별 1회), 그림자 한 장.
   안 바꾸는 것: 물리·충돌·코스 모양·카메라·통신·가림 처리 데이터. */
const GFX=(()=>{
const V=()=>window.GFXV;
const lin=new Float32Array(256);for(let i=0;i<256;i++)lin[i]=Math.pow(i/255,2.2);
const out=new Uint8ClampedArray(4097);for(let i=0;i<=4096;i++){const x=i/4096*1.6;out[i]=255*Math.pow(Math.min(1,x*(1+x*.18)/(1+x*.30)*1.10),1/2.2);}
const enc=v=>out[v<=0?0:v>=1.6?4096:(v*2560)|0];
const hex=h=>{const n=parseInt(h.slice(1),16);return [lin[n>>16],lin[n>>8&255],lin[n&255]];};
const mix=(a,b,t)=>a+(b-a)*t,sat=x=>x<0?0:x>1?1:x,ss=(a,b,x)=>{x=sat((x-a)/(b-a));return x*x*(3-2*x);};
const unit=a=>{const k=1/(Math.hypot(...a)||1);return a.map(x=>x*k);};
/* ── 되풀이되는 무늬 타일(한 번 계산해 표에서 읽는다) ── */
const T=512,M=T-1;let tiles=null;
function makeTiles(){
  if(tiles)return tiles;
  const R=mulberry(77),fb=new Float32Array(T*T),gr=new Float32Array(T*T),ph=new Float32Array(T*T),pt=new Float32Array(T*T);
  for(const [per,amp] of [[6,.42],[14,.26],[32,.16],[72,.10],[150,.06]]){
    const L=new Float32Array(per*per);for(let i=0;i<L.length;i++)L[i]=R();
    for(let y=0;y<T;y++){const fy=y/T*per,y0=fy|0,ty=fy-y0,sy=ty*ty*(3-2*ty),a=(y0%per)*per,b=((y0+1)%per)*per;
      for(let x=0;x<T;x++){const fx=x/T*per,x0=fx|0,tx=fx-x0,sx=tx*tx*(3-2*tx),x1=(x0+1)%per,X=x0%per;
        fb[y*T+x]+=amp*mix(mix(L[a+X],L[a+x1],sx),mix(L[b+X],L[b+x1],sx),sy);}}
  }
  for(let i=0;i<gr.length;i++)gr[i]=R();
  for(let i=0;i<5200;i++){
    const cx=R()*T,cy=R()*T,r=.8+Math.pow(R(),4)*4.6,tone=R();
    for(let y=-Math.ceil(r);y<=r;y++)for(let x=-Math.ceil(r);x<=r;x++){
      const d=(x*x+y*y)/(r*r);if(d>=1)continue;
      const j=((cy+y|0)&M)*T+((cx+x|0)&M),h=Math.sqrt(1-d)*r;if(h>ph[j]){ph[j]=h;pt[j]=tone+.001;}
    }
  }
  const nx=new Float32Array(T*T),ny=new Float32Array(T*T),px=new Float32Array(T*T),py=new Float32Array(T*T);
  for(let y=0;y<T;y++)for(let x=0;x<T;x++){
    const i=y*T+x,r=y*T+((x+1)&M),d=((y+1)&M)*T+x;
    nx[i]=(fb[r]-fb[i])*18+(gr[r]-gr[i])*.32;ny[i]=(fb[d]-fb[i])*18+(gr[d]-gr[i])*.32;
    px[i]=ph[r]-ph[i];py[i]=ph[d]-ph[i];
  }
  return tiles={fb,gr,ph,pt,nx,ny,px,py};
}
let roadMask=null,last={};
/* ── 1. 바닥 ── */
function ground(o){
  const t0=performance.now(),v=V(),{sp,hw,N,totalLen,sampleH,distGrid,closest,GW,GH}=o,tl=makeTiles();
  const Q=v.q||1.5,W=Math.round(BAKE_W*Q),H=Math.round(BAKE_H*Q);
  const off=document.createElement('canvas');off.width=W;off.height=H;const g=off.getContext('2d');
  const C=2.5,FW=Math.ceil(WORLD_W/C)+2,FH=Math.ceil(WORLD_H/C)+2,n=FW*FH;
  const F=()=>new Float32Array(n),h=F(),hr=F(),dist=F(),sh=F(),wat=F(),mud=F(),snd=F(),grv=F(),ice=F(),lr=F(),lg=F(),lb=F(),gx=F(),gy=F();
  const grid=(A,wx,wy)=>{const fx=Math.max(0,Math.min(GW-1.001,wx/WORLD_W*GW-.5)),fy=Math.max(0,Math.min(GH-1.001,wy/WORLD_H*GH-.5)),x=fx|0,y=fy|0,tx=fx-x,ty=fy-y,i=y*GW+x;
    return mix(mix(A[i],A[i+1],tx),mix(A[i+GW],A[i+GW+1],tx),ty);};
  const lights=(v.lights?v.lights(o):[]);
  for(let y=0,i=0;y<FH;y++)for(let x=0;x<FW;x++,i++){
    const wx=x*C,wy=y*C,d=dist[i]=grid(distGrid,wx,wy);
    h[i]=(sampleH(wx-2,wy)+sampleH(wx+2,wy)+sampleH(wx,wy-2)+sampleH(wx,wy+2)+2*sampleH(wx,wy))/6;
    hr[i]=h[i]+(Math.abs(d-hw-4)<2.4?WALL_H*(v.railShadow||1):0);
    if(d<hw+34){
      wat[i]=sampleWaterDepth(o.waterPools,wx,wy);
      for(const m of o.muds)mud[i]=Math.max(mud[i],mudAmount(m,wx,wy));
      snd[i]=sampleZone(o.sandZones,wx,wy);grv[i]=sampleZone(o.gravelZones,wx,wy);ice[i]=sampleZone(o.iceZones,wx,wy);
    }
    for(const L of lights){const dx=(wx-L[0])/L[2],dy=(wy-L[1])/L[2],q=dx*dx+dy*dy;if(q>=1)continue;const f=(1-q)*(1-q)*L[4];lr[i]+=L[3][0]*f;lg[i]+=L[3][1]*f;lb[i]+=L[3][2]*f;}
  }
  const L=unit(v.sun),tan=L[2]/Math.hypot(L[0],L[1]),lx=L[0]/Math.hypot(L[0],L[1]),ly=L[1]/Math.hypot(L[0],L[1]),far=Math.min(170,95/tan);
  for(let y=0,i=0;y<FH;y++)for(let x=0;x<FW;x++,i++){
    const x0=Math.max(0,x-1),x1=Math.min(FW-1,x+1),y0=Math.max(0,y-1),y1=Math.min(FH-1,y+1);
    gx[i]=(h[y*FW+x1]-h[y*FW+x0])/((x1-x0)*C);gy[i]=(h[y1*FW+x]-h[y0*FW+x])/((y1-y0)*C);
    let s=0;for(let d=5;d<far;d+=d<30?4:9){
      const X=Math.round(x+lx*d/C),Y=Math.round(y+ly*d/C);if(X<0||Y<0||X>=FW||Y>=FH)break;
      const k=(hr[Y*FW+X]-h[i]-d*tan*.86)*.42;if(k>s){s=k;if(s>=1)break;}
    }
    sh[i]=1-Math.min(1,s);
  }
  const img=g.createImageData(W,H),px=img.data,road=new Uint8Array(W*H),prevY=new Int16Array(W).fill(-1);
  const base=v.back||[30,18,10];for(let i=0;i<px.length;i+=4){px[i]=base[0];px[i+1]=base[1];px[i+2]=base[2];px[i+3]=255;}
  const P=v.pal,sun=v.sunC,sky=v.skyC,wet=v.wet||0,step=1.4/Q,cel=v.cel||0,bump=v.bump??1,occ=o.occlusion;
  const tot=[0,0,0],TS=1.25,TW=Math.ceil(WORLD_W*TS),TH=Math.ceil(WORLD_H*TS),tex=v.record?new Uint8ClampedArray(TW*TH*4):null;
  for(let dep=0;dep<VIEW.h+60;dep+=step){
    const persp=perspective(dep/VIEW.h),byB=VIEW.top+dep*persp*VIEW.sy;
    for(let bx=0;bx<W;bx++){
      const wx=VIEW.w*.5+(bx/Q-BAKE_W*.5-(.5-dep/VIEW.h)*VIEW.shear)/(persp*VIEW.sx),wy=dep;
      const fx=wx<0?0:wx>WORLD_W?WORLD_W/C:wx/C,fy=wy>WORLD_H?WORLD_H/C:wy/C,X=fx|0,Y=fy|0,tx=fx-X,ty=fy-Y,i=Y*FW+X,j=i+FW;
      const a=(1-tx)*(1-ty),b=tx*(1-ty),c=(1-tx)*ty,d=tx*ty;
      const at=A=>A[i]*a+A[i+1]*b+A[j]*c+A[j+1]*d;
      const ht=at(h),D=at(dist),Gx=at(gx),Gy=at(gy);
      const u=(wx*1.35|0)&M,w=(wy*1.35|0)&M,k=w*T+u,k2=(((wy*.31|0)&M)*T)+((wx*.31|0)&M),k3=(((wy*2.3|0)&M)*T)+((wx*2.3|0)&M);
      const big=tl.fb[k2]-.5,mid=tl.fb[k]-.5,gn=tl.gr[k3]-.5;
      const wd=D<hw+34?at(wat):0,md=D<hw+34?at(mud):0,sd=D<hw+34?at(snd):0,gv=D<hw+34?at(grv):0,ic=D<hw+34?at(ice):0;
      const edge=ss(hw-1,hw+9,D+mid*(v.edge??12));
      let r,G,B,nx=-Gx*1.5-tl.nx[k]*.11*bump,ny=-Gy*1.5-tl.ny[k]*.11*bump,spec=wet*(.35+.65*sat(.5+big*3)),peb=0;
      // 길: 다져진 가운데, 느슨한 가장자리, 바퀴 자국
      const kk=closest[Math.min(GH-1,wy/WORLD_H*GH|0)*GW+Math.max(0,Math.min(GW-1,wx/WORLD_W*GW|0))],s=sp[kk];
      const lat=(wx-s.x)*s.nx+(wy-s.y)*s.ny,alo=(wx-s.x)*s.tx+(wy-s.y)*s.ty,ku=lat/hw;
      if(edge<1){
        const worn=sat(1-Math.abs(ku)*1.15+big*.7),loose=ss(.62,1,Math.abs(ku)+big*.35);
        r=mix(P.road[0],P.worn[0],worn);G=mix(P.road[1],P.worn[1],worn);B=mix(P.road[2],P.worn[2],worn);
        r=mix(r,P.loose[0],loose);G=mix(G,P.loose[1],loose);B=mix(B,P.loose[2],loose);
        const m=1+big*(v.mottle??.75)+mid*.35+gn*(v.grain??.34);r*=m;G*=m;B*=m;
        if(v.tracks!==0&&wd<.02){
          const arc=kk*totalLen/N+alo;
          for(let q=0;q<4;q++){
            const cn=(q-1.5)*hw*.36+Math.sin(arc*.011*(1+q*.17)+q*2)*hw*.16,e=Math.abs(Math.abs(lat-cn)-7.6);
            if(e<3.1){const tread=((arc*.42+(lat-cn)*.5*(q&1?1:-1))%2+2)%2<1?1:.45,f=(1-ss(2.1,3.1,e))*tread*sat(.35+tl.fb[((q*97+(arc*.5|0))&M)*T+(q*31&M)]*1.1)*(v.tracks??.34);
              r*=1-f;G*=1-f;B*=1-f;ny+=f*.25;}
          }
        }
        if(v.roadFx){tot[0]=r;tot[1]=G;tot[2]=B;v.roadFx(tot,ku,kk*totalLen/N+alo,big,mid,gn,D-hw);r=tot[0];G=tot[1];B=tot[2];}
        const pe=tl.ph[k];if(pe>0){const f=sat((loose*.55+(v.stones??.14)+gv*1.4)*1.1-tl.pt[k]*.9);if(f>.02){const st=P.stone,tn=.62+tl.pt[k]*.7;r=mix(r,st[0]*tn,f);G=mix(G,st[1]*tn,f);B=mix(B,st[2]*tn,f);nx-=tl.px[k]*.7*f;ny-=tl.py[k]*.7*f;peb=f;}}
        if(gv>.02){const f=sat(gv*2.2),tn=.7+gn*.7+mid*.6;r=mix(r,P.gravel[0]*tn,f*.7);G=mix(G,P.gravel[1]*tn,f*.7);B=mix(B,P.gravel[2]*tn,f*.7);nx+=gn*f*.7;ny+=(tl.gr[(k3+7)&(T*T-1)]-.5)*f*.7;}
        if(sd>.02){const f=sat(sd*1.6),rp=Math.sin(wx*.19+wy*.09+mid*7);r=mix(r,P.sand[0],f*.8);G=mix(G,P.sand[1],f*.8);B=mix(B,P.sand[2],f*.8);nx+=rp*.20*f;ny+=rp*.10*f;}
        if(md>.02){const f=sat(md*1.8);r=mix(r,P.mud[0],f*.92);G=mix(G,P.mud[1],f*.92);B=mix(B,P.mud[2],f*.92);spec=Math.max(spec,f*.22*sat(.3+big*3));nx+=mid*f*.8;ny+=big*f*.5;}
        if(ic>.02){const f=sat(ic*2.4);r=mix(r,P.ice[0],f*.9);G=mix(G,P.ice[1],f*.9);B=mix(B,P.ice[2],f*.9);spec=Math.max(spec,f);nx*=1-f*.7;ny*=1-f*.7;}
      }else r=G=B=0;
      if(edge>0){
        const R=v.off(wx,wy,ht,D-hw,big,mid,gn,tl,k,k3,Math.hypot(Gx,Gy));
        r=mix(r,R[0],edge);G=mix(G,R[1],edge);B=mix(B,R[2],edge);nx=mix(nx,nx+R[3],edge);ny=mix(ny,ny+R[4],edge);spec*=1-edge*(1-wet*.6);
        if(R[5]&&tl.ph[k]>1.1&&tl.pt[k]<R[5]*edge*sat(1.4-Math.hypot(Gx,Gy)*3)){const tn=.7+tl.pt[k]*1.6;r=P.stone[0]*tn;G=P.stone[1]*tn;B=P.stone[2]*tn;nx-=tl.px[k]*.8;ny-=tl.py[k]*.8;}
      }
      const il=1/Math.sqrt(nx*nx+ny*ny+1);nx*=il;ny*=il;const nz=il;
      let df=Math.max(0,nx*L[0]+ny*L[1]+nz*L[2])/Math.max(.32,L[2]),sd2=at(sh);
      const ao=(.55+.45*nz)*(occ[Math.min(GH-1,wy/WORLD_H*GH|0)*GW+Math.max(0,Math.min(GW-1,wx/WORLD_W*GW|0))])*(1-.30*Math.exp(-Math.abs(D-hw-4)*.20));
      if(cel){const q=df*sd2;df=q>.98?1.12:q>.62?.92:q>.25?.62:.36;sd2=1;}
      let lr0=sky[0]*ao+sun[0]*df*sd2,lg0=sky[1]*ao+sun[1]*df*sd2,lb0=sky[2]*ao+sun[2]*df*sd2;
      if(lights.length){const e=.45+.55*nz+ny*.5;lr0+=at(lr)*e;lg0+=at(lg)*e;lb0+=at(lb)*e;}
      if(wd>.004){ // 물: 깊이 → 바닥이 비치는 얕은 물 → 하늘이 비치는 깊은 물
        const f=sat(wd*7),deep=sat(wd*1.5),rr=tl.fb[(((wy*2.1+big*30|0)&M)*T)+((wx*.62+mid*22|0)&M)]-.5,rp=sat(.5+rr*3.2)*2-1,W0=P.water;
        const fres=sat(.34+.22*(1-deep)+rp*.26),rf=v.reflect||sky;
        r=mix(r*.55,mix(W0[0]*1.7,W0[0],deep),f);G=mix(G*.55,mix(W0[1]*1.7,W0[1],deep),f);B=mix(B*.55,mix(W0[2]*1.7,W0[2],deep),f);
        r=r*lr0+rf[0]*fres*f*.55;G=G*lg0+rf[1]*fres*f*.55;B=B*lb0+rf[2]*fres*f*.55;
        const gl=rp>.62?(rp-.62)*1.1*sd2:0,foam=wd<.05?(1-wd/.05)*.22*sat(.4+mid*3):0;r+=gl*sun[0]*.6+foam*lr0;G+=gl*sun[1]*.6+foam*lg0;B+=gl*sun[2]*.6+foam*lb0;
      }else{
        if(wet&&edge<1){const w0=1-wet*.42*(1-edge*.5);r*=w0;G*=w0;B*=w0;}
        r*=lr0;G*=lg0;B*=lb0;
        if(spec>.02){const rf=v.reflect||sky,q=spec*(.10+.42*sat(.55+big*3.2)*sat(1-Math.abs(nx)*2.2)),hl=Math.pow(sat(nx*L[0]*.62+(ny*.55+nz*.80)*.9),26)*spec*.55*sd2;
          r+=rf[0]*q+sun[0]*hl;G+=rf[1]*q+sun[1]*hl;B+=rf[2]*q+sun[2]*hl;}
      }
      if(v.grade){tot[0]=r;tot[1]=G;tot[2]=B;v.grade(tot,wx,wy,D-hw,ht);r=tot[0];G=tot[1];B=tot[2];}
      const R8=enc(r),G8=enc(G),B8=enc(B);
      if(tex&&wx>=0&&wx<WORLD_W&&wy<WORLD_H){const q=((wy*TS|0)*TW+(wx*TS|0))*4;tex[q]=R8;tex[q+1]=G8;tex[q+2]=B8;tex[q+3]=255;}
      const by=Math.max(0,Math.min(H-1,Math.round((byB-ht*VIEW.z*persp)*Q))),pv=prevY[bx]<0?by:prevY[bx];prevY[bx]=by;
      const isRoad=D<=hw+7?1:0;
      for(let y=pv<by?pv:by,e=pv>by?pv:by;y<=e;y++){const q=(y*W+bx),z=q*4;px[z]=R8;px[z+1]=G8;px[z+2]=B8;road[q]=isRoad;}
    }
  }
  if(tex){for(let i=4;i<tex.length;i+=4)if(!tex[i+3]){tex[i]=tex[i-4];tex[i+1]=tex[i-3];tex[i+2]=tex[i-2];tex[i+3]=255;}last.tex={data:tex,W:TW,H:TH,S:TS};}
  g.putImageData(img,0,0);g.scale(Q,Q);roadMask={road,W,H,Q};last.ground=performance.now()-t0;last.px=[W,H];
  return {off,g};
}
/* 실제 게임에 넣을 때의 길: 코스마다 미리 구운 땅 그림 한 장을 받아, 지금 화면 크기에 맞게 펴기만 한다 */
function project(o,Q){
  const t0=performance.now(),{data,W:TW,H:TH,S:TS}=last.tex,src=new Uint32Array(data.buffer),W=Math.round(BAKE_W*Q),H=Math.round(BAKE_H*Q),off=document.createElement('canvas');off.width=W;off.height=H;
  const g=off.getContext('2d'),img=g.createImageData(W,H),dst=new Uint32Array(img.data.buffer),prev=new Int16Array((W>>1)+1).fill(-1);
  for(let dep=0;dep<VIEW.h+60;dep+=1.4/Q){
    const persp=perspective(dep/VIEW.h),byB=VIEW.top+dep*persp*VIEW.sy,row=Math.min(TH-1,dep*TS|0)*TW,k=1/(Q*persp*VIEW.sx),x0=VIEW.w*.5+(-BAKE_W*.5-(.5-dep/VIEW.h)*VIEW.shear)/(persp*VIEW.sx);
    for(let c=0,bx=0;bx<W;bx+=2,c++){
      const wx=x0+bx*k,by=Math.max(0,Math.min(H-1,Math.round((byB-o.sampleH(wx,dep)*VIEW.z*persp)*Q))),pv=prev[c]<0?by:prev[c];prev[c]=by;
      const u=wx*TS,a=src[row+(u<0?0:u>=TW?TW-1:u|0)],u1=(wx+k)*TS,b=src[row+(u1<0?0:u1>=TW?TW-1:u1|0)];
      for(let y=pv<by?pv:by,e=pv>by?pv:by;y<=e;y++){dst[y*W+bx]=a;dst[y*W+bx+1]=b;}
    }
  }
  g.putImageData(img,0,0);last.project=performance.now()-t0;return off;
}
/* ── 2. 작은 3D 물체를 게임 카메라 각도로 찍는 사진기(차량·장식 공용) ── */
function shoot(mesh,cols,a0,units,size,opt){
  const v=V(),SS=2,S=size*SS,nP=S*S,z=new Float32Array(nP).fill(-1e5),mat=new Int16Array(nP).fill(-1),nb=new Float32Array(nP*3),mb=new Float32Array(nP*3);
  const vt=mesh.v,ix=mesh.indices,a=Math.cos(a0),b=Math.sin(a0),up=Math.cos(RACE_ELEVATION),dn=Math.sin(RACE_ELEVATION),sc=S/units,oy=S*(opt.oy??.5)+(opt.lift??8.5)*sc,cnt=vt.length/7;
  const p=new Float32Array(cnt*6),L=unit(opt.sun||v.carSun||v.sun);
  for(let i=0;i<cnt;i++){const j=i*7,q=i*6,x=vt[j],y=vt[j+1],h=vt[j+2],X=a*x-b*y,Y=b*x+a*y;
    p[q]=S*.5+X*sc;p[q+1]=oy+(Y*dn-h*up)*sc;p[q+2]=Y*up+h*dn;p[q+3]=a*vt[j+3]-b*vt[j+4];p[q+4]=b*vt[j+3]+a*vt[j+4];p[q+5]=vt[j+5];}
  // 해 방향 그림자 지도
  const LM=192,ld=new Float32Array(LM*LM).fill(-1e5),U=unit([-L[1],L[0],0]),Wv=[U[1]*L[2]-U[2]*L[1],U[2]*L[0]-U[0]*L[2],U[0]*L[1]-U[1]*L[0]],ls=LM/(units*1.25),lc=opt.lz??9;
  const lp=new Float32Array(cnt*3);
  for(let i=0;i<cnt;i++){const j=i*7,x=vt[j],y=vt[j+1],h=vt[j+2]-lc,X=a*x-b*y,Y=b*x+a*y;lp[i*3]=LM/2+(X*U[0]+Y*U[1]+h*U[2])*ls;lp[i*3+1]=LM/2+(X*Wv[0]+Y*Wv[1]+h*Wv[2])*ls;lp[i*3+2]=X*L[0]+Y*L[1]+h*L[2];}
  const solid=mesh.solidCount??ix.length;
  const tri=(P,st,W,H,q,r,s,fn)=>{const x=P[q*st],y=P[q*st+1],ax=P[r*st]-x,ay=P[r*st+1]-y,bx=P[s*st]-x,by=P[s*st+1]-y,det=ax*by-ay*bx;if(Math.abs(det)<1e-3)return;
    const x0=Math.max(0,Math.ceil(Math.min(x,x+ax,x+bx)-.5)),x1=Math.min(W-1,Math.floor(Math.max(x,x+ax,x+bx)-.5)),y0=Math.max(0,Math.ceil(Math.min(y,y+ay,y+by)-.5)),y1=Math.min(H-1,Math.floor(Math.max(y,y+ay,y+by)-.5));
    for(let Y=y0;Y<=y1;Y++)for(let X=x0;X<=x1;X++){const u=((X+.5-x)*by-(Y+.5-y)*bx)/det,w=(ax*(Y+.5-y)-ay*(X+.5-x))/det;if(u<-1e-4||w<-1e-4||u+w>1.0001)continue;fn(Y*W+X,1-u-w,u,w);}};
  for(let j=0;j<solid;j+=3){const q=ix[j],r=ix[j+1],s=ix[j+2];tri(lp,3,LM,LM,q,r,s,(i,A,B,C)=>{const d=lp[q*3+2]*A+lp[r*3+2]*B+lp[s*3+2]*C;if(d>ld[i])ld[i]=d;});}
  for(let j=0;j<ix.length;j+=3){const q=ix[j],r=ix[j+1],s=ix[j+2],m=vt[q*7+6],refl=m===14&&opt.truck;
    if(refl)continue;
    tri(p,6,S,S,q,r,s,(i,A,B,C)=>{const d=p[q*6+2]*A+p[r*6+2]*B+p[s*6+2]*C;if(d<z[i])return;z[i]=d;mat[i]=m;for(let k=0;k<3;k++){nb[i*3+k]=p[q*6+3+k]*A+p[r*6+3+k]*B+p[s*6+3+k]*C;mb[i*3+k]=vt[q*7+k]*A+vt[r*7+k]*B+vt[s*7+k]*C;}});}
  const acc=new Float32Array(size*size*4),cb=opt.truck?(v.carBright??1.40):1,sun=(opt.sunC||v.carSunC||v.sunC).map(x=>x*cb),sky=(opt.skyC||v.carSkyC||v.skyC).map(x=>x*(cb>1?cb*1.12:cb)),cel=v.cel,ink=v.ink??.35,rim=v.rim,tl=makeTiles(),gl=v.gloss??1,rc=[0,0,0];
  const R1=Math.max(1,Math.round(sc*.5));
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){
    const i=y*S+x,m=mat[i];if(m<0)continue;
    let nx=nb[i*3],ny=nb[i*3+1],nz=nb[i*3+2];const nl=1/(Math.hypot(nx,ny,nz)||1);nx*=nl;ny*=nl;nz*=nl;
    const mx=mb[i*3],my=mb[i*3+1],mz=mb[i*3+2],nv=ny*up+nz*dn;if(nv<0){nx=-nx;ny=-ny;nz=-nz;}
    let c=cols[m]||cols[0];rc[0]=c[0];rc[1]=c[1];rc[2]=c[2];
    const lnx=a*nx+b*ny,lny=-b*nx+a*ny;let paint=opt.truck&&m===0;
    if(opt.decal)opt.decal(rc,m,mx,my,mz,lnx,lny,nz);
    if(opt.truck&&v.mud){const f=sat((v.mud*9+(tl.fb[((mz*9|0)&M)*T+((mx*7+my*3|0)&M)]-.5)*13-mz)*.30)*(m===6?.35:.88);const md=v.mudC||[.16,.085,.04];for(let k=0;k<3;k++)rc[k]=mix(rc[k],md[k],f);if(f>.5)paint=false;}
    const X=a*mx-b*my,Y=b*mx+a*my,h=mz-lc,U0=LM/2+(X*U[0]+Y*U[1]+h*U[2])*ls,V0=LM/2+(X*Wv[0]+Y*Wv[1]+h*Wv[2])*ls,dz=X*L[0]+Y*L[1]+h*L[2]+.9;
    let s=0;for(let k=0;k<4;k++){const q=((V0+(k>>1)-.5)|0)*LM+((U0+(k&1)-.5)|0);s+=ld[q]>dz?0:.25;}
    let ao=1;for(const o of [R1,-R1,R1*S,-R1*S,2*R1*(S+1),2*R1*(S-1)]){const d=z[i+o]-z[i];if(d>.5&&d<8)ao-=.085;}
    ao*=.62+.38*sat(mz/9+.25);
    let df=Math.max(0,nx*L[0]+ny*L[1]+nz*L[2])*s;
    if(cel)df=df>.55?1:df>.2?.62:.22;
    const hemi=(.5+.5*nz)*ao,f0=1-Math.max(0,nx*0+ny*up+nz*dn),fr=f0*f0*f0;
    let r=rc[0]*(sky[0]*hemi+sun[0]*df),G=rc[1]*(sky[1]*hemi+sun[1]*df),B=rc[2]*(sky[2]*hemi+sun[2]*df);
    const rz=2*nv*nz-dn,rx=2*nv*nx,ry=2*nv*ny-up,rl=Math.max(0,rx*L[0]+ry*L[1]+rz*L[2]);
    const shiny=opt.truck?(paint?.55*gl:m===6?1.1:m===4||m===10||m===20?.75:.07):(opt.shine||0);
    if(shiny){const hz=ss(-.12,.30,rz),k=shiny*(.10+.75*fr)*(m===6?.45:1),rf=v.reflect||sky;r+=rf[0]*hz*k;G+=rf[1]*hz*k;B+=rf[2]*hz*k;
      if(m===6&&opt.truck){const st=ss(.70,.86,Math.sin((my*.55+mz*.9+mx*.34)*.40+1.1))*.34+ss(12,20,mz)*.16;r+=rf[0]*st;G+=rf[1]*st;B+=rf[2]*st;}
      let hl=Math.pow(rl,cel?60:42)*shiny*1.5*s;if(cel)hl=hl>.35?.9:0;r+=sun[0]*hl;G+=sun[1]*hl;B+=sun[2]*hl;}
    if(rim){const q=Math.pow(f0,2.2)*sat(-ny*.9+nz*.5+.1)*rim[3];r+=rim[0]*q;G+=rim[1]*q;B+=rim[2]*q;}
    if(opt.truck&&v.emit){if(m===8){r=1.5;G=1.35;B=1;}else if(m===9){r+=.9;G+=.06;B+=.03;}else if(m===7){r+=.7;G+=.36;B+=.05;}}
    if(opt.under){const q=sat(1-mz/9)*sat(.4-nz*.6);r+=opt.under[0]*q;G+=opt.under[1]*q;B+=opt.under[2]*q;}
    // 윤곽: 바깥은 어두운 테, 안쪽은 깊이가 뛰는 곳만
    const w=v.inkW||1;let e=0;for(const o of [w,-w,w*S,-w*S]){if(mat[i+o]<0||mat[i+o]===undefined)e=Math.max(e,ink);else if(z[i]-z[i+o]<-2.2)e=Math.max(e,ink*.6);}
    r*=1-e;G*=1-e;B*=1-e;
    const q=((y>>1)*size+(x>>1))*4;acc[q]+=r;acc[q+1]+=G;acc[q+2]+=B;acc[q+3]++;
  }
  const im=new ImageData(size,size),D=im.data;
  for(let i=0;i<acc.length;i+=4){const k=acc[i+3];if(!k)continue;D[i]=enc(acc[i]/k);D[i+1]=enc(acc[i+1]/k);D[i+2]=enc(acc[i+2]/k);D[i+3]=k*63.75;}
  return im;
}
const DIG=['757','262','717','717','557','747','747','711','757','757'];
const FONT={0:[7,5,5,5,7],1:[2,6,2,2,7],2:[7,1,7,4,7],3:[7,1,7,1,7],4:[5,5,7,1,1],5:[7,4,7,1,7],6:[7,4,7,5,7],7:[7,1,2,2,2],8:[7,5,7,5,7],9:[7,5,7,1,7]};
function decals(type,paint,close){
  const v=V(),rig=PICKUP_RIGS[type],num=String((paint*7+type*13+3)%89+10),cx=(rig.top0+rig.top1)/2,wt=hex(v.decal?.[0]||'#f7f3e6'),dk=hex(v.decal?.[1]||'#1d2023'),st=v.livery||'twin';
  const glyph=(u,w)=>{const d=u<0?0:1,q=u<0?u+4.6:u-.4,col=Math.floor(q/1.4),row=Math.floor(w/1.55);return col>=0&&col<3&&row>=0&&row<5&&(FONT[num[d]][row]>>(2-col)&1);};
  return (c,m,x,y,z,nx,ny,nz)=>{
    if(m!==0&&m!==15&&m!==5)return;
    const top=nz>.62,side=Math.abs(ny)>.6;
    if(m===0){
      if(st==='twin'&&top){const q=Math.abs(y);if(q>1.1&&q<3.3){c[0]=wt[0];c[1]=wt[1];c[2]=wt[2];}}
      if(st==='two'&&side&&z<rig.belt-1.9){c[0]=wt[0];c[1]=wt[1];c[2]=wt[2];}
      if(st==='slash'&&side){const q=(x+z*1.3+60)%22;if(q<5.5&&x<6){c[0]=wt[0];c[1]=wt[1];c[2]=wt[2];}else if(q<7&&x<6){c[0]=dk[0];c[1]=dk[1];c[2]=dk[2];}}
      if(st==='slash'&&top&&x>9){const q=Math.abs(y);if(q<2.6){c[0]=dk[0];c[1]=dk[1];c[2]=dk[2];}}
      if(st==='glow'){if(side&&Math.abs(z-(rig.belt-2.0))<.75){c[0]=.10;c[1]=2.2;c[2]=2.6;}else if(top&&Math.abs(Math.abs(y)-5.2)<.75){c[0]=2.6;c[1]=.12;c[2]=1.5;}else for(let k=0;k<3;k++)c[k]*=.80;}
    }
    if(v.numbers===0||(!close&&nz<=.62))return;
    // 새 차 5종: 문이 좁아 옆 번호가 잘린다. 지붕에 짐받이가 있는 두 대는 지붕 번호도 없다.
    if(type>4&&(!top||type===7||type===9))return;
    // 지붕과 문의 경기 번호판
    let u=9,w=9;
    if(top&&z>rig.roof-1.6){u=-(y);w=(rig.top1-1.2-x);const r=Math.hypot(y,x-cx);if(r>5.2)return;u=y;w=3.9-(x-cx)+0;if(m!==0)return;}
    else if(side&&z<rig.belt+.6&&Math.abs(x+.5)<5.4&&m===0){u=(ny>0?1:-1)*(x+.5);w=(rig.belt-.6-z);if(w>8.4||w<-1)return;}
    else return;
    const k=glyph(u,w)?dk:wt;c[0]=k[0];c[1]=k[1];c[2]=k[2];
  };
}
function truck(type,paint,step,close){
  if(!truckModels.has(type))truckModels.set(type,makeTruckModel(VEHICLES[type],type));
  const v=V(),cols=truckPaints[paint].map(c=>c.map(x=>lin[x|0]));
  const c0=cols[0],Y0=c0[0]*.3+c0[1]*.59+c0[2]*.11,st=v.carSat??1.22;cols[0]=c0.map(x=>Math.max(.004,Y0+(x-Y0)*st));if(v.paint)cols[0]=v.paint(cols[0]);if(v.metal)for(const m of [15,16])cols[m]=hex(v.metal);
  return shoot(truckModels.get(type),cols,step*Math.PI/24,56,close?224:148,{truck:true,decal:decals(type,paint,close),under:v.under?.(cols[0])});
}
/* 해 방향으로 눕는 차 그림자 — 한 장으로 옛 타원 그림자를 대신한다 */
const shadows=new Map();
function shadow(c,p,s,a,air){
  const st=((Math.round(a*24/Math.PI)%48)+48)%48,key=c.vIdx*48+st;let cv0=shadows.get(key);
  if(!cv0){
    if(!truckModels.has(c.vIdx))truckModels.set(c.vIdx,makeTruckModel(VEHICLES[c.vIdx],c.vIdx));
    const mesh=truckModels.get(c.vIdx),v=mesh.v,ix=mesh.indices,L=unit(V().sun),lim=Math.min(1.5,Math.hypot(L[0],L[1])/L[2])/Math.hypot(L[0],L[1]),A=Math.cos(st*Math.PI/24),B=Math.sin(st*Math.PI/24),n=128,k=n/96;
    cv0=document.createElement('canvas');cv0.width=cv0.height=n;const g=cv0.getContext('2d');g.filter='blur(1.6px)';g.fillStyle=V().shadowC||'rgba(18,10,6,1)';g.beginPath();
    for(let j=0;j<mesh.solidCount;j+=3){for(let q=0;q<3;q++){const i=ix[j+q]*7,x=v[i],y=v[i+1],z=v[i+2],X=n/2+(A*x-B*y-z*L[0]*lim)*k,Y=n/2+(B*x+A*y-z*L[1]*lim)*k;q?g.lineTo(X,Y):g.moveTo(X,Y);}g.closePath();}
    g.fill('nonzero');shadows.set(key,cv0);
  }
  if(V().glow){const k='g'+PALETTE.indexOf(c.col);let q=shadows.get(k);if(!q){q=document.createElement('canvas');q.width=q.height=64;const g=q.getContext('2d'),r=g.createRadialGradient(32,32,4,32,32,32),n=parseInt(c.col.body.slice(1),16),t=(n>>16)+','+(n>>8&255)+','+(n&255);r.addColorStop(0,`rgba(${t},.95)`);r.addColorStop(.55,`rgba(${t},.5)`);r.addColorStop(1,`rgba(${t},0)`);g.fillStyle=r;g.fillRect(0,0,64,64);shadows.set(k,q);}
    ctx.save();ctx.globalAlpha=.9;ctx.globalCompositeOperation='lighter';ctx.drawImage(q,p[0]-37*s,p[1]-18*s,74*s,38*s);ctx.restore();}
  ctx.save();ctx.globalAlpha=Math.max(.2,(V().shadowA??.62)-air*.010);
  const w=96*s,hh=w*.52,q=air*.6;ctx.drawImage(cv0,p[0]-w/2+q*.6,p[1]-hh/2+q*.3,w,hh);ctx.restore();
}
/* ── 3. 난간 ── */
function rails(tr,g,folds){
  const t0=performance.now();
  const v=V(),dummy=document.createElement('canvas').getContext('2d');bakeGuardrails(tr,dummy,folds); // 가림 데이터는 원래 계산 그대로
  const Q=v.q||1.5,cv0=document.createElement('canvas'),k=cv0.getContext('2d',{willReadFrequently:true});cv0.width=cv0.height=420;
  const L=unit(v.carSun||v.sun);
  for(const w of tr.walls){
    const b1=proj(w.x1,w.y1,w.h1),b2=proj(w.x2,w.y2,w.h2),hgt=WALL_H*(v.railH||1.15),t1=proj(w.x1,w.y1,w.h1+hgt),t2=proj(w.x2,w.y2,w.h2+hgt);
    const l=Math.floor(Math.min(b1[0],b2[0]))-10,t=Math.floor(Math.min(t1[1],t2[1]))-12,W=Math.ceil(Math.max(b1[0],b2[0]))+12-l,H=Math.ceil(Math.max(b1[1],b2[1]))+10-t,PW=Math.min(420,Math.ceil(W*Q)),PH=Math.min(420,Math.ceil(H*Q));
    k.setTransform(1,0,0,1,0,0);k.clearRect(0,0,PW,PH);k.setTransform(Q,0,0,Q,-l*Q,-t*Q);
    const ny=w.ny*(1),nx=w.nx,df=Math.max(0,Math.abs(ny)*L[1]*Math.sign(1)+nx*Math.sign(ny||1)*L[0]*(ny<0?-1:1)*.0+.35+L[2]*.35);
    v.rail(k,w,b1,b2,t1,t2,df,tr);
    const im=k.getImageData(0,0,PW,PH),D=im.data,d0=viewDepth(w.x1,w.y1),dd=viewDepth(w.x2,w.y2)-d0,dx=b2[0]-b1[0];
    let cut=false;for(let y=0;y<PH;y+=1)for(let x=0;x<PW;x++){const i=(y*PW+x)*4+3;if(!D[i])continue;const X=l+x/Q,Y=t+y/Q;if(X<0||Y<0||X>=BAKE_W||Y>=BAKE_H)continue;
      const f=Math.abs(dx)>3?sat((X-b1[0])/dx):.5;if(tr.groundDepth[(Y>>1)*tr.depthW+(X>>1)]>d0+dd*f+13){D[i]=0;cut=true;}}
    if(cut)k.putImageData(im,0,0);
    g.save();g.setTransform(1,0,0,1,0,0);g.drawImage(cv0,0,0,PW,PH,Math.round(l*Q),Math.round(t*Q),PW,PH);g.restore();
  }
  last.rails=performance.now()-t0;if(v.after)v.after(g,tr);last.decor=performance.now()-t0-last.rails;
}
/* ── 4. 장식: 길을 절대 가리지 않는 자리에만 ── */
function Mesh(){const vv=[],ii=[];const vert=(p,n,m)=>{vv.push(...p,...n,m);return vv.length/7-1;};
  const face=(ps,m,n)=>{if(!n){const a=ps[1].map((x,i)=>x-ps[0][i]),b=ps[2].map((x,i)=>x-ps[0][i]);n=unit([a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]);}const id=ps.map(p=>vert(p,n,m));for(let j=2;j<id.length;j++)ii.push(id[0],id[j-1],id[j]);};
  const box=(x,y,z,l,w,h,m,tm=m)=>{const a=x-l/2,b=x+l/2,c=y-w/2,d=y+w/2,t=z+h;face([[a,d,z],[b,d,z],[b,d,t],[a,d,t]],m,[0,1,0]);face([[a,c,z],[b,c,z],[b,c,t],[a,c,t]],m,[0,-1,0]);face([[a,c,z],[a,d,z],[a,d,t],[a,c,t]],m,[-1,0,0]);face([[b,c,z],[b,d,z],[b,d,t],[b,c,t]],m,[1,0,0]);face([[a,c,t],[b,c,t],[b,d,t],[a,d,t]],tm,[0,0,1]);};
  const lathe=(x,y,pr,m,n=12)=>{for(let j=1;j<pr.length;j++){const [z0,r0]=pr[j-1],[z1,r1]=pr[j],sl=(r0-r1)/((z1-z0)||.01);for(let k=0;k<n;k++){const q=k/n*6.2832,w=(k+1)/n*6.2832,id=[[q,r0,z0],[w,r0,z0],[w,r1,z1],[q,r1,z1]].map(([t,r,z])=>vert([x+Math.cos(t)*r,y+Math.sin(t)*r,z],unit([Math.cos(t),Math.sin(t),sl]),m));ii.push(id[0],id[1],id[2],id[0],id[2],id[3]);}}};
  const ball=(x,y,z,r,m,sq=1)=>{const pr=[];for(let k=0;k<=6;k++){const t=-1.5708+k*.5236;pr.push([z+Math.sin(t)*r*sq,Math.max(.01,Math.cos(t)*r)]);}const n=10;for(let j=1;j<pr.length;j++)for(let k=0;k<n;k++){const id=[[k,j-1],[k+1,j-1],[k+1,j],[k,j]].map(([q,w])=>{const t=q/n*6.2832,p=[x+Math.cos(t)*pr[w][1],y+Math.sin(t)*pr[w][1],pr[w][0]];return vert(p,unit([p[0]-x,p[1]-y,(p[2]-z)/sq]),m);});ii.push(id[0],id[1],id[2],id[0],id[2],id[3]);}};
  return {box,lathe,ball,face,done:()=>({v:new Float32Array(vv),indices:new Uint32Array(ii)})};}
function sprite(build,cols,units,size,opt={}){const m=Mesh();build(m);const im=shoot(m.done(),cols.map(hex),0,units,size,{lift:0,oy:.86,lz:units*.3,...opt}),c=document.createElement('canvas');c.width=c.height=size;c.getContext('2d').putImageData(im,0,0);
  let x0=size,x1=0,y0=size,y1=0;for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(im.data[(y*size+x)*4+3]>40){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  return {c,units,size,box:[(x0/size-.5)*units,(y0/size-.86)*units,(x1/size-.5)*units,(y1/size-.86)*units]};}
function place(g,tr,list,seed,gap=1){ // list: [{s:sprite,n:개수,min:난간에서 거리,big}]
  const R=mulberry(seed),{road,W,H,Q}=roadMask,done=[],put=[];
  const field=tr.sceneryDepth;
  const clear=(x,y,S,k)=>{const p=proj(x,y,tr.sampleH(x,y)),b=S.box.map(q=>q*p[2]*k),dz=viewDepth(x,y)+2;
    for(let Y=Math.max(0,p[1]+b[1]|0);Y<=p[1]+b[3]+1&&Y<BAKE_H;Y+=2)for(let X=Math.max(0,p[0]+b[0]|0);X<=p[0]+b[2]&&X<BAKE_W;X+=2)if(field[Y*BAKE_W+X]>dz)return null;const x0=Math.floor((p[0]+b[0]-2)*Q),x1=Math.ceil((p[0]+b[2]+2)*Q),y0=Math.floor((p[1]+b[1]-2)*Q),y1=Math.ceil((p[1]+b[3]+1)*Q);
    if(x0<0||x1>=W||y1>=H)return null;for(let yy=Math.max(0,y0);yy<=y1;yy+=2)for(let xx=x0;xx<=x1;xx+=2)if(road[yy*W+xx])return null;
    for(const q of done)if(x0<q[2]&&x1>q[0]&&y0<q[3]&&y1>q[1])return null;return [p,[x0,y0,x1,y1]];};
  for(const it of list){let ok=0;for(let t=0;t<(it.tries||900)&&ok<it.n;t++){const x=20+R()*(WORLD_W-40),y=20+R()*(WORLD_H-30),k=(it.k||1)*(1+(R()-.5)*(it.v??.3)),q=clear(x,y,it.s,k);if(!q)continue;if(gap)done.push(q[1]);put.push([x,y,it.s,k,q[0],R()<.5&&!it.noflip]);ok++;}it.got=ok;}
  put.sort((a,b)=>a[1]-b[1]);const L=unit(V().sun);
  for(const [x,y,s,k,p,fl] of put){const w=s.units*p[2]*k,b=s.box;
    g.save();g.globalAlpha=.42;g.fillStyle='#120a06';g.beginPath();g.ellipse(p[0]-L[0]*w*.10,p[1]+1-L[1]*w*.04,(b[2]-b[0])*.52*p[2]*k,(b[2]-b[0])*.20*p[2]*k,0,0,7);g.fill();g.restore();
    g.save();g.translate(p[0],p[1]);if(fl)g.scale(-1,1);g.imageSmoothingQuality='high';g.drawImage(s.c,-w/2,-w*.86,w,w);g.restore();}
  return put.length;
}
return {decals,ground,project,truck,shadow,rails,Mesh,sprite,place,shoot,hex,lin,enc,ss,sat,mix,last,tiles:makeTiles,reset(){shadows.clear();truckSprites.clear();closeTruckSprites.clear();TRACK_CACHE.clear();}};
})();
