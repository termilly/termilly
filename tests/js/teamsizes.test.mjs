// Tests for the heights of a team run's page (src/Termilly.Desktop/wwwroot/js/teamsizes.js): the room each part can
// take, fitting saved heights to the window, and what's saved.
// Run with: node --test tests/js/teamsizes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state, restore } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { TEAM_LEAST, mostHeight, heldHeight, resizedHeights, fittedHeights, mostAsks, savedSizes, keepResize, usualSize } = await import('../../src/Termilly.Desktop/wwwroot/js/teamsizes.js');

const NOW = { map: 300, tasks: 160, activity: 100, terminal: null };
const page = (room, more = {}) => ({ room, terminal: false, tasksOpen: true, activityOpen: true, ...more });

test('the least heights', () => {
  assert.deepEqual(TEAM_LEAST, { map: 200, tasks: 110, activity: 90, terminal: 120 });
});

test('without a terminal Tasks takes the Map\'s room, Activity Tasks\' and the Map\'s', () => {
  assert.equal(mostHeight('tasks', NOW, true), 260);
  assert.equal(mostHeight('activity', NOW, true), 250);
});

test('with Tasks folded Activity only takes the Map\'s room', () => {
  assert.equal(mostHeight('activity', { ...NOW, tasks: 34 }, false), 200);
});

test('with a terminal both take only its room', () => {
  const shown = { ...NOW, terminal: 200 };
  assert.equal(mostHeight('tasks', shown, true), 240);
  assert.equal(mostHeight('activity', shown, true), 180);
  assert.equal(mostHeight('activity', { ...NOW, terminal: 80 }, true), 100);
});

test('a dragged height stays between the least and the most', () => {
  assert.equal(heldHeight('tasks', 50, 300), 110);
  assert.equal(heldHeight('tasks', 500, 300), 300);
  assert.equal(heldHeight('activity', 200, 40), 90);
});

test('saved heights fit a smaller window and come back in a larger one', () => {
  const wanted = { tasks: 300, activity: 200 };
  assert.deepEqual(fittedHeights(wanted, page(500)), { tasks: 210, activity: 90 });
  assert.deepEqual(fittedHeights(wanted, page(1000)), wanted);
  assert.deepEqual(wanted, { tasks: 300, activity: 200 });
});

test('a terminal keeps its least, a folded part takes nothing', () => {
  assert.deepEqual(fittedHeights({ tasks: 300 }, page(620, { terminal: true })), { tasks: 210 });
  assert.deepEqual(fittedHeights({ tasks: 300, activity: 300 }, page(500, { tasksOpen: false })), { activity: 300 });
});

test('a part at its usual height gets none', () => {
  assert.deepEqual(fittedHeights({}, page(500)), {});
});

test('a drag takes its room from the right parts', () => {
  const now = { map: 200, tasks: 210, activity: 90, terminal: null };
  assert.deepEqual(resizedHeights('activity', 190, now, true), { map: 200, tasks: 110, activity: 190, terminal: null });
  assert.deepEqual(resizedHeights('activity', 250, { ...now, map: 250 }, true), { map: 200, tasks: 110, activity: 240, terminal: null });
  assert.deepEqual(resizedHeights('tasks', 300, { ...now, map: 260 }, true), { map: 200, tasks: 270, activity: 90, terminal: null });
  assert.deepEqual(resizedHeights('activity', 190, { ...now, map: 300, tasks: 34 }, false), { map: 200, tasks: 34, activity: 190, terminal: null });
  assert.deepEqual(resizedHeights('activity', 190, { ...now, terminal: 150 }, true), { map: 200, tasks: 210, activity: 120, terminal: 120 });
  assert.deepEqual(resizedHeights('tasks', 160, { ...now, terminal: 150 }, true), { map: 200, tasks: 160, activity: 90, terminal: 200 });
  assert.deepEqual(resizedHeights('activity', 90, { ...now, activity: 190 }, true), { map: 300, tasks: 210, activity: 90, terminal: null });
});

test('what a drag saved fits again as it was on the page', () => {
  restore({ version: 1, workspaces: [], teamSizes: { tasks: 210 } });
  const before = { map: 200, tasks: 210, activity: 90, terminal: null };
  keepResize(before, resizedHeights('activity', 190, before, true));
  assert.deepEqual(fittedHeights(savedSizes(), page(500)), { tasks: 110, activity: 190 });
});

