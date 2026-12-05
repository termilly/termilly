// Tests for each computer's kind and its icon (src/Termilly.Desktop/wwwroot/js/machines.js): what it said, kept while
// it's away, and a kind picked by hand winning over both.
// Run with: node --test tests/js/machines.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load; the host's messages go nowhere.
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { kindOf, kindMenu, machineIcon, THIS_PC } = await import('../../src/Termilly.Desktop/wwwroot/js/machines.js');
const { state } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { DEVICE_KIND } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

test('a paired computer is what it says, and stays that while it says nothing (offline)', () => {
  state.machines = { picks: {}, seen: {} };
  assert.equal(kindOf('pc1', DEVICE_KIND.laptop), DEVICE_KIND.laptop);
  assert.equal(kindOf('pc1', undefined), DEVICE_KIND.laptop);
  assert.equal(state.machines.seen.pc1, DEVICE_KIND.laptop);
});

test('one that never said is a plain computer, and junk it sends is ignored', () => {
  state.machines = { picks: {}, seen: {} };
  assert.equal(kindOf('pc2'), DEVICE_KIND.unknown);
  assert.equal(kindOf('pc2', 'toaster'), DEVICE_KIND.unknown);
});

test('a kind picked by hand wins over what it says', () => {
  state.machines = { picks: { pc1: DEVICE_KIND.server }, seen: {} };
  assert.equal(kindOf('pc1', DEVICE_KIND.laptop), DEVICE_KIND.server);
});

test('what a computer says is still kept while a kind picked by hand is shown, for Automatic to go back to', () => {
  state.machines = { picks: { pc1: DEVICE_KIND.server }, seen: { pc1: DEVICE_KIND.desktop } };
  assert.equal(kindOf('pc1', DEVICE_KIND.laptop), DEVICE_KIND.server);
  assert.equal(state.machines.seen.pc1, DEVICE_KIND.laptop);
});

test('Show as offers Automatic with what it said, then each kind, the picked one ticked', () => {
  state.machines = { picks: { pc1: DEVICE_KIND.desktop }, seen: {} };
  const rows = /** @type {any[]} */ (/** @type {any} */ (kindMenu('pc1', DEVICE_KIND.laptop)).submenu());
  assert.deepEqual(rows.map(r => r.label), ['Automatic (Laptop)', 'Desktop', 'Laptop', 'Server', 'Cloud', 'Computer']);
  assert.deepEqual(rows.filter(r => r.picked).map(r => r.label), ['Desktop']);
  rows[0].action();
  assert.equal(kindOf('pc1', DEVICE_KIND.laptop), DEVICE_KIND.laptop);
});

test('this computer is a plain computer until the host says, and can be picked by hand', () => {
  state.machines = { picks: {}, seen: {} };
  assert.equal(kindOf(THIS_PC), DEVICE_KIND.unknown);
  state.machines.picks[THIS_PC] = DEVICE_KIND.laptop;
  assert.equal(kindOf(THIS_PC), DEVICE_KIND.laptop);
});

test('every kind has an icon of its own, drawn on the 16px grid', () => {
  const icons = DEVICE_KIND.all.map(machineIcon);
  assert.equal(new Set(icons).size, DEVICE_KIND.all.length);
  for (const icon of icons) assert.match(icon, /viewBox="0 0 16 16"/);
  assert.equal(machineIcon('toaster'), machineIcon(DEVICE_KIND.unknown));
});
