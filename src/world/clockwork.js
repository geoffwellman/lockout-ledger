import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tau = 2 * Math.PI;
const ivory = new T.MeshBasicMaterial({color:0xffdc91});
const signal = new T.MeshBasicMaterial({color:0x42ffb4});
const ember = new T.MeshBasicMaterial({color:0xff4a18});

function part(parent, geometry, material, x=0, y=0, z=0) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}

// Static ornaments share one draw call per finish. Only rigid subassemblies move.
function weld(root) {
  const batches = new Map();
  for (const mesh of root.children) {
    mesh.updateMatrix();
    const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrix);
    if (!batches.has(mesh.material)) batches.set(mesh.material, []);
    batches.get(mesh.material).push(geo);
  }
  root.clear();
  for (const [material, parts] of batches) part(root, mergeGeometries(parts), material);
  return root;
}

function radial(root, count, radius, depth, create) {
  for(let i=0;i<count;i++) {
    const a = i*tau/count;
    const mesh = create(i);
    mesh.position.set(Math.sin(a)*radius, Math.cos(a)*radius, depth);
    mesh.rotation.z = -a;
    root.add(mesh);
  }
}

function dialHand(length, width, finish) {
  const hand = new T.Group();
  part(hand, new T.BoxGeometry(width,length,.046), finish,0,length*.37);
  part(hand, new T.OctahedronGeometry(width*1.42), finish,0,length*.85).scale.y = 2.2;
  part(hand, new T.TorusGeometry(width,.028,6,12), finish,0,-length*.16);
  return weld(hand);
}

export function createAppealClock(scene,{brass,copper},medallion) {
  const dial = new T.Group();
  scene.add(dial);
  dial.position.set(0,10.1,-28.05);
  part(dial,new T.CircleGeometry(2.38,80),medallion);
  const phosphor = new T.MeshBasicMaterial({color:0x4cdfff});
  phosphor.color.multiplyScalar(2.4);
  part(dial,new T.TorusGeometry(2.52,.032,6,96),phosphor,0,0,.07);
  for(const r of [1.39,1.49,2.2,2.36]) {
    part(dial,new T.TorusGeometry(r,r===2.36 ? .14 : .025,8,80),r === 1.49 ? phosphor : brass,0,0,.05);
  }
  radial(dial,60,2.06,.08,i=>new T.Mesh(new T.BoxGeometry(i%5 ? .025 : .066,i%5 ? .12 : .24,.04),ivory));
  radial(dial,24,2.37,.17,()=>new T.Mesh(new T.IcosahedronGeometry(.075),brass));
  radial(dial,12,1.23,.07,()=>new T.Mesh(new T.OctahedronGeometry(.087),copper));
  part(dial,new T.SphereGeometry(.19,16,10),brass,0,0,.32);
  weld(dial);
  const font = document.createElement('canvas');
  font.width = font.height = 1024;
  const ctx = font.getContext('2d');
  ctx.fillStyle = '#ffde9e';
  ctx.font = 'bold 61px Georgia, serif';
  ctx.textAlign = 'center';
  'XII I II III IV V VI VII VIII IX X XI'.split(' ').forEach((num,i)=>{
    ctx.fillText(num,512+389*Math.sin(i*tau/12),532-389*Math.cos(i*tau/12));
  });
  const map = new T.CanvasTexture(font);
  map.colorSpace = T.SRGBColorSpace;
  part(dial,new T.PlaneGeometry(4.5,4.5),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),0,0,.105);
  const hour = dialHand(1.17,.105,brass);
  const minute = dialHand(1.58,.056,ivory);
  const second = dialHand(2.02,.035,ember);
  dial.add(hour, minute, second);
  hour.position.z = .17;
  minute.position.z = .245;
  second.position.z = .31;
  let elapsed = 0;
  return (dt, tension, impact) => {
    // The clock races forward on impact.
    elapsed += dt * (1+3*tension+120*impact);
    const tick = Math.floor(elapsed) + T.MathUtils.smootherstep(elapsed%1,.83,1);
    second.rotation.z = -tick*tau/60;
    minute.rotation.z = -.79-elapsed*tau/3600;
    hour.rotation.z = .93-elapsed*tau/43200;
  };
}

