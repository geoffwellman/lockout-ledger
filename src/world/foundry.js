import { randomStream, fittings } from './fittings.js';
import { rainTracks, enamelDrawers } from './wear.js';
import { clearOfFittings } from './aisle.js';
import { windowLight } from './clerestoryLight.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { surround, band, capital, collar, gusset, ledge, plinth, rivet } from './mouldings.js';
import { dadoHeight } from './wallPaint.js';
import { terminals } from './terminal.js';
import * as T from 'three';

export { randomStream, fittings };

function skyline(){
  const c=document.createElement('canvas');
  c.width=1536;c.height=512;
  const ctx=c.getContext('2d'),rand=randomStream(403);
  const sky=ctx.createLinearGradient(0,0,0,512);
  sky.addColorStop(0,'#8fa7b3');sky.addColorStop(.44,'#fff7da');sky.addColorStop(1,'#e99954');
  ctx.fillStyle=sky;ctx.fillRect(0,0,1536,512);
  for(let layer=0;layer<3;layer++){
    ctx.fillStyle=ctx.strokeStyle=['#d2b99a','#a08976','#504e51'][layer];
    for(let x=0;x<1536;x+=34+rand()*61){
      const y=284+layer*69-rand()*83;
      ctx.fillRect(x,y,99,512-y);
      ctx.fillRect(x-3,y-4,105,5);
      const h=52+rand()*159;
      ctx.fillRect(x+14,y-h,13,h);
      for(let j=0;j<4;j++)ctx.fillRect(x+11,y-h+j*9,19,4);
      for(let k=0;k<2;k++){
        ctx.beginPath();ctx.moveTo(x+20,y-h+21+k*6);
        ctx.quadraticCurveTo(x+109,y+32,x+240,y-85);ctx.stroke();
      }
      if(layer===2){
        ctx.fillStyle='#ffdb93';
        for(let j=0;j<9;j++)if(rand()<.6)ctx.fillRect(x+5+j*8,y+9,4,8);
        ctx.fillStyle=ctx.strokeStyle;
      }
    }
  }
  const map=new T.CanvasTexture(c);
  map.wrapS=T.RepeatWrapping;
  map.colorSpace=T.SRGBColorSpace;
  return map;
}

