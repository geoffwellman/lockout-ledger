import {MathUtils, NumberKeyframeTrack, InterpolateSmooth} from 'three';

// Time in seconds, angles in radians. These clips are additive to the
// walking pose so the player keeps control through each reaction.
function track(times,values){
  const curve=new NumberKeyframeTrack('pose',times,values,InterpolateSmooth).createInterpolant();
  return t=>curve.evaluate(t)[0];
}
export function characterClips(){
  const sag=track([0,.14,.49,1.14,2.2,3.1,4.7],[0,.12,1,.86,.54,.46,0]);
  const shake=track([0,.43,.69,.99,1.35,1.71,2.25],[0,0,-.23,.21,-.14,.05,0]);
  const glance=track([0,1,1.24,1.89,2.08,3.5,3.92,4.6,5.1,6],[0,0,-.31,-.27,0,0,.24,.21,0,0]);
  const relief=track([0,.2,.51,.86,1.22,1.6],[0,.17,1,.92,.81,.75]);
  const disbelief=track([0,.2,.38,.78,1.25,1.61],[0,.32,.39,-.25,-.3,-.15]);
  const result={};
  return ({denial=-1,victory=-1,counter=0,files=0,carry=0},time,gait,reduced,plea,hit)=>{
    const free=(1-MathUtils.smoothstep(plea,0,.31))*(1-hit);
    const rest=free*(1-gait);
    const loss=denial<0 || victory>=0 ? 0 : reduced ? .46*sag(denial) : sag(denial);
    result.slump=loss*free*(1-.67*gait);
    result.look=counter*free;
    result.glance=reduced?0:rest*(shake(denial)+glance(time%6)*(.22+.78*counter));
    result.cheer=victory<0?0:relief(victory)*rest;
    result.nod=victory<0?0:disbelief(victory)*rest;
    result.carry=files?carry*(1-MathUtils.smoothstep(plea,0,.33)):0;
    return result;
  };
}

// Interpolate the airborne part of a stride. Ground travel stays linear
// in world distance. The heel folds up first, then the knee leads through.
export function swingClips(){
  const walkZ=track([0,.12,.33,.56,.79,.91,1],[-1,-1.18,-.73,.19,.91,1.11,1]);
  const walkLift=track([0,.16,.31,.58,.86,1],[0,.08,.139,.076,.034,0]);
  const runZ=track([0,.14,.27,.49,.72,.89,1],[-1,-1.54,-1.43,-.38,.81,1.28,1]);
  const runLift=track([0,.12,.28,.46,.68,.86,1],[0,.146,.39,.339,.184,.083,0]);
  const toe=track([0,.14,.31,.56,.78,.92,1],[0,.4,.72,.26,.01,-.09,0]);
  return (limb,t,run,reach,gait,duck)=>{
    limb.z=reach*MathUtils.lerp(walkZ(t),runZ(t),run);
    limb.lift=gait*MathUtils.lerp(walkLift(t),runLift(t),run)*(1-duck*.31);
    limb.roll=gait*toe(t)*(.56+.46*run)*(1-duck*.5);
  };
}
