// @ts-check
// Which place a held Quick bar button takes as it's dragged along its row (js/quickbardrag.js): the nearest one, but
// only once it's clearly nearer than the one it has, so a hand's tremble between two doesn't swap them to and fro.

/** A button's place or where a held one is: its left and top edge (px). @typedef {{ x: number, y: number }} Place */

/** How much nearer another place must be than the one the button has (px). */
const CLEARLY_NEARER_PX = 6;

/**
 * The nearest of some edges to where the button is held, or the one it has unless another is clearly nearer.
 * @param {number[]} edges
 * @param {number} current
 * @param {number} at
 */
function nearest(edges, current, at) {
  const best = edges.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
  return Math.abs(current - at) - Math.abs(best - at) > CLEARLY_NEARER_PX ? best : current;
}

/**
 * The place a held button takes, by its number among the row's places (a wrapped row's lines one after another): the
 * line it's on first, then along that line, so over a short last line's empty end it's that line's last.
 * @param {readonly Place[]} places
 * @param {number} current the one it has
 * @param {Place} at where it's held
 */
export function placeFor(places, current, at) {
  const has = places[current];
  const y = nearest(places.map(place => place.y), has.y, at.y);
  const line = places.filter(place => place.y === y).map(place => place.x);
  // On another line it has no place yet: the nearest one, whichever.
  const x = nearest(line, y === has.y ? has.x : Infinity, at.x);
  return places.findIndex(place => place.x === x && place.y === y);
}

/**
 * Where a held button shows: at the pointer, kept within the row's places.
 * @param {readonly Place[]} places
 * @param {Place} at
 * @returns {Place}
 */
export function within(places, at) {
  const keep = (/** @type {'x' | 'y'} */ axis) => {
    const all = places.map(place => place[axis]);
    return Math.min(Math.max(at[axis], Math.min(...all)), Math.max(...all));
  };
  return { x: keep('x'), y: keep('y') };
}
