import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Four tiles, left to right: billing, access, fan inlay, bowl serial.
function tile(geometry,index,aspect=1) {
  const uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++) {
    uv.setXY(i,(index+.5+(uv.getX(i)-.5)*.982)/4,.5+(uv.getY(i)-.5)*aspect*.982);
  }
  return geometry;
}

export function serialPlate(rig,map) {
  if(!map) return;
  // Wrap around the outside wall, under the rolled lip. The badge travels
  // with the bowl even during the close-up and the restoration pour.
  const plate=tile(new T.PlaneGeometry(.146,.065,16,1),3,116/256);
  // Expose etched tally strokes by extending this same draw. Two groups
  // of five fit on the front. The HUD continues counting beyond ten.
  const strokes=[];
  for(const side of [-1,1]){
    for(let i=0;i<5;i++){
      const cross=i===4;
      const stroke=new T.PlaneGeometry(.008,cross ? .09 : .048,1,4);
      const uv=stroke.attributes.uv;
      // Dark enamel swatch above the serial plate.
      for(let j=0;j<uv.count;j++) uv.setXY(j,.875,.87);
      stroke.rotateZ(cross ? -1.15 : .1*(i-1));
      stroke.translate(side*(.124+(cross ? 0 : (i-1.5)*.019)),0,cross ? .001 : 0);
      strokes.push(stroke);
    }
  }
  const badge=mergeGeometries([plate,...strokes]);
  const pos=badge.attributes.position;
  for(let i=0;i<pos.count;i++){
    const a=pos.getX(i)/.186;
    const r=.186+pos.getZ(i);
    pos.setXYZ(i,r*Math.sin(a),pos.getY(i)-.002,r*Math.cos(a));
  }
  badge.computeVertexNormals();
  const enamel=new T.MeshStandardMaterial({map,metalness:.24,roughness:.42});
  rig.add(new T.Mesh(badge,enamel));
  const base=plate.index.count, step=strokes[0].index.count, max=strokes.length;
  const reveal=count=>badge.setDrawRange(0,base+Math.min(count,max)*step);
  reveal(0);
  return reveal;
}

export function mountLadle(world) {
  const ladle=world.assets.models.ration_ladle?.clone();
  if(!ladle) return false;
  ladle.traverse(mesh=>{
    if (!mesh.isMesh) return;
    const finish=world.finishes[mesh.material.name];
    if(finish) mesh.material=finish;
    mesh.castShadow=false;
  });
  world.ladleWrist.add(ladle);
  return true;
}

// Keep the GLB's meshopt dequantisation transform inside each instance.
// Repeated castings share one draw per finish, independent of panel count.
function castings(parent,model,centres,finishes) {
  model.updateMatrixWorld(true);
  const matrix=new T.Matrix4();
  model.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const mat=finishes[mesh.material.name] ?? mesh.material;
    const batch=new T.InstancedMesh(mesh.geometry,mat,centres.length);
    centres.forEach(([x,y,z],i)=>{
      batch.setMatrixAt(i,matrix.makeTranslation(x,y,z).multiply(mesh.matrixWorld));
    });
    parent.add(batch);
  });
}

export function counterMeters({assets,counterGroup,finishes}) {
  const {air_register,pressure_dial}=assets.models;
  const map=assets.textures.meterwork;
  if(!map || !pressure_dial) return;
  const panels=[],vents=[],dials=[];
  for(const s of [-1,1]){
    for(let i=0;i<7;i++){
      const x=s*(i+.5)*.97;
      if(i===1) {
        dials.push([x,.62,.802]);
        panels.push(tile(new T.CircleGeometry(.361,48),s<0 ? 0 : 1).translate(x,.62,.944));
      } else {
        panels.push(tile(new T.PlaneGeometry(.816,.992),2).translate(x,.62,.805));
        if(i%2===0) vents.push([x,.62,.81]);
      }
    }
  }
  if(air_register) castings(counterGroup,air_register,vents,finishes);
  castings(counterGroup,pressure_dial,dials,finishes);
  const paint=new T.MeshStandardMaterial({
    map,emissiveMap:map,emissive:0xfff4da,emissiveIntensity:.46,roughness:.47,metalness:.26
  });
  counterGroup.add(new T.Mesh(mergeGeometries(panels),paint));

  const needles=new T.InstancedMesh(
    new T.ConeGeometry(.037,.31,6).translate(0,.116,0),
    new T.MeshBasicMaterial({color:0x310e09}),2
  );
  counterGroup.add(needles);
  const pose=new T.Matrix4();
  needles.instanceMatrix.setUsage(T.DynamicDrawUsage);
  let lastAccess,lastBilling;
  return (focus,pulse,restored,reduced)=>{
    // Billing stays healthy. Access almost clears the red before each
    // rejection, then rebounds against the stop. Only a real win unlocks it.
    const kick=reduced || pulse>=1 ? 0 : Math.sin(pulse*36)*Math.exp(-pulse*7);
    const billing=-1.31-.22*kick;
    const access=restored ? -1.31 : 1.48-(reduced ? 0 : .56*focus)+1.05*kick;
    if(lastAccess===access && lastBilling===billing) return;
    lastAccess=access;
    lastBilling=billing;
    dials.forEach(([x,y],i)=>{
      needles.setMatrixAt(i,pose.makeRotationZ(i ? access : billing).setPosition(x,y,.979));
    });
    needles.instanceMatrix.needsUpdate=true;
  };
}
