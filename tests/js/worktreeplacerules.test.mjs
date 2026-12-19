// @ts-check
// Tests for what a terminal's row and title bar say of its worktree
// (src/Termilly.Desktop/wwwroot/js/worktreeplacerules.js): its branch in short, and what is new on it.
// Run with: node --test tests/js/worktreeplacerules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortBranch, newsLine, sameFolder } from '../../src/Termilly.Desktop/wwwroot/js/worktreeplacerules.js';

test('a branch Termilly named is shown without its start; any other stays whole', () => {
  assert.equal(shortBranch('agent/move-terminal-window'), 'move-terminal-window');
  assert.equal(shortBranch('feature/one-titlebar'), 'feature/one-titlebar');
  assert.equal(shortBranch('agent/'), 'agent/');
  assert.equal(shortBranch('alex/fix-login', 'alex/'), 'fix-login', 'the start Settings name is the one left out');
  assert.equal(shortBranch('agent/fix-login', 'alex/'), 'agent/fix-login');
  assert.equal(shortBranch('fix-login', ''), 'fix-login');
});

test('what is new on a branch: files changed, then commits not pushed', () => {
  assert.equal(newsLine({}), '');
  assert.equal(newsLine({ changed: 3 }), '3 changed');
  assert.equal(newsLine({ changed: 0, ahead: 2 }), '↑2');
  assert.equal(newsLine({ changed: 1, ahead: 2 }), '1 changed · ↑2');
});

test('two ways to write a folder are the same folder', () => {
  assert.equal(sameFolder('C:\\Dev\\repo', 'c:/dev/repo/'), true);
  assert.equal(sameFolder('/home/a/repo', '/home/a/Repo'), false);
  assert.equal(sameFolder('/home/a/repo', '/home/a/repo.worktrees/x'), false);
  assert.equal(sameFolder(null, '/home/a/repo'), false);
});
