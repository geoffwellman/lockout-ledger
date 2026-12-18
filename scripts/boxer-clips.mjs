import {Quaternion,Vector3,Euler,MathUtils} from 'three';

// Pitch from hanging straight down towards the opponent, then yaw outwards.
// Each pair describes a segment in character space, independent of the elbow.
// Left leads, right covers the chin. Only the arms are baked so the runtime
// can plant the feet and turn the torso without fighting another animation.
const lead=[38,18,131,-12], cover=[20,22,127,-12];
const guard=[lead,cover], closed=[[47,16,153,-13],[38,23,157,-13]];
const jab=[94,-8,96,-10], cross=[92,-13,100,-16];
const grip=[[45,24,131,-7],[45,24,131,-7]];
const torn=[[76,62,109,51],[88,64,114,53]];
const clips={
  Guard:[[0,...guard],[.53,[33,20,137,-13],[25,25,132,-10]],[1,...guard]],
  Shuffle:[[0,...guard],[.25,[18,42,124,-14],[54,12,128,-11]],
    [.5,...guard],[.75,[62,9,114,-8],[10,50,137,-18]],[1,...guard]],
  Jump:[[0,...guard],[.22,[65,38,132,-7],[17,59,119,2]],
    [.66,[40,48,135,-3],[66,39,135,-5]],[1,...closed]],
  Duck:[[0,...guard],[1,[66,23,158,-18],[57,32,166,-21]]],
  Dash:[[0,...guard],[.5,[72,14,133,-9],[-40,-21,51,29]],[1,...guard]],
  Parry:[[0,...guard],[.65,[52,32,159,-14],[42,14,104,-24]],
    [1,[55,24,151,-13],[73,9,112,-14]]],
  Jab:[[0,...guard],[.045,[21,32,143,-12],cover],[.155,jab,cover],[.235,jab,cover],
    [.39,...closed],[.57,...guard]],
  Cross:[[0,...guard],[.04,lead,[1,46,144,-8]],[.17,lead,cross],[.27,lead,cross],
    [.47,...closed],[.62,...guard]],
  Stagger:[[0,...guard],[.09,[20,55,67,22],[-24,-51,42,23]],[.46,...guard]],
  Victory:[[0,...guard],[.63,...guard],[.76,[24,27,88,0],[24,27,88,0]],
    [1.02,...grip],[1.44,...grip],[1.77,...torn],[1.88,...torn],
    [2.14,[23,43,72,0],[68,37,157,14]],[2.38,[14,53,67,0],[163,10,177,10]],
    [2.66,[9,49,72,0],[142,24,168,17]],[2.88,[14,53,67,0],[164,13,176,10]],
    [3.2,[12,52,70,0],[159,15,170,14]]]
};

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
