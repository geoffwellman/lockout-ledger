// The teleprinter casing is the Tripo mesh. Retain moving fittings on
// independent pivots, batching stationary surfaces by finish.
import { pathToFileURL } from 'node:url';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { dedup, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const pi = Math.PI;
const finishes = {
  brass:[0xffc06a,.78,.32], copper:[0xd4794b,.67,.36],
  iron:[0x233141,.66,.41], enamel:[0x116460,.34,.3],
  ivory:[0xb19470,.2,.76], ink:[0x211619,.06,.68], wax:[0xb9121a,.15,.37]
};
export function model(doc=new Document()) {
  const scene=doc.getRoot().listScenes()[0] ?? doc.createScene();
  const buffer=doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const materials=new Map();
  function group(name,x=0,y=0,z=0) {
    const node=doc.createNode(name).setTranslation([x,y,z]);
    const mesh=doc.createMesh(name);
    // Keep meshopt's decode transform below the hammer's actual hinge.
    if (name==='Hammer') {
      node.setName('Typebar').setTranslation([0,0,0]);
      scene.addChild(doc.createNode(name).setTranslation([x,y,z]).addChild(node.setMesh(mesh)));
    } else scene.addChild(node.setMesh(mesh));
    const buckets=new Map();
    const shape=(finish,geometry,x,y,z,rx=0,ry=0,rz=0)=>{
      if(!buckets.has(finish)) buckets.set(finish,[]);
      const g=geometry.index ? geometry.toNonIndexed() : geometry;
      buckets.get(finish).push(g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z));
    };
    const box=(m,w,h,d,...pose)=>shape(m,new T.BoxGeometry(w,h,d),...pose);
    const bevel=(m,w,h,d,r,...pose)=>shape(m,new RoundedBoxGeometry(w,h,d,2,r),...pose);
    const pin=(m,r,h,...pose)=>shape(m,new T.CylinderGeometry(r,r,h,16),...pose);
    const band=(m,r,t,...pose)=>shape(m,new T.TorusGeometry(r,t,6,32),...pose);
    const bend=(m,r,points)=>shape(m,new T.TubeGeometry(new T.CatmullRomCurve3(
      points.map(p=>new T.Vector3(...p))),20,r,8),0,0,0);
    function finish() {
      for(const [key,geos] of buckets) {
        if(!materials.has(key)) {
          const [hex,metal,rough]=finishes[key];
          materials.set(key,doc.createMaterial(key).setMetallicFactor(metal)
            .setRoughnessFactor(rough).setBaseColorFactor([...new T.Color(hex).toArray(),1]));
        }
        const g=mergeGeometries(geos);
        const part=doc.createPrimitive().setMaterial(materials.get(key));
        for(const [attr,semantic] of [['position','POSITION'],['normal','NORMAL'],['uv','TEXCOORD_0']]){
          part.setAttribute(semantic,doc.createAccessor().setBuffer(buffer)
            .setType(attr==='uv'?'VEC2':'VEC3').setArray(g.attributes[attr].array));
        }
        mesh.addPrimitive(part);
      }
    }
    return {shape,box,bevel,pin,band,bend,finish};
  }
  async function save(id){
    await doc.transform(weld());
    await new NodeIO().write('art-source/models/'+id+'.glb',doc);
  }
  return {group,save};
}

// Pass the original Tripo GLB as an argument for the first import. On
// subsequent builds, reuse the prepared casing from the tracked source.
async function casing(source){
  const doc=await new NodeIO().read(source || 'art-source/models/teleprinter.glb');
  const root=doc.getRoot();
  if (!source) {
    const nodes=root.listNodes();
    if (!nodes.some(n=>n.getName()==='TeleprinterBody')) throw Error('Expected the Tripo teleprinter casing');
    for (const node of nodes) if (node.getName()!=='TeleprinterBody') node.dispose();
    await doc.transform(prune());
    return doc;
  }
  const body=root.listNodes().find(n=>n.getMesh()).setName('TeleprinterBody');
  const p=body.getMesh().listPrimitives()[0];
  const pos=p.getAttribute('POSITION'), normals=p.getAttribute('NORMAL');
  // Turn the keyboard towards +Z and centre it on the paper feed.
  for(let i=0;i<pos.getCount();i++){
    const [x,y,z]=pos.getElement(i,[]);
    pos.setElement(i,[-z-.032,Math.max(0,y+.25),x]);
    const [a,b,c]=normals.getElement(i,[]);
    normals.setElement(i,[-c,b,a]);
  }
  // The generated keys were fused and several were floating. Clear the
  // tray for the articulated keyboard, retaining the original side rails.
  const indices=p.getIndices(), input=indices.getArray(), keep=[];
  for(let i=0;i<input.length;i+=3){
    const [x,y,z]=pos.getElement(input[i],[]);
    if(Math.abs(x)<.313 && z>.146 && z<.386 && y>.024 && y<.235)continue;
    keep.push(input[i],input[i+1],input[i+2]);
  }
  indices.setArray(new Uint32Array(keep));
  await MeshoptSimplifier.ready;
  await doc.transform(dedup(),weld(),simplify({
    simplifier:MeshoptSimplifier,ratio:Math.min(1,18000*3/keep.length),error:.008
  }),prune());
  return doc;
}

