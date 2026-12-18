#!/usr/bin/env bun
import { sharePreviewHtml } from '../server/shareCard.mjs';
/**
 * Unified Campus-403 Backend API (`bun:sqlite`)
 * - Ingests real Google AI Dev Forum 403 threads (#199195, #198824, #211774, #123014, etc.)
 * - Integrates Monid AI (`https://api.monid.ai/v1/run`) + X Syndication for X posts & Reddit
 * - Resolves & CORS-proxies X / Forum profile avatars (`/api/avatar`) for both WebGL 3D pods & UI
 */

import { mapRow, publicLedger } from '../server/publicLedger.mjs';
import { avatarHandle, avatarSource, isSafeImage } from '../worker/guards.js';
import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import {
  fetchRealDiscourseReports,
  resolveXAvatarUrl,
  resolveXProfile,
  buildFallbackAvatarSvg,
  importSingleXPost,
  syncSocialViaMonid,
  getMonidApiKey
} from './socialIngest.mjs';
import { assessCase, redactPII } from './caseQuality.mjs';
import { GAME_STATS_SCHEMA, GAME_STATS_SELECT, GAME_STATS_UPSERT, readEvents } from './gameStats.mjs';
import { CASES_WITH_LABELS, LABEL_SCHEMA, THREAD_HISTORY_INSERT, THREAD_HISTORY_SCHEMA, THREAD_HISTORY_SELECT, historyStamp } from './labelRead.mjs';

const ROOT = resolve(import.meta.dir, '..');
const DATA_DIR = join(ROOT, 'server/data');
mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(join(DATA_DIR, 'suspensions_v2.sqlite'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
  CREATE TABLE IF NOT EXISTS cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    externalKey TEXT UNIQUE,
    platform TEXT NOT NULL DEFAULT 'forum',
    caseCode TEXT NOT NULL,
    alias TEXT NOT NULL,
    displayName TEXT NOT NULL DEFAULT '',
    avatarUrl TEXT NOT NULL DEFAULT '',
    tier TEXT NOT NULL,
    isPaid INTEGER NOT NULL DEFAULT 0,
    setup TEXT NOT NULL,
    sector TEXT NOT NULL,
    usesOAuth INTEGER NOT NULL DEFAULT 0,
    waitHours INTEGER NOT NULL DEFAULT 72,
    status TEXT NOT NULL,
    sourceLabel TEXT NOT NULL,
    sourceUrl TEXT NOT NULL,
    reportedDate TEXT NOT NULL,
    likes INTEGER NOT NULL DEFAULT 0,
    followersCount INTEGER NOT NULL DEFAULT 0,
    quote TEXT NOT NULL,
    isCommunity INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS thread_stats (
    topicId INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    postsCount INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    likeCount INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT ''
  );
`);

try {
  db.exec('ALTER TABLE cases ADD COLUMN followersCount INTEGER NOT NULL DEFAULT 0;');
} catch {}

const upsertCaseStmt = db.prepare(`
  INSERT INTO cases (
    externalKey, platform, caseCode, alias, displayName, avatarUrl,
    tier, isPaid, setup, sector, usesOAuth, waitHours, status,
    sourceLabel, sourceUrl, reportedDate, likes, followersCount, quote, isCommunity
  ) VALUES (
    $externalKey, $platform, $caseCode, $alias, $displayName, $avatarUrl,
    $tier, $isPaid, $setup, $sector, $usesOAuth, $waitHours, $status,
    $sourceLabel, $sourceUrl, $reportedDate, $likes, $followersCount, $quote, $isCommunity
  )
  ON CONFLICT(externalKey) DO UPDATE SET
    avatarUrl = CASE WHEN excluded.avatarUrl != '' THEN excluded.avatarUrl ELSE cases.avatarUrl END,
    followersCount = CASE WHEN excluded.followersCount > 0 THEN excluded.followersCount ELSE cases.followersCount END,
    likes = excluded.likes,
    status = excluded.status
`);

const upsertThreadStmt = db.prepare(`
  INSERT INTO thread_stats (topicId, title, postsCount, views, likeCount, createdAt, url)
  VALUES ($topicId, $title, $postsCount, $views, $likeCount, $createdAt, $url)
  ON CONFLICT(topicId) DO UPDATE SET
    postsCount = excluded.postsCount,
    views = excluded.views,
    likeCount = excluded.likeCount
`);

// Scraped rows are stored only if they read as a first-person lockout report (see caseQuality.mjs)
// and the person is not already in the ledger on that platform.
const samePersonStmt = db.prepare(
  'SELECT 1 FROM cases WHERE platform = ? AND lower(alias) = lower(?) AND externalKey != ? LIMIT 1'
);
function shouldStoreScraped(r) {
  const platform = r.platform || 'forum';
  if (!assessCase({ platform, alias: r.alias, text: r.quote }).keep) return false;
  return !samePersonStmt.get(platform, r.alias, r.externalKey);
}

async function syncDiscourseIntoDb() {
  const { reports, threadStats } = await fetchRealDiscourseReports();
  let currentMax = db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt;

  const tx = db.transaction(() => {
    for (const ts of threadStats) {
      threadHistoryInsertStmt.run(ts.topicId, historyStamp(), ts.postsCount || 0, ts.views || 0);
      upsertThreadStmt.run({
        $topicId: ts.topicId,
        $title: ts.title,
        $postsCount: ts.postsCount,
        $views: ts.views,
        $likeCount: ts.likeCount,
        $createdAt: ts.createdAt || '',
        $url: ts.url
      });
    }

    for (const r of reports) {
      if (!shouldStoreScraped(r)) continue;
      const exists = db
        .query('SELECT id FROM cases WHERE externalKey = ?')
        .get(r.externalKey);
      const code = exists ? `#403-${1000 + exists.id}` : `#403-${1001 + currentMax++}`;

      upsertCaseStmt.run({
        $externalKey: r.externalKey,
        $platform: r.platform || 'forum',
        $caseCode: code,
        $alias: r.alias,
        $displayName: r.displayName || r.alias,
        $avatarUrl: r.avatarUrl || '',
        $tier: r.tier,
        $isPaid: r.isPaid ? 1 : 0,
        $setup: r.setup,
        $sector: r.sector,
        $usesOAuth: r.usesOAuth ? 1 : 0,
        $waitHours: r.waitHours,
        $status: r.status,
        $sourceLabel: r.sourceLabel,
        $sourceUrl: r.sourceUrl,
        $reportedDate: r.reportedDate,
        $likes: r.likes || 0,
        $followersCount: r.followersCount || 0,
        $quote: redactPII(r.quote),
        $isCommunity: 0
      });
    }
  });

  tx();
  const afterCount = db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt;
  console.log(`[SQLite Sync] Active real reports in database: ${afterCount} (across ${threadStats.length} tracked forum threads)`);
  return { totalCases: afterCount, syncedThreads: threadStats.length };
}

