import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {fittings,randomStream} from '../world/fittings.js';
import {brickPier} from '../world/masonry.js';

const pi=Math.PI;
const basic=options=>new T.MeshBasicMaterial(options);

function archedPane() {
  const contour=new T.Shape();
  contour.moveTo(-.5,0);
  contour.lineTo(.5,0);
  contour.lineTo(.5,.757);
  contour.absellipse(0,.757,.5,.243,0,pi);
  contour.closePath();
  const pane=new T.ShapeGeometry(contour,18);
  const {uv}=pane.attributes;
  for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)+.5);
  return pane;
}

// Leaded fan lights. The scales are part of the glass, above the aisle.
function glass(world,rose) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=world.mobile?512:1024;
  const c=canvas.getContext('2d');
  c.scale(canvas.width/1024,canvas.height/1024);
  c.translate(512,512);
  const line=(path,color,width)=>{
    c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path));
  };
  const ring=(r,color,width)=>{
    c.beginPath();c.arc(0,0,r,0,2*pi);c.strokeStyle=color;c.lineWidth=width;c.stroke();
  };
  const shade=c.createRadialGradient(0,0,0,0,0,499);
  const colors=rose?['#ffdb8d','#e88b44','#922d26','#e37c33','#331f32']:
    ['#ffffff','#cbc7bd','#b6aeb5','#8b8490','#4b4653'];
  colors.forEach((color,i)=>shade.addColorStop(i/4,color));
  c.fillStyle=shade;c.fillRect(-512,-512,1024,1024);
  const iron='#1c1620',gold='#fbbe68';
  for(let i=0;i<24;i++){
    c.rotate(pi/12);
    line('M0 -235 L0 -490',iron,10);
    c.save();c.rotate(pi/24);
    const petal=new Path2D('M0 -247 Q-94 -354 0 -431 Q94 -354 0 -247');
    c.fillStyle=i%2?'#ffca8366':'#21183255';
    c.fill(petal);c.stroke(petal);
    c.restore();
  }
  for(const r of [227,249,431,474,496])ring(r,iron,16);
  for(const r of [238,448,485])ring(r,gold,5);
  if(rose){
    const emblem='M0 -174 L0 138 M-82 145 H82 M-144 -71 Q-76 -52 0 -88 Q76 -52 144 -71';
    line(emblem,iron,26);
    line(emblem,'#7d4329',7);
    for(const s of [-1,1]){
      c.save();c.scale(s,1);
      line('M62 44 L119 -70 L176 44 Z',iron,10);
      c.fillStyle=iron;
      c.fill(new Path2D('M53 39 L185 39 Q121 133 53 39'));
      c.restore();
    }
    c.fillStyle=iron;
    c.fill(new Path2D('M0 -199 L23 -161 L0 -119 L-23 -161 Z'));
  }else{
    for(let i=-2;i<=2;i++)line('M'+(i*184)+' -512 v1024',iron,18);
    for(const y of [0,222,452])line('M-512 '+y+' h1024',iron,17);
  }
  const metal=world.assets.textures.wallIron?.image;
  if(metal){
    c.globalCompositeOperation='overlay';c.globalAlpha=.55;
    c.drawImage(metal,-512,-512,1024,1024);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}

