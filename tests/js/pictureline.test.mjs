// Tests for the pictures in an agent's input line (src/Termilly.Desktop/wwwroot/js/pictureline.js): read as the screen
// shows them, and the keys that move about them, each picture one step for the agent's caret.
// Run with: node --test tests/js/pictureline.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { numberedPictures, wirePictureNames, lineWithPictures, picturesOf, onlyPictures, wordsOf, takenWords, clearWordsKeys, removeKeys, sendParts, withoutPicture, KEYS } =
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

test('clearing the words: from the start, Right over each picture, Right and Backspace over the rest, then to the end', () => {
  // The screen trims the spaces at the line's end (Codex's after its last picture): counted from the start, they're
  // left as they are, never a picture deleted for them.
  assert.equal(clearWordsKeys('[Image #1]ab'), times(L, 5) + R + R + B + R + B + times(R, 3));
  assert.equal(clearWordsKeys('x[Image #3] y'), times(L, 6) + R + B + R + R + B + R + B + times(R, 3));
  // A long paste folded into one mark can't be counted: nothing is deleted.
  assert.equal(clearWordsKeys('[Image #1][Pasted text #1 +40 lines]'), null);
});

test('removing one picture: to the start, Right past it, Backspace; a picture not in the line, none', () => {
  // Codex's "[Image #1] " read off the screen loses its space: the picture is still the first step.
  assert.equal(removeKeys('[Image #1]', 1), times(L, 3) + R + B);
  assert.equal(removeKeys('[Image #1] [Image #2]', 2), times(L, 5) + times(R, 3) + B);
  assert.equal(removeKeys('[Image #1]', 7), null);
});

test('sending: text with no marks goes after the pictures; marks put the words around the pictures they name', () => {
  assert.deepEqual(sendParts('[Image #1][Image #2]', 'What is this?'), [{ keys: times(R, 4) }, { text: ' What is this?' }]);
  assert.deepEqual(sendParts('[Image #1][Image #2]', 'compare [Image #1] with [Image #2] please'), [
    { keys: times(L, 4) }, { text: 'compare ' }, { keys: R }, { text: ' with ' }, { keys: R }, { keys: times(R, 2) }, { text: ' please' },
  ]);
  // A picture with no mark stays before the words that follow it.
  assert.deepEqual(sendParts('[Image #1][Image #2]', 'see [Image #2]'), [
    { keys: times(L, 4) }, { keys: R }, { text: ' see ' }, { keys: R }, { keys: times(R, 2) },
  ]);
  // Marks out of the line's order, or for a picture that isn't there: the text goes after the pictures as it is.
  assert.deepEqual(sendParts('[Image #1][Image #2]', '[Image #2] then [Image #1]'), [{ keys: times(R, 4) }, { text: ' [Image #2] then [Image #1]' }]);
  assert.deepEqual(sendParts('[Image #1]', ''), [{ keys: times(R, 3) }]);
});

test('a removed picture leaves the text with its mark, and Codex\'s later pictures one number down', () => {
  assert.equal(withoutPicture('compare [Image #1] with [Image #2]', 1, false), 'compare with [Image #2]');
  assert.equal(withoutPicture('compare [Image #1] with [Image #2]', 1, true), 'compare with [Image #1]');
  assert.equal(withoutPicture('see [Image #3]', 2, true), 'see [Image #2]');
  assert.equal(withoutPicture('plain words', 1, true), 'plain words');
});

test('the words taken from a line come with the keys that clear them; pictures alone, or a folded paste, give none', () => {
  assert.deepEqual(takenWords('[Image #1]ab'), { text: 'ab', clear: times(L, 5) + R + R + B + R + B + times(R, 3) });
  assert.equal(takenWords('[Image #1] '), null);
  assert.equal(takenWords('[Image #1] [Pasted text #2 +9 lines]'), null);
});

test('on a line whose steps are guessed (wrapped), marks are left as text and the words go after the pictures', () => {
  assert.deepEqual(sendParts('[Image #1]', 'see [Image #1]', false), [{ keys: times(R, 3) }, { text: ' see [Image #1]' }]);
});

test('words after a picture get a space before them, unless the agent put one there (Codex) or they start with one', () => {
  assert.deepEqual(sendParts('[Image #3]', 'why'), [{ keys: times(R, 3) }, { text: ' why' }]);
  assert.deepEqual(sendParts('[Image #3]', 'why', true, true), [{ keys: times(R, 3) }, { text: 'why' }]);
  assert.deepEqual(sendParts('[Image #3]', ' why'), [{ keys: times(R, 3) }, { text: ' why' }]);
  assert.deepEqual(sendParts('see [Image #3]', 'why'), [{ keys: times(R, 7) }, { text: ' why' }]);
  assert.deepEqual(sendParts('[Image #1]', 'compare [Image #1]with'), [
    { keys: times(L, 3) }, { text: 'compare ' }, { keys: R }, { keys: times(R, 2) }, { text: ' with' },
  ]);
});

test('Copilot names its pictures by file: they are numbered by their place, and a removed one moves the later ones down', () => {
  const line = numberedPictures('[image: copilot-image-9bf015.png]what is [image: shot.png] and [image: shot.png (2)]');
  assert.equal(line, '[Image #1]what is [Image #2] and [Image #3]');
  assert.equal(numberedPictures('[image: \ncopilot-image-9bf015.png] hi'), '[Image #1] hi', 'broken by a narrow terminal');
  assert.equal(numberedPictures('[Image #4] see [image: of a cat] [file: notes.pdf]'), '[Image #4] see [image: of a cat] [file: notes.pdf]');
});

test('only the line of an agent that names its pictures by file is numbered: in another’s the words are the user’s', () => {
  const [copilot, claude] = [{}, {}];
  let runs = true;
  wirePictureNames(copilot, () => runs);
  assert.equal(lineWithPictures(copilot, '[image: a.png] hi'), '[Image #1] hi');
  assert.equal(lineWithPictures(claude, 'Explain [image: a.png]'), 'Explain [image: a.png]');
  runs = false;
  assert.equal(lineWithPictures(copilot, '[image: a.png] hi'), '[image: a.png] hi');
});