async function teleprinter(source) {
  const {group,save}=model(await casing(source));
  const c=group('Keyboard');
  c.bevel('iron',.648,.038,.262,.009,0,.037,.264);
  const live=[3,15,21];
  let index=0;
  for(let row=0;row<3;row++)for(let j=0;j<10-row;j++,index++){
    const x=(j-(9-row)*.5)*.061,y=.203-row*.041,z=.182+row*.067;
    const key=live.includes(index) ? group('Key'+live.indexOf(index)) : c;
    key.pin('copper',.009,y-.047,x,(y+.047)/2,z);
    key.pin('brass',.028,.016,x,y,z,.28);
    key.pin(index===26?'wax':'ivory',.023,.008,x,y+.01,z+.003,.28);
    key.box('ink',.009,.003,.004,x,y+.015,z+.004,.28);
    if(key!==c)key.finish();
  }
  c.bevel('brass',.39,.026,.046,.009,0,.09,.369);
  c.finish();
  const r=group('Platen',0,.479,-.312);
  r.pin('ink',.108,.64,0,0,0,0,0,pi/2);
  for(const s of [-1,1]){
    r.pin('brass',.034,.165,s*.402,0,0,0,0,pi/2);
    r.pin('iron',.065,.051,s*.477,0,0,0,0,pi/2);
    for(let i=0;i<16;i++){
      const a=i*pi/8;
      r.box('brass',.046,.007,.008,s*.477,.066*Math.cos(a),.066*Math.sin(a),a);
    }
  }
  r.finish();
  const h=group('Hammer',0,.373,-.091);
  h.box('copper',.018,.159,.018,0,.076,0);
  h.bevel('brass',.067,.035,.033,.005,0,.15,-.013);
  h.finish();
  await save('teleprinter');
}

async function ballotBox(){
  const {group,save}=model();
  const c=group('Chest');
  // Recess the liner underneath the register casing shared with the gramophone.
  c.bevel('iron',.81,.56,.47,.055,0,.298,0);
  for(const y of [.061,.54]) {
    c.bevel('brass',.948,.071,.615,.022,0,y,0);
    c.bevel('copper',.953,.015,.62,.005,0,y,0);
  }
  for(const s of [-1,1]) {
    c.box('brass',.049,.485,.035,s*.407,.29,.301);
    for(let j=0;j<5;j++)c.pin('copper',.018,.025,s*.407,.134+j*.08,.32,pi/2);
    c.bend('brass',.025,[[s*.442,.412,-.151],[s*.526,.413,-.144],[s*.529,.413,.147],[s*.442,.412,.152]]);
    c.pin('copper',.035,.232,s*.53,.413,0,pi/2);
  }
  c.bevel('brass',.68,.038,.138,.014,0,.587,0);
  c.box('ink',.57,.013,.057,0,.607,0);
  // Two feed rollers flank the petition. Brass corner guards fold over
  // the lid and a lock sits clear of the row of wax seals.
  for(const s of [-1,1]){
    c.bevel('brass',.065,.057,.143,.012,s*.302,.615,0);
    c.pin('copper',.023,.536,0,.616,s*.051,0,0,pi/2);
    for(const end of [-1,1]){
      c.box('brass',.145,.028,.13,s*.386,.59,end*.232);
      c.pin('copper',.022,.015,s*.407,.61,end*.251);
    }
  }
  c.bevel('brass',.158,.165,.043,.015,0,.483,.329);
  c.pin('ink',.025,.012,0,.501,.353,pi/2);
  c.box('ink',.023,.047,.012,0,.473,.353);
  for(let i=-1;i<=1;i++) {
    c.pin('iron',.109,.02,i*.235,.258,.322,pi/2);
    c.band('brass',.105,.012,i*.235,.258,.338);
  }
  c.finish();
  for(let i=0;i<3;i++){
    const seal=group('Seal'+i,(i-1)*.235,.258,.35);
    seal.pin('wax',.086,.02,0,0,0,pi/2);
    for(let j=0;j<14;j++){
      const a=pi*j/7;
      seal.pin('wax',.021,.012,.074*Math.cos(a),.074*Math.sin(a),0,pi/2);
    }
    seal.band('copper',.065,.006,0,0,.014);
    seal.box('brass',.017,.05,.01,-.02,-.013,.017,0,0,.75);
    seal.box('brass',.017,.087,.01,.015,.002,.017,0,0,-.63);
    seal.finish();
  }
  await save('petition_box');
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await teleprinter(process.argv[2]);
  await ballotBox();
}
