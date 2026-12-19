// @ts-check
// Where a title bar button group is kept (js/toolbar.js): the edge, the side of the search box on the top edge, and how
// far along. Two groups dock on their own, New terminal with the splits and the rest, so the same edge can hold both.

/** The window's edges (as js/dom.js names them). */
const TOP = 'top';
const EDGES = Object.freeze([TOP, 'left', 'right', 'bottom']);
/** Which side of the search box a group is on, on the top edge. */
export const BESIDE = Object.freeze({ left: 'left', right: 'right' });
/**
 * Where on an edge a group goes when the edge is picked from its menu: 0 at its start (left or top), 1 at its end.
 * @type {Readonly<Record<string, number>>}
 */
export const DEFAULT_AT = Object.freeze({ top: 1, left: 0, right: 0, bottom: 0.5 });
/** Where on the left of the search box it goes when that's picked from its menu: next to the app's name. */
export const LEFT_AT = 0;

/** New terminal with the two splits: the group's name in the saved places of groups besides the rest (store.js toolPlaces). */
export const TERMINAL_GROUP = 'terminal';

/**
 * Where every group starts on a new installation: in the title bar, left of the search box, from its start. A setup
 * from before keeps its own (right of the search box until moved).
 */
export const FRESH_PLACE = Object.freeze({ side: TOP, beside: BESIDE.left, at: LEFT_AT });

/**
 * A group as saved: the edge of the window it's docked on (top unless moved), and where along it, from 0 at its start
 * (left or top) to 1 at its end; on the top edge, which side of the search box (right unless moved).
 * @typedef {{ side?: string, at?: number, beside?: string }} ToolbarState
 */
/** @typedef {{ side: string, beside: string, at: number }} BarPlace */

/** @param {number} n */
export const fraction = n => Math.min(1, Math.max(0, n));

/**
 * The place a saved state names, with what's missing or broken made the default.
 * @param {ToolbarState | undefined} saved
 * @returns {BarPlace}
 */
export function placeOf(saved) {
  const side = saved?.side && EDGES.includes(saved.side) ? saved.side : TOP;
  const beside = saved?.beside === BESIDE.left ? BESIDE.left : BESIDE.right;
  const at = saved?.at;
  if (typeof at === 'number' && Number.isFinite(at)) return { side, beside, at: fraction(at) };
  return { side, beside, at: side === TOP && beside === BESIDE.left ? LEFT_AT : DEFAULT_AT[side] };
}

/**
 * A group's saved state, or for one that has none yet (settings from before it could move on its own) where the rest
 * are now, spelled out in full: saved like that, it's its own from then on, and moving the rest later leaves it.
 * @param {ToolbarState | undefined} own
 * @param {ToolbarState | undefined} rest
 * @returns {ToolbarState}
 */
export function seeded(own, rest) {
  if (own?.side) return own;
  const { side, beside, at } = placeOf(rest);
  return { side, beside, at };
}

/**
 * Where a group was before it took its buttons together: the first of their old places (as they moved alone) that names
 * an edge, in the given order, so differing old places settle the same way every time.
 * @param {Record<string, ToolbarState> | undefined} places
 * @param {readonly string[]} names
 * @returns {ToolbarState | undefined}
 */
export function formerPlace(places, names) {
  return names.map(name => places?.[name]).find(p => typeof p?.side === 'string' && EDGES.includes(p.side));
}

/**
 * Two places that are the same spot: the same edge, and on the top edge the same side of the search box.
 * @param {BarPlace} a
 * @param {BarPlace} b
 */
export const sameSpot = (a, b) => a.side === b.side && (a.side !== TOP || a.beside === b.beside);

/**
 * The order groups sharing a spot sit in, from the edge's start: by how far along they're kept, ties in their given
 * order. Sliding each by the same share of the free room then never puts one over another.
 * @template T
 * @param {readonly T[]} bars
 * @param {(bar: T) => number} atOf
 * @returns {T[]}
 */
export const inOrder = (bars, atOf) => bars.map((bar, i) => ({ bar, i }))
  .sort((a, b) => atOf(a.bar) - atOf(b.bar) || a.i - b.i)
  .map(x => x.bar);

/**
 * Where along its edge a dragged group goes, the pointer putting it at `at`, when another group on the same edge is
 * kept at `otherAt`. Ahead of it (`first`) it stays ahead up to its place, and goes behind it only once it's past it
 * by the other's length (`step`, in the same measure: a share of the room, or pixels); as much the other way round.
 * Between the two it's pressed against it, level with it, so it neither covers it nor jumps back and forth.
 * @param {number} at
 * @param {number} otherAt
 * @param {number} step
 * @param {boolean} first
 */
export function passing(at, otherAt, step, first) {
  if (first ? at <= otherAt : at >= otherAt) return at;
  const past = first ? at - step : at + step;
  return (first ? past > otherAt : past < otherAt) ? past : otherAt;
}

/**
 * Whether a group sits away from the one before it on its edge: the layout puts them end to end, so they're apart once
 * one is slid further than the other (px), past the pixel rounding can add.
 * @param {number} shift
 * @param {number} shiftBefore
 */
export const isApart = (shift, shiftBefore) => shift - shiftBefore > 1;

/**
 * The saved order of the groups, which settles ties: groups kept at the same place on one edge sit in it. Names it
 * doesn't know go; names it's missing (a new profile, older settings) follow in their given order.
 * @param {unknown} saved
 * @param {readonly string[]} names
 * @returns {string[]}
 */
export function sequenceOf(saved, names) {
  const kept = Array.isArray(saved) ? saved.filter((n, i) => names.includes(n) && saved.indexOf(n) === i) : [];
  return [...kept, ...names.filter(n => !kept.includes(n))];
}

/**
 * The order with one group taken out and put right beside another: after it, or before it.
 * @param {readonly string[]} order
 * @param {string} name
 * @param {string} other
 * @param {boolean} after
 * @returns {string[]}
 */
export function besideIn(order, name, other, after) {
  const rest = order.filter(n => n !== name);
  const i = rest.indexOf(other) + (after ? 1 : 0);
  return [...rest.slice(0, i), name, ...rest.slice(i)];
}

/**
 * The order with one group moved to its end: a group arriving at a place goes after those already there.
 * @param {readonly string[]} order
 * @param {string} name
 * @returns {string[]}
 */
export const lastIn = (order, name) => [...order.filter(n => n !== name), name];

/**
 * Where a group that's passed another is kept: on that one's far side, or level with it (where it's held to an end, or
 * there's no room to tell them apart), the saved order then putting it there.
 * @param {number} at
 * @param {number} otherAt
 * @param {boolean} toEnd
 */
export const pastAt = (at, otherAt, toEnd) => (toEnd ? Math.max(at, otherAt) : Math.min(at, otherAt));
