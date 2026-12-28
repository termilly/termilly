// Tests for the + menu (src/Termilly.Desktop/wwwroot/js/newmenu.js): its one list, and finding in it.
// Run with: node --test tests/js/newmenu.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuLabels, menuShape, clickMenuRow, closeMenus, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, restore, saveNow } = await import(`${js}store.js`);
const { renderNewMenu, openNewMenu } = await import(`${js}newmenu.js`);
const { openWorkspaceMenu } = await import(`${js}sidebar.js`);
const { isOpen, anyOpen, closeAll } = await import(`${js}popups.js`);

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
  state.newMenuPins = [];
  Object.assign(state, { profiles, workspaces: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B & co' }], activeId: 'A' });
  state.settings.shells.defaultProfile = 'pwsh';
  state.settings.shells.dynamicSources = true;
  type('');
};

test('one list: agents, then shells, with the hosts behind entries of their own', () => {
  reset();
  assert.deepEqual(shown(), { rows: ['claude', 'teamRun', 'pwsh', 'cmd', 'computer', 'ssh', 'devices'], heads: ['Agents', 'Terminals'], picked: 'claude' });
  assert.match(items.innerHTML, /data-profile="pwsh"[\s\S]*?Default[\s\S]*?data-profile="cmd"/);
  assert.equal(items.innerHTML.split('Default').length, 2);
});

test('a worktree is picked where the agent opens, so the menu has no row of its own for it', () => {
  reset();
  type('worktree');
  assert.deepEqual(shown().rows, []);
  type('');
});

test('with no agent installed there is no Team run, nor by typing; it comes once one is found', () => {
  reset(PROFILES.filter(p => p.id !== 'claude'));
  assert.deepEqual(shown(), { rows: ['pwsh', 'cmd', 'computer', 'ssh', 'devices'], heads: ['Terminals'], picked: 'pwsh' });
  for (const typed of ['team run', 'new team']) {
    type(typed);
    assert.deepEqual(shown().rows, [], typed);
  }
  type('');
  state.profiles = PROFILES;
  renderNewMenu();
  assert.deepEqual(shown().rows.slice(0, 2), ['claude', 'teamRun']);
});

test('rows show no shortcut digits, no keys on hover and no counts of their submenus', () => {
  reset();
  assert.doesNotMatch(items.innerHTML, /new-digit|new-keys|<kbd|Ctrl|>\s*\d+\s*</);
});

/** Clicks an entry of the menu, by its data-new. */
const clickEntry = make => items.dispatch('click', { target: { closest: () => ({ dataset: { i: String(shown().rows.indexOf(make)) } }) } });
/** Clicks a row's pin. @param {string} id its data-profile or data-new */
const clickPin = id => items.dispatch('click', { target: { closest: () => ({ dataset: { i: String(shown().rows.indexOf(id)), newPin: '' } }) } });

/** Pins the row picked by typing its name. @param {string} name */
const clickEntryPin = name => {
  type(name);
  find.dispatch('keydown', { key: 'p', code: 'KeyP', altKey: true });
  type('');
};

test('a pinned row moves right under the find box, in the order pinned, and back when unpinned', () => {
  reset();
  clickPin('cmd');
  clickPin('ssh');
  assert.deepEqual(shown(), { rows: ['cmd', 'ssh', 'claude', 'teamRun', 'pwsh', 'computer', 'devices'], heads: ['Pinned', 'Agents', 'Terminals'], picked: 'ssh' });
  assert.match(items.innerHTML, /data-profile="cmd"[\s\S]*?title="Unpin \([\s\S]*?data-profile="claude"[\s\S]*?title="Pin to the top \(/);
  clickPin('cmd');
  clickPin('ssh');
  assert.deepEqual(shown().rows, ['claude', 'teamRun', 'pwsh', 'cmd', 'computer', 'ssh', 'devices']);
  assert.deepEqual(shown().heads, ['Agents', 'Terminals']);
});

test('a host found by typing can be pinned: the found list stays, and the menu starts with it', () => {
  reset();
  type('opt');
  const { rows } = shown();
  clickPin('optiplex');
  assert.deepEqual(shown().rows, rows);
  type('');
  assert.deepEqual([shown().rows[0], shown().picked], ['optiplex', 'optiplex']);
  assert.match(items.innerHTML, /192\.168\.0\.122/);
});

test('a pin whose shell is gone leaves nothing, and is back with it', () => {
  reset();
  clickPin('cmd');
  state.profiles = PROFILES.filter(p => p.id !== 'cmd');
  type('');
  assert.deepEqual(shown().heads, ['Agents', 'Terminals']);
  state.profiles = PROFILES;
  type('');
  assert.equal(shown().rows[0], 'cmd');
});

test('Alt+P pins the picked row, which stays picked', () => {
  reset();
  find.dispatch('keydown', { key: 'ArrowDown' });
  const altP = () => find.dispatch('keydown', { key: 'π', code: 'KeyP', altKey: true });
  altP();
  assert.deepEqual([shown().rows[0], shown().picked], ['teamRun', 'teamRun']);
  find.dispatch('keydown', { key: 'p', code: 'KeyP', altKey: true, repeat: true });
  assert.equal(shown().rows[0], 'teamRun', 'held down, it pins once');
  altP();
  assert.deepEqual([shown().rows[0], shown().picked], ['claude', 'teamRun']);
});

test('pinning a profile called as an entry is leaves the entry where it was', () => {
  reset([...PROFILES, { id: 'new:ssh', name: 'Mine', icon: 'pwsh', source: 'custom' }]);
  clickEntryPin('Mine');
  assert.deepEqual([shown().heads[0], shown().rows.filter(id => id === 'ssh').length], ['Pinned', 1]);
});

test('an entry unpinned stays picked beside a profile called the same', () => {
  reset([{ id: 'ssh', name: 'Mine', icon: 'pwsh', source: 'custom' }, ...PROFILES]);
  clickEntryPin('Mine');
  clickEntryPin('Mine');
  for (let i = 0; i < 20; i++) find.dispatch('keydown', { key: 'ArrowDown' });
  find.dispatch('keydown', { key: 'ArrowUp' });
  const altP = () => find.dispatch('keydown', { key: 'p', code: 'KeyP', altKey: true });
  altP();
  altP();
  assert.match(items.innerHTML, /new-row sel"[^>]*data-new="ssh"/);
});

test('pins come back after a restart', () => {
  restore({ version: 1, workspaces: [], newMenuPins: ['profile:cmd', 7, 'profile:cmd', 'new:ssh'] });
  assert.deepEqual(state.newMenuPins, ['profile:cmd', 'new:ssh']);
  saveNow();
  assert.deepEqual(sentToHost.findLast(m => m.type === 'state:save').state.newMenuPins, ['profile:cmd', 'new:ssh']);
  restore({ version: 1, workspaces: [] });
});

/** The title of the dialog open, which is then closed. */
const dialogTitle = () => {
  const layer = globalThis.document.body.children.find(c => c.className === 'modal-layer');
  layer?.remove();
  return /<h3>([^<]+)</.exec(layer?.innerHTML ?? '')?.[1];
};

test('Add new Termilly computer, above the SSH hosts, opens the pairing dialog; typing finds it', () => {
  reset();
  clickEntry('computer');
  assert.equal(dialogTitle(), 'Add a Termilly computer');
  type('termilly comp');
  assert.deepEqual(shown(), { rows: ['computer'], heads: ['Termilly computers'], picked: 'computer' });
  find.dispatch('keydown', { key: 'Enter' });
  assert.equal(dialogTitle(), 'Add a Termilly computer');
});

test('the SSH hosts start with Add new SSH host, which opens the connection dialog; typing finds it', () => {
  reset();
  clickEntry('ssh');
  assert.deepEqual(menuShape(), ['Add new SSH host', '-', 'optiplex']);
  clickMenuRow('Add new SSH host');
  assert.equal(dialogTitle(), 'New SSH connection');
  type('new ssh');
  assert.deepEqual(shown(), { rows: ['sshHost'], heads: ['SSH hosts'], picked: 'sshHost' });
});

test('with no hosts the SSH hosts still offer to add one', () => {
  reset(PROFILES.slice(0, 3));
  clickEntry('ssh');
  assert.deepEqual(menuShape(), ['Add new SSH host']);
});

test('containers stay while they are looked for, to look again', () => {
  reset(PROFILES.slice(0, 3));
  assert.deepEqual(shown().rows.slice(-2), ['ssh', 'devices']);
  clickEntry('devices');
  assert.deepEqual(menuLabels(), ['Refresh containers and pods']);
  state.settings.shells.dynamicSources = false;
  type('');
  assert.equal(shown().rows.at(-1), 'ssh');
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

const menu = globalThis.document.getElementById('profile-menu');
const WS = { id: 'B', name: 'B & co', cwd: null, layout: null };
/** The workspace B's right-click menu, with its New terminal here opened. */
const openBeside = () => {
  closeAll();
  reset();
  state.workspaces[1] = WS;
  openWorkspaceMenu(WS, { x: 1, y: 1 });
  clickMenuRow('New terminal here');
};

test('a workspace\'s right-click menu starts with New terminal here, then the default terminal', () => {
  openBeside();
  assert.deepEqual(menuLabels().slice(0, 3), ['New terminal here', 'New default terminal here', 'Start a team run here']);
});

test('New terminal here opens the + menu beside the right-click menu, for that workspace', () => {
  openBeside();
  assert.equal(isOpen(menu), true);
  assert.ok(menuLabels().includes('New default terminal here'), 'the right-click menu stays open');
  assert.match(items.innerHTML, /in B &amp; co/);
});

test('Left in the empty find box goes back to the right-click menu; with something typed it moves the caret', () => {
  openBeside();
  type('opt');
  Object.assign(find, { selectionStart: 0, selectionEnd: 0 });
  find.dispatch('keydown', { key: 'ArrowLeft' });
  assert.equal(isOpen(menu), true);
  type('');
  find.dispatch('keydown', { key: 'ArrowLeft' });
  assert.deepEqual([isOpen(menu), anyOpen()], [false, true]);
  // Opened from a +, there is no menu to go back to.
  openNewMenu(globalThis.document.createElement('button'));
  find.dispatch('keydown', { key: 'ArrowLeft' });
  assert.equal(isOpen(menu), true);
});

test('picking from it closes both menus', () => {
  openBeside();
  type('new team');
  find.dispatch('keydown', { key: 'Enter' });
  assert.equal(anyOpen(), false);
});

test('a click on New terminal here, once pointing at it opened the menu, leaves the keys in the find box', () => {
  closeAll();
  reset();
  state.workspaces[1] = WS;
  const row = openWorkspaceMenu(WS, { x: 1, y: 1 }).children.find(r => r.tag === 'button');
  row.dispatch('mouseenter');
  assert.equal(isOpen(menu), true);
  let kept = false;
  row.dispatch('mousedown', { preventDefault: () => { kept = true; } });
  row.click();
  assert.deepEqual([kept, isOpen(menu)], [true, true]);
});
