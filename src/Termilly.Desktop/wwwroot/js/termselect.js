// @ts-check
// Select all in a terminal: the text in sight, not the whole scrollback, so what gets copied is what the user sees.
// The Compact and Minimal views (compact.js) select the text of their view instead.

/** The word on the right-click menu. */
export const SELECT_ALL_LABEL = 'Select all';

/**
 * Selects the rows the terminal shows now. False when there is no terminal.
 * @param {{ rows: number, buffer: { active: { viewportY: number } }, selectLines(start: number, end: number): void } | null | undefined} term xterm
 */
export function selectVisible(term) {
  if (!term) return false;
  const top = term.buffer.active.viewportY;
  term.selectLines(top, top + term.rows - 1);
  return true;
}

/**
 * Selects the text of a view drawn in the terminal's place.
 * @param {HTMLElement} el
 */
export function selectViewText(el) {
  el.ownerDocument.getSelection()?.selectAllChildren(el);
  return true;
}
