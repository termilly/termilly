// Broadcast input and an agent that's still resuming (src/Termilly.Desktop/wwwroot/js/broadcast.js): what's typed would
// land around its resume command and spoil it, so it joins once its agent is back.
// Run with: node --test tests/js/broadcastresuming.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { startBroadcast, inputTargets, BROADCAST_SCOPE } = await import(`${js}/broadcast.js`);

test('a terminal whose agent still resumes gets broadcast input only once it is back', async () => {
  const shell = /** @type {any} */ ({ id: 'b1', profile: 'pwsh', tags: ['all'], view: { el: null } });
  const agent = /** @type {any} */ ({ id: 'b2', profile: 'pwsh', tags: ['all'], view: { el: null }, resuming: { kind: 'claude', session: 's1' } });
  for (const tab of [shell, agent]) state.tabs.set(tab.id, tab);
  await startBroadcast(`${BROADCAST_SCOPE.tagPrefix}all`, shell);
  assert.deepEqual(inputTargets(shell).map(t => t.id), ['b1']);
  agent.resuming = null;
  assert.deepEqual(inputTargets(shell).map(t => t.id), ['b1', 'b2']);
});
