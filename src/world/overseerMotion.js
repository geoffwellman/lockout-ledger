import { MathUtils } from 'three';

const { clamp, damp, smoothstep } = MathUtils;

// Pose above the pelvis so the clerk can lean over the ledge without sliding.
export function animateOverseer(world, dt, time, focus) {
  const rig = world.overseerRig;
  if (!rig) return;
  const { pose } = rig;
  const { press, playerPos, reducedMotion } = world;
  const t = press.active ? press.time : -10;
  const inspect = smoothstep(t,-2.7,-2.12) * (1-smoothstep(t,-1.84,-1.05));
  const { reach, lift, strike, load } = press;
  const bow = smoothstep(world.cloutDispenseTimer,0,.66) * (1-smoothstep(world.cloutDispenseTimer,.94,1.64));
  const ladle = smoothstep(world.fakeoutTimer,0,.58) * (1-smoothstep(world.fakeoutTimer,.9,1.36));
  const recoil = Math.sin(world.overseerRecoil * Math.PI);
  const quiet = reducedMotion ? .3 : 1;
  // The shoulder leads the piston. The head trails the stop and watches
  // the little slab leave the tray before returning to the player.
  const wind = smoothstep(t,-1.13,-.59)*(1-smoothstep(t,-.34,-.02));
  const drive = smoothstep(t,-.204,.057)*(1-smoothstep(t,.225,.56));
  const follow = smoothstep(t,-.073,.105)*(1-smoothstep(t,.24,.59));
  const kick = t<0 ? 0 : Math.sin(26*t)*Math.exp(-t*6)*quiet;
  const brace = smoothstep(t,-.85,-.31)*(1-smoothstep(t,.18,.71));
  rig.hush = damp(rig.hush ?? 0, world.readingReply ? 1 : 0, 4, dt);
  const groove = !world.readingReply && world.danceBeat != null && !press.active && world.cloutDispenseTimer < 0 && world.fakeoutTimer < 0;
  rig.dance = damp(rig.dance ?? 0, groove ? quiet : 0, 9, dt);
  const sway = rig.dance * Math.sin((world.danceBeat ?? 0)*Math.PI);
  const nod = rig.dance * Math.sin((world.danceBeat ?? 0)*Math.PI*2);
  const breath = Math.sin(time*1.68) * quiet * (1-rig.hush);

  // Check an imaginary wristwatch, tap twice, then look pointedly at the queue.
  const idle = !press.active && !groove && !world.readingReply && !world.cinematic
    && world.cloutDispenseTimer<0 && world.fakeoutTimer<0;
  const cycle=time%12;
  const check=rig.check=damp(rig.check??0,idle && !reducedMotion ? smoothstep(cycle,4,4.6)*(1-smoothstep(cycle,6,6.6)) : 0,11,dt);
  const tap=check*Math.pow(Math.max(0,Math.sin((cycle-4.72)*9)),4);

  // Eyes lead shoulders. Glance down the queue between petitions, then fix on
  // the player, look at the die and give a small double shake after impact.
  const distance = Math.max(1,playerPos.z-world.overseerGroup.position.z);
  // When a petitioner approaches, turn the right shoulder toward them and
  // hold out the collecting hand. Yield to every authored action.
  const extension = idle ? (1-.52*smoothstep(distance,11,24))*(1-.8*check) : 0;
  const offer = rig.offer = damp(rig.offer??extension,extension,8,dt);
  const scan = smoothstep(distance,13,27) * Math.sin(time*.94) * quiet;
  const target = clamp(Math.atan2(playerPos.x,distance),-.64,.64) + .3*scan;
  // Look away while the clerk types. Turn back as the decision lands.
  const sight=clamp(Math.atan2(playerPos.x,distance),-.64,.64);
  const gazeTarget = target*(1-rig.hush) - .28*rig.hush + .51*check;
  rig.look = damp(rig.look ?? 0, gazeTarget, 3, dt);
  rig.turn = damp(rig.turn ?? 0, gazeTarget*.4, 2.8, dt);
  const headShake = smoothstep(t,.32,.58)*(1-smoothstep(t,1.04,1.53))*Math.sin((t-.32)*10.8)*quiet;
  const pitch = Math.atan2(5.6,distance);
  const lean = .055 + .202*offer + .026*breath + .24*inspect + .45*bow + .11*ladle
    + .13*reach + .07*load - .23*wind + .39*drive - .15*recoil*quiet + .095*nod;
  const twist = rig.turn + .18*offer + .29*reach - .2*wind + .18*sway;
  const roll = -.1*inspect + .105*wind - .09*drive + .15*sway - .056*offer;
  pose('Waist',lean*.39,twist*.36,roll*.42);
  pose('Spine01',lean*.34,twist*.35,roll*.32);
  pose('Spine02',lean*.27,twist*.29,roll*.26);
  const disdain=press.reason==='repeat'?inspect*quiet:0;
  const audit=press.reason==='billing'?inspect:0;
  const gaze = -.44*disdain+.16*audit*Math.sin(t*9)+rig.look*(1-.72*reach) - twist - .19*reach + .4*ladle + .29*headShake;
  const dip = pitch - .76*lean + .12*inspect + .25*reach - .12*lift + .13*follow*quiet
    + .26*bow + .13*nod + .24*check + .055*tap;
  pose('NeckTwist01',dip*.32,gaze*.32);
  pose('Head',dip*.68-.31*disdain,gaze*.68,.3*audit+.23*inspect - .12*ladle - .08*headShake - .19*sway);

  // Load the right shoulder and drive the elbow down. The free arm braces
  // during the stroke and folds across the chest for a VIP.
  pose('R_Clavicle',0,0,-.13*wind + .12*drive);
  pose('R_Upperarm',-.19 - .58*offer - .78*reach - .34*wind + .15*drive + .065*kick - .54*rig.dance + .4*sway,-.18*wind-.13*offer,.14+.06*reach-.19*wind-.3*offer);
  pose('R_Forearm',-.13 - .67*offer - .045*breath - .32*reach - .21*lift + .41*strike + .12*kick - .46*rig.dance,.18*reach,.13*reach-.23*offer);
  pose('R_Hand',.24*lift - .21*strike + .14*kick+.2*offer,.18*reach+.21*offer,.15*recoil-.36*offer);
  pose('L_Upperarm',-.14 - .55*check - .31*inspect - .24*reach - .76*bow - .54*rig.dance - .4*sway,0,-.12+.22*reach-.26*brace+.19*offer);
  pose('L_Forearm',-.55*disdain-.21 - .97*check + .06*breath - .89*inspect - .72*bow - .44*rig.dance-.19*brace,-.7*inspect-.93*bow-.94*check,-.25*bow);
  pose('L_Hand',-.16*inspect-.36*tap,.23*bow+.25*check,.16*inspect-.3*check);

  // Curl the actual finger bones of the free hand as the load comes on.
  // The stamping hand switches to a fitted hydraulic grip during pickup.
  for(const side of ['R_','L_']){
    const sign=side==='R_'?1:-1;
    const force=side==='R_' ? .1+.42*reach+.12*offer : .14+.6*brace+.36*check;
    for(let i=0;i<4;i++){
      const finger=side+'Hand'+['Index','Middle','Ring','Pinky'][i];
      const point=side==='L_' && i===0 ? audit : 0;
      const curl=(1-point)*force*(1+.11*i)+.24*audit*(i>0&&side==='L_'?1:0)+quiet*.055*Math.sin(time*2.4-i*.61);
      pose(finger+'1',-.31*curl,0,.47*sign*curl);
      pose(finger+'2',-.45*curl,0,.59*sign*curl);
    }
    pose(side+'HandThumb1',-.26*force,sign*.15*force,-sign*.34*force);
  }
  // Track across the glass even once the skull has caught up. Look
  // from the form to the petitioner for one last, terribly polite pause.
  const stare=smoothstep(t,-.83,-.49)*(1-smoothstep(t,-.33,-.12));
  const lock=clamp(1.12*sight+2.6*(gazeTarget-rig.look)-.58*reach+.34*check+.57*stare,-1,1);
  const iris=1-.54*inspect-.27*check+.42*stare;
  world.pupil.scale.setScalar(reducedMotion?1:iris);
  world.eyeGlow.material.opacity=.69+.25*stare+.06*strike;
  const eye=world.scanner;
  eye.position.x=damp(eye.position.x,reducedMotion?0:.168*lock,21,dt);
  eye.scale.x=1+.18*inspect+.12*strike;
  world.eyeGlow.position.x=eye.position.x;
  world.visorSlit.scale.y = 1-.65*inspect-.34*check+.86*world.visorFlash;
  world.eyeGlow.visible = !world.cloutPassMode && !world.humanOverride;
  world.eyeGlow.scale.set(1.3+focus+.6*world.visorFlash, .56+focus*.5, 1);
}
