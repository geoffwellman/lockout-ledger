import * as T from 'three';
import { randomStream } from './fittings.js';
import { gratePositions } from './furnaceGrates.js';

const { smoothstep,lerp }=T.MathUtils;
export const burnTime=7;
// Match the three windows behind the press, from left to right. All
// routes preserve the ordinary pickup if the timed bonus is missed.
export const appeals = [
  { model:'Hydrogen', color:'#14526e', bonus:200, start:.8, end:2.42, difficulty:'Easy' },
  { model:'Neon', color:'#124547', bonus:403, start:1.1, end:1.97, difficulty:'Standard' },
  { model:'Carbon', color:'#543062', bonus:806, start:1.32, end:1.8, difficulty:'Hard' }
];
export function appealAt(x) {
  return x < -2.225 ? appeals[0] : x > 2.225 ? appeals[2] : appeals[1];
}
const grate=gratePositions.find(z=>z>-8);

function invoice(){
  const c=document.createElement('canvas');
  c.width=320; c.height=448;
  const ink=c.getContext('2d'), random=randomStream(9981);
  ink.fillStyle='#f9e9be'; ink.fillRect(0,0,320,448);
  ink.fillStyle='#332920'; ink.textAlign='center';
  ink.font='bold 41px Georgia'; ink.fillText('AI ULTRA',160,62);
  ink.font='bold 20px monospace'; ink.fillText('BILLING  /  00403',160,94);
  for(const y of [119,230,351]){
    for(let x=22;x<300;x+=14)ink.fillRect(x,y,9,3);
  }
  ink.textAlign='left';ink.fillText('1 × MONTH',22,159);ink.fillText('ACCESS',22,201);
  ink.textAlign='right';ink.fillText('$200.00',298,159);ink.fillText('NONE',298,201);
  ink.save();ink.translate(160,290);ink.rotate(-.092);
  ink.strokeStyle=ink.fillStyle='#a32712';ink.lineWidth=7;
  ink.strokeRect(-105,-46,210,92);
  ink.textAlign='center';ink.font='900 69px Georgia';ink.fillText('PAID',0,23);ink.restore();
  for(let x=28;x<292;x+=5+random()*4)ink.fillRect(x,370,2+random()*4,44);
  for(let i=0;i<1700;i++){
    ink.fillStyle=i%3?'#faeac34f':'#612c0919';
    ink.fillRect(random()*320,random()*448,random()*4,2);
  }
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}

// Keep the paper in the world as it folds. Its ultimate destination is
// either the moving bowl or the first furnace behind the player.
export class ReceiptFlight extends T.Group{
  constructor(glowMap){
    super();
    this.visible=false;
    this.sheet=new T.Mesh(new T.PlaneGeometry(.62,.868,12,18),
      new T.MeshBasicMaterial({map:invoice(),side:T.DoubleSide}));
    this.glow=new T.Sprite(new T.SpriteMaterial({
      map:glowMap, transparent:true, blending:T.AdditiveBlending, depthWrite:false
    }));
    this.glow.scale.setScalar(1.86);
    this.add(this.sheet,this.glow);
    this.from=new T.Vector3();
    this.target=new T.Vector3();
    this.time=0;
    this.reel=-1;
  }

  release(appeal){
    this.appeal=appeal;
    this.time=0;
    this.reel=-1;
    this.visible=true;
    this.position.set(0,1.7,-17);
    this.scale.setScalar(0);
  }

  get ready(){return this.visible && this.time>=this.appeal.start && this.time<=this.appeal.end && this.reel<0;}
  get remaining(){return Math.max(0,burnTime-this.time);}

  intercept(){
    if(!this.ready)return false;
    this.from.copy(this.position);
    this.reel=0;
    return true;
  }

  fly(dt,world){
    // Flight starts after knockback has settled.
    if (this.time === 0) this.aisleX = world.playerPos.x;
    const t=this.time+=dt;
    const motion=world.reducedMotion ? 0 : 1;
    const cast=smoothstep(t,0,1.58), drift=smoothstep(t,1.65,6.8), burn=smoothstep(t,burnTime-.9,burnTime);
    const reel=this.reel>=0;
    const inBowl=reel ? smoothstep(this.reel+=dt,0,.38) : 0;
    if(reel){
      this.target.set(0,.07,0);
      world.bowlRig.localToWorld(this.target);
      this.position.lerpVectors(this.from,this.target,inBowl);
      this.position.y+=.21*Math.sin(inBowl*Math.PI)*motion;
    }else{
      // Aim once at release. The invoice must be in view from every
      // window on portrait screens, but running away can still miss it.
      const narrow = world.camera.aspect < .85;
      const aim = narrow ? this.aisleX - .18 : -.59;
      const x = lerp(aim, -.59, drift)*cast - 3.87*Math.sin(drift*Math.PI);
      this.position.set(x + (narrow ? .045 : .12)*Math.sin(3*t)*motion,
        1.77+.65*Math.sin(cast*Math.PI)+.13*Math.sin(t*5)*motion-1.96*burn,
        -17+8.16*cast+drift*(grate+8.84));
    }
    this.rotation.set(.16*Math.sin(t*4)*motion-inBowl*1.1,
      .34*Math.cos(t*2)*motion+drift*Math.PI,.17*Math.sin(t*3)*motion+.6*burn);
    this.scale.setScalar(smoothstep(t,0,.18)*(1-.88*inBowl)*(1-.94*burn));
    this.glow.material.opacity=this.ready ? .79 : .36;
    this.sheet.material.color.setRGB(1,.94-burn*.85,.86-burn*.84);
    const {position,uv}=this.sheet.geometry.attributes;
    for(let i=0;i<position.count;i++){
      const u=uv.getX(i)-.5,v=uv.getY(i);
      const ripple=Math.sin(v*7+t*8+u)*.044*motion;
      position.setZ(i,u*u*.19+lerp(ripple,.14*Math.cos(v*5),inBowl));
    }
    position.needsUpdate=true;
    if(reel)return inBowl===1 ? 'perfect' : null;
    if(t>=burnTime)return 'lost';
    if(Math.hypot(world.playerPos.x-this.position.x,world.playerPos.z-this.position.z)<1.42)return 'saved';
    return null;
  }
}
