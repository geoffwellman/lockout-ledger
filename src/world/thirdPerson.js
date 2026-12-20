import * as T from 'three';
import { bindRevoked } from './revoked.js';

const {damp,clamp,smoothstep}=T.MathUtils;

// The player position remains the source of truth for triggers, interactions
// and sound. Only the rendered camera moves onto the shoulder.
export class ThirdPerson {
  constructor(world) {
    const actor=bindRevoked(world);
    if(!actor)return;
    this.root=actor.root;
    this.pose=actor.pose;
    this.root.visible=false;
    world.scene.add(this.root);
    this.enabled=new URLSearchParams(location.search).get('view')!=='first';
    this.strafe=0;
    this.forward=1;
    this.lag=0;
    this.lateralLag=0;
    this.dip=0;
    this.catchAge=2;
    this.turn=0;
    this.tail=0;
    this.yawSpeed=0;
    this.useTime=0;
    this.faceTime=0;
    this.interest=0;
    this.yaw=Math.PI;
    this.boom=1;
    this.carry=0;
    this.denial=-1;
    this.pendingDenial=false;
  }

  // Limit the camera segment against the walls, the desk and nearby people.
  clearance(world,dx,dz) {
    const p=world.playerPos;
    let t=1;
    if(dx!==0)t=Math.min(t,((dx>0?6.55:-6.55)-p.x)/dx);
    if(dz!==0)t=Math.min(t,((dz>0?63:-14.35)-p.z)/dz);
    const len=dx*dx+dz*dz;
    const limit=(pos,radius)=>{
      const x=pos.x-p.x,z=pos.z-p.z;
      const dot=x*dx+z*dz;
      if(dot<=0)return;
      const disc=dot*dot-len*(x*x+z*z-radius*radius);
      if(disc>0)t=Math.min(t,(dot-Math.sqrt(disc))/len);
    };
    for(const a of world.orphans)limit(a.pos,.56);
    if(world.stationsOpen)for(const s of world.stations)if(s.pos)limit(s.pos,.79);
    return clamp(t,0,1);
  }

  deliver(){
    const file=this.root?.getObjectByName('Exhibits');
    if(!file || !this.enabled)return;
    this.delivery=0;
    // Share the materials and tabs with the actual file in the left hand.
    this.parcel??=file.clone();
    this.parcel.visible=false;
    this.root.parent.add(this.parcel);
  }

  interact(position){
    this.useTime=.74;
    this.useTarget=position;
  }

