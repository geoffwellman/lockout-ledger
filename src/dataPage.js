import { reportPlatform } from './reportSource.js';
import { once } from './telemetry.js';
import {
  DAY, createTimeline, dayOf, fmt, isoDay, lazyTable, parseDay, rangeLabel, runningTotal, shareChart, shortDate, trendLine, weekdayChart
} from './dataCharts.js';
import { labelTags, matchesLabel, renderLabelLists, restoredTable } from './dataLabels.js';
import { TIMELINE_EVENTS } from './timelineEvents.js';
/**
 * /data page: headline figures, a zoomable timeline with dated events, trend charts, the "what the reports say"
 * lists built from the model's reading of each post, reach, tracked threads, and the searchable list of reports.
 * Zooming the timeline sets a period. The period also scopes the bar lists, the weekday chart and the directory.
 */

const PAGE_SIZE = 25;
const SOURCE_NAMES = { forum: 'Forum', x: 'X', player: 'In-game' };
const PAID_PLANS = ['ultra', 'pro', 'paid_other'];
/** Each table row's report, for filtering by what the model read in it. */
const rowReport = new WeakMap();
let events = [];

let allCases = [];
let meta = null;
let activeFilter = null; // { kind, value, label }: one answer to one question, see dataLabels.js
let activePlatform = 'all';
let timelineMode = 'all';
let timeline = null;
let period = null; // { a, b, from, to, label } while the timeline is zoomed in; null means all time
let scopeTimer = 0;
let firstLoad = true;
const tableData = {};
const tables = {};
let searchQuery = '';
let pageLimit = PAGE_SIZE;

const $ = (id) => document.getElementById(id);
const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function setText(id, text) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.classList.remove('skeleton');
}

const isPlayerCase = (c) => reportPlatform(c) === 'player';
// Links come from the API, so only plain web addresses become clickable.
const webUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

// ---------------------------------------------------------------- figures
function renderFigures(fromSnapshot, sample = false) {
  const m = meta;
  const dates = allCases.map((c) => c.date).filter(Boolean).sort();
  const forumCount = allCases.filter((c) => reportPlatform(c) === 'forum').length;
  const xCount = allCases.filter((c) => reportPlatform(c) === 'x').length;
  const playerCount = allCases.filter(isPlayerCase).length;

  setText('fig-total', fmt(m.total));
  const counts = [fmt(forumCount) + ' on the forum', fmt(xCount) + ' on X'];
  if (playerCount) counts.push(fmt(playerCount) + ' in-game');
  setText('fig-total-detail', counts.join(' · '));
  // Post dates are UTC days, so "the last 7 days" is counted in UTC too.
  const today = Math.floor(Date.now() / DAY) * DAY;
  const posted = (after, upTo) => dates.filter((d) => d > isoDay(after) && d <= isoDay(upTo)).length;
  setText('fig-week', fmt(posted(today - 7 * DAY, today)));
  setText('fig-week-detail', fmt(posted(today - 14 * DAY, today - 7 * DAY)) + ' in the 7 days before');
  const readCases = allCases.filter((c) => c.labels);
  const paid = readCases.filter((c) => PAID_PLANS.includes(c.labels.plan)).length;
  setText('fig-paid', fmt(paid));
  setText('fig-paid-detail', readCases.length ? Math.round((paid / readCases.length) * 100) + '% of the ' + fmt(readCases.length) + ' reports read so far' : 'no reports read yet');
  setText('fig-views', fmt(m.totalThreadViews));
  setText('fig-views-detail', fmt(m.totalThreadPosts) + ' posts across ' + (m.threads || []).length + ' threads');

  $('tab-count-all').textContent = fmt(m.total);
  $('tab-count-forum').textContent = fmt(forumCount);
  $('tab-count-x').textContent = fmt(xCount);
  $('tab-count-player').textContent = fmt(playerCount);

  if (m.lastSyncedAt) {
    const d = new Date(m.lastSyncedAt);
    const when = Number.isNaN(d.getTime())
      ? ''
      : d.toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    $('updated-line').textContent = when
      ? (fromSnapshot ? (sample ? 'Fictional sample reports, shown because no API is running.' : 'Saved snapshot from ' + when + '.') : 'Loaded ' + when + '. New posts are collected every 6 hours.')
      : '';
  } else {
    $('updated-line').textContent = '';
  }

  const share =
    fmt(m.total) + ' reports of Google Antigravity lockouts in the 403 ledger. Explore the sources and timeline.';
  $('btn-data-share-x').href =
    'https://x.com/intent/tweet?text=' + encodeURIComponent(share) + '&url=' + encodeURIComponent(location.origin + location.pathname);

  const cov = m.sourceCoverage;
  if (cov && cov.forum && cov.x) {
    $('coverage-summary').textContent =
      'Forum reports run from ' + shortDate(cov.forum.firstDate) + ' to ' + shortDate(cov.forum.lastDate) +
      '. X reports run from ' + shortDate(cov.x.firstDate) + ' to ' + shortDate(cov.x.lastDate) + '.';
  }
}

