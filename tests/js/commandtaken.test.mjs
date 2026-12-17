// Tests for what follows a command Termilly typed into an agent (src/Termilly.Desktop/wwwroot/js/commandtaken.js): the
// terminal stays out of sight until the agent took it, and its question about the command is answered once.
// Run with: node --test tests/js/commandtaken.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { takenStep, TAKEN } = await import('../../src/Termilly.Desktop/wwwroot/js/commandtaken.js');
const step = now => takenStep({ asks: true, key: null, pressed: false, taken: false, clear: false, ...now });

test('a command nothing is asked about is over as soon as the agent took it, as before', () => {
  assert.equal(step({ asks: false }), TAKEN.wait);
  assert.equal(step({ asks: false, taken: true, clear: true }), TAKEN.done);
  assert.equal(step({ asks: false, taken: true }), TAKEN.done);
});

test('its question gets the yes once, and the wait goes on while it still shows', () => {
  assert.equal(step({ key: '1', taken: true }), TAKEN.press);
  assert.equal(step({ key: '1', taken: true, pressed: true }), TAKEN.wait);
});

test('the input line cleared before the question is drawn, or the question half drawn, is not over yet', () => {
  assert.equal(step({ taken: true, clear: true }), TAKEN.settle);
  assert.equal(step({ taken: true }), TAKEN.settle);
});

test('answered, it is over once the question is gone, not while it is drawn again', () => {
  assert.equal(step({ pressed: true, taken: true }), TAKEN.wait);
  assert.equal(step({ pressed: true, taken: true, clear: true }), TAKEN.done);
});
