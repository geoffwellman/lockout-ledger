// Diffuse floor bounce, sampled a metre above the paving. Bake the western
// glazing and the furnace patches into a small linear RGB irradiance map.
import sharp from 'sharp';
const width=72,height=368;
const rgb=Buffer.alloc(width*height*3);
const centres=Array.from({length:13},(_,i)=>-22+6.5*i);
const patches=[];
for(let x=-8;x<=8;x+=.5)for(let z=-27;z<64;z+=.5){
  const hit=z+.55*(x+8.33),h=.96*(x+8.33);
  const bay=Math.floor((hit+22)/6.5);
  const light=[.13,.13,.31,1,.24,1,.075,1,.075,1,.075,1,.79][bay]??0;
  const dx=Math.abs(hit+22-6.5*bay-3.25);
  if(dx<2.35 && h>5.78 && h<10+Math.sqrt(5.55-dx*dx)){
    patches.push([x,z,.52*light,.38*light,.23*light]);
  }
  for(const centre of centres){
    if(Math.abs(x)>5.5 && Math.abs(z-centre-3.25)<2.25)
      patches.push([x,z,.048,.14,.29]);
  }
  if(Math.abs(x)>6.5 && [-3.5,16,35.5].some(c=>Math.abs(z-c)<.8))
    patches.push([x,z,.94,.21,.026]);
}
for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const x=(i+.5)/4-9,z=(j+.5)/4-28;
  const sum=[0,0,0];
  for(const [u,v,r,g,b] of patches){
    const d=(x-u)**2+(z-v)**2+1;
    if(d>65)continue;
    const f=.25/(Math.PI*d*d);
    sum[0]+=r*f;sum[1]+=g*f;sum[2]+=b*f;
  }
  for(let c=0;c<3;c++)rgb[(j*width+i)*3+c]=Math.min(255,Math.round(510*sum[c]));
}
await sharp(rgb,{raw:{width,height,channels:3}}).png().toFile('src/world/bounce.png');
