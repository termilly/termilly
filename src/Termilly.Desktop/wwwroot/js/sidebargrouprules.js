// @ts-check
// The groups under the workspace list (after the last workspace and "Add a computer"): which there are, which show,
// which are folded, which list their rows by workspace. Rules only: their rows are js/sidebargrouprows.js, the list and the menu js/sidebargroups.js.

import { movedBefore } from './listorder.js';
import { isOwnId } from './owngrouprules.js';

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

/**
 * Which groups show, which of them are folded to their heading, whether one with nothing in it is left out, their order,
 * and which list their rows under their workspaces' names.
 * @typedef {{ shown: string[], folded: string[], hideEmpty: boolean, order: string[], byWorkspace: string[] }} SidebarGroups
 */
/** A workspace as a group names it: what tells it from others, and its name. @typedef {{ id: string, name: string }} Place */

/** A new install: what needs you, the team runs and the pull requests, and only while there are any. @type {SidebarGroups} */
export const DEFAULT_GROUPS = Object.freeze({ shown: [GROUP.waiting, GROUP.runs, GROUP.pulls], folded: [], hideEmpty: true, order: [...GROUP_ORDER], byWorkspace: [] });

/**
 * Every group once, in the order given: groups that no longer exist left out, any it misses (one new since) at the end.
 * The user's own groups in it (js/owngroups.js) stay.
 * @param {unknown} order
 * @returns {string[]}
 */
function cleanedOrder(order) {
  const kept = Array.isArray(order) ? [...new Set(order)].filter(id => GROUP_ORDER.includes(id) || isOwnId(id)) : [];
  return [...kept, ...GROUP_ORDER.filter(id => !kept.includes(id))];
}

/** The ids that are groups, in the order given. @param {unknown} ids @param {unknown} order */
const known = (ids, order) => cleanedOrder(order).filter(id => Array.isArray(ids) && ids.includes(id));

/**
 * A saved choice, with groups that no longer exist left out.
 * @param {unknown} saved
 * @param {readonly string[]} [own] the user's own groups there are; one the order misses goes last
 * @returns {SidebarGroups}
 */
export function cleanedGroups(saved, own = []) {
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_GROUPS, shown: [...DEFAULT_GROUPS.shown], folded: [], order: [...GROUP_ORDER, ...own], byWorkspace: [] };
  const { shown, folded, hideEmpty, order: savedOrder, byWorkspace } = /** @type {Partial<SidebarGroups>} */ (saved);
  const there = cleanedOrder(savedOrder).filter(id => !isOwnId(id) || own.includes(id));
  const order = [...there, ...own.filter(id => !there.includes(id))];
  return { shown: known(shown, order), folded: known(folded, order), hideEmpty: hideEmpty !== false, order, byWorkspace: known(byWorkspace, order) };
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

/** Group by workspace in a group's menu: its rows stand under their workspaces' names, or no longer. @param {SidebarGroups} groups @param {string} id @returns {SidebarGroups} */
export const withByWorkspace = (groups, id) => ({ ...groups, byWorkspace: toggled(groups, groups.byWorkspace, id) });

/** The shown groups whose rows have workspaces: the user's own have none. @param {SidebarGroups} groups */
const placed = groups => groups.shown.filter(id => !isOwnId(id));

/** Whether every shown group is grouped by workspace (Group all by workspace is ticked). @param {SidebarGroups} groups */
export const allByWorkspace = groups => placed(groups).length > 0 && placed(groups).every(id => groups.byWorkspace.includes(id));

/** Group all by workspace: every shown group; with all of them so, none. One that doesn't show stays as it is. @param {SidebarGroups} groups @returns {SidebarGroups} */
export function withAllByWorkspace(groups) {
  const others = groups.byWorkspace.filter(id => !groups.shown.includes(id));
  return { ...groups, byWorkspace: known(allByWorkspace(groups) ? others : [...others, ...placed(groups)], groups.order) };
}

/**
 * A group's rows by workspace: those in none, then each workspace with its own, in the order its first row comes.
 * @template {{ place?: Place | null }} T
 * @param {T[]} rows
 * @returns {{ loose: T[], sections: { place: Place, rows: T[] }[] }}
 */
export function sectionsOf(rows) {
  /** @type {T[]} */
  const loose = [];
  /** @type {Map<string, { place: Place, rows: T[] }>} */
  const sections = new Map();
  for (const row of rows) {
    if (!row.place) loose.push(row);
    else if (sections.has(row.place.id)) sections.get(row.place.id)?.rows.push(row);
    else sections.set(row.place.id, { place: row.place, rows: [row] });
  }
  return { loose, sections: [...sections.values()] };
}

/**
 * The groups to draw, in order, each with how many rows it has and whether they show. The user's own show empty too, as
 * they're filled there.
 * @param {SidebarGroups} groups
 * @param {(id: string) => number} count
 */
export const groupsToDraw = (groups, count) => known(groups.shown, groups.order)
  .map(id => ({ id, count: count(id), open: !groups.folded.includes(id) }))
  .filter(g => g.count > 0 || !groups.hideEmpty || isOwnId(g.id));
