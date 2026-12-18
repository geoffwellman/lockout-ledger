import * as T from 'three';

// Mount in character-space units on the articulated chest.
export function badge(joint, x=-.115, y=.045, z=.171, yaw=-.63) {
  const canvas=document.createElement('canvas');
  canvas.width=192;
  canvas.height=96;
  const c=canvas.getContext('2d');
  c.fillStyle='#ac7443';
  c.fillRect(0,0,192,96);
  c.fillStyle='#10222e';
  c.fillRect(7,7,178,82);
  c.fillStyle='#57ffed';
  c.font='bold 82px monospace';
  c.fillText('403',21,77);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const tag=new T.Mesh(new T.PlaneGeometry(.21,.105),new T.MeshBasicMaterial({map}));
  const mount=new T.Group();
  mount.quaternion.copy(joint.axes).invert();
  mount.scale.setScalar(1/joint.bone.getWorldScale(new T.Vector3()).x);
  tag.position.set(x,y,z);
  tag.rotation.y=yaw;
  mount.add(tag);
  joint.bone.add(mount);
}
