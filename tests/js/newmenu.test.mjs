// Tests for the + menu (src/Termilly.Desktop/wwwroot/js/newmenu.js): its one list, and finding in it.
// Run with: node --test tests/js/newmenu.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuLabels, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { renderNewMenu, openNewMenu } = await import(`${js}newmenu.js`);

const items = globalThis.document.getElementById('profile-items');
const find = globalThis.document.getElementById('new-find');
const PROFILES = [
  { id: 'pwsh', name: 'PowerShell', icon: 'pwsh', description: 'pwsh.exe' },
  { id: 'cmd', name: 'Command Prompt', icon: 'cmd', description: 'cmd.exe' },
  { id: 'claude', name: 'Claude Code', icon: 'claude', startCommand: 'claude', description: 'claude in PowerShell' },
  { id: 'optiplex', name: 'optiplex', icon: 'ssh', source: 'ssh', description: '192.168.0.122' },
  { id: 'web', name: '<web>', icon: 'docker', source: 'docker', description: 'nginx' },
];

/** The menu's rows, by profile or entry; its headings; and the picked row. */
const shown = () => ({
  rows: [...items.innerHTML.matchAll(/data-(?:profile|new)="(\w+)"/g)].map(m => m[1]),
  heads: [...items.innerHTML.matchAll(/class="menu-group"><span>([^<]+)</g)].map(m => m[1]),
  picked: /new-row sel"[^>]*data-(?:profile|new)="(\w+)"/.exec(items.innerHTML)?.[1],
});
const type = text => { find.value = text; find.dispatch('input'); };
const reset = (profiles = PROFILES) => {
  closeMenus();
  Object.assign(state, { profiles, workspaces: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B & co' }], activeId: 'A' });
  state.settings.shells.defaultProfile = 'pwsh';
  state.settings.shells.dynamicSources = true;
  type('');
};

test('one list: agents, then shells, with the hosts behind entries of their own', () => {
  reset();
  assert.deepEqual(shown(), { rows: ['claude', 'worktree', 'teamRun', 'pwsh', 'cmd', 'ssh', 'devices'], heads: ['Agents', 'Terminals'], picked: 'claude' });
  assert.match(items.innerHTML, /data-profile="pwsh"[\s\S]*?Default[\s\S]*?data-profile="cmd"/);
  assert.equal(items.innerHTML.split('Default').length, 2);
});

test('hosts with none are left out; containers stay while they are looked for, to look again', () => {
  reset(PROFILES.slice(0, 3));
  assert.deepEqual(shown().rows.slice(-2), ['cmd', 'devices']);
  items.dispatch('click', { target: { closest: () => ({ dataset: { i: '5' } }) } });
  assert.deepEqual(menuLabels(), ['Refresh containers and pods']);
  state.settings.shells.dynamicSources = false;
  type('');
  assert.equal(shown().rows.at(-1), 'cmd');
});

test('typing finds hosts too, by name or where they are, with the best match picked for Enter', () => {
  reset();
  type('opt'); // also in Command Pr-o-m-p-t, which comes first in the list
  assert.equal(shown().picked, 'optiplex');
  type('192.168');
  assert.deepEqual(shown(), { rows: ['optiplex'], heads: ['SSH hosts'], picked: 'optiplex' });
  type('web');
  assert.ok(items.innerHTML.includes('&lt;') && !items.innerHTML.includes('<web>'));
  type('new team');
  assert.equal(shown().picked, 'team');
  type('zzz');
  assert.match(items.innerHTML, /Nothing found/);
  find.dispatch('keydown', { key: 'Enter' }); // nothing to open
});

test('profiles found while the menu is open keep what is typed and the picked row', () => {
  reset();
  find.dispatch('keydown', { key: 'ArrowDown' });
  find.dispatch('keydown', { key: 'ArrowDown' });
  find.dispatch('keydown', { key: 'ArrowDown' });
  state.profiles = [{ id: 'codex', name: 'Codex', icon: 'codex', startCommand: 'codex' }, ...PROFILES];
  renderNewMenu();
  assert.equal(shown().picked, 'pwsh');
});

test('opened from another workspace\'s +, it says which one, also while finding', () => {
  reset();
  openNewMenu(globalThis.document.createElement('button'), 'B');
  assert.match(items.innerHTML, /<span>Agents<\/span><span class="new-where">in B &amp; co<\/span>/);
  type('opt');
  assert.equal(items.innerHTML.split('in B &amp; co').length, 2);
});
