import * as T from 'three';
import {captureSkeletonRig} from './characterRig.js';
import {bindLegs} from './queueActors.js';
import {randomStream} from './fittings.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const {clamp}=T.MathUtils;
const V=T.Vector3,Q=T.Quaternion;

// Motion families are independent of the six recorded voices. Neither is
// inferred from the person who submitted the report.
export const cast={
  foil:  {height:1.61,motion:3,voice:4,prop:'bowl',lean:.24},
  clerk: {height:1.91,motion:3,voice:3,prop:'receipt',lean:-.025,chin:.6},
  audio: {height:1.82,motion:1,voice:5,prop:'laptop',lean:.08,chin:-.18},
  rack:  {height:1.87,motion:2,voice:2,prop:'drives',lean:.17},
  audit: {height:1.98,motion:0,voice:0,prop:'warrant',lean:-.04,chin:.11},
  patch: {height:1.73,motion:2,voice:1,prop:'slate',lean:.04,chin:-.09},
  revoked:{height:1.83,voice:0,prop:'bowl',lean:.08}
};
// Stagger repeats across the aisle. The fourth pair stands near the desk.
const pairs=['audit audio','rack foil','clerk patch','audio audit',
  'audio audit','patch rack','foil clerk','audit rack',
  'patch clerk','foil rack','clerk patch','audit audio'];
export function queueSlot(i){
  const name=pairs[i>>1].split(' ')[i%2], profile=cast[name];
  return {name,variant:profile.motion,height:profile.height+.035*Math.sin(i*2.73)};
}

const items=new Map();
// Shared printed surfaces. Keep small type and the directional scuffs in
// one atlas per object so each copy costs no additional texture uploads.
function surface(kind){
  const c=document.createElement('canvas');
  const drive=kind==='drives',laptop=kind==='laptop',digital=kind==='slate';
  c.width=drive||laptop?512:256;
  c.height=drive?100:laptop?344:384;
  const g=c.getContext('2d'),random=randomStream(403);
  g.fillStyle=drive?'#403e39':laptop?'#888a87':digital?'#0e1b23':'#d9c6ab';
  g.fillRect(0,0,c.width,c.height);
  if(drive){
    g.fillStyle='#191915';
    for(let row=0;row<5;row++)for(let i=0;i<13;i++)
      g.fillRect(18+i*8,row*14+16,5,9);
    g.fillStyle='#cfc6a8';
    g.fillRect(202,23,104,50);
    g.fillStyle='#292623';
    g.font='bold 18px monospace';g.fillText('COLD',210,45);g.fillText('STORAGE',210,62);
    for(const x of [337,445])for(const y of [22,67])g.fillRect(x,y,21,9);
  }else if(laptop){
    g.save();g.translate(54,221);g.rotate(-.12);
    g.fillStyle='#ddd3ba';g.fillRect(0,0,154,60);
    g.fillStyle='#2e2826';g.font='bold 15px monospace';
    g.fillText('ASSET   403-71',11,21);
    for(let i=0;i<39;i++)g.fillRect(10+i*3.4,29,1+(i*7%3),21);
    g.restore();
    g.translate(402,66);g.rotate(.18);g.fillStyle='#b73f23';
    g.fillRect(-60,-20,120,40);g.fillStyle='#e7d9cb';g.font='bold 19px monospace';g.fillText('REVOKED',-41,6);
  }else{
    g.fillStyle=digital?'#83f9ff':'#302c2a';
    g.font='bold 19px monospace';
    g.fillText(kind==='receipt'?'USAGE RECEIPT':digital?'RETRY LIMIT':'FINAL NOTICE',18,36);
    g.font='bold 13px monospace';
    g.fillText(kind==='receipt'?'TOKENS ISSUED     0':digital?'ATTEMPT 403 / 403':'APPEAL CLOSED',18,68);
    for(let i=0;i<12;i++)g.fillRect(18,85+i*8,214-(i*37%89),i%5?2:4);
    g.fillText(kind==='receipt'?'BILLING ACTIVE':digital?'RETRYING...':'NO FURTHER REVIEW',18,207);
    for(let i=0;i<64;i++)g.fillRect(19+i*3.4,320,1+(i*7%3),39);
    g.translate(124,264);g.rotate(-.12);
    g.fillStyle=g.strokeStyle=digital?'#f15e46':'#ac2718';
    g.lineWidth=6;g.strokeRect(-98,-40,196,80);
    g.font='bold 66px monospace';g.fillText('403',-59,20);
  }
  g.resetTransform();
  if(!digital)for(let i=0;i<3200;i++){
    g.fillStyle=random()<.5?'#1d120f33':'#fff7db40';
    g.fillRect(random()*c.width,random()*c.height,random()**5*(drive||laptop?32:8)+1,1);
  }
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function equipment(assets,kind){
  if(kind==='bowl')return assets.instantiate('brass_token_bowl',.292)??new T.Group();
  if(items.has(kind))return items.get(kind).clone();
  const root=new T.Group();
  function box(w,h,d,color,x=0,y=0,z=0,metal=.4){
    const geo=new RoundedBoxGeometry(w,h,d,1,Math.min(.009,d*.4));
    const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.6,metalness:metal}));
    mesh.position.set(x,y,z);root.add(mesh);
    return mesh;
  }
  const map=surface(kind);
  if(kind==='drives'){
    for(let i=-1;i<=1;i++){
      box(.308,.061,.195,0xffffff,0,i*.066,0).material.map=map;
      box(.036,.006,.004,0xff752c,.086,i*.066,.099).material.emissive.setHex(0xff4207);
    }
    box(.032,.206,.2,0x93311d,-.064);
  }else if(kind==='laptop'){
    box(.35,.243,.029,0x858885);
    box(.34,.233,.014,0x22272b,0,0,.013);
    box(.337,.226,.01,0xffffff,0,0,.022).material.map=map;
  }else{
    const slate=kind==='slate', receipt=kind==='receipt';
    const w=slate?.164:receipt?.152:.236,h=slate?.23:receipt?.414:.32;
    box(w,h,slate?.02:.005,slate?0x191b23:0xd8c8af);

    const face=new T.Mesh(new T.PlaneGeometry(w-.012,h-.014),
      new T.MeshStandardMaterial({map,roughness:.87,emissiveMap:map,emissive:slate?0x88bacc:0x000000}));
    face.position.z=slate?.011:.003;
    root.add(face);
    if(receipt){
      // A continuous roll folds back towards the counter at the bottom.
      const sheet=new T.PlaneGeometry(w,.77,2,36);
      const v=sheet.attributes.position;
      for(let i=0;i<v.count;i++){
        const t=.5-v.getY(i)/.77;
        const curl=Math.max(0,t-.69)*11;
        v.setY(i,-.75*Math.min(.69,t)-.068*Math.sin(curl));
        v.setZ(i,.023*Math.sin(t*14)+.068*(1-Math.cos(curl)));
      }
      sheet.computeVertexNormals();
      const paper=map.clone();
      paper.wrapT=T.RepeatWrapping;paper.repeat.y=2;
      const roll=new T.Mesh(sheet,new T.MeshStandardMaterial({map:paper,side:T.DoubleSide,roughness:.94}));
      roll.name='Feed';roll.position.y=-h/2;root.add(roll);
    }
  }
  items.set(kind,root);
  return root;
}

