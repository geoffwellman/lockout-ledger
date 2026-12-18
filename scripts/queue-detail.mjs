import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';
import {writeFile} from 'node:fs/promises';

// Generate after compressing the model. The compressed file's vertex order
// must match the attributes shared by the two runtime geometries.
export async function queueDetail() {
  await Promise.all([MeshoptDecoder.ready,MeshoptSimplifier.ready]);
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({'meshopt.decoder':MeshoptDecoder});
  const doc=await io.read('public/assets/models/orphan_developer.glb');
  const primitive=doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const position=primitive.getAttribute('POSITION');
  if(position.getCount()>=65536)throw Error('Queue index buffer requires 16-bit indices');
  const vertices=new Float32Array(position.getCount()*3);
  const xyz=[];
  for(let i=0;i<position.getCount();i++)vertices.set(position.getElement(i,xyz),i*3);
  const indices=Uint32Array.from(primitive.getIndices().getArray());
  const [lod,error]=MeshoptSimplifier.simplify(indices,vertices,3,6200*3,.009,['RegularizeLight']);
  const compact=Uint16Array.from(lod);
  await writeFile('public/assets/models/queue-distant.bin',compact);
  console.log('Queue triangles',indices.length/3,'→',lod.length/3,'relative error',error);
  return compact.byteLength;
}
