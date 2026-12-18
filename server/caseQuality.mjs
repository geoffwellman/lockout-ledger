/**
 * Case quality rules shared by every ingest path (local server, backfill script, Cloudflare worker)
 * and by scripts/clean-cases.mjs. Pure JS: no Node, Bun or Workers APIs.
 *
 * A row belongs in the ledger only if it reads as someone reporting their OWN Antigravity lockout.
 * Commentary, questions to other people, support replies, account sellers and tool adverts do not.
 */

const OFFICIAL_ACCOUNTS =
  /^(google|googlecloud|googleai|googleaistudio|googleaidevs|geminiapp|antigravity|googledeepmind|googledevs|googleworkspace|madebygoogle|newsfromgoogle|teamyoutube|x_dev|forum_dev)$/i;

// Google staff who appear in the data as the people being appealed to, not as people locked out.
const GOOGLE_STAFF =
  /^(rodydavis|_mohansolo|officiallogank|kevinhou22|patricktoulme|eliza_huang|vikaskansalhq|patloeber|dynamicwebpaige|vamsibatchuk|rohanphadte|sundarpichai)$/i;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
// Addresses the author half-hid themselves ("ab***@gmail.com", "k… @gmailcom", "s.. @gmail . com",
// "im******gmail.com") or that the forum excerpt cut short ("john.smith@gma…"). Every quantifier is
// bounded and no two adjacent parts can match the same character, so long runs of dots or stars
// cannot cause runaway backtracking. An ellipsis followed by an @mention ("waiting... @someone") is
// left alone: without stars, the host must end like an address.
const PROVIDERS = '(?:gmail|googlemail|outlook|hotmail|yahoo|proton(?:mail)?|icloud|qq|163)';
const LOCAL_HEAD = '(?:[A-Z0-9_%+-]{1,30}\\.){0,3}[A-Z0-9_%+-]{0,30}';
const MASKED_EMAIL_RES = [
  // star-masked local part, with an @
  new RegExp(LOCAL_HEAD + '\\.{0,3}\\*{1,40}[A-Z0-9_%+-]{0,30}\\s{0,2}@\\s{0,2}[A-Z0-9-]{1,40}(?:\\.[A-Z0-9-]{1,20}){0,3}(?:\\s\\.\\s(?:com|net|org)\\b)?(?:\\.{2,4}|…)?', 'gi'),
  // star-masked, @ dropped: "im******gmail.com"
  new RegExp('[A-Z0-9_%+-]{0,30}\\*{2,40}[A-Z0-9_%+-]{0,30}?' + PROVIDERS + '\\.?[A-Z]{2,6}', 'gi'),
  // dot- or ellipsis-masked local part; the host must look like a mail host
  new RegExp('[A-Z0-9_%+-]{1,30}(?:\\.{2,6}|…{1,3})\\s{0,2}@\\s{0,2}(?:' + PROVIDERS + 'com\\b|[A-Z0-9-]{1,40}(?:\\.[A-Z]{2,10}(?:\\.[A-Z]{2,10})?|\\s\\.\\s(?:com|net|org)\\b|\\.{2,4}|…))', 'gi'),
  // full local part, host cut short or missing its ending: "name@gma…", "name@gmail"
  new RegExp('[A-Z0-9_%+-]{1,30}(?:\\.[A-Z0-9_%+-]{1,30}){0,3}@(?:(?:gm|gma|' + PROVIDERS.slice(3, -1) + ')[A-Z0-9-]{0,20}(?:…|\\.{2,4})?(?![A-Z0-9_])|[A-Z0-9-]{1,30}(?:…|\\.{3}))', 'gi'),
  // nothing left of the local part: " @gmail.com"
  new RegExp('(?<![A-Z0-9_])@\\s?' + PROVIDERS + '\\.[A-Z]{2,10}', 'gi'),
  // leftovers beside an address already removed: "t…[email removed]"
  /[A-Z0-9_%+-]{0,30}(?:\*{1,40}|…{1,3}|\.{2,6})\s?\[email removed\]/gi
];

const SPAM_RE =
  /成品号|代充|出售|低价|私信我|接码|中转站|合租|拼车|号商|现货|sub2api|new-api|t\.me\/|\b(whatsapp|telegram)\b|\bdm (me )?(for|to (buy|get))\b|\bfor sale\b|\bbuy (an? )?accounts?\b|\baccounts? (available|in stock)\b|\b(one|single) command to\b|\bgiveaway\b/i;

