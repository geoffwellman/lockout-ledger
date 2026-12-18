import { sharePreviewHtml } from '../server/shareCard.mjs';
/**
 * Workhouse 403 — Production Cloudflare Worker (D1 + Static Assets + Cron Triggers)
 * - Serves `/` (Workhouse 403) and `/data` (Telemetry Observatory) from Workers Static Assets
 * - Reads/writes verified Forum + X + Intake reports via Cloudflare D1 (`env.DB`)
 * - Resolves live X avatars & >10K follower Clout Pass using backend secret `env.MONID_API_KEY`
 * - Runs automatic scheduled ingestion every 6 hours via `scheduled()` Cron Trigger
 */

import { mapRow, publicLedger } from '../server/publicLedger.mjs';
import {
  resolveXAvatarUrl,
  resolveXProfile,
  buildFallbackAvatarSvg,
  importSingleXPost,
  fetchDiscourseDelta,
  fetchForumThreadsSince,
  fetchFreshXViaMonid,
  verifyXEngagement
} from './socialIngestWorker.js';
import { assessCase, redactPII, normaliseAlias } from '../server/caseQuality.mjs';
import { GAME_STATS_SCHEMA, GAME_STATS_SELECT, GAME_STATS_UPSERT, MAX_BODY, readEvents } from '../server/gameStats.mjs';
import { LABEL_MODEL, LABEL_VERSION, askLabels, fetchForumPost, labelState } from '../server/caseLabels.mjs';
import {
  CASES_WITH_LABELS,
  LABEL_FAILURE_SCHEMA,
  LABEL_FAILURE_UPSERT,
  LABEL_SCHEMA,
  LABEL_UPSERT,
  MAX_LABEL_ATTEMPTS,
  THREAD_HISTORY_INSERT,
  THREAD_HISTORY_SCHEMA,
  THREAD_HISTORY_SELECT,
  historyStamp
} from '../server/labelRead.mjs';
import {
  DAILY,
  IMAGE_HEADERS,
  MAX_AVATAR_BYTES,
  allow,
  avatarHandle,
  avatarSource,
  cached,
  cleanXHandle,
  crossSite,
  forbidden,
  isSafeImage,
  keep,
  pageHeaders,
  publicError,
  spend,
  tooMany
} from './guards.js';

const LABEL_CRON = '20 * * * *';

// Like the play counts, these two tables are created on first use, so shipping them needs no migration run.
let labelTablesReady = false;
async function labelTables(db) {
  if (!labelTablesReady) {
    await db.batch([db.prepare(LABEL_SCHEMA), db.prepare(THREAD_HISTORY_SCHEMA), db.prepare(LABEL_FAILURE_SCHEMA)]);
    labelTablesReady = true;
  }
  return db;
}

/**
 * Reads the newest reports that have no answers yet and stores what the model says about each.
 * It runs on its own schedule with a small batch, so it never competes with the collection run for
 * outgoing requests. A report the model cannot answer is tried again on later runs, up to a few times, and then
 * left alone. An outage (the forum or the model not answering, a bad key) counts against no report: the run stops
 * early and everything is tried again next hour.
 */
