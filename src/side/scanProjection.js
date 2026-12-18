import * as T from 'three';

// The same lens projects onto the vault, the aisle and the dust between them.
// Coordinates are metres in the plane of each surface. Keep depth testing so
// the player occludes the projected light, even when backing out of the beam.
export function scanProjection(mount,color){
  const uniforms={
    tint:{value:color}, clock:{value:0}, mode:{value:0},
    feet:{value:0}, impact:{value:0}
  };
  function projection(geometry,fragment){
    const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      side:T.DoubleSide,uniforms,
      vertexShader:`
        varying vec2 p;
        void main(){
          p=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 p;
        uniform vec3 tint;
        uniform float clock, mode, feet, impact;
        float line(float d,float w){
          float aa=max(fwidth(d),.004);
          return 1.-smoothstep(w-aa*.55,w+aa*.55,abs(d));
        }
        float glow(float d,float decay){return exp(-abs(d)*decay);}
        void main(){
          ${fragment}
          gl_FragColor=vec4(tint*light,1.);
        }`
    }));
    mesh.material.forceSinglePass=true;
    mount.add(mesh);
    return mesh;
  }
  // Luminous contacts just inside the brass bezel.
  const dial=projection(new T.RingGeometry(1.22,3.62,128),`
    float r=length(p);
    float a=atan(p.x,p.y)*5.092958;
    float segment=abs(fract(a)-.5);
    float contacts=line(r-2.965,.048)*(1.-smoothstep(.29,.42,segment));
    float energy=mode<.5 ? .48+.26*cos(a*.785-clock*3.) : mode<1.5 ? .91 : 1.24;
    float light=energy*(contacts+.21*glow(r-2.965,8.));
    light+=.38*glow(r-1.35,7.)+.26*glow(r-1.35,2.);
    if(mode>2.5)light+=.72*glow(r-1.41-impact*1.87,6.);
  `);
  dial.position.z=.11;

  const aisle=projection(new T.PlaneGeometry(5.8,11),`
    float x=abs(p.x), y=p.y-feet;
    float fade=smoothstep(-5.5,-4.1,p.y)*(1.-smoothstep(4.,5.48,p.y));
    float path=glow(x-1.,8.);
    float light=.067*path;
    if(mode<.5){
      // Light the brass rails in pairs of forward-pointing chevrons.
      float stepY=abs(fract((p.y+.88*abs(x-1.32))*.87)-.5);
      float wave=.61+.32*cos(3.1*p.y-clock*4.);
      light+=wave*line(stepY,.093)*line(x-1.32,.258);
      light+=.22*line(x-1.,.023)+.092*glow(x-1.32,4.);
    }else if(mode<1.5){
      light+=.62*line(x-1.,.032);
      light+=line(abs(y-.9)-.23,.088)*(1.-smoothstep(1.48,1.61,x));
    }else{
      float r=length(vec2(x,y));
      float ring=mode>2.5 ? .88 : 1.22+.055*sin(clock*6.);
      light+=.77*line(r-ring,.041)+.24*glow(r-ring,8.);
      light+=.27*line(r-ring-.17,.018)+.12*glow(r,1.);
      float stop=abs(y-.65);
      light+=line(stop,.062)*(1.-smoothstep(1.9,2.01,x));
      light+=.14*glow(stop,7.)*(1.-smoothstep(1.95,2.26,x));
      if(mode>2.5){
        light+=1.65*line(abs(y)-x,.086)*(1.-smoothstep(1.1,1.52,x));
        light+=1.1*glow(r-.7-2.*impact,8.)*(1.-impact);
      }
    }
    light*=fade;
  `);
  aisle.position.set(0,-2.955,5.6);
  aisle.rotation.x=-Math.PI/2;

  // A tapered fan of shafts with bright edges converging on the pupil.
  const beam=projection(new T.PlaneGeometry(2,1).translate(0,-.5,0),`
    float t=-p.y;
    float x=abs(p.x)/(.09+t*.91);
    float light=.145*glow(x,2.)+.11*glow(x-.76,11.)+.033*glow(x-.45,26.);
    light+=.44*line(x-.76,.009)*smoothstep(.1,.5,t);
    light+=.16*glow(t-.14,7.)*glow(x,1.5);
    light*=smoothstep(.018,.15,t)*(1.-smoothstep(.8,1.,x));
    if(mode>2.5)light*=1.8;
  `);
  let hitTime=0;
  function update(state,beat,reduced,depth,caught){
    if(!caught || uniforms.mode.value!==3)hitTime=beat;
    uniforms.mode.value=caught ? 3 : state==='STOP' ? 2 : state==='WAIT' ? 1 : 0;
    uniforms.clock.value=reduced ? 0 : beat;
    uniforms.impact.value=reduced ? 1 : Math.min(1,(beat-hitTime)*1.6);
    uniforms.feet.value=aisle.position.z-depth;
    beam.visible=state==='STOP';
  }
  return {beam,update};
}
