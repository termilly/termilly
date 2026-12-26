// @ts-check
// A To do task's page: a click selects a task, a double click opens its page over the list; what's typed there saves itself,
// a picture pasted in it is kept with the task, and in a wide window of its own one click shows the page beside the list.
// Covers: js/todopanel.js js/todopage.js js/todofiles.js js/savedbox.js css/todopage.css TaskFiles.cs
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** What shows of the list and the page, and the page's task. */
const shows = app => app.eval(t => ({ list: t.visible('.td-view'), page: t.visible('.td-page'), title: t.$('.td-title')?.value ?? '' }));
/** The first task, as it's kept. */
const first = app => app.eval(async t => {
  const todo = await t.import('todo.js');
  return todo.listOf(todo.listInFront()).tasks[0];
});
const press = (app, selector, type) => app.eval((t, [sel, kind]) => t.$(sel).dispatchEvent(new globalThis.MouseEvent(kind, { bubbles: true, detail: 1 })), [selector, type]);

test('a click selects, a double click opens the page, and a wide window shows it beside the list', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'todo-page' });
    await app.waitFor('.xterm');
    await app.eval(async t => {
      const todo = await t.import('todo.js');
      todo.addTasks(todo.listInFront(), [{ text: 'One', details: 'See https://example.com' }, { text: 'Two' }]);
      (await t.import('todopanel.js')).toggleTodo();
    });
    await app.waitFor('.td-list [data-task]');
    await press(app, '.td-list [data-task] .td-text', 'click');
    assert.deepEqual(await shows(app), { list: true, page: false, title: '' });
    await press(app, '.td-list [data-task] .td-text', 'dblclick');
    assert.deepEqual(await shows(app), { list: false, page: true, title: 'One' });

    await app.click('.td-desc');
    await app.eval(t => {
      const box = t.$('.td-desc-text');
      box.value += ' now';
      box.setSelectionRange(box.value.length, box.value.length);
      box.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
    });
    await until(async () => (await first(app)).details === 'See https://example.com now', 'the description to save itself');
    await app.eval(t => {
      const data = new globalThis.DataTransfer();
      data.items.add(new globalThis.File([new Uint8Array(8)], 'image.png', { type: 'image/png' }));
      t.$('.td-desc-text').dispatchEvent(new globalThis.ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    });
    await until(async () => (await first(app)).files?.[0]?.name === 'screenshot.png', 'the picture to be attached');
    await until(async () => (await first(app)).details.endsWith('now [screenshot.png]'), 'its name in the description');

    // A step's Delete takes only that step, and Undo brings it back.
    await app.eval(async t => {
      const todo = await t.import('todo.js');
      const ref = todo.listInFront();
      const [task] = todo.listOf(ref).tasks;
      todo.updateTask(ref, task.id, { details: `${task.details}\n[ ] Step one\n[ ] Step two` });
    });
    await app.waitFor('.td-step [data-td="removeStep"]');
    await app.click('.td-step [data-td="removeStep"]');
    await until(async () => !(await first(app)).details.includes('Step one'), 'the step to go');
    assert.ok((await first(app)).details.endsWith('[ ] Step two'));
    await app.eval(t => t.$$('button').find(b => b.textContent === 'Undo').click());
    await until(async () => (await first(app)).details.endsWith('[ ] Step one\n[ ] Step two'), 'the step to come back');

    await app.click('[data-td="back"]');
    // Done, it doesn't open; back in Active it does.
    const id = await app.eval(async t => {
      const todo = await t.import('todo.js');
      const ref = todo.listInFront();
      const kept = todo.listOf(ref).tasks.find(task => task.text === 'One');
      todo.setStatus(ref, kept.id, 'done');
      return kept.id;
    });
    const one = `.td-list [data-task="${id}"]`;
    await app.eval(t => { if (!t.$('.td-list .td-task.done')) t.$('.td-list [data-td="fold"]').click(); });
    await app.waitFor(`${one}.done`);
    await press(app, `${one} .td-text`, 'dblclick');
    assert.equal((await shows(app)).page, false, 'a done task opened');
    await app.eval((t, sel) => t.$(`${sel} [data-td="reopen"]`).click(), one);
    await app.waitFor(`${one}:not(.done)`);
    await press(app, `${one} .td-text`, 'dblclick');
    assert.equal((await shows(app)).page, true, 'back in Active it did not open');
    await app.click('[data-td="back"]');
    assert.equal((await shows(app)).list, true);
    await app.click('.todo-panel .menu-btn');
    await app.eval(t => t.$$('.context-menu .menu-row').find(r => r.textContent.includes('Detach to a window')).click());
    await until(() => app.eval(t => t.$('.todo-panel').ownerDocument.body.classList.contains('detached-window')), 'To do in a window of its own');
    await app.eval(t => {
      const panel = t.$('.todo-panel');
      panel.style.minWidth = '900px';
      panel.ownerDocument.defaultView.dispatchEvent(new globalThis.Event('resize'));
    });
    await until(async () => (await shows(app)).page, 'the page beside the list');
    await press(app, '.td-list [data-task]:nth-of-type(3) .td-text', 'click');
    assert.deepEqual(await shows(app), { list: true, page: true, title: 'Two' });
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
