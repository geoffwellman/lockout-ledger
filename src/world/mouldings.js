import * as T from 'three';

const tones={g:[1,.74,.4],r:[.56,.3,.17],d:[.2,.22,.25]};
const arc=(cx,cy,r,from,to,steps,tone)=>Array.from({length:steps+1},(_,i)=>{
  const a=from+(to-from)*i/steps;
  return [cx+r*Math.cos(a),cy+r*Math.sin(a),tone];
});

// Profiles run from the top inner edge, out over the face and back in at
// the bottom, as [projection, height, tone]. A segment takes the tone of
// the point it starts from: g for rubbed brass, r for red lead, d for iron.
// Abacus, quarter round, fillet and a bead above the necking.
export const capital=[
  [0,.42,'g'],[.19,.42,'g'],[.19,.365,'r'],[.168,.352,'g'],[.168,.335,'r'],
  ...arc(.058,.335,.11,0,-Math.PI/2,6,'r'),
  [.058,.205,'d'],[.04,.205,'d'],[.04,.165,'g'],
  ...arc(.04,.135,.03,Math.PI/2,-Math.PI/2,6,'g'),
  [.04,.105,'d'],[.018,.09,'r'],[.018,0,'r'],[0,0,'r']
];
// A bead, a hollow and a heavy roll over the square block at the floor.
export const plinth=[
  [0,.5,'r'],[.022,.5,'g'],
  ...arc(.022,.47,.03,Math.PI/2,-Math.PI/2,6,'g'),
  [.022,.44,'d'],[.035,.43,'r'],
  ...arc(.125,.43,.09,Math.PI,Math.PI*1.5,6,'r'),
  [.125,.34,'d'],[.125,.325,'g'],
  ...arc(.125,.28,.045,Math.PI/2,-Math.PI/2,7,'g'),
  [.125,.235,'d'],[.16,.225,'r'],[.16,.02,'d'],[.15,0,'d'],[0,0,'d']
];
// A plain band that ties the conduit clips into the brickwork.
export const band=[
  [0,.16,'g'],[.05,.16,'g'],[.05,.13,'r'],
  ...arc(.05,.08,.05,Math.PI/2,-Math.PI/2,6,'r'),
  [.05,.03,'g'],[.05,0,'d'],[0,0,'d']
];

// The masonry reveal round an arched window: jambs up to the springing
// line at y = 0 and a half-round head, as deep as the wall is thick.
export function surround(half,drop,thickness,depth){
  const ring=new T.Shape();
  ring.moveTo(-half-thickness,-drop);
  ring.lineTo(-half-thickness,0);
  ring.absarc(0,0,half+thickness,Math.PI,0,true);
  ring.lineTo(half+thickness,-drop);
  ring.lineTo(half,-drop);
  ring.lineTo(half,0);
  ring.absarc(0,0,half,0,Math.PI,false);
  ring.lineTo(-half,-drop);
  const geo=new T.ExtrudeGeometry(ring,{depth,curveSegments:20,bevelEnabled:true,bevelThickness:.02,bevelSize:.02,bevelSegments:1});
  // Extruded UVs are in metres. The piers lay one brick tile every 1.12 m.
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/1.12,uv.getY(i)/1.12);
  return geo;
}

// A spur wheel cut from plate: trapezoid teeth, spoke windows and a
// chamfer on every edge to catch the light as it turns. Spokes point at
// 30 degrees and every 60 after, to meet the crank pins.
export function cogwheel(teeth=30,root=1.86,tip=2.14,hub=.66,rim=1.6,web=.11,depth=.16){
  const at=(r,a)=>new T.Vector2(r*Math.cos(a),r*Math.sin(a));
  const pitch=Math.PI*2/teeth, outline=[];
  for(let i=0;i<teeth;i++){
    const a=i*pitch;
    outline.push(at(root,a-.27*pitch),at(tip,a-.15*pitch),at(tip,a+.15*pitch),at(root,a+.27*pitch));
  }
  const plate=new T.Shape(outline);
  for(let k=0;k<6;k++){
    const c=k*Math.PI/3, half=Math.PI/6, inner=half-Math.asin(web/hub), outer=half-Math.asin(web/rim);
    const light=[];
    for(let i=0;i<=5;i++)light.push(at(hub,c-inner+2*inner*i/5));
    for(let i=0;i<=10;i++)light.push(at(rim,c+outer-2*outer*i/10));
    plate.holes.push(new T.Path(light));
  }
  return new T.ExtrudeGeometry(plate,{depth,bevelEnabled:true,bevelThickness:.03,bevelSize:.028,bevelSegments:1})
    .translate(0,0,-depth/2);
}

