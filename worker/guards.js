/**
 * Guards for the public API: where the avatar proxy may fetch from, who may call the routes that
 * cost money or write to the database, how often, and how much they may spend in a day.
 * Nothing here is a secret. It is meant to hold up with the source in public view.
 */

/** The hosts the reports' avatars come from. The proxy fetches from nowhere else. */
const AVATAR_HOSTS = ['discuss.ai.google.dev', 'avatars.discourse-cdn.com', 'pbs.twimg.com', 'abs.twimg.com', 'unavatar.io'];

/** The address the proxy may fetch for a picture, or '' when it is not an https address on a known avatar host. */
export function avatarSource(raw) {
  const m = /^https:\/\/([a-z0-9.-]+)(?::443)?(?=[/?#]|$)/i.exec(String(raw || '').trim());
  return m && AVATAR_HOSTS.includes(m[1].toLowerCase()) && String(raw).length <= 600 ? String(raw).trim() : '';
}

/** Bitmap formats only. An SVG can carry script, so one from another server is never passed on. */
export const isSafeImage = (type) => /^image\/(?:jpeg|png|webp|gif|avif)\s*(?:;|$)/i.test(String(type || ''));
export const MAX_AVATAR_BYTES = 3_000_000;

/** Sent with every picture, so that opening one as a page of its own can run nothing. */
export const IMAGE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
};

/** A forum or X name as it may appear in an avatar address: used for the initials on the stand-in picture. */
export const avatarHandle = (raw) => String(raw || '').replace(/^@/, '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 36);

/** An X handle, or '' when the text cannot be one. Only a real handle is worth a paid lookup. */
export function cleanXHandle(raw) {
  const s = String(raw || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, '')
    .split(/[/?#]/)[0]
    .replace(/^@/, '');
  return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : '';
}

/** True when a browser says the request was started by another website. */
export function crossSite(request) {
  const site = request.headers.get('Sec-Fetch-Site');
  return !!site && site !== 'same-origin' && site !== 'none';
}

/**
 * Per-visitor rate limit. limiter is a Workers rate limit binding. Where none is bound (local development)
 * every request passes, and the daily budget below is still the hard stop for anything that costs money.
 */
export async function allow(limiter, route, request) {
  if (!limiter) return true;
  try {
    const { success } = await limiter.limit({ key: route + ':' + visitorKey(request.headers.get('CF-Connecting-IP')) });
    return success;
  } catch (err) {
    console.log(JSON.stringify({ event: 'rate_limit_failed', route, error: String(err?.message || err).slice(0, 160) }));
    return true;
  }
}

/** One home or office usually holds a whole IPv6 /64, so that block is counted as one visitor. */
export const visitorKey = (ip) => {
  const s = String(ip || 'unknown');
  return s.includes(':') ? s.split(':').slice(0, 4).join(':') : s;
};

/** The most each kind of call may happen in one UTC day, across all visitors. */
export const DAILY = {
  x_profile: 400, // paid profile lookups
  x_verify: 100, // paid searches
  x_import: 100, // paid fallback when a post cannot be read for free
  submit: 200, // reports sent from the game
  import: 200 // X posts added on the data page
};

const BUDGET_SCHEMA = `CREATE TABLE IF NOT EXISTS api_budget (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name)
)`;
const BUDGET_TAKE = `INSERT INTO api_budget (day, name, count) VALUES (?, ?, 1)
  ON CONFLICT(day, name) DO UPDATE SET count = count + 1 RETURNING count`;
let budgetReady = false;
const usedUp = new Map();

/**
 * Takes one from today's allowance for this kind of call. False when the allowance is gone, or when the
 * count cannot be kept: a call that costs money is not made without one.
 */
export async function spend(db, name, limit = DAILY[name], now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  if (!db || !(limit > 0)) return false;
  if (usedUp.get(name) === day) return false;
  try {
    if (!budgetReady) {
      await db.prepare(BUDGET_SCHEMA).run();
      budgetReady = true;
    }
    const row = await db.prepare(BUDGET_TAKE).bind(day, name).first();
    if (!(Number(row?.count) <= limit)) {
      usedUp.set(name, day);
      return false;
    }
    return true;
  } catch (err) {
    console.log(JSON.stringify({ event: 'budget_failed', name, error: String(err?.message || err).slice(0, 160) }));
    return false;
  }
}

/** Messages written for the person using the form. Anything else stays in the log. */
const FOR_THE_USER = /^(?:Use a handle|Please |This account is already|Could not fetch X post|New reports are paused)/;
export function publicError(err, route = '') {
  const message = String(err?.message || '');
  if (FOR_THE_USER.test(message)) return message;
  console.log(JSON.stringify({ event: 'request_failed', route, error: message.slice(0, 200) }));
  return 'That did not work. Please try again later.';
}

export const tooMany = () =>
  Response.json({ ok: false, error: 'Too many requests. Wait a minute and try again.' }, { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } });
export const forbidden = () => new Response(null, { status: 403 });

/**
 * Headers for the HTML pages. The first policy is enforced and cannot affect how the pages load.
 * The second is the full policy in report-only mode: the browser lists what it would block and blocks nothing.
 */
export function pageHeaders() {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'Content-Security-Policy-Report-Only': [
      "default-src 'self'",
      `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'`,
      "worker-src 'self' blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "media-src 'self' data: blob:",
      "connect-src 'self' data: blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ].join('; ')
  };
}

/**
 * The edge cache, with the lifetime enforced here. Cloudflare's zone settings can rewrite the Cache-Control of
 * what it stores (a Browser Cache TTL of four hours turned a 30 second answer into a four hour one in browsers),
 * so each entry carries its own time, lifetime and the header browsers should be sent.
 */
export function keep(ctx, key, response, seconds) {
  const copy = response.clone();
  const stored = new Response(copy.body, copy);
  stored.headers.set('X-Kept-At', String(Date.now()));
  stored.headers.set('X-Keep-For', String(seconds));
  stored.headers.set('X-Send-Cache-Control', response.headers.get('Cache-Control') || 'no-store');
  stored.headers.set('Cache-Control', `public, max-age=${seconds}`);
  ctx.waitUntil(caches.default.put(key, stored));
  return response;
}

/** The kept answer for this key while it is still fresh, with the headers it was first sent with. Otherwise null. */
export async function cached(key) {
  const hit = await caches.default.match(key);
  if (!hit) return null;
  const age = Date.now() - Number(hit.headers.get('X-Kept-At'));
  if (!(age >= 0 && age < Number(hit.headers.get('X-Keep-For')) * 1000)) return null;
  const response = new Response(hit.body, hit);
  response.headers.set('Cache-Control', hit.headers.get('X-Send-Cache-Control') || 'no-store');
  for (const name of ['X-Kept-At', 'X-Keep-For', 'X-Send-Cache-Control', 'Age', 'Expires', 'Last-Modified']) response.headers.delete(name);
  return response;
}