// The distant stacks shift behind the nearby iron as the player walks.
export function clerestory(scene,bays,iron,brass,mobile,brick=iron) {
  const stone=fittings(scene,new T.BoxGeometry(),iron,false);
  // Each sill spans from pier to pier on a pair of pierced brackets.
  const span=6.5-.88;
  const section=ledge(span);
  const sill=fittings(scene,section,iron,false);
  // The same section at an eighth of the size makes a brass dado rail.
  const rail=fittings(scene,section,brass,false);
  const bracket=fittings(scene,gusset(),iron,false);
  const stud=fittings(scene,rivet(),brass,false);
  const trim=fittings(scene,new T.BoxGeometry(),brass,false);
  const arch=fittings(scene,new T.TorusGeometry(1,.061,7,32,Math.PI),iron,false);
  const windowMat=new T.ShaderMaterial({
    uniforms:{outside:{value:skyline()},rain:{value:rainTracks()}},
    vertexShader:`
      varying vec2 pane;
      varying vec3 point;
      void main(){
        pane=(uv-.5)*vec2(4.06,6.4);
        vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);
        point=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      ${windowLight}
      uniform sampler2D outside, rain;
      varying vec2 pane;
      varying vec3 point;
      void main(){
        if(length(vec2(pane.x,max(0.,pane.y-1.18)))>2.03)discard;
        vec3 ray=normalize(point-cameraPosition);
        vec2 uv=vec2(point.z*.016+ray.z*.42,point.y*.02+ray.y*.52+.015);
        vec2 cell=vec2(1.016,1.1);
        vec2 grid=abs(fract(pane/cell)-.5);
        float bay=floor((point.z+22.)/6.5)+sign(point.x)*7.;
        float glass=fract(sin(dot(floor(pane/cell)+bay,vec2(9.,23.)))*573.);
        float edge=smoothstep(.25,.51,max(grid.x,grid.y));
        float water=texture2D(rain,pane*vec2(.29,.20)+vec2(bay*.61,glass*.38)).r;
        float film=clamp(.19*edge+water*.83+.25*glass,0.,1.);
        vec3 col=texture2D(outside,uv+vec2(water*.009,water*-.016)).rgb;
        col=mix(col,vec3(.46,.53,.54),film*.55);
        col*=vec3(.94,.97,.98)*(1.-film*.67)*(1.-.22*edge);
        // Dust collects above the lead cames and at the lower sill.
        float dirt=1.-smoothstep(-3.24,-1.3,pane.y+water*.53);
        col*=skyRadiance(point.z,point.x)*(1.-dirt*.46);
        gl_FragColor=vec4(col,1.);
      }`
  });
  const pane=fittings(scene,new T.PlaneGeometry(),windowMat,false);
  // A quarter-metre reveal sets the glass back from the face of the wall.
  const reveal=fittings(scene,surround(2.03,4.36,.3,.25),brick,false);
  for(const start of bays)for(const s of [-1,1]){
    const z=start+3.25,x=s*8.22;
    pane(s*8.33,9.1,z,4.06,6.4,1,0,-s*Math.PI/2);
    reveal(s*8.34,10.28,z,1,1,1,0,-s*Math.PI/2);
    arch(x,10.28,z,2.03,2.03,2.03,0,-s*Math.PI/2);
    arch(x,10.28,z,.76,.76,.76,0,-s*Math.PI/2);
    for(let j=-2;j<=2;j++){
      const height=4.36+(Math.abs(j)===2?0:Math.sqrt(4.1-j*j));
      stone(x,5.92+height/2,z+j*1.016,.18,height,j%2===0?.105:.06);
    }
    for(let j=-2;j<=1;j++)stone(x,9.1+j*1.1,z,.15,j===1?.13:.064,4.1);
    for(let j of [-1,1])stone(x,11.02,z+j*.72,.118,2.03,.063,j*.77);
    const turn=s<0?0:Math.PI;
    sill(s*8.4,5.68,z,1,1,1,0,turn);
    rail(s*8.4,dadoHeight(s>0?1:0,bays.indexOf(start))-.045,z,.12,.32,1,0,turn);
    trim(s*7.612,5.934,z,.022,.05,span);
    for(const end of [-1,1])bracket(s*8.4,5.68,z+end*(span/2-.2),1,1,1,0,turn);
    // Domed heads seated on the face of the brass fillet.
    if(!mobile)for(let k=-9;k<=9;k++)stud(s*7.601,5.934,z+k*.29,.017,.012,.017,0,0,s*Math.PI/2);
  }
  pane.finish();reveal.finish();arch.finish();stone.finish();trim.finish();
  sill.finish();rail.finish();bracket.finish();stud.finish();
}