export const PRESSURE = {low:.58, high:.8, duration:3.5};
export function pressureAt(seconds) {
  return 1-Math.abs(1-2*Math.min(1,seconds/PRESSURE.duration));
}

export function buildPostalEngine(root, beacon, {assets,finishes}) {
  const {iron,brass,copper,engraved}=finishes;
  const chassis = new T.Group();
  root.add(chassis);
  const lathe = (parent, points, mat) =>
    part(parent,new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),32),mat);
  // The cast lantern cage sits between the foot and the pressure head.
  // The central liner conceals returning mail behind the dial.
  const cage=assets.instantiate('gaslamp_lantern',1.49,{alignBottom:true,rotY:-Math.PI/2});
  if(cage) {
    cage.scale.set(1.86,1,1.68);
    cage.traverse(part=>{
      if(!part.isMesh)return;
      part.material=part.material.clone();
      part.material.color.setHex(0x92bfc7);
      part.material.envMapIntensity=1.6;
    });
    root.add(cage);
  }
  const waist=cage ? .365 : .515;
  lathe(chassis,[[0,0],[.71,0],[.71,.12],[.59,.25],[waist,.31],[waist,1.08],[.66,1.27],[.66,1.4],[.37,1.51],[0,1.51]],iron);
  for(const [r,y] of [[.7,.12],[.55,.3],[.52,1.06],[.65,1.29],[.65,1.39],[.35,1.53],[.35,2.52]]) {
    part(chassis,new T.TorusGeometry(r,.041,8,32),brass,0,y).rotation.x=Math.PI/2;
  }
  for(const side of [-1,1]) {
    const pipe = new T.CatmullRomCurve3([[.42,.38],[.81,.51],[.84,1.78],[.76,2.35],[.35,2.52]].map(([x,y])=>new T.Vector3(side*x,y,-.05)));
    part(chassis,new T.TubeGeometry(pipe,26,.079,10,false),copper);
    for(const y of [.77,1.04,1.28,1.68]) part(chassis,new T.CylinderGeometry(.112,.112,.075,10),brass,.84*side,y,-.05);
    part(chassis,new T.CylinderGeometry(.044,.044,1,8),brass,.35*side,2);
    part(chassis,new T.SphereGeometry(.094,12,10),beacon,.35*side,2.55);
  }
  // Porcelain pressure dial with the same calibrated arc as the HUD.
  const dialY = .79;
  // Fired enamel scale with a numbered pressure range and a red overrun.
  const ceramic = document.createElement('canvas');
  ceramic.width = ceramic.height = 384;
  const ctx = ceramic.getContext('2d');
  ctx.fillStyle = '#ffdc91';
  ctx.fillRect(0,0,384,384);
  ctx.fillStyle = '#492c21';
  ctx.textAlign = 'center';
  ctx.font = 'bold 32px Georgia';
  ctx.fillText('DEVREL',192,291);
  ctx.font = 'bold 21px Georgia';
  ctx.fillText('POST  ·  403',192,322);
  const arc = 1.4*Math.PI;
  const angle = p => Math.PI/2 + (.5-p)*arc;
  ctx.font = 'bold 26px Georgia';
  for(let i=0;i<=6;i++) {
    const a=angle(i/6);
    ctx.fillText(String(i*10),192+107*Math.cos(a),201-107*Math.sin(a));
  }
  const enamel = new T.CanvasTexture(ceramic);
  enamel.colorSpace = T.SRGBColorSpace;
  part(chassis,new T.CircleGeometry(.42,48),new T.MeshBasicMaterial({map:enamel}),0,dialY,.56);
  part(chassis,new T.TorusGeometry(.443,.056,8,48),brass,0,dialY,.56);
  part(chassis,new T.RingGeometry(.32,.399,20,1,angle(1),arc*(1-PRESSURE.high)),ember,0,dialY,.566);
  part(chassis,new T.RingGeometry(.27,.399,32,1,angle(PRESSURE.high),arc*(PRESSURE.high-PRESSURE.low)),
    new T.MeshBasicMaterial({color:0x007855}),0,dialY,.566);
  for(let i=0;i<=30;i++){
    const a=angle(i/30);
    part(chassis,new T.BoxGeometry(.012,i%5 ? .04 : .1,.01),iron,.35*Math.cos(a),dialY+.35*Math.sin(a),.58).rotation.z=a-Math.PI/2;
  }
  // Fix the porcelain face to the cast frame with four recessed screws.
  for(const x of [-.315,.315])for(const y of [-.315,.315]){
    part(chassis,new T.CylinderGeometry(.026,.026,.015,12),iron,x,dialY+y,.615).rotation.x=Math.PI/2;
    part(chassis,new T.BoxGeometry(.031,.005,.006),copper,x,dialY+y,.623).rotation.z=x>0 ? .7 : -.4;
  }
  part(chassis,new T.SphereGeometry(.062,12,8),brass,0,dialY,.62);
  for(let i=0;i<6;i++){
    const y = 2.7+i*1.7;
    part(chassis,new T.CylinderGeometry(.37,.37,.145,28),brass,0,y);
    part(chassis,new T.TorusGeometry(.372,.019,6,28),beacon,0,y).rotation.x=Math.PI/2;
  }
  weld(chassis);
  const needle = part(root,new T.ConeGeometry(.035,.41,6).translate(0,.135,0),
    new T.MeshBasicMaterial({color:0xb51c0c}),0,dialY,.613);
  const capsule = new T.Group();
  root.add(capsule);
  lathe(capsule,[[0,-.34],[.18,-.34],[.24,-.27],[.24,.24],[.18,.34],[0,.34]],brass);
  for(const y of [-.24,-.17,.17,.24]){
    part(capsule,new T.TorusGeometry(.243,.025,8,22),Math.abs(y) > .2 ? iron : signal,0,y).rotation.x=Math.PI/2;
  }
  part(capsule,new T.BoxGeometry(.34,.21,.025),ivory,0,0,.24);
  for(const side of [-1,1]) part(capsule,new T.BoxGeometry(.21,.018,.012),iron,.081*side,.037,.26).rotation.z=side*.55;
  weld(capsule);
  const piston = part(root,new T.CylinderGeometry(.285,.285,.28,24),engraved,0,1.53);
  const wheel = new T.Group();
  part(wheel,new T.TorusGeometry(.204,.036,8,28),copper);
  for(let i=0;i<3;i++) part(wheel,new T.BoxGeometry(.04,.39,.04),brass).rotation.z=i*Math.PI/3;
  part(wheel,new T.SphereGeometry(.07,12,8),brass);
  weld(wheel);
  wheel.position.set(-.85,1.58,.1);
  root.add(wheel);
  return (time, charge, flight) => {
    const p = charge ?? .07+.025*Math.sin(time*3);
    needle.rotation.z = (.5-p)*arc;
    wheel.rotation.z = -p*5;
    const launch = Math.max(0,flight);
    const kick = Math.sin(Math.min(1, launch/.32)*Math.PI);
    piston.position.y = 1.48-.13*p+.2*kick;
    // Return from the depot below the plinth, hidden inside the iron case.
    capsule.position.y = flight<0 ? 2-.13*p : flight<1.4
      ? 2+10*launch*launch+.15*kick
      : .78+1.22*T.MathUtils.smootherstep(flight,1.4,1.8);
    capsule.rotation.y = launch<1.4 ? launch*launch*9 : 0;
  };
}

