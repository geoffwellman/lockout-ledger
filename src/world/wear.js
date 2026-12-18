import * as T from 'three';
import { fittings,randomStream } from './fittings.js';

function paint(w,h,seed,draw){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),randomStream(seed));
  const map=new T.CanvasTexture(canvas);
  map.anisotropy=4;
  return map;
}

// A repeatable drainage mask in glass space. The window shader varies the
// crop by bay and adds condensation where each pane meets its frame.
export function rainTracks(){
  const map=paint(512,768,725,(c,r)=>{
    c.fillStyle='#131313';c.fillRect(0,0,512,768);
    for(let i=0;i<830;i++){
      const x=r()*512,y=r()*768,h=8+r()**3*275,w=.3+r()**4*3;
      for(const offset of [0,-768]){
        const top=y+offset;
        const trail=c.createLinearGradient(0,top,0,top+h);
        trail.addColorStop(0,'#ffffff00');trail.addColorStop(1,'#ffffff80');
        c.strokeStyle=trail;c.lineWidth=w;
        c.beginPath();c.moveTo(x,top);
        for(let j=1;j<=6;j++)c.lineTo(x+Math.sin(j*1.8+i)*w,top+h*j/6);
        c.stroke();
        c.fillStyle='#ffffffac';c.beginPath();c.ellipse(x,top+h,w,w*1.5,0,0,Math.PI*2);c.fill();
      }
    }
    for(let i=0;i<16000;i++){
      c.fillStyle=i%2?'#ffffff52':'#00000065';
      c.fillRect(r()*512,r()*768,1,1+r()*3);
    }
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;
  return map;
}

// Boot imprints are broken up at the toe and heel and fade as the mud
// wears off. All paths share a draw, including the one by the hatch.
export function trackedMud(scene){
  const map=paint(96,192,381,(c,r)=>{
    c.fillStyle='#201610';
    c.beginPath();c.roundRect(12,8,72,105,[44,44,20,20]);c.fill();
    c.beginPath();c.roundRect(16,128,64,55,[9,9,23,23]);c.fill();
    c.globalCompositeOperation='destination-out';
    c.lineWidth=5;c.strokeStyle='#000';
    for(let y=8;y<192;y+=15){
      c.beginPath();c.moveTo(9,y);c.lineTo(48,y+13);c.lineTo(87,y);c.stroke();
    }
    for(let i=0;i<590;i++)c.fillRect(r()*96,r()*192,r()*6,r()*5);
    c.globalCompositeOperation='source-over';
    for(let i=0;i<265;i++)c.fillRect(r()*96,r()*192,1+r()*2,1+r()*3);
  });
  map.colorSpace=T.SRGBColorSpace;
  const geo=new T.PlaneGeometry().rotateX(-Math.PI/2);
  const steps=fittings(scene,geo,new T.MeshBasicMaterial({
    map,transparent:true,opacity:.91,depthWrite:false
  }),false);
  const random=randomStream(285);
  const alpha=[];
  for(const [x,z,yaw,n] of [[-.82,3.4,-.24,6],[.65,-4,.15,6],[-.1,17,.13,7],
    [2.97,4.4,.1,4],[-1.1,37,-.21,7],[.02,55.2,2.83,5],[-2.1,-9.2,-.2,4]]){
    for(let i=0;i<n;i++){
      const s=i%2?1:-1,d=i*.53,a=s*(.105+random()*.035);
      alpha.push(.96-.74*i/n);
      steps(x+a*Math.cos(yaw)-d*Math.sin(yaw),.002,z-d*Math.cos(yaw)-a*Math.sin(yaw),
        .165,1,.346,0,yaw-s*.09,0);
    }
  }
  const mesh=steps.finish();
  const colors=new T.InstancedBufferAttribute(new Float32Array(alpha.length*4),4);
  alpha.forEach((a,i)=>colors.setXYZW(i,1,1,1,a));
  mesh.geometry.setAttribute('color',colors);
  mesh.material.vertexColors=true;
}

// A separate scuffed skin for each drawer front, sampled from the enamel
// tile. Damage is concentrated at the handle sockets and exposed edges.
export function enamelDrawers(scene,drawer){
  if(!drawer.map)return fittings(scene,new T.PlaneGeometry(),drawer,false);
  const src=drawer.map.image,{offset,repeat}=drawer.map;
  const variants=Array.from({length:4},(_,index)=>{
    const map=paint(384,182,29+index,(c,r)=>{
      c.drawImage(src,offset.x*src.width,(1-offset.y-repeat.y)*src.height,
        repeat.x*src.width,repeat.y*src.height,0,0,384,182);
      for(const x of [123,261]){
        const shadow=c.createRadialGradient(x,103,4,x,103,53);
        shadow.addColorStop(0,'#100905ce');shadow.addColorStop(.42,'#89634060');
        shadow.addColorStop(1,'#b7814100');
        c.fillStyle=shadow;c.fillRect(x-53,50,106,106);
      }
      for(let i=0;i<210;i++){
        const edge=i%3===0;
        const x=edge?(r()<.5?0:384):r()*384;
        const y=edge?r()*182:(r()<.5?0:182);
        const size=1+r()**6*10;
        for(let j=0;j<9;j++){
          c.fillStyle=['#281912c0','#886549ab','#acb0a685'][j%3];
          c.fillRect(x+(r()-.5)*size*2,y+(r()-.5)*size*2,r()*6,1+r()*3);
        }
      }
      for(let i=0;i<34;i++){
        c.fillStyle=i%3?'#ac937249':'#070a0b75';
        c.fillRect(114+r()*156,93+r()*37,r()*24,1);
      }
    });
    map.colorSpace=T.SRGBColorSpace;
    const mat=drawer.clone();
    mat.map=mat.bumpMap=map;
    mat.bumpScale=.006;mat.roughness=.64;
    return fittings(scene,new T.PlaneGeometry(),mat,false);
  });
  const pick=randomStream(18);
  const add=(...args)=>variants[Math.floor(pick()*variants.length)](...args);
  add.finish=()=>variants.forEach(part=>part.finish());
  return add;
}

// Long work surface and narrow rolled front edge share the same worn lip.
export function worktop(mobile){
  const map=paint(mobile?1024:2048,mobile?128:256,524,(c,r)=>{
    if(mobile)c.scale(.5,.5);
    const rim=c.createLinearGradient(0,0,0,256);
    for(const [stop,colour] of [[0,'#39251a'],[.15,'#805638'],[.75,'#9b714a'],[.91,'#b89062'],[.98,'#d4b27e'],[1,'#765138']])rim.addColorStop(stop,colour);
    c.fillStyle=rim;c.fillRect(0,0,2048,256);
    for(let i=0;i<6800;i++){
      c.fillStyle=i%2?'#ffedba34':'#26141545';
      c.fillRect(r()*2048,r()*256,1+r()**6*53,1);
    }
    for(let i=0;i<22;i++){
      c.save();c.translate(1024+(i%2?-1:1)*(95+r()*360),66+r()*163);c.rotate(r()-.5);
      c.strokeStyle=c.fillStyle=i%3?'#5313109a':'#1e1323af';c.lineWidth=2;
      c.font='bold 17px monospace';c.strokeRect(-38,-14,76,26);c.fillText('DENIED',-31,5);
      for(let j=0;j<13;j++)c.fillRect(r()*74-37,r()*31-12,r()**3*4,2);
      c.restore();
    }
  });
  map.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.003,metalness:.63,roughness:.54});
  const geo=new T.BoxGeometry(14.2,.14,1.88);
  const {normal,uv}=geo.attributes;
  for(let i=0;i<uv.count;i++)if(normal.getY(i)===0)uv.setY(i,.07+uv.getY(i)*.07);
  return new T.Mesh(geo,material);
}

