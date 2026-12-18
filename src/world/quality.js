import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// EffectComposer resizes every pass. Scale here so it never resizes the
// entire bloom chain to full resolution just to shrink it again.
export class HallBloomPass extends UnrealBloomPass {
  setSize(width,height) {
    super.setSize(Math.max(1,Math.round(width*.64)),Math.max(1,Math.round(height*.64)));
  }
}

// Cap the total pixels as well as device scale. This avoids allocating two
// full Retina HDR buffers, two depth textures and a bloom chain on large screens.
export class HallQuality {
  constructor(world) {
    this.world=world;
    this.scale=1;
    this.mode='auto';
    this.reset();
  }

  reset(){
    this.frames=0;
    this.elapsed=0;
    this.fast=0;
    this.slow=0;
  }

  select(mode) {
    this.mode=mode;
    this.scale=1;
    this.reset();
    this.resize();
  }

  resize(){
    const {renderer,composer,bloomPass,air,camera,mobile}=this.world;
    const width=innerWidth,height=innerHeight;
    const low=this.mode==='low';
    const high=this.mode==='high';
    const budget=low?840000:high?3650000:mobile?1050000:2400000;
    const maxRatio=low?1:high?2:mobile?1.25:1.6;
    const dpr=Math.min(devicePixelRatio,maxRatio,Math.sqrt(budget/(width*height)))*this.scale;
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(width,height,dpr);
    const w=renderer.domElement.width,h=renderer.domElement.height;
    composer.setSize(w,h);
    bloomPass.enabled=!low && (high || this.scale>.7);
    air.enabled=!low;
  }

  frame(seconds){
    // Never reallocate the HDR, depth and bloom buffers during the stamp.
    if(this.mode!=='auto'||seconds>.25||document.hidden||this.world.cinematic)return;
    this.frames++;
    this.elapsed+=seconds;
    if(this.elapsed<1.8)return;
    const fps=this.frames/this.elapsed;
    this.frames=this.elapsed=0;
    this.slow=fps<34?this.slow+1:0;
    this.fast=fps>54?this.fast+1:0;
    if(this.slow>=2&&this.scale>.65)this.scale=Math.max(.65,this.scale-.175);
    else if(this.fast>=4&&this.scale<1)this.scale=Math.min(1,this.scale+.175);
    else return;
    this.reset();
    this.resize();
  }
}
