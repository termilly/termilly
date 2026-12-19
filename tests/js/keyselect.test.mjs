// Tests for keyboard selection (src/Termilly.Desktop/wwwroot/js/keyselect.js): which keys select, and where a step goes.
// Run with: node --test tests/js/keyselect.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectStep, moveSelectionEnd, isCmdA } from '../../src/Termilly.Desktop/wwwroot/js/keyselect.js';

const key = (name, mods = {}) => ({ key: name, ctrlKey: false, shiftKey: false, altKey: false, ...mods });
/** A buffer of `text`, one character per cell; '_' stands for the second half of a wide character. */
const cells = text => pos => (text[pos] === '_' ? null : text[pos] === ' ' ? '' : text[pos] ?? '');

test('Shift+arrows select by character, Ctrl+Shift+arrows by word', () => {
  assert.deepEqual(selectStep(key('ArrowLeft', { shiftKey: true })), { dir: -1, word: false });
  assert.deepEqual(selectStep(key('ArrowRight', { shiftKey: true, ctrlKey: true })), { dir: 1, word: true });
});

test('Arrows without Shift, Alt+Shift and other keys stay the shell\'s', () => {
  assert.equal(selectStep(key('ArrowLeft')), null);
  assert.equal(selectStep(key('ArrowLeft', { ctrlKey: true })), null);
  assert.equal(selectStep(key('ArrowRight', { shiftKey: true, altKey: true })), null);
  assert.equal(selectStep(key('ArrowUp', { shiftKey: true })), null);
});

test('On macOS Option+Shift+arrows select a word and Cmd+Shift+arrows to the line\'s start or end; elsewhere they don\'t', () => {
  assert.deepEqual(selectStep(key('ArrowLeft', { shiftKey: true, altKey: true }), true), { dir: -1, word: true });
  assert.deepEqual(selectStep(key('ArrowRight', { shiftKey: true, metaKey: true }), true), { dir: 1, word: false, line: true });
  assert.deepEqual(selectStep(key('ArrowRight', { shiftKey: true, ctrlKey: true }), true), { dir: 1, word: true }, 'Ctrl+Shift still works');
  assert.equal(selectStep(key('ArrowLeft', { shiftKey: true, metaKey: true })), null);
  assert.equal(selectStep(key('ArrowLeft', { shiftKey: true, altKey: true, metaKey: true }), true), null);
});

test('A line step goes to the row\'s start, or to the end of its last character', () => {
  // Two rows of 6 cells: "ab cd " and "ef    ".
  const text = 'ab cd ef    ';
  assert.equal(moveSelectionEnd(4, { dir: -1, word: false, line: true }, cells(text), 12, undefined, 6), 0);
  assert.equal(moveSelectionEnd(1, { dir: 1, word: false, line: true }, cells(text), 12, undefined, 6), 5);
  assert.equal(moveSelectionEnd(7, { dir: 1, word: false, line: true }, cells(text), 12, undefined, 6), 8);
  assert.equal(moveSelectionEnd(6, { dir: -1, word: false, line: true }, cells(text), 12, undefined, 6), 0, 'an end just past a row is on that row');
  assert.equal(moveSelectionEnd(10, { dir: 1, word: false, line: true }, cells(text), 12, undefined, 6), 10, 'already past the text: it stays');
});

test('Cmd+A alone is Select All in the menu bar', () => {
  assert.ok(isCmdA(key('a', { metaKey: true })));
  assert.ok(isCmdA(key('A', { metaKey: true })), 'with Caps Lock on');
  for (const mods of [{}, { ctrlKey: true }, { metaKey: true, shiftKey: true }, { metaKey: true, altKey: true }, { metaKey: true, ctrlKey: true }]) assert.ok(!isCmdA(key('a', mods)));
  assert.ok(!isCmdA(key('c', { metaKey: true })));
});

test('A character step moves one cell and stops at the buffer\'s ends', () => {
  const text = 'abc';
  assert.equal(moveSelectionEnd(1, { dir: 1, word: false }, cells(text), 3), 2);
  assert.equal(moveSelectionEnd(0, { dir: -1, word: false }, cells(text), 3), 0);
  assert.equal(moveSelectionEnd(3, { dir: 1, word: false }, cells(text), 3), 3);
});

test('A wide character is one character step', () => {
  const text = 'aW_b';
  assert.equal(moveSelectionEnd(1, { dir: 1, word: false }, cells(text), 4), 3);
  assert.equal(moveSelectionEnd(3, { dir: -1, word: false }, cells(text), 4), 1);
});

test('A word step right goes to the next word\'s start, left to the word\'s start', () => {
  const text = 'git commit -m "fix"';
  assert.equal(moveSelectionEnd(0, { dir: 1, word: true }, cells(text), text.length), 4);
  assert.equal(moveSelectionEnd(5, { dir: 1, word: true }, cells(text), text.length), 11);
  assert.equal(moveSelectionEnd(10, { dir: -1, word: true }, cells(text), text.length), 4);
  assert.equal(moveSelectionEnd(4, { dir: -1, word: true }, cells(text), text.length), 0);
  assert.equal(moveSelectionEnd(text.length, { dir: -1, word: true }, cells(text), text.length), 15);
});
