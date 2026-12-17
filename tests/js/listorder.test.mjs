// Tests for an order changed by dragging (src/Termilly.Desktop/wwwroot/js/listorder.js): the sidebar's groups and
// workspaces. Run with: node --test tests/js/listorder.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { movedBefore } = await import('../../src/Termilly.Desktop/wwwroot/js/listorder.js');
const ORDER = ['a', 'b', 'c', 'd'];

test('an item goes before the one it is dropped on, up or down the list', () => {
  assert.deepEqual(movedBefore(ORDER, 'd', 'b'), ['a', 'd', 'b', 'c']);
  assert.deepEqual(movedBefore(ORDER, 'a', 'd'), ['b', 'c', 'a', 'd']);
});

test('with nothing after it, it goes last', () => {
  assert.deepEqual(movedBefore(ORDER, 'b', null), ['a', 'c', 'd', 'b']);
  assert.deepEqual(movedBefore(ORDER, 'b', 'gone'), ['a', 'c', 'd', 'b']);
});

test('nothing moves: the same order comes back, so nothing is saved', () => {
  assert.equal(movedBefore(ORDER, 'b', 'b'), ORDER, 'dropped on itself');
  assert.equal(movedBefore(ORDER, 'b', 'c'), ORDER, 'dropped where it is');
  assert.equal(movedBefore(ORDER, 'd', null), ORDER, 'the last, dropped last');
  assert.equal(movedBefore(ORDER, 'gone', 'a'), ORDER);
});
