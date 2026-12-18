// @ts-check
// A workspace's layer: the element its terminals' panes are in (js/panes.js makes them). Every workspace stays laid
// out and only the one in front shows, so what's drawn in the others can wait until they do. Going to another one,
// the new one slides in from the side of the list it's on while the one left fades away (css/panes.css).

import { WORKSPACE_ID } from './dom.js';

/** The class of a workspace's layer, which holds its terminals' panes (out of sight while a page covers it). */
export const WS_LAYER = 'ws-layer';
/** The class of the one in front. */
export const ACTIVE_LAYER = 'active';
/** The class of the one just left, while it fades away under the one coming in. */
export const LEAVING_LAYER = 'leaving';

/** Where the workspace coming in is in the list, from the one left: it slides in from there (a layer's data-from). */
export const FROM = Object.freeze({ below: 'below', above: 'above' });

/**
 * Which way a switch goes in the list of workspaces.
 * @param {string[]} order the workspaces' ids, as the list has them
 * @param {string} from the one left
 * @param {string} to the one coming in
 * @returns {string} a FROM, or '' when either isn't in the list (the first one shown, one just closed) or they're the same
 */
export function switchDirection(order, from, to) {
  const was = order.indexOf(from);
  const now = order.indexOf(to);
  if (was < 0 || now < 0 || was === now) return '';
  return now > was ? FROM.below : FROM.above;
}

/**
 * Puts a workspace's layer in front. With a direction, the one that was in front stays in sight while it fades away
 * (until its animation ends, see stopLeaving); a layer still fading from the switch before goes at once, so going
 * through several quickly never piles them up.
 * @param {Iterable<[string, HTMLElement]>} layers each workspace's id and layer
 * @param {string} id the workspace coming in
 * @param {string} direction a FROM, or '' to show it with nothing leaving
 */
export function bringToFront(layers, id, direction) {
  for (const [wsId, layer] of layers) {
    const coming = wsId === id;
    const wasInFront = layer.classList.contains(ACTIVE_LAYER);
    layer.classList.toggle(LEAVING_LAYER, !!direction && wasInFront && !coming);
    layer.classList.toggle(ACTIVE_LAYER, coming);
    if (direction && (coming || wasInFront)) layer.dataset.from = direction;
    else delete layer.dataset.from;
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
