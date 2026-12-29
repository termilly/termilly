// @ts-check
// The workspace a row of the sidebar's groups stands under when its group is grouped by workspace, and the names over
// them. Which groups are: js/sidebargrouprules.js.

import { state, wsById } from './store.js';
import { escapeHtml } from './ui.js';
import { runsInWorkspace, terminalsFor } from './scheduleterminal.js';
import { WHERE } from './schedulerules.js';
import { sectionsOf } from './sidebargrouprules.js';

/** @typedef {import('./sidebargrouprules.js').Place} Place */

/** A workspace's name over its rows: a right-click on it is the group's heading's. */
export const PLACE_HEAD = 'data-group-workspace';

/** @param {Workspace | null | undefined} ws @returns {Place | null} */
export const placeOfWorkspace = ws => (ws ? { id: ws.id, name: ws.name } : null);

/**
 * Where a closed terminal was: its workspace, by its name when that was made again, or only the name it had.
 * @param {import('./searchresults.js').HistoryEntry} entry
 * @returns {Place | null}
 */
export function placeOfClosed({ wsId, wsName }) {
  const ws = wsById(wsId) ?? state.workspaces.find(w => w.name === wsName);
  return placeOfWorkspace(ws) ?? (wsName ? { id: `closed:${wsName}`, name: wsName } : null);
}

/** Where a schedule runs: with more than one, its free terminal's workspace, or the one with the closest folder. @param {Schedule} schedule @returns {Place | null} */
export function placeOfSchedule(schedule) {
  const free = schedule.where === WHERE.terminal ? terminalsFor(schedule).find(tab => !tab.running) : null;
  const folderLength = (/** @type {Workspace} */ ws) => (schedule.where === WHERE.hidden ? ws.cwd?.length ?? 0 : 0);
  const [closest] = state.workspaces.filter(ws => runsInWorkspace(schedule, ws)).sort((a, b) => folderLength(b) - folderLength(a));
  return placeOfWorkspace(wsById(free?.wsId) ?? closest);
}

/**
 * Rows by workspace: those in none, then each workspace's name with its own under it.
 * @template {{ place?: Place | null }} T
 * @param {T[]} rows @param {(row: T) => string} rowHtml
 */
export function byWorkspaceHtml(rows, rowHtml) {
  const { loose, sections } = sectionsOf(rows);
  return loose.map(rowHtml).join('') + sections.map(s => `<div class="sg-place" ${PLACE_HEAD}>${escapeHtml(s.place.name)}</div>${s.rows.map(rowHtml).join('')}`).join('');
}
