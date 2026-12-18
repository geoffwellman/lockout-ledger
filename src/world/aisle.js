// Shared by the hardware, light pools, paving shader and dropped appeals.
export const runner = { x:1.52, start:-16.5, length:2, count:37 };
export const barrier = { x:2.55, start:46, span:6.2, count:10 };

export function clearOfFittings(x,z) {
  const i=Math.round((barrier.start-z)/barrier.span);
  const dz=z-(barrier.start-i*barrier.span);
  if(i>=0 && i<barrier.count && Math.hypot(x-barrier.x,dz)<.41) return barrier.x+.42;
  return Math.max(x,runner.x+.28);
}
