// @ts-check
// Where the work of an agent in a worktree goes (research/mockups/worktrees-finish, B): the card's ways, which one is
// picked first, its button, and the folded list of files.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { ROUTE, routesOf, suggestedRoute, buttonOf, closeButtonOf, afterMergeOf, rowOf, foldFiles, filesByFolder, SHOWN_FILES } =
  await import('../../src/Termilly.Desktop/wwwroot/js/worktreeroutes.js');
const { DONE } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreedonerules.js');

const ALL = [ROUTE.merge, ROUTE.keep, ROUTE.pullRequest, ROUTE.push, ROUTE.review, ROUTE.aside];

test('a card with commits offers every way, in the order of the mockup', () => {
  assert.deepEqual(routesOf(DONE.ready, { commits: 3 }), ALL);
  assert.deepEqual(routesOf(DONE.conflicts, { commits: 3 }), ALL);
  assert.deepEqual(routesOf(DONE.uncommitted, { commits: 2 }), ALL);
});

test('with nothing committed, nothing can be merged, pushed or put in a request', () => {
  assert.deepEqual(routesOf(DONE.uncommitted, { commits: 0 }), [ROUTE.keep, ROUTE.review, ROUTE.aside]);
  assert.deepEqual(routesOf(DONE.merged, { commits: 0 }), []);
  assert.deepEqual(routesOf(DONE.working, { commits: 3 }), []);
});

test('the way picked first: the setting, else the last one in the repository, else what fits the base', () => {
  const fits = { github: true, baseOnOrigin: true };
  assert.equal(suggestedRoute({ setting: 'merge', last: ROUTE.review, ...fits }), ROUTE.merge);
  assert.equal(suggestedRoute({ setting: 'pr', last: ROUTE.merge, ...fits }), ROUTE.pullRequest);
  assert.equal(suggestedRoute({ setting: 'pr', last: null, github: false, baseOnOrigin: false }), ROUTE.merge, 'no GitHub: no request');
  assert.equal(suggestedRoute({ setting: 'last', last: ROUTE.review, ...fits }), ROUTE.review);
  assert.equal(suggestedRoute({ setting: 'last', last: null, ...fits }), ROUTE.pullRequest);
  assert.equal(suggestedRoute({ setting: 'last', last: null, github: true, baseOnOrigin: false }), ROUTE.merge, 'a base GitHub lacks would be published');
  assert.equal(suggestedRoute({ setting: 'last', last: 'nowhere', github: false, baseOnOrigin: false }), ROUTE.merge);
});

test('the button says what the picked way does', () => {
  const at = { state: DONE.ready, agent: 'Claude' };
  assert.deepEqual(ALL.map(r => buttonOf(r, at)), ['Merge', 'Keep working', 'Open a pull request', 'Push', 'Start the review', 'Set aside']);
  assert.equal(buttonOf(ROUTE.merge, { state: DONE.conflicts, agent: 'Codex' }), 'Ask Codex to update the branch');
});

test('a merge has a second button that closes the terminal too', () => {
  const at = { state: DONE.ready, agent: 'Claude' };
  assert.deepEqual(ALL.map(r => closeButtonOf(r, at)), ['Merge and close', '', '', '', '', '']);
  assert.equal(closeButtonOf(ROUTE.merge, { state: DONE.conflicts, agent: 'Codex' }), '', 'a merge that would conflict asks the agent instead');
  assert.equal(closeButtonOf(ROUTE.merge, { state: DONE.uncommitted, agent: 'Codex' }), '', 'files not committed would keep the worktree from going');
});

test('Merge keeps the terminal; Merge and close leaves what the setting says, removing the worktree at least', () => {
  for (const setting of ['keep', 'remove', 'remove-branch']) assert.equal(afterMergeOf({ close: false, setting }), 'keep');
  assert.equal(afterMergeOf({ close: true, setting: 'keep' }), 'remove');
  assert.equal(afterMergeOf({ close: true, setting: 'remove' }), 'remove');
  assert.equal(afterMergeOf({ close: true, setting: 'remove-branch' }), 'remove-branch');
});

test('each way says what it means', () => {
  assert.deepEqual(rowOf(ROUTE.merge, 'main'), { title: 'Merge into', small: 'On this computer. Nothing is pushed.' });
  assert.deepEqual(rowOf(ROUTE.aside, 'main'), { title: 'Set aside for later', small: 'Closes the terminal. The worktree stays.' });
  assert.equal(rowOf(ROUTE.pullRequest, 'main').small, 'Pushes the branch to origin.');
});

/** @param {number} n @returns {{ path: string, added: number, removed: number }[]} */
const files = n => Array.from({ length: n }, (_, i) => ({ path: `src/f${i}.js`, added: i, removed: i % 3 }));

test('up to six files show as they are; more: the six with most lines changed, the rest counted', () => {
  assert.deepEqual(foldFiles(files(4)), { shown: files(4), more: 0, added: 6, removed: 3 });
  const many = foldFiles(files(10));
  assert.equal(SHOWN_FILES, 6);
  assert.deepEqual(many.shown.map(f => f.path), ['src/f8.js', 'src/f9.js', 'src/f7.js', 'src/f5.js', 'src/f6.js', 'src/f4.js']);
  assert.equal(many.more, 4);
  assert.deepEqual([many.added, many.removed], [45, 9]);
});

test('Show all groups the files by folder, and the filter keeps the ones whose path has it', () => {
  const list = [{ path: 'b/x.js', added: 1, removed: 0 }, { path: 'a/y.js', added: 2, removed: 1 }, { path: 'top.md', added: 1, removed: 0 }, { path: 'a/z.css', added: 0, removed: 4 }];
  assert.deepEqual(filesByFolder(list, ''), [
    { folder: '', files: [{ name: 'top.md', path: 'top.md', added: 1, removed: 0 }] },
    { folder: 'a', files: [{ name: 'y.js', path: 'a/y.js', added: 2, removed: 1 }, { name: 'z.css', path: 'a/z.css', added: 0, removed: 4 }] },
    { folder: 'b', files: [{ name: 'x.js', path: 'b/x.js', added: 1, removed: 0 }] },
  ]);
  assert.deepEqual(filesByFolder(list, 'CSS').map(g => g.folder), ['a']);
});
