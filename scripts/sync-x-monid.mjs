#!/usr/bin/env bun
/**
 * Pulls fresh Antigravity 403 suspension reports from X via Monid AI
 * (`anyapi /twitter.search` + `everyinfra /twitter/search`) into the live SQLite server.
 *
 * Usage:
 *   cd campus-403 && bun run sync:x
 */

const res = await fetch('http://127.0.0.1:4033/api/social/sync', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({})
});

const json = await res.json();
if (!json.monidConfigured) {
  console.log('[Monid X Sync] MONID_API_KEY is not set in .env yet.');
  console.log('Add MONID_API_KEY=... to the .env file in the project root (or run `@monid-ai/cli` setup) and re-run `bun run sync:x`.');
} else {
  console.log(`[Monid X Sync] Added ${json.addedSocial} fresh X reports! Total database records: ${json.totalCases}`);
}
