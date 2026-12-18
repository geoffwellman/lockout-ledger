import { appeals } from './receiptFlight.js';
import { randomStream } from './fittings.js';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Condensed foundry type. The small bevel catches a glint as the ram tips.
// Measure in hundredths of a character height, then cast the word as one piece.
function lettering(word) {
  const glyphs = [];
  let at = 0;
  for (const letter of word) {
    const line = outline => outline.map(([x,y])=>new T.Vector2(at+x,y));
    let shape;
    switch (letter) {
      case 'R': {
        shape = new T.Shape(line([[0,0],[0,100],[40,100]]));
        shape.bezierCurveTo(at+77,100,at+79,54,at+54,43);
        for (const [x,y] of [[74,0],[50,0],[32,39],[21,39],[21,0]]) shape.lineTo(at+x,y);
        const counter = new T.Path(line([[21,57],[35,57]]));
        counter.bezierCurveTo(at+53,57,at+53,82,at+35,82);
        counter.lineTo(at+21,82);
        shape.holes.push(counter);
        at += 89;
        break;
      }
      case 'V':
        shape = new T.Shape(line([[0,100],[22,100],[39,29],[56,100],[78,100],[51,0],[27,0]]));
        at += 92;
        break;
      case 'W':
        shape = new T.Shape(line([[0,100],[21,100],[31,37],[44,100],[63,100],
          [76,37],[86,100],[107,100],[88,0],[65,0],[53,59],[42,0],[19,0]]));
        at += 122;
        break;
      case 'D':
        shape = new T.Shape(line([[0,0],[0,100],[36,100]]));
        shape.bezierCurveTo(at+84,100,at+84,0,at+36,0);
        shape.lineTo(at,0);
        const hole = new T.Path(line([[21,18],[31,18]]));
        hole.bezierCurveTo(at+54,18,at+54,82,at+31,82);
        hole.lineTo(at+21,82);
        shape.holes.push(hole);
        at += 87;
        break;
      case 'E':
        shape = new T.Shape(line([[0,0],[0,100],[60,100],[60,81],[21,81],
          [21,60],[53,60],[53,42],[21,42],[21,19],[60,19],[60,0]]));
        at += 77;
        break;
      case 'N':
        shape = new T.Shape(line([[0,0],[0,100],[21,100],[50,42],[50,100],
          [70,100],[70,0],[49,0],[20,58],[20,0]]));
        at += 88;
        break;
      case 'I':
        shape = new T.Shape(line([[0,0],[0,17],[12,17],[12,83],[0,83],[0,100],
          [45,100],[45,83],[33,83],[33,17],[45,17],[45,0]]));
        at += 62;
        break;
    }
    glyphs.push(shape);
  }
  const type = new T.ExtrudeGeometry(glyphs,{
    depth:6,bevelThickness:1.4,bevelSize:1.4,bevelSegments:1,curveSegments:8
  }).center().scale(1.353/(at-14),.00262,.0034);
  const {position,uv} = type.attributes;
  for (let i=0; i<uv.count; i++) uv.setXY(i,position.getX(i)*.7+.5,position.getY(i)*2+.5);
  return type;
}

export function dieFace(world, part) {
  const {iron} = world.finishes;
  const enamel = new T.MeshStandardMaterial({
    ...world.patina,color:0x801811,metalness:.43,roughness:.94
  });
  const brass = new T.MeshStandardMaterial({
    ...world.patina,color:0xffdf9a,emissive:0x6e390d,roughness:.94,metalness:.61
  });
  const ink = new T.MeshStandardMaterial({
    ...world.patina,color:0x701714,emissive:0xe9320c,metalness:.32
  });
  const type = lettering('DENIED');
  const plate = [];
  for (const y of [.126,.478]) {
    plate.push(new RoundedBoxGeometry(1.58,.018,.018,1,.008).translate(0,y,.383));
    for (const side of [-1,1]) {
      plate.push(new T.CylinderGeometry(.034,.038,.022,6).toNonIndexed()
        .rotateX(Math.PI/2).translate(side*.746,y===.126?.192:.412,.39));
    }
  }
  // Both brass fascias are present for the offscreen warm-up. During the
  // stroke only one is visible, retaining a single draw for type and trim.
  const fascia = glyphs => part(mergeGeometries([...plate,glyphs.translate(0,.302,.392)]),brass,0);
  const review = fascia(lettering('REVIEW'));
  const denied = fascia(type.clone());
  part(new RoundedBoxGeometry(1.66,.438,.77,2,.046),enamel,.302);
  // One dark shoulder above the enamel, another between it and the hot face.
  part(mergeGeometries([
    new RoundedBoxGeometry(1.72,.1,.81,2,.034).translate(0,.56,0),
    new RoundedBoxGeometry(1.68,.052,.787,2,.016).translate(0,.085,0),
    new RoundedBoxGeometry(1.58,.046,.71,2,.012).translate(0,.043,0)
  ]),iron,0);
  // Mirror the raised printing surface across the back of the shoe. Only
  // the type and outer rule make contact, exactly at the local y=0 plane.
  const impression = type.rotateX(Math.PI/2).rotateY(Math.PI).scale(1,.9,1.57)
    .translate(0,.0135,0);
  const shoe = [];
  for (const side of [-1,1]) {
    shoe.push(new RoundedBoxGeometry(1.5,.029,.034,1,.006).translate(0,.0145,side*.28));
    shoe.push(new RoundedBoxGeometry(.034,.029,.56,1,.006).translate(side*.731,.0145,0));
  }
  const sole = mergeGeometries([...shoe,impression]);
  const ruleCount = sole.attributes.position.count - impression.attributes.position.count;
  part(sole,ink,0);
  return {
    ink,
    setVerdict(stamped) {
      review.visible = !stamped;
      denied.visible = stamped;
      sole.setDrawRange(0,stamped ? Infinity : ruleCount);
    }
  };
}

