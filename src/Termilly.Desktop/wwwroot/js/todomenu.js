// @ts-check
// Picking a To do list from a menu: the workspace in front's lists first, then each other workspace's in a submenu. To do's
// own Move to uses it (js/todopanel.js), and so does Add to To do list in the right-click menus of a terminal's selection
// (js/actions.js) and the Notepad (js/notepad.js): the text becomes tasks as a note's lines do (js/todolist.js
// tasksFromNote), on top of the list picked, and a toast offers to show them there. A terminal's selection can also go along
// with one task as it is, as a file: New task from this, and Add to a task.

import { state, wsById, tabsOf, tabTitle } from './store.js';
import { SEPARATOR } from './popups.js';
import { showToast, TOAST, SHOW } from './toasts.js';
import { ICONS, tabBadgeHtml, cssColor } from './ui.js';
import { addTasks, openTodo, listOf, sameList, workspaceList, terminalList } from './todo.js';
import { tasksFromNote } from './todolist.js';
import { teamRunHolding } from './teamstate.js';
import { addTaskWith, attach } from './todofiles.js';
import { TEXT_FILE, cutShort, titleOfOutput } from './todofilenames.js';
import { EVENT } from './todohistory.js';

/** @typedef {import('./todo.js').ListRef} ListRef */

/** A workspace's own list, in the menus. */
const WORKSPACE_LIST = 'Workspace list';
/** The right-click menus' item. */
const ADD_LABEL = 'Add to To do list';

/** The most tasks of one list Add to a task offers: a menu isn't for looking through more. */
const MAX_OFFERED = 12;
/** The longest name a task has there. */
const MAX_LABEL_CHARS = 60;

/** @param {string} color */
export const dotHtml = color => `<span class="ws-dot" style="background:${cssColor(color)}"></span>`;

/**
 * Menu entries for every workspace: the one in front's own, the others each in a submenu.
 * @param {(ws: Workspace) => import('./popups.js').MenuEntry[]} entriesOf
 */
export function perWorkspace(entriesOf) {
  const active = wsById(state.activeId);
  const others = state.workspaces.filter(w => w !== active);
  return /** @type {import('./popups.js').MenuEntry[]} */ ([
    ...(active ? entriesOf(active) : []),
    ...(others.length ? [SEPARATOR] : []),
    ...others.map(w => ({ label: w.name, icon: dotHtml(w.color), submenu: () => entriesOf(w) })),
  ]);
}

/**
 * The lists to pick from, each workspace's and its terminals', but `skip`.
 * @param {(to: ListRef) => void} pick
 * @param {ListRef} [skip]
 */
export function listItems(pick, skip) {
  /** @param {ListRef} to @param {string} label @param {string} icon */
  const entry = (to, label, icon) => (skip && sameList(skip, to) ? [] : [{ label, icon, action: () => pick(to) }]);
  /** @param {Workspace} ws */
  const lists = ws => [
    ...entry(workspaceList(ws), WORKSPACE_LIST, ICONS.workspaces),
    ...tabsOf(ws).filter(t => !t.virtual).flatMap(t => entry(terminalList(t), tabTitle(t), tabBadgeHtml(t))),
  ];
  return perWorkspace(lists);
}

/**
 * Adds text to a list as tasks, saying so with a way to see them.
 * @param {ListRef} ref
 * @param {string} text
 */
function addText(ref, text) {
  const tasks = tasksFromNote(text);
  const list = listOf(ref);
  if (!tasks.length || !list) return void showToast({ text: 'No text to turn into tasks here', state: TOAST.failed });
  addTasks(ref, tasks);
  const what = tasks.length === 1 ? `“${tasks[0].text}”` : `${tasks.length} tasks`;
  showToast({ text: `${what} added to ${list.name}`, state: TOAST.done, action: { label: SHOW, run: () => openTodo(ref) } });
}

/**
 * Add to To do list, for a right-click menu: the text as tasks in the list picked from its submenu.
 * @param {string} text
 * @returns {import('./popups.js').MenuItem}
 */
export function addToTodoItem(text) {
  return { label: ADD_LABEL, icon: ICONS.todo, disabled: !text.trim(), submenu: () => listItems(to => addText(to, text)) };
}

/** Output as the file that goes with a task. @param {string} text */
const asFile = text => ({ text: { name: TEXT_FILE.output, text } });

/**
 * Makes a task from a terminal's output, on the terminal's own list: named after its first line, the output with it as a
 * file, and a link back to the terminal.
 * @param {Tab} tab
 * @param {string} text
 */
async function taskFromOutput(tab, text) {
  const ref = terminalList(tab);
  const title = tabTitle(tab);
  const task = { text: titleOfOutput(text) || `Output of ${title}`, from: { tab: tab.id, title }, history: [{ at: Date.now(), what: EVENT.made, name: title }] };
  const id = await addTaskWith(ref, task, asFile(text));
  if (id) showToast({ text: `“${task.text}” added to ${listOf(ref)?.name ?? title}`, state: TOAST.done, action: { label: SHOW, run: () => openTodo(ref, id) } });
}

/**
 * Attaches a terminal's output to a task.
 * @param {ListRef} ref
 * @param {TodoTask} task
 * @param {string} text
 */
async function outputToTask(ref, task, text) {
  const { names } = await attach(task.id, asFile(text));
  if (names.length) showToast({ text: `${names[0]} attached to “${task.text}”`, state: TOAST.done, action: { label: SHOW, run: () => openTodo(ref, task.id) } });
}

/**
 * The tasks a terminal's output can go to: those not done of its own list, then its workspace's.
 * @param {Tab} tab
 * @param {string} text
 * @returns {import('./popups.js').MenuEntry[]}
 */
function taskItems(tab, text) {
  const ws = wsById(tab.wsId);
  const groups = [terminalList(tab), ...(ws ? [workspaceList(ws)] : [])]
    .map(ref => (listOf(ref)?.tasks ?? []).filter(task => !task.done && !teamRunHolding(task)).slice(0, MAX_OFFERED)
      .map(task => ({ label: cutShort(task.text, MAX_LABEL_CHARS), icon: ICONS.todo, action: () => void outputToTask(ref, task, text) })))
    .filter(items => items.length);
  return groups.flatMap((items, i) => (i ? [SEPARATOR, ...items] : items));
}

/**
 * New task from this and Add to a task, for a terminal's right-click menu on its selection.
 * @param {Tab} tab
 * @param {string} text
 * @returns {import('./popups.js').MenuItem[]}
 */
export function outputItems(tab, text) {
  const none = !taskItems(tab, text).length;
  return [
    { label: 'New task from this', icon: ICONS.plus, title: 'The text goes with it as a file', action: () => void taskFromOutput(tab, text) },
    { label: 'Add to a task', icon: ICONS.clip, disabled: none, title: none ? 'No open task here' : undefined, submenu: () => taskItems(tab, text) },
  ];
}