// Re-form the engraved brass into a fluted bell. Work in model space
// after GLTFLoader's mesh dequantisation, leaving the held bowl untouched.
function soundBell(assets) {
  const source=assets.instantiate('brass_token_bowl',1);
  const shell=source?.getObjectByProperty('isMesh',true);
  if(!shell) return null;
  shell.updateWorldMatrix(true,false);
  const {position,uv}=shell.geometry.attributes;
  const points=new Float32Array(position.count*3);
  const v=new T.Vector3();
  for(let i=0;i<position.count;i++){
    v.fromBufferAttribute(position,i).applyMatrix4(shell.matrixWorld);
    const t=T.MathUtils.clamp((v.y+.25)*2,0,1);
    const petal=Math.cos(10*Math.atan2(v.z,v.x));
    const flare=(.15+.87*t*t)*(1+.046*t*petal);
    v.set(v.x*flare,.105+.545*t+.025*t*t*petal,v.z*flare).toArray(points,i*3);
  }
  const bell=new T.BufferGeometry();
  bell.setIndex(shell.geometry.index);
  bell.setAttribute('position',new T.BufferAttribute(points,3));
  bell.setAttribute('uv',uv);
  bell.computeVertexNormals();
  const finish=shell.material.clone();
  finish.color.setHex(0xf3ac62);
  return new T.Mesh(bell,finish);
}

