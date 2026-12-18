import * as T from 'three';
import {randomStream} from '../world/fittings.js';

// Three banks of tinted safety glass at the back of the ring. Each seal
// releases a bank. Drive the fracture from simulation time so pause and
// retry also stop and rebuild the glass.
export function sealBarricade(court){
  const rand=randomStream(1803),pieces=[];
  const vertices=[],colours=[];
  const tints=[0x278d9e,0xd59936,0xe14129];
  for(let seal=0;seal<3;seal++){
    const tint=new T.Color(tints[seal]);
    for(const side of [-1,1]){
      const cx=side*(2.44+seal*1.57),z=-4.85+seal*.51;
      const point=(x,y)=>new T.Vector3(cx+x,.18+y,z+side*x*.31);
      const corners=[point(-.7,0),point(.7,0),point(.7,1.17),point(-.7,1.17)];
      const centre=point(rand()*.42-.21,.53+rand()*.22);
      for(let i=0;i<16;i++){
        const edge=Math.floor(i/4),a=corners[edge],b=corners[(edge+1)%4];
        const tri=[centre,a.clone().lerp(b,i%4*.25),a.clone().lerp(b,(i%4+1)*.25)];
        const mid=tri[0].clone().add(tri[1]).add(tri[2]).multiplyScalar(1/3);
        const color=tint.clone().multiplyScalar(.64+rand()*.64);
        for(const p of tri){
          vertices.push(p.x,p.y,p.z);
          colours.push(color.r,color.g,color.b);
        }
        pieces.push({seal,mid,local:tri.map(p=>p.clone().sub(mid).multiplyScalar(.97)),
          velocity:new T.Vector3((rand()-.5)*3.1,1.6+rand()*3,rand()*3.5),spin:rand()*9-4.5});
      }
    }
  }
  const geo=new T.BufferGeometry();
  const pos=new T.Float32BufferAttribute(vertices,3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',pos);
  geo.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  const glass=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,
    transparent:true,opacity:.63,depthWrite:false}));
  glass.frustumCulled=false;
  court.add(glass);
  const broken=[],rot=new T.Euler(),v=new T.Vector3();
  let dirty=false;
  return (run,reduced)=>{
    const count=run.hits-Number(run.stage==='strike'&&run.elapsed<.18);
    if(broken.length>count){broken.length=count;dirty=true;}
    while(broken.length<count){broken.push(run.time);dirty=true;}
    if(!dirty)return;
    dirty=false;
    let i=0;
    for(const {seal,mid,local,velocity,spin} of pieces){
      const t=broken[seal]==null?0:reduced?2:run.time-broken[seal];
      const scale=1-T.MathUtils.smoothstep(t,.65,1.21);
      if(broken[seal]!=null&&scale>0)dirty=true;
      rot.set(t*7,t*spin,t*3);
      for(const p of local){
        v.copy(p).applyEuler(rot).multiplyScalar(scale).add(mid).addScaledVector(velocity,t);
        pos.setXYZ(i++,v.x,Math.max(.023,v.y-6.4*t*t),v.z);
      }
    }
    pos.needsUpdate=true;
  };
}
