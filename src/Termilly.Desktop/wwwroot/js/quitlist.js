// @ts-check
// The list the quit question shows (js/quit.js): the terminals quitting would stop, under their workspace, each with
// what it does (working, waiting for you, or the command running) and a Show button that goes to it instead of
// quitting. Pure, so the tests can load it on its own.

import { escapeHtml } from './ui.js';

/** What a terminal that quitting would stop is doing. */
export const RUN_STATE = Object.freeze({ working: 'working', waits: 'waits', command: 'command' });

/** How each state reads on its row. */
/** @type {Readonly<Record<string, string>>} */
const STATE_WORDS = Object.freeze({ [RUN_STATE.working]: 'Working', [RUN_STATE.waits]: 'Waits for you' });

/**
 * A terminal quitting would stop.
 * @typedef {{ id: string, badge: string, name: string, workspace: string, state: string, command?: string }} QuitRow
 *   badge: its icon's HTML; name: its task name or its own; workspace: its workspace's name, empty for none
 */

/** @param {number} count */
export const quitLead = count => (count === 1 ? 'Quitting stops this terminal:' : `Quitting stops these ${count} terminals:`);

/** @param {QuitRow} row */
function whatHtml(row) {
  if (row.state === RUN_STATE.command) return `<span class="qt-what"><code>${escapeHtml(row.command ?? '')}</code></span>`;
  const waits = row.state === RUN_STATE.waits ? ' qt-waits' : '';
  return `<span class="qt-what${waits}">${STATE_WORDS[row.state] ?? ''}</span>`;
}

/** @param {QuitRow} row */
const rowHtml = row => `<li class="qt-row">${row.badge}<span class="qt-name">${escapeHtml(row.name)}</span>${whatHtml(row)}`
  + `<button class="btn small qt-show" data-show="${escapeHtml(row.id)}" data-no-enter>Show</button></li>`;

/**
 * The list, its rows under their workspace's name, the workspaces in the order they first come.
 * @param {QuitRow[]} rows
 */
export function quitListHtml(rows) {
  // Not Map.groupBy: older macOS and Linux web views lack it.
  /** @type {Map<string, QuitRow[]>} */
  const groups = new Map();
  for (const row of rows) groups.set(row.workspace, [...(groups.get(row.workspace) ?? []), row]);
  const html = [...groups].map(([workspace, inIt]) => (workspace ? `<li class="qt-group">${escapeHtml(workspace)}</li>` : '')
    + inIt.map(rowHtml).join('')).join('');
  return `<ul class="qt-list">${html}</ul>`;
}
