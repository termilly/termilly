// Tests for worktreetasks.js (src/Termilly.Desktop/wwwroot/js): the To do tasks an agent's worktree is for, done when its
// work is merged. Run with: node --test tests/js/worktreetasks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load, and for a toast.
const element = () => /** @type {any} */ ({ dataset: {}, style: {}, children: [], append() {}, remove() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } });
globalThis.window = /** @type {any} */ ({ addEventListener() {}, setTimeout: () => 0, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ ...element(), documentElement: element(), body: element(), createElement: element, getElementById: element, querySelector: element });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { findTask } = await import(`${js}/todo.js`);
const { linkTasks, finishTasks, reopenTasks } = await import(`${js}/worktreetasks.js`);

const WORKTREE = { repo: '/r', path: '/r.worktrees/a', branch: 'agent/a' };

/** A workspace with these tasks, and a terminal in a worktree. @param {any[]} tasks */
function setUp(tasks) {
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'W', tasks }]);
  state.tabs.clear();
  const tab = /** @type {any} */ ({ id: 't1', wsId: 'w1', worktree: { ...WORKTREE } });
  state.tabs.set('t1', tab);
  return tab;
}
const isDone = (/** @type {string} */ id) => !!findTask(id)?.task.done;

test('a merge finishes the tasks its prompts named, once: the next merge leaves one the user opened again', () => {
  const tab = setUp([{ id: 'aa1', text: 'A' }, { id: 'bb2', text: 'B' }]);
  linkTasks(tab, 'Implement A\n\nTo do task aa1');
  assert.deepEqual(finishTasks(tab.worktree, globalThis.document), ['aa1']);
  assert.deepEqual([isDone('aa1'), isDone('bb2')], [true, false]);
  reopenTasks(['aa1']);
  linkTasks(tab, 'Implement B\n\nTo do task bb2');
  assert.deepEqual(finishTasks(tab.worktree, globalThis.document), ['bb2']);
  assert.deepEqual([isDone('aa1'), isDone('bb2')], [false, true]);
});

test('a task another terminal works on is left to it', () => {
  const tab = setUp([{ id: 'aa1', text: 'A', status: 'progress', terminal: 't2' }]);
  state.tabs.set('t2', /** @type {any} */ ({ id: 't2', wsId: 'w1' }));
  linkTasks(tab, 'To do task aa1');
  assert.deepEqual(finishTasks(tab.worktree, globalThis.document), []);
  assert.equal(isDone('aa1'), false);
  state.tabs.delete('t2');
  assert.deepEqual(finishTasks(tab.worktree, globalThis.document), [], 'nor by a later merge');
});

test('a task its own terminal works on is finished', () => {
  const tab = setUp([{ id: 'aa1', text: 'A', status: 'progress', terminal: 't1' }]);
  linkTasks(tab, 'To do task aa1');
  assert.deepEqual(finishTasks(tab.worktree, globalThis.document), ['aa1']);
});

test('a prompt that names no task, or one that is gone, links nothing', () => {
  const tab = setUp([]);
  linkTasks(tab, 'Add a readme. To do task zz9');
  assert.equal(tab.worktree.tasks, undefined);
});
