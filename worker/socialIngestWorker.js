import { redactPII } from '../server/caseQuality.mjs';
import { FORUM_BASE, THREAD_TERMS, isForumStaffName, threadStarterFields } from '../server/forumThreads.mjs';
/**
 * Cloudflare Workers-compatible Discourse + Monid X Ingestion & Profile Resolver.
 * Zero Node filesystem calls, zero module-level request state, strict secret passing via `env.MONID_API_KEY`.
 */

const DISCOURSE_BASE = 'https://discuss.ai.google.dev';
const MONID_API_BASE = 'https://api.monid.ai/v1';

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

  let tier = 'Standard';
  if (/\b(ai\s*ultra|google\s*one\s*ultra|\bultra\b|\$200|\$250|20x)\b/i.test(combined)) {
    tier = 'AI Ultra';
  } else if (/\b(ai\s*pro|paid\s*pro|pro\s*plan|pro\s*tier|pro\s*sub|gemini\s*advanced|paid\s*account|paying)\b/i.test(combined)) {
    tier = 'AI Pro';
  }

  const explicitClean =
    /\b(no\s+third[- ]party|never\s+used|official\s+(ide|cli|client)|stock|unmodified|clean\s+install|standard\s+workflow|without\s+any\s+proxy)\b/i.test(
      combined
    );
  const mentionsWrapper =
    /\b(opencode|cline|roo\s*code|cliproxyapi|third[- ]party\s*(oauth|wrapper|client|plugin|tool|app)|unofficial\s*wrapper|token\s*proxy|custom\s*proxy)\b/i.test(
      combined
    );
  const usesOAuth = mentionsWrapper && !explicitClean;

  let setup = 'Official IDE';
  if (usesOAuth) setup = 'OAuth Wrapper';
  else if (/\bmcp\b/i.test(combined)) setup = 'MCP Server';
  else if (/\b(headless|cli\b|command[- ]line|terminal)/i.test(combined)) setup = 'Headless CLI';
  else if (/\b(remote|sandbox|ssh|devcontainer|docker|cloud\s*workstation|vm\b)/i.test(combined)) setup = 'Remote Sandbox';
  else if (/\b(vpn|ip\s*change|network\s*switch|proxy)/i.test(combined)) setup = 'VPN / Network Shift';

  let waitHours = 72;
  const monthsMatch = combined.match(/(\d+)\s*months?/i);
  const weeksMatch = combined.match(/(\d+)\s*weeks?/i);
  const daysMatch = combined.match(/(\d+)\s*days?/i);
  const hoursMatch = combined.match(/(\d{2,4})\s*(?:hours?|hrs?)/i);

  if (monthsMatch) waitHours = Math.min(2400, parseInt(monthsMatch[1], 10) * 720);
  else if (weeksMatch) waitHours = Math.min(1500, parseInt(weeksMatch[1], 10) * 168);
  else if (daysMatch) {
    const d = parseInt(daysMatch[1], 10);
    if (d >= 1 && d <= 180) waitHours = d * 24;
  } else if (hoursMatch) {
    const h = parseInt(hoursMatch[1], 10);
    if (h >= 12 && h <= 2000 && h !== 403) waitHours = h;
  } else if (/nearly\s+a\s+week|week\s+ago/i.test(combined)) waitHours = 168;
  else if (/no\s+response|still\s+waiting|unanswered|silence/i.test(combined)) waitHours = 120;

  const sectorMap = {
    'Remote Sandbox': 'SANDBOX LAB',
    'Headless CLI': 'CLI FOUNDRY',
    'MCP Server': 'MCP NEXUS',
    'Official IDE': 'IDE ATRIUM',
    'VPN / Network Shift': 'NETWORK GATE',
    'OAuth Wrapper': 'OAUTH QUARANTINE'
  };

  let status = 'Appeal Pending (No Reply)';
  if (/\b(reinstated|restored|resolved|unbanned|fixed\s+my\s+account)\b/i.test(combined)) status = 'Reinstated After Review';
  else if (waitHours > 120) status = `SLA Breached (${Math.round(waitHours / 24)}d Silence)`;
  else if (/\b(denied|rejected|automated\s+reply)\b/i.test(combined)) status = 'Automated Denial';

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

