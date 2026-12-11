// What a terminal's status bar still says about git once the window's bar says the workspace's (js/statusplace.js),
// whether a folder is inside the workspace's, and the window bar's count of agents.
// Run with: node --test tests/js/statusplace.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gitPart, GIT_PART, isInside, agentCounts } from '../../src/Termilly.Desktop/wwwroot/js/statusplace.js';
import { AGENT_STATE } from '../../src/Termilly.Desktop/wwwroot/js/constants.js';

const WORKSPACE = { root: 'D:\\Development\\termilly', branch: 'main' };
const WORKTREE = { root: 'D:\\Development\\termilly.worktrees\\team', branch: 'team/x', worktree: true };
const OTHER = { root: 'D:\\Development\\site', branch: 'main' };
/** A terminal in the main window, in the workspace's folder. */
const here = { workspace: WORKSPACE, inside: true, ownWindow: false };

test('a terminal in the workspace’s repository says nothing: the window’s bar has its branch', () => {
  assert.equal(gitPart({ ...here, own: { ...WORKSPACE } }), GIT_PART.none);
});

test('a terminal in a git worktree shows its branch', () => {
  assert.equal(gitPart({ ...here, own: WORKTREE, inside: false }), GIT_PART.branch);
});

test('a terminal that left the workspace’s folder says where it is, in a repository or not', () => {
  assert.equal(gitPart({ ...here, own: OTHER, inside: false }), GIT_PART.outside);
  assert.equal(gitPart({ ...here, own: null, inside: false }), GIT_PART.outside);
});

test('another repository inside the workspace’s folder shows its branch', () => {
  assert.equal(gitPart({ ...here, own: OTHER }), GIT_PART.branch);
});

test('a workspace with no repository: a terminal shows its own, whole, as before', () => {
  assert.equal(gitPart({ ...here, workspace: null, own: OTHER }), GIT_PART.full);
  assert.equal(gitPart({ ...here, workspace: null, own: null }), GIT_PART.none);
  assert.equal(gitPart({ ...here, workspace: null, own: null, inside: false }), GIT_PART.outside);
  // Its repository whole says where it is: in a worktree or outside the folder too.
  assert.equal(gitPart({ ...here, workspace: null, own: WORKTREE }), GIT_PART.full);
  assert.equal(gitPart({ ...here, workspace: null, own: OTHER, inside: false }), GIT_PART.full);
});

test('a terminal on a server, or in a window of its own, keeps the whole git part', () => {
  assert.equal(gitPart({ ...here, own: { ...WORKSPACE, remote: true } }), GIT_PART.full);
  assert.equal(gitPart({ ...here, own: { ...WORKSPACE }, ownWindow: true }), GIT_PART.full);
  assert.equal(gitPart({ ...here, own: null, ownWindow: true }), GIT_PART.none);
});

test('a folder is inside the workspace’s when it is that folder or under it', () => {
  assert.equal(isInside('D:\\Development\\termilly', 'D:\\Development\\termilly'), true);
  assert.equal(isInside('d:/development/termilly/src/', 'D:\\Development\\termilly'), true);
  assert.equal(isInside('D:\\Development\\termilly-site', 'D:\\Development\\termilly'), false);
  assert.equal(isInside('D:\\Development', 'D:\\Development\\termilly'), false);
  assert.equal(isInside('/home/me/app/src', '/home/me/app'), true);
  assert.equal(isInside('/home/me/App', '/home/me/app'), false);
});

test('a folder nobody knows counts as inside: nothing to warn about', () => {
  assert.equal(isInside(null, 'D:\\x'), true);
  assert.equal(isInside('D:\\x', undefined), true);
});

test('the window’s bar counts the agents working and those waiting for you, not terminals that only look like one', () => {
  const tabs = [
    { agent: { state: AGENT_STATE.working } }, { agent: { state: AGENT_STATE.working } },
    { agent: { state: AGENT_STATE.needsInput } }, { agent: { state: AGENT_STATE.idle } }, {},
    { agent: { state: AGENT_STATE.working }, virtual: true },
  ];
  assert.deepEqual(agentCounts(/** @type {any} */ (tabs)), { working: 2, needs: 1 });
});
