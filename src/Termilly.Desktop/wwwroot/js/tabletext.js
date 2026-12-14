// @ts-check
// A Markdown table (js/mdtable.js) written out again for the clipboard: as plain text in padded columns, or as a
// Markdown table with its columns lined up. The Chat view copies a reply's table this way (js/tablecopy.js).
import { ALIGN } from './mdtable.js';

/** Between two columns of the plain text. */
const COLUMN_GAP = '  ';
/** The fewest dashes under a Markdown head: "---" is what makes the line a table's. */
const FEWEST_DASHES = 3;
/** A code span: its words stay as written, stars and all. */
const CODE = /`([^`]*)`/g;
/** Inline Markdown outside code: links, bold, italics, struck words and escapes. Each keeps its words in group 1. */
const INLINE = Object.freeze([
  /\[([^\]]*)\]\([^)]*\)/g,
  /\*\*(.+?)\*\*/g,
  /(?<!\w)__(.+?)__(?!\w)/g,
  /\*(.+?)\*/g,
  // An underscore inside a word (snake_case) marks nothing.
  /(?<!\w)_(.+?)_(?!\w)/g,
  /~~(.+?)~~/g,
  /\\([\\|`*_[\]()~])/g,
]);
/** What's kept of each piece of inline Markdown: its words. */
const KEEP_WORDS = '$1';

/**
 * How many places a cell's words take: each character one.
 * @param {string} text
 */
const widthOf = text => [...text].length;

/**
 * A cell's words padded to a width, as its column is aligned.
 * @param {string} text
 * @param {number} width
 * @param {string} align '' left, 'right' or 'center'
 */
function pad(text, width, align) {
  const room = width - widthOf(text);
  if (align === ALIGN.right) return ' '.repeat(room) + text;
  if (align === ALIGN.centre) return ' '.repeat(Math.floor(room / 2)) + text + ' '.repeat(Math.ceil(room / 2));
  return text + ' '.repeat(room);
}

/**
 * The table's rows, head first, each as many cells as its longest row (the Chat draws them all), as `words` gives
 * each cell.
 * @param {import('./mdtable.js').Table} table
 * @param {(text: string) => string} words
 */
function grid(table, words) {
  const all = [table.head, ...table.rows];
  const columns = Math.max(...all.map(cells => cells.length));
  return all.map(cells => Array.from({ length: columns }, (_, i) => words(cells[i]?.text ?? '')));
}

/**
 * The width of each column: its widest cell, and no less than `least`.
 * @param {string[][]} rows
 * @param {number} least
 */
const widths = (rows, least) => rows[0].map((_, i) => Math.max(least, ...rows.map(row => widthOf(row[i]))));

/**
 * A cell's words without their Markdown: no stars, backticks or link addresses.
 * @param {string} text
 */
export function plainWords(text) {
  const strip = (/** @type {string} */ part) => INLINE.reduce((words, pattern) => words.replace(pattern, KEEP_WORDS), part);
  // split with a group keeps each code span's words at the odd places, between the parts outside code.
  return text.split(CODE).map((part, i) => (i % 2 ? part : strip(part))).join('');
}

/**
 * The table as plain text: its columns padded to line up, a line of dashes under the head.
 * @param {import('./mdtable.js').Table} table
 */
export function tableText(table) {
  const rows = grid(table, plainWords);
  const width = widths(rows, 1);
  const line = (/** @type {string[]} */ cells) => cells.map((c, i) => pad(c, width[i], table.aligns[i] ?? '')).join(COLUMN_GAP).trimEnd();
  const dashes = width.map(w => '-'.repeat(w)).join(COLUMN_GAP);
  return [line(rows[0]), dashes, ...rows.slice(1).map(line)].join('\n');
}

/**
 * The table as Markdown, its columns lined up and their alignment kept.
 * @param {import('./mdtable.js').Table} table
 */
export function tableMarkdown(table) {
  const rows = grid(table, text => text);
  const width = widths(rows, FEWEST_DASHES);
  const line = (/** @type {string[]} */ cells) => `| ${cells.map((c, i) => pad(c, width[i], table.aligns[i] ?? '')).join(' | ')} |`;
  const rule = width.map((w, i) => dashesFor(w, table.aligns[i] ?? '')).join(' | ');
  return [line(rows[0]), `| ${rule} |`, ...rows.slice(1).map(line)].join('\n');
}

/**
 * The dashes under a Markdown column's head, with the colons of its alignment.
 * @param {number} width
 * @param {string} align
 */
function dashesFor(width, align) {
  if (align === ALIGN.right) return `${'-'.repeat(width - 1)}:`;
  if (align === ALIGN.centre) return `:${'-'.repeat(width - 2)}:`;
  return '-'.repeat(width);
}
