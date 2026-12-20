import {MathUtils} from 'three';
const {smoothstep,lerp}=MathUtils;

// The floor capsule stays where the appeal was filed. Only the rendered
// actor crosses the threshold. Returning from the dossier restores control.
export function curtainCall(world,time){
  const {verdict:v,thirdPerson:hero,camera,playerPos:p}=world;
  if(!v.kind||world.reducedMotion)return;
  const denied=v.kind==='denied',march=v.march>=0 && v.escape<0;
  const t=v.elapsed;
  if(denied && t<.91)return;
  if(!denied && !march && v.escape<0)return;
  const narrow=camera.aspect<.85;
  world.bowlRig.visible=false;
  world.bowlFill.intensity=0;
  if(hero.root)hero.root.visible=!march || v.kind==='walkout';
  camera.fov=narrow?69:53;
  if(v.kind==='walkout' && march){
    // Pull back ahead of the picket line, then cut behind it at the exit.
    const z=4.1+2.65*t;
    camera.position.set(1.12*Math.sin(t*.91),2.74-.31*t,z+(narrow?6.1:4.55));
    camera.lookAt(0,1.24,z-.32);
    if(hero.root){
      hero.root.position.set(0,0,z);
      hero.root.rotation.y=0;
      hero.pose({time,gait:1,phase:(t*2.65/2.22)%1,pitch:.06});
    }
  }else if(denied){
    // Buckle under the last ruling. Keep the clerk in shot above the
    // petitioner's shoulder as the camera drops with the trailing knee.
    const u=smoothstep(t,.91,3.7),sag=smoothstep(t,1,2.08);
    const yaw=Math.atan2(p.x,p.z+17.4);
    camera.position.set(p.x+(narrow ? .68 : 1.75)-.56*u,1.17-.76*u,p.z+3.25-.61*u);
    camera.lookAt(p.x,1.85-.46*u,p.z-.55);
    if(hero.root){
      hero.root.position.set(p.x,0,p.z);
      hero.root.rotation.y=yaw+Math.PI;
      hero.pose({time,duck:.93*sag,hit:.61*Math.sin(Math.PI*sag),denial:t-.93,files:7,carry:1,pitch:-.76*sag});
    }
  }else if(march){
    // Track backwards ahead of the first wave.
    const u=smoothstep(v.march,0,2.96);
    camera.position.set(.54-.94*u,1.1+.78*u,-10.22-5.1*u);
    camera.lookAt(0,1.22,camera.position.z+6.4);
  }else{
    const age=v.escape,run=Math.max(0,age-.68),travel=run*3.24;
    const u=smoothstep(age,0,3.22);
    camera.position.set(v.kind==='walkout' ? 0 : lerp(-1.2,.16,u),lerp(1.26,1.64,u),lerp(52.5,62.3,u));
    camera.lookAt(0,lerp(3.19,1.38,u),66);
    if(hero.root){
      hero.root.position.set(0,0,58.85+travel);
      hero.root.rotation.y=0;
      hero.pose({time,gait:smoothstep(run,0,.18),phase:(travel/2.22)%1,pitch:.05});
    }
  }
  camera.updateProjectionMatrix();
}
