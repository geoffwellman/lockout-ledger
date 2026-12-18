import { runner } from './aisle.js';
import * as T from 'three';

// Enamel light strips and the soft pools beneath them share two draws across
// the whole nave. Keep the central aisle clear for the sweepers and evidence.
export function addHallLights(scene, arches, glowMap) {
  const strips = [], pools = [];
  const cyan = new T.Color(0x66dcef).multiplyScalar(1.1);
  const blue = new T.Color(0x6893b6).multiplyScalar(.76);
  const lilac = new T.Color(0xaa8c69).multiplyScalar(.72);
  for (const s of [-1,1]) {
    for (const z of arches) {
      strips.push([s*7.48,4.26,z,.048,.23,.07,cyan]);
    }
    for (let i=0; i<runner.count; i++) {
      const z = runner.start + (i+.5)*runner.length;
      pools.push([s*runner.x,.01,z,1.24,1,3.4,blue]);
    }
    // Mirrored traces between the pipes, leaving the clock face unobstructed.
    for (let i=0; i<7; i++) {
      const h = 6.5 - .76*Math.abs(i-3);
      strips.push([s*(3.41+i*.52),5+h*.5,-27.98,.055,h,.05,i%2 ? lilac : blue]);
    }
    strips.push([s*6.8,4.72,-17.71,.064,6.32,.045,cyan]);
    for (let i=1; i<=6; i++) {
      strips.push([s*i*.97,1.19,-17.29,.77,.041,.032,cyan]);
      pools.push([s*i*.97,.012,-17.02,2.3,1,3.4,cyan]);
    }
  }
  const placement = new T.Object3D();
  function batch(geometry, material, elements) {
    const mesh = new T.InstancedMesh(geometry,material,elements.length);
    elements.forEach(([x,y,z,w,h,d,color],i) => {
      placement.position.set(x,y,z);
      placement.scale.set(w,h,d);
      placement.updateMatrix();
      mesh.setMatrixAt(i,placement.matrix);
      mesh.setColorAt(i,color);
    });
    scene.add(mesh);
  }
  batch(new T.BoxGeometry(),new T.MeshBasicMaterial(),strips);
  batch(new T.PlaneGeometry().rotateX(-Math.PI/2),new T.MeshBasicMaterial({
    map:glowMap, transparent:true, blending:T.AdditiveBlending, depthWrite:false, opacity:.055
  }),pools);
}
