// Tests for what the half moon of a sleeping agent says (src/Termilly.Desktop/wwwroot/js/store.js activityOf).
// Run with: node --test tests/js/asleep.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { activityOf } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const asleep = (more = {}) => activityOf(/** @type {any} */ ({ id: 't1', hibernated: { session: 's', at: 0, folder: null, kind: 'claude' }, ...more }));

test('a hidden terminal\'s agent says it sleeps to save memory, and that showing the terminal continues it', () => {
  assert.deepEqual(asleep({ setAside: 1 }), { kind: 'hibernated', title: 'Asleep to save memory. Show it to continue the conversation.' });
});

test('one asleep in a terminal that isn\'t hidden is opened, not shown', () => {
  assert.deepEqual(asleep(), { kind: 'hibernated', title: 'Asleep to save memory. Open it to continue the conversation.' });
});
