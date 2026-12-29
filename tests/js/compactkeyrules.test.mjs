import test from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { BOX_KEY, typedKey, roomAbove, mention, withMentions, asksWorktree } = await import(`${js}/compactkeyrules.js`);

test('Ctrl+Enter asks for a new worktree; Enter, Shift+Enter and AltGr+Enter don\'t', () => {
  const key = { key: 'Enter', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false };
  assert.equal(asksWorktree(key), true);
  for (const other of [{ ctrlKey: false }, { shiftKey: true }, { altKey: true }, { metaKey: true }, { key: 'a' }]) assert.equal(asksWorktree({ ...key, ...other }), false);
});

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

test('a picked file is named from the agent\'s folder when it is in it, else by its whole path', () => {
  assert.equal(mention('D:\\work\\app\\src\\main.js', 'D:\\work\\app'), '@src/main.js');
  assert.equal(mention('d:\\Work\\App\\readme.md', 'D:\\work\\app\\'), '@readme.md');
  assert.equal(mention('/home/me/app/src/a.c', '/home/me/app'), '@src/a.c');
  assert.equal(mention('/home/me/application/a.c', '/home/me/app'), '@/home/me/application/a.c');
  assert.equal(mention('C:\\other\\notes.txt', null), '@C:/other/notes.txt');
});

test('picked files go in at the caret, a space after each', () => {
  assert.deepEqual(withMentions('', 0, ['@a.js']), { text: '@a.js ', caret: 6 });
  assert.deepEqual(withMentions('see', 3, ['@a.js', '@b.js']), { text: 'see @a.js @b.js ', caret: 16 });
  assert.deepEqual(withMentions('see  end', 4, ['@a.js']), { text: 'see @a.js  end', caret: 10 });
});