async function runMonidAndWait(monidKey, payload, timeoutMs = 18000) {
  const headers = {
    Authorization: `Bearer ${monidKey}`,
    'Content-Type': 'application/json'
  };

  const res = await fetch(`${MONID_API_BASE}/run`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000)
  });

  if (!res.ok) throw new Error(`Monid /run HTTP ${res.status}`);
  const initial = await res.json();
  if (initial?.output) return initial;
  if (!initial?.runId) return initial;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 550));
    const pollRes = await fetch(`${MONID_API_BASE}/runs/${initial.runId}`, {
      headers,
      signal: AbortSignal.timeout(7000)
    });
    if (!pollRes.ok) continue;
    const poll = await pollRes.json();
    if (poll.status === 'COMPLETED' || poll.status === 'FAILED') return poll;
  }
  throw new Error('Monid run timed out');
}

export async function resolveXAvatarUrl(rawHandle) {
  const clean = String(rawHandle || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, '')
    .split(/[/?#]/)[0]
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');
  if (!clean) return '';

  try {
    const res = await fetch(`https://unavatar.io/x/${encodeURIComponent(clean)}?json`, {
      headers: { 'User-Agent': 'Workhouse403/2.0' },
      signal: AbortSignal.timeout(3500)
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.url && /^https?:\/\//i.test(data.url) && !data.url.includes('fallback')) {
        return data.url;
      }
    }
  } catch {}
  return '';
}

export async function resolveXProfile(rawHandle, monidKey = '') {
  const clean = String(rawHandle || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, '')
    .split(/[/?#]/)[0]
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');

  if (!clean) {
    return { found: false, handle: '', displayName: '', followers: 0, verified: false, avatarUrl: '', hasCloutPass: false };
  }

  if (monidKey) {
    try {
      const run = await runMonidAndWait(
        monidKey,
        {
          provider: 'anyapi',
          endpoint: '/twitter.profile',
          maxCost: 0.003,
          input: { body: { handle: clean, max_cost_usd: 0.002 } }
        },
        10000
      );
      const d = run?.output?.data;
      if (run?.output?.found && d) {
        const followers = Number(d.followers ?? d.followersCount ?? 0) || 0;
        const avatarUrl = String(d.avatarUrl || '').replace('_normal.', '_400x400.');
        return {
          found: true,
          handle: d.handle || clean,
          displayName: d.displayName || clean,
          followers,
          verified: Boolean(d.verified),
          avatarUrl,
          hasCloutPass: followers >= 10000
        };
      }
    } catch {}
  }

  const avatarUrl = await resolveXAvatarUrl(clean);
  return {
    found: Boolean(avatarUrl),
    handle: clean,
    displayName: clean,
    followers: 0,
    verified: false,
    avatarUrl,
    hasCloutPass: false
  };
}

export function buildFallbackAvatarSvg(handle = '@dev') {
  const clean = String(handle).replace(/^@/, '') || 'DEV';
  const initials = (clean.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || '?').toUpperCase();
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
    <rect width="120" height="120" fill="#09101e"/>
    <polygon points="60,8 108,34 108,86 60,112 12,86 12,34" fill="${c1}" opacity="0.28" stroke="${c2}" stroke-width="3"/>
    <text x="60" y="70" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="38" fill="#f8fafc">${initials}</text>
  </svg>`;
}

export async function importSingleXPost(postUrl, monidKey = '') {
  const m = String(postUrl || '').match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]+)\/status\/(\d+)/i);
  if (!m) throw new Error('Please enter a valid X post URL (e.g. https://x.com/username/status/123456789)');
  const [, handleFromUrl, tweetId] = m;

  try {
    const synRes = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&token=x`, {
      headers: { 'User-Agent': 'Workhouse403/2.0' },
      signal: AbortSignal.timeout(5000)
    });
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
          followersCount: 0,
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

  if (monidKey) {
    const run = await runMonidAndWait(
      monidKey,
      {
        provider: 'twitterdata.io',
        endpoint: '/tweets',
        maxCost: 0.003,
        input: { queryParams: { ids: tweetId } }
      },
      12000
    );
    const out = run?.output?.data?.[0] || run?.output?.tweets?.[0] || run?.output;
    const text = out?.text || out?.full_text || '';
    if (text) {
      const user = out?.author?.username || out?.authorUsername || handleFromUrl;
      const avatar = (out?.author?.avatar || out?.authorImage || '').replace('_normal.', '_400x400.');
      const parsed = classifyReportText(text, '');
      return {
        externalKey: `x:${tweetId}`,
        platform: 'x',
        alias: `@${user.replace(/^@/, '')}`,
        displayName: out?.author?.name || out?.authorName || user,
        avatarUrl: avatar,
        followersCount: Number(out?.authorFollowers || 0),
        ...parsed,
        sourceLabel: 'X Submitted Post',
        sourceUrl: `https://x.com/${user.replace(/^@/, '')}/status/${tweetId}`,
        reportedDate: (out?.created_at ? new Date(out.created_at).toISOString() : new Date().toISOString()).slice(0, 10),
        likes: Number(out?.likeCount || 0),
        quote: redactPII(text).slice(0, 260)
      };
    }
  }

  throw new Error('Could not fetch X post metadata automatically—check the post URL.');
}

export async function fetchDiscourseDelta() {
  const PRIMARY_TOPICS = [199195, 198824, 211774, 123014, 212172, 212047];
  const reports = [];
  const threadStats = [];
  const headers = { 'User-Agent': 'Workhouse403/2.0' };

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
        createdAt: topic.created_at || '',
        url: `${DISCOURSE_BASE}/t/${topicId}`
      });

      for (const post of topic.post_stream?.posts || []) {
        if (post.moderator || post.admin || post.staff) continue;
        const username = post.username || 'forum_dev';
        if (/google|system|bot/i.test(username)) continue;
        const plain = stripHtml(post.cooked || '');
        if (plain.length < 42) continue;
        const parsed = classifyReportText(plain, topic.title);
        const avatarUrl = post.avatar_template
          ? post.avatar_template.startsWith('http')
            ? post.avatar_template.replace('{size}', '120')
            : `${DISCOURSE_BASE}${post.avatar_template.replace('{size}', '120')}`
          : '';
        reports.push({
          externalKey: `discourse:${post.id}`,
          platform: 'forum',
          alias: `@${username}`,
          displayName: post.name || username,
          avatarUrl,
          followersCount: 0,
          ...parsed,
          sourceLabel: `AI Dev Forum #${topicId}`,
          sourceUrl: `${DISCOURSE_BASE}/t/${topicId}/${post.post_number || 1}`,
          reportedDate: (post.created_at || new Date().toISOString()).slice(0, 10),
          likes: post.like_count || 0,
          quote: redactPII(plain).length > 235 ? `${redactPII(plain).slice(0, 232).trim()}...` : redactPII(plain)
        });
      }
    } catch {}
  }

  return { reports, threadStats };
}