// ---------------------------------------------------------------- period + charts
const inPeriod = (c) => !period || (!!c.date && c.date >= period.from && c.date <= period.to);

/** Reads the zoom off the timeline. Cheap, so it runs on every step of a drag. */
function syncPeriod() {
  const r = timeline.range;
  period = !r || r.full ? null : { a: r.a, b: r.b, from: isoDay(r.a), to: isoDay(r.b), label: rangeLabel(r.a, r.end) };
  if (!r) {
    $('timeline-range').textContent = '';
    return;
  }
  const n = (r.mode === 'x' ? 0 : r.forum) + (r.mode === 'forum' ? 0 : r.x);
  const noun = (r.mode === 'forum' ? 'forum ' : r.mode === 'x' ? 'X ' : 'forum and X ') + (n === 1 ? 'report' : 'reports');
  $('timeline-range').textContent =
    (r.weekly ? 'Weekly' : 'Daily') + ' counts, ' + rangeLabel(r.a, r.end) + '. ' + fmt(n) + ' ' + noun + '.';

  // A preset stays lit while the period still ends on the newest day and is about that long.
  const days = (r.b - r.a) / DAY + 1;
  const atEnd = r.b === timeline.series.last;
  const preset = r.full ? '0' : atEnd && days >= 30 && days <= 36 ? '30' : atEnd && days >= 90 && days <= 97 ? '90' : '';
  setPressed('[data-range-preset]', 'rangePreset', preset);
  renderEventsKey(r);
}

/** The numbered events that fall inside the period on show, listed under the chart. */
function renderEventsKey(r) {
  const key = $('timeline-events');
  const shown = events.map((ev, i) => ({ ...ev, n: i + 1 })).filter((ev) => ev.t >= r.a && ev.t <= r.end + (r.weekly ? 6 * DAY : 0));
  key.hidden = !shown.length;
  $('timeline-events-note').hidden = !shown.some((ev) => ev.kind === 'model');
  key.replaceChildren(
    ...shown.map((ev) => {
      const li = document.createElement('li');
      const num = document.createElement('span');
      num.className = ev.kind === 'model' ? 'event-n model' : 'event-n';
      num.textContent = ev.n;
      const date = document.createElement('b');
      date.textContent = shortDate(isoDay(ev.t), false) + ' ';
      li.append(num, date);
      if (webUrl(ev.url)) {
        const a = document.createElement('a');
        a.href = webUrl(ev.url);
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = ev.label;
        li.append(a);
      } else li.append(ev.label);
      return li;
    })
  );
}

