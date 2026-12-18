import * as T from 'three';

export function randomStream(seed) {
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}

// Batch repeated fittings by shape and finish. Each array holds a transform
// and optional tint, including non-uniformly scaled beams and fasteners.
export function fittings(scene,geometry,material,shadow=true) {
  const matrices=[], colors=[], obj=new T.Object3D();
  function add(x,y,z,w,h,d,rx=0,ry=0,rz=0,tint=0xffffff) {
    obj.position.set(x,y,z);
    obj.scale.set(w,h,d);
    obj.rotation.set(rx,ry,rz);
    obj.updateMatrix();
    matrices.push(obj.matrix.clone());
    colors.push(new T.Color(tint));
  }
  add.finish=()=>{
    if(!matrices.length) return;
    const batch=new T.InstancedMesh(geometry,material,matrices.length);
    matrices.forEach((m,i)=>{batch.setMatrixAt(i,m);batch.setColorAt(i,colors[i]);});
    batch.castShadow=shadow;
    batch.receiveShadow=true;
    scene.add(batch);
    return batch;
  };
  return add;
}
