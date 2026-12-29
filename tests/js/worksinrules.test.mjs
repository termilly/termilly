// Tests for where a new agent works (src/Termilly.Desktop/wwwroot/js/worksinrules.js): when its box offers the choice,
// what it starts as, and the branch its first prompt names.
// Run with: node --test tests/js/worksinrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { WORKS_IN, offered, worksIn, branchOf, branchOfTask, numbered, MOST_TRIES, branchStart, atLimit, placedAtOpen, placeholder, freePlaceholder, reopenedIn, REOPENED_IN, worktreeOffered } = await import('../../src/Termilly.Desktop/wwwroot/js/worksinrules.js');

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

test('Settings name the branches: {task} is where the prompt\'s words go', () => {
  assert.equal(branchOf('Fix the login page', 'alex/{task}'), 'alex/fix-the-login-page');
  assert.equal(branchOf('Fix the login page', '{task}'), 'fix-the-login-page');
  assert.equal(branchOf('Fix the login page', 'wip/{task}-ai'), 'wip/fix-the-login-page-ai');
  assert.equal(branchOf('Fix the login page', '  '), 'agent/fix-the-login-page', 'nothing set: as before');
  assert.equal(branchOf('Fix the login page', 'feature/'), 'agent/fix-the-login-page', 'no place for the words: as before');
  assert.equal(branchOf('Fix the login page', undefined), 'agent/fix-the-login-page');
  assert.equal(branchStart('alex/{task}'), 'alex/');
  assert.equal(branchStart('{task}'), '');
  assert.equal(branchStart(null), 'agent/');
});

test('past the limit no new worktree is made; 0 is no limit', () => {
  assert.equal(atLimit(5, 6), false);
  assert.equal(atLimit(6, 6), true);
  assert.equal(atLimit(40, 0), false);
});

test('a terminal that opens gets a worktree when its workspace says so, it runs an agent here, and nothing placed it', () => {
  const at = { workspace: WORKS_IN.worktree, agent: 'claude', remote: false, plain: true };
  assert.equal(placedAtOpen(at), true);
  assert.equal(placedAtOpen({ ...at, workspace: undefined }), false, 'a workspace that says nothing: this folder');
  assert.equal(placedAtOpen({ ...at, workspace: WORKS_IN.folder }), false);
  assert.equal(placedAtOpen({ ...at, agent: null }), false, 'a shell');
  assert.equal(placedAtOpen({ ...at, remote: true }), false);
  assert.equal(placedAtOpen({ ...at, plain: false }), false, 'a folder or command of its own');
});

test('one asked for in a worktree gets one whatever its workspace says, a shell too, but only here and when nothing placed it', () => {
  const at = { workspace: undefined, agent: null, remote: false, plain: true, asked: true };
  for (const workspace of [undefined, WORKS_IN.folder, WORKS_IN.worktree]) assert.equal(placedAtOpen({ ...at, workspace }), true, String(workspace));
  assert.equal(placedAtOpen({ ...at, agent: 'codex' }), true, 'an agent');
  assert.equal(placedAtOpen({ ...at, remote: true }), false);
  assert.equal(placedAtOpen({ ...at, plain: false }), false);
});

test('the + menu offers a worktree for a terminal of this computer in a workspace that is a repository here', () => {
  const at = { inRepo: true, remote: false, workspaceElsewhere: false };
  assert.equal(worktreeOffered(at), true);
  for (const change of [{ inRepo: false }, { remote: true }, { workspaceElsewhere: true }]) {
    assert.equal(worktreeOffered({ ...at, ...change }), false, JSON.stringify(change));
  }
});

test('its branch has a placeholder name until the first prompt, the first one free', () => {
  assert.equal(placeholder(null, 1), 'agent/task-1');
  assert.equal(placeholder('alex/{task}', 3), 'alex/task-3');
  assert.equal(freePlaceholder(null, []), 1);
  assert.equal(freePlaceholder(null, ['agent/task-1', undefined, 'agent/task-2', 'agent/fix']), 3);
});

test('a reopened agent goes back to its worktree while that is still there, whatever the workspace says', () => {
  for (const workspace of [WORKS_IN.worktree, WORKS_IN.folder, undefined]) {
    assert.equal(reopenedIn({ workspace, hadWorktree: true, worktreeThere: true }), REOPENED_IN.itsWorktree, String(workspace));
  }
});

test('else it goes where the workspace says new agents work', () => {
  assert.equal(reopenedIn({ workspace: WORKS_IN.worktree, hadWorktree: true, worktreeThere: false }), REOPENED_IN.newWorktree);
  assert.equal(reopenedIn({ workspace: WORKS_IN.worktree, hadWorktree: false, worktreeThere: false }), REOPENED_IN.newWorktree);
  assert.equal(reopenedIn({ workspace: WORKS_IN.folder, hadWorktree: true, worktreeThere: false }), REOPENED_IN.workspaceFolder);
  assert.equal(reopenedIn({ workspace: undefined, hadWorktree: true, worktreeThere: false }), REOPENED_IN.workspaceFolder);
});

test('one that worked in the folder, in a workspace of folders, resumes where it was', () => {
  assert.equal(reopenedIn({ workspace: WORKS_IN.folder, hadWorktree: false, worktreeThere: false }), REOPENED_IN.whereItWas);
  assert.equal(reopenedIn({ workspace: undefined, hadWorktree: false, worktreeThere: false }), REOPENED_IN.whereItWas);
});

test('a task’s name goes into its branch whole, however git’s letters split it', () => {
  assert.equal(branchOfTask('Worktree icon overlay placement'), 'agent/worktree-icon-overlay-placement');
  assert.equal(branchOfTask('Release notes for 1.11.0'), 'agent/release-notes-for-1-11-0');
  assert.equal(branchOfTask('Fix login', 'alex/{task}'), 'alex/fix-login');
  assert.equal(branchOfTask('修复登录'), null, 'no letters to name it by');
});