// The brass horn and record move independently.
export function buildGramophone(group, {assets,finishes}) {
  const {iron,brass,copper,walnut,engraved}=finishes;
  const cabinet=assets.registerCase(.883,.65,.875);
  if(cabinet) {
    cabinet.position.y=.41;
    group.add(cabinet);
  }
  const base = new T.Group();
  for(const [w,h,y,m] of [[cabinet ? .73 : .85,.68,.4,walnut],[.92,.09,.1,brass],[.91,.08,.73,engraved],[.97,.045,.8,iron]]) {
    part(base,new T.BoxGeometry(w,h,w),m,0,y);
  }
  for (const x of [-.4,.4]) for (const z of [-.4,.4]) {
    part(base,new T.CylinderGeometry(.052,.046,.62,8),brass,x,.41,z);
  }
  part(base,new T.TubeGeometry(new T.CatmullRomCurve3([
    new T.Vector3(.32,.78,-.31), new T.Vector3(.32,1.24,-.31),
    new T.Vector3(.16,1.4,-.29), new T.Vector3(-.025,1.43,-.19)
  ]),16,.056,10,false),brass);
  // Pivot on the cabinet, clear of the bell. The stylus lands at y=.88.
  part(base,new T.CylinderGeometry(.045,.06,.165,16),brass,.39,.9,.29);
  part(base,new T.CylinderGeometry(.052,.052,.035,16),iron,.39,.972,.29);
  part(base,new T.CylinderGeometry(.016,.023,.085,12),brass,0,.872);
  group.add(weld(base));
  const disc = new T.Group();
  part(disc,new T.CylinderGeometry(.35,.35,.036,40),iron);
  part(disc,new T.CylinderGeometry(.12,.12,.04,22),ember);
  part(disc,new T.BoxGeometry(.064,.01,.01),ivory,.07,.021);
  for(let i=0;i<4;i++) part(disc,new T.TorusGeometry(.18+i*.045,.004,4,40),copper,0,.019).rotation.x=Math.PI/2;
  weld(disc);
  disc.position.y = .858;
  const horn = new T.Group();
  const bell=soundBell(assets);
  part(horn,new T.CylinderGeometry(.066,.052,.16,18),copper,0,.08);
  if(!bell) {
    const flare=new T.LatheGeometry([[.05,0],[.103,.32],[.19,.47],[.48,.64]].map(p=>new T.Vector2(...p)),40);
    const shell=brass.clone();
    shell.side=T.DoubleSide;
    part(horn,flare,shell);
  }
  // Dark sound port and brass grille recessed inside the throat.
  part(horn,new T.CylinderGeometry(.104,.083,.045,24),iron,0,.337);
  part(horn,new T.TorusGeometry(.099,.012,8,28),brass,0,.36).rotation.x=Math.PI/2;
  for(let i=-2;i<=2;i++){
    part(horn,new T.BoxGeometry(.014,.01,2*Math.sqrt(.01-(i*.034)**2)),brass,i*.034,.364);
  }
  weld(horn);
  if(bell) horn.add(bell);
  horn.position.set(-.025,1.43,-.19);
  const arm = new T.Group();
  part(arm,new T.TubeGeometry(new T.CatmullRomCurve3([
    new T.Vector3(.06,0,0), new T.Vector3(-.064,.01,0),
    new T.Vector3(-.176,0,-.046), new T.Vector3(-.253,-.018,0)
  ]),18,.016,8,false),brass);
  part(arm,new T.CylinderGeometry(.035,.035,.074,12),copper,.055).rotation.z=Math.PI/2;
  part(arm,new T.CylinderGeometry(.047,.047,.043,20),brass,-.253,-.039).rotation.x=Math.PI/2;
  part(arm,new T.ConeGeometry(.009,.045,8),iron,-.253,-.095).rotation.z=Math.PI;
  weld(arm);
  arm.position.set(.39,.997,.29);
  group.add(horn,disc,arm);
  let lowered=0;
  return (dt,time,danceBeat)=>{
    const playing=danceBeat!=null;
    const beat=danceBeat*Math.PI;
    lowered=T.MathUtils.damp(lowered,playing ? 1 : 0,12,dt);
    arm.rotation.z=-.29*(1-lowered);
    arm.rotation.y=-.22+lowered*(.245-.84*(danceBeat??0)/34);
    disc.rotation.y -= dt*7*lowered;
    horn.rotation.x = 1.1 + (playing ? .14 : .035)*Math.sin(playing ? beat : time*2);
    horn.rotation.z = .15 + (playing ? .3 : .08)*Math.sin(playing ? beat*.5 : time*1.5);
  };
}

