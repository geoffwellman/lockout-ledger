import bounceMap from './bounce.png?inline';
import { twill, dressDeveloper } from './wear.js';
import { randomStream } from './foundry.js';
import { floorMirror, polishFloor } from './surfaces.js';
import { windowLight } from './clerestoryLight.js';
import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// One pattern for the glass, direct illumination and scattering. The first
// arch starts at -22 m. Light travels from the western wall towards the desk.
export const bays = Array.from({length:13},(_,i)=>-22+6.5*i);
const sun = new T.Vector3(1,-.96,-.55);
const aperture = /* glsl */ `
  ${windowLight}
  float glazing(vec2 p, float blur) {
    p.y -= 9.1;
    float end = step(-22.,p.x)*step(p.x,62.5);
    p.x = mod(p.x+22.,6.5)-3.25;
    float frame = max(abs(p.x)-2.03, max(-3.18-p.y,length(vec2(p.x,max(0.,p.y-1.18)))-2.03));
    vec2 grid = abs(mod(p+vec2(.508,.55),vec2(1.016,1.1))-vec2(.508,.55));
    float bars = min(grid.x-.055,grid.y-.046);
    return end*(1.-smoothstep(-blur,blur,frame))*mix(.025,1.,smoothstep(-blur,blur,bars));
  }
  vec2 intercept(vec3 p) {
    return p.zy+(p.x+8.33)*vec2(${-sun.z},${-sun.y});
  }
  float beamAt(vec3 p,float blur) {
    vec2 glass=intercept(p);
    return bayTransmission(glass.x)*glazing(glass,blur);
  }
`;

// A projected aperture keeps the pattern sharp even outside the moving
// shadow camera. Three still resolves dynamic shadows from actors and props.
const lights = T.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  `$&
  vec3 hallPoint = cameraPosition + geometryPosition * mat3(viewMatrix);
  directLight.color *= .002 + beamAt(hallPoint,.013+.003*(hallPoint.x+8.33));`
);
// The pulse lands on the desk, the queue and the wet paving. Reuse the
// surface's depth and normal instead of drawing a transparent ring in midair.
const pulseSource = /* glsl */ `
  uniform float uPulse;
  const vec3 die = vec3(0.,1.47,-17.38);
  float waveRadius() { return 24.*uPulse; }
`;
const impact = /* glsl */ `
  // A low blue fill from the shaded windows, plus the warm return from
  // lit paving and the nearest gaslight. No extra shadow or light passes.
  vec3 wp=cameraPosition-vViewPosition*mat3(viewMatrix);
  vec3 wn=normal*mat3(viewMatrix);
  float sideOfHall=sign(wp.x);
  vec3 toLamp=vec3(sideOfHall*7.05-wp.x,4.28-wp.y,6.5-mod(wp.z+28.5,13.));
  float lampRange=dot(toLamp,toLamp)+.16;
  float lamp=max(0.,dot(wn,toLamp))*inversesqrt(lampRange)/lampRange;
  lamp*=1.-smoothstep(34.,48.,wp.z);
  // Nearby lit paving is a broad area source, even when the receiver
  // itself falls outside the footprint of the arch.
  vec2 sunPatch=intercept(vec3(wp.x,0.,wp.z));
  float litStone=bayTransmission(sunPatch.x)*(1.-smoothstep(.7,4.1,abs(mod(sunPatch.x+22.,6.5)-3.25)));
  float reflected=litStone*(.48-.39*wn.y)*exp(-.68*max(0.,wp.y));
  float sky=max(0.,dot(wn,vec3(.77,.58,-.27)));
  vec3 indirect=vec3(.19,.47,.86)*sky*(.22+.34*smoothstep(1.,7.,wp.y));
  indirect+=vec3(1.,.69,.38)*reflected+vec3(1.,.39,.095)*lamp*1.64;
  // The opposite stacks reflect low warm light under the sills. Leave
  // recesses at the bases of the piers out of this broad return.
  float underSill=smoothstep(1.7,3.7,abs(wp.x))*(1.-smoothstep(2.3,4.,wp.y));
  float across=max(0.,dot(wn,vec3(-sideOfHall*.83,.51,.18)));
  float bayCentre=1.-smoothstep(1.05,3.2,abs(mod(wp.z+22.,6.5)-3.25));
  indirect+=vec3(.53,.38,.24)*underSill*across*(.38+.62*bayCentre);
  vec3 bounceLight=texture2D(uBounce,(wp.xz+vec2(9.,28.))/vec2(18.,92.)).rgb;
  indirect+=bounceLight*(.73-.48*wn.y)*exp(-.33*abs(wp.y-1.));
  outgoingLight+=diffuseColor.rgb*indirect*(1.-.59*metalnessFactor);
  #ifdef HALL_CAST
    // Window reflection on worn edges, with a warm kicker from the desk.
    // The lower coat falls into the shadow of the body.
    float edge=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    float rim=edge*edge*smoothstep(.08,1.25,wp.y);
    float windowSide=max(0.,dot(wn,vec3(-.81,.46,-.36)));
    float counterSide=max(0.,dot(wn,vec3(.88,.19,-.43)));
    float stage=1.-smoothstep(-19.,-6.,wp.z);
    outgoingLight+=rim*(vec3(.26,.58,1.)*windowSide*(.55+.4*bayCentre)
      +vec3(1.,.42,.12)*counterSide*(.14+.56*stage));
    outgoingLight*=.68+.32*smoothstep(.015,.45,wp.y);
  #endif
  if(uPulse < 1.) {
    // The alarm trips in relay order along the two walls. The leading
    // white-hot pressure front below is much faster than the red decay.
    float relay=uPulse*82.-(floor((wp.z+22.)/6.5)*6.5);
    float alarm=smoothstep(-2.,3.,relay)*(1.-smoothstep(6.,28.,relay))*(1.-smoothstep(.78,1.,uPulse));
    float falloff=1./(1.+.38*abs(wp.y-4.26)+.42*(8.-min(8.,abs(wp.x))));
    outgoingLight+=alarm*falloff*vec3(1.17,.025,.006)*(.25+diffuseColor.rgb);
    vec3 delta = wp - die;
    float distanceToDie = length(delta);
    float front = distanceToDie - waveRadius();
    float band = 1. - smoothstep(.02,.23,abs(front));
    float trail = smoothstep(-2.3,-.18,front)*(1.-smoothstep(0.,.45,front));
    vec3 n = wn;
    float incidence = max(.0,dot(n,-delta)/max(.01,distanceToDie));
    float strength = (1.-smoothstep(4.,22.,distanceToDie))*(.16 + .7*incidence + .24*abs(n.y));
    strength *= smoothstep(.65,1.25,distanceToDie);
    outgoingLight += strength*(vec3(1.8,.17,.015)*band*(1.-.8*roughnessFactor)
                      + vec3(1.3,.05,.008)*trail*(.13 + diffuseColor.rgb));
  }
  #include <opaque_fragment>
`;

