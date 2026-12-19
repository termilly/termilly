// The menus of Minimal's buttons, fired as a right-click would: the floating dock's and the strip's empty space's.
import { wired, rightClick, menuShape, closeMenus } from './domstub.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const JS = '../../src/Termilly.Desktop/wwwroot/js';
await import(`${JS}/dock.js`);
await import(`${JS}/stripbuttons.js`);
const { state } = await import(`${JS}/store.js`);

test('the dock\'s menu has the two places, the four edges and Hide when not in use', () => {
  closeMenus();
  state.settings.interface = { ...state.settings.interface, minimalButtons: 'dock' };
  wired('dock.js', 'div').dispatch('contextmenu', rightClick({}));
  assert.deepEqual(menuShape(), ['Buttons in the strip', '*Buttons in a floating dock', '-', '*Top', 'Bottom', 'Left', 'Right', '-', '*Hide when not in use']);
});

test('the menu on the strip\'s empty space has the two places, a line and Show the Quick bar', () => {
  closeMenus();
  state.settings.interface = { ...state.settings.interface, minimalButtons: undefined, minimalQuickBar: undefined };
  globalThis.document.body.dataset.layout = 'minimal';
  globalThis.document.getElementById('titlebar').dispatch('contextmenu', rightClick({}));
  assert.deepEqual(menuShape(), ['*Buttons in the strip', 'Buttons in a floating dock', '-', '*Show the Quick bar']);
});