export const CRATE_COOLDOWN=20;

// Paint the cartridge nameplates once, including a text fallback if the artwork
// failed to load. The UV ranges keep the faces in one draw call.
function harnessTray({brass,iron},icons) {
  const names=['OpenCode','Amp','OpenClaw','Pi','Hermes','Orca','OMP'];
  const tray=new T.Group();
  const canvas=document.createElement('canvas');
  canvas.width=256*names.length;
  canvas.height=320;
  const ctx=canvas.getContext('2d');
  const enamel=new T.MeshBasicMaterial({toneMapped:false});
  part(tray,new RoundedBoxGeometry(.955,.066,.22,1,.015),iron,0,-.312);
  for(const [i,name] of names.entries()) {
    const x=(i<4 ? i-1.5 : i-5)*.232;
    const y=i<4 ? -.15 : .15;
    part(tray,new RoundedBoxGeometry(.219,.274,.088,2,.016),brass,x,y);
    part(tray,new RoundedBoxGeometry(.196,.329,.046,1,.012),iron,x,y-.012,-.035);
    const face=new T.PlaneGeometry(.194,.242);
    const uv=face.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setX(j,(i+.012+.976*uv.getX(j))/names.length);
    part(tray,face,enamel,x,y,.045);
    ctx.fillStyle='#101c23';
    ctx.fillRect(0,0,256,320);
    if(icons) {
      const size=icons.height;
      if(name==='Pi'){
        ctx.fillStyle='#fff3d9';
        ctx.fillRect(32,22,192,192);
      }
      const pad=name==='Pi' ? 18 : 0;
      ctx.drawImage(icons,i*size,0,size,size,32+pad,22+pad,192-2*pad,192-2*pad);
    }
    ctx.fillStyle='#af8650';
    ctx.fillRect(18,233,220,3);
    ctx.fillStyle='#ffdfa2';
    ctx.font='bold 43px Georgia, serif';
    ctx.textAlign='center';
    ctx.fillText(name,128,icons ? 289 : 159,226);
    ctx.translate(256,0);
  }
  enamel.map=new T.CanvasTexture(canvas);
  enamel.map.colorSpace=T.SRGBColorSpace;
  enamel.map.anisotropy=4;
  return weld(tray);
}

