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
/** @type {any} */ (globalThis.window).removeEventListener = (/** @type {string} */ type, /** @type {any} */ fn) => { windowHears[type] = (windowHears[type] ?? []).filter(f => f !== fn); };
const page = /** @type {any} */ (globalThis.document);
page.querySelector('#titlebar .tb-left').parentElement = page.getElementById('titlebar');
const notepad = { title: 'Notepad (Ctrl+Shift+M)', dataset: /** @type {Record<string, string>} */ ({ shortcut: 'notepad' }) };
const strips = ['left', 'right', 'bottom'].map(side => Object.assign(page.createElement('div'), { dataset: { side } }));
page.querySelectorAll = (/** @type {string} */ sel) => (sel === '.bar-dock' ? strips : sel === '.toolbar > .tool' ? [notepad] : []);
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { KEYMAP } = await import(`${js}/keymap.js`);
const { holdTitleBar, TITLEBAR_HOLD } = await import(`${js}/titlebarhold.js`);
const { initToolbar, edgeUnder } = await import(`${js}/toolbar.js`);
const { dropsIn } = await import(`${js}/quickbardrag.js`);
const { initTitleBarHover } = await import(`${js}/titlebarhover.js`);
const { placeOf } = await import(`${js}/toolbarform.js`);
const { toolName, toolKeys, shortToolName } = await import(`${js}/toolnames.js`);
const { needsUnmet } = await import(`${js}/settings/controls.js`);

