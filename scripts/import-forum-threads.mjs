#!/usr/bin/env bun
/**
 * Imports Antigravity lockout and appeal THREADS from the Google AI Developers Forum.
 *
 * The regular sync reads a handful of megathreads plus one capped search (about 50 results), which
 * undercounts badly: most people open their own thread. This script searches thread-starting posts
 * (`in:first`) in short date windows so no window runs into the search result cap, keeps the ones
 * whose title or excerpt reads as a lockout or appeal, and stores one report per forum user.
 *
 *   bun run scripts/import-forum-threads.mjs               from the earliest forum report to today
 *   --from=YYYY-MM-DD --to=YYYY-MM-DD                      override the range
 *   --dry                                                  search and filter, print counts, write nothing
 *
 * Public data only. No API key. About 1 request a second.
 */
import { Database } from 'bun:sqlite';
import { join, resolve } from 'node:path';
import { classifyReportText } from '../server/socialIngest.mjs';
import { assessCase, redactPII } from '../server/caseQuality.mjs';
import { FORUM_BASE as BASE, THREAD_TERMS as TERMS, isForumStaffName, threadStarterFields } from '../server/forumThreads.mjs';

const ROOT = resolve(import.meta.dir, '..');
const argv = process.argv.slice(2);
const argVal = (name) => (argv.find((a) => a.startsWith(`--${name}=`)) || '').split('=')[1] || '';
const DRY = argv.includes('--dry');
const db = DRY ? new Database(join(ROOT, 'server/data/suspensions_v2.sqlite'), { readonly: true }) : new Database(join(ROOT, 'server/data/suspensions_v2.sqlite'));
db.exec('PRAGMA busy_timeout = 8000');

const dayMs = 86400000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const BUSY_FROM = '2026-11-01';
const MAX_PAGES = 10;

const earliest = db.query("SELECT MIN(reportedDate) AS d FROM cases WHERE platform = 'forum'").get()?.d;
const FROM = argVal('from') || earliest || '2026-02-14';
const TO = argVal('to') || iso(Date.now());

function buildWindows(from, to) {
  const out = [];
  let cur = Date.parse(from);
  const end = Date.parse(to) + dayMs;
  const busy = Date.parse(BUSY_FROM);
  while (cur < end) {
    const isBusy = cur >= busy;
    let next = cur + (isBusy ? 2 : 10) * dayMs;
    if (!isBusy && next > busy) next = busy;
    if (next > end) next = end;
    // Half-open windows: Discourse's after:D includes day D and before:D excludes it.
    out.push({ after: iso(cur), before: iso(next) });
    cur = next;
  }
  return out;
}

// redactPII removes full, half-masked and cut-off email addresses.
const scrub = redactPII;

