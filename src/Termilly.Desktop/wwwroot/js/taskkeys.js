// @ts-check
// How a terminal's subagents and background tasks are named across the task viewer (js/taskviewer.js), its list
// (js/tasklist.js), task windows (js/taskwindow.js) and their sidebar rows: one key each, and the marks a row gets
// while the viewer shows it or it's in a window of its own.

import { escapeHtml } from './ui.js';

/** The attribute a sidebar row carries its key in: clicking the row shows it in the viewer. */
export const TASK_KEY_ATTR = 'data-task-key';

/** What a key starts with: a background task's, or a subagent's. */
const TASK_PREFIX = 'task:';
const SUBAGENT_PREFIX = 'agent:';

/** @param {string} id a background task's id (its tool use id) */
export const taskKey = id => TASK_PREFIX + id;
/** @param {string} id a subagent's id */
export const subagentKey = id => SUBAGENT_PREFIX + id;
/** @param {string} key */
export const isSubagentKey = key => key.startsWith(SUBAGENT_PREFIX);

/** A row's classes while the viewer shows it, and while it's in a window of its own (agents.css). */
const SHOWN_CLASS = 'shown';
const IN_WINDOW_CLASS = 'in-window';

/**
 * A sidebar row's key attribute and its marks as classes (each with a leading space).
 * @param {Tab} tab
 * @param {string} key
 */
export const rowParts = (tab, key) => ({
  attr: `${TASK_KEY_ATTR}="${escapeHtml(key)}"`,
  classes: `${tab.taskShown?.has(key) ? ` ${SHOWN_CLASS}` : ''}${tab.taskWindows?.has(key) ? ` ${IN_WINDOW_CLASS}` : ''}`,
});
