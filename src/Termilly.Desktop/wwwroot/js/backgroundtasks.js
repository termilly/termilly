// @ts-check
// An agent's background tasks (Features/BackgroundTasks.cs): the commands it started in the background, a Codex
// review, a test run, a server. Its spinner stays while any runs and its "done" waits for them (store.js). They show
// behind a mark on its terminal's row in the sidebar, and as a chip in its bar that opens the task viewer (taskviewer.js);
// Settings › Terminal turns either off. The rows are taskrows.js.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, activityChanged, runningTasks, runningAgents, counted, COUNTED, backgroundEnded, on, emit, EVENTS } from './store.js';
import { STOP_ATTR, STOP_TAB_ATTR } from './taskrows.js';

const barShown = () => state.settings.agents.tasksInBar !== false;

/**
 * The chip in a terminal's bar while its tasks run (header.js): their count, and a click opens the task viewer.
 * @param {Tab} tab
 * @param {HTMLElement} chip
 */
export function showTaskChip(tab, chip) {
  const agents = barShown() ? runningAgents(tab) : 0, tasks = barShown() ? runningTasks(tab) : 0;
  const says = [agents ? counted(agents, COUNTED.agent) : '', tasks ? counted(tasks, COUNTED.task) : ''].filter(Boolean).join(' · ');
  chip.hidden = !says;
  if (says) chip.innerHTML = `<span class="sub-spin"></span>${says}`;
}

/**
 * Stops a running task: its process ends, and its output file then says so.
 * @param {string} tabId
 * @param {string} taskId
 */
export const stopTask = (tabId, taskId) => send(PAGE.agentTaskStop, { id: tabId, task: taskId });

// Stop in the sidebar's rows: before the row's own click (which focuses the terminal and shows the task).
document.addEventListener('click', e => {
  const target = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest?.(`[${STOP_ATTR}]`));
  if (!target) return;
  e.stopPropagation();
  e.preventDefault();
  stopTask(/** @type {string} */ (target.getAttribute(STOP_TAB_ATTR)), /** @type {string} */ (target.getAttribute(STOP_ATTR)));
}, true);

// The host's list for a terminal, whenever it changes: once none runs, a held "done" comes through (also when the
// last one went because its output never showed up). Not when they went with their agent or shell (gone).
onHost(HOST.agentTasks, m => {
  const tab = state.tabs.get(m.id);
  if (!tab) return;
  const before = runningTasks(tab);
  tab.shellTasks = /** @type {TaskView[]} */ (m.tasks ?? []);
  activityChanged(tab, true);
  // Only a new count, not each line a task says; before the held "done", so who waits for the tasks knows they ended.
  if (runningTasks(tab) !== before) emit(EVENTS.tasks, tab);
  if (!m.gone && !runningTasks(tab)) backgroundEnded(tab);
});

on(EVENTS.tabClosed, tab => { if (tab) tab.shellTasks = []; });
