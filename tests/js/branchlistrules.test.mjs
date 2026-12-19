// Tests for the branch list worktrees start from (src/Termilly.Desktop/wwwroot/js/branchlistrules.js): which tab it
// opens on and which rows each tab shows.
// Run with: node --test tests/js/branchlistrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { TAB, MAX_ROWS, tabOf, listRows } = await import('../../src/Termilly.Desktop/wwwroot/js/branchlistrules.js');

/** @param {string} name @param {boolean} [remote] */
const branch = (name, remote = false) => ({ name, remote });
const BRANCHES = [branch('main'), branch('release/1.11.0'), branch('origin/main', true), branch('origin/develop', true), branch('origin/release/1.11.0', true)];

test('opens on Local for the branch checked out and for a local branch', () => {
  assert.equal(tabOf('', BRANCHES), TAB.local);
  assert.equal(tabOf('release/1.11.0', BRANCHES), TAB.local);
});

test('opens on Remote when the pick is a remote branch', () => {
  assert.equal(tabOf('origin/develop', BRANCHES), TAB.remote);
});

test('each tab shows only its own branches, the branch checked out first', () => {
  assert.deepEqual(listRows({ branches: BRANCHES, tab: TAB.local, query: '' }), { checkedOut: true, branches: [BRANCHES[0], BRANCHES[1]] });
  assert.deepEqual(listRows({ branches: BRANCHES, tab: TAB.remote, query: '' }).branches.map(b => b.name), ['origin/main', 'origin/develop', 'origin/release/1.11.0']);
});

test('typing finds in the open tab only, without the branch checked out row', () => {
  assert.deepEqual(listRows({ branches: BRANCHES, tab: TAB.remote, query: ' REL ' }), { checkedOut: false, branches: [BRANCHES[4]] });
  assert.deepEqual(listRows({ branches: BRANCHES, tab: TAB.local, query: 'develop' }).branches, []);
});

test('a tab shows at most MAX_ROWS branches', () => {
  const many = Array.from({ length: MAX_ROWS + 5 }, (_, i) => branch(`b${i}`));
  assert.equal(listRows({ branches: many, tab: TAB.local, query: '' }).branches.length, MAX_ROWS);
});
