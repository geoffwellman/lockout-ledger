import * as T from 'three';
import { fittings, randomStream } from './foundry.js';
import { runner, barrier } from './aisle.js';

// One wrap is 25 cm around the tube and 2 m along it. Use the same
// scratches for tarnish, relief and reflected highlight breakup.
function workedBrass(mobile) {
  const random=randomStream(774), w=128, h=1024;
  const colour=new Uint8ClampedArray(w*h*4), surface=new Uint8ClampedArray(w*h*4);
  const grain=Float32Array.from({length:w},()=>random()-.5);
  const marks=new Float32Array(w*h);
  for(let j=0;j<470;j++){
    const x=random()*w,y=random()*h,angle=j<320?random()*.05:random()*Math.PI;
    const length=6+random()**2*93, depth=random()-.4;
    for(let k=0;k<length;k++){
      const u=Math.floor(x+k*Math.sin(angle))%w, v=Math.floor(y+k*Math.cos(angle)+h)%h;
      marks[u+v*w]=depth*Math.sin(Math.PI*k/length);
    }
  }
  // Periodic value noise at three scales, from broad stains to speckles.
  function noise(step){
    const cols=w/step,rows=h/step;
    const grid=Float32Array.from({length:cols*rows},()=>random()-.5);
    const sample=(x,y)=>grid[(x%cols)+(y%rows)*cols];
    return (x,y)=>{
      const a=Math.floor(x/step), b=Math.floor(y/step);
      const u=T.MathUtils.smoothstep(x/step-a,0,1),v=T.MathUtils.smoothstep(y/step-b,0,1);
      return T.MathUtils.lerp(T.MathUtils.lerp(sample(a,b),sample(a+1,b),u),
        T.MathUtils.lerp(sample(a,b+1),sample(a+1,b+1),u),v);
    };
  }
  const stain=noise(32), bloom=noise(8), fleck=noise(2);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x, nick=marks[i], pit=random()**24;
    const dirt=.8*stain(x,y)+.46*bloom(x,y)+.26*fleck(x,y)+pit*.24;
    const oxide=T.MathUtils.smoothstep(dirt,.29,.54);
    const shine=1-.52*dirt+.1*grain[x]+nick*.6-.23*pit;
    colour.set([236*shine*(1-.65*oxide),178*shine*(1-.23*oxide),100*shine+oxide*35,255],4*i);
    surface.set([135+9*grain[x]-52*Math.abs(nick)-31*pit,
      104+112*dirt+43*pit-62*nick+54*oxide,241-128*oxide,255],4*i);
  }
  function texture(bytes){
    const t=new T.DataTexture(new Uint8Array(bytes.buffer),w,h);
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.magFilter=T.LinearFilter;
    t.minFilter=T.LinearMipmapLinearFilter;
    t.anisotropy=mobile?2:4;
    t.generateMipmaps=t.needsUpdate=true;
    return t;
  }
  const map=texture(colour), packed=texture(surface);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshStandardMaterial({map,vertexColors:true,metalness:.88,roughness:.95,
    roughnessMap:packed,metalnessMap:packed,bumpMap:packed,bumpScale:.002});
}

// Twisted cord under a short crimson pile. The lay of the strands runs
// diagonally round the rope and the pile is rubbed pale where hands rest.
function velvet(mobile){
  const c=document.createElement('canvas');
  c.width=64;c.height=256;
  const ctx=c.getContext('2d'), random=randomStream(912);
  ctx.fillStyle='#7c1626';ctx.fillRect(0,0,64,256);
  // Four strands, each a quarter turn further round at the end of the tile.
  for(let i=-2;i<5;i++)for(let x=0;x<64;x++){
    const y=i*64+x;
    const strand=ctx.createLinearGradient(0,y,0,y+64);
    strand.addColorStop(0,'#3a0912');strand.addColorStop(.5,'#ab283b');strand.addColorStop(1,'#3a0912');
    ctx.fillStyle=strand;
    ctx.fillRect(x,y,1,64);
  }
  for(let i=0;i<2600;i++){
    ctx.fillStyle=i%3?'#2b060d55':'#e07a8440';
    ctx.fillRect(random()*64,random()*256,1,1+random()*3);
  }
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(72,1);
  map.anisotropy=mobile?2:4;
  return new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.004,roughness:.93,metalness:0});
}

// A lathe profile carries the dark finish in the recesses and worn lips.
function turn(profile,segments,wraps){
  const geo=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments);
  const uv=geo.attributes.uv, colours=[];
  for(let i=0;i<uv.count;i++){
    const [,y,tint]=profile[i%profile.length];
    colours.push(...new T.Color(tint).toArray());
    uv.setXY(i,uv.getX(i)*wraps,y*.5);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  return geo;
}