const RESPONDER_RE =
  /^(?:@\w+\s+)*(hi|hello|hey)\s+@?[\w.-]+\s*,?\s*(welcome|thanks|thank you|we\b|sorry to hear)|welcome to the forum|we understand that your|we(?:'d| would)(?: be)? (?:here|happy|glad) to help|support cannot view|thanks? for (reaching out|explaining|reporting|flagging|your patience)|\bour team (is|will|has)\b/i;

const LOCK = '(?:suspend|bann|\\bban\\b|disabl|block|restrict|lock(?:ed)? ?out|locked|revok|terminat|deactivat|flagged|403|permission_denied|shut off|cut off)';
const THING = '(?:accounts?|access|antigravity|subscription|workspace|gemini|gmail|email|ide|ultra|pro plan|plan|service|agy)';

const FIRST_PERSON_PATTERNS = [
  new RegExp('\\b(?:my|our)\\b[^.!?\\n]{0,90}\\b' + THING + '\\b[^.!?\\n]{0,90}' + LOCK, 'i'),
  new RegExp(LOCK + '[^.!?\\n]{0,60}\\b(?:my|our)\\b[^.!?\\n]{0,40}\\b' + THING + '\\b', 'i'),
  new RegExp("\\b(?:i|we)(?:['’]m|['’]ve| am| was| were| got| get| have| had| just| keep| still| also| am still| have been|['’]ve been| are)\\b[^.!?\\n]{0,70}" + LOCK, 'i'),
  new RegExp('(?:suspended|banned|disabled|blocked|locked|restricted|flagged|kicked|booted)\\s+(?:me|my|us|our)\\b', 'i'),
  /\b(?:me|my|i)\b[^.!?\n]{0,80}\b(?:got|getting|get|receiv\w+|hit with|seeing|facing|returns?|throws?|shows?)\b[^.!?\n]{0,40}(?:403|permission_denied|suspension|suspended|banned|ban\b)/i,
  /\b(?:got|getting|receiv\w+|hit with|facing)\b[^.!?\n]{0,40}(?:403|permission_denied|suspension|suspended|banned)\b[^.!?\n]{0,80}\b(?:me|my|i)\b/i,
  /\b(?:my|our)\s+(?:\w+\s+){0,2}appeals?\b/i,
  /\b(?:i|we)\b[^.!?\n]{0,25}\b(?:appealed|submitted|filed|sent|send|made)\b[^.!?\n]{0,30}\bappeal/i,
  /\bappeal(?:ed|s)?\b[^.!?\n]{0,60}\b(?:no (?:reply|response|answer)|ignored|denied|rejected|still waiting|nothing)/i,
  /\b(?:i|we)\b[^.!?\n]{0,40}\b(?:lost|can['’]?t|cannot|can not|unable to|no longer|don['’]?t have|couldn['’]?t)\b[^.!?\n]{0,30}\b(?:access|log ?in|sign ?in|use)\b/i,
  /\b(?:same (?:here|issue|problem|thing|situation|boat)|me too|happened to me|also affected|\+1)\b/i,
  // Chinese / Japanese / Korean
  /我\S{0,6}被封|给我[^。！？\n]{0,8}403|(?:我的?|自己的?|两个|主)\S{0,8}(?:账号|帳號|账户|号|订阅|反重力)[^。！？\n]{0,16}(?:被封|封了|被禁|封禁|停用|没了|403)/,
  /(?:私|僕|俺|自分)の?[^。\n]{0,20}(?:アカウント|垢)[^。\n]{0,16}(?:凍結|BANされ|停止され)|내\s*계정[^.\n]{0,16}정지/,
  // Spanish / Portuguese / French / German / Russian
  /\b(?:mi|mis|minha|meu|mon|mein|meine?n?)\s+(?:cuenta|conta|acceso|acesso|compte|accès|konto|account|zugang)\b[^.!?\n]{0,80}(?:suspend|bane|bani|bloque|bloqu|deshabilit|desativ|inhabilit|désactiv|gesperrt|deaktiv|403)/i,
  /(?:мой|мою|моя|меня|мне)[^.!?\n]{0,60}(?:заблок|забан|бан|403|отключ)/i,
  // Subject-less openers: "got banned for…", "Getting a 'service disabled' error…", "still suspended"
  /^(?:@[\w.]+[\s,]+)*(?:just\s+)?(?:got|getting|still|been|was)\s+(?:an?\s+|the\s+)?["“']?[^.!?\n]{0,40}(?:banned|suspended|disabled|403|locked out|permission_denied)/i,
  /\banyone else\b[^.!?\n]{0,30}\b(?:getting|seeing|got|having|facing|hit)\b/i,
  // Pasting your own error or appeal reference
  /\berror id\b\s*[:#]?\s*[0-9a-f]{6,}/i,
  /\b(?:appealed|filed an appeal|submitted (?:an|the|my) appeal)\b/i,
  /\bappeal\b[^.!?\n]{0,40}\b(?:pending|waiting|unanswered|sitting)\b/i,
  /this service has been disabled in this account/i,
  /(?:^|[.!?。,]\s*)(?:just\s+|then\s+|yep,?\s*)?got (?:banned|suspended|locked out|disabled)\b/i,
  /\bwrongfully (?:banned|suspended|disabled|flagged)\b/i,
  /\bmine\b[^.!?\n]{0,50}\b(?:sitting|pending|ignored|suspended|banned|disabled|still|weeks?|days?)\b/i,
  /\bstuck (?:on|with|in|at|behind)\b[^.!?\n]{0,40}(?:403|suspension|ban\b|permission_denied)/i,
  /\bsame (?:403|error|ban|suspension)\b/i,
  /\b(?:many|some|all|most|a lot|lots|both|two|three) of us (?:banned|suspended|locked out)\b/i,
  /喜提\s*403|(?:之前|刚刚?|已经|又|莫名)[^。！？\n]{0,24}(?:被封|就403|就 403)/
];

// Things that mention a ban without being a report of the author's own.
const HYPOTHETICAL_RE =
  /\b(?:without getting|if (?:i|you|we|they) (?:use|used|run|ran|call|connect|sign|log|try|tried|switch|violate|break|do|get|let|create)\b|so if\b|i don['’]?t want|afraid|scared|worried|paranoid|fear\b|the thought of|horrif|terrif|risk(?:s|ing)? (?:of|a|my|getting)|might get|could get|can get you|will get you|will (?:i|we|they|t3|it) get|would (?:i|we) get|gonna get|going to get|is it safe|am i (?:allowed|going)|can i (?:use|still))\b/i;
const THIRD_PARTY_RE =
  /\b(?:people|users|folks|devs|developers|everyone|someone|somebody|others|accounts|a user|he|she|they)\b[^.!?\n]{0,40}\b(?:get(?:ting)?|got|are|being|were|was)\b[^.!?\n]{0,30}(?:banned|suspended|disabled)|\b(?:keep seeing|keep hearing|i(?:['’]ve)? (?:see|saw|seen)|seeing (?:posts|people|reports|warnings))\b|\bsays (?:he|she|they|access)\b|\b(?:a|one|another)\s+(?:\w+\s+){0,4}(?:user|dev|developer|subscriber)\s+(?:says|said|reports?|claims?)\b|听说|有人/i;
const NEGATED_RE =
  /\b(?:hasn['’]?t|has not|haven['’]?t|have not|wasn['’]?t|was not|isn['’]?t|is not|didn['’]?t|did not|don['’]?t|do not|won['’]?t|not|never)\s+(?:been\s+|get\s+|got\s+|getting\s+)?(?:banned|suspended|disabled|blocked)\b/i;
const OTHER_PRODUCT_RE =
  /\b(?:claude|anthropic|codex|chatgpt|openai|cursor)\b[^.!?\n]{0,40}(?:bann|suspend|permaban|封)|(?:bann|suspend)\w*[^.!?\n]{0,25}\b(?:claude|anthropic|codex|chatgpt|openai|cursor)\b/i;
const ANTIGRAVITY_LOCK_RE =
  /(?:antigravity|agy|反重力)[^.!?\n]{0,70}(?:suspend|bann|disabl|403|封)|(?:suspend|bann|disabl)\w*[^.!?\n]{0,50}(?:antigravity|agy)/i;
// Unambiguous statement that it happened to the author.
const STRONG_SELF_RE =
  /\b(?:my|our)\s+(?:\w+\s+){0,5}(?:accounts?|access|antigravity|agy|subscription|email)\s+(?:\([^)]*\)\s+)?(?:\w+\s+){0,3}(?:is|was|has been|have been|got|just got|still|remains?|are)\s+(?:\w+\s+){0,2}(?:suspended|banned|disabled|blocked|locked)|\b(?:i|we)(?:['’]m| am| was| were| got| have been|['’]ve been| just got| am still|['’]m still)\s+(?:\w+\s+){0,2}(?:banned|suspended|blocked|locked out|disabled)|\b(?:suspended|banned|disabled|blocked) (?:me|my|us|our)\b|\berror id\b|\bappeal\b[^.!?\n]{0,40}\b(?:pending|waiting|unanswered|sitting)\b|\b(?:my|our) (?:\w+\s+){0,2}(?:appeals?|suspension|ban)\b|\b(?:i|we) (?:have |['’]ve )?(?:already )?appealed\b/i;

/** Removes email addresses from text that will be shown publicly. */
export function redactPII(text = '') {
  let out = String(text ?? '').replace(/%40|&#(?:64|x40);|&commat;/gi, '@').replace(EMAIL_RE, '[email removed]');
  for (const re of MASKED_EMAIL_RES) out = out.replace(re, '[email removed]');
  return out.replace(/(?:mailto:\s*)?\[email removed\](?:\s*\[email removed\])*/gi, '[email removed]');
}

export function normaliseAlias(alias = '') {
  return String(alias).trim().replace(/^@|^u\//i, '').toLowerCase();
}

/** Strips things whose punctuation breaks sentence-bounded matching: emails, URLs, decimals. */
function flatten(text = '') {
  return redactPII(text)
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/(\d)[.,](\d)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isFirstPersonLockout(rawText = '') {
  const text = flatten(rawText);
  if (!FIRST_PERSON_PATTERNS.some((re) => re.test(text))) return false;
  const strong = STRONG_SELF_RE.test(text);
  if (NEGATED_RE.test(text) && !strong) return false;
  if ((HYPOTHETICAL_RE.test(text) || THIRD_PARTY_RE.test(text)) && !strong) return false;
  if (OTHER_PRODUCT_RE.test(text) && !ANTIGRAVITY_LOCK_RE.test(text)) return false;
  return true;
}

// Forum posts that are plainly an appeal or a pasted error, even with no pronoun in the excerpt.
const FORUM_REPORT_RE =
  /\berror id\b\s*[:#]?\s*[0-9a-f]{6,}|this service has been disabled in this account|^\s*(?:403\s*)?permission_denied|\bsame (?:here|issue|problem)\b|\badd (?:another|me|one more)\b[^.!?\n]{0,12}\bto the list\b/i;
const FORUM_NOISE_RE =
  /^continuing the discussion from|this post was flagged by the community|^\s*have you\b|^\s*did you\b/i;

/**
 * @param {{platform?: string, alias?: string, text?: string, title?: string, threadStarter?: boolean}} c
 * threadStarter: the first post of a forum thread that scripts/import-forum-threads.mjs already matched
 * as a lockout or appeal thread by its title. The excerpt often has no pronoun, so the title carries it.
 * @returns {{keep: boolean, reason: string}}
 */
export function assessCase({ platform = 'x', alias = '', text = '', title = '', threadStarter = false } = {}) {
  const handle = normaliseAlias(alias);
  const body = String(text || '');

  if (!handle || OFFICIAL_ACCOUNTS.test(handle)) return { keep: false, reason: 'official-or-unknown-account' };
  if (GOOGLE_STAFF.test(handle)) return { keep: false, reason: 'google-staff' };
  if (SPAM_RE.test(body)) return { keep: false, reason: 'seller-or-promo' };
  if (RESPONDER_RE.test(body)) return { keep: false, reason: 'support-or-helper-reply' };

  if (platform === 'forum' || platform === 'player') {
    // Forum rows come from lockout/appeal threads, so the thread supplies the context.
    // Keep anyone speaking about their own situation; drop pure commentary and replies to others.
    if (FORUM_NOISE_RE.test(body)) return { keep: false, reason: 'not-first-person' };
    if (isFirstPersonLockout(body)) return { keep: true, reason: 'first-person-lockout' };
    if (platform === 'forum' && threadStarter) return { keep: true, reason: 'lockout-thread-starter' };
    if (platform === 'forum' && FORUM_REPORT_RE.test(body) && !HYPOTHETICAL_RE.test(body) && !THIRD_PARTY_RE.test(body)) {
      return { keep: true, reason: 'appeal-or-error-paste' };
    }
    return { keep: false, reason: 'not-first-person' };
  }

  if (!/antigravity|反重力|agy\b/i.test(body + ' ' + title)) return { keep: false, reason: 'not-about-antigravity' };
  if (isFirstPersonLockout(body)) return { keep: true, reason: 'first-person-lockout' };
  return { keep: false, reason: 'not-first-person' };
}

/** Rows written by scripts/import-forum-threads.mjs: first post of a thread already matched as a lockout by title. */
export function isThreadStarterRow(row = {}) {
  return (
    row.platform === 'forum' &&
    /^AI Dev Forum thread #\d+$/.test(row.sourceLabel || '') &&
    /^https:\/\/discuss\.ai\.google\.dev\/t\/\d+\/1$/.test(row.sourceUrl || '')
  );
}

export function isGenuineLockoutReport(c) {
  return assessCase(c).keep;
}
