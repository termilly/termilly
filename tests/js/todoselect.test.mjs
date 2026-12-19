// Tests for selecting tasks in To do (src/Termilly.Desktop/wwwroot/js/todoselect.js): Ctrl+Shift+click's range, and the
// tasks a right-click acts on.
// Run with: node --test tests/js/todoselect.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeOf, menuTargets, TaskSelection } from '../../src/Termilly.Desktop/wwwroot/js/todoselect.js';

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

test('Ctrl+Shift+click runs from the task last Ctrl+clicked', () => {
  const selection = new TaskSelection();
  selection.toggle('b');
  selection.extendTo(shown, 'd');
  assert.deepEqual([...selection].sort(), ['b', 'c', 'd']);
});

test('once the selection is cleared (bulk Implement, a plain click), the next range runs from the first task shown', () => {
  const selection = new TaskSelection();
  selection.toggle('d');
  selection.clear();
  assert.equal(selection.anchor, null);
  selection.extendTo(shown, 'b');
  assert.deepEqual([...selection].sort(), ['a', 'b']);
});

test('a range adds to what is selected, and the next range runs from the same start', () => {
  const selection = new TaskSelection();
  selection.toggle('a');
  selection.toggle('c');
  selection.extendTo(shown, 'e');
  assert.deepEqual([...selection].sort(), ['a', 'c', 'd', 'e']);
  selection.extendTo(shown, 'b');
  assert.deepEqual([...selection].sort(), ['a', 'b', 'c', 'd', 'e']);
});

test('a start no longer shown gives way to the first task selected that is', () => {
  const selection = new TaskSelection();
  selection.toggle('c');
  selection.toggle('gone');
  selection.extendTo(shown, 'e');
  assert.deepEqual([...selection].sort(), ['c', 'd', 'e', 'gone']);
});

test('a plain click selects that task alone, and the next Ctrl+Shift+click runs from it', () => {
  const selection = new TaskSelection();
  selection.toggle('a');
  selection.toggle('e');
  assert.equal(selection.only('b'), true);
  assert.deepEqual([...selection], ['b']);
  selection.extendTo(shown, 'd');
  assert.deepEqual([...selection].sort(), ['b', 'c', 'd']);
});

test('a plain click on the task already selected alone changes nothing', () => {
  const selection = new TaskSelection();
  selection.only('c');
  assert.equal(selection.only('c'), false);
  assert.deepEqual([...selection], ['c']);
});

test('after a plain click, Ctrl+click adds another task', () => {
  const selection = new TaskSelection();
  selection.only('b');
  selection.toggle('d');
  assert.deepEqual([...selection].sort(), ['b', 'd']);
});
