import {MathUtils} from 'three';

const {clamp,damp,lerp}=MathUtils;

// One complete left/right cycle. The studio, rig, sound and camera all
// use this distance. Contact runs from phase 0 to stance, then foot-off.
export const cycleLength=(run,duck)=>lerp(lerp(2.22,3.02,run),1.2,duck);
export const stance=(run,duck)=>lerp(lerp(.305,.237,run),.38,duck);

export class Stride {
  phase=0;
  gait=0;
  run=0;
  duck=0;
  speed=0;
  plant=0;
  plantLeg=1;
  lastSpeed=0;
  dx=0;
  dz=0;
  moving=false;
  heading=Math.PI;

  // Input can stop immediately. Ease into motion and brake on a reversal
  // before accelerating in the new direction. Never drift after release.
  drive(wish,dt,sprint,duck,chase){
    const target=chase ? 8.4 : duck ? 1.6 : sprint ? 6.4 : 3.55;
    const facing=wish.x*this.dx+wish.z*this.dz;
    // Scrub speed on a hard cut without delaying steering or carrying
    // momentum through a reversal. The first step then loads the new leg.
    if(this.moving && !chase)this.speed*=.16+.84*clamp((facing+.8)/1.8,0,1);
    this.speed=chase ? target : damp(this.speed,target,this.speed>target?22:sprint?10:15,dt);
    return Math.min(target,this.speed)*dt;
  }

  resolve(world,dt,x,z,wish,requested,bracing,crouch){
    const dx=world.playerPos.x-x,dz=world.playerPos.z-z;
    // Neither a correction out of a fixture nor a press/sweeper impulse
    // should rotate the actor or generate footfalls.
    const distance=bracing || !requested || dx*wish.x+dz*wish.z<.0001
      ? 0 : Math.min(requested,Math.hypot(dx,dz));
    const speed=distance/Math.max(.0001,dt);
    const wasMoving=this.moving;
    this.moving=speed>.09;
    // The collision capsule stops on release. Only the figure absorbs the
    // last step, on the boot that was closest to the ground at release.
    this.plant=damp(this.plant,0,this.moving?21:8,dt);
    if(wasMoving && !this.moving && !bracing){
      this.plant=clamp(this.lastSpeed/5,0,1);
      this.plantLeg=this.phase<.5?1:-1;
    }
    this.lastSpeed=speed;
    this.duck=damp(this.duck,crouch?1:0,17,dt);
    this.run=damp(this.run,speed>4.1?1:0,14,dt);
    this.gait=damp(this.gait,this.moving?clamp(speed/1.5,0,1):0,this.moving?22:12,dt);
    if(!this.moving){
      this.speed=0;
      return;
    }
    const norm=Math.hypot(dx,dz);
    this.dx=dx/norm;
    this.dz=dz/norm;
    this.heading=Math.atan2(dx,dz);
    if(!wasMoving && this.gait<.25){
      // Begin from mid-stance, alternating the leading foot on restart.
      this.phase=(this.phase<.5 ? .5 : 0)+stance(this.run,this.duck)*.5;
    }
    const next=this.phase+distance/cycleLength(this.run,this.duck);
    if(Math.floor(next*2)!==Math.floor(this.phase*2)){
      world.audio.playFootstep({
        sprint:this.run>.5, crouch,
        vipCarpet:world.cloutPassMode && Math.abs(world.playerPos.x)<1.38
      });
    }
    this.phase=next%1;
  }
}
