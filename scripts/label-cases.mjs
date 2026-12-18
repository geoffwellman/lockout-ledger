#!/usr/bin/env bun
/**
 * Reads stored reports with the Gemini Decision model and saves its answers (see server/caseLabels.mjs).
 * The Worker does this for new reports every hour; this script is for the backlog, and for redoing
 * everything after LABEL_VERSION changes.
 *
 *   bun scripts/label-cases.mjs                      label what the local database has not had read yet
 *   --rows=export.json     take the reports from a D1 export (wrangler d1 execute --json "SELECT ... FROM cases")
 *   --cache=posts.jsonl    full forum posts fetched earlier: lines of {key, ok, slug, raw}
 *   --cached-only          skip forum posts that are not in the cache, instead of fetching them now
 *   --sql=labels.sql       also write every current answer as SQL, to load into D1 with wrangler d1 execute --file
 *   --limit=200            stop after this many
 *
 * Answers are saved to the local database as they arrive, so a stopped run carries on where it left off.
 * Needs OPENROUTER_API_KEY. Only the text of each public post is sent, with email addresses removed.
 */
import { Database } from 'bun:sqlite';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LABEL_MODEL, LABEL_VERSION, askLabels, fetchForumPost, isWithdrawnText, labelState } from '../server/caseLabels.mjs';
import { LABEL_SCHEMA, LABEL_UPSERT } from '../server/labelRead.mjs';

const arg = (name) => (process.argv.find((a) => a.startsWith('--' + name + '=')) || '').split('=').slice(1).join('=');
const flag = (name) => process.argv.includes('--' + name);
const ROOT = resolve(import.meta.dirname, '..');
const key = process.env.OPENROUTER_API_KEY;
if (!key) throw new Error('OPENROUTER_API_KEY is not set');

const db = new Database(join(ROOT, 'server/data/suspensions_v2.sqlite'));
db.exec('PRAGMA busy_timeout = 10000');
db.exec(LABEL_SCHEMA);
const upsert = db.prepare(LABEL_UPSERT);

const rows = (arg('rows')
  ? JSON.parse(readFileSync(arg('rows'), 'utf8'))[0].results
  : db.query('SELECT externalKey, platform, quote, reportedDate, isCommunity FROM cases').all()
).filter((r) => (r.platform === 'forum' || r.platform === 'x') && !r.isCommunity);

const cache = new Map();
if (arg('cache') && existsSync(arg('cache'))) {
  for (const line of readFileSync(arg('cache'), 'utf8').split('\n')) {
    if (!line) continue;
    try {
      const j = JSON.parse(line);
      cache.set(j.key, j);
    } catch {
      // A line cut short by a stopped fetch is skipped; that post is fetched again.
    }
  }
}

const done = new Set(db.query('SELECT externalKey FROM case_labels WHERE version >= ?').all(LABEL_VERSION).map((r) => r.externalKey));
let todo = rows.filter((r) => !done.has(r.externalKey));
if (flag('cached-only')) todo = todo.filter((r) => r.platform === 'x' || cache.has(r.externalKey));
if (arg('limit')) todo = todo.slice(0, Number(arg('limit')));
console.log(JSON.stringify({ reports: rows.length, alreadyRead: done.size, toRead: todo.length }));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastForumFetch = 0;
/** { text, title }, 'gone' for a deleted post, or null when the forum did not answer. */
async function fullPost(row) {
  const hit = cache.get(row.externalKey);
  if (hit) return hit.ok && !isWithdrawnText(hit.raw) ? { text: hit.raw, title: String(hit.slug || '').replace(/-/g, ' ') } : 'gone';
  // The forum allows about one request a second.
  const wait = lastForumFetch + 1100 - Date.now();
  lastForumFetch = Date.now() + Math.max(0, wait);
  if (wait > 0) await sleep(wait);
  return fetchForumPost(row.externalKey.split(':')[1], { signal: AbortSignal.timeout(15000) });
}

let read = 0, failed = 0, cost = 0, excerptOnly = 0;
async function one(row) {
  const post = row.platform === 'forum' ? await fullPost(row) : null;
  if (row.platform === 'forum' && post === null) {
    // Left for the next run: a report is not judged from its excerpt because the forum was slow.
    failed++;
    console.log('not fetched', row.externalKey);
    return;
  }
  const full = post && post !== 'gone' ? post : null;
  const whole = row.platform === 'x' || !!full;
  const state = labelState({ platform: row.platform, title: full?.title, text: full?.text || row.quote, date: row.reportedDate });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const answer = await askLabels(key, state, { signal: AbortSignal.timeout(40000) });
      upsert.run(row.externalKey, LABEL_VERSION, LABEL_MODEL, new Date().toISOString(), whole ? 1 : 0, JSON.stringify(answer.labels));
      cost += answer.cost;
      read++;
      if (!whole) excerptOnly++;
      return;
    } catch (err) {
      if (attempt === 2) { failed++; console.log('failed', row.externalKey, String(err.message).slice(0, 120)); }
      else await sleep(2000 * (attempt + 1));
    }
  }
}

const WORKERS = 6;
let next = 0;
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < todo.length) {
    const row = todo[next++];
    await one(row);
    if ((read + failed) % 200 === 0) console.log(new Date().toISOString(), read + failed, '/', todo.length);
  }
}));
console.log(JSON.stringify({ read, failed, excerptOnly, costUSD: Math.round(cost * 1e4) / 1e4 }));

if (arg('sql')) {
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  const all = db.query('SELECT * FROM case_labels WHERE version >= ?').all(LABEL_VERSION);
  const sql = [LABEL_SCHEMA.replace(/\s+/g, ' ') + ';'].concat(all.map((r) =>
    'INSERT INTO case_labels (externalKey, version, model, labelledAt, whole, labels) VALUES (' +
    [q(r.externalKey), r.version, q(r.model), q(r.labelledAt), r.whole, q(r.labels)].join(', ') +
    // Newer answers already in D1, from the hourly run, are kept.
    ') ON CONFLICT(externalKey) DO UPDATE SET version = excluded.version, model = excluded.model, labelledAt = excluded.labelledAt, whole = excluded.whole, labels = excluded.labels WHERE excluded.labelledAt > case_labels.labelledAt;'));
  writeFileSync(arg('sql'), sql.join('\n') + '\n');
  console.log('wrote', all.length, 'answers to', arg('sql'));
}
