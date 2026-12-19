import {daybreak} from './daybreak.js';
import * as T from 'three';
import { brickPier } from './masonry.js';
import { fittings } from './foundry.js';
import { captureSkeletonRig } from './characterRig.js';

const pi=Math.PI;
const {smoothstep,clamp,damp}=T.MathUtils;

function sign(parent,iron,text,width,height,y,z,round=false){
  const canvas=document.createElement('canvas');
  canvas.width=round?512:1024;
  canvas.height=round?512:168;
  const c=canvas.getContext('2d');
  c.fillStyle='#102327'; c.fillRect(0,0,canvas.width,canvas.height);
  c.translate(canvas.width/2,canvas.height/2);
  c.fillStyle=c.strokeStyle='#ffe2a3';
  c.lineWidth=5;
  c.textAlign='center';
  if(round){
    for(const r of [237,220]){c.beginPath();c.arc(0,0,r,0,2*pi);c.stroke();}
    c.font='bold 64px Georgia';c.fillText('EXIT',0,-82);
    c.font='bold 175px Georgia';c.fillText(text,0,61);
    c.fillStyle='#ff9575';c.font='bold 32px monospace';c.fillText(text==='404'?'CASE NOT FOUND':'BY PERMIT ONLY',0,123);
  }else{
    c.strokeRect(-501,-72,1002,144);
    c.font='bold 86px Georgia';c.fillText(text,0,28,909);
  }
  if(iron){
    c.resetTransform();
    c.globalCompositeOperation='overlay';
    c.globalAlpha=.48;
    c.drawImage(iron,12,12,iron.width*.31,iron.height*.31,0,0,canvas.width,canvas.height);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const mesh=new T.Mesh(round ? new T.CircleGeometry(width/2,64) : new T.PlaneGeometry(width,height),
    new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.014,metalness:.31,roughness:.6,
      emissiveMap:map,emissive:0xffffff,emissiveIntensity:.72}));
  mesh.position.set(0,y,z);
  parent.add(mesh);
  return mesh;
}

// Each clerk has an independent skeleton but shares the main model's buffers.
function sentry(world,parent,side,yaw,eyes){
  const height=2.86;
  const model=world.assets.instantiate('ration_overseer',height,{alignBottom:true,rotY:yaw});
  if(!model) return;
  const rig=captureSkeletonRig(model);
  model.traverse(m=>{if(m.isMesh)m.castShadow=false;});
  const lens=new T.Mesh(new T.BoxGeometry(.236,.039,.085),eyes);
  lens.position.set(0,5.303*height/6.1,.209);
  model.add(lens);
  rig?.bones.Head?.bone.attach(lens);
  model.position.set(side*3.83,.46,2.12);
  model.rotation.y=-side*.23;
  parent.add(model);
  let gaze=0;
  return (dt,time,lock)=>{
    if(!rig || world.reducedMotion) return;
    const watch=Math.atan2(-world.playerPos.x-model.position.x,64-world.playerPos.z);
    gaze=damp(gaze,clamp(watch-model.rotation.y,-.61,.61),5,dt);
    const breath=.022*Math.sin(time*1.64+side);
    rig.pose('Waist',.028+breath,gaze*.21);
    rig.pose('NeckTwist01',.08*lock,gaze*.22);
    rig.pose('Head',.07+.12*lock-breath,gaze*.57);
    rig.pose('R_Upperarm',-.18-.2*lock,0,.1);
    rig.pose('L_Upperarm',-.18-.2*lock,0,-.1);
    rig.pose('R_Forearm',-.21-.65*lock+breath,.65*lock,.12*lock);
    rig.pose('L_Forearm',-.21-.62*lock-breath,-.65*lock,-.12*lock);
  };
}

