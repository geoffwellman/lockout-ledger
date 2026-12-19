import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { clamp, smoothstep, damp } = T.MathUtils;
const brass = 0xffbc64, leather = 0x532e29, iron = 0x303042;
const accessoryMaterial = new T.MeshStandardMaterial({
  vertexColors: true, roughness: .48, metalness: .33, envMapIntensity: 1.25
});
const costumes = [];

// Modelled around the hood on a 1.8 m developer. Share a single, vertex-coloured
// mesh for each outfit so each additional costume costs only one draw call.
function headwear(variant) {
  if (costumes[variant]) return costumes[variant];
  const parts = [];
  function add(geo, colour, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const tint = new T.Color(colour);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    parts.push(g);
  }
  const ring = (r,w) => new T.TorusGeometry(r,w,6,18);
  const disc = (r,d) => new T.CylinderGeometry(r,r,d,20);
  const temple = side => {
    add(new T.BoxGeometry(.009,.009,.167),brass,.1*side,.122,.153,0,-.19*side);
  };
  const lens = (x,y,r,colour,z = .233) => {
    add(disc(r,.015),colour,x,y,z,Math.PI/2);
    add(ring(r,.005),brass,x,y,z+.008);
    add(new T.SphereGeometry(.006,6,5),0xfff5cc,x-.009,y+.01,z+.012);
  };
  switch (variant) {
    case 0: // The auditor
      add(disc(.151,.014).scale(1,1,1.15),iron,0,.231,.073);
      add(new T.CylinderGeometry(.114,.106,.143,20).scale(1,1,1.22),iron,0,.306,.073);
      add(disc(.111,.036).scale(1,1,1.22),0xbe4728,0,.26,.073);
      add(ring(.114,.005).scale(1,1.22,1),brass,0,.377,.073,Math.PI/2);
      temple(1);
      lens(.049,.124,.035,0x48c9d2);
      add(new T.BoxGeometry(.004,.096,.004),brass,.082,.072,.234,0,0,.12);
      break;
    case 1: // The night shift
      add(new T.TorusGeometry(.139,.012,7,18,Math.PI).scale(1,1.12,1),leather,0,.173,.074);
      for (const s of [-1,1]) {
        add(disc(.071,.042),iron,.125*s,.119,.053,0,0,Math.PI/2);
        add(disc(.054,.012),brass,.149*s,.119,.053,0,0,Math.PI/2);
        add(disc(.039,.016),0x31c9ad,.155*s,.119,.053,0,0,Math.PI/2);
        temple(s);
      }
      add(new T.BoxGeometry(.21,.045,.032),iron,0,.126,.224);
      add(new T.BoxGeometry(.164,.013,.008),0x87fff3,0,.126,.242);
      break;
    case 2: // The engineer
      add(new T.SphereGeometry(.136,20,10,0,2*Math.PI,0,Math.PI/2).scale(1,1.04,1.21),0xd68029,0,.21,.067);
      add(disc(.147,.018).scale(1,1,1.17),brass,0,.214,.075);
      add(disc(.05,.056),leather,0,.259,.222,Math.PI/2);
      lens(0,.259,.037,0xffeb85,.253);
      break;
    case 3: // The archivist
      add(new T.SphereGeometry(.148,18,10).scale(1,.57,1.12),0x973043,-.012,.27,.07,0,0,.16);
      add(disc(.12,.019).scale(1,1,1.25),leather,0,.215,.087,-.1);
      for (const s of [-1,1]) {
        temple(s);
        lens(.047*s,.122,.036,0x456590);
      }
      add(new T.BoxGeometry(.024,.008,.009),brass,0,.125,.238);
      break;
  }
  costumes[variant] = mergeGeometries(parts);
  return costumes[variant];
}

export function bindDeveloper(model, rig, height, variant) {
  if (!rig) return;
  const head = rig.bones.Head;
  if (head) {
    const accessory = new T.Mesh(headwear(variant),accessoryMaterial);
    accessory.quaternion.copy(head.axes).invert();
    accessory.scale.setScalar(height / (1.8 * head.bone.getWorldScale(new T.Vector3()).x));
    head.bone.add(accessory);
  }
  bindLegs(model,rig);
}

