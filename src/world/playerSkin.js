import * as T from 'three';
import {captureSkeletonRig} from './characterRig.js';

const {smoothstep}=T.MathUtils;
// The left heel lands at sample 26 of the 71-frame walk and 7 of
// the 38-frame sprint. The exports contain two cycles apiece.
const walkPhase=26/71, runPhase=7/38;

// Tripo's Mixamo skeleton retains its own bind matrices, vertex weights
// and finger joints. Express the hall's hand and foot targets in those
// local axes, without baking a second copy of the skin into the page.
export function playerSkin(model,clips){
  const rig=captureSkeletonRig(model);
  const joint=name=>rig.bones['mixamorig'+name];
  const pelvis=joint('Hips');
  const rest=pelvis.bone.position.clone();
  const scale=pelvis.bone.parent.getWorldScale(new T.Vector3()).y;
  const neutral=new T.Quaternion(),target=new T.Quaternion();
  // Sample once per joint. Direct interpolation also handles paused
  // studio frames where the pose overlays changed but clip time did not.
  const motion=clips.map(clip=>({
    name:clip.name,duration:clip.duration,
    tracks:clip.tracks.filter(t=>t.name.endsWith('.quaternion')).map(t=>({
      bone:rig.bones[t.name.slice(0,-'.quaternion'.length)].bone,curve:t.createInterpolant()
    }))
  }));
  function sample(phase,gait,run,time){
    let total=0;
    for(const clip of motion){
      const idle=clip.name==='idle',sprint=clip.name==='run';
      const weight=idle ? 1-gait : gait*(sprint?run:1-run);
      if(weight<.0001)continue;
      total+=weight;
      const t=idle ? time%clip.duration : (phase*.5+(sprint?runPhase:walkPhase))*clip.duration;
      for(const {bone,curve} of clip.tracks){
        target.fromArray(curve.evaluate(t)).normalize();
        bone.quaternion.slerp(target,weight/total);
      }
    }
  }

  const legs={};
  for(const side of ['Left','Right']){
    const point=name=>joint(side+name).bone.getWorldPosition(new T.Vector3());
    const hip=point('UpLeg'),knee=point('Leg'),ankle=point('Foot');
    const segment=(p,q)=>({
      length:Math.hypot(q.y-p.y,q.z-p.z),
      angle:Math.atan2(p.z-q.z,p.y-q.y)
    });
    legs[side]={a:segment(hip,knee),b:segment(knee,ankle),hip,ankle};
  }
  function pose(name,q,amount=1){
    const j=joint(name);
    target.copy(j.fromRest).multiply(q).multiply(j.axes);
    j.bone.quaternion.slerp(target,amount);
  }
  // Accessories are authored in metres in the original A pose. Attaching
  // once at rest keeps even the tiny visor on its actual animated bone.
  function mount(object,name){
    model.updateMatrixWorld(true);
    object.updateWorldMatrix(true,true);
    joint(name).bone.attach(object);
  }
  const rx=new T.Quaternion(),xAxis=new T.Vector3(1,0,0);
  const sideRoll=new T.Quaternion(),zAxis=new T.Vector3(0,0,1);
  return {mount,apply(state,hips,spine,head,limbs,slump,carry,cheer){
    const {time=0,phase=0,gait=0,run=0,duck=0,hit=0,plea=0,turn=0,reduced=false}=state;
    sample(phase,gait,run,reduced?0:time);
    const action=Math.max(duck,hit,state.plant??0,smoothstep(plea,0,.17),smoothstep(cheer,0,.26));
    const custom=motion.length ? action : 1;
    pose('Hips',neutral);
    pelvis.bone.position.copy(rest);
    pelvis.bone.position.y+=(hips.position.y-.945)/scale;
    pose('Spine',spine.quaternion,.57+.43*custom);
    pose('Spine1',neutral,.45+.55*custom);
    pose('Spine2',neutral,.36+.64*custom);
    pose('Neck',head.quaternion,.36+.05*custom);
    pose('Head',head.quaternion,.55+.04*custom);
    for(const {s,air,roll,x=0,z,lift,arm,fore} of limbs){
      const side=s<0?'Right':'Left';
      const {a,b,hip,ankle}=legs[side];
      const h=hip.y+(hips.position.y-.945)-ankle.y-lift;
      const reach=Math.hypot(h,x),bank=Math.atan2(x,h);
      const d=Math.hypot(reach,z);
      const cos=(a.length**2+d*d-b.length**2)/(2*a.length*d);
      const upper=-Math.atan2(z,reach)-Math.acos(T.MathUtils.clamp(cos,-1,1));
      const lower=Math.atan2(-z-a.length*Math.sin(upper),reach-a.length*Math.cos(upper));
      const thigh=upper-a.angle;
      const shin=lower-b.angle-thigh;
      // Linear ground travel during contact. Return control to the
      // imported clip in midair and settle back on the next heel strike.
      const directional=1-Math.max(0,state.forward??1);
      const lock=1-(1-directional)*(1-custom)*gait*.55*smoothstep(air,.035,.19)*
        (1-smoothstep(air,.5,.82));
      pose(side+'UpLeg',rx.setFromAxisAngle(xAxis,thigh).premultiply(sideRoll.setFromAxisAngle(zAxis,bank)),lock);
      pose(side+'Leg',rx.setFromAxisAngle(xAxis,shin),lock);
      pose(side+'Foot',rx.setFromAxisAngle(xAxis,roll-thigh-shin).multiply(sideRoll.invert()),lock);
      pose(side+'ToeBase',neutral,lock);
      const control=Math.max(custom,directional*gait,state.handover??0,state.catchGrip??0,s<0?(state.interact??0):0,s>0?carry:0,.59*slump,Math.abs(turn)*.52);
      pose(side+'Shoulder',neutral,control);
      pose(side+'Arm',arm.quaternion,control);
      pose(side+'ForeArm',fore.quaternion,control);
      pose(side+'Hand',neutral,control);
    }
  }};
}
