// Tests for what a team run adds to the notification center's history (src/Termilly.Desktop/wwwroot/js/teamevents.js):
// a task accepted and the run looking done go to Done; a failed task, a stuck landing and a failed check to Errors.
// Run with: node --test tests/js/teamevents.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { teamEvents, teamAlertOf } = await import('../../src/Termilly.Desktop/wwwroot/js/teamevents.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');

const NOW = Date.UTC(2026, 11, 4, 12);
const ASKED = '2026-12-04T11:00:00Z';
const names = { orchestrator: 'Orchestrator', b1: 'Builder 1' };
const nameOf = (_run, id) => names[id] ?? 'Termilly';

/** A run with nothing to tell yet. */
const run = (over = {}) => ({
  id: 'r1', name: 'Notepad export', state: 'running', check: 'npm test', team: { asks: { plan: true, land: false, goal: true } },
  tasks: [], inbox: [], resolve: null, checkedAt: null, ...over,
});
const task = (number, state) => ({ number, title: `Task ${number}`, state });
const ask = (id, kind, over = {}) => ({ id, kind, task: null, from: 'orchestrator', text: `${kind} text`, at: ASKED, forYou: true, answer: null, ...over });

test('a run with nothing accepted, failed or done adds nothing', () => {
  assert.deepEqual(teamEvents(run({ tasks: [task(1, 'working')], inbox: [ask('i1', 'plan')] }), nameOf, NOW), []);
});

test('an accepted task is Done, from the run, and says which task', () => {
  const [e] = teamEvents(run({ tasks: [task(2, 'landed'), task(3, 'working')] }), nameOf, NOW);
  assert.equal(e.status, STATUS.done);
  assert.equal(e.key, 'team:r1:landed:2');
  assert.equal(e.runName, 'Notepad export');
  assert.equal(e.who, '', 'the task is said once');
  assert.equal(e.detail, 'Accepted: #2 Task 2');
  assert.equal(e.at, NOW);
});

test('the last task accepted adds no row of its own: the run looking done tells it', () => {
  assert.deepEqual(teamEvents(run({ tasks: [task(1, 'landed')] }), nameOf, NOW), []);
  assert.deepEqual(teamEvents(run({ tasks: [task(1, 'landed'), task(2, 'landed')] }), nameOf, NOW), []);
});

test('a team that does not ask about the goal keeps the last task row: no goal row comes', () => {
  const noGoal = { team: { asks: { plan: true, land: false, goal: false } } };
  assert.equal(teamEvents(run({ ...noGoal, tasks: [task(1, 'landed')] }), nameOf, NOW).length, 1);
});

test('the run looking done is Done, with the item it answers', () => {
  const [e] = teamEvents(run({ inbox: [ask('g1', 'goal', { text: 'All 3 tasks accepted.' })] }), nameOf, NOW);
  assert.equal(e.status, STATUS.done);
  assert.equal(e.key, 'team:r1:g1');
  assert.equal(e.item, 'g1');
  assert.equal(e.who, 'Orchestrator');
  assert.equal(e.detail, 'All 3 tasks accepted.');
  assert.equal(e.at, Date.parse(ASKED));
});

test('a failed task and a stuck landing are Errors, naming the member and the task', () => {
  const events = teamEvents(run({ inbox: [ask('f1', 'failed', { from: 'b1', task: 1 }), ask('s1', 'stuck', { from: 'b1', task: 3 })] }), nameOf, NOW);
  assert.deepEqual(events.map(e => [e.status, e.who, e.item]), [[STATUS.error, 'Builder 1 · #1', 'f1'], [STATUS.error, 'Builder 1 · #3', 's1']]);
});

test('a failed check is an Error, once per check', () => {
  const failed = run({ resolve: { checkFailed: 'FAIL tests/a.test.mjs\nmore', checking: false }, checkedAt: '2026-12-04T11:30:00Z' });
  const [e] = teamEvents(failed, nameOf, NOW);
  assert.equal(e.status, STATUS.error);
  assert.match(e.key, /^team:r1:check:/);
  assert.equal(e.detail, 'The check failed: FAIL tests/a.test.mjs');
  assert.equal(e.who, 'npm test');
});

test('what was meant for the team, not for you, adds nothing', () => {
  assert.deepEqual(teamEvents(run({ inbox: [ask('f1', 'failed', { forYou: false })] }), nameOf, NOW), []);
});

test('a second failed check is a row of its own, though no task landed in between', () => {
  const failing = text => teamEvents(run({ resolve: { checkFailed: text, before: 'abc' }, checkedAt: 'same' }), nameOf, NOW)[0].key;
  assert.notEqual(failing('FAIL one'), failing('FAIL two'));
  assert.equal(failing('FAIL one'), failing('FAIL one'));
});

test('a run that looks done alerts as finished, by the finished setting; what blocks it alerts as needing you, always', () => {
  assert.deepEqual(teamAlertOf('goal', 'Notepad export'), { title: 'Notepad export: finished', state: 'done', setting: 'notifications.done' });
  assert.deepEqual(teamAlertOf('question', 'Notepad export'), { title: 'Notepad export: needs you', state: 'needs-input', setting: null });
});
