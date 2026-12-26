// Tests for what Termilly's logo opens the toolbar as (src/Termilly.Desktop/wwwroot/js/toolbarform.js, titlebarhover.js):
// the bar, or its buttons as tiles, in a drawer under the Workspaces bar, or in a panel from the window's left edge.
// Run with: node --test tests/js/toolbarform.test.mjs
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
/** @type {Record<string, Array<(e: any) => void>>} */
const windowHears = {};
/** @type {any} */ (globalThis.window).addEventListener = (/** @type {string} */ type, /** @type {any} */ fn) => { (windowHears[type] ??= []).push(fn); };
const page = /** @type {any} */ (globalThis.document);
page.querySelector('#titlebar .tb-left').parentElement = page.getElementById('titlebar');
const notepad = { title: 'Notepad (Ctrl+Shift+M)', dataset: /** @type {Record<string, string>} */ ({ shortcut: 'notepad' }) };
const strips = ['left', 'right', 'bottom'].map(side => Object.assign(page.createElement('div'), { dataset: { side } }));
page.querySelectorAll = (/** @type {string} */ sel) => (sel === '.bar-dock' ? strips : sel === '.toolbar > .tool' ? [notepad] : []);
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { KEYMAP } = await import(`${js}/keymap.js`);
const { holdTitleBar, TITLEBAR_HOLD } = await import(`${js}/titlebarhold.js`);
const { initToolbar } = await import(`${js}/toolbar.js`);
const { initTitleBarHover } = await import(`${js}/titlebarhover.js`);
const { placeOf, placeOver } = await import(`${js}/toolbarform.js`);
const { toolName, toolKeys, shortToolName } = await import(`${js}/toolnames.js`);
const { needsUnmet } = await import(`${js}/settings/controls.js`);

const { appTools } = await import(`${js}/appmenu.js`);
const { statusBarLogo } = await import(`${js}/titlebaricon.js`);
const FORMS = ['tiles', 'drawer', 'panel'];
const HIDE_AFTER_MS = 700;
const shows = () => page.body.dataset.titlebar;
const form = () => page.body.dataset.toolbarForm;
/** @param {Record<string, unknown>} values */
function setUp(values) {
  state.settings.interface = { ...state.settings.interface, layout: 'normal', hideTitleBar: true, toolbarStyle: 'icon', toolbarForm: 'bar', windowStatusBar: false, ...values };
  initTitleBarHover();
}
const logo = () => made.find((/** @type {any} */ el) => el.className === 'titlebar-icon');
const groups = { terminal: page.querySelector('#terminal-tools'), main: page.querySelector('#main-tools') };
const holder = () => made.find((/** @type {any} */ el) => el.className.split(' ').includes('titlebar-tools-list'));
const isHeld = (/** @type {any} */ el) => !!holder()?.children.includes(el);
/** @param {string} type @param {Record<string, unknown>} [e] */
function hear(type, e = {}) {
  let stopped = false;
  for (const fn of windowHears[type]) fn({ target: { closest: () => null }, preventDefault() {}, stopPropagation() { stopped = true; }, ...e });
  return stopped;
}

test('a form shows only as the workspace icon: the bar, the other styles, a title bar that stays and Minimal have none', () => {
  for (const values of [{}, { toolbarForm: undefined }, { toolbarStyle: 'floating', toolbarForm: 'tiles' }, { toolbarStyle: 'full', toolbarForm: 'panel' },
    { hideTitleBar: false, toolbarForm: 'drawer' }, { layout: 'minimal', toolbarForm: 'tiles' }]) {
    setUp(values);
    assert.equal(form(), undefined, JSON.stringify(values));
    assert.equal(isHeld(groups.main), false);
  }
});

test('the real buttons move into the form and back, and a group docked on another edge stays there', () => {
  initToolbar();
  for (const toolbarForm of FORMS) {
    setUp({ toolbarForm });
    assert.equal(form(), toolbarForm);
    assert.deepEqual([isHeld(groups.terminal), isHeld(groups.main)], [true, true]);
    assert.equal(groups.main.dataset.side, toolbarForm === 'panel' ? 'left' : 'top', 'which way its menus open');
    setUp({});
    assert.deepEqual([isHeld(groups.terminal), isHeld(groups.main), groups.main.dataset.side], [false, false, 'top']);
  }
  state.toolbar = { side: 'right', at: 0 };
  setUp({ toolbarForm: 'tiles' });
  assert.deepEqual([isHeld(groups.terminal), isHeld(groups.main), groups.main.dataset.side], [true, false, 'right']);
  state.toolbar = { side: 'top' };
  setUp({});
  initToolbar();
});

