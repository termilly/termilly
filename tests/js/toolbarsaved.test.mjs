// Tests for where the title bar's buttons start (src/Termilly.Desktop/wwwroot/js/store.js restore, js/barplace.js): on a
// new installation, left of the search box, New terminal and the splits first; a setup from before keeps its own.
// Run with: node --test tests/js/toolbarsaved.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state, restore } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { placeOf, sequenceOf, FRESH_PLACE } = await import('../../src/Termilly.Desktop/wwwroot/js/barplace.js');

const LEFT = { side: 'top', beside: 'left', at: 0 };

test('a new installation starts with every button left of the search box, New terminal and the splits first', () => {
  assert.deepEqual(FRESH_PLACE, LEFT);
  assert.equal(restore(null), false);
  assert.deepEqual(placeOf(state.toolbar), LEFT);
  assert.deepEqual(placeOf(state.toolPlaces.terminal), LEFT);
  assert.deepEqual(sequenceOf(state.toolOrder, ['terminal', 'rest']), ['terminal', 'rest']);
});

test('a setup from before that never moved them keeps them right of the search box', () => {
  state.toolbar = {};
  state.toolPlaces = {};
  restore({ version: 1, workspaces: [] });
  assert.deepEqual(placeOf(state.toolbar), { side: 'top', beside: 'right', at: 1 });
  assert.equal(state.toolPlaces.terminal, undefined);
});

test('a setup from before keeps where it put them', () => {
  restore({ version: 1, workspaces: [], toolbar: { side: 'bottom', at: 0.5 }, toolPlaces: { terminal: { side: 'left', at: 0 } } });
  assert.equal(placeOf(state.toolbar).side, 'bottom');
  assert.equal(placeOf(state.toolPlaces.terminal).side, 'left');
});
