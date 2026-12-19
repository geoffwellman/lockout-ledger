import {sealBarricade} from './sealBarricade.js';
import {loadPetitioner} from '../world/petitioner.js';
import {loadBoxer} from './boxer.js';
import {createTornTerms} from './tornTerms.js';
import {poseFighter} from './fighterPose.js';
import {createFightFx} from './fightFx.js';
import {createTribunal} from './tribunal.js';
import {createRing} from './ring.js';
import {stampRadius} from './duel.js';
import {captureSkeletonRig} from '../world/characterRig.js';
import {bindDeveloper,placeFoot} from '../world/queueActors.js';
import {makeWatchEye} from './watchEye.js';
import {lightBasement} from './lighting.js';
import {billingToken, chapterRing, contract, doorNumber, laneMap} from './engraving.js';
import {brickPier} from '../world/masonry.js';
import {relief} from '../world/surfaces.js';
import {randomStream} from '../world/foundry.js';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const metal = (color, roughness=.34, metalness=.73) => new T.MeshStandardMaterial({color,roughness,metalness});
const lit = color => new T.MeshBasicMaterial({color});
const gold=metal(0xe8a74c), dark=metal(0x212530), copper=metal(0xa04f30);
const cloth=metal(0x29243b,.83,.05), cherry=metal(0x8a1928,.48,.22), green=metal(0x164a46,.44,.27);
const cream=lit(0xffe6ad), cyan=lit(0x65ffee), red=lit(0xff3521);
const pi=Math.PI, smooth=T.MathUtils.smootherstep;

function add(parent, item, x,y,z) {
  item.position.set(x,y,z);
  parent.add(item);
  return item;
}
const group=(p,x=0,y=0,z=0)=>add(p,new T.Group(),x,y,z);
const mesh=(p,g,m,x,y,z)=>add(p,new T.Mesh(g,m),x,y,z);
const box=(p,m,x,y,z,w,h,d)=>mesh(p,new T.BoxGeometry(w,h,d),m,x,y,z);
const ball=(p,m,x,y,z,r)=>mesh(p,new T.SphereGeometry(r,20,14),m,x,y,z);
const cyl=(p,m,x,y,z,r,h,n=28)=>mesh(p,new T.CylinderGeometry(r,r,h,n),m,x,y,z);
const hoop=(p,m,x,y,z,r,w)=>mesh(p,new T.TorusGeometry(r,w,8,48),m,x,y,z);
const tubing=(p,m,points,r)=>mesh(p,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v))),24,r,8),m,0,0,0);

// Batch fixed pieces by finish, leaving moving assemblies on separate pivots.
function batch(root) {
  const buckets=new Map();
  for (const part of root.children) {
    part.updateMatrix();
    const g=part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    g.applyMatrix4(part.matrix);
    if (!buckets.has(part.material)) buckets.set(part.material,[]);
    buckets.get(part.material).push(g);
  }
  root.clear();
  for (const [mat,geos] of buckets) mesh(root,mergeGeometries(geos),mat,0,0,0);
}

function sign(parent,text,x,y,z,width,height,bg='#12151f',fg='#ffe1a2') {
  const canvas=document.createElement('canvas');
  canvas.width=768;
  canvas.height=Math.round(768*height/width);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,768,canvas.height);
  ctx.lineWidth=5;
  ctx.strokeStyle=ctx.fillStyle=fg;
  ctx.strokeRect(6,6,756,canvas.height-12);
  ctx.font='bold '+Math.floor(Math.min(canvas.height*.68,1080/text.length))+'px Georgia, serif';
  ctx.textAlign='center';
  ctx.fillText(text,384,canvas.height*.69,720);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return mesh(parent,new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map}),x,y,z);
}

function posePetitioner(hero,run,beat,reduced,bounce,hurt) {
  const {pose,legs,carry}=hero.rig;
  const {stage,elapsed:t,steps,lane,visualLane}=run;
  const scan=steps<8;
  const freeze=scan && run.signal==='STOP';
  const crossing=stage==='opening' && !reduced;
  const distance=hero.root.position.z-.48;
  const swing=crossing ? Math.sin(distance*3.74) : reduced ? 0 : bounce*(steps%2 ? 1 : -1);
  const glance=reduced ? 0 : T.MathUtils.clamp(lane-visualLane,-1,1);
  const sidestep=Math.sin(Math.min(1,Math.abs(glance))*pi);
  const paid=stage==='paid' && !reduced ? Math.sin(pi*smooth(t,0,.48)) : 0;
  const miss=stage==='miss' && !reduced ? Math.sin(pi*smooth(t,0,.75)) : 0;
  const drop=.032+.055*Math.abs(swing)+.07*sidestep+.12*hurt+.056*miss;
  hero.body.position.y=-drop;
  const pitch=.055+.13*Math.abs(swing)+.15*miss-.17*hurt;
  for(let i=0;i<2;i++){
    const step=i ? swing : -swing;
    const lift=(i ? glance<0 : glance>0) ? .105*sidestep : 0;
    if(crossing){
      // Plant the foot through the front half of each distance-driven step.
      const u=(-distance/1.68+i*.5+.22)%1;
      const gait=smooth(-distance,0,.4)*(1-smooth(-distance,9.55,10.06));
      const air=Math.max(0,(u-.4)/.6);
      const advance=u<.4 ? .5-u/.4 : smooth(air,0,1)-.5;
      placeFoot(pose,legs[i],gait*.58*advance,drop+gait*.147*Math.sin(pi*air));
    }else placeFoot(pose,legs[i],.17*step,drop+lift+.14*Math.max(0,step));
  }
  pose('Waist',pitch,.12*swing,-.14*glance);
  pose('Head',-.08-.11*Number(freeze)-.21*paid+.37*miss+.04*Math.sin(beat*3),
    .27*Math.sin(beat*1.68)+.5*glance,.075*swing);
  const lift=.11+.035*Math.sin(beat*3)+.54*paid+.42*hurt+(freeze ? .17 : 0);
  carry(lift,-pitch-.22*paid);
  hero.coat?.(pitch,.12*swing,beat,.43*bounce,0,reduced);
}

function makeDisguise(scene,world) {
  const root=group(scene);
  const body=group(root);
  // Incognito is the same developer in disguise. Attach the fake nose,
  // moustache and spectacles to the head joint so they follow each glance.
  const model=world.assets.instantiate('orphan_developer',1.83,{alignBottom:true,rotY:-pi/2});
  const rig=model && captureSkeletonRig(model);
  if (rig?.bones.Head) {
    bindDeveloper(model,rig,1.83,0);
    const head=rig.bones.Head;
    const disguise=group(head.bone);
    disguise.quaternion.copy(head.axes).invert();
    disguise.scale.setScalar(1/head.bone.getWorldScale(new T.Vector3()).x);
    box(disguise,gold,0,.127,.25,.058,.014,.018);
    ball(disguise,copper,0,.071,.259,.039);
    const pupils=new T.Group();
    for (const s of [-1,1]){
      const x=.061*s;
      hoop(disguise,gold,x,.128,.26,.052,.009);
      ball(disguise,dark,x,.128,.255,.053).scale.z=.23;
      // Hinged frames with a bright catchlight above each moving pupil.
      box(disguise,gold,x+s*.055,.128,.242,.016,.025,.055);
      hoop(disguise,copper,x,.128,.267,.045,.004);
      ball(disguise,cream,x-.023,.152,.273,.006);
      ball(pupils,cream,x,0,0,.021).scale.set(.67,1.22,.42);
      tubing(disguise,metalBrown,[[0,.046,.26],[x,.03,.26],[x*1.75,.036,.237],
        [x*2,.064,.224],[x*1.78,.078,.228]],.014);
      ball(disguise,metalBrown,x*.59,.044,.264,.027).scale.x=1.53;
    }
    batch(disguise);
    batch(pupils);
    pupils.position.set(0,.126,.273);
    disguise.add(pupils);
    const rim={value:0};
    model.traverse(n=>{
      if(!n.isSkinnedMesh)return;
      n.material=n.material.clone();
      n.material.color.setHex(0xbad8ff).multiplyScalar(1.4);
      n.material.roughness=.7;
      // Keep the outline of the moving coat legible against the gallery.
      n.material.onBeforeCompile=shader=>{
        shader.uniforms.matchRim=rim;
        shader.fragmentShader='uniform float matchRim;\n'+shader.fragmentShader.replace(
          '#include <opaque_fragment>',`outgoingLight += matchRim * vec3(.09,.96,.85) *
            pow(1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.), 3.);
          #include <opaque_fragment>`);
      };
    });
    body.add(model);
    body.scale.x=1.23;
    return {root,body,rig,pupils,rim};
  }
  mesh(body,new T.CylinderGeometry(.36,.47,.73,16),cloth,0,.6,0);
  ball(body,cloth,0,1.16,0,.6);
  ball(body,dark,0,1.16,.17,.5);
  cyl(body,dark,0,1.61, .02,.71,.082);
  cyl(body,dark,0,1.8,0,.48,.41);
  cyl(body,copper,0,1.72,0,.49,.12);
  box(body,gold,0,1.72,.49,.16,.11,.02);
  for(const side of [-1,1]){
    const x=.21*side;
    hoop(body,gold,x,1.23,.67,.183,.029);
    ball(body,cream,x,1.22,.648,.073).scale.set(.75,1.32,.56);
    ball(body,cloth,side*.42,.56,0,.16).scale.y=1.55;
    // Two curled halves of a conspicuously fake moustache.
    tubing(body,metalBrown,[[0,1,.75],[x,.978,.71],[x*1.94,.9,.63],[x*2.5,1,.56],[x*2.23,1.076,.56]],.068);
    ball(body,metalBrown,x*.68,1,.737,.122).scale.x=1.54;
  }
  box(body,gold,0,1.25,.68,.08,.034,.034);
  ball(body,copper,0,1.08,.78,.089);
  for(let i=0;i<3;i++) ball(body,gold,0,.36+i*.144,.426,.031);
  batch(body);
  const watch=group(root,.285,.57,.46);
  cyl(watch,gold,0,0,0,.103,.05).rotation.x=pi/2;
  hoop(watch,copper,0,0,.025,.088,.011);
  box(watch,dark,0,.031,.028,.011,.063,.012);
  tubing(watch,gold,[[0,0,0],[.08,-.07,-.03],[.183,-.087,-.16],[.21,.05,-.27]],.011);
  batch(watch);
  body.add(watch);
  const boots=[-1,1].map(x=>ball(root,dark,.225*x,.14,.068,.18));
  for(const foot of boots) foot.scale.set(1,.8,1.4);
  return {root,body,boots};
}
const metalBrown=metal(0x4a2116,.88,.02);

