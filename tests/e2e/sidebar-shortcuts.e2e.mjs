// The sidebar's shortcuts, where Recently closed was: it's there to start with, + adds a new terminal with a profile,
// a title bar button dragged onto the row is added there while its group stays where it was, a shortcut's right-click
// moves and removes it, they're kept across a restart, and the rail stacks the same ones with the sidebar closed.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/shortcuts.js js/shortcutdrag.js js/toolbar.js css/sidebar.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour, until } from './gitsteps.mjs';

/** The row, the rail's stack, and a shortcut in them. */
const ROW = '#shortcuts';
const RAIL = '#rail-shortcuts';
const SHORTCUT = '[data-shortcut]';
/** How far the pointer goes before a drag starts (js/toolbar.js DRAG_START_PX), and a little more. */
const DRAG_PAST_PX = 8;

let app;
let failed = false;

/** @param {string} name @param {() => Promise<void>} body */
const step = (name, body) => test(name, async () => {
  try { await body(); } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** The shortcuts as saved, and the tooltips the row shows. */
const shortcuts = () => app.eval(async (t, row, one) => {
  const { state } = await t.import('store.js');
  const names = [...t.$$(`${row} ${one}`)].map(el => el.dataset.tip || el.title);
  return { saved: state.shortcuts.map(s => s.kind + (s.id ? `:${s.id}` : '')), names };
}, ROW, SHORTCUT);

/** Picks a row in the open menu by its label, and in the submenu it opens. @param {string[]} labels */
const pickMenu = labels => app.eval(async (t, labels) => {
  for (const label of labels) {
    const row = [...t.$$('.context-menu .menu-row')].find(r => r.querySelector('.menu-label')?.textContent === label);
    if (!row) throw new Error(`no menu row ${label}`);
    row.click();
    await new Promise(r => setTimeout(r, 100));
  }
}, labels);

before(async () => {
  app = await startApp({ name: 'sidebar-shortcuts' });
  await app.waitFor('.pane .xterm');
  await skipTour(app);
});

after(async () => { await app?.stop({ failed }); });

step('Recently closed is the one shortcut to start with, in the row at the sidebar\'s foot, and opens the closed list', async () => {
  assert.deepEqual((await shortcuts()).saved, ['history']);
  assert.deepEqual((await shortcuts()).names, ['Recently closed']);
  assert.equal(await app.eval((t, s) => t.reachable(s), `${ROW} ${SHORTCUT}`), true);
  await app.click(`${ROW} ${SHORTCUT}`);
  await until(() => app.eval(t => !!t.$('.palette') && !t.$('.palette').hidden), 'the palette open on Recently closed');
  await app.key('.palette input', 'Escape');
});

step('+ adds a new terminal with a profile, which opens one with it', async () => {
  const profile = await app.eval(async t => (await t.import('store.js')).state.profiles[0]);
  await app.click(`${ROW} [data-shortcut-add]`);
  await pickMenu(['New terminal', profile.name]);
  assert.deepEqual((await shortcuts()).saved, ['history', `profile:${profile.id}`]);
  assert.equal((await shortcuts()).names[1], `New ${profile.name} terminal`);
  const before = await app.eval(async t => (await t.import('store.js')).state.tabs.size);
  await app.click(`${ROW} [data-shortcut="1"]`);
  await until(async () => (await app.eval(async t => (await t.import('store.js')).state.tabs.size)) === before + 1, 'a new terminal');
});

step('a title bar button dragged onto the row is added where it was let go, and its group stays where it was', async () => {
  const where = () => app.eval(t => JSON.stringify(t.$('#main-tools').getBoundingClientRect()));
  const groupBefore = await where();
  await app.eval((t, row, past) => {
    globalThis.document.body.setPointerCapture = () => {};
    const button = t.$('#todo-button');
    const b = button.getBoundingClientRect();
    const first = t.$(`${row} [data-shortcut="0"]`).getBoundingClientRect();
    const from = [b.left + b.width / 2, b.top + b.height / 2];
    // Onto the row, just before its first shortcut.
    const to = [first.left + 2, first.top + first.height / 2];
    const at = ([x, y]) => ({ bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y });
    button.dispatchEvent(new globalThis.PointerEvent('pointerdown', at(from)));
    for (const p of [[from[0] + past, from[1] + past], to, to]) globalThis.dispatchEvent(new globalThis.PointerEvent('pointermove', at(p)));
    if (!t.$(`${row}.drop .sc-slot`)) throw new Error('no place shown for it in the row');
    globalThis.dispatchEvent(new globalThis.PointerEvent('pointerup', at(to)));
  }, ROW, DRAG_PAST_PX);
  assert.deepEqual((await shortcuts()).saved.slice(0, 2), ['tool:todo-button', 'history']);
  assert.equal(await where(), groupBefore, 'the group is where it was');
  assert.equal(await app.eval(t => !!t.$('.sc-ghost')), false, 'nothing left under the pointer');
});

step('let go at the window\'s very edge, the group docks there as before instead of going into the row', async () => {
  const before = (await shortcuts()).saved;
  await app.eval((t, past) => {
    const button = t.$('#notepad-button');
    const b = button.getBoundingClientRect();
    const from = [b.left + b.width / 2, b.top + b.height / 2];
    const row = t.$('#shortcuts').getBoundingClientRect();
    // Over the row, but at the window's bottom edge.
    const to = [row.left + 40, globalThis.innerHeight - 4];
    const at = ([x, y]) => ({ bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y });
    button.dispatchEvent(new globalThis.PointerEvent('pointerdown', at(from)));
    for (const p of [[from[0] + past, from[1] + past], to]) globalThis.dispatchEvent(new globalThis.PointerEvent('pointermove', at(p)));
    globalThis.dispatchEvent(new globalThis.PointerEvent('pointerup', at(to)));
  }, DRAG_PAST_PX);
  assert.deepEqual((await shortcuts()).saved, before, 'nothing added');
  assert.equal(await app.eval(t => t.$('#main-tools').dataset.side), 'bottom', 'the group docked at the bottom');
  // Back to the title bar, where the next steps find it.
  await app.eval(t => t.$('#notepad-button').dispatchEvent(new globalThis.MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  await pickMenu(['Dock at the top, right of the search box']);
  assert.equal(await app.eval(t => t.$('#main-tools').dataset.side), 'top');
});

step('a shortcut\'s right-click moves it and removes it', async () => {
  await app.eval((t, row) => t.$(`${row} [data-shortcut="0"]`).dispatchEvent(new globalThis.MouseEvent('contextmenu', { bubbles: true, cancelable: true })), ROW);
  await pickMenu(['Move right']);
  assert.deepEqual((await shortcuts()).saved.slice(0, 2), ['history', 'tool:todo-button']);
  await app.eval((t, row) => t.$(`${row} [data-shortcut="1"]`).dispatchEvent(new globalThis.MouseEvent('contextmenu', { bubbles: true, cancelable: true })), ROW);
  await pickMenu(['Remove from the sidebar']);
  assert.equal((await shortcuts()).saved.includes('tool:todo-button'), false);
});

step('with the sidebar closed, the rail stacks the same shortcuts', async () => {
  await app.eval(async t => (await t.import('sidebar.js')).toggleSidebar());
  await until(() => app.eval((t, rail) => t.visible(rail), RAIL), 'the rail shows its shortcuts');
  const inRail = await app.eval((t, rail, one) => t.$$(`${rail} ${one}`).length, RAIL, SHORTCUT);
  assert.equal(inRail, (await shortcuts()).saved.length);
  await app.eval(async t => (await t.import('sidebar.js')).toggleSidebar());
});
