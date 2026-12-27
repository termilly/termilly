// @ts-check
// A workspace's layer: the element its terminals' panes are in (js/panes.js makes them). Every workspace stays laid
// out and only the one in front shows, so what's drawn in the others can wait until they do. Going to another one,
// the new one grows into place while the one left fades away (css/panes.css).

import { WORKSPACE_ID } from './dom.js';

/** The class of a workspace's layer, which holds its terminals' panes (out of sight while a page covers it). */
export const WS_LAYER = 'ws-layer';
/** The class of the one in front. */
export const ACTIVE_LAYER = 'active';
/** The class of the one just left, while it fades away under the one coming in. */
export const LEAVING_LAYER = 'leaving';
/** The class of the terminals' area while a page covers the active workspace (js/panes.js setFront). */
export const PAGE_IN_FRONT = 'page-in-front';
/** The class of a pane laid out under another one: a tab group's or Focus's not on screen. */
export const TAB_HIDDEN = 'tab-hidden';
/** The class of the pane of Git, To do or a Notepad page in a workspace (js/workspacetools.js). */
export const TOOL_PANE = 'tool-pane';
/** The role of a strip of tabs over panes that share a place. */
export const TAB_LIST = 'tablist';

/**
 * Puts a workspace's layer in front. Animated, the one that was in front stays in sight while it fades away (until its
 * animation ends, see stopLeaving); a layer still fading from the switch before goes at once, so going through several
 * quickly never piles them up.
 * @param {Iterable<[string, HTMLElement]>} layers each workspace's id and layer
 * @param {string} id the workspace coming in
 * @param {boolean} animated false to show it with nothing leaving
 */
export function bringToFront(layers, id, animated) {
  for (const [wsId, layer] of layers) {
    const coming = wsId === id;
    layer.classList.toggle(LEAVING_LAYER, animated && !coming && layer.classList.contains(ACTIVE_LAYER));
    layer.classList.toggle(ACTIVE_LAYER, coming);
  }
}

/**
 * A layer that fades away is out of sight once its animation ends, or is called off.
 * @param {HTMLElement} container the element the layers are in
 */
export function stopLeaving(container) {
  /** @param {Event} e */
  const done = e => {
    const layer = /** @type {Element} */ (e.target);
    // Not an animation of something inside it: those events come up through the layer too.
    if (layer.parentElement === container) layer.classList.remove(LEAVING_LAYER);
  };
  container.addEventListener('animationend', done);
  container.addEventListener('animationcancel', done);
}

/**
 * Whether an element is in a workspace that isn't in front. Not in one lent to a team run's page, which shows there.
 * @param {Element} el
 */
export function inHiddenWorkspace(el) {
  const layer = el.closest(`.${WS_LAYER}`);
  return !!layer && !layer.classList.contains(ACTIVE_LAYER) && layer.parentElement?.id === WORKSPACE_ID;
}
