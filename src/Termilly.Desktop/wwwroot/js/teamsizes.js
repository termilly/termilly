// @ts-check
// How high the parts of a team run's page can be: the Map, Tasks, the shown terminals and Activity. Only numbers here,
// no page. The heights you drag are saved once for all runs; a part without one has its usual height (the stylesheet's).

import { state, persist } from './store.js';

export const TEAM_PART = Object.freeze({ map: 'map', tasks: 'tasks', activity: 'activity', terminal: 'terminal' });

/** The least each part keeps, in px. */
export const TEAM_LEAST = Object.freeze({ map: 200, tasks: 110, activity: 90, terminal: 120 });

/** What the asks over the Map keep while they give the parts under them room, in px. */
const ASKS_LEAST = 110;
/**
 * What keeps a part in reach, however short the page: the Map's top cards with their eyes, a terminal's title bar and a
 * few lines, and an open Tasks or Activity its least, as a heading alone shows nothing of its list. Asks that give way
 * for these keep as much as the Map themselves.
 */
const REACH = Object.freeze({ map: 72, tasks: TEAM_LEAST.tasks, activity: TEAM_LEAST.activity, terminal: 72 });

/**
 * @typedef {'tasks' | 'activity'} SizedPart The parts with an edge to drag, and a fold.
 * @typedef {{ map: number, tasks: number, activity: number, terminal: number | null, mapLeast?: number }} PartHeights
 *   The parts' heights on the page now; terminal is null when none is shown. mapLeast: as PageRoom's.
 * @typedef {{ room: number, terminal: boolean, tasksOpen: boolean, activityOpen: boolean, mapLeast?: number }} PageRoom
 *   room is what the Map, the open Tasks and Activity and the terminals share: folded lines aren't part of it.
 *   mapLeast: what the view over them keeps, where that's more than the Map's least (the Line).
 */

/** @param {number} height @param {number} least */
const over = (height, least) => Math.max(0, height - least);

/** What the view over the parts keeps. @param {{ mapLeast?: number }} page */
const viewKeeps = page => page.mapLeast ?? TEAM_LEAST.map;

/**
 * The most a part can be dragged to: its height and what its neighbours have above their least. A terminal gives the
 * room when one is shown; without one Tasks takes the Map's, and Activity takes Tasks' (when open) and then the Map's.
 * @param {SizedPart} part
 * @param {PartHeights} now
 * @param {boolean} tasksOpen
 */
export function mostHeight(part, now, tasksOpen) {
  if (now.terminal !== null) return now[part] + over(now.terminal, TEAM_LEAST.terminal);
  const fromTasks = part === TEAM_PART.activity && tasksOpen ? over(now.tasks, TEAM_LEAST.tasks) : 0;
  return now[part] + fromTasks + over(now.map, viewKeeps(now));
}

/**
 * A height being dragged, kept between the part's least and its most; the least wins when there isn't even that.
 * @param {SizedPart} part
 * @param {number} height
 * @param {number} most
 */
export const heldHeight = (part, height, most) => Math.round(Math.max(TEAM_LEAST[part], Math.min(most, height)));

/**
 * The parts' heights after one is dragged to a height: what it grows by comes from the terminals when shown, else (for
 * Activity) from Tasks when open and then the Map, none going below its least. What it shrinks by goes to the terminals,
 * else to the Map.
 * @param {SizedPart} part
 * @param {number} height
 * @param {PartHeights} now
 * @param {boolean} tasksOpen
 * @returns {PartHeights}
 */
export function resizedHeights(part, height, now, tasksOpen) {
  const most = mostHeight(part, now, tasksOpen);
  const after = { ...now, [part]: Math.min(most, heldHeight(part, height, most)) };
  const taker = now.terminal !== null ? TEAM_PART.terminal : TEAM_PART.map;
  let delta = after[part] - now[part];
  if (delta <= 0) return { ...after, [taker]: (now[taker] ?? 0) - delta };
  const tasksGive = taker === TEAM_PART.map && part === TEAM_PART.activity && tasksOpen;
  for (const donor of tasksGive ? [TEAM_PART.tasks, taker] : [taker]) {
    const has = now[donor] ?? 0;
    const given = Math.min(delta, over(has, donor === TEAM_PART.map ? viewKeeps(now) : TEAM_LEAST[donor]));
    after[donor] = has - given;
    delta -= given;
  }
  return after;
}

