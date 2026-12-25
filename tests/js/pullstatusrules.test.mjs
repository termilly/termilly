// Tests for what the sidebar says of a pull request (src/Termilly.Desktop/wwwroot/js/pullstatusrules.js).
// Run with: node --test tests/js/pullstatusrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { PULL_STATUS, PULL_ACT, CARD_SIGN, statusOf, statusLine, byUrgency, cardLines, firstAct, askPrompt } = await import('../../src/Termilly.Desktop/wwwroot/js/pullstatusrules.js');

const passed = { name: 'linux', state: 'passing' }, failed = { name: 'CI / mac', state: 'failing' }, running = { name: 'win', state: 'running' };
/** @param {object} more @returns {any} */
const pull = (more = {}) => ({ number: 7, title: 'T', state: 'open', url: 'u', branch: 'fix', base: 'main', headCommit: 'c', conflicts: false,
  checkCount: 1, checkState: 'passing', checks: [passed], review: null, reviewers: [], ...more });
const failing = pull({ checkCount: 2, checkState: 'failing', checks: [passed, failed] });

test('one status: what stops it first, a draft before its running checks, ready when nothing is left', () => {
  const cases = [
    [failing, PULL_STATUS.failing], [{ ...failing, conflicts: true, state: 'draft' }, PULL_STATUS.failing],
    [pull({ conflicts: true, review: 'changes_requested' }), PULL_STATUS.conflicts], [pull({ review: 'changes_requested' }), PULL_STATUS.changes],
    [pull({ state: 'draft', checkState: 'running' }), PULL_STATUS.draft], [pull({ checkState: 'running', review: 'waiting' }), PULL_STATUS.running],
    [pull({ review: 'waiting' }), PULL_STATUS.review], [pull({ review: 'approved' }), PULL_STATUS.ready], [pull({ checkCount: 0, checkState: null, checks: [] }), PULL_STATUS.ready],
    [{ ...failing, state: 'merged' }, PULL_STATUS.merged], [{ ...failing, state: 'closed' }, PULL_STATUS.closed],
  ];
  for (const [p, status] of cases) assert.equal(statusOf(p), status);
});

test('the line says it in words', () => {
  assert.equal(statusLine(failing), '1 of 2 checks failed');
  assert.equal(statusLine(pull({ checkState: 'running', checkCount: 2, checks: [passed, running] })), '1 check running');
  assert.equal(statusLine(pull()), 'All 1 check passed');
  assert.equal(statusLine(pull({ checkCount: 0, checkState: null, checks: [] })), 'Ready to merge');
  assert.equal(statusLine(pull({ conflicts: true })), 'Conflicts with main');
});

test('a cancelled check fails it for GitHub though none is listed as failed, and the words agree with the sign', () => {
  const cancelled = pull({ checkCount: 2, checkState: 'failing', checks: [passed, { name: 'mac', state: 'other' }] });
  assert.equal(statusLine(cancelled), 'A check failed');
  assert.equal(cardLines(cancelled)[0].text, 'A check failed');
});

test('while GitHub works out the conflicts it isn’t ready, and can’t be merged from the card', () => {
  const checking = pull({ mergeUnknown: true });
  assert.equal(statusOf(checking), PULL_STATUS.checking);
  assert.equal(statusLine(checking), 'Checking for conflicts');
  assert.deepEqual(cardLines(checking).map(l => l.text), ['All 1 check passed', 'Checking for conflicts']);
  assert.equal(firstAct(checking, { agent: 'Codex', worktree: true }), null);
  assert.equal(statusOf({ ...failing, mergeUnknown: true }), PULL_STATUS.failing, 'what is known comes first');
  assert.equal(statusOf(pull({ state: 'merged', mergeUnknown: true })), PULL_STATUS.merged);
  assert.deepEqual(cardLines(pull({ state: 'merged', mergeUnknown: true })).length, 1);
});

test('the most urgent first', () => {
  const list = [pull({ number: 1, state: 'merged' }), pull({ number: 2 }), { ...failing, number: 3 }, pull({ number: 4, review: 'changes_requested' })];
  assert.deepEqual(byUrgency(list).map(p => p.number), [3, 4, 2, 1]);
});

test('the card lists the checks with those that failed, the conflicts and the review', () => {
  assert.deepEqual(cardLines({ ...failing, conflicts: true, review: 'waiting' }), [
    { sign: CARD_SIGN.failing, text: '1 of 2 checks failed', end: 'CI / mac' }, { sign: CARD_SIGN.conflicts, text: 'Conflicts with main' }, { sign: CARD_SIGN.review, text: 'Waiting for review' }]);
  assert.deepEqual(cardLines(pull({ review: 'approved', reviewers: ['ann', 'bo'] })).map(l => l.text), ['All 1 check passed', 'Approved by ann, bo']);
  assert.deepEqual(cardLines(pull({ state: 'merged' })), [{ sign: CARD_SIGN.merged, text: 'Merged into main' }]);
});

test('the first button follows the status, and asks an agent only where one is', () => {
  const at = { agent: 'Codex', worktree: true };
  assert.deepEqual(firstAct(pull(), at), { act: PULL_ACT.merge, label: 'Merge' });
  assert.deepEqual(firstAct(failing, at), { act: PULL_ACT.ask, label: 'Ask Codex to fix it' });
  assert.equal(firstAct(failing, { agent: null, worktree: true }), null);
  assert.deepEqual(firstAct(pull({ state: 'merged' }), at), { act: PULL_ACT.cleanUp, label: 'Pull main and clean up' });
  assert.equal(firstAct(pull({ state: 'merged' }), { agent: 'Codex', worktree: false }), null);
  assert.equal(firstAct(pull({ review: 'waiting' }), at), null);
});

test('other people’s words never reach the agent’s prompt', () => {
  for (const p of [failing, pull({ review: 'changes_requested' }), pull({ conflicts: true })]) {
    const text = askPrompt({ ...p, title: 'EVIL', checks: [{ name: 'EVIL', state: 'failing' }], reviewers: ['EVIL'], branch: 'EVIL', base: 'EVIL' });
    assert.ok(text.includes('#7') && !text.includes('EVIL'), text);
  }
});
