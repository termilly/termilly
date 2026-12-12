// Tests for where a new agent works (src/Termilly.Desktop/wwwroot/js/worksinrules.js): when its box offers the choice,
// what it starts as, and the branch its first prompt names.
// Run with: node --test tests/js/worksinrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { WORKS_IN, offered, worksIn, branchOf, numbered, MOST_TRIES } = await import('../../src/Termilly.Desktop/wwwroot/js/worksinrules.js');

/** An agent that just started in a repository's folder on this computer. */
const FRESH = { agent: 'claude', remote: false, team: false, worker: false, inWorktree: false, inRepo: true, prompted: false };

test('the box offers the choice to an agent that just started in a repository here', () => {
  assert.equal(offered(FRESH), true);
});

test('not once it has a prompt, outside a repository, in a worktree already, on another computer, or with no agent', () => {
  for (const change of [{ prompted: true }, { inRepo: false }, { inWorktree: true }, { remote: true }, { agent: null }]) {
    assert.equal(offered({ ...FRESH, ...change }), false, JSON.stringify(change));
  }
});

test('a team member and a worker are placed by what started them', () => {
  assert.equal(offered({ ...FRESH, team: true }), false);
  assert.equal(offered({ ...FRESH, worker: true }), false);
});

test('a terminal starts as the setting says, until its box picks', () => {
  assert.equal(worksIn(undefined, WORKS_IN.worktree), WORKS_IN.worktree);
  assert.equal(worksIn(undefined, undefined), WORKS_IN.folder);
  assert.equal(worksIn(WORKS_IN.folder, WORKS_IN.worktree), WORKS_IN.folder);
  assert.equal(worksIn('elsewhere', WORKS_IN.worktree), WORKS_IN.worktree, 'a value nobody knows counts as not picked');
});

test('the branch is the prompt\'s first words in plain letters', () => {
  assert.equal(branchOf('Dragging a terminal onto another window should move it there'), 'agent/dragging-a-terminal-onto-another');
  assert.equal(branchOf('  Fix: the "login" page!\nIt fails on Safari.'), 'agent/fix-the-login-page');
  assert.equal(branchOf('Čišćenje naïve façade'), 'agent/ciscenje-naive-facade');
});

test('a prompt with no letters, and a very long word, still make a branch', () => {
  assert.equal(branchOf('???'), 'agent/task');
  assert.equal(branchOf(''), 'agent/task');
  const long = branchOf(`${'a'.repeat(80)} b`);
  assert.equal(long, `agent/${'a'.repeat(40)}`);
});

test('a name that is taken is tried again with a number, a few times', () => {
  assert.equal(numbered('agent/fix-login', 2), 'agent/fix-login-2');
  assert.ok(MOST_TRIES > 1);
});
