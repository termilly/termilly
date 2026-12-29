// @ts-check
// The Agents group's rows (js/sidebargroups.js): what an agent started is listed under it, as in its workspace, with the
// same arrow that folds it (js/workerrows.js): folded in one place, it is in the other.

import { state, wsById } from './store.js';
import { tabBadgeHtml } from './ui.js';
import { GO } from './sidebargrouprows.js';
import { starterOf } from './focusviewrules.js';
import { isFocusView } from './workspaceview.js';
import { families } from './workerrules.js';
import { familyHtml } from './workerrows.js';

/** @typedef {import('./sidebargrouprows.js').GroupRow} GroupRow */
/** A row with those of the agents it started; tab: its terminal, none for a paired computer's. @typedef {{ row: GroupRow, tab?: Tab, started: Tab[], place?: GroupRow['place'] }} AgentFamily */
/** How a row stands among its family: under the one that started it, and the arrow at its end, if any. @typedef {{ child: boolean, fold: string }} Nested */

/**
 * The listed agent of the same workspace that started this one, itself or through a shell it opened. In Focus, one in a
 * window of its own stands for none, as in the workspace (js/focusviewrules.js startedFamilies).
 * @param {Tab} tab
 * @param {Set<string>} listed
 */
function listedStarter(tab, listed) {
  const inFocus = isFocusView(wsById(tab.wsId));
  const seen = new Set([tab.id]);
  let up = state.tabs.get(starterOf(tab) ?? '');
  while (up && up.wsId === tab.wsId && !seen.has(up.id) && !(inFocus && up.detached)) {
    if (listed.has(up.id)) return up.id;
    seen.add(up.id);
    up = state.tabs.get(starterOf(up) ?? '');
  }
  return null;
}

/**
 * The group's rows as families, in their order.
 * @param {GroupRow[]} rows
 * @returns {AgentFamily[]}
 */
export function agentFamilies(rows) {
  const here = new Map(rows.filter(r => r.go === GO.tab).map(r => [r.id, r]));
  const tabs = [...here.keys()].flatMap(id => state.tabs.get(id) ?? []);
  const listed = new Set(here.keys());
  const own = families(tabs, tab => listedStarter(tab, listed)).map(({ tab, workers }) => {
    const row = /** @type {GroupRow} */ (here.get(tab.id));
    return { row, tab, started: workers, place: row.place };
  });
  return [...own, ...rows.filter(r => r.go !== GO.tab).map(row => ({ row, started: [], place: row.place }))];
}

/**
 * A family's rows. Those under the first have badges of the size a workspace gives them, and are in its workspace, so
 * they don't say it again.
 * @param {AgentFamily} family
 * @param {GroupRow[]} rows the group's
 * @param {string} childBadge
 * @param {(row: GroupRow, nested?: Nested) => string} rowHtml
 */
export function agentFamilyHtml({ row, tab, started }, rows, childBadge, rowHtml) {
  if (!tab) return rowHtml(row);
  const rowOf = (/** @type {Tab} */ t) => /** @type {GroupRow} */ (rows.find(r => r.go === GO.tab && r.id === t.id));
  return familyHtml({ tab, workers: started }, (t, child, _folded, fold) =>
    rowHtml(child ? { ...rowOf(t), icon: tabBadgeHtml(t, childBadge), what: '' } : row, { child, fold }));
}
