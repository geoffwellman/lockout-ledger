/**
 * Charts for the /data page. Plain SVG, no chart library.
 * Colour rule: blue is always the forum, orange is always X, and the warm ink is every report together.
 */

export const DAY = 86400000;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const fmt = (n) => Number(n || 0).toLocaleString('en-AU');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const snap = (t) => Math.round(t / DAY) * DAY;
const el = (tag, cls) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  return node;
};

export function parseDay(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}
export const dayOf = (iso) => parseDay(iso).getTime();
export const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
export function shortDate(iso, withYear = true) {
  if (!iso) return '';
  const d = parseDay(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + (withYear ? ' ' + d.getUTCFullYear() : '');
}
const dateLabel = (t, withYear = true) => shortDate(isoDay(t), withYear);
const weekdayOf = (t) => (new Date(t).getUTCDay() + 6) % 7;
export const monday = (t) => t - weekdayOf(t) * DAY;

/** "3 Nov to 30 Nov 2026"; the first date only carries a year when the years differ. */
export function rangeLabel(a, b) {
  if (a === b) return dateLabel(a);
  const sameYear = new Date(a).getUTCFullYear() === new Date(b).getUTCFullYear();
  return dateLabel(a, !sameYear) + ' to ' + dateLabel(b);
}

export function niceScale(v, most = 4) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000];
  const step = steps.find((s) => Math.ceil(v / s) <= most) || Math.ceil(v / most);
  const divisions = Math.max(2, Math.ceil(v / step));
  return { max: step * divisions, step, divisions };
}

/** Month labels for a continuous time axis, centred on the visible part of each month. */
function monthLabels(t0, t1, xOf, y, gap = 34) {
  let out = '';
  let lastX = -1000;
  const start = new Date(t0);
  let year = start.getUTCFullYear();
  let month = start.getUTCMonth();
  for (;;) {
    const from = Date.UTC(year, month, 1);
    if (from > t1) break;
    const to = Date.UTC(year, month + 1, 1) - DAY;
    const a = Math.max(from, t0);
    const b = Math.min(to, t1);
    const x = xOf((a + b + DAY) / 2);
    if (b - a >= 9 * DAY && x - lastX >= gap) {
      lastX = x;
      out += '<text class="axis" x="' + x.toFixed(1) + '" y="' + y + '" text-anchor="middle">' + MONTHS[month] +
        (month === 0 ? ' ' + year : '') + '</text>';
    }
    month += 1;
    if (month > 11) { month = 0; year += 1; }
  }
  return out;
}

function yGrid(pad, W, y, step, divisions, label = (v) => fmt(Math.round(v))) {
  let out = '';
  for (let i = 0; i <= divisions; i++) {
    const v = step * i;
    out += '<line class="grid" x1="' + pad.left + '" x2="' + (W - pad.right) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
    out += '<text class="axis" x="' + (pad.left - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + label(v) + '</text>';
  }
  return out;
}

/** A column with a rounded data end and a square foot on the baseline. */
function column(x0, yTop, w, h, cls) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return '<path class="' + cls + '" d="M' + x0 + ' ' + (yTop + h) + 'V' + (yTop + r) + 'q0 ' + -r + ' ' + r + ' ' + -r +
    'h' + (w - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + (yTop + h) + 'z"/>';
}

/** Puts the read-out above the point (x, y). With no room above, it sits beside the mark, never on top of it. */
function placeTip(host, tip, html, x, y, half = 0) {
  tip.innerHTML = html;
  const tw = tip.offsetWidth;
  const th = tip.offsetHeight;
  let left = clamp(x - tw / 2, 0, Math.max(0, host.clientWidth - tw));
  let top = y - th - 12;
  if (top < 0) {
    const right = x + half + 10;
    left = right + tw <= host.clientWidth ? right : Math.max(0, x - half - 10 - tw);
    top = clamp(y, 0, Math.max(0, host.clientHeight - th));
  }
  tip.style.left = left + 'px';
  tip.style.top = top + 'px';
  tip.classList.add('on');
}
const tipRow = (key, label, value) =>
  '<div class="row"><span>' + key + label + '</span><span class="num">' + value + '</span></div>';
const swatch = (colour) => '<i class="swatch" style="background:var(--series-' + colour + ')"></i>';
const lineKey = (colour) => '<i class="key" style="background:var(--series-' + colour + ')"></i>';

/** Pointer read-out for the small charts. The svg is rebuilt on every render, so its listeners go with it. */
function attachHover(host, locate, describe) {
  const svg = host.querySelector('svg');
  const tip = host.querySelector('.tip');
  const leave = () => {
    tip.classList.remove('on');
    describe(null);
  };
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const hit = locate((e.clientX - r.left) * (svg.viewBox.baseVal.width / r.width));
    if (hit == null) return leave();
    const d = describe(hit);
    placeTip(host, tip, d.html, d.x, d.y, d.half);
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') leave(); });
  host.clearReadout = leave;
}

// A touch leaves its read-out up when the finger lifts. The next press anywhere else clears it.
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => {
    document.querySelectorAll('.chart .tip.on').forEach((tip) => {
      const host = tip.closest('.chart');
      if (host && !host.contains(e.target) && host.clearReadout) host.clearReadout();
    });
  });
}

// ---------------------------------------------------------------- table views
function fillTable(details, { caption, head, rows }) {
  let wrap = details.querySelector('.table-scroll');
  if (!wrap) {
    wrap = el('div', 'table-scroll');
    details.append(wrap);
  }
  const table = document.createElement('table');
  table.createCaption().textContent = caption;
  const headRow = table.createTHead().insertRow();
  head.forEach((text, i) => {
    const th = document.createElement('th');
    th.scope = 'col';
    if (i) th.className = 'right';
    const span = document.createElement('span');
    span.textContent = text;
    th.append(span);
    headRow.append(th);
  });
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    row.forEach((text, i) => {
      const cell = document.createElement(i ? 'td' : 'th');
      if (i) cell.className = 'right num';
      else cell.scope = 'row';
      cell.textContent = text;
      tr.append(cell);
    });
  }
  wrap.replaceChildren(table);
}

/** Every chart has a table twin. It is only built while its <details> is open. */
export function lazyTable(details, build) {
  const fill = () => {
    if (!details || !details.open) return;
    const spec = build();
    if (spec) fillTable(details, spec);
    else details.querySelector('.table-scroll')?.replaceChildren();
  };
  if (details) details.addEventListener('toggle', fill);
  return fill;
}

