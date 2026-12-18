import * as T from 'three';

const vertical=new T.Vector3(0,1,0);

// The crank pin follows the existing flywheel. A cylinder rotates on the pin
// and the chrome ram changes length as the actual shoulder moves.
export function hydraulics(world) {
  const {scene,press}=world;
  const chrome=new T.MeshStandardMaterial({color:0xafbcc9,roughness:.24,metalness:.88});
  const {iron:jacket,brass}=world.finishes;
  const metal=new T.CylinderGeometry(1,1,1,14);
  const actuators=world.wheels.map((wheel,i)=>{
    const side=i===0?-1:1;
    const joint=world.overseerRig?.bones[side===-1?'R_Upperarm':'L_Upperarm']?.bone;
    const pin=new T.Mesh(metal,brass);
    pin.rotation.x=Math.PI/2;
    pin.position.set(0,1.52,.52);
    pin.scale.set(.24,1,.24);
    wheel.add(pin);
    const carrier=new T.Group();
    scene.add(carrier);
    function cylinder(material,radius,y,height) {
      const mesh=new T.Mesh(metal,material);
      mesh.position.y=y;
      mesh.scale.set(radius,height,radius);
      mesh.castShadow=mesh.receiveShadow=true;
      carrier.add(mesh);
      return mesh;
    }
    cylinder(jacket,.19,1.06,2.12);
    for(const y of [.18,1.68,2.08])cylinder(brass,.226,y,.117);
    const rod=cylinder(chrome,.114,0,1);
    const end=new T.Vector3(),axis=new T.Vector3();
    return ()=>{
      pin.getWorldPosition(carrier.position);
      carrier.position.z+=.42;
      if(joint)joint.getWorldPosition(end);
      else end.set(.9*side,6.45,-22.55);
      axis.subVectors(end,carrier.position);
      const length=axis.length();
      carrier.quaternion.setFromUnitVectors(vertical,axis.normalize());
      rod.scale.y=Math.max(.01,length-2);
      rod.position.y=2+rod.scale.y/2;
    };
  });
  const lens=new T.PointLight(0xff2712,1.6,2,1.5);
  lens.position.set(0,0,.28);
  world.visorSlit.add(lens);
  const dieGlow=new T.PointLight(0xff6a29,0,3.4,1.6);
  scene.add(dieGlow);

  const vapor=world.makeRadialGlowTexture('#cfdfeb');
  const jets=Array.from({length:world.mobile?8:16},(_,i)=>{
    const puff=new T.Sprite(new T.SpriteMaterial({map:vapor,transparent:true,depthWrite:false}));
    scene.add(puff);
    const side=i%2?1:-1;
    const near=i%4<2;
    return t=>{
      // A short jet along each lip and a later exhaust from the shoulders.
      const age=t-Math.floor(i/4)*.069-(near?.026:.116);
      const life=near?.78:1.16;
      puff.visible=age>=0&&age<life&&!world.reducedMotion;
      if(!puff.visible)return;
      const size=(near?.43:.24)+age*(near?1.92:3);
      puff.position.set(side*((near?.71:1.1)+(1-Math.exp(-age*3))*(near?1.4:2.1)),
        (near?1.53:5.87)+age*age*1.72+age*(i%5)*.15,near?-17.03:-22.58);
      puff.scale.set(size*(near?1.86:1.36),size,1);
      puff.material.rotation=side*age;
      puff.material.opacity=(near?.48:.39)*(1-age/life)**2;
    };
  });
  return ()=>{
    for(const update of actuators) update();
    lens.color.copy(world.visorMat.color);
    lens.intensity=1.1+2.8*world.visorFlash;
    const t=press.active?press.time:-1;
    // Carry the warm reflection down with the hot shoe, then let it cool.
    // Keep the lettering on the front out of the strongest light.
    dieGlow.position.copy(press.die.position);
    dieGlow.position.y+=.062;
    dieGlow.position.z+=.485;
    dieGlow.intensity=!press.active||world.reducedMotion ? 0
      : t<0 ? .35*press.lift+2.4*press.strike : 15*Math.exp(-t*7.5);
    for(const puff of jets)puff(t);
  };
}
