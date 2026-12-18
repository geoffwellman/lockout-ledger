/**
 * Turns the stored model answers for a report into the plain values the site shows.
 * Shared by the API (server and Worker) and the data page. No Node APIs.
 *
 * Stored form (see caseLabels.mjs): a yes/no question keeps the probability of yes,
 * a choice keeps [option, probability]. An answer the model was not sure of reads as 'unclear'.
 */
export const LABEL_SCHEMA = `CREATE TABLE IF NOT EXISTS case_labels (
  externalKey TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  model TEXT NOT NULL,
  labelledAt TEXT NOT NULL,
  whole INTEGER NOT NULL DEFAULT 1,
  labels TEXT NOT NULL
)`;
export const LABEL_UPSERT = `INSERT INTO case_labels (externalKey, version, model, labelledAt, whole, labels) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(externalKey) DO UPDATE SET version = excluded.version, model = excluded.model, labelledAt = excluded.labelledAt, whole = excluded.whole, labels = excluded.labels`;
/** Reports that could not be read, so a post that always fails does not hold up the ones behind it. */
export const LABEL_FAILURE_SCHEMA = `CREATE TABLE IF NOT EXISTS label_failures (
  externalKey TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  attempts INTEGER NOT NULL DEFAULT 0,
  lastError TEXT NOT NULL DEFAULT '',
  lastTried TEXT NOT NULL DEFAULT ''
)`;
/** Binds: externalKey, question-set version, error, time. A new version of the questions starts the count again. */
export const LABEL_FAILURE_UPSERT = `INSERT INTO label_failures (externalKey, version, attempts, lastError, lastTried) VALUES (?, ?, 1, ?, ?)
  ON CONFLICT(externalKey) DO UPDATE SET
    attempts = CASE WHEN label_failures.version = excluded.version THEN label_failures.attempts + 1 ELSE 1 END,
    version = excluded.version, lastError = excluded.lastError, lastTried = excluded.lastTried`;
export const MAX_LABEL_ATTEMPTS = 3;

/** Reports with the answers beside them, newest first. */
export const CASES_WITH_LABELS = `SELECT c.*, l.labels AS labelsJson, l.whole AS labelsWhole FROM cases c
  LEFT JOIN case_labels l ON l.externalKey = c.externalKey
  ORDER BY c.isCommunity DESC, c.reportedDate DESC, c.id DESC`;

export const THREAD_HISTORY_SCHEMA = `CREATE TABLE IF NOT EXISTS thread_history (
  topicId INTEGER NOT NULL,
  at TEXT NOT NULL,
  postsCount INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (topicId, at)
)`;
export const THREAD_HISTORY_INSERT = 'INSERT OR REPLACE INTO thread_history (topicId, at, postsCount, views) VALUES (?, ?, ?, ?)';
export const THREAD_HISTORY_SELECT = "SELECT topicId, at, postsCount, views FROM thread_history WHERE at >= date('now', '-180 days') ORDER BY at ASC";
/** One reading an hour at most, so a retried sync does not add a second point. */
export const historyStamp = (now = new Date()) => now.toISOString().slice(0, 13) + ':00Z';

const YES = 0.7;
const NO = 0.3;
const SURE = 0.6;
/** Below this, the model is confident the post is not someone reporting their own lockout. */
const NOT_OWN_REPORT = 0.1;

const YES_NO = ['first_person', 'vpn', 'appealed', 'still_billed', 'work_impact'];
const CHOICES = ['plan', 'tooling', 'reply', 'outcome', 'reason', 'refund', 'scope', 'duration'];

function parse(json) {
  if (!json || typeof json !== 'string') return null;
  try {
    const o = JSON.parse(json);
    return o && typeof o === 'object' ? o : null;
  } catch {
    return null;
  }
}

/**
 * True when the model read the whole post and is confident it is commentary, a question or news, not a report.
 * An answer that rests on a cut-off excerpt is never enough to leave a report out.
 */
export function isNotOwnReport(json, whole) {
  const o = parse(json);
  return !!whole && !!o && typeof o.first_person === 'number' && o.first_person < NOT_OWN_REPORT;
}

/** { plan: 'ultra', tooling: 'unclear', appealed: 'yes', ... } or null when the report has not been read yet. */
export function readLabels(json) {
  const o = parse(json);
  if (!o) return null;
  const out = {};
  for (const k of YES_NO) {
    const p = o[k];
    out[k] = typeof p !== 'number' ? 'unclear' : p >= YES ? 'yes' : p <= NO ? 'no' : 'unclear';
  }
  for (const k of CHOICES) {
    const a = o[k];
    out[k] = Array.isArray(a) && typeof a[0] === 'string' && /^[a-z0-9_]{1,24}$/.test(a[0]) && a[1] >= SURE ? a[0] : 'unclear';
  }
  return out;
}
