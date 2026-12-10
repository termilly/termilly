// Tests for a terminal's status bar (js/statusbar.js): an agent's bar is marked, so it looks the same in the Termilly
// view and on the agent's own screen (css/statusbar.css).
// Run with: node --test tests/js/statusbar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { updateStatusBar, AGENT_BAR } = await import(`${js}/statusbar.js`);
const { state } = await import(`${js}/store.js`);

const tabWith = program => ({ id: 't1', interactive: program, view: { status: globalThis.document.createElement('div') } });

test('an agent\'s status bar is marked as an agent\'s, whichever view shows; a shell\'s is not', () => {
  state.settings.terminal = { ...(state.settings.terminal ?? {}), statusBar: true };
  const agent = tabWith('claude');
  updateStatusBar(agent);
  assert.equal(agent.view.status.classList.contains(AGENT_BAR), true);
  const shell = tabWith(undefined);
  updateStatusBar(shell);
  assert.equal(shell.view.status.classList.contains(AGENT_BAR), false);
  agent.interactive = undefined;
  updateStatusBar(agent);
  assert.equal(agent.view.status.classList.contains(AGENT_BAR), false, 'the mark goes when the agent quits');
});
