import { fmt } from './dataCharts.js';
/**
 * The "What the reports say" lists on /data. An AI model reads each post and answers the same closed
 * questions (server/caseLabels.mjs); a report's answers arrive as report.labels, or null when it has
 * not been read yet. Every row of every list is a filter for the list of reports.
 */

const NOT_STATED = 'not_stated|not_mentioned|unclear';

/** rows: [label key, value, text]. ordered lists keep their order; the others sort by count. */
export const LABEL_LISTS = [
  {
    host: 'list-plan',
    rows: [
      ['plan', 'ultra', 'Google AI Ultra'],
      ['plan', 'pro', 'Google AI Pro'],
      ['plan', 'paid_other', 'Paying, plan not named'],
      ['plan', 'free', 'Free plan']
    ],
    rest: ['plan', 'Plan not stated']
  },
  {
    host: 'list-tooling',
    rows: [
      ['tooling', 'third_party', 'Say they used a third-party tool'],
      ['tooling', 'official_only', 'Say they used official tools only']
    ],
    rest: ['tooling', 'Not stated either way']
  },
  {
    host: 'list-appeals',
    ordered: true,
    rows: [
      ['appealed', 'yes', 'Say they appealed or contacted support'],
      ['reply', 'none', 'Appealed and had no reply when they wrote'],
      ['reply', 'automated', 'Got an automatic reply only'],
      ['reply', 'human', 'Got a reply from a person'],
      ['outcome', 'restored', 'Say access was restored'],
      ['outcome', 'denied', 'Say the appeal was refused']
    ]
  },
  {
    host: 'list-reason',
    rows: [
      ['reason', 'no_specific_reason', 'Only “Terms of Service”, nothing specific'],
      ['reason', 'third_party_tool', 'Third-party tools or automated access'],
      ['reason', 'usage', 'Heavy use, abuse or account sharing'],
      ['reason', 'payment', 'A billing or payment problem'],
      ['reason', 'other', 'Another specific reason']
    ],
    rest: ['reason', 'Post does not say']
  },
  {
    host: 'list-duration',
    ordered: true,
    rows: [
      ['duration', 'under_3_days', 'Under 3 days'],
      ['duration', 'days_3_to_7', '3 to 7 days'],
      ['duration', 'weeks_1_to_4', '1 to 4 weeks'],
      ['duration', 'over_1_month', 'Over a month']
    ],
    rest: ['duration', 'Post does not say']
  },
  {
    host: 'list-also',
    rows: [
      ['still_billed', 'yes', 'Paying for a subscription they can’t use'],
      ['scope', 'wider', 'Other Google services blocked too'],
      ['scope', 'antigravity_only', 'Only Antigravity blocked'],
      ['vpn', 'yes', 'Used a VPN or changed country'],
      ['work_impact', 'yes', 'Say it is harming their work or studies'],
      ['refund', 'wants', 'Ask for a refund'],
      ['refund', 'refused', 'Say a refund was refused'],
      ['refund', 'received', 'Say they got a refund']
    ]
  }
];

/** Short tags shown under a report in the list. */
const TAGS = [
  ['plan', 'ultra', 'Ultra'],
  ['plan', 'pro', 'Pro'],
  ['plan', 'paid_other', 'Paying'],
  ['tooling', 'third_party', 'Third-party tool'],
  ['tooling', 'official_only', 'Official tools only'],
  ['reply', 'none', 'No reply to appeal'],
  ['outcome', 'restored', 'Access restored'],
  ['outcome', 'denied', 'Appeal refused'],
  ['still_billed', 'yes', 'Still paying']
];

/** value may list several answers with |, as the "not stated" rows do. */
export const matchesLabel = (report, key, value) => !!report.labels && String(value).split('|').includes(report.labels[key]);

export const labelTags = (report) => (report.labels ? TAGS.filter(([k, v]) => report.labels[k] === v).map((t) => t[2]) : []);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Draws every list for the reports in scope. active is the current filter, { kind, value } or null. */
export function renderLabelLists(scope, active) {
  const read = scope.filter((c) => c.labels);
  const base = read.length;
  for (const list of LABEL_LISTS) {
    const host = document.getElementById(list.host);
    if (!host) continue;
    if (!base) {
      host.innerHTML = '<li class="empty">No reports read in this period yet.</li>';
      continue;
    }
    let rows = list.rows.map(([key, value, text]) => ({ key, value, text, n: read.filter((c) => c.labels[key] === value).length }));
    if (!list.ordered) rows = rows.filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
    const max = Math.max(...rows.map((r) => r.n), 1);
    if (!rows.length && !list.rest) {
      host.innerHTML = '<li class="empty">None of the reports read in this period say any of these.</li>';
      continue;
    }
    if (list.rest) rows.push({ key: list.rest[0], value: NOT_STATED, text: list.rest[1], n: read.filter((c) => matchesLabel(c, list.rest[0], NOT_STATED)).length, muted: true });
    host.innerHTML = rows
      .map((r) => {
        const pct = Math.round((r.n / base) * 100);
        const pressed = !!active && active.kind === r.key && active.value === r.value;
        return (
          '<li class="' + (r.muted ? 'muted' : '') + '"><button type="button" data-kind="' + esc(r.key) + '" data-value="' + esc(r.value) +
          '" data-label="' + esc(r.text) + '" aria-pressed="' + (pressed ? 'true' : 'false') + '">' +
          '<span class="label">' + esc(r.text) + '</span>' +
          '<span class="val num"><b>' + fmt(r.n) + '</b> ' + (r.n && pct < 1 ? '&lt;1' : pct) + '%</span>' +
          (r.muted ? '' : '<span class="track"><span class="bar" style="width:' + (r.n ? Math.max(1, (r.n / max) * 100) : 0) + '%;' + (r.n ? '' : 'min-width:0') + '"></span></span>') +
          '</button></li>'
        );
      })
      .join('');
  }
  return { read: base, total: scope.length };
}

/** How many reports in each group say access came back. Small numbers: shown as a table, not a chart. */
export function restoredTable(host, cases) {
  const read = cases.filter((c) => c.labels);
  const groups = [
    ['All reports read', () => true],
    ['Google AI Ultra', (c) => c.labels.plan === 'ultra'],
    ['Google AI Pro', (c) => c.labels.plan === 'pro'],
    ['Plan not stated', (c) => matchesLabel(c, 'plan', NOT_STATED)],
    ['Say they used a third-party tool', (c) => c.labels.tooling === 'third_party'],
    ['Say they used official tools only', (c) => c.labels.tooling === 'official_only']
  ];
  host.innerHTML = groups
    .map(([name, test]) => {
      const group = read.filter(test);
      const back = group.filter((c) => c.labels.outcome === 'restored').length;
      const share = group.length ? (back / group.length) * 100 : 0;
      return (
        '<tr><th scope="row">' + esc(name) + '</th><td class="right num">' + fmt(group.length) + '</td><td class="right num">' + fmt(back) +
        '</td><td class="right num">' + (group.length ? (!back ? '0' : share < 1 ? '&lt;1' : share.toFixed(share < 10 ? 1 : 0)) + '%' : '–') + '</td></tr>'
      );
    })
    .join('');
}