async function labelPendingCases(env, limit = 15) {
  if (!env.DB) return;
  if (!env.OPENROUTER_API_KEY) {
    console.log(JSON.stringify({ event: 'cron_labels_skipped', reason: 'OPENROUTER_API_KEY is not set' }));
    return;
  }
  const db = await labelTables(env.DB);
  const { results: pending = [] } = await db
    .prepare(
      `SELECT c.externalKey, c.platform, c.quote, c.reportedDate FROM cases c
       LEFT JOIN case_labels l ON l.externalKey = c.externalKey AND l.version >= ?
       LEFT JOIN label_failures f ON f.externalKey = c.externalKey AND f.version = ? AND f.attempts >= ?
       WHERE l.externalKey IS NULL AND f.externalKey IS NULL AND c.platform IN ('forum', 'x') AND c.isCommunity = 0
       ORDER BY c.id DESC LIMIT ?`
    )
    .bind(LABEL_VERSION, LABEL_VERSION, MAX_LABEL_ATTEMPTS, limit)
    .all();
  if (!pending.length) return;

  const stmt = db.prepare(LABEL_UPSERT);
  const failStmt = db.prepare(LABEL_FAILURE_UPSERT);
  const writes = [];
  let failed = 0;
  let read = 0;
  let outages = 0;
  let firstError = '';
  let cost = 0;
  for (const row of pending) {
    if (outages >= 3) break;
    try {
      const [, postId] = /^discourse:(\d+)$/.exec(row.externalKey) || [];
      const post = row.platform === 'forum' ? await fetchForumPost(postId, { signal: AbortSignal.timeout(8000) }) : null;
      // The forum did not answer: try again on a later run instead of judging the report from its excerpt.
      if (row.platform === 'forum' && post === null) throw Object.assign(new Error('forum post not fetched'), { transient: true });
      // An X post is stored whole. A forum post is read in full unless it has been deleted since.
      const full = post && post !== 'gone' ? post : null;
      const whole = row.platform === 'x' || !!full;
      const state = labelState({ platform: row.platform, title: full?.title, text: full?.text || row.quote, date: row.reportedDate });
      const answer = await askLabels(env.OPENROUTER_API_KEY, state, { signal: AbortSignal.timeout(20000) });
      cost += answer.cost;
      writes.push(stmt.bind(row.externalKey, LABEL_VERSION, LABEL_MODEL, new Date().toISOString(), whole ? 1 : 0, JSON.stringify(answer.labels)));
      read++;
      outages = 0;
    } catch (err) {
      failed++;
      const message = String(err?.message || err).slice(0, 160);
      if (!firstError) firstError = message;
      // A timeout or a network error is thrown by fetch itself, with no status to read.
      const outage = err?.transient === true || err?.name === 'TimeoutError' || err?.name === 'AbortError' || err instanceof TypeError;
      if (outage) outages++;
      else writes.push(failStmt.bind(row.externalKey, LABEL_VERSION, message, new Date().toISOString()));
    }
  }
  if (writes.length) await db.batch(writes);
  console.log(JSON.stringify({ event: 'cron_labels', pending: pending.length, read, failed, stoppedEarly: outages >= 3, firstError, cost: Math.round(cost * 1e5) / 1e5 }));
}

// The play-count table is created on first use, so shipping it needs no migration run.
let gameStatsReady = false;
async function gameStats(db) {
  if (!gameStatsReady) {
    await db.prepare(GAME_STATS_SCHEMA).run();
    gameStatsReady = true;
  }
  return db;
}

// Play counts share the database's daily write allowance with the reports, so they must never use it up.
// On a busy day only a share of the batches is stored, each weighted to stand for the ones skipped:
// the totals stay right on average while the writes stay bounded.
// The measure is every event stored today, so a flood of any one event slows the writes just the same.
let statsLoad = { day: '', events: 0, at: 0 };
async function statsWeight(db, day) {
  if (statsLoad.day !== day || Date.now() - statsLoad.at > 60000) {
    const row = await db.prepare('SELECT COALESCE(SUM(count), 0) AS n FROM game_stats WHERE day = ?').bind(day).first();
    statsLoad = { day, events: Number(row?.n || 0), at: Date.now() };
  }
  return statsLoad.events < 20000 ? 1 : statsLoad.events < 200000 ? 10 : 100;
}

const ALLOWED_TIERS = new Set(['AI Ultra', 'AI Pro', 'Standard']);
const ALLOWED_MODELS = new Set(['Neon', 'Carbon', 'Hydrogen']);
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

function cleanStr(val, maxLen, fallback = '') {
  if (typeof val !== 'string') return fallback;
  return val.trim().replace(/[<>]/g, '').slice(0, maxLen) || fallback;
}

