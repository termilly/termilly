// @ts-check
// Select all in a terminal: the text in sight, not the whole scrollback, so what gets copied is what the user sees.
// The Compact and Minimal views (compact.js) select the lines in sight in their feed, or the rows their drawer uncovers.

/** The word on the right-click menu. */
export const SELECT_ALL_LABEL = 'Select all';

/**
 * Selects the rows the terminal shows now, from a screen row down (a view over it may cover the rows above).
 * False when there is no terminal.
 * @param {{ rows: number, buffer: { active: { viewportY: number } }, selectLines(start: number, end: number): void } | null | undefined} term xterm
 * @param {number} [from] the first screen row to select
 */
export function selectVisible(term, from = 0) {
  if (!term) return false;
  const top = term.buffer.active.viewportY;
  term.selectLines(top + Math.max(0, from), top + term.rows - 1);
  return true;
}

/**
 * Whether an element shows at least partly in a box.
 * @param {DOMRect} box
 * @returns {(el: Element) => boolean}
 */
const showsIn = box => el => {
  const r = el.getBoundingClientRect();
  return r.bottom > box.top && r.top < box.bottom;
};

/**
 * The first (or last) element in sight under `parent`: a row the box cuts gives its own first (or last) in sight, so a
 * tall card scrolled half out of sight doesn't bring its hidden lines.
 * @param {Element} parent
 * @param {DOMRect} box
 * @param {boolean} last
 * @returns {Element | null}
 */
function edgeInSight(parent, box, last) {
  const shown = [...parent.children].filter(showsIn(box));
  const row = last ? shown[shown.length - 1] : shown[0];
  if (!row) return null;
  const r = row.getBoundingClientRect();
  const cut = last ? r.bottom > box.bottom : r.top < box.top;
  return (cut && edgeInSight(row, box, last)) || row;
}

/**
 * Selects the lines a scrolling feed shows now, not those scrolled out of sight. False when it shows none.
 * @param {HTMLElement} feed
 */
export function selectInSight(feed) {
  const box = feed.getBoundingClientRect();
  const first = edgeInSight(feed, box, false);
  const last = edgeInSight(feed, box, true);
  if (!first || !last) return false;
  const range = feed.ownerDocument.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  const selection = feed.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return true;
}

/**
 * Select all over a Compact or Minimal view: with its drawer open, the terminal rows the drawer uncovers (from its row
 * down); shut, the feed's lines in sight.
 * @param {{ term: Parameters<typeof selectVisible>[0], feed: HTMLElement, drawerRow: number | null }} view drawerRow:
 *   the screen row the drawer opens from, or null while it's shut
 */
export const selectInView = ({ term, feed, drawerRow }) => (drawerRow !== null ? selectVisible(term, drawerRow) : selectInSight(feed));
