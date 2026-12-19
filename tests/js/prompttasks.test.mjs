// Tests for prompttasks.js (src/Termilly.Desktop/wwwroot/js): a prompt sent to an agent that names an open To do task
// (as {{todo}} fills it in) puts that task In progress for the agent's terminal, as Implement does.
// Run with: node --test tests/js/prompttasks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load.
const element = () => /** @type {any} */ ({ dataset: {}, style: {}, children: [], append() {}, remove() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } });
globalThis.window = /** @type {any} */ ({ addEventListener() {}, setTimeout: () => 0, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ ...element(), documentElement: element(), body: element(), createElement: element, getElementById: element, querySelector: element });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { findTask } = await import(`${js}/todo.js`);
const { HOOK_EVENT } = await import(`${js}/constants.js`);
const { startPromptTasks, promptReport } = await import(`${js}/prompttasks.js`);

/** A workspace with these tasks, and an agent's terminal in it. @param {any[]} tasks */
function setUp(tasks) {
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'W', tasks }]);
  state.tabs.clear();
  const tab = /** @type {any} */ ({ id: 't1', wsId: 'w1' });
  state.tabs.set('t1', tab);
  return tab;
}
const taskOf = (/** @type {string} */ id) => /** @type {any} */ (findTask(id)?.task);

test('an open task a prompt names goes In progress for the terminal it was sent to', () => {
  const tab = setUp([{ id: 'aa1', text: 'A' }, { id: 'bb2', text: 'B' }]);
  startPromptTasks(tab, 'Fix it\n\nTo do task aa1. When you finish, call finish_task');
  assert.equal(taskOf('aa1').status, 'progress');
  assert.equal(taskOf('aa1').terminal, 't1');
  assert.equal(taskOf('bb2').status, undefined);
});

test('a task already in progress, in Review or done is left as it is', () => {
  const tab = setUp([
    { id: 'aa1', text: 'A', status: 'progress', terminal: 't2' },
    { id: 'bb2', text: 'B', status: 'review' },
    { id: 'cc3', text: 'C', done: true },
  ]);
  startPromptTasks(tab, 'To do task aa1 To do task bb2 To do task cc3');
  assert.equal(taskOf('aa1').terminal, 't2');
  assert.equal(taskOf('bb2').status, 'review');
  assert.equal(taskOf('cc3').done, true);
  assert.equal(taskOf('cc3').status, undefined);
});

test('a prompt that names no task, or one that is gone, changes nothing', () => {
  const tab = setUp([{ id: 'aa1', text: 'A' }]);
  startPromptTasks(tab, 'Add a readme. To do task zz9');
  assert.equal(taskOf('aa1').status, undefined);
});

test('only the report of a prompt sent starts its tasks', () => {
  const tab = setUp([{ id: 'aa1', text: 'A' }]);
  promptReport(tab, { event: 'Stop', prompt: 'To do task aa1' });
  assert.equal(taskOf('aa1').status, undefined);
  promptReport(tab, { event: HOOK_EVENT.userPromptSubmit, prompt: 'To do task aa1' });
  assert.equal(taskOf('aa1').status, 'progress');
});
