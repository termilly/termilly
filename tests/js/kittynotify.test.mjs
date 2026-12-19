// Tests for kitty's notification sequence (OSC 99, js/kittynotify.js): only a notification's text is news. A program
// asking what the terminal can show (OpenCode does at every start) gets its answer and alerts nobody.
// Run with: node --test tests/js/kittynotify.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { kittyReader, kittyQueryReply, NOTICE } = await import('../../src/Termilly.Desktop/wwwroot/js/kittynotify.js');

/** A terminal's reader, as each terminal has its own. */
const read = data => kittyReader()(data);

test('OpenCode asking what the terminal can show is a question, not news', () => {
  assert.deepEqual(read('i=opentui-notifications:p=?;'), { kind: NOTICE.query, id: 'opentui-notifications' });
});

test('a question is answered with the kinds Termilly shows, under its id', () => {
  assert.equal(kittyQueryReply('opentui-notifications'), '\x1b]99;i=opentui-notifications:p=?;p=title,body:o=always\x1b\\');
});

test('an id with characters the protocol does not allow is left out of the answer', () => {
  assert.equal(kittyQueryReply('a;b\x1b'), '\x1b]99;p=?;p=title,body:o=always\x1b\\');
});

test('a plain notification is its text', () => {
  assert.deepEqual(read(';Build done'), { kind: NOTICE.text, text: 'Build done' });
  assert.deepEqual(read('Build done'), { kind: NOTICE.text, text: 'Build done' });
});

test('a title or body in base64 is decoded', () => {
  assert.deepEqual(read(`i=1:p=body:e=1;${btoa('Tests failed')}`), { kind: NOTICE.text, text: 'Tests failed' });
});

test('a notification in parts is told once, with all its text', () => {
  const reader = kittyReader();
  assert.equal(reader('i=1:d=0;Build'), null);
  assert.equal(reader(`i=1:d=0:p=body:e=1;${btoa('finished')}`), null);
  assert.deepEqual(reader('i=1:p=buttons;Open'), { kind: NOTICE.text, text: 'Build: finished' });
  assert.equal(reader('i=1:p=buttons;Open'), null);
});

test('parts of two notifications stay apart, and parts without an id belong together', () => {
  const reader = kittyReader();
  assert.equal(reader('i=a:d=0;One'), null);
  assert.equal(reader('d=0;Two'), null);
  assert.deepEqual(reader('i=a:p=body;done'), { kind: NOTICE.text, text: 'One: done' });
  assert.deepEqual(reader('p=body;more'), { kind: NOTICE.text, text: 'Two: more' });
});

test('base64 split anywhere is decoded once all its parts are in', () => {
  const reader = kittyReader();
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode('Tests passed ✓')));
  assert.equal(reader(`i=1:d=0:e=1;${encoded.slice(0, 5)}`), null);
  assert.deepEqual(reader(`i=1:e=1;${encoded.slice(5)}`), { kind: NOTICE.text, text: 'Tests passed ✓' });
});

test('base64 parts encoded each on their own are decoded too', () => {
  const reader = kittyReader();
  assert.equal(reader('i=1:d=0:e=1;QQ=='), null);
  assert.deepEqual(reader('i=1:e=1;Qg=='), { kind: NOTICE.text, text: 'AB' });
});

test('an empty last part keeps the base64 of the parts before it', () => {
  const reader = kittyReader();
  assert.equal(reader('i=1:d=0:e=1;SGk='), null);
  assert.deepEqual(reader('i=1;'), { kind: NOTICE.text, text: 'Hi' });
});

test('base64 that is not base64 is no text', () => {
  assert.equal(read('i=1:e=1;not*base64'), null);
});

test('parts of the same kind join up', () => {
  const reader = kittyReader();
  assert.equal(reader('i=1:d=0;Build '), null);
  assert.deepEqual(reader('i=1;done'), { kind: NOTICE.text, text: 'Build done' });
});

test('only a few unfinished notifications are held at once', () => {
  const reader = kittyReader();
  for (let i = 0; i < 100; i++) reader(`i=n${i}:d=0;Title ${i}`);
  assert.deepEqual(reader('i=n0:p=body;old'), { kind: NOTICE.text, text: 'old' }, 'its title was let go');
  assert.deepEqual(reader('i=n99:p=body;new'), { kind: NOTICE.text, text: 'Title 99: new' });
});

test('a notification of endless parts is held only up to a limit', () => {
  const reader = kittyReader();
  for (let i = 0; i < 1000; i++) reader(`i=1:d=0;${'x'.repeat(100)}`);
  assert.ok(reader('i=1;end').text.length <= 4096);
});

test('closing, icons, buttons and alive checks are not news', () => {
  for (const kind of ['close', 'icon', 'buttons', 'alive']) assert.equal(read(`i=1:p=${kind};x`), null, kind);
});

test('a notification with no text is not news', () => {
  assert.equal(read('i=1;'), null);
  assert.equal(read(''), null);
});
