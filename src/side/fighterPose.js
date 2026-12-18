import { MathUtils } from 'three';
import { placeFoot } from '../world/queueActors.js';
import { strideLength } from './duel.js';

const { lerp, smootherstep: ease } = MathUtils;
const size = 1.84, facing = 1.26;
const contact = .40;
const sweep = strideLength * contact / (size * Math.sin(facing));

// During contact the shoe travels backwards by the distance covered by
// the hips. Only the recovering foot swings, with the knee leading the toe.
function shoe(pose, leg, cycle, sign, gait, drop, shift, jump, dash, duck) {
  const phase = cycle - Math.floor(cycle);
  const returnTime = Math.max(0,(phase-contact)/(1-contact));
  const reach = phase < contact ? .5-phase/contact : ease(returnTime,0,1)-.5;
  const lift = Math.sin(Math.PI*returnTime);
  const stance = sign*(.18+.038*duck);
  let stride = lerp(stance,sweep*reach+.038*sign,gait);
  let height = gait * lift * (.21-.09*duck);
  stride = lerp(stride, .32*sign, dash);
  height += dash*(sign>0 ? .04 : .15);
  stride = lerp(stride,sign>0 ? .27 : -.36,jump);
  height = lerp(height,sign>0 ? .46 : .23,jump);
  placeFoot(pose,leg,stride-shift,drop+height);
}

export function poseFighter(hero,run,reduced) {
  const {fight,stage,elapsed:t}=run;
  const {root,body,rig}=hero;
  const beat=reduced ? 0 : run.time;
  const lost=stage==='lost' ? (reduced ? 1 : ease(t,0,.46)) : 0;
  const hurt=!reduced && !run.blocked && (stage==='hit'||stage==='lost') ? Math.exp(-7*t) : 0;
  const duck=Math.max(fight.crouch,lost);
  const jump=Math.sin(Math.PI*fight.air);
  const landing=reduced ? 0 : Math.sin(Math.PI*fight.landing/.18);
  const dash=fight.dash && !reduced ? Math.sin(Math.PI*fight.dash/.2) : 0;
  const strike=stage==='strike' ? (reduced ? 1 : ease(t,.025,.165)*(1-ease(t,.29,.61))) : 0;
  const brace=fight.guard>0 ? 1 : stage==='object' ? .44 : 0;
  const gait=fight.gait*(1-jump)*(1-dash)*(reduced ? .45 : 1);
  const sway=Math.sin(fight.stride*2*Math.PI)*gait;
  const lean=reduced ? 0 : .19*fight.lean+.33*dash*fight.dashDir;
  const dip=.096+.019*Math.sin(beat*5)+.04*gait*Math.cos(fight.stride*4*Math.PI)
    +.12*landing+.08*hurt+.095*dash+.042*brace;
  const drop=lerp(dip,.52,duck);
  const shift=.16*strike-.078*duck-.045*hurt+.035*lean;

  root.scale.setScalar(size);
  root.position.set(fight.x,fight.y,0);
  root.rotation.y=facing;
  body.position.set(0,-drop,shift);
  body.rotation.z=0;
  if(!rig) {
    hero.boots.forEach((foot,i)=>foot.position.y=.14+.17*Math.max(0,i?sway:-sway));
    return;
  }
  const {pose,legs}=rig;
  shoe(pose,legs[0],fight.stride,1,gait,drop,shift,jump,dash,duck);
  shoe(pose,legs[1],fight.stride+.5,-1,gait,drop,shift,jump,dash,duck);

  if(hero.animate){
    hero.animate(run,{beat,lean,duck,hurt,lost,gait,jump,dash,landing,strike,sway,reduced});
    return;
  }

  // Keep the bowl in both hands. Turn at the waist, counter-rotate the
  // head to follow the Terms and catch the landing through the hips.
  const pitch=.16+lean+.17*jump+.15*landing+.11*strike+.87*duck-.46*hurt;
  const twist=-.18+.18*sway+.48*strike-.13*brace;
  pose('Waist',pitch,twist,.037*sway);
  pose('Head',-.33-.77*pitch+.63*lost+.024*Math.sin(beat*3),.15-twist*.72,-.04*sway);
  hero.pupils.position.x=.007;
  hero.pupils.scale.y=1-.93*Math.max(0,1-Math.abs(beat%3.15-2.9)*12);
  for(const side of ['L_','R_']){
    pose(side+'Upperarm',-.24-.64*pitch-.41*brace-.84*strike-.13*jump-.04*Math.sin(beat*5));
    pose(side+'Forearm',-.39-.19*brace+.43*strike+.15*duck-.16*hurt);
    pose(side+'Hand',.54+.26*brace+.19*strike);
  }
}
