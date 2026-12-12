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
