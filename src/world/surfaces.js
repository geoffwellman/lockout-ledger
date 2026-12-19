import { runner, barrier } from './aisle.js';
import * as T from 'three';
import { randomStream } from './foundry.js';

// Derive shallow relief from the local contrast of the existing hammered
// iron and stone. Height differences wrap at the seam. Data maps are linear.
export function relief(map,iron,mobile) {
  if(!map) return {};
  // Match the 2K hero surfaces on desktop. The loops below need a power of two.
  const n=mobile?512:map.image.width>=2048?2048:1024;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(map.image,0,0,n,n);
  const rgba=ctx.getImageData(0,0,n,n).data;
  const height=new Float32Array(n*n);
  const normals=new Uint8Array(n*n*4), packed=new Uint8Array(n*n*4);
  const random=randomStream(67);
  for(let i=0;i<height.length;i++){
    height[i]=(rgba[i*4]+2*rgba[i*4+1]+rgba[i*4+2])/1020;
  }
  const h=(x,y)=>height[(x&(n-1))+n*(y&(n-1))];
  // A finer grid halves the step between samples. Scale the slope and the
  // reach of the cavity test so 2K relief is as deep as it was at 1K.
  const fine=Math.max(1,n/1024), reach=4*fine;
  const gain=(iron?1.22:1.76)*fine;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(x+y*n)*4;
    const dx=gain*(h(x-1,y)-h(x+1,y));
    const dy=gain*(h(x,y+1)-h(x,y-1));
    const len=127/Math.hypot(dx,dy,1);
    normals[i]=128+dx*len;
    normals[i+1]=128+dy*len;
    normals[i+2]=128+len;
    normals[i+3]=255;
    const cavity=Math.max(0,(h(x-reach,y)+h(x+reach,y)+h(x,y-reach)+h(x,y+reach))*.25-h(x,y));
    const occlusion=1-Math.min(.55,2.2*cavity);
    const roughness=T.MathUtils.clamp(.87-h(x,y)*.72+random()*.11,.32,1);
    packed[i]=255*occlusion;
    packed[i+1]=255*roughness;
    packed[i+2]=packed[i+3]=255;
  }
  function data(bytes){
    const tex=new T.DataTexture(bytes,n,n);
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.flipY=true;
    tex.repeat.copy(map.repeat);
    tex.anisotropy=mobile?2:4;
    tex.generateMipmaps=true;
    tex.magFilter=T.LinearFilter;
    tex.minFilter=T.LinearMipmapLinearFilter;
    tex.needsUpdate=true;
    return tex;
  }
  const mask=data(packed);
  return {normalMap:data(normals),roughnessMap:mask,aoMap:mask};
}

