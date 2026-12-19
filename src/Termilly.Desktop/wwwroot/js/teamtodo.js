// @ts-check
// Implement with a team (To do's Implement card, a GitHub issue's): the task's text is the run's goal, its folder the
// run's, and the run belongs to the task, so its plan shows there as steps, ticked as they're accepted. Many tasks
// implemented with a team get a run each.

import { showToast, TOAST } from './toasts.js';
import { saveNow, emit, EVENTS } from './store.js';
import { teams, startRun, goalOfTask } from './teamstate.js';
import { goalFiles } from './todofiles.js';
import { membersInWords } from './teammembers.js';
import { workspaceOfOwner } from './teamstartentry.js';
import { SECTION } from './settings/page.js';

/**
 * The teams Implement offers: by name, with their members in words (js/teammembers.js), the short form at most `room`
 * characters with the name.
 * @param {number} [room]
 */
export const teamChoices = (room = Infinity) => teams.list.map(t => ({ id: t.id, name: t.name, members: membersInWords(t, room - t.name.length - 1) }));

/** Opens Settings, Teams, where teams are made and changed. */
export const manageTeams = () => emit(EVENTS.openSettings, SECTION.teams);

/**
 * Where a team run on To do tasks starts: the team, the list's owner (a workspace or terminal), its folder and SSH host.
 * @typedef {{ team: string, owner: string, folder: string | null | undefined, server?: string | null }} TeamPlace
 */

/**
 * Starts a team run on a To do task, in the workspace the task's list is in, then shows its page.
 * @param {TeamPlace & { task: TodoTask }} start
 */
export async function implementWithTeam(start) {
  const run = await startTeamRun(start);
  if (run) emit(EVENTS.openRun, run);
}

/**
 * Starts a team run on each of these tasks, one run each, each shown on the main window's run page as it starts (the
 * last one stays there; its own window is the user's pick). A place no team can work in says so once.
 * @param {TeamPlace & { tasks: readonly TodoTask[] }} start
 */
export async function implementAllWithTeam({ tasks, ...place }) {
  if (!tasks.length || !canStart(place)) return;
  for (const task of tasks) {
    const run = await startTeamRun({ ...place, task });
    if (run) emit(EVENTS.openRun, run);
  }
}

/**
 * Whether a team can work where a list is; if not, it says why.
 * @param {TeamPlace} place
 */
function canStart({ folder, server }) {
  if (server) showToast({ text: 'Teams work on this computer only for now', state: TOAST.failed });
  else if (!folder) showToast({ text: 'This list has no folder to work in', state: TOAST.failed });
  return !server && !!folder;
}

/**
 * Starts a team run on a To do task; its id, or null when it didn't start (saying why).
 * @param {TeamPlace & { task: TodoTask }} start
 * @returns {Promise<string | null>}
 */
async function startTeamRun({ team, task, owner, folder, server }) {
  if (!canStart({ team, owner, folder, server }) || !folder) return null;
  const goal = goalOfTask(task, goalFiles(task));
  saveNow(); // the host keeps To do lists: it needs this task before the plan comes
  try {
    const workspace = workspaceOfOwner(owner);
    return (await startRun({ teamId: team, goal, folder, workspace, todoTask: task.id, todoOwner: owner, todoTitle: task.text })) || null;
  } catch (e) {
    showToast({ text: `Not started: ${/** @type {Error} */ (e).message}`, state: TOAST.failed });
    return null;
  }
}
