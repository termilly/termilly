// @ts-check
// To do in a window of its own: the window's title bar has Close, so the list's own Close is hidden there, and its menu has no Detach,
// as Notepad's are; docked in the main window they show.
// Covers: js/todopanel.js js/todo*.js css/todo.css
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** Whether To do's Close button shows, and whether its list is in a window of its own (one gone is in neither). */
const buttons = app => app.eval(t => {
  const panel = t.$('.todo-panel');
  return {
    close: t.visible('[data-td="close"]'),
    windowed: !!panel?.ownerDocument.body.classList.contains('detached-window'),
  };
});

test('docked, To do shows its Close and its menu detaches it; in a window of its own, it shows no Close', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'todo-window' });
    await app.waitFor('.xterm');
    await app.eval(async t => (await t.import('todopanel.js')).toggleTodo());
    await app.waitFor('[data-td="close"]');
    assert.deepEqual(await buttons(app), { close: true, windowed: false });
    await app.click('.todo-panel .menu-btn');
    await app.eval(t => t.$$('.context-menu .menu-row').find(r => r.textContent.includes('Detach to a window')).click());
    await until(async () => (await buttons(app)).windowed, 'To do in a window of its own');
    assert.deepEqual(await buttons(app), { close: false, windowed: true });
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
