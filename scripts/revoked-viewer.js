import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {WorkhouseAssets} from '../src/world/workhouseAssets.js';
import {cycleLength} from '../src/world/stride.js';
import {bindRevoked} from '../src/world/revoked.js';

const renderer=new T.WebGLRenderer({antialias:true});
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled=true;
document.body.append(renderer.domElement);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(31,1,.05,50);
scene.background=new T.Color(0x1b232d);
scene.fog=new T.Fog(0x1b232d,4.5,11);
camera.position.set(-1.45,1.32,3.95);
const controls=new OrbitControls(camera,renderer.domElement);
controls.target.set(0,.92,0);
controls.minDistance=.45;
controls.maxDistance=7;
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
Object.assign(lamp.shadow.camera,{top:2.8,bottom:-2.8,left:-2.8,right:2.8});
lamp.shadow.mapSize.set(2048,2048);
lamp.shadow.normalBias=.006;
key(0x9ddcff,3.7,-2,2,-2);
const ground=new T.Mesh(new T.PlaneGeometry(35,35),new T.MeshStandardMaterial({color:0x212934,roughness:.9}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;
scene.add(ground);
const assets=new WorkhouseAssets();
await Promise.all(['revoked','brass_token_bowl'].map(async(id,i)=>{
  const gltf=await assets.gltfLoader.loadAsync(window.heroFiles?.[i]??`/assets/models/${id}.glb`);
  gltf.scene.animations=gltf.animations;
  assets.models[id]=gltf.scene;
}));
const actor=bindRevoked({assets,lightMaterials(){}});
const rest=assets.instantiate('revoked',1.83,{alignBottom:true,rotY:-Math.PI/2});
rest.visible=false;
scene.add(actor.root,rest);
let reelTime=0,actionTime=0,plea=0,mode=0,paused=false,phase=0,time=0,last=0;
const buttons=[...document.querySelectorAll('button')];
const caption=document.querySelector('header p');
const instruction=caption.textContent;
buttons.forEach((button,i)=>button.onclick=()=>{
  if(i!==5 && mode===8){
    caption.textContent=instruction;
    camera.position.set(-1.45,1.32,3.95);
    controls.target.set(0,.92,0);
    controls.update();
    controls.enabled=true;
    if(i===4){mode=0;buttons[8].setAttribute('aria-pressed',false);buttons[0].setAttribute('aria-pressed',true);}
  }
  if(i===4){
    const v=camera.position.clone().sub(controls.target);
    camera.position.set(-v.x,v.y,-v.z).add(controls.target);controls.update();
  }else if(i===5){
    paused=!paused;button.textContent=paused?'Resume':'Pause';
  }else{
    if(paused){paused=false;buttons[5].textContent='Pause';}
    actionTime=0;reelTime=0;
    controls.enabled=i!==8;
    plea=0;mode=i;rest.visible=i===6;actor.root.visible=!rest.visible;
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
  }
});
// Render the same rig, cloth and grip as the hall. Cuts give each movement
// a distinct angle without spinning the viewer through a full revolution.
const reelDuration=19;
function reel(t){
  const {smoothstep,lerp}=T.MathUtils;
  const walk=smoothstep(t,.2,.68);
  const sprint=smoothstep(t,3.2,3.62);
  const stop=1-smoothstep(t,6.16,6.64);
  const duck=smoothstep(t,6.87,7.29)*(1-smoothstep(t,7.69,8.15));
  const offer=Math.max(0,t-8.58);
  const gait=walk*stop;
  const stride=t<3.4?t*3.55/2.22:3.4*3.55/2.22+(t-3.4)*6.4/3.02;
  if(t<11){
    actor.pose({phase:stride%1,gait,run:sprint*stop,duck,time:t,plea:offer});
  }else if(t<13.7){
    actor.pose({time:t,denial:t-11});
  }else if(t<16.75){
    actor.pose({phase:stride%1,gait:1,run:1,time:t,files:7,carry:1});
  }else{
    actor.pose({time:t,victory:t-16.75});
  }
  const low=t>=11?0:smoothstep(t,8.6,9.65);
  const azimuth=t>=16.75?-.69+.45*smoothstep(t,16.75,19) :
    t>=13.7?1.85-1.01*smoothstep(t,13.7,16.75) :
    t>=11?-1.32+.59*smoothstep(t,11,13.7) :
    t<3.4 ? -.46-.91*t/3.4 : t<6.5 ? -2.68+.88*(t-3.4)/3.1 :
    t<8.42 ? -1.18+.21*(t-6.5) : -1.03+.72*smoothstep(t,8.42,11.95);
  const radius=lerp(4.38,3.68,low);
  camera.position.set(radius*Math.sin(azimuth),lerp(1.29,1.02,low),radius*Math.cos(azimuth));
  camera.lookAt(0,lerp(.92,.735,low),0);
  renderer.render(scene,camera);
}
const query=new URLSearchParams(location.search);
if(query.has('reel'))buttons[8].click();
if(query.has('frames')){
  renderer.setPixelRatio(1);
  renderer.setSize(960,960);
  camera.aspect=1;
  camera.updateProjectionMatrix();
  window.renderReelFrame=t=>{
    reel(t);
    return renderer.domElement.toDataURL('image/jpeg',.95);
  };
  reel(0);
}else renderer.setAnimationLoop(now=>{
  const dt=paused?0:Math.min((now-last)*.001,.05);
  last=now;time+=dt;
  if(mode===8){
    reelTime=(reelTime+dt)%reelDuration;
    const title=reelTime<3.4?'Walk':reelTime<6.5?'Sprint':reelTime<8.42?'Duck under the beam':
      reelTime<11?'Offer the bowl':reelTime<13.7?'Suspension stands':
      reelTime<16.75?'Carry the evidence':'Access restored';
    if(caption.textContent!==title)caption.textContent=title;
    reel(reelTime);
    return;
  }
  actionTime+=dt;
  const run=Number(mode===2||mode===10);
  phase=(phase+dt*(run?6.4:3.55)/cycleLength(run,0))%1;
  if(mode===7)plea=Math.min(1.56,plea+dt);
  actor.pose({phase,gait:Number(mode===1||run),run,duck:Number(mode===3),time,plea,
    denial:mode===9?actionTime:-1,files:mode===10?7:0,carry:1,victory:mode===11?actionTime:-1});
  renderer.render(scene,camera);
});
