// Tests for the keys the compact view follows in an agent's terminal (src/Termilly.Desktop/wwwroot/js/compacttyped.js):
// what they spell since the last Enter, and when the screen's text is used instead.
// Run with: node --test tests/js/compacttyped.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followKeys, exactText, forgetDraft, addToDraft } from '../../src/Termilly.Desktop/wwwroot/js/compacttyped.js';

/** What xterm sends the console as its pane loses the focus (focus reporting on). */
const FOCUS_OUT = '\x1b[O';

/** A terminal that types what it's given, as keys pressed in it; its clock says what `at` holds. */
function keyed() {
  /** @type {(data: string) => void} */
  let listener = () => {};
  const at = { now: 0 };
  const keys = followKeys({ onData: (/** @type {(data: string) => void} */ fn) => { listener = fn; return { dispose() {} }; } }, () => at.now, data => data === FOCUS_OUT);
  /** @param {string[]} pressed */
  const press = (...pressed) => pressed.forEach(data => listener(data));
  return { keys, press, at };
}

test('keys spell the draft: letters, a new line, a backspace and a paste with its line ends', () => {
  const { keys, press } = keyed();
  press('f', 'i', 'x', '\x1b\r', 'a', 'b', '\x7f', '\x1b[200~one\r\ntwo\x1b[201~', ' ');
  assert.equal(keys.draft, 'fix\naone\ntwo ');
});

test('Enter sends the draft: it empties and says when', () => {
  const { keys, press, at } = keyed();
  press('h', 'i');
  at.now = 42;
  press('\r');
  assert.equal(keys.draft, '');
  assert.equal(keys.enteredAt, 42);
});

test('an arrow, Esc or Tab makes the draft unknown until the next Enter', () => {
  for (const key of ['\x1b[D', '\x1b', '\t']) {
    const { keys, press } = keyed();
    press('a', key, 'b');
    assert.equal(keys.draft, null, JSON.stringify(key));
    press('\r', 'c');
    assert.equal(keys.draft, 'c');
  }
});

test("the keys' text is taken only where the screen shows the same but for whitespace", () => {
  const { keys, press } = keyed();
  press('a', 'b', '\n', 'c');
  assert.equal(exactText(keys, 'ab c'), 'ab\nc');
  assert.equal(exactText(keys, 'ab cd'), 'ab cd');
  assert.equal(exactText(keys, 'a b c'), 'a b c', 'a space the keys never typed');
  forgetDraft(keys);
  assert.equal(exactText(keys, 'ab c'), 'ab c');
  assert.equal(exactText(undefined, 'x'), 'x');
});

test("xterm's answers to the console (focus out) aren't typing", () => {
  const { keys, press } = keyed();
  press('o', 'k', FOCUS_OUT);
  assert.equal(keys.draft, 'ok');
});

test('Backspace takes a whole character, an emoji too', () => {
  const { keys, press } = keyed();
  press('a', '😀', '\x7f');
  assert.equal(keys.draft, 'a');
});

test('a space the screen shows at the start, which the keys never typed, is no match', () => {
  const { keys, press } = keyed();
  press('a', 'b', 'c');
  assert.equal(exactText(keys, ' abc'), ' abc');
});

test("a paste the agent folds into [Pasted text #N +M lines] on screen is the keys' whole text", () => {
  const { keys, press } = keyed();
  press('s', 'e', 'e', ' ', '\x1b[200~one\r\ntwo\r\nthree\x1b[201~', ' ', 'x', ' ', '\x1b[200~long\x1b[201~');
  assert.equal(exactText(keys, 'see [Pasted text #4 +2 lines] x [Pasted text #5]'), 'see one\ntwo\nthree x long');
  assert.equal(exactText(keys, 'saw [Pasted text #4 +2 lines] x [Pasted text #5]'), 'saw [Pasted text #4 +2 lines] x [Pasted text #5]', 'other words around it');
});

test('a Backspace into a paste makes the draft unknown (the agent may take the whole fold); after it, letters go as ever', () => {
  const { keys, press } = keyed();
  press('\x1b[200~one\r\ntwo\x1b[201~', 'a', '\x7f');
  assert.equal(keys.draft, 'one\ntwo');
  press('\x7f');
  assert.equal(keys.draft, null);
  press('\r', '\x1b[200~x\x1b[201~');
  forgetDraft(keys);
  press('b', '\x7f');
  assert.equal(keys.draft, '', 'a forgotten paste is no longer in the way');
});

test('a fold on screen stands only for a paste the keys typed', () => {
  const { keys, press } = keyed();
  press('a', 'b');
  assert.equal(exactText(keys, '[Pasted text #1]'), '[Pasted text #1]');
  press('\x1b[200~c\x1b[201~');
  assert.equal(exactText(keys, '[Pasted text #1] [Pasted text #2]'), '[Pasted text #1] [Pasted text #2]', 'two folds, one paste');
  assert.equal(exactText(keys, 'ab[Pasted text #2]'), 'abc');
  assert.equal(exactText(keys, '[Pasted text #2]c'), '[Pasted text #2]c', 'a fold where typed keys are, not the paste');
});

test('a fold covers its paste whole, a paste of spaces at the end too', () => {
  const { keys, press } = keyed();
  press('a', 'b', '\x1b[200~c\r\nd\x1b[201~', 'e');
  assert.equal(exactText(keys, 'a[Pasted text #1 +1 lines]e'), 'a[Pasted text #1 +1 lines]e', 'the fold takes a typed letter');
  assert.equal(exactText(keys, 'ab[Pasted text #1 +1 lines]e'), 'abc\nde');
  press('\r', 'x', '\x1b[200~ \r\n \x1b[201~');
  assert.equal(exactText(keys, 'x[Pasted text #2 +1 lines]'), 'x \n ');
});

test('text the view puts back is a paste: a Backspace into it makes the draft unknown', () => {
  const { keys, press } = keyed();
  addToDraft(keys, 'one\ntwo');
  assert.equal(exactText(keys, '[Pasted text #1 +1 lines]'), 'one\ntwo');
  press('\x7f');
  assert.equal(keys.draft, null);
});

test('a Backspace on an empty draft with no paste keeps it known', () => {
  const { keys, press } = keyed();
  press('\x7f', 'a');
  assert.equal(keys.draft, 'a');
});

test('one line the view puts back goes in as keys, not a paste: no fold stands for it', () => {
  const { keys } = keyed();
  addToDraft(keys, 'one line');
  assert.equal(exactText(keys, '[Pasted text #1]'), '[Pasted text #1]');
  assert.equal(exactText(keys, 'one line'), 'one line');
});

test('many folds that almost match are turned down at once', () => {
  const { keys, press } = keyed();
  press(...'a '.repeat(4000), ...Array(30).fill('\x1b[200~p\x1b[201~'));
  const screen = `${'[Pasted text #1] '.repeat(30)}b`;
  const started = performance.now();
  assert.equal(exactText(keys, screen), screen);
  assert.ok(performance.now() - started < 50);
});

test('text the view puts in an empty input line is the draft; added to another, the draft is unknown', () => {
  const { keys, press } = keyed();
  addToDraft(keys, 'from the box');
  assert.equal(keys.draft, 'from the box');
  press('!');
  assert.equal(keys.draft, 'from the box!');
  addToDraft(keys, 'more');
  assert.equal(keys.draft, null);
});
