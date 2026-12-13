// End-to-end: Codex that updated itself from its start offer and ended ("Please restart Codex.") is started again
// with the same command, once (js/codexupdate.js).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './process.mjs';

/**
 * What Codex 0.177.3 prints after "Update now", then it ends, after wiping the screen and scrollback as it starts
 * (which takes the mark where the command's output began). The fake does so on every start.
 */
const UPDATED = '\x1b[H\x1b[2J\x1b[3J' + 'Updating Codex via `npm install -g @openai/codex`...\r\nchanged 2 packages in 16s\r\n\r\n🎉 Update ran successfully! Please restart Codex.\r\n';

let app;
let failed = false;
after(async () => { await app?.stop({ failed }); });

test('Codex is started again after it updated itself, once', { timeout: 180_000 }, async () => {
  try {
    app = await startApp({ name: 'codex-update', agents: { codex: { stdout: UPDATED } } });
    await app.waitFor('.pane .xterm');
    const runs = async () => (await app.agentCalls()).filter(c => c.agent === 'codex' && c.args[0] !== '--version' && c.args[0] !== 'app-server').length;
    await app.eval(async t => {
      const { focusedTab } = await t.import('panes.js');
      (await t.import('terminals.js')).typeAtPrompt(focusedTab(), 'codex');
    });
    await until(async () => (await runs()) >= 2, 'Codex started again');
    // The fake updates again on its second start: Codex isn't started a third time.
    await new Promise(resolve => setTimeout(resolve, 5000));
    assert.equal(await runs(), 2);
  } catch (error) {
    failed = true;
    throw error;
  }
});
