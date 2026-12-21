// New workspace's repository choices (js/newworkspacerules.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { SOURCE, repoName, cloneInto, parentOf, startChoices, CHECKED_OUT } = await import('../../src/Termilly.Desktop/wwwroot/js/newworkspacerules.js');

test('an address names its repository', () => {
  assert.equal(repoName('https://github.com/acme/shop.git'), 'shop');
  assert.equal(repoName('git@github.com:acme/shop.git'), 'shop');
  assert.equal(repoName(' https://example.com/team/tools/ '), 'tools');
  assert.equal(repoName('D:\\repos\\shop'), 'shop');
  assert.equal(repoName(''), '');
});

test('a clone goes into the repository’s name, in the folder clones go in', () => {
  assert.equal(cloneInto('D:\\Development', 'https://github.com/acme/shop.git'), 'D:\\Development\\shop');
  assert.equal(cloneInto('/home/me/', 'git@github.com:acme/shop.git'), '/home/me/shop');
  assert.equal(cloneInto('', 'https://github.com/acme/shop.git'), '');
  assert.equal(cloneInto('/home/me', ''), '');
  assert.equal(parentOf('D:\\Development\\shop'), 'D:\\Development');
  assert.equal(parentOf('/home/me/shop/'), '/home/me');
});

test('worktrees of a folder start from the branch checked out, or one of its branches', () => {
  assert.deepEqual(startChoices({ source: SOURCE.folder, current: 'main', branches: ['develop', 'main'] }),
    [[CHECKED_OUT, 'The branch checked out (main)'], ['develop', 'develop'], ['main', 'main']]);
  assert.deepEqual(startChoices({ source: SOURCE.folder, current: null, branches: [] }), [[CHECKED_OUT, 'The branch checked out']]);
});

test('worktrees of a repository to clone start from its default branch, or another', () => {
  assert.deepEqual(startChoices({ source: SOURCE.clone, current: 'main', branches: ['develop', 'main'] }), [['main', 'main (the default branch)'], ['develop', 'develop']]);
  assert.deepEqual(startChoices({ source: SOURCE.clone, current: null, branches: ['x'] }), [['x', 'x']]);
});

test('before a repository to clone answers, worktrees start from its default branch, whichever it is', () => {
  assert.deepEqual(startChoices({ source: SOURCE.clone, current: null, branches: [] }), [[CHECKED_OUT, 'The default branch']]);
});

test('"Agents work in" can pick worktrees for any folder; the branch row needs a repository, a note says when there is none', async () => {
  const { worktreeRows, REPO_STATE } = await import('../../src/Termilly.Desktop/wwwroot/js/newworkspacerules.js');
  const rows = (source, worktree, repo) => worktreeRows({ source, worktree, repo });
  for (const repo of Object.values(REPO_STATE)) {
    assert.deepEqual(rows(SOURCE.folder, false, repo), { from: false, notARepo: false });
    assert.deepEqual(rows(SOURCE.clone, false, repo), { from: false, notARepo: false });
    // A clone is a repository: its branches show once its address answers, its default branch until then.
    assert.deepEqual(rows(SOURCE.clone, true, repo), { from: true, notARepo: false });
  }
  assert.deepEqual(rows(SOURCE.folder, true, REPO_STATE.repo), { from: true, notARepo: false });
  assert.deepEqual(rows(SOURCE.folder, true, REPO_STATE.none), { from: false, notARepo: true });
  // While a typed folder is looked at, neither shows, so neither flickers.
  assert.deepEqual(rows(SOURCE.folder, true, REPO_STATE.looking), { from: false, notARepo: false });
});

test('the depth is a whole number of commits, one at least', async () => {
  const { depthOf } = await import('../../src/Termilly.Desktop/wwwroot/js/newworkspacerules.js');
  assert.equal(depthOf('50'), 50);
  assert.equal(depthOf(' 1 '), 1);
  for (const bad of ['0', '-3', '2.5', '', 'abc', '2147483648']) assert.equal(depthOf(bad), null);
});
