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
  const buffer = term.buffer.active;
  const top = buffer.viewportY;
  const start = top + Math.max(0, from);
  term.selectLines(start, Math.max(start, lastUsedRow(buffer, start, top + term.rows - 1)));
  return true;
}

/**
 * The last row from start to end with text on it, or the cursor's: the screen's empty rows under the prompt are no
 * part of what's in sight (-1 when there's neither).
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

/** The class that leaves an element out of a selection (css/statusbar.css): what Select all found out of sight. */
const OUT_OF_SIGHT = 'out-of-sight';
const STICKY = 'sticky';
const SELECTION_CHANGE = 'selectionchange';
const MOUSE_DOWN = 'mousedown';
const LEFT_BUTTON = 0;
/** The DOM's node types (Node.ELEMENT_NODE, Node.TEXT_NODE). */
const NODE = Object.freeze({ element: 1, text: 3 });

/**
 * A box: the part of the page, top to bottom, that shows through every scroll box around.
 * @typedef {{ top: number, bottom: number }} Box
 */

/** @param {Box} box @returns {(r: { top: number, bottom: number }) => boolean} whether a rectangle shows in it */
const showsIn = box => r => r.bottom > box.top && r.top < box.bottom;

/**
 * The part of `box` that `el` shows, when it scrolls its own content; else `box` as it is.
 * @param {Element} el
 * @param {Box} box
 * @returns {Box}
 */
function insideOf(el, box) {
  if (el.scrollHeight <= el.clientHeight) return box;
  const r = el.getBoundingClientRect();
  return { top: Math.max(box.top, r.top), bottom: Math.min(box.bottom, r.bottom) };
}

/**
 * Marks an element out of sight. Returns how to take the mark off.
 * @param {Element} el
 */
function markElement(el) {
  el.classList.add(OUT_OF_SIGHT);
  return () => el.classList.remove(OUT_OF_SIGHT);
}

/**
 * Wraps a piece of text in a marked span. Returns how to take it back out, joined to the text around it again.
 * @param {Text} text
 */
function markText(text) {
  const span = /** @type {HTMLElement} */ (text.ownerDocument.createElement('span'));
  span.className = OUT_OF_SIGHT;
  text.replaceWith(span);
  span.append(text);
  return () => {
    const parent = span.parentNode;
    if (!parent) return; // drawn again meanwhile
    span.replaceWith(...span.childNodes);
    parent.normalize();
  };
}

/**
 * Where a text's characters stop showing in `box`, at its rendered lines: the first and last in sight, or null for none.
 * @param {Text} text
 * @param {Box} box
 * @returns {{ first: number, last: number } | null}
 */
function charsInSight(text, box) {
  const range = text.ownerDocument.createRange();
  const shows = showsIn(box);
  /** @param {number} at */
  const seen = at => {
    range.setStart(text, at);
    range.setEnd(text, at + 1);
    // Only boxes with width: WebKit adds an empty one at the end of the row before, for a character starting a row.
    return [...range.getClientRects()].some(r => r.width > 0 && shows(r));
  };
  let first = 0;
  while (first < text.length && !seen(first)) first++;
  if (first === text.length) return null;
  let last = text.length - 1;
  while (last > first && !seen(last)) last--;
  return { first, last };
}

/**
 * Marks the lines of a text out of `box`: a long line wrapped across a scroll box's edge keeps only its lines in sight.
 * Returns whether any of it is in sight.
 * @param {Text} text
 * @param {Box} box
 * @param {(() => void)[]} undo collects how to take the marks off
 */
function markTextOutOfSight(text, box, undo) {
  if (!text.data.trim()) return false;
  const range = text.ownerDocument.createRange();
  range.selectNodeContents(text);
  const lines = [...range.getClientRects()];
  if (lines.every(showsIn(box))) return true;
  const seen = charsInSight(text, box);
  if (!seen) {
    undo.push(markText(text));
    return false;
  }
  if (seen.last + 1 < text.length) undo.push(markText(text.splitText(seen.last + 1)));
  if (seen.first > 0) {
    text.splitText(seen.first);
    undo.push(markText(text));
  }
  return true;
}