/** The dates the big forum threads opened, plus anything listed by hand in timelineEvents.js. */
function buildEvents() {
  const list = [];
  for (const t of meta.threads || []) {
    const day = dayOf(String(t.createdAt || '').slice(0, 10));
    if ((t.postsCount || 0) < 40 || Number.isNaN(day)) continue;
    const title = String(t.title || '').replace(/\s+/g, ' ').trim();
    list.push({ t: day, label: 'Forum thread opens: “' + (title.length > 70 ? title.slice(0, 68).trim() + '…' : title) + '”', url: t.url, kind: 'thread' });
  }
  for (const e of TIMELINE_EVENTS) {
    const day = dayOf(e.date);
    if (!Number.isNaN(day) && e.label) list.push({ t: day, label: String(e.label), url: e.url, kind: e.kind === 'model' ? 'model' : 'other' });
  }
  return list.sort((a, b) => a.t - b.t);
}

function renderPeriodNotes() {
  document.querySelectorAll('[data-period-note]').forEach((note) => {
    note.hidden = !period;
    if (period) note.querySelector('span').textContent = 'Showing ' + period.label + '.';
  });
  const chip = $('btn-clear-period');
  chip.hidden = !period;
  if (period) $('active-period-label').textContent = period.label;
}

function renderWeekday() {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const c of allCases) if (c.date && inPeriod(c)) counts[(parseDay(c.date).getUTCDay() + 6) % 7] += 1;
  tableData.weekday = weekdayChart($('chart-weekday'), counts);
  tables.weekday();
}