// Scraped rows are stored only if they read as a first-person lockout report (see caseQuality.mjs)
// and the person is not already in the ledger on that platform. In-game submissions pass through.
async function filterScrapedForStorage(db, items) {
  const { results = [] } = await db.prepare('SELECT platform, alias, externalKey FROM cases').all();
  const owner = new Map(results.map((r) => [`${r.platform}:${normaliseAlias(r.alias)}`, r.externalKey]));
  const out = [];
  for (const r of items) {
    const platform = r.platform || 'forum';
    const quote = redactPII(r.quote);
    if (platform === 'player') {
      out.push({ ...r, quote });
      continue;
    }
    if (!assessCase({ platform, alias: r.alias, text: r.quote, threadStarter: r.threadStarter === true }).keep) continue;
    const key = `${platform}:${normaliseAlias(r.alias)}`;
    const held = owner.get(key);
    if (held && held !== r.externalKey) continue;
    owner.set(key, r.externalKey);
    out.push({ ...r, quote });
  }
  return out;
}

async function upsertCasesD1(db, rawItems) {
  const items = await filterScrapedForStorage(db, rawItems);
  if (!items.length) return;
  // Rows already stored keep their case number. New rows continue from the highest number in use,
  // so a sync that mostly re-reads known posts neither reuses a number nor burns through them.
  const { results: stored = [] } = await db.prepare('SELECT externalKey, caseCode FROM cases').all();
  const codeOf = new Map(stored.map((r) => [r.externalKey, r.caseCode]));
  let nextNum = 1 + stored.reduce((top, r) => Math.max(top, Number((String(r.caseCode).match(/(\d+)$/) || [0, 0])[1])), 1000);

  const stmt = db.prepare(`
    INSERT INTO cases (
      externalKey, platform, caseCode, alias, displayName, avatarUrl,
      tier, isPaid, setup, sector, usesOAuth, waitHours, status,
      sourceLabel, sourceUrl, reportedDate, likes, followersCount, quote, isCommunity
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(externalKey) DO UPDATE SET
      avatarUrl = CASE WHEN excluded.avatarUrl != '' THEN excluded.avatarUrl ELSE cases.avatarUrl END,
      followersCount = CASE WHEN excluded.followersCount > 0 THEN excluded.followersCount ELSE cases.followersCount END,
      likes = excluded.likes,
      status = excluded.status
  `);

  const batch = items.map((r) =>
    stmt.bind(
      r.externalKey,
      r.platform || 'forum',
      codeOf.get(r.externalKey) || `#403-${nextNum++}`,
      r.alias,
      r.displayName || r.alias,
      r.avatarUrl || '',
      r.tier,
      r.isPaid ? 1 : 0,
      r.setup,
      r.sector,
      r.usesOAuth ? 1 : 0,
      r.waitHours,
      r.status,
      r.sourceLabel,
      r.sourceUrl,
      r.reportedDate,
      r.likes || 0,
      r.followersCount || 0,
      r.quote,
      r.isCommunity ? 1 : 0
    )
  );

  // Chunk D1 batch writes safely in groups of 50
  for (let i = 0; i < batch.length; i += 50) {
    await db.batch(batch.slice(i, i + 50));
  }
}

