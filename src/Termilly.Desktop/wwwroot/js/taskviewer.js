// @ts-check
// The task viewer: one per agent's terminal, beside it or below it (Settings › Terminal › Background tasks), showing its
// subagents or background tasks live. Clicking a row under the terminal in the sidebar, or the tasks chip in its bar,
// opens it. A part's name opens the list of all of them (js/tasklist.js), running and finished, to show another there,
// split the part to show one beside or under it (js/taskparts.js), open one in a window of its own (js/taskwindow.js)
// or clear finished ones. Only the ones shown follow their output.

import { state, on, activityChanged, EVENTS } from './store.js';
import { ICONS } from './ui.js';
import { patchHtml } from './patchdom.js';
import { dragPointer } from './dom.js';
import { openPopover, closePopover, isOpen } from './popups.js';
import { scheduleFit } from './terminals.js';
import { taskLists, taskItem, clearFinished, forgetTasks } from './tasklist.js';
import { mountTaskBody } from './taskbody.js';
import { openTaskWindow, closeTaskWindow, itemLabelHtml, stopButtonHtml, stopItem, tickTimes, STOP_BUTTON } from './taskwindow.js';
import { listHtml } from './taskviewerlist.js';
import { newPart, partsOf, splitPart, removePart, SPLIT } from './taskparts.js';
import { SETTING_VALUES } from './constants.js';
import { SECOND_MS } from './util.js';

const { taskView: PLACE } = SETTING_VALUES;

/** The pane's class while it has a viewer, and its attribute saying where (taskviewer.css lays it out by them). */
const PANE_CLASS = 'task-open';
const PLACE_ATTR = 'taskPlace';
/** The part the sidebar and the chip show in, while the viewer is split. */
const ACTIVE_CLASS = 'active';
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

/** @typedef {import('./taskparts.js').Part} Part */
/**
 * A terminal's viewer: its element, its parts (one, or split), and the part the sidebar and the chip show in.
 * @typedef {{ tab: Tab, el: HTMLElement, root: import('./taskparts.js').PartNode, active: Part }} Viewer
 */

/** By terminal id. @type {Map<string, Viewer>} */
const viewers = new Map();

const placeNow = () => (PLACE.all.includes(state.settings.agents.taskView) ? state.settings.agents.taskView : PLACE.default);

/** @param {Viewer} viewer */
const shownKeys = viewer => new Set(partsOf(viewer.root).map(part => part.key));

/**
 * What a part shows when nothing says: the first running one not shown and not in a window, else (unless only running
 * ones will do) the newest such finished one.
 * @param {Tab} tab
 * @param {Set<string>} [shown]
 * @param {boolean} [runningOnly]
 */
function firstKey(tab, shown = new Set(), runningOnly = false) {
  const { running, finished } = taskLists(tab);
  /** @param {import('./tasklist.js').TaskItem} item */
  const free = item => !shown.has(item.key) && !tab.taskWindows?.has(item.key);
  return (running.find(free) ?? (runningOnly ? undefined : finished.find(free)))?.key ?? null;
}

/**
 * Opens the terminal's viewer on one of its subagents or tasks (by default the first running one), in the part last
 * used. One already in a window of its own: that window comes to the front instead; one already shown stays where it is.
 * @param {Tab} tab
 * @param {string} [key]
 */
export function openTaskViewer(tab, key) {
  if (!tab.view) return;
  if (key && tab.taskWindows?.has(key)) {
    openTaskWindow(tab, key);
    return;
  }
  const open = viewers.get(tab.id);
  if (open && (!key || shownKeys(open).has(key))) return;
  const shown = key ?? firstKey(tab);
  if (!shown) {
    // Every one is in a window of its own: the chip brings a running one's to the front.
    const inWindow = taskLists(tab).running.find(item => tab.taskWindows?.has(item.key));
    if (inWindow) openTaskWindow(tab, inWindow.key);
    return;
  }
  if (!taskItem(tab, shown)) return;
  const viewer = open ?? create(tab);
  show(viewer, viewer.active, shown);
}

/**
 * @param {Tab} tab
 * @returns {Viewer}
 */
function create(tab) {
  const el = document.createElement('div');
  el.className = 'task-viewer';
  el.innerHTML = '<div class="task-resize"></div>';
  const part = newPart();
  el.append(part.el);
  /** @type {Viewer} */
  const viewer = { tab, el, root: part, active: part };
  wirePart(viewer, part);
  const pane = /** @type {TabView} */ (tab.view).el;
  pane.append(el);
  pane.classList.add(PANE_CLASS);
  place(viewer);
  wireResize(viewer);
  viewers.set(tab.id, viewer);
  scheduleFit();
  return viewer;
}

/**
 * A part's bar answers its clicks; using a part makes it the one the sidebar and the chip show in.
 * @param {Viewer} viewer
 * @param {Part} part
 */
