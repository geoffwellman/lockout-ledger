/**
 * Anonymous play counts for the /analytics page.
 * The game sends event names and nothing else: no cookie, no stored id, no handle, no text the
 * player typed. Each milestone is sent once per page load, so a tally reads as "games that got this far".
 * Browsers that ask not to be tracked, and automated browsers, are not counted.
 */

// The game imports this file, so nothing here may throw while it loads.
let off = true;
let device = 'desktop';
try {
  off = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true || navigator.webdriver === true;
  device = matchMedia('(pointer: coarse)').matches ? 'phone' : 'desktop';
} catch {
  // An odd browser is simply not counted.
}
const sent = new Set();
let queue = [];
let timer = 0;
let flushes = 0;

function flush() {
  clearTimeout(timer);
  timer = 0;
  if (!queue.length) return;
  const body = JSON.stringify({ d: device, e: queue });
  queue = [];
  flushes++;
  try {
    // A beacon still goes out while the page is closing.
    if (!navigator.sendBeacon('/api/event', body)) fetch('/api/event', { method: 'POST', body, keepalive: true }).catch(() => {});
  } catch {
    // Counting must never get in the way of the game.
  }
}

/** Counts something that can happen many times in one game, such as a plea. */
export function track(name) {
  if (off) return;
  queue.push(name);
  if (queue.length >= 30) flush();
  // The first send goes out quickly so a short visit still counts. After that, events are held and sent
  // together, which keeps a whole game to a handful of requests. Leaving the page sends whatever is held.
  else if (!timer) timer = setTimeout(flush, flushes ? 30000 : 2000);
}

/** Counts a milestone at most once per page load. */
export function once(name) {
  if (sent.has(name)) return;
  sent.add(name);
  track(name);
}

const FIGHT_STAGES = new Set(['ready', 'roll', 'object', 'strike', 'hit', 'late', 'lost', 'won']);
const CLOUT_STEPS = [1000, 2500, 5000, 7500];
const MINUTE_STEPS = [1, 3, 10, 20];

/**
 * Watches the game once a second and reports each milestone the first time it is reached.
 * read() returns { started, act, denials, clout, vip, restored, evidence, questActive, questStage }.
 */
export function watchGame(read) {
  if (off) return;
  let playedMs = 0;
  let last = performance.now();
  let denials = 0;
  setInterval(() => {
    const now = performance.now();
    const gap = now - last;
    last = now;
    const s = read();
    if (!s.started) return;
    once('start');
    // Only time with the tab in view counts as playing. A long gap means the tab was asleep.
    if (document.visibilityState === 'visible' && gap < 5000) playedMs += gap;
    for (const m of MINUTE_STEPS) if (playedMs >= m * 60000) once('t' + m);
    for (; denials < Math.min(s.denials, denials + 5); denials++) track('plea');
    if (s.act >= 2) once('act2');
    if (s.act >= 3) once('act3');
    if (s.evidence >= 3) once('evidence');
    if (s.act >= 4) once('act4');
    if (s.restored) once('restored');
    for (const c of CLOUT_STEPS) if (s.clout >= c) once('clout' + c);
    if (s.vip) once('vip');
    if (s.questActive) once('quest');
    if (FIGHT_STAGES.has(s.questStage)) once('quest_ring');
    if (s.questStage === 'lost') once('quest_lost');
    if (s.questStage === 'won') once('quest_won');
  }, 1000);
}

if (!off) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  addEventListener('pagehide', flush);
  // Share and follow links all go through X's intent pages, wherever they sit in the page.
  document.addEventListener('click', (e) => {
    const link = e.target && e.target.closest && e.target.closest('a[href*="/intent/"]');
    const kind = /^https:\/\/(?:x|twitter)\.com\/intent\/(follow|tweet|post)\b/.exec(String((link && link.getAttribute('href')) || ''));
    if (kind) track(kind[1] === 'follow' ? 'follow' : 'share');
  }, true);
}
