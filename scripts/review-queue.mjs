// Package the same viewer and its reference art for review without a server.
import {build} from 'vite';
import {readFileSync,writeFileSync} from 'node:fs';
import sharp from 'sharp';
const result=await build({
  configFile:false,envDir:false,publicDir:false,
  build:{write:false,rollupOptions:{input:'scripts/queue-viewer.js'},modulePreload:false}
});
const js=result.output.find(chunk=>chunk.isEntry).code;
const models={},art={},voices={};
for(const id of JSON.parse(readFileSync('src/audio/queueTakes.json'))){
  voices[id]='data:audio/mpeg;base64,'+readFileSync('public/assets/audio/voices/'+id+'.mp3').toString('base64');
}
const manifest=JSON.parse(readFileSync('public/assets/models/manifest.json'));
for(const [id,path] of Object.entries(manifest.models)){
  if(id.startsWith('queue_')||id==='brass_token_bowl')
    models[id]='data:model/gltf-binary;base64,'+readFileSync('public'+path).toString('base64');
}
for(const name of ['foil','audio','patch','clerk','rack','audit']){
  const webp=await sharp('art-source/concepts/third-person-v3/queue/'+name+'.png')
    .resize({height:1080}).webp({quality:89}).toBuffer();
  art[name]='data:image/webp;base64,'+webp.toString('base64');
}
const html=readFileSync('Queue-Studio.html','utf8');
const inline='<script type="module">window.queueFiles='+JSON.stringify({models,art,voices})+';\n'+js.replaceAll('</script','<\\/script')+'</script>';
writeFileSync(process.argv[2]??'Queue-Offline.html',html.replace(
  '<script type="module" src="/scripts/queue-viewer.js"></script>',()=>inline));
