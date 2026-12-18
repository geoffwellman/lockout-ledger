import { redactPII } from '../server/caseQuality.mjs';
/**
 * Real Multi-Source Ingestion & Profile Avatar Engine
 * 1. Google AI Developers Forum (`discuss.ai.google.dev` Discourse JSON API):
 *    Pulls real developer 403 suspension posts, avatars, timestamps & thread metadata
 *    from Topics #199195, #198824, #211774, #123014 + 403 search results.
 * 2. Monid AI Social Gateway (`https://api.monid.ai/v1/run`):
 *    - Free Social API (`provider: "sft"`, `endpoint: "/free/reddit/search"`, $0.00)
 *    - X / Twitter endpoints (`litescrape` `/x/post`, `/x/profile`, `search1api` `/search`)
 * 3. X Public Syndication + Unavatar Profile Image Resolver:
 *    Resolves `@handle` profile avatars & `x.com/.../status/...` posts even without keys.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const DISCOURSE_BASE = 'https://discuss.ai.google.dev';
const MONID_API_BASE = 'https://api.monid.ai/v1';

export function getMonidApiKey() {
  if (process.env.MONID_API_KEY) {
    return process.env.MONID_API_KEY.trim().replace(/^["']|["']$/g, '');
  }
  for (const p of [join(ROOT, '.env'), join(ROOT, '..', '.env')]) {
    if (existsSync(p)) {
      const m = readFileSync(p, 'utf8').match(/MONID_API_KEY\s*=\s*([^\s#]+)/);
      if (m && m[1]) return m[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  return '';
}

function stripHtml(html = '') {
  return html
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, ' ')
    .replace(/<pre[\s\S]*?<\/pre>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyReportText(text = '', title = '') {
  const combined = `${title} ${text}`;

  // 1. Account Tier
  let tier = 'Standard';
  if (/\b(ai\s*ultra|google\s*one\s*ultra|\bultra\b)/i.test(combined)) {
    tier = 'AI Ultra';
  } else if (/\b(ai\s*pro|paid\s*pro|pro\s*plan|pro\s*tier|pro\s*sub|gemini\s*advanced|paid\s*account|paying)/i.test(combined)) {
    tier = 'AI Pro';
  }

  // 2. 3rd-Party OAuth / Wrapper heuristic
  const explicitClean =
    /\b(no\s+third[- ]party|never\s+used|official\s+(ide|cli|client)|stock|unmodified|clean\s+install|standard\s+workflow|without\s+any\s+proxy)/i.test(
      combined
    );
  const mentionsWrapper =
    /\b(opencode|cline|roo\s*code|third[- ]party\s*(oauth|wrapper|client|plugin|tool)|unofficial\s*wrapper|token\s*proxy|custom\s*proxy)/i.test(
      combined
    );
  const usesOAuth = mentionsWrapper && !explicitClean;

  // 3. Primary Setup / Trigger Vector
  let setup = 'Official IDE';
  if (usesOAuth) setup = 'OAuth Wrapper';
  else if (/\bmcp\b/i.test(combined)) setup = 'MCP Server';
  else if (/\b(headless|cli\b|command[- ]line|terminal)/i.test(combined)) setup = 'Headless CLI';
  else if (/\b(remote|sandbox|ssh|devcontainer|docker|cloud\s*workstation|vm\b)/i.test(combined)) setup = 'Remote Sandbox';
  else if (/\b(vpn|ip\s*change|network\s*switch|proxy)/i.test(combined)) setup = 'VPN / Network Shift';

  // 4. Wait Hours Extraction
  let waitHours = 72;
  const monthsMatch = combined.match(/(\d+)\s*months?/i);
  const weeksMatch = combined.match(/(\d+)\s*weeks?/i);
  const daysMatch = combined.match(/(\d+)\s*days?/i);
  const hoursMatch = combined.match(/(\d{2,4})\s*(?:hours?|hrs?)/i);

  if (monthsMatch) {
    waitHours = Math.min(2400, parseInt(monthsMatch[1], 10) * 720);
  } else if (weeksMatch) {
    waitHours = Math.min(1500, parseInt(weeksMatch[1], 10) * 168);
  } else if (daysMatch) {
    const d = parseInt(daysMatch[1], 10);
    if (d >= 1 && d <= 180) waitHours = d * 24;
  } else if (hoursMatch) {
    const h = parseInt(hoursMatch[1], 10);
    if (h >= 12 && h <= 2000 && h !== 403) waitHours = h;
  } else if (/nearly\s+a\s+week|week\s+ago/i.test(combined)) {
    waitHours = 168;
  } else if (/no\s+response|still\s+waiting|unanswered|silence/i.test(combined)) {
    waitHours = 120;
  }

  const sectorMap = {
    'Remote Sandbox': 'SANDBOX LAB',
    'Headless CLI': 'CLI FOUNDRY',
    'MCP Server': 'MCP NEXUS',
    'Official IDE': 'IDE ATRIUM',
    'VPN / Network Shift': 'NETWORK GATE',
    'OAuth Wrapper': 'OAUTH QUARANTINE'
  };

  let status = 'Appeal Pending (No Reply)';
  if (/\b(reinstated|restored|resolved|unbanned|fixed\s+my\s+account)\b/i.test(combined)) {
    status = 'Reinstated After Review';
  } else if (waitHours > 120) {
    status = `SLA Breached (${Math.round(waitHours / 24)}d Silence)`;
  } else if (/\b(denied|rejected|automated\s+reply)\b/i.test(combined)) {
    status = 'Automated Denial';
  }

  return {
    tier,
    isPaid: tier !== 'Standard',
    setup,
    sector: sectorMap[setup] || 'SANDBOX LAB',
    usesOAuth,
    waitHours,
    status
  };
}

/**
 * Pulls real posts + avatars + thread stats from `discuss.ai.google.dev`.
 */
