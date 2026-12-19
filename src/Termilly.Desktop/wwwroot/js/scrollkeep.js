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
 * @typedef {{ cols: number,
 *   buffer: { active: { viewportY: number, baseY: number, cursorY: number, getLine: (row: number) => { isWrapped: boolean } | undefined } },
 *   _core?: { _viewport?: { _sync?: () => void } },
 *   registerMarker: (offset: number) => ({ line: number, isDisposed: boolean, dispose: () => void } | undefined),
 *   scrollToBottom: () => void, scrollToLine: (line: number) => void }} ScrollTerm
 */

/**
 * xterm updates its scrollbar range on the next paint, but scrollToLine uses
 * the current thumb position and range. Sync them before restoring.
 * @param {ScrollTerm} term
 */
function syncViewport(term) {
  term._core?._viewport?._sync?.();
}

/**
 * Notes what the terminal shows; the function returned shows it again: its end if it was there, else the same top line.
 * @param {ScrollTerm} term xterm's Terminal
 * @returns {() => void}
 */
export function keepTermScroll(term) {
  const b = term.buffer.active;
  const atEnd = b.viewportY >= b.baseY;
  // Reflow can delete a continuation row and its marker. Anchor the first row of
  // the logical line and remember how far into it the viewport started.
  let start = b.viewportY;
  if (!atEnd) {
    while (start > 0 && b.getLine(start)?.isWrapped) start--;
  }
  const offset = (b.viewportY - start) * term.cols;
  const marker = atEnd ? null : term.registerMarker(start - (b.baseY + b.cursorY));
  return () => {
    syncViewport(term);
    if (atEnd) return term.scrollToBottom();
    if (!marker || marker.isDisposed) return;
    const first = marker.line;
    marker.dispose();
    let row = first;
    const target = first + Math.floor(offset / term.cols);
    while (row < target && b.getLine(row + 1)?.isWrapped) row++;
    term.scrollToLine(Math.min(row, b.baseY));
  };
}

/** A resize repaint can arrive in several writes, especially over SSH. */
const REDRAW_PAUSE_MS = 80;

/**
 * Some agents erase the entire scrollback after being told their new size. No marker
 * survives that. Remember the thumb's position until the replacement rows arrive.
 * @param {any} term
 * @param {() => number} msLeft remaining time in the resize window
 */
export function keepRedrawScroll(term, msLeft) {
  let fraction = 0;
  let timer = 0;
  function restore() {
    const b = term.buffer.active;
    // Leave subsequent scrolling alone, including a more precise restore by reprint.js.
    if (term.element?.isConnected && b.type === 'normal' && b.viewportY === 0 && b.baseY > 0) {
      syncViewport(term);
      term.scrollToLine(Math.round(fraction * b.baseY));
    }
    fraction = 0;
  }
  return {
    beforeWipe() {
      const b = term.buffer.active;
      const left = msLeft();
      if (b.type !== 'normal' || !b.viewportY || b.viewportY >= b.baseY || !left) return;
      fraction = b.viewportY / b.baseY;
      clearTimeout(timer);
      timer = window.setTimeout(restore, left);
    },
    parsed() {
      if (!fraction || !term.buffer.active.baseY) return;
      clearTimeout(timer);
      timer = window.setTimeout(restore, Math.min(REDRAW_PAUSE_MS, msLeft()));
    },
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
