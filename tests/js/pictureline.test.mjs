// Tests for the pictures in an agent's input line (src/Termilly.Desktop/wwwroot/js/pictureline.js): read as the screen
// shows them, and the keys that move about them, each picture one step for the agent's caret.
// Run with: node --test tests/js/pictureline.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { picturesOf, onlyPictures, wordsOf, takenWords, clearWordsKeys, removeKeys, sendParts, withoutPicture, KEYS } =
  await import('../../src/Termilly.Desktop/wwwroot/js/pictureline.js');

const { left: L, right: R, backspace: B } = KEYS;
const times = (key, n) => key.repeat(n);

test('the pictures in a line, in order; a line of only pictures (and the spaces Codex adds) is told apart', () => {
  assert.deepEqual(picturesOf('[Image #1][Image #2]compare [Image #14] with'), [1, 2, 14]);
  assert.deepEqual(picturesOf('no pictures here'), []);
  assert.equal(onlyPictures('[Image #1] [Image #2] '), true);
  assert.equal(onlyPictures('[Image #1]x'), false);
  assert.equal(onlyPictures(''), false);
});

test('the words of a line keep a picture between them as its mark; pictures before the words leave none', () => {
  assert.equal(wordsOf('[Image #1] [Image #2] Why is this cut off?'), 'Why is this cut off?');
  assert.equal(wordsOf('[Image #1]compare [Image #2] with [Image #3]'), 'compare [Image #2] with [Image #3]');
  assert.equal(wordsOf('[Image #1]'), '');
});

test('clearing the words: from the end, Left over each picture and Backspace over the rest, then back to the end', () => {
  // "[1]ab" is three steps: at the end, Backspace b and a, Left over the picture; then to the end again.
  assert.equal(clearWordsKeys('[Image #1]ab'), times(R, 5) + B + B + L + times(R, 3));
  assert.equal(clearWordsKeys('x[Image #3] y'), times(R, 6) + B + B + L + B + times(R, 3));
  // A long paste folded into one mark can't be counted: nothing is deleted.
  assert.equal(clearWordsKeys('[Image #1][Pasted text #1 +40 lines]'), null);
});

test('removing one picture: to the end, Left past the steps after it, Backspace; a picture not in the line, none', () => {
  assert.equal(removeKeys('[Image #1][Image #2] ', 1), times(R, 5) + times(L, 2) + B);
  assert.equal(removeKeys('[Image #1][Image #2] ', 2), times(R, 5) + L + B);
  assert.equal(removeKeys('[Image #1]', 7), null);
});

test('sending: text with no marks goes after the pictures; marks put the words around the pictures they name', () => {
  assert.deepEqual(sendParts('[Image #1][Image #2]', 'What is this?'), [{ keys: times(R, 4) }, { text: 'What is this?' }]);
  assert.deepEqual(sendParts('[Image #1][Image #2]', 'compare [Image #1] with [Image #2] please'), [
    { keys: times(L, 4) }, { text: 'compare ' }, { keys: R }, { text: ' with ' }, { keys: R }, { keys: times(R, 2) }, { text: ' please' },
  ]);
  // A picture with no mark stays before the words that follow it.
  assert.deepEqual(sendParts('[Image #1][Image #2]', 'see [Image #2]'), [
    { keys: times(L, 4) }, { keys: R }, { text: 'see ' }, { keys: R }, { keys: times(R, 2) },
  ]);
  // Marks out of the line's order, or for a picture that isn't there: the text goes after the pictures as it is.
  assert.deepEqual(sendParts('[Image #1][Image #2]', '[Image #2] then [Image #1]'), [{ keys: times(R, 4) }, { text: '[Image #2] then [Image #1]' }]);
  assert.deepEqual(sendParts('[Image #1]', ''), [{ keys: times(R, 3) }]);
});

test('a removed picture leaves the text with its mark, and Codex\'s later pictures one number down', () => {
  assert.equal(withoutPicture('compare [Image #1] with [Image #2]', 1, false), 'compare with [Image #2]');
  assert.equal(withoutPicture('compare [Image #1] with [Image #2]', 1, true), 'compare with [Image #1]');
  assert.equal(withoutPicture('see [Image #3]', 2, true), 'see [Image #2]');
  assert.equal(withoutPicture('plain words', 1, true), 'plain words');
});

test('the words taken from a line come with the keys that clear them; pictures alone, or a folded paste, give none', () => {
  assert.deepEqual(takenWords('[Image #1]ab'), { text: 'ab', clear: times(R, 5) + B + B + L + times(R, 3) });
  assert.equal(takenWords('[Image #1] '), null);
  assert.equal(takenWords('[Image #1] [Pasted text #2 +9 lines]'), null);
});
