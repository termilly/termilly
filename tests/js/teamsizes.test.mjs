// Tests for the heights of a team run's page (src/Termilly.Desktop/wwwroot/js/teamsizes.js): the room each part can
// take, fitting saved heights to the window, and what's saved.
// Run with: node --test tests/js/teamsizes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state, restore } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { TEAM_LEAST, mostHeight, heldHeight, fittedHeights, savedSizes, keepSize, usualSize } = await import('../../src/Termilly.Desktop/wwwroot/js/teamsizes.js');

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

test('too little room: Tasks gives way before Activity, nothing below 0', () => {
  const wanted = { tasks: 300, activity: 200 };
  assert.deepEqual(fittedHeights(wanted, page(300)), { tasks: 110, activity: 90 });
  assert.deepEqual(fittedHeights(wanted, page(150)), { tasks: 60, activity: 90 });
  assert.deepEqual(fittedHeights(wanted, page(-20)), { tasks: 0, activity: 0 });
});

test('heights are kept, and double-click forgets one', () => {
  restore({ version: 1, workspaces: [] });
  assert.deepEqual(savedSizes(), {});
  keepSize('tasks', 180.4);
  keepSize('activity', 120);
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
