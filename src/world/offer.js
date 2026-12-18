import * as T from 'three';

const {smoothstep,clamp}=T.MathUtils;

// The two hands share one moving target in pelvis space. The upper arm
// aims at an elbow below and outside the line to the rim. The forearm
// rotates relative to that result, so the grip follows the torso lean.
export function offerBowl(bowl,spine,limbs){
  const shoulder=new T.Vector3(),grip=new T.Vector3(),axis=new T.Vector3();
  const pole=new T.Vector3(),elbow=new T.Vector3(),upperDir=new T.Vector3();
  const lowerDir=new T.Vector3(),restPalm=new T.Vector3(),up=new T.Quaternion();
  const foreRotation=new T.Quaternion(),inverse=new T.Quaternion();
  return (seconds,sway=0)=>{
    if(!bowl)return;
    const lift=smoothstep(seconds,.24,1.19);
    const centre=smoothstep(seconds,.24,.78);
    bowl.position.set(-.169*(1-centre),-.113+.729*lift,.176+.408*lift+.102*Math.sin(centre*Math.PI));
    bowl.scale.setScalar(1+.38*centre);
    if(seconds<=0){
      bowl.position.x+=.076*Math.sin(sway);
      bowl.position.y+=.076*(1-Math.cos(sway));
      return;
    }
    bowl.rotation.set(.13*lift,0,.18*(1-centre));
    for(const {s,arm,fore} of limbs){
      const weight=s<0?smoothstep(seconds,0,.24):smoothstep(seconds,.32,.79);
      if(!weight)continue;
      shoulder.copy(arm.position).applyQuaternion(spine.quaternion).add(spine.position);
      grip.copy(bowl.position);
      grip.x+=s*.103*bowl.scale.x;
      grip.y-=.015;
      grip.z-=.024;
      axis.subVectors(grip,shoulder);
      const a=fore.position.length(),b=.36;
      const d=clamp(axis.length(),Math.abs(a-b)+.001,a+b-.001);
      axis.normalize();
      const along=(a*a-b*b+d*d)/(2*d);
      pole.set(.64*s,-1,-.43);
      pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      elbow.copy(shoulder).addScaledVector(axis,along)
        .addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      inverse.copy(spine.quaternion).invert();
      upperDir.subVectors(elbow,shoulder).normalize().applyQuaternion(inverse);
      up.setFromUnitVectors(restPalm.copy(fore.position).normalize(),upperDir);
      lowerDir.subVectors(grip,elbow).normalize().applyQuaternion(inverse);
      lowerDir.applyQuaternion(up.invert());
      up.invert();
      foreRotation.setFromUnitVectors(restPalm.set(.165*s,-.311,.016).normalize(),lowerDir);
      arm.quaternion.slerp(up,weight);
      fore.quaternion.slerp(foreRotation,weight);
    }
  };
}