export function hallMaterials(environment, pulse) {
  const irradiance=new T.TextureLoader().load(bounceMap);
  irradiance.flipY=false;
  function project(shader) {
    shader.uniforms.uBounce={value:irradiance};
    shader.uniforms.uPulse=pulse;
    shader.fragmentShader = "uniform sampler2D uBounce;\n" + aperture + pulseSource + shader.fragmentShader
      .replace('#include <lights_fragment_begin>',lights)
      .replace('#include <opaque_fragment>',impact);
  }
  const weave=twill();
  // Three calls this as a method, so the material supplies its own outfit.
  function projectCloth(shader) {
    project(shader);
    dressDeveloper(shader,weave,this.userData.outfit);
  }
  function projectFloor(shader) {
    project(shader);
    polishFloor(shader);
  }
  return root=>root.traverse(obj=>{
    const m=obj.material;
    if (!m?.isMeshStandardMaterial) return;
    if(obj.isSkinnedMesh)m.defines={...m.defines,HALL_CAST:1};
    // Three uses scene.environmentIntensity unless a material owns its map.
    if (!m.envMap && m.envMapIntensity!==1) m.envMap=environment;
    m.onBeforeCompile=m.userData.paving ? projectFloor : m.userData.workwear ? projectCloth : project;
  });
}

