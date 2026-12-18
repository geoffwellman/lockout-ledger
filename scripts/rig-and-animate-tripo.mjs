#!/usr/bin/env bun
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const MODELS_DIR = join(ROOT, 'art-source/models');
const API_BASE = 'https://api.tripo3d.ai/v2/openapi';

const apiKey = readFileSync(join(ROOT, '.env'), 'utf8')
  .match(/TRIPO_API_KEY\s*=\s*([^\s#]+)/)?.[1]
  ?.trim()
  .replace(/^["']|["']$/g, '');

if (!apiKey) throw new Error('Missing TRIPO_API_KEY in .env');

async function createAndPoll(label, payload) {
  const res = await fetch(`${API_BASE}/task`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  if (!res.ok || json.code !== 0 || !json.data?.task_id) {
    throw new Error(`${label} failed to create: ${JSON.stringify(json)}`);
  }
  const taskId = json.data.task_id;
  console.log(`[Tripo] ${label} queued -> ${taskId}`);

  for (let i = 0; i < 180; i++) {
    await Bun.sleep(2000);
    const pollRes = await fetch(`${API_BASE}/task/${taskId}`, {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    const poll = await pollRes.json();
    const status = poll.data?.status;
    const prog = poll.data?.progress ?? 0;
    if (i % 5 === 0 || status === 'success' || status === 'failed') {
      console.log(`  [${label}] status=${status} progress=${prog}%`);
    }
    if (status === 'success') {
      return { taskId, data: poll.data };
    }
    if (status === 'failed' || status === 'cancelled') {
      throw new Error(`${label} ${status}: ${JSON.stringify(poll.data)}`);
    }
  }
  throw new Error(`${label} timed out`);
}

async function rigAndDance(name, origTaskId) {
  const rig = await createAndPoll(`${name}:rig`, {
    type: 'animate_rig',
    original_model_task_id: origTaskId,
    out_format: 'glb',
    rig_type: 'biped',
    spec: 'tripo'
  });

  const dance = await createAndPoll(`${name}:dance`, {
    type: 'animate_retarget',
    original_model_task_id: rig.taskId,
    out_format: 'glb',
    animation: 'preset:dance'
  });

  const glbUrl = dance.data?.output?.model || dance.data?.output?.pbr_model;
  if (!glbUrl) throw new Error(`${name}:dance missing output model URL: ${JSON.stringify(dance.data?.output)}`);

  const dl = await fetch(glbUrl);
  if (!dl.ok) throw new Error(`Download failed for ${name}: HTTP ${dl.status}`);
  const buf = new Uint8Array(await dl.arrayBuffer());
  const outPath = join(MODELS_DIR, `${name}_dance.glb`);
  writeFileSync(outPath, buf);
  console.log(`✓ Saved ${outPath} (${(buf.byteLength / 1024 / 1024).toFixed(2)} MB)`);
  return { name, rigTaskId: rig.taskId, danceTaskId: dance.taskId, bytes: buf.byteLength };
}

const results = await Promise.all([
  rigAndDance('ration_overseer', '9c5c3fe2-eef6-4448-96a7-a83f612f494f'),
  rigAndDance('orphan_developer', '8795b04b-b734-4b0f-93a8-e8300b82fb3d')
]);

console.log('DONE:', JSON.stringify(results, null, 2));
