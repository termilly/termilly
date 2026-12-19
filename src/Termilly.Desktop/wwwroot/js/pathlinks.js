// @ts-check
// File paths in a line of a terminal's output: the candidates js/changes.js asks the host about (only real ones become
// links), and the paths the hint labels (js/hints.js) pick. No page or host here, so it's tested on its own.

import { findWebLinks } from './webaddress.js';

/**
 * A link found in a line of text, by character offset.
 * @typedef {{ start: number, end: number, text: string }} FoundLink
 */

/** The file path patterns: shared with the hint labels (js/hints.js). */
export const PATH_PATTERNS = [
  // C:\..., C:/... (as Node, Git and many tools print it) or \\server\...
  { kind: 'path', re: /(?:\b[A-Za-z]:[\\/]|\\\\)[^\s"'<>|*?]+/g },
  { kind: 'path', re: /(?:^|[\s(])((?:~|\.{1,2})?\/[\w.\-@+]+(?:\/[\w.\-@+]+)+)/g, group: 1 },
];

/** Shorter links are left alone: they're more likely a word than a path. */
const MIN_LINK_CHARS = 3;

/** Claude's tool lines first (only the path in them links), then its result lines, then any path. */
const LINK_PATTERNS = [
  { re: /\b(?:Update|Write|Edit|MultiEdit|NotebookEdit|Create|Read)\(([^)\n]+)\)/g, group: 1 },
  { re: /\b(?:Updated|Created|Wrote \d+ lines? to)\s+([^\s,]+)/g, group: 1 },
  // A relative path with a folder and an extension (src/a.ts, ..\b\c.cs:12), with an optional :line:column; before
  // the general path patterns, so it keeps its line number. Never from inside a word, a Windows short name's "~1"
  // included (C:\Users\ALEKSA~1.MIL\..., ABC-~1), or it would cut the absolute path it's part of; a "~" after a space
  // or another "~" (Markdown's ~~strikethrough~~) is left alone.
  { re: /(?<![\w/\\.:-]|[^\s~]~)((?:\.{1,2}[\\/])?(?:[\w.@-]+[\\/])+[\w.@-]+\.[A-Za-z0-9]{1,10}(?::\d+(?::\d+)?)?)/g, group: 1 },
  ...PATH_PATTERNS,
];

/** Punctuation after a link that ends the sentence or closes a bracket around it. */
const TRAILING = /[.,;!?)\]}'"]+$/;
/** The same, but not a closing bracket: what may follow a line number in brackets. */
const TRAILING_NOT_BRACKET = /[.,;!?\]}'"]+$/;
/** A line and column in brackets at the end, as compilers print them: a.cs(12,5). */
const LINE_IN_BRACKETS = /\(\d+(?:,\s*\d+)?\)$/;

/**
 * A link without the punctuation after it, keeping a (line,column) ending whole.
 * @param {string} link
 */
function withoutTrailing(link) {
  const kept = link.replace(TRAILING_NOT_BRACKET, '');
  return LINE_IN_BRACKETS.test(kept) ? kept : link.replace(TRAILING, '');
}

/**
 * The links in one logical line of text: { start, end, text } by character offset, without overlaps.
 * @param {string} text
 */
export function findLinks(text) {
  /** @type {FoundLink[]} */
  const found = [];
  // A path inside a web address is part of the address (weblinks.js), not a changed file.
  const addresses = findWebLinks(text);
  for (const { re, group } of LINK_PATTERNS) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(text));) {
      let link = group ? m[group] : m[0];
      if (!link) continue;
      const start = m.index + (group ? m[0].indexOf(link) : 0);
      link = withoutTrailing(link);
      const end = start + link.length;
      if (link.length < MIN_LINK_CHARS || [...found, ...addresses].some(f => start < f.end && end > f.start)) continue;
      found.push({ start, end, text: link });
    }
  }
  return found;
}
