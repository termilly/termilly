// Tests for the sidebar's filter (src/Termilly.Desktop/wwwroot/js/sidebarfilterrules.js): which terminals a filter
// keeps in the workspace list, what it's called, and the numbers its menu shows.
// Run with: node --test tests/js/sidebarfilterrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { SHOW, KIND, NO_FILTER, keeps, isFiltering, filterLabel, countsOf, cleanedFilter, picked } = await import('../../src/Termilly.Desktop/wwwroot/js/sidebarfilterrules.js');

const claudeAsking = { activity: 'needs', agent: true };
const codexWorking = { activity: 'spin', agent: true };
const buildAt40 = { activity: 'percent', agent: false };
const copilotDone = { activity: 'done', agent: true };
const shell = { activity: null, agent: false };
const all = [claudeAsking, codexWorking, buildAt40, copilotDone, shell];

test('no filter keeps every terminal', () => {
  assert.equal(isFiltering(NO_FILTER), false);
  assert.deepEqual(all.filter(t => keeps(NO_FILTER, t)), all);
});

test('a state keeps the terminals in it: a shell at work counts as working', () => {
  assert.deepEqual(all.filter(t => keeps({ ...NO_FILTER, show: SHOW.needs }, t)), [claudeAsking]);
  assert.deepEqual(all.filter(t => keeps({ ...NO_FILTER, show: SHOW.working }, t)), [codexWorking, buildAt40]);
  assert.deepEqual(all.filter(t => keeps({ ...NO_FILTER, show: SHOW.done }, t)), [copilotDone]);
});

test('agents only and shells only, alone and with a state', () => {
  assert.deepEqual(all.filter(t => keeps({ ...NO_FILTER, kind: KIND.agents }, t)), [claudeAsking, codexWorking, copilotDone]);
  assert.deepEqual(all.filter(t => keeps({ ...NO_FILTER, kind: KIND.shells }, t)), [buildAt40, shell]);
  assert.deepEqual(all.filter(t => keeps({ show: SHOW.working, kind: KIND.shells }, t)), [buildAt40]);
});

test('the chip names what is filtered', () => {
  assert.equal(filterLabel(NO_FILTER), '');
  assert.equal(filterLabel({ show: SHOW.needs, kind: KIND.any }), 'Needs you');
  assert.equal(filterLabel({ show: SHOW.all, kind: KIND.agents }), 'Agents only');
  assert.equal(filterLabel({ show: SHOW.working, kind: KIND.shells }), 'Working, shells only');
});

test('the menu counts each choice over every terminal', () => {
  assert.deepEqual(countsOf(all), { needs: 1, working: 2, done: 1, agents: 3, shells: 2 });
});

test('picking the choice that is on turns it off', () => {
  assert.deepEqual(picked(NO_FILTER, { show: SHOW.needs }), { show: SHOW.needs, kind: KIND.any });
  assert.deepEqual(picked({ show: SHOW.needs, kind: KIND.agents }, { show: SHOW.needs }), { show: SHOW.all, kind: KIND.agents });
  assert.deepEqual(picked({ show: SHOW.needs, kind: KIND.agents }, { kind: KIND.shells }), { show: SHOW.needs, kind: KIND.shells });
  assert.deepEqual(picked({ show: SHOW.all, kind: KIND.shells }, { kind: KIND.shells }), NO_FILTER);
});

test('a saved filter that names nothing known is no filter', () => {
  assert.deepEqual(cleanedFilter(undefined), NO_FILTER);
  assert.deepEqual(cleanedFilter({ show: 'gone', kind: KIND.agents }), { show: SHOW.all, kind: KIND.agents });
  assert.deepEqual(cleanedFilter({ show: SHOW.done, kind: 7 }), { show: SHOW.done, kind: KIND.any });
});

test('team runs stay with no filter and among agents; by state only while one needs you; never among shells', async () => {
  const { keepsRuns } = await import('../../src/Termilly.Desktop/wwwroot/js/sidebarfilterrules.js');
  assert.equal(keepsRuns(NO_FILTER, 0), true);
  assert.equal(keepsRuns({ show: SHOW.all, kind: KIND.agents }, 0), true);
  assert.equal(keepsRuns({ show: SHOW.all, kind: KIND.shells }, 2), false);
  assert.equal(keepsRuns({ show: SHOW.needs, kind: KIND.any }, 2), true);
  assert.equal(keepsRuns({ show: SHOW.needs, kind: KIND.any }, 0), false);
  assert.equal(keepsRuns({ show: SHOW.working, kind: KIND.any }, 2), false);
});
