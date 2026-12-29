// @ts-check
// What a closed terminal's entry keeps of the agent it had: which terminal started it, and how it ended. The steps under
// it in Recently closed Agents (js/closedsteps.js) begin and end with them.

import { state, tabTitle } from './store.js';
import { AGENT_STATE } from './constants.js';
import { starterOf } from './focusviewrules.js';
import { KNOWS } from './nextpromptrules.js';
import { WORKER_STATE } from './workerrules.js';

/** How a closed agent ended. An entry without one just closed. */
export const ENDED = Object.freeze({ merged: 'merged', reported: 'reported', unchanged: 'unchanged' });

/**
 * The terminal that started one, by its name then. since: when its own conversation began, for one that was given a copy
 * of the starter's.
 * @typedef {{ id: string, name: string, since?: number }} StartedBy
 */

/**
 * Who started a terminal, or null. One reopened from Recently closed still has who did the first time.
 * @param {Tab} tab
 * @returns {StartedBy | null}
 */
export function startedByOf(tab) {
  const from = tab.startedFrom;
  if (from) return { id: from.parent, name: from.name, ...(from.knows === KNOWS.conversation ? { since: from.at } : {}) };
  const starter = state.tabs.get(starterOf(tab) ?? '');
  return starter ? { id: starter.id, name: tabTitle(starter) } : tab.startedBy ?? null;
}

/**
 * The terminals a closing one's agent has been: its own, and those it was before each reopening. What it started then
 * knows it by that one (startedByOf).
 * @param {Tab} tab
 */
export const terminalsOf = tab => [...(tab.wasTerminals ?? []), tab.id];

/**
 * The same of a closed one. An entry from before they were kept has one by its earlier output.
 * @param {{ terminals?: string[], earlier?: string | null }} entry
 */
export const keptTerminals = entry => entry.terminals ?? (entry.earlier ? [entry.earlier] : []);

/**
 * How a closing terminal's agent ended, or null when nothing says.
 * @param {Tab} tab
 * @param {import('./worktreedonerules.js').Work | null} work what its branch was last seen to hold
 */
export function endedAs(tab, work) {
  if (tab.worktree?.merged) return ENDED.merged;
  if (tab.worker?.state === WORKER_STATE.done && tab.worker.report) return ENDED.reported;
  // In the middle of a turn it may have changed files since.
  const unchanged = !!tab.worktree && !!work && !work.commits && !work.uncommitted && tab.agent?.state !== AGENT_STATE.working;
  return unchanged ? ENDED.unchanged : null;
}
