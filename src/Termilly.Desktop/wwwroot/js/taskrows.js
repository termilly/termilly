// @ts-check
// A terminal's background tasks (backgroundtasks.js) as rows under it in the sidebar, as subagents have, and the parts
// the chip's list shares with them: a task's name, mark, time and Stop. A row's hover shows the task's whole name in
// bold, as the row may cut it, above the command it runs.

import { state } from './store.js';
import { escapeHtml } from './ui.js';
import { TIP_HEAD_ATTR } from './dom.js';
import { clock } from './subagents.js';
import { TASK_STATE } from './constants.js';
import { taskKey, rowParts } from './taskkeys.js';

/** The marks a task's row starts with: a spinner while it runs, then how it ended. @type {Record<string, string>} */
export const ICON = { [TASK_STATE.running]: '<span class="sub-spin"></span>', [TASK_STATE.done]: '✓', [TASK_STATE.failed]: '✗' };
/** The Stop on a running task's row, and the terminal it belongs to (a delegated click, backgroundtasks.js). */
export const STOP_ATTR = 'data-task-stop';
export const STOP_TAB_ATTR = 'data-task-tab';

const sidebarShown = () => state.settings.agents.tasksInSidebar !== false;

/**
 * A task's name: why the agent started it, else what it runs.
 * @param {TaskView} task
 */
export const nameOf = task => task.description || task.command || 'Background task';

/**
 * How long it has run, or ran.
 * @param {TaskView} task
 */
const ranFor = task => clock((task.endedAt ?? Date.now()) - task.startedAt);

/**
 * What a task's hover says under its whole name (the tooltip's bold head): the command it runs, unless that is its
 * name, and its output's last line.
 * @param {TaskView} task
 */
const hoverOf = task => [task.command === nameOf(task) ? '' : task.command, task.lastLine,
  task.state === TASK_STATE.failed ? `Exited with code ${task.exitCode}` : ''].filter(Boolean).join('\n');

/** What a running task says after Stop: on its way to its end, or nothing found to end. */
const STOPPING_TEXT = 'Stopping…';
const STOP_FAILED_TEXT = "Couldn't stop";

/**
 * Its Stop, while it runs; while it stops, that it does instead (clicking again did nothing), and briefly after a Stop
 * that found nothing to end, that it couldn't.
 * @param {Tab} tab
 * @param {TaskView} task
 */
export const stopHtml = (tab, task) => {
  if (task.state !== TASK_STATE.running) return '';
  if (task.stopping) return `<span class="task-note">${STOPPING_TEXT}</span>`;
  const failed = task.stopFailed ? `<span class="task-note failed">${STOP_FAILED_TEXT}</span>` : '';
  return `${failed}<span class="task-stop" ${STOP_ATTR}="${escapeHtml(task.id)}" ${STOP_TAB_ATTR}="${escapeHtml(tab.id)}" title="Stop" role="button"></span>`;
};

/**
 * How long it has run: ticking while it runs (subagents.js ticks every .sub-time[data-since]).
 * @param {TaskView} task
 */
export const timeHtml = task => `<span class="sub-time" data-since="${task.state === TASK_STATE.running ? task.startedAt : ''}">${ranFor(task)}</span>`;

/**
 * The rows under a terminal in the sidebar, as subagents have.
 * @param {Tab} tab
 */
export function taskRowsHtml(tab) {
  const tasks = tab.shellTasks ?? [];
  if (!tasks.length || !sidebarShown()) return '';
  /** @param {TaskView} task */
  const row = task => {
    const { attr, classes } = rowParts(tab, taskKey(task.id));
    return `<div class="sub-row task-row ${escapeHtml(task.state)}${classes}" data-tab="${escapeHtml(tab.id)}" ${attr}
      ${TIP_HEAD_ATTR}="${escapeHtml(nameOf(task))}" title="${escapeHtml(hoverOf(task))}">
      <span class="sub-icon">${ICON[task.state] ?? ''}</span><span class="sub-name"><b>${escapeHtml(nameOf(task))}</b></span>
      ${timeHtml(task)}${stopHtml(tab, task)}</div>`;
  };
  return `<div class="sub-rows task-rows">${tasks.map(row).join('')}</div>`;
}