// The weave follows the skinned mesh UVs. The dark source cloth carries
// the fibres, while hands, paper and the bowl retain their original finish.
export function twill(){
  const map=paint(256,256,111,(c,r)=>{
    c.fillStyle='#808080';c.fillRect(0,0,256,256);
    const image=c.createImageData(256,256);
    for(let y=0;y<256;y++){
      const yarn=r()*30;
      for(let x=0;x<256;x++){
        const warp=(x+2*Math.floor(y/2))%8<4;
        const v=Math.floor((warp?138:46)+yarn+r()*58);
        image.data.set([v,v,v,255],(y*256+x)*4);
      }
    }
    c.putImageData(image,0,0);
    for(let i=0;i<1300;i++){
      c.fillStyle=i%2?'#08081066':'#efead396';
      c.fillRect(r()*256,r()*256,1+r()*4,1);
    }
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;
  return map;
}

// Four outfits over one scanned figure. Each is a coat, a shoulder cape
// with its hood, and a trim colour for braid, cuffs and belt stitching.
// The values multiply the dark source cloth, so they run well above one.
export const outfits=[
  [0xc49a6c,2.7, 0x8a3a33,2.8, 0xe2b45c], // The auditor: tobacco coat, oxblood cape
  [0x8fb9e0,2.6, 0x4d5c86,2.6, 0x58d8c6], // The night shift: slate coat, navy cape
  [0xd9976d,2.6, 0x70773f,2.7, 0xf2a22e], // The engineer: rust canvas, olive cape
  [0x8fd2ae,2.5, 0x7b4a72,2.8, 0xeadfc2]  // The archivist: bottle green, plum cape
].map(([coat,a,cape,b,trim])=>({
  coat:{value:new T.Color(coat).multiplyScalar(a)},
  cape:{value:new T.Color(cape).multiplyScalar(b)},
  trim:{value:new T.Color(trim).multiplyScalar(2.9)}
}));

export function dressDeveloper(shader,texture,outfit=outfits[0]){
  shader.uniforms.twill={value:texture};
  shader.uniforms.coat=outfit.coat;
  shader.uniforms.cape=outfit.cape;
  shader.uniforms.trim=outfit.trim;
  shader.vertexShader='varying vec3 rest;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    rest=position;
  `);
  shader.fragmentShader='uniform sampler2D twill; uniform vec3 coat,cape,trim; varying vec3 rest;\nfloat brassware;\n'+shader.fragmentShader.replace(
    '#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    brassware=0.;
    #ifdef USE_MAP
      // Only the dark, neutral cloth takes the dye. Skin, the bowl and the
      // paper keep the colours they were scanned with.
      vec3 scan=diffuseColor.rgb;
      float fabric=1.-smoothstep(.07,.17,max(scan.r,max(scan.g,scan.b)));
      fabric*=1.-smoothstep(.012,.035,scan.r-scan.b);
      float thread=texture2D(twill,vMapUv*8.).r-.5;
      float nap=texture2D(twill,vMapUv*.94).r-.5;
      float boot=1.-smoothstep(-.84,-.75,rest.y);
      float sole=1.-smoothstep(-.978,-.952,rest.y);
      // Garment zones in the bind pose. The figure faces +X with the bowl
      // held out, so the forearms leave the cape below shoulder height.
      float capeLine=rest.y+.016*sin(atan(rest.z,rest.x)*9.)-.265;
      float sleeve=smoothstep(.19,.25,rest.x)*(1.-smoothstep(.4,.47,rest.y));
      float mantle=smoothstep(0.,.02,capeLine)*(1.-sleeve);
      float belt=(1.-smoothstep(.02,.027,abs(rest.y-.07)))*(1.-mantle)*(1.-sleeve);
      float cuff=(1.-smoothstep(.012,.02,abs(rest.x-.275)))*smoothstep(.17,.2,rest.y)*(1.-smoothstep(.42,.45,rest.y));
      float braid=max((1.-smoothstep(.004,.014,abs(capeLine)))*(1.-sleeve),cuff);
      vec2 stud=vec2(rest.z,mod(rest.y+.02,.115)-.0575);
      float front=step(0.,rest.x)*(1.-mantle)*(1.-sleeve);
      brassware=(1.-smoothstep(.009,.013,length(stud)))*front*step(-.62,rest.y)*(1.-belt);
      brassware=max(brassware,belt*front*(1.-smoothstep(.03,.036,abs(rest.z))))*fabric;
      vec3 dye=mix(coat,cape,mantle);
      dye=mix(dye,vec3(1.5,.82,.5),belt);
      dye=mix(dye,trim,.85*braid);
      diffuseColor.rgb=mix(scan,scan*dye,fabric*(1.-boot));
      // The scan leaves the boots a pale grey. Tan them as worn leather.
      diffuseColor.rgb=mix(diffuseColor.rgb,scan*vec3(.92,.6,.4),boot);
      // Wear the raised trouser hems and the binding on the coat opening.
      float hem=abs(rest.y+.78);
      float piping=min(hem,abs(abs(rest.x)-.041)+max(0.,abs(rest.y-.19)-.27));
      float seam=(1.-smoothstep(.002,.008,piping))*(.72+.28*sin(rest.y*460.));
      float grit=smoothstep(-.31,.24,thread+nap)*boot;
      diffuseColor.rgb*=1.+fabric*(thread*.63+nap*.25+.58*seam);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.071,.042,.022),grit*.56);
      diffuseColor.rgb*=1.-.67*sole;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.83,.52,.19),brassware);
      roughnessFactor=mix(roughnessFactor,.87+.16*thread-.22*boot-.3*belt,fabric);
      roughnessFactor=mix(roughnessFactor,.34,brassware);
    #endif
    `).replace('#include <metalnessmap_fragment>',`
    #include <metalnessmap_fragment>
    metalnessFactor=mix(metalnessFactor,1.,brassware);
    `).replace('#include <opaque_fragment>',`
    #ifdef USE_MAP
      // Cloth fibres catch the high side light at grazing angles. Keep
      // the mask in material space so the rim follows the animated coat.
      float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float edgeNap=grazing*grazing*fabric*(1.-boot)*(.9+.24*nap);
      vec3 sideLight=vec3(.17,.34,.46)*max(0.,dot(wn,vec3(.76,.52,-.38)));
      sideLight+=vec3(.49,.26,.094)*max(0.,dot(wn,vec3(-.78,.55,-.29)));
      outgoingLight+=sideLight*edgeNap*.51;
    #endif
    #include <opaque_fragment>
    `);
}
