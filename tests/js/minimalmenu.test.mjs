// Tests for minimalmenu.js: the rows of the menus on Minimal's buttons, and how their parts are put together.
import './domstub.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const JS = '../../src/Termilly.Desktop/wwwroot/js';
const { placeRows, dockRows, minimalMenu } = await import(`${JS}/minimalmenu.js`);
const { pinEntry, PIN_LABEL, UNPIN_LABEL } = await import(`${JS}/quickbarpin.js`);
const { SEPARATOR } = await import(`${JS}/popups.js`);

const PLACES = ['Buttons in the strip', 'Buttons in a floating dock'];
const DOCK_ROWS = ['Top', 'Bottom', 'Left', 'Right', '-', 'Hide when not in use'];

const labels = items => items.map(i => (i === SEPARATOR ? '-' : i.label));
const place = inStrip => placeRows(inStrip, () => {});
const dock = () => dockRows({ side: 'left', hides: false, set: () => {} });
const pin = pinned => pinEntry({ pinned, icon: '', pin: () => {}, placeNow: () => 0, removeAt: () => {} });

test('the place choice marks where the buttons are, and a pick says where to put them', () => {
  const picked = [];
  const rows = placeRows(false, value => picked.push(value));
  assert.deepEqual(rows.map(r => r.picked), [false, true]);
  for (const r of rows) r.action();
  assert.deepEqual(picked, ['strip', 'dock']);
});

test('the dock\'s rows mark the side and the hiding, and a pick says what changes', () => {
  const changes = [];
  const rows = dockRows({ side: 'left', hides: false, set: change => changes.push(change) });
  assert.deepEqual(labels(rows), DOCK_ROWS);
  assert.equal(rows[2].picked, true);
  assert.equal(rows.at(-1).checked, false);
  rows[1].action();
  rows.at(-1).action();
  assert.deepEqual(changes, [{ side: 'bottom' }, { hide: true }]);
});

test('a button in the dock: pin or unpin, the places, then the dock\'s rows', () => {
  assert.deepEqual(labels(minimalMenu({ pin: pin(false), place: place(false), dock: dock() })), [PIN_LABEL, '-', ...PLACES, '-', ...DOCK_ROWS]);
  assert.deepEqual(labels(minimalMenu({ pin: pin(true), place: place(false), dock: dock() })), [UNPIN_LABEL, '-', ...PLACES, '-', ...DOCK_ROWS]);
});

test('a button in the strip: pin or unpin, then the places', () => {
  assert.deepEqual(labels(minimalMenu({ pin: pin(false), place: place(true) })), [PIN_LABEL, '-', ...PLACES]);
  assert.deepEqual(labels(minimalMenu({ pin: pin(true), place: place(true) })), [UNPIN_LABEL, '-', ...PLACES]);
});

test('a button the Quick bar can\'t hold has no pin row, and no line first', () => {
  assert.deepEqual(labels(minimalMenu({ place: place(true) })), PLACES);
  assert.deepEqual(labels(minimalMenu({ place: place(false), dock: dock() })), [...PLACES, '-', ...DOCK_ROWS]);
});

test('parts that are missing or empty leave no line behind', () => {
  assert.deepEqual(labels(minimalMenu({ dock: dock() })), DOCK_ROWS);
  assert.deepEqual(labels(minimalMenu({ pin: pin(false), place: [] })), [PIN_LABEL]);
  assert.deepEqual(minimalMenu({}), []);
});