export function buildCrate(group, world) {
  const {finishes,assets}=world;
  const {walnut,brass,iron,warning,engraved}=finishes;
  const cyan = new T.MeshBasicMaterial({color:0x65e7ff});
  const crate = new T.Group();
  // Cut each plank from a different strip of the same walnut slab.
  for(let i=0;i<5;i++) {
    const board=new RoundedBoxGeometry(1,.15,.93,1,.012);
    const uv=board.attributes.uv;
    for(let j=0;j<uv.count;j++) uv.setY(j,(uv.getY(j)+i)/5);
    part(crate,board,walnut,0,.085+.153*i);
  }
  for(const side of [-1,1]){
    part(crate,new T.BoxGeometry(.089,.79,.99),iron,side*.36,.4);
    for(const y of [.09,.67]) part(crate,new T.IcosahedronGeometry(.04),brass,side*.36,y,.5);
  }
  // A narrow cyan seam hints at the hidden rack while the lid is closed.
  part(crate,new T.BoxGeometry(.95,.037,.92),cyan,0,.778);
  part(crate,new RoundedBoxGeometry(.942,.021,.909,1,.009),iron,0,.806);
  for(const side of [-1,1]){
    part(crate,new T.BoxGeometry(.896,.011,.023),brass,0,.821,side*.408);
    part(crate,new T.BoxGeometry(.023,.011,.806),brass,side*.437,.821);
    for(let i=-5;i<=5;i++){
      part(crate,new T.BoxGeometry(.034,.008,.128),brass,i*.068,.819,side*.296);
    }
    part(crate,new T.BoxGeometry(.8,.012,.015),cyan,0,.822,side*.157);
  }
  part(crate,new T.CylinderGeometry(.103,.134,.016,20),brass,0,.822);
  // The telescoping support stays fixed while the cartridge tray swivels.
  const ram=part(group,new T.CylinderGeometry(.068,.068,1,16),engraved);
  part(crate,new RoundedBoxGeometry(.144,.194,.035,1,.012),engraved,0,.666,.485);
  part(crate,new T.TorusGeometry(.041,.012,6,16),brass,0,.647,.516);
  for(const side of [-1,1]) {
    const handle=new T.CatmullRomCurve3([[.49,.52,-.16],[.553,.48,-.16],
      [.568,.4,0],[.553,.48,.16],[.49,.52,.16]].map(([x,y,z])=>new T.Vector3(side*x,y,z)));
    part(crate,new T.TubeGeometry(handle,16,.018,6,false),brass);
  }
  const lid = new T.Group();
  part(lid,new RoundedBoxGeometry(1.035,.12,1,1,.018),walnut,0,.06,.5);
  for(const x of [-.36,.36]) part(lid,new T.BoxGeometry(.096,.16,1.024),iron,x,.06,.5);
  part(lid,new T.BoxGeometry(.562,.008,.11),warning,0,.123,.85);
  part(lid,new RoundedBoxGeometry(.09,.197,.03,1,.01),brass,0,.002,1.014);
  for(const x of [-.36,.36]){
    part(lid,new T.CylinderGeometry(.046,.046,.166,12),brass,x,0,0).rotation.z=Math.PI/2;
    for(const z of [.12,.88])part(lid,new T.CylinderGeometry(.028,.028,.014,6),brass,x,.144,z);
  }
  lid.position.set(0,.811,-.5);
  const tray=harnessTray(finishes,assets.textures.harnesses?.image);
  group.add(weld(crate),weld(lid),tray);
  return (time,cooldown)=>{
    const age=CRATE_COOLDOWN-cooldown;
    const reduced=world.reducedMotion;
    const open=reduced ? Number(age<8.6) :
      T.MathUtils.smootherstep(age,0,.5)*(1-T.MathUtils.smootherstep(age,8.1,8.6));
    const lift=reduced ? open :
      T.MathUtils.smootherstep(age,.36,.98)*(1-T.MathUtils.smootherstep(age,7.55,8.08));
    lid.rotation.x=-1.85*open-(cooldown||reduced ? 0 : .04*(1+Math.sin(time*2.9)));
    tray.visible=ram.visible=lift>0;
    if(!tray.visible)return;
    const dx=world.playerPos.x-group.position.x, dz=world.playerPos.z-group.position.z;
    const distance=Math.hypot(dx,dz);
    tray.position.y=.45+lift*.82;
    // Rotate only after the cartridges clear the case. The crate faces +X.
    tray.rotation.order='YXZ';
    tray.rotation.y=T.MathUtils.clamp(Math.atan2(-dz,dx),-1.2,1.2)*T.MathUtils.smoothstep(lift,.72,1);
    tray.rotation.x=-Math.atan2(world.currentEyeHeight-1.27,distance)*lift;
    tray.scale.setScalar(Math.min(1,world.camera.aspect*distance*1.13));
    // Stop inside the shelf at its pivot, below the cartridge faces.
    const shelfY=tray.position.y-.312*tray.scale.y;
    ram.scale.y=Math.max(.001,shelfY-.827);
    ram.position.y=.827+ram.scale.y/2;
  };
}

