import * as T from 'three';
import {randomStream} from '../world/fittings.js';
import {contract} from './engraving.js';

const {lerp,smoothstep}=T.MathUtils;
const height=1.24, rows=40, cols=6, release=1.88;

// Reprint the boss's contract with a larger heading for the hand-sized copy.
function cancelledContract() {
  const map=contract();
  const c=map.image.getContext('2d'), rand=randomStream(403);
  const paper=c.createLinearGradient(0,0,1024,0);
  paper.addColorStop(0,'#e7b579');
  paper.addColorStop(.5,'#ffedc5');
  paper.addColorStop(1,'#e7b579');
  c.fillStyle=paper;
  c.fillRect(88,132,848,325);
  c.fillStyle='#431b0d';
  c.textAlign='center';
  c.font='bold 185px Georgia,serif';
  c.fillText('TERMS',512,281,784);
  c.font='bold 122px Georgia,serif';
  c.fillText('OF SERVICE',512,400,784);
  c.fillRect(120,425,784,6);
  c.save();
  c.translate(512,694);
  c.rotate(-.17);
  c.fillStyle='#ffebbd';
  c.fillRect(-455,-178,910,356);
  c.fillStyle=c.strokeStyle='#ba1314';
  c.lineWidth=25;
  c.strokeRect(-437,-161,874,322);
  c.lineWidth=6;
  c.strokeRect(-411,-137,822,274);
  c.font='900 286px Georgia,serif';
  c.fillText('VOID',0,101,786);
  c.fillStyle='#ffefc2aa';
  for(let i=0;i<3200;i++)c.fillRect(rand()*900-450,rand()*350-175,rand()*9,rand()*4);
  c.restore();
  map.needsUpdate=true;
  return map;
}

export function createTornTerms(parent) {
  const root=new T.Group();
  root.visible=false;
  parent.add(root);
  const map=cancelledContract();
  const paper=new T.MeshStandardMaterial({
    map,color:0xb69e95,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.56,
    side:T.DoubleSide,roughness:.94
  });
  const random=randomStream(821);
  // Both pieces sample the exact same jagged cut, in texture and world space.
  const seam=Array.from({length:rows+1},(_,j)=>.5+.018*Math.sin(j*.63)+.068*(random()-.5));
  const halves=[-1,1].map(side=>{
    const geometry=new T.PlaneGeometry(1,1,cols,rows);
    const {uv,position}=geometry.attributes;
    position.setUsage(T.DynamicDrawUsage);
    for(let i=0;i<uv.count;i++){
      const cut=seam[Math.floor(i/(cols+1))];
      uv.setX(i,side<0 ? uv.getX(i)*cut : lerp(cut,1,uv.getX(i)));
    }
    const mesh=new T.Mesh(geometry,paper);
    mesh.frustumCulled=false;
    root.add(mesh);
    return {mesh,position,uv,side};
  });
  const left=new T.Vector3(),right=new T.Vector3(),point=new T.Vector3();
  const spin=new T.Quaternion(),angles=new T.Euler();
  let width=0,previous=-1;

  return (seconds,leftGrip,rightGrip,reduced)=>{
    root.visible=seconds>=.72 && seconds<3.2;
    if(!root.visible || seconds<previous)width=0;
    previous=seconds;
    if(!root.visible)return;
    // Freeze the last held pose at release. Further hand motion mustn't
    // drag the scraps back to the fighter during the victory pose.
    if(seconds<=release || !width){
      left.copy(leftGrip);
      right.copy(rightGrip);
      if(seconds<=1.44 || !width)width=T.MathUtils.clamp(right.x-left.x,.85,1.3);
    }
    const size=reduced ? 1 : .06+.94*smoothstep(seconds,.72,.97);
    const tear=T.MathUtils.clamp((seconds-1.44)/.34,0,1);
    const middle=(left.x+right.x)*.5;
    for(const {mesh,position,uv,side} of halves){
      const grip=side<0 ? left : right;
      const cx=grip.x-side*width*.25,cy=grip.y-height*.5,cz=grip.z+.15;
      const lift=reduced ? 0 : 1.75+.24*side;
      // Finish the fall at deck height with a quarter or three-quarter
      // turn about X, leaving the paper flat on the floor.
      const duration=(lift+Math.sqrt(lift*lift+13.8*Math.max(.01,cy-.02)))/6.9;
      const air=T.MathUtils.clamp(seconds-release,0,duration);
      const fall=lift*air-3.45*air*air;
      const spread=(reduced ? .3 : 1.95)*(1-Math.exp(-2.1*air));
      const settle=1-smoothstep(cy+fall,.025,.58);
      const twist=air/duration*Math.PI*(reduced ? .5 : 1.5);
      angles.set(twist,reduced ? 0 : side*.73*Math.sin(twist)*(1-settle),
        reduced ? 0 : -side*twist*.58,'YXZ');
      spin.setFromEuler(angles);
      for(let row=0;row<=rows;row++) {
        const v=row/rows;
        // Peel downwards from the top edge. Below the moving rip the
        // two sheets still share a continuous surface between the hands.
        const open=smoothstep(tear,v*.72,v*.72+.28);
        const ripple=reduced ? 0 : .016*Math.sin(v*7-seconds*6)*v*(1-settle);
        const flutter=reduced ? 0 : .1*Math.sin(air*15-v*7+side)*smoothstep(air,0,.22)*(1-settle);
        for(let col=0;col<=cols;col++){
          const i=row*(cols+1)+col, u=uv.getX(i);
          const inward=side<0 ? u : 1-u;
          const x=lerp(lerp(left.x,right.x,u),grip.x-side*width*inward,open);
          const sag=Math.sin(Math.PI*u);
          const y=lerp(lerp(left.y,right.y,u),grip.y,open)-size*(height*v+.023*sag);
          const z=lerp(lerp(left.z,right.z,u),grip.z,open)+.15+ripple+flutter
            +(.03*sag+inward*open*(.12+side*.07))*(1-.86*settle);
          point.set(lerp(middle,x,size)-cx,y-cy,z-cz).applyQuaternion(spin);
          position.setXYZ(i,cx+point.x+side*spread,Math.max(.019,cy+point.y+fall),
            cz+point.z+spread*(.59+.17*side));
        }
      }
      position.needsUpdate=true;
      mesh.geometry.computeVertexNormals();
    }
  };
}
