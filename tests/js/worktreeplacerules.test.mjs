// @ts-check
// Tests for where a terminal's row says it works (src/Termilly.Desktop/wwwroot/js/worktreeplacerules.js): the branch on
// its line, and which rows get one.
// Run with: node --test tests/js/worktreeplacerules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortBranch, branchLine, namesBranch, lineOf, sameFolder } from '../../src/Termilly.Desktop/wwwroot/js/worktreeplacerules.js';

test('a branch Termilly named is shown without its start; any other stays whole', () => {
  assert.equal(shortBranch('agent/move-terminal-window'), 'move-terminal-window');
  assert.equal(shortBranch('feature/one-titlebar'), 'feature/one-titlebar');
  assert.equal(shortBranch('agent/'), 'agent/');
  assert.equal(shortBranch('alex/fix-login', 'alex/'), 'fix-login', 'the start Settings name is the one left out');
  assert.equal(shortBranch('agent/fix-login', 'alex/'), 'agent/fix-login');
  assert.equal(shortBranch('fix-login', ''), 'fix-login');
});

test('the line names the branch, then what is new on it', () => {
  assert.equal(branchLine({ branch: 'agent/font-defaults' }), 'font-defaults');
  assert.equal(branchLine({ branch: 'agent/font-defaults', changed: 3 }), 'font-defaults · 3 changed');
  assert.equal(branchLine({ branch: 'agent/font-defaults', changed: 0, ahead: 2 }), 'font-defaults · ↑2');
  assert.equal(branchLine({ branch: 'main', changed: 1, ahead: 2 }), 'main · 1 changed · ↑2');
});

test('a terminal in a worktree names its branch; an agent in the repository itself only beside one', () => {
  assert.equal(namesBranch({ inWorktree: true, agent: false, branch: 'agent/x', besideWorktree: false }), true);
  assert.equal(namesBranch({ inWorktree: false, agent: true, branch: 'main', besideWorktree: true }), true);
  assert.equal(namesBranch({ inWorktree: false, agent: true, branch: 'main', besideWorktree: false }), false);
  assert.equal(namesBranch({ inWorktree: false, agent: false, branch: 'main', besideWorktree: true }), false, 'a shell stays as it was');
  assert.equal(namesBranch({ inWorktree: true, agent: true, branch: null, besideWorktree: false }), false, 'no branch known, none named');
});

test('what the agent does or asks comes before the branch on the row\'s line', () => {
  assert.equal(lineOf({ state: 'working', activity: true }), 'activity');
  assert.equal(lineOf({ state: 'needs-input', activity: true }), 'activity');
  assert.equal(lineOf({ state: 'done', activity: true }), 'branch');
  assert.equal(lineOf({ state: 'working', activity: false }), 'branch', 'the activity line is off in Settings');
  assert.equal(lineOf({ state: undefined, activity: false }), 'branch');
});

test('two ways to write a folder are the same folder', () => {
  assert.equal(sameFolder('C:\\Dev\\repo', 'c:/dev/repo/'), true);
  assert.equal(sameFolder('/home/a/repo', '/home/a/Repo'), false);
  assert.equal(sameFolder('/home/a/repo', '/home/a/repo.worktrees/x'), false);
  assert.equal(sameFolder(null, '/home/a/repo'), false);
});
