// A right-click on a toolbar button, fired as the page would: Minimal's dock and strip show the joined menu (one only),
// Normal only pins; and pinning in Minimal brings the Quick bar back.
import { menuShape, closeMenus, clickMenuRow, made } from './domstub.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const JS = '../../src/Termilly.Desktop/wwwroot/js';
const { showDock } = await import(`${JS}/dock.js`);
const { showStripButtons } = await import(`${JS}/stripbuttons.js`);
await import(`${JS}/quickbardrag.js`);
const { state } = await import(`${JS}/store.js`);

const PIN = 'Pin to the Quick bar';
const UNPIN = 'Unpin from the Quick bar';
const STRIP_PLACES = ['*Buttons in the strip', 'Buttons in a floating dock'];
const DOCK_PLACES = ['Buttons in the strip', '*Buttons in a floating dock'];
const DOCK_ROWS = ['*Top', 'Bottom', 'Left', 'Right', '-', '*Hide when not in use'];

const tool = { id: 'notepad-button', dataset: {}, title: 'Notepad (Ctrl+Shift+M)', querySelector: () => null, click: () => {}, classList: { add: () => {}, remove: () => {} } };
const moreButton = { id: '', dataset: {}, title: 'More', querySelector: () => null };
const bar = globalThis.document.querySelector('#main-tools');
const dock = made.find(e => e.origin === 'dock.js' && e.className === 'dock');
// Out of Minimal the title bar and its groups are measured for room, and the Quick bar is drawn: what the stub lacks.
const holding = globalThis.document.createElement('div');
for (const sel of ['#titlebar .tb-left', '#main-tools', '#terminal-tools']) globalThis.document.querySelector(sel).parentElement = holding;
for (const id of ['quick-bar', 'rail-quick-bar', 'title-quick-bar']) globalThis.document.getElementById(id).childNodes = [];
const { createElement } = globalThis.document;
globalThis.document.createElement = tag => (tag === 'template' ? { content: { childNodes: [] } } : createElement(tag));

/** A right-click that goes from the buttons' group on up to what holds it, as it bubbles. */
function rightClickOn(button, ...above) {
  closeMenus();
  let prevented = false;
  const event = {
    target: { closest: sel => (sel === '.tool' ? button : null) }, clientX: 1, clientY: 1,
    get defaultPrevented() { return prevented; },
    preventDefault: () => { prevented = true; },
  };
  for (const el of [bar, ...above]) el.dispatch('contextmenu', event);
}

const menus = () => globalThis.document.body.children.filter(m => m.isConnected && m.className.includes('context-menu'));

/** Minimal or Normal, with the buttons in the strip, the dock or their own places, and an empty Quick bar. */
function setUp({ layout = 'minimal', place = 'strip', quickBar } = {}) {
  closeMenus();
  state.quickBar.splice(0);
  state.settings.interface = { ...state.settings.interface, layout, minimalButtons: place, minimalQuickBar: quickBar };
  showDock(layout === 'minimal' && place === 'dock');
  showStripButtons(layout === 'minimal' && place === 'strip');
}

test('Normal: a button offers only to pin it, and the Quick bar\'s setting is left alone', () => {
  setUp({ layout: 'normal', quickBar: false });
  rightClickOn(tool);
  assert.deepEqual(menuShape(), [PIN]);
  clickMenuRow(PIN);
  assert.equal(state.quickBar.length, 1);
  assert.equal(state.settings.interface.minimalQuickBar, false);
});

test('a button in the strip: pin, then the places', () => {
  setUp();
  rightClickOn(tool);
  assert.deepEqual(menuShape(), [PIN, '-', ...STRIP_PLACES]);
});

test('a button in the dock: one menu, with pin, the places and the dock\'s rows', () => {
  setUp({ place: 'dock' });
  rightClickOn(tool, dock);
  assert.equal(menus().length, 1);
  assert.deepEqual(menuShape(), [PIN, '-', ...DOCK_PLACES, '-', ...DOCK_ROWS]);
});

test('the dock off its buttons: the places above its rows, and a pick moves the buttons', () => {
  setUp({ place: 'dock' });
  closeMenus();
  dock.dispatch('contextmenu', { clientX: 1, clientY: 1 });
  assert.deepEqual(menuShape(), [...DOCK_PLACES, '-', ...DOCK_ROWS]);
  clickMenuRow('Buttons in the strip');
  assert.equal(state.settings.interface.minimalButtons, 'strip');
});

test('More has the places only', () => {
  setUp();
  rightClickOn(moreButton);
  assert.deepEqual(menuShape(), STRIP_PLACES);
});

test('a row in More can be pinned by a right-click on it', () => {
  setUp({ quickBar: false });
  const holder = made.find(e => e.origin === 'stripbuttons.js' && e.className === 'mini-tools');
  holder.querySelectorAll = () => [tool];
  made.find(e => e.origin === 'stripbuttons.js' && e.className === 'tool mini-more').click();
  menus().at(-1).children[0].dispatch('contextmenu', { clientX: 1, clientY: 1 });
  assert.deepEqual(menuShape(), [PIN]);
  clickMenuRow(PIN);
  assert.equal(state.quickBar.length, 1);
  assert.equal(state.settings.interface.minimalQuickBar, true);
});

test('pinning in Minimal with the Quick bar hidden shows it; unpinning leaves the setting', () => {
  setUp({ quickBar: false });
  rightClickOn(tool);
  clickMenuRow(PIN);
  assert.equal(state.settings.interface.minimalQuickBar, true);
  state.settings.interface = { ...state.settings.interface, minimalQuickBar: false };
  rightClickOn(tool);
  clickMenuRow(UNPIN);
  assert.equal(state.quickBar.length, 0);
  assert.equal(state.settings.interface.minimalQuickBar, false);
});
