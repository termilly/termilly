// @ts-check
// An agent's reply in the Chat view, with its tables drawn as tables and its code blocks as js/codehtml.js draws them. The rest of a reply stays as its words (bold,
// code and links: js/compactlines.js); a table written inside a code fence stays as written.
import { isTable, tableAt, tableHtml, cellsOf } from './mdtable.js';
import { escapeHtml } from './ui.js';
import { tableText } from './tabletext.js';
import { fenceAfter, blocksIn } from './codeblocks.js';

/** Between a table's cells and rows, so its text reads as words apart (a search's jump to a row, a copy). */
const CELL_GAP = ' ';
/** The buttons under a table that copy it; their line keeps the table's Markdown (js/tablecopy.js copies it). */
export const TABLE_COPY = Object.freeze({
  tools: '.cv-table-tools',
  button: '.cv-table-copy',
  text: 'text',
  markdown: 'markdown',
  image: 'image',
});
/** Each copy button's label. */
const COPY_LABELS = Object.freeze([
  [TABLE_COPY.text, 'Copy as text'],
  [TABLE_COPY.markdown, 'Copy as Markdown'],
  [TABLE_COPY.image, 'Copy as image'],
]);

/**
 * A link in a text, by character offset (compactlines.js's TextLink).
 * @typedef {{ start: number, end: number, text: string, title?: string, web?: boolean }} TextLink
 */
/**
 * A table found in a reply: what it is, the line it starts on, and where it is in the text.
 * @typedef {{ table: import('./mdtable.js').Table, line: number, from: number, to: number }} Found
 */

/**
 * A reply as HTML: its words as the caller draws them, its tables as tables with each cell's words drawn the same way.
 * @param {string} text
 * @param {TextLink[]} links the links in the text, by offset
 * @param {(text: string, links: TextLink[]) => string} words draws a part of the text, with the links in that part
 * @param {(index: number, links: TextLink[]) => string} [code] draws one of its code blocks (js/codeblocks.js blocksIn),
 *   with the links in it by their place in the reply; without it they stay as written
 */
export function replyHtml(text, links, words, code) {
  const lines = text.split('\n');
  const starts = lineStarts(lines);
  const part = (/** @type {number} */ from, /** @type {number} */ to) => (to > from ? words(text.slice(from, to), linksIn(links, from, to)) : '');
  let html = '';
  let at = 0;
  const blocks = code ? blocksIn(text).map(({ from, to }, i) => ({ from, to, html: () => code(i, links.filter(l => l.start >= from && l.end <= to)) })) : [];
  const tables = tablesIn(lines, starts).map(found => ({ from: found.from, to: found.to, html: () =>
    tableHtml(found.table, (cell, row) => part(starts[found.line + row] + cell.start, starts[found.line + row] + cell.start + cell.text.length), CELL_GAP)
    + copyToolsHtml(text.slice(found.from, found.to)) }));
  for (const apart of [...tables, ...blocks].sort((a, b) => a.from - b.from)) {
    // The line break before a table or a code block and the one after it are its own: it's drawn on lines of its own.
    html += part(at, Math.max(at, apart.from - 1)) + apart.html();
    at = Math.min(text.length, apart.to + 1);
  }
  return html + part(at, text.length);
}

/**
 * A reply as Copy the reply copies it: its words as written, each table as Copy as text writes it.
 * @param {string} text
 */
export function replyCopyText(text) {
  const lines = text.split('\n');
  let copy = '';
  let at = 0;
  for (const found of tablesIn(lines, lineStarts(lines))) {
    copy += text.slice(at, found.from) + tableText(found.table);
    at = found.to;
  }
  return copy + text.slice(at);
}

/**
 * Where each line starts in the text, and where a line after the last would.
 * @param {string[]} lines
 */
function lineStarts(lines) {
  const starts = [0];
  for (const line of lines) starts.push(starts[starts.length - 1] + line.length + 1);
  return starts;
}

/**
 * The copy buttons under a table, with its Markdown. Their labels are drawn from aria-label, so they're no words of the
 * reply: a search or a copy of it doesn't read them.
 * @param {string} markdown
 */
const copyToolsHtml = markdown => `<div class="${TABLE_COPY.tools.slice(1)}" data-table="${escapeHtml(markdown)}">${COPY_LABELS.map(([how, label]) =>
  `<button class="${TABLE_COPY.button.slice(1)}" data-copy="${how}" aria-label="${label}"></button>`).join('')}</div>`;

/**
 * The tables in a reply's lines, outside its code fences.
 * @param {string[]} lines
 * @param {number[]} starts where each line starts in the text
 * @returns {Found[]}
 */
function tablesIn(lines, starts) {
  const found = [];
  let fence = '';
  for (let i = 0; i < lines.length; i++) {
    const inCode = !!fence;
    fence = fenceAfter(lines[i], fence);
    if (!inCode && !fence && isReplyTable(lines, i)) {
      const table = tableAt(lines, i);
      found.push({ table, line: i, from: starts[i], to: starts[table.next] - 1 });
      i = table.next - 1;
    }
  }
  return found;
}

/**
 * Whether a table starts on a line of a reply: as isTable, and the line of dashes has a part for each column of the
 * head (a command with a bar, then a rule under it, is no table).
 * @param {string[]} lines
 * @param {number} at
 */
const isReplyTable = (lines, at) => isTable(lines, at) && cellsOf(lines[at]).length === cellsOf(lines[at + 1]).length;

/**
 * The links inside a part of the text, by their offset in that part.
 * @param {TextLink[]} links
 * @param {number} from
 * @param {number} to
 */
const linksIn = (links, from, to) => links.filter(l => l.start >= from && l.end <= to).map(l => ({ ...l, start: l.start - from, end: l.end - from }));
