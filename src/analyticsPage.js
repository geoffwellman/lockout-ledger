import { DAY, dayColumns, dayOf, fmt, isoDay, lazyTable, shortDate } from './dataCharts.js';
/**
 * /analytics page: how the game is played, from anonymous daily tallies (see server/gameStats.mjs).
 * Each milestone is counted once per game, so a tally reads as "games that got this far".
 */

const $ = (id) => document.getElementById(id);
let rows = [];
let days = [];
const totals = new Map();
const tableData = {};
let gamesTable = () => {};

const sum = (name) => totals.get(name) || 0;
// Capped at 100%: on a sampled day an estimate can land a little above the games it is a share of.
const share = (n, base) => (base ? (n / base < 0.01 && n > 0 ? '<1%' : Math.min(100, Math.round((n / base) * 100)) + '%') : '–');

function setText(id, text) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.classList.remove('skeleton');
}

/** A ranked list of bars. With a base, each row also shows its share of the base and is drawn against it. */
function barList(hostId, items, base) {
  const max = base || Math.max(...items.map((i) => i.n), 1);
  $(hostId).replaceChildren(
    ...items.map((item) => {
      const li = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'row';
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = item.label;
      const val = document.createElement('span');
      val.className = 'val num';
      const strong = document.createElement('b');
      strong.textContent = fmt(item.n);
      val.append(strong);
      if (base != null) val.append(' ' + share(item.n, base));
      const track = document.createElement('span');
      track.className = 'track';
      const bar = document.createElement('span');
      bar.className = 'bar';
      bar.style.width = (item.n ? Math.max(1, Math.min(100, (item.n / max) * 100)) : 0) + '%';
      if (!item.n) bar.style.minWidth = '0';
      track.append(bar);
      row.append(label, val, track);
      li.append(row);
      return li;
    })
  );
}

function renderFigures() {
  const visits = sum('visit');
  const starts = sum('start');
  setText('fig-visits', fmt(visits));
  setText('fig-visits-detail', rows.length ? 'since ' + shortDate(rows[0].day) : 'nothing counted yet');
  setText('fig-starts', fmt(starts));
  setText('fig-starts-detail', share(starts, visits) + ' of visits');
  setText('fig-pleas', fmt(sum('plea')));
  setText('fig-pleas-detail', starts ? (sum('plea') / starts).toFixed(1) + ' per game' : '–');
  setText('fig-restored', fmt(sum('restored')));
  setText('fig-restored-detail', share(sum('restored'), starts) + ' of games');
}

function renderGames() {
  tableData.games = dayColumns($('chart-games'), days, { caption: 'Games started per day', empty: 'No games counted yet.' });
  gamesTable();
}

function renderLists() {
  const starts = sum('start');
  barList('list-progress', [
    { label: 'Started the game', n: starts },
    { label: 'First plea denied', n: sum('act2') },
    { label: 'Began gathering evidence', n: sum('act3') },
    { label: 'Found all three pieces of evidence', n: sum('evidence') },
    { label: 'Final appeal denied', n: sum('act4') },
    { label: 'Access restored', n: sum('restored') }
  ], starts);
  barList('list-time', [
    { label: 'At least 1 minute', n: sum('t1') },
    { label: 'At least 3 minutes', n: sum('t3') },
    { label: 'At least 10 minutes', n: sum('t10') },
    { label: 'At least 20 minutes', n: sum('t20') }
  ], starts);
  barList('list-clout', [
    { label: 'Reply guy (1,000 clout)', n: sum('clout1000') },
    { label: 'Micro-influencer (2,500)', n: sum('clout2500') },
    { label: 'Thought leader (5,000)', n: sum('clout5000') },
    { label: 'Nearly somebody (7,500)', n: sum('clout7500') },
    { label: 'VIP pass (10,000)', n: sum('vip') }
  ], starts);
  barList('list-quest', [
    { label: 'Went Incognito', n: sum('quest') },
    { label: 'Reached the ring', n: sum('quest_ring') },
    { label: 'Lost a fight', n: sum('quest_lost') },
    { label: 'Beat the Terms of Service', n: sum('quest_won') }
  ], starts);
  const byDevice = { phone: 0, desktop: 0 };
  for (const r of rows) if (r.name === 'start') byDevice[r.device === 'phone' ? 'phone' : 'desktop'] += r.count;
  barList('list-device', [
    { label: 'Desktop or laptop', n: byDevice.desktop },
    { label: 'Phone or tablet', n: byDevice.phone }
  ], starts);
  barList('list-actions', [
    { label: 'Share on X clicked', n: sum('share') },
    { label: 'Follow on X clicked', n: sum('follow') },
    { label: 'Lockout reports submitted in the game', n: sum('report') },
    { label: 'Visits to the lockout reports page', n: sum('data') }
  ]);
}

async function load() {
  const res = await fetch('/api/analytics', { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const json = await res.json();
  rows = (json.rows || []).filter((r) => r && typeof r.day === 'string' && !Number.isNaN(dayOf(r.day)));
  totals.clear();
  const perDay = new Map();
  for (const r of rows) {
    totals.set(r.name, sum(r.name) + r.count);
    if (r.name !== 'visit' && r.name !== 'start') continue;
    const t = dayOf(r.day);
    const slot = perDay.get(t) || { visit: 0, start: 0 };
    slot[r.name] += r.count;
    perDay.set(t, slot);
  }
  days = [];
  if (rows.length) {
    const today = Math.floor(Date.now() / DAY) * DAY;
    for (let t = dayOf(rows[0].day); t <= today; t += DAY) {
      const slot = perDay.get(t) || { visit: 0, start: 0 };
      days.push({ t, value: slot.start, rows: [['Games started', slot.start], ['Visits', slot.visit]] });
    }
  }
  renderFigures();
  renderGames();
  renderLists();
  const when = new Date(json.generatedAt || Date.now());
  $('updated-line').textContent =
    'Loaded ' + when.toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) +
    '. Counts arrive as people play. Days are UTC, so ' + shortDate(isoDay(Math.floor(Date.now() / DAY) * DAY), false) + ' is still filling.';
}

function showLoadError() {
  document.querySelectorAll('.skeleton').forEach((el) => {
    el.textContent = '–';
    el.classList.remove('skeleton');
  });
  const line = $('updated-line');
  line.textContent = 'The counts could not be loaded. ';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'chip';
  retry.textContent = 'Try again';
  retry.addEventListener('click', () => {
    line.textContent = 'Loading the latest counts…';
    load().catch(showLoadError);
  });
  line.append(retry);
}

gamesTable = lazyTable($('table-games'), () => tableData.games);
let lastWidth = window.innerWidth;
let resizeTimer = 0;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => rows.length && renderGames(), 150);
});
load().catch((err) => {
  console.error('Analytics page failed to load', err);
  showLoadError();
});
