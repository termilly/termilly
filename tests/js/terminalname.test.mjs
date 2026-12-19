// Tests for the name a terminal shows (store.js tabTitle): the user's, else the agent's while one runs in it, else its shell's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state, tabTitle, shellTitle, nameToKeep } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { terminalsFor } = await import('../../src/Termilly.Desktop/wwwroot/js/scheduleterminal.js');

state.profiles = [
  { id: 'cmd', name: 'Command Prompt', source: 'local' },
  { id: 'ubuntu', name: 'Ubuntu', source: 'wsl' },
  { id: 'server', name: 'optiplex', source: 'ssh' },
  { id: 'mine', name: 'Work shell', source: 'custom' },
];

/** What the host sees in a terminal where OpenCode was typed. */
const OPENCODE = 'opencode.exe';

test('an agent typed in a shell names its terminal while it runs', () => {
  const tab = { profile: 'cmd' };
  assert.equal(tabTitle(tab), 'Command Prompt');
  for (const [program, name] of [[OPENCODE, 'OpenCode'], ['copilot.exe', 'GitHub Copilot'], ['claude.exe', 'Claude Code'], ['codex.exe', 'Codex']]) {
    tab.interactive = program;
    assert.equal(tabTitle(tab), name);
  }
  tab.interactive = 'vim.exe';
  assert.equal(tabTitle(tab), 'Command Prompt');
  tab.interactive = null;
  assert.equal(tabTitle(tab), 'Command Prompt');
  assert.equal(tabTitle({ profile: 'ubuntu', agent: { source: 'hooks', kind: 'codex' } }), 'Codex');
});

test('names the user gave stay: the terminal\'s, a server\'s, their own profile\'s', () => {
  assert.equal(tabTitle({ profile: 'cmd', name: 'api', interactive: OPENCODE }), 'api');
  assert.equal(tabTitle({ profile: 'server', interactive: OPENCODE }), 'optiplex');
  assert.equal(tabTitle({ profile: 'mine', interactive: OPENCODE }), 'Work shell');
});

test('"claude in ..." still names the shell', () => {
  assert.equal(shellTitle({ profile: 'cmd', interactive: OPENCODE }), 'Command Prompt');
  assert.equal(shellTitle({ profile: 'cmd', name: 'api', interactive: OPENCODE }), 'api');
});

test('a rename that leaves the name as it was doesn\'t fix the agent\'s name to the terminal', () => {
  const tab = { profile: 'cmd', interactive: OPENCODE };
  for (const same of ['', '  ', 'OpenCode', 'Command Prompt']) assert.equal(nameToKeep(tab, same), null);
  assert.equal(nameToKeep(tab, ' api '), 'api');
});

test('a schedule finds its terminal by the shell\'s name, an agent in it or not', () => {
  const tab = { id: 't', wsId: 'w', profile: 'cmd', tags: [], interactive: OPENCODE };
  state.tabs.set(tab.id, tab);
  assert.deepEqual(terminalsFor({ terminal: 'command prompt' }), [tab]);
  state.tabs.delete(tab.id);
});
