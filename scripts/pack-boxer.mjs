import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { addBoxerClips } from './boxer-clips.mjs';

// Both outfits are loaded on demand, outside the initial hall preload.
async function packCharacter(id,animate) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder
  });
  const doc = await io.read('art-source/models/'+id+'.glb');
  animate?.(doc);
  await doc.transform(dedup(), prune(), textureCompress({
    encoder:sharp, targetFormat:'webp', resize:[1024,1024], quality:86
  }), meshopt({encoder:MeshoptEncoder,level:'medium'}));
  const path='/assets/models/'+id+'.glb';
  await io.write('public'+path,doc);
  const packed=(await io.read('public'+path)).getRoot();
  if (!packed.listSkins().length || (animate && !packed.listAnimations().length)) throw Error('Missing rig or clips for '+id);
  console.log(id,(await stat('public'+path)).size,'bytes,',packed.listAnimations().map(a=>a.getName()).join(', '));
  return path;
}

export const packBoxer=()=>packCharacter('incognito_boxer',addBoxerClips);
export const packPetitioner=()=>packCharacter('incognito_petitioner');

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--petitioner")) await packPetitioner();
  else await packBoxer();
}
