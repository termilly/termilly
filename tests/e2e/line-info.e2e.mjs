// Line times and line numbers (js/lineinfo.js, js/linetimes.js): a column left of a terminal's output with the time
// each line arrived, its number, or both. Each is a setting of its own: Settings › Terminal turns it on for new
// terminals; a terminal's menu turns it on or off for that terminal alone. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/lineinfo.js js/linetimes.js js/tabmenu.js js/settings/terminal.js css/panes.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

const TIMES = 'Line times';
const NUMBERS = 'Line numbers';
const TIME_ONLY = /^\d\d:\d\d:\d\d$/;
const NUMBER_ONLY = /^ *(\d+)$/;
const BOTH = /^\d\d:\d\d:\d\d +(\d+)$/;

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

/** A terminal's (by name) menu rows by label: whether each is ticked; with `click`, clicks that one. */
const menuRows = (name, click = null) => app.eval(async (t, name, labels, click) => {
  const { state } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(x => x.name === name);
  (await t.import('tabmenu.js')).openTabMenu(tab, { x: 40, y: 40 });
  const rows = t.$$('.context-menu .menu-row');
  const byLabel = label => rows.find(r => r.querySelector('.menu-label').textContent.trim() === label);
  const checked = Object.fromEntries(labels.map(label => [label, byLabel(label)?.getAttribute('aria-checked') ?? null]));
  if (click) byLabel(click).click();
  else (await t.import('popups.js')).closeAll();
  return checked;
}, name, [TIMES, NUMBERS], click);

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
  const screen = term.element.querySelector('.xterm-screen').getBoundingClientRect();
  return {
    // How far the column's first row sits below the terminal's first row, in pixels (0 when they line up).
    offset: column ? column.getBoundingClientRect().top - screen.top : null,
    // How much taller the column's rows are than the terminal's (0 when every row lines up, the last as the first).
    rowGap: column ? parseFloat(column.style.lineHeight) - screen.height / term.rows : null,
    shown: !!column && globalThis.getComputedStyle(column).display !== 'none',
    labels: (column?.textContent ?? '').split('\n'),
    rows, cols: term.cols, saved: { times: tab.lineTimes, numbers: tab.lineNumbers },
  };
}, name, write);

/** The labels beside two lines written to a terminal, one under the other. @param {string} name */
async function labelsOfTwoLines(name) {
  const view = await columnOf(name, '\x1b[2J\x1b[3J\x1b[Hmarked one\r\nmarked two\r\n');
  const one = view.rows.indexOf('marked one');
  assert.ok(one >= 0 && view.rows[one + 1] === 'marked two', JSON.stringify(view.rows));
  return { view, labels: [view.labels[one], view.labels[one + 1]] };
}

/** Turns a switch of Settings › Terminal on or off. @param {string} key */
const flipSetting = key => app.eval(async (t, key) => {
  (await t.import('settings.js')).openSettings('terminal');
  await t.waitFor(`[data-setting="${key}"]`);
  t.click(`[data-setting="${key}"]`);
  await new Promise(r => setTimeout(r, 150));
  (await t.import('settings/page.js')).closeSettings();
}, key);

before(async () => {
  app = await startApp({ name: 'line-info' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    [...state.tabs.values()][0].name = 'first';
  });
});

after(async () => { await app?.stop({ failed }); });

step('a terminal starts without the column; its menu has both switches, off', async () => {
  assert.deepEqual(await menuRows('first'), { [TIMES]: 'false', [NUMBERS]: 'false' });
  const view = await columnOf('first');
  assert.equal(view.shown, false);
  assert.deepEqual(view.saved, { times: false, numbers: false });
});