/** Per calendar month: n dated reports, k of them matching. Empty months stay in so the axis has no holes. */
function monthly(test, pool = () => true) {
  const dated = allCases.filter((c) => c.date && pool(c));
  if (!dated.length) return [];
  const key = (c) => c.date.slice(0, 7);
  const keys = dated.map(key).sort();
  const index = new Map();
  const months = [];
  let [y, m] = keys[0].split('-').map(Number);
  const [endY, endM] = keys[keys.length - 1].split('-').map(Number);
  while (y < endY || (y === endY && m <= endM)) {
    index.set(y + '-' + String(m).padStart(2, '0'), months.length);
    months.push({ t: Date.UTC(y, m - 1, 1), n: 0, k: 0 });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  for (const c of dated) {
    const slot = months[index.get(key(c))];
    if (!slot) continue; // a date that is not YYYY-MM-DD
    slot.n += 1;
    if (test(c)) slot.k += 1;
  }
  return months;
}

/** The trend charts always show all time. A band marks the zoomed period. */
function renderTrends() {
  const band = period && { a: period.a, b: period.b };
  tableData.running = runningTotal($('chart-running'), timeline.series, band);
  // Shares are of the reports the model has read, so a month it has not reached yet does not read as zero.
  const read = (c) => !!c.labels;
  const tool = monthly((c) => c.labels.tooling === 'third_party', read);
  const paid = monthly((c) => PAID_PLANS.includes(c.labels.plan), read);
  const noReply = monthly((c) => c.labels.reply === 'none', read);
  const restored = monthly((c) => c.labels.outcome === 'restored', read);
  // Charts that sit side by side share a scale, rounded up to the next 20%, so the two panels compare.
  const scale = (...sets) => Math.min(1, Math.ceil(Math.max(0.2, ...sets.flat().map((mo) => (mo.n ? mo.k / mo.n : 0))) * 5 - 1e-9) / 5);
  const top = scale(tool, paid);
  const low = scale(noReply, restored);
  tableData.tool = shareChart($('chart-share-tool'), tool, { max: top, band, what: 'say they used a third-party tool' });
  tableData.paid = shareChart($('chart-share-paid'), paid, { max: top, band, what: 'say they are on a paid plan' });
  tableData.noreply = shareChart($('chart-share-noreply'), noReply, { max: low, band, what: 'had no reply to an appeal' });
  tableData.restored = shareChart($('chart-share-restored'), restored, { max: low, band, what: 'say access was restored' });
  for (const name of ['running', 'tool', 'paid', 'noreply', 'restored']) tables[name]();
}

/** Everything the period scopes. Debounced while a zoom is being dragged. */
function renderScoped() {
  // Screen readers hear the new period once it settles, not on every step of a drag.
  $('timeline-status').textContent = $('timeline-range').textContent;
  renderPeriodNotes();
  renderBarLists();
  renderWeekday();
  renderTrends();
  resetAndFilter();
  tables.timeline();
}

function onTimelineChange() {
  syncPeriod();
  tables.timeline();
  clearTimeout(scopeTimer);
  scopeTimer = setTimeout(renderScoped, 140);
}

// ---------------------------------------------------------------- bar lists
function renderBarLists() {
  // Counted here, not read from meta, so the lists can follow the zoomed period.
  const { read, total } = renderLabelLists(allCases.filter(inPeriod), activeFilter);
  $('labels-read').textContent = read === total
    ? 'All ' + fmt(total) + ' reports in this period have been read.'
    : fmt(read) + ' of the ' + fmt(total) + ' reports in this period have been read so far. New reports are read within the hour.';
  restoredTable($('restored-rows'), allCases);
}

// ---------------------------------------------------------------- reach
function renderReach() {
  const onX = allCases.filter((c) => reportPlatform(c) === 'x');
  setText('fig-followers', fmt(onX.reduce((s, c) => s + (c.followersCount || 0), 0)));
  setText('fig-followers-detail', 'across ' + fmt(onX.filter((c) => c.followersCount > 0).length) + ' accounts posting on X');
  const liked = allCases.filter((c) => c.likes > 0);
  setText('fig-likes', fmt(liked.reduce((s, c) => s + c.likes, 0)));
  setText('fig-likes-detail', 'on ' + fmt(liked.length) + ' of the reports');
  const top = [...liked].sort((a, b) => b.likes - a.likes).slice(0, 5);
  $('liked-list').innerHTML = top.length
    ? top
        .map((c) => {
          const platform = reportPlatform(c);
          return (
            '<tr><td class="right num" style="padding-right: 20px">' + fmt(c.likes) + '</td><td class="nowrap">' + esc(SOURCE_NAMES[platform] || platform) + ', ' + esc(shortDate(c.date)) +
            '</td><td class="quote-cell"><div class="quote">' + esc(c.quote) + '</div></td><td class="nowrap">' +
            (webUrl(c.sourceUrl) ? '<a href="' + esc(webUrl(c.sourceUrl)) + '" target="_blank" rel="noopener noreferrer">Open<span style="position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden"> the post</span></a>' : '') +
            '</td></tr>'
          );
        })
        .join('')
    : '<tr><td colspan="4" class="empty">No likes recorded yet.</td></tr>';
}

/** Total views of the followed threads at each reading. Needs a few readings before it says anything. */
function renderThreadGrowth() {
  const byTime = new Map();
  for (const h of meta.threadHistory || []) {
    const t = Date.parse(String(h.at).replace(/Z$/, ':00Z'));
    if (Number.isNaN(t)) continue;
    if (!byTime.has(t)) byTime.set(t, []);
    byTime.get(t).push(h);
  }
  // A thread missing from one reading keeps its last known count, so a failed fetch does not show as a fall.
  const latest = new Map();
  const points = [...byTime].sort((a, b) => a[0] - b[0]).map(([t, rows]) => {
    for (const h of rows) latest.set(h.topicId, h.views || 0);
    return { t, v: [...latest.values()].reduce((s, v) => s + v, 0) };
  });
  const wait = $('thread-growth-wait');
  const enough = points.length >= 3;
  wait.hidden = enough;
  $('chart-thread-views').hidden = !enough;
  $('table-threadviews').hidden = !enough;
  if (!enough) {
    wait.textContent = points.length
      ? 'Readings started on ' + shortDate(isoDay(points[0].t)) + ', one every 6 hours. The chart appears after three.'
      : 'No readings yet. One is saved every 6 hours.';
    return;
  }
  tableData.threadviews = trendLine($('chart-thread-views'), points, { caption: 'Views of the followed forum threads', unit: 'Views' });
  tables.threadviews();
}

// ---------------------------------------------------------------- threads
function renderThreads() {
  const rows = [...(meta.threads || [])].sort((a, b) => (b.views || 0) - (a.views || 0));
  $('threads-list').innerHTML = rows.length
    ? rows
        .map(
          (t) =>
            '<tr><td>' + (webUrl(t.url)
              ? '<a href="' + esc(webUrl(t.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(t.title) + '</a>'
              : esc(t.title)) + '</td>' +
            '<td class="nowrap">' + esc(shortDate(t.createdAt)) + '</td>' +
            '<td class="right num">' + fmt(t.postsCount) + '</td>' +
            '<td class="right num">' + fmt(t.views) + '</td></tr>'
        )
        .join('')
    : '<tr><td colspan="4" class="empty">No threads are being followed yet.</td></tr>';
}

// ---------------------------------------------------------------- directory
function buildRows() {
  const tbody = $('cases-tbody');
  const frag = document.createDocumentFragment();
  const sorted = [...allCases].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  for (const c of sorted) {
    const platform = reportPlatform(c);
    const tr = document.createElement('tr');
    tr.dataset.platform = platform;
    tr.dataset.community = isPlayerCase(c) ? '1' : '0';
    tr.dataset.date = c.date || '';
    rowReport.set(tr, c);
    tr.dataset.search = (c.alias + ' ' + (c.displayName || '') + ' ' + c.quote).toLowerCase();
    const initial = (String(c.alias).replace(/^@/, '')[0] || '?').toUpperCase();
    const tags = labelTags(c);
    tr.innerHTML =
      '<th scope="row" data-value="' + esc(String(c.alias).replace(/^@/, '')) + '"><div class="person">' +
      (c.avatarUrl
        ? '<img class="avatar" src="' + esc(c.avatarUrl) + '" alt="" loading="lazy" data-initial="' + esc(initial) + '" />'
        : '<span class="avatar" aria-hidden="true">' + esc(initial) + '</span>') +
      '<span class="handle">' + esc(c.alias) + '</span></div></th>' +
      '<td class="nowrap" data-value="' + esc(SOURCE_NAMES[platform] || platform) + '">' + esc(SOURCE_NAMES[platform] || platform) + '</td>' +
      '<td class="nowrap num" data-value="' + esc(c.date) + '">' + esc(shortDate(c.date)) + '</td>' +
      '<td class="quote-cell"><div class="quote">' + esc(c.quote) + '</div>' +
      (tags.length ? '<div class="tags">' + tags.map((t) => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>' : '') +
      '</td>' +
      '<td class="nowrap">' +
      (platform !== 'player' && webUrl(c.sourceUrl) ? '<a href="' + esc(webUrl(c.sourceUrl)) + '" target="_blank" rel="noopener noreferrer">Open<span style="position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden"> post by ' + esc(c.alias) + '</span></a>' : '') +
      '</td>';
    frag.appendChild(tr);
  }
  tbody.replaceChildren(frag);
  // Rows are rebuilt newest first, so the header must say so.
  for (const h of $('cases-table').tHead.rows[0].cells) h.removeAttribute('aria-sort');
  $('cases-table').tHead.rows[0].cells[2].setAttribute('aria-sort', 'descending');
  applyFilters();
}

function applyFilters() {
  const q = searchQuery.trim().toLowerCase();
  let matches = 0;
  for (const row of $('cases-tbody').rows) {
    let ok =
      activePlatform === 'all' ||
      (activePlatform === 'player' ? row.dataset.community === '1' : row.dataset.platform === activePlatform);
    if (ok && activeFilter) ok = matchesLabel(rowReport.get(row) || {}, activeFilter.kind, activeFilter.value);
    if (ok && period) ok = !!row.dataset.date && row.dataset.date >= period.from && row.dataset.date <= period.to;
    if (ok && q) ok = row.dataset.search.includes(q);
    if (ok) matches += 1;
    row.hidden = !ok || matches > pageLimit;
  }
  $('shown-count').textContent = fmt(matches);
  $('shown-label').textContent = (matches === 1 ? 'report' : 'reports') + (matches > pageLimit ? ', showing the first ' + fmt(pageLimit) : '');
  $('cases-empty').hidden = matches !== 0;
  const more = $('btn-show-more');
  more.hidden = matches <= pageLimit;
  more.textContent = 'Show ' + fmt(Math.min(PAGE_SIZE, matches - pageLimit)) + ' more';

  const chip = $('btn-clear-filter');
  chip.hidden = !activeFilter;
  if (activeFilter) $('active-filter-label').textContent = activeFilter.label;
  document.querySelectorAll('.barlist button').forEach((b) => {
    const on = !!activeFilter && b.dataset.kind === activeFilter.kind && b.dataset.value === activeFilter.value;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function resetAndFilter() {
  pageLimit = PAGE_SIZE;
  applyFilters();
}

function setupSorting() {
  const table = $('cases-table');
  const tbody = $('cases-tbody');
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const sortBy = (button) => {
    const th = button.closest('th');
    const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
    for (const h of table.tHead.rows[0].cells) h.removeAttribute('aria-sort');
    th.setAttribute('aria-sort', direction);
    const col = th.cellIndex;
    const factor = direction === 'ascending' ? 1 : -1;
    const keyed = [...tbody.rows].map((row) => ({ row, val: row.cells[col].dataset.value ?? row.cells[col].textContent.trim() }));
    keyed.sort((a, b) => factor * collator.compare(a.val, b.val));
    tbody.append(...keyed.map((k) => k.row));
    resetAndFilter();
    $('table-sort-status').textContent = 'Sorted by ' + button.textContent.trim() + ', ' + direction;
  };
  // One listener path only, so a click never sorts twice.
  table.tHead.addEventListener('click', (e) => {
    const button = e.target.closest('button[command="--sort"]');
    if (button) sortBy(button);
  });
}

// ---------------------------------------------------------------- load + bind
async function loadData() {
  let json;
  let fromSnapshot = false;
  try {
    const res = await fetch('/api/cases', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    json = await res.json();
  } catch {
    fromSnapshot = true;
    json = await (await fetch('/suspensions.json')).json();
  }
  allCases = json.cases || [];
  meta = json.meta;
  if (!meta) throw new Error('No data');
  renderFigures(fromSnapshot, json.sample === true);
  timeline.setData(allCases.filter((c) => c.date && !isPlayerCase(c) && (c.platform === 'forum' || c.platform === 'x')));
  events = buildEvents();
  timeline.setEvents(events);
  if (firstLoad) {
    // The page opens on the newest 90 days. A later reload, after an import, keeps the reader's period.
    firstLoad = false;
    timeline.preset(90);
    clearTimeout(scopeTimer);
  }
  syncPeriod();
  renderPeriodNotes();
  renderBarLists();
  renderWeekday();
  renderTrends();
  renderThreads();
  renderReach();
  renderThreadGrowth();
  buildRows();
  tables.timeline();
}

function showLoadError() {
  document.querySelectorAll('.skeleton').forEach((el) => {
    el.textContent = '–';
    el.classList.remove('skeleton');
  });
  const line = $('updated-line');
  line.textContent = 'The reports could not be loaded. ';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'chip';
  retry.textContent = 'Try again';
  retry.addEventListener('click', () => {
    line.textContent = 'Loading the latest reports…';
    loadData().catch(showLoadError);
  });
  line.append(retry, ' ');
}

function setPressed(selector, attr, value) {
  document.querySelectorAll(selector).forEach((b) => b.setAttribute('aria-pressed', b.dataset[attr] === value ? 'true' : 'false'));
}

function init() {
  once('data');
  setupSorting();
  timeline = createTimeline({ host: $('chart-timeline'), overview: $('chart-overview'), onChange: onTimelineChange });
  tables.timeline = lazyTable($('table-timeline'), () => timeline.table());
  for (const name of ['running', 'weekday', 'tool', 'paid', 'noreply', 'restored', 'threadviews']) tables[name] = lazyTable($('table-' + name), () => tableData[name]);

  document.querySelectorAll('[data-range-preset]').forEach((btn) =>
    btn.addEventListener('click', () => timeline.preset(Number(btn.dataset.rangePreset)))
  );
  document.addEventListener('click', (e) => {
    const clear = e.target.closest('[data-clear-period]');
    if (!clear) return;
    // The button is about to hide, so park the focus on something that stays.
    const heading = clear.closest('section')?.querySelector('h2');
    timeline.reset();
    clearTimeout(scopeTimer);
    renderScoped();
    if (clear.id === 'btn-clear-period') $('search-cases').focus();
    else if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  });

  $('search-cases').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    resetAndFilter();
  });
  document.querySelectorAll('[data-platform-tab]').forEach((btn) =>
    btn.addEventListener('click', () => {
      activePlatform = btn.dataset.platformTab;
      setPressed('[data-platform-tab]', 'platformTab', activePlatform);
      resetAndFilter();
    })
  );
  document.querySelectorAll('[data-timeline-mode]').forEach((btn) =>
    btn.addEventListener('click', () => {
      timelineMode = btn.dataset.timelineMode;
      setPressed('[data-timeline-mode]', 'timelineMode', timelineMode);
      timeline.setMode(timelineMode);
      syncPeriod();
      $('timeline-status').textContent = $('timeline-range').textContent;
    })
  );
  document.addEventListener('click', (e) => {
    const bar = e.target.closest('.barlist button');
    if (!bar) return;
    const same = activeFilter && activeFilter.kind === bar.dataset.kind && activeFilter.value === bar.dataset.value;
    activeFilter = same ? null : { kind: bar.dataset.kind, value: bar.dataset.value, label: bar.dataset.label || bar.dataset.value };
    resetAndFilter();
    if (!same) $('h-directory').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
  $('btn-clear-filter').addEventListener('click', () => {
    activeFilter = null;
    resetAndFilter();
    $('search-cases').focus(); // the chip is about to hide, so keep focus somewhere useful
  });
  $('btn-show-more').addEventListener('click', () => {
    pageLimit += PAGE_SIZE;
    applyFilters();
  });
  // Broken avatars fall back to an initial.
  $('cases-tbody').addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const span = document.createElement('span');
      span.className = 'avatar';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = img.dataset.initial || '?';
      img.replaceWith(span);
    },
    true
  );

  $('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ meta, cases: allCases }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'antigravity-403-reports.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $('form-import-x').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('input-x-url');
    const status = $('import-status');
    const button = $('btn-import-x');
    const url = input.value.trim();
    if (!url) return;
    status.className = 'form-status';
    status.textContent = 'Checking the post…';
    button.disabled = true;
    try {
      const res = await fetch('/api/import-x', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'The post could not be added.');
      input.value = '';
      const added = 'Added ' + (data.caseItem?.alias || 'the post') + '.';
      try {
        await loadData();
        status.textContent = added;
      } catch {
        status.textContent = added + ' Reload the page to see it in the list.';
      }
    } catch (err) {
      status.className = 'form-status error';
      status.textContent = (err.message || 'The post could not be added.') + ' Check the link and try again.';
    } finally {
      button.disabled = false;
    }
  });

  let resizeTimer = 0;
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    // A phone's address bar changes the height on scroll. Only a new width needs a redraw.
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!meta) return;
      timeline.resize();
      syncPeriod();
      renderWeekday();
      renderTrends();
      renderThreadGrowth();
    }, 150);
  });

  loadData().catch((err) => {
    console.error('Data page failed to load', err);
    showLoadError();
  });
}

init();
