// @ts-check
// Implement with a team (To do's Implement card, a GitHub issue's): the task's text is the run's goal, its folder the
// run's, and the run belongs to the task, so its plan shows there as steps, ticked as they're accepted.

import { showToast, TOAST } from './toasts.js';
import { state, saveNow, emit, EVENTS } from './store.js';
import { teams, startRun } from './teamstate.js';
import { SECTION } from './settings/page.js';

/** The teams Implement offers, by name. */
export const teamChoices = () => teams.list.map(t => ({ id: t.id, name: t.name }));

/** Opens Settings, Teams, where teams are made and changed. */
export const manageTeams = () => emit(EVENTS.openSettings, SECTION.teams);

/**
 * Starts a team run on a To do task, in the workspace the task's list is in, then shows its page.
 * @param {{ team: string, task: TodoTask, owner: string, folder: string | null | undefined, server?: string | null }} start
 */
export async function implementWithTeam({ team, task, owner, folder, server }) {
  if (server) return showToast({ text: 'Teams work on this computer only for now', state: TOAST.failed });
  if (!folder) return showToast({ text: 'This list has no folder to work in', state: TOAST.failed });
  const goal = task.details?.trim() ? `${task.text}\n${task.details.trim()}` : task.text;
  saveNow(); // the host keeps To do lists: it needs this task before the plan comes
  try {
    const workspace = state.workspaces.find(w => w.id === owner)?.id ?? state.tabs.get(owner)?.wsId ?? state.activeId;
    const run = await startRun({ teamId: team, goal, folder, workspace, todoTask: task.id, todoOwner: owner });
    if (run) emit(EVENTS.openRun, run);
  } catch (e) {
    showToast({ text: `Not started: ${/** @type {Error} */ (e).message}`, state: TOAST.failed });
  }
}
