/**
 * Dated events marked on the "Reports over time" chart, on top of the dates the big forum threads opened
 * (those are added automatically). Add a line for anything that explains a rise or fall, for example:
 *
 *   { date: '2026-11-20', label: 'Google posts a statement about the suspensions', url: 'https://…' },
 *
 * Keep labels short and factual, and only add an event you can link to a public source.
 * kind: 'model' draws the marker as an outline, to tell model releases from everything else.
 */

// The day each general-purpose Gemini model reached the Gemini API, as dated in Google's own changelog
// (read 16 Dec 2026). Preview-only, image, audio, video and embedding models are left out.
const CHANGELOG = 'https://ai.google.dev/gemini-api/docs/changelog';
const model = (date, name) => ({ date, label: name + ' released', url: CHANGELOG, kind: 'model' });

export const TIMELINE_EVENTS = [
  model('2026-02-19', 'Gemini 3.1 Pro Preview'),
  model('2026-05-19', 'Gemini 3.5 Flash'),
  model('2026-07-21', 'Gemini 3.6 Flash'),
  model('2026-08-13', 'Gemini 3.7 Flash'),
  model('2026-09-02', 'Gemini 3.8 Flash'),
  model('2026-10-13', 'Gemini 4 Argon'),
  model('2026-11-10', 'Gemini 4 Carbon'),
  model('2026-11-12', 'Gemini 4 Hydrogen'),
  model('2026-11-18', 'Gemini 4 Neon')
];
