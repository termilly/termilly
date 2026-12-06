// @ts-check
// The task viewer: one per agent's terminal, beside it or below it (Settings › Terminal › Background tasks), showing one
// of its subagents or background tasks live. Clicking a row under the terminal in the sidebar, or the tasks chip in
// its bar, opens it. Its name opens the list of all of them (js/tasklist.js), running and finished, to show another,
// open one in a window of its own (js/taskwindow.js) or clear finished ones. Only the one shown follows its output.

import { state, on, activityChanged, EVENTS } from './store.js';
import { ICONS } from './ui.js';
import { patchHtml } from './patchdom.js';
import { openPopover, closePopover, isOpen } from './popups.js';
import { scheduleFit } from './terminals.js';
import { taskLists, taskItem, clearFinished, forgetTasks } from './tasklist.js';
import { mountTaskBody } from './taskbody.js';
import { openTaskWindow, itemLabelHtml, stopButtonHtml, stopItem, tickTimes, STOP_BUTTON } from './taskwindow.js';
import { listHtml } from './taskviewerlist.js';
import { SETTING_VALUES } from './constants.js';
import { SECOND_MS } from './util.js';

const { taskView: PLACE } = SETTING_VALUES;

/** The pane's class while it has a viewer, and its attribute saying where (panes.css lays it out by them). */
const PANE_CLASS = 'task-open';
const PLACE_ATTR = 'taskPlace';
/** How much of the pane the viewer takes at first, beside or below. */
const FIRST_SHARE_BESIDE = 0.45;
const FIRST_SHARE_BELOW = 0.4;
/** How much it takes, as the user last sized it; and the least and most. @type {Record<string, number>} */
const share = { [PLACE.beside]: FIRST_SHARE_BESIDE, [PLACE.below]: FIRST_SHARE_BELOW };
const MIN_SHARE = 0.15;
const MAX_SHARE = 0.85;
/** The pane's CSS variable for the viewer's size. */
const SIZE_VAR = '--task-size';
const PERCENT = 100;

/**
 * A terminal's viewer: its element, its bar and body, the key shown, what shows it, and its list while open.
 * @typedef {{ tab: Tab, el: HTMLElement, bar: HTMLElement, bodyEl: HTMLElement, key: string,
 *   body: import('./taskbody.js').TaskBody | null, list: HTMLElement | null }} Viewer
 */

/** By terminal id. @type {Map<string, Viewer>} */
const viewers = new Map();

const placeNow = () => (PLACE.all.includes(state.settings.agents.taskView) ? state.settings.agents.taskView : PLACE.default);

/**
 * What the viewer shows when opened without saying: the first running one, else the newest finished one.
 * @param {Tab} tab
 */
function firstKey(tab) {
  const { running, finished } = taskLists(tab);
  const shown = running.find(item => !tab.taskWindows?.has(item.key)) ?? finished.find(item => !tab.taskWindows?.has(item.key));
  return shown?.key ?? null;
}

/**
 * Opens the terminal's viewer on one of its subagents or tasks (by default the first running one). One already in a
 * window of its own: that window comes to the front instead.
 * @param {Tab} tab
 * @param {string} [key]
 */
export function openTaskViewer(tab, key) {
  if (!tab.view) return;
  if (key && tab.taskWindows?.has(key)) {
    openTaskWindow(tab, key);
    return;
  }
  const current = viewers.get(tab.id)?.key;
  const shown = key ?? (current && taskItem(tab, current) ? current : firstKey(tab));
  if (!shown) {
    // Every one is in a window of its own: the chip brings a running one's to the front.
    const inWindow = taskLists(tab).running.find(item => tab.taskWindows?.has(item.key));
    if (inWindow) openTaskWindow(tab, inWindow.key);
    return;
  }
  if (!taskItem(tab, shown)) return;
  const viewer = viewers.get(tab.id) ?? create(tab);
  show(viewer, shown);
}

/**
 * @param {Tab} tab
 * @returns {Viewer}
 */
