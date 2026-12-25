// Alt+arrows select any panel, from the sidebar over the terminals to the notification center, and past the edge a window
// of its own; Tab goes to the control last used in the selected one, else its first. A terminal has the keys at its prompt right away.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/panelfocus.js js/panelplaces.js js/focusrules.js js/sidebarkeys.js js/windows.js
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

step('right from the terminal selects To do and the notification center, Tab goes into them', async () => {
  await press('ArrowRight');
  await until(() => isIn('.todo-panel', '.todo-panel'), 'To do itself, none of its controls');
  await press('Tab', false);
  await until(() => isIn('.todo-panel', '.td-add'), 'its add field');
  await press('ArrowRight');
  await until(() => isIn('.inbox-panel', '.inbox-panel'), 'the notification center itself');
  await press('ArrowLeft');
  await until(() => isIn('.todo-panel', '.todo-panel'), 'To do itself again');
  // The control last used there, not the first one.
  await app.eval(t => t.$('.todo-panel button').focus());
  await press('ArrowRight');
  await until(() => isIn('.inbox-panel', '.inbox-panel'), 'the panel beside To do, not To do itself');
  await press('ArrowLeft');
  await press('Tab', false);
  await until(() => isIn('.todo-panel', 'button'), 'the button used last');
});

step('left from To do the terminal has the keys, then the sidebar is selected and Tab goes to its first row', async () => {
  await press('ArrowLeft');
  await until(() => isIn('.pane', 'textarea'), 'the terminal\'s prompt');
  await press('ArrowLeft');
  await until(() => isIn('#sidebar', '#sidebar'), 'the sidebar itself');
  await press('Tab', false);
  await until(() => isIn('#sidebar', '.ws-row'), 'its first row');
  await press('ArrowDown', false);
  await until(() => isIn('#sidebar', '.tab-row'), 'the terminal\'s row');
});

step('past the edge it goes to a window of its own, and back to the terminal', async () => {
  await app.eval(async t => {
    (await t.import('snippetswindow.js')).openSnippetsWindow();
  });
  const inWindow = control => app.eval((t, control) => {
    const el = t.$('.snippets-win:not(.schedules-win)');
    return el.ownerDocument.body.classList.contains('detached-window') && el.ownerDocument.activeElement.matches(control);
  }, control);
  await until(() => inWindow('input'), 'the Snippets window is open');
  // Beside the main window, as its host would say once it's moved there.
  const RIGHT_OF_MAIN_PX = 5000;
  await app.eval(async (t, x) => {
    t.fromHost('window:placed', { name: 'termilly-snippets', x, y: 0, w: 800, h: 600 });
    t.$('.inbox-panel').focus();
  }, RIGHT_OF_MAIN_PX);
  await press('ArrowRight');
  await until(() => inWindow('.snippets-win'), 'the Snippets window itself');
  await app.eval(t => {
    const doc = t.$('.snippets-win:not(.schedules-win)').ownerDocument;
    doc.activeElement.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown', { key: 'ArrowLeft', code: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }));
  });
  await until(() => isIn('.pane', 'textarea'), 'the terminal in the main window');
});
