// @ts-check
// The bar over a file's diff in the Git window (js/gitdiffview.js, js/gitcommitdiffs.js): an arrow that folds the file,
// its name before its folder, and what goes with them. A click anywhere on it but its other buttons folds or opens it.

import { targetOf } from './dom.js';
import { escapeHtml } from './ui.js';
import { diffPathHtml, splitPath } from './gitfolders.js';

/** The bar, and the class it has while its file is folded (css/gitlook.css). */
const BAR = '.gw-diff-head';
const SHUT = 'shut';
/** Its button with the arrow. */
export const FOLD = '.gw-fold';
/** An arrow that turns as what it folds opens. */
export const FOLD_ARROW = '<svg class="gw-fold-arrow" viewBox="0 0 12 12"><path d="M4.5 3l3 3-3 3"/></svg>';

/**
 * @param {{ path: string, oldPath?: string | null, folded?: boolean, before?: string, after?: string }} file
 *   before and after its name: markup
 */
export const fileBarHtml = ({ path, oldPath, folded = false, before = '', after = '' }) =>
  `<div class="${BAR.slice(1)}${folded ? ` ${SHUT}` : ''}"><button class="${FOLD.slice(1)}" aria-expanded="${!folded}" aria-label="Changes in ${escapeHtml(splitPath(path).name)}">${FOLD_ARROW}</button>`
  + `${before}${diffPathHtml(path, oldPath)}${after}</div>`;

/** The bar a click folds or opens: not one on its other buttons, nor on a bar that doesn't fold. @param {Event} e */
export function barClicked(e) {
  const t = targetOf(e), bar = /** @type {HTMLElement | null} */ (t.closest(BAR));
  const button = t.closest('button');
  return bar?.querySelector(FOLD) && (!button || button.matches(FOLD)) ? bar : null;
}

/** Folds a file under its bar, or opens it. @param {Element} bar @param {boolean} folded */
export function foldBar(bar, folded) {
  bar.classList.toggle(SHUT, folded);
  bar.querySelector(FOLD)?.setAttribute('aria-expanded', String(!folded));
}

/** @param {Element} bar */
export const isBarFolded = bar => bar.classList.contains(SHUT);