export async function fetchRealDiscourseReports() {
  const PRIMARY_TOPICS = [199195, 198824, 211774, 123014, 212172, 212047];
  const reports = [];
  const seenUsersPerTopic = new Set();
  const threadStats = [];

  const headers = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' };

  for (const topicId of PRIMARY_TOPICS) {
    try {
      const res = await fetch(`${DISCOURSE_BASE}/t/${topicId}.json`, { headers });
      if (!res.ok) continue;
      const topic = await res.json();

      threadStats.push({
        topicId,
        title: topic.title,
        postsCount: topic.posts_count || 0,
        views: topic.views || 0,
        likeCount: topic.like_count || 0,
        createdAt: topic.created_at,
        url: `${DISCOURSE_BASE}/t/${topicId}`
      });

      const allPosts = [...(topic.post_stream?.posts || [])];
      const streamIds = topic.post_stream?.stream || [];
      const loadedIds = new Set(allPosts.map((p) => p.id));
      const missingIds = streamIds.filter((id) => !loadedIds.has(id)).slice(0, 160);

      // Fetch additional post batches of 40 so we capture the full discussion thread!
      for (let i = 0; i < missingIds.length; i += 40) {
        const batch = missingIds.slice(i, i + 40);
        const qs = batch.map((id) => `post_ids[]=${id}`).join('&');
        const pRes = await fetch(`${DISCOURSE_BASE}/t/${topicId}/posts.json?${qs}`, { headers });
        if (pRes.ok) {
          const pJson = await pRes.json();
          if (pJson.post_stream?.posts) {
            allPosts.push(...pJson.post_stream.posts);
          }
        }
      }

      for (const post of allPosts) {
        if (post.moderator || post.admin || post.staff) continue;
        const username = post.username || 'forum_dev';
        if (/google|system|bot/i.test(username)) continue;

        const dedupKey = `${topicId}:${username}`;
        if (seenUsersPerTopic.has(dedupKey)) continue;

        const plain = stripHtml(post.cooked || '');
        if (plain.length < 42) continue;
        // Keep posts discussing lockouts, appeals, 403, disabled, pro/ultra, etc.
        if (!/403|disable|suspend|ban|appeal|permission|tos|terms|lock|restrict|ultra|pro|access/i.test(plain + ' ' + topic.title)) {
          continue;
        }

        seenUsersPerTopic.add(dedupKey);
        const parsed = classifyReportText(plain, topic.title);

        let avatarUrl = '';
        if (post.avatar_template) {
          avatarUrl = post.avatar_template.startsWith('http')
            ? post.avatar_template.replace('{size}', '120')
            : `${DISCOURSE_BASE}${post.avatar_template.replace('{size}', '120')}`;
        }

        const excerpt = redactPII(plain).length > 235 ? `${redactPII(plain).slice(0, 232).trim()}...` : redactPII(plain);

        reports.push({
          externalKey: `discourse:${post.id}`,
          platform: 'forum',
          alias: `@${username}`,
          displayName: post.name || username,
          avatarUrl,
          ...parsed,
          sourceLabel: `AI Dev Forum #${topicId}`,
          sourceUrl: `${DISCOURSE_BASE}/t/${topicId}/${post.post_number || 1}`,
          reportedDate: (post.created_at || new Date().toISOString()).slice(0, 10),
          likes: post.like_count || 0,
          quote: excerpt
        });
      }
    } catch (err) {
      console.warn(`[Discourse Sync] Topic ${topicId} warning:`, err.message);
    }
  }

  // Also pull individual 403 Appeal threads via Discourse search.json
  try {
    const sRes = await fetch(
      `${DISCOURSE_BASE}/search.json?q=${encodeURIComponent('antigravity 403 Terms of Service')}`,
      { headers }
    );
    if (sRes.ok) {
      const sJson = await sRes.json();
      const topicMap = new Map((sJson.topics || []).map((t) => [t.id, t]));
      for (const p of sJson.posts || []) {
        const extKey = `discourse:${p.id}`;
        if (reports.some((r) => r.externalKey === extKey)) continue;
        const t = topicMap.get(p.topic_id);
        const plain = stripHtml(p.blurb || '');
        if (plain.length < 40) continue;

        const parsed = classifyReportText(plain, t?.title || '');
        const avatarUrl = p.avatar_template
          ? p.avatar_template.startsWith('http')
            ? p.avatar_template.replace('{size}', '120')
            : `${DISCOURSE_BASE}${p.avatar_template.replace('{size}', '120')}`
          : '';

        reports.push({
          externalKey: extKey,
          platform: 'forum',
          alias: `@${p.username}`,
          displayName: p.name || p.username,
          avatarUrl,
          ...parsed,
          sourceLabel: `AI Dev Forum #${p.topic_id}`,
          sourceUrl: `${DISCOURSE_BASE}/t/${p.topic_id}/${p.post_number || 1}`,
          reportedDate: (p.created_at || new Date().toISOString()).slice(0, 10),
          likes: p.like_count || 0,
          quote: redactPII(plain).length > 235 ? `${redactPII(plain).slice(0, 232).trim()}...` : redactPII(plain)
        });
      }
    }
  } catch (err) {
    console.warn('[Discourse Search] warning:', err.message);
  }

  return { reports, threadStats };
}