async function search(q, page) {
  const url = `${BASE}/search.json?q=${encodeURIComponent(q)}&page=${page}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (research script)' } });
      if (res.ok) return await res.json();
      await Bun.sleep(res.status === 429 ? 20000 : 3000);
    } catch {
      await Bun.sleep(3000);
    }
  }
  return null;
}

const samePersonStmt = db.prepare("SELECT 1 FROM cases WHERE platform = 'forum' AND lower(alias) = lower(?) AND externalKey != ? LIMIT 1");
const existsStmt = db.prepare('SELECT id FROM cases WHERE externalKey = ?');
const insertStmt = DRY ? null : db.prepare(`
  INSERT INTO cases (
    externalKey, platform, caseCode, alias, displayName, avatarUrl,
    tier, isPaid, setup, sector, usesOAuth, waitHours, status,
    sourceLabel, sourceUrl, reportedDate, likes, followersCount, quote, isCommunity
  ) VALUES (
    $externalKey, 'forum', $caseCode, $alias, $displayName, $avatarUrl,
    $tier, $isPaid, $setup, $sector, $usesOAuth, $waitHours, $status,
    $sourceLabel, $sourceUrl, $reportedDate, $likes, 0, $quote, 0
  )
  ON CONFLICT(externalKey) DO NOTHING
`);

async function main() {
  const windows = buildWindows(FROM, TO);
  console.log(`[Forum threads] ${FROM} .. ${TO} in ${windows.length} windows${DRY ? ' (dry run)' : ''}`);
  const seenPosts = new Set();
  const seenPeople = new Set();
  const tally = { found: 0, notLockout: 0, rejected: 0, samePerson: 0, existing: 0, added: 0, capped: 0, failed: 0 };
  const byMonth = {};
  // Continue the visible case numbers from the highest one in use (row ids have gaps from upserts).
  let nextNum = Math.max(1000, ...db.query('SELECT caseCode FROM cases').all().map((r) => Number((String(r.caseCode).match(/(\d+)$/) || [0, 0])[1]))) + 1;

  for (const w of windows) {
    let winAdded = 0;
    for (const term of TERMS) {
      for (let page = 1; page <= MAX_PAGES; page++) {
        const json = await search(`${term} in:first after:${w.after} before:${w.before}`, page);
        await Bun.sleep(900);
        if (!json) { tally.failed++; console.warn(`  search failed, window incomplete: ${w.after} "${term}" page ${page}`); break; }
        const topics = new Map((json.topics || []).map((t) => [t.id, t]));
        const posts = json.posts || [];
        for (const p of posts) {
          if (seenPosts.has(p.id)) continue;
          seenPosts.add(p.id);
          const t = topics.get(p.topic_id);
          if (!t || (p.post_number || 1) !== 1) continue;
          tally.found++;
          const hit = threadStarterFields(p, t);
          if (!hit) { tally.notLockout++; continue; }

          const { title, username, text } = hit;
          const alias = '@' + username;
          const verdict = assessCase({ platform: 'forum', alias, text, threadStarter: true });
          if (!verdict.keep || isForumStaffName(username)) { tally.rejected++; continue; }

          const externalKey = hit.externalKey;
          if (existsStmt.get(externalKey)) { tally.existing++; seenPeople.add(alias.toLowerCase()); continue; }
          if (seenPeople.has(alias.toLowerCase()) || samePersonStmt.get(alias, externalKey)) { tally.samePerson++; continue; }
          seenPeople.add(alias.toLowerCase());

          const clean = scrub(text);
          const quote = clean.length > 235 ? clean.slice(0, 232).trim() + '...' : clean;
          const parsed = classifyReportText(text, title);
          const avatarUrl = hit.avatarUrl;
          const reportedDate = hit.date || w.after;
          byMonth[reportedDate.slice(0, 7)] = (byMonth[reportedDate.slice(0, 7)] || 0) + 1;
          tally.added++;
          winAdded++;
          if (DRY) continue;
          insertStmt.run({
            $externalKey: externalKey,
            $caseCode: '#403-' + nextNum++,
            $alias: alias,
            $displayName: scrub(p.name || username),
            $avatarUrl: avatarUrl,
            $tier: parsed.tier,
            $isPaid: parsed.isPaid ? 1 : 0,
            $setup: parsed.setup,
            $sector: parsed.sector,
            $usesOAuth: parsed.usesOAuth ? 1 : 0,
            $waitHours: parsed.waitHours,
            $status: parsed.status,
            $sourceLabel: 'AI Dev Forum thread #' + p.topic_id,
            $sourceUrl: BASE + '/t/' + p.topic_id + '/1',
            $reportedDate: reportedDate,
            $likes: Number(p.like_count || 0),
            $quote: quote
          });
        }
        if (posts.length < 50) break;
        if (page === MAX_PAGES) tally.capped++;
      }
    }
    console.log(`  [${w.after} .. ${w.before}] new=${winAdded}`);
  }
  console.log('[Forum threads] ' + JSON.stringify(tally));
  console.log('[Forum threads] new by month ' + JSON.stringify(byMonth));
}

main().catch((err) => {
  console.error('[Forum threads error]', err);
  process.exit(1);
});
