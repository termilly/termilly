// Tests for toolbarmenu.js: the toolbar's right-click menu has the same rows in every layout and Toolbar style; what the
// one in use doesn't have is greyed out.
// Run with: node --test tests/js/toolbarmenu.test.mjs
import './domstub.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const JS = '../../src/Termilly.Desktop/wwwroot/js';
const { toolbarMenu } = await import(`${JS}/toolbarmenu.js`);
const { pinEntry, PIN_LABEL } = await import(`${JS}/quickbarpin.js`);
const { SEPARATOR } = await import(`${JS}/popups.js`);
const { state } = await import(`${JS}/store.js`);

const ROWS = ['Normal', 'Minimal', '-', 'Title bar', 'Minimal’s buttons', 'Quick bar in Minimal'];
const pin = pinEntry({ pinned: false, icon: '', pin: () => {}, placeNow: () => 0, removeAt: () => {} });
const set = (/** @type {Record<string, unknown>} */ values) => { state.settings.interface = { ...state.settings.interface, ...values }; };
/** @param {any[]} items */
const labels = items => items.map(i => (i === SEPARATOR ? '-' : i.label));
/** @param {any[]} items @param {string} label */
const row = (items, label) => items.find(i => i.label === label);
/** @param {any[]} items */
const greyed = items => items.filter(i => i.disabled).map(i => i.label);
/** @param {any[]} items */
const picked = items => items.filter(i => i.picked).map(i => i.label);

const VIEWS = [
  { layout: 'normal', hideTitleBar: false }, ...['floating', 'full', 'icon'].map(toolbarStyle => ({ layout: 'normal', hideTitleBar: true, toolbarStyle })),
  { layout: 'minimal', minimalButtons: 'strip' }, { layout: 'minimal', minimalButtons: 'dock' },
];

test('every view has the same rows, with pinning first on a button', () => {
  for (const view of VIEWS) {
    set(view);
    assert.deepEqual(labels(toolbarMenu()), ROWS, JSON.stringify(view));
    assert.deepEqual(labels(toolbarMenu(null)), ROWS);
    assert.deepEqual(labels(toolbarMenu(pin)), [PIN_LABEL, '-', ...ROWS]);
  }
});

test('the layout in use is picked, and the other one\'s rows are greyed out', () => {
  set({ layout: 'normal' });
  assert.deepEqual([picked(toolbarMenu()), greyed(toolbarMenu())], [['Normal'], ['Minimal’s buttons', 'Quick bar in Minimal']]);
  row(toolbarMenu(), 'Minimal').action();
  assert.deepEqual([picked(toolbarMenu()), greyed(toolbarMenu())], [['Minimal'], ['Title bar']]);
  row(toolbarMenu(), 'Normal').action();
  assert.equal(state.settings.interface.layout, 'normal');
});

test('Title bar: always shown, or hidden in one of the Toolbar styles', () => {
  set({ layout: 'normal', hideTitleBar: false, toolbarStyle: 'full' });
  const rows = () => row(toolbarMenu(), 'Title bar').submenu();
  assert.deepEqual(labels(rows()), ['Always shown', 'Floating', 'Full width', 'Workspace icon']);
  assert.deepEqual(picked(rows()), ['Always shown']);
  row(rows(), 'Workspace icon').action();
  assert.deepEqual([state.settings.interface.hideTitleBar, state.settings.interface.toolbarStyle], [true, 'icon']);
  assert.deepEqual(picked(rows()), ['Workspace icon']);
  row(rows(), 'Always shown').action();
  assert.equal(state.settings.interface.hideTitleBar, false);
});

test('Minimal\'s buttons: the strip or the dock, whose edge and hiding wait for it', () => {
  set({ layout: 'minimal', minimalButtons: undefined });
  const rows = () => row(toolbarMenu(), 'Minimal’s buttons').submenu();
  const edges = ['Top', 'Bottom', 'Left', 'Right'];
  assert.deepEqual(labels(rows()), ['Buttons in the strip', 'Buttons in a floating dock', '-', ...edges, '-', 'Hide when not in use']);
  assert.deepEqual([picked(rows()), greyed(rows())], [['Buttons in the strip', 'Top'], [...edges, 'Hide when not in use']]);
  row(rows(), 'Buttons in a floating dock').action();
  row(rows(), 'Left').action();
  row(rows(), 'Hide when not in use').action();
  assert.deepEqual([picked(rows()), greyed(rows())], [['Buttons in a floating dock', 'Left'], []]);
  assert.deepEqual(state.dock, { side: 'left', hide: false });
});

test('Quick bar in Minimal turns on and off', () => {
  set({ layout: 'minimal', minimalQuickBar: undefined });
  assert.equal(row(toolbarMenu(), 'Quick bar in Minimal').checked, true);
  row(toolbarMenu(), 'Quick bar in Minimal').action();
  assert.equal(state.settings.interface.minimalQuickBar, false);
});
