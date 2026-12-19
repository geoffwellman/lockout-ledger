import * as T from 'three';
import { randomStream } from './fittings.js';

// Pattern cut from a faded twill, with the ink and the holes in the same UVs.
const clothDyes={
  ash:['#36383b','#cdc2ac','403'],rust:['#97361e','#ffcf84','403'],
  cobalt:['#162e76','#a4ebff','404'],gold:['#9e6328','#fff3c2','VOID'],
  signal:['#0d605a','#90ffdf','200']
};
function fabric(dye='ash'){
  const c=document.createElement('canvas');
  c.width=512;c.height=1024;
  const g=c.getContext('2d'), rand=randomStream(403);
  const [base,ink,mark]=clothDyes[dye];
  g.fillStyle=base; g.fillRect(0,0,512,1024);
  g.fillStyle=ink;g.textAlign='center';
  g.font='900 195px Arial';g.fillText(mark,256,258,323);
  if(dye!=='ash'){
    for(const x of [27,475])g.fillRect(x,0,10,1024);
    for(let i=0;i<3;i++){
      g.beginPath();
      g.moveTo(92,314+i*49);g.lineTo(256,400+i*49);g.lineTo(420,314+i*49);
      g.lineWidth=15;g.strokeStyle=ink;g.stroke();
    }
  }
  g.fillStyle=base;
  for(const x of [148,255,361])g.fillRect(x,101,5,164);
  for(let i=0;i<4600;i++)g.fillRect(80+rand()*350,105+rand()*168,rand()*5,rand()*3);
  const data=g.getImageData(0,0,c.width,c.height);
  for(let i=0;i<data.data.length;i+=4){
    const x=(i/4)%512,y=Math.floor(i/2048);
    const value=(rand()-.5)*22+((x+y*2)%6<3?4:-4)+3*Math.sin(x*.06+y*.014)+y*y*.000016;
    for(let k=0;k<3;k++)data.data[i+k]+=value;
  }
  g.putImageData(data,0,0);
  g.globalCompositeOperation='destination-out';
  for(let x=0;x<512;x+=2){
    const y=956+Math.sin(x*.07)*31+Math.sin(x*.28)*11-rand()*43;
    g.fillRect(x,y,2,1024-y);
    if(rand()<.21)g.fillRect(x,y-rand()*64,1+rand()*3,120);
  }
  for(const [x,y,w] of [[40,740,14],[120,806,36],[190,674,14],[276,530,54],[365,830,27],[427,695,30]]){
    g.beginPath();g.moveTo(x,y);g.lineTo(x+w,1024);g.lineTo(x-w*.67,1024);g.fill();
  }
  const map=new T.CanvasTexture(c);
  map.repeat.x=-1;map.offset.x=1;
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

export function mantle(parent){
  const across=28,down=22;
  const geo=new T.PlaneGeometry(1,1,across,down);
  const {position}=geo.attributes;
  position.setUsage(T.DynamicDrawUsage);
  const mat=new T.MeshStandardMaterial({map:fabric(),side:T.DoubleSide,alphaTest:.38,
    roughness:.98,envMapIntensity:.4});
  const cloth=new T.Mesh(geo,mat);
  cloth.name='Petition cloak';
  let current='ash';
  cloth.userData.dye=name=>{
    if(current===name)return;
    current=name;
    const previous=mat.map;
    mat.map=fabric(name);
    previous.dispose();
  };
  cloth.frustumCulled=false;cloth.castShadow=cloth.receiveShadow=true;
  parent.add(cloth);
  // A chain of damped hinges down the back. Each strip has a fixed
  // length and follows its neighbour, with less stiffness at the hem.
  // Drive only the 22 rows, then lay the fabric folds across them.
  const rows=Array.from({length:down+1},()=>({angle:0,velocity:0,sway:0,spin:0}));
  const pin=new T.Vector3();
  const {smoothstep,clamp}=T.MathUtils;
  const length=1.325/down;
  let last=-1;
  return (wind,time,duck,hips,spine,turn,reduced,strafe,plant,hit)=>{
    const dt=time-last;
    const reset=reduced || last<0 || dt>.19 || dt<0;
    last=time;
    const count=reset?1:Math.max(1,Math.ceil(dt*90));
    const step=reset?0:dt/count;
    // Advance in bounded substeps so the tail settles the same way on a
    // slow turn and at high refresh rates. A camera cut clears its momentum.
    for(let n=0;n<count;n++){
      for(let j=1;j<=down;j++){
        const t=j/down,r=rows[j],prev=rows[j-1];
        const wave=Math.sin(9*time-t*6);
        const impulse=reduced?0:(.26*plant+.46*hit)*t*t;
        const target=.079+impulse+duck*(.18+.69*t)+wind*(.31+.79*t+.18*wave*t);
        const bend=(reduced?0:-.39*strafe*t*t)-turn*(.17+.68*wind)*t+wind*.17*Math.sin(time*6-5*t);
        if(reset){
          r.angle=target;r.sway=bend;r.velocity=r.spin=0;
          continue;
        }
        const stiffness=520-372*t;
        const drag=1.36*Math.sqrt(stiffness);
        r.velocity+=step*(stiffness*(.68*target+.32*prev.angle-r.angle)-drag*r.velocity);
        r.spin+=step*(stiffness*(.64*bend+.36*prev.sway-r.sway)-drag*r.spin);
        r.angle=clamp(r.angle+step*r.velocity,.015,1.48);
        r.sway=clamp(r.sway+step*r.spin,-.8,.8);
      }
    }
    let x0=0,y0=0,z0=0;
    for(let j=0;j<=down;j++){
      const t=j/down,r=rows[j];
      if(j){
        x0+=length*Math.sin(r.sway);
        y0-=length*Math.cos(r.angle)*Math.cos(r.sway);
        z0-=length*Math.sin(r.angle)*Math.cos(r.sway);
      }
      const width=.186+.144*t;
      const anchor=1-smoothstep(t,0,.38);
      for(let i=0;i<=across;i++){
        const x=i*2/across-1;
        pin.set(x*width,.476-.061*x*x,-.112+.074*x*x);
        pin.applyQuaternion(spine.quaternion).add(spine.position).add(hips.position);
        const wave=reduced?0:Math.sin(time*6.1+3*x-7*t);
        const fold=.012*Math.sin(x*11+2*t)+.007*Math.sin(x*20-4*t);
        const flutter=(.012+.061*wind)*t*t*wave;
        const px=T.MathUtils.lerp(x*width,pin.x,anchor)+x0+flutter*.46;
        const py=Math.max(.028,pin.y+y0+flutter);
        // Stay outside the tunic, then fan out over the trailing heel.
        const back=-.183-.08*smoothstep(t,.42,.91)-.28*duck*t;
        const pz=Math.min(pin.z+z0, T.MathUtils.lerp(back,pin.z,1-smoothstep(t,0,.17)));
        position.setXYZ(i+j*(across+1),px,py,pz-fold+flutter*.46);
      }
    }
    position.needsUpdate=true;
    geo.computeVertexNormals();
  };
}
