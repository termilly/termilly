// @ts-check
// The groups under the workspace list (after the last workspace and "Add a computer"): which there are, which show,
// which are folded. Rules only: their rows are js/sidebargrouprows.js, the list and the menu js/sidebargroups.js.

import { movedBefore } from './listorder.js';

/** The groups, by what they list. */
export const GROUP = Object.freeze({
  waiting: 'waiting', working: 'working', done: 'done', agents: 'agents', shells: 'shells', coming: 'coming', runs: 'runs', pulls: 'pulls', ports: 'ports', changes: 'changes', closed: 'closed', windows: 'windows',
});
/** Their order on a new install, in the menu and under the list; the user moves them by dragging a heading. */
export const GROUP_ORDER = Object.freeze([
  GROUP.waiting, GROUP.working, GROUP.done, GROUP.agents, GROUP.shells, GROUP.windows, GROUP.coming, GROUP.runs, GROUP.pulls, GROUP.ports, GROUP.changes, GROUP.closed,
]);
/** @type {Readonly<Record<string, string>>} */
export const GROUP_TITLE = Object.freeze({
  [GROUP.waiting]: 'Waiting for you', [GROUP.working]: 'Working', [GROUP.done]: 'Done', [GROUP.agents]: 'Agents', [GROUP.shells]: 'Shells', [GROUP.coming]: 'Coming up', [GROUP.runs]: 'Team runs', [GROUP.pulls]: 'Pull requests',
  [GROUP.ports]: 'Open ports', [GROUP.changes]: 'Not committed', [GROUP.closed]: 'Recently closed Agents', [GROUP.windows]: 'Windows',
});

/** Which groups show, which of them are folded to their heading, whether one with nothing in it is left out, and their order. */
/** @typedef {{ shown: string[], folded: string[], hideEmpty: boolean, order: string[] }} SidebarGroups */

/** A new install: what needs you, the team runs and the pull requests, and only while there are any. @type {SidebarGroups} */
export const DEFAULT_GROUPS = Object.freeze({ shown: [GROUP.waiting, GROUP.runs, GROUP.pulls], folded: [], hideEmpty: true, order: [...GROUP_ORDER] });

/**
 * Every group once, in the order given: groups that no longer exist left out, any it misses (one new since) at the end.
 * @param {unknown} order
 * @returns {string[]}
 */
function cleanedOrder(order) {
  const kept = Array.isArray(order) ? GROUP_ORDER.filter(id => order.includes(id)).sort((a, b) => order.indexOf(a) - order.indexOf(b)) : [];
  return [...kept, ...GROUP_ORDER.filter(id => !kept.includes(id))];
}

/** The ids that are groups, in the order given. @param {unknown} ids @param {unknown} order */
const known = (ids, order) => cleanedOrder(order).filter(id => Array.isArray(ids) && ids.includes(id));

/**
 * A saved choice, with groups that no longer exist left out.
 * @param {unknown} saved
 * @returns {SidebarGroups}
 */
export function cleanedGroups(saved) {
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_GROUPS, shown: [...DEFAULT_GROUPS.shown], folded: [], order: [...GROUP_ORDER] };
  const { shown, folded, hideEmpty, order } = /** @type {Partial<SidebarGroups>} */ (saved);
  return { shown: known(shown, order), folded: known(folded, order), hideEmpty: hideEmpty !== false, order: cleanedOrder(order) };
}

/** @param {SidebarGroups} groups @param {string[]} ids @param {string} id */
const toggled = (groups, ids, id) => known(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id], groups.order);

/** A tick in the menu: the group shows, or no longer. @param {SidebarGroups} groups @param {string} id @returns {SidebarGroups} */
export const withShown = (groups, id) => ({ ...groups, shown: toggled(groups, groups.shown, id) });

/** A click on a group's heading: folded, or open again. @param {SidebarGroups} groups @param {string} id @returns {SidebarGroups} */
export const withFolded = (groups, id) => ({ ...groups, folded: toggled(groups, groups.folded, id) });

/**
 * A heading dropped on another: the dragged group goes before that one, or last when there is none. The same groups
 * come back when nothing moves.
 * @param {SidebarGroups} groups @param {string} id @param {string | null} beforeId
 * @returns {SidebarGroups}
 */
export function withMoved(groups, id, beforeId) {
  const order = cleanedOrder(groups.order);
  const rest = movedBefore(order, id, beforeId);
  return rest === order ? groups : { ...groups, order: rest, shown: known(groups.shown, rest), folded: known(groups.folded, rest) };
}

/** Whether every shown group is folded (Fold all is ticked). @param {SidebarGroups} groups */
export const allFolded = groups => groups.shown.length > 0 && groups.shown.every(id => groups.folded.includes(id));

/** Fold all: every shown group folds; with all folded, they open. @param {SidebarGroups} groups @returns {SidebarGroups} */
export const withAllFolded = groups => ({ ...groups, folded: allFolded(groups) ? [] : [...groups.shown] });

/**
 * The groups to draw, in order, each with how many rows it has and whether they show.
 * @param {SidebarGroups} groups
 * @param {(id: string) => number} count
 */
export const groupsToDraw = (groups, count) => known(groups.shown, groups.order)
  .map(id => ({ id, count: count(id), open: !groups.folded.includes(id) }))
  .filter(g => g.count > 0 || !groups.hideEmpty);
