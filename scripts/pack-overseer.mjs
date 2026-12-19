// node scripts/pack-overseer.mjs path/to/rigged/model.glb
// Map the Mixamo rest pose onto the hall's clockwork controls. Both gate
// sentries reuse this mesh and the old set of joint names.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {dedup,meshopt,prune,simplify,textureCompress,weld} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import {stat} from 'node:fs/promises';

const source=process.argv[2];
if(!source)throw Error('Expected a Mixamo Overseer GLB');
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder
});
const doc=await io.read(source),root=doc.getRoot();
const joints=root.listSkins()[0].listJoints();
const remap={Spine:'Waist',Spine1:'Spine01',Spine2:'Spine02',Neck:'NeckTwist01'};
for(const joint of joints){
  const raw=joint.getName().replace(/^mixamorig:?/,'');
  const name=raw.replace('Right','R_').replace('Left','L_')
    .replace('_Arm','_Upperarm').replace('_ForeArm','_Forearm').replace('_Shoulder','_Clavicle');
  joint.setName(remap[name]??name);
}
const primitive=root.listMeshes()[0].listPrimitives()[0];
const pos=primitive.getAttribute('POSITION'),bones=primitive.getAttribute('JOINTS_0');
const weights=primitive.getAttribute('WEIGHTS_0'),v=[],b=[],w=[];
// The model faces +X. Fingers in the A pose lie outside the coat. Remove
// finger influences on the coat tails so the stamp cannot pull them apart.
const pelvis=joints.findIndex(j=>j.getName()==='Hips');
if(pelvis<0||!joints.some(j=>j.getName()==='R_Hand'))throw Error('Unexpected skeleton');
for(let i=0;i<pos.getCount();i++){
  pos.getElement(i,v);
  // Follow the flared silhouette down from the waist. A fixed cutoff
  // catches the cuff at elbow height and misses the widest part of the hem.
  const edge=Math.min(.219,Math.max(.162,.302-.294*v[1]));
  if(v[1]>.61||Math.abs(v[2])>edge)continue;
  // The upper thighs stay bolted to the dais. Pin the lower plates too,
  // blending into the original torso weights across the waist.
  if(v[1]<.48){
    bones.setElement(i,[pelvis,0,0,0]);
    weights.setElement(i,[1,0,0,0]);
    continue;
  }
  bones.getElement(i,b);weights.getElement(i,w);
  let removed=0;
  for(let n=0;n<4;n++){
    if(!/Hand|Forearm|Upperarm|Clavicle/.test(joints[b[n]].getName()))continue;
    removed+=w[n];w[n]=0;
  }
  if(!removed)continue;
  const total=w.reduce((a,b)=>a+b,0);
  if(total>.001)weights.setElement(i,w.map(t=>t/total));
  else{
    bones.setElement(i,[pelvis,0,0,0]);
    weights.setElement(i,[1,0,0,0]);
  }
}
const count=primitive.getIndices().getCount()/3;
await doc.transform(dedup(),prune(),weld(),
  simplify({simplifier:MeshoptSimplifier,ratio:Math.min(1,47000/count),error:.006}),
  textureCompress({encoder:sharp,targetFormat:'webp',resize:[2048,2048],quality:88,slots:/^baseColorTexture$/}),
  textureCompress({encoder:sharp,targetFormat:'webp',resize:[1024,1024],quality:81,slots:/^(?!baseColorTexture)/}),
  meshopt({encoder:MeshoptEncoder,level:'medium'}));
const target='public/assets/models/ration_overseer.glb';
await io.write(target,doc);
console.log('Overseer',count,'→',root.listMeshes()[0].listPrimitives()[0].getIndices().getCount()/3,'faces,',(await stat(target)).size,'bytes');
