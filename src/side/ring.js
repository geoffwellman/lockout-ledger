import * as T from 'three';
import {fittings, randomStream} from '../world/fittings.js';

const turn=Math.PI*2;
const brass='#d19a50', highlight='#ffe4a0', iron='#101621';
const lampStep=turn/32, lampRadius=8.72;

function arc(c,r,width,color,start=0,end=turn) {
  c.strokeStyle=color;
  c.lineWidth=width;
  c.beginPath();
  c.arc(0,0,r,start,end);
  c.stroke();
}

function bead(c,r,w) {
  arc(c,r,w+10,'#080d15');
  arc(c,r,w+5,'#67432e');
  arc(c,r,w,brass);
  arc(c,r-w/2,2,highlight);
}

// The dies are cut tall so the seal reads from the low ringside camera.
function seal(c) {
  c.fillStyle='#172738';
  c.beginPath();
  c.arc(0,0,302,0,turn);
  c.fill();
  bead(c,293,9);
  arc(c,269,3,brass);
  for(let i=0;i<120;i++) {
    c.rotate(turn/120);
    c.fillStyle=i%5 ? '#97764d' : highlight;
    c.fillRect(-1.5,273,3,i%5 ? 7 : 12);
  }
  c.save();
  c.scale(1,1.45);
  c.textAlign='center';
  c.font='bold 204px Georgia, serif';
  c.fillStyle='#070b11';
  c.fillText('403',0,107,305);
  const foil=c.createLinearGradient(0,-48,0,110);
  foil.addColorStop(0,'#ffda8c');
  foil.addColorStop(.48,'#e3a951');
  foil.addColorStop(1,'#b47734');
  c.strokeStyle=highlight;
  c.lineWidth=2;
  c.fillStyle=foil;
  c.strokeText('403',0,103,305);
  c.fillText('403',0,103,305);
  c.restore();

  // Balance beam, suspended pans and the two sprays of laurel.
  c.fillStyle=c.strokeStyle=brass;
  c.fillRect(-5,-215,10,130);
  c.fillRect(-43,-93,86,12);
  c.fillRect(-107,-193,214,9);
  c.lineWidth=5;
  for(const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    c.beginPath();
    c.moveTo(49,-128);
    c.lineTo(88,-191);
    c.lineTo(127,-128);
    c.closePath();
    c.stroke();
    c.beginPath();
    c.ellipse(88,-130,43,24,0,0,Math.PI);
    c.fill();
    arc(c,217,4,brass,-.67,1.12);
    for(let i=0;i<13;i++) {
      c.save();
      c.rotate(1.07-i*.135);
      for(const s of [-1,1]) {
        c.beginPath();
        c.ellipse(217+s*11,-11,6,17,s*.72,0,turn);
        c.fill();
      }
      c.restore();
    }
    c.restore();
  }
  c.rotate(Math.PI/4);
  c.fillStyle=highlight;
  c.fillRect(-143,-143,19,19);
  c.rotate(-Math.PI/4);
}

function bolt(c,x,y) {
  c.save();
  c.translate(x,y);
  arc(c,6,10,'#0a0e18');
  arc(c,6,3,'#cb9c60');
  c.fillStyle='#675649';
  c.fillRect(-3,-3,6,6);
  c.restore();
}