export function placard(title,subtitle,paper=false) {
  const c=document.createElement('canvas');
  c.width=paper?192:512;c.height=paper?256:232;
  const ctx=c.getContext('2d');
  ctx.fillStyle=paper?'#f0dcb2':'#090e12';ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle=ctx.strokeStyle=paper?'#452a1c':'#f59260';
  ctx.lineWidth=3;
  ctx.strokeRect(9,9,c.width-18,c.height-18);
  ctx.textAlign='center';
  ctx.font=paper?'bold 26px Georgia':'bold 98px monospace';
  ctx.fillText(title,c.width/2,paper?48:118);
  if(paper){
    for(let i=0;i<11;i++)ctx.fillRect(25,68+i*12,i%3===0?98:132,2);
    ctx.save();
    ctx.translate(97,subtitle==='PAID'?121:157);ctx.rotate(subtitle==='VOID' ? .16 : -.28);
    ctx.strokeStyle=ctx.fillStyle=subtitle==='PAID'?'#17574d':'#b62a0c';ctx.lineWidth=6;
    ctx.strokeRect(-72,-24,144,50);
    ctx.font='bold 36px Georgia';ctx.fillText(subtitle,0,13);
    ctx.restore();
    const random=randomStream(title.charCodeAt(0));
    for(let i=0;i<1800;i++){
      ctx.fillStyle=random()<.5?'#60341324':'#fffff657';
      ctx.fillRect(random()*192,random()*256,1+random()*2,1);
    }
    const fold=ctx.createLinearGradient(0,113,0,146);
    fold.addColorStop(0,'#75401e00');fold.addColorStop(.45,'#75401e55');
    fold.addColorStop(.5,'#fff8d9ac');fold.addColorStop(1,'#fff8d900');
    ctx.fillStyle=fold;ctx.fillRect(0,113,192,33);
  }else{
    ctx.font='bold 32px monospace';ctx.fillText(subtitle,c.width/2,179);
    ctx.fillStyle='#15050866';
    for(let y=0;y<c.height;y+=5)ctx.fillRect(0,y,c.width,2);
  }
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// Only loose sheets curl. Keep the stacks and papers in drawers flat.
function fallenForms(scene,appeal){
  const shadow=document.createElement('canvas');
  shadow.width=64;shadow.height=88;
  const ctx=shadow.getContext('2d');
  ctx.filter='blur(3px)';
  ctx.fillRect(6,6,52,76);
  const shade=fittings(scene,new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(shadow),transparent:true,depthWrite:false,opacity:.61
  }),false);
  const pages=[appeal.map,placard('INVOICE','PAID',true),placard('ACCESS','VOID',true)].map((map,i)=>{
    const geo=new T.PlaneGeometry(1,1,4,6);
    const pos=geo.attributes.position;
    for(let j=0;j<pos.count;j++){
      const x=pos.getX(j)*(i===1?-1:1),y=pos.getY(j);
      const curl=Math.max(0,x+y-.62);
      pos.setZ(j,(i===2 ? .045 : .17)*curl*curl+(y===0 ? .006 : 0));
    }
    geo.computeVertexNormals();
    return fittings(scene,geo,new T.MeshStandardMaterial({map,roughness:1}),false);
  });
  const random=randomStream(103);
  function drop(x,y,z,angle,tint){
    const page=pages[Math.floor(random()*pages.length)];
    page(x,y,z,.235,.331,1,-Math.PI/2,0,angle,tint);
    shade(x+.006,.003,z+.006,.29,.39,1,-Math.PI/2,0,angle);
  }
  drop.finish=()=>{shade.finish();pages.forEach(page=>page.finish());};
  return drop;
}

// A single sheet of index cards for the cabinets on both sides of the aisle.
function indexCards(scene) {
  const rows=[['BILLING','ACTIVE'],['APPROVED','EMPTY'],['APPEALS','DENIED'],
    ['URGENT','NEXT YEAR'],['PENDING','STILL PENDING']];
  const paper=document.createElement('canvas');
  paper.width=512;
  paper.height=64*rows.length;
  const ctx=paper.getContext('2d');
  ctx.fillStyle='#f9e4b8';
  ctx.fillRect(0,0,paper.width,paper.height);
  ctx.textAlign='center';
  const fleck=randomStream(600);
  for(let j=0;j<4400;j++){
    ctx.fillStyle=j%3?'#68361124':'#fffffb35';
    ctx.fillRect(fleck()*512,fleck()*paper.height,1+fleck()*4,2);
  }
  ctx.font='bold 32px Georgia';
  rows.forEach((pair,i)=>pair.forEach((word,col)=>{
    ctx.fillStyle=col?'#891d0e':'#342119';
    ctx.fillText(word,128+256*col,43+64*i,231);
  }));
  const cards=[], age=randomStream(445);
  return {
    add(x,y,z,side,row,col) {
      const card=new T.PlaneGeometry(.231,.058,5,1);
      const pos=card.attributes.position;
      if(age()<.39){
        const corner=age()<.5?0:5;
        pos.setZ(corner,.009+age()*.017);
        pos.setY(corner,.022);
        card.computeVertexNormals();
      }
      const uv=card.attributes.uv;
      for(let i=0;i<uv.count;i++){
        uv.setXY(i,(col+uv.getX(i))/2,1-(row+1-uv.getY(i))/rows.length);
      }
      cards.push(card.rotateZ((age()-.5)*.11).rotateY(-side*Math.PI/2).translate(x,y,z));
    },
    finish(){
      const map=new T.CanvasTexture(paper);
      map.colorSpace=T.SRGBColorSpace;
      map.anisotropy=4;
      scene.add(new T.Mesh(mergeGeometries(cards),new T.MeshStandardMaterial({map,roughness:.87})));
    }
  };
}

