import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export class WorkhouseAssets {
  constructor() {
    this.textureLoader = new THREE.TextureLoader();
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.textures = {};
    this.models = {};
    this.queueSkins = new Map();
    this.manifest = { models: {} };
  }

  async loadAll(onProgress = () => {}) {
    onProgress(12, 'Stoking gaslamps & forging workhouse ironwork...');
    // Phones keep the 1254 px plate and paving. Desktops take the 2K re-renders.
    const crisp = matchMedia('(pointer: coarse)').matches ? '' : '-2k';
    const texEntries = [
      ['brick', '/assets/textures/brickwork.webp'],
      ['wallIron', '/assets/textures/boiler-plate' + crisp + '.webp'],
      ['cobbleFloor', '/assets/textures/foundry-paving' + crisp + '.webp'],
      ['harnesses', '/assets/textures/harnesses.webp'],
      ['meterwork', '/assets/textures/meterwork.webp'],
      ['fixtures', '/assets/textures/fixtures.webp'],
      ['vaultEnamel', '/assets/textures/vault-enamel.webp'],
      ['dispensaryPlaque', '/assets/textures/dispensary_plaque.webp']
    ];

    await Promise.all(
      texEntries.map(async ([key, url]) => {
        try {
          const t = await this.textureLoader.loadAsync(url);
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 8;
          if (key === 'vaultEnamel' || key === 'brick') {
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
          } else if (key === 'wallIron') {
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(7, 2.2);
          } else if (key === 'cobbleFloor') {
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(4.5, 15);
          }
          this.textures[key] = t;
        } catch (err) {
          console.warn(`[WorkhouseAssets] Optional texture ${key} unavailable:`, err.message);
        }
      })
    );

    onProgress(38, 'Summoning Ration Overseer & Hydrogen/Carbon/Neon shrines...');
    try {
      const r = await fetch('/assets/models/manifest.json', { cache: 'no-store' });
      if (r.ok) this.manifest = await r.json();
    } catch {}

    const modelIds = [
      'ration_overseer',
      'orphan_developer',
      'revoked',
      'gaslamp_lantern',
      'rusty_403_ticket',
      'brass_token_bowl',
      'teleprinter',
      'terms_optic',
      'register_case',
      'ration_ladle',
      'pressure_dial',
      'air_register',
      'petition_box'
    ];

    // Reuse the same skin, joints, textures and vertex attributes at range.
    const distant = new THREE.FileLoader().setResponseType('arraybuffer')
      .loadAsync('/assets/models/queue-distant.bin').catch(()=>null);
    // Stream the cast independently of the Play gate. Each skin replaces only
    // the body in its slot so a live case, signature or conversation survives.
    this.castLoads = new Map();
    for(const [id,url] of Object.entries(this.manifest.models)){
      if(id.startsWith('queue_')) this.castLoads.set(id,this.loadQueueSkin(id,url));
    }
    let loaded = 0;
    await Promise.all(
      modelIds.map(async (id) => {
        const url = this.manifest?.models?.[id] || `/assets/models/${id}.glb`;
        try {
          const gltf = await this.gltfLoader.loadAsync(url);
          gltf.scene.traverse((child) => {
            if (child.isMesh && child.material) {
              child.castShadow = true;
              child.receiveShadow = true;
              // Preserve the source metallic/roughness maps, especially cloth.
              if ('envMapIntensity' in child.material) {
                child.material.envMapIntensity=id==='ration_overseer' ? 1.16 : .84;
              }
              if (child.material.map) child.material.map.anisotropy = 8;
            }
          });
          if(id==='revoked')gltf.scene.animations=gltf.animations;
          this.models[id] = gltf.scene;
        } catch {
          console.warn(`[WorkhouseAssets] Fallback procedural mesh will be used for ${id}`);
        }
        loaded++;
        onProgress(38 + Math.round((loaded / modelIds.length) * 58), `Forged 3D asset: ${id}`);
      })
    );

    const buffer=await distant;
    this.registerSkin(this.models.orphan_developer,buffer);
    onProgress(100, 'Assembling the hall…');
    return this;
  }

  async loadQueueSkin(id,url) {
    try {
      const lod=this.manifest.distant?.[id] ?? url.replace(/\.glb$/,'.bin');
      const [gltf,buffer]=await Promise.all([
        this.gltfLoader.loadAsync(url),
        new THREE.FileLoader().setResponseType('arraybuffer').loadAsync(lod).catch(()=>null)
      ]);
      const model=gltf.scene;
      if(!model.getObjectByName('mixamorigHips'))return false;
      model.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        m.castShadow=m.receiveShadow=true;
        if(m.material.map)m.material.map.anisotropy=4;
        m.material.envMapIntensity=.92;
        m.material.color.multiplyScalar(1.24);
      });
      this.registerSkin(model,buffer);
      this.models[id]=model;
      return true;
    } catch(error) {
      console.warn('Using the resident queue model for '+id,error);
      return false;
    }
  }

  registerSkin(model,buffer){
    if(!buffer || buffer.byteLength%6)return;
    model?.traverse(node=>{
      if(!node.isSkinnedMesh)return;
      const near=node.geometry,indices=new Uint16Array(buffer);
      if(!indices.length || indices.some(i=>i>=near.attributes.position.count))return;
      const far=new THREE.BufferGeometry();
      for(const [name,attr] of Object.entries(near.attributes))far.setAttribute(name,attr);
      far.setIndex(new THREE.BufferAttribute(indices,1));
      this.queueSkins.set(near,{near,far});
    });
  }

  // The petition chest and the phonograph share one carved register shell.
  registerCase(width,height,depth) {
    const shell=this.instantiate('register_case',1,{rotY:Math.PI/2});
    if (!shell) return null;
    const size=new THREE.Box3().setFromObject(shell).getSize(new THREE.Vector3());
    shell.scale.set(width/size.x,height/size.y,depth/size.z);
    return shell;
  }

  instantiate(id, targetSize = 2.0, { alignBottom = false, rotY = 0, rotX = 0, rotZ = 0 } = {}) {
    const src = this.models[id];
    if (!src) return null;

    const clone = SkeletonUtils.clone(src);
    // Re-enable frustumCulled = false on SkinnedMeshes so animated limbs never pop out
    clone.traverse((child) => {
      if (child.isSkinnedMesh) child.frustumCulled = false;
    });
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = targetSize / Math.max(size.x, size.y, size.z, 0.001);
    clone.position.x = -center.x * scale;
    clone.position.z = -center.z * scale;
    clone.position.y = alignBottom ? -box.min.y * scale : -center.y * scale;
    clone.scale.multiplyScalar(scale);

    const pivot = new THREE.Group();
    const orient = new THREE.Group();
    orient.rotation.set(rotX, rotY, rotZ);
    orient.add(clone);
    pivot.add(orient);
    return pivot;
  }
}
