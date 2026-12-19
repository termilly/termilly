// @ts-check
// What works in the background of a terminal, on its row in the sidebar (research/mockups/agents-mark, C): one mark
// before its worktree's for its subagents (subagents.js) and background tasks (taskrows.js), with how many and a
// chevron; a click unfolds a row for each under the terminal. Folded, its colour says that one needs you or failed.

import { state } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { TASK_STATE } from './constants.js';
import { subagentsListed, subagentRowsHtml, ROW_STATE } from './subagents.js';
import { tasksListed, taskRowsHtml } from './taskrows.js';

/** The mark, and whose it is. */
export const BACKGROUND_MARK_ATTR = 'data-tasks-mark';

/** The mark's colours (css/sidebar.css); none once all have ended well. */
const LOOK = Object.freeze({ needsYou: 'needs', failed: 'failed', running: 'running' });

/** @param {number} count @param {string} word */
const counted = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * How many of a kind run, or that they have ended.
 * @param {number} all
 * @param {number} running
 * @param {string} word
 */
const runText = (all, running, word) => (running ? `${counted(running, word)} running` : `${counted(all, word)} ended`);

/**
 * The mark on a terminal's row while anything is listed for it.
 * @param {Tab} tab
 */
export function backgroundMarkHtml(tab) {
  const agents = subagentsListed(tab), tasks = tasksListed(tab);
  const count = agents.length + tasks.length;
  if (!count) return '';
  const running = { agents: agents.filter(a => a.state === ROW_STATE.running).length, tasks: tasks.filter(t => t.state === TASK_STATE.running).length };
  const needing = agents.filter(a => a.needsYou).length;
  const failed = tasks.filter(t => t.state === TASK_STATE.failed).length;
  const says = [
    agents.length ? `${runText(agents.length, running.agents, 'agent')}${needing ? `, ${needing} need${needing === 1 ? 's' : ''} you` : ''}` : '',
    tasks.length ? `${runText(tasks.length, running.tasks, 'background task')}${failed ? `, ${failed} failed` : ''}` : '',
  ].filter(Boolean).join('\n');
  const look = needing ? LOOK.needsYou : failed ? LOOK.failed : running.agents + running.tasks ? LOOK.running : '';
  return `<span class="tasks-mark${look ? ` ${look}` : ''}" ${BACKGROUND_MARK_ATTR}="${escapeHtml(tab.id)}" role="button" aria-expanded="${!!tab.tasksOpen}" title="${says}">`
    + `${ICONS.backgroundTasks}<span class="tasks-count">${count}</span><span class="tasks-chev">${ICONS.rowChevron}</span></span>`;
}

/**
 * The rows under a terminal once its mark was clicked: its subagents, then its background tasks.
 * @param {Tab} tab
 */
export function backgroundRowsHtml(tab) {
  const rows = tab.tasksOpen ? subagentRowsHtml(tab) + taskRowsHtml(tab) : '';
  return rows && `<div class="sub-rows">${rows}</div>`;
}

/**
 * A click on a terminal's mark lists what it counts, or folds it away; true when it was one.
 * @param {MouseEvent} e
 * @param {() => void} render draws the list again
 */
export function onBackgroundMarkClick(e, render) {
  const mark = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${BACKGROUND_MARK_ATTR}]`));
  const tab = mark ? state.tabs.get(mark.getAttribute(BACKGROUND_MARK_ATTR) ?? '') : undefined;
  if (!tab) return false;
  tab.tasksOpen = !tab.tasksOpen || undefined;
  render();
  return true;
}
