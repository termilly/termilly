// Tests for which terminals' output is saved (src/Termilly.Desktop/wwwroot/js/agentoutput.js): a shell's always; an
// agent's not with a closed terminal, and not in the session snapshot when the agent draws it again as it resumes.
// Run with: node --test tests/js/agentoutput.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { savedWhenClosed, savedInSnapshot } = await import(`${js}/agentoutput.js`);
const { AGENT_KIND } = await import(`${js}/constants.js`);

const SESSION = '0f3a9c1e-1111-2222-3333-444455556666';
const shell = /** @type {any} */ ({ id: 't1' });
/** @param {string} kind @param {string | null} session */
const agent = (kind, session) => /** @type {any} */ ({ id: 't2', agent: { source: 'hooks', kind, session } });

test('a shell terminal is saved when closed and in the snapshot', () => {
  assert.equal(savedWhenClosed(shell), true);
  assert.equal(savedInSnapshot(shell), true);
});

test('a terminal closed with an agent running is not saved', () => {
  assert.equal(savedWhenClosed(agent(AGENT_KIND.claude, SESSION)), false);
  assert.equal(savedWhenClosed(agent(AGENT_KIND.codex, SESSION)), false);
});

test('Claude Code with a session to resume is not saved in the snapshot: it draws itself again', () => {
  assert.equal(savedInSnapshot(agent(AGENT_KIND.claude, SESSION)), false);
});

test('Claude Code with no session yet, and Codex, are saved in the snapshot', () => {
  assert.equal(savedInSnapshot(agent(AGENT_KIND.claude, null)), true);
  assert.equal(savedInSnapshot(agent(AGENT_KIND.codex, SESSION)), true);
});

test('a terminal whose agent has exited is a shell again', () => {
  const tab = /** @type {any} */ ({ id: 't3', agent: { source: 'alert', kind: AGENT_KIND.claude, session: SESSION } });
  assert.equal(savedWhenClosed(tab), true);
  assert.equal(savedInSnapshot(tab), true);
});
