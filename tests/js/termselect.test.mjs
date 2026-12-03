// Tests for Select all in a terminal (src/Termilly.Desktop/wwwroot/js/termselect.js) on the bundled xterm.js, and its
// keys in the keymap (keymap.js): Ctrl+Shift+A selects, the notification center moved to Ctrl+Alt+A.
// Run with: node --test tests/js/termselect.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectVisible } from '../../src/Termilly.Desktop/wwwroot/js/termselect.js';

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
 */
function selectedLines(term) {
  /** @type {string[]} */
  const lines = [];
  term.selectLines = (/** @type {number} */ start, /** @type {number} */ end) => {
    for (let row = start; row <= end; row++) lines.push(term.buffer.active.getLine(row).translateToString(true));
  };
  assert.equal(selectVisible(term), true);
  return lines;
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
