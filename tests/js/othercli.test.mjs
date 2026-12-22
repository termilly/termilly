// Tests for GitHub Copilot and OpenCode run with nobody watching (copilotcli.js, opencodecli.js through agentcli.js). Their
// outputs are cut from real runs: Copilot 1.0.125 (copilot -p --output-format json) and OpenCode 2.4.6 (opencode run --format json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentCommand, readResult, replyIn, unattendedProblem } from '../../src/Termilly.Desktop/wwwroot/js/agentcli.js';

const bash = 'bash';
const words = (kind, options = {}) => agentCommand('Fix it', { kind, shell: bash, json: true, ...options });

test('both run out of sight', () => {
  assert.equal(unattendedProblem('copilot'), null);
  assert.equal(unattendedProblem('opencode'), null);
});

test('Copilot: its prompt, JSON, and what it may do: nothing written unless changes are asked for, everything only with all', () => {
  assert.equal(words('copilot'), "copilot -p 'Fix it' --output-format json --deny-tool=write --deny-tool=shell --no-ask-user");
  assert.equal(words('copilot', { review: true }), "copilot -p 'Fix it' --output-format json --deny-tool=write --no-ask-user");
  assert.equal(words('copilot', { changes: true }), "copilot -p 'Fix it' --output-format json --allow-tool=write --no-ask-user");
  assert.equal(words('copilot', { changes: true, all: true }), "copilot -p 'Fix it' --output-format json --allow-all --no-ask-user");
  assert.equal(words('copilot', { resume: 'd43c2e34', reads: '/tmp/files' }),
    "copilot -p 'Fix it' --add-dir /tmp/files --output-format json --deny-tool=write --deny-tool=shell --resume=d43c2e34 --no-ask-user");
});

test('OpenCode: run, JSON, its plan agent unless changes are asked for, --auto only with all, a session kept only when asked', () => {
  assert.equal(words('opencode'), "opencode run --format json --agent plan --archived 'Fix it'");
  assert.equal(words('opencode', { review: true, keep: true }), "opencode run --format json --agent plan 'Fix it'");
  assert.equal(words('opencode', { changes: true }), "opencode run --format json --archived 'Fix it'");
  assert.equal(words('opencode', { changes: true, all: true }), "opencode run --format json --auto --archived 'Fix it'");
  assert.equal(words('opencode', { resume: 'ses_d8c1b0b76ffeVkWbtx0QKRPBt6' }), "opencode run --format json --agent plan --session ses_d8c1b0b76ffeVkWbtx0QKRPBt6 'Fix it'");
});

const line = o => JSON.stringify(o);
const COPILOT_RUN = [
  line({ type: 'session.start', data: { sessionId: '1c4b5636-e16a-4455-885c-087477161826' } }),
  line({ type: 'user.message', data: { content: 'Reply with the single word: hi' } }),
  line({ type: 'assistant.message', data: { messageId: 'm1', content: 'Looking.' } }),
  line({ type: 'assistant.message', data: { messageId: 'm2', content: 'hi' } }),
  line({ type: 'result', sessionId: '1c4b5636-e16a-4455-885c-087477161826', exitCode: 0 }),
].join('\n');
const COPILOT_FAILED = [
  line({ type: 'session.start', data: { sessionId: 'd43c2e34-2437-4912-86f2-3057b0f45c8f' } }),
  line({ type: 'session.error', data: { errorType: 'query', message: 'Execution failed: Model "nope-model" is not available.' } }),
  line({ type: 'result', sessionId: 'd43c2e34-2437-4912-86f2-3057b0f45c8f', exitCode: 1 }),
].join('\n');

test('Copilot\'s reply is its last message, its session the run\'s', () => {
  assert.deepEqual(readResult(COPILOT_RUN, 'copilot'),
    { reply: 'hi', failed: false, errored: false, why: '', costUsd: null, session: '1c4b5636-e16a-4455-885c-087477161826', turns: 2 });
  assert.deepEqual(readResult(COPILOT_FAILED, 'copilot'),
    { reply: '', failed: true, errored: true, why: 'Execution failed: Model "nope-model" is not available.', costUsd: null, session: 'd43c2e34-2437-4912-86f2-3057b0f45c8f', turns: 1 });
  assert.equal(readResult('copilot: command not found', 'copilot'), null);
});

const part = (type, extra = {}) => line({ type, sessionID: 'ses_d8c1b0b76ffeVkWbtx0QKRPBt6', part: { messageID: 'msg_2', type, ...extra } });
const OPENCODE_RUN = [
  line({ type: 'text', sessionID: 'ses_d8c1b0b76ffeVkWbtx0QKRPBt6', part: { messageID: 'msg_1', type: 'text', text: 'Reading.' } }),
  part('step_start'), part('text', { text: 'h' }), part('text', { text: 'i' }), part('step_finish', { reason: 'stop' }),
].join('\n');
const OPENCODE_FAILED = line({ type: 'error', sessionID: 'ses_d8c1ad5c1ffeBeuKawoP3hi01N', error: { type: 'provider.no-route', message: 'Model unavailable: nope/nope' } });

test('OpenCode\'s reply is the text of its last message, its session the run\'s', () => {
  assert.deepEqual(readResult(OPENCODE_RUN, 'opencode'),
    { reply: 'hi', failed: false, errored: false, why: '', costUsd: null, session: 'ses_d8c1b0b76ffeVkWbtx0QKRPBt6', turns: 2 });
  assert.deepEqual(readResult(OPENCODE_FAILED, 'opencode'),
    { reply: '', failed: true, errored: true, why: 'Model unavailable: nope/nope', costUsd: null, session: 'ses_d8c1ad5c1ffeBeuKawoP3hi01N', turns: 1 });
  assert.equal(readResult('', 'opencode'), null);
});

test('a kept report finds the reply whichever agent ran', () => {
  assert.equal(replyIn(COPILOT_RUN), 'hi');
  assert.equal(replyIn(OPENCODE_RUN), 'hi');
});