// Sweep a profile round a rectangular pier with mitred corners. Each face
// is flat shaded, so the arrises stay crisp while curves read as turned.
export function collar(width,depth,profile){
  const corners=[[1,1],[-1,1],[-1,-1],[1,-1]];
  const position=[],color=[],uv=[];
  const at=([sx,sz],[o,h])=>[sx*(width/2+o),h,sz*(depth/2+o)];
  let girth=0;
  for(let side=0;side<4;side++){
    const a=corners[side],b=corners[(side+1)%4];
    // Outward direction of this face of the pier.
    const out=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const run=out[0]?depth:width;
    let along=0;
    for(let j=0;j<profile.length-1;j++){
      const p=profile[j],q=profile[j+1];
      const step=Math.hypot(q[0]-p[0],q[1]-p[1]);
      if(step<1e-5)continue;
      // In profile space the outside lies to the left of the direction of travel.
      const nx=-(q[1]-p[1]), ny=q[0]-p[0];
      const want=new T.Vector3(out[0]*nx,ny,out[1]*nx);
      const quad=[at(a,p),at(b,p),at(b,q),at(a,q)].map(v=>new T.Vector3(...v));
      const face=new T.Vector3().crossVectors(quad[1].clone().sub(quad[0]),quad[2].clone().sub(quad[0]));
      const order=face.dot(want)>0?[0,1,2,0,2,3]:[0,2,1,0,3,2];
      const coords=[[girth,along],[girth+run,along],[girth+run,along+step],[girth,along+step]];
      for(const i of order){
        position.push(...quad[i]);
        color.push(...tones[p[2]]);
        uv.push(coords[i][0]*.8,coords[i][1]*.8);
      }
      along+=step;
    }
    girth+=run;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.computeVertexNormals();
  return geo;
}

// A moulded sill running along the wall. The section faces +X from the
// wall plane and is centred on its length.
export function ledge(length){
  const section=new T.Shape([
    [0,0],[.6,0],[.6,.075],[.625,.075],
    ...arc(.625,.2,.125,-Math.PI/2,0,6).map(([x,y])=>[x,y]),
    [.75,.215],[.78,.228],[.78,.28],[0,.28]
  ].map(([x,y])=>new T.Vector2(x,y)));
  return new T.ExtrudeGeometry(section,{depth:length,bevelEnabled:false}).translate(0,0,-length/2);
}

// A pierced cast-iron gusset. The long leg hangs down the wall and the
// short one carries the sill. Bevelled so both arrises catch the light.
export function gusset(){
  const web=new T.Shape();
  web.moveTo(0,0);web.lineTo(.6,0);web.lineTo(.6,-.07);
  web.quadraticCurveTo(.12,-.2,.075,-.86);
  web.lineTo(0,-.86);web.closePath();
  const eye=new T.Path();
  // The web is drawn clockwise, so the hole has to run the other way.
  eye.absarc(.19,-.2,.085,0,Math.PI*2,false);
  web.holes.push(eye);
  return new T.ExtrudeGeometry(web,{depth:.07,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:1,curveSegments:10})
    .translate(0,0,-.035);
}

// Domed rivet head, flat side on the plate.
export function rivet(){
  return new T.SphereGeometry(1,7,3,0,Math.PI*2,0,Math.PI/2);
}

// Sooty roof glazing above the ridge purlins: one bay of panes that repeats
// down the hall. The lead lines and soot are painted, the glass is self-lit.
export function ridgeLight(length,centreZ,bay,radius,centreY,halfAngle,mobile){
  const c=document.createElement('canvas');
  c.width=mobile?256:512;c.height=mobile?256:512;
  const ctx=c.getContext('2d');
  let seed=77;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const cols=8,rows=5,w=c.width/cols,h=c.height/rows;
  ctx.fillStyle='#0b0e12';ctx.fillRect(0,0,c.width,c.height);
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    const grime=random(),x=i*w,y=j*h;
    const pane=ctx.createLinearGradient(x,y,x+w*.4,y+h);
    const light=74+64*(1-grime)**2, fall=1-.5*Math.abs(i+.5-cols/2)/(cols/2);
    pane.addColorStop(0,`rgb(${light*.78*fall|0},${light*.93*fall|0},${light*1.08*fall|0})`);
    pane.addColorStop(1,`rgb(${light*.42*fall|0},${light*.5*fall|0},${light*.6*fall|0})`);
    ctx.fillStyle=pane;ctx.fillRect(x+2,y+2,w-4,h-4);
    // Soot settles along the lower edge of every pane and in streaks.
    for(let k=0;k<5;k++){
      ctx.fillStyle='#0a0c0f'+(30+random()*70|0).toString(16).padStart(2,'0');
      ctx.fillRect(x+random()*w,y+random()*h*.5,1+random()*w*.3,h*(.3+random()*.7));
    }
    if(grime>.86){ctx.fillStyle='#0a0d10e0';ctx.fillRect(x+2,y+2,w-4,h-4);}
  }
  const glass=new T.CanvasTexture(c);
  glass.colorSpace=T.SRGBColorSpace;
  glass.wrapS=glass.wrapT=T.RepeatWrapping;
  glass.repeat.set(1,length/bay);
  glass.anisotropy=mobile?2:8;
  const across=10, position=[], uv=[], index=[];
  for(let i=0;i<=across;i++){
    const a=-halfAngle+2*halfAngle*i/across;
    for(const end of [0,1]){
      position.push(radius*Math.sin(a),centreY+radius*Math.cos(a),centreZ+(end-.5)*length);
      uv.push(i/across,end);
    }
    if(i)index.push(2*i-2,2*i-1,2*i, 2*i,2*i-1,2*i+1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  return new T.Mesh(geo,new T.MeshBasicMaterial({map:glass,side:T.DoubleSide}));
}
