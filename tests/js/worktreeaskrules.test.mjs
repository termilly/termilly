// Tests for when an agent's work in a worktree waits on the user (src/Termilly.Desktop/wwwroot/js/worktreeaskrules.js).
// Run with: node --test tests/js/worktreeaskrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acknowledgedAsk, askAfterLook, answeredAsk, askWords, isUnplaced } from '../../src/Termilly.Desktop/wwwroot/js/worktreeaskrules.js';
import { DONE } from '../../src/Termilly.Desktop/wwwroot/js/worktreedonerules.js';

const work = (/** @type {object} */ extra = {}) => /** @type {any} */ ({ branch: 'agent/x', base: 'main', from: 'a', head: 'h1', commits: 3, files: [], uncommitted: 0, conflicts: [], exists: true, ...extra });
const ended = { turn: 't1:done:100', at: 100 };
const asked = /** @type {import('../../src/Termilly.Desktop/wwwroot/js/worktreeaskrules.js').WorkAsk} */ (askAfterLook(null, { state: DONE.ready, work: work(), ended }));

test('a turn that ends with work on the branch asks', () => {
  assert.deepEqual(asked, { work: 'h1:0', at: 100, turn: 't1:done:100', says: '3 commits ready. Where does the work go?', open: true });
});

test('a look with no turn ended asks nothing: the terminal was only opened', () => {
  assert.equal(askAfterLook(null, { state: DONE.ready, work: work(), ended: null }), null);
});

test('answered, the same work is not asked about again; changed work is', () => {
  const answered = answeredAsk(asked, work());
  const later = { turn: 't1:done:200', at: 200 };
  assert.equal(askAfterLook(answered, { state: DONE.ready, work: work(), ended: later })?.open, false);
  assert.equal(askAfterLook(answered, { state: DONE.ready, work: work({ head: 'h2' }), ended: later })?.open, true);
  assert.equal(askAfterLook(answered, { state: DONE.uncommitted, work: work({ uncommitted: 1 }), ended: later })?.open, true);
});

test('answered after the branch was brought up to date, that is not asked about again', () => {
  const answered = answeredAsk(asked, work({ head: 'h2' }));
  assert.equal(askAfterLook(answered, { state: DONE.ready, work: work({ head: 'h2' }), ended })?.open, false);
});

test('the same files edited again without a commit are asked about again', () => {
  const before = work({ commits: 0, uncommitted: 1, editedAt: 10 });
  const answered = answeredAsk(asked, before);
  const at = (/** @type {number} */ editedAt) => askAfterLook(answered, { state: DONE.uncommitted, work: work({ commits: 0, uncommitted: 1, editedAt }), ended });
  assert.equal(at(10)?.open, false);
  assert.equal(at(20)?.open, true);
});

test('merged, with a pull request, or empty: it waits no more', () => {
  for (const state of [DONE.merged, DONE.pr, DONE.none]) assert.equal(askAfterLook(asked, { state, work: work(), ended: null })?.open, false, state);
  assert.equal(askAfterLook(asked, { state: DONE.merged, work: null, ended: null })?.open, false);
});

test('while the agent works, or git could not say, it stays as it is', () => {
  assert.equal(askAfterLook(asked, { state: DONE.working, work: work(), ended: null }), asked);
  assert.equal(askAfterLook(asked, { state: DONE.none, work: null, ended }), asked);
});

test('still open, a later turn that changed nothing keeps its time, and stands in for that finish', () => {
  const again = askAfterLook(asked, { state: DONE.ready, work: work(), ended: { turn: 't1:done:200', at: 200 } });
  assert.deepEqual(again, { ...asked, turn: 't1:done:200' });
});

test('its words say what the branch holds', () => {
  assert.equal(askWords(DONE.ready, work({ commits: 1 })), '1 commit ready. Where does the work go?');
  assert.equal(askWords(DONE.again, work({ commits: 2 })), '2 new commits ready. Where does the work go?');
  assert.equal(askWords(DONE.conflicts, work({ conflicts: ['a', 'b'] })), '3 commits, 2 files in conflict. Where does the work go?');
  assert.equal(askWords(DONE.uncommitted, work({ commits: 0, uncommitted: 2 })), '2 files changed, not committed. Where does the work go?');
});

test('acknowledged, or prompted with nothing new, the work still has no place; answered or gone, it is settled', () => {
  const put = acknowledgedAsk(asked);
  assert.equal(put.open, false);
  assert.equal(isUnplaced(put), true);
  assert.equal(isUnplaced(answeredAsk(put, work())), false);
  assert.equal(isUnplaced(askAfterLook(put, { state: DONE.merged, work: null, ended: null })), false);
  const after = askAfterLook(answeredAsk(asked, work()), { state: DONE.ready, work: work(), ended });
  assert.equal(after?.open, false);
  assert.equal(isUnplaced(after), true);
});