function wirePart(viewer, part) {
  part.bar.addEventListener('click', e => onBarClick(viewer, part, /** @type {HTMLElement} */ (e.target)));
  // By mouse or by keyboard.
  part.el.addEventListener('pointerdown', () => setActive(viewer, part));
  part.el.addEventListener('focusin', () => setActive(viewer, part));
}

/**
 * @param {Viewer} viewer
 * @param {Part} part
 */
function setActive(viewer, part) {
  viewer.active = part;
  const parts = partsOf(viewer.root);
  for (const each of parts) each.el.classList.toggle(ACTIVE_CLASS, each === part && parts.length > 1);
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
 * Shows one of the terminal's subagents or tasks in a part. Shown in another part already, it moves here.
 * @param {Viewer} viewer
 * @param {Part} part
 * @param {string} key
 */
function show(viewer, part, key) {
  const item = taskItem(viewer.tab, key);
  if (!item) return;
  const elsewhere = partsOf(viewer.root).find(other => other !== part && other.key === key);
  if (elsewhere) closePart(viewer, elsewhere);
  if (part.key !== key || !part.body) {
    part.body?.dispose();
    part.bodyEl.replaceChildren();
    part.body = mountTaskBody(part.bodyEl, item);
    part.key = key;
  }
  drawBar(viewer, part);
  marked(viewer);
}

/**
 * The sidebar marks the rows the viewer shows.
 * @param {Viewer} viewer
 */
function marked(viewer) {
  viewer.tab.taskShown = shownKeys(viewer);
  setActive(viewer, viewer.active);
  activityChanged(viewer.tab, true);
}

/**
 * A part's bar: what it shows (the list's button when there are others), Stop, Own window, Close.
 * @param {Viewer} viewer
 * @param {Part} part
 */
function drawBar(viewer, part) {
  const item = taskItem(viewer.tab, part.key);
  if (!item) return;
  const { running, finished } = taskLists(viewer.tab);
  const many = running.length + finished.length > 1;
  const count = running.length ? `<span class="task-count">${running.length}</span>` : '';
  const label = itemLabelHtml(item);
  patchHtml(part.bar, `${many
    ? `<button class="task-picker many" title="Show another">${label}${count}${ICONS.chevronDown}</button>`
    : `<span class="task-picker">${label}</span>`}
    <span class="task-actions">${stopButtonHtml(item)}<button class="pane-btn task-window-btn" title="Own window">${ICONS.detach}</button>
    <button class="pane-btn task-close-btn" title="Close">${ICONS.close}</button></span>`);
  if (part.list && isOpen(part.list)) patchHtml(part.list, listHtml(viewer.tab, part.key));
}

/**
 * @param {Viewer} viewer
 * @param {Part} part
 * @param {HTMLElement} target
 */
function onBarClick(viewer, part, target) {
  const item = taskItem(viewer.tab, part.key);
  if (target.closest('.task-close-btn')) return closePart(viewer, part);
  if (target.closest('.task-window-btn')) return toWindow(viewer, part.key);
  if (target.closest(STOP_BUTTON)) return item ? stopItem(viewer.tab, item) : undefined;
  const picker = /** @type {HTMLElement | null} */ (target.closest('.task-picker.many'));
  if (picker) openList(viewer, part, picker);
}

/**
 * Opens the list of the terminal's subagents and tasks from a part's name.
 * @param {Viewer} viewer
 * @param {Part} part
 * @param {HTMLElement} anchor
 */
function openList(viewer, part, anchor) {
  if (part.list) closePopover(part.list);
  const list = document.createElement('div');
  list.className = 'popover task-list';
  list.innerHTML = listHtml(viewer.tab, part.key);
  list.addEventListener('click', e => onListClick(viewer, part, /** @type {HTMLElement} */ (e.target)));
  part.list = list;
  openPopover(list, anchor, { dynamic: true, onClose: () => { if (part.list === list) part.list = null; } });
}

/**
 * @param {Viewer} viewer
 * @param {Part} part
 * @param {HTMLElement} target
 */
function onListClick(viewer, part, target) {
  const { tab } = viewer;
  // A part closed while its list was still open: the list answers no more.
  if (viewers.get(tab.id) !== viewer || !partsOf(viewer.root).includes(part)) return void (part.list && closePopover(part.list));
  setActive(viewer, part);
  if (target.closest('[data-clear-all]')) return cleared(viewer, () => clearFinished(tab));
  const line = /** @type {HTMLElement | null} */ (target.closest('[data-key]'));
  const key = line?.dataset.key;
  if (!key) return;
  if (target.closest('[data-clear]')) return cleared(viewer, () => clearFinished(tab, key));
  if (part.list) closePopover(part.list);
  if (target.closest('[data-window]')) return toWindow(viewer, key);
  const split = /** @type {HTMLElement | null} */ (target.closest('[data-split]'));
  if (split?.dataset.split) return splitInto(viewer, part, split.dataset.split, key);
  if (tab.taskWindows?.has(key)) return void openTaskWindow(tab, key);
  show(viewer, part, key);
}

/**
 * Halves a part, to show one beside it or under it. One in a window of its own comes back from it.
 * @param {Viewer} viewer
 * @param {Part} part
 * @param {string} dir one of SPLIT
 * @param {string} key
 */
function splitInto(viewer, part, dir, key) {
  if (key === part.key || !(/** @type {string[]} */ (Object.values(SPLIT))).includes(dir)) return;
  if (viewer.tab.taskWindows?.has(key)) closeTaskWindow(viewer.tab, key);
  const { added, root } = splitPart(viewer.root, part, dir);
  viewer.root = root;
  wirePart(viewer, added);
  viewer.active = added;
  show(viewer, added, key);
}

/**
 * A part gives way: it shows the next one free (running only, unless any will do), or it closes.
 * @param {Viewer} viewer
 * @param {Part} part
 * @param {boolean} runningOnly
 */
function giveWay(viewer, part, runningOnly) {
  const shown = shownKeys(viewer);
  shown.delete(part.key);
  const next = firstKey(viewer.tab, shown, runningOnly);
  if (next) show(viewer, part, next);
  else closePart(viewer, part);
}

/**
 * Finished ones were cleared: a part whose one went gives way.
 * @param {Viewer} viewer
 * @param {() => void} clear
 */
function cleared(viewer, clear) {
  clear();
  for (const part of partsOf(viewer.root)) {
    if (!viewers.has(viewer.tab.id)) return;
    if (taskItem(viewer.tab, part.key)) drawBar(viewer, part);
    else giveWay(viewer, part, false);
  }
}

/**
 * Moves one to a window of its own; a part that showed it shows the next running one, or closes.
 * @param {Viewer} viewer
 * @param {string} key
 */
function toWindow(viewer, key) {
  if (!openTaskWindow(viewer.tab, key)) return;
  const part = partsOf(viewer.root).find(each => each.key === key);
  if (part) giveWay(viewer, part, true);
}

/**
 * Closes a part: the other half takes its place. The last one closes the viewer. What it showed runs on.
 * @param {Viewer} viewer
 * @param {Part} part
 */
function closePart(viewer, part) {
  if (part.list) closePopover(part.list);
  part.body?.dispose();
  part.body = null;
  const root = removePart(viewer.root, part);
  if (!root) return closeTaskViewer(viewer.tab);
  viewer.root = root;
  if (viewer.active === part) viewer.active = partsOf(root)[0];
  marked(viewer);
}

/**
 * Closes the terminal's viewer. What it showed runs on.
 * @param {Tab} tab
 */
export function closeTaskViewer(tab) {
  const viewer = viewers.get(tab.id);
  if (!viewer) return;
  viewers.delete(tab.id);
  for (const part of partsOf(viewer.root)) {
    if (part.list) closePopover(part.list);
    part.body?.dispose();
  }
  const pane = viewer.el.parentElement;
  viewer.el.remove();
  pane?.classList.remove(PANE_CLASS);
  pane?.style.removeProperty(SIZE_VAR);
  if (pane) delete pane.dataset[PLACE_ATTR];
  tab.taskShown = new Set();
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
    const where = placeNow();
    dragPointer(handle, down, e => {
      const r = pane.getBoundingClientRect();
      const taken = where === PLACE.beside ? (r.right - e.clientX) / r.width : (r.bottom - e.clientY) / r.height;
      share[where] = Math.min(MAX_SHARE, Math.max(MIN_SHARE, taken));
      place(viewer);
      scheduleFit();
    });
  });
}

// The viewer follows its terminal's subagents and tasks: each part's bar, list and body. A part whose one went without
// finishing (or was let go) gives way.
on(EVENTS.tab, tab => {
  const viewer = tab && viewers.get(tab.id);
  if (!viewer) return;
  for (const part of partsOf(viewer.root)) {
    if (!viewers.has(tab.id)) return;
    const item = taskItem(tab, part.key);
    if (!item) {
      giveWay(viewer, part, false);
      continue;
    }
    drawBar(viewer, part);
    part.body?.update(item);
  }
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

// Running times tick in the bars and the lists.
setInterval(() => {
  for (const viewer of viewers.values()) {
    tickTimes(viewer.el);
    for (const part of partsOf(viewer.root)) if (part.list) tickTimes(part.list);
  }
}, SECOND_MS);

/** The viewer of a terminal, for a test: the keys shown in order, the part last used, and where it is; or null. @param {Tab} tab */
export const taskViewerOf = tab => {
  const viewer = viewers.get(tab.id);
  return viewer ? { keys: partsOf(viewer.root).map(part => part.key), active: viewer.active.key, place: placeNow() } : null;
};
