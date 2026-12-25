// @ts-check
// Where Alt+arrows take the focus: the nearest place (a terminal, a panel) on that side of the one it's in.

/** Which way the focus moves (and which way a tab strip scrolls, js/panes.js). */
export const DIRECTION = Object.freeze({ left: 'left', right: 'right', up: 'up', down: 'down' });

/** How far two places next to each other may overlap, in pixels: the line joined panels share, and rounding. */
const TOUCHING_PX = 1;

/** @typedef {{ left: number, top: number, right: number, bottom: number }} Box */

/**
 * How far a place is on that side of another; Infinity when it isn't there.
 * @param {Box} from
 * @param {Box} to
 * @param {string} direction
 */
function distanceTo(from, to, direction) {
  const besideIt = to.top < from.bottom && to.bottom > from.top;
  const inLine = to.left < from.right && to.right > from.left;
  const gap = /** @type {Record<string, number>} */ ({
    [DIRECTION.left]: besideIt ? from.left - to.right : -Infinity,
    [DIRECTION.right]: besideIt ? to.left - from.right : -Infinity,
    [DIRECTION.up]: inLine ? from.top - to.bottom : -Infinity,
    [DIRECTION.down]: inLine ? to.top - from.bottom : -Infinity,
  })[direction] ?? -Infinity;
  return gap >= -TOUCHING_PX ? gap : Infinity;
}

/**
 * The nearest place on that side, the first of those as near; or null. Of places as near, a preferred one wins: coming
 * from a panel, the terminal last in use.
 * @template {{ box: Box, preferred?: boolean }} T
 * @param {Box} from
 * @param {T[]} places
 * @param {string} direction
 * @returns {T | null}
 */
export function nearestOn(from, places, direction) {
  /** @type {T | null} */
  let best = null;
  let bestDistance = Infinity;
  for (const place of places) {
    const distance = distanceTo(from, place.box, direction);
    const wins = place.preferred ? distance <= bestDistance + TOUCHING_PX : distance < bestDistance;
    if (distance === Infinity || !wins) continue;
    best = place;
    bestDistance = distance;
    if (place.preferred) bestDistance -= TOUCHING_PX;
  }
  return best;
}