function makeVault(scene,world) {
  const {gate,organ,wheel:medallion}=world.castings;
  const valves=organ.clone();
  valves.color.setHex(0xe6a780);
  const housing=group(scene,0,0,-7);
  // Pivot the centre casting about its axle so it can roll clear of the hatch.
  const axle=group(housing,0,3,0),root=group(axle,0,-3,0);
  const frame=group(root),wings=[];
  const door=gate.clone();
  const pilaster=world.brick.clone();
  for(const s of [-1,1]){
    const wing=group(housing);
    wings.push(wing);
    box(wing,door,s*4.25,4,-1.05,8.5,10,.58);
    box(wing,gold,s*.068,4,-.734,.128,8,.055);
    box(wing,dark,s*.176,4,-.753,.079,8,.048);
    for(let j=0;j<5;j++){
      mesh(wing,brickPier(.72,8,.35),pilaster,s*(5+j*.79),4,-.62);
    }
    for(let j=0;j<4;j++) {
      const x=s*(3.7+j*.6);
      cyl(wing,valves,x,3.2,-.36,.2,6.4);
      // Stepped return bends carry the pipes into the back of the vault.
      const elbow=6.4+.31*j;
      if(j)cyl(wing,copper,x,(6.4+elbow)/2,-.36,.2,elbow-6.4);
      tubing(wing,copper,[[x,elbow,-.36],[x,elbow+.23,-.43],[x,elbow+.35,-.64],[x,elbow+.35,-1]],.2);
      for(const y of [.3,2.5,5.9])cyl(wing,gold,x,y,-.36,.245,.13);
    }
  }
  cyl(frame,dark,0,3,-.5,3.34,.55,64).rotation.x=pi/2;
  for(const r of [3.3,3.06,2.84,2.65]) hoop(frame,r===3.06?cream:gold,0,3,-.08,r,.078);
  for(let i=0;i<32;i++){
    const a=i*pi/16;
    cyl(frame,copper,3.17*Math.sin(a),3+3.17*Math.cos(a),0,.087,.14,6).rotation.x=pi/2;
  }
  batch(frame);
  const wheel=group(root,0,3,.1);
  cyl(wheel,green,0,0,0,2.6,.22,64).rotation.x=pi/2;
  mesh(wheel,new T.CircleGeometry(1.42,64),medallion.clone(),0,0,.19);
  for(const r of [2.45,2.31,1.65,1.51])hoop(wheel,gold,0,0,.16,r,.058);
  for(let j=0;j<12;j++){
    const a=j*pi/6;
    box(wheel,gold,2*Math.sin(a),2*Math.cos(a),.22,.117,.68,.12).rotation.z=-a;
    ball(wheel,cream,1.47*Math.sin(a),1.47*Math.cos(a),.36,.053);
  }
  batch(wheel);
  // Stationary engraved ring with a rotating escapement inside.
  const engraving=chapterRing(world.assets.textures.wallIron?.image);
  mesh(root,new T.RingGeometry(1.39,2.56,96),new T.MeshStandardMaterial({
    map:engraving,bumpMap:engraving,bumpScale:.024,roughness:.49,metalness:.32
  }),0,3,.413);
  // Each deposited token withdraws one opposing pair of deadbolts.
  const fittings=group(root);
  const plungers=new T.InstancedMesh(new T.CylinderGeometry(.126,.126,1.16,16).rotateZ(pi/2),gold,6);
  plungers.frustumCulled=false;
  housing.add(plungers);
  for(const s of [-1,1]){
    const wing=wings[s>0?1:0];
    box(wing,dark,s*3.94,3,.19,.3,2.24,.27);
    for(const y of [2.21,3,3.79]){
      cyl(wing,copper,s*4.25,y,.29,.2,1.15).rotation.z=pi/2;
      for(const x of [3.64,3.85,4.73])cyl(wing,gold,s*x,y,.29,.235,.096).rotation.z=pi/2;
      cyl(wing,dark,s*3.64,y,.29,.18,.118).rotation.z=pi/2;
    }
    batch(wing);
  }
  const number=group(root,0,3,.47);
  const seal=doorNumber(world.assets.textures.wallIron?.image);
  mesh(number,new T.CircleGeometry(1.21,64),new T.MeshStandardMaterial({
    map:seal,bumpMap:seal,bumpScale:.022,metalness:.36,roughness:.52,
    emissiveMap:seal,emissive:0xffffff,emissiveIntensity:.56
  }),0,0,.054);
  hoop(number,gold,0,0,.04,1.22,.066);
  for(let i=0;i<8;i++)ball(number,copper,1.22*Math.cos(i*pi/4),1.22*Math.sin(i*pi/4),.1,.052);
  batch(number);
  const unlocked=lit(0x7fffe2);
  hoop(number,unlocked,0,0,.056,1.323,.019);
  const eye=makeWatchEye(root,gold,dark);
  const paid=group(root,0,3,.63);
  cyl(paid,green,0,0,-.13,1.35,.18,64).rotation.x=pi/2;
  for(const r of [1.31,1.37])hoop(paid,gold,0,0,-.035,r,.032);
  box(paid,gold,0,.21,-.026,2.55,.892,.088);
  sign(paid,'BILLING',0,.21,.024,2.49,.826,'#16302b');
  for(const side of [-1,1]){
    for(const x of [.59,.83,1.02])box(paid,gold,side*x,.83,0,.132,.034,.051);
    box(paid,gold,side*.41,.83,0,.106,.106,.046).rotation.z=pi/4;
  }
  box(paid,gold,0,.83,0,.23,.23,.046).rotation.z=pi/4;
  box(paid,cream,0,.83,.027,.139,.139,.028).rotation.z=pi/4;
  for(const x of [-.61,0,.61])hoop(paid,gold,x,-.59,.03,.223,.036);
  batch(paid);
  const mint=billingToken();
  const face=new T.CircleGeometry(.19,24);
  const lamps=[-1,0,1].map(x=>{
    const token=lit(0x352415);
    token.map=mint;
    return mesh(paid,face,token,x*.61,-.59,.04);
  });
  const marks=new T.InstancedMesh(new T.SphereGeometry(.105,12,8),lit(0xffffff),8);
  root.add(marks);
  const matrix=new T.Matrix4(), color=new T.Color();
  for(let i=0;i<8;i++){
    const a=pi*(i-3.5)/10;
    const x=Math.sin(a)*2.79,y=3+Math.cos(a)*2.79;
    hoop(fittings,gold,x,y,.25,.132,.024);
    marks.setMatrixAt(i,matrix.makeTranslation(x,y,.25));
  }
  batch(fittings);
  function updateLocks(run,reduced,slide){
    const {stage,elapsed:t,coins,steps}=run;
    const opening=stage==='opening';
    const ready=opening||stage==='door';
    const deposit=stage==='paid'&&!reduced ? smooth(t,.45,.72) : 1;
    const unlock=opening ? (reduced ? 1 : smooth(t,.02,.64)) : 0;
    const split=opening ? (reduced ? 10 : 10*smooth(t,.4,1.94)) : 0;
    wings[0].position.x=-split;
    wings[1].position.x=split;
    axle.position.x=10*slide;
    axle.rotation.z=-axle.position.x/3.34;
    for(let i=0;i<3;i++){
      const released=i===coins-1 ? deposit : Number(i<coins);
      const x=3.33+.68*released+.24*unlock+split;
      for(let j=0;j<2;j++)plungers.setMatrixAt(2*i+j,matrix.makeTranslation(j?x:-x,3.79-i*.79,.29));
      lamps[i].material.color.setHex(i<coins ? 0xffffff : 0x392a20).multiplyScalar(1+5*released*(1-released));
    }
    plungers.instanceMatrix.needsUpdate=true;
    for(let i=0;i<8;i++){
      const on=steps<8 ? i<steps : ready||i<Math.round(8*(coins-1+deposit)/3);
      marks.setColorAt(i,color.setHex(on ? (ready||steps<8 ? 0x81ffd0 : 0xffdb63) : 0x302314));
    }
    marks.instanceColor.needsUpdate=true;
    const stamp=stage==='door'&&!reduced ? smooth(t,0,.36) : 1;
    number.rotation.z=-.31*(1-stamp);
    number.position.z=.47+.66*Math.sin(stamp*pi);
    number.scale.setScalar(.7+.3*stamp);
  }
  return {root:housing,wheel,eye,number,paid,updateLocks,mint};
}

