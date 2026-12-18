import test from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { wordStep, wordEdge, wordMove } = await import(`${js}/wordkeys.js`);

const key = (key, held = {}) => ({ key, ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, ...held });

test('Ctrl+Left and Ctrl+Right are word steps, with Shift selecting', () => {
  assert.deepEqual(wordStep(key('ArrowLeft')), { dir: -1, select: false });
  assert.deepEqual(wordStep(key('ArrowRight', { shiftKey: true })), { dir: 1, select: true });
  assert.equal(wordStep(key('ArrowRight', { ctrlKey: false })), null);
  assert.equal(wordStep(key('ArrowRight', { altKey: true })), null);
  assert.equal(wordStep(key('ArrowRight', { metaKey: true })), null);
  assert.equal(wordStep(key('ArrowUp')), null);
});

test('right goes to the next word\'s start, left to the start of the word', () => {
  const text = 'fix the  bug';
  assert.equal(wordEdge(text, 0, 1), 4);
  assert.equal(wordEdge(text, 5, 1), 9);
  assert.equal(wordEdge(text, 9, 1), 12);
  assert.equal(wordEdge(text, 12, 1), 12);
  assert.equal(wordEdge(text, 12, -1), 9);
  assert.equal(wordEdge(text, 9, -1), 4);
  assert.equal(wordEdge(text, 6, -1), 4);
  assert.equal(wordEdge(text, 0, -1), 0);
});

test('punctuation is a word of its own, and a line break is space', () => {
  assert.equal(wordEdge('src/main.js', 0, 1), 3);
  assert.equal(wordEdge('src/main.js', 3, 1), 4);
  assert.equal(wordEdge('src/main.js', 11, -1), 9);
  assert.equal(wordEdge('one\ntwo', 0, 1), 4);
  assert.equal(wordEdge('one\ntwo', 4, -1), 0);
});

test('a character of two code units is one', () => {
  assert.equal(wordEdge('a 😀😀 b', 2, 1), 7);
  assert.equal(wordEdge('a 😀😀 b', 6, -1), 2);
});

test('without Shift the caret moves from the selection\'s moving end', () => {
  assert.deepEqual(wordMove('fix the bug', { start: 0, end: 0, direction: 'none' }, { dir: 1, select: false }), { start: 4, end: 4, direction: 'forward' });
  assert.deepEqual(wordMove('fix the bug', { start: 4, end: 7, direction: 'forward' }, { dir: 1, select: false }), { start: 8, end: 8, direction: 'forward' });
});

test('with Shift the selection grows and shrinks from its fixed end', () => {
  const text = 'fix the bug';
  const right = { dir: 1, select: true };
  const left = { dir: -1, select: true };
  const one = wordMove(text, { start: 4, end: 4, direction: 'none' }, right);
  assert.deepEqual(one, { start: 4, end: 8, direction: 'forward' });
  assert.deepEqual(wordMove(text, one, right), { start: 4, end: 11, direction: 'forward' });
  assert.deepEqual(wordMove(text, one, left), { start: 4, end: 4, direction: 'forward' });
  const back = wordMove(text, { start: 4, end: 4, direction: 'none' }, left);
  assert.deepEqual(back, { start: 0, end: 4, direction: 'backward' });
  assert.deepEqual(wordMove(text, back, right), { start: 4, end: 4, direction: 'forward' });
});
