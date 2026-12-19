// An agent's badge in a terminal: SSH's letters on its corner when the agent runs at the other end of an SSH connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { tabBadgeHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/ui.js');

state.profiles = /** @type {any} */ ([
  { id: 'pwsh', name: 'PowerShell', icon: 'pwsh' },
  { id: 'ssh:optiplex', name: 'optiplex', icon: 'ssh', source: 'ssh' },
]);
const CLAUDE = { source: 'hooks', kind: 'claude' };
const terminal = (profile, agent = null) => /** @type {any} */ ({ id: 't', profile, agent });
const CORNER = 'class="badge-corner"';

test('Claude over SSH shows Claude with SSH\'s letters on its corner', () => {
  const html = tabBadgeHtml(terminal('ssh:optiplex', CLAUDE));
  assert.match(html, /data-icon="claude"/);
  assert.ok(html.includes(CORNER));
  const corner = html.slice(html.indexOf(CORNER));
  assert.match(corner, /viewBox="0 0 13 9"/);
  assert.equal(corner.split('h1v1h-1z').length - 1, 33, 'S, S and H at 3 by 5, 11 pixels each');
  assert.ok(html.includes('title="Claude Code is running over SSH"'));
});

test('a local Claude, and an SSH shell with no agent, stay as they were', () => {
  assert.ok(!tabBadgeHtml(terminal('pwsh', CLAUDE)).includes(CORNER));
  const shell = tabBadgeHtml(terminal('ssh:optiplex'));
  assert.match(shell, /data-icon="ssh"/);
  assert.ok(!shell.includes(CORNER));
});
