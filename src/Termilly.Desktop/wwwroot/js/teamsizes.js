// @ts-check
// How high the parts of a team run's page can be: the Map, Tasks, the shown terminals and Activity. Only numbers here,
// no page. The heights you drag are saved once for all runs; a part without one has its usual height (the stylesheet's).

import { state, persist } from './store.js';

export const TEAM_PART = Object.freeze({ map: 'map', tasks: 'tasks', activity: 'activity', terminal: 'terminal' });

/** The least each part keeps, in px. */
export const TEAM_LEAST = Object.freeze({ map: 200, tasks: 110, activity: 90, terminal: 120 });

/**
 * @typedef {'tasks' | 'activity'} SizedPart The parts with an edge to drag, and a fold.
 * @typedef {{ map: number, tasks: number, activity: number, terminal: number | null }} PartHeights
 *   The parts' heights on the page now; terminal is null when none is shown.
 * @typedef {{ room: number, terminal: boolean, tasksOpen: boolean, activityOpen: boolean }} PageRoom
 *   room is what the Map, the open Tasks and Activity and the terminals share: folded lines aren't part of it.
 */

/** @param {number} height @param {number} least */
const over = (height, least) => Math.max(0, height - least);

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
  return now[part] + fromTasks + over(now.map, TEAM_LEAST.map);
}

/**
 * A height being dragged, kept between the part's least and its most; the least wins when there isn't even that.
 * @param {SizedPart} part
 * @param {number} height
 * @param {number} most
 */
export const heldHeight = (part, height, most) => Math.round(Math.max(TEAM_LEAST[part], Math.min(most, height)));

/**
 * The saved heights as they fit in the room there is now, for the open parts that have one; the saved ones stay as they
 * are, so a larger window brings them back. Tasks gets its height before Activity does. When even the least heights
 * don't fit, the Map gives way first, then the terminals, then Tasks, and Activity last; nothing goes below 0.
 * @param {{ tasks?: number, activity?: number }} wanted
 * @param {PageRoom} page
 * @returns {{ tasks?: number, activity?: number }}
 */
export function fittedHeights(wanted, page) {
  const activityLeast = page.activityOpen ? Math.min(TEAM_LEAST.activity, Math.max(0, page.room)) : 0;
  const tasksLeast = page.tasksOpen ? Math.min(TEAM_LEAST.tasks, Math.max(0, page.room - activityLeast)) : 0;
  const others = TEAM_LEAST.map + (page.terminal ? TEAM_LEAST.terminal : 0);
  let spare = Math.max(0, page.room - activityLeast - tasksLeast - others);
  /** @type {{ tasks?: number, activity?: number }} */
  const fitted = {};
  for (const [part, open, least] of /** @type {const} */ ([[TEAM_PART.tasks, page.tasksOpen, tasksLeast], [TEAM_PART.activity, page.activityOpen, activityLeast]])) {
    const height = wanted[part];
    if (!open || height === undefined) continue;
    const extra = Math.min(spare, over(height, TEAM_LEAST[part]));
    spare -= extra;
    fitted[part] = Math.round(least + extra);
  }
  return fitted;
}

/** The heights you dragged, for every run. @returns {{ tasks?: number, activity?: number }} */
export const savedSizes = () => state.teamSizes;

/** @param {SizedPart} part @param {number} height */
export function keepSize(part, height) {
  state.teamSizes[part] = Math.round(height);
  persist();
}

/** Back to the part's usual height. @param {SizedPart} part */
export function usualSize(part) {
  delete state.teamSizes[part];
  persist();
}