step('line numbers alone: each line its number, and the terminal makes room', async () => {
  const before = await columnOf('first');
  await menuRows('first', NUMBERS);
  const { view, labels } = await labelsOfTwoLines('first');
  assert.equal(view.shown, true);
  assert.ok(Math.abs(view.offset) < 1, `the column is ${view.offset}px off the terminal's rows`);
  assert.deepEqual(view.saved, { times: false, numbers: true });
  assert.ok(view.cols < before.cols, `${view.cols} columns, ${before.cols} before`);
  const [first, second] = labels.map(l => NUMBER_ONLY.exec(l));
  assert.ok(first && second, JSON.stringify(labels));
  assert.equal(Number(second[1]), Number(first[1]) + 1);
});

step('line times as well: the time, then the number', async () => {
  const narrower = (await columnOf('first')).cols;
  await menuRows('first', TIMES);
  const { view, labels } = await labelsOfTwoLines('first');
  assert.ok(labels.every(l => BOTH.test(l)), JSON.stringify(labels));
  assert.ok(view.cols < narrower, `${view.cols} columns, ${narrower} with numbers only`);
  assert.deepEqual(await menuRows('first'), { [TIMES]: 'true', [NUMBERS]: 'true' });
});

step('line times alone once numbers are off, and the terminal gets the numbers\' room back', async () => {
  const both = (await columnOf('first')).cols;
  await menuRows('first', NUMBERS);
  const { view, labels } = await labelsOfTwoLines('first');
  assert.ok(labels.every(l => TIME_ONLY.test(l)), JSON.stringify(labels));
  assert.ok(view.cols > both, `${view.cols} columns, ${both} with both`);
});

/** Sets the app's zoom, in percent. @param {number} zoom */
const zoomTo = zoom => app.eval(async (t, zoom) => {
  const { GROUPS } = await t.import('store.js');
  (await t.import('preferences.js')).updateSettings(GROUPS.interface, { zoom });
}, zoom);

step('zoomed, the column still lines up with every row', async () => {
  await zoomTo(150);
  try {
    const { view } = await labelsOfTwoLines('first');
    assert.ok(Math.abs(view.offset) < 1, `the column is ${view.offset}px off the terminal's rows`);
    assert.ok(Math.abs(view.rowGap) < 0.01, `the column's rows are ${view.rowGap}px taller than the terminal's`);
  } finally {
    await zoomTo(100);
  }
});

step('a full-screen program leaves the column empty, and the lines come back after it', async () => {
  const inside = await columnOf('first', '\x1b[?1049hfull screen');
  assert.ok(inside.labels.every(l => l === ''), JSON.stringify(inside.labels));
  const after = await columnOf('first', '\x1b[?1049l');
  assert.ok(after.labels.some(l => TIME_ONLY.test(l)));
});

/** Opens a terminal with that name (the tab itself can't be sent back). @param {string} name */
const openTerminal = async name => {
  await app.eval(async (t, name) => { (await t.import('panes.js')).newTab({ name }); }, name);
  await app.waitFor('.pane[data-tab] .xterm.with-line-info');
};

step('Settings turns line numbers on for new terminals only; a terminal keeps its own choice', async () => {
  await menuRows('first', TIMES); // both off again
  await flipSetting('terminal.lineNumbers');
  await openTerminal('second');
  const second = await columnOf('second', 'hello\r\n');
  assert.equal(second.shown, true);
  assert.deepEqual(second.saved, { times: false, numbers: true });
  assert.ok(second.labels.some(l => NUMBER_ONLY.test(l)), JSON.stringify(second.labels));
  assert.equal((await columnOf('first')).shown, false);
});

step('Settings turns line times on for new terminals on its own', async () => {
  await flipSetting('terminal.lineNumbers'); // off again
  await flipSetting('terminal.lineTimes');
  await openTerminal('third');
  const third = await columnOf('third', 'hello\r\n');
  assert.deepEqual(third.saved, { times: true, numbers: false });
  assert.ok(third.labels.some(l => TIME_ONLY.test(l)), JSON.stringify(third.labels));
  assert.deepEqual((await columnOf('second')).saved, { times: false, numbers: true });
});