/**
 * Resolves an X / Twitter handle's profile image URL using Monid (if key configured) + Unavatar X JSON.
 */
const avatarUrlCache = new Map();

/**
 * Executes a Monid `/v1/run` request and polls `GET /v1/runs/{runId}` when HTTP 202 is returned.
 */
async function runMonidAndWait(monidKey, payload, timeoutMs = 24000) {
  const headers = {
    Authorization: `Bearer ${monidKey}`,
    'Content-Type': 'application/json'
  };

  const res = await fetch(`${MONID_API_BASE}/run`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000)
  });

  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Monid /run HTTP ${res.status}: ${errTxt.slice(0, 180)}`);
  }

  const initial = await res.json();
  if (initial?.output) return initial;
  if (!initial?.runId) return initial;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 550));
    const pollRes = await fetch(`${MONID_API_BASE}/runs/${initial.runId}`, {
      headers,
      signal: AbortSignal.timeout(8000)
    });
    if (!pollRes.ok) continue;
    const poll = await pollRes.json();
    if (poll.status === 'COMPLETED' || poll.status === 'FAILED') {
      return poll;
    }
  }
  throw new Error(`Monid run ${initial.runId} timed out`);
}

const xProfileCache = new Map();

/**
 * Resolves a public X account's live follower count, avatar, and >10k Clout Pass eligibility
 * via Monid `anyapi /twitter.profile` ($0.00011/call, ~0.7s median).
 */
export async function resolveXProfile(rawHandle) {
  const clean = String(rawHandle || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, '')
    .split(/[/?#]/)[0]
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');

  if (!clean) {
    return {
      found: false,
      handle: '',
      displayName: '',
      followers: 0,
      verified: false,
      avatarUrl: '',
      hasCloutPass: false
    };
  }

  const keyLower = clean.toLowerCase();
  if (xProfileCache.has(keyLower)) {
    return xProfileCache.get(keyLower);
  }

  const monidKey = getMonidApiKey();
  if (monidKey) {
    try {
      const run = await runMonidAndWait(
        monidKey,
        {
          provider: 'anyapi',
          endpoint: '/twitter.profile',
          maxCost: 0.003,
          input: {
            body: {
              handle: clean,
              max_cost_usd: 0.002
            }
          }
        },
        12000
      );

      const d = run?.output?.data;
      if (run?.output?.found && d) {
        const followers = Number(d.followers ?? d.followersCount ?? 0) || 0;
        const avatarUrl = String(d.avatarUrl || d.authorImage || '').replace('_normal.', '_400x400.');
        if (avatarUrl && /^https?:\/\//i.test(avatarUrl)) {
          avatarUrlCache.set(keyLower, avatarUrl);
        }
        const profile = {
          found: true,
          handle: d.handle || clean,
          displayName: d.displayName || clean,
          bio: d.bio || '',
          followers,
          verified: Boolean(d.verified),
          avatarUrl,
          hasCloutPass: followers >= 10000
        };
        xProfileCache.set(keyLower, profile);
        return profile;
      }
    } catch (err) {
      console.warn('[Monid /twitter.profile] lookup warning:', err.message);
    }
  }

  // Fallback avatar-only lookup when Monid key is absent or handle not found
  const fallbackAvatar = await resolveXAvatarUrl(clean);
  const fallback = {
    found: Boolean(fallbackAvatar),
    handle: clean,
    displayName: clean,
    bio: '',
    followers: 0,
    verified: false,
    avatarUrl: fallbackAvatar,
    hasCloutPass: false
  };
  return fallback;
}

export async function resolveXAvatarUrl(rawHandle) {
  const clean = String(rawHandle || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, '')
    .split(/[/?#]/)[0]
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');

  if (!clean) return '';
  if (avatarUrlCache.has(clean.toLowerCase())) {
    return avatarUrlCache.get(clean.toLowerCase());
  }

  // 1. Fast keyless Unavatar X JSON lookup (~180ms, returns pbs.twimg.com URL)
  try {
    const res = await fetch(`https://unavatar.io/x/${encodeURIComponent(clean)}?json`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(3800)
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.url && /^https?:\/\//i.test(data.url) && !data.url.includes('fallback')) {
        avatarUrlCache.set(clean.toLowerCase(), data.url);
        return data.url;
      }
    }
  } catch {}

  // 2. Monid X search / user fallback when MONID_API_KEY is configured
  const monidKey = getMonidApiKey();
  if (monidKey) {
    try {
      const run = await runMonidAndWait(
        monidKey,
        {
          provider: 'anyapi',
          endpoint: '/twitter.search',
          maxCost: 0.004,
          input: {
            body: {
              query: `from:${clean}`,
              queryType: 'Latest',
              max_cost_usd: 0.003
            }
          }
        },
        12000
      );
      const item = run?.output?.data?.items?.[0] || run?.output?.items?.[0];
      const img = item?.authorImage || item?.author?.avatar || '';
      if (img && /^https?:\/\//i.test(img)) {
        const hiRes = img.replace('_normal.', '_400x400.');
        avatarUrlCache.set(clean.toLowerCase(), hiRes);
        return hiRes;
      }
    } catch {}
  }

  return '';
}