/**
 * Marks what of `nodes` is out of `box`: scrolled away in the feed, or in a scroll box of its own (a card's context, its
 * question), down to the rendered lines of a text, so a selection of the feed leaves it out. Returns whether any of it
 * is in sight.
 * @param {Node[]} nodes
 * @param {Box} box
 * @param {(() => void)[]} undo collects how to take the marks off
 * @returns {boolean}
 */
function markOutOfSight(nodes, box, undo) {
  let shown = false;
  for (const node of nodes) {
    if (node.nodeType === NODE.text) {
      shown = markTextOutOfSight(/** @type {Text} */ (node), box, undo) || shown;
      continue;
    }
    if (node.nodeType !== NODE.element) continue;
    const child = /** @type {Element} */ (node);
    const r = child.getBoundingClientRect();
    const inner = insideOf(child, box);
    if (!showsIn(box)(r) || inner.bottom <= inner.top) {
      undo.push(markElement(child));
      continue;
    }
    // Down into it even when it's whole in sight: a scroll box inside it (a card's context) may hide some of its lines.
    const inside = markOutOfSight([...child.childNodes], inner, undo);
    shown = inside || !child.childNodes.length || shown;
  }
  return shown;
}

/** Takes the marks of the last Select all away. */
let unmarkLast = () => {};

/**
 * Selects the lines a scrolling feed shows now: not those scrolled out of it, nor those its cards scroll out of their
 * own boxes, nor those its last card covers while it stays at the foot (css/statusbar.css). One selection can't skip
 * lines, so the ones out of sight are made unselectable until the user selects again. False when it shows none.
 * @param {HTMLElement} feed
 */
export function selectInSight(feed) {
  unmarkLast();
  const doc = feed.ownerDocument;
  /** @type {(() => void)[]} */
  const undo = [];
  const box = feed.getBoundingClientRect();
  const foot = feed.lastElementChild;
  const covers = foot && doc.defaultView?.getComputedStyle(foot).position === STICKY ? foot.getBoundingClientRect().top : box.bottom;
  const shown = [...feed.childNodes].map(child => {
    const own = child === foot ? box : { top: box.top, bottom: Math.min(box.bottom, covers) };
    return markOutOfSight([child], own, undo);
  }).some(Boolean);
  const unmark = () => {
    for (const take of undo) take();
    doc.removeEventListener(SELECTION_CHANGE, changed);
    feed.removeEventListener(MOUSE_DOWN, pressed, true);
    unmarkLast = () => {};
  };
  // Not ours any more (a click, the keyboard, a redraw): everything is selectable again. A left press in the feed starts a
  // new one there (not one on a menu: its Copy takes this selection).
  const changed = () => {
    const now = doc.getSelection();
    if (!now || now.isCollapsed || now.anchorNode !== feed || now.focusNode !== feed) unmark();
  };
  const pressed = (/** @type {MouseEvent} */ e) => { if (e.button === LEFT_BUTTON) unmark(); };
  unmarkLast = unmark;
  if (!shown) {
    unmark();
    return false;
  }
  doc.addEventListener(SELECTION_CHANGE, changed);
  feed.addEventListener(MOUSE_DOWN, pressed, true);
  doc.getSelection()?.selectAllChildren(feed);
  return true;
}

/**
 * Select all over a Compact or Minimal view: with its drawer open, the terminal rows the drawer uncovers (from its row
 * down); shut, the feed's lines in sight.
 * @param {{ term: Parameters<typeof selectVisible>[0], feed: HTMLElement, drawerRow: number | null }} view drawerRow:
 *   the screen row the drawer opens from, or null while it's shut
 */
export const selectInView = ({ term, feed, drawerRow }) => (drawerRow !== null ? selectVisible(term, drawerRow) : selectInSight(feed));
