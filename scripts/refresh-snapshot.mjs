#!/usr/bin/env bun
/**
 * Rewrites public/suspensions.json, the copy the pages fall back to when the API cannot be reached,
 * from the list the live site is publishing now. Run it before a deploy whenever reports have been
 * removed or hidden, so the fallback never shows a post that has been taken off the site.
 *
 *   bun run snapshot:refresh [https://your-site]      or set SITE_URL
 *
 * The file is ignored by git: it holds real reports, and this repository only carries fictional samples.
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const site = (process.argv[2] || process.env.SITE_URL || 'https://agy-game.dlusio.nl').replace(/\/$/, '');
const res = await fetch(site + '/api/cases', { cache: 'no-store' });
if (!res.ok) throw new Error('The live list could not be read: HTTP ' + res.status);
const ledger = await res.json();
if (!Array.isArray(ledger.cases) || ledger.cases.length < 100 || !ledger.meta) throw new Error('The live list looks wrong. The snapshot was left as it was.');

const out = join(resolve(import.meta.dir, '..'), 'public/suspensions.json');
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), ...ledger }));
console.log('[snapshot] Wrote ' + ledger.cases.length + ' reports -> ' + out);