let lastSyncedAt = new Date().toISOString();

async function syncMonidIntoDb(customKey = '') {
  const monidRes = await syncSocialViaMonid(customKey);
  let addedSocial = 0;
  let currentMax = db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt;

  for (const r of monidRes.discovered) {
    if (!shouldStoreScraped(r)) continue;
    const ex = db.query('SELECT id FROM cases WHERE externalKey = ?').get(r.externalKey);
    if (!ex) addedSocial++;
    const code = ex ? `#403-${1000 + ex.id}` : `#403-${1001 + currentMax++}`;
    upsertCaseStmt.run({
      $externalKey: r.externalKey,
      $platform: r.platform,
      $caseCode: code,
      $alias: r.alias,
      $displayName: r.displayName,
      $avatarUrl: r.avatarUrl || '',
      $tier: r.tier,
      $isPaid: r.isPaid ? 1 : 0,
      $setup: r.setup,
      $sector: r.sector,
      $usesOAuth: r.usesOAuth ? 1 : 0,
      $waitHours: r.waitHours,
      $status: r.status,
      $sourceLabel: r.sourceLabel,
      $sourceUrl: r.sourceUrl,
      $reportedDate: r.reportedDate,
      $likes: r.likes || 0,
      $followersCount: r.followersCount || 0,
      $quote: redactPII(r.quote),
      $isCommunity: 0
    });
  }

  lastSyncedAt = new Date().toISOString();
  if (addedSocial > 0) {
    console.log(`[Monid Auto-Sync] Added ${addedSocial} fresh X reports (total: ${db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt})`);
  }
  return { monidConfigured: monidRes.monidConfigured, addedSocial };
}

