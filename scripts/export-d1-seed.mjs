#!/usr/bin/env bun
/**
 * Exports all verified Forum + backfilled X cases and thread_stats from local SQLite
 * into `migrations/0002_seed_snapshot.sql` for one-command Cloudflare D1 seeding.
 */

import { publicLedger, publishableRows, sanitizeFields } from '../server/publicLedger.mjs';
import { Database } from 'bun:sqlite';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const db = new Database(join(ROOT, 'server/data/suspensions_v2.sqlite'));

const esc = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;

const lines = ['-- Auto-generated Cloudflare D1 Seed Snapshot'];

const threads = db.query('SELECT * FROM thread_stats ORDER BY topicId ASC').all().map(sanitizeFields);
for (const t of threads) {
  lines.push(
    `INSERT OR REPLACE INTO thread_stats (topicId, title, postsCount, views, likeCount, createdAt, url) VALUES (` +
      `${Number(t.topicId)}, ${esc(t.title)}, ${Number(t.postsCount || 0)}, ${Number(t.views || 0)}, ` +
      `${Number(t.likeCount || 0)}, ${esc(t.createdAt)}, ${esc(t.url)});`
  );
}

const rows = db.query('SELECT * FROM cases ORDER BY isCommunity DESC, reportedDate DESC, id DESC').all();
const cases = publishableRows(rows).map(sanitizeFields);
const generatedAt = new Date().toISOString();
writeFileSync(join(ROOT, 'public/suspensions.json'), JSON.stringify({generatedAt, ...publicLedger(rows, threads, generatedAt)}));
for (const c of cases) {
  lines.push(
    `INSERT OR IGNORE INTO cases (externalKey, platform, caseCode, alias, displayName, avatarUrl, tier, isPaid, setup, sector, usesOAuth, waitHours, status, sourceLabel, sourceUrl, reportedDate, likes, followersCount, quote, isCommunity) VALUES (` +
      `${esc(c.externalKey)}, ${esc(c.platform)}, ${esc(c.caseCode)}, ${esc(c.alias)}, ${esc(c.displayName)}, ` +
      `${esc(c.avatarUrl)}, ${esc(c.tier)}, ${Number(c.isPaid || 0)}, ${esc(c.setup)}, ${esc(c.sector)}, ` +
      `${Number(c.usesOAuth || 0)}, ${Number(c.waitHours || 72)}, ${esc(c.status)}, ${esc(c.sourceLabel)}, ` +
      `${esc(c.sourceUrl)}, ${esc(c.reportedDate)}, ${Number(c.likes || 0)}, ${Number(c.followersCount || 0)}, ` +
      `${esc(c.quote)}, ${Number(c.isCommunity || 0)});`
  );
}

const outPath = join(ROOT, 'migrations/0002_seed_snapshot.sql');
writeFileSync(outPath, lines.join('\n') + '\n');
console.log(`[D1 Export] Wrote ${cases.length} cases and ${threads.length} threads -> ${outPath}`);
