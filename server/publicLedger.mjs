import { assessCase, isThreadStarterRow, normaliseAlias, redactPII } from './caseQuality.mjs';
import { isNotOwnReport, readLabels } from './labelRead.mjs';

// Also apply on read so legacy rows and manually imported posts cannot bypass moderation.
export function sanitizeFields(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => {
    if (typeof value !== 'string') return [key, value];
    if (key === 'url' || key.endsWith('Url')) {
      let decoded;
      try { decoded = decodeURIComponent(value); } catch { return [key, '']; }
      return [key, /^https?:\/\//i.test(value) && redactPII(decoded) === decoded ? value : ''];
    }
    return [key, redactPII(value)];
  }));
}

export function publishableRows(rows) {
  const seen = new Set();
  return rows.filter((row) => {
    const {platform, alias, quote} = row;
    const key = platform + ':' + normaliseAlias(alias);
    if (seen.has(key) || redactPII(alias) !== alias || !assessCase({platform, alias, text: quote, threadStarter: isThreadStarterRow(row)}).keep) return false;
    // The model read the whole post and is confident it is not the author's own lockout. In-game reports are not read.
    if (platform !== 'player' && isNotOwnReport(row.labelsJson, row.labelsWhole)) return false;
    seen.add(key);
    return true;
  });
}

export function publicLedger(rows, threadRows, synced, threadHistory = []) {
  const cases = publishableRows(rows).map(mapRow);
  const meta = buildAnalytics(cases, threadRows.map(sanitizeFields), synced);
  meta.threadHistory = threadHistory.map((h) => ({ topicId: h.topicId, at: String(h.at), views: Number(h.views) || 0, postsCount: Number(h.postsCount) || 0 }));
  return { cases, meta };
}

export function mapRow(row) {
  const r = sanitizeFields(row);
  const cleanHandle = String(r.alias || '').replace(/^@|^u\//, '');
  const avatarProxy = `/api/avatar?handle=${encodeURIComponent(cleanHandle)}${
    r.avatarUrl ? `&src=${encodeURIComponent(r.avatarUrl)}` : ''
  }`;
  return {
    dbId: r.id,
    id: r.caseCode,
    platform: r.platform,
    alias: r.alias,
    displayName: r.displayName || r.alias,
    avatarUrl: avatarProxy,
    rawAvatarUrl: r.avatarUrl || '',
    tier: r.tier,
    isPaid: Boolean(r.isPaid),
    setup: r.setup,
    sector: r.sector,
    usesOAuth: Boolean(r.usesOAuth),
    waitHours: r.waitHours,
    status: r.status,
    sourceLabel: r.sourceLabel,
    sourceUrl: r.sourceUrl,
    date: r.reportedDate,
    likes: r.likes || 0,
    followersCount: r.followersCount || 0,
    hasCloutPass: (r.followersCount || 0) >= 10000,
    quote: r.quote,
    isCommunity: Boolean(r.isCommunity),
    labels: readLabels(row.labelsJson)
  };
}

export function buildAnalytics(cases, threads, lastSyncedAt = new Date().toISOString()) {
  const total = cases.length;
  const totalWaitHours = cases.reduce((s, c) => s + c.waitHours, 0);
  const paidCount = cases.filter((c) => c.isPaid).length;
  const cleanCount = cases.filter((c) => !c.usesOAuth).length;
  const communityCount = cases.filter((c) => c.isCommunity).length;
  const xCount = cases.filter((c) => c.platform === 'x').length;
  const slaBreachCount = cases.filter((c) => c.waitHours > 72).length;

  const sortedWaits = cases.map((c) => c.waitHours).sort((a, b) => a - b);
  const medianWaitHours = sortedWaits.length ? sortedWaits[Math.floor(sortedWaits.length / 2)] : 72;

  const countBy = (fn) => {
    const map = {};
    for (const c of cases) {
      const k = fn(c);
      map[k] = (map[k] || 0) + 1;
    }
    return map;
  };

  const byDateSeg = {};
  for (const c of cases) {
    if (!c.date) continue;
    if (!byDateSeg[c.date]) byDateSeg[c.date] = { date: c.date, total: 0, forum: 0, x: 0, intake: 0 };
    byDateSeg[c.date].total++;
    if (c.isCommunity) byDateSeg[c.date].intake++;
    else if (c.platform === 'x') byDateSeg[c.date].x++;
    else byDateSeg[c.date].forum++;
  }
  const timeline = Object.values(byDateSeg)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-28);

  const dateBounds = (arr) => {
    const dates = arr.map((c) => c.date).filter(Boolean).sort();
    return { count: arr.length, firstDate: dates[0] || '', lastDate: dates[dates.length - 1] || '' };
  };

  return {
    total,
    totalWaitHours,
    medianWaitHours,
    paidCount,
    paidPct: total ? Math.round((paidCount / total) * 100) : 0,
    cleanCount,
    cleanPct: total ? Math.round((cleanCount / total) * 100) : 0,
    slaBreachCount,
    slaBreachPct: total ? Math.round((slaBreachCount / total) * 100) : 0,
    communityCount,
    xCount,
    totalThreadViews: threads.reduce((s, t) => s + (t.views || 0), 0),
    totalThreadPosts: threads.reduce((s, t) => s + (t.postsCount || 0), 0),
    lastSyncedAt,
    sourceCoverage: {
      forum: dateBounds(cases.filter((c) => c.platform === 'forum' && !c.isCommunity)),
      x: dateBounds(cases.filter((c) => c.platform === 'x' && !c.isCommunity)),
      intake: dateBounds(cases.filter((c) => c.isCommunity))
    },
    byTier: countBy((c) => c.tier),
    bySetup: countBy((c) => c.setup),
    byPlatform: countBy((c) => c.platform),
    bySlaBucket: {
      '<= 48h (Within Window)': cases.filter((c) => c.waitHours <= 48).length,
      '49–72h (At SLA Limit)': cases.filter((c) => c.waitHours > 48 && c.waitHours <= 72).length,
      '73–120h (3–5 Days)': cases.filter((c) => c.waitHours > 72 && c.waitHours <= 120).length,
      '> 120h (5+ Days Silence)': cases.filter((c) => c.waitHours > 120).length
    },
    timeline,
    threads
  };
}

