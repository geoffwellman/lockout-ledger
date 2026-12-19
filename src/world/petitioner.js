import {arenaRig,fightMantle} from '../side/arenaRig.js';
import * as T from 'three';
import {captureSkeletonRig} from './characterRig.js';
import {bindLegs} from './queueActors.js';
import {badge} from './incognitoBadge.js';

const V=T.Vector3, Q=T.Quaternion;

// Solve both elbows against the same bowl in the chest's coordinate frame.
// A small outward bias keeps the sleeves clear of the long lapels.
function bindArm(bones,side,sign) {
  const upper=bones[side+'Upperarm'], lower=bones[side+'Forearm'], hand=bones[side+'Hand'];
  const position=joint=>joint.bone.getWorldPosition(new V());
  const shoulder=position(upper).sub(position(bones.Spine02));
  const u=position(lower).sub(position(upper));
  const v=position(hand).sub(position(lower));
  const a=u.length(), b=v.length();
  u.normalize();
  v.normalize();
  const line=new V(),elbow=new V(),forearm=new V();
  const q=new Q(),r=new Q();
  const apply=(joint,delta)=>joint.bone.quaternion.copy(joint.fromRest).multiply(delta).multiply(joint.axes);
  return (height,reach)=>{
    line.set(sign*.238,height+.012,reach-.095).sub(shoulder);
    const distance=T.MathUtils.clamp(line.length(),Math.abs(a-b)+.001,a+b-.001);
    line.normalize();
    const along=(a*a-b*b+distance*distance)/(2*distance);
    elbow.set(.49*sign,-1,-.4);
    elbow.addScaledVector(line,-elbow.dot(line)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(line,along);
    forearm.copy(line).multiplyScalar(distance).sub(elbow).normalize();
    q.setFromUnitVectors(u,elbow.normalize());
    apply(upper,q);
    r.setFromUnitVectors(v,forearm);
    apply(lower,q.invert().multiply(r));
    // Curl the fingertips around the lip even when the bowl is raised.
    line.set(-sign*.26,.16,1).normalize();
    apply(hand,q.setFromUnitVectors(v,line).premultiply(r.invert()));
  };
}

// A matched report and the basement may request the same model concurrently.
// Share the download and geometry, never the animated skeleton or materials.
export async function loadPetitioner(assets) {
  const hero=!!assets.models.revoked;
  const id=hero?'revoked':'incognito_petitioner';
  if(!hero){
    assets.petitionerLoad ??= assets.gltfLoader.loadAsync(assets.manifest.models[id] || '/assets/models/'+id+'.glb')
      .then(gltf=>assets.models[id]=gltf.scene)
      .catch(error=>{assets.petitionerLoad=null; throw error;});
    await assets.petitionerLoad;
  }
  const model=assets.instantiate(id,1.83,{alignBottom:true,rotY:-Math.PI/2});
  const rig=hero?arenaRig(model):captureSkeletonRig(model);
  if(!hero)bindLegs(model,rig);
  const {bones}=rig;
  const left=bindArm(bones,'L_',1), right=bindArm(bones,'R_',-1);
  model.traverse(n=>{
    if(!n.isSkinnedMesh)return;
    n.castShadow=n.receiveShadow=true;
    n.material=n.material.clone();
    n.material.metalness=hero ? .15 : .58;
    n.material.color.multiplyScalar(1.16);
  });
  const chest=bones.Spine02;
  badge(chest,-.096,.053,.14,-.45);
  const bowl=assets.instantiate('brass_token_bowl',.46);
  if(bowl){
    const mount=new T.Group();
    mount.quaternion.copy(chest.axes).invert();
    mount.scale.setScalar(1/chest.bone.getWorldScale(new V()).x);
    chest.bone.add(mount);
    mount.add(bowl);
    bowl.traverse(n=>{if(n.isMesh)n.material=n.material.clone();});
  }
  rig.carry=(lift,tilt=0)=>{
    const height=-.23+lift*.34, reach=.418+.08*lift;
    left(height,reach);
    right(height,reach);
    if(bowl){
      bowl.position.set(0,height,reach);
      bowl.rotation.x=tilt;
    }
  };
  rig.carry(0);
  const root=new T.Group(),body=new T.Group();
  root.add(body);
  body.add(model);
  return {root,body,rig,bowl,coat:hero?fightMantle(root,body):null};
}
