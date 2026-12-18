import * as T from 'three';
import { hatchFace, enamelSign, shaftLining } from './hatchFinish.js';
import { fittings } from './foundry.js';

const x=-1.66,z=62.25,r=1.05;
const {smoothstep,damp,lerp}=T.MathUtils;

export const hatchOpening={x,z,r};

export function buildTrapdoor(world){
  const root=new T.Group();
  root.position.set(x,0,z);
  world.scene.add(root);
  const {brass,iron,warning}=world.finishes;
  const bars=(group,material)=>fittings(group,new T.BoxGeometry(),material,false);
  const rails=bars(root,brass), backing=bars(root,iron);
  const shaft=shaftLining(root,world,r);
  const hinge=fittings(root,new T.CylinderGeometry(1,1,1,16),world.finishes.engraved,false);
  for(const s of [-1,1]){
    rails(s*(r+.08),.04,0,.16,.09,2.34);
    rails(0,.04,s*(r+.06),2.1,.09,.12);
    hinge(s*.66,.135,r,.086,.53,.086,0,0,Math.PI/2);
    for(const side of [-1,1])hinge(s*.66+.21*side,.135,r,.1,.048,.1,0,0,Math.PI/2);
    for(let i=-3;i<=3;i++)hinge(s*(r+.08),.089,i*.33,.034,.023,.034);
  }
  const lid=new T.Group();
  root.add(lid);
  lid.position.set(0,.12,r);
  const plate=bars(lid,iron),trim=bars(lid,brass),stripes=bars(lid,warning);
  plate(0,0,-r,2*r,.14,2*r);
  for(const s of [-1,1]){
    trim(s*.97,0,-r,.085,.2,2.06);
    trim(0,0,-r+s*.97,2,.2,.095);
    stripes(0,.078,-r+s*.78,1.84,.023,.18);
  }
  const image=world.assets.textures.wallIron?.image;
  const top=new T.Mesh(new T.PlaneGeometry(1.84,1.37),hatchFace(image));
  top.rotation.set(-Math.PI/2,0,Math.PI);
  top.position.set(0,.072,-r);
  lid.add(top);
  const handle=new T.Mesh(new T.TorusGeometry(.16,.036,10,36),brass);
  handle.position.set(0,.123,-1.52);
  handle.rotation.x=Math.PI/2;
  lid.add(handle);
  trim(0,.12,-1.38,.129,.1,.099);
  plate(0,.08,-1.38,.31,.026,.15);
  const studs=fittings(lid,new T.CylinderGeometry(1,1,1,6),brass,false);
  for(const s of [-1,1]){
    for(let i=-3;i<=3;i++)studs(s*.97,.104,i*.305-r,.028,.028,.028);
    studs(s*.116,.104,-1.38,.018,.025,.018);
    trim(s*.88,-.093,-r,.042,.07,1.05);
    trim(0,-.093,-r+s*.507,1.8,.07,.037);
    stripes(0,-.083,-r+s*.807,1.84,.025,.15);
    for(const side of [-1,1]){
      studs(s*.792,-.145,-r+side*.43,.033,.046,.033);
      trim(s*.694,-.098,-r+side*.653,.072,.07,.25);
    }
  }
  const sign=new T.Mesh(new T.PlaneGeometry(1.72,.994),enamelSign(image));
  sign.position.set(0,-.12,-r);
  sign.rotation.set(Math.PI/2,0,Math.PI);
  lid.add(sign);
  // A thin conduit runs from the rim to a recessed switch on the guard's plinth.
  // Facing the rear gate, the guard on the player's right is on negative X.
  const switchX=-3.45, switchZ=62.94;
  const sx=switchX-x, sz=switchZ-z;
  const light=new T.MeshBasicMaterial({color:0x715a90});
  const wire=bars(root,light);
  rails(sx,.24,sz,.58,.32,.10);
  backing(sx,.24,sz-.06,.5,.24,.05);
  wire(sx,.13,sz-.1,.044,.23,.044);
  wire(sx,.042,(sz-.1)/2,.044,.044,sz-.1);
  wire((sx-r)/2,.042,0,-sx-r,.044,.044);
  const lever=new T.Group();
  lever.position.set(sx,.24,sz-.11);
  root.add(lever);
  const arm=bars(lever,brass),tip=bars(lever,light);
  arm(.09,0,0,.22,.062,.074);
  tip(.18,0,-.035,.085,.15,.11);
  for(const parts of [rails,backing,hinge,plate,trim,stripes,studs,wire,arm,tip])parts.finish();

  let inspected=false, released=false, open=0, elapsed=0, enter=null;
  const distance=()=>Math.hypot(world.playerPos.x-x,world.playerPos.z-z);
  const bySwitch=()=>Math.hypot(world.playerPos.x-switchX,world.playerPos.z-switchZ)<3.35;
  return {
    get near(){return world.stationsOpen && (distance()<5.4 || bySwitch());},
    get descending(){return Boolean(enter);},
    action(crouching){
      if(released)return open>.94 ? 'enter' : 'opening';
      if(crouching && bySwitch())return 'pull';
      if(!inspected)return 'inspect';
      return bySwitch() ? 'duck' : 'follow';
    },
    interact(crouching,done){
      if(!this.near || enter)return;
      const action=this.action(crouching);
      if(action==='opening')return;
      if(action==='pull'){
        released=true;
        shaft.visible=true;
        light.color.setHex(0x64ffdb);
        world.audio.playIronDoorUnbolt();
        return;
      }
      if(action!=='enter'){
        inspected=true;
        light.color.setHex(0xc59aff);
        world.audio.playUiBrassClick();
        return;
      }
      world.audio.playPneumaticWhoosh();
      if(world.reducedMotion){done();return;}
      elapsed=0;
      enter=done;
    },
    frame(dt,moving){
      root.visible=world.playerPos.z>28 || world.verdict.escape>=0;
      if(!root.visible)return;
      // Once deliberately unlatched, the shaft stays available for this run.
      if(released && open<1){
        open=world.reducedMotion ? 1 : damp(open,1,4.5,dt);
        if(open>.999)open=1;
        // Follow the wire back to the lid while the bolt slides. Leave the
        // player's heading alone if they're walking or use reduced motion.
        if(!moving && open<.94){
          const target=Math.atan2(world.playerPos.x-x,world.playerPos.z-z);
          const delta=target-world.yaw;
          world.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-6*dt));
          world.pitch=damp(world.pitch,Math.atan2(.68-world.playerPos.y,distance()),6,dt);
        }
      }
      lever.rotation.z=Math.PI*smoothstep(open,0,.38);
      lid.rotation.x=smoothstep(open,.28,1)*1.42;
      if(!enter)return;
      elapsed+=dt;
      const rise=smoothstep(elapsed,0,.6),drop=smoothstep(elapsed,.43,.94);
      const camera=world.camera;
      camera.position.x=lerp(camera.position.x,x,rise);
      camera.position.z=lerp(camera.position.z,z-.46,rise);
      camera.position.y+=rise*.2-3.5*drop;
      const delta=Math.PI-camera.rotation.y;
      camera.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*rise;
      camera.rotation.x=lerp(camera.rotation.x,-1.28,rise);
    },
    afterRender(){
      if(!enter || elapsed<.94)return;
      const done=enter;
      enter=null;
      done();
    }
  };
}
