// Tests for agentsession.js: the agent session a terminal holds, kept when it closes or at a snapshot, and read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentSessionOf, closedAgentSessionOf, savedAgentSession } from '../../src/Termilly.Desktop/wwwroot/js/agentsession.js';

const SESSION = '0e4444a1-30c0-4b76-9b2e-9994ffbea699';
const OTHER = '1f5555b2-41d1-4c87-8c3f-aaa5ffcfb700';

test('a running agent\'s session is kept, with its agent and folder', () => {
  const tab = { agent: { session: SESSION, kind: 'codex', folder: '/home/a/repo', hadTurn: true } };
  assert.deepEqual(agentSessionOf(tab), { agentSession: SESSION, agentKind: 'codex', agentFolder: '/home/a/repo' });
});

test('a hibernated session is kept, then one still waiting to resume', () => {
  assert.deepEqual(agentSessionOf({ hibernated: { session: SESSION, kind: 'claude', folder: 'D:\\x' } }),
    { agentSession: SESSION, agentKind: 'claude', agentFolder: 'D:\\x' });
  assert.deepEqual(agentSessionOf({ start: { resumeSession: OTHER, resumeKind: 'codex', resumeFolder: null } }),
    { agentSession: OTHER, agentKind: 'codex', agentFolder: null });
});

test('no session, or one that is no session id, keeps nothing', () => {
  assert.equal(agentSessionOf({}), null);
  assert.equal(agentSessionOf({ agent: { session: 'x; rm -rf ~', kind: 'claude', hadTurn: true } }), null);
});

test('a closing terminal keeps its agent\'s session only once the agent had a turn', () => {
  assert.equal(closedAgentSessionOf({ agent: { session: SESSION, kind: 'claude', hadTurn: false } }), null);
  assert.equal(closedAgentSessionOf({ agent: { session: SESSION, kind: 'claude', hadTurn: true } })?.agentSession, SESSION);
  assert.equal(closedAgentSessionOf({ hibernated: { session: SESSION, kind: 'claude' } })?.agentSession, SESSION);
});

test('a resumed conversation is kept when closed before its next turn', () => {
  const tab = { resumedSession: SESSION, agent: { session: SESSION, kind: 'claude', hadTurn: false } };
  assert.equal(closedAgentSessionOf(tab)?.agentSession, SESSION);
  assert.equal(closedAgentSessionOf({ ...tab, resumedSession: OTHER }), null, 'another session, new and without a turn');
});

test('a saved session is read back; Claude Code when the agent isn\'t said', () => {
  assert.deepEqual(savedAgentSession({ agentSession: SESSION, agentFolder: 'D:\\x' }), { session: SESSION, kind: 'claude', folder: 'D:\\x' });
  assert.deepEqual(savedAgentSession({ agentSession: SESSION, agentKind: 'codex' }), { session: SESSION, kind: 'codex', folder: null });
});

test('a saved entry without a usable session, agent or folder resumes nothing of it', () => {
  assert.equal(savedAgentSession({}), null);
  assert.equal(savedAgentSession({ agentSession: 'not a session' }), null);
  assert.equal(savedAgentSession({ agentSession: SESSION, agentKind: 'bash' }), null);
  assert.equal(savedAgentSession({ agentSession: SESSION, agentFolder: 'D:\\x\ny' })?.folder, null);
});
