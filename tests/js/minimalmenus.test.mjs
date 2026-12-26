// The toolbar's menu off its buttons, fired as a right-click would: on the title bar in Normal and in Minimal's strip, on
// the floating dock, and on the logo that stands for the hidden title bar.
import { wired, rightClick, menuShape, closeMenus } from './domstub.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const JS = '../../src/Termilly.Desktop/wwwroot/js';
await import(`${JS}/dock.js`);
await import(`${JS}/stripbuttons.js`);
await import(`${JS}/titlebaricon.js`);
const { state } = await import(`${JS}/store.js`);

const REST = ['-', 'Title bar', 'Minimal’s buttons', '*Quick bar in Minimal'];
const titlebar = globalThis.document.querySelector('#titlebar');
/** @param {any} on @param {Record<string, unknown>} settings @param {Record<string, unknown>} [closest] */
function menuOn(on, settings, closest = {}) {
  closeMenus();
  state.settings.interface = { ...state.settings.interface, minimalQuickBar: undefined, ...settings };
  let prevented = false;
  on.dispatch('contextmenu', { ...rightClick(closest), preventDefault: () => { prevented = true; } });
  return prevented ? menuShape() : null;
}

test('the title bar\'s empty space has it in Normal and in Minimal', () => {
  assert.deepEqual(menuOn(titlebar, { layout: 'normal' }), ['*Normal', 'Minimal', ...REST]);
  assert.deepEqual(menuOn(titlebar, { layout: 'minimal' }), ['Normal', '*Minimal', ...REST]);
});

test('what has a menu or a use of its own in the title bar is left alone', () => {
  assert.equal(menuOn(titlebar, { layout: 'normal' }, { 'button, [role="button"], .searchbox': {} }), null);
});

test('the dock and the logo have it too', () => {
  assert.deepEqual(menuOn(wired('dock.js', 'div'), { layout: 'minimal', minimalButtons: 'dock' }), ['Normal', '*Minimal', ...REST]);
  assert.deepEqual(menuOn(wired('titlebaricon.js', 'button'), { layout: 'normal', hideTitleBar: true, toolbarStyle: 'icon' }), ['*Normal', 'Minimal', ...REST]);
});
