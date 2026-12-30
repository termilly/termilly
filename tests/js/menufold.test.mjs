// Tests for the terminal menu's More/Less line (src/Termilly.Desktop/wwwroot/js/tabmenu.js, popups.js): it shows or hides
// the menu's middle, for every terminal, and leaves the menu open; pinned entries keep their buttons either way.
// Run with: node --test tests/js/menufold.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { copied, menuLabels, menuShape, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { closeAll, SEPARATOR } = await import(`${js}/popups.js`);
const { openTabMenu, tabMenuEntries } = await import(`${js}/tabmenu.js`);

const FIRST_HIDDEN = 'Move to workspace';
const terminal = () => /** @type {any} */ ({ id: 'mf1', wsId: 'w1', tags: [], view: { el: globalThis.document.createElement('div') }, agent: null });

beforeEach(() => {
  closeAll();
  closeMenus();
  state.paneBar = {};
});

test('the menu opens with everything shown, as before, and Less on the line over the middle', () => {
  openTabMenu(terminal(), { x: 5, y: 5 });
  const labels = menuLabels();
  assert.equal(labels[labels.indexOf(FIRST_HIDDEN) - 1], 'Less');
  assert.ok(labels.includes('Terminal ID: mf1'));
});

test('folded, only the entries over the line and the last group are left, for any terminal', () => {
  state.paneBar = { menuFolded: true };
  openTabMenu(terminal(), { x: 5, y: 5 });
  assert.deepEqual(menuShape(), ['Rename', 'Tags', 'To do', 'More', 'Restart', 'Hide', 'Close']);
});

test('the fold keeps what else the title bars have', () => {
  state.paneBar = { pins: { terminal: ['move'] }, menuFolded: true };
  assert.ok(tabMenuEntries(terminal()).some(e => e !== SEPARATOR && e.id === 'move'), 'a pinned entry is found while folded');
});

test('the entries themselves have no fold: title bar buttons and other menus read them', () => {
  assert.ok(tabMenuEntries(terminal()).every(e => e === SEPARATOR || e.folds === undefined));
});

test('Terminal ID copies the id itself, with no submenu', async () => {
  const entry = /** @type {any} */ (tabMenuEntries(terminal()).find(e => e !== SEPARATOR && e.id === 'terminalId'));
  assert.equal(entry.submenu, undefined);
  await entry.action();
  assert.deepEqual(copied.slice(-1), ['mf1']);
});