export function bindLegs(model,rig) {
  // Solve in the sagittal plane. Measure both legs, since their bind poses differ.
  const toLocal = new T.Matrix4().copy(model.matrixWorld).invert();
  const point = name => rig.bones[name].bone.getWorldPosition(new T.Vector3()).applyMatrix4(toLocal);
  rig.legs = ['L_', 'R_'].map(side => {
    const knee = point(side+'Calf');
    const lower = point(side+'Foot').sub(knee);
    const upper = knee.sub(point(side+'Thigh'));
    return {
      thigh: side+'Thigh', calf: side+'Calf', foot: side+'Foot',
      a: Math.hypot(upper.y,upper.z), b: Math.hypot(lower.y,lower.z),
      a0: Math.atan2(-upper.z,-upper.y), b0: Math.atan2(-lower.z,-lower.y),
      dy: -upper.y-lower.y, dz: upper.z+lower.z
    };
  });
}

export function placeFoot(pose,leg,stride,lift) {
  const {a,b,a0,b0} = leg;
  const y = leg.dy-lift, z = leg.dz+stride;
  const length = Math.min(a+b, Math.hypot(y,z));
  const direction = Math.atan2(-z,y);
  const upper = direction-Math.acos(clamp((a*a+length*length-b*b)/(2*a*length),-1,1))-a0;
  const lower = direction+Math.acos(clamp((b*b+length*length-a*a)/(2*b*length),-1,1))-b0;
  pose(leg.thigh,upper);
  pose(leg.calf,lower-upper);
  pose(leg.foot,-lower,leg.toeYaw ?? 0);
}

function gesture(t,start,peak,end) {
  return smoothstep(t,start,peak)*(1-smoothstep(t,peak,end));
}

