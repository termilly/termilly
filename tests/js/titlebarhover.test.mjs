// Tests for Settings › Appearance › Layout › Hide the title bar (src/Termilly.Desktop/wwwroot/js/titlebarhover.js): off,
// nothing about the title bar changes; on, it shows from the window's top edge and while something in it is in use.
// Run with: node --test tests/js/titlebarhover.test.mjs
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
/** @type {Record<string, Array<(e: any) => void>>} */
const pageHears = {};
/** @type {any} */ (globalThis.document).addEventListener = (/** @type {string} */ type, /** @type {any} */ fn) => { (pageHears[type] ??= []).push(fn); };
/** @type {Record<string, Array<(e: any) => void>>} */
const windowHears = {};
/** @type {any} */ (globalThis.window).addEventListener = (/** @type {string} */ type, /** @type {any} */ fn) => { (windowHears[type] ??= []).push(fn); };
const page = /** @type {any} */ (globalThis.document);
page.querySelector('#titlebar .tb-left').parentElement = page.getElementById('titlebar');
const { state } = await import(`${js}/store.js`);
const { holdTitleBar, TITLEBAR_HOLD } = await import(`${js}/titlebarhold.js`);
const { initTitleBarHover } = await import(`${js}/titlebarhover.js`);

const outside = { closest: () => null };
const move = (/** @type {number} */ clientY, buttons = 0, clientX = 0) => pageHears.pointermove.forEach(fn => fn({ target: outside, clientX, clientY, buttons }));
const shows = () => /** @type {any} */ (globalThis.document.body).dataset.titlebar;
const HIDE_AFTER_MS = 700;
/** @param {boolean} hideTitleBar @param {string} [layout] */
function setUp(hideTitleBar, layout = 'normal') {
  state.settings.interface = { ...state.settings.interface, hideTitleBar, layout };
  initTitleBarHover();
}

test('off, or in Minimal, the title bar is as it was', () => {
  setUp(false);
  move(2);
  assert.equal(shows(), undefined);
  setUp(true, 'minimal');
  move(2);
  assert.equal(shows(), undefined);
});

test('on, it comes from the very top edge and goes a moment after the mouse leaves', () => {
  setUp(true);
  assert.equal(shows(), 'up');
  move(20);
  assert.equal(shows(), 'up', 'a terminal’s own buttons are there');
  move(3, 0, 300);
  assert.equal(shows(), 'up', 'the edge away from the bar');
  move(3, 1);
  assert.equal(shows(), 'up', 'text selected up to the edge');
  move(3);
  assert.equal(shows(), 'down');
  move(200);
  mock.timers.tick(HIDE_AFTER_MS - 1);
  assert.equal(shows(), 'down');
  mock.timers.tick(1);
  assert.equal(shows(), 'up');
});

test('it shows as a floating bar, or across the window, as Toolbar style says', () => {
  const style = () => /** @type {any} */ (globalThis.document.body).dataset.toolbarStyle;
  setUp(true);
  assert.equal(style(), 'floating');
  state.settings.interface = { ...state.settings.interface, toolbarStyle: 'full' };
  initTitleBarHover();
  assert.equal(style(), 'full');
  setUp(false);
  assert.equal(style(), undefined, 'a title bar that stays is as it was');
  delete state.settings.interface.toolbarStyle;
});

test('it stays while something in it is in use', () => {
  setUp(true);
  holdTitleBar(TITLEBAR_HOLD.broadcast, true);
  holdTitleBar(TITLEBAR_HOLD.search, true);
  assert.equal(shows(), 'down');
  holdTitleBar(TITLEBAR_HOLD.search, false);
  mock.timers.tick(HIDE_AFTER_MS);
  assert.equal(shows(), 'down');
  holdTitleBar(TITLEBAR_HOLD.broadcast, false);
  assert.equal(shows(), 'up');
});

test('as the workspace icon, only a click on the logo opens it, and it stays till a press elsewhere or Esc', () => {
  setUp(true);
  state.settings.interface = { ...state.settings.interface, toolbarStyle: 'icon' };
  initTitleBarHover();
  const logo = made.find((/** @type {any} */ el) => el.className === 'titlebar-icon');
  const bar = /** @type {any} */ (globalThis.document).getElementById('titlebar');
  const hear = (/** @type {string} */ type, /** @type {any} */ e = {}) => windowHears[type].forEach(fn => fn({ target: outside, preventDefault() {}, stopPropagation() {}, ...e }));
  move(3);
  assert.equal(shows(), 'up', 'the top edge does nothing');
  logo.dispatch('click', { detail: 1 });
  assert.equal(shows(), 'down');
  move(500);
  mock.timers.tick(HIDE_AFTER_MS * 2);
  assert.equal(shows(), 'down', 'the pointer going away leaves it open');
  hear('mousedown');
  assert.equal(shows(), 'up');
  logo.dispatch('click', { detail: 1 });
  hear('keydown', { key: 'Escape' });
  assert.equal(shows(), 'up');
  logo.dispatch('click', { detail: 1 });
  logo.dispatch('click', { detail: 1 });
  assert.equal(shows(), 'up', 'the logo again closes it');
  // A button in it used, the pointer still over it.
  logo.dispatch('click', { detail: 1 });
  bar.dispatch('click', { target: { closest: () => bar } });
  hear('keydown', { key: 'Escape' });
  assert.equal(shows(), 'up');
  delete state.settings.interface.toolbarStyle;
});
