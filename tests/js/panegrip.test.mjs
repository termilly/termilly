// Tests for what of a terminal's title bar drags it (js/panegrip.js): the whole bar, or only its title, with the rest
// of the bar moving the main window.
// Run with: node --test tests/js/panegrip.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { menuShape, clickMenuRow, closeMenus, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { showMenu, closeAll } = await import(`${js}/popups.js`);
const { tabMenuEntries } = await import(`${js}/tabmenu.js`);

const BAR = ['.pane-header'];
const TITLE = ['.pane-header', '.pane-title'];
const BUTTON = ['.pane-header', 'button'];
let focused = 0;
/** A press on something inside the elements named. */
const press = (inside, how = {}) => {
  let prevented = false;
  return {
    button: 0, detail: 1, clientX: 0, clientY: 0, ...how, preventDefault: () => { prevented = true; }, get prevented() { return prevented; },
    target: { closest: selector => (selector.split(', ').some(s => inside.includes(s)) ? {} : null) },
  };
};
const terminal = (more = {}) => ({ id: 'pg1', wsId: 'w1', tags: [], title: 'one', profile: 'p', agent: null, ...more });
const actions = () => sentToHost.filter(m => m.type === 'window').map(m => m.action);
const { wireOffGrip, isOffGrip } = await import(`${js}/panegrip.js`);
const barOf = (tab = terminal()) => {
  const header = globalThis.document.createElement('div');
  wireOffGrip(tab, header, () => { focused++; });
  return header;
};
const gripEntry = tab => tabMenuEntries(tab).find(e => e.id === 'grip');
const withView = more => terminal({ view: { el: globalThis.document.createElement('div') }, ...more });

beforeEach(() => {
  closeAll();
  closeMenus();
  sentToHost.length = 0;
  focused = 0;
  state.paneBar = {};
});

test('until it is picked the whole title bar drags the terminal, and none of it moves the window', () => {
  assert.equal(isOffGrip(press(BAR).target), false);
  barOf().dispatch('mousedown', press(BAR));
  assert.deepEqual([actions(), focused], [[], 0]);
});

test('only the title: the rest of the bar moves the window and puts the terminal in use, a double-click maximizes', () => {
  state.paneBar = { titleGrip: true };
  const bar = barOf();
  bar.dispatch('mousedown', press(BAR));
  bar.dispatch('mousedown', press(BAR, { detail: 2 }));
  assert.deepEqual([actions(), focused], [['drag', 'maximize'], 2]);
});

test('only the title: the title, the buttons and the other mouse buttons never move the window', () => {
  state.paneBar = { titleGrip: true };
  const bar = barOf();
  for (const e of [press(TITLE), press(BUTTON), press(BAR, { button: 2 })]) bar.dispatch('mousedown', e);
  assert.deepEqual(actions(), []);
  assert.equal(isOffGrip(press(TITLE).target), false);
});

test('a tab in a group has no title bar of its own to keep: it is dragged as before', () => {
  state.paneBar = { titleGrip: true };
  assert.equal(isOffGrip(press([]).target), false);
});

test('a detached terminal and a team member keep their title bars as they are', () => {
  state.paneBar = { titleGrip: true };
  for (const more of [{ detached: true }, { team: 'run' }]) barOf(terminal(more)).dispatch('mousedown', press(BAR));
  assert.deepEqual(actions(), []);
});

test('the terminal menu picks it, and keeps what else the title bars have', () => {
  state.paneBar = { menuFolded: true };
  showMenu(gripEntry(withView()).submenu(), { x: 1, y: 1 });
  assert.deepEqual(menuShape(), ['*Whole title bar', 'Only the title']);
  clickMenuRow('Only the title');
  assert.deepEqual(state.paneBar, { menuFolded: true, titleGrip: true });
  closeMenus();
  showMenu(gripEntry(withView()).submenu(), { x: 1, y: 1 });
  assert.deepEqual(menuShape(), ['Whole title bar', '*Only the title']);
  clickMenuRow('Whole title bar');
  assert.equal(state.paneBar.titleGrip, undefined);
});

test('a detached terminal’s menu does not offer it', () => {
  assert.equal(gripEntry(withView({ detached: true })), undefined);
});