// The horn turns with the existing clout burst. Keep the bell facing the aisle
// on both sides of the room, with the driver and pedestal below the reward.
export function buildLoudspeaker(group,{iron,brass,engraved},side) {
  const base=new T.Group();
  const profile=[[0,0],[.59,0],[.59,.09],[.54,.14],[.45,.19],[.414,.3],
    [.37,.89],[.45,1.02],[.48,1.1],[.48,1.15],[.154,1.15],[.154,1.47],[0,1.47]];
  part(base,new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),32),iron);
  for(const [r,y] of [[.57,.105],[.42,.28],[.393,.9],[.48,1.115],[.15,1.25]]) {
    part(base,new T.TorusGeometry(r,.029,6,32),brass,0,y).rotation.x=Math.PI/2;
  }
  for(let i=0;i<12;i++) {
    const a=i*tau/12;
    part(base,new T.CylinderGeometry(.017,.023,.66,6),brass,.39*Math.sin(a),.59,.39*Math.cos(a));
  }
  part(base,new T.CylinderGeometry(.145,.145,.225,20),brass,0,1.34);
  group.add(weld(base));
  const horn=new T.Group();
  // Double-walled flared profile with a rolled lip and a dark throat.
  const bell=[[.073,0],[.088,.2],[.117,.335],[.17,.45],[.25,.54],[.356,.61],
    [.37,.64],[.36,.667],[.333,.663],[.244,.587],[.143,.485],[.09,.36],[.064,.23],[.054,0]];
  const angle=-side*1.39;
  part(horn,new T.LatheGeometry(bell.map(p=>new T.Vector2(...p)),36),engraved,-side*.2).rotation.z=angle;
  part(horn,new T.CylinderGeometry(.147,.147,.251,24),iron,-side*.227).rotation.z=angle;
  for(const d of [.106,.268]) {
    part(horn,new T.CylinderGeometry(.156,.156,.034,24),brass,side*(d-.2),0).rotation.z=angle;
  }
  part(horn,new T.CylinderGeometry(.072,.072,.031,18),iron,0,.036).rotation.z=angle;
  part(horn,new T.TorusGeometry(.352,.018,8,36),brass,side*.435,.116).rotation.set(-Math.PI/2,0,angle,'ZXY');
  weld(horn);
  horn.position.y=1.525;
  group.add(horn);
  return horn;
}

