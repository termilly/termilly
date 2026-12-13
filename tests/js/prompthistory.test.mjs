// Tests for Up and Down in the Chat view's prompt box: the earlier prompts, as the agent's own input line has them
// (src/Termilly.Desktop/wwwroot/js/prompthistory.js).
// Run with: node --test tests/js/prompthistory.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { promptHistory } = await import('../../src/Termilly.Desktop/wwwroot/js/prompthistory.js');

const SENT = ['first', 'second\nwith a second line', 'third'];
/** The box as it is: its text and where the caret is (at the end unless given). */
const box = (value, caret = value.length) => ({ value, caret });

test('Up in an empty box shows the newest prompt, then older ones, and stops at the oldest', () => {
  const h = promptHistory();
  assert.equal(h.up(box(''), SENT), 'third');
  assert.equal(h.up(box('third'), SENT), 'second\nwith a second line');
  assert.equal(h.up(box('second\nwith a second line', 0), SENT), 'first');
  assert.equal(h.up(box('first', 0), SENT), null);
});

test('Down goes back to newer ones, and past the newest to the empty box', () => {
  const h = promptHistory();
  h.up(box(''), SENT);
  h.up(box('third'), SENT);
  assert.equal(h.down(box('second\nwith a second line'), SENT), 'third');
  assert.equal(h.down(box('third'), SENT), '');
  assert.equal(h.down(box(''), SENT), null);
});

test('Down without going up first is left to the box', () => {
  assert.equal(promptHistory().down(box(''), SENT), null);
});

test('words typed in the box are not replaced: Up and Down move in them', () => {
  const h = promptHistory();
  assert.equal(h.up(box('a draft'), SENT), null);
});

test('a prompt shown and then changed is the user\'s words: Up moves in them', () => {
  const h = promptHistory();
  h.up(box(''), SENT);
  assert.equal(h.up(box('third, changed'), SENT), null);
  assert.equal(h.up(box(''), SENT), 'third', 'emptied, it starts from the newest again');
});

test('in a prompt of several lines Up goes up its lines first, Down down them', () => {
  const h = promptHistory();
  h.up(box(''), SENT);
  const two = 'second\nwith a second line';
  assert.equal(h.up(box('third'), SENT), two);
  assert.equal(h.up(box(two), SENT), null, 'the caret at its end is on its last line');
  assert.equal(h.up(box(two, 3), SENT), 'first', 'on its first line');
  h.down(box('first'), SENT);
  assert.equal(h.down(box(two, 3), SENT), null, 'on its first line Down moves down it');
  assert.equal(h.down(box(two), SENT), 'third');
});

test('the same prompt sent twice in a row is shown once', () => {
  const h = promptHistory();
  assert.equal(h.up(box(''), ['a', 'b', 'b']), 'b');
  assert.equal(h.up(box('b'), ['a', 'b', 'b']), 'a');
});

test('no prompts yet: Up is left to the box', () => {
  assert.equal(promptHistory().up(box(''), []), null);
});

test('words typed into the box end the walk, even the same words as the prompt shown', () => {
  const h = promptHistory();
  h.up(box(''), SENT);
  h.typed();
  assert.equal(h.down(box('third'), SENT), null);
  assert.equal(h.up(box('third'), SENT), null);
});

test('the prompts changing meanwhile (another session) start the walk again from the newest', () => {
  const h = promptHistory();
  h.up(box(''), SENT);
  h.up(box('third'), SENT);
  const other = ['another session'];
  assert.equal(h.up(box('second\nwith a second line', 0), other), null, 'the box shows a prompt of the other list: the words are the user\'s');
  assert.equal(h.up(box(''), other), 'another session');
});
