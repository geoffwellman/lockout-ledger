import * as T from 'three';
import {randomStream} from './fittings.js';

// The door is against the end wall. Paint the distant works at dawn on
// the far side, with a vanishing point at the walker's eye height.
export function daybreak(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d'),rnd=randomStream(20403);
  const sky=c.createLinearGradient(0,0,0,846);
  for(const [at,col] of [[0,'#17405e'],[.52,'#87bcc6'],[.81,'#f3b681'],[1,'#ffdaa0']])sky.addColorStop(at,col);
  c.fillStyle=sky;c.fillRect(0,0,1024,1024);
  c.fillStyle='#fff4cf';c.beginPath();c.ellipse(531,695,66,105,0,0,Math.PI*2);c.fill();
  for(let layer=0;layer<4;layer++){
    const ink=['#bd8e78','#905e54','#464956','#1a2837'][layer];
    const width=19+layer*13;
    for(let x=-10;x<1024;x+=width*(.58+rnd()*.72)){
      const edge=Math.abs(x+width*.5-512)/512;
      if(edge<.13+.16*layer)continue;
      const y=798-(.21+rnd()*.79)*(134+layer*183)*edge;
      c.fillStyle=ink;
      c.fillRect(x,y,width,870-y);
      c.fillRect(x+width*.14,y-12,width*.66,16);
      c.fillRect(x+width*.44,y-67,2,70);
      c.fillRect(x+width*.39,y-37,width*.14,46);
      for(let row=y+8;row<837;row+=10){
        if(rnd()<.46)continue;
        c.fillStyle=rnd()<.45?'#ffbd75':'#91dbe5';
        for(let col=x+5;col<x+width-6;col+=8)if(rnd()<.43)c.fillRect(col,row,4,2);
      }
    }
  }
  c.strokeStyle='#253343';c.lineWidth=2;
  for(let i=0;i<6;i++){
    c.beginPath();c.moveTo(0,167+i*28);c.quadraticCurveTo(390,617+i*11,1024,210+i*23);c.stroke();
  }
  const mist=c.createLinearGradient(0,587,0,842);
  mist.addColorStop(0,'#ffdb9300');mist.addColorStop(1,'#ffdc95ee');
  c.fillStyle=mist;c.fillRect(0,587,1024,260);
  const road=c.createLinearGradient(0,843,0,1024);
  road.addColorStop(0,'#ffc984');road.addColorStop(1,'#244051');
  c.fillStyle=road;c.fillRect(0,843,1024,181);
  for(let i=-10;i<=10;i++){
    c.beginPath();c.moveTo(512,843);c.lineTo(512+i*124,1024);c.stroke();
  }
  c.fillStyle='#4b3939';
  for(let y=850;y<1024;y+=(y-843)*.55)c.fillRect(0,y,1024,2);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const passage=new T.Mesh(new T.PlaneGeometry(6.94,7.15),
    new T.MeshBasicMaterial({map,fog:false}));
  passage.position.set(0,3.57,.05);
  passage.visible=false;
  return passage;
}
