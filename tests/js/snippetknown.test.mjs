// Tests for snippetknown.js and snippetkinds.js (src/Termilly.Desktop/wwwroot/js): which values Termilly fills in for a
// snippet, what a To do task's values say, and what kind a snippet is. Run with: node --test tests/js/snippetknown.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  knownIn, isKnown, isTodo, todoValues, itemsText, lastLines, today, hasTodo, fillTodo, NAME,
} from '../../src/Termilly.Desktop/wwwroot/js/snippetknown.js';
import { finishWords } from '../../src/Termilly.Desktop/wwwroot/js/todolist.js';
import { isPrompt, kindOf, fillsKnown, kindFor, kindFields, SNIPPET_KIND } from '../../src/Termilly.Desktop/wwwroot/js/snippetkinds.js';

const PROMPT = { fills: true, prompt: true };
const COMMAND = { fills: true, prompt: false };

test('a prompt fills in every name Termilly knows, and nothing else', () => {
  assert.deepEqual(knownIn(['repo', 'selection', 'pod', 'todo.text'], PROMPT), ['repo', 'selection', 'todo.text']);
});

test('a command fills in only the names that are safe in a shell', () => {
  assert.deepEqual(knownIn(['repo', 'branch', 'selection', 'clipboard', 'lastOutput', 'todo', 'todo.id'], COMMAND), ['repo', 'branch', 'todo.id']);
});

test('a snippet that does not fill asks for every value, as snippets did before', () => {
  assert.deepEqual(knownIn(['repo', 'branch'], { fills: false, prompt: true }), []);
});

test('a name that is only a word Termilly does not know stays asked for', () => {
  assert.ok(!isKnown('issue'));
  assert.ok(!isKnown('constructor'), 'a name an object brings along is not one');
  assert.ok(isKnown(NAME.changedFiles));
});

test('the task and its parts, nothing that only starts like it', () => {
  for (const name of ['todo', 'todo.text', 'todo.id']) assert.ok(isTodo(name), name);
  for (const name of ['todos', 'todoText', 'repo']) assert.ok(!isTodo(name), name);
});

test('a task as {{todo}} says its text, notes, sub-items and id; each part alone too', () => {
  const values = todoValues({ id: 'kmx1', text: 'Fix the login' }, { notes: ['Only on Linux'], items: [{ text: 'Repro', done: true }, { text: 'Fix', done: false }] });
  assert.equal(values.todo, `Fix the login\n\nOnly on Linux\n\n[x] Repro\n[ ] Fix\n\nTo do task kmx1. ${finishWords('kmx1')}`);
  assert.equal(values['todo.text'], 'Fix the login');
  assert.equal(values['todo.items'], '[x] Repro\n[ ] Fix');
  assert.equal(values['todo.id'], 'kmx1');
});

test('{{todo}} asks the agent to finish the task with finish_task, as Implement does, so it waits in Review', () => {
  const whole = todoValues({ id: 'kmx1', text: 'Fix the login' }, { notes: [], items: [] }).todo;
  assert.match(whole, /finish_task/);
  assert.match(whole, /termilly tasks done kmx1 /);
});

test('a task with no notes or sub-items has no empty lines for them', () => {
  assert.equal(todoValues({ id: 'a', text: 'Ship it' }, { notes: [], items: [] }).todo, `Ship it\n\nTo do task a. ${finishWords('a')}`);
  assert.equal(itemsText([]), '');
});

test('the last output is capped to its last lines', () => {
  assert.equal(lastLines('1\n2\n3\r\n4', 2), '3\n4');
  assert.equal(lastLines('one'), 'one');
});

test('today in year-month-day, local time', () => {
  assert.equal(today(new Date(2026, 0, 5)), '2026-01-05');
});

test('a text still has a task to pick while any {{todo}} part is in it', () => {
  assert.ok(hasTodo('Work on {{todo}}'));
  assert.ok(hasTodo('Tick {{ todo.id }} when done'));
  assert.ok(hasTodo('{{todo=kmx1}}'));
  assert.ok(!hasTodo('Work on {{repo}}'));
  assert.ok(!hasTodo('{{todos}}'));
  assert.ok(!hasTodo('{{todo.custom}}'), 'a part the task has not is no task to pick');
  assert.ok(hasTodo('a {{todo}}') && hasTodo('a {{todo}}'), 'asking twice gives the same answer');
});

test('picking a task fills every {{todo}} part and leaves the other placeholders', () => {
  const values = { todo: 'WHOLE', 'todo.id': 'kmx1' };
  assert.equal(fillTodo('Do {{todo}} ({{todo.id}}) on {{branch}}', values), 'Do WHOLE (kmx1) on {{branch}}');
  assert.equal(fillTodo('{{todo.unknown}}', values), '{{todo.unknown}}');
});

test('a snippet is a command unless it says prompt', () => {
  assert.ok(isPrompt({ kind: SNIPPET_KIND.prompt }));
  assert.equal(kindOf({}), SNIPPET_KIND.command);
  assert.equal(kindOf({ kind: 'something else' }), SNIPPET_KIND.command);
  assert.equal(kindOf(null), SNIPPET_KIND.command);
});

test('a prompt fills in by default; an old command keeps asking unless it says to fill', () => {
  assert.ok(fillsKnown({ kind: SNIPPET_KIND.prompt }));
  assert.ok(!fillsKnown({}));
  assert.ok(fillsKnown({ fill: true }));
  assert.ok(!fillsKnown({ kind: SNIPPET_KIND.prompt, fill: false }));
});

test('an agent is offered prompts, a shell commands', () => {
  assert.equal(kindFor('claude'), SNIPPET_KIND.prompt);
  assert.equal(kindFor(null), SNIPPET_KIND.command);
});

test('what is kept of the kind: nothing for a command that never said whether to fill', () => {
  assert.deepEqual(kindFields({}), { kind: null, fill: null });
  assert.deepEqual(kindFields({ kind: SNIPPET_KIND.prompt, fill: false }), { kind: SNIPPET_KIND.prompt, fill: false });
  assert.deepEqual(kindFields({ kind: SNIPPET_KIND.command, fill: true }), { kind: null, fill: true });
});

test('a prompt names the tasks its {{todo}}s were filled with, on one line with guides after it too', async () => {
  const { tasksNamed, todoValues } = await import('../../src/Termilly.Desktop/wwwroot/js/snippetknown.js');
  const filled = todoValues(/** @type {any} */ ({ id: 'kmxgv0hun3', text: 'Fix the login' }), { notes: ['It loops'], items: [] }).todo;
  assert.deepEqual(tasksNamed(`Implement ${filled}`), ['kmxgv0hun3']);
  assert.deepEqual(tasksNamed('Fix it To do task aa1 When you finish, commit. To do task bb2. To do task aa1'), ['aa1', 'bb2']);
  assert.deepEqual(tasksNamed('Add a readme'), []);
});
