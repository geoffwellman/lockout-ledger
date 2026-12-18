import * as T from 'three';

// One folded paper file. Each visible tab corresponds to a real pickup in
// the same order and colour as the three shard models in the hall.
export function evidenceFile(forearm){
  const folder=new T.Group();
  folder.name='Exhibits';
  folder.position.set(.188,-.322,.022);
  folder.rotation.set(.08,-.25,.54,'ZXY');
  forearm.add(folder);
  const c=document.createElement('canvas');
  c.width=384;c.height=512;
  const g=c.getContext('2d');
  g.fillStyle='#c8ac76';g.fillRect(0,0,384,512);
  g.fillStyle='#9c7746';g.fillRect(0,0,14,512);
  g.fillStyle='#262329';
  g.font='bold 28px monospace';g.fillText('APPEAL RECORD',36,86);
  g.fillRect(36,101,306,7);
  g.font='900 138px Arial';g.fillText('403',36,230);
  for(let i=0;i<5;i++)g.fillRect(38,262+18*i,300-i%3*37,7);
  g.fillStyle='#8f1d13';
  g.rotate(-.13);g.fillRect(-16,400,295,60);
  g.fillStyle='#ffe6af';g.font='bold 42px monospace';g.fillText('EVIDENCE',6,446);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  function box(parent,w,h,d,colour,x,y,z){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:colour,roughness:.89}));
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  const cover=box(folder,.029,.288,.216,0xffffff,.021,-.089,0);
  cover.material.map=map;
  const tabs=[0xffb120,0x23bcf2,0x34e69c].map((color,i)=>{
    const leaf=box(folder,.003,.265,.205,0xfff1ce,.016+i*.004,-.058-i*.004,.008);
    const tab=box(leaf,.007,.034,.058,color,0,.136,-.068+i*.069);
    tab.material.emissive.setHex(color).multiplyScalar(.24);
    return leaf;
  });
  return (bits,weight,flutter)=>{
    folder.visible=weight>.01 && bits!==0;
    if(!folder.visible)return;
    folder.scale.setScalar(weight);
    for(let i=0;i<tabs.length;i++){
      tabs[i].visible=!!(bits & (1<<i));
      tabs[i].rotation.x=.034*(i-1)+flutter*(.039+.02*i);
    }
  };
}
