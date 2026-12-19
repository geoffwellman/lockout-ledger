import { curtainCall } from './finale.js';
import { pipework } from './pipework.js';
import { inspection, pressureLines } from './inspection.js';
import { bootShadows } from './grounding.js';
import {skirtPost} from './aisle.js';
import { Stride } from './stride.js';
import { ThirdPerson } from './thirdPerson.js';
import { reportByline } from '../reportSource.js';
import {bindCast,queueSlot} from './queueCast.js';
import { ReceiptFlight } from './receiptFlight.js';
import { outfits, trackedMud, worktop } from './wear.js';
import { fitBowlHands } from './bowlHands.js';
import { queueRails } from './queueRails.js';
import { furnaceGrates, gratePositions, hallFloor } from './furnaceGrates.js';
import { buildTrapdoor, hatchOpening } from './trapdoor.js';
import { masonry, brickPier } from './masonry.js';
import { architecturalMetal } from './architecturalMetal.js';
import { buildGallery } from './gallery.js';
import { buildExitGate } from './exitGate.js';
import { signwrite } from './wallPaint.js';
import { counterMeters, mountLadle, serialPlate } from './meterwork.js';
import { postalProps } from './post.js';
import { HallBloomPass, HallQuality } from './quality.js';
import { hydraulics } from './hydraulics.js';
import { relief, agedBrass, fixtureFinishes } from './surfaces.js';
import { clerestory, fittings, furnish } from './foundry.js';
import { cogwheel, ridgeLight } from './mouldings.js';
import { airPass, bays, lightHall, hallMaterials, sunlitDust } from './daylight.js';
import { addHallLights } from './hallLights.js';
import { animateOverseer } from './overseerMotion.js';
import { captureSkeletonRig } from './characterRig.js';
import { bindDeveloper, animateDeveloper } from './queueActors.js';
import { CRATE_COOLDOWN, buildModelLocks, buildLoudspeaker, buildEmitters, buildGramophone, buildCrate, buildPostalEngine, createAppealClock } from './clockwork.js';
import { Verdict } from './verdict.js';
import { DenialPress } from './denialPress.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';

// Verified yaw offsets: Tripo 3/4 plates reconstruct facing +X, so -PI/2 faces +Z (toward viewer)
const MODEL_YAW = {
  overseer: -Math.PI / 2,
  orphan: -Math.PI / 2,
  lantern: -Math.PI / 2,
  bowl: 0,
  ticket: -Math.PI / 2
};

