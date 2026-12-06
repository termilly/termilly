// Tests for terminals opened on other computers waiting to be shown here (src/Termilly.Desktop/wwwroot/js/remoteopens.js):
// each launch shows the terminal its computer said it opened, however launches and new terminals interleave.
// Run with: node --test tests/js/remoteopens.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { openWaits } = await import('../../src/Termilly.Desktop/wwwroot/js/remoteopens.js');

/** What each computer lists now. @param {Record<string, string[]>} lists */
const listing = lists => pc => lists[pc] ?? [];

test('two launches close together each show their own terminal, whichever is listed first', () => {
  const waits = openWaits();
  waits.add('pc1', 't2');
  waits.add('pc1', 't3');
  assert.deepEqual(waits.take(listing({ pc1: ['t1', 't3'] })), [{ pc: 'pc1', pane: 't3' }]);
  assert.deepEqual(waits.take(listing({ pc1: ['t1', 't2', 't3'] })), [{ pc: 'pc1', pane: 't2' }]);
  assert.deepEqual(waits.take(listing({ pc1: ['t1', 't2', 't3'] })), [], 'each is shown once');
});

test('a terminal opened there by someone else is not taken for the one asked for', () => {
  const waits = openWaits();
  waits.add('pc1', 't5');
  assert.deepEqual(waits.take(listing({ pc1: ['t1', 't4'] })), [], 'the phone opened t4 meanwhile');
  assert.deepEqual(waits.take(listing({ pc1: ['t1', 't4', 't5'] })), [{ pc: 'pc1', pane: 't5' }]);
});

test('the same terminal id on another computer is not the one asked for', () => {
  const waits = openWaits();
  waits.add('pc1', 't1');
  assert.deepEqual(waits.take(listing({ pc2: ['t1'] })), []);
  assert.deepEqual(waits.take(listing({ pc1: ['t1'] })), [{ pc: 'pc1', pane: 't1' }]);
});

test('launches on two computers are both shown, in the order they were asked for', () => {
  const waits = openWaits();
  waits.add('pc2', 'a');
  waits.add('pc1', 'b');
  waits.add('pc1', 'b'); // the same answer twice waits once
  assert.deepEqual(waits.take(listing({ pc1: ['b'], pc2: ['a'] })), [{ pc: 'pc2', pane: 'a' }, { pc: 'pc1', pane: 'b' }]);
});