/**
 * Generates a crisp hard-sci-fi SVG badge avatar when a handle has no public X photo.
 */
export function buildFallbackAvatarSvg(handle = '@dev') {
  const clean = handle.replace(/^@/, '') || 'DEV';
  const initials = clean.slice(0, 2).toUpperCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  const palettes = [
    ['#0ea5e9', '#0369a1'],
    ['#f43f5e', '#9f1239'],
    ['#f59e0b', '#b45309'],
    ['#10b981', '#047857'],
    ['#8b5cf6', '#5b21b6']
  ];
  const [c1, c2] = palettes[hash % palettes.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" fill="#09101e"/>
    <polygon points="60,8 108,34 108,86 60,112 12,86 12,34" fill="url(#g)" opacity="0.28" stroke="${c1}" stroke-width="3"/>
    <text x="60" y="70" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="38" fill="#f8fafc">${initials}</text>
  </svg>`;
}

/**
 * Imports a single X post URL (`https://x.com/<user>/status/<id>`) via Monid AI or X Syndication API.
 */
export async function importSingleXPost(postUrl) {
  const m = String(postUrl || '').match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]+)\/status\/(\d+)/i);
  if (!m) {
    throw new Error('Please enter a valid X post URL (e.g. https://x.com/username/status/123456789)');
  }
  const [, handleFromUrl, tweetId] = m;
  const monidKey = getMonidApiKey();

  // 1. Try Public X Syndication API first (~200ms)
  try {
    const synRes = await fetch(
      `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&token=x`,
      { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
    );
    if (synRes.ok) {
      const syn = await synRes.json();
      if (syn?.text) {
        const user = syn.user?.screen_name || handleFromUrl;
        const avatar =
          syn.user?.profile_image_url_https?.replace('_normal.', '_400x400.') ||
          (await resolveXAvatarUrl(user));
        const cleanText = syn.text.replace(/https?:\/\/t\.co\/\S+/g, '').trim() || syn.text;
        const parsed = classifyReportText(cleanText, '');
        return {
          externalKey: `x:${tweetId}`,
          platform: 'x',
          alias: `@${user}`,
          displayName: syn.user?.name || user,
          avatarUrl: avatar,
          ...parsed,
          sourceLabel: 'X Verified Post',
          sourceUrl: `https://x.com/${user}/status/${tweetId}`,
          reportedDate: (syn.created_at ? new Date(syn.created_at).toISOString() : new Date().toISOString()).slice(0, 10),
          likes: syn.favorite_count || 0,
          quote: redactPII(cleanText).slice(0, 260)
        };
      }
    }
  } catch {}

  // 2. Monid AI `twitterdata.io` `/tweets` fallback when MONID_API_KEY is configured
  if (monidKey) {
    try {
      const run = await runMonidAndWait(
        monidKey,
        {
          provider: 'twitterdata.io',
          endpoint: '/tweets',
          maxCost: 0.003,
          input: { queryParams: { ids: tweetId } }
        },
        15000
      );
      const out = run?.output?.data?.[0] || run?.output?.tweets?.[0] || run?.output;
      const text = out?.text || out?.full_text || '';
      if (text) {
        const user = out?.author?.username || out?.authorUsername || handleFromUrl;
        const avatar =
          (out?.author?.avatar || out?.authorImage || '').replace('_normal.', '_400x400.') ||
          (await resolveXAvatarUrl(user));
        const parsed = classifyReportText(text, '');
        return {
          externalKey: `x:${tweetId}`,
          platform: 'x',
          alias: `@${user.replace(/^@/, '')}`,
          displayName: out?.author?.name || out?.authorName || user,
          avatarUrl: avatar,
          ...parsed,
          sourceLabel: 'X Report (via Monid)',
          sourceUrl: `https://x.com/${user.replace(/^@/, '')}/status/${tweetId}`,
          reportedDate: (out?.created_at ? new Date(out.created_at).toISOString() : new Date().toISOString()).slice(0, 10),
          likes: out?.likeCount || out?.favorite_count || 0,
          quote: redactPII(text).slice(0, 260)
        };
      }
    } catch {}
  }

  throw new Error('Could not fetch X post metadata automatically—check the post URL or MONID_API_KEY.');
}

