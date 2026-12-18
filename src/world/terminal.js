import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fittings } from './fittings.js';
import { collar } from './mouldings.js';

// A clerk's terminal: pedestal desk, hooded cathode cabinet, round-key
// board, ticket printer and a banker's lamp. Local +X faces the aisle.
const deskTop=1.055, screenY=1.635, screenW=1.16, screenH=.56, face=.2;
// Inner wall, flat brass face, chamfer and a dark return to the cabinet.
const bezel=[[0,0,'d'],[0,.05,'g'],[.03,.055,'g'],[.064,.036,'g'],[.078,.03,'d'],[.078,0,'d'],[0,0,'d']];

function tint(geometry,hex,gain=1){
  const geo=geometry.index ? geometry.toNonIndexed() : geometry;
  const c=new T.Color(hex), n=geo.attributes.position.count, rgb=new Float32Array(n*3);
  for(let i=0;i<n;i++)rgb.set([c.r*gain,c.g*gain,c.b*gain],i*3);
  geo.setAttribute('color',new T.BufferAttribute(rgb,3));
  return geo;
}
const box=(w,h,d,x,y,z,hex)=>tint(new T.BoxGeometry(w,h,d).translate(x,y,z),hex);
const drum=(r,h,x,y,z,hex,sides=12,top=r)=>tint(new T.CylinderGeometry(top,r,h,sides).translate(x,y,z),hex);
const pipe=(points,r,hex,steps=14)=>tint(new T.TubeGeometry(
  new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),steps,r,6),hex);