const lip=0xfff7e4, bronze=0xad967b, groove=0x51483e;
function stanchions(scene,metal,mobile){
  const post=turn([
    [.18,0,groove],[.18,.022,groove],[.17,.036,lip],[.155,.039,bronze],
    [.105,.046,bronze],[.084,.073,groove],[.082,.086,lip],[.063,.091,bronze],
    [.061,.149,bronze],[.064,.164,lip],[.05,.178,groove],[.048,.19,bronze],
    [.044,.735,bronze],[.05,.752,groove],[.064,.758,lip],[.064,.775,bronze],
    [.06,.782,groove],[.06,.857,bronze],[.064,.865,lip],[.064,.879,lip],
    [.045,.887,groove],[.042,.903,bronze],
    ...Array.from({length:11},(_,i)=>{
      const a=-1+i*(Math.PI/2+1)/10;
      return [.083*Math.cos(a),.972+.083*Math.sin(a),i<3?bronze:lip];
    })
  ],mobile?16:24,2);
  const posts=fittings(scene,post,metal);
  const half=barrier.span/2;
  const socket=[[.027,0,groove],[.038,.012,lip],[.038,.029,bronze],
    [.034,.033,groove],[.034,.089,bronze],[.04,.094,lip],[.04,.11,bronze]];
  // A velvet rope hangs between each pair of posts. Its weight pulls the
  // brass end caps down to the same angle as the rope leaving them.
  const sag=.2, reach=half-.105, grip=.1;
  const drop=z=>-sag*(1-(z/reach)**2);
  const slope=Math.atan(2*sag/reach);
  const cap=turn(socket.map(([r,d,c])=>[r,d-.02,c]),mobile?10:16,1).rotateX(Math.PI/2);
  const caps=fittings(scene,cap,metal);
  const path=new T.CatmullRomCurve3(Array.from({length:13},(_,i)=>{
    const z=(reach-grip*.4)*(i/6-1);
    return new T.Vector3(0,drop(z),z);
  }));
  const rope=new T.TubeGeometry(path,mobile?18:30,.026,mobile?6:10);
  const rails=fittings(scene,rope,velvet(mobile));
  const spans=[];
  const random=randomStream(404);
  for(const s of [-1,1])for(let i=0;i<barrier.count;i++){
    const x=s*barrier.x,z=barrier.start-i*barrier.span;
    posts(x,0,z,1,1,1,0,random()*Math.PI);
    if(i>0){
      // Vary the slack a little so the line of ropes is not ruled.
      const slack=.86+random()*.3;
      spans.push({x,z:z+half,slack,drop:0,hold:0});
      rails(x,.83,z+half,1,slack,1,0,0,0,random()<.3?0xe9d2d2:0xffffff);
      for(const end of [-1,1])caps(x,.83,z+half+end*reach,1,1,1,-end*slope*slack,end<0?Math.PI:0);
    }
  }
  posts.finish();
  const cords=rails.finish(),ends=caps.finish();
  cords.name='Retracting velvet';
  const part=new T.Object3D();
  cords.instanceMatrix.setUsage(T.DynamicDrawUsage);
  ends.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // Both ferrules slide down the posts, paying in the slack until the
  // cord is flush with the paving. Keep one draw call for all the ropes.
  return (player,dt)=>{
    let changed=false;
    for(let i=0;i<spans.length;i++){
      const span=spans[i];
      const dx=Math.abs(player.x-span.x);
      const dz=Math.max(0,Math.abs(player.z-span.z)-half);
      const distance=Math.hypot(dx,dz);
      if(distance<.91)span.hold=.28;
      else span.hold=Math.max(0,span.hold-dt);
      const wanted=span.hold?1:1-T.MathUtils.smoothstep(distance,.91,1.83);
      if(!wanted && !span.drop)continue;
      // Reopen quickly enough for a sprint and wait for the cloak to clear.
      const next=Math.max(1-T.MathUtils.smoothstep(distance,.53,1.23),
        T.MathUtils.damp(span.drop,wanted,wanted>span.drop?19:7,dt));
      const drop=next<.001?0:next>.999?1:next;
      if(drop===span.drop)continue;
      span.drop=drop;
      changed=true;
      const height=.83-.782*drop;
      const slack=span.slack*(1-.91*drop);
      part.position.set(span.x,height,span.z);
      part.scale.set(1,slack,1);
      part.rotation.set(0,0,0);
      part.updateMatrix();
      cords.setMatrixAt(i,part.matrix);
      part.scale.set(1,1,1);
      for(const end of [-1,1]){
        part.position.z=span.z+end*reach;
        part.rotation.set(-end*slope*slack,end<0?Math.PI:0,0);
        part.updateMatrix();
        ends.setMatrixAt(2*i+(end>0?1:0),part.matrix);
      }
    }
    if(changed)cords.instanceMatrix.needsUpdate=ends.instanceMatrix.needsUpdate=true;
  };
}

