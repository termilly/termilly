// Tests for the windows pinned to the sidebar's terminal rows (src/Termilly.Desktop/wwwroot/js/rowpins.js): Git, To do
// and Notepad are picked in a terminal row's menu, stand on every terminal's row, and a click opens that window for it.
// Run with: node --test tests/js/rowpins.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { menuLabels, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { registerTool } = await import(`${js}/workspacetools.js`);
const { closeAll } = await import(`${js}/popups.js`);
const { gitPlaceOf } = await import(`${js}/gitstatus.js`);
for (const [kind, label] of [['git', 'Git'], ['todo', 'To do'], ['notepad', 'Notepad']]) registerTool(kind, { label, icon: `<svg id="${kind}"></svg>` });
const { rowPinsItem, rowPinsHtml, onRowPinClick } = await import(`${js}/rowpins.js`);
const { openTabMenu, tabMenuEntries } = await import(`${js}/tabmenu.js`);
const { RENAME_IN } = await import(`${js}/rename.js`);

const MENU_LABEL = 'Pin to terminal rows';
const pick = label => rowPinsItem().submenu().find(item => item.label === label);
const pinned = tab => [...rowPinsHtml(tab).matchAll(/data-row-pin="([^"]+)"/g)].map(m => m[1]);
/** In a repository, as its integration reported it, and one that isn't. */
const terminal = (id, over = {}) => {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', tags: [], profile: 'p', cwd: 'C:\\repo', ...over });
  state.tabs.set(id, tab);
  return tab;
};
const clickOn = (kind, id) => {
  const button = { dataset: { rowPin: kind }, closest: () => ({ dataset: { tab: id } }) };
  return { target: { closest: sel => (sel === '[data-row-pin]' && kind ? button : null) }, clientX: 1, clientY: 1 };
};

beforeEach(() => {
  closeAll();
  closeMenus();
  state.tabs.clear();
  state.paneBar = {};
});

test('nothing is pinned at first, and the rows are as they were', () => assert.equal(rowPinsHtml(terminal('a')), ''));

test('a pinned window stands on every terminal\'s row, in the order pinned, and goes when unpinned', () => {
  const rows = [terminal('a'), terminal('b')];
  pick('Notepad').action();
  pick('To do').action();
  for (const tab of rows) assert.deepEqual(pinned(tab), ['notepad', 'todo']);
  assert.deepEqual(rowPinsItem().submenu().map(i => [i.label, i.checked]), [['Git', false], ['To do', true], ['Notepad', true]]);
  pick('Notepad').action();
  for (const tab of rows) assert.deepEqual(pinned(tab), ['todo']);
});

test('the title bars keep their own pins', () => {
  state.paneBar = { pins: { terminal: ['git'] }, menuFolded: true };
  pick('To do').action();
  assert.deepEqual(state.paneBar, { pins: { terminal: ['git'], row: ['todo'] }, menuFolded: true });
});

test('Git shows only where the terminal is in a repository', () => {
  const tab = terminal('a');
  assert.equal(gitPlaceOf(tab), null);
  pick('Git').action();
  assert.deepEqual(pinned(tab), []);
});

test('To do gives way to the row\'s own To do mark', () => {
  pick('To do').action();
  assert.deepEqual(pinned(terminal('a', { tasks: [{ id: 't', text: 'x', done: false }] })), []);
});

test('a click opens that terminal\'s To do; one elsewhere is left alone', () => {
  terminal('a');
  const opened = [];
  on(EVENTS.openTodo, what => opened.push(what.ref));
  assert.equal(onRowPinClick(clickOn('todo', 'a')), true);
  assert.deepEqual(opened, [{ kind: 'terminal', id: 'a' }]);
  assert.equal(onRowPinClick(clickOn('', 'a')), false);
});

test('only the menu of a sidebar row offers it', () => {
  const tab = terminal('a', { view: { header: globalThis.document.createElement('div') } });
  assert.ok(!tabMenuEntries(tab).some(e => e.label === MENU_LABEL));
  openTabMenu(tab, { x: 0, y: 0 }, RENAME_IN.sidebar);
  assert.ok(menuLabels().includes(MENU_LABEL));
});
