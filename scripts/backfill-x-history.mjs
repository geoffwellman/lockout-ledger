#!/usr/bin/env bun
/**
 * Historical X Date-Window Backfill (Monid `anyapi /twitter.search`)
 * Queries `since:YYYY-MM-DD until:YYYY-MM-DD` windows so X coverage starts on the same day as
 * the earliest forum report in the ledger, instead of being biased to the last few weeks.
 *
 *   bun run scripts/backfill-x-history.mjs                 from the earliest forum report to today
 *   --from=YYYY-MM-DD --to=YYYY-MM-DD                      override the range
 *   --days=N --pages=N                                     force window size / pages (for windows that hit the result cap)
 *   --dry                                                  list the windows and exit (no API calls)
 *
 * Quiet months use 7-day windows; the busy period (from BUSY_FROM) uses 2-day windows with paging.
 * Each API call is capped at $0.004.
 */

import { Database } from 'bun:sqlite';
import { join, resolve } from 'node:path';
import { classifyReportText, getMonidApiKey, resolveXAvatarUrl } from '../server/socialIngest.mjs';
import { assessCase, redactPII } from '../server/caseQuality.mjs';

const ROOT = resolve(import.meta.dir, '..');
const db = new Database(join(ROOT, 'server/data/suspensions_v2.sqlite'));
const MONID_API_BASE = 'https://api.monid.ai/v1';

const argv = process.argv.slice(2);
const argVal = (name) => (argv.find((a) => a.startsWith(`--${name}=`)) || '').split('=')[1] || '';
const DRY = argv.includes('--dry');
const BUSY_FROM = '2026-11-08';
const DAYS = Number(argVal('days')) || 0; // optional: force window size, e.g. --days=1 for windows that hit the cap
const PAGES = Number(argVal('pages')) || 0; // optional: force pages per window

const dayMs = 86400000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);

function buildWindows(from, to) {
  const out = [];
  let cur = Date.parse(from);
  const end = Date.parse(to) + dayMs; // `until:` is exclusive
  const busy = Date.parse(BUSY_FROM);
  while (cur < end) {
    const isBusy = cur >= busy;
    let next = cur + (DAYS || (isBusy ? 2 : 7)) * dayMs;
    if (!isBusy && next > busy) next = busy;
    if (next > end) next = end;
    out.push({ since: iso(cur), until: iso(next), pages: PAGES || (isBusy ? 3 : 1) });
    cur = next;
  }
  return out;
}

const earliestForum = db.query("SELECT MIN(reportedDate) AS d FROM cases WHERE platform = 'forum'").get()?.d;
const FROM = argVal('from') || earliestForum || '2026-02-14';
const TO = argVal('to') || iso(Date.now());
const WINDOWS = buildWindows(FROM, TO);

const samePersonStmt = db.prepare(
  "SELECT 1 FROM cases WHERE platform = 'x' AND lower(alias) = lower(?) AND externalKey != ? LIMIT 1"
);

const upsertStmt = db.prepare(`
  INSERT INTO cases (
    externalKey, platform, caseCode, alias, displayName, avatarUrl,
    tier, isPaid, setup, sector, usesOAuth, waitHours, status,
    sourceLabel, sourceUrl, reportedDate, likes, followersCount, quote, isCommunity
  ) VALUES (
    $externalKey, $platform, $caseCode, $alias, $displayName, $avatarUrl,
    $tier, $isPaid, $setup, $sector, $usesOAuth, $waitHours, $status,
    $sourceLabel, $sourceUrl, $reportedDate, $likes, $followersCount, $quote, 0
  )
  ON CONFLICT(externalKey) DO UPDATE SET
    avatarUrl = CASE WHEN excluded.avatarUrl != '' THEN excluded.avatarUrl ELSE cases.avatarUrl END,
    followersCount = CASE WHEN excluded.followersCount > 0 THEN excluded.followersCount ELSE cases.followersCount END
`);

function isRelevant(text = '') {
  if (text.length < 28 || /^RT\s+@/i.test(text)) return false;
  const stripped = text.replace(/https?:\/\/\S+/g, '').trim();
  if (stripped.length < 22) return false;
  if (/croli\.net/i.test(text) && !/antigravity\.google\.com/i.test(text)) return false;
  if (!/antigravity/i.test(text)) return false;
  return /403|permission_denied|disable|suspend|ban|appeal|terms\s+of\s+service|\btos\b|locked\s+out|restricted/i.test(text);
}

