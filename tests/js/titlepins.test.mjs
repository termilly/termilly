// Tests for the title bars' menus and pins (src/Termilly.Desktop/wwwroot/js/titlepins.js): a click on a terminal's name
// opens its menu (a drag or a double click doesn't), any entry of it can be pinned to every terminal's title bar and
// taken off again, and the pinned button does what the entry does.
// Run with: node --test tests/js/titlepins.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { menuLabels, clickMenuRow, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { ICONS } = await import(`${js}/ui.js`);
const { closeAll, SEPARATOR } = await import(`${js}/popups.js`);
const { openTabMenu, tabMenuEntries } = await import(`${js}/tabmenu.js`);
const { buildHeader } = await import(`${js}/header.js`);
const { withPins, drawPins, wirePins, PIN_PLACE, PINS } = await import(`${js}/titlepins.js`);

const TITLE = '.pane-title';
const UNPIN = 'Unpin from the title bar';
let tabs = 0;

function terminal(over = {}) {
  const id = `tp${++tabs}`;
  const tab = /** @type {any} */ ({ id, wsId: 'w1', tags: [], view: { el: globalThis.document.createElement('div') }, agent: null, ...over });
  state.tabs.set(id, tab);
  buildHeader(tab);
  return tab;
}

const pinsHtml = tab => tab.view.header.querySelector(PINS).innerHTML;
const pinned = tab => [...pinsHtml(tab).matchAll(/data-pin="([^"]+)"/g)].map(m => m[1]);
const pinOf = id => withPins(PIN_PLACE.terminal, [{ id, label: id }])[0].pin;

/** A press and click on the title bar with the pointer over its name (or what `over` finds there). */
function clickName(tab, { moved = 0, detail = 1, overButton = false } = {}) {
  const { header } = tab.view;
  const title = header.querySelector(TITLE);
  title.nodeType = 1;
  header.contains = () => true;
  globalThis.document.elementFromPoint = () => ({ closest: sel => (sel === TITLE ? title : sel.includes('button') && overButton ? {} : null) });
  header.dispatch('pointerdown', { clientX: 50, clientY: 10 });
  header.dispatch('click', { target: { closest: () => null }, clientX: 50 + moved, clientY: 10, detail });
}

/** Clicks a pinned button. */
function clickPin(tab, id) {
  const classes = new Set();
  const button = { dataset: { pin: id }, classList: { contains: c => classes.has(c), add: c => classes.add(c), remove: c => classes.delete(c) }, contains: () => false, matches: () => false, nodeType: 1, ownerDocument: globalThis.document, closest: () => null, getBoundingClientRect: () => ({ x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 }), isConnected: true };
  tab.view.header.querySelector(PINS).dispatch('click', { target: { closest: () => button } });
  return button;
}

/** Right-clicks a pinned button; the click goes on to the title bar unless it's stopped. Says whether the browser's menu is kept away. */
function rightClickPin(pins, id, bar) {
  let stopped = false;
  let prevented = false;
  const button = { dataset: { pin: id } };
  const e = {
    target: { closest: sel => (sel === '[data-pin]' ? button : null) }, clientX: 5, clientY: 5,
    stopPropagation: () => { stopped = true; }, preventDefault: () => { prevented = true; },
  };
  pins.dispatch('contextmenu', e);
  if (!stopped) bar?.dispatch('contextmenu', e);
  return prevented;
}

beforeEach(() => {
  closeAll();
  closeMenus();
  state.tabs.clear();
  state.paneBar = {};
});

test('a click on the name opens the terminal\'s menu, and another closes it', () => {
  const tab = terminal();
  clickName(tab);
  assert.ok(menuLabels().includes('Rename'));
  clickName(tab);
  assert.deepEqual(menuLabels(), []);
});

test('a drag, the second click of a double click, and a button on the name open nothing', () => {
  const tab = terminal();
  clickName(tab, { moved: 40 });
  clickName(tab, { detail: 2 });
  clickName(tab, { overButton: true });
  assert.deepEqual(menuLabels(), []);
});

test('a team member\'s name opens no menu', () => {
  const tab = terminal({ team: { run: 'r1' } });
  clickName(tab);
  assert.deepEqual(menuLabels(), []);
});

test('nothing is pinned at first', () => assert.deepEqual(pinned(terminal()), []));

test('an entry pinned shows on every terminal, in the order pinned, and goes when unpinned', () => {
  const [one, two] = [terminal(), terminal()];
  pinOf('hide').toggle();
  pinOf('rename').toggle();
  assert.deepEqual([pinned(one), pinned(two)], [['hide', 'rename'], ['hide', 'rename']]);
  assert.equal(pinOf('hide').label(), UNPIN);
  pinOf('hide').toggle();
  assert.deepEqual([pinned(one), pinned(two)], [['rename'], ['rename']]);
  assert.equal(pinOf('hide').label(), 'Pin to the title bar');
});

