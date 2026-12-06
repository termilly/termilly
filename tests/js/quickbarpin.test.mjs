// Tests for quickbarpin.js: a title bar button's right-click offers to pin it to the Quick bar, or to unpin it when
// it's there already.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pinEntry, PIN_LABEL, UNPIN_LABEL } from '../../src/Termilly.Desktop/wwwroot/js/quickbarpin.js';

const ICON = '<svg></svg>';

/** An entry for a button that's pinned or not, and what picking it did. @param {boolean} pinned */
function entryFor(pinned) {
  /** @type {string[]} */
  const done = [];
  const entry = pinEntry({ pinned, icon: ICON, pin: () => done.push('pin'), unpin: () => done.push('unpin') });
  return { entry, done };
}

test('a button that isn\'t on the Quick bar offers to pin it, and picking that pins it', () => {
  const { entry, done } = entryFor(false);
  assert.equal(entry.label, 'Pin to the Quick bar');
  assert.equal(entry.label, PIN_LABEL);
  assert.equal(entry.icon, ICON);
  entry.action();
  assert.deepEqual(done, ['pin']);
});

test('a button already on the Quick bar offers to unpin it, and picking that takes it off', () => {
  const { entry, done } = entryFor(true);
  assert.equal(entry.label, 'Unpin from the Quick bar');
  assert.equal(entry.label, UNPIN_LABEL);
  assert.equal(entry.icon, ICON);
  entry.action();
  assert.deepEqual(done, ['unpin']);
});
