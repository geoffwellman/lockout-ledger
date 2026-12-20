import * as T from 'three';
import { fittings } from './fittings.js';

// Flanged branch valves on the existing high-pressure main. A broken
// seal sends individual beads down the wall and rings across the puddle.
export function pipework(world){
  const {scene,finishes:{iron,brass}}=world;
  const flange=fittings(scene,new T.CylinderGeometry(1,1,1,18),brass,false);
  const branch=fittings(scene,new T.CylinderGeometry(1,1,1,14),iron,false);
  const wheel=fittings(scene,new T.TorusGeometry(.21,.023,6,24),brass,false);
  const light=fittings(scene,new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xb9f6ff}),false);
  const housing=fittings(scene,new T.BoxGeometry(),iron,false);
  const leaks=[];
  for(const side of [-1,1])for(const z of [-11.4,-.75,9.3,21.6,34.2,48.1]){
    const x=side*7.21;
    branch(side*7.57,5.6,z,.074,.8,.074,0,0,Math.PI/2);
    branch(x,5.23,z,.083,.87,.083);
    for(const h of [4.83,5.12,5.21,5.57])flange(x,h,z,.133,.04,.133);
    wheel(x-.145*side,5.33,z,1,1,1,0,Math.PI/2);
    branch(x-.07*side,5.33,z,.038,.26,.038,0,0,Math.PI/2);
    for(let i=0;i<3;i++)branch(x-.145*side,5.33,z,.014,.4,.014,i*Math.PI/3);
    for(const d of [-.26,-.18,.18,.26])flange(side*7.9,5.6,z+d,.157,.046,.157,Math.PI/2);
    // Twin fluorescent strips sit inside a hood anchored to the masonry.
    housing(side*7.365,4.43,z+1.43,.15,.39,1.78);
    for(const dz of [-.81,.81]){
      housing(side*7.54,4.43,z+1.43+dz,.66,.46,.092);
    }
    for(const d of [-.11,.11])light(side*7.25,4.43+d,z+1.43,.065,.042,1.67);
    leaks.push([x,z]);
  }
  housing.finish();flange.finish();branch.finish();wheel.finish();
  const tubes=light.finish(),m=new T.Object3D();
  const water=new T.MeshBasicMaterial({color:0xb7eaff,transparent:true,opacity:.43,depthWrite:false});
  const drops=new T.InstancedMesh(new T.SphereGeometry(1,6,4),water,leaks.length);
  const rings=new T.InstancedMesh(new T.RingGeometry(.91,1,28).rotateX(-Math.PI/2),water.clone(),leaks.length);
  rings.material.opacity=.24;
  drops.frustumCulled=rings.frustumCulled=false;
  scene.add(drops,rings);
  const badTube=new T.Color();
  return time=>{
    if(world.reducedMotion)time=1;
    const cycle=time%8.4;
    const flicker=cycle<.28 ? .45+.32*Math.cos(cycle*45) : 1;
    tubes.setColorAt(2,badTube.setRGB(.42*flicker,.86*flicker,1.26*flicker));
    tubes.instanceColor.needsUpdate=true;
    let count=0;
    for(let i=0;i<leaks.length;i++){
      const [x,z]=leaks[i];
      if(Math.abs(z-world.playerPos.z)>19)continue;
      const age=(time+i*.433)%1.84,fall=Math.min(1,age);
      m.position.set(x,4.79*(1-fall*fall),z);
      m.scale.set(.016,.019+fall*.097,.016).multiplyScalar(age<1?1:.001);
      m.updateMatrix();drops.setMatrixAt(count,m.matrix);
      m.position.y=.014;
      m.scale.setScalar(Math.max(.001,age-1)*.47);
      m.updateMatrix();rings.setMatrixAt(count++,m.matrix);
    }
    drops.count=rings.count=count;
    drops.instanceMatrix.needsUpdate=rings.instanceMatrix.needsUpdate=true;
  };
}
