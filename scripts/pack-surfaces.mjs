import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export async function packSurfaces(){
  await mkdir('public/assets/textures',{recursive:true});
  let bytes=0;
  for(const [id,quality] of Object.entries({
    'foundry-paving':87,'boiler-plate':86,'foundry-paving-2k':82,'boiler-plate-2k':82,'brickwork':80,'vault-enamel':88,dispensary_plaque:85,fixtures:78
  })){
    const image=sharp('art-source/textures/'+id+'.png');
    if(id==='fixtures')image.resize(960,640);
    if(id==='dispensary_plaque')image.resize({width:1280,withoutEnlargement:true});
    const info=await image.webp({quality,effort:6,smartSubsample:true})
      .toFile('public/assets/textures/'+id+'.webp');
    console.log(id,info.width,info.height,info.size);
    bytes+=info.size;
  }
  // One atlas for the instruments, fan inlays and stamped serial plate.
  const trim=await sharp('art-source/textures/meterwork.svg',{density:144})
    .resize(768,192).flatten({background:"#553823"}).webp({quality:87,effort:6,smartSubsample:true})
    .toFile('public/assets/textures/meterwork.webp');
  bytes+=trim.size;
  // Project icons in left-to-right cartridge order. Keep the original alpha
  // so each mark can be fitted onto its own enamel backing in the game.
  const icons=['opencode.ai.png','ampcode.com.svg','openclaw.ai.svg','pi.dev.svg',
    'hermes.png','orca.png','omp.svg'];
  const size=128;
  const badges=await Promise.all(icons.map(async(file,i)=>({
    input:await sharp('art-source/harnesses/'+file,{density:120})
      .resize(size,size).png().toBuffer(),
    left:i*size,top:0
  })));
  const strip=await sharp({create:{width:size*icons.length,height:size,channels:4,background:'#00000000'}})
    .composite(badges).webp({quality:89,effort:6,smartSubsample:true})
    .toFile('public/assets/textures/harnesses.webp');
  console.log('harnesses',strip.width,strip.height,strip.size);
  return bytes+strip.size;
}
if(import.meta.url===pathToFileURL(process.argv[1]).href) await packSurfaces();
