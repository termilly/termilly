// @ts-check
// Reading a Markdown table: its head, the line of dashes under it that says how each column is aligned, and its rows,
// each cell with where it is on its line. The Notepad and the GitHub window draw it (js/markdown.js), and so does an
// agent's reply in the Chat view (js/replytables.js).

/** The line under a table's head: dashes for each column, with colons for its alignment. */
const TABLE_LINE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
/** A bar that parts two cells: one not escaped. */
const BAR = /(?<!\\)\|/g;
/** A table column's alignment, from the line under its head: ":--:" centres it, "--:" puts it right. */
export const ALIGN = Object.freeze({ left: '', centre: 'center', right: 'right' });

/**
 * A cell: its words, and where they start on its line.
 * @typedef {{ text: string, start: number }} Cell
 */
/**
 * A table: each column's alignment ('' for left), its head, its rows, and the line after its last.
 * @typedef {{ aligns: string[], head: Cell[], rows: Cell[][], next: number }} Table
 */

/**
 * Whether a table starts on a line: it has a bar, and the next line is the dashes under a head.
 * @param {string[]} lines
 * @param {number} at
 */
export const isTable = (lines, at) => lines[at].includes('|') && at + 1 < lines.length && TABLE_LINE.test(lines[at + 1]) && lines[at + 1].includes('-');

/**
 * A line's cells: what's between its bars, without a bar at either end.
 * @param {string} line
 * @returns {Cell[]}
 */
export function cellsOf(line) {
  const bars = [...line.matchAll(BAR)].map(m => m.index);
  const edges = [-1, ...bars, line.length];
  const all = edges.slice(0, -1).map((edge, i) => cell(line, edge + 1, edges[i + 1]));
  // A bar that opens or closes the line parts nothing: what's outside it is no cell.
  const from = line.trimStart().startsWith('|') ? 1 : 0;
  // The bar that opens a line doesn't close it too: a line of one bar has one empty cell.
  const closed = bars.length > from && !line.slice(bars[bars.length - 1] + 1).trim();
  return all.slice(from, closed ? all.length - 1 : all.length);
}

/**
 * The words between two places on a line, and where they start.
 * @param {string} line
 * @param {number} from
 * @param {number} to
 * @returns {Cell}
 */
function cell(line, from, to) {
  const part = line.slice(from, to);
  return { text: part.trim(), start: from + (part.length - part.trimStart().length) };
}

/**
 * The table that starts on a line (isTable): it goes on while lines have words and a bar.
 * @param {string[]} lines
 * @param {number} at
 * @returns {Table}
 */
export function tableAt(lines, at) {
  const aligns = cellsOf(lines[at + 1]).map(c => (c.text.startsWith(':') && c.text.endsWith(':') ? ALIGN.centre : c.text.endsWith(':') ? ALIGN.right : ALIGN.left));
  let next = at + 2;
  const rows = [];
  while (next < lines.length && lines[next].trim() && lines[next].includes('|')) rows.push(cellsOf(lines[next++]));
  return { aligns, head: cellsOf(lines[at]), rows, next };
}

/**
 * A table as HTML, its cells drawn by the caller.
 * @param {Table} table
 * @param {(cell: Cell, row: number) => string} cellHtml row: the line the cell is on, counted from the table's head (0)
 * @param {string} [gap] what's written between cells and between rows: nothing shows of it, but the table's text
 *   (what a search or a copy reads) has its cells apart
 */
export function tableHtml(table, cellHtml, gap = '') {
  const row = (/** @type {Cell[]} */ cells, /** @type {string} */ tag, /** @type {number} */ n) => `<tr>${cells.map((c, i) =>
    `<${tag}${table.aligns[i] ? ` style="text-align:${table.aligns[i]}"` : ''}>${cellHtml(c, n)}</${tag}>`).join(gap)}</tr>`;
  // The line of dashes is between the head and the first row.
  const body = table.rows.map((cells, i) => row(cells, 'td', i + 2));
  return `<div class="md-table"><table><thead>${row(table.head, 'th', 0)}</thead>${gap}<tbody>${body.join(gap)}</tbody></table></div>`;
}