// Initial boot sync + periodic background auto-refresh (Forum every 15m, Monid X every 30m)
const bootCount = db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt;
if (bootCount === 0) {
  await syncDiscourseIntoDb();
} else {
  syncDiscourseIntoDb().catch(() => {});
}

setInterval(() => {
  syncDiscourseIntoDb()
    .then(() => {
      lastSyncedAt = new Date().toISOString();
    })
    .catch(() => {});
}, 15 * 60 * 1000);

setInterval(() => {
  if (getMonidApiKey()) {
    syncMonidIntoDb().catch(() => {});
  }
}, 30 * 60 * 1000);

db.exec(GAME_STATS_SCHEMA);
const gameStatsUpsertStmt = db.prepare(GAME_STATS_UPSERT);
const gameStatsSelectStmt = db.prepare(GAME_STATS_SELECT);

// Model answers (written by scripts/label-cases.mjs) and thread readings sit beside the reports.
db.exec(LABEL_SCHEMA);
db.exec(THREAD_HISTORY_SCHEMA);
const threadHistoryInsertStmt = db.prepare(THREAD_HISTORY_INSERT);
const threadHistorySelectStmt = db.prepare(THREAD_HISTORY_SELECT);
const selectAllStmt = db.prepare(CASES_WITH_LABELS);

const selectThreadsStmt = db.prepare(`
  SELECT * FROM thread_stats ORDER BY postsCount DESC
`);

function cleanStr(val, maxLen, fallback = '') {
  if (typeof val !== 'string') return fallback;
  return val.trim().replace(/[<>]/g, '').slice(0, maxLen) || fallback;
}

const ALLOWED_TIERS = new Set(['AI Ultra', 'AI Pro', 'Standard']);
const ALLOWED_SETUPS = new Set([
  'Remote Sandbox',
  'Headless CLI',
  'MCP Server',
  'Local IDE',
  'Official IDE',
  'Multi-Workspace',
  'VPN / Network Shift',
  'OAuth Wrapper'
]);

// In-memory binary cache for proxied avatars (fast 0.2ms WebGL + table loads)
const avatarBytesCache = new Map();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm'
};

const isProd = process.env.PRODUCTION === '1';
const port = Number(process.env.PORT || (isProd ? 4030 : 4033));
const distDir = join(ROOT, 'dist');

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

