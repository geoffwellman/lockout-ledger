import * as T from 'three';
import { randomStream } from './fittings.js';

// The bowl and the hands share a camera transform. Build both gloves in
// millimetres in that frame, including the shaded folds where the hide bends.
const V = T.Vector3;
const up = new V(0,1,0), front = new V(0,0,1);

function hide() {
  const size=128, data=new Uint8Array(size*size*4);
  const noise=randomStream(179);
  const grain=Array.from({length:1024},noise);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=4*(y*size+x);
    const mottling=grain[(y>>2)*32+(x>>2)];
    const fleck=70+87*noise()+68*mottling+23*Math.sin((x+y)*Math.PI/4);
    data[i]=data[i+1]=data[i+2]=fleck;
    data[i+3]=255;
  }
  const map=new T.DataTexture(data,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.0012,
    vertexColors:true,roughness:.58,metalness:.08});
}

export function fitBowlHands(rig) {
  const positions=[],colors=[],indices=[],uv=[];
  const leather=0x77412c, palm=0x48241b, cord=0xc99355, coat=0x225560, binding=0x102933;
  // Each row describes the centre, breadth, thickness and value of one
  // transverse seam. Keep cross sections oval through the knuckles.
  function loft(rows,guide,ink,n=12,grain=0) {
    const path=rows.map(([x,y,z])=>new V(x,y,z));
    const wraps=Math.max(1,Math.round(Math.PI*(rows[1][3]+rows[1][4])/230));
    let length=0;
    return rows.map((row,i)=>{
      const c=path[i], prev=path[Math.max(0,i-1)];
      const direction=path[Math.min(i+1,path.length-1)].clone().sub(prev).normalize();
      const normal=new V().crossVectors(direction,guide).normalize();
      const vertical=new V().crossVectors(normal,direction);
      const [, , ,a,b,shade=1,tint=ink]=row;
      const first=positions.length/3;
      length+=c.distanceTo(prev);
      const ring=[];
      for(let j=0;j<n;j++){
        const t=j*2*Math.PI/n;
        const fold=1+grain*(.7*Math.sin(t*5+length*.021)+.35*Math.sin(t*7-length*.034));
        const rim=c.clone().addScaledVector(vertical,a*Math.cos(t)*fold)
          .addScaledVector(normal,b*Math.sin(t)*fold);
        const color=new T.Color(tint).multiplyScalar(shade*(.81+.26*Math.cos(t)+.07*Math.sin(t*3+i*.75)));
        positions.push(...rim.toArray());
        colors.push(...color.toArray());
        uv.push(((j+Math.floor(n/2))%n)*wraps/n,length/230);
        ring.push(rim);
        if(i) {
          const v=first+j,w=first+(j+1)%n;
          indices.push(v-n,w-n,v,v,w-n,w);
        }
      }
      return ring;
    });
  }

  // A leather welt follows the stitched edge of the thumb gusset.
  function welt(points,radius,tint) {
    loft(points.map(p=>[...p.toArray(),radius,radius]),front,tint,5);
  }
  const hand=loft([
    [289,-71,210,57,51,.4],[258,-59,170,61,49,.48],
    [247,-45,146,65,51,1],[242,-40,137,62,50,.64],
    [236,-34,129,67,49,1],[227,-23,109,71,48,1.05],
    [217,-13,80,78,46,1],[215,-8,54,81,45,.92],
    [212,-5,28,76,40,.64],[206,-5,12,73,33,.58],
    [202,-5,3,56,19,.4]
  ],up,leather,16,.029);
  welt(hand.slice(1,10).map(row=>row[2]),2.4,cord);
  // Four independently flexed digits tuck under the rolled rim.
  for(const [x,y,r,l] of [[221,57,24,122],[217,16,22,126],[204,-27,21,112],[188,-60,18,85]]) {
    loft([
      [211,y*.61,68,0,0,.62],[x+1,y*.8,42,r*.94,r,.78],
      [x+4,y,22,r,r*1.22,1.15],
      [x,y+3,-2,r*.89,r*1.05,.8],[x-3,y+5,-l*.27,r*.86,r,.67],
      [x-8,y+8,-l*.45,r*.99,r*1.09,1.18],[x-26,y+7,-l*.69,r*.82,r,.86],
      [x-39,y+9,-l*.82,r*.86,r*.96,1.05],
      [x-50,y+15,-l*.95,r*.75,r*.84,.69],[x-62,y+18,-l,r*.4,r*.52,.57],
      [x-67,y+18,-l,0,0,.43]
    ],up,leather,10,.022);
  }

  // The thumb pad flattens on the rim. Pinch the seam at the joint,
  // and lighten the leather where the thumb has polished the grain.
  const thumb=loft([
    [235,-49,120,27,20,.53,palm],[225,-17,134,43,36,.94],
    [218,12,143,42,35,1],[209,40,145,33,28,1.13],
    [202,52,145,29,25,.49],[199,58,144,32,29,1],
    [192,72,141,27,25,1],[184,88,137,30,28,1.28],
    [176,96,133,25,22,.36,palm],[170,100,130,27,23,.95],
    [154,106,123,27,22,1.3],[142,107,117,23,20,1.35],
    [133,106,112,17,15,1.13],[127,105,109,9,8,.83],
    [125,104,108,0,0,.67]
  ],front,leather,14,.026);
  welt(thumb.slice(1,14).map(row=>row[12]),1.9,cord);
  welt(thumb.slice(3,14).map(row=>row[3]),2.4,palm);

  // Waxed repair stitches across the exposed side of each thumb.
  for(let i=3;i<=10;i++) {
    const edge=thumb[i][2], next=thumb[i+1][2];
    welt([edge.clone().lerp(next,.12),edge.clone().lerp(next,.68)],1.45,0xd0a870);
  }

  // Soft gathers above and below a snap-fastened wrist strap, followed by
  // the rolled hem and a longer sleeve that runs out of frame.
  const cuff=new V(260,-60,169);
  const axis=new V(.49,-.35,.80).normalize();
  const sleeve=loft([
    [-15,53,46,.75,palm],[-11,66,53,.86,palm],[-7,68,55,1.2,cord],
    [-3,67,55,1,palm],[1,64,53,.54,palm],[5,65,54,.92,leather],
    [26,66,56,1,leather],[30,67,56,.55,palm],[33,68,58,.44,binding],
    [35,79,73,.68,binding],[41,86,76,1.08,coat],[49,87,77,1,coat],
    [53,85,76,.76,binding],[56,85,76,1,cord],[59,85,76,.72,cord],
    [63,84,76,1,coat],[99,87,79,1,coat],[104,87,79,.78,binding],
    [110,81,74,.69,binding],[118,84,73,.66,coat],[141,97,85,1.12,coat],
    [157,90,86,.79,coat],[173,86,80,.49,coat],[190,104,96,1.19,coat],
    [209,96,85,.66,coat],[228,99,88,.95,coat],
    [246,102,92,.92,coat],[319,112,97,.85,coat],[640,133,117,.63,coat]
  ].map(([s,...args])=>[...cuff.clone().addScaledVector(axis,s).toArray(),...args]),up,coat,18,.078);
  welt(sleeve.slice(9).map(row=>row[1]),1.7,binding);
  const snap=sleeve[5][2].clone().lerp(sleeve[6][2],.52);
  const out=snap.clone().sub(cuff).addScaledVector(axis,-16).normalize();
  loft([[-2,13,.54],[1,14,1],[4,12,1.32],[5,9,.62],[6,7,.94],[8,0,1.28]]
    .map(([d,r,value])=>[...snap.clone().addScaledVector(out,d).toArray(),r,r,value]),axis,0xd79f57,12);

  // A small offset around the circular rim breaks the mirrored grip.
  // Bake both sides into a single draw, reversing winding for the left.
  const count=positions.length/3;
  for(let i=0;i<count;i++){
    const p=new V().fromArray(positions,i*3);
    p.x=-p.x;
    p.applyAxisAngle(up,.116);
    positions.push(...p.toArray());
    colors.push(...colors.slice(i*3,i*3+3));
    uv.push(uv[i*2],uv[i*2+1]);
  }
  const size=indices.length;
  for(let i=0;i<size;i+=3) indices.push(count+indices[i],count+indices[i+2],count+indices[i+1]);
  const mesh=new T.BufferGeometry();
  mesh.setIndex(indices);
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  mesh.computeVertexNormals();
  const gloves=new T.Mesh(mesh,hide());
  gloves.scale.setScalar(.001);
  rig.add(gloves);
}