// Dust catches the same window pattern as the masonry. Keep the seeds on
// the GPU and animate with one clock instead of rewriting positions each frame.
export function sunlitDust(mobile, pulse) {
  const count=mobile ? 480 : 1150;
  const random=randomStream(403);
  const positions=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    positions[3*i]=(random()-.5)*14.5;
    positions[3*i+1]=random()*9;
    positions[3*i+2]=i%3===0 ? -18+random()*24 : -24+random()*86;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(positions,3));
  const mat=new T.ShaderMaterial({
    uniforms:{time:{value:0},height:{value:1},uPulse:pulse},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float time,height;
      ${pulseSource}
      varying vec4 tint;
      ${aperture}
      void main(){
        vec3 p=position;
        float seed=fract(p.x*13.74+p.z*9.62);
        float phase=time*(.28+seed*.24)+p.z;
        p.y=.4+mod(p.y+time*(.065+.09*seed),9.);
        p.xz+=.24*vec2(sin(phase),cos(phase*.67));
        vec3 delta=p-die;
        float front=waveRadius()-length(delta);
        float gust=smoothstep(-.65,.6,front)*(1.-smoothstep(.6,7.,front))*(1.-smoothstep(.4,1.,uPulse));
        p+=delta*(gust*.42/max(1.,length(delta)));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float z=-mv.z;
        float light=beamAt(p,.075);
        float fade=smoothstep(.62,2.1,z)*(1.-smoothstep(9.,23.,z));
        fade*=smoothstep(.4,1.,p.y)*(1.-smoothstep(8.6,9.4,p.y));
        vec3 color=mix(vec3(.35,.63,1.),vec3(1.45,1.,.51),light);
        tint=vec4(color+gust*vec3(2.,.19,.01),fade*(.17+.55*light+.28*gust));
        gl_PointSize=clamp((.009+.018*seed)*height/max(1.,z),1.,6.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 tint;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.04,1.,dot(q,q))));
      }`
  });
  return new T.Points(geo,mat);
}

export function lightHall(world) {
  world.renderer.toneMappingExposure=.99;
  world.scene.environmentIntensity=.41;
  world.scene.fog.color.setHex(0x1f3442);
  world.scene.fog.density=.018;
  world.bloomPass.strength=.108;
  world.bloomPass.radius=.31;
  const light = new T.DirectionalLight(0xc2ddff,19.5);
  world.hallSun=light;
  light.castShadow = true;
  light.shadow.mapSize.setScalar(world.mobile ? 768 : 1536);
  Object.assign(light.shadow.camera,{left:-15,right:15,top:13,bottom:-13,near:.1,far:62});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias=.019;
  light.shadow.bias=-.00018;
  light.shadow.radius=2;
  world.scene.add(light,light.target,new T.HemisphereLight(0xb3d8ff,0x6a7585,.56));
  let last;
  return z=>{
    // Move by whole metres so small camera motions leave the map stable.
    const centre=Math.round(T.MathUtils.clamp(z-9,-14,52));
    if (centre===last) return;
    last=centre;
    light.target.position.set(0,3,centre);
    light.position.copy(light.target.position).addScaledVector(sun,-20);
  };
}

// Integrate only between the eye and the nearest opaque fragment. Sample
// points are jittered in screen space so shafts don't form visible slices.
export function airPass(world) {
  const {composer} = world;
  for(const rt of [composer.renderTarget1,composer.renderTarget2]) {
    rt.depthTexture=new T.DepthTexture(rt.width,rt.height);
  }
  const pass = new ShaderPass({
    uniforms:{
      airTime:{value:0}, sunDepth:{value:null}, sunVP:{value:null},
      tDiffuse:{value:null}, depth:{value:null}, invProjection:{value:null},
      eye:{value:null}, dimensions:{value:new T.Vector2()}, basement:{value:false}
    },
    vertexShader:`
      varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tDiffuse,depth;
      uniform mat4 invProjection,eye,sunVP;
      uniform highp sampler2DShadow sunDepth;
      uniform vec2 dimensions;
      uniform bool basement;
      uniform float airTime;
      ${aperture}
      vec3 positionAt(vec2 uv){
        vec4 p=invProjection*vec4(uv*2.-1.,texture2D(depth,uv).r*2.-1.,1.);
        return p.xyz/p.w;
      }
      ${world.mobile ? '' : floorMirror}
      float contact(vec3 p,vec2 offset){
        vec3 a=positionAt(vUv+offset)-p;
        vec3 b=positionAt(vUv-offset)-p;
        // Opposing rays on a plane cancel. A nearby corner bends both rays
        // towards the viewer. Ignore silhouettes with a large depth jump.
        float range=1.-smoothstep(.18,.85,max(length(a),length(b)));
        return range*max(0.,a.z/max(.001,length(a))+b.z/max(.001,length(b))-.07);
      }
      void main(){
        vec4 surface=texture2D(tDiffuse,vUv);
        vec3 col=surface.rgb;
        vec3 p=positionAt(vUv);
        float dist=length(p);
        vec3 ray=mat3(eye)*(p/dist);
        vec3 origin=eye[3].xyz;
        ${world.mobile ? '' : `
          vec3 ground=origin+ray*dist;
          if(!basement&&abs(ground.y)<.005&&surface.a<.98&&dist<24.){
            col+=mirror(p,ray,ground,(1.-surface.a)*(1.-smoothstep(16.,24.,dist)));
          }
        `}
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        float reach=min(dist,33.);
        // In projection onto the window wall the view ray is a straight
        // line. Clip the integration to the glass height before sampling.
        float start=0.;
        if(!basement){
          float interceptY=intercept(origin).y;
          float slope=ray.y+${-sun.y}*ray.x;
          if(abs(slope)>.0001){
            vec2 limits=(vec2(5.78,12.42)-interceptY)/slope;
            start=clamp(min(limits.x,limits.y),0.,reach);
            reach=clamp(max(limits.x,limits.y),start,reach)-start;
          }
        }
        // Slowly drifting pockets of steam break up the shafts without
        // another noise fetch for every sample along the ray.
        float drift=sin(airTime*.41)*.32;
        float light=0.;
        const int samples=${world.mobile ? 9 : 26};
        for(int i=0;i<samples;i++){
          vec3 q=origin+ray*(start+(float(i)+jitter)*reach/float(samples));
          if(basement){
            vec2 beam=q.zy+(q.x+7.85)*vec2(.22,.667);
            float pane=abs(mod(beam.x+.7,3.7)-1.85);
            float mask=1.-smoothstep(1.1,1.44,max(pane,abs(beam.y-5.38)*.82));
            light+=mask*exp(-.18*(q.x+7.85))*step(beam.x,2.48);
          }else{
            float visible=1.;
            ${world.mobile ? '' : `
              vec3 shadowUV=(sunVP*vec4(q,1.)).xyz;
              float edge=max(abs(shadowUV.x-.5),abs(shadowUV.y-.5));
              visible=mix(texture(sunDepth,shadowUV),1.,smoothstep(.41,.5,edge));
            `}
            // High panes admit narrow shafts through gaps in the soot.
            // Their horizontal edges share the projected leadwork, so the
            // shafts keep their shape when the player walks underneath.
            vec2 windowHit=intercept(q);
            float row=abs(mod(windowHit.y-9.1,1.1)-.55);
            float clearStrip=1.-smoothstep(.08,.37,abs(row+.17*drift));
            float west=smoothstep(1.8,3.8,q.y)*(1.-smoothstep(-3.5,-.8,q.x));
            float bank=smoothstep(-16.,-9.,q.z)*(1.-smoothstep(1.,6.,q.z));
            float density=mix(1.,.28+(5.4+drift)*clearStrip,west*bank);
            float beam=bayTransmission(windowHit.x)*glazing(windowHit,.12);
            light+=beam*visible*density*exp(-.072*(q.x+8.33))*(1.-smoothstep(7.95,8.4,abs(q.x)));
          }
        }
        float scatter=light*reach/float(samples);
        float facing=pow(max(0.,dot(ray,normalize(vec3(-1.,${-sun.y},${-sun.z})))),4.);
        vec2 r=vec2(clamp(60./dist,2.,14.))/dimensions;
        float ao=contact(p,vec2(r.x,0.))+contact(p,vec2(0.,r.y));
        ${world.mobile ? '' : 'ao+=contact(p,r*.49)+contact(p,vec2(r.x,-r.y)*.49);'}
        col*=1.-min(.68,ao*.46);
        // Keep the cold skylight in shadow and the low sun on the brass.
        float shade=1.-smoothstep(.0,.24,col.g);
        col+=vec3(.0017,.0036,.0065)*shade;
        vec3 haze=mix(vec3(.38,.69,1.),vec3(.75,.88,1.),smoothstep(-.38,.55,-ray.x));
        if(basement) haze=vec3(1.,.65,.31);
        if(basement) col+=haze*scatter*(.006+.048*facing);
        else {
          col+=mix(haze,vec3(.62,.81,1.),.56)*scatter*(.018+.062*facing);
          col=mix(col,vec3(.065,.105,.146),1.-exp(-.0068*clamp(dist-3.,0.,45.)));
        }
        gl_FragColor=vec4(col,1.);
      }`
  });
  const render=pass.render.bind(pass);
  pass.render=(renderer,write,read,...rest)=>{
    const camera=composer.passes[0].camera;
    pass.uniforms.airTime.value=world.reducedMotion ? 0 : world.dust.material.uniforms.time.value;
    pass.uniforms.basement.value=camera!==world.camera;
    if(!world.mobile){
      pass.uniforms.sunDepth.value=world.hallSun.shadow.map?.depthTexture;
      pass.uniforms.sunVP.value=world.hallSun.shadow.matrix;
    }
    pass.uniforms.depth.value=read.depthTexture;
    pass.uniforms.invProjection.value=camera.projectionMatrixInverse;
    pass.uniforms.eye.value=camera.matrixWorld;
    pass.uniforms.dimensions.value.set(read.width,read.height);
    render(renderer,write,read,...rest);
  };
  return pass;
}
