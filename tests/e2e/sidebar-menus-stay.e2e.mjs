// @ts-check
// The Workspaces bar's Groups menu stays open while things are ticked in it, until a click outside, Escape or its own
// button. A right-click on a group's heading opens the same menu.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/sidebarbar.js js/sidebargroups.js js/popups.js css/sidebargroups.css
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { menuCount, menuLabels, pick, rightClick } from './buttonmenu.mjs';

const GROUPS = '#ws-groups', MENU = '.context-menu';
const OUTSIDE = '.pane .xterm';
const HEADING = '[data-group-fold="ports"]';
const FOLD_ALL = 'Fold all', HIDE_EMPTY = 'Hide when empty';
/** The Groups menu's rows that aren't groups. */
const SWITCHES = [FOLD_ALL, HIDE_EMPTY];

/** The open menu's ticked rows. @param {any} app */
const ticked = app => app.eval((/** @type {any} */ t) => t.$$('.context-menu .menu-row[aria-checked="true"] .menu-label').map((/** @type {Element} */ el) => el.textContent));
/** Whether a row can't be picked. @param {any} app @param {string} label */
const isOff = (app, label) => app.eval((/** @type {any} */ t, /** @type {string} */ name) => t.$$('.context-menu .menu-row').find((/** @type {Element} */ el) => el.querySelector('.menu-label')?.textContent === name)?.disabled, label);
/** Presses the mouse on an element, as a click outside a menu starts. @param {any} app @param {string} selector */
const pressOn = (app, selector) => app.eval((/** @type {any} */ _t, /** @type {string} */ sel) => {
  globalThis.document.querySelector(sel)?.dispatchEvent(new globalThis.MouseEvent('mousedown', { bubbles: true }));
}, selector);

test('the Groups menu stays open while things are ticked in it', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'sidebar-menus-stay' });
    await app.waitFor(OUTSIDE);
    // No welcome tour: offered a few seconds after a first start, its card would close an open menu.
    await app.eval(async (/** @type {any} */ t) => {
      const { GROUPS } = await t.import('store.js');
      (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
      const tour = await t.import('tour.js');
      if (tour.tourActive()) tour.stopTour();
    });

    await app.click(GROUPS);
    await app.waitFor(MENU);
    const rows = await menuLabels(app);
    const before = await ticked(app);
    await pick(app, 'Open ports');
    await pick(app, 'Not committed');
    const after = await ticked(app);
    for (const name of ['Open ports', 'Not committed']) assert.notEqual(after.includes(name), before.includes(name), `${name} was not switched`);
    assert.equal(await menuCount(app), 1);
    for (const name of after) if (!SWITCHES.includes(name)) await pick(app, name);
    assert.equal(await isOff(app, FOLD_ALL), true, 'with no group shown there is nothing to fold');
    await pick(app, 'Open ports');
    assert.equal(await isOff(app, FOLD_ALL), false);
    await app.click(GROUPS);
    assert.equal(await menuCount(app), 0, 'its own button closes it');

    await app.click(GROUPS);
    await app.waitFor(MENU);
    await pressOn(app, OUTSIDE);
    assert.equal(await menuCount(app), 0, 'a click outside closes it');

    await app.click(GROUPS);
    await app.waitFor(MENU);
    await app.key(MENU, 'Escape');
    assert.equal(await menuCount(app), 0, 'Escape closes it');

    // Shown though empty, so there is a heading to click.
    await app.click(GROUPS);
    await app.waitFor(MENU);
    if ((await ticked(app)).includes(HIDE_EMPTY)) await pick(app, HIDE_EMPTY);
    await app.key(MENU, 'Escape');
    await app.waitFor(HEADING);
    await rightClick(app, HEADING);
    await app.waitFor(MENU);
    assert.deepEqual(await menuLabels(app), rows, 'a heading has the button\'s menu');
    await pick(app, 'Not committed');
    assert.equal((await ticked(app)).includes('Not committed'), true);
    assert.equal(await menuCount(app), 1, 'it stays open there too');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