// Wet islands have smoother normals and reflect the actual arch spacing.
// Intersect the reflected eye ray with the side wall instead of rendering
// the hall through a second camera for every puddle.
export function polishFloor(shader) {
  const halfLength=runner.count*runner.length/2;
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec3 paving=cameraPosition-vViewPosition*mat3(viewMatrix);
      vec2 uv=paving.xz;
      float wave=sin(uv.y*1.62+sin(uv.x*3.2))+cos(uv.x*2.1-uv.y*2.6);
      float small=sin(uv.x*13.+uv.y*17.)*sin(uv.x*11.-uv.y*19.);
      float wet=smoothstep(.79,1.57,wave+small*.22+sin(uv.x*7.+sin(uv.y*5.))*.31+(roughnessFactor-.6)*.72);
      // Break up the repeating slabs with soot by each furnace and a
      // smoother trail down the aisle where the queue has worn the stone.
      #ifdef USE_ROUGHNESSMAP
        vec2 grain=mat2(.79,.61,-.61,.79)*uv*vec2(.056,.032);
        float age=smoothstep(.40,.8,texture2D(roughnessMap,grain).g);
        vec2 nearest=vec2(max(abs(uv.x)-.92,0.),min(min(abs(uv.y+11.),abs(uv.y+2.)),
          abs(uv.y-clamp(8.+12.*round((uv.y-8.)/12.),8.,44.))));
        float soot=1.-smoothstep(.4,1.42+.5*age,length(nearest));
        float traffic=1.-smoothstep(.34,1.26,abs(uv.x+.19*sin(uv.y*.65)));
        diffuseColor.rgb*=mix(vec3(.75,.84,.9),vec3(1.1,.97,.84),age)*(1.-.56*soot);
        roughnessFactor=clamp(roughnessFactor+.14*soot-.13*traffic,.19,1.);
        // Water follows low stone and breaks around the boot-worn path.
        wet=max(wet,smoothstep(.54,.87,age*.44+.25*wave+small*.11+.2*roughnessFactor));
        wet*=1.-.8*soot;
      #endif
      // Dirt gathers against the metalwork. Keep the wet window
      // reflection out of the tight contact shadows, too.
      float post=clamp(round((${barrier.start.toFixed(1)}-uv.y)/${barrier.span}),0.,${barrier.count-1}.0);
      float foot=length(vec2(abs(uv.x)-${barrier.x},uv.y-${barrier.start.toFixed(1)}+post*${barrier.span}));
      float edge=abs(abs(uv.x)-${runner.x});
      float ends=abs(uv.y-${(runner.start+halfLength).toFixed(3)})-${halfLength.toFixed(3)};
      float shadow=max(1.-smoothstep(.15,.33+.035*small,foot),
        .83*(1.-smoothstep(.055,.122+.021*small,max(edge,ends))));
      diffuseColor.rgb*=1.-.81*shadow;
      // Thin tracks in the lane and puddles below leaking pressure valves.
      float runoff=abs(abs(uv.x)-7.21);
      wet=max(wet,.86*(1.-smoothstep(.11,.67,runoff+.13*small)));
      wet=max(wet,.58*(1.-smoothstep(.1,.88,abs(uv.x+.67*sin(uv.y*1.38))+.14*small)));
      // Water creeps out along the inset rails. Break up the reflection
      // at the grout and retain the contact underneath the brass.
      float rail=abs(abs(uv.x)-1.52);
      wet=max(wet,.78*(1.-smoothstep(.06,.43,rail+small*.085+.16*wave)));
      wet*=1.-shadow;
      roughnessFactor=mix(roughnessFactor,.26,wet);
      diffuseColor.rgb*=mix(1.,.47,wet);
      diffuseColor.rgb*=1.-.66*smoothstep(6.,8.45,abs(uv.x));`)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      normal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),wet*.94));`)
    .replace('#include <opaque_fragment>',`
      vec3 waterNormal=normalize(vec3(.006*small,1.,.008*wave));
      vec3 bounce=reflect(normalize(paving-cameraPosition),waterNormal);
      float side=sign(bounce.x);
      vec3 hit=paving+bounce*((8.33-side*paving.x)/max(.015,abs(bounce.x)));
      float glass=glazing(hit.zy,.18+.14*(1.-wet));
      float fresnel=pow(max(0.,1.-abs(bounce.y)),3.);
      outgoingLight+=skyRadiance(hit.z,side)*glass*wet*(.11+.68*fresnel);
      #include <opaque_fragment>
      // Air pass reads the water film from the unused opaque alpha channel.
      gl_FragColor.a=1.-wet*.75;`);
}