function makeRoom(scene,world) {
  // Clone the materials to keep the hall's projected window shader out of this room.
  const drawer=world.finishes.drawer.clone(), walnut=world.finishes.walnut.clone();
  const engraved=world.finishes.engraved.clone();
  const pillar=world.brick.clone();
  const pier=brickPier(1.05,8,1.05);
  const stone=world.assets.textures.cobbleFloor;
  const tile=(color)=>{
    const m=metal(color,.76,.16);
    if(stone){
      const map=stone.clone(),normal=world.pavingRelief.normalMap.clone(),mask=world.pavingRelief.aoMap.clone();
      for(const t of [map,normal,mask])t.repeat.set(.5,.5);
      m.map=map;m.roughnessMap=m.aoMap=mask;m.normalMap=normal;
    }
    return m;
  };
  const slate=tile(0x5d787f),limestone=slate.clone();
  limestone.color.setHex(0xbca57f);
  const room=group(scene), shell=group(scene);
  const haloes=group(scene);
  const amber=new T.MeshBasicMaterial({map:world.coronaTexture,transparent:true,
    depthWrite:false,blending:T.AdditiveBlending,opacity:.55});
  box(room,dark,0,-.24,-5,18,.4,30);
  for (let j=0;j<13;j++) for(let i=-4;i<=4;i++){
    box(room,(i+j)%2?slate:limestone,2*i,-.04,5-2*j,1.98,.08,1.98);
  }
  for(const x of [-3,-1,1,3]) box(room,gold,x,.015,-3,.045,.025,15);
  for (const side of [-1,1]){
    box(shell,green,side*8,5,-4,.22,11,30);
    for(let i=0;i<6;i++) {
      const z=3-i*3.7,x=side*5.4;
      mesh(room,pier,pillar,x,4,z).rotation.y=(i%4)*pi/2;
      for(const y of [.43,1,6.98,7.55]){
        box(room,dark,x,y,z,1.26,.24,1.26);
        box(room,copper,x,y+.10,z,1.29,.04,1.29);
      }
      ball(room,cream,x-.17*side,3.85,z+.68,.24);
      mesh(haloes,new T.PlaneGeometry(1.95,1.95),amber,x-.17*side,3.85,z+.97);
      for(let k=0;k<7;k++){
        const h=.2+((k*13+i*7)%11)*.115;
        const cx=side*(3.63+(k%3)*.46),cz=z-Math.floor(k/3)*.57;
        cyl(room,engraved,cx,h/2,cz,.24,h,16);
        for(const edge of [.048,h-.034])cyl(room,gold,cx,edge,cz,.248,.044,16);
        cyl(room,copper,cx,h*.68,cz,.245,.04,14);
      }
    }
  }
  // Suspended copper mains, segmented cornices and brass station lighting.
  for(const side of [-1,1]){
    for(let k=0;k<3;k++)cyl(room,k===0?copper:gold,side*(4.98+k*.41),7.15+k*.2,-3,.14,25,12).rotation.x=pi/2;
    for(let i=0;i<5;i++){
      const x=side*5.4,z=3-i*3.7;
      box(room,dark,x,7.93,z,1.9,.46,1.94);
      box(room,gold,x,7.74,z,2,.097,2);
      box(room,dark,x,.21,z,1.82,.41,1.82);
      for(const height of [.06,.38,7.89])box(room,gold,x,height,z,1.85,.05,1.85);
      for(let j=0;j<3;j++)hoop(room,copper,x-side*.17,3.68+j*.17,z+.68,.258,.021).rotation.x=pi/2;
      for(const v of [-1,1])cyl(room,gold,x-side*.17,3.85+.245*v,z+.68,.195,.08);
      const a=side*4.75;
      tubing(room,copper,[[a,7.1,z],[a*.86,7.96,z],[a*.57,8.13,z],[a*.26,8.16,z],[0,8.16,z]],.089);
    }
    for(let i=0;i<15;i++){
      box(room,gold,side*3.11,.048,3.8-i*.72,.091,.042,.4);
    }
  }
  box(shell,dark,0,8.45,-3,19,.28,26);
  box(room,dark,0,5,-15,18,11,.4);
  for(let i=-5;i<=5;i++){
    box(room,walnut,i*1.38,3.58,-14.62,1.35,7.1,.38);
    for(let j=0;j<8;j++){
      box(room,dark,i*1.38,.54+j*.85,-14.36,1.22,.78,.11);
      mesh(room,new T.PlaneGeometry(1.216,.777),drawer,i*1.38,.54+j*.85,-14.30);
      box(room,gold,i*1.38,.61+j*.85,-14.26,.38,.101,.12);
    }
  }
  batch(room);
  batch(haloes);
  const desk=group(scene,0,0,-6);
  box(desk,walnut,0,.65,0,5.4,1.3,1.6);
  box(desk,engraved,0,1.33,0,5.65,.09,1.71);
  const panel=group(desk);
  for(const x of [-2.55,-2.34,-2.14,2.14,2.34,2.55])cyl(panel,gold,x,.68,.82,.052,1.25,8);
  for(const y of [.08,1.22])box(panel,copper,0,y,.83,5.42,.095,.08);
  for(let i=0;i<5;i++){
    const w=.09+i*.009;
    box(panel,i%2?green:cherry,.78+i*.128,1.63,.11,w,.49+i*.021,.53);
    box(panel,gold,.78+i*.128,1.71,.38,w,.054,.018);
  }
  for(let i=0;i<8;i++){
    const angle=i*pi*.25;
    box(panel,gold,.66*Math.cos(angle),1.59,.15+.38*Math.sin(angle),.045,.34,.045);
  }
  batch(panel);
  sign(desk,'HUMAN SUPPORT',0,.82,.83,3.9,.72);
  for(let i=0;i<10;i++) box(desk,cream,-1.57,1.4+i*.066,0,1,.05,.65).rotation.y=.24*Math.sin(i);
  cyl(desk,gold,0,1.47,.2,.43,.12);
  const bell=ball(desk,gold,0,1.57,.2,.346);
  bell.scale.y=.76;
  ball(desk,dark,0,1.89,.2,.07);
  cyl(desk,gold,1.91,1.98,0,.044,1.23);
  mesh(desk,new T.CylinderGeometry(.26,.59,.52,16),green,1.91,2.59,0);
  ball(desk,cream,1.91,2.28,0,.158);
  const wall=group(scene,0,0,-13.92);
  box(wall,dark,0,4.98,0,7.5,2.1,.25);
  for(const s of [-1,1]){
    box(wall,gold,0,4.98+s*1.06,.11,7.68,.12,.15);
    box(wall,gold,s*3.76,4.98,.11,.11,2.18,.14);
  }
  batch(wall);
  sign(scene,'OUT TO LUNCH',0,5.14,-13.7,7.23,1.35,'#1c2928');
  sign(scene,'SINCE 1998',0,4.28,-13.7,3,.54,'#342020');
  add(desk,new T.PointLight(0xffc260,9,5),1.85,2.19,.21);
  return {desk,bell,shell};
}

