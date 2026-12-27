// @ts-check
// Tests for the done card's pull request and push (src/Termilly.Desktop/wwwroot/js/worktreerequestrules.js): what is
// published when the base isn't on origin, the commit list folded, the steps, and the request card after.
// Run with: node --test tests/js/worktreerequestrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { PUBLISH, publishWarning, publishChoices, foldCommits, requestLine, requestActions, REQUEST_DO, requestJob, pushedStep, openedStep, targetOf, originBranchesOf, intoChoices } =
  await import('../../src/Termilly.Desktop/wwwroot/js/worktreerequestrules.js');

const commit = (/** @type {number} */ i) => ({ hash: `h${i}`, subject: `s${i}` });

test('a base not on origin: what pushing would publish, and the ways out', () => {
  const at = { branch: 'agent/notepad-scrollbar', base: 'bugfix/1.11.0', into: 'develop', agentCommits: 3, total: 217 };
  assert.equal(publishWarning(at, false), 'bugfix/1.11.0 isn’t on origin. Pushing this branch would publish its 214 commits too.');
  assert.equal(publishWarning(at, true), 'bugfix/1.11.0 isn’t on origin. Pushing would publish its 214 commits too.');
  assert.equal(publishWarning({ ...at, baseOnOrigin: true }, false), 'bugfix/1.11.0 has 214 commits origin hasn’t. Pushing this branch would publish them too.');
  assert.deepEqual(publishChoices(at, false), [
    { value: PUBLISH.only, title: 'Only the agent’s 3 commits, onto develop', small: 'A new branch from origin/develop with just them. Stops if they don’t apply.' },
    { value: PUBLISH.withBase, title: 'Push bugfix/1.11.0 too', small: 'The request into develop holds all 217 commits.' },
    { value: PUBLISH.mergeHere, title: 'Merge into bugfix/1.11.0 here instead', small: 'Nothing is pushed.' },
  ]);
  assert.deepEqual(publishChoices({ ...at, agentCommits: 1 }, true), [
    { value: PUBLISH.only, title: 'Only the agent’s commit, onto develop', small: 'Pushed as agent/notepad-scrollbar.' },
    { value: PUBLISH.withBase, title: 'Push bugfix/1.11.0 too', small: 'All 217 commits.' },
  ]);
});

test('up to six commits show as they are; more: the newest five and the rest counted', () => {
  assert.deepEqual(foldCommits([0, 1, 2, 3, 4, 5].map(commit)), { shown: [0, 1, 2, 3, 4, 5].map(commit), more: 0 });
  assert.deepEqual(foldCommits(Array.from({ length: 48 }, (_, i) => commit(i))), { shown: [0, 1, 2, 3, 4].map(commit), more: 43 });
});

test('the steps after Push and open', () => {
  assert.equal(pushedStep(3), 'Pushed 3 commits to origin');
  assert.equal(pushedStep(1), 'Pushed 1 commit to origin');
  assert.equal(openedStep(214), 'Opened pull request #214');
});

test('the request card: checks and review, what it says it holds, and its buttons', () => {
  const pr = { number: 214, url: 'u', state: 'OPEN', base: 'develop', passed: 4, failed: 0, pending: 0, review: 'REVIEW_REQUIRED' };
  assert.equal(requestLine(pr), '✓ 4 checks passed · review requested');
  assert.equal(requestLine({ ...pr, passed: 3, failed: 1, pending: 2, review: 'APPROVED' }), '1 check failed · 2 checks running · approved');
  assert.equal(requestLine({ ...pr, passed: 0, review: null }), '');
  assert.equal(requestLine({ ...pr, review: 'CHANGES_REQUESTED' }), '✓ 4 checks passed · changes requested');
  assert.equal(requestJob(pr, 0), 'into develop');
  assert.equal(requestJob(pr, 2), '2 new commits not pushed');
  assert.equal(requestJob({ ...pr, state: 'MERGED' }, 0), 'merged into develop');
  assert.deepEqual(requestActions(pr, 0), [REQUEST_DO.open, REQUEST_DO.keep, REQUEST_DO.aside]);
  assert.deepEqual(requestActions(pr, 2), [REQUEST_DO.push, REQUEST_DO.see, REQUEST_DO.open]);
  assert.deepEqual(requestActions({ ...pr, state: 'MERGED' }, 0), [REQUEST_DO.pullAndClean, REQUEST_DO.keep, REQUEST_DO.cleanOnly]);
  assert.deepEqual(requestActions({ ...pr, state: 'CLOSED' }, 0), [REQUEST_DO.open, REQUEST_DO.see, REQUEST_DO.cleanOnly]);
});

test('where a request goes: the base when origin has it, else GitHub’s default, else a usual one origin has', () => {
  const at = { defaultBranch: 'develop', base: 'bugfix/1.11.0', baseOnRemote: false };
  assert.equal(targetOf(['main', 'develop'], { ...at, baseOnRemote: true }), 'bugfix/1.11.0');
  assert.equal(targetOf(['main', 'develop'], at), 'develop');
  assert.equal(targetOf(['release', 'develop'], { ...at, defaultBranch: null }), 'develop');
  assert.equal(targetOf(['release'], { ...at, defaultBranch: null }), 'release');
  assert.equal(targetOf([], { ...at, defaultBranch: null }), null);
  assert.deepEqual(originBranchesOf([
    { name: 'main', ref: 'refs/heads/main', remote: false }, { name: 'origin/develop', ref: 'refs/remotes/origin/develop', remote: true },
    { name: 'upstream/x', ref: 'refs/remotes/upstream/x', remote: true }, { name: 'origin/HEAD', ref: 'refs/remotes/origin/HEAD', remote: true },
  ]), ['develop']);
});

test('the branches a request can go into: origin’s, not its own, and always the one it starts with', () => {
  const at = { into: 'develop', branch: 'agent/x' };
  assert.deepEqual(intoChoices(['main', 'agent/x', 'develop'], at), ['main', 'develop']);
  assert.deepEqual(intoChoices([], at), ['develop']);
});
