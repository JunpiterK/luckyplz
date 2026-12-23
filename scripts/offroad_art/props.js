/* 길가 소품: 모형을 게임 카메라 각도로 찍고, 코스마다 놓을 자리를 고른다(bake_ground.py --props).
   자리 규칙: 소품이 화면에서 차지하는 칸(위로 솟은 높이 포함)과 그 앞 난간 자리까지 전부 길에서 떨어져 있어야 한다. */
function propSheet(){
  const K=VARIANTS.kit(GFX),cells=[],names={};let x=1,y=1,row=0;
  const kinds={
    stack:K.stack('#1f2022','#d8d2c2'),tent:K.tent('#d23c28','#f3ead6'),snowtent:K.tent('#2676aa','#f3f6f8'),
    bush:K.bush('#59682a','#7c8a3c'),tuft:K.tuft('#7d8038','#a09a4c'),rock:K.rock('#96806a','#7d6a58'),rock2:K.rock('#96806a','#7d6a58',11),
    greenbush:K.bush('#3f5f2a','#65853a'),greentuft:K.tuft('#567033','#7f9849'),tree:K.tree('#4b6b2e','#76934a'),
    cactus:K.cactus('#4f7440','#6b9050'),drytuft:K.tuft('#a58f4d','#c4ad69'),sandrock:K.rock('#b08d62','#94744e'),sandrock2:K.rock('#b08d62','#94744e',11),
    pine:K.pine('#2f5e4c','#e4eef5'),snowrock:K.rock('#87939f','#e6eff6'),wintertuft:K.tuft('#8a8f78','#b3b8a2'),
    mesa:K.mesa('#a5522f','#c26b41','#8a4226'),redrock:K.rock('#a4603e','#84492e'),redrock2:K.rock('#a4603e','#84492e',11),
  };
  const sheet=document.createElement('canvas');sheet.width=512;sheet.height=1024;const g=sheet.getContext('2d');
  for(const [name,s] of Object.entries(kinds)){
    const e=s.size/s.units,[x0,y0,x1,y1]=s.box.map(v=>v*e),pad=Math.ceil((x1-x0)*.12)+3; // 발밑(0,0) 기준 화소
    const L=Math.floor(x0)-2,T=Math.floor(y0)-2,W=Math.ceil(x1)+pad-L,H=Math.ceil(Math.max(y1,(x1-x0)*.22))+3-T;
    if(x+W+1>sheet.width){x=1;y+=row+2;row=0;}
    g.save();g.translate(x-L,y-T);
    g.filter='blur(1.2px)';g.globalAlpha=.42;g.fillStyle='#120a06';g.beginPath();g.ellipse((x1-x0)*.10,1.5,(x1-x0)*.52,(x1-x0)*.19,0,0,7);g.fill();g.filter='none';g.globalAlpha=1;
    g.drawImage(s.c,-s.size/2,-s.size*.86);g.restore();
    names[name]=cells.length;cells.push([x,y,W,H,+(W/e).toFixed(2),-L,-T]);
    kinds[name].half=Math.max(-s.box[0],s.box[2]);kinds[name].tall=-s.box[1];
    x+=W+2;row=Math.max(row,H);
  }
  window.propKinds=kinds;window.propNames=names;
  return {url:sheet.toDataURL('image/png').split(',')[1],cells,height:y+row+1};
}
const PLANT={ // [종류, 개수, 크기, 크기 흔들림]
  dirt:[['stack',9,1,.1],['tent',3,1,.1],['bush',30,.75,.6],['tuft',90,.8,.7],['rock',12,.55,.7],['rock2',10,.5,.7]],
  canyon:[['tree',9,.9,.3],['tent',2,1,.1],['stack',6,1,.1],['greenbush',30,.75,.6],['greentuft',90,.8,.7],['rock',16,.6,.8],['rock2',14,.5,.8]],
  desert:[['cactus',18,.8,.4],['tent',2,1,.1],['stack',7,1,.1],['sandrock',18,.65,.8],['sandrock2',16,.5,.8],['drytuft',70,.75,.7]],
  snow:[['pine',34,.85,.5],['snowtent',2,1,.1],['stack',6,1,.1],['snowrock',26,.6,.8],['wintertuft',26,.7,.6]],
  redrock:[['mesa',5,.9,.3],['cactus',12,.75,.4],['tent',2,1,.1],['stack',6,1,.1],['redrock',22,.65,.9],['redrock2',18,.5,.8],['drytuft',50,.7,.7]],
  mud:[['tree',15,.9,.35],['tent',2,1,.1],['stack',9,1,.1],['greenbush',36,.75,.6],['greentuft',110,.8,.7],['rock',12,.5,.7]],
};
function plantCourse(o,tower,flags){
  const {def,hw,distGrid,GW,GH}=o,rnd=mulberry(9001+COURSES.indexOf(def)*131),out=[],done=[];
  const dist=(x,y)=>{const cx=Math.max(0,Math.min(WORLD_W,x)),cy=Math.max(0,Math.min(WORLD_H,y));
    return distGrid[Math.min(GH-1,cy/WORLD_H*GH|0)*GW+Math.min(GW-1,cx/WORLD_W*GW|0)]+Math.hypot(x-cx,y-cy);};
  for(const [name,count,size,vary] of PLANT[def.biome||'dirt']){
    const kind=propKinds[name];let ok=0;
    for(let t=0;t<count*160&&ok<count;t++){
      const x=-470+rnd()*(WORLD_W+640),y=-330+rnd()*(WORLD_H+370),k=size*(1+(rnd()-.5)*vary),half=kind.half*k*1.15,tall=kind.tall*k*3.3;
      let clear=true;
      for(let dy=-tall;clear&&dy<=34;dy+=9)for(const dx of [-half,0,half])if(dist(x+dx,y+dy)<hw+10){clear=false;break;}
      if(!clear||Math.hypot(x-tower.x,y-tower.y)<75||flags.some(f=>Math.hypot(f.x-x,f.y-y)<half+16))continue;
      if(done.some(q=>Math.abs(q[0]-x)<(q[2]+half)*.8&&Math.abs(q[1]-y)<(q[2]+half)*.7))continue;
      done.push([x,y,half]);out.push([propNames[name],Math.round(x),Math.round(y),Math.round(k*100)*(rnd()<.5?-1:1)]);ok++;
    }
  }
  return out.sort((a,b)=>a[2]-b[2]).flat();
}
