// @ts-check
// Tests for Implement's window in words (src/Termilly.Desktop/wwwroot/js/implementwords.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { stagesOf, eachWords, startLabel, allowChoices, finishChoices, startChoices } = await import('../../src/Termilly.Desktop/wwwroot/js/implementwords.js');
const { fitSetup, pickOf, START } = await import('../../src/Termilly.Desktop/wwwroot/js/implementsetup.js');

const AGENTS = ['claude', 'codex'];
const NAMES = {
  agent: (/** @type {string} */ kind) => (kind === 'claude' ? 'Claude Code' : 'Codex'), model: (/** @type {any} */ pick) => pick.model, member: (/** @type {any} */ pick) => (pick.member === 'm1' ? 'Builder' : pick.member === 'm2' ? 'Checker' : ''),
  startAt: (/** @type {string} */ start) => (start === START.reset ? '14:20' : 'Tonight at 23:00'),
};
/** @param {any} setup @param {any} [more] @returns {any} */
const draft = (setup, more = {}) => ({
  source: { noun: 'issue', many: false, git: true, branch: 'develop', ...more.source }, items: [{ title: 'A' }], branch: 'feature/a', note: '', gets: new Set(), preset: 'list', ...more.own,
  setup: fitSetup(setup, { agents: AGENTS, reviewers: AGENTS }),
});
const four = { source: { many: true }, own: { items: [{ title: 'A' }, { title: 'B' }, { title: 'C', by: pickOf('codex', 'GPT') }, { title: 'D' }] } };
const says = (/** @type {any} */ d) => stagesOf(d, NAMES).map(stage => `${stage.title}: ${stage.says}`);

test('the plain plan: a worktree, the work, and it’s yours', () => {
  assert.deepEqual(says(draft({})), ['Create worktree: feature/a', 'Implement: Claude Code', 'Hand off to you: Move to Review without merging']);
  assert.deepEqual(says(draft({ tree: false }))[0], 'Use current checkout: develop');
  assert.deepEqual(says(draft({ tree: false }, { source: { git: false } }))[0], 'Implement: Claude Code');
});

test('everything picked shows in its order', () => {
  assert.deepEqual(says(draft({ start: START.night, by: pickOf('claude', 'Opus'), check: 'npm test', finish: 'pr', reviewers: [pickOf('codex', 'GPT'), pickOf('claude')] })), [
    'Wait: Until 23:00', 'Create worktree: feature/a', 'Implement: Claude Code · Opus',
    'Check: npm test', 'Review · GPT: Codex · GPT', 'Review · Claude Code: Claude Code', 'Hand off to you: Push and open a pull request',
  ]);
  assert.equal(says(draft({ start: START.reset }))[0], 'Wait: Until the limit resets, 14:20');
});

test('several on their own say so, and name each agent once', () => {
  const d = draft({ atOnce: 2 }, four);
  assert.equal(eachWords(d), 'For each of the 4 issues, 2 at once');
  assert.deepEqual(says(d), ['Create worktree: On a branch of its own', 'Implement: Claude Code + GPT', 'Hand off to you: Moves to Review as it finishes']);
  assert.equal(eachWords(draft({ tree: false }, four)), 'For each of the 4 issues, one after another');
  assert.equal(eachWords(draft({}, { source: { many: true } })), '', 'one left of several');
  assert.equal(startLabel(d), 'Start 4 issues');
  assert.equal(startLabel(draft({})), 'Start implementation');
  assert.equal(startLabel(draft({ start: START.night })), 'Schedule');
});

test('only choices that can be made are offered', () => {
  const values = (/** @type {any} */ choices) => choices.map((/** @type {any} */ c) => c[0]);
  assert.deepEqual(values(allowChoices(draft({ run: 'silent' }).setup)), ['edits', 'all']);
  assert.deepEqual(values(finishChoices(draft({}))), ['leave', 'commit', 'pr']);
  assert.deepEqual(values(finishChoices(draft({ tree: false }))), ['leave']);
  assert.deepEqual(values(finishChoices(draft({}, { source: { gitHub: false } }))), ['leave', 'commit']);
  assert.deepEqual(values(startChoices(NAMES, false)), ['now', 'night']);
});

test('members are named in the run plan, and a missing builder says so', () => {
  const d = draft({ by: { ...pickOf('claude', 'Opus'), member: 'm1' }, reviewers: [{ ...pickOf('codex'), member: 'm2' }] });
  const shown = { ...d, setup: { ...d.setup, by: { ...pickOf('claude', 'Opus'), member: 'm1' }, reviewers: [{ ...pickOf('codex'), member: 'm2' }] } };
  assert.deepEqual(says(shown).slice(1, 3), ['Implement · Builder: Claude Code · Opus', 'Review · Checker: Codex']);
  const none = { ...d, setup: { ...d.setup, by: { ...pickOf('claude'), member: '' } } };
  assert.equal(says(none)[1], 'Implement: No builder yet');
});
