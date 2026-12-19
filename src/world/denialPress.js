import { bindStampGrip } from './stampGrip.js';
import { appeals } from './receiptFlight.js';
import { dieFace, stampedAppeal } from './dieFace.js';
import * as THREE from 'three';
import { placard } from './foundry.js';

const {smoothstep:smooth, clamp} = THREE.MathUtils;
const deck = 1.47, trayZ = -17.42;
const release = .34, catchTime = .94;

// An articulated press attached to the Overseer's right hand. The die's origin is
// its ink surface, so contact is exactly at the top of the brass tray.
export class DenialPress {
  constructor(world) {
    this.world = world;
    this.root = new THREE.Group();
    world.scene.add(this.root);
    this.root.visible = false;
    const die = this.die = new THREE.Group();
    this.root.add(die);
    // Keep the contact patch on the brass even when the shadow camera
    // is following the player down the aisle.
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1.68,.71),
      new THREE.MeshBasicMaterial({color:0x130907,transparent:true,depthWrite:false,
        map:world.makeRadialGlowTexture('#ffffff'),opacity:0}));
    this.contact.rotation.x=-Math.PI/2;
    this.contact.position.set(0,deck+.004,trayZ);
    this.root.add(this.contact);
    const {iron}=world.finishes;
    const gold = new THREE.MeshStandardMaterial({color:0xfeb657, ...world.patina});
    const part = (geo, material, y, parent = die) => {
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = true;
      mesh.position.y = y;
      parent.add(mesh);
      return mesh;
    };
    this.face = dieFace(world,part);
    // Turned brass ferrules and a separate dark grip travel with the ram.
    const turned = points => new THREE.LatheGeometry(points.map(([r,y]) =>
      new THREE.Vector2(r,y)), 32);
    part(turned([[.41,0],[.41,.036],[.36,.05],[.34,.09],[.28,.115],
      [.245,.17],[.245,.205],[.15,.205],[.15,.22],[0,.22]]),gold,.61);
    this.piston = part(new THREE.CylinderGeometry(.14,.14,.55,20), iron,1.1);
    this.grip = new THREE.Group();
    this.grip.position.y = 1.39;
    die.add(this.grip);
    part(turned([[.13,-.12],[.23,-.105],[.29,-.06],[.32,.02],[.314,.09],
      [.28,.14],[.19,.19],[0,.2]]), iron, 0, this.grip);
    part(turned([[.115,-.16],[.248,-.16],[.263,-.135],[.25,-.108],
      [.22,-.095],[.22,-.07]]),gold,0,this.grip);
    part(new THREE.TorusGeometry(.315,.016,6,32),gold,.053,this.grip).rotation.x=Math.PI/2;
    // A spring-loaded piston recoils separately from the die.
    const coilPath = new THREE.CatmullRomCurve3(Array.from({length:97}, (_,i)=>{
      const angle = i*Math.PI/8;
      return new THREE.Vector3(.186*Math.cos(angle),i*.0048,.186*Math.sin(angle));
    }));
    this.spring = part(new THREE.TubeGeometry(coilPath,96,.024,6,false),gold,.81);
    this.hold = bindStampGrip(world,this.root,this.grip);
    this.ticket = world.assets.instantiate('rusty_403_ticket', .235, {rotY:-Math.PI/2});
    if (this.ticket) {
      this.ticket.traverse(node=>{
        if (!node.isMesh) return;
        node.material = node.material.clone();
        node.material.envMapIntensity = 1.14;
        node.material.emissive.setHex(0x95270a);
        node.material.emissiveIntensity = 0;
        this.ticketMetal = node.material;
        node.castShadow = false;
      });
      this.appeal = stampedAppeal(this.ticket);
      this.ticket.visible = false;
      world.bowlRig.add(this.ticket);
    }
    this.sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(.022,.022,.164),
      new THREE.MeshBasicMaterial(), world.mobile ? 40 : 84);
    const hot = new THREE.Color();
    for (let i = 0; i < this.sparks.count; i++) {
      hot.setHex([0xff6c21,0xffac3c,0xffdf8e][i%3]).multiplyScalar(3.35);
      this.sparks.setColorAt(i,hot);
    }
    const sheet = new THREE.PlaneGeometry(.22,.31,2,4);
    const corners = sheet.attributes.position;
    for (let i=0; i<corners.count; i++) {
      corners.setZ(i,1.45*corners.getY(i)**2 + .008*Math.sign(corners.getX(i)));
    }
    sheet.computeVertexNormals();
    this.papers = new THREE.InstancedMesh(sheet,
      new THREE.MeshStandardMaterial({
        map:placard('APPEAL','DENIED',true), roughness:.93, side:THREE.DoubleSide
      }),
      world.mobile ? 13 : 25);
    for (const mesh of [this.sparks,this.papers]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(mesh);
    }
    this.spark = new THREE.Object3D();
    this.active = false;
    this.reach = this.lift = this.strike = this.load = 0;
  }

  file(appeal) {
    if (this.appeal) this.appeal.material.map.offset.y = appeals.indexOf(appeal) / appeals.length;
  }

  plead(seconds, impact) {
    this.start(seconds, impact);
    this.offerDuration=seconds;
  }

  start(seconds, impact) {
    this.offerDuration=0;
    this.active = true;
    this.time = -seconds;
    this.impact = impact;
    this.root.visible = true;
    if (this.ticket) this.ticket.visible = false;
    if (this.appeal) this.root.add(this.appeal);
    this.primed = false;
    this.landed = false;
    this.world.audio.playHydraulicCraneSequence();
  }

  advance(dt) {
    if (!this.active) return;
    this.time += dt;
    const t = this.time;
    // Bring the die forward, lower it to aim, then cock the ram. Clear the
    // front of the tray before swinging back, so the slab has a way out.
    this.reach = smooth(t,-2.04,-.98) * (1-smooth(t,.49,1.21));
    this.load = smooth(t,-1.36,-1.02) * (1-smooth(t,-.96,-.66));
    this.strike = clamp((t+.255)/.255,0,1)**2.25 * (1-smooth(t,.315,.61));
    this.lift = smooth(t,-1.01,-.49) * (1-this.strike) * (1-smooth(t,0,.12));
    if (t-dt < -.47 && t >= -.47) this.world.audio.playPressLatch();
    if (this.time >= 0 && !this.primed) {
      this.primed = true;
      this.impact();
      this.impact = null;
    }
    if (this.time >= catchTime && !this.landed) {
      this.landed = true;
      this.world.audio.playRustySlabClang();
    }
    if (this.time > 1.65) {
      this.hold(t);
      this.active = this.root.visible = false;
    }
  }

  pose() {
    if (!this.active) return;
    const w = this.world;
    const t = this.time;
    const retract = 1-this.reach;
    const draw = smooth(t,-2.49,-1.82) * (1-smooth(t,1.03,1.47));
    const arc = Math.sin(Math.PI*this.reach);
    const quiet = w.reducedMotion;
    const arcHeight = quiet ? .08 : .44;
    const square = smooth(t,-.285,-.035)*(1-smooth(t,.345,.72));
    const flourish=quiet ? 0 : this.reason==='billing' ? .32*Math.sin(10*t)*this.load :
      this.reason==='repeat' ? -.47*this.lift : 0;
    const tension=quiet?0:smooth(t,-.65,-.45)*(1-smooth(t,-.27,-.08));
    const offset = ((quiet ? .66 : 1.32)+flourish)*this.reach*(1-square);
    this.die.position.set(-2.34*retract-.39*arc-offset,
      deck + 1.24*(1-this.strike) + (quiet ? .34 : 1.46)*this.lift
        - .18*this.load + arcHeight*arc - 2.98*(1-draw),
      trayZ - 2.28*retract + .32*arc - .13*this.lift);
    // The shoe squares up before it touches down. Only the spring and grip
    // overtravel after impact, leaving no daylight under the working face.
    this.die.rotation.set(.046*this.lift,.26*arc+.17*offset,
      .16*arc + .047*this.lift - .055*this.load);
    this.die.visible = draw > 0;
    const near = square*(1-smooth(this.die.position.y-deck,0,1.34));
    this.contact.visible=near>0;
    this.contact.material.opacity=.92*near;
    this.contact.scale.set(.78+.22*near,.64+.36*near,1);
    const rebound = t<0 || quiet ? 0 : Math.exp(-t*6.7)*Math.sin(32*t);
    const compression = -.092*tension + .183*rebound + .15*smooth(t,0,.042)*(1-smooth(t,.237,.378));
    this.face.setVerdict(t >= 0);
    this.face.ink.emissiveIntensity = .31 + .6*this.lift + .84*tension + (quiet || t<0 ? 0 : 1.7*Math.exp(-t*6));
    w.bowlRig.position.y -= .027*rebound;
    w.bowlRig.rotation.x += .09*rebound;
    this.grip.position.y = 1.39-compression;
    this.piston.position.y = 1.1-compression*.5;
    this.piston.scale.y = 1-compression/.55;
    this.spring.scale.y = 1-compression/.46;
    this.hold(t);
    this.sparks.visible = !quiet && t >= 0 && t < .82;
    this.papers.visible = !quiet && t >= .03 && t < 1.6;
    if (this.sparks.visible) this.filings(t);
    if (this.papers.visible) this.appeals(t);
    if (!this.ticket) return;
    this.appeal.material.map.offset.x = t < 0 ? 0 : .5;
    if (t < release) {
      // Feed the player's form up out of the slot while the ram rises.
      // The lower edge folds over the tray as the ram catches the paper.
      const feed = smooth(t,-1.31,-.85);
      const slip = this.appeal;
      slip.visible = feed > 0;
      slip.scale.set(7.25,7.25-1.92*this.strike,2);
      // Fold the sheet flat onto the tray before the die touches down.
      const flat=smooth(t,-.245,-.026);
      slip.position.set(.32*(1-square),deck+.012+(1-flat)*(.29+1.14*feed-.87*(1-feed)),
        trayZ+.59-.39*flat);
      slip.rotation.set(-.08-1.49*flat,0,.047*(1-flat));
      return;
    }
    this.eject(t, quiet);
  }

  filings(t) {
    const f = this.spark;
    for (let i=0; i<this.sparks.count; i++) {
      const side = i%2 ? 1 : -1;
      const v = (i*37%89)/89;
      const speed = 3.1+v*5.3;
      const vy = 1.55+(i*17%41)*.116;
      const a = side*(.45 + (i%9)*.19);
      const u = Math.max(0,t-i%6*.018);
      // The slow, heavy chips hit the metal shelf and skip once.
      const bounce=i%3===0 && vy<3.5;
      const skip=bounce ? Math.max(0,u-vy/8.6) : 0;
      const life = bounce ? .68 : .25+v*.26;
      const size = u>0 ? 1-smooth(u,.075,life) : 0;
      f.position.set(side*(.59+.18*(i%3)/2)+Math.sin(a)*speed*u,
        deck+.018+(skip ? skip*(.54*vy-8.6*skip) : u*(vy-8.6*u)),trayZ+.24+Math.cos(a)*speed*u);
      f.rotation.set(Math.atan2(skip ? 17.2*skip-.54*vy : 17.2*u-vy,speed),a,0,'YXZ');
      f.scale.set(size,size,size*(.6+v*1.4));
      f.updateMatrix();
      this.sparks.setMatrixAt(i,f.matrix);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
  }

  appeals(t) {
    const f = this.spark;
    for (let i=0; i<this.papers.count; i++) {
      const side = i%2 ? -1 : 1;
      const u = Math.max(0,t-.03-(i%4)*.041);
      const lift = 3.5 + (i*7%13)*.55;
      const spin = i*1.37+u*(5+i%4);
      const drift = 1-Math.exp(-2.1*u);
      f.position.set(side*(.96+drift*(1.28+(i%7)*.43+.21*Math.sin(spin))),
        Math.max(.033,deck+.04+u*(lift-6.9*u)), trayZ+.19+drift*(2+i%5));
      const fall = smooth(f.position.y,.033,.53);
      f.rotation.set(-Math.PI/2+Math.sin(spin)*fall,Math.cos(spin)*fall,i+u*3);
      f.scale.setScalar(smooth(u,0,.06)*(1-smooth(t,1.28,1.6)));
      f.updateMatrix();
      this.papers.setMatrixAt(i,f.matrix);
    }
    this.papers.instanceMatrix.needsUpdate = true;
  }

  returnSlab(elapsed) {
    this.eject(release + elapsed, this.world.reducedMotion);
  }

  eject(t, quiet) {
    const {ticket,world:w} = this;
    const p = clamp((t-release)/(catchTime-release),0,1);
    const age = Math.max(0,t-catchTime);
    // A short load on the wrists as the slab seats. The base pose is
    // rebuilt by the first-person rig before every frame.
    const ring = quiet ? 0 : Math.exp(-age*8)*Math.sin(25*age)*(1-smooth(age,.48,.66));
    w.bowlRig.position.y -= .035*ring;
    w.bowlRig.rotation.x -= .094*ring;
    ticket.visible = true;
    // Interpolate from the mouth of the press in the moving bowl frame.
    // Front-load the tumble so the engraving faces us on the descent.
    const pos = ticket.position.set(0,deck+.156,trayZ+.49);
    w.bowlRig.worldToLocal(pos);
    pos.multiplyScalar((1-p)**3);
    pos.x += quiet ? 0 : .53*p*(1-p);
    pos.y += .044 + (quiet ? .86 : 2.74)*p*(1-p) + .071*Math.abs(ring);
    const turn = quiet ? 0 : Math.PI*2*smooth(p,0,.56);
    ticket.rotation.set(turn-.625*p+.26*ring,.115*p-.12*ring,
      quiet ? 0 : .32*Math.sin(p*6.2)*(1-p)+.24*ring);
    // Hold the verdict out to read before settling the slab into the bowl.
    const held = quiet ? 0 : .19*smooth(p,.63,1)*(1-smooth(age,.27,.67));
    ticket.scale.setScalar(1+2.25*(1-p)**2+held);
    const slip = this.appeal;
    if (slip.parent !== ticket) ticket.add(slip);
    slip.visible = true;
    // The clamp draws the exposed form behind the slab during the tumble.
    const open = 1-smooth(p,0,.31);
    slip.scale.set(1.19+2.19*open,1.19+1.30*open,1);
    slip.position.set(0,.131-.082*open,.009+.052*open);
    slip.rotation.set(.12 + (quiet ? 0 : .48*Math.sin(p*15)*(1-p) + .46*ring),0,.047*(1-open));
    if (this.ticketMetal) this.ticketMetal.emissiveIntensity = .52*(1-smooth(p,.28,.88));
  }
}