export function furnish(world,bays){
  const {scene,mobile}=world,rand=randomStream(1937);
  const {brass,drawer}=world.finishes;
  const metal=new T.MeshStandardMaterial({color:0xffffff,...world.patina});
  const drawerFace=enamelDrawers(scene,drawer);
  const handles=fittings(scene,new T.TubeGeometry(new T.CatmullRomCurve3([
    [-.142,0,0],[-.139,-.028,.054],[0,-.043,.068],[.139,-.028,.054],[.142,0,0]
  ].map(p=>new T.Vector3(...p))),14,.018,6,false),brass,false);
  const dark=0x3e4146,rust=0x894a29,gold=0xc38c49,enamel=0x426063;
  const beam=fittings(scene,new T.BoxGeometry(),metal,false);
  // Turned mouldings replace the square bands round each brick pier.
  const cast=new T.MeshStandardMaterial({color:0xffffff,...world.patina,vertexColors:true});
  const [base,cap,strap]=[plinth,capital,band].map(profile=>fittings(scene,collar(.78,.88,profile),cast,false));
  const crate=fittings(scene,new RoundedBoxGeometry(1,1,1,1,.033),metal);
  const tube=fittings(scene,new T.CylinderGeometry(1,1,1,10),metal,false);
  const arch=fittings(scene,new T.TorusGeometry(1,.013,6,36,Math.PI),metal,false);
  const line=(a,b,r,color=dark)=>{
    const vec=b.clone().sub(a);
    const euler=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0,1,0),vec.clone().normalize()));
    const mid=a.clone().lerp(b,.5);
    tube(mid.x,mid.y,mid.z,r,vec.length(),r,euler.x,euler.y,euler.z,color);
  };
  const V=T.Vector3;
  for (const [index,z] of bays.entries()){
    arch(0,10.3,z,7.04,7.04,7.04,0,0,0,0x635044);
    const steps=mobile?18:30;
    for(let i=0;i<steps;i++){
      function node(j){
        const a=j*Math.PI/steps,r=j%2?7.08:7.84;
        return new V(Math.cos(a)*r,10.3+Math.sin(a)*r,z);
      }
      line(node(i),node(i+1),.073,i%4===0?rust:dark);
    }
    for(const s of [-1,1]){
      for(let i=0;i<3;i++){
        const x=s*(7.18-i*.19);
        const y=10.4+i*.13;
        const sag=.95+.31*rand()+i*.23;
        for(let j=0;j<9;j++){
          const cord=k=>new V(x,y-sag*Math.sin(k*Math.PI/9),z+k*6.5/9);
          line(cord(j),cord(j+1),i===0?.044:.023,i===1?rust:0x282327);
        }
      }
      // Vary the polish so thirteen bays never repeat the same casting.
      const worn=[0xffffff,0xe9e2d6,0xf6eee4,0xd9d6d2][(index+(s>0?2:0))%4];
      base(s*7.9,0,z,1,1,1,0,0,0,worn);
      strap(s*7.9,3.3,z,1,1,1,0,0,0,worn);
      for(const y of [3.66,5.26,9.88])cap(s*7.9,y,z,1,1,1,0,0,0,worn);
      for(const x of [7.49,7.82,8.14]){
        tube(s*x,2,z+.48,.052,3.9,.052,0,0,0,x===7.49?gold:dark);
      }
      if(index%2===0)line(new V(s*7.4,9.78,z),new V(s*4.9,14.75,z),.105);
    }
  }
  // Longitudinal steelwork and four rods bearing the hanging plaque.
  for(let i=-5;i<=5;i++){
    const a=i*.253;
    beam(7.85*Math.sin(a),10.38+7.85*Math.cos(a),18,.18,.21,92,0,0,-a,dark);
  }
  for(const s of [-1,1])for(const x of [3.42,4.26]){
    const top=10.3+Math.sqrt(7.88**2-x*x);
    line(new V(s*x,11.68,-17.94),new V(s*x,top,-15.5),.066,gold);
    beam(s*x,11.79,-17.69,.3,.32,.31,0,0,0,dark);
  }
  const form=new T.MeshStandardMaterial({map:placard('APPEAL','DENIED',true),roughness:.92,side:T.DoubleSide});
  const sheets=fittings(scene,new T.PlaneGeometry(),form,false);
  const dropped=fallenForms(scene,form);
  const station=terminals(world);
  // Keep rigid clutter outside the player's collision boundary (5.85m).
  const labels=indexCards(scene);
  // Leave room for the handwheel, gramophone bell and the swinging crate lid.
  for(const s of [-1,1])for(const [i,z] of [s>0 ? -13.72 : -12.8,-6.7,1.3,s<0?11.9:10,20,30,43,53].entries()){
    const x=s*7.08,angle=-s*Math.PI/2;
    const file=i%2===0;
    if(file)crate(x,1.11,z,1,2.22,1.82,0,0,0,enamel);
    if(file){
      for(const off of [-.44,.44])for(let j=0;j<5;j++){
        const y=.24+j*.43,open=rand()>.82?.34:0;
        crate(x-s*(.52+open/2),y,z+off,.09+open,.39,.82,0,0,0,rand()<.25?rust:0x63716b);
        const front=x-s*(.57+open);
        drawerFace(front,y,z+off,.79,.375,1,0,angle,0,j%2?0xe8f9ff:0xfff0d5);
        handles(front,y-.024,z+off,1,1,1,0,angle);
        // Brass card holder with an ivory index slip above the pull.
        beam(front-s*.009,y+.075,z+off,.017,.088,.264,0,0,0,gold);
        labels.add(front-s*.022,y+.075,z+off,s,(j+i)%5,off*s>0 ? 1 : 0);
        if(open)sheets(x-s*.73,y+.28,z+off,.32,.35,0.01,-.6,angle,.14);
      }
    }else station.place(x,z,s);
    for(let j=0;j<3;j++){
      const h=.23+rand()*.47,dx=x+s*(rand()-.5)*.46,dz=z-1.2-.34*j;
      crate(dx,h/2,dz,.51,h,.32,0,0,0,0xb99968);
      for(let layer=0;layer<6;layer++)sheets(dx,h+layer*.008,dz,.33,.48,1,-Math.PI/2,0,1.57+(rand()-.5)*.35);
    }
    for(let j=0;j<(mobile?9:21);j++){
      const offset=rand()**2*4.75, dz=z+(rand()-.5)*4;
      dropped(s*clearOfFittings(6.34-offset,dz),.005+j*.00038,dz,rand()*6.28,rand()<.32?0x9e8769:0xe2d7c4);
    }
  }
  for(const s of [-1,1]){
    for(let i=0;i<6;i++){
      const x=s*(4.92+.2*i),h=.062+(i%3)*.075;
      crate(x,1.45+h/2,-17.89,.19,h,.32,0,0,0,0xc3a676);
      sheets(x,1.455+h,-17.89,.19,.32,1,-Math.PI/2,0,rand()*.2);
    }
  }
  base.finish();cap.finish();strap.finish();
  beam.finish();tube.finish();arch.finish();crate.finish();sheets.finish();dropped.finish();
  labels.finish();drawerFace.finish();handles.finish();
  const screens=station.finish();
  return time=>screens(time,world.reducedMotion);
}