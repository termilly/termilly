// Tests for Select all in a terminal (src/Termilly.Desktop/wwwroot/js/termselect.js) on the bundled xterm.js, and its
// keys in the keymap (keymap.js): Ctrl+Shift+A selects, the notification center moved to Ctrl+Alt+A.
// Run with: node --test tests/js/termselect.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectVisible, selectInSight, selectInView } from '../../src/Termilly.Desktop/wwwroot/js/termselect.js';

const BUNDLE = new URL('../../src/Termilly.Desktop/wwwroot/lib/xterm.js', import.meta.url);
const COLS = 20;
const ROWS = 3;
const LINES = 10;

// Just enough of a page for keymap.js and what it imports to load.
globalThis.window = { addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } };
globalThis.document = {
  documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.addEventListener = () => {};
const { commandOf, defaultKeysOf, KEY_ID } = await import('../../src/Termilly.Desktop/wwwroot/js/keymap.js');

/** A terminal of ROWS rows with LINES numbered lines written to it, loaded without a browser. */
async function terminalWithLines() {
  const module = { exports: {} };
  // The bundle is UMD: given a CommonJS module, it puts Terminal on module.exports.
  new Function('module', 'exports', readFileSync(BUNDLE, 'utf8'))(module, module.exports);
  const term = new module.exports.Terminal({ cols: COLS, rows: ROWS });
  const text = Array.from({ length: LINES }, (_, i) => `line ${i + 1}`).join('\r\n');
  await new Promise(resolve => term.write(text, resolve));
  return term;
}

/**
 * Runs Select all and returns the lines it asked xterm to select, read from its buffer (selecting itself needs a page).
 * @param {any} term
 * @param {(term: any) => boolean} [select]
 */
function selectedLines(term, select = selectVisible) {
  /** @type {string[]} */
  const lines = [];
  term.selectLines = (/** @type {number} */ start, /** @type {number} */ end) => {
    for (let row = start; row <= end; row++) lines.push(term.buffer.active.getLine(row).translateToString(true));
  };
  assert.equal(select(term), true);
  return lines;
}

const FEED_TOP = 100;
const FEED_HEIGHT = 60;
const LINE_HEIGHT = 20;

/**
 * An element of the feed, placed as it would be on the page: its own top and height, its rows under it.
 * @param {string} name
 * @param {number} top
 * @param {number} height
 * @param {any[]} [children]
 */
const box = (name, top, height, children = []) => ({
  name, children, getBoundingClientRect: () => ({ top, bottom: top + height }),
});

/**
 * A feed scrolled so lines 1 and 2 are above it and line 6 below; card 3 is cut by its top edge, line 3b still in sight.
 * Selecting records where the range starts and ends.
 */
function scrolledFeed() {
  /** @type {{ start: string, end: string }} */
  const picked = { start: '', end: '' };
  const lines = [
    box('line 1', FEED_TOP - 4 * LINE_HEIGHT, LINE_HEIGHT),
    box('line 2', FEED_TOP - 3 * LINE_HEIGHT, LINE_HEIGHT),
    box('card 3', FEED_TOP - 2 * LINE_HEIGHT, 3 * LINE_HEIGHT, [
      box('line 3a', FEED_TOP - 2 * LINE_HEIGHT, 2 * LINE_HEIGHT),
      box('line 3b', FEED_TOP, LINE_HEIGHT),
    ]),
    box('line 4', FEED_TOP + LINE_HEIGHT, LINE_HEIGHT),
    box('line 5', FEED_TOP + 2 * LINE_HEIGHT, LINE_HEIGHT),
    box('line 6', FEED_TOP + 3 * LINE_HEIGHT, LINE_HEIGHT),
  ];
  const range = { setStartBefore: el => { picked.start = el.name; }, setEndAfter: el => { picked.end = el.name; } };
  const feed = {
    ...box('feed', FEED_TOP, FEED_HEIGHT, lines),
    ownerDocument: { createRange: () => range, getSelection: () => ({ removeAllRanges() {}, addRange() {} }) },
  };
  return { feed, picked };
}

test('Select all takes the lines in sight, not the scrollback', async () => {
  const term = await terminalWithLines();
  assert.deepEqual(selectedLines(term), ['line 8', 'line 9', 'line 10']);
});

test('scrolled back, Select all takes the lines shown there', async () => {
  const term = await terminalWithLines();
  term.scrollToLine(2);
  assert.deepEqual(selectedLines(term), ['line 3', 'line 4', 'line 5']);
});

test('with no terminal, Select all does nothing, so the keys go on', () => {
  assert.equal(selectVisible(null), false);
});

test('Ctrl+Shift+A is Select all, and the notification center has Ctrl+Alt+A', () => {
  assert.equal(commandOf('Ctrl+Shift+A'), KEY_ID.selectAll);
  assert.equal(commandOf('Ctrl+Alt+A'), KEY_ID.inbox);
  assert.equal(defaultKeysOf(KEY_ID.inbox), 'Ctrl+Alt+A');
});

test('in a scrolled Compact or Minimal feed, Select all takes the lines in sight, not those scrolled away', () => {
  const { feed, picked } = scrolledFeed();
  assert.equal(selectInSight(/** @type {any} */ (feed)), true);
  // Card 3 is half scrolled away: only its line in sight, not its hidden one, nor lines 1, 2 and 6.
  assert.deepEqual(picked, { start: 'line 3b', end: 'line 5' });
});

test('with the drawer shut, Select all over the view takes the feed', async () => {
  const { feed, picked } = scrolledFeed();
  const term = await terminalWithLines();
  assert.deepEqual(selectedLines(term, t => selectInView({ term: t, feed: /** @type {any} */ (feed), drawerRow: null })), []);
  assert.deepEqual(picked, { start: 'line 3b', end: 'line 5' });
});

test('with the live drawer open, Select all takes only the terminal rows it uncovers', async () => {
  const { feed, picked } = scrolledFeed();
  const term = await terminalWithLines();
  const drawerRow = 1;
  assert.deepEqual(selectedLines(term, t => selectInView({ term: t, feed: /** @type {any} */ (feed), drawerRow })), ['line 9', 'line 10']);
  assert.deepEqual(picked, { start: '', end: '' });
});
