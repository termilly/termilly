import test from 'node:test';
import assert from 'node:assert/strict';
import { splitSteps, stepCount } from '../../src/Termilly.Desktop/wwwroot/js/todosteps.js';
import { listHtml, taskSheetHtml } from '../../src/Termilly.Desktop/wwwroot/phone/todoviews.js';

const OWN = 'Why it matters\n[ ] Pin it with tests\n- [x] Draw it';
const BOTH = `${OWN}\n\n[x] #1 Pin the old pages\n[ ] #2 Draw the new one\n[ ] #3 Docs`;
const texts = lines => lines.map(line => line.text);

test('the team’s tasks are told from the user’s own steps', () => {
  const { own, team } = splitSteps(BOTH);
  assert.deepEqual(texts(own), ['Pin it with tests', 'Draw it']);
  assert.deepEqual(texts(team), ['#1 Pin the old pages', '#2 Draw the new one', '#3 Docs']);
  assert.deepEqual(splitSteps(undefined), { own: [], team: [] });
});

test('a step that starts with an issue’s number is the user’s own', () => {
  for (const details of ['[ ] Look\n[ ] #41 Fix login', '[ ] #2 Second\n[ ] #3 Third', '[ ] #1 One\n[ ] Then this', '[ ] #2 Alone', '[ ] Look\n[ ] #1 Fix login']) {
    assert.deepEqual(splitSteps(details).team, [], details);
  }
});

test('while a run has the task, only the team’s tasks count, as in the run', () => {
  assert.deepEqual(stepCount({ details: BOTH, status: 'progress' }, true), { done: 1, all: 3, team: true });
});

test('with no run, or before its plan, all the steps count as before', () => {
  assert.deepEqual(stepCount({ details: BOTH }, false), { done: 2, all: 5, team: false });
  assert.deepEqual(stepCount({ details: OWN, status: 'progress' }, true), { done: 1, all: 2, team: false });
  assert.equal(stepCount({ details: 'Only words' }, false), null);
});

test('a done task shows no count', () => {
  assert.equal(stepCount({ details: BOTH, done: true }, false), null);
});

// ---- On the phone ----

const CTX = { tags: [], typing: true, opening: true };
const phoneTask = more => ({
  id: 't', text: 'Roles', status: 'progress', tags: [], details: '', notes: '', agent: null, review: null, issue: null, count: { done: 1, all: 1, team: true },
  steps: [{ at: 0, text: 'Mine', done: false, team: false }, { at: 2, text: '#1 Theirs', done: true, team: true }], ...more,
});
const phoneList = task => ({ kind: 'workspace', id: 'w', name: 'Work', tasks: [task], implement: false, github: false, lead: '', note: null, plan: null, agents: [], reviewers: [] });

test('the phone’s row counts what the PC says', () => {
  assert.match(listHtml(phoneList(phoneTask()), CTX, true), /td-sub">1\/1</);
  assert.doesNotMatch(listHtml(phoneList(phoneTask({ count: null })), CTX, true), /\d\/\d</);
});

test('the phone’s task sheet lists them apart, and one kind alone as Steps', () => {
  const both = phoneTask();
  assert.match(taskSheetHtml(both, phoneList(both), CTX), /Your steps<.*Mine.*Team’s tasks<.*Theirs/s);
  const mine = phoneTask({ steps: both.steps.slice(0, 1) });
  const html = taskSheetHtml(mine, phoneList(mine), CTX);
  assert.match(html, />Steps</);
  assert.doesNotMatch(html, /Your steps|Team’s tasks/);
});
