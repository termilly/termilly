// Tests for an agent whose program has gone (js/agentstatus.js agentLeft): whoever reported it, its terminal shows no
// agent after (the Termilly view's "is working" goes with it). Codex says nothing as it exits; Claude Code's last hook
// may never come.
// Run with: node --test tests/js/agentleft.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

await import('./domstub.mjs');
const { agentLeft } = await import('../../src/Termilly.Desktop/wwwroot/js/agentstatus.js');
const { AGENT_SOURCE, AGENT_STATE } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

const tabWith = source => ({ id: 't1', agent: { state: AGENT_STATE.working, source, kind: 'codex' } });

for (const source of [AGENT_SOURCE.hooks, AGENT_SOURCE.poll, AGENT_SOURCE.program]) {
  test(`an agent reported by ${source} is gone once its program is`, () => {
    const tab = tabWith(source);
    agentLeft(tab);
    assert.equal(tab.agent, null);
  });
}
