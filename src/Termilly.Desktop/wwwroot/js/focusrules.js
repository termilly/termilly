// @ts-check
// Where Alt+arrows take the focus: the nearest place (a terminal, a panel) on that side of the one it's in, then the
// nearest window.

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

/** How much a window off to the side counts against one straight ahead. */
const ASIDE_WEIGHT = 2;

/** @param {Box} box */
const centreOf = ({ left, top, right, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2 });

/**
 * The nearest window on that side, by their middles: windows lie over each other, so being beside can't be asked. Those
 * right over each other (all maximized on a screen) are as if side by side in their order. Null when there's none.
 * @template {{ box: Box }} T
 * @param {T} from
 * @param {T[]} windows all of them, `from` too
 * @param {string} direction
 * @returns {T | null}
 */
export function windowOn(from, windows, direction) {
  const start = centreOf(from.box);
  const place = windows.indexOf(from);
  const across = direction === DIRECTION.left || direction === DIRECTION.right;
  const sign = direction === DIRECTION.right || direction === DIRECTION.down ? 1 : -1;
  const reached = windows.map((to, i) => {
    const { x, y } = centreOf(to.box);
    const ahead = sign * (across ? x - start.x : y - start.y);
    const aside = Math.abs(across ? y - start.y : x - start.x);
    const over = Math.abs(ahead) <= TOUCHING_PX && aside <= TOUCHING_PX;
    // Over each other: the next in order first, before any window further on.
    if (over) return { to, there: sign * (i - place) > 0, distance: Math.abs(i - place) / windows.length };
    return { to, there: ahead > TOUCHING_PX, distance: ahead + ASIDE_WEIGHT * aside };
  }).filter(({ there }) => there);
  return reached.sort((a, b) => a.distance - b.distance)[0]?.to ?? null;
}

/** @type {Readonly<Record<string, string>>} */
const OPPOSITE = Object.freeze({ left: 'right', right: 'left', up: 'down', down: 'up' });

/**
 * The window at the other end, where going on past the last one comes round to; `from` itself when there's no other.
 * @template {{ box: Box }} T
 * @param {T} from
 * @param {T[]} windows
 * @param {string} direction
 */
export function farWindow(from, windows, direction) {
  let far = from;
  // Windows almost on each other can lead back to one already passed: it ends there.
  const passed = new Set([from]);
  for (let next = windowOn(far, windows, OPPOSITE[direction]); next && !passed.has(next); next = windowOn(far, windows, OPPOSITE[direction])) {
    far = next;
    passed.add(next);
  }
  return far;
}

/**
 * A line along the edge of `bounds` that going `direction` starts from once it comes round, as wide as `span`.
 * @param {Box} span
 * @param {Box} bounds
 * @param {string} direction
 * @returns {Box}
 */
export function edgeBox({ left, top, right, bottom }, bounds, direction) {
  if (direction === DIRECTION.right) return { left: bounds.left, right: bounds.left, top, bottom };
  if (direction === DIRECTION.left) return { left: bounds.right, right: bounds.right, top, bottom };
  if (direction === DIRECTION.down) return { left, right, top: bounds.top, bottom: bounds.top };
  return { left, right, top: bounds.bottom, bottom: bounds.bottom };
}
