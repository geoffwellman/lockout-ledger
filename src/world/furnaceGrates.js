import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fittings, randomStream } from './foundry.js';

export const gratePositions=[-11,-2,8,20,32,44];
const halfWidth=.94,halfLength=.49;

// The paving, rim, steam and machinery share their positions. Map the cut
// stone in hall space so the joints still line up on either side of each pit.
export function hallFloor(width,length,centre,hatch){
  const outline=new T.Shape();
  function rectangle(path,x,z,w,h){
    path.moveTo(x-w,z-h);path.lineTo(x+w,z-h);
    path.lineTo(x+w,z+h);path.lineTo(x-w,z+h);path.closePath();
    return path;
  }
  rectangle(outline,0,0,width/2,length/2);
  for(const z of gratePositions){
    outline.holes.push(rectangle(new T.Path(),0,centre-z,halfWidth,halfLength));
  }
  outline.holes.push(rectangle(new T.Path(),hatch.x,centre-hatch.z,hatch.r,hatch.r));
  const geo=new T.ShapeGeometry(outline);
  const {position,uv}=geo.attributes;
  for(let i=0;i<position.count;i++){
    uv.setXY(i,.5+position.getX(i)/width,.5+position.getY(i)/length);
  }
  return geo;
}

function slag(){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=256;
  const c=canvas.getContext('2d'), rand=randomStream(403);
  c.fillStyle='#72200b';c.fillRect(0,0,512,256);
  for(let i=0;i<1700;i++){
    const x=rand()*512,y=rand()*256,r=4+rand()*19;
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,rand()<.55?'#ffdc72':'#ff5e16');
    g.addColorStop(.53,'#fa3b09bc');g.addColorStop(1,'#48070700');
    c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
    c.fillStyle=rand()<.53?'#1e1312c0':'#4f140eb0';
    c.beginPath();c.ellipse(x,y,r*.66,r*.43,rand()*Math.PI,0,Math.PI*2);c.fill();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map});
}

// Pitch each swept blade around its root. The two rotors in each pit share
// one geometry and all twelve turn in a single instanced draw.
function impellers(parent,material){
  const blade=new T.Shape();
  blade.moveTo(.062,-.035);
  blade.quadraticCurveTo(.2,-.023,.318,-.206);
  blade.lineTo(.373,-.045);
  blade.quadraticCurveTo(.28,.061,.057,.035);
  blade.closePath();
  const bladeGeo=new T.ExtrudeGeometry(blade,{depth:.012,bevelEnabled:false,curveSegments:5});
  bladeGeo.rotateX(-Math.PI/2+.23);
  const blades=Array.from({length:6},(_,i)=>bladeGeo.clone().rotateY(i*Math.PI/3));
  const fans=new T.InstancedMesh(mergeGeometries(blades),material,gratePositions.length*2);
  fans.instanceMatrix.setUsage(T.DynamicDrawUsage);
  parent.add(fans);
  const matrix=new T.Matrix4();
  function spin(time){
    for(let i=0;i<fans.count;i++){
      const side=i%2 ? 1 : -1;
      matrix.makeRotationY(i*1.32+time*side*(.96+.09*(i%4)));
      matrix.setPosition(side*.45,-.27,gratePositions[Math.floor(i/2)]);
      fans.setMatrixAt(i,matrix);
    }
    fans.instanceMatrix.needsUpdate=true;
  }
  spin(0);
  return spin;
}

