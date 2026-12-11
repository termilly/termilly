// Tests for the words that start a team member's agent (src/Termilly.Desktop/wwwroot/js/teamagentwords.js).
// Run with: node --test tests/js/teamagentwords.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { agentWords } = await import('../../src/Termilly.Desktop/wwwroot/js/teamagentwords.js');

const member = (over = {}) => ({ agent: 'codex', model: '', readOnly: false, prompt: 'Do it', resume: null, ...over });

test('a Codex Reviewer is read-only and never asks you to allow a command: it would show as needing you', () => {
  assert.deepEqual(agentWords(member({ readOnly: true })), ['codex', '--sandbox', 'read-only', '--ask-for-approval', 'never', 'Do it']);
});

test('a resumed Codex Reviewer keeps both', () => {
  assert.deepEqual(agentWords(member({ readOnly: true, model: 'm1', resume: 's1' })),
    ['codex', 'resume', '-m', 'm1', '--sandbox', 'read-only', '--ask-for-approval', 'never', 's1', 'Do it']);
});

test('a Codex builder starts as before', () => {
  assert.deepEqual(agentWords(member()), ['codex', 'Do it']);
  assert.deepEqual(agentWords(member({ resume: 's1' })), ['codex', 'resume', 's1', 'Do it']);
});

test('Claude members start as before: the Reviewer in plan mode', () => {
  assert.deepEqual(agentWords(member({ agent: 'claude', readOnly: true })), ['claude', '--permission-mode', 'plan', 'Do it']);
  assert.deepEqual(agentWords(member({ agent: 'claude', model: 'opus', resume: 's1' })), ['claude', '--model', 'opus', '--resume', 's1', 'Do it']);
});

test('the brief is one line without double quotes', () => {
  assert.deepEqual(agentWords(member({ agent: 'claude', prompt: 'a\r\n  "b"\nc' })), ['claude', "a 'b' c"]);
});

test('a member of a run that allows everything starts without prompts: Claude bypasses permissions, Codex gets full access', () => {
  assert.deepEqual(agentWords(member({ agent: 'claude', allowEverything: true })), ['claude', '--permission-mode', 'bypassPermissions', 'Do it']);
  assert.deepEqual(agentWords(member({ allowEverything: true })), ['codex', '--dangerously-bypass-approvals-and-sandbox', 'Do it']);
});

test('a resumed member gets the same words', () => {
  assert.deepEqual(agentWords(member({ agent: 'claude', model: 'opus', resume: 's1', allowEverything: true })),
    ['claude', '--model', 'opus', '--permission-mode', 'bypassPermissions', '--resume', 's1', 'Do it']);
  assert.deepEqual(agentWords(member({ model: 'm1', resume: 's1', allowEverything: true })),
    ['codex', 'resume', '-m', 'm1', '--dangerously-bypass-approvals-and-sandbox', 's1', 'Do it']);
});

test('a read-only member keeps its words whatever the flag', () => {
  assert.deepEqual(agentWords(member({ agent: 'claude', readOnly: true, allowEverything: true })), ['claude', '--permission-mode', 'plan', 'Do it']);
  assert.deepEqual(agentWords(member({ readOnly: true, allowEverything: true })), ['codex', '--sandbox', 'read-only', '--ask-for-approval', 'never', 'Do it']);
});
