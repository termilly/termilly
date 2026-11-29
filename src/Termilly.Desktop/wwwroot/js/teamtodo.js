// @ts-check
// Implement with a team (To do's Implement card, a GitHub issue's): the task's text is the run's goal, its folder the
// run's, and the run belongs to the task, so its plan shows there as steps, ticked as they land.

import { showToast, TOAST } from './toasts.js';
import { saveNow } from './store.js';
import { teams, startRun } from './teamstate.js';
import { openTeams } from './teamspanel.js';

/** The teams Implement offers, by name. */
export const teamChoices = () => teams.list.map(t => ({ id: t.id, name: t.name }));

/**
 * Starts a team run on a To do task, then shows it in the Teams window.
 * @param {{ team: string, task: TodoTask, owner: string, folder: string | null | undefined, server?: string | null }} start
 */
export async function implementWithTeam({ team, task, owner, folder, server }) {
  if (server) return showToast({ text: 'Teams work on this computer only for now', state: TOAST.failed });
  if (!folder) return showToast({ text: 'This list has no folder to work in', state: TOAST.failed });
  const goal = task.details?.trim() ? `${task.text}\n${task.details.trim()}` : task.text;
  saveNow(); // the host keeps To do lists: it needs this task before the plan comes
  try {
    const run = await startRun({ teamId: team, goal, folder, todoTask: task.id, todoOwner: owner });
    openTeams({ run });
  } catch (e) {
    showToast({ text: `Not started: ${/** @type {Error} */ (e).message}`, state: TOAST.failed });
  }
}
