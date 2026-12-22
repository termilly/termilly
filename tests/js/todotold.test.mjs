// @ts-check
// Tests for what an agent Implement starts is told of its task (src/Termilly.Desktop/wwwroot/js/todotold.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { toldOf, noteWords } = await import('../../src/Termilly.Desktop/wwwroot/js/todotold.js');
const { implementPrompt, silentPrompt, remotePrompt, detailLines } = await import('../../src/Termilly.Desktop/wwwroot/js/todolist.js');

const task = /** @type {TodoTask} */ ({ id: 't1', text: 'Restore pinned tabs', details: 'Keep their order\n[ ] Save them\n[ ] Open them', created: 0, files: [{ name: 'a.png', size: 1 }] });
const plan = { by: 'claude', reviewers: [], rounds: 3, run: 'terminal' };

test('a plan that says nothing of it hands the task on whole, in the words it always had', () => {
  const told = toldOf(task, plan);
  assert.equal(told.task, task);
  assert.equal(implementPrompt(told.task, undefined, [], told.more), implementPrompt(task));
  assert.equal(silentPrompt(told.task, undefined, [], told.more), silentPrompt(task));
  assert.equal(remotePrompt(told.task, undefined, told.more), remotePrompt(task));
});

test('steps and files the user left out aren’t told', () => {
  const told = toldOf(task, { ...plan, gets: [] });
  assert.equal(told.task.details, 'Keep their order');
  assert.deepEqual(told.task.files, []);
});

test('a step gets the rest of its task, unless that is left out, and keeps its number', () => {
  const sub = detailLines(task.details).filter(line => line.sub)[1];
  const told = toldOf(task, { ...plan, gets: ['more'] }, sub);
  assert.match(told.more, /The rest of the task, for you to know: Keep their order Save them\./);
  assert.equal(toldOf(task, { ...plan, gets: [] }, sub).more, '');
  assert.match(implementPrompt(told.task, sub, [], told.more), /It is step 2 of task t1/);
});

test('what the user added is said before how it finishes, ending in one stop', () => {
  assert.equal(noteWords({ note: ' Don’t touch\nthe tests ' }), ' I also ask: Don’t touch the tests.');
  assert.equal(noteWords({ note: 'Run them!' }), ' I also ask: Run them!');
  assert.equal(noteWords({ note: '  ' }), '');
  const told = toldOf(task, { ...plan, note: 'Keep it small' });
  assert.match(implementPrompt(told.task, undefined, [], told.more), /I also ask: Keep it small\. This is task t1/);
});

test('a member’s own instructions are told with the task', () => {
  assert.match(toldOf(task, { ...plan, rules: 'Write a failing test first' }).more, /Your standing instructions: Write a failing test first\./);
  assert.equal(toldOf(task, { ...plan, rules: '  ' }).more, '');
});
