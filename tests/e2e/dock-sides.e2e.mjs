// @ts-check
// The Notepad and To do docked on different edges: To do on the right is beside the notification center from the top
// down, and the Notepad on the top ends where To do starts, as the terminals do.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/dockpanel.js js/sidebardock.js css/todo.css css/panels.css
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** Long enough for the window to draw what was just opened. */
const PAINT_MS = 1000;

/** Docks the two on these edges and opens what's closed. @param {any} app @param {string} notepad @param {string} todo */
const dock = (app, notepad, todo) => app.eval(async (t, notepad, todo) => {
  const { state } = await t.import('store.js');
  Object.assign(state.notepad, { open: true, side: notepad });
  Object.assign(state.todo, { open: true, side: todo });
  (await t.import('notepad.js')).initNotepad();
  (await t.import('todopanel.js')).initTodo();
  const inbox = await t.import('inboxpanel.js');
  if (!inbox.inboxShown()) inbox.toggleInbox();
  (await t.import('dom.js')).refreshDockedPanels();
}, notepad, todo);

/** Where each one is, and the gap between panes. @param {any} app */
const places = app => app.eval(t => {
  const box = (/** @type {string} */ s) => {
    const { left, top, right, bottom } = t.$(s).getBoundingClientRect();
    return { left, top, right, bottom };
  };
  const workspace = t.$('#workspace');
  return {
    gap: parseFloat(/** @type {Window} */ (workspace.ownerDocument.defaultView).getComputedStyle(workspace).getPropertyValue('--gap')),
    area: box('#workspace'), notepad: box('.notepad-panel:not(.todo-panel)'), todo: box('.todo-panel'),
    inbox: box('.inbox-panel'), terminals: box('.ws-layer.active'),
  };
});

/** @param {number} a @param {number} b */
const near = (a, b) => Math.abs(a - b) <= 1;

test('a tool docked on a side takes the full height, one on the top the width between', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'dock-sides' });
    await app.waitFor('.pane .xterm');

    await dock(app, 'top', 'right');
    await until(async () => {
      const p = await places(app);
      return near(p.todo.top, p.area.top) && near(p.todo.bottom, p.area.bottom) && near(p.todo.right, p.inbox.left - p.gap)
        && near(p.notepad.right, p.todo.left - p.gap) && near(p.terminals.right, p.notepad.right)
        && near(p.terminals.top, p.notepad.bottom + p.gap);
    }, 'To do beside the notification center, the Notepad beside To do');
    // Laid out, but not drawn yet: the picture waits for it.
    await sleep(PAINT_MS);
    await app.screenshot('notepad-top-todo-right');

    await dock(app, 'top', 'left');
    await until(async () => {
      const p = await places(app);
      return near(p.todo.top, p.area.top) && near(p.todo.left, p.area.left) && near(p.notepad.left, p.todo.right + p.gap)
        && near(p.notepad.right, p.inbox.left - p.gap);
    }, 'To do on the left, the Notepad beside it');

    await dock(app, 'top', 'top');
    await until(async () => {
      const p = await places(app);
      return near(p.notepad.top, p.area.top) && near(p.todo.top, p.notepad.bottom + p.gap) && near(p.notepad.left, p.area.left)
        && near(p.todo.left, p.area.left);
    }, 'both on the top, To do under the Notepad');

    await dock(app, 'right', 'right');
    await until(async () => {
      const p = await places(app);
      return near(p.notepad.right, p.inbox.left - p.gap) && near(p.todo.right, p.notepad.left - p.gap) && near(p.todo.top, p.area.top);
    }, 'both on the right, To do inside the Notepad');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
