// Tests for whether a To do task's page has something to save (src/Termilly.Desktop/wwwroot/js/todoedits.js): the
// title and description as typed against the task as it was when editing began.
// Run with: node --test tests/js/todoedits.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { wordsOf, oneLine, canSave } = await import('../../src/Termilly.Desktop/wwwroot/js/todoedits.js');

const from = wordsOf('Fix the login', 'Steps to try');

test('an existing task with nothing changed has nothing to save', () => {
  assert.equal(canSave({ isNew: false, from, typed: wordsOf('Fix the login', 'Steps to try') }), false);
});

test('spaces around the words and a title broken over lines are no change', () => {
  assert.equal(canSave({ isNew: false, from, typed: wordsOf('  Fix the\nlogin ', 'Steps to try\n\n') }), false);
});

test('a changed title or description is something to save', () => {
  assert.equal(canSave({ isNew: false, from, typed: wordsOf('Fix the sign-in', 'Steps to try') }), true);
  assert.equal(canSave({ isNew: false, from, typed: wordsOf('Fix the login', 'Steps to try first') }), true);
});

test('a change typed and taken back again is nothing to save', () => {
  assert.equal(canSave({ isNew: false, from, typed: wordsOf('Fix the login', 'Steps to try') }), false);
});

test('a task just made can always be saved', () => {
  assert.equal(canSave({ isNew: true, from, typed: from }), true);
});

test('a description that was never written is the same as an empty one', () => {
  assert.deepEqual(wordsOf('A', undefined), wordsOf('A', '  '));
});

test('a title is saved on one line', () => {
  assert.equal(oneLine(' one\n  two \n three '), 'one two three');
});
