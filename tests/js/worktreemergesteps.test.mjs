// @ts-check
// Tests for what the done card shows while a merge runs (src/Termilly.Desktop/wwwroot/js/worktreedoneacts.js'
// mergeSteps, worktreedonecard.js' progressHtml): the steps as Settings › Agents › After a merge has them, and the
// one under way with the spinner in place of the ways and buttons.
// Run with: node --test tests/js/worktreemergesteps.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { mergeSteps, MERGE_STEP } = await import(`${js}worktreedoneacts.js`);
const { progressHtml } = await import(`${js}worktreedonecard.js`);
const { state } = await import(`${js}store.js`);
const { SETTING_VALUES } = await import(`${js}constants.js`);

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
