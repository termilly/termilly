// Tests for the groups under the workspace list (src/Termilly.Desktop/wwwroot/js/sidebargrouprules.js): which show,
// which are folded, and what the menu's switches do.
// Run with: node --test tests/js/sidebargrouprules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { GROUP, GROUP_ORDER, GROUP_TITLE, DEFAULT_GROUPS, cleanedGroups, withShown, withFolded, withAllFolded, allFolded, groupsToDraw, withMoved, withByWorkspace, withAllByWorkspace, allByWorkspace, sectionsOf } = await import('../../src/Termilly.Desktop/wwwroot/js/sidebargrouprules.js');

/** The terminals in a state or of a kind. */
const TERMINALS = [GROUP.working, GROUP.done, GROUP.agents, GROUP.shells];

test('twelve groups, each with a title, in the menu\'s order', () => {
  assert.deepEqual(GROUP_ORDER, [GROUP.waiting, GROUP.working, GROUP.done, GROUP.agents, GROUP.shells, GROUP.windows, GROUP.coming, GROUP.runs, GROUP.pulls, GROUP.ports, GROUP.changes, GROUP.closed]);
  assert.deepEqual(GROUP_ORDER.map(id => GROUP_TITLE[id]), ['Waiting for you', 'Working', 'Done', 'Agents', 'Shells', 'Windows', 'Coming up', 'Team runs', 'Pull requests', 'Open ports', 'Not committed', 'Recently closed Agents']);
});

test('a saved choice keeps only groups that exist; none saved is the default', () => {
  assert.deepEqual(cleanedGroups(undefined), DEFAULT_GROUPS);
  assert.deepEqual(cleanedGroups({ shown: [GROUP.ports, 'gone'], folded: ['gone', GROUP.ports], hideEmpty: false }), { shown: [GROUP.ports], folded: [GROUP.ports], hideEmpty: false, order: GROUP_ORDER, byWorkspace: [] });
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

test('each group is grouped by workspace on its own, and all that show at once', () => {
  const some = cleanedGroups({ shown: [GROUP.waiting, GROUP.closed], byWorkspace: ['gone', GROUP.ports] });
  assert.deepEqual(some.byWorkspace, [GROUP.ports]);
  const one = withByWorkspace(some, GROUP.closed);
  assert.deepEqual(one.byWorkspace, [GROUP.ports, GROUP.closed]);
  assert.equal(allByWorkspace(one), false);
  const all = withAllByWorkspace(one);
  assert.equal(allByWorkspace(all), true);
  assert.deepEqual(all.byWorkspace, [GROUP.waiting, GROUP.ports, GROUP.closed], 'a group that does not show keeps its own');
  assert.deepEqual(withAllByWorkspace(all).byWorkspace, [GROUP.ports]);
  assert.equal(allByWorkspace(cleanedGroups({ shown: [] })), false);
});

test('rows by workspace: those in none first, then each workspace once, in the order its first row comes', () => {
  const a = { id: 'a', name: 'api' }, b = { id: 'b', name: 'web' };
  const rows = [{ n: 1, place: b }, { n: 2, place: a }, { n: 3 }, { n: 4, place: b }];
  const { loose, sections } = sectionsOf(rows);
  assert.deepEqual(loose.map(r => r.n), [3]);
  assert.deepEqual(sections.map(s => [s.place.name, s.rows.map(r => r.n)]), [['web', [1, 4]], ['api', [2]]]);
});

test('the groups drawn: the shown ones in order, an empty one left out while Hide when empty is on', () => {
  const rows = { [GROUP.waiting]: 2, [GROUP.runs]: 0, [GROUP.ports]: 3 };
  const count = id => rows[id] ?? 0;
  const some = { shown: [GROUP.waiting, GROUP.runs, GROUP.ports], folded: [GROUP.ports], hideEmpty: true };
  assert.deepEqual(groupsToDraw(some, count), [{ id: GROUP.waiting, count: 2, open: true }, { id: GROUP.ports, count: 3, open: false }]);
  assert.deepEqual(groupsToDraw({ ...some, hideEmpty: false }, count).map(g => g.id), [GROUP.waiting, GROUP.runs, GROUP.ports]);
});

test('a saved order is kept; groups it misses go at the end, unknown ones are left out', () => {
  const order = [GROUP.closed, 'gone', GROUP.runs];
  assert.deepEqual(cleanedGroups({ shown: [], order }).order, [GROUP.closed, GROUP.runs, GROUP.waiting, ...TERMINALS, GROUP.windows, GROUP.coming, GROUP.pulls, GROUP.ports, GROUP.changes]);
  assert.deepEqual(cleanedGroups({ shown: [] }).order, GROUP_ORDER, 'a choice saved before groups could move keeps the menu\'s order');
});

test('a dragged group goes before the one it is dropped on, or last', () => {
  const some = cleanedGroups({ shown: [GROUP.waiting, GROUP.runs, GROUP.closed] });
  assert.deepEqual(withMoved(some, GROUP.closed, GROUP.waiting).order, [GROUP.closed, GROUP.waiting, ...TERMINALS, GROUP.windows, GROUP.coming, GROUP.runs, GROUP.pulls, GROUP.ports, GROUP.changes]);
  assert.deepEqual(withMoved(some, GROUP.waiting, null).order, [...TERMINALS, GROUP.windows, GROUP.coming, GROUP.runs, GROUP.pulls, GROUP.ports, GROUP.changes, GROUP.closed, GROUP.waiting]);
  assert.equal(withMoved(some, GROUP.runs, GROUP.runs), some, 'dropped on itself, nothing moves');
  assert.equal(withMoved(some, 'gone', GROUP.runs), some);
});

test('the groups drawn and the ticks follow the order', () => {
  const some = withMoved(cleanedGroups({ shown: [GROUP.waiting, GROUP.runs], hideEmpty: false }), GROUP.runs, GROUP.waiting);
  assert.deepEqual(groupsToDraw(some, () => 0).map(g => g.id), [GROUP.runs, GROUP.waiting]);
  assert.deepEqual(withShown(some, GROUP.closed).shown, [GROUP.runs, GROUP.waiting, GROUP.closed]);
});
