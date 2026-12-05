// @ts-check
// Scroll to end: a round button with a down arrow that shows when the pointer enters a terminal's lower-right corner
// while it's scrolled up from its end. A click scrolls it to the end. Already at the end, there's nothing to show.

/** How far from the terminal's right and bottom edges the pointer brings the button up, in pixels. */
export const CORNER_PX = 72;
/** The button's class, and the class that shows it (css/panes.css). */
const BUTTON = 'scroll-to-end';
const SHOWN = 'shown';
/** A circle with a down arrow, its strokes on the pixel grid at 16 px. */
const ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5v7M5 8.5l3 3 3-3"/></svg>';
const LABEL = 'Scroll to end';

/**
 * Whether a point is in a box's lower-right corner.
 * @param {{ left: number, top: number, right: number, bottom: number }} box
 * @param {number} x
 * @param {number} y
 */
export const inCorner = (box, x, y) =>
  x >= box.left && y >= box.top && x <= box.right && y <= box.bottom && box.right - x <= CORNER_PX && box.bottom - y <= CORNER_PX;

/**
 * Whether the terminal shows rows above its end (its view is above the bottom of its buffer).
 * @param {{ viewportY: number, baseY: number }} buffer xterm's active buffer
 */
export const scrolledUp = buffer => buffer.viewportY < buffer.baseY;

/**
 * Adds the button to an opened terminal.
 * @param {any} term xterm, opened
 */
export function wireScrollToEnd(term) {
  const host = /** @type {HTMLElement} */ (term.element);
  const button = host.ownerDocument.createElement('button');
  button.className = BUTTON;
  button.type = 'button';
  button.title = LABEL;
  button.setAttribute('aria-label', LABEL);
  button.tabIndex = -1;
  button.innerHTML = ICON;
  host.append(button);
  let pointer = /** @type {{ x: number, y: number } | null} */ (null);
  const update = () => {
    const show = pointer !== null && scrolledUp(term.buffer.active) && inCorner(host.getBoundingClientRect(), pointer.x, pointer.y);
    button.classList.toggle(SHOWN, show);
  };
  host.addEventListener('mousemove', (/** @type {MouseEvent} */ e) => { pointer = { x: e.clientX, y: e.clientY }; update(); });
  host.addEventListener('mouseleave', () => { pointer = null; update(); });
  term.onScroll(update);
  term.buffer.onBufferChange(update);
  // Not a press on the terminal: no selection starts under it, and the terminal keeps its focus.
  button.addEventListener('mousedown', (/** @type {MouseEvent} */ e) => { e.preventDefault(); e.stopPropagation(); });
  button.addEventListener('click', () => {
    term.scrollToBottom();
    term.focus();
    update();
  });
}
