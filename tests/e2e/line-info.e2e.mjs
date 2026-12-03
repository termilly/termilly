// Time and line numbers (js/lineinfo.js, js/linetimes.js): a column left of a terminal's output with the time each
// line arrived and its number. Settings › Terminal turns it on for new terminals; a terminal's menu turns it on or off
// for that terminal alone. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/lineinfo.js js/linetimes.js js/tabmenu.js js/settings/terminal.js css/panes.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

const LABEL = 'Time and line numbers';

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

/** The menu row of a terminal (by name): whether it's ticked, and with `click`, clicks it. */
const menuRow = (name, { click = false } = {}) => app.eval(async (t, name, label, click) => {
  const { state } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(x => x.name === name);
  (await t.import('tabmenu.js')).openTabMenu(tab, { x: 40, y: 40 });
  const row = t.$$('.context-menu .menu-row').find(r => r.querySelector('.menu-label').textContent.trim() === label);
  const checked = row?.getAttribute('aria-checked') ?? null;
  if (row && click) row.click();
  else (await t.import('popups.js')).closeAll();
  return { found: !!row, checked };
}, name, LABEL, click);

/**
 * A terminal's column as shown, its rows' text and its width in columns; with `write`, the text is written first.
 * @param {string} name
 * @param {string} [write]
 */
const columnOf = (name, write = '') => app.eval(async (t, name, write) => {
  const { state } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(x => x.name === name);
  const { term } = tab.view;
  if (write) await new Promise(r => term.write(write, r));
  await new Promise(r => setTimeout(r, 300)); // drawn on the next frame, and the terminal fitted again
  const column = term.element.querySelector('.line-info');
  const buffer = term.buffer.active;
  const rows = Array.from({ length: term.rows }, (_, i) => buffer.getLine(buffer.viewportY + i)?.translateToString(true) ?? '');
  return {
    shown: !!column && globalThis.getComputedStyle(column).display !== 'none',
    labels: (column?.textContent ?? '').split('\n'),
    rows, cols: term.cols, saved: tab.timeAndLineNumbers,
  };
}, name, write);

before(async () => {
  app = await startApp({ name: 'line-info' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    [...state.tabs.values()][0].name = 'first';
  });
});

after(async () => { await app?.stop({ failed }); });

step('a terminal starts without the column; its menu has the switch, off', async () => {
  assert.deepEqual(await menuRow('first'), { found: true, checked: 'false' });
  const view = await columnOf('first');
  assert.equal(view.shown, false);
  assert.equal(view.saved, false);
});

step('the menu turns it on: each line shows its time and number, and the terminal makes room', async () => {
  const before = await columnOf('first');
  await menuRow('first', { click: true });
  const view = await columnOf('first', '\x1b[2J\x1b[3J\x1b[Hmarked one\r\nmarked two\r\n');
  assert.equal(view.shown, true);
  assert.equal(view.saved, true);
  assert.ok(view.cols < before.cols, `${view.cols} columns, ${before.cols} before`);
  const one = view.rows.indexOf('marked one');
  const two = view.rows.indexOf('marked two');
  assert.ok(one >= 0 && two === one + 1, JSON.stringify(view.rows));
  const [first, second] = [view.labels[one], view.labels[two]].map(l => /^(\d\d:\d\d:\d\d) +(\d+)$/.exec(l));
  assert.ok(first && second, JSON.stringify(view.labels));
  assert.equal(Number(second[2]), Number(first[2]) + 1);
  assert.deepEqual(await menuRow('first'), { found: true, checked: 'true' });
});

step('a full-screen program leaves the column empty, and the lines come back after it', async () => {
  const inside = await columnOf('first', '\x1b[?1049hfull screen');
  assert.ok(inside.labels.every(l => l === ''), JSON.stringify(inside.labels));
  const after = await columnOf('first', '\x1b[?1049l');
  assert.ok(after.labels.some(l => /\d+$/.test(l)));
});

step('Settings turns it on for new terminals only; one turned off keeps its choice', async () => {
  await menuRow('first', { click: true }); // off again
  await app.eval(async t => {
    (await t.import('settings.js')).openSettings('terminal');
    await t.waitFor('[data-setting="terminal.timeAndLineNumbers"]');
    t.click('[data-setting="terminal.timeAndLineNumbers"]');
    await new Promise(r => setTimeout(r, 150));
    (await t.import('settings/page.js')).closeSettings();
    (await t.import('panes.js')).newTab({ name: 'second' });
  });
  await app.waitFor('.pane[data-tab] .xterm.with-line-info');
  assert.equal((await columnOf('second', 'hello\r\n')).shown, true);
  assert.equal((await columnOf('first')).shown, false);
});
