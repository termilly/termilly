// @ts-check
// The To do task and GitHub issue lists the start page's Add menu opens in its own place (js/teamstart.js): a popover with
// a search box and the rows to tick, drawn again as rows are ticked and the search is typed.

import { openPopover, SIDE } from './popups.js';
import { targetOf } from './dom.js';
import { clickStart, inputStart, pickPanelHtml, pickListHtml, onPickListChanged } from './teamstart.js';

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
  const refill = () => { list().innerHTML = pickListHtml(ws); };
  el.addEventListener('click', e => clickStart(targetOf(e), { ...then, redraw: () => { then.redraw(); refill(); } }));
  el.addEventListener('input', e => inputStart(targetOf(e), () => { then.redraw(); refill(); }));
  // Issues arrive after the list opens: it is drawn again then, in the same place.
  onPickListChanged(refill);
  openPopover(el, anchor, { dynamic: true, side: SIDE.above, onClose: () => onPickListChanged(() => {}) });
  /** @type {HTMLInputElement | null} */ (el.querySelector('input'))?.focus();
}
