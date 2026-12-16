// @ts-check
// A prompt sent to an agent that names an open To do task (as {{todo}} fills it in) puts that task In progress for the
// agent's terminal, as Implement does. The prompt asks the agent to call finish_task, which puts it in Review for the user
// to accept; closing the terminal first puts it back to Open (todo.js releaseClosed).

import { HOOK_EVENT } from './constants.js';
import { tasksNamed } from './snippetknown.js';
import { findTask, setStatus } from './todo.js';
import { statusOf, TASK_STATUS } from './todolist.js';
import { runHoldingTask } from './todolock.js';
import { teams } from './teamstate.js';

/**
 * Puts the open tasks a prompt names In progress for the terminal it was sent to. One already in progress, in Review,
 * done or held by a team run is left as it is.
 * @param {Tab} tab
 * @param {string} prompt
 */
export function startPromptTasks(tab, prompt) {
  for (const id of tasksNamed(prompt)) {
    const found = findTask(id);
    if (!found || statusOf(found.task) !== TASK_STATUS.open || runHoldingTask(teams.runs, found.task)) continue;
    setStatus(found.ref, id, TASK_STATUS.progress, { terminal: tab.id });
  }
}

/**
 * An agent's report (main.js): a prompt typed straight into its terminal starts its tasks too.
 * @param {Tab} tab
 * @param {{ event?: string, prompt?: string | null }} m
 */
export function promptReport(tab, m) {
  if (m.event === HOOK_EVENT.userPromptSubmit && m.prompt) startPromptTasks(tab, m.prompt);
}
