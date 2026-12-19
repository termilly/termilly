// Tests for moving To do tasks to another list (src/Termilly.Desktop/wwwroot/js/todo.js): they land on top, as a task
// added there does, and several moved at once keep their order.
// Run with: node --test tests/js/todomove.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { state } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { moveTask, moveTasks, workspaceList } = await import('../../src/Termilly.Desktop/wwwroot/js/todo.js');

const task = (/** @type {string} */ id) => ({ id, text: id, created: 0 });

/** Two workspaces: A with the tasks given, B with "old" in it. @param {string[]} ids */
function lists(ids) {
  const a = /** @type {any} */ ({ id: 'a', name: 'A', tasks: ids.map(task) });
  const b = /** @type {any} */ ({ id: 'b', name: 'B', tasks: [task('old')] });
  state.workspaces = [a, b];
  return { a, b, from: workspaceList(a), to: workspaceList(b) };
}

test('a task moved to another list goes on top of it', () => {
  const { a, b, from, to } = lists(['t1', 't2']);
  moveTask(from, 't2', to);
  assert.deepEqual(b.tasks.map((/** @type {any} */ t) => t.id), ['t2', 'old']);
  assert.deepEqual(a.tasks.map((/** @type {any} */ t) => t.id), ['t1']);
});

test('tasks moved together go on top in the order they had', () => {
  const { b, from, to } = lists(['t1', 't2', 't3']);
  moveTasks(from, ['t1', 't3'], to);
  assert.deepEqual(b.tasks.map((/** @type {any} */ t) => t.id), ['t1', 't3', 'old']);
});
