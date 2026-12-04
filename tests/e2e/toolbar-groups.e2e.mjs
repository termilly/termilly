// The title bar's buttons in two groups that dock on their own, end to end: New terminal and the splits start beside
// the rest, each group docks on an edge from its own menu while the other stays, two groups on one edge sit side by
// side, and Minimal's dock takes both and gives them back.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/toolbar.js js/barplace.js css/titlebar.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour } from './gitsteps.mjs';

const TERMINAL = '#terminal-tools';
const MAIN = '#main-tools';

let app;
let failed = false;

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** Docks a group from its right-click menu. @param {string} group @param {string} label */
const dockFromMenu = (group, label) => app.eval((t, group, label) => {
  t.contextmenu(`${group} button`);
  const row = t.$$('.context-menu .menu-row').find(r => r.querySelector('.menu-label').textContent.trim() === label);
  if (!row) throw new Error(`no menu row ${label}`);
  row.click();
}, group, label);

/** Where each group is: its parent, its box, and the saved places. */
const where = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  const of = id => {
    const el = t.$(id);
    const box = el.getBoundingClientRect();
    const parent = el.parentElement;
    return { in: parent.id || parent.className, side: el.dataset.side, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
  };
  return { terminal: of('#terminal-tools'), main: of('#main-tools'), saved: { terminal: { ...state.terminalBar }, main: { ...state.toolbar } } };
});

before(async () => {
  app = await startApp({ name: 'toolbar-groups' });
  await app.waitFor('.pane .xterm');
  await skipTour(app);
});

after(async () => { await app?.stop({ failed }); });

step('New terminal and the splits start right beside the rest, as one bar', async () => {
  const w = await where();
  assert.equal(w.terminal.in, 'tb-side tb-right');
  assert.equal(w.main.in, 'tb-side tb-right');
  const gap = w.main.left - w.terminal.right;
  assert.ok(gap >= 0 && gap < 24, `the groups touch, with the divider between them (gap ${gap})`);
});

step('the terminal buttons dock on the left on their own', async () => {
  await dockFromMenu(TERMINAL, 'Dock on the left');
  const w = await where();
  assert.equal(w.terminal.in, 'bar-dock');
  assert.equal(w.terminal.side, 'left');
  assert.equal(w.main.in, 'tb-side tb-right', 'the rest stay in the title bar');
  assert.equal(w.saved.terminal.side, 'left');
  assert.equal(w.saved.main.side, undefined);
});

step('the rest dock at the bottom while the terminal buttons stay on the left', async () => {
  await dockFromMenu(MAIN, 'Dock at the bottom');
  const w = await where();
  assert.equal(w.main.side, 'bottom');
  assert.equal(w.terminal.side, 'left');
  const divider = await app.eval(t => globalThis.getComputedStyle(t.$('#titlebar .tb-right > .separator')).display);
  assert.equal(divider, 'none', 'no divider before the window buttons with nothing to divide');
});

step('two groups on one edge sit side by side, neither over the other', async () => {
  await dockFromMenu(TERMINAL, 'Dock at the bottom');
  const w = await where();
  assert.equal(w.terminal.side, 'bottom');
  assert.ok(w.terminal.right <= w.main.left || w.main.right <= w.terminal.left, JSON.stringify(w));
});

step('left of the search box both sit after the app name', async () => {
  await dockFromMenu(TERMINAL, 'Dock at the top, left of the search box');
  await dockFromMenu(MAIN, 'Dock at the top, left of the search box');
  const w = await where();
  assert.equal(w.terminal.in, 'tb-side tb-left');
  assert.equal(w.main.in, 'tb-side tb-left');
  assert.ok(w.terminal.right <= w.main.left || w.main.right <= w.terminal.left, JSON.stringify(w));
  const search = await app.eval(t => t.$('#search-button').getBoundingClientRect().left);
  assert.ok(Math.max(w.terminal.right, w.main.right) <= search, 'both stay left of the search box');
});

step('Minimal takes both groups into its dock and Normal gives them back', async () => {
  await dockFromMenu(TERMINAL, 'Dock on the right');
  const setLayout = layout => app.eval(async (t, layout) => {
    (await t.import('preferences.js')).updateSettings('interface', { layout });
  }, layout);
  await setLayout('minimal');
  await app.waitFor('#dock:not([hidden])');
  const inDock = await app.eval(t => t.$$('#dock .toolbar').map(el => el.id));
  assert.deepEqual(inDock, ['terminal-tools', 'main-tools']);
  await setLayout('normal');
  await app.waitFor('#titlebar .toolbar');
  const w = await where();
  assert.equal(w.terminal.side, 'right');
  assert.equal(w.main.in, 'tb-side tb-left');
});