function create(tab) {
  const el = document.createElement('div');
  el.className = 'task-viewer';
  el.innerHTML = '<div class="task-resize"></div><div class="task-bar"></div><div class="task-viewer-body"></div>';
  const viewer = /** @type {Viewer} */ ({
    tab, el, bar: el.querySelector('.task-bar'), bodyEl: el.querySelector('.task-viewer-body'), key: '', body: null, list: null,
  });
  const pane = /** @type {TabView} */ (tab.view).el;
  pane.append(el);
  pane.classList.add(PANE_CLASS);
  place(viewer);
  viewer.bar.addEventListener('click', e => onBarClick(viewer, /** @type {HTMLElement} */ (e.target)));
  wireResize(viewer);
  viewers.set(tab.id, viewer);
  scheduleFit();
  return viewer;
}

/**
 * Lays the viewer out beside or below, as Settings says, at the size last given.
 * @param {Viewer} viewer
 */
function place(viewer) {
  const pane = viewer.el.parentElement;
  if (!pane) return;
  const where = placeNow();
  pane.dataset[PLACE_ATTR] = where;
  pane.style.setProperty(SIZE_VAR, `${Math.round(share[where] * PERCENT)}%`);
}

/**
 * Shows one of the terminal's subagents or tasks.
 * @param {Viewer} viewer
 * @param {string} key
 */
function show(viewer, key) {
  const item = taskItem(viewer.tab, key);
  if (!item) return;
  if (viewer.key !== key || !viewer.body) {
    viewer.body?.dispose();
    viewer.bodyEl.replaceChildren();
    viewer.body = mountTaskBody(viewer.bodyEl, item);
    viewer.key = key;
  }
  viewer.tab.taskShown = key;
  drawBar(viewer);
  activityChanged(viewer.tab, true);
}

/**
 * The bar: what's shown (the list's button when there are others), Stop, Own window, Close.
 * @param {Viewer} viewer
 */
function drawBar(viewer) {
  const item = taskItem(viewer.tab, viewer.key);
  if (!item) return;
  const { running, finished } = taskLists(viewer.tab);
  const many = running.length + finished.length > 1;
  const count = running.length ? `<span class="task-count">${running.length}</span>` : '';
  const label = itemLabelHtml(item);
  patchHtml(viewer.bar, `${many
    ? `<button class="task-picker many" title="Show another">${label}${count}${ICONS.chevronDown}</button>`
    : `<span class="task-picker">${label}</span>`}
    <span class="task-actions">${stopButtonHtml(item)}<button class="pane-btn task-window-btn" title="Own window">${ICONS.detach}</button>
    <button class="pane-btn task-close-btn" title="Close">${ICONS.close}</button></span>`);
  if (viewer.list && isOpen(viewer.list)) patchHtml(viewer.list, listHtml(viewer.tab, viewer.key));
}

/**
 * @param {Viewer} viewer
 * @param {HTMLElement} target
 */
function onBarClick(viewer, target) {
  const item = taskItem(viewer.tab, viewer.key);
  if (target.closest('.task-close-btn')) return closeTaskViewer(viewer.tab);
  if (target.closest('.task-window-btn')) return toWindow(viewer, viewer.key);
  if (target.closest(STOP_BUTTON)) return item ? stopItem(viewer.tab, item) : undefined;
  const picker = /** @type {HTMLElement | null} */ (target.closest('.task-picker.many'));
  if (picker) openList(viewer, picker);
}

/**
 * Opens the list of the terminal's subagents and tasks from the bar's name.
 * @param {Viewer} viewer
 * @param {HTMLElement} anchor
 */
function openList(viewer, anchor) {
  const list = document.createElement('div');
  list.className = 'popover task-list';
  list.innerHTML = listHtml(viewer.tab, viewer.key);
  list.addEventListener('click', e => onListClick(viewer, /** @type {HTMLElement} */ (e.target)));
  viewer.list = list;
  openPopover(list, anchor, { dynamic: true, onClose: () => { viewer.list = null; } });
}

/**
 * @param {Viewer} viewer
 * @param {HTMLElement} target
 */
function onListClick(viewer, target) {
  const { tab } = viewer;
  if (target.closest('[data-clear-all]')) return cleared(viewer, () => clearFinished(tab));
  const line = /** @type {HTMLElement | null} */ (target.closest('[data-key]'));
  const key = line?.dataset.key;
  if (!key) return;
  if (target.closest('[data-clear]')) return cleared(viewer, () => clearFinished(tab, key));
  if (target.closest('[data-window]')) {
    if (viewer.list) closePopover(viewer.list);
    return key === viewer.key ? toWindow(viewer, key) : void openTaskWindow(tab, key);
  }
  if (viewer.list) closePopover(viewer.list);
  if (tab.taskWindows?.has(key)) return void openTaskWindow(tab, key);
  show(viewer, key);
}

