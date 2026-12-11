// Tests for the start page's Save goal: what is saved, and what reopening a saved goal leaves out (src/Termilly.Desktop/wwwroot/js/teamstartsave.js).
// Run with: node --test tests/js/teamstartsave.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
const nothing = () => {};
globalThis.window = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, addEventListener: nothing, external: { receiveMessage: nothing, sendMessage: nothing }, matchMedia: () => ({ matches: false, addEventListener: nothing }) };
globalThis.document = { documentElement: { dataset: {}, classList: { add: nothing, toggle: nothing } }, body: { dataset: {}, classList: { add: nothing, toggle: nothing } }, addEventListener: nothing, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
globalThis.localStorage = { getItem: () => null, setItem: nothing };

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { savedGoalOf, defaultGoalName, leaveOutGone, goneNote, issueRefOf } = await import(`${js}teamstartsave.js`);

const formNow = { goal: 'Keep the menu', team: 't1', folder: 'D:/repo', branch: 'main', check: 'npm test', files: ['D:/repo/a.md'], tasks: ['k1', 'k2'], issues: [4, 9] };

test('a saved goal keeps the words, files, tasks, issues as owner/repo#number, team, folder, branch and check', () => {
  assert.deepEqual(savedGoalOf(formNow, 'My goal', 'id1', ['acme/app#4', 'acme/app#9']), {
    id: 'id1', name: 'My goal', goal: 'Keep the menu', files: ['D:/repo/a.md'], tasks: ['k1', 'k2'], issues: ['acme/app#4', 'acme/app#9'],
    teamId: 't1', folder: 'D:/repo', branch: 'main', check: 'npm test', allowEverything: false,
  });
});

test('a saved goal keeps Allow everything when it is on', () => {
  assert.equal(savedGoalOf({ ...formNow, allowEverything: true }, 'n', 'id3', []).allowEverything, true);
});

test('a name is trimmed, and a goal with no issues needs no repository', () => {
  const saved = savedGoalOf({ ...formNow, issues: [] }, '  Bump  ', 'id2', []);
  assert.equal(saved.name, 'Bump');
  assert.deepEqual(saved.issues, []);
});

test('a picked issue is kept with the repository its own page says, and not at all when it says none', () => {
  assert.equal(issueRefOf({ number: 7, url: 'https://github.com/Acme/App/issues/7' }), 'Acme/App#7');
  assert.equal(issueRefOf({ number: 7, url: 'https://github.com/acme/app/issues/8' }), null);
  assert.equal(issueRefOf({ number: 7, url: '' }), null);
});

test('the name offered is the first line of the goal, cut short', () => {
  assert.equal(defaultGoalName('Fix it\nmore'), 'Fix it');
  assert.equal(defaultGoalName('x'.repeat(100)).length, 40);
  assert.equal(defaultGoalName(''), '');
});

const goal = { id: 'g', name: 'n', goal: 'w', files: ['a.md'], tasks: ['k1', 'k2'], issues: ['acme/app#4', 'acme/app#9'], teamId: 't', folder: 'D:/r', branch: 'b', check: 'c' };

test('reopening fills the form from the goal, leaving out the tasks that are done or gone and counting them', () => {
  const all = leaveOutGone(goal, new Set(['k1', 'k2']));
  assert.equal(all.fill.goal, 'w');
  assert.deepEqual(all.fill.tasks, ['k1', 'k2']);
  assert.deepEqual([all.fill.team, all.fill.folder, all.fill.branch, all.fill.check, all.fill.files], ['t', 'D:/r', 'b', 'c', ['a.md']]);
  assert.deepEqual(all.left, { tasks: 0, busy: 0 });
  const some = leaveOutGone(goal, new Set(['k2']));
  assert.deepEqual([some.fill.tasks, some.left], [['k2'], { tasks: 1, busy: 0 }]);
  // An open task a team has is not done or gone: it is counted on its own.
  const taken = leaveOutGone(goal, new Set(['k2']), new Set(['k1']));
  assert.deepEqual([taken.fill.tasks, taken.left], [['k2'], { tasks: 0, busy: 1 }]);
});

test('the issues of a saved goal are not in the fill: they are asked of GitHub', () => {
  assert.deepEqual(leaveOutGone(goal, new Set()).fill.issues, []);
});

test('one short note says what was left out, and nothing when nothing was', () => {
  assert.equal(goneNote({ tasks: 0, issues: 0 }), '');
  assert.equal(goneNote({ tasks: 1, issues: 0 }), 'Left out, as it is done or gone: 1 task.');
  assert.equal(goneNote({ tasks: 2, issues: 1 }), 'Left out, as they are done or gone: 2 tasks, 1 issue.');
  assert.equal(goneNote({ tasks: 0, issues: 0, busy: 1 }), 'Left out, as a team has it already: 1 task.');
  assert.equal(goneNote({ tasks: 1, issues: 0, busy: 2 }), 'Left out, as it is done or gone: 1 task. Left out, as a team has them already: 2 tasks.');
  assert.doesNotMatch(goneNote({ tasks: 2, issues: 1, busy: 1 }), /—|…/);
});
