// @ts-check
// Tests for the done card of an agent in a worktree (src/Termilly.Desktop/wwwroot/js/worktreedonerules.js): which
// state it is in, what it says and which buttons it has.
// Run with: node --test tests/js/worktreedonerules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { DONE, DO, stateOf, actionsOf, summary, stateWord, warning, labelOf, rowLine, PROMPT, mergedNote, behindLine, againSummary, holdsNew } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreedonerules.js');

/** A branch with two commits and three files, all committed, that merges cleanly. */
const WORK = { branch: 'agent/move-terminal', base: 'main', from: 'aaa', head: 'bbb', commits: 2, files: [{ path: 'a.js', added: 4, removed: 1 }, { path: 'b.js', added: 1, removed: 0 }, { path: 'c.js', added: 9, removed: 0 }], uncommitted: 0, conflicts: [], exists: true };
const at = (/** @type {object} */ over = {}) => ({ work: WORK, busy: false, merged: null, pr: null, ...over });

test('no card until the branch holds something', () => {
  assert.equal(stateOf(at({ work: null })), DONE.none);
  assert.equal(stateOf(at({ work: { ...WORK, commits: 0, files: [], uncommitted: 0 } })), DONE.none);
  assert.equal(stateOf(at({ work: { ...WORK, exists: false } })), DONE.none);
});

test('the card follows the work: working, ready, not committed, conflicts, pull request, merged', () => {
  assert.equal(stateOf(at({ busy: true })), DONE.working);
  assert.equal(stateOf(at()), DONE.ready);
  assert.equal(stateOf(at({ work: { ...WORK, uncommitted: 1 } })), DONE.uncommitted);
  assert.equal(stateOf(at({ work: { ...WORK, commits: 0, files: [], uncommitted: 3 } })), DONE.uncommitted);
  assert.equal(stateOf(at({ work: { ...WORK, conflicts: ['a.js'] } })), DONE.conflicts);
  assert.equal(stateOf(at({ pr: { number: 142, url: 'https://example.invalid/142', state: 'OPEN' } })), DONE.pr);
  const MERGED = { commit: 'abc', base: 'main', commits: 2 };
  const NOTHING_NEW = { ...WORK, commits: 0, files: [] };
  assert.equal(stateOf(at({ merged: MERGED, work: NOTHING_NEW })), DONE.merged);
  assert.equal(stateOf(at({ merged: MERGED, work: NOTHING_NEW, busy: true })), DONE.merged, 'merged stays said while the agent goes on');
  assert.equal(stateOf(at({ merged: MERGED, work: null })), DONE.merged, 'and before the branch was looked at');
  assert.equal(stateOf(at({ merged: MERGED })), DONE.again, 'commits made after the merge are new work, counted since it');
  assert.equal(stateOf(at({ work: { ...WORK, conflicts: null } })), DONE.ready, 'a git that can\'t say whether it conflicts doesn\'t hold the work back');
});

test('each state has its buttons', () => {
  assert.deepEqual(actionsOf(DONE.working, WORK), []);
  assert.deepEqual(actionsOf(DONE.ready, WORK), [DO.pr, DO.merge, DO.see, DO.discard]);
  assert.deepEqual(actionsOf(DONE.uncommitted, { ...WORK, uncommitted: 1 }), [DO.commit, DO.pr, DO.see]);
  assert.deepEqual(actionsOf(DONE.uncommitted, { ...WORK, commits: 0, uncommitted: 1 }), [DO.commit, DO.see, DO.discard], 'nothing committed: no pull request to open');
  assert.deepEqual(actionsOf(DONE.conflicts, WORK), [DO.update, DO.pr, DO.see]);
  assert.deepEqual(actionsOf(DONE.merged, WORK), [DO.keep, DO.cleanup, DO.undo]);
  assert.deepEqual(actionsOf(DONE.again, WORK), [DO.mergeNew, DO.mergeNewClose, DO.keep, DO.see]);
  assert.deepEqual(actionsOf(DONE.pr, WORK), [DO.openPr, DO.see, DO.cleanup]);
});

test('the card says what the branch holds', () => {
  assert.equal(summary(WORK), '2 commits, 3 files · from main');
  assert.equal(summary({ ...WORK, commits: 1, files: [WORK.files[0]] }), '1 commit, 1 file · from main');
  assert.equal(summary({ ...WORK, commits: 0, files: [], uncommitted: 3 }), '3 files changed, not committed');
  assert.equal(stateWord(DONE.working), 'Working');
  assert.equal(stateWord(DONE.ready), 'Ready');
  assert.equal(stateWord(DONE.uncommitted), 'Ready');
  assert.equal(stateWord(DONE.conflicts), 'Conflicts');
  assert.equal(stateWord(DONE.merged), 'Done');
  assert.equal(stateWord(DONE.pr, { number: 1, url: '', state: 'MERGED' }), 'Merged');
  assert.equal(stateWord(DONE.pr, { number: 1, url: '', state: 'OPEN' }), 'Open');
});

