import * as T from 'three';

const {smoothstep,lerp}=T.MathUtils;
const colors={
  walkout:0xfca742, denied:0xff4926, restored:0x32ffc2, collective:0x68ebff
};

// A single prewarmed draw for hot filings at the die and loose appeals in the
// aisle. Each fragment has an analytic trajectory, independent of frame rate.
export class Verdict {
  constructor(world){
    this.world=world;
    this.kind=null;
    this.tint=new T.Color();
    this.neutral=new T.Color(0x202735);
    this.seats=world.bowlGemsGroup.children.map(gem=>gem.position.clone());
    const debris=this.debris=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
      side:T.DoubleSide, transparent:true, depthWrite:false, forceSinglePass:true
    }),world.mobile ? 32 : 76);
    this.fragment=new T.Object3D();
    debris.frustumCulled=false;
    debris.visible=false;
    debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
    world.scene.add(debris);

    const shade=this.shade=new T.Mesh(world.footprint,world.contactShade.clone());
    shade.position.set(0,1.474,-17.42);
    shade.visible=false;
    world.scene.add(shade);
  }

  start(kind,done){
    this.kind=kind;
    this.done=done;
    this.elapsed=0;
    this.escape=-1;
    this.march=-1;
    this.duration=this.world.reducedMotion ? 1.45 : kind==='collective' ? 9.55 : kind==='restored' ? 6.95 : 3.94;
    this.tint.setHex(colors[kind]);
    if(kind==='walkout'){
      this.duration=this.world.reducedMotion ? 1.45 : 7.25;
      this.world.rallyTime=0;
      this.world.audio.playDenialOrgan(.7);
    }else if(kind!=='denied') {
      const {press}=this.world;
      if(press.ticket)press.ticket.visible=false;
      if(!this.world.reducedMotion)this.returnModels(0,kind==='collective');
    }
    if(kind==='collective')this.world.rallyTime=0;
  }

  advance(dt){
    if(!this.kind)return;
    this.elapsed+=dt;
    if(!this.world.reducedMotion && this.kind!=='denied'){
      const union=this.kind==='collective';
      const walkout=this.kind==='walkout';
      const cut=union?6.3:walkout?4:3.7;
      if(walkout)this.march=this.elapsed;
      if(union)this.march=this.elapsed-3.34;
      if(this.elapsed>=cut && this.escape<0)this.world.audio.playIronDoorUnbolt();
      this.escape=this.elapsed-cut;
    }
    if(this.elapsed<this.duration)return;
    if(this.kind!=='denied'&&this.kind!=='walkout'&&!this.world.reducedMotion){
      this.returnModels(this.duration,this.kind==='collective');
    }
    this.kind=null;
    this.escape=this.march=-1;
    this.world.scene.fog.color.copy(this.neutral);
    this.done();
    this.done=null;
  }

  // Called after camera placement and before positioning the bowl.
  frame(){
    const {world:w,kind,elapsed:t,duration,shade}=this;
    const {press,camera,reducedMotion}=w;
    shade.visible=press.active && press.reach>.72 && !press.contact.visible;
    if(shade.visible){
      shade.material.opacity=press.strike*.86+.1*press.reach;
      shade.scale.set(1.36-.32*press.strike,1,.68);
    }
    const denied=kind==='denied', collective=kind==='collective';
    // The hand press owns its filings. Only the separate ending needs these.
    this.debris.visible=!!kind && !reducedMotion && t<(denied ? .78 : collective ? 3.35 : 2.5);
    if(kind==='walkout'){
      this.debris.visible=false;
      return 0;
    }
    if(!kind)return 0;
    if(!denied&&press.ticket)press.ticket.visible=false;
    if(reducedMotion)return 0;

    const amount=smoothstep(t,0,denied ? .62 : .92)*(1-smoothstep(t,duration-.74,duration));
    w.scene.fog.color.copy(this.neutral).lerp(this.tint,.085*amount);
    // Frame the returned models, the receding counter, or the queue behind us.
    const target=denied ? 0 : Math.atan2(w.playerPos.x,collective ? -13 : w.playerPos.z+17.4);
    const delta=target-w.yaw;
    camera.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*amount;
    camera.rotation.x=lerp(w.pitch,denied ? .31 : collective ? -.085 : .207,amount);
    camera.position.y+=amount*(collective ? .43+.38*smoothstep(t,.9,3) : denied ? -.33 : .08);
    camera.position.z+=amount*(denied ? .6 : 0);
    camera.fov=68+amount*(denied ? 8 : collective ? 5 : camera.aspect<.85 ? 0 : -3);
    camera.updateProjectionMatrix();
    if(this.debris.visible)this.scatter(t,!denied,collective);
    if(denied)return 0;

    this.returnModels(t,collective);
    return amount;
  }

  returnModels(t,collective){
    const {bowlGemsGroup:gems,camera}=this.world;
    // A brief display in shrine order. Release the group to its normal spin
    // only after the three facets are seated inside the lip.
    const start=collective ? 1.26 : .58;
    if(t<start+1.28)gems.rotation.y=0;
    const spread=Math.min(.255,camera.aspect*.47);
    for(let i=0;i<3;i++){
      const gem=gems.children[i], seat=this.seats[i];
      const u=t-start-(collective ? 0 : i*.14);
      const appear=smoothstep(u,0,.36);
      const fall=smoothstep(u,.48,.94);
      const float=appear*(1-fall);
      const bounce=.029*Math.sin(Math.PI*smoothstep(u,.94,1.13));
      gem.position.copy(seat);
      gem.position.x+=(i-1)*(spread-.068)*float;
      gem.position.y+=(.32+(i===1 ? .09 : 0))*float+bounce;
      gem.rotation.set(.24*float,3.62*float,(i-1)*.14*float);
      gem.scale.setScalar(appear*(1+.32*float));
      gem.material.emissiveIntensity=1.75+.42*float;
    }
  }

  scatter(t,paper,collective){
    const {debris,fragment:f,world:w}=this;
    const width=Math.min(1,w.camera.aspect/1.24);
    debris.material.color.setHex(paper ? (collective ? 0xa0faff : 0xffe8a4) : 0xff9c32);
    debris.material.opacity=collective ? 1-smoothstep(t,2.6,3.35) :
      paper ? 1-smoothstep(t,1.5,2.5) : 1-smoothstep(t,.25,.78);
    for(let i=0;i<debris.count;i++){
      const a=i*2.39996, v=(i*37%79)/79;
      if(collective){
        // The petitions rise on both sides of the aisle in the same wave
        // as their owners, leaving the centre clear for the models.
        const u=Math.max(0,t-.68-1.16*v);
        const side=i%2 ? 1 : -1;
        const reach=1.23+1.28*v+.51*Math.sin(a+3*u)+.87*(i*13%17)/17;
        f.position.set(side*reach*width,
          -1.52+u*(3.65+.82*Math.sin(a))-.84*u*u,-2.85-v*4.2);
        f.position.applyQuaternion(w.camera.quaternion).add(w.camera.position);
        const size=smoothstep(u,0,.26);
        f.scale.set(.126*size,.184*size,1);
        f.rotation.set(2*u+a,v+u*3,side*(u+a));
      }else if(paper){
        const reach=.9+v*3.4;
        f.position.set((Math.cos(a)*reach+.32*Math.sin(5*t+a))*width,
          2.75+v*2.6-t*(1.9+v)+.49*Math.sin(a*3+t),
          -3.4+Math.sin(a)*1.5);
        f.position.applyQuaternion(w.camera.quaternion).add(w.camera.position);
        f.scale.set(.094,.16,1);
        f.rotation.set(a+t*5,v+t*3,t+a);
      }else{
        const r=.42+t*(1+v*3);
        f.position.set(Math.cos(a)*r,1.49+t*(1.4+v*3.8)-6.4*t*t,-17.38+Math.sin(a)*r*.62);
        f.scale.set(.018,.04+.09*v,1);
        f.rotation.set(0,0,Math.atan2(-Math.cos(a)*(1+v*3),1.4+v*3.8-12.8*t));
      }
      f.updateMatrix();
      debris.setMatrixAt(i,f.matrix);
    }
    debris.instanceMatrix.needsUpdate=true;
  }
}
