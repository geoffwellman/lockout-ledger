import * as T from 'three';

// The source skeleton uses different local axes on the left and right, including
// twist joints. Precompute the conversion from character space to each joint.
export function captureSkeletonRig(model) {
  const bones = {};
  model.traverse(bone => {
    if (bone.isBone) bones[bone.name] = {bone};
  });
  if (!Object.keys(bones).length) return null;
  const rig = {bones, tmpEuler:new T.Euler(), tmpQuat:new T.Quaternion()};
  model.updateWorldMatrix(true,true);
  const inverse = model.getWorldQuaternion(new T.Quaternion()).invert();
  for (const joint of Object.values(rig.bones)) {
    joint.axes = joint.bone.getWorldQuaternion(new T.Quaternion()).premultiply(inverse);
    joint.fromRest = joint.bone.quaternion.clone().multiply(joint.axes.clone().invert());
  }
  rig.pose = (name,pitch,yaw=0,roll=0) => {
    const joint = rig.bones[name];
    if (!joint) return;
    rig.tmpEuler.set(pitch,yaw,roll,'YXZ');
    rig.tmpQuat.setFromEuler(rig.tmpEuler);
    joint.bone.quaternion.copy(joint.fromRest).multiply(rig.tmpQuat).multiply(joint.axes);
  };
  return rig;
}