// ---------------------------------------------------------------- timeline with zoom
/**
 * The main chart. It shows a period of the data as weekly or daily columns, and the strip under it
 * (the overview) shows all time with a window that can be dragged or resized.
 */
export function createTimeline({ host, overview, onChange }) {
  const plot = el('div', 'plot');
  const tip = el('div', 'tip');
  tip.setAttribute('role', 'presentation');
  host.replaceChildren(plot, tip);

  let days = new Map(); // UTC day -> { forum, x }
  let D0 = 0; // first Monday
  let D1 = 0; // newest day with a report; the last week is usually a part week
  let view = null; // { a, b, weekly }, both ends inclusive
  let asked = null; // the period as requested, before week snapping, so a resize can snap it afresh
  let mode = 'all';
  let bins = [];
  let g = null;
  let og = null;
  let focusT = null;
  let events = []; // [{ t, label }] in date order; marked on the chart with their number
  let drag = null;
  let odrag = null;
  let pinch = null;
  let frame = 0;

  const showForum = () => mode !== 'x';
  const showX = () => mode !== 'forum';
  const total = (b) => (showForum() ? b.forum : 0) + (showX() ? b.x : 0);
  const width = () => Math.max(300, host.clientWidth);
  // Daily columns need about 7px each; past that the chart falls back to weeks.
  const dailyLimit = () => clamp(Math.floor((width() - 42) / 7), 28, 120);
  const isFull = () => !!view && view.a === D0 && view.b === D1;

  function normalise(a, b) {
    a = snap(a);
    b = snap(b);
    if (b < a) [a, b] = [b, a];
    if (b - a < 6 * DAY) {
      a = snap((a + b) / 2 - 3 * DAY);
      b = a + 6 * DAY;
    }
    const weekly = Math.min(b - a, D1 - D0) / DAY + 1 > dailyLimit();
    // Weeks slide against the Sunday that closes the newest week, so a part week at the end
    // never changes how many weeks are shown. The cut to the newest day comes last.
    const hi = weekly ? monday(D1) + 6 * DAY : D1;
    if (b > hi) { a -= b - hi; b = hi; }
    if (a < D0) { b = Math.min(hi, b + D0 - a); a = D0; }
    if (weekly) {
      a = monday(a);
      b = Math.min(D1, monday(b) + 6 * DAY);
    }
    return { a, b, weekly };
  }

  function setView(a, b) {
    if (!days.size) return;
    asked = { a, b };
    const next = normalise(a, b);
    if (view && next.a === view.a && next.b === view.b && next.weekly === view.weekly) return;
    view = next;
    render();
    placeWindow();
    if (onChange) onChange();
  }

  // ---- main chart
  function render() {
    if (!days.size || !view) {
      plot.innerHTML = '<p class="empty">No dated reports yet.</p>';
      bins = [];
      return;
    }
    const hadFocus = plot.contains(document.activeElement);
    const span = view.weekly ? 7 : 1;
    bins = [];
    for (let t = view.a; t <= view.b; t += span * DAY) {
      let forum = 0;
      let x = 0;
      for (let d = 0; d < span; d++) {
        const c = days.get(t + d * DAY);
        if (c) { forum += c.forum; x += c.x; }
      }
      bins.push({ t, span, forum, x });
    }

    const W = width();
    const H = W < 520 ? 220 : 260;
    // Event markers get a row of their own above the plot.
    const pad = { top: events.length ? 40 : 22, right: 4, bottom: 26, left: 38 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;
    const { max, step, divisions } = niceScale(Math.max(...bins.map(total), 1));
    const y = (v) => pad.top + ih - (v / max) * ih;
    const slot = iw / bins.length;
    const bw = Math.max(2, Math.min(24, slot - (slot > 6 ? 2 : 1)));
    g = { W, H, pad, iw, ih, slot, bw, y };

    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">';
    svg += yGrid(pad, W, y, step, divisions);

    // Numbered markers for dated events. The page lists what each number means under the chart.
    const marks = [];
    events.forEach((ev, n) => {
      const i = Math.floor((ev.t - view.a) / (span * DAY));
      if (i >= 0 && i < bins.length) marks.push({ n: n + 1, x: pad.left + i * slot + slot / 2, model: ev.kind === 'model' });
    });
    // Events close together would print their numbers on top of each other: spread them to the right,
    // then pull the row back in from the right edge. A short leader ties each number to its own day.
    const MARK_GAP = 19;
    marks.forEach((m, k) => { m.cx = Math.max(m.x, k ? marks[k - 1].cx + MARK_GAP : 9); });
    for (let k = marks.length - 1, limit = W - 10; k >= 0; k--) {
      // The floor keeps the first numbers on the chart if there are ever more events than the row can hold.
      marks[k].cx = Math.max(9, Math.min(marks[k].cx, limit));
      limit = marks[k].cx - MARK_GAP;
    }
    for (const m of marks) {
      const kind = m.model ? ' model' : '';
      svg += '<line class="event" x1="' + m.x + '" x2="' + m.x + '" y1="27" y2="' + y(0) + '"/>' +
        (Math.abs(m.cx - m.x) > 0.5 ? '<line class="event-lead" x1="' + m.cx.toFixed(1) + '" y1="18" x2="' + m.x + '" y2="27"/>' : '<line class="event-lead" x1="' + m.x + '" y1="18" x2="' + m.x + '" y2="27"/>') +
        '<circle class="event-dot' + kind + '" cx="' + m.cx.toFixed(1) + '" cy="9" r="8"/>' +
        '<text class="event-num' + kind + '" x="' + m.cx.toFixed(1) + '" y="13" text-anchor="middle">' + m.n + '</text>';
    }

    let lastLabelX = -100;
    if (view.weekly) {
      // Month labels at the first week that starts in each month.
      let lastMonth = -1;
      bins.forEach((b, i) => {
        const d = new Date(b.t);
        const mo = d.getUTCMonth();
        if (mo === lastMonth) return;
        lastMonth = mo;
        const x = pad.left + i * slot + slot / 2;
        if (x - lastLabelX < 34 || (i === 0 && d.getUTCDate() > 15)) return;
        lastLabelX = x;
        svg += '<text class="axis" x="' + x + '" y="' + (H - 6) + '" text-anchor="middle">' + MONTHS[mo] +
          (mo === 0 ? ' ' + d.getUTCFullYear() : '') + '</text>';
      });
    } else {
      const everyDay = bins.length <= 14;
      bins.forEach((b, i) => {
        const d = new Date(b.t);
        if (!everyDay && d.getUTCDay() !== 1) return;
        const x = pad.left + i * slot + slot / 2;
        if (x - lastLabelX < 48) return;
        lastLabelX = x;
        svg += '<text class="axis" x="' + x + '" y="' + (H - 6) + '" text-anchor="middle">' + d.getUTCDate() + ' ' +
          MONTHS[d.getUTCMonth()] + '</text>';
      });
    }

    let peak = 0;
    bins.forEach((b, i) => { if (total(b) > total(bins[peak])) peak = i; });
    const stop = focusT == null ? peak : clamp(Math.floor((focusT - view.a) / (span * DAY)), 0, bins.length - 1);

    bins.forEach((b, i) => {
      const x0 = pad.left + i * slot + (slot - bw) / 2;
      const f = showForum() ? b.forum : 0;
      const xs = showX() ? b.x : 0;
      const base = y(0);
      const fh = base - y(f);
      const xh = base - y(xs);
      if (f && xs) {
        svg += '<rect class="forum" x="' + x0 + '" y="' + (base - fh) + '" width="' + bw + '" height="' + fh + '"/>';
        const gap = xh > 4 ? 2 : 0;
        svg += column(x0, base - fh - xh, bw, xh - gap, 'x');
      } else if (f) {
        svg += column(x0, base - fh, bw, fh, 'forum');
      } else if (xs) {
        svg += column(x0, base - xh, bw, xh, 'x');
      }
      if (i === peak && total(b) > 0) {
        const anchor = i > bins.length - 4 && bins.length > 6 ? 'end' : 'middle';
        const lx = anchor === 'end' ? x0 + bw : x0 + bw / 2;
        svg += '<text class="peak" x="' + lx + '" y="' + (y(total(b)) - 7) + '" text-anchor="' + anchor + '">' + fmt(total(b)) + '</text>';
      }
      const parts = [];
      if (showForum()) parts.push(b.forum + ' forum');
      if (showX()) parts.push(b.x + ' X');
      svg += '<rect class="hit" data-i="' + i + '" tabindex="' + (i === stop ? 0 : -1) + '" role="img" aria-label="' +
        (view.weekly ? 'Week of ' : WEEKDAYS[weekdayOf(b.t)] + ' ') + dateLabel(b.t) + ': ' + parts.join(', ') +
        '" x="' + (pad.left + i * slot) + '" y="' + pad.top + '" width="' + slot + '" height="' + ih + '"/>';
    });
    svg += '<rect class="sel" x="0" y="' + pad.top + '" width="0" height="' + ih + '" visibility="hidden"/></svg>';
    plot.innerHTML = svg;
    tip.classList.remove('on');
    if (hadFocus) {
      const target = plot.querySelector('.hit[data-i="' + stop + '"]');
      if (target) target.focus({ preventScroll: true });
    }
  }

  function showTip(i) {
    const b = bins[i];
    if (!b || !g) return;
    const title = view.weekly
      ? rangeLabel(b.t, Math.min(b.t + 6 * DAY, D1))
      : WEEKDAYS[weekdayOf(b.t)].slice(0, 3) + ' ' + dateLabel(b.t);
    let html = '<strong>' + title + '</strong>';
    if (showForum()) html += tipRow(swatch('forum'), 'Forum', fmt(b.forum));
    if (showX()) html += tipRow(swatch('x'), 'X', fmt(b.x));
    if (showForum() && showX()) html += tipRow('', 'Both', fmt(b.forum + b.x));
    placeTip(host, tip, html, g.pad.left + i * g.slot + g.slot / 2, g.y(total(b)) - 14, g.bw / 2);
    plot.querySelectorAll('.hit.active').forEach((n) => n.classList.remove('active'));
    const hit = plot.querySelector('.hit[data-i="' + i + '"]');
    if (hit) hit.classList.add('active');
  }
  function hideTip() {
    tip.classList.remove('on');
    plot.querySelectorAll('.hit.active').forEach((n) => n.classList.remove('active'));
  }

  const svgX = (clientX) => {
    const r = plot.querySelector('svg').getBoundingClientRect();
    return (clientX - r.left) * (g.W / r.width);
  };
  function indexAt(clientX, pin) {
    const i = Math.floor((svgX(clientX) - g.pad.left) / g.slot);
    if (pin) return clamp(i, 0, bins.length - 1);
    return i < 0 || i >= bins.length ? -1 : i;
  }

  function endDrag() {
    const sel = plot.querySelector('.sel');
    if (sel) sel.setAttribute('visibility', 'hidden');
    drag = null;
  }

  host.addEventListener('pointerdown', (e) => {
    if (e.button || !bins.length || !plot.contains(e.target)) return;
    drag = { id: e.pointerId, x0: e.clientX, moved: false };
    // A mouse press must not move the keyboard focus onto a column, or its read-out would stick after the drag.
    if (e.pointerType === 'mouse') e.preventDefault();
    if (e.pointerType === 'touch') {
      const i = indexAt(e.clientX);
      if (i >= 0) showTip(i);
    }
  });
  host.addEventListener('pointermove', (e) => {
    if (!bins.length || !plot.querySelector('svg')) return;
    if (drag && drag.id === e.pointerId && e.buttons === 0) endDrag();
    if (drag && drag.id === e.pointerId) {
      if (!drag.moved && Math.abs(e.clientX - drag.x0) > 6) {
        drag.moved = true;
        host.setPointerCapture(e.pointerId);
        hideTip();
      }
      if (drag.moved) {
        const lo = g.pad.left;
        const hi = g.pad.left + g.iw;
        const a = clamp(svgX(Math.min(drag.x0, e.clientX)), lo, hi);
        const b = clamp(svgX(Math.max(drag.x0, e.clientX)), lo, hi);
        const sel = plot.querySelector('.sel');
        sel.setAttribute('x', a);
        sel.setAttribute('width', Math.max(0, b - a));
        sel.setAttribute('visibility', 'visible');
        return;
      }
    }
    const i = indexAt(e.clientX);
    if (i >= 0) showTip(i);
    else hideTip();
  });
  host.addEventListener('pointerup', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const moved = drag.moved;
    const i0 = indexAt(Math.min(drag.x0, e.clientX), true);
    const i1 = indexAt(Math.max(drag.x0, e.clientX), true);
    endDrag();
    // A drag picks whole columns. One daily column is too small a period to be worth a zoom.
    if (moved && (i1 > i0 || view.weekly)) {
      focusT = null;
      setView(bins[i0].t, Math.min(D1, bins[i1].t + (bins[i1].span - 1) * DAY));
    }
  });
  host.addEventListener('pointercancel', endDrag);
  host.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && (!drag || !drag.moved)) hideTip(); });
  host.clearReadout = hideTip;
  host.addEventListener('dblclick', (e) => {
    if (!plot.contains(e.target) || !days.size) return;
    e.preventDefault();
    focusT = null;
    setView(D0, D1);
  });

  // Ctrl or Cmd with the wheel zooms, which is also what a trackpad pinch sends. A plain wheel scrolls the page.
  host.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !bins.length) return;
    e.preventDefault();
    const now = performance.now();
    if (!pinch || now - pinch.at > 400) pinch = { a: view.a, b: view.b + DAY };
    pinch.at = now;
    const frac = clamp((svgX(e.clientX) - g.pad.left) / g.iw, 0, 1);
    const anchor = view.a + frac * (view.b + DAY - view.a);
    const k = clamp(Math.exp(e.deltaY * 0.01), 0.5, 2);
    const whole = D1 + DAY - D0;
    const size = clamp((pinch.b - pinch.a) * k, 7 * DAY, whole);
    const share = clamp((anchor - pinch.a) / (pinch.b - pinch.a), 0, 1);
    pinch.a = clamp(anchor - share * size, D0, D1 + DAY - size);
    pinch.b = pinch.a + size;
    focusT = null;
    setView(pinch.a, pinch.b - DAY);
  }, { passive: false });

  host.addEventListener('focusin', (e) => {
    const hit = e.target.closest && e.target.closest('.hit');
    if (!hit) return;
    const i = Number(hit.dataset.i);
    if (bins[i]) focusT = bins[i].t;
    showTip(i);
  });
  host.addEventListener('focusout', hideTip);

  function focusBin(i) {
    plot.querySelectorAll('.hit[tabindex="0"]').forEach((n) => n.setAttribute('tabindex', '-1'));
    const hit = plot.querySelector('.hit[data-i="' + i + '"]');
    if (!hit) return;
    hit.setAttribute('tabindex', '0');
    hit.focus({ preventScroll: true });
  }
  function zoomAround(b, k) {
    const whole = D1 + DAY - D0;
    const size = clamp(snap((view.b + DAY - view.a) * k), 7 * DAY, whole);
    const a = snap(b.t + (b.span * DAY) / 2 - size / 2);
    focusT = b.t;
    setView(a, a + size - DAY);
  }
  host.addEventListener('keydown', (e) => {
    const hit = e.target.closest && e.target.closest('.hit');
    if (!hit || e.altKey || e.ctrlKey || e.metaKey) return;
    const i = Number(hit.dataset.i);
    const b = bins[i];
    if (!b) return;
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (dir) {
      const j = i + dir;
      if (j >= 0 && j < bins.length) focusBin(j);
      else if (!isFull()) {
        // At the edge of a zoomed period the arrows slide the period along.
        const stepMs = b.span * DAY;
        focusT = clamp(b.t + dir * stepMs, D0, D1);
        setView(view.a + dir * stepMs, view.b + dir * stepMs);
      }
    } else if (e.key === 'Home') focusBin(0);
    else if (e.key === 'End') focusBin(bins.length - 1);
    else if (e.key === '+' || e.key === '=') zoomAround(b, 0.5);
    else if (e.key === '-' || e.key === '_') zoomAround(b, 2);
    else if (e.key === '0' || e.key === 'Escape') { focusT = b.t; setView(D0, D1); }
    else return;
    e.preventDefault();
  });

  // ---- overview strip
  function drawOverview() {
    og = null;
    if (!overview) return;
    if (!days.size) { overview.replaceChildren(); return; }
    const W = width();
    const H = 58;
    const pad = { top: 4, right: 4, bottom: 18, left: 38 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;
    const whole = D1 + DAY - D0;
    const x = (t) => pad.left + ((t - D0) / whole) * iw;
    const weeks = [];
    for (let t = D0; t <= D1; t += 7 * DAY) {
      let n = 0;
      for (let d = 0; d < 7; d++) {
        const c = days.get(t + d * DAY);
        if (c) n += (showForum() ? c.forum : 0) + (showX() ? c.x : 0);
      }
      weeks.push(n);
    }
    const max = Math.max(...weeks, 1);
    const slot = ((7 * DAY) / whole) * iw;
    const bw = Math.max(1, slot - 1);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">';
    svg += '<line class="grid" x1="' + pad.left + '" x2="' + (W - pad.right) + '" y1="' + (pad.top + ih) + '" y2="' + (pad.top + ih) + '"/>';
    weeks.forEach((n, i) => {
      const h = n ? Math.max(1, (n / max) * ih) : 0;
      const x0 = pad.left + i * slot;
      const w = Math.min(bw, pad.left + iw - x0);
      if (h && w > 0) svg += '<rect class="ov-bar" x="' + x0.toFixed(1) + '" y="' + (pad.top + ih - h).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '"/>';
    });
    svg += monthLabels(D0, D1, x, H - 4);
    svg += '<rect class="ov-dim" data-side="a" y="' + pad.top + '" height="' + ih + '"/><rect class="ov-dim" data-side="b" y="' + pad.top + '" height="' + ih + '"/>';
    svg += '<rect class="ov-window" y="' + pad.top + '" height="' + ih + '"/>';
    for (const [h, name] of [['a', 'Start of the period'], ['b', 'End of the period']]) {
      svg += '<g class="ov-handle" data-h="' + h + '" tabindex="0" role="slider" aria-label="' + name + '" aria-valuemin="0" aria-valuemax="' +
        Math.round((D1 - D0) / DAY) + '"><rect class="grab" x="-10" y="' + pad.top + '" width="20" height="' + ih + '"/>' +
        '<rect class="grip" x="-2.5" y="' + (pad.top + 6) + '" width="5" height="' + (ih - 12) + '" rx="2.5"/></g>';
    }
    svg += '</svg>';
    overview.innerHTML = svg;
    og = { W, pad, iw, ih, whole, x };
    placeWindow();
  }

  function placeWindow() {
    if (!og || !view || !overview) return;
    const svg = overview.querySelector('svg');
    if (!svg) return;
    const xa = og.x(view.a);
    const xb = og.x(view.b + DAY);
    const set = (sel, attrs) => {
      const node = svg.querySelector(sel);
      for (const k in attrs) node.setAttribute(k, attrs[k]);
    };
    set('.ov-dim[data-side="a"]', { x: og.pad.left, width: Math.max(0, xa - og.pad.left) });
    set('.ov-dim[data-side="b"]', { x: xb, width: Math.max(0, og.pad.left + og.iw - xb) });
    set('.ov-window', { x: xa, width: Math.max(0, xb - xa) });
    set('.ov-handle[data-h="a"]', {
      transform: 'translate(' + xa + ' 0)',
      'aria-valuenow': Math.round((view.a - D0) / DAY),
      'aria-valuetext': dateLabel(view.a)
    });
    set('.ov-handle[data-h="b"]', {
      transform: 'translate(' + xb + ' 0)',
      'aria-valuenow': Math.round((view.b - D0) / DAY),
      'aria-valuetext': dateLabel(view.b)
    });
    svg.classList.toggle('zoomed', !isFull());
  }

  if (overview) {
    const timeAt = (clientX) => {
      const r = overview.querySelector('svg').getBoundingClientRect();
      const px = (clientX - r.left) * (og.W / r.width);
      return clamp(snap(D0 + ((px - og.pad.left) / og.iw) * og.whole), D0, D1 + DAY);
    };
    const apply = (t) => {
      if (!odrag) return;
      if (odrag.kind === 'a') setView(Math.min(t, odrag.b - 6 * DAY), odrag.b);
      else if (odrag.kind === 'b') setView(odrag.a, Math.max(t - DAY, odrag.a + 6 * DAY));
      else if (odrag.kind === 'pan') {
        const a = clamp(t - odrag.offset, D0, D1 - odrag.span);
        setView(a, a + odrag.span);
      } else if (Math.abs(t - odrag.anchor) >= DAY) {
        setView(Math.min(odrag.anchor, t), Math.max(odrag.anchor, t) - DAY);
      }
    };
    overview.addEventListener('pointerdown', (e) => {
      if (e.button || !og || !view) return;
      const t = timeAt(e.clientX);
      const handle = e.target.closest('.ov-handle');
      const kind = handle ? handle.dataset.h : e.target.closest('.ov-window') && !isFull() ? 'pan' : 'new';
      odrag = { kind, id: e.pointerId, anchor: t, offset: t - view.a, a: view.a, b: view.b, span: view.b - view.a, moved: false, x0: e.clientX };
      overview.setPointerCapture(e.pointerId);
      focusT = null;
      if (handle) handle.focus({ preventScroll: true });
      e.preventDefault();
    });
    overview.addEventListener('pointermove', (e) => {
      if (!odrag || odrag.id !== e.pointerId) return;
      if (!odrag.moved && Math.abs(e.clientX - odrag.x0) < 3) return;
      odrag.moved = true;
      const t = timeAt(e.clientX);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => apply(t));
    });
    const release = (e) => {
      if (!odrag || odrag.id !== e.pointerId) return;
      cancelAnimationFrame(frame);
      if (odrag.moved) apply(timeAt(e.clientX));
      else if (odrag.kind === 'new' && !isFull()) {
        // A click beside the window moves the window there.
        const a = clamp(odrag.anchor - snap(odrag.span / 2), D0, D1 - odrag.span);
        setView(a, a + odrag.span);
      }
      odrag = null;
    };
    overview.addEventListener('pointerup', release);
    overview.addEventListener('pointercancel', () => { cancelAnimationFrame(frame); odrag = null; });
    overview.addEventListener('keydown', (e) => {
      const handle = e.target.closest && e.target.closest('.ov-handle');
      if (!handle || !view) return;
      const stepMs = (view.weekly ? 7 : 1) * DAY * (e.shiftKey ? 4 : 1);
      const isStart = handle.dataset.h === 'a';
      let d = 0;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') d = -stepMs;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') d = stepMs;
      else if (e.key === 'Home') d = isStart ? D0 - view.a : view.a + 6 * DAY - view.b;
      else if (e.key === 'End') d = isStart ? view.b - 6 * DAY - view.a : D1 - view.b;
      else return;
      e.preventDefault();
      focusT = null;
      if (isStart) setView(clamp(view.a + d, D0, view.b - 6 * DAY), view.b);
      else setView(view.a, clamp(view.b + d, view.a + 6 * DAY, D1));
    });
  }

  return {
    /** list: [{ date: 'YYYY-MM-DD', platform: 'forum' | 'x' }] */
    setData(list) {
      days = new Map();
      for (const c of list) {
        const t = dayOf(c.date);
        if (Number.isNaN(t)) continue;
        let slot = days.get(t);
        if (!slot) days.set(t, (slot = { forum: 0, x: 0 }));
        if (c.platform === 'x') slot.x += 1;
        else slot.forum += 1;
      }
      if (!days.size) {
        view = null;
        drawOverview();
        render();
        return;
      }
      const keys = [...days.keys()];
      const wasFull = !view || isFull();
      D0 = monday(Math.min(...keys));
      D1 = Math.max(...keys);
      if (wasFull || !asked) asked = { a: D0, b: D1 };
      view = normalise(asked.a, asked.b);
      drawOverview();
      render();
    },
    setMode(next) {
      mode = next;
      drawOverview();
      render();
    },
    /** daysBack 0 shows all time; otherwise the newest daysBack days. */
    preset(daysBack) {
      if (!days.size) return;
      focusT = null;
      if (daysBack) setView(D1 - (daysBack - 1) * DAY, D1);
      else setView(D0, D1);
    },
    reset() {
      focusT = null;
      setView(D0, D1);
    },
    resize() {
      if (!view) return;
      const before = view;
      view = isFull() || !asked ? normalise(D0, D1) : normalise(asked.a, asked.b);
      drawOverview();
      render();
      if (onChange && (before.a !== view.a || before.b !== view.b || before.weekly !== view.weekly)) onChange();
    },
    get range() {
      if (!view) return null;
      return {
        a: view.a,
        b: view.b,
        end: view.b,
        full: isFull(),
        weekly: view.weekly,
        mode,
        forum: bins.reduce((s, b) => s + b.forum, 0),
        x: bins.reduce((s, b) => s + b.x, 0)
      };
    },
    get series() {
      return { days, D0, last: D1 };
    },
    /** list: [{ t: UTC day, label }]. Kept in date order; an event's number is its place in that order. */
    setEvents(list) {
      events = [...list].sort((a, b) => a.t - b.t);
      if (view) render();
    },
    table() {
      if (!view) return null;
      return {
        caption: (view.weekly ? 'Reports per week, ' : 'Reports per day, ') + rangeLabel(view.a, view.b),
        head: [view.weekly ? 'Week starting' : 'Day', 'Forum', 'X', 'Both'],
        rows: bins.map((b) => [dateLabel(b.t), fmt(b.forum), fmt(b.x), fmt(b.forum + b.x)])
      };
    }
  };
}

