import {playerSkin} from './playerSkin.js';
import { characterClips, swingClips } from './characterClips.js';
import { evidenceFile } from './evidenceFile.js';
import { offerBowl } from './offer.js';
import * as T from 'three';
import { cycleLength, stance } from './stride.js';
import { mantle } from './revokedMantle.js';

const {smoothstep,clamp,lerp}=T.MathUtils;

// Control points in metres drive the grip and ground contacts on top of
// the imported skeleton. The soles are at zero, with the mask facing +Z.
export function bindRevoked(world){
  const src=world.assets.instantiate('revoked',1.83,{alignBottom:true,rotY:-Math.PI/2});
  if(!src)return null;
  src.updateMatrixWorld(true);
  const root=new T.Group();
  if(!src.getObjectByName("mixamorigHips"))return null;
  const skin=playerSkin(src,world.assets.models.revoked.animations);
  root.add(src);
  root.name='The Revoked';
  function joint(name,parent,x,y,z){
    const b=new T.Group();
    b.name=name;b.position.set(x,y,z);
    parent.add(b);
    return b;
  }
  const hips=joint('Hips',root,0,.945,0);
  const spine=joint('Spine',hips,0,.091,0);
  const head=joint('Head',spine,0,.505,0);
  const limbs=[-1,1].map(s=>{
    const side=s<0?'R_':'L_';
    const arm=joint(side+'Upperarm',spine,s*.178,.411,0);
    const fore=joint(side+'Forearm',arm,s*.147,-.208,0);
    return {s,arm,fore};
  });

  src.traverse(obj=>{
    if(!obj.isMesh)return;
    obj.castShadow=obj.receiveShadow=true;
    obj.material=obj.material.clone();
    obj.material.envMapIntensity=.48;
  });
  // The visor and rear indicator share a cool, self-lit strip.
  const strip=new T.MeshBasicMaterial({color:0x71f6ff,toneMapped:false});
  const hardware=new T.MeshStandardMaterial({color:0x8a724d,metalness:.68,roughness:.45});
  function fitting(parent,geo,material,x,y,z){
    const m=new T.Mesh(geo,material);
    m.position.set(x,y,z);
    parent.add(m);
    return m;
  }
  fitting(head,new T.BoxGeometry(.053,.005,.006),strip,0,.131,.105);
  fitting(head,new T.BoxGeometry(.071,.022,.012),hardware,0,.064,-.124);
  fitting(head,new T.BoxGeometry(.052,.006,.003),strip,0,.064,-.131);
  const helmet=new T.Group();
  head.add(helmet);
  for(const detail of head.children.slice())if(detail!==helmet)helmet.add(detail);
  skin.mount(helmet,'Head');
  const cloth=mantle(root);
  const bowl=world.assets.instantiate('brass_token_bowl',.208);
  const rewards=new T.Group();
  if(bowl){
    const facet=new T.OctahedronGeometry(.025);
    for(const [index,color] of [0x38bdf8,0xfbbf24,0xc084fc].entries()){
      const token=new T.Mesh(facet,new T.MeshStandardMaterial({
        color,emissive:color,emissiveIntensity:2,roughness:.17
      }));
      token.position.set((index-1)*.048,index===1 ? .057 : .041,index===1?-.02:.023);
      rewards.add(token);
    }
    bowl.add(rewards);
    bowl.position.set(-.169,-.113,.176);
    hips.add(bowl);
    const loop=fitting(hips,new T.TorusGeometry(.021,.003,6,16),hardware,-.159,-.001,.099);
    loop.rotation.y=-.7;
    const strap=fitting(hips,new T.BoxGeometry(.023,.11,.009),
      new T.MeshStandardMaterial({color:0x39251b,roughness:.83}),-.157,.025,.079);
    strap.rotation.x=-.3;
    strap.rotation.y=-.64;
    fitting(hips,new T.TorusGeometry(.026,.003,6,16),hardware,-.161,-.039,.102).rotation.y=.72;
  }
  // A short pendulum on the belt. Cut its momentum on camera jumps and
  // hand over to the two-handed bowl solver as soon as a plea begins.
  let lastTime=-1,angleZ=0,angularSpeed=0;
  const offer=offerBowl(bowl,spine,limbs);
  const showFile=evidenceFile(limbs[1].fore);
  const reaction=characterClips(),swingFoot=swingClips();
  world.lightMaterials(root);
  return {root,pose(state){
    const {phase=0,gait=0,run=0,pitch=0,time=0,reduced=false,turn=0,
      tail=gait*(.62+.38*run),plea=0,hit=0,files=0}=state;
    const {plant=0,plantLeg=1,interest=0,interact=0}=state;
    let duck=state.duck??0;
    const {slump,look,glance,cheer,nod,carry}=reaction(state,time,gait,reduced,plea,hit);
    duck*=1-smoothstep(plea,0,.41);
    const kneel=smoothstep(plea,.13,.86);
    const raise=smoothstep(plea,.57,1.22);
    const bow=Math.sin(Math.PI*kneel);
    const angle=phase*2*Math.PI;
    const {strafe=0,forward=1,catchGrip=0,handover=0}=state;
    const swing=Math.cos(angle-.21)*gait*forward;
    const weight=(1-gait)*Math.sin(time*1.05)*(reduced?0:.023);
    const breath=reduced?0:Math.sin(time*2.36)*(1-gait);
    const twist=-.22*strafe*gait+.14*swing+.27*turn+.18*interest+.24*interact;
    const lean=(.078+.122*run)*gait+.46*duck+.012*breath+.24*bow+.08*kneel-.31*hit+.225*slump-.076*cheer+.16*interact+.12*plant+.09*raise;
    const contact=stance(run,duck);
    const cycle=cycleLength(run,duck);
    const reach=cycle*contact*.5*gait;
    // Both legs are .812 m long. Lower the pelvis at heel strike and
    // toe-off so a flat boot never has to reach past a straight knee.
    const load=Math.cos(2*angle+.98);
    hips.position.y=.937-.387*duck-(.043+(reduced?0:.038*load))*gait;
    hips.position.y=lerp(hips.position.y,.501,kneel);
    hips.position.y-=.106*hit+.055*slump+.066*plant+.036*interact;
    for(const limb of limbs){
      const t=(phase+(limb.s<0 ? .5 : 0))%1;
      limb.air=clamp((t-contact)/(1-contact),0,1);
      if(t<contact){
        limb.z=reach*(1-2*t/contact);
        limb.lift=limb.roll=0;
      }else{
        swingFoot(limb,(t-contact)/(1-contact),run,reach,gait,duck);
      }
      // Solve in body space. The leading boot opens out and the
      // trailing boot closes the gap without crossing through its mate.
      limb.x=limb.s*Math.max(-.099,limb.s*limb.z*strafe);
      limb.z*=forward;
      limb.roll*=forward;
      // Anchor the stance boot in the hall as the hips rotate over it.
      // Release before toe-off and abandon the anchor after a camera cut,
      // collision correction or reversal that would overextend the knee.
      if (state.grounded && t<contact && !hit && !kneel) {
        const c=Math.cos(root.rotation.y),s=Math.sin(root.rotation.y);
        const {x,z}=root.position, hip=limb.s*.14;
        if (!limb.fixed || t<limb.fixedPhase || time-limb.fixedTime>.1) {
          limb.fixedX=x+(limb.x+hip)*c+limb.z*s;
          limb.fixedZ=z-(limb.x+hip)*s+limb.z*c;
        }
        const dx=limb.fixedX-x,dz=limb.fixedZ-z;
        const u=c*dx-s*dz-hip,v=s*dx+c*dz;
        const lock=(1-smoothstep(Math.hypot(u,v),.34,.45))*(1-smoothstep(t/contact,.73,1));
        limb.x=lerp(limb.x,limb.s*Math.max(-.099,limb.s*u),lock);
        limb.z=lerp(limb.z,v,lock);
        limb.fixed=true;
        limb.fixedPhase=t;
        limb.fixedTime=time;
      } else limb.fixed=false;
      if(world.vipCarpetGroup?.visible){
        const x=limb.x+limb.s*.14, yaw=root.rotation.y;
        const px=root.position.x+x*Math.cos(yaw)+limb.z*Math.sin(yaw);
        const pz=root.position.z-x*Math.sin(yaw)+limb.z*Math.cos(yaw);
        limb.lift+=.04*(1-smoothstep(Math.abs(px),1.32,1.44))*(1-smoothstep(pz,55.94,56.06));
      }
      // The right knee settles onto the paving. The leading foot
      // stays flat and the trailing boot rolls onto the toe.
      limb.z=lerp(limb.z,limb.s<0 ? -.407 : .375,kneel);
      if(limb.s<0){limb.lift+=.072*kneel;limb.roll+=.72*kneel;}
      limb.z+=limb.s*(.18*hit+plantLeg*.13*plant);
      if(!limb.fixed && limb.s*turn<0)limb.lift+=.047*Math.abs(turn)*gait;
      if(limb.s>0)limb.lift+=.082*hit;
      const maxHeight=.133+limb.lift+Math.sqrt(Math.max(.01,.812**2-limb.z**2-limb.x**2));
      hips.position.y=Math.min(hips.position.y,maxHeight-.002);
    }
    // Weight shift belongs to the torso. Translating the hip root would
    // also drag a planted foot sideways.
    spine.rotation.set(lean,twist,-.046*Math.sin(angle)*gait-.135*turn-.09*strafe*gait+weight-.044*carry);
    head.rotation.set(-lean-.45*pitch-.016*breath+.22*bow-.25*raise-.18*hit+.39*slump-.28*look+nod,
      -twist+.63*turn+glance+.91*interest,.044*turn-.52*weight);
    for(const {s,arm,fore} of limbs){
      arm.rotation.set(-lean+.115+s*swing*(.46+.33*run)+.012*breath-.5*hit,0,-s*(.442-.068*duck-.55*hit),'XYZ');
      fore.rotation.x=-.21-(.36+.56*run)*gait-.45*duck;
      arm.rotation.x+=.12*slump-.14*look;
      fore.rotation.x-=.13*look;
      if(s>0){
        // Keep the folder outside the swinging knee and clear of the bowl.
        arm.rotation.x=lerp(arm.rotation.x,-lean+.14+.19*swing,Math.max(carry,handover));
        arm.rotation.z+=.18*carry;
        arm.rotation.x-=.87*handover+.59*catchGrip;
        fore.rotation.x=lerp(fore.rotation.x,-.29-.37*gait,carry);
      }
      if(s<0){
        arm.rotation.x-=interact*1.12;
        arm.rotation.z-=interact*.18;
        fore.rotation.x-=interact*.46;
      }
      arm.rotation.x-=cheer*(s>0?1.38:.9);
      arm.rotation.z+=s*cheer*(s>0 ? .86 : .49);
      fore.rotation.x-=cheer*(s>0 ? .94 : .72);
    }
    const elapsed=time-lastTime;
    if(reduced||lastTime<0||elapsed>.2||elapsed<0||plea>0)angleZ=angularSpeed=0;
    else {
      const steps=Math.max(1,Math.ceil(elapsed*100)),h=elapsed/steps;
      for(let i=0;i<steps;i++){
        angularSpeed+=h*(96*(.2*swing+.29*turn-.18*plant-angleZ)-10*angularSpeed);
        angleZ=clamp(angleZ+angularSpeed*h,-.48,.48);
      }
    }
    lastTime=time;
    if(bowl)bowl.rotation.set(.18*gait*Math.sin(angle)+.24*plant,.18*turn,.18+angleZ);
    rewards.visible=state.victory>=0;
    if(rewards.visible)rewards.rotation.y=reduced?0:time*.55;
    showFile(files,Math.max(carry,handover),reduced?0:gait*Math.sin(angle*2));
    offer(plea,reduced?0:angleZ);
    skin.apply(state,hips,spine,head,limbs,slump,carry,cheer);
    cloth(reduced?0:tail,time,Math.max(duck,kneel),hips,spine,reduced?0:turn,reduced,strafe*gait,plant,hit);
  }};
}
