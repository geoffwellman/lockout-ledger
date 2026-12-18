import * as T from 'three';
import {captureSkeletonRig} from '../world/characterRig.js';
import {bindLegs} from '../world/queueActors.js';
import {mantle} from '../world/revokedMantle.js';
import {clips} from './combatKeys.js';

// Expose the same anatomical controls to the checkpoint and ring.
// The mesh, joint axes and finger weights stay those of the hall hero.
export function arenaRig(model){
  const rig=captureSkeletonRig(model),{bones}=rig;
  const alias=(name,target)=>bones[name]=bones['mixamorig'+target];
  alias('Waist','Spine');
  alias('Spine02','Spine2');
  alias('Head','Head');
  for(const [s,long] of [['L_','Left'],['R_','Right']]){
    for(const [short,name] of Object.entries({Thigh:'UpLeg',Calf:'Leg',Foot:'Foot',Upperarm:'Arm',Forearm:'ForeArm',Hand:'Hand'}))
      alias(s+short,long+name);
  }
  bindLegs(model,rig);
  return rig;
}

export function fightMantle(root,body){
  const cloth=mantle(root);
  const hips=new T.Object3D(),spine=new T.Object3D();
  spine.position.y=.091;
  return (pitch,twist,time,wind,duck,reduced)=>{
    hips.position.copy(body.position);
    hips.position.y+=.945;
    spine.rotation.set(pitch,twist,body.rotation.z);
    cloth(reduced?0:wind,time,duck,hips,spine,reduced?0:twist,reduced);
  };
}

// Rebuild local key rotations once from the actual upper/lower arm axes.
// Reusing quaternions from the retired boxer would invert the elbows.
export function combatTracks({bones}){
  const V=T.Vector3,Q=T.Quaternion,down=new V(0,-1,0);
  const at=j=>j.bone.getWorldPosition(new V());
  const tracks={};
  for(const [name,frames] of Object.entries(clips)){
    const curves=tracks[name]=[];
    const times=frames.map(f=>f[0]);
    for(const s of ['L_','R_']){
      const a=bones[s+'Upperarm'],b=bones[s+'Forearm'],c=bones[s+'Hand'];
      const rest=(from,to)=>new Q().setFromUnitVectors(at(to).sub(at(from)).normalize(),down);
      const upper=rest(a,b),lower=rest(b,c);
      const turn=(pitch,yaw)=>new Q().setFromEuler(new T.Euler(-pitch*Math.PI/180,
        yaw*Math.PI/180*(s==='L_'?1:-1),0,'YXZ'));
      const local=(j,q)=>j.fromRest.clone().multiply(q).multiply(j.axes);
      const keys=frames.map(frame=>{
        const [p,y,e,w]=frame[s==='L_'?1:2];
        const u=turn(p,y).multiply(upper),v=turn(e,w).multiply(lower);
        return [local(a,u),local(b,u.invert().multiply(v))];
      });
      for(const [i,j] of [a,b].entries()){
        const track=new T.QuaternionKeyframeTrack(j.bone.name,times,keys.flatMap(pair=>pair[i].toArray()));
        curves.push([j.bone,track.createInterpolant()]);
      }
    }
  }
  const q=new Q();
  return (name,t,mix=1)=>{
    if(mix<=0)return;
    for(const [bone,curve] of tracks[name])bone.quaternion.slerp(q.fromArray(curve.evaluate(t)),mix);
  };
}
