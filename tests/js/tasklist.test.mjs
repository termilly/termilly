// Tests for the task viewer's list (src/Termilly.Desktop/wwwroot/js/tasklist.js): running ones first, finished ones
// kept until cleared (the host lets an ended task go after a minute), and the rows' keys and marks in the sidebar.
// Run with: node --test tests/js/tasklist.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (as tests/js/taskrows.test.mjs).
globalThis.window = { addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } };
globalThis.document = {
  documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.addEventListener = () => {};
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { taskLists, taskItem, clearFinished, unclear, MAX_FINISHED, TASK_KIND } = await import(`${js}tasklist.js`);
const { taskKey, subagentKey } = await import(`${js}taskkeys.js`);
const { taskRowsHtml } = await import(`${js}taskrows.js`);
const { addStep } = await import(`${js}subagents.js`);
const { appended, MAX_TEXT } = await import(`${js}taskfeed.js`);
const { TASK_STATE, HOOK_EVENT } = await import(`${js}constants.js`);
const { emit, EVENTS } = await import(`${js}store.js`);

state.settings.agents ??= {};

/** @param {string} id @param {string} taskState @param {number} startedAt @param {number} [endedAt] */
const task = (id, taskState, startedAt, endedAt) => ({ id, state: taskState, startedAt, endedAt, description: `task ${id}` });

/** A terminal with these tasks and subagent rows. */
const tabWith = (tasks, rows = []) => ({ id: 't1', shellTasks: tasks, subagents: { rows: new Map(rows.map(r => [r.id, r])), launches: new Map(), finished: new Set() } });

test('running ones come first, oldest first; finished ones after, newest first', () => {
  const tab = tabWith([task('a', TASK_STATE.done, 1, 5), task('b', TASK_STATE.running, 3), task('c', TASK_STATE.running, 2), task('d', TASK_STATE.failed, 1, 9)]);
  const { running, finished } = taskLists(tab);
  assert.deepEqual(running.map(i => i.key), [taskKey('c'), taskKey('b')]);
  assert.deepEqual(finished.map(i => i.key), [taskKey('d'), taskKey('a')]);
});

test('a finished task stays listed after the host lets it go, until cleared', () => {
  const tab = tabWith([task('a', TASK_STATE.done, 1, 2)]);
  taskLists(tab);
  tab.shellTasks = [];
  assert.equal(taskItem(tab, taskKey('a'))?.state, TASK_STATE.done);
  clearFinished(tab, taskKey('a'));
  assert.equal(taskItem(tab, taskKey('a')), null);
});

test('a cleared one the host still lists is not brought back', () => {
  const tab = tabWith([task('a', TASK_STATE.done, 1, 2), task('b', TASK_STATE.done, 1, 3)]);
  taskLists(tab);
  clearFinished(tab);
  assert.equal(taskLists(tab).finished.length, 0);
  tab.shellTasks = [];
  assert.equal(taskLists(tab).finished.length, 0);
});

test('a running one cannot be cleared', () => {
  const tab = tabWith([task('a', TASK_STATE.running, 1)]);
  clearFinished(tab, taskKey('a'));
  assert.equal(taskLists(tab).running.length, 1);
});

test('a subagent is listed by its type and what it does, and stays once finished', () => {
  const row = { id: 'ag1', state: 'running', startedAt: 1, type: 'Explore', description: 'find the task rows' };
  const tab = tabWith([], [row]);
  const item = taskItem(tab, subagentKey('ag1'));
  assert.equal(item?.kind, TASK_KIND.subagent);
  assert.equal(item?.name, 'Explore: find the task rows');
  Object.assign(row, { state: 'done', endedAt: 4 });
  taskLists(tab);
  tab.subagents.rows.clear();
  assert.equal(taskItem(tab, subagentKey('ag1'))?.state, TASK_STATE.done);
});

test('only the latest finished ones are kept', () => {
  const tasks = Array.from({ length: MAX_FINISHED + 5 }, (_, i) => task(`k${i}`, TASK_STATE.done, i, i + 1));
  const tab = tabWith(tasks);
  const { finished } = taskLists(tab);
  assert.equal(finished.length, MAX_FINISHED);
  assert.equal(finished.at(-1)?.key, taskKey('k5'));
});

test("a row carries its key, and marks while the viewer shows it or it's in a window", () => {
  const tab = { ...tabWith([task('a', TASK_STATE.running, Date.now())]), taskShown: new Set([taskKey('a')]), taskWindows: new Set([taskKey('a')]) };
  const html = taskRowsHtml(tab);
  assert.match(html, /data-task-key="task:a"/);
  assert.match(html, /class="sub-row task-row running shown in-window"/);
});

test("a subagent's steps: each tool call one, done when it ends", () => {
  const row = { id: 'ag1', state: 'running', startedAt: 0 };
  addStep(row, HOOK_EVENT.preToolUse, 'Read', 'Reading a.js');
  addStep(row, HOOK_EVENT.preToolUse, 'Grep', 'Searching for x');
  addStep(row, HOOK_EVENT.postToolUse, 'Read', '');
  assert.deepEqual(row.steps.map(s => [s.tool, s.done]), [['Read', true], ['Grep', false]]);
});

test("a long output keeps only its end", () => {
  const text = appended('a'.repeat(MAX_TEXT), 'tail');
  assert.equal(text.length, MAX_TEXT);
  assert.ok(text.endsWith('tail'));
});

test('a task that finishes is kept even if the list was never looked at', () => {
  const tab = tabWith([task('a', TASK_STATE.running, 1)]);
  tab.shellTasks = [task('a', TASK_STATE.done, 1, 2)];
  emit(EVENTS.tab, tab);
  tab.shellTasks = [];
  assert.equal(taskItem(tab, taskKey('a'))?.state, TASK_STATE.done);
});

test('a cleared one comes back when its sidebar row is clicked', () => {
  const tab = tabWith([task('a', TASK_STATE.done, 1, 2)]);
  taskLists(tab);
  clearFinished(tab, taskKey('a'));
  unclear(tab, taskKey('a'));
  assert.equal(taskItem(tab, taskKey('a'))?.state, TASK_STATE.done);
});
