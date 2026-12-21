// Whether an agent's input line is up when a prompt typed into it is longer than a row (js/buffer.js inputRowStart):
// the cursor is then on a later row of it, wrapped by the terminal or by the agent itself.
// Run with: node --test tests/js/inputmark.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
const { inputRowStart, showsInputMark, showsPromptBox } = await import('../../src/Termilly.Desktop/wwwroot/js/buffer.js');

/** A terminal's buffer showing these rows (wrapped: the row runs on from the one above), its cursor on a row. */
const bufferOf = (rows, cursorY, wrapped = []) => ({
  baseY: 0, cursorY, getLine: y => (y < rows.length ? { translateToString: () => rows[y], isWrapped: wrapped.includes(y) } : undefined),
});

test('a prompt on one row: that row', () => {
  assert.equal(inputRowStart(bufferOf(['• Ran tests', '', '› fix it'], 2), '›'), '› fix it');
});

test('a prompt the terminal wrapped: the row it starts on', () => {
  assert.equal(inputRowStart(bufferOf(['', '› Add a readme Commit when you', 'finish. Run the tests', 'first.'], 3, [2, 3]), '›'), '› Add a readme Commit when you');
});

test('a prompt the agent wrapped with an indent: the row it starts on', () => {
  assert.equal(inputRowStart(bufferOf(['', '› Add a readme Commit when you', '  finish. Run the tests first.'], 2), '›'), '› Add a readme Commit when you');
});

test('an earlier answer above a blank row is not taken for the input', () => {
  assert.equal(inputRowStart(bufferOf(['› asked before', '', '  working'], 2), '›'), '  working');
});

test('an indented input line under a row of other text is the input itself', () => {
  assert.equal(inputRowStart(bufferOf(['─── status', '  › fix it'], 1), '›'), '  › fix it');
});

test('a prompt of many rows is followed back to its first, however long', () => {
  const rows = ['', '› start', ...Array.from({ length: 60 }, () => 'more of the long prompt')];
  assert.equal(inputRowStart(bufferOf(rows, rows.length - 1, rows.map((_, i) => i).slice(2)), '›'), '› start');
});

test('the input line is up once the cursor row starts with the mark; an agent with no mark always has it', () => {
  // Copilot resuming: its banner and the session loading, then its input line.
  assert.equal(showsInputMark(bufferOf(['GitHub Copilot v1.0.128', '', '● Loading session'], 2), '❯'), false);
  assert.equal(showsInputMark(bufferOf(['GitHub Copilot v1.0.128', '', '❯ '], 2), '❯'), true);
  assert.equal(showsInputMark(bufferOf(['anything'], 0), null), true);
});

/** A screen of these rows, `rows` tall, scrolled to its end. @param {string[]} lines @param {number} rows */
const screenOf = (lines, rows = lines.length) => ({
  baseY: lines.length - rows, cursorY: 0, length: lines.length,
  getLine: y => (y < lines.length ? { translateToString: () => lines[y], isWrapped: false } : undefined),
});
const RULE = '─'.repeat(40);

test('Claude Code\'s prompt box is up: its ❯ row under a rule, near the screen\'s bottom', () => {
  assert.equal(showsPromptBox(screenOf(['● Done.', '', RULE, '❯ ', RULE, '  ⏵⏵ auto mode on'], 6), '❯'), true);
  assert.equal(showsPromptBox(screenOf(['● Done.', '', RULE, '❯ fix the', '  login page', RULE, '  ? for shortcuts'], 7), '❯'), true);
  // Any of its marks: Claude Code draws a plain > on Windows.
  assert.equal(showsPromptBox(screenOf(['● Done.', '', RULE, '>', RULE, '  ? for shortcuts'], 6), '❯>'), true);
});

test('no prompt box: still loading, a ❯ in the conversation above, or no mark asked for', () => {
  assert.equal(showsPromptBox(screenOf(['Resuming…', '', ''], 3), '❯'), false);
  assert.equal(showsPromptBox(screenOf(['❯ an old prompt', '● Its reply', ...Array(12).fill('text')], 14), '❯'), false);
  assert.equal(showsPromptBox(screenOf([RULE, '❯ ', RULE], 3), null), false);
});
