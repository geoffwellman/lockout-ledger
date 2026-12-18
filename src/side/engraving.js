import * as T from 'three';
import {randomStream} from '../world/foundry.js';

function surface(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d');
}
function finish(ctx){
  const map=new T.CanvasTexture(ctx.canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return map;
}
function line(ctx,x,y,w,h,color){
  ctx.fillStyle=color;
  ctx.fillRect(x,y,w,h);
}

// Fine engraving on the brass chapter ring. Draw lettering glyph by glyph
// so that each character stands perpendicular to the dial.
export function chapterRing(iron){
  const ctx=surface(1024,1024);
  ctx.translate(512,512);
  const gold='#edc582';
  const shade=ctx.createRadialGradient(0,0,32,0,0,512);
  for(const [r,col] of [[0,'#0e191e'],[.54,'#283c40'],[.59,'#0d1722'],[.76,'#0e2b30'],[.95,'#152631'],[1,'#050d13']])shade.addColorStop(r,col);
  line(ctx,-512,-512,1024,1024,shade);
  if(iron){
    ctx.save();
    ctx.globalCompositeOperation='overlay';
    ctx.globalAlpha=.51;
    ctx.drawImage(iron,-512,-512,1024,1024);
    ctx.restore();
  }
  for(let i=0;i<180;i++){
    ctx.rotate(Math.PI/90);
    line(ctx,-1,-508,2,i%5?15:26,gold);
    line(ctx,-1,-357,2,82,i%5?'#93663c':gold);
  }
  for(const r of [260,270,352,361,365,471,476,485,504]){
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);
    ctx.strokeStyle=gold;ctx.lineWidth=3;ctx.stroke();
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle=gold;ctx.font='bold 57px Georgia';
  for(const [word,side] of [['AUTOMATED REVIEW',1],['NO HUMAN CONTACT',-1]]){
    [...word].forEach((letter,i)=>{
      ctx.save();ctx.rotate(.133*side*(i-(word.length-1)/2));
      ctx.fillText(letter,0,-418*side);ctx.restore();
    });
  }
  for(const side of [-1,1])ctx.fillText('✦',side*420,0);
  return finish(ctx);
}

export function doorNumber(iron){
  const c=surface(512,512);
  const paint=c.createRadialGradient(233,161,23,256,256,255);
  paint.addColorStop(0,'#9d3d2a');paint.addColorStop(.7,'#601d25');paint.addColorStop(1,'#230f1a');
  line(c,0,0,512,512,paint);
  c.translate(256,256);
  c.strokeStyle='#f1b767';
  for(const r of [196,208,246]){
    c.lineWidth=r===208?7:3;
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
  }
  c.save();
  for(let i=0;i<60;i++){
    c.rotate(Math.PI/30);
    line(c,-3,219,6,i%5?10:19,'#f9c475');
  }
  c.restore();
  c.textAlign='center';c.fillStyle='#ffdfa4';
  c.font='bold 38px Georgia';c.fillText('DOOR',0,-99);
  c.font='bold 198px Georgia';c.fillText('404',0,68,355);
  c.font='bold 29px monospace';c.fillText('NOT FOUND',0,132);
  if(iron){
    c.globalAlpha=.43;c.globalCompositeOperation='overlay';
    c.drawImage(iron,10,10,iron.width*.31,iron.height*.31,-256,-256,512,512);
  }
  return finish(c);
}

export function contract(){
  const c=surface(1024,1216),rand=randomStream(451);
  const shade=c.createRadialGradient(514,495,130,512,610,780);
  shade.addColorStop(0,'#ffedc5');shade.addColorStop(.73,'#eec98c');shade.addColorStop(1,'#b37d49');
  line(c,0,0,1024,1216,shade);
  for(let i=0;i<37000;i++)line(c,rand()*1024,rand()*1216,1+rand()*4,1+rand()*2,rand()<.7?'#7a310c15':'#fffad72b');
  c.strokeStyle='#713717';
  for(const edge of [20,34,43,65]){
    c.lineWidth=edge===34?8:2;
    c.strokeRect(edge,edge,1024-edge*2,1216-edge*2);
  }
  for(const x of [86,938])for(const y of [86,1130]){
    c.save();c.translate(x,y);
    for(let i=0;i<16;i++){
      c.rotate(Math.PI/8);c.beginPath();c.ellipse(0,0,51,14,0,0,Math.PI*2);c.stroke();
    }
    c.restore();
  }
  c.textAlign='center';
  c.fillStyle='#522311';
  c.font='bold 27px Georgia';c.fillText('✦   OFFICE OF FINAL DECISIONS   ✦',512,119);
  c.font='bold 79px Georgia';c.fillText('TERMS OF SERVICE',512,211,859);
  line(c,119,238,786,4,'#703514');
  c.font='bold 33px Georgia';c.fillText('§ 403     •     SUBJECT TO CHANGE',512,293);
  for(const x of [112,536]){
    for(let y=0;y<18;y++){
      line(c,x,361+y*23,313+rand()*75,y%5?4:9,'#85431d77');
    }
  }
  c.font='italic bold 35px Georgia';
  c.fillText('The clause you broke is confidential.',512,824);
  line(c,121,858,782,2,'#5f3219');
  for(let i=0;i<8;i++)line(c,133,887+26*i,670+rand()*89,i%4===0?12:5,'#80431d80');
  return finish(c);
}

export function laneMap(){
  const c=surface(192,768);
  const g=c.createLinearGradient(0,0,192,0);
  for(const [t,a] of [[0,1],[.04,.48],[.25,.2],[.75,.2],[.96,.48],[1,1]])g.addColorStop(t,'rgba(255,255,255,'+a+')');
  line(c,0,0,192,768,g);
  c.lineWidth=9;c.strokeStyle='#ffffffba';
  for(let y=60;y<768;y+=135){
    c.beginPath();c.moveTo(39,y);c.lineTo(96,y+36);c.lineTo(153,y);c.stroke();
  }
  return finish(c);
}

// A minted face instead of a square sign floating above the coin.
export function billingToken() {
  const ctx=surface(384,384);
  ctx.translate(192,192);
  const metal=ctx.createLinearGradient(-150,-150,150,150);
  for(const [p,c] of [[0,'#ad5915'],[.32,'#ffce63'],[.65,'#cb7f23'],[1,'#ffdc73']])metal.addColorStop(p,c);
  line(ctx,-192,-192,384,384,metal);
  const rand=randomStream(403);
  for(let i=0;i<8000;i++)line(ctx,rand()*384-192,rand()*384-192,1+rand()*4,1,'#67310d1a');
  ctx.save();
  for(let i=0;i<72;i++){
    ctx.rotate(Math.PI/36);
    line(ctx,-2,-187,4,11,'#723b11');
  }
  ctx.restore();
  for(const r of [123,129,168]){
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);
    ctx.strokeStyle='#723b11';ctx.lineWidth=3;ctx.stroke();
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#622905';ctx.font='bold 27px Georgia';
  const legend='BILLING ACTIVE  •  ACCESS DENIED  •  ';
  for(const c of legend) {
    ctx.fillText(c,0,-148);
    ctx.rotate(Math.PI*2/legend.length);
  }
  ctx.font='bold 232px Georgia';
  ctx.lineWidth=12;
  ctx.strokeText('$',0,12);
  ctx.fillStyle='#fff6c3';
  ctx.fillText('$',0,7);
  return finish(ctx);
}
