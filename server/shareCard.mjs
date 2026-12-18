/**
 * Link-preview tags for the HTML pages. Crawlers do not run the client bundle, so this is done on the server.
 *
 * X keeps one preview per address, so each style has an address of its own:
 *   /data          the page's large image
 *   /data?small    a small square thumbnail beside the title
 *   /data?plain    no preview at all, the link shows as plain text
 * The same two switches work on every page.
 */
const SQUARE_IMAGE = '/overseer-square.jpg';
const SQUARE_SIZE = '600';
const SHARE_TAG = /^[ \t]*<meta (?:property="og:|name="twitter:)[^>]*>[ \t]*\r?\n/gm;
const tag = (key) => new RegExp('(<meta (?:property|name)="' + key + '" content=")[^"]*(")', 'g');

export function sharePreviewHtml(html, url) {
  if (url.searchParams.has('plain')) return html.replace(SHARE_TAG, '');
  if (url.searchParams.has('small')) {
    html = html
      .replace(tag('twitter:card'), '$1summary$2')
      .replace(tag('twitter:image'), '$1' + SQUARE_IMAGE + '$2')
      .replace(tag('og:image'), '$1' + SQUARE_IMAGE + '$2')
      .replace(tag('og:image:width'), '$1' + SQUARE_SIZE + '$2')
      .replace(tag('og:image:height'), '$1' + SQUARE_SIZE + '$2')
      .replace(tag('og:image:alt'), '$1The brass Overseer in his top hat.$2');
  }
  // Use the actual host, including preview deployments.
  return html.replace(/content="(\/[^"]+\.(?:jpg|png))"/g, (_, path) => 'content="' + new URL(path, url.origin).href + '"');
}
