import {packBoxer, packPetitioner} from './pack-boxer.mjs';
import {packSurfaces} from './pack-surfaces.mjs';
import {queueDetail} from './queue-detail.mjs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { writeFile, mkdir, stat, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder
});
const manifest = {models:{}};
let bytes = 0;
await mkdir('public/assets/models', {recursive:true});
await mkdir('public/assets/textures', {recursive:true});
// Tripo capped the empty bowl with a flat surface. Dish that surface down
// inside the original rim, preserving the chased brass UVs and outer shell.
function hollowBowl(doc) {
  const primitive=doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const pos=primitive.getAttribute('POSITION'), normals=primitive.getAttribute('NORMAL');
  const radius=.384, depth=.34;
  for(let i=0;i<pos.getCount();i++) {
    const [x,y,z]=pos.getElement(i,[]);
    const r=Math.hypot(x,z);
    if(y<.23 || r>=radius) continue;
    const u=r/radius;
    pos.setElement(i,[x,y-depth*(1-u**4),z]);
    const slope=4*depth*u**3/radius;
    const norm=Math.hypot(1,slope);
    const scale=-slope/(norm*(r || 1));
    normals.setElement(i,[x*scale,1/norm,z*scale]);
  }
}

for (const [id, size] of Object.entries({
  orphan_developer: 768, gaslamp_lantern: 512, rusty_403_ticket: 768,
  terms_optic: 512, register_case: 512, teleprinter: 768, petition_box: 512, brass_token_bowl: 768,
  ration_ladle: 256, pressure_dial: 256, air_register: 256
})) {
  const doc = await io.read('art-source/models/' + id + '.glb');
  if (id==='brass_token_bowl') hollowBowl(doc);
  await doc.transform(dedup(), prune(), textureCompress({
    encoder: sharp, targetFormat:'webp', resize:[size,size], quality:82
  }), meshopt({encoder:MeshoptEncoder, level:'medium'}));
  const path = '/assets/models/' + id + '.glb';
  await io.write('public' + path, doc);
  const result = await io.read('public' + path);
  if (result.getRoot().listSkins().length !== doc.getRoot().listSkins().length) throw Error(id);
  bytes += (await stat('public' + path)).size;
  manifest.models[id] = path;
}
// Keep the current performance rigs. The older source GLB has no finger joints.
manifest.models.ration_overseer='/assets/models/ration_overseer.glb';
manifest.models.revoked='/assets/models/revoked.glb';
for(const file of await readdir('public/assets/models')){
  if (/^queue_[a-z]+[.]glb$/.test(file)) manifest.models[file.slice(0,-4)]='/assets/models/'+file;
}
manifest.models.incognito_boxer=await packBoxer();
manifest.models.incognito_petitioner=await packPetitioner();
await writeFile('public/assets/models/manifest.json',JSON.stringify(manifest,null,2)+'\n');
bytes+=await packSurfaces();
bytes+=await queueDetail();
console.log('Loaded model and texture bytes',bytes);
if (bytes >= 5_000_000) throw Error('Art budget exceeded');
