import * as T from 'three';
import {fittings,randomStream} from '../world/fittings.js';

function glow(color,options={}) {
  return new T.MeshBasicMaterial({
    color,transparent:true,depthWrite:false,blending:T.AdditiveBlending,...options
  });
}

// The repeating arrows move towards the safe end. The border stays put,
// so the left edge always marks the exact cutoff for the rush.
function rushLane(court) {
  const lane=new T.Group();
  lane.rotation.x=-Math.PI/2;
  const width=6.2;
  lane.position.y=.038;
  court.add(lane);
  const canvas=document.createElement('canvas');
  canvas.width=128;
  canvas.height=256;
  const c=canvas.getContext('2d');
  const heat=c.createLinearGradient(0,0,0,256);
  for(const [y,tint] of [[0,'#ff1e0f'],[.1,'#b20c12'],[.5,'#63030f'],[.9,'#b20c12'],[1,'#ff1e0f']]){
    heat.addColorStop(y,tint);
  }
  c.fillStyle=heat;
  c.fillRect(0,0,128,256);
  c.fillStyle='#ff7450';
  for(const y of [0,248])c.fillRect(0,y,128,8);
  c.strokeStyle='#ff5337';
  c.lineWidth=25;
  c.shadowBlur=14;
  c.shadowColor='#ff250d';
  c.beginPath();
  c.moveTo(98,35);
  c.lineTo(32,128);
  c.lineTo(98,221);
  c.stroke();
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=T.RepeatWrapping;
  map.repeat.x=7;
  map.anisotropy=4;
  const bed=new T.Mesh(new T.PlaneGeometry(width,2.65),glow(0xffffff,{map}));
  const edge=new T.Mesh(new T.PlaneGeometry(.08,2.65),glow(0xff9d62));
  edge.position.x=-width/2+.04;
  lane.add(bed,edge);
  return (run,reduced)=>{
    lane.visible=run.stage==='roll' && run.fight.move==='rush';
    if(!lane.visible)return;
    const {rushLimit}=run.fight;
    lane.position.x=(1+rushLimit)/2;
    lane.scale.x=(1-rushLimit)/width;
    map.repeat.x=7*lane.scale.x;
    const p=run.progress;
    map.offset.x=reduced ? 0 : 1.2*p+2.6*p*p;
    bed.material.opacity=.53+.47*p*p;
    bed.material.color.setScalar(1+1.4*T.MathUtils.smoothstep(p,.75,1));
  };
}

export function createFightFx(court,world) {
  const rush=rushLane(court);
  const rand=randomStream(403);
  const trail=new T.Group();
  const burst=new T.Group();
  court.add(trail,burst);
  const shine=world.makeRadialGlowTexture('#ffffff');
  const wake=new T.Mesh(new T.PlaneGeometry(3.2,1.75),glow(0x0ce2ff,{map:shine,opacity:.28}));
  wake.position.x=-.89;
  trail.add(wake);
  const lines=fittings(trail,new T.OctahedronGeometry(1),glow(0x58faff),false);
  for(let i=0;i<16;i++){
    const length=.22+.9*rand();
    lines(-length-rand()*.65,rand()*2.24-1.12,rand()*.6-.3,length,.01+rand()*.016,.01);
  }
  const streaks=lines.finish();

  const flash=new T.Mesh(new T.PlaneGeometry(2.4,2.4),glow(0x4afaff,{map:shine}));
  const ring=new T.Mesh(new T.RingGeometry(.935,1,64),glow(0xbaffff));
  burst.add(flash,ring);
  const rays=fittings(burst,new T.OctahedronGeometry(1),glow(0xffffff),false);
  for(let i=0;i<24;i++){
    const angle=(i+rand()*.8)*Math.PI/12;
    const r=.78+rand()*.78;
    rays(Math.cos(angle)*r,Math.sin(angle)*r,rand()*.34,.075+rand()*.2,.016+rand()*.03,.02,
      0,0,angle,i%3 ? 0x80fffc : 0xffcc66);
  }
  const sparks=rays.finish();

  return (run,time,reduced)=>{
    const {fight,stage,elapsed}=run;
    rush(run,reduced);
    trail.visible=fight.dash>0;
    if(trail.visible) {
      const p=1-fight.dash/.2;
      trail.position.set(fight.x,fight.y+1.6,0);
      trail.scale.x=fight.dashDir*(reduced ? .48 : .7+.48*Math.sin(Math.PI*p));
      streaks.visible=!reduced;
      streaks.material.opacity=.92*(1-p*p);
      wake.material.opacity=.3*(1-p*p);
    }
    const blocked=stage==='hit' && run.blocked;
    burst.visible=(stage==='rebuttal' || (stage==='object' && fight.parried) || blocked) && elapsed<.45;
    if(burst.visible) {
      const p=elapsed/.45;
      burst.position.set(fight.x+1,stage==='rebuttal' ? (fight.move==='low' ? .57 : 2.34) : 1.65,.9);
      ring.scale.setScalar(reduced ? .68 : .24+1.12*(1-(1-p)**3));
      ring.material.opacity=1-p;
      flash.material.opacity=(reduced ? .4 : 1.4)*(1-p)**4;
      sparks.visible=!reduced;
      sparks.scale.setScalar(.32+1.08*(1-(1-p)**2));
      sparks.material.opacity=1-p*p;
    }
  };
}