// ---------------------------------------------------------------- running total
/** Three lines on one axis: both sources together, the forum, and X. band shades the zoomed period. */
export function runningTotal(host, series, band) {
  const { days, D0, last } = series;
  if (!days || !days.size) {
    host.innerHTML = '<p class="empty">No dated reports yet.</p>';
    return null;
  }
  const n = Math.round((last - D0) / DAY) + 1;
  const forum = new Array(n);
  const x = new Array(n);
  let f = 0;
  let xs = 0;
  for (let i = 0; i < n; i++) {
    const c = days.get(D0 + i * DAY);
    if (c) { f += c.forum; xs += c.x; }
    forum[i] = f;
    x[i] = xs;
  }
  const W = Math.max(280, host.clientWidth);
  const H = 236;
  const pad = { top: 14, right: 94, bottom: 26, left: 46 };
  const iw = W - pad.left - pad.right;
  const ih = H - pad.top - pad.bottom;
  const { max, step, divisions } = niceScale(Math.max(f + xs, 1), 5);
  const X = (i) => pad.left + (n > 1 ? (i / (n - 1)) * iw : iw);
  const Y = (v) => pad.top + ih - (v / max) * ih;
  const tX = (t) => X(clamp((t - D0) / DAY, 0, n - 1));
  const path = (value) => {
    let d = '';
    for (let i = 0; i < n; i++) d += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(value(i)).toFixed(1);
    return d;
  };
  const lines = [
    { key: 'all', name: 'Both', value: (i) => forum[i] + x[i] },
    { key: 'forum', name: 'Forum', value: (i) => forum[i] },
    { key: 'x', name: 'X', value: (i) => x[i] }
  ];

  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Running total of reports. ' +
    fmt(f + xs) + ' by ' + dateLabel(last) + ': ' + fmt(f) + ' on the forum and ' + fmt(xs) + ' on X.">';
  if (band) {
    const x0 = tX(band.a);
    const x1 = tX(Math.min(band.b, last));
    svg += '<rect class="band" x="' + x0 + '" y="' + pad.top + '" width="' + Math.max(2, x1 - x0) + '" height="' + ih + '"/>';
  }
  svg += yGrid(pad, W, Y, step, divisions);
  svg += monthLabels(D0, last, (t) => pad.left + ((t - D0) / Math.max(DAY, last - D0)) * iw, H - 6);
  for (const l of lines) svg += '<path class="line ' + l.key + '" d="' + path(l.value) + '"/>';
  svg += '<line class="cross" y1="' + pad.top + '" y2="' + (pad.top + ih) + '" visibility="hidden"/>';
  for (const l of lines) svg += '<circle class="dot cross-dot ' + l.key + '" r="4" visibility="hidden"/>';

  // Lines are named at their ends. Labels keep 15px apart; the dots stay on the true values.
  const ends = lines.map((l) => ({ ...l, v: l.value(n - 1), y: Y(l.value(n - 1)) })).sort((p, q) => p.y - q.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
  for (const e of ends) {
    svg += '<circle class="dot ' + e.key + '" r="4" cx="' + X(n - 1) + '" cy="' + Y(e.v) + '"/>';
    svg += '<text class="end" x="' + (X(n - 1) + 10) + '" y="' + (e.y + 4) + '">' + e.name + ' <tspan class="end-val">' + fmt(e.v) + '</tspan></text>';
  }
  svg += '</svg><div class="tip" role="presentation"></div>';
  host.innerHTML = svg;

  const cross = host.querySelector('.cross');
  const dots = [...host.querySelectorAll('.cross-dot')];
  attachHover(
    host,
    (px) => (px < pad.left - 8 || px > pad.left + iw + 8 ? null : clamp(Math.round(((px - pad.left) / iw) * (n - 1)), 0, n - 1)),
    (i) => {
      const on = i != null;
      cross.setAttribute('visibility', on ? 'visible' : 'hidden');
      dots.forEach((d) => d.setAttribute('visibility', on ? 'visible' : 'hidden'));
      if (!on) return null;
      cross.setAttribute('x1', X(i));
      cross.setAttribute('x2', X(i));
      let html = '<strong>' + dateLabel(D0 + i * DAY) + '</strong>';
      lines.forEach((l, k) => {
        dots[k].setAttribute('cx', X(i));
        dots[k].setAttribute('cy', Y(l.value(i)));
        html += tipRow(lineKey(l.key), l.name, fmt(l.value(i)));
      });
      return { html, x: X(i), y: Y(forum[i] + x[i]) };
    }
  );

  // The table twin gives the total at the end of each month.
  const rows = [];
  for (let i = 0; i < n; i++) {
    const t = D0 + i * DAY;
    if (i === n - 1 || new Date(t + DAY).getUTCDate() === 1) rows.push([dateLabel(t), fmt(forum[i]), fmt(x[i]), fmt(forum[i] + x[i])]);
  }
  return { caption: 'Running total of reports at the end of each month', head: ['Up to', 'Forum', 'X', 'Both'], rows };
}

// ---------------------------------------------------------------- day of the week
export function weekdayChart(host, counts) {
  const sum = counts.reduce((s, v) => s + v, 0);
  if (!sum) {
    host.innerHTML = '<p class="empty">No reports in this period.</p>';
    return null;
  }
  const W = Math.max(280, host.clientWidth);
  const H = 236;
  const pad = { top: 22, right: 4, bottom: 26, left: 38 };
  const iw = W - pad.left - pad.right;
  const ih = H - pad.top - pad.bottom;
  const { max, step, divisions } = niceScale(Math.max(...counts, 1), 5);
  const y = (v) => pad.top + ih - (v / max) * ih;
  const slot = iw / 7;
  const bw = Math.min(24, slot - 2);
  const peak = counts.indexOf(Math.max(...counts));
  const pct = (v) => Math.round((v / sum) * 100) + '%';

  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Reports by day of the week. ' +
    WEEKDAYS.map((d, i) => d + ' ' + fmt(counts[i])).join(', ') + '.">';
  svg += yGrid(pad, W, y, step, divisions);
  counts.forEach((v, i) => {
    const x0 = pad.left + i * slot + (slot - bw) / 2;
    svg += column(x0, y(v), bw, y(0) - y(v), 'all');
    svg += '<text class="axis" x="' + (x0 + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + WEEKDAYS[i].slice(0, 3) + '</text>';
    if (i === peak) svg += '<text class="peak" x="' + (x0 + bw / 2) + '" y="' + (y(v) - 7) + '" text-anchor="middle">' + fmt(v) + '</text>';
    svg += '<rect class="hit" data-i="' + i + '" x="' + (pad.left + i * slot) + '" y="' + pad.top + '" width="' + slot + '" height="' + ih + '"/>';
  });
  svg += '</svg><div class="tip" role="presentation"></div>';
  host.innerHTML = svg;

  const hits = [...host.querySelectorAll('.hit')];
  attachHover(
    host,
    (px) => {
      const i = Math.floor((px - pad.left) / slot);
      return i < 0 || i > 6 ? null : i;
    },
    (i) => {
      hits.forEach((h, k) => h.classList.toggle('active', k === i));
      if (i == null) return null;
      return {
        html: '<strong>' + WEEKDAYS[i] + '</strong>' + tipRow('', 'Reports', fmt(counts[i])) + tipRow('', 'Share', pct(counts[i])),
        x: pad.left + i * slot + slot / 2,
        y: y(counts[i]) - 14,
        half: bw / 2
      };
    }
  );
  return {
    caption: 'Reports by day of the week (UTC)',
    head: ['Day', 'Reports', 'Share'],
    rows: counts.map((v, i) => [WEEKDAYS[i], fmt(v), pct(v)])
  };
}

// ---------------------------------------------------------------- share of each month
/**
 * months: [{ t, n, k }] where k of the month's n reports match. One line; max is shared by the
 * charts that sit side by side so they can be compared. Months under thin reports get a hollow dot.
 */
export function shareChart(host, months, { max, band, what, thin = 30 }) {
  const pts = months.filter((m) => m.n > 0);
  if (!pts.length) {
    host.innerHTML = '<p class="empty">No dated reports yet.</p>';
    return null;
  }
  const W = Math.max(280, host.clientWidth);
  const H = 216;
  const pad = { top: 14, right: 44, bottom: 26, left: 42 };
  const iw = W - pad.left - pad.right;
  const ih = H - pad.top - pad.bottom;
  const t0 = months[0].t;
  const t1 = months[months.length - 1].t;
  const X = (t) => pad.left + (t1 > t0 ? ((t - t0) / (t1 - t0)) * iw : iw / 2);
  const Y = (v) => pad.top + ih - (v / max) * ih;
  const share = (m) => m.k / m.n;
  const pct = (m) => Math.round(share(m) * 100) + '%';
  const monthName = (t) => MONTHS[new Date(t).getUTCMonth()] + ' ' + new Date(t).getUTCFullYear();
  const lastPt = pts[pts.length - 1];

  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Share of each month’s reports that ' +
    what + '. ' + pts.map((m) => monthName(m.t) + ' ' + pct(m)).join(', ') + '.">';
  if (band) {
    // The band covers the months the zoomed period touches.
    const inside = months.filter((m) => {
      const d = new Date(m.t);
      return m.t <= band.b && Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - DAY >= band.a;
    });
    if (inside.length) {
      const x0 = Math.max(pad.left, X(inside[0].t) - 9);
      const x1 = Math.min(pad.left + iw + 9, X(inside[inside.length - 1].t) + 9);
      svg += '<rect class="band" x="' + x0 + '" y="' + pad.top + '" width="' + (x1 - x0) + '" height="' + ih + '"/>';
    }
  }
  const ticks = Math.round(max / 0.2);
  svg += yGrid(pad, W, Y, 0.2, ticks, (v) => Math.round(v * 100) + '%');
  let lastLabelX = -100;
  months.forEach((m) => {
    const x = X(m.t);
    if (x - lastLabelX < 34) return;
    lastLabelX = x;
    const d = new Date(m.t);
    svg += '<text class="axis" x="' + x + '" y="' + (H - 6) + '" text-anchor="middle">' + MONTHS[d.getUTCMonth()] +
      (d.getUTCMonth() === 0 ? ' ' + d.getUTCFullYear() : '') + '</text>';
  });
  const d = pts.map((m, i) => (i ? 'L' : 'M') + X(m.t).toFixed(1) + ' ' + Y(share(m)).toFixed(1)).join('');
  svg += '<path class="wash" d="' + d + 'L' + X(lastPt.t).toFixed(1) + ' ' + Y(0) + 'L' + X(pts[0].t).toFixed(1) + ' ' + Y(0) + 'z"/>';
  svg += '<path class="line all" d="' + d + '"/>';
  svg += '<line class="cross" y1="' + pad.top + '" y2="' + (pad.top + ih) + '" visibility="hidden"/>';
  for (const m of pts) {
    svg += '<circle class="dot ' + (m.n < thin ? 'hollow' : 'all') + '" r="4" cx="' + X(m.t).toFixed(1) + '" cy="' + Y(share(m)).toFixed(1) + '"/>';
  }
  svg += '<text class="end" x="' + (X(lastPt.t) + 10) + '" y="' + (Y(share(lastPt)) + 4) + '"><tspan class="end-val">' + pct(lastPt) + '</tspan></text>';
  svg += '</svg><div class="tip" role="presentation"></div>';
  host.innerHTML = svg;

  const cross = host.querySelector('.cross');
  attachHover(
    host,
    (px) => {
      if (px < pad.left - 12 || px > pad.left + iw + 12) return null;
      let best = 0;
      pts.forEach((m, i) => { if (Math.abs(X(m.t) - px) < Math.abs(X(pts[best].t) - px)) best = i; });
      return best;
    },
    (i) => {
      cross.setAttribute('visibility', i == null ? 'hidden' : 'visible');
      if (i == null) return null;
      const m = pts[i];
      cross.setAttribute('x1', X(m.t));
      cross.setAttribute('x2', X(m.t));
      return {
        html: '<strong>' + monthName(m.t) + '</strong>' + tipRow('', 'Share', pct(m)) + tipRow('', 'Reports', fmt(m.k) + ' of ' + fmt(m.n)),
        x: X(m.t),
        y: Y(share(m)) - 6
      };
    }
  );
  return {
    caption: 'Share of each month’s reports that ' + what,
    head: ['Month', 'Reports', 'That ' + what, 'Share'],
    rows: pts.map((m) => [monthName(m.t), fmt(m.n), fmt(m.k), pct(m)])
  };
}

// ---------------------------------------------------------------- one column per day
/**
 * days: [{ t, value, rows: [[label, number], ...] }], one entry per day with no gaps.
 * When there are more days than fit, the newest ones are shown. rows fill the read-out and the table twin.
 */
export function dayColumns(host, days, { caption, empty = 'Nothing counted yet.' } = {}) {
  if (!days.length || !days.some((d) => d.value > 0 || d.rows.some((r) => r[1] > 0))) {
    host.innerHTML = '<p class="empty">' + empty + '</p>';
    return null;
  }
  const W = Math.max(280, host.clientWidth);
  const H = W < 520 ? 220 : 250;
  const pad = { top: 22, right: 4, bottom: 26, left: 38 };
  const iw = W - pad.left - pad.right;
  const ih = H - pad.top - pad.bottom;
  const shown = days.slice(-Math.max(14, Math.floor(iw / 7)));
  const { max, step, divisions } = niceScale(Math.max(...shown.map((d) => d.value), 1));
  const y = (v) => pad.top + ih - (v / max) * ih;
  const slot = iw / shown.length;
  const bw = Math.max(2, Math.min(24, slot - (slot > 6 ? 2 : 1)));
  let peak = 0;
  shown.forEach((d, i) => { if (d.value > shown[peak].value) peak = i; });

  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + caption + ', ' +
    rangeLabel(shown[0].t, shown[shown.length - 1].t) + '. Highest day ' + fmt(shown[peak].value) + ' on ' + dateLabel(shown[peak].t) + '.">';
  svg += yGrid(pad, W, y, step, divisions);
  let lastLabelX = -100;
  const everyDay = shown.length <= 14;
  shown.forEach((d, i) => {
    const x0 = pad.left + i * slot + (slot - bw) / 2;
    svg += column(x0, y(d.value), bw, y(0) - y(d.value), 'all');
    const date = new Date(d.t);
    const cx = pad.left + i * slot + slot / 2;
    if ((everyDay || date.getUTCDay() === 1) && cx - lastLabelX >= 48) {
      lastLabelX = cx;
      svg += '<text class="axis" x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle">' + date.getUTCDate() + ' ' + MONTHS[date.getUTCMonth()] + '</text>';
    }
    if (i === peak && d.value > 0) {
      svg += '<text class="peak" x="' + (x0 + bw / 2) + '" y="' + (y(d.value) - 7) + '" text-anchor="middle">' + fmt(d.value) + '</text>';
    }
    svg += '<rect class="hit" data-i="' + i + '" x="' + (pad.left + i * slot) + '" y="' + pad.top + '" width="' + slot + '" height="' + ih + '"/>';
  });
  svg += '</svg><div class="tip" role="presentation"></div>';
  host.innerHTML = svg;

  const hits = [...host.querySelectorAll('.hit')];
  attachHover(
    host,
    (px) => {
      const i = Math.floor((px - pad.left) / slot);
      return i < 0 || i >= shown.length ? null : i;
    },
    (i) => {
      hits.forEach((h, k) => h.classList.toggle('active', k === i));
      if (i == null) return null;
      const d = shown[i];
      return {
        html: '<strong>' + WEEKDAYS[weekdayOf(d.t)].slice(0, 3) + ' ' + dateLabel(d.t) + '</strong>' + d.rows.map((r) => tipRow('', r[0], fmt(r[1]))).join(''),
        x: pad.left + i * slot + slot / 2,
        y: y(d.value) - 14,
        half: bw / 2
      };
    }
  );
  return {
    caption,
    head: ['Day', ...days[0].rows.map((r) => r[0])],
    rows: days.map((d) => [dateLabel(d.t), ...d.rows.map((r) => fmt(r[1]))])
  };
}

// ---------------------------------------------------------------- one line over time
/**
 * points: [{ t, v }] in time order, at least two. One 2px line with its last value labelled.
 * The axis starts at zero so the slope reads as growth, not as a zoomed-in wobble.
 */
export function trendLine(host, points, { caption, unit = '' } = {}) {
  if (points.length < 2) {
    host.innerHTML = '';
    return null;
  }
  const W = Math.max(280, host.clientWidth);
  const H = 216;
  const pad = { top: 16, right: 64, bottom: 26, left: 46 };
  const iw = W - pad.left - pad.right;
  const ih = H - pad.top - pad.bottom;
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const { max, step, divisions } = niceScale(Math.max(...points.map((p) => p.v), 1));
  const xOf = (t) => pad.left + (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * iw);
  const y = (v) => pad.top + ih - (v / max) * ih;
  const stamp = (t) => { const d = new Date(t); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()]; };
  const last = points[points.length - 1];

  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + caption + ', ' +
    stamp(t0) + ' to ' + stamp(t1) + '. From ' + fmt(points[0].v) + ' to ' + fmt(last.v) + '.">';
  svg += yGrid(pad, W - pad.right + 4, y, step, divisions);
  svg += '<text class="axis" x="' + pad.left + '" y="' + (H - 6) + '">' + stamp(t0) + '</text>';
  svg += '<text class="axis" x="' + xOf(t1) + '" y="' + (H - 6) + '" text-anchor="end">' + stamp(t1) + '</text>';
  svg += '<path class="line all" d="' + points.map((p, i) => (i ? 'L' : 'M') + xOf(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join('') + '"/>';
  svg += '<circle class="dot all" cx="' + xOf(last.t) + '" cy="' + y(last.v) + '" r="4"/>';
  svg += '<text class="peak" x="' + (xOf(last.t) + 9) + '" y="' + (y(last.v) + 4) + '">' + fmt(last.v) + '</text>';
  svg += '<line class="cross" x1="0" x2="0" y1="' + pad.top + '" y2="' + y(0) + '" visibility="hidden"/>';
  svg += '</svg><div class="tip" role="presentation"></div>';
  host.innerHTML = svg;

  const cross = host.querySelector('.cross');
  attachHover(
    host,
    (px) => {
      if (px < pad.left - 8 || px > pad.left + iw + 8) return null;
      let best = 0;
      points.forEach((p, i) => { if (Math.abs(xOf(p.t) - px) < Math.abs(xOf(points[best].t) - px)) best = i; });
      return best;
    },
    (i) => {
      cross.setAttribute('visibility', i == null ? 'hidden' : 'visible');
      if (i == null) return null;
      const p = points[i];
      const d = new Date(p.t);
      cross.setAttribute('x1', xOf(p.t));
      cross.setAttribute('x2', xOf(p.t));
      return {
        html: '<strong>' + stamp(p.t) + ', ' + String(d.getUTCHours()).padStart(2, '0') + ':00 UTC</strong>' + tipRow('all', unit || 'Value', fmt(p.v)),
        x: xOf(p.t),
        y: y(p.v) - 12,
        half: 4
      };
    }
  );
  return {
    caption,
    head: ['Reading (UTC)', unit || 'Value'],
    rows: points.map((p) => [new Date(p.t).toISOString().slice(0, 16).replace('T', ' '), fmt(p.v)])
  };
}
