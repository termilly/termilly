// @ts-check
// When a dragged terminal or panel goes out into a window of its own (js/panes.js): once a fifth of it has left where it
// was, unless it is over somewhere else it can land.

/** The share of it that must be out of where it was. */
export const OUT_SHARE = 0.2;

/**
 * Whether something the size of `from`, moved by dx, dy, has OUT_SHARE or more of itself out of where it was.
 * @param {{ width: number, height: number }} from its size where it was
 * @param {number} dx
 * @param {number} dy
 */
export function movedOut(from, dx, dy) {
  const area = from.width * from.height;
  if (area <= 0) return false;
  const kept = Math.max(0, from.width - Math.abs(dx)) * Math.max(0, from.height - Math.abs(dy));
  return area - kept >= area * OUT_SHARE;
}

/** What lets a panel hold the focus itself, without joining the Tab order. */
const TABINDEX = 'tabindex';

/**
 * A press on a panel's title bar makes it the one in use, as a click inside it does (its :focus-within look): the panel
 * takes the focus, unless something in it has it already.
 * @param {HTMLElement} panel
 */
export function takeFocus(panel) {
  if (panel.contains(panel.ownerDocument.activeElement)) return;
  if (!panel.hasAttribute(TABINDEX)) panel.setAttribute(TABINDEX, '-1');
  panel.focus({ preventScroll: true });
}

/** The title bar of the Snippets, Schedules and Git windows. */
export const SET_HEAD = '.set-head';

/** What in a title bar takes a press for itself. */
const CONTROLS = 'button, input, select, textarea';

/**
 * Makes a press on a title bar light its window or panel (takeFocus), except on its buttons and fields: for the Snippets,
 * Schedules and Git windows, which show over the page where there are no windows of their own (macOS).
 * @param {HTMLElement} header
 * @param {HTMLElement} box what lights
 */
export function onTitlePress(header, box) {
  header.addEventListener('pointerdown', e => {
    const target = /** @type {Element} */ (e.target);
    if (e.button === 0 && !target.closest(CONTROLS)) takeFocus(box);
  });
}
