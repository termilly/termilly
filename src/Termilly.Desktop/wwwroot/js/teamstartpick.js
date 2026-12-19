// @ts-check
// The To do task and GitHub issue lists the start page's Add menu opens in its own place (js/teamstart.js): a popover with
// a search box and the rows to tick, drawn again as rows are ticked and the search is typed.

import { openPopover, placeAgain, SIDE } from './popups.js';
import { targetOf } from './dom.js';
import { MAIN_SELECTOR } from './teamrunview.js';
import { clickStart, inputStart, pickPanelHtml, pickListHtml, drawPickList, onPickListChanged, pickListClosed } from './teamstart.js';

/**
 * Opens the pick list under `anchor`. `then` is what the page's own clicks get (js/teampage.js).
 * @param {HTMLElement} anchor
 * @param {Workspace} ws
 * @param {Parameters<typeof clickStart>[1]} then
 */
export function openPickList(anchor, ws, then) {
  const el = document.createElement('div');
  el.className = 'popover menu tm-add-pick';
  el.innerHTML = pickPanelHtml(ws);
  const list = () => /** @type {HTMLElement} */ (el.querySelector('.tm-pick-list'));
  // Only the list and the chips are drawn: the page itself stays, so the Add button the list hangs from stays too.
  const refill = () => {
    list().innerHTML = pickListHtml(ws);
    const main = anchor.closest(MAIN_SELECTOR);
    if (main) drawPickList(/** @type {HTMLElement} */ (main));
    placeAgain(el); // it grows upwards from the button as rows arrive
  };
  el.addEventListener('click', e => clickStart(targetOf(e), { ...then, redraw: refill }));
  el.addEventListener('input', e => inputStart(targetOf(e), refill));
  // Issues arrive after the list opens: it is drawn again then, in the same place.
  onPickListChanged(refill);
  // Below the Add button as its menu was, above it only when there's no room below.
  openPopover(el, anchor, { dynamic: true, side: SIDE.below, onClose: () => pickListClosed(refill) });
  /** @type {HTMLInputElement | null} */ (el.querySelector('input'))?.focus();
}
