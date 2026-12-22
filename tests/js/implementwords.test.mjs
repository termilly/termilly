// @ts-check
// Tests for Implement's window in words (src/Termilly.Desktop/wwwroot/js/implementwords.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { stagesOf, eachWords, startLabel, splitChoices, allowChoices, finishChoices, startChoices } = await import('../../src/Termilly.Desktop/wwwroot/js/implementwords.js');
const { fitSetup, pickOf, SPLIT, AS, START } = await import('../../src/Termilly.Desktop/wwwroot/js/implementsetup.js');

const AGENTS = ['claude', 'codex'];
const NAMES = {
  agent: (/** @type {string} */ kind) => (kind === 'claude' ? 'Claude Code' : 'Codex'), model: (/** @type {any} */ pick) => pick.model,
  team: () => 'Full team', startAt: (/** @type {string} */ start) => (start === START.reset ? '14:20' : 'Tonight at 23:00'),
};
/** @param {any} setup @param {any} [more] @returns {any} */
const draft = (setup, more = {}) => ({
  source: { noun: 'issue', many: false, git: true, branch: 'develop', ...more.source }, items: [{ title: 'A' }], branch: 'feature/a', parts: [], note: '', gets: new Set(), preset: 'list', ...more.own,
  setup: fitSetup(setup, { agents: AGENTS, reviewers: AGENTS, teams: ['full'] }),
});
const four = { source: { many: true }, own: { items: [{ title: 'A' }, { title: 'B' }, { title: 'C', by: pickOf('codex', 'GPT') }, { title: 'D' }] } };
const says = (/** @type {any} */ d) => stagesOf(d, NAMES).map(stage => `${stage.title}: ${stage.says}`);

test('the plain plan: a worktree, the work, and it’s yours', () => {
  assert.deepEqual(says(draft({})), ['Create worktree: feature/a', 'Implement: Claude Code', 'Hand off to you: Move to Review without merging']);
  assert.deepEqual(says(draft({ tree: false }))[0], 'Use current checkout: develop');
  assert.deepEqual(says(draft({ tree: false }, { source: { git: false } }))[0], 'Implement: Claude Code');
});

test('everything picked shows in its order', () => {
  assert.deepEqual(says(draft({ start: START.night, split: SPLIT.auto, by: pickOf('claude', 'Opus'), check: 'npm test', finish: 'pr', reviewers: [pickOf('codex', 'GPT'), pickOf('claude')] })), [
    'Wait: Until 23:00', 'Create worktree: feature/a', 'Agent plans subtasks: Wait for your approval', 'Implement: Claude Code · Opus · 2 at once',
    'Check: npm test', 'Review & fix: GPT + Claude Code', 'Hand off to you: Push and open a pull request',
  ]);
  assert.equal(says(draft({ start: START.reset }))[0], 'Wait: Until the limit resets, 14:20');
  assert.ok(says(draft({ team: 'full' })).includes('Full team: Claude Code leads'));
});

test('several on their own say so, and name each agent once', () => {
  const d = draft({ atOnce: 2 }, four);
  assert.equal(eachWords(d), 'For each of the 4 issues, 2 at once');
  assert.deepEqual(says(d), ['Create worktree: On a branch of its own', 'Implement: Claude Code + GPT', 'Hand off to you: Moves to Review as it finishes']);
  assert.equal(eachWords(draft({ tree: false }, four)), 'For each of the 4 issues, one after another');
  assert.equal(startLabel(d), 'Start 4 issues');
  assert.equal(startLabel(draft({ as: AS.one }, four)), 'Start implementation');
  assert.equal(startLabel(draft({ start: START.night })), 'Schedule');
});

test('only choices that can be made are offered', () => {
  const values = (/** @type {any} */ choices) => choices.map((/** @type {any} */ c) => c[0]);
  assert.deepEqual(values(splitChoices(draft({}))), ['one', 'auto', 'mine']);
  assert.deepEqual(values(splitChoices(draft({}, four))), ['one', 'auto']);
  assert.equal(splitChoices(draft({ as: AS.one }, four))[1][1], 'A subtask for each issue');
  assert.deepEqual(values(allowChoices(draft({ run: 'silent' }).setup)), ['edits', 'all']);
  assert.deepEqual(values(finishChoices(draft({}))), ['leave', 'commit', 'pr']);
  assert.deepEqual(values(finishChoices(draft({ tree: false }))), ['leave', 'commit']);
  assert.deepEqual(values(finishChoices(draft({ split: SPLIT.auto }))), ['leave', 'pr']);
  assert.deepEqual(values(finishChoices(draft({}, { source: { gitHub: false } }))), ['leave', 'commit']);
  assert.deepEqual(values(startChoices(NAMES, false)), ['now', 'night']);
});

test('your own subtasks count, and wait for nobody’s approval', () => {
  const parts = [{ title: 'One', by: pickOf('claude') }, { title: 'Two', by: pickOf('codex') }];
  assert.ok(says(draft({ split: SPLIT.mine }, { own: { parts } })).includes('2 subtasks: Continue automatically'));
});
