// @ts-check
// A workspace's layer: the element its terminals' panes are in (js/panes.js makes them). Every workspace stays laid
// out and only the one in front shows, so what's drawn in the others can wait until they do.

import { WORKSPACE_ID } from './dom.js';

/** The class of a workspace's layer, which holds its terminals' panes (out of sight while a page covers it). */
export const WS_LAYER = 'ws-layer';
/** The class of the one in front. */
export const ACTIVE_LAYER = 'active';

/**
 * Whether an element is in a workspace that isn't in front. Not in one lent to a team run's page, which shows there.
 * @param {Element} el
 */
export function inHiddenWorkspace(el) {
  const layer = el.closest(`.${WS_LAYER}`);
  return !!layer && !layer.classList.contains(ACTIVE_LAYER) && layer.parentElement?.id === WORKSPACE_ID;
}