// The floor is horizontal and its normal is known. Trace the reflected ray
// against the existing view depth, with a short refinement at the first hit.
// Rejected rays retain the analytic window reflection above, even off screen.
export const floorMirror = /* glsl */ `
  vec2 screenUV(vec3 q){
    return .5-.5*q.xy/(q.z*vec2(invProjection[0].x,invProjection[1].y));
  }
  vec3 mirror(vec3 p,vec3 ray,vec3 ground,float wet) {
    vec2 uv=ground.xz;
    float ripple=sin(uv.x*13.+uv.y*17.)*sin(uv.x*11.-uv.y*19.);
    vec3 bounce=reflect(ray,normalize(vec3(.005*ripple,1.,.007*sin(uv.x*11.+uv.y*8.))));
    vec3 dir=bounce*mat3(eye);
    float high=0.,low=0.;
    for(int i=1;i<=13;i++){
      high=float(i*i)*.119;
      vec3 q=p+dir*high;
      vec2 lookup=screenUV(q);
      if(q.z>-.55||any(greaterThan(abs(lookup-.5),vec2(.5))))return vec3(0.);
      if(positionAt(lookup).z>q.z){
        for(int j=0;j<3;j++){
          float mid=(low+high)*.5;
          vec3 testRay=p+dir*mid;
          if(positionAt(screenUV(testRay)).z>testRay.z)high=mid;
          else low=mid;
        }
        vec3 hit=p+dir*high;
        vec2 st=screenUV(hit);
        float gap=positionAt(st).z-hit.z;
        float confidence=(1.-smoothstep(.26,.72,gap))*(1.-smoothstep(.42,.50,max(abs(st.x-.5),abs(st.y-.5))));
        float fresnel=pow(1.-clamp(bounce.y,0.,1.),3.);
        return min(texture2D(tDiffuse,st).rgb,vec3(1.4))*confidence*(.11+.58*fresnel)*wet;
      }
      low=high;
    }
    return vec3(0.);
  }
`;

// Tileable oxidation, machining lines and pits, shared by rails, organ pipes,
// the rim of the counter and the gear train.
export function agedBrass(){
  const n=256,rand=randomStream(984);
  const color=new Uint8Array(n*n*4),wear=new Uint8Array(n*n*4);
  const tau=2*Math.PI/n;
  for(let y=0;y<n;y++){
    const line=rand()*.085;
    for(let x=0;x<n;x++){
      const a=tau*x,b=tau*y;
      const patches=Math.sin(6*a+2*Math.sin(4*b))+Math.cos(5*b+Math.cos(8*a))+
        .6*Math.sin(13*a+9*b+Math.sin(7*a))+.4*Math.sin(22*b-39*a);
      const pit=rand()**14;
      const oxide=T.MathUtils.smoothstep(patches+pit,1.65,2.72);
      const shine=.96-line-.18*pit;
      const i=(y*n+x)*4;
      color.set([255*shine*(1-.8*oxide),247*shine*(1-.42*oxide),245*shine,255],i);
      wear.set([255,Math.min(255,106+61*pit+127*oxide+line*180),255,255],i);
    }
  }
  const map=new T.DataTexture(color,n,n);
  map.colorSpace=T.SRGBColorSpace;
  const roughnessMap=new T.DataTexture(wear,n,n);
  for(const tex of [map,roughnessMap]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.generateMipmaps=true;
    tex.minFilter=T.LinearMipmapLinearFilter;
    tex.magFilter=T.LinearFilter;
    tex.needsUpdate=true;
  }
  return {map,roughnessMap,roughness:.8,metalness:.79};
}

// The atlas quadrants share a single GPU image. A narrow inset keeps adjacent
// finishes out of the mip levels used at normal inspection distance.
export function fixtureFinishes({fixtures,wallIron},patina) {
  const finish = (x,y,fallback,metalness,roughness,bumpScale) => {
    const m = new T.MeshStandardMaterial({color:fallback,metalness,roughness});
    if(fixtures) {
      const tile = fixtures.clone();
      tile.repeat.set(.484,.478);
      tile.offset.set(x*.5+.008,y*.5+.011);
      m.color.setHex(0xffffff);
      m.map=m.bumpMap=tile;
      m.bumpScale=bumpScale;
    }
    return m;
  };
  const iron = new T.MeshStandardMaterial({color:0x313341,metalness:.66,roughness:.54});
  if(wallIron) {
    const plate=wallIron.clone();
    plate.repeat.set(1,1);
    iron.map=iron.bumpMap=plate;
    iron.color.setHex(0x969eb2);
    iron.bumpScale=.016;
  }
  return {
    iron,
    drawer:finish(0,1,0x356968,.34,.5,.012),
    walnut:finish(1,1,0x743c21,.06,.61,.014),
    warning:finish(0,0,0xc37e28,.31,.58,.009),
    engraved:finish(1,0,0xc5873d,.62,.44,.022),
    brass:new T.MeshStandardMaterial({color:0xffbd70,...patina}),
    copper:new T.MeshStandardMaterial({color:0xd27446,...patina})
  };
}
