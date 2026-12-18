import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {WorkhouseAssets} from '../src/world/workhouseAssets.js';
import {cast,bindCast} from '../src/world/queueCast.js';
import {queueLine} from '../src/world/queueLines.js';
import {animateDeveloper} from '../src/world/queueActors.js';

const renderer=new T.WebGLRenderer({antialias:true});
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled=true;
document.body.append(renderer.domElement);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(31,1,.05,50);
scene.background=new T.Color(0x1b232d);
scene.fog=new T.Fog(0x1b232d,8,20);
const studio=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
scene.environment=pmrem.fromScene(studio,.04).texture;
scene.environmentIntensity=.44;
pmrem.dispose();studio.dispose();
camera.position.set(-1.45,1.32,3.95);
const controls=new OrbitControls(camera,renderer.domElement);
controls.target.set(0,.92,0);
controls.minDistance=.65;
controls.maxDistance=16;
controls.maxPolarAngle=Math.PI*.59;
controls.update();
function resize(){
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
}
addEventListener('resize',resize);resize();
scene.add(new T.HemisphereLight(0xd5ecff,0x897464,1.6));
function key(color,energy,x,y,z){
  const light=new T.DirectionalLight(color,energy);
  light.position.set(x,y,z);scene.add(light);return light;
}
const lamp=key(0xffe8d3,2.65,3,4,3);
lamp.castShadow=true;
Object.assign(lamp.shadow.camera,{top:2.8,bottom:-2.8,left:-4,right:4});
lamp.shadow.mapSize.set(2048,2048);
lamp.shadow.normalBias=.006;
key(0x9ddcff,3.7,-2,2,-2);
const ground=new T.Mesh(new T.PlaneGeometry(35,35),new T.MeshStandardMaterial({color:0x212934,roughness:.9}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;
scene.add(ground);
// Keep a broad contact shadow under each moving pair of boots.
const canvas=document.createElement('canvas');
canvas.width=canvas.height=128;
const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(64,64,0,64,64,64);
gradient.addColorStop(0,'rgba(0,0,0,.85)');
gradient.addColorStop(.52,'rgba(0,0,0,.42)');
gradient.addColorStop(1,'rgba(0,0,0,0)');
ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
const shadow=new T.Mesh(new T.PlaneGeometry(1.24,.81),
  new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}));