function roller(parent, width, radius, mat) {
  const bar=group(parent);
  cyl(bar,mat,0,0,0,radius,width).rotation.z=pi/2;
  for(const s of [-1,1]) {
    cyl(bar,gold,s*width/2,0,0,radius*1.21,.14).rotation.z=pi/2;
    ball(bar,copper,s*(width/2+.07),0,0,radius*.8).scale.x=.52;
    cyl(bar,cherry,s*(width/2-.21),0,0,radius*1.03,.12).rotation.z=pi/2;
    for(const inset of [.10,.29])cyl(bar,gold,s*(width/2-inset),0,0,radius*1.07,.04).rotation.z=pi/2;
    if(radius>.4)hoop(bar,red,s*(width/2+.075),0,0,radius,.03).rotation.y=pi/2;
  }
  batch(bar);
  return bar;
}

// Repeat the notice around the circumference so it stays legible as it rolls.
function denialRoll() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const c=canvas.getContext('2d');
  c.fillStyle='#ce170c';
  c.fillRect(0,0,512,512);
  c.font='900 111px Georgia, serif';
  c.textAlign='center';
  c.textBaseline='middle';
  c.translate(64,256);
  c.rotate(pi/2);
  for(let i=0;i<4;i++) {
    c.fillStyle='#690611';
    c.fillRect(-256,-63,512,6);
    c.fillText('403',0,6);
    c.fillStyle='#fff2b3';
    c.fillText('403',0,0);
    c.translate(0,-128);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshStandardMaterial({map,roughness:.57,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.65});
}

function stamp(parent,walnut,pad) {
  const handle=group(parent);
  cyl(handle,pad,0,-.38,0,.42,.12);
  cyl(handle,gold,0,-.27,0,.45,.11);
  cyl(handle,walnut,0,-.16,0,.36,.12);
  cyl(handle,gold,0,-.06,0,.25,.085);
  cyl(handle,walnut,0,.14,0,.16,.37);
  ball(handle,walnut,0,.36,0,.265).scale.y=.73;
  cyl(handle,gold,0,.22,0,.207,.062);
  batch(handle);
  return handle;
}

function voidImprint(parent) {
  const canvas=document.createElement('canvas');
  canvas.width=768;
  canvas.height=272;
  const c=canvas.getContext('2d'),rand=randomStream(403);
  c.fillStyle='#ffdda0';
  c.fillRect(0,0,768,272);
  c.strokeStyle=c.fillStyle='#90111e';
  c.lineWidth=18;
  c.strokeRect(13,13,742,246);
  c.lineWidth=5;
  c.strokeRect(32,32,704,208);
  c.font='900 230px Georgia,serif';
  c.textAlign='center';
  c.fillText('VOID',384,216,660);
  // Paper fibres interrupt the ink along the worn edges of the stamp.
  c.globalCompositeOperation='destination-out';
  for(let i=0;i<2600;i++)c.fillRect(rand()*768,rand()*272,rand()*9,rand()*4);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const mark=mesh(parent,new T.PlaneGeometry(3.5,1.24),new T.MeshBasicMaterial({map,alphaTest:.35}),0,.06,1.25);
  mark.rotation.z=.22;
  return mark;
}

function makeTerms(scene,world) {
  const root=group(scene,0,3.26,-4.55);
  const tex=contract();
  const paper=new T.PlaneGeometry(3.85,4.56,20,30);
  mesh(root,paper,new T.MeshStandardMaterial({
    map:tex,color:0xb69e95,emissiveMap:tex,emissive:0xffffff,emissiveIntensity:.53,
    bumpMap:tex,bumpScale:.014,roughness:.92,side:T.DoubleSide
  }),0,0,0);
  const walnut=world.finishes.walnut.clone();
  const edges=[-1,1].map(s=>{
    const rod=roller(root,4.3,.245,walnut);
    rod.position.y=2.26*s;
    return rod;
  });
  const face=group(root,0,.36,.26);
  const eyes=[], brows=[], arms=[];
  const ink=lit(0x1b0c18), iris=lit(0xffb429);
  for(const s of [-1,1]){
    const x=s*.77;
    const eye=group(root,x,.36,.26);
    eyes.push(eye);
    const optic=world.assets.instantiate('terms_optic',1.39,{rotY:-pi/2});
    if(optic) {
      optic.scale.z=.8;
      optic.position.set(0,0,.095);
      optic.traverse(part=>{
        if(!part.isMesh)return;
        part.material=part.material.clone();
        part.material.color.setHex(0xffc683);
        part.material.envMapIntensity=1.6;
      });
      eye.add(optic);
    } else {
      ball(eye,metalBrown,0,0,.12,.52).scale.set(1,.85,.53);
      hoop(eye,gold,0,0,.32,.425,.066);
    }
    const lens=group(eye,0,0,.51);
    ball(lens,ink,0,0,0,.319).scale.z=.23;
    hoop(lens,gold,0,0,0,.33,.031);
    ball(lens,iris,0,0,.058,.244).scale.z=.31;
    ball(lens,ink,0,0,.129,.132).scale.set(.78,1.17,.29);
    ball(lens,cream,-.085,.089,.164,.062);
    batch(lens);
    // Hinged brass-edged visors lift during the objection window.
    const brow=new T.Group();
    tubing(brow,metalBrown,[[-.59*s,-.012,0],[0,.044,0],[.51*s,.004,-.062],[.67*s,.095,-.1]],.125);
    tubing(brow,gold,[[-.59*s,-.048,.108],[0,.004,.118],[.51*s,-.04,.05],[.67*s,.06,.01]],.025);
    for(const u of [-.52,.49]) ball(brow,gold,s*u,.039,.113,.047);
    batch(brow);
    brow.position.set(x,.43,.684);
    brows.push(brow);
    const shoulder=group(root,1.78*s,.35,-.025);
    tubing(shoulder,copper,[[0,0,0],[.44*s,.29,.04],[.85*s,.51,.13],[1.2*s,.46,.27]],.164);
    ball(shoulder,gold,0,0,.09,.24);
    ball(shoulder,gold,1.2*s,.46,.27,.262);
    for(const [x,y,z] of [[0,0,.31],[1.2*s,.46,.51]]){
      cyl(shoulder,metalBrown,x,y,z,.151,.085,8).rotation.x=pi/2;
      cyl(shoulder,gold,x,y,z+.044,.095,.048,6).rotation.x=pi/2;
    }
    batch(shoulder);
    const elbow=group(shoulder,1.2*s,.46,.27);
    tubing(elbow,copper,[[0,0,0],[.23*s,-.39,.16],[.14*s,-.81,.34],[0,-1.03,.45]],.189);
    for(let i=0;i<4;i++){
      const cuff=cyl(elbow,gold,.223*s,-.33-.099*i,.141+.041*i,.21,.04);
      cuff.rotation.set(-.39,0,(1.25-i)*s*.118);
    }
    batch(elbow);
    const hand=stamp(elbow,walnut,red);
    hand.position.set(0,-1.47,.45);
    hand.scale.setScalar(1.25);
    const charge=hoop(hand,cream,0,-.4,0,.44,.028);
    charge.rotation.x=pi/2;
    arms.push({shoulder,elbow,hand,charge,s});
  }
  box(face,dark,0,0,.13,.64,.092,.09);
  batch(face);
  face.add(...brows);
  const mouth=group(face,0,-.777,.13);
  const snarl=group(mouth),gasp=group(mouth);
  tubing(snarl,ink,[[-.74,-.095,0],[-.39,.007,0],[0,.068,0],[.39,.007,0],[.74,-.095,0]],.171);
  for(const s of [-1,1])ball(snarl,ink,.74*s,-.095,0,.17);
  for(let i=-4;i<=4;i++){
    box(snarl,cream,.168*i,.074-.009*i*i,.16,.152,.21-.003*i*i,.042).rotation.z=-i*.103;
  }
  batch(snarl);
  ball(gasp,ink,0,0,0,.296).scale.set(.86,1,.42);
  ball(gasp,cherry,0,-.145,.107,.156).scale.set(1,.51,.22);
  for(const s of [-1,1])box(gasp,cream,.067*s,.155,.114,.119,.097,.044).rotation.z=-s*.12;
  batch(gasp);
  const seals=[];
  for(let i=0;i<3;i++){
    const seal=group(root,(i-1)*1,-1.34,.26);
    cyl(seal,cherry,0,0,0,.382,.118,16).rotation.x=pi/2;
    hoop(seal,gold,0,0,.07,.314,.031);
    for(let j=0;j<16;j++){
      const a=j*pi/8;
      cyl(seal,cherry,.361*Math.sin(a),.361*Math.cos(a),.005,.066,.076,8).rotation.x=pi/2;
    }
    for(let j=0;j<=i;j++)box(seal,cream,(j-i/2)*.113,0,.085,.055,.27,.02);
    for(const s of [-1,1])box(seal,cherry,s*.135,-.364,-.012,.177,.4,.039).rotation.z=.29*s;
    batch(seal);
    const cancelled=group(root,seal.position.x,-1.34,.26);
    cyl(cancelled,ink,0,0,0,.409,.06,24).rotation.x=pi/2;
    hoop(cancelled,cyan,0,0,.04,.363,.03);
    for(const s of [-1,1])box(cancelled,cyan,0,0,.05,.085,.53,.03).rotation.z=s*pi/4;
    batch(cancelled);
    seals.push({seal,cancelled});
  }
  const counter=stamp(root,walnut,cyan);
  // A tapered stroke between the animated wrist and the struck wax seal.
  // The counterstamp and its trail sample the same arc in contract space.
  const ribbon=new T.PlaneGeometry(1,1,1,24);
  const stroke=mesh(root,ribbon,new T.MeshBasicMaterial({
    color:0x43ffe2,side:T.DoubleSide,transparent:true,depthWrite:false
  }),0,0,0);
  stroke.frustumCulled=false;
  const origin=new T.Vector3(),point=new T.Vector3();
  const nib=ball(root,cream,0,0,0,.046);
  const drops=Array.from({length:7},()=>ball(root,cyan,0,0,0,.047));
  function throwInk(hero,hand,t,hit,reduced) {
    const active=t>=0 && !reduced && t<.58;
    stroke.visible=counter.visible=nib.visible=active;
    for(const drop of drops)drop.visible=active;
    if(!active)return;
    const wrist=hero.rig?.bones[hand+'Hand']?.bone;
    if(wrist)wrist.getWorldPosition(origin);
    else hero.root.localToWorld(origin.set(.31,1.28,.18));
    root.worldToLocal(origin);
    const endX=hit-2;
    const fly=smooth(t,.015,.18),bounce=smooth(t,.18,.58);
    const tail=smooth(t,.29,.58);
    function arc(p,v) {
      return v.set(T.MathUtils.lerp(origin.x,endX,p),T.MathUtils.lerp(origin.y,-1.34,p)+.79*Math.sin(pi*p),
        T.MathUtils.lerp(origin.z,.42,p));
    }
    const pos=ribbon.attributes.position;
    for(let i=0;i<=24;i++){
      const u=i/24;
      const p=T.MathUtils.lerp(tail,fly,u);
      arc(p,point);
      const width=(.028+.062*Math.sin(u*pi)*(.9+.1*Math.sin(23*u)))*(1-tail);
      const angle=Math.atan2(-1.34-origin.y+2.48*Math.cos(pi*p),endX-origin.x);
      const dx=width*Math.sin(angle),dy=width*Math.cos(angle);
      pos.setXYZ(i*2,point.x-dx,point.y+dy,point.z);
      pos.setXYZ(i*2+1,point.x+dx,point.y-dy,point.z);
    }
    pos.needsUpdate=true;
    stroke.material.opacity=1-tail;
    arc(tail,nib.position);
    nib.scale.setScalar(1-tail);
    drops.forEach((drop,i)=>{
      arc(T.MathUtils.lerp(tail,fly,(i+1)/8),drop.position);
      drop.position.x+=(i%2?-1:1)*(.13+.065*Math.cos(t*22+i*4));
      drop.position.y+=.12*Math.sin(t*16+i);
      drop.scale.setScalar((1-tail)*(.64+.42*Math.sin(i*1.5)));
    });
    arc(fly,counter.position);
    counter.position.x+=bounce*.47;
    counter.position.y+=bounce;
    counter.position.z+=.44*fly+bounce*1.1;
    counter.rotation.set(pi/2-.72*(1-fly)+bounce*3,.12,bounce*2);
    counter.scale.setScalar(1.33*(1-bounce)*smooth(t,.025,.14));
  }
  const ring=hoop(root,new T.MeshBasicMaterial({color:0x69ffef,transparent:true,depthWrite:false}),0,0,.45,.48,.033);
  const verdict=voidImprint(root);
  return {root,face,eyes,brows,arms,edges,seals,paper,iris,mouth,snarl,gasp,throwInk,ring,verdict};
}