const FORMS = ['tiles', 'drawer', 'panel'];
const HIDE_AFTER_MS = 700;
const shows = () => page.body.dataset.titlebar;
const form = () => page.body.dataset.toolbarForm;
/** @param {Record<string, unknown>} values */
function setUp(values) {
  state.settings.interface = { ...state.settings.interface, layout: 'normal', hideTitleBar: true, toolbarStyle: 'icon', toolbarForm: 'bar', ...values };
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

test('a group dragged in the panel stays in it, but docks at the window’s edges, in a low window too', () => {
  const bar = page.getElementById('titlebar');
  const { innerHeight } = globalThis;
  Object.assign(globalThis, { innerHeight: 500 });
  bar.getBoundingClientRect = () => ({ left: 0, top: 0, right: 280, bottom: 500 });
  const at = (/** @type {number} */ clientX, /** @type {number} */ clientY) => edgeUnder({ clientX, clientY });
  setUp({ toolbarForm: 'panel' });
  assert.deepEqual([at(100, 250), at(4, 250), at(100, 496)], ['top', 'left', 'bottom']);
  // The Quick bar's row is under the panel: nothing is dropped on what can't be seen.
  const row = { getBoundingClientRect: () => ({ left: 7, right: 241, top: 440, bottom: 470, width: 234 }) };
  assert.equal(dropsIn(row, 100, 455), false);
  setUp({});
  assert.deepEqual([dropsIn(row, 100, 455), at(4, 250)], [true, 'left']);
  Object.assign(globalThis, { innerHeight });
});

test('where each form goes: under the logo, under the Workspaces bar as wide as it, or the window’s edge', () => {
  const logoBox = { left: 14, top: 8, bottom: 32 }, head = { left: 7, bottom: 37, width: 234 };
  assert.deepEqual(placeOf('bar', logoBox, head, true), { left: 10, top: 37 });
  assert.deepEqual(placeOf('tiles', logoBox, head, true), { left: 10, top: 38 });
  assert.deepEqual(placeOf('drawer', logoBox, head, true), { left: 7, top: 37, width: 234 });
  assert.deepEqual(placeOf('drawer', logoBox, head, false), { left: 7, top: 38, width: 234 }, 'with the sidebar closed, under the rail’s logo');
  assert.deepEqual(placeOf('panel', logoBox, head, true), { left: 0, top: 0 });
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

/** The window's right edge, its strip there and a group in it (px): ten buttons, one under the other. */
const EDGE = { x: 1195, room: 800 }, BUTTON = 30, GROUP = BUTTON * 10;
const boxOf = (/** @type {number} */ left, /** @type {number} */ top, /** @type {number} */ width, /** @type {number} */ height) =>
  ({ left, top, width, height, right: left + width, bottom: top + height });
/**
 * Drags a group by its button at `index` over the points given, and lets it go at the last one. In a form it has no box
 * of its own (display: contents); in a strip it's where its transform puts it.
 * @param {any} group @param {number} index @param {[number, number][]} points
 */
function drag(group, index, points) {
  page.getElementById('titlebar').getBoundingClientRect = () => boxOf(0, 0, 280, EDGE.room);
  for (const strip of strips) Object.assign(strip, { clientHeight: EDGE.room, clientWidth: EDGE.room });
  const shift = () => Number(/translateY\((-?\d+)px\)/.exec(group.style.transform)?.[1] ?? 0);
  group.getBoundingClientRect = () => (isHeld(group) ? boxOf(0, 0, 0, 0) : boxOf(1160, shift(), 40, GROUP));
  const button = { id: '', dataset: {}, title: '', querySelector: () => null,
    getBoundingClientRect: () => (isHeld(group) ? boxOf(12, 200, 255, 32) : boxOf(1165, shift() + index * BUTTON, 30, BUTTON)) };
  group.dispatch('pointerdown', { button: 0, pointerId: 1, clientX: 100, clientY: 216, target: { closest: () => button } });
  for (const [clientX, clientY] of points) hear('pointermove', { clientX, clientY });
  const [clientX, clientY] = points[points.length - 1];
  hear('pointerup', { type: 'pointerup', clientX, clientY });
}
/** @type {[number, number]} */
const IN_FORM = [100, 250];

test('a group dragged out of a form and back into it keeps its place and the groups’ order', () => {
  initToolbar();
  setUp({ toolbarForm: 'panel' });
  state.toolbar = { side: 'top', beside: 'right', at: 1 };
  state.toolPlaces = { terminal: { side: 'top', beside: 'left', at: 0.25 } };
  state.toolOrder = ['terminal', 'rest'];
  const before = structuredClone([state.toolbar, state.toolPlaces, state.toolOrder]);
  drag(groups.terminal, 0, [[EDGE.x, 400], [EDGE.x, 500], IN_FORM]);
  assert.deepEqual([state.toolbar, state.toolPlaces, state.toolOrder], before);
  assert.equal(isHeld(groups.terminal), true);
  // One that began on another edge isn't back where it began: it comes in with the place it has.
  state.toolbar = { side: 'right', beside: 'right', at: 0.2 };
  initToolbar();
  drag(groups.main, 0, [IN_FORM]);
  assert.deepEqual([state.toolbar, isHeld(groups.main)], [{ side: 'top', beside: 'right', at: 0.2 }, true]);
});

test('a button dragged out of a form is under the pointer on the new edge', () => {
  initToolbar();
  setUp({ toolbarForm: 'panel' });
  state.toolbar = { side: 'top' };
  const index = 4, y = 400;
  drag(groups.main, index, [[EDGE.x, y]]);
  assert.equal(state.toolbar.side, 'right');
  assert.equal(state.toolbar.at * (EDGE.room - GROUP), y - (index + 0.5) * BUTTON);
  state.toolbar = { side: 'top' };
  initToolbar();
});

test('a row can need a setting at one of its values', () => {
  const at = (/** @type {Record<string, unknown>} */ values) => (/** @type {string} */ key) => values[key];
  assert.equal(needsUnmet('a.hide,a.style=icon', at({ 'a.hide': true, 'a.style': 'icon' })), false);
  assert.equal(needsUnmet('a.hide,a.style=icon', at({ 'a.hide': true, 'a.style': 'full' })), true);
  assert.equal(needsUnmet('a.hide,a.style=icon', at({ 'a.hide': false, 'a.style': 'icon' })), true);
});
