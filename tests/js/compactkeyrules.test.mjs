import test from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { BOX_KEY, typedKey, roomAbove } = await import(`${js}/compactkeyrules.js`);

test('the / button starts a command in an empty box only', () => {
  assert.deepEqual(typedKey('', 0, BOX_KEY.command), { text: '/', caret: 1 });
  assert.deepEqual(typedKey('  ', 2, BOX_KEY.command), { text: '/', caret: 1 });
  assert.equal(typedKey('fix it', 6, BOX_KEY.command), null);
});

test('the @ button types an @ at the caret, after a space when it would touch a word', () => {
  assert.deepEqual(typedKey('', 0, BOX_KEY.file), { text: '@', caret: 1 });
  assert.deepEqual(typedKey('look at', 7, BOX_KEY.file), { text: 'look at @', caret: 9 });
  assert.deepEqual(typedKey('look at ', 8, BOX_KEY.file), { text: 'look at @', caret: 9 });
  assert.deepEqual(typedKey('look at now', 8, BOX_KEY.file), { text: 'look at @now', caret: 9 });
  assert.deepEqual(typedKey('one\n', 4, BOX_KEY.file), { text: 'one\n@', caret: 5 });
});

test('a menu over a button gets the room between the window\'s edge and the button', () => {
  assert.equal(roomAbove(300.6, 8, 6), 286);
  assert.equal(roomAbove(10, 8, 6), 0);
});
