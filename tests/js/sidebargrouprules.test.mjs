// Tests for the groups under the workspace list (src/Termilly.Desktop/wwwroot/js/sidebargrouprules.js): which show,
// which are folded, and what the menu's switches do.
// Run with: node --test tests/js/sidebargrouprules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { GROUP, GROUP_ORDER, GROUP_TITLE, DEFAULT_GROUPS, cleanedGroups, withShown, withFolded, withAllFolded, allFolded, groupsToDraw } = await import('../../src/Termilly.Desktop/wwwroot/js/sidebargrouprules.js');

test('six groups, each with a title, in the menu\'s order', () => {
  assert.deepEqual(GROUP_ORDER, [GROUP.waiting, GROUP.coming, GROUP.runs, GROUP.ports, GROUP.changes, GROUP.closed]);
  assert.deepEqual(GROUP_ORDER.map(id => GROUP_TITLE[id]), ['Waiting for you', 'Coming up', 'Team runs', 'Open ports', 'Not committed', 'Recently closed Agents']);
});

test('a saved choice keeps only groups that exist; none saved is the default', () => {
  assert.deepEqual(cleanedGroups(undefined), DEFAULT_GROUPS);
  assert.deepEqual(cleanedGroups({ shown: [GROUP.ports, 'gone'], folded: ['gone', GROUP.ports], hideEmpty: false }), { shown: [GROUP.ports], folded: [GROUP.ports], hideEmpty: false });
});

test('a tick shows a group and another takes it away, kept in the menu\'s order', () => {
  const some = { shown: [GROUP.closed], folded: [], hideEmpty: true };
  assert.deepEqual(withShown(some, GROUP.waiting).shown, [GROUP.waiting, GROUP.closed]);
  assert.deepEqual(withShown(some, GROUP.closed).shown, []);
});

test('a heading folds its group and opens it again', () => {
  const some = { shown: [GROUP.ports], folded: [], hideEmpty: true };
  assert.deepEqual(withFolded(some, GROUP.ports).folded, [GROUP.ports]);
  assert.deepEqual(withFolded(withFolded(some, GROUP.ports), GROUP.ports).folded, []);
});

test('Fold all folds every shown group, and opens them all when all are folded', () => {
  const some = { shown: [GROUP.waiting, GROUP.ports], folded: [GROUP.ports], hideEmpty: true };
  assert.equal(allFolded(some), false);
  const folded = withAllFolded(some);
  assert.deepEqual(folded.folded, [GROUP.waiting, GROUP.ports]);
  assert.equal(allFolded(folded), true);
  assert.deepEqual(withAllFolded(folded).folded, []);
  assert.equal(allFolded({ shown: [], folded: [], hideEmpty: true }), false, 'nothing shown is nothing folded');
});

test('the groups drawn: the shown ones in order, an empty one left out while Hide when empty is on', () => {
  const rows = { [GROUP.waiting]: 2, [GROUP.runs]: 0, [GROUP.ports]: 3 };
  const count = id => rows[id] ?? 0;
  const some = { shown: [GROUP.waiting, GROUP.runs, GROUP.ports], folded: [GROUP.ports], hideEmpty: true };
  assert.deepEqual(groupsToDraw(some, count), [{ id: GROUP.waiting, count: 2, open: true }, { id: GROUP.ports, count: 3, open: false }]);
  assert.deepEqual(groupsToDraw({ ...some, hideEmpty: false }, count).map(g => g.id), [GROUP.waiting, GROUP.runs, GROUP.ports]);
});