shadow.rotation.x=-Math.PI/2;
shadow.position.y=.002;
const assets=new WorkhouseAssets();
const {models}=window.queueFiles??await (await fetch('/assets/models/manifest.json')).json();
const names=['foil','audio','patch','clerk','rack','audit'];
const titles=['The Elder','Night Shift','Patch','The Clerk','The Carrier','The Auditor'];
const status=document.querySelector('p');
await Promise.all(['brass_token_bowl',...names.map(n=>'queue_'+n)].map(async id=>{
  if(!models[id])return;
  const gltf=await assets.gltfLoader.loadAsync(models[id]);
  assets.models[id]=gltf.scene;
  gltf.scene.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
}));
const actors=names.map((name,i)=>{
  const {height,motion}=cast[name],id='queue_'+name;
  const group=new T.Group(),bodyPivot=new T.Group();
  const model=assets.instantiate(id,height,{alignBottom:true,rotY:-Math.PI/2});
  const rig=bindCast(assets,model,name,height);
  const shade=shadow.clone();
  bodyPivot.add(model);group.add(bodyPivot,shade);scene.add(group);
  return {variant:motion,rig,shade,group,bodyPivot,height,phase:i*.93,pos:group.position,baseYaw:0};
});
let time=0,last=0,stamp=-20,union=-20,dancing=false,paused=false,selected=-1;
const art=document.querySelector('aside');
const toggle=document.querySelector('#actions button:last-child');
const portrait=document.querySelector('#portrait');
let compare=true,closeUp=false;
portrait.onclick=()=>{
  closeUp=!closeUp;
  portrait.textContent=closeUp?'Full body':'Close-up';
  arrange(selected);
};
toggle.onclick=()=>{
  compare=!compare;
  toggle.textContent=compare?'Hide art':'Show art';
  arrange(selected);
};
const voice=document.querySelector('#voice'),speaker=new Audio();
const hint='In-game rigs · Drag to orbit, scroll to zoom';
speaker.onended=()=>status.textContent=hint;
voice.onclick=()=>{
  const actor=actors[selected];
  const take=queueLine(cast[names[selected]].voice,false);
  actor.outburstAt=time;
  speaker.src=window.queueFiles?.voices?.[take.clip]??'/assets/audio/voices/'+take.clip+'.mp3';
  status.textContent=take.line;
  speaker.play().catch(()=>status.textContent=take.line);
};
const select=document.querySelector('#select');
function arrange(index){
  selected=index;
  const solo=index>=0;
  speaker.pause();
  voice.hidden=portrait.hidden=toggle.hidden=!solo;
  art.hidden=!solo||!compare;
  if(!art.hidden){
    const img=art.querySelector('img');
    img.src=window.queueFiles?.art[names[index]]??'/art-source/concepts/third-person-v3/queue/'+names[index]+'.png';
    img.alt=titles[index]+' model reference';
  }
  document.querySelector('h1').textContent=titles[index]??'The waiting list';
  status.textContent=hint;
  [...select.children].forEach((el,i)=>el.setAttribute('aria-pressed',i===index+1));
  const narrow=camera.aspect<1.1;
  actors.forEach((a,i)=>{
    a.group.visible=!solo||index===i;
    a.pos.set(solo?0:narrow?(i%3-1)*1.07:(i-2.5)*1.06,0,solo?0:narrow?(i<3?-.95:1.05):0);
  });
  const detail=solo&&closeUp;
  const depth=solo?(detail?Math.max(2.16,1.48/camera.aspect):5.55):Math.max(5.8,(narrow?7:12.6)/camera.aspect);
  const elevation=detail?actors[index].height*.788:.96;
  controls.maxDistance=Math.max(16,depth+1);
  const pan=art.hidden?0:.105*depth*camera.aspect;
  camera.position.set(solo?pan-depth*.15:0,detail?elevation+.09:solo?1.33:narrow?4:1.56,depth);
  controls.target.set(pan,elevation,0);controls.update();
}
['Lineup',...titles].forEach((label,i)=>{
  const button=document.createElement('button');button.textContent=label;
  button.onclick=()=>arrange(i-1);
  select.append(button);
});
arrange(-1);
addEventListener('resize',()=>arrange(selected));
const actions=document.querySelectorAll('#actions button');
actions[0].onclick=()=>stamp=time;
actions[1].onclick=()=>union=time;
actions[2].onclick=()=>actors.forEach(a=>{a.speaking=2;a.outburstAt=time;});
actions[3].onclick=()=>{dancing=!dancing;actions[3].textContent=dancing?'Stop dancing':'Dance';};
actions[4].onclick=()=>{paused=!paused;actions[4].textContent=paused?'Resume':'Pause';};
const player=new T.Vector3();
// A deterministic studio cut for local captures. Use the exact in-game
// carry poses and reactions, with one shot per character and a group finale.
if(new URLSearchParams(location.search).has('frames')){
  renderer.setPixelRatio(1);
  renderer.setSize(1440,810);
  camera.aspect=16/9;camera.updateProjectionMatrix();
  controls.enabled=false;
  // The voice reel leaves each performer enough time to finish a line.
  // Keep the original two-second silent cuts for the music reel.
  const spoken=new URLSearchParams(location.search).has('voices');
  const cut=spoken ? 3.5 : 2;
  const finale=cut*actors.length;
  window.renderCastFrame=t=>{
    const index=Math.floor(t/cut),solo=index<actors.length;
    const u=t%cut/cut,focus=actors[index];
    for(const [i,a] of actors.entries()){
      a.group.visible=!solo||i===index;
      a.pos.set(solo?0:(i-2.5)*.99,0,0);
      if(spoken){
        a.speaking=i===index ? Math.max(0,cut*(1-u)-.28) : 0;
        a.outburstAt=i===index ? index*cut : -10;
      }
      a.rally=t>finale+1.55+i*.095;
      player.copy(a.pos);player.z+=solo?2.3:5.7;player.x=(u-.5)*1.2;
      animateDeveloper(a,1/24,t,player,t-finale-.33+.49,null,false);
    }
    if(solo){
      const sign=index%2?1:-1;
      const yaw=sign*(.54-.79*u),depth=2.9-.39*u;
      const y=focus.height*(.713+.043*u)-(index===4?.064:0);
      camera.position.set(depth*Math.sin(yaw),y+.19,depth*Math.cos(yaw));
      camera.lookAt(0,y,.14);
    }else{
      camera.position.set(.3*(t-finale-2),1.45,7.36-.16*(t-finale));
      camera.lookAt(0,.99,0);
    }
    renderer.render(scene,camera);
    return renderer.domElement.toDataURL('image/jpeg',.95);
  };
}else renderer.setAnimationLoop(now=>{
  const dt=paused?0:Math.min(.06,(now-last)/1000);
  last=now;time+=dt;
  for(const [i,a] of actors.entries()){
    if(!a.group.visible)continue;
    const age=time-union-i*.095;
    a.rally=age>0&&age<4;
    player.copy(a.pos);player.z+=selected<0?5.6:2;
    animateDeveloper(a,dt,time,player,time-stamp+.47,dancing?time*2:null,false);
  }
  renderer.render(scene,camera);
});