/**
 * Runs Monid AI `/v1/run` + `/v1/runs/{runId}` polling specifically to find FRESH
 * Google Antigravity 403 / suspension / appeal reports on X!
 * Uses `anyapi` `/twitter.search` (`Latest` + `Top` feeds) with automatic failover
 * to `everyinfra` `/twitter/search`.
 */
export async function syncSocialViaMonid(customKey = '') {
  const monidKey = customKey || getMonidApiKey();
  const discovered = [];
  const seenIds = new Set();
  if (!monidKey) {
    return { monidConfigured: false, discovered };
  }

  const SEARCH_SPECS = [
    {
      query: 'antigravity (403 OR PERMISSION_DENIED OR "antigravity.google.com/appeal" OR "Error ID") -filter:retweets',
      queryType: 'Latest',
      pages: 2
    },
    {
      query: 'antigravity (suspended OR disabled OR banned) (account OR appeal OR ToS OR Google OR Gemini OR Pro OR Ultra) -filter:retweets',
      queryType: 'Latest',
      pages: 2
    },
    {
      query: '("google antigravity" OR "@antigravity") (403 OR suspended OR disabled OR appeal OR "Terms of Service") -filter:retweets',
      queryType: 'Latest',
      pages: 1
    },
    {
      query: 'antigravity (403 OR suspended OR disabled OR "Terms of Service") lang:en -filter:retweets',
      queryType: 'Top',
      pages: 1
    }
  ];

  const extractTweetsAndCursor = (runObj) => {
    const out = runObj?.output ?? runObj?.data ?? runObj;
    if (Array.isArray(out)) return { items: out, nextCursor: '' };
    const dataNode = out?.data && !Array.isArray(out.data) ? out.data : out;
    for (const k of ['items', 'tweets', 'posts', 'results', 'data']) {
      if (Array.isArray(dataNode?.[k])) {
        return {
          items: dataNode[k],
          nextCursor: dataNode.nextCursor || out?.nextCursor || ''
        };
      }
    }
    return { items: [], nextCursor: '' };
  };

  const isRelevantAntigravityReport = (text) => {
    if (!text || text.length < 28) return false;
    if (/^RT\s+@/i.test(text)) return false;
    // Strip URLs to verify there is substantive text beyond a bare link
    const stripped = text.replace(/https?:\/\/\S+/g, '').trim();
    if (stripped.length < 22) return false;
    // Exclude unrelated third-party promo posts that mention multiple tools
    if (/croli\.net/i.test(text) && !/antigravity\.google\.com/i.test(text)) return false;
    if (!/antigravity/i.test(text)) return false;
    if (!/403|permission_denied|disable|suspend|ban|appeal|terms\s+of\s+service|\btos\b|locked\s+out|restricted|风控|封号/i.test(text)) {
      return false;
    }
    return true;
  };

  const ingestTweetItems = async (tweets, viaLabel) => {
    for (const tw of tweets) {
      const rawText = String(tw?.text || tw?.full_text || tw?.content || '').trim();
      if (!isRelevantAntigravityReport(rawText)) continue;

      const rawUser =
        tw?.authorUsername ||
        tw?.author_username ||
        tw?.author?.userName ||
        tw?.author?.username ||
        tw?.user?.screen_name ||
        tw?.username ||
        'x_dev';
      const handle = String(rawUser).replace(/^@/, '').trim() || 'x_dev';
      const tweetId = String(tw?.id || tw?.tweetId || tw?.id_str || '').trim();
      const dedupKey = tweetId || `${handle}:${rawText.slice(0, 32)}`;
      if (seenIds.has(dedupKey)) continue;
      seenIds.add(dedupKey);

      if (tw?.authorImage || tw?.author_avatar_url) {
        const hi = String(tw.authorImage || tw.author_avatar_url).replace('_normal.', '_400x400.');
        if (/^https?:\/\//i.test(hi)) avatarUrlCache.set(handle.toLowerCase(), hi);
      }

      let avatar =
        tw?.authorImage ||
        tw?.author_avatar_url ||
        tw?.author?.avatar ||
        tw?.author?.profilePicture ||
        tw?.user?.profile_image_url_https ||
        '';
      if (avatar) avatar = avatar.replace('_normal.', '_400x400.');
      if (!avatar && handle !== 'x_dev') {
        avatar = await resolveXAvatarUrl(handle);
      }

      const canonicalUrl =
        tweetId && handle !== 'x_dev'
          ? `https://x.com/${handle}/status/${tweetId}`
          : tw?.url || `https://x.com/${handle}`;

      let reportedDate = new Date().toISOString().slice(0, 10);
      if (typeof tw?.createdUtc === 'number') {
        reportedDate = new Date(tw.createdUtc * 1000).toISOString().slice(0, 10);
      } else if (tw?.posted_at || tw?.createdAt || tw?.created_at) {
        const d = new Date(tw.posted_at || tw.createdAt || tw.created_at);
        if (!Number.isNaN(d.getTime())) reportedDate = d.toISOString().slice(0, 10);
      }

      const cleanQuote = redactPII(rawText).replace(/\s+/g, ' ').trim().slice(0, 265);
      const parsed = classifyReportText(rawText, '');

      discovered.push({
        externalKey: `x:${dedupKey}`,
        platform: 'x',
        alias: `@${handle}`,
        displayName: tw?.authorName || tw?.author_name || tw?.author?.name || handle,
        avatarUrl: avatar,
        followersCount: Number(tw?.authorFollowers ?? tw?.author_followers ?? 0) || 0,
        ...parsed,
        sourceLabel: viaLabel,
        sourceUrl: canonicalUrl,
        reportedDate,
        likes: Number(tw?.likeCount ?? tw?.like_count ?? tw?.favorite_count ?? tw?.likes ?? 0),
        quote: cleanQuote
      });
    }
  };

  for (const spec of SEARCH_SPECS) {
    let cursor = '';
    let anyApiWorked = false;

    for (let page = 0; page < spec.pages; page++) {
      try {
        const body = {
          query: spec.query,
          queryType: spec.queryType,
          max_cost_usd: 0.003
        };
        if (cursor) body.cursor = cursor;

        const run = await runMonidAndWait(monidKey, {
          provider: 'anyapi',
          endpoint: '/twitter.search',
          maxCost: 0.005,
          input: { body }
        });

        const { items, nextCursor } = extractTweetsAndCursor(run);
        if (items.length > 0) {
          anyApiWorked = true;
          const before = discovered.length;
          await ingestTweetItems(items, 'X Live Search (Monid)');
          if (!nextCursor || (page > 0 && discovered.length === before)) break;
          cursor = nextCursor;
        } else {
          break;
        }
      } catch (err) {
        console.warn('[Monid anyapi /twitter.search] warning:', err.message);
        break;
      }
    }

    // Automatic failover to `everyinfra` `/twitter/search` if AnyAPI yielded 0 raw items
    if (!anyApiWorked) {
      try {
        const run2 = await runMonidAndWait(monidKey, {
          provider: 'everyinfra',
          endpoint: '/twitter/search',
          maxCost: 0.005,
          input: {
            body: {
              keyword: spec.query,
              sort: 'latest',
              limit: 25
            }
          }
        });
        const { items: items2 } = extractTweetsAndCursor(run2);
        if (items2.length > 0) {
          await ingestTweetItems(items2, 'X Live Search (Monid)');
        }
      } catch (err) {
        console.warn('[Monid everyinfra /twitter/search] warning:', err.message);
      }
    }
  }

  return {
    monidConfigured: true,
    discovered
  };
}
