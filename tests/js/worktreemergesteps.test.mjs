// @ts-check
// Tests for what the done card shows while a merge runs (src/Termilly.Desktop/wwwroot/js/worktreedoneacts.js'
// mergeSteps, worktreedonecard.js' progressHtml): the steps as Settings › Agents › After a merge has them, and the
// one under way with the spinner in place of the ways and buttons.
// Run with: node --test tests/js/worktreemergesteps.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { merge, mergeSteps, MERGE_STEP } = await import(`${js}worktreedoneacts.js`);
const { progressHtml } = await import(`${js}worktreedonecard.js`);
const { state } = await import(`${js}store.js`);
const { SETTING_VALUES } = await import(`${js}constants.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);

const AFTER = SETTING_VALUES.afterMerge;
const withAfter = (/** @type {string} */ after) => { state.settings.agents.afterMerge = after; };

test('a merge that keeps the worktree is one step', () => {
  withAfter(AFTER.keep);
  assert.deepEqual(mergeSteps('main'), ['Merging into main']);
});

test('a merge that removes the worktree closes the terminal first, and says if the branch goes too', () => {
  withAfter(AFTER.remove);
  assert.deepEqual(mergeSteps('main'), ['Merging into main', 'Closing this terminal', 'Removing the worktree']);
  withAfter(AFTER.removeBranch);
  assert.equal(mergeSteps('main')[2], 'Removing the worktree and its branch');
});

test('the card shows the steps in place of the ways: done ones ticked, the one under way with a spinner', () => {
  withAfter(AFTER.remove);
  const html = progressHtml('agent/task', '2 commits', { steps: mergeSteps('main'), at: MERGE_STEP.close });
  assert.doesNotMatch(html, /cv-route|cv-done-acts/);
  assert.match(html, /cv-step done"><svg[^]*Merging into main/);
  assert.match(html, /cv-step now"><span class="cv-step-spin"><\/span><span>Closing this terminal/);
  assert.match(html, /cv-step"><span class="cv-step-dot"><\/span><span>Removing the worktree/);
});

/** Lets what waits on answers and timers go on. @param {number} [ms] */
async function pass(ms = 0) {
  mock.timers.tick(ms);
  for (let i = 0; i < 20; i++) await Promise.resolve();
}
const sentOf = (/** @type {string} */ type) => sentToHost.filter(m => m.type === type);
/** Longer than any step is shown for. */
const LONG_MS = 5000;

/** A merge up to the removal of its worktree: its terminal, and the steps shown so far. */
async function mergeUpToRemoval() {
  // Without what the modules started as they loaded.
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  withAfter(AFTER.removeBranch);
  sentToHost.length = 0;
  state.tabs.clear();
  const worktree = { repo: '/r', path: '/r.worktrees/a', branch: 'agent/a' };
  const tab = /** @type {any} */ ({ id: 't1', wsId: null, tags: [], view: null, worktree });
  state.tabs.set(tab.id, tab);
  const steps = /** @type {number[]} */ ([]);
  const done = merge(tab, tab.worktree, { into: 'main', kind: 'merge' }, globalThis.document, at => steps.push(at));
  await pass();
  receiveFromHost({ type: HOST.worktreeReply, requestId: sentOf(PAGE.worktreeMerge)[0].requestId, ok: true, commit: 'c', base: 'main', commits: 1, before: 'b', place: '', head: 'h' });
  await pass();
  return { tab, steps, done };
}

test('the terminal, and the card in it, stays until the worktree is removed: only its shell ends before', async () => {
  const { tab, steps, done } = await mergeUpToRemoval();
  assert.deepEqual(steps, [MERGE_STEP.merge, MERGE_STEP.close]);
  assert.deepEqual(sentOf(PAGE.kill).map(m => m.id), [tab.id], 'its shell ends, as it would hold the folder');
  assert.ok(state.tabs.has(tab.id));
  await pass(LONG_MS);
  assert.equal(steps.at(-1), MERGE_STEP.remove);
  const [asked] = sentOf(PAGE.worktreeRemove);
  assert.ok(asked, 'the removal is asked for');
  await pass(LONG_MS);
  assert.ok(state.tabs.has(tab.id), 'still there while git removes it');
  receiveFromHost({ type: HOST.worktreeReply, requestId: asked.requestId, ok: true });
  await pass();
  await done;
  assert.ok(!state.tabs.has(tab.id), 'closed once it is gone');
});

test('a removal that is over at once is still shown for a moment', async () => {
  const { tab, done } = await mergeUpToRemoval();
  await pass(LONG_MS);
  receiveFromHost({ type: HOST.worktreeReply, requestId: sentOf(PAGE.worktreeRemove)[0].requestId, ok: true });
  await pass();
  assert.ok(state.tabs.has(tab.id));
  await pass(LONG_MS);
  await done;
  assert.ok(!state.tabs.has(tab.id));
});

test('a worktree that can\'t be removed closes its terminal too, as its shell has ended', async () => {
  const { tab, done } = await mergeUpToRemoval();
  await pass(LONG_MS);
  receiveFromHost({ type: HOST.worktreeReply, requestId: sentOf(PAGE.worktreeRemove)[0].requestId, ok: false, message: 'in use' });
  await pass(LONG_MS);
  await done;
  assert.ok(!state.tabs.has(tab.id));
});
