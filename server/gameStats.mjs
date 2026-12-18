/**
 * Anonymous play counts for the /analytics page.
 * One row per day, event name and device class, holding a tally. No visitor ids, no IP addresses
 * and no per-person rows are stored, so there is nothing here that can follow a player.
 * Shared by the local API (bun:sqlite) and the Cloudflare Worker (D1). No Node APIs.
 */

export const GAME_STATS_SCHEMA = `CREATE TABLE IF NOT EXISTS game_stats (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  device TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name, device)
)`;

export const GAME_STATS_UPSERT = `INSERT INTO game_stats (day, name, device, count) VALUES (?, ?, ?, ?)
  ON CONFLICT(day, name, device) DO UPDATE SET count = count + excluded.count`;

export const GAME_STATS_SELECT = 'SELECT day, name, device, count FROM game_stats ORDER BY day ASC';

/** Every event the game may send. Anything else in a request is dropped. */
export const EVENT_NAMES = new Set([
  'visit', 'start', 'plea',
  'act2', 'act3', 'evidence', 'act4', 'restored',
  'clout1000', 'clout2500', 'clout5000', 'clout7500', 'vip',
  'quest', 'quest_ring', 'quest_lost', 'quest_won',
  't1', 't3', 't10', 't20',
  'share', 'follow', 'report', 'data'
]);

export const MAX_BODY = 2000;
const MAX_EVENTS = 40;
// One page sends a milestone once and a few pleas per batch, so a larger count is not a real game.
const MAX_PER_NAME = 15;

/**
 * Turns a request body into tallies: [{ name, count }], merged per name.
 * Returns null for anything that is not the expected shape.
 */
export function readEvents(text) {
  if (typeof text !== 'string' || text.length > MAX_BODY) return null;
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!body || !Array.isArray(body.e)) return null;
  const tally = new Map();
  for (const name of body.e.slice(0, MAX_EVENTS)) {
    if (typeof name === 'string' && EVENT_NAMES.has(name)) tally.set(name, Math.min(MAX_PER_NAME, (tally.get(name) || 0) + 1));
  }
  return {
    day: new Date().toISOString().slice(0, 10),
    device: body.d === 'phone' ? 'phone' : 'desktop',
    events: [...tally].map(([name, count]) => ({ name, count }))
  };
}
