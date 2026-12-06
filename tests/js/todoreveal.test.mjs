// Tests for showing a task asked for from elsewhere (src/Termilly.Desktop/wwwroot/js/todoreveal.js): only what hides it
// gives way.
// Run with: node --test tests/js/todoreveal.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revealSteps, RevealFocus } from '../../src/Termilly.Desktop/wwwroot/js/todoreveal.js';

const open = { id: 'a', text: 'Fix the login page', tags: ['web'] };
const done = { id: 'b', text: 'Write the docs', done: true };
const plain = { query: '', picked: [], settled: new Set(), showDone: false, hideActive: false, issueOpen: false };
const nothing = { closeIssue: false, clearSearch: false, clearTags: false, openActive: false, openDone: false };

test('a task already shown changes nothing', () => {
  assert.deepEqual(revealSteps(open, plain), nothing);
});

test('a search that misses the task is cleared', () => {
  assert.deepEqual(revealSteps(open, { ...plain, query: 'docs' }), { ...nothing, clearSearch: true });
});

test('a search that finds the task stays, and shows it even in a folded part', () => {
  assert.deepEqual(revealSteps(open, { ...plain, query: 'login', hideActive: true }), nothing);
});

test('a tag filter the task is not in is cleared', () => {
  assert.deepEqual(revealSteps(open, { ...plain, picked: ['api'] }), { ...nothing, clearTags: true });
  assert.deepEqual(revealSteps(open, { ...plain, picked: ['web'] }), nothing);
});

test('a folded Active opens for an active task', () => {
  assert.deepEqual(revealSteps(open, { ...plain, hideActive: true }), { ...nothing, openActive: true });
});

test('a folded Done opens for a done task, but not for one done while the list was shown', () => {
  assert.deepEqual(revealSteps(done, plain), { ...nothing, openDone: true });
  assert.deepEqual(revealSteps(done, { ...plain, settled: new Set(['b']) }), nothing);
});

test('an open Create a GitHub issue form, which covers the list, is closed', () => {
  assert.deepEqual(revealSteps(open, { ...plain, issueOpen: true }), { ...nothing, closeIssue: true });
});

/** A RevealFocus that writes down where the focus went. */
function focusLog() {
  /** @type {string[]} */
  const log = [];
  return { log, focus: new RevealFocus(id => log.push(`row ${id}`), () => log.push('add')) };
}

test('a task revealed in a panel already in place gets the focus at once', () => {
  const { log, focus } = focusLog();
  focus.reveal('a', false);
  assert.deepEqual(log, ['row a']);
});

test('a task revealed while the panel moves into its window gets the focus once it is there, not the add field', () => {
  const { log, focus } = focusLog();
  focus.reveal('a', true);
  assert.deepEqual(log, []);
  focus.focus();
  assert.deepEqual(log, ['row a']);
});

test('after that, the panel taking the focus goes to the add field as before', () => {
  const { log, focus } = focusLog();
  focus.reveal('a', true);
  focus.focus();
  focus.focus();
  assert.deepEqual(log, ['row a', 'add']);
});
