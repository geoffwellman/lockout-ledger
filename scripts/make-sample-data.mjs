#!/usr/bin/env bun
/**
 * Writes the fictional sample reports that ship with this repository:
 *
 *   sample-data/suspensions.json   the list the pages show when no API is running
 *   sample-data/seed.sql           the same reports as rows for a local D1 database
 *
 * Nothing here comes from a real post. Every handle starts with "fictional_" and is longer than an
 * X handle can be. The output is the same on every run, so a change to this file shows up as a clear diff.
 *
 *   bun run sample:data
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { publicLedger, publishableRows } from '../server/publicLedger.mjs';

const ROOT = resolve(import.meta.dir, '..');
const COUNT = 240;
const FIRST_DAY = Date.UTC(2026, 8, 20);
const DAYS = 87;
const GENERATED_AT = '2026-12-15T00:00:00.000Z';

const STEMS = [
  'kessler_dev', 'rust_orbital', 'sandbox_architect', 'tensor_smith', 'wasm_pilot', 'shader_craft',
  'cli_purist', 'monorepo_lead', 'devops_nomad', 'kernel_weaver', 'astro_coder', 'edge_worker',
  'query_planner', 'pixel_mason', 'lint_warden', 'cache_miss', 'night_deployer', 'schema_gardener',
  'packet_shepherd', 'yaml_wrangler', 'mutex_holder', 'heap_tender', 'socket_scribe', 'branch_keeper'
];

const QUOTES = {
  official: [
    'My Antigravity account was disabled this morning with a 403 PERMISSION_DENIED. I only use the official IDE and I have no idea which rule I broke.',
    'I pay for AI Pro and my Antigravity access was suspended in the middle of a build. I submitted the appeal form four days ago and I have heard nothing.',
    'I got the "This service has been disabled in this account" message in Antigravity yesterday. I filed my one appeal and I am still waiting for a reply.',
    'My account was banned from Antigravity for a Terms of Service violation, but nobody will tell me which term. I am still being billed for AI Ultra.',
    'I was locked out of Antigravity after the last update. I have never used anything except the stock editor, and my appeal has had no answer for a week.',
    'I am a student and my Antigravity account was suspended with no warning. I use it for coursework only. I appealed on Monday and I am still locked out.',
    'My Antigravity account got a 403 two weeks ago. I sent the appeal the same day, and since then I have received one automated email and nothing else.',
    'I lost access to Antigravity on my work account and my whole project is stuck. I have appealed and I cannot find a way to reach a person.',
    'My Antigravity access was disabled again, only days after my first appeal was approved. I have not changed anything about how I use it.',
    'I opened Antigravity today and my account is suspended. The error only says Terms of Service. I have submitted an appeal and I am hoping for a reply.'
  ],
  cli: [
    'I was running the Antigravity command line tool in a script when my account was disabled with a 403. I have appealed and I am waiting.',
    'My Antigravity account was suspended after I ran a few long headless sessions overnight. I did not know that was a problem, and I have appealed.'
  ],
  thirdParty: [
    'I signed in to a third-party coding tool with my Antigravity account for one afternoon and my account was banned. I have removed the tool and appealed.',
    'My Antigravity account was disabled after I tried a community sign-in wrapper. I stopped using it straight away, and I have asked for a review.',
    'I used an open-source agent with my Antigravity subscription and got a 403 the next day. I did not know it was against the rules, and I have appealed.'
  ],
  network: [
    'My Antigravity account was suspended the day after I travelled and signed in over a VPN. I have explained this in my appeal and I have had no reply.'
  ]
};

const SETUPS = [
  { setup: 'Official IDE', sector: 'IDE ATRIUM', pool: 'official', share: 0.7 },
  { setup: 'Headless CLI', sector: 'CLI FOUNDRY', pool: 'cli', share: 0.14 },
  { setup: 'OAuth Wrapper', sector: 'OAUTH QUARANTINE', pool: 'thirdParty', share: 0.12 },
  { setup: 'VPN / Network Shift', sector: 'NETWORK GATE', pool: 'network', share: 0.04 }
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(403);
const pick = (list) => list[Math.floor(rng() * list.length)];

function pickSetup() {
  let roll = rng();
  for (const s of SETUPS) {
    if (roll < s.share) return s;
    roll -= s.share;
  }
  return SETUPS[0];
}

const rows = [];
for (let i = 0; i < COUNT; i++) {
  const n = String(i + 1).padStart(3, '0');
  const { setup, sector, pool } = pickSetup();
  const tierRoll = rng();
  const tier = tierRoll < 0.12 ? 'AI Ultra' : tierRoll < 0.3 ? 'AI Pro' : 'Standard';
  const waitHours = Math.floor(20 + Math.pow(rng(), 1.4) * 240);
  const statusRoll = rng();
  const status =
    statusRoll < 0.05 ? 'Reinstated After Review'
    : statusRoll < 0.09 ? 'Automated Denial'
    : waitHours > 144 ? 'SLA Breached (' + Math.floor(waitHours / 24) + 'd Silence)'
    : 'Appeal Pending (No Reply)';
  // More reports towards the end of the period, as in the real tally.
  const day = Math.floor(DAYS * Math.sqrt(rng()));
  const onX = rng() < 0.18;
  rows.push({
    id: i + 1,
    externalKey: 'sample:' + n,
    platform: onX ? 'x' : 'forum',
    caseCode: '#403-S' + n,
    alias: '@fictional_' + STEMS[i % STEMS.length] + '_' + n,
    displayName: 'Sample reporter ' + n,
    avatarUrl: '',
    tier,
    isPaid: tier === 'Standard' ? 0 : 1,
    setup,
    sector,
    usesOAuth: setup === 'OAuth Wrapper' ? 1 : 0,
    waitHours,
    status,
    sourceLabel: 'Fictional sample',
    sourceUrl: '',
    reportedDate: new Date(FIRST_DAY + day * 86400000).toISOString().slice(0, 10),
    likes: onX ? Math.floor(rng() * 40) : 0,
    followersCount: onX ? Math.floor(rng() * 3000) : 0,
    quote: pick(QUOTES[pool]),
    isCommunity: 0
  });
}

const threads = [
  { topicId: 900001, title: 'Sample thread: account disabled with no stated reason', postsCount: 212, views: 18400, likeCount: 301, createdAt: '2026-09-22T09:00:00.000Z', url: '' },
  { topicId: 900002, title: 'Sample thread: appeals with no reply', postsCount: 148, views: 11250, likeCount: 187, createdAt: '2026-10-19T09:00:00.000Z', url: '' },
  { topicId: 900003, title: 'Sample thread: locked out after the November update', postsCount: 96, views: 7300, likeCount: 122, createdAt: '2026-11-08T09:00:00.000Z', url: '' }
];

const kept = publishableRows(rows);
if (kept.length !== rows.length) {
  throw new Error((rows.length - kept.length) + ' sample reports would be filtered out by server/caseQuality.mjs. Reword them so the samples match what the site publishes.');
}

const esc = (v) => "'" + String(v ?? '').replace(/'/g, "''") + "'";
const sql = ['-- Fictional sample reports. Written by scripts/make-sample-data.mjs; do not edit by hand.'];
for (const t of threads) {
  sql.push('INSERT OR REPLACE INTO thread_stats (topicId, title, postsCount, views, likeCount, createdAt, url) VALUES (' +
    [t.topicId, esc(t.title), t.postsCount, t.views, t.likeCount, esc(t.createdAt), esc(t.url)].join(', ') + ');');
}
for (const c of rows) {
  sql.push('INSERT OR IGNORE INTO cases (externalKey, platform, caseCode, alias, displayName, avatarUrl, tier, isPaid, setup, sector, usesOAuth, waitHours, status, sourceLabel, sourceUrl, reportedDate, likes, followersCount, quote, isCommunity) VALUES (' +
    [esc(c.externalKey), esc(c.platform), esc(c.caseCode), esc(c.alias), esc(c.displayName), esc(c.avatarUrl), esc(c.tier), c.isPaid, esc(c.setup), esc(c.sector),
      c.usesOAuth, c.waitHours, esc(c.status), esc(c.sourceLabel), esc(c.sourceUrl), esc(c.reportedDate), c.likes, c.followersCount, esc(c.quote), c.isCommunity].join(', ') + ');');
}

const outDir = join(ROOT, 'sample-data');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'seed.sql'), sql.join('\n') + '\n');
writeFileSync(join(outDir, 'suspensions.json'), JSON.stringify({ sample: true, generatedAt: GENERATED_AT, ...publicLedger(rows, threads, GENERATED_AT) }));
console.log('[sample] Wrote ' + rows.length + ' fictional reports and ' + threads.length + ' threads -> ' + outDir);