/**
 * The least heights of the visible parts, in a room too small for all of them: the Map gives way first, then the
 * terminals; open Tasks and Activity keep theirs. None goes below what keeps it in reach: where even that doesn't fit,
 * the page scrolls.
 * @param {PageRoom} page
 */
function squeezedHeights(page) {
  let left = Math.max(0, page.room);
  /** @type {Partial<Record<keyof typeof TEAM_PART, number>>} */
  const heights = {};
  const visible = /** @type {const} */ ([[TEAM_PART.activity, page.activityOpen], [TEAM_PART.tasks, page.tasksOpen], [TEAM_PART.terminal, page.terminal], [TEAM_PART.map, true]]);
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
const reachOf = page => REACH.map + (page.terminal ? REACH.terminal : 0)
  + (page.tasksOpen ? REACH.tasks : 0) + (page.activityOpen ? REACH.activity : 0);

/** The least all the visible parts keep together. @param {Omit<PageRoom, 'room'>} page */
const leastRoom = page => viewKeeps(page) + (page.terminal ? TEAM_LEAST.terminal : 0)
  + (page.tasksOpen ? TEAM_LEAST.tasks : 0) + (page.activityOpen ? TEAM_LEAST.activity : 0);

/**
 * The most the asks over the Map can take: what the parts under them leave at their least.
 * @param {number} room the page's height without its fixed lines
 * @param {Omit<PageRoom, 'room'>} page
 */
export function mostAsks(room, page) {
  return Math.max(room - leastRoom(page), Math.min(ASKS_LEAST, Math.max(REACH.map, room - reachOf(page))));
}

/**
 * The heights to set in the room there is now. Normally those of the open parts with a saved height, Tasks served before
 * Activity; the rest are the stylesheet's. When even the least heights don't fit, every visible part's. The saved
 * heights stay as they are, so a larger window brings them back.
 * @param {{ tasks?: number, activity?: number }} wanted
 * @param {PageRoom} page
 * @returns {Partial<Record<keyof typeof TEAM_PART, number>>}
 */
export function fittedHeights(wanted, page) {
  const open = /** @type {SizedPart[]} */ ([page.tasksOpen && TEAM_PART.tasks, page.activityOpen && TEAM_PART.activity].filter(Boolean));
  const least = leastRoom(page);
  if (page.room < least) return squeezedHeights(page);
  let spare = page.room - least;
  /** @type {{ tasks?: number, activity?: number }} */
  const fitted = {};
  for (const part of open) {
    const height = wanted[part];
    if (height === undefined) continue;
    const extra = Math.min(spare, over(height, TEAM_LEAST[part]));
    spare -= extra;
    fitted[part] = Math.round(TEAM_LEAST[part] + extra);
  }
  return fitted;
}

/** The heights you dragged, for every run. @returns {{ tasks?: number, activity?: number }} */
export const savedSizes = () => state.teamSizes;

/**
 * Saves a drag: the heights of the parts it changed (one that gave room too, even from its usual height), so fitting
 * them again gives what's on the page. Without a terminal an open Tasks is saved with Activity: at its usual height it
 * would take the room that goes to the Map. An edge that couldn't move saves nothing: a small window's heights aren't
 * yours.
 * @param {PartHeights} before
 * @param {PartHeights} after from resizedHeights
 * @param {boolean} [tasksOpen]
 */
export function keepResize(before, after, tasksOpen = false) {
  for (const part of /** @type {const} */ ([TEAM_PART.tasks, TEAM_PART.activity])) {
    if (after[part] !== before[part]) state.teamSizes[part] = Math.round(after[part]);
  }
  if (tasksOpen && after.terminal === null && after.activity !== before.activity) state.teamSizes.tasks = Math.round(after.tasks);
  persist();
}

/** Back to the part's usual height. @param {SizedPart} part */
export function usualSize(part) {
  delete state.teamSizes[part];
  persist();
}