// Bake the rim and the shadow inside the hood into each crowd pose.
// A single instance matrix carries the head, robe, hands and petition.
function spectator(pose) {
  const petition=pose==='waving',reader=pose==='reading',clerk=pose==='clerk';
  const parts=[];
  function part(g,x,y,z,w,h,d,color,angle=0){
    g.scale(w,h,d).rotateZ(angle).translate(x,y,z);
    const n=g.attributes.normal,colors=[],tint=new T.Color(color);
    for(let i=0;i<n.count;i++){
      const v=.6+.56*n.getY(i)+.55*Math.abs(n.getX(i));
      colors.push(tint.r*v,tint.g*v,tint.b*v);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    parts.push(g);
  }
  const oval=(...args)=>part(new T.SphereGeometry(1,8,5),...args);
  part(new T.CylinderGeometry(.58,1,1,9),0,.34,0,.42,.9,.29,0x354157);
  oval(0,.81,0,reader ? .364 : .333,clerk ? .311 : .368,.306,reader?0x4b4855:0x3a4659);
  oval(0,.782,.105,.279,.286,.232,0x090e19);
  if(clerk){
    part(new T.CylinderGeometry(1,1,1,10),0,1.018,0,.413,.062,.38,0x1c252f);
    part(new T.CylinderGeometry(1,.96,1,10),0,1.127,0,.295,.185,.29,0x34404f);
    part(new T.CylinderGeometry(1,1,1,10),0,1.071,0,.3,.046,.295,0x97532c);
  }
  for(const s of [-1,1]){
    part(new T.SphereGeometry(1,5,3),.094*s,reader ? .73 : .785,.33,.034,reader ? .022 : .05,.018,0xd8aa68);
    const y=petition&&s===1 ? .92 : .51;
    oval(.312*s,y-.155,.103,.098,.32,.103,0x364156,s*(petition?-.41:.4));
    oval((petition ? .413 : .213)*s,y+.039,.21,.091,.091,.091,0x6a5046);
  }
  if(reader)part(new T.BoxGeometry(),0,.464,.316,.442,.213,.045,0xa4927b);
  if(petition){
    part(new T.BoxGeometry(),.43,1.17,.18,.241,.37,.026,0xe0b779,-.23);
    part(new T.BoxGeometry(),.43,1.17,.2,.17,.033,.01,0x80462c,-.23);
  }
  return mergeGeometries(parts);
}

// The portrait camera sees well above the rose. Tie the piers into a
// coffered roof, with banners suspended from the rear truss.
function vault(iron,metal,arch,light,glow){
  const brass=0x98633b;
  iron(0,22.56,-13.58,66,.9,14.72,0,0,0,0x101723);
  for(const z of [-18.28,-12.69,-7.08]){
    for(const edge of [-1,1]){
      arch(0,13.2,z,19,8.42+edge*.29,6,0,0,0,edge===1?0x292f3c:brass);
      iron(0,13.35+edge*.54,z,46,.2,.38,0,0,0,0x3c3840);
    }
    for(let i=-14;i<=14;i++)
      iron(i*1.48,13.35,z,.134,1.86,.22,0,0,i%2 ? .94 : -.94,0x493d3b);
    for(const side of [-1,1]){
      const x=side*8.35;
      metal(x,12.67,z,.034,1.2,.034,0,0,0,brass);
      metal(x,12.09,z,.51,.16,.51,0,0,0,brass);
      metal(x,11.83,z,.27,.36,.27,0,0,0,brass);
      light(x,11.78,z+.17,.42,.31,.24,0,0,0,0xffc369);
      glow(x,11.74,z+.48,4.2,3.1,1,0,0,0,0xf79e44);
    }
  }
  for(let i=-6;i<=6;i++){
    const x=i*2.77,y=13.2+8.38*Math.sqrt(1-(x/19)**2);
    iron(x,y,-13.5,.29,.35,14.7,0,0,0,0x30303d);
  }
  for(const side of [-1,1])for(const span of [5.42,11.62,17.82]){
    const x=side*span,z=-17.39;
    iron(x,11.06,z,1.88,4.44,.12,0,0,0,side<0?0x204369:0x902333);
    metal(x,13.21,z,.087,2.54,.087,0,0,pi/2,brass);
    for(const edge of [-1,1]){
      light(x+.827*edge,11.06,z+.07,.049,4.41,.03,0,0,0,brass);
      light(x,9.12+edge*.105,z+.07,1.68,.048,.03,0,0,0,brass);
    }
    for(const angle of [0,pi/4])
      light(x,11.09,z+.09,.815,.815,.04,0,0,angle,0xb18243);
    iron(x,11.09,z+.14,.52,.52,.07,0,0,pi/4,0x31283b);
  }
}

export function createTribunal(parent,world){
  const rand=randomStream(4003);
  const batch=(geometry,material)=>fittings(parent,geometry,material,false);
  const iron=batch(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.58,metalness:.37}));
  const light=batch(new T.BoxGeometry(),basic({}));
  const rail=batch(new T.BoxGeometry(),world.finishes.engraved.clone());
  const metal=batch(new T.CylinderGeometry(1,1,1,12),world.castings.organ.clone());
  const wall=batch(brickPier(1.54,19,1.7),world.brick.clone());
  const glow=batch(new T.PlaneGeometry(),basic({
    map:world.makeRadialGlowTexture('#ffffff'),transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,opacity:.42,fog:false
  }));
  const arch=batch(new T.TorusGeometry(1,.052,7,48,pi),new T.MeshStandardMaterial({
    metalness:.5,roughness:.45
  }));
  const glassSide=batch(archedPane(),basic({map:glass(world,false)}));
  const bronze=0xa36638,steel=0x2e2d3b;
  light(0,5,-21.5,70,46,1,0,0,0,0x090c17);
  vault(iron,metal,arch,light,glow);
  const rose=new T.Mesh(new T.CircleGeometry(4,96),basic({map:glass(world,true)}));
  rose.position.set(0,6.72,-19.97);
  parent.add(rose);
  for(const [r,tint] of [[4,bronze],[4.37,steel],[4.68,bronze]]){
    arch(0,6.72,-19.8,r,r,4,0,0,0,tint);
    arch(0,6.72,-19.8,r,r,4,0,0,pi,tint);
  }
  glow(0,6.72,-19.26,15,15,1,0,0,0,0xf1793c);

  const poses=['watching','waving','reading','clerk'].map(p=>batch(spectator(p),basic({vertexColors:true})));
  const seats=poses.map(()=>[]);
  for(const s of [-1,1]){
    const cool=s<0,accent=cool?0x559ff5:0xff592e;
    for(let i=0;i<5;i++){
      const x=s*(5.42+i*6.2);
      wall(x,7.5,-19.74,1,1,1,0,0,0,cool?0x909eff:0xff9f85);
      for(let j=-1;j<=1;j++){
        const px=x+j*.46;
        metal(px,7,-18.89,.18,18,.18,0,0,0,cool?0x719cc5:0xfa8953);
        for(const y of [3,3.38,8.06,8.48,11.12])
          metal(px,y,-18.89,.236,.144,.236,0,0,0,bronze);
      }
      const mid=x+3.1*s;
      glassSide(mid,2.4,-20.15,4.25,8.8,1,0,0,0,accent);
      for(let j=0;j<3;j++){
        const r=2.14+.17*j;
        arch(mid,9.06,-19.93,r,r,3,0,0,0,j===1?bronze:steel);
        for(const side of [-1,1]){
          metal(mid+side*r,5.67,-19.93,.115,6.8,.115,0,0,0,j===1?bronze:steel);
          iron(mid+side*r,9.06,-19.93,.29,.165,.35,0,0,0,bronze);
        }
      }
      glow(mid,7,-18.54,9,15,1,0,0,0,accent);
    }

    // Wrap the tiers around the dais. Both ends swing forward, while
    // the open central stair keeps a quiet patch between the fighters.
    for(let row=0;row<4;row++){
      const radius=39+row*1.72, floor=.03+row*1.09+(row>1 ? .46 : 0);
      const start=2.74/radius;
      const n=Math.floor((Math.acos(35.82/radius)-start)*radius/.89);
      for(let i=0;i<n;i++){
        const a=s*(start+.89*(i+.5)/radius),sin=Math.sin(a),cos=Math.cos(a);
        const at=(fn,r,y,w,h,d,tint)=>fn(r*sin,floor+y,29-r*cos,w,h,d,0,-a,0,tint);
        const handrail=row%2===0;
        at(iron,radius+.8,-.38,.94,1.4,1.55,cool?0x1c2737:0x331e27);
        if(handrail){
          at(rail,radius,-.236,.919,1.12,.185,cool?0x7e9fca:0xd48a6a);
          for(const y of [-.79,-.63,.23,.37])
            at(iron,radius-.07,y,.93,.08,.2,bronze);
          at(light,radius-.186,.351,.906,.024,.03,cool?0x599bd1:0xe67939);
          at(iron,radius-.18,-.16,.09,1.1,.127,bronze);
          if(i%4===0){
            at(metal,radius-.24,.45,.094,.66,.094,bronze);
            at(light,radius-.24,.87,.174,.39,.174,0xffcd77);
            for(const y of [.676,1.08])at(metal,radius-.24,y,.148,.075,.148,bronze);
            at(glow,radius-.5,.89,1.82,1.82,1,0xff8727);
          }
        }
        // Let the high seats recede behind a veil of window light.
        if(row>1&&i%7===3)at(glow,radius-.33,.95,11,4,1,
          cool?(row===3?0x31578a:0x1c304a):(row===3?0x713127:0x442322));
        const pick=rand(),p=pick<.4?0:pick<.58?1:pick<.8?2:3;
        const r=radius+.51+rand()*.23;
        const size=.81+.26*rand(),height=.8+.3*rand();
        const tint=new T.Color(cool?0xb9dbff:0xffb694).multiplyScalar((.55+.37*rand())*(1-.15*row));
        poses[p](r*sin+(rand()-.5)*.14,floor+.12+rand()*.17,29-r*cos,size,height,size,
          p===2 ? .21 : rand()*.09,-1.62*a+(rand()-.5)*.78,(rand()-.5)*.26,tint);
        seats[p].push(rand()*pi*2);
      }
    }
    for(let k=0;k<11;k++){
      const x=s*(2.92+.25*k),height=7.81-.34*k;
      metal(x,height/2,-16.8,.115,height,.115,0,0,0,cool?0x6790ad:0xe88456);
      metal(x,height,-16.8,.139,.122,.139,0,0,0,bronze);
    }
  }
  for(let i=0;i<14;i++){
    const y=.167*i,z=-9.95-i*.474;
    iron(0,y-.22,z,5.34,.44,.51,0,0,0,steel);
    iron(0,y+.011,z,2.6,.024,.51,0,0,0,0x551821);
    for(const s of [-1,1])light(2.52*s,y+.026,z,.085,.043,.484,0,0,0,0xcd8540);
  }
  for(const set of [iron,metal,rail,wall,light,glassSide,arch,glow])set.finish();
  const audience=poses.map((set,p)=>{
    const mesh=set.finish();
    return {mesh,base:mesh.instanceMatrix.array.slice(),phase:seats[p]};
  });
  return (run,time,reduced)=>{
    const cheer=run.stage==='won'?1:run.stage==='strike'?Math.exp(-3*run.elapsed):0;
    for(const {mesh,base,phase} of audience){
      const transforms=mesh.instanceMatrix.array;
      for(let i=0;i<mesh.count;i++){
        const t=phase[i]+time*(2.3+.22*(i%6));
        transforms[16*i+12]=base[16*i+12]+(reduced?0:.037*Math.sin(t));
        transforms[16*i+13]=base[16*i+13]+(reduced?0:.044*Math.cos(t)+cheer*.34*Math.abs(Math.sin(t*2)));
      }
      mesh.instanceMatrix.needsUpdate=true;
    }
  };
}