async function runScheduledSync(env) {
  if (!env.DB) return;
  const { reports, threadStats } = await fetchDiscourseDelta();

  if (threadStats.length > 0) {
    const tStmt = env.DB.prepare(`
      INSERT INTO thread_stats (topicId, title, postsCount, views, likeCount, createdAt, url)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(topicId) DO UPDATE SET
        postsCount = excluded.postsCount,
        views = excluded.views,
        likeCount = excluded.likeCount
    `);
    await env.DB.batch(
      threadStats.map((t) =>
        tStmt.bind(t.topicId, t.title, t.postsCount, t.views, t.likeCount, t.createdAt, t.url)
      )
    );
    // Keep each reading, so the page can show how the threads have grown.
    try {
      const db = await labelTables(env.DB);
      const at = historyStamp();
      const hStmt = db.prepare(THREAD_HISTORY_INSERT);
      await db.batch(threadStats.map((t) => hStmt.bind(t.topicId, at, t.postsCount || 0, t.views || 0)));
    } catch (err) {
      console.log(JSON.stringify({ event: 'cron_thread_history_failed', error: String(err?.message || err) }));
    }
  }

  // The forum is saved before the X search starts, so a slow or failed X run cannot cost the forum its update.
  let threads = [];
  try {
    threads = await fetchForumThreadsSince(3);
  } catch (err) {
    console.log(JSON.stringify({ event: 'cron_forum_threads_failed', error: String(err?.message || err) }));
  }
  // Threads go first: where one person has both, their own thread is the better report than a reply.
  await upsertCasesD1(env.DB, [...threads, ...reports]);

  let xReports = [];
  try {
    xReports = await fetchFreshXViaMonid(env.MONID_API_KEY || '');
    await upsertCasesD1(env.DB, xReports);
  } catch (err) {
    console.log(JSON.stringify({ event: 'cron_x_failed', error: String(err?.message || err) }));
  }
  console.log(JSON.stringify({ event: 'cron_sync_complete', forum: reports.length, forumThreads: threads.length, x: xReports.length }));
}

/**
 * A profile lookup costs money. Each handle is asked for once and the answer kept at the edge,
 * and the day's total is capped. Past the cap the free lookup still finds the picture, without a follower count.
 * Resolves null when this visitor has asked for too many in the last minute.
 */
async function lookupXProfile(handle, { request, env, ctx, origin, limited = true }) {
  if (!handle) return resolveXProfile('', '');
  const key = new Request(`${origin}/api/x-profile?handle=${handle.toLowerCase()}`);
  const hit = await cached(key);
  if (hit) return hit.json();
  if (limited && !(await allow(env.RL_PAID, 'profile', request))) return null;
  const paid = !!env.MONID_API_KEY && (await spend(env.DB, 'x_profile'));
  const profile = await resolveXProfile(handle, paid ? env.MONID_API_KEY : '');
  // An answer with a follower count came from the paid lookup and is worth keeping for hours.
  keep(ctx, key, Response.json(profile), profile.followers > 0 ? 21600 : 600);
  return profile;
}

