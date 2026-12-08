// Tests for agentline.js's Stop: each agent gets the keys that interrupt it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { pressInterrupt } = await import('../../src/Termilly.Desktop/wwwroot/js/agentline.js');

const ESC = '\x1b';
const CTRL_C = '\x03';

/** What's typed into a terminal whose agent is stopped, with the waits between. */
async function typed(agent, leavesAfter = Infinity) {
  const tab = /** @type {any} */ ({ id: 't', agent });
  const keys = [];
  await pressInterrupt(tab, (_, key) => { keys.push(key); if (keys.length >= leavesAfter) tab.agent = { ...agent, state: 'idle' }; }, async () => { keys.push('wait'); });
  return keys;
}

test('Claude Code and Codex get one Esc, as does an agent that isn\'t named', async () => {
  for (const kind of ['claude', 'codex', undefined]) assert.deepEqual(await typed({ kind, state: 'working' }), [ESC]);
});

test('OpenCode gets Esc twice, apart; Copilot gets Ctrl+C', async () => {
  assert.deepEqual(await typed({ kind: 'opencode', state: 'working' }), [ESC, 'wait', ESC]);
  assert.deepEqual(await typed({ kind: 'copilot', state: 'working' }), [CTRL_C]);
});

test('the second key isn\'t typed into an agent that has stopped', async () => {
  assert.deepEqual(await typed({ kind: 'opencode', state: 'needs-input' }, 1), [ESC, 'wait']);
});