test('Tasks at its usual height keeps what it was left with', () => {
  restore({ version: 1, workspaces: [] });
  const before = { map: 300, tasks: 160, activity: 100, terminal: null };
  keepResize(before, resizedHeights('activity', 120, before, true));
  assert.deepEqual(fittedHeights(savedSizes(), page(560)), { tasks: 140, activity: 120 });
});

test('too little room with usual heights: every visible part gets one', () => {
  assert.deepEqual(fittedHeights({}, page(400)), {});
  assert.deepEqual(fittedHeights({}, page(150)), { activity: 42, tasks: 36, map: 72 });
  assert.deepEqual(fittedHeights({}, page(360, { terminal: true })), { activity: 90, tasks: 110, terminal: 88, map: 72 });
  assert.deepEqual(fittedHeights({}, page(250, { terminal: true, tasksOpen: false })), { activity: 90, terminal: 88, map: 72 });
});

test('too little room: Tasks gives way before Activity, nothing below what keeps it in reach', () => {
  const wanted = { tasks: 300, activity: 200 };
  assert.deepEqual(fittedHeights(wanted, page(300)), { tasks: 110, activity: 90, map: 100 });
  assert.deepEqual(fittedHeights(wanted, page(150)), { tasks: 36, activity: 42, map: 72 });
  assert.deepEqual(fittedHeights(wanted, page(-20)), { tasks: 36, activity: 37, map: 72 });
});

test('heights are kept, and double-click forgets one', () => {
  restore({ version: 1, workspaces: [] });
  assert.deepEqual(savedSizes(), {});
  const now = { map: 400, tasks: 150, activity: 100, terminal: null };
  keepResize(now, { ...now, tasks: 180.4 });
  keepResize(now, { ...now, activity: 120 });
  usualSize('activity');
  assert.deepEqual(state.teamSizes, { tasks: 180 });
});

test('damaged saved heights are left out', () => {
  restore({ version: 1, workspaces: [], teamSizes: { tasks: 'tall', activity: -4 } });
  assert.deepEqual(savedSizes(), {});
  restore({ version: 1, workspaces: [], teamSizes: 7 });
  assert.deepEqual(savedSizes(), {});
  restore({ version: 1, workspaces: [], teamSizes: { tasks: 240 } });
  assert.deepEqual(savedSizes(), { tasks: 240 });
});

test('a drag that can\'t move the edge keeps the saved height for a larger window', () => {
  restore({ version: 1, workspaces: [], teamSizes: { tasks: 240 } });
  const before = { map: 0, tasks: 60, activity: 90, terminal: null };
  keepResize(before, resizedHeights('tasks', 120, before, true));
  assert.deepEqual(fittedHeights(savedSizes(), page(650)), { tasks: 240 });
});

test('a pixel short of the Line\'s least, the view gets all the room that is left', () => {
  const line = { tasksOpen: false, mapLeast: 229 };
  assert.deepEqual(fittedHeights({}, page(318, line)), { activity: 90, map: 228 });
  assert.deepEqual(fittedHeights({}, page(319, line)), {});
});

test('the asks over the Map leave the parts under them their least', () => {
  const parts = { terminal: true, tasksOpen: true, activityOpen: true };
  assert.equal(mostAsks(900, parts), 900 - 520);
});

test('short of that, the asks keep enough to read, and less when the headings need the room', () => {
  const parts = { terminal: false, tasksOpen: true, activityOpen: true };
  assert.equal(mostAsks(400, parts), 110);
  assert.equal(mostAsks(240, parts), 240 - 145);
  assert.equal(mostAsks(50, parts), 72);
});

test('in no room at all, every visible part stays in reach: the page scrolls to it', () => {
  const heights = fittedHeights({}, { room: 80, terminal: true, tasksOpen: true, activityOpen: true });
  assert.deepEqual(heights, { activity: 37, tasks: 36, terminal: 72, map: 72 });
  // The 240 px window with a card over folded parts: the Map and the terminal don't vanish under it.
  const folded = { terminal: true, tasksOpen: false, activityOpen: false };
  assert.equal(mostAsks(46, folded), 72);
  assert.deepEqual(fittedHeights({}, { room: 0, ...folded }), { terminal: 72, map: 72 });
});
