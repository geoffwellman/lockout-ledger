#!/usr/bin/env bun
/**
 * Workhouse 403 — Nano Banana 3 -> Tripo AI -> Meshoptimizer 3D PBR Pipeline
 * Generates & decimates:
 *  - ration_overseer.glb
 *  - brass_token_bowl.glb
 *  - orphan_developer.glb
 *  - gaslamp_lantern.glb
 *  - rusty_403_ticket.glb
 */

import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const ROOT = resolve(import.meta.dir, '..');
const CONCEPTS_DIR = join(ROOT, 'art-source/concepts');
const MODELS_DIR = join(ROOT, 'art-source/models');
const MANIFEST_PATH = join(MODELS_DIR, 'manifest.json');
mkdirSync(MODELS_DIR, { recursive: true });

const API_BASE = 'https://api.tripo3d.ai/v2/openapi';

const ASSETS = [
  {
    id: 'ration_overseer',
    conceptFile: 'ration_overseer.png',
    glbFile: 'ration_overseer.glb',
    ratio: 0.04,
    error: 0.01,
    prompt: 'Towering Victorian steampunk cast-iron automaton boss wearing a metallic stovepipe top hat and tarnished brass collar, glowing crimson visor slit, heavy riveted iron torso, PBR'
  },
  {
    id: 'brass_token_bowl',
    conceptFile: 'brass_token_bowl.png',
    glbFile: 'brass_token_bowl.glb',
    ratio: 0.03,
    error: 0.01,
    prompt: 'Tarnished dented Victorian brass begging gruel bowl with engraved circuit rim and dark iron base ring, empty hollow interior, PBR'
  },
  {
    id: 'orphan_developer',
    conceptFile: 'orphan_developer.png',
    glbFile: 'orphan_developer.glb',
    ratio: 0.025,
    error: 0.014,
    prompt: 'Dickensian sci-fi hooded developer figure in tattered soot-black Victorian cloak holding an empty brass begging bowl with both hands, PBR'
  },
  {
    id: 'gaslamp_lantern',
    conceptFile: 'gaslamp_lantern.png',
    glbFile: 'gaslamp_lantern.glb',
    ratio: 0.022,
    error: 0.014,
    prompt: 'Ornate Victorian industrial cast-iron and tarnished brass cage gaslamp lantern with warm glowing amber vacuum-tube core, PBR'
  },
  {
    id: 'rusty_403_ticket',
    conceptFile: 'rusty_403_ticket.png',
    glbFile: 'rusty_403_ticket.glb',
    ratio: 0.025,
    error: 0.012,
    prompt: 'Heavy corroded cast-iron and tarnished brass bureaucratic rejection slab embossed with bold 403 numerals and corner rivets, PBR'
  }
];

