import * as T from 'three';
import {randomStream} from './foundry.js';

const tau=2*Math.PI;
function band(c,x,y,w,h,color){
  c.fillStyle=color;c.fillRect(x,y,w,h);
}
function ring(c,r,w,color){
  c.lineWidth=w;c.strokeStyle=color;
  c.beginPath();c.arc(0,0,r,0,tau);c.stroke();
}
// Use the iron scan as a base for the hall and vault castings.
function finish(world,width,height,draw,seed){
  const canvas=document.createElement('canvas');
  const scale=world.mobile ? .5 : 1;
  canvas.width=width*scale;canvas.height=height*scale;
  const c=canvas.getContext('2d');
  c.scale(scale,scale);
  c.save();draw(c);c.restore();
  const rust=world.assets.textures.wallIron?.image;
  if(rust){
    c.globalCompositeOperation='overlay';c.globalAlpha=.45;
    const span=Math.min(width*2,height);
    for(let y=0;y<height;y+=span)c.drawImage(rust,0,y,width,span);
    c.globalCompositeOperation='source-over';c.globalAlpha=1;
  }
  const rand=randomStream(seed);
  for(let i=0;i<width*height/102;i++){
    band(c,rand()*width,rand()*height,1+rand()*2,1+rand()**12*38,rand()<.72?'#04090968':'#ffebbc53');
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=world.mobile?2:4;
  return new T.MeshStandardMaterial({
    map,bumpMap:map,bumpScale:.014,roughnessMap:world.patina.roughnessMap,
    metalness:.61,roughness:1.32
  });
}

// Rain and rust run down from fixings, leaving a hard dark edge up top.
function runoff(c,x,y,h,w){
  const drip=c.createLinearGradient(x,y,x,y+h);
  drip.addColorStop(0,'#100a08ba');
  drip.addColorStop(.23,'#63290c8c');
  drip.addColorStop(1,'#62391400');
  band(c,x-w/2,y,w,h,drip);
}

function leaf(c){
  const random=randomStream(412);
  band(c,0,0,512,1024,'#2b5051');
  for(let i=0;i<4;i++){
    const x=128*i;
    band(c,x,0,128,1024,['#395556','#334f51','#335354','#31494e'][i]);
    band(c,x,0,3,1024,'#131c1d');
    band(c,x+3,0,2,1024,'#80918a');
    for(const y of [69,156,248,762,844,961]){
      for(const dx of [12,116]){
        const cx=x+dx;
        runoff(c,cx,y,12+random()**2*145,4+random()*9);
        band(c,cx-4,y-4,9,10,'#172022');
        band(c,cx-3,y-4,7,6,'#828078');
      }
    }
  }
  for(let i=0;i<180;i++)runoff(c,random()*512,random()*1024,random()*158,random()*3);
  const damp=c.createLinearGradient(0,766,0,1024);
  damp.addColorStop(0,'#24190a00');damp.addColorStop(1,'#130f0cce');
  band(c,0,766,512,258,damp);
}

function pipe(c){
  const random=randomStream(201);
  band(c,0,0,128,1024,'#899394');
  for(let i=0;i<230;i++)band(c,random()*128,0,random()*1.8,1024,random()<.5?'#e4d8ae12':'#07162112');
  for(const y of [18,683]){
    const heat=c.createLinearGradient(0,y,0,y+148);
    ['#2a2526','#735447','#776548','#434d67','#303f5300'].forEach((v,i)=>heat.addColorStop(i/4,v));
    band(c,0,y,128,148,heat);
    for(let i=0;i<14;i++)runoff(c,random()*128,y,random()*260,random()*9);
  }
  for(const y of [202,540,914]){
    band(c,0,y-5,128,9,'#363333');
    band(c,0,y,128,2,'#b7a993');
    for(let i=0;i<8;i++)runoff(c,random()*128,y+3,random()*122,random()*6);
  }
}

export function architecturalMetal(world){
  const gate=finish(world,512,1024,leaf,404);
  const organ=finish(world,128,1024,pipe,405);
  const wheel=finish(world,512,512,c=>{
    band(c,0,0,512,512,'#1c3035');
    c.translate(256,256);
    for(let i=0;i<60;i++){
      c.rotate(tau/60);
      band(c,-2,218,4,i%5?9:18,i%5?'#6c7672':'#d9bb89');
    }
    for(const r of [64,82,155,213,239])ring(c,r,3,'#ab936d');
    for(let i=0;i<8;i++){
      c.rotate(tau/8);
      c.save();c.translate(0,119);
      ring(c,13,9,'#141a1d');ring(c,10,3,'#788582');
      c.restore();
    }
  },406);
  const casting=finish(world,256,256,c=>{
    band(c,0,0,256,256,'#776e62');
    for(const y of [0,246])band(c,0,y,256,10,'#b1a187');
    for(const y of [14,239])band(c,0,y,256,3,'#39332d');
  },407);
  const bearing=finish(world,256,256,c=>{
    band(c,0,0,256,256,'#625845');
    for(let i=0;i<16;i++)runoff(c,13+i*15,101,100+(i*17)%60,3+i%4);
    c.translate(128,128);
    for(const [r,w,col] of [[95,28,'#9c835d'],[75,12,'#241d19'],[55,31,'#101415'],[35,4,'#c5afa3']])ring(c,r,w,col);
  },408);
  bearing.roughness=.62;
  return {gate,organ,wheel,casting,bearing};
}