export function createChamber(world) {
  const {vaultEnamel,wallIron}=world.assets.textures;
  Object.assign(gold,world.patina);
  Object.assign(copper,world.patina);
  if(vaultEnamel){
    Object.assign(green,{map:vaultEnamel,...relief(vaultEnamel,true,world.mobile),roughness:.58});
    green.color.setHex(0xd1eee3);
  }
  if(wallIron){
    const plate=wallIron.clone();
    plate.repeat.set(1,1);
    dark.map=plate;
    dark.bumpMap=plate;
    dark.bumpScale=.038;
    dark.color.setHex(0x68798c);
    dark.roughness=.55;
  }
  const scene=new T.Scene();
  scene.environment=world.scene.environment;
  scene.environmentIntensity=.64;
  scene.background=new T.Color(0x080d18);
  scene.fog=new T.FogExp2(0x111629,.028);
  const camera=new T.PerspectiveCamera(52,1,.075,68);
  const light=lightBasement(scene,world);
  const basement=group(scene);
  const room=makeRoom(basement,world), vault=makeVault(basement,world), disguise=makeDisguise(scene,world);
  const chevrons=laneMap();
  const boss=makeTerms(scene,world);
  const notice=denialRoll();
  const laneParts=[-1,0,1].map(lane=>{
    const trail=mesh(scene,new T.PlaneGeometry(1.84,7.8),new T.MeshBasicMaterial({
      map:chevrons,transparent:true,opacity:.38,depthWrite:false,blending:T.AdditiveBlending
    }),lane*2,.04,-2.92);
    trail.rotation.x=-pi/2;
    const chevron=group(scene,lane*2,.06,-1.55);
    for (const s of [-1,1]) box(chevron,cream,s*.26,0,0,.73,.045,.14).rotation.y=.62*s;
    batch(chevron);
    return {lane,trail,chevron};
  });
  const coin=group(scene);
  cyl(coin,gold,0,0,0,.586,.16,36).rotation.x=pi/2;
  hoop(coin,cream,0,0,.094,.5,.034);
  for(let i=0;i<48;i++){
    const a=i*pi/24;
    box(coin,gold,.58*Math.cos(a),.58*Math.sin(a),0,.039,.024,.15).rotation.z=a;
  }
  const {mint}=vault;
  mesh(coin,new T.CircleGeometry(.495,48),new T.MeshStandardMaterial({
    map:mint,bumpMap:mint,bumpScale:.016,metalness:.43,roughness:.4,
    emissiveMap:mint,emissive:0xffcf76,emissiveIntensity:.84
  }),0,0,.095);
  batch(coin);
  const gradient=world.makeRadialGlowTexture('#ffffff');
  const reflection=new T.MeshBasicMaterial({map:gradient,color:0xffaf2a,transparent:true,
    depthWrite:false,blending:T.AdditiveBlending,opacity:.61});
  const aura=mesh(coin,new T.PlaneGeometry(3.25,3.25),reflection,0,0,-.11);
  const glint=mesh(scene,new T.PlaneGeometry(2.46,3.2),reflection.clone(),0,.064,0);
  glint.rotation.x=-pi/2;
  const target=group(scene,0,.078,.48);
  const aim=lit(0xffd478);
  for(let j=0;j<4;j++){
    const segment=mesh(target,new T.RingGeometry(.76,.818,16,1,.11,pi/2-.22),aim,0,0,0);
    segment.rotation.z=j*pi/2;
  }
  batch(target);
  target.rotation.x=-pi/2;
  const sparks=new T.InstancedMesh(new T.OctahedronGeometry(.054),lit(0xfff6b1),world.mobile?16:36);
  sparks.frustumCulled=false;
  scene.add(sparks);
  const shadow=mesh(scene,new T.PlaneGeometry(2.17,1.58),new T.MeshBasicMaterial({map:gradient,color:0x040308,transparent:true,opacity:.95,depthWrite:false}),0,.05,0);
  shadow.rotation.x=-pi/2;
  const rain=new T.InstancedMesh(new T.CylinderGeometry(.108,.108,.038,12),gold,world.mobile?42:94);
  rain.frustumCulled=false;
  scene.add(rain);
  const dummy=new T.Object3D();

  scene.traverse(o=>{
    if(!o.material?.isMeshStandardMaterial)return;
    o.receiveShadow=true;
    o.castShadow=!o.isInstancedMesh;
  });
  // Enclosure surfaces should receive light without sealing the transoms.
  room.shell.traverse(o=>o.castShadow=false);
  vault.eye.cornea.castShadow=false;
  const fragments=new T.InstancedMesh(new T.PlaneGeometry(.14,.25),
    new T.MeshStandardMaterial({color:0xf6d999,side:T.DoubleSide}),world.mobile?20:44);
  fragments.frustumCulled=false;
  scene.add(fragments);
  const court=group(scene);
  const tear=createTornTerms(court);
  const shatter=sealBarricade(court);
  let boxer,petitioner;
  const catchPoint=new T.Vector3();
  loadPetitioner(world.assets).then(actor=>{
    actor.body.traverse(n=>{
      if(!n.isSkinnedMesh)return;
      // The iris is backlit. Give the hat, lapels and boots a cooler edge.
      n.material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          outgoingLight += diffuseColor.rgb * .46 + vec3(.065,.36,.41) *
            pow(1.-clamp(dot(normal, normalize(vViewPosition)),0.,1.),3.);
          #include <opaque_fragment>`);
      };
    });
    petitioner=actor;
    basement.add(actor.root);
  }).catch(error=>console.warn('Using the checkpoint disguise',error));
  loadBoxer(world.assets).then(actor=>{
    boxer=actor;
    court.add(boxer.root);
  }).catch(error=>console.warn('Using the checkpoint fighter',error));
  const audience=createTribunal(court,world);
  const platform=group(court);
  platform.scale.set(1.15,1,1.08);
  const ringLights=createRing(platform,world);
  const fightFx=createFightFx(court,world);
  const projectile=roller(court,1.42,.445,notice);
  const drop=stamp(court,world.finishes.walnut,red);
  drop.scale.setScalar(stampRadius/.45);
  const mark=group(court);
  mark.rotation.x=-pi/2;
  const hot=new T.MeshBasicMaterial({color:0xff2516,transparent:true,opacity:.43,depthWrite:false});
  mesh(mark,new T.CircleGeometry(stampRadius,48),hot,0,0,0);
  mesh(mark,new T.RingGeometry(stampRadius-.08,stampRadius,48),red,0,0,.015);
  const fuse=mesh(mark,new T.RingGeometry(stampRadius-.05,stampRadius,48),cream,0,0,.021);
  const shade=shadow.clone();
  shade.scale.set(2.3,1.6,1);
  court.add(shade);
  const seeded=randomStream(524);
  const debris=Array.from({length:fragments.count},()=>[seeded()*6.28,seeded()*4+1,seeded()*3+2]);
  let push=0,previousTime=0,framing=1, facing=0;
  let trackX,trackZoom;
  function pose(run, aspect, reduced=false) {
    const {stage,elapsed:t,time,steps,lane,hits}=run;
    const {fight}=run;
    const arena=run.inRing || (stage==='summon' && t>.38);
    const hero=(arena ? boxer : petitioner) ?? disguise;
    disguise.root.visible=hero===disguise;
    court.visible=arena;
    basement.visible=!arena;
    const scan=steps<8;
    const opening=stage==='opening';
    const after=arena||stage==='desk'||stage==='summon'||stage==='won';
    const door=stage==='door'||opening;
    const walk=opening && !reduced ? smooth(t,.61,4.49) : 0;
    const reveal=stage==='summon' && !reduced ? smooth(t,.38,1.36) : arena ? 1 : 0;
    const returning=stage==='rebuttal';
    const rebound=returning && t>.39 && !reduced ? Math.exp(-7*(t-.39)) : 0;
    const strike=stage==='strike';
    const defeat=strike && hits===3 && !reduced ? smooth(t,.83,1.53) : 0;
    const impact=t-(strike && !reduced ? .18 : 0);
    const recoil=strike && impact>=0 && !reduced ? Math.exp(-impact*6) : 0;
    const recoilStep=stage==='caught' && !reduced ? Math.sin(Math.min(1,t/.5)*Math.PI) : 0;
    const beat=reduced ? 0 : time;
    const dt=T.MathUtils.clamp(time-previousTime,0,.05);
    const targetZ=reduced ? (scan ? 1.55-steps*.56 : .48) : run.visualZ;
    const victory=boxer && strike && hits===3 ? t : -1;
    if(hero.rim)hero.rim.value=arena ? 1.22 : 0;
    if(arena) {
      shatter(run,reduced);
      poseFighter(hero,run,reduced);
      tear(victory,hero.rightGrip,hero.leftGrip,reduced);
      facing=hero.root.rotation.y;
    } else {
      const hurt=.66*recoilStep;
      const stride=scan && run.nextStep ? Math.max(0,(run.nextStep-time)/.36) : 0;
      const bounce=Math.sin(stride*pi);
      const goalYaw=.11*Math.sin(beat*2)+.32*(lane-run.visualLane);
      facing=reduced ? goalYaw : T.MathUtils.damp(facing,goalYaw,10,dt);
      hero.root.scale.setScalar(hero===petitioner ? 1.16 : 1);
      hero.root.position.set(2*(reduced ? lane : run.visualLane),0,targetZ+.26*recoilStep);
      if(opening && !reduced){
        hero.root.position.z=.48-10.06*walk;
        hero.root.position.x=.42*Math.sin(walk*pi);
      }
      hero.root.rotation.y=opening&&!reduced ? pi*smooth(t,.18,.85) : facing;
      hero.body.position.set(0,.028*Math.sin(beat*4)+.13*bounce,0);
      hero.body.rotation.z=.12*bounce*(steps%2 ? 1 : -1)+hurt*.42;
      if (hero.rig?.carry) {
        posePetitioner(hero,run,beat,reduced,bounce,hurt);
      } else if (hero.rig) {
        const {pose,legs}=hero.rig;
        const swing=reduced ? 0 : bounce*(steps%2 ? 1 : -1);
        const glance=reduced ? 0 : T.MathUtils.clamp(lane-run.visualLane,-1,1);
        const blink = Math.max(0,1-Math.abs(beat%3.15-2.9)*12);
        hero.pupils.position.x=.017*glance+.007*Math.tanh(4*Math.sin(beat*2.1));
        hero.pupils.scale.y=(1-.93*blink)*(scan && run.signal==='STOP' ? 1.23 : 1);
        hero.body.position.y=-.025-.062*Math.abs(swing)-.08*hurt;
        legs.forEach((leg,i)=>{
          const step=i ? swing : -swing;
          placeFoot(pose,leg,.155*step,-hero.body.position.y+.107*Math.max(0,step));
        });
        pose('Waist',.085+.14*Math.abs(swing),.13*swing,-.07*glance);
        pose('Head',-.18+.06*Math.sin(beat*3),.23*Math.sin(beat*1.68)+.44*glance,.09*swing);
        for(const side of ['L_','R_']){
          pose(side+'Upperarm',-.24-.08*Math.sin(beat*3.2));
          pose(side+'Forearm',-.26-.13*hurt);
          pose(side+'Hand',.48);
        }
      } else hero.boots.forEach((foot,i)=>foot.position.y=.14+(steps%2===i ? .24*bounce : 0));
    }
    shadow.scale.setScalar(arena ? 1.7-.28*fight.y : 1);
    shadow.position.set(hero.root.position.x,.056,hero.root.position.z);
    vault.root.visible=!after;
    const slide=opening ? (reduced ? 1 : smooth(t,.67,2.32)) : 0;
    vault.wheel.rotation.z=opening&&!reduced ? -4*smooth(t,0,1.22) : -.09*beat;
    const signal=stage==='caught'?'STOP':run.signal;
    vault.eye.mount.visible=scan;
    if(scan)vault.eye.update(signal,beat,dt,reduced,targetZ,stage==='caught');
    vault.number.visible=door;
    vault.paid.visible=!scan && !door;
    room.desk.visible=after||opening;
    room.desk.position.z=opening&&!reduced ? -12.35 : -6;
    room.desk.position.y=-2.98*reveal*(1-defeat);
    room.bell.scale.y=stage==='summon' ? .76-.31*Math.sin(t*22)*Math.exp(-4*t) : .76;
    const theme=arena?'arena':scan?'scan':door?'door':!after?'billing':stage==='won'?'won':stage==='desk'?'desk':'terms';
    const pulse=reduced ? 0 : stage==='paid'||stage==='strike'||stage==='caught'?Math.exp(-t*7):0;
    light(theme,beat,vault.eye,scan && signal==='STOP',pulse);
    if(!after)vault.updateLocks(run,reduced,slide);
    fragments.visible=!reduced&&strike&&impact>=0&&impact<.68;
    if(fragments.visible){
      debris.forEach(([a,v,up],i)=>{
        dummy.position.set(fight.bossX+hits-2+Math.sin(a)*v*impact,
          1.6+up*impact-7*impact*impact,.94+v*Math.cos(a)*impact);
        // Stagger the tumbling strips so they never all turn edge-on at once.
        dummy.rotation.set(a+impact*11,i*2.4+impact*9,a-impact*5);
        dummy.scale.setScalar(1-smooth(impact,.44,.68));
        dummy.updateMatrix();
        fragments.setMatrixAt(i,dummy.matrix);
      });
      fragments.instanceMatrix.needsUpdate=true;
    }

    rain.visible=!scan && !after && !opening && !reduced;
    if(rain.visible) {
      dummy.scale.setScalar(1);
      for(let i=0;i<rain.count;i++){
        const a=(time*(.39+i%5*.046)+i*.618)%1;
        const bounce=Math.max(0,(a-.8)*5);
        const height=a<.8 ? 8*(1-(a/.8)**2) : 3.5*bounce*(1-bounce);
        dummy.position.set((i%2 ? 1 : -1)*(3.86+.86*Math.sin(i*11)),.08+height,-6+(i%17)*.49);
        dummy.rotation.set(i+a*13,i+time*2,2*a);
        dummy.updateMatrix();
        rain.setMatrixAt(i,dummy.matrix);
      }
      rain.instanceMatrix.needsUpdate=true;
    }
    boss.root.visible=reveal>0 && defeat<1;
    if(boss.root.visible) {
      const attack=stage==='roll';
      const open=stage==='object';
      const rushing=fight.move==='rush';
      const swingTime=rushing ? t-fight.windup+.36 : t-(run.followUp ? .35 : 0);
      const wind=attack && !reduced ? smooth(swingTime,rushing ? -.32 : 0,.21)*(1-smooth(swingTime,.31,.475)) : 0;
      const slam=attack && !reduced ? smooth(swingTime,.315,.475)*(1-smooth(swingTime,.55,1.19)) : 0;
      const chargePose=rushing && !reduced ? (attack ? smooth(t,fight.windup,run.duration) :
        open || stage==='hit' || stage==='lost' ? 1-smooth(t,0,.31) : 0) : 0;
      const buck=returning ? rebound : open && fight.parried && !reduced ? .73*Math.sin(18*t)*Math.exp(-5*t) : recoil*Math.cos(impact*13);
      const surprise=open ? 1 : recoil+rebound;
      const size=Math.max(.001,reveal*(1-defeat));
      const unfurl=reduced ? 1 : .19+.81*reveal;
      boss.root.scale.set(size*(1+.06*slam),size*unfurl*(1-.08*slam-.72*defeat),size);
      boss.root.position.set(fight.bossX+.35*wind-.42*slam+.75*buck,
        2.92+.12*Math.sin(beat*2.7)+.24*wind-.2*slam+.38*buck-1.24*defeat,0);
      shade.position.set(boss.root.position.x,.038,0);
      boss.root.rotation.set(.17*slam-.23*buck,-.44-.27*chargePose+.25*buck*(2-hits),
        .045*Math.sin(beat*2)+.19*chargePose+.235*buck*(hits===2?-1:1)+defeat*1.2-(.116*wind-.099*slam));
      boss.face.rotation.z=.064*Math.sin(beat*3.1);
      boss.iris.color.setHex(open ? 0x76fff6 : attack ? (run.followUp ? 0xff3220 : 0xff7426) : 0xffcf52);
      boss.gasp.visible=surprise>.25;
      boss.snarl.visible=!boss.gasp.visible;
      boss.mouth.scale.set(1+.17*slam,1+.13*surprise+.16*slam,1);
      for(const eye of boss.eyes) {
        eye.rotation.y=-.4-.09*eye.position.x;
        eye.rotation.x=.16-.42*recoil;
        eye.scale.y=1-.14*slam+.13*surprise;
      }
      for(const brow of boss.brows){
        brow.rotation.z=Math.sign(brow.position.x)*(.29+.20*attack-.52*surprise);
        brow.position.y=.43-.082*attack+.17*surprise;
      }
      for(const {shoulder,elbow,hand,charge,s} of boss.arms) {
        const leading=attack && s===-1;
        const split=fight.move==='stamp';
        const raise=leading ? wind : split ? wind*.27 : -.21*wind;
        const drive=leading ? slam : split ? slam*.56 : -.21*slam;
        const punch=s===-1 ? chargePose : 0;
        const lift=.105*Math.sin(beat*3.1+s)+.71*raise-.91*drive+.39*surprise+.53*buck;
        shoulder.rotation.z=s*lift;
        // Keep the raised pad clear of the eyes as the forearm folds back.
        elbow.rotation.z=-s*(lift+.11+.64*drive-.64*raise)-1.22*punch;
        elbow.rotation.x=-.25-1.29*raise-.37*surprise-.09*drive;
        hand.rotation.x=.22+.68*raise+.3*surprise;
        hand.scale.setScalar(1.25+.31*raise+.16*drive+.4*punch);
        charge.visible=leading && !reduced && swingTime>=0 && swingTime<.56;
      }
      const marked=hits-Number(strike && impact<0);
      boss.seals.forEach(({seal,cancelled},i)=>{
        seal.visible=i>=marked;
        cancelled.visible=i<marked;
        const target=open && i===marked;
        seal.scale.setScalar(target ? 1.18+.095*Math.sin(beat*14) : 1);
        seal.position.z=target ? .59 : .26;
      });
      // The stamp flies from the player's lane, hits the wax and bounces off.
      const {ring,verdict}=boss;
      boss.throwInk(hero,boxer && hits===2 ? 'L_' : 'R_',strike ? t : -1,hits,reduced);
      ring.visible=open || (strike && impact>=0 && impact<.34 && !reduced);
      ring.material.opacity=open ? 1 : 1-smooth(impact,.06,.34);
      ring.position.set(open ? hits-1 : hits-2,-1.34,.64);
      ring.scale.setScalar(open ? 1.23+.11*Math.sin(beat*14) : 1+impact*6);
      verdict.visible=marked===3 && (!strike || impact>.08);
      verdict.scale.setScalar(strike && !reduced ? smooth(impact,.08,.22)*(1+.26*Math.exp(-8*Math.abs(impact-.22))) : 1);
      for(const edge of boss.edges)edge.rotation.x=Math.sign(edge.position.y)*(beat*.86+reveal*8-defeat*12);
      const pos=boss.paper.attributes.position;
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i);
        pos.setZ(i,Math.cos(y*.69)*((.106+.18*slam+.17*recoil)*Math.sin(beat*4+y*3+x)+.034*x*x));
      }
      pos.needsUpdate=true;
      boss.paper.computeVertexNormals();
    }

    const progress=run.moving ? run.progress : 0;
    const z=-5.2+5.68*progress;
    const incoming=stage==='bill', caught=stage==='paid', missed=stage==='miss';
    const audit=incoming&&run.canAudit, perfect=(incoming||caught)&&run.perfect;
    const deposit=smooth(t,0,.48);
    coin.visible=incoming || (!reduced && (missed || caught&&deposit<1));
    target.visible=glint.visible=incoming || caught || missed;
    sparks.visible=caught && !reduced;
    if(target.visible){
      const x=2*run.target, slot=(run.coins-2)*.61;
      const tint=audit||perfect ? 0x53ffdc : missed ? 0xff542a : 0xffb624;
      aim.color.setHex(missed||audit||perfect ? tint : lane===run.target ? 0xfff2ba : 0xffdc73);
      if(audit)aim.color.multiplyScalar(1.6+.55*Math.sin(beat*15));
      target.position.x=x;
      target.rotation.z=.28*beat;
      target.scale.setScalar(reduced ? 1 : incoming ? 1+.15*(1-progress) : 1+.25*smooth(t,0,.47));
      glint.position.set(x,.064,incoming ? z : .48);
      glint.material.color.setHex(tint);
      glint.material.opacity=reduced ? .48 : audit ? .94 : incoming ? .55 : .92*(1-smooth(t,.15,.72));
      aura.material.color.setHex(tint);
      aura.material.opacity=audit ? .95 : .61;
      if(incoming){
        // Pass beside the hat, then drop into the bowl in front of the hands.
        const alignment=1-smooth(Math.abs(run.target-run.visualLane),0,.87);
        const approach=alignment*smooth(progress,.67,.86);
        const drop=alignment*smooth(progress,.87,1);
        const curve=reduced ? 0 : .55*(approach-drop)*(x>0?-1:1);
        coin.position.set(x+curve,1.05+(reduced ? 0 : 1.13*Math.sin(progress*pi)),z+.6*approach);
        if(hero.bowl && drop){
          hero.bowl.getWorldPosition(catchPoint);
          coin.position.lerp(catchPoint,drop);
        }
        coin.rotation.set(-.16,reduced ? 0 : .59*Math.sin(beat*7),0);
        coin.scale.setScalar(reduced ? 1 : 1-.51*drop);
      }else if(caught){
        // Toss the token from the player's bowl into the next open socket.
        const lift=4*deposit*(1-deposit);
        coin.position.set(x+(slot-x)*deposit,1.05+1.36*deposit+lift*1.89,1.08-7.29*deposit);
        if(hero.bowl && deposit<1){
          hero.bowl.getWorldPosition(catchPoint);
          catchPoint.x-=x;
          catchPoint.y-=1.05;
          catchPoint.z-=1.08;
          coin.position.addScaledVector(catchPoint,1-deposit);
        }
        coin.rotation.set(-.16,.62*lift,.51*lift);
        coin.scale.setScalar(.49-.18*deposit+.35*lift);
      }else{
        // A dropped coin pitches onto the floor, rocks on its rim and settles.
        const fall=smooth(t,.04,.41), rock=Math.sin(24*(t-.41))*Math.exp(-8*Math.max(0,t-.41));
        const pitch=pi/2*fall+(t>.41 ? .44*rock : 0);
        coin.position.set(x,.1+.95*(1-fall)+.58*Math.abs(Math.cos(pitch))*fall,.48+1.68*(1-Math.exp(-4*t)));
        coin.rotation.set(-pitch,0,3*t);
        coin.scale.setScalar(1-smooth(t,.64,.78));
      }
      if(sparks.visible){
        const impact=t>.46;
        const a=impact ? Math.min(1,(t-.46)/.32) : t/.46;
        sparks.material.color.setHex(perfect ? 0x9effef : 0xffea87);
        sparks.count=perfect ? sparks.instanceMatrix.count : Math.floor(sparks.instanceMatrix.count*.6);
        for(let i=0;i<sparks.count;i++){
          const theta=2.4*i, speed=.65+(i%7)*.13;
          const radius=speed*(perfect?1.53:1)*a;
          dummy.position.set((impact?slot:x)+Math.cos(theta)*radius,
            (impact?2.41:1.05)+Math.sin(theta)*radius+a*(1.38-1.8*a),
            (impact?-6.03:.92)+Math.cos(i*7)*radius*.48);
          dummy.rotation.set(0,0,theta);
          dummy.scale.set(2.7*(1-a),.68*(1-a),.68*(1-a));
          dummy.updateMatrix();
          sparks.setMatrixAt(i,dummy.matrix);
        }
        sparks.instanceMatrix.needsUpdate=true;
      }
    }
    for(const {lane:slot,trail,chevron} of laneParts){
      trail.visible=chevron.visible=incoming && slot===run.target;
      trail.material.color.setHex(!audit&&!perfect ? 0xffbc23 : 0x14efc9);
      trail.material.opacity=.67+.09*Math.sin(beat*5);
    }
    camera.aspect=aspect;
    if(arena){
      audience(run,time,reduced);
      ringLights(run,time,reduced);
      fightFx(run,time,reduced);
      const attack=stage==='roll';
      const {windup}=fight;
      const stamping=fight.move==='stamp';
      projectile.visible=attack && fight.scroll && t>windup-.25;
      if(returning && t<.39) {
        const u=t/.39;
        projectile.visible=true;
        projectile.scale.setScalar(1-.34*u);
        projectile.position.set(T.MathUtils.lerp(fight.projectileX,fight.bossX,u),
          T.MathUtils.lerp(fight.move==='high'?2.34:.57,2.85,u)+(reduced?0:4.1*u*(1-u)),.48);
        projectile.rotation.set(reduced?0:u*pi*3,.22,0);
      }else if(projectile.visible){
        const launch=smooth(t,windup-.25,windup);
        projectile.scale.setScalar(reduced ? 1 : launch);
        projectile.position.set(fight.projectileX,fight.move==='high'?2.34:.57,.45);
        if(!reduced && launch<1)projectile.position.lerp(boss.arms[0].hand.localToWorld(dummy.position.set(0,-.65,0)),1-launch);
        projectile.rotation.set(reduced ? 0 : -fight.projectileX*1.2,.22,0);
      }
      const landed=t<.38 && ((stamping && (stage==='hit'||stage==='lost')) || (attack && fight.afterStamp));
      mark.visible=drop.visible=(stamping && attack)||landed;
      if(mark.visible){
        mark.position.set(fight.mark,.047,0);
        hot.opacity=reduced ? .5 : .42+.18*Math.sin(21*time);
        fuse.scale.setScalar(landed ? 1+smooth(t,0,.38) : 1-run.progress);
        drop.position.set(fight.mark,1.58+(landed ? 7*smooth(t,.14,.38) : 3.36*(1-smooth(run.progress,.76,1))),0);
      }
      const portrait=1-smooth(aspect,.55,1.45);
      // Keep the whole target in frame until the stamp has lifted.
      const track=landed ? smooth(t,.18,.38) : attack && stamping ? 0 : 1;
      const leftEdge=track<1 ? Math.min(fight.x,T.MathUtils.lerp(fight.mark,fight.x,track)) : fight.x;
      const zoom=reduced ? 0 : smooth(9-(fight.bossX-leftEdge),0,6);
      const centre=.52+.51*portrait+(leftEdge+fight.bossX)*(.38+.12*portrait);
      // Pan behind the fighter instead of copying every dash and footfall.
      const snap=trackX===undefined || reduced;
      trackX=snap ? centre : T.MathUtils.damp(trackX,centre,12,dt);
      trackZoom=snap ? zoom : T.MathUtils.damp(trackZoom,zoom,8,dt);
      camera.fov=2*Math.atan(Math.max(.394, (.691-.116*portrait+.034*Math.max(0,fight.distance-8))/aspect))*180/pi;
      const close=reduced ? 0 : smooth(victory,.46,1.31);
      const focus=T.MathUtils.lerp(trackX,fight.x,close);
      camera.fov=T.MathUtils.lerp(camera.fov,46+27*portrait,close);
      camera.position.set(focus,T.MathUtils.lerp(3.35+2.3*portrait,2.25,close),
        T.MathUtils.lerp(12.8-1.55*trackZoom-.41*recoil,7.4,close));
      // Swing past the defeated Terms, then punch in on the actual rip.
      const rip=close*smooth(victory,1.1,1.45)*(1-smooth(victory,1.57,2.36));
      // Start above the gallery, then come down to the fighters' eye line.
      const entrance=stage==='summon'&&!reduced ? 1-smooth(t,.38,1.38) : 0;
      camera.position.y+=entrance*3.8;
      camera.position.z+=entrance*3.3+.42*rebound;
      camera.position.x-=entrance*4.6;
      camera.position.x+=close*(1.66-2.74*smooth(victory,.78,2.89));
      camera.position.z-=rip*.97;
      camera.lookAt(focus,2.14-.38*close+.21*rip,0);
      camera.updateProjectionMatrix();
      previousTime=time;
      return;
    }
    trackX=undefined;
    // Frame both the clerk's eye and the player's feet during the checkpoint.
    framing=reduced || !previousTime ? Number(scan) : T.MathUtils.damp(framing,Number(scan),6,dt);
    camera.fov=Math.max(52-9*framing,2*Math.atan((.377-.124*framing)/aspect)*180/pi);
    const goal=scan?steps*.09:stage==='desk'?1.27:door?1.04:reveal*.55;
    push=reduced?0:T.MathUtils.damp(push,goal,5,dt);
    previousTime=time;
    camera.position.set(0,4.18+reveal*.42-.98*framing,10.24-push);
    camera.lookAt(0,1.65+reveal*.38-.025*framing,-3.6);
    if(opening&&!reduced){
      const follow=smooth(t,.27,1.42);
      camera.position.z-=follow*(5.75+9.74*walk);
      camera.position.x=follow*(1.24-.86*walk);
      camera.position.y=T.MathUtils.lerp(camera.position.y,1.74,follow);
      camera.lookAt(0,1.65,-3.6-9.14*walk);
    }
    camera.updateProjectionMatrix();
  }
  return {scene,camera,pose};
}