/**
 * Finished ones were cleared: the one shown, if it went, gives way to another (or the viewer closes).
 * @param {Viewer} viewer
 * @param {() => void} clear
 */
function cleared(viewer, clear) {
  clear();
  if (!taskItem(viewer.tab, viewer.key)) {
    const next = firstKey(viewer.tab);
    if (!next) return closeTaskViewer(viewer.tab);
    show(viewer, next);
  }
  drawBar(viewer);
}

/**
 * Moves the one shown (or another) to a window of its own; the viewer then shows the next running one, or closes.
 * @param {Viewer} viewer
 * @param {string} key
 */
function toWindow(viewer, key) {
  if (!openTaskWindow(viewer.tab, key) || key !== viewer.key) return;
  const next = taskLists(viewer.tab).running.find(item => item.key !== key && !viewer.tab.taskWindows?.has(item.key));
  if (next) show(viewer, next.key);
  else closeTaskViewer(viewer.tab);
}

/**
 * Closes the terminal's viewer. What it showed runs on.
 * @param {Tab} tab
 */
export function closeTaskViewer(tab) {
  const viewer = viewers.get(tab.id);
  if (!viewer) return;
  viewers.delete(tab.id);
  if (viewer.list) closePopover(viewer.list);
  viewer.body?.dispose();
  const pane = viewer.el.parentElement;
  viewer.el.remove();
  pane?.classList.remove(PANE_CLASS);
  pane?.style.removeProperty(SIZE_VAR);
  if (pane) delete pane.dataset[PLACE_ATTR];
  tab.taskShown = null;
  activityChanged(tab, true);
  scheduleFit();
}

/**
 * Its edge toward the terminal sizes it, for every viewer from then on.
 * @param {Viewer} viewer
 */
function wireResize(viewer) {
  const handle = /** @type {HTMLElement} */ (viewer.el.querySelector('.task-resize'));
  handle.addEventListener('pointerdown', down => {
    const pane = viewer.el.parentElement;
    if (!pane) return;
    down.preventDefault();
    handle.setPointerCapture(down.pointerId);
    const where = placeNow();
    /** @param {PointerEvent} e */
    const move = e => {
      const r = pane.getBoundingClientRect();
      const taken = where === PLACE.beside ? (r.right - e.clientX) / r.width : (r.bottom - e.clientY) / r.height;
      share[where] = Math.min(MAX_SHARE, Math.max(MIN_SHARE, taken));
      place(viewer);
      scheduleFit();
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}

// The viewer follows its terminal's subagents and tasks: the bar's states and times, the list, the body.
on(EVENTS.tab, tab => {
  const viewer = tab && viewers.get(tab.id);
  if (!viewer) return;
  const item = taskItem(tab, viewer.key);
  if (item) {
    drawBar(viewer);
    viewer.body?.update(item);
    return;
  }
  // What it showed went without finishing (or was let go): the next one shows, or the viewer closes.
  const next = firstKey(tab);
  if (next) show(viewer, next);
  else closeTaskViewer(tab);
});

// Settings › Terminal › Background tasks › Show a task: open viewers move.
on(EVENTS.settings, () => {
  for (const viewer of viewers.values()) place(viewer);
  scheduleFit();
});

on(EVENTS.tabClosed, tab => {
  if (!tab) return;
  closeTaskViewer(tab);
  forgetTasks(tab);
});

// Running times tick in the bar and the list.
setInterval(() => {
  for (const viewer of viewers.values()) {
    tickTimes(viewer.bar);
    if (viewer.list) tickTimes(viewer.list);
  }
}, SECOND_MS);

/** The viewer of a terminal, for a test: the key shown and where it is, or null. @param {Tab} tab */
export const taskViewerOf = tab => {
  const viewer = viewers.get(tab.id);
  return viewer ? { key: viewer.key, place: placeNow() } : null;
};