test('every entry of a terminal\'s menu but Close can be pinned, each by an id of its own', () => {
  const tab = terminal({ lastCommand: { command: 'ls' }, worktree: { path: 'x', branch: 'b' } });
  const entries = tabMenuEntries(tab).filter(e => e !== SEPARATOR);
  assert.deepEqual(entries.filter(e => !e.id).map(e => e.label), ['Close']);
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
});

test('a pinned entry the terminal\'s menu doesn\'t have shows no button there', () => {
  pinOf('copyOutput').toggle();
  assert.deepEqual(pinned(terminal()), []);
  assert.deepEqual(pinned(terminal({ lastCommand: { command: 'ls' } })), ['copyOutput']);
});

test('a pinned button does what its entry does: a submenu opens under it, a switch switches and shows as pressed', () => {
  const tab = terminal();
  pinOf('alert').toggle();
  pinOf('keepHistory').toggle();
  clickPin(tab, 'alert');
  assert.ok(menuLabels().includes('When it prints something'));
  closeAll();
  assert.match(pinsHtml(tab), /data-pin="keepHistory"[^>]*aria-pressed="true"/);
  clickPin(tab, 'keepHistory');
  assert.equal(tab.noHistory, true);
  assert.match(pinsHtml(tab), /data-pin="keepHistory"[^>]*aria-pressed="false"/);
});

test('with nothing pinned, drawing the bar doesn\'t build the menu', () => {
  drawPins(PIN_PLACE.terminal, terminal().view.header.querySelector(PINS), () => assert.fail('built'));
});

test('an entry with no icon in the menu still has one of its own on the bar', () => {
  pinOf('scriptsAndAgents').toggle();
  assert.ok(pinsHtml(terminal()).includes(ICONS.agents));
});

test('To do\'s pins are its own', () => {
  withPins(PIN_PLACE.todo, [{ id: 'manageTags', label: 'Manage tags' }])[0].pin.toggle();
  assert.deepEqual(state.paneBar.pins, { todo: ['manageTags'] });
  assert.deepEqual(pinned(terminal()), []);
});

test('the menu opened by a right-click has the same pins', () => {
  openTabMenu(terminal(), { x: 1, y: 1 });
  assert.ok(menuLabels().includes('Hide'));
});

test('a team member\'s bar has its view, whatever is pinned', () => {
  pinOf('hide').toggle();
  const agent = { kind: 'claude', state: 'working', source: 'hooks', at: Date.now() };
  assert.deepEqual(pinned(terminal({ team: { run: 'r1' }, agent, interactive: 'claude' })), ['view']);
});

test('a right-click on a pinned button offers only Unpin, which takes that pin off every terminal', () => {
  const [one, two] = [terminal(), terminal()];
  pinOf('hide').toggle();
  pinOf('rename').toggle();
  const { header } = one.view;
  assert.equal(rightClickPin(header.querySelector(PINS), 'hide', header), true);
  assert.deepEqual(menuLabels(), [UNPIN]);
  clickMenuRow(UNPIN);
  assert.deepEqual([pinned(one), pinned(two)], [['rename'], ['rename']]);
  assert.deepEqual(menuLabels(), []);
});

test('a right-click elsewhere on the title bar, between the pinned buttons too, still opens the terminal\'s menu', () => {
  const { header } = terminal().view;
  const beside = { target: { closest: () => null }, clientX: 5, clientY: 5 };
  header.querySelector(PINS).dispatch('contextmenu', beside);
  assert.deepEqual(menuLabels(), []);
  header.dispatch('contextmenu', beside);
  assert.ok(menuLabels().includes('Rename'));
});

test('a right-click on a button of To do\'s title bar unpins it there, not from the terminals', () => {
  for (const place of [PIN_PLACE.terminal, PIN_PLACE.todo]) withPins(place, [{ id: 'detach', label: 'Detach' }])[0].pin.toggle();
  const pins = globalThis.document.createElement('span');
  wirePins(pins, PIN_PLACE.todo, () => []);
  rightClickPin(pins, 'detach');
  clickMenuRow(UNPIN);
  assert.deepEqual(state.paneBar.pins, { terminal: ['detach'], todo: [] });
});

test('a right-click on a team member\'s view button opens no menu, also with the view pinned elsewhere', () => {
  pinOf('view').toggle();
  const agent = { kind: 'claude', state: 'working', source: 'hooks', at: Date.now() };
  const { header } = terminal({ team: { run: 'r1' }, agent, interactive: 'claude' }).view;
  assert.equal(rightClickPin(header.querySelector(PINS), 'view', header), true);
  assert.deepEqual(menuLabels(), []);
});
