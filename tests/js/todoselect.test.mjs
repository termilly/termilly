// Tests for selecting tasks in To do (src/Termilly.Desktop/wwwroot/js/todoselect.js): Ctrl+Shift+click's range, and the
// tasks a right-click acts on.
// Run with: node --test tests/js/todoselect.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeOf, menuTargets } from '../../src/Termilly.Desktop/wwwroot/js/todoselect.js';

const shown = ['a', 'b', 'c', 'd', 'e'];

test('Ctrl+Shift+click selects from where the selection started to the task clicked', () => {
  assert.deepEqual(rangeOf(shown, 'b', 'd'), ['b', 'c', 'd']);
});

test('the range runs upwards too, in the order shown', () => {
  assert.deepEqual(rangeOf(shown, 'd', 'a'), ['a', 'b', 'c', 'd']);
});

test('with nothing started, the range runs from the first task shown', () => {
  assert.deepEqual(rangeOf(shown, null, 'c'), ['a', 'b', 'c']);
});

test('a start no longer shown counts as none', () => {
  assert.deepEqual(rangeOf(shown, 'gone', 'b'), ['a', 'b']);
});

test('a click on the start itself selects that one', () => {
  assert.deepEqual(rangeOf(shown, 'c', 'c'), ['c']);
});

test('a task not shown selects nothing', () => {
  assert.deepEqual(rangeOf(shown, 'a', 'gone'), []);
});

test('a right-click on a selected task acts on every task selected', () => {
  const selected = [{ id: 'a' }, { id: 'c' }];
  assert.deepEqual(menuTargets(selected, { id: 'c' }), selected);
});

test('a right-click on a task not selected acts on that one alone', () => {
  const clicked = { id: 'b' };
  assert.deepEqual(menuTargets([{ id: 'a' }, { id: 'c' }], clicked), [clicked]);
  assert.deepEqual(menuTargets([], clicked), [clicked]);
});
