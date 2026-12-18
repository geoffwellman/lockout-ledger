// node scripts/pack-queue.mjs patch path/to/rigged/model.glb
// Keep the high-resolution rig offline. The distant skin only needs a second
// index buffer and uses the same vertex data, texture maps and skeleton.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';

const [id,source]=process.argv.slice(2);
if (!source || !/^(foil|patch|clerk|rack|audio|audit)$/.test(id)) throw Error('Expected cast name and rigged GLB');
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder':MeshoptEncoder, 'meshopt.decoder':MeshoptDecoder
});
const doc=await io.read(source);
const root=doc.getRoot();
if(!root.listSkins().length || !root.listNodes().some(n=>n.getName().replace(':','')==='mixamorigHips'))
  throw Error('Missing Mixamo rig');
for(const clip of root.listAnimations())clip.dispose();
const prims=root.listMeshes().flatMap(m=>m.listPrimitives());
if(prims.length!==1)throw Error('Expected a single skinned primitive');
// In these two A poses the hands are well outside the lap. The auto-rigger
// assigned finger weights to the inside of the split coat and the ragged hem.
// Remove those influences before simplification, retaining the leg/hip blend.
if(id==='audit'||id==='foil'){
  const names=root.listSkins()[0].listJoints().map(b=>b.getName());
  const pos=prims[0].getAttribute('POSITION'),joints=prims[0].getAttribute('JOINTS_0');
  const weights=prims[0].getAttribute('WEIGHTS_0'),point=[],indices=[],blend=[];
  const min=pos.getMin([])[1],height=pos.getMax([])[1]-min;
  let count=0;
  for(let i=0;i<pos.getCount();i++){
    pos.getElement(i,point);
    if(Math.abs(point[2])>.2*height||point[1]>min+.55*height)continue;
    joints.getElement(i,indices);
    weights.getElement(i,blend);
    let removed=0;
    for(let k=0;k<4;k++){
      if(!names[indices[k]].includes('Hand'))continue;
      removed+=blend[k];blend[k]=0;
    }
    if(!removed)continue;
    const sum=blend.reduce((a,b)=>a+b,0);
    if(sum<.0001)throw Error('No remaining garment weights');
    weights.setElement(i,blend.map(w=>w/sum));
    count++;
  }
  console.log('Corrected garment weights',count);
}
const faces=prims[0].getIndices().getCount()/3;
await doc.transform(dedup(),prune(),weld(),
  simplify({simplifier:MeshoptSimplifier,ratio:Math.min(1,20500/faces),error:.012}),
  textureCompress({encoder:sharp,targetFormat:'webp',resize:[1536,1536],quality:84,slots:/^baseColorTexture$/}),
  textureCompress({encoder:sharp,targetFormat:'webp',resize:[768,768],quality:76,slots:/^(?!baseColorTexture)/}),
  meshopt({encoder:MeshoptEncoder,level:'medium'}));
const packed=await io.writeBinary(doc);
// Obtain positions after vertex reordering, including Meshopt quantization.
const skin=(await io.readBinary(packed)).getRoot().listMeshes()[0].listPrimitives()[0];
const pos=skin.getAttribute('POSITION'), xyz=[], verts=new Float32Array(pos.getCount()*3);
if(pos.getCount()>65535) throw Error('Too many vertices for distant skin');
for(let i=0;i<pos.getCount();i++)verts.set(pos.getElement(i,xyz),i*3);
const near=Uint32Array.from(skin.getIndices().getArray());
const [far]=MeshoptSimplifier.simplify(near,verts,3,4200*3,.02,['RegularizeLight']);
const key='queue_'+id, file='/assets/models/'+key+'.glb';
await writeFile('public'+file,packed);
const path='public/assets/models/manifest.json';
const manifest=JSON.parse(await readFile(path,'utf8'));
manifest.models[key]=file;
const indices=Buffer.from(Uint16Array.from(far).buffer);
await writeFile('public'+file.replace('.glb','.bin'),indices);
await writeFile(path,JSON.stringify(manifest,null,2)+'\n');
console.log(key,faces,'→',near.length/3,'near',far.length/3,'far',packed.length+indices.length,'bytes');
