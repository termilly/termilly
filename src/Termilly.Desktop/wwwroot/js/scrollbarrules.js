// @ts-check
// Scrollbars, Standard or Minimal: the setting, and whether a right-click is on a scrollbar. No page of its own, so it is
// tested without one (tests/js/scrollbarlook.test.mjs).

import { SETTING_VALUES } from './constants.js';
import { OVERLAY_THUMB } from './overlayscroll.js';

const { scrollbars } = SETTING_VALUES;

/** How scrollbars look: the setting's name, what it does, and its choices. In Settings and on each scrollbar's menu. */
export const SCROLLBARS_PICK = Object.freeze({
  key: 'interface.scrollbars', label: 'Scrollbars',
  description: 'Minimal: a thin line in the accent colour. You can also right-click a scrollbar.',
  options: /** @type {Array<[string, string]>} */ ([[scrollbars.standard, 'Standard'], [scrollbars.minimal, 'Minimal']]),
});

/**
 * What the root's data-scrollbars says (css/scrollbars.css): nothing for the standard ones.
 * @param {{ scrollbars?: string }} look the interface settings
 */
export const scrollbarsOf = look => (look.scrollbars === scrollbars.minimal ? look.scrollbars : undefined);

/** The scrollbars that are elements: the one drawn over a list (js/overlayscroll.js), and a terminal's (xterm's). */
const DRAWN_BAR = `.${OVERLAY_THUMB}, .xterm .scrollbar`;
/** An overflow that gives an element the browser's scrollbar. */
const SCROLLS = /auto|scroll/;
/** Narrower is an element's rounded size, not a scrollbar. */
const MIN_BAR_PX = 2;

/**
 * @typedef {{ left: number, right: number, top: number, bottom: number }} Box
 * @typedef {{ clientLeft: number, clientTop: number, clientWidth: number, clientHeight: number, scrollWidth: number, scrollHeight: number,
 *   getBoundingClientRect: () => Box }} Scroller
 * @typedef {{ overflowX: string, overflowY: string, borderRightWidth: string, borderBottomWidth: string }} ScrollerStyle
 */

/** @param {number} at @param {number} from @param {number} to */
const within = (at, from, to) => at >= from && at < to;

/**
 * Whether a point is on one of the browser's scrollbars of an element: between what it shows and its border.
 * @param {Scroller} el
 * @param {ScrollerStyle} style its computed style
 * @param {number} x
 * @param {number} y
 */
export function onOwnBar(el, style, x, y) {
  const box = el.getBoundingClientRect();
  const start = { x: box.left + el.clientLeft, y: box.top + el.clientTop };
  const from = { x: start.x + el.clientWidth, y: start.y + el.clientHeight };
  const to = { x: box.right - parseFloat(style.borderRightWidth), y: box.bottom - parseFloat(style.borderBottomWidth) };
  const down = SCROLLS.test(style.overflowY) && el.scrollHeight > el.clientHeight && to.x - from.x >= MIN_BAR_PX
    && within(x, from.x, to.x) && within(y, start.y, from.y);
  const across = SCROLLS.test(style.overflowX) && el.scrollWidth > el.clientWidth && to.y - from.y >= MIN_BAR_PX
    && within(y, from.y, to.y) && within(x, start.x, from.x);
  return down || across;
}

/**
 * Whether a click is on a scrollbar: the browser's, or one that Termilly or xterm draws.
 * @param {Element} target
 * @param {{ clientX: number, clientY: number }} at
 */
export function isOnScrollbar(target, { clientX, clientY }) {
  if (target.closest(DRAWN_BAR)) return true;
  const view = target.ownerDocument.defaultView;
  return !!view && onOwnBar(target, view.getComputedStyle(target), clientX, clientY);
}