export function buildExitGate(world,yaw){
  const root=new T.Group();
  root.position.z=66;
  root.rotation.y=pi;
  world.scene.add(root);
  const {iron}=world.finishes;
  const {casting,gate:enamel,wheel}=world.castings;
  const brass=world.finishes.brass.clone();
  brass.color.setHex(0xb49970);brass.roughness=1.15;
  const glow=new T.MeshBasicMaterial({color:0xffb85c});
  glow.color.multiplyScalar(.78);
  const eyes=new T.MeshBasicMaterial({color:0xff3115});
  eyes.color.multiplyScalar(3);
  const box=material=>fittings(root,new T.BoxGeometry(),material,false);
  const piers=fittings(root,brickPier(.96,8,1.1),world.brick,false);
  const frame=box(iron),trim=box(brass),lit=box(glow);
  const hub=new T.Group(),leaves=[];
  root.add(hub);
  const passage=daybreak();
  root.add(passage);
  // Extend the floor past the real threshold, keeping the skyline well
  // beyond the coat even on the final frame of the walk.
  const bridge=new T.Mesh(new T.BoxGeometry(7.12,.14,3.4),iron);
  bridge.position.set(0,-.072,-1.75);
  root.add(bridge);
  passage.position.set(0,3.58,-3.07);
  passage.scale.x=1.64;
  for(const side of [-1,1]){
    const jamb=new T.Mesh(new T.BoxGeometry(.32,7.3,3.34),enamel);
    jamb.position.set(3.59*side,3.65,-1.41);
    root.add(jamb);
  }
  const hubPins=fittings(hub,new T.SphereGeometry(1,8,5),brass,false);
  const arch=fittings(root,new T.TorusGeometry(1,.021,8,68,pi),casting,false);
  const ring=fittings(hub,new T.TorusGeometry(1,.048,8,64),casting,false);
  const pins=box(eyes);
  const bolts=[];
  const disk=new T.Mesh(new T.CircleGeometry(4.22,72,0,pi),wheel);
  disk.position.set(0,7.4,.12);
  root.add(disk);
  // Cast ribs carry the arch. Keep the warm light in the door gap.
  for(const r of [1.27,4.12,4.58])arch(0,7.4,.54,r,r,3);
  for(let i=-5;i<=5;i++){
    const a=i*pi/12;
    frame(2.69*Math.sin(a),7.4+2.69*Math.cos(a),.43,.108,2.84,.11,0,0,-a);
  }
  for(const side of [-1,1]){
    const leaf=new T.Group();
    root.add(leaf);
    leaves.push({leaf,side});
    const rails=fittings(leaf,new T.BoxGeometry(),iron,false);
    const panel=fittings(leaf,new T.BoxGeometry(),enamel,false);
    const seam=fittings(leaf,new T.BoxGeometry(),glow,false);
    const rivets=fittings(leaf,new T.SphereGeometry(1,8,5),brass,false);
    panel(side*1.74,3.62,.25,3.46,7.24,.26);
    for(const x of [.12,1.74,3.37])rails(side*x,3.64,.39,.114,7.13,.106);
    seam(side*.042,3.6,.42,.034,7.18,.03);
    for(const y of [.33,1.28,5.72,6.96]){
      rails(side*1.74,y,.5,3.44,.25,.21);
      for(let j=0;j<7;j++)rivets(side*(.22+j*.5),y,.605,.054,.054,.04);
    }
    for(const batch of [rails,panel,seam,rivets])batch.finish();
    // Twin piers, door jambs and narrow, backlit side galleries.
    for(const x of [3.89,6.92]){
      piers(side*x,4,.56,1,1,1);
      for(const edge of [-1,1])frame(side*x+.45*edge,4,1.11,.064,6.97,.06);
      for(const y of [.29,.67,6.99,7.31,7.74]){
        frame(side*x,y,.59,1.14,.13,1.29);
      }
    }
    for(let j=-1;j<=1;j++){
      const h=4.88-.48*Math.abs(j);
      lit(side*5.4+.38*j,1.17+h/2,.28,.106,h,.05);
    }
    for(const y of [1,6.34,6.61])frame(side*5.4,y,.44,2.33,.10,.13);
    pins(side*3.2,3.6,.67,.074,4.14,.044);
    for(const y of [2.35,4.85]){
      frame(side*2.92,y,.72,1.17,.5,.57);
      trim(side*2.92,y,1.02,.99,.11,.06);
      const bolt=new T.Mesh(new T.BoxGeometry(2.52,.18,.28),casting);
      bolt.position.set(side*2.4,y,.70);
      root.add(bolt);
      bolts.push({bolt,side});
    }
    frame(side*3.83,.20,2.1,1.87,.4,1.75);
    trim(side*3.83,.42,2.1,1.91,.08,1.79);
    lit(side*3.83,.26,2.99,1.52,.03,.02);
  }
  frame(0,7.38,.7,7.1,1.19,.4);
  const ironImage=world.assets.textures.wallIron?.image;
  sign(root,ironImage,'MINISTRY OF TOKENS',6.82,1.10,7.38,.92);
  for(const r of [1.04,1.27])ring(0,3.6,.95,r,r,1.52);
  for(let j=0;j<12;j++){
    const a=pi*j/6;
    hubPins(1.16*Math.sin(a),3.6+1.16*Math.cos(a),1.02,.056,.056,.042);
  }
  const lock=new T.Mesh(new T.CylinderGeometry(1.27,1.27,.32,64),iron);
  lock.rotation.x=pi/2;
  lock.position.set(0,3.6,.84);
  hub.add(lock);
  const closed=sign(hub,ironImage,'403',1.99,1.99,3.6,1.02,true);
  const escaped=sign(hub,ironImage,'404',1.99,1.99,3.6,1.02,true);
  escaped.visible=false;
  hubPins.finish();
  for(const batch of [frame,trim,lit,piers,arch,ring,pins])batch.finish();
  const guards=[-1,1].map(s=>sentry(world,root,s,yaw,eyes));
  const direction=new T.Vector3();
  let previous=-1,wasOpen=false;
  return (dt,time)=>{
    const z=world.playerPos.z;
    // Skinned GLBs bypass individual frustum culling. Skip the entire
    // assembly when the player is looking down the aisle at the main desk.
    const escape=world.verdict?.escape??-1;
    const open=smoothstep(escape,.6,1.62);
    for(const {leaf,side} of leaves)leaf.position.x=side*3.53*open;
    world.rearWall.position.z=escape>=0?69.26:66.2;
    hub.visible=escape<1;
    hub.position.y=5.26*smoothstep(escape,.24,1.08);
    escaped.visible=passage.visible=escape>=0;
    closed.visible=escape<0;
    root.visible=escape>=0 || z>48 || world.camera.getWorldDirection(direction).z>-.34;
    if(!root.visible)return;
    const lock=escape>=0 ? 1-smoothstep(escape,.04,.46) : world.reducedMotion ? 1 : smoothstep(z,51,56);
    if(lock!==previous || wasOpen!==(escape>=0)){
      wasOpen=escape>=0;
      for(const {bolt,side} of bolts)bolt.position.x=side*(3.38-1.29*lock);
      eyes.color.setHex(escape>=0?0x50ffce:0xff3115).multiplyScalar(1.6+lock*2.4);
      previous=lock;
    }
    for(const guard of guards)guard?.(dt,time,lock);
  };
}