test('what holds the work back is said in a line', () => {
  assert.equal(warning(DONE.uncommitted, { ...WORK, uncommitted: 1 }), '1 file is changed and not committed. It stays out of a pull request or a merge.');
  assert.equal(warning(DONE.uncommitted, { ...WORK, uncommitted: 2 }), '2 files are changed and not committed. They stay out of a pull request or a merge.');
  assert.equal(warning(DONE.uncommitted, { ...WORK, commits: 0, uncommitted: 2 }), '');
  assert.equal(warning(DONE.conflicts, { ...WORK, conflicts: ['a.js', 'b.js'] }), '2 files would conflict with main: a.js, b.js');
  assert.equal(warning(DONE.conflicts, { ...WORK, conflicts: ['a.js', 'b.js', 'c.js', 'd.js', 'e.js'] }), '5 files would conflict with main: a.js, b.js, c.js and 2 more');
  assert.equal(warning(DONE.ready, WORK), '');
});

test('the buttons name the agent and the branch they act on', () => {
  const say = (/** @type {string} */ action, /** @type {string} */ state) => labelOf(action, { state, base: 'main', agent: 'Claude' });
  assert.equal(say(DO.pr, DONE.ready), 'Open a pull request');
  assert.equal(say(DO.pr, DONE.uncommitted), 'Open a pull request without it');
  assert.equal(say(DO.pr, DONE.conflicts), 'Open a pull request anyway');
  assert.equal(say(DO.merge, DONE.ready), 'Merge into main');
  assert.equal(say(DO.commit, DONE.uncommitted), 'Ask Claude to commit it');
  assert.equal(say(DO.update, DONE.conflicts), 'Ask Claude to update the branch');
  assert.equal(say(DO.resolve, DONE.conflicts), 'Resolve in Git');
  assert.equal(say(DO.see, DONE.ready), 'See the changes');
  assert.equal(say(DO.discard, DONE.ready), 'Discard the worktree');
  assert.equal(say(DO.undo, DONE.merged), 'Undo the merge');
  assert.equal(say(DO.cleanup, DONE.merged), 'Clean up');
  assert.equal(say(DO.keep, DONE.merged), 'Keep working');
  assert.equal(labelOf(DO.mergeNew, { state: DONE.again, base: 'main', agent: 'Claude', commits: 2 }), 'Merge the 2 new commits');
  assert.equal(labelOf(DO.mergeNew, { state: DONE.again, base: 'main', agent: 'Claude', commits: 1 }), 'Merge the new commit');
  assert.equal(labelOf(DO.mergeNewClose, { state: DONE.again, base: 'main', agent: 'Claude', commits: 2 }), 'Merge and close');
  assert.equal(say(DO.cleanup, DONE.pr), 'Remove the worktree now');
  assert.equal(say(DO.openPr, DONE.pr), 'Open on GitHub');
});

test('the agent is asked in plain words', () => {
  assert.equal(PROMPT.commit, 'Commit the changes that are not committed yet.');
  assert.equal(PROMPT.update('main'), 'Merge the latest main into this branch and resolve the conflicts.');
});

test('the sidebar\'s line says a ready branch is ready', () => {
  assert.equal(rowLine(DONE.ready, WORK), 'Ready · 2 commits');
  assert.equal(rowLine(DONE.ready, { ...WORK, commits: 1 }), 'Ready · 1 commit');
  assert.equal(rowLine(DONE.merged, WORK), 'Merged into main');
  assert.equal(rowLine(DONE.again, WORK), 'Ready · 2 commits', 'new commits since a merge');
  assert.equal(rowLine(DONE.working, WORK), null);
  assert.equal(rowLine(DONE.uncommitted, WORK), null);
});

test('after a merge: whether the base is pushed, and the next round counted since it', () => {
  assert.equal(mergedNote({ ...WORK, baseOnRemote: true, ahead: 218 }), 'Not pushed. main is 218 commits ahead of origin.');
  assert.equal(mergedNote({ ...WORK, baseOnRemote: true, ahead: 1 }), 'Not pushed. main is 1 commit ahead of origin.');
  assert.equal(mergedNote({ ...WORK, baseOnRemote: false }), 'Not pushed. main isn’t on origin.');
  assert.equal(mergedNote({ ...WORK, baseOnRemote: true, ahead: 0 }), '');
  assert.equal(againSummary(WORK, 'main'), '2 new commits since the merge · into main');
  assert.equal(againSummary({ ...WORK, commits: 1 }, 'main'), '1 new commit since the merge · into main');
});

test('a base that moved on says how far, for Update the branch', () => {
  assert.equal(behindLine({ ...WORK, behind: 4 }), 'main has 4 new commits');
  assert.equal(behindLine({ ...WORK, behind: 1 }), 'main has 1 new commit');
  assert.equal(behindLine({ ...WORK, behind: 0 }), '');
});

test('Keep working stays folded until the branch holds something new', () => {
  assert.equal(holdsNew(WORK, WORK), false);
  assert.equal(holdsNew(WORK, { ...WORK }), false);
  assert.equal(holdsNew(WORK, { ...WORK, head: 'ccc', commits: 3 }), true);
  assert.equal(holdsNew(WORK, { ...WORK, uncommitted: 1, editedAt: 5 }), true);
  assert.equal(holdsNew({ ...WORK, uncommitted: 1, editedAt: 5 }, { ...WORK, uncommitted: 1, editedAt: 9 }), true);
  assert.equal(holdsNew(null, WORK), true);
  assert.equal(holdsNew(WORK, null), false);
});
