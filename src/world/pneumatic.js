import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { part, weld, PRESSURE } from './clockwork.js';
import { randomStream } from './fittings.js';

export const RETURN_TRAVEL = .65;
const pi=Math.PI, turn=2*pi;
const {smoothstep,smootherstep}=T.MathUtils;
const angle=p=>(p-.5)*1.43*pi;
const basic=color=>new T.MeshBasicMaterial({color});
const drum=(g,r,h,m,x,y,z,n=32)=>part(g,new T.CylinderGeometry(r,r,h,n),m,x,y,z);
const rim=(g,r,d,m,x,y,z)=>part(g,new T.TorusGeometry(r,d,8,40),m,x,y,z);
function block(g,w,h,d,m,x,y,z,r=.02) {
  return part(g,new RoundedBoxGeometry(w,h,d,1,r),m,x,y,z);
}
function pipe(g,m,r,points) {
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  return part(g,new T.TubeGeometry(path,points.length*5,r,12),m);
}

function print(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return {ctx:canvas.getContext('2d'),mat:new T.MeshBasicMaterial({map})};
}

// Draw the danger sector and the safe sector from the actual timing limits.
// Positive gauge travel is clockwise from the lower left of the dial.
function manometer() {
  const {ctx:c,mat}=print(768,768);
  c.translate(384,384);
  const wash=c.createRadialGradient(-52,-96,80,0,0,384);
  wash.addColorStop(0,'#fff4ce');wash.addColorStop(.83,'#e2c99c');wash.addColorStop(1,'#80614b');
  c.fillStyle=wash;c.fillRect(-384,-384,768,768);
  const random=randomStream(403);
  c.fillStyle='#51342322';
  for(let i=0;i<6800;i++)c.fillRect(random()*768-384,random()*768-384,1+random()*3,2);
  function band(r,width,color,a=0,b=1){
    c.beginPath();c.arc(0,0,r,angle(a)-pi/2,angle(b)-pi/2);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  band(335,4,'#42281c');
  band(290,55,'#a28663');
  band(290,57,'#b44029',PRESSURE.high);
  band(290,84,'#00855b',PRESSURE.low,PRESSURE.high);
  c.textAlign='center';
  c.textBaseline='middle';
  for(let i=0;i<=100;i++){
    const a=angle(i/100);
    c.save();
    c.rotate(a);
    c.fillStyle=i/100>=PRESSURE.low?'#fff7ce':'#281f18';
    c.fillRect(i%5?-1.6:-4,-316,i%5?3.2:8,i%10===0?57:i%5?18:34);
    c.restore();
    if(i%10===0){
      c.font='900 43px Arial';
      c.fillStyle='#2a2422';
      c.fillText(i,211*Math.sin(a),-211*Math.cos(a));
    }
  }
  c.fillStyle='#423223';c.font='bold 28px monospace';c.fillText('P S I',0,-102);
  c.font='900 40px Georgia';c.fillText('DEVREL',0,184);
  c.font='bold 22px monospace';c.fillText('PNEUMATIC POST',0,228);
  c.fillStyle='#962816';c.font='bold 32px monospace';c.fillText('№ 403',0,278);
  return mat;
}

function indicator(g) {
  const {ctx:c,mat}=print(768,144);
  part(g,new T.PlaneGeometry(1.39,.261),mat,0,1.59,.558);
  const lamp=new T.Color();
  return (title,sub,hex)=>{
    c.fillStyle='#050e11';c.fillRect(0,0,768,144);
    c.textAlign='center';
    c.fillStyle=hex;
    c.font='900 61px monospace';
    c.fillText(title,384,68,732);
    c.fillStyle='#ffe1ab';c.font='bold 30px monospace';
    c.fillText(sub,384,118,726);
    c.fillStyle='#040a102b';
    for(let y=0;y<144;y+=5)c.fillRect(0,y,768,1);
    mat.map.needsUpdate=true;
    return lamp.set(hex);
  };
}

function mail(g,brass,iron,light) {
  // The liner is a rolled dispatch inside two flanged compression seals.
  const {ctx:c,mat}=print(768,256);
  c.fillStyle='#d6ba83';c.fillRect(0,0,768,256);
  c.fillStyle='#4a291d';
  for(let i=0;i<8;i++)c.fillRect(7,28+27*i,732-i%3*42,4);
  c.fillStyle='#fff1bf';c.fillRect(263,9,242,238);
  c.lineWidth=8;c.strokeStyle='#64311c';c.strokeRect(287,43,194,119);
  c.beginPath();c.moveTo(288,44);c.lineTo(384,117);c.lineTo(480,44);c.stroke();
  c.font='bold 48px monospace';c.textAlign='center';c.fillText('DM–403',384,220);
  part(g,new T.CylinderGeometry(.247,.247,.335,40,1,true,-pi),mat);
  for(const sign of [-1,1]){
    drum(g,.269,.126,brass,0,sign*.216,0);
    drum(g,.278,.049,iron,0,sign*.285,0);
    drum(g,.247,.041,brass,0,sign*.328,0);
    drum(g,.216,.026,iron,0,sign*.358,0);
    drum(g,.274,.016,light,0,sign*.184,0);
    for(let i=0;i<12;i++){
      const a=i*turn/12;
      block(g,.049,.051,.022,iron,.267*Math.sin(a),sign*.236,.267*Math.cos(a),.006).rotation.y=a;
    }
  }
  return weld(g);
}

function vitreous() {
  // Narrow reflected mullions. Leave the centre clear enough to see the post.
  const {ctx:c,mat}=print(512,64);
  c.fillStyle='#83e1df12';c.fillRect(0,0,512,64);
  for(const [x,width,alpha] of [[.16,32,.29],[.29,8,.64],[.33,3,.45],[.72,54,.21],[.78,6,.61],[.92,12,.41]]){
    c.fillStyle='rgba(184,240,255,'+alpha+')';
    c.fillRect(512*x,0,width,64);
  }
  mat.transparent=true;mat.depthWrite=false;
  return mat;
}

export function postalEngine(world) {
  const {iron,brass,copper,engraved,drawer}=world.finishes;
  const group=new T.Group(), frame=new T.Group();
  group.position.set(6.85,0,-11.5);
  group.rotation.y=-pi/2;
  group.add(frame);
  const enamel=drawer.clone();
  enamel.color.setHex(0x739d98);
  const steel=iron.clone();steel.color.setHex(0x69737c);
  const red=copper.clone();red.color.setHex(0xa93620);red.metalness=.46;
  const light=new T.PointLight(0x77ffe0,5.3,6.5,1.45);
  light.position.set(.68,2.13,1.03);
  group.add(light);
  const lamp=basic(0x65ffda),glass=vitreous();
  function bore(x,z,r,lo,hi){
    part(frame,new T.CylinderGeometry(r,r,hi-lo,40,1,true,-pi),glass,x,(lo+hi)/2,z);
  }
  // Keep each bore continuous when viewed from below during launch.
  function sleeve(x,y,z,r,h,material,boreRadius=.336){
    part(frame,new T.CylinderGeometry(r,r,h,40,1,true),material,x,y,z);
    for (const sign of [-1,1]) {
      part(frame,new T.RingGeometry(boreRadius,r,40),material,x,y+sign*h/2,z).rotation.x=-sign*pi/2;
    }
  }
  function flange(x,y,z,r){
    sleeve(x,y,z,r,.108,iron);
    for(const sign of [-1,1])sleeve(x,y+sign*.06,z,r+.015,.029,brass);
    for(let i=0;i<10;i++){
      const a=turn*i/10;
      drum(frame,.024,.028,steel,x+Math.sin(a)*(r-.032),y+.086,z+Math.cos(a)*(r-.032),6);
    }
  }
  // Fluted pump housing and a bolted base, backed by two cast risers.
  drum(frame,.87,.17,iron,0,.091,0,12);
  drum(frame,.83,.046,brass,0,.19,0,12);
  drum(frame,.73,.125,steel,0,.264,0,12);
  block(frame,1.39,1.28,.87,enamel,0,.895,-.028,.122);
  for(const s of [-1,1]){
    block(frame,.17,1.11,.68,iron,s*.657,.855,0);
    for(let i=0;i<3;i++)block(frame,.025,1.047,.039,brass,s*(.599+i*.052),.845,.356,.008);
    block(frame,.112,1.72,.22,steel,s*.535,2.087,-.333);
    pipe(frame,copper,.064,[[s*.66,.42,0],[s*.9,.51,.022],[s*.97,.72,.033],[s*.97,1.08,.033],[s*.82,1.22,.01],[s*.68,1.26,0]]);
    for(const y of [.74,.96])drum(frame,.091,.065,brass,s*.97,y,.033,10);
    block(frame,.15,.064,.37,brass,s*.68,1.38,.19);
    for(let i=0;i<5;i++)block(frame,.135,.031,.044,steel,s*.56,.45+i*.087,.416);
  }
  block(frame,1.63,.41,.97,iron,0,1.598,.008,.066);
  block(frame,1.56,.341,.061,brass,0,1.59,.519,.032);
  const readout=indicator(frame);
  for(const s of [-1,1])for(const y of [1.49,1.69]){
    drum(frame,.022,.03,iron,s*.74,y,.556,6).rotation.x=pi/2;
  }
  const dialY=.887;
  for(const [r,z,m] of [[.568,.444,iron],[.54,.496,engraved],[.506,.55,brass],[.475,.59,iron]]){
    drum(frame,r,.078,m,0,dialY,z,48).rotation.x=pi/2;
  }
  part(frame,new T.CircleGeometry(.446,64),manometer(),0,dialY,.635);
  rim(frame,.457,.022,brass,0,dialY,.637);
  for(let i=0;i<12;i++){
    const a=i*turn/12;
    drum(frame,.023,.041,steel,.504*Math.sin(a),dialY+.504*Math.cos(a),.59,6).rotation.x=pi/2;
  }
  const needle=new T.Group();
  part(needle,new T.ConeGeometry(.026,.475,6).translate(0,.157,0),basic(0x9e150d));
  drum(needle,.055,.045,iron,0,0,.025).rotation.x=pi/2;
  drum(needle,.03,.052,brass,0,0,.036).rotation.x=pi/2;
  needle.position.set(0,dialY,.655);
  group.add(needle);
  // Discharge barrel and a smaller return line with independent collars.
  bore(0,0,.337,1.84,12);
  bore(.751,-.02,.159,1.8,12);
  for(const y of [1.86,2.981,4.71,6.53,8.35,10.17,11.97]){
    flange(0,y,0,.432);
    sleeve(0,y+.111,0,.36,.032,lamp);
    sleeve(.751,y,-.02,.208,.115,brass,.158);
    sleeve(.751,y-.028,-.02,.21,.036,steel,.158);
    block(frame,1.59,.11,.19,iron,.12,y,-.37);
  }
  for(const s of [-1,1]){
    drum(frame,.028,10,steel,s*.357,6.85,-.195);
    drum(frame,.034,1.01,brass,s*.365,2.415,.063);
    for(const y of [2.017,2.84])drum(frame,.063,.114,iron,s*.365,y,.063,8);
  }
  // Enamel route plate bolted across the return line's lower coupling.
  const tag=print(256,96);
  tag.ctx.fillStyle='#162321';tag.ctx.fillRect(0,0,256,96);
  tag.ctx.strokeStyle='#cc9950';tag.ctx.lineWidth=9;tag.ctx.strokeRect(4,4,248,88);
  tag.ctx.fillStyle='#ffe1aa';tag.ctx.font='bold 71px monospace';
  tag.ctx.fillText('↓ 02',40,72);
  block(frame,.46,.18,.114,iron,.751,1.915,.161);
  part(frame,new T.PlaneGeometry(.44,.165),tag.mat,.751,1.915,.22);
  // Pressure feed, shut-off wheel, braided bypass and regulator.
  pipe(frame,copper,.104,[[-.63,1.77,0],[-.76,1.98,0],[-.76,2.59,0],[-.65,2.8,0],[-.37,2.88,0]]);
  pipe(frame,steel,.052,[[-.7,1.44,-.12],[-1.06,1.62,-.16],[-1.11,2.18,-.2],[-.84,2.49,-.12]]);
  for(const y of [2.07,2.45,2.58])drum(frame,.134,.063,brass,-.756,y,0,12);
  drum(frame,.072,9,iron,-.52,7.45,-.13);
  const wheel=new T.Group();
  rim(wheel,.212,.038,red,0,0,0);
  for(let i=0;i<4;i++)block(wheel,.028,.39,.034,red,0,0,0,.008).rotation.z=i*pi/4;
  drum(wheel,.07,.13,brass,0,0,0,8).rotation.x=pi/2;
  block(wheel,.043,.058,.054,brass,0,.206,0);
  wheel.position.set(-.759,2.263,.24);
  drum(frame,.093,.24,iron,-.759,2.263,.106).rotation.x=pi/2;
  group.add(weld(wheel));
  // A green pilot lamp stays on even if the last DM went unanswered.
  const pilot=basic(0x41ffbf);
  pilot.color.multiplyScalar(2.6);
  for (const s of [-1,1]) {
    block(frame,.038,.73,.04,pilot,s*.536,2.398,-.193);
    for(const y of [2.01,2.79])block(frame,.092,.061,.062,brass,s*.536,y,-.193);
  }
  const vent=world.makeRadialGlowTexture('#d8e7ed');
  const clouds=[-1,1].map(s=>{
    const vapor=new T.Sprite(new T.SpriteMaterial({map:vent,transparent:true,depthWrite:false}));
    vapor.position.x=s;
    group.add(vapor);
    return vapor;
  });
  const plunger=drum(group,.289,.236,engraved,0,1.933,0);
  const capsule=mail(new T.Group(),brass,steel,lamp);
  const reply=mail(new T.Group(),red,brass,lamp);
  reply.scale.setScalar(.48);
  group.add(capsule,reply);
  // Worn floor guide with cutouts leaves the floor visible through it.
  const guide=new T.Group();
  for(let i=0;i<16;i++){
    part(guide,new T.RingGeometry(1.021,1.067,8,1,i*turn/16,.326),lamp,0,0,0);
    part(guide,new T.RingGeometry(1.08,1.22,8,1,i*turn/16,.024),brass,0,0,0);
  }
  guide.position.set(0,.021,1.19);guide.rotation.x=-pi/2;
  group.add(weld(guide));
  weld(frame);
  world.scene.add(group);
  const station={group,pos:group.position,light};
  station.status=(title,sub,hex)=>{
    const color=readout(title,sub,hex);
    lamp.color.copy(color).multiplyScalar(1.7);
    light.color.copy(color);
  };
  station.status('DEVREL POST','DM AN ENGINEER', '#50ffce');
  // Frame the dial from either approach without changing the player's aim.
  station.frame=(camera,flight)=>{
    const lift=world.reducedMotion ? 0 : smoothstep(flight,.16,.84)*(1-smoothstep(flight,.9,1.46));
    const distance=Math.max(camera.aspect>1.9 ? 3.95 : 3.55,.66+1.91/camera.aspect);
    camera.position.set(group.position.x-distance,1.53+lift*1.2,group.position.z);
    camera.rotation.set(.83*lift-(camera.aspect>1.9 ? .067 : .02),-pi/2,0,'YXZ');
  };
  station.animate=(time,charge,flight,replyTime)=>{
    const quiet=world.reducedMotion;
    const p=charge ?? (quiet ? .05 : .055+.016*Math.sin(time*2));
    needle.rotation.z=-angle(p);
    wheel.rotation.z=-p*5;
    const kick=quiet||flight<0 ? 0 : Math.sin(pi*Math.min(1,flight/.36));
    plunger.position.y=1.954-.08*p+.145*kick;
    const u=flight<0 ? 0 : Math.max(0,flight-.084);
    capsule.position.y=flight<0 ? 2.435-.08*p : flight<1.4
      ? 2.43+13.2*u*u+.15*kick : 1.25+1.18*smootherstep(flight,1.4,1.8);
    capsule.visible=capsule.position.y<12;
    capsule.rotation.y=flight<1.4&&!quiet ? u*u*8 : 0;
    reply.visible=replyTime>=0;
    if(reply.visible){
      const fall=quiet?1:smoothstep(replyTime,0,RETURN_TRAVEL);
      reply.position.set(.751,2.20+2.28*(1-fall),-.02);
      reply.rotation.y=quiet?0:(1-fall)*turn;
    }
    light.intensity=3.6+p*2.1+kick*6;
    for(const [i,cloud] of clouds.entries()){
      const s=i?1:-1;
      const t=quiet?0:Math.max(0,Math.min(1,flight/.8));
      cloud.visible=t>0 && t<1;
      if(!cloud.visible)continue;
      cloud.material.opacity=.62*Math.sin(pi*t)*(1-t);
      cloud.position.set(s*(.73+.7*t),1.31+.79*t*t,.18);
      cloud.scale.set(1.42*t+.28,.2+t,1);
    }
  };
  return station;
}
