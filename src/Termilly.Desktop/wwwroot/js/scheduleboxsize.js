// @ts-check
// The Schedules window's command or prompt box keeps the height the user dragged it to, and a box made taller than the
// form has room for, as it's dragged, makes the window as tall as the whole form needs (the host keeps it on the
// screen), so the form doesn't have to scroll, though it may have before. Opening it never resizes the window.
// What it needs comes in (the heights kept, saving one, growing the window), so it holds no state but its boxes'.

/** The boxes that keep their height (scheduleview.js names them so). */
const BOXES = 'textarea[name="command"], textarea[name="prompt"]';
const PX = 'px';

/**
 * @typedef {{
 *   heights: () => Record<string, number>,
 *   saveHeight: (name: string, height: number) => void,
 *   grow: (by: number) => void,
 * }} BoxSizeNeeds
 */

/**
 * A box drawn: its height on its own (what it grew from) and its height as last kept (its style's).
 * @type {WeakMap<HTMLTextAreaElement, { ownHeight: number, shown: string }>}
 */
const boxes = new WeakMap();

/**
 * How much taller the window gets for a box: all the form overflows by, once the box is taller than it is on its own;
 * nothing for a box as it is, or a form that fits.
 * @param {{ overflow: number, boxHeight: number, ownHeight: number }} sizes
 */
export function growthFor({ overflow, boxHeight, ownHeight }) {
  return boxHeight > ownHeight ? Math.max(0, Math.round(overflow)) : 0;
}

/**
 * The form just drawn: its box takes the height kept for it. Then, each time the user lets go of the box's grip, its
 * new height is kept and the window grows if the form no longer fits. Only a drag grows it: drawn, the form scrolls,
 * so the window opens at the size the user left it. Called again for the same form, it changes nothing.
 * @param {HTMLElement} form the form's scrolling element
 * @param {BoxSizeNeeds} needs
 */
export function fitBox(form, needs) {
  const box = /** @type {HTMLTextAreaElement | null} */ (form.querySelector(BOXES));
  // Not laid out (the window hidden): nothing to measure.
  if (!box?.offsetHeight || boxes.has(box)) return;
  const kept = needs.heights()[box.name];
  boxes.set(box, { ownHeight: box.offsetHeight, shown: kept ? kept + PX : '' });
  if (kept) box.style.height = kept + PX;
  // The grip sets the box's own height (its style) as it's dragged; it may be let go anywhere in the window.
  box.addEventListener('mousedown', () => box.ownerDocument.addEventListener('mouseup', () => letGo(form, box, needs), { once: true, capture: true }));
}

/**
 * @param {HTMLElement} form
 * @param {HTMLTextAreaElement} box
 * @param {BoxSizeNeeds} needs
 */
function letGo(form, box, needs) {
  const sizes = boxes.get(box);
  if (!sizes || !box.isConnected || box.style.height === sizes.shown) return;
  sizes.shown = box.style.height;
  needs.saveHeight(box.name, parseFloat(sizes.shown));
  growFor(form, box, needs);
}

/**
 * @param {HTMLElement} form
 * @param {HTMLTextAreaElement} box
 * @param {BoxSizeNeeds} needs
 */
function growFor(form, box, needs) {
  const ownHeight = boxes.get(box)?.ownHeight ?? box.offsetHeight;
  const by = growthFor({ overflow: form.scrollHeight - form.clientHeight, boxHeight: box.offsetHeight, ownHeight });
  if (by) needs.grow(by);
}
