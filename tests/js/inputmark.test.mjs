// Whether an agent's input line is up when a prompt typed into it is longer than a row (js/buffer.js inputRowStart):
// the cursor is then on a later row of it, wrapped by the terminal or by the agent itself.
// Run with: node --test tests/js/inputmark.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
const { inputRowStart } = await import('../../src/Termilly.Desktop/wwwroot/js/buffer.js');

/** A terminal's buffer showing these rows (wrapped: the row runs on from the one above), its cursor on a row. */
const bufferOf = (rows, cursorY, wrapped = []) => ({
  baseY: 0, cursorY, getLine: y => (y < rows.length ? { translateToString: () => rows[y], isWrapped: wrapped.includes(y) } : undefined),
});

test('a prompt on one row: that row', () => {
  assert.equal(inputRowStart(bufferOf(['• Ran tests', '', '› fix it'], 2)), '› fix it');
});

test('a prompt the terminal wrapped: the row it starts on', () => {
  assert.equal(inputRowStart(bufferOf(['', '› Add a readme Commit when you', 'finish. Run the tests', 'first.'], 3, [2, 3])), '› Add a readme Commit when you');
});

test('a prompt the agent wrapped with an indent: the row it starts on', () => {
  assert.equal(inputRowStart(bufferOf(['', '› Add a readme Commit when you', '  finish. Run the tests first.'], 2)), '› Add a readme Commit when you');
});

test('an earlier answer above a blank row is not taken for the input', () => {
  assert.equal(inputRowStart(bufferOf(['› asked before', '', '  working'], 2)), '  working');
});