// Four pages of bad news, stacked in one sheet. Each cabinet starts on a
// different page, so a row of them never reads as one picture.
function pages(){
  const c=document.createElement('canvas');
  c.width=512;c.height=1024;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#070a09';ctx.fillRect(0,0,512,1024);
  const amber='#ffb24d', green='#7dffa8', red='#ff6a4d', dim='#a8702c';
  const row=(page,y,text,colour=amber,font='bold 25px monospace',x=34)=>{
    ctx.font=font;ctx.fillStyle=colour;ctx.textAlign=x===256?'center':'left';
    ctx.fillText(text,x,page*256+y);
  };
  row(0,150,'403',amber,'bold 132px monospace',256);
  row(0,206,'RETRY IN 72 YRS',amber,'bold 30px monospace',256);
  row(1,62,'> appeal --status',dim);
  row(1,106,'PERMISSION_DENIED',red,'bold 34px monospace');
  row(1,148,'reason ....... [CLASSIFIED]');
  row(1,186,'human review . NONE');
  row(1,224,'> \u2588',dim);
  row(2,66,'BILLING ......',dim);row(2,66,'ACTIVE',green,'bold 25px monospace',330);
  row(2,110,'INVOICE ......',dim);row(2,110,'PAID',green,'bold 25px monospace',330);
  row(2,154,'ACCESS .......',dim);row(2,154,'REVOKED',red,'bold 25px monospace',330);
  row(2,198,'REFUND .......',dim);row(2,198,'403',red,'bold 25px monospace',330);
  row(3,58,'QUEUE POSITION',dim,'bold 24px monospace',256);
  row(3,158,'2,112',amber,'bold 104px monospace',256);
  row(3,214,'HUMANS ON DUTY: 0',red,'bold 26px monospace',256);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function cathode(){
  const uniforms={uTime:{value:0},uCalm:{value:0}};
  const material=new T.MeshBasicMaterial({map:pages()});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying float vPhase;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      #ifdef USE_INSTANCING
        vPhase=fract(instanceMatrix[3].z*.173+instanceMatrix[3].x*.31);
      #else
        vPhase=0.;
      #endif`);
    shader.fragmentShader='uniform float uTime,uCalm;\nvarying float vPhase;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      float clock=uTime*.15+vPhase*4.;
      float page=floor(mod(clock,4.));
      vec2 st=vMapUv;
      // The picture tears for a moment while the next page loads.
      float tear=(1.-uCalm)*step(fract(clock),.03)*(fract(sin(floor(st.y*26.)+page*7.)*43758.5)-.5)*.14;
      vec4 lit=texture2D(map,vec2(clamp(st.x+tear,0.,1.),(st.y+3.-page)/4.));
      float scan=.78+.22*sin(st.y*471.);
      float roll=1.+(1.-uCalm)*.28*(1.-smoothstep(0.,.1,fract(st.y+uTime*.13+vPhase)));
      float hum=1.+(1.-uCalm)*(.05*sin(uTime*55.+vPhase*40.)-.55*pow(max(0.,cos(uTime*2.5+vPhase*17.)),80.));
      vec2 q=st-.5;
      float corner=1.-dot(q,q)*1.7;
      diffuseColor.rgb*=(lit.rgb*scan*roll+vec3(.03,.019,.007))*corner*hum*1.3;
      // The hall's windows, caught in the curve of the glass.
      diffuseColor.rgb+=vec3(.028,.036,.044)*smoothstep(.45,1.05,st.y+st.x*.32);`);
  };
  return {material,uniforms};
}

function halo(){
  const c=document.createElement('canvas');
  c.width=c.height=64;
  const ctx=c.getContext('2d'), fade=ctx.createRadialGradient(32,32,0,32,32,32);
  fade.addColorStop(0,'#fff');fade.addColorStop(.45,'#5a5a5a');fade.addColorStop(1,'#000');
  ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map,vertexColors:true,blending:T.AdditiveBlending,depthWrite:false,transparent:true});
}

export function terminals(world){
  const {scene,mobile}=world, sides=mobile?8:12;
  const wood=[], iron=[], matte=[], lamp=[], spill=[];

  // Pedestal desk with a kneehole and three drawers a side.
  wood.push(box(1.3,.07,2.24,0,deskTop-.035,0,0xffffff),box(1.22,.035,2.16,0,deskTop-.085,0,0x8d8680),
    box(.04,.6,.88,-.5,.62,0,0x9a938c));
  for(const z of [-.74,.74]){
    wood.push(box(1.12,.9,.62,-.02,.51,z,0xa39c95),box(1.16,.07,.66,-.02,.035,z,0x5c5650));
    for(let i=0;i<3;i++){
      const y=.21+.285*i;
      wood.push(box(.03,.25,.53,.55,y,z,0xffffff));
      iron.push(tint(new T.SphereGeometry(.024,8,6).translate(.585,y,z),0xffbd70),
        box(.008,.05,.16,.568,y+.075,z,0xc38c49));
    }
  }
  // Stool, pushed in at an angle.
  wood.push(drum(.19,.05,.94,.63,.26,0xd8cfc4,sides,.2));
  for(let i=0;i<3;i++){
    const a=i*2.094+.5, leg=new T.CylinderGeometry(.016,.021,.64,6).rotateZ(.2).rotateY(-a)
      .translate(.94+Math.cos(a)*.17,.31,.26+Math.sin(a)*.17);
    wood.push(tint(leg,0x8d8680));
  }
  iron.push(tint(new T.TorusGeometry(.17,.011,6,18).rotateX(Math.PI/2).translate(.94,.24,.26),0xc38c49));

  // Tarnished: the mouldings' brass tone is for polished rail.
  const frame=collar(screenH,screenW,bezel);
  frame.attributes.color.array.forEach((v,i,a)=>a[i]=v*.6);
  // Cabinet, tapering to the back like the tube inside it.
  const shell=new T.BoxGeometry(.78,.9,1.46,2,1,1), at=shell.attributes.position;
  for(let i=0;i<at.count;i++){
    const squeeze=at.getX(i)<-.3 ? .68 : at.getX(i)<.3 ? .9 : 1;
    at.setY(i,-.45+(at.getY(i)+.45)*squeeze);
    at.setZ(i,at.getZ(i)*squeeze);
  }
  shell.computeVertexNormals();
  iron.push(tint(shell.translate(face-.39,deskTop+.51,0),0x2c3a47),
    box(.62,.06,1.2,-.16,deskTop+.03,0,0x1b2027),
    box(.13,.03,1.52,face+.045,deskTop+.975,0,0x6f5230),
    // The collar brings its own brass and iron tones.
    frame.rotateZ(-Math.PI/2).translate(face,screenY,0));
  for(const z of [-.46,-.3,-.14])iron.push(tint(new T.CylinderGeometry(.034,.04,.045,sides)
    .rotateZ(-Math.PI/2).translate(face+.022,deskTop+.14,z),0xffbd70));
  iron.push(box(.008,.07,.36,face+.004,deskTop+.14,.2,0xc38c49),
    pipe([[face-.76,1.5,.32],[face-.86,1.3,.34],[face-.87,.7,.36],[face-.86,0,.36]],.024,0x15181c));
  lamp.push(tint(new T.SphereGeometry(.022,8,6).translate(face+.012,deskTop+.14,.5),0xff3b1f,2.4));

  // Sloped keyboard with round ivory keys on brass rims.
  const board=[box(.37,.05,1,0,0,0,0x23282f),box(.018,.03,1,.19,-.004,0,0xc38c49)], keys=[];
  for(let r=0;r<4;r++)for(let k=-5;k<=5;k++){
    const x=-.125+.082*r, z=k*.082+[-.03,-.01,.012,.03][r];
    if(r===3 && Math.abs(k)<3)continue;
    const colour=r===0 && k===5 ? 0xc5341c : 0xefe2bd;
    keys.push(drum(.029,.02,x,.046,z,colour,mobile?6:10));
    if(!mobile)board.push(drum(.034,.012,x,.031,z,0xc38c49,10));
  }
  keys.push(box(.05,.018,.4,.121,.045,.012,0xefe2bd));
  const tilt=new T.Matrix4().makeRotationZ(-.13).setPosition(.43,deskTop+.062,0);
  iron.push(mergeGeometries(board).applyMatrix4(tilt));
  matte.push(mergeGeometries(keys).applyMatrix4(tilt));

  // Ticket printer with the latest refusal curling over the edge.
  iron.push(box(.22,.13,.24,.06,deskTop+.065,.93,0x2c3a47),box(.03,.012,.14,.16,deskTop+.118,.93,0xc38c49));
  const tape=new T.CatmullRomCurve3([[.15,.125],[.26,.06],[.4,.008],[.6,.006],[.655,-.01],[.668,-.12],[.655,-.27]]
    .map(([x,y])=>new T.Vector3(x,deskTop+y,.93)));
  const strip=new T.PlaneGeometry(1,.1,18,1), sp=strip.attributes.position;
  for(let i=0;i<sp.count;i++){
    const p=tape.getPoint(sp.getX(i)+.5);
    sp.setXYZ(i,p.x,p.y,p.z-sp.getY(i));
  }
  strip.computeVertexNormals();
  matte.push(tint(strip,0xf2e3bf),drum(.046,.1,.36,deskTop+.05,-.84,0xd9ccab,sides),
    drum(.04,.004,.36,deskTop+.101,-.84,0x2c1811,sides));
  for(let i=0;i<5;i++)matte.push(tint(new T.BoxGeometry(.3,.004,.21).rotateY(.12*i-.2)
    .translate(-.02,deskTop+.004+i*.005,-.93),i%2 ? 0xe9dcbb : 0xf6ecd0));

  // Banker's lamp over the paperwork.
  iron.push(drum(.08,.018,-.3,deskTop+.009,-.93,0xffbd70,sides,.06),
    pipe([[-.3,deskTop,-.93],[-.31,deskTop+.2,-.93],[-.24,deskTop+.33,-.93],[-.12,deskTop+.36,-.93]],.012,0xffbd70,10));
  // Emerald glass, darkest over the crown and brightest at the lip where
  // the bulb shows through.
  const shade=tint(new T.CylinderGeometry(.085,.085,.3,sides,1,false,0,Math.PI).rotateX(Math.PI/2).rotateZ(Math.PI/2),0x0c8a4f);
  const glow=shade.attributes.color, rise=shade.attributes.position;
  for(let i=0;i<glow.count;i++){
    const lip=1-rise.getY(i)/.085, gain=.3+1.25*lip*lip;
    glow.setXYZ(i,glow.getX(i)*gain,glow.getY(i)*gain,glow.getZ(i)*gain);
  }
  lamp.push(shade.translate(-.07,deskTop+.33,-.93),box(.05,.012,.24,-.07,deskTop+.345,-.93,0xffe2a8));
  lamp[lamp.length-1].attributes.color.array.forEach((v,i,a)=>a[i]=v*2.2);
  const pool=(w,d,x,y,z,hex,gain)=>tint(new T.PlaneGeometry(w,d).rotateX(-Math.PI/2).translate(x,y,z),hex,gain);
  spill.push(pool(.7,.8,-.05,deskTop+.012,-.93,0xffd9a0,.5),pool(1,1.7,.42,deskTop+.004,0,0xff9a3c,.34),
    pool(.5,1.2,0,.06,0,0xff9a3c,.3).applyMatrix4(tilt));

  // Bulged glass, set just inside the bezel.
  const glass=new T.PlaneGeometry(screenW,screenH,12,6).rotateY(Math.PI/2), gp=glass.attributes.position;
  for(let i=0;i<gp.count;i++){
    const u=gp.getZ(i)/(screenW/2), v=gp.getY(i)/(screenH/2);
    gp.setX(i,.034*(1-.5*(u*u+v*v)));
  }
  glass.computeVertexNormals();
  glass.translate(face+.004,screenY,0);

  const walnut=world.finishes.walnut.clone();
  walnut.vertexColors=true;
  // French polish gone dull: the desk should sit back from the brass.
  walnut.color.multiplyScalar(.52);
  const cast=new T.MeshStandardMaterial({color:0xffffff,...world.patina,vertexColors:true});
  const paper=new T.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:0});
  const bright=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const tube=cathode();
  const batches=[
    fittings(scene,mergeGeometries(wood),walnut),
    fittings(scene,mergeGeometries(iron),cast),
    fittings(scene,mergeGeometries(matte),paper,false),
    fittings(scene,mergeGeometries(lamp),bright,false),
    fittings(scene,mergeGeometries(spill),halo(),false),
    fittings(scene,glass,tube.material,false)
  ];
  return {
    // side is +1 against the east wall and -1 against the west.
    place(x,z,side){
      for(const batch of batches)batch(x,0,z,1,1,1,0,side>0 ? Math.PI : 0,0);
    },
    finish(){
      for(const batch of batches)batch.finish();
      return (time,calm)=>{
        tube.uniforms.uTime.value=time;
        tube.uniforms.uCalm.value=calm ? 1 : 0;
      };
    }
  };
}