// One welded assembly per moving barrier, including both emitters.
export function buildEmitters(group,{iron,brass,warning},half,height) {
  const assembly=new T.Group();
  for(const x of [-half,half]) {
    const inward=-Math.sign(x);
    part(assembly,new T.CylinderGeometry(.125,.163,height+.21,16),iron,x,(height+.21)/2);
    part(assembly,new T.CylinderGeometry(.184,.244,.125,12),iron,x,.063);
    part(assembly,new T.CylinderGeometry(.158,.17,.24,18,1,true),warning,x,height-.34);
    for(const [y,r] of [[.145,.181],[height-.48,.17],[height-.204,.158],[height+.167,.15]]) {
      part(assembly,new T.CylinderGeometry(r,r,.045,16),brass,x,y);
    }
    part(assembly,new T.CylinderGeometry(.131,.15,.245,16),iron,x+inward*.108,height).rotation.z=-inward*Math.PI/2;
    part(assembly,new T.CylinderGeometry(.134,.134,.049,16),brass,x+inward*.218,height).rotation.z=Math.PI/2;
    part(assembly,new T.SphereGeometry(.104,12,8),ember,x,height+.221);
    part(assembly,new T.TorusGeometry(.094,.021,6,16),ember,x+inward*.249,height).rotation.y=Math.PI/2;
  }
  group.add(weld(assembly));
}

// The three bell jars share a linkage. Batch the stationary hardware and
// each bank of sliding bolts across all three cases, including the indicators.
export function buildModelLocks(world, cases) {
  const {brass,iron}=world.finishes;
  const frame=new T.Group(), left=new T.Group(), right=new T.Group();
  const lights=new T.MeshBasicMaterial({color:0xff9735});
  for (const {x,y,z} of cases) {
    for(const h of [-.46,.63]) {
      part(frame,new T.CylinderGeometry(.62,.62,.085,32,1,true),iron,x,y+h,z);
      for(const edge of [-.048,.048]){
        part(frame,new T.TorusGeometry(.62,.012,5,32),brass,x,y+h+edge,z).rotation.x=Math.PI/2;
      }
      for(let i=-6;i<=6;i++){
        const a=i*Math.PI/12;
        part(frame,new T.CylinderGeometry(.025,.025,.025,6),brass,
          x+.623*Math.sin(a),y+h,z+.623*Math.cos(a)).rotation.set(Math.PI/2,a,0,'YXZ');
      }
    }
    for(const side of [-1,1]){
      const rail=x+side*.62, centre=y+.085;
      part(frame,new T.BoxGeometry(.078,1.12,.105),brass,rail,centre,z);
      part(frame,new T.BoxGeometry(.19,.36,.23),iron,rail,centre,z+.13);
      part(frame,new T.BoxGeometry(.24,.19,.49),iron,rail,centre,z+.41);
      part(frame,new T.BoxGeometry(.13,.235,.06),brass,rail,centre,z+.64);
      const jaw=side<0 ? left : right;
      part(jaw,new T.BoxGeometry(.38,.084,.072),brass,x+side*.52,centre,z+.601);
      part(jaw,new T.BoxGeometry(.085,.23,.096),brass,x+side*.345,centre,z+.601);
      part(jaw,new T.BoxGeometry(.04,.154,.012),lights,x+side*.345,centre,z+.655);
    }
    // A row of status lamps below the core stays visible behind the barrier.
    for(let i=-3;i<=3;i++) {
      const a=i*.17;
      part(frame,new T.BoxGeometry(.068,.034,.014),lights,
        x+.628*Math.sin(a),y-.46,z+.628*Math.cos(a)).rotation.y=a;
    }
  }
  world.scene.add(weld(frame),weld(left),weld(right));
  let release=0;
  return (dt,unlocked)=>{
    const alert=Math.min(1,world.barrierAlert);
    const target=unlocked ? .245 : -.076*alert;
    release=world.reducedMotion ? (unlocked ? .245 : 0) : T.MathUtils.damp(release,target,unlocked ? 5 : 19,dt);
    left.position.x=-release;
    right.position.x=release;
    lights.color.setHex(unlocked ? 0x43ffc9 : alert>.1 ? 0xff3114 : 0xff9735);
  };
}