// Draw in centimetres, looking down the Y axis. The plates, seams,
// countersunk bolts and lettering share a single baked floor texture.
function deck(world) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=world.mobile ? 1536 : 2048;
  const c=canvas.getContext('2d'), rand=randomStream(403);
  c.translate(canvas.width/2,canvas.height/2);
  c.scale(canvas.width/1800,canvas.height/1800);
  c.fillStyle=iron;
  c.fillRect(-900,-900,1800,1800);
  for(const [inner,outer,count,offset] of [[322,555,16,.5],[581,786,24,0],[814,890,32,.5]]) {
    const step=turn/count, radius=(inner+outer)/2, width=outer-inner;
    c.save();
    c.rotate(offset*step);
    for(let i=0;i<count;i++) {
      const edge=step/2-3/radius;
      const steel=c.createLinearGradient(inner,0,outer,0);
      steel.addColorStop(0,'#263445');
      steel.addColorStop(.18,'#495e70');
      steel.addColorStop(.74,rand()<.55 ? '#33465a' : '#3b5060');
      steel.addColorStop(1,'#202b36');
      arc(c,radius,width,'#8997a2',-edge,edge);
      arc(c,radius,width-5,steel,-edge+.004,edge-.005);
      for(const side of [-1,1]) {
        c.save();
        c.rotate(side*edge);
        bolt(c,inner+21,-side*20);
        bolt(c,outer-21,-side*20);
        c.restore();
      }
      if(inner===581) {
        for(let j=-3;j<=3;j++) {
          c.fillStyle='#82929a';
          c.fillRect(696,j*16-3,53,9);
          c.fillStyle=iron;
          c.fillRect(693,j*16-5,54,9);
        }
      }
      c.rotate(step);
    }
    c.restore();
  }
  for(const r of [318,555,579,792,812,891])bead(c,r,6);
  seal(c);
  for(const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    const enamel=side<0 ? '#66dfeb' : '#ffb54b';
    for(const y of [-1,1]) {
      c.save();
      c.scale(1,y);
      arc(c,357,9,enamel,.34,1.12);
      arc(c,372,3,enamel,.34,1.12);
      arc(c,527,5,brass,.34,1.42);
      c.restore();
    }
    // Opposing inlaid arrows at the two starting marks.
    for(let i=0;i<3;i++) {
      c.beginPath();
      c.moveTo(384+46*i,119);
      c.lineTo(347+46*i,0);
      c.lineTo(384+46*i,-119);
      c.strokeStyle=iron;
      c.lineWidth=30;
      c.stroke();
      c.strokeStyle=enamel;
      c.lineWidth=18;
      c.stroke();
    }
    c.restore();
  }

  // Broken reflections stretch towards the camera under the rear footlights.
  // Bake them under the wear layer so the same scratches interrupt the shine.
  for(let i=-7;i<=7;i++) {
    const a=i*lampStep;
    c.save();
    c.translate(100*lampRadius*Math.sin(a),-100*lampRadius*Math.cos(a));
    c.rotate(a*.36);
    c.scale(1,3.7);
    const shine=c.createRadialGradient(0,12,0,0,12,62);
    shine.addColorStop(0,'#ffca789e');
    shine.addColorStop(.35,'#ef873056');
    shine.addColorStop(1,'#ff762000');
    c.fillStyle=shine;
    c.fillRect(-62,-50,124,124);
    c.restore();
  }

  const image=world.assets.textures.wallIron?.image;
  if(image) {
    c.save();
    c.globalCompositeOperation='overlay';
    c.globalAlpha=.52;
    for(let i=-1;i<1;i++)for(let j=-1;j<1;j++)c.drawImage(image,i*900,j*900,900,900);
    c.restore();
  }
  // Short grouped grazes chip through the lettering and the brass bands.
  for(let i=0;i<2300;i++) {
    c.save();
    c.translate(rand()*1800-900,rand()*1800-900);
    c.rotate(rand()*Math.PI);
    for(let j=0;j<5;j++) {
      c.fillStyle=rand()<.7 ? '#0a111b55' : '#e8ecdf40';
      c.fillRect(rand()*16,rand()*16,2+rand()**5*65,1+rand()*2);
    }
    c.restore();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return map;
}

export function createRing(parent,world) {
  const map=deck(world);
  const metal=new T.MeshStandardMaterial({
    map,metalness:.36,roughness:.59,bumpMap:map,bumpScale:.029,
    emissiveMap:map,emissive:0xffffff,emissiveIntensity:.18
  });
  const floor=new T.Mesh(new T.CircleGeometry(9,160),metal);
  floor.rotation.x=-Math.PI/2;
  floor.receiveShadow=true;
  parent.add(floor);

  const casting=new T.MeshStandardMaterial({metalness:.59,roughness:.45,...world.patina});
  const lamp=new T.MeshBasicMaterial({color:0xffffff});
  const drum=fittings(parent,new T.CylinderGeometry(1,1,1,128),casting,false);
  drum(0,-.58,0,9,1.14,9,0,0,0,0x262e3b);
  for(const y of [-.12,-.89])drum(0,y,0,9.04,.075,9.04,0,0,0,0xb77839);
  drum.finish();

  // Two rows of inset running lights, with bare metal between each lens.
  const strip=fittings(parent,new T.RingGeometry(.993,1.007,8,1,-lampStep*.4,lampStep*.8)
    .rotateX(-Math.PI/2),lamp,false);
  for(let i=0;i<32;i++) {
    const a=(i+.5)*lampStep;
    const glow=Math.cos(a)<0 ? 0x65def0 : 0xffad47;
    for(const r of [5.67,8.02])strip(0,.008,0,r,1,r,0,a,0,r===8.02 ? 0xffbe64 : glow);
  }
  strip.finish();

  const socket=fittings(parent,new T.CylinderGeometry(1,1,1,10),casting,false);
  const glass=fittings(parent,new T.CylinderGeometry(1,1,1,10),lamp,false);
  for(let i=-7;i<=7;i++) {
    const a=i*lampStep, x=Math.sin(a)*lampRadius, z=-Math.cos(a)*lampRadius;
    socket(x,.06,z,.26,.12,.26,0,a,0,0x39251b);
    socket(x,.16,z,.21,.12,.21,0,a,0,0xb98042);
    glass(x,.275,z,.154,.15,.154,0,a,0,0xffda82);
    socket(x,.37,z,.2,.06,.2,0,a,0,0xb98042);
  }
  socket.finish();
  glass.finish();
  return (run,time,reduced)=>{
    const strike=!reduced && run.stage==='strike' ? Math.exp(-6*run.elapsed) : 0;
    const counter=run.stage==='rebuttal'||run.stage==='object';
    lamp.color.setHex(counter?0x72ffec:[0xfff5de,0xff9565,0xff516b,0xffdd82][run.hits])
      .multiplyScalar(reduced ? 1.15 : 1.16+.14*Math.sin(time*2.2)+strike);
    metal.emissive.setHex(counter?0x88fffc:[0xfff1cf,0xff915e,0xff4156,0xffdb92][run.hits]);
    metal.emissiveIntensity=.18+.32*strike;
  };
}
