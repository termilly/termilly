// Tests for the done card's Review first (src/Termilly.Desktop/wwwroot/js/worktreereviewrules.js).
// Run with: node --test tests/js/worktreereviewrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { pickWords, firstReviewer, notesLine, branchReviewPrompt, fixNotesPrompt, REVIEW_STATE, asksToReport } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreereviewrules.js');

test('a pick reads as agent, model and effort, leaving out what it leaves to the agent', () => {
  assert.equal(pickWords({ agent: 'codex', model: 'gpt-5.5', effort: 'high' }, 'gpt-5.5'), 'Codex · gpt-5.5 · High');
  assert.equal(pickWords({ agent: 'claude', model: '', effort: '' }, ''), 'Claude Code');
  assert.equal(pickWords({ agent: 'opencode', model: 'openai/gpt-5.5', effort: '' }, 'openai/gpt-5.5'), 'OpenCode · openai/gpt-5.5');
});

test('the reviewer first offered: the one last picked in this repository when it is installed, else another agent than this one', () => {
  const last = { agent: 'codex', model: 'gpt-5.5', effort: 'high' };
  assert.deepEqual(firstReviewer(last, 'claude', ['claude', 'codex']), last);
  assert.deepEqual(firstReviewer(last, 'claude', ['claude', 'copilot']), { agent: 'copilot', model: '', effort: '' });
  assert.deepEqual(firstReviewer(null, 'claude', ['claude']), { agent: 'claude', model: '', effort: '' });
});

test('the reviewed card says how many notes there are', () => {
  assert.equal(notesLine('Codex', { agrees: false, count: 2 }), 'Codex: 2 notes');
  assert.equal(notesLine('Codex', { agrees: false, count: 1 }), 'Codex: 1 note');
  assert.equal(notesLine('Codex', { agrees: false, count: null }), 'Codex: notes');
  assert.equal(notesLine('Codex', { agrees: true, count: 0 }), 'Codex found nothing to change.');
  assert.ok(REVIEW_STATE.running && REVIEW_STATE.reviewed && REVIEW_STATE.stopped);
});

test('the reviewer is asked about the branch since its base, read-only, ending with its verdict', () => {
  const prompt = branchReviewPrompt({ branch: 'agent/x', base: 'main', by: 'Claude Code', summary: 'Fixed the "drag"\nend' });
  assert.match(prompt, /git diff main\.\.\.HEAD/);
  assert.match(prompt, /Do not change, create or delete any file/);
  assert.match(prompt, /VERDICT: AGREE/);
  // Its whole reply reaches the card through report_back: the hook's copy of a reply is cut short.
  assert.match(prompt, /report_back with your whole reply, the verdict line last\.$/);
  assert.doesNotMatch(prompt, /"/);
  assert.doesNotMatch(prompt, /\n/);
});

test('the fixer is given the notes: in this terminal as a follow-up, in a new one with where the work is', () => {
  const notes = { kind: 'codex', agrees: false, count: 1, text: '1. a.js:3 off by one' };
  assert.match(fixNotesPrompt(notes, null), /^Codex reviewed your work and found: 1\. a\.js:3 off by one/);
  assert.match(fixNotesPrompt(notes, { branch: 'agent/x', base: 'main' }), /work on the branch agent\/x \(git diff main\.\.\.HEAD\)/);
});

test('the only ask a reviewer gets through unasked is its report, as each agent names the tool', () => {
  assert.equal(asksToReport('mcp__termilly__report_back'), true);
  assert.equal(asksToReport('termilly-report_back'), true);
  assert.equal(asksToReport('Bash'), false);
  assert.equal(asksToReport('mcp__termilly__send_to_terminal'), false);
  assert.equal(asksToReport('mcp__other__report_back'), false);
  assert.equal(asksToReport('other-report_back'), false);
  assert.equal(asksToReport(null), false);
});

test('a reviewer\'s guides go on one line before what it may not change and its verdict, which stay last', () => {
  const prompt = branchReviewPrompt({ branch: 'agent/x', base: 'main', by: 'Codex', summary: '', guides: ['Look for "races".\nBe short.', ''] });
  assert.match(prompt, /git status what isn't committed\. Look for 'races'\. Be short\. Do not change, create or delete any file/);
  assert.doesNotMatch(prompt, /\n/);
  assert.match(prompt, /report_back with your whole reply, the verdict line last\.$/);
});
