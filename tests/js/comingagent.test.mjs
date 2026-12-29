// Tests for a child terminal's icon and name while its agent is still on its way (js/comingagent.js): its agent's from
// the moment its row shows, its shell's again when the agent didn't start.
// Run with: node --test tests/js/comingagent.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, tabTitle } = await import(`${js}/store.js`);
const { tabBadgeHtml } = await import(`${js}/ui.js`);

state.profiles = [{ id: 'pwsh', name: 'PowerShell', icon: 'pwsh', source: 'local' }];
const tab = (extra = {}) => ({ id: 't2', profile: 'pwsh', tags: [], openedBy: 't1', start: { command: null }, ...extra });
/** Its start command, typed this long ago. */
const typed = ago => ({ command: null, typed: { command: 'claude --model opus', at: Date.now() - ago } });
const iconOf = t => tabBadgeHtml(t).match(/data-icon="([^"]+)"/)?.[1];

test('a child shows its agent before the agent’s command is typed', () => {
  for (const kind of ['claude', 'codex', 'copilot', 'opencode']) assert.equal(iconOf(tab({ start: { command: `${kind} "Fix it"` } })), kind);
  assert.equal(tabTitle(tab({ start: { command: 'claude' } })), 'Claude Code');
  assert.match(tabBadgeHtml(tab({ start: { command: 'claude' } })), /Claude Code is starting here/);
});

test('so does one an agent started as a worker, or a chat sent its prompt', () => {
  const start = { command: 'codex' };
  assert.equal(iconOf(tab({ openedBy: null, worker: { parent: 't1' }, start })), 'codex');
  assert.equal(iconOf(tab({ openedBy: null, startedFrom: { parent: 't1' }, start })), 'codex');
});

test('it stays the agent’s while the command is typed and the agent loads', () => {
  assert.equal(iconOf(tab({ resuming: { kind: 'claude', session: null, fresh: true } })), 'claude');
  assert.equal(iconOf(tab({ start: typed(0) })), 'claude');
  assert.equal(iconOf(tab({ interactive: 'claude.exe' })), 'claude');
});

test('a child whose agent didn’t start, or with another command, shows its shell', () => {
  assert.equal(iconOf(tab()), 'pwsh');
  assert.equal(tabTitle(tab()), 'PowerShell');
  assert.equal(iconOf(tab({ start: { command: 'npm run dev' } })), 'pwsh');
  assert.equal(iconOf(tab({ start: typed(60_000) })), 'pwsh');
  assert.equal(iconOf(tab({ start: typed(1000), lastCommand: { command: 'claude', startedAt: Date.now() - 500 } })), 'pwsh');
  assert.equal(iconOf(tab({ exited: true, start: { command: 'claude' } })), 'pwsh');
});

test('a terminal nobody started shows its shell until its agent runs, as before', () => {
  const own = tab({ openedBy: null, start: { command: 'claude' } });
  assert.equal(iconOf(own), 'pwsh');
  assert.equal(tabTitle(own), 'PowerShell');
});
