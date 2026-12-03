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

/** The class that leaves an element out of a selection (css/statusbar.css): what Select all found out of sight. */
const OUT_OF_SIGHT = 'out-of-sight';
const STICKY = 'sticky';
const SELECTION_CHANGE = 'selectionchange';
const MOUSE_DOWN = 'mousedown';
const LEFT_BUTTON = 0;

/**
 * A box: the part of the page, top to bottom, that shows through every scroll box around.
 * @typedef {{ top: number, bottom: number }} Box
 */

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
 * Marks what of `elements` is out of `box`: scrolled away in the feed, or in a scroll box of its own (a card's
 * context), so a selection of the feed leaves it out. Returns whether any of it is in sight.
 * @param {Element[]} elements
 * @param {Box} box
 * @param {Element[]} marked collects the marked elements
 * @returns {boolean}
 */
function markOutOfSight(elements, box, marked) {
  let shown = false;
  for (const child of elements) {
    const r = child.getBoundingClientRect();
    const inner = insideOf(child, box);
    if (r.bottom <= box.top || r.top >= box.bottom || inner.bottom <= inner.top) {
      child.classList.add(OUT_OF_SIGHT);
      marked.push(child);
      continue;
    }
    // Down into it even when it's whole in sight: a scroll box inside it (a card's context) may hide some of its lines.
    const inside = markOutOfSight([...child.children], inner, marked);
    shown = inside || !child.children.length || (r.top >= inner.top && r.bottom <= inner.bottom) || shown;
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
  /** @type {Element[]} */
  const marked = [];
  const box = feed.getBoundingClientRect();
  const foot = feed.lastElementChild;
  const covers = foot && doc.defaultView?.getComputedStyle(foot).position === STICKY ? foot.getBoundingClientRect().top : box.bottom;
  const shown = [...feed.children].map(child => {
    const own = child === foot ? box : { top: box.top, bottom: Math.min(box.bottom, covers) };
    return markOutOfSight([child], own, marked);
  }).some(Boolean);
  const unmark = () => {
    for (const el of marked) el.classList.remove(OUT_OF_SIGHT);
    doc.removeEventListener(SELECTION_CHANGE, changed);
    doc.removeEventListener(MOUSE_DOWN, pressed, true);
    unmarkLast = () => {};
  };
  // Not ours any more (a click, the keyboard, a redraw): everything is selectable again. A left press starts a new one.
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
  doc.addEventListener(MOUSE_DOWN, pressed, true);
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
