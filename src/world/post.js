import * as T from 'three';

// These props use their authored units and pivots. The moving parts are
// siblings in the GLB, so the roller never drags the keyboard with it.
function prop(world,id) {
  const root=world.assets.models[id]?.clone();
  if (!root) return null;
  root.visible=false;
  root.traverse(node=>{
    if (!node.isMesh) return;
    node.castShadow=node.receiveShadow=false;
    const m=node.material;
    if(m.name==='brass') Object.assign(m,world.patina);
    if(m.name==='enamel' && world.assets.textures.vaultEnamel) {
      m.map=world.assets.textures.vaultEnamel;
      m.color.setHex(0xc4f6e8);
    }
    m.envMapIntensity=1.4;
  });
  world.camera.add(root);
  return root;
}

function stationery(title,body,width,height){
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=Math.round(512*height/width);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#ffe5af';
  ctx.fillRect(0,0,512,canvas.height);
  ctx.strokeStyle='#9c683c';
  ctx.lineWidth=4;
  ctx.strokeRect(16,16,480,canvas.height-32);
  ctx.textAlign='center';
  ctx.fillStyle='#482f24';
  ctx.font='bold 40px Georgia';
  ctx.fillText(title,256,78,426);
  ctx.fillStyle='#962416';
  ctx.font='bold 53px Georgia';
  ctx.fillText(body,256,153,425);
  ctx.fillStyle='#936c46';
  for(let i=183;i<canvas.height-24;i+=18)ctx.fillRect(55,i,402-(i%7)*18,5);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const g=new T.PlaneGeometry(width,height,1,16).translate(0,height/2,0);
  const pos=g.attributes.position;
  for(let i=0;i<pos.count;i++)pos.setZ(i,-.36*pos.getY(i)**2);
  g.computeVertexNormals();
  return new T.Mesh(g,new T.MeshBasicMaterial({map,side:T.DoubleSide}));
}

export function postalProps(world) {
  const printer=prop(world,'teleprinter'), box=prop(world,'petition_box');
  const chest=box && world.assets.registerCase(.923,.53,.604);
  if(chest){
    chest.position.y=.298;
    chest.traverse(part=>{
      if(part.isMesh)part.castShadow=part.receiveShadow=false;
    });
    box.add(chest);
  }
  const roller=printer?.getObjectByName('Platen'), hammer=printer?.getObjectByName('Hammer');
  // Mesh compression recentres each part. Travel is relative to that
  // resting transform, or the moving keycaps drop through their tray.
  const keys=[0,1,2].map(i=>{
    const key=printer?.getObjectByName('Key'+i);
    return key && {key,rest:key.position.y};
  });
  const telegram=stationery('DEVREL POST','DM–403',.54,.39);
  telegram.position.set(0,.485,-.196);
  printer?.add(telegram);
  const slip=stationery('LOCAL 403','APPEAL',.47,.32);
  slip.position.set(0,.61,0);
  box?.add(slip);
  const seals=[0,1,2].map(i=>box?.getObjectByName('Seal'+i));
  let printTime=0, count=0, stampAge=1;
  return dt=>{
    const reduced=world.reducedMotion;
    const printing=world.readingReply;
    const typing=world.usingPost;
    const rallying=world.collectingSignatures || (world.rallyTime>=0 && world.rallyTime<2.8);
    if(world.signatureCount!==count){
      count=world.signatureCount;
      stampAge=0;
    }
    stampAge+=dt;
    printTime=printing ? Math.min(1.55,printTime+dt) : 0;
    if(printer)printer.visible=printing && !world.rejecting;
    if(box)box.visible=rallying && !typing && !world.rejecting && !world.humanOverride && !world.cloutPassMode;
    const item=printer?.visible ? printer : box?.visible ? box : null;
    world.bowlRig.visible=!typing && !item;
    world.bowlFill.intensity=world.bowlRig.visible ? .16 : 0;
    if(!item) return;
    const aspect=world.camera.aspect;
    const wide=aspect>1.23;
    // Leave the middle clear for the letter and the bottom row for touch input.
    const size=Math.min(.31,aspect*.58);
    const bob=reduced ? 0 : .006*Math.sin(world.walkBobPhase);
    // Project into the near part of the view frustum so hands in the
    // queue stay behind the held prop even as they reach for a petition.
    const depth=.43;
    item.scale.setScalar(size*depth);
    item.rotation.set(.28,wide ? -.28 : 0,0);
    item.position.set(wide ? .55*aspect-.29 : 0,(wide ? -.435 : -.31)+bob,-.89).multiplyScalar(depth);
    if(item===printer){
      const feed=reduced ? 1 : Math.floor(printTime*10)/15;
      telegram.visible=printing;
      telegram.scale.y=.06+.94*feed;
      if(roller)roller.rotation.x=-4.6*feed;
      const beat=printTime*10;
      const tap=!reduced && printing && beat<15 ? Math.sin(Math.PI*(beat%1))**2 : 0;
      keys.forEach((part,i)=>{
        if(part)part.key.position.y=part.rest-(i===Math.floor(beat)%3 ? .021*tap : 0);
      });
      if(hammer){
        hammer.rotation.x=-.62*tap;
        hammer.position.x=printing ? -.085+.17*feed : 0;
      }
    } else {
      const progress=reduced ? 1 : T.MathUtils.smootherstep(stampAge,0,.42);
      const punch = Math.sin(progress*Math.PI);
      item.rotation.x+=.085*punch;
      item.position.y-=.012*punch;
      slip.rotation.z=.09*punch;
      slip.scale.y=count===0 ? 1 : 1-progress;
      if(count<3 && count>0)slip.scale.y+=reduced ? 1 : T.MathUtils.smootherstep(stampAge,.47,.81);
      seals.forEach((seal,i)=>{
        if(!seal)return;
        seal.visible=i<count;
        seal.position.z=.356+(i===count-1 ? .13*(1-progress) : 0);
      });
    }
  };
}
