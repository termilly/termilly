// @ts-check
// A To do task's text as HTML with its links: web addresses, the paths that lead somewhere, and the mentions of its
// attached files (`[name.png]`). No page or host here: js/todolinks.js finds which paths are real and opens what's clicked.

import { findWebLinks } from './webaddress.js';
import { escapeHtml } from './ui.js';
import { linesOf } from './util.js';
import { mention } from './todofilenames.js';

/** What a link in a task opens. */
export const LINK = Object.freeze({ web: 'web', path: 'path', file: 'file' });
export const LINK_SELECTOR = '.td-link';
const TITLE = Object.freeze({ [LINK.web]: 'Open in the browser', [LINK.path]: 'Open the file', [LINK.file]: 'Open' });

/** @typedef {{ start: number, end: number, text: string }} Span where something is in a text, and what it says */
/** @typedef {Span & { kind: string }} TaskLink */

/**
 * The mentions of a task's files in a text.
 * @param {string} text
 * @param {readonly string[]} names
 * @returns {TaskLink[]}
 */
function mentionsIn(text, names) {
  /** @type {TaskLink[]} */
  const found = [];
  for (const name of names) {
    const word = mention(name);
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) found.push({ start: at, end: at + word.length, text: name, kind: LINK.file });
  }
  return found;
}

/**
 * The links in a text, in its order, none over another: a mention first, then an address, then a path.
 * @param {string} text
 * @param {{ names?: readonly string[], paths?: readonly Span[] }} [known] its task's files, and the paths found to be real
 * @returns {TaskLink[]}
 */
export function taskLinks(text, { names = [], paths = [] } = {}) {
  const web = linesOf(text).flatMap(({ line, from }) => findWebLinks(line).map(w => ({ start: from + w.start, end: from + w.end, text: w.text, kind: LINK.web })));
  /** @type {TaskLink[]} */
  const links = [];
  for (const link of [...mentionsIn(text, names), ...web, ...paths.map(p => ({ start: p.start, end: p.end, text: p.text, kind: LINK.path }))]) {
    if (!links.some(l => link.start < l.end && link.end > l.start)) links.push(link);
  }
  return links.sort((a, b) => a.start - b.start);
}

/**
 * A text as HTML, its links marked.
 * @param {string} text
 * @param {Parameters<typeof taskLinks>[1]} [known]
 */
export function linkedHtml(text, known) {
  let html = '';
  let at = 0;
  for (const { start, end, text: to, kind } of taskLinks(text, known)) {
    html += `${escapeHtml(text.slice(at, start))}<a class="td-link ${kind}" data-link="${kind}" data-to="${escapeHtml(to)}" title="${TITLE[/** @type {keyof typeof TITLE} */ (kind)]}">${escapeHtml(text.slice(start, end))}</a>`;
    at = end;
  }
  return html + escapeHtml(text.slice(at));
}