Bun.serve({
  port,
  // This server has none of the Worker's rate limits, so it listens on this machine only.
  // Set HOST=0.0.0.0 to reach it from a phone on the same network.
  hostname: process.env.HOST || '127.0.0.1',
  async fetch(req) {
    const url = new URL(req.url);

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // 1. CORS-Safe Profile Avatar Resolver & Proxy (`/api/avatar?handle=geoff&src=...`)
    if (url.pathname === '/api/avatar' && req.method === 'GET') {
      const handle = avatarHandle(url.searchParams.get('handle')) || 'dev';
      // The same rules as the Worker: known avatar hosts, https, bitmap images only.
      const directSrc = avatarSource(url.searchParams.get('src'));
      const cacheKey = `${handle.toLowerCase()}|${directSrc}`;

      if (avatarBytesCache.has(cacheKey)) {
        const cached = avatarBytesCache.get(cacheKey);
        return new Response(cached.bytes, {
          headers: {
            ...corsHeaders,
            'Content-Type': cached.type,
            'Cache-Control': 'public, max-age=3600'
          }
        });
      }

      const targetImgUrl = directSrc || avatarSource(await resolveXAvatarUrl(handle));

      if (targetImgUrl) {
        try {
          const imgRes = await fetch(targetImgUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(4500)
          });
          if (imgRes.ok) {
            const type = imgRes.headers.get('content-type') || 'image/jpeg';
            if (isSafeImage(type)) {
              const bytes = new Uint8Array(await imgRes.arrayBuffer());
              if (avatarBytesCache.size > 400) avatarBytesCache.clear();
              avatarBytesCache.set(cacheKey, { bytes, type });
              return new Response(bytes, {
                headers: {
                  ...corsHeaders,
                  'Content-Type': type,
                  'Cache-Control': 'public, max-age=3600'
                }
              });
            }
          }
        } catch {}
      }

      const svg = buildFallbackAvatarSvg(handle);
      return new Response(svg, {
        headers: {
          ...corsHeaders,
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=600'
        }
      });
    }

    // 1b. Live X Profile & 10K+ Clout Pass Verifier (`GET /api/x-profile?handle=...`)
    if (url.pathname === '/api/x-profile' && req.method === 'GET') {
      const handle = url.searchParams.get('handle') || '';
      const profile = await resolveXProfile(handle);
      const clean = (profile.handle || handle).replace(/^@/, '') || 'supplicant';
      const avatarProxyUrl = `/api/avatar?handle=${encodeURIComponent(clean)}${
        profile.avatarUrl ? `&src=${encodeURIComponent(profile.avatarUrl)}` : ''
      }`;
      return Response.json(
        {
          ok: true,
          profile: {
            ...profile,
            avatarProxyUrl
          }
        },
        { headers: corsHeaders }
      );
    }

    // Anonymous play counts: the game posts event names, /analytics reads the tallies.
    if (url.pathname === '/api/event' && req.method === 'POST') {
      const batch = readEvents(await req.text());
      if (!batch) return new Response(null, { status: 400, headers: corsHeaders });
      for (const e of batch.events) gameStatsUpsertStmt.run(batch.day, e.name, batch.device, e.count);
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (url.pathname === '/api/analytics' && req.method === 'GET') {
      return Response.json({ generatedAt: new Date().toISOString(), rows: gameStatsSelectStmt.all() }, { headers: corsHeaders });
    }

    // 2. Full Cases + Analytics Feed (`GET /api/cases`)
    if (url.pathname === '/api/cases' && req.method === 'GET') {
      return Response.json(publicLedger(selectAllStmt.all(), selectThreadsStmt.all(), lastSyncedAt, threadHistorySelectStmt.all()), { headers: corsHeaders });
    }

    // 3. Player Pre-Game Suspension Submission with Live X Avatar Lookup (`POST /api/cases`)
    if (url.pathname === '/api/cases' && req.method === 'POST') {
      try {
        const body = await req.json();
        let rawAlias = cleanStr(body.alias, 36, '@anon_dev');
        let sourceUrl = 'https://discuss.ai.google.dev/c/antigravity/64';
        if (typeof body.sourceUrl === 'string' && /^https?:\/\//i.test(body.sourceUrl.trim())) {
          sourceUrl = body.sourceUrl.trim().slice(0, 220);
          // If user pasted an x.com/<handle>/status/... link and left alias default, extract handle!
          const xm = sourceUrl.match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]+)/i);
          if (xm && (rawAlias === '@anon_dev' || !body.alias)) {
            rawAlias = `@${xm[1]}`;
          }
        }
        const alias = rawAlias.startsWith('@') ? rawAlias : `@${rawAlias}`;
        if (!/^@[a-z0-9_.-]{1,35}$/i.test(alias) || !assessCase({platform:'player', alias, text:body.quote}).keep) {
          throw new Error('Use a handle and describe your own lockout.');
        }
        const cleanHandle = alias.slice(1);

        // Resolve real X profile + follower count (>10k Clout Pass!) automatically!
        const xProfile = await resolveXProfile(cleanHandle);
        const resolvedAvatar = xProfile.avatarUrl || (await resolveXAvatarUrl(cleanHandle));
        const followersCount = xProfile.followers || 0;

        const ALLOWED_MODELS = new Set(['Neon', 'Carbon', 'Hydrogen']);
        const lockedModel = ALLOWED_MODELS.has(body.lockedModel) ? body.lockedModel : 'Neon';
        const tier = ALLOWED_TIERS.has(body.tier) ? body.tier : 'AI Ultra';
        const setup = ALLOWED_SETUPS.has(body.setup) ? body.setup : 'Official IDE';
        const usesOAuth = Boolean(body.usesOAuth);
        const waitHours = Math.max(1, Math.min(4000, parseInt(body.waitHours, 10) || 72));
        const status = waitHours > 120 ? `SLA Breached (${Math.round(waitHours / 24)}d Silence)` : 'Appeal Pending (Zero Reply)';
        const quote = cleanStr(
          redactPII(body.quote),
          280,
          `“Please, Sir, can I have my ${lockedModel} access back?” — 403 PERMISSION_DENIED on ${setup} (${tier}). Waiting ${waitHours}h with zero reply.`
        );

        const nextNum = 1001 + db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt;
        const caseCode = `#403-${nextNum}`;
        const today = new Date().toISOString().slice(0, 10);
        const extKey = `player:${Date.now()}:${cleanHandle}`;

        upsertCaseStmt.run({
          $externalKey: extKey,
          $platform: /(?:x|twitter)\.com/i.test(sourceUrl) ? 'x' : 'player',
          $caseCode: caseCode,
          $alias: alias,
          $displayName: cleanHandle,
          $avatarUrl: resolvedAvatar,
          $tier: tier,
          $isPaid: tier !== 'Standard' ? 1 : 0,
          $setup: setup,
          $sector: `LOCKED: ${lockedModel.toUpperCase()}`,
          $usesOAuth: usesOAuth ? 1 : 0,
          $waitHours: waitHours,
          $status: status,
          $sourceLabel: `Workhouse Ledger (${lockedModel})`,
          $sourceUrl: sourceUrl,
          $reportedDate: today,
          $likes: 0,
          $followersCount: followersCount,
          $quote: redactPII(quote),
          $isCommunity: 1
        });

        const created = db.query('SELECT * FROM cases WHERE externalKey = ?').get(extKey);
        return Response.json({ ok: true, caseItem: mapRow(created) }, { status: 201, headers: corsHeaders });
      } catch (err) {
        return Response.json({ ok: false, error: err.message }, { status: 400, headers: corsHeaders });
      }
    }

    // 4. Import Specific X Post URL (`POST /api/import-x`)
    if (url.pathname === '/api/import-x' && req.method === 'POST') {
      try {
        const { url: postUrl } = await req.json();
        const item = await importSingleXPost(postUrl);
        if (!shouldStoreScraped(item)) throw new Error('Use a first-person lockout report from an unlisted account.');
        const nextNum = 1001 + db.query('SELECT COUNT(*) AS cnt FROM cases').get().cnt;
        const existing = db.query('SELECT id, caseCode FROM cases WHERE externalKey = ?').get(item.externalKey);
        const caseCode = existing ? existing.caseCode : `#403-${nextNum}`;

        upsertCaseStmt.run({
          $externalKey: item.externalKey,
          $platform: 'x',
          $caseCode: caseCode,
          $alias: item.alias,
          $displayName: item.displayName,
          $avatarUrl: item.avatarUrl || '',
          $tier: item.tier,
          $isPaid: item.isPaid ? 1 : 0,
          $setup: item.setup,
          $sector: item.sector,
          $usesOAuth: item.usesOAuth ? 1 : 0,
          $waitHours: item.waitHours,
          $status: item.status,
          $sourceLabel: item.sourceLabel,
          $sourceUrl: item.sourceUrl,
          $reportedDate: item.reportedDate,
          $likes: item.likes || 0,
          $followersCount: item.followersCount || 0,
          $quote: redactPII(item.quote),
          $isCommunity: 0
        });

        const saved = db.query('SELECT * FROM cases WHERE externalKey = ?').get(item.externalKey);
        return Response.json({ ok: true, caseItem: mapRow(saved) }, { headers: corsHeaders });
      } catch (err) {
        return Response.json({ ok: false, error: err.message }, { status: 400, headers: corsHeaders });
      }
    }

    // Static serving for production (`/` -> `index.html`, `/data` -> `data.html`)
    if (isProd && existsSync(distDir)) {
      let rel = url.pathname === '/' ? '/index.html' : url.pathname;
      if (rel === '/data') rel = '/data.html';
      const filePath = resolve(join(distDir, rel));
      if (filePath.startsWith(resolve(distDir) + '/') && existsSync(filePath)) {
        const ext = extname(filePath);
        const file = Bun.file(filePath);
        return new Response(ext === '.html' ? sharePreviewHtml(await file.text(), url) : file, {
          headers: { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' }
        });
      }
    }

    return new Response('Not Found', { status: 404, headers: corsHeaders });
  }
});

console.log(`[Campus-403 API v2] Listening on http://127.0.0.1:${port}`);
