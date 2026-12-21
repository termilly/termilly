// Tests for the order terminals held back at start open in (src/Termilly.Desktop/wwwroot/js/heldorder.js): the shown
// workspace's all together, the others' one after another.
// Run with: node --test tests/js/heldorder.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { openingTurns, snapshotOrder } = await import('../../src/Termilly.Desktop/wwwroot/js/heldorder.js');

/** @param {string} id @param {string} wsId */
const tab = (id, wsId) => /** @type {any} */ ({ id, wsId });

test('early shells start with the focused terminal and its workspace without changing tab order', () => {
  const tabs = [tab('a', 'w2'), tab('b', 'w1'), tab('c', 'w3'), tab('d', 'w1')];
  assert.deepEqual(snapshotOrder(tabs, 'w1', 'd').map(t => t.id), ['d', 'b', 'a', 'c']);
  assert.deepEqual(snapshotOrder(tabs, 'w1', null).map(t => t.id), ['b', 'd', 'a', 'c']);
  assert.deepEqual(tabs.map(t => t.id), ['a', 'b', 'c', 'd']);
});

test('the shown workspace\'s terminals open together, the rest one after another in their order', () => {
  const tabs = [tab('a', 'w2'), tab('b', 'w1'), tab('c', 'w3'), tab('d', 'w1')];
  const { together, inTurn } = openingTurns(tabs, 'w1');
  assert.deepEqual(together.map(t => t.id), ['b', 'd']);
  assert.deepEqual(inTurn.map(t => t.id), ['a', 'c']);
});

test('no shown workspace: every terminal opens in turn', () => {
  const { together, inTurn } = openingTurns([tab('a', 'w1')], null);
  assert.deepEqual(together, []);
  assert.deepEqual(inTurn.map(t => t.id), ['a']);
});
