// @ts-check
// A terminal's background tasks (backgroundtasks.js) as rows in the sidebar, under its subagents' (backgroundmark.js);
// and the parts the chip's list shares with them: a task's name, mark, time and Stop. A row, the task viewer and a
// task window name a task by its short title; the row's hover shows its whole name in bold above the command it runs,
// and the viewer says the same above the task's output (taskMetaHtml).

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

/**
 * The tasks the sidebar lists for a terminal: none with that turned off in Settings.
 * @param {Tab} tab
 * @returns {TaskView[]}
 */
export const tasksListed = tab => (state.settings.agents.tasksInSidebar === false ? [] : tab.shellTasks ?? []);

/**
 * A task's name: why the agent started it, else what it runs.
 * @param {TaskView} task
 */
export const nameOf = task => task.description || task.command || 'Background task';

/** The most a title is long: enough to tell tasks apart on a title bar. */
export const TITLE_MAX = 80;
const MORE = '…';

/**
 * A task's name in short, for a row or a title bar: its first line, cut at a word when long. A command may run over
 * many lines (a here-document), which is no title.
 * @param {TaskView} task
 */
export function titleOf(task) {
  const line = nameOf(task).split('\n').map(l => l.trim()).find(Boolean) ?? '';
  if (line.length <= TITLE_MAX) return line;
  const cut = line.slice(0, TITLE_MAX - MORE.length);
  const atWord = cut.lastIndexOf(' ');
  return (atWord > 0 ? cut.slice(0, atWord) : cut).trimEnd() + MORE;
}

/** @param {TaskView} task */
const exitOf = task => (task.state === TASK_STATE.failed ? `Exited with code ${task.exitCode}` : '');

/**
 * What the task viewer says of a task above its output, as the row's hover does: why the agent started it, the whole
 * command on all its lines, and a failed exit. Nothing for a task that has none of them.
 * @param {TaskView} task
 */
export function taskMetaHtml(task) {
  const parts = (task.description ? `<div class="task-why">${escapeHtml(task.description)}</div>` : '')
    + (task.command ? `<pre class="task-command">${escapeHtml(task.command)}</pre>` : '')
    + (exitOf(task) ? `<div class="task-exit">${escapeHtml(exitOf(task))}</div>` : '');
  return parts ? `<div class="task-meta">${parts}</div>` : '';
}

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
const hoverOf = task => [task.command === nameOf(task) ? '' : task.command, task.lastLine, exitOf(task)].filter(Boolean).join('\n');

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
 * A terminal's tasks in the sidebar, a row each, as subagents have.
 * @param {Tab} tab
 */
export function taskRowsHtml(tab) {
  /** @param {TaskView} task */
  const row = task => {
    const { attr, classes } = rowParts(tab, taskKey(task.id));
    return `<div class="sub-row task-row ${escapeHtml(task.state)}${classes}" data-tab="${escapeHtml(tab.id)}" ${attr}
      ${TIP_HEAD_ATTR}="${escapeHtml(nameOf(task))}" title="${escapeHtml(hoverOf(task))}">
      <span class="sub-icon">${ICON[task.state] ?? ''}</span><span class="sub-name"><b>${escapeHtml(titleOf(task))}</b></span>
      ${timeHtml(task)}${stopHtml(tab, task)}</div>`;
  };
  return tasksListed(tab).map(row).join('');
}
