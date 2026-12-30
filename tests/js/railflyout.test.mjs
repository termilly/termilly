// The icon rail's flyout: level with its workspace's tile, and which workspace it shows while pinned (src/Termilly.Desktop/
// wwwroot/js/railflyoutrules.js); and the sidebar's three forms (js/sidebarform.js).
// Run with: node --test tests/js/railflyout.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { placeFlyout, pinnedOn } = await import(`${js}/railflyoutrules.js`);
const { state } = await import(`${js}/store.js`);
const { sidebarForm, toggleSidebar, minimizeSidebar, SIDEBAR_FORM } = await import(`${js}/sidebarform.js`);

const rail = { left: 7, top: 80, bottom: 700 };
const tile = (/** @type {number} */ top) => ({ left: 14, top, bottom: top + 32 });
const placed = (/** @type {number} */ top, height = 120) => placeFlyout({ tile: tile(top), rail, edge: 57, height, windowHeight: 800 });

test('its top is the tile’s, and the tile reaches its edge', () => {
  assert.deepEqual(placed(100), { top: 100, level: true, joined: true, tabTop: 0, tabWidth: 43 });
});

test('too tall to start there, it moves up and stays joined where the tile is', () => {
  assert.deepEqual(placed(600, 300), { top: 492, level: false, joined: true, tabTop: 108, tabWidth: 43 });
});

test('a tile scrolled out of the rail is not joined', () => {
  assert.equal(placed(60).joined, false);
  assert.equal(placed(60).level, false);
});

const follow = (/** @type {any} */ on) => pinnedOn({ pinned: 'a', before: 'a', active: 'a', exists: () => true, ...on });

test('pinned, it stays on its workspace until the user goes to another or closes it', () => {
  assert.equal(follow({ before: 'b', active: 'b' }), 'a');
  assert.equal(follow({ before: 'a', active: 'b' }), 'b');
  assert.equal(follow({ before: 'b', active: 'b', exists: (/** @type {string} */ id) => id !== 'a' }), 'b');
  assert.equal(follow({ active: null }), 'a');
});

test('the sidebar goes from open or the rail to a line, and Ctrl+Shift+B opens it from there', () => {
  state.sidebar = /** @type {any} */ ({ open: true });
  minimizeSidebar();
  assert.equal(sidebarForm(), SIDEBAR_FORM.line);
  toggleSidebar();
  assert.equal(sidebarForm(), SIDEBAR_FORM.open);
  toggleSidebar();
  assert.equal(sidebarForm(), SIDEBAR_FORM.rail);
  assert.equal('line' in state.sidebar, false);
});