test('each form opens from the logo, and closes with it, with a press elsewhere and with Esc, which stops there', () => {
  for (const toolbarForm of FORMS) {
    setUp({ toolbarForm });
    assert.equal(shows(), 'up');
    logo().dispatch('click', { detail: 1 });
    mock.timers.tick(HIDE_AFTER_MS * 2);
    assert.equal(shows(), 'down');
    logo().dispatch('click', { detail: 1 });
    assert.equal(shows(), 'up');
    logo().dispatch('click', { detail: 1 });
    hear('mousedown');
    assert.equal(shows(), 'up');
    logo().dispatch('click', { detail: 1 });
    assert.equal(hear('keydown', { key: 'Escape' }), true, 'the terminal never hears it');
    assert.equal(shows(), 'up');
  }
});

test('a search opens the form; a broadcast or the tour, which keep it open for long, the bar', () => {
  setUp({ toolbarForm: 'panel' });
  holdTitleBar(TITLEBAR_HOLD.search, true);
  assert.deepEqual([shows(), form()], ['down', 'panel']);
  holdTitleBar(TITLEBAR_HOLD.search, false);
  for (const hold of [TITLEBAR_HOLD.broadcast, TITLEBAR_HOLD.tour]) {
    holdTitleBar(hold, true);
    assert.deepEqual([shows(), form(), isHeld(groups.main)], ['down', undefined, false]);
    holdTitleBar(hold, false);
    assert.deepEqual([shows(), form(), isHeld(groups.main)], ['up', 'panel', true]);
  }
});

test('a form that comes back while the toolbar stays open has its names and shortcuts', () => {
  setUp({ toolbarForm: 'panel' });
  holdTitleBar(TITLEBAR_HOLD.broadcast, true);
  holdTitleBar(TITLEBAR_HOLD.search, true);
  notepad.dataset = { shortcut: 'notepad' };
  holdTitleBar(TITLEBAR_HOLD.broadcast, false);
  assert.deepEqual([shows(), form(), notepad.dataset], ['down', 'panel', { shortcut: 'notepad', name: 'Notepad', keys: 'Ctrl+Shift+M' }]);
  holdTitleBar(TITLEBAR_HOLD.search, false);
});

test('where each form goes: under the logo, under the Workspaces bar as wide as it, or the window’s edge', () => {
  const logoBox = { left: 14, top: 8, bottom: 32 }, head = { left: 7, bottom: 37, width: 234 };
  assert.deepEqual(placeOf('bar', logoBox, head, true), { left: 10, top: 37 });
  assert.deepEqual(placeOf('tiles', logoBox, head, true), { left: 10, top: 38 });
  assert.deepEqual(placeOf('drawer', logoBox, head, true), { left: 7, top: 37, width: 234 });
  assert.deepEqual(placeOf('drawer', logoBox, head, false), { left: 7, top: 38, width: 234 }, 'with the sidebar closed, under the rail’s logo');
  assert.deepEqual(placeOf('panel', logoBox, head, true), { left: 0, top: 0 });
});

test('from the status bar each form stands over the logo, at the sidebar’s foot, or ends at the status bar', () => {
  const logoBox = { left: 8 }, head = { left: 7, width: 234 }, edges = { sidebar: 770, bar: 777, window: 800 };
  assert.deepEqual(placeOver('bar', logoBox, head, edges), { left: 4, bottom: 28 });
  assert.deepEqual(placeOver('tiles', logoBox, head, edges), { left: 4, bottom: 29 });
  assert.deepEqual(placeOver('drawer', logoBox, head, edges), { left: 7, bottom: 30, width: 234 });
  assert.deepEqual(placeOver('drawer', logoBox, head, { ...edges, sidebar: null }), { left: 7, bottom: 29, width: 234 });
  assert.deepEqual(placeOver('panel', logoBox, head, edges), { left: 0, bottom: 23 });
});

test('with the status bar on, its logo opens every form, whose last group is Termilly’s own menu', () => {
  const from = () => page.body.dataset.toolbarFrom;
  for (const toolbarForm of ['bar', ...FORMS]) {
    setUp({ toolbarForm, windowStatusBar: true });
    assert.deepEqual([shows(), from(), statusBarLogo.attrs['aria-expanded']], ['up', 'statusbar', 'false']);
    statusBarLogo.dispatch('click', { detail: 1 });
    assert.deepEqual([shows(), statusBarLogo.attrs['aria-expanded']], ['down', 'true']);
    assert.equal(appTools.parentElement, toolbarForm === 'bar' ? page.querySelector('#titlebar .tb-right') : holder());
    assert.equal(appTools.dataset.side, { bar: 'bottom', panel: 'left' }[toolbarForm] ?? 'top', 'which way its menu opens');
    assert.equal(hear('keydown', { key: 'Escape' }), true);
    assert.equal(shows(), 'up');
  }
});

