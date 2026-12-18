import * as T from 'three';

const {smoothstep,lerp}=T.MathUtils;

// A pair of flexible braided lines. Reuse the tube rings and transport
// the frame along the curve, keeping the braid continuous at the elbow.
export function pressureLines(world) {
  const bones=world.overseerRig?.bones;
  if(!bones)return ()=>{};
  const ends=[bones.R_Forearm.bone,bones.L_Forearm.bone];
  const sides=8,rings=24;
  const geo=new T.BufferGeometry(),indices=[];
  const points=new T.BufferAttribute(new Float32Array(2*(rings+1)*sides*3),3);
  const normals=new T.BufferAttribute(new Float32Array(points.array.length),3);
  for(let k=0;k<2;k++)for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
    const base=(k*(rings+1)+i)*sides;
    const a=base+j,b=base+(j+1)%sides;
    indices.push(a,b,a+sides,b,b+sides,a+sides);
  }
  geo.setIndex(indices);
  geo.setAttribute('position',points.setUsage(T.DynamicDrawUsage));
  geo.setAttribute('normal',normals.setUsage(T.DynamicDrawUsage));
  const lines=new T.Mesh(geo,new T.MeshStandardMaterial({color:0x453634,metalness:.71,roughness:.38}));
  lines.frustumCulled=false;
  world.scene.add(lines);
  const V=T.Vector3;
  const curve=new T.CubicBezierCurve3(new V(),new V(),new V(),new V());
  const p=new V(),tangent=new V(),u=new V(),v=new V(),n=new V();
  return ()=>{
    for(let k=0;k<2;k++){
      const sign=k*2-1;
      curve.v0.set(sign*3.5,4.2,-23.2);
      ends[k].getWorldPosition(curve.v3);
      curve.v1.set(sign*3.4,2.45,-21.2);
      curve.v2.copy(curve.v3).addScaledVector(u.set(sign,-1,-.5),1.5-.45*world.press.lift);
      u.set(0,0,1);
      for(let i=0;i<=rings;i++){
        curve.getPoint(i/rings,p);
        curve.getTangent(i/rings,tangent);
        v.crossVectors(tangent,u).normalize();
        u.crossVectors(v,tangent);
        const r=i<2||i>rings-2 ? .099 : i%2 ? .067 : .061;
        for(let j=0;j<sides;j++){
          const a=j*Math.PI*2/sides,idx=(k*(rings+1)+i)*sides+j;
          n.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a));
          normals.setXYZ(idx,n.x,n.y,n.z);
          points.setXYZ(idx,p.x+r*n.x,p.y+r*n.y,p.z+r*n.z);
        }
      }
    }
    points.needsUpdate=normals.needsUpdate=true;
  };
}

export function inspection(world){
  const fan=new T.BufferGeometry();
  const points=new T.BufferAttribute(new Float32Array(9),3);
  fan.setAttribute('position',points);
  const red=new T.MeshBasicMaterial({color:0xff3020,transparent:true,side:T.DoubleSide,
    blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
  const beam=new T.Mesh(fan,red);
  beam.frustumCulled=false;
  const line=new T.Mesh(new T.BoxGeometry(1.18,.012,.024),red.clone());
  world.scene.add(beam,line);
  line.visible=beam.visible=false;
  const eye=new T.Vector3();
  return ()=>{
    const {press,camera,playerPos:p}=world;
    const t=press.time;
    line.visible=beam.visible=false;
    if(!press.active||world.reducedMotion||!press.offerDuration)return;
    const age=press.offerDuration+t;
    if(age<1.45 && world.thirdPerson.root?.visible){
      world.scanner.getWorldPosition(eye);
      const y=lerp(1.78,.33,smoothstep(age,.13,1.38));
      const strength=smoothstep(age,.03,.2)*(1-smoothstep(age,1.17,1.45));
      points.setXYZ(0,eye.x,eye.y,eye.z);
      points.setXYZ(1,p.x-.58,y,p.z+.23);
      points.setXYZ(2,p.x+.58,y,p.z+.23);
      points.needsUpdate=true;
      line.position.set(p.x,y,p.z+.23);
      line.material.opacity=.92*strength;
      red.opacity=.155*strength;
      line.visible=beam.visible=true;
    }
    // Cut to the lens as it makes its decision. Cut back before the ram
    // rises so the player sees the entire strike and the catch window.
    if(press.reason==='first' && age>=1.56 && t<-.94 && press.offerDuration>3){
      world.scanner.getWorldPosition(eye);
      const u=smoothstep(t,-1.71,-.94);
      camera.position.set(eye.x+.34-.14*u,eye.y-.65,eye.z+2.4-.32*u);
      camera.lookAt(eye.x,eye.y-.11,eye.z);
      world.bowlRig.visible=false;
      world.bowlFill.intensity=0;
    }
  };
}
