import * as T from 'three';
import { fittings, randomStream } from './foundry.js';

function finish(c,glow){
  const map=new T.CanvasTexture(c.canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return new T.MeshStandardMaterial({
    map,bumpMap:map,bumpScale:.012,roughness:.51,metalness:.32,
    emissiveMap:map,emissive:0xffffff,emissiveIntensity:glow
  });
}

function panel(width,height){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  return canvas.getContext('2d');
}

// Chip the paint with real boiler scale and a few longer scratches.
function wear(c,image){
  const rand=randomStream(904);
  const {width:w,height:h}=c.canvas;
  c.save();
  if(image){
    c.globalCompositeOperation='overlay';
    c.globalAlpha=.39;
    c.drawImage(image,14,12,image.width*.308,image.height*.306,0,0,w,h);
  }
  c.globalCompositeOperation='source-over';
  c.globalAlpha=1;
  for(let i=0;i<3800;i++){
    const x=w*rand(), y=h*rand();
    c.fillStyle=rand()<.66?'#100f1b59':'#f2c08745';
    c.fillRect(x,y,1+rand()**8*10,1+rand()*2);
  }
  c.restore();
}

export function hatchFace(image){
  const c=panel(512,512);
  c.fillStyle='#434955';c.fillRect(0,0,512,512);
  // Alternating raised tread, interrupted by the service stencil.
  for(let j=0;j<17;j++)for(let i=0;i<17;i++){
    if(i>=4 && i<=12 && j>=3 && j<=9)continue;
    c.save();c.translate(16+i*30,16+j*30);c.rotate((i+j)%2?-.78:.78);
    c.fillStyle='#151620';c.fillRect(-3,-10,7,23);
    c.fillStyle='#86827c';c.fillRect(-3,-11,5,21);
    c.restore();
  }
  c.textAlign='center';c.fillStyle='#f2cc84';
  c.font='900 88px monospace';c.fillText('B–04',256,197);
  c.font='bold 27px monospace';c.fillText('SERVICE',256,235);
  c.strokeStyle='#c79454';c.lineWidth=4;c.strokeRect(125,100,262,165);
  wear(c,image);
  return finish(c,.23);
}

export function enamelSign(image){
  const c=panel(768,448);
  const shade=c.createRadialGradient(380,126,20,384,195,450);
  shade.addColorStop(0,'#604784');shade.addColorStop(.69,'#281e42');shade.addColorStop(1,'#110e21');
  c.fillStyle=shade;c.fillRect(0,0,768,448);
  c.strokeStyle='#e9b46c';c.lineWidth=5;c.strokeRect(12,12,744,424);
  c.lineWidth=2;c.strokeRect(23,23,722,402);
  c.save();c.translate(384,170);
  for(let i=0;i<80;i++){
    c.rotate(Math.PI/40);
    c.fillStyle='#ca9eff5c';c.fillRect(-1,131,2,i%4?12:25);
  }
  c.restore();
  c.fillStyle='#ffe0a2';c.textAlign='center';
  c.font='bold 22px monospace';
  c.fillText('B – 04',136,176);c.fillText('§ 403',632,176);
  for(const x of [136,632])for(const y of [144,193])c.fillRect(x-63,y,126,2);
  c.font='bold 66px Georgia';c.fillText('INCOGNITO',384,366);
  c.font='bold 20px monospace';c.fillStyle='#e3d2ff';c.fillText('NO RECORD OF ENTRY',384,406);
  c.fillStyle='#eadbff';
  c.beginPath();c.moveTo(274,157);c.lineTo(316,61);c.lineTo(452,61);c.lineTo(494,157);c.fill();
  c.fillRect(243,162,282,13);
  c.fillRect(372,227,24,7);
  c.strokeStyle='#f6d18d';c.lineWidth=10;
  for(const x of [334,434]){
    c.beginPath();c.arc(x,227,36,0,Math.PI*2);c.fillStyle='#100e22';c.fill();c.stroke();
    c.fillStyle='#e6d6ff';c.fillRect(x-17,211,10,13);
  }
  wear(c,image);
  return finish(c,.75);
}

// The shaft has no direct sightline to the windows. Bake violet spill from
// the inset lamps and a falloff by depth into its riveted lining.
export function shaftLining(root,world,r){
  const shaft=new T.Group();
  root.add(shaft);
  const c=panel(384,960);
  c.fillStyle='#3f3848';c.fillRect(0,0,384,960);
  const image=world.assets.textures.wallIron?.image;
  if(image)for(let i=0;i<3;i++)c.drawImage(image,0,i*320,384,320);
  for(const y of [82,365,650]){
    const g=c.createRadialGradient(192,y,1,192,y,152);
    g.addColorStop(0,'#d5bcffcb');g.addColorStop(.35,'#8250e76a');g.addColorStop(1,'#43257700');
    c.fillStyle=g;c.fillRect(0,y-153,384,306);
  }
  const depth=c.createLinearGradient(0,0,0,960);
  depth.addColorStop(0,'#100d2211');depth.addColorStop(.7,'#10082177');depth.addColorStop(1,'#07051afa');
  c.fillStyle=depth;c.fillRect(0,0,384,960);
  const lining=finish(c,.82);
  const box=new T.BoxGeometry(), tube=new T.CylinderGeometry(1,1,1,12);
  const bars=mat=>fittings(shaft,box,mat,false);
  const pipes=mat=>fittings(shaft,tube,mat,false);
  const walls=bars(lining), braces=bars(world.finishes.iron);
  const pipeFinish=world.finishes.iron.clone();
  pipeFinish.color.setHex(0xf4c3ae);
  pipeFinish.emissiveMap=pipeFinish.map;
  pipeFinish.emissive.setHex(0x7358a4);
  const pipesLong=pipes(pipeFinish),steps=pipes(world.finishes.engraved);
  const rails=pipes(world.finishes.brass);
  const lamps=bars(new T.MeshBasicMaterial({color:0xb59bff}));
  for(const s of [-1,1]){
    walls(0,-2.48,s*r,2.15,5.1,.05);
    walls(s*r,-2.48,0,.05,5.1,2.15);
    pipesLong(s*.51,-2.45,.79,.044,5,.044);
    for(const z of [-.68,.6]){
      pipesLong(s*.93,-2.53,z,.053,4.94,.053);
      rails(s*.93,-.043,z,.077,.106,.077);
      pipesLong(s*.93,.016,z,.045,.018,.045);
      braces(s*.98,-.08,z,.13,.15,.18);
    }
    for(let j=0;j<3;j++){
      const y=-.39-1.49*j;
      braces(s*.99,y,0,.13,.21,.89);
      lamps(s*.916,y,0,.038,.084,.68);
      braces(s*.985,y-.3,0,.089,.075,2.06);
      braces(0,y-.3,s*.98,2.04,.075,.08);
      braces(s*.51,y,.91,.15,.12,.25);
      for(const z of [-.68,.6])rails(s*.93,y-.3,z,.075,.106,.075);
    }
  }
  for(let i=0;i<13;i++){
    const y=-.16-i*.38;
    steps(0,y,.79,.045,1.07,.045,0,0,Math.PI/2);
    for(const s of [-1,1])rails(s*.45,y,.79,.058,.099,.058,0,0,Math.PI/2);
    if(i%3===0)lamps(0,y,.747,.43,.019,.011);
  }
  // A grille interrupts the purple light at the foot of the ladder.
  walls(0,-5,0,2.1,.1,2.1,0,0,0,0x241335);
  for(let i=-7;i<=7;i++)braces(i*.137,-4.87,0,.064,.074,2.06);
  for(const z of [-.54,.54])lamps(0,-4.93,z,1.73,.02,.09,0,0,0,0x614689);
  for(const part of [walls,braces,rails,pipesLong,steps,lamps])part.finish();
  shaft.visible=false;
  return shaft;
}
