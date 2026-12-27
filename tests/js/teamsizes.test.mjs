// Tests for the heights of a team run's page (src/Termilly.Desktop/wwwroot/js/teamsizes.js): the room each part can
// take, fitting saved heights to the window, and what's saved.
// Run with: node --test tests/js/teamsizes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state, restore } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { TEAM_LEAST, mostHeight, heldHeight, resizedHeights, fittedHeights, mostAsks, savedSizes, keepResize, usualSize } = await import('../../src/Termilly.Desktop/wwwroot/js/teamsizes.js');

const NOW = { map: 300, lists: 160, terminal: null };
const page = (room, more = {}) => ({ room, terminal: false, listsOpen: true, ...more });

test('the least heights', () => {
  assert.deepEqual(TEAM_LEAST, { map: 200, lists: 110, terminal: 120 });
});

test('the lists take the Map\'s room, or only the terminal\'s when one is shown', () => {
  assert.equal(mostHeight(NOW), 260);
  assert.equal(mostHeight({ ...NOW, terminal: 200 }), 240);
  assert.equal(mostHeight({ ...NOW, terminal: 80 }), 160);
  assert.equal(mostHeight({ ...NOW, mapLeast: 230 }), 230);
});

test('a dragged height stays between the least and the most', () => {
  assert.equal(heldHeight(50, 300), 110);
  assert.equal(heldHeight(500, 300), 300);
  assert.equal(heldHeight(200, 40), 110);
});

test('a saved height fits a smaller window and comes back in a larger one', () => {
  const wanted = { lists: 300 };
  assert.deepEqual(fittedHeights(wanted, page(400)), { lists: 200 });
  assert.deepEqual(fittedHeights(wanted, page(1000)), wanted);
  assert.deepEqual(wanted, { lists: 300 });
});

test('a terminal keeps its least; folded lists, or lists at their usual height, get none', () => {
  assert.deepEqual(fittedHeights({ lists: 300 }, page(520, { terminal: true })), { lists: 200 });
  assert.deepEqual(fittedHeights({ lists: 300 }, page(500, { listsOpen: false })), {});
  assert.deepEqual(fittedHeights({}, page(500)), {});
});

test('a drag takes its room from the terminal when shown, else from the Map', () => {
  assert.deepEqual(resizedHeights(190, NOW), { map: 270, lists: 190, terminal: null });
  assert.deepEqual(resizedHeights(400, NOW), { map: 200, lists: 260, terminal: null });
  assert.deepEqual(resizedHeights(50, NOW), { map: 350, lists: 110, terminal: null });
  assert.deepEqual(resizedHeights(400, { ...NOW, terminal: 150 }), { map: 300, lists: 190, terminal: 120 });
});

test('too little room: the Map gives way, then the terminal; the lists keep their least', () => {
  assert.deepEqual(fittedHeights({ lists: 300 }, page(250)), { lists: 110, map: 140 });
  assert.deepEqual(fittedHeights({}, page(150)), { lists: 110, map: 72 });
  assert.deepEqual(fittedHeights({}, page(270, { terminal: true })), { lists: 110, terminal: 88, map: 72 });
  assert.deepEqual(fittedHeights({}, page(-20, { terminal: true })), { lists: 110, terminal: 72, map: 72 });
});

test('the height is kept, and a double-click forgets it', () => {
  restore({ version: 1, workspaces: [] });
  assert.deepEqual(savedSizes(), {});
  keepResize(NOW, resizedHeights(180, NOW));
  assert.deepEqual(state.teamSizes, { lists: 180 });
  usualSize();
  assert.deepEqual(state.teamSizes, {});
});

test('damaged saved heights are left out, and one from before the lists shared a row changes nothing', () => {
  restore({ version: 1, workspaces: [], teamSizes: { lists: 'tall' } });
  assert.deepEqual(savedSizes(), {});
  restore({ version: 1, workspaces: [], teamSizes: 7 });
  assert.deepEqual(savedSizes(), {});
  restore({ version: 1, workspaces: [], teamSizes: { lists: 240 } });
  assert.deepEqual(savedSizes(), { lists: 240 });
  restore({ version: 1, workspaces: [], teamSizes: { tasks: 300, activity: 200 } });
  assert.deepEqual(fittedHeights(savedSizes(), page(1000)), {});
});

test('a drag that can\'t move the edge keeps the saved height for a larger window', () => {
  restore({ version: 1, workspaces: [], teamSizes: { lists: 240 } });
  const before = { map: 0, lists: 60, terminal: null };
  keepResize(before, resizedHeights(120, before));
  assert.deepEqual(fittedHeights(savedSizes(), page(650)), { lists: 240 });
});

test('a pixel short of the Line\'s least, the view gets all the room that is left', () => {
  assert.deepEqual(fittedHeights({}, page(338, { mapLeast: 229 })), { lists: 110, map: 228 });
  assert.deepEqual(fittedHeights({}, page(339, { mapLeast: 229 })), {});
});

test('the asks over the Map leave the parts under them their least; short of that, enough to read', () => {
  assert.equal(mostAsks(900, { terminal: true, listsOpen: true }), 900 - 430);
  assert.equal(mostAsks(320, { terminal: false, listsOpen: true }), 110);
  assert.equal(mostAsks(280, { terminal: false, listsOpen: true }), 280 - 182);
  assert.equal(mostAsks(50, { terminal: false, listsOpen: true }), 72);
});

test('in no room at all, every visible part stays in reach: the page scrolls to it', () => {
  // The 240 px window with a card over folded parts: the Map and the terminal don't vanish under it.
  const folded = { terminal: true, listsOpen: false };
  assert.equal(mostAsks(46, folded), 72);
  assert.deepEqual(fittedHeights({}, { room: 0, ...folded }), { terminal: 72, map: 72 });
});