export function animateDeveloper(actor,dt,time,player,impact,danceBeat,reduced) {
  const {rig,variant,phase,bodyPivot,baseYaw,pos,height} = actor;
  if (!rig?.pose) return;
  const {pose,legs} = rig;
  const dx = player.x-pos.x, dz = player.z-pos.z;
  const distance = Math.hypot(dx,dz);
  const angle = Math.atan2(dx,dz)-baseYaw;
  const look = Math.atan2(Math.sin(angle),Math.cos(angle));
  const near = (1-smoothstep(distance,3.5,8))*(1-smoothstep(Math.abs(look),1.85,2.7));
  actor.turn = damp(actor.turn ?? 0, clamp(look,-1.18,1.18)*near,6,dt);
  actor.attention = damp(actor.attention ?? 0,near,4,dt);

  const scale = height/1.8;
  const energy = reduced ? .36 : 1;
  const sentry=rig.profile?.prop==='warrant';
  const clock = time*(.88+.17*Math.sin(phase*3.61))+phase*1.52;
  const t = clock%6.4;
  const sway = Math.sin(clock*2.7);
  const ask = gesture(t,.42,1.37,2.68);
  const read = gesture(t,2.82,3.73,5.42);
  const blink = gesture(t,5.08,5.49,6.18);
  // The sound travels out from the desk. A beat later, each pair checks
  // on the developer across the aisle and lowers their paperwork.
  const heard=impact == null ? -1 : impact-Math.max(0,pos.z+15)*.033;
  const flinch=gesture(heard,0,.145,.93);
  const slump=gesture(heard,.32,1.16,3.1)*energy;
  const speaking=actor.speaking=Math.max(0,(actor.speaking??0)-dt);
  const aside=Math.max(slump,energy*smoothstep(speaking,0,.45));
  const panic=energy*gesture(heard,.08,.46,1.58)*(sentry?.26:1);
  const collapse=rig.profile?.prop==='bowl'&&!actor.rally ? energy*gesture(heard,.36,.92,3.04) : 0;
  const shuffle=actor.shuffle??0;
  // Pairs face each other before the first line. The listener waits for a
  // gap, then leans in. Yield to the player, the verdict and the march.
  const pairClock=(time+(actor.row??0)*2.17+240)%13;
  const retort=baseYaw<0;
  const chatting=!actor.isVip && !actor.rally && actor.march==null && !sentry;
  const chat=chatting ? gesture(pairClock,.1,1.15,5.5)*(1-actor.attention)*(1-slump) : 0;
  const talk=chat*gesture(pairClock,...(retort?[2.1,2.8,4.85]:[.25,1.35,2.58]));
  const engaged=Math.max(chat,smoothstep(speaking,0,.35),smoothstep(actor.listening??0,0,.3));
  const facePair=actor.facePair=damp(actor.facePair??0,engaged*energy,6,dt);
  const cheer=actor.cheer??0;
  const startled = energy*flinch;
  const beat = (danceBeat ?? 0)*Math.PI + .23*Math.sin(phase);
  const groove = Math.sin(beat);
  const active = danceBeat != null ? 1 : 0;
  actor.danceMix = damp(actor.danceMix ?? 0,active,9,dt);
  const mix = actor.danceMix;

  // Two short bursts and a dead stop. Offset the idle cycles so the whole
  // aisle never ticks in unison. A spoken line restarts the gesture on cue.
  const age = time - (actor.outburstAt ?? -10);
  const reacting = age >= 0 && age < 2.2;
  const tick = reacting ? age : clock % 3.95;
  const nerves = reduced || actor.isVip || actor.rally ? 0 :
    (1-mix)*(1-Math.max(flinch,slump))*(reacting ? 1 : .12+.52*actor.attention);
  const pulse = nerves*(gesture(tick,0,.12,.64)+gesture(tick,.91,1.02,1.68));
  const twitch = pulse*Math.sin(tick*(21+variant*2));
  const check = nerves*(gesture(tick,.06,.2,.46)-gesture(tick,.92,1.05,1.39));
  const bounce = (sentry?0:1)*(pulse+twitch)*(variant===1 ? .024 : .009);

  // Alternate the leading foot on the return. The body follows the midpoint
  // while the other shoe stays planted. Keep the VIP on their small platform.
  // Some lean on the rail, others hang back with one shoe well ahead.
  // Keep the offset through both steps so the planted shoe never slides.
  const march=actor.march;
  const marching=march!=null && actor.group.position.z> -15.49;
  const stance = actor.isVip||marching ? 0 : .102*Math.sin(phase*2.13);
  // An impatient pair takes two short steps into the aisle, then backs
  // up in reverse order. The skinned boots and shade share the offset.
  const pace=actor.pace=damp(actor.pace??0,chatting&&!reduced&&!actor.signed&&distance>2.7&&
    (variant===1||variant===2)&&danceBeat==null&&!speaking&&!slump?1:0,5,dt);
  const reach = marching ? .52 : (sentry?.13:1)*(actor.isVip ? .095 : .24+.09*Math.cos(phase*2.47)+.27*pace)*scale*energy;
  const gait=marching ? Math.cos(march*9.7+phase) : 0;
  const left = marching ? .5+.5*gait : smoothstep(t,.06,.55)-smoothstep(t,4.61,5.14);
  const right = marching ? .5-.5*gait : smoothstep(t,.52,1.02)-smoothstep(t,4.16,4.68);
  const lead = Math.abs(left-right);
  const stride = reach*(left+right)*.5;
  const crouch = variant===2 ? .046 : 0;
  const dip = scale*((marching ? .048 : 0)+.32*collapse+.046*panic+.026*shuffle+.006+stance*stance+crouch+bounce+energy*(.04*lead+.015*(1+sway)+.115*flinch+.096*mix*(.5+.5*groove)));
  bodyPivot.position.set(0,-dip,stride);
  bodyPivot.rotation.y=(Math.sign(baseYaw)*Math.PI*.5-baseYaw)*.53*facePair;
  if(actor.shade)actor.shade.position.z=stride;
  placeFoot(pose,legs[0],reach*left-stride+stance*scale,dip+.092*Math.sin(shuffle*Math.PI)+(marching ? .093*Math.max(0,Math.sin(march*9.7+phase)):0)+.079*energy*scale*Math.sin(left*Math.PI));
  placeFoot(pose,legs[1],reach*right-stride-stance*scale,dip+(marching ? .093*Math.max(0,-Math.sin(march*9.7+phase)):0)+.085*shuffle+scale*(bounce+.079*energy*Math.sin(right*Math.PI)));

  // Shared hand targets keep the appeal slip, which is skinned into both hands,
  // level even when the shoulders rise and the forearms draw it close to read.
  let bend, raise, fold, nod, lean;
  switch(variant) {
    case 0: // Offer the petition, then inspect it with the monocle.
      bend=.25*ask+.06*read; raise=.83*ask; fold=.72*read; nod=.28*read; lean=.09*sway;
      break;
    case 1: // Check both ends of the queue and impatiently shake the slip.
      bend=.08-.14*read; raise=.35*read+.21*ask; fold=.42*ask+.16*ask*Math.sin(clock*14); nod=.13*sway; lean=-.16*read;
      break;
    case 2: // Lean in to listen, then let the shoulders slump.
      bend=.36*read-.09*ask; raise=.62*read-.17*ask; fold=.4*ask; nod=.28*ask-.16*read; lean=.18*ask-.12*read;
      break;
    default: // Read, shake the head and appeal to the ceiling.
      bend=.13*ask-.19*read; raise=.62*read; fold=.88*ask; nod=.37*ask-.2*read; lean=.12*read;
  }
  const listen = actor.attention;
  const turn = actor.turn;
  // A passer-by gets a glance. Only someone close enough to inspect the
  // form interrupts the way each developer carries it.
  const greet = actor.greet = damp(actor.greet ?? 0,
    (1-smoothstep(distance,2.6,5.2))*near,5,dt);
  const idle = actor.isVip ? 0 : (1-greet*.62)*(1-mix)*(1-(actor.support ?? 0))*(1-flinch);
  const side = Math.sign(baseYaw);
  let gaze = 0;
  lean += .13*Math.sin(phase*1.86)*idle;
  switch (variant) {
    case 0: // Bring the small print up to the monocle.
      bend += .12*idle; nod += .19*idle;
      raise += .51*idle*(1-ask); fold += .36*idle*(1-ask-read);
      break;
    case 1: // Let the paper hang near the belt while listening up the line.
      bend -= .12*idle; lean -= side*.16*idle;
      raise -= .63*idle; gaze = side*.66*(1-read);
      break;
    case 2: // Hunched over the page with elbows tucked in.
      bend += .32*idle; fold += .52*idle; nod += .17*idle; break;
    case 3: // Lean on the opposite hip and glance back down the hall.
      bend -= .12*idle; lean += side*.14*idle;
      nod -= .21*idle; raise += .16*idle; gaze = -side*.47*(1-ask);
      break;
  }
  // Keep both hands on the paper throughout the different nervous habits.
  let scan = 0;
  switch(variant) {
    case 0: // Auditor rechecks the fine print, then snaps back to eye contact.
      fold+=.37*pulse; nod+=.44*check; raise+=.12*twitch; break;
    case 1: // Night shift hears something in the headphones.
      scan=.66*check; lean-=.19*check; nod+=.15*twitch; break;
    case 2: // Engineer lunges in to confide, glances over a shoulder.
      bend+=.31*pulse; scan=-.56*check; lean+=.11*twitch; break;
    default: // Archivist rattles the slip in both hands.
      raise+=.24*twitch; fold+=.25*pulse; scan=.24*check; nod-=.2*pulse;
  }
  if(rig.profile){
    bend=.55*bend+rig.profile.lean;
    switch(rig.profile.prop){
      case 'bowl': nod+=.22*read; bend+=.14*ask; raise=.68*ask+.18*read; break;
      case 'receipt': nod-=.24*read; raise=.18*ask+.28*read+.14*twitch; break;
      case 'laptop': lean+=.09*sway; nod+=.1*Math.sin(clock*5); raise=.12*ask; break;
      case 'drives': bend+=.13*read; raise=.22*ask; lean*=.53; break;
      case 'warrant': lean*=.12; nod*=.19; bend*=.15; scan*=.1; raise=.54*greet; break;
      case 'slate': nod+=.32*read; raise=.57*read+.28*ask; break;
    }
  }
  const argue=energy*smoothstep(speaking,.04,.41);
  const reply=energy*smoothstep(actor.listening??0,.02,.51);
  actor.listening=Math.max(0,(actor.listening??0)-dt);
  raise+=.22*argue*(1+Math.sin(time*8))+.36*panic;
  nod+=.14*argue*Math.sin(time*11)+.38*collapse;
  scan+=side*(.45*reply+.28*argue)+.28*reply*Math.sin(time*8);
  bend+=.48*collapse-.27*panic+.14*argue;
  lean+=side*(.16*panic+.12*reply);
  const attentionAngle=(side*Math.PI*.5-baseYaw)*facePair;
  scan+=.43*attentionAngle-.24*turn*facePair;
  nod+=.21*talk*Math.sin(9*time)-.32*cheer;
  raise+=.36*talk+.86*cheer;
  bend+=.24*talk-.19*cheer;
  lean+=side*.1*cheer*Math.sin(time*6+phase);
  const rhythm = Math.sin(beat*.5);
  const pitch = energy*T.MathUtils.lerp(bend+.052*sway+.13*greet,.12*groove,mix)-.26*startled+.19*slump;
  const twist = turn*.46*(1-facePair) + energy*T.MathUtils.lerp(.21*Math.sin(clock*1.82),.53*rhythm,mix);
  const tilt = energy*T.MathUtils.lerp(lean+.07*(left-right),.29*groove,mix);
  pose('Waist',pitch*.38,twist*.35,tilt*.42);
  pose('Spine01',pitch*.4,twist*.4,tilt*.35);
  pose('Spine02',pitch*.22,twist*.25,tilt*.23);
  const glance = sentry ? 0 : variant===3 ? .36*ask*Math.sin(clock*10) : .27*Math.sin(clock*2);
  const yaw = turn*.54 + energy*(glance*(1-listen)-.4*mix*rhythm) - .54*turn*aside + .34*side*aside + scan
    + gaze*idle*(1-aside)*(1-pulse);
  // The clerk's bind pose already looks up at the counter. Bring his
  // visor down to meet a visitor, then let him look back up at the board.
  const chin=rig.profile?.chin??0;
  const headPitch = chin*(.62+.38*listen)+energy*((nod+.18*blink)*(1-listen*.75)-listen*.14+mix*.23*groove)+.41*startled+.16*slump+.076*aside*Math.sin(13*time);
  pose('NeckTwist01',headPitch*.33,yaw*.35);
  pose('Head',headPitch*.67,yaw*.65,-tilt*.57+.08*energy*sway);

  const rally = actor.rally ? 1 : actor.signed ? .53 : 0;
  actor.support = damp(actor.support ?? 0, rally, 7, dt);
  const salute = actor.support * (reduced ? 1 : 1.12+.14*Math.sin(time*6));
  const lift = salute + (1-actor.support)*energy*T.MathUtils.lerp(raise+.14*listen+.2*greet+.09*sway,.42+.41*rhythm,mix)+.47*startled-.19*slump;
  const elbow = energy*T.MathUtils.lerp(fold,.16+.23*groove,mix)+.27*startled;
  if(rig.present){
    rig.present(clamp(lift+.14*elbow,-.16,1.19),pitch,ask*energy,read*energy,twitch,greet,sway*energy,clock,reduced?0:(1-mix)*(1-flinch)*(1-actor.support));
    return;
  }
  if(rig.carry){
    rig.carry(clamp(lift+.36*elbow,-.13,1.16),-pitch*.75);
    return;
  }
  const wrist = .88*(lift+elbow)-pitch*.55;
  pose('L_Upperarm',-lift);
  pose('R_Upperarm',-lift);
  pose('L_Forearm',-elbow);
  pose('R_Forearm',-elbow);
  pose('L_Hand',wrist);
  pose('R_Hand',wrist);
}
