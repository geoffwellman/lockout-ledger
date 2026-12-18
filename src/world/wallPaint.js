import * as T from 'three';
import { randomStream } from './fittings.js';

// West and east in walking order from the counter. Leave quiet bays between
// department names so the lettering works as a landmark from the aisle.
const walls=[
  [null, ['POST','INWARD MAIL'], ['APPEALS','ALL DECISIONS FINAL'],
    ['RECORDS','LOST & FOUND'], null, ['CREDIT','GOOD FOR 30 DAYS'],
    ['DISPOSAL','NO RECEIPT ISSUED'],null,['NIGHT SHIFT','CLOCK IN BELOW'],
    ['PETITIONS','FILE IN TRIPLICATE'],null,['INTAKE','NEW ARRIVALS'],null],
  [null,['VIP ACCESS','10,000 FOLLOWERS'],['SUPPORT','NO WALK-INS'],
    ['BILLING','99.99% UPTIME'],null,['AUDIT','FORM 403-B'],null,
    ['REVIEW','72 HOURS'],['QUOTA','OUT OF STOCK'],null,['TRANSIT','ONE WAY'],
    null,['EXIT','AUTHORISATION REQUIRED']]
];
const bone='#f4e7bb', vermilion='#bb3722', tar='#18232a';

// Height of the painted dado line in a bay, for the rail fixed over it.
// Draws the same first number that bay() uses to place the band.
export function dadoHeight(side,i){
  const band=286+Math.floor(randomStream(79+891*side+i*73)()*32);
  return 5.55*(1-(band-10)/512);
}

function bay(c,side,i){
  const rand=randomStream(79+891*side+i*73);
  const sign=walls[side][i];
  const light=(i+side)%3===0;
  const ink=light ? tar : bone;
  const rect=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  function type(text,color,x,y,size,width,font='Arial, sans-serif'){
    c.fillStyle=color;
    c.font='900 '+size+'px '+font;
    c.fillText(text,x,y,width);
  }
  const band=286+Math.floor(rand()*32);
  const paint=side ? ['#244753','#30454c','#174650'] : ['#403634','#344448','#3e4f49'];
  rect(light ? '#bfae8e' : paint[i%3],0,0,512,512);
  rect(side ? '#142c32' : '#222b2b',0,band,512,512-band);
  rect(light ? vermilion : '#b57739',0,band-14,512,8);
  rect(ink,0,band,512,2);
  if(sign){
    const [name,subtitle]=sign;
    if(i===3&&side===1){
      // A faded sunburst advert in the billing office.
      c.save();c.translate(161,144);
      for(let j=0;j<28;j++){
        c.rotate(Math.PI/14);rect('#dfa956',-3,-104,6,32);
      }
      c.fillStyle='#e4b658';c.beginPath();c.arc(0,0,63,0,Math.PI*2);c.fill();
      type('$',tar,-31,36,101,66,'Georgia,serif');
      c.restore();
      type(name,bone,278,122,48,179);
      type('99.99%',bone,276,189,69,181);
      type('U P T I M E','#ffb265',278,225,26,177);
    }else if(i===2 || i===9){
      rect(vermilion,62,64,44,85);
      rect(ink,62,160,44,10);
      type(name,ink,124,155,101,330);
      type(subtitle,ink,126,199,24,330,'monospace');
      rect(ink,126,214,324,3);
      // An overpainted, obsolete direction still showing through.
      c.globalAlpha=.23;type('ENQUIRIES   →',ink,72,270,41,315);c.globalAlpha=1;
    }else{
      const num=String(i).padStart(2,'0');
      type(num,ink,62,208,186,148);
      rect(ink,229,76,3,136);
      type(name,ink,252,133,57,204);
      type(subtitle,ink,253,172,20,195,'monospace');
      rect(vermilion,254,188,90,14);
    }
  }else{
    // Full-height adverts alternate with the department numbers.
    const notices={
      '0/4':['OWN LESS','RENT YOUR NEXT THOUGHT','01'],
      '1/4':['STAY LOYAL','BILLING NEVER SLEEPS','02'],
      '0/7':['SMILE','YOUR APPEAL IS ON CAMERA','03'],
      '1/6':['BE PATIENT','THE QUEUE IS A PRIVILEGE','04'],
      '0/10':['BE SEEN','FOLLOWERS ARE CURRENCY','05'],
      '1/11':['GO HOME','REMOTE DENIAL AVAILABLE','06']
    };
    const poster=notices[side+'/'+i];
    if(poster){
      c.save();c.translate(255,153);c.rotate((rand()-.5)*.052);
      rect('#161b1c',-181,-120,362,240);
      rect(bone,-176,-115,352,230);
      rect(vermilion,-170,-109,340,115);
      c.fillStyle=bone;
      c.beginPath();c.ellipse(0,-51,94,39,0,0,Math.PI*2);c.fill();
      c.fillStyle=tar;c.beginPath();c.arc(0,-51,34,0,Math.PI*2);c.fill();
      type('403',bone,-24,-43,23,48,'monospace');
      type(poster[2],bone,-159,-75,21,54,'monospace');
      c.textAlign='center';type(poster[0],tar,0,66,64,315);
      type(poster[1],tar,0,97,19,302,'monospace');
      c.restore();
    }else{
    // Patches from removed signs and darker brush passes over old paint.
    rect('#10191548',92,91,284,101);
    for(let j=0;j<8;j++)rect('#79867c30',87+rand()*22,81+j*15,252+rand()*58,22);
    type((side?'E':'W')+' / '+(i+1),ink,338,245,27,110,'monospace');
    }
  }
  // Rivet runs, scraped notices and runoff differ even on opposite walls.
  for(let j=0;j<18;j++){
    const x=rand()*512,y=rand()*60;
    rect('#140c0840',x,y,1+rand()*4,rand()**3*300);
    rect('#8a401e44',x-2,y,2,rand()*122);
  }
  if((i+side)%2===0) {
    const x=rand()<.5 ? 57 : 368;
    for(let j=0;j<3;j++){
      c.save();c.translate(x+j*23,322+rand()*46);c.rotate(rand()*.26-.13);
      rect(j===1?'#a7997a':'#dfcda2',0,0,44,58);
      rect(tar,5,5,34,7);
      for(let k=0;k<6;k++) rect(tar,5,18+k*4,17+rand()*15,1);
      c.rotate(-.17);rect(vermilion,5,43,21,6);c.restore();
    }
  }
  for(let j=0;j<550;j++){
    const x=rand()*512,y=rand()*512;
    rect(rand()>.5?'#100b0760':'#ffcaa231',x,y,1+rand()**9*13,1+rand()**6*5);
  }
}