const rimBlue = 0x70c0ff;
const rimIntensity = 67;
const visorWhite = new THREE.Color(0xffffff);
const signPoint = new THREE.Vector3();
const signSize = new THREE.Vector3();
const shown = node => { for (; node; node = node.parent) if (!node.visible) return false; return true; };
// True when two screen rectangles [x, y, half width, half height] touch.
const crowded = (a,b) => Math.abs(a[0]-b[0]) < a[2]+b[2]+.03 && Math.abs(a[1]-b[1]) < a[3]+b[3]+.04;
const impactRed = new THREE.Color(0xff3118);
const BARRIER_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vViewPos;
    void main() {
      vUv = uv;
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      vViewPos = -mvPos.xyz;
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uPulse;
    uniform float uVipMode;
    uniform float uFocus;
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vViewPos;

    void main() {
      vec3 viewDir = normalize(vViewPos);
      float fresnel = pow(max(0.0, 1.0 - abs(dot(vNormal, viewDir))), 2.4);

      // Keep the die and clerk visible through the centre of the glass.
      vec2 border = min(vUv, 1.0 - vUv) * vec2(12.9, 6.1);
      float rim = min(border.x, border.y);
      float edge = 1.0 - smoothstep(0.0, 0.26, rim);
      float alert = 1.0 - smoothstep(.42, 1., uPulse);
      vec2 offset = vec2(vUv.x - .5, vUv.y) * vec2(12.9, 6.1);
      float radius = length(offset);
      float front = radius - uPulse * 12.;
      float wake = smoothstep(-2.6, -.2, front) * (1. - smoothstep(0., .5, front));
      float crest = 1. - smoothstep(.0, .58, abs(front));
      vec2 p = offset * 1.6;
      vec2 period = vec2(1.0, 1.73205);
      vec2 a = mod(p, period) - period * 0.5;
      vec2 b = mod(p + period * 0.5, period) - period * 0.5;
      vec2 cell = abs(dot(a,a) < dot(b,b) ? a : b);
      float d = max(cell.x, dot(cell, vec2(0.5, 0.866025)));
      float grid = smoothstep(0.47 - fwidth(d), 0.5, d);
      float scan = pow(0.5 + 0.5*cos(vUv.y*12.56 - uTime*1.85), 18.0);
      float falloff = 1.0 - smoothstep(0.0, 2.7, rim);
      vec3 field = mix(vec3(0.09,0.19,1.0), vec3(0.04,0.84,1.3), edge + scan*(1.0-edge));
      field = mix(field, vec3(1.65,.038,.012) + crest*vec3(2.1,.54,.055), alert);
      field = mix(field, vec3(0.12,1.0,0.52), uVipMode);
      float alpha = (.012 + fresnel*.08 + edge*.26 + falloff*(scan*.05 + grid*.13))*.24;
      alpha += alert*(edge*.32 + grid*falloff*.09 + smoothstep(.2,1.6,radius)*
                      (grid*(.47*wake + .26*crest) + .052*crest));
      // Let the alert travel along the perimeter without masking the grip.
      float sightline = 1. - smoothstep(1.45,4.1,abs(offset.x));
      alpha *= 1. - .78*uFocus*sightline;
      gl_FragColor = vec4(field, alpha * (1.0 - .55*uVipMode));
    }
  `
};

export class WorkhouseWorld {
  constructor(canvas, assets, audio) {
    this.canvas = canvas;
    this.assets = assets;
    this.audio = audio;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance'
    });
    this.mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x080e20);
    this.scene.fog = new THREE.FogExp2(0x202735, 0.021);

    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.08, 165);
    this.playerPos = new THREE.Vector3(0, 1.7, 4.2);
    this.currentEyeHeight = 1.7;
    this.yaw = 0;
    this.pitch = 0.12;
    this.approachCounter = false;
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.velZ = 0;
    this.velX = 0;
    this.shakeAmount = 0;
    this.stride = new Stride();
    this.walkBobPhase = 0;

    // Bowl & Overseer animation state
    this.pleaAnim = 0;
    this.pulse = { value: 1 }; // Normalised time since the last rejection, 1 at rest.
    this.visorFlash = 0;
    this.overseerRecoil = 0;
    this.handover = null;
    this.fakeoutTimer = -1;
    this.cloutDispenseTimer = -1;
    this.cloutPassMode = false;
    this.ticketDropped = false;

    // Post-processing
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new HallBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.19,
      0.22,
      1.04
    );
    this.air = airPass(this);
    this.composer.addPass(this.air);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Dynamic collections
    this.signSprites = [];
    this.gaslampFlames = [];
    this.modelShrines = [];
    this.orphans = [];
    this.playerSupplicant = null;
    this.shards = [];
    this.sweepers = [];
    this.cloutPodiums = [];
    this.dmTube = null;
    this.dmCapsuleAnim = -1;
    this.dmPressure = null;
    this.danceBeat = null;
    this.readingReply = false;
    this.usingPost = false;
    this.rallyTime = -1;
    this.jukeboxStation = null;
    this.thirdPartyCrate = null;
    this.thirdPartyCooldown = 0;
    this.steamPuffs = [];
    this.sweepersActive = false;
    this.shardsActive = false;
    this.sweeperCooldown = 0;

    this.coronaTexture = this.makeRadialGlowTexture('#ffb443');

    this.patina=agedBrass();
    this.finishes=fixtureFinishes(assets.textures,this.patina);
    this.castings=architecturalMetal(this);
    this.brick=masonry(assets.textures.brick);
    this.buildEnvironmentMap();
    this.lightMaterials = hallMaterials(this.scene.environment, this.pulse);
    this.buildRationHall();
    this.leaks=pipework(this);
    this.buildDispensaryAndModelShrines();
    this.buildRationOverseerAndHydraulicCrane();
    this.archiveLights=furnish(this,bays);
    this.buildFirstPersonBowl();
    this.signatureCount = 0;
    this.collectingSignatures = false;
    this.updatePost = postalProps(this);
    this.press = new DenialPress(this);
    this.drivePress=hydraulics(this);
    this.inspect=inspection(this);
    this.flexLines=pressureLines(this);
    this.contactShade = new THREE.MeshBasicMaterial({
      color:0x140d0a,map:this.makeRadialGlowTexture('#ffffff'),transparent:true,
      opacity:.94,depthWrite:false
    });
    this.footprint = new THREE.PlaneGeometry(1.7,1).rotateX(-Math.PI/2);
    this.verdict=new Verdict(this);
    this.buildEvidenceShards();
    this.receipt = new ReceiptFlight(this.coronaTexture);
    this.scene.add(this.receipt);
    this.buildToSSweeperGates();
    this.buildDevRelDmTube();
    this.buildViralCloutPodiums();
    this.buildEasterEggStations();
    this.buildAtmosphereParticles();
    this.stationsOpen = false;
    this.stations = [this.dmTube, ...this.cloutPodiums, this.jukeboxStation, this.thirdPartyCrate];
    // Three compiles a different lighting shader for every point-light count.
    // These fixtures stay in world space while the stations themselves are hidden.
    for (const station of this.stations) {
      station.group.visible = false;
      if (station.light) {
        this.scene.attach(station.light);
        station.brightness = station.light.intensity;
        station.light.intensity = 0;
      }
    }

    this.scene.add(this.camera);
    this.lightMaterials(this.scene);
    this.thirdPerson = new ThirdPerson(this);
    this.groundCast = bootShadows(this);
    signwrite(this.wallFinish,this.mobile);

    this.quality=new HallQuality(this);
    this.quality.resize();
    window.addEventListener('resize', () => this.quality.resize());
  }

  revealStations() {
    if (this.stationsOpen) return;
    this.stationsOpen = true;
    for (const station of this.stations) {
      station.group.visible = true;
      if (station.light) station.light.intensity = station.brightness;
    }
  }

  async prepareHall() {
    const { renderer, scene, camera, composer, press } = this;
    // Compile even hidden meshes for the HDR render target used in play.
    const target = renderer.getRenderTarget();
    let programs;
    try {
      renderer.setRenderTarget(composer.readBuffer);
      programs = renderer.compileAsync(scene, camera);
    } finally {
      renderer.setRenderTarget(target);
    }
    await programs;

    // Prime the geometry, textures and post-processing in one offscreen frame.
    const position = camera.position.clone();
    const toScreen = composer.renderToScreen;
    const hidden = [this.verdict.debris,this.verdict.shade,this.bowlGemsGroup,press.root, press.ticket, this.receipt,
      ...this.stations.map(s => s.group)].filter(node => node && !node.visible);
    try {
      for (const node of hidden) node.visible = true;
      camera.position.copy(this.playerPos);
      composer.renderToScreen = false;
      composer.render(0);
    } finally {
      for (const node of hidden) node.visible = false;
      camera.position.copy(position);
      composer.renderToScreen = toScreen;
      renderer.setRenderTarget(target);
    }
  }

  get cinematic() { return this.rejecting || !!this.handover || this.fakeoutTimer >= 0 || !!this.verdict.kind || this.hatch.descending; }
  get rejecting() { return this.press.active; }

  buildEnvironmentMap() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x202638);

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(9, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x8cb4cc, side: THREE.BackSide, transparent: true, opacity: 0.18 })
    );
    envScene.add(skyDome);

    const topGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe5c1, side: THREE.DoubleSide })
    );
    topGlow.position.set(0, 9.5, -4);
    topGlow.rotation.x = Math.PI / 2;
    envScene.add(topGlow);

    const blueBack = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 10),
      new THREE.MeshBasicMaterial({ color: 0x31353d, side: THREE.DoubleSide })
    );
    blueBack.position.set(0, 4.5, -12);
    envScene.add(blueBack);

    for (const side of [-1,1]) {
      for (let z=-12;z<=12;z+=6) {
        const panel=new THREE.Mesh(new THREE.PlaneGeometry(3.6,6),new THREE.MeshBasicMaterial({
          color:side<0 ? 0xffdea7 : 0x73b8ff,side:THREE.DoubleSide
        }));
        panel.material.color.multiplyScalar(side<0 ? 2.55 : 1.95);
        panel.position.set(8*side,5,z);
        panel.rotation.y=-side*Math.PI/2;
        envScene.add(panel);
      }
    }
    this.scene.environmentIntensity=.69;
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    envScene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
    pmrem.dispose();
  }

  buildRationHall() {
    const hallLen = 96;
    const hallCenterZ = 18.5; // Spans z = -29.5 (far wall) to z = +66.5 (rear entrance gate)
    const hallWid = 16.8;
    const hallH = 12.8;

    const ironMat = new THREE.MeshStandardMaterial({
      map: this.assets.textures.vaultEnamel || null,
      color: 0xafaeb2,
      roughness: 0.52,
      metalness: 0.8
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc28938,
      ...this.patina
    });

    // 1. Damp Cobblestone & Cast-Iron Floor (96m Cathedral Nave)
    if (this.assets.textures.cobbleFloor) {
      this.assets.textures.cobbleFloor.repeat.set(5, 28);
    }
    if (this.assets.textures.wallIron) {
      this.assets.textures.wallIron.repeat.set(16, 2.16);
    }

    this.ironRelief=relief(this.assets.textures.wallIron,true,this.mobile);
    this.pavingRelief=relief(this.assets.textures.cobbleFloor,false,this.mobile);
    const floorMat = new THREE.MeshStandardMaterial({
      ...this.pavingRelief,
      color: 0xb7b3ae,
      map: this.assets.textures.cobbleFloor || null,
      roughness: .94,
      metalness: .11
    });
    floorMat.userData.paving=true;
    const floor = new THREE.Mesh(hallFloor(hallWid,hallLen,hallCenterZ,hatchOpening), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, hallCenterZ);
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.retractRails=queueRails(this);
    trackedMud(this.scene);

    // Plush Gold-Trimmed VIP Clout Runner Carpet (revealed only for 10K+ X accounts!)
    this.vipCarpetGroup = new THREE.Group();
    this.vipCarpetGroup.visible = false;
    const carpetRunner = new THREE.Mesh(
      new THREE.PlaneGeometry(2.75, 72),
      new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        emissive: 0x3b0712,
        emissiveIntensity: 0.35,
        roughness: 0.85,
        metalness: 0.1
      })
    );
    carpetRunner.rotation.x = -Math.PI / 2;
    carpetRunner.position.set(0, 0.04, 20.0);
    this.vipCarpetGroup.add(carpetRunner);

    for (const gx of [-1.32, 1.32]) {
      const goldTrim = new THREE.Mesh(
        new THREE.PlaneGeometry(0.09, 72),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      );
      goldTrim.rotation.x = -Math.PI / 2;
      goldTrim.position.set(gx, 0.043, 20.0);
      this.vipCarpetGroup.add(goldTrim);
    }
    this.scene.add(this.vipCarpetGroup);

    this.animateGrates=furnaceGrates(this);

    // 2. Soot-Brick & Riveted Iron Nave Walls
    const wallMat = this.wallFinish = new THREE.MeshStandardMaterial({
      ...this.ironRelief,
      color: 0xb3a697,
      map: this.assets.textures.wallIron || null,
      roughness: 0.72,
      metalness: 0.42
    });

    const vent=fittings(this.scene,new THREE.BoxGeometry(),this.finishes.iron,false);
    const stripe=fittings(this.scene,new THREE.PlaneGeometry(1.04,.178).rotateX(.25),this.finishes.warning,false);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(hallLen, hallH), wallMat);
      wall.position.set(side * (hallWid / 2), hallH / 2, hallCenterZ);
      wall.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      wall.receiveShadow = true;
      this.scene.add(wall);

      // Longitudinal Steampunk Brass Conduits along upper walls
      for (const py of [5.6, 6.18]) {
        const pipe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.095, 0.095, hallLen - 4, 10),
          py === 5.6 ? brassMat : ironMat
        );
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(side * 7.9, py, hallCenterZ);
        this.scene.add(pipe);
      }

      // Wall-Mounted Pneumatic Appeal Incinerator Chutes ("APPEAL DROP -> FURNACE")
      for (const [cz,west,east] of [[35.5,'DUPLICATES','FEEDBACK'],[16,'LATE APPEALS','SUGGESTIONS'],[-3.5,'APPEALS','COMPLAINTS']]) {
        const chute = new THREE.Group();
        chute.position.set(side * 7.95, 1.65, cz);
        chute.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;

        const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.5, 0.65), ironMat);
        chute.add(body);

        const hopper = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 0.82), brassMat);
        hopper.position.set(0, 0.25, 0.12);
        hopper.rotation.x = 0.25;
        chute.add(hopper);
        const angle=chute.rotation.y;
        stripe(side*7.427,1.799,cz,1,1,1,0,angle);
        // Slotted furnace grille and a recessed black mail slot above the hopper.
        vent(side*7.61,2.315,cz,1.08,.17,.055,0,angle,0,0x171116);
        for(let j=-4;j<=4;j++)vent(side*7.584,1.07,cz+j*.097,.034,.325,.085,0,angle);

        const emberSlot = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 0.28),
          new THREE.MeshBasicMaterial({ color: 0xff5a1f })
        );
        emberSlot.position.set(0, -0.58, 0.34);
        chute.add(emberSlot);

        const tag = this.makeTagTexture((side < 0 ? west : east)+' → FURNACE', '#ffb965');
        const chuteSign = new THREE.Mesh(new THREE.PlaneGeometry(1.42,.33),
          new THREE.MeshBasicMaterial({map:tag,alphaTest:.5}));
        chuteSign.position.set(0, .989, .36);
        chute.add(chuteSign);

        this.scene.add(chute);
      }
    }

    vent.finish();
    stripe.finish();

    // The organ banks flank the clock, leaving an opening behind the clerk.
    // The end walls span only a sixth of the length of the nave. Keep all
    // relief layers registered without stretching the rivets into stripes.
    const endWallMat = new THREE.MeshStandardMaterial({
      color: 0xb5b0bc,roughness:.78,metalness:.38
    });
    if (this.assets.textures.wallIron) {
      endWallMat.map=this.assets.textures.wallIron.clone();
      endWallMat.normalMap=this.ironRelief.normalMap.clone();
      endWallMat.roughnessMap=endWallMat.aoMap=this.ironRelief.aoMap.clone();
      for (const map of [endWallMat.map,endWallMat.normalMap,endWallMat.aoMap]) map.repeat.set(2.8,2.4);
    }
    const farWall = new THREE.Mesh(new THREE.PlaneGeometry(hallWid, hallH + 2), endWallMat);
    farWall.position.set(0, (hallH + 2) / 2, -40);
    this.scene.add(farWall);
    buildGallery(this.scene, this.finishes.iron);

    // Heat-stained sleeves and mouths on the pipes around the clock.
    const {organ,casting,bearing,wheel:medallion}=this.castings;
    // The wheels turn in the light from the clock, so they keep a worn
    // sheen that the sleeves in the shadow of the organ do without.
    const gearMetal=casting.clone();
    gearMetal.roughness=.8;gearMetal.metalness=.86;gearMetal.envMapIntensity=1.8;
    const pipes=fittings(this.scene,new THREE.CylinderGeometry(1,1,1,16),organ,false);
    const sleeves=fittings(this.scene,new THREE.CylinderGeometry(1,1,1,16),casting,false);
    const mouths=fittings(this.scene,new THREE.BoxGeometry(),this.finishes.iron,false);
    const tints=[0xe4e1da,0xbdbbc0,0xddba9d,0xaeaeb1];
    const axleX=4.83;
    for (const side of [-1, 1]) {
      for(const y of [4.1,8.6])mouths(side*5.7,y,-28.16,3.94,.22,.47);
      mouths(side*axleX,5.7,-27.31,.46,.46,2.16);
      for (let p = 0; p < 7; p++) {
        const px = side * (4.04 + p * 0.53);
        const ph = 8.8 - Math.abs(p-3) * .86;
        const y=4.8+ph*.32,top=y+ph/2;
        pipes(px,y,-27.8,.16,ph,.16,0,p*1.76+side,0,tints[p%4]);
        sleeves(px,top-.095,-27.8,.166,.19,.166);
        sleeves(px,y-.19*ph,-27.8,.174,.16,.174);
        mouths(px,y-.19*ph+.22,-27.64,.18,.24,.025,0,0,0,0x181414);
      }
    }
    // Bring the dial forward on a deep drum so the hanging plaque clears
    // its upper rim down the aisle and it still frames the face up close.
    sleeves(0,8.82,-26.23,1.64,4.52,1.64,Math.PI/2);
    pipes.finish();sleeves.finish();mouths.finish();
    const clockMount = new THREE.Group();
    clockMount.scale.setScalar(.77);
    clockMount.position.set(0,8.82-10.1*.77,-23.95+28.05*.77);
    this.scene.add(clockMount);
    const dialBrass = this.finishes.brass.clone();
    dialBrass.color.multiplyScalar(.62);
    dialBrass.envMapIntensity *= .74;
    this.tickClock = createAppealClock(clockMount,{...this.finishes,brass:dialBrass},medallion);
    clockMount.traverse(({material}) => {
      if (material?.isMeshBasicMaterial && material.color.b > 1) material.color.multiplyScalar(.56);
    });

    // Counter-rotating clockwork frames the Overseer. Teeth and spokes are
    // instanced per wheel to keep the added draw calls independent of tooth count.
    this.wheels = [];
    const gear = cogwheel();
    const emberMap = new THREE.CanvasTexture(Object.assign(document.createElement('canvas'),{width:128,height:128}));
    const emberInk = emberMap.image.getContext('2d'), fade = emberInk.createRadialGradient(64,64,0,64,64,64);
    fade.addColorStop(0,'#ffd9a0');fade.addColorStop(.3,'#e8742a');fade.addColorStop(.62,'#5e1f0c');fade.addColorStop(1,'#000');
    emberInk.fillStyle = fade;
    emberInk.fillRect(0,0,128,128);
    emberMap.colorSpace = THREE.SRGBColorSpace;
    this.wheelGlow = new THREE.MeshBasicMaterial({map:emberMap,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,opacity:.6});
    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.set(side*axleX, 5.7, -26.2);
      wheel.add(new THREE.Mesh(gear,gearMetal));
      const bead=new THREE.Mesh(new THREE.TorusGeometry(1.67,.03,6,64),this.finishes.brass);
      bead.position.z=.105;
      wheel.add(bead);
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(.5,.11,8,32),gearMetal));
      // The furnace behind the organ shows through the spokes.
      const ember=new THREE.Mesh(new THREE.PlaneGeometry(6.6,6.6),this.wheelGlow);
      ember.position.set(side*axleX,5.7,-26.8);
      this.scene.add(ember);
      const boss=new THREE.Mesh(new THREE.CircleGeometry(.49,48),bearing);
      boss.position.z=.12;
      wheel.add(boss);
      const pins=fittings(wheel,new THREE.CylinderGeometry(1,1,1,6),this.finishes.copper,false);
      pins(0,0,.13,.145,.18,.145,Math.PI/2);
      for (let j=0; j<6; j++) {
        const angle = j*Math.PI/3;
        pins(1.82*Math.sin(angle),1.82*Math.cos(angle),.131,.094,.09,.094,Math.PI/2);
      }
      pins.finish();
      this.scene.add(wheel);
      this.wheels.push(wheel);
    }

    // Rear Heavy Iron Entrance Portcullis behind spawn
    const rearWall = new THREE.Mesh(new THREE.PlaneGeometry(hallWid, hallH), endWallMat);
    rearWall.position.set(0, hallH / 2, 66.2);
    rearWall.rotation.y = Math.PI;
    this.scene.add(rearWall);
    this.rearWall=rearWall;
    this.hatch=buildTrapdoor(this);
    this.tickExit=buildExitGate(this,MODEL_YAW.overseer);

    // Vaulted Barrel Ceiling
    const ceilMat = new THREE.MeshStandardMaterial({
      map: this.assets.textures.wallIron || null,
      color: 0x59566b,
      roughness: 0.85,
      metalness: 0.52,
      side: THREE.BackSide
    });
    const ceil = new THREE.Mesh(
      new THREE.CylinderGeometry(hallWid * 0.51, hallWid * 0.51, hallLen, 18, 1, true, 0, Math.PI),
      ceilMat
    );
    ceil.rotation.z = Math.PI / 2;
    ceil.rotation.y = Math.PI / 2;
    ceil.position.set(0, hallH - 2.2, hallCenterZ);
    this.scene.add(ceil);

    // 3. 13 Vaulted Iron Rib Arches + Hanging Gaslamps + 2 High Catwalk Bridges
    clerestory(this.scene,bays,ironMat,brassMat,this.mobile,this.brick);
    // Sooty glazing along the ridge gives the roof a source of its own.
    this.scene.add(ridgeLight(92,18,6.5,8.32,10.38,.252,this.mobile));
    addHallLights(this.scene,bays,this.makeRadialGlowTexture('#ffffff'));
    const pillars=fittings(this.scene,brickPier(.78,hallH-1.4,.88),this.brick);
    const kilns=[0xfff5e5,0xd3f8ff,0xdfd6c7,0xcedbee];
    bays.forEach((z,idx)=>{
      for (const side of [-1,1]) {
        const tint=kilns[(idx+(side>0 ? 1 : 0))%kilns.length];
        pillars(side*7.9,(hallH-1.4)/2,z,1,1,1,0,idx%2*Math.PI,0,tint);

        if (idx < 12 && idx % 2 === 0) {
          const lx = side * 7.05;
          const ly = 4.28;
          const lanternGroup = new THREE.Group();
          lanternGroup.position.set(lx, ly, z);

          const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.09, 0.09), ironMat);
          bracket.position.set(-side * 0.38, 0.48, 0);
          lanternGroup.add(bracket);

          const glbLantern = this.assets.instantiate('gaslamp_lantern', 0.96, { rotY: MODEL_YAW.lantern });
          if (glbLantern) lanternGroup.add(glbLantern);

          const flameBulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.1, 10, 10),
            new THREE.MeshBasicMaterial({ color: 0xffc44d })
          );
          lanternGroup.add(flameBulb);

          const corona = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: this.coronaTexture,
              transparent: true,
              opacity: 0.42,
              blending: THREE.AdditiveBlending,
              depthWrite: false
            })
          );
          corona.scale.set(2.35, 2.35, 1);
          lanternGroup.add(corona);

          this.scene.add(lanternGroup);
          this.gaslampFlames.push({ mesh: flameBulb, corona, phase: idx * 1.3 + side });
        }
      }

      const archTorus = new THREE.Mesh(new THREE.TorusGeometry(7.9, 0.28, 8, 28, Math.PI), ironMat);
      archTorus.position.set(0, hallH - 2.5, z);
      this.scene.add(archTorus);

      // Overhead Cast-Iron Catwalk Bridges at z = 36.5 and z = 10.5
      if (z === 36.5 || z === 10.5) {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.22, 1.55), ironMat);
        deck.position.set(0, 8.2, z);
        this.scene.add(deck);

        for (const rz of [-0.72, 0.72]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.08, 0.08), brassMat);
          rail.position.set(0, 9.1, z + rz);
          this.scene.add(rail);
        }
      }
    });

    pillars.finish();
    // 4. Hanging Cast-Iron Overhead Decree Banners along the Nave
    const banners = [
      { z: 42.5, title: 'PARISH DECREE 403', sub: 'SINGLE APPEAL REMEDIATION • ZERO EXPLANATIONS' },
      { z: 26.0, title: 'BILLING ACTIVE • ACCESS REVOKED', sub: 'PRESS [F] NEAR ANY SUPPLICANT TO INSPECT CASE' },
      { z: 7.0, title: '10K+ CLOUT: VIP CARPET', sub: 'UNDER 10K: REMAIN IN SILENT QUEUE' }
    ];
    for (const b of banners) {
      const bGroup = new THREE.Group();
      bGroup.position.set(0, 6.75, b.z);

      for (const cx of [-2.4, 2.4]) {
        const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 4.2, 6), ironMat);
        chain.position.set(cx, 2.6, 0);
        bGroup.add(chain);
      }

      const bTex = this.makeDecreeBannerTexture(b.title, b.sub);
      const bBoard = new THREE.Mesh(
        new THREE.BoxGeometry(5.8, 1.15, 0.12),
        new THREE.MeshStandardMaterial({ map: bTex, roughness: 0.75, metalness: 0.25 })
      );
      bGroup.add(bBoard);
      this.scene.add(bGroup);
    }

    // 5. Golden 3D Floor Selection Ring (highlights the nearest inspectable [F] supplicant!)
    this.orphanHighlightRing = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.96, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false
      })
    );
    this.orphanHighlightRing.rotation.x = -Math.PI / 2;
    this.orphanHighlightRing.position.y = 0.04;
    this.orphanHighlightRing.visible = false;
    this.scene.add(this.orphanHighlightRing);

    this.moveSun = lightHall(this);
    this.moveSun(this.playerPos.z);
    for (const lz of [48, 34, 20, 6, -7]) {
      const lampLight = new THREE.PointLight(0xffb35a, 3.2, 19, 1.42);
      // Repurpose the last gaslight to pick out the two guards.
      if(lz===48){
        lampLight.position.set(0,5.45,59.4);
        lampLight.color.setHex(0xffdbad);
        lampLight.intensity=46;
      }else lampLight.position.set(0, 5.5, lz);
      this.scene.add(lampLight);
      this.gaslampFlames.push({ light: lampLight, baseIntensity: lampLight.intensity, phase: lz * 0.4 });
    }
  }

  /**
   * Builds the Token Dispensary Counter, Engraved Brass Plaque, and Bespoke Bell-Jar Shrines
   * for Antigravity's three locked models: HYDROGEN, CARBON, and NEON!
   */
  buildDispensaryAndModelShrines() {
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1b1623,
      roughness: 0.46,
      metalness: 0.84
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc9903b,
      ...this.patina
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.2,
      roughness: 0.08,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    // 1. Heavy Iron & Brass Ration Counter at Z = -18.2
    this.counterGroup = new THREE.Group();
    this.counterGroup.position.set(0, 0, -18.2);

    const panel = ironMat.clone();
    panel.color.setHex(0x988570);
    if (this.assets.textures.wallIron) {
      panel.map = this.assets.textures.wallIron.clone();
      panel.map.repeat.set(6,1);
      panel.map.needsUpdate = true;
      panel.normalMap=this.ironRelief.normalMap.clone();
      panel.roughnessMap=panel.aoMap=this.ironRelief.aoMap.clone();
      for (const map of [panel.normalMap,panel.aoMap]) map.repeat.copy(panel.map.repeat);
    }
    const counterBody = new THREE.Mesh(new THREE.BoxGeometry(13.8, 1.34, 1.6), panel);
    const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(.072,1.34,.08),brassMat,15);
    const studs = new THREE.InstancedMesh(new THREE.SphereGeometry(.062,8,6),brassMat,45);
    const joint = new THREE.Matrix4();
    for (let i = 0; i < 15; i++) {
      const x = (i-7)*.97;
      ribs.setMatrixAt(i,joint.makeTranslation(x,.67,.816));
      for (let j=0; j<3; j++) studs.setMatrixAt(3*i+j,joint.makeTranslation(x,.13+.54*j,.87));
    }
    this.counterGroup.add(ribs,studs);
    counterBody.position.y = 0.67;
    counterBody.castShadow = true;
    counterBody.receiveShadow = true;
    this.counterGroup.add(counterBody);
    this.tickMeters=counterMeters(this);

    const counterTop = worktop(this.mobile);
    counterTop.position.y = 1.38;
    this.counterGroup.add(counterTop);

    // Front Brass Supplicant Tray (where the rusty 403 slab lands in Act 3!)
    const tray = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.72), this.finishes.engraved);
    tray.position.set(0, 1.43, 0.78);
    this.counterGroup.add(tray);

    for (const sx of [-6.8, 6.8]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.74, 8.4, 0.94), this.finishes.iron);
      post.position.set(sx, 4.2, 0);
      this.counterGroup.add(post);
    }

    // 2. Shimmering Translucent 403 Energy Barrier
    this.barrierUniforms = {
      uTime: { value: 0 },
      uPulse: this.pulse,
      uFocus: { value: 0 },
      uVipMode: { value: 0 }
    };
    const barrierMat = new THREE.ShaderMaterial({
      uniforms: this.barrierUniforms,
      vertexShader: BARRIER_SHADER.vertexShader,
      fragmentShader: BARRIER_SHADER.fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
    const barrierMesh = new THREE.Mesh(new THREE.PlaneGeometry(12.9, 6.1), barrierMat);
    barrierMesh.position.set(0, 4.45, 0.42);
    this.counterGroup.add(barrierMesh);

    // 3. Overhead Brass Plaque ("ANTIGRAVITY TOKEN DISPENSARY — HYDROGEN • CARBON • NEON")
    const plaqueBacking = new THREE.Mesh(new THREE.BoxGeometry(9.8, 3.05, 0.24), ironMat);
    plaqueBacking.position.set(0, 10.25, 0.35);
    this.counterGroup.add(plaqueBacking);

    const plaqueTrim = new THREE.Mesh(new THREE.BoxGeometry(10.05, 3.25, 0.16), brassMat);
    plaqueTrim.position.set(0, 10.25, 0.3);
    this.counterGroup.add(plaqueTrim);

    const plaqueTex = this.assets.textures.dispensaryPlaque || this.makeFallbackPlaqueTexture();
    const plaqueFace = new THREE.Mesh(
      new THREE.PlaneGeometry(9.55, 2.85),
      new THREE.MeshStandardMaterial({
        map: plaqueTex,
        bumpMap: plaqueTex,
        bumpScale:.042,
        roughness: 0.78,
        metalness: 0.18,
        emissive: 0x3a260e,
        emissiveIntensity: 0.28
      })
    );
    plaqueFace.position.set(0, 10.25, 0.49);
    this.counterGroup.add(plaqueFace);

    // Warm gallery illumination aimed softly across the Dispensary
    const plaqueSpot = new THREE.SpotLight(0xffd88a, 20, 26, Math.PI / 2.8, 0.65, 1.3);
    plaqueSpot.position.set(0, 10.4, -11.5);
    plaqueSpot.target.position.set(0, 5.2, -18.2);
    this.scene.add(plaqueSpot);
    this.scene.add(plaqueSpot.target);

    this.scene.add(this.counterGroup);

    // 4. Three Bespoke Elemental Containment Shrines behind the Barrier:
    //    HYDROGEN (Left, Cyan), NEON (Center Shelf, Neon Red-Gold), CARBON (Right, Violet)
    const shrineDefs = [
      {
        id: 'hydrogen',
        title: 'HYDROGEN',
        sub: 'LOCKED • FAST ATOMIC CORE',
        x: -4.45,
        y: 2.25,
        z: -19.55,
        color: 0x38bdf8,
        hex: '#38bdf8'
      },
      {
        id: 'neon',
        title: 'NEON',
        sub: 'LOCKED • FRONTIER DISCHARGE',
        x: 0.0,
        y: 2.08,
        z: -19.25,
        color: 0xff5a36,
        hex: '#fbbf24'
      },
      {
        id: 'carbon',
        title: 'CARBON',
        sub: 'LOCKED • LATTICE REASONER',
        x: 4.45,
        y: 2.25,
        z: -19.55,
        color: 0xa855f7,
        hex: '#c084fc'
      }
    ];

    this.driveLocks = buildModelLocks(this, shrineDefs);
    for (const def of shrineDefs) {
      const root = new THREE.Group();
      root.position.set(def.x, def.y, def.z);

      // Pedestal column + brass bell-jar base & cap
      const pedH = def.y - 0.65;
      // Turned column: block foot, roll and cove, a waisted shaft and a flared cap.
      const turned = [[0,0],[.7,0],[.7,.07],[.66,.09],[.69,.13],[.66,.17],[.52,.21],[.45,.27],[.42,.5],[.44,.8],
        [.5,.86],[.48,.89],[.6,.95],[.64,.97],[.64,1],[0,1]].map(([r,h]) => new THREE.Vector2(r,h*pedH));
      const ped = new THREE.Mesh(new THREE.LatheGeometry(turned, 24), this.finishes.iron);
      ped.position.y = -pedH - 0.62;
      root.add(ped);
      const finial = new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.11,0],[.1,.02],[.04,.04],[.035,.07],[.07,.1],[.075,.14],[.05,.18],[0,.2]]
        .map(([r,h]) => new THREE.Vector2(r,h)), 16), brassMat);
      finial.position.y = 1.265;
      root.add(finial);

      const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.7, 0.12, 20), brassMat);
      basePlate.position.y = -0.58;
      root.add(basePlate);

      const bellJar = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 1.24, 20, 1, true), glassMat);
      bellJar.position.y = 0.08;
      root.add(bellJar);

      const topCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.58, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        glassMat
      );
      topCap.position.y = 0.7;
      root.add(topCap);

      const finialRing = new THREE.Mesh(new THREE.TorusGeometry(0.59, 0.035, 8, 24), brassMat);
      finialRing.rotation.x = Math.PI / 2;
      finialRing.position.y = 0.7;
      root.add(finialRing);

      // Unique Elemental Core per Model!
      const coreGroup = new THREE.Group();
      coreGroup.position.y = 0.12;
      const orbiters = [];

      if (def.id === 'hydrogen') {
        // Hydrogen: Glowing cyan proton + 2 high-speed tilted Bohr orbital rings + orbiting electron
        const proton = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 18, 18),
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0ea5e9,
            emissiveIntensity: 1.8,
            roughness: 0.15
          })
        );
        coreGroup.add(proton);

        for (let i = 0; i < 2; i++) {
          const ringPivot = new THREE.Group();
          ringPivot.rotation.z = i === 0 ? 0.65 : -0.65;
          const orbitRing = new THREE.Mesh(
            new THREE.TorusGeometry(0.42, 0.016, 8, 32),
            new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
          );
          ringPivot.add(orbitRing);
          if (i === 0) {
            const electron = new THREE.Mesh(
              new THREE.SphereGeometry(0.06, 10, 10),
              new THREE.MeshBasicMaterial({ color: 0xffffff })
            );
            electron.position.set(0.42, 0, 0);
            orbitRing.add(electron);
          }
          coreGroup.add(ringPivot);
          orbiters.push({ mesh: orbitRing, speed: i === 0 ? 3.8 : -2.9, axis: 'z' });
        }
      } else if (def.id === 'neon') {
        // Neon: Triple concentric high-voltage glowing Neon discharge tubes (amber-crimson-gold)
        const innerCrystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.24, 0),
          new THREE.MeshStandardMaterial({
            color: 0xfef08a,
            emissive: 0xff5a36,
            emissiveIntensity: 2.1,
            roughness: 0.12
          })
        );
        coreGroup.add(innerCrystal);
        orbiters.push({ mesh: innerCrystal, speed: 1.6, axis: 'y' });

        const tubeColors = [0xff5a36, 0xfbbf24, 0xf97316];
        tubeColors.forEach((col, i) => {
          const tube = new THREE.Mesh(
            new THREE.TorusGeometry(0.30 + i * 0.085, 0.022, 10, 32),
            new THREE.MeshBasicMaterial({ color: col })
          );
          tube.rotation.x = i * 0.9;
          coreGroup.add(tube);
          orbiters.push({ mesh: tube, speed: (i % 2 === 0 ? 1 : -1) * (1.5 + i * 0.4), axis: i === 1 ? 'x' : 'y' });
        });
      } else {
        // Carbon: Interlocking violet-diamond tetrahedral crystal lattice + brass astrolabe
        const diamond1 = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.32, 0),
          new THREE.MeshStandardMaterial({
            color: 0xc084fc,
            emissive: 0x9333ea,
            emissiveIntensity: 1.65,
            roughness: 0.1
          })
        );
        coreGroup.add(diamond1);

        const diamondWire = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.44, 0),
          new THREE.MeshBasicMaterial({ color: 0xe9d5ff, wireframe: true, transparent: true, opacity: 0.55 })
        );
        coreGroup.add(diamondWire);
        orbiters.push({ mesh: diamond1, speed: 1.1, axis: 'y' });
        orbiters.push({ mesh: diamondWire, speed: -0.85, axis: 'x' });
      }

      root.add(coreGroup);

      const labelSprite = this.makeModelPlaqueSprite(def.title, def.sub, def.hex);
      labelSprite.position.set(0, 1.18, 0.15);
      labelSprite.scale.set(2.15, 0.58, 1);
      root.add(labelSprite);

      this.scene.add(root);
      const restored = this.makeModelPlaqueTexture(def.title, def.sub.replace('LOCKED','RESTORED'), '#63ffd2');
      this.modelShrines.push({ root, coreGroup, orbiters, baseY: 0.12, phase: def.x,
        label: labelSprite.material, locked: labelSprite.material.map, restored });
    }
  }

  /**
   * Builds the Towering Ration Overseer on an elevated Iron Pulpit so its silhouette
   * towers unobstructed above the Neon shrine, paired with a Multi-Jointed Hydraulic Crane Arm!
   */
  buildRationOverseerAndHydraulicCrane() {
    const ironMat = this.finishes.iron;
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd69a3a, ...this.patina });

    // Bubbling Token Furnace Cauldron behind the shrines (Z = -21.0, X = +2.2)
    const cauldronGroup = new THREE.Group();
    cauldronGroup.position.set(2.35, 1.35, -20.9);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 1.3, 16), ironMat);
    cauldronGroup.add(pot);
    const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.08, 8, 24), brassMat);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.y = 0.65;
    cauldronGroup.add(potRim);
    const moltenPool = new THREE.Mesh(
      new THREE.CircleGeometry(0.88, 20),
      new THREE.MeshBasicMaterial({ color: 0xff7b29 })
    );
    moltenPool.rotation.x = -Math.PI / 2;
    moltenPool.position.y = 0.62;
    cauldronGroup.add(moltenPool);
    this.scene.add(cauldronGroup);

    // Towering Overseer on Elevated Iron Pulpit (y = 2.05, z = -22.5)
    this.overseerGroup = new THREE.Group();
    this.overseerGroup.position.set(0, 2.05, -22.5);

    const pulpit = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.95, 2.05, 12), ironMat);
    pulpit.position.y = -1.025;
    this.overseerGroup.add(pulpit);

    const pulpitRing = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.09, 8, 24), brassMat);
    pulpitRing.rotation.x = Math.PI / 2;
    pulpitRing.position.y = 0.0;
    this.overseerGroup.add(pulpitRing);

    this.overseerBodyPivot = new THREE.Group();
    const glbOverseer = this.assets.instantiate('ration_overseer', 6.1, {
      alignBottom: true,
      rotY: MODEL_YAW.overseer
    });
    this.overseerRig = null;
    if (glbOverseer) {
      // Retain the dark side of the coat under the high, directional keys.
      glbOverseer.traverse(node=>{
        if (!node.isMesh) return;
        node.material=node.material.clone();
        node.material.envMapIntensity=.56;
      });
      this.overseerBodyPivot.add(glbOverseer);
      this.overseerRig = captureSkeletonRig(glbOverseer);
    }
    this.overseerGroup.add(this.overseerBodyPivot);

    // Aligned Crimson Optical Visor Slit right under top-hat brim
    this.visorMat = new THREE.MeshBasicMaterial({ color: 0xff1e2d });
    this.visorSlit = new THREE.Mesh(new THREE.BoxGeometry(.425,.056,.031), this.visorMat);
    this.visorSlit.position.set(0,5.303,.44);

    this.eyeGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.makeRadialGlowTexture('#ff2812'), blending: THREE.AdditiveBlending,
      depthWrite: false, opacity:.78
    }));
    this.eyeGlow.position.set(0,5.303,.55);
    // Track the visitor along the red slit before the heavier skull turns.
    this.scanner=new THREE.Mesh(new THREE.BoxGeometry(.057,.048,.011),
      new THREE.MeshBasicMaterial({color:0xffcaaa,toneMapped:false}));
    this.scanner.position.z=.022;
    // Recess a hot pinhole in a travelling brass lens, parented to the
    // same bone as the slit so a head turn cannot pull them apart.
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(.049,.013,6,20),
      new THREE.MeshStandardMaterial({color:0x966439,roughness:.29,metalness:.78}));
    const glass = new THREE.Mesh(new THREE.SphereGeometry(.043,16,8),
      new THREE.MeshBasicMaterial({color:0x510906}));
    glass.scale.z=.55;
    this.pupil = new THREE.Mesh(new THREE.CircleGeometry(.025,20),
      new THREE.MeshBasicMaterial({color:0xffe5a5,toneMapped:false}));
    this.pupil.position.z=.028;
    this.scanner.add(bezel,glass,this.pupil);
    this.visorSlit.add(this.scanner);
    const optics = new THREE.Group();
    this.overseerBodyPivot.add(optics);
    optics.add(this.visorSlit, this.eyeGlow);
    this.overseerRig?.bones.Head?.bone.attach(optics);

    // Keep both feet on the pulpit. Scale the fitted optics with the skeleton.
    this.overseerBodyPivot.scale.setScalar(1.16);
    this.overseerBodyPivot.position.z=.37;
    this.overseerRimLight = new THREE.PointLight(rimBlue, rimIntensity, 18, 1.59);
    this.overseerRimLight.position.set(-3.38, 6.72, 1.44);
    this.overseerGroup.add(this.overseerRimLight);

    const frontKey = new THREE.PointLight(0xffcf87, 42, 13, 1.75);
    frontKey.position.set(2.85, 7.78, 2.5);
    this.overseerGroup.add(frontKey);

    // Multi-Jointed Victorian Steampunk Hydraulic Crane & Ladle Mechanism
    this.craneTurret = new THREE.Group();
    this.craneTurret.position.set(2.35, 1.65, 1.55);

    this.shoulderCog = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.22, 16), brassMat);
    this.shoulderCog.rotation.z = Math.PI / 2;
    this.craneTurret.add(this.shoulderCog);

    // Upper Riveted Truss Arm + Brass Hydraulic Piston
    this.upperArm = new THREE.Group();
    const upperBeam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 2.35), ironMat);
    upperBeam.position.set(0, 0.45, 1.05);
    upperBeam.rotation.x = -0.35;
    this.upperArm.add(upperBeam);

    const pistonCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.85, 10), brassMat);
    pistonCyl.rotation.x = Math.PI / 2 - 0.35;
    pistonCyl.position.set(0, 0.12, 0.95);
    this.upperArm.add(pistonCyl);

    // Elbow Gear Joint + Forearm + Deep Brass Ladle Bowl
    this.elbowJoint = new THREE.Group();
    this.elbowJoint.position.set(0, 0.85, 2.05);

    const elbowGear = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.26, 14), brassMat);
    elbowGear.rotation.z = Math.PI / 2;
    this.elbowJoint.add(elbowGear);

    const foreBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 2.45), ironMat);
    foreBeam.position.set(0, -0.25, 1.18);
    foreBeam.rotation.x = 0.2;
    this.elbowJoint.add(foreBeam);

    this.ladleWrist = new THREE.Group();
    this.ladleWrist.position.set(0, -0.5, 2.38);

    if (!mountLadle(this)) {
      const fallback=new THREE.Mesh(
        new THREE.SphereGeometry(.52,18,12,0,Math.PI*2,Math.PI*.45,Math.PI*.55),
        brassMat.clone()
      );
      fallback.material.side=THREE.DoubleSide;
      this.ladleWrist.add(fallback);
    }

    this.ladleGoldGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff9429 })
    );
    this.ladleGoldGlow.position.y = -0.06;
    this.ladleWrist.add(this.ladleGoldGlow);

    this.elbowJoint.add(this.ladleWrist);
    this.upperArm.add(this.elbowJoint);
    this.craneTurret.add(this.upperArm);
    this.overseerGroup.add(this.craneTurret);

    // Rusty 403 Ticket Slab (dropped onto the front brass counter tray in Act 3!)
    this.droppedTicketGroup = new THREE.Group();
    this.droppedTicketGroup.position.set(0, 3.2, -17.42);
    this.droppedTicketGroup.visible = false;

    const glbTicket = this.assets.instantiate('rusty_403_ticket', 0.88, { rotY: MODEL_YAW.ticket });
    if (glbTicket) {
      this.droppedTicketGroup.add(glbTicket);
    } else {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.12, 0.48),
        new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.8, metalness: 0.6 })
      );
      this.droppedTicketGroup.add(slab);
    }
    const ticketLabel = this.makeTagSprite('CORRODED 403 DENIAL SLAB', '#ef4444');
    ticketLabel.position.set(0, 0.58, 0);
    ticketLabel.scale.set(2.15, 0.48, 1);
    this.droppedTicketGroup.add(ticketLabel);
    this.scene.add(this.droppedTicketGroup);

    this.scene.add(this.overseerGroup);
  }

  // Keep the token counter, gems and falling ticket in the same space as the bowl.
  buildFirstPersonBowl() {
    this.bowlRig = new THREE.Group();
    fitBowlHands(this.bowlRig);

    const bowl=this.assets.instantiate('brass_token_bowl',.428);
    if (bowl) {
      // Match the original lip height and ticket landing point in rig space.
      bowl.position.y=-.017;
      bowl.traverse(node=>{
        if (!node.isMesh) return;
        node.castShadow=node.receiveShadow=false;
        node.material.envMapIntensity=.88;
      });
      this.bowlRig.add(bowl);
      this.markDenials=serialPlate(this.bowlRig,this.assets.textures.meterwork);
    } else {
      // Keep the catch animation playable if an asset download fails.
      const profile=[[0,0],[.105,0],[.155,.072],[.214,.168],[.206,.178],
        [.19,.174],[.136,.074],[.082,.042],[0,.036]].map(([r,y])=>new THREE.Vector2(r,y));
      const fallback=new THREE.Mesh(new THREE.LatheGeometry(profile,44),
        new THREE.MeshStandardMaterial({color:0xd9a555,roughness:.49,metalness:.76}));
      fallback.position.y=-.095;
      this.bowlRig.add(fallback);
    }

    const basinTex = this.makeBasinBottomTexture('0 TOKENS', false);
    this.basinMat = new THREE.MeshStandardMaterial({
      map: basinTex,
      roughness: 0.78,
      metalness: 0.45
    });
    const basinDisc = new THREE.Mesh(new THREE.CircleGeometry(.078, 48), this.basinMat);
    basinDisc.rotation.x = -Math.PI / 2;
    basinDisc.position.y = -.048;
    this.bowlRig.add(basinDisc);

    // Subtle rim shadow / cavity fill light angled from above-left so the hollow depth pops!
    const bowlFill = new THREE.PointLight(0xffcf7d, 0.16, 1.3);
    bowlFill.position.set(-0.24, 0.28, 0.22);
    // Keep a constant light count when the teleprinter replaces the bowl.
    this.bowlFill = bowlFill;
    this.camera.add(bowlFill);

    // 3 Glowing Elemental Gems (Hydrogen, Neon, Carbon) nested INSIDE the hollow basin in 10K+ VIP mode!
    this.bowlGemsGroup = new THREE.Group();
    this.bowlGemsGroup.position.set(0, -0.015, 0);
    this.bowlGemsGroup.visible = false;

    const gemSpecs = [
      { x: -0.068, z: 0.025, col: 0x38bdf8 }, // Hydrogen
      { x: 0.0, z: -0.048, col: 0xfbbf24 },   // Neon
      { x: 0.068, z: 0.025, col: 0xc084fc }   // Carbon
    ];
    for (const gs of gemSpecs) {
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.042, 0),
        new THREE.MeshStandardMaterial({
          color: gs.col,
          emissive: gs.col,
          emissiveIntensity: 1.75,
          roughness: 0.14
        })
      );
      gem.position.set(gs.x, .039, gs.z);
      this.bowlGemsGroup.add(gem);
    }

    // Inner glow light when the 3 gems are poured into the hollow bowl!
    const gemGlow = this.gemGlow = new THREE.PointLight(0xfbbf24, 0, 0.9);
    this.camera.add(gemGlow);
    this.bowlRig.add(this.bowlGemsGroup);

    this.camera.add(this.bowlRig);
  }

  makeBasinBottomTexture(label = '0 TOKENS', isVip = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    grad.addColorStop(0, isVip ? '#163327' : '#2a1d0f');
    grad.addColorStop(0.75, isVip ? '#0d1f18' : '#1b1209');
    grad.addColorStop(1, '#0d0804');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = isVip ? 'rgba(16, 185, 129, 0.55)' : 'rgba(180, 125, 52, 0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isVip ? '#6ee7b7' : '#b47d34';
    ctx.font = 'bold 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  dressQueueActor(actor,id,name){
    const {height,bodyPivot}=actor;
    const model=this.assets.instantiate(id,height,{alignBottom:true,rotY:-Math.PI/2});
    if(!model)return false;
    const rig=bindCast(this.assets,model,name,height);
    if(!rig)return false;
    const skin=model.getObjectByProperty('isSkinnedMesh',true);
    model.position.y=actor.isVip ? .08 : 0;
    this.lightMaterials(model);
    bodyPivot.clear().add(model);
    actor.rig=rig;
    actor.skin=skin;
    actor.detail=this.assets.queueSkins.get(skin.geometry);
    actor.cast=name;
    actor.voice=rig.profile.voice;
    return true;
  }

  populateOrphanQueue(cases = []) {
    for (const o of this.orphans) {
      if (!o.isVip) this.scene.remove(o.group);
    }
    const existingVip = this.orphans.find((o) => o.isVip) || null;
    this.orphans = existingVip ? [existingVip] : [];

    const palette = [0xffd7aa, 0xaddfff, 0xffc3aa, 0xb1f1d3];
    // One shared depth per whisper pair. Stage each side independently
    // [distance from centre, inward yaw in degrees] around the stations.
    const rows = [
      [45,   [4.85, 132], [3.58,  59]],
      [39.5, [3.71,  81], [4.93, 148]],
      [33.6, [4.27, 119], [4.06,  36]],
      // This pair has pushed forward to join the crowd by the desk.
      [-2.4, [5.63,  29], [3.86,  62]],
      [25.4, [4.17,  34], [5.02,  70]],
      [17.5, [3.58,  79], [4.71, 137]],
      [12,   [4.92, 122], [3.83,  55]],
      [6.5,  [4.48,  49], [5.08, 102]],
      [-.2,  [3.76,  67], [3.58,  85]],
      [-4.65,[3.74, 117], [3.56,  38]],
      [-9.8, [4.12, 105], [3.97,  80]],
      [-14.6,[3.63,  42], [3.56, 138]]
    ];

    let idx = 0;
    for (const [z, west, east] of rows) {
      for (const side of [-1, 1]) {
        if (idx >= cases.length) return;
        const c = cases[idx];
        const {name,variant,height}=queueSlot(idx);
        const id='queue_'+name;
        const [offset, facing] = side < 0 ? west : east;
        const x = side * offset;
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        const baseYaw = -side * THREE.MathUtils.degToRad(facing);
        g.rotation.y = baseYaw;

        const glbOrphan = !this.assets.models[id] && this.assets.instantiate('orphan_developer', height, {
          alignBottom: true,
          rotY: MODEL_YAW.orphan
        });
        const bodyPivot = new THREE.Group();
        let rig = null, skin;
        if (glbOrphan) {
          glbOrphan.traverse(obj => {
            if (!obj.isMesh) return;
            if (obj.isSkinnedMesh) skin=obj;
            obj.material = obj.material.clone();
            // The cloth shader dyes the garments. Lift the scanned skin and bowl a little.
            if (obj.isSkinnedMesh) obj.material.color.multiplyScalar(1.3);
            else obj.material.color.multiply(new THREE.Color(palette[variant])).multiplyScalar(1.82);
            obj.material.userData.workwear=obj.isSkinnedMesh;
            obj.material.userData.outfit=outfits[variant];
            obj.material.roughness = 1;
            obj.material.metalness = .09;
          });
          bodyPivot.add(glbOrphan);
          rig = captureSkeletonRig(glbOrphan);
          bindDeveloper(glbOrphan,rig,height,variant);
        }
        g.add(bodyPivot);

        const placardObj = this.createOrphanPlacardMesh(c, false);
        placardObj.mat.opacity = 0;
        placardObj.mesh.position.set(0, height + .68, 0);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map:this.coronaTexture, blending:THREE.AdditiveBlending, depthWrite:false
        }));
        glow.position.copy(placardObj.mesh.position);
        glow.scale.setScalar(.78);
        g.add(glow);
        g.add(placardObj.mesh);

        this.scene.add(g);
        const shade=new THREE.Mesh(this.footprint,this.contactShade);
        shade.position.y=.013;
        g.add(shade);
        this.lightMaterials(g);
        const actor={
          row:z, lineStep:0,
          group: g, detail:this.assets.queueSkins.get(skin?.geometry),
          bodyPivot, glow, variant, height, skin, shade,
          rig,
          baseYaw,
          placard: placardObj.mesh,
          placardMat: placardObj.mat,
          caseData: c,
          pos: new THREE.Vector3(x, 1.5, z),
          phase: idx * 0.85,
          isVip: false
        };
        this.orphans.push(actor);
        if(this.assets.models[id])this.dressQueueActor(actor,id,name);
        else this.assets.castLoads.get(id)?.then(ready=>{
          if(ready && this.orphans.includes(actor))this.dressQueueActor(actor,id,name);
        });
        idx++;
      }
    }
  }

  /**
   * Spawns the player's own submitted lockout case at the VIP front spotlight of the Ration Hall!
   */
  spawnPlayerSupplicant(caseItem) {
    if (!caseItem) return;
    if (this.playerSupplicant) {
      this.scene.remove(this.playerSupplicant.group);
      this.orphans = this.orphans.filter((o) => !o.isVip);
    }

    // Leave room between the -4.5 and -9.8 queue slots for both reaching arms.
    const x = -3.52;
    const z = -7.15;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = Math.PI * 0.25;

    // Brass spotlight ring on floor
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.95, 0.08, 20),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.85 })
    );
    ped.position.y = 0.04;
    g.add(ped);

    const bodyPivot = new THREE.Group();
    g.add(bodyPivot);
    const glbOrphan = this.assets.instantiate('orphan_developer', 1.98, {
      alignBottom: true,
      rotY: MODEL_YAW.orphan
    });
    let rig = null;
    if (glbOrphan) {
      glbOrphan.position.y = 0.08;
      bodyPivot.add(glbOrphan);
      rig = captureSkeletonRig(glbOrphan);
      bindDeveloper(glbOrphan,rig,1.98,0);
    }

    const vipSpotlight = new THREE.PointLight(0xfbbf24, 14, 7, 1.5);
    vipSpotlight.position.set(0, 3.4, 0.5);
    g.add(vipSpotlight);

    const placardObj = this.createOrphanPlacardMesh(caseItem, true);
    placardObj.mesh.position.set(0, 2.68, 0);
    g.add(placardObj.mesh);

    this.scene.add(g);
    const entry = {
      group: g,
      rig, bodyPivot, height: 1.98, variant: 0, baseYaw: g.rotation.y,
      placard: placardObj.mesh,
      placardMat: placardObj.mat,
      caseData: caseItem,
      pos: new THREE.Vector3(x, 1.5, z),
      phase: 0,
      isVip: true
    };
    this.playerSupplicant = entry;
    this.lightMaterials(entry.group);
    this.orphans.unshift(entry);
    this.dressQueueActor(entry,'revoked','revoked');
  }

  createOrphanPlacardMesh(c, isVip = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 220;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const drawCard = (avatarImg = null) => {
      ctx.fillStyle = isVip ? '#1a1208' : '#100c15';
      ctx.fillRect(0, 0, 512, 220);

      ctx.strokeStyle = isVip ? '#fbbf24' : '#b47d34';
      ctx.lineWidth = isVip ? 7 : 5;
      ctx.strokeRect(6, 6, 500, 208);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(14, 14, 484, 192);

      // Circular avatar frame
      ctx.save();
      ctx.beginPath();
      ctx.arc(54, 58, 28, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      if (avatarImg) {
        ctx.drawImage(avatarImg, 26, 30, 56, 56);
      } else {
        ctx.fillStyle = '#2a1f36';
        ctx.fillRect(26, 30, 56, 56);
        ctx.fillStyle = '#fde68a';
        ctx.font = 'bold 22px monospace';
        ctx.textAlign = 'center';
        ctx.fillText((c.alias || '@D').replace(/^@/, '').slice(0, 2).toUpperCase(), 54, 65);
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(54, 58, 28, 0, Math.PI * 2);
      ctx.strokeStyle = isVip ? '#fde047' : '#f59e0b';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = isVip ? '#fef08a' : '#fde68a';
      ctx.font = 'bold 21px "JetBrains Mono", monospace';
      const titlePrefix = isVip ? '★ YOUR PLEA: ' : '';
      ctx.fillText(`${titlePrefix}${c.alias || '@anon_dev'}`.slice(0, 24), 96, 48);

      const badgeText = reportByline(c).toUpperCase();
      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 14px "JetBrains Mono", monospace';
      ctx.fillText(badgeText.slice(0, 39), 96, 74);

      ctx.strokeStyle = 'rgba(180, 125, 52, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(24, 100);
      ctx.lineTo(488, 100);
      ctx.stroke();

      const snippet = `“${(c.quote || 'Please, Sir, can I have my access back?').replace(/\s+/g, ' ').trim()}”`;
      ctx.fillStyle = '#f3ead8';
      ctx.font = 'italic 18px Georgia, serif';
      const words = snippet.split(' ');
      let line = '';
      let y = 129;
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > 455) {
          ctx.fillText(line, 26, y);
          line = w;
          y += 24;
          if (y > 184) {
            line += '...”';
            break;
          }
        } else {
          line = test;
        }
      }
      if (line && y <= 192) ctx.fillText(line, 26, y);

      tex.needsUpdate = true;
    };

    drawCard(null);

    if (isVip && c.avatarUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => drawCard(img);
      img.src = c.avatarUrl;
    }

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: isVip ? 1.0 : 0.85,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(isVip ? 3.1 : 2.75, isVip ? 1.34 : 1.18, 1);
    return { mesh: sprite, mat, tex };
  }

  // Missing the catch leaves the Act III pickup intact.
  updateReceipt(dt, callbacks) {
    const outcome=this.receipt.fly(dt,this);
    if(!outcome)return;
    this.receipt.visible=false;
    this.chaseReceipt=false;
    if(outcome==='lost')callbacks?.onReceiptLost?.();
    else this.collectShard(this.shards.find(s=>s.id==='receipt'),callbacks,outcome);
  }

  collectShard(shard, callbacks, outcome) {
    if (shard.collected) return;
    if(outcome)this.thirdPerson.catchAge=0;
    else this.thirdPerson.interact(shard.pos);
    shard.collected = true;
    shard.group.visible = false;
    this.audio.playShardChime(shard.index);
    callbacks?.onShardCollected?.(shard,outcome);
  }

  buildEvidenceShards() {
    const specs = [
      {
        id: 'receipt',
        label: 'EVIDENCE I: PAID AI ULTRA RECEIPT',
        color: 0xfbbf24,
        hex: '#fbbf24',
        pos: new THREE.Vector3(3.6, 1.35, 6.5)
      },
      {
        id: 'logs',
        label: 'EVIDENCE II: CLEAN HYDROGEN/NEON LOGS',
        color: 0x38bdf8,
        hex: '#38bdf8',
        pos: new THREE.Vector3(-3.6, 1.35, 14.2)
      },
      {
        id: 'forum',
        label: 'EVIDENCE III: FORUM THREAD #198824',
        color: 0x10b981,
        hex: '#10b981',
        pos: new THREE.Vector3(3.4, 1.35, -7.2)
      }
    ];

    specs.forEach((s, idx) => {
      const g = new THREE.Group();
      g.position.copy(s.pos);
      g.visible = false;

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({
          color: s.color,
          emissive: s.color,
          emissiveIntensity: 1.85,
          roughness: 0.15,
          metalness: 0.3
        })
      );
      g.add(crystal);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.03, 8, 28),
        new THREE.MeshBasicMaterial({ color: s.color })
      );
      g.add(ring);

      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.28, 3.8, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: s.color,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      beacon.position.y = 1.4;
      g.add(beacon);

      const tag = this.makeTagSprite(s.label, s.hex);
      tag.position.set(0, 1.05, 0);
      tag.scale.set(2.8, 0.56, 1);
      g.add(tag);

      this.scene.add(g);
      this.shards.push({
        id: s.id,
        label: s.label,
        index: idx,
        group: g,
        crystal,
        ring,
        pos: s.pos,
        collected: false
      });
    });
  }

  /**
   * Builds 3 Tracked ToS Sweeper Gates with physical cast-iron emitter pylons & floor warning strips!
   * Middle gate is a HIGH beam (`isHigh: true`) that players can crouch-duck (`[C]`) right underneath!
   */
  buildToSSweeperGates() {
    const highWarning = this.mobile ? 'HIGH 403 LASER // DUCK UNDER' : 'HIGH 403 LASER // DUCK UNDER [C]';
    const specs = [
      { z: 30.0, isHigh: false, label: '403 ToS SWEEPER // WEAVE AROUND' },
      { z: 16.5, isHigh: true, label: highWarning },
      { z: 2.5, isHigh: false, label: '403 ToS SWEEPER // WEAVE AROUND' },
      { z: -8.6, isHigh: true, label: highWarning }
    ];

    specs.forEach((sp, idx) => {
      const beamY = sp.isHigh ? 1.52 : 0.98;
      const beamWidth = sp.isHigh ? 9.8 : 6.8;

      const g = new THREE.Group();
      g.position.set(0, 0, sp.z);
      g.visible = false;

      // Left & Right physical emitter pylons on floor
      const half = beamWidth / 2;
      buildEmitters(g,this.finishes,half,beamY);

      // Crimson Laser Core + Halo
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, beamWidth, 12),
        new THREE.MeshBasicMaterial({ color: 0xff2438 })
      );
      beam.rotation.z = Math.PI / 2;
      beam.position.y = beamY;
      g.add(beam);

      const halo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.19, beamWidth, 12),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      halo.rotation.z = Math.PI / 2;
      halo.position.y = beamY;
      g.add(halo);

      // Floor danger projection strip so depth is crystal-clear in first-person
      const floorLine = new THREE.Mesh(
        new THREE.PlaneGeometry(beamWidth, 0.18),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.42,
          depthWrite: false
        })
      );
      floorLine.rotation.x = -Math.PI / 2;
      floorLine.position.y = 0.025;
      g.add(floorLine);

      const tag = this.makeTagSprite(sp.label, '#ef4444');
      tag.position.set(0, beamY + 0.56, 0);
      tag.scale.set(2.55, 0.46, 1);
      g.add(tag);

      this.scene.add(g);
      this.sweepers.push({
        group: g,
        beam, halo, tag,
        baseZ: sp.z,
        isHigh: sp.isHigh,
        halfWidth: half,
        speed: sp.isHigh ? 0.95 : 1.45 + idx * 0.22,
        phase: idx * 2.1
      });
    });
  }

  buildAtmosphereParticles() {
    this.dust = sunlitDust(this.mobile, this.pulse);
    this.scene.add(this.dust);

    // Rising Steam Wisps from Floor Furnace Grates
    const steamTex = this.makeRadialGlowTexture('#cbd5e1');
    for (const gz of gratePositions) {
      for (let k = 0; k < 2; k++) {
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: steamTex,
            transparent: true,
            opacity: 0.075,
            depthWrite: false
          })
        );
        sp.position.set((k === 0 ? -0.45 : 0.45), 0.5 + k * 0.8, gz);
        sp.scale.set(1.8, 1.8, 1);
        this.scene.add(sp);
        this.steamPuffs.push({ sprite: sp, baseZ: gz, offset: k * 1.4 });
      }
    }
  }

  activateAct2HazardsAndShards() {
    this.sweepersActive = true;
    this.shardsActive = true;
    for (const sw of this.sweepers) sw.group.visible = true;
    for (const sh of this.shards) {
      if (!sh.collected) sh.group.visible = true;
    }
  }

  spawnRejectionShockwave(knockbackStrength = 21) {
    this.pleaAnim = 1.0;
    this.pulse.value = this.reducedMotion ? 1 : 0;
    this.visorFlash = 1.0;
    this.overseerRecoil = 1.0;
    this.queueReaction=0;
    for(const actor of this.orphans){
      if(actor.row!=null)actor.lineStep=Math.min(2,actor.lineStep+1);
    }
    this.shakeAmount = 0.42;
    this.velZ = knockbackStrength;
  }

  submitEvidence(duration, onVerify) {
    if (this.press.ticket) this.press.ticket.visible = false;
    this.handover = { remaining: duration, onVerify };
    this.thirdPerson.deliver();
  }

  triggerAct3LadleFakeout(onComplete) {
    this.pleaAnim = 1.8;
    this.fakeoutTimer = 0;
    this.fakeoutCallback = onComplete;
  }

  /**
   * Activates or deactivates the 10K+ X Follower VIP Clout Pass mode in the 3D Ration Hall!
   */
  setCloutPassMode(enabled, followersCount = 0) {
    this.cloutPassMode = Boolean(enabled);
    if (enabled) this.receipt.visible = false;
    if (enabled && this.press.ticket) this.press.ticket.visible = false;
    if (this.vipCarpetGroup) this.vipCarpetGroup.visible = this.cloutPassMode;
    if (this.barrierUniforms) {
      this.barrierUniforms.uVipMode.value = this.cloutPassMode ? 1.0 : 0.0;
    }

    if (this.cloutPassMode) {
      this.visorMat.color.setHex(0x10b981);
      this.overseerRimLight.color.setHex(0xfbbf24);
      const shortK = followersCount >= 1000 ? `${(followersCount / 1000).toFixed(1)}K` : '10K+';
      this.updateBowlHoloLabel(`★ ${shortK} CLOUT PASS ★`, '#10b981');
    } else {
      this.visorMat.color.setHex(0xff1e2d);
      this.overseerRimLight.color.setHex(rimBlue);
      if (this.bowlGemsGroup) this.bowlGemsGroup.visible = false;
      this.updateBowlHoloLabel('ACCESS: REVOKED • 0 TOKENS', '#f59e0b');
    }
  }

  updateBowlHoloLabel(text, strokeHex = '#f59e0b') {
    if (!this.basinMat) return;
    const isVip = strokeHex === '#10b981';
    const shortLabel = isVip ? 'VIP 3/3' : '0 TOKENS';
    if (this.basinMat.map) this.basinMat.map.dispose();
    this.basinMat.map = this.makeBasinBottomTexture(shortLabel, isVip);
    this.basinMat.needsUpdate = true;
  }

  /**
   * 10K+ X Clout Pass Special Dispense Ceremony:
   * The Overseer bows deferentially and ladles Hydrogen, Carbon & Neon directly into your bowl!
   */
  triggerCloutPassDispense(onComplete) {
    this.pleaAnim = 2.0;
    this.cloutDispenseTimer = 0;
    this.cloutDispenseCallback = onComplete;
  }

  distanceToCounter() {
    return Math.max(0, this.playerPos.z - -10.8);
  }

  isAtCounter() {
    return this.playerPos.z <= -10.8;
  }

  update(dt, timeSec, inputState, callbacks) {
    this.bowlRig.visible=true;
    this.bowlFill.intensity=.16;
    this.verdict.advance(dt);
    this.press.advance(dt);
    // Keep the handoff, the ladle and the camera on the same simulation clock.
    if (this.handover) {
      const handover = this.handover;
      const target = Math.atan2(this.playerPos.x, this.playerPos.z + 17.4);
      const delta = target - this.yaw;
      const blend = this.reducedMotion ? 1 : 1 - Math.exp(-9 * dt);
      this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * blend;
      this.pitch += (.16 - this.pitch) * blend;
      handover.remaining -= dt;
      if (handover.remaining <= 0) {
        this.handover = null;
        handover.onVerify();
      }
    }
    const shot = this.rejecting;
    const beat = this.press.time ?? 0;
    const focus = shot ? THREE.MathUtils.smoothstep(beat,-2.66,-1.62) * (1-THREE.MathUtils.smoothstep(beat,.92,1.64)) : 0;
    this.barrierUniforms.uFocus.value = focus;
    this.barrierUniforms.uTime.value = this.reducedMotion ? 0 : timeSec;
    this.pulse.value = Math.min(1, this.pulse.value + dt);

    // 1. Player First-Person Movement, Sprint-Shuffle (`[Shift]`), & Crouch-Duck (`[C]`)
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();

    if (inputState.forward) wish.add(forward);
    if (inputState.backward) wish.sub(forward);
    if (inputState.right) wish.add(right);
    if (inputState.left) wish.sub(right);

    const isCrouching = Boolean(inputState.crouch);
    const targetEye = isCrouching ? 1.05 : 1.7;
    this.currentEyeHeight = THREE.MathUtils.lerp(this.currentEyeHeight, targetEye, Math.min(1, dt * 12));

    const startX=this.playerPos.x, startZ=this.playerPos.z;
    let travel=0;
    if (this.chaseReceipt) {
      if (!this.receipt.visible || wish.lengthSq()) this.chaseReceipt = false;
      else wish.subVectors(this.receipt.position,this.playerPos).setY(0);
    }
    if (this.approachCounter) {
      if (wish.lengthSq() || this.isAtCounter()) this.approachCounter = false;
      else wish.set(-this.playerPos.x,0,-11.25-this.playerPos.z);
    }
    if (this.dmPressure != null && !this.reducedMotion) {
      const target = Math.atan2(this.playerPos.x-this.dmTube.pos.x,this.playerPos.z-this.dmTube.pos.z);
      const delta = target-this.yaw;
      this.yaw += Math.atan2(Math.sin(delta),Math.cos(delta)) * (1-Math.exp(-6*dt));
      this.pitch = THREE.MathUtils.damp(this.pitch,0,6,dt);
    }
    // Give the reveal a short look-down, leaving movement and reduced motion alone.
    if (this.thirdPartyCooldown > CRATE_COOLDOWN-.6 && !this.reducedMotion && !wish.lengthSq() && !shot) {
      const dx=this.playerPos.x-this.thirdPartyCrate.pos.x;
      const dz=this.playerPos.z-this.thirdPartyCrate.pos.z;
      const delta=Math.atan2(dx,dz)-this.yaw;
      this.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-9*dt));
      this.pitch=THREE.MathUtils.damp(this.pitch,Math.atan2(1.27-this.currentEyeHeight,Math.hypot(dx,dz)),9,dt);
    }
    if (this.approachCounter || this.chaseReceipt) {
      const target = Math.atan2(-wish.x, -wish.z);
      const offset = target - this.yaw;
      this.yaw += Math.atan2(Math.sin(offset),Math.cos(offset)) * (1-Math.exp(-8*dt));
      this.pitch = THREE.MathUtils.damp(this.pitch, .12, 8, dt);
    }
    if (!this.cinematic && wish.lengthSq() > 0.001 && this.fakeoutTimer < 0) {
      wish.normalize();
      travel=this.stride.drive(wish,dt,inputState.sprint,isCrouching,this.chaseReceipt);
      this.playerPos.x += wish.x*travel;
      this.playerPos.z += wish.z*travel;
    }

    const sliding=Math.abs(this.velZ)>.05 || Math.abs(this.velX)>.05;
    let pushX=0, pushZ=0;
    if(sliding){
      const decay=Math.exp(-4.2*dt);
      const impulse=(1-decay)/4.2;
      pushZ=this.velZ*impulse;
      pushX=this.velX*impulse;
      this.playerPos.z += pushZ;
      this.playerPos.x += pushX;
      this.velZ*=decay;
      this.velX*=decay;
    }else{
      this.velZ=this.velX=0;
    }

    this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -5.85, 5.85);
    this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, -12.6, 60.5);
    if (this.stationsOpen) {
      // Keep the eye outside the station models, with room to look down at the dial.
      for (const station of [this.dmTube, this.jukeboxStation, this.thirdPartyCrate]) {
        const dx = this.playerPos.x-station.pos.x, dz = this.playerPos.z-station.pos.z;
        const distance = Math.hypot(dx,dz);
        const radius = station === this.dmTube ? 1.6 : 1.22;
        if (distance < radius && distance > 0) {
          this.playerPos.x = station.pos.x + dx*radius/distance;
          this.playerPos.z = station.pos.z + dz*radius/distance;
        }
      }
    }
    // Allow room to carry the appeal box past swinging arms. Keep this
    // smaller than the pickup radius so no piece of evidence is blocked.
    for (const actor of this.orphans) {
      const dx=this.playerPos.x-actor.pos.x, dz=this.playerPos.z-actor.pos.z;
      const d2=dx*dx+dz*dz;
      if (d2 > 0 && d2 < 1.1*1.1) {
        const factor=1.1/Math.sqrt(d2);
        this.playerPos.x=actor.pos.x+dx*factor;
        this.playerPos.z=actor.pos.z+dz*factor;
      }
    }
    this.playerPos.x=THREE.MathUtils.clamp(this.playerPos.x,-5.85,5.85);
    this.playerPos.z=THREE.MathUtils.clamp(this.playerPos.z,-12.6,60.5);
    skirtPost(this.playerPos,wish,travel);
    this.retractRails(this.playerPos,dt);
    this.playerPos.y = this.currentEyeHeight;

    // Resolve walking against the actual displacement, excluding the
    // uncommanded part of a knockback. Bracing ends before the tail
    // of the impulse so input can resume while it decays.
    const bracing=sliding && Math.hypot(this.velX,this.velZ)>3;
    this.stride.resolve(this,dt,startX+pushX,startZ+pushZ,wish,travel,bracing,isCrouching);
    const {moving,phase,gait}=this.stride;
    this.walkBobPhase=phase*Math.PI*2;

    this.audio.updateSpatialAmbience(this.distanceToCounter(), this.sweepersActive);

    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.5);
    if (this.reducedMotion) this.shakeAmount = 0;
    // A short vertical kick, then a smaller return stroke. Sample the
    // press clock so frame drops do not change the direction of impact.
    const sx = shot ? .032*Math.sin(beat*35)*this.shakeAmount : (Math.random()-.5)*this.shakeAmount*.25;
    const sy = shot ? -.17*Math.sin(beat*29)*this.shakeAmount : (Math.random()-.5)*this.shakeAmount*.25;

    this.camera.position.set(
      this.playerPos.x + sx,
      this.playerPos.y + (this.reducedMotion ? 0 : Math.sin(this.walkBobPhase*2)*.022*gait) + sy,
      this.playerPos.z
    );
    this.camera.rotation.order = 'YXZ';
    // Follow the working hand on its way up. Settle square to the tray
    // for the drop, then recoil once, in time with the press spring.
    if (focus && !this.reducedMotion) {
      const lift=THREE.MathUtils.smoothstep(beat,-1.58,-.58);
      const settle=THREE.MathUtils.smoothstep(beat,-.51,.035);
      const travel=THREE.MathUtils.smoothstep(beat,-1.45,-.025);
      const recoil=beat<0 ? 0 : .24*(1-Math.exp(-beat*44))*Math.exp(-beat*5);
      const dolly=focus*(.51*travel-recoil)*(this.camera.aspect<.85 ? .37 : 1);
      const yaw=Math.atan2(this.playerPos.x,this.playerPos.z+17.4);
      const slide=-.32*lift*(1-settle);
      this.camera.position.x+=slide*Math.cos(yaw)-dolly*Math.sin(yaw);
      this.camera.position.z-=slide*Math.sin(yaw)+dolly*Math.cos(yaw);
      this.camera.position.y+=.087*lift*(1-settle)-.24*recoil;
    }
    const aim = Math.atan2(this.camera.position.x, this.camera.position.z + 17.4);
    const turn = aim - this.yaw;
    this.camera.rotation.y = this.yaw + focus*Math.atan2(Math.sin(turn),Math.cos(turn));
    const lookDown = THREE.MathUtils.smoothstep(beat,-.65,.22);
    this.camera.rotation.x = THREE.MathUtils.lerp(this.pitch, .29 - lookDown*.235, focus);
    if (!this.reducedMotion && (shot || this.camera.fov !== 68)) {
      // Open the frame a little before contact so both the hat and die
      // fit while the player is still right against the counter.
      const clearance=THREE.MathUtils.smoothstep(beat,-.35,0)*(1-THREE.MathUtils.smoothstep(beat,.08,.48));
      this.camera.fov = 68 - focus * (this.camera.aspect < .8 ? 4 : 12-3.6*clearance);
      this.camera.updateProjectionMatrix();
    }

    // 2. First-Person Hollow Brass Bowl Bob & "Please, Sir, My Access Back" Uptilt
    this.pleaAnim = Math.max(0, this.pleaAnim - dt * 1.3);
    const reveal = this.verdict.frame();
    const pleaEase = shot
      ? THREE.MathUtils.smoothstep(beat,-3.36,-2.55) * (1-THREE.MathUtils.smoothstep(beat,1.23,1.64))
      : Math.max(reveal, Math.sin(Math.min(1, this.pleaAnim) * Math.PI * 0.5));
    // Project the resting foot just above the controls. During the stamp
    // the HUD clears, so the usual lift and ticket trajectory take over.
    const portrait=this.camera.aspect<.85;
    const restScale=portrait ? .43 : innerHeight<540 ? .44 : .50;
    const depth=portrait ? .865 : .78;
    const bottom=Math.min(.34,((this.controlsInset || 100)+12)/innerHeight);
    // At the resting tilt of .29 radians the lowest visible edge of the
    // foot is .163 below the pivot and .124 closer to the camera.
    const footDepth=depth-.124*restScale;
    const restY=(2*bottom-1)*footDepth*Math.tan(THREE.MathUtils.degToRad(34))+.163*restScale;
    const bob=this.reducedMotion ? 0 : Math.abs(Math.sin(this.walkBobPhase))*(moving ? .012 : .003);
    this.bowlRig.scale.setScalar(THREE.MathUtils.lerp(restScale,.66,pleaEase));
    this.bowlRig.position.set(0,THREE.MathUtils.lerp(restY,-.211,pleaEase)+bob,
      THREE.MathUtils.lerp(-depth,-.8,pleaEase));
    // The wrists counter-rotate on each step and steady as the bowl lifts.
    const wrist = moving ? .034*Math.sin(this.walkBobPhase) : .013*Math.sin(timeSec*1.78);
    this.bowlRig.rotation.z = this.reducedMotion ? 0 : (1-pleaEase)*wrist;
    this.bowlRig.rotation.x = 0.29 - pleaEase * 0.08;
    this.bowlFill.position.set(-.24, .28, .22).multiplyScalar(this.bowlRig.scale.x)
      .applyQuaternion(this.bowlRig.quaternion).add(this.bowlRig.position);

    // 3. Flickering Gaslamps, Embers & Steam Plumes
    for (const f of this.gaslampFlames) {
      const flick = 0.9 + Math.sin(timeSec * 7.2 + f.phase) * 0.07 + Math.sin(timeSec * 18.0 + f.phase) * 0.03;
      if (f.light) f.light.intensity = f.baseIntensity * flick;
      if (f.mesh) f.mesh.scale.setScalar(flick);
      if (f.corona) f.corona.material.opacity = 0.18 * flick;
    }

    const dust = this.dust.material.uniforms;
    const drift = this.reducedMotion ? 0 : timeSec;
    dust.time.value = drift;
    dust.height.value = this.canvas.height;

    this.animateGrates(drift);
    this.leaks(drift);
    for (const sp of this.steamPuffs) {
      sp.sprite.visible=!this.vipCarpetGroup.visible;
      const cycle = ((drift * 0.42 + sp.offset) % 2.4) / 2.4;
      sp.sprite.position.y = 0.25 + cycle * 2.6;
      sp.sprite.material.opacity = Math.sin(cycle * Math.PI) * 0.085;
      const sc = 1.4 + cycle * 1.3;
      sp.sprite.scale.set(sc, sc, 1);
    }

    // 4. Hydrogen, Carbon & Neon Shrine Elemental Animations
    // A VIP pass is only a promise until the ladle actually delivers the gems.
    const restored = this.bowlGemsGroup.visible;
    this.driveLocks(dt, restored);
    this.tickMeters?.(focus,this.pulse.value,restored,this.reducedMotion);
    for (const sh of this.modelShrines) {
      sh.label.opacity=THREE.MathUtils.damp(sh.label.opacity,shot?0:1,12,dt);
      sh.label.map = restored ? sh.restored : sh.locked;
      sh.coreGroup.position.y = sh.baseY + Math.sin(timeSec * 2.1 + sh.phase) * 0.055;
      for (const orb of sh.orbiters) {
        orb.mesh.rotation[orb.axis] += dt * orb.speed;
      }
    }

    // 5. Overseer Tracking, Recoil & Multi-Jointed Hydraulic Crane Choreography
    if (this.visorFlash > 0) {
      this.visorFlash = Math.max(0, this.visorFlash - dt * 2.4);
      this.visorMat.color.setHex(this.cloutPassMode ? 0x10b981 : 0xff1e2d).lerp(visorWhite, this.visorFlash);
      this.overseerRimLight.intensity = THREE.MathUtils.lerp(rimIntensity,96,this.visorFlash);
      if (!this.cloutPassMode && !this.humanOverride) {
        this.overseerRimLight.color.setHex(rimBlue).lerp(impactRed,this.visorFlash);
      }
    }

    this.gemGlow.position.set(0,.12,0).applyQuaternion(this.bowlRig.quaternion).add(this.bowlRig.position);
    this.gemGlow.intensity=this.bowlGemsGroup.visible && this.bowlRig.visible ? .012+reveal*.006 : 0;
    if (this.bowlGemsGroup && this.bowlGemsGroup.visible) {
      this.bowlGemsGroup.rotation.y += dt * 1.8;
    }

    this.overseerRecoil = Math.max(0, this.overseerRecoil - dt * 2.2);
    this.tickClock(dt,focus,this.visorFlash);
    this.tickExit(dt,timeSec);
    this.shoulderCog.rotation.x += dt * 0.8;
    this.wheelGlow.opacity = Math.min(1, .55 + focus*.25 + this.visorFlash*.5);
    for (const wheel of this.wheels) {
      wheel.rotation.z += Math.sign(wheel.position.x)*dt*(.17 + focus*.61 + this.visorFlash*2.1);
    }

    if (this.fakeoutTimer >= 0) {
      this.fakeoutTimer += dt;
      const t = this.fakeoutTimer;
      if (t < 0.95) {
        // Swing hydraulic crane from cauldron out toward center ration tray!
        const p = t / 0.95;
        const ease = p * p * (3 - 2 * p);
        this.craneTurret.rotation.y = THREE.MathUtils.lerp(0.18, -0.46, ease);
        this.upperArm.rotation.x = THREE.MathUtils.lerp(-0.12, 0.22, ease);
        this.elbowJoint.rotation.x = THREE.MathUtils.lerp(0.1, -0.18, ease);
        this.ladleWrist.rotation.z = 0;
        this.ladleGoldGlow.visible = true;
      } else if (t < 1.65) {
        // Cruelly invert the brass ladle & clang down the corroded 403 slab!
        const p = (t - 0.95) / 0.7;
        this.ladleWrist.rotation.z = THREE.MathUtils.lerp(0, Math.PI, Math.min(1, p * 1.7));
        this.ladleGoldGlow.visible = false;
        if (!this.ticketDropped) {
          this.ticketDropped = true;
          this.droppedTicketGroup.visible = true;
          this.droppedTicketGroup.position.set(0, 3.1, -17.42);
        }
        this.droppedTicketGroup.position.y = THREE.MathUtils.lerp(3.1, 1.54, Math.min(1, p * 1.45));
        this.droppedTicketGroup.rotation.y = p * 0.35;
      } else {
        this.fakeoutTimer = -1;
        this.spawnRejectionShockwave(14);
        if (this.fakeoutCallback) {
          const cb = this.fakeoutCallback;
          this.fakeoutCallback = null;
          cb();
        }
      }
    } else if (this.cloutDispenseTimer >= 0) {
      this.cloutDispenseTimer += dt;
      const t = this.cloutDispenseTimer;
      if (t < 0.9) {
        const p = t / 0.9;
        const ease = p * p * (3 - 2 * p);
        this.craneTurret.rotation.y = THREE.MathUtils.lerp(0.18, -0.48, ease);
        this.upperArm.rotation.x = THREE.MathUtils.lerp(-0.1, 0.28, ease);
        this.elbowJoint.rotation.x = THREE.MathUtils.lerp(0.1, -0.22, ease);
        this.ladleGoldGlow.visible = true;
      } else if (t < 1.65) {
        const p = (t - 0.9) / 0.75;
        // Gently tilt ladle forward to pour Hydrogen, Carbon & Neon into the player's bowl!
        this.ladleWrist.rotation.x = Math.sin(p * Math.PI) * 0.85;
        if (p > 0.35 && this.bowlGemsGroup && !this.bowlGemsGroup.visible) {
          this.bowlGemsGroup.visible = true;
          this.updateBowlHoloLabel('★ FULL ACCESS: 3/3 RESTORED ★', '#10b981');
        }
      } else {
        this.cloutDispenseTimer = -1;
        this.ladleWrist.rotation.x = 0;
        if (this.cloutDispenseCallback) {
          const cb = this.cloutDispenseCallback;
          this.cloutDispenseCallback = null;
          cb();
        }
      }
    } else {
      // Idle stirring over the molten token cauldron
      this.craneTurret.rotation.y = THREE.MathUtils.lerp(
        this.craneTurret.rotation.y,
        0.12 + Math.sin(timeSec * 0.85) * 0.16,
        Math.min(1, dt * 3)
      );
      this.upperArm.rotation.x = -0.1 + Math.cos(timeSec * 1.2) * 0.06;
      this.elbowJoint.rotation.x = 0.08 + Math.sin(timeSec * 1.2) * 0.05;
      this.ladleWrist.rotation.z *= 0.9;
    }

    // 6. The bonus receipt is only catchable once control returns.
    if (this.receipt.visible && !shot) this.updateReceipt(dt, callbacks);

    // 7. Evidence Shard Pickup
    if (this.shardsActive && !shot) {
      for (const sh of this.shards) {
        if (sh.collected) continue;
        sh.crystal.rotation.y += dt * 1.9;
        sh.ring.rotation.x = Math.sin(timeSec * 2.1 + sh.index) * 0.6;
        sh.ring.rotation.y += dt * 1.3;
        sh.group.position.y = 1.35 + Math.sin(timeSec * 2.6 + sh.index) * 0.14;

        const dx = this.playerPos.x - sh.pos.x;
        const dz = this.playerPos.z - sh.pos.z;
        if (dx * dx + dz * dz < 2.25 * 2.25) {
          this.collectShard(sh, callbacks);
        }
      }
    }

    // 8. Patrolling ToS Sweeper Gates (with Crouch-Duck clearance under High Gate!)
    this.sweeperCooldown = Math.max(0, this.sweeperCooldown - dt);
    if (this.sweepersActive) {
      for (const sw of this.sweepers) {
        // Knockback crosses the nearest gate while the ticket is still in
        // flight. Reveal its beam and warning only when control returns.
        sw.group.visible = !this.cinematic;
        if (this.cinematic) continue;
        const curX = sw.isHigh ? Math.sin(timeSec * sw.speed) * 1.1 : Math.sin(timeSec * sw.speed + sw.phase) * 2.45;
        const curZ = sw.baseZ + Math.cos(timeSec * 0.75 + sw.phase) * 1.25;
        sw.group.position.x = curX;
        sw.group.position.z = curZ;

        // At arm's length the full-size placard would fill the screen.
        // Keep it over the section of the beam nearest the player.
        const gap = Math.abs(this.playerPos.z - curZ);
        const near = 1 - THREE.MathUtils.smoothstep(gap, 1.5, 4.5);
        const size = Math.min(1, gap * Math.min(.34, .37 * this.camera.aspect));
        sw.tag.position.x = near * THREE.MathUtils.clamp(this.playerPos.x - curX, -sw.halfWidth, sw.halfWidth);
        sw.tag.scale.set(2.55 * size, .46 * size, 1);

        const duckedSafely = sw.isHigh && this.currentEyeHeight < 1.28;
        if (
          !duckedSafely &&
          this.sweeperCooldown <= 0 &&
          this.fakeoutTimer < 0 &&
          gap < 0.66 &&
          Math.abs(this.playerPos.x - curX) < sw.halfWidth
        ) {
          this.sweeperCooldown = 1.15;
          this.velZ = 14.5;
          this.shakeAmount = 0.32;
          this.audio.playSweeperKnockback();
          callbacks?.onSweeperHit?.(sw.isHigh);
        }
      }
    }

    // 8b. DevRel DM Pneumatic Tube & Viral X Clout Farming Podiums
    if (this.stationsOpen) {
      if (this.dmCapsuleAnim >= 0) {
        this.dmCapsuleAnim += dt;
        if (this.dmCapsuleAnim >= 1.8) this.dmCapsuleAnim = -1;
      }
      this.updatePost(dt);
      this.dmTube.animate(timeSec, this.dmPressure, this.dmCapsuleAnim);
      const pulse = 1 + Math.sin(timeSec * 4.2) * 0.055;
      this.dmTube.floorRing.scale.set(pulse, pulse, 1);
    }

    for (const pod of this.cloutPodiums) {
      if (pod.cooldown > 0) {
        pod.cooldown = Math.max(0, pod.cooldown - dt);
        if (pod.cooldown === 0) {
          pod.orbMat.color.setHex(0xfbbf24);
          pod.orbMat.emissive.setHex(0xf59e0b);
          pod.light.intensity = 10;
          pod.ringMat.opacity = 0.72;
        }
      }
      pod.hornGroup.rotation.y = Math.sin(timeSec * 1.4 + pod.phase) * 0.35 + pod.burstSpin;
      if (pod.burstSpin > 0) pod.burstSpin = Math.max(0, pod.burstSpin - dt * 6);
      pod.badge.position.y = 2.65 + Math.sin(timeSec * 2.5 + pod.phase) * 0.08;
    }

    // 8c. Hidden Easter Eggs: Real Skeletal Dance Party & Idle Breathing
    if (this.thirdPartyCooldown > 0) this.thirdPartyCooldown = Math.max(0, this.thirdPartyCooldown - dt);
    if (this.stationsOpen) {
      this.jukeboxStation.animate(dt,timeSec,this.danceBeat);
      this.thirdPartyCrate.animate(timeSec,this.thirdPartyCooldown);
    }
    const isDancing = this.danceBeat != null;
    if (isDancing && !this.reducedMotion) {
      const beat = this.danceBeat*Math.PI;
      const hue = (this.danceBeat / 8) % 1;
      const discoCol = new THREE.Color().setHSL(hue, 0.92, 0.56);
      if (this.overseerRimLight) {
        this.overseerRimLight.color.copy(discoCol);
        this.overseerRimLight.intensity = 55;
      }
      if (this.upperArm && this.elbowJoint && this.fakeoutTimer < 0 && this.cloutDispenseTimer < 0) {
        this.upperArm.rotation.x = -0.32 + Math.sin(beat) * 0.36;
        this.elbowJoint.rotation.x = 0.22 - Math.sin(beat) * 0.38;
      }
    } else if (this.discoLit && this.overseerRimLight) {
      this.overseerRimLight.intensity = this.humanOverride ? 42 : rimIntensity;
      this.overseerRimLight.color.setHex(this.cloutPassMode || this.humanOverride ? 0x10b981 : rimBlue);
    }
    this.discoLit=isDancing && !this.reducedMotion;
    animateOverseer(this,dt,timeSec,focus);
    this.press.pose();
    // Hand off the tray prop to the bowl rig at the start of the verdict.
    if (this.verdict.kind === 'denied' && this.press.ticket) {
      this.droppedTicketGroup.visible = false;
      this.press.returnSlab(this.verdict.elapsed);
    }
    this.drivePress();
    this.flexLines();

    // 9. Distance-Faded Fellow Developer Placards + Skeletal Idle/Dance + [F] Highlight Ring
    let closestOrphan = null;
    let closestOrphanObj = null;
    let closestDistSq = 3.35 * 3.35;
    if(this.queueReaction!=null){
      this.queueReaction+=dt;
      if(this.queueReaction>5.4)this.queueReaction=null;
    }
    // Rank only visible, nearby placards. Keep the queue readable down the aisle.
    const visibleCards = [];
    const inspectingCrate=this.thirdPartyCooldown>CRATE_COOLDOWN-8.6 && this.isNearThirdPartyCrate();
    const showReports = this.stationsOpen && !this.cinematic && !this.receipt.visible &&
      !this.usingPost && !this.collectingSignatures && this.rallyTime < 0 && !this.isNearDmTube() && !inspectingCrate;
    if (this.rallyTime >= 0) {
      this.rallyTime += dt;
      if (this.rallyTime > 7) this.rallyTime = -1;
    }
    for (const o of this.orphans) {
      // Each rejection releases one notch of the queue. Move the
      // collision centre, voice source and inspector along with the feet.
      if(o.lineStep && !this.reducedMotion){
        const age=(this.queueReaction??6)-1.68-(o.row+15)*.028;
        const l=THREE.MathUtils.smoothstep(age,0,.4);
        const r=THREE.MathUtils.smoothstep(age,.37,.8);
        o.group.position.z=o.pos.z=o.row-.34*(o.lineStep-1+.5*(l+r));
        o.shuffle=(l-r);
      }
      const march=this.verdict.march;
      if(!o.isVip && this.verdict.kind==='walkout' && march>=0){
        // First track a column leaving the counter, then cut to the
        // same formation at the gate. Never move a case's pickup point.
        const row=Math.round(o.phase/.85/2);
        const side=Math.sign(o.pos.x);
        const exit=this.verdict.escape;
        const elapsed=exit<0?march:exit;
        o.group.position.set(side*(1.17+.54*(row%2)),0,
          (exit<0 ? 2.8 : 57.5)-1.9*row+elapsed*2.65);
        o.group.rotation.y=0;
        o.march=march;
      }else if(!o.isVip && march>=0 && this.verdict.escape<0){
        // Stage the moving crowd independently of saved collision positions.
        const t=Math.max(0,march-.011*(o.row+15));
        const lane=1.02+.96*(Math.round(o.phase/.85/2)%2);
        const side=Math.sign(o.pos.x);
        const surge=THREE.MathUtils.smoothstep(t,0,1.15);
        o.group.position.x=THREE.MathUtils.lerp(o.pos.x,side*lane,surge);
        o.group.position.z=Math.max(-15.5,o.pos.z-3.25*t);
        o.group.rotation.y=side*Math.PI+side*.48*(1-surge);
        o.march=t;
      }else if(o.march!=null){
        o.group.position.set(o.pos.x,0,o.pos.z);
        o.group.rotation.y=o.baseYaw;
        o.march=null;
      }
      const x = o.pos.x-this.playerPos.x, z = o.pos.z-this.playerPos.z;
      const d2 = x*x+z*z;
      const ahead = -x*Math.sin(this.camera.rotation.y)-z*Math.cos(this.camera.rotation.y);
      o.group.visible = ahead > -2 && d2 < (this.mobile || this.quality.mode==='low' ? 26*26 : 42*42);
      if(o.march!=null)o.group.visible=true;
      if (showReports && ahead > 3.8 && d2 < 11*11) {
        o.cardDistance = d2;
        visibleCards.push(o);
      }
    }
    // A card already on screen keeps its place while a closer one fades in.
    for (const o of visibleCards) o.cardRank = o.cardDistance*(o.placardMat.opacity > .5 ? .72 : 1);
    visibleCards.sort((a,b) => a.cardRank - b.cardRank);
    // Station signs are instructions, so they win. Then seat at most two
    // cards that sit fully in view without touching a sign or each other.
    const taken = [];
    for (const sign of this.signSprites) {
      const rect = shown(sign) && this.signRect(sign);
      if (rect) taken.push(rect);
    }
    let seated = 0;
    // A tall screen has no room for a whole card beside the aisle. Shrink
    // the cards there and let most of one hang past the edge.
    const tallScreen = this.camera.aspect < 1;
    for (const o of visibleCards) {
      // A seated card gets a little slack, so one resting on a limit does not shimmer.
      const slack = o.placardMat.opacity > .5 ? .07 : 0;
      const size = THREE.MathUtils.clamp(Math.sqrt(o.cardDistance)/7.5,.62,1)*(tallScreen ? .72 : 1);
      o.placard.scale.set((o.isVip ? 3.1 : 2.75)*size,(o.isVip ? 1.34 : 1.18)*size,1);
      const rect = seated < 2 && this.signRect(o.placard);
      if (rect && Math.abs(rect[0])+rect[2]*(tallScreen ? .3 : 1) < 1.04+slack && rect[1]+rect[3] < .97+slack && !taken.some(other => crowded(other,rect))) {
        taken.push(rect);
        visibleCards[seated++] = o;
      }
    }
    visibleCards.length = seated;
    for (const o of this.orphans) {
      const dx = this.playerPos.x-o.pos.x;
      const dz = this.playerPos.z-o.pos.z;
      const d2 = dx*dx+dz*dz;
      if (o.group.visible) {
        if(o.skin) {
          const full=this.quality.mode==='high' ? 14 : this.mobile || this.quality.mode==='low' ? 5 : 9;
          if(o.detail){
            const {near,far}=o.detail;
            const edge=full+(o.skin.geometry===near ? .65 : 0);
            o.skin.geometry=d2>edge*edge ? far : near;
          }
          o.skin.castShadow=d2<18*18;
          if(o.rig?.equipment)o.rig.equipment.visible=d2<(this.mobile?13*13:23*23);
        }
        // Send a wave of raised petitions from the counter to the rear.
        const delay = this.reducedMotion ? 0 : (o.pos.z+15)*.035;
        o.rally = o.march!=null || (this.rallyTime >= delay && this.rallyTime < delay+4.6);
        const restored=this.verdict.kind==='restored' || this.verdict.kind==='collective';
        const applause=restored && !o.isVip && this.verdict.elapsed>1.1+delay && o.march==null;
        o.cheer=THREE.MathUtils.damp(o.cheer??0,applause?1:0,6,dt);
        animateDeveloper(o,dt,timeSec,this.playerPos,this.queueReaction,this.danceBeat,this.reducedMotion);
      }
      const show = visibleCards.includes(o);
      o.placardMat.opacity = THREE.MathUtils.damp(o.placardMat.opacity,show ? .96 : 0,9,dt);
      o.placard.visible = o.placardMat.opacity > .03;
      if (o.glow) {
        const lit = o.signed || o.rally || o.cheer>.35;
        o.glow.material.opacity = o.march!=null ? 0 : (lit ? 1 : .12)*(1-o.placardMat.opacity);
        o.glow.scale.setScalar(lit ? 1.42 : .32);
        o.glow.material.color.setHex(o.cheer>.35 ? 0xffce77 : lit ? 0x61ffff : 0xffffff);
      }
      if (this.stationsOpen && !this.cinematic && !this.receipt.visible && !inspectingCrate && d2 < closestDistSq) {
        closestDistSq = d2;
        closestOrphan = o.caseData;
        closestOrphanObj = o;
      }
    }

    if (this.orphanHighlightRing) {
      if (closestOrphanObj) {
        this.orphanHighlightRing.visible = true;
        this.orphanHighlightRing.position.set(closestOrphanObj.pos.x, 0.04, closestOrphanObj.pos.z);
        const pulse = 1 + Math.sin(timeSec * 4.5) * 0.07;
        this.orphanHighlightRing.scale.set(pulse, pulse, 1);
      } else {
        this.orphanHighlightRing.visible = false;
      }
    }

    callbacks?.onNearbyOrphan?.(closestOrphan, closestOrphanObj);

    this.archiveLights(timeSec);
    this.thirdPerson.frame(this,dt,timeSec,closestOrphanObj?.pos);
    // A crossed gate can sit between the shoulder camera and the player.
    // Leave its floor stripe and posts visible when the beam would obscure them.
    if (this.sweepersActive && !this.cinematic) {
      for (const sw of this.sweepers) {
        const z = sw.group.position.z;
        const behind = (this.camera.position.z - z) * (this.playerPos.z - z) < 0;
        const clear = Math.abs(this.playerPos.z - z) > .66;
        sw.beam.visible = sw.halo.visible = sw.tag.visible = !(behind && clear);
      }
    }
    curtainCall(this,timeSec);
    this.inspect();
    this.groundCast();
    this.hatch.frame(dt,moving);
    this.moveSun(this.camera.position.z);
    this.composer.render();
    this.hatch.afterRender();
  }

  buildDevRelDmTube() {
    const g = new THREE.Group();
    const pos = new THREE.Vector3(6.85, 0, -11.5);
    g.position.copy(pos);

    g.rotation.y = -Math.PI/2;
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 1.5
    });
    const animate = buildPostalEngine(g,orbMat,this);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x88eedd, transparent: true, opacity: .16,
      roughness: .12, metalness: .13, depthWrite: false
    });

    // Tall Glass Pneumatic Tube shooting up through cathedral rafters
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 10.6, 20, 1, true), glassMat);
    tube.position.y = 6.75;
    g.add(tube);

    const light = new THREE.PointLight(0x10b981, 14, 12, 1.4);
    light.position.set(.5, 2.2, .88);
    g.add(light);

    // Glowing Emerald Floor Interaction Ring
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.22, 32),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.set(0, .035, 1.2);
    g.add(floorRing);

    const statusSprite = this.makeModelPlaqueSprite(
      'DEVREL PNEUMATIC POST',
      'DM AN ENGINEER  /  HIT GREEN FOR A REPLY',
      '#10b981'
    );
    statusSprite.position.set(0, 3.17, .42);
    statusSprite.scale.set(2.95, 0.78, 1);
    g.add(statusSprite);

    this.scene.add(g);
    this.dmTube = { group: g, pos, animate, orbMat, light, floorRing, statusSprite };
  }

  setDmTubeStatus(title, sub, hex = '#10b981') {
    if (!this.dmTube) return;
    this.dmTube.statusSprite.material.map?.dispose();
    this.dmTube.statusSprite.material.map = this.makeModelPlaqueTexture(title, sub, hex);
    this.dmTube.statusSprite.material.needsUpdate = true;
    const c = new THREE.Color(hex);
    this.dmTube.orbMat.color.copy(c);
    this.dmTube.orbMat.emissive.copy(c);
    this.dmTube.light.color.copy(c);
  }

  fireDmCapsule() {
    this.dmCapsuleAnim = 0;
  }

  isNearDmTube() {
    if (!this.stationsOpen) return false;
    if (!this.dmTube) return false;
    const dx = this.playerPos.x - (this.dmTube.pos.x - 0.9);
    const dz = this.playerPos.z - this.dmTube.pos.z;
    return dx * dx + dz * dz < 3.6 * 3.6;
  }

  buildViralCloutPodiums() {
    const specs = [
      {
        id: 'thread',
        x: -6.15,
        z: 34.0,
        gain: 750,
        title: 'CLOUT FARM #1: "DAY 5 LOCKED OUT"',
        sub: '[E] POST VIRAL THREAD (+750 CLOUT • 28s CD)',
        stuntMsg: 'Posted a 14-tweet tearjerker thread with receipts! +750 in-game clout (Watch for ToS Sweepers!)'
      },
      {
        id: 'ratio',
        x: 6.15,
        z: 14.0,
        gain: 850,
        title: 'CLOUT FARM #2: "TAG & RATIO"',
        sub: '[E] QUOTE-POST OFFICIAL LAUNCH (+850 CLOUT • 28s CD)',
        stuntMsg: 'Ratioed an official launch tweet asking for Neon back! +850 in-game clout!'
      },
      {
        id: 'ragebait',
        x: -6.15,
        z: -4.0,
        gain: 950,
        title: 'CLOUT FARM #3: "CANCELLED ULTRA"',
        sub: '[E] DROP VIRAL RAGE-BAIT (+950 CLOUT • 28s CD)',
        stuntMsg: 'Screenshot of "Billing Active / 403 Denied" got traction! +950 in-game clout!'
      }
    ];

    specs.forEach((sp, idx) => {
      const g = new THREE.Group();
      const pos = new THREE.Vector3(sp.x, 0, sp.z);
      g.position.copy(pos);

      const hornGroup = buildLoudspeaker(g,this.finishes,-Math.sign(sp.x));
      const orbMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.6,
        roughness: 0.2
      });
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), orbMat);
      orb.position.y = .58;
      hornGroup.add(orb);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.08, 28), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.035;
      g.add(ring);

      const light = new THREE.PointLight(0xfbbf24, 10, 10, 1.4);
      light.position.set(0, 2.0, 0);
      g.add(light);

      const badge = this.makeModelPlaqueSprite(sp.title, sp.sub, '#fbbf24');
      badge.position.set(0, 2.65, 0);
      badge.scale.set(2.85, 0.74, 1);
      g.add(badge);

      this.scene.add(g);
      this.cloutPodiums.push({
        ...sp,
        group: g,
        pos,
        hornGroup,
        orbMat,
        ringMat,
        light,
        badge,
        cooldown: 0,
        burstSpin: 0,
        phase: idx * 2.1
      });
    });
  }

  getNearbyCloutPodium() {
    if (!this.stationsOpen) return null;
    for (const pod of this.cloutPodiums) {
      const dx = this.playerPos.x - pod.pos.x;
      const dz = this.playerPos.z - pod.pos.z;
      if (dx * dx + dz * dz < 3.4 * 3.4) {
        return pod;
      }
    }
    return null;
  }

  triggerCloutPodiumBurst(pod) {
    if (!pod) return;
    pod.cooldown = 28;
    pod.burstSpin = 8.5;
    pod.orbMat.color.setHex(0x475569);
    pod.orbMat.emissive.setHex(0x1e293b);
    pod.light.intensity = 2;
    pod.ringMat.opacity = 0.2;
    // Farming viral clout wakes up the patrolling ToS Sweeper lasers!
    if (!this.sweepersActive && !this.cloutPassMode) {
      this.sweepersActive = true;
      for (const sw of this.sweepers) sw.group.visible = true;
    }
  }

  buildEasterEggStations() {
    // Both secrets sit just off the evidence route, away from the three podiums.
    const station = (x,z,build) => {
      const group = new THREE.Group();
      group.position.set(x,0,z);
      group.rotation.y = -Math.sign(x)*Math.PI/2;
      this.scene.add(group);
      return {group, pos:group.position, animate:build(group,this)};
    };
    this.jukeboxStation = station(6.28,2.8,buildGramophone);
    this.thirdPartyCrate = station(-6.28,9.1,buildCrate);
  }

  isNearJukebox() {
    if (!this.stationsOpen) return false;
    if (!this.jukeboxStation) return false;
    const dx = this.playerPos.x - this.jukeboxStation.pos.x;
    const dz = this.playerPos.z - this.jukeboxStation.pos.z;
    return dx * dx + dz * dz < 2.6 * 2.6;
  }

  isNearThirdPartyCrate() {
    if (!this.stationsOpen) return false;
    if (!this.thirdPartyCrate) return false;
    const dx = this.playerPos.x - this.thirdPartyCrate.pos.x;
    const dz = this.playerPos.z - this.thirdPartyCrate.pos.z;
    return dx * dx + dz * dz < 2.6 * 2.6;
  }

  grantHumanOverrideAccess() {
    // Flip barrier & Overseer to emerald-gold and fill the player's hollow bowl with Hydrogen, Carbon & Neon!
    this.humanOverride = true;
    this.visorFlash = 0;
    this.receipt.visible = false;
    this.barrierUniforms.uVipMode.value = 1;
    if (this.press.ticket) this.press.ticket.visible = false;
    this.visorMat.color.setHex(0x34d399);
    this.overseerRimLight.color.setHex(0x10b981);
    this.overseerRimLight.intensity = 42;
    this.sweepersActive = false;
    for (const sw of this.sweepers) sw.group.visible = false;
    if (this.bowlGemsGroup) this.bowlGemsGroup.visible = true;
    if (this.basinMat) {
      const nextTex = this.makeBasinBottomTexture('HUMAN OVERRIDE', true);
      this.basinMat.map?.dispose();
      this.basinMat.map = nextTex;
      this.basinMat.needsUpdate = true;
    }
    this.shakeAmount = 0.14;
  }

  makeRadialGlowTexture(hexColor = '#ffb443') {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, hexColor);
    grad.addColorStop(0.35, hexColor + '66');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  makeModelPlaqueSprite(title, sub, accentHex) {
    const map = this.makeModelPlaqueTexture(title, sub, accentHex);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    this.signSprites.push(sprite);
    return sprite;
  }

  // Footprint of a camera-facing sign in normalised screen coordinates,
  // as [x, y, half width, half height]. Null behind or against the lens.
  signRect(sprite) {
    sprite.getWorldPosition(signPoint).applyMatrix4(this.camera.matrixWorldInverse);
    const depth = -signPoint.z;
    if (depth < .6) return null;
    const h = depth*Math.tan(THREE.MathUtils.degToRad(this.camera.fov)/2), w = h*this.camera.aspect;
    sprite.getWorldScale(signSize);
    return [signPoint.x/w, signPoint.y/h, .5*signSize.x/w, .5*signSize.y/h];
  }

  makeModelPlaqueTexture(title, sub, accentHex = '#f59e0b') {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 136;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(11, 8, 15, 0.92)';
    ctx.fillRect(6, 6, 500, 124);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 500, 124);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 56, 470);

    ctx.fillStyle = accentHex;
    ctx.font = 'bold 18px "JetBrains Mono", monospace';
    ctx.fillText(sub, 256, 98, 470);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  makeTagSprite(text, borderHex) {
    const map = this.makeTagTexture(text,borderHex);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent:true, depthWrite:false }));
    this.signSprites.push(sprite);
    return sprite;
  }

  makeTagTexture(text, borderHex = '#f59e0b') {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 104;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(12, 9, 16, 0.92)';
    ctx.fillRect(6, 6, 500, 92);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 500, 92);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 52);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  makeBowlRimHoloTexture(label, strokeHex = 'rgba(245, 158, 11, 0.85)') {
    const canvas = document.createElement('canvas');
    canvas.width = 440;
    canvas.height = 88;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(10, 8, 14, 0.88)';
    ctx.fillRect(6, 10, 428, 68);
    ctx.strokeStyle = strokeHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 10, 428, 68);
    ctx.fillStyle = strokeHex === '#10b981' ? '#6ee7b7' : '#fde68a';
    ctx.font = 'bold 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 220, 44);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  makeDecreeBannerTexture(title, sub) {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#15101b';
    ctx.fillRect(0, 0, 768, 160);
    ctx.strokeStyle = '#b47d34';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 752, 144);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 38px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 384, 72);
    ctx.fillStyle = '#f87171';
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.fillText(sub, 384, 122);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  makeFallbackPlaqueTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#24180b';
    ctx.fillRect(0, 0, 1024, 300);
    ctx.strokeStyle = '#b47d34';
    ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, 1000, 276);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 48px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('ANTIGRAVITY TOKEN DISPENSARY', 512, 125);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 27px monospace';
    ctx.fillText('HYDROGEN • CARBON • NEON — NO EXPLANATIONS GIVEN', 512, 205);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}
