#!/usr/bin/env bun
/**
 * Cleans the local case ledger (server/data/suspensions_v2.sqlite).
 *
 *   bun run scripts/clean-cases.mjs            dry run: prints what would change, writes nothing
 *   bun run scripts/clean-cases.mjs --apply    backs the DB up, then deletes/redacts
 *   --samples=N   rows to print per category (default 8)
 *   --json        print the full decision list as JSON (dry run only)
 *
 * Rules live in server/caseQuality.mjs, the same module the ingest paths use, so rows removed
 * here are not re-added by the next sync.
 */
import { Database } from 'bun:sqlite';
import { join, resolve } from 'node:path';
import { assessCase, isThreadStarterRow, normaliseAlias, redactPII } from '../server/caseQuality.mjs';

const ROOT = resolve(import.meta.dir, '..');
const DB_PATH = join(ROOT, 'server/data/suspensions_v2.sqlite');
const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const AS_JSON = args.includes('--json');
const SAMPLES = Number((args.find((a) => a.startsWith('--samples=')) || '').split('=')[1] || 8);

const db = APPLY ? new Database(DB_PATH) : new Database(DB_PATH, { readonly: true });
db.exec('PRAGMA busy_timeout = 8000');

const rows = db
  .query('SELECT id, platform, alias, sourceLabel, sourceUrl, reportedDate, quote FROM cases ORDER BY reportedDate ASC, id ASC')
  .all();

// In-game submissions are kept as-is; everything scraped or imported goes through the rules.
const isCurated = (r) => r.platform === 'player';
const isThreadStarter = isThreadStarterRow;

const decisions = rows.map((r) => {
  const a = isCurated(r) ? { keep: true, reason: 'curated' } : assessCase({ platform: r.platform, alias: r.alias, text: r.quote, threadStarter: isThreadStarter(r) });
  return { ...r, keep: a.keep, reason: a.reason, redacted: redactPII(r.quote) };
});

// One row per person per platform: strongest evidence first, then earliest report.
const rank = (d) => (d.reason === 'first-person-lockout' ? 1 : 2);
const best = new Map();
for (const d of decisions) {
  if (!d.keep || d.platform === 'player') continue;
  const key = d.platform + ':' + normaliseAlias(d.alias);
  const cur = best.get(key);
  if (!cur || rank(d) < rank(cur)) best.set(key, d);
}
for (const d of decisions) {
  if (!d.keep || d.platform === 'player') continue;
  if (best.get(d.platform + ':' + normaliseAlias(d.alias)) !== d) {
    d.keep = false;
    d.reason = 'duplicate-person';
  }
}

const toDelete = decisions.filter((d) => !d.keep);
const toRedact = decisions.filter((d) => d.keep && d.redacted !== d.quote);
const kept = decisions.filter((d) => d.keep);

if (AS_JSON && !APPLY) {
  console.log(JSON.stringify(decisions.map(({ id, platform, alias, reportedDate, keep, reason, quote }) => ({ id, platform, alias, reportedDate, keep, reason, quote }))));
  process.exit(0);
}

const tally = {};
for (const d of decisions) {
  const k = d.platform.padEnd(6) + (d.keep ? ' KEEP  ' : ' DROP  ') + d.reason;
  tally[k] = (tally[k] || 0) + 1;
}
console.log('rows=' + rows.length + '  keep=' + kept.length + '  delete=' + toDelete.length + '  redact=' + toRedact.length);
for (const k of Object.keys(tally).sort()) console.log('  ' + String(tally[k]).padStart(4) + '  ' + k);

const byPlat = {};
for (const d of kept) {
  const p = (byPlat[d.platform] ||= { n: 0, min: d.reportedDate, max: d.reportedDate });
  p.n++;
  if (d.reportedDate < p.min) p.min = d.reportedDate;
  if (d.reportedDate > p.max) p.max = d.reportedDate;
}
console.log('after clean:', JSON.stringify(byPlat));

if (SAMPLES > 0) {
  const groups = {};
  for (const d of decisions) (groups[d.platform + ' ' + (d.keep ? 'KEEP' : 'DROP') + ' ' + d.reason] ||= []).push(d);
  for (const [g, list] of Object.entries(groups).sort()) {
    console.log('\n== ' + g + ' (' + list.length + ')');
    const step = Math.max(1, Math.floor(list.length / SAMPLES));
    for (let i = 0; i < list.length && i / step < SAMPLES; i += step) {
      console.log('  ' + list[i].alias + ': ' + redactPII(list[i].quote).slice(0, 170));
    }
  }
}

if (!APPLY) {
  console.log('\nDry run. Nothing written. Re-run with --apply to back up and clean.');
  process.exit(0);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = join(ROOT, 'server/data/backup-before-clean-' + stamp + '.sqlite');
db.exec("VACUUM INTO '" + backupPath.replace(/'/g, "''") + "'");
console.log('\nBackup written: ' + backupPath);

const del = db.prepare('DELETE FROM cases WHERE id = ?');
const upd = db.prepare('UPDATE cases SET quote = ? WHERE id = ?');
db.transaction(() => {
  for (const d of toDelete) del.run(d.id);
  for (const d of toRedact) upd.run(d.redacted, d.id);
})();
console.log('Deleted ' + toDelete.length + ' rows, redacted ' + toRedact.length + '. Remaining: ' + db.query('SELECT COUNT(*) AS n FROM cases').get().n);