const casesKey = (origin) => new Request(`${origin}/api/cases`);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 1. Avatar proxy (`GET /api/avatar`). It fetches only from the hosts the avatars come from, passes on
    // bitmap images only, and sends headers that stop any answer from running as a page.
    if (url.pathname === '/api/avatar' && request.method === 'GET') {
      const handle = avatarHandle(url.searchParams.get('handle')) || 'dev';
      const src = avatarSource(url.searchParams.get('src'));
      // One cache entry per picture, whatever else is in the query string.
      const cacheKey = new Request(`${url.origin}/api/avatar?v=2&handle=${handle.toLowerCase()}&src=${encodeURIComponent(src)}`);
      const kept = await cached(cacheKey);
      if (kept) return kept;

      const fallback = (cacheControl) =>
        new Response(buildFallbackAvatarSvg(handle), {
          headers: { ...CORS_HEADERS, ...IMAGE_HEADERS, 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': cacheControl }
        });
      if (!(await allow(env.RL_AVATAR, 'avatar', request))) return fallback('no-store');

      const target = src || avatarSource(await resolveXAvatarUrl(handle));
      if (target) {
        try {
          const imgRes = await fetch(target, {
            headers: { 'User-Agent': 'Workhouse403/2.0' },
            signal: AbortSignal.timeout(4500)
          });
          const type = imgRes.headers.get('content-type') || '';
          const size = Number(imgRes.headers.get('content-length') || 0);
          // The stated size is checked first, and the real one once the picture has been read.
          const bytes = imgRes.ok && isSafeImage(type) && size <= MAX_AVATAR_BYTES ? await imgRes.arrayBuffer() : null;
          if (bytes && bytes.byteLength <= MAX_AVATAR_BYTES) {
            const resp = new Response(bytes, {
              headers: { ...CORS_HEADERS, ...IMAGE_HEADERS, 'Content-Type': type, 'Cache-Control': 'public, max-age=3600' }
            });
            return keep(ctx, cacheKey, resp, 3600);
          }
        } catch {}
      }

      return keep(ctx, cacheKey, fallback('public, max-age=600'), 600);
    }

    // 2. X profile and 10K clout pass (`GET /api/x-profile`). Only the site's own pages may ask.
    if (url.pathname === '/api/x-profile' && request.method === 'GET') {
      if (crossSite(request)) return forbidden();
      const handle = cleanXHandle(url.searchParams.get('handle'));
      const profile = await lookupXProfile(handle, { request, env, ctx, origin: url.origin });
      if (!profile) return tooMany();
      const clean = cleanXHandle(profile.handle) || handle || 'supplicant';
      const src = avatarSource(profile.avatarUrl);
      const avatarProxyUrl = `/api/avatar?handle=${encodeURIComponent(clean)}${src ? `&src=${encodeURIComponent(src)}` : ''}`;
      return Response.json({ ok: true, profile: { ...profile, avatarProxyUrl } }, { headers: { 'Cache-Control': 'public, max-age=300' } });
    }

    // 2b. Checks for a public post that mentions the game (`GET /api/verify-engagement`). A paid search.
    if (url.pathname === '/api/verify-engagement' && request.method === 'GET') {
      if (crossSite(request)) return forbidden();
      const handle = cleanXHandle(url.searchParams.get('handle'));
      const answer = (result, seconds) => Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': `public, max-age=${seconds}` } });
      if (!handle) return answer({ verified: false, handle: '', reason: 'Enter your X @handle first.' }, 0);
      const key = new Request(`${url.origin}/api/verify-engagement?handle=${handle.toLowerCase()}`);
      const hit = await cached(key);
      if (hit) return hit;
      if (!(await allow(env.RL_PAID, 'verify', request))) return tooMany();
      if (!env.MONID_API_KEY || !(await spend(env.DB, 'x_verify'))) {
        return answer({ verified: false, handle, reason: 'Verification is not available right now. Try again later.' }, 0);
      }
      const result = await verifyXEngagement(handle, env.MONID_API_KEY);
      return keep(ctx, key, answer(result, result.verified ? 300 : 0), result.verified ? 3600 : 30);
    }

    // Anonymous play counts: the game posts event names, /analytics reads the tallies.
    if (url.pathname === '/api/event' && request.method === 'POST') {
      // Only the site's own pages may add to the counts.
      if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
      if (!(await allow(env.RL_API, 'event', request))) return tooMany();
      // A real batch is a few hundred bytes. Anything without a small stated size is refused unread.
      const size = Number(request.headers.get('Content-Length'));
      if (!(size > 0 && size <= MAX_BODY)) return new Response(null, { status: 413 });
      const batch = readEvents(await request.text());
      if (!batch) return new Response(null, { status: 400 });
      if (batch.events.length) {
        const db = await gameStats(env.DB);
        const weight = await statsWeight(db, batch.day);
        if (weight === 1 || Math.random() * weight < 1) {
          const stmt = db.prepare(GAME_STATS_UPSERT);
          await db.batch(batch.events.map((e) => stmt.bind(batch.day, e.name, batch.device, e.count * weight)));
        }
      }
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/api/analytics' && request.method === 'GET') {
      // Kept at the edge for half a minute, so a burst of requests reads the database once.
      const key = new Request(`${url.origin}/api/analytics`);
      const hit = await cached(key);
      if (hit) return hit;
      if (!(await allow(env.RL_API, 'analytics', request))) return tooMany();
      const db = await gameStats(env.DB);
      const { results } = await db.prepare(GAME_STATS_SELECT).all();
      const resp = Response.json(
        { generatedAt: new Date().toISOString(), rows: results || [] },
        { headers: { ...CORS_HEADERS, 'Cache-Control': 'public, max-age=15' } }
      );
      return keep(ctx, key, resp, 30);
    }

    // 3. Read Full Cases & Segmented Analytics from D1 (`GET /api/cases`)
    if (url.pathname === '/api/cases' && request.method === 'GET') {
      // Every report is read to build this answer, so it is kept at the edge for half a minute.
      const hit = await cached(casesKey(url.origin));
      if (hit) return hit;
      if (!(await allow(env.RL_API, 'cases', request))) return tooMany();
      const threadsQuery = env.DB.prepare('SELECT * FROM thread_stats ORDER BY postsCount DESC');
      let caseRows, threadRows, historyRows;
      try {
        const db = await labelTables(env.DB);
        [{ results: caseRows }, { results: threadRows }, { results: historyRows }] = await Promise.all([
          db.prepare(CASES_WITH_LABELS).all(),
          threadsQuery.all(),
          db.prepare(THREAD_HISTORY_SELECT).all()
        ]);
      } catch (err) {
        // The reports must still load if the answers or the thread readings cannot be read.
        console.log(JSON.stringify({ event: 'cases_without_labels', error: String(err?.message || err) }));
        [{ results: caseRows }, { results: threadRows }] = await Promise.all([
          env.DB.prepare('SELECT * FROM cases ORDER BY isCommunity DESC, reportedDate DESC, id DESC').all(),
          threadsQuery.all()
        ]);
        historyRows = [];
      }
      const resp = Response.json(
        publicLedger(caseRows || [], threadRows || [], undefined, historyRows || []),
        { headers: { ...CORS_HEADERS, 'Cache-Control': 'public, max-age=30' } }
      );
      return keep(ctx, casesKey(url.origin), resp, 30);
    }

    // 4. Pre-Game Suspension Intake (`POST /api/cases`)
    if (url.pathname === '/api/cases' && request.method === 'POST') {
      // Only the site's own pages may write, a few times a minute for each visitor.
      if (request.headers.get('Origin') !== url.origin) return forbidden();
      if (!(await allow(env.RL_WRITE, 'submit', request))) return tooMany();
      try {
        const body = await request.json();
        const rawAlias = cleanStr(body.alias, 36, '@anon_dev');
        const alias = rawAlias.startsWith('@') ? rawAlias : `@${rawAlias}`;
        if (!/^@[a-z0-9_.-]{1,35}$/i.test(alias) || !assessCase({platform:'player', alias, text:body.quote}).keep) {
          throw new Error('Use a handle and describe your own lockout.');
        }
        const cleanHandle = alias.slice(1);

        if (!(await spend(env.DB, 'submit'))) throw new Error('New reports are paused for today. Please try again tomorrow.');

        const xProfile = await lookupXProfile(cleanXHandle(cleanHandle), { request, env, ctx, origin: url.origin, limited: false });
        const lockedModel = ALLOWED_MODELS.has(body.lockedModel) ? body.lockedModel : 'Neon';
        const tier = ALLOWED_TIERS.has(body.tier) ? body.tier : 'Standard';
        const setup = ALLOWED_SETUPS.has(body.setup) ? body.setup : 'Official IDE';
        const usesOAuth = Boolean(body.usesOAuth);
        const waitHours = Math.max(1, Math.min(4000, parseInt(body.waitHours, 10) || 72));
        const status = waitHours > 120 ? `SLA Breached (${Math.round(waitHours / 24)}d Silence)` : 'Appeal Pending (Zero Reply)';
        const quote = cleanStr(
          redactPII(body.quote),
          280,
          `“Please, Sir, can I have my access back?” — 403 PERMISSION_DENIED with zero explanation.`
        );
        const extKey = `player:${crypto.randomUUID()}`;
        const today = new Date().toISOString().slice(0, 10);

        await upsertCasesD1(env.DB, [
          {
            externalKey: extKey,
            platform: 'player',
            alias,
            displayName: xProfile.displayName || cleanHandle,
            avatarUrl: xProfile.avatarUrl || '',
            tier,
            isPaid: tier !== 'Standard',
            setup,
            sector: `LOCKED: ${lockedModel.toUpperCase()}`,
            usesOAuth,
            waitHours,
            status,
            sourceLabel: `Workhouse Ledger (${lockedModel})`,
            sourceUrl: 'https://discuss.ai.google.dev/c/antigravity/64',
            reportedDate: today,
            likes: 0,
            followersCount: xProfile.followers || 0,
            quote,
            isCommunity: true
          }
        ]);

        const created = await env.DB.prepare('SELECT * FROM cases WHERE externalKey = ?').bind(extKey).first();
        ctx.waitUntil(caches.default.delete(casesKey(url.origin)));
        return Response.json({ ok: true, caseItem: mapRow(created) }, { status: 201, headers: CORS_HEADERS });
      } catch (err) {
        return Response.json({ ok: false, error: publicError(err, 'submit') }, { status: 400, headers: CORS_HEADERS });
      }
    }

    // 5. Submit Individual X Post URL (`POST /api/import-x`)
    if (url.pathname === '/api/import-x' && request.method === 'POST') {
      if (request.headers.get('Origin') !== url.origin) return forbidden();
      if (!(await allow(env.RL_WRITE, 'import', request))) return tooMany();
      try {
        const { url: postUrl } = await request.json();
        if (!/(?:x|twitter)\.com\/[a-zA-Z0-9_]+\/status\/\d+/i.test(String(postUrl || ''))) {
          throw new Error('Please enter a valid X post URL (e.g. https://x.com/username/status/123456789)');
        }
        // The free lookup first. The paid one is used only when that fails, and only within the day's allowance.
        let item;
        try {
          item = await importSingleXPost(postUrl, '');
        } catch (err) {
          if (!env.MONID_API_KEY || !(await spend(env.DB, 'x_import'))) throw err;
          try {
            item = await importSingleXPost(postUrl, env.MONID_API_KEY);
          } catch (paidErr) {
            // The person adding the post is told what the free lookup found. The provider's own error stays in the log.
            console.log(JSON.stringify({ event: 'import_paid_failed', error: String(paidErr?.message || paidErr).slice(0, 160) }));
            throw err;
          }
        }
        if (!assessCase({platform:'x', alias:item.alias, text:item.quote}).keep) throw new Error('Please use a first-person lockout report.');
        // Counted only for a post worth saving, so made-up links cannot use up the day's allowance.
        if (!(await spend(env.DB, 'import'))) throw new Error('New reports are paused for today. Please try again tomorrow.');
        await upsertCasesD1(env.DB, [{ ...item, isCommunity: false }]);
        const saved = await env.DB.prepare('SELECT * FROM cases WHERE externalKey = ?').bind(item.externalKey).first();
        if (!saved) throw new Error('This account is already listed.');
        ctx.waitUntil(caches.default.delete(casesKey(url.origin)));
        return Response.json({ ok: true, caseItem: mapRow(saved) }, { headers: CORS_HEADERS });
      } catch (err) {
        return Response.json({ ok: false, error: publicError(err, 'import') }, { status: 400, headers: CORS_HEADERS });
      }
    }

    // 6. Static Assets Routing (Cloudflare Static Assets serves `/` and `/data` cleanly)
    const asset = await env.ASSETS.fetch(request);
    if (request.method !== 'GET' || !asset.headers.get('Content-Type')?.includes('text/html')) return asset;
    const headers = new Headers(asset.headers);
    for (const key of ['content-length', 'content-encoding', 'etag']) headers.delete(key);
    for (const [key, value] of Object.entries(pageHeaders())) headers.set(key, value);
    return new Response(sharePreviewHtml(await asset.text(), url), {status:asset.status, headers});
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(controller.cron === LABEL_CRON ? labelPendingCases(env) : runScheduledSync(env));
  }
};