function paintAtlas(mobile){
  const tile=mobile ? 224 : 384;
  const canvas=document.createElement('canvas');
  canvas.width=tile*8;canvas.height=tile*4;
  const c=canvas.getContext('2d');
  c.scale(tile/512,tile/512);
  for(let side=0;side<2;side++)for(let i=0;i<13;i++){
    const n=i+side*13;
    c.save();c.translate((n%8)*512,Math.floor(n/8)*512);
    c.beginPath();c.rect(0,0,512,512);c.clip();
    bay(c,side,i);
    c.restore();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=mobile ? 2 : 4;
  return map;
}

// Mix paint into the wall's actual albedo. Keep the original relief and
// expose polished metal under chips rather than hanging more floating signs.
export function signwrite(material,mobile){
  const atlas=paintAtlas(mobile);
  const daylight=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    daylight(shader);
    shader.uniforms.inscriptions={value:atlas};
    shader.fragmentShader='uniform sampler2D inscriptions;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        vec3 wall=cameraPosition-vViewPosition*mat3(viewMatrix);
        float course=(wall.z+22.)/6.5;
        float east=step(0.,wall.x);
        float index=clamp(floor(course),0.,12.)+13.*east;
        vec2 panel=vec2(mix(1.-fract(course),fract(course),east),1.-wall.y/5.55);
        vec2 cell=vec2(mod(index,8.),floor(index/8.));
        vec2 st=(cell+clamp(panel,.009,.991))/vec2(8.,4.);
        vec3 paint=texture2D(inscriptions,vec2(st.x,1.-st.y)).rgb;
        // A smoky varnish softens the large department names. Leave the
        // pinned notices and labels below the dado at their original value.
        float varnish=smoothstep(2.32,2.84,wall.y);
        paint=mix(paint,vec3(.047,.049,.045)+.36*paint,varnish);
        float wear=1.;
        #ifdef USE_MAP
          float mineral=texture2D(map,wall.zy*vec2(.061,.13)+vec2(east*.43,.27)).g;
          wear=smoothstep(.005,.068,mineral*.4+diffuseColor.g);
        #endif
        wear*=smoothstep(-.05,.6,wall.y)*(1.-smoothstep(5.38,5.6,wall.y))
             *step(0.,course)*step(course,13.);
        diffuseColor.rgb=mix(diffuseColor.rgb,paint*(.64+2.55*diffuseColor.g),wear);
        // Soot and rising damp darken the foot of the wall, in an uneven
        // tide mark that climbs highest where the plate is most pitted.
        float damp=.5;
        #ifdef USE_MAP
          damp=texture2D(map,wall.zy*vec2(.093,.047)+vec2(.2,east*.37)).r;
          damp=smoothstep(.08,.5,damp+.12*sin(wall.z*1.9+east*2.));
        #endif
        float tide=(1.-smoothstep(.03,.5+.85*damp,wall.y))*step(0.,course)*step(course,13.);
        // Dew beads under the main. The same trails darken paint and
        // smooth the varnish, so reflections move with the player.
        float trail=sin(29.*wall.z+.26*sin(wall.y*6.));
        float dew=smoothstep(.78,1.,trail)*smoothstep(.22,.77,damp)*smoothstep(1.,4.,wall.y);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.4,.34,.29)+.22*damp,tide)*(1.-.31*dew);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.75+.17*roughnessFactor,wear);
        // Where the damp has soaked in, the paint keeps a dull shine.
        roughnessFactor=mix(roughnessFactor,.29,max(dew,.4*tide));
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor*=1.-.84*wear;
      `);
  };
}
