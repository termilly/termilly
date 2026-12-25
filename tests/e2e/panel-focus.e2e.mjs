// Alt+arrows take the focus to any panel, from the sidebar over the terminals to the notification center: to its first
// main control, then to the one last used there. In the sidebar the arrows go from row to row.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/panelfocus.js js/panelplaces.js js/focusrules.js js/sidebarkeys.js
import { test, before, after } from 'node:test';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

let app;
let failed = false;

/** Where the focus is: the first of these it's in. */
const PLACES = ['#sidebar', '.todo-panel', '.inbox-panel', '.pane'];

/** Whether the focus is in a place, on an element that matches. @param {string} place @param {string} [control] */
const isIn = (place, control = '*') => app.eval((t, places, place, control) => {
  const el = t.$(place).ownerDocument.activeElement;
  return places.find(p => el.closest(p)) === place && el.matches(control);
}, PLACES, place, control);

/** Presses a key where the focus is. @param {string} key @param {boolean} [altKey] */
const press = (key, altKey = true) => app.eval((t, key, altKey) => {
  t.$('#sidebar').ownerDocument.activeElement.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key, code: key, altKey, bubbles: true, cancelable: true }));
}, key, altKey);

/** A test that marks the run failed when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

before(async () => {
  app = await startApp({ name: 'panel-focus' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const inbox = await t.import('inboxpanel.js');
    if (!inbox.inboxShown()) inbox.toggleInbox();
    if (t.$('.todo-panel').hidden) (await t.import('todopanel.js')).toggleTodo();
    (await t.import('panes.js')).restoreFocus();
  });
  await until(() => isIn('.pane'), 'the terminal has the focus');
});

after(async () => { await app?.stop({ failed }); });

step('right from the terminal to To do and the notification center, and back to the sidebar', async () => {
  await press('ArrowRight');
  await until(() => isIn('.todo-panel', '.td-add'), 'To do, on its add field');
  await press('ArrowRight');
  await until(() => isIn('.inbox-panel'), 'the notification center');
  await press('ArrowLeft');
  await until(() => isIn('.todo-panel', '.td-add'), 'To do again');
  await press('ArrowLeft');
  await until(() => isIn('.pane'), 'the terminal');
  await press('ArrowLeft');
  await until(() => isIn('#sidebar', '.ws-row'), 'the sidebar, on its first row');
});

step('the sidebar gives back the row last used', async () => {
  await press('ArrowDown', false);
  await until(() => isIn('#sidebar', '.tab-row'), 'the terminal\'s row');
  await press('ArrowRight');
  await until(() => isIn('.pane'), 'the terminal');
  await press('ArrowLeft');
  await until(() => isIn('#sidebar', '.tab-row'), 'the terminal\'s row again');
});
