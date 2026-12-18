import * as T from 'three';
import {fittings, randomStream} from '../world/foundry.js';

// Low basement transoms are spaced to the column bays. Their angles match
// the shaft projection in daylight.js. All the frame parts share one draw.
export function lightBasement(scene,world){
  const brass=new T.MeshStandardMaterial({color:0xbd8045,...world.patina});
  const mullion=fittings(scene,new T.BoxGeometry(),brass,false);
  const panes=new T.MeshBasicMaterial({color:0xffffff});
  const light=fittings(scene,new T.PlaneGeometry(),panes,false);
  for(const s of [-1,1])for(let bay=0;bay<5;bay++){
    const z=1.15-bay*3.7;
    light(s*7.85,5.38,z,2.65,3.16,1,0,-s*Math.PI/2,0,s<0?0xffebcc:0x708cb1);
    for(let k=-2;k<=2;k++){
      mullion(s*7.8,5.38,z+.66*k,.18,3.2,k%2?.056:.103);
      mullion(s*7.8,5.38+.79*k,z,.18,.077,2.7);
    }
    mullion(s*7.73,3.72,z,.43,.16,2.96);
  }
  const windows=light.finish();
  const frames=mullion.finish();

  const sun=new T.DirectionalLight(0xffdda8,3.3);
  sun.position.set(-12,10,-.5);
  sun.target.position.set(0,2,-3.14);
  sun.castShadow=true;
  sun.shadow.mapSize.setScalar(world.mobile?768:1536);
  Object.assign(sun.shadow.camera,{left:-10,right:10,top:9,bottom:-9,near:.1,far:35});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.00027;
  sun.shadow.normalBias=.014;
  sun.shadow.radius=2.2;
  const ambient=new T.HemisphereLight(0xb8d5ff,0x814533,.65);
  const back=new T.PointLight(0x64dfff,50,15);
  back.position.set(2.2,5,-3.5);
  const fill=new T.PointLight(0xffca83,23,12);
  fill.position.set(-1.3,4.9,3);
  const scanner=new T.SpotLight(0xff2a15,0,14,.27,.72,1.45);
  scene.add(ambient,sun,sun.target,back,fill,scanner,scanner.target);
  const rand=randomStream(675);
  const coords=new Float32Array((world.mobile?135:375)*3);
  for(let i=0;i<coords.length;i+=3){
    coords[i]=rand()*14-7;
    coords[i+1]=rand()*7;
    coords[i+2]=-12+rand()*16;
  }
  const dust=new T.BufferGeometry();
  dust.setAttribute('position',new T.BufferAttribute(coords,3));
  const motes=new T.Points(dust,new T.PointsMaterial({
    color:0xffde9f,size:.022,transparent:true,opacity:.56,depthWrite:false,
    blending:T.AdditiveBlending
  }));
  scene.add(motes);
  const themes={
    scan:[0xb8dcff,0x4ab8ff,0x101a32,2.35],
    billing:[0xffdf99,0xffb124,0x291712,3.7],
    door:[0xffd4a3,0x42cbdb,0x0a202a,2.86],
    desk:[0xfde8cb,0xffb462,0x201712,2.6],
    arena:[0xffebd9,0x46eaff,0x0a1226,2.46],
    terms:[0xffccb4,0xff3726,0x240f25,2.34],
    won:[0xf8e6bf,0x64ffcc,0x123439,3.4]
  };
  let current;
  return (theme,beat,eye,watched,pulse)=>{
    if(theme!==current){
      current=theme;
      const arena=theme==='arena';
      windows.visible=frames.visible=!arena;
      if(arena){
        sun.position.set(-6,11,7);
        sun.target.position.set(0,1,0);
        back.position.set(-4.65,3.8,-1.45);
        fill.position.set(6.2,5.2,2.7);
      } else {
        sun.position.set(-12,10,-.5);
        sun.target.position.set(0,2,-3.14);
        back.position.set(2.2,5,-3.5);
        fill.position.set(-1.3,4.9,3);
      }
      scene.fog.density=arena ? .019 : .028;
      fill.intensity=arena?36:23;
      fill.color.setHex(arena?0xff5936:theme==='scan'?0xd4edff:0xffd2a1);
      const [day,rim,fog,power]=themes[theme];
      sun.color.setHex(day);
      sun.intensity=power;
      back.color.setHex(rim);
      scene.fog.color.setHex(fog);
      panes.color.setHex(day).multiplyScalar(1.85);
      motes.material.color.setHex(0xffde9f);
      motes.material.opacity=.56;
    }
    motes.position.y=.18*Math.sin(beat*.71);
    motes.position.x=.2*Math.cos(beat*.51);
    back.intensity=(theme==='terms'?72:46)+pulse*53;
    if(theme==='scan'){
      // Keep the warm front light on the disguise. Throw the signal back
      // from the metalwork and haze, leaving the windows cool at all times.
      const waiting=eye.state==='WAIT';
      back.color.setHex(0x4ab8ff).lerp(eye.color,watched ? .96 : waiting ? .87 : .62);
      back.intensity=(eye.caught ? 104 : watched ? 87 : waiting ? 71 : 49)+pulse*57;
      scene.fog.color.setHex(eye.caught ? 0x5b101a : watched ? 0x370d21 : waiting ? 0x301e18 : 0x082330);
      sun.intensity=watched ? 1.64 : 2.35;
      motes.material.color.copy(eye.color);
      motes.material.opacity=watched ? .93 : .62;
    }
    scanner.intensity=0;
    if(theme==='arena'){
      back.intensity=81;
      scanner.position.set(-2,6,3);
      scanner.target.position.set(-3,0,0);
      scanner.angle=.65;
      scanner.intensity=112;
      scanner.color.setHex(0x97e9ff);
    } else if(watched){
      // Keep the pool of light the same size at either end of the walk.
      const range=eye.source.distanceTo(eye.target);
      scanner.angle=Math.atan2(eye.caught ? 1.37 : 1.82,range);
      scanner.intensity=(eye.caught ? 10 : 5.9)*range**scanner.decay;
      scanner.color.copy(eye.color);
      scanner.position.copy(eye.source);
      scanner.target.position.copy(eye.target);
    }
  };
}
