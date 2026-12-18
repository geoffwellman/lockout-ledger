// Bundle the playable character as an offline turntable for movement review.
import {build} from 'vite';
import {readFileSync,writeFileSync} from 'node:fs';
const result=await build({
  configFile:false,envDir:false,publicDir:false,
  build:{write:false,rollupOptions:{input:'scripts/revoked-viewer.js'},modulePreload:false}
});
const js=result.output.find(chunk=>chunk.isEntry).code;
const files=['revoked','brass_token_bowl'].map(id=>'data:model/gltf-binary;base64,'+
  readFileSync('public/assets/models/'+id+'.glb').toString('base64'));
const template=readFileSync('Revoked-Studio.html','utf8');
const inline=`<script type="module">window.heroFiles=${JSON.stringify(files)};\n${js.replaceAll('</script','<\\/script')}</script>`;
writeFileSync(process.argv[2]??'Revoked-Offline.html',template.replace(
  '<script type="module" src="/scripts/revoked-viewer.js"></script>',()=>inline));
