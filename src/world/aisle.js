// Shared by the hardware, light pools, paving shader and dropped appeals.
export const runner = { x:1.52, start:-16.5, length:2, count:37 };
export const barrier = { x:2.55, start:46, span:6.2, count:10 };

export function clearOfFittings(x,z) {
  const i=Math.round((barrier.start-z)/barrier.span);
  const dz=z-(barrier.start-i*barrier.span);
  if(i>=0 && i<barrier.count && Math.hypot(x-barrier.x,dz)<.41) return barrier.x+.42;
  return Math.max(x,runner.x+.28);
}

// Slide around the closest brass post. Give a head-on approach a small
// tangent toward the open aisle, so automatic walking cannot stall there.
export function skirtPost(p,wish,travel){
  const i=Math.round((barrier.start-p.z)/barrier.span);
  if(i<0||i>=barrier.count)return;
  // At the exact centre Math.sign(0) projects a phantom post into the aisle.
  const x=p.x<0 ? -barrier.x : barrier.x,z=barrier.start-i*barrier.span;
  let dx=p.x-x,dz=p.z-z;
  const radius=.354;
  if(dx*dx+dz*dz>=radius*radius)return;
  if(travel>0 && Math.abs(dx*wish.z-dz*wish.x)<.047){
    const bias=Math.min(.074,travel*.64);
    if(Math.abs(wish.x)>Math.abs(wish.z))dz+=bias;
    else dx-=Math.sign(x)*bias;
  }
  const length=Math.hypot(dx,dz);
  p.x=x+(length?dx/length:-Math.sign(x))*radius;
  p.z=z+(length?dz/length:0)*radius;
}