// Extrude a shallow channel with chamfered shoulders. The lip turns down
// at each expansion joint, so even a glancing view picks up the seam.
function channel(offset){
  const edge=[[.021,.016,groove],[.023,.023,bronze],[.026,.025,lip],
    [.053,.025,0xe2cfb5],[.058,.024,lip],[.065,.017,bronze],[.065,0,groove]];
  const section=[...edge.slice().reverse().map(([x,y,c])=>[-x,y,c]),...edge];
  const end=runner.length/2;
  const vertices=[],uv=[],colours=[],indices=[];
  for(const [row,[z,drop]] of [[end-.003,.009],[end-.011,0],[-end+.011,0],[-end+.003,.009]].entries()){
    for(const [col,[x,y,tint]] of section.entries()){
      const i=vertices.length/3,prev=i-section.length;
      vertices.push(x,y-drop,z);
      uv.push(.5+x*4+offset,.5-z/runner.length+offset*.73);
      colours.push(...new T.Color(tint).multiplyScalar(drop ? .28 : 1).toArray());
      if(row && col)indices.push(prev-1,prev,i,i,i-1,prev-1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Ribbed blue glass sits below the shoulders, with an unlit gasket and
// a brighter marker at the leading end of each plate.
function lens(){
  const c=document.createElement('canvas');
  c.width=32;c.height=1024;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#07131b';ctx.fillRect(0,0,32,1024);
  for(const [top,hue,height] of [[41,'#75e9f8',61],[146,'#668eb0',732]]){
    ctx.fillStyle=hue;ctx.fillRect(4,top,24,height);
    for(let y=top;y<top+height;y+=9){
      ctx.fillStyle='#00132688';ctx.fillRect(4,y,24,2);
      ctx.fillStyle='#b9f4ff55';ctx.fillRect(4,y+2,24,1);
    }
    ctx.fillStyle='#d6ffff88';ctx.fillRect(5,top,2,height);
  }
  const glass=new T.CanvasTexture(c);
  glass.colorSpace=T.SRGBColorSpace;
  glass.anisotropy=4;
  return new T.MeshStandardMaterial({color:0x18242b,roughness:.31,metalness:.36,
    emissive:0xffffff,emissiveMap:glass,emissiveIntensity:.78});
}

export function queueRails({scene,mobile}){
  const metal=workedBrass(mobile);
  const retract=stanchions(scene,metal,mobile);
  const random=randomStream(193);
  // Shift the wear pattern independently of the joints and glass.
  const plates=[0,.32,.71].map(offset=>fittings(scene,channel(offset),metal,false));
  const glass=fittings(scene,new T.PlaneGeometry(.043,runner.length-.034),lens(),false);
  const dark=new T.MeshStandardMaterial({color:0x211b16,roughness:.74});
  const backing=fittings(scene,new T.BoxGeometry(),dark,false);
  const screws=fittings(scene,turn([[.014,0,groove],[.012,.002,groove],[.01,.003,lip],
    [.009,.004,bronze],[0,.004,bronze]],10,1),metal,false);
  for(const s of [-1,1]){
    const x=s*runner.x, length=runner.count*runner.length;
    backing(x,.006,runner.start+length/2,.14,.012,length);
    for(let i=0;i<runner.count;i++){
      const z=runner.start+(i+.5)*runner.length;
      const plate=plates[Math.floor(random()*plates.length)];
      plate(x,0,z,1,1,1,0,random()<.5?Math.PI:0,0,random()<.35?0xd6d1ca:0xffffff);
      glass(x,.019,z,1,1,1,-Math.PI/2);
      for(const sign of [-1,1])for(const end of [-1,1]){
        const sx=x+sign*.041,sz=z+end*(runner.length/2-.053);
        screws(sx,.024,sz,1,1,1);
        backing(sx,.028,sz,.016,.001,.003,0,random()*Math.PI);
      }
    }
  }
  for(const batch of [backing,...plates,glass,screws])batch.finish();
  return retract;
}