export function furnaceGrates(world){
  const root=new T.Group();
  world.scene.add(root);
  const {iron,copper}=world.finishes;
  const box=new T.BoxGeometry(), tube=new T.CylinderGeometry(1,1,1,12);
  const steel=iron.clone();
  steel.color.setHex(0xf3e9dd);
  const sides=iron.clone();
  sides.emissiveMap=iron.map;
  sides.emissive.setHex(0xf14a15);
  const grate=fittings(root,box,steel,false);
  const lining=fittings(root,box,sides,false);
  const studs=fittings(root,new T.CylinderGeometry(1,1,1,6),copper,false);
  const pipes=fittings(root,tube,copper,false);
  const casings=fittings(root,new T.TorusGeometry(.395,.024,6,40),steel,false);
  const fuel=slag();
  const coals=fittings(root,new T.PlaneGeometry(),fuel,false);
  const hot=new T.MeshBasicMaterial({color:0xff6a23});
  const strips=fittings(root,box,hot,false);
  for(const [index,z] of gratePositions.entries()){
    const tone=[0xffe2c7,0xddeaff,0xdba78c][index%3];
    for(const s of [-1,1]){
      // Keep all the hardware below the VIP carpet at 4 cm.
      grate(s*1,-.025,z,.16,.098,1.29,0,0,0,tone);
      grate(0,-.025,z+s*.551,1.86,.098,.159,0,0,0,tone);
      for(let i=-3;i<=3;i++)studs(i*.32,.025,z+s*.55,.032,.021,.032);
      for(const offset of [-.28,0,.28])studs(s, .025,z+offset,.029,.021,.029);
      lining(s*.967,-.39,z,.06,.79,1);
      lining(0,-.39,z+s*.518,1.94,.79,.06);
      pipes(0,-.148,z+s*.416,.038,1.88,.038,0,0,Math.PI/2);
      strips(0,-.375,z+s*.477,1.82,.054,.012);
      casings(s*.45,-.255,z,1,1,1,-Math.PI/2);
      pipes(s*.45,-.303,z,.104,.175,.104);
      studs(s*.45,-.198,z,.066,.047,.066);
      grate(s*.45,-.407,z,.105,.093,.98);
    }
    for(let i=-6;i<=6;i++){
      grate(i*.146,-.008,z,.052,.066,1.004);
    }
    for(const dz of [-.245,.245])grate(0,-.057,z+dz,1.89,.036,.032);
    coals(0,-.77,z,1.92,1,1,-Math.PI/2,0,index%2*Math.PI,tone);
  }
  for(const batch of [grate,lining,studs,pipes,casings,coals,strips])batch.finish();
  const spin=impellers(root,steel);
  // One point batch for all six furnaces. Cinders rise through the slots
  // in staggered bursts and cool to dull red before turning to ash.
  const rand=randomStream(1924);
  const ids=[];
  for(const z of gratePositions)for(let i=0;i<(world.mobile?12:30);i++){
    ids.push((Math.floor(rand()*12)-5.5)*.146,rand(),z+rand()*.7-.35);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(ids,3));
  const uniforms={clock:{value:0},height:{value:1}};
  const cinders=new T.Points(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float clock,height;
      varying float heat;
      void main(){
        float seed=position.y;
        float t=fract(clock*(.39+seed*.37)+seed*37.);
        float rise=t*(1.5-.6*t);
        vec3 p=vec3(position.x+.14*t*sin(17.*t+seed*51.),rise*(.42+seed*seed*1.6),position.z+.16*t*t);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        heat=(1.-smoothstep(.13,.83,t))*smoothstep(.0,.06,t)*(.58+.42*sin(seed*86.+clock*4.));
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(height*.017/max(1.,-mv.z),1.,8.);
      }`,
    fragmentShader:`
      varying float heat;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        float glow=1.-smoothstep(.03,.48,length(uv*vec2(1.6,1.)));
        gl_FragColor=vec4(2.9,.44+.82*heat,.065,heat*glow);
      }`
  }));
  cinders.visible=!world.reducedMotion;
  root.add(cinders);
  return time=>{
    root.visible=!world.vipCarpetGroup.visible;
    if(!root.visible || world.reducedMotion)return;
    uniforms.clock.value=time;
    uniforms.height.value=world.canvas.height;
    spin(time);
    const heat=.96+.1*Math.sin(4.3*time)+.042*Math.sin(10.8*time);
    fuel.color.setScalar(heat*1.55);
    sides.emissiveIntensity=heat*2.5;
  };
}
