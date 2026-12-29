// @ts-check
// Tests for the first look at the branches when Termilly starts (js/gitstatus.js): asked at once, and shown before git's counts are in.
// Run with: node --test tests/js/gitfirstlook.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { lookAtGitNow, repoOf, repoTitle } = await import(`${js}gitstatus.js`);

const REPO = 'D:\\code\\app';
const FIRST = { root: REPO, branch: 'feature/a', changed: 0, pending: true }, FULL = { root: REPO, branch: 'feature/a', changed: 2, pending: false };
const answer = (/** @type {object | null} */ repo) => receiveFromHost({ type: 'git:status', states: [{ folder: REPO, state: repo }] });
const asks = () => sentToHost.filter((/** @type {any} */ m) => m.type === 'git:status');

beforeEach(() => {
  sentToHost.length = 0;
  answer(null);
  state.settings.interface.gitStatus = true;
  state.workspaces = [/** @type {any} */ ({ id: 'w', name: 'App', cwd: REPO, root: null, tools: [] })];
});

test('the first look asks at once, and not with git status off', () => {
  lookAtGitNow();
  assert.deepEqual(asks().map((/** @type {any} */ m) => m.folders), [[REPO]]);
  state.settings.interface.gitStatus = false;
  lookAtGitNow();
  assert.equal(asks().length, 1);
});

test('a branch shows before its changes are counted, and says nothing about them', () => {
  answer(FIRST);
  assert.equal(repoOf(REPO)?.branch, 'feature/a');
  assert.equal(repoTitle(repoOf(REPO)), `Branch feature/a\n${REPO}`);
});

test('a first look never takes the place of counts already in; a full one replaces it', () => {
  answer(FIRST);
  answer(FULL);
  answer(FIRST);
  assert.equal(repoOf(REPO)?.changed, 2);
});
