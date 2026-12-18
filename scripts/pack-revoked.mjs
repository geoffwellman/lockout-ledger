// Local reduction only. Keep the original Tripo export outside the web root.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { stat } from 'node:fs/promises';

const source=process.argv[2];
if(!source) throw Error('Usage: node scripts/pack-revoked.mjs path/to/revoked-locomotion/model.glb');
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder':MeshoptEncoder, 'meshopt.decoder':MeshoptDecoder
});
function triangles(doc) {
  return doc.getRoot().listMeshes().flatMap(m=>m.listPrimitives())
    .reduce((n,p)=>n+(p.getIndices()??p.getAttribute('POSITION')).getCount()/3,0);
}
const doc=await io.read(source), faces=triangles(doc);
const names=doc.getRoot().listAnimations().map(c=>c.getName());
if(!doc.getRoot().listSkins().length||!['walk','idle','run'].every(s=>names.includes(s)))
  throw Error('Use the final animated GLB containing the Mixamo rig and all three clips.');
console.log('Master',faces,'triangles',doc.getRoot().listTextures().map(t=>t.getSize()));
await doc.transform(dedup(),prune(),weld(),
  simplify({simplifier:MeshoptSimplifier,ratio:Math.min(1,42000/faces),error:.008}),
  textureCompress({encoder:sharp,targetFormat:'webp',resize:[2048,2048],quality:87}),
  meshopt({encoder:MeshoptEncoder,level:'medium'}));
const path=process.argv[3]??'public/assets/models/revoked.glb';
await io.write(path,doc);
const packed=await io.read(path);
console.log('Game',triangles(packed),'triangles',(await stat(path)).size,'bytes');