  frame(world,dt,time,nearby){
    if(!this.root)return;
    const {playerPos:p,camera,stride}=world;
    this.catchAge+=dt;
    if(this.delivery!=null){
      this.delivery+=dt;
      if(this.delivery>4.5){
        this.parcel.removeFromParent();
        this.delivery=null;
      }
    }
    this.useTime=Math.max(0,this.useTime-dt);
    this.faceTime=Math.max(0,this.faceTime-dt);
    const {moving,heading,phase,gait,run,duck}=stride;
    // Offer in third person, then cut on the ram entering the frame.
    // The original press clock owns both the stamp and the ticket.
    const press=world.press;
    if(press.active && press.primed)this.pendingDenial=true;
    const ending=world.verdict;
    const won=ending.kind==='restored'||ending.kind==='collective';
    // Keep the token landing in first person. Show relief once all three
    // have landed. The verdict callback and input lock keep their own clock.
    const afterGems=ending.kind==='collective'?2.48:1.97;
    const celebrating=won && !(ending.escape>=0 || ending.march>=0) && ending.elapsed>afterGems && !world.reducedMotion;
    const offering=press.active && press.offerDuration>2 && press.time<Math.min(-1.48,1.56-press.offerDuration);
    const plea=offering ? press.offerDuration+press.time : 0;
    const close=(world.cinematic && !offering && !world.handover) || world.receipt.visible || !world.bowlRig.visible ||
      (world.pleaAnim>0 && !offering && this.delivery==null) || world.bowlGemsGroup.visible || world.usingPost;
    this.root.visible=this.enabled && (!close || celebrating);
    if(!this.root.visible){
      this.yaw=moving?heading:world.yaw+Math.PI;
      this.turn=this.tail=this.yawSpeed=0;
      return;
    }
    if(this.delivery>=.48){
      const box=this.parcel;
      if(!box.visible){
        const hand=this.root.getObjectByName('Exhibits');
        this.releasePoint=hand.getWorldPosition(new T.Vector3());
        this.releaseAngle=hand.getWorldQuaternion(new T.Quaternion());
        this.tray=new T.Vector3(.34,1.512,-17.42);
        this.flat=new T.Quaternion().setFromEuler(new T.Euler(0,.23,Math.PI/2));
        box.visible=true;
      }
      const u=world.reducedMotion?1:smoothstep(this.delivery,.48,1.25);
      box.position.lerpVectors(this.releasePoint,this.tray,u);
      box.position.y+=3.4*u*(1-u);
      box.quaternion.slerpQuaternions(this.releaseAngle,this.flat,u);
      box.scale.setScalar(1+.55*u);
    }
    const portrait=camera.aspect<.85;
    // Keep the Overseer's visor in frame on the final approach. Release
    // the framing assist as soon as the player looks around.
    const approach=(1-smoothstep(p.z,-11,-3))*smoothstep(Math.cos(world.yaw),.48,1)*
      (1-smoothstep(Math.abs(world.pitch-.12),.1,.48));
    const tilt=clamp(world.pitch-.20+.33*approach,-1.12,.32);
    const pitch=celebrating ? -.08 : world.reducedMotion ? tilt : T.MathUtils.lerp(tilt,.238,smoothstep(plea,0,.88));
    // Spring the camera along its boom, before wall and bystander clearance.
    const forwardSpeed=-stride.dx*Math.sin(world.yaw)-stride.dz*Math.cos(world.yaw);
    this.lag=damp(this.lag,world.reducedMotion||offering?0:gait*(.12+.22*run)*forwardSpeed,7,dt);
    const range=(portrait?3.65:3.12)+this.lag;
    const lateral=stride.dx*Math.cos(world.yaw)-stride.dz*Math.sin(world.yaw);
    const weight=world.reducedMotion||offering||celebrating ? 0 : 1;
    this.lateralLag=damp(this.lateralLag,weight*gait*lateral*(.11+.08*run),8,dt);
    const shock=1.15-world.sweeperCooldown;
    this.dip=damp(this.dip,weight*(stride.plant*.055+.125*(1-smoothstep(shock,.06,.34))),16,dt);
    const offset=(portrait ? .29 : Math.min(.88,camera.aspect*.55))-this.lateralLag;
    const aim=Math.atan2(p.x,p.z+17.4);
    const arc=world.reducedMotion?0:smoothstep(plea,0,1.37);
    const aimDelta=aim-world.yaw;
    const side=p.x>1.8?-1:1;
    const yaw=celebrating ? aim+Math.PI-.56 : world.yaw+arc*(Math.atan2(Math.sin(aimDelta),Math.cos(aimDelta))+side*(portrait ? .235 : .43));
    const sn=Math.sin(yaw),cs=Math.cos(yaw);
    const bx=range*Math.cos(pitch)*sn+offset*cs,bz=range*Math.cos(pitch)*cs-offset*sn;
    const allowed=this.clearance(world,bx,bz);
    this.boom=Math.min(allowed,damp(this.boom,allowed,9,dt));
    if(this.boom<.38){
      this.root.visible=false;
      return;
    }
    const boom=this.boom;
    camera.rotation.y=yaw;
    camera.rotation.x=pitch;
    camera.position.set(p.x+bx*boom,Math.max(.52,1.27-this.dip-.38*duck+.3*(1-boom)-Math.sin(pitch)*range*boom),p.z+bz*boom);
    world.bowlRig.visible=false;
    world.bowlFill.intensity=0;

    // The camera can orbit a stationary actor. Keep the last heading
    // even when the player releases a sideways or backwards input.
    if(celebrating)this.yaw=aim+Math.PI;
    const action=this.useTime ? Math.sin(Math.PI*this.useTime/.74)**2 : 0;
    const target=this.useTime ? this.useTarget : nearby;
    const facing=target ? Math.atan2(target.x-p.x,target.z-p.z) : this.yaw;
    // Keep sight of the counter when shuffling. Sprinting frees the
    // shoulders to lead the run. Wrap through the short arc at ±pi.
    const front=world.yaw+Math.PI;
    const bearing=heading-front;
    const offsetYaw=Math.atan2(Math.sin(bearing),Math.cos(bearing));
    const course=run>.55 ? heading : front+.23*Math.sin(offsetYaw);
    const delta=(offering||this.delivery!=null?aim+Math.PI:moving?course:this.useTime?facing:course)-this.yaw;
    let angle=Math.atan2(Math.sin(delta),Math.cos(delta));
    if(Math.abs(angle)>3.04 && Math.abs(this.yawSpeed)>1)angle=Math.sign(this.yawSpeed)*Math.abs(angle);
    const steering=this.delivery!=null||offering||moving||gait>.12||this.useTime>0||this.faceTime>0;
    // Integrate a critically damped turn with shortest-arc wrap. The head
    // leads a turn while the shoulder camera stays under mouse control.
    if(steering){
      const rate=offering?16:moving?22:13;
      const falloff=Math.exp(-rate*dt);
      const impulse=this.yawSpeed-rate*angle;
      const step=angle+(-angle+impulse*dt)*falloff;
      this.yawSpeed=clamp((this.yawSpeed-rate*impulse*dt)*falloff,-15,15);
      this.yaw+=clamp(step,-15*dt,15*dt);
    }else this.yawSpeed=0;
    const gaze=Math.atan2(Math.sin(facing-this.yaw),Math.cos(facing-this.yaw));
    const attend=target && !offering && !celebrating && Math.abs(gaze)<1.66;
    this.interest=damp(this.interest,attend?clamp(gaze,-.85,.85)*(1-.72*gait):0,9,dt);
    this.turn=damp(this.turn,moving?clamp(this.yawSpeed/11,-1,1):0,14,dt);
    this.tail=damp(this.tail,gait*(.62+.38*run),gait>this.tail?8:5,dt);
    const direction=heading-this.yaw;
    this.strafe=damp(this.strafe,moving?Math.sin(direction):0,21,dt);
    this.forward=damp(this.forward,moving?Math.cos(direction):1,21,dt);
    this.root.position.set(p.x,0,p.z);
    this.root.rotation.y=this.yaw;
    const age=1.15-world.sweeperCooldown;
    const recoil=smoothstep(age,0,.065)*(1-smoothstep(age,.1,.59));
    const hit=world.reducedMotion ? recoil*.35 : recoil;
    if(this.pendingDenial){
      this.denial=0;
      this.pendingDenial=false;
    }else if(this.denial>=0)this.denial+=dt;
    let files=0;
    if(!won)for(const shard of world.shards)if(shard.collected)files|=1<<shard.index;
    this.carry=damp(this.carry,files?1:0,12,dt);
    if(this.delivery>.48)files=0;
    const counter=(1-smoothstep(p.z,-10,-4))*smoothstep(Math.cos(this.yaw-aim-Math.PI),.25,.91);
    const catchGrip=1-smoothstep(this.catchAge,.15,.78);
    this.pose({grounded:moving,phase,gait,run,duck,pitch,time,reduced:world.reducedMotion,turn:this.turn,
      forward:this.forward,strafe:this.strafe,catchGrip,
      handover:this.delivery!=null ? smoothstep(this.delivery,0,.48)*(1-smoothstep(this.delivery,.58,.98))
        : offering && files ? smoothstep(plea,.03,.32)*(1-smoothstep(plea,.38,.68)) : 0,
      plant:world.reducedMotion?0:stride.plant,plantLeg:stride.plantLeg,
      interest:this.interest,interact:action,tail:this.tail,plea,hit,files,carry:this.carry,denial:this.denial,counter,
      victory:celebrating ? ending.elapsed-afterGems : -1});
  }
}
