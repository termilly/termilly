// @ts-check
// A subagent or background task in a window of its own (js/windows.js), opened from the task viewer or its list: its
// name, kind, time and Stop on the window's title bar, and what the viewer would show of it under that. Closing the
// window puts it back in the viewer's list (it's only no longer marked as in a window); what the viewer shows stays.

import { detach, closeWindow, focusWindow, isDetached } from './windows.js';
import { on, activityChanged, EVENTS } from './store.js';
import { patchHtml } from './patchdom.js';
import { escapeHtml, ICONS } from './ui.js';
import { taskItem, KIND_LABEL, TASK_KIND } from './tasklist.js';
import { mountTaskBody } from './taskbody.js';
import { stopTask } from './backgroundtasks.js';
import { clock } from './subagents.js';
import { TASK_STATE } from './constants.js';
import { SECOND_MS } from './util.js';

/** What a window's key starts with (its name, as the hosts know it, follows from it). */
const WINDOW_PREFIX = 'task-';
/** A task's Stop, on the viewer's bar and a window's title bar. */
export const STOP_BUTTON = '.task-stop-btn';
/** The size a task window opens at the first time. */
const FIRST_WIDTH_PX = 640;
const FIRST_HEIGHT_PX = 420;

/**
 * An open task window: its terminal, item key, element, body, and the timer that ticks its time.
 * @typedef {{ tab: Tab, key: string, el: HTMLElement, head: HTMLElement, body: import('./taskbody.js').TaskBody | null, tick: number }} TaskWindow
 */

/** By window key. @type {Map<string, TaskWindow>} */
const windows = new Map();

/**
 * The window's key: the terminal's and the item's, in what a window name may hold.
 * @param {Tab} tab
 * @param {string} key
 */
const windowKeyOf = (tab, key) => `${WINDOW_PREFIX}${tab.id}-${key}`.replace(/[^\w-]/g, '-');

/** The mark before a task's name: a spinner while it runs, then how it ended. @type {Record<string, string>} */
const MARK = { [TASK_STATE.running]: '<span class="sub-spin"></span>', [TASK_STATE.done]: '✓', [TASK_STATE.failed]: '✗' };

/**
 * A subagent's or task's mark, name, kind and time, as the viewer's bar and a window's title bar show them.
 * @param {import('./tasklist.js').TaskItem} item
 */
export const itemLabelHtml = item => `<span class="task-mark ${escapeHtml(item.state)}">${MARK[item.state] ?? '?'}</span>
  <span class="task-label">${escapeHtml(item.name)}</span><span class="task-kind">${KIND_LABEL[item.kind]}</span>
  <span class="task-time" data-started="${item.startedAt}" data-ended="${item.endedAt ?? ''}">${clock((item.endedAt ?? Date.now()) - item.startedAt)}</span>`;

/**
 * Whether a task can be stopped from here: a background task still running, not already stopping.
 * @param {import('./tasklist.js').TaskItem} item
 */
export const stoppable = item => item.kind === TASK_KIND.task && item.state === TASK_STATE.running && !item.task?.stopping;

/**
 * Its Stop, as the viewer's bar and a window's title bar have it.
 * @param {import('./tasklist.js').TaskItem} item
 */
export const stopButtonHtml = item => (stoppable(item)
  ? `<button class="pane-btn agent-stop-btn task-stop-btn" title="Stop" aria-label="Stop">${ICONS.stopSquare}</button>` : '');

/**
 * Stops the item's task.
 * @param {Tab} tab
 * @param {import('./tasklist.js').TaskItem} item
 */
export const stopItem = (tab, item) => { if (stoppable(item) && item.task) stopTask(tab.id, item.task.id); };

/**
 * Times that still run, in an element: brought up to now.
 * @param {ParentNode} root
 */
export function tickTimes(root) {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('.task-time[data-started]'))) {
    if (el.dataset.ended) continue;
    el.textContent = clock(Date.now() - Number(el.dataset.started));
  }
}

/**
 * Opens a subagent or task in a window of its own, or brings its window to the front. False when no window could be
 * opened (it then stays where it was).
 * @param {Tab} tab
 * @param {string} key
 */
export function openTaskWindow(tab, key) {
  const windowKey = windowKeyOf(tab, key);
  if (isDetached(windowKey)) return focusWindow(windowKey), true;
  const item = taskItem(tab, key);
  if (!item) return false;
  const el = document.createElement('div');
  el.className = 'task-window';
  const head = document.createElement('div');
  head.className = 'task-window-head';
  // Its own part of the title bar, drawn again as the item changes; the window adds its buttons after it.
  const own = document.createElement('div');
  own.className = 'task-window-own';
  head.append(own);
  const bodyEl = document.createElement('div');
  el.append(head, bodyEl);
  /** @type {TaskWindow} */
  const win = { tab, key, el, head: own, body: null, tick: 0 };
  drawHead(win, item);
  head.addEventListener('click', e => {
    if (!/** @type {HTMLElement} */ (e.target).closest(STOP_BUTTON)) return;
    const now = taskItem(tab, key);
    if (now) stopItem(tab, now);
  });
  const r = { x: Math.round(screenX + (innerWidth - FIRST_WIDTH_PX) / 2), y: Math.round(screenY + (innerHeight - FIRST_HEIGHT_PX) / 2) };
  const opened = detach(windowKey, {
    el, title: item.name, header: head, returnable: false, close: () => closeWindow(windowKey),
    firstPlace: { ...r, w: FIRST_WIDTH_PX, h: FIRST_HEIGHT_PX },
    onClosed: () => gone(windowKey),
  });
  if (!opened) return false;
  win.body = mountTaskBody(bodyEl, item);
  win.tick = window.setInterval(() => tickTimes(head), SECOND_MS);
  windows.set(windowKey, win);
  (tab.taskWindows ??= new Set()).add(key);
  activityChanged(tab, true);
  return true;
}

/**
 * @param {TaskWindow} win
 * @param {import('./tasklist.js').TaskItem} item
 */
function drawHead(win, item) {
  patchHtml(win.head, `<span class="task-window-title">${itemLabelHtml(item)}</span>${stopButtonHtml(item)}`);
}

/**
 * A window went (closed, or its terminal did): what it showed stops, and the item is back in the list only.
 * @param {string} windowKey
 */
function gone(windowKey) {
  const win = windows.get(windowKey);
  if (!win) return;
  windows.delete(windowKey);
  clearInterval(win.tick);
  win.body?.dispose();
  win.tab.taskWindows?.delete(win.key);
  activityChanged(win.tab, true);
}

// What a window shows follows its item; a cleared one keeps showing what it had.
on(EVENTS.tab, tab => {
  for (const win of windows.values()) {
    if (win.tab !== tab) continue;
    const item = taskItem(tab, win.key);
    if (!item) continue;
    drawHead(win, item);
    win.body?.update(item);
  }
});

// A terminal that closes takes its task windows with it.
on(EVENTS.tabClosed, tab => {
  for (const [windowKey, win] of [...windows]) {
    if (win.tab !== tab) continue;
    closeWindow(windowKey, { quiet: true });
    gone(windowKey);
  }
});

/**
 * Closes a subagent's or task's window: it's back in the viewer's list only.
 * @param {Tab} tab
 * @param {string} key
 */
export const closeTaskWindow = (tab, key) => closeWindow(windowKeyOf(tab, key));

/** Every task window, for a test: its terminal's id and item key. */
export const openTaskWindows = () => [...windows.values()].map(w => ({ tab: w.tab.id, key: w.key }));
