import * as T from 'three';
import { randomStream } from './fittings.js';

// The bowl and the hands share a camera transform. Build both gloves in
// millimetres in that frame, with cut-off gloves and the Revoked’s ribbed cuffs.
const V = T.Vector3;
const up = new V(0,1,0), front = new V(0,0,1);

function knit() {
  const size=128, data=new Uint8Array(size*size*4);
  const noise=randomStream(179);
  const grain=Array.from({length:1024},noise);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=4*(y*size+x);
    const mottling=grain[(y>>2)*32+(x>>2)];
    const fleck=146+40*noise()+39*mottling+22*Math.cos(x*Math.PI*.5+Math.sin(y*1.57));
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
    vertexColors:true,roughness:.87,metalness:0});
}

export function fitBowlHands(rig) {
  const positions=[],colors=[],indices=[],uv=[];
  const knitwear=0x36373b, palm=0x1d1d21, cord=0x626167, coat=0x444448, binding=0x27282d;
  const skin=0xad7460, nail=0xdbab92;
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

  // A rolled seam follows the stitched edge of the thumb gusset.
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
  ],up,knitwear,16,.029);
  welt(hand.slice(1,10).map(row=>row[2]),2.4,cord);
  // Four independently flexed digits tuck under the rolled rim.
  for(const [x,y,r,l] of [[221,57,24,122],[217,16,22,126],[204,-27,21,112],[188,-60,18,85]]) {
    loft([
      [211,y*.61,68,0,0,.62],[x+1,y*.8,42,r*.94,r,.78],
      [x+4,y,22,r,r*1.22,1.15],[x,y+3,-2,r*.89,r*1.05,.8],
      [x-3,y+5,-l*.24,r*.98,r*1.07,1],[x-4,y+6,-l*.29,r,r*1.07,1.14,cord],
      [x-4,y+6,-l*.31,r*.79,r*.88,.47,palm],
      [x-5,y+6,-l*.32,r*.78,r*.87,.54,skin],
      [x-8,y+8,-l*.45,r*.88,r,.9,skin],[x-26,y+7,-l*.69,r*.77,r,.78,skin],
      [x-39,y+9,-l*.82,r*.8,r*.94,1,skin],
      [x-50,y+15,-l*.95,r*.72,r*.8,.81,skin],[x-62,y+18,-l,r*.4,r*.52,.67,skin],
      [x-67,y+18,-l,0,0,.52,skin]
    ],up,knitwear,12,.015);
  }

  // A raised knitted lip casts a narrow shadow over the bare joint.
  const thumb=loft([
    [235,-49,120,27,20,.53,palm],[225,-17,134,43,36,.94],
    [218,12,143,42,35,1],[209,40,145,33,28,1.13],
    [202,52,145,29,25,.69],[199,58,144,32,29,1],
    [196,64,142,31,28,1.14],[194,67,142,32,29,.93,cord],
    [192,69,141,30,27,.65,binding],[191,70,140,24,22,.58,palm],
    [190,71,139,24,22,.61,skin],[184,83,136,25,23,1,skin],
    [177,91,133,23,21,.87,skin],[175,93,132,22,20,.79,skin],
    [171,97,130,23,21,.96,skin],[155,104,124,22,20,1.09,skin],
    [143,106,119,19,18,1.12,skin],[135,106,114,15,14,1,skin],
    [129,105,111,9,8,.89,skin],[126,104,109,0,0,.76,skin]
  ],front,knitwear,18,.012);
  welt(thumb.slice(1,9).map(row=>row[15]),2.1,cord);
  welt(thumb.slice(2,9).map(row=>row[4]),1.9,palm);
  // Follow the convex face of the thumb instead of a flat decal.
  const bed=thumb.slice(14,18);
  const plate=bed.map((row,i)=>{
    const p=row[0].clone();
    p.z+=.7;
    return [...p.toArray(),[2,10,10,4][i],2.1,1];
  });
  loft(plate,up,nail,12);

  const cuff=new V(260,-60,169);
  const axis=new V(.49,-.35,.80).normalize();
  const sleeve=loft([
    [-21,60,49,.8,knitwear],[-12,61,49,1,knitwear],[-7,63,51,.62,binding],
    [0,66,56,.82,binding],[5,69,60,1,knitwear],[10,69,60,.87,binding],
    [15,66,57,1,knitwear],[61,70,61,.96,knitwear],[77,74,64,1,knitwear],
    [84,74,64,.55,binding],[88,76,65,.6,binding],[92,88,78,1.05,coat],
    [99,89,79,1.08,coat],[104,84,79,.71,binding],[113,79,72,.65,coat],
    [123,85,73,.76,coat],[142,94,82,1.12,coat],[157,88,83,.79,coat],
    [173,86,80,.49,coat],[190,98,94,1.19,coat],[209,96,85,.66,coat],
    [228,99,88,.95,coat],[246,102,92,.92,coat],[319,112,97,.85,coat],[640,133,117,.63,coat]
  ].map(([s,...args])=>[...cuff.clone().addScaledVector(axis,s).toArray(),...args]),up,coat,32,.052);
  for(let j=0;j<32;j++)welt(sleeve.slice(5,10).map(row=>row[j]),2.8,0x494950);
  welt(sleeve.slice(11).map(row=>row[2]),1.7,binding);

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
  const gloves=new T.Mesh(mesh,knit());
  gloves.scale.setScalar(.001);
  rig.add(gloves);
}