// Both stages of the same sheet share one atlas. Changing the horizontal
// offset on contact leaves the paper grain, heading and folds registered.
export function stampedAppeal(ticket) {
  const paper = document.createElement('canvas');
  paper.width=1024;
  paper.height=248;
  const c = paper.getContext('2d');
  const rand = randomStream(580);
  c.fillStyle='#f6dfac';
  c.fillRect(0,0,512,248);
  c.textAlign='center';
  c.strokeStyle='#a58454';
  c.lineWidth=4;
  c.strokeRect(17,94,478,133);
  c.setLineDash([10,7]);
  c.beginPath();
  c.moveTo(46,194);
  c.lineTo(466,194);
  c.stroke();
  c.setLineDash([]);
  for (let j=0;j<3300;j++) {
    c.fillStyle=rand()<.68 ? '#ffdfab66' : '#5c360b42';
    c.fillRect(rand()*512,rand()*248,1+rand()**4*5,1+rand()*2);
  }
  c.drawImage(paper,0,0,512,248,512,0,512,248);
  c.save();
  c.translate(768,159);
  c.rotate(-.034);
  c.strokeStyle=c.fillStyle='#98100a';
  c.lineWidth=9;
  c.strokeRect(-240,-63,480,126);
  c.font='900 125px Georgia,serif';
  c.fillText('DENIED',0,43,447);
  c.restore();
  for (let j=0;j<1300;j++) {
    c.fillStyle='#ffdfaba9';
    c.fillRect(512+rand()*512,95+rand()*130,1+rand()**4*5,1+rand()*2);
  }
  // Print each model on both states once. Filing an appeal merely selects
  // an atlas row, so the press never uploads a new texture mid-strike.
  const atlas = document.createElement('canvas');
  atlas.width = paper.width;
  atlas.height = paper.height * appeals.length;
  const print = atlas.getContext('2d');
  print.font = '900 57px Georgia,serif';
  print.textAlign = 'center';
  for (const [i, appeal] of appeals.entries()) {
    const y = (appeals.length - 1 - i) * paper.height;
    print.drawImage(paper, 0, y);
    for (const x of [0, 512]) {
      print.fillStyle = appeal.color;
      print.fillRect(x, y, 512, 79);
      print.fillStyle = '#fff1ce';
      print.fillText(appeal.model.toUpperCase() + ' APPEAL', x + 256, y + 60, 474);
    }
  }
  const map=new T.CanvasTexture(atlas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  map.repeat.set(.5, 1 / appeals.length);
  const form=new T.PlaneGeometry(.234,.121,12,3);
  const pos=form.attributes.position;
  for (let j=0;j<pos.count;j++) {
    const x=pos.getX(j);
    const y=pos.getY(j);
    pos.setZ(j, .012*Math.sin(22*x)*Math.max(0,y+.059)*8-.005*(x/.11)**2);
    pos.setY(j, y+rand()*.002);
  }
  form.computeVertexNormals();
  const slip = new T.Mesh(form,new T.MeshStandardMaterial({
    // Mostly self-lit so the verdict reads in shade. Keep the reflectance
    // low, or a shaft of sun bleaches the stamp out of the paper.
    map,emissiveMap:map,emissive:0xffebce,emissiveIntensity:.6,
    color:0x857b6b,roughness:.93,side:T.DoubleSide
  }));
  slip.position.set(0,.119,.009);
  slip.rotation.set(.12,0,.047);
  ticket.add(slip);
  return slip;
}
