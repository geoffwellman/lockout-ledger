import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const up=new T.Vector3(0,1,0);
const {smoothstep}=T.MathUtils;

// The telescoping wrist needs a mechanical grip fitted to the moving knob.
// Pivot the four links separately and seat them before the die leaves its bed.
function closedHand(world,root) {
  const palm=new T.Group();
  root.add(palm);
  const gunmetal=world.finishes.iron.clone();
  gunmetal.color.setHex(0xf1dfce);
  gunmetal.metalness=.48;
  gunmetal.roughness=.41;
  const edge=world.finishes.brass.clone();
  edge.color.setHex(0xce8952);
  const pad=world.finishes.iron;
  const fingers=[];
  let pieces=new Map([[pad,[]],[gunmetal,[]],[edge,[]]]);
  const block=(m,x,y,z,a,b,c,r,rx=0,rz=0)=>{
    pieces.get(m).push(new RoundedBoxGeometry(a,b,c,2,r).rotateX(rx).rotateZ(rz).translate(x,y,z));
  };
  const axle=(x,y,z,r,width)=>{
    pieces.get(edge).push(new T.CylinderGeometry(r,r,width,10).toNonIndexed()
      .rotateZ(Math.PI/2).translate(x,y,z));
  };
  // Cupped palm and the ball joint where the hydraulic wrist seats.
  block(pad,0,.21,-.058,.665,.31,.56,.13);
  block(gunmetal,-.02,.316,-.08,.69,.18,.5,.085,-.14);
  pieces.get(gunmetal).push(new T.SphereGeometry(.248,16,10).toNonIndexed().translate(-.08,.295,-.258));
  const palmParts=pieces;
  for(let i=0;i<4;i++){
    pieces=new Map([[pad,[]],[gunmetal,[]],[edge,[]]]);
    const x=(i-1.5)*.174;
    const outside=Math.abs(i-1.5)-.5;
    const z=.337-.082*outside;
    const y=.238-.046*outside;
    // Knuckles, intermediate links, and fingertip pads curling under the lip.
    block(gunmetal,x,y,.13,.163,.198,.39,.062,.48);
    axle(x,y-.066,z-.079,.075,.173);
    block(gunmetal,x,y-.154,z,.154,.236,.151,.054,.31);
    axle(x,y-.247,z+.013,.054,.157);
    block(pad,x,y-.312,z-.029,.149,.158,.134,.051,.68);
    block(edge,x,y-.146,z+.071,.098,.05,.016,.007,.31);
    const finger=new T.Group();
    finger.position.set(x,y,.09);
    for(const [material,parts] of pieces){
      const shape=mergeGeometries(parts);
      shape.translate(-x,-y,-.09);
      const link=new T.Mesh(shape,material);
      link.castShadow=link.receiveShadow=true;
      finger.add(link);
      for(const part of parts)part.dispose();
    }
    fingers.push(finger);
    palm.add(finger);
  }
  pieces=palmParts;
  palm.flex=(time,reduced)=>{
    for(let i=0;i<4;i++){
      const at=time-.036*i;
      const close=smoothstep(at,-2.58,-2.14)*(1-smoothstep(at,1.04,1.36));
      const squeeze=smoothstep(time,-.98,-.61)*(1-smoothstep(time,.12,.38));
      fingers[i].rotation.x=reduced?0:-.57*(1-close)+.052*squeeze;
    }
  };
  block(gunmetal,.335,.104,-.132,.204,.344,.26,.082,-.52,.54);
  block(pad,.358,-.016,.038,.174,.17,.286,.07,-.38,-.34);
  axle(.368,.013,-.027,.067,.193);
  for(const [material,parts] of pieces){
    const mesh=new T.Mesh(mergeGeometries(parts),material);
    mesh.castShadow=mesh.receiveShadow=true;
    palm.add(mesh);
    for(const g of parts)g.dispose();
  }
  return palm;
}

