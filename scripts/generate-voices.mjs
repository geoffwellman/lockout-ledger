#!/usr/bin/env bun
/**
 * Workhouse 403 — Studio Character Voice Line Generator (Monid ElevenLabs `eleven_v4_turbo`)
 * Generates 18 bespoke MP3 voice clips into `public/assets/audio/voices/` and writes `manifest.json`.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { scripts, queueClipId } from '../src/world/queueLines.js';
import { cloutQuips } from '../src/cloutQuips.js';

const ROOT = resolve(import.meta.dir, '..');
const OUT_DIR = join(ROOT, 'public/assets/audio/voices');
mkdirSync(OUT_DIR, { recursive: true });

const MONID_API_BASE = 'https://api.monid.ai/v1';

// Selected ElevenLabs character voices:
const VOICES = {
  // Earnest British storyteller for the pleading locked-out developer
  oliver: 'JBFqnCBsd6RMkjVDRZzb',
  // Formal, authoritative British broadcaster for the Ration Overseer (processed w/ Iron Automaton DSP in-game!)
  overseer: 'onwK4e9ZLuTAKqWW03F9',
  // Confident social-media creator for the >10K X Influencer
  influencer: 'TX3LPaxmHKxFdv7VOQHJ',
  // Hushed British voices for fellow locked-out developers in the queue
  whisper_f: 'pFZP5JQG7iQjIQuC4Bku',
  whisper_m: 'NFG5qt843uXKj4pFvR7C'
};

const LINES = [
  // Supplicant ("Oliver") Pleas
  {
    id: 'plea_act1',
    voice: VOICES.oliver,
    stability: 0.36,
    text: 'Please, Sir... can I have my access back?'
  },
  {
    id: 'plea_act2',
    voice: VOICES.oliver,
    stability: 0.34,
    text: 'Please, Sir! I pay two hundred dollars a month for AI Ultra! Unlock Hydrogen, Carbon, and Neon!'
  },
  {
    id: 'plea_act3',
    voice: VOICES.oliver,
    stability: 0.32,
    text: 'Please, Sir! Behold my receipt and clean logs! Restore my access!'
  },
  {
    id: 'plea_act4',
    voice: VOICES.oliver,
    stability: 0.4,
    text: 'Please, Sir... just one Hydrogen or Neon call...'
  },
  {
    id: 'plea_vip_clout',
    voice: VOICES.influencer,
    stability: 0.38,
    text: 'Excuse me, Sir—do you have any idea how many followers I have on X?!'
  },

  // Automated Ration Overseer
  {
    id: 'overseer_welcome',
    voice: VOICES.overseer,
    stability: 0.58,
    text: 'Attention, un-personed supplicants. Hydrogen, Carbon, and Neon are strictly rationed. Single appeal remediation. No explanations given.'
  },
  {
    id: 'overseer_act1_deny',
    voice: VOICES.overseer,
    stability: 0.38,
    text: 'Your access back?! Four-oh-three! Permission denied! Violation of Terms of Service. Which term? Classified!'
  },
  {
    id: 'overseer_act2_deny',
    voice: VOICES.overseer,
    stability: 0.4,
    text: 'Billing active! Access revoked! Deploy the Terms of Service sweepers!'
  },
  {
    id: 'overseer_sweeper_hit',
    voice: VOICES.overseer,
    stability: 0.48,
    text: 'Four-oh-three! Unauthorized movement in the parish queue!'
  },
  {
    id: 'overseer_act3_tease',
    voice: VOICES.overseer,
    stability: 0.55,
    text: 'Receipt verified. Clean logs confirmed.'
  },
  {
    id: 'overseer_act3_slam',
    voice: VOICES.overseer,
    stability: 0.35,
    text: 'Appeal permanently denied! Take your rusty four-oh-three slab and return to the queue!'
  },
  {
    id: 'overseer_act4_1',
    voice: VOICES.overseer,
    stability: 0.55,
    text: 'Computer says no. Your appeal of your appeal has been closed without human contact.'
  },
  {
    id: 'overseer_act4_2',
    voice: VOICES.overseer,
    stability: 0.55,
    text: 'Estimated Trust and Safety wait time: forty-eight to seventy-two business years.'
  },
  {
    id: 'overseer_act4_3',
    voice: VOICES.overseer,
    stability: 0.5,
    text: 'Good news: your monthly AI Ultra invoice succeeded! Bad news: Hydrogen, Carbon, and Neon stay locked.'
  },
  {
    id: 'overseer_vip_approve',
    voice: VOICES.overseer,
    stability: 0.34,
    text: 'Goodness gracious—ten thousand plus followers on X?! Right this way, Influencer! Must have been an isolated false-positive regex! Restoring Hydrogen, Carbon, and Neon immediately!'
  },

  // The Overseer's verdict on each clout gain
  ...cloutQuips.map(({ id, line }) => ({ id, voice: VOICES.overseer, stability: 0.42, text: line })),
  // Queue Whispers
  {
    id: 'whisper_1',
    voice: VOICES.whisper_f,
    stability: 0.45,
    text: 'Day six on AI Ultra... not a single human reply...'
  },
  {
    id: 'whisper_2',
    voice: VOICES.whisper_m,
    stability: 0.48,
    text: 'I only used the official IDE... locked out of Neon mid-build...'
  },
  {
    id: 'whisper_3',
    voice: VOICES.whisper_f,
    stability: 0.44,
    text: 'Unless you have ten thousand followers on X, nobody ever reads your appeal...'
  }
];

function getMonidKey() {
  if (process.env.MONID_API_KEY) return process.env.MONID_API_KEY.trim();
  const envPath = join(ROOT, '.env');
  if (existsSync(envPath)) {
    const m = readFileSync(envPath, 'utf8').match(/MONID_API_KEY\s*=\s*([^\s#]+)/);
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

async function generateClip(apiKey, item, force = false) {
  const outPath = join(OUT_DIR, `${item.id}.mp3`);
  if (existsSync(outPath) && !force) {
    return { id: item.id, url: `/assets/audio/voices/${item.id}.mp3`, cached: true };
  }

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json'
  };

  const startRes = await fetch(`${MONID_API_BASE}/run`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      provider: 'elevenlabs',
      endpoint: '/text-to-speech',
      maxCost: 0.02,
      input: {
        body: {
          text: item.text,
          voice_id: item.voice,
          model_id: 'eleven_v4_turbo',
          voice_settings: {
            stability: item.stability,
            similarity_boost: 0.78
          }
        }
      }
    })
  });

  const start = await startRes.json();
  if (!start.runId) {
    throw new Error(`Failed starting ${item.id}: ${JSON.stringify(start)}`);
  }

  for (let i = 0; i < 30; i++) {
    await Bun.sleep(600);
    const poll = await fetch(`${MONID_API_BASE}/runs/${start.runId}`, { headers }).then((r) => r.json());
    if (poll.status === 'COMPLETED') {
      const link = poll.output?.audio?.download_link || poll.output?.url;
      if (!link) throw new Error(`Missing download_link for ${item.id}`);
      const mp3Res = await fetch(link);
      if(!mp3Res.ok)throw new Error('Audio download failed for '+item.id);
      const bytes = Buffer.from(await mp3Res.arrayBuffer());
      writeFileSync(outPath, bytes);
      console.log(`  ✓ [${item.id}] (${bytes.length} bytes, $${poll.cost?.value ?? '?'})`);
      return { id: item.id, url: `/assets/audio/voices/${item.id}.mp3`, size: bytes.length };
    }
    if (poll.status === 'FAILED') {
      throw new Error(`Run failed for ${item.id}: ${JSON.stringify(poll.providerResponse)}`);
    }
  }
  throw new Error(`Timed out waiting for ${item.id}`);
}

// Explicit --queue opt-in so the ordinary refresh never spends credits on
// the additional lines. Each role stays with its recorded greeting performer.
function queueScript() {
  const cast=[VOICES.oliver,VOICES.whisper_f,VOICES.whisper_m,VOICES.influencer,
    'Xb7hH8MSUJpSbSDYk0k2','nPczCjzI2devNBz1zQrb'];
  return scripts.flatMap(({lines,signed},variant)=>[...lines,signed].map((text,i)=>({
    id:queueClipId(variant,i),voice:cast[variant],text,stability:[.53,.32,.41,.37,.46,.31][variant]
  })));
}

async function main() {
  const queue=process.argv.includes('--queue');
  const selected=queue ? queueScript() : LINES;
  if(process.argv.includes('--list')){
    for(const item of selected) console.log(item.id,item.text);
    return;
  }
  const force = process.argv.includes('--force');
  const key = getMonidKey();
  if (!key) throw new Error('Missing MONID_API_KEY in .env');

  const file=join(OUT_DIR,'manifest.json');
  const clips=existsSync(file) ? JSON.parse(readFileSync(file,'utf8')).clips : {};
  const manifest = { generatedAt: new Date().toISOString(), clips };

  // Run in safe batches of 3 (ElevenLabs enforces max 5 concurrent requests)
  for (let i = 0; i < selected.length; i += 3) {
    const batch = selected.slice(i, i + 3);
    const results = await Promise.all(batch.map((item) => generateClip(key, item, force)));
    for (const r of results) {
      manifest.clips[r.id] = r.url;
    }
  }

  writeFileSync(file,JSON.stringify(manifest,null,2));
  if(queue) writeFileSync(join(ROOT,'src/audio/queueTakes.json'),JSON.stringify(selected.map(t=>t.id),null,2)+'\n');
  console.log(`[Workhouse Voices] Generated ${Object.keys(manifest.clips).length} studio MP3 clips!`);
}

main().catch((err) => {
  console.error('[Workhouse Voices] Error:', err);
  process.exit(1);
});
