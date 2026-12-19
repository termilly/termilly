// Tests for the words that start a team member's agent (src/Termilly.Desktop/wwwroot/js/teamagentwords.js).
// Run with: node --test tests/js/teamagentwords.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { agentWords, agentVariables, promptWords, STARTED_AGENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/teamagentwords.js');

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

test('every agent Termilly knows can be started on a prompt', () => {
  assert.deepEqual([...STARTED_AGENTS].sort(), ['claude', 'codex', 'copilot', 'opencode']);
});

test('Copilot starts on its prompt with -i, its model, read-only with writes denied, everything allowed, its session resumed', () => {
  assert.deepEqual(agentWords(member({ agent: 'copilot' })), ['copilot', '-i', 'Do it']);
  assert.deepEqual(agentWords(member({ agent: 'copilot', model: 'gpt-5', resume: 's1', allowEverything: true })),
    ['copilot', '--model', 'gpt-5', '--allow-all', '--resume=s1', '-i', 'Do it']);
  assert.deepEqual(agentWords(member({ agent: 'copilot', readOnly: true, allowEverything: true })), ['copilot', '--deny-tool=write', '-i', 'Do it']);
  assert.deepEqual(agentVariables(member({ agent: 'copilot', model: 'gpt-5', readOnly: true })), {}, 'its words say it all');
});

test('OpenCode starts on its prompt with --prompt; its model and read-only go to its config, through the terminal', () => {
  assert.deepEqual(agentWords(member({ agent: 'opencode', model: 'opencode/big-pickle' })), ['opencode', '--prompt', 'Do it']);
  assert.deepEqual(agentWords(member({ agent: 'opencode', resume: 'ses_1', allowEverything: true })), ['opencode', '--auto', '--session', 'ses_1', '--prompt', 'Do it']);
  assert.deepEqual(agentWords(member({ agent: 'opencode', readOnly: true, allowEverything: true })), ['opencode', '--prompt', 'Do it']);
  assert.deepEqual(agentVariables(member({ agent: 'opencode', model: 'opencode/big-pickle', readOnly: true })),
    { TERMILLY_AGENT_MODEL: 'opencode/big-pickle', TERMILLY_AGENT_READ_ONLY: '1' });
  assert.deepEqual(agentVariables(member({ agent: 'opencode' })), {});
  assert.deepEqual(agentVariables(member({ agent: 'claude', model: 'opus', readOnly: true })), {});
});

test('To do\'s Implement gives each agent its prompt its own way, as written', () => {
  const text = 'Fix the login\nand the logout';
  assert.deepEqual(['claude', 'codex', 'copilot', 'opencode'].map(kind => promptWords(kind, text)),
    [[text], [text], ['-i', text], ['--prompt', text]]);
});

test('an agent picked with an effort starts at it, each its own way; without one, as before', () => {
  assert.deepEqual(agentWords(member({ agent: 'claude', model: 'opus', effort: 'high', readOnly: true })), ['claude', '--model', 'opus', '--effort', 'high', '--permission-mode', 'plan', 'Do it']);
  assert.deepEqual(agentWords(member({ model: 'gpt-5.5', effort: 'xhigh', readOnly: true })),
    ['codex', '-m', 'gpt-5.5', '-c', 'model_reasoning_effort=xhigh', '--sandbox', 'read-only', '--ask-for-approval', 'never', 'Do it']);
  assert.deepEqual(agentWords(member({ agent: 'copilot', effort: 'low' })), ['copilot', '--reasoning-effort', 'low', '-i', 'Do it']);
  assert.deepEqual(agentWords(member({ agent: 'opencode', effort: 'low' })), ['opencode', '--prompt', 'Do it']);
});

// Claude Code in plan mode asks before any MCP tool whatever it's allowed: js/worktreereview.js answers that one.
test('a read-only reviewer that reports back may call report_back without asking: nobody watches its terminal', () => {
  assert.deepEqual(agentWords(member({ agent: 'claude', readOnly: true, reports: true })), ['claude', '--permission-mode', 'plan', 'Do it']);
  assert.deepEqual(agentWords(member({ agent: 'copilot', readOnly: true, reports: true })), ['copilot', '--deny-tool=write', '--allow-tool=termilly(report_back)', '-i', 'Do it']);
  assert.deepEqual(agentWords(member({ readOnly: true, reports: true })), ['codex', '--sandbox', 'read-only', '--ask-for-approval', 'never', 'Do it']);
});
