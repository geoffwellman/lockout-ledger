import * as T from 'three';

// Carry the running bond around all four corners. One tile contains four
// stretchers and twelve courses. An integer repeat closes the hidden seam.
export function brickPier(width,height,depth){
  const geometry=new T.BoxGeometry(width,height,depth);
  const {uv,normal}=geometry.attributes;
  const perimeter=2*(width+depth);
  const tiles=Math.round(perimeter/1.12);
  for(let i=0;i<uv.count;i++){
    const nx=normal.getX(i), nz=normal.getZ(i);
    if(!nx && !nz) continue;
    const offset=nz>0 ? 0 : nx>0 ? width : nz<0 ? width+depth : 2*width+depth;
    const u=(offset+uv.getX(i)*(nx ? depth : width))*tiles/perimeter;
    uv.setXY(i,u,uv.getY(i)*height/1.12);
  }
  return geometry;
}

export function masonry(map){
  if(!map)return new T.MeshStandardMaterial({color:0x794739,roughness:.94});
  // Mortar is paler than fired clay. Make the low-chroma lime joints recessed
  // while retaining the finer granular texture on the faces of the bricks.
  const canvas=document.createElement('canvas');
  canvas.width=map.image.width;
  canvas.height=map.image.height;
  const c=canvas.getContext('2d');
  c.drawImage(map.image,0,0);
  const pixels=c.getImageData(0,0,canvas.width,canvas.height);
  const data=pixels.data;
  for(let i=0;i<data.length;i+=4){
    const red=data[i],green=data[i+1],blue=data[i+2];
    const lime=T.MathUtils.smoothstep(green,99,157)*(1-T.MathUtils.smoothstep(red-blue,51,96));
    data[i]=data[i+1]=data[i+2]=130+green*.26-112*lime;
  }
  c.putImageData(pixels,0,0);
  const bumpMap=new T.CanvasTexture(canvas);
  bumpMap.wrapS=bumpMap.wrapT=T.RepeatWrapping;
  bumpMap.anisotropy=4;
  return new T.MeshStandardMaterial({
    map,bumpMap,bumpScale:.021,roughness:.94,metalness:0,
    emissiveMap:map,emissive:0xffffff,emissiveIntensity:.12
  });
}
