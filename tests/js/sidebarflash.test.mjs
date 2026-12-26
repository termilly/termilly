// Settings › Appearance › Layout › Flash on sidebar click (src/Termilly.Desktop/wwwroot/js/arrived.js): on, the pane of
// a terminal picked in the sidebar flashes once; off (as it starts), nothing is added to it. Nor in Focus.
// Run with: node --test tests/js/sidebarflash.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { WORKSPACE_VIEW } = await import(`${js}/workspaceview.js`);
const { flashPickedTab } = await import(`${js}/arrived.js`);

const pane = () => /** @type {any} */ (globalThis.document.createElement('div'));
const flashes = (/** @type {any} */ el) => el.children.filter((/** @type {any} */ c) => c.className === 'pane-arrived').length;
const setting = (/** @type {boolean | undefined} */ sidebarFlash) => {
  state.settings = /** @type {any} */ ({ ...state.settings, interface: { ...state.settings?.interface, sidebarFlash } });
};

test('the pane stays as it is until the setting is on', () => {
  for (const off of [undefined, false]) {
    setting(off);
    const el = pane();
    flashPickedTab(/** @type {any} */ ({ view: { el } }));
    assert.equal(flashes(el), 0);
  }
});

test('with the setting on, the pane flashes', () => {
  setting(true);
  const el = pane();
  flashPickedTab(/** @type {any} */ ({ view: { el } }));
  assert.equal(flashes(el), 1);
});

test('in Focus, the pane does not flash; one in a window of its own still does', () => {
  setting(true);
  state.workspaces = /** @type {any} */ ([{ id: 'w1', view: WORKSPACE_VIEW.focus }]);
  const shown = pane(), detached = pane();
  flashPickedTab(/** @type {any} */ ({ wsId: 'w1', view: { el: shown } }));
  flashPickedTab(/** @type {any} */ ({ wsId: 'w1', detached: true, view: { el: detached } }));
  assert.deepEqual([flashes(shown), flashes(detached)], [0, 1]);
  state.workspaces = [];
});

test('a row whose terminal is gone, or not drawn yet, does nothing', () => {
  setting(true);
  assert.doesNotThrow(() => flashPickedTab(undefined));
  assert.doesNotThrow(() => flashPickedTab(/** @type {any} */ ({ view: null })));
});
