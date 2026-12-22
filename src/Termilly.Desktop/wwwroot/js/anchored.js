// @ts-check
// Where a panel of the Quick bar's opens (js/themepicker.js, js/usagewindow.js): by its button, inside the window.

import { SIDE } from './popups.js';
import { WINDOW_EDGE } from './menutab.js';

/** How far a panel sits from its button. */
const GAP = 6;

/**
 * Puts a fixed panel against its button: above it in the sidebar's row, beside it in the rail, under it in Minimal's strip.
 * @param {HTMLElement} panel
 * @param {HTMLElement} anchor
 * @param {string} side popups.js SIDE
 */
export function placeBy(panel, anchor, side) {
  const at = anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = panel;
  const fit = (/** @type {number} */ v, /** @type {number} */ size, /** @type {number} */ room) => Math.max(WINDOW_EDGE, Math.min(v, room - size - WINDOW_EDGE));
  const left = side === SIDE.right ? at.right + GAP : at.left;
  const top = side === SIDE.below ? at.bottom + GAP : side === SIDE.right ? at.bottom - h : at.top - GAP - h;
  panel.style.left = `${fit(left, w, innerWidth)}px`;
  panel.style.top = `${fit(top, h, innerHeight)}px`;
}