async function runSearchPage(apiKey, query, cursor) {
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  const body = { query, queryType: 'Latest', max_cost_usd: 0.003 };
  if (cursor) body.cursor = cursor;

  const start = await fetch(`${MONID_API_BASE}/run`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ provider: 'anyapi', endpoint: '/twitter.search', maxCost: 0.004, input: { body } })
  }).then((r) => r.json());

  if (!start.runId) return { items: [], nextCursor: '', error: start.error || start.message || 'no runId' };
  for (let i = 0; i < 30; i++) {
    await Bun.sleep(650);
    const poll = await fetch(`${MONID_API_BASE}/runs/${start.runId}`, { headers }).then((r) => r.json());
    if (poll.status === 'COMPLETED') {
      const node = poll.output?.data && !Array.isArray(poll.output.data) ? poll.output.data : poll.output || {};
      const items = node.items || node.tweets || (Array.isArray(poll.output?.data) ? poll.output.data : []) || [];
      return { items, nextCursor: node.nextCursor || poll.output?.nextCursor || '' };
    }
    if (poll.status === 'FAILED') return { items: [], nextCursor: '', error: poll.error || 'FAILED' };
  }
  return { items: [], nextCursor: '', error: 'timeout' };
}

async function runWindowSearch(apiKey, since, until, pages = 1) {
  const query = `antigravity (403 OR suspended OR disabled OR banned OR appeal OR "Terms of Service") since:${since} until:${until} -filter:retweets`;
  const all = [];
  let cursor = '';
  for (let p = 0; p < pages; p++) {
    const { items, nextCursor, error } = await runSearchPage(apiKey, query, cursor);
    if (error) console.warn(`  [${since}] page ${p + 1}: ${error}`);
    all.push(...items);
    if (!items.length || !nextCursor || nextCursor === cursor) break;
    cursor = nextCursor;
  }
  return all;
}

async function main() {
  console.log(`[Backfill] ${FROM} .. ${TO} in ${WINDOWS.length} windows`);
  if (DRY) {
    for (const w of WINDOWS) console.log(`  ${w.since} .. ${w.until} (pages<=${w.pages})`);
    return;
  }
  const apiKey = getMonidApiKey();
  if (!apiKey) throw new Error('Missing MONID_API_KEY in .env');

  let added = 0;
  let currentMax = db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt;

  for (const { since, until, pages } of WINDOWS) {
    const items = await runWindowSearch(apiKey, since, until, pages);
    let winAdded = 0;

    for (const tw of items) {
      const text = String(tw?.text || '').trim();
      if (!isRelevant(text)) continue;

      const handle = String(tw?.authorUsername || 'x_dev').replace(/^@/, '').trim() || 'x_dev';
      const tweetId = String(tw?.id || '').trim();
      if (!tweetId) continue;
      const externalKey = `x:${tweetId}`;
      const quote = text.replace(/\s+/g, ' ').trim().slice(0, 265);
      if (!assessCase({ platform: 'x', alias: handle, text: quote }).keep) continue;
      if (samePersonStmt.get(`@${handle}`, externalKey)) continue;

      const ex = db.query('SELECT id FROM cases WHERE externalKey = ?').get(externalKey);
      const caseCode = ex ? `#403-${1000 + ex.id}` : `#403-${1001 + currentMax++}`;
      if (!ex) {
        added++;
        winAdded++;
      }

      let avatar = String(tw?.authorImage || '').replace('_normal.', '_400x400.');
      if (!avatar && handle !== 'x_dev') avatar = await resolveXAvatarUrl(handle);

      let reportedDate = since;
      if (typeof tw?.createdUtc === 'number') {
        reportedDate = new Date(tw.createdUtc * 1000).toISOString().slice(0, 10);
      }

      const parsed = classifyReportText(text, '');
      upsertStmt.run({
        $externalKey: externalKey,
        $platform: 'x',
        $caseCode: caseCode,
        $alias: `@${handle}`,
        $displayName: tw?.authorName || handle,
        $avatarUrl: avatar,
        $tier: parsed.tier,
        $isPaid: parsed.isPaid ? 1 : 0,
        $setup: parsed.setup,
        $sector: parsed.sector,
        $usesOAuth: parsed.usesOAuth ? 1 : 0,
        $waitHours: parsed.waitHours,
        $status: parsed.status,
        $sourceLabel: 'X Historical Window (Scheduled)',
        $sourceUrl: `https://x.com/${handle}/status/${tweetId}`,
        $reportedDate: reportedDate,
        $likes: Number(tw?.likeCount || 0),
        $followersCount: Number(tw?.authorFollowers || 0),
        $quote: redactPII(quote)
      });
    }

    console.log(`  [${since} .. ${until}] raw=${items.length} new_relevant=${winAdded}`);
  }

  const total = db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt;
  const xTotal = db.query('SELECT COUNT(*) AS cnt FROM cases WHERE platform = "x"').get().cnt;
  console.log(`[Backfill Complete] Added ${added} historical X reports (total=${total}, xTotal=${xTotal})`);
}

main().catch((err) => {
  console.error('[Backfill Error]:', err);
  process.exit(1);
});
