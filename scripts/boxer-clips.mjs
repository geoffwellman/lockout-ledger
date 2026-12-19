import {Quaternion,Vector3,Euler,MathUtils} from 'three';

import { clips } from '../src/side/combatKeys.js';

export function addBoxerClips(doc) {
  const root=doc.getRoot(), buffer=root.listBuffers()[0];
  const nodes=new Map(root.listNodes().map(n=>[n.getName(),n]));
  const accessor=(type,data)=>doc.createAccessor().setType(type).setArray(new Float32Array(data)).setBuffer(buffer);
  const orient=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-Math.PI/2+.31);
  const down=new Vector3(0,-1,0);
  const segment=(a,b)=>{
    const start=nodes.get(a), end=nodes.get(b);
    const axis=new Vector3().fromArray(end.getWorldTranslation())
      .sub(new Vector3().fromArray(start.getWorldTranslation())).applyQuaternion(orient).normalize();
    const axes=orient.clone().multiply(new Quaternion().fromArray(start.getWorldRotation()));
    const rest=new Quaternion().fromArray(start.getRotation()).multiply(axes.clone().invert());
    const neutral=new Quaternion().setFromUnitVectors(axis,down);
    return {start,neutral,local:delta=>rest.clone().multiply(delta).multiply(axes)};
  };
  for(const [name,frames] of Object.entries(clips)){
    const clip=doc.createAnimation(name);
    const input=accessor('SCALAR',frames.map(f=>f[0]));
    for(const side of ['L_','R_']){
      const upper=segment(side+'Upperarm',side+'Forearm'), lower=segment(side+'Forearm',side+'Hand');
      const turn=(pitch,yaw)=>new Quaternion().setFromEuler(new Euler(
        -MathUtils.degToRad(pitch),MathUtils.degToRad(side==='L_'?yaw:-yaw),0,'YXZ'));
      const keys=frames.map(frame=>{
        const [p,y,e,w]=frame[side==='L_'?1:2];
        const u=turn(p,y).multiply(upper.neutral);
        const v=turn(e,w).multiply(lower.neutral);
        return [upper.local(u),lower.local(u.clone().invert().multiply(v))];
      });
      for(const [i,bone] of [upper,lower].entries()){
        const values=keys.flatMap((key,j)=>{
          const q=key[i];
          if(j && q.dot(keys[j-1][i])<0)q.set(-q.x,-q.y,-q.z,-q.w);
          return q.toArray();
        });
        const sampler=doc.createAnimationSampler().setInput(input).setOutput(accessor('VEC4',values));
        clip.addSampler(sampler).addChannel(doc.createAnimationChannel()
          .setTargetNode(bone.start).setTargetPath('rotation').setSampler(sampler));
      }
    }
  }
}
