// Tests for Select all in a terminal (src/Termilly.Desktop/wwwroot/js/termselect.js) on the bundled xterm.js, and its
// keys in the keymap (keymap.js): Ctrl+Shift+A selects, the notification center moved to Ctrl+Alt+A.
// Run with: node --test tests/js/termselect.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectWhole, selectFeed, selectInView } from '../../src/Termilly.Desktop/wwwroot/js/termselect.js';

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

/** A terminal of ROWS rows with numbered lines written to it (LINES of them), then end, loaded without a browser. */
async function terminalWithLines(count = LINES, end = '') {
  const module = { exports: {} };
  // The bundle is UMD: given a CommonJS module, it puts Terminal on module.exports.
  new Function('module', 'exports', readFileSync(BUNDLE, 'utf8'))(module, module.exports);
  const term = new module.exports.Terminal({ cols: COLS, rows: ROWS });
  const text = Array.from({ length: count }, (_, i) => `line ${i + 1}`).join('\r\n') + end;
  await new Promise(resolve => term.write(text, resolve));
  return term;
}

/**
 * Runs Select all and returns the lines it asked xterm to select, read from its buffer (selecting itself needs a page).
 * @param {any} term
 * @param {(term: any) => boolean} [select]
 */
function selectedLines(term, select = selectWhole) {
  /** @type {string[]} */
  const lines = [];
  term.selectLines = (/** @type {number} */ start, /** @type {number} */ end) => {
    for (let row = start; row <= end; row++) lines.push(term.buffer.active.getLine(row).translateToString(true));
  };
  assert.equal(select(term), true);
  return lines;
}

/**
 * A Compact or Minimal feed holding lines, with a page around it that notes what was selected.
 * @param {string[]} lines
 */
function feedOf(lines) {
  const selection = { all: /** @type {unknown} */ (null) };
  const feed = { childNodes: lines, ownerDocument: { getSelection: () => ({ selectAllChildren: (/** @type {unknown} */ el) => { selection.all = el; } }) } };
  return { feed, selection };
}

test('Select all takes the whole output, the scrollback too', async () => {
  const term = await terminalWithLines();
  assert.deepEqual(selectedLines(term), Array.from({ length: LINES }, (_, i) => `line ${i + 1}`));
});

test('scrolled back, Select all still takes the whole output', async () => {
  const term = await terminalWithLines();
  term.scrollToLine(2);
  assert.equal(selectedLines(term).length, LINES);
});

test('Select all stops at the last line written, not the empty rows under the prompt', async () => {
  const term = await terminalWithLines(1);
  assert.deepEqual(selectedLines(term), ['line 1']);
});

test('Select all keeps the cursor\'s line, empty as it may be, and nothing under it', async () => {
  const term = await terminalWithLines(1, '\r\n');
  assert.deepEqual(selectedLines(term), ['line 1', '']);
});

test('with no terminal, Select all does nothing, so the keys go on', () => {
  assert.equal(selectWhole(null), false);
});

test('Ctrl+Shift+A is Select all, and the notification center has Ctrl+Alt+A', () => {
  assert.equal(commandOf('Ctrl+Shift+A'), KEY_ID.selectAll);
  assert.equal(commandOf('Ctrl+Alt+A'), KEY_ID.inbox);
  assert.equal(defaultKeysOf(KEY_ID.inbox), 'Ctrl+Alt+A');
});

test('in a Compact or Minimal feed, Select all takes the whole feed, scrolled away or not', () => {
  const { feed, selection } = feedOf(['line 1', 'line 2']);
  assert.equal(selectFeed(/** @type {any} */ (feed)), true);
  assert.equal(selection.all, feed);
});

test('an empty feed has nothing to select, so the keys go on', () => {
  const { feed, selection } = feedOf([]);
  assert.equal(selectFeed(/** @type {any} */ (feed)), false);
  assert.equal(selection.all, null);
});

test('with the drawer shut, Select all over the view takes the feed', async () => {
  const { feed, selection } = feedOf(['line 1']);
  const term = await terminalWithLines();
  assert.deepEqual(selectedLines(term, t => selectInView({ term: t, feed: /** @type {any} */ (feed), drawerRow: null })), []);
  assert.equal(selection.all, feed);
});

test('with the live drawer open, Select all takes only the terminal rows it uncovers', async () => {
  const { feed, selection } = feedOf(['line 1']);
  const term = await terminalWithLines();
  const drawerRow = 1;
  assert.deepEqual(selectedLines(term, t => selectInView({ term: t, feed: /** @type {any} */ (feed), drawerRow })), ['line 9', 'line 10']);
  assert.equal(selection.all, null);
});
