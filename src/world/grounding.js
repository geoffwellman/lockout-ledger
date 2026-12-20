import * as T from 'three';

// One batch for the close cast. A boot on the paving has a narrow core.
// As it lifts, the core fades first, leaving the broader penumbra.
export function bootShadows(world) {
  const {smoothstep}=T.MathUtils;
  const material=world.contactShade.clone();
  material.opacity=.91;
  const batch=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),material,64);
  batch.frustumCulled=false;
  batch.count=0;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  world.scene.add(batch);
  const pairs=new WeakMap();
  const stamp=new T.Object3D(),heel=new T.Vector3(),tip=new T.Vector3();
  function shadow(x,y,z,yaw,width,length){
    if(batch.count>=batch.instanceMatrix.count)return;
    stamp.position.set(x,y,z);
    stamp.rotation.y=yaw;
    stamp.scale.set(width,1,length);
    stamp.updateMatrix();
    batch.setMatrixAt(batch.count++,stamp.matrix);
  }
  function feet(root,fade){
    let pair=pairs.get(root);
    if(!pair){
      const joint=name=>root.bones ? root.bones[name]?.bone : root.getObjectByName(name);
      pair=['Left','Right'].map(side=>({
        ankle:joint('mixamorig'+side+'Foot'),
        toe:joint('mixamorig'+side+'ToeBase')
      }));
      pairs.set(root,pair);
    }
    for(const {ankle,toe} of pair){
      if(!ankle||!toe)continue;
      ankle.getWorldPosition(heel);
      toe.getWorldPosition(tip);
      const x=(heel.x+tip.x)*.5,z=(heel.z+tip.z)*.5;
      const carpet=world.vipCarpetGroup.visible&&Math.abs(x)<1.375&&z>=-16&&z<=56;
      const y=carpet ? .047 : .015;
      const lift=smoothstep(Math.min(heel.y-.064,tip.y),.04,.26);
      const yaw=Math.atan2(tip.x-heel.x,tip.z-heel.z);
      const size=fade*(1-lift);
      if(size>.01)shadow(x,y,z,yaw,.36*size,.62*size);
      const spread=fade*(1-.81*lift);
      shadow(x,y,z,yaw,.69*spread,1.09*spread);
    }
  }
  return ()=>{
    batch.count=0;
    const hero=world.thirdPerson.root;
    if(hero?.visible)feet(hero,1);
    for(const actor of world.orphans){
      if(!actor.group.visible||!actor.cast||actor.isVip)continue;
      const d=actor.pos.distanceToSquared(world.playerPos);
      if(actor.march!=null)feet(actor.rig,1);
      else if(d<121)feet(actor.rig,1-smoothstep(d,64,121));
    }
    batch.instanceMatrix.needsUpdate=true;
  };
}