// The shoulder animation leads. Aim the forearm down the line from the
// moving elbow to the wrist socket, extending the piston inside the cuff.
export function bindStampGrip(world,root,grip) {
  const joints=world.overseerRig?.bones;
  const hand=joints?.R_Hand?.bone, forearm=joints?.R_Forearm?.bone;
  const fist=closedHand(world,root);
  const carrier=new T.Group();
  root.add(carrier);
  const {iron,brass}=world.finishes;
  const steel=iron.clone();
  steel.color.setHex(0xafbac8);
  steel.roughness=.33;
  const segment=(material,radius,length,y=0)=>{
    const mesh=new T.Mesh(new T.CylinderGeometry(radius,radius,length,24),material);
    mesh.position.y=y;
    mesh.castShadow=mesh.receiveShadow=true;
    carrier.add(mesh);
    return mesh;
  };
  const ram=segment(steel,.167,1);
  const cuff=segment(iron,.263,1);
  const collar=segment(brass,.278,.087);
  const seal=segment(iron,.235,.16);
  const trim=segment(brass,.241,.045);
  const elbow=new T.Vector3(),axis=new T.Vector3(),wrist=new T.Vector3(),socket=new T.Vector3();
  const delta=new T.Quaternion(),parent=new T.Quaternion();
  const restScale=hand?.scale.clone();
  const socketOffset=new T.Vector3(-.08,.295,-.258);
  const offset=new T.Vector3();
  return time=>{
    const reach=smoothstep(time,-2.84,-2.48)*(1-smoothstep(time,1.46,1.64));
    const holding=smoothstep(time,-2.92,-2.75)*(1-smoothstep(time,1.55,1.64));
    fist.visible=carrier.visible=holding>0;
    if(hand)hand.scale.copy(restScale).multiplyScalar(1-.995*holding);
    if(!holding)return;
    fist.flex(time,world.reducedMotion);
    fist.position.copy(grip.position);
    grip.parent.localToWorld(fist.position);
    grip.getWorldQuaternion(fist.quaternion);
    fist.scale.setScalar(holding);
    if(!hand || !forearm){carrier.visible=false;return;}
    const aim=smoothstep(time,-2.92,-2.58)*(1-smoothstep(time,1.49,1.64));
    socket.copy(socketOffset);
    grip.localToWorld(socket);
    forearm.getWorldPosition(elbow);
    hand.getWorldPosition(wrist);
    axis.subVectors(socket,elbow);
    axis.normalize();
    // Convert the shortest world-space swing to the forearm parent's frame.
    forearm.parent.getWorldQuaternion(parent);
    delta.setFromUnitVectors(wrist.sub(elbow).normalize(),axis);
    delta.multiply(parent).premultiply(parent.invert());
    delta.multiply(forearm.quaternion);
    forearm.quaternion.slerp(delta,aim);
    hand.getWorldPosition(wrist);
    // Slide the closed wrist out of the cuff during pickup and back inside
    // after set-down. While carrying the stamp, its socket is authoritative.
    socket.lerp(wrist,1-reach);
    offset.copy(socketOffset).applyQuaternion(fist.quaternion).multiplyScalar(holding);
    fist.position.copy(socket).sub(offset);
    axis.subVectors(socket,elbow);
    const length=axis.length();
    axis.normalize();
    const start=Math.min(length-.24,wrist.distanceTo(elbow)-.23);
    const span=length-start;
    carrier.position.copy(elbow).addScaledVector(axis,start);
    carrier.quaternion.setFromUnitVectors(up,axis);
    const sleeve=Math.min(span*.61,.94);
    cuff.scale.y=sleeve;
    cuff.position.y=sleeve*.5;
    collar.position.y=sleeve;
    ram.scale.y=span;
    ram.position.y=span*.5;
    seal.position.y=span-.19;
    trim.position.y=span-.25;
  };
}
