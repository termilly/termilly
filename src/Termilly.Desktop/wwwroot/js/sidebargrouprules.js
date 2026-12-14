// @ts-check
// The groups under the workspace list (after the last workspace and "Add a computer"): which there are, which show,
// which are folded. Rules only: their rows are js/sidebargrouprows.js, the list and the menu js/sidebargroups.js.

/** The groups, by what they list. */
export const GROUP = Object.freeze({ waiting: 'waiting', coming: 'coming', runs: 'runs', ports: 'ports', changes: 'changes', closed: 'closed' });
/** Their order, in the menu and under the list. */
export const GROUP_ORDER = Object.freeze([GROUP.waiting, GROUP.coming, GROUP.runs, GROUP.ports, GROUP.changes, GROUP.closed]);
/** @type {Readonly<Record<string, string>>} */
export const GROUP_TITLE = Object.freeze({
  [GROUP.waiting]: 'Waiting for you', [GROUP.coming]: 'Coming up', [GROUP.runs]: 'Team runs',
  [GROUP.ports]: 'Open ports', [GROUP.changes]: 'Not committed', [GROUP.closed]: 'Recently closed Agents',
});

/** Which groups show, which of them are folded to their heading, and whether one with nothing in it is left out. */
/** @typedef {{ shown: string[], folded: string[], hideEmpty: boolean }} SidebarGroups */

/** A new install: what needs you and the team runs, and only while there are any. @type {SidebarGroups} */
export const DEFAULT_GROUPS = Object.freeze({ shown: [GROUP.waiting, GROUP.runs], folded: [], hideEmpty: true });

/** @param {unknown} ids */
const known = ids => GROUP_ORDER.filter(id => Array.isArray(ids) && ids.includes(id));

/**
 * A saved choice, with groups that no longer exist left out.
 * @param {unknown} saved
 * @returns {SidebarGroups}
 */
export function cleanedGroups(saved) {
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_GROUPS, shown: [...DEFAULT_GROUPS.shown], folded: [] };
  const { shown, folded, hideEmpty } = /** @type {Partial<SidebarGroups>} */ (saved);
  return { shown: known(shown), folded: known(folded), hideEmpty: hideEmpty !== false };
}

/** @param {string[]} ids @param {string} id */
const toggled = (ids, id) => known(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);

/** A tick in the menu: the group shows, or no longer. @param {SidebarGroups} groups @param {string} id @returns {SidebarGroups} */
export const withShown = (groups, id) => ({ ...groups, shown: toggled(groups.shown, id) });

/** A click on a group's heading: folded, or open again. @param {SidebarGroups} groups @param {string} id @returns {SidebarGroups} */
export const withFolded = (groups, id) => ({ ...groups, folded: toggled(groups.folded, id) });

/** Whether every shown group is folded (Fold all is ticked). @param {SidebarGroups} groups */
export const allFolded = groups => groups.shown.length > 0 && groups.shown.every(id => groups.folded.includes(id));

/** Fold all: every shown group folds; with all folded, they open. @param {SidebarGroups} groups @returns {SidebarGroups} */
export const withAllFolded = groups => ({ ...groups, folded: allFolded(groups) ? [] : [...groups.shown] });

/**
 * The groups to draw, in order, each with how many rows it has and whether they show.
 * @param {SidebarGroups} groups
 * @param {(id: string) => number} count
 */
export const groupsToDraw = (groups, count) => known(groups.shown)
  .map(id => ({ id, count: count(id), open: !groups.folded.includes(id) }))
  .filter(g => g.count > 0 || !groups.hideEmpty);
