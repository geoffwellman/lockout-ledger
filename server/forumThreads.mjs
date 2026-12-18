/**
 * Finds lockout and appeal THREADS on the Google AI Developers Forum.
 * Most people open their own thread, so the megathreads alone undercount badly.
 * Shared by scripts/import-forum-threads.mjs (full history) and the Worker's scheduled sync (recent days).
 * No Node APIs here: this file also runs on Cloudflare Workers.
 */

export const FORUM_BASE = 'https://discuss.ai.google.dev';
export const THREAD_TERMS = ['antigravity disabled', 'antigravity suspended', 'antigravity 403', 'antigravity appeal', 'antigravity banned', 'antigravity terms of service'];

// A thread counts when its title (or, failing that, the excerpt) describes a lockout or an appeal.
const TITLE_LOCKOUT_RE =
  /disabl|suspen|\bbann?(?:ed|s)?\b|\bunban|terms of service|\btos\b|violation|appeal|reinstat|restor\w*\s+(?:my\s+|of\s+)?(?:access|account)|locked out|access\s+(?:removed|revoked|restricted|blocked|removal)|permission.?denied|restricted|false positive/i;
const STRONG_RE = /terms of service|\btos\b|violation|suspen|\bbann?ed\b|\bban\b|appeal|disabled in this account|reinstat/i;
const BODY_LOCKOUT_RE = /disabled in this account|violation of (?:the )?terms of service|tos violation|account (?:has been |was |is |got )?(?:suspended|banned|disabled)|(?:suspended|banned) (?:from|my)|appeal/i;
// Different problems that share the vocabulary: location and billing 403s, crashes, feature questions.
const OTHER_ISSUE_RE =
  /unsupported_location|ineligible location|location eligib|#?\b3501\b|subscription_required|validation_required|crash|\bgpu\b|telemetry|quota|feature request|allow antigravity|is it (?:allowed|safe)|allowed\?|clarification|(?:how|way) to disable|whitelist|blank screen|stops? launching|won['’]?t (?:start|launch|open)/i;

export const stripForumHtml = (s = '') =>
  String(s).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&hellip;/g, '...').replace(/\s+/g, ' ').trim();

export function isLockoutThread(title, body) {
  const strong = STRONG_RE.test(title) || /disabled in this account|violation of (?:the )?terms of service/i.test(body);
  if (OTHER_ISSUE_RE.test(title) && !strong) return false;
  if (TITLE_LOCKOUT_RE.test(title)) {
    // "disable" and "restricted" on their own are too loose: require lockout context somewhere.
    return strong || /account|access|antigravity|agy|permission.?denied|locked out|false positive/i.test(title);
  }
  return BODY_LOCKOUT_RE.test(body) && !OTHER_ISSUE_RE.test(title);
}

/** Staff and automation accounts never count as reports. */
export const isForumStaffName = (username) => /^(?:google|system)|[-_]bot$/i.test(String(username || ''));

/**
 * One search hit (a post and its topic) as the plain fields both importers need,
 * or null when it is not the first post of a lockout thread.
 */
export function threadStarterFields(post, topic) {
  if (!topic || (post.post_number || 1) !== 1) return null;
  const title = stripForumHtml(topic.title || '');
  const body = stripForumHtml(post.blurb || '');
  if (!isLockoutThread(title, body)) return null;
  const username = String(post.username || '').trim();
  if (!username) return null;
  return {
    title,
    username,
    // A very short excerpt gets the title in front so the quote still says what happened.
    text: body.length >= 40 ? body : title + '. ' + body,
    avatarUrl: typeof post.avatar_template === 'string' && post.avatar_template
      ? (post.avatar_template.startsWith('http') ? post.avatar_template : FORUM_BASE + post.avatar_template).replace('{size}', '120')
      : '',
    externalKey: 'discourse:' + post.id,
    sourceLabel: 'AI Dev Forum thread #' + post.topic_id,
    sourceUrl: FORUM_BASE + '/t/' + post.topic_id + '/1',
    date: String(post.created_at || topic.created_at || '').slice(0, 10),
    likes: Number(post.like_count || 0)
  };
}