/**
 * New lockout threads from the last few days, found with the forum's public search.
 * The megathreads above only give their first page, and most people open a thread of their own,
 * so this search is what keeps the forum count current between manual imports.
 * It looks back further than the gap between runs, so one failed run loses nothing; rows are keyed by post id.
 */
export async function fetchForumThreadsSince(days = 3) {
  const after = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const headers = { 'User-Agent': 'Workhouse403/2.0' };
  const reports = [];
  const seen = new Set();

  for (const term of THREAD_TERMS) {
    for (let page = 1; page <= 2; page++) {
      let json = null;
      try {
        const q = encodeURIComponent(`${term} in:first after:${after} order:latest`);
        const res = await fetch(`${FORUM_BASE}/search.json?q=${q}&page=${page}`, { headers, signal: AbortSignal.timeout(9000) });
        if (res.ok) json = await res.json();
      } catch {}
      // The forum allows about one search a second.
      await new Promise((r) => setTimeout(r, 900));
      if (!json) break;
      const topics = new Map((json.topics || []).map((t) => [t.id, t]));
      const posts = json.posts || [];
      for (const post of posts) {
        if (seen.has(post.id)) continue;
        seen.add(post.id);
        // One odd post must not cost the run every thread found so far.
        try {
        const hit = threadStarterFields(post, topics.get(post.topic_id));
        if (!hit || isForumStaffName(hit.username)) continue;
        const clean = redactPII(hit.text);
        reports.push({
          externalKey: hit.externalKey,
          platform: 'forum',
          alias: `@${hit.username}`,
          displayName: redactPII(post.name || hit.username),
          avatarUrl: hit.avatarUrl,
          followersCount: 0,
          ...classifyReportText(hit.text, hit.title),
          sourceLabel: hit.sourceLabel,
          sourceUrl: hit.sourceUrl,
          reportedDate: hit.date || after,
          likes: hit.likes,
          quote: clean.length > 235 ? `${clean.slice(0, 232).trim()}...` : clean,
          threadStarter: true
        });
        } catch {
          continue;
        }
      }
      if (posts.length < 50) break;
    }
  }
  return reports;
}