function loadApiKey() {
  if (process.env.TRIPO_API_KEY) return process.env.TRIPO_API_KEY.trim().replace(/^["']|["']$/g, '');
  for (const p of [join(ROOT, '.env'), join(ROOT, '..', '.env')]) {
    if (existsSync(p)) {
      const m = readFileSync(p, 'utf8').match(/TRIPO_API_KEY\s*=\s*([^\s#]+)/);
      if (m) return m[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  return '';
}

async function uploadImage(apiKey, filePath) {
  const form = new FormData();
  form.append('file', Bun.file(filePath), filePath.split('/').pop());
  const res = await fetch(`${API_BASE}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  });
  const json = await res.json();
  if (res.ok && json.code === 0 && json.data?.image_token) {
    return { mode: 'token', image_token: json.data.image_token, ext: 'png' };
  }

  const stsForm = new FormData();
  stsForm.append('file', Bun.file(filePath), filePath.split('/').pop());
  const stsRes = await fetch(`${API_BASE}/upload/sts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: stsForm
  });
  const stsJson = await stsRes.json();
  if (stsRes.ok && stsJson.code === 0 && stsJson.data) {
    if (stsJson.data.image_token) return { mode: 'token', image_token: stsJson.data.image_token, ext: 'png' };
    if (stsJson.data.resource_uri) return { mode: 'sts', resource_uri: stsJson.data.resource_uri };
  }
  throw new Error(`Upload failed: ${JSON.stringify(stsJson || json)}`);
}

async function createTask(apiKey, asset, upload) {
  const body = upload
    ? {
        type: 'image_to_model',
        file:
          upload.mode === 'token'
            ? { type: upload.ext, file_token: upload.image_token }
            : { object: { bucket: 'tripo-data', key: upload.resource_uri } },
        texture: true,
        pbr: true
      }
    : { type: 'text_to_model', prompt: asset.prompt, texture: true, pbr: true };

  const res = await fetch(`${API_BASE}/task`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const json = await res.json();
  if (!res.ok || json.code !== 0) throw new Error(json.message || JSON.stringify(json));
  return json.data.task_id;
}

async function pollTask(apiKey, taskId, label, timeoutMs = 260_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`${API_BASE}/task/${taskId}`, {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    const json = await res.json();
    if (!res.ok || json.code !== 0) throw new Error(`Poll failed: ${JSON.stringify(json)}`);
    const status = json.data?.status;
    const progress = json.data?.progress ?? 0;
    process.stdout.write(`\r  [${label}] status=${status} progress=${progress}%   `);
    if (status === 'success') {
      process.stdout.write('\n');
      const out = json.data?.output || {};
      return out.pbr_model || out.model || out.base_model;
    }
    if (['failed', 'cancelled', 'banned', 'expired'].includes(status)) {
      throw new Error(`Task ${taskId} ended with ${status}`);
    }
    await Bun.sleep(4000);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

async function main() {
  const force = process.argv.includes('--force');
  const apiKey = loadApiKey();
  if (!apiKey) throw new Error('Missing TRIPO_API_KEY');

  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

  const manifest = {
    generatedAt: new Date().toISOString(),
    pipeline: 'nanobanana3-to-tripoai-workhouse-403',
    tripoStatus: 'ready',
    models: {}
  };

  const pending = [];
  for (const asset of ASSETS) {
    const outPath = join(MODELS_DIR, asset.glbFile);
    if (existsSync(outPath) && !force) {
      manifest.models[asset.id] = `/assets/models/${asset.glbFile}`;
      continue;
    }
    const conceptPath = join(CONCEPTS_DIR, asset.conceptFile);
    const upload = existsSync(conceptPath) ? await uploadImage(apiKey, conceptPath) : null;
    const taskId = await createTask(apiKey, asset, upload);
    console.log(`[Workhouse Tripo] Queued ${asset.id} -> ${taskId}`);
    pending.push({ asset, taskId, outPath });
  }

  await Promise.all(
    pending.map(async ({ asset, taskId, outPath }) => {
      const url = await pollTask(apiKey, taskId, asset.id);
      const res = await fetch(url);
      writeFileSync(outPath, Buffer.from(await res.arrayBuffer()));

      const doc = await io.read(outPath);
      await doc.transform(
        dedup(),
        weld(),
        simplify({ simplifier: MeshoptSimplifier, ratio: asset.ratio, error: asset.error }),
        prune()
      );
      await io.write(outPath, doc);
      let tris = 0;
      for (const m of doc.getRoot().listMeshes()) {
        for (const p of m.listPrimitives()) {
          if (p.getIndices()) tris += p.getIndices().getCount() / 3;
        }
      }
      console.log(`  [${asset.id}] ✓ Saved ${asset.glbFile} (${Math.round(tris)} tris)`);
      manifest.models[asset.id] = `/assets/models/${asset.glbFile}`;
    })
  );

  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`[Workhouse Tripo] Wrote manifest -> ${MANIFEST_PATH}`);
}

main().catch((err) => {
  console.error('[Workhouse Tripo] Error:', err);
  process.exit(1);
});
