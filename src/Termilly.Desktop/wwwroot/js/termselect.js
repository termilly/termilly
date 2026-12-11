// @ts-check
// Select all in a terminal: its whole output, the scrollback too, down to the prompt. The Compact and Minimal views
// (compact.js) select their whole feed, or with the drawer open the terminal rows it uncovers.

/** The word on the right-click menu. */
export const SELECT_ALL_LABEL = 'Select all';

/** xterm, as far as selecting rows goes. @typedef {{ rows: number, buffer: { active: any }, selectLines(start: number, end: number): void }} RowsTerminal */

/**
 * Selects the terminal's whole output: from its first row, scrolled away or not, to the prompt.
 * False when there is no terminal.
 * @param {RowsTerminal | null | undefined} term xterm
 */
export function selectWhole(term) {
  if (!term) return false;
  const buffer = term.buffer.active;
  term.selectLines(0, Math.max(0, lastUsedRow(buffer, 0, buffer.baseY + term.rows - 1)));
  return true;
}

/**
 * Selects the rows the terminal shows now, from a screen row down (a view over it covers the rows above).
 * False when there is no terminal.
 * @param {RowsTerminal | null | undefined} term xterm
 * @param {number} from the first screen row to select
 */
export function selectVisible(term, from) {
  if (!term) return false;
  const buffer = term.buffer.active;
  const top = buffer.viewportY;
  const start = top + Math.max(0, from);
  term.selectLines(start, Math.max(start, lastUsedRow(buffer, start, top + term.rows - 1)));
  return true;
}

/**
 * The last row from start to end with text on it, or the cursor's: the screen's empty rows under the prompt are no
 * part of the output (-1 when there's neither).
 * @param {any} buffer xterm's active buffer
 * @param {number} start
 * @param {number} end
 */
function lastUsedRow(buffer, start, end) {
  const cursor = buffer.baseY + buffer.cursorY;
  for (let row = end; row >= start; row--) {
    if (row === cursor || buffer.getLine(row)?.translateToString(true).trim()) return row;
  }
  return -1;
}

/**
 * Selects everything a Compact or Minimal feed holds, scrolled away or not. False when it holds nothing.
 * @param {HTMLElement} feed
 */
export function selectFeed(feed) {
  if (!feed.childNodes.length) return false;
  feed.ownerDocument.getSelection()?.selectAllChildren(feed);
  return true;
}

/**
 * Select all over a Compact or Minimal view: with its drawer open, the terminal rows the drawer uncovers (from its row
 * down); shut, the whole feed.
 * @param {{ term: RowsTerminal | null | undefined, feed: HTMLElement, drawerRow: number | null }} view drawerRow: the
 *   screen row the drawer opens from, or null while it's shut
 */
export const selectInView = ({ term, feed, drawerRow }) => (drawerRow !== null ? selectVisible(term, drawerRow) : selectFeed(feed));
