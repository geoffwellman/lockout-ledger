import * as T from 'three';
import { randomStream } from '../world/foundry.js';
import { scanProjection } from './scanProjection.js';

const pi=Math.PI, radius=1.26, limbus=.82;
const {damp,smoothstep}=T.MathUtils;

// A shared coordinate system for the porcelain-white globe and radial iris.
// Only the iris takes the signal colour, leaving the sclera and pupil neutral.
function eyeMap(iris){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const c=canvas.getContext('2d'), rand=randomStream(403);
  c.translate(256,256);
  const gradient=c.createRadialGradient(0,0,0,0,0,256);
  const stops=iris
    ? [[0,'#111'],[.29,'#4c4c4c'],[.36,'#fff'],[.46,'#999'],[.65,'#dadada'],[.89,'#727272'],[.97,'#111'],[1,'#050505']]
    : [[0,'#c3aba5'],[.65,'#d4c2ac'],[.7,'#fffae6'],[.81,'#f1ddca'],[.94,'#bd8680'],[1,'#583938']];
  for(const [t,col] of stops)gradient.addColorStop(t,col);
  c.fillStyle=gradient;
  c.fillRect(-256,-256,512,512);
  if(iris){
    for(let i=0;i<1300;i++){
      c.rotate(2*pi/1300);
      const start=66+rand()*62, end=138+rand()*106, bend=rand()*23-11;
      c.beginPath();c.moveTo(0,start);
      c.bezierCurveTo(bend,start+37,-bend,end-23,0,end);
      c.lineWidth=.65+rand()*3;
      c.strokeStyle=rand()>.55?'#ffffff85':'#09090994';
      c.stroke();
    }
  }else{
    for(let i=0;i<76;i++){
      c.rotate(2*pi/76);
      const trunk=i%5===0;
      c.beginPath();c.moveTo(0,256);
      let x=0;
      const limit=trunk ? 169+rand()*17 : 183+rand()*46;
      for(let y=248;y>limit;y-=7){
        x+=rand()*12-6;c.lineTo(x,y);
        if(rand()<.3){c.lineTo(x+rand()*32-16,y-12);c.moveTo(x,y);}
      }
      if(trunk){
        c.lineWidth=10;c.strokeStyle='#b838382c';c.stroke();
      }
      c.lineWidth=trunk ? 3.2 : .7+rand()*1.6;
      c.strokeStyle=trunk ? '#82212a97' : '#8b313349';c.stroke();
    }
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

// Cut the cornea out of the front of a sphere. Both shells share a local +Z
// optical axis, so the iris, capillaries and reflections travel with the gaze.
function shell(r,start,end){
  return new T.SphereGeometry(r,64,26,0,2*pi,start,end-start).rotateX(pi/2);
}

function irisGeometry(){
  // Dished annuli with identical topology. The inner edge moves, stretching
  // the fibres as the pupil dilates, while the dark limbal ring stays fixed.
  function disc(pupil,height=pupil){
    const geo=new T.RingGeometry(pupil,limbus,80,8);
    const {position,uv}=geo.attributes;
    for(let i=0;i<position.count;i++){
      const x=position.getX(i), y=position.getY(i), r=Math.hypot(x,y);
      const v=(r-pupil)/(limbus-pupil);
      position.setY(i,y/r*(height+(limbus-height)*v));
      position.setZ(i,.91+.048*v+.057*Math.sin(pi*v));
      uv.setXY(i,.5+x/r*(.15+.35*v),.5+y/r*(.15+.35*v));
    }
    geo.computeVertexNormals();
    return geo;
  }
  const relaxed=disc(.46), focused=disc(.135), slit=disc(.087,.58);
  relaxed.morphAttributes.position=[focused.attributes.position,slit.attributes.position];
  return relaxed;
}

export function makeWatchEye(root,brass,iron){
  const mount=new T.Group(), globe=new T.Group();
  root.add(mount);
  mount.position.set(0,3,.55);
  mount.add(globe);
  function piece(parent,geometry,material){
    const mesh=new T.Mesh(geometry,material);
    parent.add(mesh);
    return mesh;
  }
  const angle=Math.asin(limbus/radius);
  const white=shell(radius,angle,pi);
  const {position,uv}=white.attributes;
  for(let i=0;i<position.count;i++){
    uv.setXY(i,.5+position.getX(i)/(2*radius),.5+position.getY(i)/(2*radius));
  }
  const porcelain=eyeMap(false);
  const sclera=piece(globe,white,new T.MeshStandardMaterial({
    map:porcelain,roughness:.29,emissiveMap:porcelain,emissive:0xffe8d3,emissiveIntensity:.5
  }));
  const signal=new T.MeshBasicMaterial({color:0x51ffc0});
  piece(mount,new T.TorusGeometry(1.35,.045,10,80),signal).position.z=.26;
  piece(mount,new T.TorusGeometry(1.29,.053,10,80),brass).position.z=.26;
  const fibres=eyeMap(true);
  const iris=piece(globe,irisGeometry(),new T.MeshStandardMaterial({
    map:fibres,bumpMap:fibres,bumpScale:.012,emissiveMap:fibres,
    roughness:.41,emissiveIntensity:1.45
  }));
  piece(globe,new T.CircleGeometry(.67,64),new T.MeshBasicMaterial({color:0x03040c})).position.z=.883;
  const cornea=piece(globe,shell(1.29,0,angle),new T.MeshStandardMaterial({
    transparent:true,opacity:.033,depthWrite:false,roughness:.075,envMapIntensity:1.1
  }));
  cornea.renderOrder=2;
  // Narrow curved window reflections sit on the clear outer surface.
  const glint=new T.MeshBasicMaterial({color:0xfff7df});
  for(const [az,w] of [[5.17,.43],[5.69,.16]]){
    piece(globe,new T.SphereGeometry(1.298,14,4,az,w,.305,.1).rotateX(pi/2),glint);
  }
  const pin=piece(globe,new T.SphereGeometry(.047,12,8),glint);
  pin.position.set(.26,-.18,1.254);

  const lids=[1,-1].map(side=>{
    const hinge=new T.Group();
    mount.add(hinge);
    piece(hinge,new T.SphereGeometry(1.33,64,18,0,2*pi,side>0?0:pi/2,pi/2),iron);
    for(const offset of [0,.106]){
      const rim=piece(hinge,new T.TorusGeometry(Math.sqrt(1.33**2-offset**2),offset ? .013 : .04,8,80),brass);
      rim.rotation.x=pi/2;
      rim.position.y=side*offset;
    }
    return hinge;
  });
  for(const side of [-1,1]){
    const axle=piece(mount,new T.CylinderGeometry(.13,.13,.24,12),brass);
    axle.rotation.z=pi/2;axle.position.set(side*1.31,0,.05);
  }
  const projection=scanProjection(mount,signal.color);
  const {beam}=projection;
  const axis=new T.Vector3(), down=new T.Vector3(0,-1,0);
  const source=new T.Vector3(), target=new T.Vector3();
  let aperture=.56, pupil=0, slit=0;
  const eye={mount,cornea,update,source,target,color:signal.color,state:'GO',caught:false};
  function update(state,beat,dt,reduced,targetZ,caught=false){
    eye.state=state;
    eye.caught=caught;
    const watch=state==='STOP', waiting=state==='WAIT';
    signal.color.setHex(watch ? 0xff1308 : waiting ? 0xffb31e : 0x28ff95);
    iris.material.emissive.copy(signal.color);
    iris.material.color.copy(signal.color);
    iris.material.emissiveIntensity=caught ? 2.3 : watch ? 1.55 : 1.21;
    sclera.material.emissiveIntensity=watch ? .73 : .42;
    const blink=reduced ? 0 : 1-smoothstep(Math.abs(beat%3.45-.83),.023,.15);
    const gap=caught ? 1.46 : watch ? 1.18 : waiting ? .84 : .56-.525*blink;
    aperture=reduced ? gap : damp(aperture,gap,watch ? 28 : 23,dt);
    lids[0].rotation.x=-aperture;
    lids[1].rotation.x=aperture*(watch ? 1 : .9);
    // The pupil responds a fraction later than the mechanical lids.
    const focus=watch ? .69 : waiting ? .39 : reduced ? .06 : .06+.06*Math.sin(beat*4);
    pupil=reduced ? focus : damp(pupil,focus,9,dt);
    // Snap shut on the offending step, then relax back into a round pupil.
    slit=caught ? 1 : reduced ? 0 : damp(slit,0,22,dt);
    iris.morphTargetInfluences[0]=pupil*(1-slit);
    iris.morphTargetInfluences[1]=slit;
    // Look at the developer's head. The projected fan and actual spotlight
    // share an origin on the cornea and terminate at the same spot on the floor.
    mount.getWorldPosition(source);
    target.set(0,.045,targetZ);
    const depth=targetZ-source.z;
    projection.update(state,beat,reduced,depth,caught);
    const glance=reduced ? .39 : .44*Math.tanh(5*Math.sin(beat*2.2+.79))+.045*Math.sin(beat*8);
    const yaw=watch || waiting ? 0 : glance;
    const pitch=watch || waiting ? Math.atan2(source.y-1.55,depth) : -.09;
    globe.rotation.y=reduced ? yaw : damp(globe.rotation.y,yaw,19,dt);
    globe.rotation.x=reduced ? pitch : damp(globe.rotation.x,pitch,19,dt);
    if(watch){
      beam.position.set(0,0,1.3).applyQuaternion(globe.quaternion);
      source.add(beam.position);
      axis.subVectors(target,source);
      beam.scale.set(caught ? 1.16 : 1.6,axis.length(),1);
      beam.quaternion.setFromUnitVectors(down,axis.normalize());
    }
  }
  return eye;
}
