// Tests for what can be opened in a workspace, by kind (src/Termilly.Desktop/wwwroot/js/newkinds.js): the + menu's
// groups by source and the empty workspace page's rows, with the default shell first.
// Run with: node --test tests/js/newkinds.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { groupBySource, launcherRows, newMenuGroups, shortcutDigit, isAgentProfile, sourceOf, KIND, KIND_SOURCES } = await import('../../src/Termilly.Desktop/wwwroot/js/newkinds.js');

const PROFILES = [
  { id: 'pwsh', name: 'PowerShell', icon: 'pwsh' },
  { id: 'bash', name: 'Git Bash', icon: 'bash' },
  { id: 'claude', name: 'Claude Code', icon: 'claude', startCommand: 'claude' },
  { id: 'cmd', name: 'Command Prompt', icon: 'cmd' },
  { id: 'ubuntu', name: 'Ubuntu', icon: 'wsl', source: 'wsl' },
  { id: 'optiplex', name: 'optiplex', icon: 'ssh', source: 'ssh' },
  { id: 'codex', name: 'Codex', icon: 'codex', startCommand: 'codex' },
  { id: 'web', name: 'web', icon: 'docker', source: 'docker' },
  { id: 'mine', name: 'Mine', icon: 'custom', source: 'custom' },
  { id: 'mac', name: 'mac', icon: 'ssh', source: 'ssh' },
];
const ids = list => list.map(p => p.id);

test('a shell the host found says no source: it is one of this computer\'s shells', () => {
  assert.equal(sourceOf({}), 'local');
  assert.equal(sourceOf({ source: 'ssh' }), 'ssh');
});

test('the + menu\'s Terminals: shells, then WSL, then your profiles, each under its heading, agents among the shells', () => {
  const groups = groupBySource(PROFILES, KIND_SOURCES[KIND.terminals]);
  assert.deepEqual(groups.map(g => g.label), ['Shells', 'WSL', 'Your profiles']);
  assert.deepEqual(ids(groups[0].profiles), ['pwsh', 'bash', 'claude', 'cmd', 'codex']);
});

test('the + menu\'s Hosts: SSH hosts then containers; a source with none has no heading', () => {
  const groups = groupBySource(PROFILES, KIND_SOURCES[KIND.hosts]);
  assert.deepEqual(groups.map(g => g.label), ['SSH hosts', 'Containers']);
  assert.deepEqual(ids(groups[0].profiles), ['optiplex', 'mac']);
});

test('the page\'s rows: shells without the agents, the agents on their own row, then the hosts', () => {
  const rows = launcherRows(PROFILES, 'pwsh');
  assert.deepEqual(ids(rows.terminals), ['pwsh', 'bash', 'cmd', 'ubuntu', 'mine']);
  assert.deepEqual(ids(rows.agents), ['claude', 'codex']);
  assert.deepEqual(ids(rows.hosts), ['optiplex', 'mac', 'web']);
});

test('the default shell comes first in its row, the rest keep their order', () => {
  assert.deepEqual(ids(launcherRows(PROFILES, 'cmd').terminals), ['cmd', 'pwsh', 'bash', 'ubuntu', 'mine']);
  assert.deepEqual(ids(launcherRows(PROFILES, 'codex').agents), ['codex', 'claude']);
  assert.deepEqual(ids(launcherRows(PROFILES, 'gone').terminals), ['pwsh', 'bash', 'cmd', 'ubuntu', 'mine']);
});

test('another computer\'s places are agents by their badge, as it sends no command', () => {
  const places = [{ id: 'a', name: 'PowerShell', icon: 'pwsh', source: null }, { id: 'b', name: 'Claude Code', icon: 'claude', source: null }, { id: 'c', name: 'srv', icon: 'ssh', source: 'ssh' }];
  assert.equal(isAgentProfile(places[1]), true);
  const rows = launcherRows(places, null);
  assert.deepEqual([ids(rows.terminals), ids(rows.agents), ids(rows.hosts)], [['a'], ['b'], ['c']]);
});

test('Ctrl+Shift+digit goes by a profile\'s place among all of them, up to 9', () => {
  const many = Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, name: `p${i}` }));
  assert.equal(shortcutDigit(many, many[0]), 1);
  assert.equal(shortcutDigit(many, many[8]), 9);
  assert.equal(shortcutDigit(many, many[9]), null);
  assert.equal(shortcutDigit(PROFILES, PROFILES[3]), 4);
});

test('the + menu\'s groups: agents of any source apart, then the shells, SSH hosts, and containers and serial ports', () => {
  const serial = { id: 'com3', name: 'COM3', icon: 'serial', source: 'serial' };
  const far = { id: 'far', name: 'claude on mac', icon: 'claude', source: 'ssh' };
  const groups = newMenuGroups([...PROFILES, serial, far]);
  assert.deepEqual(ids(groups.agents), ['claude', 'codex', 'far']);
  assert.deepEqual(ids(groups.terminals), ['pwsh', 'bash', 'cmd', 'ubuntu', 'mine']);
  assert.deepEqual(ids(groups.ssh), ['optiplex', 'mac']);
  assert.deepEqual(ids(groups.devices), ['web', 'com3']);
});
