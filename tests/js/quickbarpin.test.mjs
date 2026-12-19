// Tests for quickbarpin.js: a title bar button's right-click offers to pin it to the Quick bar, or to unpin it when
// it's there already.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pinEntry, PIN_LABEL, UNPIN_LABEL } from '../../src/Termilly.Desktop/wwwroot/js/quickbarpin.js';

const ICON = '<svg></svg>';
const BUTTON = 'notepad';

/**
 * An entry for a button over a Quick bar holding these, as js/quickbar.js makes it: where it is looked up when asked.
 * @param {string[]} row
 */
function entryOver(row) {
  const entry = pinEntry({
    pinned: row.includes(BUTTON), icon: ICON, pin: () => row.push(BUTTON),
    placeNow: () => row.indexOf(BUTTON), removeAt: i => row.splice(i, 1),
  });
  return entry;
}

test('a button that isn\'t on the Quick bar offers to pin it, and picking that pins it', () => {
  const row = ['history'];
  const entry = entryOver(row);
  assert.equal(entry.label, 'Pin to the Quick bar');
  assert.equal(entry.label, PIN_LABEL);
  assert.equal(entry.icon, ICON);
  entry.action();
  assert.deepEqual(row, ['history', BUTTON]);
});

test('a button already on the Quick bar offers to unpin it, and picking that takes it off', () => {
  const row = ['history', BUTTON, 'discovered'];
  const entry = entryOver(row);
  assert.equal(entry.label, 'Unpin from the Quick bar');
  assert.equal(entry.label, UNPIN_LABEL);
  assert.equal(entry.icon, ICON);
  entry.action();
  assert.deepEqual(row, ['history', 'discovered']);
});

test('unpinning looks up where the button is when picked, not when the menu opened', () => {
  const row = ['history', BUTTON, 'discovered'];
  const entry = entryOver(row);
  row.unshift('theme');
  entry.action();
  assert.deepEqual(row, ['theme', 'history', 'discovered']);
});

test('unpinning a button that left the Quick bar while its menu was open leaves the others alone', () => {
  const row = ['history', BUTTON, 'discovered'];
  const entry = entryOver(row);
  row.splice(row.indexOf(BUTTON), 1);
  entry.action();
  assert.deepEqual(row, ['history', 'discovered']);
});