test('a broadcast from the status bar’s logo has the bar at the window’s top, off the line being typed', () => {
  setUp({ toolbarForm: 'tiles', windowStatusBar: true });
  holdTitleBar(TITLEBAR_HOLD.broadcast, true);
  assert.deepEqual([shows(), form(), page.body.dataset.toolbarFrom, appTools.dataset.side], ['down', undefined, 'top', 'top']);
  holdTitleBar(TITLEBAR_HOLD.broadcast, false);
  assert.deepEqual([shows(), form(), page.body.dataset.toolbarFrom], ['up', 'tiles', 'statusbar']);
});

test('with the status bar off, in the other styles and with a title bar that stays, the toolbar has no menu of Termilly’s', () => {
  for (const values of [{ windowStatusBar: false }, { toolbarStyle: 'floating' }, { hideTitleBar: false }, { layout: 'minimal' }]) {
    setUp({ windowStatusBar: true });
    assert.ok(appTools.parentElement);
    setUp({ windowStatusBar: true, ...values });
    assert.equal(appTools.parentElement, null, JSON.stringify(values));
    const was = shows();
    statusBarLogo.dispatch('click', { detail: 1 });
    if (values.windowStatusBar !== false) assert.equal(shows(), was, 'its logo leaves the title bar alone');
  }
  setUp({});
});

test('a button’s name comes from its tooltip, its shortcut from the keymap', () => {
  const button = (/** @type {string} */ title, /** @type {Record<string, string>} */ dataset = {}) => ({ title, dataset });
  const inbox = button('Notification center: 2 need you (Ctrl+Alt+A)', { shortcut: 'inbox' });
  assert.deepEqual([toolName(inbox), shortToolName(inbox), toolKeys(inbox)], ['Notification center', 'Notifications', 'Ctrl+Alt+A']);
  const settings = button('', { tip: 'Settings (Ctrl+,)', shortcut: 'settings' });
  assert.deepEqual([toolName(settings), shortToolName(settings), toolKeys(settings)], ['Settings', 'Settings', 'Ctrl+,']);
  const todo = button('To do (Ctrl+Shift+K): 2 open', { shortcut: 'todo' });
  assert.deepEqual([toolName(todo), toolKeys(todo)], ['To do', 'Ctrl+Shift+K'], 'a count after the keys');
  assert.equal(toolKeys(button('Split right (Alt+Shift+=)', { command: 'splitRight' })), 'Alt+Shift+=');
  assert.equal(toolKeys(button('Actions')), '');
});

test('a shortcut changed or cleared in Settings shows at once in an open form', () => {
  setUp({ toolbarForm: 'panel' });
  holdTitleBar(TITLEBAR_HOLD.search, true);
  for (const keys of ['Ctrl+Alt+M', '']) {
    state.settings.interface.shortcuts = { notepad: keys };
    emit(EVENTS.settings);
    assert.equal(notepad.dataset.keys, keys);
  }
  state.settings.interface.shortcuts = null;
  emit(EVENTS.settings);
  assert.equal(notepad.dataset.keys, 'Ctrl+Shift+M');
  holdTitleBar(TITLEBAR_HOLD.search, false);
});

test('every title bar button but Actions names a shortcut of the keymap', () => {
  const html = readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/index.html', import.meta.url), 'utf8');
  const buttons = html.match(/<button class="tool[ "][^>]*>/g) ?? [];
  const ids = buttons.map(b => /data-(?:shortcut|command)="(\w+)"/.exec(b)?.[1]);
  assert.deepEqual(buttons.filter((_, i) => !ids[i]).map(b => /id="([\w-]+)"/.exec(b)?.[1]), ['actions-button']);
  assert.deepEqual(ids.filter(id => id && !KEYMAP.some((/** @type {readonly string[]} */ [key]) => key === id)), []);
});

test('a row can need a setting at one of its values', () => {
  const at = (/** @type {Record<string, unknown>} */ values) => (/** @type {string} */ key) => values[key];
  assert.equal(needsUnmet('a.hide,a.style=icon', at({ 'a.hide': true, 'a.style': 'icon' })), false);
  assert.equal(needsUnmet('a.hide,a.style=icon', at({ 'a.hide': true, 'a.style': 'full' })), true);
  assert.equal(needsUnmet('a.hide,a.style=icon', at({ 'a.hide': false, 'a.style': 'icon' })), true);
});