export async function fetchFreshXViaMonid(monidKey) {
  if (!monidKey) return [];
  const discovered = [];
  const queries = [
    'antigravity (403 OR PERMISSION_DENIED OR "antigravity.google.com/appeal" OR "Error ID") -filter:retweets',
    'antigravity (suspended OR disabled OR banned) (account OR appeal OR ToS OR Google OR Neon) -filter:retweets'
  ];

  for (const query of queries) {
    try {
      const run = await runMonidAndWait(monidKey, {
        provider: 'anyapi',
        endpoint: '/twitter.search',
        maxCost: 0.004,
        input: { body: { query, queryType: 'Latest', max_cost_usd: 0.003 } }
      });
      const items = run?.output?.data?.items || run?.output?.items || [];
      for (const tw of items) {
        const text = String(tw?.text || '').trim();
        if (text.length < 28 || /^RT\s+@/i.test(text)) continue;
        if (!/antigravity/i.test(text) || !/403|permission|disable|suspend|ban|appeal|terms|\btos\b/i.test(text)) continue;
        const handle = String(tw?.authorUsername || 'x_dev').replace(/^@/, '').trim() || 'x_dev';
        const tweetId = String(tw?.id || '').trim();
        if (!tweetId) continue;
        const parsed = classifyReportText(text, '');
        const reportedDate =
          typeof tw?.createdUtc === 'number'
            ? new Date(tw.createdUtc * 1000).toISOString().slice(0, 10)
            : new Date().toISOString().slice(0, 10);

        discovered.push({
          externalKey: `x:${tweetId}`,
          platform: 'x',
          alias: `@${handle}`,
          displayName: tw?.authorName || handle,
          avatarUrl: String(tw?.authorImage || '').replace('_normal.', '_400x400.'),
          followersCount: Number(tw?.authorFollowers || 0),
          ...parsed,
          sourceLabel: 'X Scheduled Search',
          sourceUrl: `https://x.com/${handle}/status/${tweetId}`,
          reportedDate,
          likes: Number(tw?.likeCount || 0),
          quote: redactPII(text).replace(/\s+/g, ' ').trim().slice(0, 265)
        });
      }
    } catch {}
  }

  return discovered;
}

export async function verifyXEngagement(rawHandle, monidKey = '') {
  const clean = String(rawHandle || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, '')
    .split(/[/?#]/)[0]
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');

  if (!clean) return { verified: false, handle: '', reason: 'Enter your X @handle first.' };
  if (!monidKey) return { verified: false, handle: clean, reason: 'Backend verification key not configured.' };

  const query = `from:${clean} (@geoffwellman OR "antigravity 403" OR "workhouse 403" OR "agy-suspension-game")`;
  try {
    const run = await runMonidAndWait(
      monidKey,
      {
        provider: 'anyapi',
        endpoint: '/twitter.search',
        maxCost: 0.004,
        input: { body: { query, queryType: 'Latest', max_cost_usd: 0.003 } }
      },
      12000
    );
    const items = run?.output?.data?.items || run?.output?.items || [];
    const match = items.find((tw) => {
      const author = String(tw?.authorUsername || '').replace(/^@/, '').toLowerCase();
      const text = String(tw?.text || '');
      return author === clean.toLowerCase() && /geoffwellman|antigravity\s*403|workhouse\s*403|agy-suspension-game/i.test(text);
    });
    if (match) {
      return {
        verified: true,
        handle: clean,
        tweetId: String(match.id || ''),
        tweetUrl: match.id ? `https://x.com/${clean}/status/${match.id}` : `https://x.com/${clean}`,
        text: String(match.text || '').slice(0, 180)
      };
    }
    return {
      verified: false,
      handle: clean,
      reason: `No public post from @${clean} tagging @geoffwellman or Antigravity 403 found yet. Post on X, wait ~10s, and click Verify again!`
    };
  } catch (err) {
    console.log(JSON.stringify({ event: 'verify_failed', error: String(err?.message || err).slice(0, 160) }));
    return { verified: false, handle: clean, reason: 'Verification check timed out. Try again shortly.' };
  }
}
