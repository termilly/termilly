// @ts-check
// How high the parts of a team run's page can be: the Map, the shown terminals, and the lists under them (Tasks
// and Activity, side by side, so one height). Only numbers here, no page. The height you drag is saved once for all
// runs; without one the lists have their usual height (the stylesheet's).

import { state, persist } from './store.js';

export const TEAM_PART = Object.freeze({ map: 'map', lists: 'lists', terminal: 'terminal' });

/** The least each part keeps, in px. */
export const TEAM_LEAST = Object.freeze({ map: 200, lists: 110, terminal: 120 });

/** What the asks over the Map keep while they give the parts under them room, in px. */
const ASKS_LEAST = 110;
/**
 * What keeps a part in reach, however short the page: the Map's top cards, a terminal's title bar and a
 * few lines, and the open lists their least, as a heading alone shows nothing of its list. Asks that give way
 * for these keep as much as the Map themselves.
 */
const REACH = Object.freeze({ map: 72, lists: TEAM_LEAST.lists, terminal: 72 });

/**
 * @typedef {{ map: number, lists: number, terminal: number | null, mapLeast?: number }} PartHeights
 *   The parts' heights on the page now; terminal is null when none is shown. mapLeast: as PageRoom's.
 * @typedef {{ room: number, terminal: boolean, listsOpen: boolean, mapLeast?: number }} PageRoom
 *   room is what the Map, the terminals and the open lists share: folded, the lists' line isn't part of it.
 *   listsOpen: Tasks or Activity is open.
 *   mapLeast: what the view over them keeps, where that's more than the Map's least (the Line).
 */

/** @param {number} height @param {number} least */
const over = (height, least) => Math.max(0, height - least);

/** What the view over the parts keeps. @param {{ mapLeast?: number }} page */
const viewKeeps = page => page.mapLeast ?? TEAM_LEAST.map;

/**
 * The most the lists can be dragged to: their height and what's over them, the terminals when shown, else the Map, has
 * above its least.
 * @param {PartHeights} now
 */
export const mostHeight = now => now.lists
  + (now.terminal === null ? over(now.map, viewKeeps(now)) : over(now.terminal, TEAM_LEAST.terminal));

/**
 * A height being dragged, kept between the lists' least and their most; the least wins when there isn't even that.
 * @param {number} height
 * @param {number} most
 */
export const heldHeight = (height, most) => Math.round(Math.max(TEAM_LEAST.lists, Math.min(most, height)));

/**
 * The parts' heights after the lists are dragged to a height: the terminals when shown, else the Map, give or get the
 * difference.
 * @param {number} height
 * @param {PartHeights} now
 * @returns {PartHeights}
 */
export function resizedHeights(height, now) {
  const most = mostHeight(now);
  const lists = Math.min(most, heldHeight(height, most));
  const other = now.terminal === null ? TEAM_PART.map : TEAM_PART.terminal;
  return { ...now, lists, [other]: (now[other] ?? 0) - (lists - now.lists) };
}

/**
 * The least heights of the visible parts, in a room too small for all of them: the Map gives way first, then the
 * terminals; the open lists keep theirs. None goes below what keeps it in reach: where even that doesn't fit,
 * the page scrolls.
 * @param {PageRoom} page
 */
function squeezedHeights(page) {
  let left = Math.max(0, page.room);
  /** @type {Partial<Record<keyof typeof TEAM_PART, number>>} */
  const heights = {};
  const visible = /** @type {const} */ ([[TEAM_PART.lists, page.listsOpen], [TEAM_PART.terminal, page.terminal], [TEAM_PART.map, true]]);
  let later = reachOf(page);
  for (const [part, shown] of visible) {
    if (!shown) continue;
    later -= REACH[part];
    heights[part] = Math.round(Math.min(Math.max(REACH[part], left - later), part === TEAM_PART.map ? viewKeeps(page) : TEAM_LEAST[part]));
    left -= heights[part];
  }
  return heights;
}

/** What keeps all the visible parts in reach together. @param {Omit<PageRoom, 'room'>} page */
const reachOf = page => REACH.map + (page.terminal ? REACH.terminal : 0) + (page.listsOpen ? REACH.lists : 0);

/** The least all the visible parts keep together. @param {Omit<PageRoom, 'room'>} page */
const leastRoom = page => viewKeeps(page) + (page.terminal ? TEAM_LEAST.terminal : 0) + (page.listsOpen ? TEAM_LEAST.lists : 0);

/**
 * The most the asks over the Map can take: what the parts under them leave at their least.
 * @param {number} room the page's height without its fixed lines
 * @param {Omit<PageRoom, 'room'>} page
 */
export function mostAsks(room, page) {
  return Math.max(room - leastRoom(page), Math.min(ASKS_LEAST, Math.max(REACH.map, room - reachOf(page))));
}

/**
 * The heights to set in the room there is now. Normally only the open lists', when one is saved; the rest are the
 * stylesheet's. When even the least heights don't fit, every visible part's. The saved height stays as it is, so a
 * larger window brings it back.
 * @param {{ lists?: number }} wanted
 * @param {PageRoom} page
 * @returns {Partial<Record<keyof typeof TEAM_PART, number>>}
 */
export function fittedHeights(wanted, page) {
  const least = leastRoom(page);
  if (page.room < least) return squeezedHeights(page);
  if (!page.listsOpen || wanted.lists === undefined) return {};
  return { lists: Math.round(TEAM_LEAST.lists + Math.min(page.room - least, over(wanted.lists, TEAM_LEAST.lists))) };
}

/** The height you dragged, for every run. @returns {{ lists?: number }} */
export const savedSizes = () => state.teamSizes;

/**
 * Saves a drag. An edge that couldn't move saves nothing: a small window's height isn't yours.
 * @param {PartHeights} before
 * @param {PartHeights} after from resizedHeights
 */
export function keepResize(before, after) {
  if (after.lists === before.lists) return;
  state.teamSizes.lists = after.lists;
  persist();
}

/** Back to the lists' usual height. */
export function usualSize() {
  delete state.teamSizes.lists;
  persist();
}
