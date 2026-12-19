import {arenaRig,combatTracks,fightMantle} from './arenaRig.js';
import {badge} from '../world/incognitoBadge.js';
import * as T from 'three';
import {captureSkeletonRig} from '../world/characterRig.js';
import {bindLegs} from '../world/queueActors.js';

const {lerp,smootherstep:ease}=T.MathUtils;

// Sample the four arm tracks on the simulation clock, so a delayed frame,
// reverse shuffle or frozen timer cannot drift out of sync with the feet.
function bindClips(rig,animations) {
  const tmp=new T.Quaternion();
  const clips=new Map(animations.map(clip=>[clip.name,clip.tracks.map(track=>({
    target:rig.bones[T.PropertyBinding.parseTrackName(track.name).nodeName].bone.quaternion,
    curve:track.createInterpolant()
  }))]));
  return (name,time,weight=1)=>{
    if(weight<=0)return;
    for(const {target,curve} of clips.get(name)){
      tmp.fromArray(curve.evaluate(time));
      if(weight===1)target.copy(tmp);
      else target.slerp(tmp,weight);
    }
  };
}

export async function loadBoxer(assets) {
  const hero=!!assets.models.revoked;
  const gltf=hero?null:await assets.gltfLoader.loadAsync(assets.manifest.models.incognito_boxer || '/assets/models/incognito_boxer.glb');
  if(gltf)assets.models.incognito_boxer=gltf.scene;
  const model=assets.instantiate(hero?'revoked':'incognito_boxer',1.83,{alignBottom:true,rotY:-Math.PI/2+(hero?0:.31)});
  const rig=hero?arenaRig(model):captureSkeletonRig(model);
  if(!hero)bindLegs(model,rig);
  // The rear boot points outwards in the generated A-pose.
  rig.legs[1].toeYaw=.36;
  const {pose,bones}=rig;
  const clip=hero?combatTracks(rig):bindClips(rig,gltf.animations);
  const root=new T.Group(), body=new T.Group();
  root.add(body);
  body.add(model);
  const coat=hero?fightMantle(root,body):null;
  model.traverse(n=>{
    if(!n.isSkinnedMesh)return;
    n.castShadow=n.receiveShadow=true;
    n.material=n.material.clone();
    n.material.envMapIntensity=.52;
    n.material.metalness=hero ? .16 : .62;
    n.material.color.multiplyScalar(1.15);
    n.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        outgoingLight += vec3(.055,.64,.59)*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        #include <opaque_fragment>`);
    };
  });
  badge(bones.Spine02);
  const bowl=assets.instantiate('brass_token_bowl',.39);
  if(bowl)body.add(bowl);
  const belt=new T.Vector3(-.221,.914,-.032);
  if(bowl){
    const loop=new T.Mesh(new T.TorusGeometry(.054,.012,6,12),
      new T.MeshStandardMaterial({color:0xb77031,metalness:.72,roughness:.36}));
    loop.position.set(-.174,.99,-.032);
    body.add(loop);
  }
  const leftGrip=new T.Vector3(),rightGrip=new T.Vector3(),temp=new T.Vector3();
  function glove(side,out) {
    bones[side+'Hand'].bone.getWorldPosition(out);
    out.lerp(bones[side+'Forearm'].bone.getWorldPosition(temp),-.31);
  }

  function animate(run,motion) {
    const {stage,elapsed:t,fight,hits}=run;
    const {beat,lean,duck,hurt,lost,gait,jump,dash,landing,strike,sway,reduced}=motion;
    const counter=stage==='strike', final=counter && hits===3;
    const turn=final ? ease(t,.46,.96) : 0;
    const jab=hits===2;
    const guard=fight.guard>0 ? ease(fight.parryTime-fight.guard,0,.09) : 0;
    const rush=fight.move==='rush';
    const draw=stage==='rebuttal' ? 1-ease(t,.23,.54) : !rush ? 0 : stage==='roll' ? ease(t,.14,.55) :
      stage==='object' || stage==='hit' || stage==='lost' ? 1-ease(t,.05,.4) :
      counter ? 1-ease(run.objectElapsed+t,.05,.4) : 0;
    root.rotation.y=(hero?1.26:1.02)*(1-turn);
    body.rotation.z-=.18*dash*fight.dashDir+.14*hurt;
    const slip=(reduced?0:.17)*dash*fight.dashDir;
    const pitch=.105+slip+lean+.16*jump+.13*landing+.16*strike+.88*duck-.48*hurt;
    const twist=-.17-.42*hurt+.27*dash*fight.dashDir+.17*sway+(jab ? -.27 : .57)*strike-.11*guard;
    coat?.(pitch,twist*(1-turn),beat,Math.min(1,.44*gait+.71*dash+.42*jump+.5*strike),duck,reduced);
    pose('Waist',pitch-.14*turn,twist*(1-turn),.04*sway+.054*strike);
    pose('Head',-.16-.76*pitch+.63*lost+.026*Math.sin(beat*3)+turn*.13,
      (.27-twist*.74)*(1-turn),-.042*sway);
    clip('Guard',beat%1);
    clip('Shuffle',fight.stride-Math.floor(fight.stride),gait);
    clip('Duck',duck,duck);
    clip('Jump',1-fight.air,Math.min(1,2*jump));
    clip('Dash',1-fight.dash/.2,dash);
    clip('Parry',.65+.35*guard,draw);
    if(!run.blocked && (stage==='hit'||stage==='lost'))clip('Stagger',lost ? .09 : t);
    if(counter){
      clip(jab?'Jab':'Cross',reduced ? .17 : t);
      if(final)clip('Victory',t,ease(t,.45,.62));
    }
    if(hero){
      const guardCurl=.83-.51*turn;
      for(const side of ['Left','Right']){
        for(const finger of ['Index','Middle','Ring','Pinky']){
          const name='mixamorig'+side+'Hand'+finger;
          pose(name+'1',-.55*guardCurl,0,(side==='Left'?-1:1)*.51*guardCurl);
          pose(name+'2',-.68*guardCurl,0,(side==='Left'?-1:1)*.67*guardCurl);
        }
      }
    }
    glove('R_',rightGrip);
    glove('L_',leftGrip);
    if(bowl){
      body.worldToLocal(temp.copy(rightGrip));
      temp.z+=.205;
      bowl.position.copy(belt).lerp(temp,draw);
      bowl.rotation.set(1.57+.07*sway,lerp(-1.46,0,draw),0,'YXZ');
    }
  }
  return {root,body,rig,animate,leftGrip,rightGrip};
}
