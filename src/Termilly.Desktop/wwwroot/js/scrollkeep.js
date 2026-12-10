// @ts-check
// Keeping what a terminal, or a part of its pane that scrolls (an agent view's feed), shows while the layout is drawn
// again or the pane changes size (js/panes.js, js/terminals.js): taken off the page its scroll is lost, and in a
// narrower or wider pane its lines wrap again, so a scroll kept in rows or pixels shows something else. The same line
// stays at the top instead, or the end stays the end.

/** How deep into a scroller's elements the row at its top is looked for (a feed's lines are in one wrapper). */
const ANCHOR_DEPTH = 4;
/** Within this many pixels of its end, a scroller is at its end. */
const END_SLACK_PX = 2;

/**
 * @typedef {{ buffer: { active: { viewportY: number, baseY: number, cursorY: number } },
 *   registerMarker: (offset: number) => ({ line: number, isDisposed: boolean, dispose: () => void } | undefined),
 *   scrollToBottom: () => void, scrollToLine: (line: number) => void }} ScrollTerm
 */

/**
 * Notes what the terminal shows; the function returned shows it again: its end if it was there, else the same top line.
 * @param {ScrollTerm} term xterm's Terminal
 * @returns {() => void}
 */
export function keepTermScroll(term) {
  const b = term.buffer.active;
  if (b.viewportY >= b.baseY) return () => term.scrollToBottom();
  const marker = term.registerMarker(b.viewportY - (b.baseY + b.cursorY));
  return () => {
    if (marker && !marker.isDisposed) term.scrollToLine(marker.line);
    marker?.dispose();
  };
}

/**
 * @typedef {{ scrollTop: number, scrollLeft: number, scrollHeight: number, clientHeight: number, isConnected: boolean,
 *   children: ArrayLike<any>, getBoundingClientRect: () => { top: number } }} Scroller
 */

/**
 * Notes what a scrolled element shows; the function returned shows it again (its end, or the row at its top where it
 * was), or null when it isn't scrolled.
 * @param {Scroller} el
 * @returns {(() => void) | null}
 */
export function keepElementScroll(el) {
  if (!el.scrollTop && !el.scrollLeft) return null;
  const left = el.scrollLeft;
  const atEnd = el.scrollTop >= el.scrollHeight - el.clientHeight - END_SLACK_PX;
  const anchor = atEnd ? null : rowAtTop(el);
  const offset = anchor ? anchor.getBoundingClientRect().top - el.getBoundingClientRect().top : 0;
  const top = el.scrollTop;
  return () => {
    if (!el.isConnected) return;
    el.scrollLeft = left;
    if (atEnd) el.scrollTop = el.scrollHeight - el.clientHeight;
    else if (anchor) el.scrollTop += anchor.getBoundingClientRect().top - el.getBoundingClientRect().top - offset;
    else el.scrollTop = top;
  };
}

/**
 * The innermost element (a few levels down) across the scroller's top edge, or the first below it.
 * @param {Scroller} el
 */
function rowAtTop(el) {
  const edge = el.getBoundingClientRect().top;
  /** @type {any} */
  let found = null;
  let within = el.children;
  for (let depth = 0; depth < ANCHOR_DEPTH && within?.length; depth++) {
    const row = Array.from(within).find(child => child.getBoundingClientRect().bottom > edge);
    if (!row) break;
    found = row;
    within = row.children;
  }
  return found;
}