// Solve the elbow in the chest frame. Measuring each rest pose makes a short
// sleeve and a heavy coat reach the same grip without stretching the skeleton.
function arm(bones,side,s,origin){
  const at=name=>bones['mixamorig'+side+name];
  const position=j=>j.bone.getWorldPosition(new V());
  const upper=at('Arm'),lower=at('ForeArm'),hand=at('Hand');
  const start=position(upper).sub(origin);
  const u=position(lower).sub(position(upper)),v=position(hand).sub(position(lower));
  const a=u.length(),b=v.length();
  u.normalize();v.normalize();
  const palm=at('HandMiddle1')?position(at('HandMiddle1')).sub(position(hand)).normalize():v.clone();
  const line=new V(),elbow=new V(),fore=new V(),grip=new V(),q=new Q(),r=new Q();
  const apply=(j,delta)=>j.bone.quaternion.copy(j.fromRest).multiply(delta).multiply(j.axes);
  return (x,y,z,curl,up=.09,forward=1)=>{
    line.set(s*x,y,z).sub(start);
    const d=clamp(line.length(),Math.abs(a-b)+.001,a+b-.001);
    line.normalize();
    const along=(a*a-b*b+d*d)/(2*d);
    elbow.set(.52*s,-1,-.39);
    elbow.addScaledVector(line,-elbow.dot(line)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(line,along);
    fore.copy(line).multiplyScalar(d).sub(elbow).normalize();
    apply(upper,q.setFromUnitVectors(u,elbow.normalize()));
    r.setFromUnitVectors(v,fore);
    apply(lower,q.invert().multiply(r));
    grip.set(-s*curl,up,forward).normalize();
    apply(hand,q.setFromUnitVectors(palm,grip).premultiply(r.invert()));
  };
}

export function bindCast(assets,model,name,height){
  const rig=captureSkeletonRig(model);
  if(!rig)return null;
  const {bones}=rig;
  const aliases={Waist:'Spine',Spine01:'Spine1',Spine02:'Spine2',NeckTwist01:'Neck',Head:'Head',
    L_Thigh:'LeftUpLeg',L_Calf:'LeftLeg',L_Foot:'LeftFoot',R_Thigh:'RightUpLeg',R_Calf:'RightLeg',R_Foot:'RightFoot'};
  for(const [alias,key] of Object.entries(aliases)){
    if(!bones['mixamorig'+key])return null;
    bones[alias]=bones['mixamorig'+key];
  }
  bindLegs(model,rig);
  const chest=bones.Spine02.bone,origin=chest.getWorldPosition(new V());
  const left=arm(bones,'Left',1,origin),right=arm(bones,'Right',-1,origin);
  const {prop}=cast[name],item=equipment(assets,prop);
  const mount=new T.Group();
  mount.position.copy(origin);
  chest.attach(mount);
  mount.add(item);
  const width={receipt:.128,warrant:.165,bowl:.16,slate:.137,laptop:.209,drives:.182}[prop];
  const scale=height/1.8;
  rig.profile=cast[name];
  rig.equipment=item;
  const feed=item.getObjectByName('Feed');
  const ear=new V(),head=bones.Head.bone;
  const headOffset=new V(-.147,.034,0).multiplyScalar(scale).applyQuaternion(bones.Head.axes.clone().invert())
    .divideScalar(head.getWorldScale(new V()).x);
  rig.present=(lift,pitch,ask,read,twitch,listen,beat,time=0,activity=0)=>{
    const habit=activity*read;
    const tremor=activity*(.004*Math.sin(time*28)+.002*Math.sin(time*39));
    let y=-.235,z=.337,tilt=.21,roll=0;
    switch(prop){
      case 'bowl': z+=.105*ask; y+=tremor; roll=tremor*5; tilt=-.84*pitch; break;
      case 'receipt':
        y+=.052;roll=.09*beat+.13*twitch;tilt=.25*read;
        feed.scale.y=.16+.84*T.MathUtils.smoothstep(read,.03,.96);
        feed.rotation.x=-tilt-.12+.07*beat;
        break;
      case 'laptop': y+=.075;z-=.066+.026*habit;tilt=.05;roll=-.093*habit;break;
      case 'drives': y+=.041-.045*habit+tremor;z+=.045-.035*habit;tilt=-.5*pitch;roll=.05*beat;break;
      case 'warrant': y+=.047;z+=.048*listen;tilt=.11;break;
      case 'slate': y+=.036;z-=.023*read;tilt=.62*read+.16;roll=-.1*read;break;
    }
    // Keep the eyes clear even at the crest of the union wave.
    const travel=prop==='receipt' ? .145 : prop==='warrant' ? .18 : prop==='laptop' ? .20 : .27;
    y=scale*(y+travel*lift);
    z=scale*(z+.051*lift);
    item.position.set(0,y,z);
    item.rotation.set(tilt,0,roll);
    const dy=prop==='drives'?-.048:prop==='bowl'?-.016:0;
    left(width,y+dy+roll*width,z-.092,.34);
    const rest=y+dy-roll*width;
    if(prop==='laptop' && habit<=.05 && activity>0){
      // Hammer refresh in bursts between lifting a hand to the headset.
      const key=activity*(1-T.MathUtils.smoothstep(habit,0,.05));
      const tap=.5+.5*Math.sin(time*37);
      right(width-key*(.087+.032*Math.cos(time*7)),rest+key*(.045+.033*tap),z-.092+.065*key,.34+key,.09,1-key);
    }else if(prop==='laptop' && habit>.001){
      // The ear follows the animated skull, including the turn towards a visitor.
      ear.copy(headOffset);mount.worldToLocal(head.localToWorld(ear));
      const mix=T.MathUtils.smoothstep(habit,.05,.74);
      const arc=Math.sin(Math.PI*mix);
      right(T.MathUtils.lerp(width,-ear.x+.032,mix)+.11*arc,
        T.MathUtils.lerp(rest,ear.y-.139,mix),T.MathUtils.lerp(z-.092,ear.z+.042,mix)+.12*arc,
        .34,mix+.09,1-1.33*mix);
    }else if(prop==='slate'){
      const tap=.5+.5*Math.sin(time*24);
      right(width-.052*habit,rest+habit*(.044+.022*Math.sin(time*8)),
        z-.092+habit*(.082+.03*tap),.34+habit*1.5,.09,1-1.2*habit);
    }else right(width,rest,z-.092,.34);
  };
  rig.present(0,0,0,0,0,0,0);
  return rig;
}
